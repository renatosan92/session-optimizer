import { spawn } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { activity, clean, searchActivity } from './activity.mjs';
import { provenFacts } from './facts.mjs';
import { allHistory, hasHistory, history, tidy } from './history.mjs';
import { meaningOn, searchMeaning } from './meaning.mjs';
import { MEMORY_FILES, rank, read, search } from './notes.mjs';
import { PLUGIN, dataFolder, folderKey, hash, loadJson, runDetached, saveJson, settings } from './project.mjs';
import { resultsState, showResult } from './results.mjs';
import { rewriteProgress } from './rewrite.mjs';
import { shareOn, shareState, teamNotes } from './share.mjs';
import { summaries, summariesOn, summaryState } from './summaries.mjs';
import { telegramState } from './telegram.mjs';

const PAGE = path.join(PLUGIN, 'viewer', 'index.html');
const IDLE = 20 * 60 * 1000;
const MAX_SUMMARIES = 300;
const MAX_ACTIONS = 500;
const MAX_TEAM = 200;
const stateFile = () => dataFolder('viewer.json');
const projectsFile = () => dataFolder('projects.json');

const idOf = (root) => hash(folderKey(root)).slice(0, 12);

export function rememberProject(root) {
  const known = loadJson(projectsFile()) ?? {};
  if (known[idOf(root)] !== root) saveJson(projectsFile(), { ...known, [idOf(root)]: root });
}

const projects = () => Object.entries(loadJson(projectsFile()) ?? {}).filter(([, root]) => fs.existsSync(path.join(root, 'progress.md')));

const OLD = { id: 'history', name: 'All claude-mem history', root: '' };
const oldItem = (memory) => ({ ...tidy(memory), type: `claude-mem, ${memory.project}, ${memory.type}` });

function overview(root) {
  if (root === OLD) return { notes: [], summaries: allHistory().slice(-MAX_SUMMARIES).reverse().map(oldItem), activity: [], status: null };
  const { sync, syncedAt, syncError } = settings();
  return {
    notes: MEMORY_FILES.map((name) => ({ name, text: read(root, name) })).filter(({ text }) => text),
    summaries: [...history(root).slice(-MAX_SUMMARIES).map(oldItem), ...summaries(root)].slice(-MAX_SUMMARIES).reverse(),
    activity: activity(root).slice(-MAX_ACTIONS).reverse()
      .map((entry) => ({ ...entry, x: clean(entry.x, 400), e: entry.e && clean(entry.e, 300) })),
    team: shareOn(root) ? teamNotes(root).slice(-MAX_TEAM).reverse() : null,
    rewrite: rewriteProgress(root),
    status: { summaries: summariesOn(), facts: provenFacts(root).map(({ fact }) => fact), ...summaryState(root), meaning: meaningOn(), sync: Boolean(sync), syncedAt, syncError,
      results: resultsState(root), share: shareState(root), telegram: telegramState(root) },
  };
}

async function find(root, query) {
  const old = root === OLD ? allHistory() : history(root);
  const own = root === OLD ? [] : summaries(root);
  const withTitle = (item) => ({ ...item, text: `${item.title}\n${item.text}` });
  const past = own.map(withTitle);
  const best = rank([...old.map((memory) => ({ ...withTitle(memory), memory })), ...past], query)
    .slice(0, root === OLD ? 40 : 10)
    .map((item) => (item.memory ? withTitle(oldItem(item.memory)) : item))
    .map(({ t, type, text }) => ({ from: `summary, ${type}`, t, text }));
  if (root === OLD) return best;
  const kinds = [
    ...search(root, query, 10).map(({ file, line, text }) => ({ from: `${file}:${line}`, text })),
    ...best,
    ...searchActivity(root, query, 15).map(({ t, k, x, e }) => ({ from: k, t, text: clean(e ? `${x}\n${e}` : x, 700) })),
  ];
  if (!meaningOn()) return kinds;
  const { found } = await searchMeaning(root, past, query, 5);
  const already = new Set(kinds.map(({ text }) => text));
  const byMeaning = found.filter(({ text }) => !already.has(text)).map(({ t, type, text }) => ({ from: `by meaning, ${type}`, t, text }));
  return [...byMeaning, ...kinds];
}

export function serve() {
  const key = randomBytes(24).toString('base64url');
  let last = Date.now();
  const server = http.createServer(async (request, response) => {
    const { port } = server.address();
    const url = new URL(request.url, 'http://viewer');
    const send = (status, type, body) => {
      response.writeHead(status, {
        'content-type': `${type}; charset=utf-8`,
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'no-referrer',
        'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
      });
      response.end(body);
    };
    if (request.headers.host !== `127.0.0.1:${port}` || request.method !== 'GET') return send(403, 'text/plain', 'Not allowed');
    if (url.pathname === '/') return send(200, 'text/html', fs.readFileSync(PAGE));
    const given = Buffer.from(request.headers['x-key'] ?? '');
    if (given.length !== key.length || !timingSafeEqual(given, Buffer.from(key))) return send(403, 'text/plain', 'Not allowed');
    last = Date.now();
    try {
      const json = (value) => send(200, 'application/json', JSON.stringify(value));
      if (url.pathname === '/projects') {
        return json([...projects().map(([id, root]) => ({ id, name: path.basename(root), root })), ...(hasHistory() ? [OLD] : [])]);
      }
      const wanted = url.searchParams.get('project');
      const root = wanted === OLD.id ? OLD : projects().find(([id]) => id === wanted)?.[1];
      if (!root) return send(404, 'text/plain', 'No such project');
      if (url.pathname === '/overview') return json(overview(root));
      if (url.pathname === '/search') return json(await find(root, (url.searchParams.get('q') ?? '').slice(0, 300)));
      if (url.pathname === '/result' && root !== OLD && /^[0-9a-f]{8}$/.test(url.searchParams.get('id'))) return json(showResult(root, url.searchParams.get('id')));
      return send(404, 'text/plain', 'Not found');
    } catch (error) {
      return send(500, 'text/plain', error.message);
    }
  });
  server.listen(0, '127.0.0.1', () => {
    saveJson(stateFile(), { port: server.address().port, key, pid: process.pid }, { mode: 0o600 });
  });
  setInterval(() => {
    if (Date.now() - last > IDLE) process.exit();
  }, 30 * 1000);
}

async function running() {
  const state = loadJson(stateFile());
  if (!state) return null;
  try {
    const answer = await fetch(`http://127.0.0.1:${state.port}/projects`, { headers: { 'x-key': state.key }, signal: AbortSignal.timeout(1000) });
    return answer.ok ? state : null;
  } catch {
    return null;
  }
}

function openBrowser(address) {
  const [command, ...args] = {
    win32: ['rundll32', 'url.dll,FileProtocolHandler', address],
    darwin: ['open', address],
  }[process.platform] ?? ['xdg-open', address];
  spawn(command, args, { cwd: dataFolder(), detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref();
}

export async function view(root) {
  rememberProject(root);
  let state = await running();
  if (!state) {
    fs.rmSync(stateFile(), { force: true });
    runDetached('serve');
    for (let i = 0; i < 50 && !state; i += 1) {
      await new Promise((resolve) => { setTimeout(resolve, 100); });
      state = await running();
    }
    if (!state) throw new Error('The viewer did not start.');
  }
  const address = `http://127.0.0.1:${state.port}/#${state.key}.${idOf(root)}`;
  if (process.env.SESSION_MEMORY_BROWSER !== 'off') openBrowser(address);
  return address;
}
