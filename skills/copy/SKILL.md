---
name: copy
description: Work on something in a separate copy of the project, on its own git branch, and merge it when it is ready. Use when the user wants to try something without touching the project, or to work on two things at once.
---

# Work in a separate copy

It needs a git project with at least one commit. If there is none, offer to make one, or to save first and
work in the project.

1. **Start.** From the project root, with a short name of lower-case letters, digits and "-":

   ```
   node "${CLAUDE_PLUGIN_ROOT}/scripts/memory.mjs" copy start dark-mode
   ```

   The copy is a folder in `.claude/worktrees`, with everything that is committed. If the script lists
   changes that are not committed, ask whether to commit them first. Install the packages in the copy, and
   run the tests there once, so that you know what was broken before.

2. **Work** with the full paths of the copy, and commit there as you go. Do not push. Keep saving the notes in
   the project itself, not in the copy.

3. **Finish.** When the checks pass, show the user what changed and ask: merge it, keep it for later, or make
   a pull request?
   - Merge: `copy merge dark-mode`, with the same script. If it does not fit together, nothing changes. Then
     bring the project's branch into the copy, solve it there, and try again. After the merge, run the checks
     in the project, save, and run `copy remove dark-mode`.
   - Pull request: push the branch only when the user asks for it, and keep the copy until it is merged.

`copy list` shows the copies. `copy remove` refuses while a copy holds work that is nowhere else. Delete such
work only when the user says so for that copy by name.
