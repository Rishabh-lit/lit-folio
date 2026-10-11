import { sendDailyDigests } from "@/lib/notify";

/** Daily summary emails. Vercel Cron calls this once a day (vercel.json, 03:30 UTC = 9 AM India). */
export async function GET(req: Request) {
  // Vercel sends "Authorization: Bearer <CRON_SECRET>" when that env var is set; refuse anyone else.
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Unauthorized", { status: 401 });
  const result = await sendDailyDigests(new URL(req.url).origin);
  console.log(`digest: ${result.sent} summaries sent (${result.people} people on daily)`);
  return Response.json(result);
}
