---
name: init
description: Set up session memory files (progress.md, session.md, bugs-and-fixes.md) in the current project. Use without being asked before the first change to a project that has no session memory, when session-optimizer says it is missing, or when the user asks for it.
---

# Set up session memory

1. From the project root, run:

   ```
   node "${CLAUDE_PLUGIN_ROOT}/scripts/memory.mjs" init
   ```

   It creates the files that are missing, adds a short block to an existing `AGENTS.md` and an import
   line to an existing `CLAUDE.md`, and overwrites nothing.

2. Fill in `progress.md` from what the project shows: its README, its code and its recent git history.
   Write only what you can point to. If the goal is not clear, write what the current request shows and mark it
   `(not confirmed)`. Do not stop the user's work to ask.

3. Tell the user which files were created and what you wrote as the goal. If the project is a git
   repository that others can see, mention that these notes will be visible to them once committed.
   Do not commit unless the user asks. Then go on with what the user asked for.

If the user does not want session memory in this project, run this instead, and delete the files only if
they ask. It stops the automatic setup here:

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/memory.mjs" skip
```
