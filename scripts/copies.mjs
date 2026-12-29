import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { WORK_FOLDER, keepOutOfGit } from './project.mjs';

function git(cwd, ...args) {
  const run = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  return { ok: run.status === 0, text: `${run.stdout ?? ''}${run.stderr ?? ''}`.trim() };
}

function mustGit(cwd, ...args) {
  const { ok, text } = git(cwd, ...args);
  if (!ok) throw new Error(text || `git ${args[0]} failed.`);
  return text;
}

const folderOf = (root, name) => path.join(root, ...WORK_FOLDER.split('/'), name);

function find(root, name) {
  const folder = folderOf(root, name);
  if (!fs.existsSync(path.join(folder, '.git'))) throw new Error(`There is no work copy "${name}".`);
  return { folder, branch: mustGit(folder, 'branch', '--show-current') };
}

const unsaved = (folder) => mustGit(folder, 'status', '--porcelain', '--untracked-files=all');

export function startCopy(root, name) {
  if (!git(root, 'rev-parse', '--verify', 'HEAD').ok) {
    throw new Error('A work copy needs git, with at least one commit. This project has none yet.');
  }
  if (git(root, 'rev-parse', '--show-prefix').text) throw new Error('This project is a subfolder of a git repository. Make the work copy from the top folder.');
  const folder = folderOf(root, name);
  if (fs.existsSync(folder)) throw new Error(`There is already a work copy "${name}".`);
  const waiting = unsaved(root);
  keepOutOfGit(root, `${WORK_FOLDER}/`);
  mustGit(root, 'worktree', 'add', '-q', folder, '-b', name, 'HEAD');
  return [
    `The work copy is ready, on the branch "${name}": ${folder}`,
    'Installed packages and files that git ignores, such as .env, are not in it.',
    waiting && `These changes in the project are not committed, so the copy does not have them:\n${waiting}`,
  ].filter(Boolean).join('\n');
}

export function listCopies(root) {
  const parent = folderOf(root, '');
  const names = (fs.existsSync(parent) ? fs.readdirSync(parent) : []).filter((name) => fs.existsSync(path.join(parent, name, '.git')));
  if (!names.length) return 'There are no work copies.';
  return names.map((name) => {
    const { folder, branch } = find(root, name);
    const ahead = git(root, 'rev-list', '--count', `HEAD..${branch}`).text;
    const open = unsaved(folder).split('\n').filter(Boolean).length;
    return `- ${name}: ${ahead} commits to merge, ${open} files not committed. ${folder}`;
  }).join('\n');
}

export function mergeCopy(root, name) {
  const { folder, branch } = find(root, name);
  const open = unsaved(folder);
  if (open) throw new Error(`Nothing was merged. These changes in the copy are not committed yet:\n${open}`);
  if (git(root, 'rev-list', '--count', `HEAD..${branch}`).text === '0') throw new Error(`"${name}" has no commits to merge.`);
  if (git(root, 'rev-parse', '--verify', 'MERGE_HEAD').ok) throw new Error('Another merge is not finished in the project. Finish that first.');
  const merge = git(root, 'merge', '--no-edit', branch);
  if (!merge.ok) {
    git(root, 'merge', '--abort');
    throw new Error(`Nothing was merged, and the project is as it was. Git said:\n${merge.text}`);
  }
  return `"${name}" is merged into ${mustGit(root, 'branch', '--show-current') || 'the project'}. Run the checks there, then remove the copy.`;
}

export function removeCopy(root, name) {
  const { folder, branch } = find(root, name);
  const open = unsaved(folder);
  if (open) throw new Error(`Nothing was removed. These changes in the copy exist nowhere else:\n${open}`);
  const ahead = mustGit(root, 'rev-list', '--count', `HEAD..${branch}`);
  if (ahead !== '0') throw new Error(`Nothing was removed. The copy has ${ahead} commits that are not merged.`);
  mustGit(root, 'worktree', 'remove', folder);
  mustGit(root, 'branch', '-d', branch);
  return `The work copy "${name}" and its branch are removed.`;
}
