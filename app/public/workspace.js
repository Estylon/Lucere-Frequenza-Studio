import { t, languageHeader } from './i18n.js';

const byId = id => document.getElementById(id);
const exportable = new Set(['complete', 'paused', 'stopped']);

function option(value, text) {
  const item = document.createElement('option');
  item.value = value;
  item.textContent = text;
  return item;
}

function refill(select, placeholder, items, value) {
  const previous = select.value;
  select.replaceChildren(option('', placeholder), ...items.map(item => option(item.id, item.name)));
  const desired = value ?? previous;
  if (items.some(item => item.id === desired)) select.value = desired;
}

function button(label, action, className = 'secondary') {
  const control = document.createElement('button');
  control.type = 'button';
  control.className = className;
  control.textContent = label;
  control.addEventListener('click', action);
  return control;
}

export function mountWorkspace(hooks) {
  const { request, route, clock, announce } = hooks;
  const scope = byId('project-scope');
  const projectDialog = byId('project-dialog');
  const compareDialog = byId('compare-dialog');
  const compareAudio = { A: byId('compare-audio-a'), B: byId('compare-audio-b') };
  const pair = { A: null, B: null };
  let data = { projects: [], tracks: {}, presets: [], can_tag: false };
  let editingProject = null;
  let inspectedId = null;
  let marks = [];
  let activeSlot = 'A';
  let comparePosition = 0;
  let compareRequest = 0;
  let revision = 0;

  const activeProject = () => data.projects.find(project => project.id === scope.value);
  const preset = () => data.presets.find(item => item.id === byId('preset-picker').value);

  function localValue(key, value) {
    try {
      if (value === undefined) return localStorage.getItem(key) || '';
      localStorage.setItem(key, value);
    } catch { /* Local preferences are optional. */ }
    return '';
  }

  function show(id, text, failed = false) {
    const node = byId(id);
    node.textContent = text || '';
    node.hidden = !text;
    node.classList.toggle('error', failed);
  }

  async function perform(control, action, feedback = 'project-feedback') {
    control.disabled = true;
    show(feedback, '');
    try {
      await action();
    } catch (failure) {
      show(feedback, failure.message, true);
    } finally {
      control.disabled = false;
      syncControls();
    }
  }

  function paintProject() {
    const project = activeProject();
    byId('project-actions').hidden = !project;
    byId('project-load-draft').disabled = !project?.draft;
  }

  function paintPreset() {
    const current = preset();
    byId('preset-load').disabled = !current;
    byId('preset-remove').disabled = !current;
    byId('preset-save').textContent = t(current ? 'ws.preset.update' : 'ws.preset.save');
  }

  function syncControls() {
    paintProject();
    paintPreset();
  }

  async function refresh({ loadScope = false, notify = true } = {}) {
    const currentRevision = ++revision;
    const updated = await request('/studio/workspace');
    if (currentRevision !== revision) return;
    data = updated;
    const requested = loadScope ? localValue('frequenza-project-v1') : scope.value;
    fillPickers(requested);
    syncControls();
    paintSelection(hooks.selection(), true);
    if (notify) hooks.changed();
  }

  function fillPickers(requested = scope.value) {
    refill(scope, t('ws.all'), data.projects, requested);
    refill(byId('preset-picker'), t('ws.choose-preset'), data.presets);
    refill(byId('track-project'), t('ws.no-project'), data.projects);
  }

  function editProject(project = null) {
    editingProject = project?.id || null;
    byId('project-dialog-title').textContent = t(project ? 'ws.project.details' : 'ws.project.new');
    byId('project-name').value = project?.name || '';
    byId('project-artist').value = project?.artist || '';
    byId('project-album').value = project?.album || '';
    byId('project-cover-file').value = '';
    byId('project-cover-remove').checked = false;
    byId('project-cover-preview').hidden = !project?.has_cover;
    if (project?.has_cover) {
      byId('project-cover-image').src = '/studio/projects/' + project.id + '/cover?v=' + Date.now();
    } else byId('project-cover-image').removeAttribute('src');
    show('project-dialog-feedback', data.can_tag ? '' : t('ws.ffmpeg'));
    projectDialog.showModal();
  }

  async function writeCover(id, file, remove) {
    if (!file && !remove) return;
    const path = '/studio/projects/' + id + '/cover';
    if (!file) {
      await request(path, { remove: true });
      return;
    }
    const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': file.type, ...languageHeader() }, body: file });
    if (!response.ok) {
      const failure = await response.json().catch(() => ({}));
      throw new Error(failure.error || t('ws.cover.save'));
    }
  }

  function projectSave(event) {
    event.preventDefault();
    void perform(byId('project-submit'), async () => {
      const file = byId('project-cover-file').files[0];
      if (file && (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 5 * 1024 * 1024)) {
        throw new Error(t('ws.cover.type'));
      }
      const isNew = !editingProject;
      const path = '/studio/projects' + (editingProject ? '/' + editingProject : '');
      const result = await request(path, {
        name: byId('project-name').value.trim(), artist: byId('project-artist').value.trim(),
        album: byId('project-album').value.trim()
      });
      editingProject = result.id;
      if (isNew) await request('/studio/projects/' + result.id + '/draft', hooks.draft());
      await writeCover(result.id, file, byId('project-cover-remove').checked);
      await refresh({ notify: false });
      scope.value = result.id;
      switchProject();
      projectDialog.close();
      show('project-feedback', t('ws.project.saved'));
    }, 'project-dialog-feedback');
  }

  function switchProject() {
    localValue('frequenza-project-v1', scope.value);
    paintProject();
    hooks.changed(true);
  }

  function saveProjectDraft() {
    const project = activeProject();
    if (!project) return;
    void perform(byId('project-save-draft'), async () => {
      await request('/studio/projects/' + project.id + '/draft', hooks.draft());
      await refresh({ notify: false });
      show('project-feedback', t('ws.draft.saved'));
    });
  }

  function savePreset(event) {
    event.preventDefault();
    void perform(byId('preset-save'), async () => {
      const current = preset();
      const path = '/studio/presets' + (current ? '/' + current.id : '');
      const result = await request(path, { name: byId('preset-name').value.trim(), settings: hooks.draft() });
      await refresh({ notify: false });
      byId('preset-picker').value = result.id;
      announce(t('ws.preset.saved'));
    });
  }

  function refreshMarks(id) {
    void request('/studio/bookmarks/' + id).then(result => {
      if (inspectedId !== id) return;
      marks = result.bookmarks;
      paintMarks();
    }).catch(error => {
      if (inspectedId === id) announce(error.message, true);
    });
  }

  function paintMarks() {
    const list = byId('bookmark-list');
    const fragment = document.createDocumentFragment();
    for (const mark of marks) {
      const line = document.createElement('li');
      const label = document.createElement('span');
      label.className = 'bookmark-label';
      label.textContent = clock(mark.seconds) + (mark.label ? ' · ' + mark.label : '');
      const play = button(t('ws.mark.go'), () => hooks.seek(mark.seconds));
      const cut = button(t('ws.mark.cut'), () => hooks.cut(mark.seconds));
      cut.disabled = !hooks.canCut(mark.seconds);
      const remove = button(t('ws.mark.remove'), event => {
        const id = inspectedId;
        if (!id) return;
        void perform(event.currentTarget, async () => {
          const result = await request('/studio/bookmarks/' + id + '/remove', { id: mark.id });
          if (inspectedId === id) {
            marks = result.bookmarks;
            paintMarks();
          }
        });
      }, 'quiet');
      remove.setAttribute('aria-label', t('ws.mark.remove.aria', label.textContent));
      line.append(label, play, cut, remove);
      fragment.append(line);
    }
    list.replaceChildren(fragment);
  }

  function paintSelection(selection, force = false) {
    const id = selection?.id || null;
    const changed = id !== inspectedId;
    if (changed) {
      inspectedId = id;
      marks = [];
      byId('bookmark-label').value = '';
      paintMarks();
      if (id) refreshMarks(id);
    }
    if (!selection) return;
    const projectId = data.tracks[id];
    if (changed || force) byId('track-project').value = projectId || '';
    const owner = data.projects.find(project => project.id === projectId);
    const selected = owner?.preferred === id;
    const seconds = Math.max(Number(selection.item.seconds) || 0, selection.frames / 48000 || 0);
    const playable = seconds > 0 && exportable.has(selection.status);
    const pick = byId('track-pick');
    pick.hidden = !owner || !playable;
    pick.textContent = t(selected ? 'ws.pick.remove' : 'ws.pick.choose');
    pick.setAttribute('aria-pressed', String(selected));
    byId('bookmark-fold').hidden = !playable;
    byId('compare-track-actions').hidden = !playable;
    for (const slot of ['A', 'B']) {
      byId('compare-use-' + slot.toLowerCase()).setAttribute('aria-pressed', String(pair[slot]?.id === id));
    }
  }

  function paintTray() {
    byId('compare-tray').hidden = !pair.A && !pair.B;
    for (const slot of ['A', 'B']) {
      byId('compare-' + slot.toLowerCase() + '-label').textContent = slot + ' · ' + (pair[slot]?.title || t('ws.tray.choose'));
    }
    byId('compare-open').disabled = !pair.A || !pair.B;
    paintSelection(hooks.selection());
  }

  function chooseSlot(slot) {
    const selection = hooks.selection();
    if (!selection) return;
    const other = slot === 'A' ? 'B' : 'A';
    if (pair[other]?.id === selection.id) pair[other] = null;
    pair[slot] = {
      id: selection.id, title: selection.item.title || t('untitled'),
      seconds: Math.max(Number(selection.item.seconds) || 0, selection.frames / 48000 || 0)
    };
    paintTray();
  }

  function compareLength(slot) {
    const length = compareAudio[slot].duration;
    return Number.isFinite(length) && length > 0 ? length : (pair[slot]?.seconds || 0);
  }

  function cue(seconds) {
    const player = compareAudio[activeSlot];
    const end = compareLength(activeSlot);
    comparePosition = Math.max(0, Math.min(Number(seconds) || 0, end || Infinity));
    if (player.readyState >= 1) player.currentTime = comparePosition;
    drawCompare();
  }

  function drawCompare() {
    const current = compareAudio[activeSlot];
    const length = compareLength(activeSlot);
    byId('compare-play').textContent = t(current.paused ? 'ws.play' : 'ws.pause');
    byId('compare-position').textContent = clock(comparePosition);
    byId('compare-duration').textContent = clock(length);
    const slider = byId('compare-seek');
    slider.max = Math.max(1, length);
    slider.value = Math.min(comparePosition, length);
    for (const slot of ['A', 'B']) {
      byId('compare-' + slot.toLowerCase()).setAttribute('aria-pressed', String(activeSlot === slot));
    }
  }

  async function playCompare() {
    const player = compareAudio[activeSlot];
    const token = ++compareRequest;
    show('compare-feedback', '');
    try {
      await player.play();
      if (token !== compareRequest && player !== compareAudio[activeSlot]) player.pause();
    } catch (failure) {
      if (token === compareRequest && compareDialog.open) show('compare-feedback', t('ws.compare.error', failure.message), true);
    } finally {
      drawCompare();
    }
  }

  function switchCompare(slot) {
    if (slot === activeSlot) return;
    const player = compareAudio[activeSlot];
    const playing = !player.paused;
    const position = player.readyState >= 1 ? player.currentTime : comparePosition;
    compareRequest++;
    player.pause();
    activeSlot = slot;
    cue(position);
    if (playing) void playCompare();
  }

  function openCompare() {
    if (!pair.A || !pair.B) return;
    hooks.pause();
    activeSlot = 'A';
    comparePosition = 0;
    for (const slot of ['A', 'B']) {
      byId('compare-' + slot.toLowerCase()).textContent = slot + ' · ' + pair[slot].title;
      compareAudio[slot].src = route(pair[slot].id, 'flac');
      compareAudio[slot].volume = hooks.volume();
    }
    show('compare-feedback', '');
    drawCompare();
    compareDialog.showModal();
  }

  scope.addEventListener('change', switchProject);
  byId('project-new').addEventListener('click', () => editProject());
  byId('project-edit').addEventListener('click', () => editProject(activeProject()));
  byId('project-close').addEventListener('click', () => projectDialog.close());
  byId('project-form').addEventListener('submit', projectSave);
  byId('project-save-draft').addEventListener('click', saveProjectDraft);
  byId('project-load-draft').addEventListener('click', () => {
    const draft = activeProject()?.draft;
    if (draft) hooks.fillDraft(draft);
  });

  byId('preset-picker').addEventListener('change', () => {
    byId('preset-name').value = preset()?.name || '';
    paintPreset();
  });
  byId('preset-form').addEventListener('submit', savePreset);
  byId('preset-load').addEventListener('click', () => {
    const current = preset();
    if (current) hooks.fillDraft(current.settings);
  });
  byId('preset-remove').addEventListener('click', event => {
    const current = preset();
    if (!current) return;
    void perform(event.currentTarget, async () => {
      await request('/studio/presets/' + current.id + '/remove', {});
      await refresh({ notify: false });
      byId('preset-name').value = '';
      announce(t('ws.preset.removed'));
    });
  });

  byId('track-assign').addEventListener('click', event => {
    const selection = hooks.selection();
    if (!selection) return;
    void perform(event.currentTarget, async () => {
      await request('/studio/track-project/' + selection.id, { project_id: byId('track-project').value || null });
      await refresh();
      show('project-feedback', t('ws.assign.updated'));
    });
  });
  byId('track-pick').addEventListener('click', event => {
    const selection = hooks.selection();
    const owner = data.projects.find(project => project.id === data.tracks[selection?.id]);
    if (!owner || !selection) return;
    const id = owner.preferred === selection.id ? null : selection.id;
    void perform(event.currentTarget, async () => {
      await request('/studio/projects/' + owner.id + '/preferred', { session_id: id });
      await refresh();
      show('project-feedback', t(id ? 'ws.pick.done' : 'ws.pick.cleared'));
    });
  });
  byId('bookmark-form').addEventListener('submit', event => {
    event.preventDefault();
    const selection = hooks.selection();
    if (!selection) return;
    const seconds = Math.round(hooks.position() * 100) / 100;
    void perform(byId('bookmark-add'), async () => {
      const result = await request('/studio/bookmarks/' + selection.id, { seconds, label: byId('bookmark-label').value });
      if (inspectedId === selection.id) {
        marks = result.bookmarks;
        byId('bookmark-label').value = '';
        paintMarks();
      }
    });
  });

  byId('compare-use-a').addEventListener('click', () => chooseSlot('A'));
  byId('compare-use-b').addEventListener('click', () => chooseSlot('B'));
  byId('compare-open').addEventListener('click', openCompare);
  byId('compare-clear').addEventListener('click', () => { pair.A = pair.B = null; paintTray(); });
  byId('compare-a').addEventListener('click', () => switchCompare('A'));
  byId('compare-b').addEventListener('click', () => switchCompare('B'));
  byId('compare-close').addEventListener('click', () => compareDialog.close());
  byId('compare-play').addEventListener('click', () => {
    const player = compareAudio[activeSlot];
    if (player.paused) void playCompare();
    else { compareRequest++; player.pause(); }
  });
  byId('compare-seek').addEventListener('input', event => cue(event.currentTarget.value));
  compareDialog.addEventListener('close', () => {
    compareRequest++;
    for (const player of Object.values(compareAudio)) {
      player.pause();
      player.removeAttribute('src');
      player.load();
    }
  });
  for (const slot of ['A', 'B']) {
    const player = compareAudio[slot];
    player.addEventListener('loadedmetadata', () => { if (slot === activeSlot && compareDialog.open) cue(comparePosition); });
    player.addEventListener('timeupdate', () => {
      if (slot === activeSlot && compareDialog.open) {
        comparePosition = player.currentTime;
        drawCompare();
      }
    });
    for (const event of ['play', 'pause', 'ended']) player.addEventListener(event, drawCompare);
  }

  return {
    activeId: () => scope.value || null,
    matches: (item, projectId) => !projectId || data.tracks[item.id] === projectId,
    preferred: () => activeProject()?.preferred || null,
    // which song each version comes from ({ version: origin }); empty with a server that does not know yet
    versions: () => data.versions || {},
    // the cover of the project a song belongs to, if it has one
    cover: id => {
      const project = data.projects.find(candidate => candidate.id === data.tracks[id]);
      return project?.has_cover ? '/studio/projects/' + project.id + '/cover' : null;
    },
    paintSelection,
    position: seconds => { byId('bookmark-add').textContent = t('ws.mark.add', clock(seconds)); },
    // After a change of language: everything this module writes on the page, written again.
    relabel: () => {
      fillPickers();
      syncControls();
      paintMarks();
      paintTray();
      paintSelection(hooks.selection(), true);
      if (compareDialog.open) drawCompare();
    },
    refresh,
    init: () => refresh({ loadScope: true }).catch(error => show('project-feedback', error.message, true))
  };
}
