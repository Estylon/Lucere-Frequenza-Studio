// The ABC score as ACE Music V1 Flash writes it: two voices (Vocal and Ins), chords in quotes on the Vocal
// voice, whole lengths in L units (1/16 or 1/32), bars always full, ties with "-", rests of several bars
// with "Z", sections as comments ("% chorus"), changes of metre and key on a line of their own.
// Here: reading it into a simple model, for the score of the song sheet (sheet.js). No dependencies.

const LETTERS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SHARP_ORDER = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
const FIFTHS = {
  major: { C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, 'F#': 6, 'C#': 7, F: -1, Bb: -2, Eb: -3, Ab: -4, Db: -5, Gb: -6, Cb: -7 },
  minor: { A: 0, E: 1, B: 2, 'F#': 3, 'C#': 4, 'G#': 5, 'D#': 6, 'A#': 7, D: -1, G: -2, C: -3, F: -4, Bb: -5, Eb: -6, Ab: -7 }
};
export const VOICES = ['Vocal', 'Ins'];

export function keyInfo(key) {
  const match = /^([A-G][#b]?)(m|min|minor|maj|major)?$/.exec(String(key || 'C').trim()) || ['', 'C', ''];
  const minor = ['m', 'min', 'minor'].includes(match[2]);
  const fifths = FIFTHS[minor ? 'minor' : 'major'][match[1]] ?? 0;
  const signature = { C: 0, D: 0, E: 0, F: 0, G: 0, A: 0, B: 0 };
  for (let i = 0; i < Math.abs(fifths); i++) {
    if (fifths > 0) signature[SHARP_ORDER[i]] = 1;
    else signature[SHARP_ORDER[6 - i]] = -1;
  }
  const root = (LETTERS[match[1][0]] + (match[1][1] === '#' ? 1 : match[1][1] === 'b' ? -1 : 0) + 12) % 12;
  return { name: match[1] + (minor ? 'm' : ''), root, minor, fifths, signature, sharp: fifths >= 0 };
}

export function barLength(unit, meter) { return unit * meter[0] / meter[1]; }

const TOKEN = /"([^"]*)"|([\^_=]*)([A-Ga-g])([,']*)(\d*)(-?)|z(\d*)|Z(\d*)|(\|[|\]:]?|:\|)/g;

// ABC text -> model. Times and lengths are in L units from the start of the song.
//   { title, unit, tempo: {num, den, bpm}, voiceLines, bars: [{start, length, meter, key, section}],
//     notes: {Vocal: [{start, length, pitch}], Ins: [...]}, chords: [{start, name}], problems: [] }
export function parseScore(text) {
  const score = {
    title: '', unit: 16, tempo: { num: 1, den: 4, bpm: 90 }, voiceLines: [], bars: [],
    notes: { Vocal: [], Ins: [] }, chords: [], problems: []
  };
  let meter = [4, 4], key = 'C', voice = null, section = null, seenKey = false;
  const cursor = { Vocal: 0, Ins: 0 }, barIndex = { Vocal: 0, Ins: 0 }, open = { Vocal: null, Ins: null };
  const state = { Vocal: { meter, key }, Ins: { meter, key } };
  // Bars are the grid the two voices share: the first voice to reach a bar creates it.
  const barAt = (name, index) => {
    while (score.bars.length <= index) {
      const last = score.bars.at(-1);
      const own = state[name];
      score.bars.push({
        start: last ? last.start + last.length : 0, length: barLength(score.unit, own.meter),
        meter: [...own.meter], key: own.key, section: null
      });
    }
    return score.bars[index];
  };
  for (const raw of String(text || '').replace(/\r/g, '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('%')) { section = line.replace(/^%+\s*/, '').trim() || null; continue; }
    const field = /^([A-Za-z]):\s*(.*)$/.exec(line);
    if (field) {
      const [, name, value] = field;
      if (name === 'V') {
        const id = value.split(/\s+/)[0];
        if (/\s(clef|name|snm)=/.test(' ' + value) && !seenKey) score.voiceLines.push(line);
        voice = VOICES.includes(id) ? id : null;
        if (!voice && seenKey) score.problems.push('Unknown voice: ' + id);
      } else if (name === 'T') score.title = value;
      else if (name === 'L') score.unit = Number(/1\/(\d+)/.exec(value)?.[1]) || 16;
      else if (name === 'Q') {
        const tempo = /(\d+)\/(\d+)\s*=\s*(\d+(?:\.\d+)?)/.exec(value);
        if (tempo) score.tempo = { num: Number(tempo[1]), den: Number(tempo[2]), bpm: Number(tempo[3]) };
      } else if (name === 'M') {
        const parts = /(\d+)\/(\d+)/.exec(value);
        const next = parts ? [Number(parts[1]), Number(parts[2])] : [4, 4];
        if (!seenKey) { meter = next; state.Vocal.meter = state.Ins.meter = next; }
        else if (voice) state[voice].meter = next;
      } else if (name === 'K') {
        const next = keyInfo(value.split(/\s+/)[0]).name;
        if (!seenKey) { key = next; state.Vocal.key = state.Ins.key = next; seenKey = true; }
        else if (voice) state[voice].key = next;
      }
      continue;
    }
    if (!voice || !seenKey) continue;
    let accidentals = {}, signature = keyInfo(state[voice].key).signature;
    let bar = barAt(voice, barIndex[voice]);
    if (section) { if (!bar.section) bar.section = section; section = null; }
    let used = cursor[voice] - bar.start;
    const closeBar = () => {
      if (used !== bar.length) score.problems.push('Bar ' + (barIndex[voice] + 1) + ' (' + voice + '): ' + used + ' long instead of ' + bar.length);
      cursor[voice] = bar.start + bar.length;
      barIndex[voice] += 1;
      accidentals = {};
      used = 0;
    };
    for (const token of line.matchAll(TOKEN)) {
      const [, chord, mark, letter, octave, count, tie, rest, multi, barline] = token;
      if (barline !== undefined) {
        if (used > 0) closeBar();
        continue;
      }
      if (used === 0) {
        bar = barAt(voice, barIndex[voice]);
        signature = keyInfo(state[voice].key).signature;
      }
      if (chord !== undefined) {
        if (chord.trim()) score.chords.push({ start: bar.start + used, name: chord.trim() });
      } else if (multi !== undefined) {
        open[voice] = null;
        for (let i = 0; i < (Number(multi) || 1); i++) {
          bar = barAt(voice, barIndex[voice]);
          used = bar.length;
          closeBar();
        }
        used = 0;
      } else if (rest !== undefined) {
        open[voice] = null;
        used += Number(rest) || 1;
      } else if (letter) {
        const base = letter.toUpperCase();
        const natural = 60 + LETTERS[base] + (letter === base ? 0 : 12)
          + 12 * (octave.split("'").length - 1) - 12 * (octave.split(',').length - 1);
        if (mark) accidentals[natural] = mark === '=' ? 0 : mark.split('^').length - mark.split('_').length;
        const tied = open[voice];
        const length = Number(count) || 1, start = bar.start + used;
        const held = tied && tied.natural === natural && !mark && tied.note.start + tied.note.length === start;
        const pitch = held ? tied.note.pitch : natural + (accidentals[natural] ?? signature[base]);
        let note = tied?.note;
        if (tied && note.pitch === pitch && note.start + note.length === start) note.length += length;
        else score.notes[voice].push(note = { start, length, pitch });
        open[voice] = tie ? { note, natural } : null;
        used += length;
      }
    }
    if (used > 0) closeBar();
  }
  if (!seenKey) score.problems.push('The K: line with the key is missing.');
  score.chords.sort((a, b) => a.start - b.start);
  if (!score.voiceLines.length) score.voiceLines = defaultVoiceLines();
  return score;
}

function defaultVoiceLines() {
  return ['V: Vocal clef=treble name="Vocal Melody" snm="Vocal"', 'V: Ins clef=treble name="Ins Melody" snm="Inst."'];
}

// A length as a sum of the values Flash uses: plain or dotted notes (1 2 3 4 6 8 12 16...), largest first;
// so 20 becomes 16+4 and 11 becomes 8+3, as in its scores.
export function splitLength(length, unit) {
  const values = [];
  for (let value = unit; value >= 1; value /= 2) {
    if (Number.isInteger(value * 1.5)) values.push(value * 1.5);
    values.push(value);
  }
  values.sort((x, y) => y - x);
  const out = [];
  for (let left = length; left > 0;) {
    const value = values.find(v => v <= left) || left;
    out.push(value);
    left -= value;
  }
  return out;
}
