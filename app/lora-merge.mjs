// Builds a copy of a part of the ACE Music V1 Flash model with a LoRA merged in, in plain Node.
// W' = W + B·A · (alpha / rank) · strength, for every A/B pair of the LoRA file. Two layouts are read:
// - language model: "<layer>/<module>/A|B" changes model.language_model.layers.<layer>.<module>.weight of lm/model.safetensors;
// - DiT (metadata target: dit): "<tensor name>.A|.B" changes that tensor of dit/weights.safetensors.
// The model file is copied once and only the touched tensors are rewritten in place, on a few threads.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { open, cp, copyFile, mkdir, rename, rm, stat, statfs } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { fail } from './messages.mjs';

const headerLimit = 100 * 1024 * 1024;
const bytesPer = { F32: 4, F16: 2, BF16: 2 };

export async function readHeader(file) {
  const handle = await open(file, 'r');
  try {
    const first = Buffer.alloc(8);
    await handle.read(first, 0, 8, 0);
    const length = Number(first.readBigUInt64LE());
    if (!(length >= 2 && length <= headerLimit)) throw new Error('header');
    const text = Buffer.alloc(length);
    await handle.read(text, 0, length, 8);
    return { json: JSON.parse(text.toString('utf8')), start: 8 + length };
  } finally {
    await handle.close();
  }
}

function tensor(entry, start) {
  const [rows, cols] = entry.shape;
  const bytes = rows * cols * bytesPer[entry.dtype];
  if (entry.shape.length !== 2 || !(bytes > 0) || entry.data_offsets[1] - entry.data_offsets[0] !== bytes) return null;
  return { dtype: entry.dtype, rows, cols, at: start + entry.data_offsets[0], bytes };
}

// Pairs every LoRA matrix with the weight it changes and checks that the shapes agree.
export async function mergePlan(loraFile, modelFile) {
  const lora = await readHeader(loraFile).catch(() => { throw fail('lora.invalid'); });
  const model = await readHeader(modelFile).catch(() => { throw fail('lora.base', 404, modelFile); });
  const meta = lora.json.__metadata__ || {};
  const rank = Number(meta.rank), alpha = Number(meta.alpha);
  if (!(rank > 0) || !(alpha > 0)) throw fail('lora.format');
  const dit = meta.target === 'dit', mark = dit ? '.' : '/';
  const jobs = [];
  for (const key of Object.keys(lora.json).filter(name => name !== '__metadata__' && name.endsWith(mark + 'A')).sort()) {
    const stem = key.slice(0, -2);
    let target = stem;
    if (!dit) {
      const [layer, ...path] = stem.split('/');
      target = 'model.language_model.layers.' + layer + '.' + path.join('.') + '.weight';
    }
    const a = lora.json[key], b = lora.json[stem + mark + 'B'], base = model.json[target];
    if (!b || !base || !bytesPer[a.dtype] || !bytesPer[b.dtype] || !['BF16', 'F32'].includes(base.dtype)) throw fail('lora.mismatch', 400, target);
    const ta = tensor(a, lora.start), tb = tensor(b, lora.start), tw = tensor(base, model.start);
    if (!ta || !tb || !tw || ta.rows !== tb.cols || tw.rows !== tb.rows || tw.cols !== ta.cols) throw fail('lora.mismatch', 400, target);
    jobs.push({ target, a: ta, b: tb, w: tw });
  }
  if (!jobs.length) throw fail('lora.empty');
  return { jobs, factor: alpha / rank };
}

async function readTensor(handle, info) {
  const raw = new ArrayBuffer(info.bytes);
  const { bytesRead } = await handle.read(Buffer.from(raw), 0, info.bytes, info.at);
  if (bytesRead !== info.bytes) throw new Error('short read');
  return raw;
}

function toFloat32(raw, dtype) {
  if (dtype === 'F32') return new Float32Array(raw);
  const half = new Uint16Array(raw);
  const out = new Float32Array(half.length);
  if (dtype === 'BF16') {
    const bits = new Uint32Array(out.buffer);
    for (let i = 0; i < half.length; i++) bits[i] = half[i] << 16;
    return out;
  }
  for (let i = 0; i < half.length; i++) {
    const h = half[i], exponent = (h >> 10) & 31, fraction = h & 1023;
    const value = exponent === 0 ? fraction * 2 ** -24 : exponent === 31 ? (fraction ? NaN : Infinity) : (1 + fraction / 1024) * 2 ** (exponent - 15);
    out[i] = h & 0x8000 ? -value : value;
  }
  return out;
}

// Adds B·A·factor to the weight, row by row, and rounds back to the weight's own precision.
function fuse(raw, job, A, B, factor) {
  const { rows, cols } = job.w, rank = job.a.rows;
  const sum = new Float64Array(cols);
  const one = new Float32Array(1), bits = new Uint32Array(one.buffer);
  const wide = job.w.dtype === 'F32' ? new Float32Array(raw) : null;
  const half = wide ? null : new Uint16Array(raw);
  for (let i = 0; i < rows; i++) {
    sum.fill(0);
    for (let k = 0; k < rank; k++) {
      const b = B[i * rank + k];
      if (b === 0) continue;
      const row = k * cols;
      for (let j = 0; j < cols; j++) sum[j] += b * A[row + j];
    }
    const at = i * cols;
    if (wide) {
      for (let j = 0; j < cols; j++) {
        const value = Math.fround(wide[at + j] + sum[j] * factor);
        if (!Number.isFinite(value)) return false;
        wide[at + j] = value;
      }
    } else {
      for (let j = 0; j < cols; j++) {
        bits[0] = half[at + j] << 16;
        one[0] = one[0] + sum[j] * factor;
        if ((bits[0] & 0x7f800000) === 0x7f800000) return false;
        const rounded = (bits[0] + 0x7fff + ((bits[0] >>> 16) & 1)) >>> 16;   // nearest, ties to even
        if ((rounded & 0x7f80) === 0x7f80) return false;
        half[at + j] = rounded;
      }
    }
  }
  return true;
}

async function work({ modelFile, loraFile, jobs, factor }) {
  const model = await open(modelFile, 'r+');
  const lora = await open(loraFile, 'r');
  try {
    for (const job of jobs) {
      const A = toFloat32(await readTensor(lora, job.a), job.a.dtype);
      const B = toFloat32(await readTensor(lora, job.b), job.b.dtype);
      const raw = await readTensor(model, job.w);
      if (!fuse(raw, job, A, B, factor)) return { key: 'lora.nonfinite', args: [job.target] };
      await model.write(Buffer.from(raw), 0, job.w.bytes, job.w.at);
    }
    await model.sync();
    return {};
  } finally {
    await model.close();
    await lora.close();
  }
}

if (!isMainThread && workerData?.loraMerge) {
  work(workerData.loraMerge).then(result => parentPort.postMessage(result), error => parentPort.postMessage({ error: error.message }));
}

function runWorker(task) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { loraMerge: task } });
    worker.once('message', result => {
      if (result.key) reject(fail(result.key, 400, ...result.args));
      else if (result.error) reject(new Error(result.error));
      else resolve();
    });
    worker.once('error', reject);
    worker.once('exit', code => { if (code !== 0) reject(new Error('worker ' + code)); });
  });
}

// baseDir: the folder of the model to copy (lm, or dit with file 'weights.safetensors'). dest: the folder to build
// (replaced). strength: 1 is the LoRA as trained.
export async function mergeLora({ baseDir, loraFile, dest, strength, threads, file = 'model.safetensors' }) {
  const source = join(baseDir, file);
  const size = await stat(source).then(item => item.size, () => { throw fail('lora.base', 404, source); });
  const { jobs, factor } = await mergePlan(loraFile, source);
  await rm(dest, { recursive: true, force: true });
  await mkdir(dest, { recursive: true });
  const started = Date.now();
  try {
    const free = await statfs(dest).then(info => info.bavail * info.bsize, () => Infinity);
    if (free < size + 64 * 1024 * 1024) throw fail('lora.disk', 507, (size / 1e9).toFixed(1));
    await cp(baseDir, dest, { recursive: true, filter: path => path !== source });
    const part = join(dest, file + '.part');
    await copyFile(source, part);
    // Spread the matrices over the threads, largest first, so they finish together.
    const count = Math.max(1, Math.min(threads || Math.min(8, availableParallelism() - 1), jobs.length));
    const groups = Array.from({ length: count }, () => ({ cost: 0, jobs: [] }));
    for (const job of [...jobs].sort((x, y) => y.w.bytes - x.w.bytes)) {
      const group = groups.reduce((least, next) => next.cost < least.cost ? next : least);
      group.jobs.push(job);
      group.cost += job.w.bytes;
    }
    await Promise.all(groups.map(group => runWorker({ modelFile: part, loraFile, jobs: group.jobs, factor: factor * strength })));
    await rename(part, join(dest, file));
  } catch (error) {
    await rm(dest, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
  return { matrices: jobs.length, seconds: (Date.now() - started) / 1000 };
}
