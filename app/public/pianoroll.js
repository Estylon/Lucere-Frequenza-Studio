// The piano roll of the score: the voice's tune, the instrument's tune and the chords on a grid of bars and
// pitches. It is drawn on a canvas as wide as the window and scrolls virtually, so a song of a hundred bars costs
// no more than one of eight. With editable: false it is only a view that follows the listening; otherwise notes
// are added, moved, lengthened and removed.
import { t, currentLanguage } from './i18n.js';
import { VOICES, totalLength, settle, keyInfo, pitchName, chordTones, secondsPerUnit } from './score.js';

const GUTTER = 46, HEAD = 18, CHORDS = 24, TOP = HEAD + CHORDS;
const CHORD_NAME = /^[A-G][#b]?[A-Za-z0-9+°#]{0,10}(?:\/[A-G][#b]?)?$/;
const BLACK = new Set([1, 3, 6, 8, 10]);
// Note names in Italian; in English the letters of the score are enough.
const ITALIAN = {
  sharp: ['Do', 'Do♯', 'Re', 'Re♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'],
  flat: ['Do', 'Re♭', 'Re', 'Mi♭', 'Mi', 'Fa', 'Sol♭', 'Sol', 'La♭', 'La', 'Si♭', 'Si']
};
const FONT = '"Segoe UI", system-ui, sans-serif';

export function createRoll(host, options = {}) {
  const editable = options.editable !== false;
  const height = options.height || 380;
  const style = getComputedStyle(document.documentElement);
  const color = (name, fallback) => style.getPropertyValue(name).trim() || fallback;
  const paint = {
    bg: color('--input', '#16131c'), panel: color('--panel', '#1c1822'), line: color('--line', '#393240'),
    text: color('--text', '#faf4ff'), muted: color('--muted', '#b6aabf'), Vocal: color('--accent', '#ffb87d'),
    Ins: color('--lavender', '#d3b6ff'), cursor: color('--green', '#9de3b8')
  };
  host.classList.add('roll-host');
  const scroller = document.createElement('div');
  scroller.className = 'roll';
  scroller.tabIndex = 0;
  scroller.setAttribute('role', 'application');
  const canvas = document.createElement('canvas');
  if (editable) canvas.style.touchAction = 'none';
  const span = document.createElement('div');
  span.className = 'roll-span';
  scroller.append(canvas, span);
  const chordInput = document.createElement('input');
  chordInput.className = 'roll-chord';
  chordInput.maxLength = 16;
  chordInput.hidden = true;
  chordInput.spellcheck = false;
  function label() {
    scroller.setAttribute('aria-label', t(editable ? 'roll.aria.edit' : 'roll.aria.view'));
    chordInput.setAttribute('aria-label', t('roll.chord.aria'));
  }
  label();
  host.append(scroller, chordInput);
  const ctx = canvas.getContext('2d');
  const view = {
    score: null, voice: 'Ins', snap: 4, zoom: options.zoom || 36, cursor: null, selected: null,
    lo: 55, hi: 84, row: 10, width: 0, height, drag: null, length: 0, editing: null
  };
  const undoStack = [], redoStack = [];
  let sound = null, master = null, playing = null;

  const ppu = () => view.zoom * 4 / view.score.unit;
  const xOf = units => GUTTER + units * ppu() - scroller.scrollLeft;
  const unitsAt = x => (x - GUTTER + scroller.scrollLeft) / ppu();
  const yOf = pitch => Math.round(TOP + (view.hi - pitch) * view.row);
  const pitchAt = y => view.hi - Math.floor((y - TOP) / view.row);
  const total = () => totalLength(view.score);
  const snapshot = () => JSON.stringify(view.score);
  const state = () => options.onState?.();

  function barIndexAt(units) {
    const bars = view.score.bars;
    for (let i = bars.length - 1; i >= 0; i--) if (units >= bars[i].start) return i;
    return 0;
  }

  function fit() {
    const pitches = VOICES.flatMap(voice => view.score.notes[voice].map(note => note.pitch));
    let lo = pitches.length ? Math.min(...pitches) - 4 : 57, hi = pitches.length ? Math.max(...pitches) + 4 : 84;
    const least = options.rows || 28;
    while (hi - lo + 1 < least) { hi++; if (hi - lo + 1 < least) lo--; }
    view.lo = Math.max(12, lo);
    view.hi = Math.min(120, hi);
    const rows = view.hi - view.lo + 1;
    // the drawing keeps the height asked for: the rows change, not the window
    view.row = Math.max(4, (height - TOP) / rows);
    view.height = Math.round(TOP + rows * view.row);
  }

  function resize() {
    if (!view.score) return;
    const width = scroller.clientWidth;
    view.width = width;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(view.height * ratio));
    canvas.style.width = width + 'px';
    canvas.style.height = view.height + 'px';
    span.style.width = Math.ceil(GUTTER + total() * ppu() + 30) + 'px';
    draw();
  }

  function chordChip(index) {
    const chords = view.score.chords, chord = chords[index];
    ctx.font = '600 11px ' + FONT;
    const x = xOf(chord.start), next = index + 1 < chords.length ? xOf(chords[index + 1].start) : xOf(total());
    return { x, width: Math.max(12, Math.min(ctx.measureText(chord.name).width + 12, next - x - 2)) };
  }

  function box(x, y, width, tall, radius) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, width, tall, radius);
    else ctx.rect(x, y, width, tall);
  }

  function draw() {
    if (!view.score || !view.width) return;
    const ratio = window.devicePixelRatio || 1, width = view.width, tall = view.height;
    const scale = ppu(), from = unitsAt(GUTTER), to = unitsAt(width);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = paint.bg;
    ctx.fillRect(0, 0, width, tall);
    ctx.save();
    ctx.beginPath();
    ctx.rect(GUTTER, 0, width - GUTTER, tall);
    ctx.clip();
    // rows: the black keys a little darker, a line at every C
    for (let pitch = view.hi; pitch >= view.lo; pitch--) {
      const y = yOf(pitch);
      if (BLACK.has(pitch % 12)) { ctx.fillStyle = '#00000038'; ctx.fillRect(GUTTER, y, width, view.row); }
      if (pitch % 12 === 0) { ctx.fillStyle = '#ffffff1f'; ctx.fillRect(GUTTER, y + view.row - 1, width, 1); }
    }
    // after the last bar
    const end = xOf(total());
    if (end < width) { ctx.fillStyle = '#00000059'; ctx.fillRect(end, 0, width - end, tall); }
    // bars, beats and subdivisions
    const quarter = view.score.unit / 4;
    const fine = view.snap * scale >= 7 ? view.snap : quarter * scale >= 7 ? quarter : 0;
    ctx.font = '11px ' + FONT;
    ctx.textBaseline = 'middle';
    view.score.bars.forEach((bar, index) => {
      if (bar.start + bar.length < from || bar.start > to) return;
      const x = Math.round(xOf(bar.start));
      if (fine) {
        for (let u = fine; u < bar.length; u += fine) {
          ctx.fillStyle = u % quarter === 0 ? '#ffffff1c' : '#ffffff0d';
          ctx.fillRect(Math.round(xOf(bar.start + u)), TOP, 1, tall - TOP);
        }
      }
      ctx.fillStyle = '#ffffff40';
      ctx.fillRect(x, 0, 1, tall);
      const wide = bar.length * scale;
      if (wide >= 24 || index % 4 === 0 || bar.section) {
        ctx.fillStyle = paint.muted;
        ctx.fillText(String(index + 1), x + 4, HEAD / 2 + 1);
        if (bar.section) {
          ctx.fillStyle = paint.Vocal;
          ctx.fillText(bar.section, x + 8 + ctx.measureText(String(index + 1)).width, HEAD / 2 + 1);
        }
      }
    });
    ctx.fillStyle = '#ffffff40';
    ctx.fillRect(Math.round(end), 0, 1, tall);
    ctx.fillStyle = '#ffffff12';
    ctx.fillRect(GUTTER, HEAD, width, 1);
    ctx.fillRect(GUTTER, TOP - 1, width, 1);
    // chords
    view.score.chords.forEach((chord, index) => {
      if (chord.start > to) return;
      const chip = chordChip(index);
      if (chip.x + chip.width < GUTTER) return;
      ctx.fillStyle = view.editing?.chord === chord ? '#6a5376' : '#3a2c44';
      box(chip.x + 1, HEAD + 3, chip.width, CHORDS - 7, 5);
      ctx.fill();
      ctx.save();
      box(chip.x + 1, HEAD + 3, chip.width, CHORDS - 7, 5);
      ctx.clip();
      ctx.fillStyle = paint.text;
      ctx.font = '600 11px ' + FONT;
      ctx.fillText(chord.name, chip.x + 7, HEAD + CHORDS / 2);
      ctx.restore();
    });
    // notes: the voice that is not being worked on stays below and fainter
    const order = editable ? [VOICES.find(voice => voice !== view.voice), view.voice] : VOICES;
    for (const voice of order) {
      ctx.globalAlpha = editable && voice !== view.voice ? .42 : 1;
      for (const note of view.score.notes[voice]) {
        if (note.start + note.length < from || note.start > to || note.pitch > view.hi || note.pitch < view.lo) continue;
        const x = xOf(note.start), wide = Math.max(2, note.length * scale - 1), y = yOf(note.pitch);
        ctx.fillStyle = paint[voice];
        box(x + .5, y + .5, wide, Math.max(2, view.row - 1), Math.min(3, view.row / 3));
        ctx.fill();
        if (voice === 'Ins' && wide > 5 && view.row >= 6) {
          // the instrument has a mark too, not only a colour: a dark notch at the start
          ctx.fillStyle = '#2e1927';
          ctx.fillRect(x + 2, y + 2, 2, Math.max(1, view.row - 4));
        }
        if (view.selected?.note === note) {
          ctx.globalAlpha = 1;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.5;
          box(x + .5, y + .5, wide, Math.max(2, view.row - 1), Math.min(3, view.row / 3));
          ctx.stroke();
          ctx.globalAlpha = editable && voice !== view.voice ? .42 : 1;
        }
      }
    }
    ctx.globalAlpha = 1;
    if (view.cursor !== null) {
      const x = xOf(view.cursor);
      ctx.fillStyle = paint.cursor;
      ctx.fillRect(Math.round(x) - .5, 0, 1.5, tall);
      ctx.beginPath();
      ctx.moveTo(x - 5, 0); ctx.lineTo(x + 5, 0); ctx.lineTo(x, 7);
      ctx.fill();
    }
    ctx.restore();
    // the keyboard on the left
    ctx.fillStyle = paint.panel;
    ctx.fillRect(0, 0, GUTTER, tall);
    ctx.font = '10px ' + FONT;
    for (let pitch = view.hi; pitch >= view.lo; pitch--) {
      const y = yOf(pitch);
      ctx.fillStyle = BLACK.has(pitch % 12) ? '#120f17' : '#2c2433';
      ctx.fillRect(0, y, GUTTER - 1, Math.max(1, view.row - (view.row > 5 ? 1 : 0)));
      if (pitch % 12 === 0) {
        ctx.fillStyle = paint.muted;
        ctx.fillText((currentLanguage() === 'it' ? 'Do' : 'C') + (pitch / 12 - 1), 5, y + view.row / 2 + .5);
      }
    }
    ctx.fillStyle = paint.muted;
    ctx.fillText(t('roll.chords'), 4, HEAD + CHORDS / 2);
    ctx.fillStyle = paint.line;
    ctx.fillRect(GUTTER - 1, 0, 1, tall);
  }

  // ---- sound: a simple synthesiser of the browser, to hear the written notes ----
  function audio() {
    if (!sound) {
      sound = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (sound.state === 'suspended') void sound.resume();
    if (!master) {
      const filter = sound.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 2600;
      master = sound.createGain();
      master.gain.value = .5;
      master.connect(filter).connect(sound.destination);
    }
    return sound;
  }

  function tone(at, seconds, pitch, type, gain) {
    const context = audio(), oscillator = context.createOscillator(), amp = context.createGain();
    const length = Math.max(.05, seconds);
    oscillator.type = type;
    oscillator.frequency.value = 440 * 2 ** ((pitch - 69) / 12);
    amp.gain.setValueAtTime(0, at);
    amp.gain.linearRampToValueAtTime(gain, at + .012);
    amp.gain.setValueAtTime(gain, at + Math.max(.013, length - .04));
    amp.gain.linearRampToValueAtTime(0, at + length);
    oscillator.connect(amp).connect(master);
    oscillator.start(at);
    oscillator.stop(at + length + .03);
  }

  function blip(pitch, voice = view.voice) {
    if (options.silent) return;
    try { tone(audio().currentTime + .005, .22, pitch, voice === 'Vocal' ? 'triangle' : 'sawtooth', voice === 'Vocal' ? .3 : .12); } catch {}
  }

  function stop() {
    if (!playing) return;
    clearInterval(playing.timer);
    cancelAnimationFrame(playing.frame);
    playing = null;
    if (master) {
      // the notes already scheduled fall silent when the output they play on is taken away
      master.gain.setTargetAtTime(0, sound.currentTime, .01);
      const old = master;
      master = null;
      setTimeout(() => old.disconnect(), 120);
    }
    state();
  }

  function play(fromUnits) {
    stop();
    const context = audio(), unit = secondsPerUnit(view.score), finish = total();
    const start = Math.max(0, Math.min(fromUnits ?? view.cursor ?? 0, finish - 1));
    const events = [];
    for (const voice of VOICES) for (const note of view.score.notes[voice]) {
      if (note.start + note.length > start) events.push({ start: note.start, end: note.start + note.length, pitch: note.pitch, voice });
    }
    view.score.chords.forEach((chord, index) => {
      const endsAt = view.score.chords[index + 1]?.start ?? finish;
      if (endsAt <= start) return;
      chordTones(chord.name).forEach((value, i) => events.push({ start: chord.start, end: endsAt, pitch: (i === 0 ? 36 : 48) + value, voice: 'chord' }));
    });
    events.sort((a, b) => a.start - b.start);
    const began = context.currentTime + .08;
    const run = playing = { began, start, index: 0, timer: 0, frame: 0 };
    const schedule = () => {
      const horizon = context.currentTime + .5;
      while (run.index < events.length) {
        const event = events[run.index];
        const at = began + (Math.max(event.start, start) - start) * unit;
        if (at > horizon) break;
        const seconds = (event.end - Math.max(event.start, start)) * unit;
        if (event.voice === 'chord') tone(at, seconds, event.pitch, 'sine', .07);
        else tone(at, seconds, event.pitch, event.voice === 'Vocal' ? 'triangle' : 'sawtooth', event.voice === 'Vocal' ? .3 : .11);
        run.index++;
      }
    };
    const frame = () => {
      if (playing !== run) return;
      const now = start + Math.max(0, context.currentTime - began) / unit;
      if (now >= finish) { view.cursor = finish; stop(); draw(); return; }
      view.cursor = now;
      keepVisible(now);
      draw();
      run.frame = requestAnimationFrame(frame);
    };
    schedule();
    run.timer = setInterval(schedule, 120);
    run.frame = requestAnimationFrame(frame);
    state();
  }

  function keepVisible(units) {
    const x = xOf(units);
    if (x < GUTTER || x > view.width - 30) scroller.scrollLeft = Math.max(0, units * ppu() - (view.width - GUTTER) * .15);
  }

  // ---- changes ----
  function remember(before) {
    undoStack.push(before);
    if (undoStack.length > 200) undoStack.shift();
    redoStack.length = 0;
  }

  function changed() {
    draw();
    options.onChange?.(view.score);
    state();
  }

  function apply(change) {
    const before = snapshot();
    change(view.score);
    remember(before);
    view.selected = null;
    options.onInfo?.('');
    fit();
    resize();
    changed();
  }

  function step(from, to) {
    if (!from.length) return;
    stop();
    to.push(snapshot());
    view.score = JSON.parse(from.pop());
    view.selected = null;
    options.onInfo?.('');
    fit();
    resize();
    changed();
  }

  function fraction(units) {
    const divide = (a, b) => b ? divide(b, a % b) : a;
    const common = divide(units, view.score.unit);
    return view.score.unit / common === 1 ? String(units / common) : units / common + '/' + view.score.unit / common;
  }

  function noteLabel(pitch, units) {
    const sharp = keyInfo(view.score.bars[barIndexAt(units)]?.key).sharp;
    const letters = pitchName(pitch, sharp);
    return currentLanguage() === 'it' ? ITALIAN[sharp ? 'sharp' : 'flat'][pitch % 12] + (Math.floor(pitch / 12) - 1) + ' (' + letters + ')' : letters;
  }

  function describe() {
    const chosen = view.selected;
    if (!chosen) return '';
    const index = barIndexAt(chosen.note.start), bar = view.score.bars[index];
    return t(chosen.voice === 'Vocal' ? 'voice.vocal' : 'voice.ins') + ' · ' + noteLabel(chosen.note.pitch, chosen.note.start) + ' · '
      + t('roll.bar', index + 1) + (chosen.note.start > bar.start ? ' + ' + fraction(chosen.note.start - bar.start) : '')
      + ' · ' + t('roll.length', fraction(chosen.note.length));
  }

  function noteAt(x, y) {
    if (y < TOP || x < GUTTER) return null;
    const units = unitsAt(x), pitch = pitchAt(y);
    for (const voice of [view.voice, VOICES.find(name => name !== view.voice)]) {
      const note = view.score.notes[voice].find(item => item.pitch === pitch && units >= item.start && units < item.start + item.length);
      if (note) {
        const right = xOf(note.start + note.length);
        return { voice, note, edge: note.length * ppu() > 10 && x > right - 6 };
      }
    }
    return null;
  }

  function point(event) {
    const bounds = canvas.getBoundingClientRect();
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  }

  function seek(units) {
    const at = Math.max(0, Math.min(units, total()));
    const wasPlaying = Boolean(playing);
    stop();
    view.cursor = at;
    draw();
    options.onSeek?.(at);
    if (wasPlaying) play(at);
  }

  function remove(target) {
    const before = snapshot();
    view.score.notes[target.voice] = view.score.notes[target.voice].filter(note => note !== target.note);
    remember(before);
    view.selected = null;
    options.onInfo?.('');
    changed();
  }

  function editChord(x) {
    const chords = view.score.chords;
    const index = chords.findIndex((chord, i) => { const chip = chordChip(i); return x >= chip.x && x <= chip.x + chip.width + 1; });
    const quarter = view.score.unit / 4;
    const beat = Math.max(view.snap, quarter);
    const start = index >= 0 ? chords[index].start : Math.max(0, Math.min(Math.floor(unitsAt(x) / beat) * beat, total() - 1));
    if (index < 0 && start >= total()) return;
    const existing = index >= 0 ? chords[index] : chords.find(chord => chord.start === start) || null;
    view.editing = { chord: existing, start };
    chordInput.value = existing?.name || '';
    chordInput.hidden = false;
    chordInput.removeAttribute('aria-invalid');
    chordInput.style.left = Math.max(GUTTER, Math.min(xOf(start), view.width - 96)) + 'px';
    chordInput.style.top = HEAD + 'px';
    draw();
    chordInput.focus();
    chordInput.select();
  }

  function closeChord(save) {
    const editing = view.editing;
    if (!editing) return;
    const name = chordInput.value.trim();
    if (save && name && !CHORD_NAME.test(name)) {
      chordInput.setAttribute('aria-invalid', 'true');
      options.onInfo?.(t('roll.chord.wrong'));
      return;
    }
    view.editing = null;
    chordInput.hidden = true;
    if (save && name !== (editing.chord?.name || '')) {
      const before = snapshot();
      if (editing.chord && !name) view.score.chords = view.score.chords.filter(chord => chord !== editing.chord);
      else if (editing.chord) editing.chord.name = name;
      else view.score.chords = [...view.score.chords, { start: editing.start, name }].sort((a, b) => a.start - b.start);
      remember(before);
      changed();
    } else draw();
    scroller.focus({ preventScroll: true });
  }
  chordInput.addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); closeChord(true); }
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeChord(false); }
  });
  chordInput.addEventListener('blur', () => closeChord(true));

  canvas.addEventListener('pointerdown', event => {
    if (!view.score) return;
    const { x, y } = point(event);
    if (view.editing) closeChord(true);
    scroller.focus({ preventScroll: true });
    if (x < GUTTER) {
      if (y >= TOP) blip(pitchAt(y));
      return;
    }
    if (y < HEAD || !editable) return seek(Math.round(unitsAt(x) / view.snap) * view.snap);
    if (y < TOP) { event.preventDefault(); return editChord(x); }
    const hit = noteAt(x, y);
    if (event.button === 2) {
      if (hit) remove(hit);
      return;
    }
    if (event.button !== 0) return;
    stop();
    const before = snapshot();
    if (hit) {
      if (hit.voice !== view.voice) view.voice = hit.voice;
      view.selected = { voice: hit.voice, note: hit.note };
      view.drag = { mode: hit.edge ? 'size' : 'move', note: hit.note, voice: hit.voice, x, y, origin: { ...hit.note }, before, created: false };
      if (!hit.edge) blip(hit.note.pitch, hit.voice);
    } else {
      const start = Math.floor(unitsAt(x) / view.snap) * view.snap;
      if (start < 0 || start >= total()) return;
      const quarter = view.score.unit / 4;
      const note = { start, length: Math.min(view.length || Math.max(view.snap, quarter), total() - start), pitch: pitchAt(y) };
      view.score.notes[view.voice].push(note);
      view.selected = { voice: view.voice, note };
      view.drag = { mode: 'size', note, voice: view.voice, x, y, origin: { ...note }, before, created: true, sized: false };
      blip(note.pitch);
    }
    try { canvas.setPointerCapture(event.pointerId); } catch {}
    draw();
    options.onInfo?.(describe());
    state();
  });

  canvas.addEventListener('pointermove', event => {
    if (!view.score) return;
    const { x, y } = point(event), drag = view.drag;
    if (!drag) {
      if (!editable || x < GUTTER || y < TOP) {
        canvas.style.cursor = x >= GUTTER && (y < HEAD || !editable) ? 'pointer' : y < TOP && x >= GUTTER ? 'text' : 'default';
        return;
      }
      const hit = noteAt(x, y);
      canvas.style.cursor = hit ? (hit.edge ? 'ew-resize' : 'grab') : 'crosshair';
      if (!view.selected) {
        const units = Math.max(0, Math.min(unitsAt(x), total() - 1));
        options.onInfo?.(t('roll.bar', barIndexAt(units) + 1) + ' · ' + noteLabel(pitchAt(y), units));
      }
      return;
    }
    const note = drag.note, snap = view.snap;
    if (drag.mode === 'move') {
      const shift = Math.round((x - drag.x) / ppu() / snap) * snap;
      const pitch = Math.max(12, Math.min(120, drag.origin.pitch - Math.round((y - drag.y) / view.row)));
      note.start = Math.max(0, Math.min(drag.origin.start + shift, total() - note.length));
      if (pitch !== note.pitch) { note.pitch = pitch; blip(pitch, drag.voice); }
    } else {
      const length = Math.max(snap, Math.round((unitsAt(x) - note.start) / snap) * snap);
      // a click without dragging keeps the length used last time
      if (!drag.created || drag.sized || Math.abs(x - drag.x) > 4) {
        drag.sized = true;
        note.length = Math.min(length, total() - note.start);
      }
    }
    draw();
    options.onInfo?.(describe());
  });

  function release(event, cancel) {
    const drag = view.drag;
    if (!drag) return;
    view.drag = null;
    if (canvas.hasPointerCapture?.(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    const note = drag.note, same = !drag.created && note.start === drag.origin.start && note.length === drag.origin.length && note.pitch === drag.origin.pitch;
    if (cancel) {
      view.score = JSON.parse(drag.before);
      view.selected = null;
      draw();
    } else if (!same) {
      view.length = note.length;
      settle(view.score, drag.voice, note);
      remember(drag.before);
      if (note.pitch >= view.hi - 1 || note.pitch <= view.lo + 1) { fit(); resize(); }
      changed();
    } else draw();
    options.onInfo?.(describe());
    state();
  }
  canvas.addEventListener('pointerup', event => release(event, false));
  canvas.addEventListener('pointercancel', event => release(event, true));
  canvas.addEventListener('contextmenu', event => { if (editable) event.preventDefault(); });
  canvas.addEventListener('dblclick', event => {
    if (!editable || !view.score) return;
    const { x, y } = point(event), hit = noteAt(x, y);
    if (hit) remove(hit);
  });

  scroller.addEventListener('keydown', event => {
    if (!view.score || event.target === chordInput) return;
    const command = event.ctrlKey || event.metaKey;
    if (event.key === ' ') { event.preventDefault(); return options.onToggle ? options.onToggle() : (playing ? stop() : play()); }
    if (!editable) return;
    if (command && event.key.toLowerCase() === 'z') { event.preventDefault(); return event.shiftKey ? step(redoStack, undoStack) : step(undoStack, redoStack); }
    if (command && event.key.toLowerCase() === 'y') { event.preventDefault(); return step(redoStack, undoStack); }
    const chosen = view.selected;
    if (!chosen) return;
    if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); return remove(chosen); }
    const move = { ArrowLeft: [-view.snap, 0], ArrowRight: [view.snap, 0], ArrowUp: [0, event.shiftKey ? 12 : 1], ArrowDown: [0, event.shiftKey ? -12 : -1] }[event.key];
    if (!move) return;
    event.preventDefault();
    const before = snapshot(), note = chosen.note;
    if (move[0] && event.shiftKey) note.length = Math.max(view.snap, Math.min(note.length + move[0], total() - note.start));
    else if (move[0]) note.start = Math.max(0, Math.min(note.start + move[0], total() - note.length));
    else { note.pitch = Math.max(12, Math.min(120, note.pitch + move[1])); blip(note.pitch, chosen.voice); }
    settle(view.score, chosen.voice, note);
    remember(before);
    if (note.pitch >= view.hi - 1 || note.pitch <= view.lo + 1) { fit(); resize(); }
    keepVisible(note.start);
    changed();
    options.onInfo?.(describe());
  });

  scroller.addEventListener('scroll', () => { if (view.editing) closeChord(true); draw(); }, { passive: true });
  const watcher = new ResizeObserver(resize);
  watcher.observe(scroller);

  return {
    load(score, keep = false) {
      stop();
      view.score = JSON.parse(JSON.stringify(score));
      view.selected = null;
      view.editing = null;
      chordInput.hidden = true;
      if (!keep) { undoStack.length = 0; redoStack.length = 0; view.cursor = null; scroller.scrollLeft = 0; }
      if (!view.snap || view.snap > view.score.unit) view.snap = view.score.unit / 4;
      fit();
      resize();
      state();
    },
    score: () => view.score,
    apply,
    undo: () => step(undoStack, redoStack),
    redo: () => step(redoStack, undoStack),
    canUndo: () => undoStack.length > 0,
    canRedo: () => redoStack.length > 0,
    voice: () => view.voice,
    setVoice(voice) { view.voice = voice; view.selected = null; draw(); state(); },
    setSnap(units) { view.snap = units; view.length = 0; draw(); },
    zoom(factor) { view.zoom = Math.max(8, Math.min(140, view.zoom * factor)); resize(); if (view.cursor !== null) keepVisible(view.cursor); },
    cursor: () => view.cursor,
    setCursor(units, follow = false) {
      if (playing) return;
      view.cursor = units;
      if (follow && units !== null && view.width) keepVisible(units);
      draw();
    },
    play, stop, resize,
    relabel() { label(); draw(); },
    playing: () => Boolean(playing),
    describe,
    destroy() { stop(); watcher.disconnect(); host.replaceChildren(); }
  };
}
