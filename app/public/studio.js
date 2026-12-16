import { mountWorkspace } from './workspace.js';
import { t, currentLanguage, languageHeader, setLanguage, onLanguage, translatePage } from './i18n.js';

const byId = id => document.getElementById(id);
const form = byId('song-form');
const audio = byId('audio');
const sampleRate = 48000;
const narrow = matchMedia('(max-width: 680px)');   // a phone
let masterDesk = null, waveDesk = null, stemsDesk = null;   // mastering, waveform and stems of the song, mounted at the end of this file
let scoreDesk = null, coverDesk = null;   // the score's view and editor, and the Cover window, mounted at the end of this file
let writerDesk = null;   // writing help and simple mode, mounted at the end of this file
const running = new Set(['created', 'queued', 'running', 'pausing']);
const downloadable = new Set(['complete', 'paused', 'stopped']);
const statusKeys = { created: 'queued', queued: 'queued', running: 'running', pausing: 'pausing', paused: 'paused', stopped: 'stopped', complete: 'complete', failed: 'failed' };
const statusName = status => statusKeys[status] ? t('status.' + statusKeys[status]) : '';
// The example songs. The sung example follows the interface language.
const sungExample = {
  en: {
    caption: 'Indie pop at 108 BPM, intimate warm vocal, clean electric guitars and live drums. Sparse verse, rising pre-chorus, wide melodic chorus with soft harmonies.',
    lyrics: '[Verse]\nStreetlights lean across the bridge\nthe river keeps a silver thread\nI fold the day into my coat\nand take the long way home instead\n\n[Chorus]\nKeep the time with open hands\nuntil the sky turns into blue\nwe are awake like summer tides\nwhen the wind comes rolling through'
  },
  it: {
    caption: 'Italian indie pop at 108 BPM, intimate warm vocal, clean electric guitars and live drums. Sparse verse, rising pre-chorus, wide melodic chorus with soft harmonies.',
    lyrics: '[Verse]\nLe luci della tangenziale\nsi fanno piccole da qui\nla notte sembra respirare\nquando mi dici resta qui\n\n[Chorus]\nTieni il tempo con le mani\nfinché il cielo cambia blu\nsiamo svegli come il mare\nquando il vento sale su'
  }
};
const presets = {
  get indie() { return sungExample[currentLanguage()]; },
  cinema: { caption: 'Cinematic dark fantasy instrumental, low strings, distant horns and spacious percussion. Quiet ominous opening, a gradual rise and a broad orchestral release.' },
  lofi: { caption: 'Instrumental lo-fi hip hop, 84 BPM, brushed drums, Rhodes chords, warm upright bass and soft tape saturation. Relaxed evening mood.' }
};

const state = {
  health: { readiness: 'warming' }, songs: [], pageSize: 20, more: false, filter: 'all',
  listRequest: 0, signature: '', selected: null, submitting: false,
  detailVisible: false, live: null, offset: 0, context: null, gain: null
};

const storedFields = ['song-title', 'caption', 'lyrics', 'duration', 'custom-duration', 'batch', 'bpm', 'keyscale', 'seed', 'timesignature', 'abc', 'score', 'streaming'];
const draftKey = 'frequenza-studio-draft-v1';

function setText(node, value) {
  const text = String(value ?? '');
  if (node.textContent !== text) node.textContent = text;
}

function clock(seconds) {
  const whole = Math.max(0, Math.floor(Number(seconds) || 0));
  return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
}

function route(id, suffix = '') {
  return '/api/sessions/' + encodeURIComponent(id) + (suffix ? '/' + suffix : '');
}

async function request(path, body, signal) {
  const response = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? languageHeader() : { 'Content-Type': 'application/json', ...languageHeader() },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || t('error.request', response.status));
  return result;
}

function notify(id, message, error = false) {
  const element = byId(id);
  setText(element, message);
  element.hidden = !message;
  element.classList.toggle('error', error);
}

function setMode(mode) {
  form.elements.mode.value = mode;
  const instrumental = mode === 'instrumental';
  byId('lyrics-field').hidden = instrumental;
  byId('lyrics').disabled = instrumental;
  byId('lyrics').required = !instrumental;
}

function updateForm() {
  setMode(form.elements.mode.value);
  const custom = byId('duration').value === 'custom';
  byId('custom-duration-field').hidden = !custom;
  byId('custom-duration').disabled = !custom;
  setText(byId('caption-count'), byId('caption').value.length + ' / 1500');
  const lines = byId('lyrics').value.split(/\n/).map(x=>x.trim()).filter(Boolean);
  const parts = lines.filter(x=>/^\[.+\]$/.test(x)).length;
  setText(byId('meter-text'), t('meter', lines.length - parts, parts));
  byId('generate').disabled = state.health.readiness !== 'ready' || state.submitting;
}

function composerDraft() {
  const draft = { mode: form.elements.mode.value };
  for (const id of storedFields) {
    const field = byId(id);
    draft[id] = field.type === 'checkbox' ? field.checked : field.value;
  }
  return draft;
}

function applyComposerDraft(draft) {
  if (['song', 'instrumental'].includes(draft.mode)) setMode(draft.mode);
  for (const id of storedFields) {
    const field = byId(id);
    const value = draft[id];
    if (field.type === 'checkbox' && typeof value === 'boolean') field.checked = value;
    if (typeof value === 'string') {
      if (field instanceof HTMLSelectElement && ![...field.options].some(option => option.value === value)) continue;
      field.value = value;
    }
  }
}

function saveDraft() {
  try {
    localStorage.setItem(draftKey, JSON.stringify(composerDraft()));
  } catch {
    // The form still works when browser storage is unavailable.
  }
}

function restoreDraft() {
  try {
    const draft = JSON.parse(localStorage.getItem(draftKey) || 'null');
    if (draft) applyComposerDraft(draft);
  } catch {
    // A corrupted draft should not prevent the studio from opening.
  }
}

function focusComposer() {
  if (byId('create').hidden) switchDesk(narrow.matches ? 'write' : 'both');
  byId('create').scrollTop = 0;
  byId('create').scrollIntoView({ block: 'start' });
  byId('caption').focus({ preventScroll: true });
}

function loadPreset(name) {
  const preset = presets[name];
  if (!preset) return;
  setMode(preset.lyrics ? 'song' : 'instrumental');
  byId('caption').value = preset.caption;
  if (preset.lyrics) byId('lyrics').value = preset.lyrics;
  updateForm();
  saveDraft();
  focusComposer();
}

async function refreshHealth() {
  const previous = state.health.readiness;
  try {
    state.health = await request('/studio/status', undefined, AbortSignal.timeout(3500));
  } catch {
    state.health = { readiness: 'offline', unreachable: true };
  }
  paintHealth();
  updateForm();
  if (state.health.readiness !== previous || !state.songs.length) renderLibrary();
}

function paintHealth() {
  const health = state.health;
  if (health.unreachable) health.detail = t('health.unreachable');
  const modelState = byId('engine-state');
  modelState.dataset.state = health.readiness;
  modelState.title = health.detail || '';
  const known = ['ready', 'warming', 'cold', 'failed', 'offline', 'unloaded'].includes(health.readiness);
  setText(byId('engine-label'), t('engine.' + (known ? health.readiness : 'unknown')));
  paintMemory();
  const active = (health.running?.length || Number(Boolean(health.busy))) + (health.queued?.length || 0);
  setText(byId('queue-status'), active ? t(active === 1 ? 'queue.one' : 'queue.many', active) : t('queue.idle'));
}

// Free VRAM / Reload model: one button next to the engine's state, for an engine the studio started itself.
// With the engine off (unloaded, or stopped for another reason) it offers to start it; otherwise to stop it.
let memoryTask = '';
const engineOff = () => ['unloaded', 'offline'].includes(state.health.readiness);
function paintMemory() {
  const button = byId('engine-memory');
  const health = state.health;
  button.hidden = health.unreachable || health.managed === false || (health.managed === undefined && !memoryTask);
  button.disabled = Boolean(memoryTask);
  const reload = engineOff();
  setText(button, memoryTask ? t('memory.' + memoryTask) : t(reload ? 'memory.reload' : 'memory.free'));
  button.title = t(reload ? 'memory.reload.title' : 'memory.free.title');
}
byId('engine-memory').onclick = async () => {
  const reload = engineOff();
  if (!reload) {
    const health = state.health;
    const active = (health.running?.length || Number(Boolean(health.busy))) + (health.queued?.length || 0);
    if (!confirm(t(active ? 'memory.confirm.busy' : 'memory.confirm'))) return;
  }
  memoryTask = reload ? 'starting' : 'freeing';
  paintMemory();
  try {
    const response = await fetch('/studio/engine?' + (reload ? 'reload' : 'unload'), {
      method: 'POST', headers: { 'X-Studio': 'engine', ...languageHeader() }
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || t('error.request', response.status));
  } catch (error) {
    alert(error.message);
  } finally {
    memoryTask = '';
    await refreshHealth();
  }
};

async function loadLibrary({ userAction = false } = {}) {
  const revision = ++state.listRequest;
  if (!state.health.connected) {
    renderLibrary();
    return;
  }
  const query = byId('search').value.trim();
  const projectId = workspace.activeId();
  const results = [];
  let more = false;
  try {
    for (let offset = 0; results.length < state.pageSize; offset += 20) {
      const params = new URLSearchParams({ q: query, sort: state.filter === 'liked' ? 'liked' : 'newest', offset });
      const page = await request('/api/sessions?' + params);
      if (revision !== state.listRequest) return;
      const items = page.sessions || [];
      if (!items.length) break;
      results.push(...items.filter(item => workspace.matches(item, projectId)));
      more = Boolean(page.more);
      if (!more) break;
    }
    state.songs = [...new Map(results.map(item => [item.id, item])).values()].slice(0, state.pageSize);
    state.more = more || results.length > state.pageSize;
    renderLibrary();
    renderPlayer();
  } catch (error) {
    if (userAction && revision === state.listRequest) notify('form-message', error.message, true);
  }
}

// The cover of a song: its project's cover if there is one, otherwise two colours taken from its id
// (always the same for the same song) with the first letter of the title.
function artwork(id, title = '') {
  const element = document.createElement('span');
  element.className = 'track-art';
  element.setAttribute('aria-hidden', 'true');
  const cover = workspace.cover?.(id);
  if (cover) {
    element.dataset.cover = 'true';
    element.style.backgroundImage = 'url("' + cover + '")';
    return element;
  }
  const seed = parseInt(id.slice(0, 6), 16) || 0, hue = seed % 360, turn = 40 + (seed >> 9) % 80;
  element.style.background = 'linear-gradient(' + (120 + (seed >> 4) % 60) + 'deg, hsl(' + hue + ' 78% 76%), hsl(' + ((hue + turn) % 360) + ' 52% 52%))';
  element.textContent = [...String(title).trim()][0]?.toUpperCase() || '♪';
  return element;
}

// What a song already has besides its audio: a master, separate tracks. Read again now and then.
const extras = { masters: new Set(), stems: new Set() };
async function refreshExtras() {
  const read = path => request(path).then(result => new Set(result.ids || []), () => null);
  const [masters, stems] = await Promise.all([read('/studio/master'), read('/studio/stems')]);
  if (masters) extras.masters = masters;
  if (stems) extras.stems = stems;
  renderLibrary();
}

// The versions of a song (retakes, songs generated together) share one card: the first in the list, or the
// one chosen in the project, stands for the card and the others open under it.
const openFamilies = new Set();
let revealed = '';   // the last chosen version for which a card was opened by itself
function songFamilies(items, pick) {
  const parents = workspace.versions?.() || {};
  const rootOf = id => { for (let hops = 0; parents[id] && hops < 60; hops++) id = parents[id]; return id; };
  const families = new Map();
  for (const item of items) {
    const root = rootOf(item.id);
    if (!families.has(root)) families.set(root, { root, items: [] });
    families.get(root).items.push(item);
  }
  for (const family of families.values()) {
    const chosen = family.items.findIndex(item => item.id === pick);
    if (chosen > 0) family.items.unshift(...family.items.splice(chosen, 1));
  }
  return [...families.values()];
}

function renderLibrary() {
  const items = orderedSongs();
  setText(byId('loaded'), t(items.length === 1 ? 'loaded.one' : 'loaded.many', items.length));
  byId('more').hidden = !state.more || !state.health.connected;
  const empty = byId('library-empty');
  empty.hidden = items.length > 0;
  if (!items.length) {
    const offline = !state.health.connected;
    const searching = Boolean(byId('search').value.trim());
    setText(byId('empty-title'), t('empty.' + (offline && state.health.readiness === 'warming' ? 'warming'
      : offline && state.health.readiness === 'unloaded' ? 'unloaded' : offline ? 'offline' : searching ? 'search' : state.filter === 'liked' ? 'liked' : workspace.activeId() ? 'project' : 'none')));
    setText(byId('empty-copy'), offline
      ? (state.health.detail || t('empty.copy.offline'))
      : t('empty.copy.' + (searching ? 'search' : state.filter === 'liked' ? 'liked' : workspace.activeId() ? 'project' : 'none')));
    byId('example').hidden = state.health.connected && (searching || state.filter === 'liked');
  }
  const pick = workspace.preferred();
  const families = songFamilies(items, pick);
  // a chosen version that is not the first of its card opens the card, so it can be seen (once: it can be closed again)
  const home = families.find(family => family.items.slice(1).some(item => item.id === state.selected?.id));
  const reveal = home ? state.selected.id + '>' + home.root : '';
  if (reveal && reveal !== revealed) openFamilies.add(home.root);
  revealed = reveal;
  const signature = JSON.stringify([items, state.selected?.id, state.filter, pick, workspace.versions?.(), [...openFamilies],
    [...extras.masters], [...extras.stems], items.map(item => workspace.cover?.(item.id))]);
  if (state.signature === signature) return;
  state.signature = signature;
  const list = byId('tracks');
  const focus = list.contains(document.activeElement) ? document.activeElement.dataset.focus : '';
  const fragment = document.createDocumentFragment();
  for (const family of families) for (const [position, item] of family.items.entries()) {
    const line = document.createElement('li');
    line.className = 'track';
    line.dataset.selected = String(item.id === state.selected?.id);
    // the cover plays the song, the rest of the row opens it
    const play = document.createElement('button');
    play.className = 'track-play';
    play.type = 'button';
    play.dataset.focus = item.id + ':play';
    if (readyAudio(item)) play.dataset.song = item.id;
    play.addEventListener('click', () => void playFromList(item));
    const select = document.createElement('button');
    select.className = 'track-select';
    select.type = 'button';
    select.dataset.focus = item.id + ':open';
    select.setAttribute('aria-pressed', line.dataset.selected);
    select.addEventListener('click', () => selectSong(item));
    const copy = document.createElement('span');
    const title = document.createElement('strong');
    const description = document.createElement('span');
    copy.className = 'track-copy';
    title.textContent = item.title || t('untitled');
    description.textContent = item.caption || statusName(item.status);
    copy.append(title, description);
    if (item.id === pick) {
      const picked = document.createElement('span');
      picked.className = 'chosen-tag';
      picked.textContent = t('chosen');
      copy.append(picked);
    }
    const badges = document.createElement('div');
    badges.className = 'track-badges';
    const badge = (text, kind) => { const mark = document.createElement('em'); mark.textContent = text; if (kind) mark.dataset.kind = kind; badges.append(mark); };
    if (position > 0) badge(t('card.version'), 'version');
    if (extras.masters.has(item.id)) badge(t('card.master'));
    if (extras.stems.has(item.id)) badge(t('card.stems'));
    copy.append(badges);
    play.append(artwork(item.id, title.textContent));
    play.setAttribute('aria-label', t(play.dataset.song ? 'card.play' : 'card.open', title.textContent));
    select.append(copy);
    const extra = document.createElement('span');
    extra.className = 'track-extra';
    const label = document.createElement('span');
    label.textContent = running.has(item.status) ? statusName(item.status)
      : item.seconds > 0 ? clock(item.seconds) : statusName(item.status);
    const like = document.createElement('button');
    like.className = 'icon-button';
    like.type = 'button';
    like.dataset.focus = item.id + ':like';
    like.textContent = item.rating === 1 ? '♥' : '♡';
    like.setAttribute('aria-label', t(item.rating === 1 ? 'like.remove' : 'like.add', title.textContent));
    like.setAttribute('aria-pressed', String(item.rating === 1));
    like.addEventListener('click', () => toggleLike(item, like));
    extra.append(label);
    if (downloadable.has(item.status) && Number(item.seconds) > 0) {
      const downloads = document.createElement('span');
      downloads.className = 'downloads';
      for (const format of ['mp3', 'flac']) {
        const link = document.createElement('a');
        link.className = 'secondary';
        link.dataset.focus = item.id + ':' + format;
        link.download = '';
        link.textContent = format.toUpperCase();
        setDownload(link, item.id, item.title, format);
        downloads.append(link);
      }
      extra.append(downloads);
    }
    extra.append(like);
    line.append(play, select, extra);
    if (position > 0) { fragment.lastElementChild.querySelector(':scope > .versions').append(line); continue; }
    if (family.items.length > 1) {
      // the other versions, closed until asked for
      const open = openFamilies.has(family.root), others = family.items.length - 1;
      const toggle = document.createElement('button');
      toggle.className = 'versions-toggle';
      toggle.type = 'button';
      toggle.dataset.focus = item.id + ':versions';
      toggle.textContent = t(others === 1 ? 'card.more.one' : 'card.more.many', others) + (open ? ' ▴' : ' ▾');
      toggle.setAttribute('aria-expanded', String(open));
      toggle.addEventListener('click', () => {
        if (!openFamilies.delete(family.root)) openFamilies.add(family.root);
        renderLibrary();
      });
      extra.prepend(toggle);
      const versions = document.createElement('ul');
      versions.className = 'versions';
      versions.hidden = !open;
      versions.setAttribute('aria-label', t('card.versions', title.textContent));
      line.append(versions);
    }
    fragment.append(line);
  }
  list.replaceChildren(fragment);
  if (focus) [...list.querySelectorAll('[data-focus]')].find(control => control.dataset.focus === focus)?.focus({ preventScroll: true });
}

function renderDetail() {
  const selection = state.selected;
  byId('detail').hidden = !selection || !state.detailVisible;
  byId('now-open').disabled = !selection;
  if (!selection) return;
  const { item, options, meta, status, frames, score, stage } = selection;
  const title = item.title || options.caption || t('untitled');
  const label = statusName(status) || status;
  setText(byId('detail-title'), title);
  setText(byId('detail-status'), label);
  setText(byId('detail-caption'), options.caption || item.caption || '');
  const duration = Math.max(frames / sampleRate, Number(item.seconds) || 0);
  const metadata = [
    [t('meta.length'), duration ? clock(duration) : undefined],
    ['BPM', meta.bpm || options.bpm], [t('meta.key'), meta.keyscale || options.keyscale],
    ['Seed', options.seed ?? item.seed]
  ];
  const metaList = document.createDocumentFragment();
  for (const [labelText, value] of metadata) {
    if (value === undefined || value === null || value === '') continue;
    const pair = document.createElement('div'), labelNode = document.createElement('dt'), data = document.createElement('dd');
    labelNode.textContent = labelText;
    data.textContent = value;
    pair.append(labelNode, data);
    metaList.append(pair);
  }
  byId('detail-meta').replaceChildren(metaList);

  const active = running.has(status);
  byId('progress-box').hidden = !active;
  const estimated = Number(meta.duration || options.duration) || 0;
  const progress = byId('generation-progress');
  if (estimated && duration) progress.value = Math.min(duration / estimated, .99);
  else progress.removeAttribute('value');
  setText(byId('generation-text'), duration ? t('audio.available', clock(duration)) : (stage ? t('stage.' + stage) : label));
  byId('pause-job').hidden = status !== 'running';
  byId('resume-job').hidden = status !== 'paused';
  byId('stop-job').hidden = !active && status !== 'paused';

  const favored = item.rating === 1;
  setText(byId('like-song'), t(favored ? 'favourite.on' : 'favourite.off'));
  byId('like-song').setAttribute('aria-pressed', String(favored));
  const rendered = duration > 0 && downloadable.has(status);
  const downloads = byId('download-control');
  downloads.hidden = !rendered;
  if (rendered) {
    for (const link of downloads.querySelectorAll('[data-download-format]')) {
      setDownload(link, selection.id, title, link.dataset.downloadFormat);
    }
  }
  byId('retake-fold').hidden = duration < 2 || active || status === 'failed';
  if (!byId('retake-fold').hidden) {
    const maximum = Math.max(1, Math.floor(duration - .5));
    const cut = byId('cut');
    cut.max = maximum;
    if (!cut.value) cut.value = Math.max(1, Math.min(30, Math.floor(duration / 2)));
  }
  byId('lyrics-fold').hidden = !options.lyrics;
  setText(byId('track-lyrics'), options.lyrics || '');
  byId('score-fold').hidden = !score;
  if (score && !selection.scoreEdited && byId('track-score').value !== score) byId('track-score').value = score;
  scoreDesk?.show(selection);
  if (document.activeElement !== byId('track-name') && !byId('rename-fold').open) byId('track-name').value = title;
  notify('track-error', selection.error || '', true);
  workspace.paintSelection(selection);
  masterDesk?.show(rendered && !active ? selection : null);
  waveDesk?.show(rendered && !active ? selection : null);
  stemsDesk?.show(rendered && !active ? selection : null);
  coverDesk?.show(selection, rendered && !active);
  renderPlayer();
}

function setDownload(link, id, title, format) {
  const name = title || 'Frequenza';
  const query = new URLSearchParams({ download: name });
  link.href = route(id, format) + '?' + query;
  link.setAttribute('aria-label', t('download.aria', name, format.toUpperCase()));
}

function applyDetails(selection, result) {
  selection.item = { ...selection.item, ...(result.song || {}) };
  selection.options = { ...selection.options, ...(result.options || {}) };
  selection.status = result.status || selection.status;
  selection.score ||= selection.options.score || '';
}

function applyEvent(selection, event) {
  selection.sequence = Math.max(selection.sequence, Number(event.seq) || 0);
  if (event.event === 'metadata') selection.meta = { ...selection.meta, ...event.metadata };
  if (event.event === 'audio') selection.frames = Math.max(selection.frames, Number(event.end) || 0);
  if (event.event === 'status') selection.frames = Math.max(selection.frames, Number(event.samples) || 0);
  if (event.event === 'abc_final' || event.event === 'abc') selection.score = event.text || selection.score;
  if (event.event === 'error') selection.error = event.message || t('error.generation');
  if (event.event === 'lm_progress') {
    selection.stage = ['plan', 'abc', 'music'].includes(event.stage) ? event.stage : '';
  }
}

async function follow(selection) {
  if (!selection || selection.polling || selection.done || !state.health.connected) return;
  selection.polling = true;
  try {
    let events;
    do {
      events = await request(route(selection.id, 'events') + '?since=' + selection.sequence);
      if (state.selected !== selection) return;
      for (const event of events.events || []) applyEvent(selection, event);
      selection.status = events.status || selection.status;
    } while (events.events?.length === 256);
    selection.done = !running.has(selection.status) && selection.status !== 'paused';
    renderDetail();
  } catch (error) {
    if (state.selected === selection && state.health.connected) {
      selection.error ||= error.message;
      renderDetail();
    }
  } finally {
    selection.polling = false;
  }
}

// On a phone the open song takes the place of the list: it starts from its top, and closing it goes back to where the list was.
let listScroll = 0;
function openingDetail() {
  if (!state.detailVisible && narrow.matches) listScroll = window.scrollY;
  state.detailVisible = true;
  byId('detail').scrollTop = 0;
  if (narrow.matches && !byId('library').hidden) window.scrollTo(0, 0);
}
function showDetail() {
  openingDetail();
  renderDetail();
}

async function playFromList(item) {
  if (!readyAudio(item)) return selectSong(item);
  if (state.selected?.id === item.id) return togglePlayback();
  const visible = state.detailVisible;
  await selectSong(item, undefined, narrow.matches && !visible);
  if (state.selected?.id === item.id) await playSelected();
}

async function selectSong(item, result, quietly = false) {
  if (result && byId('library').hidden) switchDesk(narrow.matches ? 'listen' : 'both');
  if (state.selected?.id === item.id && !result) {
    showDetail();
    return;
  }
  closeLive(false);
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  state.offset = 0;
  const selection = {
    id: item.id, item, options: {}, meta: {}, status: item.status || 'queued', sequence: 0,
    frames: 0, score: '', stage: '', error: '', scoreEdited: false, polling: false, done: false
  };
  state.selected = selection;
  if (!quietly) openingDetail();
  byId('cut').value = '';
  byId('rename-fold').open = false;
  byId('score-fold').open = false;
  byId('track-score').value = '';
  byId('retake-fold').open = false;
  renderLibrary();
  renderDetail();
  try {
    const data = result || await request(route(item.id));
    if (state.selected !== selection) return;
    applyDetails(selection, data);
    renderDetail();
    await follow(selection);
  } catch (error) {
    if (state.selected === selection) {
      selection.error = error.message;
      renderDetail();
    }
  }
}

function payloadFromForm() {
  const caption = byId('caption').value.trim();
  if (!caption) throw new Error(t('form.caption'));
  const instrumental = form.elements.mode.value === 'instrumental';
  const lyrics = instrumental ? '' : byId('lyrics').value.trim();
  if (!instrumental && !lyrics) throw new Error(t('form.lyrics'));
  const body = {
    caption, lyrics, batch: Number(byId('batch').value),
    abc: byId('abc').checked, streaming: byId('streaming').checked
  };
  const title = byId('song-title').value.trim();
  if (title) body.title = title;
  const projectId = workspace.activeId();
  if (projectId) body.project_id = projectId;
  const duration = byId('duration').value;
  if (duration) body.duration = Number(duration === 'custom' ? byId('custom-duration').value : duration);
  for (const id of ['bpm', 'seed', 'timesignature']) {
    if (byId(id).value !== '') body[id] = Number(byId(id).value);
  }
  for (const id of ['keyscale', 'score']) {
    if (byId(id).value.trim()) body[id] = byId(id).value.trim();
  }
  return body;
}

async function generate(event) {
  event.preventDefault();
  if (state.submitting || state.health.readiness !== 'ready') return;
  try {
    const body = payloadFromForm();
    state.submitting = true;
    updateForm();
    notify('form-message', t('form.sending'));
    const result = await request('/api/sessions', body);
    if (!result.id) throw new Error(t('form.no-session'));
    const count = result.batch?.length || 1;
    const message = count === 1 ? t('form.sent.one') : t('form.sent.many', count);
    const warning = [result.title_warning, result.project_warning].filter(Boolean).join(' ');
    notify('form-message', warning || message, Boolean(warning));
    if (body.project_id || count > 1) await workspace.refresh({ notify: false }).catch(() => {});   // a project, or songs made together
    state.filter = 'all';
    byId('search').value = '';
    setFilterButtons();
    await selectSong({ id: result.id, status: result.status, ...result.song }, result);
    await loadLibrary();
  } catch (error) {
    notify('form-message', error.message, true);
  } finally {
    state.submitting = false;
    updateForm();
  }
}

function setFilterButtons() {
  byId('library').querySelectorAll('[data-filter]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.filter === state.filter));
  });
}

function reuseSettings(selection, scoreOverride) {
  const { options, item } = selection;
  byId('song-title').value = (item.title || '').slice(0, 170);
  setMode(options.lyrics ? 'song' : 'instrumental');
  for (const id of ['caption', 'lyrics', 'bpm', 'keyscale', 'seed', 'timesignature', 'score']) {
    byId(id).value = options[id] ?? (id === 'caption' ? item.caption : '') ?? '';
  }
  byId('batch').value = '1';
  byId('abc').checked = Boolean(options.abc);
  byId('streaming').checked = options.streaming !== false;
  if (options.duration) {
    const seconds = String(Math.max(5, Math.min(600, Math.round(options.duration))));
    byId('duration').value = seconds;
    if (!byId('duration').value) {
      byId('duration').value = 'custom';
      byId('custom-duration').value = seconds;
    }
  } else byId('duration').value = '';
  if (scoreOverride !== undefined) {
    byId('score').value = scoreOverride;
    // tempo, key and metre are in the score: left empty, the engine takes them from there
    for (const id of ['bpm', 'keyscale', 'timesignature']) byId(id).value = '';
    byId('abc').checked = true;
    byId('advanced').open = true;
  }
  updateForm();
  saveDraft();
  focusComposer();
}

async function songAction(action, body, button) {
  const selection = state.selected;
  if (!selection || button.disabled) return;
  button.disabled = true;
  selection.error = '';
  try {
    const result = await request(route(selection.id, action), body);
    if (state.selected === selection) {
      if (action === 'retake') {
        if (result.project_warning) notify('form-message', result.project_warning, true);
        await workspace.refresh({ notify: false }).catch(() => {});
        await selectSong({ id: result.id, status: result.status, ...result.song }, result);
      } else {
        if (action === 'song') selection.item = { ...selection.item, ...result };
        else applyDetails(selection, result);
        selection.done = false;
        renderDetail();
        await follow(selection);
      }
    }
    await loadLibrary();
  } catch (error) {
    selection.error = error.message;
    if (state.selected === selection) renderDetail();
  } finally {
    button.disabled = false;
  }
}

async function toggleLike(item, button) {
  button.disabled = true;
  const rating = item.rating === 1 ? 0 : 1;
  try {
    const result = await request(route(item.id, 'song'), { rating });
    item.rating = rating;
    if (state.selected?.id === item.id) {
      state.selected.item = { ...state.selected.item, ...result, rating };
      renderDetail();
    }
    await loadLibrary();
  } catch (error) {
    notify('form-message', error.message, true);
  } finally {
    button.disabled = false;
  }
}

const playButton = byId('play');
const seek = byId('seek');
const playing = () => Boolean(state.live) || !audio.paused;
const readyAudio = item => item.seconds > 0 && !running.has(item.status);

function neighboringTrack(step) {
  const list = orderedSongs();
  const index = list.findIndex(item => item.id === state.selected?.id);
  if (index < 0) return undefined;
  for (let i = index + step; i >= 0 && i < list.length; i += step) {
    if (readyAudio(list[i])) return list[i];
  }
}

function livePosition(live) {
  const current = state.context.currentTime;
  const part = live.parts.find(segment => segment.time + segment.seconds > current);
  if (!part) return live.cursor / sampleRate;
  return part.start / sampleRate + Math.max(0, current - part.time);
}

function closeLive(remember = true) {
  const live = state.live;
  if (!live) return;
  if (remember) state.offset = livePosition(live);
  state.live = null;
  live.abort.abort();
  clearTimeout(live.timer);
  for (const part of live.parts) part.node.stop();
}

function renderPlayer() {
  const selection = state.selected;
  const active = selection && running.has(selection.status);
  const duration = selection ? Math.max(selection.frames / sampleRate, Number(selection.item.seconds) || 0) : 0;
  const total = audio.src && Number.isFinite(audio.duration) ? audio.duration : duration;
  const current = state.live ? livePosition(state.live) : audio.src ? audio.currentTime : state.offset;
  setText(byId('player-title'), selection?.item.title || selection?.options.caption || t('player.none'));
  const art = selection ? selection.id + '|' + byId('player-title').textContent + '|' + (workspace.cover?.(selection.id) || '') : '';
  if (selection && byId('player-art').dataset.song !== art) {
    byId('player-art').dataset.song = art;
    byId('player-art').replaceChildren(artwork(selection.id, byId('player-title').textContent));
  }
  setText(byId('player-state'), state.live ? t(duration > current ? 'player.live' : 'player.waiting')
    : active ? t('player.preview')
    : selection ? statusName(selection.status) : t('player.select'));
  const isPlaying = playing();
  setText(playButton, isPlaying ? 'Ⅱ' : '▶');
  for (const button of byId('tracks').querySelectorAll('.track-play[data-song]')) {
    button.dataset.playing = String(isPlaying && button.dataset.song === selection?.id);
  }
  playButton.setAttribute('aria-label', t(isPlaying ? 'player.pause' : 'player.play'));
  playButton.disabled = !selection || (!active && !duration);
  byId('previous').disabled = !neighboringTrack(-1);
  byId('next').disabled = !neighboringTrack(1);
  seek.max = Math.max(1, total);
  if (document.activeElement !== seek || !seek.matches(':active')) seek.value = Math.min(current, Math.max(1, total));
  seek.disabled = !selection || !total || Boolean(active || state.live);
  setText(byId('time'), clock(current));
  setText(byId('total'), clock(total));
  workspace.position(current);
  scoreDesk?.position(current);
}

async function pumpLive(live) {
  try {
    const selection = state.selected;
    if (live !== state.live || live.id !== selection?.id) return;
    const now = state.context.currentTime;
    live.parts = live.parts.filter(part => part.time + part.seconds > now);
    while (live.cursor < selection.frames && live.next - state.context.currentTime < 6) {
      const start = live.cursor;
      const end = Math.min(start + sampleRate * 4, selection.frames);
      const query = new URLSearchParams({ start, end, mix: 'preview' });
      const response = await fetch(route(live.id, 'pcm') + '?' + query, { signal: live.abort.signal });
      if (!response.ok) throw new Error(t('error.preview'));
      const bytes = await response.arrayBuffer();
      if (live !== state.live) return;
      if (bytes.byteLength !== (end - start) * 8) throw new Error(t('error.range'));
      const pcm = new Float32Array(bytes);
      const buffer = state.context.createBuffer(2, end - start, sampleRate);
      for (let channel = 0; channel < 2; channel++) {
        const samples = buffer.getChannelData(channel);
        for (let i = 0; i < samples.length; i++) samples[i] = pcm[i * 2 + channel];
      }
      const node = state.context.createBufferSource();
      node.buffer = buffer;
      node.connect(state.gain);
      node.addEventListener('ended', () => node.disconnect(), { once: true });
      const time = Math.max(live.next, state.context.currentTime + .04);
      node.start(time);
      live.parts.push({ node, time, start, seconds: buffer.duration });
      live.next = time + buffer.duration;
      live.cursor = end;
    }
    if (!running.has(selection.status) && live.cursor >= selection.frames && !live.parts.length) {
      closeLive(false);
      state.offset = 0;
      renderPlayer();
      return;
    }
    renderPlayer();
    live.timer = setTimeout(() => pumpLive(live), 240);
  } catch (error) {
    if (live === state.live) {
      closeLive();
      state.selected.error = error.message;
      renderDetail();
    }
  }
}

async function playSelected() {
  const selection = state.selected;
  if (!selection) return;
  try {
    if (running.has(selection.status)) {
      state.context ||= new AudioContext();
      await state.context.resume();
      if (state.selected !== selection || state.live) return;
      if (!state.gain) {
        state.gain = state.context.createGain();
        state.gain.connect(state.context.destination);
      }
      state.gain.gain.value = Number(byId('volume').value);
      const live = {
        id: selection.id, cursor: Math.floor(state.offset * sampleRate),
        next: state.context.currentTime, parts: [], abort: new AbortController()
      };
      state.live = live;
      renderPlayer();
      void pumpLive(live);
    } else {
      prepareAudio(selection);
      await audio.play();
    }
  } catch (error) {
    if (selection === state.selected) {
      selection.error = error.message;
      renderDetail();
    }
  }
}

function prepareAudio(selection) {
  if (audio.getAttribute('src')) return;
  const desired = state.offset;
  audio.src = route(selection.id, 'flac');
  if (desired > 0) {
    audio.addEventListener('loadedmetadata', () => {
      if (selection === state.selected) audio.currentTime = Math.min(desired, audio.duration || desired);
    }, { once: true });
  }
}

function togglePlayback() {
  if (state.live) closeLive();
  else if (!audio.paused) audio.pause();
  else void playSelected();
  renderPlayer();
}

async function goTrack(step) {
  const item = neighboringTrack(step);
  if (!item) return;
  const continuePlaying = playing();
  await selectSong(item);
  if (continuePlaying && state.selected?.id === item.id) await playSelected();
}

let searchTimer;
form.addEventListener('input', () => { updateForm(); saveDraft(); });
form.addEventListener('submit', generate);
byId('clear-form').addEventListener('click', () => {
  form.reset();
  byId('advanced').open = false;
  updateForm();
  saveDraft();
  notify('form-message', '');
});
byId('lyrics-template').addEventListener('click', () => {
  const lyrics = byId('lyrics');
  const skeleton = '[Verse]\n\n[Chorus]\n\n[Verse]\n\n[Chorus]\n\n[Bridge]\n\n[Chorus]\n';
  lyrics.value = (lyrics.value.trim() ? lyrics.value.trimEnd() + '\n\n' : '') + skeleton;
  lyrics.focus();
  saveDraft();
});
document.querySelectorAll('[data-preset]').forEach(button => button.addEventListener('click', () => loadPreset(button.dataset.preset)));
byId('example').addEventListener('click', () => {
  loadPreset('indie');
  byId('duration').value = '30';
  byId('batch').value = '1';
  saveDraft();
});
byId('search').addEventListener('input', () => {
  state.pageSize = 20;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => loadLibrary({ userAction: true }), 230);
});
document.querySelectorAll('[data-filter]').forEach(button => button.addEventListener('click', () => {
  state.filter = button.dataset.filter;
  state.pageSize = 20;
  setFilterButtons();
  void loadLibrary({ userAction: true });
}));
byId('refresh').addEventListener('click', async () => { await refreshHealth(); await loadLibrary({ userAction: true }); });
byId('more').addEventListener('click', () => { state.pageSize += 20; void loadLibrary({ userAction: true }); });
byId('close-detail').addEventListener('click', () => {
  state.detailVisible = false;
  renderDetail();
  if (narrow.matches) window.scrollTo(0, listScroll);
});
byId('now-open').addEventListener('click', () => {
  if (!state.selected) return;
  if (byId('library').hidden) switchDesk(narrow.matches ? 'listen' : 'both');
  showDetail();
});
// Space bar: plays or stops, when nothing is being written and no control is in use.
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') document.querySelectorAll('details.menu[open]').forEach(menu => { menu.open = false; });
  if (event.code !== 'Space' || event.target !== document.body || playButton.disabled || document.querySelector('dialog[open]')) return;
  event.preventDefault();
  togglePlayback();
});
// Pop-up menus close with a click outside them.
document.addEventListener('click', event => {
  document.querySelectorAll('details.menu[open]').forEach(menu => { if (!menu.contains(event.target)) menu.open = false; });
});
byId('reuse').addEventListener('click', () => { if (state.selected) reuseSettings(state.selected); });
byId('pause-job').addEventListener('click', event => songAction('pause', {}, event.currentTarget));
byId('resume-job').addEventListener('click', event => songAction('resume', {}, event.currentTarget));
byId('stop-job').addEventListener('click', event => songAction('stop', {}, event.currentTarget));
byId('like-song').addEventListener('click', event => { if (state.selected) void toggleLike(state.selected.item, event.currentTarget); });
byId('rename-form').addEventListener('submit', event => {
  event.preventDefault();
  const title = byId('track-name').value.trim();
  if (title) void songAction('song', { title }, event.submitter || event.currentTarget.querySelector('button'));
});
byId('retake-form').addEventListener('submit', event => {
  event.preventDefault();
  void songAction('retake', { seconds: Number(byId('cut').value) }, event.submitter || event.currentTarget.querySelector('button'));
});
byId('track-score').addEventListener('input', () => {
  if (!state.selected) return;
  state.selected.scoreEdited = true;
  scoreDesk?.show(state.selected);
});
byId('copy-score').addEventListener('click', async () => {
  const score = byId('track-score');
  try {
    await navigator.clipboard.writeText(score.value);
    setText(byId('copy-score'), t('copied'));
    setTimeout(() => setText(byId('copy-score'), t('copy')), 1200);
  } catch {
    score.focus();
    score.select();
  }
});
byId('reuse-score').addEventListener('click', () => { if (state.selected) reuseSettings(state.selected, byId('track-score').value); });
playButton.addEventListener('click', togglePlayback);
byId('previous').addEventListener('click', () => goTrack(-1));
byId('next').addEventListener('click', () => goTrack(1));
seek.addEventListener('input', () => {
  const selection = state.selected;
  if (!selection || running.has(selection.status)) return;
  state.offset = Number(seek.value);
  if (audio.src && Number.isFinite(audio.duration)) audio.currentTime = Math.min(state.offset, audio.duration);
  else prepareAudio(selection);
  setText(byId('time'), clock(state.offset));
});
byId('volume').addEventListener('input', event => {
  audio.volume = Number(event.currentTarget.value);
  if (state.gain) state.gain.gain.value = audio.volume;
});
for (const name of ['loadedmetadata', 'timeupdate', 'pause', 'play', 'ended']) audio.addEventListener(name, renderPlayer);
audio.addEventListener('error', () => {
  if (state.selected && audio.getAttribute('src')) {
    state.selected.error = t('error.audio');
    renderDetail();
  }
});

function playerPosition() {
  return state.live ? livePosition(state.live) : audio.src ? audio.currentTime : state.offset;
}

function seekMain(seconds) {
  const selection = state.selected;
  if (!selection || running.has(selection.status)) return;
  closeLive(false);
  state.offset = seconds;
  if (!audio.getAttribute('src')) prepareAudio(selection);
  else if (audio.readyState >= 1) audio.currentTime = Math.min(seconds, audio.duration || seconds);
  else audio.addEventListener('loadedmetadata', () => {
    if (state.selected === selection) audio.currentTime = Math.min(state.offset, audio.duration || state.offset);
  }, { once: true });
  renderPlayer();
}

function canCut(seconds) {
  const selection = state.selected;
  return Boolean(selection && !byId('retake-fold').hidden && seconds >= 1 && seconds <= Number(byId('cut').max));
}

const workspace = mountWorkspace({
  request, route, clock,
  announce: (message, failed) => notify('form-message', message, failed),
  selection: () => state.selected,
  draft: composerDraft,
  fillDraft: draft => { applyComposerDraft(draft); updateForm(); saveDraft(); focusComposer(); },
  changed: resetPage => {
    if (resetPage) state.pageSize = 20;
    renderDetail();
    void loadLibrary();
  },
  position: playerPosition,
  volume: () => audio.volume,
  pause: () => { closeLive(); audio.pause(); renderPlayer(); },
  seek: seekMain,
  canCut,
  cut: seconds => {
    if (!canCut(seconds)) return;
    const field = byId('cut');
    field.value = seconds.toFixed(2);
    byId('retake-fold').open = true;
    field.focus();
  }
});

audio.volume = Number(byId('volume').value);
restoreDraft();
updateForm();
renderPlayer();
let healthTick = 0;
async function tick() {
  if (healthTick % 15 === 0) void refreshExtras();
  if (healthTick++ % 3 === 0) {
    await refreshHealth();
    await loadLibrary();
  }
  await follow(state.selected);
  setTimeout(tick, 1000);
}
void workspace.init();
void tick();

function orderedSongs() {
  const songs = state.songs.filter(item => state.filter === 'all' || item.rating === 1);
  if (byId('sort').value === 'title') songs.sort((a,b) => (a.title || '').localeCompare(b.title || '', currentLanguage(), { numeric: true }));
  if (byId('sort').value === 'length') songs.sort((a,b) => (b.seconds || 0)-(a.seconds || 0));
  // in the order they are shown: the versions of a song one after the other, under its card
  return songFamilies(songs, workspace.preferred()).flatMap(family => family.items);
}
byId('sort').onchange = () => { renderLibrary(); renderPlayer(); };
function switchDesk(view) {
  if (narrow.matches && view === 'both') view = 'write';   // one thing at a time on a phone
  document.body.dataset.view = view;
  document.querySelectorAll('button[data-view]').forEach(button => button.setAttribute('aria-pressed',String(button.dataset.view===view)));
  byId('create').hidden = view === 'listen';
  byId('library').hidden = view === 'write';
}
document.querySelectorAll('button[data-view]').forEach(button => button.onclick = () => switchDesk(button.dataset.view));
document.querySelectorAll('.topbar a[href^="#"]').forEach(link => link.addEventListener('click',()=>switchDesk('both')));
narrow.addEventListener('change', () => switchDesk('both'));
if (narrow.matches) switchDesk('write');
byId('create').addEventListener('focusin', () => { if (byId('create').hidden) switchDesk('both'); });
document.querySelectorAll('[data-part]').forEach(button => button.onclick = () => {
  const area = byId('lyrics');
  const at = area.selectionStart;
  const before = area.value.slice(0,at);
  const insert = (before && !before.endsWith('\n') ? '\n' : '')+'['+button.dataset.part+']\n';
  if (area.value.length+insert.length > area.maxLength) return;
  area.setRangeText(insert,at,at,'end');
  area.focus();
  area.dispatchEvent(new Event('input',{bubbles:true}));
});

const chooser = byId('choose-adapter'), strength = byId('strength'), upload = byId('upload-adapter');
const applyAdapter = byId('apply-adapter'), prepareAdapter = byId('prepare-adapter'), feedback = byId('loader-result');
const sourceFeedback = byId('source-result');
const autoTrigger = byId('auto-trigger');
const loraFolder = byId('lora-folder');
// The two kinds of LoRA made by Lucere AFV1 Trainer, each in its own card: on the language model (composition)
// and on the DiT (sound). The engine loads both while it runs; when it cannot, the studio merges them into copies.
const ditChooser = byId('choose-dit'), ditStrength = byId('dit-strength'), ditFeedback = byId('dit-result');
const applyDit = byId('apply-dit'), prepareDit = byId('prepare-dit');
let lmLoras = {}, ditLoras = {}, adapterInUse = null, adapterNext = null, ditInUse = null, ditNext = null;
let adaptersAvailable = true, liveLora = false, liveRank = 0, ditLive = false, ditRuntime = false, ditSteps = 15;
const ditFirst = byId('dit-first'), ditLast = byId('dit-last');
// A language-model LoRA the engine can take, and the base model, need no restart.
const appliesNow = name => liveLora && (!name || (lmLoras[name] && lmLoras[name].rank <= liveRank));
// A LoRA read from the user's own folder is named "dir:<path inside it>": shown without the prefix.
const inFolder = name => name.startsWith('dir:'), shownName = name => inFolder(name) ? name.slice(4) : name;
function splitLoras(all = {}) {
  lmLoras = {};
  ditLoras = {};
  for (const [name, info] of Object.entries(all)) (info.kind === 'dit' ? ditLoras : lmLoras)[name] = info;
}

// The trainer keeps each training in a folder of its own, with one file per saved epoch: the lists follow that.
// A LoRA's training is its folder inside the user's folder; "*" holds what was imported into the studio.
const runOf = name => {
  if (!inFolder(name)) return '*';
  const path = name.slice(4), cut = path.lastIndexOf('/');
  return cut < 0 ? '.' : path.slice(0, cut);
};
const runLabel = run => run === '*' ? t('lora.run.imported') : run === '.' ? t('lora.run.loose') : run;
const number = value => currentLanguage() === 'it' ? String(value).replace('.', ',') : String(value);
function versionLabel(name, info, withBest = true) {
  if (runOf(name) === '*') return name;
  const file = shownName(name).split('/').pop();
  return (info?.epoch ? t('lora.epoch', number(info.epoch)) : file) + (/stopped/i.test(file) ? t('lora.stopped') : '')
    + (withBest && info?.best ? t('lora.best') : '');
}
// "Training · Epoch 6 × 1.00": a choice as the state lines and the notes show it.
function choiceLabel(choice, infos, none) {
  if (!choice) return none;
  const run = runOf(choice.name), version = versionLabel(choice.name, infos[choice.name], false);
  // first and last: a LoRA on the sound that acts in a part of the steps only.
  return (run === '*' || run === '.' ? version : run + ' · ' + version) + ' × ' + Number(choice.scale).toFixed(2)
    + (choice.first ? t('dit.steps.suffix', choice.first, choice.last) : '');
}
// Two lists side by side: the trainings, and the versions of the chosen one. fileSelect holds the LoRA's name.
// Choosing a training proposes its best version on the held-out songs, else the last one saved.
function loraPicker(runSelect, fileSelect, noneKey) {
  let entries = {};
  const byName = (a, b) => shownName(a).localeCompare(shownName(b), undefined, { numeric: true });
  function showVersions(selected) {
    const names = Object.keys(entries).filter(name => runOf(name) === runSelect.value).sort(byName);
    fileSelect.replaceChildren(...(runSelect.value ? names.map(name => new Option(versionLabel(name, entries[name]), name)) : [new Option('—', '')]));
    fileSelect.value = names.includes(selected) ? selected : names.find(name => entries[name].best) ?? names.at(-1) ?? '';
  }
  runSelect.onchange = () => { showVersions(); fileSelect.onchange(); };
  return {
    fill(all, selected) {
      entries = all;
      const order = run => run === '*' ? 2 : run === '.' ? 1 : 0;
      const runs = [...new Set(Object.keys(all).map(runOf))].sort((a, b) => order(a) - order(b) || a.localeCompare(b, undefined, { numeric: true }));
      const count = run => Object.keys(all).filter(name => runOf(name) === run).length;
      runSelect.replaceChildren(new Option(t(noneKey), ''), ...runs.map(run => new Option(runLabel(run)
        + (count(run) > 1 ? t(run === '*' || run === '.' ? 'lora.run.files' : 'lora.run.versions', count(run)) : ''), run)));
      runSelect.value = all[selected] ? runOf(selected) : '';
      showVersions(selected);
    }
  };
}
const lmPicker = loraPicker(byId('choose-run'), chooser, 'lora.run.none');
const ditPicker = loraPicker(byId('choose-ditrun'), ditChooser, 'dit.run.none');
// The facts of one LoRA as small labels: kind, rank, size, and what the trainer wrote about it.
function showFacts(target, info, kindKey) {
  target.hidden = !info;
  if (!info) return;
  const fact = (text, title, best) => {
    const item = document.createElement('span');
    item.textContent = text;
    if (title) item.title = title;
    if (best) item.dataset.best = '';
    return item;
  };
  target.replaceChildren(...[
    fact(t(kindKey)),
    fact(t('lora.fact.rank', info.rank)),
    fact(t('lora.fact.mb', info.mb)),
    info.trigger && fact(t('lora.fact.trigger', info.trigger), t('lora.fact.trigger.title')),
    info.tokenizer && fact(t('lora.fact.tokenizer', info.tokenizer), t('lora.fact.tokenizer.title')),
    Number.isFinite(info.held) && fact(t('lora.fact.held', number(info.held.toFixed(3))) + (info.best ? t('lora.fact.lowest') : ''), t('lora.fact.held.title'), info.best)
  ].filter(Boolean));
}
// Under the description: which LoRAs the engine is running and whether the trigger word is being added. The
// button that opens the LoRA window says how many are in use.
function showTriggerNote() {
  const used = adapterInUse, line = byId('trigger-note'), notes = [];
  if (used?.trigger) notes.push(t(used.auto === false ? 'lora.note.off' : 'lora.note.on', choiceLabel(used, lmLoras), used.trigger));
  if (ditInUse) notes.push(t('dit.note', choiceLabel(ditInUse, ditLoras)));
  line.hidden = !notes.length;
  line.textContent = notes.join(' ');
  const active = Boolean(used) + Boolean(ditInUse);
  byId('load-lora').textContent = active ? t(active === 1 ? 'lora.active.one' : 'lora.active.many', active) : t('lora.open');
}
function showState(target, current, next, infos, none) {
  target.dataset.on = Boolean(adaptersAvailable && current);
  if (!adaptersAvailable) return void (target.textContent = t('lora.unavailable'));
  const now = choiceLabel(current, infos, none), later = choiceLabel(next, infos, none);
  target.textContent = t('lora.state', now) + (later === now ? '' : t('lora.state.next', later));
}
function showScale() {
  const lora = lmLoras[chooser.value];
  showFacts(byId('lm-help'), lora, 'lora.kind.lm');
  byId('auto-trigger-row').hidden = !lora?.trigger;
  applyAdapter.textContent = appliesNow(chooser.value) ? t('lora.apply.now') : t('lora.apply');
  prepareAdapter.hidden = Boolean(appliesNow(chooser.value));
  strength.disabled = !chooser.value;
  byId('scale-label').textContent = chooser.value ? Number(strength.value).toFixed(2) : '—';
}
function showDit() {
  showFacts(byId('dit-help'), ditLoras[ditChooser.value], 'lora.kind.dit');
  applyDit.textContent = ditLive ? t('lora.apply.now') : t('lora.apply');
  prepareDit.hidden = ditLive;
  ditStrength.disabled = !ditChooser.value;
  byId('dit-scale-label').textContent = ditChooser.value ? Number(ditStrength.value).toFixed(2) : '—';
  // The steps can be chosen only when the engine loads the LoRA while it runs.
  const steps = ditWindow(), free = Boolean(ditChooser.value) && ditRuntime;
  const quick = [...document.querySelectorAll('[data-ditsteps]')];
  byId('dit-steps').dataset.off = !free;
  for (const control of [ditFirst, ditLast, ...quick]) control.disabled = !free;
  byId('dit-steps-label').textContent = !ditChooser.value ? '—' : !steps.first ? t('dit.steps.all')
    : steps.first === steps.last ? t('dit.steps.one', steps.first, ditSteps) : t('dit.steps.range', steps.first, steps.last, ditSteps);
  const half = Math.ceil(ditSteps / 2), now = steps.first ? steps.first + '-' + steps.last : 'all';
  const ranges = { all: 'all', start: '1-' + half, end: (half + 1) + '-' + ditSteps };
  for (const button of quick) button.setAttribute('aria-pressed', String(now === ranges[button.dataset.ditsteps]));
}
// The steps written in the two fields, kept inside 1…ditSteps and in order; nothing when they are all of them.
const ditStep = (value, otherwise) => Math.min(ditSteps, Math.max(1, Math.round(Number(value)) || otherwise));
function ditWindow() {
  const first = ditStep(ditFirst.value, 1), last = Math.max(first, ditStep(ditLast.value, ditSteps));
  return ditRuntime && ditChooser.value && (first > 1 || last < ditSteps) ? { first, last } : {};
}
function setDitWindow(first, last) {
  ditFirst.value = first;
  ditLast.value = last;
  showDit();
}
ditFirst.onchange = () => { const first = ditStep(ditFirst.value, 1); setDitWindow(first, Math.max(first, ditStep(ditLast.value, ditSteps))); };
ditLast.onchange = () => { const last = ditStep(ditLast.value, ditSteps); setDitWindow(Math.min(last, ditStep(ditFirst.value, 1)), last); };
for (const button of document.querySelectorAll('[data-ditsteps]')) {
  button.onclick = () => {
    const half = Math.ceil(ditSteps / 2), kind = button.dataset.ditsteps;
    setDitWindow(kind === 'end' ? half + 1 : 1, kind === 'start' ? half : ditSteps);
  };
}
// What depends on the language and is not a fixed text: the two lists and the state of the two cards.
function showApplied() {
  lmPicker.fill(lmLoras, chooser.value);
  ditPicker.fill(ditLoras, ditChooser.value);
  showState(byId('applied'), adapterInUse, adapterNext, lmLoras, t('lora.base'));
  showState(byId('dit-applied'), ditInUse, ditNext, ditLoras, t('dit.base'));
  showDit();
}
chooser.onchange = () => { strength.value = 1; showScale(); };
strength.oninput = showScale;
ditChooser.onchange = () => { ditStrength.value = 1; showDit(); };
ditStrength.oninput = showDit;
async function loadAdapters(selected) {
  const data = await request('/studio/adapters');
  splitLoras(data.loras);
  adapterInUse = data.current;
  adapterNext = data.next;
  ditInUse = data.dit?.current || null;
  ditNext = data.dit?.next || null;
  adaptersAvailable = data.available !== false;
  liveLora = Boolean(data.live);
  liveRank = data.maxRank || 0;
  ditLive = Boolean(data.ditLive);
  ditRuntime = Boolean(data.ditRuntime);
  ditSteps = data.ditSteps || 15;
  ditFirst.max = ditLast.max = ditSteps;
  loraFolder.value = data.folder || '';
  // a file just imported is chosen in the card of its kind
  const forDit = Boolean(selected && ditLoras[selected]), forLm = Boolean(selected && lmLoras[selected]);
  lmPicker.fill(lmLoras, (forLm ? selected : adapterNext?.name) ?? '');
  ditPicker.fill(ditLoras, (forDit ? selected : ditNext?.name) ?? '');
  autoTrigger.checked = (chooser.value && chooser.value === adapterInUse?.name ? adapterInUse.auto : adapterNext?.auto) !== false;
  strength.value = forLm ? 1 : adapterNext?.scale ?? 1;
  ditStrength.value = forDit ? 1 : ditNext?.scale ?? 1;
  ditFirst.value = forDit ? 1 : ditNext?.first ?? 1;
  ditLast.value = forDit ? ditSteps : ditNext?.last ?? ditSteps;
  showScale();
  showDit();
  showTriggerNote();
  showState(byId('applied'), adapterInUse, adapterNext, lmLoras, t('lora.base'));
  showState(byId('dit-applied'), ditInUse, ditNext, ditLoras, t('dit.base'));
  // Nothing to choose from yet: show where the LoRAs come from.
  if (!Object.keys(data.loras || {}).length) byId('lora-source').open = true;
  if (data.busy) feedback.textContent = t('lora.busy');
  else if (data.problem) feedback.textContent = t('lora.problem', data.problem);
  // The plugin's own words when only the choice of steps could not be used (lora-runtime/frequenza_dit_lora.py).
  if (data.ditProblem?.startsWith('the LoRA is on in every step')) ditFeedback.textContent = t('dit.problem.steps', data.ditProblem);
  else if (data.ditProblem) ditFeedback.textContent = t('dit.problem', data.ditProblem);
}
const loraControls = [applyAdapter, prepareAdapter, upload, chooser, byId('choose-run'), applyDit, prepareDit, ditChooser, byId('choose-ditrun'), byId('save-folder')];
const applyControls = [applyAdapter, prepareAdapter, applyDit, prepareDit];
async function adapterTask(task, result = feedback) {
  for (const control of loraControls) control.disabled = true;
  feedback.textContent = ditFeedback.textContent = sourceFeedback.textContent = '';
  try { await task(); }
  catch (error) { result.textContent = error.message; }
  finally {
    for (const control of loraControls) control.disabled = applyControls.includes(control) && !adaptersAvailable;
    upload.value = '';
  }
}
async function sendAdapter(query, body, type) {
  const response = await fetch('/studio/adapters' + query, {
    method: 'POST', headers: { 'X-Studio': 'adapters', 'Content-Type': type, ...languageHeader() }, body
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || t('lora.error'));
  return result;
}
const adapterChoice = () => JSON.stringify({ name: chooser.value, scale: Number(strength.value), auto: autoTrigger.checked });
byId('load-lora').onclick = () => {
  byId('loader').showModal();
  if (!chooser.disabled) adapterTask(() => loadAdapters());
};
byId('loader-close').onclick = () => byId('loader').close();
autoTrigger.onchange = () => {
  if (!adapterInUse || chooser.value !== adapterInUse.name) return;   // for another LoRA the choice is sent when it is applied
  adapterTask(async () => {
    await sendAdapter('?trigger=' + (autoTrigger.checked ? 'on' : 'off'), '{}', 'application/json');
    await loadAdapters();
    feedback.textContent = t(autoTrigger.checked ? 'lora.trigger.on' : 'lora.trigger.off');
  });
};
request('/studio/adapters').then(data => {
  splitLoras(data.loras);
  adapterInUse = data.current;
  ditInUse = data.dit?.current || null;
  showTriggerNote();
}).catch(() => {});
upload.onchange = () => adapterTask(async () => {
  const file = upload.files[0];
  if (!file) return;
  if (file.size > 700000000 || !file.name.endsWith('.safetensors')) throw new Error(t('lora.file'));
  sourceFeedback.textContent = t('lora.importing');
  const name = file.name.slice(0, -12).replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^[_-]+/, '').slice(0, 60);
  const result = await sendAdapter('?import=' + encodeURIComponent(name), file, 'application/octet-stream');
  await loadAdapters(result.name);
  sourceFeedback.textContent = t('lora.imported');
}, sourceFeedback);
byId('save-folder').onclick = () => adapterTask(async () => {
  const result = await sendAdapter('?folder', JSON.stringify({ folder: loraFolder.value.trim() }), 'application/json');
  await loadAdapters();
  sourceFeedback.textContent = result.folder ? t('lora.folder.read', result.count) : t('lora.folder.none');
}, sourceFeedback);
prepareAdapter.onclick = () => adapterTask(async () => {
  feedback.textContent = t('lora.preparing');
  await sendAdapter('', adapterChoice(), 'application/json');
  await loadAdapters();
  feedback.textContent = t('lora.saved');
});
applyAdapter.onclick = () => {
  const now = appliesNow(chooser.value);
  if (!now && !confirm(t('lora.confirm'))) return;
  adapterTask(async () => {
    const what = chooser.value ? choiceLabel({ name: chooser.value, scale: strength.value }, lmLoras) : t('lora.base');
    feedback.textContent = now ? t('lora.applying') : t('lora.merging');
    const result = await sendAdapter('', adapterChoice(), 'application/json');
    if (result.live) {
      await loadAdapters();
      feedback.textContent = t('lora.applied.now', what);
      return;
    }
    if (now && !confirm(t('lora.confirm.fallback'))) {
      await loadAdapters();
      feedback.textContent = t('lora.saved.next');
      return;
    }
    feedback.textContent = t('lora.restarting');
    await sendAdapter('?restart', '{}', 'application/json');
    await loadAdapters();
    feedback.textContent = t('lora.done', what);
  });
};
// The DiT LoRA: applied in memory by the running engine, or, where that is not possible, merged into a copy of
// the DiT when the choice is sent, for the engine to start on.
const ditChoice = () => JSON.stringify({ name: ditChooser.value, scale: Number(ditStrength.value), ...ditWindow() });
const ditWorking = () => ditChooser.value && !ditRuntime ? t('dit.merging') : t('dit.saving');
prepareDit.onclick = () => adapterTask(async () => {
  ditFeedback.textContent = ditWorking();
  await sendAdapter('?dit', ditChoice(), 'application/json');
  await loadAdapters();
  ditFeedback.textContent = t('lora.saved');
}, ditFeedback);
applyDit.onclick = () => {
  const now = ditLive;
  if (!now && !confirm(t('lora.confirm'))) return;
  adapterTask(async () => {
    const what = ditChooser.value ? choiceLabel({ name: ditChooser.value, scale: ditStrength.value, ...ditWindow() }, ditLoras) : t('dit.base');
    ditFeedback.textContent = now ? t('lora.applying') : ditWorking();
    const result = await sendAdapter('?dit', ditChoice(), 'application/json');
    if (result.live) {
      await loadAdapters();
      ditFeedback.textContent = t('dit.applied.now', what);
      return;
    }
    if (now && !confirm(t('lora.confirm.fallback'))) {
      await loadAdapters();
      ditFeedback.textContent = t('lora.saved.next');
      return;
    }
    ditFeedback.textContent = t('lora.restarting');
    await sendAdapter('?restart', '{}', 'application/json');
    await loadAdapters();
    ditFeedback.textContent = t('lora.done', what);
  }, ditFeedback);
};

// Convert audio: a file of the user's is sent to the studio, FFmpeg converts it, the browser saves the result.
const convertFile = byId('convert-file'), convertFormat = byId('convert-format'), convertQuality = byId('convert-quality');
const convertRun = byId('convert-run'), convertResult = byId('convert-result');
let convertFormats = null;
function showConvertQuality() {
  const list = convertFormats?.[convertFormat.value] || [];
  byId('convert-quality-row').hidden = !list.length;
  convertQuality.replaceChildren(...list.map(value => new Option(t(convertFormat.value === 'wav' ? 'convert.bits' : 'convert.kbps', value), value)));
}
function showConverter() {
  if (!convertFormats) return;
  const names = Object.keys(convertFormats), chosen = convertFormat.value, quality = convertQuality.value;
  convertFormat.replaceChildren(...names.map(name => new Option(t('convert.format.' + name), name)));
  if (names.includes(chosen)) convertFormat.value = chosen;
  showConvertQuality();
  if (quality && [...convertQuality.options].some(option => option.value === quality)) convertQuality.value = quality;
  convertRun.disabled = !names.length;
  if (!names.length) convertResult.textContent = t('convert.ffmpeg');
}
convertFormat.onchange = showConvertQuality;
byId('open-converter').onclick = async () => {
  byId('converter').showModal();
  if (convertFormats) return;
  try {
    convertFormats = (await request('/studio/convert')).formats || {};
    showConverter();
  } catch (error) { convertResult.textContent = error.message; }
};
byId('converter-close').onclick = () => byId('converter').close();
convertRun.onclick = async () => {
  const file = convertFile.files[0];
  if (!file) { convertResult.textContent = t('convert.choose'); return; }
  convertRun.disabled = true;
  convertResult.textContent = t('convert.working');
  try {
    const query = new URLSearchParams({ format: convertFormat.value, quality: convertQuality.value });
    const response = await fetch('/studio/convert?' + query, {
      method: 'POST', headers: { 'X-Studio': 'convert', 'Content-Type': 'application/octet-stream', ...languageHeader() }, body: file
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || t('convert.error'));
    const link = document.createElement('a');
    link.href = '/studio/convert?' + new URLSearchParams({ get: result.id, download: file.name.replace(/\.[^.]+$/, '') });
    link.download = '';
    link.textContent = t('convert.save');
    const size = result.bytes >= 1e6 ? (result.bytes / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(result.bytes / 1e3)) + ' kB';
    convertResult.replaceChildren(t('convert.done', size) + ' ', link);
    link.click();
  } catch (error) {
    convertResult.textContent = error.message;
  } finally {
    convertRun.disabled = false;
  }
};

// Language: fixed texts are translated by i18n.js; everything painted from here is painted again.
const languagePicker = byId('language');
languagePicker.value = currentLanguage();
languagePicker.onchange = () => setLanguage(languagePicker.value);
onLanguage(() => {
  state.signature = '';
  updateForm();
  paintHealth();
  renderLibrary();
  renderDetail();
  renderPlayer();
  showTriggerNote();
  showScale();
  showApplied();
  showDit();
  showConverter();
  workspace.relabel();
  masterDesk?.relabel();
  waveDesk?.relabel();
  stemsDesk?.relabel();
  scoreDesk?.relabel();
  coverDesk?.relabel();
  writerDesk?.relabel();
});
translatePage();

// ---- Mastering ----
// Loaded apart, like the parts below: if one of these files cannot be loaded, its entry simply does not appear.
masterDesk = await import('./master.js').then(kit => kit.mountMastering({
  byId, route, clock,
  selection: () => state.selected,
  titleOf: selection => selection.item.title || selection.options.caption || t('untitled'),
  volume: () => audio.volume,
  pause: () => { closeLive(); audio.pause(); renderPlayer(); }
}), () => null);
if (masterDesk) renderDetail();

// ---- Score: the view in a song's details, and the editor ----
const scoreKit = await Promise.all([import('./score.js'), import('./pianoroll.js')])
  .then(([tools, roll]) => ({ ...tools, ...roll })).catch(() => null);
if (scoreKit) scoreDesk = mountScoreDesk(scoreKit);
else byId('track-score-text').open = true;

// ---- Waveform of the song ----
// Where each section starts, in seconds, from the score of the song (nothing without a score).
function songSections(selection) {
  const text = selection.score || '';
  if (selection.sectionsOf !== text) {
    selection.sectionsOf = text;
    selection.sections = [];
    if (scoreKit && text.trim()) {
      try {
        const score = scoreKit.parseScore(text), unit = scoreKit.secondsPerUnit(score);
        selection.sections = score.bars.filter(bar => bar.section).map(bar => ({ name: bar.section, seconds: bar.start * unit }));
      } catch { /* a score that cannot be read: no sections */ }
    }
  }
  return selection.sections;
}
// Prepares "Regenerate from a point" with these seconds: Regenerate is still to be pressed.
function prepareCut(seconds) {
  if (!canCut(seconds)) return;
  const field = byId('cut');
  field.value = seconds.toFixed(2);
  byId('retake-fold').open = true;
  field.focus();
}
waveDesk = await import('./wave.js').then(kit => kit.mountWave({
  byId, clock, audio,
  seconds: selection => Math.max(selection.frames / sampleRate, Number(selection.item.seconds) || 0),
  position: playerPosition,
  playing: () => !audio.paused || Boolean(state.live),
  seek: seekMain,
  play: () => void playSelected(),
  sections: songSections,
  canCut, cut: prepareCut
}), () => null);
if (waveDesk) renderDetail();

// ---- Separate tracks (stems) ----
stemsDesk = await import('./stems.js').then(kit => kit.mountStems({
  byId, clock,
  selection: () => state.selected,
  titleOf: selection => selection.item.title || selection.options.caption || t('untitled'),
  volume: () => audio.volume,
  pause: () => { closeLive(); audio.pause(); renderPlayer(); }
}), () => null);
if (stemsDesk) renderDetail();

function mountScoreDesk(kit) {
  const dialog = byId('score-editor');
  const quarterBpm = score => Math.round(score.tempo.bpm * 4 * score.tempo.num / score.tempo.den);
  const facts = score => t(score.bars.length === 1 ? 'score.bars.one' : 'score.bars.many', score.bars.length) + ' · '
    + t('score.facts', clock(kit.totalLength(score) * kit.secondsPerUnit(score)), quarterBpm(score)) + ' · ' + score.bars[0].key;
  // what the reader of the score could not make sense of, at most two things
  const told = problems => problems.slice(0, 2).map(({ key, args }) => t(key, ...args)).join('; ');
  const songSeconds = selection => selection ? Math.max(selection.frames / sampleRate, Number(selection.item.seconds) || 0) : 0;
  const songPlaying = () => !audio.paused || Boolean(state.live);
  let shown = null, shownText = null, session = { source: 'composer', selection: null, dirty: false };

  // In a song's details: the score as a drawing, with a cursor that follows the listening.
  const overview = kit.createRoll(byId('track-roll'), {
    editable: false, height: 168, rows: 18, zoom: 20, silent: true, onToggle: togglePlayback,
    onSeek: units => {
      const selection = state.selected, seconds = songSeconds(selection);
      if (!selection || !shown || !seconds || running.has(selection.status)) return;
      seekMain(Math.min(units * kit.secondsPerUnit(shown), Math.max(0, seconds - .2)));
      if (!songPlaying()) void playSelected();
    }
  });

  function show(selection) {
    const text = selection ? byId('track-score').value : '';
    if (text === shownText) return;
    shownText = text;
    const score = text.trim() ? kit.parseScore(text) : null;
    shown = score?.bars.length ? score : null;
    for (const id of ['track-roll', 'track-roll-legend', 'edit-score']) byId(id).hidden = !shown;
    if (!shown) return;
    overview.load(shown);
    setText(byId('track-roll-facts'), facts(shown));
    position(playerPosition());
  }

  function position(seconds) {
    if (shown && !byId('score-fold').hidden && byId('score-fold').open) {
      overview.setCursor(Math.min(seconds / kit.secondsPerUnit(shown), kit.totalLength(shown)), songPlaying());
    }
    if (dialog.open && session.source === 'track' && songPlaying() && !roll.playing()) {
      const score = roll.score();
      roll.setCursor(Math.min(seconds / kit.secondsPerUnit(score), kit.totalLength(score)), true);
    }
  }
  let ticking = 0;
  const tick = () => {
    position(playerPosition());
    ticking = songPlaying() ? requestAnimationFrame(tick) : 0;
    if (!ticking) refresh();
  };
  audio.addEventListener('play', () => { if (!ticking) ticking = requestAnimationFrame(tick); refresh(); });
  byId('score-fold').addEventListener('toggle', () => { overview.resize(); position(playerPosition()); });

  // The editor.
  const roll = kit.createRoll(byId('score-roll'), {
    height: 400,
    onChange: () => { session.dirty = true; },
    onState: () => refresh(),
    onInfo: text => setText(byId('score-info'), text),
    onSeek: units => {
      if (session.source !== 'track' || !songPlaying() || state.live) return;
      seekMain(Math.min(units * kit.secondsPerUnit(roll.score()), Math.max(0, songSeconds(session.selection) - .2)));
    }
  });

  function refresh() {
    const score = roll.score();
    if (!score || !dialog.open) return;
    for (const button of dialog.querySelectorAll('[data-score-voice]')) {
      button.setAttribute('aria-pressed', String(button.dataset.scoreVoice === roll.voice()));
    }
    byId('score-undo').disabled = !roll.canUndo();
    byId('score-redo').disabled = !roll.canRedo();
    byId('score-bar-remove').disabled = score.bars.length <= 1;
    if (document.activeElement !== byId('score-bpm')) byId('score-bpm').value = quarterBpm(score);
    setText(byId('score-key'), score.bars[0].key);
    const seconds = songSeconds(session.selection);
    setText(byId('score-facts'), facts(score) + (session.source === 'track' && seconds ? ' · ' + t('score.facts.song', clock(seconds)) : ''));
    setText(byId('score-play'), t(roll.playing() ? 'score.stop' : 'score.play'));
    const song = byId('score-song');
    song.hidden = session.source !== 'track' || !seconds || running.has(session.selection.status);
    setText(song, t(songPlaying() ? 'score.song.stop' : 'score.song.play'));
    const apply = byId('score-apply'), ready = state.health.readiness === 'ready';
    apply.hidden = session.source !== 'track';
    apply.disabled = !ready;
    apply.title = ready ? '' : t('score.engine');
    if (document.activeElement !== byId('score-text')) byId('score-text').value = kit.writeScore(score);
    if (!roll.describe() && !byId('score-info').textContent) setText(byId('score-info'), t('score.hint'));
  }

  function keyFromField(value) {
    const match = /^\s*([A-G])\s*([#b♭♯]?)\s*(m(?!aj)|min|minor)?/i.exec(value || '');
    if (!match) return 'C';
    return match[1].toUpperCase() + match[2].replace('♭', 'b').replace('♯', '#') + (match[3] ? 'm' : '');
  }

  function name() {
    const { source, link, selection } = session;
    setText(byId('score-editor-title'), source === 'composer' ? t('score.title') : t('score.title.of', link ? link.title : selection.item.title || t('untitled')));
    setText(byId('score-editor-lead'), t(source === 'track' ? 'score.lead.track' : link ? 'score.lead.cover' : 'score.lead.composer'));
    setText(byId('score-use'), t(source === 'track' ? 'score.reuse' : 'score.use'));
  }

  // source: 'composer' (the field of the composition), 'track' (the chosen song) or 'cover' (the Cover window, which
  // with link gives { title, text, save } and takes the score back when the editor closes).
  function open(source, link) {
    const selection = source === 'track' ? state.selected : null;
    if (source === 'track' && !selection) return;
    const text = link ? link.text : source === 'track' ? byId('track-score').value : byId('score').value;
    let score = text.trim() ? kit.parseScore(text) : null;
    const problems = score?.problems || [];
    if (!score?.bars.length) {
      const beats = Number(byId('timesignature').value) || 4;
      score = kit.emptyScore({
        bars: 8, bpm: Number(byId('bpm').value) || 90, key: keyFromField(byId('keyscale').value),
        meter: beats === 6 ? [6, 8] : [beats, 4]
      });
      score.bars[0].section = 'intro';
    }
    session = { source, selection, link, dirty: false };
    name();
    const snap = byId('score-snap');
    snap.replaceChildren(...[4, 8, 16].map(part => new Option('1/' + part, String(score.unit / part), part === 8, part === 8)));
    notify('score-message', problems.length ? t('score.problems', told(problems)) : '', true);
    setText(byId('score-info'), '');
    dialog.showModal();
    roll.load(score);
    roll.setSnap(Number(snap.value));
    roll.setVoice(score.notes.Vocal.length ? 'Vocal' : 'Ins');
    if (source === 'track' && songSeconds(selection)) roll.setCursor(Math.min(playerPosition() / kit.secondsPerUnit(score), kit.totalLength(score)), true);
    refresh();
  }

  // When the editor closes the score goes back to the field it came from: nothing is lost.
  function store() {
    if (!session.dirty) return;
    session.dirty = false;
    const text = kit.writeScore(roll.score());
    if (session.link) session.link.save(text.trim());
    else if (session.source === 'composer') {
      byId('score').value = text;
      byId('abc').checked = true;
      byId('advanced').open = true;
      updateForm();
      saveDraft();
    } else if (state.selected === session.selection) {
      byId('track-score').value = text;
      session.selection.scoreEdited = true;
      show(session.selection);
    }
  }
  // "Close" saves at once; the event covers the Esc key too
  const shut = () => { roll.stop(); store(); dialog.close(); };
  dialog.addEventListener('close', () => { roll.stop(); store(); });

  async function regenerate() {
    const selection = session.selection, button = byId('score-apply');
    if (!selection || button.disabled) return;
    const { options, item } = selection;
    const body = {
      caption: options.caption || item.caption || '', lyrics: options.lyrics || '', batch: 1, abc: true,
      streaming: options.streaming !== false, score: kit.writeScore(roll.score()).trim()
    };
    if (!body.caption) return notify('score-message', t('score.no-caption'), true);
    // tempo, key and metre are not sent: the engine takes them from the score
    if (options.duration) body.duration = Number(options.duration);
    const seed = options.seed ?? item.seed;
    if (seed !== undefined && seed !== null && seed !== '') body.seed = Number(seed);
    const mark = ' · ' + t('score.version');
    body.title = ((item.title || t('untitled')).replace(/ · (score|partitura)$/, '') + mark).slice(0, 170);
    if (byId('track-project').value) body.project_id = byId('track-project').value;
    if (workspace.linksVersions?.()) body.version_of = selection.id;      // only if the server knows what to do with it
    button.disabled = true;
    notify('score-message', t('score.sending'));
    try {
      const result = await request('/api/sessions', body);
      if (!result.id) throw new Error(t('form.no-session'));
      shut();
      if (body.project_id || body.version_of) await workspace.refresh({ notify: false }).catch(() => {});
      await selectSong({ id: result.id, status: result.status, ...result.song }, result);
      await loadLibrary();
    } catch (error) {
      notify('score-message', error.message, true);
    } finally {
      button.disabled = false;
    }
  }

  byId('score-close').onclick = shut;
  for (const button of dialog.querySelectorAll('[data-score-voice]')) button.onclick = () => roll.setVoice(button.dataset.scoreVoice);
  byId('score-snap').onchange = event => roll.setSnap(Number(event.target.value));
  byId('score-bpm').onchange = event => {
    const bpm = Math.max(30, Math.min(300, Math.round(Number(event.target.value)) || 90));
    event.target.value = bpm;
    if (bpm !== quarterBpm(roll.score())) roll.apply(score => { score.tempo = { num: 1, den: 4, bpm }; });
  };
  byId('score-down').onclick = () => roll.apply(score => kit.transpose(score, -1));
  byId('score-up').onclick = () => roll.apply(score => kit.transpose(score, 1));
  byId('score-undo').onclick = () => roll.undo();
  byId('score-redo').onclick = () => roll.redo();
  byId('score-bar-add').onclick = () => roll.apply(score => kit.appendBar(score));
  byId('score-bar-remove').onclick = () => roll.apply(score => {
    if (score.bars.length <= 1) return;
    const bar = score.bars.pop();
    for (const voice of kit.VOICES) {
      score.notes[voice] = score.notes[voice].filter(note => note.start < bar.start)
        .map(note => ({ ...note, length: Math.min(note.length, bar.start - note.start) }));
    }
    score.chords = score.chords.filter(chord => chord.start < bar.start);
  });
  byId('score-zoom-in').onclick = () => roll.zoom(1.25);
  byId('score-zoom-out').onclick = () => roll.zoom(.8);
  byId('score-play').onclick = () => {
    if (roll.playing()) return roll.stop();
    if (songPlaying()) togglePlayback();
    roll.play();
  };
  byId('score-song').onclick = () => {
    if (songPlaying()) return togglePlayback();
    roll.stop();
    const score = roll.score(), cursor = roll.cursor();
    if (cursor !== null && !running.has(session.selection.status)) {
      seekMain(Math.min(cursor * kit.secondsPerUnit(score), Math.max(0, songSeconds(session.selection) - .2)));
    }
    void playSelected();
  };
  audio.addEventListener('pause', refresh);
  byId('score-midi').onclick = () => {
    const link = document.createElement('a');
    const title = session.selection?.item.title || byId('song-title').value.trim() || t('fold.score');
    link.href = URL.createObjectURL(new Blob([kit.toMidi(roll.score())], { type: 'audio/midi' }));
    link.download = title.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 120) + '.mid';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 4000);
  };
  byId('score-read').onclick = () => {
    const parsed = kit.parseScore(byId('score-text').value);
    if (!parsed.bars.length) return notify('score-message', t('score.no-bars'), true);
    roll.apply(score => { Object.assign(score, parsed); });
    notify('score-message', parsed.problems.length ? t('score.read.problems', told(parsed.problems)) : t('score.read.done'), parsed.problems.length > 0);
  };
  byId('score-apply').onclick = () => void regenerate();
  byId('score-use').onclick = () => {
    const { selection, link } = session, text = kit.writeScore(roll.score());
    session.dirty = session.dirty || session.source === 'composer';
    shut();
    if (link) return;
    if (session.source === 'track' && selection) reuseSettings(selection, text);
    else focusComposer();
  };
  byId('edit-score').onclick = () => open('track');
  byId('compose-score').hidden = false;
  byId('compose-score').onclick = () => open('composer');
  show(state.selected);
  return {
    show, position, edit: link => open('cover', link),
    relabel() {
      if (shown) setText(byId('track-roll-facts'), facts(shown));
      overview.relabel();
      roll.relabel();
      if (dialog.open) { name(); setText(byId('score-info'), ''); refresh(); }
    }
  };
}

// ---- Cover: the same song in another style ----
// It needs the tools of the score.
if (scoreKit) coverDesk = await import('./cover.js').then(kit => kit.mountCover({
  byId, clock, kit: scoreKit,
  selection: () => state.selected,
  titleOf: selection => selection.item.title || selection.options.caption || t('untitled'),
  volume: () => audio.volume,
  pause: () => { closeLive(); audio.pause(); renderPlayer(); },
  readiness: () => memoryTask ? 'warming' : state.health.readiness,
  wakeEngine: () => { if (engineOff() && !memoryTask) byId('engine-memory').click(); },
  loraNote: () => byId('trigger-note').textContent,
  projectId: () => workspace.activeId(),
  editScore: link => scoreDesk.edit(link),
  async sent(result, body) {
    const warning = [result.title_warning, result.project_warning].filter(Boolean).join(' ');
    notify('form-message', warning || t('cover.sent'), Boolean(warning));
    if (body.project_id || result.batch?.length > 1) await workspace.refresh({ notify: false }).catch(() => {});
    state.filter = 'all';
    byId('search').value = '';
    setFilterButtons();
    await selectSong({ id: result.id, status: result.status, ...result.song }, result);
    await loadLibrary();
  },
  compose(body) {
    setMode(body.lyrics ? 'song' : 'instrumental');
    for (const [id, value] of Object.entries({
      'song-title': body.title, caption: body.caption, lyrics: body.lyrics, score: body.score, seed: '',
      bpm: body.bpm, keyscale: body.keyscale, timesignature: body.timesignature, batch: body.batch
    })) byId(id).value = String(value ?? '');
    byId('abc').checked = byId('streaming').checked = byId('advanced').open = true;
    byId('duration').value = 'custom';
    byId('custom-duration').value = String(body.duration);
    updateForm();
    saveDraft();
    focusComposer();
  }
}), () => null);
if (coverDesk) renderDetail();

// ---- Writing help and simple mode ----
writerDesk = await import('./writer.js').then(kit => kit.mountWriter({
  byId, form,
  setMode: mode => { setMode(mode); updateForm(); },
  ready: () => state.health.readiness === 'ready' && !state.submitting,
  submit: () => generate(new Event('submit'))
}), () => null);

// ---- Song sheet (PDF) ----
// Title, facts, description, lyrics and score in one file, written here in the page (songpdf.js). Optionally the
// name of every note under it (Do Re Mi or C D E). If the module cannot be loaded, the button does not appear.
await import('./songpdf.js').then(kit => {
  const button = byId('song-pdf'), names = byId('song-pdf-names');
  if (!button) return;
  button.hidden = false;
  if (names && kit.solfege) {
    // note names on the score: the choice is kept for the next times
    names.hidden = false;
    try { names.value = localStorage.getItem('frequenza-pdf-names-v1') || ''; } catch { /* no browser storage */ }
    names.onchange = () => { try { localStorage.setItem('frequenza-pdf-names-v1', names.value); } catch { /* as above */ } };
  }
  button.onclick = () => {
    const selection = state.selected;
    if (!selection) return;
    try {
      const { item, options, meta, frames } = selection;
      const title = item.title || options.caption || t('untitled');
      const duration = Math.max(frames / sampleRate, Number(item.seconds) || 0);
      const naming = names && !names.hidden ? names.value : '', key = meta.keyscale || options.keyscale;
      const bytes = kit.songPdf({
        title, noteNames: naming,
        facts: [[t('meta.length'), duration ? clock(duration) : ''], ['BPM', meta.bpm || options.bpm],
          [t('meta.key'), naming === 'solfege' && key ? kit.solfege(key, { major: t('pdf.major'), minor: t('pdf.minor') }) : key],
          ['Seed', options.seed ?? item.seed]],
        caption: options.caption || item.caption || '', lyrics: options.lyrics || '',
        score: byId('track-score').value.trim() || selection.score || ''
      }, {
        untitled: t('untitled'), description: t('pdf.description'), lyrics: t('pdf.lyrics'), score: t('pdf.score'),
        page: t('pdf.page'), made: t('pdf.made'), upper: t('pdf.upper'), lower: t('pdf.lower'), voiceOnly: t('pdf.voice'),
        insOnly: t('pdf.instrument'), tempo: t('pdf.tempo'), instrumental: t('pdf.instrumental'), noScore: t('pdf.no-score')
      });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      link.download = (title.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Frequenza') + '.pdf';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 4000);
    } catch (error) {
      notify('track-error', t('pdf.failed', error.message), true);
    }
  };
}, () => {});
