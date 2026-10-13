"use client";

import { useRef, useState } from "react";
import { type ChangeEntry, type Content, keyBelongsTo, labelForKey, stripTags } from "@/lib/content-model";
import { ChangeList, assetUrl } from "./ChangeList";
import type { DraftRow, Role } from "./types";

export type ListOp = "up" | "down" | "duplicate" | "remove";
export type SaveStatus = "idle" | "saving" | "saved" | "error";

function isLive(content: Content, key: string) {
  for (const [listKey, ids] of Object.entries(content.lists)) {
    if (key.startsWith(listKey + ".")) return ids.some((id) => keyBelongsTo(key, listKey, id));
  }
  return true;
}

export function EditPanel({
  template, role, merged, draft, entries, saveStatus, focusImageKey, onUndo, onImage, onAlt, onLink, onList, onSubmit, onWithdraw, onDiscard, onPublish,
  imageSizes,
}: {
  imageSizes: Record<string, [number, number]>;
  template: string; role: Role; merged: Content; draft: DraftRow | null; entries: ChangeEntry[]; saveStatus: SaveStatus; focusImageKey: string | null;
  onUndo: (entry: ChangeEntry) => void; onImage: (key: string, file: File) => Promise<void>; onAlt: (key: string, alt: string) => void;
  onLink: (key: string, url: string) => void; onList: (op: ListOp, listKey: string, id: string) => void;
  onSubmit: () => Promise<void>; onWithdraw: () => Promise<void>; onDiscard: () => Promise<void>; onPublish: (note: string) => Promise<void>;
}) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const locked = draft?.status === "submitted";
  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } finally { setBusy(false); } };

  const fields = Object.entries(merged.fields).filter(([key]) => isLive(merged, key));
  const images = fields.filter(([, f]) => f.t === "img");
  const links = fields.filter(([, f]) => f.t === "link");
  const lists = Object.entries(merged.lists);

  return (
    <div className="space-y-6">
      {draft?.status === "rejected" && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          <b>Changes were sent back.</b> {draft.review_note ? `“${draft.review_note}”` : "No note was left."} Keep editing and submit again.
        </div>
      )}
      {locked ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <b>Waiting for approval.</b> Your changes were sent to the page owner. Editing is paused until they review it.
          <button disabled={busy} onClick={() => run(onWithdraw)} className="mt-2 block font-medium underline">Withdraw and keep editing</button>
        </div>
      ) : (
        <div className="rounded-lg bg-blue-50 p-3 text-sm text-blue-900">
          Click any <span className="rounded border border-dashed border-blue-500 px-1">outlined text</span> on the page to edit it. Images, links and
          repeating items are below. Changes save automatically as a draft and go live only after {role === "owner" ? "you publish" : "the owner approves"}.
        </div>
      )}

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-semibold">Your changes ({entries.length})</h3>
          <span className="text-xs text-stone-500">
            {saveStatus === "saving" ? "Saving…" : saveStatus === "saved" ? "Draft saved" : saveStatus === "error" ? <span className="text-red-600">Couldn&apos;t save — retrying on next edit</span> : ""}
          </span>
        </div>
        <ChangeList entries={entries} template={template} lists={merged.lists} onUndo={locked ? undefined : onUndo} empty="Nothing changed yet." />
        {entries.length > 0 && !locked && (
          <div className="mt-3 space-y-2">
            {role === "owner" ? (
              <>
                <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="What changed? (optional, shown in history)" className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900" />
                <button disabled={busy || saveStatus === "saving"} onClick={() => run(() => onPublish(note))} className="w-full rounded-lg bg-green-600 px-3 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50">
                  Publish changes
                </button>
              </>
            ) : (
              <button disabled={busy || saveStatus === "saving"} onClick={() => run(onSubmit)} className="w-full rounded-lg bg-stone-900 px-3 py-2 text-sm font-medium text-white hover:bg-stone-700 disabled:opacity-50">
                Submit for approval
              </button>
            )}
            <button disabled={busy} onClick={() => { if (confirm("Discard all your unpublished changes?")) run(onDiscard); }} className="w-full rounded-lg px-3 py-2 text-sm text-stone-500 hover:bg-stone-100">
              Discard draft
            </button>
          </div>
        )}
      </section>

      {!locked && (
        <>
          <section>
            <h3 className="mb-2 text-sm font-semibold">Images ({images.length})</h3>
            <ul className="space-y-2">
              {images.map(([key, field]) => (
                <ImageRow key={key} template={template} label={labelForKey(key, merged.lists)} src={field.v} alt={field.alt ?? ""} highlight={focusImageKey === key}
                  size={imageSizes[key] ?? imageSizes[key.replace(/\.(\d+)~[^.]+\./g, ".$1.")]}
                  onFile={(file) => onImage(key, file)} onAlt={(alt) => onAlt(key, alt)} />
              ))}
            </ul>
          </section>

          {links.length > 0 && (
            <section>
              <h3 className="mb-2 text-sm font-semibold">Links</h3>
              <ul className="space-y-2">
                {links.map(([key, field]) => (
                  <li key={key} className="rounded-lg border border-stone-200 bg-white p-2">
                    <label className="text-xs text-stone-500">{labelForKey(key, merged.lists)}</label>
                    <input defaultValue={field.v} onBlur={(e) => e.target.value !== field.v && onLink(key, e.target.value)}
                      className="mt-1 w-full rounded-md border border-stone-300 px-2 py-1 font-mono text-xs outline-none focus:border-stone-900" />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {lists.length > 0 && (
            <section>
              <h3 className="mb-1 text-sm font-semibold">Repeating items</h3>
              <p className="mb-2 text-xs text-stone-500">Add, remove or reorder cards and list items. New items copy the one you duplicate.</p>
              <div className="space-y-3">
                {lists.map(([listKey, ids]) => (
                  <div key={listKey} className="rounded-lg border border-stone-200 bg-white">
                    <div className="border-b border-stone-100 px-3 py-2 text-xs font-medium text-stone-500">{labelForKey(listKey)}</div>
                    <ul>
                      {ids.map((id, i) => (
                        <li key={id} className="flex items-center gap-1 px-3 py-1.5 text-sm">
                          <span className="min-w-0 flex-1 truncate">{itemLabel(merged, listKey, id) || `Item ${i + 1}`}</span>
                          <IconBtn title="Move up" disabled={i === 0} onClick={() => onList("up", listKey, id)}>↑</IconBtn>
                          <IconBtn title="Move down" disabled={i === ids.length - 1} onClick={() => onList("down", listKey, id)}>↓</IconBtn>
                          <IconBtn title="Duplicate" onClick={() => onList("duplicate", listKey, id)}>⧉</IconBtn>
                          <IconBtn title="Remove" disabled={ids.length === 1} onClick={() => onList("remove", listKey, id)}>✕</IconBtn>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function itemLabel(content: Content, listKey: string, id: string) {
  const key = Object.keys(content.fields).find((k) => keyBelongsTo(k, listKey, id) && content.fields[k].t === "html");
  const text = key ? stripTags(content.fields[key].v) : "";
  return text.length > 48 ? text.slice(0, 48) + "…" : text;
}

function IconBtn({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...props} className="grid h-7 w-7 place-items-center rounded-md text-stone-500 hover:bg-stone-100 hover:text-stone-900 disabled:opacity-30 disabled:hover:bg-transparent">
      {children}
    </button>
  );
}

/** "wide", "tall" or "square" for a width/height pair. */
const shapeOf = (w: number, h: number) => (w / h > 1.15 ? "wide" : h / w > 1.15 ? "tall" : "square");

/** Reads an image file's pixel size in the browser. */
function fileSize(file: File): Promise<[number, number] | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { resolve([img.naturalWidth, img.naturalHeight]); URL.revokeObjectURL(url); };
    img.onerror = () => { resolve(null); URL.revokeObjectURL(url); };
    img.src = url;
  });
}

function ImageRow({ template, label, src, alt, highlight, size, onFile, onAlt }: {
  template: string; label: string; src: string; alt: string; highlight: boolean; size?: [number, number];
  onFile: (f: File) => Promise<void>; onAlt: (alt: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [warning, setWarning] = useState("");
  return (
    <li ref={(el) => { if (highlight && el) el.scrollIntoView({ block: "nearest", behavior: "smooth" }); }}
      className={`flex gap-3 rounded-lg border bg-white p-2 ${highlight ? "border-orange-400 ring-2 ring-orange-100" : "border-stone-200"}`}>
      <img src={assetUrl(template, src)} alt="" className="h-16 w-20 shrink-0 rounded object-cover" />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="truncate text-xs text-stone-500">{label}</div>
        {size && (
          <div className="text-[11px] text-stone-400">Recommended: {size[0]} × {size[1]} px or larger ({shapeOf(size[0], size[1])})</div>
        )}
        <input defaultValue={alt} placeholder="Alt text (describes the image)" onBlur={(e) => e.target.value !== alt && onAlt(e.target.value)}
          className="w-full rounded-md border border-stone-300 px-2 py-1 text-xs outline-none focus:border-stone-900" />
        <button disabled={busy} onClick={() => input.current?.click()} className="text-xs font-medium text-blue-700 hover:underline disabled:opacity-50">
          {busy ? "Uploading…" : "Replace image"}
        </button>
        {error && <p className="text-xs text-red-600">{error}</p>}
        {warning && <p className="text-xs text-amber-700">{warning}</p>}
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" hidden
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            setBusy(true); setError(""); setWarning("");
            // Warn (don't block) when the upload is much smaller or a different shape than the design expects.
            const got = size ? await fileSize(file) : null;
            if (size && got) {
              const notes: string[] = [];
              if (got[0] < size[0] * 0.6 && got[1] < size[1] * 0.6) notes.push("smaller than recommended, so it may look blurry");
              if (shapeOf(got[0], got[1]) !== shapeOf(size[0], size[1])) notes.push(`${shapeOf(got[0], got[1])} while this spot is ${shapeOf(size[0], size[1])}, so parts will be cropped`);
              if (notes.length) setWarning(`This image is ${got[0]} × ${got[1]} px: ${notes.join("; ")}.`);
            }
            try { await onFile(file); } catch (err) { setError(err instanceof Error ? err.message : "Upload failed"); }
            setBusy(false);
          }} />
      </div>
    </li>
  );
}
