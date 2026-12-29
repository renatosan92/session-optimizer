---
name: save
description: Save this session to progress.md, session.md and bugs-and-fixes.md. Use without being asked right after every bug fix and whenever a piece of work is finished, when the user asks to save progress, wrap up or hand off, or when session-optimizer reports unsaved work.
---

# Save the session

Write for someone who has not seen this conversation. Be specific: "in `src/auth.ts`, `isExpired`
compares seconds with milliseconds" is useful, "fix the auth" is not. Save only what the next session
needs, and leave out anything the code or git history already shows.

After a single bug fix, keep it short: the bug entry, one line in the session entry, and `progress.md` if
it changed.

If the files do not exist, use the `session-optimizer:init` skill first.

1. **`session.md`**: add an entry under the title, in the format in the file's comment, with today's
   date. If the newest entry is from this same session, update it instead. "Tried and failed" matters
   most: say why each attempt failed, so nobody repeats it. Keep 10 entries and move older ones to
   `session-archive.md`.

2. **`progress.md`**: move finished items to Done, and update In progress and Next. End every
   done item with `(checked: <command or check, and its result>)`, or with `(not verified)` if nothing
   proved it. Never write `checked` for something you did not run or see. Add
   decisions with their reason. Merge or drop old lines so the file stays under about 60 lines.

3. **`bugs-and-fixes.md`**: add each bug solved in this session. If it is already there, raise its
   `Seen` count and update the entry instead. List the files involved by path under `Files`, because the
   entry is shown when one of them is opened. When a bug reaches 3, add a one-line rule that prevents
   it under Lessons in `AGENTS.md`. If something in this session showed a lesson to be wrong, remove it.

4. **Check the files.** From the project root, run:

   ```
   node "${CLAUDE_PLUGIN_ROOT}/scripts/memory.mjs" check
   ```

   It lists done items that have no label, and possible keys. Fix each one, then run it again.
   Replace any real key or password with a description such as "the API key in `.env`", and tell the
   user, because it may need to be changed. Never repeat the value.

5. **Log the save.** Run this with one line that says what changed and why. Use only letters, numbers,
   spaces and `. , : / _ ( ) + -` in it:

   ```
   node "${CLAUDE_PLUGIN_ROOT}/scripts/memory.mjs" log "Login loop fixed: the cookie path was missing"
   ```

   It adds an entry to `save-log.md` with the files that changed, and makes a restore point. Never edit
   `save-log.md` by hand.

6. Tell the user in one line what was saved and its save number, if it has one. Do not commit unless the
   user asks.
