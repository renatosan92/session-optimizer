import fs from 'node:fs';
import path from 'node:path';
import { noteError } from './autofix.mjs';
import { indexTexts, meaningOn } from './meaning.mjs';
import { loadJson, recordFolder, runDetached, saveJson, settings } from './project.mjs';
import { searchable } from './search.mjs';
import { shareOn, shareProject } from './share.mjs';
import { summarize, summaryDue } from './summaries.mjs';
import { syncOn, syncProject } from './sync.mjs';
import { tellTelegram } from './telegram.mjs';

const JOB_MINUTES = 10;
const TEXTS_AT_ONCE = 1000;
const jobFile = (root) => path.join(recordFolder(root), 'job.json');

export function inBackground(root, ended) {
  const old = Date.now() - JOB_MINUTES * 60 * 1000;
  const isDue = (last) => ended || Date.parse(last ?? 0) < old;
  const sendDue = (syncOn() && isDue(settings().syncedAt)) || (shareOn(root) && isDue(settings().share.sentAt));
  if (!summaryDue(root, ended) && !sendDue) return;
  if ((loadJson(jobFile(root))?.started ?? 0) > old) return;
  runDetached('background', root);
}

export async function background(root) {
  const lock = jobFile(root);
  if ((loadJson(lock)?.started ?? 0) < Date.now() - JOB_MINUTES * 60 * 1000) fs.rmSync(lock, { force: true });
  try {
    saveJson(lock, { started: Date.now() }, { flag: 'wx' });
  } catch {
    return;
  }
  try {
    if (summaryDue(root, true)) await tellTelegram(root, summarize(root));
    for (const send of [syncProject, shareProject]) {
      try {
        send(root);
      } catch (error) {
        noteError('background', error);
      }
    }
    if (meaningOn()) await indexTexts(root, searchable(root).map(({ text }) => text), TEXTS_AT_ONCE);
  } finally {
    fs.rmSync(lock, { force: true });
  }
}
