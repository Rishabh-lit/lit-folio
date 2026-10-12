import { sql } from "@/lib/db";
import { apiError, can, requirePageAccess } from "@/lib/auth";
import { getMyDraft, getPublished } from "@/lib/pages";
import { pagePath } from "@/lib/serve-page";
import { getPrefs, markPageSeen } from "@/lib/activity";
import { getTemplate } from "@/lib/render";

export async function GET(_req: Request, ctx: RouteContext<"/api/pages/[id]/state">) {
  try {
    const { id } = await ctx.params;
    const { viewer, role, page } = await requirePageAccess(id);
    // Opening (and polling) the review screen counts as having seen the page's activity.
    const [path, published, myDraft, versions, comments] = await Promise.all([
      pagePath(id),
      getPublished(id),
      can.edit(role) ? getMyDraft(id, viewer.email) : null,
      sql`SELECT id, number, source, note, author_name, author_email, published_by, created_at, content
          FROM versions WHERE page_id = ${id} ORDER BY number DESC LIMIT 100`,
      sql`SELECT id, parent_id, author_email, author_name, body, anchor, version_number, resolved, resolved_by, created_at
          FROM comments WHERE page_id = ${id} ORDER BY created_at ASC`,
      markPageSeen(viewer.email, id),
    ]);
    const { popups, sound } = await getPrefs(viewer.email);
    const submitted = can.publish(role)
      ? await sql`SELECT d.id, d.author_email, d.author_name, d.changes, d.submitted_at, d.base_version_id, v.content AS base_content
                  FROM drafts d JOIN versions v ON v.id = d.base_version_id
                  WHERE d.page_id = ${id} AND d.status = 'submitted' AND d.author_email <> ${viewer.email}
                  ORDER BY d.submitted_at ASC`
      : [];
    return Response.json({
      page: { id: page.id, slug: page.slug, title: page.title, path, template: page.template },
      imageSizes: getTemplate(page.template)?.imgs ?? {},
      viewer: { email: viewer.email, name: viewer.name, popups, sound },
      role,
      published,
      myDraft,
      submitted,
      versions,
      comments,
    });
  } catch (err) {
    return apiError(err);
  }
}
