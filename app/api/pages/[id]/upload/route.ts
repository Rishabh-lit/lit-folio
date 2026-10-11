import { put } from "@vercel/blob";
import { apiError, HttpError, requirePageAccess } from "@/lib/auth";
import { pagePath } from "@/lib/serve-page";

const TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"];

// Image upload for editors (multipart field "file"). Returns the public Blob URL.
export async function POST(req: Request, ctx: RouteContext<"/api/pages/[id]/upload">) {
  try {
    const { id } = await ctx.params;
    const { page } = await requirePageAccess(id, "edit");
    const file = (await req.formData()).get("file");
    if (!(file instanceof File)) throw new HttpError(400, "No file uploaded");
    if (!TYPES.includes(file.type)) throw new HttpError(400, "Please upload a JPG, PNG, WebP, GIF or AVIF image");
    if (file.size > 4 * 1024 * 1024) throw new HttpError(413, "Images must be under 4 MB");
    const name = file.name.toLowerCase().replace(/[^a-z0-9.]+/g, "-");
    const blob = await put(`pages${(await pagePath(page.id)) ?? `/${page.slug}`}/${name}`, file, { access: "public", addRandomSuffix: true, contentType: file.type });
    return Response.json({ url: blob.url });
  } catch (err) {
    return apiError(err);
  }
}
