// The score on staves, drawn with lines and curves (no music font): clef, key signature, metre, notes with
// stems, flags or beams, rests, accidentals, ties, chords and section names. A plain, readable notation,
// not a publisher's engraving: one staff for the voice and one for the instrument, each note where it falls
// in time. Reads the model of score.js and draws on the PDF of songpdf.js.
import { parseScore, keyInfo, splitLength, VOICES } from './score.js';

const SP = 5.2;                              // distance between two staff lines, in points
const LETTERS = 'CDEFGAB', NATURAL = [0, 2, 4, 5, 7, 9, 11];
const REFERENCE = { treble: 37, bass: 25 };  // the step of the bottom line: E4 in the treble clef, G2 in the bass clef
// Where the sharps and flats of the key signature go, in steps from the bottom line (treble clef).
const SHARPS = [8, 5, 9, 6, 3, 7, 4], FLATS = [4, 7, 3, 6, 2, 5, 1];

// Note names: 'solfege' = Do Re Mi, 'letters' = C D E; sharps and flats as songbooks write them (Fa#, Sib).
const SOLFEGE = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'];
const noteName = (letter, alter, naming) => (naming === 'solfege' ? SOLFEGE[letter] : LETTERS[letter]) + (alter > 0 ? '#' : alter < 0 ? 'b' : '');

// A chord or a key written with letters, in Do Re Mi: "Bb/D" -> "Sib/Re", "F#m7" -> "Fa#m7"; with the words
// for major and minor of another language, "Eb major" -> "Mib maggiore".
export function solfege(name, words = {}) {
  return String(name ?? '').replace(/(^|\/)([A-G])([#b]?)/g, (_, lead, letter, alter) => lead + SOLFEGE[LETTERS.indexOf(letter)] + alter)
    .replace(/\bmajor\b/i, words.major || 'major').replace(/\bminor\b/i, words.minor || 'minor');
}

// A MIDI pitch written in the key: its step on the staff (octave x 7 + letter) and its accidental.
function spell(pitch, key) {
  const pc = ((pitch % 12) + 12) % 12;
  const place = (letter, alter) => ({ step: Math.floor((pitch - alter) / 12) * 7 + letter, alter });
  for (let letter = 0; letter < 7; letter++) {
    const alter = key.signature[LETTERS[letter]];
    if ((NATURAL[letter] + alter + 12) % 12 === pc) return place(letter, alter);
  }
  if (NATURAL.includes(pc)) return place(NATURAL.indexOf(pc), 0);
  return key.sharp ? place(NATURAL.indexOf((pc + 11) % 12), 1) : place(NATURAL.indexOf((pc + 1) % 12), -1);
}

// A value in L units as a note shape: how many flags, hollow or not, with a stem or not, dotted or not.
function figure(value, unit) {
  const whole = value / unit;
  const dotted = !Number.isInteger(Math.log2(whole));
  const base = dotted ? whole / 1.5 : whole;
  const flags = Math.max(0, Math.round(-Math.log2(base)) - 2);
  return { dotted, flags, hollow: base >= 0.5, stem: base < 1 };
}

// The notes and rests of a voice, bar by bar, already cut into shapes that can be written.
function voicePieces(score, voice) {
  const bars = score.bars.map(() => []);
  const notes = [...score.notes[voice]].sort((a, b) => a.start - b.start);
  let index = 0;
  for (const note of notes) {
    let start = note.start, left = note.length, held = false;      // held: a piece that continues a note already begun
    while (left > 0) {
      while (index < score.bars.length - 1 && start >= score.bars[index].start + score.bars[index].length) index += 1;
      while (index > 0 && start < score.bars[index].start) index -= 1;
      const bar = score.bars[index];
      const room = Math.min(left, bar.start + bar.length - start);
      if (room <= 0) break;
      let at = start;
      for (const value of splitLength(room, score.unit)) {
        bars[index].push({ start: at, value, pitch: note.pitch, tie: true, held });
        held = true;
        at += value;
      }
      start += room; left -= room;
    }
    const last = bars[index].at(-1);
    if (last) last.tie = false;           // the last piece of a note is tied to nothing
  }
  return bars.map((pieces, number) => {
    const bar = score.bars[number], out = [];
    if (!pieces.length) return [{ start: bar.start, value: bar.length, rest: true, full: true }];
    let at = bar.start;
    const rest = until => {
      for (const value of splitLength(until - at, score.unit)) { out.push({ start: at, value, rest: true }); at += value; }
    };
    for (const piece of pieces) {
      if (piece.start > at) rest(piece.start);
      if (piece.start < at) continue;       // two notes overlapping in one voice: the first stays
      out.push(piece);
      at = piece.start + piece.value;
    }
    if (at < bar.start + bar.length) rest(bar.start + bar.length);
    return out;
  });
}

function clefFor(notes) {
  if (!notes.length) return 'treble';
  const sorted = notes.map(note => note.pitch).sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] < 55 ? 'bass' : 'treble';
}

// ---------------------------------------------------------------- signs
function drawClef(pdf, clef, x, staffTop) {
  if (clef === 'bass') {
    const y = staffTop + SP;                 // the F line
    pdf.ellipse(x + 2.2, y, 1.6, 1.6);
    pdf.path([['M', x + 2.2, y], ['C', x + 2.4, y - 5.6, x + 11.4, y - 6, x + 11.4, y + 0.6],
      ['C', x + 11.4, y + 7, x + 6, y + 11.5, x + 1, y + 13.6]], { width: 1.5 });
    pdf.ellipse(x + 14.6, y - SP / 2, 1, 1);
    pdf.ellipse(x + 14.6, y + SP / 2, 1, 1);
    return;
  }
  const y = staffTop + 3 * SP, cx = x + 9.5, u = SP;       // the G line; u = one staff space
  const p = (dx, dy) => [cx + dx * u, y + dy * u];
  // from the curl around the G line, up through the top loop, then the stem down to the bottom curl
  pdf.path([
    ['M', ...p(0.15, 0.55)],
    ['C', ...p(-0.45, 0.75), ...p(-0.9, 0.3), ...p(-0.7, -0.25)],
    ['C', ...p(-0.5, -0.8), ...p(0.35, -0.95), ...p(0.85, -0.45)],
    ['C', ...p(1.4, 0.15), ...p(1.1, 1.05), ...p(0.15, 1.1)],
    ['C', ...p(-0.95, 1.15), ...p(-1.6, 0.2), ...p(-1.25, -0.8)],
    ['C', ...p(-0.9, -1.75), ...p(0.55, -2.6), ...p(0.7, -3.75)],
    ['C', ...p(0.8, -4.6), ...p(0.35, -5.1), ...p(0.0, -4.55)],
    ['C', ...p(-0.35, -4.0), ...p(-0.2, -3.0), ...p(0.0, -1.8)],
    ['L', ...p(0.5, 2.3)],
    ['C', ...p(0.6, 3.0), ...p(0.05, 3.3), ...p(-0.5, 3.05)]
  ], { width: 1.15 });
  pdf.ellipse(...p(-0.55, 2.75), 0.3 * u, 0.3 * u);
}

function drawAccidental(pdf, alter, x, y) {
  const u = SP;
  if (alter > 0) {
    pdf.line(x - 0.28 * u, y - 1.35 * u, x - 0.28 * u, y + 1.45 * u, 0.55);
    pdf.line(x + 0.28 * u, y - 1.45 * u, x + 0.28 * u, y + 1.35 * u, 0.55);
    pdf.line(x - 0.6 * u, y - 0.3 * u, x + 0.6 * u, y - 0.62 * u, 1.3);
    pdf.line(x - 0.6 * u, y + 0.62 * u, x + 0.6 * u, y + 0.3 * u, 1.3);
  } else if (alter < 0) {
    pdf.line(x - 0.32 * u, y - 2.1 * u, x - 0.32 * u, y + 0.55 * u, 0.55);
    pdf.path([['M', x - 0.32 * u, y - 0.3 * u], ['C', x + 0.3 * u, y - 0.95 * u, x + 0.8 * u, y - 0.2 * u, x - 0.32 * u, y + 0.55 * u]], { width: 0.95 });
  } else {
    pdf.line(x - 0.25 * u, y - 1.45 * u, x - 0.25 * u, y + 0.5 * u, 0.55);
    pdf.line(x + 0.25 * u, y - 0.5 * u, x + 0.25 * u, y + 1.45 * u, 0.55);
    pdf.line(x - 0.25 * u, y - 0.3 * u, x + 0.25 * u, y - 0.52 * u, 1.2);
    pdf.line(x - 0.25 * u, y + 0.52 * u, x + 0.25 * u, y + 0.3 * u, 1.2);
  }
}

// The key signature at the start of a staff; returns the room it took.
function drawKey(pdf, key, clef, x, staffTop) {
  const count = Math.abs(key.fifths), shift = clef === 'bass' ? -2 : 0;
  for (let i = 0; i < count; i++) {
    const degree = (key.fifths > 0 ? SHARPS : FLATS)[i] + shift;
    drawAccidental(pdf, key.fifths > 0 ? 1 : -1, x + 3 + i * 5.6, staffTop + 4 * SP - degree * SP / 2);
  }
  return count ? count * 5.6 + 4 : 0;
}

function drawMeter(pdf, meter, x, staffTop) {
  const size = 2 * SP / 0.72;
  for (const [index, value] of meter.entries()) {
    const label = String(value);
    pdf.text(x + (12 - pdf.textWidth(label, size, 'bold')) / 2, staffTop + (index + 1) * 2 * SP, label, { font: 'bold', size });
  }
}

function drawRest(pdf, piece, unit, x, staffTop) {
  const mid = staffTop + 2 * SP, u = SP;
  const shape = figure(piece.value, unit);
  if (piece.full || !shape.stem) pdf.rect(x - 0.65 * u, staffTop + u, 1.3 * u, 0.5 * u);           // whole rest: hangs from the line
  else if (shape.hollow) pdf.rect(x - 0.65 * u, mid - 0.5 * u, 1.3 * u, 0.5 * u);                  // half rest: sits on the line
  else if (!shape.flags) {
    pdf.path([['M', x - 0.25 * u, mid - 1.5 * u], ['L', x + 0.32 * u, mid - 0.7 * u], ['L', x - 0.3 * u, mid + 0.05 * u],
      ['L', x + 0.28 * u, mid + 0.75 * u], ['C', x - 0.55 * u, mid + 0.45 * u, x - 0.65 * u, mid + 1.2 * u, x + 0.05 * u, mid + 1.5 * u]], { width: 1.2 });
  } else {
    const height = 1.1 + (shape.flags - 1) * 0.5;
    pdf.line(x + 0.42 * u, mid - 1.0 * u, x - 0.2 * u, mid + height * u, 0.8);
    for (let i = 0; i < shape.flags; i++) {
      const dy = mid - 0.72 * u + i * u, sx = x + 0.42 * u - (0.28 + i) / (height + 1) * 0.62 * u;
      pdf.ellipse(x - 0.42 * u, dy, 0.27 * u, 0.27 * u);
      pdf.path([['M', x - 0.42 * u, dy + 0.2 * u], ['C', x - 0.1 * u, dy + 0.5 * u, sx - 0.1 * u, dy + 0.3 * u, sx, dy]], { width: 0.7 });
    }
  }
  if (shape.dotted && !piece.full) pdf.ellipse(x + 1.1 * u, mid - 0.5 * u, 0.9, 0.9);
}

// ---------------------------------------------------------------- layout
// Draws the score from `top` down; opens new pages with newPage() (which returns the new top). Returns where
// it ended. naming: '' = the notes alone, 'solfege' = its name under every note (Do Re Mi) and the chords in
// Do Re Mi, 'letters' = the names with letters (C D E).
export function drawScore(pdf, abc, { top, margin = 48, bottom = pdf.height - 54, labels = {}, newPage, naming = '' }) {
  const score = parseScore(abc);
  const voices = VOICES.filter(voice => score.notes[voice].length);
  if (!score.bars.length || !voices.length) {
    pdf.text(margin, top, labels.noScore || '', { font: 'italic', size: 10.5, gray: 0.35 });
    return top + 16;
  }
  const right = pdf.width - margin, unit = score.unit;
  const clefs = Object.fromEntries(voices.map(voice => [voice, clefFor(score.notes[voice])]));
  const pieces = Object.fromEntries(voices.map(voice => [voice, voicePieces(score, voice)]));
  const names = voices.length === 2 ? [labels.upper, labels.lower] : [voices[0] === 'Vocal' ? labels.voiceOnly : labels.insOnly];
  const beat = score.tempo.den ? `1/${score.tempo.den}` : '1/4';
  const legend = [...names.filter(Boolean), `${labels.tempo || 'Tempo'}: ${score.tempo.bpm} (${beat})`].join('   ·   ');
  pdf.text(margin, top, legend, { size: 8.5, gray: 0.35 });
  top += 14;

  // how wide each bar is: the shorter its notes, the wider
  const widths = score.bars.map((bar, index) => {
    const smallest = Math.min(...voices.flatMap(voice => pieces[voice][index].filter(piece => !piece.full).map(piece => piece.value)), bar.length);
    return Math.max(62, Math.min(right - margin - 70, bar.length / smallest * 12.5 + 16));
  });
  const changed = (index, field) => index > 0 && String(score.bars[index][field]) !== String(score.bars[index - 1][field]);
  const hasHeader = score.chords.length || score.bars.some(bar => bar.section);
  const header = hasHeader ? 27 : 10, staffGap = 9.5 * SP;
  const namesRoom = naming ? 12 : 0;         // the extra room for the lines of names under each staff

  let first = 0;
  while (first < score.bars.length) {
    // the bars of this system
    const key = keyInfo(score.bars[first].key);
    const prefix = 24 + (Math.abs(key.fifths) ? Math.abs(key.fifths) * 5.6 + 4 : 0) + (first === 0 || changed(first, 'meter') ? 16 : 0);
    const room = right - margin - prefix;
    let last = first, used = 0;
    const extra = index => (index > first && changed(index, 'meter') ? 16 : 0) + (index > first && changed(index, 'key') ? Math.abs(keyInfo(score.bars[index].key).fifths) * 5.6 + 8 : 0);
    while (last < score.bars.length && (last === first || used + widths[last] + extra(last) <= room)) { used += widths[last] + extra(last); last += 1; }
    const fixed = Array.from({ length: last - first }, (_, i) => extra(first + i)).reduce((a, b) => a + b, 0);
    const ending = last === score.bars.length;
    const stretch = Math.min(ending ? 1.25 : 10, (room - fixed) / (used - fixed));

    // by how many steps the notes of this system leave the staff, above and below: the room grows to fit
    const reach = voices.map(voice => {
      let high = 0, low = 0;
      for (let index = first; index < last; index++) for (const piece of pieces[voice][index]) {
        if (piece.rest) continue;
        const offset = spell(piece.pitch, keyInfo(score.bars[index].key)).step - REFERENCE[clefs[voice]];
        high = Math.max(high, offset - 8); low = Math.max(low, -1 - offset);
      }
      return { high: Math.min(high, 24) * SP / 2, low: Math.min(low, 24) * SP / 2 };
    });
    const staffTops = [header + reach[0].high];
    for (let row = 1; row < voices.length; row++) {
      staffTops.push(staffTops[row - 1] + 4 * SP + Math.max(staffGap, reach[row - 1].low + reach[row].high + 4.5 * SP) + namesRoom);
    }
    const systemHeight = staffTops.at(-1) + 4 * SP + Math.max(30, reach.at(-1).low + 16) + namesRoom;
    if (top + systemHeight > bottom && newPage) top = newPage();
    for (let row = 0; row < voices.length; row++) staffTops[row] += top;
    const staffBottom = staffTops.at(-1) + 4 * SP;

    // where each bar of the system starts and how wide it is
    let x = margin + prefix;
    const frames = [];
    for (let index = first; index < last; index++) {
      const lead = extra(index);
      frames.push({ index, x: x + lead, lead: x, width: widths[index] * stretch });
      x += lead + widths[index] * stretch;
    }
    const end = x;
    const timeX = (frame, time) => {
      const bar = score.bars[frame.index];
      return frame.x + 10 + (time - bar.start) / bar.length * (frame.width - 16);
    };

    pdf.text(margin, staffTops[0] - 4, String(first + 1), { size: 6.5, gray: 0.45 });
    voices.forEach((voice, row) => {
      const staffTop = staffTops[row], clef = clefs[voice], reference = REFERENCE[clef];
      const stepY = step => staffTop + 4 * SP - (step - reference) * SP / 2;
      for (let lineIndex = 0; lineIndex < 5; lineIndex++) pdf.line(margin, staffTop + lineIndex * SP, end, staffTop + lineIndex * SP, 0.45, 0.25);
      drawClef(pdf, clef, margin + 2, staffTop);
      let at = margin + 24 + drawKey(pdf, key, clef, margin + 22, staffTop);
      if (first === 0 || changed(first, 'meter')) drawMeter(pdf, score.bars[first].meter, at, staffTop);

      // note names go under the staff, below its lowest note; on two lines where they are close together
      const nameBase = staffTop + 4 * SP + Math.max(reach[row].low ? reach[row].low + SP / 2 + 3 : 0, 2.2 * SP) + 7;
      const nameEnd = [-1e9, -1e9];
      for (const frame of frames) {
        const bar = score.bars[frame.index], barKey = keyInfo(bar.key);
        if (frame.x > frame.lead) {              // a change of metre or key inside the system
          let changeX = frame.lead + 4;
          if (changed(frame.index, 'key')) changeX += drawKey(pdf, barKey, clef, changeX, staffTop) + 2;
          if (changed(frame.index, 'meter')) drawMeter(pdf, bar.meter, changeX, staffTop);
        }
        pdf.line(frame.x + frame.width, staffTop, frame.x + frame.width, staffTop + 4 * SP, 0.6);
        const list = pieces[voice][frame.index];
        const state = {};                        // the accidentals already written in this bar, by step
        const beatLength = bar.meter[1] === 8 && bar.meter[0] % 3 === 0 ? unit * 3 / 8 : unit / bar.meter[1];
        const drawn = [];
        for (const piece of list) {
          const px = piece.full ? frame.x + frame.width / 2 : timeX(frame, piece.start);
          if (piece.rest) { drawRest(pdf, piece, unit, px, staffTop); drawn.push(null); continue; }
          const shape = figure(piece.value, unit), spelled = spell(piece.pitch, barKey);
          const py = stepY(spelled.step), offset = spelled.step - reference;
          for (let ledger = -2; ledger >= offset; ledger -= 2) pdf.line(px - 1.05 * SP, stepY(reference + ledger), px + 1.05 * SP, stepY(reference + ledger), 0.5);
          for (let ledger = 10; ledger <= offset; ledger += 2) pdf.line(px - 1.05 * SP, stepY(reference + ledger), px + 1.05 * SP, stepY(reference + ledger), 0.5);
          const usual = barKey.signature[LETTERS[((spelled.step % 7) + 7) % 7]];
          if ((state[spelled.step] ?? usual) !== spelled.alter) drawAccidental(pdf, spelled.alter, px - 1.55 * SP, py);
          state[spelled.step] = spelled.alter;
          pdf.ellipse(px, py, 0.64 * SP, 0.45 * SP, { rotate: -0.35, fill: !shape.hollow, width: 1 });
          if (shape.dotted) pdf.ellipse(px + 1.25 * SP, py - (offset % 2 === 0 ? SP / 2 : 0), 0.9, 0.9);
          if (naming && !piece.held) {
            const label = noteName(((spelled.step % 7) + 7) % 7, spelled.alter, naming), from = px - pdf.textWidth(label, 6.5) / 2;
            const line = from >= nameEnd[0] + 1.5 || from < nameEnd[1] + 1.5 ? 0 : 1;
            pdf.text(from, nameBase + line * 6.5, label, { size: 6.5, gray: 0.15 });
            nameEnd[line] = Math.max(nameEnd[line], from + pdf.textWidth(label, 6.5));
          }
          drawn.push({ piece, shape, px, py, offset, group: Math.floor((piece.start - bar.start) / beatLength) });
        }
        // stems, flags and beams: flagged notes within the same beat of the bar are joined
        for (let i = 0; i < drawn.length; i++) {
          const note = drawn[i];
          if (!note || !note.shape.stem) continue;
          const group = [note];
          if (note.shape.flags) {
            while (drawn[i + 1] && drawn[i + 1].shape.flags && drawn[i + 1].group === note.group) group.push(drawn[++i]);
          }
          const up = group.reduce((sum, member) => sum + member.offset, 0) / group.length < 4;
          const stemX = member => member.px + (up ? 0.6 : -0.6) * SP;
          if (group.length === 1) {
            const tip = note.py + (up ? -3.4 : 3.4) * SP;
            pdf.line(stemX(note), note.py, stemX(note), tip, 0.7);
            for (let flag = 0; flag < note.shape.flags; flag++) {
              const fy = tip + (up ? flag : -flag) * 0.8 * SP;
              pdf.path([['M', stemX(note), fy], ['C', stemX(note) + 0.2 * SP, fy + (up ? 0.9 : -0.9) * SP, stemX(note) + 1.2 * SP,
                fy + (up ? 0.9 : -0.9) * SP, stemX(note) + 0.95 * SP, fy + (up ? 2.1 : -2.1) * SP]], { width: 1 });
            }
            continue;
          }
          const edge = up ? Math.min(...group.map(member => member.py)) - 3.4 * SP : Math.max(...group.map(member => member.py)) + 3.4 * SP;
          for (const member of group) pdf.line(stemX(member), member.py, stemX(member), edge, 0.7);
          const thick = 0.45 * SP, levelY = level => edge + (up ? level : -level) * 0.75 * SP - (up ? 0 : thick);
          pdf.rect(stemX(group[0]), levelY(0), stemX(group.at(-1)) - stemX(group[0]), thick);
          for (let level = 1; level < 4; level++) {
            for (let m = 0; m < group.length; m++) {
              if (group[m].shape.flags <= level) continue;
              const next = group[m + 1], previous = group[m - 1];
              if (next && next.shape.flags > level) pdf.rect(stemX(group[m]), levelY(level), stemX(next) - stemX(group[m]), thick);
              else if (!(previous && previous.shape.flags > level)) {      // a shorter note on its own: a half beam
                const stub = 1.1 * SP * (next ? 1 : -1);
                pdf.rect(Math.min(stemX(group[m]), stemX(group[m]) + stub), levelY(level), Math.abs(stub), thick);
              }
            }
          }
        }
        // ties, to the next piece of the same note
        drawn.forEach((note, i) => {
          if (!note || !note.piece.tie) return;
          const next = drawn[i + 1];
          const over = note.offset >= 4 ? -1 : 1;                  // on the side away from the stem
          const from = note.px + 0.75 * SP, to = next && !next.piece?.rest ? next.px - 0.75 * SP : frame.x + frame.width - 1.5;
          const y0 = note.py + over * 0.75 * SP, bend = over * Math.min(1.3 * SP, 2 + (to - from) * 0.12);
          if (to > from) pdf.path([['M', from, y0], ['C', from + (to - from) * 0.25, y0 + bend, from + (to - from) * 0.75, y0 + bend, to, y0]], { width: 0.7 });
        });
      }
    });
    // the line joining the staves on the left, and the double bar at the end of the song
    pdf.line(margin, staffTops[0], margin, staffBottom, 0.8);
    if (ending) for (const staffTop of staffTops) pdf.line(end - 2.4, staffTop, end - 2.4, staffTop + 4 * SP, 0.6), pdf.line(end, staffTop, end, staffTop + 4 * SP, 1.6);

    // sections and chords above the first staff
    let chordEnd = 0;
    for (const frame of frames) {
      const bar = score.bars[frame.index];
      if (bar.section) pdf.text(frame.x + 2, top + 7, String(bar.section).toUpperCase(), { font: 'bold', size: 7.5, gray: 0.3 });
      for (const chord of score.chords) {
        if (chord.start < bar.start || chord.start >= bar.start + bar.length) continue;
        const chordX = Math.max(timeX(frame, chord.start) - 3, chordEnd + 3);
        const shown = naming === 'solfege' ? solfege(chord.name) : chord.name;
        pdf.text(chordX, top + 19, shown, { font: 'bold', size: 9 });
        chordEnd = chordX + pdf.textWidth(shown, 9, 'bold');
      }
    }
    top += systemHeight;
    first = last;
  }
  return top;
}
