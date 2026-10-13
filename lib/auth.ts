import "server-only";
import { currentUser } from "@clerk/nextjs/server";
import { sql } from "./db";
import { HttpError } from "./errors";

export { HttpError, apiError } from "./errors";

/** isOwner: permanent owner (ADMIN_EMAILS). isAdmin: owner or a team admin — sees and manages everything.
 *  isTeam: a team member — reviews and publishes only what's assigned to them. */
export type Viewer = { email: string; name: string; isAdmin: boolean; isOwner?: boolean; isTeam?: boolean };
export type Role = "owner" | "editor" | "commenter";
/** Stored grant roles. 'team' = a team member's assignment (acts as owner on those pages). */
export type GrantRole = "team" | "editor" | "commenter";

export const ownerEmails = () =>
  (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);

export async function getViewer(): Promise<Viewer | null> {
  const user = await currentUser();
  if (!user) return null;
  const email = (user.primaryEmailAddress?.emailAddress ?? user.emailAddresses[0]?.emailAddress ?? "").toLowerCase();
  if (!email) return null;
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || email.split("@")[0];
  const isOwner = ownerEmails().includes(email);
  const [team] = isOwner ? [] : await sql`SELECT role FROM team WHERE email = ${email}`;
  return { email, name, isOwner, isAdmin: isOwner || team?.role === "admin", isTeam: team?.role === "member" };
}

const strongest = (roles: string[]): GrantRole | null =>
  roles.includes("team") ? "team" : roles.includes("editor") ? "editor" : roles.length ? "commenter" : null;

/** Stored grants that reach a page: on the page itself, a folder above it, or the whole client. */
async function pageGrants(email: string, pageId: string): Promise<string[]> {
  const rows = await sql`
    WITH RECURSIVE chain AS (
      SELECT f.id, f.parent_id FROM folders f JOIN pages p ON p.folder_id = f.id WHERE p.id = ${pageId}
      UNION ALL
      SELECT f.id, f.parent_id FROM folders f JOIN chain ON f.id = chain.parent_id
    )
    SELECT role FROM members WHERE page_id = ${pageId} AND email = ${email}
    UNION ALL
    SELECT fm.role FROM folder_members fm JOIN pages p ON p.id = ${pageId} AND p.client_id = fm.client_id
    WHERE fm.email = ${email} AND (fm.folder_id IS NULL OR fm.folder_id IN (SELECT id FROM chain))`;
  return rows.map((r) => r.role as string);
}

/** A person's role on a page. The strongest grant wins; a team member's assignment makes them the
 *  page's owner (approve and publish), but only while they're still on the team. */
export async function getRole(viewer: Viewer | null, pageId: string): Promise<Role | null> {
  if (!viewer) return null;
  if (viewer.isAdmin) return "owner";
  const roles = (await pageGrants(viewer.email, pageId)).filter((r) => r !== "team" || viewer.isTeam);
  const best = strongest(roles);
  return best === "team" ? "owner" : best;
}

/** Every page a person can open, with their strongest stored role on each. */
export async function accessiblePages(email: string, isTeam = false): Promise<{ page_id: string; role: GrantRole }[]> {
  const rows = (await sql`
    WITH RECURSIVE shared AS (
      SELECT fm.folder_id AS id, fm.role FROM folder_members fm WHERE fm.email = ${email} AND fm.folder_id IS NOT NULL
      UNION ALL
      SELECT f.id, shared.role FROM folders f JOIN shared ON f.parent_id = shared.id
    ), grants AS (
      SELECT page_id, role FROM members WHERE email = ${email}
      UNION ALL
      SELECT p.id, shared.role FROM pages p JOIN shared ON p.folder_id = shared.id
      UNION ALL
      SELECT p.id, fm.role FROM folder_members fm JOIN pages p ON p.client_id = fm.client_id WHERE fm.email = ${email} AND fm.folder_id IS NULL
    )
    SELECT page_id, array_agg(role) AS roles FROM grants
    WHERE (${isTeam} OR role <> 'team') AND page_id IN (SELECT id FROM pages WHERE deleted_at IS NULL)
    GROUP BY page_id`) as { page_id: string; roles: string[] }[];
  return rows.map((r) => ({ page_id: r.page_id, role: strongest(r.roles)! }));
}

/** Whether the viewer may share a page / folder / whole client with clients: admins anywhere,
 *  team members inside what's assigned to them. */
export async function canManage(viewer: Viewer | null, target: { pageId: string } | { clientId: string; folderId: string | null }) {
  if (!viewer) return false;
  if (viewer.isAdmin) return true;
  if (!viewer.isTeam) return false;
  if ("pageId" in target) return (await pageGrants(viewer.email, target.pageId)).includes("team");
  const rows = await sql`
    WITH RECURSIVE chain AS (
      SELECT id, parent_id FROM folders WHERE id = ${target.folderId}
      UNION ALL
      SELECT f.id, f.parent_id FROM folders f JOIN chain ON f.id = chain.parent_id
    )
    SELECT 1 FROM folder_members WHERE email = ${viewer.email} AND role = 'team' AND client_id = ${target.clientId}
      AND (folder_id IS NULL OR folder_id IN (SELECT id FROM chain))`;
  return rows.length > 0;
}

export const can = {
  comment: (role: Role | null) => role !== null,
  edit: (role: Role | null) => role === "owner" || role === "editor",
  publish: (role: Role | null) => role === "owner",
};


/** Loads viewer + role for an API route, throwing 401/403/404 as needed. */
export async function requirePageAccess(pageId: string, need: keyof typeof can = "comment") {
  const viewer = await getViewer();
  if (!viewer) throw new HttpError(401, "Sign in required");
  const page = (await sql`SELECT * FROM pages WHERE id = ${pageId} AND deleted_at IS NULL`)[0];
  if (!page) throw new HttpError(404, "Page not found");
  const role = await getRole(viewer, pageId);
  if (!can[need](role)) throw new HttpError(403, "You don't have access to do that");
  return { viewer, role: role!, page };
}
