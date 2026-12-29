import fs from 'node:fs';
import path from 'node:path';
import { dataFolder, keepOutOfGit, loadForeignSettings, loadJson, projectId, saveJson } from './project.mjs';

const MISSING = /command not found|not recognized as|no module named|cannot find module|unknown command|: not found/i;
const NEARBY = 6;
const SESSIONS_TO_BELIEVE = 2;
const MAX_COMMANDS = 4;

function commandWords(line) {
  const parts = line.split(/&&|\|\||;|\|/).map((part) => part.trim()).filter((part) => part && !/^(?:cd|export|set|source)\b/.test(part));
  return (parts[0] ?? '').replace(/^(?:\w+=\S*(?:\s+|$))+/, '').split(/\s+/).filter(Boolean);
}

function repair(failed, worked) {
  const at = worked.indexOf(failed[0]);
  if (at > 0 && at <= 3) return [failed[0], worked.slice(0, at + 1).join(' ')];
  const alike = worked[0] && failed[0] !== worked[0] && (worked[0].includes(failed[0]) || failed[0].includes(worked[0]));
  if (alike && failed.length > 1 && failed.slice(1).join(' ') === worked.slice(1).join(' ')) return [failed[0], worked[0]];
  return null;
}

export function workingCommands(entries) {
  const found = new Map();
  const runs = entries.filter(({ k, n }) => (k === 'run' || k === 'fail') && ['Bash', 'PowerShell'].includes(n));
  runs.forEach((run, i) => {
    const words = commandWords(run.x);
    if (run.k === 'run') {
      for (const [key, fact] of found) if (fact.failed === words[0]) found.delete(key);
      return;
    }
    if (!words.length || !MISSING.test(run.e ?? '')) return;
    const next = runs.slice(i + 1).filter(({ s }) => s === run.s).slice(0, NEARBY).filter(({ k }) => k === 'run');
    const pair = next.map(({ x }) => repair(words, commandWords(x))).find(Boolean);
    if (!pair) return;
    const key = pair.join('\0');
    const fact = found.get(key) ?? { failed: pair[0], works: pair[1], sessions: new Set() };
    fact.sessions.add(run.s);
    found.set(key, fact);
  });
  return [...found.values()]
    .filter(({ sessions }) => sessions.size >= SESSIONS_TO_BELIEVE)
    .slice(-MAX_COMMANDS)
    .map(({ failed, works }) => ({ failed, works }));
}

const OPTIONAL_TOOLS = [
  'CronCreate', 'CronDelete', 'CronList', 'DesignSync', 'EnterWorktree', 'ExitWorktree', 'ListAgents', 'Monitor',
  'NotebookEdit', 'PushNotification', 'ReportFindings', 'ScheduleWakeup', 'SendMessage', 'Workflow',
];
const PROMPTS_NEEDED = 10;
const SESSIONS_NEEDED = 3;

const switchedFile = (root) => dataFolder('tools', `${projectId(root)}.json`);
export const switchedOff = (root) => loadJson(switchedFile(root)) ?? [];

export function unusedTools(root, entries) {
  const sessions = new Set(entries.map(({ s }) => s));
  if (sessions.size < SESSIONS_NEEDED || entries.filter(({ k }) => k === 'ask').length < PROMPTS_NEEDED) return null;
  const used = new Set(entries.map(({ n }) => n));
  if (fs.readdirSync(root).some((name) => name.endsWith('.ipynb'))) used.add('NotebookEdit');
  return OPTIONAL_TOOLS.filter((name) => !used.has(name) && !switchedOff(root).includes(name));
}

function settings(root) {
  const file = path.join(root, '.claude', 'settings.local.json');
  for (const part of [path.dirname(file), file]) {
    if (fs.lstatSync(part, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error(`${part} is a link, so it was left alone.`);
  }
  return { file, content: loadForeignSettings(file) };
}

function write({ file, content }, root) {
  const isNew = !fs.existsSync(file);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(content, null, 2)}\n`);
  if (isNew) keepOutOfGit(root, '.claude/settings.local.json');
}

export function switchToolsOff(root, names) {
  const current = settings(root);
  const denied = current.content.permissions?.deny ?? [];
  const added = names.filter((name) => !denied.includes(name));
  current.content.permissions = { ...current.content.permissions, deny: [...denied, ...added] };
  write(current, root);
  saveJson(switchedFile(root), [...new Set([...switchedOff(root), ...added])]);
  return added;
}

export function switchToolsOn(root) {
  const names = switchedOff(root);
  if (!names.length) return [];
  const current = settings(root);
  const permissions = current.content.permissions ?? {};
  permissions.deny = (permissions.deny ?? []).filter((name) => !names.includes(name));
  if (!permissions.deny.length) delete permissions.deny;
  if (Object.keys(permissions).length) current.content.permissions = permissions;
  else delete current.content.permissions;
  write(current, root);
  saveJson(switchedFile(root), []);
  return names;
}

const SOURCE = /\.(?:c|cc|cpp|cs|css|dart|go|h|hpp|html|java|js|jsx|kt|lua|mjs|cjs|mq4|mq5|mqh|php|pine|py|rb|rs|scss|sh|sql|svelte|swift|ts|tsx|vue)$/i;
const NOT_OURS = /(?:^|\/)(?:vendor|third_party|node_modules|dist|build)\/|\.min\.|\.lock$/i;
const TEST = /(?:^|\/)(?:tests?|__tests__|spec)\/|[._-](?:test|spec)\.|(?:^|\/)test_/i;

export const isTest = (name) => TEST.test(name) && !NOT_OURS.test(name);
export const isOwnSource = (name) => SOURCE.test(name) && !NOT_OURS.test(name) && !TEST.test(name);

export const tokensIn = (file) => Math.ceil(fs.readFileSync(file, 'utf8').length / 4);

export function size(root, names) {
  const files = names.filter(isOwnSource).flatMap((name) => {
    try {
      return [{ name, tokens: tokensIn(path.join(root, name)) }];
    } catch {
      return [];
    }
  }).sort((a, b) => b.tokens - a.tokens);
  return { files, total: files.reduce((sum, { tokens }) => sum + tokens, 0) };
}
