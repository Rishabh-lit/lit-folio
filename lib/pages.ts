import "server-only";
import { sql } from "./db";
import { HttpError } from "./errors";
import type { Viewer } from "./auth";
import { extractContent, getTemplate, sanitizeHtml, sanitizeUrl } from "./render";
import { applyChanges, type Changes, type Content, emptyContent } from "./content-model";
import { slugify, slugProblem } from "./slugs";

/** Creates a page with version 1: the template's own content, or `start` (e.g. when duplicating). */
export async function createPage(
  input: { clientId: string; folderId?: string | null; title: string; slug: string; template: string },
  viewer: Viewer,
  start?: { content: Content; note: string }
) {
  const template = getTemplate(input.template);
  if (!template) throw new HttpError(400, "Unknown template");
  const slug = slugify(input.slug);
  const problem = slugProblem(slug, "page");
  if (problem) throw new HttpError(400, problem);
  // Page URL names only need to be unique within their client.
  if ((await sql`SELECT 1 FROM pages WHERE client_id = ${input.clientId} AND slug = ${slug}`).length) {
    throw new HttpError(409, "This client already has a page with that URL (check Trash too)");
  }

  const folderId = input.folderId || null;
  if (folderId && !(await sql`SELECT 1 FROM folders WHERE id = ${folderId} AND client_id = ${input.clientId}`).length) {
    throw new HttpError(400, "That folder belongs to a different client");
  }
  const [page] = await sql`
    INSERT INTO pages (client_id, folder_id, slug, title, template)
    VALUES (${input.clientId}, ${folderId}, ${slug}, ${input.title.trim() || template.title}, ${input.template})
    RETURNING *`;
  const [version] = await sql`
    INSERT INTO versions (page_id, number, content, source, note, author_email, author_name, published_by)
    VALUES (${page.id}, 1, ${JSON.stringify(start?.content ?? extractContent(template.html))}, 'import', ${start?.note ?? "Imported from Figma build"},
            ${viewer.email}, ${viewer.name}, ${viewer.email})
    RETURNING id`;
  await sql`UPDATE pages SET published_version_id = ${version.id} WHERE id = ${page.id}`;
  // A real page now owns this address; drop any redirect that used to point elsewhere from it.
  await sql`DELETE FROM redirects r USING clients c WHERE c.id = ${input.clientId} AND r.client_slug = c.slug AND r.page_slug = ${slug}`;
  return { id: page.id as string, slug };
}

export async function getPublished(pageId: string): Promise<{ id: string; number: number; content: Content }> {
  const [row] = await sql`
    SELECT v.id, v.number, v.content FROM pages p JOIN versions v ON v.id = p.published_version_id WHERE p.id = ${pageId}`;
  if (!row) throw new HttpError(404, "Page has no published version");
  return { id: row.id, number: row.number, content: row.content as Content };
}

export async function getOpenDraft(pageId: string, email: string) {
  const [row] = await sql`
    SELECT * FROM drafts WHERE page_id = ${pageId} AND author_email = ${email} AND status IN ('editing', 'submitted')`;
  return row ?? null;
}

/** The viewer's latest draft, including a just-rejected one so they can see the note and keep going. */
export async function getMyDraft(pageId: string, email: string) {
  const [latest] = await sql`
    SELECT * FROM drafts WHERE page_id = ${pageId} AND author_email = ${email} ORDER BY created_at DESC LIMIT 1`;
  return latest && latest.status !== "approved" ? latest : null;
}

function sanitizeChanges(raw: unknown): Changes {
  const input = (raw ?? {}) as Partial<Changes>;
  const out = emptyContent();
  for (const [key, field] of Object.entries(input.fields ?? {})) {
    if (!field || typeof field.v !== "string" || key.length > 200) continue;
    if (field.t === "html") out.fields[key] = { t: "html", v: sanitizeHtml(field.v) };
    else if (field.t === "link") out.fields[key] = { t: "link", v: sanitizeUrl(field.v) };
    else if (field.t === "img" && (/^https:\/\//.test(field.v) || /^assets\//.test(field.v))) {
      out.fields[key] = { t: "img", v: field.v, alt: String(field.alt ?? "").slice(0, 300) };
    }
  }
  for (const [key, ids] of Object.entries(input.lists ?? {})) {
    if (Array.isArray(ids) && ids.every((id) => typeof id === "string" && /^\d+(~[a-z0-9]+)?$/.test(id))) out.lists[key] = ids;
  }
  return out;
}

export async function saveDraft(pageId: string, viewer: Viewer, rawChanges: unknown) {
  const changes = sanitizeChanges(rawChanges);
  const open = await getOpenDraft(pageId, viewer.email);
  if (open?.status === "submitted") throw new HttpError(409, "This draft is waiting for approval. Withdraw it to keep editing.");
  if (open) {
    const [row] = await sql`
      UPDATE drafts SET changes = ${JSON.stringify(changes)}, updated_at = now() WHERE id = ${open.id} RETURNING *`;
    return row;
  }
  const published = await getPublished(pageId);
  const [row] = await sql`
    INSERT INTO drafts (page_id, author_email, author_name, base_version_id, changes, status)
    VALUES (${pageId}, ${viewer.email}, ${viewer.name}, ${published.id}, ${JSON.stringify(changes)}, 'editing')
    RETURNING *`;
  return row;
}

export async function setMyDraftStatus(pageId: string, viewer: Viewer, action: "submit" | "withdraw" | "discard") {
  const open = await getOpenDraft(pageId, viewer.email);
  if (!open) throw new HttpError(404, "No draft to update");
  if (action === "discard") {
    await sql`DELETE FROM drafts WHERE id = ${open.id}`;
    return null;
  }
  const [row] =
    action === "submit"
      ? await sql`UPDATE drafts SET status = 'submitted', submitted_at = now(), updated_at = now() WHERE id = ${open.id} RETURNING *`
      : await sql`UPDATE drafts SET status = 'editing', submitted_at = NULL, updated_at = now() WHERE id = ${open.id} RETURNING *`;
  return row;
}

async function publishContent(pageId: string, content: Content, meta: { source: "draft" | "restore"; note: string | null; draftId: string | null; authorEmail: string; authorName: string; publishedBy: string }) {
  const [{ next }] = await sql`SELECT COALESCE(MAX(number), 0) + 1 AS next FROM versions WHERE page_id = ${pageId}`;
  const [version] = await sql`
    INSERT INTO versions (page_id, number, content, source, note, draft_id, author_email, author_name, published_by)
    VALUES (${pageId}, ${next}, ${JSON.stringify(content)}, ${meta.source}, ${meta.note}, ${meta.draftId},
            ${meta.authorEmail}, ${meta.authorName}, ${meta.publishedBy})
    RETURNING id, number`;
  await sql`UPDATE pages SET published_version_id = ${version.id}, updated_at = now() WHERE id = ${pageId}`;
  return version;
}

export async function reviewDraft(draftId: string, viewer: Viewer, decision: "approve" | "reject", note: string | null) {
  const [draft] = await sql`SELECT * FROM drafts WHERE id = ${draftId}`;
  if (!draft) throw new HttpError(404, "Draft not found");
  if (draft.status === "approved" || draft.status === "rejected") throw new HttpError(409, "This draft was already reviewed");
  if (draft.author_email !== viewer.email && draft.status !== "submitted") throw new HttpError(409, "This draft hasn't been submitted yet");

  if (decision === "reject") {
    await sql`UPDATE drafts SET status = 'rejected', review_note = ${note}, reviewed_by = ${viewer.email}, reviewed_at = now() WHERE id = ${draftId}`;
    return { pageId: draft.page_id as string, version: null };
  }
  const published = await getPublished(draft.page_id);
  const content = applyChanges(published.content, draft.changes as Changes);
  const version = await publishContent(draft.page_id, content, {
    source: "draft", note, draftId, authorEmail: draft.author_email, authorName: draft.author_name, publishedBy: viewer.email,
  });
  await sql`UPDATE drafts SET status = 'approved', review_note = ${note}, reviewed_by = ${viewer.email}, reviewed_at = now() WHERE id = ${draftId}`;
  return { pageId: draft.page_id as string, version };
}

export async function restoreVersion(pageId: string, versionId: string, viewer: Viewer) {
  const [old] = await sql`SELECT number, content FROM versions WHERE id = ${versionId} AND page_id = ${pageId}`;
  if (!old) throw new HttpError(404, "Version not found");
  return publishContent(pageId, old.content as Content, {
    source: "restore", note: `Restored version ${old.number}`, draftId: null, authorEmail: viewer.email, authorName: viewer.name, publishedBy: viewer.email,
  });
}

/** Deletes pages that have been in Trash for more than 30 days (run by the daily job). */
export async function purgeTrash(): Promise<number> {
  const rows = await sql`DELETE FROM pages WHERE deleted_at < now() - interval '30 days' RETURNING id`;
  return rows.length;
}
