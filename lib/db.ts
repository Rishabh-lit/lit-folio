import "server-only";
import { neon } from "@neondatabase/serverless";

let client: ReturnType<typeof neon> | null = null;

/** Tagged-template SQL against Neon Postgres: `await sql\`select * from pages where id = ${id}\`` */
/** Live database in production; the Neon `dev` branch for Vercel previews and local development. */
function databaseUrl() {
  if (process.env.VERCEL_ENV === "preview") {
    // Previews must never touch live data: no fallback to DATABASE_URL.
    if (!process.env.DATABASE_URL_PREVIEW) throw new Error("Preview deployment without DATABASE_URL_PREVIEW (the Neon dev branch). Refusing to use the live database.");
    return process.env.DATABASE_URL_PREVIEW;
  }
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set. Connect the Neon integration and run `vercel env pull`.");
  return process.env.DATABASE_URL;
}

export function sql(strings: TemplateStringsArray, ...values: unknown[]) {
  const url = databaseUrl();
  // Safety lock: local development must use the Neon `dev` branch (set in .env.development.local),
  // never the live database.
  if (process.env.NODE_ENV === "development" && process.env.DATABASE_ENV !== "dev") {
    throw new Error(
      "Local development is pointed at the LIVE database. Create .env.development.local with the Neon `dev` branch " +
        "(DATABASE_URL=… and DATABASE_ENV=dev) — see README › Local database."
    );
  }
  client ??= neon(url);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- rows are untyped Postgres records
  return client(strings, ...values) as Promise<Record<string, any>[]>;
}
