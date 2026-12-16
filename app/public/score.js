// The ABC score as ACE Music V1 Flash writes it: two voices (Vocal and Ins), chords in quotes on the Vocal
// voice, whole lengths in L units (1/16 or 1/32), bars always full, ties with "-", rests of several bars
// with "Z", sections as comments ("% chorus"), changes of metre and key on a line of their own.
// Here: reading it into a simple model, writing it back in the same dialect, transposing and MIDI export.
// No dependencies: the same file runs in the page, in the server and in the tests.

const LETTERS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SHARP_ORDER = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
const FIFTHS = {
  major: { C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, 'F#': 6, 'C#': 7, F: -1, Bb: -2, Eb: -3, Ab: -4, Db: -5, Gb: -6, Cb: -7 },
  minor: { A: 0, E: 1, B: 2, 'F#': 3, 'C#': 4, 'G#': 5, 'D#': 6, 'A#': 7, D: -1, G: -2, C: -3, F: -4, Bb: -5, Eb: -6, Ab: -7 }
};
const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
export const VOICES = ['Vocal', 'Ins'];
export const SECTIONS = ['intro', 'verse', 'pre-chorus', 'chorus', 'interlude', 'bridge', 'outro'];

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

export function pitchName(pitch, sharp = true) {
  return (sharp ? SHARP_NAMES : FLAT_NAMES)[((pitch % 12) + 12) % 12] + (Math.floor(pitch / 12) - 1);
}

// The notes of a chord as pitch classes (0–11), from the root up; a bass after "/" comes first.
export function chordTones(name) {
  const match = /^([A-G])([#b]?)([^/]*)(?:\/([A-G])([#b]?))?$/.exec(String(name || '').trim());
  if (!match) return [];
  const shift = mark => mark === '#' ? 1 : mark === 'b' ? -1 : 0;
  const root = (LETTERS[match[1]] + shift(match[2]) + 12) % 12;
  const kind = match[3];
  const minor = /^m(?!aj)/.test(kind), dim = /dim|°/.test(kind), aug = /aug|\+/.test(kind);
  const third = /sus4/.test(kind) ? 5 : /sus2/.test(kind) ? 2 : minor || dim ? 3 : 4;
  const tones = [root, (root + third) % 12, (root + (dim ? 6 : aug ? 8 : 7)) % 12];
  if (/maj7/.test(kind)) tones.push((root + 11) % 12);
  else if (/dim7/.test(kind)) tones.push((root + 9) % 12);
  else if (/7/.test(kind)) tones.push((root + 10) % 12);
  else if (/6/.test(kind)) tones.push((root + 9) % 12);
  if (match[4]) {
    const bass = (LETTERS[match[4]] + shift(match[5]) + 12) % 12;
    return [bass, ...tones.filter(tone => tone !== bass)];
  }
  return tones;
}

const TOKEN = /"([^"]*)"|([\^_=]*)([A-Ga-g])([,']*)(\d*)(-?)|z(\d*)|Z(\d*)|(\|[|\]:]?|:\|)/g;

// ABC text -> model. Times and lengths are in L units from the start of the song. Each problem is the key of a
// text of the interface with its arguments.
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
        if (!voice && seenKey) score.problems.push({ key: 'score.problem.voice', args: [id] });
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
      if (used !== bar.length) score.problems.push({ key: 'score.problem.bar', args: [barIndex[voice] + 1, voice, used, bar.length] });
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
  if (!seenKey) score.problems.push({ key: 'score.problem.key', args: [] });
  score.chords.sort((a, b) => a.start - b.start);
  if (!score.voiceLines.length) score.voiceLines = defaultVoiceLines();
  return score;
}

function defaultVoiceLines() {
  return ['V: Vocal clef=treble name="Vocal Melody" snm="Vocal"', 'V: Ins clef=treble name="Ins Melody" snm="Inst."'];
}

// An empty score with the given number of bars, to start from nothing.
export function emptyScore({ bars = 8, bpm = 90, key = 'C', meter = [4, 4], unit = 16 } = {}) {
  const score = {
    title: '', unit, tempo: { num: 1, den: 4, bpm }, voiceLines: defaultVoiceLines(), bars: [],
    notes: { Vocal: [], Ins: [] }, chords: [], problems: []
  };
  for (let i = 0; i < bars; i++) appendBar(score, { meter, key: keyInfo(key).name });
  return score;
}

export function appendBar(score, like) {
  const last = score.bars.at(-1);
  const source = like || last || { meter: [4, 4], key: 'C' };
  const bar = {
    start: last ? last.start + last.length : 0, length: barLength(score.unit, source.meter),
    meter: [...source.meter], key: source.key, section: null
  };
  score.bars.push(bar);
  return bar;
}

export function totalLength(score) {
  const last = score.bars.at(-1);
  return last ? last.start + last.length : 0;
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

function spell(pitch, key, accidentals) {
  // Choosing the name: the one the key gives without accidentals, if there is one; otherwise sharps in keys
  // with sharps and flats in the others.
  const candidates = [];
  for (const [letter, semitone] of Object.entries(LETTERS)) {
    for (const shift of [0, 1, -1, 2, -2]) {
      if ((((pitch - semitone - shift) % 12) + 12) % 12 === 0) candidates.push({ letter, shift, natural: pitch - shift });
    }
  }
  // Outside the key Flash raises the degree below (#4, raised sixth and seventh in minor, #2 in major);
  // the exceptions are the lowered seventh in major and the lowered second in minor.
  const degree = (((pitch - key.root) % 12) + 12) % 12;
  const lowered = key.minor ? degree === 1 : degree === 10;
  const turn = lowered ? -1 : 1;
  const choice = candidates.find(c => key.signature[c.letter] === c.shift)
    || candidates.find(c => c.shift - key.signature[c.letter] === turn && Math.abs(c.shift) <= 1)
    || candidates.find(c => c.shift === 0) || candidates[0];
  const octave = Math.floor((choice.natural - 60) / 12);
  const text = (octave >= 1 ? choice.letter.toLowerCase() : choice.letter)
    + (octave >= 1 ? "'".repeat(octave - 1) : ','.repeat(-octave));
  const current = accidentals[choice.natural] ?? key.signature[choice.letter];
  if (current === choice.shift) return text;
  accidentals[choice.natural] = choice.shift;
  return ({ '-2': '__', '-1': '_', 0: '=', 1: '^', 2: '^^' })[choice.shift] + text;
}

// Model -> ABC text, in the form Flash writes: four bars a line, the two voices in turn, chords on the Vocal
// voice, a run of silent bars as "Z" or "Zn".
export function writeScore(score) {
  const lines = ['X:1', 'T:' + (score.title || ''), 'M:' + (score.bars[0]?.meter || [4, 4]).join('/'), 'L:1/' + score.unit,
    'Q:' + score.tempo.num + '/' + score.tempo.den + '=' + score.tempo.bpm, ...score.voiceLines, 'K:' + (score.bars[0]?.key || 'C')];
  const cells = { Vocal: [], Ins: [] }, empty = { Vocal: [], Ins: [] };
  for (const voice of VOICES) {
    const notes = [...score.notes[voice]].sort((a, b) => a.start - b.start);
    const chords = voice === 'Vocal' ? [...score.chords].sort((a, b) => a.start - b.start) : [];
    let n = 0, c = 0, carried = null;
    for (const bar of score.bars) {
      const end = bar.start + bar.length, key = keyInfo(bar.key), accidentals = {};
      let text = '', position = bar.start, silent = true;
      const events = [];
      if (carried) { events.push(carried); carried = null; }
      while (n < notes.length && notes[n].start < end) {
        const note = notes[n++];
        events.push({ start: note.start, end: note.start + note.length, pitch: note.pitch });
      }
      const marks = [];
      while (c < chords.length && chords[c].start < end) marks.push(chords[c++]);
      const chordAt = at => {
        let out = '';
        while (marks.length && marks[0].start <= at) out += '"' + marks.shift().name + '"';
        return out;
      };
      // A chord is written in front of a symbol: notes and rests are split where it falls.
      const pieces = until => {
        const out = [];
        let from = position;
        while (from < until) {
          const stop = Math.min(until, marks.find(mark => mark.start > from)?.start ?? until);
          out.push(...splitLength(stop - from, score.unit));
          from = stop;
        }
        return out;
      };
      const rest = until => {
        for (const value of pieces(until)) {
          text += chordAt(position) + 'z' + (value === 1 ? '' : value);
          position += value;
        }
      };
      for (const event of events) {
        const start = Math.max(event.start, position);
        const stop = Math.min(event.end, end);
        if (stop <= start) continue;
        rest(start);
        const parts = pieces(stop);
        parts.forEach((value, index) => {
          const last = index === parts.length - 1;
          text += chordAt(position) + spell(event.pitch, key, accidentals) + (value === 1 ? '' : value)
            + (!last || event.end > end ? '-' : '');
          position += value;
        });
        silent = false;
        if (event.end > end) carried = { start: end, end: event.end, pitch: event.pitch };
      }
      rest(end);
      cells[voice].push(text);
      empty[voice].push(silent && !/"/.test(text));
    }
  }
  // Empty bars in a row on the same line are written "Z" or "Zn".
  const row = (voice, from, to) => {
    let out = '';
    for (let i = from; i < to; i++) {
      if (!empty[voice][i]) { out += cells[voice][i] + '|'; continue; }
      let run = 1;
      while (i + run < to && empty[voice][i + run]) run++;
      out += 'Z' + (run === 1 ? '' : run) + '|';
      i += run - 1;
    }
    return out;
  };
  let index = 0, previous = null;
  while (index < score.bars.length) {
    const bar = score.bars[index];
    if (bar.section) lines.push('% ' + bar.section);
    const changes = [];
    if (previous && previous.meter.join('/') !== bar.meter.join('/')) changes.push('M:' + bar.meter.join('/'));
    if (previous && previous.key !== bar.key) changes.push('K:' + bar.key);
    let end = index + 1;
    while (end < score.bars.length && end - index < 4 && !score.bars[end].section
      && score.bars[end].meter.join('/') === bar.meter.join('/') && score.bars[end].key === bar.key) end++;
    for (const voice of VOICES) lines.push('V: ' + voice, ...changes, row(voice, index, end));
    previous = score.bars[end - 1];
    index = end;
  }
  return lines.join('\n') + '\n';
}

function shiftName(name, steps, sharp) {
  return name.replace(/([A-G])([#b]?)/g, (_, letter, mark) => {
    const pitch = LETTERS[letter] + (mark === '#' ? 1 : mark === 'b' ? -1 : 0) + steps;
    return (sharp ? SHARP_NAMES : FLAT_NAMES)[((pitch % 12) + 12) % 12];
  });
}

// The simplest key name for a root (fewest sharps or flats).
function keyFor(root, minor) {
  const table = FIFTHS[minor ? 'minor' : 'major'];
  const names = Object.keys(table).filter(name => keyInfo(name + (minor ? 'm' : '')).root === root);
  names.sort((a, b) => Math.abs(table[a]) - Math.abs(table[b]) || table[b] - table[a]);
  return names[0] + (minor ? 'm' : '');
}

// Everything up or down by some semitones: notes, chords and key.
export function transpose(score, steps) {
  const keys = new Map();
  for (const bar of score.bars) {
    if (!keys.has(bar.key)) {
      const info = keyInfo(bar.key);
      keys.set(bar.key, keyFor((info.root + steps + 120) % 12, info.minor));
    }
    bar.key = keys.get(bar.key);
  }
  const sharp = keyInfo(score.bars[0]?.key).sharp;
  for (const voice of VOICES) for (const note of score.notes[voice]) note.pitch += steps;
  for (const chord of score.chords) chord.name = shiftName(chord.name, steps, sharp);
  return score;
}

// A voice has one note at a time: the note just placed or moved wins, the others are shortened or removed.
export function settle(score, voice, kept) {
  const out = [];
  const limit = totalLength(score);
  for (const note of score.notes[voice]) {
    if (note === kept) continue;
    const end = note.start + note.length, keptEnd = kept.start + kept.length;
    if (end <= kept.start || note.start >= keptEnd) out.push(note);
    else if (note.start < kept.start) out.push({ ...note, length: kept.start - note.start });
    else if (end > keptEnd) out.push({ ...note, start: keptEnd, length: end - keptEnd });
  }
  kept.start = Math.max(0, Math.min(kept.start, limit - 1));
  kept.length = Math.max(1, Math.min(kept.length, limit - kept.start));
  out.push(kept);
  score.notes[voice] = out.sort((a, b) => a.start - b.start);
  return score;
}

export function secondsPerUnit(score) {
  // Q says how many notes of value num/den there are in a minute; a unit is 1/unit of a whole note.
  return 60 / score.tempo.bpm / (score.unit * score.tempo.num / score.tempo.den);
}

export function sameMusic(a, b) {
  const flat = score => JSON.stringify([
    score.unit, score.tempo, score.bars.map(bar => [bar.start, bar.length, bar.meter, bar.key, bar.section]),
    VOICES.map(voice => [...score.notes[voice]].sort((x, y) => x.start - y.start).map(n => [n.start, n.length, n.pitch])),
    [...score.chords].sort((x, y) => x.start - y.start).map(c => [c.start, c.name])
  ]);
  return flat(a) === flat(b);
}

// Standard MIDI file (format 1): tempo and metre, voice, instrument, chords.
export function toMidi(score) {
  const ppq = 480, tick = ppq * 4 / score.unit;
  const number = (value, bytes) => Array.from({ length: bytes }, (_, i) => (value >> (8 * (bytes - 1 - i))) & 255);
  const variable = value => {
    const out = [value & 127];
    while ((value >>= 7)) out.unshift((value & 127) | 128);
    return out;
  };
  const text = string => [...new TextEncoder().encode(string)];
  const track = (name, events) => {
    events.sort((a, b) => a.at - b.at || a.order - b.order);
    const data = [0, 255, 3, ...variable(text(name).length), ...text(name)];
    let last = 0;
    for (const event of events) {
      data.push(...variable(event.at - last), ...event.bytes);
      last = event.at;
    }
    data.push(0, 255, 47, 0);
    return [77, 84, 114, 107, ...number(data.length, 4), ...data];
  };
  const quarter = 60 / score.tempo.bpm * (1 / 4) / (score.tempo.num / score.tempo.den);
  const control = [{ at: 0, order: 0, bytes: [255, 81, 3, ...number(Math.round(quarter * 1e6), 3)] }];
  let meter = '';
  for (const bar of score.bars) {
    if (bar.meter.join('/') === meter) continue;
    meter = bar.meter.join('/');
    control.push({ at: bar.start * tick, order: 1, bytes: [255, 88, 4, bar.meter[0], Math.log2(bar.meter[1]), 24, 8] });
  }
  const notes = (list, channel, velocity) => list.flatMap(note => [
    { at: note.start * tick, order: 2, bytes: [144 | channel, note.pitch, velocity] },
    { at: (note.start + note.length) * tick, order: 1, bytes: [128 | channel, note.pitch, 0] }
  ]);
  const total = totalLength(score);
  const chords = score.chords.flatMap((chord, index) => {
    const end = score.chords[index + 1]?.start ?? total;
    const tones = chordTones(chord.name);
    return tones.map((tone, i) => ({ start: chord.start, length: end - chord.start, pitch: (i === 0 ? 36 : 48) + tone }));
  });
  const tracks = [track('Tempo', control), track('Voice', notes(score.notes.Vocal, 0, 96)),
    track('Instrument', notes(score.notes.Ins, 1, 88)), track('Chords', notes(chords, 2, 64))];
  return new Uint8Array([77, 84, 104, 100, 0, 0, 0, 6, 0, 1, 0, tracks.length, ...number(ppq, 2), ...tracks.flat()]);
}
