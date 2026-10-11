import { sql } from "@/lib/db";
import { apiError, HttpError, requirePageAccess } from "@/lib/auth";
import { after } from "next/server";
import { getPublished } from "@/lib/pages";
import { notifyInstant, originOf } from "@/lib/notify";

// New comment or reply: body { body, anchor?, parentId? }
export async function POST(req: Request, ctx: RouteContext<"/api/pages/[id]/comments">) {
  try {
    const { id } = await ctx.params;
    const { viewer } = await requirePageAccess(id, "comment");
    const { body, anchor, parentId } = await req.json();
    const text = String(body ?? "").trim().slice(0, 4000);
    if (!text) throw new HttpError(400, "Comment can't be empty");
    if (parentId) {
      const [parent] = await sql`SELECT id FROM comments WHERE id = ${parentId} AND page_id = ${id} AND parent_id IS NULL`;
      if (!parent) throw new HttpError(404, "Thread not found");
    }
    const cleanAnchor = !parentId && anchor && typeof anchor.selector === "string"
      ? {
          selector: anchor.selector.slice(0, 500),
          key: typeof anchor.key === "string" ? anchor.key.slice(0, 200) : null,
          x: clamp01(anchor.x),
          y: clamp01(anchor.y),
          viewport: ["desktop", "laptop", "tablet", "mobile"].includes(anchor.viewport) ? anchor.viewport : "desktop",
          text: typeof anchor.text === "string" ? anchor.text.slice(0, 140) : "",
          ...(typeof anchor.quote === "string" && anchor.quote.trim()
            ? { quote: anchor.quote.slice(0, 1000), quoteOffset: Math.max(0, Math.floor(Number(anchor.quoteOffset) || 0)) }
            : {}),
        }
      : null;
    const { number } = await getPublished(id);
    const [comment] = await sql`
      INSERT INTO comments (page_id, parent_id, author_email, author_name, body, anchor, version_number)
      VALUES (${id}, ${parentId ?? null}, ${viewer.email}, ${viewer.name}, ${text}, ${cleanAnchor ? JSON.stringify(cleanAnchor) : null}, ${number})
      RETURNING *`;
    const origin = originOf(req);
    after(() => notifyInstant({ pageId: id, kind: parentId ? "reply" : "comment", actorEmail: viewer.email, actorName: viewer.name, text, origin }));
    return Response.json({ comment });
  } catch (err) {
    return apiError(err);
  }
}

function clamp01(n: unknown) {
  const v = Number(n);
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.5;
}
