import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { headers } from "next/headers";
import { getViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { removeMemberAction } from "../../actions";
import { InviteForm } from "../../forms";
import { TopBar, timeAgo } from "../../ui";

export default async function SharePage({ params }: PageProps<"/dashboard/pages/[id]">) {
  const { id } = await params;
  const viewer = await getViewer();
  if (!viewer) redirect("/sign-in");
  if (!viewer.isAdmin) redirect("/dashboard");
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const [page] = await sql`
    SELECT p.*, c.name AS client_name, c.slug AS client_slug FROM pages p JOIN clients c ON c.id = p.client_id WHERE p.id = ${id}`;
  if (!page) notFound();
  const members = await sql`SELECT * FROM members WHERE page_id = ${id} ORDER BY created_at`;
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;

  return (
    <div className="min-h-screen">
      <TopBar />
      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <Link href="/dashboard" className="text-sm text-stone-500 hover:text-stone-900">← All clients</Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">{page.title}</h1>
        <p className="mt-1 text-sm text-stone-500">{page.client_name}</p>

        <section className="mt-8 rounded-xl border border-stone-200 bg-white p-5">
          <h2 className="font-medium">Links</h2>
          <dl className="mt-3 space-y-3 text-sm">
            <div>
              <dt className="text-stone-500">Live page — anyone with the link can view</dt>
              <dd><a className="font-mono text-sky-700 hover:underline" href={`/${page.client_slug}/${page.slug}`} target="_blank">{origin}/{page.client_slug}/{page.slug}</a></dd>
            </div>
            <div>
              <dt className="text-stone-500">Review link — invited people sign in here to comment or edit</dt>
              <dd><a className="font-mono text-sky-700 hover:underline" href={`/review/${page.client_slug}/${page.slug}`}>{origin}/review/{page.client_slug}/{page.slug}</a></dd>
            </div>
          </dl>
        </section>

        <section className="mt-6 rounded-xl border border-stone-200 bg-white p-5">
          <h2 className="font-medium">People</h2>
          <p className="mt-1 text-sm text-stone-500">
            Invited people get an email to create an account. <b>Can comment</b> lets them leave feedback; <b>can edit content</b> also lets them
            change text, images and links (never the design) and submit changes for your approval.
          </p>
          <div className="mt-4"><InviteForm pageId={page.id} /></div>
          <ul className="mt-5 divide-y divide-stone-100">
            <li className="flex items-center justify-between py-3 text-sm">
              <span>{viewer.email} <span className="text-stone-400">(you)</span></span>
              <span className="text-stone-500">Owner</span>
            </li>
            {members.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <span className="min-w-0 truncate">
                  {m.email} <span className="text-stone-400">· invited {timeAgo(m.created_at)}</span>
                </span>
                <span className="flex items-center gap-3">
                  <span className="text-stone-500">{m.role === "editor" ? "Can edit content" : "Can comment"}</span>
                  <form action={removeMemberAction}>
                    <input type="hidden" name="memberId" value={m.id} />
                    <input type="hidden" name="pageId" value={page.id} />
                    <button className="rounded-md px-2 py-1 text-red-600 hover:bg-red-50">Remove</button>
                  </form>
                </span>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
