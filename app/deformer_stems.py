"""Split a song into twelve stems with DeFormer (Meta FAIR, CC BY-NC 4.0), for the studio.

Run by stems.mjs with the engine's own Python (-I), which already has torch, torchaudio and soundfile. DeFormer's
code is not installed anywhere: its package folder is added to the import path here, so nothing in the engine's
environment changes. The model file is opened with torch's restricted reader (weights_only): tensors and plain
values only.

DeFormer separates drums, bass, vocals, piano, acoustic guitar, electric guitar, wind, pitched percussion, keys,
sitar, sound effects and strings. Whatever none of the twelve takes is written too, as "rest": the twelve are not
forced to add up to the song.

It runs on the graphics card. The authors' own forward pass decodes the twelve tracks all at once, which needs about
25 GB for one 4-second window: on a 24 GB card the driver spills into system memory and a window takes two minutes.
Here the encoder and the De-Mix bottleneck run once per window, as there, and the shared decoder then runs on four
tracks at a time: the same operations on the same numbers (the decoder treats each track on its own), about 14 GB
at most and about 3.5 seconds a window on an RTX 4090. With less memory free it decodes two tracks at a time, or one:
slower, same result. The group is chosen from the free memory at the start (estimated, not measured: about 15 GB free
for four, 12 for two), and PyTorch is held to that free memory, so that running out raises an error instead of
spilling into system memory (on Windows the driver would otherwise do that, and a window would take minutes); a
window that runs out is done again with half the group. On the processor it works too, but a song takes well over
twenty minutes.

Output: one line of JSON per step on standard output: {"progress": 0..1} while it works, then {"done": {...}}.
"""
import argparse
import json
import math
import os
import sys
import time
from pathlib import Path


def say(**message):
    print(json.dumps(message), flush=True)


def level(sound):
    """RMS level in dB of full scale; -120 for silence."""
    power = float((sound.double() ** 2).mean())
    return round(10 * math.log10(power), 2) if power > 1e-12 else -120.0


def separate_window(model, mix, group, torch):
    """mix [B, C, L] (L = the model's window) -> stems [B, K, C, L]: DeFormer.forward with the decoder run on
    `group` tracks at a time (deformer/model/deformer.py, forward and _decode)."""
    from deformer.model.blocks import PerSlotReadout
    functional = torch.nn.functional
    batch, _, length = mix.shape
    spec = model._stft(functional.pad(mix, (0, model.cfg.stft_padding())))
    with model._body_autocast(spec):
        latent, levels = model._encode(spec)
        slots = model.bottleneck(latent)                        # B, K, Fr, T, C
    del latent
    count, out = slots.shape[1], []
    for start in range(0, count, group):
        tracks = list(range(start, min(count, start + group)))
        with model._body_autocast(spec):
            x = slots[:, tracks].permute(0, 1, 4, 2, 3).flatten(0, 1)
            for fusion, upsample, (skip, sizes, sizes_in) in zip(model.fusions, model.upsamplers, reversed(levels)):
                x = fusion(x, skip.repeat_interleave(len(tracks), dim=0))
                if isinstance(upsample, PerSlotReadout):
                    # the last stage has one up-sampler per track: each of ours with its own
                    each = x.view(-1, len(tracks), *x.shape[1:])
                    x = torch.stack([upsample.slots[track](each[:, index], sizes, sizes_in)
                                     for index, track in enumerate(tracks)], 1).flatten(0, 1)
                else:
                    x = upsample(x, sizes, sizes_in)
        out.append(model._istft(x, batch)[..., :length])
    return torch.cat(out, 1)


def first_group(device, torch):
    """Tracks to decode together, from the memory free on the card now; PyTorch is then held to that memory."""
    if device != 'cuda':
        return 4
    free, total = torch.cuda.mem_get_info()
    torch.cuda.set_per_process_memory_fraction(max(0.05, min(1.0, free * 0.97 / total)))
    gb = free / 2 ** 30
    return 4 if gb >= 15 else 2 if gb >= 12 else 1


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--code', required=True, help='folder that holds the deformer package')
    parser.add_argument('--model', required=True, help='the DeFormer release checkpoint')
    parser.add_argument('--input', required=True, help='the song (any format soundfile reads)')
    parser.add_argument('--output', required=True, help='folder for the FLAC files')
    parser.add_argument('--device', default='cuda', choices=('cpu', 'cuda'))
    parser.add_argument('--threads', type=int, default=0)
    parser.add_argument('--group', type=int, default=0, help='tracks decoded together (memory against speed); 0: from the free memory')
    options = parser.parse_args()

    sys.path.insert(0, options.code)
    started = time.time()
    import soundfile
    import torch
    import torchaudio.functional as audio
    from deformer import load_model

    threads = options.threads or max(1, min(16, (os.cpu_count() or 2) // 2))
    torch.set_num_threads(threads)
    device = options.device
    if device == 'cuda' and not torch.cuda.is_available():
        raise SystemExit('PyTorch does not see a CUDA graphics card')

    data, rate = soundfile.read(options.input, dtype='float32', always_2d=True)
    if not len(data) or not float(abs(data).max()):
        raise SystemExit('silent')
    song = torch.from_numpy(data.T.copy())                      # channels, samples
    if song.shape[0] == 1:
        song = song.repeat(2, 1)
    song = song[:2]
    frames = song.shape[1]

    group = options.group or first_group(device, torch)
    model = load_model(options.model, device=device)
    cfg = model.cfg
    names = list(cfg.sources)
    mix = audio.resample(song, rate, cfg.sample_rate) if rate != cfg.sample_rate else song

    # Whole-song overlap-add, as in deformer.inference.Separator.separate_tensor (overlap 0.5, the authors'
    # default), written out here only to report the progress window by window.
    seg = cfg.segment_samples
    n = mix.shape[-1]
    wav = torch.nn.functional.pad(mix.float(), (0, max(0, seg - n)))
    hop = max(1, int(round(seg * 0.5)))
    starts = list(range(0, max(wav.shape[-1] - seg, 0) + 1, hop))
    if starts[-1] + seg < wav.shape[-1]:
        starts.append(wav.shape[-1] - seg)
    weight = torch.hann_window(seg, periodic=True).clamp_min(1e-2)
    total = torch.zeros(len(names), wav.shape[0], wav.shape[-1])
    norm = torch.zeros(wav.shape[-1])
    with torch.no_grad():
        for index, s in enumerate(starts):
            while True:
                try:
                    stems = separate_window(model, wav[None, :, s:s + seg].to(device), group, torch)[0].float().cpu()
                    break
                except torch.OutOfMemoryError:
                    if group == 1:
                        raise SystemExit('memory')
                    group = max(1, group // 2)
                # out of the except block, so that the failed window's tensors are already let go
                torch.cuda.empty_cache()
            total[..., s:s + seg] += stems * weight
            norm[s:s + seg] += weight
            say(progress=round((index + 1) / len(starts) * 0.92, 4))
    out = (total / norm.clamp_min(1e-8))[..., :n]
    if rate != cfg.sample_rate:
        out = audio.resample(out, cfg.sample_rate, rate)
    if out.shape[-1] < frames:
        out = torch.nn.functional.pad(out, (0, frames - out.shape[-1]))
    out = out[..., :frames]

    tracks = [*zip(names, out), ('rest', song - out.sum(0))]
    # A separated track can peak above the song (a drum hit on its own, without what masked it): 24-bit files stop
    # at full scale and would clip it. Then every track is turned down by the same amount, so that they still add
    # up to the song, turned down by that much.
    loudest = max(float(sound.abs().max()) for _, sound in tracks)
    scale = 0.999 / loudest if loudest > 0.999 else 1.0
    folder = Path(options.output)
    folder.mkdir(parents=True, exist_ok=True)
    levels, peaks = {}, {}
    for name, sound in tracks:
        sound = sound * scale
        levels[name] = level(sound)
        peaks[name] = round(float(sound.abs().max()), 4)
        soundfile.write(str(folder / (name + '.flac')), sound.clamp(-1, 1).T.numpy(), rate, subtype='PCM_24')
    # the song without the voice: everything else, the rest included
    voice = names.index('vocals')
    peaks['instrumental'] = round(float((song - out[voice]).abs().max()) * scale, 4)
    say(done={
        'model': 'deformer', 'stems': names + ['rest'], 'gain': round(20 * math.log10(scale), 2),
        'seconds': round(frames / rate, 3), 'rate': rate, 'levels': levels, 'peaks': peaks,
        'song': level(song * scale), 'rest': levels['rest'], 'took': round(time.time() - started, 1),
        'threads': threads, 'device': device, 'group': group, 'peak_gb': round(torch.cuda.max_memory_allocated() / 2 ** 30, 2) if device == 'cuda' else 0,
    })


if __name__ == '__main__':
    main()
