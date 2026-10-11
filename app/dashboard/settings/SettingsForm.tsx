"use client";

import { useActionState } from "react";
import type { NotificationPrefs } from "@/lib/activity";
import { chime } from "@/components/chime";
import { saveNotificationSettings, sendTestEmail } from "./actions";

const EMAIL_OPTIONS: { value: NotificationPrefs["emailMode"]; label: string; hint: string }[] = [
  { value: "instant", label: "Instantly", hint: "An email for each new comment, reply, approval request or approval." },
  { value: "daily", label: "Daily summary", hint: "One email a day around 9 AM India time listing everything new." },
  { value: "off", label: "Off", hint: "No emails. You'll still see the bell and dots in Lit Folio." },
];

export function SettingsForm({ prefs }: { prefs: NotificationPrefs }) {
  const [state, action, pending] = useActionState(saveNotificationSettings, undefined);
  return (
    <form action={action} className="space-y-6">
      <section className="rounded-xl border border-stone-200 bg-white p-5">
        <h2 className="font-medium">Pop-up alerts</h2>
        <label className="mt-3 flex cursor-pointer items-start gap-3 text-sm">
          <input type="checkbox" name="popups" defaultChecked={prefs.popups} className="mt-0.5 h-4 w-4 accent-stone-900" />
          <span>
            Show a small message in the corner when someone comments or sends changes while I’m using Lit Folio
            <span className="block text-stone-500">The bell and blue dots always work, even with this off.</span>
          </span>
        </label>
        <label className="mt-3 flex cursor-pointer items-start gap-3 text-sm">
          <input type="checkbox" name="sound" defaultChecked={prefs.sound} className="mt-0.5 h-4 w-4 accent-stone-900" />
          <span>
            Play a sound with pop-ups
            <span className="block text-stone-500">A soft chime. Your browser plays it only after you’ve clicked somewhere on the page.</span>
          </span>
        </label>
        <button type="button" onClick={() => chime()} className="ml-7 mt-2 rounded-md border border-stone-300 px-2.5 py-1 text-xs font-medium text-stone-600 hover:bg-stone-50">
          ▶ Play sample
        </button>
      </section>

      <section className="rounded-xl border border-stone-200 bg-white p-5">
        <h2 className="font-medium">Email notifications</h2>
        <div className="mt-3 space-y-2">
          {EMAIL_OPTIONS.map((o) => (
            <label key={o.value} className="flex cursor-pointer items-start gap-3 rounded-lg border border-stone-200 p-3 text-sm has-[:checked]:border-stone-900">
              <input type="radio" name="emailMode" value={o.value} defaultChecked={prefs.emailMode === o.value} className="mt-0.5 h-4 w-4 accent-stone-900" />
              <span>
                <span className="font-medium">{o.label}</span>
                <span className="block text-stone-500">{o.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </section>

      <div className="flex items-center gap-3">
        <button disabled={pending} className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-700 disabled:opacity-50">
          {pending ? "Saving…" : "Save settings"}
        </button>
        {state?.saved && !pending && <span className="text-sm text-green-700">Saved</span>}
        {state?.error && <span className="text-sm text-red-600">{state.error}</span>}
      </div>
    </form>
  );
}

/** "Send me a test email" — checks that email delivery works for this account. */
export function TestEmailButton({ email }: { email: string }) {
  const [state, action, pending] = useActionState(sendTestEmail, undefined);
  return (
    <form action={action} className="rounded-xl border border-stone-200 bg-white p-5 text-sm">
      <h2 className="font-medium">Test</h2>
      <p className="mt-1 text-stone-500">Send a sample notification to <b>{email}</b>.</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button disabled={pending} className="rounded-lg border border-stone-300 bg-white px-4 py-2 font-medium hover:bg-stone-50 disabled:opacity-50">
          {pending ? "Sending…" : "Send me a test email"}
        </button>
        {state?.sent && !pending && <span className="text-green-700">Sent — check your inbox (and spam).</span>}
        {state?.error && !pending && <span className="text-red-600">{state.error}</span>}
      </div>
    </form>
  );
}
