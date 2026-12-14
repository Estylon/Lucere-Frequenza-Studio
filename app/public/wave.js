// Waveform of the song in its details: how loud it is along its length, with the sections when the caller knows
// them. A click plays from that point; "Regenerate from" prepares the cut at the cursor's position.
import { t } from './i18n.js';

const sectionNames = {
  intro: 'wave.part.intro', verse: 'wave.part.verse', 'pre-chorus': 'wave.part.pre-chorus', chorus: 'wave.part.chorus',
  interlude: 'wave.part.interlude', bridge: 'wave.part.bridge', outro: 'wave.part.outro'
};
const sectionName = name => sectionNames[name.toLowerCase()] ? t(sectionNames[name.toLowerCase()]) : name.charAt(0).toUpperCase() + name.slice(1);

export function mountWave({ byId, clock, audio, seconds, position, playing, seek, play, sections, canCut, cut }) {
  const box = byId('track-wave'), canvas = byId('wave-canvas'), hint = byId('wave-hint'), cutButton = byId('wave-cut');
  const context = canvas.getContext('2d');
  const waves = new Map();   // "song|length" -> waveform, or the request in progress
  let shown = null, key = '', wave = null, marks = [], hover = -1, frame = 0;

  const style = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const total = () => wave?.seconds || (shown ? seconds(shown) : 0) || 0;

  function draw() {
    const ratio = window.devicePixelRatio || 1, width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    const length = total(), now = Math.min(position(), length), top = marks.length ? 16 : 4, middle = top + (height - top) / 2, reach = (height - top) / 2 - 2;
    const accent = style('--accent') || '#f0a776', muted = style('--muted') || '#9a8fa8', line = style('--line') || '#3a3045', text = style('--text') || '#fff';
    if (wave) {
      const count = wave.peaks.length, scale = Math.max(40, ...wave.peaks), step = width / count, played = length ? now / length * width : 0;
      for (const [values, alphaPlayed, alphaRest] of [[wave.peaks, .45, .3], [wave.levels, 1, .75]]) {
        for (let index = 0; index < count; index++) {
          const x = index * step, size = Math.max(.5, values[index] / scale * reach);
          const done = x + step / 2 <= played;
          context.globalAlpha = done ? alphaPlayed : alphaRest;
          context.fillStyle = done ? accent : muted;
          context.fillRect(x, middle - size, Math.max(1, step - .5), size * 2);
        }
      }
      context.globalAlpha = 1;
    } else {
      context.fillStyle = line;
      context.fillRect(0, middle - .5, width, 1);
    }
    // the sections: a thin line where each begins and its name at the top, when there is room
    context.font = '11px system-ui, sans-serif';
    context.textBaseline = 'top';
    let free = 0;
    for (const mark of marks) {
      const x = length ? mark.seconds / length * width : 0;
      if (x > width) continue;
      context.fillStyle = line;
      context.fillRect(Math.round(x), 0, 1, height);
      const label = sectionName(mark.name), room = context.measureText(label).width + 8;
      if (x >= free && x + room <= width) {
        context.fillStyle = now >= mark.seconds && now < mark.until ? text : muted;
        context.fillText(label, x + 4, 2);
        free = x + room;
      }
    }
    if (length) {
      context.fillStyle = text;
      context.fillRect(Math.round(now / length * width), top - 2, 1.5, height - top + 2);
      if (hover >= 0) {
        context.globalAlpha = .5;
        context.fillRect(Math.round(hover / length * width), top - 2, 1, height - top + 2);
        context.globalAlpha = 1;
      }
    }
    canvas.setAttribute('aria-valuemax', String(Math.round(length)));
    canvas.setAttribute('aria-valuenow', String(Math.round(now)));
    canvas.setAttribute('aria-valuetext', t('wave.position', clock(now), clock(length)));
    const here = marks.findLast(mark => (hover >= 0 ? hover : now) >= mark.seconds);
    hint.textContent = (hover >= 0 ? clock(hover) : clock(now) + ' / ' + clock(length)) + (here ? ' · ' + sectionName(here.name) : '');
    cutButton.hidden = !canCut(now);
    cutButton.textContent = t('wave.cut', clock(now));
  }
  function loop() {
    draw();
    frame = shown && playing() ? requestAnimationFrame(loop) : 0;
  }
  const refresh = () => { if (!frame) loop(); };

  const at = event => {
    const bounds = canvas.getBoundingClientRect();
    return Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)) * total();
  };
  // near the start of a section the click snaps there: it is the point usually wanted
  const snap = value => {
    const near = marks.find(mark => Math.abs(mark.seconds - value) * canvas.clientWidth / Math.max(1, total()) <= 6);
    return near ? near.seconds : value;
  };
  function go(value, start) {
    const length = total();
    if (!length) return;
    seek(Math.max(0, Math.min(value, length - .2)));
    if (start && !playing()) play();
    refresh();
  }
  canvas.addEventListener('pointermove', event => { hover = snap(at(event)); refresh(); });
  canvas.addEventListener('pointerleave', () => { hover = -1; refresh(); });
  canvas.addEventListener('click', event => go(snap(at(event)), true));
  canvas.addEventListener('keydown', event => {
    const now = position();
    const next = marks.find(mark => mark.seconds > now + .5), previous = marks.findLast(mark => mark.seconds < now - 1.5);
    const target = { ArrowRight: now + 5, ArrowLeft: now - 5, Home: 0, PageDown: next?.seconds, PageUp: previous?.seconds ?? 0 }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    go(target, false);
  });
  cutButton.addEventListener('click', () => cut(position()));
  for (const name of ['play', 'pause', 'seeked', 'timeupdate', 'loadedmetadata']) audio.addEventListener(name, refresh);
  new ResizeObserver(refresh).observe(canvas);

  return {
    // the language changed: the texts are written at every drawing
    relabel: refresh,
    // called at every repaint of the details: the song with finished audio, or nothing
    show(selection) {
      shown = selection;
      box.hidden = !selection;
      if (!selection) return;
      const found = sections(selection), length = seconds(selection);
      marks = found.map((mark, index) => ({ ...mark, until: found[index + 1]?.seconds ?? Infinity }));
      byId('wave-note').hidden = !marks.length;
      const wanted = selection.id + '|' + Math.round(length);
      if (wanted !== key) {
        key = wanted;
        wave = null;
        hover = -1;
        const kept = waves.get(key);
        if (kept && !kept.then) wave = kept;
        else if (!kept) {
          const asked = key, job = fetch('/studio/waveform/' + selection.id + '?v=' + Math.round(length))
            .then(response => response.ok ? response.json() : Promise.reject(new Error('HTTP ' + response.status)))
            .then(result => {
              waves.set(asked, result);
              if (key === asked) { wave = result; refresh(); }
            }, () => waves.delete(asked));
          waves.set(key, job);
        }
      }
      refresh();
    }
  };
}
