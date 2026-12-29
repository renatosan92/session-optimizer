---
name: view
description: Open the memory viewer in the browser, with the summaries, activity, notes and saves of every project. Use when the user wants to see, browse or look through the memory.
---

# Open the viewer

From the project root, run:

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/memory.mjs" view
```

It opens in the user's browser. Give them the address it prints too, in case no window appeared. While a rewrite
runs, its "Rewrite" page shows each check as it finishes. The page
only reads, works on this computer only, and stops by itself 20 minutes after it is closed.
