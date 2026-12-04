/**
 * GET /api/v1/system/payments-self-test — the assurance readout must survive its
 * own measurements over HTTP.
 *
 * WHY THIS SUITE EXISTS
 *   `runPaymentsSelfTest()` is a measurement, and several of its checks succeed
 *   BY FAILING: it attempts a write the runtime role must not be allowed to make
 *   and treats SQLSTATE 42501 as PASS. Postgres aborts the enclosing transaction
 *   on the first such error, after which every later statement in that
 *   transaction fails with 25P02 and measures nothing.
 *
 *   The module documents this and opens one scope per statement. That holds when
 *   a script calls it directly (no ambient context), which is the only path that
 *   was exercised. Over HTTP, `guarded()` has already opened a transaction and
 *   `src/db` resolves `db` to that transaction, so `scoped()` legitimately
 *   concluded "the caller has a context" and joined it — the self-test then
 *   poisoned the request transaction with its own deliberate privilege refusal
 *   and answered HTTP 500 instead of a report.
 *
 *   The endpoint is the deployment dashboard's assurance readout. A 500 there is
 *   not "the control failed", it is "the readout could not be taken", and the
 *   two must not be confused.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { apiGetJson, login, serverAvailable } from "../helpers/http";

const available = await serverAvailable();
let cookie: string | null = null;

beforeAll(async () => {
  if (!available) return;
  cookie = await login("admin@beyu.os");
}, 240_000);

describe("payments self-test over HTTP", () => {
  it.skipIf(!available)("answers with a report rather than failing on its own privilege probes", async () => {
    const res = await apiGetJson<{
      data?: {
        status?: string;
        scope?: string;
        checks?: { id: string; status: string; measured: string }[];
        contract?: string;
      };
    }>("/api/v1/system/payments-self-test", { cookie });

    // The measurement is allowed to find FAIL — several controls legitimately
    // read FAIL or BLOCKED without a provider credential. What it may not do is
    // fail to produce a report at all.
    expect(res.status, `self-test returned ${res.status}: ${JSON.stringify(res.body).slice(0, 400)}`).toBe(200);

    const report = res.body.data;
    expect(report?.contract).toBeTruthy();
    expect(Array.isArray(report?.checks)).toBe(true);
    expect((report?.checks ?? []).length).toBeGreaterThan(0);

    // Every check must carry the evidence it measured. A 25P02 cascade shows up
    // here as a check whose "measured" text is a transaction-aborted error
    // instead of a state, which is precisely the artefact this pins out.
    for (const check of report?.checks ?? []) {
      expect(check.measured, `check ${check.id} carries no evidence`).toBeTruthy();
      expect(check.measured, `check ${check.id} measured a poisoned transaction: ${check.measured}`)
        .not.toMatch(/25P02|current transaction is aborted/i);
    }
  }, 180_000);
});
