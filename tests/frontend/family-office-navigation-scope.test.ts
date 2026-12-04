/**
 * The shared shell's navigation must be HONEST for every principal, and the
 * browser suite's assumptions must match the constitution.
 *
 * WHY THIS SUITE EXISTS
 *   `tests/browser/history-brand.spec.ts` drives the responsive drawer as
 *   `ceo@beyu.os` and asserts the drawer shows links to
 *   "/os/family/capital" and "/os/family/protection". It cannot: the Family
 *   Office capabilities are held by `family@beyu.os`, and the GROUP_CEO is
 *   deliberately NOT a holder. Advertising them to the CEO is precisely the
 *   dishonesty the navigation-honesty invariant forbids, and the pages refuse
 *   that principal with "Authorisation denied" when reached directly.
 *
 *   That suite never ran before (the root regression ahead of it failed first),
 *   so the mistake surfaced only once the earlier gate went green. This test
 *   records the CORRECT relationship at the transport level, where it can be
 *   checked on every commit without a browser:
 *
 *     - the Family Office holder sees the links and can open the pages;
 *     - the CEO does not see them advertised, and is denied if they navigate
 *       there anyway;
 *     - navigation and the page decision therefore agree for both principals.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { apiGet, isDeniedPage, login, serverAvailable } from "../helpers/http";

const available = await serverAvailable();

/** Every href the shell advertises in a rendered page. */
function navHrefs(html: string): string[] {
  return [...html.matchAll(/href="(\/os[^"]*)"/g)].map((match) => match[1]);
}

let family: string | null = null;
let ceo: string | null = null;

beforeAll(async () => {
  if (!available) return;
  family = await login("family@beyu.os");
  ceo = await login("ceo@beyu.os");
}, 240_000);

describe("Family Office navigation is scoped to its holder", () => {
  it.skipIf(!available)("the Family Office principal is offered the destinations it can open", async () => {
    const shell = await apiGet("/os", family);
    const links = navHrefs(shell.html);

    expect(links, "the Family Office holder must be offered family capital").toContain(
      "/os/family/capital",
    );
    expect(links, "the Family Office holder must be offered family protection").toContain(
      "/os/family/protection",
    );

    // And the offer must be true: the destination really opens.
    for (const href of ["/os/family/capital", "/os/family/protection"]) {
      const page = await apiGet(href, family);
      expect(page.status, `${href} did not render for its holder`).toBe(200);
      expect(isDeniedPage(page.html), `${href} was denied to its holder`).toBe(false);
    }
  }, 180_000);

  it.skipIf(!available)("the CEO is neither advertised nor granted the Family Office destinations", async () => {
    const shell = await apiGet("/os", ceo);
    const links = navHrefs(shell.html);

    // Least privilege: the group executive has no Family Office grant. The
    // sidebar must not suggest otherwise.
    expect(links, "the CEO must not be advertised family capital").not.toContain(
      "/os/family/capital",
    );
    expect(links, "the CEO must not be advertised family protection").not.toContain(
      "/os/family/protection",
    );

    // Direct access still yields the real governed denial, not a 404 and not an
    // empty shell — the authority is unchanged by what the UI shows.
    for (const href of ["/os/family/capital", "/os/family/protection"]) {
      const page = await apiGet(href, ceo);
      expect(page.status, `${href} must render the governed denial`).toBe(200);
      expect(isDeniedPage(page.html), `${href} must deny the CEO`).toBe(true);
    }
  }, 180_000);
});
