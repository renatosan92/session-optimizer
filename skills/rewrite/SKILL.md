---
name: rewrite
description: Write a smaller version of a whole project from nothing, in a separate folder, and prove with sealed checks that it does the same. Use only when the user asks for a full rewrite. To tidy up existing code step by step, use shrink.
---

# Rewrite a project from nothing

The project is not touched until the user accepts the result. This is the most expensive thing in this
plugin: all the code is read and written anew. Run `size` first, tell the user how large the project is and
that a rewrite can use up a good part of a plan's limit, and wait for a yes.

All commands are `node "${CLAUDE_PLUGIN_ROOT}/scripts/memory.mjs" rewrite ...`, from the project root.

1. **Agree on what stays.** List what the project does for its users: commands, pages, functions that others
   call, inputs and outputs, saved data, error messages, settings, looks. The user decides what may go.
   Write the list to `plans/YYYY-MM-DD-rewrite.md`. It is all the author gets, so give exact names, formats
   and limits.

2. **`rewrite start`** makes the folders for the new code and for the checks.

3. **Write the checks** in the checks folder. For each item on the list, write at least one, with the normal
   case and the awkward ones: empty, wrong, very large. A check is a command that runs the project from the
   outside and prints what it got. List them in `checks.json`:

   ```
   [{ "name": "adds up an order", "run": "node {checks}/order.mjs" },
    { "name": "the project's own tests", "run": "npm test", "compare": "exit" }]
   ```

   `{checks}` stands for the checks folder. The command runs in a copy of the project, so the script finds the
   code in its current folder. Print results, not "ok", and no times or random values. `"compare": "exit"`
   compares only success or failure. For looks and anything else a command cannot show, tell the user that it
   stays unproven.

4. **`rewrite strength`** tries the checks. It breaks copies of the original in up to 20 small ways, such as `<`
   for `<=`, and lists the breaks that no check noticed. Add a check for each that a user would notice, and run
   it again. It uses no AI and stops after about five minutes.

5. **`rewrite seal`** runs every check twice on the original, keeps what it printed, and moves the checks out of
   the project. Tell the user how many there are and the seal.

6. **Let a fresh author write it.** Start the agent `session-optimizer:rewriter` with the path of the list from
   step 1 and the folder for the new code. Do not mention the checks. It has no commands, reads only the
   project, and writes only in that folder. For a large project use one author for each part, one after the
   other. If helper agents are off, write it yourself and tell the user that the author knew the checks.

7. **`rewrite check`** runs the sealed checks on the new code and compares the size. Give the author the
   behaviour that differs, never the check itself. Repair the new code, never the seal. After five rounds
   without progress, stop and tell the user where it stands.

8. **Review** with `session-optimizer:review`, against the list from step 1.

9. **Let the user decide.** Show the size, the checks, what is not proven, and where the new code is, so they
   can try it. Only when they say yes, run `rewrite accept`. It saves first, replaces the source files, keeps
   the tests, notes and other files, and names the save to undo. `rewrite drop` throws the new code away.

The user can follow all this live: `session-optimizer:view` has a "Rewrite" page meanwhile. While the checks are sealed,
every agent, you included, is refused when it opens them. Do not try to get around that. Claude Code enforces
this, and not the operating system, so it is no proof against a program that wants to cheat. Passing checks
prove what they check, not that nothing else changed.
