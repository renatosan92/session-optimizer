import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { dataFolder, hash, projectId, saveSettings, settings } from './project.mjs';

const NPM = 'https://registry.npmjs.org';
const DOWNLOADS = [
  {
    url: `${NPM}/onnxruntime-common/-/onnxruntime-common-1.31.1.tgz`,
    sha256: '967acac0c2a22122461e526aeda07305da7289d94f276920d8a6919483f07bfc',
    keep: (name) => (/^package\/(?:package\.json|dist\/esm\/[\w-]+\.js(?:on)?)$/.test(name) ? `node_modules/onnxruntime-common/${name.slice(8)}` : null),
  },
  {
    url: `${NPM}/onnxruntime-web/-/onnxruntime-web-1.31.1.tgz`,
    sha256: 'bdccdb9fbb9ab537247c0c734e9b1d2b1b338b4f2a09faa58f0dc1cfa27c312c',
    keep: (name) => (/^package\/dist\/(?:ort\.node\.min\.mjs|ort-wasm-simd-threaded\.(?:mjs|wasm))$/.test(name) ? path.basename(name) : null),
  },
  {
    url: 'https://chroma-onnx-models.s3.amazonaws.com/all-MiniLM-L6-v2/onnx.tar.gz',
    sha256: '913d7300ceae3b2dbc2c50d1de4baacab4be7b9380491c27fab7418616a16ec3',
    keep: (name) => (/^onnx\/(?:model\.onnx|vocab\.txt)$/.test(name) ? path.basename(name) : null),
  },
];

const SIZE = 384;
const MAX_WORD_PIECES = 128;
const BATCH = 16;
const NEW_PER_SEARCH = 120;
const LEAST_ALIKE = 0.25;

const modelFolder = () => dataFolder('meaning', 'model');
export const meaningOn = () => settings().meaning === 'on' && fs.existsSync(path.join(modelFolder(), 'model.onnx'));

function* untar(archive) {
  for (let at = 0; at + 512 <= archive.length && archive[at];) {
    const field = (from, length) => archive.toString('utf8', at + from, at + from + length).split('\0')[0];
    const length = parseInt(field(124, 12).trim() || '0', 8);
    const prefix = field(345, 155);
    yield [`${prefix ? `${prefix}/` : ''}${field(0, 100)}`, archive.subarray(at + 512, at + 512 + length)];
    at += 512 + Math.ceil(length / 512) * 512;
  }
}

export async function installMeaning() {
  if (!fs.existsSync(path.join(modelFolder(), 'model.onnx'))) {
    const temporary = `${modelFolder()}.${process.pid}`;
    try {
      for (const { url, sha256, keep } of DOWNLOADS) {
        const answer = await fetch(url);
        if (!answer.ok) throw new Error(`${new URL(url).host} answered ${answer.status}.`);
        const packed = Buffer.from(await answer.arrayBuffer());
        if (createHash('sha256').update(packed).digest('hex') !== sha256) throw new Error(`The file from ${new URL(url).host} is not the expected one.`);
        for (const [name, content] of untar(gunzipSync(packed))) {
          const kept = keep(name);
          if (!kept) continue;
          fs.mkdirSync(path.dirname(path.join(temporary, kept)), { recursive: true });
          fs.writeFileSync(path.join(temporary, kept), content);
        }
      }
      fs.rmSync(modelFolder(), { recursive: true, force: true });
      fs.renameSync(temporary, modelFolder());
    } finally {
      fs.rmSync(temporary, { recursive: true, force: true });
    }
  }
  saveSettings({ meaning: 'on' });
}

export function removeMeaning() {
  saveSettings({ meaning: 'off' });
  fs.rmSync(dataFolder('meaning'), { recursive: true, force: true });
}

export function wordPieces(text, vocabulary) {
  const pieces = [];
  const plain = text.toLowerCase().normalize('NFD').replace(/\p{Mn}/gu, '');
  for (const word of plain.match(/[\p{Script=Han}]|[^\s\p{P}\p{S}\p{Script=Han}]+|[\p{P}\p{S}]/gu) ?? []) {
    const parts = [];
    for (let start = 0; start < word.length;) {
      let end = word.length;
      const piece = () => (start ? '##' : '') + word.slice(start, end);
      while (end > start && !vocabulary.has(piece())) end -= 1;
      if (end === start) {
        parts.splice(0, Infinity, '[UNK]');
        break;
      }
      parts.push(piece());
      start = end;
    }
    pieces.push(...parts);
    if (pieces.length >= MAX_WORD_PIECES - 2) break;
  }
  return ['[CLS]', ...pieces.slice(0, MAX_WORD_PIECES - 2), '[SEP]'].map((piece) => vocabulary.get(piece));
}

let loaded;
async function load() {
  const ort = await import(pathToFileURL(path.join(modelFolder(), 'ort.node.min.mjs')));
  ort.env.wasm.numThreads = 1;
  const vocabulary = new Map(fs.readFileSync(path.join(modelFolder(), 'vocab.txt'), 'utf8').split(/\r?\n/).map((piece, i) => [piece, i]));
  const session = await ort.InferenceSession.create(fs.readFileSync(path.join(modelFolder(), 'model.onnx')), { executionProviders: ['wasm'] });
  return { ort, vocabulary, session };
}

async function embed(texts) {
  loaded ??= load();
  const { ort, vocabulary, session } = await loaded;
  const coded = texts.map((text) => wordPieces(text, vocabulary));
  const width = Math.max(...coded.map(({ length }) => length));
  const shape = [texts.length, width];
  const table = (numberFor) => {
    const cells = new BigInt64Array(texts.length * width);
    coded.forEach((ids, row) => ids.forEach((id, i) => { cells[row * width + i] = BigInt(numberFor(id)); }));
    return new ort.Tensor('int64', cells, shape);
  };
  const { last_hidden_state: output } = await session.run({
    input_ids: table((id) => id), attention_mask: table(() => 1), token_type_ids: table(() => 0),
  });
  return coded.map(({ length }, row) => {
    const sum = new Float32Array(SIZE);
    for (let i = 0; i < length; i += 1) {
      for (let j = 0; j < SIZE; j += 1) sum[j] += output.data[(row * width + i) * SIZE + j];
    }
    const norm = Math.hypot(...sum);
    return sum.map((value) => value / norm);
  });
}

const ROW = 32 + SIZE * 4;
const vectorFile = (root) => dataFolder('meaning', `${projectId(root)}.bin`);

function loadVectors(root) {
  const vectors = new Map();
  if (!fs.existsSync(vectorFile(root))) return vectors;
  const rows = fs.readFileSync(vectorFile(root));
  for (let at = 0; at + ROW <= rows.length; at += ROW) {
    const from = rows.byteOffset + at;
    vectors.set(rows.toString('hex', at, at + 32), new Float32Array(rows.buffer.slice(from + 32, from + ROW)));
  }
  return vectors;
}

export async function indexTexts(root, texts, limit = NEW_PER_SEARCH) {
  const known = loadVectors(root);
  const missing = [...new Map(texts.map((text) => [hash(text), text]))].filter(([id]) => !known.has(id));
  const now = missing.slice(0, limit).sort((a, b) => a[1].length - b[1].length);
  for (let i = 0; i < now.length; i += BATCH) {
    const part = now.slice(i, i + BATCH);
    const numbers = await embed(part.map(([, text]) => text));
    fs.appendFileSync(vectorFile(root), Buffer.concat(part.flatMap(([id], n) => [Buffer.from(id, 'hex'), Buffer.from(numbers[n].buffer)])));
  }
  return missing.length - now.length;
}

export async function searchMeaning(root, items, query, limit = 6) {
  const left = await indexTexts(root, items.map(({ text }) => text));
  const vectors = loadVectors(root);
  const [wanted] = await embed([query]);
  const found = items
    .map((item) => ({ item, vector: vectors.get(hash(item.text)) }))
    .filter(({ vector }) => vector)
    .map(({ item, vector }) => ({ ...item, alike: vector.reduce((sum, value, i) => sum + value * wanted[i], 0) }))
    .filter(({ alike }) => alike >= LEAST_ALIKE)
    .sort((a, b) => b.alike - a.alike);
  return { found: found.slice(0, limit), left };
}
