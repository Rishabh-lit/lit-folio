// Helpers that run against the (same-origin) page document inside the review iframe.
import type { Anchor, CommentRow } from "./types";

const STYLE_ID = "ps-review-style";

const STYLES = `
html[data-ps-mode="edit"] [data-edit] { outline: 1px dashed rgba(37, 99, 235, .55); outline-offset: 3px; cursor: text; border-radius: 2px; }
html[data-ps-mode="edit"] [data-edit]:hover { outline: 2px solid rgba(37, 99, 235, .8); background-color: rgba(37, 99, 235, .05); }
html[data-ps-mode="edit"] [data-edit]:focus { outline: 2px solid #2563eb; background-color: rgba(37, 99, 235, .07); }
html[data-ps-mode="edit"] img[data-edit-img] { outline: 2px dashed rgba(234, 88, 12, .7); outline-offset: -2px; cursor: pointer; }
html[data-ps-mode="edit"] .marquee__track, html[data-ps-mode="comment"] .marquee__track { animation-play-state: paused; }
html[data-ps-mode="comment"], html[data-ps-mode="comment"] * { cursor: crosshair !important; }
html[data-ps-mode="comment"] :is(p, h1, h2, h3, li, span, strong, em, mark, a) { cursor: text !important; }
::highlight(ps-quote) { background-color: rgba(250, 204, 21, .38); }
::highlight(ps-quote-active) { background-color: rgba(37, 99, 235, .28); }
.ps-target { outline: 3px solid #2563eb !important; outline-offset: 4px; border-radius: 3px; animation: ps-pulse 1.1s ease-out 2; }
@keyframes ps-pulse { 0% { box-shadow: 0 0 0 0 rgba(37, 99, 235, .45); } 100% { box-shadow: 0 0 0 18px rgba(37, 99, 235, 0); } }
.ps-hover { outline: 2px solid #f59e0b !important; outline-offset: 2px; }
.ps-pin { position: absolute; z-index: 2147483000; width: 28px; height: 28px; margin: -28px 0 0 -2px; border-radius: 14px 14px 14px 2px;
  background: #f59e0b; color: #fff; font: 600 12px/28px Inter, system-ui, sans-serif; text-align: center; cursor: pointer !important;
  box-shadow: 0 2px 8px rgba(0,0,0,.25); border: 2px solid #fff; transition: transform .15s; user-select: none; }
.ps-pin:hover { transform: scale(1.12); }
.ps-pin.ps-resolved { background: #a8a29e; }
.ps-pin.ps-active { background: #2563eb; transform: scale(1.15); }
.ps-pin.ps-draft { background: #2563eb; }
`;

export function ensureStyles(doc: Document) {
  if (doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement("style");
  style.id = STYLE_ID;
  style.textContent = STYLES;
  doc.head.appendChild(style);
}

/** A stable-ish CSS path from <body> to the element. */
export function cssPath(el: Element): string {
  const parts: string[] = [];
  let node: Element | null = el;
  while (node && node.tagName !== "BODY" && node.tagName !== "HTML") {
    if (node.id) {
      parts.unshift(`#${CSS.escape(node.id)}`);
      return parts.join(" > ");
    }
    const tag = node.tagName.toLowerCase();
    const parent: Element | null = node.parentElement;
    if (!parent) break;
    const same = Array.from(parent.children).filter((c) => c.tagName === node!.tagName);
    parts.unshift(same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(node) + 1})` : tag);
    node = parent;
  }
  return ["body", ...parts].join(" > ");
}

export function anchorFor(target: Element, clientX: number, clientY: number, viewport: Anchor["viewport"]): Anchor {
  const keyed = target.closest("[data-edit],[data-edit-img],[data-edit-link]");
  const key = keyed?.getAttribute("data-edit") ?? keyed?.getAttribute("data-edit-img") ?? keyed?.getAttribute("data-edit-link") ?? null;
  const rect = target.getBoundingClientRect();
  const text = (target.textContent ?? "").replace(/\s+/g, " ").trim();
  return {
    selector: cssPath(target),
    key,
    x: rect.width ? (clientX - rect.left) / rect.width : 0.5,
    y: rect.height ? (clientY - rect.top) / rect.height : 0.5,
    viewport,
    text: text.length > 80 ? text.slice(0, 80) + "…" : text || (target.tagName === "IMG" ? "Image" : target.tagName.toLowerCase()),
  };
}

export function findAnchorElement(doc: Document, anchor: Anchor): Element | null {
  let el: Element | null = null;
  try {
    el = doc.querySelector(anchor.selector);
  } catch {}
  if ((!el || !isVisible(el)) && anchor.key) {
    const sel = `[data-edit="${anchor.key}"],[data-edit-img="${anchor.key}"],[data-edit-link="${anchor.key}"]`;
    el = Array.from(doc.querySelectorAll(sel)).find(isVisible) ?? el;
  }
  return el && isVisible(el) ? el : null;
}

function isVisible(el: Element) {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

export function anchorPoint(doc: Document, anchor: Anchor) {
  const el = findAnchorElement(doc, anchor);
  if (!el) return null;
  const win = doc.defaultView!;
  // Text comments pin to the end of the selected words.
  const range = anchor.quote ? quoteRange(el, anchor) : null;
  const rects = range ? Array.from(range.getClientRects()).filter((r) => r.width > 0) : [];
  if (rects.length) {
    const last = rects[rects.length - 1];
    return { x: last.right + win.scrollX, y: last.top + win.scrollY, el, range };
  }
  const r = el.getBoundingClientRect();
  return { x: r.left + win.scrollX + anchor.x * r.width, y: r.top + win.scrollY + anchor.y * r.height, el, range: null };
}

/** Anchor for a text selection: remembers the exact words and where they start in their element. */
export function anchorForSelection(range: Range, viewport: Anchor["viewport"]): Anchor | null {
  const quote = range.toString();
  if (!quote.trim()) return null;
  let el: Node | null = range.commonAncestorContainer;
  if (el.nodeType !== Node.ELEMENT_NODE) el = el.parentElement;
  if (!el) return null;
  const element = el as Element;
  const before = element.ownerDocument.createRange();
  before.setStart(element, 0);
  before.setEnd(range.startContainer, range.startOffset);
  const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0);
  const last = rects[rects.length - 1] ?? range.getBoundingClientRect();
  const base = anchorFor(element, last.right, last.top, viewport);
  const shown = quote.replace(/\s+/g, " ").trim();
  return { ...base, quote: quote.slice(0, 1000), quoteOffset: before.toString().length, text: shown.length > 80 ? shown.slice(0, 80) + "…" : shown };
}

/** Finds the commented words inside the anchor element (by stored offset, falling back to a text search). */
export function quoteRange(el: Element, anchor: Anchor): Range | null {
  const quote = anchor.quote;
  if (!quote) return null;
  const text = el.textContent ?? "";
  let start = anchor.quoteOffset ?? -1;
  if (text.substr(start, quote.length) !== quote) start = text.indexOf(quote);
  if (start < 0) return null;
  const end = start + quote.length;
  const doc = el.ownerDocument;
  const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = doc.createRange();
  let pos = 0;
  let startSet = false;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const len = node.nodeValue?.length ?? 0;
    if (!startSet && start <= pos + len) {
      range.setStart(node, start - pos);
      startSet = true;
    }
    if (startSet && end <= pos + len) {
      range.setEnd(node, end - pos);
      return range;
    }
    pos += len;
  }
  return null;
}

type HighlightWindow = Window & { Highlight?: new (...ranges: Range[]) => object; CSS: { highlights?: Map<string, object> } };

/** Highlights commented text (yellow) and the active comment's spot (blue text highlight, or a pulsing outline). */
export function drawHighlights(doc: Document, anchors: Anchor[], active: Anchor | null) {
  const win = doc.defaultView as HighlightWindow;
  doc.querySelectorAll(".ps-target").forEach((el) => el.classList.remove("ps-target"));
  const highlights = win.CSS?.highlights;
  const ranges = anchors
    .map((a) => {
      const el = a.quote ? findAnchorElement(doc, a) : null;
      return el ? quoteRange(el, a) : null;
    })
    .filter((r): r is Range => r !== null);
  if (highlights && win.Highlight) {
    highlights.set("ps-quote", new win.Highlight(...ranges));
    highlights.delete("ps-quote-active");
  }
  if (!active) return;
  const el = findAnchorElement(doc, active);
  if (!el) return;
  const range = active.quote ? quoteRange(el, active) : null;
  if (range && highlights && win.Highlight) highlights.set("ps-quote-active", new win.Highlight(range));
  else {
    // Restart the pulse animation each time a comment is selected.
    void (el as HTMLElement).offsetWidth;
    el.classList.add("ps-target");
  }
}

/** Draws numbered pins for top-level comments. Returns ids that couldn't be placed (hidden at this size). */
export function drawPins(doc: Document, threads: { comment: CommentRow; number: number }[], activeId: string | null, onClick: (id: string) => void) {
  doc.querySelectorAll(".ps-pin").forEach((p) => p.remove());
  const hidden: string[] = [];
  for (const { comment, number } of threads) {
    if (!comment.anchor) continue;
    const point = anchorPoint(doc, comment.anchor);
    if (!point) {
      hidden.push(comment.id);
      continue;
    }
    const pin = doc.createElement("div");
    pin.className = `ps-pin${comment.resolved ? " ps-resolved" : ""}${comment.id === activeId ? " ps-active" : ""}`;
    pin.textContent = String(number);
    pin.style.left = `${point.x}px`;
    pin.style.top = `${point.y}px`;
    pin.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      onClick(comment.id);
    });
    doc.body.appendChild(pin);
  }
  return hidden;
}

export function drawDraftPin(doc: Document, anchor: Anchor | null) {
  doc.querySelectorAll(".ps-pin.ps-draft").forEach((p) => p.remove());
  if (!anchor) return;
  const point = anchorPoint(doc, anchor);
  if (!point) return;
  const pin = doc.createElement("div");
  pin.className = "ps-pin ps-draft";
  pin.textContent = "+";
  pin.style.left = `${point.x}px`;
  pin.style.top = `${point.y}px`;
  doc.body.appendChild(pin);
}
