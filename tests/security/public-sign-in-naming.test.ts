/**
 * The public name of a destination — locked.
 *
 * WHY THIS TEST EXISTS
 *   `/sign-in` is reachable by anonymous visitors on every canonical host, and it
 *   used to head with the internal catalogue name: "Authorised access to BEYU OS".
 *   The owner's naming decision is that the institution is "BEYU" and its sectors
 *   are "BEYU Health / Finance / Agriculture / Ujenzi", and that an "… OS" suffix
 *   is never public vocabulary. A rendered screenshot of the sign-in is what
 *   surfaced it: no source-level test looked at that heading at all.
 *
 *   So this locks three things:
 *     1. the mapping itself (public name per destination code),
 *     2. the sign-in headline and the form's accessible name use it,
 *     3. the default accessible name of the shared form is not the internal name.
 *
 *   The denial state (`DestinationDenied`) is deliberately out of scope: it is only
 *   rendered to an already-authenticated principal, where the internal name is
 *   correct.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { PUBLIC_INSTITUTION, publicDestinationName } from "@/lib/public-site-content";
import { PUBLIC_INSTITUTION_NAME } from "@/lib/public-destination-names";
import { destinationSignInSubtitle, SECTOR_OPERATING_SYSTEMS } from "@/lib/operating-system-catalog";
import { PRIVATE_ROUTE_PREFIXES, ROBOTS_DISALLOW_PREFIXES } from "@/lib/seo/public-route-policy";

const ROOT = process.cwd();
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

/** Comments are prose and may legitimately quote the internal name. */
const stripComments = (source: string) =>
  source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

describe("public destination names", () => {
  it("names the four approved sectors in the approved public form", () => {
    expect(publicDestinationName("HEALTH")).toBe("BEYU Health");
    expect(publicDestinationName("FINANCE")).toBe("BEYU Finance");
    expect(publicDestinationName("AGRICULTURE")).toBe("BEYU Agriculture");
    expect(publicDestinationName("UJENZI")).toBe("BEYU Ujenzi");
  });

  it("names the institution itself, and never a withheld destination", () => {
    expect(publicDestinationName("BEYU")).toBe("BEYU");
    // Withheld destinations resolve to the institution rather than publishing a
    // name the site does not disclose.
    for (const code of ["FOUNDATION", "FAMILY_OFFICE", "NOELIA", "UNKNOWN"]) {
      expect(publicDestinationName(code)).toBe("BEYU");
    }
  });

  it("never carries an operating-system suffix", () => {
    for (const code of ["BEYU", "HEALTH", "FINANCE", "AGRICULTURE", "UJENZI", "FOUNDATION"]) {
      const name = publicDestinationName(code);
      expect(name).not.toMatch(/\bOS\b/);
      expect(name).not.toMatch(/Operating System/i);
      expect(name).not.toContain("  ");
    }
  });
});

describe("the sign-in surface publishes the public name", () => {
  const signIn = stripComments(read("src/app/governed-sign-in.tsx"));
  const form = stripComments(read("src/app/sign-in-form.tsx"));

  it("heads with the public name, not the catalogue name", () => {
    expect(signIn).toContain("Authorised access to {publicName}");
    expect(signIn).toContain("publicDestinationName(d.code)");
    // The old form: the internal catalogue name interpolated into a public heading.
    expect(signIn).not.toContain("Authorised access to {d.name}");
  });

  it("passes the public name to the shared form's accessible name", () => {
    expect(signIn).toContain("destinationName={publicName}");
  });

  it("defaults the shared form to BEYU, not to the internal platform name", () => {
    expect(form).toMatch(/destinationName\s*=\s*"BEYU",/);
    expect(form).not.toMatch(/destinationName\s*=\s*"BEYU OS"/);
    // The form builds accessible names from this string, so the rule is absolute.
    expect(form).not.toContain("`Sign in to BEYU OS`");
  });
});

/**
 * robots.txt is anonymous. A prefix that is useful for internal classification is
 * not automatically safe to publish, and the two lists must therefore be able to
 * differ — that is the whole point of the second one.
 */
describe("robots.txt publishes only harmless prefixes", () => {
  it("never names an internal capability namespace", () => {
    for (const prefix of ROBOTS_DISALLOW_PREFIXES) {
      expect(prefix).not.toMatch(/^\/(noelia|hive)(\/|$)/i);
    }
  });

  it("is a subset of the private prefixes it was carved out of", () => {
    for (const prefix of ROBOTS_DISALLOW_PREFIXES) {
      expect(PRIVATE_ROUTE_PREFIXES as readonly string[]).toContain(prefix);
    }
  });

  it("keeps the routes that must stay out of the index", () => {
    for (const required of ["/os", "/api", "/admin", "/internal", "/sign-in"]) {
      expect(ROBOTS_DISALLOW_PREFIXES as readonly string[]).toContain(required);
    }
  });

  it("is what the robots route actually emits", () => {
    const robots = stripComments(read("src/app/robots.ts"));
    expect(robots).toContain("ROBOTS_DISALLOW_PREFIXES");
    expect(robots).not.toContain("PRIVATE_ROUTE_PREFIXES");
  });
});

describe("the catalogue's public copy follows the same rule", () => {
  it("keeps the leaf module's institution name in step with the register", () => {
    // The mapping lives in a leaf module to avoid an import cycle, so the two
    // definitions of "the institution's name" are asserted equal here rather than
    // trusted.
    expect(PUBLIC_INSTITUTION_NAME).toBe(PUBLIC_INSTITUTION.name);
  });

  it("builds the sign-in sub-line from the public name, never the catalogue name", () => {
    for (const sector of SECTOR_OPERATING_SYSTEMS) {
      const subtitle = destinationSignInSubtitle({ ...sector, destinationType: "SECTOR_OS" });
      expect(subtitle, sector.code).toBe(`Sign in to ${publicDestinationName(sector.code)}`);
      expect(subtitle, sector.code).not.toMatch(/\bOS\b/);
    }
  });

  it("says nothing about the platform on the apex", () => {
    const core = destinationSignInSubtitle({
      code: "BEYU",
      name: "BEYU OS",
      destinationType: "CORE",
    } as Parameters<typeof destinationSignInSubtitle>[0]);
    expect(core).toBe("Sign in to BEYU");
  });
});

describe("the public chrome carries no \"… OS\" suffix either", () => {
  /**
   * WHY THIS BLOCK EXISTS
   *   Locking the sign-in heading fixed one anonymous surface and left the rest of
   *   the chrome untouched: the browser-tab application name, the logo's alt text,
   *   the 404 copy, the sector nav's aria-labels and the sector directory cards all
   *   still said "Health OS" / "BEYU OS" — including two strings a screen reader
   *   reads aloud. This block holds the whole anonymous shell to the same rule.
   *
   *   Comments are stripped: prose may quote the internal name to explain the rule.
   */
  const INTERNAL_SUFFIX = /\b(?:BEYU|Health|Finance|Agriculture|Ujenzi)\s+OS\b/;

  const PUBLIC_CHROME = [
    "src/app/layout.tsx",
    "src/app/not-found.tsx",
    "src/app/destination-homepage.tsx",
    "src/components/public-navigation.tsx",
    "src/components/public-info-shell.tsx",
  ];

  for (const path of PUBLIC_CHROME) {
    it(`keeps the internal name out of ${path}`, () => {
      const source = stripComments(read(path));
      expect(source).not.toMatch(INTERNAL_SUFFIX);
    });
  }

  it("names the browser tab for the institution, not the platform", () => {
    expect(stripComments(read("src/app/layout.tsx"))).toContain('applicationName: "BEYU"');
  });

  it("draws the sector directory and the sector nav from the public name", () => {
    const page = stripComments(read("src/app/destination-homepage.tsx"));
    // aria-labels are spoken aloud, so they matter as much as visible copy.
    expect(page).toContain("aria-label={`${publicName} public navigation`}");
    expect(page).toContain("aria-label={`Open ${publicName} navigation`}");
    expect(page).toContain("const publicName = publicDestinationName(d.code);");
    // The directory card used to print the catalogue name and its internal
    // headline; it now prints the public name and the approved sector promise.
    expect(page).toContain("{publicDestinationName(entry.code)}");
    expect(page).toContain("{publicHomepageFor(entry.code)?.promise");
    expect(page).not.toContain("{entry.name}</strong>");
  });
});
