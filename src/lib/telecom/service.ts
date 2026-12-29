/**
 * Telecom Fulfilment Adapter transactional service layer.
 *
 * Enforces:
 *   - Real fulfilment disabled by default (`realFulfilmentEnabled: false`).
 *   - Mock providers can NEVER be marked VERIFIED or run real fulfilment.
 *   - Policy engine evaluation recorded before every submission.
 *   - Idempotency key + partial unique active-order guard prevent duplicate delivery.
 *   - Ambiguous timeouts (`TIMEOUT_AMBIGUOUS`) route straight to `MANUAL_REVIEW`
 *     and NEVER blindly retry.
 */
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  commerceOrders,
  commerceProducts,
  commerceTelecomBundleSpecs,
  telecomFulfilmentRequests,
  telecomOperatorPolicies,
  telecomProviders,
} from "@/db/schema";
import { recordAuditTx, type Tx } from "@/lib/audit";
import { ID_PREFIX, newId } from "@/lib/ids";
import { raiseCommerceAlertTx, transitionOrderLifecycle, type ActorContext } from "@/lib/commerce/service";
import {
  getTelecomAdapter,
  TELECOM_PROVIDER_CATALOGUE,
  type TelecomProviderCode,
} from "./adapter";
import {
  evaluateOperatorPolicies,
  type PolicyApprovalStatus,
  type PolicyScope,
} from "./policy-engine";

export async function ensureTelecomProviderCatalogue(ctx: ActorContext, countryCode = "TZ") {
  return db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Tx;
    const inserted = [];
    for (const descItem of TELECOM_PROVIDER_CATALOGUE) {
      const existing = await tx
        .select({ id: telecomProviders.id })
        .from(telecomProviders)
        .where(
          and(
            eq(telecomProviders.tenantId, ctx.tenantId),
            eq(telecomProviders.providerCode, descItem.providerCode),
          ),
        )
        .limit(1);
      if (existing[0]) continue;
      const [row] = await tx
        .insert(telecomProviders)
        .values({
          id: newId(ID_PREFIX.telecomProvider),
          tenantId: ctx.tenantId,
          countryCode,
          providerCode: descItem.providerCode,
          displayName: descItem.displayName,
          integrationState: descItem.defaultState,
          isMock: descItem.isMock,
          realFulfilmentEnabled: false,
          contractStatus: "NONE",
          licensingAssessmentStatus: "PENDING_LEGAL_ASSESSMENT",
          credentialEnvRef: descItem.credentialEnvRef,
          capabilities: [...descItem.supportedCapabilities],
          createdBy: ctx.userId,
        })
        .returning();
      inserted.push(row);
    }
    return inserted;
  });
}

export async function recordOperatorPolicy(
  ctx: ActorContext,
  input: {
    countryCode: string;
    operatorCode: "VODACOM_TZ" | "AIRTEL_TZ" | "YAS_TZ" | "HALOTEL_TZ" | "AGGREGATOR_TZ" | "ALL_OPERATORS_EXAMPLE";
    ruleCode: string;
    ruleName: string;
    ruleValue: Record<string, unknown>;
    policyScope: PolicyScope;
    sourceCitation: string;
    effectiveFrom: string;
    effectiveTo?: string | null;
  },
) {
  return db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Tx;
    const id = newId(ID_PREFIX.telecomOperatorPolicy);
    const [row] = await tx
      .insert(telecomOperatorPolicies)
      .values({
        id,
        tenantId: ctx.tenantId,
        countryCode: input.countryCode.toUpperCase(),
        operatorCode: input.operatorCode,
        ruleCode: input.ruleCode.toUpperCase(),
        ruleName: input.ruleName,
        ruleValue: input.ruleValue,
        policyScope: input.policyScope,
        sourceCitation: input.sourceCitation,
        effectiveFrom: input.effectiveFrom,
        effectiveTo: input.effectiveTo ?? null,
        approvalStatus: input.policyScope === "CONSUMER_EXAMPLE" ? "UNVERIFIED_EXAMPLE" : "PENDING_REVIEW",
        createdBy: ctx.userId,
      })
      .returning();
    await recordAuditTx(tx, {
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: "TELECOM_POLICY_RECORDED",
      objectType: "telecom_operator_policies",
      objectId: id,
      newValue: { operatorCode: row.operatorCode, ruleCode: row.ruleCode, policyScope: row.policyScope },
    });
    return row;
  });
}

function bundleToMb(value: string, unit: string): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return 1;
  if (unit === "GB") return Math.round(numeric * 1024);
  return Math.round(numeric);
}

/**
 * Execute a governed telecom bundle fulfilment request for a PAYMENT_VERIFIED order.
 * Re-checks:
 *   1. Idempotency key & active fulfilment guard
 *   2. Order paymentStatus === 'VERIFIED'
 *   3. Provider real-fulfilment gate (simulation only unless DB gate is satisfied)
 *   4. Operator policy engine rules
 */
export async function executeTelecomFulfilment(
  ctx: ActorContext,
  input: {
    orderId: string;
    providerCode: TelecomProviderCode;
    idempotencyKey: string;
    simulateOutcome?: "SUCCEEDED" | "FAILED" | "TIMEOUT_AMBIGUOUS" | "DEGRADED";
  },
) {
  const precheck = await db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Tx;
    const dup = await tx
      .select()
      .from(telecomFulfilmentRequests)
      .where(and(eq(telecomFulfilmentRequests.tenantId, ctx.tenantId), eq(telecomFulfilmentRequests.idempotencyKey, input.idempotencyKey)))
      .limit(1);
    if (dup[0]) {
      return { kind: "REPLAY" as const, request: dup[0] };
    }

    const [order] = await tx
      .select()
      .from(commerceOrders)
      .where(and(eq(commerceOrders.tenantId, ctx.tenantId), eq(commerceOrders.id, input.orderId)))
      .limit(1);
    if (!order) throw new Error("Order not found");
    if (order.paymentStatus !== "VERIFIED") {
      throw new Error(`Fulfilment blocked: order payment status is ${order.paymentStatus}, expected VERIFIED`);
    }

    const [provider] = await tx
      .select()
      .from(telecomProviders)
      .where(and(eq(telecomProviders.tenantId, ctx.tenantId), eq(telecomProviders.providerCode, input.providerCode)))
      .limit(1);
    if (!provider) throw new Error(`Telecom provider ${input.providerCode} is not registered for this tenant`);

    if (!provider.isMock && !provider.realFulfilmentEnabled) {
      throw new Error(`Real fulfilment via ${provider.providerCode} is DISABLED pending contract, licensing approval, credentials, and human activation`);
    }

    const [product] = await tx
      .select()
      .from(commerceProducts)
      .where(and(eq(commerceProducts.tenantId, ctx.tenantId), eq(commerceProducts.id, order.productId)))
      .limit(1);
    if (!product) throw new Error("Product not found");

    const [spec] = await tx
      .select()
      .from(commerceTelecomBundleSpecs)
      .where(and(eq(commerceTelecomBundleSpecs.tenantId, ctx.tenantId), eq(commerceTelecomBundleSpecs.productId, product.id)))
      .limit(1);

    const operatorCode = spec?.operatorCode ?? (provider.providerCode === "MOCK_TELECOM_SANDBOX" ? "VODACOM_TZ" : provider.providerCode);
    const bundleSizeMb = spec ? bundleToMb(spec.bundleSizeValue, spec.bundleUnit) * order.quantity : 1024 * order.quantity;

    const rules = await tx
      .select()
      .from(telecomOperatorPolicies)
      .where(eq(telecomOperatorPolicies.tenantId, ctx.tenantId));

    const [dailyUsage] = await tx
      .select({
        totalMb: sql<number>`coalesce(sum(${telecomFulfilmentRequests.bundleSizeMb}), 0)::int`,
        cnt: sql<number>`count(*)::int`,
      })
      .from(telecomFulfilmentRequests)
      .where(
        and(
          eq(telecomFulfilmentRequests.tenantId, ctx.tenantId),
          eq(telecomFulfilmentRequests.msisdnHash, order.recipientMsisdnHash),
          sql`${telecomFulfilmentRequests.createdAt} >= date_trunc('day', now())`,
          sql`${telecomFulfilmentRequests.status} IN ('PENDING','SUBMITTED','PROCESSING','SUCCEEDED','TIMEOUT_AMBIGUOUS','MANUAL_REVIEW')`,
        ),
      );

    const policyReport = evaluateOperatorPolicies(
      rules.map((r) => ({
        id: r.id,
        operatorCode: r.operatorCode,
        ruleCode: r.ruleCode,
        ruleName: r.ruleName,
        ruleValue: r.ruleValue,
        policyScope: r.policyScope as PolicyScope,
        sourceCitation: r.sourceCitation,
        effectiveFrom: r.effectiveFrom,
        effectiveTo: r.effectiveTo,
        approvalStatus: r.approvalStatus as PolicyApprovalStatus,
      })),
      {
        operatorCode,
        asOfDate: new Date().toISOString().slice(0, 10),
        bundleSizeMb,
        dailyMbUsedForRecipient: dailyUsage?.totalMb ?? 0,
        dailyOrdersForRecipient: dailyUsage?.cnt ?? 0,
        isAuthorizedCommercialAgreement: provider.contractStatus === "VERIFIED",
      },
    );

    const reqId = newId(ID_PREFIX.telecomFulfilmentRequest);
    const [requestRow] = await tx
      .insert(telecomFulfilmentRequests)
      .values({
        id: reqId,
        tenantId: ctx.tenantId,
        legalEntityId: order.legalEntityId,
        orderId: order.id,
        providerId: provider.id,
        productId: product.id,
        operatorCode,
        idempotencyKey: input.idempotencyKey,
        msisdnMasked: order.recipientMsisdnMasked,
        msisdnHash: order.recipientMsisdnHash,
        bundleSizeMb,
        status: policyReport.allowed ? "PROCESSING" : "POLICY_BLOCKED",
        policyEvaluation: policyReport as unknown as Record<string, unknown>,
        attemptCount: policyReport.allowed ? 1 : 0,
        isSimulated: provider.isMock,
        submittedAt: policyReport.allowed ? new Date() : null,
      })
      .returning();

    if (!policyReport.allowed) {
      await recordAuditTx(tx, {
        tenantId: ctx.tenantId,
        actorUserId: ctx.userId,
        action: "TELECOM_FULFILMENT_POLICY_BLOCKED",
        objectType: "telecom_fulfilment_requests",
        objectId: reqId,
        outcome: "DENIED",
        reason: policyReport.blockingReasons.join("; "),
      });
      return { kind: "BLOCKED" as const, request: requestRow, policyReport };
    }

    return {
      kind: "READY" as const,
      request: requestRow,
      order,
      provider,
      operatorCode,
      supplierSkuRef: spec?.supplierSkuRef ?? null,
      bundleSizeMb,
      policyReport,
    };
  });

  if (precheck.kind === "REPLAY") {
    return { request: precheck.request, idempotentReplay: true };
  }
  if (precheck.kind === "BLOCKED") {
    await transitionOrderLifecycle(ctx, {
      orderId: input.orderId,
      axis: "FULFILMENT",
      toStatus: "MANUAL_REVIEW",
      reason: `Policy blocked: ${precheck.policyReport.blockingReasons.join("; ")}`,
    });
    return { request: precheck.request, idempotentReplay: false, blocked: true };
  }

  // Move order into FULFILMENT_PENDING -> FULFILMENT_PROCESSING before invoking adapter.
  await transitionOrderLifecycle(ctx, {
    orderId: precheck.order.id,
    axis: "FULFILMENT",
    toStatus: "PENDING",
    reason: `Queued for ${precheck.provider.providerCode}`,
  });
  await transitionOrderLifecycle(ctx, {
    orderId: precheck.order.id,
    axis: "FULFILMENT",
    toStatus: "PROCESSING",
    reason: `Submitting to ${precheck.provider.providerCode}`,
  });

  const adapter = getTelecomAdapter(precheck.provider.providerCode as TelecomProviderCode);
  const result = await adapter.fulfilBundle({
    idempotencyKey: input.idempotencyKey,
    orderId: precheck.order.id,
    operatorCode: precheck.operatorCode,
    supplierSkuRef: precheck.supplierSkuRef,
    bundleSizeMb: precheck.bundleSizeMb,
    msisdnMasked: precheck.order.recipientMsisdnMasked,
    simulateOutcome: input.simulateOutcome,
  });

  const finalStatus = result.status === "TIMEOUT_AMBIGUOUS" ? "MANUAL_REVIEW" : result.status;

  const updatedReq = await db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Tx;
    const [row] = await tx
      .update(telecomFulfilmentRequests)
      .set({
        status: result.status,
        providerReference: result.providerReference,
        lastErrorCode: result.errorCode,
        lastErrorDetail: result.errorDetail,
        completedAt: result.status === "SUCCEEDED" || result.status === "FAILED" ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(and(eq(telecomFulfilmentRequests.tenantId, ctx.tenantId), eq(telecomFulfilmentRequests.id, precheck.request.id)))
      .returning();

    if (result.status === "TIMEOUT_AMBIGUOUS") {
      await raiseCommerceAlertTx(tx, {
        tenantId: ctx.tenantId,
        legalEntityId: precheck.order.legalEntityId,
        alertType: "AMBIGUOUS_FULFILMENT",
        severity: "CRITICAL",
        dedupeKey: `AMBIG_FULFIL:${precheck.order.id}`,
        entityRef: precheck.order.id,
        message: `Ambiguous timeout on order ${precheck.order.orderNumber} via ${precheck.provider.providerCode}. Blind retry blocked; manual reconciliation required.`,
        isSimulated: result.isSimulated,
      });
    } else if (result.status === "FAILED") {
      await raiseCommerceAlertTx(tx, {
        tenantId: ctx.tenantId,
        legalEntityId: precheck.order.legalEntityId,
        alertType: "FAILED_FULFILMENT",
        severity: "HIGH",
        dedupeKey: `FAIL_FULFIL:${precheck.order.id}`,
        entityRef: precheck.order.id,
        message: `Fulfilment failed on order ${precheck.order.orderNumber}: ${result.errorCode ?? "UNKNOWN"}.`,
        isSimulated: result.isSimulated,
      });
    }

    await recordAuditTx(tx, {
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: `TELECOM_FULFILMENT_${result.status}`,
      objectType: "telecom_fulfilment_requests",
      objectId: row.id,
      newValue: {
        providerCode: precheck.provider.providerCode,
        status: result.status,
        providerReference: result.providerReference,
        isSimulated: result.isSimulated,
      },
    });
    return row;
  });

  await transitionOrderLifecycle(ctx, {
    orderId: precheck.order.id,
    axis: "FULFILMENT",
    toStatus: finalStatus,
    providerReference: result.providerReference,
    reason: result.errorDetail ?? `Fulfilment ${result.status} (${precheck.provider.providerCode})`,
    metadata: { isSimulated: result.isSimulated },
  });

  return { request: updatedReq, idempotentReplay: false, result };
}

export async function getTelecomOverview(tenantId: string) {
  const providers = await db.select().from(telecomProviders).where(eq(telecomProviders.tenantId, tenantId)).orderBy(telecomProviders.providerCode);
  const policies = await db.select().from(telecomOperatorPolicies).where(eq(telecomOperatorPolicies.tenantId, tenantId)).orderBy(desc(telecomOperatorPolicies.effectiveFrom));
  const requests = await db.select().from(telecomFulfilmentRequests).where(eq(telecomFulfilmentRequests.tenantId, tenantId)).orderBy(desc(telecomFulfilmentRequests.createdAt)).limit(100);
  return {
    providers,
    policies,
    requests,
    realFulfilmentAnyEnabled: providers.some((p) => p.realFulfilmentEnabled),
    ambiguousPendingReview: requests.filter((r) => r.status === "TIMEOUT_AMBIGUOUS" || r.status === "MANUAL_REVIEW").length,
  };
}
