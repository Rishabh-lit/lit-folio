"use client";

import { diffWords } from "diff";
import { type ChangeEntry, type Content, labelForKey, stripTags } from "@/lib/content-model";

export function assetUrl(template: string, src: string) {
  return /^(https?:|\/|data:)/.test(src) ? src : `/t/${template}/${src}`;
}

export function ChangeList({
  entries, template, lists, conflicts, onUndo, empty = "No changes.",
}: {
  entries: ChangeEntry[]; template: string; lists: Content["lists"]; conflicts?: Set<string>;
  onUndo?: (entry: ChangeEntry) => void; empty?: string;
}) {
  if (entries.length === 0) return <p className="text-sm text-stone-500">{empty}</p>;
  return (
    <ul className="space-y-3">
      {entries.map((entry) => (
        <li key={entry.kind + entry.key} className="rounded-lg border border-stone-200 bg-white p-3 text-sm">
          <div className="mb-2 flex items-start justify-between gap-2">
            <span className="text-xs font-medium text-stone-500">{labelForKey(entry.key, lists)}</span>
            <span className="flex shrink-0 items-center gap-2">
              {conflicts?.has(entry.key) && (
                <span title="Someone published a different change to this since the draft was started. Approving will overwrite it." className="rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-medium text-red-700">
                  Changed since
                </span>
              )}
              {onUndo && <button onClick={() => onUndo(entry)} className="text-xs text-stone-500 underline hover:text-stone-900">Undo</button>}
            </span>
          </div>
          <EntryBody entry={entry} template={template} />
        </li>
      ))}
    </ul>
  );
}

function EntryBody({ entry, template }: { entry: ChangeEntry; template: string }) {
  if (entry.kind === "list") {
    const added = entry.after.filter((id) => !entry.before.includes(id)).length;
    const removed = entry.before.filter((id) => !entry.after.includes(id)).length;
    const parts = [added && `${added} added`, removed && `${removed} removed`].filter(Boolean);
    return <p className="text-stone-700">{parts.length ? `Items ${parts.join(", ")}` : "Items reordered"} · now {entry.after.length} item{entry.after.length === 1 ? "" : "s"}</p>;
  }
  if (entry.type === "img") {
    return (
      <div className="flex items-center gap-2">
        {entry.before && <img src={assetUrl(template, entry.before.v)} alt="" className="h-14 w-20 rounded border border-stone-200 object-cover opacity-60" />}
        <span className="text-stone-400">→</span>
        <img src={assetUrl(template, entry.after!.v)} alt="" className="h-14 w-20 rounded border border-stone-200 object-cover" />
        {entry.before?.alt !== entry.after?.alt && <span className="text-xs text-stone-500">Alt: “{entry.after?.alt}”</span>}
      </div>
    );
  }
  if (entry.type === "link") {
    return (
      <p className="break-all font-mono text-xs">
        <span className="text-red-700 line-through">{entry.before?.v}</span> <span className="text-stone-400">→</span>{" "}
        <span className="text-green-700">{entry.after?.v}</span>
      </p>
    );
  }
  const before = stripTags(entry.before?.v ?? "");
  const after = stripTags(entry.after?.v ?? "");
  if (before === after) return <p className="text-stone-500 italic">Formatting changed</p>;
  return (
    <p className="whitespace-pre-wrap leading-relaxed text-stone-800">
      {diffWords(before, after).map((part, i) =>
        part.added ? <ins key={i} className="rounded bg-green-100 text-green-800 no-underline">{part.value}</ins>
        : part.removed ? <del key={i} className="rounded bg-red-100 text-red-700">{part.value}</del>
        : <span key={i}>{part.value}</span>
      )}
    </p>
  );
}
