import "server-only";
import { sql } from "./db";
import { getRole, getViewer, can } from "./auth";
import { renderPage } from "./render";
import { applyChanges, type Changes, type Content } from "./content-model";
import { getMyDraft } from "./pages";


/** Full address of a page: "/<client>/<folder>/<subfolder>/<page>" (folders only when it has some). */
export async function pagePath(pageId: string): Promise<string | null> {
  const [row] = await sql`
    WITH RECURSIVE chain AS (
      SELECT f.id, f.parent_id, f.slug, 0 AS depth FROM pages p JOIN folders f ON f.id = p.folder_id WHERE p.id = ${pageId}
      UNION ALL
      SELECT f.id, f.parent_id, f.slug, chain.depth + 1 FROM folders f JOIN chain ON f.id = chain.parent_id
    )
    SELECT c.slug AS client, p.slug AS page,
      (SELECT string_agg(slug, '/' ORDER BY depth DESC) FROM chain) AS folders
    FROM pages p JOIN clients c ON c.id = p.client_id WHERE p.id = ${pageId}`;
  if (!row) return null;
  return `/${row.client}${row.folders ? `/${row.folders}` : ""}/${row.page}`;
}

/**
 * Resolves a public address to a page. The last segment is the page's URL name (unique per client),
 * so short links (/client/page) and stale folder paths still find it; `redirect` is then the page's
 * current address. Old client/page names left by renames are looked up in the redirects table.
 */
/** Addresses for many pages at once: id -> /client/folder/…/page */
export async function pagePaths(pageIds: string[]): Promise<Map<string, string>> {
  if (!pageIds.length) return new Map();
  const rows = await sql`
    WITH RECURSIVE chain AS (
      SELECT p.id AS page_id, f.id, f.parent_id, f.slug, 0 AS depth FROM pages p JOIN folders f ON f.id = p.folder_id WHERE p.id = ANY(${pageIds})
      UNION ALL
      SELECT chain.page_id, f.id, f.parent_id, f.slug, chain.depth + 1 FROM folders f JOIN chain ON f.id = chain.parent_id
    )
    SELECT p.id, c.slug AS client, p.slug AS page,
      (SELECT string_agg(slug, '/' ORDER BY depth DESC) FROM chain WHERE chain.page_id = p.id) AS folders
    FROM pages p JOIN clients c ON c.id = p.client_id WHERE p.id = ANY(${pageIds})`;
  return new Map(rows.map((r) => [r.id as string, `/${r.client}${r.folders ? `/${r.folders}` : ""}/${r.page}`]));
}

export async function findByPath(clientSlug: string, segments: string[]) {
  const requested = `/${[clientSlug, ...segments].join("/")}`.toLowerCase();
  const pageSlug = segments[segments.length - 1];
  const [page] = await sql`
    SELECT p.id, p.template, p.slug, c.slug AS client_slug FROM pages p JOIN clients c ON c.id = p.client_id
    WHERE c.slug = ${clientSlug} AND p.slug = ${pageSlug} AND p.deleted_at IS NULL`;
  if (page) {
    const path = (await pagePath(page.id))!;
    return {
      page: { ...(page as { id: string; template: string; slug: string; client_slug: string }), path },
      redirect: path === requested ? null : path,
    };
  }
  const [moved] = await sql`
    SELECT r.page_id FROM redirects r JOIN pages p ON p.id = r.page_id AND p.deleted_at IS NULL
    WHERE r.client_slug = ${clientSlug} AND r.page_slug = ${pageSlug}`;
  return { page: null, redirect: moved ? await pagePath(moved.page_id) : null };
}

// Renders a page for its public address:
//   ?               -> published version (public)
//   ?draft=mine     -> published + the viewer's own draft (editors)
//   ?draft=<id>     -> published + a submitted draft (owner, or its author)
//   ?version=<n>    -> an older version (members)
export async function servePage(request: Request, page: { id: string; template: string }) {
  const url = new URL(request.url);
  const draftParam = url.searchParams.get("draft");
  const versionParam = url.searchParams.get("version");
  const isPreview = Boolean(draftParam || versionParam);
  if (draftParam && draftParam !== "mine" && !/^[0-9a-f-]{36}$/i.test(draftParam)) return new Response("Bad draft id", { status: 400 });
  if (versionParam && !/^\d+$/.test(versionParam)) return new Response("Bad version", { status: 400 });

  const [published] = await sql`SELECT v.content FROM pages p JOIN versions v ON v.id = p.published_version_id WHERE p.id = ${page.id}`;
  if (!published) return new Response("Page not found", { status: 404 });
  let content = published.content as Content;

  if (isPreview) {
    const viewer = await getViewer();
    const role = await getRole(viewer, page.id);
    if (!viewer || !can.comment(role)) return new Response("Not allowed", { status: 403 });

    if (versionParam) {
      const [v] = await sql`SELECT content FROM versions WHERE page_id = ${page.id} AND number = ${Number(versionParam)}`;
      if (!v) return new Response("Version not found", { status: 404 });
      content = v.content as Content;
    } else if (draftParam === "mine") {
      const draft = await getMyDraft(page.id, viewer.email);
      if (draft) content = applyChanges(content, draft.changes as Changes);
    } else {
      const [draft] = await sql`SELECT author_email, changes FROM drafts WHERE id = ${draftParam} AND page_id = ${page.id}`;
      if (!draft) return new Response("Draft not found", { status: 404 });
      if (!can.publish(role) && draft.author_email !== viewer.email) return new Response("Not allowed", { status: 403 });
      content = applyChanges(content, draft.changes as Changes);
    }
  }

  const html = renderPage(page.template, content);
  if (!html) return new Response("Template missing", { status: 500 });

  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": isPreview ? "private, no-store" : "public, s-maxage=10, stale-while-revalidate=60",
      ...(isPreview ? { "X-Robots-Tag": "noindex" } : {}),
    },
  });
}

/** Permanent redirect that keeps the query string (?draft=…, ?version=…). */
export function redirectTo(request: Request, path: string) {
  const url = new URL(request.url);
  return Response.redirect(new URL(path + url.search, url), 308);
}
