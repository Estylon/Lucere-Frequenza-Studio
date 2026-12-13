// Load LoRA: language-model LoRAs for ACE Music V1 Flash (as made by Lucere AFV1 Trainer, the layout of the
// community LoRAs): tensors "<layer>/<module>/A|B", metadata rank, alpha and optionally trigger.
// The engine reads its weights once, at start, and cannot load a LoRA: the studio builds a copy of the
// language model with the LoRA merged in and starts the engine on that copy (serve --target).
import { readdir, mkdir, writeFile, rename, stat, open, rm, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { appDir, modelsFolder } from './engine.mjs';
import { mergeLora } from './lora-merge.mjs';
import { fail } from './messages.mjs';

const root = join(appDir, 'data', 'adapters');
const config = join(root, 'selection.json');
const sizeLimit = 700_000_000;
const valid = name => typeof name === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,59}$/.test(name)
  && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name);
const loraFile = name => join(root, name + '.safetensors');
const slotDir = slot => join(root, '.slot-' + slot);

// The choice saved for the next start, if its merged model is really there.
async function selection() {
  try {
    const saved = JSON.parse(await readFile(config, 'utf8'));
    if (valid(saved.name) && ['a', 'b'].includes(saved.slot) && saved.scale > 0 && saved.scale <= 2
        && (await stat(join(slotDir(saved.slot), 'model.safetensors'))).isFile()) return saved;
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn(error.message);
  }
  return null;
}

let current = null;   // what the running engine was started with
let busy = false;

// The trigger word of the LoRA in use goes in front of every description, unless switched off.
export function withTrigger(caption) {
  const trigger = current?.trigger;
  if (!trigger || current.auto === false || typeof caption !== 'string' || !caption.trim()) return caption;
  return caption.trimStart().toLowerCase().startsWith(trigger.toLowerCase()) ? caption : trigger + ', ' + caption.trimStart();
}

// Only the header is read: a LoRA is about 120 MB at rank 32.
function describe(length, json, size) {
  const meta = json.__metadata__ || {};
  const keys = Object.keys(json).filter(key => key !== '__metadata__');
  if (!(Number(meta.rank) > 0) || !(Number(meta.alpha) > 0) || !keys.length
      || !keys.every(key => /^\d+\/[A-Za-z0-9_/]+\/[AB]$/.test(key))) return null;
  let end = 0;
  for (const key of keys) {
    const tensor = json[key];
    if (!['F32', 'F16', 'BF16'].includes(tensor.dtype) || tensor.shape?.length !== 2
        || !(tensor.data_offsets?.[1] > tensor.data_offsets[0])) throw fail('lora.invalid');
    end = Math.max(end, tensor.data_offsets[1]);
  }
  if (size !== 8 + length + end || size > sizeLimit) throw fail('lora.size');
  return {
    rank: Number(meta.rank),
    trigger: String(meta.trigger || '').replace(/[,\s]+$/, '').slice(0, 40),
    mb: Math.round(size / 1e6)
  };
}

function describeBytes(bytes) {
  let length, json;
  try {
    length = Number(bytes.readBigUInt64LE());
    if (length < 1 || length > 1048576) return null;
    json = JSON.parse(bytes.subarray(8, 8 + length).toString('utf8'));
  } catch {
    return null;
  }
  return describe(length, json, bytes.length);
}

async function describeFile(file) {
  const handle = await open(file, 'r');
  try {
    const { size } = await handle.stat();
    const first = Buffer.alloc(8);
    await handle.read(first, 0, 8, 0);
    const length = Number(first.readBigUInt64LE());
    if (length < 1 || length > 1048576) return null;
    const text = Buffer.alloc(length);
    await handle.read(text, 0, length, 8);
    let json;
    try { json = JSON.parse(text.toString('utf8')); } catch { return null; }
    return describe(length, json, size);
  } finally {
    await handle.close();
  }
}

const usesStandardModel = options => !(options.models || options['ace-url'] || process.env.ACEMUSIC_MODELS || process.env.FREQUENZA_ACE_URL);

// Called before every engine start: adds --target for the chosen LoRA and removes the copy that is not used.
export async function adapterOptions(options) {
  current = null;
  if (!usesStandardModel(options)) return options;
  current = await selection();
  if (current) current.trigger = (await describeFile(loraFile(current.name)).catch(() => null))?.trigger || '';
  for (const slot of ['a', 'b']) {
    if (current?.slot !== slot) await rm(slotDir(slot), { recursive: true, force: true }).catch(() => {});
  }
  return current ? { ...options, target: slotDir(current.slot) } : options;
}

async function save(next) {
  await writeFile(config + '.tmp', JSON.stringify(next || {}));
  await rename(config + '.tmp', config);
}

export async function adapters({ req, res, url, reply, readBytes, readJson, restart, options }) {
  await mkdir(root, { recursive: true });
  if (req.method === 'GET') {
    const names = (await readdir(root)).filter(file => file.endsWith('.safetensors')).map(file => file.slice(0, -12)).filter(valid);
    const loras = {};
    for (const name of names) {
      const info = await describeFile(loraFile(name)).catch(() => null);
      if (info) loras[name] = info;
    }
    return reply(res, 200, { loras, current, next: await selection(), busy, available: usesStandardModel(options) });
  }
  if (req.method !== 'POST' || req.headers['x-studio'] !== 'adapters') throw fail('request.forbidden', 403);
  if (busy) throw fail('lora.busy', 409);
  busy = true;
  try {
    if (url.searchParams.has('import')) {
      const name = url.searchParams.get('import');
      if (!valid(name)) throw fail('lora.name');
      const bytes = await readBytes(req, sizeLimit);
      if (!describeBytes(bytes)) throw fail('lora.format');
      try {
        await writeFile(loraFile(name), bytes, { flag: 'wx' });
      } catch (error) {
        throw fail(error.code === 'EEXIST' ? 'lora.exists' : 'lora.import');
      }
      return reply(res, 200, { name });
    }
    if (url.searchParams.has('trigger')) {
      // Takes effect at once: only the text sent to the engine changes, not the model.
      const auto = url.searchParams.get('trigger') !== 'off';
      const saved = await selection();
      if (current) current.auto = auto;
      if (saved && saved.name === current?.name) await save({ ...saved, auto });
      return reply(res, 200, { auto });
    }
    if (url.searchParams.has('restart')) {
      await restart();
      return reply(res, 200, { restarting: true });
    }
    const { name, scale, auto } = await readJson(req);
    let next = null;
    if (name !== '') {
      if (!valid(name) || !Number.isFinite(scale) || scale < 0.05 || scale > 2) throw fail('lora.choice');
      const file = loraFile(name);
      const info = await describeFile(file).catch(error => { throw error.key ? error : fail('lora.missing', 404); });
      if (!info) throw fail('lora.format');
      const slot = current?.slot === 'a' ? 'b' : 'a';   // never the folder the running engine reads
      try {
        const result = await mergeLora({ baseDir: join(modelsFolder(), 'lm'), loraFile: file, dest: slotDir(slot), strength: scale });
        console.log('LoRA ' + name + ' × ' + scale + ': ' + result.matrices + ' matrices merged in ' + result.seconds.toFixed(1) + ' s');
      } catch (error) {
        console.error(error.message);
        throw error.key ? error : fail('lora.merge', 500, error.message);
      }
      next = { name, scale, slot, auto: auto !== false };
    }
    await save(next);
    return reply(res, 200, { next });
  } finally {
    busy = false;
  }
}
