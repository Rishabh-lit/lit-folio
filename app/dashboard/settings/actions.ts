"use server";

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { headers } from "next/headers";
import { savePrefs } from "@/lib/activity";
import { layout, sendEmails } from "@/lib/email";

export async function saveNotificationSettings(_prev: { saved?: boolean; error?: string } | undefined, formData: FormData) {
  const viewer = await getViewer();
  if (!viewer) return { error: "Please sign in again" };
  const mode = String(formData.get("emailMode"));
  await savePrefs(viewer.email, {
    popups: formData.get("popups") === "on",
    sound: formData.get("sound") === "on",
    emailMode: mode === "daily" || mode === "off" ? mode : "instant",
  });
  revalidatePath("/dashboard/settings");
  return { saved: true };
}

/** Sends a sample notification to the signed-in person's own address. */
export async function sendTestEmail(): Promise<{ sent?: boolean; error?: string }> {
  const viewer = await getViewer();
  if (!viewer) return { error: "Please sign in again" };
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const subject = "Lit Folio test email";
  const { html, text } = layout({
    heading: "Your Lit Folio notifications work",
    lines: ["This is a test. Real notifications look like this, with a button to open the page."],
    button: { label: "Open Lit Folio", href: `${origin}/dashboard` },
    origin,
  });
  const problem = await sendEmails([{ to: viewer.email, subject, html, text }]);
  return problem ? { error: problem } : { sent: true };
}
