# Bugs and fixes

<!-- Newest first. The titles are loaded at the start of every session, so put the
     symptom in the title.

## YYYY-MM-DD: the symptom, in a few words

**Symptom:** what was seen, with the exact error.
**Root cause:** why it happened.
**Fix:** what changed.
**Files:** their paths, such as src/auth.ts. This entry is shown when one of them is opened.
**Proof:** the command or check that showed it works.
**Seen:** 1
-->

## 2026-12-29: Bootstrap's code is reported as a leaked key

**Symptom:** `privacy` on a website that uses Bootstrap listed "token or secret" in `bootstrap.js` in the git history.
**Root cause:** `DATA_API_KEY = '.data-api'` has the name of a key. Its value is a selector, which was not on the list of harmless values.
**Fix:** a value of a dot and lower-case words only is not reported for names that end in `_token`, `_secret` or `_api_key`.
**Files:** scripts/secrets.mjs
**Proof:** `node --test`, with that line in the test of harmless text. It fails without the fix.
**Seen:** 1

## 2026-12-27: the news of an update lists merges, and private-looking files go unmentioned

**Symptom:** after an update, "Merge remote-tracking branch" was listed three times. The privacy-checker did not say that it had
not opened a private-looking file, such as a table of invoices.
**Root cause:** the news took the last five commits of any kind. The agent was told to name unread files from two lists, and
private-looking files are in a third.
**Fix:** merges are left out, because the commits they bring in are listed. The agent names those files under "Not checked".
**Files:** scripts/autofix.mjs, agents/privacy-checker/agent.md
**Proof:** `node --test`, "the news of an update names the changes, and not the merges". The agent: not run again with the real model.
**Seen:** 1

## 2026-12-27: after going back a version, the plugin still announces the update

**Symptom:** after `autofix back`, Claude would say that the new version is installed, and say it twice after another update.
`autofix update` said that the newest version did not work, although the user chose to go back.
**Root cause:** going back did not touch the news that waits for the next message, and only the version to skip was kept, not why.
**Fix:** going back removes that news, and the reason is kept with the version.
**Files:** scripts/autofix.mjs
**Proof:** `node --test`, "a version that fails its tests here is not installed" and "an update that brings a new error is taken back".
**Seen:** 1

## 2026-12-27: checking before sharing missed a customer file, and opened a file with a password

**Symptom:** in the first run with the real model, on an invented project, the privacy-checker did not mention a committed
text file about customers, and said that no private file was there. To remove a password, Claude opened the file, so the
password reached the AI and the session's record. The slop-checker opened the customer file. Commands that began with
`cd` were refused, Claude tried to set up notes nobody wanted, and the cost was never shown.
**Root cause:** the search knew files by name patterns only, and did not say which ones it had not judged. The rule about
secrets was in the agent's instructions, not in the route that the main Claude follows. The last step stood outside the
routes.
**Fix:** `privacy` lists the texts and data it cannot judge, those with names about people or money first, and the agent
reads them or names them as unread. The route says what must not be opened, and how a password is removed without that.
It also covers projects without notes, commands without `cd`, and the cost as a last step.
**Files:** scripts/privacy.mjs, agents/privacy-checker/agent.md, agents/slop-checker/agent.md, skills/together/SKILL.md
**Proof:** `node --test`, "the privacy search names the files that somebody has to read". The instructions: not tried
again with the real model.
**Seen:** 1

## 2026-12-27: a copy of the project stays after the user says no to session memory

**Symptom:** the first edit in a project without notes makes a restore point in the home folder. It stayed after `skip`,
with everything that was in the files, also a password.
**Root cause:** the copy is made in case the setup follows, and nothing removed it if it did not.
**Fix:** `skip` deletes it if the project has no real saves.
**Files:** scripts/setup.mjs, scripts/saves.mjs
**Proof:** `node --test`, "a project that is skipped keeps no copy, but real saves stay".
**Seen:** 1

## 2026-12-27: the author of a rewrite is not held back in the desktop app

**Symptom:** the desktop app lists agents with the name twice, as in `session-optimizer:rewriter:rewriter`. The guard knew
only the single name, so it would not have limited that agent. Found by reading, before any such run.
**Root cause:** the pattern in `guard.mjs` was exact.
**Fix:** it accepts both forms.
**Files:** scripts/guard.mjs
**Proof:** `node --test`, in the test of the rewrite.
**Seen:** 1

## 2026-12-27: cleaning up with the agents together skips the list of what must stay

**Symptom:** the `together` skill sent Claude to step 3 of `shrink`, which works on a list that only step 2 makes. Code
could change without checks on its behaviour. It also asked for a size before that nobody measured, and called the cost
of the whole last day "what the agents used today".
**Root cause:** the simplifier's list of what can go was taken for the list of what must stay.
**Fix:** the route starts at step 2 of `shrink`, measures the size first, and says what the cost number covers.
**Files:** skills/together/SKILL.md, skills/shrink/SKILL.md
**Proof:** read against `skills/shrink/SKILL.md` and `scripts/cost.mjs`. Not tried with the real model.

## 2026-12-27: automatic repair allowed edits without asking, and did not say so

**Symptom:** with `autofix on`, every edit in the folder of a repair and `autofix start` were allowed without a prompt, and
neither the README nor the skill said it. The text of an error, which can quote any file, came with the user's message.
**Root cause:** the allowance for this plugin's own notes was extended to code. That code is installed for every project once
its tests pass, so nobody had to look at it.
**Fix:** only `autofix`, which shows the state, is allowed. Claude shows the repair before it sends it. The text of an error is
printed only by `autofix start`, quoted and marked as data. The README lists every permission.
**Files:** scripts/hooks.mjs, scripts/autofix.mjs, skills/autofix/SKILL.md
**Proof:** `node --test`, "the plugin gives no permission for a repair" and "the text of an error reaches Claude only as marked data".
**Seen:** 1

## 2026-12-27: the simplifier and the slop-checker claim things they did not check

**Symptom:** with the real model, the simplifier called a function wrong without running it, although it worked. The
slop-checker wrote that a claim had no source, while a facts file beside the page had it, and its better versions added
facts nobody gave. It listed findings twice. The simplifier's first command was refused, because it began with `cd`.
**Root cause:** the instructions asked for proof only for unused code. The slop-checker was told to review exactly the
files it was given, and nothing told it to look for sources. The simplifier's command had no note to run it alone.
**Fix:** both must run or search before they claim something, and say what they searched for. Missing facts become a gap
such as [price]. Each finding goes in one section.
**Files:** agents/simplifier/agent.md, agents/slop-checker/agent.md
**Proof:** none yet: instructions can only be checked by another run with the real model.
**Seen:** 1

## 2026-12-27: the privacy search misses passwords that are written loosely, and deploy.env

**Symptom:** 13 of 29 invented lines, such as a password in a table or on the line below its name, were neither listed nor
hidden. A deleted `deploy.env` was not among the private-looking files.
**Root cause:** the patterns in `secrets.mjs` need the name, a colon or "=", and the value side by side on one line. They
are strict because the key check must not raise false alarms. The file names had to start with `.env`.
**Fix:** `scripts/loose.mjs` knows how people write passwords in notes, and is used only for the privacy search. What it
finds is listed as possible, by file, and `privacy read` hides every line that mentions a password and what follows it.
Any name that ends in `.env` counts, and other deleted files are listed too.
The first version hid the whole paragraph after any sentence that mentions a password, so the agent could not see
personal details there. Now a name must end the line or have a sign after it, and only the next line and short or mixed
ones below it are hidden. The output names the hidden lines, and the agent reports them. Simple values, such as
"DB_PASS=" with an ordinary word, are listed too.
That in turn showed a value below "The password for the router is". One word, or a mixed one, below any line that names a
password is now hidden, and a list below a title is hidden past its empty lines.
**Files:** scripts/loose.mjs, scripts/privacy.mjs
**Proof:** `node --test`, "a password that is written loosely in notes is listed and hidden".
**Seen:** 3

## 2026-12-27: the privacy-checker shows a password to the AI, and misses one in the history

**Symptom:** the password in a database address was printed as part of an e-mail address, and one in a notes file was
read along with the file. Without approvals, the search of the history was refused. A password in a deleted file was
found only if the file's name gave it away.
**Root cause:** the agent put its own searches together from `git grep`, `git log` and Read. Those print what they find,
do not know the patterns in `secrets.mjs`, and need a permission for each variation.
**Fix:** `memory.mjs privacy` searches the files and every commit, and prints places and kinds only.
`memory.mjs privacy read <file>` hides lines that may hold a password. The agent has no other way to read files than
the shell, and is told to use only these two commands, which run without a permission prompt.
**Files:** scripts/privacy.mjs, agents/privacy-checker/agent.md, scripts/hooks.mjs
**Proof:** `node --test`, "the privacy search finds secrets in files and in the history, and never prints one".
**Seen:** 1

## 2026-12-27: in the evening, search shows the same command under two dates

**Symptom:** "2026-12-26 21:26 ran: ..." and "2026-12-27 ..." for the output of that command.
**Root cause:** times are kept in UTC. Only the activity record turned them into local time; command output, summaries,
old memories, team notes and the cost report cut the date out of the UTC text.
**Fix:** `localTime` and `localDate` in `project.mjs`, used wherever a time is shown.
**Files:** scripts/project.mjs, scripts/results.mjs, scripts/search.mjs, scripts/summaries.mjs, scripts/hooks.mjs
**Proof:** `node --test`, "times are shown on the clock of this computer".
**Seen:** 1

## 2026-12-27: a project from before the rename still says "Written by the session-memory plugin"

**Symptom:** the old name stayed in `AGENTS.md` and at the top of `save-log.md`, also after `init`.
**Root cause:** `init` never changes rules that are already there, and a save only renamed the undo commands.
**Fix:** `init` and each save put the new name in the sentences this plugin wrote, and change nothing else. The marker
`session-memory:start` stays, because it is how the rules are recognised.
The first fix missed the automatic save at session start, because it renamed in `log`, which that save does not
use. `save-log.md` is now renamed in `writeLog`, which every kind of save goes through.
**Files:** scripts/saves.mjs, scripts/setup.mjs
**Proof:** `node --test`, "what the plugin wrote under its old name".
**Seen:** 2

## 2026-12-27: the repeated-error warning stays silent in Copilot CLI and Oh My Pi

**Symptom:** the same missing command failed three times, and the model got no warning.
**Root cause:** both add something to the error that changes each time, `<shellId: 0` and `[took 1.40s]`, so the three
errors looked different.
**Fix:** these two are left out before errors are compared.
**Files:** scripts/hooks.mjs
**Proof:** three failures in the real programs, and `node --test`, "events of Qwen, Copilot and Kimi".
**Seen:** 1

## 2026-12-27: the save reminder does not reach the model in Kimi Code

**Symptom:** files changed, the turn ended, and nothing was said. Found before release.
**Root cause:** Kimi Code does not know `"decision": "block"`. It wants `permissionDecision: "deny"` also when a turn ends.
**Fix:** the answer is written in that form.
**Files:** scripts/translate.mjs
**Proof:** the reminder arrived in the real program, in its window.
**Seen:** 1

## 2026-12-27: the activity record says that the user asked something they never typed

**Symptom:** "user asked: <task-notification>" after a helper agent had finished.
**Root cause:** Claude Code reports a finished agent as a message of the user, and the hook recorded every message.
**Fix:** messages that Claude Code writes itself are left out, as they already were for earlier messages.
**Files:** scripts/hooks.mjs, scripts/activity.mjs
**Proof:** `node --test`, "what Claude Code writes as a message".
**Seen:** 1

## 2026-12-27: a test fails on Windows with EPERM, and leaves a temporary folder behind

**Symptom:** "errors that differ ... give no warning" could not delete its folder on a computer with Claude Code.
**Root cause:** the test reports enough failures to start the second look, and that started the real `claude` in
the background, in the test's folder. Where Claude Code is not installed, as in GitHub Actions, nothing showed.
**Fix:** `SESSION_MEMORY_JUDGE=off` switches the second look off, and the tests set it. In every test a stand-in
comes before the real `claude`, and the test fails if it is started unexpectedly.
**Files:** tests/memory.test.mjs, scripts/judge.mjs
**Proof:** `node --test`. With the switch taken out, that test fails.
**Seen:** 1

## 2026-12-27: Claude is asked for permission to run the anti-slop phrase search

**Symptom:** `slop` was refused when Claude put `cd` before it or used single quotes, which cost extra turns.
**Root cause:** only the plain form and double quotes were allowed, and the skill did not say to keep to it.
**Fix:** single quotes are allowed, and the skill says to run it alone. Chained commands still ask.
**Files:** scripts/hooks.mjs, skills/anti-slop/SKILL.md
**Proof:** `node --test`, "commands that run or replace code still ask".
**Seen:** 1

## 2026-12-27: a sealed check cannot be found when the project path has a space

**Symptom:** `rewrite seal` said that a check fails on the original, with `MODULE_NOT_FOUND`. Found before release.
**Root cause:** the folder was put into the shell command without quotes, so the path was cut at the space.
**Fix:** `{checks}` and what follows it is put in quotes.
**Files:** scripts/rewrite.mjs
**Proof:** `node --test`, "a rewrite replaces the code": the test projects are in a folder with a space.
**Seen:** 1

## 2026-12-26: the first message in a new project is not in the activity record

**Symptom:** the record of a new project began after the setup, so it missed what the user had asked for.
**Root cause:** a message is recorded when it is sent, but the project is set up only while Claude answers it.
Nothing is recorded before the setup, so that other folders leave no trace.
**Fix:** at the end of the turn, what the user typed before the setup is added from Claude Code's transcript.
**Files:** scripts/activity.mjs, scripts/hooks.mjs
**Proof:** `node --test`, "the message that led to the setup", and two Claude Code sessions with a stand-in model.
**Seen:** 1

## 2026-12-26: the viewer says it has stopped when it has not

**Symptom:** any error, such as a search that failed, was shown as "The viewer has stopped".
**Root cause:** the page treated every failed request as a lost connection and dropped the reason.
**Fix:** it shows the reason the viewer gave, and "has stopped" only when there is no answer.
**Files:** viewer/index.html
**Proof:** in a browser, once with a failing search and once with the viewer stopped.
**Seen:** 1

## 2026-12-26: a price level and a test pass hidden as if they were passwords

**Symptom:** a key price level in Spanish, a round of tests and words that contain "pass" were shown with `[password or key]`.
**Root cause:** "clave" and "pass" counted as a password name everywhere, also inside or after other words.
**Fix:** not after words that give them another meaning, not inside a longer word, and after "clave"
or "pass" alone a price, range or score stays. In doubt it is still hidden.
**Files:** scripts/secrets.mjs
**Proof:** `node --test`, "redact and the check leave ordinary text alone" and "redact hides many key formats".
**Seen:** 1

## 2026-12-26: some keys and passwords were not hidden

**Symptom:** 12 of 22 made-up secrets were shown, such as `api_key=...`, a Spanish password line and a Telegram bot token.
**Root cause:** `redact` used the strict patterns of the warning, which avoid false alarms. They knew few
formats, needed a prefix such as `my_token`, and knew only English. A long line was also cut before it was
checked, so half a key could stay.
**Fix:** more formats, Spanish names, and rules for sentences and commands that only hide and never warn.
Lines are checked before they are cut. What older versions saved is cleaned once at the next start.
**Files:** scripts/secrets.mjs, scripts/activity.mjs
**Proof:** `node --test`, "redact hides many key formats" and "keys that an older version saved".
**Seen:** 1

## 2026-12-26: on Windows the open viewer locked the project folder

**Symptom:** the folder could not be moved or deleted while the viewer or a summary ran: "EBUSY: resource busy".
**Root cause:** those processes were started in the project folder, and Windows locks the folder a process runs in.
**Fix:** they run in `~/.session-memory`.
**Files:** scripts/project.mjs, scripts/viewer.mjs
**Proof:** the viewer test moves the folder on Windows (GitHub Actions).
**Seen:** 1

## 2026-12-26: the first save on a computer says nothing changed

**Symptom:** `log` printed "No project files changed since the last save" after a lot of work.
**Root cause:** with no earlier restore point there is nothing to compare with, and the message did not say so.
**Fix:** it now says that the project became restore point 0. Otherwise it names the last save.
**Files:** scripts/memory.mjs
**Proof:** `node --test`, "the first save on a computer says that it is the starting point".
**Seen:** 1

## 2026-12-26: a different program learned as the command that works

**Symptom:** `python a.py` failing and then `cat a.py` would teach "`python` failed here, `cat` worked".
**Root cause:** any command with the same arguments counted as a repair.
**Fix:** the two program names must be alike, such as `python` and `python3`.
**Files:** scripts/learn.mjs
**Proof:** `node --test`, "commands that work are learned from two sessions".
**Seen:** 1

## 2026-12-26: Claude Code asked permission for every automatic command

**Symptom:** "This command requires approval" for the skills and their script, so nothing was automatic.
**Root cause:** Claude Code asks before it runs a script, and `allowed-tools` in a skill makes the skill ask too.
**Fix:** a hook allows exactly this plugin's own commands and edits to the notes.
**Files:** scripts/hooks.mjs, hooks/hooks.json
**Proof:** a Claude Code session in the default mode ran them without a prompt, and still asked for undo.
**Seen:** 1

## 2026-12-26: undoing the first save removed the setup files

**Symptom:** `undo 1` deleted `AGENTS.md` and `CLAUDE.md`, so the memory rules were gone.
**Root cause:** `init` wrote them after the first restore point, so they counted as part of save 1.
**Fix:** `init` adds the files it writes to the current restore point.
**Files:** scripts/saves.mjs, scripts/setup.mjs
**Proof:** `node --test`, "the first edit in a project that is not set up can be undone".
**Seen:** 1

## 2026-12-26: no reminder for work done after a save in the same turn

**Symptom:** Claude saved after one fix, kept working, and stopped with no reminder about the rest.
**Root cause:** the check only asked whether `session.md` had changed since the last turn.
**Fix:** it also compares the time of the last save with the time of the last project change.
**Files:** scripts/hooks.mjs
**Proof:** `node --test`, "stop reminds about work done after a save in the same turn".
**Seen:** 1

## 2026-12-26: hooks do nothing when progress.md is empty

**Symptom:** no notes at the start and no reminders, with no error.
**Root cause:** the hooks treat an empty file as "not set up", but `init` kept an empty file as it was.
**Fix:** `init` fills in empty files.
**Files:** scripts/setup.mjs
**Proof:** `node --test`, "init fills in empty files".
**Seen:** 1

## 2026-12-26: last session cut off at a "## " line inside a code block

**Symptom:** the rest of the entry, such as its next step, was missing at the start of a session.
**Root cause:** every line starting with `## ` counted as a new entry, even inside a code block.
**Fix:** code blocks are skipped when entries are split.
**Files:** scripts/notes.mjs
**Proof:** `node --test`, "a "## " line inside a code block".
**Seen:** 1

## 2026-12-26: ordinary notes reported as passwords

**Symptom:** "password: incorrect" in a note stopped Claude with a key warning.
**Root cause:** any word of 8 letters after "password:" matched, and so did code such as `req.body.password`.
**Fix:** plain words after a colon, code names and function calls are ignored.
**Files:** scripts/secrets.mjs
**Proof:** `node --test`, "ordinary notes about passwords and tokens".
**Seen:** 1

## 2026-12-26: past bug not shown for some file names

**Symptom:** nothing appeared when opening `Dockerfile`, `app/[id].tsx`, `my page.js` or a `..\` path.
**Root cause:** only names with a dot and simple characters were recognised.
**Fix:** names on the Files line and in backticks are matched as written.
**Files:** scripts/notes.mjs
**Proof:** `node --test`, "files without an extension".
**Seen:** 1

## 2026-12-26: numbered done items skipped by the label check

**Symptom:** `1. item` under Done passed with no proof label.
**Root cause:** only `-` and `*` lists were read.
**Fix:** numbered and `+` lists are read too.
**Files:** scripts/notes.mjs
**Proof:** `node --test`, "check reads numbered done items too".
**Seen:** 1
