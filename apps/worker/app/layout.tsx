import type { ReactNode } from "react";
import "@sayyed/ui/styles.css";
import "./globals.css";
import { Providers } from "../lib/providers";
import { RegisterServiceWorker } from "../lib/register-sw";
import { auth } from "../auth";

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

export default async function RootLayout({ children }: { children: ReactNode }) {
  const session = await auth();
  return (
    <html lang="en" data-theme="dark">
      <body>
        <RegisterServiceWorker />
        <Providers session={session}>{children}</Providers>
      </body>
    </html>
  );
}
