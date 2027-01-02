"use client";

/**
 * BEYU OS — service worker registration (X10THINK P2).
 *
 * Feature-flagged OFF by default: the offline shell activates only when the
 * deployment sets NEXT_PUBLIC_OFFLINE_SHELL=1 (a reviewable rollout act, per
 * the phased plan). Registration is scoped to the origin root and the
 * service worker itself never touches /api/ traffic.
 */
import { useEffect } from "react";

export function OfflineShellRegistration() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_OFFLINE_SHELL !== "1") return;
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;

    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Registration failure degrades to plain online behaviour; the app
      // never blocks on the offline shell.
    });
  }, []);

  return null;
}
