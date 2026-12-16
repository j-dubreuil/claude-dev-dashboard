import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Mes développements · Atelier Claude",
  description: "Vue d'ensemble des projets développés avec Claude : activité, CI, pull requests, déploiements.",
  appleWebApp: { capable: true, title: "Dév. Claude", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = { themeColor: "#0d0f13", colorScheme: "dark" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
