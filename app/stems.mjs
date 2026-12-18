// Stems: a song split into separate tracks, with one of two models.
//   Demucs (MIT licence): voice, drums, bass and everything else.
//   DeFormer (Meta FAIR, CC BY-NC 4.0: non-commercial use only): twelve instruments, plus what none of them takes.
//
// Neither is part of the engine or installed into it. The first time, the studio downloads the model's files into a
// folder of its own (.engine/stems for Demucs, .engine/deformer for DeFormer), checks each against the size and
// checksum written here, and runs stems.py or deformer_stems.py with the engine's Python, which already has torch:
// those scripts add the folder to their import path, so nothing in the engine's environment changes. Demucs works on
// the processor; DeFormer on the graphics card, which the music engine lends it (turned off) when there is no room.
//
// The stems of a song live in <studio data>/stems/<song>/: one 24-bit FLAC file per track and facts.json.
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { appDir } from './engine.mjs';
import { engineEnvironment } from './lora-runtime.mjs';
import { fail, localize, note } from './messages.mjs';

const ffmpeg = process.env.FREQUENZA_FFMPEG || 'ffmpeg';
const windows = process.platform === 'win32';

// Every track either model can make, in the order the page shows them (their names are in the page's text tables).
export const stemOrder = ['vocals', 'drums', 'bass', 'other', 'e_guitar', 'ac_guitar', 'piano', 'keys', 'strings', 'wind',
  'pitched_perc', 'sitar', 'sfx', 'rest'];
const order = stemOrder.slice(0, 4);   // Demucs, and every song split before DeFormer arrived
const tracksOf = facts => Array.isArray(facts?.stems) && facts.stems.length && facts.stems.every(name => stemOrder.includes(name))
  ? facts.stems : order;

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

// DeFormer: only the files that separate (the network and its loader, no training code), from one fixed version of
// the authors' repository, and the DeFormer-M model from one fixed version of theirs on Hugging Face.
export const deformerDir = process.env.FREQUENZA_DEFORMER_KIT || join(appDir, '.engine', 'deformer');
const code = 'https://raw.githubusercontent.com/facebookresearch/DeFormer/5adac7a7b51dab825457565a207fcfaae3d838cd/';
const codeFile = (file, bytes, sha256) => ({ file: 'code/' + file, bytes, sha256, url: code + file });
export const deformerParts = [
  codeFile('LICENSE', 19337, '1b0556efdc7e72b17b706c041002c6cdc1e0aa257f5e5676ea0f887b2f0854ec'),
  codeFile('deformer/__init__.py', 1129, '554f0d9e1a6dd15b04e5e0d35779d46bae0ba8852b0b430e9a8b032079a14863'),
  codeFile('deformer/inference.py', 7398, '1839de9bf862427d175b2c88853d9eaaec8729d169bf59d17fafb17dbee784d1'),
  codeFile('deformer/model/__init__.py', 433, 'e24ae6a9c90508aa5645617413bc29964c8ddbd36c34aec653598fdfff3b3b26'),
  codeFile('deformer/model/deformer.py', 10968, 'e4e575d8d096bbd3f0b94f3a649c2fb51c6a4da7a58e7f9dac36cec4bde25bf6'),
  codeFile('deformer/model/blocks.py', 7480, 'c54d0f99d6a840efecd2193df3fcd00cae3a908691a28bf823534f978f160288'),
  codeFile('deformer/model/layers.py', 6567, 'd99000a01507137754b5301ccdd1581714fd31c1e869dd679d1b3e042498423b'),
  codeFile('deformer/model/sparse.py', 6788, 'bc08abcebc98ff9f89b0967b67b85df05e4bcb627c4a32a97317a367ebac715f'),
  {
    file: 'deformer_m.pt', bytes: 610106807,
    url: 'https://huggingface.co/facebook/DeFormer/resolve/83902a636e70ac95decf9f8a9c9d1e02f7027bb1/deformer_m.pt',
    sha256: '71e7349625f591af13ecfb2a6dee3411f80609be7066bb278826ef0952d6f7ae'
  }
];

// The two models: where their files go, what must be there once they are ready, and the script that runs them.
const models = {
  demucs: {
    label: 'Demucs', parts: kitParts, dir: kitDir, script: join(appDir, 'stems.py'),
    present: kit => [join(kit, 'packages', 'demucs', 'apply.py'), join(kit, 'packages', 'julius', '__init__.py')],
    args: kit => ['--kit', join(kit, 'packages'), '--model', join(kit, kitParts.at(-1).file)]
  },
  deformer: {
    label: 'DeFormer', parts: deformerParts, dir: deformerDir, script: join(appDir, 'deformer_stems.py'),
    present: kit => [join(kit, 'code', 'deformer', 'inference.py')],
    args: kit => ['--code', join(kit, 'code'), '--model', join(kit, 'deformer_m.pt')]
  }
};
export const modelNames = Object.fromEntries(Object.entries(models).map(([key, model]) => [key, model.label]));
const pick = name => {
  const model = models[name || 'demucs'];
  if (!model || !Object.hasOwn(models, name || 'demucs')) throw fail('stems.model');
  return model;
};
const totalBytes = model => model.parts.reduce((sum, part) => sum + part.bytes, 0);
const signatureOf = model => JSON.stringify(model.parts.map(part => part.sha256));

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

const fetching = {};   // model -> { done, total } while its files download
const fetchError = {};
async function statusOf(name, kit) {
  const model = pick(name);
  const ready = await readFile(join(kit, 'kit.json'), 'utf8').catch(() => '') === signatureOf(model);
  const download = fetching[name];
  return { ready, bytes: totalBytes(model), download: download && { ...download }, error: ready ? '' : fetchError[name] || '' };
}
export const kitStatus = (kit = kitDir) => statusOf('demucs', kit);
export const deformerStatus = (kit = deformerDir) => statusOf('deformer', kit);
export const kitsStatus = async () => ({ demucs: await kitStatus(), deformer: await deformerStatus() });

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
  await mkdir(dirname(file), { recursive: true });
  await pipeline(Readable.fromWeb(response.body), meter, createWriteStream(file + '.part'), { signal });
  if (size !== part.bytes || hash.digest('hex') !== part.sha256) {
    await rm(file + '.part', { force: true });
    throw new Error(part.file + ' does not match the expected file (different size or checksum): not used');
  }
  await rename(file + '.part', file);
}

// Downloads what is missing of a model, checks it and unpacks what needs unpacking. Returns at once; follow it with
// kitStatus() / deformerStatus(). A file already there with the right checksum is not downloaded again.
export function prepareKit(kit = kitDir, name = 'demucs') {
  const model = pick(name);
  if (fetching[name]) return;
  const progress = fetching[name] = { done: 0, total: totalBytes(model) };
  fetchError[name] = '';
  (async () => {
    // only Demucs needs Python while downloading, to unpack its two packages
    const python = model.parts.some(part => part.unpack) ? await enginePython() : null;
    if (model.parts.some(part => part.unpack) && !python) throw new Error('the Python of the engine was not found: start the engine at least once');
    await mkdir(kit, { recursive: true });
    await rm(join(kit, 'kit.json'), { force: true });
    const signal = AbortSignal.timeout(3_600_000);
    for (const part of model.parts) {
      const file = join(kit, part.file);
      if (await matches(file, part)) progress.done += part.bytes;
      else await download(part, file, bytes => { progress.done += bytes; }, signal);
    }
    // A wheel is a zip of Python files: both of Demucs's are pure Python, so unpacking them is all the installing
    // they need.
    if (model.parts.some(part => part.unpack)) {
      await rm(join(kit, 'packages'), { recursive: true, force: true });
      for (const part of model.parts.filter(item => item.unpack)) {
        await promisify(execFile)(python, ['-I', '-c', 'import sys, zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])',
          join(kit, part.file), join(kit, 'packages')], { windowsHide: true, timeout: 120000 });
      }
    }
    for (const file of model.present(kit)) await stat(file);
    await writeFile(join(kit, 'kit.json'), signatureOf(model));
  })().catch(error => {
    fetchError[name] = note('stems.download', error.message);
    console.error('Stems, download ' + model.label + ':', error.message);
  }).finally(() => { delete fetching[name]; });
}
export const prepareDeformer = (kit = deformerDir) => prepareKit(kit, 'deformer');

// ---- the stems of a song ----
const valid = id => /^[a-f0-9]{32}$/.test(id);
const folder = dir => join(dir, 'stems');
const songFolder = (dir, id) => join(folder(dir), id);

export async function stemFacts(dir, id) {
  if (!valid(id)) return null;
  try {
    const facts = JSON.parse(await readFile(join(songFolder(dir, id), 'facts.json'), 'utf8'));
    await Promise.all(tracksOf(facts).map(name => stat(join(songFolder(dir, id), name + '.flac'))));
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

let job = null;      // { id, model, stage, progress, child, stopped, holds } while a song is being split
let failed = null;   // { id, error } of the last one that did not work
export const jobStatus = id => ({
  job: job && (!id || job.id === id) ? { id: job.id, model: job.model, stage: job.stage, progress: job.progress } : null,
  busy: job ? job.id : null,
  error: failed && failed.id === id ? failed.error : ''
});

function separate({ python, model, kit, source, output, threads, device, onProgress, hold }) {
  return new Promise((resolve, reject) => {
    const args = ['-I', model.script, ...model.args(kit), '--input', source, '--output', output];
    if (threads) args.push('--threads', String(threads));
    if (device) args.push('--device', device);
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
    const timer = setTimeout(() => child.kill(), 10_800_000);   // three hours: DeFormer one track at a time on a smaller card
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('close', code => {
      clearTimeout(timer);
      if (code === 0 && done) return resolve(done);
      if (/^silent\s*$/m.test(errors)) return reject(fail('stems.silent', 422));
      if (/^memory\s*$/m.test(errors)) return reject(fail('stems.out-of-memory', 507));
      reject(new Error(errors.trim().split('\n').at(-1) || 'the program closed with code ' + code));
    });
  });
}

// Splits a file into its stems inside output (a folder). For the tests and for makeStems.
export async function splitFile({ source, output, threads, device, onProgress, kit, model: name = 'demucs', hold }) {
  const model = pick(name), folder = kit || model.dir;
  const python = await enginePython();
  if (!python) throw fail('stems.python', 503);
  if (!(await statusOf(name, folder)).ready) throw fail('stems.kit', 409, model.label);
  return separate({ python, model, kit: folder, source, output, threads, device, onProgress, hold });
}

// DeFormer works on the graphics card. With this much free it decodes four tracks at a time (measured on an RTX 4090:
// 13.8 GB at most for the model, plus what CUDA itself takes): below it, the studio turns the engine off if it can.
export const deformerNeeds = 15.5;
// With less, deformer_stems.py decodes two tracks at a time or one, more slowly; this is the least it is started with
// (an estimate, not measured: one track at a time should take about 10 GB).
export const deformerLeast = 10;
// Is the music engine off because DeFormer is using its memory?
export const holdsEngine = () => Boolean(job?.holds);
const pause = ms => new Promise(done => setTimeout(done, ms));
const round = value => Number(value.toFixed(1));   // 8.5, shown as 8,5 in Italian
const shortage = free => fail('stems.shortage', 409, deformerLeast, round(free));

// Starts splitting a song and returns at once: follow it with jobStatus(id), then read stemFacts().
// fetchSource(file, signal) writes the song's lossless audio into file. For DeFormer, `gpu` is what the server lends:
//   { memory(): { free, total } in GB or null, training(): trainings in progress, other(): another job on the card,
//     on(): is the engine it manages running?, busy(): is a song being made?, off(), back() }
// When the card is short of memory, the engine is turned off after the song's audio has been read, and on again at
// the end, whatever happened.
export async function makeStems({ dir, id, fetchSource, model: name = 'demucs', gpu }) {
  if (!valid(id)) throw fail('stems.song');
  const model = pick(name);
  if (job) throw job.id === id ? fail('stems.busy-same', 409) : fail('stems.busy', 409);
  if (!(await statusOf(name, model.dir)).ready) throw fail('stems.kit', 409, model.label);
  if (!await enginePython()) throw fail('stems.python', 503);
  let short = false;
  if (name === 'deformer') {
    if (!gpu) throw fail('stems.gpu-none', 503);
    const memory = await gpu.memory();
    if (!memory) throw fail('stems.no-nvidia', 503);
    if (memory.total < deformerLeast) throw fail('stems.gpu-small', 409, round(memory.total), deformerLeast);
    // a training holds the same card for hours: a second program on it could make it run out of memory and fail
    const training = await gpu.training();
    if (training.length) throw fail('stems.training', 409, training.join(', '));
    const other = await gpu.other();
    if (other) throw fail(other, 409);
    short = memory.free < deformerNeeds;
    // with the engine already off there is nothing to free: it goes ahead with smaller groups, if there is room
    if (short && !gpu.on()) {
      if (memory.free < deformerLeast) throw shortage(memory.free);
      short = false;
    }
    if (short && await gpu.busy()) throw fail('stems.engine-busy', 409);
  }
  if (job) throw fail('stems.busy', 409);
  const mine = job = { id, model: name, stage: 'audio', progress: 0, child: null, stopped: false, holds: false };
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
      if (short) {
        mine.stage = 'engine';
        mine.holds = true;
        await gpu.off();
        let memory;
        // the driver takes a moment to give the memory back
        for (let tries = 0; tries < 20 && !mine.stopped; tries++) {
          memory = await gpu.memory();
          if (!memory || memory.free >= deformerNeeds) break;
          await pause(750);
        }
        if (mine.stopped) throw fail('stems.cancelled', 499);
        if (memory && memory.free < deformerLeast) throw shortage(memory.free);
      }
      mine.stage = 'separating';
      const result = await splitFile({
        source, output, model: name,
        hold: child => { mine.child = child; },
        onProgress: share => { mine.progress = 0.02 + 0.98 * share; }
      });
      if (mine.stopped) throw fail('stems.cancelled', 499);
      const tracks = tracksOf(result);
      const sizes = await Promise.all(tracks.map(track => stat(join(output, track + '.flac'))));
      await writeFile(join(output, 'facts.json'), JSON.stringify({
        model: name, ...result, stems: tracks, bytes: sizes.reduce((sum, item) => sum + item.size, 0), made: Date.now()
      }));
      await rm(songFolder(dir, id), { recursive: true, force: true });
      await rename(output, songFolder(dir, id));
    } catch (error) {
      if (!mine.stopped) {
        if (!error.status) console.error('Stems:', error.message);
        failed = { id, error: error.status ? error : note('stems.failed', error.message) };
      }
    } finally {
      if (temp) await rm(temp, { recursive: true, force: true }).catch(() => {});
      if (mine.holds) {
        mine.stage = 'engine-back';
        mine.holds = false;
        await Promise.resolve(gpu.back()).catch(error => console.error('Stems:', error.message));
      }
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
  const facts = await stemFacts(dir, id);
  if (!facts || !tracksOf(facts).includes(name)) throw fail('stems.missing', 404);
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
  const facts = await stemFacts(dir, id), tracks = tracksOf(facts);
  // the song without the voice: every other track (with DeFormer, "the rest" too)
  const parts = !facts ? null : tracks.includes(name) ? [name] : name === 'instrumental' ? tracks.filter(track => track !== 'vocals') : null;
  if (!parts || !facts) throw fail('stems.missing', 404);
  const temp = await mkdtemp(join(folder(dir), '.export-'));
  try {
    const output = join(temp, 'stem.' + format);
    const args = ['-hide_banner', '-nostdin', '-loglevel', 'error'];
    for (const part of parts) args.push('-i', join(songFolder(dir, id), part + '.flac'));
    if (parts.length > 1) {
      // The stems are added as they are. Only if their sum would go over full scale it is turned down, all of it.
      // Not with amix: in FFmpeg 6 it treats the last second or so wrongly (the inputs seem to end early) even with
      // normalize=0. amerge puts the stereo tracks side by side and pan adds the left and the right channels up.
      const peak = Number(facts.peaks?.[name]) || 0, gain = peak > 0.99 ? 0.99 / peak : 1;
      const side = first => parts.map((_, index) => 'c' + (2 * index + first)).join('+');
      args.push('-filter_complex', `amerge=inputs=${parts.length},pan=stereo|c0=${side(0)}|c1=${side(1)}`
        + (gain < 1 ? ',volume=' + gain.toFixed(5) : '') + '[mix]', '-map', '[mix]', '-ar', String(facts.rate));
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

// node stems.mjs --download deformer|demucs: downloads a model the way the window does (install.js uses it, so that
// DeFormer is there from the start on computers with an NVIDIA card). A failure does not stop the installation: the
// window can download it later.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const index = process.argv.indexOf('--download'), name = process.argv[index + 1];
  if (index === -1 || !models[name]) {
    console.error('Usage: node stems.mjs --download ' + Object.keys(models).join('|'));
    process.exitCode = 2;
  } else {
    const model = pick(name);
    if ((await statusOf(name, model.dir)).ready) console.log(model.label + ' is already downloaded in ' + model.dir + '.');
    else {
      console.log('Downloading ' + model.label + ' (' + Math.round(totalBytes(model) / 1048576) + ' MB) into ' + model.dir + '…');
      prepareKit(model.dir, name);
      let shown = -1, status;
      while ((status = await statusOf(name, model.dir)).download) {
        const share = Math.floor(status.download.done / status.download.total * 20) * 5;
        if (share !== shown) console.log(share + '%');
        shown = share;
        await new Promise(done => setTimeout(done, 1000));
      }
      if (status.ready) console.log(model.label + ' is ready.');
      else console.log(localize('en', status.error || note('stems.download', 'unknown error')) + ' It can be downloaded later from the Separate tracks window.');
    }
  }
}
