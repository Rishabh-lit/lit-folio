import { sql } from "@/lib/db";
import { pagePath, redirectTo } from "@/lib/serve-page";

// Old links (/p/<slug>) from before the /<client>/<page> addresses — redirect to the current address.
export async function GET(request: Request, ctx: RouteContext<"/p/[slug]">) {
  const { slug } = await ctx.params;
  const [row] = await sql`SELECT id FROM pages WHERE (legacy_slug = ${slug} OR (legacy_slug IS NULL AND slug = ${slug})) AND deleted_at IS NULL LIMIT 1`;
  const path = row ? await pagePath(row.id) : null;
  if (!path) return new Response("Page not found", { status: 404 });
  return redirectTo(request, path);
}
