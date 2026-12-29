---
name: plan
description: Work out what the user wants and turn it into small steps with checks. Use before building a new feature, a new project, or any change that touches several files or leaves something important unsaid. Not for small, clear requests.
---

# Plan before building

**1. Find out what is missing.** Read the project and its notes first, so you never ask what they already
answer. If the request says everything that matters, go to step 3. Otherwise ask one question at a time,
in plain words, starting with why they want it and what a good result looks like. If they say "just
start", state the main choices you are making in a line each and go on.

**2. Say it back.** Describe in a few sentences what you will build, what you will leave out, and which
choices are your guesses. For anything larger than a small change, wait until the user agrees before you
write code. A throwaway try-out to learn something is fine if you call it that.

**3. Write the steps.** Put a small plan under "In progress" in `progress.md`. Put a larger one in
`plans/YYYY-MM-DD-name.md` and link it from there. Start with the goal in one sentence and the limits
that apply to every step. Then, for each step:

- a checkbox, `- [ ]`, and what will work when the step is done
- the files to create or change
- names, values and formats that other steps rely on
- the test or command that proves it, and what it should show

A step should be small enough to check by itself. Leave out code that the names and the test already
decide, and lines that decide nothing, such as "handle edge cases": name the case instead.

**4. Check the plan.** Does every wish have a step? Do names match between steps? Which inputs could
break this that no step tests: empty, very large, wrong type, no network, used twice? Add them.

**5. Build it.** For a plan with many separate steps, you can offer `session-optimizer:team`. Do one step at a time, using the `session-optimizer:test` skill for code that can be tested.
Tick a step only after you ran its check. If the plan turns out wrong, change the plan first and say so.
When all steps are done, run every check again. Read the whole change once yourself as a
strict reviewer, fix what is found, and save. If it covers several files, tell the user in one line that a second
agent can review it if they ask. Do not start one by yourself.
