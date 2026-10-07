import { revalidatePath } from "next/cache";
import { pagePath } from "@/lib/serve-page";
import { sql } from "@/lib/db";
import { apiError, HttpError, requirePageAccess } from "@/lib/auth";
import { reviewDraft } from "@/lib/pages";

// Owner approves (publishes) or rejects a submitted draft: body { decision: "approve" | "reject", note? }
export async function POST(req: Request, ctx: RouteContext<"/api/drafts/[id]/review">) {
  try {
    const { id } = await ctx.params;
    const [draft] = await sql`SELECT page_id FROM drafts WHERE id = ${id}`;
    if (!draft) throw new HttpError(404, "Draft not found");
    const { viewer, page } = await requirePageAccess(draft.page_id, "publish");
    const { decision, note } = await req.json();
    if (decision !== "approve" && decision !== "reject") throw new HttpError(400, "Unknown decision");
    const result = await reviewDraft(id, viewer, decision, typeof note === "string" && note.trim() ? note.trim().slice(0, 1000) : null);
    if (decision === "approve") revalidatePath((await pagePath(page.id)) ?? "/");
    return Response.json(result);
  } catch (err) {
    return apiError(err);
  }
}
