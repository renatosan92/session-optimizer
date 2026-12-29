---
name: anti-slop
description: Check a page, text, design or code for the generic look of AI output and fix it. Use before handing over a new or changed page, article, post, sales text or design, and when the user asks for an anti-slop review or says something looks or sounds like AI.
---

# Anti-slop review

Review what this session made or changed, not the whole project, unless the user asks for that.

**What the user asked for stays.** Never change wording, layout or style they chose, or their brand's colours
and voice, even if it is on the lists below. If you think it hurts, say so and leave it.

## 1. Text

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/memory.mjs" slop index.html README.md
```

Run it as its own command, in this form and without `cd` before it, or the user is asked for permission. It
lists stock phrases in English and Spanish, with file and line. It uses no AI. Judge each one: a phrase can
be right where it stands. In other languages, look for the same things by hand. Then read the text yourself:

- Does the first sentence say the point, or that a point will follow?
- Could the sentence be about any other product? Put in the price, the number, the name, the example.
- Is each claim true, and can the reader check it? Remove invented numbers, reviews and "most popular".
- Do three short items, a contrast ("not just X, but Y") or a summing-up line keep coming back? Vary or cut.
- Are there headings, bold words, lists or emojis that carry nothing?

Rewrite the sentence instead of deleting words out of it. Keep the language and the way the user writes.

## 2. Pages and design

- Purple, pink or cyan gradients, glass, glow, blur or floating shapes that nobody asked for
- Everything in cards, everything centred, everything the same size and spacing, so nothing stands out
- Sections that are there because pages have them: "How it works", three icons in a row, invented quotes
- Buttons that do not say what happens, such as "Get started" or "Descubre más"
- Pale text that is hard to read, body text under 16 px, icons without a label, motion without a reason

Look at the page at about 390 and 1366 pixels wide if you can. Nothing may run off the side.

## 3. Code

- Names that say nothing: `data`, `result`, `temp`, `handleData`, `Manager`
- Comments that repeat the line below them, banners between sections, "TODO: improve"
- Layers, options and checks for cases that cannot happen, and copies of the same block
- Errors that are caught and dropped

Short names in short scopes and checks at the edges of a program are fine. Keep the behaviour, and run the
tests afterwards.

## 4. Tell the user

In one or two lines: what you changed because of this review, or that there was nothing to change. Do not call
a text "human" or give it a score.
