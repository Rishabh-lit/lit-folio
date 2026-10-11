import Link from "next/link";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth";
import { isTestSite } from "@/lib/test-data";
import { TopBar } from "../ui";
import { RefreshButton } from "./RefreshButton";

/** Review site only: copy live data into the test database. */
export default async function TestDataPage() {
  const viewer = await getViewer();
  if (!viewer) redirect("/sign-in");
  if (!viewer.isAdmin || !isTestSite()) redirect("/dashboard");
  return (
    <div className="min-h-screen">
      <TopBar />
      <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
        <Link href="/dashboard" className="text-sm text-stone-500 hover:text-stone-900">← Dashboard</Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Test data</h1>
        <p className="mt-1 text-sm text-stone-500">
          This is the <b>review site</b>. It uses its own test database, so trying things here never touches live.
        </p>
        <section className="mt-6 space-y-3 rounded-xl border border-stone-200 bg-white p-5 text-sm">
          <h2 className="font-medium">Refresh from live</h2>
          <ul className="list-disc space-y-1 pl-5 text-stone-600">
            <li>Copies everything from live: clients, folders, pages, versions, comments, drafts, client access and team.</li>
            <li>Replaces all test data — anything you tried only on the review site is lost.</li>
            <li>Live is only read, never changed. Uploaded images are shared, so nothing is lost there.</li>
          </ul>
          <RefreshButton />
        </section>
      </main>
    </div>
  );
}
