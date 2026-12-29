import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CAPABILITY_IA } from "@/app/os/capabilities";
import { PERMISSIONS, ROLES } from "@/lib/constants";

const ROOT = process.cwd();

const SERVER_PAGES = [
  { path: "src/app/os/commerce/page.tsx", permission: "commerce:read" },
  { path: "src/app/os/commerce/agents/page.tsx", permission: "distribution:read" },
  { path: "src/app/os/commerce/telecom/page.tsx", permission: "telecom:read" },
  { path: "src/app/os/commerce/finance/page.tsx", permission: "commerce:evidence.read" },
];

const API_ROUTES = [
  "src/app/api/v1/commerce/overview/route.ts",
  "src/app/api/v1/commerce/brands/route.ts",
  "src/app/api/v1/commerce/suppliers/route.ts",
  "src/app/api/v1/commerce/products/route.ts",
  "src/app/api/v1/commerce/orders/route.ts",
  "src/app/api/v1/commerce/simulator/route.ts",
  "src/app/api/v1/commerce/alerts/route.ts",
  "src/app/api/v1/commerce/evidence/route.ts",
  "src/app/api/v1/commerce/whatsapp/webhook/route.ts",
  "src/app/api/v1/distribution/agents/route.ts",
  "src/app/api/v1/distribution/commissions/route.ts",
  "src/app/api/v1/distribution/float/route.ts",
  "src/app/api/v1/distribution/settlements/route.ts",
  "src/app/api/v1/telecom/providers/route.ts",
  "src/app/api/v1/telecom/fulfilment/route.ts",
];

describe("Enterprise Commerce — UI structural/responsive & API auth boundary checks", () => {
  it("exposes /os/commerce in the canonical IA and maps to a valid navigation category", () => {
    const items = CAPABILITY_IA.flatMap((g) => g.items);
    const entry = items.find((i) => i.href === "/os/commerce");
    expect(entry).toBeTruthy();
    expect(entry?.visibility).toEqual({ kind: "permission", permission: "commerce:read" });
    const src = readFileSync(join(ROOT, "src/app/os/capabilities.ts"), "utf8");
    expect(src).toContain('"/os/commerce": "operations"');
  });

  it("every server page enforces requireAccess, uses responsive grids, and never divides TZS by 100", () => {
    for (const p of SERVER_PAGES) {
      const src = readFileSync(join(ROOT, p.path), "utf8");
      expect(src, `${p.path} must call requireAccess`).toContain(`requireAccess("${p.permission}"`);
      expect(src, `${p.path} must use withTenantDatabaseContext`).toContain("withTenantDatabaseContext");
      expect(src, `${p.path} must be responsive`).toMatch(/grid-cols-1|sm:grid-cols-2|overflow-x-auto/);
      expect(src, `${p.path} must not hardcode / 100`).not.toMatch(/\/\s*100\b/);
    }
    const sim = readFileSync(join(ROOT, "src/app/os/commerce/simulator/page.tsx"), "utf8");
    expect(sim).toContain("SIMULATED");
    expect(sim).toContain("grid-cols-1");
  });

  it("every commerce, distribution & telecom API route enforces server-side guarded() auth", () => {
    for (const route of API_ROUTES) {
      const src = readFileSync(join(ROOT, route), "utf8");
      expect(src, `${route} must call guarded()`).toContain("guarded(");
      expect(src, `${route} must not use sql.raw`).not.toContain("sql.raw");
    }
  });

  it("enforces least-privilege role separation (AUDITOR read-only, COMMERCE_MANAGER cannot self-approve)", () => {
    const auditorPerms = ROLES.AUDITOR.permissions as string[];
    expect(auditorPerms.filter((p) => p.startsWith("commerce:") || p.startsWith("distribution:") || p.startsWith("telecom:")))
      .toEqual(["commerce:read", "commerce:evidence.read", "distribution:read", "telecom:read"]);

    const managerPerms = ROLES.COMMERCE_MANAGER.permissions as string[];
    expect(managerPerms).not.toContain("commerce:catalogue.approve");
    expect(managerPerms).not.toContain("distribution:commission.approve");
    expect(managerPerms).not.toContain("distribution:settlement.approve");
    expect(managerPerms).not.toContain("telecom:provider.approve");

    const allCommercePerms = Object.keys(PERMISSIONS).filter(
      (k) => k.startsWith("commerce:") || k.startsWith("distribution:") || k.startsWith("telecom:"),
    );
    expect(allCommercePerms.length).toBe(24);
  });
});
