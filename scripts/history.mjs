import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { clean } from './activity.mjs';
import { folderKey, localDate, settings } from './project.mjs';
import { readDatabase } from './sqlite.mjs';

const MAX_TEXT = 6000;
const databaseFile = () => path.join(process.env.CLAUDE_MEM_DATA_DIR || path.join(os.homedir(), '.claude-mem'), 'claude-mem.db');

function plainFolder(folder) {
  const slashes = folder.replace(/\\/g, '/').replace(/\/+$/, '');
  return /^[a-z]:/i.test(slashes) ? slashes.toLowerCase() : slashes;
}

const turnedOn = () => settings().claudeMem !== 'off';
export const hasHistory = () => turnedOn() && fs.existsSync(databaseFile());

const withDatabase = (use) => readDatabase(databaseFile(), use);

const has = (database, table, column) => database.prepare(`PRAGMA table_info(${table})`).all().some(({ name }) => name === column);

const listOf = (value) => {
  try {
    const list = JSON.parse(value);
    return Array.isArray(list) ? list.map(String) : [];
  } catch {
    return [];
  }
};

function projectFolders(database) {
  const folders = new Map();
  const where = has(database, 'sdk_sessions', 'cwd') ? 'cwd' : 'NULL';
  for (const { project, cwd } of database.prepare(`SELECT DISTINCT project, ${where} AS cwd FROM sdk_sessions`).all()) {
    if (!folders.has(project)) folders.set(project, []);
    if (cwd) folders.get(project).push(plainFolder(cwd));
  }
  return folders;
}

function namesFor(database, root) {
  const here = plainFolder(folderKey(root));
  const projects = [...projectFolders(database)];
  const inside = projects.filter(([, folders]) => folders.some((folder) => folder === here || folder.startsWith(`${here}/`)));
  const moved = () => projects.filter(([name, folders]) =>
    name.toLowerCase() === path.basename(here).toLowerCase() && !folders.some((folder) => fs.existsSync(folder)));
  return (inside.length ? inside : moved()).map(([name]) => name);
}

function memories(database, names) {
  const items = [];
  const rows = (table, epoch, from = table, project = null) => {
    const name = project ?? (has(database, table, 'merged_into_project') ? "coalesce(nullif(merged_into_project, ''), project)" : 'project');
    const filter = names ? `WHERE ${name} IN (${names.map(() => '?').join(', ')})` : '';
    return database.prepare(`SELECT ${table}.*, ${name} AS its_project, ${epoch} AS its_time FROM ${from} ${filter}`).all(...(names ?? []));
  };
  const add = (row, type, title, text, files = []) => {
    if (!String(title ?? '').trim() && !text.trim()) return;
    items.push({ project: row.its_project || 'no project', t: new Date(Number(row.its_time)).toISOString(), type: String(type), title: String(title || text), text, files });
  };
  for (const row of rows('observations', 'created_at_epoch')) {
    const facts = listOf(row.facts).map((fact) => `- ${fact}`).join(' ');
    add(row, row.type, row.title, [row.subtitle, row.narrative || row.text, facts].filter(Boolean).join(' '),
      [...new Set([...listOf(row.files_modified), ...listOf(row.files_read)])]);
  }
  for (const row of rows('session_summaries', 'created_at_epoch')) {
    const parts = { Done: row.completed, Learned: row.learned, 'Looked into': row.investigated, Next: row.next_steps, Notes: row.notes };
    add(row, 'session', row.request, Object.entries(parts).filter(([, text]) => text).map(([name, text]) => `${name}: ${text}`).join(' '), listOf(row.files_edited));
  }
  if (has(database, 'user_prompts', 'prompt_text')) {
    const from = 'user_prompts LEFT JOIN sdk_sessions s ON s.content_session_id = user_prompts.content_session_id';
    for (const row of rows('user_prompts', 'user_prompts.created_at_epoch', from, 's.project')) add(row, 'asked', '', String(row.prompt_text ?? ''));
  }
  return items.sort((a, b) => (a.t < b.t ? -1 : 1));
}

function readSafely(use) {
  if (!hasHistory()) return [];
  try {
    return withDatabase(use);
  } catch (error) {
    if (process.env.SESSION_MEMORY_DEBUG) console.error(error);
    return [];
  }
}

export const history = (root) => readSafely((database) => {
  const names = namesFor(database, root);
  return names.length ? memories(database, names) : [];
});

export const allHistory = () => readSafely((database) => memories(database));

export const tidy = ({ project, t, type, title, text, files }) => ({
  project, t, type: clean(type, 40), title: clean(title, 160), text: clean(text, MAX_TEXT), files: files.slice(0, 12).map((name) => clean(name, 200)),
});

export function showHistory(memory) {
  const { t, type, title, text, files, project } = tidy(memory);
  return `${localDate(t)} ${project}, ${type}: ${title}${text.startsWith(title) ? '' : `\n${text}`}${files.length ? `\nFiles: ${files.join(', ')}` : ''}`;
}

export function historyState(root) {
  if (!turnedOn()) return 'off.';
  if (!hasHistory()) return 'none found on this computer.';
  try {
    const all = withDatabase((database) => memories(database).length);
    return `${all} memories, ${history(root).length} of them from this project. They are read where they are and not copied.`;
  } catch (error) {
    return `could not be read: ${clean(error.message, 200)}`;
  }
}
