// URL names for clients and pages: /<client>/<page>. Shared by server and browser code.

/** Words the app itself uses at the top level, so they can't be client URL names. */
export const RESERVED_CLIENT_SLUGS = ["dashboard", "review", "sign-in", "sign-up", "api", "t", "p", "_next", "favicon.ico", "robots.txt", "sitemap.xml"];

/** "Dr. Amie & Co" -> "dr-amie-and-co" */
export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/** Returns an error message, or null when the URL name is usable. */
export function slugProblem(slug: string, kind: "client" | "page"): string | null {
  if (!slug) return "URL name can't be empty";
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return "Use lowercase letters, numbers and single hyphens only";
  if (kind === "client" && RESERVED_CLIENT_SLUGS.includes(slug)) return `“${slug}” is used by the app itself — pick another client URL name`;
  return null;
}
