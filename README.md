# Lit Folio — App

The platform behind Lit Folio: share pages with clients for comments, content edits,
approvals and version history.

- **Stack:** Next.js (App Router) on Vercel · Neon Postgres · Clerk (login) · Vercel Blob (uploads)
- **Page designs** live in `library/clients/<client>/<page>/` (see [library/README.md](library/README.md)).
- **Project notes** (links, accounts, rules, workflow, roles, notifications, decisions, to-do): [docs/README.md](docs/README.md).

## Getting started

```bash
git clone https://github.com/Rishabh-lit/lit-folio.git
cd lit-folio
npm install
vercel link            # link to the Vercel project (owner access needed)
vercel env pull        # writes .env.local (never committed)
# create .env.development.local for the Neon dev branch (see "Local database" below)
npm run dev            # syncs designs from library/, then starts http://localhost:3000
```


## How a page goes live

1. **Figma review first:** send the owner the report from [library/FIGMA_REVIEW.md](library/FIGMA_REVIEW.md) and wait for
   answers; record them in the page's `page.json` (`review`). QA fails a new page whose review isn't answered.
2. Build the page in `library/clients/<client>/<page>/` on a work branch (`page/<client>-<page>`) and run `npm run qa`.
3. Merge the work branch into **`review`** → **https://lit-folio-review.vercel.app** shows it, on the Neon `dev` database.
4. The owner checks it there. Merging **`review` into `main`** is the approval → **https://lit-folio.vercel.app** (live).

Nobody merges into `main` or deploys to production without the owner's OK.

## Page addresses

| Site | Address | Database |
|---|---|---|
| Live | `https://lit-folio.vercel.app` | Neon `main` (live) |
| Review | `https://lit-folio-review.vercel.app` (the `review` branch; public link, hidden from search engines, Lit Folio sign-in for the dashboard) | Neon `dev` (test copy) |
| Any other branch | `lit-folio-git-<branch>-rishabh-lit.vercel.app` (hard-to-guess link, hidden from search engines) | Neon `dev` |

Both sites use the same paths:

- Page without a folder: `/<client>/<page>` — e.g. `/dr-amie/t2-sales-page`
- Page in folders: `/<client>/<folder>/<subfolder>/<page>` — e.g. `/dr-amie/shopify/landing-pages/collection-ab-test`
- Review screen: `/review/` + the same path

Clients, folders and pages each have a URL name (editable in the dashboard). Page URL names are unique per
client, so the last part of an address always identifies the page: `/<client>/<page>` works as a **short link**,
and addresses with outdated folders redirect to the current one. Reserved client names: `dashboard`, `review`,
`sign-in`, `sign-up`, `api`, `t`, `p`.

Old links never break: `/p/<old-slug>`, renamed clients/pages (`redirects` table), moved pages, renamed folders,
and the old domain `page-studio-rho.vercel.app` all redirect permanently to the current address.

## Sharing

Invite people by email as **can comment** or **can edit content** (never the design) at three levels:

| Share | Where | Opens |
|---|---|---|
| A page | page row → **Share** | that page |
| A folder | folder menu → **Share folder** | every page in the folder and its subfolders, including pages added later |
| A whole client | client menu → **Share client** | every page of that client, including pages added later |

The strongest invitation wins (editor over commenter). Moving a page out of a shared folder takes it out of
that share; deleting a folder removes its share. **Admin → Client access** (bottom-left of the dashboard) lists everyone with what they can
open, filterable by email and client, and removes access per item or from everything at once (an
unaccepted invitation email is cancelled when someone has nothing left). On the **review site**, **Admin →
Refresh test data** copies all live data into the test database (`lib/test-data.ts`; reads live only).

## Team

**Admin → Team** manages the people who work with you:

- **Owner**: the `ADMIN_EMAILS` account(s). Always full access, can't be removed in the app.
- **Admin**: sees and manages everything, including the team.
- **Team member**: sees only the clients, folders or pages assigned to them. There they can comment, edit,
  approve and publish changes, and share with clients (page-level `owner` role). They can't create, move
  or delete pages/folders, and don't see other clients. Stored as role `team` in `members` / `folder_members`;
  removing someone from the team disables their assignments immediately.

## Notifications

Built from existing data (comments, drafts, versions) — nothing extra is recorded when things happen.

- **Bell** (top bar and review screen): the last 30 days of activity by *other people* on pages you can
  open (comments, replies, changes sent for approval, your changes approved/sent back, new versions
  published), with an unread count. Refreshes every minute and on tab focus. **Mark all as read** clears it.
- **Dashboard**: a blue dot and "N new" on pages with unseen activity; filter **New activity**.
- **Review screen**: "New" tags on comments and replies since your last visit, and a dot on the Comments tab.
- Opening a page's review screen marks its activity as seen (`page_seen`); the bell's baseline lives in
  `notification_state`. Approval requests only show to people who can approve.
- **Pop-ups**: corner messages for new activity while you use Lit Folio (bell polls every 30 s; the open
  review screen every 20 s for its own comments). Default on.
- **Email** (Resend via Vercel Marketplace, resource `lit-folio-email`, env `RESEND_API_KEY`): instant emails
  for comments, replies, approval requests, approvals and new versions (sent after the response with
  `after()`), or a **daily summary** at 9 AM India (`vercel.json` cron 03:30 UTC → `/api/cron/digest`,
  needs `CRON_SECRET`). Default instant. Sender `Lit Folio <onboarding@resend.dev>` (test sender — only the
  Resend account owner receives mail until a domain is verified; then set `EMAIL_FROM`). Without
  `RESEND_API_KEY` emails are skipped and logged.
- **Notification settings** (`/dashboard/settings`, linked from the bell): each person chooses pop-ups on/off
  and email instant / daily / off.

## Local database

Local development always uses the Neon **`dev` branch** — a copy of live data that's safe to change.
`.env.development.local` (git-ignored) holds it:

```
DATABASE_URL="<dev branch connection string>"
DATABASE_ENV=dev
```

Vercel **previews** use the same `dev` branch via `DATABASE_URL_PREVIEW` (Preview environment only) and refuse
to start without it. Production uses the live `DATABASE_URL`.

Get the connection string with `npx neonctl connection-string dev --project-id <NEON_PROJECT_ID> --pooled`.
**Safety lock:** if local development is ever pointed at the live database, every database call fails
with a clear error. Migrations only run against live data during a real Vercel build.
**Refresh `dev` from live data:** `npm run db:refresh-dev` (about 20 seconds). It resets the `dev` branch to an
exact copy of the live data, then re-applies the current branch's database updates. It only ever touches `dev`
(refuses if the dev settings point at the live database) and keeps the same connection string. Needs Neon
signed in once on the computer (`npx neonctl auth`). Run it whenever test data feels out of date.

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
| `npm run db:refresh-dev` | Reset the `dev` branch to a fresh copy of live data (then migrate it) |
| `npm run qa -- <client>/<page>` | Automated page QA (see above) |

## Layout

| Path | Contents |
|---|---|
| `app/` | Pages and API routes: dashboard, `/review/<client>/<page>`, live pages at `/<client>/<page>` |
| `components/review/` | Review screen: comments, editing, approvals, history |
| `lib/` | Database, auth, content model, renderer |
| `scripts/` | Template sync and migrations |
| `library/` | Page designs by client (HTML/CSS/JS, optimised assets, page.json) |
