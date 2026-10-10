// Creates/updates the database schema. Safe to run repeatedly (runs on every build).
import { neon } from "@neondatabase/serverless";

// Vercel previews migrate the Neon dev branch (DATABASE_URL_PREVIEW), never the live database.
const isPreview = process.env.VERCEL_ENV === "preview";
if (isPreview && !process.env.DATABASE_URL_PREVIEW) {
  console.error("migrate: preview build without DATABASE_URL_PREVIEW — refusing to touch the live database");
  process.exit(1);
}
const url = isPreview ? process.env.DATABASE_URL_PREVIEW : process.env.DATABASE_URL;
if (!url) {
  console.log("migrate: DATABASE_URL not set, skipping");
  process.exit(0);
}
// Only touch the live database from a real Vercel build. Locally, migrate the `dev` branch
// explicitly (DATABASE_ENV=dev), so a local `npm run build` can never change live data.
if (!process.env.VERCEL && process.env.DATABASE_ENV !== "dev") {
  console.log("migrate: skipped (local build without DATABASE_ENV=dev). Use `npm run migrate:dev` for the dev branch.");
  process.exit(0);
}
const sql = neon(url);
// Log which database this run targets (Neon endpoint id only — no credentials).
const endpoint = (url.match(/@([^./]+)/)?.[1] ?? "unknown").replace(/-pooler$/, "");
console.log(`migrate: target ${isPreview ? "PREVIEW → dev branch" : process.env.VERCEL ? "PRODUCTION → live" : "local → dev branch"} (endpoint ${endpoint})`);

const statements = [
  `CREATE TABLE IF NOT EXISTS clients (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS pages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id uuid NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    slug text NOT NULL UNIQUE,
    title text NOT NULL,
    template text NOT NULL,
    published_version_id uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS members (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    page_id uuid NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
    email text NOT NULL,
    role text NOT NULL CHECK (role IN ('editor', 'commenter')),
    invited_by text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (page_id, email)
  )`,
  `CREATE TABLE IF NOT EXISTS versions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    page_id uuid NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
    number int NOT NULL,
    content jsonb NOT NULL,
    source text NOT NULL CHECK (source IN ('import', 'draft', 'restore')),
    note text,
    draft_id uuid,
    author_email text NOT NULL,
    author_name text NOT NULL,
    published_by text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (page_id, number)
  )`,
  `CREATE TABLE IF NOT EXISTS drafts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    page_id uuid NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
    author_email text NOT NULL,
    author_name text NOT NULL,
    base_version_id uuid NOT NULL,
    changes jsonb NOT NULL DEFAULT '{"fields":{},"lists":{}}',
    status text NOT NULL CHECK (status IN ('editing', 'submitted', 'approved', 'rejected')),
    review_note text,
    reviewed_by text,
    submitted_at timestamptz,
    reviewed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  // One open (editing/submitted) draft per person per page.
  `CREATE UNIQUE INDEX IF NOT EXISTS drafts_one_open ON drafts (page_id, author_email) WHERE status IN ('editing', 'submitted')`,
  `CREATE TABLE IF NOT EXISTS comments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    page_id uuid NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
    parent_id uuid REFERENCES comments(id) ON DELETE CASCADE,
    author_email text NOT NULL,
    author_name text NOT NULL,
    body text NOT NULL,
    anchor jsonb,
    version_number int,
    resolved boolean NOT NULL DEFAULT false,
    resolved_by text,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS comments_page ON comments (page_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS versions_page ON versions (page_id, number DESC)`,
  // Folders organise a client's pages (WordPress site, funnel, Shopify store…) and can nest.
  `CREATE TABLE IF NOT EXISTS folders (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id uuid NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    parent_id uuid REFERENCES folders(id) ON DELETE CASCADE,
    name text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS folders_client ON folders (client_id)`,
  `ALTER TABLE pages ADD COLUMN IF NOT EXISTS folder_id uuid REFERENCES folders(id) ON DELETE SET NULL`,
  // Older page titles were stored with HTML entities from the template <title>.
  `UPDATE pages SET title = replace(title, '&amp;', '&') WHERE title LIKE '%&amp;%'`,
];

for (const statement of statements) await sql.query(statement);
console.log(`migrate: schema up to date (${statements.length} statements)`);
