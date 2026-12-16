// The waveform of a made-up sound: its length, its highest sample and its average level.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { canTag, waveform } from '../media.mjs';

const ffmpeg = process.env.FREQUENZA_FFMPEG || 'ffmpeg';

test('a tone at half scale is drawn at half height, silence at none', { skip: !canTag && 'FFmpeg is not installed' }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'frequenza-wave-'));
  try {
    const file = join(dir, 'tone.flac');
    // two seconds of a 440 Hz tone at half scale, then one second of silence
    const made = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=2,volume=4,apad=pad_dur=1',
      '-c:a', 'flac', file], { windowsHide: true });
    assert.equal(made.status, 0, String(made.stderr));
    const wave = await waveform(file, 30);
    assert.ok(Math.abs(wave.seconds - 3) < 0.05, String(wave.seconds));
    assert.equal(wave.peaks.length, 30);
    assert.equal(wave.levels.length, 30);
    assert.ok(Math.abs(wave.peaks[5] - 127) <= 6, String(wave.peaks[5]));    // the sine filter makes 1/8 scale: times 4 is half
    assert.ok(Math.abs(wave.levels[5] - 90) <= 6, String(wave.levels[5]));   // RMS of a sine: peak / √2
    assert.equal(wave.peaks[27], 0);
    assert.equal(wave.levels[27], 0);
    // never more slices than hundredths of a second
    assert.equal((await waveform(file, 5000)).peaks.length, 300);
    await assert.rejects(waveform(join(dir, 'missing.flac'), 30), /cannot be read/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
