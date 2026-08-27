import type { ReactNode } from "react";
import "@sayyed/ui/styles.css";
import "./globals.css";
import { Providers } from "../lib/providers";
import { auth } from "../auth";

export const metadata = {
  title: "Sayyed Car Care — Manager Portal",
  description: "Zone dispatch, scheduling, quality control and staff performance.",
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const session = await auth();
  return (
    <html lang="en">
      <body>
        <Providers session={session}>{children}</Providers>
      </body>
    </html>
  );
}
