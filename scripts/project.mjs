import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SCRIPT = path.join(PLUGIN, 'scripts', 'memory.mjs');

const SKIPPED_FOLDERS = new Set(['.git', 'node_modules', '.venv', 'venv', '__pycache__', 'dist', 'build']);
const MAX_WALKED_FILES = 20000;

export const WORK_FOLDER = '.claude/worktrees';

export const hash = (data) => createHash('sha256').update(data).digest('hex');

export function localTime(t) {
  const time = new Date(t);
  if (/^\d{4}-\d\d-\d\d$/.test(t) || Number.isNaN(time.getTime())) return String(t);
  const two = (value) => String(value).padStart(2, '0');
  return `${time.getFullYear()}-${two(time.getMonth() + 1)}-${two(time.getDate())} ${two(time.getHours())}:${two(time.getMinutes())}`;
}
export const localDate = (t) => localTime(t).slice(0, 10);

export function loadJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

export function loadForeignSettings(file) {
  const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '') : '';
  if (!text.trim()) return {};
  let content = null;
  try {
    content = JSON.parse(text);
  } catch {
  }
  if (content && typeof content === 'object' && !Array.isArray(content)) return content;
  throw new Error(`${file} is not valid JSON, so it was left alone.`);
}

export function saveJson(file, value, options) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value), options);
}

export function folderKey(root) {
  const real = fs.realpathSync.native(root);
  return process.platform === 'win32' ? real.toLowerCase() : real;
}

export const projectId = (root) => hash(folderKey(root)).slice(0, 32);

export function projectFiles(root) {
  const git = spawnSync('git', ['ls-files', '-coz', '--exclude-standard'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    windowsHide: true,
  });
  const names = git.status === 0 ? [...new Set(git.stdout.split('\0').filter(Boolean))] : walk(root);
  return names.filter((name) => !name.startsWith(`${WORK_FOLDER}/`));
}

export function walk(root, { skip = SKIPPED_FOLDERS } = {}) {
  const files = [];
  const folders = [''];
  while (folders.length && files.length < MAX_WALKED_FILES) {
    const folder = folders.pop();
    let children = [];
    try {
      children = fs.readdirSync(path.join(root, folder), { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of children) {
      const name = folder ? `${folder}/${entry.name}` : entry.name;
      if (entry.isFile()) files.push(name);
      else if (entry.isDirectory() && !skip.has(entry.name)) folders.push(name);
    }
  }
  return files;
}

export function keepOutOfGit(root, line) {
  const exclude = path.join(root, '.git', 'info', 'exclude');
  if (!fs.statSync(path.join(root, '.git'), { throwIfNoEntry: false })?.isDirectory()) return;
  const old = fs.existsSync(exclude) ? fs.readFileSync(exclude, 'utf8') : '';
  if (old.split(/\r?\n/).includes(line)) return;
  fs.mkdirSync(path.dirname(exclude), { recursive: true });
  fs.appendFileSync(exclude, `\n${line}\n`);
}

export const dataFolder = (...parts) => path.join(os.homedir(), '.session-memory', ...parts);

export const settings = () => loadJson(dataFolder('settings.json')) ?? {};
export const saveSettings = (changes) => saveJson(dataFolder('settings.json'), { ...settings(), ...changes });

export const recordFolder = (root) => dataFolder('activity', projectId(root));

export function loadLines(file) {
  let text = '';
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return [];
  }
  return text.split('\n').flatMap((line) => {
    try {
      return line ? [JSON.parse(line)] : [];
    } catch {
      return [];
    }
  });
}

export function addLines(file, values) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.appendFileSync(file, values.map((value) => `${JSON.stringify(value)}\n`).join(''), { mode: 0o600 });
}

export function runDetached(...args) {
  fs.mkdirSync(dataFolder(), { recursive: true });
  spawn(process.execPath, [SCRIPT, ...args], { cwd: dataFolder(), detached: true, stdio: 'ignore', windowsHide: true }).unref();
}
