// The merge on a tiny made-up model: W' = W + B·A · alpha/rank · strength, in BF16 and in F32,
// for a language-model LoRA and for a DiT LoRA.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mergeLora, readHeader } from '../lora-merge.mjs';

function safetensors(tensors, metadata) {
  const header = metadata ? { __metadata__: metadata } : {};
  const parts = [];
  let at = 0;
  for (const [name, { dtype, shape, data }] of Object.entries(tensors)) {
    const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    header[name] = { dtype, shape, data_offsets: [at, at + bytes.length] };
    parts.push(bytes);
    at += bytes.length;
  }
  const text = Buffer.from(JSON.stringify(header));
  const size = Buffer.alloc(8);
  size.writeBigUInt64LE(BigInt(text.length));
  return Buffer.concat([size, text, ...parts]);
}

const toBf16 = values => {
  const single = new Float32Array(values), bits = new Uint32Array(single.buffer);
  return Uint16Array.from(bits, value => (value + 0x7fff + ((value >>> 16) & 1)) >>> 16);
};
const fromBf16 = half => {
  const bits = Uint32Array.from(half, value => value << 16);
  return new Float32Array(bits.buffer);
};
const random = (count, scale) => Float32Array.from({ length: count }, (_, i) => Math.sin(i * 12.9898 + scale) * scale);

async function run(dtype) {
  const dir = await mkdtemp(join(tmpdir(), 'frequenza-merge-'));
  try {
    const rows = 6, cols = 5, rank = 2, alpha = 4, strength = 0.75;
    const weight = random(rows * cols, 0.5), other = random(7, 0.3);
    const A = random(rank * cols, 0.2), B = random(rows * rank, 0.1);
    const pack = values => dtype === 'BF16' ? toBf16(values) : values;
    const target = 'model.language_model.layers.3.mlp.down_proj.weight';
    await mkdir(join(dir, 'lm', 'loop'), { recursive: true });
    await writeFile(join(dir, 'lm', 'model.safetensors'), safetensors({
      'model.other.weight': { dtype, shape: [7], data: pack(other) },
      [target]: { dtype, shape: [rows, cols], data: pack(weight) }
    }));
    await writeFile(join(dir, 'lm', 'config.json'), '{}');
    await writeFile(join(dir, 'lm', 'loop', 'weights.safetensors'), 'loop');
    await writeFile(join(dir, 'lora.safetensors'), safetensors({
      '3/mlp/down_proj/A': { dtype: 'F32', shape: [rank, cols], data: A },
      '3/mlp/down_proj/B': { dtype: 'F32', shape: [rows, rank], data: B }
    }, { rank: String(rank), alpha: String(alpha), trigger: 'word' }));

    const result = await mergeLora({ baseDir: join(dir, 'lm'), loraFile: join(dir, 'lora.safetensors'), dest: join(dir, 'out'), strength, threads: 2 });
    assert.equal(result.matrices, 1);
    assert.equal(await readFile(join(dir, 'out', 'config.json'), 'utf8'), '{}');
    assert.equal(await readFile(join(dir, 'out', 'loop', 'weights.safetensors'), 'utf8'), 'loop');

    const merged = await readFile(join(dir, 'out', 'model.safetensors'));
    const { json, start } = await readHeader(join(dir, 'out', 'model.safetensors'));
    const view = name => {
      const [from, to] = json[name].data_offsets;
      const bytes = Uint8Array.from(merged.subarray(start + from, start + to));
      return dtype === 'BF16' ? new Uint16Array(bytes.buffer) : new Float32Array(bytes.buffer);
    };
    assert.deepEqual([...view('model.other.weight')], [...pack(other)], 'a weight without a LoRA must not change');

    const base = dtype === 'BF16' ? fromBf16(pack(weight)) : weight;
    const expected = new Float32Array(rows * cols);
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      let sum = 0;
      for (let k = 0; k < rank; k++) sum += B[i * rank + k] * A[k * cols + j];
      expected[i * cols + j] = base[i * cols + j] + sum * (alpha / rank) * strength;
    }
    assert.deepEqual([...view(target)], [...pack(expected)]);
    assert.notDeepEqual([...view(target)], [...pack(weight)]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('merges into a BF16 model', () => run('BF16'));
test('merges into an F32 model', () => run('F32'));

test('refuses a LoRA that does not fit the model', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'frequenza-merge-'));
  try {
    await mkdir(join(dir, 'lm'));
    await writeFile(join(dir, 'lm', 'model.safetensors'), safetensors({
      'model.language_model.layers.0.mlp.up_proj.weight': { dtype: 'F32', shape: [2, 2], data: new Float32Array(4) }
    }));
    await writeFile(join(dir, 'lora.safetensors'), safetensors({
      '0/mlp/up_proj/A': { dtype: 'F32', shape: [1, 3], data: new Float32Array(3) },
      '0/mlp/up_proj/B': { dtype: 'F32', shape: [2, 1], data: new Float32Array(2) }
    }, { rank: '1', alpha: '1' }));
    await assert.rejects(mergeLora({ baseDir: join(dir, 'lm'), loraFile: join(dir, 'lora.safetensors'), dest: join(dir, 'out'), strength: 1 }),
      error => error.key === 'lora.mismatch');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

// A DiT LoRA names the tensors of dit/weights.safetensors themselves and says target: dit in its metadata.
test('merges a DiT LoRA into a copy of the dit folder', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'frequenza-merge-'));
  try {
    const rows = 4, cols = 6, rank = 2, alpha = 2, strength = 1.5;
    const weight = random(rows * cols, 0.5), other = random(5, 0.3);
    const A = random(rank * cols, 0.2), B = random(rows * rank, 0.1);
    const target = 'model.transformer.layers.2.mlp.down_proj.weight';
    await mkdir(join(dir, 'dit', 'tokenizer'), { recursive: true });
    await writeFile(join(dir, 'dit', 'weights.safetensors'), safetensors({
      'model.silence_latents': { dtype: 'BF16', shape: [5], data: toBf16(other) },
      [target]: { dtype: 'BF16', shape: [rows, cols], data: toBf16(weight) }
    }));
    await writeFile(join(dir, 'dit', 'config.json'), '{}');
    await writeFile(join(dir, 'dit', 'tokenizer', 'tokenizer.json'), 'words');
    await writeFile(join(dir, 'lora.safetensors'), safetensors({
      [target + '.A']: { dtype: 'F32', shape: [rank, cols], data: A },
      [target + '.B']: { dtype: 'F32', shape: [rows, rank], data: B }
    }, { target: 'dit', rank: String(rank), alpha: String(alpha) }));

    const result = await mergeLora({ baseDir: join(dir, 'dit'), file: 'weights.safetensors', loraFile: join(dir, 'lora.safetensors'), dest: join(dir, 'out'), strength });
    assert.equal(result.matrices, 1);
    assert.equal(await readFile(join(dir, 'out', 'config.json'), 'utf8'), '{}');
    assert.equal(await readFile(join(dir, 'out', 'tokenizer', 'tokenizer.json'), 'utf8'), 'words');

    const merged = await readFile(join(dir, 'out', 'weights.safetensors'));
    const { json, start } = await readHeader(join(dir, 'out', 'weights.safetensors'));
    const view = name => {
      const [from, to] = json[name].data_offsets;
      return new Uint16Array(Uint8Array.from(merged.subarray(start + from, start + to)).buffer);
    };
    assert.deepEqual([...view('model.silence_latents')], [...toBf16(other)], 'a tensor without a LoRA must not change');
    const base = fromBf16(toBf16(weight)), expected = new Float32Array(rows * cols);
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      let sum = 0;
      for (let k = 0; k < rank; k++) sum += B[i * rank + k] * A[k * cols + j];
      expected[i * cols + j] = base[i * cols + j] + sum * (alpha / rank) * strength;
    }
    assert.deepEqual([...view(target)], [...toBf16(expected)]);
    // the same file is not a language-model LoRA: merged into lm/model.safetensors it finds nothing to change
    await mkdir(join(dir, 'lm'));
    await writeFile(join(dir, 'lm', 'model.safetensors'), safetensors({ 'model.other.weight': { dtype: 'F32', shape: [2], data: new Float32Array(2) } }));
    await assert.rejects(mergeLora({ baseDir: join(dir, 'lm'), loraFile: join(dir, 'lora.safetensors'), dest: join(dir, 'out2'), strength: 1 }),
      error => error.key === 'lora.mismatch');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
