# Lit Folio — Pages

Every page design built from Figma for Lit Folio, organised by client: its HTML/CSS/JS,
optimised images and a `page.json` card. This folder is part of the Lit Folio app repo — a page
goes live when its pull request is merged into `main` (the owner's approval), after review on the
private Vercel preview.

## Process for a new page

| # | Step | Who | Gate |
|---|---|---|---|
| 1 | **Intake**: Figma link (with `node-id`) + brief: client, page name, link targets, notes | Owner | Figma desktop app open on the file |
| 2 | **Figma review**: structure, sizes, assets, fonts, interactions, gaps, questions — sent as a report using [FIGMA_REVIEW.md](FIGMA_REVIEW.md) | Claude | **Wait for the owner's answers before coding** |
| 3 | **Record answers** in `page.json` → `review` (status `answered`) | Claude | — |
| 4 | **Build** on branch `page/<client>-<page>`: desktop matches Figma; tablet/mobile designed; images → WebP; editable content tagged | Claude | — |
| 5 | **Verify**: measured positions vs Figma, side-by-side screenshots, `npm run qa` | Claude | QA has no FAIL |
| 6 | **Merge into `review`** → https://lit-folio-review.vercel.app (test database) → owner checks | Claude → Owner | — |
| 7 | **Merge `review` into `main`** → https://lit-folio.vercel.app; design appears under **New page** in the dashboard | Owner | Owner's merge is the approval |
| 8 | **Create the page** in the dashboard under its client/folder | Owner or Claude | — |


```
clients/
  <client-slug>/            e.g. dr-amie
    <page-slug>/            e.g. collection-ab-test
      page.json             the page card (see below)
      index.html            markup with data-edit attributes
      styles.css
      script.js             optional
      assets/               optimised images only (WebP / SVG)
```

## page.json

| Field | Meaning |
|---|---|
| `template` | Stable internal id used by the platform database. **Never change it** once a page is live. |
| `name` | Page name shown on the dashboard |
| `client`, `clientSlug` | Client display name and URL name |
| `pageSlug` | Page URL name (unique within the client) |
| `status` | `intake` → `building` → `in-review` → `approved` → `deployed` |
| `figma` | `{ "file": "<figma url>", "node": "<node id>" }` — Figma is the master for design images |
| `originals` | Link to a shared-drive folder for originals that aren't in Figma (client photos etc.), or `null` |
| `notes` | Open questions and decisions |
| `review` | The Figma review: `{ "status": "sent" \| "answered" \| "not-needed", "date": "YYYY-MM-DD", "questions": [{ "q": "…", "answer": "…" }] }` — see [FIGMA_REVIEW.md](FIGMA_REVIEW.md) |

## Editable content

Mark anything clients may change; everything else is locked design.

| Attribute | Makes editable |
|---|---|
| `data-edit="key"` | Text (inner HTML: bold, italic, highlights, line breaks) |
| `data-edit-img="key"` | Image `src` and `alt` |
| `data-edit-link="key"` | Link `href` |
| `data-edit-list="key"` | Repeatable children — child N owns keys `key.N` / `key.N.field` |

### Mobile-first rules (most visitors are on phones)
Agreed 2026-10-13 after the Dr. Cassie Smith home page. Design the phone layout (390px) deliberately — don't
just stack the desktop.
- **Ask the owner** when a section's phone layout isn't obvious (order, slider vs grid, what to hide).
- **Section rhythm**: 48px top/bottom on phones (64px tablet); no desktop-sized gaps.
- **Type**: headings ~31–36px, body 16px/25px, eyebrows 13px; buttons full-width, ≥50px tall.
- **Image first, then content** for sections with a strong photo/product (hero, book, doctor, tests mock-up,
  podcast, community photos) — use flex `order: -1` on the media at ≤640px.
- **Faces must not be cropped**: if a portrait is cut at the top in the source, frame it (rounded arch, head
  room) instead of letting the head touch an edge.
- **Long rows of cards** (team, products, reviews) become **sliders with arrows + dots + swipe + mouse drag**,
  next card peeking in. Never a swipe row without visible controls. Short card sets (symptoms) go 2-up.
- **Shrink media** on phones (book/app mock-ups ~170–230px wide); side-by-side image + text for small cards.
- **Tablet (768–1100) = scaled-down desktop**, not a stretched phone: keep the two-column sections, reduce
  type (headings ~30–44px, body 16px) and spacing (56px sections); stack only what gets cramped at 768–900
  (e.g. team grid, feature cards). Stacked layout is for ≤767 only. Logo strips ~36px tall on tablet.
- Check: no sideways scroll at 390/768/1024/1440/1920 (`npm run qa`), and look at the 390, 768 and 1024px screenshots.

### Replaceable images
Clients can upload any shape of image, so every `data-edit-img` must still look right with a different one:
- A replaced image gets `data-img-custom`, keeps the **original's box shape** (`aspect-ratio` from the original
  file) and fills it with `object-fit: cover`. Add `data-edit-img-fit="contain"` for logos/icons (fit inside, no crop).
- If CSS positions an image with fixed pixel offsets for its exact original size (e.g. a wide composite behind
  text), add a `[data-img-custom]` rule that puts replacements in a sensible box — see the T2 hero/rebuilt rules.
- The editor shows the recommended size (the original's pixels) and warns on small or differently shaped uploads.

## Rules

- Commit **optimised** images only (WebP for photos, SVG for icons). Full-size originals stay
  in Figma or the shared drive — never in git.
- One branch per page: `page/<client>-<page>`, merged by pull request with QA screenshots.
- Desktop must match the Figma frame; tablet and mobile are checked at 390 / 768 / 1024 / 1440.
