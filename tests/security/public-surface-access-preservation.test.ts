/**
 * ACCESS PRESERVATION FOR THE WITHHELD ROUTES.
 *
 * THE QUESTION THIS ANSWERS
 *   PR #165 makes six public routes answer 404 (`/governance`, `/ecosystem`,
 *   `/innovation`, `/noelia`, `/foundation`, `/family-office`). An executive
 *   question follows immediately: did the redesign destroy legitimate access, or
 *   did it withdraw a *published website page* while leaving the institution's
 *   actual capability intact?
 *
 * THE ARCHITECTURE THIS PINS
 *   Those six names were PUBLIC WEBSITE PAGES — anonymous marketing surfaces that
 *   described internal architecture. They are not access paths. The capability
 *   they described lives under `/os/*`, which is a different surface with its own
 *   boundary: `src/app/os/layout.tsx` calls `requirePrincipal()` for every child,
 *   and the pages inside call `requireAccess(permission)` and scope their reads
 *   through the tenant context and RLS.
 *
 *   So the gate's 404 is identical for every viewer *by design*, and this test
 *   asserts that design rather than assuming it. It checks that:
 *
 *     1. the six superseded pages still EXIST (nothing was deleted),
 *     2. they still call the gate in body AND metadata,
 *     3. the gate's decision cannot depend on identity (it reads no session,
 *        cookie, header or principal),
 *     4. the internal surfaces that carry the capability still exist and are
 *        still guarded — at the layout for `/os` as a whole, and at the page for
 *        the four surfaces whose public page was withdrawn,
 *     5. the approved public pages remain anonymous (no guard), so this PR did
 *        not accidentally turn the public website into a members' area.
 *
 * WHAT THIS TEST CANNOT PROVE
 *   It does not sign anyone in. Behavioural proof for a real authenticated user —
 *   authorised and unauthorised, with an expired session and a foreign tenant —
 *   requires PostgreSQL, session fixtures and the API boundary, and is provided
 *   by `tests/authorization/*` in the PostgreSQL-backed CI job. The limitation is
 *   restated in `docs/public-experience/pr-165-authorized-access-verification.md`.
 */
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { enforcePublicSurface, publicSurfaceStatus } from "@/lib/public-surface-gate";
import { PUBLIC_SITE_ALLOWED_ROUTES, WITHHELD_PUBLIC_ROUTES } from "@/lib/public-site-content";

const ROOT = process.cwd();
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

/** The six public pages this PR withdrew, and the internal surface that carries each capability. */
const WITHDRAWN = [
  { publicRoute: "/governance", page: "src/app/governance/page.tsx", internal: "src/app/os/governance/page.tsx" },
  { publicRoute: "/noelia", page: "src/app/noelia/page.tsx", internal: "src/app/os/noelia/page.tsx" },
  { publicRoute: "/foundation", page: "src/app/foundation/page.tsx", internal: "src/app/os/foundation/page.tsx" },
  { publicRoute: "/family-office", page: "src/app/family-office/page.tsx", internal: "src/app/os/family/page.tsx" },
  // These two have no single internal page that replaces them; the capability is
  // distributed across /os (registry, federation, viz, workflow). They are still
  // asserted to exist as files and to be gated.
  { publicRoute: "/ecosystem", page: "src/app/ecosystem/page.tsx", internal: null },
  { publicRoute: "/innovation", page: "src/app/innovation/page.tsx", internal: null },
] as const;

const GUARD = /requireAccess|requirePrincipal|resolvePrincipal/;

describe("withheld public routes: nothing was deleted", () => {
  it.each(WITHDRAWN)("$publicRoute page file still exists", ({ page }) => {
    expect(existsSync(join(ROOT, page))).toBe(true);
  });

  it.each(WITHDRAWN)("$publicRoute is gated in the body and in generateMetadata", ({ page, publicRoute }) => {
    const source = read(page);
    expect(source).toContain("enforcePublicSurface");
    expect(source).toContain(`"${publicRoute}"`);
    // Both the metadata function and the component must reach the gate, or the
    // response body and the <head> could disagree about whether the page exists.
    const metadataCalls = /export async function generateMetadata[\s\S]*?enforcePublicSurface/.test(source);
    const bodyCalls = /export default[\s\S]*?enforcePublicSurface/.test(source);
    expect(metadataCalls, `${publicRoute} metadata gate`).toBe(true);
    expect(bodyCalls, `${publicRoute} body gate`).toBe(true);
  });

  it.each(WITHDRAWN)("$publicRoute actually answers 404 through the gate", ({ publicRoute }) => {
    expect(publicSurfaceStatus(publicRoute)).toBe("WITHHELD_PENDING_APPROVAL");
    let digest: unknown = null;
    try {
      enforcePublicSurface(publicRoute);
    } catch (error) {
      digest = (error as { digest?: string }).digest ?? String(error);
    }
    expect(String(digest)).toContain("404");
  });

  it("the register and the gate agree on exactly which routes are withheld", () => {
    const withheldFromRegister = [...WITHHELD_PUBLIC_ROUTES].sort();
    const withheldInThisTest = WITHDRAWN.map((entry) => entry.publicRoute).sort();
    expect(withheldFromRegister).toEqual(withheldInThisTest);
    for (const route of withheldInThisTest) {
      expect(PUBLIC_SITE_ALLOWED_ROUTES).not.toContain(route);
    }
  });
});

describe("the gate cannot depend on who is asking", () => {
  it("reads no session, cookie, header or principal", () => {
    // Comments are stripped first: the module's own prose explains that
    // authorization lives elsewhere (`@/lib/authz`), and a naive whole-file scan
    // would read that explanation as a dependency.
    const source = read("src/lib/public-surface-gate.ts")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    for (const identitySource of [
      "cookies(",
      "headers(",
      "resolvePrincipal",
      "requirePrincipal",
      "session",
      "authz",
      "DATABASE_URL",
    ]) {
      expect(source, `gate must not consult ${identitySource}`).not.toContain(identitySource);
    }
  });

  it("takes a pathname and nothing else", () => {
    // A signature that cannot receive a principal cannot vary by principal.
    const source = read("src/lib/public-surface-gate.ts");
    expect(source).toMatch(/export function enforcePublicSurface\(pathname: [^)]*\)/);
    expect(source).toMatch(/export function publicSurfaceStatus\(pathname: string\)/);
  });
});

describe("the capability itself is intact and still guarded", () => {
  it("the /os surface is protected at its layout, for every child route", () => {
    const layout = read("src/app/os/layout.tsx");
    expect(layout).toContain("requirePrincipal");
    expect(layout).toMatch(/await requirePrincipal\(\)/);
  });

  it.each(WITHDRAWN.filter((entry) => entry.internal !== null))(
    "$internal exists and enforces authorization",
    ({ internal, publicRoute }) => {
      expect(existsSync(join(ROOT, internal!)), `${publicRoute} internal surface`).toBe(true);
      const source = read(internal!);
      expect(source, `${internal} must still guard`).toMatch(GUARD);
    },
  );

  it("no internal operating surface was deleted from this branch", () => {
    // A pinned inventory of the /os directories. This PR is a public-website
    // change; if a future edit removes an internal surface, this fails rather
    // than being discovered by a user whose page is gone.
    const pinned = [
      "administration", "agriculture", "assurance", "audit", "audit-events", "blockchain",
      "capital", "commerce", "communications", "compliance", "constitution", "contracts",
      "documents", "events", "family", "federation", "finance", "foundation", "governance",
      "government-integrations", "hcm", "health", "identity", "legal", "mcm", "noelia",
      "notifications", "organization", "organization-ownership", "ownership", "registration",
      "registries", "registry", "risk", "security", "settings", "tax", "ujenzi", "viz",
      "waterfall", "workflow",
    ];
    for (const directory of pinned) {
      expect(existsSync(join(ROOT, "src/app/os", directory)), `src/app/os/${directory}`).toBe(true);
    }
  });
});

describe("the approved public pages are still anonymous", () => {
  it.each(["about", "our-story", "sectors", "contact", "news", "privacy", "terms", "security"])(
    "/%s requires no principal",
    (route) => {
      const source = read(`src/app/${route}/page.tsx`);
      expect(source).not.toMatch(GUARD);
    },
  );

  it("the published allowlist is still the nine approved routes", () => {
    expect([...PUBLIC_SITE_ALLOWED_ROUTES].sort()).toEqual(
      ["/", "/about", "/contact", "/news", "/our-story", "/privacy", "/sectors", "/security", "/terms"].sort(),
    );
  });
});
