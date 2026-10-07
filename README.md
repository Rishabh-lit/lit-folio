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
npm run dev            # syncs designs from library/, then starts http://localhost:3000
```

If `library/` is empty: `git submodule update --init`.

## How a page goes live

1. Build and QA the page locally in `library/` (its own repo), on a `page/<client>-<page>` branch.
2. Owner reviews it on localhost, then the pull request is merged in **pageproof-pages**.
3. Here, update the pin: `cd library && git pull && cd .. && git add library && git commit`.
4. **Ask the owner** → deploy a private Vercel preview → **ask again** → production.

Automatic deploys from GitHub are disabled on purpose: nothing goes live without approval.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Sync designs + start the dev server |
| `npm run build` | Sync designs, run DB migrations, build |
| `npm run sync` | Copy design assets to `public/t/` and bundle their HTML |
| `npm run migrate` | Create/update database tables (safe to re-run) |

## Layout

| Path | Contents |
|---|---|
| `app/` | Pages and API routes (dashboard, review, `/p/<slug>` live pages) |
| `components/review/` | Review screen: comments, editing, approvals, history |
| `lib/` | Database, auth, content model, renderer |
| `scripts/` | Template sync and migrations |
| `library/` | Submodule: pageproof-pages (page designs) |
