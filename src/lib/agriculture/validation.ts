import { z } from "zod";
import { isIsoDateOnly, isIsoTimestamp, isPositiveScaledDecimal, parseScaledDecimal } from "./numeric";

const HarvestDateSchema = z.string().max(10).refine(isIsoDateOnly, "Expected a real ISO date (YYYY-MM-DD)");
const HarvestQuantitySchema = z
  .string()
  .max(32)
  .refine((value) => isPositiveScaledDecimal(value, 12, 2), "Quantity must be positive and exactly representable in kg");
const MoistureContentSchema = z
  .string()
  .max(16)
  .refine((value) => {
    const units = parseScaledDecimal(value, 5, 2);
    return units !== null && units <= BigInt(10000);
  }, "Moisture content must be between 0 and 100 percent with at most two decimals");
const LivestockEventCostSchema = z
  .string()
  .max(32)
  .refine((value) => parseScaledDecimal(value, 12, 2) !== null, "Cost must be an exact non-negative NUMERIC(12,2) decimal");

/** Shared by the herd API and service so direct callers cannot bypass validation. */
export const createHerdSchema = z
  .object({
    farmId: z.string().trim().min(1).max(128),
    livestockTypeId: z.string().trim().min(1).max(128).optional(),
    species: z.string().trim().min(1).max(100).optional(),
    breed: z.string().trim().max(100).optional(),
    code: z.string().trim().min(1).max(50),
    name: z.string().trim().min(1).max(200),
    headCount: z.number().int().min(0).max(2_147_483_647).optional(),
    location: z.string().max(200).optional(),
  })
  .strict();

/** Shared by the livestock event API and service so direct callers cannot bypass validation. */
export const recordLivestockEventSchema = z
  .object({
    herdId: z.string().trim().min(1).max(128),
    eventType: z.enum(["BIRTH", "DEATH", "PURCHASE", "SALE", "VACCINATION", "TREATMENT", "TRANSFER"]),
    eventDate: z.string().max(10).refine(isIsoDateOnly, "Expected a real ISO date (YYYY-MM-DD)"),
    headCount: z.number().int().positive().max(2_147_483_647),
    description: z.string().max(2000).optional(),
    performedBy: z.string().max(200).optional(),
    cost: LivestockEventCostSchema.optional(),
    notes: z.string().max(4000).optional(),
  })
  .strict();

/** Shared with the online harvest API and the supported offline replay path. */
export const recordHarvestSchema = z
  .object({
    cropCycleId: z.string().trim().min(1).max(128),
    code: z.string().trim().min(1).max(50),
    harvestDate: HarvestDateSchema,
    quantityKg: HarvestQuantitySchema,
    qualityGrade: z.enum(["A", "B", "C", "REJECTED"]).optional(),
    moistureContent: MoistureContentSchema.optional(),
    harvestedBy: z.string().max(200).optional(),
    storageLocation: z.string().max(200).optional(),
    notes: z.string().max(4000).optional(),
    unit: z.literal("KG").optional(),
    batchCode: z.string().max(100).optional(),
  })
  .strict();

/**
 * Only operations with a server-side, audited consumer may enter the offline
 * queue. Adding another operation requires a domain handler and tests here.
 */
export const agricultureSyncRequestSchema = z
  .object({
    envelopeId: z.string().trim().regex(/^[A-Za-z0-9_-]{8,128}$/),
    deviceId: z.string().trim().min(1).max(200).optional(),
    operation: z.literal("RECORD_HARVEST"),
    payload: recordHarvestSchema,
    clientOccurredAt: z.string().max(35).refine(isIsoTimestamp, "Expected an ISO-8601 timestamp with an explicit timezone"),
  })
  .strict();

export const agricultureSyncEnvelopeSchema = agricultureSyncRequestSchema.extend({
  tenantId: z.string().trim().min(1).max(128),
});

export type RecordHarvestPayload = z.infer<typeof recordHarvestSchema>;
export type AgricultureSyncRequest = z.infer<typeof agricultureSyncRequestSchema>;
export type AgricultureSyncEnvelope = z.infer<typeof agricultureSyncEnvelopeSchema>;
