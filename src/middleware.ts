export { default } from "next-auth/middleware";

export const config = {
  // Protect everything except auth API routes, login/register pages,
  // public share links, the demo's front door (/demo), and static assets.
  matcher: [
    "/((?!api/auth|api/list|login|register|demo|share|list|_next/static|_next/image|favicon.ico|app-icon|manifest.webmanifest|sw.js|api/cron).*)",
  ],
};
