"use client";

import { useEffect } from "react";

/**
 * Registers the Worker Portal service worker (JOB-6). Mounted once from the
 * root layout. Silent no-op where service workers aren't available (older
 * browsers, some embedded webviews) — the app still works online.
 */
export function RegisterServiceWorker() {
  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV !== "production") return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      /* registration failed — nothing to do, the portal runs online */
    });
  }, []);
  return null;
}
