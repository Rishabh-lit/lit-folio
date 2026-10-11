"use server";

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { copyLiveToTest } from "@/lib/test-data";
import type { Section } from "@/lib/test-data-diff";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export type RefreshResult = { done?: string; changes?: Section[]; at?: string; error?: string };

export async function refreshTestDataAction(): Promise<RefreshResult> {
  const viewer = await getViewer();
  if (!viewer?.isAdmin) return { error: "Only admins can do this" };
  try {
    const { rows, changes } = await copyLiveToTest();
    revalidatePath("/", "layout");
    return {
      done: `Now matches live: ${plural(rows.pages, "page")}, ${plural(rows.comments, "comment")}, ${plural(rows.members + rows.folder_members, "invitation")}, ${plural(rows.team, "team member")}.`,
      changes,
      at: new Date().toISOString(),
    };
  } catch (err) {
    console.error("refresh test data failed", err);
    return { error: err instanceof Error ? err.message : "Refresh failed" };
  }
}
