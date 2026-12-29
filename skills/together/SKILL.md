---
name: together
description: Let the helper agents work together on one large job, in a fixed order, to build something, clean up a project, or check it before it is shared. Use only when the user asks for the agents to work together, or for this command. Never start it by yourself.
---

# Let the agents work together

You stay in the middle. Each agent gets its job from you and reports to you. You check the report, and give the
next one only what it needs. An agent never starts another. Only one of you changes files at a time.

Choose the route that fits what the user asked for. If none is clear, ask which of the three they want. Then say in one
line which agents will work and that this counts towards their Claude plan. For a job in one or two files, say that you
can do it without agents.

If an agent is refused, or helper agents are off, do its part yourself and tell the user that no second agent did.

If the list of agents shows a name twice, such as `session-optimizer:reviewer:reviewer`, use it as it is listed.

Run each command alone, from the project's folder, without `cd` or another command before or after it. Otherwise the user
is asked for permission, or it is refused.

Every route ends with "At the end" below.

## Build something large

1. Start `session-optimizer:history-finder` with one question: what was tried, decided or broken before that bears on
   this? Skip it if the project has no notes yet.
2. Write the plan with `session-optimizer:plan`, with what was found in it. Wait until the user agrees.
3. Build it with `session-optimizer:team`. It asks the user for the size, and starts the builder and the reviewer.
   For fewer than about four steps, build it yourself and start `session-optimizer:reviewer` once at the end, as
   `session-optimizer:review` says.
4. At the last review, also start `session-optimizer:slop-checker` if the change has pages or texts that people read.
   These two only read, so they can work at the same time. Wait for both, and make one list of what to fix.
5. Fix what is true, at most two rounds. Then save, and tell the user what is still open.

## Clean up a project

1. Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/memory.mjs" size` and note the total, for the comparison at the end. Then
   start `session-optimizer:simplifier` with the project or the folder that the user named.
2. Check the largest findings against the code. Show the user the list, with about how many lines each saves, and wait
   for their choice. Leave out what you found to be wrong, and say so.
3. Do what they chose with `session-optimizer:shrink`, from its step 2, for those parts only. The simplifier's list says
   what can go. Step 2 lists what must stay, and step 3 adds the checks that prove it, before any code changes.
4. Start `session-optimizer:reviewer` for the whole change, as `session-optimizer:review` says. What was asked for is:
   less code, and the same behaviour.
5. Fix what is true, save, run `size` again, and give the total before and after, and the save number that brings
   the old code back.

## Check before sharing

**Passwords and private files stay out of this conversation.** What you open is sent to the AI and kept in the session's
record. So do not open, print, search or compare (`git diff`) a file that the privacy-checker names for a key, a password
or personal details, and do not edit it, because an edit needs it open. To see the rest of such a file, use `privacy read`:

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/memory.mjs" privacy read src/mail.js
```

Do not set up session memory in this route, even if a reminder asks for it: it would add files to what is shared. Do not
run `skip` either, unless the user says that they never want it here.

1. Start `session-optimizer:privacy-checker`. If it finds a key, a password or a private file, stop here and tell the
   user first. A key that was ever in the history must be replaced where it was made.
2. Start `session-optimizer:slop-checker` if there are pages or texts that strangers will read. Tell it which files to
   judge, and which ones from step 1 it must not open.
3. Show both reports as one list, the most urgent first. Fix what the user agrees to:
   - **A password in a file:** give the user the file, the line and the text to put there instead, such as
     `process.env.MAIL_PASSWORD`, and let them change it. Or they first replace the password where it was made. Then the
     old one is worthless and you can edit the file. Say so, and let them choose.
   - **A private file:** add it to `.gitignore`, and take it out of git with `git rm --cached`, without opening it. It stays on
     the computer, and in the old commits.
4. Run the project's tests. Then save with `session-optimizer:save` if the project has `progress.md` and `session.md`. If
   not, there is nothing to save: say which files changed.
5. Search once more for keys and private files, without AI:

   ```
   node "${CLAUDE_PLUGIN_ROOT}/scripts/memory.mjs" privacy
   ```

6. Say whether it is ready, and what nobody checked. If a secret was removed, say that it can still be in the git history
   and in this plugin's restore points, in `.session-memory/backups` in the home folder. Those are only on this computer
   and are not shared. Publishing, pushing and making a repository public are up to the user.

## At the end

Do this last step in every route. Run:

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/memory.mjs" cost 1
```

It uses no AI and shows the last 24 hours. Give the user the lines of this project under "By project" and "Helper agents",
and say that they cover the whole last day and not only this job. Most of it is usually this conversation, which is read
again at each step. Start `session-optimizer:cost-checker` only if they want to know why it was so much.

A full rewrite is not part of this: it has its own command, `session-optimizer:rewrite`, and its own yes.
