import { apiError, getViewer, HttpError } from "@/lib/auth";
import { getActivity, getPrefs, markAllRead } from "@/lib/activity";

/** The bell: recent activity by other people on pages you can open. */
export async function GET() {
  try {
    const viewer = await getViewer();
    if (!viewer) throw new HttpError(401, "Sign in required");
    const [items, prefs] = await Promise.all([getActivity(viewer), getPrefs(viewer.email)]);
    return Response.json({ items, unread: items.filter((i) => i.unread).length, popups: prefs.popups, sound: prefs.sound }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return apiError(err);
  }
}

/** "Mark all as read". */
export async function POST() {
  try {
    const viewer = await getViewer();
    if (!viewer) throw new HttpError(401, "Sign in required");
    await markAllRead(viewer.email);
    return Response.json({ ok: true });
  } catch (err) {
    return apiError(err);
  }
}
