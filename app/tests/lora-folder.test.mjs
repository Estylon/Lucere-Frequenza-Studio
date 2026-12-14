// Names of the LoRAs read from the user's own folder: "dir:<path inside the folder>", never a way out of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { diary, folderParts } from '../adapters.mjs';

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

test('the trainer\'s diary gives each saved version its held-out loss, and marks the lowest', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'frequenza-diary-'));
  try {
    const events = [
      { t: 'val', step: 10, epoch: 1, train: 1.2, held: 0.91 }, { t: 'saved', file: 'run_lora-e01.safetensors', epoch: 1, step: 10 },
      { t: 'val', step: 20, epoch: 2, train: 1.0, held: 0.84 }, { t: 'saved', file: 'run_lora-e02.safetensors', epoch: 2, step: 20 },
      { t: 'val', step: 30, epoch: 3, train: 0.9, held: 0.88 }, { t: 'saved', file: 'run_lora-e03.safetensors', epoch: 3, step: 30 },
      { t: 'saved', file: 'lora-stopped.safetensors', epoch: 3.5, step: 35 }
    ];
    await writeFile(join(dir, 'progress.jsonl'), events.map(event => JSON.stringify(event)).join('\n') + '\nnot json\n');
    assert.deepEqual(await diary(dir), {
      'run_lora-e01.safetensors': { held: 0.91 },
      'run_lora-e02.safetensors': { held: 0.84, best: true },
      'run_lora-e03.safetensors': { held: 0.88 }
    });
    assert.deepEqual(await diary(join(dir, 'missing')), {});
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
