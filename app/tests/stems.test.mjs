// Stems: what is downloaded, and a real separation of a made-up sound when Demucs is there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { canTag } from '../media.mjs';
import {
  deformerParts, deformerStatus, enginePython, exportStem, jobStatus, kitParts, kitStatus, makeStems, modelNames, removeStems,
  splitFile, stemFacts, stemIds, stemOrder
} from '../stems.mjs';

const ffmpeg = process.env.FREQUENZA_FFMPEG || 'ffmpeg';
const ready = canTag && Boolean(await enginePython()) && (await kitStatus()).ready;
const skip = !ready && 'Demucs is not downloaded, or FFmpeg or the engine are missing';

test('every file of the kit is pinned to an address, a size and a checksum', () => {
  assert.deepEqual(stemOrder.slice(0, 4), ['vocals', 'drums', 'bass', 'other']);
  assert.equal(stemOrder.length, 14);
  assert.deepEqual(modelNames, { demucs: 'Demucs', deformer: 'DeFormer' });
  for (const part of kitParts) {
    assert.match(part.url, /^https:\/\/(files\.pythonhosted\.org|dl\.fbaipublicfiles\.com)\//);
    assert.ok(part.url.endsWith('/' + part.file));
    assert.match(part.sha256, /^[a-f0-9]{64}$/);
    assert.ok(Number.isInteger(part.bytes) && part.bytes > 0);
  }
  // the model's name carries the start of its checksum
  assert.ok(kitParts.at(-1).file.includes(kitParts.at(-1).sha256.slice(0, 8)));
});

test('DeFormer comes from one fixed version of its code and of its model, each file checked', () => {
  for (const part of deformerParts) {
    assert.match(part.url, /^https:\/\/(raw\.githubusercontent\.com\/facebookresearch\/DeFormer\/[0-9a-f]{40}\/|huggingface\.co\/facebook\/DeFormer\/resolve\/[0-9a-f]{40}\/)/);
    assert.match(part.sha256, /^[a-f0-9]{64}$/);
    assert.ok(Number.isInteger(part.bytes) && part.bytes > 0);
    assert.ok(!part.file.includes('..'));
  }
  // only the code that separates: no training code is downloaded
  assert.ok(deformerParts.every(part => !/train|adversarial|losses|data\//.test(part.file)));
  assert.equal(deformerParts.at(-1).file, 'deformer_m.pt');
});

test('a song split by DeFormer has its own tracks, and the song without the voice is all of them but the voice', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'frequenza-stems-')), id = 'd'.repeat(32), song = join(dir, 'stems', id);
  try {
    assert.equal((await deformerStatus(dir)).ready, false);
    const tracks = ['drums', 'bass', 'vocals', 'keys', 'rest'];
    await mkdir(song, { recursive: true });
    for (const [index, track] of tracks.entries()) {
      const made = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', `sine=frequency=${220 * (index + 1)}:sample_rate=48000:duration=1`,
        '-ac', '2', '-c:a', 'flac', join(song, track + '.flac')], { windowsHide: true });
      assert.equal(made.status, 0, String(made.stderr));
    }
    const levels = Object.fromEntries(tracks.map(track => [track, -20]));
    await writeFile(join(song, 'facts.json'), JSON.stringify({ model: 'deformer', stems: tracks, seconds: 1, rate: 48000, levels, peaks: { instrumental: 0.5 }, song: -10, bytes: 1, made: 1 }));
    assert.deepEqual((await stemFacts(dir, id)).stems, tracks);
    assert.deepEqual(await stemIds(dir), [id]);
    // a track this song does not have is not there
    await assert.rejects(exportStem({ dir, id, name: 'other', format: 'flac' }), /not there/);
    // the song without the voice is the other four added up, sample by sample, to the very end
    const wav = join(dir, 'instrumental.wav'), file = createWriteStream(wav);
    file.writeHead = () => {};
    await exportStem({ dir, id, name: 'instrumental', format: 'wav', title: 'x', disposition: 'attachment', res: file });
    const raw = name => spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', name, '-f', 'f32le', '-ac', '2', '-'], { windowsHide: true, maxBuffer: 1 << 24 }).stdout;
    const floats = buffer => new Float32Array(buffer.buffer, buffer.byteOffset, buffer.length / 4);
    const mixed = floats(raw(wav)), parts = ['drums', 'bass', 'keys', 'rest'].map(track => floats(raw(join(song, track + '.flac'))));
    assert.equal(mixed.length, parts[0].length);
    let worst = 0;
    for (let index = 0; index < mixed.length; index++) worst = Math.max(worst, Math.abs(mixed[index] - parts.reduce((sum, part) => sum + part[index], 0)));
    assert.ok(worst < 1e-4, 'the instrumental is off by ' + worst);
    // a missing file makes the whole set unusable
    await rm(join(song, 'keys.flac'));
    assert.equal(await stemFacts(dir, id), null);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('DeFormer refuses to start without a graphics card to borrow or with one too small', { skip: !(await deformerStatus()).ready && 'DeFormer is not downloaded' }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'frequenza-stems-')), id = 'e'.repeat(32);
  const gpu = { memory: async () => ({ free: 4, total: 8 }), training: async () => [], other: () => '', on: () => true, busy: async () => false, off() {}, back() {} };
  try {
    await assert.rejects(makeStems({ dir, id, model: 'deformer' }), /graphics card/);
    await assert.rejects(makeStems({ dir, id, model: 'deformer', gpu: { ...gpu, memory: async () => null } }), /NVIDIA/);
    await assert.rejects(makeStems({ dir, id, model: 'deformer', gpu }), /at least 10 GB/);
    const big = { ...gpu, memory: async () => ({ free: 4, total: 24 }) };
    await assert.rejects(makeStems({ dir, id, model: 'deformer', gpu: { ...big, training: async () => ['Test'] } }), /training/);
    await assert.rejects(makeStems({ dir, id, model: 'deformer', gpu: { ...big, busy: async () => true } }), /being generated/);
    await assert.rejects(makeStems({ dir, id, model: 'deformer', gpu: { ...big, on: () => false } }), /at least 10 GB free/);
    await assert.rejects(makeStems({ dir, id, model: 'nessuno', gpu: big }), /Unknown model/);
    assert.deepEqual(jobStatus(id), { job: null, busy: null, error: '' });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('an empty folder is not a ready kit, and a song without stems has none', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'frequenza-stems-'));
  try {
    assert.equal((await kitStatus(dir)).ready, false);
    assert.equal(await stemFacts(dir, 'a'.repeat(32)), null);
    assert.equal(await stemFacts(dir, '../x'), null);
    assert.deepEqual(await stemIds(dir), []);
    await assert.rejects(removeStems(dir, 'no'), /not valid/i);
    await assert.rejects(makeStems({ dir, id: 'no' }), /not valid/i);
    assert.deepEqual(jobStatus('a'.repeat(32)), { job: null, busy: null, error: '' });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a sound is split into four tracks that add up to it again', { skip, timeout: 300000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'frequenza-stems-'));
  try {
    const source = join(dir, 'source.flac'), id = 'b'.repeat(32);
    // ten seconds, stereo: a low tone, a higher one and some noise
    const made = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i',
      'sine=frequency=82:sample_rate=48000:duration=10,volume=2[a];sine=frequency=660:sample_rate=48000:duration=10[b];'
      + 'anoisesrc=color=pink:sample_rate=48000:duration=10:amplitude=0.1[c];[a][b][c]amix=inputs=3:normalize=0,aformat=channel_layouts=stereo',
      '-c:a', 'flac', '-sample_fmt', 's32', source], { windowsHide: true });
    assert.equal(made.status, 0, String(made.stderr));

    const steps = [];
    const facts = await splitFile({ source, output: join(dir, 'stems', id), threads: 4, onProgress: share => steps.push(share) });
    assert.ok(Math.abs(facts.seconds - 10) < 0.01);
    assert.equal(facts.rate, 48000);
    assert.deepEqual(Object.keys(facts.levels).sort(), ['bass', 'drums', 'other', 'vocals']);
    assert.ok(steps.length > 0 && steps.every((share, index) => share > 0 && share <= 1 && (!index || share >= steps[index - 1])));
    // what the four tracks together leave out of the song is far below the song itself
    assert.ok(facts.rest < facts.song - 20, `${facts.rest} against ${facts.song}`);
    assert.deepEqual((await readdir(join(dir, 'stems', id))).sort(), ['bass.flac', 'drums.flac', 'other.flac', 'vocals.flac']);

    // each track is as long as the song, 24 bit, same rate
    const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=sample_rate,bits_per_raw_sample:format=duration', '-of', 'csv=p=0',
      join(dir, 'stems', id, 'bass.flac')], { windowsHide: true, encoding: 'utf8' });
    assert.match(probe.stdout.replace(/\s+/g, ' '), /^48000,24 10\.0+ ?$/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('silence is refused', { skip, timeout: 120000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'frequenza-stems-'));
  try {
    const source = join(dir, 'silence.flac');
    spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', '3', '-c:a', 'flac', source], { windowsHide: true });
    await assert.rejects(splitFile({ source, output: join(dir, 'out') }), error => error.status === 422 && /silen/i.test(error.message));
    await assert.rejects(exportStem({ dir, id: 'c'.repeat(32), name: 'vocals', format: 'flac' }), /not there|no longer|no track/i);
    await assert.rejects(exportStem({ dir, id: 'c'.repeat(32), name: 'vocals', format: 'ogg' }), /format/i);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
