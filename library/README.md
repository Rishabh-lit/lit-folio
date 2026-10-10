# PageProof — Pages

Every page design built from Figma for PageProof, organised by client: its HTML/CSS/JS,
optimised images and a `page.json` card. This folder is part of the PageProof app repo — a page
goes live when its pull request is merged into `main` (the owner's approval), after review on the
private Vercel preview.

## Layout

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

## Editable content

Mark anything clients may change; everything else is locked design.

| Attribute | Makes editable |
|---|---|
| `data-edit="key"` | Text (inner HTML: bold, italic, highlights, line breaks) |
| `data-edit-img="key"` | Image `src` and `alt` |
| `data-edit-link="key"` | Link `href` |
| `data-edit-list="key"` | Repeatable children — child N owns keys `key.N` / `key.N.field` |

## Rules

- Commit **optimised** images only (WebP for photos, SVG for icons). Full-size originals stay
  in Figma or the shared drive — never in git.
- One branch per page: `page/<client>-<page>`, merged by pull request with QA screenshots.
- Desktop must match the Figma frame; tablet and mobile are checked at 390 / 768 / 1024 / 1440.
