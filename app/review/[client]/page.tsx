import { notFound, redirect } from "next/navigation";
import { sql } from "@/lib/db";
import { pagePath } from "@/lib/serve-page";

// A single segment here can only be an old review link (/review/<slug>) from before the
// /<client>/<page> addresses — redirect it to the page's current review address.
export default async function LegacyReview({ params }: PageProps<"/review/[client]">) {
  const { client: slug } = await params;
  const [row] = await sql`SELECT id FROM pages WHERE (legacy_slug = ${slug} OR (legacy_slug IS NULL AND slug = ${slug})) AND deleted_at IS NULL LIMIT 1`;
  const path = row ? await pagePath(row.id) : null;
  if (!path) notFound();
  redirect(`/review${path}`);
}
