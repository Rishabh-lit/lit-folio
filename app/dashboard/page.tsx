import { Suspense } from "react";
import { redirect } from "next/navigation";
import { accessiblePages, getViewer, ownerEmails } from "@/lib/auth";
import { Tree } from "@/lib/sharing";
import { getActivity } from "@/lib/activity";
import { isTestSite } from "@/lib/test-data";
import { sql } from "@/lib/db";
import { listTemplates } from "@/lib/render";
import { DashboardApp, type ClientItem, type FolderItem, type PageItem } from "./DashboardApp";
import { TopBar } from "./ui";

export default async function Dashboard() {
  const viewer = await getViewer();
  if (!viewer) redirect("/sign-in");

  let pages: PageItem[];
  if (viewer.isAdmin) {
    pages = (await sql`
        SELECT p.id, p.slug, p.title, p.client_id, p.folder_id, p.updated_at, p.created_at, v.number AS version, p.status,
          (SELECT json_build_object('by', l.changed_by_name, 'at', l.created_at) FROM page_status_log l WHERE l.page_id = p.id ORDER BY l.created_at DESC LIMIT 1) AS status_change, NULL AS role,
          (SELECT count(*)::int FROM comments m WHERE m.page_id = p.id AND m.parent_id IS NULL AND NOT m.resolved) AS open_comments,
          (SELECT count(*)::int FROM drafts d WHERE d.page_id = p.id AND d.status = 'submitted') AS pending
        FROM pages p LEFT JOIN versions v ON v.id = p.published_version_id
        WHERE p.deleted_at IS NULL`) as PageItem[];
  } else {
    // Pages shared directly, through a folder, or through the whole client.
    const access = await accessiblePages(viewer.email, viewer.isTeam);
    const roleOf = new Map(access.map((a) => [a.page_id, a.role]));
    pages = access.length
      ? ((await sql`
          SELECT p.id, p.slug, p.title, p.client_id, p.folder_id, p.updated_at, p.created_at, v.number AS version, p.status,
          (SELECT json_build_object('by', l.changed_by_name, 'at', l.created_at) FROM page_status_log l WHERE l.page_id = p.id ORDER BY l.created_at DESC LIMIT 1) AS status_change,
            (SELECT count(*)::int FROM comments m WHERE m.page_id = p.id AND m.parent_id IS NULL AND NOT m.resolved) AS open_comments,
            (SELECT count(*)::int FROM drafts d WHERE d.page_id = p.id AND d.status = 'submitted') AS pending
          FROM pages p LEFT JOIN versions v ON v.id = p.published_version_id
          WHERE p.id = ANY(${[...roleOf.keys()]})`) as PageItem[]).map((p) => {
            const role = roleOf.get(p.id) ?? null;
            // Only people who can approve see how many changes are waiting.
            // Team members don't see page status.
            return { ...p, role, pending: role === "team" ? p.pending : 0, ...(viewer.isTeam ? { status: null, status_change: null } : {}) };
          })
      : [];
  }

  // Unseen activity by other people, per page (shown as a dot and "N new").
  const unreadByPage = new Map<string, number>();
  for (const a of await getActivity(viewer, 500)) if (a.unread) unreadByPage.set(a.pageId, (unreadByPage.get(a.pageId) ?? 0) + 1);
  pages = pages.map((p) => ({ ...p, unread: unreadByPage.get(p.id) ?? 0 }));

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

  const [counts] = viewer.isAdmin
    ? await sql`SELECT
        (SELECT count(*) FROM (SELECT email FROM members WHERE role <> 'team' UNION SELECT email FROM folder_members WHERE role <> 'team') e)::int AS people,
        (SELECT count(*) FROM team)::int + ${ownerEmails().length}::int AS team,
        (SELECT count(*) FROM pages WHERE deleted_at IS NOT NULL)::int AS trash`
    : [{ people: 0, team: 0, trash: 0 }];

  // Where a team member may share with clients: whole clients and folders (with subfolders) assigned to them.
  const manage = { clients: [] as string[], folders: [] as string[] };
  if (viewer.isTeam) {
    const grants = await sql`SELECT client_id, folder_id FROM folder_members WHERE email = ${viewer.email} AND role = 'team'`;
    manage.clients = grants.filter((g) => !g.folder_id).map((g) => g.client_id);
    const tree = new Tree(folders);
    manage.folders = [...new Set([
      ...folders.filter((f) => manage.clients.includes(f.client_id)).map((f) => f.id),
      ...grants.filter((g) => g.folder_id).flatMap((g) => [...tree.descendants(g.folder_id)]),
    ])];
  }

  return (
    <div className="flex h-dvh flex-col">
      <TopBar wide />
      <Suspense>
      <DashboardApp
        isAdmin={viewer.isAdmin}
        peopleCount={counts.people}
        teamCount={counts.team}
        trashCount={counts.trash}
        manage={manage}
        showStatus={!viewer.isTeam}
        testSite={viewer.isAdmin && isTestSite()}
        pages={pages.map((p) => ({ ...p, updated_at: new Date(p.updated_at).toISOString(), created_at: new Date(p.created_at).toISOString() }))}
        clients={clients}
        folders={folders}
        templates={listTemplates()}
      />
      </Suspense>
    </div>
  );
}
