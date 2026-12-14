// The LoRA window: LoRAs for ACE Music V1 Flash as made by Lucere AFV1 Trainer.
// Language-model LoRAs (the layout of the community LoRAs): tensors "<layer>/<module>/A|B", metadata rank, alpha
// and optionally trigger.
// The engine loads the chosen LoRA while it runs (lora-runtime.mjs): the next song uses it, with no restart.
// Where that is not possible the studio builds, as it always did, a copy of the language model with the LoRA
// merged in and starts the engine on that copy (serve --target).
// DiT LoRAs (metadata target: dit, tensors "<tensor of dit/weights.safetensors>.A|.B") are a second, separate
// choice: the engine's audio worker applies the chosen one to the DiT in memory while it runs (lora-runtime.mjs).
// Where that is not possible the studio builds a copy of the dit folder with the LoRA merged in and starts the
// engine on it (serve --dit). The two kinds can be used together.
// LoRAs come from the studio's own folder (imported files) and from a folder of the user's, read in place: for
// the trainer's runs folder the studio also reads what the trainer wrote about each saved file.
import { readdir, mkdir, writeFile, rename, stat, open, rm, readFile } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';
import { appDir, modelsFolder } from './engine.mjs';
import { mergeLora } from './lora-merge.mjs';
import { prepareRuntime, setLora, runtimeStatus, maxRank, setDitLora, ditStatus } from './lora-runtime.mjs';
import { fail } from './messages.mjs';

const root = join(appDir, 'data', 'adapters');
const config = join(root, 'selection.json');
const folderConfig = join(root, 'folder.json');
const sizeLimit = 700_000_000;
const valid = name => typeof name === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,59}$/.test(name)
  && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name);
const slotDir = slot => join(root, '.slot-' + slot);
const ditConfig = join(root, 'dit.json');
const ditDir = slot => join(root, '.dit-' + slot);

// The user's own folder of LoRAs (for instance the trainer's runs), read where it is: nothing is copied.
// Its LoRAs are named "dir:<path inside the folder, without .safetensors>".
const folderPrefix = 'dir:';
async function loraFolder() {
  try {
    const { folder } = JSON.parse(await readFile(folderConfig, 'utf8'));
    return typeof folder === 'string' ? folder : '';
  } catch {
    return '';
  }
}
export function folderParts(name) {
  const parts = name.slice(folderPrefix.length).split('/');
  return parts.length <= 4 && parts.every(part => part && part !== '.' && part !== '..' && !/[\\:*?"<>|\x00-\x1f]/.test(part)) ? parts : null;
}
// The file of a LoRA by name, in the studio's own folder or in the user's; null for a name that is neither.
async function loraFile(name) {
  if (typeof name !== 'string') return null;
  if (!name.startsWith(folderPrefix)) return valid(name) ? join(root, name + '.safetensors') : null;
  const folder = await loraFolder(), parts = folderParts(name);
  return folder && parts ? join(folder, ...parts) + '.safetensors' : null;
}

// The choice saved for the next start: a LoRA the engine loads while it runs (runtime: only its file is needed)
// or a merged copy of the model (slot), if that copy is really there.
async function selection() {
  try {
    const saved = JSON.parse(await readFile(config, 'utf8'));
    const file = await loraFile(saved.name);
    if (!file || !(saved.scale > 0 && saved.scale <= 2)) return null;
    if (saved.runtime) return (await stat(file)).isFile() ? saved : null;
    if (['a', 'b'].includes(saved.slot) && (await stat(join(slotDir(saved.slot), 'model.safetensors'))).isFile()) return saved;
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn(error.message);
  }
  return null;
}

// The DiT makes a piece of audio in this many solver steps (the engine's AB3 recipe).
const ditSteps = 15;
// The steps in which a run-time DiT LoRA acts, first and last counted from 1: all of them unless both are given.
const ditWindow = choice => Number.isInteger(choice?.first) && Number.isInteger(choice?.last) && choice.first >= 1
  && choice.first <= choice.last && choice.last <= ditSteps && (choice.first > 1 || choice.last < ditSteps)
  ? { first: choice.first, last: choice.last } : {};
const ditPart = choice => choice?.first ? { from: (choice.first - 1) / ditSteps, to: choice.last / ditSteps } : null;

// The DiT LoRA chosen for the next start: one the audio worker applies while the engine runs (runtime: only its
// file is needed) or a copy of the DiT with the LoRA merged in (slot), if that copy is really there.
async function ditSelection() {
  try {
    const saved = JSON.parse(await readFile(ditConfig, 'utf8'));
    const file = await loraFile(saved.name);
    if (!file || !(saved.scale > 0 && saved.scale <= 2)) return null;
    if (saved.runtime) return (await stat(file)).isFile() ? { name: saved.name, scale: saved.scale, runtime: true, ...ditWindow(saved) } : null;
    if (['a', 'b'].includes(saved.slot) && (await stat(join(ditDir(saved.slot), 'weights.safetensors'))).isFile()) {
      return { name: saved.name, scale: saved.scale, slot: saved.slot };
    }
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn(error.message);
  }
  return null;
}

let current = null;   // what the running engine is using
let ditCurrent = null;   // the DiT LoRA the running engine is using
let runtime = null;   // what the running engine was given to load LoRAs while it runs, or null: then they are merged
let busy = false;

// A LoRA can be changed at once when the engine runs the base BF16 model with the plugin.
async function live(info) {
  if (!runtime || current?.slot) return false;
  if (info?.flash_precision && info.flash_precision !== 'BF16') return false;
  return (await runtimeStatus()).active;
}

// The audio worker's plugin is not used in the engine's low-VRAM mode nor with a compiled DiT (it switches itself
// off there): the DiT LoRA is then merged into a copy, as before.
const ditRuntime = () => Boolean(runtime) && process.env.ACEMUSIC_LOW_VRAM !== '1' && process.env.ACEMUSIC_COMPILE !== '1';
// The DiT LoRA can be changed at once when the audio worker runs with its plugin and not on a merged copy.
async function ditLive() {
  if (!ditRuntime() || ditCurrent?.slot) return false;
  return (await ditStatus()).active;
}
async function saveDit(next) {
  await writeFile(ditConfig + '.tmp', JSON.stringify(next || {}));
  await rename(ditConfig + '.tmp', ditConfig);
}
// The copy of the DiT with the LoRA merged in, for an engine that cannot change the DiT while it runs.
async function mergeDit(name, file, scale, slot, options) {
  const result = await mergeLora({ baseDir: join(modelsFolder(options), 'dit'), file: 'weights.safetensors', loraFile: file, dest: ditDir(slot), strength: scale });
  console.log('DiT LoRA ' + name + ' × ' + scale + ': ' + result.matrices + ' matrices merged in ' + result.seconds.toFixed(1) + ' s');
}

// The copy of the language model with the LoRA merged in, for what the engine cannot load while it runs.
async function merge(name, file, scale, slot, options) {
  const result = await mergeLora({ baseDir: join(modelsFolder(options), 'lm'), loraFile: file, dest: slotDir(slot), strength: scale });
  console.log('LoRA ' + name + ' × ' + scale + ': ' + result.matrices + ' matrices merged in ' + result.seconds.toFixed(1) + ' s');
}

// The trigger word of the LoRA in use goes in front of every description, unless switched off.
export function withTrigger(caption) {
  const trigger = current?.trigger;
  if (!trigger || current.auto === false || typeof caption !== 'string' || !caption.trim()) return caption;
  return caption.trimStart().toLowerCase().startsWith(trigger.toLowerCase()) ? caption : trigger + ', ' + caption.trimStart();
}

// What Lucere AFV1 Trainer writes in a LoRA about its training: the epoch it was saved at and the audio tokenizer.
function trained(meta) {
  const out = {}, epoch = Number(meta.epoch);
  if (meta.epoch !== undefined && Number.isFinite(epoch) && epoch > 0) out.epoch = Math.round(epoch * 100) / 100;
  if (typeof meta.tokenizer === 'string' && meta.tokenizer) out.tokenizer = meta.tokenizer.slice(0, 40);
  return out;
}

// The trainer's diary of a training (progress.jsonl, next to the LoRAs): for each saved file the loss measured on
// the songs kept aside, and which file has the lowest one. file name -> { held, best }.
const diaries = new Map();   // folder -> what its diary said, while size and date stay the same
export async function diary(dir) {
  const file = join(dir, 'progress.jsonl');
  const info = await stat(file).catch(() => null);
  if (!info || !info.isFile() || info.size > 20_000_000) return {};
  const seen = diaries.get(dir);
  if (seen && seen.size === info.size && seen.time === info.mtimeMs) return seen.notes;
  const held = new Map(), notes = {};
  for (const line of (await readFile(file, 'utf8').catch(() => '')).split('\n')) {
    if (!line.includes('"val"') && !line.includes('"saved"')) continue;
    let event;
    try { event = JSON.parse(line); } catch { continue; }
    if (event?.t === 'val' && Number.isFinite(event.held)) held.set(event.step, event.held);
    if (event?.t === 'saved' && typeof event.file === 'string' && held.has(event.step)) notes[event.file] = { held: held.get(event.step) };
  }
  const best = Object.keys(notes).sort((a, b) => notes[a].held - notes[b].held)[0];
  if (best && Object.keys(notes).length > 1) notes[best].best = true;
  diaries.set(dir, { size: info.size, time: info.mtimeMs, notes });
  return notes;
}

// Only the header is read: a LoRA is about 120 MB at rank 32.
function describe(length, json, size) {
  const meta = json.__metadata__ || {};
  const keys = Object.keys(json).filter(key => key !== '__metadata__');
  const kind = meta.target === 'dit' ? 'dit' : 'lm';
  const name = kind === 'dit' ? /^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)*\.[AB]$/ : /^\d+\/[A-Za-z0-9_/]+\/[AB]$/;
  if (!(Number(meta.rank) > 0) || !(Number(meta.alpha) > 0) || !keys.length || !keys.every(key => name.test(key))) return null;
  let end = 0;
  for (const key of keys) {
    const tensor = json[key];
    if (!['F32', 'F16', 'BF16'].includes(tensor.dtype) || tensor.shape?.length !== 2
        || !(tensor.data_offsets?.[1] > tensor.data_offsets[0])) throw fail('lora.invalid');
    end = Math.max(end, tensor.data_offsets[1]);
  }
  if (size !== 8 + length + end || size > sizeLimit) throw fail('lora.size');
  return {
    kind,
    rank: Number(meta.rank),
    trigger: kind === 'dit' ? '' : String(meta.trigger || '').replace(/[,\s]+$/, '').slice(0, 40),
    mb: Math.round(size / 1e6),
    ...trained(meta)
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

// Called before every engine start: hands the engine what it needs to load LoRAs while it runs and tells the
// two plugins the saved choices, or adds --target and --dit for merged copies; removes the copies that are not used.
export async function adapterOptions(options, allowRuntime = true) {
  current = runtime = ditCurrent = null;
  if (!usesStandardModel(options)) return options;
  ditCurrent = await ditSelection();
  for (const slot of ['a', 'b']) {
    if (ditCurrent?.slot !== slot) await rm(ditDir(slot), { recursive: true, force: true }).catch(() => {});
  }
  current = await selection();
  runtime = allowRuntime ? await prepareRuntime() : null;
  const file = current && await loraFile(current.name);
  if (current?.runtime && !runtime) {
    // This start cannot load LoRAs while running: use a merged copy. The saved choice stays as it is.
    const { name, scale, auto } = current;
    current = await merge(name, file, scale, 'a', options).then(() => ({ name, scale, slot: 'a', auto }), error => {
      console.error(error.message);
      return null;
    });
  }
  if (current) current.trigger = (await describeFile(file).catch(() => null))?.trigger || '';
  for (const slot of ['a', 'b']) {
    if (current?.slot !== slot) await rm(slotDir(slot), { recursive: true, force: true }).catch(() => {});
  }
  if (ditCurrent?.slot && ditRuntime()) {
    // A choice saved when the DiT LoRA had to be merged: from now on the audio worker applies it, and the 6 GB copy goes.
    ditCurrent = { name: ditCurrent.name, scale: ditCurrent.scale, runtime: true };
    await saveDit(ditCurrent).catch(() => {});
    for (const slot of ['a', 'b']) await rm(ditDir(slot), { recursive: true, force: true }).catch(() => {});
  }
  if (ditCurrent?.runtime && !ditRuntime()) {
    // This start cannot change the DiT while running: use a merged copy (the LoRA is then in every step, whatever
    // steps were chosen). The saved choice stays as it is.
    const { name, scale } = ditCurrent;
    ditCurrent = await mergeDit(name, await loraFile(name), scale, 'a', options).then(() => ({ name, scale, slot: 'a' }), error => {
      console.error(error.message);
      return null;
    });
  }
  if (runtime) {
    await setLora(current?.runtime ? file : null, current?.scale);
    await setDitLora(ditCurrent?.runtime ? await loraFile(ditCurrent.name) : null, ditCurrent?.scale, ditPart(ditCurrent));
    options = { ...options, lora: runtime };
  }
  if (ditCurrent?.slot) options = { ...options, dit: ditDir(ditCurrent.slot) };
  return current?.slot ? { ...options, target: slotDir(current.slot) } : options;
}

// The LoRAs found in the user's folder and up to three levels below it: name -> rank, trigger word, size, and
// what the trainer noted about the file, where the folder is one of its trainings.
const scanned = new Map();   // file -> what its header said, while size and date stay the same
async function folderLoras() {
  const folder = await loraFolder(), found = {};
  const walk = async (dir, prefix, depth) => {
    const items = await readdir(dir, { withFileTypes: true }).catch(() => []);
    const notes = items.some(item => item.name === 'progress.jsonl') ? await diary(dir) : {};
    for (const item of items.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) {
      if (Object.keys(found).length >= 500) return;
      if (item.isDirectory()) {
        if (depth < 3 && !item.name.startsWith('.')) await walk(join(dir, item.name), prefix + item.name + '/', depth + 1);
        continue;
      }
      const name = folderPrefix + prefix + item.name.slice(0, -12);
      if (!item.isFile() || !item.name.endsWith('.safetensors') || !folderParts(name)) continue;
      const file = join(dir, item.name);
      const info = await stat(file).catch(() => null);
      if (!info) continue;
      const seen = scanned.get(file);
      const lora = seen?.size === info.size && seen.time === info.mtimeMs ? seen.lora : await describeFile(file).catch(() => null);
      scanned.set(file, { size: info.size, time: info.mtimeMs, lora });
      if (lora) found[name] = { ...lora, ...notes[item.name] };
    }
  };
  if (folder) await walk(folder, '', 0);
  return found;
}

async function save(next) {
  await writeFile(config + '.tmp', JSON.stringify(next || {}));
  await rename(config + '.tmp', config);
}

export async function adapters({ req, res, url, reply, readBytes, readJson, restart, options, engineInfo }) {
  await mkdir(root, { recursive: true });
  if (req.method === 'GET') {
    const names = (await readdir(root)).filter(file => file.endsWith('.safetensors')).map(file => file.slice(0, -12)).filter(valid);
    const loras = {};
    for (const name of names) {
      const info = await describeFile(await loraFile(name)).catch(() => null);
      if (info) loras[name] = info;
    }
    Object.assign(loras, await folderLoras());
    // live: a LoRA of rank up to maxRank, and the base model, are applied at once, with no restart. ditLive: the
    // same for a DiT LoRA and the original DiT; ditRuntime: the audio worker applies DiT LoRAs, no copy is built;
    // ditProblem: why the chosen DiT LoRA is not playing. ditSteps: the solver's steps; a DiT choice with first and
    // last acts in those steps only (run-time only).
    return reply(res, 200, {
      loras, current, next: await selection(), dit: { current: ditCurrent, next: await ditSelection() }, ditSteps,
      busy, available: usesStandardModel(options),
      live: await live(await engineInfo()), maxRank, problem: runtime ? (await runtimeStatus()).error : '', folder: await loraFolder(),
      ditLive: await ditLive(), ditRuntime: ditRuntime(), ditProblem: ditRuntime() && ditCurrent?.runtime ? (await ditStatus()).error : ''
    });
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
        await writeFile(await loraFile(name), bytes, { flag: 'wx' });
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
    if (url.searchParams.has('folder')) {
      const { folder } = await readJson(req);
      if (typeof folder !== 'string' || folder.length > 500) throw fail('lora.folder');
      if (folder && (!isAbsolute(folder) || !(await stat(folder).then(item => item.isDirectory(), () => false)))) throw fail('lora.folder');
      const chosen = folder && resolve(folder);
      await writeFile(folderConfig + '.tmp', JSON.stringify({ folder: chosen }));
      await rename(folderConfig + '.tmp', folderConfig);
      return reply(res, 200, { folder: chosen, count: Object.keys(await folderLoras()).length });
    }
    if (url.searchParams.has('restart')) {
      await restart();
      return reply(res, 200, { restarting: true });
    }
    if (url.searchParams.has('dit')) {
      // The DiT LoRA ("" is the original DiT). With the plugin the audio worker takes it from the next song on;
      // otherwise a copy of the DiT is built now and the engine reads it at its next start.
      const { name, scale, first, last } = await readJson(req);
      let next = null, applied = false, file = null;
      const given = first !== undefined || last !== undefined;
      if (given && !(Number.isInteger(first) && Number.isInteger(last) && first >= 1 && first <= last && last <= ditSteps)) {
        throw fail('lora.steps', 400, ditSteps);
      }
      const steps = ditWindow({ first, last });
      if (steps.first && !ditRuntime()) throw fail('lora.steps-runtime');
      if (name !== '') {
        file = await loraFile(name);
        if (!file || !Number.isFinite(scale) || scale < 0.05 || scale > 2) throw fail('lora.choice');
        const lora = await describeFile(file).catch(error => { throw error.key ? error : fail('lora.missing', 404); });
        if (lora?.kind !== 'dit') throw fail('lora.kind');
      }
      if (ditRuntime()) {
        next = name === '' ? null : { name, scale, runtime: true, ...steps };
        if (await ditLive()) {
          // A song is made of several windows of audio: changing the DiT between them would mix two sounds in one song.
          const info = await engineInfo();
          if (info?.busy || info?.queued?.length || info?.running?.length) throw fail('lora.wait', 409);
          await setDitLora(file, scale, ditPart(next));
          ditCurrent = next;
          applied = true;
        }
      } else if (name !== '') {
        const slot = ditCurrent?.slot === 'a' ? 'b' : 'a';   // never the folder the running engine reads
        try {
          await mergeDit(name, file, scale, slot, options);
        } catch (error) {
          console.error(error.message);
          throw error.key ? error : fail('lora.merge', 500, error.message);
        }
        next = { name, scale, slot };
      }
      await saveDit(next);
      return reply(res, 200, { next, live: applied });
    }
    const { name, scale, auto } = await readJson(req);
    const info = await engineInfo();
    const atOnce = await live(info);
    // A song is three requests to the language model: changing the LoRA between them would mix two models in one song.
    const idle = () => {
      if (info?.busy || info?.queued?.length || info?.running?.length) throw fail('lora.wait', 409);
    };
    let next = null, applied = false;
    if (name === '') {
      if (atOnce) {
        idle();
        await setLora(null);
        current = null;
        applied = true;
      }
    } else {
      const file = await loraFile(name);
      if (!file || !Number.isFinite(scale) || scale < 0.05 || scale > 2) throw fail('lora.choice');
      const lora = await describeFile(file).catch(error => { throw error.key ? error : fail('lora.missing', 404); });
      if (!lora) throw fail('lora.format');
      if (lora.kind !== 'lm') throw fail('lora.kind');
      if (runtime && lora.rank <= maxRank) {
        // The engine loads it while it runs: nothing to build, and no restart if it already runs the base model.
        next = { name, scale, runtime: true, auto: auto !== false };
        if (atOnce) {
          idle();
          await setLora(file, scale);
          current = { ...next, trigger: lora.trigger };
          applied = true;
        }
      } else {
        const slot = current?.slot === 'a' ? 'b' : 'a';   // never the folder the running engine reads
        try {
          await merge(name, file, scale, slot, options);
        } catch (error) {
          console.error(error.message);
          throw error.key ? error : fail('lora.merge', 500, error.message);
        }
        next = { name, scale, slot, auto: auto !== false };
      }
    }
    await save(next);
    return reply(res, 200, { next, live: applied });
  } finally {
    busy = false;
  }
}
