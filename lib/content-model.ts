// Content model shared by server and browser code.
//
// A template marks editable spots with attributes:
//   data-edit="key"       -> rich text (inner HTML)
//   data-edit-img="key"   -> image src (+ alt)
//   data-edit-link="key"  -> link href
//   data-edit-list="key"  -> repeatable children; child N owns keys "key.N" / "key.N.field"
// Content is stored as a flat map of fields plus the item order of each list.

export type FieldType = "html" | "img" | "link";
export type Field = { t: FieldType; v: string; alt?: string };
export type Content = { fields: Record<string, Field>; lists: Record<string, string[]> };
export type Changes = Content;

export const emptyContent = (): Content => ({ fields: {}, lists: {} });

export function applyChanges(base: Content, changes: Changes | null | undefined): Content {
  if (!changes) return base;
  return {
    fields: { ...base.fields, ...changes.fields },
    lists: { ...base.lists, ...changes.lists },
  };
}

/** Template child index an item id renders from. Template items are "0", "1"…; added items are "<srcIdx>~<rand>". */
export function templateIndexOf(id: string): number {
  return Number(id.split("~")[0]);
}

/** True when `key` belongs to item `id` of list `listKey` (e.g. "hero.stats.1.value" for list "hero.stats", id "1"). */
export function keyBelongsTo(key: string, listKey: string, id: string): boolean {
  const prefix = `${listKey}.${id}`;
  return key === prefix || key.startsWith(prefix + ".");
}

/** Duplicates list item `srcId`, copying its field values. Returns the new changes. */
export function duplicateListItem(merged: Content, changes: Changes, listKey: string, srcId: string): Changes {
  const order = [...(merged.lists[listKey] ?? [])];
  const newId = `${templateIndexOf(srcId)}~${Math.random().toString(36).slice(2, 7)}`;
  order.splice(order.indexOf(srcId) + 1, 0, newId);
  const fields = { ...changes.fields };
  for (const [key, field] of Object.entries(merged.fields)) {
    if (keyBelongsTo(key, listKey, srcId)) {
      fields[`${listKey}.${newId}${key.slice(`${listKey}.${srcId}`.length)}`] = { ...field };
    }
  }
  return { fields, lists: { ...changes.lists, [listKey]: order } };
}

export function moveListItem(merged: Content, changes: Changes, listKey: string, id: string, delta: number): Changes {
  const order = [...(merged.lists[listKey] ?? [])];
  const from = order.indexOf(id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= order.length) return changes;
  order.splice(to, 0, order.splice(from, 1)[0]);
  return { ...changes, lists: { ...changes.lists, [listKey]: order } };
}

export function removeListItem(merged: Content, changes: Changes, listKey: string, id: string): Changes {
  const order = (merged.lists[listKey] ?? []).filter((x) => x !== id);
  return { ...changes, lists: { ...changes.lists, [listKey]: order } };
}

export type ChangeEntry =
  | { kind: "field"; key: string; type: FieldType; before?: Field; after?: Field }
  | { kind: "list"; key: string; before: string[]; after: string[] };

/** What differs between two content snapshots (fields that are only in an orphaned list item are skipped). */
export function diffContent(before: Content, after: Content): ChangeEntry[] {
  const out: ChangeEntry[] = [];
  const listKeys = new Set([...Object.keys(before.lists), ...Object.keys(after.lists)]);
  for (const key of listKeys) {
    const a = before.lists[key] ?? [];
    const b = after.lists[key] ?? [];
    if (a.join("|") !== b.join("|")) out.push({ kind: "list", key, before: a, after: b });
  }
  const live = (c: Content, key: string) => {
    for (const [listKey, ids] of Object.entries(c.lists)) {
      if (key.startsWith(listKey + ".")) {
        const id = key.slice(listKey.length + 1).split(".")[0];
        return ids.includes(id);
      }
    }
    return true;
  };
  const keys = new Set([...Object.keys(before.fields), ...Object.keys(after.fields)]);
  for (const key of keys) {
    const a = before.fields[key];
    const b = after.fields[key];
    if (!b || !live(after, key)) continue;
    // A field of a newly duplicated item only counts once it differs from the item it was copied from.
    const copied = !a ? before.fields[key.replace(/\.(\d+)~[a-z0-9]+/, ".$1")] : undefined;
    const ref = a ?? copied;
    if (ref && ref.v === b.v && (ref.alt ?? "") === (b.alt ?? "")) continue;
    out.push({ kind: "field", key, type: b.t, before: a, after: b });
  }
  return out.sort((x, y) => x.key.localeCompare(y.key, undefined, { numeric: true }));
}

/** "hero.stats.1~ab.value" -> "Hero › Stats #2 (copy) › Value" */
export function labelForKey(key: string, lists: Record<string, string[]> = {}): string {
  const parts = key.split(".");
  const out: string[] = [];
  let path = "";
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const order = lists[path];
    if (order && path) {
      const pos = order.indexOf(part);
      out.push(pos >= 0 ? `#${pos + 1}` : part.includes("~") ? "(new item)" : `#${Number(part) + 1}`);
    } else {
      out.push(part.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase()));
    }
    path = path ? `${path}.${part}` : part;
  }
  return out.join(" › ").replace(/ › (#\d+|\(new item\))/g, " $1");
}

export function stripTags(html: string): string {
  return html.replace(/<br\s*\/?>/gi, " ").replace(/<\/p>\s*<p[^>]*>/gi, "\n\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').trim();
}
