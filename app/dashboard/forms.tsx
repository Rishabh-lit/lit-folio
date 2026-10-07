"use client";

import { useActionState } from "react";
import { inviteMemberAction } from "./actions";

const input = "w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900";

export function InviteForm({ pageId }: { pageId: string }) {
  const [state, action, pending] = useActionState(inviteMemberAction, undefined);
  return (
    <form action={action} className="flex flex-wrap gap-2">
      <input type="hidden" name="pageId" value={pageId} />
      <input name="email" type="email" required placeholder="name@company.com" className={`${input} min-w-[200px] flex-1`} />
      <select name="role" className={`${input} w-auto`} defaultValue="commenter">
        <option value="commenter">Can comment</option>
        <option value="editor">Can edit content</option>
      </select>
      <button disabled={pending} className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-700 disabled:opacity-50">
        {pending ? "Inviting…" : "Invite"}
      </button>
      {state?.error && <p className="w-full text-sm text-red-600">{state.error}</p>}
    </form>
  );
}
