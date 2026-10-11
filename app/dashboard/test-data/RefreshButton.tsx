"use client";

import { useActionState } from "react";
import { refreshTestDataAction } from "./actions";

export function RefreshButton() {
  const [state, action, pending] = useActionState(refreshTestDataAction, {});
  return (
    <form
      action={action}
      onSubmit={(e) => { if (!window.confirm("Replace ALL data on the review site with a copy of live? Anything you tested here will be lost. Live is not changed.")) e.preventDefault(); }}
      className="flex flex-wrap items-center gap-3"
    >
      <button disabled={pending} className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-700 disabled:opacity-50">
        {pending ? "Copying live data…" : "Refresh test data from live"}
      </button>
      {state.done && !pending && <span className="text-sm text-green-700">{state.done}</span>}
      {state.error && !pending && <span className="text-sm text-red-600">{state.error}</span>}
    </form>
  );
}
