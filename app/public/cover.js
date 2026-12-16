// Cover: the same song, with its words and its tune, in another style. The server listens to the original and gets
// lyrics, score and a description out of it (cover.mjs); here they are checked, the new style is described and the
// song is generated. Flash is sent a song like any other: lyrics, a score to follow and a description. It never
// hears the original.
import { t, languageHeader } from './i18n.js';

// The score to send: as it is, or moved by some semitones and with the voice an octave up or down.
export function arrange(kit, text, { steps = 0, octave = 0 } = {}) {
  if (!steps && !octave) return text.trim();
  const score = kit.parseScore(text);
  if (steps) kit.transpose(score, steps);
  for (const note of score.notes.Vocal) note.pitch += 12 * octave;
  return kit.writeScore(score).trim();
}

// Tempo, key and metre written in the score, in the form of the composition's fields.
export function planOf(kit, text) {
  const score = kit.parseScore(text), plan = {};
  if (!score.bars.length) return plan;
  plan.bpm = Math.round(score.tempo.bpm * 4 * score.tempo.num / score.tempo.den);
  const key = /^([A-G][#b]?)(m?)$/.exec(score.bars[0].key), [beats, value] = score.bars[0].meter;
  if (key) plan.keyscale = key[1] + (key[2] ? ' minor' : ' major');
  if ((value === 4 && [3, 4].includes(beats)) || (value === 8 && beats === 6)) plan.timesignature = beats;
  return plan;
}

// What a key is called when it is moved by some semitones.
export const movedKey = (kit, key, steps) => kit.transpose(kit.parseScore('K:' + key + '\nV: Vocal\nz16|'), steps).bars[0].key;

// How long the cover should be: as the original, longer or shorter if the tempo of the score was changed.
export function lengthOf(kit, cover) {
  const score = kit.parseScore(cover.score || '');
  const now = score.bars.length ? kit.totalLength(score) * kit.secondsPerUnit(score) : 0;
  const ratio = now && cover.heard ? now / cover.heard : 1;
  return Math.max(5, Math.min(600, Math.round(cover.seconds * ratio)));
}

const stages = {
  memory: 'cover.stage.memory', 'lyrics:loading': 'cover.stage.lyrics-loading', lyrics: 'cover.stage.lyrics',
  'style:loading': 'cover.stage.style-loading', style: 'cover.stage.style',
  'score:loading': 'cover.stage.score-loading', score: 'cover.stage.score', engine: 'cover.stage.engine'
};

export function mountCover({ byId, clock, kit, selection, titleOf, volume, pause, readiness, wakeEngine, loraNote, projectId, editScore, sent, compose }) {
  const dialog = byId('cover-dialog'), player = byId('cover-audio');
  const fields = { title: byId('cover-title-field'), lyrics: byId('cover-lyrics'), caption: byId('cover-caption') };
  let server = null, cover = null, unsaved = {}, saving = 0, timer = 0, shownScore = null, sending = false, opening = false;

  const call = async (path = '', body) => {
    const post = body !== undefined, file = body instanceof Blob;
    const response = await fetch('/studio/cover' + path, post ? {
      method: 'POST', body: file ? body : JSON.stringify(body),
      headers: { 'X-Studio': 'cover', 'Content-Type': file ? 'application/octet-stream' : 'application/json', ...languageHeader() }
    } : { headers: languageHeader() });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || t('error.request', response.status));
    return result;
  };
  const say = (message, failed = false) => {
    const line = byId('cover-feedback');
    line.textContent = message;
    line.hidden = !message;
    line.classList.toggle('error', failed);
  };
  const attempt = async task => { try { await task(); } catch (error) { say(error.message, true); } };
  // Asks the server to listen; without `steps` it writes the lyrics and the score that are missing.
  const listen = steps => attempt(async () => {
    say('');
    await save();
    note(await call('/' + cover.id + '/listen', steps ? { steps } : {}));
    byId('cover-listen').scrollIntoView({ block: 'center' });      // where its progress is shown, and stopped
  });
  const listening = () => Boolean(cover && server?.busy === cover.id);

  // ---- the drawing of the score: the cursor follows the original ----
  const roll = kit.createRoll(byId('cover-roll'), {
    editable: false, height: 168, rows: 18, zoom: 20, silent: true, onToggle: toggle,
    onSeek: units => {
      const score = roll.score();
      if (!score || !player.duration) return;
      player.currentTime = Math.min(units * kit.secondsPerUnit(score), Math.max(0, player.duration - 0.2));
      if (player.paused) toggle();
    }
  });
  function toggle() {
    if (!player.paused) return player.pause();
    pause();
    player.volume = volume();
    player.play().catch(() => say(t('cover.unplayable'), true));
  }
  function paintPlayer() {
    const seconds = player.duration || cover?.seconds || 0;
    byId('cover-play').textContent = t(player.paused ? 'cover.play' : 'cover.pause');
    byId('cover-position').textContent = clock(player.currentTime);
    byId('cover-length').textContent = clock(seconds);
    byId('cover-seek').max = String(seconds || 1);
    byId('cover-seek').value = String(player.currentTime);
    const score = roll.score();
    if (shownScore && score) roll.setCursor(Math.min(player.currentTime / kit.secondsPerUnit(score), kit.totalLength(score)), !player.paused);
  }
  for (const name of ['play', 'pause', 'timeupdate', 'loadedmetadata', 'ended']) player.addEventListener(name, paintPlayer);

  // ---- what the window shows ----
  function paintList() {
    const list = byId('cover-list'), covers = server?.covers || [];
    byId('cover-saved').hidden = !covers.length;
    list.replaceChildren(...covers.map(item => {
      const row = document.createElement('li'), name = document.createElement('button'), facts = document.createElement('span'), remove = document.createElement('button');
      name.type = remove.type = 'button';
      name.className = 'cover-open';
      name.textContent = item.title;
      name.onclick = () => attempt(() => openCover(item.id));
      facts.textContent = clock(item.seconds) + (server.busy === item.id ? ' · ' + t('cover.item.busy') : item.score ? '' : ' · ' + t('cover.item.new'));
      remove.className = 'quiet';
      remove.textContent = t('cover.remove');
      remove.setAttribute('aria-label', t('cover.remove.aria', item.title));
      remove.onclick = () => attempt(async () => {
        if (!confirm(t('cover.remove.confirm', item.title))) return;
        server = { ...server, ...await call('/' + item.id + '/remove', {}) };
        paintList();
      });
      row.append(name, facts, remove);
      return row;
    }));
  }

  function paintScore() {
    const text = cover?.score || '';
    if (text !== shownScore) {
      shownScore = text;
      const score = text ? kit.parseScore(text) : null;
      byId('cover-score').hidden = !score?.bars.length;
      if (score?.bars.length) {
        roll.load(score);
        const { key } = score.bars[0];
        byId('cover-score-facts').textContent = t(score.bars.length === 1 ? 'score.bars.one' : 'score.bars.many', score.bars.length) + ' · ' + planOf(kit, text).bpm + ' BPM · ' + key;
        byId('cover-steps').replaceChildren(...Array.from({ length: 25 }, (_, index) => 12 - index).map(steps =>
          new Option(steps ? (steps > 0 ? '+' : '−') + Math.abs(steps) + ' · ' + movedKey(kit, key, steps) : t('cover.key.original', key), String(steps))));
      }
    }
    byId('cover-steps').value = String(cover.steps);
    byId('cover-octave').value = String(cover.octave);
  }

  function paint() {
    byId('cover-start').hidden = Boolean(cover);
    byId('cover-work').hidden = !cover;
    byId('cover-song').textContent = cover ? cover.title + ' · ' + clock(cover.seconds) : '';
    const reason = server?.available === false ? t('cover.ffmpeg') : server?.kit?.reason || '';
    const line = byId('cover-kit');
    line.textContent = reason;
    line.hidden = !reason || Boolean(cover?.score);
    paintModels();
    byId('cover-new').disabled = opening || server?.available === false;
    if (!cover) return paintList();
    const busy = listening();
    for (const [name, field] of Object.entries(fields)) {
      if (!(name in unsaved) && document.activeElement !== field && field.value !== cover[name]) field.value = cover[name];
    }
    byId('cover-instrumental').checked = cover.instrumental;
    const writing = step => busy && Boolean(server.job?.steps.includes(step));      // what the server is about to write stays shut
    fields.lyrics.disabled = cover.instrumental || writing('lyrics');
    fields.caption.disabled = writing('style');
    for (const [step, button] of [['lyrics', 'cover-hear-lyrics'], ['style', 'cover-hear-style']]) {
      byId(button).disabled = Boolean(server?.busy) || !server?.kit?.[step];
      byId(button).title = server?.kit?.[step] ? '' : t('cover.model.missing');
    }
    paintDescribed();
    byId('cover-instrumental').disabled = busy;
    // the listening: needed while the score is missing, or the lyrics of a song that is not instrumental
    const words = cover.instrumental || cover.lyrics.trim() || (unsaved.lyrics || '').trim();
    byId('cover-listen').hidden = !busy && Boolean(cover.score && words);
    byId('cover-listen-text').textContent = busy
      ? t(stages[server.job?.stage] || 'cover.stage.other') + ' ' + clock(server.job?.seconds)
      : t(words ? 'cover.listen.score' : cover.score ? 'cover.listen.lyrics' : 'cover.listen.both') + ' ' + t('cover.listen.engine');
    byId('cover-run').hidden = busy;
    byId('cover-run').disabled = Boolean(server?.busy);
    byId('cover-cancel').hidden = !busy || server.job?.stage === 'engine';
    byId('cover-progress').hidden = !busy;
    const notes = byId('cover-notes');
    notes.hidden = !cover.notes?.length;
    notes.replaceChildren(...(cover.notes || []).map(text => Object.assign(document.createElement('li'), { textContent: text })));
    paintScore();
    paintReady();
  }

  // Is the description still the one the model wrote of the original?
  function paintDescribed() {
    byId('cover-described').hidden = !cover?.described || fields.caption.value.trim() !== cover.described;
  }

  // ---- the models that listen, and the folder they are in ----
  let shownFolder = null;
  function paintModels() {
    const facts = server?.kit;
    if (!facts) return;
    byId('cover-models-list').replaceChildren(...[
      [t('cover.model.lyrics'), facts.lyrics, facts.from?.lyrics?.model], [t('cover.model.style'), facts.style, facts.from?.style?.model],
      [t('cover.model.score'), facts.score, facts.trainer]
    ].map(([name, ready, place]) => {
      const row = document.createElement('li');
      row.append(Object.assign(document.createElement('b'), { textContent: name + ': ' }), ready ? t('cover.model.ready', place) : t('cover.model.none'));
      return row;
    }));
    if (facts.from?.server && !facts.from.corrected) {
      byId('cover-models-list').append(Object.assign(document.createElement('li'), { textContent: t('cover.model.common', facts.from.server) }));
    }
    byId('cover-folder-auto').hidden = !facts.folder;
    byId('cover-folder-save').disabled = byId('cover-folder-auto').disabled = Boolean(server.busy);
    const folder = facts.folder || facts.trainer || '';
    if (folder !== shownFolder) byId('cover-folder').value = shownFolder = folder;
  }
  const chooseFolder = async folder => {
    const line = byId('cover-folder-feedback');
    const tell = (text, failed) => { line.textContent = text; line.hidden = !text; line.classList.toggle('error', failed); };
    tell(t('cover.folder.looking'), false);
    try {
      const result = await call('/folder', { folder });
      shownFolder = null;
      server = { ...server, kit: result.kit };
      paint();
      tell(folder ? t('cover.folder.saved') : t('cover.folder.back'), false);
    } catch (error) { tell(error.message, true); }
  };

  // What changes by itself while the window is open: the engine and the LoRA in use.
  function paintReady() {
    const state = readiness(), off = ['unloaded', 'offline'].includes(state);
    byId('cover-lora').textContent = loraNote() || t('cover.lora.none');
    byId('cover-generate').disabled = sending || listening() || !cover?.score || state !== 'ready';
    byId('cover-compose').disabled = listening() || !cover?.score;
    byId('cover-wake').hidden = !off || listening();
    const note = byId('cover-engine');
    note.hidden = state === 'ready' || listening();
    note.textContent = t(off ? 'cover.engine.off' : 'cover.engine.loading');
  }

  // ---- corrections are saved by themselves ----
  function change(values) {
    if (!cover) return;
    Object.assign(unsaved, values);
    say('');
    clearTimeout(saving);
    saving = setTimeout(() => void attempt(save), 700);
  }
  async function save() {
    clearTimeout(saving);
    if (!cover || !Object.keys(unsaved).length) return;
    const { id } = cover, values = unsaved;
    unsaved = {};
    try {
      const result = await call('/' + id + '/save', values);
      if (cover?.id === id) note(result);
    } catch (error) {
      unsaved = { ...values, ...unsaved };
      throw error;
    }
  }
  function note(result) {
    server = { ...server, ...result };
    if (result.cover) cover = { ...result.cover, ...unsaved };   // what is still being written stays as it is
    paint();
    if (result.error) say(result.error, true);
    watch();
  }
  // During a listening the server is asked every second how far it is.
  function watch() {
    clearTimeout(timer);
    if (!dialog.open) return;
    timer = setTimeout(async () => {
      const id = cover?.id;
      try {
        if (server?.busy) {
          const result = await call(id ? '/' + id : '');
          if (cover?.id === id) return note(result);
        } else if (cover) paintReady();
      } catch { /* tried again in a second */ }
      watch();
    }, 1000);
  }

  function showCover(result) {
    unsaved = {};
    shownScore = null;
    cover = null;
    say('');
    note(result);
    player.src = '/studio/cover/' + cover.id + '/audio';
    paintPlayer();
    dialog.scrollTop = 0;
  }
  async function openCover(id) { showCover(await call('/' + id)); }
  async function backToList() {
    await save();
    player.pause();
    player.removeAttribute('src');
    cover = null;
    say('');
    note(await call());
  }

  async function open(song) {
    if (!dialog.open) dialog.showModal();
    await attempt(async () => {
      if (cover) await backToList();
      else note(await call());
      if (!song) return;
      opening = true;
      paint();
      say(t('cover.taking'));
      try {
        showCover(await call('/song/' + song.id, { title: titleOf(song), lyrics: song.options.lyrics || '', instrumental: !song.options.lyrics, score: byId('track-score').value.trim() || song.score || '' }));
      } finally {
        opening = false;
        paint();
      }
    });
  }

  // ---- the cover ----
  // The body of the request: that of the composition, with the score and the length of the original.
  async function body() {
    await save();
    if (!cover.caption.trim()) throw new Error(t('cover.need.caption'));
    if (!cover.instrumental && !cover.lyrics.trim()) throw new Error(t('cover.need.lyrics'));
    const score = arrange(kit, cover.score, cover);
    if (score.length > 24000) throw new Error(t('cover.score.long'));
    return {
      title: (cover.title + ' (cover)').slice(0, 170), caption: cover.caption.trim(), lyrics: cover.instrumental ? '' : cover.lyrics.trim(),
      abc: true, score, ...planOf(kit, score), duration: lengthOf(kit, cover), batch: Number(byId('cover-batch').value), streaming: true
    };
  }

  byId('cover-generate').onclick = () => attempt(async () => {
    sending = true;
    paintReady();
    try {
      const request = await body(), project = projectId();
      if (project) request.project_id = project;
      say(t('cover.sending'));
      const response = await fetch('/api/sessions', { method: 'POST', headers: { 'Content-Type': 'application/json', ...languageHeader() }, body: JSON.stringify(request) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.id) throw new Error(result.error || t('cover.refused'));
      say('');
      dialog.close();
      await sent(result, request);
    } finally {
      sending = false;
      paintReady();
    }
  });
  byId('cover-compose').onclick = () => attempt(async () => {
    const request = await body();
    dialog.close();
    compose(request);
  });

  byId('cover-new').onclick = () => attempt(async () => {
    const file = byId('cover-file').files[0];
    if (!file) throw new Error(t('cover.need.file'));
    opening = true;
    paint();
    say(t('cover.opening'));
    try {
      showCover(await call('?' + new URLSearchParams({ title: file.name.replace(/\.[^.]+$/, '').slice(0, 160) }), file));
      byId('cover-file').value = '';
    } finally {
      opening = false;
      paint();
    }
  });
  byId('cover-run').onclick = () => listen();
  byId('cover-hear-lyrics').onclick = () => {
    if (fields.lyrics.value.trim() && !confirm(t('cover.rewrite.confirm'))) return;
    void listen(['lyrics']);
  };
  byId('cover-hear-style').onclick = () => {
    const text = fields.caption.value.trim();
    if (text && text !== cover.described && !confirm(t('cover.describe.confirm'))) return;
    void listen(['style']);
  };
  byId('cover-folder-save').onclick = () => void chooseFolder(byId('cover-folder').value.trim());
  byId('cover-folder-auto').onclick = () => void chooseFolder('');
  byId('cover-cancel').onclick = () => attempt(async () => { await call('/cancel', {}); say(t('cover.stopped')); });
  byId('cover-score-edit').onclick = () => {
    player.pause();
    editScore({ title: cover.title, text: cover.score, save: text => { cover.score = text; paint(); change({ score: text }); void attempt(save); } });
  };
  byId('cover-wake').onclick = () => { wakeEngine(); paintReady(); };
  byId('cover-lora-open').onclick = () => byId('load-lora').click();
  byId('cover-play').onclick = toggle;
  byId('cover-seek').oninput = event => { player.currentTime = Number(event.target.value); };
  for (const [name, field] of Object.entries(fields)) field.oninput = () => { change({ [name]: field.value }); paintDescribed(); };
  byId('cover-instrumental').onchange = event => { cover.instrumental = event.target.checked; change({ instrumental: cover.instrumental }); paint(); };
  byId('cover-steps').onchange = event => { cover.steps = Number(event.target.value); change({ steps: cover.steps }); };
  byId('cover-octave').onchange = event => { cover.octave = Number(event.target.value); change({ octave: cover.octave }); };
  byId('cover-back').onclick = () => attempt(backToList);
  byId('cover-close').onclick = () => dialog.close();
  dialog.addEventListener('close', () => {
    player.pause();
    clearTimeout(timer);
    void attempt(save);
  });
  byId('cover-track').onclick = () => { if (selection()) void open(selection()); };
  byId('open-cover').hidden = false;
  byId('open-cover').onclick = () => {
    if (!cover) return void open();
    // the cover that was left open is found again
    dialog.showModal();
    void attempt(() => openCover(cover.id));
  };

  return {
    // in a song's details: the button is there when the song has audio
    show: (current, ready) => { byId('cover-track').hidden = !current || !ready; },
    relabel() { shownScore = null; roll.relabel(); paintPlayer(); paint(); }
  };
}
