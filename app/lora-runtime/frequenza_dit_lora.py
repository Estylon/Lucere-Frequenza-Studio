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

The LoRA can also act in a part of the denoising only: "from" and "to" in the state file, as fractions of the
solver's steps (0 = pure noise, 1 = finished sound; missing = 0 and 1, the whole of it). The original values of
the changed matrices are then kept in video memory too (as much as those matrices take, about half the DiT), and
the two sets change places between two steps: inside the window the weights are exactly those of the LoRA always
on, outside it exactly the original ones. Between songs the LoRA's weights are in place, as without a window.

Small files next to the state file tell the studio what happened:
  .active    the DiT is loaded with this module in place
  .applied   what the weights hold now, as in the state file ({} = original; "from"/"to" when a window is in use)
  .error     why the choice was not applied (the weights are then the original ones), or why the window is not
             used (the LoRA is then on in every step)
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
        self.window = (0.0, 1.0)    # the part of the denoising in which the LoRA acts
        self.other = None           # with a window: the set of matrices that is not in the model now
        self.on = False             # whether the model holds the LoRA's weights now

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
        began = time.time()
        kept = self.other is not None
        self.other, self.window = None, (0.0, 1.0)
        try:
            strength = float(choice.get('strength') or 1.0)
            start, end = float(choice.get('from') or 0.0), float(1.0 if choice.get('to') is None else choice['to'])
            if not 0.0 <= start < end <= 1.0:
                raise ValueError('the steps in which the LoRA acts are not valid')
            count = self.apply(lora, strength)
            self.on = bool(lora)
            _note('.error')
            applied = {'file': lora, 'strength': strength} if lora else {}
            if lora and (start > 0.0 or end < 1.0):
                try:
                    self.keep_original()
                    self.window = (start, end)
                    applied.update({'from': start, 'to': end})
                except Exception as error:      # most likely no video memory left for the second set
                    self.other = None
                    _note('.error', f'the LoRA is on in every step: {type(error).__name__}: {error}'[:300])
                    _log(f'no step window, the LoRA is on in every step: {type(error).__name__}: {error}')
            _note('.applied', json.dumps(applied))
            part = f', steps {self.window[0]:.0%}-{self.window[1]:.0%}' if self.other is not None else ''
            _log(f'{Path(lora).name} x {strength:g}{part}: {count} matrices in {time.time() - began:.1f} s' if lora
                 else f'original DiT ({time.time() - began:.1f} s)')
        except Exception as error:      # a broken or foreign file must not stop the engine
            self.other, self.window, self.on = None, (0.0, 1.0), False
            try:
                self.apply(None, 1.0)
            except Exception as second:
                _log(f'the original weights could not be put back: {second}')
            _note('.error', f'{type(error).__name__}: {error}'[:300])
            _note('.applied', '{}')
            _log(f'not applied, the original DiT plays: {type(error).__name__}: {error}')
        if kept and self.other is None:
            # The second set is no longer needed: give its video memory back now, not at the next start.
            try:
                import torch

                if torch.cuda.is_available():
                    torch.cuda.empty_cache()
            except Exception as error:
                _log(f'video memory of the step window not given back: {error}')

    def keep_original(self):
        """Copy the original values of the changed matrices next to the model, for the steps outside the window."""
        import torch

        with torch.inference_mode(False), torch.no_grad():
            params = dict(self.dit.model.named_parameters())
            base = self.read(self.file)
            self.other = {}
            for name in self.touched:
                target = params[name.removeprefix('model.')]
                self.other[name] = base[name].to(target.device, target.dtype, copy=True)

    def inside(self, position):
        """Whether the LoRA acts at this point of the denoising (0 = start, 1 = end)."""
        return self.window[0] <= position < self.window[1]

    def want(self, on):
        """With a window: put the LoRA's weights (on) or the original ones in the model, if they are not there."""
        import torch

        if self.other is None or on == self.on:
            return
        params = dict(self.dit.model.named_parameters())
        with torch.inference_mode():
            for name, kept in self.other.items():
                target = params[name.removeprefix('model.')]
                moving = target.clone()
                target.copy_(kept)
                kept.copy_(moving)
        self.on = on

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
        weights = getattr(self, '_frequenza', None)
        if weights is None:
            return generate(self, *args, **kwargs)
        weights.sync()
        if weights.other is None:
            return generate(self, *args, **kwargs)
        # A window of steps: count the model's calls of this piece of audio and change the weights between them.
        # AB3 calls the model twice in its first step (the midpoint), then once a step; Euler once a step.
        steps = int(kwargs.get('steps', 15))
        twice = kwargs.get('sampler', 'ab3') == 'ab3'
        model, calls = self.forward, 0

        def forward(*inputs, **named):
            nonlocal calls
            step = max(0, calls - 1) if twice else calls
            calls += 1
            weights.want(weights.inside((step + 0.5) / steps))
            return model(*inputs, **named)

        self.forward = forward
        try:
            return generate(self, *args, **kwargs)
        finally:
            self.forward = model
            weights.want(True)      # between songs the LoRA is in place, as without a window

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
