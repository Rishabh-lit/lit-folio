"use client";

import { useState } from "react";
import type { CommentRow, Role } from "./types";
import { timeAgo } from "./time";

export type Thread = { comment: CommentRow; number: number; replies: CommentRow[] };

export function CommentsPanel({
  threads, role, viewerEmail, activeId, hiddenIds, newIds = new Set(), onSelect, onReply, onResolve, onDelete, onGeneral, onStartPinning,
}: {
  threads: Thread[]; role: Role; viewerEmail: string; activeId: string | null; hiddenIds: Set<string>; newIds?: Set<string>;
  onSelect: (id: string) => void; onReply: (parentId: string, body: string) => Promise<void>;
  onResolve: (id: string, resolved: boolean) => void; onDelete: (id: string) => void;
  onGeneral: (body: string) => Promise<void>; onStartPinning: () => void;
}) {
  const [filter, setFilter] = useState<"open" | "resolved">("open");
  const [general, setGeneral] = useState("");
  const visible = threads.filter((t) => (filter === "open" ? !t.comment.resolved : t.comment.resolved));
  const openCount = threads.filter((t) => !t.comment.resolved).length;
  const newCount = threads.filter((t) => !t.comment.resolved && (newIds.has(t.comment.id) || t.replies.some((r) => newIds.has(r.id)))).length;

  return (
    <div className="space-y-4">
      <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
        <button onClick={onStartPinning} className="font-medium underline">Click anywhere on the page</button> to pin a comment to that spot.
      </div>

      <div className="flex gap-1 rounded-lg bg-stone-100 p-1 text-sm">
        {(["open", "resolved"] as const).map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={`flex-1 rounded-md px-3 py-1.5 ${filter === f ? "bg-white font-medium shadow-sm" : "text-stone-500"}`}>
            {f === "open" ? `Open (${openCount})` : `Resolved (${threads.length - openCount})`}
            {f === "open" && newCount > 0 && <span className="ml-1.5 rounded-full bg-blue-600 px-1.5 text-[11px] font-semibold text-white">{newCount} new</span>}
          </button>
        ))}
      </div>

      {visible.length === 0 && <p className="py-6 text-center text-sm text-stone-500">{filter === "open" ? "No open comments." : "Nothing resolved yet."}</p>}

      <ul className="space-y-3">
        {visible.map((t) => (
          <ThreadCard
            key={t.comment.id}
            thread={t}
            active={t.comment.id === activeId}
            hidden={hiddenIds.has(t.comment.id)}
            canResolve
            viewerEmail={viewerEmail}
            role={role}
            newIds={newIds}
            onSelect={() => onSelect(t.comment.id)}
            onReply={(body) => onReply(t.comment.id, body)}
            onResolve={() => onResolve(t.comment.id, !t.comment.resolved)}
            onDelete={onDelete}
          />
        ))}
      </ul>

      <form
        className="space-y-2 border-t border-stone-200 pt-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!general.trim()) return;
          await onGeneral(general);
          setGeneral("");
        }}
      >
        <label className="text-xs font-medium text-stone-500">General comment (not pinned)</label>
        <textarea value={general} onChange={(e) => setGeneral(e.target.value)} rows={2} placeholder="Overall feedback…" className="w-full rounded-lg border border-stone-300 p-2 text-sm outline-none focus:border-stone-900" />
        <button disabled={!general.trim()} className="rounded-lg bg-stone-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40">Post</button>
      </form>
    </div>
  );
}

function ThreadCard({
  thread, active, hidden, canResolve, viewerEmail, role, newIds, onSelect, onReply, onResolve, onDelete,
}: {
  thread: Thread; active: boolean; hidden: boolean; canResolve: boolean; viewerEmail: string; role: Role; newIds: Set<string>;
  onSelect: () => void; onReply: (body: string) => Promise<void>; onResolve: () => void; onDelete: (id: string) => void;
}) {
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const c = thread.comment;
  return (
    <li className={`rounded-lg border bg-white p-3 text-sm transition ${active ? "border-blue-500 ring-2 ring-blue-100" : newIds.has(c.id) ? "border-blue-200" : "border-stone-200"}`}>
      <div className="flex items-start gap-2">
      <button onClick={onSelect} className="block min-w-0 flex-1 text-left">
        <div className="flex items-center gap-2">
          {c.anchor ? (
            <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-semibold text-white ${c.resolved ? "bg-stone-400" : active ? "bg-blue-600" : "bg-amber-500"}`}>{thread.number}</span>
          ) : (
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-stone-200 text-xs text-stone-600">G</span>
          )}
          <span className="font-medium">{c.author_name}</span>
          <span className="text-xs text-stone-400">{timeAgo(c.created_at)}</span>
          {newIds.has(c.id) && <NewTag />}
        </div>
        {c.anchor?.quote ? (
          <p className={`mt-2 line-clamp-3 border-l-2 py-0.5 pl-2 text-xs ${c.resolved ? "border-stone-300 text-stone-500" : "border-yellow-400 bg-yellow-50 text-stone-700"}`}>
            “{c.anchor.quote.replace(/\s+/g, " ").trim()}”
          </p>
        ) : c.anchor ? (
          <p className="mt-1.5 truncate text-xs text-stone-500">On “{c.anchor.text}”</p>
        ) : null}
        {c.anchor && (c.anchor.viewport !== "desktop" || hidden) && (
          <p className="mt-1 text-[11px] text-stone-400">
            {c.anchor.viewport !== "desktop" && `Left on ${c.anchor.viewport}`}
            {hidden && `${c.anchor.viewport !== "desktop" ? " · " : ""}not visible at this screen size`}
          </p>
        )}
        <p className="mt-1.5 whitespace-pre-wrap text-stone-800">{c.body}</p>
      </button>
      {canResolve && (
        <button
          onClick={onResolve}
          title={c.resolved ? "Reopen this comment" : "Mark as done"}
          className={`flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition ${
            c.resolved ? "border-stone-300 text-stone-600 hover:bg-stone-100" : "border-green-600 text-green-700 hover:bg-green-600 hover:text-white"
          }`}
        >
          {c.resolved ? "Reopen" : "✓ Resolve"}
        </button>
      )}
      </div>

      {thread.replies.map((r) => (
        <div key={r.id} className="mt-3 border-l-2 border-stone-200 pl-3">
          <div className="flex items-center gap-2">
            <span className="font-medium">{r.author_name}</span>
            <span className="text-xs text-stone-400">{timeAgo(r.created_at)}</span>
            {newIds.has(r.id) && <NewTag />}
            {(r.author_email === viewerEmail || role === "owner") && (
              <button onClick={() => onDelete(r.id)} className="ml-auto text-xs text-stone-400 hover:text-red-600">Delete</button>
            )}
          </div>
          <p className="mt-1 whitespace-pre-wrap text-stone-800">{r.body}</p>
        </div>
      ))}

      {active && (
        <form
          className="mt-3 space-y-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!reply.trim()) return;
            setBusy(true);
            await onReply(reply);
            setReply("");
            setBusy(false);
          }}
        >
          <textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={2} placeholder="Reply…" className="w-full rounded-lg border border-stone-300 p-2 text-sm outline-none focus:border-stone-900" />
          <div className="flex items-center gap-2">
            <button disabled={busy || !reply.trim()} className="rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40">Reply</button>
            {(c.author_email === viewerEmail || role === "owner") && (
              <button type="button" onClick={() => onDelete(c.id)} className="ml-auto text-xs text-stone-400 hover:text-red-600">Delete</button>
            )}
          </div>
        </form>
      )}
    </li>
  );
}

function NewTag() {
  return (
    <span className="flex items-center gap-1 rounded-full bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-blue-700">
      <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />New
    </span>
  );
}
