import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadJson, loadLines } from './project.mjs';
import { readDatabase } from './sqlite.mjs';

export const NOT_TRIED = ['Factory Droid', 'Grok Build', 'Hermes'];

const place = (variable, ...parts) => process.env[variable] || path.join(os.homedir(), ...parts);

function* files(folder, since, matches) {
  let children = [];
  try {
    children = fs.readdirSync(folder, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of children) {
    const file = path.join(folder, entry.name);
    if (entry.isDirectory()) yield* files(file, since, matches);
    else if (matches.test(file.replace(/\\/g, '/')) && fs.statSync(file).mtimeMs >= since) yield file;
  }
}

const usage = (input, output, reread = 0, written = 0) => ({
  input_tokens: Math.max(0, input ?? 0), output_tokens: output ?? 0,
  cache_read_input_tokens: reread ?? 0, cache_creation_input_tokens: written ?? 0,
});
const time = (value) => new Date(value).toISOString();
const changedAt = (file) => fs.statSync(file).mtime.toISOString();

function* codex(since) {
  for (const file of files(place('CODEX_HOME', '.codex'), since, /sessions\/.*rollout-.*\.jsonl$/)) {
    let folder = '';
    let session = file;
    let model = 'unknown';
    let before = {};
    for (const { type, payload = {}, timestamp } of loadLines(file)) {
      if (type === 'session_meta') ({ cwd: folder = '', id: session = file } = payload);
      if (type === 'turn_context') model = payload.model ?? model;
      const total = payload.type === 'token_count' && payload.info?.total_token_usage;
      if (!total) continue;
      const more = (name) => (total[name] ?? 0) - (before[name] ?? 0);
      const [reread, written] = [more('cached_input_tokens'), more('cache_write_input_tokens')];
      if (more('total_tokens') > 0) {
        yield { t: timestamp, model, folder, session, usage: usage(more('input_tokens') - reread - written, more('output_tokens'), reread, written) };
      }
      before = total;
    }
  }
}

function* gemini(since) {
  for (const file of files(path.join(os.homedir(), '.gemini', 'tmp'), since, /\/chats\/.*\.jsonl$/)) {
    const root = path.join(file.slice(0, file.lastIndexOf(`${path.sep}chats${path.sep}`)), '.project_root');
    const folder = fs.existsSync(root) ? fs.readFileSync(root, 'utf8').trim() : '';
    const answers = new Map(loadLines(file).filter(({ tokens }) => tokens).map((line) => [line.id, line]));
    for (const { timestamp, model, tokens } of answers.values()) {
      const output = tokens.output + (tokens.thoughts ?? 0);
      yield { t: timestamp, model, folder, session: file, usage: usage(tokens.input - (tokens.cached ?? 0), output, tokens.cached) };
    }
  }
}

function* qwen(since) {
  const home = path.join(os.homedir(), '.qwen');
  const folders = new Map(loadLines(path.join(home, 'usage_record.jsonl')).map(({ sessionId, project }) => [sessionId, project]));
  for (const file of files(path.join(home, 'usage'), since, /token-usage-[\d-]+\.jsonl$/)) {
    for (const { timestamp, model, sessionId, inputTokens, outputTokens, cachedTokens = 0 } of loadLines(file)) {
      yield { t: timestamp, model, folder: folders.get(sessionId) ?? '', session: sessionId, usage: usage(inputTokens - cachedTokens, outputTokens, cachedTokens) };
    }
  }
}

function* copilot(since) {
  for (const file of files(place('COPILOT_HOME', '.copilot'), since, /session-state\/.*\/events\.jsonl$/)) {
    let folder = '';
    for (const { type, data = {}, timestamp } of loadLines(file)) {
      folder = data.context?.cwd ?? folder;
      if (type !== 'session.shutdown') continue;
      for (const [model, { usage: used = {} }] of Object.entries(data.modelMetrics ?? {})) {
        const { inputTokens = 0, outputTokens, cacheReadTokens = 0, cacheWriteTokens = 0 } = used;
        yield {
          t: timestamp, model, folder, session: path.dirname(file),
          usage: usage(inputTokens - cacheReadTokens - cacheWriteTokens, outputTokens, cacheReadTokens, cacheWriteTokens),
        };
      }
    }
  }
}

function* kimi(since) {
  for (const file of files(path.join(os.homedir(), '.kimi-code', 'sessions'), since, /\/agents\/[^/]+\/wire\.jsonl$/)) {
    const session = path.resolve(file, '..', '..', '..');
    const folder = loadJson(path.join(session, 'state.json'))?.cwd ?? '';
    for (const { type, model, usage: used, time: t } of loadLines(file)) {
      if (type !== 'usage.record') continue;
      yield { t: time(t), model, folder, session, usage: usage(used.inputOther, used.output, used.inputCacheRead, used.inputCacheCreation) };
    }
  }
}

const pi = (home) => function* (since) {
  for (const file of files(path.join(os.homedir(), home, 'agent', 'sessions'), since, /\.jsonl$/)) {
    let folder = '';
    for (const { type, cwd, timestamp, message } of loadLines(file)) {
      if (type === 'session') folder = cwd ?? '';
      const used = message?.role === 'assistant' && message.usage;
      if (!used) continue;
      yield {
        t: timestamp, model: message.model, folder, session: file, paid: used.cost?.total,
        usage: usage(used.input, used.output, used.cacheRead, used.cacheWrite),
      };
    }
  }
};

function* opencode(since) {
  const home = path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'opencode');
  for (const file of files(home, 0, /\/opencode[^/]*\.db$/)) {
    const rows = readDatabase(file, (database) =>
      database.prepare('SELECT session_id, time_created, data FROM message WHERE time_created >= ?').all(since));
    for (const row of rows) {
      const { role, modelID, path: folders, cost, tokens } = JSON.parse(row.data);
      if (role !== 'assistant' || !tokens) continue;
      yield {
        t: time(row.time_created), model: modelID, folder: folders?.root ?? '', session: row.session_id, paid: cost,
        usage: usage(tokens.input, tokens.output + (tokens.reasoning ?? 0), tokens.cache?.read, tokens.cache?.write),
      };
    }
  }
}

function* droid(since) {
  for (const file of files(path.join(os.homedir(), '.factory', 'sessions'), since, /\.settings\.json$/)) {
    const { tokenUsage: used, model = 'unknown' } = loadJson(file) ?? {};
    if (!used) continue;
    const folder = loadLines(file.replace(/\.settings\.json$/, '.jsonl')).find(({ type }) => type === 'session_start')?.cwd ?? '';
    yield {
      t: changedAt(file), model, folder, session: file,
      usage: usage(used.inputTokens, used.outputTokens, used.cacheReadTokens, used.cacheCreationTokens),
    };
  }
}

function* grok(since) {
  for (const file of files(path.join(os.homedir(), '.grok', 'sessions'), since, /\/usage\.json$/)) {
    const used = loadJson(file)?.session;
    if (used?.inputTokens === undefined) continue;
    yield {
      t: changedAt(file), model: used.primaryModelId ?? 'unknown', folder: decodeURIComponent(path.basename(path.resolve(file, '..', '..'))),
      session: file, paid: (used.costUsdTicks ?? 0) / 1e10,
      usage: usage(used.inputTokens - (used.cachedReadTokens ?? 0), used.outputTokens, used.cachedReadTokens, used.cacheCreationTokens),
    };
  }
}

function* hermes(since) {
  const file = path.join(place('HERMES_HOME', '.hermes'), 'state.db');
  if (!fs.existsSync(file)) return;
  const rows = readDatabase(file, (database) => database.prepare(
    'SELECT u.*, s.cwd, s.started_at FROM session_model_usage u JOIN sessions s ON s.id = u.session_id WHERE s.started_at >= ?').all(since / 1000));
  for (const row of rows) {
    yield {
      t: time(row.started_at * 1000), model: row.model, folder: row.cwd ?? '', session: row.session_id, paid: row.estimated_cost_usd,
      usage: usage(row.input_tokens, row.output_tokens, row.cache_read_tokens, row.cache_write_tokens),
    };
  }
}

const READERS = {
  Codex: codex, 'Gemini CLI': gemini, 'Qwen Code': qwen, 'Copilot CLI': copilot, 'Kimi Code': kimi,
  OpenCode: opencode, Pi: pi('.pi'), 'Oh My Pi': pi('.omp'), 'Factory Droid': droid, 'Grok Build': grok, Hermes: hermes,
};

export function otherUsage(since) {
  const requests = [];
  const failed = [];
  for (const [tool, read] of Object.entries(READERS)) {
    try {
      const found = [...read(since)].filter(({ t }) => Date.parse(t) >= since);
      requests.push(...found.map((request) => ({ ...request, model: request.model ?? 'unknown', tool })));
    } catch (error) {
      failed.push(`${tool} (${error.message})`);
    }
  }
  return { requests, failed };
}
