// Cover: the same song, its words and its tune, played in another style.
//
// Flash is not given the original recording: it cannot listen. It is given what a musician would be given, the
// words and the score, and a description of the new style. This file gets those two things out of a recording
// (cover_listen.py, with the two models Lucere AFV1 Trainer already has on this computer) and keeps them, so that
// the page can show them, correct them and send them to the engine as an ordinary song with a score to follow.
//
// The listening needs the graphics card. When the music engine leaves too little memory, it is switched off for
// the time the listening takes and switched on again afterwards (the server lends the two functions).
//
// A cover lives in <studio data>/covers/<id>/: song.flac, cover.json (what the page shows and the person corrected)
// and, as they were heard, song.lyrics.txt and song.abc.
import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, open, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { appDir } from './engine.mjs';
import { fail, localize, note } from './messages.mjs';
import { parseScore, secondsPerUnit, totalLength } from './public/score.js';

const ffmpeg = process.env.FREQUENZA_FFMPEG || 'ffmpeg';
const windows = process.platform === 'win32';
const valid = id => typeof id === 'string' && /^[a-f0-9]{32}$/.test(id);
const script = join(appDir, 'cover_listen.py');
const uploadLimit = 2 * 1024 ** 3;
export const shortest = 20, longest = 600;      // seconds: the models need twenty, Flash writes ten minutes at most
const textLimits = { lyrics: 16000, score: 24000, caption: 1500, title: 160 };

const root = dir => join(dir, 'covers');
const folderOf = (dir, id) => {
  if (!valid(id)) throw fail('covers.invalid');
  return join(root(dir), id);
};

// ---- the trainer, where the two models are ----
// Its folder: the one named in LUCERE_TRAINER_DIR, the one whose LoRAs the studio already reads (chosen in the LoRA
// window), or one called like the trainer next to the studio's folder or a few levels above it.
const trainerName = /^lucere[ _-]?afv1[ _-]?trainer(-main)?$/i;
async function trainerDir() {
  const places = [process.env.LUCERE_TRAINER_DIR];
  try {
    const { folder } = JSON.parse(await readFile(join(appDir, 'data', 'adapters', 'folder.json'), 'utf8'));
    if (typeof folder === 'string' && folder) places.push(resolve(folder, '..', '..'));
  } catch { /* no LoRA folder chosen */ }
  for (let up = resolve(appDir, '..', '..'), level = 0; level < 3; up = dirname(up), level++) {
    const names = await readdir(up).catch(() => []);
    places.push(...names.filter(name => trainerName.test(name)).map(name => join(up, name)));
  }
  for (const place of places.filter(Boolean)) {
    if (await stat(join(place, 'backend', 'scores.py')).then(item => item.isFile(), () => false)) return place;
  }
  return null;
}
const trainerPython = dir => windows ? join(dir, '.venv', 'Scripts', 'python.exe') : join(dir, '.venv', 'bin', 'python');

// What can be listened to here: { trainer, lyrics, score, training, reason }; training: the trainings in progress.
// Asked again after a minute until all is there, and always with `now`.
let kit = null;
export async function coverKit(now = false) {
  if (!now && kit && (kit.ready || Date.now() - kit.time < 60_000)) return kit.facts;
  const dir = await trainerDir();
  const facts = { trainer: dir, lyrics: false, score: false, training: [], reason: '' };
  if (!dir) facts.reason = note('covers.no-trainer');
  else {
    try {
      const { stdout } = await promisify(execFile)(trainerPython(dir), [script, '--trainer', dir, '--check'], { windowsHide: true, timeout: 30_000 });
      const said = JSON.parse(stdout.trim().split('\n').pop());
      facts.lyrics = said.lyrics === true;
      facts.score = said.score === true;
      facts.training = Array.isArray(said.training) ? said.training : [];
      if (!facts.lyrics || !facts.score) facts.reason = note(facts.score ? 'covers.no-transcriber' : facts.lyrics ? 'covers.no-transcription' : 'covers.no-models');
    } catch (error) {
      console.error('Cover:', error.message);
      facts.reason = note('covers.trainer-silent');
    }
  }
  kit = { time: Date.now(), ready: facts.lyrics && facts.score, facts };
  return facts;
}

// Graphics memory, in GB: { free, total }, or null where nvidia-smi does not answer.
export async function graphicsMemory() {
  try {
    const { stdout } = await promisify(execFile)('nvidia-smi', ['--query-gpu=memory.free,memory.total', '--format=csv,noheader,nounits'], { windowsHide: true, timeout: 10_000 });
    const [free, total] = stdout.trim().split('\n')[0].split(',').map(value => Number(value) / 1024);
    return Number.isFinite(free) && Number.isFinite(total) ? { free, total } : null;
  } catch { return null; }
}
// What the two models need free, as the trainer measured it (captioner.py TIERS, scores.py NEEDED_GB).
export const memoryNeeded = (steps, total) => Math.max(0,
  steps.includes('lyrics') ? (total >= 11 ? 8.5 : total >= 7.5 ? 6.2 : 3.8) : 0, steps.includes('score') ? 6.5 : 0);

// ---- the texts ----
// The transcriber's file: "# Languages", the language, "# Lyrics", the words in sections. Only the words are for
// Flash. What a section's name says about the old arrangement ("[Chorus - distorted guitars]") would pull the new
// one back to it, so only the name stays. Answers { text, instrumental, trimmed: how many names were shortened }.
export function readLyrics(raw) {
  const lines = String(raw || '').replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n');
  const mark = lines.findIndex(line => /^#\s*lyrics\s*$/i.test(line.trim()));
  let trimmed = 0;
  const kept = lines.slice(mark + 1).map(line => {
    const tag = /^\[([^\[\]]+)\]$/.exec(line.trim());
    if (!tag) return line.trimEnd();
    const name = tag[1].split(/\s+[-–—]\s+|[:,|(]/)[0].trim();
    if (!name || name === tag[1].trim()) return line.trim();
    trimmed++;
    return '[' + name + ']';
  });
  const text = kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  const sung = text.split('\n').some(line => line.trim() && !/^\[[^\[\]]+\]$/.test(line.trim()));
  return { text: sung ? text : '', instrumental: Boolean(text) && !sung, trimmed };
}

// What the trainer can say about one song, as texts of the studio; anything else is shown as the trainer says it.
const translations = [
  [/^no words were heard/, 'covers.heard-no-words'],
  [/^longer than the transcriber can write/, 'covers.heard-too-long'],
  [/stuck.*asked again/, 'covers.heard-again'],
  [/stuck.*cut where/, 'covers.heard-cut'],
  [/^no chords were heard/, 'covers.heard-no-chords'],
  [/^the voice was not told apart/, 'covers.heard-no-voice'],
  [/^the score came out unusable/, 'covers.heard-unusable'],
  [/^Not enough free graphics memory/, 'covers.heard-no-memory'],
  [/out of memory/i, 'covers.heard-full']
];
export function explained(text) {
  const key = translations.find(([pattern]) => pattern.test(text))?.[1];
  return key ? note(key) : text;
}
// What a cover or the listening says, in the reader's language: a note, plain text, or a list of them.
const said = (lang, value) => Array.isArray(value) ? value.map(item => localize(lang, item)).join(' ') : localize(lang, value);
export const spokenCover = (lang, cover) => ({ ...cover, notes: (cover.notes || []).map(item => localize(lang, item)) });
export const spokenKit = (lang, kit) => ({ ...kit, reason: said(lang, kit.reason) });

// Why a score cannot be followed (the key of a message), or '' when it can.
export function scoreProblem(text) {
  if (!text.trim()) return 'covers.score-missing';
  const score = parseScore(text);
  if (!score.bars.length) return 'covers.score-no-bars';
  if (!score.notes.Vocal.length && !score.notes.Ins.length) return 'covers.score-no-notes';
  return '';
}

// How long the score lasts, in seconds: when the person changes its tempo, the cover gets longer or shorter with it.
function scoreSeconds(text) {
  const score = parseScore(text);
  return score.bars.length ? totalLength(score) * secondsPerUnit(score) : 0;
}

// ---- the covers ----
async function readCover(dir, id) {
  try { return JSON.parse(await readFile(join(folderOf(dir, id), 'cover.json'), 'utf8')); }
  catch (error) {
    if (error.status) throw error;
    throw fail('covers.gone', 404);
  }
}
// One write at a time: the page may save a correction while the listening is writing what it heard.
let writing = Promise.resolve();
function changeCover(dir, id, change) {
  const task = writing.then(async () => {
    const cover = { ...await readCover(dir, id) };
    change(cover);
    const file = join(folderOf(dir, id), 'cover.json'), fresh = file + '.new';
    await writeFile(fresh, JSON.stringify(cover, null, 1));
    await rename(fresh, file);
    return cover;
  });
  writing = task.catch(() => {});
  return task;
}

export async function coverList(dir) {
  const names = await readdir(root(dir)).catch(() => []);
  const covers = await Promise.all(names.filter(valid).map(id => readCover(dir, id).catch(() => null)));
  return covers.filter(Boolean).sort((a, b) => b.made - a.made)
    .map(({ id, title, seconds, made, lyrics, score }) => ({ id, title, seconds, made, words: Boolean(lyrics), score: Boolean(score) }));
}
export const coverFacts = readCover;

// The length of a FLAC file written by FFmpeg, from its header.
async function flacSeconds(file) {
  const handle = await open(file, 'r');
  try {
    const head = Buffer.alloc(42);
    await handle.read(head, 0, 42, 0);
    if (head.toString('latin1', 0, 4) !== 'fLaC') return 0;
    const rate = head.readUIntBE(18, 3) >> 4, samples = (head[21] & 15) * 2 ** 32 + head.readUInt32BE(22);
    return rate ? samples / rate : 0;
  } finally { await handle.close(); }
}

// A new cover. fetchSource(file, signal) writes the recording, in any format FFmpeg reads, to a file; lyrics and
// score are what is already known (a song of the library has both).
export async function makeCover({ dir, title, from = 'file', lyrics = '', instrumental = false, score = '', fetchSource, signal }) {
  const id = randomBytes(16).toString('hex'), folder = folderOf(dir, id);
  const source = join(folder, 'source'), song = join(folder, 'song.flac');
  await mkdir(folder, { recursive: true });
  try {
    await fetchSource(source, signal);
    await promisify(execFile)(ffmpeg, ['-hide_banner', '-nostdin', '-loglevel', 'error', '-y', '-i', source, '-map', '0:a:0', '-map_metadata', '-1',
      '-vn', '-ac', '2', '-c:a', 'flac', '-sample_fmt', 's16', song], { windowsHide: true, signal, maxBuffer: 1 << 20 }).catch(error => {
      if (signal?.aborted) throw error;
      console.error('Cover:', error.message.trim().split('\n').pop());
      throw fail('covers.unreadable', 422);
    });
    await rm(source, { force: true });
    const seconds = await flacSeconds(song);
    if (seconds < shortest) throw fail('covers.short', 422, shortest);
    if (seconds > longest) throw fail('covers.long', 422);
    const known = readLyrics(String(lyrics).slice(0, textLimits.lyrics));
    const cover = {
      id, title: String(title || '').trim().slice(0, textLimits.title) || 'Untitled', from, seconds, made: Date.now(),
      lyrics: known.text, instrumental: Boolean(instrumental) && !known.text, score: String(score).trim().slice(0, textLimits.score),
      notes: known.trimmed ? [trimmedNote] : [], caption: '', steps: 0, octave: 0
    };
    if (cover.score) cover.heard = scoreSeconds(cover.score);
    await writeFile(join(folder, 'cover.json'), JSON.stringify(cover, null, 1));
    return cover;
  } catch (error) {
    await rm(folder, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
}
const trimmedNote = note('covers.trimmed');

// For fetchSource: the body of a request, up to the limit.
export const uploaded = req => (file, signal) => {
  let size = 0;
  return pipeline(req, async function* (source) {
    for await (const chunk of source) {
      size += chunk.length;
      if (size > uploadLimit) throw fail('covers.file-large', 413);
      yield chunk;
    }
    if (!size) throw fail('covers.file-empty');
  }, createWriteStream(file, { flags: 'wx' }), { signal });
};

// What the person corrected: only the fields that are there, each a text within its limit.
export async function saveCover(dir, id, input) {
  const changes = {};
  for (const [name, limit] of Object.entries(textLimits)) {
    if (input[name] === undefined) continue;
    if (typeof input[name] !== 'string' || input[name].length > limit) throw fail('covers.text');
    changes[name] = input[name].replace(/\r\n?/g, '\n');
  }
  if (changes.title !== undefined && !(changes.title = changes.title.trim())) delete changes.title;
  // semitones for everything, octaves for the voice alone
  for (const [name, limit] of [['steps', 12], ['octave', 1]]) {
    if (input[name] === undefined) continue;
    if (!Number.isInteger(input[name]) || Math.abs(input[name]) > limit) throw fail('covers.transpose');
    changes[name] = input[name];
  }
  if (typeof input.instrumental === 'boolean') changes.instrumental = input.instrumental;
  return changeCover(dir, id, cover => Object.assign(cover, changes));
}

export async function removeCover(dir, id) {
  const folder = folderOf(dir, id);
  if (job?.id === id) throw fail('covers.busy-here', 409);
  await readCover(dir, id);
  await rm(folder, { recursive: true, force: true });
}

// ---- the listening, one song at a time ----
let job = null;          // { id, stage, steps, started, child, stopped, holds }
let failed = null;       // { id, error } of the last listening that did not work
export const coverJob = (id, lang = 'en') => ({
  busy: job?.id || null,
  job: job && (!id || job.id === id) ? { stage: job.stage, steps: job.steps, seconds: Math.round((Date.now() - job.started) / 1000) } : null,
  error: failed && failed.id === id ? said(lang, failed.error) : ''
});
// Is the engine off because a listening is using its memory?
export const holdsEngine = () => Boolean(job?.holds);

const pause = ms => new Promise(done => setTimeout(done, ms));

// Starts listening and answers at once. `engine` is what the server lends:
//   { on(): is the engine it manages running?, busy(): is a song being made?, off(), back() }
export async function listen({ dir, id, engine }) {
  const cover = await readCover(dir, id);
  if (job) throw job.id === id ? fail('covers.listening', 409) : fail('covers.listening-other', 409);
  const facts = await coverKit(true);
  const steps = [!cover.lyrics && !cover.instrumental && 'lyrics', !cover.score && 'score'].filter(Boolean);
  if (!steps.length) throw fail('covers.complete', 409);
  if (steps.some(step => !facts[step])) throw facts.reason ? fail(facts.reason.key, 503) : fail('covers.no-models', 503);
  // A training holds the same card for hours: a second program on it could make it run out of memory and fail.
  if (facts.training.length) throw fail('covers.training', 409, facts.training.join(', '));
  if (job) throw fail('covers.listening-other', 409);
  const mine = job = { id, stage: 'memory', steps, started: Date.now(), child: null, stopped: false, holds: false };
  failed = null;
  try {
    const memory = await graphicsMemory(), needed = memoryNeeded(steps, memory?.total || 0);
    if (!memory) throw fail('covers.no-nvidia', 503);
    const short = memory.free < needed;
    if (short && !engine.on()) throw shortage(needed, memory.free);
    if (short && await engine.busy()) throw fail('covers.engine-busy', 409);
    void work({ dir, cover, mine, engine, short, needed, total: memory.total });
  } catch (error) {
    if (job === mine) job = null;
    throw error;
  }
}
const shortage = (needed, free) => fail('covers.shortage', 409, needed, Math.round(free * 10) / 10);

async function work({ dir, cover, mine, engine, short, needed, total }) {
  const { id } = mine, folder = folderOf(dir, id);
  const problems = [];
  try {
    if (short) {
      mine.holds = true;
      await engine.off();
      let memory;
      // the driver takes a moment to give the memory back
      for (let tries = 0; tries < 20 && !mine.stopped; tries++) {
        memory = await graphicsMemory();
        if (!memory || memory.free >= needed) break;
        await pause(750);
      }
      if (!mine.stopped && memory && memory.free < needed) throw shortage(needed, memory.free);
    }
    if (mine.stopped) return;
    // What was already there is not asked again; what is asked must not find an old file in its place.
    const files = { lyrics: join(folder, 'song.lyrics.txt'), score: join(folder, 'song.abc') };
    for (const step of Object.keys(files)) await rm(files[step], { force: true });
    if (cover.instrumental || cover.lyrics) await writeFile(files.lyrics, '# Lyrics\n' + (cover.lyrics || '[Instrumental]') + '\n');
    if (cover.score) await writeFile(files.score, cover.score + '\n');
    await runListener({
      folder, total, hold: child => { mine.child = child; },
      async heard(line) {
        if (line.t === 'step') mine.stage = line.step + (line.loading ? ':loading' : '');
        if (line.t === 'failed') problems.push(explained(line.error));
        if (line.t !== 'written') return;
        const raw = await readFile(files[line.step], 'utf8'), notes = line.notes.map(explained);
        const wrong = line.step === 'score' && scoreProblem(raw);
        if (wrong) return void problems.push(note(wrong));
        await changeCover(dir, id, cover => {
          if (line.step === 'lyrics') {
            const read = readLyrics(raw);
            Object.assign(cover, { lyrics: read.text.slice(0, textLimits.lyrics), instrumental: read.instrumental });
            if (read.trimmed) notes.push(trimmedNote);
          } else {
            cover.score = raw.replace(/\r\n?/g, '\n').trim().slice(0, textLimits.score);
            cover.heard = scoreSeconds(cover.score);
          }
          cover.notes = [...new Set([...cover.notes || [], ...notes].map(item => JSON.stringify(item)))].map(item => JSON.parse(item));
        });
      }
    });
    if (!mine.stopped && problems.length) failed = { id, error: problems };
  } catch (error) {
    if (!mine.stopped) {
      if (!error.status) console.error('Cover:', error.message);
      failed = { id, error: error.status ? error : note('covers.interrupted', explained(error.message)) };
    }
  } finally {
    if (mine.holds) {
      mine.stage = 'engine';
      mine.holds = false;
      await Promise.resolve(engine.back()).catch(error => console.error('Cover:', error.message));
    }
    if (job === mine) job = null;
  }
}

async function runListener({ folder, total, hold, heard }) {
  const trainer = (await coverKit()).trainer;
  const child = spawn(trainerPython(trainer), ['-u', script, '--trainer', trainer, '--folder', folder, '--vram', String(total)], {
    cwd: folder, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' }
  });
  hold(child);
  child.stdin.on('error', () => {});
  let text = '', ended = false;
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', part => { text = (text + part).slice(-2000); });
  const closed = new Promise((done, reject) => { child.once('error', reject); child.once('close', done); });
  closed.catch(() => {});
  for await (const line of createInterface({ input: child.stdout })) {
    let message;
    try { message = JSON.parse(line); } catch { continue; }
    if (message.t === 'end') ended = true;
    await heard(message);
  }
  await closed;
  if (!ended) throw new Error(text.trim().split('\n').pop() || 'the listening program closed by itself');
}

// The listening program ends by itself when its input closes, with the models it started; if it does not, it is stopped.
export function cancelListening(id) {
  if (!job || (id && job.id !== id)) return false;
  const { child } = job;
  job.stopped = true;
  child?.stdin.end();
  if (child) setTimeout(() => { if (child.exitCode === null && child.signalCode === null) child.kill(); }, 4000).unref();
  return true;
}

// Sends the original for listening: FLAC, with byte ranges so that the player can jump.
export async function sendOriginal({ dir, id, req, res }) {
  const file = join(folderOf(dir, id), 'song.flac');
  const { size } = await stat(file).catch(() => { throw fail('covers.no-audio', 404); });
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  let start = 0, end = size - 1;
  if (range && (range[1] || range[2])) {
    if (range[1]) { start = Number(range[1]); if (range[2]) end = Math.min(end, Number(range[2])); }
    else start = Math.max(0, size - Number(range[2]));
    if (start > end || start >= size) {
      res.writeHead(416, { 'Content-Range': 'bytes */' + size });
      return res.end();
    }
  }
  const partial = start > 0 || end < size - 1;
  res.writeHead(partial ? 206 : 200, {
    'Content-Type': 'audio/flac', 'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store',
    ...(partial ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {})
  });
  await pipeline(createReadStream(file, { start, end }), res).catch(() => {});
}
