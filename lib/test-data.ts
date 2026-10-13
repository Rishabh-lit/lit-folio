import "server-only";
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { describeChanges, type Section } from "./test-data-diff";

/** Every app table, parents before children. A table missing from this list stops the refresh, so new
 *  tables are never silently left out. */
const TABLES = [
  "clients", "folders", "pages", "versions", "drafts", "comments",
  "members", "folder_members", "team", "redirects", "page_seen", "notification_state", "page_status_log",
] as const;

const host = (url: string) => new URL(url.replace(/^postgres(ql)?:/, "http:")).hostname.replace("-pooler", "");

/** The review site (a Vercel preview) is the only place the "Refresh test data" button works. */
export const isTestSite = () => process.env.VERCEL_ENV === "preview";

type Db = NeonQueryFunction<false, false>;
type Snapshot = { test: Db; data: Record<string, string>; rows: Record<string, number>; changes: Section[] };

/** Reads live and test data and describes the differences. Read-only on both databases. */
async function snapshot(): Promise<Snapshot> {
  if (!isTestSite()) throw new Error("Test data can only be refreshed from the review site");
  const liveUrl = process.env.DATABASE_URL;
  const testUrl = process.env.DATABASE_URL_PREVIEW;
  if (!liveUrl || !testUrl) throw new Error("Database settings missing");
  if (host(liveUrl) === host(testUrl)) throw new Error("Test and live databases are the same — refusing");

  const live = neon(liveUrl);
  const test = neon(testUrl);

  const tables = (await test.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`)).map((r) => r.tablename as string);
  const unknown = tables.filter((t) => !(TABLES as readonly string[]).includes(t));
  if (unknown.length) throw new Error(`Refresh doesn't know these tables yet: ${unknown.join(", ")}`);

  // Read everything from live as JSON (one read-only query per table), and the current test data to
  // describe what changes.
  const data: Record<string, string> = {};
  const rows: Record<string, number> = {};
  const before: Record<string, Record<string, unknown>[]> = {};
  const after: Record<string, Record<string, unknown>[]> = {};
  const dump = (t: string) => `SELECT coalesce(json_agg(x), '[]'::json)::text AS rows, count(*)::int AS n FROM ${t} x`;
  for (const t of TABLES) {
    const [[l], [c]] = await Promise.all([live.query(dump(t)), test.query(dump(t))]);
    data[t] = l.rows;
    rows[t] = l.n;
    after[t] = JSON.parse(l.rows);
    before[t] = JSON.parse(c.rows);
  }

  return { test, data, rows, changes: describeChanges(before, after) };
}

/** What a refresh would change on the review site, without changing anything. */
export async function previewLiveToTest(): Promise<{ rows: Record<string, number>; changes: Section[] }> {
  const { rows, changes } = await snapshot();
  return { rows, changes };
}

/** Replaces all data in the test database (Neon dev) with a copy of the live database.
 *  Reads only from live (DATABASE_URL); writes only to test (DATABASE_URL_PREVIEW). */
export async function copyLiveToTest(): Promise<{ rows: Record<string, number>; changes: Section[] }> {
  const { test, data, rows, changes } = await snapshot();
  // Replace the test data in one transaction: all or nothing.
  await test.transaction([
    test.query(`TRUNCATE ${TABLES.join(", ")} CASCADE`),
    ...TABLES.map((t) => test.query(`INSERT INTO ${t} SELECT * FROM json_populate_recordset(NULL::${t}, $1::json)`, [data[t]])),
  ]);
  return { rows, changes };
}
