import { clerkMiddleware } from "@clerk/nextjs/server";

// Attaches the Clerk session to requests. Authorization happens in each page and API route
// (getViewer / requirePageAccess), so nothing here depends on path matching.
export default clerkMiddleware();

export const config = {
  matcher: [
    "/((?!_next|t/|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
