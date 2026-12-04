/**
 * POST /api/v1/communications/webhook/[provider] — a REFUSAL must look like a
 * refusal.
 *
 * WHY THIS SUITE EXISTS
 *   This is a public write endpoint: no session, no permission. Its only
 *   authentication is the provider's signature, so the refusal path is the
 *   security control and it must run on every forged request.
 *
 *   It did not. The refusal is audited, `audit_log` is RLS-protected, and the
 *   webhook runs with no request scope — so the audit INSERT itself violated the
 *   policy (42501 on row-level security), the refusal path threw, and the route's
 *   catch-all answered:
 *
 *     HTTP 503 {"code":"INGEST_UNAVAILABLE",
 *               "message":"The event could not be processed and may be retried."}
 *
 *   A forged webhook therefore told the attacker to retry, and the operator's
 *   logs recorded a processing outage rather than an authentication denial —
 *   the exact event they most need to see, both hidden and misclassified.
 *
 *   The fix scopes the refusal audit to the same short-lived platform scope the
 *   sign-in route uses for its tenant-less denials.
 *
 * WHAT THIS PINS
 *   - a forged/unsigned request is refused as an authentication failure;
 *   - it is never reported as an outage, so 503 must not be the answer to a
 *     request whose signature was simply wrong.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { serverAvailable } from "../helpers/http";

const available = await serverAvailable();
let base = "";

beforeAll(async () => {
  if (!available) return;
  const { baseUrl } = await import("../helpers/http");
  base = baseUrl();
});

/** Raw fetch: this endpoint takes no cookie and is deliberately unauthenticated. */
async function forge(provider: string, headers: Record<string, string>): Promise<{ status: number; body: any }> {
  const res = await fetch(`${base}/api/v1/communications/webhook/${provider}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify({ event: "forged", amount: 999_999 }),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

describe("communications webhook refusal", () => {
  it.skipIf(!available)("refuses a forged signature as authentication, not as an outage", async () => {
    const res = await forge("TWILIO", { "x-beyu-signature": "t=1,v1=deadbeef" });

    // An unknown/unconfigured provider must still be REFUSED, not 500/503.
    expect([400, 401, 403], `forged webhook answered ${res.status}: ${JSON.stringify(res.body)}`)
      .toContain(res.status);

    // The outage code is the specific defect: it means the refusal path threw
    // while trying to record the refusal.
    expect(res.body?.error?.code, "a forged webhook must not be reported as an ingestion outage")
      .not.toBe("INGEST_UNAVAILABLE");
    expect(res.status, "a forged webhook must not answer 503").not.toBe(503);
  }, 120_000);

  it.skipIf(!available)("refuses a forged Meta-style signature on the same boundary", async () => {
    const res = await forge("META", { "x-hub-signature-256": "sha256=deadbeef" });
    expect([400, 401, 403], `forged webhook answered ${res.status}: ${JSON.stringify(res.body)}`)
      .toContain(res.status);
    expect(res.status).not.toBe(503);
  }, 120_000);

  it.skipIf(!available)("refuses a non-JSON body without crashing", async () => {
    const res = await fetch(`${base}/api/v1/communications/webhook/TWILIO`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-beyu-signature": "t=1,v1=abc" },
      body: "not-json",
    });
    expect(res.status).not.toBe(503);
    expect(res.status).toBeLessThan(500);
  }, 120_000);
});
