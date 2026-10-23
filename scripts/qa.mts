// Automated QA for one page design in library/.
//
//   npm run qa -- <client>/<page> [--figma path/to/figma-1920.png]
//
// Writes screenshots + report.md to qa-reports/<client>-<page>/ and exits non-zero on any FAIL.
import { createServer } from "node:http";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { chromium, type Page } from "playwright";
import { HTMLElement, parse } from "node-html-parser";
import { extractContent, renderPage } from "../lib/render";
import { keyBelongsTo } from "../lib/content-model";

type Level = "PASS" | "WARN" | "FAIL";
const results: { level: Level; check: string; detail: string }[] = [];
const record = (level: Level, check: string, detail: string) => results.push({ level, check, detail });

const WIDTHS = [390, 768, 1024, 1440, 1920];
const RASTER_WARN_KB = 300;
const RASTER_FAIL_KB = 800;
const PAGE_WARN_MB = 2;

const args = process.argv.slice(2);
const target = args.find((a) => !a.startsWith("--"));
const figmaArg = args.includes("--figma") ? args[args.indexOf("--figma") + 1] : null;
if (!target || !/^[\w-]+\/[\w-]+$/.test(target)) {
  console.error("Usage: npm run qa -- <client>/<page> [--figma figma-1920.png]");
  process.exit(2);
}
const root = process.cwd();
const dir = join(root, "library", "clients", target);
if (!existsSync(join(dir, "index.html"))) {
  console.error(`No page at library/clients/${target}/index.html`);
  process.exit(2);
}
const outDir = join(root, "qa-reports", target.replace("/", "-"));
mkdirSync(outDir, { recursive: true });

// ---- page.json --------------------------------------------------------------------------------
const STATUSES = ["intake", "building", "in-review", "approved", "deployed"];
let card: Record<string, unknown> = {};
try {
  card = JSON.parse(readFileSync(join(dir, "page.json"), "utf8"));
  const missing = ["template", "name", "client", "clientSlug", "pageSlug", "status"].filter((k) => !card[k]);
  const [clientSlug, pageSlug] = target.split("/");
  if (missing.length) record("FAIL", "page.json", `missing fields: ${missing.join(", ")}`);
  else if (!STATUSES.includes(String(card.status))) record("FAIL", "page.json", `status must be one of ${STATUSES.join(" / ")}`);
  else if (card.clientSlug !== clientSlug || card.pageSlug !== pageSlug) record("WARN", "page.json", `clientSlug/pageSlug don't match the folder (${target})`);
  else record("PASS", "page.json", `template "${card.template}", status ${card.status}`);
  if (!card.figma) record("WARN", "page.json", "no Figma link recorded");

  // Figma review gate: new pages must have the review answered before they're built.
  type Review = { status?: string; date?: string; questions?: { q: string; answer: string | null }[] };
  const review = card.review as Review | undefined;
  const isNew = ["intake", "building", "in-review"].includes(String(card.status));
  const open = (review?.questions ?? []).filter((x) => !x.answer).length;
  if (review?.status === "not-needed") {
    record(card.figma ? "WARN" : "PASS", "Figma review", card.figma ? "marked not-needed, but the page has a Figma link" : "not needed (no Figma design)");
  } else if (!review) {
    record(card.figma && isNew ? "FAIL" : "WARN", "Figma review", "none recorded — send the FIGMA_REVIEW.md report and record the answers before building");
  } else if (review.status !== "answered" || open) {
    record(isNew ? "FAIL" : "WARN", "Figma review", `${open} unanswered question(s) (status ${review.status ?? "?"}${review.date ? `, ${review.date}` : ""})`);
  } else {
    record("PASS", "Figma review", `answered${review.date ? ` (${review.date})` : ""} · ${review.questions?.length ?? 0} question(s)`);
  }
} catch (err) {
  record("FAIL", "page.json", `missing or invalid: ${(err as Error).message}`);
}

// ---- assets & image budget --------------------------------------------------------------------
const files: string[] = [];
const walk = (d: string) => readdirSync(d).forEach((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : files.push(join(d, f))));
walk(dir);
const html = readFileSync(join(dir, "index.html"), "utf8");
const totalKB = files.reduce((n, f) => n + statSync(f).size, 0) / 1024;
const raster = files.filter((f) => /\.(png|jpe?g|webp|avif|gif)$/i.test(f));
const heavy = raster.map((f) => ({ f: relative(dir, f), kb: statSync(f).size / 1024 })).filter((x) => x.kb > RASTER_WARN_KB);
const unoptimised = raster.filter((f) => /\.(png|jpe?g)$/i.test(f) && statSync(f).size > 100 * 1024).map((f) => relative(dir, f));
if (heavy.some((x) => x.kb > RASTER_FAIL_KB)) record("FAIL", "Image budget", heavy.map((x) => `${x.f} ${x.kb.toFixed(0)} KB`).join(", "));
else if (heavy.length) record("WARN", "Image budget", `over ${RASTER_WARN_KB} KB: ${heavy.map((x) => `${x.f} ${x.kb.toFixed(0)} KB`).join(", ")}`);
else record("PASS", "Image budget", `${raster.length} images, all under ${RASTER_WARN_KB} KB`);
if (unoptimised.length) record("WARN", "Image formats", `convert to WebP: ${unoptimised.join(", ")}`);
record(totalKB / 1024 > PAGE_WARN_MB ? "WARN" : "PASS", "Page weight", `${(totalKB / 1024).toFixed(2)} MB of files in the page folder`);

const referenced = [...html.matchAll(/(?:src|href)="([^"#?][^"]*)"/g)].map((m) => m[1]).filter((u) => !/^(https?:|mailto:|tel:|data:|\/)/.test(u));
const missingFiles = [...new Set(referenced)].filter((u) => !existsSync(join(dir, u)));
record(missingFiles.length ? "FAIL" : "PASS", "Referenced files", missingFiles.length ? `missing: ${missingFiles.join(", ")}` : `${new Set(referenced).size} local files all present`);

// ---- editable content --------------------------------------------------------------------------
try {
  const content = extractContent(html);
  const fields = Object.values(content.fields);
  const counts = { text: fields.filter((f) => f.t === "html").length, images: fields.filter((f) => f.t === "img").length, links: fields.filter((f) => f.t === "link").length };
  const lists = Object.entries(content.lists).map(([k, v]) => `${k}(${v.length})`).join(", ") || "none";
  record(fields.length ? "PASS" : "FAIL", "Editable content", `${counts.text} text, ${counts.images} images, ${counts.links} links · lists: ${lists}`);

  // Every key inside list item N must be "<list>.N…", or edits would land on the wrong card.
  const problems: string[] = [];
  const doc = parse(html);
  for (const list of doc.querySelectorAll("[data-edit-list]")) {
    const listKey = list.getAttribute("data-edit-list")!;
    list.childNodes.filter((n): n is HTMLElement => n instanceof HTMLElement).forEach((item, i) => {
      for (const el of [item, ...item.querySelectorAll("*")]) {
        for (const attr of ["data-edit", "data-edit-img", "data-edit-link"]) {
          const key = el.getAttribute(attr);
          if (key && !keyBelongsTo(key, listKey, String(i))) problems.push(`${key} is inside ${listKey} item ${i}`);
        }
      }
    });
  }
  if (card.template && typeof card.template === "string") {
    const rendered = renderPage(card.template, content);
    if (rendered) {
      const again = extractContent(rendered.replaceAll(`/t/${card.template}/`, ""));
      if (JSON.stringify(again) !== JSON.stringify(content)) problems.push("content changes when rendered and re-read (round-trip mismatch)");
    } else problems.push(`template "${card.template}" not found — run npm run sync`);
  }
  record(problems.length ? "FAIL" : "PASS", "Editing round-trip", problems.length ? problems.join("; ") : "renders and re-reads identically; list keys consistent");
} catch (err) {
  record("FAIL", "Editable content", (err as Error).message);
}

// ---- links ---------------------------------------------------------------------------------------
const hrefs = [...html.matchAll(/<a\b[^>]*href="([^"]*)"/g)].map((m) => m[1]);
const placeholders = hrefs.filter((h) => h === "#" || h === "").length;
const external = [...new Set(hrefs.filter((h) => /^https?:/.test(h)))];
const dead: string[] = [];
for (const url of external) {
  try {
    const res = await fetch(url, { method: "HEAD", redirect: "follow", signal: AbortSignal.timeout(8000) });
    if (res.status >= 400 && res.status !== 405 && res.status !== 403) dead.push(`${url} (${res.status})`);
  } catch {
    dead.push(`${url} (no response)`);
  }
}
if (dead.length) record("WARN", "External links", `unreachable: ${dead.join(", ")}`);
else record("PASS", "External links", external.length ? `${external.length} reachable` : "none");
if (placeholders) record("WARN", "Placeholder links", `${placeholders} link(s) still point to "#"`);

// ---- browser checks at every width ------------------------------------------------------------
const MIME: Record<string, string> = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".json": "application/json", ".avif": "image/avif", ".gif": "image/gif" };
const server = createServer((req, res) => {
  const path = decodeURIComponent((req.url ?? "/").split("?")[0]);
  const file = join(dir, path === "/" ? "index.html" : path);
  if (!file.startsWith(dir) || !existsSync(file) || statSync(file).isDirectory()) return res.writeHead(404).end();
  res.writeHead(200, { "Content-Type": MIME[extname(file).toLowerCase()] ?? "application/octet-stream" }).end(readFileSync(file));
});
await new Promise<void>((r) => server.listen(0, r));
const port = (server.address() as { port: number }).port;
const browser = await chromium.launch();

const consoleErrors = new Set<string>();
const failed = new Set<string>();
for (const width of WIDTHS) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  page.on("console", (m) => m.type() === "error" && consoleErrors.add(m.text().slice(0, 160)));
  page.on("pageerror", (e) => consoleErrors.add(e.message.slice(0, 160)));
  page.on("response", (r) => r.status() >= 400 && failed.add(`${r.status()} ${r.url().replace(`http://localhost:${port}`, "")}`));
  page.on("requestfailed", (r) => failed.add(`failed ${r.url().replace(`http://localhost:${port}`, "")}`));
  await page.goto(`http://localhost:${port}/`, { waitUntil: "networkidle" });
  // Scroll through once so lazy-loaded images are in the full-page screenshot.
  await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += 700) { window.scrollTo({ top: y, behavior: "instant" }); await new Promise((r) => setTimeout(r, 60)); }
    window.scrollTo({ top: 0, behavior: "instant" });
  });
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(500);
  const overflow = await overflowAt(page);
  record(overflow.length ? "FAIL" : "PASS", `Layout @${width}px`, overflow.length ? `sideways scroll caused by ${overflow.join(", ")}` : "no sideways scroll");
  await page.screenshot({ path: join(outDir, `w${width}.png`), fullPage: true });
  if (width === 1920 && figmaArg) await compareFigma(page, figmaArg);
  await page.close();
}
record(failed.size ? "FAIL" : "PASS", "Network", failed.size ? [...failed].slice(0, 8).join("; ") : "every file loaded");
record(consoleErrors.size ? "WARN" : "PASS", "Console", consoleErrors.size ? [...consoleErrors].slice(0, 5).join("; ") : "no errors");
if (!figmaArg) record("WARN", "Figma comparison", "skipped — pass --figma <1920px Figma render> to compare");

await browser.close();
server.close();

// ---- report ----------------------------------------------------------------------------------------
const order: Record<Level, number> = { FAIL: 0, WARN: 1, PASS: 2 };
const verdict: Level = results.some((r) => r.level === "FAIL") ? "FAIL" : results.some((r) => r.level === "WARN") ? "WARN" : "PASS";
const icon = { PASS: "✅", WARN: "⚠️", FAIL: "❌" };
const report = [
  `# QA report — ${card.name ?? target}`,
  "",
  `**Result: ${icon[verdict]} ${verdict}** · ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC · \`library/clients/${target}\``,
  "",
  "| | Check | Detail |",
  "|---|---|---|",
  ...results.sort((a, b) => order[a.level] - order[b.level]).map((r) => `| ${icon[r.level]} | ${r.check} | ${r.detail.replace(/\|/g, "\\|")} |`),
  "",
  `Screenshots: ${WIDTHS.map((w) => `w${w}.png`).join(", ")}${figmaArg ? ", figma-diff.png" : ""}`,
  "",
].join("\n");
writeFileSync(join(outDir, "report.md"), report);
console.log(report);
console.log(`Saved to ${relative(root, outDir)}/`);
process.exit(verdict === "FAIL" ? 1 : 0);

// ---- helpers -----------------------------------------------------------------------------------------
async function overflowAt(page: Page) {
  return page.evaluate(() => {
    const W = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth <= W + 1) return [];
    const out: string[] = [];
    for (const el of Array.from(document.querySelectorAll("body *"))) {
      const r = el.getBoundingClientRect();
      if (r.right <= W + 1 || r.width === 0) continue;
      let clipped = false;
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        if (getComputedStyle(a).overflowX !== "visible" && a.getBoundingClientRect().right <= W + 1) { clipped = true; break; }
      }
      if (!clipped) out.push(`${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/)[0] : ""} (${Math.round(r.right)}px)`);
      if (out.length >= 3) break;
    }
    return out;
  });
}

async function compareFigma(page: Page, figmaPath: string) {
  if (!existsSync(figmaPath)) return record("FAIL", "Figma comparison", `file not found: ${figmaPath}`);
  const build = (await page.screenshot({ fullPage: true })).toString("base64");
  const figma = readFileSync(figmaPath).toString("base64");
  // Compare in the browser with a canvas, so no image library is needed.
  // (tsx compiles named inner functions with a __name helper the page doesn't have.)
  await page.evaluate("window.__name = (f) => f");
  const result = await page.evaluate(async ({ a, b }) => {
    const load = (src: string) => new Promise<HTMLImageElement>((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = src; });
    const [fa, fb] = await Promise.all([load(`data:image/png;base64,${a}`), load(`data:image/png;base64,${b}`)]);
    const w = Math.min(fa.width, fb.width), h = Math.min(fa.height, fb.height);
    const ctx = (img: HTMLImageElement) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d")!; x.drawImage(img, 0, 0); return x; };
    const da = ctx(fa).getImageData(0, 0, w, h).data, db = ctx(fb).getImageData(0, 0, w, h).data;
    const out = document.createElement("canvas"); out.width = w; out.height = h; const ox = out.getContext("2d")!; const diff = ox.createImageData(w, h);
    let sum = 0, strong = 0;
    for (let i = 0; i < da.length; i += 4) {
      const d = (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2])) / 3;
      sum += d; if (d > 40) strong++;
      diff.data[i] = d > 40 ? 255 : db[i] * 0.3 + 178; diff.data[i + 1] = d > 40 ? 0 : db[i + 1] * 0.3 + 178; diff.data[i + 2] = d > 40 ? 0 : db[i + 2] * 0.3 + 178; diff.data[i + 3] = 255;
    }
    ox.putImageData(diff, 0, 0);
    return { mean: sum / (w * h), strongPct: (strong / (w * h)) * 100, sizes: `${fa.width}×${fa.height} vs Figma ${fb.width}×${fb.height}`, png: out.toDataURL("image/png").split(",")[1] };
  }, { a: build, b: figma });
  writeFileSync(join(outDir, "figma-diff.png"), Buffer.from(result.png, "base64"));
  // Text anti-aliasing alone differs ~1–3% between Figma's renderer and Chrome; real layout
  // problems (shifted sections, wrong wrapping, missing images) push well past that.
  const level: Level = result.strongPct > 8 ? "FAIL" : result.strongPct > 3 ? "WARN" : "PASS";
  record(level, "Figma comparison", `${result.strongPct.toFixed(2)}% of pixels clearly differ (mean diff ${result.mean.toFixed(1)}/255) · ${result.sizes} · see figma-diff.png`);
}
