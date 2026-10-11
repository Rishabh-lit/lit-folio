"use client";

import { useActionState, useState } from "react";
import { addTeamMemberAction, assignTeamScopeAction, inviteGroupAction, inviteMemberAction } from "./actions";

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

export type ScopeOption = { value: string; label: string; group: "Whole client" | "Folder" | "Page" };

function ScopeSelect({ options, name = "scope" }: { options: ScopeOption[]; name?: string }) {
  return (
    <select name={name} defaultValue="" className={`${input} min-w-[220px] flex-1`}>
      <option value="" disabled>Choose a client, folder or page…</option>
      {(["Whole client", "Folder", "Page"] as const).map((group) => (
        <optgroup key={group} label={group}>
          {options.filter((o) => o.group === group).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </optgroup>
      ))}
    </select>
  );
}

/** Adds someone to the team: Admin (everything) or Team member (only what's chosen). */
export function AddTeamForm({ options }: { options: ScopeOption[] }) {
  const [state, action, pending] = useActionState(addTeamMemberAction, undefined);
  const [role, setRole] = useState("member");
  return (
    <form action={action} className="flex flex-wrap gap-2">
      <input name="email" type="email" required placeholder="teammate@company.com" className={`${input} min-w-[200px] flex-1`} />
      <select name="role" value={role} onChange={(e) => setRole(e.target.value)} className={`${input} w-auto`}>
        <option value="member">Team member</option>
        <option value="admin">Admin</option>
      </select>
      {role === "member" && <ScopeSelect options={options} />}
      <button disabled={pending} className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-700 disabled:opacity-50">
        {pending ? "Adding…" : "Add to team"}
      </button>
      <p className="w-full text-xs text-stone-500">
        {role === "admin"
          ? "Admins see every client and page and can manage everything, including the team."
          : "Team members only see what you give them. There they can comment, edit, approve and publish changes, and share with clients. Add more access after."}
      </p>
      {state?.error && <p className="w-full text-sm text-red-600">{state.error}</p>}
    </form>
  );
}

/** Gives an existing team member access to one more client, folder or page. */
export function AssignScopeForm({ email, options }: { email: string; options: ScopeOption[] }) {
  const [state, action, pending] = useActionState(assignTeamScopeAction, undefined);
  return (
    <form action={action} className="flex flex-wrap gap-2">
      <input type="hidden" name="email" value={email} />
      <ScopeSelect options={options} />
      <button disabled={pending} className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-medium hover:bg-stone-50 disabled:opacity-50">
        {pending ? "Adding…" : "Give access"}
      </button>
      {state?.error && <p className="w-full text-sm text-red-600">{state.error}</p>}
    </form>
  );
}
