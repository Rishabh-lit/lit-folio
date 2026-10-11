import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { listTemplates } from "@/lib/render";
import { DashboardApp, type ClientItem, type FolderItem, type PageItem } from "./DashboardApp";
import { TopBar } from "./ui";

export default async function Dashboard() {
  const viewer = await getViewer();
  if (!viewer) redirect("/sign-in");

  const pages = (viewer.isAdmin
    ? await sql`
        SELECT p.id, p.slug, p.title, p.client_id, p.folder_id, p.updated_at, p.created_at, v.number AS version, NULL AS role,
          (SELECT count(*)::int FROM comments m WHERE m.page_id = p.id AND m.parent_id IS NULL AND NOT m.resolved) AS open_comments,
          (SELECT count(*)::int FROM drafts d WHERE d.page_id = p.id AND d.status = 'submitted') AS pending
        FROM pages p LEFT JOIN versions v ON v.id = p.published_version_id`
    : await sql`
        SELECT p.id, p.slug, p.title, p.client_id, p.folder_id, p.updated_at, p.created_at, v.number AS version, mb.role,
          (SELECT count(*)::int FROM comments m WHERE m.page_id = p.id AND m.parent_id IS NULL AND NOT m.resolved) AS open_comments,
          0 AS pending
        FROM members mb JOIN pages p ON p.id = mb.page_id LEFT JOIN versions v ON v.id = p.published_version_id
        WHERE mb.email = ${viewer.email}`) as PageItem[];

  let clients: ClientItem[];
  let folders: FolderItem[];
  if (viewer.isAdmin) {
    clients = (await sql`SELECT id, name, slug FROM clients ORDER BY lower(name)`) as ClientItem[];
    folders = (await sql`SELECT id, client_id, parent_id, name, slug FROM folders ORDER BY lower(name)`) as FolderItem[];
  } else {
    // Invited people only see the clients and folder paths that lead to their own pages.
    const clientIds = [...new Set(pages.map((p) => p.client_id))];
    clients = clientIds.length ? ((await sql`SELECT id, name, slug FROM clients WHERE id = ANY(${clientIds}) ORDER BY lower(name)`) as ClientItem[]) : [];
    const all = clientIds.length ? ((await sql`SELECT id, client_id, parent_id, name, slug FROM folders WHERE client_id = ANY(${clientIds})`) as FolderItem[]) : [];
    const byId = new Map(all.map((f) => [f.id, f]));
    const keep = new Set<string>();
    for (const p of pages) {
      for (let f = p.folder_id ? byId.get(p.folder_id) : undefined; f && !keep.has(f.id); f = f.parent_id ? byId.get(f.parent_id) : undefined) keep.add(f.id);
    }
    folders = all.filter((f) => keep.has(f.id)).sort((a, b) => a.name.localeCompare(b.name));
  }

  return (
    <div className="flex h-dvh flex-col">
      <TopBar wide />
      <Suspense>
      <DashboardApp
        isAdmin={viewer.isAdmin}
        pages={pages.map((p) => ({ ...p, updated_at: new Date(p.updated_at).toISOString(), created_at: new Date(p.created_at).toISOString() }))}
        clients={clients}
        folders={folders}
        templates={listTemplates()}
      />
      </Suspense>
    </div>
  );
}
