# Owner's standing rules

These apply to everyone working on Lit Folio, including AI assistants.

## Always ask the owner first
- **Domains and addresses** (new domains, subdomains, sender addresses).
- **Naming** (project, resource, repo, product and page names).
- **Which email ID or account** to use for any service, sign-up, invite or test login.
- **Every main point**: anything client-facing, account-related, a new service/provider, schedules, defaults that affect people.
- **Going live:** never merge into `main` or deploy to production without the owner saying so (e.g. "go live").

Small implementation details can use sensible defaults; decisions above get a question with options and a recommendation.

## Email and accounts
- **Never use ai@legacyandimpact.com** to set up anything (accounts, admin settings, sign-ups, sender, tests).
  Don't add special code to block it either — just never use it.
- Use **rishabh.socialbeaker@gmail.com** for accounts and services, and still say which account before creating one.
- Never paste API keys or passwords into chat; they go straight into Vercel's environment variables.

## Building pages
- **Figma review first:** for every new Figma link, send the review report ([library/FIGMA_REVIEW.md](../library/FIGMA_REVIEW.md))
  and wait for answers before writing code. QA fails a new page without an answered review.
- Finalize pages locally/on a branch first; check on the review site; owner approves going live.
- Images as WebP; responsive at real widths (1920, 1440, tablet, mobile).
