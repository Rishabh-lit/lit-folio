import { findByPath, redirectTo, servePage } from "@/lib/serve-page";

// The public page address: /<client>/<page>. Old addresses left by renames/moves redirect here.
export async function GET(request: Request, ctx: RouteContext<"/[client]/[page]">) {
  const { client, page: pageSlug } = await ctx.params;
  const { page, redirect } = await findByPath(client.toLowerCase(), pageSlug.toLowerCase());
  if (page) return servePage(request, page);
  if (redirect) return redirectTo(request, redirect);
  return new Response("Page not found", { status: 404 });
}
