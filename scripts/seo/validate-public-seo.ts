#!/usr/bin/env npx tsx
/**
 * Read-only BEYU public SEO monitor.
 *
 * `--source-only` validates policy/registry invariants without pretending that
 * HTTP, sitemap, or link checks ran. Without it, the script probes the eight
 * public hosts (or a local test server supplied through BEYU_SEO_BASE_URL).
 * It never authenticates, writes data, submits sitemaps, or calls third-party
 * APIs.
 */
import http from "node:http";
import https from "node:https";
import { URL } from "node:url";
import { resolveCanonicalHost } from "../../src/lib/canonical-hosts";
import { classifySeoVisibility, isPrivateSeoPath, sitemapStaticPaths } from "../../src/lib/seo/public-route-policy";
import { SEO_DESTINATION_REGISTRY, canonicalSeoUrl, seoProfileForResolution } from "../../src/lib/seo/seo-registry";
import { destinationJsonLd } from "../../src/lib/seo/structured-data";

type Scope = "all" | "sitemap" | "links";
type HttpResult = { status: number; headers: http.IncomingHttpHeaders; body: string; url: string };
type Check = { destination: string; check: string; status: "PASS" | "FAIL" | "NOT_RUN"; detail: string };

const CANONICAL_HOSTS = [
  "www.beyu.co.tz",
  "health.beyu.co.tz",
  "finance.beyu.co.tz",
  "agriculture.beyu.co.tz",
  "ujenzi.beyu.co.tz",
  "noelia.beyu.co.tz",
  "familyoffice.beyu.co.tz",
  "foundation.beyu.co.tz",
] as const;

const args = new Set(process.argv.slice(2));
const sourceOnly = args.has("--source-only");
const scope: Scope = args.has("--scope=sitemap") ? "sitemap" : args.has("--scope=links") ? "links" : "all";
const configuredBase = process.env["BEYU_SEO_BASE_URL"]?.trim();
const base = configuredBase ? new URL(configuredBase) : null;
const checks: Check[] = [];

function record(destination: string, check: string, status: Check["status"], detail: string): void {
  checks.push({ destination, check, status, detail });
}

function request(host: string, path: string): Promise<HttpResult> {
  const requestUrl = base ? new URL(path, base) : new URL(`https://${host}${path}`);
  const client = requestUrl.protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    const req = client.request(
      requestUrl,
      {
        method: "GET",
        headers: {
          Accept: "text/html,application/xml,text/plain;q=0.9,*/*;q=0.1",
          // This maps every canonical host to a local server in CI without
          // altering DNS. For direct production monitoring it equals the URL host.
          Host: host,
          "User-Agent": "BEYU-SEO-Monitor/1.0 (+read-only)",
        },
        timeout: 20_000,
      },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          body += chunk;
        });
        res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body, url: requestUrl.toString() }));
      },
    );
    req.on("timeout", () => req.destroy(new Error("request timed out")));
    req.on("error", reject);
    req.end();
  });
}

function locs(xml: string): string[] {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
}

function internalLinkTargets(html: string, sourceHost: string): URL[] {
  const candidates = [...html.matchAll(/\s(?:href|src)="([^"]+)"/gi)].map((match) => match[1]);
  const unique = new Map<string, URL>();
  for (const candidate of candidates) {
    if (candidate.startsWith("#") || /^(?:mailto:|tel:|javascript:|data:)/i.test(candidate)) continue;
    try {
      const target = new URL(candidate, `https://${sourceHost}/`);
      if (target.protocol !== "https:" || !target.hostname.endsWith(".beyu.co.tz")) continue;
      if (target.pathname.startsWith("/_next/")) continue;
      target.hash = "";
      unique.set(target.toString(), target);
    } catch {
      // Invalid URLs are reported by the caller only when they are an internal
      // BEYU candidate; malformed non-web values are ignored here.
    }
  }
  return [...unique.values()].slice(0, 150);
}

function runSourceValidation(): void {
  const options = { canonicalDomain: "beyu.co.tz", allowLocalhost: false };
  const profiles = Object.values(SEO_DESTINATION_REGISTRY);
  const titles = new Set(profiles.map((profile) => profile.homepageTitle));
  const descriptions = new Set(profiles.map((profile) => profile.description));
  record("Framework", "eight-destination registry", profiles.length === 8 ? "PASS" : "FAIL", `${profiles.length}/8 profiles`);
  record("Framework", "unique homepage titles", titles.size === 8 ? "PASS" : "FAIL", `${titles.size}/8 unique titles`);
  record("Framework", "unique homepage descriptions", descriptions.size === 8 ? "PASS" : "FAIL", `${descriptions.size}/8 unique descriptions`);

  for (const host of CANONICAL_HOSTS) {
    const resolution = resolveCanonicalHost(host, options);
    const profile = seoProfileForResolution(resolution);
    const homepage = canonicalSeoUrl(resolution, options, "/");
    const schema = destinationJsonLd(resolution, options);
    record(host, "canonical registry", profile && homepage === `https://${host}/` ? "PASS" : "FAIL", homepage ?? "missing");
    record(host, "structured data", schema ? "PASS" : "FAIL", schema ? "host-scoped JSON-LD graph" : "missing JSON-LD graph");
  }

  const hostile = ["evil.example", "family.beyu.co.tz", "unknown.beyu.co.tz", "a.health.beyu.co.tz", "health.beyu.co.tz.attacker.example"];
  const isolated = hostile.every((host) => {
    const resolution = resolveCanonicalHost(host, options);
    return !seoProfileForResolution(resolution) && canonicalSeoUrl(resolution, options, "/") === null;
  });
  record("Host isolation", "unknown/tenant/hostile hosts", isolated ? "PASS" : "FAIL", "no canonical SEO identity may resolve");

  const sensitivePathsAreDenied = ["/os", "/api/v1/auth/login", "/noelia/world-model", "/settings"].every(
    (path) => isPrivateSeoPath(path) && classifySeoVisibility(path) !== "PUBLIC_INDEXABLE",
  );
  record("Route policy", "private-route exclusion", sensitivePathsAreDenied ? "PASS" : "FAIL", "default-deny route classification");
  record(
    "Route policy",
    "static sitemap approval",
    sitemapStaticPaths().every((path) => classifySeoVisibility(path) === "PUBLIC_INDEXABLE") ? "PASS" : "FAIL",
    sitemapStaticPaths().join(", "),
  );
}

async function runSitemapChecks(host: string): Promise<void> {
  try {
    const response = await request(host, "/sitemap.xml");
    const contentType = String(response.headers["content-type"] ?? "");
    if (response.status !== 200) {
      record(host, "sitemap HTTP", "FAIL", `HTTP ${response.status}`);
      return;
    }
    if (!/xml/i.test(contentType) || !/<urlset\b/.test(response.body)) {
      record(host, "sitemap XML", "FAIL", `unexpected content type or urlset: ${contentType || "absent"}`);
      return;
    }
    const urls = locs(response.body);
    const seen = new Set<string>();
    const expectedOrigin = `https://${host}`;
    const invalid = urls.find((value) => {
      try {
        const parsed = new URL(value);
        return parsed.protocol !== "https:" || parsed.origin !== expectedOrigin || seen.has(value) || isPrivateSeoPath(parsed.pathname);
      } catch {
        return true;
      } finally {
        seen.add(value);
      }
    });
    record(host, "sitemap XML", invalid ? "FAIL" : "PASS", invalid ? `invalid sitemap URL: ${invalid}` : `${urls.length} host-scoped HTTPS URLs`);
  } catch (error) {
    record(host, "sitemap HTTP", "FAIL", error instanceof Error ? error.message : "request failed");
  }
}

async function runHostChecks(host: string): Promise<void> {
  try {
    const home = await request(host, "/");
    if (home.status !== 200) {
      record(host, "homepage HTTP", "FAIL", `HTTP ${home.status}`);
      return;
    }
    const canonical = `https://${host}/`;
    // Next serializes an origin-root canonical without a trailing slash in HTML;
    // both spellings normalize to the same URL. Non-root routes are exact.
    const rootCanonical = canonical.slice(0, -1);
    const hasCanonical =
      home.body.includes(`rel="canonical" href="${canonical}"`) || home.body.includes(`rel="canonical" href="${rootCanonical}"`);
    const hasOpenGraph =
      home.body.includes(`property="og:url" content="${canonical}"`) || home.body.includes(`property="og:url" content="${rootCanonical}"`);
    const hasTwitter = home.body.includes('name="twitter:card" content="summary_large_image"');
    const hasJsonLd = home.body.includes('type="application/ld+json"');
    record(host, "homepage canonical", hasCanonical ? "PASS" : "FAIL", hasCanonical ? canonical : "missing or cross-host canonical");
    record(host, "social metadata", hasOpenGraph && hasTwitter ? "PASS" : "FAIL", hasOpenGraph && hasTwitter ? "Open Graph + X card" : "missing Open Graph URL or X card");
    record(host, "structured data", hasJsonLd ? "PASS" : "FAIL", hasJsonLd ? "JSON-LD present" : "JSON-LD absent");

    if (scope === "all" || scope === "links") {
      const targets = internalLinkTargets(home.body, host);
      const failures: string[] = [];
      for (const target of targets) {
        const targetHost = target.host;
        const result = await request(targetHost, `${target.pathname}${target.search}`);
        if (result.status >= 400 || result.status === 0) failures.push(`${targetHost}${target.pathname} → ${result.status}`);
      }
      record(host, "internal links", failures.length === 0 ? "PASS" : "FAIL", failures.length === 0 ? `${targets.length} checked` : failures.slice(0, 5).join(", "));
    }
  } catch (error) {
    record(host, "homepage HTTP", "FAIL", error instanceof Error ? error.message : "request failed");
  }
}

async function runHttpValidation(): Promise<void> {
  for (const host of CANONICAL_HOSTS) {
    if (scope === "all" || scope === "links") await runHostChecks(host);
    if (scope === "all" || scope === "sitemap") await runSitemapChecks(host);
    try {
      const robots = await request(host, "/robots.txt");
      const protectedPaths = ["/os", "/api", "/sign-in"].every((path) => robots.body.includes(`Disallow: ${path}`));
      record(host, "robots policy", robots.status === 200 && protectedPaths ? "PASS" : "FAIL", robots.status === 200 ? "private namespaces listed" : `HTTP ${robots.status}`);
    } catch (error) {
      record(host, "robots policy", "FAIL", error instanceof Error ? error.message : "request failed");
    }
  }
}

function report(): void {
  console.log("BEYU ENTERPRISE SEO HEALTH REPORT");
  console.log(`Mode: ${sourceOnly ? "source-only" : base ? `HTTP via ${base.origin}` : "HTTP production"}`);
  for (const check of checks) console.log(`${check.status.padEnd(7)} ${check.destination} — ${check.check}: ${check.detail}`);
  const failures = checks.filter((check) => check.status === "FAIL");
  const notRun = checks.filter((check) => check.status === "NOT_RUN");
  console.log(`Summary: ${checks.length - failures.length - notRun.length} PASS, ${failures.length} FAIL, ${notRun.length} NOT_RUN.`);
  if (failures.length > 0) process.exitCode = 1;
}

async function main(): Promise<void> {
  runSourceValidation();
  if (sourceOnly) {
    record("HTTP monitoring", "sitemap, canonical, links", "NOT_RUN", "source-only mode; no network verification requested");
  } else {
    await runHttpValidation();
  }
  report();
}

void main();
