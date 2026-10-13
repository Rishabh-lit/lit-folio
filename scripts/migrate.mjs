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
  // Folder and client sharing: access to every page in a folder (and its subfolders), including
  // pages added later. folder_id NULL means the whole client.
  `CREATE TABLE IF NOT EXISTS folder_members (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id uuid NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    folder_id uuid REFERENCES folders(id) ON DELETE CASCADE,
    email text NOT NULL,
    role text NOT NULL CHECK (role IN ('editor', 'commenter')),
    invited_by text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS folder_members_unique ON folder_members (client_id, folder_id, email) NULLS NOT DISTINCT`,
  `CREATE INDEX IF NOT EXISTS folder_members_email ON folder_members (email)`,
  `CREATE INDEX IF NOT EXISTS members_email ON members (email)`,
  // Your team: admins see and manage everything; team members review and publish only the clients,
  // folders or pages assigned to them (stored as role 'team' in members / folder_members).
  `CREATE TABLE IF NOT EXISTS team (
    email text PRIMARY KEY,
    role text NOT NULL CHECK (role IN ('admin', 'member')),
    added_by text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `ALTER TABLE members DROP CONSTRAINT IF EXISTS members_role_check`,
  `ALTER TABLE members ADD CONSTRAINT members_role_check CHECK (role IN ('editor', 'commenter', 'team'))`,
  `ALTER TABLE folder_members DROP CONSTRAINT IF EXISTS folder_members_role_check`,
  `ALTER TABLE folder_members ADD CONSTRAINT folder_members_role_check CHECK (role IN ('editor', 'commenter', 'team'))`,
  // Notifications: when each person last opened each page, and when they last pressed "Mark all as read".
  `CREATE TABLE IF NOT EXISTS page_seen (
    email text NOT NULL,
    page_id uuid NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
    seen_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (email, page_id)
  )`,
  `CREATE TABLE IF NOT EXISTS notification_state (
    email text PRIMARY KEY,
    read_before timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS drafts_page_submitted ON drafts (page_id, submitted_at)`,
  // Per-person notification settings: pop-ups in the app, and email instantly / daily summary / off.
  `ALTER TABLE notification_state ADD COLUMN IF NOT EXISTS popups boolean NOT NULL DEFAULT true`,
  `ALTER TABLE notification_state ADD COLUMN IF NOT EXISTS email_mode text NOT NULL DEFAULT 'instant'`,
  `ALTER TABLE notification_state ADD COLUMN IF NOT EXISTS digest_sent_at timestamptz`,
  `ALTER TABLE notification_state ADD COLUMN IF NOT EXISTS sound boolean NOT NULL DEFAULT true`,
  // Page status, set by hand (owner, admins and the page's clients; hidden from team members).
  `ALTER TABLE pages ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'not_started'`,
  `ALTER TABLE pages DROP CONSTRAINT IF EXISTS pages_status_check`,
  `ALTER TABLE pages ADD CONSTRAINT pages_status_check CHECK (status IN ('not_started', 'design', 'development', 'in_progress', 'waiting_client', 'in_review', 'on_hold', 'done'))`,
  `CREATE TABLE IF NOT EXISTS page_status_log (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    page_id uuid NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
    status text NOT NULL,
    changed_by_email text NOT NULL,
    changed_by_name text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS page_status_log_page ON page_status_log (page_id, created_at)`,
  // Trash: a deleted page keeps its data for 30 days (restorable), then the daily job removes it.
  `ALTER TABLE pages ADD COLUMN IF NOT EXISTS deleted_at timestamptz`,
  `ALTER TABLE pages ADD COLUMN IF NOT EXISTS deleted_by text`,
  `ALTER TABLE notification_state DROP CONSTRAINT IF EXISTS notification_state_email_mode_check`,
  `ALTER TABLE notification_state ADD CONSTRAINT notification_state_email_mode_check CHECK (email_mode IN ('instant', 'daily', 'off'))`,
];

for (const statement of statements) await sql.query(statement);

// ---- Client URLs: /<client>/<page> ---------------------------------------------------------------
// Client URL names, per-client page names, the old global slug kept for /p/… redirects, and a
// redirects table so renaming or moving a page never breaks a shared link.
await sql.query(`ALTER TABLE clients ADD COLUMN IF NOT EXISTS slug text`);
await sql.query(`ALTER TABLE pages ADD COLUMN IF NOT EXISTS legacy_slug text`);
await sql.query(`UPDATE pages SET legacy_slug = slug WHERE legacy_slug IS NULL`);
await sql.query(`CREATE UNIQUE INDEX IF NOT EXISTS pages_legacy_slug ON pages (legacy_slug)`);
await sql.query(`CREATE TABLE IF NOT EXISTS redirects (
  client_slug text NOT NULL,
  page_slug text NOT NULL,
  page_id uuid NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (client_slug, page_slug)
)`);

const RESERVED = ["dashboard", "review", "sign-in", "sign-up", "api", "t", "p", "_next", "favicon.ico", "robots.txt", "sitemap.xml"];
const slugify = (s) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "client";
const taken = new Set((await sql.query(`SELECT slug FROM clients WHERE slug IS NOT NULL`)).map((r) => r.slug));
for (const c of await sql.query(`SELECT id, name FROM clients WHERE slug IS NULL ORDER BY created_at`)) {
  let base = slugify(c.name);
  if (RESERVED.includes(base)) base = `${base}-client`;
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
  taken.add(slug);
  await sql.query(`UPDATE clients SET slug = $1 WHERE id = $2`, [slug, c.id]);
}
await sql.query(`ALTER TABLE clients ALTER COLUMN slug SET NOT NULL`);
await sql.query(`CREATE UNIQUE INDEX IF NOT EXISTS clients_slug ON clients (slug)`);

// Page names only need to be unique within a client.
await sql.query(`ALTER TABLE pages DROP CONSTRAINT IF EXISTS pages_slug_key`);
await sql.query(`CREATE UNIQUE INDEX IF NOT EXISTS pages_client_slug ON pages (client_id, slug)`);

// Pages still on their original global slug (slug = template id) take the clean pageSlug from
// their page.json, e.g. dr-amie-collection → collection-ab-test. Runs once per page.
const { readdirSync, readFileSync, existsSync } = await import("node:fs");
const { join } = await import("node:path");
const clientsDir = join(process.cwd(), "library", "clients");
if (existsSync(clientsDir)) {
  for (const client of readdirSync(clientsDir)) {
    if (!existsSync(join(clientsDir, client)) || client.startsWith(".")) continue;
    for (const page of readdirSync(join(clientsDir, client))) {
      const cardFile = join(clientsDir, client, page, "page.json");
      if (!existsSync(cardFile)) continue;
      const card = JSON.parse(readFileSync(cardFile, "utf8"));
      if (!card.template || !card.pageSlug || card.pageSlug === card.template) continue;
      await sql.query(
        `UPDATE pages p SET slug = $1 WHERE p.template = $2 AND p.slug = $2 AND p.legacy_slug = $2
           AND NOT EXISTS (SELECT 1 FROM pages q WHERE q.client_id = p.client_id AND q.slug = $1)`,
        [card.pageSlug, card.template]
      );
    }
  }
}

// ---- Folder URLs: /<client>/<folder>/<subfolder>/<page> ------------------------------------------
// Each folder gets a URL name, unique among its siblings. Pages stay unique per client, so the last
// part of an address always identifies the page and stale folder paths can redirect.
await sql.query(`ALTER TABLE folders ADD COLUMN IF NOT EXISTS slug text`);
for (const f of await sql.query(`SELECT id, client_id, parent_id, name FROM folders WHERE slug IS NULL ORDER BY created_at`)) {
  const base = slugify(f.name).slice(0, 60) || "folder";
  let slug = base;
  for (let n = 2; (await sql.query(
    `SELECT 1 FROM folders WHERE client_id = $1 AND parent_id IS NOT DISTINCT FROM $2 AND slug = $3`, [f.client_id, f.parent_id, slug])).length; n++) slug = `${base}-${n}`;
  await sql.query(`UPDATE folders SET slug = $1 WHERE id = $2`, [slug, f.id]);
}
await sql.query(`ALTER TABLE folders ALTER COLUMN slug SET NOT NULL`);
await sql.query(`CREATE UNIQUE INDEX IF NOT EXISTS folders_sibling_slug ON folders (client_id, parent_id, slug) NULLS NOT DISTINCT`);

console.log(`migrate: schema up to date (${statements.length} statements + client and folder URLs)`);
