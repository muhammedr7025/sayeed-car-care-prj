import type { ReactNode } from "react";
import "@sayyed/ui/styles.css";
import "./globals.css";

export const metadata = {
  title: "Sayyed Car Care — Admin Portal",
  description: "Pricing engine, service catalog, finance, HR, marketing and platform analytics.",
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
