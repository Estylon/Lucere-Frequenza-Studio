// LoRA loaded by the engine while it runs, in place of a merged 4 GB copy of the language model.
//
// The engine's language model runs on vLLM, which can add a LoRA to each request. The engine has no option
// for it, so the studio hands it (serve --ar-python) a small Python environment layered on the engine's own:
// the same packages, plus the vLLM plugin in lora-runtime/. The plugin reads the LoRA to use from a state
// file, which setLora() rewrites: the next song uses it, with no restart. Nothing in the engine's files changes.
//
// The DiT runs in another Python worker of the engine, started in the same layered environment
// (serve --audio-python): there lora-runtime/frequenza_dit_lora.py, imported by the environment's .pth file,
// changes the DiT's weights in memory to follow a second state file, which setDitLora() rewrites.
import { execFile } from 'node:child_process';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { appDir, engineDir, engineVersion } from './engine.mjs';

const run = promisify(execFile);
const windows = process.platform === 'win32';
const plugin = join(appDir, 'lora-runtime');
const work = join(appDir, 'data', 'lora-runtime');
const layer = join(work, 'python');
const state = join(work, 'state.json');
const ditState = join(work, 'dit-state.json');
const cache = join(work, 'cache');
const refused = join(work, 'refused.json');
// The largest rank the plugin prepares vLLM for (MAX_RANK in lora-runtime/frequenza_lora.py).
export const maxRank = 64;

const made = file => stat(file).then(item => item.mtimeMs, () => 0);
const text = file => readFile(file, 'utf8').catch(() => '');
let signature = '';   // which engine environment the layered one was built for

// The Python environment the engine installed for itself. The computer can hold several: an older engine's,
// another studio's with a newer engine, one still being installed. Only finished ones count (the engine writes
// "ready" last), and it must be the one made for this studio's engine version; among those, the most recent.
// If no environment says which version it is for, the most recent finished one is used.
export async function engineEnvironment() {
  const version = await engineVersion().catch(() => '');
  const roots = [
    process.env.ACEMUSIC_RUNTIME_DIR,
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'acemusic', 'runtime'),
    join(engineDir, 'data', 'acemusic', 'runtime'),
    join(homedir(), '.local', 'share', 'acemusic', 'runtime')
  ].filter(Boolean);
  let best, labelled = false;
  for (const root of roots) {
    for (const name of await readdir(root).catch(() => [])) {
      const venv = join(root, name, 'venv');
      const time = await made(join(root, name, 'ready'));
      if (!time || !(await made(join(venv, 'pyvenv.cfg')))) continue;
      const project = await readFile(join(root, name, 'project', 'pyproject.toml'), 'utf8').catch(() => '');
      const madeFor = project.match(/^version\s*=\s*"([^"]+)"/m)?.[1];
      if (madeFor) labelled = true;
      const own = Boolean(version) && madeFor === version;
      if (!best || (own && !best.own) || (own === best.own && time > best.time)) best = { venv, time, own };
    }
  }
  if (best && version && labelled && !best.own) return undefined;   // another engine's: not this studio's to use
  return best?.venv;
}

async function sitePackages(venv) {
  if (windows) return join(venv, 'Lib', 'site-packages');
  const version = (await readdir(join(venv, 'lib'))).find(name => name.startsWith('python'));
  return join(venv, 'lib', version, 'site-packages');
}

// Build the layered environment if it is missing, broken, or the engine's has changed. Returns what
// startEngine and the plugin need, or null when LoRAs have to be merged into a copy of the model instead.
export async function prepareRuntime() {
  try {
    const venv = await engineEnvironment();
    if (!venv) return null;
    const home = (await text(join(venv, 'pyvenv.cfg'))).match(/^home\s*=\s*(.+?)\s*$/m)?.[1];
    if (!home) throw new Error('the engine\'s Python environment was not recognised');
    const site = await sitePackages(venv);
    const python = windows ? join(layer, 'Scripts', 'python.exe') : join(layer, 'bin', 'python');
    signature = JSON.stringify({ venv, home, site, plugin, layout: 2 });
    // With this very engine environment a model did not load with the plugins: do not try again.
    if (await text(refused) === signature) {
      console.warn('Run-time LoRA loading is off: with this engine version a model did not load with it. '
        + 'LoRAs are merged into a copy of the model. To try again, delete ' + refused);
      return null;
    }
    const works = () => run(python, ['-c', 'import frequenza_lora, frequenza_dit_lora'], { windowsHide: true, timeout: 120000 }).then(() => true, () => false);
    if (await text(join(layer, 'frequenza.json')) !== signature || !(await works())) {
      await rm(layer, { recursive: true, force: true });
      await mkdir(work, { recursive: true });
      const base = windows ? join(home, 'python.exe') : join(home, 'python3');
      await run(base, ['-I', '-m', 'venv', '--without-pip', layer], { windowsHide: true, timeout: 120000 });
      // JSON strings are valid Python strings: the two folders join the new environment's import path.
      await writeFile(join(await sitePackages(layer), 'frequenza.pth'),
        'import site; site.addsitedir(' + JSON.stringify(site) + '); site.addsitedir(' + JSON.stringify(plugin) + ')\n'
        + 'import frequenza_dit_lora\n');
      await run(python, ['-c', 'import frequenza_lora, frequenza_dit_lora, importlib.metadata as m\n'
        + 'assert any(e.name == "frequenza_lora" for e in m.entry_points(group="vllm.general_plugins"))'],
      { windowsHide: true, timeout: 120000 });
      await writeFile(join(layer, 'frequenza.json'), signature);
    }
    await mkdir(cache, { recursive: true });
    await rm(state + '.active', { force: true });
    await rm(state + '.error', { force: true });
    for (const mark of ['.active', '.error', '.applied']) await rm(ditState + mark, { force: true });
    return { python, state, cache, ditState };
  } catch (error) {
    console.warn('LoRAs cannot be loaded while the engine runs; they will be merged into a copy of the model: ' + error.message);
    return null;
  }
}

// A plugin kept a model from loading and the engine then started without them: remember that for
// this engine environment, so later starts go straight to the merged copy. An engine update lifts it.
export async function refuseRuntime() {
  if (signature) await writeFile(refused, signature).catch(() => {});
}

// The LoRA the next songs use: a .safetensors made by the trainer and its strength, or nothing for the base model.
export async function setLora(file, strength) {
  await mkdir(work, { recursive: true });
  await writeFile(state + '.tmp', JSON.stringify(file ? { file, strength } : {}));
  await rename(state + '.tmp', state);
}

// The LoRA on the DiT the next songs use: a .safetensors made by the trainer's DiT training and its strength, or
// nothing for the original DiT. The audio worker reads it before each window of audio. part: the share of the
// denoising in which the LoRA acts, { from, to } between 0 and 1; without it, all of it.
export async function setDitLora(file, strength, part) {
  await mkdir(work, { recursive: true });
  const whole = !part || (part.from <= 0 && part.to >= 1);
  const choice = !file ? {} : whole ? { file, strength } : { file, strength, from: part.from, to: part.to };
  await writeFile(ditState + '.tmp', JSON.stringify(choice));
  await rename(ditState + '.tmp', ditState);
}

// Whether the DiT was loaded with its plugin in place, and the plugin's complaint about the current choice, if any
// (the original DiT then plays).
export async function ditStatus() {
  return { active: (await made(ditState + '.active')) > 0, error: (await text(ditState + '.error')).slice(0, 300) };
}

// Whether the engine is running with the plugin (prepareRuntime clears the mark before each start), and the
// plugin's complaint about the current choice, if any (it then plays the base model).
export async function runtimeStatus() {
  return { active: (await made(state + '.active')) > 0, error: (await text(state + '.error')).slice(0, 300) };
}
