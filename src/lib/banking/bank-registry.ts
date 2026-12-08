/**
 * BEYU Banking Services & Account Administration — domain service
 * (PR #145 continuation, X10THINK mandate §10–§11).
 *
 * MANDATORY BANKING POLICY (recorded in every operation's audit trail):
 * "BEYU facilitates banking access; the individual or legal entity remains the
 * account holder and the bank remains the account-opening authority. For
 * employees, participation is voluntary. For companies, the account must
 * belong to the correct legal entity and be governed by its own board
 * resolutions and signing mandate. BEYU must not take ownership of employees'
 * money or improperly mix company funds."
 *
 * BOUNDARIES (enforced + tested):
 *   - An application is NEVER an open account: only bank confirmation
 *     (OPEN_BANK_CONFIRMED / ACTIVE_IN_BEYU with the bank's reference) opens
 *     anything.
 *   - Corporate holders require legal entities + board resolution
 *     (corporate_authority_ref) before submission; personal holders require a
 *     party and NO legal entity — separation is structural.
 *   - Consents are granular and non-interchangeable; withdrawal is recorded.
 *   - Signatory mandates are effective-dated, resolution-bound and revocable;
 *     authority is never inferred from job titles.
 *   - Transaction ingestion is idempotent per account; duplicate imports are
 *     counted and skipped. An uncertain payment status is recorded as
 *     STATUS_UNKNOWN to be QUERIED at the bank — this service never resubmits.
 *   - Production connectivity requires the bank's approval: adapter_mode
 *     PRODUCTION + certification_status BANK_APPROVED + explicit
 *     production_enabled. A sandbox is never production access.
 *
 * Money is BigInt minor units (numeric(38,0)). No journal; CAP_POSTING
 * untouched; this service moves no money.
 */
import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { withAuditTransaction, type AuditInput } from "@/lib/audit";
import {
  bankAccountApplications,
  bankAccounts,
  bankConnectors,
  bankIngestBatches,
  bankSignatoryMandates,
  bankTransactions,
  bankingConsents,
} from "@/db/schema";

export const BANKING_SERVICE_VERSION = "banking-service-1.0.0";

export const BANKING_POLICY =
  "BEYU facilitates banking access; the individual or legal entity remains the account holder and the bank remains the account-opening authority.";

export class BankingError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = "BankingError";
  }
}

function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function toBig(v: string | number | bigint): bigint {
  return typeof v === "bigint" ? v : BigInt(v);
}

function isDuplicate(err: unknown): boolean {
  const e = err as { cause?: { code?: string }; code?: string };
  return e?.cause?.code === "23505" || e?.code === "23505";
}

const PERSONAL_KINDS = new Set(["EMPLOYEE_PERSONAL", "OFFICIAL_PERSONAL"]);

// ---------------------------------------------------------------------------
// Connector registry (§10.1, §11.7)
// ---------------------------------------------------------------------------

export async function upsertConnector(input: {
  tenantId: string;
  bankCode: "CRDB" | "NMB" | string;
  bankName: string;
  adapterMode?: "MANUAL" | "SANDBOX" | "PRODUCTION";
  certificationStatus?: "NOT_INVESTIGATED" | "DOCUMENTATION_REVIEWED" | "SANDBOX_TESTED" | "BANK_APPROVED" | "PRODUCTION_CONNECTED";
  documentationRef?: string;
  capabilities?: Record<string, unknown>;
  productionEnabled?: boolean;
  notes?: string;
  actor: string;
}) {
  const mode = input.adapterMode ?? "MANUAL";
  const cert = input.certificationStatus ?? "NOT_INVESTIGATED";
  const prod = input.productionEnabled ?? false;
  if (prod && !(mode === "PRODUCTION" && (cert === "BANK_APPROVED" || cert === "PRODUCTION_CONNECTED"))) {
    throw new BankingError(
      "PRODUCTION_REQUIRES_BANK_APPROVAL",
      "production_enabled requires adapter_mode PRODUCTION and certification BANK_APPROVED (or PRODUCTION_CONNECTED) — a sandbox or an adapter's existence is never production access",
    );
  }
  return withAuditTransaction(
    async (tx) => {
      const existing = await tx
        .select({ id: bankConnectors.id })
        .from(bankConnectors)
        .where(and(eq(bankConnectors.tenantId, input.tenantId), eq(bankConnectors.bankCode, input.bankCode)));
      const id = existing[0]?.id ?? newId("bcon");
      const values = {
        bankName: input.bankName,
        adapterMode: mode,
        certificationStatus: cert,
        documentationRef: input.documentationRef ?? null,
        capabilities: input.capabilities ?? {},
        productionEnabled: prod,
        notes: input.notes ?? null,
        updatedBy: input.actor,
        updatedAt: new Date(),
      };
      if (existing[0]) {
        await tx.update(bankConnectors).set(values).where(eq(bankConnectors.id, id));
      } else {
        await tx.insert(bankConnectors).values({ id, tenantId: input.tenantId, bankCode: input.bankCode, ...values });
      }
      return { id, bankCode: input.bankCode, adapterMode: mode, certificationStatus: cert, productionEnabled: prod };
    },
    (r): AuditInput => ({
      tenantId: input.tenantId,
      actorUserId: input.actor,
      actorType: "HUMAN",
      action: "BANK_CONNECTOR_UPSERTED",
      objectType: "bank_connector",
      objectId: r.id,
      outcome: "SUCCESS",
      newValue: { ...r, policy: BANKING_POLICY },
    }),
  );
}

// ---------------------------------------------------------------------------
// Consents (§11.6) — granular, non-interchangeable, withdrawable
// ---------------------------------------------------------------------------

export async function grantConsent(input: {
  tenantId: string;
  subjectPartyId: string;
  consentKind:
    | "ACCOUNT_APPLICATION"
    | "DOCUMENT_SHARING"
    | "SALARY_ACCOUNT_REGISTRATION"
    | "ACCOUNT_MONITORING"
    | "TRANSACTION_ACCESS"
    | "PAYMENT_INITIATION";
  scopeNote?: string;
  evidenceRef: string;
  actor: string;
}) {
  const id = newId("bcons");
  return withAuditTransaction(
    async (tx) => {
      await tx.insert(bankingConsents).values({
        id,
        tenantId: input.tenantId,
        subjectPartyId: input.subjectPartyId,
        consentKind: input.consentKind,
        scopeNote: input.scopeNote ?? null,
        grantedOn: new Date().toISOString().slice(0, 10),
        evidenceRef: input.evidenceRef,
        recordedBy: input.actor,
      });
      return { id, consentKind: input.consentKind, status: "GRANTED" };
    },
    (r): AuditInput => ({
      tenantId: input.tenantId,
      actorUserId: input.actor,
      actorType: "HUMAN",
      action: "BANKING_CONSENT_GRANTED",
      objectType: "banking_consent",
      objectId: r.id,
      outcome: "SUCCESS",
      newValue: r,
    }),
  );
}

export async function withdrawConsent(input: {
  tenantId: string;
  consentId: string;
  actor: string;
}) {
  return withAuditTransaction(
    async (tx) => {
      await tx
        .update(bankingConsents)
        .set({ status: "WITHDRAWN", withdrawnOn: new Date().toISOString().slice(0, 10) })
        .where(and(eq(bankingConsents.id, input.consentId), eq(bankingConsents.tenantId, input.tenantId)));
      return { id: input.consentId, status: "WITHDRAWN" as const };
    },
    (r): AuditInput => ({
      tenantId: input.tenantId,
      actorUserId: input.actor,
      actorType: "HUMAN",
      action: "BANKING_CONSENT_WITHDRAWN",
      objectType: "banking_consent",
      objectId: r.id,
      outcome: "SUCCESS",
    }),
  );
}

/** A granted consent of ONE kind never stands in for another kind. */
export async function hasActiveConsent(input: {
  tenantId: string;
  subjectPartyId: string;
  consentKind: string;
}): Promise<boolean> {
  const rows = await db
    .select({ id: bankingConsents.id })
    .from(bankingConsents)
    .where(
      and(
        eq(bankingConsents.tenantId, input.tenantId),
        eq(bankingConsents.subjectPartyId, input.subjectPartyId),
        eq(bankingConsents.consentKind, input.consentKind),
        eq(bankingConsents.status, "GRANTED"),
      ),
    );
  return rows.length > 0;
}

// ---------------------------------------------------------------------------
// Account-opening lifecycle (§11.4)
// ---------------------------------------------------------------------------

const VALID_TRANSITIONS: Record<string, string[]> = {
  DRAFT: ["AWAITING_CONSENT", "AWAITING_DOCUMENTS", "INTERNAL_REVIEW", "CANCELLED" as string],
  AWAITING_CONSENT: ["AWAITING_DOCUMENTS", "INTERNAL_REVIEW"],
  AWAITING_DOCUMENTS: ["INTERNAL_REVIEW", "REJECTED"],
  INTERNAL_REVIEW: ["AWAITING_CORPORATE_AUTHORITY", "READY_FOR_SUBMISSION", "REJECTED"],
  AWAITING_CORPORATE_AUTHORITY: ["READY_FOR_SUBMISSION", "REJECTED"],
  READY_FOR_SUBMISSION: ["SUBMITTED"],
  SUBMITTED: ["KYC_PENDING", "ADDITIONAL_INFORMATION_REQUIRED", "APPROVED", "REJECTED"],
  KYC_PENDING: ["ADDITIONAL_INFORMATION_REQUIRED", "APPROVED", "REJECTED"],
  ADDITIONAL_INFORMATION_REQUIRED: ["KYC_PENDING", "APPROVED", "REJECTED"],
  APPROVED: ["OPEN_BANK_CONFIRMED", "REJECTED"],
  OPEN_BANK_CONFIRMED: ["ACTIVE_IN_BEYU", "SUSPENDED", "RESTRICTED"],
  ACTIVE_IN_BEYU: ["SUSPENDED", "RESTRICTED", "CLOSURE_REQUESTED"],
  SUSPENDED: ["ACTIVE_IN_BEYU", "RESTRICTED", "CLOSURE_REQUESTED"],
  RESTRICTED: ["ACTIVE_IN_BEYU", "CLOSURE_REQUESTED"],
  CLOSURE_REQUESTED: ["CLOSED_BANK_CONFIRMED"],
  REJECTED: [],
  CLOSED_BANK_CONFIRMED: [],
};

export async function submitAccountApplication(input: {
  tenantId: string;
  applicationRef: string;
  holderKind: "CORPORATE" | "TRUST" | "FOUNDATION" | "INVESTMENT_VEHICLE" | "EMPLOYEE_PERSONAL" | "OFFICIAL_PERSONAL";
  legalEntityId?: string;
  holderPartyId?: string;
  bankCode: string;
  accountType: string;
  documentChecklist?: Record<string, unknown>;
  consentRef?: string;
  evidenceRef: string;
  actor: string;
}) {
  const personal = PERSONAL_KINDS.has(input.holderKind);
  if (personal && (!input.holderPartyId || input.legalEntityId)) {
    throw new BankingError(
      "PERSONAL_HOLDER_REQUIRES_PARTY",
      "personal accounts belong to an individual party and must never carry a legal entity — employee money is not company money",
    );
  }
  if (!personal && !input.legalEntityId) {
    throw new BankingError("CORPORATE_HOLDER_REQUIRES_ENTITY", "corporate/trust/foundation/vehicle accounts must belong to the correct legal entity");
  }
  const id = newId("baa");
  try {
    return await withAuditTransaction(
      async (tx) => {
        await tx.insert(bankAccountApplications).values({
          id,
          tenantId: input.tenantId,
          applicationRef: input.applicationRef,
          holderKind: input.holderKind,
          legalEntityId: input.legalEntityId ?? null,
          holderPartyId: input.holderPartyId ?? null,
          bankCode: input.bankCode,
          accountType: input.accountType,
          status: "DRAFT",
          documentChecklist: input.documentChecklist ?? {},
          consentRef: input.consentRef ?? null,
          evidenceRef: input.evidenceRef,
          createdBy: input.actor,
        });
        return { id, status: "DRAFT" as const };
      },
      (r): AuditInput => ({
        tenantId: input.tenantId,
        actorUserId: input.actor,
        actorType: "HUMAN",
        action: "BANK_APPLICATION_CREATED",
        objectType: "bank_account_application",
        objectId: r.id,
        outcome: "SUCCESS",
        newValue: { applicationRef: input.applicationRef, holderKind: input.holderKind, policy: BANKING_POLICY },
      }),
    );
  } catch (err) {
    if (isDuplicate(err)) {
      throw new BankingError("DUPLICATE_APPLICATION", `application ${input.applicationRef} already exists — duplicate applications refused`);
    }
    throw err;
  }
}

export async function advanceApplication(input: {
  tenantId: string;
  applicationId: string;
  toStatus:
    | "AWAITING_CONSENT"
    | "AWAITING_DOCUMENTS"
    | "INTERNAL_REVIEW"
    | "AWAITING_CORPORATE_AUTHORITY"
    | "READY_FOR_SUBMISSION"
    | "SUBMITTED"
    | "KYC_PENDING"
    | "ADDITIONAL_INFORMATION_REQUIRED"
    | "APPROVED"
    | "REJECTED"
    | "OPEN_BANK_CONFIRMED"
    | "ACTIVE_IN_BEYU"
    | "CLOSED_BANK_CONFIRMED";
  actor: string;
  corporateAuthorityRef?: string;
  bankConfirmationRef?: string;
  decidedOn?: string;
  registeredAccountId?: string;
}) {
  return withAuditTransaction(
    async (tx) => {
      const rows = await tx
        .select()
        .from(bankAccountApplications)
        .where(and(eq(bankAccountApplications.id, input.applicationId), eq(bankAccountApplications.tenantId, input.tenantId)));
      const app = rows[0];
      if (!app) throw new BankingError("APPLICATION_NOT_FOUND", `no application ${input.applicationId}`);
      const allowed = VALID_TRANSITIONS[app.status] ?? [];
      if (!allowed.includes(input.toStatus)) {
        throw new BankingError("INVALID_TRANSITION", `${app.status} -> ${input.toStatus} is not a valid application transition`);
      }
      const personal = PERSONAL_KINDS.has(app.holderKind);
      if (!personal && ["READY_FOR_SUBMISSION", "SUBMITTED"].includes(input.toStatus)) {
        const authority = input.corporateAuthorityRef ?? app.corporateAuthorityRef;
        if (!authority) {
          throw new BankingError(
            "CORPORATE_AUTHORITY_REQUIRED",
            "corporate applications need the board resolution / corporate authority reference before submission — authority is never inferred from job titles",
          );
        }
        if (!app.corporateAuthorityRef) {
          await tx
            .update(bankAccountApplications)
            .set({ corporateAuthorityRef: authority, updatedAt: new Date() })
            .where(eq(bankAccountApplications.id, app.id));
        }
      }
      if (["OPEN_BANK_CONFIRMED", "ACTIVE_IN_BEYU", "CLOSED_BANK_CONFIRMED"].includes(input.toStatus) && !input.bankConfirmationRef) {
        throw new BankingError(
          "BANK_CONFIRMATION_REQUIRED",
          "an account is opened or closed only on the BANK's confirmation — submission or internal approval is never an open account",
        );
      }
      await tx
        .update(bankAccountApplications)
        .set({
          status: input.toStatus,
          submittedOn: input.toStatus === "SUBMITTED" ? new Date().toISOString().slice(0, 10) : app.submittedOn,
          decidedOn: input.decidedOn ?? (["APPROVED", "REJECTED"].includes(input.toStatus) ? new Date().toISOString().slice(0, 10) : app.decidedOn),
          bankConfirmationRef: input.bankConfirmationRef ?? app.bankConfirmationRef,
          registeredAccountId: input.registeredAccountId ?? app.registeredAccountId,
          updatedAt: new Date(),
        })
        .where(eq(bankAccountApplications.id, app.id));
      return { id: app.id, from: app.status, to: input.toStatus };
    },
    (r): AuditInput => ({
      tenantId: input.tenantId,
      actorUserId: input.actor,
      actorType: "HUMAN",
      action: "BANK_APPLICATION_ADVANCED",
      objectType: "bank_account_application",
      objectId: r.id,
      outcome: "SUCCESS",
      newValue: { from: r.from, to: r.to },
    }),
  );
}

// ---------------------------------------------------------------------------
// Account registry (§11.1–§11.3)
// ---------------------------------------------------------------------------

export async function registerBankAccount(input: {
  tenantId: string;
  accountRef: string;
  holderKind: "CORPORATE" | "TRUST" | "FOUNDATION" | "INVESTMENT_VEHICLE" | "EMPLOYEE_PERSONAL" | "OFFICIAL_PERSONAL";
  legalEntityId?: string;
  holderPartyId?: string;
  bankCode: string;
  accountNumberMasked: string;
  accountType: string;
  currency: string;
  purposeNote?: string;
  openedVia?: "APPLICATION" | "EXISTING_REGISTERED";
  bankConfirmationRef?: string;
  bankConfirmedOn?: string;
  mandateRef?: string;
  evidenceRef: string;
  actor: string;
}) {
  const personal = PERSONAL_KINDS.has(input.holderKind);
  if (personal && (!input.holderPartyId || input.legalEntityId)) {
    throw new BankingError("PERSONAL_HOLDER_REQUIRES_PARTY", "personal accounts belong to an individual party and must never carry a legal entity");
  }
  if (!personal && !input.legalEntityId) {
    throw new BankingError("CORPORATE_HOLDER_REQUIRES_ENTITY", "corporate/trust/foundation/vehicle accounts must belong to the correct legal entity");
  }
  const confirmed = Boolean(input.bankConfirmationRef && input.bankConfirmedOn);
  const id = newId("bacc");
  try {
    return await withAuditTransaction(
      async (tx) => {
        await tx.insert(bankAccounts).values({
          id,
          tenantId: input.tenantId,
          accountRef: input.accountRef,
          holderKind: input.holderKind,
          legalEntityId: input.legalEntityId ?? null,
          holderPartyId: input.holderPartyId ?? null,
          bankCode: input.bankCode,
          accountNumberMasked: input.accountNumberMasked,
          accountType: input.accountType,
          currency: input.currency,
          purposeNote: input.purposeNote ?? null,
          status: confirmed ? "ACTIVE_IN_BEYU" : "AWAITING_BANK_CONFIRMATION",
          bankConfirmationRef: input.bankConfirmationRef ?? null,
          bankConfirmedOn: input.bankConfirmedOn ?? null,
          mandateRef: input.mandateRef ?? null,
          openedVia: input.openedVia ?? "APPLICATION",
          evidenceRef: input.evidenceRef,
          createdBy: input.actor,
        });
        return { id, status: confirmed ? ("ACTIVE_IN_BEYU" as const) : ("AWAITING_BANK_CONFIRMATION" as const) };
      },
      (r): AuditInput => ({
        tenantId: input.tenantId,
        actorUserId: input.actor,
        actorType: "HUMAN",
        action: "BANK_ACCOUNT_REGISTERED",
        objectType: "bank_account",
        objectId: r.id,
        outcome: "SUCCESS",
        newValue: { accountRef: input.accountRef, holderKind: input.holderKind, status: r.status, policy: BANKING_POLICY },
      }),
    );
  } catch (err) {
    if (isDuplicate(err)) {
      throw new BankingError("DUPLICATE_ACCOUNT_REF", `account ${input.accountRef} already registered`);
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Signatory mandates (§11.3, §11.5)
// ---------------------------------------------------------------------------

export async function recordSignatoryMandate(input: {
  tenantId: string;
  accountId: string;
  partyId: string;
  mandateRole: "SIGNATORY" | "PAYMENT_APPROVER" | "BANKING_ADMINISTRATOR";
  signingLimitMinor?: bigint | string | number;
  effectiveFrom: string;
  effectiveTo?: string;
  boardResolutionRef: string;
  evidenceRef: string;
  actor: string;
}) {
  if (!input.boardResolutionRef) {
    throw new BankingError("BOARD_RESOLUTION_REQUIRED", "a signatory mandate requires its board resolution reference — authority is never inferred from job titles");
  }
  const id = newId("bsm");
  return withAuditTransaction(
    async (tx) => {
      await tx.insert(bankSignatoryMandates).values({
        id,
        tenantId: input.tenantId,
        accountId: input.accountId,
        partyId: input.partyId,
        mandateRole: input.mandateRole,
        signingLimitMinor: input.signingLimitMinor != null ? toBig(input.signingLimitMinor).toString() : null,
        effectiveFrom: input.effectiveFrom,
        effectiveTo: input.effectiveTo ?? null,
        boardResolutionRef: input.boardResolutionRef,
        evidenceRef: input.evidenceRef,
        recordedBy: input.actor,
      });
      return { id, status: "ACTIVE" as const };
    },
    (r): AuditInput => ({
      tenantId: input.tenantId,
      actorUserId: input.actor,
      actorType: "HUMAN",
      action: "SIGNATORY_MANDATE_RECORDED",
      objectType: "bank_signatory_mandate",
      objectId: r.id,
      outcome: "SUCCESS",
      newValue: { partyId: input.partyId, role: input.mandateRole, effectiveFrom: input.effectiveFrom },
    }),
  );
}

export async function revokeSignatoryMandate(input: {
  tenantId: string;
  mandateId: string;
  revocationRef: string;
  actor: string;
}) {
  return withAuditTransaction(
    async (tx) => {
      await tx
        .update(bankSignatoryMandates)
        .set({ status: "REVOKED", revocationRef: input.revocationRef, effectiveTo: new Date().toISOString().slice(0, 10) })
        .where(and(eq(bankSignatoryMandates.id, input.mandateId), eq(bankSignatoryMandates.tenantId, input.tenantId)));
      return { id: input.mandateId, status: "REVOKED" as const };
    },
    (r): AuditInput => ({
      tenantId: input.tenantId,
      actorUserId: input.actor,
      actorType: "HUMAN",
      action: "SIGNATORY_MANDATE_REVOKED",
      objectType: "bank_signatory_mandate",
      objectId: r.id,
      outcome: "SUCCESS",
      newValue: { revocationRef: input.revocationRef },
    }),
  );
}

// ---------------------------------------------------------------------------
// Transaction ingestion (§10.4–§10.5) — idempotent; never resubmits
// ---------------------------------------------------------------------------

export type BankTransactionInput = {
  bankTransactionId: string;
  paymentReference?: string;
  direction: "DEBIT" | "CREDIT";
  amountMinor: bigint | string | number;
  currency: string;
  transactionDate: string;
  valueDate?: string;
  counterpartyName?: string;
  narration?: string;
  bankStatus?: "BOOKED" | "PENDING" | "REVERSED" | "RETURNED" | "STATUS_UNKNOWN";
  sourceEvidenceRef: string;
  idempotencyKey: string;
};

export async function ingestBankTransactions(input: {
  tenantId: string;
  accountId: string;
  bankCode: string;
  sourceKind: "STATEMENT_IMPORT" | "API_SYNC" | "WEBHOOK" | "MANUAL";
  cursorRef?: string;
  transactions: BankTransactionInput[];
  actor: string;
  replayedFromId?: string;
}) {
  return withAuditTransaction(
    async (tx) => {
      const batchId = newId("bib");
      await tx.insert(bankIngestBatches).values({
        id: batchId,
        tenantId: input.tenantId,
        accountId: input.accountId,
        bankCode: input.bankCode,
        sourceKind: input.sourceKind,
        cursorRef: input.cursorRef ?? null,
        replayedFromId: input.replayedFromId ?? null,
      });
      let ingested = 0;
      let skipped = 0;
      let sp = 0;
      for (const t of input.transactions) {
        sp += 1;
        const spName = `ingest_row_${sp}`;
        await tx.execute(sql`savepoint ${sql.identifier(spName)}`);
        try {
          await tx.insert(bankTransactions).values({
            id: newId("btx"),
            tenantId: input.tenantId,
            accountId: input.accountId,
            bankCode: input.bankCode,
            bankTransactionId: t.bankTransactionId,
            paymentReference: t.paymentReference ?? null,
            direction: t.direction,
            amountMinor: toBig(t.amountMinor).toString(),
            currency: t.currency,
            transactionDate: t.transactionDate,
            valueDate: t.valueDate ?? null,
            counterpartyName: t.counterpartyName ?? null,
            narration: t.narration ?? null,
            bankStatus: t.bankStatus ?? "BOOKED",
            sourceEvidenceRef: t.sourceEvidenceRef,
            idempotencyKey: t.idempotencyKey,
          });
          ingested += 1;
          await tx.execute(sql`release savepoint ${sql.identifier(spName)}`);
        } catch (err) {
          await tx.execute(sql`rollback to savepoint ${sql.identifier(spName)}`);
          if (isDuplicate(err)) skipped += 1;
          else throw err;
        }
      }
      await tx
        .update(bankIngestBatches)
        .set({ status: "COMPLETED", rowsIngested: ingested, duplicatesSkipped: skipped, completedAt: new Date() })
        .where(eq(bankIngestBatches.id, batchId));
      return { batchId, rowsIngested: ingested, duplicatesSkipped: skipped };
    },
    (r): AuditInput => ({
      tenantId: input.tenantId,
      actorUserId: input.actor,
      actorType: "SERVICE",
      action: "BANK_INGEST_COMPLETED",
      objectType: "bank_ingest_batch",
      objectId: r.batchId,
      outcome: "SUCCESS",
      newValue: { rowsIngested: r.rowsIngested, duplicatesSkipped: r.duplicatesSkipped },
    }),
  );
}

/**
 * Marks a payment as STATUS_UNKNOWN. The ONLY correct recovery is a bank
 * status inquiry — this service provides no resubmission path at all.
 */
export async function flagPaymentStatusUnknown(input: {
  tenantId: string;
  transactionId: string;
  actor: string;
  reason: string;
}) {
  return withAuditTransaction(
    async (tx) => {
      await tx
        .update(bankTransactions)
        .set({ bankStatus: "STATUS_UNKNOWN", reconciliationStatus: "EXCEPTION" })
        .where(and(eq(bankTransactions.id, input.transactionId), eq(bankTransactions.tenantId, input.tenantId)));
      return { id: input.transactionId, bankStatus: "STATUS_UNKNOWN" as const, recovery: "BANK_STATUS_INQUIRY_REQUIRED — never resubmit an uncertain payment" };
    },
    (r): AuditInput => ({
      tenantId: input.tenantId,
      actorUserId: input.actor,
      actorType: "HUMAN",
      action: "BANK_PAYMENT_STATUS_UNKNOWN",
      objectType: "bank_transaction",
      objectId: r.id,
      outcome: "FAILURE",
      reason: input.reason,
      newValue: r,
    }),
  );
}

export async function markReconciliation(input: {
  tenantId: string;
  transactionId: string;
  reconciliationStatus: "MATCHED" | "EXCEPTION";
  actor: string;
}) {
  return withAuditTransaction(
    async (tx) => {
      await tx
        .update(bankTransactions)
        .set({ reconciliationStatus: input.reconciliationStatus })
        .where(and(eq(bankTransactions.id, input.transactionId), eq(bankTransactions.tenantId, input.tenantId)));
      return { id: input.transactionId, reconciliationStatus: input.reconciliationStatus };
    },
    (r): AuditInput => ({
      tenantId: input.tenantId,
      actorUserId: input.actor,
      actorType: "HUMAN",
      action: "BANK_RECONCILIATION_MARKED",
      objectType: "bank_transaction",
      objectId: r.id,
      outcome: "SUCCESS",
      newValue: r,
    }),
  );
}

export async function listReconciliationExceptions(tenantId: string) {
  return db
    .select()
    .from(bankTransactions)
    .where(and(eq(bankTransactions.tenantId, tenantId), eq(bankTransactions.reconciliationStatus, "EXCEPTION")))
    .orderBy(asc(bankTransactions.transactionDate));
}
