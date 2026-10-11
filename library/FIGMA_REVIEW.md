# Figma review — template

Sent to the owner **before any code is written** for a new page. Building starts only after the
owner has answered the questions (or said "use your judgment" for the open ones). The answers are
then recorded in the page's `page.json` under `review`.

Copy everything below the line into the message for each new design.

---

## Figma review — <Page name> (<client>)

**Figma:** <link with node-id> · frame <width> × <height> · reviewed <YYYY-MM-DD>

### 1. Sections found
| # | Section | Notes |
|---|---|---|
| 1 | e.g. Hero | headline, background photo, CTA |

### 2. Layout and sizes
- Container width, columns, gaps (e.g. 1560px container · 4 × 355px cards · 47px gaps)
- Breakpoints Figma provides (desktop only / tablet / mobile frames)

### 3. Assets
- Photos: <count> (will be converted to WebP)
- Icons/illustrations: <count>
- Fonts: <families and weights> — confirm they're licensed for web use

### 4. Interactions I'll build
- e.g. filter pills, carousel arrows, hover states, accordion

### 5. Editable content
- What clients will be able to change: texts, images, links, repeating items (cards, list items)

### 6. Missing from Figma (I'll decide unless you say otherwise)
- e.g. tablet and mobile layouts, hover/empty states, what happens on click

### 7. Questions (need your answer before I start)
1. …
2. …

### 8. Plan
- Page URL: `/<client>/<page>` · folder `library/clients/<client>/<page>/`
- Build estimate: …
- If a question is unanswered, I'll: …

---

## Recording the answers in page.json

```json
"review": {
  "status": "answered",
  "date": "2026-10-11",
  "questions": [
    { "q": "Which products belong to each goal?", "answer": "Weight: …" },
    { "q": "Real product links?", "answer": "Use placeholders for now" }
  ]
}
```

`status` is `sent` while waiting for answers, `answered` once every question has an answer
(an answer may be "use your judgment"), or `not-needed` for pages without a Figma design.
