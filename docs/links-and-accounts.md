# Links and accounts

## Links

| What | Link | Notes |
|---|---|---|
| **Live site** | https://lit-folio.vercel.app | Real data (Neon `main`). Clients use this. |
| Live dashboard | https://lit-folio.vercel.app/dashboard | Sign in with an invited email |
| **Review site** | https://lit-folio-review.vercel.app | `review` branch, **test data** (Neon `dev`). Public link, hidden from search engines; dashboard still needs a Lit Folio sign-in |
| Other test branches | `lit-folio-git-<branch>-rishabh-lit.vercel.app` | Hard-to-guess links, test data |
| Old address | `page-studio-rho.vercel.app` | Redirects permanently to lit-folio.vercel.app |
| GitHub repo | https://github.com/Rishabh-lit/lit-folio | Private. App + page designs (`library/`) |
| Pull requests | https://github.com/Rishabh-lit/lit-folio/pulls | |
| Old pages repo | https://github.com/Rishabh-lit/lit-folio-pages-archive | Archived (read-only). History of the pages before they moved into the app repo |
| Vercel project | https://vercel.com/rishabh-lit/lit-folio | Hosting, settings, environment variables |
| Resend terms page | https://vercel.com/rishabh-lit/~/integrations/accept-terms/resend | Already accepted |

### Page address pattern
- `/<client>/<page>`, e.g. `/dr-amie/t2-sales-page`
- `/<client>/<folder>/<subfolder>/<page>`, e.g. `/dr-amie/ab-test/collection-ab-test`
- Review screen: `/review/` + the same path
- `/<client>/<page>` always works as a short link; old/moved addresses redirect.

## Services and accounts

| Service | Used for | Account / email | Plan |
|---|---|---|---|
| GitHub | Code + page designs | **Rishabh-lit** | Free (private repo) |
| Vercel | Hosting, previews, scheduled jobs | Team **rishabh-lit**, user `rishabh-5937` (account email rishabh@legacyandimpact.com) | Hobby (free) |
| Neon | Database (`main` = live, `dev` = test copy) | Managed through Vercel (Storage → `page-studio-neon`) | Free |
| Clerk | Sign-in (app name **Lit Folio**) | Through Vercel → Integrations → Clerk → Open in Clerk | Free, **development mode** |
| Vercel Blob | Uploaded images | Vercel | Free |
| Resend | Notification emails | **rishabh.socialbeaker@gmail.com** (signed up directly) | Free: 3,000/month, 100/day |

### Lit Folio people
- **Owner:** rishabh.socialbeaker@gmail.com (Vercel setting `ADMIN_EMAILS`). Always full access.
- Team and clients are managed in the app: **Admin → Team** and **Admin → Client access** (bottom-left of the dashboard).

### Environment variables (Vercel → Settings → Environment Variables)
Names only — values are secret and never go in chat or in the repo. Neon also adds `PG*` / `POSTGRES_*` variables automatically.

| Name | Where | Purpose |
|---|---|---|
| `DATABASE_URL` | Production, Preview | Live database (previews ignore it and use `DATABASE_URL_PREVIEW`) |
| `DATABASE_URL_PREVIEW` | Preview | Test database (review site and branches) |
| `ADMIN_EMAILS` | All | Owner account(s) |
| `CLERK_SECRET_KEY`, `NEXT_PUBLIC_CLERK_*` | All | Sign-in |
| `BLOB_READ_WRITE_TOKEN` | All | Image uploads |
| `RESEND_API_KEY` | Production, Preview | Sending emails |
| `CRON_SECRET` | Production | Protects the daily-summary job |
| `EMAIL_FROM` | *(not set yet)* | Sender address once a domain is verified |

Local files `.env.local` and `.env.development.local` hold copies for this computer and are never committed.
