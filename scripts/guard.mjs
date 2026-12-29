import fs from 'node:fs';
import path from 'node:path';
import { dataFolder } from './project.mjs';
import { isSealed, place } from './rewrite.mjs';

const AUTHOR = /^session-(?:optimizer|memory):(?:rewriter:)?rewriter$/;
const READS = ['Read', 'Grep', 'Glob'];
const WRITES = ['Edit', 'Write'];

function realPath(target) {
  let known = path.resolve(target);
  const missing = [];
  while (!fs.existsSync(known) && path.dirname(known) !== known) {
    missing.unshift(path.basename(known));
    known = path.dirname(known);
  }
  return path.join(fs.realpathSync.native(known), ...missing);
}

const plain = (target) => {
  const real = realPath(target).replace(/\\/g, '/');
  return process.platform === 'win32' ? real.toLowerCase() : real;
};
const isInside = (target, folder) => `${plain(target)}/`.startsWith(`${plain(folder)}/`);

export function refusal(event, root) {
  const { tool_name: tool, tool_input: input = {}, agent_type: agent } = event;
  const isAuthor = AUTHOR.test(agent ?? '');
  if (!isAuthor && !isSealed(root)) return null;
  const vault = dataFolder('rewrites');
  const target = path.resolve(event.cwd || root, input.file_path ?? input.path ?? '.');
  const isFileTool = [...READS, ...WRITES].includes(tool);

  if (isFileTool ? isInside(target, vault) || (tool !== 'Read' && isInside(vault, target)) : /rewrites/.test(input.command) && /session-memory/.test(input.command)) {
    return 'The checks of the rewrite are sealed. Nobody reads or changes them before it is accepted or dropped. Run "rewrite check" to see which pass.';
  }
  if (!isAuthor) return null;
  if (!isFileTool) return 'The author of a rewrite only reads and writes files.';
  if (WRITES.includes(tool)) return isInside(target, place(root, 'new')) ? null : `Write only in ${place(root, 'new')}.`;
  const pattern = tool === 'Glob' ? String(input.pattern ?? '') : '';
  const leaves = path.isAbsolute(pattern) || pattern.split(/[\\/]/).includes('..');
  return isInside(target, root) && !leaves ? null : 'Read only inside the project.';
}
