<!-- session-memory:start -->
## Project memory

This project keeps its memory in text files:

- `progress.md`: the goal, what is done, what is next, and decisions.
- `session.md`: a dated summary of each session, newest first.
- `bugs-and-fixes.md`: solved bugs, with root cause and fix.
- `save-log.md`: every save, with the files it changed. Written by the session-optimizer plugin, not by hand.

**At the start of a session**, read `progress.md` and the newest entry in `session.md`, unless they
are already in your context. Before you debug an error or reopen a decision, search these files for it,
without being asked.

**While working:**

- When you find a bug, even one outside the current task, fix it and tell the user what was wrong, why
  it happened and what you changed. If the fix is large, risky or hard to undo, or would change how
  something is meant to work, describe it and ask first.
- After every fix, as soon as you have checked it, save it: add the bug to `bugs-and-fixes.md` and
  update `session.md` and `progress.md`. Do not wait for the end of the session or for a reminder.
- Find the root cause of a bug before you change code. If three fixes have failed, stop and discuss
  the approach.
- Say something is done, fixed or passing only after you ran the check that proves it, and give the
  result. In `progress.md`, end each done item with `(checked: ...)` or `(not verified)`.

**Before you finish**, update the files when something changed that the next session needs to know.
Follow the format in the comments of each file. Never write keys, passwords or personal data in them.

### Lessons

<!-- A bug seen three times gets a one-line rule here. Remove a rule that turns out wrong. -->
<!-- session-memory:end -->
