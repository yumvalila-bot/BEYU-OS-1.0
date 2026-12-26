/**
 * BEYU Agriculture OS — sector operational domain.
 *
 * Owns farms, land, crops, livestock, aqua, inventory, work, observations,
 * weather, processing, traceability, marketplace, projects, hazards, permits
 * and offline sync. Does NOT own identity, HCM, journals, treasury, capital
 * execution or Noelia identity.
 *
 * Finance OS remains the only journal writer. CAP_POSTING stays LOCKED.
 * Harvest recording emits HARVEST_RECORDED; it never posts a journal.
 */
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { newId, ID_PREFIX } from "@/lib/ids";
import { withAuditTransaction, publishEventTx, recordAuditTx, type EventInput, type Tx } from "@/lib/audit";
import { stableStringify } from "@/lib/crypto";
import type { Classification } from "@/lib/constants";
import { AgriDomainError } from "./errors";
import { divideScaledIntegers, formatScaledDecimal, parseScaledDecimal } from "./numeric";
import { agricultureSyncEnvelopeSchema, createHerdSchema, recordHarvestSchema, recordLivestockEventSchema } from "./validation";
import { evaluateOfflineActionClass } from "@/lib/offline/policy";

export { AgriDomainError } from "./errors";

export type AgriActor = {
  tenantId: string;
  userId: string;
  traceId: string;
  ipAddress?: string | null;
  userAgent?: string | null;
};

function agriId(): string {
  return newId(ID_PREFIX.agri);
}

const AGRICULTURE_SECTOR_CODE = "AGRICULTURE";
const MAX_PG_INTEGER = 2_147_483_647;

function assertActorTenant(actor: AgriActor | undefined, tenantId: string) {
  if (actor && actor.tenantId !== tenantId) {
    throw new AgriDomainError("SCOPE", "Agriculture actor tenant does not match the record tenant");
  }
}

async function assertAgricultureLegalEntity(
  tenantId: string,
  legalEntityId: string,
  countryCode?: string,
  executor: Tx = db as Tx,
) {
  const [entity] = await executor
    .select({
      id: s.legalEntities.id,
      tenantId: s.legalEntities.tenantId,
      sectorCode: s.legalEntities.sectorCode,
      countryCode: s.legalEntities.countryCode,
    })
    .from(s.legalEntities)
    .where(eq(s.legalEntities.id, legalEntityId))
    .limit(1);
  if (!entity) throw new AgriDomainError("NOT_FOUND", "Legal entity not found");
  if (entity.tenantId !== tenantId) {
    throw new AgriDomainError("SCOPE", "Legal entity is outside the principal tenant");
  }
  if (entity.sectorCode !== AGRICULTURE_SECTOR_CODE) {
    throw new AgriDomainError("SCOPE", "Agriculture OS writes require an agriculture legal entity");
  }
  if (countryCode && entity.countryCode && countryCode !== entity.countryCode) {
    throw new AgriDomainError("SCOPE", "Country is outside the legal entity jurisdiction");
  }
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

export interface CreateFarmInput {
  tenantId: string;
  legalEntityId: string;
  code: string;
  name: string;
  countryCode: string;
  region?: string;
  totalAreaHa?: string;
  arableAreaHa?: string;
  soilType?: string;
  waterSource?: string;
  gpsLatitude?: string;
  gpsLongitude?: string;
  timezone?: string;
  classification?: string;
  notes?: string;
}

export interface CreateFieldInput {
  tenantId: string;
  farmId: string;
  code: string;
  name: string;
  areaHa: string;
  soilType?: string;
  irrigationType?: string;
  gpsLatitude?: string;
  gpsLongitude?: string;
}

export interface CreateCropCycleInput {
  tenantId: string;
  fieldId: string;
  cropTypeId?: string;
  cropType?: string;
  code: string;
  season: string;
  plantingDate: string;
  expectedHarvestDate?: string;
  seedQuantityKg?: string;
  expectedYieldKg?: string;
  variety?: string;
}

export interface RecordHarvestInput {
  tenantId: string;
  cropCycleId: string;
  code: string;
  harvestDate: string;
  quantityKg: string;
  qualityGrade?: string;
  moistureContent?: string;
  harvestedBy?: string;
  storageLocation?: string;
  notes?: string;
  unit?: string;
  batchCode?: string;
}

export interface RecordLivestockEventInput {
  tenantId: string;
  herdId: string;
  eventType: "BIRTH" | "DEATH" | "PURCHASE" | "SALE" | "VACCINATION" | "TREATMENT" | "TRANSFER";
  eventDate: string;
  headCount: number;
  description?: string;
  performedBy?: string;
  cost?: string;
  notes?: string;
}

export interface CreateHerdInput {
  tenantId: string;
  farmId: string;
  livestockTypeId?: string;
  species?: string;
  breed?: string;
  code: string;
  name: string;
  headCount?: number;
  location?: string;
}

async function resolveCropTypeId(tenantId: string, cropTypeId?: string, cropType?: string, tx: Tx = db as Tx): Promise<string> {
  if (cropTypeId) {
    const [row] = await tx
      .select({ id: s.cropTypes.id })
      .from(s.cropTypes)
      .where(and(eq(s.cropTypes.id, cropTypeId), eq(s.cropTypes.tenantId, tenantId)))
      .limit(1);
    if (row) return row.id;
    const [byCode] = await tx
      .select({ id: s.cropTypes.id })
      .from(s.cropTypes)
      .where(and(eq(s.cropTypes.code, cropTypeId), eq(s.cropTypes.tenantId, tenantId)))
      .limit(1);
    if (byCode) return byCode.id;
  }
  const code = (cropType ?? cropTypeId ?? "").trim().toUpperCase();
  if (!code) throw new AgriDomainError("INVALID_STATE", "cropTypeId or cropType is required");
  const [existing] = await tx
    .select({ id: s.cropTypes.id })
    .from(s.cropTypes)
    .where(and(eq(s.cropTypes.tenantId, tenantId), eq(s.cropTypes.code, code)))
    .limit(1);
  if (existing) return existing.id;
  const id = agriId();
  await tx.insert(s.cropTypes).values({
    id,
    tenantId,
    code,
    name: code,
    category: "CROP",
    unitOfMeasure: "KG",
  });
  return id;
}

async function resolveLivestockTypeId(tenantId: string, livestockTypeId?: string, species?: string, breed?: string, tx: Tx = db as Tx): Promise<string> {
  if (livestockTypeId) {
    const [row] = await tx
      .select({ id: s.livestockTypes.id })
      .from(s.livestockTypes)
      .where(and(eq(s.livestockTypes.id, livestockTypeId), eq(s.livestockTypes.tenantId, tenantId)))
      .limit(1);
    if (row) return row.id;
  }
  const code = (species ?? "UNSPECIFIED").trim().toUpperCase();
  const [existing] = await tx
    .select({ id: s.livestockTypes.id })
    .from(s.livestockTypes)
    .where(and(eq(s.livestockTypes.tenantId, tenantId), eq(s.livestockTypes.code, code)))
    .limit(1);
  if (existing) return existing.id;
  const id = agriId();
  await tx.insert(s.livestockTypes).values({
    id,
    tenantId,
    code,
    name: species ?? code,
    species: species ?? code,
    breed: breed ?? null,
    purpose: "MIXED",
  });
  return id;
}

export async function createFarm(input: CreateFarmInput, actor?: AgriActor) {
  assertActorTenant(actor, input.tenantId);
  const id = agriId();
  const values = {
    id,
    tenantId: input.tenantId,
    legalEntityId: input.legalEntityId,
    code: input.code,
    name: input.name,
    countryCode: input.countryCode,
    region: input.region,
    totalAreaHa: input.totalAreaHa,
    arableAreaHa: input.arableAreaHa,
    soilType: input.soilType,
    waterSource: input.waterSource,
    gpsLatitude: input.gpsLatitude,
    gpsLongitude: input.gpsLongitude,
    timezone: input.timezone ?? "Africa/Dar_es_Salaam",
    classification: input.classification ?? "INTERNAL",
    notes: input.notes,
    status: "ACTIVE",
  };
  const write = async (tx: Tx) => {
    await assertAgricultureLegalEntity(input.tenantId, input.legalEntityId, input.countryCode, tx);
    await tx.insert(s.farms).values(values);
    return { id };
  };
  if (!actor) return db.transaction((rawTx) => write(rawTx as unknown as Tx));
  return withAuditTransaction(write, () => auditBase(actor, "agriculture.farms.create", "AGRICULTURE_FARM", id, { code: input.code, name: input.name }));
}

export async function getFarm(farmId: string, tenantId: string) {
  const [farm] = await db.select().from(s.farms).where(and(eq(s.farms.id, farmId), eq(s.farms.tenantId, tenantId)));
  return farm ?? null;
}

export async function listFarms(tenantId: string) {
  return db.select().from(s.farms).where(eq(s.farms.tenantId, tenantId));
}

export async function createField(input: CreateFieldInput, actor?: AgriActor) {
  assertActorTenant(actor, input.tenantId);
  const id = agriId();
  const write = async (tx: Tx) => {
    const [farm] = await tx
      .select({ id: s.farms.id })
      .from(s.farms)
      .where(and(eq(s.farms.id, input.farmId), eq(s.farms.tenantId, input.tenantId)))
      .limit(1);
    if (!farm) throw new AgriDomainError("NOT_FOUND", "Farm not found");
    await tx.insert(s.fields).values({
      id,
      tenantId: input.tenantId,
      farmId: input.farmId,
      code: input.code,
      name: input.name,
      areaHa: input.areaHa,
      soilType: input.soilType,
      irrigationType: input.irrigationType,
      gpsLatitude: input.gpsLatitude,
      gpsLongitude: input.gpsLongitude,
      status: "ACTIVE",
    });
    return { id };
  };
  if (!actor) return db.transaction((rawTx) => write(rawTx as unknown as Tx));
  return withAuditTransaction(write, () => auditBase(actor, "agriculture.fields.create", "AGRICULTURE_FIELD", id, { code: input.code }));
}

export async function listFields(tenantId: string, farmId?: string) {
  const conditions = [eq(s.fields.tenantId, tenantId)];
  if (farmId) conditions.push(eq(s.fields.farmId, farmId));
  return db.select().from(s.fields).where(and(...conditions));
}

export async function createCropCycle(input: CreateCropCycleInput, actor?: AgriActor) {
  assertActorTenant(actor, input.tenantId);
  const id = agriId();
  const write = async (tx: Tx) => {
    const [field] = await tx
      .select({ id: s.fields.id })
      .from(s.fields)
      .where(and(eq(s.fields.id, input.fieldId), eq(s.fields.tenantId, input.tenantId)))
      .limit(1);
    if (!field) throw new AgriDomainError("NOT_FOUND", "Field not found");
    const cropTypeId = await resolveCropTypeId(input.tenantId, input.cropTypeId, input.cropType, tx);
    await tx.insert(s.cropCycles).values({
      id,
      tenantId: input.tenantId,
      fieldId: input.fieldId,
      cropTypeId,
      code: input.code,
      season: input.season,
      plantingDate: input.plantingDate,
      expectedHarvestDate: input.expectedHarvestDate,
      seedQuantityKg: input.seedQuantityKg,
      expectedYieldKg: input.expectedYieldKg,
      variety: input.variety,
      status: "PLANTED",
    });
    return { id, cropTypeId };
  };
  if (!actor) return db.transaction((rawTx) => write(rawTx as unknown as Tx));
  return withAuditTransaction(write, (result) =>
    auditBase(actor, "agriculture.cropCycles.create", "AGRICULTURE_CROP_CYCLE", id, { code: input.code, cropTypeId: result.cropTypeId }),
  );
}

export async function getCropCycle(cycleId: string, tenantId: string) {
  const [cycle] = await db
    .select()
    .from(s.cropCycles)
    .where(and(eq(s.cropCycles.id, cycleId), eq(s.cropCycles.tenantId, tenantId)));
  return cycle ?? null;
}

export async function listCropCycles(tenantId: string, status?: string) {
  const conditions = [eq(s.cropCycles.tenantId, tenantId)];
  if (status) conditions.push(eq(s.cropCycles.status, status));
  return db.select().from(s.cropCycles).where(and(...conditions));
}

export async function listHarvests(tenantId: string, cropCycleId?: string) {
  const conditions = [eq(s.harvests.tenantId, tenantId)];
  if (cropCycleId) conditions.push(eq(s.harvests.cropCycleId, cropCycleId));
  return db.select().from(s.harvests).where(and(...conditions));
}

async function recordHarvestInTransaction(tx: Tx, input: RecordHarvestInput, actor?: AgriActor) {
  assertActorTenant(actor, input.tenantId);
  const parsed = recordHarvestSchema.safeParse({
    cropCycleId: input.cropCycleId,
    code: input.code,
    harvestDate: input.harvestDate,
    quantityKg: input.quantityKg,
    qualityGrade: input.qualityGrade,
    moistureContent: input.moistureContent,
    harvestedBy: input.harvestedBy,
    storageLocation: input.storageLocation,
    notes: input.notes,
    unit: input.unit,
    batchCode: input.batchCode,
  });
  if (!parsed.success) {
    throw new AgriDomainError("INVALID_STATE", "Invalid harvest input", {
      issues: parsed.error.issues.map(({ code, path, message }) => ({ code, path, message })),
    });
  }
  const harvestInput = parsed.data;
  const [cycle] = await tx
    .select()
    .from(s.cropCycles)
    .where(and(eq(s.cropCycles.id, harvestInput.cropCycleId), eq(s.cropCycles.tenantId, input.tenantId)))
    .for("update")
    .limit(1);
  if (!cycle) throw new AgriDomainError("NOT_FOUND", "Crop cycle not found");

  const [field] = await tx
    .select()
    .from(s.fields)
    .where(and(eq(s.fields.id, cycle.fieldId), eq(s.fields.tenantId, input.tenantId)))
    .limit(1);
  const [farm] = field
    ? await tx
        .select()
        .from(s.farms)
        .where(and(eq(s.farms.id, field.farmId), eq(s.farms.tenantId, input.tenantId)))
        .limit(1)
    : [];
  if (!field || !farm) throw new AgriDomainError("NOT_FOUND", "Crop cycle field not found");

  const id = agriId();
  const quantityUnits = parseScaledDecimal(harvestInput.quantityKg, 12, 2);
  const areaUnits = field.areaHa ? parseScaledDecimal(field.areaHa, 12, 2) : null;
  const kgPerHaUnits = quantityUnits !== null && areaUnits !== null && areaUnits > BigInt(0)
    ? divideScaledIntegers(quantityUnits, areaUnits, 4)
    : null;

  await tx.insert(s.harvests).values({
    id,
    tenantId: input.tenantId,
    cropCycleId: harvestInput.cropCycleId,
    code: harvestInput.code,
    harvestDate: harvestInput.harvestDate,
    quantityKg: harvestInput.quantityKg,
    qualityGrade: harvestInput.qualityGrade,
    moistureContent: harvestInput.moistureContent,
    harvestedBy: harvestInput.harvestedBy,
    storageLocation: harvestInput.storageLocation,
    notes: harvestInput.notes,
    unit: harvestInput.unit ?? "KG",
    batchCode: harvestInput.batchCode,
  });

  const [currentYield] = await tx
    .select({ total: sql<string>`COALESCE(SUM(CAST(quantity_kg AS NUMERIC)), 0)` })
    .from(s.harvests)
    .where(and(eq(s.harvests.cropCycleId, harvestInput.cropCycleId), eq(s.harvests.tenantId, input.tenantId)));

  await tx
    .update(s.cropCycles)
    .set({
      actualYieldKg: currentYield.total,
      actualHarvestDate: harvestInput.harvestDate,
      status: "HARVESTING",
    })
    .where(and(eq(s.cropCycles.id, harvestInput.cropCycleId), eq(s.cropCycles.tenantId, input.tenantId)));

  await tx.insert(s.yieldRecords).values({
    id: agriId(),
    tenantId: input.tenantId,
    cropCycleId: harvestInput.cropCycleId,
    harvestId: id,
    period: harvestInput.harvestDate.slice(0, 7),
    qtyKg: harvestInput.quantityKg,
    areaHa: field.areaHa,
    kgPerHa: kgPerHaUnits === null ? null : formatScaledDecimal(kgPerHaUnits, 4),
    basis: "DERIVED",
  });

  const result = { id, journalsPosted: false as const, financeHandoff: "NONE" as const };
  if (actor) {
    await recordAuditTx(tx, auditBase(actor, "agriculture.harvests.record", "AGRICULTURE_HARVEST", id, {
      code: harvestInput.code,
      quantityKg: harvestInput.quantityKg,
      journalsPosted: false,
    }));
    const event: EventInput = {
      type: "HARVEST_RECORDED",
      source: "beyu-os/agriculture",
      domain: "AGRICULTURE",
      operation: "RECORD_HARVEST",
      destinationDomain: null,
      tenantId: input.tenantId,
      legalEntityId: farm.legalEntityId,
      subjectType: "AGRICULTURE_HARVEST",
      subjectId: id,
      actorUserId: actor.userId,
      actorType: "HUMAN",
      classification: "INTERNAL" as Classification,
      payload: {
        cropCycleId: harvestInput.cropCycleId,
        code: harvestInput.code,
        harvestDate: harvestInput.harvestDate,
        quantityKg: harvestInput.quantityKg,
        unit: harvestInput.unit ?? "KG",
        journalsPosted: false,
      },
      traceId: actor.traceId,
      correlationId: actor.traceId,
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
    await publishEventTx(tx, event);
  }
  return result;
}

export async function recordHarvest(input: RecordHarvestInput, actor?: AgriActor) {
  return db.transaction((rawTx) => recordHarvestInTransaction(rawTx as unknown as Tx, input, actor));
}

export async function createHerd(input: CreateHerdInput, actor?: AgriActor) {
  assertActorTenant(actor, input.tenantId);
  const parsed = createHerdSchema.safeParse({
    farmId: input.farmId,
    livestockTypeId: input.livestockTypeId,
    species: input.species,
    breed: input.breed,
    code: input.code,
    name: input.name,
    headCount: input.headCount,
    location: input.location,
  });
  if (!parsed.success) {
    throw new AgriDomainError("INVALID_STATE", "Invalid livestock herd input", {
      issues: parsed.error.issues.map(({ code, path, message }) => ({ code, path, message })),
    });
  }
  const herdInput = parsed.data;
  const headCount = herdInput.headCount ?? 0;
  const id = agriId();
  const write = async (tx: Tx) => {
    const [farm] = await tx
      .select({ id: s.farms.id })
      .from(s.farms)
      .where(and(eq(s.farms.id, herdInput.farmId), eq(s.farms.tenantId, input.tenantId)))
      .limit(1);
    if (!farm) throw new AgriDomainError("NOT_FOUND", "Farm not found");
    const livestockTypeId = await resolveLivestockTypeId(input.tenantId, herdInput.livestockTypeId, herdInput.species, herdInput.breed, tx);
    await tx.insert(s.livestockHerds).values({
      id,
      tenantId: input.tenantId,
      farmId: herdInput.farmId,
      livestockTypeId,
      code: herdInput.code,
      name: herdInput.name,
      headCount,
      location: herdInput.location,
      status: "ACTIVE",
    });
    return { id, livestockTypeId };
  };
  if (!actor) return db.transaction((rawTx) => write(rawTx as unknown as Tx));
  return withAuditTransaction(write, () => auditBase(actor, "agriculture.livestock.create", "AGRICULTURE_LIVESTOCK_HERD", id, { code: herdInput.code }));
}

export async function recordLivestockEvent(input: RecordLivestockEventInput, actor?: AgriActor) {
  assertActorTenant(actor, input.tenantId);
  const parsed = recordLivestockEventSchema.safeParse({
    herdId: input.herdId,
    eventType: input.eventType,
    eventDate: input.eventDate,
    headCount: input.headCount,
    description: input.description,
    performedBy: input.performedBy,
    cost: input.cost,
    notes: input.notes,
  });
  if (!parsed.success) {
    throw new AgriDomainError("INVALID_STATE", "Invalid livestock event input", {
      issues: parsed.error.issues.map(({ code, path, message }) => ({ code, path, message })),
    });
  }
  const eventInput = parsed.data;

  const countDelta = (() => {
    switch (eventInput.eventType) {
      case "BIRTH":
      case "PURCHASE":
        return eventInput.headCount;
      case "DEATH":
      case "SALE":
        return -eventInput.headCount;
      case "VACCINATION":
      case "TREATMENT":
        return 0;
      case "TRANSFER":
        throw new AgriDomainError(
          "INVALID_STATE",
          "Transfer direction is not modeled; herd counts were not changed",
        );
    }
  })();

  const id = agriId();
  const write = async (tx: Tx) => {
    const [herd] = await tx
      .select({ id: s.livestockHerds.id })
      .from(s.livestockHerds)
      .where(and(eq(s.livestockHerds.id, eventInput.herdId), eq(s.livestockHerds.tenantId, input.tenantId)))
      .for("update")
      .limit(1);
    if (!herd) throw new AgriDomainError("NOT_FOUND", "Livestock herd not found");

    await tx.insert(s.livestockEvents).values({
      id,
      tenantId: input.tenantId,
      herdId: eventInput.herdId,
      eventType: eventInput.eventType,
      eventDate: eventInput.eventDate,
      headCount: eventInput.headCount,
      description: eventInput.description,
      performedBy: eventInput.performedBy,
      cost: eventInput.cost,
      notes: eventInput.notes,
    });

    const [updated] = await tx
      .update(s.livestockHerds)
      .set({
        headCount: sql`${s.livestockHerds.headCount} + ${countDelta}`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(s.livestockHerds.id, eventInput.herdId),
          eq(s.livestockHerds.tenantId, input.tenantId),
          sql`${s.livestockHerds.headCount}::bigint + ${countDelta} BETWEEN 0 AND ${MAX_PG_INTEGER}`,
        ),
      )
      .returning({ headCount: s.livestockHerds.headCount });

    if (!updated) throw new AgriDomainError("INVALID_STATE", "Event would put herd head count outside the supported range");
    return { id, newHeadCount: updated.headCount };
  };

  const audit = (result: { id: string; newHeadCount: number }) =>
    auditBase(actor!, "agriculture.livestock.events.record", "AGRICULTURE_LIVESTOCK_EVENT", result.id, {
      eventType: eventInput.eventType,
      countDelta,
      newHeadCount: result.newHeadCount,
    });

  if (!actor) return db.transaction((rawTx) => write(rawTx as unknown as Tx));
  return withAuditTransaction(write, audit);
}

export async function getHerd(herdId: string, tenantId: string) {
  const [herd] = await db
    .select()
    .from(s.livestockHerds)
    .where(and(eq(s.livestockHerds.id, herdId), eq(s.livestockHerds.tenantId, tenantId)));
  return herd ?? null;
}

export async function listHerds(tenantId: string, farmId?: string) {
  const conditions = [eq(s.livestockHerds.tenantId, tenantId)];
  if (farmId) conditions.push(eq(s.livestockHerds.farmId, farmId));
  return db.select().from(s.livestockHerds).where(and(...conditions));
}

export async function listByTenant<T extends { tenantId: unknown }>(table: { tenantId: T["tenantId"] } & object, tenantId: string) {
  return db.select().from(table as never).where(eq((table as { tenantId: typeof s.farms.tenantId }).tenantId, tenantId));
}

function coerceAgriValues(values: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...values };
  for (const [key, value] of Object.entries(out)) {
    if (typeof value !== "string") continue;
    if (
      key.endsWith("At") ||
      key === "capturedAt" ||
      key === "sampledAt" ||
      key === "measuredAt" ||
      key === "observedAt" ||
      key === "startedAt" ||
      key === "endedAt" ||
      key === "movedAt" ||
      key === "clientOccurredAt"
    ) {
      out[key] = new Date(value);
    }
  }
  return out;
}

export async function insertAgriRow(
  table: unknown,
  values: Record<string, unknown>,
  actor: AgriActor,
  action: string,
  objectType: string,
) {
  const id = typeof values.id === "string" ? values.id : agriId();
  const row = coerceAgriValues({ ...values, id, tenantId: actor.tenantId });
  return withAuditTransaction(
    async (tx) => {
      if (typeof values.legalEntityId === "string") {
        await assertAgricultureLegalEntity(
          actor.tenantId,
          values.legalEntityId,
          typeof values.countryCode === "string" ? values.countryCode : undefined,
          tx,
        );
      }
      await tx.insert(table as typeof s.farms).values(row as never);
      return { id };
    },
    () => auditBase(actor, action, objectType, id, row),
  );
}

export async function createCapitalCase(
  input: {
    tenantId: string;
    legalEntityId?: string;
    farmId?: string;
    code: string;
    title: string;
    amount: string;
    currency?: string;
    notes?: string;
  },
  actor?: AgriActor,
) {
  assertActorTenant(actor, input.tenantId);
  const id = agriId();
  const write = async (tx: Tx) => {
    if (input.legalEntityId) {
      await assertAgricultureLegalEntity(input.tenantId, input.legalEntityId, undefined, tx);
    }
    if (input.farmId) {
      const [farm] = await tx
        .select({ legalEntityId: s.farms.legalEntityId })
        .from(s.farms)
        .where(and(eq(s.farms.id, input.farmId), eq(s.farms.tenantId, input.tenantId)))
        .limit(1);
      if (!farm) throw new AgriDomainError("NOT_FOUND", "Farm not found");
      if (input.legalEntityId && farm.legalEntityId !== input.legalEntityId) {
        throw new AgriDomainError("SCOPE", "Capital case farm and legal entity must belong to the same Agriculture scope");
      }
    }
    await tx.insert(s.capitalCases).values({
      id,
      tenantId: input.tenantId,
      legalEntityId: input.legalEntityId,
      farmId: input.farmId,
      code: input.code,
      title: input.title,
      amount: input.amount,
      currency: input.currency ?? "USD",
      status: "SUBMITTED",
      financeHandoff: "SUBMITTED_PENDING_FINANCE",
      requestedBy: actor?.userId,
      notes: input.notes,
    });
    return {
      id,
      financeHandoff: "SUBMITTED_PENDING_FINANCE" as const,
      journalsPosted: false as const,
      capPosting: "LOCKED" as const,
    };
  };
  if (!actor) return db.transaction((rawTx) => write(rawTx as unknown as Tx));
  return withAuditTransaction(write, (result) =>
    auditBase(actor, "agriculture.capitalCases.submit", "AGRICULTURE_CAPITAL_CASE", result.id, {
      code: input.code,
      financeHandoff: result.financeHandoff,
      journalsPosted: false,
    }),
  );
}

function syncReplayResult(
  existing: typeof s.syncEnvelopes.$inferSelect,
  input: ReturnType<typeof agricultureSyncEnvelopeSchema.parse>,
  actor: AgriActor,
) {
  const payloadMatches = stableStringify(existing.payload) === stableStringify(input.payload);
  const matches =
    existing.operation === input.operation &&
    existing.deviceId === (input.deviceId ?? null) &&
    existing.actorUserId === actor.userId &&
    existing.clientOccurredAt.getTime() === new Date(input.clientOccurredAt).getTime() &&
    payloadMatches;
  if (!matches) {
    throw new AgriDomainError("SYNC_CONFLICT", "Envelope ID was already used with different content or actor");
  }
  if (existing.status === "REJECTED_STALE") {
    throw new AgriDomainError("INVALID_STATE", "Stale offline operation was already rejected");
  }
  if (existing.status !== "APPLIED" || existing.resultObjectType !== "AGRICULTURE_HARVEST" || !existing.resultObjectId) {
    throw new AgriDomainError(
      "SYNC_CONFLICT",
      "Envelope has no committed harvest result; manual reconciliation is required",
    );
  }
  return {
    id: existing.id,
    status: existing.status,
    replay: true as const,
    resultObjectType: existing.resultObjectType,
    resultObjectId: existing.resultObjectId,
  };
}

export async function acceptSyncEnvelope(
  input: {
    tenantId: string;
    envelopeId: string;
    deviceId?: string;
    operation: string;
    payload: Record<string, unknown>;
    clientOccurredAt: string;
  },
  actor: AgriActor,
) {
  const parsed = agricultureSyncEnvelopeSchema.safeParse(input);
  if (!parsed.success) {
    throw new AgriDomainError("INVALID_STATE", "Invalid Agriculture sync envelope", {
      issues: parsed.error.issues.map(({ code, path, message }) => ({ code, path, message })),
    });
  }
  const envelope = parsed.data;
  assertActorTenant(actor, envelope.tenantId);
  if (!actor.userId) throw new AgriDomainError("SCOPE", "Authenticated actor is required for offline sync");

  // Defence in depth: the canonical offline policy must permit this ACTION CLASS
  // before the envelope is even claimed.
  //
  // Only the class question is asked here. This domain owns its transport
  // semantics — the staleness window, the clock-skew check, idempotent replay and
  // the `REJECTED_STALE` audit row are implemented and tested below, and shadowing
  // them with a policy-level time check would replace an evidence row with an
  // exception. The policy answers the different question: may a disconnected
  // device originate this kind of action at all?
  const offlineClass = evaluateOfflineActionClass("AGRICULTURE_HARVEST_OBSERVATION");
  if (!offlineClass.allowed) {
    throw new AgriDomainError("SYNC_CONFLICT", `Offline mutation refused by policy: ${offlineClass.explanation}`, {
      verdict: offlineClass.verdict,
      actionId: offlineClass.actionId,
    });
  }

  const [existing] = await db
    .select()
    .from(s.syncEnvelopes)
    .where(and(eq(s.syncEnvelopes.tenantId, envelope.tenantId), eq(s.syncEnvelopes.envelopeId, envelope.envelopeId)))
    .limit(1);
  if (existing) return syncReplayResult(existing, envelope, actor);

  const clientOccurredAt = new Date(envelope.clientOccurredAt);
  const now = Date.now();
  const staleWindowMs = 7 * 24 * 60 * 60 * 1000;
  const maximumFutureClockSkewMs = 5 * 60 * 1000;
  if (clientOccurredAt.getTime() - now > maximumFutureClockSkewMs) {
    throw new AgriDomainError("INVALID_STATE", "Offline operation timestamp is too far in the future");
  }
  if (now - clientOccurredAt.getTime() > staleWindowMs) {
    const staleResult = await db.transaction(async (rawTx) => {
      const tx = rawTx as unknown as Tx;
      const id = agriId();
      const [claimed] = await tx
        .insert(s.syncEnvelopes)
        .values({
          id,
          tenantId: envelope.tenantId,
          envelopeId: envelope.envelopeId,
          deviceId: envelope.deviceId,
          operation: envelope.operation,
          payload: envelope.payload,
          clientOccurredAt,
          status: "REJECTED_STALE",
          conflictReason: "Operation older than 7 days",
          actorUserId: actor.userId,
        })
        .onConflictDoNothing({ target: [s.syncEnvelopes.tenantId, s.syncEnvelopes.envelopeId] })
        .returning({ id: s.syncEnvelopes.id });

      if (!claimed) {
        const [winner] = await tx
          .select()
          .from(s.syncEnvelopes)
          .where(and(eq(s.syncEnvelopes.tenantId, envelope.tenantId), eq(s.syncEnvelopes.envelopeId, envelope.envelopeId)))
          .limit(1);
        if (!winner) throw new AgriDomainError("SYNC_CONFLICT", "Stale envelope claim could not be reconciled");
        return syncReplayResult(winner, envelope, actor);
      }

      await recordAuditTx(tx, {
        ...auditBase(actor, "agriculture.sync.rejectStale", "AGRICULTURE_SYNC_ENVELOPE", id, {
          status: "REJECTED_STALE",
          reason: "Operation older than 7 days",
        }),
        outcome: "FAILURE" as const,
        reason: "Operation older than 7 days",
      });
      return null;
    });
    if (staleResult) return staleResult;
    throw new AgriDomainError("INVALID_STATE", "Stale offline operation rejected");
  }

  const envelopeId = agriId();
  return db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Tx;
    const [claimed] = await tx
      .insert(s.syncEnvelopes)
      .values({
        id: envelopeId,
        tenantId: envelope.tenantId,
        envelopeId: envelope.envelopeId,
        deviceId: envelope.deviceId,
        operation: envelope.operation,
        payload: envelope.payload,
        clientOccurredAt: new Date(envelope.clientOccurredAt),
        status: "PROCESSING",
        actorUserId: actor.userId,
      })
      .onConflictDoNothing({ target: [s.syncEnvelopes.tenantId, s.syncEnvelopes.envelopeId] })
      .returning({ id: s.syncEnvelopes.id });

    if (!claimed) {
      const [winner] = await tx
        .select()
        .from(s.syncEnvelopes)
        .where(and(eq(s.syncEnvelopes.tenantId, envelope.tenantId), eq(s.syncEnvelopes.envelopeId, envelope.envelopeId)))
        .limit(1);
      if (!winner) throw new AgriDomainError("SYNC_CONFLICT", "Envelope claim could not be reconciled");
      return syncReplayResult(winner, envelope, actor);
    }

    const harvest = await recordHarvestInTransaction(tx, { tenantId: envelope.tenantId, ...envelope.payload }, actor);
    await tx
      .update(s.syncEnvelopes)
      .set({
        status: "APPLIED",
        resultObjectType: "AGRICULTURE_HARVEST",
        resultObjectId: harvest.id,
      })
      .where(and(eq(s.syncEnvelopes.id, envelopeId), eq(s.syncEnvelopes.tenantId, envelope.tenantId)));

    return {
      id: envelopeId,
      status: "APPLIED" as const,
      replay: false as const,
      resultObjectType: "AGRICULTURE_HARVEST" as const,
      resultObjectId: harvest.id,
      journalsPosted: false as const,
      financeHandoff: "NONE" as const,
    };
  });
}

/**
 * Backward-compatible export offline entry point. Export writes have no
 * independent offline handler; this delegates to the audited harvest-only sync
 * path and therefore rejects every unregistered operation before persistence.
 */
export async function processOfflineExportOperation(
  envelope: {
    tenantId: string;
    envelopeId: string;
    deviceId?: string;
    operation: string;
    payload: Record<string, unknown>;
    clientOccurredAt: string;
  },
  actor: AgriActor,
) {
  return acceptSyncEnvelope(envelope, actor);
}

export async function runWhatIf(
  input: {
    tenantId: string;
    farmId?: string;
    title: string;
    areaHa?: number;
    yieldKgPerHa?: number;
    rainfallMm?: number;
  },
  actor?: AgriActor,
) {
  assertActorTenant(actor, input.tenantId);
  const area = input.areaHa ?? 0;
  const yld = input.yieldKgPerHa ?? 0;
  const rainfall = input.rainfallMm ?? 0;
  if (![area, yld, rainfall].every((value) => Number.isFinite(value) && value >= 0)) {
    throw new AgriDomainError("INVALID_STATE", "What-if inputs must be finite non-negative numbers");
  }
  const outlookKg = area * yld * (rainfall > 0 ? Math.min(1.2, 0.7 + rainfall / 1000) : 1);
  if (!Number.isFinite(outlookKg)) {
    throw new AgriDomainError("INVALID_STATE", "What-if result exceeds the supported numeric range");
  }
  const explanation =
    "SIMULATION only. Derived from caller-supplied area, yield-per-hectare and optional rainfall. Not a forecast, not financial truth, not a harvest.";
  const id = agriId();
  const outputs = { outlookKg, basis: "SIMULATION", journalsPosted: false };
  const write = async (tx: Tx) => {
    if (input.farmId) {
      const [farm] = await tx
        .select({ id: s.farms.id })
        .from(s.farms)
        .where(and(eq(s.farms.id, input.farmId), eq(s.farms.tenantId, input.tenantId)))
        .limit(1);
      if (!farm) throw new AgriDomainError("NOT_FOUND", "Farm not found");
    }
    await tx.insert(s.whatIfRuns).values({
      id,
      tenantId: input.tenantId,
      farmId: input.farmId,
      title: input.title,
      basis: "SIMULATION",
      inputs: { areaHa: area, yieldKgPerHa: yld, rainfallMm: rainfall },
      outputs,
      explanation,
      actorUserId: actor?.userId,
    });
    return { id, outputs, explanation, epistemicStatus: "SCENARIO" as const };
  };
  if (!actor) return db.transaction((rawTx) => write(rawTx as unknown as Tx));
  return withAuditTransaction(
    write,
    (result) => auditBase(actor, "agriculture.whatif.run", "AGRICULTURE_WHATIF_RUN", result.id, {
      basis: "SIMULATION",
      inputs: { areaHa: area, yieldKgPerHa: yld, rainfallMm: rainfall },
      outputs,
      journalsPosted: false,
    }),
  );
}

export async function agricultureDashboard(tenantId: string) {
  const [[farms], [cycles], [harvestRows], [herds], [work], [hazards], [cases]] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int` }).from(s.farms).where(eq(s.farms.tenantId, tenantId)),
    db.select({ n: sql<number>`count(*)::int` }).from(s.cropCycles).where(eq(s.cropCycles.tenantId, tenantId)),
    db.select({ n: sql<number>`count(*)::int` }).from(s.harvests).where(eq(s.harvests.tenantId, tenantId)),
    db.select({ n: sql<number>`count(*)::int` }).from(s.livestockHerds).where(eq(s.livestockHerds.tenantId, tenantId)),
    db.select({ n: sql<number>`count(*)::int` }).from(s.workOrders).where(eq(s.workOrders.tenantId, tenantId)),
    db.select({ n: sql<number>`count(*)::int` }).from(s.hazardRegister).where(eq(s.hazardRegister.tenantId, tenantId)),
    db.select({ n: sql<number>`count(*)::int` }).from(s.capitalCases).where(eq(s.capitalCases.tenantId, tenantId)),
  ]);
  return {
    farms: farms?.n ?? 0,
    cropCycles: cycles?.n ?? 0,
    harvests: harvestRows?.n ?? 0,
    herds: herds?.n ?? 0,
    workOrders: work?.n ?? 0,
    hazards: hazards?.n ?? 0,
    capitalCases: cases?.n ?? 0,
    financeBoundary: {
      journals: "FINANCE_OS_ONLY",
      capPosting: "LOCKED",
      harvestEvent: "HARVEST_RECORDED",
    },
    timezoneDefault: "Africa/Dar_es_Salaam",
    countryDefault: "TZ",
  };
}

export async function observeAgriculture(tenantId: string) {
  const dash = await agricultureDashboard(tenantId);
  return dash;
}

// Food Export capability — re-exported for API and Noelia use
export * from "./export";

export async function agricultureDashboardWithExport(tenantId: string) {
  const [base, exp] = await Promise.all([
    agricultureDashboard(tenantId),
    (async () => {
      try {
        const { exportDashboard } = await import("./export");
        return await exportDashboard(tenantId);
      } catch {
        return { totalOrders: 0, draftOrders: 0, readyForShipment: 0, activeHolds: 0, exportShipments: 0, financeBoundary: { journals: "FINANCE_OS_ONLY", capPosting: "LOCKED" } };
      }
    })(),
  ]);
  return { ...base, export: exp };
}
