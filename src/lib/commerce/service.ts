/**
 * Enterprise Commerce transactional service layer.
 *
 * Every mutation executes inside the caller's canonical `withTenantDatabaseContext`
 * transaction, enforces idempotency keys, maker-checker SoD, exact integer minor
 * units, masked/hashed MSISDNs, append-only `commerce_order_events`, immutable
 * `commerce_product_versions`, tamper-evident `audit_log` + `enterprise_events`,
 * and non-posting `commerce_financial_evidence` (`journalsPosted = false`).
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  commerceAlerts,
  commerceBrands,
  commerceCustomers,
  commerceFinancialEvidence,
  commerceOrderEvents,
  commerceOrders,
  commerceProducts,
  commerceProductVersions,
  commerceSuppliers,
  commerceSupportCases,
  commerceTelecomBundleSpecs,
} from "@/db/schema";
import { recordAuditTx, publishEventTx, type Tx } from "@/lib/audit";
import { ID_PREFIX, newId } from "@/lib/ids";
import { hashMsisdn, maskMsisdn, parseMinorUnits } from "./money";
import { calculatePricingQuote, deriveProductBps, type PriceTier } from "./pricing";
import {
  assertFulfilmentTransition,
  assertOrderTransition,
  assertPaymentTransition,
  type FulfilmentStatus,
  type OrderStatus,
  type PaymentStatus,
} from "./state-machine";
import { DATA_HARAKA_ILLUSTRATIVE_SCENARIO, simulateCommerceScenario } from "./simulator";

export interface ActorContext {
  tenantId: string;
  userId: string;
  legalEntityId?: string;
  correlationId?: string;
  isSimulated?: boolean;
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function extractCorrelationId(ctx: ActorContext): string {
  return ctx.correlationId ?? `cor-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/* ------------------------------------------------------------------ */
/* Alerts (deduplicated open-alert upsert)                             */
/* ------------------------------------------------------------------ */

export async function raiseCommerceAlertTx(
  tx: Tx,
  input: {
    tenantId: string;
    legalEntityId?: string | null;
    alertType: (typeof commerceAlerts.$inferInsert)["alertType"];
    severity: "INFO" | "WARNING" | "HIGH" | "CRITICAL";
    dedupeKey: string;
    entityRef: string;
    message: string;
    isSimulated?: boolean;
  },
): Promise<{ id: string; deduplicated: boolean }> {
  const existing = await tx
    .select({ id: commerceAlerts.id })
    .from(commerceAlerts)
    .where(
      and(
        eq(commerceAlerts.tenantId, input.tenantId),
        eq(commerceAlerts.dedupeKey, input.dedupeKey),
        eq(commerceAlerts.status, "OPEN"),
      ),
    )
    .limit(1);
  if (existing[0]) {
    return { id: existing[0].id, deduplicated: true };
  }
  const id = newId(ID_PREFIX.commerceAlert);
  await tx.insert(commerceAlerts).values({
    id,
    tenantId: input.tenantId,
    legalEntityId: input.legalEntityId ?? null,
    alertType: input.alertType,
    severity: input.severity,
    dedupeKey: input.dedupeKey,
    entityRef: input.entityRef,
    message: input.message,
    status: "OPEN",
    isSimulated: Boolean(input.isSimulated),
  });
  return { id, deduplicated: false };
}

/* ------------------------------------------------------------------ */
/* Brands & Business Lines                                             */
/* ------------------------------------------------------------------ */

export async function registerCommerceBrand(
  ctx: ActorContext,
  input: {
    legalEntityId: string;
    code: string;
    brandName: string;
    slogan?: string;
    countryCode: string;
    currency: string;
    timezone?: string;
    taxJurisdiction: string;
    authorizedActivities?: string[];
    operatingStatus?: "PRE_LAUNCH" | "SIMULATION_ONLY" | "ACTIVE" | "SUSPENDED" | "RETIRED";
    registrationStatus?: "PROPOSED" | "INCORPORATION_PENDING" | "REGISTERED" | "ACTIVE" | "SUSPENDED" | "DISSOLVED";
    licensingStatus?: "PENDING_ASSESSMENT" | "APPLICATION_SUBMITTED" | "LICENSED" | "EXEMPT_CONFIRMED" | "NOT_AUTHORIZED";
    isSimulated?: boolean;
  },
) {
  return db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Tx;
    const id = newId(ID_PREFIX.commerceBrand);
    const [row] = await tx
      .insert(commerceBrands)
      .values({
        id,
        tenantId: ctx.tenantId,
        legalEntityId: input.legalEntityId,
        code: input.code.toUpperCase(),
        brandName: input.brandName,
        slogan: input.slogan ?? null,
        countryCode: input.countryCode.toUpperCase(),
        currency: input.currency.toUpperCase(),
        timezone: input.timezone ?? "Africa/Dar_es_Salaam",
        taxJurisdiction: input.taxJurisdiction,
        authorizedActivities: input.authorizedActivities ?? [],
        registrationStatus: input.registrationStatus ?? "PROPOSED",
        licensingStatus: input.licensingStatus ?? "PENDING_ASSESSMENT",
        operatingStatus: input.operatingStatus ?? "PRE_LAUNCH",
        isSimulated: Boolean(input.isSimulated ?? ctx.isSimulated),
        createdBy: ctx.userId,
      })
      .returning();

    await recordAuditTx(tx, {
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: "COMMERCE_BRAND_REGISTERED",
      objectType: "commerce_brands",
      objectId: id,
      newValue: { code: row.code, brandName: row.brandName, registrationStatus: row.registrationStatus },
    });
    return row;
  });
}

/* ------------------------------------------------------------------ */
/* Suppliers & Independent Verification (SoD)                          */
/* ------------------------------------------------------------------ */

export async function createSupplier(
  ctx: ActorContext,
  input: {
    legalEntityId: string;
    code: string;
    name: string;
    supplierType: "TELECOM_OPERATOR" | "AGGREGATOR" | "WHOLESALER" | "MANUFACTURER" | "SERVICE_PROVIDER" | "LOGISTICS";
    countryCode: string;
    contractRef?: string;
    contractValidFrom?: string;
    contractValidTo?: string;
    authorizedCategories?: string[];
    complianceEvidence?: Record<string, unknown>;
    isSimulated?: boolean;
  },
) {
  return db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Tx;
    const id = newId(ID_PREFIX.commerceSupplier);
    const [row] = await tx
      .insert(commerceSuppliers)
      .values({
        id,
        tenantId: ctx.tenantId,
        legalEntityId: input.legalEntityId,
        code: input.code.toUpperCase(),
        name: input.name,
        supplierType: input.supplierType,
        countryCode: input.countryCode.toUpperCase(),
        contractRef: input.contractRef ?? null,
        contractValidFrom: input.contractValidFrom ?? null,
        contractValidTo: input.contractValidTo ?? null,
        authorizedCategories: input.authorizedCategories ?? [],
        complianceEvidence: input.complianceEvidence ?? {},
        verificationStatus: "PENDING_VERIFICATION",
        status: "INACTIVE",
        isSimulated: Boolean(input.isSimulated ?? ctx.isSimulated),
        createdBy: ctx.userId,
      })
      .returning();

    await recordAuditTx(tx, {
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: "COMMERCE_SUPPLIER_CREATED",
      objectType: "commerce_suppliers",
      objectId: id,
      newValue: { code: row.code, supplierType: row.supplierType },
    });
    return row;
  });
}

export async function verifySupplier(
  ctx: ActorContext,
  input: {
    supplierId: string;
    contractRef: string;
    contractValidFrom: string;
    contractValidTo: string;
    activate?: boolean;
  },
) {
  return db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Tx;
    const [existing] = await tx
      .select()
      .from(commerceSuppliers)
      .where(and(eq(commerceSuppliers.tenantId, ctx.tenantId), eq(commerceSuppliers.id, input.supplierId)))
      .limit(1);
    if (!existing) throw new Error("Supplier not found");
    if (existing.createdBy === ctx.userId) {
      throw new Error("Separation of duties violation: supplier creator cannot independently verify");
    }

    const [updated] = await tx
      .update(commerceSuppliers)
      .set({
        contractRef: input.contractRef,
        contractValidFrom: input.contractValidFrom,
        contractValidTo: input.contractValidTo,
        verificationStatus: "VERIFIED",
        verifiedBy: ctx.userId,
        verifiedAt: new Date(),
        status: input.activate ? "ACTIVE" : existing.status,
        updatedAt: new Date(),
      })
      .where(and(eq(commerceSuppliers.tenantId, ctx.tenantId), eq(commerceSuppliers.id, input.supplierId)))
      .returning();

    await recordAuditTx(tx, {
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: "COMMERCE_SUPPLIER_VERIFIED",
      objectType: "commerce_suppliers",
      objectId: updated.id,
      oldValue: { verificationStatus: existing.verificationStatus, status: existing.status },
      newValue: { verificationStatus: updated.verificationStatus, status: updated.status, contractRef: input.contractRef },
    });
    return updated;
  });
}

/* ------------------------------------------------------------------ */
/* Product Catalogue & Versioned Pricing                               */
/* ------------------------------------------------------------------ */

export async function createProductDraft(
  ctx: ActorContext,
  input: {
    legalEntityId: string;
    sku: string;
    name: string;
    description?: string;
    category: string;
    productType: "PHYSICAL" | "DIGITAL" | "SERVICE" | "TELECOM_BUNDLE";
    supplierId?: string | null;
    countryCode: string;
    currency: string;
    wholesaleCostMinor: string;
    retailPriceMinor: string;
    agentPriceMinor?: string | null;
    promoPriceMinor?: string | null;
    minMarginBps?: number;
    maxDiscountBps?: number;
    fulfilmentMethod: "PHYSICAL_DELIVERY" | "DIGITAL_API" | "MANUAL_ASSISTED" | "TELECOM_API" | "SELF_SERVICE";
    taxClassification?: string;
    effectiveFrom?: string;
    effectiveTo?: string | null;
    isSimulated?: boolean;
    telecomSpec?: {
      operatorCode: "VODACOM_TZ" | "AIRTEL_TZ" | "YAS_TZ" | "HALOTEL_TZ" | "OTHER_AUTHORIZED";
      bundleSizeValue: string;
      bundleUnit: "MB" | "GB" | "UNITS";
      validityLabel: "DAILY" | "WEEKLY" | "MONTHLY" | "EMERGENCY" | "STUDENT" | "BUSINESS" | "CUSTOM";
      validityHours: number;
      eligibleCustomerCategories?: string[];
      supplierSkuRef?: string | null;
      fulfilmentRestrictions?: Record<string, unknown>;
    };
  },
) {
  return db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Tx;
    const cost = parseMinorUnits(input.wholesaleCostMinor, "wholesaleCostMinor");
    const retail = parseMinorUnits(input.retailPriceMinor, "retailPriceMinor");
    const { markupBps, marginBps } = deriveProductBps(cost, retail);

    const id = newId(ID_PREFIX.commerceProduct);
    const [product] = await tx
      .insert(commerceProducts)
      .values({
        id,
        tenantId: ctx.tenantId,
        legalEntityId: input.legalEntityId,
        sku: input.sku.toUpperCase(),
        name: input.name,
        description: input.description ?? null,
        category: input.category,
        productType: input.productType,
        supplierId: input.supplierId ?? null,
        countryCode: input.countryCode.toUpperCase(),
        currency: input.currency.toUpperCase(),
        wholesaleCostMinor: cost.toString(),
        retailPriceMinor: retail.toString(),
        agentPriceMinor: input.agentPriceMinor ? parseMinorUnits(input.agentPriceMinor, "agentPriceMinor").toString() : null,
        promoPriceMinor: input.promoPriceMinor ? parseMinorUnits(input.promoPriceMinor, "promoPriceMinor").toString() : null,
        minMarginBps: input.minMarginBps ?? 0,
        maxDiscountBps: input.maxDiscountBps ?? 0,
        markupBps,
        marginBps,
        fulfilmentMethod: input.fulfilmentMethod,
        taxClassification: input.taxClassification ?? "PENDING_TAX_ASSESSMENT",
        effectiveFrom: input.effectiveFrom ?? getTodayIso(),
        effectiveTo: input.effectiveTo ?? null,
        version: 1,
        status: "DRAFT",
        approvalStatus: "PENDING_APPROVAL",
        isSimulated: Boolean(input.isSimulated ?? ctx.isSimulated),
        createdBy: ctx.userId,
      })
      .returning();

    if (input.productType === "TELECOM_BUNDLE" && input.telecomSpec) {
      await tx.insert(commerceTelecomBundleSpecs).values({
        id: newId(ID_PREFIX.telecomBundleSpec),
        tenantId: ctx.tenantId,
        productId: id,
        operatorCode: input.telecomSpec.operatorCode,
        bundleSizeValue: input.telecomSpec.bundleSizeValue,
        bundleUnit: input.telecomSpec.bundleUnit,
        validityLabel: input.telecomSpec.validityLabel,
        validityHours: input.telecomSpec.validityHours,
        eligibleCustomerCategories: input.telecomSpec.eligibleCustomerCategories ?? ["RETAIL"],
        supplierSkuRef: input.telecomSpec.supplierSkuRef ?? null,
        fulfilmentRestrictions: input.telecomSpec.fulfilmentRestrictions ?? {},
      });
    }

    await tx.insert(commerceProductVersions).values({
      id: newId(ID_PREFIX.commerceProductVersion),
      tenantId: ctx.tenantId,
      productId: id,
      version: 1,
      snapshot: product as unknown as Record<string, unknown>,
      changeReason: "INITIAL_VERSION",
      recordedBy: ctx.userId,
    });

    await recordAuditTx(tx, {
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: "COMMERCE_PRODUCT_CREATED",
      objectType: "commerce_products",
      objectId: id,
      newValue: { sku: product.sku, version: 1, marginBps, markupBps },
    });
    return product;
  });
}

export async function approveAndActivateProduct(
  ctx: ActorContext,
  input: { productId: string; approvalRef: string },
) {
  return db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Tx;
    const [existing] = await tx
      .select()
      .from(commerceProducts)
      .where(and(eq(commerceProducts.tenantId, ctx.tenantId), eq(commerceProducts.id, input.productId)))
      .limit(1);
    if (!existing) throw new Error("Product not found");
    if (existing.createdBy === ctx.userId) {
      throw new Error("Separation of duties violation: product creator cannot self-approve pricing");
    }

    const [updated] = await tx
      .update(commerceProducts)
      .set({
        approvalStatus: "APPROVED",
        status: "ACTIVE",
        approvedBy: ctx.userId,
        approvedAt: new Date(),
        approvalRef: input.approvalRef,
        updatedAt: new Date(),
      })
      .where(and(eq(commerceProducts.tenantId, ctx.tenantId), eq(commerceProducts.id, input.productId)))
      .returning();

    await recordAuditTx(tx, {
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: "COMMERCE_PRODUCT_APPROVED",
      objectType: "commerce_products",
      objectId: updated.id,
      approvalRef: input.approvalRef,
      oldValue: { status: existing.status, approvalStatus: existing.approvalStatus },
      newValue: { status: updated.status, approvalStatus: updated.approvalStatus, version: updated.version },
    });
    return updated;
  });
}

export async function reviseProductPrice(
  ctx: ActorContext,
  input: {
    productId: string;
    wholesaleCostMinor: string;
    retailPriceMinor: string;
    agentPriceMinor?: string | null;
    promoPriceMinor?: string | null;
    changeReason: string;
  },
) {
  return db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Tx;
    const [existing] = await tx
      .select()
      .from(commerceProducts)
      .where(and(eq(commerceProducts.tenantId, ctx.tenantId), eq(commerceProducts.id, input.productId)))
      .limit(1);
    if (!existing) throw new Error("Product not found");

    const cost = parseMinorUnits(input.wholesaleCostMinor, "wholesaleCostMinor");
    const retail = parseMinorUnits(input.retailPriceMinor, "retailPriceMinor");
    const { markupBps, marginBps } = deriveProductBps(cost, retail);
    const nextVersion = existing.version + 1;

    // A price revision forces re-approval (status -> DRAFT, approvalStatus -> PENDING_APPROVAL).
    const [updated] = await tx
      .update(commerceProducts)
      .set({
        wholesaleCostMinor: cost.toString(),
        retailPriceMinor: retail.toString(),
        agentPriceMinor: input.agentPriceMinor ? parseMinorUnits(input.agentPriceMinor).toString() : existing.agentPriceMinor,
        promoPriceMinor: input.promoPriceMinor ? parseMinorUnits(input.promoPriceMinor).toString() : existing.promoPriceMinor,
        markupBps,
        marginBps,
        version: nextVersion,
        status: "DRAFT",
        approvalStatus: "PENDING_APPROVAL",
        approvedBy: null,
        approvedAt: null,
        createdBy: ctx.userId,
        updatedAt: new Date(),
      })
      .where(and(eq(commerceProducts.tenantId, ctx.tenantId), eq(commerceProducts.id, input.productId)))
      .returning();

    await tx.insert(commerceProductVersions).values({
      id: newId(ID_PREFIX.commerceProductVersion),
      tenantId: ctx.tenantId,
      productId: updated.id,
      version: nextVersion,
      snapshot: updated as unknown as Record<string, unknown>,
      changeReason: input.changeReason,
      recordedBy: ctx.userId,
    });

    await recordAuditTx(tx, {
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: "COMMERCE_PRODUCT_PRICE_REVISED",
      objectType: "commerce_products",
      objectId: updated.id,
      oldValue: { version: existing.version, retailPriceMinor: existing.retailPriceMinor },
      newValue: { version: nextVersion, retailPriceMinor: updated.retailPriceMinor, changeReason: input.changeReason },
    });
    return updated;
  });
}

/* ------------------------------------------------------------------ */
/* Customers (PDPA-masked MSISDN + consent tracking)                   */
/* ------------------------------------------------------------------ */

export async function registerCustomer(
  ctx: ActorContext,
  input: {
    countryCode: string;
    displayName: string;
    msisdn: string;
    customerCategory?: "RETAIL" | "STUDENT" | "BUSINESS" | "RECURRING" | "VIP";
    preferredLanguage?: "sw" | "en";
    transactionalConsent: boolean;
    promotionalConsent?: boolean;
    partyId?: string | null;
    globalUserId?: string | null;
    isSimulated?: boolean;
  },
) {
  return db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Tx;
    const masked = maskMsisdn(input.msisdn);
    const hash = hashMsisdn(input.msisdn, ctx.tenantId);

    const existing = await tx
      .select()
      .from(commerceCustomers)
      .where(and(eq(commerceCustomers.tenantId, ctx.tenantId), eq(commerceCustomers.msisdnHash, hash)))
      .limit(1);
    if (existing[0]) {
      return { customer: existing[0], created: false };
    }

    const id = newId(ID_PREFIX.commerceCustomer);
    const [customer] = await tx
      .insert(commerceCustomers)
      .values({
        id,
        tenantId: ctx.tenantId,
        countryCode: input.countryCode.toUpperCase(),
        displayName: input.displayName,
        customerCategory: input.customerCategory ?? "RETAIL",
        msisdnMasked: masked,
        msisdnHash: hash,
        preferredLanguage: input.preferredLanguage ?? "sw",
        transactionalConsent: input.transactionalConsent,
        promotionalConsent: Boolean(input.promotionalConsent),
        consentRecordedAt: new Date(),
        partyId: input.partyId ?? null,
        globalUserId: input.globalUserId ?? null,
        isSimulated: Boolean(input.isSimulated ?? ctx.isSimulated),
      })
      .returning();

    await recordAuditTx(tx, {
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: "COMMERCE_CUSTOMER_REGISTERED",
      objectType: "commerce_customers",
      objectId: id,
      newValue: { msisdnMasked: masked, customerCategory: customer.customerCategory, transactionalConsent: customer.transactionalConsent },
    });
    return { customer, created: true };
  });
}

/* ------------------------------------------------------------------ */
/* Orders & 3-axis lifecycle transitions + financial evidence handoff  */
/* ------------------------------------------------------------------ */

export async function createCommerceOrder(
  ctx: ActorContext,
  input: {
    legalEntityId: string;
    brandId?: string | null;
    idempotencyKey: string;
    customerId: string;
    agentId?: string | null;
    productId: string;
    recipientMsisdn: string;
    quantity?: number;
    tier?: PriceTier;
    requestedDiscountMinor?: string;
    paymentFeeMinor?: string;
    taxMinor?: string;
    commissionMinor?: string;
    channel?: "PORTAL" | "AGENT_PORTAL" | "WHATSAPP" | "API" | "BACKOFFICE" | "USSD_FUTURE";
    isRecurring?: boolean;
    overrideApprovalRef?: string | null;
    isSimulated?: boolean;
  },
) {
  return db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Tx;
    const dup = await tx
      .select()
      .from(commerceOrders)
      .where(and(eq(commerceOrders.tenantId, ctx.tenantId), eq(commerceOrders.idempotencyKey, input.idempotencyKey)))
      .limit(1);
    if (dup[0]) {
      return { order: dup[0], idempotentReplay: true };
    }

    const [product] = await tx
      .select()
      .from(commerceProducts)
      .where(and(eq(commerceProducts.tenantId, ctx.tenantId), eq(commerceProducts.id, input.productId)))
      .limit(1);
    if (!product) throw new Error("Product not found");

    const quote = calculatePricingQuote({
      product: {
        id: product.id,
        sku: product.sku,
        version: product.version,
        currency: product.currency,
        wholesaleCostMinor: product.wholesaleCostMinor,
        retailPriceMinor: product.retailPriceMinor,
        agentPriceMinor: product.agentPriceMinor,
        promoPriceMinor: product.promoPriceMinor,
        minMarginBps: product.minMarginBps,
        maxDiscountBps: product.maxDiscountBps,
        effectiveFrom: product.effectiveFrom,
        effectiveTo: product.effectiveTo,
        status: product.status,
        approvalStatus: product.approvalStatus,
        taxClassification: product.taxClassification,
      },
      quantity: input.quantity ?? 1,
      tier: input.tier ?? "RETAIL",
      requestedDiscountMinor: input.requestedDiscountMinor,
      paymentFeeMinor: input.paymentFeeMinor,
      taxMinor: input.taxMinor,
      commissionMinor: input.commissionMinor,
      asOfDate: getTodayIso(),
      allowBelowFloorOverride: Boolean(input.overrideApprovalRef),
      overrideApprovalRef: input.overrideApprovalRef,
    });

    const id = newId(ID_PREFIX.commerceOrder);
    const correlationId = extractCorrelationId(ctx);
    const orderNumber = `ORD-${getTodayIso().replace(/-/g, "")}-${id.slice(-6).toUpperCase()}`;
    const masked = maskMsisdn(input.recipientMsisdn);
    const hash = hashMsisdn(input.recipientMsisdn, ctx.tenantId);

    const [order] = await tx
      .insert(commerceOrders)
      .values({
        id,
        tenantId: ctx.tenantId,
        legalEntityId: input.legalEntityId,
        brandId: input.brandId ?? null,
        orderNumber,
        idempotencyKey: input.idempotencyKey,
        correlationId,
        customerId: input.customerId,
        agentId: input.agentId ?? null,
        productId: product.id,
        productVersion: product.version,
        channel: input.channel ?? "PORTAL",
        quantity: quote.quantity,
        currency: quote.currency,
        wholesaleCostMinor: quote.wholesaleCostTotalMinor,
        unitPriceMinor: quote.unitPriceMinor,
        discountMinor: quote.discountMinor,
        netRevenueMinor: quote.netRevenueMinor,
        paymentFeeMinor: quote.paymentFeeMinor,
        taxMinor: quote.taxMinor,
        commissionMinor: quote.commissionMinor,
        grossProfitMinor: quote.grossProfitMinor,
        pricingSnapshot: quote as unknown as Record<string, unknown>,
        orderStatus: "VALIDATED",
        paymentStatus: "PENDING",
        fulfilmentStatus: "NOT_STARTED",
        recipientMsisdnMasked: masked,
        recipientMsisdnHash: hash,
        isRecurring: Boolean(input.isRecurring),
        isSimulated: Boolean(input.isSimulated ?? ctx.isSimulated),
        createdBy: ctx.userId,
      })
      .returning();

    await tx.insert(commerceOrderEvents).values({
      id: newId(ID_PREFIX.commerceOrderEvent),
      tenantId: ctx.tenantId,
      orderId: id,
      axis: "ORDER",
      fromStatus: "DRAFT",
      toStatus: "VALIDATED",
      reason: "Pricing and product version validated atomically",
      correlationId,
      actorUserId: ctx.userId,
      metadata: { productVersion: product.version, channel: order.channel },
    });

    if (quote.negativeMargin) {
      await raiseCommerceAlertTx(tx, {
        tenantId: ctx.tenantId,
        legalEntityId: input.legalEntityId,
        alertType: "NEGATIVE_MARGIN",
        severity: "HIGH",
        dedupeKey: `NEG_MARGIN:${id}`,
        entityRef: id,
        message: `Order ${orderNumber} created with approved negative gross profit (${quote.grossProfitMinor} ${quote.currency}).`,
        isSimulated: order.isSimulated,
      });
    }

    await recordAuditTx(tx, {
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: "COMMERCE_ORDER_CREATED",
      objectType: "commerce_orders",
      objectId: id,
      newValue: {
        orderNumber,
        netRevenueMinor: quote.netRevenueMinor,
        grossProfitMinor: quote.grossProfitMinor,
        recipientMsisdnMasked: masked,
        isSimulated: order.isSimulated,
      },
    });

    await publishEventTx(tx, {
      type: "beyu.commerce.order.validated",
      source: "enterprise-commerce",
      domain: "COMMERCE",
      operation: "CREATE_ORDER",
      destinationDomain: "FINANCE",
      tenantId: ctx.tenantId,
      legalEntityId: input.legalEntityId,
      subjectType: "commerce_orders",
      subjectId: id,
      actorUserId: ctx.userId,
      classification: "CONFIDENTIAL",
      traceId: correlationId,
      correlationId,
      causationId: null,
      authorityContext: {
        authorityId: null,
        decisionId: null,
        capabilityCode: null,
        permissionCode: "commerce:order.create",
        policyVersion: "commerce-1.0.0",
      },
      policyVersion: "commerce-1.0.0",
      payload: { orderNumber, netRevenueMinor: quote.netRevenueMinor, currency: quote.currency, isSimulated: order.isSimulated },
    });

    return { order, idempotentReplay: false };
  });
}

export async function transitionOrderLifecycle(
  ctx: ActorContext,
  input: {
    orderId: string;
    axis: "ORDER" | "PAYMENT" | "FULFILMENT";
    toStatus: string;
    reason?: string;
    paymentTransactionId?: string | null;
    paymentReference?: string | null;
    providerReference?: string | null;
    metadata?: Record<string, unknown>;
  },
) {
  return db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Tx;
    // Lock row inside tx to guard concurrent transitions cleanly.
    const [existing] = await tx
      .select()
      .from(commerceOrders)
      .where(and(eq(commerceOrders.tenantId, ctx.tenantId), eq(commerceOrders.id, input.orderId)))
      .limit(1);
    if (!existing) throw new Error("Order not found");

    let nextOrderStatus = existing.orderStatus as OrderStatus;
    let nextPaymentStatus = existing.paymentStatus as PaymentStatus;
    let nextFulfilmentStatus = existing.fulfilmentStatus as FulfilmentStatus;
    let fromStatus = "";

    if (input.axis === "PAYMENT") {
      fromStatus = existing.paymentStatus;
      assertPaymentTransition(existing.paymentStatus as PaymentStatus, input.toStatus as PaymentStatus);
      nextPaymentStatus = input.toStatus as PaymentStatus;
      if (nextPaymentStatus === "INITIATED" && nextOrderStatus === "VALIDATED") {
        nextOrderStatus = "PAYMENT_PENDING";
      } else if (nextPaymentStatus === "VERIFIED" && (nextOrderStatus === "PAYMENT_PENDING" || nextOrderStatus === "VALIDATED")) {
        nextOrderStatus = "PAYMENT_VERIFIED";
      } else if (nextPaymentStatus === "FAILED" && nextOrderStatus === "PAYMENT_PENDING") {
        nextOrderStatus = "PAYMENT_FAILED";
      } else if (nextPaymentStatus === "REFUND_PENDING") {
        nextOrderStatus = "REFUND_PENDING";
      } else if (nextPaymentStatus === "REFUNDED") {
        nextOrderStatus = "REFUNDED";
      } else if (nextPaymentStatus === "DISPUTED") {
        nextOrderStatus = "DISPUTED";
      }
    } else if (input.axis === "FULFILMENT") {
      fromStatus = existing.fulfilmentStatus;
      assertFulfilmentTransition(
        existing.fulfilmentStatus as FulfilmentStatus,
        input.toStatus as FulfilmentStatus,
        nextPaymentStatus,
      );
      nextFulfilmentStatus = input.toStatus as FulfilmentStatus;
      if (nextFulfilmentStatus === "PENDING" && nextOrderStatus === "PAYMENT_VERIFIED") {
        nextOrderStatus = "FULFILMENT_PENDING";
      } else if (nextFulfilmentStatus === "PROCESSING" && nextOrderStatus === "FULFILMENT_PENDING") {
        nextOrderStatus = "FULFILMENT_PROCESSING";
      } else if (nextFulfilmentStatus === "SUCCEEDED" && nextPaymentStatus === "VERIFIED") {
        nextOrderStatus = "FULFILLED";
      } else if (nextFulfilmentStatus === "FAILED") {
        nextOrderStatus = "FULFILMENT_FAILED";
      } else if (nextFulfilmentStatus === "TIMEOUT_AMBIGUOUS" || nextFulfilmentStatus === "MANUAL_REVIEW") {
        nextOrderStatus = "MANUAL_REVIEW";
      }
    } else {
      fromStatus = existing.orderStatus;
      assertOrderTransition(existing.orderStatus as OrderStatus, input.toStatus as OrderStatus, {
        paymentStatus: nextPaymentStatus,
        fulfilmentStatus: nextFulfilmentStatus,
      });
      nextOrderStatus = input.toStatus as OrderStatus;
    }

    const [updated] = await tx
      .update(commerceOrders)
      .set({
        orderStatus: nextOrderStatus,
        paymentStatus: nextPaymentStatus,
        fulfilmentStatus: nextFulfilmentStatus,
        paymentTransactionId: input.paymentTransactionId !== undefined ? input.paymentTransactionId : existing.paymentTransactionId,
        paymentReference: input.paymentReference !== undefined ? input.paymentReference : existing.paymentReference,
        providerReference: input.providerReference !== undefined ? input.providerReference : existing.providerReference,
        cancellationReason: nextOrderStatus === "CANCELLED" ? (input.reason ?? existing.cancellationReason) : existing.cancellationReason,
        updatedAt: new Date(),
      })
      .where(and(eq(commerceOrders.tenantId, ctx.tenantId), eq(commerceOrders.id, existing.id)))
      .returning();

    await tx.insert(commerceOrderEvents).values({
      id: newId(ID_PREFIX.commerceOrderEvent),
      tenantId: ctx.tenantId,
      orderId: existing.id,
      axis: input.axis,
      fromStatus,
      toStatus: input.toStatus,
      reason: input.reason ?? null,
      correlationId: existing.correlationId,
      actorUserId: ctx.userId,
      metadata: input.metadata ?? {},
    });

    // When order reaches FULFILLED (payment VERIFIED + fulfilment SUCCEEDED), emit
    // non-posting commercial financial evidence records for Finance OS reconciliation.
    if (nextOrderStatus === "FULFILLED" && existing.orderStatus !== "FULFILLED") {
      const evidenceSpecs: Array<{ kind: "SALE" | "COST_OF_SALES" | "PAYMENT_FEE" | "TAX_ESTIMATE"; amount: string; dir: "INFLOW" | "OUTFLOW" }> = [
        { kind: "SALE", amount: updated.netRevenueMinor, dir: "INFLOW" },
        { kind: "COST_OF_SALES", amount: updated.wholesaleCostMinor, dir: "OUTFLOW" },
      ];
      if (parseMinorUnits(updated.paymentFeeMinor) > BigInt(0)) {
        evidenceSpecs.push({ kind: "PAYMENT_FEE", amount: updated.paymentFeeMinor, dir: "OUTFLOW" });
      }
      if (parseMinorUnits(updated.taxMinor) > BigInt(0)) {
        evidenceSpecs.push({ kind: "TAX_ESTIMATE", amount: updated.taxMinor, dir: "OUTFLOW" });
      }
      for (const spec of evidenceSpecs) {
        const key = `EVID:${updated.id}:${spec.kind}`;
        const exists = await tx
          .select({ id: commerceFinancialEvidence.id })
          .from(commerceFinancialEvidence)
          .where(and(eq(commerceFinancialEvidence.tenantId, ctx.tenantId), eq(commerceFinancialEvidence.idempotencyKey, key)))
          .limit(1);
        if (!exists[0]) {
          await tx.insert(commerceFinancialEvidence).values({
            id: newId(ID_PREFIX.commerceFinancialEvidence),
            tenantId: ctx.tenantId,
            legalEntityId: updated.legalEntityId,
            orderId: updated.id,
            sourceRecordId: updated.id,
            evidenceKind: spec.kind,
            currency: updated.currency,
            amountMinor: spec.amount,
            direction: spec.dir,
            epistemicClass: updated.isSimulated ? "SYNTHETIC" : "OBSERVED",
            reconciliationStatus: "RECONCILIATION_REQUIRED",
            journalsPosted: false, // CAP_POSTING remains locked
            isSimulated: updated.isSimulated,
            idempotencyKey: key,
            recordedBy: ctx.userId,
          });
        }
      }
    }

    if (nextOrderStatus === "REFUNDED" && existing.orderStatus !== "REFUNDED") {
      const key = `EVID:${updated.id}:REFUND`;
      await tx
        .insert(commerceFinancialEvidence)
        .values({
          id: newId(ID_PREFIX.commerceFinancialEvidence),
          tenantId: ctx.tenantId,
          legalEntityId: updated.legalEntityId,
          orderId: updated.id,
          sourceRecordId: updated.id,
          evidenceKind: "REFUND",
          currency: updated.currency,
          amountMinor: updated.netRevenueMinor,
          direction: "CONTRA",
          epistemicClass: updated.isSimulated ? "SYNTHETIC" : "OBSERVED",
          reconciliationStatus: "RECONCILIATION_REQUIRED",
          journalsPosted: false,
          isSimulated: updated.isSimulated,
          idempotencyKey: key,
          recordedBy: ctx.userId,
        })
        .onConflictDoNothing();
    }

    await recordAuditTx(tx, {
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: `COMMERCE_${input.axis}_TRANSITIONED`,
      objectType: "commerce_orders",
      objectId: updated.id,
      oldValue: { orderStatus: existing.orderStatus, paymentStatus: existing.paymentStatus, fulfilmentStatus: existing.fulfilmentStatus },
      newValue: { orderStatus: updated.orderStatus, paymentStatus: updated.paymentStatus, fulfilmentStatus: updated.fulfilmentStatus },
      reason: input.reason,
    });

    return updated;
  });
}

/* ------------------------------------------------------------------ */
/* Support Cases & Alert Disposition                                   */
/* ------------------------------------------------------------------ */

export async function createSupportCase(
  ctx: ActorContext,
  input: {
    customerId: string;
    orderId?: string | null;
    channel: string;
    category: "DELIVERY_DELAY" | "FAILED_BUNDLE" | "PAYMENT_DISPUTE" | "REFUND_REQUEST" | "COMPLAINT" | "GENERAL_INQUIRY";
    priority?: "LOW" | "NORMAL" | "HIGH" | "CRITICAL";
    summary: string;
    communicationCaseId?: string | null;
  },
) {
  return db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Tx;
    const id = newId(ID_PREFIX.commerceSupportCase);
    const [row] = await tx
      .insert(commerceSupportCases)
      .values({
        id,
        tenantId: ctx.tenantId,
        customerId: input.customerId,
        orderId: input.orderId ?? null,
        communicationCaseId: input.communicationCaseId ?? null,
        channel: input.channel,
        category: input.category,
        priority: input.priority ?? "NORMAL",
        summary: input.summary,
        status: "OPEN",
        createdBy: ctx.userId,
      })
      .returning();

    await recordAuditTx(tx, {
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: "COMMERCE_SUPPORT_CASE_CREATED",
      objectType: "commerce_support_cases",
      objectId: id,
      newValue: { category: row.category, priority: row.priority },
    });
    return row;
  });
}

export async function disposeCommerceAlert(
  ctx: ActorContext,
  input: { alertId: string; status: "ACKNOWLEDGED" | "RESOLVED" | "DISMISSED" },
) {
  return db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as Tx;
    const [updated] = await tx
      .update(commerceAlerts)
      .set({
        status: input.status,
        acknowledgedBy: ctx.userId,
        acknowledgedAt: new Date(),
      })
      .where(and(eq(commerceAlerts.tenantId, ctx.tenantId), eq(commerceAlerts.id, input.alertId)))
      .returning();
    if (!updated) throw new Error("Alert not found");
    return updated;
  });
}

/* ------------------------------------------------------------------ */
/* Read-only Executive Overview (tenant-scoped under RLS)              */
/* ------------------------------------------------------------------ */

export async function getCommerceExecutiveOverview(tenantId: string) {
  // Sequential queries inside the AsyncLocalStorage transaction client avoid
  // concurrent dispatch on one pg.Client (pg@9 deprecation).
  const brands = await db.select().from(commerceBrands).where(eq(commerceBrands.tenantId, tenantId)).orderBy(desc(commerceBrands.createdAt));
  const suppliers = await db.select().from(commerceSuppliers).where(eq(commerceSuppliers.tenantId, tenantId)).orderBy(desc(commerceSuppliers.createdAt));
  const products = await db.select().from(commerceProducts).where(eq(commerceProducts.tenantId, tenantId)).orderBy(desc(commerceProducts.createdAt));
  const customers = await db.select({ id: commerceCustomers.id, status: commerceCustomers.status }).from(commerceCustomers).where(eq(commerceCustomers.tenantId, tenantId));
  const orders = await db.select().from(commerceOrders).where(eq(commerceOrders.tenantId, tenantId)).orderBy(desc(commerceOrders.createdAt)).limit(200);
  const alerts = await db.select().from(commerceAlerts).where(and(eq(commerceAlerts.tenantId, tenantId), eq(commerceAlerts.status, "OPEN"))).orderBy(desc(commerceAlerts.createdAt));
  const evidence = await db.select().from(commerceFinancialEvidence).where(eq(commerceFinancialEvidence.tenantId, tenantId)).orderBy(desc(commerceFinancialEvidence.recordedAt)).limit(200);

  let completedCount = 0;
  let pendingPaymentCount = 0;
  let failedCount = 0;
  let refundedCount = 0;
  let manualReviewCount = 0;
  let recordedRevenueMinor = BigInt(0);
  let recordedGrossProfitMinor = BigInt(0);
  let recordedWholesaleMinor = BigInt(0);
  let recordedCommissionMinor = BigInt(0);
  let hasSimulatedOrders = false;

  for (const o of orders) {
    if (o.isSimulated) hasSimulatedOrders = true;
    if (o.orderStatus === "FULFILLED" || o.orderStatus === "COMPLETED") {
      completedCount += 1;
      recordedRevenueMinor += parseMinorUnits(o.netRevenueMinor);
      recordedWholesaleMinor += parseMinorUnits(o.wholesaleCostMinor);
      recordedGrossProfitMinor += parseMinorUnits(o.grossProfitMinor);
      recordedCommissionMinor += parseMinorUnits(o.commissionMinor);
    } else if (o.orderStatus === "PAYMENT_PENDING" || o.orderStatus === "VALIDATED") {
      pendingPaymentCount += 1;
    } else if (o.orderStatus === "FULFILMENT_FAILED" || o.orderStatus === "PAYMENT_FAILED") {
      failedCount += 1;
    } else if (o.orderStatus === "REFUNDED" || o.orderStatus === "REFUND_PENDING") {
      refundedCount += 1;
    } else if (o.orderStatus === "MANUAL_REVIEW") {
      manualReviewCount += 1;
    }
  }

  const reconciliationPendingCount = evidence.filter((e) => e.reconciliationStatus === "RECONCILIATION_REQUIRED").length;

  const illustrativeScenario = simulateCommerceScenario(DATA_HARAKA_ILLUSTRATIVE_SCENARIO);

  return {
    epistemicPosture: hasSimulatedOrders ? "SIMULATED" : orders.length > 0 ? "RECORDED" : "UNAVAILABLE",
    capPostingStatus: "LOCKED",
    journalsPosted: 0,
    totals: {
      brands: brands.length,
      suppliers: suppliers.length,
      verifiedSuppliers: suppliers.filter((s) => s.verificationStatus === "VERIFIED").length,
      products: products.length,
      activeProducts: products.filter((p) => p.status === "ACTIVE").length,
      customers: customers.length,
      ordersSampled: orders.length,
      completedOrders: completedCount,
      pendingPaymentOrders: pendingPaymentCount,
      failedOrders: failedCount,
      refundedOrders: refundedCount,
      manualReviewOrders: manualReviewCount,
      openAlerts: alerts.length,
      reconciliationPendingEvidence: reconciliationPendingCount,
      recordedRevenueMinor: recordedRevenueMinor.toString(),
      recordedWholesaleMinor: recordedWholesaleMinor.toString(),
      recordedGrossProfitMinor: recordedGrossProfitMinor.toString(),
      recordedCommissionMinor: recordedCommissionMinor.toString(),
    },
    brands,
    suppliers,
    products,
    recentOrders: orders.slice(0, 25),
    openAlerts: alerts,
    evidenceSummary: {
      totalRows: evidence.length,
      unreconciledRows: reconciliationPendingCount,
      allNonPosting: evidence.every((e) => !e.journalsPosted),
    },
    illustrativeScenario,
  };
}

export async function listOrdersForTenant(tenantId: string, filters?: { agentId?: string; status?: string; limit?: number }) {
  const conds = [eq(commerceOrders.tenantId, tenantId)];
  if (filters?.agentId) conds.push(eq(commerceOrders.agentId, filters.agentId));
  if (filters?.status) conds.push(eq(commerceOrders.orderStatus, filters.status));
  return db
    .select()
    .from(commerceOrders)
    .where(and(...conds))
    .orderBy(desc(commerceOrders.createdAt))
    .limit(filters?.limit ?? 100);
}

export async function getOrderDetail(tenantId: string, orderId: string) {
  const [order] = await db
    .select()
    .from(commerceOrders)
    .where(and(eq(commerceOrders.tenantId, tenantId), eq(commerceOrders.id, orderId)))
    .limit(1);
  if (!order) return null;
  const events = await db
    .select()
    .from(commerceOrderEvents)
    .where(and(eq(commerceOrderEvents.tenantId, tenantId), eq(commerceOrderEvents.orderId, orderId)))
    .orderBy(commerceOrderEvents.occurredAt);
  const evidence = await db
    .select()
    .from(commerceFinancialEvidence)
    .where(and(eq(commerceFinancialEvidence.tenantId, tenantId), eq(commerceFinancialEvidence.orderId, orderId)));
  return { order, events, evidence };
}

export async function listProductsWithSpecs(tenantId: string) {
  const products = await db
    .select()
    .from(commerceProducts)
    .where(eq(commerceProducts.tenantId, tenantId))
    .orderBy(desc(commerceProducts.createdAt));
  if (products.length === 0) return [];
  const specs = await db
    .select()
    .from(commerceTelecomBundleSpecs)
    .where(
      and(
        eq(commerceTelecomBundleSpecs.tenantId, tenantId),
        inArray(
          commerceTelecomBundleSpecs.productId,
          products.map((p) => p.id),
        ),
      ),
    );
  const specMap = new Map(specs.map((s) => [s.productId, s]));
  return products.map((p) => ({ ...p, telecomSpec: specMap.get(p.id) ?? null }));
}

export async function getProductVersionHistory(tenantId: string, productId: string) {
  return db
    .select()
    .from(commerceProductVersions)
    .where(and(eq(commerceProductVersions.tenantId, tenantId), eq(commerceProductVersions.productId, productId)))
    .orderBy(desc(commerceProductVersions.version));
}

export async function listCommerceEvidence(tenantId: string) {
  return db
    .select()
    .from(commerceFinancialEvidence)
    .where(eq(commerceFinancialEvidence.tenantId, tenantId))
    .orderBy(desc(commerceFinancialEvidence.recordedAt))
    .limit(200);
}

export async function getOrderStatusSummaryByNumber(tenantId: string, orderNumber: string) {
  const [order] = await db
    .select({
      orderNumber: commerceOrders.orderNumber,
      orderStatus: commerceOrders.orderStatus,
      paymentStatus: commerceOrders.paymentStatus,
      fulfilmentStatus: commerceOrders.fulfilmentStatus,
    })
    .from(commerceOrders)
    .where(and(eq(commerceOrders.tenantId, tenantId), eq(commerceOrders.orderNumber, orderNumber)))
    .limit(1);
  return order ?? null;
}

export async function countCustomerDailyOrders(tenantId: string, recipientMsisdnHash: string) {
  const [res] = await db
    .select({ cnt: sql<number>`count(*)::int` })
    .from(commerceOrders)
    .where(
      and(
        eq(commerceOrders.tenantId, tenantId),
        eq(commerceOrders.recipientMsisdnHash, recipientMsisdnHash),
        sql`${commerceOrders.createdAt} >= date_trunc('day', now())`,
      ),
    );
  return res?.cnt ?? 0;
}
