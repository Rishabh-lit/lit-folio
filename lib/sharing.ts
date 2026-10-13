import "server-only";
import { sql } from "./db";

/** One invitation: a person given access to a page, a folder (and everything inside it), or a whole client. */
export type Grant = {
  id: string;
  kind: "page" | "folder" | "client";
  email: string;
  role: "team" | "editor" | "commenter";
  invitedBy: string;
  createdAt: string;
  clientId: string;
  clientName: string;
  /** Page id for page grants, folder id for folder grants, null for client grants. */
  targetId: string | null;
  /** Human-readable location, e.g. "Dr. Amie › Shopify › Collection". */
  label: string;
  /** Admin screen where this grant is managed. */
  manageHref: string;
  /** Pages this grant currently opens. */
  pageIds: string[];
};

export const ROLE_LABEL: Record<string, string> = { team: "Team · can publish", editor: "Can edit content", commenter: "Can comment" };

/** How the viewer is described on share screens. */
export const viewerLabel = (v: { isOwner?: boolean; isAdmin: boolean }) => (v.isOwner ? "Owner" : v.isAdmin ? "Admin" : "Team");

type Folder = { id: string; client_id: string; parent_id: string | null; name: string };
type Page = { id: string; title: string; client_id: string; folder_id: string | null };

/** Loads every grant, with labels and page counts, optionally limited to one client. */
export async function listGrants(filter: { clientId?: string | null } = {}): Promise<Grant[]> {
  const clientId = filter.clientId ?? null;
  const [clients, folders, pages, members, folderMembers] = await Promise.all([
    sql`SELECT id, name FROM clients WHERE ${clientId}::uuid IS NULL OR id = ${clientId}`,
    sql`SELECT id, client_id, parent_id, name FROM folders WHERE ${clientId}::uuid IS NULL OR client_id = ${clientId}`,
    sql`SELECT id, title, client_id, folder_id FROM pages WHERE (${clientId}::uuid IS NULL OR client_id = ${clientId}) AND deleted_at IS NULL`,
    sql`SELECT m.* FROM members m JOIN pages p ON p.id = m.page_id WHERE (${clientId}::uuid IS NULL OR p.client_id = ${clientId}) AND p.deleted_at IS NULL`,
    sql`SELECT * FROM folder_members WHERE ${clientId}::uuid IS NULL OR client_id = ${clientId}`,
  ]);
  const tree = new Tree(folders as Folder[], pages as Page[]);
  const clientName = new Map(clients.map((c) => [c.id as string, c.name as string]));
  const pageById = new Map((pages as Page[]).map((p) => [p.id, p]));

  const grants: Grant[] = [];
  for (const m of members) {
    const page = pageById.get(m.page_id)!;
    grants.push({
      id: m.id, kind: "page", email: m.email, role: m.role, invitedBy: m.invited_by, createdAt: new Date(m.created_at).toISOString(),
      clientId: page.client_id, clientName: clientName.get(page.client_id) ?? "", targetId: page.id,
      label: [clientName.get(page.client_id), ...tree.names(page.folder_id), page.title].join(" › "),
      manageHref: `/dashboard/pages/${page.id}`, pageIds: [page.id],
    });
  }
  for (const m of folderMembers) {
    const name = clientName.get(m.client_id) ?? "";
    grants.push({
      id: m.id, kind: m.folder_id ? "folder" : "client", email: m.email, role: m.role, invitedBy: m.invited_by,
      createdAt: new Date(m.created_at).toISOString(), clientId: m.client_id, clientName: name, targetId: m.folder_id,
      label: m.folder_id ? [name, ...tree.names(m.folder_id)].join(" › ") : `${name} (all pages)`,
      manageHref: m.folder_id ? `/dashboard/folders/${m.folder_id}` : `/dashboard/clients/${m.client_id}`,
      pageIds: (m.folder_id ? tree.pagesIn(m.folder_id) : (pages as Page[]).filter((p) => p.client_id === m.client_id)).map((p) => p.id),
    });
  }
  return grants.sort((a, b) => a.email.localeCompare(b.email) || a.label.localeCompare(b.label));
}

/** Folder helpers over an in-memory copy of a client's folder tree. */
export class Tree {
  private byId: Map<string, Folder>;
  constructor(private folders: Folder[], private pages: Page[] = []) {
    this.byId = new Map(folders.map((f) => [f.id, f]));
  }
  /** Folder ids from the top of the client down to `folderId`. */
  chain(folderId: string | null): Folder[] {
    const out: Folder[] = [];
    for (let f = folderId ? this.byId.get(folderId) : undefined; f; f = f.parent_id ? this.byId.get(f.parent_id) : undefined) out.unshift(f);
    return out;
  }
  names(folderId: string | null) {
    return this.chain(folderId).map((f) => f.name);
  }
  /** `folderId` plus every folder below it. */
  descendants(folderId: string): Set<string> {
    const out = new Set([folderId]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const f of this.folders) if (f.parent_id && out.has(f.parent_id) && !out.has(f.id)) { out.add(f.id); grew = true; }
    }
    return out;
  }
  pagesIn(folderId: string): Page[] {
    const ids = this.descendants(folderId);
    return this.pages.filter((p) => p.folder_id && ids.has(p.folder_id));
  }
}
