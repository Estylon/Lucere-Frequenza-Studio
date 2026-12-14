"""A LoRA on the DiT applied while the engine runs, in place of a merged 6 GB copy of the dit folder.

The engine runs the DiT in a Python worker (acemusic.backend.pytorch.worker) and has no LoRA option. The studio
starts that worker in its layered Python environment (serve --audio-python), whose .pth file imports this module
in every process it starts. Nothing happens unless FREQUENZA_DIT_LORA_STATE is set and the engine's DiT module
is imported there. Then, before each window of audio is made, the weights in memory are brought in line with the
state file:

  {"file": "<DiT LoRA .safetensors made by Lucere AFV1 Trainer>", "strength": 1.0}     {} or missing = original DiT

W' = W + B·A · (alpha / rank) · strength for every A/B pair of the LoRA, always from the original W read again
from dit/weights.safetensors: a new LoRA or strength never builds on the previous one, and going back gives the
original weights exactly. No file of the engine or of the model is changed.

Small files next to the state file tell the studio what happened:
  .active    the DiT is loaded with this module in place
  .applied   what the weights hold now, as in the state file ({} = original)
  .error     why the choice was not applied (the weights are then the original ones)
"""
import importlib.abc
import importlib.util
import json
import os
import sys
import time
from pathlib import Path

TARGET = 'acemusic.backend.pytorch.dit'
STATE = 'FREQUENZA_DIT_LORA_STATE'


def _log(text):
    print(f'FREQUENZA_DIT_LORA {text}', file=sys.stderr, flush=True)


def _note(suffix, text=None):
    """Write, or with no text remove, a small file next to the state file."""
    file = Path(os.environ[STATE] + suffix)
    try:
        if text is None:
            file.unlink(missing_ok=True)
        else:
            file.write_text(text, encoding='utf-8')
    except OSError:
        pass


class Weights:
    """Keeps the DiT's weights in memory equal to: the model file, plus the LoRA the state file names."""

    def __init__(self, dit, assets, read):
        self.dit = dit
        self.file = Path(assets) / 'weights.safetensors'
        self.read = read            # the engine's own reader: name -> tensor, mapped from the file, read-only
        self.seen = None            # the state file's date when it was last read
        self.touched = []           # names of the tensors that differ from the file now

    def sync(self):
        """Read the state file if it changed and apply it. Never raises: on any problem the original DiT plays."""
        state = Path(os.environ[STATE])
        try:
            stamp = state.stat().st_mtime_ns
        except OSError:
            stamp = 0
        if stamp == self.seen:
            return
        self.seen = stamp
        try:
            choice = json.loads(state.read_text(encoding='utf-8')) if stamp else {}
        except (OSError, ValueError):
            choice = {}
        lora = choice.get('file') or None
        strength = float(choice.get('strength') or 1.0)
        began = time.time()
        try:
            count = self.apply(lora, strength)
            _note('.error')
            _note('.applied', json.dumps({'file': lora, 'strength': strength} if lora else {}))
            _log(f'{Path(lora).name} x {strength:g}: {count} matrices in {time.time() - began:.1f} s' if lora
                 else f'original DiT ({time.time() - began:.1f} s)')
        except Exception as error:      # a broken or foreign file must not stop the engine
            try:
                self.apply(None, 1.0)
            except Exception as second:
                _log(f'the original weights could not be put back: {second}')
            _note('.error', f'{type(error).__name__}: {error}'[:300])
            _note('.applied', '{}')
            _log(f'not applied, the original DiT plays: {type(error).__name__}: {error}')

    def apply(self, lora, strength):
        """Make the weights the file's plus this LoRA (None = the file's). Returns the number of matrices changed."""
        import torch
        from safetensors import safe_open

        # The worker answers requests in inference mode: tensors made there could not be used as weights later.
        with torch.inference_mode(False), torch.no_grad():
            params = dict(self.dit.model.named_parameters())
            if not lora and not self.touched:
                return 0
            base = self.read(self.file)
            pairs = {}
            if lora:
                with safe_open(str(lora), framework='pt', device='cpu') as archive:
                    meta = archive.metadata() or {}
                    if meta.get('target') != 'dit':
                        raise ValueError('this file is not a LoRA for the DiT')
                    factor = float(meta['alpha']) / float(meta['rank']) * strength
                    names = set(archive.keys())
                    for key in sorted(names):
                        if not key.endswith('.A'):
                            continue
                        name = key[:-2]
                        if name + '.B' not in names or name not in base or name.removeprefix('model.') not in params:
                            raise ValueError(f'the LoRA does not match this DiT: {name}')
                        pairs[name] = (archive.get_tensor(key), archive.get_tensor(name + '.B'))
                if not pairs:
                    raise ValueError('the LoRA contains no matrices')
                for name, (a, b) in pairs.items():
                    if (b.shape[0], a.shape[1]) != tuple(base[name].shape) or a.shape[0] != b.shape[1]:
                        raise ValueError(f'the LoRA does not match this DiT: {name}')

            def put(name, value, fresh):
                target = params[name.removeprefix('model.')]
                if fresh and target.device.type == 'cpu':
                    target.data = value.to(target.dtype)        # never write into the read-only file mapping
                else:
                    # In place, which is allowed in inference mode whichever mode the weights were loaded in.
                    with torch.inference_mode():
                        target.copy_(value.to(target.device, target.dtype))

            for name in [n for n in self.touched if n not in pairs]:
                put(name, base[name], False)
                self.touched.remove(name)
            for name, (a, b) in pairs.items():
                device = params[name.removeprefix('model.')].device
                # In double precision and then through float32, as the studio's merge tool does (lora-merge.mjs):
                # the weights then round to the same values as in a merged copy.
                weight = base[name].to(device, torch.float64)
                delta = b.to(device, torch.float64) @ a.to(device, torch.float64)
                put(name, (weight + delta * factor).to(torch.float32), name not in self.touched)
                if name not in self.touched:
                    self.touched.append(name)
            return len(pairs)


def _patch(module):
    """Wrap the engine's DiT class: load as usual, then keep its weights in line with the state file."""
    cls = module.AceMusicFlashDiT
    load, generate = cls.__init__, cls.generate

    def __init__(self, assets, *args, **kwargs):
        load(self, assets, *args, **kwargs)
        self._frequenza = None
        try:
            if os.environ.get('ACEMUSIC_LOW_VRAM') == '1' or self.forward is not self.model:
                # Weights that move between memories, or a compiled model: not tried, so the studio merges instead.
                _note('.error', 'run-time DiT LoRA is not used in low-VRAM mode or with a compiled DiT')
                return
            self._frequenza = Weights(self, assets, module.map_tensors)
            self._frequenza.sync()
            _note('.active', '1')
        except Exception as error:
            self._frequenza = None
            _note('.error', f'{type(error).__name__}: {error}'[:300])
            _log(f'off: {type(error).__name__}: {error}')

    def generate_(self, *args, **kwargs):
        if getattr(self, '_frequenza', None) is not None:
            self._frequenza.sync()
        return generate(self, *args, **kwargs)

    cls.__init__, cls.generate = __init__, generate_


class _Finder(importlib.abc.MetaPathFinder):
    """Lets the engine's DiT module load as usual, then patches it. Used once."""

    def find_spec(self, name, path, target=None):
        if name != TARGET:
            return None
        sys.meta_path.remove(self)
        spec = importlib.util.find_spec(name)
        if spec is not None and spec.loader is not None:
            run = spec.loader.exec_module

            def exec_module(module):
                run(module)
                try:
                    _patch(module)
                except Exception as error:
                    _note('.error', f'{type(error).__name__}: {error}'[:300])
                    _log(f'off: {type(error).__name__}: {error}')

            spec.loader.exec_module = exec_module
        return spec


if os.environ.get(STATE):
    sys.meta_path.insert(0, _Finder())
