import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { read } from './notes.mjs';
import { PLUGIN, dataFolder, folderKey, loadJson, saveJson } from './project.mjs';
import { adopt, forgetStart, recordStart, renewNames } from './saves.mjs';

const TEMPLATES = path.join(PLUGIN, 'templates');
const RULES_START = '<!-- session-memory:start -->';

export const isSetUp = (root) => read(root, 'progress.md') !== '' && read(root, 'session.md') !== '';

export function findRoot(folder) {
  for (let current = folder; ; current = path.dirname(current)) {
    if (isSetUp(current)) return current;
    if (path.dirname(current) === current) return folder;
  }
}

const PROJECT_FILES = new Set([
  '.git', 'package.json', 'pyproject.toml', 'requirements.txt', 'cargo.toml', 'go.mod', 'pom.xml', 'build.gradle',
  'composer.json', 'gemfile', 'cmakelists.txt', 'makefile', 'index.html', 'readme.md', 'claude.md', 'agents.md',
]);
const PROJECT_EXTENSIONS = /\.(?:sln|csproj|mq4|mq5|pine)$/;
const PERSONAL_FOLDERS = new Set([
  'desktop', 'documents', 'downloads', 'onedrive', 'my drive', 'pictures', 'music', 'videos',
  'escritorio', 'documentos', 'descargas', 'imagenes', 'imágenes', 'musica', 'música',
]);

function isPersonalFolder(root) {
  const fromRoot = path.relative(root, os.homedir());
  const aboveHome = !fromRoot.startsWith('..') && !path.isAbsolute(fromRoot);
  return aboveHome || path.dirname(root) === root || PERSONAL_FOLDERS.has(path.basename(root).toLowerCase());
}

export const looksLikeProject = (root) =>
  fs.readdirSync(root).some((name) => PROJECT_FILES.has(name.toLowerCase()) || PROJECT_EXTENSIONS.test(name.toLowerCase()));

const skippedFile = () => dataFolder('skipped.json');
const skipped = () => loadJson(skippedFile()) ?? [];

const isSkipped = (root) => skipped().includes(folderKey(root));

export function skip(root) {
  if (!isSkipped(root)) saveJson(skippedFile(), [...skipped(), folderKey(root)]);
  if (!isSetUp(root)) forgetStart(root);
  return 'This project will not be set up automatically. To use session memory here later, run init.';
}

export const maySetUp = (root) =>
  process.env.SESSION_MEMORY_AUTO_SETUP !== 'off' && !isPersonalFolder(root) && !isSkipped(root);

export function init(root) {
  recordStart(root);
  if (isSkipped(root)) saveJson(skippedFile(), skipped().filter((other) => other !== folderKey(root)));
  const report = [];
  const touched = [];
  const template = (name) => fs.readFileSync(path.join(TEMPLATES, name), 'utf8');
  const exists = (name) => fs.existsSync(path.join(root, name));
  const isEmpty = (name) => exists(name) && fs.readFileSync(path.join(root, name), 'utf8').trim() === '';
  const write = (name, text) => {
    const empty = isEmpty(name);
    fs.writeFileSync(path.join(root, name), text, { flag: empty ? 'w' : 'wx' });
    touched.push(name);
    report.push(`${empty ? 'filled in' : 'created '} ${name}`);
  };
  const append = (name, text) => {
    const old = fs.readFileSync(path.join(root, name), 'utf8');
    fs.appendFileSync(path.join(root, name), `${old === '' || old.endsWith('\n') ? '' : '\n'}\n${text}`);
    touched.push(name);
    report.push(`added to ${name}`);
  };

  for (const name of ['progress.md', 'session.md', 'bugs-and-fixes.md']) {
    if (exists(name) && !isEmpty(name)) report.push(`kept     ${name}`);
    else write(name, template(name));
  }
  if (!exists('README.md')) write('README.md', `# ${path.basename(root)}\n\nWhat this project is and how to run it.\n`);

  const rules = template('AGENTS.md');
  if (!exists('AGENTS.md')) write('AGENTS.md', rules);
  else if (read(root, 'AGENTS.md').includes(RULES_START)) report.push('kept     AGENTS.md');
  else append('AGENTS.md', rules);

  if (!exists('CLAUDE.md')) write('CLAUDE.md', '@AGENTS.md\n');
  else if (/^@(\.\/)?AGENTS\.md\s*$/m.test(read(root, 'CLAUDE.md')) || read(root, 'CLAUDE.md').includes(RULES_START)) {
    report.push('kept     CLAUDE.md');
  } else append('CLAUDE.md', '@AGENTS.md\n');
  for (const name of renewNames(root)) {
    touched.push(name);
    report.push(`renamed the plugin in ${name}`);
  }
  adopt(root, touched);
  return report;
}
