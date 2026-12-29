# What to tell each helper

A helper knows nothing of this conversation. Give it what is listed here and nothing else: no history, no
summary of the steps before, no opinion on whether the work is good. Give paths instead of pasting files.

## A builder

- One line on where the step fits in the project.
- The path of the plan and the number of the step: "Read only this step and the limits at the top. They are
  what counts, and exact values come from there."
- The full path of the folder to work in.
- Names and formats from finished steps that this one uses.
- What you decided about anything the step leaves open.
- "Do not start helpers of your own. A reviewer comes after you."

## A reviewer of one step

- The path of the plan and the number of the step, and the limits that apply to every step, word for word.
- The folder, and how to see the change: `git diff <commit before the step>..HEAD`.
- The command that runs the tests of this part.
- "Judge this step only. First: is anything from the step missing, different, or added without being asked for?
  Then: is it good code? Do not take the builder's report as proof."

## A reviewer of a repair

- The findings that were to be repaired, word for word.
- How to see the repair: `git diff <commit before the repair>..HEAD`.
- "Say for each finding whether it is solved, and whether the repair broke something. Do not review the rest
  again."

## The last reviewer

- The path of the plan, the folder, `git diff <first commit>..HEAD` and the command for all tests.
- The points that were left open, with the reasons.
- "Look at how the steps work together. Each was already reviewed by itself."

## An agent that looks for a cause

- The exact error, how to make it happen, and the files it concerns.
- "Find the root cause. Change nothing. Answer with the cause, the lines that prove it, and the smallest fix. If you
  are not sure, say what you ruled out."
