"use client";

import { useActionState } from "react";
import { inviteGroupAction, inviteMemberAction } from "./actions";

const input = "w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900";

/** Invite form for one page (`pageId`), or for a folder / whole client (`clientId` + optional `folderId`). */
export function InviteForm({ pageId, clientId, folderId }: { pageId?: string; clientId?: string; folderId?: string | null }) {
  const [state, action, pending] = useActionState(pageId ? inviteMemberAction : inviteGroupAction, undefined);
  return (
    <form action={action} className="flex flex-wrap gap-2">
      {pageId && <input type="hidden" name="pageId" value={pageId} />}
      {clientId && <input type="hidden" name="clientId" value={clientId} />}
      {folderId && <input type="hidden" name="folderId" value={folderId} />}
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

/** A submit button that asks for confirmation first (for destructive server-action forms). */
export function ConfirmButton({ message, children, className }: { message: string; children: React.ReactNode; className?: string }) {
  return (
    <button className={className} onClick={(e) => { if (!window.confirm(message)) e.preventDefault(); }}>
      {children}
    </button>
  );
}
