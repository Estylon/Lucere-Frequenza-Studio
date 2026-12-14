import { spawn, spawnSync } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readdir, rm, rmdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fail } from './messages.mjs';

const ffmpeg = process.env.FREQUENZA_FFMPEG || 'ffmpeg';
export const canTag = spawnSync(ffmpeg, ['-version'], { stdio: 'ignore', windowsHide: true, timeout: 5000 }).status === 0;

function remux(args, signal) {
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpeg, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true, signal });
    let text = '';
    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', chunk => { text = (text + chunk).slice(-2500); });
    proc.once('error', reject);
    proc.once('close', code => {
      if (code === 0) resolve();
      else reject(new Error(text || 'FFmpeg did not complete the export.'));
    });
  });
}

export async function exportTagged({ response, dir, format, title, tags, disposition, res, signal }) {
  const temp = await mkdtemp(join(dir, '.export-'));
  const input = join(temp, 'source.' + format);
  const output = join(temp, 'tagged.' + format);
  const cover = join(temp, tags.cover_type === 'image/png' ? 'cover.png' : 'cover.jpg');
  try {
    await pipeline(Readable.fromWeb(response.body), createWriteStream(input, { flags: 'wx' }), { signal });
    const args = ['-hide_banner', '-nostdin', '-loglevel', 'error', '-i', input];
    if (tags.cover) {
      await writeFile(cover, tags.cover, { flag: 'wx' });
      args.push('-i', cover);
    }
    args.push('-map', '0:a:0', '-c:a', 'copy', '-metadata', 'title=' + title);
    if (tags.artist) args.push('-metadata', 'artist=' + tags.artist);
    if (tags.album) args.push('-metadata', 'album=' + tags.album);
    if (tags.cover) {
      args.push('-map', '1:v:0', '-c:v', 'copy', '-disposition:v:0', 'attached_pic',
        '-metadata:s:v:0', 'title=Album cover', '-metadata:s:v:0', 'comment=Cover (front)');
    }
    if (format === 'mp3') args.push('-id3v2_version', '3');
    await remux([...args, output], signal);
    const { size } = await stat(output);
    res.writeHead(200, {
      'Content-Type': format === 'mp3' ? 'audio/mpeg' : 'audio/flac',
      'Content-Length': size,
      'Content-Disposition': disposition,
      'Cache-Control': 'no-store'
    });
    await pipeline(createReadStream(output), res, { signal });
  } finally {
    await Promise.all([input, output, cover].map(file => rm(file, { force: true })));
    await rmdir(temp);
  }
}

// Convert audio: a file sent by the page is turned into another format with FFmpeg and kept until the page
// has saved it. Each format has its content type, the FFmpeg encoder it needs, its quality choices (the first
// is the suggested one; kbps, or bits for WAV) and whether the file can carry a cover picture.
const formats = {
  mp3: { type: 'audio/mpeg', encoder: 'libmp3lame', qualities: ['320', '256', '192', '128'], cover: true,
    args: quality => ['-c:a', 'libmp3lame', '-b:a', quality + 'k', '-id3v2_version', '3'] },
  flac: { type: 'audio/flac', encoder: 'flac', qualities: [], cover: true, args: () => ['-c:a', 'flac'] },
  wav: { type: 'audio/wav', encoder: 'pcm_s16le', qualities: ['24', '16'],
    args: quality => ['-c:a', quality === '16' ? 'pcm_s16le' : 'pcm_s24le'] },
  m4a: { type: 'audio/mp4', encoder: 'aac', qualities: ['256', '192', '128'],
    args: quality => ['-c:a', 'aac', '-b:a', quality + 'k', '-movflags', '+faststart'] },
  ogg: { type: 'audio/ogg', encoder: 'libvorbis', qualities: ['256', '192', '128'],
    args: quality => ['-c:a', 'libvorbis', '-b:a', quality + 'k'] },
  opus: { type: 'audio/ogg', encoder: 'libopus', qualities: ['192', '128', '96'],
    args: quality => ['-c:a', 'libopus', '-b:a', quality + 'k'] }
};

// The formats this FFmpeg can write: name -> quality choices. Empty without FFmpeg.
let encoders;
export function convertFormats() {
  if (!canTag) return {};
  encoders ??= new Set([...(spawnSync(ffmpeg, ['-hide_banner', '-encoders'], { encoding: 'utf8', windowsHide: true, timeout: 10000 }).stdout || '')
    .matchAll(/^\s*A\S*\s+(\S+)/gm)].map(match => match[1]));
  return Object.fromEntries(Object.entries(formats).filter(([, format]) => encoders.has(format.encoder)).map(([name, format]) => [name, format.qualities]));
}

const convertLimit = 2 * 1024 ** 3;
const keepFor = 15 * 60 * 1000;
let converting = false;
let converted = null;   // the last result, kept until the next conversion or for a quarter of an hour

async function sweep(dir) {
  clearTimeout(converted?.timer);
  converted = null;
  for (const name of await readdir(dir).catch(() => [])) {
    if (name.startsWith('.convert-')) await rm(join(dir, name), { recursive: true, force: true }).catch(() => {});
  }
}

// Reads the request body into a file, converts it and answers { id, format, bytes }. The sound is converted;
// tags are kept, and so is the cover picture where the format has room for one.
export async function convertAudio({ req, dir, format, quality, signal }) {
  if (!canTag) throw fail('convert.ffmpeg', 503);
  const choice = Object.hasOwn(convertFormats(), format) ? formats[format] : null;
  if (!choice || (choice.qualities.length ? !choice.qualities.includes(quality) : quality !== '')) throw fail('convert.format');
  if (converting) throw fail('convert.busy', 409);
  converting = true;
  let temp;
  try {
    await sweep(dir);
    temp = await mkdtemp(join(dir, '.convert-'));
    const input = join(temp, 'source'), output = join(temp, 'converted.' + format);
    let size = 0;
    await pipeline(req, async function* (source) {
      for await (const chunk of source) {
        size += chunk.length;
        if (size > convertLimit) throw fail('convert.size', 413);
        yield chunk;
      }
    }, createWriteStream(input, { flags: 'wx' }), { signal });
    if (!size) throw fail('convert.empty');
    const head = ['-hide_banner', '-nostdin', '-loglevel', 'error', '-y', '-i', input, '-map', '0:a:0', '-map_metadata', '0'];
    const tail = [...choice.args(quality), output];
    const withCover = choice.cover && await remux([...head, '-map', '0:v:0?', '-c:v', 'copy', '-disposition:v:0', 'attached_pic', ...tail], signal)
      .then(() => true, () => false);
    if (signal.aborted) throw signal.reason;
    // without a picture, also when the source's picture does not fit the new file
    if (!withCover) {
      await remux([...head, '-vn', ...tail], signal).catch(error => {
        if (signal.aborted) throw error;
        console.error('Convert audio:', error.message.trim().split('\n').pop());
        throw fail('convert.failed', 422);
      });
    }
    await rm(input, { force: true });
    const bytes = (await stat(output)).size;
    const id = randomBytes(16).toString('hex');
    const timer = setTimeout(() => { if (converted?.id === id) sweep(dir); }, keepFor);
    timer.unref();
    converted = { id, file: output, type: choice.type, format, bytes, timer };
    return { id, format, bytes };
  } catch (error) {
    if (temp) await rm(temp, { recursive: true, force: true }).catch(() => {});
    throw error;
  } finally {
    converting = false;
  }
}

// Sends the converted file, as a download with the given disposition.
export async function sendConverted({ id, res, disposition, signal }) {
  const result = converted?.id === id ? converted : null;
  if (!result || !(await stat(result.file).then(item => item.isFile(), () => false))) throw fail('convert.gone', 404);
  res.writeHead(200, { 'Content-Type': result.type, 'Content-Length': result.bytes, 'Content-Disposition': disposition(result.format), 'Cache-Control': 'no-store' });
  await pipeline(createReadStream(result.file), res, { signal });
}

// The shape of a song for drawing: the file is read as mono at 8 kHz and cut into at most `points` slices; for each
// slice the highest sample (peaks) and the average level (levels), both from 0 to 255. input: a file or a URL.
export function waveform(input, points = 1000, signal) {
  if (!canTag) return Promise.reject(fail('wave.ffmpeg', 503));
  const rate = 8000, block = 80;   // one reading every hundredth of a second
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpeg, ['-hide_banner', '-nostdin', '-loglevel', 'error', '-i', input, '-map', '0:a:0', '-ac', '1', '-ar', String(rate), '-f', 's16le', '-'],
      { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, signal });
    const highs = [], squares = [];
    let rest = Buffer.alloc(0), high = 0, square = 0, count = 0, samples = 0, text = '';
    proc.stdout.on('data', chunk => {
      const data = rest.length ? Buffer.concat([rest, chunk]) : chunk;
      const whole = data.length - data.length % 2;
      for (let offset = 0; offset < whole; offset += 2) {
        const value = data.readInt16LE(offset);
        high = Math.max(high, Math.abs(value));
        square += value * value;
        if (++count === block) {
          highs.push(high);
          squares.push(square);
          high = square = count = 0;
        }
      }
      samples += whole / 2;
      rest = data.subarray(whole);
    });
    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', part => { text = (text + part).slice(-1500); });
    proc.once('error', reject);
    proc.once('close', code => {
      if (code !== 0 || !highs.length) return reject(fail('wave.unreadable', 422));
      const slices = Math.min(points, highs.length), peaks = [], levels = [];
      for (let index = 0; index < slices; index++) {
        const from = Math.floor(index * highs.length / slices), to = Math.max(from + 1, Math.floor((index + 1) * highs.length / slices));
        let top = 0, sum = 0;
        for (let at = from; at < to; at++) { top = Math.max(top, highs[at]); sum += squares[at]; }
        peaks.push(Math.min(255, Math.round(top / 32768 * 255)));
        levels.push(Math.min(255, Math.round(Math.sqrt(sum / ((to - from) * block)) / 32768 * 255)));
      }
      resolve({ seconds: samples / rate, peaks, levels });
    });
  });
}
