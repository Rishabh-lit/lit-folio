import { sendDailyDigests } from "@/lib/notify";
import { purgeTrash } from "@/lib/pages";

/** Daily job (vercel.json, 03:30 UTC = 9 AM India): summary emails, and emptying Trash older than 30 days. */
export async function GET(req: Request) {
  // Vercel sends "Authorization: Bearer <CRON_SECRET>" when that env var is set; refuse anyone else.
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Unauthorized", { status: 401 });
  const result = await sendDailyDigests(new URL(req.url).origin);
  const purged = await purgeTrash();
  console.log(`daily: ${result.sent} summaries sent (${result.people} people on daily), ${purged} page(s) removed from Trash`);
  return Response.json({ ...result, purged });
}
