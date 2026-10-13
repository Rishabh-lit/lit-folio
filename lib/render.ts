import "server-only";
import { parse, HTMLElement, NodeType, type Node } from "node-html-parser";
import { templates } from "./templates.generated";
import { type Content, keyBelongsTo, templateIndexOf } from "./content-model";

const EDIT_ATTRS = ["data-edit", "data-edit-img", "data-edit-link"] as const;

export function getTemplate(slug: string) {
  return templates[slug] ?? null;
}

export function listTemplates() {
  return Object.entries(templates).map(([slug, t]) => ({ slug, title: t.title, name: t.name, pageSlug: t.pageSlug }));
}

/** Reads the default content out of a template's markup. */
export function extractContent(html: string): Content {
  const root = parse(html, { comment: true });
  const content: Content = { fields: {}, lists: {} };
  for (const el of root.querySelectorAll("[data-edit-list]")) {
    const key = el.getAttribute("data-edit-list")!;
    content.lists[key] = elementChildren(el).map((_, i) => String(i));
  }
  for (const el of root.querySelectorAll("[data-edit]")) {
    const key = el.getAttribute("data-edit")!;
    content.fields[key] ??= { t: "html", v: el.innerHTML.trim() };
  }
  for (const el of root.querySelectorAll("[data-edit-img]")) {
    const key = el.getAttribute("data-edit-img")!;
    content.fields[key] ??= { t: "img", v: el.getAttribute("src") ?? "", alt: el.getAttribute("alt") ?? "" };
  }
  for (const el of root.querySelectorAll("[data-edit-link]")) {
    const key = el.getAttribute("data-edit-link")!;
    content.fields[key] ??= { t: "link", v: el.getAttribute("href") ?? "" };
  }
  return content;
}

/** Renders a template with the given content. Asset URLs are rewritten to /t/<slug>/… */
export function renderPage(slug: string, content: Content, opts: { inject?: string } = {}): string | null {
  const template = getTemplate(slug);
  if (!template) return null;
  const root = parse(template.html, { comment: true });

  // 1. Rebuild repeatable lists in the stored order (outermost first).
  for (const container of root.querySelectorAll("[data-edit-list]")) {
    const listKey = container.getAttribute("data-edit-list")!;
    const order = content.lists[listKey];
    if (!order) continue;
    const originals = elementChildren(container);
    const items: Node[] = [];
    for (const id of order) {
      const idx = templateIndexOf(id);
      const source = originals[idx] ?? originals[originals.length - 1];
      if (!source) continue;
      const clone = parse(source.outerHTML).firstChild as HTMLElement;
      if (id !== String(idx)) rekey(clone, listKey, String(idx), id);
      items.push(clone);
    }
    container.set_content(items);
  }

  // 2. Fill fields.
  for (const [key, field] of Object.entries(content.fields)) {
    if (field.t === "html") {
      for (const el of root.querySelectorAll(`[data-edit="${cssEscape(key)}"]`)) el.set_content(field.v);
    } else if (field.t === "img") {
      const size = template.imgs?.[key];
      for (const el of root.querySelectorAll(`[data-edit-img="${cssEscape(key)}"]`)) {
        // A replaced image keeps the original's box shape and fills it (cropped like a cover photo, or fitted
        // inside for logos: data-edit-img-fit="contain"), so a different-shaped upload can't break the layout.
        // Templates can style replacements further with [data-img-custom].
        if (field.v !== el.getAttribute("src")) {
          el.setAttribute("data-img-custom", "");
          const fit = el.getAttribute("data-edit-img-fit") === "contain" ? "contain" : "cover";
          const style = (el.getAttribute("style") ?? "").trim().replace(/;?$/, ";").replace(/^;$/, "");
          el.setAttribute("style", `${style}${size ? `aspect-ratio:${size[0]} / ${size[1]};` : ""}object-fit:${fit};`);
        }
        el.setAttribute("src", field.v);
        if (field.alt !== undefined && !el.closest("[aria-hidden=true]")) el.setAttribute("alt", field.alt);
      }
    } else if (field.t === "link") {
      for (const el of root.querySelectorAll(`[data-edit-link="${cssEscape(key)}"]`)) el.setAttribute("href", field.v);
    }
  }

  // 3. Point relative asset URLs at the template's static folder.
  const base = `/t/${slug}/`;
  for (const el of root.querySelectorAll("[src],[href]")) {
    for (const attr of ["src", "href"]) {
      const value = el.getAttribute(attr);
      if (value && isRelative(value)) el.setAttribute(attr, base + value);
    }
  }
  for (const el of root.querySelectorAll("[style]")) {
    const style = el.getAttribute("style")!;
    if (style.includes("url(")) el.setAttribute("style", style.replace(/url\((['"]?)(?!https?:|\/|data:)/g, `url($1${base}`));
  }

  let html = root.toString();
  if (opts.inject) html = html.replace(/<\/head>/i, `${opts.inject}</head>`);
  return html.startsWith("<!") ? html : `<!doctype html>\n${html}`;
}

const ALLOWED_TAGS = new Set(["p", "br", "em", "strong", "b", "i", "u", "mark", "span", "s"]);

/** Keeps only simple inline formatting (and paragraphs); strips scripts, styles, links and attributes except class. */
export function sanitizeHtml(html: string): string {
  const root = parse(`<div>${html}</div>`, { comment: false });
  const clean = (node: Node): string => {
    if (node.nodeType === NodeType.TEXT_NODE) return escapeText(node.text);
    if (node.nodeType !== NodeType.ELEMENT_NODE) return "";
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (tag === "script" || tag === "style") return "";
    const inner = el.childNodes.map(clean).join("");
    if (!ALLOWED_TAGS.has(tag)) return tag === "div" ? `<br>${inner}` : inner;
    if (tag === "br") return "<br>";
    const cls = el.getAttribute("class");
    const attr = cls && /^[\w\s-]+$/.test(cls) ? ` class="${cls}"` : "";
    return `<${tag}${attr}>${inner}</${tag}>`;
  };
  return (root.firstChild as HTMLElement).childNodes.map(clean).join("").replace(/^<br>/, "").trim();
}

export function sanitizeUrl(url: string): string {
  const value = url.trim();
  if (/^(https?:|mailto:|tel:|#|\/)/i.test(value)) return value;
  if (/^[\w.-]+\.[a-z]{2,}(\/.*)?$/i.test(value)) return `https://${value}`;
  return "#";
}

function elementChildren(el: HTMLElement): HTMLElement[] {
  return el.childNodes.filter((n): n is HTMLElement => n.nodeType === NodeType.ELEMENT_NODE);
}

function rekey(el: HTMLElement, listKey: string, fromId: string, toId: string) {
  const nodes = [el, ...el.querySelectorAll("*")];
  for (const node of nodes) {
    for (const attr of EDIT_ATTRS) {
      const key = node.getAttribute(attr);
      if (key && keyBelongsTo(key, listKey, fromId)) {
        node.setAttribute(attr, `${listKey}.${toId}${key.slice(`${listKey}.${fromId}`.length)}`);
      }
    }
  }
}

function isRelative(url: string) {
  return !/^(?:[a-z]+:|\/|#|\?)/i.test(url);
}

function cssEscape(value: string) {
  return value.replace(/["\\]/g, "\\$&");
}

function escapeText(text: string) {
  return text.replace(/&(?![a-z]+;|#\d+;)/gi, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
