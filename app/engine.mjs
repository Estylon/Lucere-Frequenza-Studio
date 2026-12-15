// Installs and runs the official ACE Music V1 Flash engine (acemusic). Nothing of it is bundled:
// the engine comes from its GitHub releases and the weights from the engine's own download command.
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, readFile, rename, rm, stat } from 'node:fs/promises';
import { createServer } from 'node:net';
import { execFile, spawn } from 'node:child_process';
import { basename, delimiter, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { fail, note } from './messages.mjs';

export const appDir = fileURLToPath(new URL('.', import.meta.url));
// FREQUENZA_ENGINE_DIR lets two copies of the studio share one engine installation.
export const engineDir = process.env.FREQUENZA_ENGINE_DIR ? resolve(process.env.FREQUENZA_ENGINE_DIR) : join(appDir, '.engine');
const executable = process.platform === 'win32' ? 'acemusic.exe' : 'acemusic';
const installedBinary = join(engineDir, executable);
const runtimeEnv = {
  ...process.env,
  XDG_CONFIG_HOME: join(engineDir, 'config'),
  XDG_DATA_HOME: join(engineDir, 'data'),
  UV_CACHE_DIR: join(engineDir, 'uv-cache')
};
// ACE's uv command uses --managed-python, which conflicts with an inherited preference.
for (const name of Object.keys(runtimeEnv)) {
  if (name.toUpperCase() === 'UV_PYTHON_PREFERENCE') delete runtimeEnv[name];
}

// Where the weights live unless --models or ACEMUSIC_MODELS says otherwise. Inside Pinokio (…/api/<name>/app)
// they go to the shared <Pinokio home>/checkpoints folder, so a reinstall of the launcher keeps them.
const pinokioHome = resolve(appDir, '..', '..', '..');
export const standardModels = basename(resolve(appDir, '..', '..')).toLowerCase() === 'api'
  ? join(pinokioHome, 'checkpoints', 'ACE-Music-V1-Flash')
  : join(appDir, 'models', 'ACE-Music-V1-Flash');
export const modelsFolder = options => resolve(options?.models || process.env.ACEMUSIC_MODELS || standardModels);

const requiredWeights = ['lm/model.safetensors', 'lm/loop/weights.safetensors', 'dit/weights.safetensors', 'decoder/weights.safetensors'];

async function fileExists(file) {
  return stat(file).then(item => item.isFile(), () => false);
}

async function missingWeights(models) {
  const found = await Promise.all(requiredWeights.map(name => fileExists(join(models, name))));
  return requiredWeights.filter((_, index) => !found[index]);
}

async function findEngine() {
  if (process.env.ACEMUSIC_BIN) return resolve(process.env.ACEMUSIC_BIN);
  const search = [installedBinary, join(homedir(), '.local', 'bin', executable)];
  for (const dir of (process.env.PATH || '').split(delimiter).filter(Boolean)) {
    search.push(join(dir.replace(/^"|"$/g, ''), executable));
  }
  for (const file of search) {
    if (await fileExists(file)) return file;
  }
}

// The version of this studio's engine program ("0.1.2"), or '' when it cannot be asked.
export async function engineVersion() {
  const binary = await findEngine();
  if (!binary) return '';
  return new Promise(done => {
    execFile(binary, ['--version'], { windowsHide: true, timeout: 20000 }, (error, stdout) =>
      done(error ? '' : /\b(\d+\.\d+\.\d+[\w.+-]*)/.exec(String(stdout))?.[1] || ''));
  });
}

function command(program, args, env = process.env) {
  return new Promise((resolveCommand, reject) => {
    const child = spawn(program, args, { cwd: appDir, env, stdio: 'inherit', windowsHide: true });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0) resolveCommand();
      else reject(new Error(program + ' ended with ' + (signal || code)));
    });
  });
}

async function download(url, destination) {
  let response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(90_000) });
  } catch (error) {
    throw new Error('GitHub cannot be reached (' + (error.cause?.code || error.message) + ').', { cause: error });
  }
  if (!response.ok || !response.body) {
    throw new Error('The official download failed (HTTP ' + response.status + ').');
  }
  await pipeline(response.body, createWriteStream(destination, { flags: 'wx' }));
}

async function installEngine({ update, archive, models }) {
  if (process.platform !== 'win32' || process.arch !== 'x64') {
    throw new Error('The built-in installation needs Windows x64. You can connect the studio to an ACE Music service that is already running (--ace-url).');
  }
  await mkdir(engineDir, { recursive: true });
  if (update || archive || !(await fileExists(installedBinary))) {
    const stage = await mkdtemp(join(engineDir, 'install-'));
    try {
      const asset = 'acemusic-windows-amd64.zip';
      const zip = archive ? resolve(archive) : join(stage, asset);
      if (!archive) {
        const release = 'https://github.com/ACE-Music/ACE-Music-V1-Flash/releases/latest/download/';
        console.log('Downloading the official ACE Music V1 Flash engine and its checksum.');
        await download(release + asset + '.sha256', zip + '.sha256');
        await download(release + asset, zip);
      }
      const expected = (await readFile(zip + '.sha256', 'utf8')).trim().split(/\s+/)[0].toLowerCase();
      const digest = createHash('sha256');
      for await (const chunk of createReadStream(zip)) digest.update(chunk);
      if (!/^[a-f0-9]{64}$/.test(expected) || expected !== digest.digest('hex')) {
        throw new Error('The SHA-256 checksum of the engine does not match.');
      }
      // Use the Windows tar: GNU tar on Conda's PATH treats drive letters as remote hosts.
      const windowsTar = join(process.env.SystemRoot, 'System32', 'tar.exe');
      await command(windowsTar, ['-xf', zip, '-C', stage, executable]);
      await command(join(stage, executable), ['--version']);
      await rename(join(stage, executable), installedBinary);
    } finally {
      await rm(stage, { recursive: true, force: true });
    }
  }
  await command(installedBinary, ['setup'], runtimeEnv);
  const missing = await missingWeights(models);
  if (missing.length) {
    console.log('Downloading the ACE Music V1 Flash weights (about 10 GB) into ' + models);
    await mkdir(models, { recursive: true });
    await command(installedBinary, ['download', '--models', models, '--precision', 'bf16'], runtimeEnv);
  } else {
    console.log('Model weights found in ' + models);
  }
}

async function freePort() {
  const listener = createServer();
  await new Promise((resolveListen, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', resolveListen);
  });
  const { port } = listener.address();
  await new Promise(resolveClose => listener.close(resolveClose));
  return port;
}

function parseLocalUrl(value) {
  const url = new URL(value);
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
      || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw fail('engine.url');
  }
  return url.origin;
}

export async function startEngine(options) {
  const models = modelsFolder(options);
  const output = resolve(options.out || join(appDir, 'data', 'songs'));
  const serviceUrl = options['ace-url'] || process.env.FREQUENZA_ACE_URL;
  const state = { url: null, models, detail: '', process: null, managed: !serviceUrl };
  if (serviceUrl) {
    state.url = parseLocalUrl(serviceUrl);
    return state;
  }

  const binary = await findEngine();
  if (!binary) {
    state.detail = note('engine.install');
    return state;
  }
  const missing = await missingWeights(models);
  if (missing.length) {
    state.detail = note('engine.weights', models, missing.join(', '));
    return state;
  }

  await mkdir(output, { recursive: true });
  const port = await freePort();
  state.url = 'http://127.0.0.1:' + port;
  const args = ['serve', '--port', String(port), '--models', models, '--out', output];
  if (options.target) args.push('--target', options.target);
  if (options.dit) args.push('--dit', options.dit);
  if (options.staged) args.push('--staged');
  // LoRA at run time (lora-runtime.mjs): the language model and the audio workers run in the layered Python
  // environment, where vLLM finds its plugin and the DiT's is imported; they get their paths through the environment.
  const lora = options.lora;
  if (lora) args.push('--ar-python', lora.python, '--audio-python', lora.python);
  const env = lora ? { ...runtimeEnv, FREQUENZA_LORA_STATE: lora.state, FREQUENZA_LORA_CACHE: lora.cache, FREQUENZA_DIT_LORA_STATE: lora.ditState } : runtimeEnv;
  const child = spawn(binary, args, {
    cwd: appDir, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']
  });
  state.process = child;
  for (const [stream, outputStream] of [[child.stdout, process.stdout], [child.stderr, process.stderr]]) {
    let tail = '';
    stream.setEncoding('utf8');
    stream.on('data', chunk => {
      outputStream.write(chunk);
      const lines = (tail + chunk).split(/[\r\n]+/);
      tail = lines.pop().slice(-800);
      for (const line of lines) {
        const clean = line.replace(/\x1b\[[0-9;]*[a-z]/gi, '').trim();
        if (clean && /fail|error|cuda|memory|loading|warm|download/i.test(clean)) state.detail = clean.slice(-600);
        // With the plugins a model did not load: the studio starts the engine again without them.
        if (lora && !state.loraFailed && /failed to load/i.test(clean)) {
          state.loraFailed = true;
          options.onLoraFailure?.();
        }
      }
    });
  }
  child.once('error', error => { state.detail = note('engine.spawn', error.message); });
  child.once('exit', (code, signal) => {
    if (!state.closing) state.detail = note('engine.exited', signal || code, state.detail);
  });
  return state;
}

export async function stopEngine(state) {
  const child = state.process;
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  state.closing = true;
  const exited = new Promise(resolveExit => child.once('close', resolveExit));
  try {
    const identity = await fetch(state.url + '/api/identity', { signal: AbortSignal.timeout(700) });
    if ((await identity.json()).service === 'acemusic') {
      await fetch(state.url + '/api/shutdown', { method: 'POST', signal: AbortSignal.timeout(1000) });
      await Promise.race([exited, delay(5500)]);
    }
  } catch {
    // The local worker can still be starting or may already have exited.
  }
  if (child.exitCode === null && child.signalCode === null) child.kill();
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const value = flag => {
      const index = process.argv.indexOf(flag);
      if (index !== -1 && !process.argv[index + 1]) throw new Error('Give a value after ' + flag + '.');
      return index === -1 ? undefined : process.argv[index + 1];
    };
    await installEngine({
      update: process.argv.includes('--update'),
      archive: value('--archive'),
      models: modelsFolder({ models: value('--models') })
    });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
