"""The step window of the run-time DiT LoRA, on a tiny stand-in model (CPU, a few seconds).

Run with the engine's Python, from the app folder:
    <engine venv>/python -I tests/dit_lora_window_test.py

It checks which weights the model holds at each call of a piece of audio: the LoRA's inside the window, the
original ones outside, bit for bit, and the LoRA's again once the piece is done.
"""
import json
import os
import sys
import tempfile
import types
from pathlib import Path

import torch
from safetensors.torch import load_file, save_file

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'lora-runtime'))
work = Path(tempfile.mkdtemp(prefix='dit-lora-window-'))
state = work / 'state.json'
os.environ['FREQUENZA_DIT_LORA_STATE'] = str(state)
os.environ.pop('ACEMUSIC_LOW_VRAM', None)
import frequenza_dit_lora as plugin  # noqa: E402

torch.manual_seed(1)
DTYPE = torch.bfloat16


class Tiny(torch.nn.Module):
    def __init__(self):
        super().__init__()
        self.first = torch.nn.Linear(8, 8, bias=False)
        self.second = torch.nn.Linear(8, 4, bias=False)
        self.seen = []          # the weights each call ran on

    def forward(self, x):
        self.seen.append(self.first.weight.clone())
        return self.second(self.first(x))


class FakeDiT:
    """As much of the engine's class as the plugin touches: a model, forward, and generate calling it per step."""

    def __init__(self, assets):
        model = Tiny().to(DTYPE).requires_grad_(False)
        tensors = load_file(str(Path(assets) / 'weights.safetensors'))
        model.load_state_dict({name.removeprefix('model.'): value for name, value in tensors.items()})
        self.model = model
        self.forward = model

    @torch.inference_mode()
    def generate(self, x, *, steps=15, sampler='ab3'):
        self.model.seen = []
        for _ in range(steps + int(sampler == 'ab3')):
            self.forward(x)
        return x


base = {'model.first.weight': torch.randn(8, 8).to(DTYPE), 'model.second.weight': torch.randn(4, 8).to(DTYPE)}
save_file(base, str(work / 'weights.safetensors'))
lora = work / 'lora.safetensors'
save_file({'model.first.weight.A': torch.randn(2, 8), 'model.first.weight.B': torch.randn(8, 2)}, str(lora),
          metadata={'target': 'dit', 'rank': '2', 'alpha': '2.0'})

module = types.SimpleNamespace(AceMusicFlashDiT=FakeDiT, map_tensors=lambda file: load_file(str(file)))
plugin._patch(module)
dit = FakeDiT(str(work))
x = torch.zeros(1, 8, dtype=DTYPE)
original = base['model.first.weight']
checks = 0


def choose(choice):
    state.write_text(json.dumps(choice), encoding='utf-8')
    os.utime(state, ns=(choose.clock, choose.clock))     # a new date each time, whatever the clock's grain
    choose.clock += 10 ** 9


choose.clock = 10 ** 18


def expect(what, condition):
    global checks
    checks += 1
    if not condition:
        raise SystemExit(f'FAILED: {what}')


def pattern(merged):
    """One letter per call of the model: L = the LoRA's weights, o = the original ones."""
    out = ''
    for seen in dit.model.seen:
        expect('weights are one of the two sets', torch.equal(seen, merged) or torch.equal(seen, original))
        out += 'L' if torch.equal(seen, merged) else 'o'
    return out


def applied():
    return json.loads(Path(str(state) + '.applied').read_text(encoding='utf-8'))


# No choice: the original weights.
dit.generate(x)
expect('original without a state file', torch.equal(dit.model.first.weight, original))

# The LoRA in every step.
choose({'file': str(lora), 'strength': 0.7})
dit.generate(x)
merged = dit.model.first.weight.clone()
expect('the LoRA changes the weights', not torch.equal(merged, original))
expect('every call sees the LoRA', pattern(merged) == 'L' * 16)
expect('no second set without a window', dit._frequenza.other is None and applied() == {'file': str(lora), 'strength': 0.7})

# Only the first 8 of 15 steps: 9 calls (the first step calls twice), then the original weights.
choose({'file': str(lora), 'strength': 0.7, 'from': 0, 'to': 8 / 15})
dit.generate(x)
expect('first 8 steps', pattern(merged) == 'L' * 9 + 'o' * 7)
expect('the LoRA is back in place after the piece', torch.equal(dit.model.first.weight, merged))
expect('the kept set is the original', torch.equal(dit._frequenza.other['model.first.weight'], original))
expect('the window is reported', applied()['to'] == 8 / 15 and applied()['from'] == 0)
dit.generate(x)
expect('same pattern for the next piece', pattern(merged) == 'L' * 9 + 'o' * 7)

# Only the last 7 steps.
choose({'file': str(lora), 'strength': 0.7, 'from': 8 / 15, 'to': 1})
dit.generate(x)
expect('last 7 steps', pattern(merged) == 'o' * 9 + 'L' * 7)
expect('the LoRA is back in place after the piece', torch.equal(dit.model.first.weight, merged))

# A window in the middle, and Euler, which calls the model once a step.
choose({'file': str(lora), 'strength': 0.7, 'from': 5 / 15, 'to': 10 / 15})
dit.generate(x)
expect('middle steps', pattern(merged) == 'o' * 6 + 'L' * 5 + 'o' * 5)
dit.generate(x, steps=16, sampler='euler16')
expect('euler', pattern(merged) == 'o' * 5 + 'L' * 6 + 'o' * 5)      # steps 6 to 11 of 16 have their middle inside

# Another strength with the same window starts again from the original weights.
choose({'file': str(lora), 'strength': 1.0, 'from': 0, 'to': 8 / 15})
dit.generate(x)
stronger = dit.model.first.weight.clone()
expect('a new strength gives new weights', not torch.equal(stronger, merged))
expect('first 8 steps at the new strength', pattern(stronger) == 'L' * 9 + 'o' * 7)

# A wrong window: the original DiT plays and the reason is written.
choose({'file': str(lora), 'strength': 0.7, 'from': 0.9, 'to': 0.2})
dit.generate(x)
expect('wrong window: original weights', torch.equal(dit.model.first.weight, original) and pattern(merged) == 'o' * 16)
expect('wrong window: reason written', 'not valid' in Path(str(state) + '.error').read_text(encoding='utf-8'))

# Back to every step, then to no LoRA: the original weights exactly, and nothing kept.
choose({'file': str(lora), 'strength': 0.7})
dit.generate(x)
expect('every step again', pattern(merged) == 'L' * 16 and dit._frequenza.other is None)
expect('no reason left', not Path(str(state) + '.error').exists())
choose({})
dit.generate(x)
expect('original again', torch.equal(dit.model.first.weight, original) and pattern(merged) == 'o' * 16)
expect('the other matrix was never touched', torch.equal(dit.model.second.weight, base['model.second.weight']))
expect('forward is the model again', dit.forward is dit.model)

print(f'ok: {checks} checks')
