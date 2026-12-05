import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import type { CSSProperties } from "react";
import { Providers } from "@/components/layout/providers";
import { getViewer } from "@/lib/data/viewer";
import { DEFAULT_APPEARANCE, themeVars } from "@/lib/theme/presets";
import { THEME_SCRIPT } from "@/lib/theme/script";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Scoreboard", template: "%s · Scoreboard" },
  applicationName: "Scoreboard",
  appleWebApp: { capable: true, title: "Scoreboard", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0A0A0A" },
    { media: "(prefers-color-scheme: light)", color: "#FAFAFA" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const viewer = await getViewer().catch(() => null);
  const prefs = viewer?.appearance ?? DEFAULT_APPEARANCE;
  const d = themeVars(prefs, "dark");
  const l = themeVars(prefs, "light");
  const style = {
    "--acc-d": d["--accent"], "--acc2-d": d["--accent-2"], "--accfg-d": d["--accent-fg"],
    "--acc-l": l["--accent"], "--acc2-l": l["--accent-2"], "--accfg-l": l["--accent-fg"],
  } as CSSProperties;
  return (
    <html
      lang="en"
      data-mode={prefs.mode}
      data-theme={prefs.mode === "light" ? "light" : "dark"}
      data-motion={prefs.motion}
      style={style}
      className={`${GeistSans.variable} ${GeistMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="bg-bg text-fg antialiased">
        <Providers motion={prefs.motion}>{children}</Providers>
      </body>
    </html>
  );
}
