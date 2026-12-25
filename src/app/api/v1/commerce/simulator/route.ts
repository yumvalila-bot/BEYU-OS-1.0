import { z } from "zod";
import { guarded, apiOk, apiError } from "@/lib/api";
import { DATA_HARAKA_ILLUSTRATIVE_SCENARIO, simulateCommerceScenario } from "@/lib/commerce/simulator";

const scenarioSchema = z.object({
  scenarioName: z.string().min(2).max(160).optional(),
  currency: z.string().length(3).optional(),
  agentsCount: z.number().int().min(0).max(100_000),
  dailyOrdersPerAgent: z.number().int().min(0).max(10_000),
  daysPerPeriod: z.number().int().min(1).max(366),
  averageUnitPriceMinor: z.string().regex(/^\d+$/),
  averageWholesaleCostMinor: z.string().regex(/^\d+$/),
  averageCommissionPerOrderMinor: z.string().regex(/^\d+$/),
  paymentFeeBps: z.number().int().min(0).max(10_000),
  refundRateBps: z.number().int().min(0).max(10_000),
  failureRateBps: z.number().int().min(0).max(10_000),
  fixedOperatingCostMinor: z.string().regex(/^\d+$/),
  taxEstimateBpsOnProfit: z.number().int().min(0).max(10_000).optional(),
  targetProfitMinor: z.string().regex(/^\d+$/),
});

export async function GET(request: Request) {
  return guarded(
    request,
    { permission: "commerce:read", action: "COMMERCE_SIMULATOR_DEFAULT", classification: "INTERNAL" },
    async (ctx) => {
      const result = simulateCommerceScenario(DATA_HARAKA_ILLUSTRATIVE_SCENARIO);
      return apiOk({ simulation: result }, ctx.traceId, 200, ctx.correlationId);
    },
  );
}

export async function POST(request: Request) {
  return guarded(
    request,
    { permission: "commerce:read", action: "COMMERCE_SIMULATOR_RUN", classification: "INTERNAL" },
    async (ctx) => {
      const body = scenarioSchema.safeParse(await request.json());
      if (!body.success) return apiError("VALIDATION_FAILED", "Invalid scenario input", 422, ctx.traceId, body.error.flatten());
      const d = body.data;
      const simulation = simulateCommerceScenario({
        scenarioName: d.scenarioName ?? "Custom Commerce Scenario (SIMULATED)",
        currency: d.currency ?? "TZS",
        agentsCount: d.agentsCount,
        dailyOrdersPerAgent: d.dailyOrdersPerAgent,
        daysPerPeriod: d.daysPerPeriod,
        averageUnitPriceMinor: BigInt(d.averageUnitPriceMinor),
        averageWholesaleCostMinor: BigInt(d.averageWholesaleCostMinor),
        averageCommissionPerOrderMinor: BigInt(d.averageCommissionPerOrderMinor),
        paymentFeeBps: d.paymentFeeBps,
        refundRateBps: d.refundRateBps,
        failureRateBps: d.failureRateBps,
        fixedOperatingCostMinor: BigInt(d.fixedOperatingCostMinor),
        taxEstimateBpsOnProfit: d.taxEstimateBpsOnProfit ?? 0,
        targetProfitMinor: BigInt(d.targetProfitMinor),
      });
      return apiOk({ simulation }, ctx.traceId, 200, ctx.correlationId);
    },
  );
}
