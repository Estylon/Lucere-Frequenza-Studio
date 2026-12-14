// Separate tracks (stems): the entry in the song's details and its window. The server does the work with
// Demucs (stems.mjs, stems.py); here it is started and followed, and the four tracks are played together,
// each with its own volume, its "Solo" and its "Mute".
import { t, languageHeader } from './i18n.js';

// Names are keys of the text tables in i18n.js.
const stemNames = {
  vocals: 'stems.name.vocals', drums: 'stems.name.drums', bass: 'stems.name.bass', other: 'stems.name.other'
};
const stemLabel = name => stemNames[name] ? t(stemNames[name]) : name;
const megabytes = bytes => Math.max(1, Math.round(bytes / 1048576)) + ' MB';
const formats = ['mp3', 'flac', 'wav'];

export function mountStems({ byId, clock, selection, titleOf, volume, pause }) {
  const dialog = byId('stems-dialog');
  const facts = new Map();   // song -> its stems, or null when it has none
  const asked = new Set();   // songs already asked of the server
  const failures = new Map();   // song -> why its last separation did not succeed
  let server = null;         // the server's last answer: Demucs downloaded? a job running?
  let order = [];
  let current = null, shownNow = null, timer = 0, armed = 0, position = 0, wanted = false;
  const players = {};        // track -> its <audio>
  const mixer = {};          // track -> { gain, mute, solo }
  const gains = {};          // track -> its volume control, when the browser's mixer is on
  let context = null;

  const call = async (path, post) => {
    const response = await fetch(path, post ? { method: 'POST', headers: { 'X-Studio': 'stems', ...languageHeader() } } : { headers: languageHeader() });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || t('error.request', response.status));
    return result;
  };
  const say = (message, failed = false) => {
    const line = byId('stems-feedback');
    line.textContent = message;
    line.hidden = !message;
    line.classList.toggle('error', failed);
  };
  const working = id => Boolean(server?.busy && (!id || server.busy === id));

  // Takes note of what the server says: state of Demucs, job running, stems of the song asked about.
  function note(result, id) {
    server = { available: result.available, kit: result.kit, busy: result.busy, job: result.job };
    if (id && 'stems' in result) facts.set(id, result.stems);
    if (id) {
      if (result.error) failures.set(id, result.error);
      else if (result.job || result.stems) failures.delete(id);
    }
  }
  // While a download or a separation is running, the server is asked how far it is, once a second.
  function follow() {
    clearTimeout(timer);
    if (!server?.kit.download && !server?.busy) return;
    timer = setTimeout(async () => {
      const id = server.busy || current?.id || shownNow?.id;
      const before = server.busy;
      try {
        note(await call('/studio/stems' + (id ? '/' + id : '')), id);
        if (before && !server.busy) asked.delete(before);
      } catch { /* the server does not answer: try again */ }
      showAll();
      follow();
    }, 1000);
  }

  // ---- the entry in the song's details ----
  function showFold(shown) {
    const fold = byId('stems-fold'), id = shown?.id;
    fold.hidden = !shown || !server;
    if (fold.hidden) return;
    const stems = facts.get(id), button = byId('stems-open');
    button.disabled = !server.available;
    button.textContent = stems ? t('stems.open') : t('stems.split');
    byId('stems-state').textContent = !server.available ? t('stems.unavailable')
      : working(id) ? t('stems.progress', Math.round((server.job?.progress || 0) * 100))
        : stems ? t('stems.ready', megabytes(stems.bytes))
          : failures.get(id) || (stems === null ? t('stems.none') : '…');
    if (stems === undefined && !asked.has(id)) {
      asked.add(id);
      call('/studio/stems/' + id).then(result => {
        note(result, id);
        showAll();
        follow();
      }, () => asked.delete(id));
    }
  }

  // ---- the mixer ----
  const anySolo = () => order.some(name => mixer[name].solo);
  const heard = name => anySolo() ? mixer[name].solo : !mixer[name].mute;
  // The volumes go through the browser's mixer (Web Audio) and not through each player's volume: a player set
  // to zero is put to sleep by the browser and wakes up a few hundredths of a second out of time.
  function wire() {
    if (context || !(window.AudioContext || window.webkitAudioContext)) return;
    try {
      context = new (window.AudioContext || window.webkitAudioContext)();
      for (const name of order) {
        gains[name] = context.createGain();
        context.createMediaElementSource(players[name]).connect(gains[name]).connect(context.destination);
        players[name].volume = 1;
      }
    } catch {
      context = null;
    }
  }
  function setLevels() {
    for (const name of order) {
      const level = heard(name) ? volume() * mixer[name].gain : 0;
      if (context && gains[name]) gains[name].gain.value = level;
      else players[name].volume = level;
    }
  }
  const leader = () => players[order[0]];
  const length = () => Number.isFinite(leader().duration) ? leader().duration : current && facts.get(current.id)?.seconds || 0;
  const playing = () => !leader().paused;
  function align(force) {
    const time = leader().currentTime;
    for (const name of order.slice(1)) {
      const player = players[name];
      // the four tracks go together: one that falls behind or runs ahead by more than 30 ms is put back in step
      if (player.readyState >= 1 && (force || Math.abs(player.currentTime - time) > 0.03)) player.currentTime = time;
    }
  }
  function showPlayer() {
    const total = length();
    byId('stems-play').textContent = playing() ? t('master.pause') : t('master.play');
    byId('stems-position').textContent = clock(position);
    byId('stems-duration').textContent = clock(total);
    const slider = byId('stems-seek');
    slider.max = Math.max(1, total);
    slider.value = Math.min(position, total);
  }
  function showMixer() {
    const solo = anySolo();
    for (const row of byId('stems-rows').children) {
      const name = row.dataset.stem, state = mixer[name];
      row.querySelector('[data-stem-solo]').setAttribute('aria-pressed', String(state.solo));
      row.querySelector('[data-stem-mute]').setAttribute('aria-pressed', String(state.mute));
      row.classList.toggle('silent', !heard(name));
    }
    const only = order.filter(heard);
    const hearing = only.length === order.length ? 'all'
      : only.length === 1 && only[0] === 'vocals' ? 'vocals'
        : only.length === order.length - 1 && !only.includes('vocals') ? 'instrumental' : '';
    for (const button of dialog.querySelectorAll('[data-stems-hear]')) button.setAttribute('aria-pressed', String(button.dataset.stemsHear === hearing));
    byId('stems-note').textContent = !only.length ? t('stems.all-off')
      : solo ? t('stems.solo-note') : '';
    setLevels();
  }
  function stop() {
    wanted = false;
    for (const name of order) players[name].pause();
    showPlayer();
  }
  function play() {
    wanted = true;
    wire();
    void context?.resume().catch(() => {});
    setLevels();
    leader().currentTime = position;
    align(true);
    for (const name of order) void players[name].play().catch(error => { if (name === order[0]) say(t('master.play-error', error.message), true); });
  }
  function hear(which) {
    for (const name of order) {
      mixer[name].solo = false;
      mixer[name].mute = which === 'instrumental' ? name === 'vocals' : which === 'vocals' ? name !== 'vocals' : false;
    }
    showMixer();
  }
  function buildRows() {
    byId('stems-rows').replaceChildren(...order.map(name => {
      const row = document.createElement('div');
      row.className = 'stem-row';
      row.dataset.stem = name;
      const label = Object.assign(document.createElement('span'), { className: 'stem-name' });
      const toggle = kind => {
        const button = Object.assign(document.createElement('button'), { type: 'button', className: 'stem-toggle' });
        button.dataset['stem' + kind] = '';
        button.setAttribute('aria-pressed', 'false');
        button.onclick = () => {
          const key = kind.toLowerCase();
          mixer[name][key] = !mixer[name][key];
          showMixer();
        };
        return button;
      };
      const slider = Object.assign(document.createElement('input'), { type: 'range', min: '0', max: '1', step: '0.01', value: '1' });
      slider.oninput = () => { mixer[name].gain = Number(slider.value); setLevels(); };
      const quiet = Object.assign(document.createElement('small'), { className: 'stem-quiet', hidden: true });
      const downloads = document.createElement('div');
      downloads.className = 'downloads';
      downloads.append(...formats.map(format => {
        const link = Object.assign(document.createElement('a'), { className: 'secondary', textContent: format.toUpperCase(), download: '' });
        link.dataset.stemFormat = format;
        return link;
      }));
      row.append(label, quiet, toggle('Solo'), toggle('Mute'), slider, downloads);
      return row;
    }));
    labelRows();
  }
  // Writes the texts of the rows: when they are built and when the language changes.
  function labelRows() {
    for (const row of byId('stems-rows').children) {
      const text = stemLabel(row.dataset.stem);
      row.querySelector('.stem-name').textContent = text;
      row.querySelector('.stem-quiet').textContent = t('stems.quiet');
      const solo = row.querySelector('[data-stem-solo]'), mute = row.querySelector('[data-stem-mute]');
      solo.textContent = t('stems.solo');
      solo.setAttribute('aria-label', t('stems.solo.aria', text));
      mute.textContent = t('stems.mute');
      mute.setAttribute('aria-label', t('stems.mute.aria', text));
      row.querySelector('input').setAttribute('aria-label', t('stems.volume.aria', text));
    }
  }
  function labelDownloads() {
    if (!current || !facts.get(current.id)) return;
    for (const row of byId('stems-rows').children) setDownloads(row, current.id, row.dataset.stem, stemLabel(row.dataset.stem), titleOf(current));
    setDownloads(byId('stems-mix-downloads'), current.id, 'instrumental', t('stems.instrumental'), titleOf(current));
  }
  function setDownloads(box, id, track, label, title) {
    for (const link of box.querySelectorAll('[data-stem-format]')) {
      const format = link.dataset.stemFormat, name = (title || 'Frequenza') + ' - ' + label;
      link.href = '/studio/stems/' + id + '/' + track + '?' + new URLSearchParams({ download: name, format });
      link.setAttribute('aria-label', t('stems.download.aria', label, title || t('master.this-song'), format.toUpperCase()));
    }
  }
  function loadAudio() {
    const stems = facts.get(current.id);
    stop();
    position = 0;
    for (const name of order) {
      Object.assign(mixer[name], { gain: 1, mute: false, solo: false });
      if (stems) players[name].src = '/studio/stems/' + current.id + '/' + name + '?v=' + stems.made;
      else players[name].removeAttribute('src');
    }
    for (const row of byId('stems-rows').children) {
      const name = row.dataset.stem;
      row.querySelector('input').value = '1';
      // a track 35 dB below the song is empty in practice: for example the vocal of an instrumental
      row.querySelector('.stem-quiet').hidden = !stems || stems.levels[name] > stems.song - 35;
    }
    labelDownloads();
    showMixer();
    showPlayer();
  }

  // ---- the window ----
  let loaded = '';   // the song and the version of the stems loaded in the mixer
  function showDialog() {
    if (!current || !server) return;
    const id = current.id, stems = facts.get(id), kit = server.kit, busy = working(id), other = working() && !busy;
    const kitBox = byId('stems-kit'), make = byId('stems-make'), result = byId('stems-result'), bar = byId('stems-progress');
    kitBox.hidden = kit.ready || Boolean(stems);
    make.hidden = !kit.ready || Boolean(stems);
    result.hidden = !stems;
    byId('stems-kit-text').textContent = kit.download
      ? t('stems.kit.downloading', megabytes(kit.download.done), megabytes(kit.download.total))
      : (kit.error ? kit.error + ' ' : '') + t('stems.kit.about', megabytes(kit.bytes));
    byId('stems-kit-get').hidden = Boolean(kit.download);
    byId('stems-kit-get').textContent = t('stems.kit.get', megabytes(kit.bytes));
    byId('stems-run').hidden = busy;
    byId('stems-run').disabled = other;
    byId('stems-cancel').hidden = !busy;
    byId('stems-make-text').textContent = busy ? t('stems.make.progress', Math.round((server.job?.progress || 0) * 100))
      : other ? t('stems.make.other')
        : t('stems.make.about');
    bar.hidden = !(busy || kit.download) || Boolean(stems);
    bar.value = busy ? server.job?.progress || 0 : kit.download ? kit.download.done / kit.download.total : 0;
    if (!busy && !stems && failures.get(id)) say(failures.get(id), true);
    const version = stems ? id + '|' + stems.made : '';
    if (version !== loaded) {
      loaded = version;
      loadAudio();
    }
  }
  function showAll() {
    showFold(shownNow);
    if (dialog.open) showDialog();
  }
  async function act(path, id) {
    say('');
    try {
      note(await call(path, true), id);
    } catch (error) {
      say(error.message, true);
    }
    showAll();
    follow();
  }
  function open() {
    current = selection();
    if (!current || !server?.available) return;
    pause();
    byId('stems-song').textContent = titleOf(current);
    say('');
    loaded = '';
    showDialog();
    dialog.showModal();
    // the state of Demucs may have changed since the page was opened
    const id = current.id;
    call('/studio/stems/' + id).then(result => { note(result, id); showAll(); follow(); }, () => {});
  }
  async function remove() {
    if (!current) return;
    const button = byId('stems-remove');
    if (Date.now() > armed) {
      // two presses: the first arms, the second (within four seconds) deletes
      armed = Date.now() + 4000;
      button.textContent = t('master.remove.confirm');
      setTimeout(() => { if (Date.now() >= armed) button.textContent = t('stems.remove'); }, 4100);
      return;
    }
    armed = 0;
    button.textContent = t('stems.remove');
    stop();
    await act('/studio/stems/' + current.id + '/remove', current.id);
    if (current && facts.get(current.id) === null) say(t('stems.removed'));
  }

  function build(result) {
    order = result.names;
    for (const name of order) {
      mixer[name] = { gain: 1, mute: false, solo: false };
      const player = players[name] = Object.assign(document.createElement('audio'), { preload: 'metadata' });
      dialog.append(player);
      player.addEventListener('error', () => { if (player.getAttribute('src')) say(t('stems.audio-error', stemLabel(name)), true); });
    }
    const first = leader();
    first.addEventListener('timeupdate', () => { position = first.currentTime; if (playing()) align(false); showPlayer(); });
    first.addEventListener('ended', () => { stop(); position = 0; for (const name of order) players[name].currentTime = 0; showPlayer(); });
    for (const event of ['play', 'pause', 'loadedmetadata']) first.addEventListener(event, showPlayer);
    // when the browser pauses the first track (to load, for example), the others wait for it
    first.addEventListener('waiting', () => { for (const name of order.slice(1)) players[name].pause(); });
    first.addEventListener('playing', () => { if (wanted) { align(true); for (const name of order.slice(1)) void players[name].play().catch(() => {}); } });
    buildRows();
    for (const id of result.ids) asked.delete(id);
  }

  byId('stems-open').onclick = open;
  byId('stems-close').onclick = () => dialog.close();
  byId('stems-kit-get').onclick = () => act('/studio/stems/kit');
  byId('stems-run').onclick = () => current && act('/studio/stems/' + current.id, current.id);
  byId('stems-cancel').onclick = () => act('/studio/stems/cancel', current?.id);
  byId('stems-remove').onclick = remove;
  byId('stems-play').onclick = () => playing() ? stop() : play();
  byId('stems-seek').oninput = event => {
    position = Number(event.target.value);
    for (const name of order) if (players[name].readyState >= 1) players[name].currentTime = position;
    showPlayer();
  };
  for (const button of dialog.querySelectorAll('[data-stems-hear]')) button.onclick = () => hear(button.dataset.stemsHear);
  dialog.addEventListener('close', () => { stop(); current = null; });

  const ready = call('/studio/stems').then(result => {
    build(result);
    note(result);
    showAll();
    follow();
  }, () => {});

  return {
    ready,
    // called at every repaint of the details: the song, or nothing when it has no finished audio yet
    show(shown) {
      const changed = shown?.id !== shownNow?.id;
      shownNow = shown;
      if (changed) byId('stems-fold').open = false;
      showFold(shown);
    },
    // the language changed: write every text again
    relabel() {
      if (!server) return;
      labelRows();
      labelDownloads();
      showMixer();
      showPlayer();
      showAll();
    }
  };
}
