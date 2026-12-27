import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { GOVERNED_ROUTE_DESTINATIONS, CANONICAL_SURFACES } from "../../src/lib/operating-system-catalog";
import { PUBLIC_HOMEPAGE_CODES, publicHomepageFor } from "../../src/lib/destination-homepages";

describe("destination public homepage content", () => {
  it("covers each catalogue destination exactly once, and publishes content only for the approved sectors", () => {
    const codes = [...GOVERNED_ROUTE_DESTINATIONS, ...CANONICAL_SURFACES].map((d) => d.code);
    // The registry still covers every code: the module is a total map, and a
    // missing entry would be a runtime hole, not a confidentiality gain.
    expect([...PUBLIC_HOMEPAGE_CODES].sort()).toEqual(codes.sort());

    // X10: only the four approved sectors carry published content. The three
    // withheld destinations keep a neutral placeholder, so that a regression in
    // the presentation gate shows a visitor nothing instead of an unpublished
    // disclosure.
    for (const code of ["HEALTH", "FINANCE", "AGRICULTURE", "UJENZI"] as const) {
      const page = publicHomepageFor(code);
      expect(page, code).not.toBeNull();
      expect(page!.sections.length, code).toBeGreaterThan(0);
      expect(page!.notices.length, code).toBeGreaterThan(0);
    }
    for (const code of ["FOUNDATION", "FAMILY_OFFICE", "NOELIA_AI"] as const) {
      const page = publicHomepageFor(code);
      expect(page, code).not.toBeNull();
      expect(page!.sections.length, code).toBe(0);
      expect(page!.notices.length, code).toBe(0);
      expect(page!.promise, code).toBe("This surface is not published.");
    }
    expect(publicHomepageFor("unknown")).toBeNull();
  });
  it("describes the approved sectors in public vocabulary and publishes no platform internals", () => {
    // SUPERSEDED BY X10. This test previously required the six Family Office
    // categories and the Health federation boundary to appear in PUBLIC copy —
    // that is, it required the private stewardship structure and the platform's
    // session architecture to be published. Both are now withheld by policy.
    //
    // The intent that survives is: the sector copy describes the sector, not the
    // platform, and it makes no claim it cannot substantiate.
    const everything = ["HEALTH", "FINANCE", "AGRICULTURE", "UJENZI"]
      .map((code) => JSON.stringify(publicHomepageFor(code as "HEALTH")))
      .join("\n");
    for (const term of ["RBAC", "ABAC", "Row Level Security", "tenant-isolated", "kernel", "HIVE", "NOELIA", "Family Office"]) {
      expect(everything, `sector copy must not publish ${term}`).not.toContain(term);
    }
    for (const code of ["HEALTH", "FINANCE", "AGRICULTURE", "UJENZI"] as const) {
      const notices = publicHomepageFor(code)!.notices.join(" ");
      expect(notices, `${code} must state its limits`).toContain("publishes no");
    }
    expect(readFileSync("src/lib/operating-system-catalog.ts", "utf8")).not.toContain("Health federation is resolved server-side on every request");
  });
  it("does not embed production hostnames or credential inputs in public content", () => {
    const content = readFileSync("src/lib/destination-homepages.ts", "utf8");
    const component = readFileSync("src/app/destination-homepage.tsx", "utf8");
    expect(content).not.toMatch(/beyu\.co\.tz/i);
    expect(component).not.toMatch(/<input\b/i);
    expect(component).toContain('href="/sign-in"');
  });
});
