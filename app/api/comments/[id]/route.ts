import { sql } from "@/lib/db";
import { apiError, can, HttpError, requirePageAccess } from "@/lib/auth";

async function load(id: string) {
  const [comment] = await sql`SELECT * FROM comments WHERE id = ${id}`;
  if (!comment) throw new HttpError(404, "Comment not found");
  const access = await requirePageAccess(comment.page_id, "comment");
  return { comment, ...access };
}

// Resolve / reopen a thread: body { resolved }. Anyone with access to the page can do this.
export async function PATCH(req: Request, ctx: RouteContext<"/api/comments/[id]">) {
  try {
    const { id } = await ctx.params;
    const { comment, viewer } = await load(id);
    if (comment.parent_id) throw new HttpError(400, "Resolve the thread, not a reply");
    const { resolved } = await req.json();
    const [row] = await sql`
      UPDATE comments SET resolved = ${Boolean(resolved)}, resolved_by = ${resolved ? viewer.email : null} WHERE id = ${id} RETURNING *`;
    return Response.json({ comment: row });
  } catch (err) {
    return apiError(err);
  }
}

// Delete: author or owner.
export async function DELETE(_req: Request, ctx: RouteContext<"/api/comments/[id]">) {
  try {
    const { id } = await ctx.params;
    const { comment, viewer, role } = await load(id);
    if (!can.publish(role) && comment.author_email !== viewer.email) throw new HttpError(403, "You can only delete your own comments");
    await sql`DELETE FROM comments WHERE id = ${id}`;
    return Response.json({ ok: true });
  } catch (err) {
    return apiError(err);
  }
}
