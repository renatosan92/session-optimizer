import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { SCRIPT, context, fakeClaude, gitIn, project } from './project.mjs';

const homeOf = (p) => path.join(p.root, '..', 'home');
function put(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Array.isArray(content) ? content.map((line) => `${JSON.stringify(line)}\n`).join('') : content);
}

function noBackground(p) {
  p.hook('prompt', { prompt: 'hello' });
  const records = path.join(homeOf(p), '.session-memory', 'activity');
  put(path.join(records, fs.readdirSync(records)[0], 'job.json'), JSON.stringify({ started: Date.now() }));
}

test('every tool can be connected twice and disconnected without a trace', (t) => {
  const p = project(t);
  const home = homeOf(p);
  const env = { APPDATA: path.join(home, 'AppData'), XDG_CONFIG_HOME: '', CODEX_HOME: '', COPILOT_HOME: '', KIMI_CODE_HOME: '' };
  const own = {
    '.kimi-code/config.toml': 'default_model = "x"\n',
    '.config/goose/config.yaml': 'GOOSE_MODEL: x\nextensions:\n  developer:\n    enabled: true\nother: 1\n',
    '.gemini/config/mcp_config.json': '{\n  "mcpServers": {\n    "mine": {}\n  }\n}\n',
  };
  if (process.platform === 'win32') delete own['.config/goose/config.yaml'];
  for (const [name, text] of Object.entries(own)) put(path.join(home, name), text);
  for (const folder of ['.qwen', '.copilot', '.config/opencode', '.pi/agent', '.omp/agent', '.codeium/windsurf', '.warp']) fs.mkdirSync(path.join(home, folder), { recursive: true });
  const list = ['kimi', 'antigravity', 'qwen', 'copilot', 'opencode', 'pi', 'omp', 'windsurf', 'warp', ...(process.platform === 'win32' ? [] : ['goose'])];
  for (const tool of list) for (let i = 0; i < 2; i += 1) assert.match(p.run(`connect ${tool}`, {}, env).stdout, / is connected /, tool);
  assert.match(p.run('connect warp', {}, env).stdout, /has not been tried/);
  const toml = fs.readFileSync(path.join(home, '.kimi-code/config.toml'), 'utf8');
  assert.equal(toml.match(/event = "Stop"/g).length, 1);
  assert.match(p.run('status', {}, env).stdout, new RegExp(`Other tools connected: .*${list[0]}`));
  for (const tool of list) assert.match(p.run(`disconnect ${tool}`, {}, env).stdout, /is disconnected/, tool);
  for (const [name, text] of Object.entries(own)) assert.equal(fs.readFileSync(path.join(home, name), 'utf8'), text, name);
  assert.match(p.run('status', {}, env).stdout, /Other tools connected: none/);
});

test('hooks from before the plugin was renamed are replaced, not doubled', (t) => {
  const p = project(t);
  const file = path.join(homeOf(p), '.codex', 'hooks.json');
  put(file, JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'node "C:\\tools\\session memory\\scripts\\memory.mjs" stop codex' }] }] } }));
  put(path.join(homeOf(p), '.agents', 'skills', 'session-memory-save', 'SKILL.md'), 'old');
  p.run('connect codex', {}, { CODEX_HOME: '' });
  const { hooks } = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(hooks.Stop.length, 1);
  assert.ok(JSON.stringify(hooks.Stop).includes(JSON.stringify(SCRIPT).slice(1, -1).replaceAll('\\', '\\\\')) || hooks.Stop[0].hooks[0].command.includes(SCRIPT));
  assert.equal(fs.existsSync(path.join(homeOf(p), '.agents', 'skills', 'session-memory-save')), false);
});

test('what the plugin wrote under its old name is renamed at the next save, and nothing else', (t) => {
  const p = project(t);
  p.write('a.txt', '1');
  p.run('log one');
  const old = (name) => p.write(name, p.read(name).replaceAll('session-optimizer', 'session-memory'));
  old('save-log.md');
  old('AGENTS.md');
  p.write('AGENTS.md', `I wrote this about session-memory.\n${p.read('AGENTS.md')}`);
  p.write('a.txt', 'two');
  p.run('log two');
  assert.doesNotMatch(p.read('save-log.md'), /session-memory:undo/);
  assert.match(p.read('save-log.md'), /Written by session-optimizer[^]*session-optimizer:undo 1`/);
  assert.match(p.read('AGENTS.md'), /^I wrote this about session-memory\.\n<!-- session-memory:start -->[^]*Written by the session-optimizer plugin/);
  old('AGENTS.md');
  assert.match(p.run('init').stdout, /renamed the plugin in AGENTS\.md/);
  assert.doesNotMatch(p.run('init').stdout, /renamed/);

  old('save-log.md');
  p.write('a.txt', 'three!');
  p.hook('start');
  assert.match(p.read('save-log.md'), /Written by session-optimizer[^]*changes found when a session started/);
  assert.doesNotMatch(p.read('save-log.md'), /session-memory/, 'the automatic save renames too');
});

test('events of Qwen, Copilot and Kimi are understood, and answered in their form', (t) => {
  const p = project(t);
  const env = { CLAUDE_PROJECT_DIR: '' };
  const notes = p.run('prompt kimi', { prompt: [{ type: 'text', text: 'paint it' }] }, env).stdout;
  assert.match(notes, /^Project memory from earlier sessions/, 'the first message brings the notes, as plain text');
  assert.equal(p.run('prompt kimi', { prompt: [{ type: 'text', text: 'and the door' }] }, env).stdout, '');
  p.hook('after kimi', { tool_name: 'Bash', tool_input: { command: 'zz' }, error: { message: 'zz: command not found' } }, env);
  p.run('after qwen', { tool_name: 'write_file', tool_input: { file_path: path.join(p.root, 'q.js') }, tool_response: {} }, env);
  let warning = '';
  for (const shell of [0, 1, 2]) {
    warning = p.run('after copilot', {
      tool_name: 'bash', tool_input: { command: 'yy' }, tool_result: { text_result_for_llm: `yy: command not found\n<shellId: ${shell} completed with exit code 127>` },
    }, env).stdout;
  }
  assert.match(JSON.parse(warning).additionalContext, /come back 3 times/, 'a counter in the text does not hide the repetition');
  p.write('new.js', 'x');
  const stop = p.hook('stop kimi', { response_text: 'Painted.' }, env);
  assert.equal(stop.hookSpecificOutput.permissionDecision, 'deny');
  assert.match(stop.hookSpecificOutput.permissionDecisionReason, /have not been saved/);
  assert.match(p.run('activity').stdout, /user asked: paint it\n.*user asked: and the door\n.*failed: zz \(zz: command not found\)\n.*edited: q\.js\n[^]*Claude replied: Painted/);
});

test('the bridge for Pi brings the notes, the warning and the reminder', async (t) => {
  const p = project(t);
  const { default: extension } = await import(pathToFileURL(path.join(path.dirname(SCRIPT), '..', 'bridge', 'pi.mjs')).href);
  const changes = { HOME: homeOf(p), USERPROFILE: homeOf(p), SESSION_MEMORY_SUMMARIES: 'off', SESSION_MEMORY_JUDGE: 'off', CLAUDE_PROJECT_DIR: '' };
  const before = Object.keys(changes).map((name) => [name, process.env[name]]);
  Object.assign(process.env, changes);
  t.after(() => before.forEach(([name, value]) => {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }));
  const handlers = {};
  const sent = [];
  extension('pi', SCRIPT)({ on: (name, handler) => { handlers[name] = handler; }, sendUserMessage: (text) => sent.push(text) });
  const ctx = { cwd: p.root, sessionManager: { getSessionId: () => 'pi1' } };
  await handlers.session_start({ reason: 'startup' }, ctx);
  assert.match((await handlers.before_agent_start({ prompt: 'paint it' }, ctx)).message.content, /Project memory/);
  const failing = { toolName: 'bash', input: { command: 'zz' }, content: [{ type: 'text', text: 'zz: command not found' }], isError: true };
  assert.equal(await handlers.tool_result(failing, ctx), undefined);
  await handlers.tool_result(failing, ctx);
  assert.match((await handlers.tool_result(failing, ctx)).content.at(-1).text, /come back 3 times/);
  p.write('new.js', 'x');
  await handlers.agent_end({ messages: [{ role: 'assistant', content: [{ text: 'Painted.' }] }] }, ctx);
  assert.match(sent[0], /have not been saved/);
});

test('the MCP server gives the notes, searches, and saves', (t) => {
  const p = project(t);
  const requests = [
    { id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }, { method: 'notifications/initialized' },
    { id: 2, method: 'tools/list' },
    { id: 3, method: 'tools/call', params: { name: 'memory_start', arguments: { project: p.root } } },
    { id: 4, method: 'tools/call', params: { name: 'memory_search', arguments: { project: p.root } } },
    { id: 5, method: 'tools/call', params: { name: 'memory_log', arguments: { project: p.root, summary: 'pond added' } } },
    { id: 6, method: 'nothing' },
  ];
  p.write('pond.js', 'x');
  const { stdout } = spawnSync(process.execPath, [SCRIPT, 'mcp'], {
    encoding: 'utf8', input: requests.map((request) => `${JSON.stringify({ jsonrpc: '2.0', ...request })}\n`).join(''), env: { ...process.env, HOME: homeOf(p), USERPROFILE: homeOf(p) },
  });
  const answers = Object.fromEntries(stdout.trim().split('\n').map((line) => JSON.parse(line)).map((answer) => [answer.id, answer]));
  assert.equal(answers[1].result.protocolVersion, '2025-06-18');
  assert.equal(answers[2].result.tools.length, 4);
  assert.match(answers[3].result.content[0].text, /Project memory/);
  assert.ok(answers[4].result.isError);
  assert.match(answers[5].result.content[0].text, /save 1/);
  assert.equal(answers[6].error.code, -32601);
  assert.match(p.read('save-log.md'), /pond added/);
});

test('the cost report counts what other AI tools used', (t) => {
  const p = project(t);
  const home = homeOf(p);
  const now = new Date().toISOString();
  const total = (input, cached, output) => ({ type: 'event_msg', timestamp: now, payload: { type: 'token_count', info: { total_token_usage: { input_tokens: input, cached_input_tokens: cached, output_tokens: output, total_tokens: input + output } } } });
  put(path.join(home, '.codex/sessions/2026/rollout-1.jsonl'), [
    { type: 'session_meta', payload: { id: 'c', cwd: '/work/pond' } }, { type: 'turn_context', payload: { model: 'gpt-x' } }, total(1000, 0, 1000), total(1000, 0, 1000), total(3000, 1000, 2000),
  ]);
  put(path.join(home, '.gemini/tmp/g/.project_root'), '/work/lamp');
  const answer = { id: 'a', timestamp: now, model: 'gemini-x', tokens: { input: 6000, output: 900, cached: 1000, thoughts: 100 } };
  put(path.join(home, '.gemini/tmp/g/chats/s.jsonl'), [answer, answer]);
  put(path.join(home, '.pi/agent/sessions/x/s.jsonl'), [
    { type: 'session', cwd: '/work/pond' },
    { type: 'message', timestamp: now, message: { role: 'assistant', model: 'glm-x', usage: { input: 1000, output: 1000, cacheRead: 0, cacheWrite: 0, cost: { total: 0.5 } } } },
  ]);
  put(path.join(home, '.kimi-code/sessions/w/s/state.json'), JSON.stringify({ cwd: '/work/lamp' }));
  put(path.join(home, '.kimi-code/sessions/w/s/agents/main/wire.jsonl'), [{ type: 'usage.record', time: Date.now(), model: 'claude-opus-5-6', usage: { inputOther: 1e6, output: 0 } }]);
  put(path.join(home, '.qwen/usage_record.jsonl'), [{ sessionId: 'q', project: '/work/pond' }]);
  put(path.join(home, '.qwen/usage/token-usage-2026-12.jsonl'), [{ timestamp: now, sessionId: 'q', model: 'qwen-x', inputTokens: 9000, cachedTokens: 4000, outputTokens: 0 }]);
  put(path.join(home, '.copilot/session-state/z/events.jsonl'), [
    { type: 'session.start', data: { context: { cwd: '/work/pond' } } },
    { type: 'session.shutdown', timestamp: now, data: { modelMetrics: { 'gpt-y': { usage: { inputTokens: 11000, cacheReadTokens: 5000, outputTokens: 0 } } } } },
  ]);
  put(path.join(home, '.factory/sessions/x/s.settings.json'), JSON.stringify({ model: 'm', tokenUsage: { inputTokens: 13000 } }));
  const { stdout } = p.run('cost', {}, { CODEX_HOME: '', COPILOT_HOME: '', HERMES_HOME: '', XDG_DATA_HOME: '' });
  for (const line of [
    'Codex: price not known, 5k tokens', 'Gemini CLI: price not known, 7k tokens', 'Pi: $0.50, 2k tokens', 'Kimi Code: $4.00, 1.0M tokens',
    'Qwen Code: price not known, 9k tokens', 'Copilot CLI: price not known, 11k tokens', 'Factory Droid: price not known, 13k tokens',
  ]) assert.ok(stdout.includes(`- ${line}`), `${line}\n${stdout}`);
  assert.match(stdout, /worth \$4\.50 at API prices/);
  assert.match(stdout, /By project:\n- lamp: \$4\.00[^]*- pond: \$0\.50/);
  assert.match(stdout, /Factory Droid were never compared with a real session/);
});

test('the full output of a command is kept without keys, found again, and deleted when switched off', (t) => {
  const p = project(t);
  const print = (command, stdout) => p.hook('done', { tool_name: 'Bash', tool_input: { command }, tool_response: { stdout, stderr: '' } });
  const key = `sk-ant-${'a1'.repeat(20)}`;
  print('npm test', `first line\n${'dot\n'.repeat(8000)}${key}\n${'dot\n'.repeat(9000)}zebra test failed in stripes.js`);
  print('cat .env', 'COLOUR=zebra');
  print('printenv', 'COLOUR=zebra');
  const found = p.run('search zebra').stdout;
  const id = found.match(/npm test \[result ([0-9a-f]{8})\]\nzebra test failed/)[1];
  assert.doesNotMatch(found, /COLOUR/);
  const shown = p.run(`result ${id}`).stdout;
  assert.match(shown, /npm test\n\nfirst line\n[^]*the middle was not kept[^]*stripes\.js/);
  assert.ok(shown.length < 21000);
  print('node a.js', `x\n${key}`);
  const results = path.join(homeOf(p), '.session-memory', 'activity');
  const all = () => fs.readdirSync(results, { recursive: true }).filter((name) => /results[\\/]/.test(name)).map((name) => path.join(results, name));
  assert.equal(all().length, 2);
  for (const file of all()) assert.ok(!fs.readFileSync(file, 'utf8').includes(key));
  assert.match(p.run('status').stdout, /In this project: 2 kept for 7 days, under 0\.1 MB of at most 50 MB/);
  assert.equal(p.hook('approve', { tool_name: 'Bash', tool_input: { command: `node "${SCRIPT}" result ${id}` } }).hookSpecificOutput.permissionDecision, 'allow');

  const old = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
  fs.utimesSync(all()[0], old, old);
  p.hook('start');
  assert.equal(all().length, 1);
  p.run('results off');
  print('npm test', 'zebra');
  assert.equal(all().length, 0);
});

test('times are shown on the clock of this computer, everywhere the same', (t) => {
  const p = project(t);
  const env = { TZ: 'America/New_York' };
  p.hook('done', { tool_name: 'Bash', tool_input: { command: 'npm test' }, tool_response: { stdout: 'zebra' } });
  const records = path.join(homeOf(p), '.session-memory', 'activity');
  const folder = path.join(records, fs.readdirSync(records)[0]);
  const evening = '2026-12-27T02:26:00.000Z';
  for (const name of fs.readdirSync(folder, { recursive: true }).filter((file) => /\.jsonl?$/.test(file))) {
    const file = path.join(folder, name);
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/"t":"[^"]+"/, `"t":"${evening}"`));
  }
  put(path.join(folder, 'summaries.jsonl'), [{ t: evening, type: 'change', title: 'Zebra painted', text: 'Done.' }]);
  const found = p.run('search zebra test', {}, env).stdout;
  const id = found.match(/2026-12-26 npm test \[result (\w+)\]/)[1];
  assert.match(found, /2026-12-26 change: Zebra painted[^]*2026-12-26 21:26 ran: npm test/);
  assert.match(p.run(`result ${id}`, {}, env).stdout, /^2026-12-26 21:26, npm test/);
  assert.match(context(p.hook('start', {}, env)), /2026-12-26 change: Zebra painted/);
});

test('two people share notes, and only after each joins and picks the project', (t) => {
  const [ann, ben] = [project(t), project(t)];
  const hub = path.join(ann.root, '..', 'hub.git');
  noBackground(ann);
  noBackground(ben);
  gitIn(path.dirname(hub), 'init', '-q', '--bare', '-b', 'main', hub);
  for (const p of [ann, ben]) gitIn(p.root, 'remote', 'add', 'origin', 'https://example.com/us/pond.git');
  assert.match(ann.run('share on').stdout, /Join a shared repository first/);
  assert.match(ann.run(['share', 'join', hub, 'Ann Lee']).stdout, /Choose a name/);
  assert.match(ann.run(['share', 'join', hub, 'ann']).stdout, /^Joined/);
  assert.match(ben.run(['share', 'join', hub, 'ann']).stdout, /"ann" is taken/);
  assert.match(ben.run(['share', 'join', hub, 'ben']).stdout, /^Joined/);
  const files = () => gitIn(hub, 'ls-tree', '-r', '--name-only', 'main');
  assert.doesNotMatch(files(), /pond/);

  ann.hook('prompt', { prompt: 'a private thought about the pond' });
  ann.write('session.md', '# Sessions\n\n## 2026-01-02: pump replaced\n\nThe old pump leaked.\n');
  assert.match(ann.run('share on').stdout, /are shared/);
  assert.match(files(), /pond-\w+\/ann\/notes\/session\.md/);
  assert.equal(spawnSync('git', ['grep', '-q', 'private thought', 'main'], { cwd: hub }).status, 1);
  assert.match(context(ben.hook('start')), /^(?:(?!pump replaced)[^])*$/);
  ben.run('share on');
  assert.match(context(ben.hook('start')), /<team>\nWritten by other people\.[^]*- ann, 2026-01-02: pump replaced\n<\/team>/);
  assert.match(ben.run('search leaked').stdout, /From other members[^]*ann, 2026-01-02[^]*The old pump leaked/);

  assert.match(ann.run('share off').stdout, /not shared any more/);
  assert.doesNotMatch(files(), /ann\/notes/);
  ben.run('share now');
  assert.match(ben.run('search leaked').stdout, /No notes match/);
  assert.match(ben.run('share leave').stdout, /^Left/);
  assert.match(ben.run('status').stdout, /Sharing with other people: off/);
});

test('a link that another member shares is not followed', { skip: process.platform === 'win32' }, (t) => {
  const p = project(t);
  const base = path.dirname(p.root);
  const hub = path.join(base, 'hub.git');
  gitIn(base, 'init', '-q', '--bare', '-b', 'main', hub);
  gitIn(p.root, 'remote', 'add', 'origin', 'https://example.com/us/pond.git');
  noBackground(p);
  p.run(['share', 'join', hub, 'ann']);
  p.run('share on');
  put(path.join(base, 'diary.md'), '## 2026-01-01: my diary\n');
  gitIn(base, 'clone', '-q', hub, 'other');
  const name = fs.readdirSync(path.join(base, 'other')).find((entry) => entry.startsWith('pond'));
  fs.mkdirSync(path.join(base, 'other', name, 'eve', 'notes'), { recursive: true });
  fs.symlinkSync(path.join(base, 'diary.md'), path.join(base, 'other', name, 'eve', 'notes', 'session.md'));
  gitIn(path.join(base, 'other'), 'add', '-A');
  gitIn(path.join(base, 'other'), '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'x');
  gitIn(path.join(base, 'other'), 'push', '-q', 'origin', 'HEAD:main');
  p.run('share now');
  assert.doesNotMatch(context(p.hook('start')), /my diary/);
});

async function fakeTelegram(folder) {
  const log = path.join(folder, 'telegram.jsonl');
  put(path.join(folder, 'telegram.mjs'), `
    import fs from 'node:fs'; import http from 'node:http';
    http.createServer((request, response) => {
      let body = '';
      request.on('data', (part) => { body += part; }).on('end', () => {
        const method = request.url.split('/').at(-1);
        fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ method, ...JSON.parse(body) }) + '\\n');
        const code = fs.existsSync(${JSON.stringify(`${log}.code`)}) ? fs.readFileSync(${JSON.stringify(`${log}.code`)}, 'utf8') : 'hello';
        const chat = (id, type, text) => ({ message: { chat: { id, type }, text } });
        response.end(JSON.stringify({ ok: true, result: { getMe: { username: 'pond_bot' }, getUpdates: [chat(1, 'private', 'hi'), chat(2, 'group', code), chat(3, 'private', code)] }[method] ?? {} }));
      });
    }).listen(0, '127.0.0.1', function () { console.log(this.address().port); });`);
  const server = spawn(process.execPath, [path.join(folder, 'telegram.mjs')], { cwd: os.tmpdir(), stdio: ['ignore', 'pipe', 'inherit'] });
  const port = await new Promise((resolve) => { server.stdout.once('data', (data) => resolve(String(data).trim())); });
  return {
    stop: () => server.kill(),
    env: { SESSION_MEMORY_TELEGRAM_API: `http://127.0.0.1:${port}` },
    say: (code) => fs.writeFileSync(`${log}.code`, code),
    sent: () => fs.readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line)).filter(({ method }) => method === 'sendMessage'),
  };
}

test('Telegram gets the titles of new summaries, in the chat that sent the code', async (t) => {
  const p = project(t);
  const telegram = await fakeTelegram(path.join(p.root, '..', 'fake telegram'));
  try {
    const run = (words) => p.run(words, {}, telegram.env).stdout;
    assert.match(run('telegram on'), /no bot token yet/);
    put(path.join(homeOf(p), '.session-memory', 'telegram-token.txt'), `12345678:${'aB3'.repeat(12)}\n`);
    const code = run('telegram on').match(/Send the code (\d{6}) to @pond_bot/)[1];
    assert.match(run('telegram confirm'), /has not arrived yet/);
    telegram.say(code);
    assert.match(run('telegram confirm'), /Telegram is on/);
    assert.equal(telegram.sent()[0].chat_id, 3, 'not the group');

    const claude = fakeClaude(p, JSON.stringify({ result: '[{"type":"bugfix","title":"Pump runs again","text":"A secret detail."}]' }));
    const work = () => {
      for (let i = 0; i < 5; i += 1) p.hook('done', { tool_name: 'Bash', tool_input: { command: `node ${i}.js` } });
      p.run(['background', p.root], {}, { ...claude.env, ...telegram.env });
    };
    work();
    assert.equal(telegram.sent().at(-1).text, 'project\n- bugfix: Pump runs again');
    run('telegram mute');
    work();
    assert.equal(telegram.sent().length, 2);
    assert.match(run('telegram off'), /token is deleted/);
    assert.equal(fs.existsSync(path.join(homeOf(p), '.session-memory', 'telegram-token.txt')), false);
  } finally {
    telegram.stop();
  }
});

test('a trial of the checks finds what they miss, and sealed checks are kept from every agent', (t) => {
  const p = project(t);
  p.write('price.mjs', '// if (n < 5) old\nexport const price = (n) => (n < 10 ? n + 1 : 2);\n');
  p.run('rewrite start');
  const place = path.join(p.root, '.claude', 'worktrees', 'rewrite');
  const check = (numbers) => put(path.join(place, 'checks', 'c.mjs'),
    `import { pathToFileURL } from 'node:url';\nconst { price } = await import(pathToFileURL(process.cwd() + '/price.mjs'));\nconsole.log(${JSON.stringify(numbers)}.map(price).join());\n`);
  put(path.join(place, 'checks', 'checks.json'), JSON.stringify([{ name: 'prices', run: 'node {checks}/c.mjs' }]));
  check([1]);
  assert.match(p.run('rewrite strength').stdout, /Not noticed:\n- price\.mjs:2 {2}export[^]*n <= 10/);
  check([1, 9, 10, 50]);
  const strong = p.run('rewrite strength').stdout;
  assert.match(strong, /The checks noticed (\d+)\./);
  assert.doesNotMatch(strong, /Not noticed/);
  assert.match(p.read('price.mjs'), /n < 10/);

  const decide = (hook, tool, input, agent) => p.hook(hook, { tool_name: tool, tool_input: input, agent_type: agent })?.hookSpecificOutput.permissionDecision;
  const vault = path.join(homeOf(p), '.session-memory', 'rewrites');
  const author = 'session-optimizer:rewriter';
  assert.equal(decide('open', 'Read', { file_path: path.join(vault, 'x') }), undefined, 'nothing is sealed yet');
  p.run('rewrite seal');
  assert.equal(decide('open', 'Read', { file_path: path.join(vault, 'x') }), 'deny');
  assert.equal(decide('open', 'Grep', { pattern: 'x', path: homeOf(p) }), 'deny');
  assert.equal(decide('approve', 'Bash', { command: 'cat ~/.session-memory/rewrites/*/seal.json' }), 'deny');
  assert.equal(decide('open', 'Read', { file_path: path.join(p.root, 'price.mjs') }), undefined);
  assert.equal(decide('open', 'Read', { file_path: path.join(p.root, 'price.mjs') }, author), undefined);
  assert.equal(decide('open', 'Read', { file_path: path.join(p.root, '..', 'other.txt') }, author), 'deny');
  assert.equal(decide('open', 'Glob', { pattern: '../**' }, author), 'deny');
  assert.equal(decide('open', 'Write', { file_path: path.join(p.root, 'price.mjs') }, author), 'deny');
  assert.equal(decide('open', 'Write', { file_path: path.join(place, 'new', 'price.mjs') }, author), undefined);
  assert.equal(decide('approve', 'Bash', { command: 'ls' }, author), 'deny');
  assert.equal(decide('approve', 'Bash', { command: 'ls' }, `${author}:rewriter`), 'deny', 'the desktop app gives the name twice');
  p.run('rewrite drop');
  assert.equal(decide('open', 'Read', { file_path: path.join(vault, 'x') }), undefined);
});
