---
name: settings
description: Turn parts of session-optimizer on or off, or show their state and token use. Covers AI summaries, learned facts, the second look when many actions fail, helper agents, the full output of commands, search by meaning, cloud sync, sharing with other people, Telegram messages, old memories from claude-mem, automatic repair and update of the plugin itself, and connecting other AI tools such as Codex, Gemini CLI, Cursor, Qwen, Copilot or OpenCode. Use when the user asks about any of these.
---

# Settings

All commands start with `node "${CLAUDE_PLUGIN_ROOT}/scripts/memory.mjs"` and run from the project root.
Show the state first with `status`. Tell the user what the command printed.

| The user wants | Command | Tell them |
|---|---|---|
| AI summaries on or off | `summaries on`, `summaries off` | On from the start. Each one is a small request to Claude Haiku that counts towards their Claude plan |
| Facts learned by AI | `facts` lists them, `facts on`, `facts off` | On from the start. They come with the summaries, so they need no request of their own |
| A second AI when many actions fail | `judge on`, `judge off` | On from the start. A small request to Claude Haiku, at most one in 30 minutes for each session |
| Helper agents | `helpers on`, `helpers off` | On from the start. They cost the most, because each reads the code again. Off refuses all agents of this plugin |
| Full output of commands | `results on`, `results off` | On from the start, on this computer only. Kept for 7 days, at most 50 MB for each project. Off deletes them all |
| Search by meaning | `meaning on`, `meaning off` | Downloads about 118 MB once. It then runs on this computer and sends nothing. It understands English best. Give the command up to 5 minutes |
| Cloud sync | `sync on <address>`, `sync now`, `sync off` | See below |
| Sharing with other people | `share join`, `share on`, `share off`, `share leave` | See below |
| Telegram messages | `telegram on`, `telegram off` | See below |
| Automatic repair of this plugin | `autofix on`, `autofix off` | Off from the start. Only for somebody who may write to the plugin's repository. See the skill `session-optimizer:autofix` |
| The version from before the last update | `autofix back` | It needs a restart of Claude Code |
| Another AI tool | `connect <tool>`, `disconnect <tool>` | See below |
| Old claude-mem memories | `claude-mem on`, `claude-mem off` | On from the start, if claude-mem's data is on this computer. See below |

## Other AI tools

`connect` changes that tool's own settings file and adds skills to `~/.agents/skills`. `disconnect` takes back only
that. The names are `codex`, `gemini`, `cursor`, `qwen`, `copilot`, `kimi`, `opencode`, `pi`, `omp` (Oh My Pi), `goose`,
`antigravity`, `windsurf`, `warp` and `roo`. The last five have no automatic parts: there the model reads the memory
when it decides to. Tell the user what the command printed, because it says what to do in the tool and whether the
connection was ever tried with the real program. Another tool that knows MCP can be connected by hand, with the command
`node` and the arguments `${CLAUDE_PLUGIN_ROOT}/scripts/memory.mjs` and `mcp`.

## Old memories from claude-mem

They are read where they are, and never copied or changed. `status` counts them. `search` finds the ones of
this project, and `history` with a few words finds those of every project, for example "how did we fix that
in my other project". They need Node.js 22.13 or newer, and are gone if the `.claude-mem` folder is deleted,
so warn the user before they delete it. They can hold personal details, also of other people: never write
them into a project's files, and answer with only what the user needs.

## Cloud sync

It sends this project's activity record, summaries and notes to a git repository. Only turn it on when the
user asks for it.

1. They need a free GitHub account, or another git host, and an empty **private** repository for the
   memory alone. Do not use the project's own repository. If they have none, ask them to create it, and
   give them https://github.com/new.
2. Tell them that the messages they type and Claude's replies are in the record, and that the git host can
   read it, because it is not encrypted. Known key formats and `<private>` text are taken out first.
3. Run `sync on` with the repository's address. Never put a password or token in the address.
4. On each other computer, install session-optimizer and run the same command with the same address.

It covers every project that has session memory on this computer: each is sent when it is next used.
Turning it off keeps what was already sent, so tell them to delete the repository if they want it gone.

## Sharing with other people

It sends this project's notes (`progress.md`, `session.md`, `bugs-and-fixes.md`, `save-log.md`) and
the AI summaries to a git repository that the others can read too, and brings theirs. Messages, the activity
record, the output of commands and claude-mem's memories are never sent. Only turn it on when the user asks for it.

1. One person makes an empty **private** repository and invites the others on GitHub. It must not be the
   repository of cloud sync.
2. Each runs `share join <address> <name>` once. The name is what the others see, so let the user choose it.
3. In each project to share: tell the user what is sent, let them look over the notes for anything
   private, and run `share on`. `share now` sends and gets at once. Otherwise it happens as with cloud sync.
4. `share off` deletes the user's notes about this project there. `share leave` ends all sharing on this computer.
   The repository's history keeps what was sent, so say so.

## Telegram messages

After each AI summary, the user's own Telegram bot sends them the project's name and the titles of the new
summaries. Nothing else is sent, and nobody can give commands through it. It needs a Telegram account.

1. The user writes `/newbot` to @BotFather in Telegram, and saves the token they get, alone, in the file
   `telegram-token.txt` in the `.session-memory` folder in their home folder. Do not ask for the token in the chat, and do not
   read that file.
2. Run `telegram on`. It prints a code and the bot's name. The user sends the code to the bot.
3. Run `telegram confirm`. A first message arrives.

`telegram mute` and `telegram unmute` are for one project, `telegram test` sends a message, and `telegram off`
deletes the token. Telegram can read these messages. If the summaries are off, no messages come.
