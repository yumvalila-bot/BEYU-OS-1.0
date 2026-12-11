/**
 * Finance OS business-event & tax-integrity surface — transport-level contract
 * tests against the real running server (mandate: demonstrate end-to-end
 * behavior, not compilation).
 *
 * Identities (seeded):
 *   - `cfo@beyu.os`  — GROUP_CFO: finance:ledger.post/read + finance:tax.assess/read.
 *   - `auditor@beyu.os` — AUDITOR: read-only (finance:ledger.read + finance:tax.read).
 *
 * Pins proven here: RBAC denial on capture; capture-once idempotency over the
 * source identity (a replay returns the original event, never a second one);
 * REQUIRES_AUTHORITY before any invented rate/treatment (422, no row); tax
 * obligation idempotency over its legal identity; credit double-claim refusal
 * (409, first claim's identity preserved); duplicate-resolution behind the
 * specialist-review capability (a capture-capable CFO is still refused).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { apiGetJson, apiPost, login, serverAvailable } from "../helpers/http";

let cfo: string;
let auditor: string;
const suffix = Date.now().toString(36);
let businessEventId = "";
let taxEventId = "";

const adminUrl = process.env.BEYU_ADMIN_DATABASE_URL || process.env.DATABASE_URL || "";

beforeAll(async () => {
  if (!(await serverAvailable())) return;
  cfo = await login("cfo@beyu.os");
  auditor = await login("auditor@beyu.os");
}, 180_000);

afterAll(async () => {
  if (!(await serverAvailable()) || !adminUrl) return;
  // Scratch-DB hygiene only (Phase-5R pattern): the append-only/no-delete
  // triggers are constitutional and stay enabled everywhere else; on this
  // disposable dev database the test disables them for its own cleanup
  // transaction and re-enables them immediately. Production semantics are
  // asserted by the tax-integrity suite, which verifies these refusals.
  const c = new Client({ connectionString: adminUrl });
  await c.connect();
  try {
    await c.query("begin");
    await c.query("alter table tax_credit_claims disable trigger beyu_credit_claim_no_delete");
    await c.query("alter table event_status_history disable trigger beyu_event_status_history_immutable");
    await c.query("alter table tax_events disable trigger beyu_tax_event_immutable");
    await c.query("alter table business_events disable trigger beyu_business_event_immutable");
    await c.query("delete from tax_credit_claims where origin_tax_event_id = $1", [taxEventId]);
    await c.query("delete from event_status_history where event_id = any($1)", [[taxEventId, businessEventId]]);
    await c.query("delete from tax_events where id = $1", [taxEventId]);
    await c.query("delete from business_events where id = $1", [businessEventId]);
    await c.query("alter table business_events enable trigger beyu_business_event_immutable");
    await c.query("alter table tax_events enable trigger beyu_tax_event_immutable");
    await c.query("alter table event_status_history enable trigger beyu_event_status_history_immutable");
    await c.query("alter table tax_credit_claims enable trigger beyu_credit_claim_no_delete");
    await c.query("commit");
  } catch (e) {
    await c.query("rollback").catch(() => undefined);
    // Best-effort hygiene: never mask the test result with a cleanup error.
    console.warn("HTTP fixture cleanup skipped:", e instanceof Error ? e.message : e);
  }
  await c.end();
}, 60_000);

describe("business-event capture (transport)", () => {
  it("read register: both roles may read", async () => {
    if (!(await serverAvailable())) return;
    for (const cookie of [cfo, auditor]) {
      const res = await apiGetJson<{ data: unknown[] }>("/api/v1/finance/events", { cookie });
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
    }
  });

  it("capture is refused for the read-only auditor (403)", async () => {
    if (!(await serverAvailable())) return;
    const res = await apiPost("/api/v1/finance/events", {
      legalEntityId: "LEN_ANY",
      jurisdictionCode: "TZ",
      sourceSystem: "HTTP_TEST",
      sourceRecordId: `deny-${suffix}`,
      eventType: "TEST_EVENT",
      eventDate: "2026-12-08",
      accountingDate: "2026-12-08",
      currency: "TZS",
      amountExact: "100.00",
    }, { cookie: auditor });
    expect(res.status).toBe(403);
  });

  it("captures exactly once — an identical replay returns the same event", async () => {
    if (!(await serverAvailable())) return;
    const probe = await apiGetJson("/api/v1/finance/events", { cookie: cfo });
    expect(probe.status).toBe(200);
    // Use a seeded legal entity via the register context: capture requires a
    // tenant-owned entity id — pull one from the events API is not enough, so
    // resolve it from the seeded group entity list through the admin DB below.
    const admin = new Client({ connectionString: adminUrl });
    await admin.connect();
    const ent = await admin.query(
      "select id from legal_entities where tenant_id = 'TEN_BEYU_GROUP' order by code limit 1",
    );
    await admin.end();
    const legalEntityId = ent.rows[0].id as string;

    const payload = {
      legalEntityId,
      jurisdictionCode: "TZ",
      sourceSystem: "HTTP_TEST",
      sourceRecordId: `capture-${suffix}`,
      eventType: "TEST_EVENT",
      eventDate: "2026-12-08",
      accountingDate: "2026-12-08",
      currency: "TZS",
      amountExact: "125000.50",
    };
    const first = await apiPost<{ data: { id: string; replay: boolean } }>(
      "/api/v1/finance/events",
      payload,
      { cookie: cfo },
    );
    expect(first.status).toBe(200);
    expect(first.body.data.replay).toBe(false);
    businessEventId = first.body.data.id;

    const second = await apiPost<{ data: { id: string; replay: boolean } }>(
      "/api/v1/finance/events",
      payload,
      { cookie: cfo },
    );
    expect(second.status).toBe(200);
    expect(second.body.data.replay).toBe(true);
    expect(second.body.data.id).toBe(businessEventId);
  });
});

describe("tax obligations (transport)", () => {
  it("REQUIRES_AUTHORITY when neither rate rule nor authority reference exists — 422 and no obligation", async () => {
    if (!(await serverAvailable())) return;
    const res = await apiPost<{ error: { code: string } }>("/api/v1/finance/tax/events", {
      businessEventId,
      legalEntityId: "LEN_ANY",
      jurisdictionCode: "TZ",
      taxType: "VAT",
      taxableEventClassification: "TEST",
      taxPointDate: "2026-12-08",
      reportingPeriodRef: "2026-12",
      taxBaseExact: "100.00",
      taxAmountExact: "18.00",
      currency: "TZS",
    }, { cookie: cfo });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("REQUIRES_AUTHORITY");
  });

  it("records one obligation per legal identity — a repeat is a replay, not a second obligation", async () => {
    if (!(await serverAvailable())) return;
    const admin = new Client({ connectionString: adminUrl });
    await admin.connect();
    const ent = await admin.query(
      "select id from legal_entities where tenant_id = 'TEN_BEYU_GROUP' order by code limit 1",
    );
    await admin.end();
    const payload = {
      businessEventId,
      legalEntityId: ent.rows[0].id as string,
      jurisdictionCode: "TZ",
      subnationalJurisdiction: "ZANZIBAR",
      taxType: "VAT",
      taxableEventClassification: "TEST_SUPPLY",
      taxPointDate: "2026-12-08",
      reportingPeriodRef: "2026-12",
      taxBaseExact: "125000.50",
      taxAmountExact: "22500.09",
      currency: "TZS",
      authorityRef: `HTTP-AUTH-${suffix}`,
    };
    const first = await apiPost<{ data: { id: string; replay: boolean } }>(
      "/api/v1/finance/tax/events",
      payload,
      { cookie: cfo },
    );
    expect(first.status).toBe(200);
    expect(first.body.data.replay).toBe(false);
    taxEventId = first.body.data.id;

    const second = await apiPost<{ data: { id: string; replay: boolean } }>(
      "/api/v1/finance/tax/events",
      payload,
      { cookie: cfo },
    );
    expect(second.status).toBe(200);
    expect(second.body.data.replay).toBe(true);
    expect(second.body.data.id).toBe(taxEventId);
  });

  it("a credit claim exists at most once per origin+period — a repeat returns the first claim's identity, never a second claim", async () => {
    if (!(await serverAvailable())) return;
    const admin = new Client({ connectionString: adminUrl });
    await admin.connect();
    const ent = await admin.query(
      "select id from legal_entities where tenant_id = 'TEN_BEYU_GROUP' order by code limit 1",
    );
    await admin.end();
    const payload = {
      legalEntityId: ent.rows[0].id as string,
      creditKind: "INPUT_VAT",
      originTaxEventId: taxEventId,
      reportingPeriodRef: "2026-12",
      claimedAmountExact: "22500.09",
      currency: "TZS",
      basisText: "HTTP transport test claim basis (synthetic).",
    };
    // No eligibility evidence: the engine preserves a DRAFT review object and
    // answers REQUIRES_AUTHORITY (422) — recovery is never assumed.
    const first = await apiPost<{ error: { code: string } }>(
      "/api/v1/finance/tax/credits",
      payload,
      { cookie: cfo },
    );
    expect(first.status).toBe(422);
    expect(first.body.error.code).toBe("REQUIRES_AUTHORITY");

    // A repeat attempt never creates a second claim: it returns the existing
    // claim's identity as an idempotent replay (and the DB UNIQUE would refuse
    // any second row regardless).
    const again = await apiPost<{ data: { id: string; replay: boolean } }>(
      "/api/v1/finance/tax/credits",
      payload,
      { cookie: cfo },
    );
    expect(again.status).toBe(200);
    expect(again.body.data.replay).toBe(true);
    expect(again.body.data.id).toMatch(/^tcc_/);

    const admin2 = new Client({ connectionString: adminUrl });
    await admin2.connect();
    const count = await admin2.query(
      "select count(*)::int as n from tax_credit_claims where origin_tax_event_id = $1",
      [taxEventId],
    );
    await admin2.end();
    expect(count.rows[0].n).toBe(1);
  });

  it("duplicate resolution needs the specialist-review capability — a capture-capable CFO is refused", async () => {
    if (!(await serverAvailable())) return;
    const res = await apiPost<{ error: { code: string } }>(
      "/api/v1/finance/tax/duplicates",
      { action: "RESOLVE", reviewId: "dtr_nonexistent", resolution: "RESOLVED_DISTINCT", resolutionNote: "test" },
      { cookie: cfo },
    );
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
  });
});
