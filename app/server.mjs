// Lucere Frequenza Studio: a local web studio in front of the official ACE Music V1 Flash engine.
// Serves the interface, keeps projects/presets/bookmarks, and forwards song requests to the engine's HTTP API.
import { adapters, adapterOptions, withTrigger } from './adapters.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { appDir, startEngine, stopEngine } from './engine.mjs';
import { refuseRuntime } from './lora-runtime.mjs';
import { join, resolve } from 'node:path';
import { StudioLibrary, sessionIdPattern } from './library.mjs';
import { workspaceRoute } from './workspace-routes.mjs';
import { canTag, convertAudio, convertFormats, exportTagged, sendConverted, waveform } from './media.mjs';
import { createWriteStream } from 'node:fs';
import * as mastering from './mastering.mjs';
import * as stems from './stems.mjs';
import * as writer from './writer.mjs';
import * as covers from './cover.mjs';
import { fail, localize, note, requestLanguage } from './messages.mjs';

const { values } = parseArgs({
  options: {
    port: { type: 'string', default: '0' },
    models: { type: 'string' },
    out: { type: 'string' },
    'ace-url': { type: 'string' },
    'studio-data': { type: 'string' },
    staged: { type: 'boolean' }
  }
});
const port = Number(values.port);
if (!/^\d+$/.test(values.port) || port > 65535) throw fail('port.invalid');

const library = new StudioLibrary(resolve(values['studio-data'] || join(appDir, 'data')));

const staticFiles = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/studio.css', ['studio.css', 'text/css; charset=utf-8']],
  ['/studio.js', ['studio.js', 'text/javascript; charset=utf-8']],
  ['/workspace.js', ['workspace.js', 'text/javascript; charset=utf-8']],
  ['/i18n.js', ['i18n.js', 'text/javascript; charset=utf-8']],
  ['/master.js', ['master.js', 'text/javascript; charset=utf-8']],
  ['/wave.js', ['wave.js', 'text/javascript; charset=utf-8']],
  ['/stems.js', ['stems.js', 'text/javascript; charset=utf-8']],
  ['/writer.js', ['writer.js', 'text/javascript; charset=utf-8']],
  ['/score.js', ['score.js', 'text/javascript; charset=utf-8']],
  ['/pianoroll.js', ['pianoroll.js', 'text/javascript; charset=utf-8']],
  ['/cover.js', ['cover.js', 'text/javascript; charset=utf-8']],
  ['/songpdf.js', ['songpdf.js', 'text/javascript; charset=utf-8']],
  ['/sheet.js', ['sheet.js', 'text/javascript; charset=utf-8']],
  ['/mark.png', ['mark.png', 'image/png']]
]);

let engine = { managed: !values['ace-url'], detail: note('engine.preparing') };
const waves = new Map();   // the last waveforms drawn, by song and version
let engineStart;

// LoRAs are loaded by the engine while it runs (lora-runtime.mjs). If a model does not load that way, the
// engine is started once more the plain way and LoRAs are merged into a copy of the model, as before.
let runtimeLora = true, runtimeFailed = false;
function withoutRuntime() {
  if (!runtimeLora) return;
  runtimeLora = false;
  runtimeFailed = true;
  console.error('A model did not load with run-time LoRA loading: starting the engine again without it.');
  restartEngine().catch(error => console.error(error.message));
}
function launchEngine() {
  const start = options => startEngine({ ...options, onLoraFailure: withoutRuntime });
  engineStart = adapterOptions(values, runtimeLora).then(start).then(state => { engine = state; }, error => {
    engine = { managed: engine.managed, detail: error.key ? error : error.message };
    console.error(error.message);
  });
}

// Stop the managed engine and start it again with the LoRAs chosen in the LoRA window (for what it reads only at its start).
async function restartEngine() {
  await engineStart;
  if (!engine.managed || values.models || process.env.ACEMUSIC_MODELS) throw fail('engine.unmanaged', 409);
  const child = engine.process;
  await stopEngine(engine);
  if (child && child.exitCode === null && child.signalCode === null) {
    await Promise.race([new Promise(done => child.once('close', done)), delay(10000)]);
  }
  engine = { managed: true, restarting: true, detail: note('engine.restarting') };
  launchEngine();
}

// Free VRAM: stop the engine the studio started and leave it off, so that other programs can use the graphics
// card. Reload model starts it again with the LoRA choices as they are then. One change at a time.
let engineChange = Promise.resolve();
const engineAlive = () => {
  const child = engine.process;
  return Boolean(child?.pid) && child.exitCode === null && child.signalCode === null;
};
function changeEngine(task) {
  const result = engineChange.then(async () => {
    await engineStart;
    if (!engine.managed) throw fail('engine.external', 409);
    return task();
  });
  engineChange = result.catch(() => {});
  return result;
}
const unloadEngine = () => changeEngine(async () => {
  const child = engine.process;
  await stopEngine(engine);
  if (engineAlive()) await Promise.race([new Promise(done => child.once('close', done)), delay(10000)]);
  engine = { managed: true, unloaded: true, models: engine.models, detail: note('engine.unloaded') };
});
const reloadEngine = () => changeEngine(async () => {
  if (engineAlive()) return;
  engine = { managed: true, restarting: true, detail: note('engine.restarting') };
  launchEngine();
});

const sessionPath = /^\/api\/sessions\/[a-f0-9]{32}(?:\/(events|pcm|flac|mp3|wav|song|pause|resume|stop|retake|score))?$/i;
const sessionReads = new Set([undefined, 'events', 'pcm', 'flac', 'mp3', 'wav']);
const sessionWrites = new Set(['song', 'pause', 'resume', 'stop', 'retake', 'score']);

function allowedApi(method, path) {
  if (path === '/api/sessions') return method === 'POST' || method === 'GET';
  const match = sessionPath.exec(path);
  if (!match) return false;
  return method === 'GET' ? sessionReads.has(match[1]) : method === 'POST' && sessionWrites.has(match[1]);
}

function reply(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

async function readBytes(req, maxBytes) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length <= maxBytes) chunks.push(chunk);
  }
  if (length > maxBytes) throw fail('request.large', 413);
  return Buffer.concat(chunks);
}

async function readJson(req) {
  if (!(req.headers['content-type'] || '').startsWith('application/json')) throw fail('request.json-type', 415);
  const bytes = await readBytes(req, 128_000);
  try {
    const payload = JSON.parse(bytes.toString('utf8'));
    if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('object');
    return payload;
  } catch {
    throw fail('request.json');
  }
}

function generatedIds(result) {
  const batch = Array.isArray(result.batch) ? result.batch : [];
  return [...new Set([result.id, ...batch])].filter(id => typeof id === 'string' && sessionIdPattern.test(id));
}

async function applyGeneratedTitles(result, title, ids, lang) {
  const outcomes = await Promise.all(ids.map(async (id, index) => {
    const name = ids.length === 1 ? title : title + ' (' + (index + 1) + ')';
    try {
      const updated = await fetch(engine.url + '/api/sessions/' + id + '/song', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: name }),
        redirect: 'error',
        signal: AbortSignal.timeout(6000)
      });
      if (!updated.ok) {
        await updated.body?.cancel();
        return false;
      }
      const entry = await updated.json();
      if (id === result.id) result.song = { ...result.song, ...entry, title: entry.title || name };
      return true;
    } catch {
      return false;
    }
  }));
  if (!ids.length || outcomes.includes(false)) result.title_warning = localize(lang, note('title.warning'));
  return result;
}

function exportDisposition(title, format) {
  let name = [...title.toWellFormed()].slice(0, 100).join('')
    .replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, '_').trim().replace(/[. ]+$/g, '') || 'Frequenza';
  if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) name = '_' + name;
  const ascii = name.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^a-z0-9_.() -]/gi, '_');
  const filename = encodeURIComponent(name + '.' + format)
    .replace(/['()*]/g, char => '%' + char.charCodeAt(0).toString(16).toUpperCase());
  return 'attachment; filename="' + ascii + '.' + format + '"; filename*=UTF-8' + "''" + filename;
}

async function studioStatus(lang) {
  const detail = localize(lang, engine.detail);
  if (!engine.url) {
    const readiness = engine.restarting ? 'warming' : engine.unloaded ? 'unloaded' : 'offline';
    return { readiness, detail, managed: engine.managed, models: engine.models };
  }
  try {
    const signal = AbortSignal.timeout(1500);
    const [identity, info] = await Promise.all(['identity', 'info'].map(async name => {
      const response = await fetch(engine.url + '/api/' + name, { signal });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return response.json();
    }));
    if (identity.service !== 'acemusic') throw new Error('not acemusic');
    // The plain start worked where the one with the plugin did not: the plugin was the cause.
    if (runtimeFailed && info.readiness === 'ready') {
      runtimeFailed = false;
      await refuseRuntime();
    }
    return { connected: true, ...info, version: identity.version, detail, managed: engine.managed };
  } catch {
    const child = engine.process;
    const starting = child?.pid && child.exitCode === null && child.signalCode === null;
    return {
      readiness: starting ? 'warming' : 'offline',
      detail: detail || localize(lang, note(starting ? 'engine.starting' : 'engine.unreachable')),
      managed: engine.managed
    };
  }
}

function trustedHost(value) {
  return /^(?:127\.0\.0\.1|(?:[\w-]+\.)*localhost|\[::1\])(?::\d+)?$/i.test(value || '');
}

const server = createServer(async (req, res) => {
  const lang = requestLanguage(req);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self'; connect-src 'self'; media-src 'self' blob:; img-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'");
  if (!trustedHost(req.headers.host)) return reply(res, 403, { error: localize(lang, note('request.host')) });
  try {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (['GET', 'HEAD'].includes(req.method) && staticFiles.has(url.pathname)) {
      const [name, type] = staticFiles.get(url.pathname);
      const file = await readFile(join(appDir, 'public', name));
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store', 'Content-Length': file.length });
      return res.end(req.method === 'HEAD' ? undefined : file);
    }
    if (req.method === 'GET' && url.pathname === '/studio/status') return reply(res, 200, await studioStatus(lang));
    if (req.method === 'POST' && req.headers.origin) {
      const originHost = new URL(req.headers.origin).host;
      if (originHost !== req.headers.host) throw fail('request.origin', 403);
    }
    if (url.pathname === '/studio/adapters') {
      return await adapters({ req, res, url, reply, readBytes, readJson, restart: restartEngine, options: values, engineInfo: () => studioStatus('en') });
    }
    if (url.pathname === '/studio/engine') {
      // ?unload frees the graphics memory (the answer comes when the engine has stopped); ?reload starts it again.
      if (req.method !== 'POST' || req.headers['x-studio'] !== 'engine') throw fail('request.forbidden', 403);
      if (url.searchParams.has('unload')) await unloadEngine();
      else if (url.searchParams.has('reload')) {
        if (covers.holdsEngine()) throw fail('covers.holds-engine', 409);
        if (stems.holdsEngine()) throw fail('stems.holds-engine', 409);
        await reloadEngine();
      }
      else throw fail('request.path', 404);
      return reply(res, 200, await studioStatus(lang));
    }
    if (url.pathname === '/studio/convert') {
      // Convert audio: POST the file, then GET the result (?get=<id>&download=<name>); a plain GET lists the formats.
      const abort = new AbortController();
      res.once('close', () => abort.abort());
      const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(900_000)]);
      if (req.method === 'GET' && url.searchParams.has('get')) {
        const name = url.searchParams.get('download') || 'audio';
        return await sendConverted({ id: url.searchParams.get('get'), res, disposition: format => exportDisposition(name, format), signal });
      }
      if (req.method === 'GET') return reply(res, 200, { formats: convertFormats() });
      if (req.method !== 'POST' || req.headers['x-studio'] !== 'convert') throw fail('request.forbidden', 403);
      return reply(res, 200, await convertAudio({
        req, dir: library.directory, format: url.searchParams.get('format') || '', quality: url.searchParams.get('quality') || '', signal
      }));
    }
    const wave = /^\/studio\/waveform\/([a-f0-9]{32})$/.exec(url.pathname);
    if (wave && req.method === 'GET') {
      // Waveform of a song (or of its master, with ?master): { seconds, peaks, levels }. ?v=<anything> tells versions
      // of the same song apart; the last answers are kept in memory.
      const key = wave[1] + (url.searchParams.has('master') ? '|master|' : '|song|') + (url.searchParams.get('v') || '');
      if (!waves.has(key)) {
        const abort = new AbortController();
        res.once('close', () => abort.abort());
        let input;
        if (url.searchParams.has('master')) {
          if (!await mastering.masterFacts(library.directory, wave[1])) throw fail('master.missing', 404);
          input = join(library.directory, 'masters', wave[1] + '.flac');
        } else {
          if (!engine.url) return reply(res, 503, { error: localize(lang, engine.detail) || localize(lang, note('engine.offline')) });
          input = engine.url + '/api/sessions/' + wave[1] + '/flac';
        }
        waves.set(key, await waveform(input, 1000, AbortSignal.any([abort.signal, AbortSignal.timeout(120_000)])));
        if (waves.size > 60) waves.delete(waves.keys().next().value);
      }
      return reply(res, 200, waves.get(key));
    }
    const master = /^\/studio\/master(?:\/([a-f0-9]{32})(?:\/(audio|remove))?)?$/.exec(url.pathname);
    if (master) {
      // Mastering: GET lists the choices and the songs that have a master; /<song> describes it, makes it (POST) or
      // removes it (POST …/remove); /<song>/audio plays it or, with ?download=<name>&format=<mp3|flac|wav>, downloads it.
      const [, id, action] = master, dir = library.directory;
      const abort = new AbortController();
      res.once('close', () => abort.abort());
      const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(600_000)]);
      if (req.method === 'GET' && !id) {
        return reply(res, 200, {
          available: canTag, defaults: mastering.defaults, loudness: mastering.loudnessChoices, ceilings: mastering.ceilingChoices,
          presets: Object.entries(mastering.presets).map(([name, preset]) => ({ id: name, compression: preset.compression })),
          ids: await mastering.masterIds(dir)
        });
      }
      if (req.method === 'GET' && !action) return reply(res, 200, { master: await mastering.masterFacts(dir, id) });
      if (req.method === 'GET' && action === 'audio') {
        if (!url.searchParams.has('download')) return await mastering.sendMaster({ dir, id, req, res });
        const format = url.searchParams.get('format') || 'flac', title = url.searchParams.get('download') || 'Master';
        return await mastering.exportMaster({
          dir, id, format, title, tags: ['mp3', 'flac'].includes(format) ? library.exportTags(id) : null,
          disposition: exportDisposition(title, format), res, signal
        });
      }
      if (req.method !== 'POST' || req.headers['x-studio'] !== 'master' || action === 'audio') throw fail('request.forbidden', 403);
      if (action === 'remove') {
        await mastering.removeMaster(dir, id);
        return reply(res, 200, { master: null });
      }
      if (!canTag) throw fail('master.ffmpeg', 503);
      if (!engine.url) throw fail('master.engine', 503);
      const input = await readJson(req);
      return reply(res, 200, { master: await mastering.makeMaster({
        dir, id, input, signal,
        async fetchSource(file, signal) {
          const upstream = await fetch(engine.url + '/api/sessions/' + id + '/flac', { redirect: 'error', signal }).catch(() => null);
          if (!upstream) throw fail('master.engine', 503);
          if (!upstream.ok || !upstream.body) throw fail('master.no-audio', 409);
          await pipeline(Readable.fromWeb(upstream.body), createWriteStream(file, { flags: 'wx' }), { signal });
        }
      }) });
    }
    const stem = /^\/studio\/stems(?:\/(kit|cancel|[a-f0-9]{32})(?:\/(remove|[a-z_]{2,20}))?)?$/.exec(url.pathname);
    if (stem) {
      // Stems (tracks separated with Demucs or DeFormer, ?model=demucs|deformer): GET says which models are downloaded
      // and which songs have stems; POST …/kit?model= downloads a model; /<song> describes the stems and the job
      // running, makes them (POST, ?model=, answers at once) or removes them (POST …/remove); POST …/cancel stops the
      // separation; /<song>/<track> plays it or, with ?download=<name>&format=<mp3|flac|wav>, downloads it
      // ("instrumental" is the song without the vocal, download only).
      const [, id, action] = stem, dir = library.directory;
      const song = /^[a-f0-9]{32}$/.test(id || '') ? id : null;
      const model = url.searchParams.get('model') || 'demucs';
      if (!Object.hasOwn(stems.modelNames, model)) throw fail('stems.model');
      const python = Boolean(await stems.enginePython());
      const state = async () => {
        const kits = await stems.kitsStatus(), job = stems.jobStatus(song);
        for (const kit of Object.values(kits)) kit.error = localize(lang, kit.error);
        return { available: canTag && python, kit: kits.demucs, kits, ...job, error: localize(lang, job.error) };
      };
      if (req.method === 'GET' && !id) return reply(res, 200, { ...await state(), names: stems.stemOrder, models: stems.modelNames, ids: await stems.stemIds(dir) });
      if (req.method === 'GET' && song && !action) return reply(res, 200, { ...await state(), stems: await stems.stemFacts(dir, song) });
      if (req.method === 'GET' && song && action && action !== 'remove') {
        if (!url.searchParams.has('download')) return await stems.sendStem({ dir, id: song, name: action, req, res });
        const abort = new AbortController();
        res.once('close', () => abort.abort());
        const format = url.searchParams.get('format') || 'flac', title = url.searchParams.get('download') || 'Stem';
        return await stems.exportStem({
          dir, id: song, name: action, format, title, disposition: exportDisposition(title, format), res,
          signal: AbortSignal.any([abort.signal, AbortSignal.timeout(600_000)])
        });
      }
      if (req.method !== 'POST' || req.headers['x-studio'] !== 'stems' || (action && action !== 'remove') || (!song && action)) {
        throw fail('request.forbidden', 403);
      }
      if (id === 'kit') {
        if (!python && model === 'demucs') throw fail('stems.python', 503);
        stems.prepareKit(model === 'deformer' ? stems.deformerDir : stems.kitDir, model);
        return reply(res, 200, await state());
      }
      if (id === 'cancel') {
        stems.cancelStems();
        return reply(res, 200, await state());
      }
      if (action === 'remove') {
        await stems.removeStems(dir, song);
        return reply(res, 200, { ...await state(), stems: null });
      }
      if (!canTag) throw fail('stems.ffmpeg', 503);
      if (!engine.url) throw fail('stems.engine', 503);
      // Is there audio? Better to know now than once the work has started.
      const probe = await fetch(engine.url + '/api/sessions/' + song + '/flac', { redirect: 'error', signal: AbortSignal.timeout(60_000) }).catch(() => null);
      if (!probe) throw fail('stems.engine-silent', 503);
      await probe.body?.cancel().catch(() => {});
      if (!probe.ok) throw fail('stems.no-audio', 409);
      await stems.makeStems({
        dir, id: song, model, gpu: model === 'deformer' ? {
          memory: covers.graphicsMemory,
          training: async () => (await covers.coverKit(dir, true).catch(() => ({ training: [] }))).training,
          other: () => covers.coverJob().busy ? 'stems.cover-busy' : '',
          on: () => Boolean(engine.managed && (engineAlive() || engine.restarting)),
          async busy() {
            const status = await studioStatus('en');
            return Boolean(status.busy || status.running?.length || status.queued?.length);
          },
          off: unloadEngine, back: () => closing ? undefined : reloadEngine()
        } : undefined,
        async fetchSource(file, signal) {
          const upstream = await fetch(engine.url + '/api/sessions/' + song + '/flac', { redirect: 'error', signal }).catch(() => null);
          if (!upstream?.ok || !upstream.body) throw fail('stems.source', 503);
          await pipeline(Readable.fromWeb(upstream.body), createWriteStream(file, { flags: 'wx' }), { signal });
        }
      });
      return reply(res, 200, { ...await state(), stems: await stems.stemFacts(dir, song) });
    }
    const cover = /^\/studio\/cover(?:\/(cancel|folder|song|[a-f0-9]{32})(?:\/(listen|save|remove|audio|[a-f0-9]{32}))?)?$/.exec(url.pathname);
    if (cover) {
      // Cover: GET says whether the listening programs are there and lists the covers; POST of an audio file (?title=)
      // opens a new one, POST …/song/<song> opens it from a song of the library with the lyrics and score it has.
      // /<cover> describes it, …/listen has the song listened to (answers at once; {"steps":["lyrics","style","score"]}
      // says what to write), …/save keeps the corrections, …/remove deletes it, …/audio plays the original; POST …/cancel
      // stops the listening, POST …/folder {"folder"} names the folder of the listening models ('' finds it again).
      const [, id, action] = cover, dir = library.directory;
      const one = /^[a-f0-9]{32}$/.test(id || '') ? id : null;
      const state = async facts => ({
        available: canTag, kit: covers.spokenKit(lang, await covers.coverKit(dir)), ...covers.coverJob(one, lang),
        ...(facts ? { cover: covers.spokenCover(lang, facts) } : { covers: await covers.coverList(dir) })
      });
      if (req.method === 'GET' && !id) return reply(res, 200, await state());
      if (req.method === 'GET' && one && !action) return reply(res, 200, await state(await covers.coverFacts(dir, one)));
      if (req.method === 'GET' && one && action === 'audio') return await covers.sendOriginal({ dir, id: one, req, res });
      const song = id === 'song' && /^[a-f0-9]{32}$/.test(action || '') ? action : null;
      if (req.method !== 'POST' || req.headers['x-studio'] !== 'cover' || (id === 'song' && !song)
        || (one && !['listen', 'save', 'remove'].includes(action)) || (['cancel', 'folder'].includes(id) && action)) throw fail('request.forbidden', 403);
      if (id === 'cancel') {
        covers.cancelListening();
        return reply(res, 200, await state());
      }
      if (id === 'folder') {
        await covers.chooseFolder(dir, (await readJson(req)).folder);
        return reply(res, 200, await state());
      }
      if (one && action === 'save') return reply(res, 200, await state(await covers.saveCover(dir, one, await readJson(req))));
      if (one && action === 'remove') {
        await covers.removeCover(dir, one);
        return reply(res, 200, { ...covers.coverJob(undefined, lang), covers: await covers.coverList(dir) });
      }
      if (one) {
        if (stems.jobStatus().job?.model === 'deformer') throw fail('stems.deformer-busy', 409);
        await covers.listen({ dir, id: one, wanted: (await readJson(req)).steps, engine: {
          on: () => Boolean(engine.managed && (engineAlive() || engine.restarting)),
          async busy() {
            const status = await studioStatus('en');
            return Boolean(status.busy || status.running?.length || status.queued?.length);
          },
          off: unloadEngine, back: () => closing ? undefined : reloadEngine()
        } });
        return reply(res, 200, await state(await covers.coverFacts(dir, one)));
      }
      if (!canTag) throw fail('covers.ffmpeg', 503);
      const abort = new AbortController();
      res.once('close', () => abort.abort());
      const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(900_000)]);
      if (!song) {
        const made = await covers.makeCover({ dir, title: url.searchParams.get('title') || '', fetchSource: covers.uploaded(req), signal });
        return reply(res, 200, await state(made));
      }
      if (!engine.url) throw fail('covers.engine', 503);
      const input = await readJson(req);
      const made = await covers.makeCover({
        dir, signal, from: song, title: input.title, lyrics: input.lyrics || '', instrumental: input.instrumental === true, score: input.score || '',
        async fetchSource(file, signal) {
          const upstream = await fetch(engine.url + '/api/sessions/' + song + '/flac', { redirect: 'error', signal }).catch(() => null);
          if (!upstream) throw fail('covers.engine', 503);
          if (!upstream.ok || !upstream.body) throw fail('covers.song-no-audio', 409);
          await pipeline(Readable.fromWeb(upstream.body), createWriteStream(file, { flags: 'wx' }), { signal });
        }
      });
      return reply(res, 200, await state(made));
    }
    const words = /^\/studio\/writer(?:\/(settings|caption|lyrics|fix|song))?$/.exec(url.pathname);
    if (words) {
      // Writing help with the Ollama on this computer: GET says whether Ollama answers and which models it has;
      // POST …/settings saves the address, the model and where to run it; POST …/caption, /lyrics, /fix and /song
      // have the model write the description, the lyrics, a tidy-up of the lyrics or a whole song from an idea
      // (the answer comes as lines of JSON while the model writes).
      const dir = library.directory, task = words[1];
      if (req.method === 'GET' && !task) return reply(res, 200, await writer.status(dir));
      if (req.method !== 'POST' || !task || req.headers['x-studio'] !== 'writer') throw fail('request.forbidden', 403);
      const input = await readJson(req);
      if (task === 'settings') {
        await writer.saveSettings(dir, input);
        return reply(res, 200, await writer.status(dir));
      }
      const abort = new AbortController();
      res.once('close', () => abort.abort());
      return await writer.write({ dir, task, input, res, lang, signal: AbortSignal.any([abort.signal, AbortSignal.timeout(900_000)]) });
    }
    if (url.pathname.startsWith('/studio/') && await workspaceRoute({
      req, res, path: url.pathname, library, canTag, readJson, readBytes, reply
    })) return;
    if (!allowedApi(req.method, url.pathname)) throw fail('request.path', 404);
    if (!engine.url) return reply(res, 503, { error: localize(lang, engine.detail) || localize(lang, note('engine.offline')) });
    const payload = req.method === 'POST' ? await readJson(req) : undefined;
    let title = '';
    let projectId = null;
    // the song a new one comes from: a client may say it with version_of, a retake says it by itself
    let versionOf = null;
    if (url.pathname === '/api/sessions' && payload) {
      if (Object.hasOwn(payload, 'title')) {
        if (typeof payload.title !== 'string' || payload.title.trim().length > 170) throw fail('title.long');
        title = payload.title.trim();
        delete payload.title;
      }
      projectId = payload.project_id ?? null;
      if (projectId !== null) library.requireProject(projectId);
      delete payload.project_id;
      if (typeof payload.version_of === 'string' && sessionIdPattern.test(payload.version_of)) versionOf = payload.version_of;
      delete payload.version_of;
    }
    if (payload && typeof payload.caption === 'string') payload.caption = withTrigger(payload.caption);
    if (payload && url.pathname.endsWith('/retake')) {
      versionOf = url.pathname.split('/')[3];
      projectId = library.projectOf(versionOf);
    }
    const created = Boolean(payload) && (url.pathname === '/api/sessions' || Boolean(versionOf));
    const format = req.method === 'GET' ? /\/(flac|mp3|wav)$/i.exec(url.pathname)?.[1].toLowerCase() : undefined;
    const exportTitle = format ? url.searchParams.get('download') : null;
    if (exportTitle !== null) url.searchParams.delete('download');
    const sessionId = format ? url.pathname.split('/')[3] : null;
    const tags = exportTitle !== null && ['mp3', 'flac'].includes(format) ? library.exportTags(sessionId) : null;
    const tagged = tags && (tags.artist || tags.album || tags.cover);
    if (tagged && !canTag) throw fail('export.ffmpeg', 503);
    const body = payload ? JSON.stringify(payload) : undefined;
    const abort = new AbortController();
    res.once('close', () => abort.abort());
    const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(180_000)]);
    const headers = body ? { 'Content-Type': 'application/json' } : {};
    if (req.headers.range && !tagged) headers.Range = req.headers.range;
    const upstream = await fetch(engine.url + url.pathname + url.search, {
      method: req.method,
      body,
      headers,
      redirect: 'error',
      signal
    });
    if ((title || projectId || created) && upstream.ok) {
      const result = await upstream.json();
      const ids = generatedIds(result);
      try {
        // versions stay together in the library: a retake with its song, a batch with its first song
        if (versionOf) library.linkVersions(ids, versionOf);
        else if (ids.length > 1) library.linkVersions(ids.slice(1), ids[0]);
      } catch (failure) {
        console.error('Song versions:', failure.message);
      }
      if (projectId) {
        try {
          if (!ids.length) throw new Error('incomplete');
          library.assignTracks(ids, projectId);
        } catch {
          result.project_warning = localize(lang, note('project.warning'));
        }
      }
      if (title) await applyGeneratedTitles(result, title, ids, lang);
      return reply(res, upstream.status, result);
    }
    if (tagged && upstream.ok && upstream.body) {
      try {
        return await exportTagged({
          response: upstream, dir: library.directory, format, title: exportTitle,
          tags, disposition: exportDisposition(exportTitle, format), res, signal
        });
      } catch (failure) {
        if (res.destroyed || res.headersSent) return;
        console.error('Export with metadata:', failure.message);
        throw fail('export.failed', 502);
      }
    }
    for (const key of ['content-type', 'content-disposition', 'accept-ranges', 'content-range']) {
      if (upstream.headers.has(key)) res.setHeader(key, upstream.headers.get(key));
    }
    if (upstream.ok && exportTitle !== null) {
      res.setHeader('Content-Disposition', exportDisposition(exportTitle, format));
    }
    if (upstream.headers.has('content-length') && !upstream.headers.has('content-encoding')) {
      res.setHeader('Content-Length', upstream.headers.get('content-length'));
    }
    res.setHeader('Cache-Control', 'no-store');
    res.writeHead(upstream.status);
    if (upstream.body) await pipeline(Readable.fromWeb(upstream.body), res);
    else res.end();
  } catch (error) {
    if (res.destroyed || res.headersSent) return;
    reply(res, error.status || 502, { error: localize(lang, error.status ? error : note('engine.gateway')) });
  }
});

server.once('error', async error => {
  console.error(error.message);
  await stopEngine(engine);
  process.exitCode = 1;
});
server.listen(port, '127.0.0.1', () => {
  console.log('Lucere Frequenza Studio http://127.0.0.1:' + server.address().port);
  launchEngine();
});

let closing = false;
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    if (closing) return;
    closing = true;
    covers.cancelListening();
    stems.cancelStems();
    server.close();
    server.closeAllConnections();
    await engineStart;
    await stopEngine(engine);
  });
}
