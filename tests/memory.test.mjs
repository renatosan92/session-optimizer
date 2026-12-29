import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { findSecrets, redact } from '../scripts/secrets.mjs';
import { workingCommands } from '../scripts/learn.mjs';
import { wordPieces } from '../scripts/meaning.mjs';
import { linesToHide, linesWithValue } from '../scripts/loose.mjs';
import { projectName } from '../scripts/repository.mjs';
import { SCRIPT, context, fakeClaude, gitIn, project } from './project.mjs';

test('init creates the files and a second run changes nothing', (t) => {
  const p = project(t);
  const names = ['README.md', 'AGENTS.md', 'CLAUDE.md', 'progress.md', 'session.md', 'bugs-and-fixes.md'];
  const before = names.map(p.read);
  assert.doesNotMatch(p.run('init').stdout, /created|added/);
  assert.deepEqual(names.map(p.read), before);
});

test('init gives Claude the rule to fix and report bugs', (t) => {
  assert.match(project(t).read('AGENTS.md'), /When you find a bug.*fix it and tell the user/s);
});

test('init keeps existing files and adds to AGENTS.md and CLAUDE.md', (t) => {
  const p = project(t, { setUp: false });
  p.write('CLAUDE.md', 'Use tabs.');
  p.write('AGENTS.md', 'Be brief.\n');
  p.write('progress.md', 'mine\n');
  p.run('init');
  assert.equal(p.read('CLAUDE.md'), 'Use tabs.\n\n@AGENTS.md\n');
  assert.match(p.read('AGENTS.md'), /^Be brief\.\n\n<!-- session-memory:start -->/);
  assert.equal(p.read('progress.md'), 'mine\n');
});

test('start loads progress, only the newest session, and bug titles', (t) => {
  const p = project(t);
  p.write('progress.md', '# Progress\r\n<!-- hidden -->\r\n## Goal\r\nShip it\r\n');
  p.write('session.md', '# Sessions\n<!--\n## YYYY example\n-->\n## 2026-02-02: new\nnewest\n\n## 2026-01-01: old\noldest\n');
  p.write('bugs-and-fixes.md', '# Bugs\n## 2026-01-01: login loops\n**Fix:** details\n');
  const text = context(p.hook('start'));
  assert.match(text, /Ship it/);
  assert.match(text, /newest/);
  assert.match(text, /- 2026-01-01: login loops/);
  assert.doesNotMatch(text, /hidden|YYYY|oldest|details/);
});

test('start stays under the 10,000 character limit', (t) => {
  const p = project(t);
  p.write('progress.md', 'x'.repeat(50000));
  p.write('session.md', `## a\n${'y'.repeat(50000)}`);
  p.write('bugs-and-fixes.md', '## bug title\n'.repeat(5000));
  const text = context(p.hook('start'));
  assert.ok(text.length < 10000, String(text.length));
  assert.match(text, /Read progress\.md for the rest/);
});

test('the hooks are silent in a folder that is not a project', (t) => {
  const p = project(t, { setUp: false, git: false });
  assert.equal(p.hook('start'), null);
  p.write('a.txt', '1');
  assert.equal(p.hook('stop'), null);
});

for (const git of [true, false]) {
  test(`stop reminds once per batch of unsaved work (${git ? 'git' : 'no git'})`, (t) => {
    const p = project(t, { git });
    p.hook('start');
    assert.equal(p.hook('stop'), null, 'nothing changed');
    p.write('a.txt', '1');
    assert.equal(p.hook('stop').decision, 'block');
    assert.equal(p.hook('stop', { stop_hook_active: true }), null);
    assert.equal(p.hook('stop'), null, 'same work is not repeated');
    p.write('a.txt', '22');
    assert.equal(p.hook('stop').decision, 'block');
  });
}

test('stop is silent when the session was saved, and after a commit', (t) => {
  const p = project(t);
  p.hook('start');
  p.write('a.txt', '1');
  p.write('session.md', '## 2026-01-01: saved\n');
  assert.equal(p.hook('stop'), null);
  p.git('add', '-A');
  p.git('commit', '-qm', 'x');
  assert.equal(p.hook('stop'), null);
});

test('unsaved work survives a compaction', (t) => {
  const p = project(t);
  p.hook('start');
  p.write('a.txt', '1');
  p.hook('start', { source: 'compact' });
  assert.equal(p.hook('stop').decision, 'block');
});

test('stop is silent in plan mode and when switched off', (t) => {
  const p = project(t);
  p.hook('start');
  p.write('a.txt', '1');
  assert.equal(p.hook('stop', { permission_mode: 'plan' }), null);
  assert.equal(p.hook('stop', {}, { SESSION_MEMORY_REMINDER: 'off' }), null);
});

test('a key in the memory files is reported once, without its value', (t) => {
  const p = project(t);
  p.hook('start');
  const key = `sk-ant-${'a1'.repeat(15)}`;
  p.write('session.md', `## 2026-01-01: x\nused ${key}\n`);
  const check = p.run('check');
  assert.equal(check.status, 1);
  assert.equal(check.stdout, 'session.md:2: possible Anthropic key\n');
  const { reason } = p.hook('stop', { stop_hook_active: true });
  assert.match(reason, /session\.md:2/);
  assert.ok(!reason.includes(key));
  assert.equal(p.hook('stop', { stop_hook_active: true }), null);
});

test('secret patterns', () => {
  for (const text of [`ghp_${'a'.repeat(36)}`, 'DB_PASSWORD="hunter22x"', '-----BEGIN PRIVATE KEY-----', 'Authorization: Bearer abcdefgh123']) {
    assert.equal(findSecrets(text).length, 1, text);
  }
  for (const text of ['api_token = process.env.API_TOKEN', 'max_tokens=4096', 'the API key in .env', 'API_TOKEN=your-token-here']) {
    assert.deepEqual(findSecrets(text), [], text);
  }
});

test('a memory file that links outside the project is not read', { skip: process.platform === 'win32' }, (t) => {
  const p = project(t);
  const outside = path.join(p.root, '..', 'outside.md');
  fs.writeFileSync(outside, 'private notes');
  fs.rmSync(path.join(p.root, 'progress.md'));
  fs.symlinkSync(outside, path.join(p.root, 'progress.md'));
  assert.doesNotMatch(context(p.hook('start')), /private notes/);
});

const BUGS = `# Bugs
<!--
## example src/auth.ts
-->
## 2026-03-01: users logged out after a minute
**Fix:** compare milliseconds.
**Files:** \`src/auth.ts:12\`, lib\\\\util.js.

## 2026-02-01: slow page
**Files:** other/auth.ts
`.replaceAll('\\\\', '\\');

test('search ranks the best entry first and reads old sessions', (t) => {
  const p = project(t);
  p.write('bugs-and-fixes.md', BUGS);
  p.write('session-archive.md', '# Old\n## 2025-01-01: sesión de precios\nElegimos Stripe.\n');
  assert.match(p.run('search how was the logout bug fixed, users logged out').stdout, /^bugs-and-fixes\.md:5\n## 2026-03-01/);
  assert.match(p.run('search sesion').stdout, /^session-archive\.md:2\n/);
  assert.equal(p.run('search kubernetes').stdout, 'No notes match.\n');
  assert.equal(p.run('search how did the').stdout, 'No notes match.\n');
});

test('opening a file shows the bugs that name it, once per session', (t) => {
  const p = project(t);
  p.write('bugs-and-fixes.md', BUGS);
  const open = (file, event) => p.hook('open', { tool_name: 'Read', tool_input: { file_path: file }, ...event });
  const text = context(open(path.join(p.root, 'src', 'auth.ts')));
  assert.match(text, /compare milliseconds/);
  assert.doesNotMatch(text, /slow page|example/);
  assert.equal(open(path.join(p.root, 'src', 'auth.ts')), null);
  assert.ok(open(path.join(p.root, 'src', 'auth.ts'), { session_id: 's2' }));
  assert.ok(open(path.join(p.root, 'lib', 'util.js')));
  for (const other of ['src/oauth.ts', 'auth.ts', 'bugs-and-fixes.md', '../src/auth.ts']) {
    assert.equal(open(path.join(p.root, other)), null, other);
  }
});

test('the third identical error gives a warning, then the count starts again', (t) => {
  const p = project(t);
  const fail = (error, event) => p.hook('failure', { tool_name: 'Bash', error, ...event });
  const run = (n) => `Exit code 1\nTypeError at app.js:${n} (took ${n}.5 ms)`;
  assert.equal(fail(run(1)), null);
  assert.equal(fail('Exit code 1\nanother error'), null);
  assert.equal(fail(run(2)), null);
  assert.match(context(fail(run(3))), /come back 3 times/);
  assert.equal(fail(run(4)), null);
});

test('errors that differ, say nothing or were interrupted give no warning', (t) => {
  const p = project(t);
  for (const failed of [5, 4, 3, 2]) assert.equal(p.hook('failure', { tool_name: 'Bash', error: `Exit code 1\n${failed} tests failed` }), null);
  for (let i = 0; i < 4; i += 1) {
    assert.equal(p.hook('failure', { tool_name: 'Bash', error: 'Exit code 1' }), null);
    assert.equal(p.hook('failure', { tool_name: 'Bash', error: 'stopped', is_interrupt: true }), null);
  }
});

test('check lists done items without a label', (t) => {
  const p = project(t);
  assert.equal(p.run('check').status, 0);
  p.write('progress.md', '# P\n## Done\n\n- a (checked: `npm test`,\n  12 pass)\n- b (not verified)\n- c\n- d (checked: )\n\n## Next\n- e\n');
  const { status, stdout } = p.run('check');
  assert.equal(status, 1);
  assert.deepEqual(stdout.match(/progress\.md:\d+/g), ['progress.md:7', 'progress.md:8']);
});

test('ordinary notes about passwords and tokens are not reported as keys', () => {
  for (const text of [
    "var DATA_API_KEY = '.data-api';",
    'Login shows "password: incorrect."', 'password: required field', 'password=req.body.password',
    'access_token: refreshed', 'const user_token = getToken()', 'api_token=user.session.token',
  ]) assert.deepEqual(findSecrets(text), [], text);
  for (const text of ['DB_PASSWORD=correcthorse', 'password: hunter22x', 'The password: "S3cret!pass"', 'api_token: abcd-1234-efgh']) {
    assert.equal(findSecrets(text).length, 1, text);
  }
});

test('a "## " line inside a code block does not cut an entry short', (t) => {
  const p = project(t);
  p.write('session.md', '## 2026-01-01: new\n```sh\n## build step\nmake\n```\n**Next:** ship it\n');
  assert.match(context(p.hook('start')), /ship it/);
});

test('files without an extension, with brackets, spaces or a Windows path are matched', (t) => {
  const p = project(t);
  const cases = [
    ['Dockerfile, a.js', 'Dockerfile'], ['`app/[id].tsx`', 'app/[id].tsx'], ['`my page.js`', 'my page.js'],
    ['..\\src\\x.py', 'src/x.py'], ['`main.js:12`', 'main.js'],
  ];
  cases.forEach(([files, file], i) => {
    p.write('bugs-and-fixes.md', `## bug\n**Files:** ${files}\n`);
    assert.ok(p.hook('open', { session_id: `f${i}`, tool_input: { file_path: path.join(p.root, file) } }), files);
  });
  p.write('bugs-and-fixes.md', '## bug\nThe build failed.\n');
  assert.equal(p.hook('open', { tool_input: { file_path: path.join(p.root, 'build') } }), null);
});

test('check reads numbered done items too', (t) => {
  const p = project(t);
  p.write('progress.md', '## Done\n- a (not verified)\n1. b\n');
  assert.match(p.run('check').stdout, /^progress\.md:3:/);
});

test('init fills in empty files, so the hooks work', (t) => {
  const p = project(t, { setUp: false });
  p.write('progress.md', '');
  p.run('init');
  assert.match(p.read('progress.md'), /## Goal/);
  assert.ok(p.hook('start'));
});

test('stop reminds about work done after a save in the same turn', (t) => {
  const p = project(t);
  const at = (name, seconds) => fs.utimesSync(path.join(p.root, name), seconds, seconds);
  const now = Math.floor(Date.now() / 1000);
  p.hook('start');
  p.write('a.txt', 'fix');
  p.write('session.md', '## 2026-01-01: fix saved\n');
  p.write('AGENTS.md', 'a new lesson');
  p.write('b.txt', 'more work');
  at('a.txt', now + 10); at('session.md', now + 20); at('AGENTS.md', now + 25); at('b.txt', now + 30);
  assert.match(p.hook('stop').reason, /Always save a bug fix/);

  p.write('b.txt', 'second fix');
  p.write('session.md', '## 2026-01-01: both fixes saved\n');
  p.write('AGENTS.md', 'another lesson');
  at('b.txt', now + 40); at('session.md', now + 50); at('AGENTS.md', now + 60);
  assert.equal(p.hook('stop'), null);
});

test('init gives Claude the rule to save after every fix', (t) => {
  assert.match(project(t).read('AGENTS.md'), /After every fix.*save it/s);
});

test('a project without memory files is set up automatically, asked once', (t) => {
  const p = project(t, { setUp: false });
  assert.match(context(p.hook('start')), /session-optimizer:init/);
  assert.equal(p.hook('stop'), null, 'a question changes nothing');
  p.write('a.txt', '1');
  assert.match(p.hook('stop').reason, /session-optimizer:init/);
  p.write('a.txt', '22');
  assert.equal(p.hook('stop'), null);
});

test('a new project that starts as an empty folder is noticed', (t) => {
  const p = project(t, { setUp: false, git: false });
  assert.equal(p.hook('start'), null);
  p.write('index.html', '<p>hi</p>');
  assert.match(p.hook('stop').reason, /session-optimizer:init/);
});

test('automatic setup stays out of personal folders, skipped projects and when off', (t) => {
  const p = project(t, { setUp: false });
  assert.equal(p.hook('start', {}, { SESSION_MEMORY_AUTO_SETUP: 'off' }), null);
  assert.equal(p.hook('start', {}, { HOME: p.root, USERPROFILE: p.root }), null, 'home');
  const inside = path.join(p.root, 'user');
  assert.equal(p.hook('start', {}, { HOME: inside, USERPROFILE: inside }), null, 'above home');
  const downloads = path.join(p.root, 'Downloads');
  fs.mkdirSync(downloads);
  fs.writeFileSync(path.join(downloads, 'index.html'), '');
  assert.equal(p.hook('start', {}, { CLAUDE_PROJECT_DIR: downloads }), null, 'Downloads');

  p.run('skip');
  assert.equal(p.hook('start'), null, 'skipped');
  p.run('init');
  assert.ok(p.hook('start'), 'init after skip works');
});

test('a message that matches older notes gets their titles, once', (t) => {
  const p = project(t);
  p.write('bugs-and-fixes.md', '## 2026-01-01: login loops on Safari\n**Fix:** set the cookie path\n\n## 2026-01-02: slow page\n**Fix:** cache\n');
  p.write('session.md', '## 2026-02-02: newest checkout work\nx\n\n## 2026-01-01: checkout redesign\ny\n');
  const send = (prompt) => p.hook('prompt', { prompt });
  assert.equal(send('hello, please fix the bug'), null);
  assert.equal(send('/session-optimizer:search login'), null);
  const text = context(send('the login is broken again'));
  assert.match(text, /bugs-and-fixes\.md:1 2026-01-01: login loops/);
  assert.doesNotMatch(text, /slow page/);
  assert.equal(send('the login is broken again'), null);
  const checkout = context(send('continue the checkout'));
  assert.match(checkout, /session\.md:4 /);
  assert.doesNotMatch(checkout, /newest checkout/);
});

test('the repeated-error warning names matching bugs', (t) => {
  const p = project(t);
  p.write('bugs-and-fixes.md', '## 2026-01-01: cookie path rejected\n**Fix:** x\n');
  const fail = () => p.hook('failure', { tool_name: 'Bash', error: 'Exit code 1\ncookie path rejected' });
  fail(); fail();
  assert.match(context(fail()), /Possible matches:\n- bugs-and-fixes\.md:1 2026-01-01: cookie path rejected/);
});

const run = (p, command, ...args) => spawnSync(process.execPath, [SCRIPT, command, ...args], {
  cwd: p.root,
  encoding: 'utf8',
  env: { ...process.env, CLAUDE_PROJECT_DIR: '', HOME: path.join(p.root, '..', 'home'), USERPROFILE: path.join(p.root, '..', 'home') },
});
const exists = (p, name) => fs.existsSync(path.join(p.root, name));

function withSaves(t, options) {
  const p = project(t, { ...options, setUp: false });
  p.write('a.txt', 'a1'); p.write('b.txt', 'b1'); p.write('old.txt', 'old');
  p.run('init');
  p.write('a.txt', 'a2 longer');
  fs.rmSync(path.join(p.root, 'old.txt'));
  fs.mkdirSync(path.join(p.root, 'sub'));
  p.write('sub/new.txt', 'new');
  assert.match(run(p, 'log', 'login fixed: cookie path').stdout, /save 1 /);
  p.write('b.txt', 'b2 longer');
  assert.match(run(p, 'log', 'second').stdout, /save 2 /);
  return p;
}

test('the save log lists each save, newest first', (t) => {
  const p = withSaves(t);
  const log = p.read('save-log.md');
  assert.ok(log.indexOf('## Save 2: second') < log.indexOf('## Save 1: login fixed: cookie path'));
  assert.match(log, /- Changed: `a\.txt`\n- New: `sub\/new\.txt`\n- Deleted: `old\.txt`\n- Undo: `\/session-optimizer:undo 1`/);
  assert.match(run(p, 'log', 'again').stdout, /nothing to log/);
});

for (const git of [true, false]) {
  test(`undo takes back one save, keeps later work, and can be undone (${git ? 'git' : 'no git'})`, (t) => {
    const p = withSaves(t, { git });
    p.write('c.txt', 'not saved yet');
    const { status, stdout } = run(p, 'undo', '1');
    assert.equal(status, 0, stdout);
    assert.equal(p.read('a.txt'), 'a1');
    assert.equal(p.read('old.txt'), 'old');
    assert.ok(!exists(p, 'sub/new.txt'));
    assert.equal(p.read('b.txt'), 'b2 longer');
    assert.equal(p.read('c.txt'), 'not saved yet');
    assert.match(stdout, /kept as save 3.*undo save 4/s);
    assert.match(run(p, 'undo', '1').stdout, /already undone/);

    assert.equal(run(p, 'undo', '4').status, 0);
    assert.equal(p.read('a.txt'), 'a2 longer');
    assert.equal(p.read('sub/new.txt'), 'new');
    assert.ok(!exists(p, 'old.txt'));
  });
}

test('undo changes nothing when a file changed again later', (t) => {
  const p = withSaves(t);
  p.write('a.txt', 'a3 even longer');
  const { status, stdout } = run(p, 'undo', '1');
  assert.equal(status, 1);
  assert.match(stdout, /Nothing was changed.*- a\.txt/s);
  assert.equal(p.read('a.txt'), 'a3 even longer');
  assert.ok(!exists(p, 'old.txt'));
});

test('restore goes back to a save, keeps unsaved work, and leaves notes and private files alone', (t) => {
  const p = withSaves(t);
  p.write('b.txt', 'unsaved');
  p.write('.env', 'KEY=1');
  p.write('session.md', '## 2026-01-01: note\n');
  const { status, stdout } = run(p, 'restore', '1');
  assert.equal(status, 0, stdout);
  assert.equal(p.read('b.txt'), 'b1');
  assert.equal(p.read('a.txt'), 'a2 longer');
  assert.equal(p.read('.env'), 'KEY=1');
  assert.match(p.read('session.md'), /note/);
  assert.equal(run(p, 'restore', '3').status, 0);
  assert.equal(p.read('b.txt'), 'unsaved');
  assert.match(run(p, 'undo', '99').stdout, /no restore point for save 99/);
});

test('a file that becomes ignored is not taken for deleted', (t) => {
  const p = withSaves(t);
  p.write('.gitignore', 'b.txt\n');
  run(p, 'log', 'ignore b');
  assert.doesNotMatch(p.read('save-log.md'), /Deleted: `b\.txt`/);
  run(p, 'undo', '3');
  assert.equal(p.read('b.txt'), 'b2 longer');
});

test('the log command works from a subfolder', (t) => {
  const p = withSaves(t);
  p.write('b.txt', 'b3');
  assert.match(run({ root: path.join(p.root, 'sub') }, 'log', 'x').stdout + run(p, 'log', 'y').stdout, /save 3/);
  assert.ok(!exists(p, 'sub/save-log.md'));
});

test('stop logs a save that was not logged', (t) => {
  const p = project(t);
  p.hook('start');
  p.write('a.txt', '1');
  p.write('session.md', '## 2026-01-01: checkout redesign\n');
  assert.equal(p.hook('stop'), null);
  assert.match(p.read('save-log.md'), /## Save \d+: checkout redesign/);
});

test('the first edit in a project that is not set up can be undone', (t) => {
  const p = project(t, { setUp: false });
  p.write('a.txt', 'before');
  p.hook('open', { tool_name: 'Edit', tool_input: { file_path: path.join(p.root, 'a.txt') } });
  p.write('a.txt', 'after!!');
  p.run('init');
  run(p, 'log', 'first');
  assert.equal(run(p, 'undo', '1').status, 0);
  assert.equal(p.read('a.txt'), 'before');
  assert.ok(exists(p, 'AGENTS.md') && exists(p, 'CLAUDE.md'), 'the setup stays');
});

test('only the plugin\'s own commands and notes are allowed without asking', (t) => {
  const p = project(t);
  const allowed = (tool_name, tool_input) => p.hook('approve', { tool_name, tool_input }) !== null;
  const bash = (text) => allowed('Bash', { command: text });
  const own = `node "${SCRIPT}"`;
  for (const text of [`${own} init`, `${own} check`, `${own} search login cookie`, `${own} log "Fixed: the a/b.js loop"`]) assert.ok(bash(text), text);
  for (const text of [
    `${own} undo 1`, `${own} restore 1`, `${own} check; rm -rf x`, `${own} check && ls`, `${own} search $(id)`, `${own} log "$(id)"`,
    `${own} log "a" > b`, `${own} search a\nid`, 'node "/tmp/memory.mjs" check', `X=1 ${own} check`, 'ls',
  ]) assert.ok(!bash(text), text);
  assert.ok(allowed('Skill', { skill: 'session-optimizer:save' }));
  assert.ok(!allowed('Skill', { skill: 'other:save' }));
  assert.ok(allowed('Edit', { file_path: path.join(p.root, 'session.md') }));
  for (const name of ['AGENTS.md', 'save-log.md', 'a.js', '../session.md']) assert.ok(!allowed('Write', { file_path: path.join(p.root, name) }), name);
});

test('redact removes keys and keeps the rest', () => {
  const key = `sk-ant-${'a1'.repeat(15)}`;
  assert.equal(redact(`run ${key} now, password: incorrect`), 'run [Anthropic key] now, password: incorrect');
  assert.equal(redact('DB_PASSWORD="hunter22x" npm start'), 'DB_PASSWORD="[password]" npm start');
  assert.equal(redact('a -----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY----- b'), 'a [private key] b');
});

test('actions are recorded, searchable, and free of keys and private text', (t) => {
  const p = project(t);
  p.hook('prompt', { prompt: 'make the garden page faster <private>my address</private>' });
  p.hook('done', { tool_name: 'Edit', tool_input: { file_path: path.join(p.root, 'config.js'), old_string: 'photos: 20', new_string: 'photos: 10' } });
  p.hook('done', { tool_name: 'Bash', tool_input: { command: `API_KEY=sk-ant-${'a1'.repeat(15)} node race.js` } });
  p.hook('done', { tool_name: 'Bash', tool_input: { command: `node "${SCRIPT}" check` } });
  p.hook('failure', { tool_name: 'Bash', tool_input: { command: 'npm test' }, error: 'Exit code 1\nmissing canvas' });
  p.hook('stop', { last_assistant_message: 'The garden page is faster now.' });
  const all = p.run('activity').stdout;
  assert.match(all, /user asked: make the garden page faster \[private\]\n.*edited: config\.js: photos: 20 => photos: 10\n.*ran: .*node race\.js\n.*failed: npm test \(.*missing canvas\)\n.*Claude replied: The garden/);
  assert.doesNotMatch(all, /my address|a1a1|memory\.mjs/);
  assert.match(p.run('search garden').stdout, /No notes match\.\n\nFrom the activity record on this computer:\n.*garden/);
  assert.equal(p.run('activity 1').stdout.trim().split('\n').length, 1);
});

test('nothing is recorded when it is off or the project is not set up', (t) => {
  const p = project(t);
  p.hook('prompt', { prompt: 'hello' }, { SESSION_MEMORY_ACTIVITY: 'off' });
  assert.match(p.run('activity').stdout, /Nothing has been recorded/);
  const other = project(t, { setUp: false });
  other.hook('done', { tool_name: 'Bash', tool_input: { command: 'ls' } });
  assert.match(other.run('activity').stdout, /Nothing has been recorded/);
});

test('the message that led to the setup is recorded, and nothing in a folder that is never set up', (t) => {
  const p = project(t, { setUp: false });
  const transcript = path.join(path.dirname(p.root), 'transcript.jsonl');
  const said = (text, minutesAgo, more) =>
    `${JSON.stringify({ type: 'user', timestamp: new Date(Date.now() - minutesAgo * 60000).toISOString(), message: { role: 'user', content: text }, ...more })}\n`;
  const event = { transcript_path: transcript };
  fs.writeFileSync(transcript, said('build a garden page, password: Blue-sky-42', 5) +
    said([{ type: 'tool_result', content: 'ok' }], 4) + said('skill text', 4, { isMeta: true }) + said('<command-name>/clear</command-name>', 4) +
    said([{ type: 'text', text: 'with a pond' }], 3));
  p.write('package.json', '{}');
  p.hook('start', event);
  p.hook('prompt', { ...event, prompt: 'build a garden page, password: Blue-sky-42' });
  p.hook('stop', event);
  p.hook('end', event);
  const records = path.join(path.dirname(p.root), 'home', '.session-memory', 'activity');
  assert.equal(fs.existsSync(records), false);

  p.run('init');
  p.hook('done', { ...event, tool_name: 'Bash', tool_input: { command: 'npm test' } });
  p.hook('prompt', { ...event, prompt: 'make it blue' });
  fs.appendFileSync(transcript, said('make it blue', 0));
  p.hook('stop', { ...event, last_assistant_message: 'It is blue.' });
  p.hook('stop', event);
  p.hook('end', event);
  assert.match(p.run('activity').stdout,
    /^\S+ \S+ user asked: build a garden page, password: \[password[^\]]*\]\n\S+ \S+ user asked: with a pond\n.*ran: npm test\n.*user asked: make it blue\n.*Claude replied: It is blue\.\n$/);
});

test('commands that work are learned from two sessions, and forgotten when wrong', () => {
  const run = (s, x) => ({ s, k: 'run', n: 'Bash', x });
  const fail = (s, x, e) => ({ s, k: 'fail', n: 'Bash', x, e });
  const one = (s) => [fail(s, 'cd app && pytest -q', 'pytest: command not found'), run(s, 'ls'), run(s, 'python -m pytest tests')];
  assert.deepEqual(workingCommands(one('a')), []);
  const learned = [...one('a'), ...one('b')];
  assert.deepEqual(workingCommands(learned), [{ failed: 'pytest', works: 'python -m pytest' }]);
  assert.deepEqual(workingCommands([...learned, run('c', 'pytest -q')]), []);
  const other = (s) => [fail(s, 'python a.py', "'python' is not recognized as an internal command"), run(s, 'py a.py')];
  assert.deepEqual(workingCommands([...other('a'), ...other('b')]), [{ failed: 'python', works: 'py' }]);
  const reading = (s) => [fail(s, 'python a.py', "No module named 'numpy'"), run(s, 'cat a.py')];
  assert.deepEqual(workingCommands([...reading('a'), ...reading('b')]), []);
  const failing = (s) => [fail(s, 'npm test', '3 tests failed'), run(s, 'npx npm test')];
  assert.deepEqual(workingCommands([...failing('a'), ...failing('b')]), []);
});

test('the start of a session shows commands that work', (t) => {
  const p = project(t);
  for (const session_id of ['a', 'b']) {
    p.hook('failure', { session_id, tool_name: 'Bash', tool_input: { command: 'pytest' }, error: 'Exit code 127\npytest: command not found' });
    p.hook('done', { session_id, tool_name: 'Bash', tool_input: { command: 'python3 -m pytest' } });
  }
  assert.match(context(p.hook('start')), /`pytest` failed here\. `python3 -m pytest` worked\./);
});

test('unused tools are switched off and on without touching other settings', (t) => {
  const p = project(t);
  assert.match(p.run('tools').stdout, /Too early/);
  for (let i = 0; i < 12; i += 1) p.hook('prompt', { session_id: `s${i % 3}`, prompt: `message ${i}` });
  p.hook('done', { tool_name: 'Monitor', tool_input: {} });
  const settings = '.claude/settings.local.json';
  fs.mkdirSync(path.join(p.root, '.claude'));
  p.write(settings, '{"permissions":{"allow":["Bash(ls)"],"deny":["CronList"]},"theme":"dark"}');
  const before = JSON.parse(p.read(settings));

  assert.match(p.run('tools').stdout, /Never used in this project: .*Workflow/);
  assert.deepEqual(JSON.parse(p.read(settings)), before);
  p.run('tools off');
  const { deny, allow } = JSON.parse(p.read(settings)).permissions;
  assert.ok(deny.includes('Workflow') && deny.includes('CronList') && !deny.includes('Monitor') && !deny.includes('Bash'));
  assert.deepEqual(allow, ['Bash(ls)']);
  p.run('tools on');
  assert.deepEqual(JSON.parse(p.read(settings)), before);

  p.write(settings, '{broken');
  assert.match(p.run('tools off').stdout, /not valid JSON/);
  assert.equal(p.read(settings), '{broken');
});

test('size counts the project\'s own code', (t) => {
  const p = project(t);
  fs.mkdirSync(path.join(p.root, 'vendor'));
  p.write('a.js', 'x'.repeat(400));
  p.write('a.test.js', 'x'.repeat(400));
  p.write('vendor/b.js', 'x'.repeat(400));
  assert.equal(p.run('size').stdout, 'About 100 tokens in 1 source files, without tests and vendored code.\n100 a.js\n');
});

test('the first save on a computer says that it is the starting point', (t) => {
  const p = project(t);
  fs.rmSync(path.join(p.root, '..', 'home', '.session-memory', 'backups'), { recursive: true, force: true });
  assert.match(p.run('log first').stdout, /restore point 0/);
  assert.match(p.run('log second').stdout, /since save 0, so there is nothing to log/);
});

const ran = (p, count) => {
  for (let i = 0; i < count; i += 1) p.hook('done', { tool_name: 'Bash', tool_input: { command: `node step${i}.js` } });
};

test('activity is summarised by Claude Code, once, without tools or hooks', (t) => {
  const p = project(t);
  const result = JSON.stringify([{ type: 'bugfix', title: 'Lighthouse lamp stays on', text: 'The timer was never cleared.', files: ['lamp.js'] }, { title: 'no text' }]);
  const claude = fakeClaude(p, JSON.stringify({ result: `Here it is:\n${result}`, usage: { input_tokens: 900, output_tokens: 60 } }));
  p.hook('prompt', { prompt: 'fix the lamp' });
  ran(p, 4);
  p.run(['background', p.root], {}, claude.env);

  const { args, text, child } = claude.asked();
  assert.equal(child, '1');
  assert.deepEqual(args.slice(-2), ['--tools', '']);
  assert.ok(args.includes('--strict-mcp-config') && args.includes('You write short memory notes.'));
  assert.match(text, /user asked: fix the lamp\n.*ran: node step0\.js/);
  assert.match(p.run('status').stdout, /1 written, 1 requests, 960 tokens/);
  assert.match(p.run('search timer').stdout, /Summaries written by AI:\n[\d-]+ bugfix: Lighthouse lamp stays on\nThe timer was never cleared\.\nFiles: lamp\.js/);
  assert.match(context(p.hook('start')), /<recent-summaries>[\s\S]*Lighthouse lamp stays on/);

  p.run(['background', p.root], {}, claude.env);
  assert.match(p.run('status').stdout, /1 requests/);
});

test('a failed summary keeps the work, says why, and waits before it tries again', (t) => {
  const p = project(t);
  const claude = fakeClaude(p, JSON.stringify({ is_error: true, result: 'Not logged in' }));
  ran(p, 5);
  p.run(['background', p.root], {}, claude.env);
  p.run(['background', p.root], {}, claude.env);
  const { stdout } = p.run('status');
  assert.match(stdout, /0 written, 0 requests[\s\S]*The last summary failed: Not logged in/);
});

test('nothing is recorded in the session that writes a summary', (t) => {
  const p = project(t);
  p.hook('prompt', { prompt: 'Below is a log' }, { SESSION_MEMORY_CHILD: '1' });
  assert.match(p.run('activity').stdout, /Nothing has been recorded/);
});

test('what Claude Code writes as a message is not recorded as one of the user', (t) => {
  const p = project(t);
  assert.equal(p.hook('prompt', { prompt: '<task-notification>\n<summary>Agent "pond" finished</summary>' }), null);
  assert.match(p.run('activity').stdout, /Nothing has been recorded/);
});

test('sync shares the record between two computers, and only after it is turned on', (t) => {
  const one = project(t);
  const two = project(t);
  const hub = path.join(one.root, '..', 'hub.git');
  gitIn(path.dirname(hub), 'init', '-q', '--bare', '-b', 'main', hub);
  for (const p of [one, two]) {
    gitIn(p.root, 'init', '-q');
    gitIn(p.root, 'remote', 'add', 'origin', 'https://example.com/me/Lamp.git');
  }
  one.hook('prompt', { prompt: `paint the lighthouse sk-ant-${'a1'.repeat(15)}` });
  assert.match(one.run('sync now').stdout, /Cloud sync is off/);
  assert.match(one.run('sync on https://me:secret@example.com/x').stdout, /holds a password/);
  assert.match(one.run(['sync', 'on', hub]).stdout, /^Sent/);
  two.hook('prompt', { prompt: 'clean the garden' });
  assert.match(two.run(['sync', 'on', hub]).stdout, /^Sent/);
  assert.match(two.run('search lighthouse').stdout, /user asked: paint the lighthouse \[Anthropic key\]/);
  assert.match(one.run('sync now').stdout, /^Sent/);
  assert.match(one.run('search garden').stdout, /clean the garden/);
  assert.match(gitIn(hub, 'ls-tree', '-r', '--name-only', 'main'), /^lamp-[0-9a-f]{8}\/[^/]+\/notes\/progress\.md$/m);
  assert.doesNotMatch(gitIn(hub, 'log', '--format=%ae', 'main'), /@(?!localhost)/);
  one.run('sync off');
  assert.doesNotMatch(one.run('search garden').stdout, /clean the garden/);
});

test('a project has one name however its git address is written', (t) => {
  const p = project(t);
  gitIn(p.root, 'init', '-q');
  gitIn(p.root, 'remote', 'add', 'origin', 'git@github.com:me/Lamp.git');
  const name = projectName(p.root);
  gitIn(p.root, 'remote', 'set-url', 'origin', 'https://github.com/me/lamp');
  assert.equal(projectName(p.root), name);
});

test('the viewer answers only with its key and its own name', async (t) => {
  const p = project(t);
  p.hook('prompt', { prompt: 'paint the <b>lighthouse</b>' });
  const [, port, key, id] = p.run('view', {}, { SESSION_MEMORY_BROWSER: 'off' }).stdout.match(/127\.0\.0\.1:(\d+)\/#([\w-]+)\.(\w+)/);
  const { pid } = JSON.parse(fs.readFileSync(path.join(p.root, '..', 'home', '.session-memory', 'viewer.json'), 'utf8'));
  try {
    if (process.platform === 'win32') {
      fs.renameSync(p.root, `${p.root} moved`);
      fs.renameSync(`${p.root} moved`, p.root);
    }
    const get = (address, headers) => new Promise((resolve, reject) => {
      http.get({ host: '127.0.0.1', port, path: address, headers }, (answer) => {
        let text = '';
        answer.on('data', (part) => { text += part; }).on('end', () => resolve({ status: answer.statusCode, text }));
      }).on('error', reject);
    });
    assert.equal((await get('/projects')).status, 403);
    assert.equal((await get('/projects', { 'x-key': 'x'.repeat(key.length) })).status, 403);
    assert.equal((await get('/projects', { 'x-key': key, host: 'evil.example' })).status, 403);
    assert.match((await get('/')).text, /<title>Session Optimizer/);
    const overview = JSON.parse((await get(`/overview?project=${id}`, { 'x-key': key })).text);
    assert.equal(overview.activity[0].x, 'paint the <b>lighthouse</b>');
    assert.match((await get(`/search?project=${id}&q=lighthouse`, { 'x-key': key })).text, /lighthouse/);
  } finally {
    process.kill(pid);
    const alive = () => {
      try {
        return process.kill(pid, 0);
      } catch {
        return false;
      }
    };
    for (let i = 0; i < 50 && alive(); i += 1) await new Promise((resolve) => { setTimeout(resolve, 100); });
    await new Promise((resolve) => { setTimeout(resolve, 1000); });
  }
});

test('connect adds hooks and skills to another tool, and disconnect takes back only those', (t) => {
  const p = project(t);
  const home = path.join(p.root, '..', 'home');
  assert.match(p.run('connect codex').stdout, /Codex was not found/);
  fs.mkdirSync(path.join(home, '.gemini'), { recursive: true });
  const file = path.join(home, '.gemini', 'settings.json');
  const own = { theme: 'dark', hooks: { AfterTool: [{ hooks: [{ type: 'command', command: 'mine' }] }] } };
  fs.writeFileSync(file, JSON.stringify(own));
  p.run('connect gemini');
  p.run('connect gemini');
  const { hooks, theme } = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(theme, 'dark');
  assert.equal(hooks.AfterTool.length, 2);
  assert.match(hooks.SessionStart[0].hooks[0].command, /^node ".*memory\.mjs" start gemini$/);
  const skill = fs.readFileSync(path.join(home, '.agents', 'skills', 'session-optimizer-save', 'SKILL.md'), 'utf8');
  assert.match(skill, /^name: session-optimizer-save$/m);
  assert.doesNotMatch(skill, /CLAUDE_PLUGIN_ROOT|session-optimizer:[a-z]/);
  p.run('disconnect gemini');
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), own);
  assert.ok(!fs.existsSync(path.join(home, '.agents', 'skills', 'session-optimizer-save')));

  fs.writeFileSync(file, '{ // a comment\n}');
  assert.match(p.run('connect gemini').stdout, /left alone/);
  assert.equal(fs.readFileSync(file, 'utf8'), '{ // a comment\n}');
});

test('events of Codex, Gemini CLI and Cursor are understood, and answered in their form', (t) => {
  const p = project(t);
  const env = { CLAUDE_PROJECT_DIR: '' };
  p.hook('after codex', { tool_name: 'apply_patch', tool_input: { command: '*** Begin Patch\n*** Add File: a.js\n+x\n*** Update File: b.js\n*** End Patch' }, tool_response: 'Done' }, env);
  p.hook('prompt gemini', { prompt: '<hook_context>notes</hook_context>\n\npaint it' }, env);
  p.hook('after gemini', { tool_name: 'run_shell_command', tool_input: { command: 'zz' }, tool_response: { llmContent: 'zz: command not found\nExit Code: 127' } }, env);
  p.hook('after cursor', { cwd: undefined, session_id: undefined, conversation_id: 'c', workspace_roots: [p.root], tool_name: 'Shell', tool_input: { command: 'npm test' }, tool_output: '{"exitCode":0}' }, env);
  p.hook('reply cursor', { text: 'All done.' }, env);
  assert.match(p.run('activity').stdout,
    /edited: a\.js\n.*edited: b\.js\n.*user asked: paint it\n.*failed: zz \(Exit code 127 .*\)\n.*ran: npm test \[result \w+\]\n.*Claude replied: All done\./);
  assert.match(p.hook('start cursor', {}, env).additional_context, /Project memory/);
  assert.equal(p.hook('start gemini', {}, env).hookSpecificOutput.hookEventName, 'SessionStart');
});

test('text is split into the pieces the model knows', () => {
  const vocabulary = new Map(['[CLS]', '[SEP]', '[UNK]', 'light', '##house', 'cafe', '!'].map((piece, i) => [piece, i]));
  assert.deepEqual(wordPieces('Lighthouse Café! zz', vocabulary), [0, 3, 4, 5, 6, 2, 1]);
});

test('the end of a session starts the summary in the background', async (t) => {
  const p = project(t);
  const claude = fakeClaude(p, JSON.stringify({ result: '[{"type":"change","title":"Lamp is red","text":"Painted."}]' }));
  ran(p, 5);
  p.hook('end', {}, claude.env);
  for (let i = 0; i < 40 && !/1 written/.test(p.run('status').stdout); i += 1) await new Promise((resolve) => { setTimeout(resolve, 250); });
  assert.match(p.run('status').stdout, /1 written/);
  await new Promise((resolve) => { setTimeout(resolve, 500); });
});

test('search by meaning finds a note without any of its words', { skip: !process.env.SESSION_MEMORY_TEST_MODEL }, (t) => {
  const p = project(t);
  p.write('session.md', '# Sessions\n\n## 2026-01-02: password reset mail never arrives\n\n## 2026-01-01: nightly database backup\n');
  assert.match(p.run('meaning on').stdout, /Search by meaning is on\./);
  assert.match(p.run('search account recovery').stdout, /No notes match\.\n\nClose in meaning:\nsession\.md:3: ## 2026-01-02: password reset mail/);
  assert.match(p.run('meaning off').stdout, /deleted/);
});

const sqlite = await import('node:sqlite').catch(() => null);

test('claude-mem history is read where it is, without changing, copying or sending it', { skip: !sqlite }, (t) => {
  const p = project(t);
  const home = path.join(p.root, '..', 'home');
  assert.match(p.run('status').stdout, /claude-mem: none found/);
  assert.match(p.run('history lens').stdout, /There is no claude-mem history/);
  fs.mkdirSync(path.join(home, '.claude-mem'), { recursive: true });
  const file = path.join(home, '.claude-mem', 'claude-mem.db');
  const database = new sqlite.DatabaseSync(file);
  database.exec(`PRAGMA journal_mode = WAL;
    CREATE TABLE sdk_sessions (content_session_id TEXT, project TEXT, cwd TEXT);
    CREATE TABLE observations (project TEXT, text TEXT, type TEXT, title TEXT, subtitle TEXT, facts TEXT, narrative TEXT, files_read TEXT, files_modified TEXT, created_at_epoch INTEGER, merged_into_project TEXT);
    CREATE TABLE session_summaries (project TEXT, request TEXT, investigated TEXT, learned TEXT, completed TEXT, next_steps TEXT, files_edited TEXT, notes TEXT, created_at_epoch INTEGER);
    CREATE TABLE user_prompts (content_session_id TEXT, prompt_text TEXT, created_at_epoch INTEGER);
    CREATE TABLE tool_uses (tool_input TEXT);
    INSERT INTO tool_uses VALUES ('raw output');`);
  database.prepare('INSERT INTO sdk_sessions VALUES (?, ?, ?), (?, ?, ?)').run('a', 'lamp', fs.realpathSync.native(p.root), 'b', 'kite', '/gone/kite');
  const observe = database.prepare('INSERT INTO observations VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  observe.run('lamp', '', 'bugfix', 'Lens was upside down', '', '["Turned it"]', `Key sk-ant-${'a1'.repeat(15)}`, '[]', '["lens.js"]', 1700000000000, null);
  observe.run('kite-copy', '', 'sensitive', 'Kite string length', '', null, 'It is long.', null, null, 1700000001000, 'kite');
  database.prepare('INSERT INTO session_summaries VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run('kite', 'Fly higher', null, 'Wind matters', 'Longer tail', null, null, null, 1700000002000);
  database.prepare('INSERT INTO user_prompts VALUES (?, ?, ?)').run('a', 'turn the lens <private>secret place</private>', 1700000003000);
  const before = [file, `${file}-wal`].map((name) => fs.readFileSync(name));

  assert.match(p.run('status').stdout, /claude-mem: 4 memories, 2 of them from this project/);
  const { stdout } = p.run('search lens');
  assert.match(stdout, /2023-11-14 lamp, bugfix: Lens was upside down\nKey \[Anthropic key\] - Turned it\nFiles: lens\.js/);
  assert.doesNotMatch(stdout, /secret place|raw output/);
  assert.match(p.run('search kite').stdout, /^No notes match\.\s*$/);
  assert.match(p.run('history kite string').stdout, /kite, sensitive: Kite string length/);
  assert.match(context(p.hook('start')), /bugfix: Lens was upside down/);

  const hub = path.join(p.root, '..', 'hub.git');
  gitIn(home, 'init', '-q', '--bare', '-b', 'main', hub);
  assert.match(p.run(['sync', 'on', hub]).stdout, /^Sent/);
  assert.equal(spawnSync('git', ['grep', '-il', 'lens', 'main'], { cwd: hub, encoding: 'utf8' }).stdout, '');
  assert.equal(spawnSync('git', ['grep', '--untracked', '-il', 'lens'], { cwd: p.root, encoding: 'utf8' }).stdout, '');

  assert.equal(spawnSync('git', ['grep', '--no-index', '-il', 'lens', '.'], { cwd: path.join(home, '.session-memory'), encoding: 'utf8' }).stdout, '');
  assert.deepEqual([file, `${file}-wal`].map((name) => fs.readFileSync(name)), before);

  observe.run('lamp', '', 'feature', 'Lamp can blink', '', null, 'Twice a second.', null, null, 1700000009000, null);
  assert.match(p.run('search blink').stdout, /feature: Lamp can blink/);
  database.close();

  assert.match(p.run('claude-mem off').stdout, /off/);
  assert.match(p.run('search lens').stdout, /^No notes match\.\s*$/);
  p.run('claude-mem on');
  fs.writeFileSync(file, 'broken');
  assert.match(p.run('search lens', {}, { SESSION_MEMORY_DEBUG: '' }).stdout, /^No notes match\.\s*$/);
  assert.match(p.run('status').stdout, /claude-mem: could not be read/);
  fs.rmSync(path.dirname(file), { recursive: true });
  assert.match(p.run('search lens').stdout, /^No notes match\.\s*$/);
});

test('redact hides many key formats, and passwords in English and Spanish', () => {
  const hex = '0123456789abcdef'.repeat(3);
  const long = 'aB3dE5gH7j'.repeat(5);
  const secrets = {
    [`ghu_${long.slice(0, 36)}`]: 'use # now',
    [`ASIA${'A1B2'.repeat(4)}`]: 'id #',
    [`hf_${long.slice(0, 34)}`]: 'login #',
    [`gsk_${long}`]: 'groq #',
    [`sk_${hex}`]: 'voice #',
    [`123456789:${long.slice(0, 35)}`]: 'https://api.telegram.org/bot#/getMe',
    'Sol.Luna7': 'the password is #',
    'Sol&Luna7x': 'the password for admin@site is #.',
    'Sol,Luna#7': 'password = "#"',
    'Estrella99': 'contraseña: #',
    Estrella98: 'la contraseña del servidor es #, guárdala',
    Estrella97: 'mi clave es #',
    Estrella96: 'CONTRASENA=#',
    Estrella95: 'clave: #',
    abcd1234efgh: 'api_key=#',
    abcd1234efgi: 'token=#',
    abcd1234efgj: '{ apiKey: "#" }',
    abcd1234efgk: 'x-api-key: #',
    abcd1234efgl: 'deploy --token # --force',
    'pw@d9x': 'postgres://user:#@host/db',
    letters: 'mysql://root:#@host',
    'Luna-7': 'curl -s -u me:# https://example.com',
    abcd1234efgm: 'curl -H "Authorization: Basic #"',
    '4815162342': 'password: #',
    '48151623': 'mi clave es #',
    '77-888': 'the password is #',
    Estrella94: 'clave_api = #',
    Estrella93: 'DB_PASS=#',
    Estrella92: 'smtp pass: #',
    Estrella91: 'nueva clave: #',
    Estrella90: 'user_clave: #',
  };
  for (const [secret, sentence] of Object.entries(secrets)) {
    const hidden = redact(sentence.replace('#', secret));
    assert.ok(!hidden.includes(secret) && /\[[^\]]+\]/.test(hidden), hidden);
  }
});

test('redact and the check leave ordinary text alone', () => {
  for (const text of [
    'password: incorrect', 'the password is required', 'la contraseña es incorrecta', 'clave: importante', 'the token is expired',
    'const token = getToken(user1)', 'token = response.data', 'password = process.env.DB_PASSWORD', 'max_tokens: 4096', 'the key is to test early',
    'https://example.com:8080/a@b', 'see https://example.com/a', 'La clave del error es el orden', 'at 12:30 the pass is made', 'npm run test:unit',
    'punto_clave is 10-200', 'el punto clave es A1-20000', 'puntos clave: 1.25/1.50', 'puntoClave = 1234.50', 'la clave es 1.234,50',
    'zona clave: 10-20', 'smoke pass: 12-checks-ok2', 'multipass: ticket12-b', 'second pass: 12/14-ok1', 'pass: 120/120', 'compass: north45x',
  ]) {
    assert.equal(redact(text), text);
    assert.deepEqual(findSecrets(text), [], text);
  }
  assert.deepEqual(findSecrets('postgres://user:password@localhost/db'), []);
  assert.equal(findSecrets('contraseña: Estrella99').length, 1);
});

test('a key is hidden before a long line is cut', (t) => {
  const p = project(t);
  p.hook('done', { tool_name: 'Edit', tool_input: { file_path: 'a.js', old_string: 'x', new_string: `${'y'.repeat(85)} postgres://user:Estrella99Estrella99@host` } });
  assert.doesNotMatch(p.run('activity').stdout, /Estrella/);
});

test('keys that an older version saved are taken out at the next start', (t) => {
  const p = project(t);
  p.hook('prompt', { prompt: 'hello' });
  const all = path.join(p.root, '..', 'home', '.session-memory', 'activity');
  const folder = path.join(all, fs.readdirSync(all)[0]);
  const file = path.join(folder, fs.readdirSync(folder).find((name) => /^\d{4}/.test(name)));
  fs.appendFileSync(file, `${JSON.stringify({ t: new Date().toISOString(), s: 'a', k: 'ask', x: 'contraseña: Estrella99' })}\n`);
  assert.doesNotMatch(p.run('activity').stdout, /Estrella/);
  p.hook('start');
  const text = fs.readFileSync(file, 'utf8');
  assert.doesNotMatch(text, /Estrella/);
  assert.match(text, /"hello"[\s\S]*contraseña: \[password\]/);
});

test('changes shows a diff since a save, with and without git', (t) => {
  for (const git of [true, false]) {
    const p = project(t, { git });
    p.write('a.js', 'one\n');
    p.run('log first');
    p.run(['log', 'x']);
    p.write('a.js', 'two\n');
    p.write('b.js', 'new\n');
    const { stdout } = p.run('changes');
    assert.match(stdout, /a\.js, b\.js/);
    assert.match(stdout, /-one\n\+two/);
    assert.match(stdout, /\+new/);
    p.run('log second');
    assert.match(p.run('changes').stdout, /-one\n\+two/, 'after a save it shows what that save changed');
    assert.match(p.run('changes 99').stdout, /no restore point/);
  }
});

test('a work copy is separate, merges whole or not at all, and is not deleted while it holds work', (t) => {
  const p = project(t);
  p.git('config', 'core.autocrlf', 'false');
  assert.match(p.run('copy start pond').stdout, /at least one commit/);
  p.write('a.js', 'one\n');
  p.git('add', '-A');
  p.git('commit', '-qm', 'start');
  p.write('open.js', 'x');
  assert.match(p.run('copy start pond').stdout, /not committed[^]*open\.js/);
  assert.match(p.run('copy start ../out').stdout, /Use a name/);
  const copy = (name) => path.join('.claude', 'worktrees', 'pond', name);
  p.write(copy('a.js'), 'two\n');
  assert.equal(p.read('a.js'), 'one\n');
  assert.match(p.run('copy merge pond').stdout, /not committed yet/);
  assert.match(p.run('copy remove pond').stdout, /exist nowhere else/);
  p.git('-C', path.dirname(copy('a')), 'commit', '-qam', 'pond');
  assert.match(p.run('copy remove pond').stdout, /1 commits that are not merged/);
  assert.match(p.run('copy list').stdout, /pond: 1 commits to merge, 0 files/);

  p.write('a.js', 'three\n');
  p.git('commit', '-qam', 'other');
  assert.match(p.run('copy merge pond').stdout, /Nothing was merged/);
  assert.equal(p.read('a.js'), 'three\n');
  p.git('revert', '--no-edit', 'HEAD');
  p.git('-C', path.dirname(copy('a')), 'merge', '-q', '--no-edit', '-X', 'ours', p.head());
  assert.match(p.run('copy merge pond').stdout, /is merged into/);
  assert.equal(p.read('a.js'), 'two\n');
  p.run('log merged');
  assert.doesNotMatch(p.read('save-log.md'), /worktrees/);
  assert.match(p.run('copy remove pond').stdout, /are removed/);
  assert.equal(p.run('copy list').stdout, 'There are no work copies.\n');
});

test('a rewrite replaces the code only after the sealed checks pass on it, and can be undone', (t) => {
  for (const git of [true, false]) {
    const p = project(t, { git });
    const inside = (...parts) => path.join('.claude', 'worktrees', 'rewrite', ...parts);
    const code = (body) => `export function add(a, b) {\n  ${body}\n}\n`;
    p.write('add.mjs', `// Adds\n${code('const sum = a + b;\n  return sum;')}`);
    p.write('extra.mjs', 'export const unused = 1;\n');
    p.write('logo.txt', 'logo');
    p.write('add.test.mjs', `import { add } from './add.mjs';\nif (add(1, 1) !== 2) process.exit(1);\n`);
    assert.match(p.run('rewrite seal').stdout, /Begin with/);
    assert.match(p.run('rewrite start').stdout, /2 source files/);
    assert.equal(p.read(inside('new', 'logo.txt')), 'logo');
    p.write(inside('checks', 'add.mjs'),
      `import { pathToFileURL } from 'node:url';\nconst { add } = await import(pathToFileURL(process.cwd() + '/add.mjs'));\nconsole.log(add(2, 3), add('a', 1), process.cwd());\n`);
    const checks = (list) => p.write(inside('checks', 'checks.json'), JSON.stringify(list));
    checks([{ name: 'time', run: 'node -p "process.hrtime.bigint()"' }, { name: 'broken', run: 'node -e "process.exit(3)"' }]);
    assert.match(p.run('rewrite seal').stdout, /Nothing was sealed[^]*time: prints something else[^]*broken: fails on the original/);
    checks([{ name: 'adds', run: 'node {checks}/add.mjs' }, { name: 'own tests', run: 'node add.test.mjs', compare: 'exit' }]);
    assert.match(p.run('rewrite seal').stdout, /2 checks pass on the original and are sealed/);
    assert.equal(fs.existsSync(path.join(p.root, inside('checks'))), false);

    p.write(inside('new', 'add.mjs'), code('return Number(a) + b;'));
    const failed = p.run('rewrite check');
    assert.equal(failed.status, 1);
    assert.match(failed.stdout, /1 of 2 sealed checks[^]*FAILS adds: line 1: the original prints "5 a1/);
    assert.match(p.run('rewrite accept').stdout, /has not passed/);
    p.write(inside('new', 'add.mjs'), code('return a + b;'));
    assert.match(p.run('rewrite check').stdout, /2 of 2[^]*smaller/);
    assert.match(p.run('rewrite status').stdout, /can be accepted/);

    const old = p.read('add.mjs');
    p.write('add.mjs', `${old}// changed meanwhile\n`);
    assert.match(p.run('rewrite accept').stdout, /project changed/);
    p.write('add.mjs', old);
    p.write(inside('new', 'add.mjs'), code('return b + a;'));
    assert.match(p.run('rewrite accept').stdout, /has not passed/);
    p.write(inside('new', 'add.mjs'), code('return a + b;'));

    const accepted = p.run('rewrite accept').stdout;
    assert.match(accepted, /1 old source files are gone/);
    assert.equal(p.read('add.mjs'), code('return a + b;'));
    assert.deepEqual(['extra.mjs', 'logo.txt', 'add.test.mjs', 'progress.md'].map((name) => exists(p, name)), [false, true, true, true]);
    assert.match(p.run('rewrite status').stdout, /no rewrite/);
    p.run(['undo', accepted.match(/undo save (\d+)/)[1]]);
    assert.equal(p.read('add.mjs'), old);
    assert.equal(exists(p, 'extra.mjs'), true);
  }
});

test('changing the sealed checks is noticed', (t) => {
  const p = project(t);
  p.write('a.mjs', 'console.log(1);\n');
  p.run('rewrite start');
  p.write('.claude/worktrees/rewrite/checks/checks.json', JSON.stringify([{ name: 'one', run: 'node a.mjs' }]));
  p.run('rewrite seal');
  const rewrites = path.join(p.root, '..', 'home', '.session-memory', 'rewrites');
  const seal = path.join(rewrites, fs.readdirSync(rewrites).find((name) => !name.endsWith('.txt')), 'seal.json');
  fs.writeFileSync(seal, fs.readFileSync(seal, 'utf8').replace('"output":"1"', '"output":"2"'));
  assert.match(p.run('rewrite check').stdout, /sealed checks were changed/);
  assert.match(p.run('rewrite drop').stdout, /deleted/);
  assert.equal(p.read('a.mjs'), 'console.log(1);\n');
});

test('a fact is used once two sessions prove it with a quote, and dropped when proven wrong', (t) => {
  const p = project(t);
  const say = (session, command, answer) => {
    const claude = fakeClaude(p, JSON.stringify({ result: JSON.stringify({ notes: [], ...answer }), usage: {} }));
    for (let i = 0; i < 4; i += 1) p.hook('done', { session_id: session, tool_name: 'Bash', tool_input: { command: `${command} ${i}` } });
    p.run(['background', p.root], {}, claude.env);
    return claude.asked().text;
  };
  const fact = 'The tests need the greenhouse service';
  const shown = () => context(p.hook('start', { session_id: 'later' })).includes(fact);
  assert.match(say('one', 'greenhouse up', { facts: [{ fact, quote: 'greenhouse up 1' }, { fact: 'Made up', quote: 'never in the log' }] }), /"facts"/);
  assert.equal(p.run('facts').stdout, `- ${fact} (seen once, not used yet)\n`);
  say('one', 'greenhouse up', { known: [{ id: 1, holds: true, quote: 'greenhouse up 2' }] });
  assert.equal(shown(), false, 'the same session does not count twice');
  assert.match(say('two', 'greenhouse up', { known: [{ id: 1, holds: true, quote: 'greenhouse up 2' }] }), /1\. The tests need/);
  assert.equal(shown(), true);
  say('three', 'npm test', { known: [{ id: 1, holds: false, quote: 'not in the log either' }] });
  assert.equal(shown(), true);
  say('four', 'npm test', { known: [{ id: 1, holds: false, quote: 'ran: npm test 3' }] });
  assert.equal(p.run('facts').stdout, 'No facts have been learned about this project yet.\n');
  p.run('facts off');
  assert.doesNotMatch(say('five', 'npm test', {}), /"facts"/);
});

test('a second AI is asked when many actions fail, and its advice reaches Claude once', async (t) => {
  const p = project(t);
  const claude = fakeClaude(p, JSON.stringify({ result: '{"stuck": true, "advice": "The same file is edited again and again. Read the failing test first."}', usage: { input_tokens: 700, output_tokens: 40 }, modelUsage: { 'claude-haiku-5-5': {} } }));
  const fail = (i, session = 's1') => p.hook('failure', { session_id: session, tool_name: 'Bash', tool_input: { command: `npm test ${i}` }, error: `Exit code 1\nwrong colour ${'x'.repeat(i)}` }, claude.env);
  const look = (session = 's1') => p.hook('approve', { session_id: session, tool_name: 'Bash', tool_input: { command: 'ls' } });
  p.run('judge off');
  for (let i = 0; i < 6; i += 1) fail(i, 'off');
  p.run('judge on');
  p.hook('prompt', { prompt: 'paint the shed' });
  for (let i = 0; i < 5; i += 1) fail(i);
  const records = path.join(p.root, '..', 'home', '.session-memory', 'activity');
  const judged = () => fs.readdirSync(path.join(records, fs.readdirSync(records)[0])).filter((name) => name.startsWith('judge-'));
  assert.deepEqual(judged(), []);
  fail(5);
  assert.equal(judged().length, 1);
  let advice = null;
  for (let i = 0; i < 100 && !advice; i += 1) {
    await new Promise((resolve) => { setTimeout(resolve, 100); });
    advice = look();
  }
  assert.match(context(advice), /second AI[^]*Read the failing test first/);
  assert.equal(look(), null);
  assert.match(claude.asked().text, /failed: npm test 5/);
  assert.match(p.run('cost').stdout, /second look: under \$0\.01, 740 tokens/);
});

test('helper agents can be switched off', (t) => {
  const p = project(t);
  const start = () => p.hook('approve', { tool_name: 'Agent', tool_input: { subagent_type: 'session-optimizer:reviewer', prompt: 'x' } });
  assert.equal(start(), null);
  p.run('helpers off');
  assert.equal(p.hook('approve', { tool_name: 'Agent', tool_input: { subagent_type: 'session-optimizer:reviewer:reviewer' } }).hookSpecificOutput.permissionDecision, 'deny');
  assert.equal(start().hookSpecificOutput.permissionDecision, 'deny');
  assert.equal(p.hook('approve', { tool_name: 'Agent', tool_input: { subagent_type: 'Explore' } }), null);
  assert.match(context(p.hook('start', {})), /helper agents off/);
});

test('each agent has a folder, is listed for Claude Code, and has the name that the skills use', () => {
  const plugin = path.join(path.dirname(SCRIPT), '..');
  const text = (...parts) => fs.readFileSync(path.join(plugin, ...parts), 'utf8');
  const agents = fs.readdirSync(path.join(plugin, 'agents')).sort();
  const listed = JSON.parse(text('.claude-plugin', 'plugin.json')).agents;
  assert.deepEqual(listed.toSorted(), agents.map((name) => `./agents/${name}/agent.md`));
  const skills = fs.readdirSync(path.join(plugin, 'skills'));
  for (const name of agents) {
    const about = text('agents', name, 'agent.md');
    assert.match(about, new RegExp(`^---\\r?\\nname: ${name}\\r?\\n`));
    const [, skill] = /^skills: session-optimizer:(\S+)/m.exec(about) ?? [];
    if (skill) assert.ok(skills.includes(skill), `${name} uses the skill ${skill}`);
  }
  for (const skill of skills) {
    for (const [, name] of text('skills', skill, 'SKILL.md').matchAll(/start(?: the agent)?\s+`session-optimizer:([a-z-]+)`/gi)) {
      assert.ok(agents.includes(name), `${skill} starts ${name}`);
      assert.match(text('skills', skill, 'SKILL.md'), /^description: .*Use only when the user asks/m, `${skill} starts agents only when asked`);
    }
  }
});

test('the privacy search names the files that somebody has to read', (t) => {
  const p = project(t);
  fs.mkdirSync(path.join(p.root, 'notes'));
  p.write('notes/customers.txt', 'Ana, 555 0100, owes 300\n');
  p.write('about.md', 'About us\n');
  p.write('package.json', '{}\n');
  p.write('app.js', 'let customer;\n');
  const { stdout } = p.run('privacy');
  assert.match(stdout, /Read these first:\n- notes\/customers\.txt\n\n/);
  const others = stdout.split('other texts and data:')[1];
  assert.match(others, /- about\.md\n/);
  assert.doesNotMatch(others, /package\.json|app\.js|customers/);
});

test('a project that is skipped keeps no copy, but real saves stay', (t) => {
  const p = project(t, { setUp: false });
  const copies = () => fs.readdirSync(path.join(p.root, '..', 'home', '.session-memory', 'backups')).length;
  p.write('index.html', 'one');
  p.hook('open', { tool_name: 'Edit', tool_input: { file_path: path.join(p.root, 'index.html') } });
  assert.equal(copies(), 1);
  p.run('skip');
  assert.equal(copies(), 0);
  p.run('init');
  p.write('index.html', 'two');
  p.run('log "a change"');
  p.run('skip');
  assert.equal(copies(), 1);
});

test('the privacy search finds secrets in files and in the history, and never prints one', (t) => {
  const p = project(t);
  const token = `ghp_${'a1B2'.repeat(9)}`;
  const secrets = ['Tr0ub4dor', 'Sol8432x', 'Luna77mar', '4821', 'Mar55gris', 'MIIabc', token];
  const at = (user, host) => [user, host].join('@');
  const key = (end) => `-----${end} PRIVATE KEY-----`;
  p.write('old.txt', `line one\nla clave del correo es ${secrets[2]}\n`);
  p.write('.env.local', `GITHUB=${token}\n`);
  p.write('config.js', `const password = "${secrets[4]}";\n`);
  p.git('add', '-A');
  p.git('commit', '-qm', `use password=${secrets[1]}`);
  p.write('deploy.env', 'x\n');
  p.git('add', '-A');
  p.git('commit', '-qm', `Password:\n\n${secrets[4]}`);
  p.git('rm', '-q', 'old.txt', '.env.local', 'deploy.env');
  p.write('config.js', 'const password = process.env.PASSWORD;\n');
  p.write('db.txt', `one\ntwo\npostgres://${at(`admin:${secrets[0]}`, 'db.garden.es/x')}\n`);
  p.write('notes.md', `# Notes\npassword: ${secrets[1]}\nclave: "${secrets[3]}"\nthe client is Ana\n${key('BEGIN')}\n${secrets[5]}\n${key('END')}\nwrite to ${at('ana', 'garden.es')}\n`);
  p.git('add', '-A');
  p.git('commit', '-qm', 'second');

  const { stdout } = p.run('privacy');
  for (const secret of secrets) assert.ok(!stdout.includes(secret), secret);
  const [now, history] = stdout.split('Keys and passwords in the git history');
  assert.match(now, /- db\.txt:3: password in an address\n/);
  assert.match(now, /- notes\.md:2: password\n/);
  assert.match(now, /- notes\.md:5: private key\n/);
  assert.match(history, /- \.env\.local: GitHub token, only in the history, added in [0-9a-f]+ \d{4}-\d\d-\d\d\n/);
  assert.match(history, /- config\.js: password, only in the history/);
  assert.match(history, /- commit message: password, only in the history/);
  assert.match(history, /still in the history:\n- \.env\.local\n- deploy\.env\n\nOther deleted files, still in the history:\n- old\.txt\n/);
  assert.match(history, /- commit message: possible password or key, only in the history/);
  assert.match(history, /- db\.txt:3: an address at db\.garden\.es\n/);
  assert.match(history, /- notes\.md: line 3\n/);
  assert.match(history, /- old\.txt: possible password or key, only in the history/);
  assert.match(history, /does not keep a file named \.env out/);

  const read = p.run('privacy read notes.md').stdout;
  for (const secret of secrets) assert.ok(!read.includes(secret), secret);
  assert.match(read, /^1: # Notes\n2: \[hidden[^\n]*\n3: \[hidden[^\n]*\n4: the client is Ana\n5: \[hidden[^\n]*\n6: \[hidden[^\n]*\n7: \[hidden[^\n]*\n8: write to[^]*\nNot shown: line 2, 3, 5, 6, 7\./);
  p.write('.env', `A=${token}`);
  assert.match(p.run('privacy read .env').stdout, /looks like a private file/);
  fs.writeFileSync(path.join(p.root, '..', 'outside.md'), 'x');
  assert.match(p.run('privacy read ../outside.md').stdout, /only files of the project/);
});

test('a password that is written loosely in notes is listed and hidden', () => {
  const forms = (value) => [
    `Password\n${value}`, `Contraseña:\n\n${value}`, `## Password\n\n${value}`, `| user | password |\n|---|---|\n| ana | ${value} |`, `| password | ${value} |`,
    `<password>${value}</password>`, `API key → ${value}`, `la clave del wifi: ${value}`, `password - ${value}`, `**Password:** ${value}`, `- **Contraseña**: \`${value}\``,
    `pw: ${value}`, `credential: ${value}`, `PIN: ${value}`, `auth: ${value}`, `seed phrase: ${value} river moon`, `mysql -u root -p${value} shop`,
    `The password for the printer is\n${value}`, `Clave de la alarma del local\n${value}`, `Password (printer).\n${value}`, `Password for the bakery, new since June:\n> ${value}`,
    `password ${value}`, `user: leo / pass: ${value}`, `DB_PASS=${value}`, `my password is ${value}`, `la contraseña es ${value}.`, `usuario leo contraseña ${value}`,
    `curl -u root:${value} https://garden.test`, `| Wifi password |\n|---|\n| ${value} |`,
  ];
  for (const value of ['Qz7#plum9x', 'sol', '4821']) {
    for (const lines of [...forms(value), `clave secreta de Binance ${value}`].map((text) => text.split('\n'))) {
      const at = lines.findLastIndex((line) => line.includes(value));
      assert.ok(linesToHide(lines).has(at), `not hidden: ${lines}`);
      if (!(lines[0].includes('Binance') && value !== 'Qz7#plum9x')) assert.ok(linesWithValue(lines).has(at), `not listed: ${lines}`);
    }
  }
  assert.ok(linesToHide(['Seed phrase:', 'apple river', 'moon stone']).has(2));
  for (const line of ['tokens: 3 per request', 'punto clave: soporte 4500', 'The token report shows 3 sessions', 'Claude is the author: yes']) {
    assert.equal(linesToHide([line]).size, 0, line);
  }
  assert.equal(linesWithValue(['The password is required before you can sign in.']).size, 0);
  for (const line of ['The password is required.', 'Password reset', 'DB_PASS=$SECRET', 'All tests pass: yes']) assert.equal(linesWithValue([line]).size, 0, line);
  const hides = (text) => [...linesToHide(text.split('\n'))].sort((a, b) => a - b);
  assert.deepEqual(hides('Anyone can change the password on the page.\nLeo owes 40 dollars.\nLessons start in May.\n- The shop is open now.'), [0]);
  assert.deepEqual(hides('| Password reset | done |\n| Export | works |\n| Leo | paid 40 |'), [0]);
  assert.deepEqual(hides('Passwords:\n- wifi sol\n- mail luna\n- Leo owes 40 dollars today.'), [0, 1, 2]);
  assert.deepEqual(hides('## Contraseñas\n\nmail sol\n\nforum luna\n\nLeo owes 40 dollars.\nmail sol'), [0, 2, 4]);
  assert.deepEqual(hides('## Passwords\n\nmail sol\n\n## People\n\nLeo Sanz'), [0, 2]);
  const start = Date.now();
  linesWithValue(['password: a '.repeat(50000), ...Array(20000).fill('Password')]);
  assert.ok(Date.now() - start < 5000);
});

test('the privacy search works without git', (t) => {
  const p = project(t, { git: false });
  p.write('notes.md', 'password: Sol8432x\n');
  assert.match(p.run('privacy').stdout, /- notes\.md:1: password\n[^]*Git history: there is none/);
});

test('commands that run or replace code still ask for permission', (t) => {
  const p = project(t);
  const decision = (words) => p.hook('approve', { tool_name: 'Bash', tool_input: { command: `node "${SCRIPT}" ${words}` } })?.hookSpecificOutput.permissionDecision;
  for (const words of ['changes', 'changes 3', 'cost 30', 'slop a.md "b c.html" \'d e.md\'', 'privacy', 'privacy read progress.md', 'privacy read "b c.md"', 'copy list', 'copy start pond', 'rewrite start', 'rewrite status', 'facts']) assert.equal(decision(words), 'allow', words);
  for (const words of ['slop a.md && ls', 'slop $(ls)', 'privacy | cat', 'privacy read a.md && ls', 'privacy read a.md b.md', 'copy merge pond', 'copy remove pond', 'copy start ../x', 'rewrite seal', 'rewrite check', 'rewrite accept', 'rewrite drop']) assert.equal(decision(words), undefined, words);
});

test('the cost report counts each answer once, with the price of its model', (t) => {
  const p = project(t);
  const folder = path.join(p.root, '..', 'home', '.claude', 'projects', 'x');
  fs.mkdirSync(path.join(folder, 's1', 'subagents'), { recursive: true });
  const line = (id, model, usage, more) => `${JSON.stringify({ type: 'assistant', timestamp: new Date().toISOString(), sessionId: 'session-one', cwd: '/work/garden', message: { id, model, usage }, ...more })}\n`;
  const usage = { input_tokens: 1e6, output_tokens: 1e5, cache_read_input_tokens: 1e6, cache_creation_input_tokens: 2e6, cache_creation: { ephemeral_1h_input_tokens: 1e6 } };
  fs.writeFileSync(path.join(folder, 'a.jsonl'), line('m1', 'claude-opus-5-6', { ...usage, output_tokens: 1 }) + line('m1', 'claude-opus-5-6', usage) +
    line('m2', 'mystery-1', { input_tokens: 500 }) + line('old', 'claude-opus-5-6', usage, { timestamp: '2020-01-01T00:00:00Z' }) + '{"usage": broken');
  fs.writeFileSync(path.join(folder, 'b.jsonl'), line('m1', 'claude-opus-5-6', usage));
  fs.writeFileSync(path.join(folder, 's1', 'subagents', 'agent-1.jsonl'), line('m3', 'claude-haiku-4-5-20251001', { input_tokens: 1e6 }, { cwd: '/work/garden/.claude/worktrees/pond' }));
  const { stdout } = p.run('cost');
  assert.match(stdout, /5\.1M tokens in 1 sessions, worth \$20\.20/);
  assert.match(stdout, /By project:\n- garden: \$20\.20/);
  assert.match(stdout, /- claude-opus-5-6: \$19\.20[^]*- claude-haiku-4-5-20251001: \$1\.00/);
  assert.match(stdout, /Helper agents, included above:\n- garden: \$1\.00/);
  assert.match(stdout, /No price is known for mystery-1/);
});

test('stock phrases are found in English and Spanish, but not in code or inside other words', (t) => {
  const p = project(t);
  p.write('page.html', '<h1>Lleva tu jardín al siguiente nivel</h1>\n<p>Riego por goteo por 40 euros.</p>\n');
  p.write('post.md', `Let’s delve into pots.\n\n\`\`\`\nin order to\n\`\`\`\nThe \`utilize\` flag.\nIt is important to note that clay breathes.\nEs importante destacar que el barro respira.\n${'Además, —\n'.repeat(3)}`);
  p.write('plain.md', 'The pots cost 12 euros. Clay breathes, however plastic does not. Un nivel de agua.\n');
  p.write('lamps.md', 'Las llevará al siguiente nivel.\nDescubre la magia.\nUna experiencia única.\nNo son solo lámparas, sino recuerdos.\nNot just a lamp, but a mood.\nIt elevates your evenings.\nSolo hay dos lámparas, y son azules.\nIt is not only for gardens.\n');
  assert.deepEqual(p.run('slop lamps.md').stdout.match(/^lamps\.md:\d/gm), [1, 2, 3, 4, 5, 6].map((line) => `lamps.md:${line}`));
  const { stdout } = p.run('slop page.html post.md');
  for (const expected of [/page\.html:1: "Lleva tu jardín al siguiente nivel"/, /post\.md:1: "delve into"/, /post\.md:7: "It is important to note that"/, /post\.md:8: "Es importante destacar que"/, /6 times "además", "—"/]) {
    assert.match(stdout, expected);
  }
  assert.doesNotMatch(stdout, /in order to|utilize|page\.html:2/);
  assert.match(p.run('slop plain.md').stdout, /No stock phrases/);
  assert.match(p.run('slop none.md').stdout, /no file none\.md/);
});
