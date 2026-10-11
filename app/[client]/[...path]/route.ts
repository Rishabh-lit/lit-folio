import { findByPath, redirectTo, servePage } from "@/lib/serve-page";

// Public page addresses: /<client>/<page> or /<client>/<folder>/<subfolder>/<page>.
// Short links and old addresses (renamed/moved pages, folders, clients) redirect to the current one.
export async function GET(request: Request, ctx: RouteContext<"/[client]/[...path]">) {
  const { client, path } = await ctx.params;
  const { page, redirect } = await findByPath(client.toLowerCase(), path.map((s) => s.toLowerCase()));
  if (redirect) return redirectTo(request, redirect);
  if (page) return servePage(request, page);
  return new Response("Page not found", { status: 404 });
}
