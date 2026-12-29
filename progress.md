# Progress

<!-- Where the project stands against its goal. Keep it under about 60 lines:
     it is loaded at the start of every session. -->

## Goal

A plugin that gives any project a memory made of plain text files, read at the start of each session
and saved before it ends.

## Done

<!-- End each item with its proof, or say there is none:
     - Login works (checked: `npm test`, 12 pass)
     - Export button (not verified) -->

- Start hook, end-of-turn reminder, key check, `init` and `save` (checked: `node --test` on Linux)
- Search, past bugs by file, repeated-error warning, labels on done items (checked: `node --test` on Linux)
- Tests pass on Linux and Windows (checked: GitHub Actions)
- Automatic setup, search and save without permission prompts, and undo that asks first (checked: three
  Claude Code sessions on a copy of another project, with the stand-in)
- Save log, undo and restore, with and without git (checked: `node --test` on Linux)
- Installs from GitHub, and all four hooks and the `save` and `search` skills load in Claude Code
  2.1.358 (checked: two sessions on a copy of another project, with a scripted stand-in for the model)
- Activity record with search, commands that work, switching off unused tools, and the `plan`, `test`,
  `debug`, `shrink` and `tools` skills (checked: `node --test`, 49 pass on Linux, and Claude Code sessions
  on a copy of another project with the stand-in: the hint appeared, and the tools left and came back)
- What the new skills make a real model do (not verified)
- AI summaries, search by meaning, viewer, cloud sync, and Codex, Gemini CLI and Cursor (checked:
  `node --test`, 60 pass on Linux; summaries in Claude Code, and hooks and skills in Codex 0.180 and Gemini
  CLI 0.74, with stand-ins for the models; the viewer in a browser)
- Old memories from claude-mem, read in place (checked: `node --test` with a made-up database, 60 pass on
  Linux)
- Keys and passwords hidden in more formats, in English and Spanish, also in old records (checked:
  `node --test`, 64 pass on Linux)
- How good the summaries of the real model are, and Cursor itself (not verified)
- Anti-slop review of the code, texts and viewer: `memory.mjs` split by subject, plainer viewer (checked:
  `node --test`, 65 pass on Linux, and screenshots of the viewer at 390 and 1366 pixels)
- The message that led to the setup is recorded, and a folder that is never set up gets no record (checked:
  `node --test`, 66 pass on Linux, and Claude Code sessions with a stand-in model)
- Reviewer and builder agents, work copies, cost report, learned facts, second look, rewrite with sealed
  checks, and the anti-slop review (checked: `node --test`, 76 pass on Linux; the reviewer in
  Claude Code with a stand-in model)
- The reviewer, cost report and anti-slop review with the real model (checked: on Windows, the reviewer found a
  planted mistake and proved it)
- Learned facts, second look, work copies, team and rewrite with the real model (not verified)
- Renamed from session-memory to Session Optimizer, with the saved data where it was (checked: `node --test`, and
  the switch from 0.10.1 in Claude Code on Linux)
- Qwen Code, Copilot CLI, Kimi Code, OpenCode, Pi, Oh My Pi and Goose, and the costs of other tools (checked: the real
  programs on Linux with a stand-in model)
- Antigravity, Windsurf, Warp, Roo Code and Cursor, and the costs of Factory Droid, Grok Build and Hermes (not verified)
- Full output of commands, and sharing with other people (checked: `node --test`, 88 pass on Linux)
- Telegram messages (checked: `node --test` with a stand-in server. The real Telegram: not verified)
- Rewrite: trial of the checks, sealed checks out of reach, own agent, live page (checked: Claude Code 2.1.358 with a
  stand-in model refused every forbidden read and write; screenshots of the viewer at 390 and 1100 pixels)
- Team in two sizes, with a review and repairs for each step in the larger one (not verified)
- A folder for each agent, and four agents that only report: history-finder, cost-checker, simplifier, slop-checker
  (checked: `node --test`, 89 pass and 1 skipped on Linux; Claude Code 2.1.358 started all seven with a stand-in model)
- Simplifier and slop-checker with the real model (checked: one run each on Windows with 0.13.4; both changed nothing.
  The corrections in 0.13.5: not verified)
- Automatic repair and update of the plugin itself, for the owner of the repository (checked: `node --test` with a
  repository on the same computer). Claude making a real repair by itself (not verified)
- What history-finder and cost-checker find with the real model (not verified)
- Agents work together with the `together` skill, in three routes, and no agent starts by itself any more (checked:
  `node --test`; the sharing route once with the real model on Windows. The other routes and the builder: not verified)
- privacy-checker agent, for before a project is shared, with a search that never prints a secret (checked: `node --test`
  with planted passwords in files, commit messages and deleted files. 0.13.1 with the real model on Windows: found all planted secrets and
  showed none. Loosely written passwords since 0.13.2: only `node --test`)
- The key search does not take Bootstrap's `DATA_API_KEY` for a key (checked: `node --test`)

## In progress

## Next

- See how `init`, `save` and the summaries do with the real model.

## Decisions

<!-- One line each: the choice and the reason, so it is not reopened by accident. -->

The owner asked for: no permission prompts, fixing and reporting every bug, a save after each fix, AI
summaries on from the start, and claude-mem's old memories read in place.

- Restore points are kept in the home folder, not in git or in the project, so they work without git, leave
  the user's history alone and are never published with a site.
- Undo stops when a file changed again later, instead of merging. Losing newer work is worse than asking.
- The plugin allows its own commands and note edits, so nothing stops for a prompt. Undo still asks.
- The four other plugins' ideas are rebuilt small, not copied: no database and no background service.
- What uses the most AI never starts by itself: `team` and `rewrite` ask first. Every part has a switch.
- The phrase search only points things out. Cutting words by rule leaves broken sentences.
- AI summaries make one request for about 25 actions, not one for each, to keep the cost low.
- Agents exist only for what the source plugins do, not for the user's own fields. None starts by
  itself, not even the reviewer: the owner wants them to work together, but only when asked.
- `plugin.json` lists each agent file. Otherwise every Markdown file in an agent's folder becomes an agent.
- Sharing sends notes and summaries only, never messages or the record. It needs a repository other than sync's.
- The output of commands stays on this computer, for 7 days and at most 50 MB for each project.
- The data folder and the environment variables keep the old name `session-memory`, so that nothing is lost.
- Sealed checks are guarded by Claude Code's hooks. A container would need Docker on the user's computer.
- Sync is off until asked for, because the record holds the user's messages. It uses the user's own private
  git repository, not a paid service or a server of ours.
- claude-mem's database is read where it is, not imported. Nothing from it may be
  in this repository, its tests or its notes.
- Search by meaning runs in WebAssembly in the search command itself, so no service or Python is needed.
- Switching off tools and shrinking happen only when asked. Shrinking rewrites working code.
- Claude fixes and reports every bug it finds, but asks before a large or risky fix.
- Notes are saved right after every fix, not only at the end, and without a git commit.

- No comments in the code: the owner asked for it. Only the license notes at the top of `scripts/secrets.mjs` and
  `scripts/summaries.mjs` stay, because the Apache License asks for them.
- Node.js, not Python or bash: `node` can be run directly by a hook on Windows, macOS and Linux.
- `bugs-and-fixes.md`, not `bugs&fixes.md`: `&` has a special meaning in terminals.
- One reminder for each batch of changes, so it never loops.
