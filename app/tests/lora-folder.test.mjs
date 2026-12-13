// Names of the LoRAs read from the user's own folder: "dir:<path inside the folder>", never a way out of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { folderParts } from '../adapters.mjs';

test('a LoRA of the folder is named by its path inside the folder', () => {
  assert.deepEqual(folderParts('dir:lora-e10'), ['lora-e10']);
  assert.deepEqual(folderParts('dir:my run/checkpoints/lora-e10'), ['my run', 'checkpoints', 'lora-e10']);
});

test('names that would leave the folder are refused', () => {
  for (const name of ['dir:', 'dir:../secret', 'dir:a/../../b', 'dir:a//b', 'dir:./a', 'dir:a\\b', 'dir:C:/Windows/x',
    'dir:/etc/x', 'dir:a/b/c/d/e', 'dir:a\u0000b']) {
    assert.equal(folderParts(name), null, name);
  }
});
