export async function workspaceRoute({ req, res, path, library, canTag, readJson, readBytes, reply }) {
  const match = /^\/studio\/(workspace|projects|presets|bookmarks|track-project)(?:\/([a-f0-9-]+))?(?:\/(cover|draft|preferred|remove))?$/i.exec(path);
  if (!match) return false;
  const [, resource, id, action] = match;
  const method = req.method;
  if (method === 'GET') {
    if (resource === 'workspace' && !id && !action) reply(res, 200, { ...library.workspace(), can_tag: canTag });
    else if (resource === 'bookmarks' && id && !action) reply(res, 200, { bookmarks: library.bookmarks(id) });
    else if (resource === 'projects' && id && action === 'cover') {
      const row = library.cover(id);
      res.writeHead(200, {
        'Content-Type': row.cover_type, 'Content-Length': row.cover.byteLength,
        'Cache-Control': 'no-store'
      });
      res.end(Buffer.from(row.cover));
    } else return false;
    return true;
  }

  if (method !== 'POST' || resource === 'workspace') return false;
  if (resource === 'projects' && id && action === 'cover' && req.headers['content-type'] !== 'application/json') {
    const input = await readBytes(req, 5 * 1024 * 1024);
    library.setCover(id, input, req.headers['content-type']);
    reply(res, 200, { ok: true });
    return true;
  }

  const body = await readJson(req);
  if (resource === 'projects' && !action) reply(res, 200, library.saveProject(body, id));
  else if (resource === 'projects' && id && action === 'draft') {
    library.saveDraft(id, body);
    reply(res, 200, { ok: true });
  } else if (resource === 'projects' && id && action === 'preferred') {
    library.setPreferred(id, body.session_id ?? null);
    reply(res, 200, { ok: true });
  } else if (resource === 'projects' && id && action === 'cover' && body.remove === true) {
    library.setCover(id, null, null);
    reply(res, 200, { ok: true });
  } else if (resource === 'track-project' && id && !action) {
    library.assignTracks([id], body.project_id ?? null);
    reply(res, 200, { ok: true });
  } else if (resource === 'presets' && !action) reply(res, 200, library.savePreset(body, id));
  else if (resource === 'presets' && id && action === 'remove') {
    library.removePreset(id);
    reply(res, 200, { ok: true });
  } else if (resource === 'bookmarks' && id && (!action || action === 'remove')) {
    if (action) library.removeBookmark(id, body.id);
    else library.addBookmark(id, body);
    reply(res, 200, { bookmarks: library.bookmarks(id) });
  } else return false;
  return true;
}
