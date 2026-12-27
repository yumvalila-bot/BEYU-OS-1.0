import { readFileSync, readdirSync, statSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  PUBLIC_SITE_ALLOWED_ROUTES,
  PUBLIC_SECTORS,
  WITHHELD_PUBLIC_ROUTES,
  isPublicDestinationApproved,
  isPublicSurfaceApproved,
} from "@/lib/public-site-content";
import { publicSurfaceStatus } from "@/lib/public-surface-gate";

/**
 * CONFIDENTIALITY REGRESSION SUITE — "PUBLIC BY APPROVAL. PRIVATE BY DEFAULT."
 *
 * These tests fail if the public website starts publishing something the owner
 * has not approved. They are deliberately *source* and *registry* level so they
 * run with no database, no server and no browser, and so a regression is caught
 * in CI before anything is deployed.
 *
 * WHAT IS PROTECTED
 *   1. The ownership and stewardship architecture (family ownership, holding
 *      companies, the private family capability, the separately governed
 *      nonprofit institution).
 *   2. The platform's internal architecture (control plane, constitution,
 *      orchestration, cognitive/agent design, permission models, tenancy,
 *      data-classification tiers, infrastructure).
 *   3. The set of routes that may be served anonymously.
 *
 * HOW A FAILURE SHOULD BE FIXED
 *   Remove the disclosure from the public surface. Do not weaken the assertion,
 *   do not add an exclusion for the file that regressed, and do not move the
 *   copy behind CSS. If a word is required by approved public copy (for example
 *   the ordinary noun "foundation" in a value statement, or "tenant" in a
 *   tenancy-law sense), the pattern below is matched case-sensitively against
 *   the institutional proper noun so ordinary prose does not trip it.
 */

const repoRoot = new URL("../../", import.meta.url).pathname;

function readSource(relativePath: string): string {
  return readFileSync(join(repoRoot, relativePath), "utf8");
}

/**
 * Reduce a source file to the copy a visitor could actually read.
 *
 * A blunt grep over source is the wrong instrument: it flags comments that
 * explain *why* something is withheld, and it flags identifiers — registry
 * keys such as `"/family-office"`, union members such as `"NOELIA_AI"`, and
 * demo e-mail addresses. None of those is rendered, and a test that fails on
 * them gets weakened or ignored.
 *
 * So this keeps only what can become visible text:
 *   • string literals that contain whitespace (copy is written in words;
 *     identifiers, paths, codes and addresses are single tokens), and
 *   • JSX text nodes — the prose between `>` and `<`.
 * Comments are stripped first, because an explanatory comment is not copy.
 */
function renderedCopy(relativePath: string): string {
  const source = readSource(relativePath)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
  const literals = [...source.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((match) => match[1]);
  const templates = [...source.matchAll(/`((?:[^`\\]|\\.)*)`/g)].map((match) => match[1]);
  const jsxText = [...source.matchAll(/>([^<>{}]{12,})</g)].map((match) => match[1]);
  return [...literals, ...templates, ...jsxText].filter((piece) => /\s/.test(piece)).join("\n");
}

/** Files that render anonymous public pages in the control plane. */
const PUBLIC_ROUTE_SOURCES = [
  "src/app/page.tsx",
  "src/app/destination-homepage.tsx",
  "src/app/about/page.tsx",
  "src/app/our-story/page.tsx",
  "src/app/sectors/page.tsx",
  "src/app/contact/page.tsx",
  "src/app/news/page.tsx",
  "src/app/privacy/page.tsx",
  "src/app/terms/page.tsx",
  "src/app/security/page.tsx",
] as const;

/** Shared public presentation modules those pages compose. */
const PUBLIC_COMPONENT_SOURCES = [
  "src/components/public-site-content.ts",
  "src/lib/public-site-content.ts",
  "src/components/public-navigation.tsx",
  "src/components/public-info-shell.tsx",
  "src/components/hero-africa-globe.tsx",
  "src/lib/destination-homepages.ts",
] as const;

/**
 * Copy modules that feed the anonymous surfaces.
 *
 * `src/lib/seo/seo-registry.ts` is deliberately NOT scanned as copy: it is a
 * lookup table that still carries profiles for the withheld hosts, and those
 * profiles are made unreachable by the gate and the NEUTRAL metadata path
 * instead (asserted separately below). Scanning the table would flag entries no
 * visitor can reach.
 */
const PUBLIC_COPY_SOURCES: readonly string[] = [
  "src/app/governed-sign-in.tsx",
  "src/lib/seo/public-route-policy.ts",
] as const;

const ALL_PUBLIC_SOURCES = [...PUBLIC_ROUTE_SOURCES, ...PUBLIC_COMPONENT_SOURCES, ...PUBLIC_COPY_SOURCES].filter(
  (path) => {
    try {
      return statSync(join(repoRoot, path)).isFile();
    } catch {
      return false;
    }
  },
);

/**
 * Institutional proper nouns that must not appear in anonymous public copy.
 *
 * Case-sensitive on purpose: "The foundation of everything we do." is approved
 * value copy and must not fail this suite, while "BEYU Foundation" must.
 */
const FORBIDDEN_INSTITUTIONAL_TERMS = [
  "Family Trust",
  "Holding Company",
  "Country Holding",
  "Family Office",
  "BEYU Foundation",
  "Foundation",
  "family-office",
  "\"FOUNDATION\"",
] as const;

/** Internal platform vocabulary that must not appear in anonymous public copy. */
const FORBIDDEN_PLATFORM_TERMS = [
  "NOELIA",
  "Noelia",
  "HIVE",
  "RBAC",
  "ABAC",
  "Row Level Security",
  "TENANT ISOLATION",
  "tenant-isolated",
  "GlobalUserID",
  "hash-chained",
  "Hash-Chained",
  "control plane",
  "Control Plane",
  "constitutional kernel",
  "Global Campus",
] as const;

/** Every anonymous public route, and the source that renders it. */
const ROUTE_FILES: Readonly<Record<string, string>> = {
  "/": "src/app/page.tsx",
  "/about": "src/app/about/page.tsx",
  "/our-story": "src/app/our-story/page.tsx",
  "/sectors": "src/app/sectors/page.tsx",
  "/contact": "src/app/contact/page.tsx",
  "/news": "src/app/news/page.tsx",
  "/privacy": "src/app/privacy/page.tsx",
  "/terms": "src/app/terms/page.tsx",
  "/security": "src/app/security/page.tsx",
};

describe("confidentiality: the approved public surface", () => {
  it("approves exactly the routes the site actually publishes", () => {
    expect([...PUBLIC_SITE_ALLOWED_ROUTES].sort()).toEqual(Object.keys(ROUTE_FILES).sort());
    for (const pathname of Object.keys(ROUTE_FILES)) {
      expect(publicSurfaceStatus(pathname), pathname).toBe("APPROVED");
    }
  });

  it("withholds the ownership, stewardship and internal-architecture routes", () => {
    expect([...WITHHELD_PUBLIC_ROUTES].sort()).toEqual(
      ["/ecosystem", "/family-office", "/foundation", "/governance", "/innovation", "/noelia"].sort(),
    );
    for (const pathname of WITHHELD_PUBLIC_ROUTES) {
      expect(publicSurfaceStatus(pathname), pathname).toBe("WITHHELD_PENDING_APPROVAL");
    }
  });

  it("fails closed for any route it has not approved", () => {
    for (const pathname of ["/admin", "/launcher", "/os", "/hive", "/dashboard", "/internal", "/does-not-exist"]) {
      expect(publicSurfaceStatus(pathname), pathname).toBe("WITHHELD_PENDING_APPROVAL");
    }
    // The gate itself is `notFound()`, never a redirect and never a notice: a
    // 404 does not confirm that the withheld surface exists.
    expect(readSource("src/lib/public-surface-gate.ts")).toContain("notFound()");
    expect(readSource("src/lib/public-surface-gate.ts")).not.toContain("redirect(");
  });

  it("gates every withheld route in both the page body and its metadata", () => {
    for (const pathname of WITHHELD_PUBLIC_ROUTES) {
      const source = readSource(`src/app${pathname}/page.tsx`);
      const calls = source.match(/enforcePublicSurface\(/g) ?? [];
      // One call in the page component, one in generateMetadata: a gated body
      // with ungated metadata still leaks the institution through the <title>.
      expect(calls.length, `${pathname} gate call count`).toBeGreaterThanOrEqual(2);
      expect(source, `${pathname} gate target`).toContain(`enforcePublicSurface("${pathname}")`);
    }
  });

  it("approves exactly the four approved sectors and nothing else", () => {
    expect(PUBLIC_SECTORS.map((sector) => sector.name)).toEqual(["Health", "Finance", "Agriculture", "Ujenzi"]);
    for (const code of ["HEALTH", "FINANCE", "AGRICULTURE", "UJENZI"] as const) {
      expect(isPublicDestinationApproved(code), code).toBe(true);
    }
    for (const code of ["BEYU", "FOUNDATION", "FAMILY_OFFICE", "NOELIA_AI"] as const) {
      expect(isPublicDestinationApproved(code), code).toBe(false);
    }
  });
});

describe("confidentiality: no institutional structure in anonymous copy", () => {
  for (const path of ALL_PUBLIC_SOURCES) {
    it(`${path} publishes no ownership or stewardship structure`, () => {
      const source = renderedCopy(path);
      for (const term of FORBIDDEN_INSTITUTIONAL_TERMS) {
        expect(source.includes(term), `${path} must not contain ${JSON.stringify(term)}`).toBe(false);
      }
    });

    it(`${path} publishes no internal platform architecture`, () => {
      const source = renderedCopy(path);
      for (const term of FORBIDDEN_PLATFORM_TERMS) {
        expect(source.includes(term), `${path} must not contain ${JSON.stringify(term)}`).toBe(false);
      }
    });
  }
});

describe("confidentiality: no unverifiable claim reaches a public page", () => {
  /**
   * The brief forbids inventing legal names, licences, locations, acreage,
   * project counts, contract values, certifications, market leadership or
   * coverage claims. These patterns catch the shapes such a claim takes.
   */
  const FORBIDDEN_CLAIM_PATTERNS: readonly { pattern: RegExp; why: string }[] = [
    { pattern: /\b\d[\d,.]*\s*(?:patients|beds|facilities|clinics|hospitals)\b/i, why: "health volume claim" },
    { pattern: /\b\d[\d,.]*\s*(?:hectares|acres|tonnes|tons|farmers)\b/i, why: "agriculture volume claim" },
    { pattern: /\b\d[\d,.]*\s*(?:projects|contracts|kilometres|kilometers|roads)\b/i, why: "construction volume claim" },
    { pattern: /\b(?:USD|TZS|EUR|\$)\s?\d/i, why: "money figure" },
    { pattern: /\bmarket[- ]leading\b/i, why: "market leadership claim" },
    { pattern: /\b(?:ISO|IEC|LEED|EFQM)\s?\d{3,}/i, why: "unverified certification" },
    { pattern: /\blicensed by\b|\baccredited by\b/i, why: "unverified licence or accreditation" },
  ];

  for (const path of PUBLIC_ROUTE_SOURCES) {
    it(`${path} states no invented figure, licence or ranking`, () => {
      const source = readSource(path);
      for (const { pattern, why } of FORBIDDEN_CLAIM_PATTERNS) {
        expect(pattern.test(source), `${path}: ${why} matching ${pattern}`).toBe(false);
      }
    });
  }
});

describe("confidentiality: the public content registry stays a closed allowlist", () => {
  it("declares the public institution, four sectors and five values only", () => {
    const source = readSource("src/lib/public-site-content.ts");
    // The allowlist must be explicit — no "everything not denied is public".
    expect(source).toContain("PUBLIC_SITE_ALLOWED_ROUTES");
    expect(source).toContain("WITHHELD_PUBLIC_ROUTES");
    expect(source).toContain("isPublicSurfaceApproved");
    expect(source).toContain("isPublicDestinationApproved");
    // A withhold list that forgets a route fails open, so it must be enumerated.
    expect(WITHHELD_PUBLIC_ROUTES.length).toBe(6);
  });

  it("keeps the withheld pages on disk, un-deleted and un-modified in behaviour", () => {
    // Withholding is a publication decision, not a deletion: the authorised
    // internal functionality must still exist for the people who may use it.
    for (const pathname of WITHHELD_PUBLIC_ROUTES) {
      expect(statSync(join(repoRoot, `src/app${pathname}/page.tsx`)).isFile(), pathname).toBe(true);
    }
  });

  it("keeps the withheld hosts out of the sitemap and the SEO route policy", () => {
    const policy = readSource("src/lib/seo/public-route-policy.ts");
    for (const pathname of WITHHELD_PUBLIC_ROUTES) {
      expect(policy.includes(`pathname: "${pathname}"`), `${pathname} must not be an approved SEO route`).toBe(
        false,
      );
    }
    // The sitemap is built from the SEO route policy's static path list, so an
    // approved route is the only thing that can become a sitemap URL.
    const sitemap = readSource("src/app/sitemap.ts");
    expect(sitemap).toContain("sitemapStaticPaths");
    expect(sitemap).toContain("@/lib/seo/public-route-policy");
  });

  it("registers no internal API route as a public surface", () => {
    const apiDir = join(repoRoot, "src/app/api");
    const entries = readdirSync(apiDir, { recursive: true, encoding: "utf8" });
    expect(entries.length).toBeGreaterThan(0);
    for (const entry of entries) {
      if (!entry.endsWith("route.ts")) continue;
      expect(isPublicSurfaceApproved(`/api/${entry.replace(/\/route\.ts$/, "")}`), entry).toBe(false);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Rendered-output assertions                                                 */
/* -------------------------------------------------------------------------- */

/** Set BEYU_TEST_BASE_URL (and BEYU_TEST_CANONICAL_DOMAIN) to run these. */
const baseUrl = process.env.BEYU_TEST_BASE_URL;
const canonicalDomain = process.env.BEYU_TEST_CANONICAL_DOMAIN;

function get(pathname: string, host?: string): Promise<{ status: number; body: string }> {
  const url = new URL(baseUrl as string);
  return new Promise((resolve, reject) => {
    const request = httpRequest(
      {
        hostname: url.hostname,
        port: url.port,
        path: pathname,
        method: "GET",
        headers: host ? { host } : {},
      },
      (response) => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          body += chunk;
        });
        response.on("end", () => resolve({ status: response.statusCode ?? 0, body }));
      },
    );
    request.on("error", reject);
    request.end();
  });
}

/**
 * Visible text only. `<script>` blocks carry the React flight payload, which
 * duplicates visible copy; stripping them keeps a failure message readable
 * while still testing exactly what a visitor is shown.
 */
function visibleText(html: string): string {
  return html.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<!--[^>]{0,12}-->/g, "");
}

const APPROVED_ROUTES = Object.keys(ROUTE_FILES);
const APPROVED_HOSTS = ["health", "finance", "agriculture", "ujenzi"] as const;
const WITHDRAWN_HOSTS = ["foundation", "familyoffice", "noelia"] as const;

const RENDERED_FORBIDDEN = [
  ...FORBIDDEN_INSTITUTIONAL_TERMS.filter((term) => /[A-Z]/.test(term)),
  ...FORBIDDEN_PLATFORM_TERMS,
] as const;

describe.skipIf(!baseUrl)("confidentiality: rendered public HTML", () => {
  it("serves every approved route without publishing institutional structure", async () => {
    for (const pathname of APPROVED_ROUTES) {
      const response = await get(pathname);
      expect(response.status, pathname).toBe(200);
      const text = visibleText(response.body);
      for (const term of RENDERED_FORBIDDEN) {
        expect(text.includes(term), `${pathname} must not render ${JSON.stringify(term)}`).toBe(false);
      }
    }
  }, 180_000);

  it("returns 404 for every withheld route, without confirming it exists", async () => {
    for (const pathname of WITHHELD_PUBLIC_ROUTES) {
      const response = await get(pathname);
      expect(response.status, pathname).toBe(404);
      // A 404 must not name what was withheld in a "not found" hint.
      expect(visibleText(response.body), pathname).not.toContain("withheld");
    }
  }, 180_000);

  it.skipIf(!canonicalDomain)(
    "serves a public homepage on the approved sector hosts only",
    async () => {
      for (const label of APPROVED_HOSTS) {
        const response = await get("/", `${label}.${canonicalDomain}`);
        expect(response.status, label).toBe(200);
        const text = visibleText(response.body);
        for (const term of RENDERED_FORBIDDEN) {
          expect(text.includes(term), `${label} must not render ${JSON.stringify(term)}`).toBe(false);
        }
      }

      for (const label of WITHDRAWN_HOSTS) {
        const response = await get("/", `${label}.${canonicalDomain}`);
        expect(response.status, label).toBe(200);
        const text = visibleText(response.body);
        // It resolves, but only to the institutional sign-in, and it declares
        // itself unindexable rather than describing an unpublished institution.
        expect(text, label).toContain("Sign in");
        expect(response.body, label).toContain('content="noindex, nofollow, nocache"');
        for (const term of RENDERED_FORBIDDEN) {
          expect(text.includes(term), `${label} must not render ${JSON.stringify(term)}`).toBe(false);
        }
      }
    },
    180_000,
  );
});
