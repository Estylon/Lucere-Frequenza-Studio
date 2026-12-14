// Mastering: the "Mastering" entry in the song's details and its window. The server does the work with
// FFmpeg (mastering.mjs); here the settings are chosen, the measures are read and the two versions are compared by ear.
import { t, currentLanguage, languageHeader } from './i18n.js';

const memory = 'frequenza-master-v1';
// Names are keys of the text tables in i18n.js.
const loudnessNames = {
  '-16': 'master.loud.soft', '-14': 'master.loud.streaming', '-12': 'master.loud.loud',
  '-10': 'master.loud.louder', '-9': 'master.loud.limit'
};
const compressionNames = { preset: 'master.comp.preset', none: 'master.comp.none', light: 'master.comp.light', strong: 'master.comp.strong' };
const widthNames = ['master.width.same', 'master.width.wider', 'master.width.widest'];
const presetNames = {
  neutral: 'master.preset.neutral', clean: 'master.preset.clean', warm: 'master.preset.warm',
  bright: 'master.preset.bright', punchy: 'master.preset.punchy', vocal: 'master.preset.vocal'
};
const presetAbout = {
  neutral: 'master.about.neutral', clean: 'master.about.clean', warm: 'master.about.warm',
  bright: 'master.about.bright', punchy: 'master.about.punchy', vocal: 'master.about.vocal'
};
const presetName = id => presetNames[id] ? t(presetNames[id]) : id;

// 3.5 -> "3.5" (in Italian "3,5"), -14 -> "−14.0"
const figure = (value, digits = 1) => {
  const text = Number(value).toFixed(digits).replace('-', '−');
  return currentLanguage() === 'it' ? text.replace('.', ',') : text;
};
const signed = value => (value > 0 ? '+' : '') + figure(value);

export function mountMastering({ byId, route, clock, selection, titleOf, volume, pause }) {
  const dialog = byId('master-dialog');
  const players = { original: byId('master-audio-original'), master: byId('master-audio-master') };
  const facts = new Map();   // song -> its master, or null when it has none
  const asked = new Set();   // songs whose master was already asked of the server
  let choices = null, current = null, hearing = 'master', position = 0, working = false, armed = 0;

  const call = async (path, body) => {
    const response = await fetch(path, body === undefined ? { headers: languageHeader() } : {
      method: 'POST', headers: { 'X-Studio': 'master', 'Content-Type': 'application/json', ...languageHeader() }, body: JSON.stringify(body)
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || t('error.request', response.status));
    return result;
  };
  const say = (message, failed = false) => {
    const line = byId('master-feedback');
    line.textContent = message;
    line.hidden = !message;
    line.classList.toggle('error', failed);
  };
  const masterUrl = (id, made) => '/studio/master/' + id + '/audio?v=' + made;

  // ---- the entry in the song's details ----
  function describe(master) {
    return t('master.ready', presetName(master.settings.preset), figure(master.after.loudness), figure(master.after.peak));
  }
  function showFold(shown) {
    const fold = byId('master-fold'), id = shown?.id;
    fold.hidden = !shown || !choices;
    if (fold.hidden) return;
    const master = facts.get(id);
    byId('master-open').disabled = !choices.available;
    byId('master-state').textContent = !choices.available ? t('master.no-ffmpeg')
      : master ? describe(master) : master === null ? t('master.none') : '…';
    byId('master-open').textContent = master ? t('master.open') : t('master.create');
    const downloads = byId('master-downloads');
    downloads.hidden = !master;
    if (master) setDownloads(downloads, id, titleOf(shown));
    if (master === undefined && !asked.has(id)) {
      asked.add(id);
      call('/studio/master/' + id).then(result => {
        facts.set(id, result.master);
        if (shownNow?.id === id) showFold(shownNow);
      }, () => asked.delete(id));
    }
  }
  function setDownloads(box, id, title) {
    for (const link of box.querySelectorAll('[data-master-format]')) {
      const name = (title || 'Frequenza') + ' (master)';
      link.href = '/studio/master/' + id + '/audio?' + new URLSearchParams({ download: name, format: link.dataset.masterFormat });
      link.setAttribute('aria-label', t('master.download.aria', title || t('master.this-song'), link.dataset.masterFormat.toUpperCase()));
    }
  }

  // ---- the settings ----
  const fields = {
    loudness: byId('master-loudness'), ceiling: byId('master-ceiling'), compression: byId('master-compression'),
    bass: byId('master-bass'), treble: byId('master-treble'), width: byId('master-width')
  };
  let preset = 'clean';
  function fillChoices() {
    const list = byId('master-presets');
    list.replaceChildren(...choices.presets.map(item => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.preset = item.id;
      button.textContent = presetName(item.id);
      button.setAttribute('role', 'radio');
      button.onclick = () => { preset = item.id; showSettings(); };
      return button;
    }));
    const option = (value, text) => Object.assign(document.createElement('option'), { value: String(value), textContent: text });
    fields.loudness.replaceChildren(...choices.loudness.map(value => option(value, figure(value, 0) + ' LUFS · ' + (loudnessNames[value] ? t(loudnessNames[value]) : ''))));
    fields.ceiling.replaceChildren(...choices.ceilings.map(value => option(value, figure(value) + ' dB')));
    fields.compression.replaceChildren(...Object.entries(compressionNames).map(([value, key]) => option(value, t(key))));
    fields.width.replaceChildren(...widthNames.map((key, value) => option(value, t(key))));
  }
  function setSettings(settings) {
    const all = { ...choices.defaults, ...settings };
    preset = choices.presets.some(item => item.id === all.preset) ? all.preset : choices.defaults.preset;
    for (const [name, field] of Object.entries(fields)) field.value = String(all[name]);
    for (const name of ['loudness', 'ceiling', 'compression', 'width']) {
      if (fields[name].selectedIndex < 0) fields[name].value = String(choices.defaults[name]);
    }
    showSettings();
  }
  const settings = () => ({
    preset, loudness: Number(fields.loudness.value), ceiling: Number(fields.ceiling.value), compression: fields.compression.value,
    bass: Number(fields.bass.value), treble: Number(fields.treble.value), width: Number(fields.width.value)
  });
  function showSettings() {
    for (const button of byId('master-presets').children) button.setAttribute('aria-checked', String(button.dataset.preset === preset));
    byId('master-preset-about').textContent = presetAbout[preset] ? t(presetAbout[preset]) : '';
    byId('master-bass-label').textContent = signed(Number(fields.bass.value)) + ' dB';
    byId('master-treble-label').textContent = signed(Number(fields.treble.value)) + ' dB';
    const master = current && facts.get(current.id);
    const same = master && JSON.stringify(master.settings) === JSON.stringify(settings());
    byId('master-run').textContent = working ? t('master.working') : !master ? t('master.create') : same ? t('master.redo') : t('master.redo-new');
    byId('master-run').disabled = working;
  }
  for (const field of Object.values(fields)) field.addEventListener('input', showSettings);

  // ---- the measures ----
  function showResult() {
    const master = current && facts.get(current.id), box = byId('master-result');
    box.hidden = !master;
    if (!master) return;
    const rows = [
      [t('master.row.loudness'), figure(master.before.loudness) + ' LUFS', figure(master.after.loudness) + ' LUFS'],
      [t('master.row.peak'), figure(master.before.peak) + ' dB', figure(master.after.peak) + ' dB'],
      [t('master.row.range'), figure(master.before.range) + ' LU', figure(master.after.range) + ' LU']
    ];
    byId('master-rows').replaceChildren(...rows.map(cells => {
      const row = document.createElement('tr');
      row.append(...cells.map((text, index) => Object.assign(document.createElement(index ? 'td' : 'th'), { textContent: text, scope: index ? undefined : 'row' })));
      return row;
    }));
    const notes = [t('master.gain', signed(master.gain))];
    if (master.pushed >= 6) notes.push(t('master.pushed.hard', figure(master.pushed)));
    else if (master.pushed >= 0.5) notes.push(t('master.pushed.some', figure(master.pushed)));
    else notes.push(t('master.pushed.none'));
    if (Math.abs(master.after.loudness - master.settings.loudness) > 0.5) notes.push(t('master.short'));
    byId('master-note').textContent = notes.join(' ');
    setDownloads(byId('master-dialog-downloads'), current.id, titleOf(current));
  }

  // ---- listening to the two versions ----
  const length = () => Number.isFinite(players[hearing].duration) ? players[hearing].duration : 0;
  function setLevels() {
    const master = current && facts.get(current.id), base = volume();
    // The louder of the two is turned down by the measured difference, so the sound is compared and not the loudness.
    const louder = master && byId('master-level').checked ? master.after.loudness - master.before.loudness : 0;
    players.master.volume = base * Math.min(1, 10 ** (-Math.max(0, louder) / 20));
    players.original.volume = base * Math.min(1, 10 ** (-Math.max(0, -louder) / 20));
  }
  function showPlayer() {
    const player = players[hearing], total = length();
    byId('master-play').textContent = player.paused ? t('master.play') : t('master.pause');
    byId('master-position').textContent = clock(position);
    byId('master-duration').textContent = clock(total);
    const slider = byId('master-seek');
    slider.max = Math.max(1, total);
    slider.value = Math.min(position, total);
    for (const which of ['original', 'master']) byId('master-hear-' + which).setAttribute('aria-pressed', String(hearing === which));
  }
  function hear(which) {
    if (which === hearing) return;
    const from = players[hearing], to = players[which], playing = !from.paused;
    if (from.readyState >= 1) position = from.currentTime;
    from.pause();
    hearing = which;
    if (to.readyState >= 1) to.currentTime = position;
    if (playing) void to.play().catch(() => {});
    showPlayer();
  }
  function stop() {
    for (const player of Object.values(players)) player.pause();
    showPlayer();
  }
  for (const [which, player] of Object.entries(players)) {
    player.addEventListener('timeupdate', () => { if (which === hearing) { position = player.currentTime; showPlayer(); } });
    player.addEventListener('loadedmetadata', () => { if (which === hearing) { player.currentTime = Math.min(position, player.duration || position); showPlayer(); } });
    for (const event of ['play', 'pause', 'ended']) player.addEventListener(event, showPlayer);
    player.addEventListener('error', () => { if (which === hearing && player.getAttribute('src')) say(t('master.audio-error'), true); });
  }
  byId('master-hear-original').onclick = () => hear('original');
  byId('master-hear-master').onclick = () => hear('master');
  byId('master-play').onclick = () => {
    const player = players[hearing];
    if (!player.paused) return player.pause();
    setLevels();
    void player.play().catch(error => say(t('master.play-error', error.message), true));
  };
  byId('master-seek').oninput = event => {
    position = Number(event.target.value);
    const player = players[hearing];
    if (player.readyState >= 1) player.currentTime = position;
    showPlayer();
  };
  byId('master-level').onchange = setLevels;

  function loadAudio(keep) {
    const master = facts.get(current.id);
    if (!keep) position = 0;
    stop();
    players.original.src = route(current.id, 'flac');
    if (master) players.master.src = masterUrl(current.id, master.made);
    else players.master.removeAttribute('src');
    hearing = master ? 'master' : 'original';
    setLevels();
    showPlayer();
  }

  // ---- the window ----
  function open() {
    current = selection();
    if (!current || !choices?.available) return;
    pause();
    const master = facts.get(current.id);
    let last = null;
    try { last = JSON.parse(localStorage.getItem(memory)); } catch { /* start from the suggested settings */ }
    setSettings(master?.settings || last || {});
    byId('master-song').textContent = titleOf(current);
    say('');
    showResult();
    loadAudio(false);
    dialog.showModal();
  }
  async function run() {
    if (working || !current) return;
    const id = current.id, chosen = settings(), playing = !players[hearing].paused;
    working = true;
    stop();
    showSettings();
    say(t('master.running'));
    try {
      const result = await call('/studio/master/' + id, chosen);
      facts.set(id, result.master);
      localStorage.setItem(memory, JSON.stringify(chosen));
      say('');
      if (current?.id === id) {
        showResult();
        loadAudio(true);
        if (playing) void players.master.play().catch(() => {});
      }
    } catch (error) {
      say(error.message, true);
    } finally {
      working = false;
      showSettings();
      if (shownNow?.id === id) showFold(shownNow);
    }
  }
  async function remove() {
    if (!current || working) return;
    const button = byId('master-remove');
    if (Date.now() > armed) {
      // two presses: the first arms, the second (within four seconds) deletes
      armed = Date.now() + 4000;
      button.textContent = t('master.remove.confirm');
      setTimeout(() => { if (Date.now() >= armed) button.textContent = t('master.remove'); }, 4100);
      return;
    }
    armed = 0;
    button.textContent = t('master.remove');
    const id = current.id;
    try {
      await call('/studio/master/' + id + '/remove', {});
      facts.set(id, null);
      showResult();
      loadAudio(true);
      showSettings();
      say(t('master.removed'));
      if (shownNow?.id === id) showFold(shownNow);
    } catch (error) {
      say(error.message, true);
    }
  }
  byId('master-open').onclick = open;
  byId('master-run').onclick = run;
  byId('master-remove').onclick = remove;
  byId('master-close').onclick = () => dialog.close();
  dialog.addEventListener('close', () => { stop(); current = null; });

  let shownNow = null;   // the song shown in the details, when it has finished audio
  const ready = call('/studio/master').then(result => {
    choices = result;
    fillChoices();
    setSettings({});
    showFold(shownNow);
  }, () => {});

  return {
    ready,
    // called at every repaint of the details: the song, or nothing when it has no finished audio yet
    show(shown) {
      const changed = shown?.id !== shownNow?.id;
      shownNow = shown;
      if (changed) byId('master-fold').open = false;
      showFold(shown);
    },
    // the language changed: write every text again
    relabel() {
      if (!choices) return;
      const now = settings();
      fillChoices();
      setSettings(now);
      byId('master-remove').textContent = t('master.remove');
      showResult();
      showPlayer();
      showFold(shownNow);
    }
  };
}
