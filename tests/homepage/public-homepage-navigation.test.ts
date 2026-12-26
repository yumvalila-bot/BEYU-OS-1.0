import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync(new URL("../../src/app/page.tsx", import.meta.url), "utf8");
const styles = readFileSync(new URL("../../src/app/globals.css", import.meta.url), "utf8");

describe("canonical public homepage navigation", () => {
  it("does not expose inert placeholder links", () => {
    expect(page).not.toContain('href="#"');
  });

  it("resolves every in-page navigation link to a real target", () => {
    const ids = new Set([...page.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]));
    const targets = [...page.matchAll(/href="#([^"]+)"/g)].map((match) => match[1]);
    expect(targets.length).toBeGreaterThan(0);
    for (const target of targets) expect(ids.has(target)).toBe(true);
  });

  it("routes sign-in through the existing canonical sign-in page", () => {
    expect(page).toContain('href="/sign-in"');
    expect(page).toContain("resolvePrincipal()");
    expect(page).toContain("authorizedGovernedDestinations(principal)");
    expect(page).toContain("canonicalHostForRequest()");
  });

  it("links the four approved sectors from the ONE public allowlist", () => {
    // X10 SUPERSEDES THE PREVIOUS CONTRACT HERE.
    //
    // This test used to require the homepage to derive its directory from
    // `SECTOR_OPERATING_SYSTEMS`, `FOUNDATION_ORGANIZATION` and
    // `CANONICAL_SURFACES` — the internal destination catalogue. That is exactly
    // the disclosure the redesign removes: the catalogue describes the platform's
    // internal structure, and it includes destinations the owner has not approved
    // for public presentation.
    //
    // The public homepage now derives its four sector links from
    // `@/lib/public-site-content` (the approved allowlist), and composes each URL
    // through the canonical-host contract. The assertions keep the original
    // intent — "the list is derived, never hand-written, and never a host
    // literal" — against the allowlist instead of the catalogue.
    expect(page).toContain('from "@/lib/public-site-content"');
    expect(page).toContain("PUBLIC_SECTORS");
    expect(page).toContain("entryHrefForRequest()");
    expect(page).toContain("entryHref(");
    // The internal catalogue must not be consulted for public presentation.
    expect(page).not.toContain("SECTOR_OPERATING_SYSTEMS");
    expect(page).not.toContain("FOUNDATION_ORGANIZATION");
    expect(page).not.toContain("CANONICAL_SURFACES");
    // The rendered hrefs come from the resolver, never from a host literal.
    expect(page).not.toMatch(/https:\/\/(?:health|finance|agriculture|ujenzi|foundation|familyoffice|noelia)\.beyu\.co\.tz/);
    expect(page).not.toMatch(/href="https:\/\/\$\{/);
  });

  it("offers exactly the four approved sectors, in the allowlist's order", () => {
    // Four sectors — Health, Finance, Agriculture, Ujenzi — and nothing else.
    // The order is the allowlist's, so a reordering is a deliberate edit to
    // `PUBLIC_SECTORS` rather than a quiet change to the homepage.
    const allowlist = readFileSync(new URL("../../src/lib/public-site-content.ts", import.meta.url), "utf8");
    const ordered = [...allowlist.matchAll(/name: "(Health|Finance|Agriculture|Ujenzi)"/g)].map((match) => match[1]);
    expect(ordered).toEqual(["Health", "Finance", "Agriculture", "Ujenzi"]);
    expect(page).toContain("PUBLIC_SECTORS.map");

    // No withheld institution appears in the homepage sector list. Comments are
    // stripped first: a comment may explain WHY something is withheld, and a
    // comment is never rendered.
    const copy = page.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    for (const withheld of ["Foundation", "Family Office", "Noelia", "HIVE"]) {
      expect(copy, `homepage must not present ${withheld}`).not.toContain(withheld);
    }
  });

  it("provides responsive native mobile navigation", () => {
    expect(page).toContain('<details className="beyu-mobile-nav">');
    expect(page).toContain('<summary aria-label="Open site navigation">');
    expect(styles).toContain(".beyu-mobile-nav > nav");
    expect(styles).toMatch(/@media \(max-width: (?:900|980|1180)px\)/);
    expect(styles).toContain("@media (max-width: 480px)");
    expect(styles).toContain(".beyu-theme-mark { display: none; }");
  });
});
