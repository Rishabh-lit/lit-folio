"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { chime, onSoundState, soundBlocked } from "./chime";
import { desktopNotify, pageHidden } from "./desktop-notify";
import { timeAgo } from "@/components/review/time";

type Item = {
  id: string; pageId: string; kind: "comment" | "reply" | "submitted" | "approved" | "rejected" | "published" | "status";
  pageTitle: string; href: string; actor: string; text: string | null; at: string; unread: boolean;
};

const VERB: Record<Item["kind"], string> = {
  comment: "commented on",
  reply: "replied on",
  submitted: "sent changes for approval on",
  approved: "approved your changes on",
  rejected: "sent back your changes on",
  published: "published a new version of",
  status: "changed the status of",
};

const keyOf = (i: Item) => `${i.kind}:${i.id}`;

/** Bell in the top bar: what other people did on your pages, with unread count, plus corner pop-ups
 *  for new activity. On a review screen, pass `currentPageId`: that page shows its own pop-ups. */
export function NotificationBell({ currentPageId }: { currentPageId?: string } = {}) {
  const [items, setItems] = useState<Item[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [popups, setPopups] = useState<Item[]>([]);
  const [soundOn, setSoundOn] = useState(false);
  // Browsers block sound until the page has been clicked; show a hint while that's the case.
  const blocked = useSyncExternalStore(onSoundState, soundBlocked, () => false);
  const box = useRef<HTMLDivElement>(null);
  // Items already shown (or present at first load), so each event pops up at most once.
  const known = useRef<Set<string> | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { items: Item[]; unread: number; popups: boolean; sound: boolean };
      setItems(data.items);
      setUnread(data.unread);
      setSoundOn(data.popups && data.sound);
      if (known.current) {
        const fresh = data.items.filter((i) => i.unread && !known.current!.has(keyOf(i)) && i.pageId !== currentPageId);
        // Not looking at Lit Folio? Use the computer's own notification (with its sound) if it's turned on.
        const shownOnDesktop = pageHidden() && fresh.slice(0, 3).map((i) =>
          desktopNotify({ title: `${i.actor} ${VERB[i.kind]} ${i.pageTitle}`, body: i.text, href: i.href, tag: keyOf(i) })
        ).some(Boolean);
        if (data.popups && fresh.length) {
          setPopups((list) => [...fresh.slice(0, 3), ...list].slice(0, 3));
          if (data.sound && !shownOnDesktop) chime();
        }
      }
      known.current = new Set([...(known.current ?? []), ...data.items.map(keyOf)]);
    } catch {
      // offline or signed out: keep what we have
    }
  }, [currentPageId]);

  // Pop-ups fade out on their own after 8 seconds.
  useEffect(() => {
    if (!popups.length) return;
    const t = setTimeout(() => setPopups((list) => list.slice(0, -1)), 8000);
    return () => clearTimeout(t);
  }, [popups]);

  useEffect(() => {
    // Initial fetch + light polling; also refresh when the tab regains focus.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    // Keeps checking while the tab is in the background too (browsers slow this to about once a minute),
    // so pop-ups and the chime arrive even when you're working in another tab.
    const t = setInterval(load, 30_000);
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => { clearInterval(t); window.removeEventListener("focus", onFocus); };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  const markAll = async () => {
    setItems((list) => list.map((i) => ({ ...i, unread: false })));
    setUnread(0);
    await fetch("/api/notifications", { method: "POST" }).catch(() => {});
  };

  return (
    <div ref={box} className="relative">
      <button
        onClick={() => { setOpen((v) => !v); if (!open) load(); }}
        className="relative grid h-9 w-9 place-items-center rounded-lg text-stone-600 hover:bg-stone-100 hover:text-stone-900"
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
      >
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-5 w-5" aria-hidden>
          <path d="M5 8a5 5 0 0 1 10 0c0 3.5 1.5 5 1.5 5h-13S5 11.5 5 8Z" strokeLinejoin="round" />
          <path d="M8.3 16a1.8 1.8 0 0 0 3.4 0" strokeLinecap="round" />
        </svg>
        {soundOn && blocked && (
          <span className="absolute -bottom-0.5 -right-0.5 grid h-4 w-4 place-items-center rounded-full bg-white text-[9px] ring-1 ring-stone-200" title="A notification sound was blocked by the browser — click anywhere on the page to hear it">🔇</span>
        )}
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white ring-2 ring-white">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-40 mt-2 w-[min(380px,calc(100vw-24px))] overflow-hidden rounded-xl border border-stone-200 bg-white text-sm text-stone-800 shadow-xl">
          <div className="flex items-center justify-between border-b border-stone-100 px-4 py-3">
            <span className="font-semibold">Notifications</span>
            {unread > 0 && <button onClick={markAll} className="text-xs font-medium text-stone-500 hover:text-stone-900">Mark all as read</button>}
          </div>
          <ul className="max-h-[420px] overflow-y-auto">
            {items.length === 0 && <li className="px-4 py-10 text-center text-stone-500">Nothing new. Comments and changes from others will show up here.</li>}
            {items.map((i) => (
              <li key={`${i.kind}:${i.id}`}>
                <Link
                  href={i.href}
                  onClick={() => setOpen(false)}
                  className={`flex gap-3 border-b border-stone-100 px-4 py-3 last:border-b-0 hover:bg-stone-50 ${i.unread ? "bg-blue-50/40" : ""}`}
                >
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-stone-100 text-xs font-semibold uppercase text-stone-600">{i.actor[0]}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block leading-snug">
                      <b className="font-medium">{i.actor}</b> <span className="text-stone-500">{VERB[i.kind]}</span> <b className="font-medium">{i.pageTitle}</b>
                    </span>
                    {i.text && <span className="mt-0.5 block truncate text-stone-500">“{i.text}”</span>}
                    <span className="mt-0.5 block text-xs text-stone-400">{timeAgo(i.at)}</span>
                  </span>
                  {i.unread && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-blue-600" aria-label="Unread" />}
                </Link>
              </li>
            ))}
          </ul>
          {soundOn && blocked && (
            <p className="border-t border-stone-100 bg-amber-50 px-4 py-2 text-xs text-amber-800">🔇 Your browser blocked a notification sound. Click anywhere on the page to hear it — sound then stays on.</p>
          )}
          <Link href="/dashboard/settings" onClick={() => setOpen(false)} className="block border-t border-stone-100 px-4 py-2.5 text-center text-xs font-medium text-stone-500 hover:bg-stone-50 hover:text-stone-900">
            Notification settings
          </Link>
        </div>
      )}

      {/* Rendered into <body>: the top bar's backdrop blur would otherwise trap position:fixed inside it. */}
      {popups.length > 0 && createPortal(
        <div className="fixed bottom-5 right-5 z-[60] flex w-[min(360px,calc(100vw-40px))] flex-col gap-2">
          {popups.map((i) => (
            <div key={keyOf(i)} role="status" className="flex gap-3 rounded-xl border border-stone-200 bg-white p-3 text-sm text-stone-800 shadow-xl">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-blue-600 text-xs font-semibold uppercase text-white">{i.actor[0]}</span>
              <span className="min-w-0 flex-1">
                <span className="block leading-snug"><b className="font-medium">{i.actor}</b> <span className="text-stone-500">{VERB[i.kind]}</span> <b className="font-medium">{i.pageTitle}</b></span>
                {i.text && <span className="mt-0.5 block truncate text-stone-500">“{i.text}”</span>}
                <Link href={i.href} onClick={() => setPopups((l) => l.filter((x) => x !== i))} className="mt-1.5 inline-block text-xs font-semibold text-blue-700 hover:underline">View</Link>
              </span>
              <button onClick={() => setPopups((l) => l.filter((x) => x !== i))} className="h-6 w-6 shrink-0 rounded text-stone-400 hover:bg-stone-100 hover:text-stone-700" aria-label="Dismiss">×</button>
            </div>
          ))}
        </div>,
        document.body
      )}
    </div>
  );
}
