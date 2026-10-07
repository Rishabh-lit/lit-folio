import { revalidatePath } from "next/cache";
import { pagePath } from "@/lib/serve-page";
import { apiError, requirePageAccess } from "@/lib/auth";
import { restoreVersion } from "@/lib/pages";

// Owner republishes an older version as a new version: body { versionId }
export async function POST(req: Request, ctx: RouteContext<"/api/pages/[id]/restore">) {
  try {
    const { id } = await ctx.params;
    const { viewer, page } = await requirePageAccess(id, "publish");
    const { versionId } = await req.json();
    const version = await restoreVersion(id, versionId, viewer);
    revalidatePath((await pagePath(page.id)) ?? "/");
    return Response.json({ version });
  } catch (err) {
    return apiError(err);
  }
}
