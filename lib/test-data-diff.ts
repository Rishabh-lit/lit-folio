import { statusOf } from "./status";

/** Describes, in plain words, how the review site's test data changes when it's replaced with live data.
 *  "added" = only in live (appears on the review site), "removed" = only on the review site (disappears),
 *  "changed" = exists in both but differs. Pure function — no database access. */

type Row = Record<string, unknown>;
export type Data = Record<string, Row[]>;
export type Change = { kind: "added" | "removed" | "changed"; text: string };
export type Section = { title: string; changes: Change[]; more: number };

const MAX_PER_SECTION = 40;

const KEY: Record<string, (r: Row) => string> = {
  page_seen: (r) => `${r.email}|${r.page_id}`,
  notification_state: (r) => String(r.email),
  team: (r) => String(r.email),
};
const keyOf = (table: string, r: Row) => (KEY[table] ?? ((x: Row) => String(x.id)))(r);
const same = (a: Row, b: Row) => JSON.stringify(a) === JSON.stringify(b);
const ROLE: Record<string, string> = { team: "team member", editor: "can edit content", commenter: "can comment" };

/** Rows only in `after`, only in `before`, and in both but different. */
function compare(table: string, before: Row[] = [], after: Row[] = []) {
  const b = new Map(before.map((r) => [keyOf(table, r), r]));
  const a = new Map(after.map((r) => [keyOf(table, r), r]));
  return {
    added: [...a.entries()].filter(([k]) => !b.has(k)).map(([, r]) => r),
    removed: [...b.entries()].filter(([k]) => !a.has(k)).map(([, r]) => r),
    changed: [...a.entries()].filter(([k, r]) => b.has(k) && !same(b.get(k)!, r)).map(([k, r]) => ({ before: b.get(k)!, after: r, key: k })),
  };
}

export function describeChanges(test: Data, live: Data): Section[] {
  // Names for labels, preferring live (what the review site will show afterwards).
  const name = new Map<string, string>();
  for (const d of [test, live]) {
    for (const c of d.clients ?? []) name.set(`client:${c.id}`, String(c.name));
    for (const f of d.folders ?? []) name.set(`folder:${f.id}`, String(f.name));
    for (const p of d.pages ?? []) name.set(`page:${p.id}`, String(p.title));
  }
  const client = (id: unknown) => name.get(`client:${id}`) ?? "a client";
  const folder = (id: unknown) => (id ? name.get(`folder:${id}`) ?? "a folder" : "no folder");
  const page = (id: unknown) => name.get(`page:${id}`) ?? "a page";

  const sections: Section[] = [];
  const add = (title: string, changes: Change[]) => {
    if (changes.length) sections.push({ title, changes: changes.slice(0, MAX_PER_SECTION), more: Math.max(0, changes.length - MAX_PER_SECTION) });
  };

  // Clients
  const c = compare("clients", test.clients, live.clients);
  add("Clients", [
    ...c.added.map((r): Change => ({ kind: "added", text: `${r.name} (/${r.slug})` })),
    ...c.removed.map((r): Change => ({ kind: "removed", text: `${r.name} (/${r.slug})` })),
    ...c.changed.map(({ before, after }): Change => ({
      kind: "changed",
      text: before.name !== after.name ? `${before.name} → renamed to ${after.name}` : `${after.name}: URL /${before.slug} → /${after.slug}`,
    })),
  ]);

  // Folders
  const f = compare("folders", test.folders, live.folders);
  add("Folders", [
    ...f.added.map((r): Change => ({ kind: "added", text: `${client(r.client_id)} › ${r.name}` })),
    ...f.removed.map((r): Change => ({ kind: "removed", text: `${client(r.client_id)} › ${r.name}` })),
    ...f.changed.map(({ before, after }): Change => ({
      kind: "changed",
      text: before.name !== after.name ? `${before.name} → renamed to ${after.name}`
        : before.parent_id !== after.parent_id ? `${after.name}: moved into ${folder(after.parent_id)}` : `${after.name}: URL name changed`,
    })),
  ]);

  // Pages
  const p = compare("pages", test.pages, live.pages);
  add("Pages", [
    ...p.added.map((r): Change => ({ kind: "added", text: `${client(r.client_id)} › ${r.title}` })),
    ...p.removed.map((r): Change => ({ kind: "removed", text: `${client(r.client_id)} › ${r.title}` })),
    ...p.changed.flatMap(({ before, after }): Change[] => {
      const out: string[] = [];
      if (before.title !== after.title) out.push(`renamed from “${before.title}”`);
      if (before.slug !== after.slug) out.push(`URL /${before.slug} → /${after.slug}`);
      if (before.folder_id !== after.folder_id) out.push(`moved to ${folder(after.folder_id)}`);
      if (before.client_id !== after.client_id) out.push(`moved to client ${client(after.client_id)}`);
      if (before.published_version_id !== after.published_version_id) out.push("different live version");
      if (!before.deleted_at !== !after.deleted_at) out.push(after.deleted_at ? "moved to Trash" : "restored from Trash");
      if (before.status !== after.status) out.push(`status ${statusOf(String(before.status)).label} → ${statusOf(String(after.status)).label}`);
      return out.length ? [{ kind: "changed", text: `${after.title}: ${out.join(", ")}` }] : [];
    }),
  ]);

  // Activity per page: versions, comments, drafts — grouped so hundreds of rows read as a few lines.
  const perPage = (table: string, noun: string, title: string) => {
    const d = compare(table, test[table], live[table]);
    const tally = new Map<string, { added: number; removed: number; changed: number }>();
    const bump = (r: Row, k: "added" | "removed" | "changed") => {
      const t = tally.get(String(r.page_id)) ?? { added: 0, removed: 0, changed: 0 };
      t[k]++;
      tally.set(String(r.page_id), t);
    };
    d.added.forEach((r) => bump(r, "added"));
    d.removed.forEach((r) => bump(r, "removed"));
    d.changed.forEach(({ after }) => bump(after, "changed"));
    const plural = (n: number) => `${n} ${noun}${n === 1 ? "" : "s"}`;
    add(title, [...tally.entries()].flatMap(([pid, t]): Change[] => [
      ...(t.added ? [{ kind: "added" as const, text: `${page(pid)}: ${plural(t.added)}` }] : []),
      ...(t.removed ? [{ kind: "removed" as const, text: `${page(pid)}: ${plural(t.removed)}` }] : []),
      ...(t.changed ? [{ kind: "changed" as const, text: `${page(pid)}: ${plural(t.changed)} updated` }] : []),
    ]));
  };
  perPage("comments", "comment", "Comments");
  perPage("versions", "version", "Versions");
  perPage("drafts", "draft", "Drafts and approvals");

  // Access: page invitations and folder / whole-client invitations (clients and team assignments).
  const target = (r: Row, kind: "page" | "group") =>
    kind === "page" ? page(r.page_id) : r.folder_id ? `${client(r.client_id)} › ${folder(r.folder_id)} (folder)` : `${client(r.client_id)} (whole client)`;
  const access = (table: string, kind: "page" | "group", team: boolean): Change[] => {
    const filter = (rows: Row[] = []) => rows.filter((r) => (r.role === "team") === team);
    const d = compare(table, filter(test[table]), filter(live[table]));
    return [
      ...d.added.map((r): Change => ({ kind: "added", text: `${r.email} → ${target(r, kind)} (${ROLE[String(r.role)]})` })),
      ...d.removed.map((r): Change => ({ kind: "removed", text: `${r.email} → ${target(r, kind)}` })),
      ...d.changed.map(({ before, after }): Change => ({
        kind: "changed", text: `${after.email} → ${target(after, kind)}: ${ROLE[String(before.role)]} → ${ROLE[String(after.role)]}`,
      })),
    ];
  };
  add("Client access", [...access("members", "page", false), ...access("folder_members", "group", false)]);

  const t = compare("team", test.team, live.team);
  add("Team", [
    ...t.added.map((r): Change => ({ kind: "added", text: `${r.email} (${r.role === "admin" ? "admin" : "team member"})` })),
    ...t.removed.map((r): Change => ({ kind: "removed", text: `${r.email}` })),
    ...t.changed.filter(({ before, after }) => before.role !== after.role)
      .map(({ after }): Change => ({ kind: "changed", text: `${after.email}: now ${after.role === "admin" ? "admin" : "team member"}` })),
    ...access("members", "page", true),
    ...access("folder_members", "group", true),
  ]);

  // Redirects and read state: just counts.
  const quiet: Change[] = [];
  const r = compare("redirects", test.redirects, live.redirects);
  if (r.added.length || r.removed.length) quiet.push({ kind: "changed", text: `Old-address redirects: ${r.added.length} added, ${r.removed.length} removed` });
  const sl = compare("page_status_log", test.page_status_log, live.page_status_log);
  if (sl.added.length || sl.removed.length) quiet.push({ kind: "changed", text: `Status history: ${sl.added.length} added, ${sl.removed.length} removed` });
  const seen = compare("page_seen", test.page_seen, live.page_seen);
  const ns = compare("notification_state", test.notification_state, live.notification_state);
  const n = seen.added.length + seen.removed.length + seen.changed.length + ns.added.length + ns.removed.length + ns.changed.length;
  if (n) quiet.push({ kind: "changed", text: `Notification read-status and settings: ${n} update${n === 1 ? "" : "s"}` });
  add("Other", quiet);

  return sections;
}
