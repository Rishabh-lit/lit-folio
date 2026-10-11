"use server";

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { copyLiveToTest } from "@/lib/test-data";
import type { Section } from "@/lib/test-data-diff";

export type RefreshResult = { done?: string; changes?: Section[]; at?: string; error?: string };

export async function refreshTestDataAction(): Promise<RefreshResult> {
  const viewer = await getViewer();
  if (!viewer?.isAdmin) return { error: "Only admins can do this" };
  try {
    const { rows, changes } = await copyLiveToTest();
    revalidatePath("/", "layout");
    return {
      done: `Now matches live: ${rows.pages} pages, ${rows.comments} comments, ${rows.members + rows.folder_members} invitations, ${rows.team} team members.`,
      changes,
      at: new Date().toISOString(),
    };
  } catch (err) {
    console.error("refresh test data failed", err);
    return { error: err instanceof Error ? err.message : "Refresh failed" };
  }
}
