// Mastering: a finished song is brought to a chosen loudness with FFmpeg alone — a tone preset, a gentle
// compressor, a little stereo width, then gain and a limiter that keeps the true peak under a ceiling.
// The loudness is measured, not guessed: the chain is measured first, the gain is set from it, and the
// result is measured again and corrected when the limiter has taken loudness away.
// One master per song, kept as FLAC next to its facts in <data>/masters; the song itself is never changed.
import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fail } from './messages.mjs';

const ffmpeg = process.env.FREQUENZA_FFMPEG || 'ffmpeg';

// Tone presets: [filter, frequency in Hz, gain in dB, width as Q]. Small moves on purpose: a master polishes
// a mix, it does not remake it. compression: the amount used when the request leaves it to the preset.
// Their names and descriptions are in the page's text tables (master.preset.*, master.about.*).
export const presets = {
  neutral: { tone: [], compression: 'none' },
  clean: {
    tone: [['highpass', 30], ['equalizer', 300, -1.5, 1]], compression: 'light' },
  warm: {
    tone: [['highpass', 25], ['lowshelf', 160, 2.5, 0.7], ['highshelf', 7000, -2, 0.7]], compression: 'light' },
  bright: {
    tone: [['highpass', 30], ['equalizer', 280, -1, 0.9], ['highshelf', 8000, 2, 0.7]], compression: 'light' },
  punchy: {
    tone: [['highpass', 28], ['lowshelf', 120, 3, 0.7], ['equalizer', 350, -1.5, 1], ['equalizer', 2800, 1.5, 0.9], ['highshelf', 10000, 1, 0.7]],
    compression: 'strong' },
  vocal: {
    tone: [['highpass', 30], ['equalizer', 230, -1.5, 0.9], ['equalizer', 2500, 2, 0.8], ['highshelf', 11000, 1, 0.7]], compression: 'light' }
};
// Integrated loudness targets, LUFS.
export const loudnessChoices = [-16, -14, -12, -10, -9];
export const ceilingChoices = [-2, -1, -0.5];
const compressors = {
  none: null,
  light: { threshold: -20, ratio: 1.6, attack: 30, release: 250 },
  strong: { threshold: -24, ratio: 2.5, attack: 15, release: 180 }
};
const widths = { 0: null, 1: 1.2, 2: 1.4 };
export const defaults = { preset: 'clean', loudness: -14, ceiling: -1, compression: 'preset', bass: 0, treble: 0, width: 0 };

const linear = decibel => 10 ** (decibel / 20);
const number = value => Number(value.toFixed(4));

// The request's settings, checked and completed; throws on anything outside the choices.
export function readSettings(input = {}) {
  const settings = { ...defaults, ...Object.fromEntries(Object.entries(input).filter(([key]) => Object.hasOwn(defaults, key))) };
  const tilt = value => Number.isFinite(value) && value >= -4 && value <= 4;
  if (!Object.hasOwn(presets, settings.preset) || !loudnessChoices.includes(settings.loudness)
    || !ceilingChoices.includes(settings.ceiling) || !['preset', ...Object.keys(compressors)].includes(settings.compression)
    || !tilt(settings.bass) || !tilt(settings.treble) || !Object.hasOwn(widths, String(settings.width))) {
    throw fail('master.settings');
  }
  return settings;
}

// The filters that shape the sound, before any gain: preset tone, the user's bass and treble, compressor, width.
export function toneChain(settings) {
  const preset = presets[settings.preset], filters = [];
  for (const [kind, frequency, gain, q] of preset.tone) {
    filters.push(kind === 'highpass' ? `highpass=f=${frequency}:poles=2` : `${kind}=f=${frequency}:t=q:w=${q}:g=${gain}`);
  }
  if (settings.bass) filters.push(`lowshelf=f=100:t=q:w=0.7:g=${number(settings.bass)}`);
  if (settings.treble) filters.push(`highshelf=f=8000:t=q:w=0.7:g=${number(settings.treble)}`);
  const squeeze = compressors[settings.compression === 'preset' ? preset.compression : settings.compression];
  if (squeeze) {
    filters.push(`acompressor=threshold=${number(linear(squeeze.threshold))}:ratio=${squeeze.ratio}:attack=${squeeze.attack}:release=${squeeze.release}:knee=6:makeup=1`);
  }
  const width = widths[settings.width];
  if (width) filters.push(`extrastereo=m=${width}:c=false`);
  return filters;
}

// Gain, then the limiter. It works at four times the sample rate so that peaks between samples are seen too.
export function finishChain(gain, limit, rate) {
  return [
    `volume=${number(gain)}dB`, 'aresample=192000',
    `alimiter=level_in=1:level_out=1:limit=${number(linear(limit))}:attack=5:release=60:asc=true:level=false:latency=true`,
    `aresample=${rate}`
  ];
}

function run(args, signal) {
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpeg, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true, signal });
    let text = '';
    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', chunk => { text = (text + chunk).slice(-6000); });
    proc.once('error', reject);
    proc.once('close', code => code === 0 ? resolve(text) : reject(new Error(text.trim().split('\n').pop() || 'FFmpeg stopped.')));
  });
}

// What the EBU R128 meters printed at the end, one report per measuring point, in the order the points appear
// in the filter graph. (The loudnorm filter measures the same things five times more slowly.)
function reports(text) {
  const found = [...text.matchAll(/\[Parsed_ebur128_(\d+) @ [^\]]*\] Summary:([\s\S]*?)(?=\[Parsed_ebur128_\d+ @|$)/g)]
    .map(match => [Number(match[1]), match[2]]).sort((one, other) => one[0] - other[0]);
  return found.map(([, summary]) => {
    const value = pattern => Number(pattern.exec(summary)?.[1]);
    const point = { loudness: value(/\bI:\s+(-?[\d.]+) LUFS/), peak: value(/\bPeak:\s+(-?[\d.]+) dBFS/), range: value(/\bLRA:\s+(-?[\d.]+) LU/) };
    if (!(point.loudness > -69) || !Number.isFinite(point.peak)) throw fail('master.silent', 422);
    return point;
  });
}
const probe = 'ebur128=peak=true:framelog=verbose';

// Loudness of a file after each of the given filter chains, in one pass (EBU R128): integrated loudness in LUFS,
// true peak in dBTP, loudness range in LU. Also the file's sample rate.
export async function measure(file, chains = [[]], signal) {
  const graph = [`[0:a:0]asplit=${chains.length}${chains.map((chain, index) => `[s${index}]`).join('')}`,
    ...chains.map((chain, index) => `[s${index}]${[...chain, probe].join(',')}[m${index}]`)].join(';');
  const text = await run(['-hide_banner', '-nostdin', '-i', file, '-filter_complex', graph,
    ...chains.flatMap((chain, index) => ['-map', `[m${index}]`, '-f', 'null', '-'])], signal);
  const found = reports(text);
  if (found.length !== chains.length) throw fail('master.silent', 422);
  return { points: found, rate: Number(/Audio: [^\n]*?(\d+) Hz/.exec(text)?.[1]) || 48000 };
}

// Makes the master of `source` in `output` (FLAC, 24 bit). Returns the facts: before and after, the gain used.
export async function render({ source, output, settings, signal }) {
  const tone = toneChain(settings);
  const { points: [before, shaped = before], rate } = await measure(source, tone.length ? [[], tone] : [[]], signal);
  let gain = settings.loudness - shaped.loudness, limit = settings.ceiling - 0.2, after, passes = 0;
  for (;;) {
    passes++;
    // The file is written and measured in the same pass.
    const graph = `[0:a:0]${[...tone, ...finishChain(gain, limit, rate)].join(',')},asplit[o][m];[m]${probe}[n]`;
    [after] = reports(await run(['-hide_banner', '-nostdin', '-y', '-i', source, '-filter_complex', graph,
      '-map', '[o]', '-map_metadata', '-1', '-c:a', 'flac', '-sample_fmt', 's32', output, '-map', '[n]', '-f', 'null', '-'], signal));
    if (!after) throw fail('master.silent', 422);
    // The limiter takes some loudness away when it works, and a peak can slip between samples: correct and redo.
    const short = settings.loudness - after.loudness, over = after.peak - settings.ceiling;
    if (passes >= 3 || (Math.abs(short) <= 0.3 && over <= 0.05)) break;
    if (Math.abs(short) > 0.3) gain += short;
    if (over > 0.05) limit -= over + 0.1;
  }
  // How far the loudest peaks were pushed into the limiter: above about 6 dB the sound gets audibly denser.
  const pushed = Math.max(0, shaped.peak + gain - settings.ceiling);
  return { before, after, rate, gain: number(gain), pushed: number(pushed), passes };
}

// ---- the masters kept on disk ----
const valid = id => /^[a-f0-9]{32}$/.test(id);
const folder = dir => join(dir, 'masters');
const audioFile = (dir, id) => join(folder(dir), id + '.flac');
const factsFile = (dir, id) => join(folder(dir), id + '.json');

export async function masterFacts(dir, id) {
  if (!valid(id)) throw fail('master.song');
  try {
    const facts = JSON.parse(await readFile(factsFile(dir, id), 'utf8'));
    return (await stat(audioFile(dir, id))).isFile() ? facts : null;
  } catch {
    return null;
  }
}

// The songs that have a master.
export async function masterIds(dir) {
  const names = await readdir(folder(dir)).catch(() => []);
  return names.filter(name => name.endsWith('.json') && valid(name.slice(0, -5)) && names.includes(name.slice(0, -5) + '.flac')).map(name => name.slice(0, -5));
}

let busy = false;
// Makes (or remakes) the master of a song. fetchSource(file, signal) writes the song's lossless audio into file.
export async function makeMaster({ dir, id, input, fetchSource, signal }) {
  if (!valid(id)) throw fail('master.song');
  const settings = readSettings(input);
  if (busy) throw fail('master.busy', 409);
  busy = true;
  let temp;
  try {
    await mkdir(folder(dir), { recursive: true });
    temp = await mkdtemp(join(folder(dir), '.work-'));
    const source = join(temp, 'source.flac'), output = join(temp, 'master.flac');
    await fetchSource(source, signal);
    const result = await render({ source, output, settings, signal });
    const facts = { settings, ...result, bytes: (await stat(output)).size, made: Date.now() };
    await rename(output, audioFile(dir, id));
    await writeFile(factsFile(dir, id), JSON.stringify(facts));
    return facts;
  } catch (error) {
    if (signal?.aborted || error.status) throw error;
    console.error('Mastering:', error.message);
    throw fail('master.failed', 500, error.message);
  } finally {
    if (temp) await rm(temp, { recursive: true, force: true }).catch(() => {});
    busy = false;
  }
}

export async function removeMaster(dir, id) {
  if (!valid(id)) throw fail('master.song');
  await Promise.all([audioFile(dir, id), factsFile(dir, id)].map(file => rm(file, { force: true })));
}

// Sends the master for listening: FLAC, with byte ranges so that the player can jump.
export async function sendMaster({ dir, id, req, res }) {
  if (!await masterFacts(dir, id)) throw fail('master.missing', 404);
  const file = audioFile(dir, id), { size } = await stat(file);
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

const exports_ = {
  flac: { type: 'audio/flac', args: ['-c:a', 'copy'], cover: true },
  mp3: { type: 'audio/mpeg', args: ['-c:a', 'libmp3lame', '-b:a', '320k', '-id3v2_version', '3'], cover: true },
  wav: { type: 'audio/wav', args: ['-c:a', 'pcm_s24le'], cover: false }
};
// Sends the master as a download in the chosen format, with the song's title and the project's tags and cover.
export async function exportMaster({ dir, id, format, title, tags, disposition, res, signal }) {
  const choice = exports_[format];
  if (!choice) throw fail('master.format');
  if (!await masterFacts(dir, id)) throw fail('master.missing', 404);
  const temp = await mkdtemp(join(folder(dir), '.export-'));
  try {
    const output = join(temp, 'master.' + format);
    const args = ['-hide_banner', '-nostdin', '-loglevel', 'error', '-i', audioFile(dir, id)];
    const picture = choice.cover && tags?.cover ? join(temp, tags.cover_type === 'image/png' ? 'cover.png' : 'cover.jpg') : null;
    if (picture) {
      await writeFile(picture, tags.cover);
      args.push('-i', picture);
    }
    args.push('-map', '0:a:0', ...choice.args, '-metadata', 'title=' + title);
    if (tags?.artist) args.push('-metadata', 'artist=' + tags.artist);
    if (tags?.album) args.push('-metadata', 'album=' + tags.album);
    if (picture) {
      args.push('-map', '1:v:0', '-c:v', 'copy', '-disposition:v:0', 'attached_pic',
        '-metadata:s:v:0', 'title=Album cover', '-metadata:s:v:0', 'comment=Cover (front)');
    }
    await run([...args, output], signal);
    const { size } = await stat(output);
    res.writeHead(200, { 'Content-Type': choice.type, 'Content-Length': size, 'Content-Disposition': disposition, 'Cache-Control': 'no-store' });
    await pipeline(createReadStream(output), res, { signal });
  } finally {
    await rm(temp, { recursive: true, force: true }).catch(() => {});
  }
}
