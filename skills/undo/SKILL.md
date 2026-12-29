---
name: undo
description: Undo a logged save, or put the project back as it was after one. Use when the user asks to undo, revert or go back to an earlier state of the project.
---

# Undo a save

Only do this when the user asks to undo or go back.

1. Read `save-log.md` and find the save the user means. If more than one fits, ask which. Tell the user
   the number, what it changed and which files will be put back.

2. From the project root, run one of these:

   - To take back what one save changed, and keep everything after it:

     ```
     node "${CLAUDE_PLUGIN_ROOT}/scripts/memory.mjs" undo 7
     ```

   - To put the whole project back as it was right after a save. Use it only when the user wants to go
     back to that point, because it also takes back every later save:

     ```
     node "${CLAUDE_PLUGIN_ROOT}/scripts/memory.mjs" restore 7
     ```

   Both first keep any unsaved work as a save of its own, and log what they did, so they can be undone
   too. The notes are never rolled back.

3. If it says that files changed again later, nothing was touched. Explain that to the user and give the
   choices it lists. Do not force it by editing the files.

4. Run the project's checks. If the save fixed a bug, that bug is back: say so in `bugs-and-fixes.md`
   and `progress.md`. Tell the user what was put back and the number that reverses it.
