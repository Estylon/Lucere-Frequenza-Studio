// Stems: a song split into voice, drums, bass and everything else, with Demucs (MIT licence).
//
// Demucs is not part of the engine and is not installed into it. The first time, the studio downloads three files
// into .engine/stems (two small Python packages from PyPI and the htdemucs model from Meta's server), checks each
// against the checksum written here, and unpacks the packages into a folder of its own. stems.py then runs with
// the engine's Python, which already has torch, and adds that folder to its import path: nothing in the engine's
// environment changes. It works on the processor: the graphics card stays with the music engine.
//
// The stems of a song live in <studio data>/stems/<song>/: four 24-bit FLAC files and facts.json.
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { appDir } from './engine.mjs';
import { engineEnvironment } from './lora-runtime.mjs';
import { fail, note } from './messages.mjs';

const ffmpeg = process.env.FREQUENZA_FFMPEG || 'ffmpeg';
const windows = process.platform === 'win32';
const script = join(appDir, 'stems.py');

// The four stems, in the order the page shows them (their names are in the page's text tables), and the mixes of
// stems that can be downloaded.
export const stemOrder = ['vocals', 'drums', 'bass', 'other'];
const mixes = { instrumental: ['drums', 'bass', 'other'] };
const order = stemOrder;

// ---- what gets downloaded, once ----
export const kitDir = process.env.FREQUENZA_STEMS_KIT || join(appDir, '.engine', 'stems');
export const kitParts = [
  {
    file: 'demucs-4.1.0-py3-none-any.whl', bytes: 100567, unpack: true,
    url: 'https://files.pythonhosted.org/packages/68/93/6f338f3f5c53522406dc32cd3b8a59abde20ac80d33604aa9dc8c82450e5/demucs-4.1.0-py3-none-any.whl',
    sha256: '4916a804702033ce934a6cdfa7e38dde03f7a7a6e85f41d0120eefe9e2966758'
  },
  {
    file: 'julius-0.2.8-py3-none-any.whl', bytes: 21819, unpack: true,
    url: 'https://files.pythonhosted.org/packages/86/43/efdb0bcb07c47826fa55857cec0deb743f74cd83b6ba5ec9e413505a72e6/julius-0.2.8-py3-none-any.whl',
    sha256: '6891235cbc355e629d839f87489bff8ca46e57a0e7cc35abb909c7a2aa538c25'
  },
  {
    file: '955717e8-8726e21a.th', bytes: 84141911,
    url: 'https://dl.fbaipublicfiles.com/demucs/hybrid_transformer/955717e8-8726e21a.th',
    sha256: '8726e21a993978c7ba086d3872e7608d7d5bfca646ca4aca459ffda844faa8b4'
  }
];
const kitBytes = kitParts.reduce((sum, part) => sum + part.bytes, 0);
const signature = JSON.stringify(kitParts.map(part => part.sha256));
const packages = kit => join(kit, 'packages');
const model = kit => join(kit, kitParts.at(-1).file);

async function checksum(file) {
  const hash = createHash('sha256');
  await pipeline(createReadStream(file), hash);
  return hash.digest('hex');
}
const matches = async (file, part) => (await stat(file).catch(() => null))?.size === part.bytes && await checksum(file) === part.sha256;

// The engine's own Python: the one that has torch.
export async function enginePython() {
  const venv = await engineEnvironment().catch(() => null);
  if (!venv) return null;
  const python = windows ? join(venv, 'Scripts', 'python.exe') : join(venv, 'bin', 'python');
  return await stat(python).then(() => python, () => null);
}

let fetching = null;   // { done, total } while the kit downloads
let fetchError = '';   // or a note (key and arguments), shown in the reader's language
export async function kitStatus(kit = kitDir) {
  const ready = await readFile(join(kit, 'kit.json'), 'utf8').catch(() => '') === signature;
  return { ready, bytes: kitBytes, download: fetching && { ...fetching }, error: ready ? '' : fetchError };
}

async function download(part, file, count, signal) {
  const response = await fetch(part.url, { signal });
  if (!response.ok || !response.body) throw new Error('the server answered ' + response.status + ' for ' + part.file);
  const hash = createHash('sha256');
  let size = 0;
  const meter = new Transform({
    transform(chunk, _encoding, done) {
      size += chunk.length;
      // more than announced: stop here instead of filling the disk
      if (size > part.bytes) return done(new Error(part.file + ' is larger than expected'));
      hash.update(chunk);
      count(chunk.length);
      done(null, chunk);
    }
  });
  await pipeline(Readable.fromWeb(response.body), meter, createWriteStream(file + '.part'), { signal });
  if (size !== part.bytes || hash.digest('hex') !== part.sha256) {
    await rm(file + '.part', { force: true });
    throw new Error(part.file + ' does not match the expected file (different size or checksum): not used');
  }
  await rename(file + '.part', file);
}

// Downloads what is missing, checks it and unpacks the packages. Returns at once; follow it with kitStatus().
export function prepareKit(kit = kitDir) {
  if (fetching) return;
  fetching = { done: 0, total: kitBytes };
  fetchError = '';
  (async () => {
    const python = await enginePython();
    if (!python) throw new Error('the Python of the engine was not found: start the engine at least once');
    await mkdir(kit, { recursive: true });
    await rm(join(kit, 'kit.json'), { force: true });
    const signal = AbortSignal.timeout(1_800_000);
    for (const part of kitParts) {
      const file = join(kit, part.file);
      if (await matches(file, part)) fetching.done += part.bytes;
      else await download(part, file, bytes => { fetching.done += bytes; }, signal);
    }
    // A wheel is a zip of Python files: both are pure Python, so unpacking them is all the installing they need.
    await rm(packages(kit), { recursive: true, force: true });
    for (const part of kitParts.filter(item => item.unpack)) {
      await promisify(execFile)(python, ['-I', '-c', 'import sys, zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])',
        join(kit, part.file), packages(kit)], { windowsHide: true, timeout: 120000 });
    }
    await stat(join(packages(kit), 'demucs', 'apply.py'));
    await stat(join(packages(kit), 'julius', '__init__.py'));
    await writeFile(join(kit, 'kit.json'), signature);
  })().catch(error => {
    fetchError = note('stems.download', error.message);
    console.error('Stems, download:', error.message);
  }).finally(() => { fetching = null; });
}

// ---- the stems of a song ----
const valid = id => /^[a-f0-9]{32}$/.test(id);
const folder = dir => join(dir, 'stems');
const songFolder = (dir, id) => join(folder(dir), id);

export async function stemFacts(dir, id) {
  if (!valid(id)) return null;
  try {
    const facts = JSON.parse(await readFile(join(songFolder(dir, id), 'facts.json'), 'utf8'));
    await Promise.all(order.map(name => stat(join(songFolder(dir, id), name + '.flac'))));
    return facts;
  } catch {
    return null;
  }
}

export async function stemIds(dir) {
  const names = await readdir(folder(dir)).catch(() => []);
  const found = await Promise.all(names.filter(valid).map(async id => await stemFacts(dir, id) && id));
  return found.filter(Boolean);
}

let job = null;      // { id, progress, child, stopped } while a song is being split
let failed = null;   // { id, error } of the last one that did not work; error is a message to localize
export const jobStatus = id => ({
  job: job && (!id || job.id === id) ? { id: job.id, progress: job.progress } : null,
  busy: job ? job.id : null,
  error: failed && failed.id === id ? failed.error : ''
});

function separate({ python, kit, source, output, threads, onProgress, hold }) {
  return new Promise((resolve, reject) => {
    const args = ['-I', script, '--kit', packages(kit), '--model', model(kit), '--input', source, '--output', output];
    if (threads) args.push('--threads', String(threads));
    const child = spawn(python, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    hold?.(child);
    let done = null, errors = '';
    createInterface({ input: child.stdout }).on('line', line => {
      try {
        const message = JSON.parse(line);
        if (typeof message.progress === 'number') onProgress?.(message.progress);
        if (message.done) done = message.done;
      } catch { /* a line that is not ours */ }
    });
    child.stderr.on('data', chunk => { errors = (errors + chunk).slice(-4000); });
    const timer = setTimeout(() => child.kill(), 3_600_000);
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('close', code => {
      clearTimeout(timer);
      if (code === 0 && done) return resolve(done);
      if (/^silent\s*$/m.test(errors)) return reject(fail('stems.silent', 422));
      reject(new Error(errors.trim().split('\n').at(-1) || 'the program closed with code ' + code));
    });
  });
}

// Splits a file into the four stems inside output (a folder). For the tests and for makeStems.
export async function splitFile({ source, output, threads, onProgress, kit = kitDir, hold }) {
  const python = await enginePython();
  if (!python) throw fail('stems.python', 503);
  if (!(await kitStatus(kit)).ready) throw fail('stems.kit', 409);
  return separate({ python, kit, source, output, threads, onProgress, hold });
}

// Starts splitting a song and returns at once: follow it with jobStatus(id), then read stemFacts().
// fetchSource(file, signal) writes the song's lossless audio into file.
export async function makeStems({ dir, id, fetchSource }) {
  if (!valid(id)) throw fail('stems.song');
  if (job) throw job.id === id ? fail('stems.busy-same', 409) : fail('stems.busy', 409);
  if (!(await kitStatus()).ready) throw fail('stems.kit', 409);
  if (!await enginePython()) throw fail('stems.python', 503);
  const mine = job = { id, progress: 0, child: null, stopped: false };
  failed = null;
  (async () => {
    let temp;
    try {
      await mkdir(folder(dir), { recursive: true });
      temp = await mkdtemp(join(folder(dir), '.work-'));
      const source = join(temp, 'source.flac'), output = join(temp, 'out');
      await fetchSource(source, AbortSignal.timeout(300_000));
      if (mine.stopped) throw fail('stems.cancelled', 499);
      mine.progress = 0.02;
      const result = await splitFile({
        source, output, hold: child => { mine.child = child; },
        onProgress: share => { mine.progress = 0.02 + 0.98 * share; }
      });
      if (mine.stopped) throw fail('stems.cancelled', 499);
      const sizes = await Promise.all(order.map(name => stat(join(output, name + '.flac'))));
      await writeFile(join(output, 'facts.json'), JSON.stringify({ ...result, bytes: sizes.reduce((sum, item) => sum + item.size, 0), made: Date.now() }));
      await rm(songFolder(dir, id), { recursive: true, force: true });
      await rename(output, songFolder(dir, id));
    } catch (error) {
      if (!mine.stopped) {
        if (!error.status) console.error('Stems:', error.message);
        failed = { id, error: error.status ? error : note('stems.failed', error.message) };
      }
    } finally {
      if (temp) await rm(temp, { recursive: true, force: true }).catch(() => {});
      if (job === mine) job = null;
    }
  })();
}

export function cancelStems(id) {
  if (!job || (id && job.id !== id)) return false;
  job.stopped = true;
  job.child?.kill();
  return true;
}

export async function removeStems(dir, id) {
  if (!valid(id)) throw fail('stems.song');
  if (job?.id === id) throw fail('stems.running', 409);
  await rm(songFolder(dir, id), { recursive: true, force: true });
}

// Sends one stem for listening: FLAC, with byte ranges so that the player can jump.
export async function sendStem({ dir, id, name, req, res }) {
  if (!order.includes(name) || !await stemFacts(dir, id)) throw fail('stems.missing', 404);
  const file = join(songFolder(dir, id), name + '.flac'), { size } = await stat(file);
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

const formats = {
  flac: { type: 'audio/flac', args: ['-c:a', 'flac', '-sample_fmt', 's32', '-bits_per_raw_sample', '24'] },
  mp3: { type: 'audio/mpeg', args: ['-c:a', 'libmp3lame', '-b:a', '320k', '-id3v2_version', '3'] },
  wav: { type: 'audio/wav', args: ['-c:a', 'pcm_s24le'] }
};
// Sends one stem, or a mix of stems (name "instrumental"), as a download in the chosen format.
export async function exportStem({ dir, id, name, format, title, disposition, res, signal }) {
  const choice = formats[format];
  if (!choice) throw fail('stems.format');
  const parts = order.includes(name) ? [name] : mixes[name];
  const facts = await stemFacts(dir, id);
  if (!parts || !facts) throw fail('stems.missing', 404);
  const temp = await mkdtemp(join(folder(dir), '.export-'));
  try {
    const output = join(temp, 'stem.' + format);
    const args = ['-hide_banner', '-nostdin', '-loglevel', 'error'];
    for (const part of parts) args.push('-i', join(songFolder(dir, id), part + '.flac'));
    if (parts.length > 1) {
      // The stems are added as they are. Only if their sum would go over full scale it is turned down, all of it.
      const peak = Number(facts.peaks?.[name]) || 0, gain = peak > 0.99 ? 0.99 / peak : 1;
      args.push('-filter_complex', `amix=inputs=${parts.length}:normalize=0` + (gain < 1 ? ',volume=' + gain.toFixed(5) : '') + '[mix]', '-map', '[mix]', '-ar', String(facts.rate));
    } else if (format === 'flac') {
      args.push('-map', '0:a:0', '-c:a', 'copy');
    } else args.push('-map', '0:a:0');
    if (parts.length > 1 || format !== 'flac') args.push(...choice.args);
    args.push('-metadata', 'title=' + title);
    await promisify(execFile)(ffmpeg, [...args, output], { windowsHide: true, signal, maxBuffer: 1 << 20 });
    const { size } = await stat(output);
    res.writeHead(200, { 'Content-Type': choice.type, 'Content-Length': size, 'Content-Disposition': disposition, 'Cache-Control': 'no-store' });
    await pipeline(createReadStream(output), res, { signal });
  } finally {
    await rm(temp, { recursive: true, force: true }).catch(() => {});
  }
}
