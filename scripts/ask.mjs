import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { clean } from './activity.mjs';
import { addLines, dataFolder, loadLines, saveJson } from './project.mjs';

const MODEL = 'haiku';
const TIMEOUT = 3 * 60 * 1000;
const requestsFile = () => dataFolder('requests.jsonl');

export const ownRequests = () => loadLines(requestsFile());

function findClaude() {
  const own = process.env.CLAUDE_CODE_EXECPATH;
  if (own && /^claude(?:\.exe)?$/i.test(path.basename(own)) && fs.existsSync(own)) return own;
  const names = process.platform === 'win32' ? ['claude.exe', 'claude.cmd'] : ['claude'];
  const folders = (process.env.PATH ?? process.env.Path ?? '').split(path.delimiter).filter(Boolean);
  return folders.flatMap((folder) => names.map((name) => path.join(folder, name))).find((name) => fs.existsSync(name));
}

export function ask(purpose, question) {
  const claude = findClaude();
  if (!claude) throw new Error('Claude Code was not found on this computer.');
  const folder = dataFolder('summary-session');
  saveJson(path.join(folder, 'settings.json'), { disableAllHooks: true });
  const args = [
    '-p', '--model', MODEL, '--output-format', 'json', '--no-session-persistence', '--strict-mcp-config',
    '--disable-slash-commands', '--settings', 'settings.json', '--system-prompt', 'You write short memory notes.', '--tools', '',
  ];
  const isScript = claude.endsWith('.cmd');
  const quote = (text) => (/^[\w./-]+$/.test(text) ? text : `"${text}"`);
  const run = spawnSync(
    isScript ? [claude, ...args].map(quote).join(' ') : claude,
    isScript ? [] : args,
    {
      cwd: folder,
      input: question,
      encoding: 'utf8',
      shell: isScript,
      timeout: TIMEOUT,
      windowsHide: true,
      env: { ...process.env, SESSION_MEMORY_CHILD: '1', CLAUDECODE: '' },
    },
  );
  let answer = null;
  try {
    answer = JSON.parse(run.stdout);
  } catch {
  }
  if (run.status !== 0 || !answer || answer.is_error) {
    throw new Error(clean(answer?.result || run.stderr || run.error?.message || run.stdout || 'no answer', 300));
  }
  const usage = answer.usage ?? {};
  addLines(requestsFile(), [{
    t: new Date().toISOString(), purpose, model: Object.keys(answer.modelUsage ?? {})[0] ?? MODEL, usage,
  }]);
  return {
    text: String(answer.result),
    input: (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0),
    output: usage.output_tokens ?? 0,
  };
}
