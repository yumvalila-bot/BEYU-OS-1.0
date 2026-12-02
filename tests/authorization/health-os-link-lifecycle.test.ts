/**
 * D-1 regression — the root Health OS gate honours the Health identity-link
 * lifecycle (Health migration 031: status ∈ {active, revoked, expired}).
 *
 * The gate reads the Health database through the dedicated least-privilege
 * federation reader (`src/lib/health-federation.ts`) — never the root database
 * (which carries no `beyu_identity` schema) and never drizzle on this path.
 * These tests pin the lifecycle semantics at the gate boundary:
 *
 *   - the ACTIVE-only predicate lives in the SQL sent to the Health database
 *   - absence → NOT_LINKED; revoked/expired (filtered by the predicate) → NOT_LINKED
 *   - any infrastructure failure → AUTHORIZATION_SERVICE_UNAVAILABLE, never a grant,
 *     and never a log line carrying identifiers
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const state = vi.hoisted(() => ({
  link: null as { globalUserId: string; status: string; linkedAt: Date } | null,
  fail: null as Error | null,
}));

vi.mock("@/lib/health-federation", () => ({
  findActiveFederationLink: async () => {
    if (state.fail) throw state.fail;
    return state.link;
  },
}));

import {
  ACTIVE_LINK_STATUS,
  checkHealthOSAuthorization,
} from "@/lib/health-os-authorization";

describe("checkHealthOSAuthorization — link lifecycle (D-1)", () => {
  beforeEach(() => {
    state.link = null;
    state.fail = null;
  });

  it("pins the ACTIVE-only lifecycle predicate in the federation reader source", () => {
    expect(ACTIVE_LINK_STATUS).toBe("active");
    const src = readFileSync(
      join(process.cwd(), "src", "lib", "health-federation.ts"),
      "utf8",
    );
    expect(src).toMatch(/FROM beyu_identity\.beyu_identity_links/);
    expect(src).toMatch(/WHERE beyu_user_id = \$1/);
    expect(src).toMatch(/status = 'active'/);
    expect(src).toMatch(/LIMIT 1/);
  });

  it("authorizes only when an active link row is returned", async () => {
    const linkedAt = new Date("2026-09-01T00:00:00Z");
    state.link = {
      globalUserId: "11111111-1111-4111-8111-111111111111",
      status: "active",
      linkedAt,
    };
    await expect(checkHealthOSAuthorization("BEYU-USER-1")).resolves.toEqual({
      authorized: true,
      sectorUserId: "11111111-1111-4111-8111-111111111111",
      linkedAt: linkedAt.toISOString(),
    });
  });

  it("a revoked or expired link (filtered out by the SQL predicate) is NOT_LINKED", async () => {
    // The reader returns null because the Health database returns no row for
    // `status = 'active'`; the gate must deny.
    state.link = null;
    await expect(checkHealthOSAuthorization("BEYU-REVOKED")).resolves.toEqual({
      authorized: false,
      reason: "NOT_LINKED",
    });
  });

  it("a pre-031 schema / missing table fails closed as UNAVAILABLE, never open", async () => {
    state.fail = Object.assign(new Error('column "status" does not exist'), {
      code: "42703",
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await expect(checkHealthOSAuthorization("BEYU-USER-1")).resolves.toEqual({
      authorized: false,
      reason: "AUTHORIZATION_SERVICE_UNAVAILABLE",
    });
    // Sanitized: no query text, identifier or driver detail is logged.
    for (const call of warn.mock.calls) {
      expect(String(call[0])).not.toMatch(/status|BEYU-USER-1|42703/);
    }
    warn.mockRestore();
  });

  it("missing BEYU_HEALTH_DATABASE_URL fails closed as UNAVAILABLE", async () => {
    state.fail = new Error("Health federation reader is not configured");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await expect(checkHealthOSAuthorization("BEYU-USER-1")).resolves.toEqual({
      authorized: false,
      reason: "AUTHORIZATION_SERVICE_UNAVAILABLE",
    });
    warn.mockRestore();
  });
});
