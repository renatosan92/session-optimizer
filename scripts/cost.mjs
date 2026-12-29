import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { ownRequests } from './ask.mjs';
import { localDate } from './project.mjs';
import { NOT_TRIED, otherUsage } from './usage.mjs';

const PRICES = {
  'fable-5-2': [8, 40, 0.2], 'mythos-5-2': [8, 40, 0.2],
  'fable-5-1': [10, 50, 0.25], 'mythos-5-1': [10, 50, 0.25],
  'fable-5': [10, 50, 1], 'mythos-5': [10, 50, 1],
  'opus-5-6': [4, 20, 0.2], 'opus-5-5': [4, 20, 0.2],
  'opus-5': [5, 25, 0.5], 'opus-4-8': [5, 25, 0.5], 'opus-4-7': [5, 25, 0.5], 'opus-4-6': [5, 25, 0.5], 'opus-4-5': [5, 25, 0.5],
  'opus-4-1': [15, 75, 1.5], 'opus-4': [15, 75, 1.5],
  'sonnet-5-6': [2, 10, 0.1], 'sonnet-5-5': [2, 10, 0.1], 'sonnet-5': [2, 10, 0.2],
  'sonnet-4-6': [3, 15, 0.3], 'sonnet-4-5': [3, 15, 0.3], 'sonnet-4': [3, 15, 0.3],
  'haiku-5-5': [0.1, 0.5, 0.01], 'haiku-4-5': [1, 5, 0.1],
};
const LONG_HAIKU = [0.5, 2.5, 0.05];
const LONG_PROMPT = 100000;
const WRITE_5M = 1.25;
const WRITE_1H = 2;
const MOST = 8;

export function priceOf(model, usage) {
  const input = usage.input_tokens ?? 0;
  const output = usage.output_tokens ?? 0;
  const reread = usage.cache_read_input_tokens ?? 0;
  const written = usage.cache_creation_input_tokens ?? 0;
  const hour = Math.min(usage.cache_creation?.ephemeral_1h_input_tokens ?? 0, written);
  const [, family, major, minor] = model.match(/(fable|mythos|opus|sonnet|haiku)-(\d+)(?:[-.](\d{1,2}))?(?!\d)/) ?? [];
  const version = [family, major, minor].filter(Boolean).join('-');
  const isLong = version === 'haiku-5-5' && input + reread + written > LONG_PROMPT;
  const price = isLong ? LONG_HAIKU : PRICES[version];
  const parts = price && {
    'new input': (input * price[0] + (written - hour) * price[0] * WRITE_5M + hour * price[0] * WRITE_1H) / 1e6,
    'earlier conversation, read again': (reread * price[2]) / 1e6,
    'what Claude wrote': (output * price[1]) / 1e6,
  };
  return { tokens: input + output + reread + written, dollars: parts ? Object.values(parts).reduce((a, b) => a + b) : null, parts };
}

const transcripts = () => path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');

function* transcriptFiles(folder, since) {
  if (!fs.existsSync(folder)) return;
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const file = path.join(folder, entry.name);
    if (entry.isDirectory()) yield* transcriptFiles(file, since);
    else if (entry.name.endsWith('.jsonl') && fs.statSync(file).mtimeMs >= since) yield file;
  }
}

async function requestsSince(since) {
  const requests = new Map();
  for (const file of transcriptFiles(transcripts(), since)) {
    const isHelper = path.dirname(file).split(path.sep).includes('subagents');
    for await (const line of createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity })) {
      if (!line.includes('"usage"')) continue;
      let entry;
      try {
        entry = JSON.parse(line);
      } catch {
        continue;
      }
      const { type, message, timestamp, cwd, sessionId } = entry;
      if (type !== 'assistant' || !message?.usage || message.model === '<synthetic>' || !(Date.parse(timestamp) >= since)) continue;
      requests.set(message.id, { t: timestamp, model: message.model, usage: message.usage, folder: cwd ?? '', session: sessionId, isHelper, tool: 'Claude Code' });
    }
  }
  return [...requests.values()];
}

const dollars = (amount) => (amount > 0 && amount < 0.01 ? 'under $0.01' : `$${amount.toFixed(2)}`);
export function short(tokens) {
  if (tokens < 1000) return String(tokens);
  return tokens < 999500 ? `${Math.round(tokens / 1000)}k` : `${(tokens / 1e6).toFixed(1)}M`;
}

function table(requests, nameOf) {
  const groups = new Map();
  for (const request of requests) {
    const name = nameOf(request);
    const group = groups.get(name) ?? { dollars: null, tokens: 0 };
    const sum = request.dollars === null ? group.dollars : group.dollars + request.dollars;
    groups.set(name, { dollars: sum, tokens: group.tokens + request.tokens });
  }
  const sorted = [...groups].sort(([, a], [, b]) => b.dollars - a.dollars || b.tokens - a.tokens);
  const lines = sorted.slice(0, MOST).map(([name, group]) => `- ${name}: ${group.dollars === null ? 'price not known' : dollars(group.dollars)}, ${short(group.tokens)} tokens`);
  return [...lines, sorted.length > MOST && `- and ${sorted.length - MOST} more`].filter(Boolean).join('\n');
}

function priced(request) {
  const price = priceOf(request.model, request.usage);
  return request.paid > 0 ? { ...request, ...price, dollars: request.paid, parts: null } : { ...request, ...price };
}

export async function costReport(days) {
  const since = Date.now() - days * 24 * 60 * 60 * 1000;
  const others = otherUsage(since);
  const requests = [...await requestsSince(since), ...others.requests].map(priced);
  const own = ownRequests().filter(({ t }) => Date.parse(t) >= since).map((request) => priced({ ...request, tool: 'Claude Code' }));
  const all = [...requests, ...own];
  const notRead = others.failed.length && `Could not be read: ${others.failed.join(', ')}.`;
  if (!all.length) return [`No use of Claude Code or another AI tool in the last ${days} days was found on this computer.`, notRead].filter(Boolean).join('\n');

  const total = all.reduce((sum, request) => (request.dollars === null ? sum : sum + request.dollars), null);
  const tokens = all.reduce((sum, request) => sum + request.tokens, 0);
  const parts = {};
  for (const request of all) for (const [name, part] of Object.entries(request.parts ?? {})) parts[name] = (parts[name] ?? 0) + part;
  const unknown = [...new Set(all.filter((request) => request.dollars === null).map(({ model }) => model))];
  const helpers = requests.filter(({ isHelper }) => isHelper);
  const tools = new Set(all.map(({ tool }) => tool));
  const untried = NOT_TRIED.filter((tool) => tools.has(tool));
  const name = ({ folder }) => path.basename(folder.replace(/\\/g, '/').split('/.claude/worktrees/')[0]) || 'unknown folder';
  const session = (request) => `${name(request)}, ${request.tool === 'Claude Code' ? `session ${request.session?.slice(0, 8)}` : `${request.tool}, ${localDate(request.t)}`}`;
  return [
    `Last ${days === 1 ? 'day' : `${days} days`}: ${short(tokens)} tokens in ${new Set(requests.map((request) => request.session)).size} sessions${total === null ? '' : `, worth ${dollars(total)} at API prices`}.`,
    total !== null && 'On a Claude plan you do not pay this amount. It shows what uses the plan up fastest.',
    [...tools].some((tool) => tool !== 'Claude Code') && `By AI tool:\n${table(all, ({ tool }) => tool)}`,
    `By project:\n${table(requests, name) || '- none'}`,
    `By model:\n${table(all, ({ model }) => model)}`,
    Object.keys(parts).length > 0 && `By kind, for Claude's models:\n${Object.entries(parts).sort(([, a], [, b]) => b - a).map(([kind, part]) => `- ${kind}: ${dollars(part)}`).join('\n')}`,
    helpers.length && `Helper agents, included above:\n${table(helpers, name)}`,
    own.length && `This plugin's own requests, included above:\n${table(own, ({ purpose }) => purpose)}`,
    `Most expensive sessions:\n${table(requests, session).split('\n').slice(0, 3).join('\n')}`,
    unknown.length && `No price is known for ${unknown.join(', ')}, so only the tokens are counted.`,
    untried.length && `The numbers of ${untried.join(', ')} were never compared with a real session, so do not rely on them.`,
    notRead,
    'Claude Code deletes old transcripts, after 30 days unless you changed that. Fast mode costs more than shown.',
  ].filter(Boolean).join('\n\n');
}
