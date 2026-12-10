/**
 * Banking registry & account administration — DB tests (mandate §10–§11, §22E:
 * corporate/personal account separation, employee consent + withdrawal,
 * correct legal owner, board resolution requirement, duplicate applications,
 * bank confirmation vs submission, sandbox vs production distinction,
 * signatory revocation, duplicate transaction imports, status inquiry after
 * timeout — no duplicate payment resubmission).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  bankAccountApplications,
  bankIngestBatches,
  bankTransactions,
  bankingConsents,
} from "@/db/schema";
import {
  BANKING_POLICY,
  BankingError,
  advanceApplication,
  flagPaymentStatusUnknown,
  grantConsent,
  hasActiveConsent,
  ingestBankTransactions,
  listReconciliationExceptions,
  markReconciliation,
  recordSignatoryMandate,
  registerBankAccount,
  revokeSignatoryMandate,
  submitAccountApplication,
  upsertConnector,
  withdrawConsent,
} from "@/lib/banking/bank-registry";
import { BANK_ADAPTERS } from "@/lib/banking/adapters/nmb";
import { BankIntegrationUnavailableError } from "@/lib/banking/adapters";
import { ACTOR_APPROVER, ACTOR_CREATOR, localDisposable, uniqueSuffix } from "../finance/waterfall-fixtures";

const DSN = process.env.BEYU_ADMIN_DATABASE_URL ?? process.env.DATABASE_URL;
const TENANT = "TEN_BEYU_GROUP";

let admin: Client | null = null;
let suffix = "";
let corpId = "";
let personalParty = "";
let disposable = false;

beforeAll(async () => {
  suffix = uniqueSuffix();
  corpId = `LEN_BKT_${suffix}`;
  personalParty = `PTY_BKT_${suffix}`;
  disposable = localDisposable(DSN);
  if (!DSN) return;
  const pg = await import("pg");
  admin = new pg.Client({ connectionString: DSN });
  await admin.connect();
  await admin.query(
    `insert into legal_entities (id, tenant_id, code, legal_name, entity_type, country_code, functional_currency, effective_from)
     values ($1,$2,$3,$4,'OPERATING_COMPANY','TZ','TZS',current_date)`,
    [corpId, TENANT, `BKT-${suffix}`, `Banking Test Co ${suffix}`],
  );
  await admin.query(`insert into parties (id, type, display_name) values ($1,'PERSON',$2)`, [
    personalParty,
    `Banking Test Employee ${suffix}`,
  ]);
}, 60_000);

afterAll(async () => {
  if (admin && disposable) {
    await admin.query(`delete from bank_ingest_batches where tenant_id=$1 and bank_code like 'TEST%'`, [TENANT]);
    await admin.query(`delete from bank_transactions where tenant_id=$1 and bank_code like 'TEST%'`, [TENANT]);
    await admin.query(`delete from bank_signatory_mandates where tenant_id=$1 and evidence_ref like 'BKE-%'`, [TENANT]);
    await admin.query(`delete from bank_accounts where tenant_id=$1 and account_ref like 'BKA-%'`, [TENANT]);
    await admin.query(`delete from bank_account_applications where tenant_id=$1 and application_ref like 'BKP-%'`, [TENANT]);
    await admin.query(`delete from banking_consents where tenant_id=$1 and subject_party_id=$2`, [TENANT, personalParty]);
    await admin.query(`delete from bank_connectors where tenant_id=$1 and bank_code like 'TEST%'`, [TENANT]);
    await admin.query(`delete from parties where id=$1`, [personalParty]);
    await admin.query(`delete from legal_entities where id=$1`, [corpId]);
  }
  await admin?.end();
}, 60_000);

const skip = () => !admin;

describe("bank connectors (§10, §11.7)", () => {
  it("keeps sandbox and production distinct: production needs bank approval", async () => {
    if (skip()) return;
    await expect(
      upsertConnector({
        tenantId: TENANT,
        bankCode: "TESTBANK",
        bankName: "Test Bank",
        adapterMode: "SANDBOX",
        certificationStatus: "SANDBOX_TESTED",
        productionEnabled: true,
        actor: ACTOR_CREATOR,
      }),
    ).rejects.toMatchObject({ code: "PRODUCTION_REQUIRES_BANK_APPROVAL" });
    const ok = await upsertConnector({
      tenantId: TENANT,
      bankCode: "TESTBANK",
      bankName: "Test Bank",
      adapterMode: "SANDBOX",
      certificationStatus: "SANDBOX_TESTED",
      actor: ACTOR_CREATOR,
    });
    expect(ok.productionEnabled).toBe(false);
  });

  it("CRDB/NMB adapters fail closed and report capabilities honestly", () => {
    for (const adapter of [BANK_ADAPTERS.CRDB, BANK_ADAPTERS.NMB]) {
      const caps = adapter.capabilities();
      expect(caps.length).toBeGreaterThan(5);
      expect(caps.every((c: { evidenceRef: string | null }) => c.evidenceRef !== null)).toBe(true);
      expect(() => adapter.assertOperational("payment_initiation", "PRODUCTION")).toThrowError(
        BankIntegrationUnavailableError,
      );
    }
  });
});

describe("account-opening lifecycle (§11.4–§11.5)", () => {
  it("separates corporate and personal holders structurally", async () => {
    if (skip()) return;
    await expect(
      submitAccountApplication({
        tenantId: TENANT,
        applicationRef: `BKP-${suffix}-P-BAD`,
        holderKind: "EMPLOYEE_PERSONAL",
        legalEntityId: corpId,
        bankCode: "CRDB",
        accountType: "PERSONAL_SALARY",
        evidenceRef: "BKE-1",
        actor: ACTOR_CREATOR,
      }),
    ).rejects.toMatchObject({ code: "PERSONAL_HOLDER_REQUIRES_PARTY" });
    await expect(
      submitAccountApplication({
        tenantId: TENANT,
        applicationRef: `BKP-${suffix}-C-BAD`,
        holderKind: "CORPORATE",
        bankCode: "CRDB",
        accountType: "OPERATING",
        evidenceRef: "BKE-2",
        actor: ACTOR_CREATOR,
      }),
    ).rejects.toMatchObject({ code: "CORPORATE_HOLDER_REQUIRES_ENTITY" });
  });

  it("refuses duplicate applications and requires board resolution before corporate submission", async () => {
    if (skip()) return;
    const app = await submitAccountApplication({
      tenantId: TENANT,
      applicationRef: `BKP-${suffix}-C1`,
      holderKind: "CORPORATE",
      legalEntityId: corpId,
      bankCode: "CRDB",
      accountType: "OPERATING",
      evidenceRef: "BKE-3",
      actor: ACTOR_CREATOR,
    });
    await expect(
      submitAccountApplication({
        tenantId: TENANT,
        applicationRef: `BKP-${suffix}-C1`,
        holderKind: "CORPORATE",
        legalEntityId: corpId,
        bankCode: "CRDB",
        accountType: "OPERATING",
        evidenceRef: "BKE-3",
        actor: ACTOR_CREATOR,
      }),
    ).rejects.toMatchObject({ code: "DUPLICATE_APPLICATION" });

    await advanceApplication({ tenantId: TENANT, applicationId: app.id, toStatus: "INTERNAL_REVIEW", actor: ACTOR_CREATOR });
    await expect(
      advanceApplication({ tenantId: TENANT, applicationId: app.id, toStatus: "READY_FOR_SUBMISSION", actor: ACTOR_CREATOR }),
    ).rejects.toMatchObject({ code: "CORPORATE_AUTHORITY_REQUIRED" });
  });

  it("submission is never an open account — only bank confirmation opens", async () => {
    if (skip()) return;
    const app = await submitAccountApplication({
      tenantId: TENANT,
      applicationRef: `BKP-${suffix}-C2`,
      holderKind: "CORPORATE",
      legalEntityId: corpId,
      bankCode: "NMB",
      accountType: "TREASURY",
      evidenceRef: "BKE-4",
      actor: ACTOR_CREATOR,
    });
    await advanceApplication({
      tenantId: TENANT,
      applicationId: app.id,
      toStatus: "INTERNAL_REVIEW",
      actor: ACTOR_CREATOR,
    });
    await advanceApplication({
      tenantId: TENANT,
      applicationId: app.id,
      toStatus: "AWAITING_CORPORATE_AUTHORITY",
      actor: ACTOR_CREATOR,
    });
    await advanceApplication({
      tenantId: TENANT,
      applicationId: app.id,
      toStatus: "READY_FOR_SUBMISSION",
      actor: ACTOR_CREATOR,
      corporateAuthorityRef: `RES-BRD-${suffix}`,
    });
    await advanceApplication({ tenantId: TENANT, applicationId: app.id, toStatus: "SUBMITTED", actor: ACTOR_CREATOR });
    await advanceApplication({ tenantId: TENANT, applicationId: app.id, toStatus: "KYC_PENDING", actor: ACTOR_CREATOR });
    await advanceApplication({ tenantId: TENANT, applicationId: app.id, toStatus: "APPROVED", actor: ACTOR_APPROVER });
    await expect(
      advanceApplication({ tenantId: TENANT, applicationId: app.id, toStatus: "OPEN_BANK_CONFIRMED", actor: ACTOR_CREATOR }),
    ).rejects.toMatchObject({ code: "BANK_CONFIRMATION_REQUIRED" });
    const opened = await advanceApplication({
      tenantId: TENANT,
      applicationId: app.id,
      toStatus: "OPEN_BANK_CONFIRMED",
      actor: ACTOR_CREATOR,
      bankConfirmationRef: `BANKCONF-${suffix}`,
    });
    expect(opened.to).toBe("OPEN_BANK_CONFIRMED");
    // invalid transitions are refused
    await expect(
      advanceApplication({ tenantId: TENANT, applicationId: app.id, toStatus: "SUBMITTED", actor: ACTOR_CREATOR }),
    ).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
  });

  it("registers accounts with correct ownership and bank-confirmed activation", async () => {
    if (skip()) return;
    const pending = await registerBankAccount({
      tenantId: TENANT,
      accountRef: `BKA-${suffix}-1`,
      holderKind: "TRUST",
      legalEntityId: corpId,
      bankCode: "CRDB",
      accountNumberMasked: "CRDB-****-1001",
      accountType: "RESERVE",
      currency: "TZS",
      evidenceRef: "BKE-5",
      actor: ACTOR_CREATOR,
    });
    expect(pending.status).toBe("AWAITING_BANK_CONFIRMATION");
    const active = await registerBankAccount({
      tenantId: TENANT,
      accountRef: `BKA-${suffix}-2`,
      holderKind: "EMPLOYEE_PERSONAL",
      holderPartyId: personalParty,
      bankCode: "NMB",
      accountNumberMasked: "NMB-****-2002",
      accountType: "PERSONAL_SALARY",
      currency: "TZS",
      openedVia: "EXISTING_REGISTERED",
      bankConfirmationRef: `BANKCONF-${suffix}-2`,
      bankConfirmedOn: "2026-05-01",
      evidenceRef: "BKE-6",
      actor: ACTOR_CREATOR,
    });
    expect(active.status).toBe("ACTIVE_IN_BEYU");
    await expect(
      registerBankAccount({
        tenantId: TENANT,
        accountRef: `BKA-${suffix}-2`,
        holderKind: "EMPLOYEE_PERSONAL",
        holderPartyId: personalParty,
        bankCode: "NMB",
        accountNumberMasked: "NMB-****-2002",
        accountType: "PERSONAL_SALARY",
        currency: "TZS",
        evidenceRef: "BKE-6",
        actor: ACTOR_CREATOR,
      }),
    ).rejects.toMatchObject({ code: "DUPLICATE_ACCOUNT_REF" });
  });
});

describe("consents (§11.6)", () => {
  it("consent kinds are not interchangeable and withdrawal is recorded", async () => {
    if (skip()) return;
    const c = await grantConsent({
      tenantId: TENANT,
      subjectPartyId: personalParty,
      consentKind: "DOCUMENT_SHARING",
      evidenceRef: "BKE-7",
      actor: personalParty,
    });
    expect(await hasActiveConsent({ tenantId: TENANT, subjectPartyId: personalParty, consentKind: "DOCUMENT_SHARING" })).toBe(true);
    expect(await hasActiveConsent({ tenantId: TENANT, subjectPartyId: personalParty, consentKind: "TRANSACTION_ACCESS" })).toBe(false);
    await withdrawConsent({ tenantId: TENANT, consentId: c.id, actor: personalParty });
    expect(await hasActiveConsent({ tenantId: TENANT, subjectPartyId: personalParty, consentKind: "DOCUMENT_SHARING" })).toBe(false);
    const rows = await db.select().from(bankingConsents).where(eq(bankingConsents.id, c.id));
    expect(rows[0].status).toBe("WITHDRAWN");
  });
});

describe("signatory mandates (§11.3, §11.5)", () => {
  it("requires board resolution and records revocation", async () => {
    if (skip()) return;
    const acc = await registerBankAccount({
      tenantId: TENANT,
      accountRef: `BKA-${suffix}-3`,
      holderKind: "CORPORATE",
      legalEntityId: corpId,
      bankCode: "CRDB",
      accountNumberMasked: "CRDB-****-3003",
      accountType: "OPERATING",
      currency: "TZS",
      evidenceRef: "BKE-8",
      actor: ACTOR_CREATOR,
    });
    await expect(
      recordSignatoryMandate({
        tenantId: TENANT,
        accountId: acc.id,
        partyId: personalParty,
        mandateRole: "SIGNATORY",
        effectiveFrom: "2026-06-01",
        boardResolutionRef: "",
        evidenceRef: "BKE-9",
        actor: ACTOR_CREATOR,
      }),
    ).rejects.toMatchObject({ code: "BOARD_RESOLUTION_REQUIRED" });
    const m = await recordSignatoryMandate({
      tenantId: TENANT,
      accountId: acc.id,
      partyId: personalParty,
      mandateRole: "SIGNATORY",
      signingLimitMinor: BigInt(5_000_000),
      effectiveFrom: "2026-06-01",
      boardResolutionRef: `RES-BRD-M-${suffix}`,
      evidenceRef: "BKE-9",
      actor: ACTOR_CREATOR,
    });
    const r = await revokeSignatoryMandate({
      tenantId: TENANT,
      mandateId: m.id,
      revocationRef: `REV-${suffix}`,
      actor: ACTOR_APPROVER,
    });
    expect(r.status).toBe("REVOKED");
  });
});

describe("transaction ingestion & reconciliation (§10.4–§10.5)", () => {
  it("skips duplicate imports and tracks batch health", async () => {
    if (skip()) return;
    const acc = await registerBankAccount({
      tenantId: TENANT,
      accountRef: `BKA-${suffix}-4`,
      holderKind: "CORPORATE",
      legalEntityId: corpId,
      bankCode: "TESTBANK",
      accountNumberMasked: "TB-****-4004",
      accountType: "COLLECTIONS",
      currency: "TZS",
      evidenceRef: "BKE-10",
      actor: ACTOR_CREATOR,
    });
    const txs = [
      {
        bankTransactionId: `BTX-${suffix}-1`,
        direction: "CREDIT" as const,
        amountMinor: BigInt(1_200_000),
        currency: "TZS",
        transactionDate: "2026-07-01",
        sourceEvidenceRef: "STMT-A",
        idempotencyKey: `imp-${suffix}-1`,
      },
      {
        bankTransactionId: `BTX-${suffix}-2`,
        direction: "DEBIT" as const,
        amountMinor: BigInt(300_000),
        currency: "TZS",
        transactionDate: "2026-07-02",
        sourceEvidenceRef: "STMT-A",
        idempotencyKey: `imp-${suffix}-2`,
      },
    ];
    const b1 = await ingestBankTransactions({
      tenantId: TENANT,
      accountId: acc.id,
      bankCode: "TESTBANK",
      sourceKind: "STATEMENT_IMPORT",
      transactions: txs,
      actor: ACTOR_CREATOR,
    });
    expect(b1.rowsIngested).toBe(2);
    expect(b1.duplicatesSkipped).toBe(0);
    const b2 = await ingestBankTransactions({
      tenantId: TENANT,
      accountId: acc.id,
      bankCode: "TESTBANK",
      sourceKind: "STATEMENT_IMPORT",
      transactions: txs,
      actor: ACTOR_CREATOR,
      replayedFromId: b1.batchId,
    });
    expect(b2.rowsIngested).toBe(0);
    expect(b2.duplicatesSkipped).toBe(2);
    const rows = await db
      .select()
      .from(bankTransactions)
      .where(and(eq(bankTransactions.tenantId, TENANT), eq(bankTransactions.accountId, acc.id)));
    expect(rows.length).toBe(2);
  });

  it("records uncertain status as requiring bank inquiry — no resubmission path exists", async () => {
    if (skip()) return;
    const rows = await db
      .select()
      .from(bankTransactions)
      .where(and(eq(bankTransactions.tenantId, TENANT), eq(bankTransactions.bankCode, "TESTBANK")));
    const tx = rows[0];
    const flagged = await flagPaymentStatusUnknown({
      tenantId: TENANT,
      transactionId: tx.id,
      actor: ACTOR_CREATOR,
      reason: "no response from bank after submission timeout",
    });
    expect(flagged.bankStatus).toBe("STATUS_UNKNOWN");
    expect(flagged.recovery).toContain("never resubmit");
    await markReconciliation({ tenantId: TENANT, transactionId: tx.id, reconciliationStatus: "EXCEPTION", actor: ACTOR_CREATOR });
    const exceptions = await listReconciliationExceptions(TENANT);
    expect(exceptions.some((e) => e.id === tx.id)).toBe(true);
  });
});

void BankingError;
void BANKING_POLICY;
void bankIngestBatches;
void bankAccountApplications;
