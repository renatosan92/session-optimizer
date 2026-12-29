---
name: cost
description: Show what Claude Code and other AI tools used on this computer, by project, model and session, in tokens and at API prices. Use when the user asks about cost, tokens, usage or why their limit runs out.
---

# Cost report

From any project, run this with the number of days:

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/memory.mjs" cost 7
```

It reads the files that Claude Code, Codex, Gemini CLI, Qwen Code, Copilot CLI, Kimi Code, OpenCode, Pi, Oh My
Pi, Factory Droid, Grok Build and Hermes keep on this computer. It uses no AI and sends nothing. Cursor keeps
no counts.

Tell the user the total, what uses most, and one or two things that would lower it. The amounts are API
prices: on a Claude plan they do not pay them, and the report cannot see how much of the plan is left. It
does not see claude.ai, or other computers.

For models that are not Claude's it knows a price only if the tool wrote one down. Then say the tokens, not
"$0".

What usually helps:
- "Earlier conversation, read again" is high: the chats are long. Save and start a new one for a new task.
- One model is most of it: a smaller model does simple work, with `/model`.
- Helper agents are high: use them for large work only, or run `helpers off`.
- "New input" is high: large files or many tools are loaded. See `session-optimizer:tools`.
- This plugin's own requests are high: `summaries off`, `facts off` or `judge off`.
