/**
 * BEYU OS request proxy — the ONE hostname-aware routing layer.
 *
 * Adapter only. Every decision is made by the pure, unit-tested
 * `decideProxyAction()` in `src/lib/canonical-hosts.ts`; this file turns a
 * `NextRequest` into request facts and a `ProxyAction` into a response.
 *
 * What it does (and the complete list of what it does):
 *   1. refuses unsafe-method requests whose `Origin` is foreign (CSRF
 *      hardening across the canonical hosts; no CORS header is ever added);
 *   2. returns an information-free 404 for the Foundation organization route
 *      on another canonical destination host (Foundation is never treated as
 *      an OS-owned path);
 *   3. on a canonical OS/surface host, redirects paths owned by a DIFFERENT
 *      canonical Sector OS to that OS's canonical host — same path, target
 *      host built from the catalogue + `BEYU_CANONICAL_DOMAIN`, never from the
 *      request; cannot loop because the target host owns the path;
 *   4. passes everything else through unchanged.
 *
 * What it never does: it reads no cookie, resolves no session, touches no
 * database, and grants nothing. A hostname selects a home; the route's own
 * server-side gate (session → tenant → entity → country → classification →
 * RBAC/ABAC → permission → policy → OS authorization → RLS) decides access on
 * every request, on every host, exactly as before this file existed.
 *
 * When `BEYU_CANONICAL_DOMAIN` is not configured, no host resolves to a
 * destination and only the Origin check is active.
 */
import { NextResponse, type NextRequest } from "next/server";
import { canonicalHostOptionsFromEnvironment, decideProxyAction } from "@/lib/canonical-hosts";
import { isPrivateSeoPath } from "@/lib/seo/public-route-policy";

/**
 * Search directives are defense in depth only. They never substitute for the
 * server-side authentication, authorization, tenant and RLS controls enforced
 * by the actual route handlers.
 */
function nextWithSeoBoundary(pathname: string): NextResponse {
  const response = NextResponse.next();
  if (isPrivateSeoPath(pathname)) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive, nosnippet");
  }
  return response;
}

export function proxy(request: NextRequest): NextResponse {
  const action = decideProxyAction(
    {
      host: request.headers.get("host"),
      pathname: request.nextUrl.pathname,
      method: request.method,
      origin: request.headers.get("origin"),
      protocol: request.nextUrl.protocol,
      port: request.nextUrl.port,
    },
    canonicalHostOptionsFromEnvironment(),
  );

  switch (action.kind) {
    case "FORBIDDEN":
      // Uniform and information-free: no detail about which origins are trusted.
      return new NextResponse("Forbidden", {
        status: 403,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
      });
    case "NOT_FOUND":
      // Uniform and information-free: no route, session, or authority detail.
      return new NextResponse("Not Found", {
        status: 404,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
      });
    case "REDIRECT": {
      const location = new URL(action.location);
      location.search = request.nextUrl.search;
      return NextResponse.redirect(location, action.status);
    }
    default:
      return nextWithSeoBoundary(request.nextUrl.pathname);
  }
}

export const config = {
  // Framework internals and the large brand raster assets are never routed.
  // `/noelia/*` remains in scope because it contains protected internal
  // namespaces as well as public icon assets; public assets simply receive a
  // normal pass-through response while protected paths receive noindex headers.
  // Everything else — pages, the Health mount, the launcher and the API — passes
  // through the one decision function.
  matcher: ["/((?!_next/static|_next/image|brand/|favicon\\.ico|manifest\\.webmanifest|NOELIA\\.png).*)"],
};
