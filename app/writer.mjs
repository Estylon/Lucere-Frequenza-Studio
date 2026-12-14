// Help with words: a language model on the user's own Ollama writes the musical description, the lyrics, or a
// whole song from one idea. The studio only talks to an Ollama server on this computer (loopback address), which
// the user installed and filled with models; nothing is downloaded here and no key is needed.
//
// The settings live in <studio data>/writer.json: { url, model, device }. device "cpu" asks Ollama to keep the
// model off the graphics card (num_gpu 0): the card holds the music engine, and a second model taking the last
// free memory there could make a song fail. "auto" lets Ollama decide, for when the card has room.
import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fail, localize, note } from './messages.mjs';

export const defaults = { url: 'http://127.0.0.1:11434', model: '', device: 'cpu' };
export const languages = ['Italiano', 'English', 'Español', 'Français', 'Deutsch', 'Português', '日本語', '한국어', '中文'];
const settingsFile = dir => join(dir, 'writer.json');

// Only an Ollama on this computer: http://127.0.0.1:<port>, http://localhost:<port> or http://[::1]:<port>.
export function readUrl(value) {
  let url;
  try { url = new URL(String(value || '').trim()); } catch { throw fail('writer.url'); }
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.username || url.password) {
    throw fail('writer.local');
  }
  return url.origin;
}

export function readSettings(input = {}) {
  const model = String(input.model ?? '').trim();
  if (model.length > 200 || /[\s"'\\]/.test(model)) throw fail('writer.model');
  if (!['cpu', 'auto'].includes(input.device ?? defaults.device)) throw fail('writer.device');
  return { url: readUrl(input.url ?? defaults.url), model, device: input.device ?? defaults.device };
}

export async function loadSettings(dir) {
  try {
    return readSettings(JSON.parse(await readFile(settingsFile(dir), 'utf8')));
  } catch {
    return { ...defaults };
  }
}

export async function saveSettings(dir, input) {
  const settings = readSettings(input);
  await writeFile(settingsFile(dir) + '.tmp', JSON.stringify(settings));
  await rename(settingsFile(dir) + '.tmp', settingsFile(dir));
  return settings;
}

const ask = async (url, path, body, signal) => {
  const response = await fetch(url + path, body === undefined ? { signal } : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal
  });
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || 'HTTP ' + response.status);
  return response.json();
};
// A model that runs on Ollama's servers and not on this computer: its tag says so, and it has no file here.
const remote = model => /(^|[:-])cloud$/.test(model.name) || !model.size;

let busy = false;
// What the page needs to show: the settings, whether Ollama answers, and the models it has.
export async function status(dir) {
  const settings = await loadSettings(dir);
  const result = { settings, reachable: false, version: '', models: [], busy, languages };
  try {
    const signal = AbortSignal.timeout(4000);
    const [version, tags] = await Promise.all([ask(settings.url, '/api/version', undefined, signal), ask(settings.url, '/api/tags', undefined, signal)]);
    result.reachable = true;
    result.version = String(version.version || '');
    result.models = (tags.models || []).map(model => ({
      name: model.name, bytes: model.size || 0, parameters: model.details?.parameter_size || '', cloud: remote(model)
    })).sort((a, b) => a.name.localeCompare(b.name));
  } catch { /* Ollama is not running: the page says so */ }
  return result;
}

// ---- what the model is asked ----
const about = `You write for a music generator, ACE Music V1 Flash. It makes a song from two texts.
The DESCRIPTION says how the song sounds. It is written in English, as 2 to 4 plain sentences (250 to 600 characters): genre and era, tempo (a BPM number when it is clear), the main instruments, the voice (male or female, register, timbre, delivery, and the language sung) or the word "instrumental", the mood, how the energy moves from verse to chorus, and the production. It never contains lyrics. It never names an artist, a band, a song or a film: when the idea names one, describe that sound in concrete words instead.
The LYRICS are the words that are sung, with a tag in square brackets alone on the line before each section. Use only these tags, always in English whatever the language of the words: [Intro], [Verse], [Pre-Chorus], [Chorus], [Bridge], [Outro]. Sections have 4 to 8 lines. Lines have 6 to 12 syllables, of similar length inside a section, because the generator fits syllables to beats. The chorus is the hook: short words, open vowels, and it contains the title; when it comes back, repeat it word for word. Verses move the story forward with images, not explanations. No chords, no stage directions, no notes; round brackets only for backing vocals. The words are original: never quote or paraphrase the lyrics of an existing song.`;

const lines = seconds => {
  const total = Math.max(8, Math.round((Number(seconds) || 120) / 3.5));
  return `about ${total} sung lines in all, counting repeated choruses (the song lasts about ${Math.round(Number(seconds) || 120)} seconds)`;
};
const clip = (value, most) => String(value ?? '').trim().slice(0, most);
const language = value => languages.includes(value) ? value : 'the same language as the idea';

export function buildRequest(task, input = {}) {
  const idea = clip(input.idea, 2000), caption = clip(input.caption, 1500), lyrics = clip(input.lyrics, 16000), title = clip(input.title, 170);
  const instrumental = Boolean(input.instrumental);
  if (task === 'caption') {
    if (!idea && !lyrics) throw fail('writer.idea');
    return {
      system: about + '\n\nYour task: write the DESCRIPTION only. Answer with the description and nothing else: no title, no quotes, no list, no comment.',
      user: [idea && 'Idea: ' + idea, instrumental ? 'The song is instrumental: no voice.' : 'Language sung: ' + language(input.language) + '.',
        !instrumental && lyrics && 'Lyrics already written (for the mood only, do not repeat them):\n' + lyrics.slice(0, 1500)].filter(Boolean).join('\n\n')
    };
  }
  if (task === 'lyrics') {
    if (!idea && !caption) throw fail('writer.idea-or-caption');
    return {
      system: about + '\n\nYour task: write the LYRICS only. Answer with the lyrics and nothing else: the first line is a section tag, and there is no title, no comment and no explanation before or after.',
      user: [idea && 'Idea: ' + idea, title && 'Title: ' + title, caption && 'How the song sounds: ' + caption,
        'Language of the words: ' + language(input.language) + '.', 'Length: ' + lines(input.duration) + '.'].filter(Boolean).join('\n\n')
    };
  }
  if (task === 'fix') {
    if (!lyrics) throw fail('writer.no-lyrics');
    return {
      system: about + '\n\nYour task: tidy up LYRICS that the author wrote. Keep the author’s words, language and meaning; do not write a new song. Put a section tag before each section, break over-long lines, even out lines that are much longer or shorter than their neighbours, fix plain typing mistakes, and repeat the chorus word for word where it comes back. Answer with the lyrics and nothing else.',
      user: 'Lyrics to tidy up:\n\n' + lyrics
    };
  }
  if (task === 'song') {
    if (!idea) throw fail('writer.describe');
    return {
      system: about + '\n\nYour task: from one idea, write a whole song for the generator: a short title, the DESCRIPTION, and the LYRICS'
        + (instrumental ? ' (the song is instrumental: the lyrics are an empty text and the description says "instrumental").' : '.')
        + ' Answer with a JSON object with the keys "title", "caption" (the description) and "lyrics".',
      user: ['Idea: ' + idea, instrumental ? 'Instrumental: no voice, no lyrics.' : 'Language of the words: ' + language(input.language) + '.',
        !instrumental && 'Length: ' + lines(input.duration) + '.'].filter(Boolean).join('\n\n'),
      format: {
        type: 'object', required: ['title', 'caption', 'lyrics'],
        properties: { title: { type: 'string' }, caption: { type: 'string' }, lyrics: { type: 'string' } }
      }
    };
  }
  throw fail('writer.task', 404);
}

// ---- tidying what comes back ----
const plain = text => String(text ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/^```[a-z]*\s*$/gim, '').replace(/\r/g, '').trim();
export function cleanLyrics(text) {
  let rows = plain(text).split('\n').map(row => row.trimEnd());
  // some models open with "Here are the lyrics:": the lyrics start at the first section tag
  const first = rows.findIndex(row => /^\s*\**\s*\[[^\]]+\]\s*\**\s*$/.test(row));
  if (first > 0) rows = rows.slice(first);
  // "**[Verse 1]**" or "[verse]" -> "[Verse]": the studio's own spelling, no numbers
  const names = { intro: 'Intro', verse: 'Verse', 'pre-chorus': 'Pre-Chorus', prechorus: 'Pre-Chorus', chorus: 'Chorus', bridge: 'Bridge', outro: 'Outro', interlude: 'Interlude' };
  rows = rows.map(row => {
    const tag = /^\s*\**\s*\[\s*([A-Za-z-]+)(?:\s*\d+)?\s*\]\s*\**\s*$/.exec(row);
    return tag && names[tag[1].toLowerCase()] ? '[' + names[tag[1].toLowerCase()] + ']' : row;
  });
  return rows.join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 16000);
}
export const cleanCaption = text => plain(text).replace(/^(description|caption)\s*:\s*/i, '').replace(/^["“«]+|["”»]+$/g, '').replace(/\s+/g, ' ').trim().slice(0, 1500);
export function cleanSong(text, instrumental) {
  let song;
  try { song = JSON.parse(plain(text)); } catch { throw fail('writer.format', 502); }
  const caption = cleanCaption(song?.caption), lyrics = instrumental ? '' : cleanLyrics(song?.lyrics);
  if (!caption || (!instrumental && !lyrics)) throw fail('writer.empty-part', 502);
  return { title: String(song.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 170), caption, lyrics };
}

const capabilities = new Map();   // url|model -> what Ollama says the model can do
async function thinks(url, model, signal) {
  const key = url + '|' + model;
  if (!capabilities.has(key)) {
    const shown = await ask(url, '/api/show', { model }, signal).catch(() => null);
    if (!shown) return false;
    capabilities.set(key, shown.capabilities || []);
  }
  return capabilities.get(key).includes('thinking');
}

// Runs one request on Ollama and reports the text as it arrives: onText(piece). Returns { text, tokens, seconds }.
export async function generate({ settings, request, onText, signal }) {
  const cloud = /(^|[:-])cloud$/.test(settings.model);
  const body = {
    model: settings.model, stream: true, keep_alive: '2m',
    messages: [{ role: 'system', content: request.system }, { role: 'user', content: request.user }],
    options: { num_ctx: 8192, num_predict: 2500, temperature: 0.8, ...(settings.device === 'cpu' && !cloud ? { num_gpu: 0 } : {}) }
  };
  if (request.format) body.format = request.format;
  // a model that reasons first would spend minutes, on a processor, before the first word: ask for the answer only
  if (await thinks(settings.url, settings.model, signal)) body.think = false;
  const response = await fetch(settings.url + '/api/chat', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal
  });
  if (!response.ok || !response.body) throw new Error((await response.json().catch(() => ({}))).error || 'HTTP ' + response.status);
  const decoder = new TextDecoder();
  let pending = '', text = '', last = null;
  const take = row => {
    if (!row.trim()) return;
    const message = JSON.parse(row);
    if (message.error) throw new Error(message.error);
    const piece = message.message?.content || '';
    if (piece) { text += piece; onText?.(piece, text); }
    if (message.done) last = message;
  };
  for await (const chunk of response.body) {
    pending += decoder.decode(chunk, { stream: true });
    const rows = pending.split('\n');
    pending = rows.pop();
    rows.forEach(take);
  }
  take(pending);
  if (!last) throw fail('writer.interrupted', 502);
  return { text, tokens: last.eval_count || 0, seconds: Math.round((last.total_duration || 0) / 1e8) / 10, reason: last.done_reason || '' };
}

// Answers the page: lines of JSON, {"text": piece} while the model writes, then {"done": {...}} or {"error": "..."}.
// lang: the language of the page, for the error line.
export async function write({ dir, task, input, res, signal, lang }) {
  const request = buildRequest(task, input);
  const settings = await loadSettings(dir);
  if (!settings.model) throw fail('writer.choose', 409);
  if (busy) throw fail('writer.busy', 409);
  busy = true;
  res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
  const send = message => res.write(JSON.stringify(message) + '\n');
  try {
    send({ start: { model: settings.model, device: settings.device } });
    const result = await generate({
      settings, request, signal,
      onText: (piece, text) => send(task === 'song' ? { progress: text.length } : { text: piece })
    });
    const facts = { model: settings.model, tokens: result.tokens, seconds: result.seconds, cut: result.reason === 'length' };
    if (task === 'song') send({ done: { ...cleanSong(result.text, Boolean(input?.instrumental)), ...facts } });
    else {
      const text = task === 'caption' ? cleanCaption(result.text) : cleanLyrics(result.text);
      if (!text) throw fail('writer.empty', 502);
      send({ done: { text, ...facts } });
    }
  } catch (error) {
    if (!signal?.aborted) {
      const refused = /ECONNREFUSED|fetch failed/i.test(error.message + ' ' + (error.cause?.message || ''));
      send({ error: localize(lang, refused ? note('writer.offline', settings.url) : error.key ? error : note('writer.failed', error.message)) });
    }
  } finally {
    busy = false;
    res.end();
  }
}
