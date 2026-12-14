"""Split a song into four stems (vocals, drums, bass, everything else) with Demucs, for the studio.

Run by stems.mjs with the engine's own Python (-I), which already has torch and soundfile. Demucs and its one
missing dependency are not installed anywhere: they are unpacked in a folder of the studio and added to the import
path here, so nothing in the engine's environment changes.

It runs on the processor only: the graphics card holds the music engine, and a second model on it could make a
song fail. A three-minute song takes well under a minute on a recent processor.

Output: one line of JSON per step on standard output: {"progress": 0..1} while it works, then {"done": {...}}.
"""
import argparse
import json
import math
import os
import sys
import time
from pathlib import Path

NAMES = ('vocals', 'drums', 'bass', 'other')


def say(**message):
    print(json.dumps(message), flush=True)


def level(sound):
    """RMS level in dB of full scale; -120 for silence."""
    power = float((sound.double() ** 2).mean())
    return round(10 * math.log10(power), 2) if power > 1e-12 else -120.0


def load_model(torch, path):
    """The model file is a pickle: open it with torch's restricted reader, which builds tensors and the few
    named things below and nothing else."""
    import fractions
    import numpy
    from demucs.htdemucs import HTDemucs
    allowed = [HTDemucs, fractions.Fraction, numpy.dtype]
    core = getattr(numpy, '_core', None) or numpy.core
    # the file was written with an older numpy, which kept this function under another name
    allowed.append((core.multiarray.scalar, 'numpy.core.multiarray.scalar'))
    allowed += [type(numpy.dtype(kind)) for kind in ('float64', 'float32', 'int64', 'int32', 'bool')]
    with torch.serialization.safe_globals(allowed):
        package = torch.load(path, map_location='cpu', weights_only=True)
    if package['klass'] is not HTDemucs:
        raise SystemExit('unexpected model class')
    model = HTDemucs(*package['args'], **package['kwargs'])
    model.load_state_dict(package['state'])
    model.eval()
    if tuple(model.sources) != ('drums', 'bass', 'other', 'vocals'):
        raise SystemExit('unexpected stems in the model')
    return model


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--kit', required=True, help='folder with the unpacked demucs and julius packages')
    parser.add_argument('--model', required=True, help='the htdemucs model file')
    parser.add_argument('--input', required=True, help='the song (any format soundfile reads)')
    parser.add_argument('--output', required=True, help='folder for the four FLAC files')
    parser.add_argument('--threads', type=int, default=0)
    options = parser.parse_args()

    sys.path.insert(0, options.kit)
    started = time.time()
    import soundfile
    import torch
    import julius
    from demucs.apply import apply_model

    threads = options.threads or max(1, min(16, (os.cpu_count() or 2) // 2))
    torch.set_num_threads(threads)

    data, rate = soundfile.read(options.input, dtype='float32', always_2d=True)
    if not len(data) or not float(abs(data).max()):
        raise SystemExit('silent')
    song = torch.from_numpy(data.T.copy())                      # channels, samples
    if song.shape[0] == 1:
        song = song.repeat(2, 1)
    song = song[:2]
    frames = song.shape[1]

    model = load_model(torch, options.model)
    mix = julius.resample_frac(song, rate, model.samplerate) if rate != model.samplerate else song
    # Demucs works on a sound scaled to zero mean and unit deviation, as in its own command.
    reference = mix.mean(0)
    mean, deviation = reference.mean(), reference.std()
    mix = (mix - mean) / deviation

    segment = int(model.samplerate * float(model.segment))
    stride = int(0.75 * segment)
    pieces = len(range(0, mix.shape[1], stride))
    done = 0

    def step(event):
        nonlocal done
        if event.get('state') == 'end':
            done += 1
            say(progress=round(min(done / pieces, 1) * 0.95, 4))

    with torch.no_grad():
        out = apply_model(model, mix[None], shifts=0, split=True, overlap=0.25, progress=False,
                          device='cpu', callback=step)[0]
    out = out * deviation + mean                                 # sources, channels, samples
    if rate != model.samplerate:
        out = julius.resample_frac(out, model.samplerate, rate)
    if out.shape[-1] < frames:
        out = torch.nn.functional.pad(out, (0, frames - out.shape[-1]))
    out = out[..., :frames]

    folder = Path(options.output)
    folder.mkdir(parents=True, exist_ok=True)
    levels, peaks = {}, {}
    for index, source in enumerate(model.sources):
        sound = out[index]
        levels[source] = level(sound)
        peaks[source] = round(float(sound.abs().max()), 4)
        soundfile.write(str(folder / (source + '.flac')), sound.clamp(-1, 1).T.numpy(), rate, subtype='PCM_24')
    # the song without the voice, which the studio offers as a download: its peak tells if it has to be turned down
    voice = list(model.sources).index('vocals')
    peaks['instrumental'] = round(float((out.sum(0) - out[voice]).abs().max()), 4)
    # What the four stems together leave out of the song (they are not forced to add up to it).
    rest = level(song - out.sum(0))
    say(done={
        'seconds': round(frames / rate, 3), 'rate': rate, 'levels': levels, 'peaks': peaks,
        'song': level(song), 'rest': rest, 'took': round(time.time() - started, 1),
        'threads': threads,
    })


if __name__ == '__main__':
    main()
