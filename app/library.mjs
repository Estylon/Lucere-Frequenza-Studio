import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fail } from './messages.mjs';

export const sessionIdPattern = /^[a-f0-9]{32}$/i;
const localIdPattern = /^[a-f0-9-]{36}$/i;
const fields = new Map([
  ['song-title', 170], ['caption', 1500], ['lyrics', 16000], ['duration', 12],
  ['custom-duration', 6], ['batch', 1], ['bpm', 4], ['keyscale', 40], ['seed', 11],
  ['timesignature', 2], ['abc', null], ['score', 24000], ['streaming', null], ['mode', 12]
]);

const error = fail;

function cleanText(value, max) {
  if (typeof value !== 'string') throw error('text.invalid');
  const cleaned = value.trim();
  if (cleaned.length > max) throw error('text.long', 400, max);
  return cleaned;
}

function readDraft(draft, preset = false) {
  if (!draft || Array.isArray(draft) || typeof draft !== 'object') throw error('draft.invalid');
  const result = {};
  for (const [field, limit] of fields) {
    if (!Object.hasOwn(draft, field)) continue;
    if (preset && ['song-title', 'lyrics', 'batch', 'seed', 'score', 'mode'].includes(field)) continue;
    const value = draft[field];
    if (limit === null) {
      if (typeof value !== 'boolean') throw error('option.invalid');
      result[field] = value;
    } else result[field] = cleanText(value, limit);
  }
  return JSON.stringify(result);
}

function requireSession(id) {
  if (typeof id !== 'string' || !sessionIdPattern.test(id)) throw error('song.invalid');
}

function requireLocalId(id) {
  if (typeof id !== 'string' || !localIdPattern.test(id)) throw error('id.invalid');
}

export class StudioLibrary {
  constructor(directory) {
    this.directory = directory;
    mkdirSync(directory, { recursive: true });
    this.db = new DatabaseSync(join(directory, 'studio.sqlite'));
    this.db.exec(
      'PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;' +
      "CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, name TEXT NOT NULL, draft TEXT, preferred TEXT, artist TEXT NOT NULL DEFAULT '', album TEXT NOT NULL DEFAULT '', cover BLOB, cover_type TEXT);" +
      'CREATE TABLE IF NOT EXISTS project_tracks (session_id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id));' +
      'CREATE INDEX IF NOT EXISTS project_tracks_parent ON project_tracks(project_id);' +
      'CREATE TABLE IF NOT EXISTS presets (id TEXT PRIMARY KEY, name TEXT NOT NULL, settings TEXT NOT NULL);' +
      'CREATE TABLE IF NOT EXISTS bookmarks (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, seconds REAL NOT NULL, label TEXT NOT NULL);' +
      'CREATE INDEX IF NOT EXISTS bookmarks_session ON bookmarks(session_id, seconds);' +
      // which song a version comes from: a retake, or a song generated together with others
      'CREATE TABLE IF NOT EXISTS versions (session_id TEXT PRIMARY KEY, parent_id TEXT NOT NULL);'
    );
  }

  requireProject(id) {
    requireLocalId(id);
    if (!this.db.prepare('SELECT 1 FROM projects WHERE id=?').get(id)) throw error('project.missing', 404);
  }

  workspace() {
    const rows = this.db.prepare('SELECT id,name,draft,preferred,artist,album,cover IS NOT NULL AS has_cover FROM projects ORDER BY name,id').all();
    const tracks = this.db.prepare('SELECT session_id,project_id FROM project_tracks ORDER BY rowid').all();
    const presets = this.db.prepare('SELECT id,name,settings FROM presets ORDER BY name,id').all();
    const versions = this.db.prepare('SELECT session_id,parent_id FROM versions').all();
    return {
      versions: Object.fromEntries(versions.map(row => [row.session_id, row.parent_id])),
      projects: rows.map(row => ({ ...row, draft: row.draft ? JSON.parse(row.draft) : null, has_cover: Boolean(row.has_cover) })),
      tracks: Object.fromEntries(tracks.map(row => [row.session_id, row.project_id])),
      presets: presets.map(row => ({ ...row, settings: JSON.parse(row.settings) }))
    };
  }

  saveProject(body, id) {
    const name = cleanText(body.name, 100);
    const artist = cleanText(body.artist ?? '', 100);
    const album = cleanText(body.album ?? '', 100);
    if (!name) throw error('project.name');
    if (id) {
      this.requireProject(id);
      this.db.prepare('UPDATE projects SET name=?,artist=?,album=? WHERE id=?').run(name, artist, album, id);
    } else {
      id = randomUUID();
      this.db.prepare('INSERT INTO projects(id,name,artist,album) VALUES (?,?,?,?)').run(id, name, artist, album);
    }
    return { id };
  }

  saveDraft(id, body) {
    this.requireProject(id);
    this.db.prepare('UPDATE projects SET draft=? WHERE id=?').run(readDraft(body), id);
  }

  setCover(id, data, type) {
    this.requireProject(id);
    if (data) {
      const png = data.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'));
      const jpg = data.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'));
      if (!(png && type === 'image/png') && !(jpg && type === 'image/jpeg')) throw error('cover.type');
    }
    this.db.prepare('UPDATE projects SET cover=?,cover_type=? WHERE id=?').run(data, type, id);
  }

  cover(id) {
    this.requireProject(id);
    const row = this.db.prepare('SELECT cover,cover_type FROM projects WHERE id=?').get(id);
    if (!row.cover) throw error('cover.missing', 404);
    return row;
  }

  transaction(work) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      work();
      this.db.exec('COMMIT');
    } catch (failure) {
      this.db.exec('ROLLBACK');
      throw failure;
    }
  }

  assignTracks(ids, projectId) {
    for (const id of ids) requireSession(id);
    if (projectId !== null) this.requireProject(projectId);
    this.transaction(() => {
      const clearPick = this.db.prepare('UPDATE projects SET preferred=NULL WHERE preferred=? AND id IS NOT ?');
      const attach = this.db.prepare('INSERT INTO project_tracks(session_id,project_id) VALUES (?,?) ON CONFLICT(session_id) DO UPDATE SET project_id=excluded.project_id');
      const detach = this.db.prepare('DELETE FROM project_tracks WHERE session_id=?');
      for (const id of ids) {
        clearPick.run(id, projectId);
        if (projectId) attach.run(id, projectId);
        else detach.run(id);
      }
    });
  }

  setPreferred(projectId, id) {
    this.requireProject(projectId);
    if (id !== null) requireSession(id);
    this.transaction(() => {
      if (id !== null && !this.db.prepare('SELECT 1 FROM project_tracks WHERE session_id=? AND project_id=?').get(id, projectId)) {
        throw error('project.assign-first');
      }
      this.db.prepare('UPDATE projects SET preferred=? WHERE id=?').run(id, projectId);
    });
  }

  // Marks the songs `ids` as versions of `parent`. A song that already has an origin keeps it.
  linkVersions(ids, parent) {
    requireSession(parent);
    const add = this.db.prepare('INSERT OR IGNORE INTO versions(session_id,parent_id) VALUES (?,?)');
    for (const id of ids) {
      requireSession(id);
      if (id !== parent) add.run(id, parent);
    }
  }

  projectOf(session) {
    return this.db.prepare('SELECT project_id FROM project_tracks WHERE session_id=?').get(session)?.project_id || null;
  }

  exportTags(session) {
    return this.db.prepare('SELECT artist,album,cover,cover_type FROM projects JOIN project_tracks ON projects.id=project_tracks.project_id WHERE session_id=?').get(session);
  }

  savePreset(body, id) {
    const name = cleanText(body.name, 100);
    if (!name) throw error('preset.name');
    const settings = readDraft(body.settings, true);
    if (id) {
      requireLocalId(id);
      const change = this.db.prepare('UPDATE presets SET name=?,settings=? WHERE id=?').run(name, settings, id);
      if (!change.changes) throw error('preset.missing', 404);
    } else {
      id = randomUUID();
      this.db.prepare('INSERT INTO presets(id,name,settings) VALUES (?,?,?)').run(id, name, settings);
    }
    return { id };
  }

  removePreset(id) {
    requireLocalId(id);
    this.db.prepare('DELETE FROM presets WHERE id=?').run(id);
  }

  bookmarks(session) {
    requireSession(session);
    return this.db.prepare('SELECT id,seconds,label FROM bookmarks WHERE session_id=? ORDER BY seconds,id').all(session);
  }

  addBookmark(session, body) {
    requireSession(session);
    if (typeof body.seconds !== 'number' || !Number.isFinite(body.seconds) || body.seconds < 0 || body.seconds > 3600) {
      throw error('bookmark.position');
    }
    const label = cleanText(body.label ?? '', 100);
    this.db.prepare('INSERT INTO bookmarks(id,session_id,seconds,label) VALUES (?,?,?,?)').run(randomUUID(), session, body.seconds, label);
  }

  removeBookmark(session, id) {
    requireSession(session);
    requireLocalId(id);
    this.db.prepare('DELETE FROM bookmarks WHERE session_id=? AND id=?').run(session, id);
  }
}
