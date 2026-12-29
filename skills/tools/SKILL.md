---
name: tools
description: Lower the tokens each message costs, by switching off built-in tools this project never uses. Use when the user asks to save tokens or lower cost.
---

# Save tokens

1. From the project root, run:

   ```
   node "${CLAUDE_PLUGIN_ROOT}/scripts/memory.mjs" tools
   ```

   It lists optional tools that were never used here. Shell, files, search, web and subagents are never
   on the list.

2. Show the user the list. If they agree, or already asked you to do it, run the same command with
   `tools off`. It changes `.claude/settings.local.json` and works from the next session. `tools on` takes
   it back, and leaves the user's own rules alone.

3. Mention what else costs tokens here, if it applies:
   - long notes: `progress.md` and the newest entry in `session.md` are loaded every time
   - a long `CLAUDE.md` or `AGENTS.md`
   - connected MCP servers that this project does not use
   - long chats: starting a new session after a save is cheap, because the notes carry over
   - very large source files: `size` lists them
