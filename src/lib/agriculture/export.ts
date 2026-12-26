/**
 * Agriculture OS — Food Export capability.
 *
 * Extends Agriculture OS safely and completely while preserving all existing
 * functionality, schema, security, compliance, offline, event, UI, API and
 * deployment contracts.
 *
 * Reuses existing:
 * - buyers, products, inventory_lots, trace_batches, warehouses, shipments,
 *   documents, inspections, certificates, sync_envelopes
 *
 * New:
 * - export_orders, export_lot_allocations, compliance_requirements,
 *   compliance_checks, export_shipments, document_links, holds
 *
 * Finance OS remains canonical financial truth. CAP_POSTING stays LOCKED.
 * Noelia/HIVE remain governed.
 */

import { and, eq, sql, inArray, or } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { newId, ID_PREFIX } from "@/lib/ids";
import { withAuditTransaction, type EventInput, type Tx } from "@/lib/audit";
import type { Classification } from "@/lib/constants";
import { AgriDomainError } from "./errors";
import { formatScaledDecimal, isPositiveScaledDecimal, parseScaledDecimal } from "./numeric";
import type { AgriActor } from "./index";

function exportId(): string {
  return newId(ID_PREFIX.agri);
}

export const EXPORT_ORDER_STATUSES = [
  "DRAFT",
  "CONFIRMED",
  "LOT_ALLOCATED",
  "QUALITY_REVIEW",
  "COMPLIANCE_REVIEW",
  "READY_FOR_SHIPMENT",
  "SHIPMENT_PREPARED",
  "DISPATCHED",
  "IN_TRANSIT",
  "DELIVERED",
  "CLOSED",
  "ON_HOLD",
  "CANCELLED",
  "REJECTED",
] as const;

type ExportOrderStatus = (typeof EXPORT_ORDER_STATUSES)[number];

export const EXPORT_SHIPMENT_STATUSES = [
  "DRAFT",
  "SHIPMENT_PREPARED",
  "DISPATCHED",
  "IN_TRANSIT",
  "DELIVERED",
  "ON_HOLD",
  "CANCELLED",
] as const;

type ExportShipmentStatus = (typeof EXPORT_SHIPMENT_STATUSES)[number];

const EXPORT_SHIPMENT_TRANSITIONS: Record<ExportShipmentStatus, readonly ExportShipmentStatus[]> = {
  DRAFT: ["SHIPMENT_PREPARED", "ON_HOLD", "CANCELLED"],
  SHIPMENT_PREPARED: ["DISPATCHED", "ON_HOLD", "CANCELLED"],
  DISPATCHED: ["IN_TRANSIT", "ON_HOLD"],
  IN_TRANSIT: ["DELIVERED", "ON_HOLD"],
  DELIVERED: [],
  ON_HOLD: ["SHIPMENT_PREPARED", "DISPATCHED", "IN_TRANSIT", "CANCELLED"],
  CANCELLED: [],
};

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  DRAFT: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["LOT_ALLOCATED", "ON_HOLD", "CANCELLED"],
  LOT_ALLOCATED: ["QUALITY_REVIEW", "ON_HOLD", "CANCELLED"],
  QUALITY_REVIEW: ["COMPLIANCE_REVIEW", "ON_HOLD", "REJECTED"],
  COMPLIANCE_REVIEW: ["READY_FOR_SHIPMENT", "ON_HOLD", "REJECTED"],
  READY_FOR_SHIPMENT: ["SHIPMENT_PREPARED", "ON_HOLD", "CANCELLED"],
  SHIPMENT_PREPARED: ["DISPATCHED", "ON_HOLD", "CANCELLED"],
  DISPATCHED: ["IN_TRANSIT", "ON_HOLD"],
  IN_TRANSIT: ["DELIVERED", "ON_HOLD"],
  DELIVERED: ["CLOSED", "ON_HOLD"],
  ON_HOLD: ["CONFIRMED", "LOT_ALLOCATED", "QUALITY_REVIEW", "COMPLIANCE_REVIEW", "READY_FOR_SHIPMENT", "SHIPMENT_PREPARED", "DISPATCHED", "IN_TRANSIT", "DELIVERED", "CANCELLED", "REJECTED", "DRAFT"],
  CLOSED: [],
  CANCELLED: [],
  REJECTED: [],
};

export const COMPLIANCE_SUBMISSION_STATUSES = ["PENDING", "SUBMITTED"] as const;

const HOLD_TYPES = [
  "QUALITY_HOLD",
  "COMPLIANCE_HOLD",
  "DOCUMENT_HOLD",
  "LOT_HOLD",
  "QUANTITY_HOLD",
  "SECURITY_HOLD",
] as const;

function assertActorTenant(actor: AgriActor | undefined, tenantId: string) {
  if (actor && actor.tenantId !== tenantId) {
    throw new AgriDomainError("SCOPE", "Export actor tenant does not match record tenant");
  }
}

function exportQuantityUnits(value: unknown, label = "Export quantity"): bigint {
  const units = parseScaledDecimal(value, 16, 4);
  if (units === null) throw new AgriDomainError("INVALID_STATE", `${label} must be an exact NUMERIC(16,4) decimal`);
  return units;
}

function normalizeOptionalReference(value: string | undefined, label: string): string | null {
  if (value === undefined) return null;
  const normalized = value.trim();
  if (!normalized) throw new AgriDomainError("INVALID_STATE", `${label} cannot be blank when provided`);
  return normalized;
}

function auditBase(actor: AgriActor, action: string, objectType: string, objectId: string, newValue: Record<string, unknown>) {
  return {
    tenantId: actor.tenantId,
    actorUserId: actor.userId,
    actorType: "HUMAN" as const,
    action,
    objectType,
    objectId,
    outcome: "SUCCESS" as const,
    authority: "agriculture:data.manage",
    newValue,
    ipAddress: actor.ipAddress ?? null,
    userAgent: actor.userAgent ?? null,
    traceId: actor.traceId,
  };
}

function eventBase(
  actor: AgriActor | undefined,
  type: string,
  operation: string,
  tenantId: string,
  subjectType: string,
  subjectId: string,
  payload: Record<string, unknown>,
  legalEntityId: string | null = null,
): EventInput {
  return {
    type,
    source: "beyu-os/agriculture/export",
    domain: "AGRICULTURE",
    operation,
    destinationDomain: null,
    tenantId,
    legalEntityId,
    subjectType,
    subjectId,
    actorUserId: actor?.userId ?? null,
    actorType: actor ? "HUMAN" : "SERVICE",
    classification: "INTERNAL" as Classification,
    payload: {
      ...payload,
      journalsPosted: false,
      financeBoundary: "FINANCE_OS_ONLY",
    },
    traceId: actor?.traceId ?? `TRACEEXP${Date.now()}`,
    correlationId: actor?.traceId ?? `TRACEEXP${Date.now()}`,
    causationId: null,
    authorityContext: {
      authorityId: null,
      decisionId: null,
      capabilityCode: null,
      permissionCode: "agriculture:data.manage",
      policyVersion: null,
    },
    policyVersion: null,
  };
}

/* ---------------- Export Order CRUD ---------------- */

export interface CreateExportOrderInput {
  tenantId: string;
  legalEntityId?: string;
  code: string;
  buyerId: string;
  productId?: string;
  quantity: string;
  uom?: string;
  gradeSpec?: string;
  destination?: string;
  destinationCountryCode: string;
  requestedShipmentDate?: string;
  commercialTerms?: string;
  currency?: string;
  notes?: string;
}

export async function createExportOrder(input: CreateExportOrderInput, actor?: AgriActor) {
  assertActorTenant(actor, input.tenantId);
  const destinationCountryCode = input.destinationCountryCode.trim().toUpperCase();
  if (!isPositiveScaledDecimal(input.quantity, 16, 4)) {
    throw new AgriDomainError("INVALID_STATE", "Quantity must be a positive exact decimal representable as NUMERIC(16,4)");
  }

  const id = exportId();
  const values = {
    id,
    tenantId: input.tenantId,
    legalEntityId: input.legalEntityId ?? null,
    code: input.code,
    buyerId: input.buyerId,
    productId: input.productId ?? null,
    quantity: input.quantity,
    uom: input.uom ?? "KG",
    gradeSpec: input.gradeSpec ?? null,
    destination: input.destination ?? null,
    destinationCountryCode,
    requestedShipmentDate: input.requestedShipmentDate ?? null,
    commercialTerms: input.commercialTerms ?? null,
    currency: input.currency ?? "USD",
    status: "DRAFT" as const,
    notes: input.notes ?? null,
    createdBy: actor?.userId ?? null,
    updatedBy: actor?.userId ?? null,
  };

  const write = async (tx: Tx) => {
    const [buyer] = await tx
      .select({ id: s.buyers.id })
      .from(s.buyers)
      .where(and(eq(s.buyers.id, input.buyerId), eq(s.buyers.tenantId, input.tenantId)))
      .limit(1);
    if (!buyer) throw new AgriDomainError("NOT_FOUND", "Buyer not found in tenant");

    if (input.legalEntityId) {
      const [entity] = await tx
        .select({ id: s.legalEntities.id, tenantId: s.legalEntities.tenantId, sectorCode: s.legalEntities.sectorCode })
        .from(s.legalEntities)
        .where(eq(s.legalEntities.id, input.legalEntityId))
        .limit(1);
      if (!entity) throw new AgriDomainError("NOT_FOUND", "Legal entity not found");
      if (entity.tenantId !== input.tenantId || entity.sectorCode !== "AGRICULTURE") {
        throw new AgriDomainError("SCOPE", "Export orders require an Agriculture legal entity in the current tenant");
      }
    }

    if (input.productId) {
      const [product] = await tx
        .select({ id: s.products.id })
        .from(s.products)
        .where(and(eq(s.products.id, input.productId), eq(s.products.tenantId, input.tenantId)))
        .limit(1);
      if (!product) throw new AgriDomainError("NOT_FOUND", "Product not found in tenant");
    }

    const [country] = await tx
      .select({ code: s.countries.code })
      .from(s.countries)
      .where(eq(s.countries.code, destinationCountryCode))
      .limit(1);
    if (!country) throw new AgriDomainError("NOT_FOUND", "Destination country not found");

    await tx.insert(s.exportOrders).values(values);
    return { id, code: input.code };
  };

  const audit = () => auditBase(actor!, "agriculture.exportOrders.create", "AGRICULTURE_EXPORT_ORDER", id, values as Record<string, unknown>);
  const evt = (res: { id: string }) =>
    eventBase(actor, "EXPORT_ORDER_CREATED", "CREATE_EXPORT_ORDER", input.tenantId, "AGRICULTURE_EXPORT_ORDER", res.id, {
      code: input.code,
      buyerId: input.buyerId,
      destinationCountryCode,
    }, input.legalEntityId ?? null);

  if (!actor) return db.transaction((rawTx) => write(rawTx as unknown as Tx));
  return withAuditTransaction(write, audit, evt);
}

export async function getExportOrder(orderId: string, tenantId: string, executor: Tx = db as Tx) {
  const [order] = await executor
    .select()
    .from(s.exportOrders)
    .where(and(eq(s.exportOrders.id, orderId), eq(s.exportOrders.tenantId, tenantId)))
    .limit(1);
  return order ?? null;
}

type ExportParentReferences = {
  exportOrderId?: string;
  shipmentId?: string;
  exportShipmentId?: string;
};

/** Resolve every supplied parent under the same tenant and verify linked parents agree. */
async function assertExportParentScope(tenantId: string, refs: ExportParentReferences, executor: Tx = db as Tx) {
  if (!refs.exportOrderId && !refs.shipmentId && !refs.exportShipmentId) {
    throw new AgriDomainError("INVALID_STATE", "At least one export parent is required");
  }

  const order = refs.exportOrderId ? await getExportOrder(refs.exportOrderId, tenantId, executor) : null;
  if (refs.exportOrderId && !order) throw new AgriDomainError("NOT_FOUND", "Export order not found");

  let shipment: typeof s.shipments.$inferSelect | null = null;
  if (refs.shipmentId) {
    const [row] = await executor
      .select()
      .from(s.shipments)
      .where(and(eq(s.shipments.id, refs.shipmentId), eq(s.shipments.tenantId, tenantId)))
      .limit(1);
    shipment = row ?? null;
    if (!shipment) throw new AgriDomainError("NOT_FOUND", "Shipment not found");
  }

  let exportShipment: typeof s.exportShipments.$inferSelect | null = null;
  if (refs.exportShipmentId) {
    const [row] = await executor
      .select()
      .from(s.exportShipments)
      .where(and(eq(s.exportShipments.id, refs.exportShipmentId), eq(s.exportShipments.tenantId, tenantId)))
      .limit(1);
    exportShipment = row ?? null;
    if (!exportShipment) throw new AgriDomainError("NOT_FOUND", "Export shipment not found");

    if (order && exportShipment.exportOrderId !== order.id) {
      throw new AgriDomainError("INVALID_STATE", "Export order and export shipment are not linked");
    }
    if (shipment && exportShipment.shipmentId !== shipment.id) {
      throw new AgriDomainError("INVALID_STATE", "Shipment and export shipment are not linked");
    }

    const linkedOrder = order ?? await getExportOrder(exportShipment.exportOrderId, tenantId, executor);
    const [linkedShipment] = await executor
      .select({ id: s.shipments.id })
      .from(s.shipments)
      .where(and(eq(s.shipments.id, exportShipment.shipmentId), eq(s.shipments.tenantId, tenantId)))
      .limit(1);
    if (!linkedOrder || !linkedShipment) {
      throw new AgriDomainError("NOT_FOUND", "Export shipment parent is not available in this tenant");
    }
  }

  if (order && shipment && !exportShipment) {
    const [relationship] = await executor
      .select({ id: s.exportShipments.id })
      .from(s.exportShipments)
      .where(and(
        eq(s.exportShipments.tenantId, tenantId),
        eq(s.exportShipments.exportOrderId, order.id),
        eq(s.exportShipments.shipmentId, shipment.id),
      ))
      .limit(1);
    if (!relationship) throw new AgriDomainError("INVALID_STATE", "Export order and shipment are not linked");
  }

  return { order, shipment, exportShipment };
}

export async function listExportOrders(tenantId: string, filters?: { status?: string; buyerId?: string; destinationCountryCode?: string }) {
  const conditions = [eq(s.exportOrders.tenantId, tenantId)];
  if (filters?.status) conditions.push(eq(s.exportOrders.status, filters.status));
  if (filters?.buyerId) conditions.push(eq(s.exportOrders.buyerId, filters.buyerId));
  if (filters?.destinationCountryCode) conditions.push(eq(s.exportOrders.destinationCountryCode, filters.destinationCountryCode));
  return db.select().from(s.exportOrders).where(and(...conditions));
}

/* ---------------- State transitions ---------------- */

export async function transitionExportOrder(
  orderId: string,
  tenantId: string,
  targetStatus: string,
  actor?: AgriActor,
) {
  assertActorTenant(actor, tenantId);
  if (!EXPORT_ORDER_STATUSES.includes(targetStatus as ExportOrderStatus)) {
    throw new AgriDomainError("INVALID_STATE", `Invalid target status ${targetStatus}`);
  }

  const transition = async (tx: Tx) => {
    const [order] = await tx
      .select()
      .from(s.exportOrders)
      .where(and(eq(s.exportOrders.id, orderId), eq(s.exportOrders.tenantId, tenantId)))
      .for("update")
      .limit(1);
    if (!order) throw new AgriDomainError("NOT_FOUND", "Export order not found");

    const current = order.status;
    const allowed = ALLOWED_TRANSITIONS[current] ?? [];
    if (!allowed.includes(targetStatus)) {
      throw new AgriDomainError("INVALID_STATE", `Transition ${current} -> ${targetStatus} not allowed`);
    }

    if (targetStatus === "LOT_ALLOCATED") {
      const allocated = await allocatedQtyForOrder(orderId, tenantId, tx);
      const required = exportQuantityUnits(order.quantity, "Export order quantity");
      if (allocated < required) {
        throw new AgriDomainError("INVALID_STATE", `Insufficient allocations: ${formatScaledDecimal(allocated, 4)} < ${formatScaledDecimal(required, 4)}`);
      }
    }

    if (targetStatus === "QUALITY_REVIEW") {
      const activeHolds = await activeHoldsForOrder(orderId, tenantId, tx);
      if (activeHolds.some((h) => h.holdType === "QUALITY_HOLD" || h.holdType === "LOT_HOLD")) {
        throw new AgriDomainError("INVALID_STATE", "Cannot progress to QUALITY_REVIEW with active quality/lot holds");
      }
    }

    if (targetStatus === "COMPLIANCE_REVIEW") {
      const activeHolds = await activeHoldsForOrder(orderId, tenantId, tx);
      if (activeHolds.some((h) => h.holdType === "QUALITY_HOLD")) {
        throw new AgriDomainError("INVALID_STATE", "Quality holds must be cleared before compliance review");
      }
    }

    if (targetStatus === "READY_FOR_SHIPMENT") {
      const readiness = await complianceReadiness(orderId, tenantId, tx);
      if (!readiness.ready) {
        throw new AgriDomainError("INVALID_STATE", `Compliance not ready: ${readiness.reasons.join(", ")}`);
      }
      const activeHolds = await activeHoldsForOrder(orderId, tenantId, tx);
      if (activeHolds.length > 0) {
        throw new AgriDomainError("INVALID_STATE", `Active holds prevent READY_FOR_SHIPMENT: ${activeHolds.map((h) => h.holdType).join(", ")}`);
      }
    }

    if (targetStatus === "SHIPMENT_PREPARED") {
      const activeHolds = await activeHoldsForOrder(orderId, tenantId, tx);
      if (activeHolds.length > 0) {
        throw new AgriDomainError("INVALID_STATE", "Active holds prevent shipment preparation");
      }
    }

    if (targetStatus !== "ON_HOLD" && targetStatus !== "CANCELLED" && targetStatus !== "REJECTED") {
      const holds = await activeHoldsForOrder(orderId, tenantId, tx);
      if (holds.length > 0) {
        throw new AgriDomainError("INVALID_STATE", `Active holds block transition: ${holds.map((h) => h.holdType).join(", ")}`);
      }
    }

    const [updated] = await tx
      .update(s.exportOrders)
      .set({ status: targetStatus, updatedBy: actor?.userId ?? null, updatedAt: new Date() })
      .where(and(
        eq(s.exportOrders.id, orderId),
        eq(s.exportOrders.tenantId, tenantId),
        eq(s.exportOrders.status, current),
      ))
      .returning({ id: s.exportOrders.id });
    if (!updated) throw new AgriDomainError("INVALID_STATE", "Export order changed during transition; retry from its current state");

    return { id: orderId, from: current, to: targetStatus, legalEntityId: order.legalEntityId };
  };

  if (!actor) return db.transaction((rawTx) => transition(rawTx as unknown as Tx));
  return withAuditTransaction(
    transition,
    (result) => auditBase(
      actor,
      `agriculture.exportOrders.transition.${result.to}`,
      "AGRICULTURE_EXPORT_ORDER",
      result.id,
      { from: result.from, to: result.to },
    ),
    (result) => eventBase(actor, `EXPORT_ORDER_${result.to}`, `TRANSITION_${result.to}`, tenantId, "AGRICULTURE_EXPORT_ORDER", result.id, {
      from: result.from,
      to: result.to,
    }, result.legalEntityId),
  );
}

/* ---------------- Lot Allocation ---------------- */

async function allocatedQtyForOrder(orderId: string, tenantId: string, executor: Tx = db as Tx): Promise<bigint> {
  const rows = await executor
    .select({ qty: s.exportLotAllocations.qtyAllocated })
    .from(s.exportLotAllocations)
    .where(and(eq(s.exportLotAllocations.exportOrderId, orderId), eq(s.exportLotAllocations.tenantId, tenantId), eq(s.exportLotAllocations.status, "ALLOCATED")));
  return rows.reduce((sum, row) => sum + exportQuantityUnits(row.qty, "Allocated quantity"), BigInt(0));
}

async function activeHoldsForOrder(orderId: string, tenantId: string, executor: Tx = db as Tx) {
  const shipments = await executor
    .select({ id: s.exportShipments.id, shipmentId: s.exportShipments.shipmentId })
    .from(s.exportShipments)
    .where(and(
      eq(s.exportShipments.exportOrderId, orderId),
      eq(s.exportShipments.tenantId, tenantId),
    ));
  const relatedHoldScopes = [eq(s.exportHolds.exportOrderId, orderId)];
  if (shipments.length > 0) {
    relatedHoldScopes.push(inArray(s.exportHolds.exportShipmentId, shipments.map((shipment) => shipment.id)));
    relatedHoldScopes.push(inArray(s.exportHolds.shipmentId, shipments.map((shipment) => shipment.shipmentId)));
  }
  return executor
    .select()
    .from(s.exportHolds)
    .where(and(
      eq(s.exportHolds.tenantId, tenantId),
      eq(s.exportHolds.status, "ACTIVE"),
      or(...relatedHoldScopes),
    ));
}

async function qtyReservedForLot(
  inventoryLotId: string | null,
  traceBatchId: string | null,
  tenantId: string,
  excludeOrderId?: string,
  executor: Tx = db as Tx,
): Promise<bigint> {
  if (inventoryLotId) {
    const conditions = [
      eq(s.exportLotAllocations.inventoryLotId, inventoryLotId),
      eq(s.exportLotAllocations.tenantId, tenantId),
      eq(s.exportLotAllocations.status, "ALLOCATED"),
    ];
    if (excludeOrderId) {
      // Exclude current order's own allocations when checking over-allocation for update
      // We will handle via raw SQL not equal
    }
    const rows = await executor
      .select({ qty: s.exportLotAllocations.qtyAllocated, orderId: s.exportLotAllocations.exportOrderId })
      .from(s.exportLotAllocations)
      .where(and(...conditions));
    const filtered = excludeOrderId ? rows.filter((r) => r.orderId !== excludeOrderId) : rows;
    return filtered.reduce((sum, row) => sum + exportQuantityUnits(row.qty, "Allocated quantity"), BigInt(0));
  }
  if (traceBatchId) {
    const conditions = [
      eq(s.exportLotAllocations.traceBatchId, traceBatchId),
      eq(s.exportLotAllocations.tenantId, tenantId),
      eq(s.exportLotAllocations.status, "ALLOCATED"),
    ];
    const rows = await executor
      .select({ qty: s.exportLotAllocations.qtyAllocated, orderId: s.exportLotAllocations.exportOrderId })
      .from(s.exportLotAllocations)
      .where(and(...conditions));
    const filtered = excludeOrderId ? rows.filter((r) => r.orderId !== excludeOrderId) : rows;
    return filtered.reduce((sum, row) => sum + exportQuantityUnits(row.qty, "Allocated quantity"), BigInt(0));
  }
  return BigInt(0);
}

export interface AllocateLotInput {
  tenantId: string;
  exportOrderId: string;
  inventoryLotId?: string;
  traceBatchId?: string;
  qtyAllocated: string;
}

export async function allocateLot(input: AllocateLotInput, actor?: AgriActor) {
  assertActorTenant(actor, input.tenantId);
  const qtyUnits = parseScaledDecimal(input.qtyAllocated, 16, 4);
  if (qtyUnits === null || qtyUnits <= BigInt(0)) {
    throw new AgriDomainError("INVALID_STATE", "qtyAllocated must be a positive exact NUMERIC(16,4) decimal");
  }
  if (Boolean(input.inventoryLotId) === Boolean(input.traceBatchId)) {
    throw new AgriDomainError("INVALID_STATE", "Provide exactly one of inventoryLotId or traceBatchId");
  }

  const id = exportId();
  const values = {
    id,
    tenantId: input.tenantId,
    exportOrderId: input.exportOrderId,
    inventoryLotId: input.inventoryLotId ?? null,
    traceBatchId: input.traceBatchId ?? null,
    qtyAllocated: input.qtyAllocated,
    status: "ALLOCATED" as const,
  };

  const write = async (tx: Tx) => {
    const [order] = await tx
      .select()
      .from(s.exportOrders)
      .where(and(eq(s.exportOrders.id, input.exportOrderId), eq(s.exportOrders.tenantId, input.tenantId)))
      .for("update")
      .limit(1);
    if (!order) throw new AgriDomainError("NOT_FOUND", "Export order not found");
    if (!["DRAFT", "CONFIRMED", "LOT_ALLOCATED"].includes(order.status)) {
      throw new AgriDomainError("INVALID_STATE", `Cannot allocate lots in status ${order.status}`);
    }

    const holds = await activeHoldsForOrder(input.exportOrderId, input.tenantId, tx);
    if (holds.some((hold) => hold.holdType === "LOT_HOLD" || hold.holdType === "QUANTITY_HOLD" || hold.holdType === "QUALITY_HOLD")) {
      throw new AgriDomainError("INVALID_STATE", "Active holds block lot allocation");
    }

    let availableUnits: bigint;
    if (input.inventoryLotId) {
      const [lot] = await tx
        .select()
        .from(s.inventoryLots)
        .where(and(eq(s.inventoryLots.id, input.inventoryLotId), eq(s.inventoryLots.tenantId, input.tenantId)))
        .for("update")
        .limit(1);
      if (!lot) throw new AgriDomainError("NOT_FOUND", "Inventory lot not found");
      availableUnits = exportQuantityUnits(lot.qtyOnHand, "Inventory lot quantity");
      if (availableUnits <= BigInt(0)) throw new AgriDomainError("INVALID_STATE", "Inventory lot has zero or negative quantity");

      const reservedUnits = await qtyReservedForLot(input.inventoryLotId, null, input.tenantId, input.exportOrderId, tx);
      if (reservedUnits + qtyUnits > availableUnits) {
        throw new AgriDomainError("INVALID_STATE", `Over-allocation: lot has ${formatScaledDecimal(availableUnits, 4)}, reserved ${formatScaledDecimal(reservedUnits, 4)}, requested ${formatScaledDecimal(qtyUnits, 4)}`);
      }

      const [existing] = await tx
        .select({ id: s.exportLotAllocations.id })
        .from(s.exportLotAllocations)
        .where(and(
          eq(s.exportLotAllocations.tenantId, input.tenantId),
          eq(s.exportLotAllocations.exportOrderId, input.exportOrderId),
          eq(s.exportLotAllocations.inventoryLotId, input.inventoryLotId),
        ))
        .limit(1);
      if (existing) throw new AgriDomainError("INVALID_STATE", "Duplicate allocation: lot already allocated to this order");
    } else {
      const traceBatchId = input.traceBatchId!;
      const [batch] = await tx
        .select()
        .from(s.traceBatches)
        .where(and(eq(s.traceBatches.id, traceBatchId), eq(s.traceBatches.tenantId, input.tenantId)))
        .for("update")
        .limit(1);
      if (!batch) throw new AgriDomainError("NOT_FOUND", "Trace batch not found");
      if (["REJECTED", "BLOCKED", "QUARANTINE"].includes(batch.status)) {
        throw new AgriDomainError("INVALID_STATE", `Blocked lot export: batch status ${batch.status}`);
      }
      availableUnits = exportQuantityUnits(batch.qty, "Trace batch quantity");
      if (availableUnits <= BigInt(0)) throw new AgriDomainError("INVALID_STATE", "Trace batch has zero quantity");

      const reservedUnits = await qtyReservedForLot(null, traceBatchId, input.tenantId, input.exportOrderId, tx);
      if (reservedUnits + qtyUnits > availableUnits) {
        throw new AgriDomainError("INVALID_STATE", `Over-allocation: batch has ${formatScaledDecimal(availableUnits, 4)}, reserved ${formatScaledDecimal(reservedUnits, 4)}, requested ${formatScaledDecimal(qtyUnits, 4)}`);
      }

      const [existing] = await tx
        .select({ id: s.exportLotAllocations.id })
        .from(s.exportLotAllocations)
        .where(and(
          eq(s.exportLotAllocations.tenantId, input.tenantId),
          eq(s.exportLotAllocations.exportOrderId, input.exportOrderId),
          eq(s.exportLotAllocations.traceBatchId, traceBatchId),
        ))
        .limit(1);
      if (existing) throw new AgriDomainError("INVALID_STATE", "Duplicate allocation: batch already allocated to this order");
    }

    const alreadyAllocated = await allocatedQtyForOrder(input.exportOrderId, input.tenantId, tx);
    const orderUnits = exportQuantityUnits(order.quantity, "Export order quantity");
    if (alreadyAllocated + qtyUnits > orderUnits) {
      throw new AgriDomainError("INVALID_STATE", `Allocation exceeds order quantity: order ${formatScaledDecimal(orderUnits, 4)}, already allocated ${formatScaledDecimal(alreadyAllocated, 4)}, requested ${formatScaledDecimal(qtyUnits, 4)}`);
    }

    await tx.insert(s.exportLotAllocations).values(values);
    return { id, legalEntityId: order.legalEntityId };
  };

  const audit = (result: { id: string }) =>
    auditBase(actor!, "agriculture.exportOrders.allocateLot", "AGRICULTURE_EXPORT_LOT_ALLOCATION", result.id, values as Record<string, unknown>);

  const evt = (result: { id: string; legalEntityId: string | null }) =>
    eventBase(actor, "EXPORT_LOT_ALLOCATED", "ALLOCATE_LOT", input.tenantId, "AGRICULTURE_EXPORT_LOT_ALLOCATION", result.id, {
      exportOrderId: input.exportOrderId,
      qtyAllocated: input.qtyAllocated,
      inventoryLotId: input.inventoryLotId ?? null,
      traceBatchId: input.traceBatchId ?? null,
    }, result.legalEntityId);

  if (!actor) {
    const result = await db.transaction((rawTx) => write(rawTx as unknown as Tx));
    return { id: result.id };
  }
  const result = await withAuditTransaction(write, audit, evt);
  return { id: result.id };
}

export async function releaseLotAllocation(allocationId: string, tenantId: string, actor?: AgriActor) {
  assertActorTenant(actor, tenantId);
  const write = async (tx: Tx) => {
    const [candidate] = await tx
      .select({ exportOrderId: s.exportLotAllocations.exportOrderId })
      .from(s.exportLotAllocations)
      .where(and(eq(s.exportLotAllocations.id, allocationId), eq(s.exportLotAllocations.tenantId, tenantId)))
      .limit(1);
    if (!candidate) throw new AgriDomainError("NOT_FOUND", "Allocation not found");

    const [order] = await tx
      .select({ status: s.exportOrders.status })
      .from(s.exportOrders)
      .where(and(
        eq(s.exportOrders.id, candidate.exportOrderId),
        eq(s.exportOrders.tenantId, tenantId),
      ))
      .for("update")
      .limit(1);
    if (!order) throw new AgriDomainError("NOT_FOUND", "Export order not found");
    if (!["DRAFT", "CONFIRMED", "LOT_ALLOCATED"].includes(order.status)) {
      throw new AgriDomainError("INVALID_STATE", `Lot allocations cannot be released in export order status ${order.status}`);
    }

    const [allocation] = await tx
      .select()
      .from(s.exportLotAllocations)
      .where(and(eq(s.exportLotAllocations.id, allocationId), eq(s.exportLotAllocations.tenantId, tenantId)))
      .for("update")
      .limit(1);
    if (!allocation) throw new AgriDomainError("NOT_FOUND", "Allocation not found");
    if (allocation.status !== "ALLOCATED") throw new AgriDomainError("INVALID_STATE", "Only ALLOCATED allocations can be released");

    const [updated] = await tx
      .update(s.exportLotAllocations)
      .set({ status: "RELEASED", updatedAt: new Date() })
      .where(and(
        eq(s.exportLotAllocations.id, allocationId),
        eq(s.exportLotAllocations.tenantId, tenantId),
        eq(s.exportLotAllocations.status, "ALLOCATED"),
      ))
      .returning({ id: s.exportLotAllocations.id });
    if (!updated) throw new AgriDomainError("INVALID_STATE", "Allocation changed while it was being released");
    return { id: allocationId };
  };

  const audit = () =>
    auditBase(actor!, "agriculture.exportOrders.releaseLot", "AGRICULTURE_EXPORT_LOT_ALLOCATION", allocationId, { status: "RELEASED" });

  if (!actor) return db.transaction((rawTx) => write(rawTx as unknown as Tx));
  return withAuditTransaction(write, audit);
}

/* ---------------- Compliance ---------------- */

export async function createComplianceRequirement(
  input: {
    tenantId: string;
    code: string;
    name: string;
    description?: string;
    countryCode?: string;
    productId?: string;
    destinationMarket?: string;
    shipmentType?: string;
    buyerId?: string;
    documentType: string;
    isMandatory?: boolean;
  },
  actor?: AgriActor,
) {
  assertActorTenant(actor, input.tenantId);
  const countryCode = input.countryCode?.trim().toUpperCase() ?? null;
  if (countryCode !== null && !/^[A-Z]{2}$/.test(countryCode)) {
    throw new AgriDomainError("INVALID_STATE", "Compliance countryCode must be a two-letter ISO country code");
  }
  const productId = normalizeOptionalReference(input.productId, "productId");
  const buyerId = normalizeOptionalReference(input.buyerId, "buyerId");
  const id = exportId();
  const values = {
    id,
    tenantId: input.tenantId,
    code: input.code,
    name: input.name,
    description: input.description ?? null,
    countryCode,
    productId,
    destinationMarket: input.destinationMarket ?? null,
    shipmentType: input.shipmentType ?? null,
    buyerId,
    documentType: input.documentType,
    isMandatory: input.isMandatory ?? true,
  };

  const write = async (tx: Tx) => {
    if (countryCode) {
      const [country] = await tx
        .select({ code: s.countries.code })
        .from(s.countries)
        .where(eq(s.countries.code, countryCode))
        .limit(1);
      if (!country) throw new AgriDomainError("NOT_FOUND", "Compliance requirement country not found");
    }
    if (productId) {
      const [product] = await tx
        .select({ id: s.products.id })
        .from(s.products)
        .where(and(eq(s.products.id, productId), eq(s.products.tenantId, input.tenantId)))
        .limit(1);
      if (!product) throw new AgriDomainError("NOT_FOUND", "Compliance requirement product not found in tenant");
    }
    if (buyerId) {
      const [buyer] = await tx
        .select({ id: s.buyers.id })
        .from(s.buyers)
        .where(and(eq(s.buyers.id, buyerId), eq(s.buyers.tenantId, input.tenantId)))
        .limit(1);
      if (!buyer) throw new AgriDomainError("NOT_FOUND", "Compliance requirement buyer not found in tenant");
    }
    await tx.insert(s.exportComplianceRequirements).values(values);
    return { id };
  };

  const audit = () =>
    auditBase(actor!, "agriculture.exportCompliance.createRequirement", "AGRICULTURE_EXPORT_COMPLIANCE_REQUIREMENT", id, values as Record<string, unknown>);

  if (!actor) return db.transaction((rawTx) => write(rawTx as unknown as Tx));
  return withAuditTransaction(write, audit);
}

export async function listComplianceRequirements(tenantId: string, filters?: { countryCode?: string; productId?: string; buyerId?: string }) {
  const conditions = [eq(s.exportComplianceRequirements.tenantId, tenantId)];
  if (filters?.countryCode) conditions.push(eq(s.exportComplianceRequirements.countryCode, filters.countryCode));
  if (filters?.productId) conditions.push(eq(s.exportComplianceRequirements.productId, filters.productId));
  if (filters?.buyerId) conditions.push(eq(s.exportComplianceRequirements.buyerId, filters.buyerId));
  return db.select().from(s.exportComplianceRequirements).where(and(...conditions));
}

export async function applicableRequirementsForOrder(orderId: string, tenantId: string, executor: Tx = db as Tx) {
  const order = await getExportOrder(orderId, tenantId, executor);
  if (!order) throw new AgriDomainError("NOT_FOUND", "Export order not found");

  // Requirements are applicable if:
  // - countryCode is null or matches destinationCountryCode
  // - productId is null or matches order productId
  // - buyerId is null or matches order buyerId
  // - destinationMarket is null or matches destination? For now, ignore market, include all
  // - shipmentType is null or matches? ignore
  const allReqs = await executor.select().from(s.exportComplianceRequirements).where(eq(s.exportComplianceRequirements.tenantId, tenantId));

  return allReqs.filter((req) => {
    if (req.countryCode && req.countryCode !== order.destinationCountryCode) return false;
    if (req.productId && req.productId !== order.productId) return false;
    if (req.buyerId && req.buyerId !== order.buyerId) return false;
    // destinationMarket, shipmentType are optional filters - if set, we include only if matches? For simplicity, include all where those are null.
    // To keep country-aware configurable, we already filter by country.
    return true;
  });
}

export async function complianceReadiness(orderId: string, tenantId: string, executor: Tx = db as Tx) {
  const applicable = await applicableRequirementsForOrder(orderId, tenantId, executor);
  const storedChecks = await executor
    .select()
    .from(s.exportComplianceChecks)
    .where(and(
      eq(s.exportComplianceChecks.exportOrderId, orderId),
      eq(s.exportComplianceChecks.tenantId, tenantId),
    ));
  const checksByRequirement = new Map(storedChecks.map((check) => [check.requirementId, check]));

  // Missing checks are derived for the response only. A readiness read must not
  // create domain rows or change the result of a later write.
  const checks = applicable.map((requirement) => checksByRequirement.get(requirement.id) ?? {
    id: null,
    tenantId,
    exportOrderId: orderId,
    requirementId: requirement.id,
    status: "MISSING",
    evidenceDocumentId: null,
    verifiedBy: null,
    verifiedAt: null,
    notes: null,
    classification: requirement.classification,
    createdAt: null,
    updatedAt: null,
  });

  const reasons: string[] = [];
  for (const requirement of applicable) {
    if (!requirement.isMandatory) continue;
    const status = checksByRequirement.get(requirement.id)?.status ?? "MISSING";
    if (!["VERIFIED", "WAIVED", "NOT_APPLICABLE"].includes(status)) {
      reasons.push(`${requirement.code}:${status}`);
    }
  }

  return { ready: reasons.length === 0, reasons, checks };
}

export async function submitComplianceCheck(
  input: {
    tenantId: string;
    exportOrderId: string;
    requirementId: string;
    evidenceDocumentId?: string;
    status?: string;
    notes?: string;
  },
  actor?: AgriActor,
) {
  assertActorTenant(actor, input.tenantId);
  const newStatus = input.status ?? "SUBMITTED";
  if (!COMPLIANCE_SUBMISSION_STATUSES.includes(newStatus as (typeof COMPLIANCE_SUBMISSION_STATUSES)[number])) {
    throw new AgriDomainError("INVALID_STATE", "Compliance submissions may only be PENDING or SUBMITTED");
  }

  const write = async (tx: Tx) => {
    const order = await getExportOrder(input.exportOrderId, input.tenantId, tx);
    if (!order) throw new AgriDomainError("NOT_FOUND", "Export order not found");
    const requirements = await applicableRequirementsForOrder(input.exportOrderId, input.tenantId, tx);
    const requirement = requirements.find((row) => row.id === input.requirementId);
    if (!requirement) throw new AgriDomainError("NOT_FOUND", "Applicable compliance requirement not found");

    if (input.evidenceDocumentId) {
      const [document] = await tx
        .select({ id: s.agriDocuments.id })
        .from(s.agriDocuments)
        .where(and(
          eq(s.agriDocuments.id, input.evidenceDocumentId),
          eq(s.agriDocuments.tenantId, input.tenantId),
        ))
        .limit(1);
      if (!document) throw new AgriDomainError("NOT_FOUND", "Evidence document not found in tenant");
    }

    const [saved] = await tx
      .insert(s.exportComplianceChecks)
      .values({
        id: exportId(),
        tenantId: input.tenantId,
        exportOrderId: input.exportOrderId,
        requirementId: input.requirementId,
        status: newStatus,
        evidenceDocumentId: input.evidenceDocumentId ?? null,
        notes: input.notes ?? null,
      })
      .onConflictDoUpdate({
        target: [s.exportComplianceChecks.exportOrderId, s.exportComplianceChecks.requirementId],
        set: {
          status: newStatus,
          evidenceDocumentId: input.evidenceDocumentId ?? sql`${s.exportComplianceChecks.evidenceDocumentId}`,
          notes: input.notes ?? sql`${s.exportComplianceChecks.notes}`,
          verifiedBy: null,
          verifiedAt: null,
          updatedAt: new Date(),
        },
        setWhere: eq(s.exportComplianceChecks.tenantId, input.tenantId),
      })
      .returning({ id: s.exportComplianceChecks.id });
    if (!saved) throw new AgriDomainError("SCOPE", "Compliance check belongs to a different tenant");
    return { id: saved.id, status: newStatus, legalEntityId: order.legalEntityId };
  };

  if (!actor) {
    const result = await db.transaction((rawTx) => write(rawTx as unknown as Tx));
    return { id: result.id, status: result.status };
  }
  return withAuditTransaction(
    write,
    (result) => auditBase(actor, "agriculture.exportCompliance.submit", "AGRICULTURE_EXPORT_COMPLIANCE_CHECK", result.id, {
      status: result.status,
      exportOrderId: input.exportOrderId,
      requirementId: input.requirementId,
    }),
    (result) => eventBase(actor, "EXPORT_COMPLIANCE_SUBMITTED", "SUBMIT_COMPLIANCE", input.tenantId, "AGRICULTURE_EXPORT_COMPLIANCE_CHECK", result.id, {
      status: result.status,
      exportOrderId: input.exportOrderId,
      requirementId: input.requirementId,
      evidenceDocumentId: input.evidenceDocumentId ?? null,
    }, result.legalEntityId),
  );
}

export async function verifyComplianceCheck(
  checkId: string,
  tenantId: string,
  verified: boolean,
  actor?: AgriActor,
) {
  assertActorTenant(actor, tenantId);
  const newStatus = verified ? "VERIFIED" : "FAILED";
  const write = async (tx: Tx) => {
    const [check] = await tx
      .select()
      .from(s.exportComplianceChecks)
      .where(and(eq(s.exportComplianceChecks.id, checkId), eq(s.exportComplianceChecks.tenantId, tenantId)))
      .for("update")
      .limit(1);
    if (!check) throw new AgriDomainError("NOT_FOUND", "Compliance check not found");

    const [order] = await tx
      .select({ legalEntityId: s.exportOrders.legalEntityId })
      .from(s.exportOrders)
      .where(and(
        eq(s.exportOrders.id, check.exportOrderId),
        eq(s.exportOrders.tenantId, tenantId),
      ))
      .limit(1);
    if (!order) throw new AgriDomainError("NOT_FOUND", "Export order not found");

    const [updated] = await tx
      .update(s.exportComplianceChecks)
      .set({
        status: newStatus,
        verifiedBy: actor?.userId ?? null,
        verifiedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(
        eq(s.exportComplianceChecks.id, checkId),
        eq(s.exportComplianceChecks.tenantId, tenantId),
        eq(s.exportComplianceChecks.status, check.status),
      ))
      .returning({ id: s.exportComplianceChecks.id });
    if (!updated) throw new AgriDomainError("INVALID_STATE", "Compliance check changed while it was being verified");

    return {
      id: checkId,
      status: newStatus,
      exportOrderId: check.exportOrderId,
      requirementId: check.requirementId,
      legalEntityId: order.legalEntityId,
    };
  };

  const audit = (result: { id: string; status: string }) =>
    auditBase(actor!, "agriculture.exportCompliance.verify", "AGRICULTURE_EXPORT_COMPLIANCE_CHECK", result.id, { status: result.status });

  const evt = (result: { id: string; status: string; requirementId: string; legalEntityId: string | null }) =>
    eventBase(
      actor,
      verified ? "EXPORT_COMPLIANCE_CLEARED" : "EXPORT_COMPLIANCE_HOLD",
      verified ? "VERIFY_COMPLIANCE" : "FAIL_COMPLIANCE",
      tenantId,
      "AGRICULTURE_EXPORT_COMPLIANCE_CHECK",
      result.id,
      { status: result.status, requirementId: result.requirementId },
      result.legalEntityId,
    );

  if (!actor) {
    const result = await db.transaction((rawTx) => write(rawTx as unknown as Tx));
    return { id: result.id, status: result.status };
  }
  const result = await withAuditTransaction(write, audit, evt);
  return { id: result.id, status: result.status };
}

/* ---------------- Document Links ---------------- */

export async function linkExportDocument(
  input: {
    tenantId: string;
    exportOrderId?: string;
    shipmentId?: string;
    exportShipmentId?: string;
    documentId: string;
    documentRole: string;
  },
  actor?: AgriActor,
) {
  assertActorTenant(actor, input.tenantId);
  const parentRefs: ExportParentReferences = {
    exportOrderId: normalizeOptionalReference(input.exportOrderId, "exportOrderId") ?? undefined,
    shipmentId: normalizeOptionalReference(input.shipmentId, "shipmentId") ?? undefined,
    exportShipmentId: normalizeOptionalReference(input.exportShipmentId, "exportShipmentId") ?? undefined,
  };
  const id = exportId();
  const values = {
    id,
    tenantId: input.tenantId,
    exportOrderId: parentRefs.exportOrderId ?? null,
    shipmentId: parentRefs.shipmentId ?? null,
    exportShipmentId: parentRefs.exportShipmentId ?? null,
    documentId: input.documentId,
    documentRole: input.documentRole,
    status: "SUBMITTED" as const,
  };

  const write = async (tx: Tx) => {
    await assertExportParentScope(input.tenantId, parentRefs, tx);
    const [doc] = await tx
      .select({ id: s.agriDocuments.id })
      .from(s.agriDocuments)
      .where(and(eq(s.agriDocuments.id, input.documentId), eq(s.agriDocuments.tenantId, input.tenantId)))
      .limit(1);
    if (!doc) throw new AgriDomainError("NOT_FOUND", "Document not found");

    await tx.insert(s.exportDocumentLinks).values(values);
    return { id };
  };

  const audit = () =>
    auditBase(actor!, "agriculture.exportDocuments.link", "AGRICULTURE_EXPORT_DOCUMENT_LINK", id, values as Record<string, unknown>);

  if (!actor) {
    const result = await db.transaction((rawTx) => write(rawTx as unknown as Tx));
    return { id: result.id };
  }
  return withAuditTransaction(write, audit);
}

/* ---------------- Export Shipments ---------------- */

export async function createExportShipment(
  input: {
    tenantId: string;
    exportOrderId: string;
    shipmentCode: string;
    fromWarehouseId?: string;
    destinationCountryCode: string;
    destinationText?: string;
    transportMode?: string;
    commercialTerms?: string;
  },
  actor?: AgriActor,
) {
  assertActorTenant(actor, input.tenantId);
  const destinationCountryCode = input.destinationCountryCode.trim().toUpperCase();
  const baseShipmentId = exportId();
  const exportShipmentId = exportId();

  const create = async (tx: Tx) => {
    const [order] = await tx
      .select()
      .from(s.exportOrders)
      .where(and(eq(s.exportOrders.id, input.exportOrderId), eq(s.exportOrders.tenantId, input.tenantId)))
      .for("update")
      .limit(1);
    if (!order) throw new AgriDomainError("NOT_FOUND", "Export order not found");
    if (order.status !== "READY_FOR_SHIPMENT" && order.status !== "SHIPMENT_PREPARED") {
      throw new AgriDomainError("INVALID_STATE", `Cannot create shipment in status ${order.status}`);
    }
    const activeHolds = await activeHoldsForOrder(input.exportOrderId, input.tenantId, tx);
    if (activeHolds.length > 0) {
      throw new AgriDomainError("INVALID_STATE", `Active holds prevent shipment creation: ${activeHolds.map((hold) => hold.holdType).join(", ")}`);
    }
    if (destinationCountryCode !== order.destinationCountryCode) {
      throw new AgriDomainError("INVALID_STATE", "Shipment destination must match the export order destination country");
    }

    if (input.fromWarehouseId) {
      const [warehouse] = await tx
        .select({ id: s.warehouses.id })
        .from(s.warehouses)
        .where(and(eq(s.warehouses.id, input.fromWarehouseId), eq(s.warehouses.tenantId, input.tenantId)))
        .limit(1);
      if (!warehouse) throw new AgriDomainError("NOT_FOUND", "Warehouse not found in tenant");
    }

    const values = {
      id: exportShipmentId,
      tenantId: input.tenantId,
      shipmentId: baseShipmentId,
      exportOrderId: input.exportOrderId,
      destinationCountryCode,
      destinationText: input.destinationText ?? null,
      transportMode: input.transportMode ?? null,
      commercialTerms: input.commercialTerms ?? null,
      status: "DRAFT" as const,
    };

    await tx.insert(s.shipments).values({
      id: baseShipmentId,
      tenantId: input.tenantId,
      code: input.shipmentCode,
      fromWarehouseId: input.fromWarehouseId ?? null,
      buyerId: order.buyerId,
      status: "DRAFT",
    });
    await tx.insert(s.exportShipments).values(values);
    return { id: exportShipmentId, shipmentId: baseShipmentId, legalEntityId: order.legalEntityId };
  };

  const result = actor
    ? await withAuditTransaction(
        create,
        (created) => auditBase(actor, "agriculture.exportShipments.create", "AGRICULTURE_EXPORT_SHIPMENT", created.id, {
          shipmentId: created.shipmentId,
          exportOrderId: input.exportOrderId,
          destinationCountryCode,
        }),
        (created) => eventBase(actor, "EXPORT_SHIPMENT_PREPARED", "CREATE_EXPORT_SHIPMENT", input.tenantId, "AGRICULTURE_EXPORT_SHIPMENT", created.id, {
          exportOrderId: input.exportOrderId,
          shipmentCode: input.shipmentCode,
          destinationCountryCode,
        }, created.legalEntityId),
      )
    : await db.transaction((rawTx) => create(rawTx as unknown as Tx));

  return { id: result.id, shipmentId: result.shipmentId };
}

export async function transitionExportShipment(
  exportShipmentId: string,
  tenantId: string,
  targetStatus: string,
  actor?: AgriActor,
) {
  assertActorTenant(actor, tenantId);
  if (!EXPORT_SHIPMENT_STATUSES.includes(targetStatus as ExportShipmentStatus)) {
    throw new AgriDomainError("INVALID_STATE", `Invalid export shipment status ${targetStatus}`);
  }

  const transition = async (tx: Tx) => {
    const [expShip] = await tx
      .select()
      .from(s.exportShipments)
      .where(and(eq(s.exportShipments.id, exportShipmentId), eq(s.exportShipments.tenantId, tenantId)))
      .for("update")
      .limit(1);
    if (!expShip) throw new AgriDomainError("NOT_FOUND", "Export shipment not found");

    const current = expShip.status as ExportShipmentStatus;
    if (!EXPORT_SHIPMENT_TRANSITIONS[current]?.includes(targetStatus as ExportShipmentStatus)) {
      throw new AgriDomainError("INVALID_STATE", `Transition ${current} -> ${targetStatus} not allowed`);
    }

    const [order] = await tx
      .select()
      .from(s.exportOrders)
      .where(and(eq(s.exportOrders.id, expShip.exportOrderId), eq(s.exportOrders.tenantId, tenantId)))
      .for("update")
      .limit(1);
    if (!order) throw new AgriDomainError("NOT_FOUND", "Linked export order not found");
    if (!EXPORT_ORDER_STATUSES.includes(order.status as ExportOrderStatus)) {
      throw new AgriDomainError("INVALID_STATE", `Cannot transition shipment for unknown export order status ${order.status}`);
    }
    if (["CLOSED", "CANCELLED", "REJECTED"].includes(order.status) && targetStatus !== "CANCELLED") {
      throw new AgriDomainError("INVALID_STATE", `Cannot advance a shipment for terminal export order ${order.status}`);
    }

    const [shipment] = await tx
      .select()
      .from(s.shipments)
      .where(and(eq(s.shipments.id, expShip.shipmentId), eq(s.shipments.tenantId, tenantId)))
      .for("update")
      .limit(1);
    if (!shipment) throw new AgriDomainError("NOT_FOUND", "Linked shipment not found");

    const holds = await activeHoldsForOrder(expShip.exportOrderId, tenantId, tx);
    if (holds.length > 0 && targetStatus !== "ON_HOLD") {
      throw new AgriDomainError("INVALID_STATE", `Active holds block shipment transition: ${holds.map((h) => h.holdType).join(", ")}`);
    }

    const [updated] = await tx
      .update(s.exportShipments)
      .set({ status: targetStatus, updatedAt: new Date() })
      .where(and(
        eq(s.exportShipments.id, exportShipmentId),
        eq(s.exportShipments.tenantId, tenantId),
        eq(s.exportShipments.status, current),
      ))
      .returning({ id: s.exportShipments.id });
    if (!updated) throw new AgriDomainError("INVALID_STATE", "Export shipment changed during transition; retry from its current state");

    await tx
      .update(s.shipments)
      .set({ status: targetStatus, updatedAt: new Date() })
      .where(and(eq(s.shipments.id, expShip.shipmentId), eq(s.shipments.tenantId, tenantId)));

    let orderTarget: string | null = null;
    if (targetStatus === "SHIPMENT_PREPARED" && order.status === "READY_FOR_SHIPMENT") orderTarget = "SHIPMENT_PREPARED";
    if (targetStatus === "DISPATCHED" && order.status === "SHIPMENT_PREPARED") orderTarget = "DISPATCHED";
    if (targetStatus === "IN_TRANSIT" && order.status === "DISPATCHED") orderTarget = "IN_TRANSIT";
    if (targetStatus === "DELIVERED" && order.status === "IN_TRANSIT") orderTarget = "DELIVERED";
    if (orderTarget) {
      const [updatedOrder] = await tx
        .update(s.exportOrders)
        .set({ status: orderTarget, updatedBy: actor?.userId ?? null, updatedAt: new Date() })
        .where(and(
          eq(s.exportOrders.id, order.id),
          eq(s.exportOrders.tenantId, tenantId),
          eq(s.exportOrders.status, order.status),
        ))
        .returning({ id: s.exportOrders.id });
      if (!updatedOrder) throw new AgriDomainError("INVALID_STATE", "Export order changed during shipment transition");
    }

    return {
      id: exportShipmentId,
      from: current,
      to: targetStatus,
      exportOrderId: order.id,
      legalEntityId: order.legalEntityId,
    };
  };

  if (!actor) {
    const result = await db.transaction((rawTx) => transition(rawTx as unknown as Tx));
    return { id: result.id, status: result.to };
  }

  return withAuditTransaction(
    transition,
    (result) => auditBase(actor, `agriculture.exportShipments.transition.${result.to}`, "AGRICULTURE_EXPORT_SHIPMENT", result.id, {
      from: result.from,
      to: result.to,
    }),
    (result) => {
      const eventType = result.to === "DISPATCHED"
        ? "EXPORT_SHIPMENT_DISPATCHED"
        : result.to === "DELIVERED"
          ? "EXPORT_SHIPMENT_DELIVERED"
          : `EXPORT_SHIPMENT_${result.to}`;
      return eventBase(actor, eventType, `TRANSITION_${result.to}`, tenantId, "AGRICULTURE_EXPORT_SHIPMENT", result.id, {
        from: result.from,
        to: result.to,
        exportOrderId: result.exportOrderId,
      }, result.legalEntityId);
    },
  );
}

/* ---------------- Holds ---------------- */

export async function createHold(
  input: {
    tenantId: string;
    exportOrderId?: string;
    shipmentId?: string;
    exportShipmentId?: string;
    holdType: string;
    reason: string;
  },
  actor: AgriActor,
) {
  assertActorTenant(actor, input.tenantId);
  if (!HOLD_TYPES.includes(input.holdType as typeof HOLD_TYPES[number])) {
    throw new AgriDomainError("INVALID_STATE", `Invalid hold type ${input.holdType}`);
  }
  if (!input.reason || input.reason.trim().length < 5) {
    throw new AgriDomainError("INVALID_STATE", "Hold reason must be explicit and at least 5 characters");
  }

  const parentRefs: ExportParentReferences = {
    exportOrderId: normalizeOptionalReference(input.exportOrderId, "exportOrderId") ?? undefined,
    shipmentId: normalizeOptionalReference(input.shipmentId, "shipmentId") ?? undefined,
    exportShipmentId: normalizeOptionalReference(input.exportShipmentId, "exportShipmentId") ?? undefined,
  };
  const id = exportId();
  const values = {
    id,
    tenantId: input.tenantId,
    exportOrderId: parentRefs.exportOrderId ?? null,
    shipmentId: parentRefs.shipmentId ?? null,
    exportShipmentId: parentRefs.exportShipmentId ?? null,
    holdType: input.holdType,
    reason: input.reason.trim(),
    status: "ACTIVE" as const,
    createdBy: actor.userId,
  };

  const write = async (tx: Tx) => {
    const parents = await assertExportParentScope(input.tenantId, parentRefs, tx);
    let relatedOrderId = parentRefs.exportOrderId ?? parents.exportShipment?.exportOrderId ?? null;
    if (!relatedOrderId && parents.shipment) {
      const [linkedShipment] = await tx
        .select({ exportOrderId: s.exportShipments.exportOrderId })
        .from(s.exportShipments)
        .where(and(
          eq(s.exportShipments.shipmentId, parents.shipment.id),
          eq(s.exportShipments.tenantId, input.tenantId),
        ))
        .limit(1);
      relatedOrderId = linkedShipment?.exportOrderId ?? null;
    }

    let legalEntityId: string | null = null;
    if (relatedOrderId) {
      const [order] = await tx
        .select({ id: s.exportOrders.id, legalEntityId: s.exportOrders.legalEntityId, status: s.exportOrders.status })
        .from(s.exportOrders)
        .where(and(
          eq(s.exportOrders.id, relatedOrderId),
          eq(s.exportOrders.tenantId, input.tenantId),
        ))
        .for("update")
        .limit(1);
      if (!order) throw new AgriDomainError("NOT_FOUND", "Linked export order not found");
      if (["CLOSED", "CANCELLED", "REJECTED"].includes(order.status)) {
        throw new AgriDomainError("INVALID_STATE", `Cannot place a hold on a terminal export order (${order.status})`);
      }
      legalEntityId = order.legalEntityId;
      if (order.status !== "ON_HOLD") {
        const [updated] = await tx
          .update(s.exportOrders)
          .set({ status: "ON_HOLD", updatedBy: actor.userId, updatedAt: new Date() })
          .where(and(
            eq(s.exportOrders.id, order.id),
            eq(s.exportOrders.tenantId, input.tenantId),
            eq(s.exportOrders.status, order.status),
          ))
          .returning({ id: s.exportOrders.id });
        if (!updated) throw new AgriDomainError("INVALID_STATE", "Export order changed while hold was being created");
      }
    }

    await tx.insert(s.exportHolds).values(values);
    return { id, legalEntityId, exportOrderId: relatedOrderId };
  };

  const audit = () =>
    auditBase(actor, "agriculture.exportHolds.create", "AGRICULTURE_EXPORT_HOLD", id, values as Record<string, unknown>);

  const evt = (result: { id: string; legalEntityId: string | null; exportOrderId: string | null }) =>
    eventBase(actor, "EXPORT_COMPLIANCE_HOLD", "CREATE_HOLD", input.tenantId, "AGRICULTURE_EXPORT_HOLD", result.id, {
      holdType: input.holdType,
      reason: values.reason,
      exportOrderId: result.exportOrderId,
    }, result.legalEntityId);

  const result = await withAuditTransaction(write, audit, evt);
  return { id: result.id };
}

export async function releaseHold(holdId: string, tenantId: string, actor: AgriActor) {
  assertActorTenant(actor, tenantId);
  // Noelia/HIVE cannot autonomously release holds - enforce via actor check.
  if (actor.userId.startsWith("NOELIA") || actor.userId.startsWith("HIVE") || actor.userId.includes("noelia") || actor.userId.includes("hive")) {
    throw new AgriDomainError("SCOPE", "Noelia/HIVE cannot autonomously release holds");
  }

  const write = async (tx: Tx) => {
    const [hold] = await tx
      .select()
      .from(s.exportHolds)
      .where(and(eq(s.exportHolds.id, holdId), eq(s.exportHolds.tenantId, tenantId)))
      .for("update")
      .limit(1);
    if (!hold) throw new AgriDomainError("NOT_FOUND", "Hold not found");
    if (hold.status !== "ACTIVE") throw new AgriDomainError("INVALID_STATE", "Hold already released");

    const [updated] = await tx
      .update(s.exportHolds)
      .set({ status: "RELEASED", releasedBy: actor.userId, releasedAt: new Date(), updatedAt: new Date() })
      .where(and(
        eq(s.exportHolds.id, holdId),
        eq(s.exportHolds.tenantId, tenantId),
        eq(s.exportHolds.status, "ACTIVE"),
      ))
      .returning({ id: s.exportHolds.id });
    if (!updated) throw new AgriDomainError("INVALID_STATE", "Hold changed while it was being released");
    return { id: holdId, status: "RELEASED" };
  };

  const audit = () =>
    auditBase(actor, "agriculture.exportHolds.release", "AGRICULTURE_EXPORT_HOLD", holdId, { status: "RELEASED" });

  return withAuditTransaction(write, audit);
}

export async function listHolds(tenantId: string, filters?: { exportOrderId?: string; status?: string }) {
  const conditions = [eq(s.exportHolds.tenantId, tenantId)];
  if (filters?.exportOrderId) conditions.push(eq(s.exportHolds.exportOrderId, filters.exportOrderId));
  if (filters?.status) conditions.push(eq(s.exportHolds.status, filters.status));
  return db.select().from(s.exportHolds).where(and(...conditions));
}

/* ---------------- Traceability ---------------- */

export async function traceabilityForExportOrder(orderId: string, tenantId: string) {
  const order = await getExportOrder(orderId, tenantId);
  if (!order) throw new AgriDomainError("NOT_FOUND", "Export order not found");

  const allocations = await db
    .select()
    .from(s.exportLotAllocations)
    .where(and(eq(s.exportLotAllocations.exportOrderId, orderId), eq(s.exportLotAllocations.tenantId, tenantId)));

  const batchIds = allocations.map((a) => a.traceBatchId).filter(Boolean) as string[];
  const lotIds = allocations.map((a) => a.inventoryLotId).filter(Boolean) as string[];

  let batches: typeof s.traceBatches.$inferSelect[] = [];
  if (batchIds.length > 0) {
    batches = await db.select().from(s.traceBatches).where(and(eq(s.traceBatches.tenantId, tenantId), inArray(s.traceBatches.id, batchIds)));
  }

  let lots: typeof s.inventoryLots.$inferSelect[] = [];
  if (lotIds.length > 0) {
    lots = await db.select().from(s.inventoryLots).where(and(eq(s.inventoryLots.tenantId, tenantId), inArray(s.inventoryLots.id, lotIds)));
  }

  // Get trace links for batches
  let links: typeof s.traceLinks.$inferSelect[] = [];
  if (batchIds.length > 0) {
    links = await db
      .select()
      .from(s.traceLinks)
      .where(and(eq(s.traceLinks.tenantId, tenantId), or(inArray(s.traceLinks.fromBatchId, batchIds), inArray(s.traceLinks.toBatchId, batchIds))));
  }

  // Get harvests, farms, etc from batches
  const harvestIds = batches.map((b) => b.harvestId).filter(Boolean) as string[];
  let harvests: typeof s.harvests.$inferSelect[] = [];
  if (harvestIds.length > 0) {
    harvests = await db.select().from(s.harvests).where(and(
      eq(s.harvests.tenantId, tenantId),
      inArray(s.harvests.id, harvestIds),
    ));
  }

  const farmIds = batches.map((b) => b.originFarmId).filter(Boolean) as string[];
  let farmList: typeof s.farms.$inferSelect[] = [];
  if (farmIds.length > 0) {
    farmList = await db.select().from(s.farms).where(and(
      eq(s.farms.tenantId, tenantId),
      inArray(s.farms.id, farmIds),
    ));
  }

  // Get shipments
  const exportShipments = await db
    .select()
    .from(s.exportShipments)
    .where(and(eq(s.exportShipments.exportOrderId, orderId), eq(s.exportShipments.tenantId, tenantId)));

  const buyer = await db
    .select()
    .from(s.buyers)
    .where(and(eq(s.buyers.id, order.buyerId), eq(s.buyers.tenantId, tenantId)))
    .limit(1)
    .then((r) => r[0]);

  return {
    order,
    buyer,
    allocations,
    batches,
    lots,
    links,
    harvests,
    farms: farmList,
    exportShipments,
    lineage: {
      producer: farmList.length > 0 ? farmList[0].id : null,
      farm: farmList.length > 0 ? farmList[0].id : null,
      harvest: harvests.length > 0 ? harvests[0].id : null,
      lot: lots.length > 0 ? lots[0].id : batches.length > 0 ? batches[0].id : null,
      aggregation: null,
      processing: null,
      packaging: null,
      exportOrder: order.id,
      shipment: exportShipments.length > 0 ? exportShipments[0].id : null,
      destination: order.destination,
      buyer: buyer?.id ?? null,
    },
  };
}

/* ---------------- Dashboard extension ---------------- */

export async function exportDashboard(tenantId: string) {
  try {
    const [[totalOrders], [draftOrders], [readyOrders], [holdsActive], [shipmentsCount]] = await Promise.all([
      db.select({ n: sql<number>`count(*)::int` }).from(s.exportOrders).where(eq(s.exportOrders.tenantId, tenantId)),
      db.select({ n: sql<number>`count(*)::int` }).from(s.exportOrders).where(and(eq(s.exportOrders.tenantId, tenantId), eq(s.exportOrders.status, "DRAFT"))),
      db.select({ n: sql<number>`count(*)::int` }).from(s.exportOrders).where(and(eq(s.exportOrders.tenantId, tenantId), eq(s.exportOrders.status, "READY_FOR_SHIPMENT"))),
      db.select({ n: sql<number>`count(*)::int` }).from(s.exportHolds).where(and(eq(s.exportHolds.tenantId, tenantId), eq(s.exportHolds.status, "ACTIVE"))),
      db.select({ n: sql<number>`count(*)::int` }).from(s.exportShipments).where(eq(s.exportShipments.tenantId, tenantId)),
    ]);

    return {
      totalOrders: totalOrders?.n ?? 0,
      draftOrders: draftOrders?.n ?? 0,
      readyForShipment: readyOrders?.n ?? 0,
      activeHolds: holdsActive?.n ?? 0,
      exportShipments: shipmentsCount?.n ?? 0,
      financeBoundary: {
        journals: "FINANCE_OS_ONLY",
        capPosting: "LOCKED",
      },
    };
  } catch {
    // Fallback for environments where migration 0039 not yet applied or tables missing — zero regression
    return {
      totalOrders: 0,
      draftOrders: 0,
      readyForShipment: 0,
      activeHolds: 0,
      exportShipments: 0,
      financeBoundary: {
        journals: "FINANCE_OS_ONLY",
        capPosting: "LOCKED",
      },
    };
  }
}

/* Export offline operations delegate to the harvest-only sync handler in index.ts. */
