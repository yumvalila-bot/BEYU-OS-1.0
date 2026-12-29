/**
 * THE BEYU SIGN-IN SURFACE — the ONE presentation layer, pinned.
 *
 * This suite is the executable half of the sign-in contract:
 *
 *   A. It is a REAL interface — a form, labelled inputs, real buttons — and
 *      never an image rendered as the page with a decorative overlay.
 *   B. The institutional composition is reproduced: the authoritative emblem,
 *      the wordmark, the motto headline ("Bridging Care. Building Trust."), the
 *      destination's own public name on a sector host, the five APPROVED values,
 *      and the card (Welcome / Username / Password / Forgot Password? / Cancel /
 *      Enter).
 *   C. The canonical palette is used, and the ONE deliberate deviation (an
 *      accessible gold for small text on light surfaces) is the only one.
 *   D. Security is not traded for visual fidelity: the password is never
 *      persisted client-side, "Cancel" and "Forgot Password?" do something real,
 *      success is only ever the server's own answer, and the step-up field is
 *      never removed from the credential path.
 *   E. Nothing external is pulled in (no CDN font, no remote image), the
 *      reference PNG is not shipped to the browser, and nothing that used to
 *      live here and should not — the hospital framing and the platform
 *      capability strip — has come back.
 *
 * WHAT CHANGED, AND WHY THIS FILE WAS REWRITTEN
 *   This suite used to pin the copy of a supplied reference PNG: "Transforming
 *   Healthcare for Generations", "A legacy of trust. A future of better health",
 *   a five-pillar block ending in "Shaping a healthier environment", a drawn
 *   hospital campus and a six-item capability strip reading "AI Powered
 *   Insights", "Cloud Native", "Connected Ecosystem". Three problems, all
 *   recorded in the public-experience register:
 *
 *     · it framed the whole institution as a healthcare provider on all four
 *       doors, including Finance, Agriculture and Ujenzi (C-17, V-07);
 *     · the capability strip was unapproved platform marketing on an anonymous
 *       page, and named capabilities no visitor can verify (C-19, V-08);
 *     · the surface was on the previous design system, not the one the
 *       redesign established everywhere else (V-09).
 *
 *   The copy is now taken from the approved registers — `PUBLIC_VALUES` for the
 *   five values, `PUBLIC_SECTORS` for the four sectors, `publicDestinationName()`
 *   for the name over the door — so the sign-in cannot drift from the public
 *   pages. Those rows of the approval register remain marked "☐ approve": this
 *   suite tests that the PROPOSED implementation is what is rendered, not that a
 *   human has signed it.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { request as httpRequest } from "node:http";
import { apiGet, apiPost, baseUrl, serverAvailable } from "../helpers/http";
import { PUBLIC_SECTORS, PUBLIC_VALUES } from "@/lib/public-site-content";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const source = (...parts: string[]) => readFileSync(path.join(ROOT, ...parts), "utf8");
/** Source with comments removed — these assertions are about code, not prose. */
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

/** Collapse React's SSR text-node separators and decode the few entities the
 *  reference copy needs, so an assertion tests the rendered words. */
const text = (html: string) =>
  html
    .replace(/<!--[^>]{0,8}-->/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&ldquo;/g, "\u201c")
    .replace(/&rdquo;/g, "\u201d");

const SURFACE = code(source("src", "app", "login-surface.tsx"));
const FORM = code(source("src", "app", "sign-in-form.tsx"));
const PAGE = code(source("src", "app", "page.tsx"));
const GOVERNED = code(source("src", "app", "governed-sign-in.tsx"));
const RECOVERY_PAGE = code(source("src", "app", "forgot-password", "page.tsx"));
const RECOVERY_ROUTE = code(source("src", "app", "api", "v1", "auth", "recovery", "request", "route.ts"));
const GLOBALS = source("src", "app", "globals.css");
const available = Boolean(process.env.BEYU_TEST_BASE_URL);
/** The canonical domain gates the destination-host contract on the server. */
const canonicalDomain = process.env.BEYU_TEST_CANONICAL_DOMAIN;

/**
 * GET a path with an explicit `Host` header.
 *
 * `fetch` cannot set `Host` (it is a forbidden header name), so the canonical
 * Host contract can only be exercised over `node:http` — the same mechanism the
 * canonical-host suite uses.
 */
function getWithHost(path: string, host: string): Promise<{ status: number; body: string }> {
  const url = new URL(baseUrl());
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      { hostname: url.hostname, port: url.port, path, method: "GET", headers: { host } },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => (body += chunk));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
      },
    );
    req.on("error", reject);
    req.end();
  });
}

/* -------------------------------------------------------------------------- */

describe("A. the login page is a real interface, not the reference image", () => {
  it("builds the page from semantic elements, and the form is a real form", () => {
    expect(SURFACE).toContain("<main");
    expect(SURFACE).toContain("<header");
    expect(SURFACE).toContain("<section");
    expect(FORM).toContain("<form onSubmit={submit}");
    expect(FORM).toContain('type="submit"');
    for (const id of ["beyu-signin-email", "beyu-signin-password", "beyu-signin-mfa"]) {
      expect(FORM, id).toContain(`id="${id}"`);
    }
    // Native validation semantics preserved on the credential fields.
    expect(FORM).toContain('type="email"');
    expect(FORM).toContain('autoComplete="username"');
    expect(FORM).toContain('autoComplete="current-password"');
  });

  it("never renders the reference artwork as the page or via injected markup", () => {
    for (const [name, file] of [
      ["login-surface", SURFACE],
      ["sign-in-form", FORM],
      ["page", PAGE],
      ["governed-sign-in", GOVERNED],
    ] as const) {
      expect(file, name).not.toContain("dangerouslySetInnerHTML");
      expect(file, name).not.toMatch(/BEYU LOGIN PAGE/i);
      expect(file, name).not.toMatch(/background(-image)?:\s*url\(/i);
    }
    // The reference is a repository-root artefact, not a served asset.
    expect(existsSync(path.join(ROOT, "public", "BEYU LOGIN PAGE .png"))).toBe(false);
  });

  it("pulls in nothing external — every asset is same-origin", () => {
    for (const [name, file] of [
      ["login-surface", SURFACE],
      ["sign-in-form", FORM],
      ["forgot-password", RECOVERY_PAGE],
    ] as const) {
      expect(file, name).not.toMatch(/https?:\/\/(?!www\.w3\.org)/);
    }
  });
});

describe("B. the institutional composition is reproduced", () => {
  it("carries the institutional statement block, in approved vocabulary", () => {
    // The motto — canonical since before this change, and the institution's own
    // line rather than a provider's.
    expect(SURFACE).toContain("Bridging Care. Building Trust.");
    expect(SURFACE).toContain("Building a great Africa through");
    expect(SURFACE).toContain("technology, compassion and excellence");
    expect(SURFACE).toContain("Dar es Salaam, Tanzania");
  });

  it("says which door this is: the institution's sectors, or the host's own name", () => {
    // C-18 replaced "HEALTHCARE ● GOVERNANCE ● TRUST ● INNOVATION" — a list of
    // four abstractions, two of which were never sectors — with the institution's
    // actual scope. On a sector host the caller passes that sector's public name.
    expect(SURFACE).toContain("eyebrow?: readonly string[]");
    expect(SURFACE).toContain("destination?: string");
    expect(SURFACE).toContain("PUBLIC_SECTORS.map((sector) => sector.name.toUpperCase())");
    // C-17: the motto stands alone, and the door is named underneath it.
    expect(SURFACE).toContain("beyu-gold-ink");
    expect(GOVERNED).toContain("<LoginHero");
    expect(GOVERNED).toContain("isPublicSectorCode(d.code)");
  });

  it("renders the five APPROVED values, from the approved register", () => {
    // One source of truth: the surface imports the register instead of holding a
    // second copy of it.
    expect(SURFACE).toContain('from "@/lib/public-site-content"');
    expect(SURFACE).toContain("PUBLIC_VALUES.map(");
    expect(SURFACE).toContain("copy: value.statement");
    // ONE source of truth: not one approved statement is pasted into this file.
    // (Section E proves the statements reach the rendered page; this proves the
    // page cannot drift from the register.)
    for (const value of PUBLIC_VALUES) {
      expect(SURFACE, value.statement).not.toContain(value.statement);
    }
    expect(SURFACE).toContain("OUR VALUES");
  });

  it("renders the card, its actions and the ONE shared form's copy", () => {
    expect(SURFACE).toContain("Welcome");
    expect(SURFACE).toContain("Log in to access your account");
    expect(FORM).toContain("Enter your username");
    expect(FORM).toContain("Enter your password");
    expect(FORM).toContain("Forgot Password?");
    expect(FORM).toContain("Cancel");
  });

  it("names the institution behind the door — and nothing it cannot substantiate", () => {
    // C-19: the institutional band replaced the drawn hospital campus and the
    // six-capability strip. It reports the four approved public sectors, the
    // governed notices and the legal links, from the register.
    expect(SURFACE).toContain("export function LoginInstitutionalBand");
    expect(SURFACE).toContain("PUBLIC_SECTORS.map((sector) => (");
    expect(SURFACE).toContain("THE INSTITUTION");
    // C-22 vocabulary: the footer's enquiry route is named for what it is.
    expect(SURFACE).toContain("Institutional enquiries");
    expect(SURFACE).toContain('href="/privacy"');
    expect(SURFACE).toContain('href="/terms"');
    expect(SURFACE).toContain('href="/security"');
    expect(SURFACE).toContain("BEYU");
  });

  it("does not bring back the hospital framing or the capability strip", () => {
    for (const retired of [
      "Transforming Healthcare for",
      "A legacy of trust. A future of better health.",
      "HEALTHCARE ● GOVERNANCE ● TRUST ● INNOVATION",
      "HEALTHCARE",
      "OUR PILLARS",
      "AI Powered",
      "Cloud Native",
      "Connected Ecosystem",
      "Patient Centered",
      "CARE | TRUST | INNOVATION",
      "BEYU platform capabilities",
    ]) {
      expect(SURFACE, retired).not.toContain(retired);
    }
    // The decorative marks that carried the clinical metaphor are gone, not
    // merely hidden: a cross, a capsule, a helix and a vital-sign trace.
    expect(SURFACE).not.toContain("CampusArtwork");
    expect(SURFACE).not.toMatch(/function (HexField|EcgLine|Laurel|Sparkle)\b/);
    expect(SURFACE).not.toMatch(/BEYU_LOGIN_FEATURES|FeatureGlyph/);
    // …and neither did the band's old accessible name come back.
    expect(SURFACE).not.toContain('aria-label=\"BEYU platform capabilities\"');
    expect(SURFACE).toContain('aria-label="The institution this sign-in belongs to"');
  });

  it("presents the authoritative emblem, never a redrawn symbol", () => {
    expect(SURFACE).toContain("BeyuOsLogo");
    expect(SURFACE).toContain("BEYU — official emblem");
    expect(SURFACE).not.toMatch(/family-trust-logo|BEYU_FAMILY_TRUST_ASSETS/);
    // Every hand-drawn mark here is decorative: no accessible name leaks in.
    expect(SURFACE).toContain('aria-hidden="true"');
  });
});

describe("C. canonical palette, with the one documented contrast correction", () => {
  it("uses institutional navy and gold", () => {
    expect(SURFACE).toContain("#0B1F4D");
    expect(SURFACE).toContain("#d4a017");
    expect(GLOBALS).toContain("--beyu-institutional-navy: #0B1F4D");
    expect(GLOBALS).toContain("--beyu-institutional-gold: #D4A017");
  });

  it("uses the accessible gold ONLY for small text on light surfaces, and says why", () => {
    expect(GLOBALS).toContain("--beyu-gold-ink: #8a6a12");

    /**
     * The contrast claim is COMPUTED, not matched as a literal.
     *
     * The old assertion required the string "4.60:1" to appear in the stylesheet.
     * The token was correct all along — #8a6a12 on the page surface #f7f9fc
     * measures 4.80:1 — but the comment quoted a slightly stale figure, so the
     * test failed on prose while the accessibility property it exists to protect
     * held. Recomputing WCAG 2.1 relative luminance from the two tokens means the
     * assertion can only pass while the actual ratio clears AA, and it cannot
     * drift when a comment is reworded.
     */
    const channel = (value: number): number => {
      const c = value / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    const luminance = (hex: string): number => {
      const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    };
    const ratio = (a: string, b: string): number => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    const goldInk = GLOBALS.match(/--beyu-gold-ink:\s*#([0-9a-fA-F]{6})/)?.[1];
    const surface = GLOBALS.match(/--beyu-surface:\s*#([0-9a-fA-F]{6})/)?.[1];
    expect(goldInk).toBeDefined();
    expect(surface).toBeDefined();
    // WCAG AA for normal-size text.
    expect(ratio(goldInk!, surface!)).toBeGreaterThanOrEqual(4.5);
    // And the brand gold is NOT used as small text: it would fail.
    const brandGold = GLOBALS.match(/--beyu-gold:\s*#([0-9a-fA-F]{6})/)?.[1];
    expect(ratio(brandGold!, surface!)).toBeLessThan(4.5);
    // The login surfaces consume it for text; the brand gold stays the graphic accent.
    expect(SURFACE).toContain("beyu-gold-ink");
    expect(SURFACE).toContain("text-[#d4a017]");
  });
});

describe("D. security is not traded for visual fidelity", () => {
  it("never persists the password anywhere client-side", () => {
    expect(FORM).not.toMatch(/localStorage|sessionStorage|document\.cookie|indexedDB/);
    expect(FORM).not.toMatch(/console\.(log|info|warn|debug|error)/);
    expect(FORM).not.toMatch(/password\s*[:=]\s*[`"'][^`"']*[`"']\s*;?\s*$/m);
    // The password only ever exists as state, and only ever leaves in the body.
    expect(FORM).toContain("JSON.stringify({ email, password, mfaCode })");
  });

  it("keeps the second factor in the credential path", () => {
    // Hidden is not removed: the field, its label, its autocomplete and its
    // help association stay in the server-rendered document.
    expect(FORM).toContain("hidden={!mfaVisible}");
    expect(FORM).toContain('autoComplete="one-time-code"');
    expect(FORM).toContain('aria-describedby="beyu-signin-mfa-help beyu-signin-error"');
    expect(FORM).toContain('name="mfaCode"');
    // …and the server's own refusal reveals it rather than the page guessing.
    expect(FORM).toContain('code === "MFA_REQUIRED"');
  });

  it("Cancel is a real action and navigates nowhere", () => {
    expect(FORM).toContain("function cancel()");
    expect(FORM).toContain("onClick={cancel}");
    const cancelBody = FORM.slice(FORM.indexOf("function cancel()"), FORM.indexOf("const field ="));
    expect(cancelBody).not.toMatch(/router\.push|window\.location|fetch\(/);
    expect(cancelBody).toContain("setPassword(\"\")");
    expect(cancelBody).toContain("setError(null)");
  });

  it("only reports success after the server said so", () => {
    const submit = FORM.slice(FORM.indexOf("async function submit"), FORM.indexOf("function cancel()"));
    const guard = submit.indexOf("if (!res.ok)");
    const push = submit.indexOf("router.push(");
    expect(guard).toBeGreaterThan(-1);
    expect(push).toBeGreaterThan(guard);
    // The landing is re-validated as a same-origin path, never taken from input.
    expect(submit).toContain('/^\\/(?!\\/)/.test(landing) ? landing : "/os"');
    expect(submit).not.toMatch(/URLSearchParams|searchParams|window\.location/);
    // Duplicate submissions are prevented, not merely discouraged.
    expect(submit).toContain("if (busy) return;");
  });

  it("Forgot Password? reaches a real governed recovery surface", () => {
    expect(FORM).toContain('href="/forgot-password"');
    expect(existsSync(path.join(ROOT, "src", "app", "forgot-password", "page.tsx"))).toBe(true);
    expect(existsSync(path.join(ROOT, "src", "app", "api", "v1", "auth", "recovery", "request", "route.ts"))).toBe(true);
    // The recovery path is a REQUEST recorder: it changes no credential, opens
    // no session and sets no cookie.
    expect(RECOVERY_ROUTE).not.toMatch(/passwordHash|hashPassword|verifyPassword|createSession|newSessionValues/);
    expect(RECOVERY_ROUTE).not.toMatch(/jar\.set|SESSION_COOKIE|cookies\(\)/);
    // It reuses the existing ledger/event infrastructure rather than adding any.
    expect(RECOVERY_ROUTE).toContain("recordAudit");
    expect(RECOVERY_ROUTE).toContain("publishEvent");
    expect(RECOVERY_ROUTE).toContain("withDatabaseRlsContext");
    // Uniform answer: one message, no account oracle.
    expect(RECOVERY_ROUTE).toContain("ACCEPTED_MESSAGE");
    expect(RECOVERY_ROUTE).not.toMatch(/notFound\(\)|404/);
  });

  it("keeps the ONE shared form: no second sign-in implementation appeared", () => {
    // The presentation layer never authenticates, and the surfaces never
    // re-implement the form.
    expect(SURFACE).not.toMatch(/fetch\(|\/api\/v1\/auth\/login/);
    // The root page DELEGATES the credential form to the governed sign-in, which
    // renders the one shared <SignInForm>. Asserting `<SignInForm` directly on the
    // page enforced a layout that does not exist (and which an unused import had
    // been faking): what the contract actually requires is that the page routes
    // through the shared form rather than re-implementing one.
    expect(PAGE).toMatch(/<GovernedSignIn|<SignInForm/);
    expect(PAGE).not.toMatch(/type="password"|<input[^>]*name="password"/);
    // Hybrid entry contract, as of the public-homepage completion: `/` is a
    // PUBLIC HOMEPAGE for an anonymous visitor — the BEYU central homepage on
    // the configured control-plane host and that destination's own public
    // homepage on a canonical destination host — and the governed sign-in on
    // every NEUTRAL host. `/sign-in` remains the one governed sign-in on every
    // hostname. A destination-aware sign-in is NOT a marketing homepage, so the
    // two states are separate branches here and neither is a second
    // authentication implementation.
    expect(PAGE).toContain('variant === "homepage"');
    expect(PAGE).toContain('if (canonicalHost.kind === "CONTROL_PLANE")');
    expect(PAGE).toContain("<DestinationHomepage");
    expect(PAGE).toContain("<MarketingPage");
    // The NEUTRAL host keeps the governed control-plane sign-in: no homepage
    // branch may fire without a selected destination that is APPROVED for public
    // presentation. X10 added the allowlist to this condition, so a withdrawn
    // destination host resolves to the institutional sign-in instead of a
    // homepage — the guard is now stricter, not looser.
    expect(PAGE).toContain("if (selectedDestination && publicDestination)");
    expect(PAGE).toContain("<GovernedSignIn");
    expect(PAGE).not.toContain("ControlPlaneSignIn");
    expect(GOVERNED).toContain("<SignInForm");
    expect(GOVERNED).not.toMatch(/fetch\(|\/api\/v1\/auth\/login/);
    // A hostname may only be read through the ONE server helper, whose
    // consumers are enumerated by canonical-host-security.test.ts — the login
    // surface must not become a tenth one.
    expect(SURFACE).not.toMatch(/canonical-host|canonicalHostForRequest|\bhost\b\s*[:=]\s*h\.get/);
  });
});

describe("E. the rendered surface (live server)", () => {
  it.skipIf(!available)("serves the reference login page unauthenticated", async () => {
    // The reference surface is the SIGN-IN page, and it is served on every
    // canonical host. `/` is the BEYU control-plane home: it renders the
    // destination sign-in only for a destination Host, and otherwise renders
    // HomePageContent. Requesting `/` with no Host header asserted the marketing
    // home for a login-page contract — the suite never saw the form it describes.
    // `/sign-in` is the canonical URL for this surface on all eight hostnames
    // (src/app/sign-in/page.tsx delegates to the one implementation), so assert
    // the contract there.
    //
    // The Host matters as much as the path: the ONE implementation
    // (src/app/page.tsx) renders the reference surface for a DESTINATION host
    // and the BEYU control-plane home for the apex/NEUTRAL host. So this asserts
    // the contract on a destination hostname, which is where it lives.
    const host = canonicalDomain ? `health.${canonicalDomain}` : "health.beyu.co.tz";
    const res = await getWithHost("/sign-in", host);
    expect(res.status).toBe(200);
    const body = text(res.body);
    for (const marker of [
      "Welcome",
      "Log in to access your account",
      "OUR VALUES",
      "Bridging Care. Building Trust.",
      "Building a great Africa through",
      "technology, compassion and excellence",
      "THE INSTITUTION",
      "Institutional enquiries",
      "Enter",
      "Cancel",
      "Forgot Password?",
      "Enter your username",
      "Enter your password",
    ]) {
      expect(body, marker).toContain(marker);
    }
    // The five values and the four sectors come from the approved registers, and
    // they are what a visitor actually reads — not a copy held in the component.
    for (const value of PUBLIC_VALUES) {
      expect(body, value.title).toContain(value.title);
      expect(body, value.statement).toContain(value.statement);
    }
    for (const sector of PUBLIC_SECTORS) {
      expect(body, sector.name).toContain(sector.name);
      expect(body, sector.category).toContain(sector.category);
    }
    // This is the HEALTH host, so the door says so — with its public name.
    expect(body).toContain("BEYU HEALTH");
    // Nothing retired may reappear on the rendered page either.
    for (const retired of [
      "Transforming Healthcare for",
      "A legacy of trust. A future of better health.",
      "HEALTHCARE ● GOVERNANCE ● TRUST ● INNOVATION",
      "OUR PILLARS",
      "AI Powered",
      "Cloud Native",
      "Connected Ecosystem",
      "Patient Centered",
      "CARE | TRUST | INNOVATION",
    ]) {
      expect(body, retired).not.toContain(retired);
    }
    // The authoritative asset — never a substitute, never the reference PNG.
    expect(res.body).toContain("/brand/beyu-os-logo.png");
    expect(res.body).not.toContain("BEYU LOGIN PAGE");
    // Real controls, present in the server-rendered HTML.
    expect(res.body).toContain("<form");
    expect(res.body).toContain('type="password"');
    expect(res.body).toContain('id="beyu-signin-mfa"');
    expect(res.body).toContain('for="beyu-signin-mfa"');
    expect(res.body).toContain("viewport");
  });

  it.skipIf(!available)("serves the governed recovery page and refuses nothing silently", async () => {
    const page = await apiGet("/forgot-password", null);
    expect(page.status).toBe(200);
    expect(text(page.html)).toContain("Recovery is a governed administrative action");
    expect(page.html).toContain('id="beyu-recovery-identifier"');
    // Real endpoint (not a decorative link target).
    expect(page.html).toContain("Request recovery");
  });

  it.skipIf(!available)("records a recovery request without revealing whether the identity exists", async () => {
    const unknown = await apiPost(
      "/api/v1/auth/recovery/request",
      { identifier: "no-such-identity@beyu.os" },
      {},
    );
    expect([202, 422, 429]).toContain(unknown.status);
    if (unknown.status === 202) {
      const body = unknown.body as { data?: { accepted?: boolean; message?: string } };
      expect(body.data?.accepted).toBe(true);
      expect(body.data?.message ?? "").toContain("If that identity exists");
    }
    // No session is minted by a recovery request, and no credential is returned.
    expect(unknown.headers.getSetCookie()).toEqual([]);
    expect(JSON.stringify(unknown.body)).not.toMatch(/password|secret|token/i);
  });
});
