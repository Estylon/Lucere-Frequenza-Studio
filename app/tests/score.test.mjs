// Reading and writing the ABC score of Flash: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseScore, writeScore, sameMusic, transpose, splitLength, settle, toMidi, emptyScore, appendBar,
  totalLength, keyInfo, chordTones, secondsPerUnit
} from '../public/score.js';

const plain = `X:1
T:
M:4/4
L:1/16
Q:1/4=89
V: Vocal clef=treble name="Vocal Melody" snm="Vocal"
V: Ins clef=treble name="Ins Melody" snm="Inst."
K:Eb
% intro
V: Vocal
z12"Eb"z4|"Eb"z16|"Bb/D"z16|"Cm7"z16|
V: Ins
z12B2e2|f2e2f2e2f4g4|B8z2B2d2e2|f2e2f2e2f4g4|
% verse
V: Vocal
"Bb"z16|"Abmaj7"z16|"Gm7"z16|"Fm7"z16|
V: Ins
d6B4B2c2d2|e6c4c2d2e2|f6b8B2|Z|
`;

// Ties over the bar line, rests of several bars, accidentals that last until the end of the bar,
// a change of metre and of key halfway, unit 1/32.
const rich = `X:1
T:
M:4/4
L:1/32
Q:1/4=99
V: Vocal clef=treble name="Vocal Melody" snm="Vocal"
V: Ins clef=treble name="Ins Melody" snm="Inst."
K:D#m
% intro
V: Vocal
"D#m"z32|"D#m"z8D,4D,4D,4D,4A,4A,4|"B"z24z6A,2|"D#m"A16G16|
V: Ins
Z|z8G4A16-A4-|A4z4B4c4B4G4F4E4|D4=C12z12^C4|
% chorus
V: Vocal
"D#m"d4A4z12A4A4A4|"D#m"f8e8d8c4A4-|"B"A4F4z12A4A4A4|
V: Ins
Z3|
V: Vocal
M:7/8
"D#m"z24z4|
V: Ins
M:7/8
Z|
V: Vocal
M:4/4
K:Em
"Em"e32-|"Em"e32|
V: Ins
M:4/4
K:Em
z16^d4d4=d8|Z|
`;

test('a score reads into bars, notes and chords', () => {
  const score = parseScore(plain);
  assert.deepEqual(score.problems, []);
  assert.equal(score.bars.length, 8);
  assert.equal(score.unit, 16);
  assert.equal(score.tempo.bpm, 89);
  assert.equal(score.bars[0].key, 'Eb');
  assert.equal(score.bars[0].section, 'intro');
  assert.equal(score.bars[4].section, 'verse');
  assert.deepEqual(score.chords.map(chord => [chord.start, chord.name]).slice(0, 3), [[12, 'Eb'], [16, 'Eb'], [32, 'Bb/D']]);
  // "B2" in E flat is the B flat above middle C; "e2" is an E flat an octave higher
  assert.deepEqual(score.notes.Ins.slice(0, 2), [{ start: 12, length: 2, pitch: 70 }, { start: 14, length: 2, pitch: 75 }]);
  assert.equal(score.notes.Vocal.length, 0);
  assert.equal(totalLength(score), 128);
  assert.ok(Math.abs(secondsPerUnit(score) - 60 / 89 / 4) < 1e-9);
});

test('ties, long rests, accidentals and changes of metre and key are understood', () => {
  const score = parseScore(rich);
  assert.deepEqual(score.problems, []);
  assert.equal(score.bars.length, 10);
  assert.deepEqual(score.bars[7].meter, [7, 8]);
  assert.equal(score.bars[7].length, 28);
  assert.equal(score.bars[8].key, 'Em');
  // a note tied over the bar line is one note: 16 + 4 + 4
  const tied = score.notes.Ins.find(note => note.start === 32 + 12);
  assert.deepEqual(tied, { start: 44, length: 24, pitch: 70 });
  // "=C" takes away the sharp of the key, "^C" a little later puts it back
  const fourth = score.notes.Ins.filter(note => note.start >= 96 && note.start < 128).map(note => note.pitch);
  assert.deepEqual(fourth, [63, 60, 61]);
  // "^d d =d": the sharp holds for the second note too, not for the third
  assert.deepEqual(score.notes.Ins.slice(-3).map(note => note.pitch), [75, 75, 74]);
  // the note held for two bars
  assert.deepEqual(score.notes.Vocal.at(-1), { start: 252, length: 64, pitch: 76 });
});

test('writing a score back gives the same music, in the form the engine accepts', () => {
  for (const text of [plain, rich]) {
    const first = parseScore(text);
    const written = writeScore(first);
    const second = parseScore(written);
    assert.deepEqual(second.problems, []);
    assert.ok(sameMusic(first, second));
    // the lines the engine reads for key, tempo and metre
    assert.match(written, /^K:\s*([A-G])([#b]?)(m|min|minor|maj|major)?\s*$/m);
    assert.match(written, /^Q:\s*(\d+)\/(\d+)\s*=\s*(\d+(?:\.\d+)?)\s*$/m);
    assert.match(written, /^M:\s*(\d+)\/(\d+)\s*$/m);
    assert.ok(written.trimEnd().endsWith('|'));
  }
  assert.equal(writeScore(parseScore(plain)), plain);
  // same music, spelt as Flash does the raised sixth in minor (B sharp, not C natural)
  assert.equal(writeScore(parseScore(rich)), rich.replace('D4=C12z12^C4', 'D4^B,12z12C4'));
});

test('lengths are written as the note values Flash uses', () => {
  assert.deepEqual(splitLength(20, 32), [16, 4]);
  assert.deepEqual(splitLength(11, 16), [8, 3]);
  assert.deepEqual(splitLength(28, 32), [24, 4]);
  assert.deepEqual(splitLength(16, 16), [16]);
});

test('transposing moves notes, chords and key together', () => {
  const score = transpose(parseScore(plain), 6);
  assert.equal(score.bars[0].key, 'A');
  assert.equal(score.chords[2].name, 'E/G#');
  assert.equal(score.notes.Ins[0].pitch, 76);
  const again = parseScore(writeScore(score));
  assert.ok(sameMusic(score, again));
  assert.equal(transpose(parseScore(rich), -1).bars[0].key, 'Dm');
});

test('a voice stays one note at a time: the note just placed wins', () => {
  const score = emptyScore({ bars: 2, key: 'C' });
  score.notes.Ins = [{ start: 0, length: 8, pitch: 60 }, { start: 8, length: 8, pitch: 62 }];
  const placed = { start: 4, length: 8, pitch: 72 };
  score.notes.Ins.push(placed);
  settle(score, 'Ins', placed);
  assert.deepEqual(score.notes.Ins, [{ start: 0, length: 4, pitch: 60 }, { start: 4, length: 8, pitch: 72 }, { start: 12, length: 4, pitch: 62 }]);
  appendBar(score);
  assert.equal(score.bars.length, 3);
  assert.equal(parseScore(writeScore(score)).bars.length, 3);
});

test('keys, chords and the MIDI file', () => {
  assert.deepEqual(keyInfo('D#m').fifths, 6);
  assert.deepEqual(chordTones('Cm7'), [0, 3, 7, 10]);
  assert.deepEqual(chordTones('Bb/D'), [2, 10, 5]);
  const midi = toMidi(parseScore(plain));
  assert.equal(String.fromCharCode(...midi.slice(0, 4)), 'MThd');
  assert.equal(midi[11], 4);
  assert.equal(midi[12] * 256 + midi[13], 480);
});

test('what cannot be read is told as a text of the interface', () => {
  const score = parseScore('X:1\nM:4/4\nL:1/16\nK:C\nV: Vocal\nC8|\nV: Drums\nC16|');
  assert.deepEqual(score.problems, [
    { key: 'score.problem.bar', args: [1, 'Vocal', 8, 16] }, { key: 'score.problem.voice', args: ['Drums'] }
  ]);
  assert.deepEqual(parseScore('C16|').problems, [{ key: 'score.problem.key', args: [] }]);
});
