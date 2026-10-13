import Link from "next/link";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { Tree } from "@/lib/sharing";
import { TopBar, timeAgo } from "../ui";
import { TrashActions } from "./TrashActions";

const KEEP_DAYS = 30;

/** Deleted pages, kept for 30 days: restore or delete forever (admins only). */
export default async function TrashPage() {
  const viewer = await getViewer();
  if (!viewer) redirect("/sign-in");
  if (!viewer.isAdmin) redirect("/dashboard");

  const [pages, folders] = await Promise.all([
    sql`SELECT p.id, p.title, p.slug, p.folder_id, p.deleted_at, p.deleted_by, c.name AS client_name,
          (SELECT count(*)::int FROM comments m WHERE m.page_id = p.id) AS comments,
          (SELECT count(*)::int FROM versions v WHERE v.page_id = p.id) AS versions,
          greatest(0, ${KEEP_DAYS} - floor(extract(epoch FROM now() - p.deleted_at) / 86400))::int AS days_left
        FROM pages p JOIN clients c ON c.id = p.client_id
        WHERE p.deleted_at IS NOT NULL ORDER BY p.deleted_at DESC`,
    sql`SELECT id, client_id, parent_id, name FROM folders`,
  ]);
  const tree = new Tree(folders as never[]);

  return (
    <div className="min-h-screen">
      <TopBar />
      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <Link href="/dashboard" className="text-sm text-stone-500 hover:text-stone-900">← Dashboard</Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Trash</h1>
        <p className="mt-1 text-sm text-stone-500">
          Deleted pages stay here for {KEEP_DAYS} days with their content, history, comments and access — then they’re removed for good.
          Their links don’t work while they’re here; restoring brings the same link back.
        </p>

        <div className="mt-6 overflow-hidden rounded-xl border border-stone-200 bg-white">
          {pages.length === 0 && <p className="p-10 text-center text-sm text-stone-500">Trash is empty.</p>}
          {pages.map((p) => {
            const deleted = new Date(p.deleted_at);
            const daysLeft = p.days_left as number;
            return (
              <div key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-stone-100 px-4 py-3 text-sm last:border-b-0">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{p.title}</div>
                  <div className="truncate text-xs text-stone-500">
                    {[p.client_name, ...tree.names(p.folder_id)].join(" › ")} · {p.versions} version{p.versions === 1 ? "" : "s"} · {p.comments} comment{p.comments === 1 ? "" : "s"}
                  </div>
                  <div className="text-xs text-stone-400">
                    Deleted {timeAgo(deleted.toISOString())}{p.deleted_by ? ` by ${p.deleted_by}` : ""} ·{" "}
                    <span className={daysLeft <= 3 ? "text-red-600" : ""}>{daysLeft === 0 ? "removed at the next daily clean-up" : `removed for good in ${daysLeft} day${daysLeft === 1 ? "" : "s"}`}</span>
                  </div>
                </div>
                <TrashActions id={p.id} title={p.title} />
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
