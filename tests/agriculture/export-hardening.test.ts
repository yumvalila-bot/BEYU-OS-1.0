/** Export lifecycle, read purity, audit atomicity, and tenant-parent scope proofs. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import {
  AgriDomainError,
  complianceReadiness,
  createHold,
  releaseHold,
  traceabilityForExportOrder,
  allocateLot,
  createComplianceRequirement,
  createExportOrder,
  createExportShipment,
  linkExportDocument,
  releaseLotAllocation,
  submitComplianceCheck,
  transitionExportOrder,
  transitionExportShipment,
  type AgriActor,
} from "@/lib/agriculture";
import { ID_PREFIX, newId } from "@/lib/ids";
import { seededPrincipal } from "../noelia/db-fixtures";

const RUN = `EXPHARD${Date.now()}`;

describe.skipIf(!process.env.DATABASE_URL)("Agriculture export hardening", () => {
  let tenantId = "";
  let foreignTenantId = "";
  let actor: AgriActor;
  let foreignActor: AgriActor;
  let foreignLegalEntityId = "";
  let buyerId = "";
  let foreignBuyerId = "";
  let orderId = "";
  let secondOrderId = "";
  let foreignOrderId = "";
  let scopeOrderId = "";
  let heldOrderId = "";
  let allocationOrderId = "";
  let protectedAllocationOrderId = "";
  let inventoryItemId = "";
  let inventoryLotId = "";
  let foreignTraceFarmId = "";
  let foreignTraceFieldId = "";
  let foreignTraceCropTypeId = "";
  let foreignTraceCycleId = "";
  let foreignTraceHarvestId = "";
  let corruptTraceBatchId = "";
  let requirementId = "";
  let foreignRequirementId = "";
  let documentId = "";
  let foreignDocumentId = "";
  let exportShipmentId = "";
  let secondExportShipmentId = "";
  let heldExportShipmentId = "";
  let baseShipmentId = "";
  let foreignExportShipmentId = "";
  let foreignBaseShipmentId = "";
  const orderIds: string[] = [];
  const buyerIds: string[] = [];
  const requirementIds: string[] = [];
  const documentIds: string[] = [];
  const exportShipmentIds: string[] = [];
  const baseShipmentIds: string[] = [];
  const documentLinkIds: string[] = [];
  const holdIds: string[] = [];

  beforeAll(async () => {
    const agriculture = await seededPrincipal("agri.ops@beyu.os");
    const health = await seededPrincipal("health.ops@beyu.os");
    tenantId = agriculture.tenantId;
    foreignTenantId = health.tenantId;
    actor = { tenantId, userId: agriculture.userId, traceId: `TRACEEXPA${Date.now()}` };
    foreignActor = { tenantId: foreignTenantId, userId: health.userId, traceId: `TRACEEXPH${Date.now()}` };

    const [healthEntity] = await db
      .select({ id: s.legalEntities.id })
      .from(s.legalEntities)
      .where(eq(s.legalEntities.code, "BEYU-HEA"))
      .limit(1);
    if (!healthEntity) throw new Error("Health legal-entity fixture is missing");
    foreignLegalEntityId = healthEntity.id;

    buyerId = newId(ID_PREFIX.agri);
    foreignBuyerId = newId(ID_PREFIX.agri);
    buyerIds.push(buyerId, foreignBuyerId);
    await db.insert(s.buyers).values([
      { id: buyerId, tenantId, code: `${RUN}-BUYER`, name: "Agriculture export test buyer", countryCode: "KE" },
      { id: foreignBuyerId, tenantId: foreignTenantId, code: `${RUN}-HEALTH-BUYER`, name: "Foreign tenant buyer", countryCode: "KE" },
    ]);

    const order = await createExportOrder({
      tenantId,
      code: `${RUN}-ORDER-A`,
      buyerId,
      quantity: "12.0000",
      destinationCountryCode: " ke ",
    }, actor);
    orderId = order.id;
    orderIds.push(orderId);

    const secondOrder = await createExportOrder({
      tenantId,
      code: `${RUN}-ORDER-B`,
      buyerId,
      quantity: "8.0000",
      destinationCountryCode: "KE",
    }, actor);
    secondOrderId = secondOrder.id;
    orderIds.push(secondOrderId);

    const foreignOrder = await createExportOrder({
      tenantId: foreignTenantId,
      code: `${RUN}-ORDER-H`,
      buyerId: foreignBuyerId,
      quantity: "4.0000",
      destinationCountryCode: "KE",
    }, foreignActor);
    foreignOrderId = foreignOrder.id;
    orderIds.push(foreignOrderId);

    const allocationOrder = await createExportOrder({
      tenantId,
      code: `${RUN}-ORDER-ALLOC`,
      buyerId,
      quantity: "1.0000",
      destinationCountryCode: "KE",
    }, actor);
    allocationOrderId = allocationOrder.id;
    orderIds.push(allocationOrderId);

    const protectedAllocationOrder = await createExportOrder({
      tenantId,
      code: `${RUN}-ORDER-ALLOC-PROTECTED`,
      buyerId,
      quantity: "1.0000",
      destinationCountryCode: "KE",
    }, actor);
    protectedAllocationOrderId = protectedAllocationOrder.id;
    orderIds.push(protectedAllocationOrderId);

    const scopeOrder = await createExportOrder({
      tenantId,
      code: `${RUN}-ORDER-SCOPE`,
      buyerId,
      quantity: "1.0000",
      destinationCountryCode: "KE",
    }, actor);
    scopeOrderId = scopeOrder.id;
    orderIds.push(scopeOrderId);

    const heldOrder = await createExportOrder({
      tenantId,
      code: `${RUN}-ORDER-HELD`,
      buyerId,
      quantity: "1.0000",
      destinationCountryCode: "KE",
    }, actor);
    heldOrderId = heldOrder.id;
    orderIds.push(heldOrderId);

    inventoryItemId = newId(ID_PREFIX.agri);
    inventoryLotId = newId(ID_PREFIX.agri);
    await db.insert(s.inventoryItems).values({
      id: inventoryItemId,
      tenantId,
      code: `${RUN}-ITEM`,
      name: "Export allocation test item",
      category: "CROP",
      unitOfMeasure: "KG",
    });
    await db.insert(s.inventoryLots).values({
      id: inventoryLotId,
      tenantId,
      itemId: inventoryItemId,
      lotCode: `${RUN}-LOT`,
      qtyOnHand: "10.0000",
    });

    await db.update(s.exportOrders).set({ status: "READY_FOR_SHIPMENT" }).where(inArray(s.exportOrders.id, [orderId, secondOrderId, foreignOrderId]));
    await db.update(s.exportOrders).set({ status: "READY_FOR_SHIPMENT" }).where(eq(s.exportOrders.id, heldOrderId));

    const heldShipment = await createExportShipment({
      tenantId,
      exportOrderId: heldOrderId,
      shipmentCode: `${RUN}-SHIP-HELD`,
      destinationCountryCode: "KE",
    }, actor);
    heldExportShipmentId = heldShipment.id;
    exportShipmentIds.push(heldShipment.id);
    baseShipmentIds.push(heldShipment.shipmentId);

    foreignTraceFarmId = newId(ID_PREFIX.agri);
    foreignTraceFieldId = newId(ID_PREFIX.agri);
    foreignTraceCropTypeId = newId(ID_PREFIX.agri);
    foreignTraceCycleId = newId(ID_PREFIX.agri);
    foreignTraceHarvestId = newId(ID_PREFIX.agri);
    corruptTraceBatchId = newId(ID_PREFIX.agri);
    await db.insert(s.farms).values({
      id: foreignTraceFarmId,
      tenantId: foreignTenantId,
      legalEntityId: foreignLegalEntityId,
      code: `${RUN}-FOREIGN-TRACE-FARM`,
      name: "Foreign traceability farm",
      countryCode: "TZ",
    });
    await db.insert(s.fields).values({
      id: foreignTraceFieldId,
      tenantId: foreignTenantId,
      farmId: foreignTraceFarmId,
      code: `${RUN}-FOREIGN-TRACE-FIELD`,
      name: "Foreign traceability field",
      areaHa: "1.00",
    });
    await db.insert(s.cropTypes).values({
      id: foreignTraceCropTypeId,
      tenantId: foreignTenantId,
      code: `${RUN}-FOREIGN-TRACE-CROP`,
      name: "Foreign traceability crop",
      category: "CEREAL",
    });
    await db.insert(s.cropCycles).values({
      id: foreignTraceCycleId,
      tenantId: foreignTenantId,
      fieldId: foreignTraceFieldId,
      cropTypeId: foreignTraceCropTypeId,
      code: `${RUN}-FOREIGN-TRACE-CYCLE`,
      season: "2026",
      plantingDate: "2026-03-01",
    });
    await db.insert(s.harvests).values({
      id: foreignTraceHarvestId,
      tenantId: foreignTenantId,
      cropCycleId: foreignTraceCycleId,
      code: `${RUN}-FOREIGN-TRACE-HARVEST`,
      harvestDate: "2026-11-30",
      quantityKg: "1.00",
    });
    await db.insert(s.traceBatches).values({
      id: corruptTraceBatchId,
      tenantId,
      harvestId: foreignTraceHarvestId,
      originFarmId: foreignTraceFarmId,
      batchCode: `${RUN}-CORRUPT-TRACE-BATCH`,
      qty: "1.0000",
    });
    await db.insert(s.exportLotAllocations).values({
      id: newId(ID_PREFIX.agri),
      tenantId,
      exportOrderId: scopeOrderId,
      traceBatchId: corruptTraceBatchId,
      qtyAllocated: "1.0000",
    });

    const requirement = await createComplianceRequirement({
      tenantId,
      code: `${RUN}-REQ-A`,
      name: "Test phytosanitary certificate",
      countryCode: " ke ",
      documentType: "PHYTOSANITARY_CERTIFICATE",
      isMandatory: true,
    }, actor);
    requirementId = requirement.id;
    requirementIds.push(requirementId);

    const foreignRequirement = await createComplianceRequirement({
      tenantId: foreignTenantId,
      code: `${RUN}-REQ-H`,
      name: "Foreign tenant test requirement",
      countryCode: "KE",
      documentType: "EXPORT_CERTIFICATE",
      isMandatory: true,
    }, foreignActor);
    foreignRequirementId = foreignRequirement.id;
    requirementIds.push(foreignRequirementId);

    documentId = newId(ID_PREFIX.agri);
    foreignDocumentId = newId(ID_PREFIX.agri);
    documentIds.push(documentId, foreignDocumentId);
    await db.insert(s.agriDocuments).values([
      { id: documentId, tenantId, title: `${RUN} agriculture evidence`, category: "EXPORT", uri: "test://agri-evidence" },
      { id: foreignDocumentId, tenantId: foreignTenantId, title: `${RUN} foreign evidence`, category: "EXPORT", uri: "test://health-evidence" },
    ]);

    const shipment = await createExportShipment({
      tenantId,
      exportOrderId: orderId,
      shipmentCode: `${RUN}-SHIP-A`,
      destinationCountryCode: "KE",
    }, actor);
    exportShipmentId = shipment.id;
    baseShipmentId = shipment.shipmentId;
    exportShipmentIds.push(exportShipmentId);
    baseShipmentIds.push(baseShipmentId);

    const secondShipment = await createExportShipment({
      tenantId,
      exportOrderId: secondOrderId,
      shipmentCode: `${RUN}-SHIP-B`,
      destinationCountryCode: "KE",
    }, actor);
    secondExportShipmentId = secondShipment.id;
    exportShipmentIds.push(secondExportShipmentId);
    baseShipmentIds.push(secondShipment.shipmentId);

    const foreignShipment = await createExportShipment({
      tenantId: foreignTenantId,
      exportOrderId: foreignOrderId,
      shipmentCode: `${RUN}-SHIP-H`,
      destinationCountryCode: "KE",
    }, foreignActor);
    foreignExportShipmentId = foreignShipment.id;
    foreignBaseShipmentId = foreignShipment.shipmentId;
    exportShipmentIds.push(foreignExportShipmentId);
    baseShipmentIds.push(foreignBaseShipmentId);
  });

  afterAll(async () => {
    if (holdIds.length) await db.delete(s.exportHolds).where(inArray(s.exportHolds.id, holdIds));
    if (documentLinkIds.length) await db.delete(s.exportDocumentLinks).where(inArray(s.exportDocumentLinks.id, documentLinkIds));
    if (orderIds.length) await db.delete(s.exportComplianceChecks).where(inArray(s.exportComplianceChecks.exportOrderId, orderIds));
    if (exportShipmentIds.length) await db.delete(s.exportShipments).where(inArray(s.exportShipments.id, exportShipmentIds));
    if (baseShipmentIds.length) await db.delete(s.shipments).where(inArray(s.shipments.id, baseShipmentIds));
    if (orderIds.length) await db.delete(s.exportLotAllocations).where(inArray(s.exportLotAllocations.exportOrderId, orderIds));
    if (orderIds.length) await db.delete(s.exportOrders).where(inArray(s.exportOrders.id, orderIds));
    if (corruptTraceBatchId) await db.delete(s.traceBatches).where(eq(s.traceBatches.id, corruptTraceBatchId));
    if (foreignTraceHarvestId) await db.delete(s.harvests).where(eq(s.harvests.id, foreignTraceHarvestId));
    if (foreignTraceCycleId) await db.delete(s.cropCycles).where(eq(s.cropCycles.id, foreignTraceCycleId));
    if (foreignTraceFieldId) await db.delete(s.fields).where(eq(s.fields.id, foreignTraceFieldId));
    if (foreignTraceCropTypeId) await db.delete(s.cropTypes).where(eq(s.cropTypes.id, foreignTraceCropTypeId));
    if (foreignTraceFarmId) await db.delete(s.farms).where(eq(s.farms.id, foreignTraceFarmId));
    if (inventoryLotId) await db.delete(s.inventoryLots).where(eq(s.inventoryLots.id, inventoryLotId));
    if (inventoryItemId) await db.delete(s.inventoryItems).where(eq(s.inventoryItems.id, inventoryItemId));
    if (requirementIds.length) await db.delete(s.exportComplianceRequirements).where(inArray(s.exportComplianceRequirements.id, requirementIds));
    if (documentIds.length) await db.delete(s.agriDocuments).where(inArray(s.agriDocuments.id, documentIds));
    if (buyerIds.length) await db.delete(s.buyers).where(inArray(s.buyers.id, buyerIds));
  });

  it("compliance readiness is a pure read and reports missing checks without inserting rows", async () => {
    const readiness = await complianceReadiness(orderId, tenantId);
    expect(readiness.ready).toBe(false);
    expect(readiness.reasons).toContain(`${RUN}-REQ-A:MISSING`);
    expect(readiness.checks).toMatchObject([{ requirementId, status: "MISSING", id: null }]);

    const stored = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(s.exportComplianceChecks)
      .where(and(eq(s.exportComplianceChecks.tenantId, tenantId), eq(s.exportComplianceChecks.exportOrderId, orderId)));
    expect(Number(stored[0]?.n ?? 0)).toBe(0);
  });

  it("compliance requirements normalize countries and reject foreign buyer references", async () => {
    const [requirement] = await db
      .select({ countryCode: s.exportComplianceRequirements.countryCode })
      .from(s.exportComplianceRequirements)
      .where(eq(s.exportComplianceRequirements.id, requirementId))
      .limit(1);
    expect(requirement?.countryCode).toBe("KE");

    await expect(createComplianceRequirement({
      tenantId,
      code: `${RUN}-REQ-FOREIGN-BUYER`,
      name: "Invalid cross-tenant requirement",
      buyerId: foreignBuyerId,
      documentType: "EXPORT_CERTIFICATE",
    }, actor)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(createComplianceRequirement({
      tenantId,
      code: `${RUN}-REQ-EMPTY-COUNTRY`,
      name: "Empty country must not become a global rule",
      countryCode: "  ",
      documentType: "EXPORT_CERTIFICATE",
    }, actor)).rejects.toMatchObject({ code: "INVALID_STATE" });
    await expect(createComplianceRequirement({
      tenantId,
      code: `${RUN}-REQ-EMPTY-BUYER`,
      name: "Empty buyer scope must not become a global rule",
      buyerId: " ",
      documentType: "EXPORT_CERTIFICATE",
    }, actor)).rejects.toMatchObject({ code: "INVALID_STATE" });
  });

  it("compliance submissions reject verifier-only statuses and cross-tenant references", async () => {
    await expect(submitComplianceCheck({
      tenantId,
      exportOrderId: orderId,
      requirementId,
      status: "VERIFIED",
    }, actor)).rejects.toMatchObject({ code: "INVALID_STATE" });

    await expect(submitComplianceCheck({
      tenantId,
      exportOrderId: orderId,
      requirementId: foreignRequirementId,
      status: "SUBMITTED",
    }, actor)).rejects.toMatchObject({ code: "NOT_FOUND" });

    await expect(submitComplianceCheck({
      tenantId,
      exportOrderId: orderId,
      requirementId,
      evidenceDocumentId: foreignDocumentId,
      status: "SUBMITTED",
    }, actor)).rejects.toMatchObject({ code: "NOT_FOUND" });

    const stored = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(s.exportComplianceChecks)
      .where(and(eq(s.exportComplianceChecks.tenantId, tenantId), eq(s.exportComplianceChecks.exportOrderId, orderId)));
    expect(Number(stored[0]?.n ?? 0)).toBe(0);
  });

  it("a valid submission is audited, tenant-bound and leaves readiness pending", async () => {
    const result = await submitComplianceCheck({
      tenantId,
      exportOrderId: orderId,
      requirementId,
      evidenceDocumentId: documentId,
    }, actor);
    expect(result.status).toBe("SUBMITTED");

    const [check] = await db
      .select()
      .from(s.exportComplianceChecks)
      .where(and(
        eq(s.exportComplianceChecks.id, result.id),
        eq(s.exportComplianceChecks.tenantId, tenantId),
      ))
      .limit(1);
    expect(check).toMatchObject({ status: "SUBMITTED", exportOrderId: orderId, requirementId });

    const readiness = await complianceReadiness(orderId, tenantId);
    expect(readiness.ready).toBe(false);
    expect(readiness.reasons).toContain(`${RUN}-REQ-A:SUBMITTED`);
  });

  it("export order and shipment statuses reject unknown or skipped transitions", async () => {
    await expect(transitionExportOrder(orderId, tenantId, "INVENTED_STATUS", actor))
      .rejects.toMatchObject({ code: "INVALID_STATE" });
    await expect(transitionExportOrder(orderId, tenantId, "DELIVERED", actor))
      .rejects.toMatchObject({ code: "INVALID_STATE" });

    await expect(transitionExportShipment(exportShipmentId, tenantId, "INVENTED_STATUS", actor))
      .rejects.toMatchObject({ code: "INVALID_STATE" });
    await expect(transitionExportShipment(exportShipmentId, tenantId, "DELIVERED", actor))
      .rejects.toMatchObject({ code: "INVALID_STATE" });

    const prepared = await transitionExportShipment(exportShipmentId, tenantId, "SHIPMENT_PREPARED", actor);
    expect(prepared).toMatchObject({ id: exportShipmentId, to: "SHIPMENT_PREPARED" });
    const [order] = await db.select({ status: s.exportOrders.status }).from(s.exportOrders).where(eq(s.exportOrders.id, orderId));
    expect(order.status).toBe("SHIPMENT_PREPARED");
  });

  it("a hold attached to an export shipment blocks its linked order and shipment lifecycle", async () => {
    const hold = await createHold({
      tenantId,
      exportShipmentId: heldExportShipmentId,
      holdType: "QUALITY_HOLD",
      reason: "Quality review required",
    }, actor);
    holdIds.push(hold.id);

    const [order] = await db
      .select({ status: s.exportOrders.status })
      .from(s.exportOrders)
      .where(eq(s.exportOrders.id, heldOrderId));
    expect(order.status).toBe("ON_HOLD");

    await expect(transitionExportOrder(heldOrderId, tenantId, "CONFIRMED", actor))
      .rejects.toMatchObject({ code: "INVALID_STATE" });
    await expect(transitionExportShipment(heldExportShipmentId, tenantId, "SHIPMENT_PREPARED", actor))
      .rejects.toMatchObject({ code: "INVALID_STATE" });

    await releaseHold(hold.id, tenantId, actor);
    const resumed = await transitionExportOrder(heldOrderId, tenantId, "CONFIRMED", actor);
    expect(resumed.to).toBe("CONFIRMED");
  });

  it("lot allocation uses exact NUMERIC quantities and releases within the audit transaction", async () => {
    await expect(allocateLot({
      tenantId,
      exportOrderId: allocationOrderId,
      inventoryLotId,
      qtyAllocated: "1.00001",
    }, actor)).rejects.toMatchObject({ code: "INVALID_STATE" });

    const allocation = await allocateLot({
      tenantId,
      exportOrderId: allocationOrderId,
      inventoryLotId,
      qtyAllocated: "1.0000",
    }, actor);
    const [stored] = await db
      .select()
      .from(s.exportLotAllocations)
      .where(eq(s.exportLotAllocations.id, allocation.id))
      .limit(1);
    expect(stored).toMatchObject({
      tenantId,
      exportOrderId: allocationOrderId,
      inventoryLotId,
      qtyAllocated: "1.0000",
      status: "ALLOCATED",
    });

    const released = await releaseLotAllocation(allocation.id, tenantId, actor);
    expect(released.id).toBe(allocation.id);
    const [afterRelease] = await db
      .select({ status: s.exportLotAllocations.status })
      .from(s.exportLotAllocations)
      .where(eq(s.exportLotAllocations.id, allocation.id))
      .limit(1);
    expect(afterRelease?.status).toBe("RELEASED");
  });

  it("allocation release is prohibited once order review has started", async () => {
    const allocation = await allocateLot({
      tenantId,
      exportOrderId: protectedAllocationOrderId,
      inventoryLotId,
      qtyAllocated: "1.0000",
    }, actor);
    await transitionExportOrder(protectedAllocationOrderId, tenantId, "CONFIRMED", actor);
    await transitionExportOrder(protectedAllocationOrderId, tenantId, "LOT_ALLOCATED", actor);
    await transitionExportOrder(protectedAllocationOrderId, tenantId, "QUALITY_REVIEW", actor);

    await expect(releaseLotAllocation(allocation.id, tenantId, actor))
      .rejects.toMatchObject({ code: "INVALID_STATE" });
    const [stored] = await db
      .select({ status: s.exportLotAllocations.status })
      .from(s.exportLotAllocations)
      .where(eq(s.exportLotAllocations.id, allocation.id));
    expect(stored?.status).toBe("ALLOCATED");
  });

  it("shipment rows roll back with the audit/event transaction", async () => {
    const countBefore = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(s.shipments)
      .where(and(eq(s.shipments.tenantId, tenantId), eq(s.shipments.code, `${RUN}-ROLLBACK`)));
    await expect(createExportShipment({
      tenantId,
      exportOrderId: secondOrderId,
      shipmentCode: `${RUN}-ROLLBACK`,
      destinationCountryCode: "KE",
    }, { ...actor, traceId: "" })).rejects.toThrow();

    const [base] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(s.shipments)
      .where(and(eq(s.shipments.tenantId, tenantId), eq(s.shipments.code, `${RUN}-ROLLBACK`)));
    const [extension] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(s.exportShipments)
      .where(and(
        eq(s.exportShipments.tenantId, tenantId),
        eq(s.exportShipments.exportOrderId, secondOrderId),
      ));
    expect(Number(base?.n ?? 0)).toBe(Number(countBefore[0]?.n ?? 0));
    expect(Number(extension?.n ?? 0)).toBe(1);
  });

  it("terminal export orders cannot advance their linked shipments", async () => {
    await transitionExportOrder(secondOrderId, tenantId, "CANCELLED", actor);
    await expect(transitionExportShipment(secondExportShipmentId, tenantId, "SHIPMENT_PREPARED", actor))
      .rejects.toMatchObject({ code: "INVALID_STATE" });
    const [shipment] = await db
      .select({ status: s.exportShipments.status })
      .from(s.exportShipments)
      .where(eq(s.exportShipments.id, secondExportShipmentId))
      .limit(1);
    expect(shipment?.status).toBe("DRAFT");
  });

  it("export-document parents must be tenant-visible and mutually linked", async () => {
    await expect(linkExportDocument({
      tenantId,
      exportOrderId: orderId,
      shipmentId: " ",
      documentId,
      documentRole: "CERTIFICATE",
    }, actor)).rejects.toMatchObject({ code: "INVALID_STATE" });

    await expect(linkExportDocument({
      tenantId,
      exportOrderId: orderId,
      exportShipmentId: secondExportShipmentId,
      documentId,
      documentRole: "CERTIFICATE",
    }, actor)).rejects.toMatchObject({ code: "INVALID_STATE" });

    await expect(linkExportDocument({
      tenantId,
      exportOrderId: foreignOrderId,
      documentId,
      documentRole: "CERTIFICATE",
    }, actor)).rejects.toMatchObject({ code: "NOT_FOUND" });

    await expect(linkExportDocument({
      tenantId,
      exportOrderId: orderId,
      shipmentId: foreignBaseShipmentId,
      documentId,
      documentRole: "CERTIFICATE",
    }, actor)).rejects.toMatchObject({ code: "NOT_FOUND" });

    const link = await linkExportDocument({
      tenantId,
      exportOrderId: orderId,
      shipmentId: baseShipmentId,
      exportShipmentId,
      documentId,
      documentRole: "CERTIFICATE",
    }, actor);
    documentLinkIds.push(link.id);
  });

  it("stores and emits the normalized destination country code", async () => {
    const [order] = await db
      .select({ destinationCountryCode: s.exportOrders.destinationCountryCode })
      .from(s.exportOrders)
      .where(eq(s.exportOrders.id, orderId))
      .limit(1);
    expect(order?.destinationCountryCode).toBe("KE");

    const [event] = await db
      .select({ payload: s.enterpriseEvents.payload })
      .from(s.enterpriseEvents)
      .where(and(
        eq(s.enterpriseEvents.subjectId, orderId),
        eq(s.enterpriseEvents.type, "EXPORT_ORDER_CREATED"),
      ))
      .limit(1);
    expect(event?.payload).toMatchObject({ destinationCountryCode: "KE" });
  });

  it("traceability scopes linked buyers to the order tenant", async () => {
    // Simulate a malformed historical reference; normal order creation rejects it.
    await db
      .update(s.exportOrders)
      .set({ buyerId: foreignBuyerId })
      .where(and(eq(s.exportOrders.id, scopeOrderId), eq(s.exportOrders.tenantId, tenantId)));

    const trace = await traceabilityForExportOrder(scopeOrderId, tenantId);
    expect(trace.buyer).toBeUndefined();
    expect(trace.harvests).toHaveLength(0);
    expect(trace.farms).toHaveLength(0);
    expect(trace.batches).toMatchObject([{ id: corruptTraceBatchId, tenantId }]);
  });

  it("export order creation refuses a foreign legal entity and non-exact quantities", async () => {
    await expect(createExportOrder({
      tenantId,
      legalEntityId: foreignLegalEntityId,
      code: `${RUN}-BAD-ENTITY`,
      buyerId,
      quantity: "1.0000",
      destinationCountryCode: "KE",
    }, actor)).rejects.toMatchObject({ code: "SCOPE" });

    await expect(createExportOrder({
      tenantId,
      code: `${RUN}-BAD-QUANTITY`,
      buyerId,
      quantity: "1.00001",
      destinationCountryCode: "KE",
    }, actor)).rejects.toMatchObject({ code: "INVALID_STATE" });
  });
});
