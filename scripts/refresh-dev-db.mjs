// One-click refresh of the test database:  npm run db:refresh-dev
//
// Resets the Neon `dev` branch to an exact copy of the live data (its parent, `main`), then re-runs
// the migrations from the code you have checked out, so `dev` matches the branch you're working on.
// The connection string and endpoint of `dev` stay the same, so nothing else needs updating.
// Only ever touches the branch named `dev`.
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";

const BRANCH = "dev";

const projectId = process.env.NEON_PROJECT_ID ?? readEnv(".env.local", "NEON_PROJECT_ID");
if (!projectId) fail("NEON_PROJECT_ID not found (run `vercel env pull` to create .env.local).");
if (!existsSync(".env.development.local")) fail(".env.development.local is missing — it holds the dev branch connection (see README › Local database).");

// Safety: make sure the dev settings really point at the dev branch, not the live database.
const devUrl = readEnv(".env.development.local", "DATABASE_URL");
const liveUrl = readEnv(".env.local", "DATABASE_URL");
if (readEnv(".env.development.local", "DATABASE_ENV") !== "dev") fail(".env.development.local must contain DATABASE_ENV=dev.");
if (devUrl && liveUrl && host(devUrl) === host(liveUrl)) fail("The dev connection points at the LIVE database — refusing.");

console.log(`Refreshing Neon branch "${BRANCH}" from live data…`);
neonctl(["branches", "reset", BRANCH, "--parent", "--project-id", projectId]);
console.log("✓ dev now matches live data.");

console.log("Re-applying this branch's database updates to dev…");
execFileSync("node", ["--env-file=.env.development.local", "scripts/migrate.mjs"], { stdio: "inherit" });
console.log("✓ Done. Previews and local testing now show near-real data.");

function neonctl(args) {
  try {
    execFileSync("npx", ["--yes", "neonctl", ...args, "--output", "json"], { stdio: ["ignore", "ignore", "pipe"] });
  } catch (err) {
    const msg = String(err.stderr ?? err.message);
    if (/auth|login|unauthorized/i.test(msg)) fail("Neon isn't signed in on this computer. Run `npx neonctl auth` once, then try again.");
    fail(`Neon reset failed: ${msg.slice(0, 300)}`);
  }
}

function readEnv(file, key) {
  if (!existsSync(file)) return undefined;
  const line = readFileSync(file, "utf8").split("\n").find((l) => l.startsWith(`${key}=`));
  return line?.slice(key.length + 1).trim().replace(/^"|"$/g, "");
}

function host(url) {
  return url.match(/@([^/?]+)/)?.[1]?.replace("-pooler", "");
}

function fail(message) {
  console.error(`db:refresh-dev: ${message}`);
  process.exit(1);
}
