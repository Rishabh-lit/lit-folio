"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { clerkClient } from "@clerk/nextjs/server";
import { sql } from "@/lib/db";
import { getViewer, HttpError } from "@/lib/auth";
import { createPage } from "@/lib/pages";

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
export async function createClientAction(name: string) {
  return adminAction(async () => {
    const [row] = await sql`INSERT INTO clients (name) VALUES (${cleanName(name)}) RETURNING id`;
    return { id: row.id };
  });
}

export async function renameClientAction(id: string, name: string) {
  return adminAction(async () => {
    await sql`UPDATE clients SET name = ${cleanName(name)} WHERE id = ${id}`;
  });
}

export async function deleteClientAction(id: string) {
  return adminAction(async () => {
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM pages WHERE client_id = ${id}`;
    if (n > 0) throw new HttpError(409, `This client still has ${n} page${n === 1 ? "" : "s"}. Move or delete them first.`);
    await sql`DELETE FROM clients WHERE id = ${id}`;
  });
}

// ---- folders -------------------------------------------------------------------------------
export async function createFolderAction(clientId: string, parentId: string | null, name: string) {
  return adminAction(async () => {
    if (parentId && !(await sql`SELECT 1 FROM folders WHERE id = ${parentId} AND client_id = ${clientId}`).length) {
      throw new HttpError(400, "Parent folder not found");
    }
    const [row] = await sql`INSERT INTO folders (client_id, parent_id, name) VALUES (${clientId}, ${parentId}, ${cleanName(name)}) RETURNING id`;
    return { id: row.id };
  });
}

export async function renameFolderAction(id: string, name: string) {
  return adminAction(async () => {
    await sql`UPDATE folders SET name = ${cleanName(name)} WHERE id = ${id}`;
  });
}

/** Deletes a folder; its pages and subfolders move up to the parent folder (or the client root). */
export async function deleteFolderAction(id: string) {
  return adminAction(async () => {
    const [folder] = await sql`SELECT parent_id FROM folders WHERE id = ${id}`;
    if (!folder) throw new HttpError(404, "Folder not found");
    await sql`UPDATE folders SET parent_id = ${folder.parent_id} WHERE parent_id = ${id}`;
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

/** Rename and/or move a page to another client or folder (folderId null = client root). */
export async function updatePageAction(id: string, input: { title: string; clientId: string; folderId: string | null }) {
  return adminAction(async () => {
    if (!UUID.test(input.clientId)) throw new HttpError(400, "Choose a client");
    if (input.folderId && !(await sql`SELECT 1 FROM folders WHERE id = ${input.folderId} AND client_id = ${input.clientId}`).length) {
      throw new HttpError(400, "That folder belongs to a different client");
    }
    await sql`
      UPDATE pages SET title = ${cleanName(input.title)}, client_id = ${input.clientId}, folder_id = ${input.folderId}, updated_at = now()
      WHERE id = ${id}`;
  });
}

/** Permanently deletes a page with its versions, drafts, comments and invites. */
export async function deletePageAction(id: string) {
  return adminAction(async () => {
    await sql`DELETE FROM pages WHERE id = ${id}`;
  });
}

export async function inviteMemberAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireAdmin();
  const pageId = String(formData.get("pageId"));
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const role = formData.get("role") === "editor" ? "editor" : "commenter";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email address" };

  const [page] = await sql`SELECT slug FROM pages WHERE id = ${pageId}`;
  if (!page) return { error: "Page not found" };
  await sql`
    INSERT INTO members (page_id, email, role, invited_by) VALUES (${pageId}, ${email}, ${role}, ${viewer.email})
    ON CONFLICT (page_id, email) DO UPDATE SET role = EXCLUDED.role`;

  // Email an invitation so they can create an account with this address. People who already
  // have an account simply see the page on their dashboard next time they sign in.
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  try {
    const clerk = await clerkClient();
    await clerk.invitations.createInvitation({ emailAddress: email, redirectUrl: `${origin}/review/${page.slug}`, ignoreExisting: true });
  } catch (err) {
    console.warn("Clerk invitation not sent (user may already exist):", err);
  }
  revalidatePath(`/dashboard/pages/${pageId}`);
  return {};
}

export async function removeMemberAction(formData: FormData) {
  await requireAdmin();
  const memberId = String(formData.get("memberId"));
  const pageId = String(formData.get("pageId"));
  await sql`DELETE FROM members WHERE id = ${memberId} AND page_id = ${pageId}`;
  revalidatePath(`/dashboard/pages/${pageId}`);
}
