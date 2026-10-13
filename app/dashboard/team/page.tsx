import Link from "next/link";
import { redirect } from "next/navigation";
import { getViewer, ownerEmails } from "@/lib/auth";
import { sql } from "@/lib/db";
import { listGrants, ROLE_LABEL, Tree, type Grant } from "@/lib/sharing";
import { removeGroupMemberAction, removeMemberAction, removeTeamMemberAction, setTeamRoleAction } from "../actions";
import { AddTeamForm, AssignScopeForm, ConfirmButton, type ScopeOption } from "../forms";
import { TopBar, timeAgo } from "../ui";

const KIND: Record<Grant["kind"], string> = { page: "Page", folder: "Folder", client: "Whole client" };
const columns = "sm:grid-cols-[minmax(0,1fr)_130px_190px_90px_20px]";
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Your own team: admins (everything) and team members (only the clients, folders or pages assigned to them). */
export default async function TeamPage() {
  const viewer = await getViewer();
  if (!viewer) redirect("/sign-in");
  if (!viewer.isAdmin) redirect("/dashboard");

  const [team, clients, folders, pages, grants] = await Promise.all([
    sql`SELECT email, role, created_at FROM team ORDER BY role, email`,
    sql`SELECT id, name FROM clients ORDER BY lower(name)`,
    sql`SELECT id, client_id, parent_id, name FROM folders`,
    sql`SELECT id, title, client_id, folder_id FROM pages WHERE deleted_at IS NULL ORDER BY lower(title)`,
    listGrants(),
  ]);
  const tree = new Tree(folders as never[], pages as never[]);
  const clientName = new Map(clients.map((c) => [c.id as string, c.name as string]));
  const options: ScopeOption[] = [
    ...clients.map((c) => ({ value: `client:${c.id}`, label: c.name, group: "Whole client" as const })),
    ...folders
      .map((f) => ({ value: `folder:${f.id}`, label: [clientName.get(f.client_id), ...tree.names(f.id)].join(" › "), group: "Folder" as const }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    ...pages.map((p) => ({ value: `page:${p.id}`, label: [clientName.get(p.client_id), ...tree.names(p.folder_id), p.title].join(" › "), group: "Page" as const })),
  ];
  const assigned = new Map<string, Grant[]>();
  // Other invitations the same person has (sent with Share, like a client's) — shown here too so nothing is hidden.
  const invited = new Map<string, Grant[]>();
  for (const g of grants) {
    const map = g.role === "team" ? assigned : invited;
    map.set(g.email, [...(map.get(g.email) ?? []), g]);
  }

  return (
    <div className="min-h-screen">
      <TopBar />
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <Link href="/dashboard" className="text-sm text-stone-500 hover:text-stone-900">← Dashboard</Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Team</h1>
        <p className="mt-1 text-sm text-stone-500">
          People who work on pages with you. <b>Admins</b> see and manage everything. <b>Team members</b> only see the clients, folders or pages you
          give them. There they can comment, edit, approve and publish changes, and share with clients.
        </p>

        <section className="mt-6 rounded-xl border border-stone-200 bg-white p-5">
          <h2 className="font-medium">Add to team</h2>
          <div className="mt-3"><AddTeamForm options={options} /></div>
        </section>

        <div className="mt-6 overflow-hidden rounded-xl border border-stone-200 bg-white">
          <div className={`hidden gap-4 border-b border-stone-100 px-4 py-2 text-xs font-medium uppercase tracking-wider text-stone-400 sm:grid ${columns}`}>
            <span>Person</span><span>Role</span><span>Access</span><span>Added</span><span />
          </div>

          {ownerEmails().map((email) => (
            <div key={email} className={`grid grid-cols-1 items-center gap-x-4 gap-y-1 border-b border-stone-100 px-4 py-3 text-sm ${columns}`}>
              <Person email={email} you={email === viewer.email} />
              <span><Badge tone="dark">Owner</Badge></span>
              <span className="text-stone-500">Everything</span>
              <span className="text-xs text-stone-400">—</span>
              <span />
            </div>
          ))}

          {team.map((m) => {
            const list = assigned.get(m.email) ?? [];
            const extra = invited.get(m.email) ?? [];
            const pageCount = new Set(list.flatMap((g) => g.pageIds)).size;
            const extraPages = new Set(extra.flatMap((g) => g.pageIds)).size;
            const summary = (m.role === "admin" ? "Everything"
              : list.length ? `${(["client", "folder", "page"] as const).map((k) => [k, list.filter((g) => g.kind === k).length] as const).filter(([, n]) => n).map(([k, n]) => plural(n, k)).join(" · ")} · ${plural(pageCount, "page")}`
              : "No team access") + (m.role === "member" && extra.length ? ` · +${plural(extraPages, "page")} via Share` : "");
            return (
              <details key={m.email} className="group border-b border-stone-100 last:border-b-0">
                <summary className={`grid cursor-pointer list-none grid-cols-1 items-center gap-x-4 gap-y-1 px-4 py-3 text-sm hover:bg-stone-50 ${columns} [&::-webkit-details-marker]:hidden`}>
                  <Person email={m.email} you={m.email === viewer.email} />
                  <span><Badge tone={m.role === "admin" ? "dark" : "light"}>{m.role === "admin" ? "Admin" : "Team member"}</Badge></span>
                  <span className={`truncate ${list.length || m.role === "admin" ? "text-stone-500" : "text-amber-700"}`} title={summary}>{summary}</span>
                  <span className="text-xs text-stone-500">{timeAgo(new Date(m.created_at).toISOString())}</span>
                  <span className="hidden text-stone-400 transition-transform group-open:rotate-90 sm:block">›</span>
                </summary>

                <div className="space-y-3 border-t border-stone-100 bg-stone-50/60 px-4 py-3 sm:pl-[60px]">
                  {m.role === "member" && (
                    <>
                      {list.length > 0 && (
                        <ul className="divide-y divide-stone-200/70">
                          {list.map((g) => (
                            <li key={g.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm">
                              <span className="w-24 shrink-0 text-xs text-stone-400">{KIND[g.kind]}</span>
                              <span className="min-w-0 flex-1 truncate" title={g.label}>
                                {g.label}
                                {g.kind !== "page" && <span className="text-stone-400"> · {plural(g.pageIds.length, "page")}</span>}
                              </span>
                              <form action={g.kind === "page" ? removeMemberAction : removeGroupMemberAction}>
                                <input type="hidden" name="memberId" value={g.id} />
                                {g.kind === "page" && <input type="hidden" name="pageId" value={g.targetId!} />}
                                <button className="rounded-md px-2 py-1 text-stone-500 hover:bg-red-50 hover:text-red-600">Remove</button>
                              </form>
                            </li>
                          ))}
                        </ul>
                      )}
                      <AssignScopeForm email={m.email} options={options} />
                    </>
                  )}
                  {extra.length > 0 && (
                    <div>
                      <h3 className="text-xs font-medium uppercase tracking-wider text-stone-400">Also invited with Share</h3>
                      <p className="text-xs text-stone-500">Separate from team access — these stay until removed here or in Client access.</p>
                      <ul className="mt-1 divide-y divide-stone-200/70">
                        {extra.map((g) => (
                          <li key={g.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm">
                            <span className="w-24 shrink-0 text-xs text-stone-400">{KIND[g.kind]}</span>
                            <span className="min-w-0 flex-1 truncate" title={g.label}>
                              {g.label}
                              {g.kind !== "page" && <span className="text-stone-400"> · {plural(g.pageIds.length, "page")}</span>}
                            </span>
                            <span className="w-32 text-stone-500">{ROLE_LABEL[g.role]}</span>
                            <form action={g.kind === "page" ? removeMemberAction : removeGroupMemberAction}>
                              <input type="hidden" name="memberId" value={g.id} />
                              {g.kind === "page" && <input type="hidden" name="pageId" value={g.targetId!} />}
                              <button className="rounded-md px-2 py-1 text-stone-500 hover:bg-red-50 hover:text-red-600">Remove</button>
                            </form>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div className="flex flex-wrap justify-end gap-2">
                    <form action={setTeamRoleAction}>
                      <input type="hidden" name="email" value={m.email} />
                      <input type="hidden" name="role" value={m.role === "admin" ? "member" : "admin"} />
                      <ConfirmButton
                        message={m.role === "admin" ? `Make ${m.email} a team member? They'll only see what's assigned to them.` : `Make ${m.email} an admin? They'll see and manage everything.`}
                        className="rounded-md px-2 py-1 text-sm text-stone-600 hover:bg-stone-100"
                      >
                        {m.role === "admin" ? "Change to team member" : "Make admin"}
                      </ConfirmButton>
                    </form>
                    <form action={removeTeamMemberAction}>
                      <input type="hidden" name="email" value={m.email} />
                      <ConfirmButton message={`Remove ${m.email} from the team? They lose all team access.`} className="rounded-md px-2 py-1 text-sm text-red-600 hover:bg-red-50">
                        Remove from team
                      </ConfirmButton>
                    </form>
                  </div>
                </div>
              </details>
            );
          })}
        </div>
      </main>
    </div>
  );
}

function Person({ email, you }: { email: string; you: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-stone-100 text-xs font-semibold uppercase text-stone-600">{email[0]}</span>
      <span className="truncate font-medium">{email}{you && <span className="font-normal text-stone-400"> (you)</span>}</span>
    </span>
  );
}

function Badge({ tone, children }: { tone: "dark" | "light"; children: React.ReactNode }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${tone === "dark" ? "bg-stone-900 text-white" : "bg-stone-100 text-stone-700"}`}>{children}</span>
  );
}
