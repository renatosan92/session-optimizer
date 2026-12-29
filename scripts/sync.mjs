import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MEMORY_FILES, read } from './notes.mjs';
import { loadLines, recordFolder, saveSettings, settings } from './project.mjs';
import { projectName, repository } from './repository.mjs';
import { redact } from './secrets.mjs';

const cloud = repository('sync');

export const syncOn = () => Boolean(settings().sync);

export function shared(root, name) {
  const { sync, computer } = settings();
  if (!sync) return [];
  const project = path.join(cloud.clone, projectName(root));
  const computers = fs.existsSync(project) ? fs.readdirSync(project).filter((other) => other !== computer) : [];
  return computers.flatMap((other) => {
    const folder = path.join(project, other);
    if (name) return loadLines(path.join(folder, name));
    return fs.readdirSync(folder).filter((file) => /^\d{4}-\d\d\.jsonl$/.test(file)).flatMap((file) => loadLines(path.join(folder, file)));
  });
}

export const computerName = () =>
  settings().computer ?? `${os.hostname().toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 20)}-${randomBytes(3).toString('hex')}`;

export function startSync(address) {
  saveSettings({ sync: undefined });
  cloud.open(address);
  saveSettings({ sync: address, computer: computerName(), syncError: undefined });
}

export function stopSync() {
  saveSettings({ sync: undefined });
  cloud.forget();
}

export function copyNotes(root, folder) {
  fs.mkdirSync(folder, { recursive: true });
  for (const name of MEMORY_FILES) {
    const text = read(root, name);
    if (text) fs.writeFileSync(path.join(folder, name), redact(text));
  }
}

export function syncProject(root) {
  if (!syncOn()) return;
  try {
    cloud.pull();
    const target = path.join(cloud.clone, projectName(root), settings().computer);
    copyNotes(root, path.join(target, 'notes'));
    const from = recordFolder(root);
    for (const name of fs.existsSync(from) ? fs.readdirSync(from) : []) {
      if (/^(?:\d{4}-\d\d|summaries)\.jsonl$/.test(name)) fs.copyFileSync(path.join(from, name), path.join(target, name));
    }
    cloud.push();
    saveSettings({ syncedAt: new Date().toISOString(), syncError: undefined });
  } catch (error) {
    saveSettings({ syncError: error.message });
    throw error;
  }
}
