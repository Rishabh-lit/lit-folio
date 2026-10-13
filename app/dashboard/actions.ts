"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { clerkClient } from "@clerk/nextjs/server";
import { sql } from "@/lib/db";
import { canManage, getRole, getViewer, HttpError, ownerEmails } from "@/lib/auth";
import { isStatus, statusOf } from "@/lib/status";
import { createPage, getPublished } from "@/lib/pages";
import { slugify, slugProblem } from "@/lib/slugs";
import { pagePath } from "@/lib/serve-page";

async function requireAdmin() {
  const viewer = await getViewer();
  if (!viewer?.isAdmin) throw new Error("Only admins can do this");
  return viewer;
}

export type FormState = { error?: string } | undefined;
export type ActionResult = { error?: string; id?: string; slug?: string };

const UUID = /^[0-9a-f-]{36}$/i;

/** Runs an admin-only mutation, turning thrown errors into `{ error }` for the UI. */
async function adminAction(fn: (viewer: Awaited<ReturnType<typeof requireAdmin>>) => Promise<ActionResult | void>): Promise<ActionResult> {
  try {
    const viewer = await requireAdmin();
    const result = (await fn(viewer)) ?? {};
    revalidatePath("/dashboard");
    return result;
  } catch (err) {
    if (err instanceof HttpError || (err instanceof Error && err.message === "Only admins can do this")) return { error: err.message };
    console.error(err);
    return { error: "Something went wrong" };
  }
}

const cleanName = (name: string) => {
  const value = name.trim().slice(0, 120);
  if (!value) throw new HttpError(400, "Name can't be empty");
  return value;
};

// ---- clients -------------------------------------------------------------------------------
/** Validates a client URL name and makes sure no other client uses it. */
async function clientSlug(raw: string, name: string, exceptId: string | null) {
  const slug = slugify(raw || name);
  const problem = slugProblem(slug, "client");
  if (problem) throw new HttpError(400, problem);
  const [other] = await sql`SELECT id FROM clients WHERE slug = ${slug} AND id IS DISTINCT FROM ${exceptId}`;
  if (other) throw new HttpError(409, `Another client already uses /${slug}`);
  return slug;
}

export async function createClientAction(name: string, slug = "") {
  return adminAction(async () => {
    const clean = cleanName(name);
    const [row] = await sql`INSERT INTO clients (name, slug) VALUES (${clean}, ${await clientSlug(slug, clean, null)}) RETURNING id`;
    return { id: row.id };
  });
}

/** Renames a client; changing its URL name leaves redirects so every shared page link keeps working. */
export async function renameClientAction(id: string, name: string, slug = "") {
  return adminAction(async () => {
    const clean = cleanName(name);
    const [current] = await sql`SELECT slug FROM clients WHERE id = ${id}`;
    if (!current) throw new HttpError(404, "Client not found");
    const next = await clientSlug(slug || current.slug, clean, id);
    if (next !== current.slug) {
      await sql`
        INSERT INTO redirects (client_slug, page_slug, page_id)
        SELECT ${current.slug}, p.slug, p.id FROM pages p WHERE p.client_id = ${id}
        ON CONFLICT (client_slug, page_slug) DO UPDATE SET page_id = EXCLUDED.page_id`;
    }
    await sql`UPDATE clients SET name = ${clean}, slug = ${next} WHERE id = ${id}`;
  });
}

export async function deleteClientAction(id: string) {
  return adminAction(async () => {
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM pages WHERE client_id = ${id}`;
    if (n > 0) throw new HttpError(409, `This client still has ${n} page${n === 1 ? "" : "s"} (including any in Trash). Move them, or delete them forever from Trash, first.`);
    await sql`DELETE FROM clients WHERE id = ${id}`;
  });
}

// ---- folders -------------------------------------------------------------------------------
/** Validates a folder URL name and makes sure no sibling folder (same client and parent) uses it. */
async function folderSlug(raw: string, name: string, clientId: string, parentId: string | null, exceptId: string | null) {
  const slug = slugify(raw || name);
  const problem = slugProblem(slug, "page");
  if (problem) throw new HttpError(400, problem);
  const [other] = await sql`
    SELECT 1 FROM folders WHERE client_id = ${clientId} AND parent_id IS NOT DISTINCT FROM ${parentId}
      AND slug = ${slug} AND id IS DISTINCT FROM ${exceptId}`;
  if (other) throw new HttpError(409, `Another folder here already uses “${slug}”`);
  return slug;
}

export async function createFolderAction(clientId: string, parentId: string | null, name: string, slug = "") {
  return adminAction(async () => {
    if (parentId && !(await sql`SELECT 1 FROM folders WHERE id = ${parentId} AND client_id = ${clientId}`).length) {
      throw new HttpError(400, "Parent folder not found");
    }
    const clean = cleanName(name);
    const [row] = await sql`
      INSERT INTO folders (client_id, parent_id, name, slug)
      VALUES (${clientId}, ${parentId}, ${clean}, ${await folderSlug(slug, clean, clientId, parentId, null)}) RETURNING id`;
    return { id: row.id };
  });
}

/** Renames a folder. Changing its URL name changes the addresses of pages inside; old addresses still
 *  resolve because a page's last address segment identifies it. */
export async function renameFolderAction(id: string, name: string, slug = "") {
  return adminAction(async () => {
    const [folder] = await sql`SELECT client_id, parent_id, slug FROM folders WHERE id = ${id}`;
    if (!folder) throw new HttpError(404, "Folder not found");
    const clean = cleanName(name);
    const next = await folderSlug(slug || folder.slug, clean, folder.client_id, folder.parent_id, id);
    await sql`UPDATE folders SET name = ${clean}, slug = ${next} WHERE id = ${id}`;
  });
}

/** Deletes a folder; its pages and subfolders move up to the parent folder (or the client root). */
export async function deleteFolderAction(id: string) {
  return adminAction(async () => {
    const [folder] = await sql`SELECT parent_id FROM folders WHERE id = ${id}`;
    if (!folder) throw new HttpError(404, "Folder not found");
    // Subfolders move up a level; rename any whose URL name clashes with a folder already there.
    for (const child of await sql`SELECT id, slug FROM folders WHERE parent_id = ${id}`) {
      let slug = child.slug;
      for (let n = 2; (await sql`SELECT 1 FROM folders WHERE client_id = (SELECT client_id FROM folders WHERE id = ${id})
          AND parent_id IS NOT DISTINCT FROM ${folder.parent_id} AND slug = ${slug}`).length; n++) slug = `${child.slug}-${n}`;
      await sql`UPDATE folders SET parent_id = ${folder.parent_id}, slug = ${slug} WHERE id = ${child.id}`;
    }
    await sql`UPDATE pages SET folder_id = ${folder.parent_id} WHERE folder_id = ${id}`;
    await sql`DELETE FROM folders WHERE id = ${id}`;
  });
}

// ---- pages -----------------------------------------------------------------------------------
export async function createPageAction(input: { clientId: string; folderId: string | null; title: string; slug: string; template: string }) {
  return adminAction(async (viewer) => {
    const page = await createPage(input, viewer);
    return { id: page.id, slug: page.slug };
  });
}

/** Rename, re-address and/or move a page (folderId null = client root). Old addresses redirect. */
export async function updatePageAction(id: string, input: { title: string; clientId: string; folderId: string | null; slug?: string }) {
  return adminAction(async () => {
    if (!UUID.test(input.clientId)) throw new HttpError(400, "Choose a client");
    if (input.folderId && !(await sql`SELECT 1 FROM folders WHERE id = ${input.folderId} AND client_id = ${input.clientId}`).length) {
      throw new HttpError(400, "That folder belongs to a different client");
    }
    const [current] = await sql`SELECT p.slug, c.slug AS client_slug, p.client_id FROM pages p JOIN clients c ON c.id = p.client_id WHERE p.id = ${id}`;
    if (!current) throw new HttpError(404, "Page not found");
    const slug = slugify(input.slug || current.slug);
    const problem = slugProblem(slug, "page");
    if (problem) throw new HttpError(400, problem);
    if ((await sql`SELECT 1 FROM pages WHERE client_id = ${input.clientId} AND slug = ${slug} AND id <> ${id}`).length) {
      throw new HttpError(409, "That client already has a page with this URL (check Trash too)");
    }
    const moved = slug !== current.slug || input.clientId !== current.client_id;
    if (moved) {
      await sql`
        INSERT INTO redirects (client_slug, page_slug, page_id) VALUES (${current.client_slug}, ${current.slug}, ${id})
        ON CONFLICT (client_slug, page_slug) DO UPDATE SET page_id = EXCLUDED.page_id`;
    }
    await sql`
      UPDATE pages SET title = ${cleanName(input.title)}, client_id = ${input.clientId}, folder_id = ${input.folderId}, slug = ${slug}, updated_at = now()
      WHERE id = ${id}`;
    if (moved) {
      // The new address now belongs to this page.
      await sql`DELETE FROM redirects r USING clients c WHERE c.id = ${input.clientId} AND r.client_slug = c.slug AND r.page_slug = ${slug}`;
    }
  });
}

/** Moves a page to Trash (admins only): hidden everywhere and its link stops working; restorable for 30 days. */
export async function deletePageAction(id: string) {
  return adminAction(async (viewer) => {
    await sql`UPDATE pages SET deleted_at = now(), deleted_by = ${viewer.email} WHERE id = ${id} AND deleted_at IS NULL`;
    revalidatePath("/dashboard/trash");
  });
}

/** Brings a page back from Trash, with the same link, content, history, comments and access. */
export async function restorePageAction(id: string) {
  return adminAction(async () => {
    await sql`UPDATE pages SET deleted_at = NULL, deleted_by = NULL WHERE id = ${id}`;
    revalidatePath("/dashboard/trash");
  });
}

/** Permanently deletes a page in Trash with its versions, drafts, comments and invites. */
export async function deletePageForeverAction(id: string) {
  return adminAction(async () => {
    await sql`DELETE FROM pages WHERE id = ${id} AND deleted_at IS NOT NULL`;
    revalidatePath("/dashboard/trash");
  });
}

/** Copies a page's design and current live content into a new page in the same folder (fresh history,
 *  no comments or invitations). Admins anywhere; team members on pages they manage. */
export async function duplicatePageAction(id: string): Promise<ActionResult> {
  try {
    const viewer = await getViewer();
    if (!viewer || !UUID.test(id) || !(await canManage(viewer, { pageId: id }))) return { error: "You can’t duplicate this page" };
    const [page] = await sql`SELECT client_id, folder_id, title, slug, template FROM pages WHERE id = ${id} AND deleted_at IS NULL`;
    if (!page) return { error: "Page not found" };
    const { content } = await getPublished(id);
    // First free URL name: <slug>-copy, <slug>-copy-2, …
    let slug = `${page.slug}-copy`.slice(0, 80);
    for (let n = 2; (await sql`SELECT 1 FROM pages WHERE client_id = ${page.client_id} AND slug = ${slug}`).length; n++) slug = `${page.slug}-copy-${n}`.slice(0, 80);
    const copy = await createPage(
      { clientId: page.client_id, folderId: page.folder_id, title: `${page.title} (copy)`, slug, template: page.template },
      viewer,
      { content, note: `Duplicated from “${page.title}”` }
    );
    // A team member whose access is to the original page only (not its folder) manages the copy too.
    if (viewer.isTeam && !(await canManage(viewer, { pageId: copy.id }))) {
      await sql`INSERT INTO members (page_id, email, role, invited_by) VALUES (${copy.id}, ${viewer.email}, 'team', ${viewer.email})`;
    }
    revalidatePath("/dashboard");
    return { id: copy.id, slug: copy.slug };
  } catch (err) {
    if (err instanceof HttpError) return { error: err.message };
    console.error(err);
    return { error: "Couldn’t duplicate the page" };
  }
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Emails an invitation so the person can create an account with this address. People who already
 *  have an account simply see the new pages on their dashboard next time they sign in. */
async function sendInvitation(email: string, path: string) {
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  try {
    const clerk = await clerkClient();
    await clerk.invitations.createInvitation({ emailAddress: email, redirectUrl: `${origin}${path}`, ignoreExisting: true });
  } catch (err) {
    console.warn("Clerk invitation not sent (user may already exist):", err);
  }
}

/** After access is removed: if the person has nothing left, cancel any invitation email they haven't accepted. */
async function revokeIfNoAccess(email: string) {
  const [left] = await sql`
    SELECT (SELECT count(*) FROM members WHERE email = ${email}) + (SELECT count(*) FROM folder_members WHERE email = ${email})
      + (SELECT count(*) FROM team WHERE email = ${email}) AS n`;
  if (Number(left.n) > 0) return;
  try {
    const clerk = await clerkClient();
    const { data } = await clerk.invitations.getInvitationList({ status: "pending", query: email });
    for (const inv of data) if (inv.emailAddress.toLowerCase() === email) await clerk.invitations.revokeInvitation(inv.id);
  } catch (err) {
    console.warn("Could not revoke pending invitation:", err);
  }
}

const revalidateSharing = (...paths: string[]) => {
  for (const path of ["/dashboard/access", "/dashboard/team", ...paths]) revalidatePath(path);
};

/** Signed-in viewer who may share this page / folder / client: admins anywhere, team members in their scope. */
async function requireManage(target: Parameters<typeof canManage>[1]) {
  const viewer = await getViewer();
  if (!viewer || !(await canManage(viewer, target))) throw new Error("You can't share this");
  return viewer;
}

const clientRole = (v: FormDataEntryValue | null) => (v === "editor" ? "editor" : "commenter");

export async function inviteMemberAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const pageId = String(formData.get("pageId"));
  if (!UUID.test(pageId)) return { error: "Page not found" };
  const viewer = await requireManage({ pageId }).catch(() => null);
  if (!viewer) return { error: "You can't share this page" };
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!EMAIL.test(email)) return { error: "Enter a valid email address" };

  const path = await pagePath(pageId);
  if (!path) return { error: "Page not found" };
  // A client invitation never downgrades a team member's assignment.
  await sql`
    INSERT INTO members (page_id, email, role, invited_by) VALUES (${pageId}, ${email}, ${clientRole(formData.get("role"))}, ${viewer.email})
    ON CONFLICT (page_id, email) DO UPDATE SET role = EXCLUDED.role WHERE members.role <> 'team'`;
  await sendInvitation(email, `/review${path}`);
  revalidateSharing(`/dashboard/pages/${pageId}`);
  return {};
}

/** Shares a folder (with everything inside it, including pages added later) or, without a folder, a whole client. */
export async function inviteGroupAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const clientId = String(formData.get("clientId"));
  const folderId = String(formData.get("folderId") ?? "") || null;
  if (!UUID.test(clientId) || (folderId && !UUID.test(folderId))) return { error: "Not found" };
  const viewer = await requireManage({ clientId, folderId }).catch(() => null);
  if (!viewer) return { error: "You can't share this" };
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!EMAIL.test(email)) return { error: "Enter a valid email address" };
  const [target] = folderId
    ? await sql`SELECT 1 FROM folders WHERE id = ${folderId} AND client_id = ${clientId}`
    : await sql`SELECT 1 FROM clients WHERE id = ${clientId}`;
  if (!target) return { error: folderId ? "Folder not found" : "Client not found" };

  await sql`
    INSERT INTO folder_members (client_id, folder_id, email, role, invited_by) VALUES (${clientId}, ${folderId}, ${email}, ${clientRole(formData.get("role"))}, ${viewer.email})
    ON CONFLICT (client_id, folder_id, email) DO UPDATE SET role = EXCLUDED.role WHERE folder_members.role <> 'team'`;
  await sendInvitation(email, "/dashboard");
  revalidateSharing(folderId ? `/dashboard/folders/${folderId}` : `/dashboard/clients/${clientId}`);
  return {};
}

/** Removes one page invitation. Team assignments can only be removed by admins. */
export async function removeMemberAction(formData: FormData) {
  const memberId = String(formData.get("memberId"));
  const pageId = String(formData.get("pageId"));
  if (!UUID.test(memberId) || !UUID.test(pageId)) return;
  const viewer = await requireManage({ pageId });
  const [gone] = await sql`
    DELETE FROM members WHERE id = ${memberId} AND page_id = ${pageId} AND (${viewer.isAdmin} OR role <> 'team') RETURNING email`;
  if (gone) await revokeIfNoAccess(gone.email);
  revalidateSharing(`/dashboard/pages/${pageId}`, "/dashboard/team");
}

/** Removes one folder / whole-client invitation. Team assignments can only be removed by admins. */
export async function removeGroupMemberAction(formData: FormData) {
  const id = String(formData.get("memberId"));
  if (!UUID.test(id)) return;
  const [grant] = await sql`SELECT client_id, folder_id FROM folder_members WHERE id = ${id}`;
  if (!grant) return;
  const viewer = await requireManage({ clientId: grant.client_id, folderId: grant.folder_id });
  const [gone] = await sql`DELETE FROM folder_members WHERE id = ${id} AND (${viewer.isAdmin} OR role <> 'team') RETURNING email`;
  if (gone) await revokeIfNoAccess(gone.email);
  revalidateSharing(grant.folder_id ? `/dashboard/folders/${grant.folder_id}` : `/dashboard/clients/${grant.client_id}`, "/dashboard/team");
}

/** Removes a client from every page, folder and client, and cancels their pending invitation. */
export async function removePersonAction(formData: FormData) {
  await requireAdmin();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!email) return;
  await sql`DELETE FROM members WHERE email = ${email} AND role <> 'team'`;
  await sql`DELETE FROM folder_members WHERE email = ${email} AND role <> 'team'`;
  await revokeIfNoAccess(email);
  revalidateSharing("/dashboard");
}

// ---- team ------------------------------------------------------------------------------------
/** Assigns a client ("client:<id>"), folder ("folder:<id>") or page ("page:<id>") to a team member. */
async function assignScope(email: string, scope: string, by: string) {
  const [kind, id] = scope.split(":");
  if (!UUID.test(id ?? "")) throw new HttpError(400, "Choose what to give access to");
  if (kind === "page") {
    if (!(await sql`SELECT 1 FROM pages WHERE id = ${id}`).length) throw new HttpError(404, "Page not found");
    await sql`
      INSERT INTO members (page_id, email, role, invited_by) VALUES (${id}, ${email}, 'team', ${by})
      ON CONFLICT (page_id, email) DO UPDATE SET role = 'team'`;
  } else if (kind === "folder" || kind === "client") {
    const [target] = kind === "folder"
      ? await sql`SELECT client_id, id AS folder_id FROM folders WHERE id = ${id}`
      : await sql`SELECT id AS client_id, NULL::uuid AS folder_id FROM clients WHERE id = ${id}`;
    if (!target) throw new HttpError(404, "Not found");
    await sql`
      INSERT INTO folder_members (client_id, folder_id, email, role, invited_by) VALUES (${target.client_id}, ${target.folder_id}, ${email}, 'team', ${by})
      ON CONFLICT (client_id, folder_id, email) DO UPDATE SET role = 'team'`;
  } else {
    throw new HttpError(400, "Choose what to give access to");
  }
}

const teamError = (err: unknown) => {
  if (err instanceof HttpError || (err instanceof Error && err.message === "Only admins can do this")) return { error: err.message };
  console.error(err);
  return { error: "Something went wrong" };
};

/** Adds someone to your team as an admin (everything) or a team member (only what you assign). */
export async function addTeamMemberAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const viewer = await requireAdmin();
    const email = String(formData.get("email") ?? "").trim().toLowerCase();
    const role = formData.get("role") === "admin" ? "admin" : "member";
    const scope = String(formData.get("scope") ?? "");
    if (!EMAIL.test(email)) return { error: "Enter a valid email address" };
    if (ownerEmails().includes(email)) return { error: "That’s the owner account — it already has full access" };
    if (role === "member" && !scope) return { error: "Choose a client, folder or page for this team member" };
    await sql`
      INSERT INTO team (email, role, added_by) VALUES (${email}, ${role}, ${viewer.email})
      ON CONFLICT (email) DO UPDATE SET role = EXCLUDED.role`;
    if (role === "member") await assignScope(email, scope, viewer.email);
    await sendInvitation(email, "/dashboard");
    revalidatePath("/dashboard/team");
    revalidatePath("/dashboard");
    return {};
  } catch (err) {
    return teamError(err);
  }
}

export async function assignTeamScopeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const viewer = await requireAdmin();
    const email = String(formData.get("email") ?? "").trim().toLowerCase();
    if (!(await sql`SELECT 1 FROM team WHERE email = ${email} AND role = 'member'`).length) return { error: "Not a team member" };
    await assignScope(email, String(formData.get("scope") ?? ""), viewer.email);
    revalidatePath("/dashboard/team");
    return {};
  } catch (err) {
    return teamError(err);
  }
}

export async function setTeamRoleAction(formData: FormData) {
  await requireAdmin();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const role = formData.get("role") === "admin" ? "admin" : "member";
  await sql`UPDATE team SET role = ${role} WHERE email = ${email}`;
  revalidatePath("/dashboard/team");
}

/** Removes someone from the team and everything assigned to them as a team member. */
export async function removeTeamMemberAction(formData: FormData) {
  await requireAdmin();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  await sql`DELETE FROM team WHERE email = ${email}`;
  await sql`DELETE FROM members WHERE email = ${email} AND role = 'team'`;
  await sql`DELETE FROM folder_members WHERE email = ${email} AND role = 'team'`;
  await revokeIfNoAccess(email);
  revalidatePath("/dashboard/team");
  revalidatePath("/dashboard/access");
  revalidatePath("/dashboard");
}

// ---- page status -----------------------------------------------------------------------------
/** Sets a page's status. Allowed for the owner, admins and the page's clients — not team members. */
export async function setPageStatusAction(pageId: string, status: string): Promise<ActionResult> {
  const viewer = await getViewer();
  if (!viewer) return { error: "Please sign in again" };
  if (!UUID.test(pageId) || !isStatus(status)) return { error: "Unknown status" };
  if (!viewer.isAdmin && (viewer.isTeam || !(await getRole(viewer, pageId)))) return { error: "You can’t change this page’s status" };
  const [page] = await sql`SELECT status FROM pages WHERE id = ${pageId}`;
  if (!page) return { error: "Page not found" };
  if (page.status === status) return {};
  await sql`UPDATE pages SET status = ${status} WHERE id = ${pageId}`;
  await sql`
    INSERT INTO page_status_log (page_id, status, changed_by_email, changed_by_name)
    VALUES (${pageId}, ${status}, ${viewer.email}, ${viewer.name})`;
  revalidatePath("/dashboard");
  return { slug: statusOf(status).label };
}
