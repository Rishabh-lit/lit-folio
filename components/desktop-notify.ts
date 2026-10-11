"use client";

/** Desktop (system) notifications: the computer's own pop-up with its notification sound, shown while
 *  Lit Folio is open in a background tab or a minimised window. Needs the browser's permission once;
 *  the on/off choice is remembered per browser. */
const KEY = "lf-desktop-notifications";

export type DesktopState = "unsupported" | "blocked" | "off" | "on";

function stored() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function store(value: "on" | "off") {
  try {
    localStorage.setItem(KEY, value);
  } catch {
    // private mode: permission alone decides
  }
}

export function desktopState(): DesktopState {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  if (Notification.permission !== "granted") return "off";
  return stored() === "off" ? "off" : "on";
}

/** Asks the browser for permission (must be called from a click). */
export async function enableDesktop(): Promise<DesktopState> {
  if (!("Notification" in window)) return "unsupported";
  const permission = await Notification.requestPermission();
  if (permission === "granted") store("on");
  return desktopState();
}

export function disableDesktop() {
  store("off");
}

/** Shows a desktop notification if they're on. Returns the notification (or null when off/failed). */
export function desktopNotify({ title, body, href, tag }: { title: string; body?: string | null; href: string; tag: string }) {
  if (desktopState() !== "on") return null;
  try {
    const n = new Notification(title, { body: body ? `“${body}”` : undefined, tag, icon: "/favicon.ico" });
    n.onclick = () => {
      window.focus();
      window.location.href = href;
      n.close();
    };
    return n;
  } catch {
    return null;
  }
}

/** True when the person isn't looking at this tab (another tab, another app, or minimised). */
export const pageHidden = () => typeof document !== "undefined" && document.visibilityState !== "visible";
