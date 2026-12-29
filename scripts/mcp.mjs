import path from 'node:path';
import { createInterface } from 'node:readline';
import { startText } from './hooks.mjs';
import { problemsInNotes } from './notes.mjs';
import { PLUGIN, loadJson } from './project.mjs';
import { log } from './saves.mjs';
import { searchAll } from './search.mjs';
import { findRoot, init, isSetUp } from './setup.mjs';

const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const project = { type: 'string', description: 'The full path of the project\'s folder' };
const tool = (description, properties, run, readOnlyHint) => ({
  description, inputSchema: { type: 'object', properties: { project, ...properties }, required: ['project', ...Object.keys(properties)] }, run, annotations: { readOnlyHint },
});

const TOOLS = {
  memory_start: tool(
    'What earlier sessions left for this project: progress, the last session, known bugs. Call it once, before the first work in a project.',
    {}, (root) => startText(root) || 'This project has no memory yet. If the work will change it, call memory_setup.', true),
  memory_search: tool(
    'Search the notes, summaries and record of earlier sessions. Call it before debugging, and before reopening a decision.',
    { words: { type: 'string', description: 'What to look for, in a few words' } }, (root, { words }) => searchAll(root, words), true),
  memory_setup: tool(
    'Create the memory files in a project that has none. It overwrites nothing.', {}, (root) => init(root).join('\n'), false),
  memory_log: tool(
    'After work or a bug fix: first update progress.md, session.md and bugs-and-fixes.md as AGENTS.md says, then call this. It logs the save and makes a restore point.',
    { summary: { type: 'string', description: 'What changed, in one line' } }, (root, { summary }) => [log(root, summary), ...problemsInNotes(root)].join("\n"), false),
};

async function call(name, args = {}) {
  const wanted = Object.hasOwn(TOOLS, name) && TOOLS[name];
  if (!wanted) throw new Error(`There is no tool "${name}".`);
  for (const key of wanted.inputSchema.required) if (typeof args[key] !== 'string' || !args[key]) throw new Error(`"${key}" is missing.`);
  if (!path.isAbsolute(args.project)) throw new Error('"project" must be a full path.');
  const root = findRoot(args.project);
  if (name === 'memory_log' && !isSetUp(root)) throw new Error('This project has no memory yet. Call memory_setup first.');
  return wanted.run(root, args);
}

async function answer({ method, params }) {
  switch (method) {
    case 'initialize': return {
      protocolVersion: PROTOCOLS.includes(params?.protocolVersion) ? params.protocolVersion : PROTOCOLS[0],
      capabilities: { tools: {} },
      serverInfo: { name: 'session-optimizer', version: loadJson(path.join(PLUGIN, '.claude-plugin', 'plugin.json')).version },
      instructions: 'Project memory from earlier sessions. Call memory_start before the first work in a project, and memory_log after it.',
    };
    case 'ping': return {};
    case 'tools/list': return { tools: Object.entries(TOOLS).map(([name, { run, ...shown }]) => ({ name, ...shown })) };
    case 'tools/call':
      try {
        return { content: [{ type: 'text', text: await call(params?.name, params?.arguments) }] };
      } catch (error) {
        return { content: [{ type: 'text', text: error.message }], isError: true };
      }
    default: return null;
  }
}

export async function serveMcp() {
  const send = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  for await (const line of createInterface({ input: process.stdin })) {
    let request;
    try {
      request = JSON.parse(line);
    } catch {
      send({ id: null, error: { code: -32700, message: 'Not JSON' } });
      continue;
    }
    if (request?.id === undefined) continue;
    const result = await answer(request);
    send(result ? { id: request.id, result } : { id: request.id, error: { code: -32601, message: 'Unknown method' } });
  }
}
