import type { ReactNode } from "react";
import "@sayyed/ui/styles.css";
import "./globals.css";

export const metadata = {
  title: "Sayyed Car Care — Customer Portal",
  description: "Premium doorstep car care in Bengaluru — transparent pricing, photo-verified work.",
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
