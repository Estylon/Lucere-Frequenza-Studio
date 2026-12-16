// Every text key used by the interface or the server exists in English and in Italian.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { catalogs } from '../messages.mjs';

const read = name => readFile(new URL('../' + name, import.meta.url), 'utf8');
const keysIn = (source, pattern) => [...source.matchAll(pattern)].map(match => match[1]);

// i18n.js is a browser module; its two tables are plain object literals, so they can be evaluated here.
async function interfaceTables() {
  const source = await read('public/i18n.js');
  const table = name => {
    const start = source.indexOf('const ' + name + ' = {');
    const end = source.indexOf('\n};', start);
    return new Function('return ' + source.slice(start + ('const ' + name + ' = ').length, end + 2))();
  };
  return { en: table('en'), it: table('it') };
}

test('interface texts built in JavaScript exist in both languages', async () => {
  const { en, it } = await interfaceTables();
  const used = new Set();
  for (const file of ['public/studio.js', 'public/workspace.js', 'public/master.js', 'public/wave.js', 'public/stems.js', 'public/writer.js',
    'public/score.js', 'public/pianoroll.js', 'public/cover.js']) {
    const source = await read(file);
    for (const key of keysIn(source, /\bt\(\s*'([^']+)'/g)) used.add(key);
    for (const key of keysIn(source, /key:\s*'([a-z-]+(?:\.[a-z-]+)+)'/g)) used.add(key);
    for (const key of keysIn(source, /\?\s*'([a-z-]+(?:\.[a-z-]+)+)'\s*:/g)) used.add(key);
    for (const key of keysIn(source, /:\s*'([a-z-]+(?:\.[a-z-]+)+)'[,)]/g)) used.add(key);
  }
  const prefixes = { 'status.': ['queued', 'running', 'pausing', 'paused', 'stopped', 'complete', 'failed'],
    'engine.': ['ready', 'warming', 'cold', 'failed', 'offline', 'unloaded', 'unknown'], 'memory.': ['free', 'reload', 'freeing', 'starting'],
    'empty.': ['unloaded', 'warming', 'offline', 'search', 'liked', 'project', 'none'],
    'empty.copy.': ['search', 'liked', 'project', 'none', 'offline'], 'stage.': ['plan', 'abc', 'music'],
    'convert.format.': ['mp3', 'flac', 'wav', 'm4a', 'ogg', 'opus'] };
  for (const [prefix, names] of Object.entries(prefixes)) {
    used.delete(prefix);
    for (const name of names) used.add(prefix + name);
  }
  assert.ok(used.size > 80, 'keys found: ' + used.size);
  for (const key of used) {
    assert.ok(key in en, 'English text missing: ' + key);
    assert.ok(key in it, 'Italian text missing: ' + key);
  }
  for (const key of Object.keys(en)) assert.ok(key in it, 'Italian text missing: ' + key);
});

test('fixed texts of the page have an Italian translation', async () => {
  const { en, it } = await interfaceTables();
  const page = await read('public/index.html');
  const keys = keysIn(page, /data-i18n="([^"]+)"/g);
  for (const list of keysIn(page, /data-i18n-attr="([^"]+)"/g)) {
    for (const pair of list.split(';')) keys.push(pair.split(':')[1]);
  }
  assert.ok(keys.length > 100, 'keys found: ' + keys.length);
  for (const key of keys) assert.ok(key in it, 'Italian text missing: ' + key);
  for (const key of Object.keys(it)) assert.ok(keys.includes(key) || key in en, 'Italian text not used: ' + key);
});

test('server messages exist in both languages', async () => {
  const used = new Set();
  for (const file of ['server.mjs', 'engine.mjs', 'adapters.mjs', 'library.mjs', 'lora-merge.mjs', 'media.mjs', 'mastering.mjs', 'stems.mjs', 'writer.mjs', 'cover.mjs']) {
    const source = await read(file);
    for (const key of keysIn(source, /\b(?:fail|note|error)\(\s*'([a-z-]+\.[a-z-]+)'/g)) used.add(key);
    if (file === 'cover.mjs') for (const key of keysIn(source, /'(covers\.[a-z-]+)'/g)) used.add(key);
    if (['media.mjs', 'mastering.mjs', 'stems.mjs', 'writer.mjs', 'cover.mjs'].includes(file)) continue;   // their other quoted names are file names (cover.png), not messages
    for (const key of keysIn(source, /[?:]\s*'((?:engine|request|title|project|export|text|draft|option|song|id|cover|preset|bookmark|lora|port)\.[a-z-]+)'/g)) used.add(key);
    for (const key of keysIn(source, /key:\s*'([a-z-]+\.[a-z-]+)'/g)) used.add(key);
  }
  assert.ok(used.size > 40, 'keys found: ' + used.size);
  for (const key of used) {
    assert.ok(key in catalogs.en, 'English message missing: ' + key);
    assert.ok(key in catalogs.it, 'Italian message missing: ' + key);
  }
  assert.deepEqual(Object.keys(catalogs.it).sort(), Object.keys(catalogs.en).sort());
});
