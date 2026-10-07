import { sql } from "@/lib/db";
import { getRole, getViewer, can } from "@/lib/auth";
import { renderPage } from "@/lib/render";
import { applyChanges, type Changes, type Content } from "@/lib/content-model";
import { getMyDraft } from "@/lib/pages";

// GET /p/<slug>                 -> published version (public)
// GET /p/<slug>?draft=mine      -> published + the viewer's own draft (editors)
// GET /p/<slug>?draft=<id>      -> published + a submitted draft (owner, or its author)
// GET /p/<slug>?version=<n>     -> an older version (members)
export async function GET(request: Request, ctx: RouteContext<"/p/[slug]">) {
  const { slug } = await ctx.params;
  const url = new URL(request.url);
  const draftParam = url.searchParams.get("draft");
  const versionParam = url.searchParams.get("version");

  const [page] = await sql`
    SELECT p.id, p.template, v.content FROM pages p JOIN versions v ON v.id = p.published_version_id WHERE p.slug = ${slug}`;
  if (!page) return new Response("Page not found", { status: 404 });

  let content = page.content as Content;
  const isPreview = Boolean(draftParam || versionParam);
  if (draftParam && draftParam !== "mine" && !/^[0-9a-f-]{36}$/i.test(draftParam)) return new Response("Bad draft id", { status: 400 });
  if (versionParam && !/^\d+$/.test(versionParam)) return new Response("Bad version", { status: 400 });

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
