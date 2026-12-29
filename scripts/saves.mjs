import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { LOG_FILE, MEMORY_FILES, entries, read } from './notes.mjs';
import { dataFolder, hash, loadJson, localTime, projectFiles, projectId, saveJson } from './project.mjs';

const MAX_BYTES = 10 * 1024 * 1024;
export const PRIVATE = /(?:^|\/)(?:\.env(?:\..*)?|id_(?:rsa|dsa|ecdsa|ed25519)|[^/]*\.(?:pem|key|p12|pfx))$/i;
const MAX_NAMES = 15;

const HEADER = `# Save log

<!-- Written by session-optimizer, newest first. Each save has a restore point on the computer that made it.
     To undo one, ask Claude, or type /session-optimizer:undo and the number. -->
`;

const backups = (root) => dataFolder('backups', projectId(root));
const objectFile = (root, id) => path.join(backups(root), 'objects', id);
const inProject = (root, name) => path.join(root, ...name.split('/'));

export function savedNumbers(root) {
  const folder = backups(root);
  if (!fs.existsSync(folder)) return [];
  return fs.readdirSync(folder)
    .map((name) => name.match(/^(\d+)\.json$/)?.[1])
    .filter(Boolean)
    .map(Number)
    .sort((a, b) => a - b);
}

const load = (root, number) => loadJson(path.join(backups(root), `${number}.json`));

function takeSnapshot(root, last) {
  const known = last?.files ?? {};
  const files = {};
  for (const name of new Set([...projectFiles(root), ...Object.keys(known)])) {
    if (MEMORY_FILES.includes(name) || PRIVATE.test(name)) continue;
    const stat = fs.lstatSync(inProject(root, name), { throwIfNoEntry: false });
    if (!stat?.isFile()) continue;
    const entry = { size: stat.size, time: stat.mtimeMs, mode: stat.mode & 0o777 };
    const before = known[name];
    if (stat.size > MAX_BYTES) {
      files[name] = { ...entry, id: `large-${stat.size}-${stat.mtimeMs}`, large: true };
    } else if (before && before.size === entry.size && before.time === entry.time) {
      files[name] = before;
    } else {
      const content = fs.readFileSync(inProject(root, name));
      const id = hash(content);
      const stored = objectFile(root, id);
      if (!fs.existsSync(stored)) {
        fs.mkdirSync(path.dirname(stored), { recursive: true });
        fs.writeFileSync(`${stored}.${process.pid}`, gzipSync(content));
        fs.renameSync(`${stored}.${process.pid}`, stored);
      }
      files[name] = { ...entry, id };
    }
  }
  return files;
}

function difference(before, after) {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .sort()
    .map((name) => ({ name, before: before[name], after: after[name] }))
    .filter((change) => change.before?.id !== change.after?.id);
}

function nameList(names) {
  const shown = names.slice(0, MAX_NAMES).map((name) => `\`${name}\``).join(', ');
  return names.length > MAX_NAMES ? `${shown} and ${names.length - MAX_NAMES} more` : shown;
}

const OLD_NAMES = {
  'AGENTS.md': [['Written by the session-memory plugin, not by hand.', 'Written by the session-optimizer plugin, not by hand.']],
  [LOG_FILE]: [['<!-- Written by session-memory, newest first.', '<!-- Written by session-optimizer, newest first.'], ['/session-memory:undo', '/session-optimizer:undo']],
};

const withNewName = (name, text) => OLD_NAMES[name].reduce((result, [from, to]) => result.replaceAll(from, to), text);

export function renewNames(root) {
  return Object.keys(OLD_NAMES).filter((name) => {
    const old = read(root, name);
    const text = withNewName(name, old);
    if (text !== old) fs.writeFileSync(path.join(root, name), text);
    return text !== old;
  });
}

function writeLog(root, number, summary, changes) {
  const line = (label, list) => (list.length ? `- ${label}: ${nameList(list.map(({ name }) => name))}\n` : '');
  const entry =
    `\n## Save ${number}: ${summary}\n\n- When: ${localTime(new Date())}\n` +
    line('Changed', changes.filter(({ before, after }) => before && after)) +
    line('New', changes.filter(({ before }) => !before)) +
    line('Deleted', changes.filter(({ after }) => !after)) +
    line('Too large to restore', changes.filter(({ before, after }) => before?.large || after?.large)) +
    `- Undo: \`/session-optimizer:undo ${number}\`\n`;
  const old = withNewName(LOG_FILE, read(root, LOG_FILE)) || HEADER;
  const first = entries(old)[0];
  const lines = old.split('\n');
  const at = first ? first.line - 1 : lines.length;
  const above = lines.slice(0, at).join('\n').trimEnd();
  const below = lines.slice(at).join('\n');
  fs.writeFileSync(path.join(root, LOG_FILE), `${above}\n${entry}${below ? `\n${below}` : ''}`);
}

export function recordStart(root) {
  if (savedNumbers(root).length) return;
  saveJson(path.join(backups(root), '0.json'), { summary: 'the start, before the first save', files: takeSnapshot(root) });
}

export function forgetStart(root) {
  if (savedNumbers(root).join() === '0') fs.rmSync(backups(root), { recursive: true, force: true });
}

export function adopt(root, names) {
  const number = savedNumbers(root).at(-1);
  const last = load(root, number);
  const now = takeSnapshot(root, last);
  for (const name of names) if (now[name]) last.files[name] = now[name];
  saveJson(path.join(backups(root), `${number}.json`), last);
}

export function record(root, summary) {
  recordStart(root);
  const lastNumber = savedNumbers(root).at(-1);
  const last = load(root, lastNumber);
  const files = takeSnapshot(root, last);
  const changes = difference(last.files, files);
  if (!changes.length) return null;

  const text = summary.replace(/\s+/g, ' ').trim().slice(0, 200) || 'no description';
  const logged = entries(read(root, LOG_FILE)).map(({ title }) => Number(title.match(/^Save (\d+)/)?.[1] ?? 0));
  const number = Math.max(lastNumber, ...logged) + 1;
  saveJson(path.join(backups(root), `${number}.json`), { summary: text, files }, { flag: 'wx' });
  writeLog(root, number, text, changes);
  return number;
}

function currentId(root, name) {
  const stat = fs.lstatSync(inProject(root, name), { throwIfNoEntry: false });
  if (!stat) return undefined;
  return stat.isFile() ? hash(fs.readFileSync(inProject(root, name))) : 'not a file';
}

function apply(root, targets) {
  const real = fs.realpathSync(root);
  const ready = targets.map(({ name, target }) => {
    const file = inProject(root, name);
    let folder = path.dirname(file);
    while (!fs.existsSync(folder)) folder = path.dirname(folder);
    const inside = path.relative(real, fs.realpathSync(folder));
    if (inside === '..' || inside.startsWith(`..${path.sep}`) || path.isAbsolute(inside)) {
      throw new Error(`${name} is now outside the project.`);
    }
    return { file, target, content: target && gunzipSync(fs.readFileSync(objectFile(root, target.id))) };
  });
  for (const { file, target, content } of ready) {
    if (!target) {
      fs.rmSync(file, { force: true });
      continue;
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
    fs.chmodSync(file, target.mode);
  }
}

function find(root, number) {
  const save = load(root, number);
  if (!save) {
    throw new Error(`There is no restore point for save ${number} on this computer. If the project uses git, look for ` +
      'the change in its history.');
  }
  return save;
}

export function changesSince(root, number) {
  recordStart(root);
  const numbers = savedNumbers(root);
  const now = takeSnapshot(root, load(root, numbers.at(-1)));
  let from = number ?? numbers.at(-1);
  let changes = difference(find(root, from).files, now);
  if (!changes.length && number === undefined && numbers.length > 1) {
    from = numbers.at(-2);
    changes = difference(find(root, from).files, now);
  }
  if (!changes.length) return `Nothing changed since save ${from}.`;
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'session-optimizer-'));
  try {
    for (const side of ['before', 'after']) {
      fs.mkdirSync(path.join(folder, side));
      for (const change of changes.filter((entry) => entry[side] && !entry[side].large)) {
        const file = inProject(path.join(folder, side), change.name);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, gunzipSync(fs.readFileSync(objectFile(root, change[side].id))));
      }
    }
    const diff = spawnSync('git', ['-c', 'core.autocrlf=false', 'diff', '--no-index', '--no-color', '--no-prefix', 'before', 'after'], {
      cwd: folder, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true,
    });
    if (diff.error) throw new Error(`Git is needed to show the changes: ${diff.error.message}`);
    return `Changed since save ${from}: ${changes.map(({ name }) => name).join(', ')}\n\n${diff.stdout.trimEnd()}`;
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

const list = (names) => names.map((name) => `- ${name}`).join('\n');

export function undo(root, number) {
  const save = find(root, number);
  const previous = savedNumbers(root).filter((other) => other < number).at(-1);
  if (previous === undefined) throw new Error('This is the start, before the first save. There is nothing to undo.');
  const changes = difference(load(root, previous).files, save.files);

  const large = changes.filter(({ before, after }) => before?.large || after?.large).map(({ name }) => name);
  const usable = changes.filter(({ name }) => !large.includes(name));
  const pending = usable.filter(({ name, before }) => currentId(root, name) !== before?.id);
  const later = pending.filter(({ name, after }) => currentId(root, name) !== after?.id).map(({ name }) => name);
  if (later.length) {
    throw new Error(`Nothing was changed. These files changed again after save ${number}:\n${list(later)}\n` +
      `Undo the later saves that changed them first, or go back to an earlier save with "restore ${previous}".`);
  }
  if (!pending.length) return `Save ${number} is already undone.`;

  const kept = record(root, `work not saved before undoing save ${number}`);
  apply(root, pending.map(({ name, before }) => ({ name, target: before })));
  const made = record(root, `undid save ${number} (${save.summary})`);
  return report(`Save ${number} is undone: ${save.summary}.`, pending, large, kept, made);
}

export function restore(root, number) {
  const save = find(root, number);
  const kept = record(root, `work not saved before going back to save ${number}`);
  const now = load(root, savedNumbers(root).at(-1)).files;
  const changes = difference(now, save.files);
  const large = changes.filter(({ before, after }) => before?.large || after?.large).map(({ name }) => name);
  const usable = changes.filter(({ name }) => !large.includes(name));
  if (!usable.length) return `The project is already as it was after save ${number}.`;
  apply(root, usable.map(({ name, after }) => ({ name, target: after })));
  const made = record(root, `went back to save ${number} (${save.summary})`);
  return report(`The project is back as it was after save ${number}: ${save.summary}.`, usable, large, kept, made);
}

function report(first, changes, large, kept, made) {
  return [
    first,
    `Files put back:\n${list(changes.map(({ name }) => name))}`,
    large.length && `Too large to have a copy, so not put back:\n${list(large)}`,
    kept && `Work that was not saved yet was kept as save ${kept}.`,
    `To reverse this, undo save ${made}.`,
  ].filter(Boolean).join('\n');
}

export function log(root, summary) {
  renewNames(root);
  const isFirst = !savedNumbers(root).length;
  const number = record(root, summary);
  if (number) return `Logged as save ${number} in ${LOG_FILE}.`;
  if (isFirst) return 'This is the first save on this computer, so the project as it is now became restore point 0. Later saves are logged.';
  return `No project files changed since save ${savedNumbers(root).at(-1)}, so there is nothing to log.`;
}
