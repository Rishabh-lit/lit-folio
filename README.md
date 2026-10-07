# PageProof — App

The platform behind PageProof: share pages with clients for comments, content edits,
approvals and version history.

- **Stack:** Next.js (App Router) on Vercel · Neon Postgres · Clerk (login) · Vercel Blob (uploads)
- **Page designs** come from [pageproof-pages](https://github.com/Rishabh-lit/pageproof-pages),
  included as a git submodule at `library/` and pinned to a commit.

## Getting started

```bash
git clone --recurse-submodules https://github.com/Rishabh-lit/pageproof-app.git
cd pageproof-app
npm install
vercel link            # link to the Vercel project (owner access needed)
vercel env pull        # writes .env.local (never committed)
# create .env.development.local for the Neon dev branch (see "Local database" below)
npm run dev            # syncs designs from library/, then starts http://localhost:3000
```

If `library/` is empty: `git submodule update --init`.

## How a page goes live

1. Build and QA the page locally in `library/` (its own repo), on a `page/<client>-<page>` branch.
2. Owner reviews it on localhost, then the pull request is merged in **pageproof-pages**.
3. Here, update the pin: `cd library && git pull && cd .. && git add library && git commit`.
4. **Ask the owner** → deploy a private Vercel preview → **ask again** → production.

The Vercel project is **not connected to GitHub** on purpose: pushing never deploys. If it is ever
connected, disable automatic deployments first. Nothing goes live without the owner's approval.

## Page addresses

Live pages are at **`/<client>/<page>`** (e.g. `/dr-amie/collection-ab-test`), review screens at
`/review/<client>/<page>`. Each client has a URL name (set when creating/renaming the client) and page
URL names are unique within a client. Reserved client names: `dashboard`, `review`, `sign-in`,
`sign-up`, `api`, `t`, `p`.

Old links never break: `/p/<old-slug>` redirects permanently, and renaming a client/page or moving a
page to another client records a redirect from its previous address (`redirects` table).

## Local database

Local development always uses the Neon **`dev` branch** — a copy of live data that's safe to change.
`.env.development.local` (git-ignored) holds it:

```
DATABASE_URL="<dev branch connection string>"
DATABASE_ENV=dev
```

Get the connection string with `npx neonctl connection-string dev --project-id <NEON_PROJECT_ID> --pooled`.
**Safety lock:** if local development is ever pointed at the live database, every database call fails
with a clear error. Migrations only run against live data during a real Vercel build.
To refresh `dev` from live data: `npx neonctl branches reset dev --parent --project-id <NEON_PROJECT_ID>`.

## QA

`npm run qa -- <client>/<page> [--figma figma-1920.png]` checks a library page at 390 / 768 / 1024 / 1440 / 1920
(sideways scroll, missing files, console errors, Figma pixel diff, image budget, editable-content round-trip,
links, page.json) and writes screenshots + `report.md` to `qa-reports/`. Attach the report to the pull request.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Sync designs + start the dev server |
| `npm run build` | Sync designs, run DB migrations, build |
| `npm run sync` | Copy design assets to `public/t/` and bundle their HTML |
| `npm run migrate` | Create/update database tables (live DB only during a Vercel build) |
| `npm run migrate:dev` | Create/update tables on the Neon `dev` branch |
| `npm run qa -- <client>/<page>` | Automated page QA (see above) |

## Layout

| Path | Contents |
|---|---|
| `app/` | Pages and API routes: dashboard, `/review/<client>/<page>`, live pages at `/<client>/<page>` |
| `components/review/` | Review screen: comments, editing, approvals, history |
| `lib/` | Database, auth, content model, renderer |
| `scripts/` | Template sync and migrations |
| `library/` | Submodule: pageproof-pages (page designs) |
