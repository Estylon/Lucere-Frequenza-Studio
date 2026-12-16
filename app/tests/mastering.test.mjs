// Mastering: the settings, the filter chain, and (when FFmpeg is installed) a real master of a made-up sound.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as mastering from '../mastering.mjs';

const ffmpeg = process.env.FREQUENZA_FFMPEG || 'ffmpeg';
const hasFfmpeg = spawnSync(ffmpeg, ['-version'], { stdio: 'ignore', windowsHide: true }).status === 0;

test('settings are completed from the defaults and checked', () => {
  assert.deepEqual(mastering.readSettings({}), mastering.defaults);
  assert.deepEqual(mastering.readSettings({ preset: 'warm', loudness: -12, other: 1 }), { ...mastering.defaults, preset: 'warm', loudness: -12 });
  for (const wrong of [{ preset: 'x' }, { loudness: -13 }, { ceiling: 0 }, { compression: 'max' }, { bass: 5 }, { treble: 'a' }, { width: 3 }]) {
    assert.throws(() => mastering.readSettings(wrong), /not valid/i);
  }
});

test('every preset names a known compression and builds a chain', () => {
  for (const [name, preset] of Object.entries(mastering.presets)) {
    assert.ok(['none', 'light', 'strong'].includes(preset.compression), name);
    const chain = mastering.toneChain(mastering.readSettings({ preset: name }));
    assert.equal(chain.length, preset.tone.length + (preset.compression === 'none' ? 0 : 1), name);
  }
  assert.deepEqual(mastering.toneChain(mastering.readSettings({ preset: 'neutral' })), []);
});

test('bass, treble, compression and width add their filters, in that order', () => {
  const chain = mastering.toneChain(mastering.readSettings({ preset: 'neutral', bass: 2, treble: -1.5, compression: 'strong', width: 1 }));
  assert.deepEqual(chain.map(filter => filter.split('=')[0]), ['lowshelf', 'highshelf', 'acompressor', 'extrastereo']);
  assert.match(chain[0], /g=2$/);
  assert.match(chain[1], /g=-1\.5$/);
  assert.equal(mastering.toneChain(mastering.readSettings({ preset: 'punchy', compression: 'none' })).some(filter => filter.startsWith('acompressor')), false);
});

test('the limiter runs at four times the rate and comes back to the file rate', () => {
  const chain = mastering.finishChain(3.5, -1.2, 44100);
  assert.equal(chain[0], 'volume=3.5dB');
  assert.equal(chain[1], 'aresample=192000');
  assert.match(chain[2], /^alimiter=.*limit=0\.871.*level=false/);
  assert.equal(chain[3], 'aresample=44100');
});

test('a master reaches the chosen loudness and stays under the ceiling', { skip: !hasFfmpeg && 'FFmpeg is not installed' }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'frequenza-master-'));
  try {
    const source = join(dir, 'source.flac');
    // twelve seconds of quiet pink noise with a beat, stereo
    const made = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i',
      'anoisesrc=color=pink:amplitude=0.12:duration=12:sample_rate=48000,tremolo=f=2:d=0.7,aformat=channel_layouts=stereo', '-c:a', 'flac', source], { windowsHide: true });
    assert.equal(made.status, 0, String(made.stderr));
    for (const settings of [{ preset: 'neutral', loudness: -14 }, { preset: 'punchy', loudness: -9, ceiling: -0.5, width: 2 }]) {
      const output = join(dir, 'master.flac');
      const facts = await mastering.render({ source, output, settings: mastering.readSettings(settings) });
      assert.ok(Math.abs(facts.after.loudness - settings.loudness) <= 0.5, JSON.stringify(facts));
      assert.ok(facts.after.peak <= (settings.ceiling ?? -1) + 0.05, JSON.stringify(facts));
      assert.ok(facts.before.loudness < -20 && facts.gain > 5);
      assert.ok((await stat(output)).size > 1000);
      // an independent reading of the written file agrees
      const { points: [again] } = await mastering.measure(output);
      assert.ok(Math.abs(again.loudness - facts.after.loudness) <= 0.2);
    }
    // the kept master: made, described, listed, removed
    const id = 'c'.repeat(32);
    const facts = await mastering.makeMaster({ dir, id, input: { preset: 'warm' }, fetchSource: async file => {
      assert.equal(spawnSync(ffmpeg, ['-loglevel', 'error', '-i', source, '-c:a', 'copy', file], { windowsHide: true }).status, 0);
    } });
    assert.equal(facts.settings.preset, 'warm');
    assert.deepEqual(await mastering.masterIds(dir), [id]);
    assert.equal((await mastering.masterFacts(dir, id)).made, facts.made);
    await mastering.removeMaster(dir, id);
    assert.equal(await mastering.masterFacts(dir, id), null);
    assert.deepEqual(await mastering.masterIds(dir), []);
    await assert.rejects(mastering.makeMaster({ dir, id: 'nope', input: {}, fetchSource: async () => {} }), /not valid/i);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('silence cannot be mastered', { skip: !hasFfmpeg && 'FFmpeg is not installed' }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'frequenza-master-'));
  try {
    const source = join(dir, 'silence.flac');
    assert.equal(spawnSync(ffmpeg, ['-loglevel', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', '4', '-c:a', 'flac', source], { windowsHide: true }).status, 0);
    await assert.rejects(mastering.render({ source, output: join(dir, 'out.flac'), settings: mastering.readSettings({}) }), /silen/i);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
