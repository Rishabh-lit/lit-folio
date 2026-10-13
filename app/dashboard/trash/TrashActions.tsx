"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { deletePageForeverAction, restorePageAction } from "../actions";

export function TrashActions({ id, title }: { id: string; title: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"" | "restore" | "delete">("");
  const [error, setError] = useState("");
  const run = async (kind: "restore" | "delete") => {
    if (kind === "delete" && !window.confirm(`Delete “${title}” forever? Its content, every version, draft, comment and invitation are removed. This can’t be undone.`)) return;
    setBusy(kind); setError("");
    const res = kind === "restore" ? await restorePageAction(id) : await deletePageForeverAction(id);
    setBusy("");
    if (res.error) setError(res.error);
    else router.refresh();
  };
  return (
    <div className="flex items-center gap-2">
      {error && <span className="text-xs text-red-600">{error}</span>}
      <a href={`/dashboard/trash/${id}/preview`} target="_blank" rel="noopener" className="rounded-lg px-3 py-1.5 font-medium text-stone-600 hover:bg-stone-100">
        Preview
      </a>
      <button disabled={!!busy} onClick={() => run("restore")} className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-medium hover:bg-stone-50 disabled:opacity-50">
        {busy === "restore" ? "Restoring…" : "Restore"}
      </button>
      <button disabled={!!busy} onClick={() => run("delete")} className="rounded-lg px-3 py-1.5 text-red-600 hover:bg-red-50 disabled:opacity-50">
        {busy === "delete" ? "Deleting…" : "Delete forever"}
      </button>
    </div>
  );
}
