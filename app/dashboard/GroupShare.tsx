import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { canManage, getViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { listGrants, ROLE_LABEL, Tree, viewerLabel, type Grant } from "@/lib/sharing";
import { removeGroupMemberAction } from "./actions";
import { InviteForm } from "./forms";
import { TopBar, timeAgo } from "./ui";


/** Share screen for a whole client (folderId null) or one folder and everything inside it. */
export async function GroupShare({ clientId, folderId }: { clientId: string; folderId: string | null }) {
  const viewer = await getViewer();
  if (!viewer) redirect("/sign-in");
  if (!(await canManage(viewer, { clientId, folderId }))) redirect("/dashboard");

  const [client] = await sql`SELECT id, name FROM clients WHERE id = ${clientId}`;
  if (!client) notFound();
  const folders = (await sql`SELECT id, client_id, parent_id, name FROM folders WHERE client_id = ${clientId}`) as {
    id: string; client_id: string; parent_id: string | null; name: string;
  }[];
  const pages = (await sql`SELECT id, title, client_id, folder_id FROM pages WHERE client_id = ${clientId} AND deleted_at IS NULL ORDER BY lower(title)`) as {
    id: string; title: string; client_id: string; folder_id: string | null;
  }[];
  const tree = new Tree(folders, pages);
  if (folderId && !folders.some((f) => f.id === folderId)) notFound();

  const included = folderId ? tree.pagesIn(folderId) : pages;
  const chain = tree.chain(folderId);
  const grants = await listGrants({ clientId });
  const here = grants.filter((g) => (folderId ? g.kind === "folder" && g.targetId === folderId : g.kind === "client"));
  // People who already reach this folder through a folder above it, or through the whole client.
  const above: Grant[] = folderId
    ? grants.filter((g) => g.kind === "client" || (g.kind === "folder" && chain.slice(0, -1).some((f) => f.id === g.targetId)))
    : [];

  return (
    <div className="min-h-screen">
      <TopBar />
      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <Link href={`/dashboard?client=${clientId}${folderId ? `&folder=${folderId}` : ""}`} className="text-sm text-stone-500 hover:text-stone-900">
          ← Back to {folderId ? chain.at(-1)?.name : client.name}
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">{folderId ? `Share folder “${chain.at(-1)?.name}”` : `Share all of ${client.name}`}</h1>
        <p className="mt-1 text-sm text-stone-500">{[client.name, ...chain.map((f) => f.name)].join(" › ")}</p>

        <section className="mt-8 rounded-xl border border-stone-200 bg-white p-5">
          <h2 className="font-medium">People</h2>
          <p className="mt-1 text-sm text-stone-500">
            People invited here can open <b>every page {folderId ? "in this folder and its subfolders" : `of ${client.name}`}</b>, including
            pages you add later. <b>Can comment</b> lets them leave feedback; <b>can edit content</b> also lets them change text, images and
            links (never the design) and submit changes for your approval.
          </p>
          <div className="mt-4"><InviteForm clientId={clientId} folderId={folderId} /></div>
          <ul className="mt-5 divide-y divide-stone-100">
            <li className="flex items-center justify-between py-3 text-sm">
              <span>{viewer.email} <span className="text-stone-400">(you)</span></span>
              <span className="text-stone-500">{viewerLabel(viewer)}</span>
            </li>
            {here.map((g) => (
              <li key={g.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <span className="min-w-0 truncate">{g.email} <span className="text-stone-400">· invited {timeAgo(g.createdAt)}</span></span>
                <span className="flex items-center gap-3">
                  <span className="text-stone-500">{ROLE_LABEL[g.role]}</span>
                  {(g.role !== "team" || viewer.isAdmin) && (
                    <form action={removeGroupMemberAction}>
                      <input type="hidden" name="memberId" value={g.id} />
                      <button className="rounded-md px-2 py-1 text-red-600 hover:bg-red-50">Remove</button>
                    </form>
                  )}
                </span>
              </li>
            ))}
          </ul>
          {above.length > 0 && (
            <>
              <h3 className="mt-5 text-sm font-medium text-stone-600">Also have access through a parent folder or the whole client</h3>
              <ul className="mt-1 divide-y divide-stone-100">
                {above.map((g) => (
                  <li key={g.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <span className="min-w-0 truncate">{g.email} <span className="text-stone-400">· via {g.label}</span></span>
                    <span className="flex items-center gap-3">
                      <span className="text-stone-500">{ROLE_LABEL[g.role]}</span>
                      {viewer.isAdmin && <Link href={g.manageHref} className="rounded-md px-2 py-1 text-stone-600 hover:bg-stone-100">Manage</Link>}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section className="mt-6 rounded-xl border border-stone-200 bg-white p-5">
          <h2 className="font-medium">Pages included ({included.length})</h2>
          {included.length === 0 ? (
            <p className="mt-2 text-sm text-stone-500">No pages here yet. Pages you add later are shared automatically.</p>
          ) : (
            <ul className="mt-2 divide-y divide-stone-100 text-sm">
              {included.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0 truncate">
                    {p.title}
                    {p.folder_id !== folderId && <span className="text-stone-400"> · {tree.names(p.folder_id).slice(chain.length).join(" › ") || "client root"}</span>}
                  </span>
                  <Link href={`/dashboard/pages/${p.id}`} className="shrink-0 text-stone-500 hover:text-stone-900">Page sharing</Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
