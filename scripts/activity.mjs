import fs from 'node:fs';
import path from 'node:path';
import { rank } from './notes.mjs';
import { addLines, dataFolder, hash, loadJson, loadLines, localTime, recordFolder, saveJson } from './project.mjs';
import { redact } from './secrets.mjs';
import { shared } from './sync.mjs';

const MONTHS = 12;
const MAX_READ_BYTES = 8 * 1024 * 1024;
const LABELS = { ask: 'user asked', reply: 'Claude replied', edit: 'edited', read: 'read', run: 'ran', fail: 'failed', tool: 'used' };

const months = (root) =>
  (fs.existsSync(recordFolder(root)) ? fs.readdirSync(recordFolder(root)) : []).filter((name) => /^\d{4}-\d\d\.jsonl$/.test(name)).sort();

export const withoutPrivate = (text) => text.replace(/<private>[\s\S]*?(?:<\/private>|$)/gi, '[private]');

export function clean(text, limit) {
  return redact(withoutPrivate(String(text ?? '')).slice(0, 20000)).replace(/\s+/g, ' ').trim().slice(0, limit);
}

export const sessionId = (event) => hash(String(event.session_id)).slice(0, 8);

export function remember(root, event, kind, text, { tool, error, result, at = new Date() } = {}) {
  if (process.env.SESSION_MEMORY_ACTIVITY === 'off') return;
  const entry = { t: at.toISOString(), s: sessionId(event), k: kind, x: clean(text, 400) };
  if (tool) entry.n = tool;
  if (error) entry.e = clean(error, 300);
  if (result) entry.r = result;
  addLines(path.join(recordFolder(root), `${entry.t.slice(0, 7)}.jsonl`), [entry]);
}

const NOT_TYPED = /^\s*(?:<(?:command-|local-command-|bash-|task-notification|system-reminder)|\[Request interrupted)/;
export const isTyped = (message) => !NOT_TYPED.test(message);

export function rememberEarlier(root, event) {
  const first = activity(root, { own: true }).find(({ s, k }) => s === sessionId(event) && k === 'ask');
  for (const { type, message, timestamp, isMeta, isSidechain, isCompactSummary } of loadLines(event.transcript_path)) {
    if (type !== 'user' || isMeta || isSidechain || isCompactSummary || !timestamp) continue;
    const content = message?.content;
    const text = typeof content === 'string' ? content : (content ?? []).map((part) => part.text ?? '').join('\n');
    if (!text.trim() || !isTyped(text)) continue;
    const at = new Date(timestamp);
    if (first && (at >= new Date(first.t) || clean(text, 400) === first.x)) return;
    remember(root, event, 'ask', text, { at });
  }
}

export function describeTool(root, event) {
  const input = event.tool_input ?? {};
  const target = input.file_path ?? input.notebook_path;
  const file = target ? path.relative(root, path.resolve(event.cwd || root, target)).split(path.sep).join('/') : '';
  const line = (text) => redact(String(text ?? '').trim().split('\n')[0]).slice(0, 120);
  switch (event.tool_name) {
    case 'Bash':
    case 'PowerShell': return { kind: 'run', text: input.command };
    case 'Edit': return { kind: 'edit', text: `${file}: ${line(input.old_string)} => ${line(input.new_string)}` };
    case 'Write':
    case 'NotebookEdit': return { kind: 'edit', text: file };
    case 'Read': return { kind: 'read', text: file };
    default: return { kind: 'tool', text: `${event.tool_name} ${JSON.stringify(input)}` };
  }
}

const RULES = 2;

export function cleanOldRecords() {
  const done = dataFolder('cleaned.json');
  if (loadJson(done)?.rules >= RULES) return;
  const all = dataFolder('activity');
  for (const project of fs.existsSync(all) ? fs.readdirSync(all) : []) {
    for (const name of fs.readdirSync(path.join(all, project)).filter((file) => file.endsWith('.jsonl'))) {
      const file = path.join(all, project, name);
      const before = fs.readFileSync(file, 'utf8');
      const after = loadLines(file).map((entry) => {
        const tidied = { ...entry };
        for (const field of ['x', 'e', 'title', 'text']) if (entry[field]) tidied[field] = redact(entry[field]);
        return `${JSON.stringify(tidied)}\n`;
      }).join('');
      if (after === before) continue;
      fs.writeFileSync(`${file}.${process.pid}`, after, { mode: 0o600 });
      if (fs.statSync(file).size !== Buffer.byteLength(before)) {
        fs.unlinkSync(`${file}.${process.pid}`);
        return;
      }
      fs.renameSync(`${file}.${process.pid}`, file);
    }
  }
  saveJson(done, { rules: RULES });
}

export function forgetOldActivity(root) {
  for (const name of months(root).slice(0, -MONTHS)) fs.unlinkSync(path.join(recordFolder(root), name));
}

export function activity(root, { own = false } = {}) {
  const parts = [];
  let left = MAX_READ_BYTES;
  for (const name of months(root).reverse()) {
    if (left <= 0) break;
    const file = path.join(recordFolder(root), name);
    parts.unshift(loadLines(file));
    left -= fs.statSync(file).size;
  }
  const others = own ? [] : shared(root);
  return [...parts.flat(), ...others].sort((a, b) => a.t.localeCompare(b.t));
}

export function show({ t, k, x, e, r }) {
  return `${localTime(t)} ${LABELS[k] ?? k}: ${clean(x, 400)}${e ? ` (${clean(e, 300)})` : ''}${r ? ` [result ${r}]` : ''}`;
}

export function searchActivity(root, query, limit = 8) {
  const entries = activity(root).filter(({ k }) => k !== 'read').map((entry) => ({ ...entry, title: '', text: `${entry.x} ${entry.e ?? ''}` }));
  return rank(entries.reverse(), query).slice(0, limit);
}
