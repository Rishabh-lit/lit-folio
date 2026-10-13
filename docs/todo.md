# To do and known limits

Capacity estimates and the prioritised improvements backlog are in [scaling-plan.md](scaling-plan.md).

## Waiting on a decision
- **Email domain**: verify a domain in Resend so emails reach team and clients (owner picks domain + sender address;
  then set `EMAIL_FROM`).
- **Custom domain for the app** (e.g. folio.<company>.com): removes Clerk's "Development mode" and is needed for
  Clerk production.
- **Code-only sign-in**: optional Clerk setting (email code, no passwords).

## Planned
- Weekly content backups to a private repo (Phase 4).
- Compress uploaded images automatically.
- Vercel Pro when Lit Folio is used commercially (Hobby is for non-commercial use) — also allows a private review site.

## Known limits (free plans)
- Vercel Hobby: scheduled jobs once a day; preview protection is all-or-nothing (currently off).
- Resend free: 3,000 emails/month, 100/day; test sender only delivers to the account owner.
- Neon resource is still labelled `page-studio-neon` in Vercel (label only; no rename option there).
- Clerk development mode label on the sign-in box.
