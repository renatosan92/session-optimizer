import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { dataFolder, folderKey, hash } from './project.mjs';
import { redact } from './secrets.mjs';

const TIMEOUT = 60 * 1000;

export const IDENTITY = ['-c', 'user.name=session-optimizer', '-c', 'user.email=session-optimizer@localhost', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=.none', '-c', 'core.autocrlf=false'];

export function runGit(cwd, args, { mayFail, env, ...options } = {}) {
  const run = spawnSync('git', args, {
    cwd, encoding: 'utf8', timeout: TIMEOUT, maxBuffer: 64 * 1024 * 1024, windowsHide: true, ...options,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', ...env },
  });
  if (run.status !== 0 && !mayFail) {
    throw new Error(redact(String(run.stderr || run.error?.message)).replace(/\/\/[^@/\s]+@/g, '//').trim().slice(0, 400));
  }
  return run;
}

export function projectName(root) {
  const origin = spawnSync('git', ['config', '--get', 'remote.origin.url'], { cwd: root, encoding: 'utf8', windowsHide: true });
  const address = (origin.status === 0 ? origin.stdout : '').trim().toLowerCase()
    .replace(/^[a-z+]+:\/\//, '').replace(/^[^@/]+@/, '').replace(':', '/').replace(/\.git$/, '');
  const folder = path.basename(folderKey(root)).toLowerCase();
  const readable = folder.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'project';
  return address ? `${path.basename(address).replace(/[^a-z0-9]+/g, '-')}-${hash(address).slice(0, 8)}` : readable;
}

export function repository(name) {
  const clone = dataFolder(name);

  const git = (args, options) => runGit(clone, args, options);

  function isPublic(address) {
    const web = address.replace(/^(?:ssh:\/\/)?git@([^:/]+)[:/]/, 'https://$1/').replace(/\/\/[^@/]+@/, '//');
    if (!/^https?:\/\//.test(web)) return false;
    return git(['-c', 'credential.helper=', '-c', 'core.askPass=', 'ls-remote', web], {
      cwd: os.homedir(), mayFail: true, env: { GIT_ASKPASS: '', SSH_ASKPASS: '' },
    }).status === 0;
  }

  const forget = () => fs.rmSync(clone, { recursive: true, force: true });

  function open(address) {
    if (/\/\/[^@/]+:[^@/]+@/.test(address)) throw new Error('This address holds a password. Use one without it: git signs in by itself.');
    if (address.startsWith('-')) throw new Error('This is not a repository address.');
    if (isPublic(address)) throw new Error('Anyone can read this repository, so nothing was sent. Make it private and try again.');
    forget();
    fs.mkdirSync(clone, { recursive: true, mode: 0o700 });
    try {
      git(['init', '-q', '-b', 'main']);
      git(['config', 'core.symlinks', 'false']);
      git(['remote', 'add', 'origin', address]);
      git(['ls-remote', 'origin'], { timeout: 3 * TIMEOUT, env: { GCM_INTERACTIVE: 'auto' } });
    } catch (error) {
      forget();
      throw new Error(`The repository could not be reached: ${error.message}`);
    }
  }

  function pull() {
    git(['fetch', '-q', 'origin']);
    if (git(['rev-parse', '-q', '--verify', 'origin/main'], { mayFail: true }).status !== 0) return;
    if (git(['rev-parse', '-q', '--verify', 'HEAD'], { mayFail: true }).status !== 0) git(['reset', '-q', '--hard', 'origin/main']);
    else if (git([...IDENTITY, 'rebase', '-q', 'origin/main'], { mayFail: true }).status !== 0) {
      git(['rebase', '--abort'], { mayFail: true });
      git(['reset', '-q', '--hard', 'origin/main']);
    }
  }

  function push() {
    git(['add', '-A']);
    if (git(['diff', '--cached', '--quiet'], { mayFail: true }).status !== 0) git([...IDENTITY, 'commit', '-q', '-m', 'Update memory']);
    for (let attempt = 1; git(['push', '-q', 'origin', 'HEAD:main'], { mayFail: attempt < 3 }).status !== 0; attempt += 1) pull();
  }

  return { clone, open, forget, pull, push };
}
