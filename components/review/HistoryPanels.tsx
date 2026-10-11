"use client";

import { useState } from "react";
import { applyChanges, type Content, diffContent } from "@/lib/content-model";
import { ChangeList } from "./ChangeList";
import type { Preview, Role, SubmittedDraft, VersionRow } from "./types";
import { timeAgo } from "./time";

export function HistoryPanel({
  template, versions, publishedNumber, role, preview, onPreview, onRestore,
}: {
  template: string; versions: VersionRow[]; publishedNumber: number; role: Role; preview: Preview;
  onPreview: (n: number | null) => void; onRestore: (v: VersionRow) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const selected = preview.kind === "version" ? preview.number : null;

  return (
    <div className="space-y-3">
      <p className="text-sm text-stone-500">Every publish is saved. Click a version to preview it and see what changed.</p>
      <ul className="space-y-2">
        {versions.map((v, i) => {
          const prev = versions[i + 1];
          const isSelected = selected === v.number;
          const isLive = v.number === publishedNumber;
          const entries = prev ? diffContent(prev.content, v.content) : [];
          return (
            <li key={v.id} className={`rounded-lg border bg-white text-sm ${isSelected ? "border-blue-500 ring-2 ring-blue-100" : "border-stone-200"}`}>
              <button onClick={() => onPreview(isSelected || isLive ? null : v.number)} className="block w-full p-3 text-left">
                <div className="flex items-center gap-2">
                  <span className="font-semibold">Version {v.number}</span>
                  {isLive && <span className="rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-medium text-green-800">Live</span>}
                  <span className="ml-auto text-xs text-stone-400">{timeAgo(v.created_at)}</span>
                </div>
                <p className="mt-1 text-xs text-stone-500">
                  {v.source === "import" ? "Created from the Figma build" : v.source === "restore" ? `${v.note} by ${v.published_by}` : `Edits by ${v.author_name}${v.published_by !== v.author_email ? ` · approved by ${v.published_by}` : ""}`}
                  {prev && ` · ${entries.length} change${entries.length === 1 ? "" : "s"}`}
                </p>
                {v.note && v.source === "draft" && <p className="mt-1 text-stone-700">“{v.note}”</p>}
              </button>
              {isSelected && (
                <div className="space-y-3 border-t border-stone-100 p-3">
                  <ChangeList entries={entries} template={template} lists={v.content.lists} empty="First version — nothing to compare." />
                  {role === "owner" && !isLive && (
                    <button disabled={busy} onClick={async () => { setBusy(true); try { await onRestore(v); } finally { setBusy(false); } }}
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-medium hover:bg-stone-50 disabled:opacity-50">
                      Restore this version (publishes it as version {versions[0].number + 1})
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function ApprovalsPanel({
  template, drafts, published, preview, onPreview, onDecide,
}: {
  template: string; drafts: SubmittedDraft[]; published: Content; preview: Preview;
  onPreview: (d: SubmittedDraft | null) => void; onDecide: (d: SubmittedDraft, decision: "approve" | "reject", note: string) => Promise<void>;
}) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const selectedId = preview.kind === "draft" ? preview.id : null;

  if (drafts.length === 0) return <p className="py-6 text-center text-sm text-stone-500">No changes are waiting for approval.</p>;

  return (
    <ul className="space-y-3">
      {drafts.map((d) => {
        const selected = d.id === selectedId;
        const after = applyChanges(published, d.changes);
        const entries = diffContent(published, after);
        // A field conflicts when it was published differently after this draft was started.
        const conflicts = new Set(
          entries.filter((e) => e.kind === "field" && JSON.stringify(d.base_content.fields[e.key] ?? null) !== JSON.stringify(published.fields[e.key] ?? null)).map((e) => e.key)
        );
        return (
          <li key={d.id} className={`rounded-lg border bg-white text-sm ${selected ? "border-blue-500 ring-2 ring-blue-100" : "border-stone-200"}`}>
            <button onClick={() => onPreview(selected ? null : d)} className="block w-full p-3 text-left">
              <div className="flex items-center gap-2">
                <span className="font-medium">{d.author_name}</span>
                <span className="ml-auto text-xs text-stone-400">submitted {timeAgo(d.submitted_at)}</span>
              </div>
              <p className="mt-1 text-xs text-stone-500">{entries.length} change{entries.length === 1 ? "" : "s"} · {selected ? "previewing on the left" : "click to preview"}</p>
            </button>
            {selected && (
              <div className="space-y-3 border-t border-stone-100 p-3">
                <ChangeList entries={entries} template={template} lists={after.lists} conflicts={conflicts} />
                <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="Note to the editor (optional)"
                  className="w-full rounded-lg border border-stone-300 p-2 text-sm outline-none focus:border-stone-900" />
                <div className="flex gap-2">
                  <button disabled={busy} onClick={async () => { setBusy(true); try { await onDecide(d, "approve", note); setNote(""); } finally { setBusy(false); } }}
                    className="flex-1 rounded-lg bg-green-600 px-3 py-2 font-medium text-white hover:bg-green-700 disabled:opacity-50">Approve & publish</button>
                  <button disabled={busy} onClick={async () => { setBusy(true); try { await onDecide(d, "reject", note); setNote(""); } finally { setBusy(false); } }}
                    className="flex-1 rounded-lg border border-stone-300 px-3 py-2 font-medium hover:bg-stone-50 disabled:opacity-50">Send back</button>
                </div>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
