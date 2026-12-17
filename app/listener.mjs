// The two models that listen to a song and write about it: the ACE-Step Transcriber (its lyrics) and its twin, the
// ACE-Step Captioner (a description of how it sounds). Both run in llama.cpp's server, which is started for the time
// one song takes and stopped at the end, so that the graphics memory is free again.
//
// What is needed are files, wherever they are: the folder of Lucere AFV1 Trainer, which has them all, or any other
// folder with the models in GGUF form. Nothing is downloaded and nothing is written there. The way the models are
// asked, and what is done when the transcriber gets stuck repeating itself, is the trainer's (captioner.py).
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { readFile, readdir, stat } from 'node:fs/promises';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';

const ffmpeg = process.env.FREQUENZA_FFMPEG || 'ffmpeg';
const serverName = process.platform === 'win32' ? 'llama-server.exe' : 'llama-server';
const context = 16384;            // tokens: a song takes about 25 a second, so this holds ten minutes
const GiB = 1024 ** 3;
// llama.cpp as it is published does not give these models the sound they were trained on: on the same song, with the
// same files, it wrote wrong words and took a ballad for piano and cello for electronic music. The trainer's copy has
// an audio library with three corrections (release captioner-engine-b10796-1 of its repository), known by its SHA-256.
const corrected = 'eccebed36057f0f7fe265793a3c7ad0677245c4465c5ca4ad45855e645c26082';
const isCorrected = server => readFile(join(dirname(server), 'mtmd.dll')).then(bytes => createHash('sha256').update(bytes).digest('hex') === corrected, () => false);

// ---- the files ----
// Looks in a folder and, for three levels, in the folders inside it. Answers
// { lyrics, style: { model, projector, bytes } or null, server: path or null, corrected: is it the trainer's llama.cpp?,
//   whole: the models are there, but not in GGUF }.
export async function findListeners(folder) {
  const models = [], projectors = [], servers = [];
  let whole = false, seen = 0;
  async function look(place, depth) {
    const items = await readdir(place, { withFileTypes: true }).catch(() => []);
    for (const item of items) {
      if (++seen > 20_000) return;                  // not a whole disk
      const path = join(place, item.name);
      if (item.isDirectory()) {
        if (depth < 3 && !/^(?:\.|node_modules$|__pycache__$|\$)/.test(item.name)) await look(path, depth + 1);
      } else if (item.name.toLowerCase() === serverName) servers.push(path);
      else if (/\.gguf$/i.test(item.name)) {
        const facts = { path, name: item.name, bytes: (await stat(path).catch(() => ({ size: 0 }))).size };
        if (facts.bytes) (/mmproj/i.test(item.name) ? projectors : models).push(facts);
      } else if (/^model.*\.safetensors$/i.test(item.name) && /transcri|caption/i.test(place)) whole = true;
    }
  }
  await look(folder, 0);
  // The projector belongs to its model: the one with the same kind of name, or the only one beside it if its name says nothing.
  const pair = kind => {
    for (const model of models.filter(file => kind.test(file.name)).sort((a, b) => a.bytes - b.bytes)) {
      const beside = projectors.filter(file => dirname(file.path) === dirname(model.path));
      const projector = beside.find(file => kind.test(file.name)) || projectors.find(file => kind.test(file.name))
        || (beside.length === 1 && !/transcri|caption/i.test(beside[0].name) ? beside[0] : null);
      if (projector) return { model: model.path, projector: projector.path, bytes: model.bytes + projector.bytes, modelBytes: model.bytes };
    }
    return null;
  };
  let best = null;
  for (const server of servers) if (!best && await isCorrected(server)) best = server;
  return { lyrics: pair(/transcri/i), style: pair(/caption/i), server: best || servers[0] || null, corrected: Boolean(best), whole };
}

// How much of a model goes on the graphics card, and the GB that must be free for it. Measured with the compact
// models (6.2 billion bytes) all on the card: 7.9 GB used. A smaller card keeps some layers in the computer's memory.
export function roomFor(files, total) {
  const all = files.bytes / GiB + 2.7, layer = files.modelBytes / GiB / 29 + 0.03;
  const need = layers => Math.round((all - Math.max(0, 29 - layers) * layer) * 10) / 10;
  const layers = [99, 20, 4].find(count => total >= need(count) + (count === 99 ? 1.5 : 0.5)) ?? 4;
  return { layers, needed: need(layers) };
}

// ---- what the transcriber writes when it gets stuck ----
// The end of `items` is one block of 1 to 12 items said over and over: [where it starts, block length], or null.
function repetition(items, single, block) {
  let best = null;
  for (let period = 1; period <= Math.min(12, items.length); period++) {
    const last = items.slice(-period).join('\n');
    let times = 1;
    while (items.length - period * (times + 1) >= 0
      && items.slice(items.length - period * (times + 1), items.length - period * times).join('\n') === last) times++;
    if (times >= (period === 1 ? single : block) && (!best || times * period > best[2])) best = [items.length - times * period, period, times * period];
  }
  return best;
}
// A transcript that ran to the length limit, with the repetition cut down to two rounds; null when it was simply long.
export function cutLoop(text) {
  const lines = text.split('\n').map(line => line.trimEnd()), last = lines.pop();       // the limit cut the last line
  const found = repetition(lines, 5, 3);
  if (found) return lines.slice(0, found[0] + 2 * found[1]).join('\n');
  const words = last.split(/\s+/).filter(Boolean), stuck = repetition(words, 12, 6);
  return stuck ? [...lines, words.slice(0, stuck[0] + 2 * stuck[1]).join(' ')].join('\n') : null;
}

// ---- asking ----
const lyricsPrompt = '*Task* Transcribe this audio in detail', stylePrompt = '*Task* Describe this audio in detail';
const lyricsTokens = 2048;
const freer = [[0.4, 1.2], [0.7, 1.3], [1.0, 1.5]];       // temperature, repeat penalty: each time freer to move on

// In some songs (Italian ones, so far) the transcriber writes the "n" of a lost "\n" where a line should end: "a casa nti
// aspetto" for "a casa / Ti aspetto". A few words of some dialects do begin with an "n" and a consonant, but they do not
// make lines as long as two or three put together.
const stray = /(?<=\S) +n(?=[bcdfghjklmnpqrstvwxz]['’\p{L}])/u;
export function strayBreaks(text) {
  const lines = text.split('\n').filter(line => stray.test(line)), count = text.split(stray).length - 1;
  return count >= 3 && lines.reduce((sum, line) => sum + line.length, 0) / lines.length >= 45;
}
// Such a transcript is written again from the first stray letter on: the model is given its own answer up to there, with
// the line ended properly, and goes on in the same way. Taking the letters out is not enough, because "ne" may be "e"
// with a stray letter or the word "ne"; that is done only where the model gets stuck. Answers { text, unsure }.
async function mend(ask, text, sampling) {
  for (let round = 0; round < 5; round++) {
    const found = stray.exec(text);
    if (!found) return { text, unsure: false };
    const end = found.index + found[0].length;
    const again = await ask(lyricsPrompt, lyricsTokens, sampling, text.slice(0, found.index) + '\n' + text[end].toUpperCase());
    if (again.cut) break;
    text = again.text;
  }
  return { text: text.replace(new RegExp(stray.source + '(.)', 'gu'), (_, letter) => '\n' + letter.toUpperCase()), unsure: stray.test(text) };
}

// ask(prompt, tokens, sampling, begun) answers { text, cut: did it reach the limit? }; `begun` is the start of the answer,
// when the model only has to go on from there, and `text` is always the whole. The notes are the trainer's words.
const greedy = { temperature: 0, top_k: 1, repeat_penalty: 1.05 };
export async function writeLyrics(ask) {
  const heard = await transcribe(ask);
  if (!strayBreaks(heard.text)) return heard;
  const { text, unsure } = await mend(ask, heard.text, greedy);
  return { text, notes: unsure && !heard.notes.length ? ['the transcriber got stuck repeating a passage and was asked again'] : heard.notes };
}
async function transcribe(ask) {
  const first = await ask(lyricsPrompt, lyricsTokens, greedy);
  if (!first.cut) return { text: first.text, notes: [] };
  const short = cutLoop(first.text);
  if (short === null) return { text: first.text.slice(0, Math.max(0, first.text.lastIndexOf('\n')) || undefined), notes: ['longer than the transcriber can write'] };
  for (const [temperature, repeat_penalty] of freer) {
    const again = await ask(lyricsPrompt, lyricsTokens, { temperature, top_k: 40, repeat_penalty });
    if (!again.cut) return { text: again.text, notes: ['the transcriber got stuck repeating a passage and was asked again'] };
  }
  return { text: short, notes: ['the transcriber got stuck repeating a passage: cut where the repetition starts'] };
}
export async function writeStyle(ask) {
  const { text, cut } = await ask(stylePrompt, 400, { temperature: 0, top_k: 1 });
  let line = text.split(/\s+/).filter(Boolean).join(' ');
  if (cut && line.includes('.')) line = line.slice(0, line.lastIndexOf('.') + 1);       // the unfinished sentence goes
  if (!line) throw new Error('the model wrote nothing');
  return { text: line, notes: [] };
}

// Samples as a WAV file. FFmpeg, writing to a pipe, cannot go back and fill in the lengths.
export function wavFile(samples) {
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + samples.length, 4); head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(16000, 24); head.writeUInt32LE(32000, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34);
  head.write('data', 36); head.writeUInt32LE(samples.length, 40);
  return Buffer.concat([head, samples]);
}

const freePort = () => new Promise((done, reject) => {
  const probe = createServer();
  probe.once('error', reject);
  probe.listen(0, '127.0.0.1', () => { const { port } = probe.address(); probe.close(() => done(port)); });
});
const pause = ms => new Promise(done => setTimeout(done, ms));

// Listens to `song` with one model: step is 'lyrics' or 'style', files what findListeners answered for it.
// hold(stop) lends the way to interrupt it, loaded() says that the model is ready. Answers { text, notes }.
export async function hear({ step, song, files, server, layers, log, hold = () => {}, loaded = () => {} }) {
  const abort = new AbortController();
  let child = null, ended = null, problem = null;
  const stop = () => { abort.abort(); if (child && !ended) child.kill(); };
  hold(stop);
  // what these models listen to: one channel, 16,000 samples a second
  const { stdout: samples } = await promisify(execFile)(ffmpeg, ['-hide_banner', '-nostdin', '-loglevel', 'error', '-i', song, '-t', '600', '-ac', '1', '-ar', '16000', '-f', 's16le', 'pipe:1'],
    { windowsHide: true, encoding: 'buffer', maxBuffer: 64 << 20, signal: abort.signal });
  const port = await freePort(), out = createWriteStream(log);
  out.on('error', () => {});
  try {
    abort.signal.throwIfAborted();
    child = spawn(server, ['-m', files.model, '--mmproj', files.projector, '-ngl', String(layers), '-c', String(context), '-np', '1', '--host', '127.0.0.1', '--port', String(port)],
      { cwd: dirname(server), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.pipe(out, { end: false });
    child.stderr.pipe(out, { end: false });
    ended = null;
    const closed = new Promise(done => {
      child.once('error', error => { problem = error; ended = true; done(); });
      child.once('exit', () => { ended = true; done(); });
    });
    const alive = () => {
      abort.signal.throwIfAborted();
      if (ended) throw new Error(problem?.message || 'the engine of the model stopped by itself');
    };
    try {
      for (const limit = Date.now() + 600_000; ;) {
        alive();
        const health = await fetch('http://127.0.0.1:' + port + '/health', { signal: AbortSignal.any([abort.signal, AbortSignal.timeout(2000)]) }).catch(() => null);
        await health?.body?.cancel().catch(() => {});
        if (health?.ok) break;
        if (Date.now() > limit) throw new Error('the model did not finish loading in ten minutes');
        await pause(400);
      }
      loaded();
      const audio = wavFile(samples).toString('base64');
      const ask = async (prompt, max_tokens, sampling, begun = '') => {
        const body = JSON.stringify({
          messages: [{ role: 'user', content: [{ type: 'input_audio', input_audio: { data: audio, format: 'wav' } }, { type: 'text', text: prompt }] },
            ...(begun ? [{ role: 'assistant', content: begun }] : [])],
          max_tokens, seed: 4242, stream: false, cache_prompt: false, ...sampling
        });
        for (let tries = 1; ; tries++) {
          alive();
          let answer;
          try {
            answer = await fetch('http://127.0.0.1:' + port + '/v1/chat/completions', {
              method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: AbortSignal.any([abort.signal, AbortSignal.timeout(280_000)])
            });
          } catch (error) {
            // now and then the engine drops one connection and goes on working: the same song is asked again
            alive();
            if (tries === 3 || error.name === 'TimeoutError') throw error;
            await pause(1000);
            continue;
          }
          const said = await answer.text();
          if (!answer.ok) throw new Error('the engine of the model answered ' + answer.status + ': ' + said.slice(0, 200));
          const choice = JSON.parse(said).choices[0], text = String(choice.message.content || '');
          // this engine repeats `begun`, others may not
          return { text: text.startsWith(begun) ? text : begun + text, cut: choice.finish_reason === 'length' };
        }
      };
      return await (step === 'lyrics' ? writeLyrics : writeStyle)(ask);
    } finally {
      if (!ended) child.kill();
      await Promise.race([closed, pause(20_000)]);
    }
  } finally { out.end(); }
}
