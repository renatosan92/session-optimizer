import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SCRIPT = fileURLToPath(new URL('../scripts/memory.mjs', import.meta.url));

function guardClaude(base) {
  const [folder, called] = [path.join(base, 'no claude'), path.join(base, 'claude was called')];
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, 'claude'), `#!/bin/sh\necho called > "${called}"\nexit 1\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(folder, 'claude.cmd'), `@echo called > "${called}"\r\n@exit /b 1\r\n`);
  return { PATH: `${folder}${path.delimiter}${process.env.PATH}`, wasCalled: () => fs.existsSync(called) };
}

export function project(t, { git = true, setUp = true } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'session memory '));
  const guard = guardClaude(base);
  t.after(() => {
    const wasCalled = guard.wasCalled();
    fs.rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    assert.equal(wasCalled, false, 'the test started claude without a stand-in');
  });
  const root = path.join(base, 'project');
  fs.mkdirSync(root);
  const run = (command, event = {}, env = {}) => {
    const result = spawnSync(process.execPath, [SCRIPT, ...(Array.isArray(command) ? command : command.split(' '))], {
      cwd: root,
      encoding: 'utf8',
      input: JSON.stringify({ session_id: 's1', cwd: root, ...event }),
      env: { ...process.env, CLAUDE_PROJECT_DIR: root, CLAUDE_PLUGIN_DATA: path.join(base, 'data'), HOME: path.join(base, 'home'), USERPROFILE: path.join(base, 'home'), SESSION_MEMORY_DEBUG: '1', SESSION_MEMORY_SUMMARIES: 'off', SESSION_MEMORY_JUDGE: 'off', CLAUDE_CODE_EXECPATH: '', PATH: guard.PATH, ...env },
    });
    assert.equal(result.stderr, '');
    return result;
  };
  const p = {
    root,
    run,
    hook: (command, event, env) => {
      const { stdout } = run(command, event, env);
      return stdout ? JSON.parse(stdout) : null;
    },
    write: (name, text) => fs.writeFileSync(path.join(root, name), text),
    read: (name) => fs.readFileSync(path.join(root, name), 'utf8'),
    git: (...args) => assert.equal(spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: root }).status, 0),
    head: () => spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim(),
  };
  if (git) p.git('init', '-q');
  if (setUp) run('init');
  return p;
}

export const context = (output) => output.hookSpecificOutput.additionalContext;

export function fakeClaude(p, answer) {
  const folder = path.join(p.root, '..', 'fake claude');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'fake.mjs'),
    `import fs from 'node:fs';
     fs.writeFileSync(${JSON.stringify(path.join(folder, 'asked.json'))}, JSON.stringify({ args: process.argv.slice(2), text: fs.readFileSync(0, 'utf8'), child: process.env.SESSION_MEMORY_CHILD }));
     console.log(${JSON.stringify(answer)});`);
  fs.writeFileSync(path.join(folder, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "$(dirname "$0")/fake.mjs" "$@"\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(folder, 'claude.cmd'), `@"${process.execPath}" "%~dp0fake.mjs" %*\r\n`);
  return {
    env: { PATH: `${folder}${path.delimiter}${process.env.PATH}`, CLAUDE_CODE_EXECPATH: '', SESSION_MEMORY_SUMMARIES: 'on', SESSION_MEMORY_JUDGE: 'on' },
    asked: () => JSON.parse(fs.readFileSync(path.join(folder, 'asked.json'), 'utf8')),
  };
}

export const gitIn = (folder, ...args) => {
  const result = spawnSync('git', args, { cwd: folder, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
};
