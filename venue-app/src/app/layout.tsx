import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Providers } from "@/components/Providers";
import "@/ui/tokens.css";
import "@/ui/base.css";
import "@/ui/components.css";
import "@/ui/shell.css";
import "@/ui/print.css";

// Self-hosted so pages never wait on another server. Instrument Sans as on the public site, with equal-width
// digits for amounts; Mukta, Devanagari only, fills in Nepali letters and digits; JetBrains Mono for references.
const sans = localFont({
  variable: "--font-sans",
  display: "swap",
  src: [
    { path: "./fonts/instrument-sans-latin.woff2", weight: "400 700", style: "normal" },
  ],
});
const deva = localFont({
  variable: "--font-deva",
  display: "swap",
  preload: false,
  src: [
    { path: "./fonts/mukta-devanagari-400.woff2", weight: "400" },
    { path: "./fonts/mukta-devanagari-500.woff2", weight: "500" },
  ],
});
const mono = localFont({ variable: "--font-mono", display: "swap", preload: false, src: [{ path: "./fonts/jetbrains-mono-latin.woff2", weight: "400 500" }] });

export const metadata: Metadata = { title: { default: "Sewa for Business", template: "%s · Sewa" }, description: "Bookings, payments and books for party palaces and event venues" };
// the browser bar takes the page colour; these two must match --bg in src/ui/tokens.css
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FBF5E4" },
    { media: "(prefers-color-scheme: dark)", color: "#18181B" },
  ],
};

// Runs before first paint: the saved choice, otherwise the device setting. Same key as the public site.
const themeScript = `(function(){try{var t=localStorage.getItem("sewa-theme");if(t!=="light"&&t!=="dark"){t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme="light"}})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${sans.variable} ${deva.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      {/* Nepali names and words would all be marked as mistakes */}
      <body spellCheck={false}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
