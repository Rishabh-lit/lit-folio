"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { timeAgo } from "@/components/review/time";
import { slugify } from "@/lib/slugs";
import { STATUSES, statusOf } from "@/lib/status";
import {
  type ActionResult, createClientAction, createFolderAction, createPageAction, deleteClientAction, deleteFolderAction,
  deletePageAction, duplicatePageAction, renameClientAction, renameFolderAction, setPageStatusAction, updatePageAction,
} from "./actions";

export type PageItem = {
  id: string; slug: string; title: string; client_id: string; folder_id: string | null; updated_at: string; created_at: string;
  version: number; open_comments: number; pending: number; role: string | null; unread: number;
  status: string | null; status_change: { by: string; at: string } | null;
};
export type ClientItem = { id: string; name: string; slug: string };
type TemplateItem = { slug: string; title: string; name: string; pageSlug: string };
export type FolderItem = { id: string; client_id: string; parent_id: string | null; name: string; slug: string };

type Sort = "updated" | "name" | "comments" | "newest";
type Filter = "all" | "new" | "pending" | "comments" | "quiet" | `status:${string}`;
type Modal =
  | { kind: "name"; title: string; label: string; initial: string; submit: (name: string) => Promise<ActionResult> }
  | { kind: "client"; client: ClientItem | null }
  | { kind: "folder"; clientId: string; parentId: string | null; folder: FolderItem | null }
  | { kind: "confirm"; title: string; message: string; confirm: string; run: () => Promise<ActionResult> }
  | { kind: "page"; page: PageItem | null; clientId: string | null; folderId: string | null };

const SORTS: Record<Sort, string> = { updated: "Recently updated", name: "Name A–Z", comments: "Most open comments", newest: "Newest first" };
type DateRange = "any" | "today" | "7d" | "30d" | "90d" | "year" | "custom";
const DATES: Record<DateRange, string> = {
  any: "Any time", today: "Today", "7d": "Last 7 days", "30d": "Last 30 days", "90d": "Last 3 months", year: "This year", custom: "Custom range…",
};
/** Start (inclusive) and end (exclusive) of a date filter on "last updated", in the viewer's time zone. */
function dateBounds(range: DateRange, from: string, to: string): [number, number] | null {
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const now = new Date();
  const days = (n: number) => startOfDay(now) - (n - 1) * 86_400_000;
  switch (range) {
    case "today": return [startOfDay(now), Infinity];
    case "7d": return [days(7), Infinity];
    case "30d": return [days(30), Infinity];
    case "90d": return [days(90), Infinity];
    case "year": return [new Date(now.getFullYear(), 0, 1).getTime(), Infinity];
    case "custom": {
      // <input type=date> gives YYYY-MM-DD; parse as local dates. The end day is included.
      const local = (v: string) => { const [y, m, d] = v.split("-").map(Number); return new Date(y, m - 1, d).getTime(); };
      return [from ? local(from) : -Infinity, to ? local(to) + 86_400_000 : Infinity];
    }
    default: return null;
  }
}
const FILTERS: Record<Filter, string> = { all: "All pages", new: "New activity", pending: "Awaiting approval", comments: "Has open comments", quiet: "No open feedback" };
const control = "rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-900";
const field = `w-full ${control}`;

// Grid columns with and without the Status column (literal strings so Tailwind generates them).
const COLS = "lg:grid-cols-[minmax(0,1fr)_200px_170px_90px_auto]";
const COLS_STATUS = "lg:grid-cols-[minmax(0,1fr)_170px_160px_160px_90px_auto]";

export function DashboardApp({ isAdmin, peopleCount, teamCount, trashCount = 0, manage, testSite = false, showStatus = false, pages, clients, folders, templates }: {
  isAdmin: boolean; peopleCount: number; teamCount: number; trashCount?: number; manage: { clients: string[]; folders: string[] }; testSite?: boolean; showStatus?: boolean;
  pages: PageItem[]; clients: ClientItem[]; folders: FolderItem[]; templates: TemplateItem[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [, startTransition] = useTransition();
  const [modal, setModal] = useState<Modal | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  const [browseOpen, setBrowseOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  // View state lives in the URL so a filtered view can be bookmarked or shared.
  const clientId = params.get("client");
  const folderId = params.get("folder");
  const q = params.get("q") ?? "";
  const sort = (params.get("sort") as Sort) || "updated";
  const filter = (params.get("filter") as Filter) || "all";
  const dateRange = (params.get("date") as DateRange) || "any";
  const dateFrom = params.get("from") ?? "";
  const dateTo = params.get("to") ?? "";
  const setParams = (next: Record<string, string | null>) => {
    const sp = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) {
      if (v) sp.set(k, v);
      else sp.delete(k);
    }
    startTransition(() => router.replace(`${pathname}${sp.toString() ? `?${sp}` : ""}`, { scroll: false }));
  };
  const [search, setSearch] = useState(q);
  useEffect(() => {
    const t = setTimeout(() => search !== q && setParams({ q: search || null }), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [menu]);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3500);
  };

  // Admins share anything; team members share what's assigned to them.
  const canShareClient = (cid: string) => isAdmin || manage.clients.includes(cid);
  const canShareFolder = (fid: string) => isAdmin || manage.folders.includes(fid);

  // ---- derived structure ----------------------------------------------------------------------
  const clientById = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients]);
  const folderById = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders]);
  const childrenOf = useMemo(() => {
    const map = new Map<string, FolderItem[]>();
    for (const f of folders) {
      const key = f.parent_id ?? `client:${f.client_id}`;
      map.set(key, [...(map.get(key) ?? []), f]);
    }
    return map;
  }, [folders]);
  const descendants = (id: string): Set<string> => {
    const out = new Set([id]);
    const walk = (fid: string) => (childrenOf.get(fid) ?? []).forEach((c) => { out.add(c.id); walk(c.id); });
    walk(id);
    return out;
  };
  const folderPath = (fid: string | null): FolderItem[] => {
    const path: FolderItem[] = [];
    for (let f = fid ? folderById.get(fid) : undefined; f; f = f.parent_id ? folderById.get(f.parent_id) : undefined) path.unshift(f);
    return path;
  };
  /** Full public address: /client/folder/subfolder/page */
  const pathOf = (p: PageItem) =>
    `/${[clientById.get(p.client_id)?.slug ?? "?", ...folderPath(p.folder_id).map((f) => f.slug), p.slug].join("/")}`;
  const countIn = (fid: string) => {
    const ids = descendants(fid);
    return pages.filter((p) => p.folder_id && ids.has(p.folder_id)).length;
  };

  const visible = useMemo(() => {
    const scopeFolders = folderId ? descendants(folderId) : null;
    const needle = q.trim().toLowerCase();
    const bounds = dateBounds(dateRange, dateFrom, dateTo);
    const list = pages.filter((p) => {
      if (clientId && p.client_id !== clientId) return false;
      if (scopeFolders && !(p.folder_id && scopeFolders.has(p.folder_id))) return false;
      if (needle && !`${p.title} ${pathOf(p)} ${clientById.get(p.client_id)?.name ?? ""}`.toLowerCase().includes(needle)) return false;
      if (filter === "new" && !p.unread) return false;
      if (filter === "pending" && !p.pending) return false;
      if (filter === "comments" && !p.open_comments) return false;
      if (filter === "quiet" && (p.pending || p.open_comments)) return false;
      if (filter.startsWith("status:") && (p.status ?? "not_started") !== filter.slice(7)) return false;
      if (bounds) {
        const t = new Date(p.updated_at).getTime();
        if (t < bounds[0] || t >= bounds[1]) return false;
      }
      return true;
    });
    const by: Record<Sort, (a: PageItem, b: PageItem) => number> = {
      updated: (a, b) => b.updated_at.localeCompare(a.updated_at),
      newest: (a, b) => b.created_at.localeCompare(a.created_at),
      name: (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }),
      comments: (a, b) => b.open_comments - a.open_comments || b.pending - a.pending,
    };
    return list.sort(by[sort]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages, clientId, folderId, q, sort, filter, dateRange, dateFrom, dateTo, clientById, childrenOf]);

  // ---- mutations ----------------------------------------------------------------------------------
  const run = async (fn: () => Promise<ActionResult>, ok: string) => {
    const res = await fn();
    if (res.error) return res.error;
    setModal(null);
    flash(ok);
    router.refresh();
    return null;
  };
  const newClient = () => setModal({ kind: "client", client: null });
  const newFolder = (cid: string, parent: string | null) => setModal({ kind: "folder", clientId: cid, parentId: parent, folder: null });

  const scopeClient = clientId ? clientById.get(clientId) : null;
  const scopePath = folderPath(folderId);
  const selectScope = (cid: string | null, fid: string | null) => {
    setParams({ client: cid, folder: fid });
    setBrowseOpen(false);
  };

  // ---- sidebar tree -----------------------------------------------------------------------------
  const renderTree = (parentKey: string, depth: number): React.ReactNode => (
    <ul>
      {(childrenOf.get(parentKey) ?? []).map((f) => {
        const kids = childrenOf.get(f.id)?.length ?? 0;
        const open = !collapsed.has(f.id);
        return (
          <li key={f.id}>
            <Row
              active={folderId === f.id}
              depth={depth}
              icon="📁"
              label={f.name}
              count={countIn(f.id)}
              caret={kids ? (open ? "▾" : "▸") : null}
              onCaret={() => setCollapsed((s) => { const n = new Set(s); if (n.has(f.id)) n.delete(f.id); else n.add(f.id); return n; })}
              onClick={() => selectScope(f.client_id, f.id)}
              menuId={canShareFolder(f.id) ? `folder:${f.id}` : null}
              menuOpen={menu === `folder:${f.id}`}
              setMenu={setMenu}
              items={!isAdmin ? [["Share folder", () => router.push(`/dashboard/folders/${f.id}`)]] : [
                ["Share folder", () => router.push(`/dashboard/folders/${f.id}`)],
                ["New subfolder", () => newFolder(f.client_id, f.id)],
                ["New page here", () => setModal({ kind: "page", page: null, clientId: f.client_id, folderId: f.id })],
                ["Rename / URL", () => setModal({ kind: "folder", clientId: f.client_id, parentId: f.parent_id, folder: f })],
                ["Delete folder", () => setModal({ kind: "confirm", title: `Delete “${f.name}”?`, message: "Pages and subfolders inside will move up one level. No pages are deleted. People this folder is shared with lose access to its pages.", confirm: "Delete folder", run: async () => { const r = await deleteFolderAction(f.id); if (!r.error && folderId && descendants(f.id).has(folderId)) selectScope(f.client_id, f.parent_id); return r; } })],
              ]}
            />
            {kids > 0 && open && renderTree(f.id, depth + 1)}
          </li>
        );
      })}
    </ul>
  );

  const sidebar = (
    <nav className="space-y-1 p-3 text-sm">
      <Row active={!clientId} depth={0} icon="▦" label="All pages" count={pages.length} onClick={() => selectScope(null, null)} />
      <div className="px-2 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wider text-stone-400">Clients</div>
      {clients.map((c) => {
        const open = !collapsed.has(c.id);
        const hasFolders = (childrenOf.get(`client:${c.id}`) ?? []).length > 0;
        return (
          <div key={c.id}>
            <Row
              active={clientId === c.id && !folderId}
              depth={0}
              icon="👤"
              label={c.name}
              count={pages.filter((p) => p.client_id === c.id).length}
              caret={hasFolders ? (open ? "▾" : "▸") : null}
              onCaret={() => setCollapsed((s) => { const n = new Set(s); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); return n; })}
              onClick={() => selectScope(c.id, null)}
              menuId={canShareClient(c.id) ? `client:${c.id}` : null}
              menuOpen={menu === `client:${c.id}`}
              setMenu={setMenu}
              items={!isAdmin ? [["Share client", () => router.push(`/dashboard/clients/${c.id}`)]] : [
                ["Share client", () => router.push(`/dashboard/clients/${c.id}`)],
                ["New folder", () => newFolder(c.id, null)],
                ["New page", () => setModal({ kind: "page", page: null, clientId: c.id, folderId: null })],
                ["Rename / URL", () => setModal({ kind: "client", client: c })],
                ["Delete client", () => setModal({ kind: "confirm", title: `Delete “${c.name}”?`, message: "Only empty clients can be deleted. Move or delete their pages first. Folders are removed with the client.", confirm: "Delete client", run: async () => { const r = await deleteClientAction(c.id); if (!r.error && clientId === c.id) selectScope(null, null); return r; } })],
              ]}
            />
            {open && renderTree(`client:${c.id}`, 1)}
          </div>
        );
      })}
      {isAdmin && (
        <button onClick={newClient} className="mt-2 w-full rounded-lg px-2 py-1.5 text-left text-stone-500 hover:bg-stone-100 hover:text-stone-900">+ Add client</button>
      )}
    </nav>
  );

  const adminLinks = isAdmin && (
    <div className="border-t border-stone-200 p-3 text-sm">
      <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-stone-400">Admin</div>
      <Link href="/dashboard/access" className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-stone-700 hover:bg-stone-100 hover:text-stone-900">
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-4 w-4 text-stone-500" aria-hidden>
          <circle cx="7.5" cy="7" r="3" /><path d="M2 16.5c.6-2.8 2.8-4.5 5.5-4.5s4.9 1.7 5.5 4.5" /><path d="M13 4.2a3 3 0 0 1 0 5.6M15 12.4c1.5.6 2.6 2 3 4.1" />
        </svg>
        Client access
        <span className="ml-auto text-xs text-stone-400">{peopleCount}</span>
      </Link>
      <Link href="/dashboard/team" className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-stone-700 hover:bg-stone-100 hover:text-stone-900">
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-4 w-4 text-stone-500" aria-hidden>
          <path d="M10 2.5 3.5 5v4.5c0 4 2.8 7 6.5 8 3.7-1 6.5-4 6.5-8V5L10 2.5Z" /><path d="m7.2 10 2 2 3.6-3.8" />
        </svg>
        Team
        <span className="ml-auto text-xs text-stone-400">{teamCount}</span>
      </Link>
      <Link href="/dashboard/trash" className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-stone-700 hover:bg-stone-100 hover:text-stone-900">
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-4 w-4 text-stone-500" aria-hidden>
          <path d="M3.5 5.5h13M8 5.5V4h4v1.5M5 5.5l.8 10.2a1 1 0 0 0 1 .8h6.4a1 1 0 0 0 1-.8L15 5.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Trash
        <span className="ml-auto text-xs text-stone-400">{trashCount}</span>
      </Link>
      {testSite && (
        <Link href="/dashboard/test-data" className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-stone-700 hover:bg-stone-100 hover:text-stone-900">
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-4 w-4 text-stone-500" aria-hidden>
            <path d="M16 10a6 6 0 1 1-1.8-4.3M16 3.5v3h-3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Refresh test data
          <span className="ml-auto rounded bg-amber-100 px-1.5 text-[10px] font-semibold uppercase text-amber-800">Review</span>
        </Link>
      )}
    </div>
  );

  return (
    <div className="flex min-h-0 flex-1">
      <aside className="hidden w-72 shrink-0 flex-col border-r border-stone-200 bg-white md:flex">
        <div className="min-h-0 flex-1 overflow-y-auto">{sidebar}</div>
        {adminLinks}
      </aside>

      <main className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
          {/* breadcrumb + actions */}
          <div className="flex flex-wrap items-center gap-3">
            <button onClick={() => setBrowseOpen((v) => !v)} className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm md:hidden">☰ Browse</button>
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1 text-xl font-semibold tracking-tight">
              <button onClick={() => selectScope(null, null)} className={scopeClient ? "text-stone-400 hover:text-stone-900" : ""}>All pages</button>
              {scopeClient && (
                <>
                  <span className="text-stone-300">/</span>
                  <button onClick={() => selectScope(scopeClient.id, null)} className={scopePath.length ? "text-stone-400 hover:text-stone-900" : ""}>{scopeClient.name}</button>
                </>
              )}
              {scopePath.map((f, i) => (
                <span key={f.id} className="flex items-center gap-1">
                  <span className="text-stone-300">/</span>
                  <button onClick={() => selectScope(f.client_id, f.id)} className={i < scopePath.length - 1 ? "text-stone-400 hover:text-stone-900" : ""}>{f.name}</button>
                </span>
              ))}
            </div>
            {scopeClient && (folderId ? canShareFolder(folderId) : canShareClient(scopeClient.id)) && (
              <Link href={folderId ? `/dashboard/folders/${folderId}` : `/dashboard/clients/${scopeClient.id}`} className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-medium hover:bg-stone-50">
                {folderId ? "Share folder" : "Share client"}
              </Link>
            )}
            {isAdmin && scopeClient && (
              <button onClick={() => newFolder(scopeClient.id, folderId)} className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-medium hover:bg-stone-50">+ Folder</button>
            )}
            {isAdmin && (
              <button
                onClick={() => (clients.length ? setModal({ kind: "page", page: null, clientId: clientId ?? clients[0].id, folderId }) : newClient())}
                className="rounded-lg bg-stone-900 px-3 py-2 text-sm font-medium text-white hover:bg-stone-700"
              >
                + New page
              </button>
            )}
          </div>

          {browseOpen && <div className="mt-3 rounded-xl border border-stone-200 bg-white md:hidden">{sidebar}{adminLinks}</div>}

          {/* toolbar */}
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search pages by name, URL or client…" className={`${control} w-full min-w-[220px] max-w-sm flex-1`} />
            <select value={filter} onChange={(e) => setParams({ filter: e.target.value === "all" ? null : e.target.value })} className={control}>
              {Object.entries(FILTERS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              {showStatus && (
                <optgroup label="Status">
                  {STATUSES.map((s) => <option key={s.key} value={`status:${s.key}`}>Status: {s.label}</option>)}
                </optgroup>
              )}
            </select>
            <select
              value={dateRange}
              onChange={(e) => setParams(e.target.value === "custom" ? { date: "custom" } : { date: e.target.value === "any" ? null : e.target.value, from: null, to: null })}
              className={control}
              title="Filter by when the page was last updated"
            >
              {Object.entries(DATES).map(([k, v]) => <option key={k} value={k}>Updated: {v}</option>)}
            </select>
            {dateRange === "custom" && (
              <span className="flex items-center gap-1.5 text-sm text-stone-500">
                <input type="date" value={dateFrom} max={dateTo || undefined} onChange={(e) => setParams({ from: e.target.value || null })} className={control} aria-label="From date" />
                to
                <input type="date" value={dateTo} min={dateFrom || undefined} onChange={(e) => setParams({ to: e.target.value || null })} className={control} aria-label="To date" />
              </span>
            )}
            <select value={sort} onChange={(e) => setParams({ sort: e.target.value === "updated" ? null : e.target.value })} className={control}>
              {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>Sort: {v}</option>)}
            </select>
            <span className="ml-auto text-sm text-stone-500">{visible.length} of {pages.length} pages</span>
          </div>

          {/* list */}
          <div className="mt-4 overflow-visible rounded-xl border border-stone-200 bg-white">
            <div className={`hidden gap-4 border-b border-stone-100 px-4 py-2 text-xs font-medium uppercase tracking-wider text-stone-400 lg:grid ${showStatus ? COLS_STATUS : COLS}`}>
              <span>Page</span><span>Location</span>{showStatus && <span>Status</span>}<span>Feedback</span><span>Updated</span><span className="w-[250px]" />
            </div>
            {visible.length === 0 && (
              <p className="p-10 text-center text-sm text-stone-500">
                {pages.length === 0 ? (isAdmin ? "No pages yet. Add a client, then create a page." : "No pages have been shared with you yet.") : "No pages match this view."}
              </p>
            )}
            {visible.map((p) => {
              const client = clientById.get(p.client_id);
              const path = folderPath(p.folder_id);
              return (
                <div key={p.id} className={`grid grid-cols-1 gap-x-4 gap-y-2 border-b border-stone-100 px-4 py-3 last:border-b-0 lg:items-center ${showStatus ? COLS_STATUS : COLS}`}>
                  <div className="min-w-0">
                    <Link href={`/review${pathOf(p)}`} className="flex items-center gap-2 font-medium hover:underline">
                      {p.unread > 0 && <span className="h-2 w-2 shrink-0 rounded-full bg-blue-600" title={`${p.unread} new since you last opened it`} />}
                      <span className="truncate">{p.title}</span>
                    </Link>
                    <div className="truncate text-xs text-stone-500">{pathOf(p)} · v{p.version}{p.role && ` · ${p.role === "team" ? "you manage" : `you can ${p.role === "editor" ? "edit" : "comment"}`}`}</div>
                  </div>
                  <button onClick={() => selectScope(p.client_id, p.folder_id)} title={`${client?.name ?? ""}${path.map((f) => ` › ${f.name}`).join("")} — click to show this folder`} className="min-w-0 truncate text-left text-xs text-stone-500 hover:text-stone-900">
                    {client?.name}{path.map((f) => ` › ${f.name}`).join("")}
                  </button>
                  {showStatus && (
                    <StatusPicker
                      page={p}
                      canChange={isAdmin || (!!p.role && p.role !== "team")}
                      onChange={async (status) => {
                        const res = await setPageStatusAction(p.id, status);
                        if (res.error) flash(res.error);
                        else { flash(`Status: ${statusOf(status).label}`); router.refresh(); }
                      }}
                    />
                  )}
                  <div className="flex flex-wrap gap-1.5 text-xs">
                    {p.unread > 0 && <span className="rounded-full bg-blue-600 px-2 py-0.5 font-medium text-white">{p.unread} new</span>}
                    {p.pending > 0 && <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800">{p.pending} awaiting approval</span>}
                    {p.open_comments > 0 ? <span className="rounded-full bg-sky-100 px-2 py-0.5 font-medium text-sky-800">{p.open_comments} open comment{p.open_comments === 1 ? "" : "s"}</span>
                      : !p.pending && !p.unread && <span className="text-stone-400">—</span>}
                  </div>
                  <span className="text-xs text-stone-500">{timeAgo(p.updated_at)}</span>
                  <div className="flex items-center gap-1 whitespace-nowrap lg:w-[250px] lg:justify-end">
                    <a href={pathOf(p)} target="_blank" className="rounded-lg px-2.5 py-1.5 text-sm text-stone-600 hover:bg-stone-100">View live</a>
                    {(isAdmin || p.role === "team") && <Link href={`/dashboard/pages/${p.id}`} className="rounded-lg px-2.5 py-1.5 text-sm text-stone-600 hover:bg-stone-100">Share</Link>}
                    <Link href={`/review${pathOf(p)}`} className="rounded-lg bg-stone-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-700">Open</Link>
                    {(isAdmin || p.role === "team") && (
                      <Menu
                        id={`page:${p.id}`} open={menu === `page:${p.id}`} setMenu={setMenu}
                        items={[
                          ...(isAdmin ? [["Rename / move", () => setModal({ kind: "page", page: p, clientId: p.client_id, folderId: p.folder_id })] as [string, () => void]] : []),
                          ["Duplicate", async () => {
                            const res = await duplicatePageAction(p.id);
                            if (res.error) flash(res.error);
                            else { flash(`Duplicated as “${p.title} (copy)”`); router.refresh(); }
                          }],
                          ...(isAdmin ? [["Delete page", () => setModal({ kind: "confirm", title: `Move “${p.title}” to Trash?`, message: "The page and its link are hidden right away. You can restore it from Admin → Trash for 30 days; after that it's deleted for good.", confirm: "Move to Trash", run: () => deletePageAction(p.id) })] as [string, () => void]] : []),
                        ]}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </main>

      {modal?.kind === "folder" && (
        <FolderModal
          modal={modal} clientSlug={clientById.get(modal.clientId)?.slug ?? ""} parentPath={folderPath(modal.parentId).map((x) => x.slug)}
          onClose={() => setModal(null)}
          onSubmit={(name, slug) => run(() => (modal.folder ? renameFolderAction(modal.folder.id, name, slug) : createFolderAction(modal.clientId, modal.parentId, name, slug)), "Saved")}
        />
      )}
      {modal?.kind === "client" && (
        <ClientModal
          client={modal.client} onClose={() => setModal(null)}
          onSubmit={(name, slug) => run(() => (modal.client ? renameClientAction(modal.client.id, name, slug) : createClientAction(name, slug)), "Saved")}
        />
      )}
      {modal?.kind === "name" && <NameModal modal={modal} onClose={() => setModal(null)} onSubmit={(n) => run(() => modal.submit(n), "Saved")} />}
      {modal?.kind === "confirm" && <ConfirmModal modal={modal} onClose={() => setModal(null)} onConfirm={() => run(modal.run, "Deleted")} />}
      {modal?.kind === "page" && (
        <PageModal
          modal={modal} clients={clients} folders={folders} templates={templates} folderPath={folderPath}
          onClose={() => setModal(null)}
          onSubmit={(values) =>
            modal.page
              ? run(() => updatePageAction(modal.page!.id, values), "Page updated")
              : run(() => createPageAction(values), "Page created")
          }
        />
      )}
      {toast && <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-stone-900 px-4 py-2 text-sm text-white shadow-lg">{toast}</div>}
    </div>
  );
}

// ---- small building blocks ------------------------------------------------------------------------

/** Coloured status pill; a dropdown for people who may change it. */
function StatusPicker({ page, canChange, onChange }: { page: PageItem; canChange: boolean; onChange: (status: string) => Promise<void> }) {
  const current = page.status ?? "not_started";
  const [value, setValue] = useState(current);
  const [busy, setBusy] = useState(false);
  // Follow the server value after a refresh (another person may have changed it).
  const [seen, setSeen] = useState(current);
  if (seen !== current) { setSeen(current); setValue(current); }
  const s = statusOf(value);
  const title = page.status_change ? `Changed by ${page.status_change.by} · ${timeAgo(page.status_change.at)}` : "Status";
  if (!canChange) return <span title={title} className={`justify-self-start rounded-full px-2.5 py-1 text-xs font-medium ${s.className}`}>{s.label}</span>;
  return (
    <select
      value={value}
      disabled={busy}
      title={title}
      aria-label="Page status"
      onChange={async (e) => {
        const next = e.target.value;
        setValue(next);
        setBusy(true);
        await onChange(next);
        setBusy(false);
      }}
      className={`justify-self-start cursor-pointer rounded-full border-0 py-1 pl-2.5 text-xs font-medium outline-none ring-stone-300 focus:ring-2 disabled:opacity-60 ${s.className}`}
      style={{ paddingRight: "1.75rem", backgroundPosition: "right 0.5rem center", backgroundSize: "0.85rem" }}
    >
      {STATUSES.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
    </select>
  );
}

type MenuItems = [string, () => void][];

function Menu({ id, open, setMenu, items }: { id: string; open: boolean; setMenu: (id: string | null) => void; items: MenuItems }) {
  return (
    <div className="relative">
      <button
        onClick={(e) => { e.stopPropagation(); setMenu(open ? null : id); }}
        className="grid h-8 w-8 place-items-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-900"
        aria-label="More actions"
      >
        ⋯
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-1 w-44 overflow-hidden rounded-lg border border-stone-200 bg-white py-1 text-sm text-stone-800 shadow-lg">
          {items.map(([label, fn]) => (
            <button key={label} onClick={() => { setMenu(null); fn(); }}
              className={`block w-full px-3 py-1.5 text-left hover:bg-stone-100 ${label.startsWith("Delete") ? "text-red-600" : ""}`}>
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Row({ active, depth, icon, label, count, caret, onCaret, onClick, menuId, menuOpen, setMenu, items }: {
  active: boolean; depth: number; icon: string; label: string; count: number; caret?: string | null; onCaret?: () => void; onClick: () => void;
  menuId?: string | null; menuOpen?: boolean; setMenu?: (id: string | null) => void; items?: MenuItems;
}) {
  return (
    <div className={`group flex items-center rounded-lg ${active ? "bg-stone-900 text-white" : "hover:bg-stone-100"}`} style={{ paddingLeft: depth * 14 }}>
      <button onClick={onCaret} className={`w-5 shrink-0 text-xs ${caret ? "" : "invisible"} ${active ? "text-stone-300" : "text-stone-400"}`}>{caret ?? "▸"}</button>
      <button onClick={onClick} className="flex min-w-0 flex-1 items-center gap-2 py-1.5 pr-1 text-left">
        <span className="text-xs">{icon}</span>
        <span className="truncate">{label}</span>
        <span className={`ml-auto text-xs ${active ? "text-stone-300" : "text-stone-400"}`}>{count}</span>
      </button>
      {menuId && setMenu && items ? (
        <div className={menuOpen ? "" : "opacity-0 group-hover:opacity-100"}><Menu id={menuId} open={!!menuOpen} setMenu={setMenu} items={items} /></div>
      ) : <span className="w-2" />}
    </div>
  );
}

function ModalShell({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-black/40 p-4" onMouseDown={onClose}>
      <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl" onMouseDown={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-semibold">{title}</h2>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}

function useSubmit(fn: () => Promise<string | null>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async () => {
    setBusy(true); setError("");
    const err = await fn();
    if (err) setError(err);
    setBusy(false);
  };
  return { busy, error, submit };
}

function NameModal({ modal, onClose, onSubmit }: { modal: Extract<Modal, { kind: "name" }>; onClose: () => void; onSubmit: (name: string) => Promise<string | null> }) {
  const [name, setName] = useState(modal.initial);
  const { busy, error, submit } = useSubmit(() => onSubmit(name));
  return (
    <ModalShell title={modal.title} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-3">
        <label className="block text-sm text-stone-600">{modal.label}</label>
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} className={field} />
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg px-3 py-2 text-sm text-stone-600 hover:bg-stone-100">Cancel</button>
          <button disabled={busy || !name.trim()} className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </ModalShell>
  );
}

function ConfirmModal({ modal, onClose, onConfirm }: { modal: Extract<Modal, { kind: "confirm" }>; onClose: () => void; onConfirm: () => Promise<string | null> }) {
  const { busy, error, submit } = useSubmit(onConfirm);
  return (
    <ModalShell title={modal.title} onClose={onClose}>
      <p className="text-sm text-stone-600">{modal.message}</p>
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <button onClick={onClose} className="rounded-lg px-3 py-2 text-sm text-stone-600 hover:bg-stone-100">Cancel</button>
        <button disabled={busy} onClick={submit} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50">{busy ? "Working…" : modal.confirm}</button>
      </div>
    </ModalShell>
  );
}

function PageModal({ modal, clients, folders, templates, folderPath, onClose, onSubmit }: {
  modal: Extract<Modal, { kind: "page" }>; clients: ClientItem[]; folders: FolderItem[]; templates: TemplateItem[];
  folderPath: (id: string | null) => FolderItem[]; onClose: () => void;
  onSubmit: (v: { title: string; clientId: string; folderId: string | null; slug: string; template: string }) => Promise<string | null>;
}) {
  const editing = modal.page;
  const [clientId, setClientId] = useState(modal.clientId ?? clients[0]?.id ?? "");
  const [folderId, setFolderId] = useState<string | null>(modal.folderId);
  const [template, setTemplate] = useState(templates[0]?.slug ?? "");
  const [title, setTitle] = useState(editing?.title ?? "");
  const [slug, setSlug] = useState(editing?.slug ?? templates[0]?.pageSlug ?? "");
  const client = clients.find((c) => c.id === clientId);
  const folderOptions = folders
    .filter((f) => f.client_id === clientId)
    .map((f) => ({ id: f.id, label: folderPath(f.id).map((x) => x.name).join(" › ") }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const addressChanged = !!editing && (slugify(slug) !== editing.slug || clientId !== editing.client_id || folderId !== editing.folder_id);
  const { busy, error, submit } = useSubmit(() => onSubmit({ title: title || (templates.find((t) => t.slug === template)?.name ?? ""), clientId, folderId, slug: slugify(slug), template }));

  return (
    <ModalShell title={editing ? "Rename or move page" : "New page"} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-3 text-sm">
        {!editing && (
          <label className="block space-y-1">
            <span className="text-stone-600">Design</span>
            <select value={template} onChange={(e) => { setTemplate(e.target.value); setSlug(templates.find((t) => t.slug === e.target.value)?.pageSlug ?? e.target.value); }} className={field}>
              {templates.map((t) => <option key={t.slug} value={t.slug}>{t.name}</option>)}
            </select>
          </label>
        )}
        <label className="block space-y-1">
          <span className="text-stone-600">Page name</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={editing ? "" : "Defaults to the design's name"} className={field} />
        </label>
        <div className="grid gap-3">
          <label className="block space-y-1">
            <span className="text-stone-600">Client</span>
            <select value={clientId} onChange={(e) => { setClientId(e.target.value); setFolderId(null); }} className={field}>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-stone-600">Folder</span>
            <select value={folderId ?? ""} onChange={(e) => setFolderId(e.target.value || null)} className={field}>
              <option value="">No folder (client root)</option>
              {folderOptions.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
            </select>
          </label>
        </div>
        <label className="block space-y-1">
          <span className="text-stone-600">Page URL</span>
          <span className="flex items-center rounded-lg border border-stone-300 focus-within:border-stone-900">
            <span className="whitespace-nowrap pl-3 text-stone-400">/{[client?.slug ?? "client", ...folderPath(folderId).map((x) => x.slug)].join("/")}/</span>
            <input value={slug} onChange={(e) => setSlug(e.target.value)} onBlur={() => setSlug(slugify(slug))} required className="min-w-0 flex-1 rounded-lg px-1 py-2 outline-none" />
          </span>
          {addressChanged && (
            <span className="block text-xs text-amber-700">The address changes. The old link will keep working and redirect here.</span>
          )}
        </label>
        {error && <p className="text-red-600">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="rounded-lg px-3 py-2 text-stone-600 hover:bg-stone-100">Cancel</button>
          <button disabled={busy || !clientId} className="rounded-lg bg-stone-900 px-4 py-2 font-medium text-white disabled:opacity-50">
            {busy ? "Saving…" : editing ? "Save" : "Create page"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

function FolderModal({ modal, clientSlug, parentPath, onClose, onSubmit }: {
  modal: Extract<Modal, { kind: "folder" }>; clientSlug: string; parentPath: string[]; onClose: () => void;
  onSubmit: (name: string, slug: string) => Promise<string | null>;
}) {
  const folder = modal.folder;
  const [name, setName] = useState(folder?.name ?? "");
  const [slug, setSlug] = useState(folder?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(!!folder);
  const effective = slugTouched ? slug : slugify(name);
  const { busy, error, submit } = useSubmit(() => onSubmit(name, slugify(effective)));
  const prefix = `/${[clientSlug, ...parentPath].join("/")}/`;
  return (
    <ModalShell title={folder ? "Rename folder" : modal.parentId ? "New subfolder" : "New folder"} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-3 text-sm">
        <label className="block space-y-1">
          <span className="text-stone-600">Folder name (e.g. WordPress site, Funnel, Shopify)</span>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} className={field} />
        </label>
        <label className="block space-y-1">
          <span className="text-stone-600">URL name</span>
          <span className="flex items-center rounded-lg border border-stone-300 focus-within:border-stone-900">
            <span className="whitespace-nowrap pl-3 text-stone-400">{prefix}</span>
            <input value={effective} onChange={(e) => { setSlugTouched(true); setSlug(e.target.value); }} onBlur={() => setSlug(slugify(effective))}
              className="min-w-0 flex-1 rounded-lg px-1 py-2 outline-none" />
            <span className="pr-3 text-stone-400">/page</span>
          </span>
          {folder && slugify(effective) !== folder.slug && (
            <span className="block text-xs text-amber-700">Addresses of pages in this folder change. Old links keep working and redirect.</span>
          )}
        </label>
        {error && <p className="text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg px-3 py-2 text-stone-600 hover:bg-stone-100">Cancel</button>
          <button disabled={busy || !name.trim()} className="rounded-lg bg-stone-900 px-4 py-2 font-medium text-white disabled:opacity-50">{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </ModalShell>
  );
}

function ClientModal({ client, onClose, onSubmit }: { client: ClientItem | null; onClose: () => void; onSubmit: (name: string, slug: string) => Promise<string | null> }) {
  const [name, setName] = useState(client?.name ?? "");
  const [slug, setSlug] = useState(client?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(!!client);
  const effective = slugTouched ? slug : slugify(name);
  const { busy, error, submit } = useSubmit(() => onSubmit(name, slugify(effective)));
  return (
    <ModalShell title={client ? "Rename client" : "New client"} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-3 text-sm">
        <label className="block space-y-1">
          <span className="text-stone-600">Client name</span>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} className={field} />
        </label>
        <label className="block space-y-1">
          <span className="text-stone-600">URL name</span>
          <span className="flex items-center rounded-lg border border-stone-300 focus-within:border-stone-900">
            <span className="whitespace-nowrap pl-3 text-stone-400">lit-folio…/</span>
            <input value={effective} onChange={(e) => { setSlugTouched(true); setSlug(e.target.value); }} onBlur={() => setSlug(slugify(effective))}
              className="min-w-0 flex-1 rounded-lg px-1 py-2 outline-none" />
            <span className="pr-3 text-stone-400">/page-name</span>
          </span>
          {client && slugify(effective) !== client.slug && (
            <span className="block text-xs text-amber-700">All of this client’s page addresses change. Old links keep working and redirect.</span>
          )}
        </label>
        {error && <p className="text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg px-3 py-2 text-stone-600 hover:bg-stone-100">Cancel</button>
          <button disabled={busy || !name.trim()} className="rounded-lg bg-stone-900 px-4 py-2 font-medium text-white disabled:opacity-50">{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </ModalShell>
  );
}
