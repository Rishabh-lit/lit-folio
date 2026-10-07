import "server-only";
import { neon } from "@neondatabase/serverless";

let client: ReturnType<typeof neon> | null = null;

/** Tagged-template SQL against Neon Postgres: `await sql\`select * from pages where id = ${id}\`` */
export function sql(strings: TemplateStringsArray, ...values: unknown[]) {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set. Connect the Neon integration and run `vercel env pull`.");
  client ??= neon(process.env.DATABASE_URL);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- rows are untyped Postgres records
  return client(strings, ...values) as Promise<Record<string, any>[]>;
}
