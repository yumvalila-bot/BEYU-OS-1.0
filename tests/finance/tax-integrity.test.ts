/**
 * Unified accounting & tax-integrity matrix (mandate §17 core).
 *
 * Covers the acceptance criteria that these engines own: one authoritative
 * capture per business event; idempotent replay and register sync without
 * duplicate taxable events; legitimately distinct obligations preserved
 * (different tax points, subnational jurisdictions, legal entities); exact
 * currency-specific arithmetic; credits claimable once; settlement evidence
 * and bank-status-inquiry rules; explainable non-destructive duplicate
 * detection; human resolution; immutable identity/amounts with audited
 * status evolution.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import {
  businessEvents,
  duplicateTaxReviews,
  eventStatusHistory,
  legalEntities,
  taxCreditClaims,
  taxEvents,
} from "@/db/schema";
import { and, eq, inArray, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import {
  captureBusinessEvent,
  supersedeBusinessEvent,
  syncBusinessEventToRegister,
  transitionBusinessEventStatus,
  EventEngineError,
} from "@/lib/finance/event-engine";
import {
  claimTaxCredit,
  detectDuplicateTaxCandidates,
  recordTaxEvent,
  resolveDuplicateReview,
  transitionTaxEventStatus,
  TaxEngineError,
} from "@/lib/finance/tax-engine";

/** drizzle wraps driver errors: match message OR cause.message. */
async function expectSqlFailure(promise: Promise<unknown>, pattern: RegExp): Promise<void> {
  try {
    await promise;
    throw new Error("expected the statement to fail, but it succeeded");
  } catch (err) {
    const msg = `${(err as Error).message} ${(err as { cause?: Error }).cause?.message ?? ""}`;
    expect(msg).toMatch(pattern);
  }
}

const TENANT = "TEN_BEYU_GROUP";
const runId = randomUUID().slice(0, 8);
const ENTITY_A = `le_a_${runId}`;
const ENTITY_B = `le_b_${runId}`;
const ACTOR = `pty_${runId}`;

const createdEvents: string[] = [];
const createdTaxEvents: string[] = [];
const createdClaims: string[] = [];
const createdReviews: string[] = [];
const createdEntities = [ENTITY_A, ENTITY_B];

async function makeEvent(overrides: Record<string, unknown> = {}): Promise<string> {
  const res = await captureBusinessEvent(db, {
    tenantId: TENANT,
    legalEntityId: ENTITY_A,
    jurisdictionCode: "TZ",
    subnationalJurisdiction: "MAINLAND",
    sourceSystem: `test-src-${runId}`,
    sourceRecordId: `SRC-${randomUUID().slice(0, 8)}`,
    eventType: "PURCHASE_INVOICE",
    eventDate: "2026-11-15",
    accountingDate: "2026-11-15",
    taxPointDate: "2026-11-15",
    currency: "TZS",
    amountExact: "1250000.00",
    createdBy: ACTOR,
    auditRef: `audit-${runId}`,
    ...overrides,
  });
  createdEvents.push(res.id);
  return res.id;
}

beforeAll(async () => {
  const now = new Date();
  await db.insert(legalEntities).values([
    {
      id: ENTITY_A,
      tenantId: TENANT,
      code: `LEA-${runId}`,
      legalName: `Test Entity A ${runId}`,
      entityType: "OPERATING_COMPANY",
      countryCode: "TZ",
      effectiveFrom: "2026-01-01",
      createdAt: now,
    } as never,
    {
      id: ENTITY_B,
      tenantId: TENANT,
      code: `LEB-${runId}`,
      legalName: `Test Entity B ${runId}`,
      entityType: "OPERATING_COMPANY",
      countryCode: "TZ",
      effectiveFrom: "2026-01-01",
      createdAt: now,
    } as never,
  ]);
});

afterAll(async () => {
  const { inArray } = await import("drizzle-orm");
  if (createdEvents.length) {
    await db.execute(sql`alter table event_status_history disable trigger user`);
    await db.execute(sql`alter table business_events disable trigger user`);
    await db.execute(sql`alter table tax_events disable trigger user`);
    await db.execute(sql`alter table tax_credit_claims disable trigger user`);
    try {
      await db.delete(eventStatusHistory).where(
        inArray(eventStatusHistory.eventId, [...createdEvents, ...createdTaxEvents, ...createdClaims]),
      );
      if (createdClaims.length) {
        await db.delete(taxCreditClaims).where(inArray(taxCreditClaims.id, createdClaims));
      }
      // Also sweep claims created via the REQUIRES_AUTHORITY path (inserted as
      // DRAFT before the refusal) — they hang off the created tax events.
      if (createdTaxEvents.length) {
        await db
          .delete(taxCreditClaims)
          .where(inArray(taxCreditClaims.originTaxEventId, createdTaxEvents));
      }
      if (createdReviews.length) {
        await db.delete(duplicateTaxReviews).where(inArray(duplicateTaxReviews.id, createdReviews));
      }
      if (createdTaxEvents.length) {
        await db.delete(taxEvents).where(inArray(taxEvents.id, createdTaxEvents));
      }
      await db.delete(businessEvents).where(inArray(businessEvents.id, createdEvents));
    } finally {
      await db.execute(sql`alter table event_status_history enable trigger user`);
      await db.execute(sql`alter table business_events enable trigger user`);
      await db.execute(sql`alter table tax_events enable trigger user`);
      await db.execute(sql`alter table tax_credit_claims enable trigger user`);
    }
  }
  await db.delete(legalEntities).where(inArray(legalEntities.id, createdEntities));
});

describe("one authoritative capture, idempotent replay", () => {
  it("replaying a capture returns the same event and writes nothing new", async () => {
    const first = await captureBusinessEvent(db, {
      tenantId: TENANT,
      legalEntityId: ENTITY_A,
      jurisdictionCode: "TZ",
      sourceSystem: `src-idem-${runId}`,
      sourceRecordId: "INV-0001",
      eventType: "SALES_INVOICE",
      eventDate: "2026-11-01",
      accountingDate: "2026-11-01",
      currency: "TZS",
      amountExact: "500000.00",
      createdBy: ACTOR,
      auditRef: `audit-${runId}`,
    });
    createdEvents.push(first.id);
    const replay = await captureBusinessEvent(db, {
      tenantId: TENANT,
      legalEntityId: ENTITY_A,
      jurisdictionCode: "TZ",
      sourceSystem: `src-idem-${runId}`,
      sourceRecordId: "INV-0001",
      eventType: "SALES_INVOICE",
      eventDate: "2026-11-01",
      accountingDate: "2026-11-01",
      currency: "TZS",
      amountExact: "500000.00",
      createdBy: ACTOR,
      auditRef: `audit-${runId}`,
    });
    expect(replay.replay).toBe(true);
    expect(replay.id).toBe(first.id);
  });

  it("concurrent captures of one identity converge to a single event", async () => {
    const input = {
      tenantId: TENANT,
      legalEntityId: ENTITY_A,
      jurisdictionCode: "TZ",
      sourceSystem: `src-conc-${runId}`,
      sourceRecordId: "INV-CONC",
      eventType: "SALES_INVOICE",
      eventDate: "2026-11-02",
      accountingDate: "2026-11-02",
      currency: "TZS",
      amountExact: "75000.00",
      createdBy: ACTOR,
      auditRef: `audit-${runId}`,
    };
    const results = await Promise.all([0, 1, 2, 3, 4].map(() => captureBusinessEvent(db, input)));
    const ids = new Set(results.map((r) => r.id));
    expect(ids.size).toBe(1);
    createdEvents.push(...ids);
  });

  it("multiple register syncs reference the event and never create tax events", async () => {
    const eventId = await makeEvent();
    for (const dest of ["GL", "AP", "TAX"]) {
      const d1 = await syncBusinessEventToRegister(db, { tenantId: TENANT, eventId, destinationRegister: dest });
      const d2 = await syncBusinessEventToRegister(db, { tenantId: TENANT, eventId, destinationRegister: dest });
      expect(d2.replay).toBe(true);
      expect(d2.deliveryId).toBe(d1.deliveryId);
    }
    const taxCount = await db.select({ id: taxEvents.id }).from(taxEvents).where(eq(taxEvents.businessEventId, eventId));
    expect(taxCount.length).toBe(0);
  });
});

describe("tax events: identity, authority and exact arithmetic", () => {
  it("refuses to invent treatment without a rule or authority reference", async () => {
    const eventId = await makeEvent();
    await expect(
      recordTaxEvent(db, {
        tenantId: TENANT,
        businessEventId: eventId,
        legalEntityId: ENTITY_A,
        jurisdictionCode: "TZ",
        subnationalJurisdiction: "MAINLAND",
        taxType: "OUTPUT_VAT",
        taxableEventClassification: "STANDARD_RATED",
        taxPointDate: "2026-11-15",
        reportingPeriodRef: "2026-11",
        taxBaseExact: "1250000.00",
        taxAmountExact: "225000.00",
        currency: "TZS",
        createdBy: ACTOR,
        auditRef: `audit-${runId}`,
      }),
    ).rejects.toThrow(/REQUIRES_AUTHORITY/);
  });

  it("records one tax event per legally relevant identity and replays idempotently", async () => {
    const eventId = await makeEvent();
    const input = {
      tenantId: TENANT,
      businessEventId: eventId,
      legalEntityId: ENTITY_A,
      jurisdictionCode: "TZ",
      subnationalJurisdiction: "MAINLAND",
      taxType: "OUTPUT_VAT",
      taxableEventClassification: "STANDARD_RATED",
      taxPointDate: "2026-11-15",
      reportingPeriodRef: "2026-11",
      taxBaseExact: "1250000.00",
      taxAmountExact: "225000.00",
      currency: "TZS",
      authorityRef: `AUTH-${runId}`,
      createdBy: ACTOR,
      auditRef: `audit-${runId}`,
    };
    const first = await recordTaxEvent(db, input);
    createdTaxEvents.push(first.id);
    const replay = await recordTaxEvent(db, input);
    expect(replay.replay).toBe(true);
    expect(replay.id).toBe(first.id);
  });

  it("keeps Mainland Tanzania and Zanzibar obligations distinct even with equal amounts", async () => {
    const ev1 = await makeEvent({ sourceRecordId: `MW-${randomUUID().slice(0, 6)}` });
    const ev2 = await makeEvent({ sourceRecordId: `ZN-${randomUUID().slice(0, 6)}` });
    const base = {
      tenantId: TENANT,
      legalEntityId: ENTITY_A,
      jurisdictionCode: "TZ",
      taxType: "INCOME",
      taxableEventClassification: "BUSINESS_INCOME",
      taxPointDate: "2026-12-01",
      reportingPeriodRef: "2026-12",
      taxBaseExact: "1000000.00",
      taxAmountExact: "300000.00",
      currency: "TZS",
      authorityRef: `AUTH-${runId}`,
      createdBy: ACTOR,
      auditRef: `audit-${runId}`,
    };
    const mw = await recordTaxEvent(db, { ...base, businessEventId: ev1, subnationalJurisdiction: "MAINLAND" });
    const zn = await recordTaxEvent(db, { ...base, businessEventId: ev2, subnationalJurisdiction: "ZANZIBAR" });
    createdTaxEvents.push(mw.id, zn.id);
    expect(mw.replay).toBe(false);
    expect(zn.replay).toBe(false);
    expect(mw.id).not.toBe(zn.id);
  });

  it("keeps entity-level tax records independent and refuses cross-entity attribution", async () => {
    const eventId = await makeEvent();
    await expect(
      recordTaxEvent(db, {
        tenantId: TENANT,
        businessEventId: eventId,
        legalEntityId: ENTITY_B,
        jurisdictionCode: "TZ",
        subnationalJurisdiction: "MAINLAND",
        taxType: "INCOME",
        taxableEventClassification: "BUSINESS_INCOME",
        taxPointDate: "2026-12-02",
        reportingPeriodRef: "2026-12",
        taxBaseExact: "10.00",
        taxAmountExact: "3.00",
        currency: "TZS",
        authorityRef: `AUTH-${runId}`,
        createdBy: ACTOR,
        auditRef: `audit-${runId}`,
      }),
    ).rejects.toThrow(/entity/);
  });

  it("enforces currency-specific precision (no 2dp assumption)", async () => {
    const eventId = await makeEvent({ currency: "JPY", amountExact: "150000" });
    await expect(
      recordTaxEvent(db, {
        tenantId: TENANT,
        businessEventId: eventId,
        legalEntityId: ENTITY_A,
        jurisdictionCode: "TZ",
        subnationalJurisdiction: "MAINLAND",
        taxType: "INCOME",
        taxableEventClassification: "BUSINESS_INCOME",
        taxPointDate: "2026-12-03",
        reportingPeriodRef: "2026-12",
        taxBaseExact: "150000.55",
        taxAmountExact: "45000",
        currency: "JPY",
        authorityRef: `AUTH-${runId}`,
        createdBy: ACTOR,
        auditRef: `audit-${runId}`,
      }),
    ).rejects.toThrow(/ISO 4217/);
  });

  it("superseding corrections create new events; identity is never edited", async () => {
    const eventId = await makeEvent();
    const corrected = await supersedeBusinessEvent(db, {
      eventId,
      tenantId: TENANT,
      correction: {
        tenantId: TENANT,
        legalEntityId: ENTITY_A,
        jurisdictionCode: "TZ",
        sourceSystem: `test-src-${runId}`,
        sourceRecordId: `CORR-${randomUUID().slice(0, 6)}`,
        eventType: "PURCHASE_INVOICE",
        eventDate: "2026-11-15",
        accountingDate: "2026-11-15",
        currency: "TZS",
        amountExact: "1250000.00",
        createdBy: ACTOR,
        auditRef: `audit-${runId}`,
      },
    });
    createdEvents.push(corrected.id);
    expect(corrected.id).not.toBe(eventId);
    const row = await db.select().from(businessEvents).where(eq(businessEvents.id, corrected.id));
    expect((row[0] as { supersedesEventId: string }).supersedesEventId).toBe(eventId);
  });
});

describe("tax credits: one claim per taxpayer/origin/kind/period", () => {
  it("refuses a second claim of the same credit identity", async () => {
    const ev = await makeEvent();
    const tax = await recordTaxEvent(db, {
      tenantId: TENANT,
      businessEventId: ev,
      legalEntityId: ENTITY_A,
      jurisdictionCode: "TZ",
      subnationalJurisdiction: "MAINLAND",
      taxType: "INPUT_VAT",
      taxableEventClassification: "INPUT_TAX",
      taxPointDate: "2026-11-20",
      reportingPeriodRef: "2026-11",
      taxBaseExact: "500000.00",
      taxAmountExact: "90000.00",
      currency: "TZS",
      authorityRef: `AUTH-${runId}`,
      createdBy: ACTOR,
      auditRef: `audit-${runId}`,
    });
    createdTaxEvents.push(tax.id);
    const claimInput = {
      tenantId: TENANT,
      legalEntityId: ENTITY_A,
      creditKind: "INPUT_VAT" as const,
      originTaxEventId: tax.id,
      reportingPeriodRef: "2026-11",
      claimedAmountExact: "90000.00",
      currency: "TZS",
      basisText: "input tax on certified purchase invoice",
      eligibilityRuleRef: `RULE-${runId}`,
      createdBy: ACTOR,
      auditRef: `audit-${runId}`,
    };
    const first = await claimTaxCredit(db, claimInput);
    createdClaims.push(first.id);
    const second = await claimTaxCredit(db, claimInput);
    expect(second.replay).toBe(true);
    expect(second.id).toBe(first.id);
  });

  it("without eligibility evidence the claim stays DRAFT and demands authority", async () => {
    const ev = await makeEvent();
    const tax = await recordTaxEvent(db, {
      tenantId: TENANT,
      businessEventId: ev,
      legalEntityId: ENTITY_A,
      jurisdictionCode: "TZ",
      subnationalJurisdiction: "MAINLAND",
      taxType: "WITHHOLDING",
      taxableEventClassification: "WHT_ON_SERVICES",
      taxPointDate: "2026-11-21",
      reportingPeriodRef: "2026-11",
      taxBaseExact: "2000000.00",
      taxAmountExact: "150000.00",
      currency: "TZS",
      authorityRef: `AUTH-${runId}`,
      createdBy: ACTOR,
      auditRef: `audit-${runId}`,
    });
    createdTaxEvents.push(tax.id);
    let err: TaxEngineError | null = null;
    try {
      const r = await claimTaxCredit(db, {
        tenantId: TENANT,
        legalEntityId: ENTITY_A,
        creditKind: "WITHHOLDING",
        originTaxEventId: tax.id,
        reportingPeriodRef: "2026-11",
        claimedAmountExact: "150000.00",
        currency: "TZS",
        basisText: "withholding certificate pending review",
        createdBy: ACTOR,
        auditRef: `audit-${runId}`,
      });
      createdClaims.push(r.id);
    } catch (e) {
      err = e as TaxEngineError;
    }
    expect(err?.code).toBe("REQUIRES_AUTHORITY");
  });
});

describe("payment and filing status: evidence over hope", () => {
  it("CONFIRMED_SETTLED requires settlement evidence", async () => {
    const ev = await makeEvent();
    const tax = await recordTaxEvent(db, {
      tenantId: TENANT,
      businessEventId: ev,
      legalEntityId: ENTITY_A,
      jurisdictionCode: "TZ",
      subnationalJurisdiction: "MAINLAND",
      taxType: "OUTPUT_VAT",
      taxableEventClassification: "STANDARD_RATED",
      taxPointDate: "2026-11-22",
      reportingPeriodRef: "2026-11",
      taxBaseExact: "100.00",
      taxAmountExact: "18.00",
      currency: "TZS",
      authorityRef: `AUTH-${runId}`,
      createdBy: ACTOR,
      auditRef: `audit-${runId}`,
    });
    createdTaxEvents.push(tax.id);
    await expect(
      transitionTaxEventStatus(db, {
        taxEventId: tax.id,
        tenantId: TENANT,
        actorPartyId: ACTOR,
        paymentStatus: "CONFIRMED_SETTLED",
      }),
    ).rejects.toThrow(/evidence/i);
  });

  it("an unknown payment outcome only resolves through a status inquiry", async () => {
    const ev = await makeEvent();
    const tax = await recordTaxEvent(db, {
      tenantId: TENANT,
      businessEventId: ev,
      legalEntityId: ENTITY_A,
      jurisdictionCode: "TZ",
      subnationalJurisdiction: "MAINLAND",
      taxType: "OUTPUT_VAT",
      taxableEventClassification: "STANDARD_RATED",
      taxPointDate: "2026-11-23",
      reportingPeriodRef: "2026-11",
      taxBaseExact: "100.00",
      taxAmountExact: "18.00",
      currency: "TZS",
      authorityRef: `AUTH-${runId}`,
      createdBy: ACTOR,
      auditRef: `audit-${runId}`,
    });
    createdTaxEvents.push(tax.id);
    await transitionTaxEventStatus(db, {
      taxEventId: tax.id,
      tenantId: TENANT,
      actorPartyId: ACTOR,
      paymentStatus: "SUBMITTED_STATUS_UNKNOWN",
    });
    await expect(
      transitionTaxEventStatus(db, {
        taxEventId: tax.id,
        tenantId: TENANT,
        actorPartyId: ACTOR,
        paymentStatus: "CONFIRMED_SETTLED",
        evidenceRef: "BANK-CONFIRM-1",
      }),
    ).rejects.toThrow(/status inquiry/i);
    // With the inquiry reference recorded, progression is allowed.
    await transitionTaxEventStatus(db, {
      taxEventId: tax.id,
      tenantId: TENANT,
      actorPartyId: ACTOR,
      paymentStatus: "CONFIRMED_SETTLED",
      evidenceRef: "BANK-CONFIRM-1",
      statusInquiryRef: "INQ-1",
    });
  });
});

describe("duplicate detection is explainable and never destructive", () => {
  it("flags same-tax-point identity overlap as HIGH and never suppresses the rows", async () => {
    const ev1 = await makeEvent({ sourceRecordId: `D1-${randomUUID().slice(0, 6)}` });
    const ev2 = await makeEvent({ sourceRecordId: `D2-${randomUUID().slice(0, 6)}` });
    for (const ev of [ev1, ev2]) {
      const r = await recordTaxEvent(db, {
        tenantId: TENANT,
        businessEventId: ev,
        legalEntityId: ENTITY_A,
        jurisdictionCode: "TZ",
        subnationalJurisdiction: "MAINLAND",
        taxType: "OUTPUT_VAT",
        taxableEventClassification: "STANDARD_RATED",
        taxPointDate: "2026-11-25",
        reportingPeriodRef: "2026-11",
        taxBaseExact: "100.00",
        taxAmountExact: "18.00",
        currency: "TZS",
        authorityRef: `AUTH-${runId}`,
        createdBy: ACTOR,
        auditRef: `audit-${runId}`,
      });
      createdTaxEvents.push(r.id);
    }
    const before = await db.select({ id: taxEvents.id }).from(taxEvents).where(eq(taxEvents.tenantId, TENANT));
    const candidates = await detectDuplicateTaxCandidates(db, { tenantId: TENANT });
    const after = await db.select({ id: taxEvents.id }).from(taxEvents).where(eq(taxEvents.tenantId, TENANT));
    expect(after.length).toBe(before.length); // detection never deletes or merges
    const high = candidates.filter((c) => c.confidence === "HIGH" && c.ruleBasis === "IDENTITY_OVERLAP_SAME_TAX_POINT");
    expect(high.length).toBeGreaterThan(0);
    createdReviews.push(...candidates.map((c) => c.reviewId));
    // Detection is idempotent: re-running creates no new OPEN pairs.
    const rerun = await detectDuplicateTaxCandidates(db, { tenantId: TENANT });
    expect(rerun.length).toBe(0);
  });

  it("human resolution is recorded with who and why; rows survive either way", async () => {
    const ev1 = await makeEvent({ sourceRecordId: `R1-${randomUUID().slice(0, 6)}` });
    const ev2 = await makeEvent({ sourceRecordId: `R2-${randomUUID().slice(0, 6)}` });
    for (const ev of [ev1, ev2]) {
      const r = await recordTaxEvent(db, {
        tenantId: TENANT,
        businessEventId: ev,
        legalEntityId: ENTITY_A,
        jurisdictionCode: "TZ",
        subnationalJurisdiction: "MAINLAND",
        taxType: "INCOME",
        taxableEventClassification: "BUSINESS_INCOME",
        taxPointDate: "2026-11-26",
        reportingPeriodRef: "2026-11",
        taxBaseExact: "100.00",
        taxAmountExact: "30.00",
        currency: "TZS",
        authorityRef: `AUTH-${runId}`,
        createdBy: ACTOR,
        auditRef: `audit-${runId}`,
      });
      createdTaxEvents.push(r.id);
    }
    const candidates = await detectDuplicateTaxCandidates(db, { tenantId: TENANT });
    createdReviews.push(...candidates.map((c) => c.reviewId));
    const target = candidates.find((c) => c.confidence === "HIGH");
    expect(target).toBeTruthy();
    await resolveDuplicateReview(db, {
      reviewId: target!.reviewId,
      tenantId: TENANT,
      resolvedBy: ACTOR,
      resolution: "RESOLVED_DISTINCT",
      resolutionNote: "two legally distinct contracts with coincident tax points",
      evidenceRefs: ["DOC-1"],
    });
    const rows = await db
      .select()
      .from(duplicateTaxReviews)
      .where(eq(duplicateTaxReviews.id, target!.reviewId));
    expect((rows[0] as { status: string }).status).toBe("RESOLVED_DISTINCT");
    const survivors = await db
      .select({ id: taxEvents.id })
      .from(taxEvents)
      .where(inArray(taxEvents.id, target!.candidateRefs));
    expect(survivors.length).toBe(2);
  });
});

describe("immutable identity, audited status evolution", () => {
  it("the identity guard refuses amount edits; status transitions are journaled", async () => {
    const ev = await makeEvent();
    await expectSqlFailure(
      db.execute(sql`update business_events set amount_exact = '1.00' where id = ${ev}`),
      /immutable/i,
    );
    await transitionBusinessEventStatus(db, {
      eventId: ev,
      tenantId: TENANT,
      toStatus: "CLASSIFIED",
      actorPartyId: ACTOR,
      reason: "classified from source invoice",
    });
    const history = await db
      .select()
      .from(eventStatusHistory)
      .where(and(eq(eventStatusHistory.eventId, ev), eq(eventStatusHistory.domain, "BUSINESS_EVENT")));
    expect(history.length).toBe(1);
    expect((history[0] as { fromStatus: string }).fromStatus).toBe("RECEIVED");
  });

  it("history rows are append-only", async () => {
    const ev = await makeEvent();
    await transitionBusinessEventStatus(db, {
      eventId: ev,
      tenantId: TENANT,
      toStatus: "CLASSIFIED",
      actorPartyId: ACTOR,
    });
    const rows = await db
      .select({ id: eventStatusHistory.id })
      .from(eventStatusHistory)
      .where(eq(eventStatusHistory.eventId, ev));
    await expectSqlFailure(
      db.execute(sql`delete from event_status_history where id = ${rows[0].id}`),
      /append-only|cannot be deleted/i,
    );
  });
});

void EventEngineError;
