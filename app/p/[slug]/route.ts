import { sql } from "@/lib/db";
import { redirectTo } from "@/lib/serve-page";

// Old links (/p/<slug>) from before PageProof's /<client>/<page> addresses — redirect permanently.
export async function GET(request: Request, ctx: RouteContext<"/p/[slug]">) {
  const { slug } = await ctx.params;
  const [row] = await sql`
    SELECT '/' || c.slug || '/' || p.slug AS path FROM pages p JOIN clients c ON c.id = p.client_id
    WHERE p.legacy_slug = ${slug} OR (p.legacy_slug IS NULL AND p.slug = ${slug}) LIMIT 1`;
  if (!row) return new Response("Page not found", { status: 404 });
  return redirectTo(request, row.path);
}
