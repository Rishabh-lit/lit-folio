import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getRole, getViewer } from "@/lib/auth";
import { findByPath } from "@/lib/serve-page";
import { ReviewApp } from "@/components/review/ReviewApp";
import { lastSeen } from "@/lib/activity";

export default async function ReviewPage({ params }: PageProps<"/review/[client]/[...path]">) {
  const { client, path } = await params;
  const segments = path.map((s) => s.toLowerCase());
  const viewer = await getViewer();
  if (!viewer) redirect(`/sign-in?redirect_url=/review/${client}/${path.join("/")}`);
  const { page, redirect: moved } = await findByPath(client.toLowerCase(), segments);
  if (moved) redirect(`/review${moved}`);
  if (!page) notFound();
  const role = await getRole(viewer, page.id);
  if (!role) {
    return (
      <main className="grid min-h-screen place-items-center p-6">
        <div className="max-w-sm text-center">
          <h1 className="text-lg font-semibold">You don’t have access to this page yet</h1>
          <p className="mt-2 text-sm text-stone-500">
            You’re signed in as <b>{viewer.email}</b>. Ask the page owner to invite this email address.
          </p>
          <Link href="/dashboard" className="mt-4 inline-block text-sm font-medium underline">Go to your dashboard</Link>
        </div>
      </main>
    );
  }
  // Read before the review screen loads (which marks the page as seen) so new comments can be highlighted.
  const since = await lastSeen(viewer.email, page.id);
  return <ReviewApp pageId={page.id} path={page.path} template={page.template} lastSeen={since} />;
}
