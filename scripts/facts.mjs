import path from 'node:path';
import { clean } from './activity.mjs';
import { loadJson, recordFolder, saveJson, settings } from './project.mjs';

const SESSIONS_TO_BELIEVE = 2;
const MAX_KEPT = 30;
const MIN_QUOTE = 8;

const factsFile = (root) => path.join(recordFolder(root), 'facts.json');
export const factsOn = () => settings().facts !== 'off';

export const allFacts = (root) => loadJson(factsFile(root)) ?? [];

export const provenFacts = (root) =>
  (factsOn() ? allFacts(root).filter(({ sessions }) => sessions.length >= SESSIONS_TO_BELIEVE) : []);

export const FACT_INSTRUCTIONS = `
Also collect facts that will still be true in later sessions and that save the next one from finding out
again: the command that runs the tests, a setting or service that must be there first, where something
lives, what must not be done and why. Not what was done today, and nothing that any developer knows.
- "facts": new ones, at most 3. "quote" is the exact words in the log that prove it.
- "known": for each earlier fact that this log proves again or proves wrong, its id, "holds": true or false,
  and the "quote". Leave out facts that the log says nothing about.
Facts without an exact quote from the log are thrown away.`;

export function learnFacts(root, { facts, known }, entries, lines) {
  const plain = lines.map((line) => line.replace(/\s+/g, ' '));
  const sessionThatShows = (quote) => {
    const wanted = String(quote ?? '').replace(/\s+/g, ' ').trim();
    const at = wanted.length < MIN_QUOTE ? -1 : plain.findIndex((line) => line.includes(wanted));
    return entries[at]?.s;
  };
  let kept = allFacts(root);
  for (const { id, holds, quote } of Array.isArray(known) ? known : []) {
    const session = sessionThatShows(quote);
    if (!session) continue;
    if (holds === false) kept = kept.filter((fact) => fact.id !== id);
    else kept = kept.map((fact) => (fact.id === id ? { ...fact, sessions: [...new Set([...fact.sessions, session])] } : fact));
  }
  for (const { fact, quote } of (Array.isArray(facts) ? facts : []).slice(0, 3)) {
    const session = sessionThatShows(quote);
    const text = clean(fact, 200);
    if (!session || !text) continue;
    const same = kept.find((other) => other.fact.toLowerCase() === text.toLowerCase());
    if (same) same.sessions = [...new Set([...same.sessions, session])];
    else kept.push({ id: Math.max(0, ...kept.map((other) => other.id)) + 1, fact: text, sessions: [session] });
  }
  while (kept.length > MAX_KEPT) {
    const at = kept.findIndex(({ sessions }) => sessions.length < SESSIONS_TO_BELIEVE);
    kept.splice(Math.max(at, 0), 1);
  }
  saveJson(factsFile(root), kept);
}
