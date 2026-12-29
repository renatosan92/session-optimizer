import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PLUGIN, SCRIPT, loadForeignSettings } from './project.mjs';

const SKILLS = path.join(os.homedir(), '.agents', 'skills');
const PREFIX = 'session-optimizer-';
const OLD_PREFIX = 'session-memory-';
const CLAUDE_ONLY = ['tools', 'team', 'together', 'rewrite', 'autofix'];

const inHome = (...parts) => path.join(os.homedir(), ...parts);
const isWindows = process.platform === 'win32';
function appSettings(...parts) {
  if (isWindows) return path.join(process.env.APPDATA || inHome('AppData', 'Roaming'), ...parts);
  return process.platform === 'darwin' ? inHome('Library', 'Application Support', ...parts) : inHome('.config', ...parts);
}

const command = (hook, name) => `node "${SCRIPT}" ${hook} ${name}`;
const isOurs = (entry) => /scripts[\\/]+memory\.mjs[\\"]* \w+ \w+/.test(JSON.stringify(entry));
const read = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '');

function write(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

function hooksInJson(file, events, entry, base = {}) {
  const others = (hooks = {}) => Object.fromEntries(Object.entries(hooks)
    .map(([event, entries]) => [event, Array.isArray(entries) ? entries.filter((one) => !isOurs(one)) : entries])
    .filter(([, entries]) => !Array.isArray(entries) || entries.length));
  const save = (add) => {
    const { hooks: old, ...rest } = loadForeignSettings(file());
    const merged = others(old);
    for (const [event, hook] of add) merged[event] = [...(merged[event] ?? []), entry(hook)];
    write(file(), `${JSON.stringify({ ...base, ...rest, ...(Object.keys(merged).length ? { hooks: merged } : {}) }, null, 2)}\n`);
  };
  return {
    file,
    has: () => isOurs(loadForeignSettings(file()).hooks ?? {}),
    add: () => save(Object.entries(events)),
    remove: () => save([]),
  };
}

const ownFile = (file, text) => ({
  file,
  has: () => fs.existsSync(file()),
  add: () => write(file(), text()),
  remove: () => fs.rmSync(file(), { force: true }),
});

function markedBlock(file, text) {
  const [first, last] = ['# session-optimizer: start', '# session-optimizer: end'];
  const without = () => read(file()).replace(new RegExp(`\\n*${first}[\\s\\S]*?${last}\\n?`), '\n');
  return {
    file,
    has: () => read(file()).includes(first),
    add: () => write(file(), `${without().trimEnd()}\n\n${first}\n${text()}\n${last}\n`.trimStart()),
    remove: () => write(file(), without()),
  };
}

const mcpServer = () => ({ command: 'node', args: [SCRIPT, 'mcp'] });

function mcpInJson(file) {
  const save = (server) => {
    const { mcpServers, ...rest } = loadForeignSettings(file());
    const { 'session-optimizer': old, ...others } = mcpServers ?? {};
    write(file(), `${JSON.stringify({ ...rest, mcpServers: { ...others, ...server } }, null, 2)}\n`);
  };
  return {
    file,
    has: () => Boolean(loadForeignSettings(file()).mcpServers?.['session-optimizer']),
    add: () => save({ 'session-optimizer': mcpServer() }),
    remove: () => save({}),
  };
}

function gooseExtension(file) {
  const without = () => read(file()).replace(/^ {2}session-optimizer:\r?\n(?: {4,}.*\r?\n?)*/m, '');
  const { command: cmd, args } = mcpServer();
  const entry = [
    '  session-optimizer:', '    enabled: true', '    type: stdio', '    name: session-optimizer',
    '    description: Project memory from earlier sessions', `    cmd: ${cmd}`, '    args:',
    ...args.map((arg) => `      - ${JSON.stringify(arg)}`), '    envs: {}', '    timeout: 60',
  ].join('\n');
  return {
    file,
    has: () => /^ {2}session-optimizer:/m.test(read(file())),
    add: () => {
      const text = without();
      if (/^extensions:[ \t]*\S/m.test(text)) throw new Error(`${file()} has its extensions on one line, so it was left alone.`);
      write(file(), /^extensions:[ \t]*$/m.test(text)
        ? text.replace(/^extensions:[ \t]*$/m, (line) => `${line}\n${entry}`)
        : `${text.trimEnd()}\nextensions:\n${entry}\n`.trimStart());
    },
    remove: () => write(file(), without()),
  };
}

const bridge = (name, tool) =>
  `// Written by session-optimizer. "disconnect ${tool}" deletes it.\n` +
  `import connect from ${JSON.stringify(pathToFileURL(path.join(PLUGIN, 'bridge', name)).href)};\n` +
  `export default connect(${JSON.stringify(tool)}, ${JSON.stringify(SCRIPT)});\n`;

const CLAUDE_EVENTS = {
  SessionStart: 'start', UserPromptSubmit: 'prompt', PostToolUse: 'after', PostToolUseFailure: 'after', Stop: 'stop', SessionEnd: 'end',
};
const NOT_TRIED = 'This connection was written from the tool\'s documentation and has not been tried with the tool itself.';
const ON_REQUEST = 'It has no automatic parts there: the tool reads the memory when its model decides to.';

const TOOLS = {
  codex: {
    label: 'Codex',
    folder: () => process.env.CODEX_HOME || inHome('.codex'),
    parts: (folder) => [hooksInJson(
      () => path.join(folder(), 'hooks.json'),
      { SessionStart: 'start', UserPromptSubmit: 'prompt', PostToolUse: 'after', Stop: 'stop' },
      (hook) => ({ hooks: [{ type: 'command', command: command(hook, 'codex'), timeout: 30 }] }),
    )],
    next: 'Open Codex and type /hooks to review and trust the four session-optimizer hooks. They do not run before that.',
  },
  gemini: {
    label: 'Gemini CLI',
    folder: () => inHome('.gemini'),
    parts: (folder) => [hooksInJson(
      () => path.join(folder(), 'settings.json'),
      { SessionStart: 'start', BeforeAgent: 'prompt', AfterTool: 'after', AfterAgent: 'stop', SessionEnd: 'end' },
      (hook) => ({ hooks: [{ type: 'command', name: `session-optimizer-${hook}`, command: command(hook, 'gemini'), timeout: 30000 }] }),
    )],
  },
  cursor: {
    label: 'Cursor',
    folder: () => inHome('.cursor'),
    parts: (folder) => [hooksInJson(
      () => path.join(folder(), 'hooks.json'),
      { sessionStart: 'start', beforeSubmitPrompt: 'prompt', postToolUse: 'after', postToolUseFailure: 'after', afterAgentResponse: 'reply', stop: 'stop' },
      (hook) => ({ command: command(hook, 'cursor'), timeout: 30 }),
      { version: 1 },
    )],
    next: `Restart Cursor. ${NOT_TRIED}`,
  },
  qwen: {
    label: 'Qwen Code',
    folder: () => inHome('.qwen'),
    parts: (folder) => [hooksInJson(
      () => path.join(folder(), 'settings.json'), CLAUDE_EVENTS,
      (hook) => ({ hooks: [{ type: 'command', name: `session-optimizer-${hook}`, command: command(hook, 'qwen'), timeout: 30000 }] }),
    )],
  },
  copilot: {
    label: 'Copilot CLI',
    folder: () => process.env.COPILOT_HOME || inHome('.copilot'),
    parts: (folder) => [ownFile(() => path.join(folder(), 'hooks', 'session-optimizer.json'), () => {
      const hooks = Object.entries(CLAUDE_EVENTS).map(([event, hook]) => [event, [{ type: 'command', command: command(hook, 'copilot'), timeoutSec: 30 }]]);
      return `${JSON.stringify({ version: 1, hooks: Object.fromEntries(hooks) }, null, 2)}\n`;
    })],
  },
  kimi: {
    label: 'Kimi Code',
    folder: () => process.env.KIMI_CODE_HOME || inHome('.kimi-code'),
    parts: (folder) => [markedBlock(() => path.join(folder(), 'config.toml'), () =>
      Object.entries(CLAUDE_EVENTS).filter(([event]) => event !== 'SessionStart')
        .map(([event, hook]) => `[[hooks]]\nevent = "${event}"\ncommand = ${JSON.stringify(command(hook, 'kimi'))}\ntimeout = 30`).join('\n\n'))],
  },
  opencode: {
    label: 'OpenCode',
    folder: () => path.join(process.env.XDG_CONFIG_HOME || inHome('.config'), 'opencode'),
    parts: (folder) => [ownFile(() => path.join(folder(), 'plugins', 'session-optimizer.js'), () => bridge('opencode.mjs', 'opencode'))],
  },
  pi: {
    label: 'Pi',
    folder: () => process.env.PI_CODING_AGENT_DIR || inHome('.pi', 'agent'),
    parts: (folder) => [ownFile(() => path.join(folder(), 'extensions', 'session-optimizer.js'), () => bridge('pi.mjs', 'pi'))],
  },
  omp: {
    label: 'Oh My Pi',
    folder: () => inHome('.omp', 'agent'),
    parts: (folder) => [ownFile(() => path.join(folder(), 'extensions', 'session-optimizer.js'), () => bridge('pi.mjs', 'omp'))],
  },
  goose: {
    label: 'Goose',
    folder: () => (isWindows ? appSettings('Block', 'goose', 'config') : inHome('.config', 'goose')),
    parts: (folder) => [gooseExtension(() => path.join(folder(), 'config.yaml'))],
    next: `Restart Goose. ${ON_REQUEST}`,
  },
  antigravity: {
    label: 'Antigravity',
    folder: () => inHome('.gemini', 'config'),
    parts: (folder) => [mcpInJson(() => path.join(folder(), 'mcp_config.json'))],
    next: `Restart Antigravity. ${ON_REQUEST} ${NOT_TRIED}`,
  },
  windsurf: {
    label: 'Windsurf',
    folder: () => inHome('.codeium', 'windsurf'),
    parts: (folder) => [mcpInJson(() => path.join(folder(), 'mcp_config.json'))],
    next: `Restart Windsurf. ${ON_REQUEST} ${NOT_TRIED}`,
  },
  warp: {
    label: 'Warp',
    folder: () => inHome('.warp'),
    parts: (folder) => [mcpInJson(() => path.join(folder(), '.mcp.json'))],
    next: `Restart Warp. ${ON_REQUEST} ${NOT_TRIED}`,
  },
  roo: {
    label: 'Roo Code',
    folder: () => appSettings('Code', 'User', 'globalStorage', 'rooveterinaryinc.roo-cline'),
    parts: (folder) => [mcpInJson(() => path.join(folder(), 'settings', 'mcp_settings.json'))],
    next: `Restart VS Code. ${ON_REQUEST} ${NOT_TRIED}`,
  },
};

export const toolNames = Object.keys(TOOLS);
const partsOf = (name) => TOOLS[name].parts(TOOLS[name].folder);

export const connected = () => toolNames.filter((name) => {
  try {
    return partsOf(name).some(({ has }) => has());
  } catch {
    return false;
  }
});

export const translateText = (text) => text
  .replaceAll('${CLAUDE_PLUGIN_ROOT}', PLUGIN.replace(/\\/g, '/'))
  .replace(/\/?session-optimizer:([a-z]+)/g, `${PREFIX}$1`);

export function writeSkills() {
  for (const name of fs.readdirSync(path.join(PLUGIN, 'skills'))) {
    fs.rmSync(path.join(SKILLS, OLD_PREFIX + name), { recursive: true, force: true });
    if (CLAUDE_ONLY.includes(name)) continue;
    const text = translateText(fs.readFileSync(path.join(PLUGIN, 'skills', name, 'SKILL.md'), 'utf8'))
      .replace(/^name: .*$/m, `name: ${PREFIX}${name}`);
    const file = path.join(SKILLS, PREFIX + name, 'SKILL.md');
    if (read(file) !== text) write(file, text);
  }
}

export function connect(name) {
  const { label, folder, next } = TOOLS[name];
  if (!fs.existsSync(folder())) throw new Error(`${label} was not found: there is no folder ${folder()}.`);
  for (const part of partsOf(name)) part.add();
  writeSkills();
  return `${label} is connected (${partsOf(name).map(({ file }) => file()).join(', ')}). ${next ?? `Restart ${label}.`}`;
}

export function refreshConnections() {
  const spellings = [SCRIPT, JSON.stringify(SCRIPT).slice(1, -1), JSON.stringify(JSON.stringify(SCRIPT).slice(1, -1)).slice(1, -1)];
  for (const name of connected()) {
    if (partsOf(name).some(({ file }) => !spellings.some((script) => read(file()).includes(script)))) connect(name);
  }
}

export function disconnect(name) {
  const { label } = TOOLS[name];
  if (!connected().includes(name)) return `${label} was not connected.`;
  for (const part of partsOf(name)) part.remove();
  if (!connected().length) {
    for (const skill of fs.readdirSync(path.join(PLUGIN, 'skills'))) fs.rmSync(path.join(SKILLS, PREFIX + skill), { recursive: true, force: true });
  }
  return `${label} is disconnected.`;
}
