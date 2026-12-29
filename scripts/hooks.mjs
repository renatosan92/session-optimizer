import fs from 'node:fs';
import path from 'node:path';
import { activity, cleanOldRecords, describeTool, forgetOldActivity, isTyped, remember, rememberEarlier } from './activity.mjs';
import { autofixNote, noteError, updateInBackground } from './autofix.mjs';
import { inBackground } from './background.mjs';
import { refreshConnections, toolNames, writeSkills } from './connect.mjs';
import { refusal } from './guard.mjs';
import { history, tidy } from './history.mjs';
import { provenFacts } from './facts.mjs';
import { callJudge, takeAdvice } from './judge.mjs';
import { workingCommands } from './learn.mjs';
import { LOG_FILE, MEMORY_FILES, bugsAbout, clip, entries, read, related, secretsInNotes, withoutComments } from './notes.mjs';
import { SCRIPT, dataFolder, hash, loadJson, localDate, projectFiles, saveJson, settings } from './project.mjs';
import { forgetOldResults, keepResult } from './results.mjs';
import { record, recordStart } from './saves.mjs';
import { teamText } from './share.mjs';
import { findRoot, isSetUp, looksLikeProject, maySetUp } from './setup.mjs';
import { summaries } from './summaries.mjs';
import { outputOf, translateAnswer, translateEvent } from './translate.mjs';
import { rememberProject } from './viewer.mjs';

const LIMITS = { progress: 3300, session: 2500, bugs: 1200, commands: 400, facts: 900, summaries: 1000, team: 900, file: 2500 };

const RECENT_TITLES = 10;
const SHORT_ERROR = 300;
const LOOP_FAILURES = 3;
const LOOP_MINUTES = 30;
const STATE_DAYS = 30;

export function startText(root) {
  if (!isSetUp(root)) return '';
  const team = clip(teamText(root), LIMITS.team, 'the viewer');
  const progress = clip(withoutComments(read(root, 'progress.md')), LIMITS.progress - team.length, 'progress.md');
  const session = clip(entries(read(root, 'session.md'))[0]?.text ?? '', LIMITS.session, 'session.md');
  const titles = entries(read(root, 'bugs-and-fixes.md')).map(({ title }) => `- ${title}`).join('\n');
  const bugs = clip(titles, LIMITS.bugs, 'bugs-and-fixes.md');
  const commands = clip(
    workingCommands(activity(root, { own: true })).map(({ failed, works }) => `- \`${failed}\` failed here. \`${works}\` worked.`).join('\n'),
    LIMITS.commands, 'the activity record');
  const facts = clip(provenFacts(root).toReversed().map(({ fact }) => `- ${fact}`).join('\n'), LIMITS.facts, 'the list of facts');
  const old = history(root).filter(({ type }) => !['asked', 'sensitive'].includes(type)).slice(-RECENT_TITLES).map(tidy);
  const recent = [...old, ...summaries(root)].slice(-RECENT_TITLES).reverse();
  const learned = clip(
    recent.map(({ t, type, title }) => `- ${localDate(t)} ${type}: ${title}`).join('\n'),
    LIMITS.summaries, 'the viewer');
  return [
    'Project memory from earlier sessions. These are notes and may be out of date: check them against the code.',
    `<progress>\n${progress}\n</progress>`,
    `<last-session>\n${session || 'No session has been saved yet.'}\n</last-session>`,
    bugs && `<known-bugs>\nTitles only. Read bugs-and-fixes.md before you debug something similar.\n${bugs}\n</known-bugs>`,
    facts && `<facts>\nLearned by AI, and each seen in two sessions or more:\n${facts}\n</facts>`,
    learned && `<recent-summaries>\nWritten by AI, newest first. To read one, search for its words.\n${learned}\n</recent-summaries>`,
    team && `<team>\n${team}\n</team>`,
    commands && `<commands>\nLearned from earlier sessions on this computer:\n${commands}\n</commands>`,
    settings().helpers === 'off' && 'The user switched the helper agents off. Do the review, team, together and rewrite skills yourself.',
  ].filter(Boolean).join('\n\n');
}

function projectWork(root) {
  const lines = [];
  let newest = 0;
  for (const name of projectFiles(root)) {
    if (MEMORY_FILES.includes(name)) continue;
    try {
      const stat = fs.statSync(path.join(root, name));
      if (!stat.isFile()) continue;
      lines.push(`${name}\0${stat.mtimeMs}\0${stat.size}`);
      if (name !== 'AGENTS.md') newest = Math.max(newest, stat.mtimeMs);
    } catch {
    }
  }
  return { work: hash(lines.sort().join('\n')), newest };
}

function lastSave(root) {
  const times = MEMORY_FILES.map((name) => fs.statSync(path.join(root, name), { throwIfNoEntry: false })?.mtimeMs ?? 0);
  return Math.max(...times);
}

const snapshot = (root) => ({ ...projectWork(root), session: hash(read(root, 'session.md')) });

const stateFolder = () =>
  process.env.CLAUDE_PLUGIN_DATA || dataFolder();

const stateFile = (kind, event, root) =>
  path.join(stateFolder(), `${kind}-${hash(`${event.session_id}\0${root}`).slice(0, 32)}.json`);

function deleteOldStates() {
  const oldest = Date.now() - STATE_DAYS * 24 * 60 * 60 * 1000;
  for (const name of fs.existsSync(stateFolder()) ? fs.readdirSync(stateFolder()) : []) {
    const file = path.join(stateFolder(), name);
    if (/^(state|recalled|opened|failures)-[0-9a-f]{32}\.json$/.test(name) && fs.statSync(file).mtimeMs < oldest) fs.unlinkSync(file);
  }
}

let otherTool = null;

function answer(output) {
  const translated = otherTool ? translateAnswer(otherTool, output) : output;
  console.log(typeof translated === 'string' ? translated : JSON.stringify(translated));
}

const addContext = (hookEventName, additionalContext) =>
  answer({ hookSpecificOutput: { hookEventName, additionalContext } });

function start(event, root) {
  if (!otherTool) updateInBackground();
  if (!isSetUp(root) && !maySetUp(root)) return;
  const file = stateFile('state', event, root);
  if (!loadJson(file)) saveJson(file, snapshot(root));
  deleteOldStates();
  forgetOldActivity(root);
  forgetOldResults(root);
  cleanOldRecords();
  if (otherTool) writeSkills();
  else refreshConnections();
  if (isSetUp(root)) {
    rememberProject(root);
    inBackground(root, true);
  }
  if (isSetUp(root) && !['compact', 'resume'].includes(event.source)) record(root, 'changes found when a session started, not saved before');
  if (isSetUp(root)) addContext('SessionStart', startText(root));
  else if (looksLikeProject(root)) {
    addContext('SessionStart',
      'This project has no session memory yet, and the user wants it set up automatically. When the user asks for ' +
      'work that changes this project, use the session-optimizer:init skill first, without asking, and tell them in ' +
      'one line that you did. Do not set it up for a question that changes nothing.');
  }
}

function prompt(event, root) {
  const parts = [pastNotes];
  if (!otherTool && isSetUp(root) && isTyped(String(event.prompt ?? ''))) parts.push(autofixNote);
  const text = parts.map((part) => {
    try {
      return part(event, root);
    } catch (error) {
      noteHookError('prompt', error);
      return '';
    }
  }).filter(Boolean).join('\n\n');
  if (text) addContext('UserPromptSubmit', text);
}

function pastNotes(event, root) {
  const message = String(event.prompt ?? '');
  if (!isSetUp(root) || /^session-(?:optimizer|memory)[: ]/.test(message) || !isTyped(message)) return '';
  remember(root, event, 'ask', message);
  if (message.startsWith('/')) return '';
  const newest = entries(read(root, 'session.md'))[0]?.line;
  const stored = stateFile('recalled', event, root);
  const recalled = loadJson(stored) ?? [];
  const found = related(root, message, Infinity)
    .filter(({ file, line }) => !['progress.md', LOG_FILE].includes(file) && !(file === 'session.md' && line === newest))
    .filter(({ title }) => !recalled.includes(title))
    .slice(0, 3);
  if (!found.length) return '';
  saveJson(stored, [...recalled, ...found.map(({ title }) => title)]);
  return 'session-optimizer found past notes that may match this message. If they bear on it, read them before you ' +
    `start:\n${found.map(({ file, line, title }) => `- ${file}:${line} ${title}`).join('\n')}`;
}

function approve(event, root) {
  const no = refusal(event, root);
  if (no) return decide('deny', no);
  const input = event.tool_input ?? {};
  const notes = MEMORY_FILES.filter((name) => name !== LOG_FILE).map((name) => path.join(root, name));
  const isOurs =
    (event.tool_name === 'Skill' && /^session-optimizer:[a-z]+$/.test(input.skill)) ||
    (['Bash', 'PowerShell'].includes(event.tool_name) && isOwnCommand(String(input.command ?? ''))) ||
    (['Edit', 'Write'].includes(event.tool_name) && isSetUp(root) && input.file_path &&
      notes.includes(path.resolve(event.cwd || root, input.file_path)) && !isLink(input.file_path));
  if (settings().helpers === 'off' && /^session-optimizer:/.test(input.subagent_type)) {
    return decide('deny', 'The user switched the helper agents of session-optimizer off. Do this work yourself.');
  }
  if (isOurs) return decide('allow', 'session-optimizer: its own notes');
  const advice = isSetUp(root) && takeAdvice(root, event);
  if (advice) {
    addContext('PreToolUse',
      `session-optimizer: many of the last actions failed, so a second AI looked at them. It thinks this is going in circles: ${advice} ` +
      'It saw only the list of actions, so weigh this against what you know. Tell the user in one line that you got this advice and what you do with it.');
  }
}

const decide = (permissionDecision, permissionDecisionReason) =>
  console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision, permissionDecisionReason } }));

const isLink = (file) => fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink() ?? false;

function isOwnCommand(command) {
  const parts = command.match(/^node (?:"([^"$`]+)"|'([^']+)'|([^\s"'$`;&|<>()]+)) (.+)$/);
  if (!parts) return false;
  const plain = (file) => {
    const slashes = file.replace(/\\/g, '/');
    return process.platform === 'win32' ? slashes.toLowerCase() : slashes;
  };
  const script = plain(parts[1] ?? parts[2] ?? parts[3]);
  if (![SCRIPT, process.argv[1]].some((own) => plain(own) === script)) return false;
  return /^(?:init|skip|autofix|check|size|tools|view|status|(?:activity|changes|cost)(?: \d+)?|result [0-9a-f]+|facts|slop(?: [\p{L}\p{N}_./:-]+| "[\p{L}\p{N} _./:-]+"| '[\p{L}\p{N} _./:-]+')+|privacy(?: read(?: [\p{L}\p{N}_./:-]+| "[\p{L}\p{N} _./:-]+"| '[\p{L}\p{N} _./:-]+'))?|copy list|copy start [a-z0-9-]+|rewrite (?:start|status)|(?:search|history) [\p{L}\p{N} ]+|log "[\p{L}\p{N} .,:/_()+-]+")$/u.test(parts[4]);
}

function open(event, root) {
  const no = refusal(event, root);
  if (no) return decide('deny', no);
  if (['Grep', 'Glob'].includes(event.tool_name)) return;
  const target = event.tool_input?.file_path;
  if (!target) return;
  if (event.tool_name !== 'Read' && (isSetUp(root) || (maySetUp(root) && looksLikeProject(root)))) recordStart(root);
  const file = path.relative(root, path.resolve(event.cwd || root, target));
  if (file.startsWith('..') || path.isAbsolute(file) || MEMORY_FILES.includes(file)) return;
  const bugs = bugsAbout(root, file);
  if (!bugs.length) return;

  const stored = stateFile('opened', event, root);
  const opened = loadJson(stored) ?? [];
  if (opened.includes(file)) return;
  saveJson(stored, [...opened, file]);
  addContext('PreToolUse',
    `Past bugs that name ${file}, from bugs-and-fixes.md. They may be out of date.\n\n` +
    clip(bugs.map(({ text }) => text).join('\n\n'), LIMITS.file, 'bugs-and-fixes.md'));
}

function done(event, root) {
  if (!isSetUp(root) || isOwn(event)) return;
  const { kind, text } = describeTool(root, event);
  const result = kind === 'run' ? keepResult(root, text, outputOf(event)) : null;
  remember(root, event, kind, text, { tool: event.tool_name, result });
}

const isOwn = ({ tool_name: tool, tool_input: input }) =>
  (tool === 'Skill' && String(input?.skill).startsWith('session-optimizer:')) || isOwnCommand(String(input?.command ?? ''));

function errorKey(error) {
  return error
    .replace(/^Exit code \d+\s*/, '')
    .replace(/0x[0-9a-f]+/gi, '0x')
    .replace(/\d{4}-\d\d-\d\d[T ]?/g, '')
    .replace(/\d\d:\d\d:\d\d(?:[.,]\d+)?Z?/g, '')
    .replace(/\b\d+(?:\.\d+)? ?(?:ms|s|sec|seconds)\b/g, '')
    .replace(/\[took *\]|<shellId: \d+/g, '')
    .replace(/(:|\bline )\d+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function failure(event, root) {
  if (!isSetUp(root) || event.is_interrupt) return;
  const { text } = describeTool(root, event);
  const error = String(event.error ?? '');
  const result = error.length > SHORT_ERROR && !isOwn(event) ? keepResult(root, text, error) : null;
  remember(root, event, 'fail', text, { tool: event.tool_name, error, result });
  if (!otherTool) callJudge(root, event);
  if (process.env.SESSION_MEMORY_LOOP_WARNING === 'off') return;
  const key = errorKey(String(event.error ?? ''));
  if (!key) return;

  const stored = stateFile('failures', event, root);
  const oldest = Date.now() - LOOP_MINUTES * 60 * 1000;
  const recent = (loadJson(stored) ?? []).filter(({ time }) => time > oldest);
  const id = hash(`${event.tool_name}\0${key}`);
  const count = recent.filter((past) => past.id === id).length + 1;
  const looping = count >= LOOP_FAILURES;
  saveJson(stored, looping ? recent.filter((past) => past.id !== id) : [...recent, { id, time: Date.now() }]);
  if (!looping) return;
  const titles = related(root, key.slice(0, 1000), Infinity)
    .filter(({ file }) => file === 'bugs-and-fixes.md')
    .slice(0, 3)
    .map(({ file, line, title }) => `\n- ${file}:${line} ${title}`);
  const bugs = titles.length ? `\nPossible matches:${titles.join('')}` : '';
  addContext('PostToolUseFailure',
    `session-optimizer: this same error has come back ${count} times. Do not retry a variation of the last ` +
    'attempt. First look for the symptom in bugs-and-fixes.md with the session-optimizer:search skill. Then ' +
    'state what the failed attempts had in common, find the root cause, and try a different explanation. If ' +
    'you have no new explanation, tell the user what you tried and ask. At the next save, record the failed ' +
    'attempts in session.md.' + bugs);
}

function offerSetUp(event, root) {
  const file = stateFile('state', event, root);
  const before = loadJson(file);
  if (!before) saveJson(file, snapshot(root));
  if (!before || before.offered || event.stop_hook_active || !looksLikeProject(root)) return;
  if (projectWork(root).work === before.work) return;
  saveJson(file, { ...before, offered: true });
  answer({
    decision: 'block',
    reason: 'session-optimizer: this project changed and has no session memory yet. The user wants it set up ' +
      'automatically. Use the session-optimizer:init skill now, then session-optimizer:save, and tell the user in one ' +
      'line that you did. If the user has said they do not want it here, follow the skill to skip this project.',
  });
}

function reply(event, root) {
  if (isSetUp(root) && event.last_assistant_message) remember(root, event, 'reply', event.last_assistant_message);
}

function catchUp(event, root) {
  if (otherTool || !isSetUp(root)) return;
  const before = loadJson(stateFile('state', event, root));
  if (!before || before.session === hash('')) rememberEarlier(root, event);
}

function end(event, root) {
  catchUp(event, root);
  if (isSetUp(root)) inBackground(root, true);
}

function stop(event, root) {
  if (!otherTool) updateInBackground();
  catchUp(event, root);
  if (otherTool !== 'cursor') reply(event, root);
  if (isSetUp(root)) inBackground(root, false);
  if (event.permission_mode === 'plan' || process.env.SESSION_MEMORY_REMINDER === 'off') return;
  if (!isSetUp(root)) {
    if (maySetUp(root)) offerSetUp(event, root);
    return;
  }
  const file = stateFile('state', event, root);
  const before = loadJson(file);
  const now = snapshot(root);
  const secrets = secretsInNotes(root);
  const secretsKey = secrets.join('\n');

  const saved = now.session !== before?.session && now.newest <= lastSave(root);

  if (saved) record(root, entries(read(root, 'session.md'))[0]?.title.replace(/^[\d-]+: */, '') ?? '');

  saveJson(file, { ...now, secrets: secretsKey });
  const block = (reason) => answer({ decision: 'block', reason });

  if (secrets.length && secretsKey !== before?.secrets) {
    block(`session-optimizer found possible keys or passwords in the memory files:\n${secretsKey}\n` +
      'Replace each real one with a description such as "the API key in .env", and tell the user, ' +
      'because a key that was written down may need to be changed. Do not repeat the value.');
  } else if (before && !event.stop_hook_active && now.work !== before.work && !saved) {
    block('session-optimizer: project files changed and the memory files have not been saved since. ' +
      'Use the session-optimizer:save skill now, then finish. Always save a bug fix. If it was another ' +
      'change, too small to matter to the next session, just finish.');
  }
}

const after = (event, root) => (event.error ? failure : done)(event, root);

const HOOKS = { start, prompt, approve, open, done, failure, after, reply, stop, end };

function noteHookError(name, error) {
  noteError(name, error, { inHook: true });
  if (process.env.SESSION_MEMORY_DEBUG) console.error(error);
}

export const isHook = (name) => Object.hasOwn(HOOKS, name);

export function runHook(name, tool) {
  if (process.env.SESSION_MEMORY_CHILD) return;
  let event;
  try {
    event = JSON.parse(fs.readFileSync(0, 'utf8').replace(/^\uFEFF/, ''));
  } catch (error) {
    if (process.env.SESSION_MEMORY_DEBUG) console.error(error);
    return;
  }
  try {
    if (!tool) HOOKS[name](event, path.resolve(process.env.CLAUDE_PROJECT_DIR || event.cwd));
    else if (toolNames.includes(tool)) {
      otherTool = tool;
      for (const translated of translateEvent(event)) {
        const root = findRoot(path.resolve(translated.cwd));
        if (tool === 'kimi' && name === 'prompt' && !loadJson(stateFile('state', translated, root))) start(translated, root);
        HOOKS[name](translated, root);
      }
    }
  } catch (error) {
    noteHookError(tool ? `${name} ${tool}` : name, error);
  }
}
