import type { Metadata, Viewport } from "next";
import { Geist_Mono } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";

// Barlow : polices du portfolio, licence SIL OFL (fonts/OFL.txt).
const barlow = localFont({
  variable: "--font-barlow",
  src: [
    { path: "./fonts/barlow-regular.woff2", weight: "400" },
    { path: "./fonts/barlow-medium.woff2", weight: "500" },
    { path: "./fonts/barlow-semibold.woff2", weight: "600" },
  ],
});
const barlowTitre = localFont({
  variable: "--font-barlow-titre",
  src: [{ path: "./fonts/barlowsemicondensed-semibold.woff2", weight: "600" }],
});
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Mes développements · Atelier Claude",
  description: "Vue d'ensemble des projets développés avec Claude : activité, CI, pull requests, déploiements.",
  appleWebApp: { capable: true, title: "Dév. Claude", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = { themeColor: "#1c46c9", colorScheme: "light dark" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className={`${barlow.variable} ${barlowTitre.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
