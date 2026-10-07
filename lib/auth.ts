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

export async function getRole(viewer: Viewer | null, pageId: string): Promise<Role | null> {
  if (!viewer) return null;
  if (viewer.isAdmin) return "owner";
  const rows = await sql`SELECT role FROM members WHERE page_id = ${pageId} AND email = ${viewer.email}`;
  return (rows[0]?.role as Role) ?? null;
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
