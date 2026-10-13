import { getViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { renderPage } from "@/lib/render";
import type { Content } from "@/lib/content-model";

// A banner across the top so a preview of a deleted page is never mistaken for the live site.
const BANNER = `<style>
body::before { content: "In Trash — preview for admins only. The public link is off until you restore it."; position: fixed; inset: 0 0 auto 0; z-index: 2147483647;
  padding: 8px 16px; background: #b91c1c; color: #fff; font: 600 13px/1.4 system-ui, sans-serif; text-align: center; box-shadow: 0 2px 8px rgba(0,0,0,.2); }
html { scroll-padding-top: 40px; } body { margin-top: 36px !important; }
</style>`;

/** Shows a page that's in Trash as it last looked live (admins only, never cached or indexed). */
export async function GET(_req: Request, ctx: RouteContext<"/dashboard/trash/[id]/preview">) {
  const { id } = await ctx.params;
  const viewer = await getViewer();
  if (!viewer?.isAdmin) return new Response("Not allowed", { status: 403 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const [row] = await sql`
    SELECT p.template, v.content FROM pages p JOIN versions v ON v.id = p.published_version_id
    WHERE p.id = ${id} AND p.deleted_at IS NOT NULL`;
  if (!row) return new Response("This page isn't in Trash", { status: 404 });
  const html = renderPage(row.template, row.content as Content, { inject: BANNER });
  if (!html) return new Response("Design not found", { status: 404 });
  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" },
  });
}
