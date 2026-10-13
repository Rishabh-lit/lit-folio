# Access, sharing and team

## Roles

| Role | Who | Sees | Can do |
|---|---|---|---|
| **Owner** | rishabh.socialbeaker@gmail.com (`ADMIN_EMAILS`) | Everything | Everything; can't be removed in the app |
| **Admin** | Added in **Admin → Team** | Everything | Everything, including managing the team |
| **Team member** | Added in **Admin → Team** with clients/folders/pages | Only what's assigned | Comment, edit content, approve and publish client changes, share those pages with clients. Can't create/move/delete pages or folders, or see other clients |
| **Client: can edit content** | Invited via Share | Only what's shared | Comment; change text, images, links (never design); changes go for approval |
| **Client: can comment** | Invited via Share | Only what's shared | Comment, reply, resolve |

The strongest access wins (e.g. "comment" on a folder + "edit" on one page = can edit that page).

## Sharing levels
- **Page** → that page.
- **Folder** → every page in it and its subfolders, **including pages added later**.
- **Whole client** → every page of that client, including later ones.

Moving a page out of a shared folder removes it from that share; deleting a folder removes its share.

## Page status
Dashboard column **Status**: Not started · Design · Development · In progress · Waiting on client · In review ·
On hold · Live / Done. The owner, admins and the page's **clients** can change it (click the coloured pill);
**team members don't see it**. Filter: page filter → *Status: …*. Each change is logged (hover the pill for who
and when) and shows in the bell for the others (not team members).

## Duplicate and Trash
- **Duplicate** (page ⋯ menu): admins, and team members on pages they manage. Makes "<name> (copy)" in the same
  folder with URL `<slug>-copy`, the same design and the original's **live content** as version 1 — no comments,
  history, drafts or invitations. A team member with page-only access manages the copy too.
- **Delete page** (admins only) moves it to **Admin → Trash**: hidden everywhere, link stops working, but content,
  versions, comments and access are kept. **Preview** (admins only) shows it as it last looked live, with an
  "In Trash" banner. **Restore** brings it back with the same link. After **30 days** the
  daily job deletes it for good (or **Delete forever** sooner). Clients and team members can't delete.

## Screens (bottom-left of the dashboard, admins only)
- **Client access**: everyone invited (not the team), one row per person; click to see/remove items or
  "Remove from everything". Filter by email or client.
- **Team**: add people as Admin or Team member, assign clients/folders/pages, switch role, remove from team.
  A team person's row also lists any **invitations sent with Share** ("Also invited with Share"), with Remove,
  because those are separate from team access and stay until removed. Client access tags such people **Team**.
- **Refresh test data** (review site only): copies live data into the review site's test database.

## Signing in
- People sign in at the dashboard link with the **exact invited email**.
- Invitations come from Clerk (check spam). If an account already exists with a password: "Use another method"
  (email code) or "Forgot password?".
- Optional: in Clerk, turn on **email verification code** sign-in and turn off passwords for code-only login.
- Clerk is in **development mode** (orange label on the sign-in box) until a custom domain is set up.
