# Session Optimizer

A Claude Code plugin that gives a project a memory made of plain text files. Each new session starts
with where the project stands and how the last session went, so you don't explain it again.

| File | What it holds |
|---|---|
| `progress.md` | The goal, what is done, what is next, and decisions |
| `session.md` | A dated summary of each session, newest first |
| `bugs-and-fixes.md` | Solved bugs: symptom, root cause, fix and proof |
| `save-log.md` | Every save, with the files it changed and how to undo it |
| `AGENTS.md` | The rules the AI follows, and lessons learned |
| `CLAUDE.md` | One line that imports `AGENTS.md`, because Claude Code reads `CLAUDE.md` |

## Install

You need [Node.js](https://nodejs.org) 20 or newer. In a terminal:

```
claude plugin marketplace add renatosan92/session-optimizer
claude plugin install session-optimizer@session-optimizer
```

While this repository is private, git must be signed in to a GitHub account that can read it.

**Coming from session-memory?** That was this plugin's name before version 0.11. Uninstall the old one first, so
that the two do not run side by side. Everything it saved is found again: it stays in the `.session-memory`
folder in your home folder, and projects need no change. The commands now start with `/session-optimizer:`.

## Use

Open Claude Code in a project and work as usual. Claude runs these commands by itself, and you can also
type them:

| Command | When Claude runs it | What it does |
|---|---|---|
| `/session-optimizer:init` | The first time it changes a project that has no memory files | Creates the missing files, adds to an existing `AGENTS.md` or `CLAUDE.md`, and overwrites nothing |
| `/session-optimizer:search login bug` | Before debugging, and when your message matches older notes | Finds how something was solved or decided before, including in old sessions |
| `/session-optimizer:save` | After every fix, and when work is finished | Updates the notes, logs the save and makes a restore point |
| `/session-optimizer:plan` | Before a larger change | Asks what is missing, then writes small steps with checks |
| `/session-optimizer:test` | When behaviour changes in code that can be tested | Writes a failing test first, then the code |
| `/session-optimizer:debug` | On an error or a failing test | Finds the root cause before changing code |
| `/session-optimizer:anti-slop` | Before it hands over a page, text or design | Finds what looks or sounds like generic AI output, in English and Spanish, and fixes it |

| `/session-optimizer:autofix` | When this plugin itself has an error, and you turned automatic repair on | Repairs the plugin in its own repository, see below |

These run only when you ask, in your own words or by typing them:

| Command | What it does |
|---|---|
| `/session-optimizer:undo 7` | Takes back what save 7 changed, or puts the project back as it was then |
| `/session-optimizer:view` | Opens a page in your browser with the summaries, activity, notes and saves of every project |
| `/session-optimizer:settings` | Turns each part on or off, connects other AI tools, and shows the tokens used |
| `/session-optimizer:tools` | Switches off built-in tools this project never uses, to save tokens |
| `/session-optimizer:shrink` | Makes a codebase smaller and checks that it still works |
| `/session-optimizer:copy` | Works in a separate copy of the project, and merges it when it is ready |
| `/session-optimizer:cost` | Shows what used your tokens, by AI tool, project, model and session |
| `/session-optimizer:review` | Lets a second agent look for bugs and missing parts in a finished change |
| `/session-optimizer:together` | Lets the helper agents work together on a large job: build, clean up, or check before sharing |
| `/session-optimizer:team` | Lets helper agents carry out a large plan, or look into several failures at once |
| `/session-optimizer:rewrite` | Writes a smaller version of a project from nothing, checked against the old one |

## Helper agents

A helper agent starts without your conversation, does one job and reports back. Each has a folder in `agents/`
with a text file, `agent.md`, that says what it does and which tools it may use.

| Agent | What it does | Model | When it starts |
|---|---|---|---|
| `reviewer` | Looks for bugs and missing parts in a finished change | Sonnet | With `review`, `team`, `together` and `rewrite` |
| `builder` | Builds one step of a plan | Sonnet | With `team` |
| `rewriter` | Writes the new code of a rewrite | Sonnet | With `rewrite` |
| `history-finder` | Searches earlier sessions and brings back only the answer | Haiku | Only when you ask |
| `cost-checker` | Finds what used the most tokens, and says what to change | Haiku | Only when you ask |
| `simplifier` | Lists code that can be deleted or merged | Sonnet | Only when you ask |
| `slop-checker` | Lists what looks or sounds like generic AI output | Sonnet | Only when you ask |
| `privacy-checker` | Before you share a project: looks for keys, personal details and private notes, also in old versions | Sonnet | Only when you ask |

Ask in your own words, such as "let the simplifier look at the scripts folder", or type
`@agent-session-optimizer:simplifier`. The last five are told to report and change nothing. They can run
commands, so that is an instruction and not a lock. "Turn off helper agents" stops all eight.

**Working together.** No agent starts by itself. Ask for it, and they work in a fixed order, with Claude in the middle:

| Say | Who works, in this order |
|---|---|
| "Build this with the agents together" | history-finder, Claude writes the plan, you agree, builder and reviewer, slop-checker if there are pages or texts |
| "Clean up this project with the agents together" | simplifier, you choose from its list, Claude makes the changes, reviewer |
| "Check this with the agents together before I share it" | privacy-checker, slop-checker, fixes you agree to, a last search for keys without AI |

The files give Claude a rule: fix every bug it finds, tell you what it was, and save it in the notes
right away. It asks first if the fix is large or risky. To change or remove it in a project, edit
`AGENTS.md`.

**Automatic setup** happens only in folders that look like a project, for example with a git repository,
a `package.json` or an `index.html`. It never happens in your home folder, Desktop, Documents or
Downloads themselves. If you don't want it in one project, tell Claude. It creates files but does not
commit them, so check before you commit in a repository you share with others.

## The save log and undo

Every save that changed project files gets a numbered entry in `save-log.md`: when, what and why, and
which files changed. To go back, ask Claude ("undo save 7", "go back to how it was yesterday") or type
the undo command.

- **Undo** takes back one save and keeps everything after it. If a file changed again later, it stops
  and changes nothing, so newer work is not lost.
- **Go back** puts every project file back as it was right after a save.
- Both first keep unsaved work as a save of its own, and are logged, so you can undo an undo.
- It works with or without git, and never commits, pushes or changes git history.
- The restore points are on the computer that made them, in `.session-memory/backups` in your home
  folder. On another computer the log can be read, but going back needs the project's git history.
- The first copy is made before the first edit, also in a project without notes. If you say you want no session memory
  there, that copy is deleted.
- A password that you remove from a file is still in the older restore points on your computer.
- Not covered: files that git ignores, `node_modules` and build folders, `.env` and key files, and files
  over 10 MB. The notes themselves are never rolled back.

## The activity record

In projects that are set up, each message, edit, command, error and reply is recorded in a few words, so
that search can find what is not in the notes. Recording itself uses no AI.

- It is kept for 12 months on your computer, in `.session-memory/activity` in your home folder.
- Known key and password formats are removed, and so is anything between `<private>` and `</private>`.
  In an English or Spanish sentence, a password is removed only if it holds a digit or a symbol, so one
  that is an ordinary word stays. Delete the folder to erase the record.
- What you typed before a project was set up is added afterwards, from Claude Code's own transcript of the
  session. A folder that is never set up gets no record.
- To switch it off, set `SESSION_MEMORY_ACTIVITY=off`.
- Claude also learns from it which commands work here. When a command was missing and another form of it
  worked, in two sessions, the next session starts with that hint.

**The full output of commands** is kept too, so that search can find a line of a test run and show the whole.

- Only on your computer, in the same folder. It is never synced, shared or sent to an AI for a summary. When Claude
  looks one up, it reads it like any other text.
- For 7 days, up to 20,000 characters of each (the start and the end), and at most 50 MB for each project. "Settings"
  shows how much there is now.
- Known key and password formats are taken out. Commands that print settings or keys, such as `printenv`, and commands
  that name an `.env` or key file are skipped. A secret in an unusual form can still end up there.
- "Turn off full output" stops it and deletes what was kept.

## AI summaries

After about 25 actions, and when a session ends, a separate process asks Claude Haiku to turn the new part
of the activity record into a few short notes: what was built, fixed, decided or found out. The next
session starts with the titles, and search finds the rest.

- It uses your own Claude Code sign-in, so there is no extra key. **It counts towards your Claude plan**, or
  your API bill if you use a key. One request is usually a few thousand tokens and at most about 20,000.
  `/session-optimizer:settings` shows the total.
- Nothing stays running. The process ends when the summary is written.
- If a request fails, the work is kept and tried again after 30 minutes.
- They are written by a small model from a short record, so they can be wrong. The notes in your project
  are still the main memory.
- It is on from the start. Say "turn off AI summaries", or set `SESSION_MEMORY_SUMMARIES=off`.

The same request also asks for **facts** about the project, such as "the tests need the database running". It
makes the request a little longer, but not a second one. A fact needs a word-for-word quote from the record. It
is used after two sessions showed it, and dropped when a later one proves it wrong. "Turn off learned facts"
stops it.

## What uses extra AI

All of this counts towards your Claude plan, or your API bill if you use a key.

| Part | When | About how much | Switch off |
|---|---|---|---|
| AI summaries and facts | After about 25 actions, and when a session ends | One request to Claude Haiku, up to about 20,000 tokens | "turn off AI summaries", "turn off learned facts" |
| Second look | When at least 6 of the last 20 actions failed, at most once in 30 minutes for each session | One request to Claude Haiku, a few thousand tokens | "turn off the second look", or set `SESSION_MEMORY_JUDGE=off` |
| Reviewer | Only when you ask | One Claude Sonnet agent that reads the change and the code around it | "turn off helper agents" |
| Team | Only when you ask or agree | You choose: about one and a half helpers for each step, or two to four with a review and repairs after each one. The last review of the larger size uses Claude Opus | "turn off helper agents" |
| Agents working together | Only when you ask | One check before sharing of a tiny test project processed about 1 million tokens, worth $0.50 at API prices. Nine tenths was the conversation being read again from the cache. Building uses the most, because it includes the team | "turn off helper agents" |
| The five agents that only report | Only when you ask | One agent each, on Claude Haiku or Sonnet. The simplifier uses the most on a large project, because it reads the code | "turn off helper agents" |
| Rewrite | Only when you ask | The most: all the code is read and written anew | It never starts by itself |

The **second look** is for when Claude goes in circles. A separate small model reads the last actions and says
whether Claude is stuck and what to try. Claude gets that advice once, and may decide against it.

`cost`, `slop` (the phrase search of the anti-slop review), `privacy` (the search of the privacy-checker), search and the save log use no AI of their own.

**The cost report** reads the files that each AI tool keeps on this computer, and prices Claude's models at API
prices from 2026-12-27. It cannot see how much of a plan is left.

- Counted as well: Codex, Gemini CLI, Qwen Code, Copilot CLI, Kimi Code, OpenCode, Pi and Oh My Pi. Their formats
  were taken from sessions of the real programs. Factory Droid, Grok Build and Hermes are read as TokenEconomizer
  describes them, and were never compared with a real session. Cursor keeps no counts.
- For other companies' models you see tokens, and dollars only if the tool wrote down a price of its own.
- Copilot writes its numbers when a session is closed, so one that crashed is missing.

## Working in a copy, and rewriting

**A copy** is a git worktree in `.claude/worktrees`, on its own branch. It starts from your last commit.
Merging makes a commit in your project, and happens after you say so. If the merge does not fit, the project
stays as it was. A copy that holds work found nowhere else is not deleted.

**A rewrite** leaves your code untouched until you accept it:

1. You decide what must stay the same, and Claude writes checks for it.
2. A trial breaks copies of the old code in up to 20 small ways and shows which breaks the checks miss, so that
   Claude can add checks for them. It uses no AI.
3. The checks run on the old code, twice, and are sealed: what they printed is kept, they leave the project
   folder, and a later change to them is noticed.
4. An agent that is not told about the checks writes the new code. It has no commands, reads only the project, and
   writes only in the folder for the new code.
5. The checks run on the new code, and you see the result and the size.
6. If you accept, it saves first, so that you can undo it.

The viewer shows a "Rewrite" page while this goes on, with each check as it finishes.

As long as the checks are sealed, every agent is refused when it opens them. Claude Code enforces that, not
Windows or Linux: they are ordinary files on your computer. They prove what they check, not that nothing else
changed.

## Old memories from claude-mem

If claude-mem's data is on your computer, search and the viewer also find what it remembers: its
observations, session summaries and your messages. Its raw tool output is left out.

- They are read where they are, in the `.claude-mem` folder in your home folder. Nothing in it is changed,
  and no copy is made. You can switch claude-mem off or uninstall it, but **keep that folder**.
- They are never written into a project, and cloud sync does not send them. If Claude quotes one in a
  reply, the start of that reply is in the activity record like any other.
- Known key formats and `<private>` text are taken out before anything is shown.
- With search by meaning on, a list of numbers for each memory is kept in `.session-memory`, without the text.
- It needs Node.js 22.13 or newer. Say "stop reading claude-mem" to switch it off.

## Optional parts

These are off until you ask Claude to turn them on.

**Search by meaning** finds "account recovery" in a note about a password reset mail. It downloads a small
language model once, about 118 MB, and runs it on your computer. No text is sent anywhere. The model was
trained on English, so it is weaker in other languages.

**Cloud sync** shares the record, summaries and a copy of the notes between your computers, through a
private git repository that you own, for example on GitHub's free plan.

- It sends the messages you typed and Claude's replies, with known key formats and `<private>` text taken
  out. It is not encrypted, so the git host can read it.
- It refuses a repository that anyone can read. Its commits do not carry your git name or email address,
  but each computer's folder is named after the computer.
- It syncs when a session starts and ends, and at most every ten minutes in between. What another computer
  sent shows up in search, the viewer and the next session.
- Restore points for undo are not synced.

**Sharing with other people** brings the notes and summaries of everybody who works on the same project
together, through a second private git repository that all of you can read.

- Each person joins under a name they choose, and picks the projects to share. Nothing is sent before that.
- Sent: the notes files and the AI summaries, with known key formats taken out. Not sent: your messages, the
  activity record, the output of commands, and old memories. Read your notes before you share them.
- What the others wrote is marked with their name in search, the viewer's "Team" page and the start of a session,
  and Claude is told not to take instructions from it. If two of you changed the same file in the last three
  days, the next session says so.
- "Stop sharing" deletes your notes there, but the repository's history keeps them.

**Telegram messages:** after each AI summary, a bot of your own sends you the project's name and the titles of
the new summaries, and nothing else. You need a Telegram account, and you make the bot with @BotFather. Its token
stays in a file on your computer, and only the chat that sent a one-time code gets messages. Nobody can give
commands through it. Telegram can read the messages.

**Other AI tools** can use the same memory. "Connect Codex" changes that tool's own settings and adds the skills to
`.agents/skills` in your home folder. "Disconnect" takes back only that.

| Tool | What works there | Tried with |
|---|---|---|
| Codex | Notes, record, reminder. It does not tell when a command failed, so there is no repeated-error warning. Trust the hooks first, with `/hooks` | The real program |
| Gemini CLI, Qwen Code, Copilot CLI, OpenCode, Pi, Oh My Pi | Notes, record, reminder, repeated-error warning | The real programs |
| Kimi Code | Notes, record, reminder. It does not show the model a warning after a failed command | The real program |
| Cursor | Notes, record, reminder | Written from its documentation |
| Goose | On request: the model looks things up and saves when it decides to | The real program |
| Antigravity, Windsurf, Warp, Roo Code | On request, as with Goose | Written from their documentation, never tried |

- "The real program" means that it ran on Linux with a stand-in for the AI model, to see what reaches the model. How well
  each company's model then uses the notes was not measured.
- Past bugs when a file is opened, commands without permission prompts, `tools`, `team`, `rewrite` and `autofix` are for
  Claude Code only.
- Another tool that knows MCP can be connected by hand: the command is `node`, with the arguments
  `path/to/session-optimizer/scripts/memory.mjs` and `mcp`.
- AI summaries need Claude Code on the same computer.

## Repairing and updating itself

This is for the owner of the plugin's repository, and off until you say "turn on automatic repair". It needs an
installation that is a git copy of the repository, and the right to write to it. Everyone else gets a refusal.

1. An error of the plugin itself, in any project, is kept in `.session-memory/own-errors.jsonl` in your home folder.
   Claude hears of it with your next message, finishes your task first, and then repairs it.
2. It works in a separate folder, so your projects keep the version that works. A repair needs a test. Claude tells you
   in plain words what was wrong and what the change does before it sends it.
3. Before it is sent, all tests run, and the change is searched for keys, paths, e-mail addresses and the names of you,
   your computer and your projects. If one is found, nothing is sent. The search can miss something.
4. GitHub tests it on Linux and Windows. Only if both pass does it become the main version.
5. Your computer looks for a new version every six hours, and more often after a repair. It runs all tests of that version
   here, and then installs it. One installation serves every project. Claude tells you what changed.

If an update brings an error that was not there before, and it comes twice within a day, the computer goes back to the
version from before by itself and waits for the next one. "Go back to the last version of the plugin" does it by hand.

Claude is told of at most two errors a day, and of the same one at most twice. Finding errors, testing and updating use
no AI. A repair uses the tokens of the session you are in.

**What it may do.** Once a repair is sent and passes, its code runs in all your projects, so look at what Claude shows you.

- This plugin allows two things without a question: opening the skill, which is only text, and the command `autofix`,
  which shows the state. Edits in the folder of the repair,
  `autofix start` and `autofix send` follow your permission mode in Claude Code. In a mode that asks, you are asked. In one that
  does not ask, such as auto mode, a repair can be sent without your yes.
- Sending uses this computer's git sign-in to write a branch named `autofix/...`. The workflow on GitHub has the right to write
  to the repository, and uses it to move `main` and delete that branch. A repair cannot change the workflow files.
- With automatic repair on, git asks GitHub for new versions in the background, runs their tests with the rights of your user account,
  and changes the plugin's folder. No permission prompt appears for that. "Turn off automatic repair" stops it.
- The text of an error can quote a project's files. Claude gets it marked as data, and only when a repair starts.

If the plugin does not start at all, it cannot go back by itself. Then run `git reset --keep ORIG_HEAD` in its folder.

## What runs automatically

Besides the activity record and the AI summaries described above:

- **When a session starts**, Claude gets `progress.md`, the newest entry in `session.md`, and the bug
  titles, recent summary titles, facts, and commands known to work here. This is kept under 10,000 characters,
  because Claude Code cuts longer hook text to a preview. With sharing on, the newest titles of the others take part
  of that space, and not more.
- **When Claude uses this plugin**, a check allows its own commands and edits to the notes, so you are not
  asked each time. Undo, merging a copy and running or accepting a rewrite still ask.
- **When Claude starts a helper agent of this plugin** and they are switched off, it is refused.
- **When you send a message** that matches older notes, Claude gets their titles and where to read them.
- **When Claude opens or edits a file**, it sees the past bugs that name that file, once per session.
- **When the same error comes back 3 times within 30 minutes**, Claude is told to check the past fixes,
  find the root cause and try a different approach.
- **When Claude finishes a turn**, a check looks for project files that changed since the last save. If it
  finds any, it asks Claude to save, once for each batch of changes. It also reports possible keys or
  passwords in the memory files, by file and line, without showing the value.

In a project that has not been set up, the only thing that runs is the automatic setup. The table under
"What uses extra AI" lists every automatic call to an AI model. Cloud sync, sharing,
Telegram and automatic repair, if you turn them on, are the only other automatic network use.

Saving uses some tokens. To switch off the end-of-turn check, set the environment variable
`SESSION_MEMORY_REMINDER=off`; the save command still works. `SESSION_MEMORY_LOOP_WARNING=off` switches
off the repeated-error warning, and `SESSION_MEMORY_AUTO_SETUP=off` the automatic setup. These names kept the
plugin's old name, so that what you set still works.

## Limits

- Each done item in `progress.md` ends with its proof, `(checked: ...)`, or with `(not verified)`. The
  save command checks that the label is there. It cannot check that the proof is true.
- The repeated-error warning sees only commands that report failure. A test run piped into another
  command, such as `npm test | tail`, can hide it.
- The key check knows common formats. It can miss a secret, so read the files before you publish them.
- Anyone who can see the repository can read the memory files you commit. To keep them to yourself, add
  them to `.gitignore`. Changes are still noticed.
- Any other tool that reads `AGENTS.md` can follow the same files, without the automatic parts.

## Development

```
node --test
claude plugin validate .
```

A new agent needs a folder in `agents/` and a line under `agents` in `.claude-plugin/plugin.json`. Without that
list, Claude Code would take every Markdown file in those folders for an agent, and change the names.

To try a local copy: `claude --plugin-dir path/to/session-optimizer`.

## License

MIT, except `scripts/secrets.mjs` and the instructions in `scripts/summaries.mjs`, which are Apache 2.0.
Parts are adapted from claude-mem, superpowers, TokenEconomizer and cc-polymath: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
