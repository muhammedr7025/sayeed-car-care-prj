import type { ReactNode } from "react";
import "@sayyed/ui/styles.css";
import "./globals.css";

export const metadata = {
  title: "Sayyed Car Care — Detailer App",
  description: "Job queue, guided before/after photos and checklists for detailers.",
  manifest: "/manifest.webmanifest",
};

/** Mobile-only, no pinch-zoom — used outdoors on phones (PRD §9). */
export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#0b0b0c",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="dark">
      <body>{children}</body>
    </html>
  );
}
