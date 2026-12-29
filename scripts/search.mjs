import { activity, searchActivity, show } from './activity.mjs';
import { allHistory, hasHistory, history, showHistory } from './history.mjs';
import { meaningOn, searchMeaning } from './meaning.mjs';
import { LOG_FILE, MEMORY_FILES, clip, entries, rank, read, search } from './notes.mjs';
import { localDate } from './project.mjs';
import { searchResults } from './results.mjs';
import { searchTeam } from './share.mjs';
import { showSummary, summaries } from './summaries.mjs';

const MAX_SAID = 1500;
const MATCH_LIMIT = 1500;

export function searchable(root) {
  const notes = MEMORY_FILES.filter((name) => name !== LOG_FILE).flatMap((file) =>
    entries(read(root, file)).map(({ line, text }) => ({ from: `${file}:${line}`, text })));
  const past = summaries(root).reverse().map((item) => ({ from: 'Summary', text: showSummary(item) }));
  const old = history(root).reverse().map((item) => ({ from: 'claude-mem', text: showHistory(item) }));
  const said = activity(root).filter(({ k, x }) => ['ask', 'reply'].includes(k) && x.length > 20).reverse()
    .slice(0, MAX_SAID).map((entry) => ({ from: 'Activity', text: show(entry) }));
  return [...notes, ...past, ...said, ...old];
}

const OLD = 'Old memories from claude-mem. They are private: do not copy personal details into the project';

const findOld = (memories, query, limit) =>
  rank(memories.map((memory) => ({ memory, title: memory.title, text: `${memory.title} ${memory.text} ${memory.files.join(' ')}` })), query)
    .slice(0, limit).map(({ memory }) => showHistory(memory));

export function searchHistory(query) {
  if (!hasHistory()) return 'There is no claude-mem history on this computer.';
  const found = findOld(allHistory(), query, 8);
  return found.length ? `${OLD}:\n${found.map((text) => clip(text, MATCH_LIMIT, 'the viewer')).join('\n\n')}` : 'No old memories match.';
}

export async function searchAll(root, query) {
  const notes = search(root, query).map(({ file, line, text }) => ({ from: `${file}:${line}`, text }));
  const past = rank(summaries(root).map((item) => ({ title: item.title, text: showSummary(item) })), query).slice(0, 5);
  const old = findOld(history(root), query, 5);
  const actions = searchActivity(root, query).map(show);
  const results = searchResults(root, query).map(({ id, t, command, lines }) => `${localDate(t)} ${clip(command, 200, 'the result')} [result ${id}]\n${lines.join('\n')}`);
  const parts = [
    notes.length ? notes.map(({ from, text }) => `${from}\n${clip(text, MATCH_LIMIT, from)}`).join('\n\n') : 'No notes match.',
    past.length && `Summaries written by AI:\n${past.map(({ text }) => text).join('\n\n')}`,
    old.length && `${OLD}:\n${old.map((text) => clip(text, MATCH_LIMIT, 'the viewer')).join('\n\n')}`,
    searchTeam(root, query),
    actions.length && `From the activity record on this computer:\n${actions.join('\n')}`,
    results.length && `Output of earlier commands. To see all of one, run "result" with its number:\n${results.join('\n')}`,
  ];
  if (meaningOn()) {
    const already = new Set([...notes, ...past].map(({ text }) => text).concat(old, actions));
    const { found, left } = await searchMeaning(root, searchable(root), query, 12);
    const more = found.filter(({ text }) => !already.has(text)).slice(0, 6);
    const lines = more.map(({ from, text }) => `${from}: ${clip(text, 500, from === 'claude-mem' ? 'the viewer' : from)}`);
    if (lines.length) parts.push(`Close in meaning:\n${lines.join('\n\n')}`);
    if (left) parts.push(`${left} older items are not ready for search by meaning yet. Each search prepares some more.`);
  }
  return parts.filter(Boolean).join('\n\n');
}
