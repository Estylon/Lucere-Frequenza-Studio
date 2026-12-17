// Cover: the texts read from what the listening programs write, the score moved to another key, and a cover's folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { canTag } from '../media.mjs';
import { chooseFolder, coverFacts, coverKit, coverList, explained, listen, makeCover, memoryNeeded, readLyrics, removeCover, saveCover, scoreProblem, spokenCover, spokenKit, take, uploaded } from '../cover.mjs';
import { cutLoop, findListeners, roomFor, strayBreaks, wavFile, writeLyrics, writeStyle } from '../listener.mjs';
import { localize } from '../messages.mjs';
import { arrange, lengthOf, movedKey, planOf } from '../public/cover.js';
import * as kit from '../public/score.js';

const ffmpeg = process.env.FREQUENZA_FFMPEG || 'ffmpeg';
const score = ['X:1', 'T:', 'M:4/4', 'L:1/16', 'Q:1/4=62', 'V: Vocal clef=treble name="Vocal"', 'V: Ins clef=treble name="Ins"', 'K:F#m',
  '% verse', 'V: Vocal', '"F#m"c4c4B4A4|"D"F8z8|', 'V: Ins', 'z16|A8F8|'].join('\n');

test('only the words of a transcript are kept, without what the section names say about the sound', () => {
  const read = readLyrics('# Languages\nen\n\n# Lyrics\r\n[Intro - distorted guitars]\n\n\n\n[Verse 1]\nfirst line \nsecond line\n[Chorus: screamed, loud]\nhook\n[Pre-Chorus]\nlast');
  assert.equal(read.text, '[Intro]\n\n[Verse 1]\nfirst line\nsecond line\n[Chorus]\nhook\n[Pre-Chorus]\nlast');
  assert.equal(read.trimmed, 2);
  assert.equal(read.instrumental, false);
  assert.deepEqual(readLyrics('# Lyrics\n[Instrumental]'), { text: '', instrumental: true, trimmed: 0 });
  assert.deepEqual(readLyrics(''), { text: '', instrumental: false, trimmed: 0 });
});

test('what the trainer says about a song is said in the language of the reader, and the rest is left as it is', () => {
  const heard = explained('no words were heard: written as instrumental');
  assert.match(localize('en', heard), /^No sung words/);
  assert.match(localize('it', heard), /^Non ho sentito/);
  assert.match(localize('en', explained('the transcriber got stuck repeating a passage and was asked again: check these lyrics')), /started again/);
  assert.match(localize('en', explained('the transcriber got stuck repeating a passage: cut where the repetition starts, check the end')), /were cut/);
  assert.equal(localize('it', explained('something else')), 'something else');
});

test('the memory asked for is that of the larger of the steps left', () => {
  const compact = { bytes: 6_233_065_792, modelBytes: 4_683_072_192 }, from = { lyrics: compact, style: compact };
  assert.equal(memoryNeeded(['lyrics', 'score'], 24, from), 8.5);
  assert.equal(memoryNeeded(['style'], 24, from), 8.5);
  assert.equal(memoryNeeded(['score'], 24), 6.5);
  assert.equal(roomFor(compact, 12).layers, 99);
  assert.equal(roomFor(compact, 8).layers, 20);            // a smaller card keeps part of the model in the computer's memory
  assert.equal(roomFor(compact, 6).layers, 4);
  assert.ok(roomFor(compact, 6).needed < roomFor(compact, 8).needed && roomFor(compact, 8).needed < 8);
});

test('the models are found in a folder, each with its own projector', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'frequenza-models-')), put = async (...path) => {
    await mkdir(join(dir, ...path.slice(0, -1)), { recursive: true });
    await writeFile(join(dir, ...path), 'x');
  };
  const server = process.platform === 'win32' ? 'llama-server.exe' : 'llama-server';
  try {
    assert.deepEqual(await findListeners(dir), { lyrics: null, style: null, server: null, corrected: false, whole: false });
    await put('models', 'acestep-transcriber-Q4_K_M.gguf');
    assert.equal((await findListeners(dir)).lyrics, null);                          // a model alone cannot listen
    await put('models', 'acestep-transcriber-mmproj-Q8_0.gguf');
    await put('models', 'acestep-captioner-mmproj-Q8_0.gguf');
    const found = await findListeners(dir);
    assert.equal(found.lyrics.projector, join(dir, 'models', 'acestep-transcriber-mmproj-Q8_0.gguf'));
    assert.equal(found.style, null);
    await put('other', 'ACEStep-Captioner.Q6.gguf');
    await put('other', 'mmproj-model-f16.gguf');
    await put('engine', server);
    const all = await findListeners(dir);
    assert.equal(all.style.model, join(dir, 'other', 'ACEStep-Captioner.Q6.gguf'));
    assert.equal(all.server, join(dir, 'engine', server));
    assert.equal(all.corrected, false);
    await put('full', 'acestep-captioner', 'model-00001-of-00005.safetensors');
    assert.equal((await findListeners(join(dir, 'full'))).whole, true);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('the folder of the models is chosen, refused when it holds none, and forgotten', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'frequenza-folder-')), models = join(dir, 'my models');
  try {
    await mkdir(join(models, 'acestep-captioner'), { recursive: true });
    await assert.rejects(chooseFolder(dir, 'models'), /full path/);
    await assert.rejects(chooseFolder(dir, join(dir, 'nowhere')), /not there/);
    await assert.rejects(chooseFolder(dir, models), /Neither/);
    await writeFile(join(models, 'acestep-captioner', 'model.safetensors'), 'x');
    await assert.rejects(chooseFolder(dir, models), /GGUF/);
    for (const name of ['acestep-captioner.gguf', 'acestep-captioner-mmproj.gguf']) await writeFile(join(models, name), 'x');
    const facts = await chooseFolder(dir, '"' + models + '"');                      // as Windows copies a path
    assert.equal(facts.folder, models);
    assert.equal(typeof spokenKit('it', facts).reason, 'string');
    assert.equal('missing' in spokenKit('en', facts), false);
    assert.equal(facts.from.style.model, join(models, 'acestep-captioner.gguf'));
    assert.deepEqual(await coverList(dir), []);
    assert.equal((await chooseFolder(dir, '')).folder, '');
    assert.equal((await coverKit(dir)).folder, '');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('a transcriber stuck on a passage is asked again, then its loop is cut', async () => {
  const stuck = '# Lyrics\n[Verse]\nla one\n' + 'hook\nline\n'.repeat(9) + 'ho';
  const asked = [], answering = answers => async (prompt, tokens, sampling) => { asked.push(sampling.temperature); return answers.shift(); };
  assert.deepEqual(await writeLyrics(answering([{ text: 'words', cut: false }])), { text: 'words', notes: [] });
  const again = await writeLyrics(answering([{ text: stuck, cut: true }, { text: stuck, cut: true }, { text: 'better', cut: false }]));
  assert.equal(again.text, 'better');
  assert.match(localize('en', explained(again.notes[0])), /started again/);
  const cut = await writeLyrics(answering(Array.from({ length: 4 }, () => ({ text: stuck, cut: true }))));
  assert.equal(cut.text, '# Lyrics\n[Verse]\nla one\nhook\nline\nhook\nline');
  assert.match(localize('en', explained(cut.notes[0])), /were cut/);
  assert.deepEqual(asked, [0, 0, 0.4, 0.7, 0, 0.4, 0.7, 1]);
  const long = await writeLyrics(answering([{ text: 'one\ntwo\nthr', cut: true }]));
  assert.equal(long.text, 'one\ntwo');
  assert.match(localize('en', explained(long.notes[0])), /end is missing/);
  assert.equal(cutLoop('a\n' + 'oh '.repeat(40)), 'a\noh oh');
  assert.equal((await writeStyle(async () => ({ text: 'A slow\nballad. With a pia', cut: true }))).text, 'A slow ballad.');
  await assert.rejects(writeStyle(async () => ({ text: ' ', cut: false })));
  assert.equal(wavFile(Buffer.alloc(8)).length, 52);
});

test('line breaks that came out as a stray "n" are put right by having the model go on from the first', async () => {
  const good = '# Lyrics\n[Verse]\nQuesta sera resto qui da solo\nCon la finestra aperta sul cortile\nE conto le luci dei palazzi\nSenza trovare la tua\nNe resta una sola';
  const broken = '# Lyrics\n[Verse]\nQuesta sera resto qui da solo ncon la finestra aperta sul cortile ne conto le luci dei palazzi nsenza trovare la tua nper ora';
  assert.equal(strayBreaks(good), false);
  assert.equal(strayBreaks(broken), true);
  assert.equal(strayBreaks('Nce vo tiempo\na sera nce sta\ne dimme nce sta\npo nce sta'), false);      // short lines: a dialect
  const asked = [], answers = [{ text: broken, cut: false }, { text: good, cut: false }];
  const mended = await writeLyrics(async (prompt, tokens, sampling, begun) => { asked.push(begun); return answers.shift(); });
  assert.deepEqual(mended, { text: good, notes: [] });
  assert.deepEqual(asked, [undefined, '# Lyrics\n[Verse]\nQuesta sera resto qui da solo\nC']);
  const stuck = [{ text: broken, cut: false }, { text: 'x', cut: true }];
  const plain = await writeLyrics(async () => stuck.shift());
  assert.ok(plain.text.includes('da solo\nCon la') && plain.text.endsWith('la tua\nPer ora'));
  assert.equal(plain.notes.length, 1);
});

test('what is heard goes in the cover: words again without their old notes, the description as a start', () => {
  const cover = { lyrics: 'old', instrumental: false, notes: [explained('no words were heard'), 'kept'], caption: '' };
  take.lyrics(cover, { text: '# Lyrics\n[Verse]\nnew', notes: [] });
  assert.deepEqual([cover.lyrics, cover.instrumental, cover.notes], ['[Verse]\nnew', false, ['kept']]);
  take.lyrics(cover, { text: '# Languages\nen\n# Lyrics\n[Intro]', notes: [] });
  assert.deepEqual([cover.lyrics, cover.instrumental], ['', true]);
  assert.match(localize('en', cover.notes[1]), /^No sung words/);
  take.style(cover, { text: 'A slow ballad.', notes: [] });
  assert.deepEqual([cover.caption, cover.described], ['A slow ballad.', 'A slow ballad.']);
  assert.throws(() => take.score(cover, { text: 'K:C', notes: [] }), /cannot be used/);
});

test('a score is sent as it was heard unless it is moved', () => {
  assert.equal(arrange(kit, score + '\n'), score);
  assert.deepEqual(planOf(kit, score), { bpm: 62, keyscale: 'F# minor', timesignature: 4 });
  const before = kit.parseScore(score), moved = kit.parseScore(arrange(kit, score, { steps: 3, octave: -1 }));
  assert.deepEqual(moved.notes.Vocal.map(note => note.pitch), before.notes.Vocal.map(note => note.pitch + 3 - 12));
  assert.deepEqual(moved.notes.Ins.map(note => note.pitch), before.notes.Ins.map(note => note.pitch + 3));
  assert.deepEqual(moved.chords.map(chord => chord.name), ['Am', 'F']);
  assert.equal(planOf(kit, arrange(kit, score, { steps: 3 })).keyscale, 'A minor');
  assert.equal(movedKey(kit, 'F#m', 3), 'Am');
  assert.equal(movedKey(kit, 'C', -2), 'Bb');
});

test('the cover lasts as long as the original, and follows a tempo changed in the score', () => {
  const heard = kit.totalLength(kit.parseScore(score)) * kit.secondsPerUnit(kit.parseScore(score));
  assert.equal(lengthOf(kit, { seconds: 277.4, score, heard }), 277);
  assert.equal(lengthOf(kit, { seconds: 200, score: score.replace('=62', '=124'), heard }), 100);
  assert.equal(lengthOf(kit, { seconds: 200, score, heard: undefined }), 200);
});

test('a score without bars or notes cannot be followed', () => {
  assert.equal(scoreProblem(score), '');
  assert.notEqual(scoreProblem(''), '');
  assert.notEqual(scoreProblem('K:C\nV: Vocal\nz16|'), '');
});

test('a cover is opened, corrected and removed', { skip: !canTag && 'FFmpeg is missing' }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'frequenza-cover-'));
  try {
    const tone = join(dir, 'tone.mp3'), brief = join(dir, 'brief.wav');
    for (const [file, seconds] of [[tone, 25], [brief, 5]]) {
      assert.equal(spawnSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=220:duration=' + seconds, file]).status, 0);
    }
    const from = file => ({ dir, title: ' A tone ', fetchSource: uploaded(createReadStream(file)) });
    await assert.rejects(makeCover(from(brief)), /at least 20 seconds/);
    await assert.rejects(makeCover({ ...from(tone), fetchSource: (file) => copyFile(join(import.meta.dirname, 'cover.test.mjs'), file) }), /audio/);
    assert.deepEqual(await readdir(join(dir, 'covers')), []);      // nothing is left of what did not work

    const made = await makeCover({ ...from(tone), lyrics: '[Verse - soft]\nla la', score });
    assert.equal(made.title, 'A tone');
    assert.ok(Math.abs(made.seconds - 25) < 0.2, String(made.seconds));
    assert.equal(made.lyrics, '[Verse]\nla la');
    assert.match(spokenCover('en', made).notes.join(), /arrangement/);
    assert.match(spokenCover('it', made).notes.join(), /arrangiamento/);
    assert.deepEqual((await readdir(join(dir, 'covers', made.id))).sort(), ['cover.json', 'song.flac']);
    await assert.rejects(listen({ dir, id: made.id, engine: {} }), /already has lyrics and score/);
    await assert.rejects(listen({ dir, id: made.id, wanted: ['dance'], engine: {} }), /not valid/);

    await Promise.all([saveCover(dir, made.id, { caption: 'piano' }), saveCover(dir, made.id, { steps: -2, octave: 1 })]);
    const saved = await coverFacts(dir, made.id);
    assert.deepEqual([saved.caption, saved.steps, saved.octave, saved.score], ['piano', -2, 1, score]);
    await assert.rejects(saveCover(dir, made.id, { steps: 40 }), /Transposition/);
    await assert.rejects(saveCover(dir, made.id, { lyrics: 'x'.repeat(16001) }), /too long/);
    await assert.rejects(coverFacts(dir, '../..'), /not valid/);

    assert.deepEqual((await coverList(dir)).map(item => [item.id, item.words, item.score]), [[made.id, true, true]]);
    await removeCover(dir, made.id);
    assert.deepEqual(await coverList(dir), []);
    await assert.rejects(removeCover(dir, made.id), /no longer there/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
