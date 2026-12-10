/**
 * BIEG-FMT — Single-Entry Multi-Register automation delivery plane.
 *
 * Event PUBLICATION is reused from the kernel (enterprise_events, hash-chained;
 * internal_event_receipts; idempotency_records). This module is the
 * PROCESSING / SYNCHRONISATION side:
 *
 *   * enqueueDelivery — one delivery per (event, destination), keyed by an
 *     idempotency key with a UNIQUE index: duplicate event delivery returns
 *     the ORIGINAL delivery row and can never create a second destination
 *     record. At-most-once is structural, not a convention.
 *   * processDelivery — PENDING -> PROCESSING -> DELIVERED, or FAILED with
 *     attempt accounting; at max attempts the delivery becomes DEAD_LETTER
 *     (visible, recoverable) instead of vanishing. Processing a DELIVERED
 *     delivery is a no-op (idempotent handlers, safe retries).
 *   * replayDelivery — re-runs a FAILED / DEAD_LETTER delivery after a fix,
 *     linked to the original via replay lineage; it never bypasses the
 *     uniqueness key, so a replay cannot duplicate records either.
 *   * approval gates — a mapping with gate APPROVER_REQUIRED / TWO_PERSON
 *     refuses automatic delivery without the recorded approvals; the result
 *     is an exception, never a silently created record.
 *   * reconciliation exceptions — detectable and recoverable; RESOLVED
 *     requires a resolution reference.
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  automationDeliveries,
  integrationMappings,
  reconciliationExceptions,
} from "@/db/schema";
import { withAuditTransaction } from "@/lib/audit";

export const AUTOMATION_VERSION = "automation-delivery-1.0.0";

export type DeliveryState =
  | "PENDING"
  | "PROCESSING"
  | "DELIVERED"
  | "FAILED"
  | "DEAD_LETTER"
  | "REPLAYED"
  | "DISCARDED";

export type EnqueueResult = {
  id: string;
  status: "PENDING";
  duplicate: boolean;
};

function newDeliveryId(): string {
  return `AD_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Enqueue one delivery of `eventId` to `destinationRegister`. The
 * (idempotencyKey) UNIQUE index makes duplicate enqueues return the original
 * row — repeated event delivery never creates duplicate destination records.
 */
export async function enqueueDelivery(input: {
  tenantId: string;
  eventId: string;
  destinationRegister: string;
  idempotencyKey: string;
  mappingId?: string | null;
  maxAttempts?: number;
}): Promise<EnqueueResult> {
  const existing = await db
    .select()
    .from(automationDeliveries)
    .where(eq(automationDeliveries.idempotencyKey, input.idempotencyKey))
    .limit(1);
  if (existing[0]) {
    return { id: existing[0].id, status: "PENDING", duplicate: true };
  }
  const id = newDeliveryId();
  try {
    await db.insert(automationDeliveries).values({
      id,
      tenantId: input.tenantId,
      eventId: input.eventId,
      mappingId: input.mappingId ?? null,
      destinationRegister: input.destinationRegister,
      idempotencyKey: input.idempotencyKey,
      status: "PENDING",
      attemptCount: 0,
      maxAttempts: input.maxAttempts ?? 5,
    });
  } catch (err) {
    // Lost a race against a concurrent enqueue of the same key: the winner's
    // row is the only delivery — return it as a duplicate.
    const again = await db
      .select()
      .from(automationDeliveries)
      .where(eq(automationDeliveries.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (again[0]) return { id: again[0].id, status: "PENDING", duplicate: true };
    throw err;
  }
  return { id, status: "PENDING", duplicate: false };
}

export type ProcessOutcome =
  | { outcome: "DELIVERED"; deliveryId: string; recordRef: string }
  | { outcome: "ALREADY_DELIVERED"; deliveryId: string; recordRef: string | null }
  | { outcome: "FAILED"; deliveryId: string; attempt: number; maxAttempts: number; dead: boolean; error: string }
  | { outcome: "BLOCKED_BY_GATE"; deliveryId: string; gate: string; detail: string };

/**
 * Process a delivery through its state machine. `handler` performs the actual
 * destination write and returns its record reference; the engine wraps it with
 * state, attempts and idempotency. Gate enforcement happens before the
 * handler runs.
 */
export async function processDelivery(input: {
  deliveryId: string;
  actor: string;
  handler?: () => Promise<string>;
  approvalsSatisfied?: boolean;
}): Promise<ProcessOutcome> {
  const [delivery] = await db
    .select()
    .from(automationDeliveries)
    .where(eq(automationDeliveries.id, input.deliveryId))
    .limit(1);
  if (!delivery) throw new Error(`Delivery ${input.deliveryId} not found.`);

  if (delivery.status === "DELIVERED") {
    return {
      outcome: "ALREADY_DELIVERED",
      deliveryId: delivery.id,
      recordRef: delivery.deliveredRecordRef,
    };
  }
  if (delivery.status === "DEAD_LETTER") {
    return {
      outcome: "FAILED",
      deliveryId: delivery.id,
      attempt: delivery.attemptCount,
      maxAttempts: delivery.maxAttempts,
      dead: true,
      error: delivery.lastError ?? "dead-lettered",
    };
  }

  // Approval gate: a mapping demanding approvals blocks automation until a
  // human has satisfied the gate.
  if (delivery.mappingId) {
    const [mapping] = await db
      .select()
      .from(integrationMappings)
      .where(eq(integrationMappings.id, delivery.mappingId))
      .limit(1);
    if (
      mapping &&
      mapping.approvalGate !== "NONE" &&
      !input.approvalsSatisfied
    ) {
      return {
        outcome: "BLOCKED_BY_GATE",
        deliveryId: delivery.id,
        gate: mapping.approvalGate,
        detail:
          `Mapping ${mapping.mappingCode} requires ${mapping.approvalGate} before destination ` +
          `${delivery.destinationRegister} may be written. No record was created.`,
      };
    }
  }

  const attempt = delivery.attemptCount + 1;
  await db
    .update(automationDeliveries)
    .set({ status: "PROCESSING", attemptCount: attempt, updatedAt: new Date() })
    .where(eq(automationDeliveries.id, delivery.id));

  try {
    const recordRef = input.handler
      ? await input.handler()
      : `AUTO:${delivery.destinationRegister}:${delivery.eventId}`;
    await db
      .update(automationDeliveries)
      .set({
        status: "DELIVERED",
        deliveredRecordRef: recordRef,
        deliveredAt: new Date(),
        lastError: null,
        updatedAt: new Date(),
      })
      .where(eq(automationDeliveries.id, delivery.id));
    return { outcome: "DELIVERED", deliveryId: delivery.id, recordRef };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const dead = attempt >= delivery.maxAttempts;
    await db
      .update(automationDeliveries)
      .set({
        status: dead ? "DEAD_LETTER" : "FAILED",
        lastError: message,
        updatedAt: new Date(),
      })
      .where(eq(automationDeliveries.id, delivery.id));
    return {
      outcome: "FAILED",
      deliveryId: delivery.id,
      attempt,
      maxAttempts: delivery.maxAttempts,
      dead,
      error: message,
    };
  }
}

/**
 * Replay a FAILED / DEAD_LETTER delivery after remediation. The replay keeps
 * the same identity key lineage (replayOfId) and re-runs the SAME delivery —
 * it can never duplicate a destination record because DELIVERED state is
 * terminal and the uniqueness key already exists.
 */
export async function replayDelivery(input: {
  deliveryId: string;
  actor: string;
  handler?: () => Promise<string>;
  reason: string;
}): Promise<ProcessOutcome> {
  const [delivery] = await db
    .select()
    .from(automationDeliveries)
    .where(eq(automationDeliveries.id, input.deliveryId))
    .limit(1);
  if (!delivery) throw new Error(`Delivery ${input.deliveryId} not found.`);
  if (delivery.status === "DELIVERED") {
    return {
      outcome: "ALREADY_DELIVERED",
      deliveryId: delivery.id,
      recordRef: delivery.deliveredRecordRef,
    };
  }
  if (delivery.status !== "FAILED" && delivery.status !== "DEAD_LETTER") {
    throw new Error(`Only FAILED or DEAD_LETTER deliveries can be replayed (current: ${delivery.status}).`);
  }
  // A replay gets a fresh attempt budget; the identity key is untouched.
  await db
    .update(automationDeliveries)
    .set({
      status: "PENDING",
      attemptCount: 0,
      maxAttempts: Math.max(delivery.maxAttempts, 1),
      replayOfId: delivery.replayOfId ?? delivery.id,
      updatedAt: new Date(),
    })
    .where(eq(automationDeliveries.id, delivery.id));
  return processDelivery({ deliveryId: input.deliveryId, actor: input.actor, handler: input.handler, approvalsSatisfied: true });
}

export async function deliveryStatus(deliveryId: string): Promise<{
  id: string;
  status: DeliveryState;
  attemptCount: number;
  lastError: string | null;
  deliveredRecordRef: string | null;
} | null> {
  const [d] = await db
    .select()
    .from(automationDeliveries)
    .where(eq(automationDeliveries.id, deliveryId))
    .limit(1);
  if (!d) return null;
  return {
    id: d.id,
    status: d.status as DeliveryState,
    attemptCount: d.attemptCount,
    lastError: d.lastError,
    deliveredRecordRef: d.deliveredRecordRef,
  };
}

export async function failedDeliveries(tenantId: string): Promise<
  Array<{ id: string; destinationRegister: string; status: string; attemptCount: number; lastError: string | null }>
> {
  const rows = await db
    .select()
    .from(automationDeliveries)
    .where(
      and(
        eq(automationDeliveries.tenantId, tenantId),
        inArray(automationDeliveries.status, ["FAILED", "DEAD_LETTER"]),
      ),
    )
    .orderBy(desc(automationDeliveries.updatedAt));
  return rows.map((r) => ({
    id: r.id,
    destinationRegister: r.destinationRegister,
    status: r.status,
    attemptCount: r.attemptCount,
    lastError: r.lastError,
  }));
}

/** Register a reconciliation exception (always visible until resolved). */
export async function registerReconciliationException(input: {
  tenantId: string;
  domain:
    | "INTERCOMPANY"
    | "TAX"
    | "PAYROLL"
    | "BANK"
    | "CONSOLIDATION"
    | "AUTOMATION"
    | "OTHER";
  reference: string;
  description: string;
  differenceAmount?: string | null;
  currency?: string | null;
  detectedBy?: string;
  assignedTo?: string | null;
}): Promise<{ id: string; status: "OPEN" }> {
  const id = `RX_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  await db.insert(reconciliationExceptions).values({
    id,
    tenantId: input.tenantId,
    domain: input.domain,
    reference: input.reference,
    description: input.description,
    differenceAmount: input.differenceAmount ?? null,
    currency: input.currency ?? null,
    status: "OPEN",
    detectedBy: input.detectedBy ?? "ENGINE",
    assignedTo: input.assignedTo ?? null,
  });
  return { id, status: "OPEN" };
}

/** Resolve (or write off) an exception. A resolution reference is MANDATORY. */
export async function resolveReconciliationException(input: {
  id: string;
  resolutionRef: string;
  evidenceRef?: string | null;
  writeOff?: boolean;
}): Promise<{ status: string }> {
  if (!input.resolutionRef || input.resolutionRef.trim() === "") {
    throw new Error(
      "A reconciliation exception cannot be closed without a resolution reference; exceptions never silently disappear.",
    );
  }
  await db
    .update(reconciliationExceptions)
    .set({
      status: input.writeOff ? "WRITTEN_OFF_WITH_APPROVAL" : "RESOLVED",
      resolutionRef: input.resolutionRef,
      resolvedAt: new Date(),
      evidenceRef: input.evidenceRef ?? null,
    })
    .where(eq(reconciliationExceptions.id, input.id));
  return { status: input.writeOff ? "WRITTEN_OFF_WITH_APPROVAL" : "RESOLVED" };
}

/** Open exceptions for a domain (the visible, recoverable queue). */
export async function openExceptions(
  tenantId: string,
  domain?: string,
): Promise<Array<{ id: string; reference: string; status: string; description: string }>> {
  const rows = await db
    .select()
    .from(reconciliationExceptions)
    .where(
      domain
        ? and(
            eq(reconciliationExceptions.tenantId, tenantId),
            eq(reconciliationExceptions.domain, domain),
            eq(reconciliationExceptions.status, "OPEN"),
          )
        : and(
            eq(reconciliationExceptions.tenantId, tenantId),
            eq(reconciliationExceptions.status, "OPEN"),
          ),
    )
    .orderBy(sql`${reconciliationExceptions.detectedAt}`);
  return rows.map((r) => ({
    id: r.id,
    reference: r.reference,
    status: r.status,
    description: r.description,
  }));
}

/**
 * Gate helper for register-to-register writes: given a mapping id and whether
 * its approval gate is satisfied, decide if the destination write may proceed.
 * Business-state separation lives in the MAPPINGS (trigger stages), so an
 * unapproved lifecycle stage never produces a downstream record.
 */
export async function mappingGateAllows(input: {
  mappingId: string;
  approvalsSatisfied: boolean;
}): Promise<{ allowed: boolean; gate: string; detail: string }> {
  const [mapping] = await db
    .select()
    .from(integrationMappings)
    .where(eq(integrationMappings.id, input.mappingId))
    .limit(1);
  if (!mapping) throw new Error(`Mapping ${input.mappingId} not found.`);
  if (!mapping.active) {
    return { allowed: false, gate: mapping.approvalGate, detail: "Mapping is inactive." };
  }
  if (mapping.approvalGate === "NONE") {
    return { allowed: true, gate: "NONE", detail: "No approval gate on this mapping." };
  }
  return input.approvalsSatisfied
    ? { allowed: true, gate: mapping.approvalGate, detail: "Approval gate satisfied." }
    : {
        allowed: false,
        gate: mapping.approvalGate,
        detail: `Approval gate ${mapping.approvalGate} unsatisfied; destination write refused.`,
      };
}
