---
name: debug
description: Find the root cause of a bug before changing code. Use for any error, failing test or unexpected behaviour, above all after a first fix did not work.
---

# Find the cause first

No fix before you can say why it happens.

**1. Look.**
- Search the notes with `session-optimizer:search`. It may have been solved before.
- Read the whole error message and stack trace.
- Make it happen again, with exact steps. If you cannot, collect more information instead of guessing.
- Check what changed: `save-log.md`, the git history, new packages, settings.
- If several parts are involved, print what goes into and out of each one, and run it once. That shows
  which part breaks.
- Follow the wrong value back to where it was first wrong. Fix it there, not where it shows up.

**2. Compare.** Find similar code that works, and list every difference, however small.

**3. Test one idea.** Write it down: "I think X, because Y." Make the smallest change or measurement that
could prove it wrong, one at a time. If it was wrong, undo it before you try the next idea.

**4. Fix.** Write a test that fails because of the bug, using `session-optimizer:test`. Fix the cause with one
change, run the test and the whole suite, and check the original steps again. Remove what you added for
debugging.

**Several failures with different causes?** Take them one at a time. If there are three or more, you can offer
helpers that look at the same time, with `session-optimizer:team`.

**5. Look around.** Does the same mistake exist elsewhere? Then save it with `session-optimizer:save`.

**After three failed fixes, stop.** The design is probably the problem. Tell the user what you tried, what
each attempt showed, and what you would change, before you go on.

If the cause really is outside the project, such as a service or timing, say what you checked, handle the
failure clearly, and log enough to catch it next time. For waits, check for the condition instead of
waiting a fixed time.
