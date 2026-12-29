#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { activity, show } from './activity.mjs';
import { autofixOn, autofixState, dropFix, goBack, noteError, sendFix, startAutofix, startFix, stopAutofix, update } from './autofix.mjs';
import { background } from './background.mjs';
import { listCopies, mergeCopy, removeCopy, startCopy } from './copies.mjs';
import { costReport } from './cost.mjs';
import { connect, connected, disconnect, toolNames } from './connect.mjs';
import { allFacts, factsOn, provenFacts } from './facts.mjs';
import { historyState } from './history.mjs';
import { isHook, runHook } from './hooks.mjs';
import { judge, judgeOn } from './judge.mjs';
import { size, switchToolsOff, switchToolsOn, unusedTools } from './learn.mjs';
import { indexTexts, installMeaning, meaningOn, removeMeaning } from './meaning.mjs';
import { serveMcp } from './mcp.mjs';
import { problemsInNotes } from './notes.mjs';
import { privacyReport, readSafely } from './privacy.mjs';
import { localTime, projectFiles, saveSettings, settings } from './project.mjs';
import { resultsState, showResult, switchResults } from './results.mjs';
import { acceptRewrite, checkRewrite, dropRewrite, rewriteStatus, sealRewrite, startRewrite, tryChecks } from './rewrite.mjs';
import { changesSince, log, restore, undo } from './saves.mjs';
import { searchAll, searchHistory, searchable } from './search.mjs';
import { findRoot, init, isSetUp, skip } from './setup.mjs';
import { joinShare, leaveShare, shareProject, shareState, shareThisProject, stopSharing } from './share.mjs';
import { slopReport } from './slop.mjs';
import { summaries, summariesOn, summaryState } from './summaries.mjs';
import { startSync, stopSync, syncOn, syncProject } from './sync.mjs';
import { confirmTelegram, muteTelegram, pairTelegram, stopTelegram, telegramState, testTelegram } from './telegram.mjs';
import { serve, view } from './viewer.mjs';

const USAGE = `Usage: node memory.mjs <command>
  init | skip | check | size | view | status | facts
  search <words> | history <words> | activity [count] | result <id>
  log <summary> | undo <number> | restore <number> | changes [number]
  copy list | copy start|merge|remove <name>
  rewrite start|strength|seal|check|accept|drop|status
  cost [days] | slop <files> | privacy | privacy read <file>
  tools [off|on] | results on|off | summaries on|off | facts on|off | judge on|off | helpers on|off
  meaning on|off | claude-mem on|off
  sync on <address>|now|off
  share join <address> <your name>|on|now|off|leave
  telegram on|confirm|test|mute|unmute|off
  autofix [on|off|start|drop|update|back] | autofix send <summary>
  connect <tool> | disconnect <tool>    Tools: ${toolNames.join(', ')}`;

const isSwitch = (value) => value === 'on' || value === 'off';
const isNumber = (value) => /^\d+$/.test(value ?? '');

function check(root) {
  const problems = problemsInNotes(root);
  if (!problems.length) return 'No keys or passwords found, and every done item is labelled.';
  process.exitCode = 1;
  return problems.join('\n');
}

function tools(root, action) {
  if (action === 'on') {
    const restored = switchToolsOn(root);
    return restored.length ? `Switched back on: ${restored.join(', ')}. It takes effect in the next session.` : 'Nothing was switched off.';
  }
  const unused = unusedTools(root, activity(root, { own: true }));
  if (!unused) return 'Too early to say: this needs at least 3 recorded sessions and 10 messages in this project.';
  if (!unused.length) return 'No unused tools to switch off.';
  if (action !== 'off') return `Never used in this project: ${unused.join(', ')}.\nRun "tools off" to stop loading them here.`;
  const denied = switchToolsOff(root, unused);
  return `Switched off for this project: ${denied.join(', ')}. It takes effect in the next session. Run "tools on" to reverse it.`;
}

function sizeReport(root) {
  const { files, total } = size(root, projectFiles(root));
  const largest = files.slice(0, 15).map(({ name, tokens }) => `${tokens} ${name}`);
  return [`About ${total} tokens in ${files.length} source files, without tests and vendored code.`, ...largest].join('\n');
}

function status(root) {
  const { requests = 0, input = 0, output = 0, failedAt, error } = summaryState(root);
  const { syncedAt, syncError } = settings();
  const written = `${summaries(root).length} written, ${requests} requests, ${input + output} tokens`;
  return [
    `AI summaries: ${summariesOn() ? 'on' : 'off'}. In this project: ${written}.`,
    failedAt && `The last summary failed: ${error} It is tried again later.`,
    `Facts learned by AI: ${factsOn() ? 'on' : 'off'}. In this project: ${provenFacts(root).length} in use, ${allFacts(root).length - provenFacts(root).length} seen once.`,
    `Second look when many actions fail: ${judgeOn() ? 'on' : 'off'}.`,
    `Helper agents: ${settings().helpers === 'off' ? 'off' : 'on'}.`,
    `Full output of commands: ${resultsState(root)}`,
    `Search by meaning: ${meaningOn() ? 'on' : 'off'}.`,
    `Cloud sync: ${syncOn() ? `on. Last sent: ${syncedAt ? localTime(syncedAt) : 'never'}.` : 'off.'}`,
    syncError && `The last sync failed: ${syncError}`,
    `Sharing with other people: ${shareState(root)}`,
    `Telegram: ${telegramState(root)}`,
    `Old memories from claude-mem: ${historyState(root)}`,
    `Automatic repair of this plugin: ${autofixState()}`,
    `Other tools connected: ${connected().join(', ') || 'none'}.`,
  ].filter(Boolean).join('\n');
}

function factList(root, value) {
  if (isSwitch(value)) {
    saveSettings({ facts: value });
    return `Learning facts is ${value}.`;
  }
  const seen = allFacts(root).map(({ fact, sessions }) => `- ${fact} (${sessions.length > 1 ? `seen in ${sessions.length} sessions` : 'seen once, not used yet'})`);
  return seen.join('\n') || 'No facts have been learned about this project yet.';
}

const COPY_ACTIONS = { start: startCopy, merge: mergeCopy, remove: removeCopy };
function copy(root, action, name) {
  if (action === 'list') return listCopies(root);
  if (!Object.hasOwn(COPY_ACTIONS, action) || !name) return null;
  if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(name) || name === 'rewrite') throw new Error('Use a name of lower-case letters, digits and "-", and not "rewrite".');
  return COPY_ACTIONS[action](root, name);
}

const REWRITE_ACTIONS = {
  start: startRewrite, strength: tryChecks, seal: sealRewrite, check: checkRewrite, accept: acceptRewrite, drop: dropRewrite, status: rewriteStatus,
};

async function switchMeaning(root, value) {
  if (value === 'off') {
    removeMeaning();
    return 'Search by meaning is off, and the model was deleted.';
  }
  await installMeaning();
  const left = await indexTexts(root, searchable(root).map(({ text }) => text), 300);
  return `Search by meaning is on.${left ? ` ${left} older items follow in the background and with each search.` : ''}`;
}

function sync(root, action, address) {
  if (action === 'off') {
    stopSync();
    return 'Cloud sync is off. What was already sent is still in the repository. Delete it there if you want it gone.';
  }
  if (action === 'on' && address) startSync(address);
  else if (action !== 'now') return null;
  if (!syncOn()) return 'Cloud sync is off. Turn it on with a private repository first.';
  syncProject(root);
  return 'Sent this project\'s memory, and got what other computers sent.';
}

function share(root, action, address, name) {
  switch (action) {
    case 'join':
      if (!address || !name) return null;
      joinShare(address, name);
      return `Joined as ${name}. Nothing is shared until you run "share on" in a project.`;
    case 'on':
      shareThisProject(root);
      return 'This project\'s notes and summaries are shared, and what the others wrote is here.';
    case 'now':
      shareProject(root);
      return shareState(root);
    case 'off':
      stopSharing(root);
      return 'This project is not shared any more, and your notes about it are deleted there. The repository\'s history still has them.';
    case 'leave':
      leaveShare();
      return 'Left. What you already shared is still in the repository. To take it out, run "share off" in each project before you leave.';
    default: return null;
  }
}

const TELEGRAM_ACTIONS = {
  on: pairTelegram, confirm: confirmTelegram, test: testTelegram, off: stopTelegram,
  mute: (root) => muteTelegram(root, true), unmute: (root) => muteTelegram(root, false),
};

function autofix(root, action, ...words) {
  switch (action) {
    case undefined: return `Automatic repair of this plugin: ${autofixState()}`;
    case 'on':
      startAutofix();
      return 'Automatic repair is on. Errors of session-optimizer itself are repaired in its repository, and new versions are tested and installed here by themselves.';
    case 'off':
      stopAutofix();
      return 'Automatic repair is off. This computer keeps the version it has.';
    case 'start': return startFix();
    case 'send': return words.length ? sendFix(root, words.join(' ')) : null;
    case 'drop': return dropFix();
    case 'update': return update();
    case 'back': return goBack();
    default: return null;
  }
}

const COMMANDS = {
  init: (root) => init(root).join('\n'),
  skip,
  check,
  size: sizeReport,
  view: async (root) => `The viewer is open at ${await view(root)}`,
  status,
  search: (root, ...words) => (words.length ? searchAll(root, words.join(' ')) : null),
  history: (root, ...words) => (words.length ? searchHistory(words.join(' ')) : null),
  activity: (root, count) =>
    activity(root).slice(-(Number(count) || 40)).map(show).join('\n') || 'Nothing has been recorded for this project on this computer.',
  result: (root, id) => (/^[0-9a-f]{8}$/.test(id ?? '') ? showResult(root, id) : null),
  results: (root, value) => (isSwitch(value) ? switchResults(value) : null),
  log: (root, ...words) => (words.length ? log(root, words.join(' ')) : null),
  undo: (root, number) => (isNumber(number) ? undo(root, Number(number)) : null),
  restore: (root, number) => (isNumber(number) ? restore(root, Number(number)) : null),
  changes: (root, number) => (number === undefined || isNumber(number) ? changesSince(root, number && Number(number)) : null),
  copy,
  rewrite: (root, action) => (Object.hasOwn(REWRITE_ACTIONS, action ?? '') ? REWRITE_ACTIONS[action](root) : null),
  cost: (root, days = '7') => (isNumber(days) && Number(days) > 0 ? costReport(Number(days)) : null),
  slop: (root, ...files) => (files.length ? slopReport(root, files) : null),
  privacy: (root, action, file) => (action === undefined ? privacyReport(root) : action === 'read' && file ? readSafely(root, file) : null),
  tools,
  facts: factList,
  judge: (root, value) => {
    if (!isSwitch(value)) return null;
    saveSettings({ judge: value });
    return `The second look is ${value}.`;
  },
  helpers: (root, value) => {
    if (!isSwitch(value)) return null;
    saveSettings({ helpers: value });
    return `The helper agents are ${value}.`;
  },
  summaries: (root, value) => {
    if (!isSwitch(value)) return null;
    saveSettings({ summaries: value });
    return `AI summaries are ${value}.`;
  },
  meaning: (root, value) => (isSwitch(value) ? switchMeaning(root, value) : null),
  'claude-mem': (root, value) => {
    if (!isSwitch(value)) return null;
    saveSettings({ claudeMem: value });
    return `Old memories from claude-mem: ${historyState(root)}`;
  },
  sync,
  share,
  autofix,
  telegram: (root, action) => (Object.hasOwn(TELEGRAM_ACTIONS, action ?? '') ? TELEGRAM_ACTIONS[action](root) : null),
  connect: (root, name) => (toolNames.includes(name) ? connect(name) : null),
  disconnect: (root, name) => (toolNames.includes(name) ? disconnect(name) : null),
};

const HIDDEN = {
  serve, mcp: serveMcp, background, judge, update,
};

async function main(command, args) {
  if (isHook(command)) return runHook(command, args[0]);
  if (Object.hasOwn(HIDDEN, command) && !(command === 'judge' && args.length !== 2)) {
    try {
      return await HIDDEN[command](...args);
    } catch (error) {
      noteError(command, error);
      throw error;
    }
  }
  if (!Object.hasOwn(COMMANDS, command)) {
    console.error(USAGE);
    process.exitCode = 2;
    return;
  }
  const root = findRoot(path.resolve(process.env.CLAUDE_PROJECT_DIR || process.cwd()));
  try {
    if (['log', 'undo', 'restore', 'changes', 'rewrite'].includes(command) && !isSetUp(root)) {
      throw new Error('This project has no session memory yet. Run init first.');
    }
    const message = await COMMANDS[command](root, ...args);
    if (message === null) {
      console.error(USAGE);
      process.exitCode = 2;
    } else console.log(message);
  } catch (error) {
    console.log(error.message);
    if (noteError(command, error) && autofixOn()) {
      console.log('This is an error in session-optimizer itself. After the user\'s task, repair it with the session-optimizer:autofix skill.');
    }
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  await main(process.argv[2], process.argv.slice(3));
}
