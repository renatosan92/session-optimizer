---
name: test
description: Write a failing test first, then the code that makes it pass. Use when adding or changing behaviour, or fixing a bug, in a project that has tests or can easily have them. Not for throwaway scripts, settings or pure styling.
---

# Test first

A test you never saw fail may not test anything.

1. **Write one test** for one behaviour, with a name that says what should happen. Use the real code, and
   replace only what you cannot run, such as a payment service. Before you write it, name the mistake in
   the code that would make it fail.
2. **Run it and see it fail** for the reason you expect: the behaviour is missing, not a typo. If it
   passes, it tests something that already works, so change the test.
3. **Write the least code** that makes it pass. No extra options, no other clean-ups.
4. **Run it again, then run the project's whole test command.** If another test fails, fix the code now.
   Report any failure you did not cause by name.
5. **Tidy up** while everything stays green: remove repetition, improve names. Add no behaviour.
6. Take the next behaviour. Include the inputs people get wrong: empty, zero, too long, twice in a row.

**For a bug,** the first test reproduces it. After the fix, take the fix out once and check that the test
fails again, then put it back.

**If you already wrote the code,** do not write a test that just agrees with it. Take the code out, see
the test fail, and put it back.

**If the project has no tests,** use the test tool that comes with its language and start with the part
you are changing. If something cannot be tested automatically, write down the exact manual check and its
result, and mark it that way in `progress.md`.

Never change or skip a test only to make it pass. If a test is wrong, say why before you change it.
