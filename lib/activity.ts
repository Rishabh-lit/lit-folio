import "server-only";
import { accessiblePages, type Viewer } from "./auth";
import { sql } from "./db";
import { pagePaths } from "./serve-page";
import { statusOf } from "./status";

/** Something another person did on a page the viewer can open. Built from comments, drafts and
 *  versions, so nothing extra has to be recorded when it happens. */
export type Activity = {
  id: string;
  kind: "comment" | "reply" | "submitted" | "approved" | "rejected" | "published" | "status";
  pageId: string;
  pageTitle: string;
  /** Review address, e.g. /review/dr-amie/t2-sales-page */
  href: string;
  actor: string;
  /** Comment text, review note, or version note. */
  text: string | null;
  at: string;
  unread: boolean;
};

const WINDOW_DAYS = 30;

/** Pages the viewer can open, and which of them they can approve changes on. */
async function scope(viewer: Viewer) {
  if (viewer.isAdmin) {
    const ids = (await sql`SELECT id FROM pages WHERE deleted_at IS NULL`).map((r) => r.id as string);
    return { ids, approver: new Set(ids) };
  }
  const access = await accessiblePages(viewer.email, viewer.isTeam);
  return { ids: access.map((a) => a.page_id), approver: new Set(access.filter((a) => a.role === "team").map((a) => a.page_id)) };
}

/** Recent activity by other people, newest first, with read state. */
export async function getActivity(viewer: Viewer, limit = 50): Promise<Activity[]> {
  const { ids, approver } = await scope(viewer);
  if (!ids.length) return [];
  const approverIds = [...approver];
  // Page status is hidden from team members, so are its notifications.
  const statusIds = viewer.isTeam ? [] : ids;
  const me = viewer.email;

  const [state] = await sql`
    INSERT INTO notification_state (email, read_before) VALUES (${me}, now() - interval '3 days')
    ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email RETURNING read_before`;

  const rows = await sql`
    WITH events AS (
      -- comments and replies
      SELECT c.id::text, CASE WHEN c.parent_id IS NULL THEN 'comment' ELSE 'reply' END AS kind, c.page_id,
             c.author_name AS actor, c.body AS text, c.created_at AS at
      FROM comments c
      WHERE c.page_id = ANY(${ids}) AND c.author_email <> ${me}
      UNION ALL
      -- changes sent for approval (only people who can approve see these)
      SELECT d.id::text || ':s', 'submitted', d.page_id, d.author_name, NULL, d.submitted_at
      FROM drafts d
      WHERE d.page_id = ANY(${approverIds}) AND d.submitted_at IS NOT NULL AND d.author_email <> ${me}
      UNION ALL
      -- the viewer's own changes approved or sent back
      SELECT d.id::text || ':r', d.status, d.page_id, split_part(coalesce(d.reviewed_by, 'owner'), '@', 1), d.review_note, d.reviewed_at
      FROM drafts d
      WHERE d.page_id = ANY(${ids}) AND d.author_email = ${me} AND d.status IN ('approved', 'rejected')
        AND d.reviewed_at IS NOT NULL AND d.reviewed_by IS DISTINCT FROM ${me}
      UNION ALL
      -- new live versions (the author of an approved draft already got the 'approved' event)
      SELECT v.id::text, 'published', v.page_id, split_part(v.published_by, '@', 1), v.note, v.created_at
      FROM versions v LEFT JOIN drafts d ON d.id = v.draft_id
      WHERE v.page_id = ANY(${ids}) AND v.source <> 'import' AND v.published_by <> ${me}
        AND d.author_email IS DISTINCT FROM ${me}
      UNION ALL
      -- status changes (owner, admins and clients only)
      SELECT l.id::text, 'status', l.page_id, l.changed_by_name, l.status, l.created_at
      FROM page_status_log l
      WHERE l.page_id = ANY(${statusIds}) AND l.changed_by_email <> ${me}
    )
    SELECT e.*, p.title AS page_title, e.at > greatest(${state.read_before}::timestamptz, coalesce(s.seen_at, '-infinity')) AS unread
    FROM events e
    JOIN pages p ON p.id = e.page_id
    LEFT JOIN page_seen s ON s.page_id = e.page_id AND s.email = ${me}
    WHERE e.at > now() - make_interval(days => ${WINDOW_DAYS})
    ORDER BY e.at DESC
    LIMIT ${limit}`;

  const paths = await pagePaths([...new Set(rows.map((r) => r.page_id as string))]);
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    pageId: r.page_id,
    pageTitle: r.page_title,
    href: `/review${paths.get(r.page_id) ?? ""}`,
    actor: r.actor,
    text: r.kind === "status" ? statusOf(r.text).label : r.text ? String(r.text).slice(0, 160) : null,
    at: new Date(r.at).toISOString(),
    unread: r.unread,
  }));
}

/** Marks everything as read (the bell's "Mark all as read"). */
export async function markAllRead(email: string) {
  await sql`
    INSERT INTO notification_state (email, read_before) VALUES (${email}, now())
    ON CONFLICT (email) DO UPDATE SET read_before = now()`;
}

/** Records that the viewer opened a page; returns when they had last opened it (null if never). */
export async function markPageSeen(email: string, pageId: string): Promise<string | null> {
  const [row] = await sql`
    WITH prev AS (SELECT seen_at FROM page_seen WHERE email = ${email} AND page_id = ${pageId})
    INSERT INTO page_seen (email, page_id, seen_at) VALUES (${email}, ${pageId}, now())
    ON CONFLICT (email, page_id) DO UPDATE SET seen_at = now()
    RETURNING (SELECT seen_at FROM prev) AS previous`;
  return row?.previous ? new Date(row.previous).toISOString() : null;
}

/** When the viewer last opened a page, without updating it. */
export async function lastSeen(email: string, pageId: string): Promise<string | null> {
  const [row] = await sql`SELECT seen_at FROM page_seen WHERE email = ${email} AND page_id = ${pageId}`;
  if (row) return new Date(row.seen_at).toISOString();
  const [state] = await sql`SELECT read_before FROM notification_state WHERE email = ${email}`;
  return state ? new Date(state.read_before).toISOString() : null;
}

export type NotificationPrefs = { popups: boolean; sound: boolean; emailMode: "instant" | "daily" | "off" };

/** A person's notification settings (defaults: pop-ups on, instant emails). */
export async function getPrefs(email: string): Promise<NotificationPrefs> {
  const [row] = await sql`SELECT popups, sound, email_mode FROM notification_state WHERE email = ${email}`;
  return { popups: row?.popups ?? true, sound: row?.sound ?? true, emailMode: row?.email_mode ?? "instant" };
}

export async function savePrefs(email: string, prefs: NotificationPrefs) {
  await sql`
    INSERT INTO notification_state (email, read_before, popups, sound, email_mode) VALUES (${email}, now() - interval '3 days', ${prefs.popups}, ${prefs.sound}, ${prefs.emailMode})
    ON CONFLICT (email) DO UPDATE SET popups = EXCLUDED.popups, sound = EXCLUDED.sound, email_mode = EXCLUDED.email_mode,
      digest_sent_at = CASE WHEN EXCLUDED.email_mode = 'daily' AND notification_state.email_mode <> 'daily' THEN now() ELSE notification_state.digest_sent_at END`;
}
