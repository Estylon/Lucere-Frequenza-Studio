// Cover: the texts read from what the listening programs write, the score moved to another key, and a cover's folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { copyFile, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { canTag } from '../media.mjs';
import { coverFacts, coverList, explained, listen, makeCover, memoryNeeded, readLyrics, removeCover, saveCover, scoreProblem, spokenCover, uploaded } from '../cover.mjs';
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
  assert.equal(memoryNeeded(['lyrics', 'score'], 24), 8.5);
  assert.equal(memoryNeeded(['score'], 24), 6.5);
  assert.equal(memoryNeeded(['lyrics', 'score'], 8), 6.5);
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
