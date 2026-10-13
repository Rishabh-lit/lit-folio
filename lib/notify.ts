import "server-only";
import { ownerEmails, type Viewer } from "./auth";
import { getActivity, type Activity } from "./activity";
import { sql } from "./db";
import { layout, sendEmails, type Email } from "./email";
import { pagePath } from "./serve-page";

export type NotifyKind = "comment" | "reply" | "submitted" | "approved" | "rejected" | "published";

/** Everyone who can open a page, and whether they can approve changes on it. */
async function audience(pageId: string): Promise<Map<string, { approver: boolean }>> {
  const rows = await sql`
    WITH RECURSIVE chain AS (
      SELECT f.id, f.parent_id FROM folders f JOIN pages p ON p.folder_id = f.id WHERE p.id = ${pageId}
      UNION ALL
      SELECT f.id, f.parent_id FROM folders f JOIN chain ON f.id = chain.parent_id
    ), grants AS (
      SELECT email, role FROM members WHERE page_id = ${pageId}
      UNION ALL
      SELECT fm.email, fm.role FROM folder_members fm JOIN pages p ON p.id = ${pageId} AND p.client_id = fm.client_id
      WHERE fm.folder_id IS NULL OR fm.folder_id IN (SELECT id FROM chain)
    )
    SELECT g.email, g.role, t.role AS team_role FROM grants g LEFT JOIN team t ON t.email = g.email
    UNION ALL
    SELECT email, 'admin', role FROM team WHERE role = 'admin'`;
  const out = new Map<string, { approver: boolean }>();
  for (const email of ownerEmails()) out.set(email, { approver: true });
  for (const r of rows) {
    // A 'team' assignment only counts while the person is still a team member.
    if (r.role === "team" && r.team_role !== "member") continue;
    const approver = r.role === "admin" || r.role === "team";
    out.set(r.email, { approver: approver || (out.get(r.email)?.approver ?? false) });
  }
  return out;
}

/** People's email setting (default: instant). */
async function emailModes(emails: string[]): Promise<Map<string, string>> {
  if (!emails.length) return new Map();
  const rows = await sql`SELECT email, email_mode FROM notification_state WHERE email = ANY(${emails})`;
  return new Map(rows.map((r) => [r.email as string, r.email_mode as string]));
}

const SUBJECT: Record<NotifyKind, (actor: string, page: string) => string> = {
  comment: (a, p) => `${a} commented on ${p}`,
  reply: (a, p) => `${a} replied on ${p}`,
  submitted: (a, p) => `${a} sent changes for approval on ${p}`,
  approved: (a, p) => `${a} approved your changes on ${p}`,
  rejected: (a, p) => `${a} sent back your changes on ${p}`,
  published: (a, p) => `${a} published a new version of ${p}`,
};

/** Instant emails for something that just happened on a page. Call after the response (via `after`). */
export async function notifyInstant(input: {
  pageId: string; kind: NotifyKind; actorEmail: string; actorName: string; text?: string | null;
  /** For approved / rejected: the person whose changes were reviewed. */
  draftAuthor?: string; origin: string;
  /** People who shouldn't get this email (e.g. they got a more specific one). */
  exclude?: string[];
}) {
  try {
    const [page] = await sql`SELECT title FROM pages WHERE id = ${input.pageId} AND deleted_at IS NULL`;
    if (!page) return;
    const people = await audience(input.pageId);
    let to = [...people.entries()]
      .filter(([email]) => email !== input.actorEmail && !input.exclude?.includes(email))
      .filter(([email, p]) =>
        input.kind === "submitted" ? p.approver
          : input.kind === "approved" || input.kind === "rejected" ? email === input.draftAuthor
            : true)
      .map(([email]) => email);
    const modes = await emailModes(to);
    to = to.filter((email) => (modes.get(email) ?? "instant") === "instant");
    if (!to.length) return;

    const href = `${input.origin}/review${(await pagePath(input.pageId)) ?? ""}`;
    const subject = SUBJECT[input.kind](input.actorName, page.title);
    const { html, text } = layout({
      heading: subject,
      lines: input.text ? [`“${input.text.slice(0, 600)}”`] : [],
      button: { label: input.kind === "submitted" ? "Review changes" : "Open page", href },
      origin: input.origin,
    });
    await sendEmails(to.map((email): Email => ({ to: email, subject, html, text })));
  } catch (err) {
    console.warn("notify: instant email failed", err);
  }
}

/** Builds a Viewer for someone who isn't signed in right now (for the daily summary). */
async function viewerFor(email: string): Promise<Viewer> {
  const isOwner = ownerEmails().includes(email);
  const [team] = isOwner ? [] : await sql`SELECT role FROM team WHERE email = ${email}`;
  return { email, name: email.split("@")[0], isOwner, isAdmin: isOwner || team?.role === "admin", isTeam: team?.role === "member" };
}

const LINE: Record<Activity["kind"], string> = {
  comment: "commented on", reply: "replied on", submitted: "sent changes for approval on",
  approved: "approved your changes on", rejected: "sent back your changes on", published: "published a new version of",
  status: "changed the status of",
};

/** Daily summary for everyone who chose it: what's new since their last summary. */
export async function sendDailyDigests(origin: string) {
  const people = await sql`SELECT email, coalesce(digest_sent_at, now() - interval '1 day') AS since FROM notification_state WHERE email_mode = 'daily'`;
  let sent = 0;
  for (const person of people) {
    const since = new Date(person.since).getTime();
    const items = (await getActivity(await viewerFor(person.email), 200)).filter((a) => Date.parse(a.at) > since);
    await sql`UPDATE notification_state SET digest_sent_at = now() WHERE email = ${person.email}`;
    if (!items.length) continue;
    const pages = new Set(items.map((i) => i.pageId)).size;
    const subject = `Lit Folio: ${items.length} update${items.length === 1 ? "" : "s"} on ${pages} page${pages === 1 ? "" : "s"}`;
    const { html, text } = layout({
      heading: subject,
      lines: items.slice(0, 25).map((i) => `${i.actor} ${LINE[i.kind]} ${i.pageTitle}${i.text ? ` — “${i.text.slice(0, 120)}”` : ""}`)
        .concat(items.length > 25 ? [`…and ${items.length - 25} more`] : []),
      button: { label: "Open Lit Folio", href: `${origin}/dashboard` },
      origin,
    });
    await sendEmails([{ to: person.email, subject, html, text }]);
    sent++;
  }
  return { people: people.length, sent };
}

/** Public origin of the current request (https://lit-folio.vercel.app, the review site, or localhost). */
export function originOf(req: Request) {
  const url = new URL(req.url);
  const host = req.headers.get("x-forwarded-host") ?? url.host;
  const proto = req.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  return `${proto}://${host}`;
}
