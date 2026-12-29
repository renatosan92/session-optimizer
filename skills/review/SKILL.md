---
name: review
description: Let a second agent check a finished change for bugs and missing parts. Use only when the user asks for a review or for the agents, or as a step of the team, together and rewrite skills. Do not start it by yourself.
---

# Review a change

The reviewer starts fresh and does not know your reasons, so it sees what you overlook. It reads the change
and the code around it again, which costs tokens. So review once when a piece of work is finished, not after
each edit, and only when the user wants it.

1. Decide how the reviewer can see the change:
   - since a save: `node "${CLAUDE_PLUGIN_ROOT}/scripts/memory.mjs" changes 7`, with the number of the last
     save before the work. This works without git. Without a number it shows the newest changes.
   - in a branch or work copy: `git diff main...name`

2. Start the agent `session-optimizer:reviewer`. Tell it only this:
   - what was asked for, in the user's words, or the path of the plan
   - the project's folder and the command from step 1
   - the command that runs the tests

   Do not tell it what you think is right or wrong. If there is no such agent, or it is refused, review the
   change yourself, from the diff, and tell the user that no second agent did.

3. Check each finding against the code. Fix what is true under "Must fix", and what is worth it under
   "Should fix". If a finding is wrong, say why with a test or the line that proves it. Do not agree to be
   polite.

4. After larger fixes, ask the same agent to look at those fixes only. Do this at most twice, then decide
   yourself and tell the user what is still open.

5. Save. Tell the user what the review found, what you fixed, and what you left and why.
