import fs from 'node:fs';
import path from 'node:path';
import { findSecrets } from './secrets.mjs';

export const LOG_FILE = 'save-log.md';
export const MEMORY_FILES = ['progress.md', 'session.md', 'bugs-and-fixes.md', 'session-archive.md', LOG_FILE];

export function read(root, name) {
  try {
    const file = fs.realpathSync(path.join(root, name));
    const inside = path.relative(fs.realpathSync(root), file);
    if (inside.startsWith('..') || path.isAbsolute(inside)) return '';
    return fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  } catch {
    return '';
  }
}

const blankComments = (text) => text.replace(/<!--[\s\S]*?-->/g, (comment) => comment.replace(/[^\n]/g, ''));

export const withoutComments = (text) => blankComments(text).replace(/\n{3,}/g, '\n\n').trim();

export function clip(text, limit, name) {
  if (text.length <= limit) return text;
  const note = `\n[Cut here. Read ${name} for the rest.]`;
  return text.slice(0, limit - note.length) + note;
}

export function entries(text) {
  const sections = [];
  let inCode = false;
  blankComments(text).split('\n').forEach((content, index) => {
    if (/^\s*(```|~~~)/.test(content)) inCode = !inCode;
    if (!inCode && content.startsWith('## ')) sections.push({ title: content.slice(3).trim(), lines: [], line: index + 1 });
    sections.at(-1)?.lines.push(content);
  });
  return sections.map(({ title, lines, line }) => ({ title, line, text: lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() }));
}

const COMMON_WORDS = new Set((
  'a an and are as at be but by did do does for from had has have how i in is it its me my not of on or our ' +
  'that the their then there this to was we were what when where which who why with you your ' +
  'como con cual cuando de del donde el en era es fue la las lo los para pero por que se su un una y'
).split(' '));

const words = (text) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

const same = (a, b) => a === b || (Math.min(a.length, b.length) >= 3 && (a.startsWith(b) || b.startsWith(a)));

export function rank(candidates, query) {
  const wanted = [...new Set(words(query))].filter((word) => !COMMON_WORDS.has(word));
  const all = candidates.map((entry) => ({
    ...entry,
    titleWords: [...new Set(words(entry.title))],
    textWords: [...new Set(words(entry.text.replace(/\*\*[^*\n]+:\*\*/g, '')))],
    matched: [],
    titleMatched: [],
    score: 0,
  }));
  for (const word of wanted) {
    const hits = all.map((entry) => entry.textWords.some((other) => same(word, other)));
    const weight = Math.log(1 + all.length / hits.filter(Boolean).length);
    all.forEach((entry, i) => {
      if (!hits[i]) return;
      const inTitle = entry.titleWords.some((other) => same(word, other));
      entry.matched.push(word);
      if (inTitle) entry.titleMatched.push(word);
      entry.score += inTitle ? weight * 2 : weight;
    });
  }
  return all.filter((entry) => entry.score > 0).sort((a, b) => b.score - a.score);
}

export function search(root, query, limit = 5) {
  const notes = MEMORY_FILES.flatMap((file) => entries(read(root, file)).map((entry) => ({ ...entry, file })));
  return rank(notes, query).slice(0, limit);
}

const VAGUE_WORDS = new Set((
  'add bug bugs change code error errors file files fix fixed help issue make need new now please problem ' +
  'project run test use want work working ' +
  'arregla arreglar cambia cambiar codigo error errores haz hacer necesito problema proyecto quiero'
).split(' '));

export function related(root, message, limit = 3) {
  const wanted = [...new Set(words(message))].filter((word) => !COMMON_WORDS.has(word) && !VAGUE_WORDS.has(word));
  if (!wanted.length) return [];
  const enough = Math.max(2, Math.ceil(wanted.length / 4));
  return search(root, wanted.join(' '), Infinity)
    .filter(({ matched, titleMatched }) =>
      matched.length >= enough || (wanted.length <= 6 && titleMatched.some((word) => word.length >= 4)))
    .slice(0, limit);
}

export function bugsAbout(root, file) {
  const wanted = file.split(path.sep).join('/');
  const names = (token) => {
    const name = token.replace(/\\/g, '/').replace(/:\d+(:\d+)?$/, '').replace(/^(\.{0,2}\/)+/, '').replace(/[./]+$/, '');
    return name !== '' && (name === wanted || wanted.endsWith(`/${name}`));
  };
  const paths = (text) => text.match(/[\p{L}\p{N}_.@/\\-]+/gu) ?? [];
  return entries(read(root, 'bugs-and-fixes.md')).filter(({ text }) => {
    const listed = paths(text.match(/^\*\*Files:\*\*(.*)$/m)?.[1] ?? '');
    const quoted = [...text.matchAll(/`([^`\n]+)`/g)].map((match) => match[1]);
    const mentioned = paths(text).filter((token) => /\.[^./\\]/.test(token));
    return [...listed, ...quoted, ...mentioned].some(names);
  });
}

function doneWithoutProof(root) {
  const done = entries(read(root, 'progress.md')).find(({ title }) => title.toLowerCase() === 'done');
  if (!done) return [];
  const items = [];
  done.text.split('\n').forEach((content, index) => {
    if (/^(?:[-*+]|\d+[.)]) /.test(content)) items.push({ line: done.line + index, text: content });
    else if (items.length) items.at(-1).text += ` ${content.trim()}`;
  });
  return items.filter(({ text }) => !/\((?:checked: *[^\s)]|not verified\b)/i.test(text));
}

export const secretsInNotes = (root) => MEMORY_FILES.flatMap((name) =>
  findSecrets(read(root, name)).map(({ line, kind }) => `${name}:${line}: possible ${kind}`));

export const problemsInNotes = (root) => [
  ...secretsInNotes(root),
  ...doneWithoutProof(root).map(({ line }) => `progress.md:${line}: done item without "(checked: ...)" or "(not verified)"`),
];
