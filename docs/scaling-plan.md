# Scaling plan — capacity today and what to improve

Last reviewed: 13 Oct 2026. Numbers come from the providers' pricing/limits pages (sources at the end) and
from Lit Folio's own data (live database: 9 MB, 9 pages, 17 versions averaging ~2.5 KB, 44 comments).
Estimates are rough — check real usage monthly (see *How to monitor*).

## 1. Capacity of the current setup (no changes)

Current setup: Vercel **Hobby**, Neon **Free**, Clerk **development instance**, Resend **Free** with the test
sender, Vercel Blob (Hobby allowance).

| | Comfortable | Hard stop / risk |
|---|---|---|
| **Accounts** (owner + team + clients) | up to ~30 | **100** — Clerk development instances refuse new sign-ups after 100 users |
| **People active at the same time** | ~20–30 | ~150+ online can hit Clerk's dev limit of 100 back-end requests / 10 s (every page check asks Clerk who the user is) |
| **Hours Lit Folio is in use per day** (anyone with a tab open) | up to ~12 h/day | Neon Free = 100 compute-hours/month at 0.25 CU ≈ **400 awake hours/month (~13 h/day)**, shared by live + test. Over it, the database stops until next month — **live pages go down too** |
| **Open-tab time across all users** | up to ~3,000 tab-hours/month | Vercel Hobby = 1M function calls + 4 CPU-hours/month. Each open tab makes ~120–220 calls/hour (notification checks every 30 s, review screen every 20 s). Over it, Vercel **pauses the project for 30 days** |
| **Pages** | hundreds | Not a real limit: content is small (1 GB database ≈ thousands of pages with full history). Each design adds ~10 KB of HTML + its images to the build; fine into the hundreds |
| **Uploaded images** | ~2,000 | Blob 1 GB storage (≈ 2,000–5,000 web images), 2,000 uploads/month, 10 GB image traffic/month |
| **Public page views** | ~30,000/month | Vercel 100 GB transfer/month ≈ 50,000–100,000 views of a 1–2 MB page; live pages are cached for 10 s at the edge |
| **Emails** | — | Resend Free: 100/day, 3,000/month; test sender delivers **only to the owner's inbox** |

**In practice:** good speed and stability for **about 20–30 users and a few hundred pages**, as long as people
don't leave Lit Folio tabs open all day and activity isn't spread across most of the 24 hours. Rule of thumb:
**users × hours each keeps a tab open per working day × 22 ≤ ~3,000** (e.g. 30 users × 4 h = 2,640 ✓;
30 users × 8 h = 5,280 ✗).

### Page speed today
- **Live pages (visitors):** fast when cached (served from Vercel's edge). The first view after a quiet period
  can take ~0.5–1.5 s extra while the database wakes up (it sleeps after 5 idle minutes).
- **Location:** database and functions are in the US East (aws-us-east-1) → quick for US clients; ~250 ms extra
  per request for the team in India.
- **Dashboard / review screen:** fine at this size; the dashboard loads all pages at once, good up to ~1,000 pages.

### Also note
- **Vercel Hobby is for non-commercial, personal use only.** Client work counts as commercial → plan for Pro.

## 2. Improvements backlog (in priority order)

Status: ☐ not started · ◐ in progress · ☑ done. Every item goes branch → review site → owner's "go live".

### A. Free code changes (biggest effect, no cost)
| # | Item | Why | Effort |
|---|---|---|---|
| ☐ A1 | **Calmer notification checks**: every 60 s when visible, every 3–5 min in a background tab, stop after 15 min with no activity; combine the bell and review-screen checks into one | Cuts function calls and database awake-time 3–5× — the main thing that hits the free limits | ½ day |
| ☐ A2 | **Don't ask Clerk on every request**: put the user's email in the Clerk session token (custom claim) and read it locally | Faster pages, avoids Clerk's request limit | ½ day |
| ☐ A3 | **Cache live pages until the next publish** (long edge cache; we already refresh it on publish) | Visitors never wake the database; faster first view | ½ day |
| ☐ A4 | **Smarter emails**: group several comments into one email (e.g. 10-minute digest); default clients to the daily summary | Stays under 100 emails/day | ½–1 day |
| ☐ A5 | **Compress uploads** in the browser (resize to the slot's recommended size, WebP) | Smaller Blob storage and faster pages | ½ day |
| ☐ A6 | **"View as…"** for admins (see a client's / team member's dashboard read-only) | Support without Clerk impersonation (5/month on Hobby) | ½ day |
| ☐ A7 | **Weekly content backup** to a private repo (planned Phase 4) | Safety net beyond Neon's 6-hour history | ½ day |

### B. Setup changes (small cost, needs owner decisions)
| # | Item | Why | Cost | Decision needed |
|---|---|---|---|---|
| ☐ B1 | **Own domain** (e.g. `folio.yourcompany.com`) | Needed for B2 and B3; cleaner page links | ~$10–15/year | Which domain and address |
| ☐ B2 | **Clerk production instance** on that domain | Removes the 100-user cap, 10× request limit, no "Development mode" label, secure cookies. Everyone signs up again once (access is matched by email, nothing else changes) | Free up to 50,000 users/month | Go-ahead + domain |
| ☐ B3 | **Verify the domain in Resend**, set `EMAIL_FROM` | Emails reach team and clients, not only the owner | Free (3,000/month) | Sender address, e.g. `notifications@…` |
| ☐ B4 | **Vercel Pro** | Required for commercial use; 10× function/CPU allowance; spend alerts | $20/month | When to start |
| ☐ B5 | **Neon Launch** (pay as you go) if compute nears 100 h/month | No risk of the database stopping | ~$5–20/month at this size | Only if A1–A3 aren't enough |
| ☐ B6 | **Resend Pro** if emails exceed 100/day after A4 | No daily cap | $20/month | Only if needed |
| ☐ B7 | Optional: run functions closer to India, or add a read replica | Faster for the India team | varies | Later |

### Suggested order
1. **Now (free):** A1, A2, A3 → comfortably ~50–80 users on free plans.
2. **Before more than ~30 users or any paying client:** B1 → B2 + B3 → B4.
3. **At ~200 users:** A4, A5; watch Neon and Resend usage; B5/B6 only if needed.

## 3. Login options (if we ever leave Clerk)

| Option | Free limit | Pros | Cons | Switch effort |
|---|---|---|---|---|
| **Clerk production** (recommended) | 50,000 users/month | No code changes; invitations and sign-in screens built in | Needs own domain; "Secured by Clerk" badge, 7-day sessions, no MFA/passkeys/SMS on free | Hours |
| **Neon Auth** (managed Better Auth) | 60,000 users/month | Inside our Neon database, no extra vendor, our region supported | Uses Neon compute hours; newer; we build invitations/emails | 1–2 days |
| **Better Auth** (self-hosted, open source) | Unlimited | No vendor limits; full control; backed by Vercel | We maintain security, screens, invitations, emails | 2–3 days |
| Supabase Auth | 50,000 users/month | Mature | Second database vendor; free projects pause after 7 inactive days | Medium |
| WorkOS AuthKit | 1,000,000 users/month | Huge free tier | Own domain costs $99/month | Medium |
| Auth.js (NextAuth) | Unlimited | Free | Maintenance mode (now under Better Auth) | Medium — not recommended |

Clerk free-plan details worth knowing: 3 dashboard seats; **5 user impersonations/month** (sign in as a user to
see what they see — anything done counts as that user); fixed 7-day sessions; 1-day logs; Pro is $20–25/month.

## 4. How to monitor (monthly)
- **Vercel** → project → Usage: function invocations (limit 1M), Active CPU (4 h), transfer (100 GB), Blob.
- **Neon** (Vercel → Storage → the database → Open in Neon) → Usage: compute hours (limit 100/month), storage.
- **Clerk** dashboard → Users: total count (dev cap 100).
- **Resend** dashboard → emails sent per day (100) / month (3,000).
- Warning signs: Vercel limit emails, Neon "compute suspended", Clerk sign-up errors, emails missing.

## Sources
[Clerk pricing](https://clerk.com/pricing) ·
[Clerk environments (dev cap)](https://clerk.com/docs/guides/development/managing-environments.md) ·
[Clerk system limits](https://clerk.com/docs/guides/how-clerk-works/system-limits.md) ·
[Neon pricing](https://neon.com/pricing) · [Neon Auth](https://neon.com/docs/auth/overview) ·
[Vercel Hobby](https://vercel.com/docs/plans/hobby) · [Vercel Blob pricing](https://vercel.com/docs/vercel-blob/usage-and-pricing) ·
[Resend pricing](https://resend.com/pricing) · [WorkOS pricing](https://workos.com/pricing) ·
[Auth.js joins Better Auth](https://www.better-auth.com/blog/authjs-joins-better-auth)
