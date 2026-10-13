# Workflow: from Figma to live

## 1. A new page comes in
1. Owner sends a Figma link (with node id).
2. **Figma review report** goes to the owner (template: [library/FIGMA_REVIEW.md](../library/FIGMA_REVIEW.md)) —
   sections, sizes, assets/fonts, interactions, editable content, what's missing, questions.
3. Wait for answers; record them in the page's `page.json` → `review` (`status: answered`).

## 2. Build
- Folder: `library/clients/<client>/<page>/` with `page.json`, `index.html`, `styles.css`, `script.js`, `assets/`.
- Mark editable content with `data-edit`, `data-edit-img`, `data-edit-link`, `data-edit-list` (clients can change
  content, never design).
- Editable images must survive any upload shape (see library/README › Replaceable images).
- Work on a branch `page/<client>-<page>`; run `npm run qa -- <client>/<page>`.

## 3. Review site
- Merge the branch into **`review`** → https://lit-folio-review.vercel.app updates (test data).
- Owner checks it there (any browser, sign in for the dashboard).

## 4. Go live
- Owner says **"go live"** → merge `review` into `main` (pull request) → https://lit-folio.vercel.app.
- The live build updates the live database structure automatically; build logs show which database
  (`ep-round-fog…` = live, `ep-soft-snow…` = test).

## 5. Share with the client
- Dashboard → page **Share** (or **Share folder** / **Share client**) → invite by email as *can comment* or
  *can edit content*. They get an invitation email and see only what's shared.
- Client edits are drafts; the owner, an admin or an assigned team member approves and publishes them.
  Every publish creates a new version; older versions can be restored.

## Refreshing test data
Live and review have separate databases on purpose: changes on one never appear on the other.
To bring the review site in step with live (e.g. after removing someone's access on live):
- **Review site → Admin → Refresh test data** (admins only). The page first shows **what's waiting from
  live** — grouped (clients, folders, pages, comments, versions, drafts, client access, team), each marked
  Added (comes from live), Removed (only on review) or Changed — without changing anything. **Apply N changes**
  copies live into the test database in one go; live is only read. Anything tried only on review is replaced.
- Or from this computer: `npm run db:refresh-dev`.
