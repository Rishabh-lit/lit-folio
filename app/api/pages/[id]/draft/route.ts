import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { notifyInstant, originOf } from "@/lib/notify";
import { pagePath } from "@/lib/serve-page";
import { apiError, can, HttpError, requirePageAccess } from "@/lib/auth";
import { getOpenDraft, reviewDraft, saveDraft, setMyDraftStatus } from "@/lib/pages";

// Autosave the viewer's draft: body { changes }
export async function PUT(req: Request, ctx: RouteContext<"/api/pages/[id]/draft">) {
  try {
    const { id } = await ctx.params;
    const { viewer } = await requirePageAccess(id, "edit");
    const { changes } = await req.json();
    return Response.json({ draft: await saveDraft(id, viewer, changes) });
  } catch (err) {
    return apiError(err);
  }
}

// body { action: "submit" | "withdraw" | "discard" | "publish", note? }
export async function POST(req: Request, ctx: RouteContext<"/api/pages/[id]/draft">) {
  try {
    const { id } = await ctx.params;
    const { viewer, role, page } = await requirePageAccess(id, "edit");
    const { action, note } = await req.json();
    if (action === "publish") {
      if (!can.publish(role)) throw new HttpError(403, "Only the owner can publish");
      const draft = await getOpenDraft(id, viewer.email);
      if (!draft) throw new HttpError(404, "No draft to publish");
      const result = await reviewDraft(draft.id, viewer, "approve", note || null);
      revalidatePath((await pagePath(page.id)) ?? "/");
      const origin = originOf(req);
      after(() => notifyInstant({ pageId: id, kind: "published", actorEmail: viewer.email, actorName: viewer.name, text: note || null, origin }));
      return Response.json(result);
    }
    if (!["submit", "withdraw", "discard"].includes(action)) throw new HttpError(400, "Unknown action");
    const updated = await setMyDraftStatus(id, viewer, action);
    if (action === "submit") {
      const origin = originOf(req);
      after(() => notifyInstant({ pageId: id, kind: "submitted", actorEmail: viewer.email, actorName: viewer.name, origin }));
    }
    return Response.json({ draft: updated });
  } catch (err) {
    return apiError(err);
  }
}
