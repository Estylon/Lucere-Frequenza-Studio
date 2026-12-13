"""vLLM plugin for Frequenza Studio: a LoRA per request on Flash's language model, with no merged copy.

The engine starts vLLM by itself and has no LoRA option. The studio gives the engine a Python environment
layered on the engine's own (`serve --ar-python`), in which this folder is importable; vLLM then loads this
plugin and nothing in the engine's own files changes. The plugin turns vLLM's LoRA support on and gives
every request the LoRA named in a small state file, which the studio rewrites when the user picks another
one: no restart, no 4 GB copy of the model.

Environment:
  FREQUENZA_LORA_STATE  JSON file, {"file": "<lora .safetensors>", "strength": 1.0}; {} or missing = base model
  FREQUENZA_LORA_CACHE  folder for the converted adapter (PEFT layout, which is what vLLM reads)
Written next to the state file, for the studio to read:
  <state>.active        once vLLM runs with LoRA support
  <state>.error         why the current choice could not be used (the base model plays instead)
"""
import hashlib
import json
import os
import shutil
import sys
import threading
from pathlib import Path

MAX_RANK = 64
# Only these layers get LoRA support. Left to itself vLLM also prepares the output layer, and refuses
# to: Flash's vocabulary (text plus 32,768 music codes) is larger than its LoRA code accepts there.
TARGETS = ['in_proj_qkv', 'in_proj_z', 'out_proj', 'q_proj', 'k_proj', 'v_proj', 'o_proj', 'gate_proj', 'up_proj', 'down_proj']
_lock = threading.Lock()
_ids = {}            # adapter folder -> the integer id vLLM knows it by
_seen = (None, None)  # (state file's mtime, the request made from it)


def _log(text):
    print(f'FREQUENZA_LORA {text}', file=sys.stderr, flush=True)


def _note(suffix, text=None):
    """Write, or with no text remove, a small file next to the state file."""
    file = Path(os.environ['FREQUENZA_LORA_STATE'] + suffix)
    try:
        if text is None:
            file.unlink(missing_ok=True)
        else:
            file.write_text(text, encoding='utf-8')
    except OSError:
        pass


def _logical(physical, depth):
    """The engine repeats the middle layers 8-15 `depth` times; a LoRA names the layers of the checkpoint."""
    return physical if physical < 16 else 8 + 8 * depth + (physical - 16)


def convert(lora_file, strength, folder, depth):
    """Lucere AFV1 Trainer's file ("<layer>/<module>/A|B") as a PEFT adapter folder."""
    from safetensors import safe_open
    from safetensors.torch import load_file, save_file
    with safe_open(str(lora_file), 'pt') as f:
        meta = f.metadata() or {}
    rank, alpha = int(meta['rank']), float(meta['alpha'])
    if rank > MAX_RANK:
        raise ValueError(f'LoRA rank {rank} is above the {MAX_RANK} this engine was started for')
    scale = alpha / rank * float(strength)      # written into B, so the adapter's own scaling is 1
    lora, out, leaves = load_file(str(lora_file)), {}, set()
    for key in sorted(k[:-2] for k in lora if k.endswith('/A')):
        layer, _, name = key.partition('/')
        module = name.replace('/', '.')
        leaves.add(module.rpartition('.')[2])
        base = f'base_model.model.model.language_model.layers.{_logical(int(layer), depth)}.{module}'
        out[base + '.lora_A.weight'] = lora[key + '/A'].float().contiguous()
        out[base + '.lora_B.weight'] = (lora[key + '/B'].float() * scale).contiguous()
    folder = Path(folder)
    work = folder.with_name(folder.name + '.tmp')
    work.mkdir(parents=True, exist_ok=True)
    save_file(out, str(work / 'adapter_model.safetensors'))
    (work / 'adapter_config.json').write_text(json.dumps(dict(
        peft_type='LORA', r=rank, lora_alpha=rank, target_modules=sorted(leaves), bias='none')), encoding='utf-8')
    os.replace(work, folder)
    return len(out) // 2


def _request():
    """The LoRA for the next request, or None for the base model."""
    global _seen
    state = Path(os.environ['FREQUENZA_LORA_STATE'])
    try:
        stamp = state.stat().st_mtime_ns
    except OSError:
        return None
    with _lock:
        if _seen[0] == stamp:
            return _seen[1]
        try:
            choice = json.loads(state.read_text(encoding='utf-8') or '{}')
            request = None
            if choice.get('file'):
                from acemusic.lm.loop_config import loop_depth
                from vllm.lora.request import LoRARequest
                file, strength, depth = Path(choice['file']), float(choice.get('strength', 1.0)), loop_depth()
                info = file.stat()
                key = hashlib.sha256(f'{file}|{info.st_size}|{info.st_mtime_ns}|{strength}|{depth}'.encode()).hexdigest()[:16]
                folder = Path(os.environ['FREQUENZA_LORA_CACHE']) / key
                if not (folder / 'adapter_config.json').is_file():
                    count = convert(file, strength, folder, depth)
                    _log(f'converted {file.name} × {strength}: {count} matrices')
                # a converted adapter is as large as the LoRA: keep the one in use (vLLM has read the others)
                for other in folder.parent.iterdir():
                    if other != folder and other.is_dir() and len(other.name) in (16, 20) and other.name[:16].isalnum():
                        shutil.rmtree(other, ignore_errors=True)
                number = _ids.setdefault(str(folder), len(_ids) + 1)
                request = LoRARequest(lora_name=key, lora_int_id=number, lora_path=str(folder))
                _log(f'in use: {file.name} × {strength}')
            else:
                _log('in use: base model')
            _note('.error')
        except Exception as error:      # a broken choice must not take the engine down
            _log(f'choice ignored: {error!r}')
            _note('.error', str(error))
            request = None
        _seen = (stamp, request)
        return request


def _compiler():
    """Triton builds a small C helper the first time its kernels run, with the TinyCC it ships. It looks for that
    compiler under this interpreter's own site-packages, and in the layered environment triton lives elsewhere:
    point it at the real place. A choice already made (the CC variable) is left alone."""
    if os.name != 'nt' or os.environ.get('CC'):
        return
    try:
        import importlib.util
        import sysconfig
        inside = Path('triton', 'runtime', 'tcc', 'tcc.exe')
        spec = importlib.util.find_spec('triton')
        real = Path(spec.origin).parent.parent / inside if spec and spec.origin else None
        if real and real.is_file() and not (Path(sysconfig.get_path('platlib')) / inside).is_file():
            os.environ['CC'] = str(real)
    except Exception as error:
        _log(f'bundled C compiler not located: {error!r}')


def register():
    """Called by vLLM in each of its processes; only the one that owns the engine has anything to patch."""
    if not os.environ.get('FREQUENZA_LORA_STATE'):
        return
    _compiler()
    from vllm.engine.arg_utils import EngineArgs
    if getattr(EngineArgs, '_frequenza_lora', False):
        return
    EngineArgs._frequenza_lora = True
    # Same seed, same song: by default vLLM's LoRA kernel adds its partial sums in whatever order they
    # finish, so the rounding changes from run to run. Its fixed-order path is meant for vLLM's
    # "batch invariant" mode, which this model's attention does not support as a whole.
    try:
        from vllm.lora.ops.triton_ops import lora_shrink_op
        lora_shrink_op.is_batch_invariant = True
    except Exception as error:
        _log(f'fixed-order LoRA kernel not available: {error!r}')
    create = EngineArgs.create_engine_config

    def create_engine_config(self, *args, **kwargs):
        self.enable_lora, self.max_loras, self.max_lora_rank, self.max_cpu_loras = True, 1, MAX_RANK, 4
        self.lora_target_modules = list(TARGETS)
        engine = sys.modules.get('vllm.v1.engine.async_llm')
        if engine is not None and not getattr(engine.AsyncLLM, '_frequenza_lora', False):
            engine.AsyncLLM._frequenza_lora = True
            generate = engine.AsyncLLM.generate

            def with_lora(llm, prompt, sampling_params, request_id, **options):
                if options.get('lora_request') is None:
                    options['lora_request'] = _request()
                return generate(llm, prompt, sampling_params, request_id, **options)

            engine.AsyncLLM.generate = with_lora
            _log('vLLM LoRA support on, one LoRA per request')
            _note('.active', str(os.getpid()))
        return create(self, *args, **kwargs)

    EngineArgs.create_engine_config = create_engine_config
