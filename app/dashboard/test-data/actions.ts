"use server";

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { copyLiveToTest } from "@/lib/test-data";

export async function refreshTestDataAction(): Promise<{ done?: string; error?: string }> {
  const viewer = await getViewer();
  if (!viewer?.isAdmin) return { error: "Only admins can do this" };
  try {
    const { rows } = await copyLiveToTest();
    revalidatePath("/", "layout");
    return { done: `Copied ${rows.pages} pages, ${rows.comments} comments, ${rows.members + rows.folder_members} invitations and ${rows.team} team members from live.` };
  } catch (err) {
    console.error("refresh test data failed", err);
    return { error: err instanceof Error ? err.message : "Refresh failed" };
  }
}
