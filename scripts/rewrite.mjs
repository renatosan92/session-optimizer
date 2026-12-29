import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { isOwnSource, isTest, tokensIn } from './learn.mjs';
import { weaken } from './mutations.mjs';
import { MEMORY_FILES } from './notes.mjs';
import { WORK_FOLDER, addLines, dataFolder, hash, keepOutOfGit, loadJson, loadLines, projectFiles, projectId, saveJson, walk } from './project.mjs';
import { PRIVATE, record } from './saves.mjs';

const CHECK_MINUTES = 10;
const STRENGTH_MINUTES = 5;
const MOST_BREAKS = 20;
const RULES = ['AGENTS.md', 'CLAUDE.md'];

export const place = (root, ...parts) => path.join(root, ...WORK_FOLDER.split('/'), 'rewrite', ...parts);
const sealed = (root, ...parts) => dataFolder('rewrites', projectId(root), ...parts);
const sealFile = (root) => sealed(root, 'seal.json');
const stampFile = (root) => dataFolder('rewrites', `${projectId(root)}.txt`);
const historyFile = (root) => dataFolder('rewrites', `${projectId(root)}.jsonl`);
const note = (root, step, details = {}) => addLines(historyFile(root), [{ t: new Date().toISOString(), step, ...details }]);

export const isSealed = (root) => fs.existsSync(sealFile(root));

const isNote = (name) => MEMORY_FILES.includes(name) || RULES.includes(name) || PRIVATE.test(name);
const originalFiles = (root) =>
  projectFiles(root).filter((name) => !isNote(name) && fs.lstatSync(path.join(root, name), { throwIfNoEntry: false })?.isFile());

const everything = (folder) => walk(folder, { skip: new Set(['.git', 'node_modules', '__pycache__']) });

function copyFiles(from, to, names) {
  for (const name of names) {
    fs.mkdirSync(path.dirname(path.join(to, name)), { recursive: true });
    fs.copyFileSync(path.join(from, name), path.join(to, name));
  }
}

const stamp = (folder, names) => hash(names.toSorted().map((name) => `${name}\0${hash(fs.readFileSync(path.join(folder, name)))}`).join('\n'));

const tokens = (folder, names) => names.filter(isOwnSource).reduce((sum, name) => sum + tokensIn(path.join(folder, name)), 0);

export function startRewrite(root) {
  if (fs.existsSync(place(root))) throw new Error(`A rewrite is already under way in ${place(root)}. "rewrite status" shows where it is, "rewrite drop" deletes it.`);
  const names = originalFiles(root);
  const sources = names.filter(isOwnSource);
  if (!sources.length) throw new Error('No source files were found in this project.');
  keepOutOfGit(root, `${WORK_FOLDER}/`);
  const carried = names.filter((name) => !isOwnSource(name) && !isTest(name));
  fs.mkdirSync(place(root, 'new'), { recursive: true });
  copyFiles(root, place(root, 'new'), carried);
  saveJson(place(root, 'checks', 'checks.json'), []);
  fs.rmSync(historyFile(root), { force: true });
  note(root, 'start', { files: sources.length, tokens: tokens(root, sources) });
  return [
    `The new code goes in ${place(root, 'new')}`,
    `The checks go in ${place(root, 'checks')}, listed in checks.json.`,
    `To rewrite: ${sources.length} source files, about ${tokens(root, sources)} tokens.`,
    `Copied as they are: ${carried.length} other files, such as settings, images and vendored code. The project's tests were left out.`,
  ].join('\n');
}

function runChecks(root, checks, checksFolder, fill, seen = () => {}) {
  const folder = place(root, 'run');
  fs.rmSync(folder, { recursive: true, force: true });
  fs.mkdirSync(folder, { recursive: true });
  fill(folder);
  const plain = (output) => {
    let text = output.replace(/\r\n/g, '\n');
    for (const [from, to] of [[checksFolder, '{checks}'], [folder, '{project}'], [fs.realpathSync(folder), '{project}']]) {
      for (const form of [JSON.stringify(from).slice(1, -1), from, from.replace(/\\/g, '/')]) text = text.replaceAll(form, to);
    }
    return text.trimEnd();
  };
  try {
    return checks.map(({ name, run, compare }, i) => {
      const command = run.replace(/"?\{checks\}([^\s"']*)"?/g, (_, rest) => `"${checksFolder.replace(/\\/g, '/')}${rest}"`);
      const done = spawnSync(command, {
        cwd: folder, shell: true, encoding: 'utf8', timeout: CHECK_MINUTES * 60 * 1000, windowsHide: true, maxBuffer: 64 * 1024 * 1024,
      });
      const result = { name, code: done.status, output: compare === 'exit' ? '' : plain(done.stdout ?? ''), errors: plain(done.stderr ?? '') };
      seen(result, i);
      return result;
    });
  } finally {
    fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

function loadChecks(root) {
  const checks = loadJson(place(root, 'checks', 'checks.json'));
  if (!Array.isArray(checks) || !checks.length) throw new Error(`There are no checks yet in ${place(root, 'checks', 'checks.json')}.`);
  for (const { name, run, compare = 'output' } of checks) {
    if (typeof name !== 'string' || typeof run !== 'string' || !['output', 'exit'].includes(compare)) {
      throw new Error('Each check needs a "name" and a "run" command. "compare" is "output" or "exit".');
    }
  }
  if (!checks.some(({ compare }) => compare !== 'exit')) throw new Error('At least one check must compare the output.');
  return checks;
}

const reason = (errors) => (errors.match(/^.*(?:error|exception|not found|cannot)\b.*$/im)?.[0] ?? errors.slice(-300)).trim().slice(0, 300);

const differs = (result, expected) => result.code !== expected.code || result.output !== expected.output;

export function tryChecks(root) {
  if (!fs.existsSync(place(root))) throw new Error('There is no rewrite. Begin with "rewrite start".');
  if (isSealed(root)) throw new Error('The checks are sealed already. Try them before you seal them.');
  const checks = loadChecks(root);
  const names = originalFiles(root);
  const run = (fill = () => {}) => runChecks(root, checks, place(root, 'checks'), (folder) => {
    copyFiles(root, folder, names);
    fill(folder);
  });
  const expected = run();
  const failing = expected.filter(({ code }) => code !== 0);
  if (failing.length) throw new Error(`These checks fail on the original, so fix them first:\n${failing.map(({ name, errors }) => `- ${name}: ${reason(errors)}`).join('\n')}`);
  const breaks = weaken(root, names.filter((name) => isOwnSource(name) && !isTest(name)), MOST_BREAKS);
  if (!breaks.length) throw new Error('Nothing was found in this code that could be broken in a small way, so the checks could not be tried.');
  const until = Date.now() + STRENGTH_MINUTES * 60 * 1000;
  const missed = [];
  let tried = 0;
  for (const { file, line, before, after, text } of breaks) {
    if (Date.now() > until) break;
    const results = run((folder) => fs.writeFileSync(path.join(folder, file), text));
    tried += 1;
    if (!results.some((result, i) => differs(result, expected[i]))) missed.push(`- ${file}:${line}  ${before}  =>  ${after}`);
  }
  note(root, 'strength', { tried, missed: missed.length });
  return [
    `${tried} small breaks were tried on copies of the original. The checks noticed ${tried - missed.length}.`,
    missed.length && `Not noticed:\n${missed.join('\n')}\nAdd a check for each that a user would notice. Some change nothing that can be seen.`,
    tried < breaks.length && `${breaks.length - tried} more were left out, because the checks are slow.`,
  ].filter(Boolean).join('\n');
}

const sealStamp = (root) => stamp(sealed(root), everything(sealed(root)).filter((name) => name !== 'result.json'));

export function sealRewrite(root) {
  if (!fs.existsSync(place(root))) throw new Error('There is no rewrite. Begin with "rewrite start".');
  if (isSealed(root)) throw new Error('The checks are sealed already. To change them, drop the rewrite and start again.');
  const checks = loadChecks(root);
  const names = originalFiles(root);
  const attempt = () => runChecks(root, checks, place(root, 'checks'), (folder) => copyFiles(root, folder, names));
  const first = attempt();
  const second = attempt();
  const problems = first.flatMap(({ name, code, output, errors }, i) => {
    if (code !== 0) return [`- ${name}: fails on the original, with exit code ${code}. ${reason(errors)}`];
    if (output !== second[i].output || code !== second[i].code) return [`- ${name}: prints something else each time. Leave out times and random values, or use "compare": "exit".`];
    if (checks[i].compare !== 'exit' && !output) return [`- ${name}: prints nothing, so there is nothing to compare.`];
    return [];
  });
  if (problems.length) throw new Error(`Nothing was sealed. Fix these checks first:\n${problems.join('\n')}`);

  const checkFiles = everything(place(root, 'checks')).filter((name) => name !== 'checks.json');
  fs.rmSync(sealed(root), { recursive: true, force: true });
  copyFiles(place(root, 'checks'), sealed(root, 'checks'), checkFiles);
  copyFiles(root, sealed(root, 'tests'), names.filter(isTest));
  saveJson(sealFile(root), { checks, expected: first, original: stamp(root, names), tokens: tokens(root, names) });
  fs.writeFileSync(stampFile(root), sealStamp(root));
  fs.rmSync(place(root, 'checks'), { recursive: true, force: true });
  note(root, 'seal', { checks: checks.map(({ name }) => name) });
  return `${checks.length === 1 ? '1 check passes' : `${checks.length} checks pass`} on the original and ${checks.length === 1 ? 'is' : 'are'} sealed. Seal: ${sealStamp(root).slice(0, 12)}. Out of the project folder now.`;
}

function loadSeal(root) {
  const seal = loadJson(sealFile(root));
  if (!seal || !fs.existsSync(place(root))) throw new Error('No checks are sealed yet.');
  if (fs.readFileSync(stampFile(root), 'utf8') !== sealStamp(root)) throw new Error('The sealed checks were changed, so they prove nothing any more. Drop the rewrite and start again.');
  if (stamp(root, originalFiles(root)) !== seal.original) throw new Error('The project changed since the checks were sealed, so the new code would undo that change. Undo it, or drop the rewrite and start again.');
  return seal;
}

function firstDifference(expected, got) {
  const [wanted, given] = [expected.split('\n'), got.split('\n')];
  const at = wanted.findIndex((line, i) => line !== given[i]);
  const line = at === -1 ? wanted.length : at;
  const quote = (text) => (text === undefined ? 'nothing' : JSON.stringify(text.slice(0, 200)));
  return `line ${line + 1}: the original prints ${quote(wanted[line])}, the new code ${quote(given[line])}`;
}

export function checkRewrite(root) {
  const { checks, expected, tokens: before } = loadSeal(root);
  const names = everything(place(root, 'new'));
  note(root, 'check');
  const results = runChecks(root, checks, sealed(root, 'checks'), (folder) => {
    copyFiles(place(root, 'new'), folder, names);
    copyFiles(sealed(root, 'tests'), folder, everything(sealed(root, 'tests')));
  }, (result, i) => note(root, 'result', { name: result.name, passed: !differs(result, expected[i]) }));
  const lines = results.map(({ name, code, output, errors }, i) => {
    if (code !== expected[i].code) return `- FAILS ${name}: exit code ${code}. ${reason(errors)}`;
    if (output !== expected[i].output) return `- FAILS ${name}: ${firstDifference(expected[i].output, output)}`;
    return `- passes ${name}`;
  });
  const failed = lines.filter((line) => line.startsWith('- FAILS')).length;
  const after = tokens(place(root, 'new'), names);
  note(root, 'checked', { passed: checks.length - failed, of: checks.length, tokens: after });
  saveJson(sealed(root, 'result.json'), { passed: failed === 0, code: stamp(place(root, 'new'), names) });
  if (failed) process.exitCode = 1;
  return [
    `${checks.length - failed} of ${checks.length} sealed checks pass on the new code.`,
    ...lines,
    `Size: about ${after} tokens, and ${before} before (${Math.round((1 - after / before) * 100)}% smaller).`,
  ].join('\n');
}

export function acceptRewrite(root) {
  loadSeal(root);
  const names = everything(place(root, 'new')).filter((name) => !isNote(name));
  const result = loadJson(sealed(root, 'result.json'));
  if (!result?.passed || result.code !== stamp(place(root, 'new'), everything(place(root, 'new')))) {
    throw new Error('Nothing was changed. The new code, as it is now, has not passed the sealed checks.');
  }
  record(root, 'before the rewrite');
  const gone = originalFiles(root).filter((name) => isOwnSource(name) && !names.includes(name));
  copyFiles(place(root, 'new'), root, names);
  for (const name of gone) fs.rmSync(path.join(root, name));
  const number = record(root, 'the rewrite took the place of the old code');
  dropRewrite(root);
  return `The new code is in place, and ${gone.length} old source files are gone.${number ? ` To go back, undo save ${number}.` : ''}`;
}

export function dropRewrite(root) {
  if (!fs.existsSync(place(root)) && !fs.existsSync(sealed(root))) return 'There is no rewrite.';
  for (const target of [place(root), sealed(root), stampFile(root), historyFile(root)]) fs.rmSync(target, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  return 'The rewrite and its checks are deleted. The project was not changed.';
}

export function rewriteStatus(root) {
  if (!fs.existsSync(place(root))) return 'There is no rewrite.';
  const seal = loadJson(sealFile(root));
  if (!seal) return `Started, and the checks are not sealed yet: ${place(root, 'checks')}`;
  const { passed, code } = loadJson(sealed(root, 'result.json')) ?? {};
  const isCurrent = code === stamp(place(root, 'new'), everything(place(root, 'new')));
  const state = passed && isCurrent ? 'All of them pass on the new code. It can be accepted.' : 'The new code, as it is now, has not passed them.';
  return `${seal.checks.length} checks are sealed. ${state}\nThe new code is in ${place(root, 'new')}`;
}

export function rewriteProgress(root) {
  if (!fs.existsSync(place(root, 'new'))) return null;
  return { history: loadLines(historyFile(root)), tokens: tokens(place(root, 'new'), everything(place(root, 'new'))) };
}
