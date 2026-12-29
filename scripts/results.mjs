import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { withoutPrivate } from './activity.mjs';
import { rank } from './notes.mjs';
import { dataFolder, loadJson, localTime, recordFolder, saveJson, saveSettings, settings } from './project.mjs';
import { redact } from './secrets.mjs';

const DAYS = 7;
const MAX_TEXT = 20000;
const MAX_BYTES = 50 * 1024 * 1024;
const MOST_RANKED = 200;
const PRINTS_KEYS = /\b(?:printenv|secrets?|credentials?|passwords?|auth token|private[-_ ]?key)\b|(?:^|[;&|]\s*)(?:env|set|export)\s*(?:$|[;&|])|\benv:/i;
const PRIVATE_FILE = /(?:^|[\s"'=:/\\])(?:\.env\b|id_(?:rsa|dsa|ecdsa|ed25519)\b|[^\s"']*\.(?:pem|key|p12|pfx)\b)/i;

const folderOf = (root) => path.join(recordFolder(root), 'results');
export const resultsOn = () => settings().results !== 'off';

function stored(root) {
  const folder = folderOf(root);
  return (fs.existsSync(folder) ? fs.readdirSync(folder) : []).filter((name) => name.endsWith('.json')).map((name) => {
    const file = path.join(folder, name);
    const { size, mtimeMs: time } = fs.statSync(file);
    return { id: name.slice(0, -5), file, size, time };
  }).sort((a, b) => a.time - b.time);
}

function shorten(output) {
  const margin = 2 * MAX_TEXT;
  const parts = output.length > 2 * margin ? [output.slice(0, margin), output.slice(-margin)] : [output];
  const [start, end = start] = parts.map((part) => redact(withoutPrivate(part)));
  if (parts.length === 1 && start.length <= MAX_TEXT) return start;
  return `${start.slice(0, MAX_TEXT / 2)}\n\n[... the middle was not kept ...]\n\n${end.slice(-MAX_TEXT / 2)}`;
}

export function keepResult(root, command, output) {
  const text = String(output ?? '').trim();
  if (!resultsOn() || process.env.SESSION_MEMORY_ACTIVITY === 'off' || !text) return null;
  if (PRINTS_KEYS.test(command) || PRIVATE_FILE.test(command)) return null;
  const id = randomBytes(4).toString('hex');
  fs.mkdirSync(folderOf(root), { recursive: true, mode: 0o700 });
  saveJson(path.join(folderOf(root), `${id}.json`), { t: new Date().toISOString(), command: redact(String(command)).slice(0, 1000), text: shorten(text) }, { mode: 0o600 });
  return id;
}

export function forgetOldResults(root) {
  const oldest = Date.now() - DAYS * 24 * 60 * 60 * 1000;
  const all = stored(root);
  let left = all.reduce((sum, { size }) => sum + size, 0);
  for (const { file, size, time } of all) {
    if (time >= oldest && left <= MAX_BYTES) break;
    fs.rmSync(file, { force: true });
    left -= size;
  }
}

export function showResult(root, id) {
  const { t, command, text } = loadJson(path.join(folderOf(root), `${id}.json`)) ?? {};
  if (!text) throw new Error(`There is no result ${id} on this computer. They are kept for ${DAYS} days.`);
  return `${localTime(t)}, ${command}\n\n${text}`;
}

export function searchResults(root, query, limit = 3) {
  const words = query.toLowerCase().split(/\s+/).filter((word) => word.length > 2);
  if (!words.length) return [];
  const matches = (text) => words.some((word) => text.toLowerCase().includes(word));
  const candidates = [];
  for (const { id, file } of stored(root).reverse()) {
    if (candidates.length === MOST_RANKED) break;
    const { t, command, text } = loadJson(file) ?? {};
    if (text && matches(text)) candidates.push({ id, t, command, title: command, text });
  }
  return rank(candidates, query).slice(0, limit)
    .map(({ id, t, command, text }) => ({ id, t, command, lines: text.split('\n').filter(matches).slice(0, 3).map((line) => line.trim().slice(0, 200)) }));
}

export function resultsState(root) {
  if (!resultsOn()) return 'off.';
  const all = stored(root);
  const megabytes = all.reduce((sum, { size }) => sum + size, 0) / 1024 / 1024;
  return `on. In this project: ${all.length} kept for ${DAYS} days, ${megabytes < 0.1 ? 'under 0.1' : megabytes.toFixed(1)} MB of at most ${MAX_BYTES / 1024 / 1024} MB.`;
}

export function switchResults(value) {
  saveSettings({ results: value });
  if (value === 'on') return 'The full output of commands is kept from now on, on this computer only.';
  const all = dataFolder('activity');
  for (const project of fs.existsSync(all) ? fs.readdirSync(all) : []) fs.rmSync(path.join(all, project, 'results'), { recursive: true, force: true });
  return 'The full output of commands is not kept any more, and what was kept is deleted.';
}
