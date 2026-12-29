# Sessions

<!-- Newest entry first. Only the newest is loaded at the start of a session.
     Keep the last 10 here and move older ones to session-archive.md.

## YYYY-MM-DD: what this session was about

**Done:** what changed, and how it was checked.
**State now:** what works, and what is broken with its exact error.
**Tried and failed:** each approach, and why it did not work.
**Next:** the first concrete step, with the file or command.
**Files:** the ones that matter for the next step.
-->

## 2026-12-29: the repository is public, and a false alarm about Bootstrap

**Done:** the repository is public. `privacy` took Bootstrap's `DATA_API_KEY` for a
key. 0.15.6 corrects that. The README no longer says that the repository is private.
**State now:** `node --test` passes on Linux.
**Next:** everything that is pushed is public at once, so check it for private details first.
**Files:** `scripts/secrets.mjs`, `tests/memory.test.mjs`, `README.md`.

## 2026-12-27: the comments are out of the code

**Done:** 0.15.5 removes the comments from the scripts, bridges, tests, viewer and workflow. A comparison of the parsed code
before and after shows that only comments changed. The license notes in `scripts/secrets.mjs` and `scripts/summaries.mjs`
stay. The formats in the comments of the notes files stay too, because the plugin uses them.
**State now:** `node --test` passes on Linux, 107 of 107.
**Next:** write no comments in new code.
**Files:** `scripts/`, `bridge/`, `tests/`, `viewer/index.html`, `.github/workflows/test.yml`.

## 2026-12-27: the plugin repairs and updates itself

**Done:** 0.15.0 adds `scripts/autofix.mjs` and the skill `autofix`. Errors of the plugin itself are kept, Claude repairs them
in a separate git worktree, and `autofix send` tests, searches for private details and pushes to a branch `autofix/...`. The job
`land` in the workflow moves `main` after the tests on Linux and Windows. Each computer that turned it on tests a new version
before it installs it, and goes back if that brings a new error. 0.15.1 takes away the permissions it gave without saying
so, and has Claude show each repair before it is sent.
**State now:** off from the start. `autofix on` needs the right to write to the repository.
**Next:** turn it on where the plugin runs, then watch the first real repair.
**Files:** `scripts/autofix.mjs`, `scripts/hooks.mjs`, `skills/autofix/SKILL.md`, `.github/workflows/test.yml`, `tests/autofix.test.mjs`.

## 2026-12-27: the agents work together, only when asked

**Done:** 0.14.0. The new skill `together` has three routes: build, clean up, and check before sharing. It uses the
`plan`, `team`, `shrink` and `review` skills instead of repeating them. `plan` no longer starts the reviewer by itself.
It says in one line that a review is possible.
0.15.3 corrects the clean-up route, which skipped the list of what must stay, and what the first real run of the sharing
route showed: see `bugs-and-fixes.md`.
**State now:** `node --test` passes on Linux. The sharing route ran once with the real model, before these corrections.
**Next:** ask the owner before the first real run. Checking before sharing is the smallest route, building the largest.
**Files:** `skills/together/SKILL.md`, `skills/plan/SKILL.md`, `skills/review/SKILL.md`, `README.md`.

## 2026-12-27: an agent that checks a project before it is shared

**Done:** 0.13.0 added the agent `privacy-checker`: it looks for keys, personal details and private notes in the files
and in the git history. A run with the real model on Windows showed that its searches could print a password. 0.13.1
replaces them with `scripts/privacy.mjs`, which prints places and kinds only, and passed the same run. 0.13.2 adds
`scripts/loose.mjs` for passwords in tables, on the next line and in other loose forms, and 0.13.3 makes
it hide fewer harmless lines. 0.13.4 also hides a value below a longer line that names it.
0.13.5 corrects the simplifier and the slop-checker after their first runs with the real model.
**State now:** tests pass on Linux.
**Next:** on Windows, run `node --test`, then the agent once more on a practice project with made-up passwords.
**Files:** `agents/privacy-checker/agent.md`, `scripts/privacy.mjs`, `scripts/loose.mjs`, `scripts/hooks.mjs`, `tests/memory.test.mjs`.

## 2026-12-27: a folder for each agent, and four agents that only report

**Done:** 0.12.0. `reviewer`, `builder` and `rewriter` moved to `agents/<name>/agent.md` and kept their names. New:
`history-finder`, `cost-checker`, `simplifier` and `slop-checker`. Three of them load an existing skill, so its text
is not copied. A test compares the folders, the list in `plugin.json` and the names that the skills use.
**State now:** tests pass on Linux, and Claude Code starts all seven with a stand-in model.
**Next:** on Windows, run `node --test`, then ask for each new agent once with the real model.
**Files:** `agents/`, `.claude-plugin/plugin.json`, `README.md`, `tests/memory.test.mjs`.

## 2026-12-27: renamed to Session Optimizer, and what was still different from the other plugins

**Done:** 0.11.0. The plugin, its commands and the repository have a new name. Added: seven more AI tools with a
tried connection and four untried, an MCP server for them, costs of other tools, the full output of commands,
sharing with other people, Telegram messages, a trial for the checks of a rewrite, a guard that keeps them sealed, a
live page for it, and the complete teamwork with a review after each step. All tests pass on Linux.
**State now:** works in tests and with stand-ins for the models and for Telegram.
**Next:** on Windows, switch from the old plugin name, run `node --test`, then try the parts marked "not verified".
**Files:** `scripts/usage.mjs`, `scripts/translate.mjs`, `scripts/share.mjs`, `scripts/telegram.mjs`, `scripts/results.mjs`, `scripts/guard.mjs`, `skills/team/SKILL.md`.

## 2026-12-26: from the first version to 0.10.1

**Done:** built the plugin, then added in this order: search and past bugs by file, automatic commands, the
save log with undo, the activity record and the plan, test, debug and shrink skills, AI summaries, search by
meaning, the viewer, sync, other AI tools, and claude-mem's old memories. Fixed the bugs in
`bugs-and-fixes.md`. Last, an anti-slop review: `memory.mjs` was split into `hooks.mjs`, `setup.mjs`,
`search.mjs` and `background.mjs`, and the viewer and the texts were made plainer. In
0.9.4 the first message of a new project is recorded too. 0.10.0 adds
what was left of the other plugins: helper agents, work copies, cost report, learned facts, a second look when
Claude is stuck, a rewrite with sealed checks, and an anti-slop review. The reviewer, cost report,
settings and anti-slop review work with the real model. All tests pass on Linux.
**State now:** works in tests and with a scripted stand-in for the model. What the real model does with the
skills has not been checked.
**Next:** run `/session-memory:init` in a project with the real model, work, then read what `save` wrote.
**Files:** `scripts/rewrite.mjs`, `scripts/judge.mjs`, `scripts/hooks.mjs`, `scripts/memory.mjs`, `scripts/setup.mjs`, `skills/save/SKILL.md`.
