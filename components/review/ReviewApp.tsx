"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { UserButton } from "@clerk/nextjs";
import { NotificationBell } from "@/components/NotificationBell";
import { chime } from "@/components/chime";
import { desktopNotify, pageHidden } from "@/components/desktop-notify";
import {
  applyChanges, type ChangeEntry, type Changes, diffContent, duplicateListItem, emptyContent, moveListItem, removeListItem,
} from "@/lib/content-model";
import { anchorFor, anchorForSelection, anchorPoint, drawDraftPin, drawHighlights, drawPins, ensureStyles } from "./frame";
import { CommentsPanel, type Thread } from "./CommentsPanel";
import { EditPanel, type ListOp, type SaveStatus } from "./EditPanel";
import { ApprovalsPanel, HistoryPanel } from "./HistoryPanels";
import { type Anchor, type Mode, type Preview, type ReviewState, VIEWPORTS, type Viewport } from "./types";

type Tab = "comments" | "edit" | "approvals" | "history";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- API responses are loosely typed JSON
async function api<T = any>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: init?.json !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data;
}

export function ReviewApp({ pageId, path, template, lastSeen = null }: { pageId: string; path: string; template: string; lastSeen?: string | null }) {
  const [state, setState] = useState<ReviewState | null>(null);
  const [loadError, setLoadError] = useState("");
  const [mode, setMode] = useState<Mode>("comment");
  const [tab, setTab] = useState<Tab>("comments");
  const [viewport, setViewport] = useState<Viewport>("desktop");
  const [preview, setPreview] = useState<Preview>({ kind: "live" });
  const [frameKey, setFrameKey] = useState(0);
  const [docTick, setDocTick] = useState(0);
  const [changes, setChanges] = useState<Changes>(emptyContent());
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(new Set());
  const [composer, setComposer] = useState<{ anchor: Anchor; left: number; top: number } | null>(null);
  const [focusImageKey, setFocusImageKey] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  // Corner pop-ups for comments other people add while this page is open.
  const [alerts, setAlerts] = useState<{ id: string; threadId: string; author: string; body: string; reply: boolean }[]>([]);
  const knownComments = useRef<Set<string> | null>(null);

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const frameBoxRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const scaleRef = useRef(1);
  const changesRef = useRef(changes);
  const draftIdRef = useRef<string | null | undefined>(undefined);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollRef = useRef(0);

  // ---- data ----------------------------------------------------------------
  const load = useCallback(async () => {
    try {
      const data = await api<ReviewState>(`/api/pages/${pageId}/state`);
      setState(data);
      if (knownComments.current) {
        const fresh = data.comments.filter((c) => !knownComments.current!.has(c.id) && c.author_email !== data.viewer.email);
        if (fresh.length) {
          // Not looking at this tab? Use the computer's own notification (with its sound) if it's turned on.
          const shownOnDesktop = pageHidden() && fresh.slice(-3).map((c) =>
            desktopNotify({ title: `${c.author_name} ${c.parent_id ? "replied" : "commented"} on ${data.page.title}`, body: c.body, href: window.location.href, tag: `comment:${c.id}` })
          ).some(Boolean);
          if (data.viewer.popups !== false) {
            setAlerts((list) => [
              ...fresh.slice(-3).reverse().map((c) => ({ id: c.id, threadId: c.parent_id ?? c.id, author: c.author_name, body: c.body, reply: !!c.parent_id })),
              ...list,
            ].slice(0, 3));
            if (data.viewer.sound !== false && !shownOnDesktop) chime();
          }
        }
      }
      knownComments.current = new Set(data.comments.map((c) => c.id));
      const draftId = data.myDraft?.id ?? null;
      if (draftId !== draftIdRef.current) {
        draftIdRef.current = draftId;
        const initial = data.myDraft?.changes ?? emptyContent();
        changesRef.current = initial;
        setChanges(initial);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load this page");
    }
  }, [pageId]);

  // Pop-ups fade out after 10 seconds, oldest first.
  useEffect(() => {
    if (!alerts.length) return;
    const t = setTimeout(() => setAlerts((list) => list.slice(0, -1)), 10_000);
    return () => clearTimeout(t);
  }, [alerts]);

  useEffect(() => {
    // Initial fetch + light polling so comments and approvals from others show up.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    // In the background, check every minute instead of every 20 s.
    let tick = 0;
    const t = setInterval(() => (document.visibilityState === "visible" || ++tick % 3 === 0) && load(), 20000);
    return () => clearInterval(t);
  }, [load]);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3500);
  };

  const role = state?.role ?? "commenter";
  const canEdit = role === "owner" || role === "editor";
  const locked = state?.myDraft?.status === "submitted";
  const published = state?.published.content ?? emptyContent();
  const merged = useMemo(() => applyChanges(published, changes), [published, changes]);
  const myEntries = useMemo(() => diffContent(published, merged), [published, merged]);

  // ---- saving ----------------------------------------------------------------
  const saveNow = useCallback(async (next: Changes) => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    setSaveStatus("saving");
    try {
      const { draft } = await api(`/api/pages/${pageId}/draft`, { method: "PUT", json: { changes: next } });
      draftIdRef.current = draft.id;
      setState((s) => (s ? { ...s, myDraft: draft } : s));
      setSaveStatus("saved");
    } catch (err) {
      setSaveStatus("error");
      flash(err instanceof Error ? err.message : "Couldn't save");
    }
  }, [pageId]);

  const scheduleSave = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    setSaveStatus("saving");
    saveTimer.current = setTimeout(() => saveNow(changesRef.current), 700);
  }, [saveNow]);

  const updateChanges = (next: Changes) => {
    changesRef.current = next;
    setChanges(next);
  };

  const reloadFrame = () => setFrameKey((k) => k + 1);

  // ---- iframe ------------------------------------------------------------------
  const effective: Preview = mode === "edit" ? { kind: "mine" } : preview;
  const frameSrc = !state
    ? null
    : effective.kind === "mine" ? `${path}?draft=mine&r=${frameKey}`
    : effective.kind === "draft" ? `${path}?draft=${effective.id}&r=${frameKey}`
    : effective.kind === "version" ? `${path}?version=${effective.number}&r=${frameKey}`
    : `${path}?version=${state.published.number}&r=${frameKey}`;

  const getDoc = () => {
    try {
      return iframeRef.current?.contentDocument ?? null;
    } catch {
      return null;
    }
  };

  const onFrameLoad = () => {
    const doc = getDoc();
    if (!doc) return;
    ensureStyles(doc);
    const win = doc.defaultView!;
    win.scrollTo(0, scrollRef.current);
    win.addEventListener("scroll", () => { scrollRef.current = win.scrollY; }, { passive: true });
    win.addEventListener("resize", () => setDocTick((t) => t + 1));
    win.addEventListener("load", () => setDocTick((t) => t + 1));
    setDocTick((t) => t + 1);
  };

  const textEdit = useCallback((key: string, html: string) => {
    const doc = getDoc();
    const base = published.fields[key]?.v ?? "";
    let normalizedBase = base;
    if (doc) {
      const probe = doc.createElement("div");
      probe.innerHTML = base;
      normalizedBase = probe.innerHTML;
    }
    const fields = { ...changesRef.current.fields };
    if (html === normalizedBase) delete fields[key];
    else fields[key] = { t: "html", v: html };
    updateChanges({ ...changesRef.current, fields });
    scheduleSave();
  }, [published, scheduleSave]);

  // Wire up edit / comment behaviour inside the page.
  useEffect(() => {
    const doc = getDoc();
    if (!doc?.body) return;
    ensureStyles(doc);
    doc.documentElement.dataset.psMode = mode;
    const ac = new AbortController();
    const opts = { signal: ac.signal, capture: true };
    let hovered: Element | null = null;
    const editable = mode === "edit" && !locked && effective.kind === "mine";

    if (editable) {
      doc.querySelectorAll("[data-edit]").forEach((el) => {
        el.setAttribute("contenteditable", "true");
        el.setAttribute("spellcheck", "true");
      });
      doc.addEventListener("input", (e) => {
        const el = (e.target as Element).closest?.("[data-edit]");
        if (el) textEdit(el.getAttribute("data-edit")!, el.innerHTML);
      }, opts);
      doc.addEventListener("keydown", (e) => {
        const el = (e.target as Element).closest?.("[data-edit]");
        if (!el || e.key !== "Enter") return;
        if (!el.querySelector("p")) {
          e.preventDefault();
          doc.execCommand("insertLineBreak");
        }
      }, opts);
      doc.addEventListener("paste", (e) => {
        if (!(e.target as Element).closest?.("[data-edit]")) return;
        e.preventDefault();
        doc.execCommand("insertText", false, e.clipboardData?.getData("text/plain") ?? "");
      }, opts);
      doc.addEventListener("click", (e) => {
        const target = e.target as Element;
        if (target.closest("a")) e.preventDefault();
        const img = target.closest("img[data-edit-img]");
        if (img && !target.closest("[data-edit]")) {
          setFocusImageKey(img.getAttribute("data-edit-img"));
          setTab("edit");
        }
      }, opts);
    }

    if (mode === "comment") {
      const clearHover = () => {
        hovered?.classList.remove("ps-hover");
        hovered = null;
      };
      doc.addEventListener("mouseover", (e) => {
        const target = e.target as Element;
        if (target.closest(".ps-pin")) return;
        clearHover();
        if (target === doc.body || target === doc.documentElement) return;
        // Don't outline big layout wrappers (whole sections/containers) — only real content.
        const r = target.getBoundingClientRect();
        const win = doc.defaultView!;
        if (r.width * r.height > win.innerWidth * win.innerHeight * 0.35) return;
        hovered = target;
        hovered.classList.add("ps-hover");
      }, opts);
      // Mouse left the page entirely.
      doc.addEventListener("mouseout", (e) => { if (!e.relatedTarget) clearHover(); }, opts);

      // Opens the comment box next to a point given in iframe coordinates.
      const openComposer = (anchor: Anchor, x: number, y: number) => {
        clearHover();
        // Our own highlight shows the selected words; drop the browser's (grey once focus moves) selection.
        doc.getSelection()?.removeAllRanges();
        // The iframe is CSS-scaled, so its internal coordinates are multiplied by the scale on screen.
        const frameRect = iframeRef.current!.getBoundingClientRect();
        const stageRect = stageRef.current!.getBoundingClientRect();
        const scale = scaleRef.current;
        const left = frameRect.left - stageRect.left + x * scale + 12;
        const top = frameRect.top - stageRect.top + y * scale + 12;
        setComposer({
          anchor,
          left: Math.max(8, Math.min(left, stageRect.width - 300)),
          top: Math.max(8, Math.min(top, stageRect.height - 190)),
        });
      };
      // Selecting text comments on exactly those words. mouseup fires before click, so flag it.
      let selectionHandled = false;
      doc.addEventListener("mouseup", (e) => {
        selectionHandled = false;
        if ((e.target as Element).closest?.(".ps-pin")) return;
        const sel = doc.getSelection();
        if (!sel || sel.isCollapsed || !sel.rangeCount) return;
        const range = sel.getRangeAt(0);
        const anchor = anchorForSelection(range, viewport);
        if (!anchor) return;
        const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0);
        const last = rects[rects.length - 1] ?? range.getBoundingClientRect();
        selectionHandled = true;
        openComposer(anchor, last.right, last.bottom);
      }, opts);
      doc.addEventListener("click", (e) => {
        const target = e.target as Element;
        if (target.closest(".ps-pin")) return;
        e.preventDefault();
        e.stopPropagation();
        if (selectionHandled) {
          selectionHandled = false;
          return;
        }
        openComposer(anchorFor(target, e.clientX, e.clientY, viewport), e.clientX, e.clientY);
      }, opts);
    }

    return () => {
      ac.abort();
      hovered?.classList.remove("ps-hover");
      doc.querySelectorAll("[contenteditable]").forEach((el) => el.removeAttribute("contenteditable"));
    };
  }, [docTick, mode, locked, effective.kind, viewport, textEdit]);

  const device = VIEWPORTS[viewport];
  const pad = device.device ? 24 : 12;
  const scale = box.w ? Math.min(1, (box.w - pad * 2) / device.width) : 1;
  const frameHeight = box.h ? (box.h - pad * 2) / scale : 800;
  useEffect(() => {
    scaleRef.current = scale;
  }, [scale]);

  // Track the preview area's size so the device frame can be scaled to fit.
  const ready = state !== null;
  useEffect(() => {
    const el = frameBoxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setBox({ w: entry.contentRect.width, h: entry.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ready]);

  // ---- comments -------------------------------------------------------------------
  const threads: Thread[] = useMemo(() => {
    if (!state) return [];
    const tops = state.comments.filter((c) => !c.parent_id);
    return tops.map((c, i) => ({ comment: c, number: i + 1, replies: state.comments.filter((r) => r.parent_id === c.id) }));
  }, [state]);

  useEffect(() => {
    const doc = getDoc();
    if (!doc?.body) return;
    if (mode === "edit") {
      doc.querySelectorAll(".ps-pin").forEach((p) => p.remove());
      drawHighlights(doc, [], null);
      return;
    }
    const visible = threads.filter((t) => t.comment.anchor && (!t.comment.resolved || t.comment.id === activeId));
    const hidden = drawPins(doc, visible, activeId, (id) => {
      setActiveId(id);
      setTab("comments");
    });
    drawDraftPin(doc, composer?.anchor ?? null);
    const active = composer?.anchor ?? threads.find((t) => t.comment.id === activeId)?.comment.anchor ?? null;
    drawHighlights(doc, visible.filter((t) => !t.comment.resolved).map((t) => t.comment.anchor!), active);
    // Which pins couldn't be placed is only knowable after measuring the page DOM.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHiddenIds(new Set(hidden));
  }, [docTick, threads, activeId, mode, composer]);

  const selectThread = (id: string) => {
    setActiveId(id === activeId ? null : id);
    const thread = threads.find((t) => t.comment.id === id);
    const doc = getDoc();
    if (!thread?.comment.anchor || !doc) return;
    const point = anchorPoint(doc, thread.comment.anchor);
    if (point) doc.defaultView!.scrollTo({ top: Math.max(0, point.y - doc.defaultView!.innerHeight / 3), behavior: "smooth" });
    else if (thread.comment.anchor.viewport !== viewport) {
      setViewport(thread.comment.anchor.viewport);
      flash(`Switched to ${thread.comment.anchor.viewport} view, where this comment was left`);
    }
  };

  const postComment = async (body: string, anchor: Anchor | null, parentId?: string) => {
    try {
      const { comment } = await api(`/api/pages/${pageId}/comments`, { method: "POST", json: { body, anchor, parentId } });
      await load();
      if (!parentId) setActiveId(comment.id);
    } catch (err) {
      flash(err instanceof Error ? err.message : "Couldn't post comment");
    }
  };

  // ---- edit actions -----------------------------------------------------------------
  const setDomImage = (key: string, src: string, alt?: string) => {
    getDoc()?.querySelectorAll(`[data-edit-img="${key}"]`).forEach((img) => {
      img.setAttribute("src", src);
      if (alt !== undefined) img.setAttribute("alt", alt);
    });
  };

  const onImage = async (key: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    const { url } = await api(`/api/pages/${pageId}/upload`, { method: "POST", body: form });
    const next = { ...changesRef.current, fields: { ...changesRef.current.fields, [key]: { t: "img" as const, v: url, alt: merged.fields[key]?.alt ?? "" } } };
    updateChanges(next);
    setDomImage(key, url);
    await saveNow(next);
  };

  const onAlt = (key: string, alt: string) => {
    const field = merged.fields[key];
    const next = { ...changesRef.current, fields: { ...changesRef.current.fields, [key]: { t: "img" as const, v: field.v, alt } } };
    updateChanges(next);
    saveNow(next);
  };

  const onLink = (key: string, url: string) => {
    const next = { ...changesRef.current, fields: { ...changesRef.current.fields, [key]: { t: "link" as const, v: url } } };
    updateChanges(next);
    getDoc()?.querySelectorAll(`[data-edit-link="${key}"]`).forEach((a) => a.setAttribute("href", url));
    saveNow(next);
  };

  const onList = async (op: ListOp, listKey: string, id: string) => {
    const current = changesRef.current;
    const next =
      op === "duplicate" ? duplicateListItem(merged, current, listKey, id)
      : op === "remove" ? removeListItem(merged, current, listKey, id)
      : moveListItem(merged, current, listKey, id, op === "up" ? -1 : 1);
    updateChanges(next);
    await saveNow(next);
    reloadFrame();
  };

  const onUndo = async (entry: ChangeEntry) => {
    const current = changesRef.current;
    const next: Changes = { fields: { ...current.fields }, lists: { ...current.lists } };
    if (entry.kind === "list") delete next.lists[entry.key];
    else delete next.fields[entry.key];
    updateChanges(next);
    await saveNow(next);
    reloadFrame();
  };

  const draftAction = async (action: "submit" | "withdraw" | "discard" | "publish", note?: string) => {
    try {
      if (action !== "discard" && saveTimer.current) await saveNow(changesRef.current);
      const result = await api(`/api/pages/${pageId}/draft`, { method: "POST", json: { action, note } });
      if (action === "discard") {
        draftIdRef.current = null;
        updateChanges(emptyContent());
      }
      await load();
      reloadFrame();
      if (action === "publish") {
        setMode("view");
        setTab("history");
        flash(`Published as version ${result.version.number}`);
      } else if (action === "submit") flash("Sent to the owner for approval");
    } catch (err) {
      flash(err instanceof Error ? err.message : "Something went wrong");
    }
  };

  const switchMode = (next: Mode) => {
    setComposer(null);
    setMode(next);
    if (next === "edit") setTab("edit");
    else {
      setPreview({ kind: "live" });
      if (next === "comment") setTab("comments");
    }
  };

  // ---- render -------------------------------------------------------------------------
  if (loadError) {
    return <div className="grid min-h-screen place-items-center p-6 text-center text-stone-600">{loadError}</div>;
  }
  if (!state) {
    return <div className="grid min-h-screen place-items-center text-stone-500">Loading…</div>;
  }

  const openCount = threads.filter((t) => !t.comment.resolved).length;
  // Comments and replies by other people since this viewer last opened the page.
  const newIds = new Set(
    lastSeen
      ? state.comments.filter((c) => c.author_email !== state.viewer.email && Date.parse(c.created_at) > Date.parse(lastSeen)).map((c) => c.id)
      : []
  );
  const tabs: { id: Tab; label: string; badge?: number }[] = [
    { id: "comments", label: "Comments", badge: openCount },
    ...(canEdit ? [{ id: "edit" as Tab, label: "Edit", badge: myEntries.length }] : []),
    ...(role === "owner" ? [{ id: "approvals" as Tab, label: "Approvals", badge: state.submitted.length }] : []),
    { id: "history", label: "History" },
  ];
  const versionRow = effective.kind === "version" ? state.versions.find((v) => v.number === effective.number) : null;

  return (
    <div className="flex h-dvh flex-col bg-stone-100">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-stone-200 bg-white px-3 py-2 sm:px-4">
        <Link href="/dashboard" className="text-sm text-stone-500 hover:text-stone-900">←</Link>
        <div className="min-w-0">
          <div className="truncate font-semibold leading-tight">{state.page.title}</div>
          <a href={path} target="_blank" className="text-xs text-stone-500 hover:underline">Live · version {state.published.number} ↗</a>
        </div>

        <div className="order-last flex w-full gap-1 rounded-lg bg-stone-100 p-1 text-sm sm:order-none sm:ml-4 sm:w-auto">
          {(["view", "comment", ...(canEdit ? ["edit"] : [])] as Mode[]).map((m) => (
            <button key={m} onClick={() => switchMode(m)}
              className={`flex-1 rounded-md px-3 py-1.5 capitalize sm:flex-none ${mode === m ? "bg-white font-medium shadow-sm" : "text-stone-500 hover:text-stone-900"}`}>
              {m === "edit" ? "Edit content" : m}
            </button>
          ))}
        </div>

        <div className="ml-auto flex items-center gap-1">
          <div className="hidden items-center gap-0.5 rounded-lg bg-stone-100 p-1 sm:flex">
            {(Object.keys(VIEWPORTS) as Viewport[]).map((v) => (
              <button key={v} title={`${VIEWPORTS[v].label} — ${VIEWPORTS[v].width}px wide`} onClick={() => setViewport(v)}
                className={`rounded-md px-2.5 py-1 text-xs ${viewport === v ? "bg-white font-medium text-stone-900 shadow-sm" : "text-stone-500 hover:text-stone-900"}`}>
                {VIEWPORTS[v].label} <span className="text-stone-400">{VIEWPORTS[v].width}</span>
              </button>
            ))}
          </div>
          <div className="ml-1"><NotificationBell currentPageId={pageId} /></div>
          <div className="ml-2"><UserButton /></div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div ref={stageRef} className="relative flex h-[58dvh] flex-col overflow-hidden lg:h-auto lg:flex-1">
          <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-stone-200 bg-white/95 px-4 py-1.5 text-xs text-stone-600 backdrop-blur">
            {effective.kind === "live" && <span>Showing the live page{mode === "comment" ? " · click anything to comment on it" : ""}</span>}
            {effective.kind === "mine" && <span className="font-medium text-blue-700">Your draft — only you{role === "owner" ? "" : " and the owner"} can see these changes until they’re published</span>}
            {effective.kind === "draft" && <span className="font-medium text-amber-700">Previewing {effective.label}</span>}
            {effective.kind === "version" && <span className="font-medium text-stone-800">Previewing version {effective.number}{versionRow ? ` from ${new Date(versionRow.created_at).toLocaleString()}` : ""}</span>}
            {(effective.kind === "draft" || effective.kind === "version") && (
              <button onClick={() => setPreview({ kind: "live" })} className="rounded-md border border-stone-300 px-2 py-0.5 hover:bg-stone-50">Back to live</button>
            )}
            <span className="ml-auto text-stone-400">
              {device.label} · {device.width}px{scale < 1 ? ` · shown at ${Math.round(scale * 100)}%` : ""}
            </span>
          </div>
          {/* The page renders at the device's real width, then is scaled to fit — media queries and wrapping match a real screen. */}
          <div ref={frameBoxRef} className="relative min-h-0 flex-1">
            {frameSrc && box.w > 0 && (
              <div
                className={`absolute overflow-hidden bg-white ${device.device ? "rounded-xl shadow-xl ring-1 ring-stone-300" : "shadow-md ring-1 ring-stone-300"}`}
                style={{ left: (box.w - device.width * scale) / 2, top: pad, width: device.width * scale, height: frameHeight * scale }}
              >
                <iframe
                  key={frameSrc}
                  ref={iframeRef}
                  src={frameSrc}
                  onLoad={onFrameLoad}
                  title={state.page.title}
                  className="block border-0 bg-white"
                  style={{ width: device.width, height: frameHeight, transform: `scale(${scale})`, transformOrigin: "0 0" }}
                />
              </div>
            )}
          </div>

          {composer && (
            <form
              className="absolute z-20 w-72 rounded-xl border border-stone-200 bg-white p-3 shadow-xl"
              style={{ left: composer.left, top: composer.top }}
              onSubmit={async (e) => {
                e.preventDefault();
                const body = String(new FormData(e.currentTarget).get("body") ?? "").trim();
                if (!body) return;
                await postComment(body, composer.anchor);
                setComposer(null);
                setTab("comments");
              }}
              onKeyDown={(e) => e.key === "Escape" && setComposer(null)}
            >
              {composer.anchor.quote ? (
                <p className="mb-2 line-clamp-2 rounded bg-blue-50 px-2 py-1 text-xs text-blue-900">“{composer.anchor.text}”</p>
              ) : (
                <p className="mb-2 truncate text-xs text-stone-500">On “{composer.anchor.text}”</p>
              )}
              <textarea name="body" autoFocus rows={3} placeholder="Leave a comment…" className="w-full rounded-lg border border-stone-300 p-2 text-sm outline-none focus:border-stone-900" />
              <div className="mt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setComposer(null)} className="rounded-lg px-3 py-1.5 text-sm text-stone-500 hover:bg-stone-100">Cancel</button>
                <button className="rounded-lg bg-stone-900 px-3 py-1.5 text-sm font-medium text-white">Comment</button>
              </div>
            </form>
          )}
        </div>

        <aside className="flex min-h-0 flex-1 flex-col border-t border-stone-200 bg-stone-50 lg:w-[400px] lg:flex-none lg:border-l lg:border-t-0">
          <nav className="flex border-b border-stone-200 bg-white px-2">
            {tabs.map((t) => (
              <button key={t.id}
                onClick={() => {
                  setTab(t.id);
                  if (t.id === "edit" && mode !== "edit") switchMode("edit");
                  if (t.id !== "edit" && mode === "edit") switchMode(t.id === "comments" ? "comment" : "view");
                }}
                className={`relative flex items-center gap-1.5 px-3 py-3 text-sm ${tab === t.id ? "font-medium text-stone-900" : "text-stone-500 hover:text-stone-900"}`}>
                {t.label}
                {t.id === "comments" && newIds.size > 0 && <span className="h-2 w-2 rounded-full bg-blue-600" title={`${newIds.size} new`} />}
                {!!t.badge && <span className={`rounded-full px-1.5 text-[11px] font-semibold ${t.id === "approvals" ? "bg-amber-100 text-amber-800" : "bg-stone-200 text-stone-700"}`}>{t.badge}</span>}
                {tab === t.id && <span className="absolute inset-x-2 bottom-0 h-0.5 rounded bg-stone-900" />}
              </button>
            ))}
          </nav>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {tab === "comments" && (
              <CommentsPanel
                threads={threads} role={role} viewerEmail={state.viewer.email} activeId={activeId} hiddenIds={hiddenIds} newIds={newIds}
                onSelect={selectThread}
                onReply={(parentId, body) => postComment(body, null, parentId)}
                onResolve={async (id, resolved) => {
                  try {
                    await api(`/api/comments/${id}`, { method: "PATCH", json: { resolved } });
                    if (resolved && id === activeId) setActiveId(null);
                    flash(resolved ? "Marked as resolved — find it under Resolved" : "Reopened");
                  } catch (err) {
                    flash(err instanceof Error ? err.message : "Couldn't update");
                  }
                  await load();
                }}
                onDelete={async (id) => { if (!confirm("Delete this comment?")) return; await api(`/api/comments/${id}`, { method: "DELETE" }).catch((e) => flash(e.message)); await load(); }}
                onGeneral={(body) => postComment(body, null)}
                onStartPinning={() => switchMode("comment")}
              />
            )}
            {tab === "edit" && canEdit && (
              <EditPanel
                template={template} role={role} merged={merged} draft={state.myDraft} entries={myEntries} saveStatus={saveStatus} focusImageKey={focusImageKey}
                imageSizes={state.imageSizes ?? {}}
                onUndo={onUndo} onImage={onImage} onAlt={onAlt} onLink={onLink} onList={onList}
                onSubmit={() => draftAction("submit")} onWithdraw={() => draftAction("withdraw")}
                onDiscard={() => draftAction("discard")} onPublish={(note) => draftAction("publish", note)}
              />
            )}
            {tab === "approvals" && role === "owner" && (
              <ApprovalsPanel
                template={template} drafts={state.submitted} published={published} preview={preview}
                onPreview={(d) => { setMode("view"); setPreview(d ? { kind: "draft", id: d.id, label: `changes by ${d.author_name}` } : { kind: "live" }); }}
                onDecide={async (d, decision, note) => {
                  try {
                    const result = await api(`/api/drafts/${d.id}/review`, { method: "POST", json: { decision, note } });
                    setPreview({ kind: "live" });
                    await load();
                    flash(decision === "approve" ? `Published as version ${result.version.number}` : `Sent back to ${d.author_name}`);
                  } catch (err) {
                    flash(err instanceof Error ? err.message : "Something went wrong");
                  }
                }}
              />
            )}
            {tab === "history" && (
              <HistoryPanel
                template={template} versions={state.versions} publishedNumber={state.published.number} role={role} preview={preview}
                onPreview={(n) => { if (mode === "edit") switchMode("view"); setPreview(n === null ? { kind: "live" } : { kind: "version", number: n }); }}
                onRestore={async (v) => {
                  if (!confirm(`Publish the content of version ${v.number} as a new version?`)) return;
                  try {
                    const { version } = await api(`/api/pages/${pageId}/restore`, { method: "POST", json: { versionId: v.id } });
                    setPreview({ kind: "live" });
                    await load();
                    flash(`Restored — now live as version ${version.number}`);
                  } catch (err) {
                    flash(err instanceof Error ? err.message : "Couldn't restore");
                  }
                }}
              />
            )}
          </div>
        </aside>
      </div>

      {alerts.length > 0 && (
        <div className="fixed bottom-5 right-5 z-50 flex w-[min(340px,calc(100vw-40px))] flex-col gap-2">
          {alerts.map((a) => (
            <div key={a.id} role="status" className="flex gap-3 rounded-xl border border-stone-200 bg-white p-3 text-sm text-stone-800 shadow-xl">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-blue-600 text-xs font-semibold uppercase text-white">{a.author[0]}</span>
              <span className="min-w-0 flex-1">
                <span className="block"><b className="font-medium">{a.author}</b> <span className="text-stone-500">{a.reply ? "replied" : "commented"}</span></span>
                <span className="mt-0.5 block truncate text-stone-500">“{a.body}”</span>
                <button
                  onClick={() => { setTab("comments"); selectThread(a.threadId); setAlerts((l) => l.filter((x) => x.id !== a.id)); }}
                  className="mt-1.5 text-xs font-semibold text-blue-700 hover:underline"
                >
                  Show
                </button>
              </span>
              <button onClick={() => setAlerts((l) => l.filter((x) => x.id !== a.id))} className="h-6 w-6 shrink-0 rounded text-stone-400 hover:bg-stone-100 hover:text-stone-700" aria-label="Dismiss">×</button>
            </div>
          ))}
        </div>
      )}

      {toast && (
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-stone-900 px-4 py-2 text-sm text-white shadow-lg">{toast}</div>
      )}
    </div>
  );
}
