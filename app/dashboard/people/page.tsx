import Link from "next/link";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { listGrants, type Grant } from "@/lib/sharing";
import { removeGroupMemberAction, removeMemberAction, removePersonAction } from "../actions";
import { ConfirmButton } from "../forms";
import { TopBar, timeAgo } from "../ui";

const KIND: Record<Grant["kind"], string> = { page: "Page", folder: "Folder", client: "Whole client" };
const control = "rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-900";

/** Everyone who has access to anything, grouped by person, with one-click removal. */
export default async function PeoplePage({ searchParams }: PageProps<"/dashboard/people">) {
  const viewer = await getViewer();
  if (!viewer) redirect("/sign-in");
  if (!viewer.isAdmin) redirect("/dashboard");

  const sp = await searchParams;
  const q = (typeof sp.q === "string" ? sp.q : "").trim().toLowerCase();
  const clientId = typeof sp.client === "string" && /^[0-9a-f-]{36}$/i.test(sp.client) ? sp.client : null;
  const clients = await sql`SELECT id, name FROM clients ORDER BY lower(name)`;
  const grants = (await listGrants({ clientId })).filter((g) => !q || g.email.includes(q));

  const people = new Map<string, Grant[]>();
  for (const g of grants) people.set(g.email, [...(people.get(g.email) ?? []), g]);

  return (
    <div className="min-h-screen">
      <TopBar />
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <Link href="/dashboard" className="text-sm text-stone-500 hover:text-stone-900">← All clients</Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">People</h1>
        <p className="mt-1 text-sm text-stone-500">
          Everyone you’ve invited, and what they can open. Removing access takes effect immediately; if someone has nothing left, their
          unaccepted invitation email is cancelled too.
        </p>

        <form className="mt-6 flex flex-wrap items-center gap-2">
          <input name="q" defaultValue={q} placeholder="Search by email…" className={`${control} min-w-[220px] flex-1`} />
          <select name="client" defaultValue={clientId ?? ""} className={control}>
            <option value="">All clients</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <button className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-700">Filter</button>
          {(q || clientId) && <Link href="/dashboard/people" className="px-2 text-sm text-stone-500 hover:text-stone-900">Clear</Link>}
          <span className="ml-auto text-sm text-stone-500">{people.size} {people.size === 1 ? "person" : "people"} · {grants.length} invitation{grants.length === 1 ? "" : "s"}</span>
        </form>

        {people.size === 0 && (
          <p className="mt-6 rounded-xl border border-stone-200 bg-white p-10 text-center text-sm text-stone-500">
            {q || clientId ? "No one matches this filter." : "You haven’t shared anything yet. Use Share on a page, or Share folder / Share client in the dashboard menus."}
          </p>
        )}

        <div className="mt-6 space-y-4">
          {[...people].map(([email, list]) => {
            const pageCount = new Set(list.flatMap((g) => g.pageIds)).size;
            const canEdit = list.some((g) => g.role === "editor");
            return (
              <section key={email} className="overflow-hidden rounded-xl border border-stone-200 bg-white">
                <header className="flex flex-wrap items-center gap-3 border-b border-stone-100 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{email}</div>
                    <div className="text-xs text-stone-500">
                      Can open {pageCount} page{pageCount === 1 ? "" : "s"}{canEdit ? " · can edit content on some" : ""}
                    </div>
                  </div>
                  <form action={removePersonAction}>
                    <input type="hidden" name="email" value={email} />
                    <ConfirmButton message={`Remove ${email} from every page, folder and client?`} className="rounded-lg border border-red-200 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50">
                      Remove from everything
                    </ConfirmButton>
                  </form>
                </header>
                <ul className="divide-y divide-stone-100">
                  {list.map((g) => (
                    <li key={g.id} className="grid grid-cols-1 gap-x-4 gap-y-1 px-4 py-2.5 text-sm sm:grid-cols-[110px_minmax(0,1fr)_130px_90px_auto] sm:items-center">
                      <span className="text-xs font-medium uppercase tracking-wider text-stone-400">{KIND[g.kind]}</span>
                      <Link href={g.manageHref} className="min-w-0 truncate hover:underline" title={g.label}>
                        {g.label}
                        {g.kind !== "page" && <span className="text-stone-400"> · {g.pageIds.length} page{g.pageIds.length === 1 ? "" : "s"}</span>}
                      </Link>
                      <span className="text-stone-500">{g.role === "editor" ? "Can edit content" : "Can comment"}</span>
                      <span className="text-xs text-stone-500">{timeAgo(g.createdAt)}</span>
                      <form action={g.kind === "page" ? removeMemberAction : removeGroupMemberAction} className="sm:justify-self-end">
                        <input type="hidden" name="memberId" value={g.id} />
                        {g.kind === "page" && <input type="hidden" name="pageId" value={g.targetId!} />}
                        <button className="rounded-md px-2 py-1 text-red-600 hover:bg-red-50">Remove</button>
                      </form>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      </main>
    </div>
  );
}
