# Third-party notices

session-optimizer is released under the MIT License (see `LICENSE`), except `scripts/secrets.mjs` and the
instructions in `scripts/summaries.mjs`, which are under the Apache License 2.0. It uses material from the
projects below.

## claude-mem

https://github.com/thedotmack/claude-mem, Apache License 2.0. The license text is in
`licenses/Apache-2.0.txt`.

- `scripts/secrets.mjs`: the key patterns are adapted from `src/utils/redaction.ts`. The changes are
  listed at the top of the file.
- `templates/session.md` and `skills/save/SKILL.md`: rewritten and shortened from
  `plugin/skills/handoff/SKILL.md`.
- `scripts/summaries.mjs`: the types, and the advice on what to record and skip, are adapted from
  `plugin/modes/code.json`. The changes are listed at the top of the file.
- Searching the notes, showing past notes when a file is opened, the activity record, the `<private>` tag,
  search by meaning, the viewer, sync, team notes, Telegram messages, the full output of commands and the way
  other AI tools are connected are its ideas. That code is our own.

Its NOTICE file:

```
Claude-Mem
Copyright 2026 Alex Newman

This product includes software developed for the Claude-Mem project.

Licensed under the Apache License, Version 2.0.

If other attributions are required by dependencies or included code, add them here.
```

## superpowers

https://github.com/obra/superpowers, MIT License. The root-cause and proof rules in
`templates/AGENTS.md` are condensed from its `systematic-debugging` and
`verification-before-completion` skills. Loading text at session start follows its `hooks/session-start`.
The `plan`, `test` and `debug` skills are condensed from its `brainstorming`, `writing-plans`,
`executing-plans`, `test-driven-development` and `systematic-debugging` skills. The `review`, `team` and
`copy` skills and the two agents are condensed from its `requesting-code-review`, `receiving-code-review`,
`subagent-driven-development`, `using-git-worktrees` and `finishing-a-development-branch` skills.

```
MIT License

Copyright (c) 2025 Jesse Vincent

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## TokenEconomizer

https://github.com/microsoft/TokenEconomizer, MIT License. The question in `scripts/judge.mjs` and the
rules for facts in `scripts/facts.mjs` are adapted from its loop guard and micro-skills: a fact needs a quote,
is used after it repeats, and is dropped when it proves wrong. The repeated-error warning, the hints about
commands that work, switching off unused tools and the cost report are simple versions of its ideas, in our own code. `scripts/usage.mjs` reads the
session files of other AI tools as its `trace` folder describes them.

```
MIT License

Copyright (c) 2026 Microsoft

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## cc-polymath

https://github.com/renatosan92/cc-polymath, MIT License. The `anti-slop` skill is condensed from its
`skills/anti-slop`, and the English phrases in `scripts/slop.mjs` are adapted from `detect_slop.py` there. The
Spanish phrases are our own.

```
MIT License

Copyright (c) 2025 rand

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## nanolize

https://github.com/NVlabs/nanolize, Apache License 2.0. No code or text was copied. Reporting missing
proof openly, as `(not verified)`, follows its rule for verification reports. The `shrink`
skill follows its method: list the behaviour, pin it with checks, rewrite, verify, and report what is unknown. The `rewrite`
command adds its fresh author, its checks frozen on the original and out of reach, and its live progress page, in our own code.

## Downloaded when search by meaning is turned on

These are not part of this repository. They are downloaded to the user's computer from npm and from
Chroma's storage: ONNX Runtime (MIT License, Microsoft) and the model all-MiniLM-L6-v2 (Apache License
2.0, sentence-transformers).
