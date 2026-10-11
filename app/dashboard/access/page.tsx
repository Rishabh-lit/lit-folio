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
const columns = "sm:grid-cols-[minmax(0,1fr)_190px_90px_130px_90px_20px]";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Who has access to what: one row per person, expandable to the individual invitations. */
export default async function AccessPage({ searchParams }: PageProps<"/dashboard/access">) {
  const viewer = await getViewer();
  if (!viewer) redirect("/sign-in");
  if (!viewer.isAdmin) redirect("/dashboard");

  const sp = await searchParams;
  const q = (typeof sp.q === "string" ? sp.q : "").trim().toLowerCase();
  const clientId = typeof sp.client === "string" && /^[0-9a-f-]{36}$/i.test(sp.client) ? sp.client : null;
  const clients = await sql`SELECT id, name FROM clients ORDER BY lower(name)`;
  const teamEmails = new Set((await sql`SELECT email FROM team`).map((r) => r.email as string));
  const grants = (await listGrants({ clientId })).filter((g) => g.role !== "team" && (!q || g.email.includes(q)));

  const people = new Map<string, Grant[]>();
  for (const g of grants) people.set(g.email, [...(people.get(g.email) ?? []), g]);

  return (
    <div className="min-h-screen">
      <TopBar />
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <Link href="/dashboard" className="text-sm text-stone-500 hover:text-stone-900">← Dashboard</Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Client access</h1>
        <p className="mt-1 text-sm text-stone-500">Clients and other people you’ve invited, and what they can open. Click a person to see or remove their access. Your own team is on the <Link href="/dashboard/team" className="underline">Team</Link> screen.</p>

        <form className="mt-6 flex flex-wrap items-center gap-2">
          <input name="q" defaultValue={q} placeholder="Search by email…" className={`${control} min-w-[220px] flex-1`} />
          <select name="client" defaultValue={clientId ?? ""} className={control}>
            <option value="">All clients</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <button className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium hover:bg-stone-50">Filter</button>
          {(q || clientId) && <Link href="/dashboard/access" className="px-2 text-sm text-stone-500 hover:text-stone-900">Clear</Link>}
        </form>

        <div className="mt-4 overflow-hidden rounded-xl border border-stone-200 bg-white">
          <div className={`hidden gap-4 border-b border-stone-100 px-4 py-2 text-xs font-medium uppercase tracking-wider text-stone-400 sm:grid ${columns}`}>
            <span>Person</span><span>Shared</span><span>Pages</span><span>Access</span><span>Invited</span><span />
          </div>

          {people.size === 0 && (
            <p className="p-10 text-center text-sm text-stone-500">
              {q || clientId ? "No one matches this filter." : "You haven’t shared anything yet. Use Share on a page, folder or client."}
            </p>
          )}

          {[...people].map(([email, list]) => {
            const pageCount = new Set(list.flatMap((g) => g.pageIds)).size;
            const editors = list.filter((g) => g.role === "editor").length;
            const counts = (["client", "folder", "page"] as const)
              .map((k) => [k, list.filter((g) => g.kind === k).length] as const)
              .filter(([, n]) => n)
              .map(([k, n]) => plural(n, k));
            const latest = list.reduce((a, g) => (g.createdAt > a ? g.createdAt : a), "");
            return (
              <details key={email} className="group border-b border-stone-100 last:border-b-0">
                <summary className={`grid cursor-pointer list-none grid-cols-1 items-center gap-x-4 gap-y-1 px-4 py-3 text-sm hover:bg-stone-50 ${columns} [&::-webkit-details-marker]:hidden`}>
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-stone-100 text-xs font-semibold uppercase text-stone-600">{email[0]}</span>
                    <span className="truncate font-medium">{email}</span>
                    {teamEmails.has(email) && <Link href="/dashboard/team" className="shrink-0 rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-600 hover:bg-stone-200" title="Also on your team — see Team for their team access">Team</Link>}
                  </span>
                  <span className="truncate text-stone-500">{counts.join(" · ")}</span>
                  <span className="text-stone-500">{plural(pageCount, "page")}</span>
                  <span>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${editors ? "bg-amber-50 text-amber-800" : "bg-stone-100 text-stone-600"}`}>
                      {editors === list.length ? "Can edit" : editors ? "Edit on some" : "Can comment"}
                    </span>
                  </span>
                  <span className="text-xs text-stone-500">{timeAgo(latest)}</span>
                  <span className="hidden text-stone-400 transition-transform group-open:rotate-90 sm:block">›</span>
                </summary>

                <div className="border-t border-stone-100 bg-stone-50/60 px-4 py-2 sm:pl-[60px]">
                  <ul className="divide-y divide-stone-200/70">
                    {list.map((g) => (
                      <li key={g.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm">
                        <span className="w-24 shrink-0 text-xs text-stone-400">{KIND[g.kind]}</span>
                        <Link href={g.manageHref} className="min-w-0 flex-1 truncate hover:underline" title={g.label}>
                          {g.label}
                          {g.kind !== "page" && <span className="text-stone-400"> · {plural(g.pageIds.length, "page")}</span>}
                        </Link>
                        <span className="w-32 text-stone-500">{g.role === "editor" ? "Can edit content" : "Can comment"}</span>
                        <form action={g.kind === "page" ? removeMemberAction : removeGroupMemberAction}>
                          <input type="hidden" name="memberId" value={g.id} />
                          {g.kind === "page" && <input type="hidden" name="pageId" value={g.targetId!} />}
                          <button className="rounded-md px-2 py-1 text-stone-500 hover:bg-red-50 hover:text-red-600">Remove</button>
                        </form>
                      </li>
                    ))}
                  </ul>
                  <form action={removePersonAction} className="flex justify-end py-2">
                    <input type="hidden" name="email" value={email} />
                    <ConfirmButton message={`Remove ${email} from every page, folder and client?`} className="rounded-md px-2 py-1 text-sm text-red-600 hover:bg-red-50">
                      Remove from everything
                    </ConfirmButton>
                  </form>
                </div>
              </details>
            );
          })}
        </div>
        {people.size > 0 && (
          <p className="mt-3 text-right text-xs text-stone-500">{plural(people.size, "person", "people")} · {plural(grants.length, "invitation")}</p>
        )}
      </main>
    </div>
  );
}
