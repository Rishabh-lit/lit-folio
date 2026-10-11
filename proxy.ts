import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

// Lit Folio's public address; older addresses redirect here (same path and query).
const CANONICAL_HOST = "lit-folio.vercel.app";
const OLD_HOSTS = ["page-studio-rho.vercel.app"];

// Attaches the Clerk session to requests. Authorization happens in each page and API route
// (getViewer / requirePageAccess), so nothing here depends on path matching.
export default clerkMiddleware(async (_auth, req) => {
  const host = req.headers.get("host") ?? "";
  if (process.env.VERCEL_ENV === "production" && OLD_HOSTS.includes(host)) {
    const url = new URL(req.url);
    url.protocol = "https:";
    url.host = CANONICAL_HOST;
    url.port = "";
    return NextResponse.redirect(url, 308);
  }
  // Previews and the review site (lit-folio-review) show test data: keep them out of search engines.
  if (process.env.VERCEL_ENV === "preview") {
    const res = NextResponse.next();
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    return res;
  }
});

export const config = {
  matcher: [
    "/((?!_next|t/|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
