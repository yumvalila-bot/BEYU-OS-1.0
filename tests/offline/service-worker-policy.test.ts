/**
 * X10THINK P2 — service worker & offline shell policy.
 *
 * Static, DB-free assertions over the committed artifacts: the service
 * worker must never touch /api/ traffic, must precache only tenant-free
 * shell assets, must ship feature-flagged off, and the Next config must
 * forbid caching of every governed API response.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const swSource = readFileSync(join(root, "public", "sw.js"), "utf8");
const nextConfig = readFileSync(join(root, "next.config.ts"), "utf8");
const registration = readFileSync(join(root, "src", "components", "offline-shell-registration.tsx"), "utf8");

describe("SW1 — the service worker never touches the API", () => {
  it("bypasses every /api/ request explicitly", () => {
    expect(swSource).toMatch(/isBypassed/);
    expect(swSource).toMatch(/url\.pathname\.startsWith\("\/api\/"\)/);
    // The fetch handler returns before respondWith for bypassed URLs.
    expect(swSource).toMatch(/isBypassed\(url\)\) return;/);
  });

  it("precaches only static, tenant-free shell assets", () => {
    const precache = swSource.match(/PRECACHE_URLS\s*=\s*\[([^\]]*)\]/)?.[1] ?? "";
    const urls = [...precache.matchAll(/"([^"]+)"/g)].map((match) => match[1]);
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) {
      expect(url, `${url} must not be an API path`).not.toMatch(/^\/api\//);
      expect(url, `${url} must not be a tenant surface`).not.toMatch(/^\/os/);
    }
    expect(urls).toContain("/offline");
  });

  it("every precached public asset actually exists", () => {
    const precache = swSource.match(/PRECACHE_URLS\s*=\s*\[([^\]]*)\]/)?.[1] ?? "";
    const urls = [...precache.matchAll(/"([^"]+)"/g)].map((match) => match[1]);
    for (const url of urls.filter((u) => u.includes("."))) {
      expect(existsSync(join(root, "public", url)), `public${url} must exist`).toBe(true);
    }
  });

  it("declares no background sync, push or message handlers", () => {
    expect(swSource).not.toMatch(/addEventListener\(["'](sync|push|message)/);
  });
});

describe("SW2 — rollout is a reviewable act", () => {
  it("registration is feature-flagged OFF by default", () => {
    expect(registration).toMatch(/NEXT_PUBLIC_OFFLINE_SHELL/);
    expect(registration).toMatch(/!== "1"\) return;/);
  });

  it("the offline fallback page exists and renders the honest capability statement", () => {
    const page = readFileSync(join(root, "src", "app", "offline", "page.tsx"), "utf8");
    expect(page).toMatch(/describeOfflineCapability/);
    expect(page).toMatch(/PROVISIONAL/);
    expect(page).toMatch(/sign in again/i);
  });
});

describe("SW3 — no governed API response may be cached anywhere", () => {
  it("next.config.ts sets no-store on /api/*", () => {
    expect(nextConfig).toMatch(/source: "\/api\/:path\*"/);
    expect(nextConfig).toMatch(/no-store/);
  });

  it("the service worker itself is served no-cache", () => {
    expect(nextConfig).toMatch(/source: "\/sw\.js"/);
    expect(nextConfig).toMatch(/no-cache, must-revalidate/);
  });
});
