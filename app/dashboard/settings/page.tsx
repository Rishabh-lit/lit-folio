import Link from "next/link";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth";
import { getPrefs } from "@/lib/activity";
import { TopBar } from "../ui";
import { SettingsForm, TestEmailButton } from "./SettingsForm";
import { DesktopSettings } from "./DesktopSettings";

/** Each person's own notification settings (clients, team and admins alike). */
export default async function SettingsPage() {
  const viewer = await getViewer();
  if (!viewer) redirect("/sign-in");
  const prefs = await getPrefs(viewer.email);
  return (
    <div className="min-h-screen">
      <TopBar />
      <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
        <Link href="/dashboard" className="text-sm text-stone-500 hover:text-stone-900">← Dashboard</Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Notification settings</h1>
        <p className="mt-1 text-sm text-stone-500">For <b>{viewer.email}</b>. Only you see and change these.</p>
        <div className="mt-6"><SettingsForm prefs={prefs} /></div>
        <div className="mt-6"><DesktopSettings /></div>
        <div className="mt-6"><TestEmailButton email={viewer.email} /></div>
      </main>
    </div>
  );
}
