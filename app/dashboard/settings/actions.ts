"use server";

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { savePrefs } from "@/lib/activity";

export async function saveNotificationSettings(_prev: { saved?: boolean; error?: string } | undefined, formData: FormData) {
  const viewer = await getViewer();
  if (!viewer) return { error: "Please sign in again" };
  const mode = String(formData.get("emailMode"));
  await savePrefs(viewer.email, {
    popups: formData.get("popups") === "on",
    emailMode: mode === "daily" || mode === "off" ? mode : "instant",
  });
  revalidatePath("/dashboard/settings");
  return { saved: true };
}
