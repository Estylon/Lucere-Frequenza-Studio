// Writing help: the requests to the model, the tidying of its answers and the dialogue with a stand-in Ollama.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import * as writer from '../writer.mjs';

// A stand-in Ollama: it remembers what it is asked and answers in pieces, like the real one.
async function fakeOllama(answer, { thinking = true } = {}) {
  const seen = [];
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const json = value => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(value)); };
    if (req.url === '/api/version') return json({ version: '0.0.0-test' });
    if (req.url === '/api/tags') return json({ models: [
      { name: 'zeta:7b', size: 5e9, details: { parameter_size: '7B' } },
      { name: 'alfa:cloud', size: 0, details: {} }
    ] });
    if (req.url === '/api/show') return json({ capabilities: thinking ? ['completion', 'thinking'] : ['completion'] });
    if (req.url === '/api/chat') {
      seen.push(JSON.parse(body));
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
      const text = typeof answer === 'function' ? answer(seen.at(-1)) : answer;
      for (let i = 0; i < text.length; i += 7) res.write(JSON.stringify({ message: { content: text.slice(i, i + 7) }, done: false }) + '\n');
      return res.end(JSON.stringify({ message: { content: '' }, done: true, done_reason: 'stop', eval_count: 42, total_duration: 3.21e9 }) + '\n');
    }
    res.writeHead(404); res.end('{}');
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  return { url: 'http://127.0.0.1:' + server.address().port, seen, close: () => new Promise(done => server.close(done)) };
}
// A stand-in answer of the studio to the page: it collects the JSON lines.
const page = () => {
  let text = '';
  return { writeHead() {}, write(piece) { text += piece; }, end() {}, rows: () => text.trim().split('\n').map(row => JSON.parse(row)) };
};

test('the studio talks only to an Ollama on this computer', () => {
  assert.equal(writer.readUrl('http://127.0.0.1:11434/'), 'http://127.0.0.1:11434');
  assert.equal(writer.readUrl(' http://localhost:11500 '), 'http://localhost:11500');
  for (const bad of ['https://127.0.0.1:11434', 'http://192.168.1.5:11434', 'http://example.com', 'http://user:pw@127.0.0.1:11434', 'ollama', '']) {
    assert.throws(() => writer.readUrl(bad), { status: 400 }, bad);
  }
  assert.throws(() => writer.readSettings({ model: 'a b' }), /model/i);
  assert.throws(() => writer.readSettings({ device: 'gpu' }), /choice|device|where/i);
  assert.deepEqual(writer.readSettings({}), writer.defaults);
});

test('the requests tell the model the rules of the generator', () => {
  const caption = writer.buildRequest('caption', { idea: 'a ballad about the sea', language: 'Italiano' });
  assert.match(caption.system, /never names an artist/);
  assert.match(caption.user, /a ballad about the sea/);
  assert.match(caption.user, /Language sung: Italiano/);
  const lyrics = writer.buildRequest('lyrics', { idea: 'the sea', duration: 70, language: 'klingon' });
  assert.match(lyrics.user, /about 20 sung lines/);
  assert.match(lyrics.user, /same language as the idea/);
  assert.match(lyrics.system, /never quote or paraphrase the lyrics of an existing song/);
  const song = writer.buildRequest('song', { idea: 'x', instrumental: true });
  assert.deepEqual(song.format.required, ['title', 'caption', 'lyrics']);
  assert.match(song.user, /Instrumental/);
  assert.doesNotMatch(song.user, /Length/);
  assert.throws(() => writer.buildRequest('caption', {}), { status: 400 });
  assert.throws(() => writer.buildRequest('lyrics', {}), { status: 400 });
  assert.throws(() => writer.buildRequest('fix', { lyrics: '  ' }), { status: 400 });
  assert.throws(() => writer.buildRequest('song', {}), { status: 400 });
  assert.throws(() => writer.buildRequest('poem', { idea: 'x' }), { status: 404 });
});

test('the answers of the model are tidied up', () => {
  assert.equal(writer.cleanLyrics('Here are the lyrics:\n\n**[Verse 1]**\none\ntwo\n\n\n\n[chorus]\nthree\n```'), '[Verse]\none\ntwo\n\n[Chorus]\nthree');
  assert.equal(writer.cleanLyrics('<think>let me think</think>[Pre-chorus]\na\n[Solo]\nb'), '[Pre-Chorus]\na\n[Solo]\nb');
  assert.equal(writer.cleanCaption('Description: "Warm indie pop,\n  108 BPM."'), 'Warm indie pop, 108 BPM.');
  assert.deepEqual(writer.cleanSong('```json\n{"title":" Calm  sea ","caption":"Soft pop.","lyrics":"[verse]\\nhello"}\n```'),
    { title: 'Calm sea', caption: 'Soft pop.', lyrics: '[Verse]\nhello' });
  assert.deepEqual(writer.cleanSong('{"title":"T","caption":"Instrumental lo-fi.","lyrics":"la la"}', true), { title: 'T', caption: 'Instrumental lo-fi.', lyrics: '' });
  assert.throws(() => writer.cleanSong('not json'), /format|form/i);
  assert.throws(() => writer.cleanSong('{"title":"T","caption":"","lyrics":"x"}'), /empty/i);
});

test('settings, models and writing with a stand-in Ollama', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'writer-'));
  const ollama = await fakeOllama(request => request.format
    ? JSON.stringify({ title: 'Salt', caption: 'Slow sea ballad, 70 BPM.', lyrics: '[Verse]\nwave on wave\n\n[Chorus]\nstay here' })
    : 'Here:\n[Verse 1]\nwave on wave\n\n[Chorus]\nstay here');
  t.after(async () => { await ollama.close(); await rm(dir, { recursive: true, force: true }); });

  // without settings: the usual address, no model; if Ollama is not there the page knows
  assert.deepEqual((await writer.loadSettings(dir)), writer.defaults);
  await writer.saveSettings(dir, { url: 'http://127.0.0.1:9', model: '' });
  assert.equal((await writer.status(dir)).reachable, false);
  await assert.rejects(writer.write({ dir, task: 'lyrics', input: { idea: 'the sea' }, res: page() }), { status: 409 });

  await writer.saveSettings(dir, { url: ollama.url, model: 'zeta:7b', device: 'cpu' });
  assert.deepEqual(JSON.parse(await readFile(join(dir, 'writer.json'), 'utf8')), { url: ollama.url, model: 'zeta:7b', device: 'cpu' });
  const status = await writer.status(dir);
  assert.equal(status.reachable, true);
  assert.equal(status.version, '0.0.0-test');
  assert.deepEqual(status.models.map(model => [model.name, model.cloud]), [['alfa:cloud', true], ['zeta:7b', false]]);

  // the text comes in pieces and tidy at the end; the model stays on the processor and does not "think"
  let res = page();
  await writer.write({ dir, task: 'lyrics', input: { idea: 'the sea', language: 'Italiano' }, res });
  let rows = res.rows();
  assert.deepEqual(rows[0], { start: { model: 'zeta:7b', device: 'cpu' } });
  assert.equal(rows.filter(row => row.text).map(row => row.text).join(''), 'Here:\n[Verse 1]\nwave on wave\n\n[Chorus]\nstay here');
  assert.deepEqual(rows.at(-1).done, { text: '[Verse]\nwave on wave\n\n[Chorus]\nstay here', model: 'zeta:7b', tokens: 42, seconds: 3.2, cut: false });
  assert.equal(ollama.seen[0].options.num_gpu, 0);
  assert.equal(ollama.seen[0].think, false);
  assert.equal(ollama.seen[0].model, 'zeta:7b');
  assert.equal(ollama.seen[0].messages[0].role, 'system');

  // a whole song: title, description and lyrics; with "auto" Ollama decides where the model runs
  await writer.saveSettings(dir, { url: ollama.url, model: 'zeta:7b', device: 'auto' });
  res = page();
  await writer.write({ dir, task: 'song', input: { idea: 'a ballad about the sea' }, res });
  rows = res.rows();
  assert.ok(rows.some(row => row.progress > 0));
  assert.equal(rows.some(row => 'text' in row), false);
  assert.deepEqual(rows.at(-1).done, { title: 'Salt', caption: 'Slow sea ballad, 70 BPM.', lyrics: '[Verse]\nwave on wave\n\n[Chorus]\nstay here', model: 'zeta:7b', tokens: 42, seconds: 3.2, cut: false });
  assert.equal('num_gpu' in ollama.seen[1].options, false);
  assert.ok(ollama.seen[1].format);

  // Ollama gone halfway: the page gets a readable error, and the studio is free again
  await writer.saveSettings(dir, { url: 'http://127.0.0.1:9', model: 'zeta:7b' });
  res = page();
  await writer.write({ dir, task: 'caption', input: { idea: 'the sea' }, res });
  assert.match(res.rows().at(-1).error, /Ollama does not answer at http:\/\/127\.0\.0\.1:9/);
  assert.equal((await writer.status(dir)).busy, false);
});
