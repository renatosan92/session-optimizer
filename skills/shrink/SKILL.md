---
name: shrink
description: Make a codebase smaller without changing what it does. Use only when the user asks to shrink, simplify or slim down a whole project or folder.
---

# Shrink a codebase

This changes working code step by step, so only do it when the user asks. For a new version written from
nothing, use `session-optimizer:rewrite`.

1. **Measure.** From the project root, run:

   ```
   node "${CLAUDE_PLUGIN_ROOT}/scripts/memory.mjs" size
   ```

   It gives a rough token count and the largest files. Agree with the user which part to shrink. If there
   is little to gain, say so and stop.

2. **List what must stay.** Read the code and write down what it does for its users: commands, functions
   others call, inputs, outputs, saved data, error messages, settings, looks and speed. Show the list. Ask
   if anything may go. Remove a feature only if the user says so.

3. **Pin the behaviour.** Save first, with `session-optimizer:save`, and note the save number to go back to. If
   nothing changed, the script names the last one.
   Run the existing checks. For each item on the list without a check, add one that passes on the current
   code. If something cannot be checked, tell the user before you touch it.

4. **Shrink one part at a time.**
   - Delete code that nothing uses. Search for its name first, also in strings, templates and settings.
   - Merge copies into one function. Replace code with what the language or an installed library offers.
   - Remove layers and options with only one use, and comments that repeat the code.
   - Keep public names, types, checks of input, error messages, accessibility and licence notices.
   - Do not squeeze: no short cryptic names, no lines packed together, no logic moved into data files.

5. **Check after each part.** Run every check. If one fails, repair the new code, never the check. If it
   takes more than three tries, put that part back. Save each part, so each can be undone.

6. **Report.** Run `size` again. Give the tokens before and after, the checks that pass, what could not be
   checked, and the save number that brings the old code back. Passing checks do not prove that nothing
   changed, so say what the user should try by hand.
