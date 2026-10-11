import "server-only";
import { currentUser } from "@clerk/nextjs/server";
import { sql } from "./db";
import { HttpError } from "./errors";

export { HttpError, apiError } from "./errors";

export type Viewer = { email: string; name: string; isAdmin: boolean };
export type Role = "owner" | "editor" | "commenter";

const adminEmails = () =>
  (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);

export async function getViewer(): Promise<Viewer | null> {
  const user = await currentUser();
  if (!user) return null;
  const email = (user.primaryEmailAddress?.emailAddress ?? user.emailAddresses[0]?.emailAddress ?? "").toLowerCase();
  if (!email) return null;
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || email.split("@")[0];
  return { email, name, isAdmin: adminEmails().includes(email) };
}

/** A person's role on a page: invited to the page itself, to a folder above it, or to the whole client.
 *  The strongest grant wins (editor over commenter). */
export async function getRole(viewer: Viewer | null, pageId: string): Promise<Role | null> {
  if (!viewer) return null;
  if (viewer.isAdmin) return "owner";
  const rows = await sql`
    WITH RECURSIVE chain AS (
      SELECT f.id, f.parent_id FROM folders f JOIN pages p ON p.folder_id = f.id WHERE p.id = ${pageId}
      UNION ALL
      SELECT f.id, f.parent_id FROM folders f JOIN chain ON f.id = chain.parent_id
    )
    SELECT role FROM members WHERE page_id = ${pageId} AND email = ${viewer.email}
    UNION ALL
    SELECT fm.role FROM folder_members fm JOIN pages p ON p.id = ${pageId} AND p.client_id = fm.client_id
    WHERE fm.email = ${viewer.email} AND (fm.folder_id IS NULL OR fm.folder_id IN (SELECT id FROM chain))`;
  if (!rows.length) return null;
  return rows.some((r) => r.role === "editor") ? "editor" : "commenter";
}

/** Every page a person can open, with their strongest role on each. */
export async function accessiblePages(email: string): Promise<{ page_id: string; role: "editor" | "commenter" }[]> {
  return (await sql`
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
    SELECT page_id, CASE WHEN bool_or(role = 'editor') THEN 'editor' ELSE 'commenter' END AS role FROM grants GROUP BY page_id`) as {
    page_id: string; role: "editor" | "commenter";
  }[];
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
  const page = (await sql`SELECT * FROM pages WHERE id = ${pageId}`)[0];
  if (!page) throw new HttpError(404, "Page not found");
  const role = await getRole(viewer, pageId);
  if (!can[need](role)) throw new HttpError(403, "You don't have access to do that");
  return { viewer, role: role!, page };
}
