import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { headers } from "next/headers";
import { canManage, getViewer } from "@/lib/auth";
import { pagePath } from "@/lib/serve-page";
import { sql } from "@/lib/db";
import { listGrants, ROLE_LABEL, viewerLabel } from "@/lib/sharing";
import { removeMemberAction } from "../../actions";
import { InviteForm } from "../../forms";
import { TopBar, timeAgo } from "../../ui";

export default async function SharePage({ params }: PageProps<"/dashboard/pages/[id]">) {
  const { id } = await params;
  const viewer = await getViewer();
  if (!viewer) redirect("/sign-in");
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  if (!(await canManage(viewer, { pageId: id }))) redirect("/dashboard");

  const [page] = await sql`
    SELECT p.*, c.name AS client_name, c.slug AS client_slug FROM pages p JOIN clients c ON c.id = p.client_id WHERE p.id = ${id} AND p.deleted_at IS NULL`;
  if (!page) notFound();
  const members = await sql`SELECT * FROM members WHERE page_id = ${id} ORDER BY created_at`;
  const path = (await pagePath(id))!;
  // People who reach this page through one of its folders or through the whole client.
  const chain = (await sql`
    WITH RECURSIVE chain AS (
      SELECT f.id, f.parent_id FROM folders f WHERE f.id = ${page.folder_id}
      UNION ALL
      SELECT f.id, f.parent_id FROM folders f JOIN chain ON f.id = chain.parent_id
    ) SELECT id FROM chain`).map((r) => r.id as string);
  const inherited = (await listGrants({ clientId: page.client_id })).filter(
    (g) => g.kind === "client" || (g.kind === "folder" && chain.includes(g.targetId!))
  );
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;

  return (
    <div className="min-h-screen">
      <TopBar />
      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <Link href="/dashboard" className="text-sm text-stone-500 hover:text-stone-900">← All clients</Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">{page.title}</h1>
        <p className="mt-1 text-sm text-stone-500">{page.client_name}</p>

        <section className="mt-8 rounded-xl border border-stone-200 bg-white p-5">
          <h2 className="font-medium">Links</h2>
          <dl className="mt-3 space-y-3 text-sm">
            <div>
              <dt className="text-stone-500">Live page — anyone with the link can view</dt>
              <dd><a className="font-mono text-sky-700 hover:underline" href={path} target="_blank">{origin}{path}</a></dd>
            </div>
            <div>
              <dt className="text-stone-500">Review link — invited people sign in here to comment or edit</dt>
              <dd><a className="font-mono text-sky-700 hover:underline" href={`/review${path}`}>{origin}/review{path}</a></dd>
            </div>
          </dl>
        </section>

        <section className="mt-6 rounded-xl border border-stone-200 bg-white p-5">
          <h2 className="font-medium">People</h2>
          <p className="mt-1 text-sm text-stone-500">
            Invited people get an email to create an account. <b>Can comment</b> lets them leave feedback; <b>can edit content</b> also lets them
            change text, images and links (never the design) and submit changes for your approval.
          </p>
          <div className="mt-4"><InviteForm pageId={page.id} /></div>
          <ul className="mt-5 divide-y divide-stone-100">
            <li className="flex items-center justify-between py-3 text-sm">
              <span>{viewer.email} <span className="text-stone-400">(you)</span></span>
              <span className="text-stone-500">{viewerLabel(viewer)}</span>
            </li>
            {members.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <span className="min-w-0 truncate">
                  {m.email} <span className="text-stone-400">· invited {timeAgo(m.created_at)}</span>
                </span>
                <span className="flex items-center gap-3">
                  <span className="text-stone-500">{ROLE_LABEL[m.role]}</span>
                  {(m.role !== "team" || viewer.isAdmin) && (
                    <form action={removeMemberAction}>
                      <input type="hidden" name="memberId" value={m.id} />
                      <input type="hidden" name="pageId" value={page.id} />
                      <button className="rounded-md px-2 py-1 text-red-600 hover:bg-red-50">Remove</button>
                    </form>
                  )}
                </span>
              </li>
            ))}
          </ul>
          {inherited.length > 0 && (
            <>
              <h3 className="mt-5 text-sm font-medium text-stone-600">Also have access through a folder or the whole client</h3>
              <ul className="mt-1 divide-y divide-stone-100">
                {inherited.map((g) => (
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
      </main>
    </div>
  );
}
