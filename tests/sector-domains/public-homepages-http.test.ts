import { request } from "node:http";
import { describe, expect, it } from "vitest";

/**
 * The anonymous public homepage contract, on the wire.
 *
 * WHY THIS FILE WAS REWRITTEN
 *   It was written for the previous public design: it asserted that every one of
 *   the seven canonical hosts serves a marketing homepage titled with the
 *   CATALOGUE name ("<title>Health OS</title>"), and that the apex links to all
 *   seven. Neither is true any more, and both were true only while the redesign
 *   had not shipped:
 *
 *     * four sectors are published, each named "BEYU Health / Finance /
 *       Agriculture / Ujenzi" in public, and their titles carry the sector's own
 *       promise rather than an "… OS" product name;
 *     * Foundation, Family Office and Noelia AI are WITHDRAWN — the hostname
 *       answers, but with the neutral institutional sign-in, not a site.
 *
 *   The assertions below keep the same boundary (a public page is never the
 *   credential form, and never names an unpublished destination); they now
 *   describe the surface that exists. Nothing is negative-only: every "must not"
 *   sits beside the positive statement of what a visitor does get.
 *
 * COVERAGE NOTE
 *   This suite deliberately does not consult `tests/helpers/http.ts`: it needs
 *   only the base URL and the canonical domain, so it runs against any server
 *   including one without a database.
 */
const base = process.env.BEYU_TEST_BASE_URL;
const domain = process.env.BEYU_TEST_PUBLIC_DOMAIN;

/** The four APPROVED public sector homepages. */
const SECTORS = [
  { label: "health", publicName: "BEYU Health", catalogue: "Health OS", registry: "HEALTH_OS" },
  { label: "finance", publicName: "BEYU Finance", catalogue: "Finance OS", registry: "FINANCE_OS" },
  {
    label: "agriculture",
    publicName: "BEYU Agriculture",
    catalogue: "Agriculture OS",
    registry: "AGRICULTURE_OS",
  },
  { label: "ujenzi", publicName: "BEYU Ujenzi", catalogue: "Ujenzi OS", registry: "UJENZI_OS" },
] as const;

/**
 * The three WITHDRAWN destinations. Their hosts resolve, and their `/` is the
 * institutional sign-in — which is a credential form on purpose, so "no password
 * field" is exactly the wrong thing to assert there.
 */
const WITHDRAWN = [
  { label: "foundation", catalogue: "BEYU Foundation", registry: "SHARED_FOUNDATION_OPERATIONS" },
  { label: "familyoffice", catalogue: "Family Office", registry: "SHARED_FAMILY_OFFICE" },
  { label: "noelia", catalogue: "Noelia AI", registry: "NOELIA_AI" },
] as const;

/** The honest limit every approved sector homepage states about itself. */
const HONEST_LIMIT = "It does not grant access";

function get(path: string, host: string): Promise<{ status: number; body: string; location?: string }> {
  const url = new URL(base!);
  return new Promise((resolve, reject) => {
    const req = request({ hostname: url.hostname, port: url.port, method: "GET", path, headers: { host } }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => {
        body += chunk;
      });
      res.on("end", () =>
        resolve({
          status: res.statusCode ?? 0,
          body: body.replace(/<!--[^>]{0,8}-->/g, ""),
          location: res.headers.location,
        }),
      );
    });
    req.on("error", reject);
    req.end();
  });
}

describe.skipIf(!base || !domain)("public destination HTTP boundary", () => {
  for (const sector of SECTORS) {
    it(`${sector.label}: the anonymous homepage is a public introduction, distinct from the sign-in`, async () => {
      const host = `${sector.label}.${domain}`;
      const home = await get("/", host);

      expect(home.status).toBe(200);
      expect(home.body).toContain('id="dest-title"');
      // PUBLIC VOCABULARY: the sector's public name, in the title and the page.
      expect(home.body).toContain(sector.publicName);
      expect(home.body).toContain(`<title>${sector.publicName}`);
      // …and never the catalogue name or the registry code.
      expect(home.body).not.toContain(sector.catalogue);
      expect(home.body).not.toContain(sector.registry);
      // A real marketing page, with the honest limit stated in its own words.
      expect(home.body).toContain(HONEST_LIMIT);
      // It offers the governed sign-in without being it.
      expect(home.body).toContain('href="/sign-in"');
      expect(home.body).not.toContain('type="password"');
      expect(home.body).not.toContain('id="beyu-home-title"');

      const signin = await get("/sign-in", host);
      expect(signin.status).toBe(200);
      // The sign-in IS the credential form, and it is not the homepage.
      expect(signin.body).toContain('type="password"');
      expect(signin.body).not.toContain('id="dest-title"');
      expect(signin.body).toContain(`aria-label="Sign in to ${sector.publicName}"`);
    });
  }

  for (const withdrawn of WITHDRAWN) {
    it(`${withdrawn.label}: a withdrawn host answers with the institutional sign-in, not a site`, async () => {
      const host = `${withdrawn.label}.${domain}`;
      const home = await get("/", host);

      expect(home.status).toBe(200);
      // The institution is reachable; the destination is not published.
      expect(home.body).toContain('aria-label="Sign in to BEYU"');
      expect(home.body).toContain('type="password"');
      expect(home.body).not.toContain('id="dest-title"');
      expect(home.body).not.toContain(withdrawn.catalogue);
      expect(home.body).not.toContain(withdrawn.registry);
      // Kept out of the index.
      expect(home.body).toMatch(/name="robots"[^>]*noindex/);
    });
  }

  it("the apex is central, public, and points at the four published sectors", async () => {
    const central = await get("/", domain!);
    expect(central.status).toBe(200);
    // The central public gateway, not a sector homepage and not a sign-in.
    expect(central.body).toContain('id="beyu-home-title"');
    expect(central.body).not.toContain('id="dest-title"');
    expect(central.body).not.toContain('type="password"');
    if (domain !== "localhost") {
      for (const sector of SECTORS) {
        expect(central.body, sector.label).toContain(`https://${sector.label}.${domain}/`);
      }
      // …and NOT the three withdrawn destinations.
      for (const withdrawn of WITHDRAWN) {
        expect(central.body, withdrawn.label).not.toContain(`https://${withdrawn.label}.${domain}/`);
      }
    }
  });

  it("a hostile lookalike host selects no destination and leaks nothing", async () => {
    const hostile = await get("/", `health.${domain}.attacker.example`);
    expect(hostile.status).toBe(200);
    expect(hostile.body).not.toContain('id="dest-title"');
    expect(hostile.body).toContain('type="password"');
    for (const sector of SECTORS) {
      expect(hostile.body).not.toContain(sector.publicName);
      expect(hostile.body).not.toContain(sector.registry);
    }
  });

  it("anonymous Health workspace is not served", async () => {
    for (const path of ["/os/health", "/health/os"]) {
      const res = await get(path, `health.${domain}`);
      expect(res.status === 401 || res.status === 403 || (res.status >= 300 && res.status < 400)).toBe(true);
    }
  });
});
