"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";
import type { Change, Section } from "@/lib/test-data-diff";
import { refreshTestDataAction, type RefreshResult } from "./actions";

const TAG: Record<Change["kind"], { label: string; className: string }> = {
  added: { label: "Added", className: "bg-green-50 text-green-700" },
  removed: { label: "Removed", className: "bg-red-50 text-red-700" },
  changed: { label: "Changed", className: "bg-amber-50 text-amber-800" },
};

const totalOf = (sections: Section[]) => sections.reduce((n, s) => n + s.changes.length + s.more, 0);

/** Shows what's different between live and the review site, and applies it on click. */
export function RefreshPanel({ preview, error }: { preview: Section[] | null; error?: string }) {
  const router = useRouter();
  const [state, action, pending] = useActionState<RefreshResult>(refreshTestDataAction, {});
  // After applying, re-check so the "waiting" list reflects the new state.
  useEffect(() => { if (state.done) router.refresh(); }, [state.done, router]);

  const waiting = preview ?? [];
  const total = totalOf(waiting);

  if (state.done && !pending) {
    return (
      <div className="space-y-3">
        <ChangeList
          title="✓ Applied to the review site"
          subtitle={state.done}
          tone="done"
          sections={state.changes ?? []}
          empty="Nothing changed — the review site already matched live."
        />
        <button onClick={() => router.refresh()} className="text-sm font-medium text-stone-600 underline hover:text-stone-900">Check again</button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error ? (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">Couldn’t compare with live: {error}</p>
      ) : (
        <ChangeList
          title={total ? "Waiting from live" : "Up to date"}
          subtitle={total ? "These changes will be applied to the review site when you click the button." : "The review site already matches live."}
          tone="preview"
          sections={waiting}
          empty="Nothing to bring over right now."
        />
      )}
      <form
        action={action}
        onSubmit={(e) => { if (!window.confirm(`Apply ${total} change${total === 1 ? "" : "s"} from live to the review site? Anything tried only on the review site will be replaced. Live is not changed.`)) e.preventDefault(); }}
        className="flex flex-wrap items-center gap-3"
      >
        <button disabled={pending || (!error && total === 0)} className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-700 disabled:opacity-40">
          {pending ? "Applying…" : total ? `Apply ${total} change${total === 1 ? "" : "s"} to review site` : "Nothing to apply"}
        </button>
        <button type="button" onClick={() => router.refresh()} className="text-sm font-medium text-stone-600 underline hover:text-stone-900">Check again</button>
        {state.error && !pending && <span className="text-sm text-red-600">{state.error}</span>}
      </form>
    </div>
  );
}

function ChangeList({ title, subtitle, sections, empty, tone }: { title: string; subtitle: string; sections: Section[]; empty: string; tone: "preview" | "done" }) {
  const total = totalOf(sections);
  const count = (kind: Change["kind"]) => sections.reduce((n, s) => n + s.changes.filter((c) => c.kind === kind).length, 0);
  return (
    <div className="overflow-hidden rounded-xl border border-stone-200">
      <div className="border-b border-stone-100 bg-stone-50 px-4 py-3">
        <div className={`font-medium ${tone === "done" ? "text-green-700" : "text-stone-800"}`}>{title}</div>
        <div className="text-stone-500">{subtitle}</div>
      </div>
      {total === 0 ? (
        <p className="px-4 py-5 text-center text-stone-500">{empty}</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2 px-4 pt-3 text-xs">
            <span className="font-medium text-stone-700">{total} change{total === 1 ? "" : "s"}:</span>
            {(["added", "removed", "changed"] as const).map((k) => count(k) > 0 && (
              <span key={k} className={`rounded-full px-2 py-0.5 font-medium ${TAG[k].className}`}>{count(k)} {TAG[k].label.toLowerCase()}</span>
            ))}
          </div>
          <div className="max-h-[55vh] space-y-4 overflow-y-auto px-4 py-3">
            {sections.map((s) => (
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
            <b>Added</b> = {tone === "done" ? "came" : "comes"} from live · <b>Removed</b> = only on the review site · <b>Changed</b> = updated to match live
          </p>
        </>
      )}
    </div>
  );
}
