/**
 * BEYU OS — Single-Entry business-event engine (mandate §4/§12).
 *
 * Capture once: every originating business transaction receives a stable
 * global identity in business_events (migration 0102), keyed by a
 * deterministic idempotency key. A replayed capture returns the existing
 * event and creates nothing. Register synchronization goes through the
 * at-most-once delivery machine (automation_deliveries) and MUST NOT create
 * another taxable event merely because another register was updated —
 * tax events are created only by tax-engine.recordTaxEvent.
 *
 * Event identity and amounts are immutable (0102 identity-guard trigger);
 * corrections are superseding events. Processing status evolves under the
 * same guard with every transition recorded in event_status_history.
 */

import { createHash, randomUUID } from "node:crypto";
import { businessEvents, eventStatusHistory, legalEntities, automationDeliveries } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import {
  currencyScale,
  parseNumericString,
  toNumericString,
  MoneyError,
} from "@/lib/finance/exact-money";

export type Db = NodePgDatabase<Record<string, never>>;

export const BUSINESS_EVENT_STATUSES = [
  "RECEIVED",
  "CLASSIFIED",
  "MAPPED",
  "PARTIALLY_SYNCED",
  "SYNCED",
  "FAILED",
] as const;
export type BusinessEventStatus = (typeof BUSINESS_EVENT_STATUSES)[number];

export class EventEngineError extends Error {
  constructor(
    message: string,
    readonly code:
      | "VALIDATION_REFUSED"
      | "IDEMPOTENT_REPLAY"
      | "ILLEGAL_TRANSITION"
      | "OVERFLOW_REFUSED"
      | "EVIDENCE_REQUIRED"
      | "BOUNDARY_REFUSED",
  ) {
    super(message);
    this.name = "EventEngineError";
  }
}

export interface CaptureBusinessEventInput {
  tenantId: string;
  legalEntityId: string;
  jurisdictionCode: string;
  subnationalJurisdiction?: string | null;
  sourceSystem: string;
  sourceRecordId: string;
  eventType: string;
  eventClassification?: string;
  eventDate: string;
  accountingDate: string;
  taxPointDate?: string | null;
  currency: string;
  /** Exact monetary value as NUMERIC text at the currency's ISO 4217 scale. */
  amountExact: string;
  evidenceDocumentIds?: string[];
  approvalRef?: string | null;
  delegationRef?: string | null;
  /** A correcting capture names the event it supersedes at INSERT time. */
  supersedesEventId?: string | null;
  createdBy: string;
  auditRef: string;
}

/** Deterministic idempotency key over the capture identity. */
export function businessEventIdempotencyKey(input: {
  tenantId: string;
  sourceSystem: string;
  sourceRecordId: string;
  eventType: string;
  eventDate: string;
}): string {
  return createHash("sha256")
    .update(
      [input.tenantId, input.sourceSystem, input.sourceRecordId, input.eventType, input.eventDate].join("|"),
    )
    .digest("hex");
}

function assertExactAmount(currency: string, amountExact: string): void {
  let parsed;
  try {
    parsed = parseNumericString(amountExact, "amountExact");
  } catch (err) {
    if (err instanceof MoneyError) throw new EventEngineError(err.message, "VALIDATION_REFUSED");
    throw err;
  }
  const scale = currencyScale(currency);
  if (parsed.scale > scale) {
    throw new EventEngineError(
      `amountExact ${amountExact} has more fractional digits than ${currency} ISO 4217 scale ${scale}`,
      "VALIDATION_REFUSED",
    );
  }
}

/**
 * Capture one originating business transaction. Idempotent: a capture whose
 * (tenant|source|record|type|date) identity already exists returns the
 * existing event with replay=true and writes nothing.
 */
export async function captureBusinessEvent(
  db: Db,
  input: CaptureBusinessEventInput,
): Promise<{ id: string; replay: boolean; amountExact: string }> {
  if (!input.tenantId || !input.legalEntityId || !input.jurisdictionCode) {
    throw new EventEngineError("tenantId, legalEntityId and jurisdictionCode are required", "VALIDATION_REFUSED");
  }
  if (!input.sourceSystem || !input.sourceRecordId || !input.eventType || !input.createdBy) {
    throw new EventEngineError("sourceSystem, sourceRecordId, eventType and createdBy are required", "VALIDATION_REFUSED");
  }
  assertExactAmount(input.currency, input.amountExact);
  // The legal entity must belong to the capturing tenant — a foreign entity id
  // can never enter the register through any caller (boundary, not convention).
  const entityRows = await db
    .select({ id: legalEntities.id })
    .from(legalEntities)
    .where(and(eq(legalEntities.id, input.legalEntityId), eq(legalEntities.tenantId, input.tenantId)))
    .limit(1);
  if (!entityRows.length) {
    throw new EventEngineError(
      "legalEntityId is not a legal entity of the capturing tenant",
      "BOUNDARY_REFUSED",
    );
  }
  const idempotencyKey = businessEventIdempotencyKey(input);

  const byKey = await db
    .select({ id: businessEvents.id, amountExact: businessEvents.amountExact })
    .from(businessEvents)
    .where(eq(businessEvents.idempotencyKey, idempotencyKey))
    .limit(1);
  if (byKey.length) {
    return { id: byKey[0].id, replay: true, amountExact: String(byKey[0].amountExact) };
  }

  const id = `bevt_${randomUUID().slice(0, 12)}`;
  await db.insert(businessEvents).values({
    id,
    tenantId: input.tenantId,
    legalEntityId: input.legalEntityId,
    jurisdictionCode: input.jurisdictionCode,
    subnationalJurisdiction: input.subnationalJurisdiction ?? null,
    sourceSystem: input.sourceSystem,
    sourceRecordId: input.sourceRecordId,
    eventType: input.eventType,
    eventClassification: input.eventClassification ?? "UNCLASSIFIED",
    eventDate: input.eventDate,
    accountingDate: input.accountingDate,
    taxPointDate: input.taxPointDate ?? null,
    currency: input.currency,
    amountExact: input.amountExact,
    idempotencyKey,
    evidenceDocumentIds: input.evidenceDocumentIds ?? [],
    approvalRef: input.approvalRef ?? null,
    delegationRef: input.delegationRef ?? null,
    status: "RECEIVED",
    version: 1,
    supersedesEventId: input.supersedesEventId ?? null,
    createdBy: input.createdBy,
    auditRef: input.auditRef,
    createdAt: new Date().toISOString(),
  });
  return { id, replay: false, amountExact: input.amountExact };
}

/** Advance processing status; every transition lands in event_status_history. */
export async function transitionBusinessEventStatus(
  db: Db,
  input: {
    eventId: string;
    tenantId: string;
    toStatus: BusinessEventStatus;
    actorPartyId: string;
    reason?: string;
    evidenceRef?: string;
  },
): Promise<void> {
  const rows = await db
    .select()
    .from(businessEvents)
    .where(eq(businessEvents.id, input.eventId))
    .limit(1);
  const event = rows[0] as { id: string; tenantId: string; status: BusinessEventStatus; version: number } | undefined;
  if (!event || event.tenantId !== input.tenantId) {
    throw new EventEngineError("business event not found in tenant", "VALIDATION_REFUSED");
  }
  if (!input.actorPartyId) {
    throw new EventEngineError("a status transition requires an accountable actor", "BOUNDARY_REFUSED");
  }
  const allowed: Partial<Record<BusinessEventStatus, BusinessEventStatus[]>> = {
    RECEIVED: ["CLASSIFIED", "FAILED"],
    CLASSIFIED: ["MAPPED", "FAILED"],
    MAPPED: ["PARTIALLY_SYNCED", "SYNCED", "FAILED"],
    PARTIALLY_SYNCED: ["SYNCED", "FAILED"],
  };
  if (!(allowed[event.status] ?? []).includes(input.toStatus)) {
    throw new EventEngineError(`illegal transition ${event.status} -> ${input.toStatus}`, "ILLEGAL_TRANSITION");
  }
  const now = new Date().toISOString();
  await db.insert(eventStatusHistory).values({
    id: randomUUID(),
    tenantId: input.tenantId,
    domain: "BUSINESS_EVENT",
    eventId: event.id,
    fromStatus: event.status,
    toStatus: input.toStatus,
    actorPartyId: input.actorPartyId,
    reason: input.reason ?? null,
    evidenceRef: input.evidenceRef ?? null,
    createdAt: now,
  });
  await db
    .update(businessEvents)
    .set({ status: input.toStatus, version: event.version + 1 })
    .where(eq(businessEvents.id, event.id));
}

/**
 * At-most-once register synchronization through automation_deliveries.
 * Returns the existing delivery on replay. This function NEVER creates tax
 * events or journals — a register update only ever references its
 * originating event.
 */
export async function syncBusinessEventToRegister(
  db: Db,
  input: {
    tenantId: string;
    eventId: string;
    destinationRegister: string;
    mappingId?: string | null;
  },
): Promise<{ deliveryId: string; replay: boolean }> {
  const idempotencyKey = `${input.eventId}|${input.destinationRegister}`;
  const existing = await db
    .select({ id: automationDeliveries.id })
    .from(automationDeliveries)
    .where(eq(automationDeliveries.idempotencyKey, idempotencyKey))
    .limit(1);
  if (existing.length) return { deliveryId: existing[0].id, replay: true };
  const id = `adel_${randomUUID().slice(0, 12)}`;
  await db.insert(automationDeliveries).values({
    id,
    tenantId: input.tenantId,
    eventId: input.eventId,
    mappingId: input.mappingId ?? null,
    destinationRegister: input.destinationRegister,
    idempotencyKey,
    status: "PENDING",
  });
  return { deliveryId: id, replay: false };
}

/** Corrections supersede; they never edit. */
export async function supersedeBusinessEvent(
  db: Db,
  input: { eventId: string; tenantId: string; correction: CaptureBusinessEventInput },
): Promise<{ id: string; replay: boolean }> {
  return captureBusinessEvent(db, {
    ...input.correction,
    supersedesEventId: input.eventId,
    sourceRecordId: `${input.correction.sourceRecordId}#supersedes:${input.eventId}`,
  });
}

export { toNumericString };
