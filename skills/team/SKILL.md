---
name: team
description: Carry out a plan with helper agents, each step built by one and reviewed by another, or look into several unrelated failures at the same time. Use only when the user asks for helper agents or a team, or agrees to it for a large plan.
---

# Build a plan with helper agents

Each helper starts with a clean slate, so a long plan does not fill up this conversation. Each also reads the
code again, so this costs clearly more than doing the plan here. For fewer than about four steps, or steps
that hang together closely, use `session-optimizer:plan` and build them yourself.

## Before the first helper

1. **Have a plan.** If there is none, make it with `session-optimizer:plan`, in a file of its own.

2. **Let the user choose the size,** and wait for the answer, because it counts towards their plan:
   - **Light:** one builder for each step, and a review after every three or four steps and at the end.
     About one and a half helpers for each step.
   - **Full:** one builder and one reviewer for each step, repairs until the reviewer is satisfied, and a last
     review by the strongest model. Two to four helpers for each step.

   Recommend light, unless mistakes would be expensive. Give the number of helpers for this plan.

3. **Work in a copy** with `session-optimizer:copy`, so the project stays as it is until the end. Without git,
   save first and work in the project.

4. **Look for conflicts.** Add a table to the plan with a row for each pair of steps that share a file, a name
   or a format: what one makes, what the other expects, and whether they fit. Add a row for each step whose
   own test and description disagree. Settle what you find now.

5. **Keep a log** under the plan, in a section "Log". It is what a new session goes on from, so write each
   line as it happens: `Step 3: started from <commit>`, `Step 3: repair 2`, `Step 3: done, <commits>, <check
   and result>`, `Decided: <what>, because <why>. If wrong: <what it costs>`. If the plan already has a log,
   go on after the last finished step, and do not build a finished step again.

## Each step

One step at a time, because two builders in one folder disturb each other. Put small changes of the same kind,
such as one line in ten files, together in one step. What to tell each helper is in
[briefs.md](briefs.md). Read it before you start the first one.

1. **Build.** Note the commit, then start `session-optimizer:builder`. Use the model `haiku` if the plan already
   says exactly what to write, `sonnet` for most steps, and `opus` where the design is open.
2. **Read the report.** With doubts: settle them before the review. Stuck: something has to change before the
   next try, so give it what is missing, a stronger model or a smaller step. Never start the same again.
3. **Review,** in the full size after each step: start `session-optimizer:reviewer` with the brief for a step. It
   answers two questions: is it what the step asks for, and is it good code? Both need a yes.
4. **Repair.** Send what is under "Must fix" to the same builder, word for word. Then let a reviewer look at
   the repair only. After three rounds, start a new builder with a stronger model. After five, decide each
   open point yourself: fix it, or leave it and write down why. If a finding contradicts the plan, decide
   which is right, and log it.
5. **Log it** and go on with the next step, without asking whether to go on.

Decide what the plan leaves open yourself, and log it as "Decided". Stop and ask only before something that
cannot be undone, that touches security, or that leaves the copy, such as a merge or a push, and when the plan is
so wrong that every way on is a guess.

## At the end

1. **Review everything** once, from the first commit to the last, with `session-optimizer:reviewer` and the model
   `opus`. Give it the points that were left open. Send all of what must be fixed to one builder at once, and
   let the reviewer check those repairs once.
2. **Finish** the copy as `session-optimizer:copy` says, and save.
3. **Tell the user** what was built, what the checks showed, every "Decided" with what it costs if it is wrong,
   and what is still open. `cost 1` shows what the helpers used.

## Several unrelated failures

If three or more things fail for different reasons, helpers can look for the causes at the same time. First
make sure they are unrelated: fixing one would not fix another. Start one agent for each, at most four, with
the exact error, the files it concerns and the brief for finding a cause. They only read and run checks, and
change nothing. Then compare what they found, fix the causes one after the other, and run all checks once.
