// Writing help and simple mode. A model of the Ollama on this computer writes the music description, the
// lyrics, or a whole song from one idea. Everything this module shows stays hidden until it is mounted: if
// something goes wrong here, the page is the one it was before.
//
// mountWriter({ byId, form, ready, submit, setMode }) -> { ready, simple, relabel }
//   form      the compose form
//   ready()   true when the music engine can take a song now
//   submit()  sends the form to the engine (like the "Generate music" button)
//   setMode() switches between "With lyrics" and "Instrumental"
import { t, currentLanguage, languageHeader } from './i18n.js';

const modeKey = 'frequenza-studio-compose-mode', ideaKey = 'frequenza-studio-idea';
// Texts by task: keys of the tables in i18n.js.
const startTexts = { caption: 'writer.writing.caption', lyrics: 'writer.writing.lyrics', fix: 'writer.writing.fix' };
const progressTexts = { caption: 'writer.progress.caption', lyrics: 'writer.progress.lyrics', fix: 'writer.progress.fix' };
const doneTexts = { caption: 'writer.done.caption', lyrics: 'writer.done.lyrics', fix: 'writer.done.fix' };
const decimal = text => currentLanguage() === 'it' ? text.replace('.', ',') : text;

export async function mountWriter({ byId, form, ready, submit, setMode }) {
  const idea = byId('idea'), language = byId('idea-language'), note = byId('writer-note');
  const dialog = byId('writer-dialog');
  const buttons = { caption: byId('write-caption'), lyrics: byId('write-lyrics'), fix: byId('fix-lyrics'), song: byId('simple-go') };
  let status = null, running = null, undo = null;

  const call = async (path, body) => {
    const response = await fetch(path, body === undefined ? { headers: languageHeader() } : {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Studio': 'writer', ...languageHeader() }, body: JSON.stringify(body)
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || t('error.request', response.status));
    return result;
  };
  const say = (message, error = false) => {
    note.textContent = message || '';
    note.hidden = !message;
    note.classList.toggle('error', error);
  };
  const fill = (id, value) => {
    const field = byId(id);
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));   // counters and saved draft, as if typed by hand
  };
  const instrumental = () => form.elements.mode.value === 'instrumental';
  const seconds = () => {
    const value = byId('duration').value;
    return Number(value === 'custom' ? byId('custom-duration').value : value) || 120;
  };
  const size = bytes => bytes >= 1e9 ? decimal((bytes / 1e9).toFixed(1)) + ' GB' : Math.round(bytes / 1e6) + ' MB';

  // ---- simple / full ----
  const simple = () => form.classList.contains('simple');
  function setCompose(mode) {
    const on = mode === 'simple';
    form.classList.toggle('simple', on);
    byId('create').classList.toggle('simple', on);
    byId('compose-mode').querySelectorAll('[data-compose]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.compose === mode)));
    buttons.song.hidden = !on;
    try { localStorage.setItem(modeKey, on ? 'simple' : 'full'); } catch { /* the browser's storage is not available */ }
    refresh();
  }

  // ---- state of the buttons ----
  function refresh() {
    const busy = Boolean(running);
    for (const button of Object.values(buttons)) button.disabled = busy;
    byId('writer-stop').hidden = !busy;
    byId('writer-undo').hidden = busy || !undo;
    byId('writer-actions').hidden = byId('writer-stop').hidden && byId('writer-undo').hidden;
    const model = status?.settings.model;
    byId('writer-open').textContent = !status ? t('writer.open.wait') : !status.reachable ? t('writer.open.offline') : model ? model + ' ⚙' : t('writer.open.choose');
    byId('idea-label').textContent = simple() ? t('idea.simple') : t('idea.full');
  }

  // ---- settings ----
  async function load() {
    status = await call('/studio/writer').catch(() => null);
    refresh();
    return status;
  }
  function showSettings() {
    const settings = status?.settings || { url: 'http://127.0.0.1:11434', model: '', device: 'cpu' };
    byId('writer-url').value = settings.url;
    dialog.querySelectorAll('[name=writer-device]').forEach(radio => { radio.checked = radio.value === settings.device; });
    const picker = byId('writer-model');
    picker.replaceChildren(new Option(status?.reachable ? t('writer.pick') : t('writer.no-models'), ''));
    for (const model of status?.models || []) {
      const facts = [model.parameters, model.cloud ? t('writer.cloud') : size(model.bytes)].filter(Boolean).join(' · ');
      picker.add(new Option(model.name + (facts ? ' (' + facts + ')' : ''), model.name));
    }
    if (settings.model && ![...picker.options].some(option => option.value === settings.model)) picker.add(new Option(t('writer.missing', settings.model), settings.model));
    picker.value = settings.model;
    const state = byId('writer-state');
    state.textContent = !status ? t('writer.state.down')
      : status.reachable ? (status.models.length === 1 ? t('writer.state.one', status.version, settings.url) : t('writer.state.many', status.version, settings.url, status.models.length))
      : t('writer.state.offline', settings.url);
    state.classList.toggle('error', !status?.reachable);
    byId('writer-feedback').hidden = true;
  }
  async function openSettings() {
    await load();
    showSettings();
    if (!dialog.open) dialog.showModal();
  }
  async function saveSettings() {
    const feedback = byId('writer-feedback');
    try {
      status = await call('/studio/writer/settings', {
        url: byId('writer-url').value, model: byId('writer-model').value,
        device: dialog.querySelector('[name=writer-device]:checked')?.value || 'cpu'
      });
      showSettings();
      refresh();
      feedback.textContent = status.settings.model ? t('writer.saved') : t('writer.saved.pick');
      feedback.classList.remove('error');
    } catch (error) {
      feedback.textContent = error.message;
      feedback.classList.add('error');
    }
    feedback.hidden = false;
  }

  // ---- writing ----
  // Sends the request and reads the answer line by line: onRow for each piece, then returns the final result.
  async function stream(task, input, onRow) {
    const abort = new AbortController();
    running = { abort, started: Date.now() };
    refresh();
    try {
      const response = await fetch('/studio/writer/' + task, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Studio': 'writer', ...languageHeader() }, body: JSON.stringify(input), signal: abort.signal
      });
      if (!response.ok || !response.body) throw new Error((await response.json().catch(() => ({}))).error || t('error.request', response.status));
      const reader = response.body.getReader(), decoder = new TextDecoder();
      let pending = '', done = null;
      const take = row => {
        if (!row.trim()) return;
        const message = JSON.parse(row);
        if (message.error) throw new Error(message.error);
        if (message.done) done = message.done;
        else onRow?.(message);
      };
      for (;;) {
        const { value, done: finished } = await reader.read();
        if (finished) break;
        pending += decoder.decode(value, { stream: true });
        const rows = pending.split('\n');
        pending = rows.pop();
        rows.forEach(take);
      }
      take(pending);
      if (!done) throw new Error(t('writer.broken'));
      return done;
    } finally {
      running = null;
      refresh();
    }
  }
  const waited = () => Math.round((Date.now() - running.started) / 1000) + ' s';
  const facts = done => t('writer.facts', decimal(String(done.seconds)), done.model) + (done.cut ? t('writer.cut') : '');

  async function prepared() {
    if (running) return false;
    if (!status?.reachable || !status.settings.model) {
      await openSettings();
      return false;
    }
    return true;
  }
  const kept = () => ({ title: byId('song-title').value, caption: byId('caption').value, lyrics: byId('lyrics').value, mode: form.elements.mode.value });
  function restore(values) {
    setMode(values.mode);
    fill('song-title', values.title);
    fill('caption', values.caption);
    fill('lyrics', values.lyrics);
  }

  // The description, the lyrics, or a tidy-up of the lyrics: the model writes into the box while you watch.
  async function writeField(task) {
    if (!await prepared()) return;
    const target = task === 'caption' ? 'caption' : 'lyrics';
    if (task === 'lyrics' && instrumental()) setMode('song');
    const before = kept();
    const input = {
      idea: idea.value, language: language.value, duration: seconds(), instrumental: instrumental(),
      title: before.title, caption: before.caption, lyrics: before.lyrics
    };
    let text = '';
    say(t(startTexts[task], status.settings.model));
    try {
      const done = await stream(task, input, row => {
        if (!row.text) return;
        text += row.text;
        byId(target).value = text;
        say(t(progressTexts[task], waited()));
      });
      fill(target, done.text);
      undo = before;
      say(t(doneTexts[task], facts(done)));
    } catch (error) {
      restore(before);
      say(error.name === 'AbortError' ? t('writer.stopped.restored') : error.message, error.name !== 'AbortError');
    }
    refresh();
  }

  // Simple mode: from one idea, title + description + lyrics, and then straight to the engine.
  async function writeSong() {
    if (!await prepared()) return;
    if (!idea.value.trim()) {
      say(t('writer.need-idea'), true);
      idea.focus();
      return;
    }
    const before = kept();
    say(t('writer.writing.song', status.settings.model));
    try {
      const done = await stream('song', { idea: idea.value, language: language.value, duration: seconds(), instrumental: instrumental() },
        row => { if (row.progress) say(t('writer.progress.song', waited(), row.progress)); });
      fill('song-title', done.title);
      fill('caption', done.caption);
      if (!instrumental()) fill('lyrics', done.lyrics);
      undo = before;
      const name = done.title ? t('writer.quoted', done.title) : t('writer.the-song');
      if (ready()) {
        say(t('writer.song.sent', name, facts(done)));
        submit();
      } else {
        setCompose('full');
        say(t('writer.song.kept', name, facts(done)));
      }
    } catch (error) {
      say(error.name === 'AbortError' ? t('writer.stopped') : error.message, error.name !== 'AbortError');
    }
    refresh();
  }

  // ---- wiring ----
  buttons.caption.addEventListener('click', () => writeField('caption'));
  buttons.lyrics.addEventListener('click', () => writeField('lyrics'));
  buttons.fix.addEventListener('click', () => writeField('fix'));
  buttons.song.addEventListener('click', writeSong);
  byId('writer-stop').addEventListener('click', () => running?.abort.abort());
  byId('writer-undo').addEventListener('click', () => {
    if (!undo || running) return;
    restore(undo);
    undo = null;
    say(t('writer.restored'));
    refresh();
  });
  byId('writer-open').addEventListener('click', openSettings);
  byId('writer-close').addEventListener('click', () => dialog.close());
  byId('writer-save').addEventListener('click', saveSettings);
  byId('compose-mode').querySelectorAll('[data-compose]').forEach(button => button.addEventListener('click', () => setCompose(button.dataset.compose)));
  const remember = () => {
    try { localStorage.setItem(ideaKey, JSON.stringify({ idea: idea.value, language: language.value })); } catch { /* no storage */ }
  };
  idea.addEventListener('input', remember);
  language.addEventListener('change', remember);

  // ---- start ----
  await load();
  for (const name of status?.languages || ['Italiano', 'English']) language.add(new Option(name, name));
  let stored = {}, mode = 'full';
  try {
    stored = JSON.parse(localStorage.getItem(ideaKey) || '{}') || {};
    mode = localStorage.getItem(modeKey) === 'simple' ? 'simple' : 'full';
  } catch { /* no storage */ }
  if (typeof stored.idea === 'string') idea.value = stored.idea.slice(0, 2000);
  if ([...language.options].some(option => option.value === stored.language)) language.value = stored.language;
  for (const id of ['compose-mode', 'idea-box', 'write-caption', 'write-lyrics', 'fix-lyrics']) byId(id).hidden = false;
  setCompose(mode);
  return {
    ready: true, simple,
    // the language changed: write the texts built here again
    relabel() {
      refresh();
      if (dialog.open) showSettings();
    }
  };
}
