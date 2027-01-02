import type { Metadata, Viewport } from "next";
import { Zilla_Slab, Figtree } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";
import { Nav } from "@/components/Nav";
import { StartAtTop } from "@/components/StartAtTop";
import { UsagePing } from "@/components/UsagePing";

// Titles: a sturdy slab, like a typed recipe card. Everything else: a clean, friendly sans.
const display = Zilla_Slab({
  subsets: ["latin"],
  variable: "--font-display",
  weight: ["500", "600"],
  display: "swap",
});
const body = Figtree({ subsets: ["latin"], variable: "--font-body", display: "swap" });

export const metadata: Metadata = {
  title: "Family Recipe Box",
  description: "Collect recipes from the web, plan meals, and build grocery lists — together.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/app-icon/box/192", apple: "/app-icon/box/180" },
  appleWebApp: { capable: true, title: "Recipe Box", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#EDF2F3",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body>
        <Providers>
          <Nav />
          <StartAtTop />
          <UsagePing />
          <main className="mx-auto max-w-6xl px-4 pb-32 pt-5 md:pb-16 md:pt-8 sm:px-6">{children}</main>
        </Providers>
      </body>
    </html>
  );
}
