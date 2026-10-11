"use client";

import { useEffect, useState } from "react";
import { desktopNotify, desktopState, disableDesktop, enableDesktop, type DesktopState } from "@/components/desktop-notify";

/** Turn the computer's own notifications on/off for this browser. */
export function DesktopSettings() {
  const [state, setState] = useState<DesktopState | null>(null);
  const [testResult, setTestResult] = useState<"" | "sending" | "shown" | "silent" | "failed">("");
  // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only value, read after mount
  useEffect(() => setState(desktopState()), []);

  // A new tag each time, so repeated tests pop up again instead of silently replacing the last one.
  const test = () => {
    const n = desktopNotify({ title: "Lit Folio test notification", body: "This is how new comments and changes will appear.", href: "/dashboard", tag: `lf-test-${Date.now()}` });
    if (!n) return setTestResult("failed");
    setTestResult("sending");
    const timer = setTimeout(() => setTestResult("silent"), 3000);
    n.onshow = () => { clearTimeout(timer); setTestResult("shown"); };
    n.onerror = () => { clearTimeout(timer); setTestResult("failed"); };
  };

  return (
    <section className="rounded-xl border border-stone-200 bg-white p-5 text-sm">
      <h2 className="font-medium">Desktop notifications</h2>
      <p className="mt-1 text-stone-500">
        Your computer’s own pop-up, with its notification sound, when something new happens while Lit Folio is open in another tab or a
        minimised window — even if you haven’t clicked the page. Set per browser.
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        {state === null && <span className="text-stone-400">Checking…</span>}
        {state === "unsupported" && <span className="text-stone-500">This browser doesn’t support desktop notifications.</span>}
        {state === "off" && (
          <button onClick={async () => setState(await enableDesktop())} className="rounded-lg bg-stone-900 px-4 py-2 font-medium text-white hover:bg-stone-700">
            Turn on desktop notifications
          </button>
        )}
        {state === "on" && (
          <>
            <span className="rounded-full bg-green-50 px-2.5 py-1 text-xs font-medium text-green-700">On in this browser</span>
            <button onClick={test} className="rounded-lg border border-stone-300 px-3 py-1.5 font-medium hover:bg-stone-50">Send test notification</button>
            {testResult === "sending" && <span className="text-stone-500">Sending…</span>}
            <button onClick={() => { disableDesktop(); setState(desktopState()); }} className="text-stone-500 underline hover:text-stone-900">Turn off</button>
          </>
        )}
        {state === "blocked" && (
          <span className="text-amber-800">
            Blocked in this browser. To allow: click the icon left of the address bar → <b>Notifications → Allow</b>, then reload this page.
          </span>
        )}
      </div>

      {state === "on" && testResult === "shown" && (
        <p className="mt-3 rounded-lg bg-green-50 p-3 text-xs text-green-800">
          ✓ Your browser handed the notification to your computer. If you didn’t see or hear it, your computer is hiding it — follow the steps below.
        </p>
      )}
      {state === "on" && (testResult === "silent" || testResult === "failed") && (
        <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
          The browser couldn’t show the notification. Check the steps below, then reload this page and try again.
        </p>
      )}
      {state === "on" && (
        <p className="mt-3 text-xs text-stone-500">
          No pop-up or sound? On a Mac, open <b>System Settings → Notifications</b>, click <b>your browser</b> (Microsoft Edge and Chrome can be
          listed twice — set <b>both</b>): turn on <b>Allow notifications</b>, choose <b>Banners</b> or <b>Alerts</b> (not None), and turn on
          <b> Play sound for notifications</b>. Focus / Do Not Disturb also hides them. The Lit Folio tab must stay open (it can be in the background).
        </p>
      )}
    </section>
  );
}
