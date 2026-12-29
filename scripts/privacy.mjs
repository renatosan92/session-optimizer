import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { isProse, linesToHide, linesWithValue } from './loose.mjs';
import { projectFiles } from './project.mjs';
import { findSecrets, redact } from './secrets.mjs';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_SHOWN = 40;
const HIDDEN = '[hidden: not safe to show]';
const PART = 4000;
const OVERLAP = 300;
const MAX_BLOCK = 5000;

const PRIVATE_FILE = new RegExp(String.raw`(?:^|/)(?:[^/]*\.env(?:\.(?!example|sample|template|dist)[^/]*)?|\.npmrc|\.netrc|\.pgpass|id_(?:rsa|dsa|ecdsa|ed25519)|credentials[^/]*|[^/]*(?:secrets?|passwords?|contrase(?:ñ|n\u0303|n)as?|claves)\.(?:json|ya?ml|toml|txt|md|docx?|pdf)|[^/]*\.(?:pem|key|p12|pfx|jks|keystore|kdbx|ovpn|sqlite3?|db|mdb|log|bak|dump|csv|xlsx?|mbox))$`, 'i');
const QUOTED_VALUE = /(?:passw(?:or)?d|passphrase|\bpwd?|contrase(?:ñ|n\u0303|n)a|clave|credentials?|secret|token|api[_-]?key)["'`]?\s*[:=]\s*(["'`])[^"'`\s]{3,}\1/i;
const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g;

const TO_READ = /\.(?:md|mdx|markdown|txt|text|rst|adoc|org|rtf|csv|tsv|json|jsonl|xml|html?|srt|vcf|ics|sql|ya?ml)$/i;
const NO_CONTENT = /(?:^|\/)(?:package(?:-lock)?|tsconfig|composer|manifest)\.json$|(?:^|\/)(?:pnpm-lock\.yaml|licen[sc]e[^/]*)$/i;
const ABOUT_PEOPLE = /customer|client|contact|student|alumn|patient|pacient|member|miembro|people|persona|employee|emplead|staff|user|usuario|order|pedido|invoice|factura|payment|pago|debt|deuda|salar|address|direcci|phone|tel[eé]fono|diar[iy]|private|privad|personal/i;

const EMAIL = /[\w.%+-]+@([a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,})/gi;
const NOBODY = /^(?:example\.(?:com|org|net)|.*\.example|.*\.test|users\.noreply\.github\.com)$/i;
const USER_FOLDER = /(?:\/home\/|\/Users\/|\b[a-z]:[\\/]+Users[\\/]+)[\w.-]+/gi;

const GIT = ['-c', 'core.quotepath=off', '-c', 'diff.noprefix=false', '-c', 'diff.mnemonicprefix=false'];
const git = (root, ...args) => {
  const { status, stdout } = spawnSync('git', [...GIT, ...args], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true });
  return status === 0 ? stdout : null;
};

function secretIn(line) {
  for (let start = 0; start === 0 || start < line.length; start += PART - OVERLAP) {
    const part = line.slice(start, start + PART);
    const [found] = findSecrets(part);
    if (found) return { kind: found.kind, sure: true };
    if (redact(part) !== part || QUOTED_VALUE.test(part)) return POSSIBLE;
  }
  return null;
}

const POSSIBLE = { kind: 'possible password or key', sure: false };

function secretsIn(lines, file, look = secretIn) {
  const loose = isProse(file) ? linesWithValue(lines) : new Set();
  return lines.flatMap((line, index) => {
    const secret = look(line) ?? (loose.has(index) ? POSSIBLE : null);
    return secret ? [{ ...secret, line, index }] : [];
  });
}

function textOf(root, name) {
  const file = path.join(root, name);
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat?.isFile() || stat.size > MAX_FILE_BYTES) return null;
  const text = fs.readFileSync(file, 'utf8');
  return text.includes('\0') ? null : text;
}

function searchFiles(root) {
  const [secrets, people, skipped] = [[], new Set(), []];
  const names = projectFiles(root);
  for (const name of names) {
    const text = textOf(root, name);
    if (text === null) {
      if (fs.existsSync(path.join(root, name))) skipped.push(name);
      continue;
    }
    const lines = text.split(/\r?\n/);
    const inFile = secretsIn(lines, name);
    const hidden = new Set(inFile.map(({ index }) => index));
    secrets.push(...inFile.map((secret) => ({ ...secret, file: name, place: `${name}:${secret.index + 1}` })));
    lines.forEach((line, i) => {
      for (const [, domain] of line.matchAll(EMAIL)) if (!NOBODY.test(domain)) people.add(`${name}:${i + 1}: an address at ${domain}`);
      if (!hidden.has(i)) for (const [folder] of line.matchAll(USER_FOLDER)) people.add(`${name}:${i + 1}: ${folder}`);
    });
  }
  return { names, secrets, people: [...people], skipped };
}

async function searchHistory(root) {
  const found = new Map();
  const known = new Map();
  const look = (line) => {
    if (!known.has(line)) known.set(line, secretIn(line));
    return known.get(line);
  };
  let [commit, file, part, block] = ['', '', 'message', []];
  const endBlock = () => {
    const place = part === 'message' ? 'commit message' : file;
    for (const { line, kind, sure } of secretsIn(block, place, look)) {
      const key = `${place}\0${kind}`;
      if (!found.has(key)) found.set(key, { kind, sure, file: place, lines: new Set(), commits: new Set() });
      found.get(key).lines.add(line);
      found.get(key).commits.add(commit);
    }
    block = [];
  };
  const child = spawn('git', [...GIT, 'log', '--all', '-p', '-U0', '--no-color', '--no-ext-diff', '--no-textconv', '--no-renames',
    '--diff-merges=first-parent', '--date=short', '--format=%x01%h %ad%n%B'], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
  const ended = new Promise((resolve, reject) => { child.on('error', reject).on('close', resolve); });
  for await (const line of createInterface({ input: child.stdout, crlfDelay: Infinity })) {
    if (/^(?:\x01|diff --git |@@)/.test(line) || block.length >= MAX_BLOCK) endBlock();
    if (line.startsWith('\x01')) [commit, part] = [line.slice(1), 'message'];
    else if (line.startsWith('diff --git ')) part = 'header';
    else if (part === 'message') block.push(line);
    else if (line.startsWith('@@')) part = 'lines';
    else if (part === 'header' && line.startsWith('+++ ')) file = line.slice(4).replace(/^"?b\//, '').replace(/["\t]+$/, '');
    else if (part === 'lines' && line.startsWith('+')) block.push(line.slice(1));
  }
  endBlock();
  if (await ended !== 0) throw new Error('git could not read the whole history, so it was not checked.');
  return [...found.values()];
}

const section = (title, lines) => {
  if (!lines.length) return `${title}: none found`;
  const rest = lines.length - MAX_SHOWN;
  return [`${title}:`, ...lines.slice(0, MAX_SHOWN).map((line) => `- ${line}`), ...(rest > 0 ? [`- and ${rest} more`] : [])].join('\n');
};

export async function privacyReport(root) {
  const { names, secrets, people, skipped } = searchFiles(root);
  const report = [
    section('Keys and passwords in the files', secrets.filter(({ sure }) => sure).map(({ place, kind }) => `${place}: ${kind}`)),
    section('Private-looking files', names.filter((name) => PRIVATE_FILE.test(name))),
  ];
  const byFile = new Map();
  for (const { sure, file, index } of secrets) if (!sure) byFile.set(file, [...(byFile.get(file) ?? []), index + 1]);
  const possible = [...byFile].map(([file, lines]) => `${file}: line ${lines.join(', ')}`);
  const inside = git(root, 'rev-parse', '--is-inside-work-tree') !== null;
  if (inside && git(root, 'rev-parse', '--is-shallow-repository')?.trim() === 'true') report.push('This copy has only the newest part of the history. The rest was not checked.');
  if (inside && git(root, 'rev-list', '-n', '1', '--all')?.trim()) {
    const now = new Set(secrets.map(({ file, line }) => `${file}\0${line}`));
    const old = (await searchHistory(root)).map(({ commits, lines, ...item }) => {
      const kept = [...lines].filter((line) => now.has(`${item.file}\0${line}`)).length;
      const where = kept === lines.size ? 'in the files too' : kept ? 'some in the files, others only in the history' : 'only in the history';
      const all = [...commits];
      return { ...item, isHere: kept === lines.size, text: `${item.file}: ${item.kind}, ${where}, added in ${all.slice(0, 3).join(', ')}${all.length > 3 ? ` and ${all.length - 3} more commits` : ''}` };
    });
    const deleted = new Set(git(root, 'log', '--all', '--no-renames', '--diff-filter=D', '--format=', '--name-only').split('\n').filter(Boolean));
    const isPrivate = (name) => PRIVATE_FILE.test(name);
    const authors = new Set(git(root, 'log', '--all', '--format=%an <%ae>%n%cn <%ce>').split('\n').filter(Boolean));
    report.push(
      section('Keys and passwords in the git history', old.filter(({ sure }) => sure).map(({ text }) => text)),
      section('Deleted files with a private-looking name, still in the history', [...deleted].filter(isPrivate)),
      section('Other deleted files, still in the history', [...deleted].filter((name) => !isPrivate(name))),
      section('Names and addresses in the commits', [...authors]));
    possible.push(...old.filter(({ sure, isHere }) => !sure && !isHere).map(({ text }) => text));
  } else report.push('Git history: there is none.');
  report.push(
    section('Addresses and user folders in the files', people),
    section('Possible passwords, often ordinary code', possible),
    section('Files that could not be read as text', skipped));
  const toRead = names.filter((name) => TO_READ.test(name) && !NO_CONTENT.test(name) && !PRIVATE_FILE.test(name) && !skipped.includes(name));
  const [aboutPeople, others] = [true, false].map((about) => toRead.filter((name) => ABOUT_PEOPLE.test(name) === about));
  report.push(
    section('Not judged, and the name suggests people, money or something private. Read these first', aboutPeople),
    section('Not judged for personal details: other texts and data', others));
  if (inside && git(root, 'check-ignore', '-q', '.env') === null) report.push('.gitignore does not keep a file named .env out.');
  return report.join('\n\n');
}

export function readSafely(root, name) {
  const file = path.resolve(root, name);
  if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) throw new Error(`There is no file ${name}.`);
  const inside = path.relative(fs.realpathSync.native(root), fs.realpathSync.native(file)).replaceAll('\\', '/');
  if (inside.startsWith('../') || path.isAbsolute(inside)) throw new Error('This reads only files of the project.');
  if (PRIVATE_FILE.test(inside)) throw new Error(`${name} looks like a private file, so it is not shown.`);
  const text = textOf(root, inside);
  if (text === null) throw new Error(`${name} is not a text file, or is too large.`);
  const lines = text.replace(PRIVATE_KEY, (key) => key.replace(/[^\r\n]+/g, HIDDEN)).split(/\r?\n/);
  const hidden = linesToHide(lines);
  lines.forEach((line, i) => { if (line === HIDDEN || secretIn(line)) hidden.add(i); });
  const shown = lines.map((line, i) => `${i + 1}: ${hidden.has(i) ? HIDDEN : line}`);
  const numbers = [...hidden].sort((a, b) => a - b).map((i) => i + 1);
  return [...shown, ...(numbers.length ? [`\nNot shown: line ${numbers.join(', ')}. They may also hold personal details.`] : [])].join('\n');
}
