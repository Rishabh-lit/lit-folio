import { notFound, redirect } from "next/navigation";
import { sql } from "@/lib/db";

// A single segment here can only be an old review link (/review/<slug>) from before PageProof's
// /<client>/<page> addresses — redirect it.
export default async function LegacyReview({ params }: PageProps<"/review/[client]">) {
  const { client: slug } = await params;
  const [row] = await sql`
    SELECT c.slug AS client, p.slug AS page FROM pages p JOIN clients c ON c.id = p.client_id
    WHERE p.legacy_slug = ${slug} OR (p.legacy_slug IS NULL AND p.slug = ${slug}) LIMIT 1`;
  if (!row) notFound();
  redirect(`/review/${row.client}/${row.page}`);
}
