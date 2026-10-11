"use client";

import { useActionState } from "react";
import type { Change } from "@/lib/test-data-diff";
import { refreshTestDataAction, type RefreshResult } from "./actions";

const TAG: Record<Change["kind"], { label: string; className: string }> = {
  added: { label: "Added", className: "bg-green-50 text-green-700" },
  removed: { label: "Removed", className: "bg-red-50 text-red-700" },
  changed: { label: "Changed", className: "bg-amber-50 text-amber-800" },
};

export function RefreshButton() {
  const [state, action, pending] = useActionState<RefreshResult>(refreshTestDataAction, {});
  const total = state.changes?.reduce((n, s) => n + s.changes.length + s.more, 0) ?? 0;
  const count = (kind: Change["kind"]) => state.changes?.reduce((n, s) => n + s.changes.filter((c) => c.kind === kind).length, 0) ?? 0;

  return (
    <div className="space-y-4">
      <form
        action={action}
        onSubmit={(e) => { if (!window.confirm("Replace ALL data on the review site with a copy of live? Anything you tested here will be lost. Live is not changed.")) e.preventDefault(); }}
        className="flex flex-wrap items-center gap-3"
      >
        <button disabled={pending} className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-700 disabled:opacity-50">
          {pending ? "Copying live data…" : "Refresh test data from live"}
        </button>
        {state.error && !pending && <span className="text-sm text-red-600">{state.error}</span>}
      </form>

      {state.done && !pending && (
        <div className="overflow-hidden rounded-xl border border-stone-200">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-stone-100 bg-stone-50 px-4 py-3">
            <span className="font-medium text-green-700">✓ Refreshed</span>
            <span className="text-stone-500">{state.done}</span>
          </div>
          {total === 0 ? (
            <p className="px-4 py-6 text-center text-stone-500">Nothing changed — the review site already matched live.</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2 px-4 pt-3 text-xs">
                <span className="font-medium text-stone-700">{total} change{total === 1 ? "" : "s"}:</span>
                {(["added", "removed", "changed"] as const).map((k) => count(k) > 0 && (
                  <span key={k} className={`rounded-full px-2 py-0.5 font-medium ${TAG[k].className}`}>{count(k)} {TAG[k].label.toLowerCase()}</span>
                ))}
              </div>
              <div className="max-h-[60vh] space-y-4 overflow-y-auto px-4 py-3">
                {state.changes!.map((s) => (
                  <section key={s.title}>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-400">{s.title}</h3>
                    <ul className="mt-1 divide-y divide-stone-100">
                      {s.changes.map((c, i) => (
                        <li key={i} className="flex items-start gap-3 py-1.5">
                          <span className={`mt-0.5 w-[70px] shrink-0 rounded px-1.5 py-0.5 text-center text-[11px] font-semibold ${TAG[c.kind].className}`}>{TAG[c.kind].label}</span>
                          <span className="min-w-0 break-words text-stone-700">{c.text}</span>
                        </li>
                      ))}
                      {s.more > 0 && <li className="py-1.5 text-xs text-stone-500">…and {s.more} more</li>}
                    </ul>
                  </section>
                ))}
              </div>
              <p className="border-t border-stone-100 px-4 py-2 text-xs text-stone-500">
                <b>Added</b> = came from live · <b>Removed</b> = existed only on the review site · <b>Changed</b> = updated to match live
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
