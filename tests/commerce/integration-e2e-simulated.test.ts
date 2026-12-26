/**
 * Enterprise Commerce, Distribution & Telecom — Real PostgreSQL 16 integration,
 * security/RLS, Maker-Checker SoD, immutability, NOELIA read-only boundary,
 * and 20-step simulated DATA HARAKA TZ E2E acceptance test (+ exception scenarios).
 *
 * All synthetic business records are strictly flagged `isSimulated: true`.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { db, pool } from "@/db";
import { adminPool } from "@/db/admin";
import {
  commerceAlerts,
  commerceBrands,
  commerceFinancialEvidence,
  commerceOrderEvents,
  commerceOrders,
  commerceProductVersions,
  countries,
  distributionFloatAccounts,
  legalEntities,
  parties,
  telecomProviders,
  tenants,
  users,
} from "@/db/schema";
import { withTenantDatabaseContext } from "@/lib/tenant-scope";
import type { Principal } from "@/lib/authz";
import {
  approveAndActivateProduct,
  createCommerceOrder,
  createProductDraft,
  createSupplier,
  createSupportCase,
  disposeCommerceAlert,
  getCommerceExecutiveOverview,
  registerCommerceBrand,
  registerCustomer,
  reviseProductPrice,
  transitionOrderLifecycle,
  verifySupplier,
} from "@/lib/commerce/service";
import {
  accrueCommissionForOrder,
  approveCommissionPlan,
  approveSettlement,
  createCommissionPlan,
  createFloatAccount,
  decideFloatRequest,
  onboardAgent,
  prepareSettlement,
  requestFloatOperation,
  reverseCommission,
  verifyAgent,
} from "@/lib/distribution/service";
import {
  ensureTelecomProviderCatalogue,
  executeTelecomFulfilment,
  recordOperatorPolicy,
} from "@/lib/telecom/service";
import { createDefaultNoeliaToolRegistry } from "@/lib/noelia/default-tools";
import { ID_PREFIX, newId } from "@/lib/ids";

function makePrincipal(tenantId: string, userId: string, legalEntityId: string): Principal {
  return {
    userId,
    email: `${userId.toLowerCase()}@test.beyu.invalid`,
    displayName: `Test ${userId}`,
    tenantId,
    primaryTenantId: tenantId,
    tenantIds: [tenantId],
    entityScope: [legalEntityId],
    roles: ["COMMERCE_MANAGER", "COMMERCE_APPROVER", "GROUP_CEO"],
    permissions: [
      "commerce:read",
      "commerce:brand.manage",
      "commerce:supplier.manage",
      "commerce:supplier.verify",
      "commerce:catalogue.manage",
      "commerce:catalogue.approve",
      "commerce:customer.manage",
      "commerce:order.create",
      "commerce:order.manage",
      "commerce:alert.manage",
      "commerce:evidence.read",
      "distribution:read",
      "distribution:agent.manage",
      "distribution:agent.verify",
      "distribution:commission.manage",
      "distribution:commission.approve",
      "distribution:float.request",
      "distribution:float.approve",
      "distribution:settlement.prepare",
      "distribution:settlement.approve",
      "telecom:read",
      "telecom:provider.manage",
      "telecom:provider.approve",
      "telecom:fulfilment.execute",
    ],
    clearance: "RESTRICTED",
    mfaSatisfied: true,
    sessionId: `sess-${userId}`,
    riskScore: 0,
    emergencyPermissions: [],
  } as unknown as Principal;
}

describe("Enterprise Commerce — DB invariants, RLS, SoD & SIMULATED E2E Acceptance", () => {
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  let tenantA: string;
  let tenantB: string;
  let entityA: string;
  let entityB: string;
  let makerA: string;
  let checkerA: string;
  let makerB: string;
  let principalMakerA: Principal;
  let principalCheckerA: Principal;
  let principalMakerB: Principal;
  let partyMakerA: string;
  let partyCheckerA: string;
  let partyMakerB: string;

  beforeAll(async () => {
    tenantA = newId(ID_PREFIX.tenant);
    tenantB = newId(ID_PREFIX.tenant);
    entityA = newId(ID_PREFIX.legalEntity);
    entityB = newId(ID_PREFIX.legalEntity);
    makerA = newId(ID_PREFIX.user);
    checkerA = newId(ID_PREFIX.user);
    makerB = newId(ID_PREFIX.user);

    await db
      .insert(countries)
      .values({ code: "TZ", name: "Tanzania", region: "EAST_AFRICA", currencyCode: "TZS", timezone: "Africa/Dar_es_Salaam" })
      .onConflictDoNothing();

    await db.insert(tenants).values([
      { id: tenantA, code: `COM-A-${suffix}`, name: `Commerce Test A ${suffix}`, type: "LEGAL_ENTITY", countryCode: "TZ" },
      { id: tenantB, code: `COM-B-${suffix}`, name: `Commerce Test B ${suffix}`, type: "LEGAL_ENTITY", countryCode: "TZ" },
    ]);
    await db.insert(legalEntities).values([
      {
        id: entityA,
        tenantId: tenantA,
        code: `LE-A-${suffix}`,
        legalName: `Test Entity A ${suffix}`,
        entityType: "OPERATING_COMPANY",
        countryCode: "TZ",
        functionalCurrency: "TZS",
        effectiveFrom: "2026-01-01",
      },
      {
        id: entityB,
        tenantId: tenantB,
        code: `LE-B-${suffix}`,
        legalName: `Test Entity B ${suffix}`,
        entityType: "OPERATING_COMPANY",
        countryCode: "TZ",
        functionalCurrency: "TZS",
        effectiveFrom: "2026-01-01",
      },
    ]);
    partyMakerA = newId(ID_PREFIX.party);
    partyCheckerA = newId(ID_PREFIX.party);
    partyMakerB = newId(ID_PREFIX.party);
    await db.insert(parties).values([
      { id: partyMakerA, type: "PERSON", displayName: "Maker A" },
      { id: partyCheckerA, type: "PERSON", displayName: "Checker A" },
      { id: partyMakerB, type: "PERSON", displayName: "Maker B" },
    ]);
    await db.insert(users).values([
      { id: makerA, partyId: partyMakerA, email: `maker-a-${suffix}@test.beyu.invalid`, passwordHash: "not-used-in-test", primaryTenantId: tenantA },
      { id: checkerA, partyId: partyCheckerA, email: `checker-a-${suffix}@test.beyu.invalid`, passwordHash: "not-used-in-test", primaryTenantId: tenantA },
      { id: makerB, partyId: partyMakerB, email: `maker-b-${suffix}@test.beyu.invalid`, passwordHash: "not-used-in-test", primaryTenantId: tenantB },
    ]);

    principalMakerA = makePrincipal(tenantA, makerA, entityA);
    principalCheckerA = makePrincipal(tenantA, checkerA, entityA);
    principalMakerB = makePrincipal(tenantB, makerB, entityB);
  });

  afterAll(async () => {
    // FIXTURE HYGIENE — this suite must hand the database back exactly as it
    // found it.
    //
    // It creates two tenants, two legal entities, three parties and three users,
    // then lets the commerce/distribution/telecom services write brands,
    // products, orders, evidence, alerts and settlements for those tenants.
    // Leaving that behind is not cosmetic: `tests/finance/finance-os-domains`
    // asserts exact substrate counts (9 legal entities, 7 tenants, 9 reported
    // owners) and CI failed there with 11 / 9 / 11 purely because this suite ran
    // first in the same database. An earlier version of this teardown only
    // closed the pool, so the leak was invisible until it broke another suite.
    //
    // Deletion order is foreign-key order (children first), derived from
    // pg_constraint rather than guessed:
    //   distribution_run_approvals -> distribution_settlements
    //   commerce_order_events / commerce_support_cases / commerce_financial_evidence
    //     / distribution_commissions / telecom_fulfilment_requests -> commerce_orders
    //   commerce_product_versions / commerce_telecom_bundle_specs
    //     / distribution_commission_plans -> commerce_products -> commerce_suppliers
    //   distribution_float_requests -> distribution_float_accounts
    //   commerce_orders -> commerce_brands, commerce_customers
    //   distribution_agents -> distribution_territories
    //   telecom_fulfilment_requests -> telecom_providers
    // Everything is scoped to the two generated tenant ids, so no other suite's
    // rows can be touched even if it shares a database.
    const scopedTenants = [tenantA, tenantB];
    const scopedEntities = [entityA, entityB];
    // `distribution_run_approvals` carries no tenant_id of its own; it is scoped
    // through the settlement run it approves. It is therefore deleted before
    // `distribution_settlements`.
    const cleanup: ReadonlyArray<{ table: string; where: string }> = [
      { table: "distribution_run_approvals", where: "run_id in (select id from distribution_settlements where tenant_id = any($1::text[]))" },
      { table: "commerce_order_events", where: "tenant_id = any($1::text[])" },
      { table: "commerce_support_cases", where: "tenant_id = any($1::text[])" },
      { table: "commerce_financial_evidence", where: "tenant_id = any($1::text[])" },
      { table: "distribution_commissions", where: "tenant_id = any($1::text[])" },
      { table: "telecom_fulfilment_requests", where: "tenant_id = any($1::text[])" },
      { table: "commerce_orders", where: "tenant_id = any($1::text[])" },
      { table: "commerce_product_versions", where: "tenant_id = any($1::text[])" },
      { table: "commerce_telecom_bundle_specs", where: "tenant_id = any($1::text[])" },
      { table: "distribution_commission_plans", where: "tenant_id = any($1::text[])" },
      { table: "distribution_float_requests", where: "tenant_id = any($1::text[])" },
      { table: "distribution_float_accounts", where: "tenant_id = any($1::text[])" },
      { table: "distribution_settlements", where: "tenant_id = any($1::text[])" },
      { table: "commerce_alerts", where: "tenant_id = any($1::text[])" },
      { table: "commerce_products", where: "tenant_id = any($1::text[])" },
      { table: "commerce_brands", where: "tenant_id = any($1::text[])" },
      { table: "commerce_customers", where: "tenant_id = any($1::text[])" },
      { table: "commerce_suppliers", where: "tenant_id = any($1::text[])" },
      { table: "distribution_agents", where: "tenant_id = any($1::text[])" },
      { table: "distribution_territories", where: "tenant_id = any($1::text[])" },
      { table: "telecom_operator_policies", where: "tenant_id = any($1::text[])" },
      { table: "telecom_providers", where: "tenant_id = any($1::text[])" },
    ];

    // The commerce history tables are append-only: a `commerce_order_events`
    // DELETE is refused by its own trigger, which is correct and must stay
    // correct. This teardown therefore runs on the ADMIN handle and, exactly
    // like `src/lib/payments/fixture-reset.ts`, sets `session_replication_role =
    // replica` for the duration of the transaction so the simulated rows this
    // suite created can be removed. It is scoped to two generated tenant ids and
    // is followed by the post-condition assertion below.
    const client = await adminPool.connect();
    try {
      await client.query("begin");
      await client.query("set local session_replication_role = replica");
      for (const step of cleanup) {
        await client.query(`delete from ${step.table} where ${step.where}`, [scopedTenants]);
      }
      await client.query("delete from users where id = any($1::text[])", [[makerA, checkerA, makerB]]);
      await client.query("delete from parties where id = any($1::text[])", [[partyMakerA, partyCheckerA, partyMakerB]]);
      await client.query("delete from legal_entities where id = any($1::text[])", [scopedEntities]);
      await client.query("delete from tenants where id = any($1::text[])", [scopedTenants]);
      await client.query("commit");
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      client.release();
      await pool.end().catch(() => undefined);
      throw error;
    }
    client.release();

    // Prove the substrate came back rather than assuming it did. A future leak
    // fails here, in the suite that caused it, instead of in the finance suite.
    const leftover = await adminPool.query(
      `select (select count(*)::int from tenants where id = any($1::text[]))
            + (select count(*)::int from legal_entities where id = any($2::text[]))
            + (select count(*)::int from commerce_orders where tenant_id = any($1::text[]))
            + (select count(*)::int from distribution_agents where tenant_id = any($1::text[])) as n`,
      [scopedTenants, scopedEntities],
    );
    expect(Number(leftover.rows[0]?.n ?? -1), "commerce fixture teardown left rows behind").toBe(0);

    await pool.end().catch(() => undefined);
  });

  it("executes the full 20-step simulated DATA HARAKA TZ happy path + exception scenarios", async () => {
    // 1. Register DATA HARAKA TZ brand (pre-launch, simulated)
    const brand = await withTenantDatabaseContext(principalMakerA, () =>
      registerCommerceBrand(
        { tenantId: tenantA, userId: makerA, isSimulated: true },
        {
          legalEntityId: entityA,
          code: "DATA_HARAKA_TZ",
          brandName: "DATA HARAKA TZ",
          slogan: "DATA POPOTE, MUDA WOWOTE",
          countryCode: "TZ",
          currency: "TZS",
          taxJurisdiction: "TZ_TRA",
          registrationStatus: "PROPOSED",
          licensingStatus: "PENDING_ASSESSMENT",
          operatingStatus: "SIMULATION_ONLY",
          isSimulated: true,
        },
      ),
    );
    expect(brand.brandName).toBe("DATA HARAKA TZ");
    expect(brand.isSimulated).toBe(true);

    // 2. Initialize telecom provider catalogue & verify real fulfilment is disabled
    await withTenantDatabaseContext(principalMakerA, () =>
      ensureTelecomProviderCatalogue({ tenantId: tenantA, userId: makerA }, "TZ"),
    );

    // DB CHECK: mock provider can never be marked VERIFIED
    await expect(
      withTenantDatabaseContext(principalMakerA, () =>
        db
          .update(telecomProviders)
          .set({ integrationState: "VERIFIED" })
          .where(and(eq(telecomProviders.tenantId, tenantA), eq(telecomProviders.providerCode, "MOCK_TELECOM_SANDBOX"))),
      ),
    ).rejects.toThrow();

    // DB CHECK: real fulfilment cannot be enabled without verified contract/licensing/approval
    await expect(
      withTenantDatabaseContext(principalMakerA, () =>
        db
          .update(telecomProviders)
          .set({ realFulfilmentEnabled: true })
          .where(and(eq(telecomProviders.tenantId, tenantA), eq(telecomProviders.providerCode, "VODACOM_TZ"))),
      ),
    ).rejects.toThrow();

    // 3. Record source-attributed consumer-example operator policy
    await withTenantDatabaseContext(principalMakerA, () =>
      recordOperatorPolicy(
        { tenantId: tenantA, userId: makerA },
        {
          countryCode: "TZ",
          operatorCode: "VODACOM_TZ",
          ruleCode: "SIM_DAILY_CAP",
          ruleName: "Simulated daily cap example",
          ruleValue: { maxDailyMbPerRecipient: 10240, enforceInSimulation: true },
          policyScope: "CONSUMER_EXAMPLE",
          sourceCitation: "Simulated acceptance policy example (unverified)",
          effectiveFrom: "2026-01-01",
        },
      ),
    );

    // 4. Create supplier & enforce SoD verification
    const supplier = await withTenantDatabaseContext(principalMakerA, () =>
      createSupplier(
        { tenantId: tenantA, userId: makerA, isSimulated: true },
        {
          legalEntityId: entityA,
          code: "SUP-MOCK-TZ",
          name: "Simulated Wholesale Aggregator",
          supplierType: "AGGREGATOR",
          countryCode: "TZ",
          isSimulated: true,
        },
      ),
    );
    await expect(
      withTenantDatabaseContext(principalMakerA, () =>
        verifySupplier(
          { tenantId: tenantA, userId: makerA },
          { supplierId: supplier.id, contractRef: "SIM-CON-1", contractValidFrom: "2026-01-01", contractValidTo: "2027-01-01", activate: true },
        ),
      ),
    ).rejects.toThrow(/Separation of duties/);

    const verifiedSupplier = await withTenantDatabaseContext(principalCheckerA, () =>
      verifySupplier(
        { tenantId: tenantA, userId: checkerA },
        { supplierId: supplier.id, contractRef: "SIM-CON-1", contractValidFrom: "2026-01-01", contractValidTo: "2027-01-01", activate: true },
      ),
    );
    expect(verifiedSupplier.status).toBe("ACTIVE");

    // 5. Create telecom bundle SKU, enforce SoD approval & price revision versioning
    const draftProduct = await withTenantDatabaseContext(principalMakerA, () =>
      createProductDraft(
        { tenantId: tenantA, userId: makerA, isSimulated: true },
        {
          legalEntityId: entityA,
          sku: "DH-VODA-1GB-D",
          name: "Data Haraka 1GB Daily (Simulated)",
          category: "DATA_BUNDLE",
          productType: "TELECOM_BUNDLE",
          supplierId: verifiedSupplier.id,
          countryCode: "TZ",
          currency: "TZS",
          wholesaleCostMinor: "1300",
          retailPriceMinor: "1500",
          agentPriceMinor: "1450",
          minMarginBps: 500,
          maxDiscountBps: 1000,
          fulfilmentMethod: "TELECOM_API",
          telecomSpec: {
            operatorCode: "VODACOM_TZ",
            bundleSizeValue: "1",
            bundleUnit: "GB",
            validityLabel: "DAILY",
            validityHours: 24,
          },
        },
      ),
    );
    await expect(
      withTenantDatabaseContext(principalMakerA, () =>
        approveAndActivateProduct({ tenantId: tenantA, userId: makerA }, { productId: draftProduct.id, approvalRef: "SELF" }),
      ),
    ).rejects.toThrow(/Separation of duties/);

    const activeProduct = await withTenantDatabaseContext(principalCheckerA, () =>
      approveAndActivateProduct({ tenantId: tenantA, userId: checkerA }, { productId: draftProduct.id, approvalRef: "APR-SIM-1" }),
    );
    expect(activeProduct.status).toBe("ACTIVE");

    // Immutability check on commerce_product_versions
    await expect(
      withTenantDatabaseContext(principalMakerA, () =>
        db
          .update(commerceProductVersions)
          .set({ changeReason: "TAMPERED" })
          .where(eq(commerceProductVersions.productId, activeProduct.id)),
      ),
    ).rejects.toThrow();

    // 6. Onboard Master Agent -> Field Agent hierarchy & verify with SoD
    const masterAgent = await withTenantDatabaseContext(principalMakerA, () =>
      onboardAgent(
        { tenantId: tenantA, userId: makerA, isSimulated: true },
        {
          legalEntityId: entityA,
          agentCode: "MAST-DAR-01",
          displayName: "Dar Master Agent (Sim)",
          agentTier: "MASTER_AGENT",
          contactMsisdn: "0711000111",
          salesTargetMinor: "1000000",
          salesTargetUnits: 900,
        },
      ),
    );
    const superAgent = await withTenantDatabaseContext(principalMakerA, () =>
      onboardAgent(
        { tenantId: tenantA, userId: makerA, isSimulated: true },
        {
          legalEntityId: entityA,
          agentCode: "SUP-DAR-01",
          displayName: "Dar Super Agent (Sim)",
          agentTier: "SUPER_AGENT",
          parentAgentId: masterAgent.id,
          contactMsisdn: "0711000222",
        },
      ),
    );
    const fieldAgent = await withTenantDatabaseContext(principalCheckerA, async () => {
      const ag = await onboardAgent(
        { tenantId: tenantA, userId: makerA, isSimulated: true },
        {
          legalEntityId: entityA,
          agentCode: "AGT-DAR-01",
          displayName: "Kinondoni Field Agent (Sim)",
          agentTier: "AGENT",
          parentAgentId: superAgent.id,
          contactMsisdn: "0711000333",
        },
      );
      return verifyAgent({ tenantId: tenantA, userId: checkerA }, { agentId: ag.id, activate: true });
    });
    expect(fieldAgent.status).toBe("ACTIVE");

    // 7. Create & approve commission plan (SoD)
    const commPlan = await withTenantDatabaseContext(principalMakerA, () =>
      createCommissionPlan(
        { tenantId: tenantA, userId: makerA },
        {
          legalEntityId: entityA,
          code: "DH-STD-50",
          name: "TZS 50 Fixed Per Bundle (Sim)",
          ruleType: "FIXED",
          currency: "TZS",
          fixedAmountMinor: "50",
          effectiveFrom: "2026-01-01",
        },
      ),
    );
    const approvedPlan = await withTenantDatabaseContext(principalCheckerA, () =>
      approveCommissionPlan({ tenantId: tenantA, userId: checkerA }, commPlan.id),
    );
    expect(approvedPlan.status).toBe("ACTIVE");

    // 8. Operational float visibility account (DB CHECK blocks customer funds flag = true)
    const floatAcct = await withTenantDatabaseContext(principalMakerA, () =>
      createFloatAccount(
        { tenantId: tenantA, userId: makerA, isSimulated: true },
        {
          legalEntityId: entityA,
          accountKind: "AGENT_OPERATIONAL_FLOAT",
          agentId: fieldAgent.id,
          currency: "TZS",
          initialAvailableMinor: "500",
          lowThresholdMinor: "1000", // triggers LOW_OPERATIONAL_FLOAT alert!
        },
      ),
    );
    await expect(
      withTenantDatabaseContext(principalMakerA, () =>
        db
          .update(distributionFloatAccounts)
          .set({ isLegallyHeldCustomerFunds: true })
          .where(eq(distributionFloatAccounts.id, floatAcct.id)),
      ),
    ).rejects.toThrow();

    const floatReq = await withTenantDatabaseContext(principalMakerA, () =>
      requestFloatOperation(
        { tenantId: tenantA, userId: makerA },
        { floatAccountId: floatAcct.id, requestType: "REPLENISHMENT", currency: "TZS", amountMinor: "10000" },
      ),
    );
    await expect(
      withTenantDatabaseContext(principalMakerA, () =>
        decideFloatRequest({ tenantId: tenantA, userId: makerA }, { requestId: floatReq.id, approve: true }),
      ),
    ).rejects.toThrow(/Separation of duties/);
    const approvedFloat = await withTenantDatabaseContext(principalCheckerA, () =>
      decideFloatRequest({ tenantId: tenantA, userId: checkerA }, { requestId: floatReq.id, approve: true }),
    );
    expect(approvedFloat.status).toBe("APPROVED");

    // 9. Register customer (PDPA masked/hashed phone)
    const { customer } = await withTenantDatabaseContext(principalMakerA, () =>
      registerCustomer(
        { tenantId: tenantA, userId: makerA, isSimulated: true },
        {
          countryCode: "TZ",
          displayName: "Asha M. (Sim)",
          msisdn: "0712345678",
          preferredLanguage: "sw",
          transactionalConsent: true,
        },
      ),
    );
    expect(customer.msisdnMasked).toBe("+255 *** *** 678");

    // 10. Create order + idempotency replay protection
    const orderResult = await withTenantDatabaseContext(principalMakerA, () =>
      createCommerceOrder(
        { tenantId: tenantA, userId: makerA, isSimulated: true },
        {
          legalEntityId: entityA,
          brandId: brand.id,
          idempotencyKey: `IDEM-ORD-HAPPY-${suffix}`,
          customerId: customer.id,
          agentId: fieldAgent.id,
          productId: activeProduct.id,
          recipientMsisdn: "0712345678",
          channel: "WHATSAPP",
          commissionMinor: "50",
        },
      ),
    );
    const replay = await withTenantDatabaseContext(principalMakerA, () =>
      createCommerceOrder(
        { tenantId: tenantA, userId: makerA, isSimulated: true },
        {
          legalEntityId: entityA,
          brandId: brand.id,
          idempotencyKey: `IDEM-ORD-HAPPY-${suffix}`,
          customerId: customer.id,
          agentId: fieldAgent.id,
          productId: activeProduct.id,
          recipientMsisdn: "0712345678",
          channel: "WHATSAPP",
        },
      ),
    );
    expect(replay.idempotentReplay).toBe(true);
    expect(replay.order.id).toBe(orderResult.order.id);

    // Exception: block fulfilment before payment verification
    await expect(
      withTenantDatabaseContext(principalMakerA, () =>
        executeTelecomFulfilment(
          { tenantId: tenantA, userId: makerA },
          { orderId: orderResult.order.id, providerCode: "MOCK_TELECOM_SANDBOX", idempotencyKey: `IDEM-FUL-BLOCK-${suffix}` },
        ),
      ),
    ).rejects.toThrow(/expected VERIFIED/);

    // Exception: block real fulfilment when provider is NOT_CONFIGURED/disabled
    await withTenantDatabaseContext(principalMakerA, () =>
      transitionOrderLifecycle(
        { tenantId: tenantA, userId: makerA },
        { orderId: orderResult.order.id, axis: "PAYMENT", toStatus: "INITIATED", paymentReference: "SIM-PAY-1" },
      ),
    );
    await withTenantDatabaseContext(principalMakerA, () =>
      transitionOrderLifecycle(
        { tenantId: tenantA, userId: makerA },
        { orderId: orderResult.order.id, axis: "PAYMENT", toStatus: "VERIFIED", paymentReference: "SIM-PAY-1" },
      ),
    );
    await expect(
      withTenantDatabaseContext(principalMakerA, () =>
        executeTelecomFulfilment(
          { tenantId: tenantA, userId: makerA },
          { orderId: orderResult.order.id, providerCode: "VODACOM_TZ", idempotencyKey: `IDEM-FUL-REAL-${suffix}` },
        ),
      ),
    ).rejects.toThrow(/DISABLED/);

    // Happy fulfilment via MOCK_TELECOM_SANDBOX
    const fulfil = await withTenantDatabaseContext(principalMakerA, () =>
      executeTelecomFulfilment(
        { tenantId: tenantA, userId: makerA },
        {
          orderId: orderResult.order.id,
          providerCode: "MOCK_TELECOM_SANDBOX",
          idempotencyKey: `IDEM-FUL-HAPPY-${suffix}`,
          simulateOutcome: "SUCCEEDED",
        },
      ),
    );
    expect(fulfil.request.status).toBe("SUCCEEDED");
    expect(fulfil.request.isSimulated).toBe(true);

    // Complete order & verify non-posting financial evidence emitted
    const completed = await withTenantDatabaseContext(principalMakerA, () =>
      transitionOrderLifecycle(
        { tenantId: tenantA, userId: makerA },
        { orderId: orderResult.order.id, axis: "ORDER", toStatus: "COMPLETED", reason: "Simulated E2E complete" },
      ),
    );
    expect(completed.orderStatus).toBe("COMPLETED");

    // DB CHECK: commerce_financial_evidence.journals_posted cannot be true
    await expect(
      withTenantDatabaseContext(principalMakerA, () =>
        db
          .update(commerceFinancialEvidence)
          .set({ journalsPosted: true })
          .where(eq(commerceFinancialEvidence.orderId, completed.id)),
      ),
    ).rejects.toThrow();

    // Immutability check on commerce_order_events
    await expect(
      withTenantDatabaseContext(principalMakerA, () =>
        db
          .delete(commerceOrderEvents)
          .where(eq(commerceOrderEvents.orderId, completed.id)),
      ),
    ).rejects.toThrow();

    // Accrue commission + maker-checker settlement
    const { commission } = await withTenantDatabaseContext(principalMakerA, () =>
      accrueCommissionForOrder(
        { tenantId: tenantA, userId: makerA },
        {
          orderId: completed.id,
          agentId: fieldAgent.id,
          planId: approvedPlan.id,
          idempotencyKey: `IDEM-COMM-${suffix}`,
        },
      ),
    );
    expect(commission.amountMinor).toBe("50");

    const settlement = await withTenantDatabaseContext(principalMakerA, () =>
      prepareSettlement(
        { tenantId: tenantA, userId: makerA, isSimulated: true },
        {
          legalEntityId: entityA,
          settlementType: "AGENT_COMMISSION",
          agentId: fieldAgent.id,
          periodStart: "2026-12-01",
          periodEnd: "2026-12-31",
          currency: "TZS",
          grossAmountMinor: "50",
          idempotencyKey: `IDEM-SET-${suffix}`,
          submit: true,
        },
      ),
    );
    await expect(
      withTenantDatabaseContext(principalMakerA, () =>
        approveSettlement({ tenantId: tenantA, userId: makerA }, settlement.id),
      ),
    ).rejects.toThrow(/Separation of duties/);
    const approvedSettlement = await withTenantDatabaseContext(principalCheckerA, () =>
      approveSettlement({ tenantId: tenantA, userId: checkerA }, settlement.id),
    );
    expect(approvedSettlement.status).toBe("APPROVED");

    // Exception scenario: TIMEOUT_AMBIGUOUS routes strictly to MANUAL_REVIEW & creates deduplicated CRITICAL alert
    const orderAmbig = await withTenantDatabaseContext(principalMakerA, () =>
      createCommerceOrder(
        { tenantId: tenantA, userId: makerA, isSimulated: true },
        {
          legalEntityId: entityA,
          brandId: brand.id,
          idempotencyKey: `IDEM-ORD-AMBIG-${suffix}`,
          customerId: customer.id,
          agentId: fieldAgent.id,
          productId: activeProduct.id,
          recipientMsisdn: "0712345678",
          channel: "AGENT_PORTAL",
        },
      ),
    );
    await withTenantDatabaseContext(principalMakerA, () =>
      transitionOrderLifecycle(
        { tenantId: tenantA, userId: makerA },
        { orderId: orderAmbig.order.id, axis: "PAYMENT", toStatus: "VERIFIED", paymentReference: "SIM-PAY-AMBIG" },
      ),
    );
    const ambigRes = await withTenantDatabaseContext(principalMakerA, () =>
      executeTelecomFulfilment(
        { tenantId: tenantA, userId: makerA },
        {
          orderId: orderAmbig.order.id,
          providerCode: "MOCK_TELECOM_SANDBOX",
          idempotencyKey: `IDEM-FUL-AMBIG-${suffix}`,
          simulateOutcome: "TIMEOUT_AMBIGUOUS",
        },
      ),
    );
    expect(ambigRes.request.status).toBe("TIMEOUT_AMBIGUOUS");

    const [ambigOrder] = await withTenantDatabaseContext(principalMakerA, () =>
      db.select().from(commerceOrders).where(eq(commerceOrders.id, orderAmbig.order.id)),
    );
    expect(ambigOrder.orderStatus).toBe("MANUAL_REVIEW");

    // Commission reversal & support case
    const rev = await withTenantDatabaseContext(principalMakerA, () =>
      reverseCommission(
        { tenantId: tenantA, userId: makerA },
        { commissionId: commission.id, reason: "Simulated clawback test", idempotencyKey: `IDEM-REV-${suffix}` },
      ),
    );
    expect(rev.entryType).toBe("REVERSAL");

    const support = await withTenantDatabaseContext(principalMakerA, () =>
      createSupportCase(
        { tenantId: tenantA, userId: makerA },
        {
          customerId: customer.id,
          orderId: orderAmbig.order.id,
          channel: "WHATSAPP",
          category: "DELIVERY_DELAY",
          priority: "HIGH",
          summary: "Bundle delayed due to simulated gateway timeout",
        },
      ),
    );
    expect(support.status).toBe("OPEN");

    // Price revision increments version and forces DRAFT/PENDING_APPROVAL
    const revised = await withTenantDatabaseContext(principalMakerA, () =>
      reviseProductPrice(
        { tenantId: tenantA, userId: makerA },
        {
          productId: activeProduct.id,
          wholesaleCostMinor: "1300",
          retailPriceMinor: "1550",
          changeReason: "Simulated tariff update",
        },
      ),
    );
    expect(revised.version).toBe(2);
    expect(revised.status).toBe("DRAFT");
    expect(revised.approvalStatus).toBe("PENDING_APPROVAL");

    // RLS Tenant Isolation: Tenant B MUST see ZERO rows from Tenant A
    const tenantBOverview = await withTenantDatabaseContext(principalMakerB, () =>
      getCommerceExecutiveOverview(tenantB),
    );
    expect(tenantBOverview.totals.brands).toBe(0);
    expect(tenantBOverview.totals.ordersSampled).toBe(0);

    // Verify non-superuser RLS enforcement under beyu_runtime (unfiltered SELECT sees 0 rows of Tenant A from Tenant B)
    const rlsLeakCheck = await db.transaction(async (tx) => {
      await tx.execute(sql`SET LOCAL ROLE beyu_runtime`);
      await tx.execute(sql`SELECT set_config('beyu.current_tenant_ids', ${tenantB}, true)`);
      await tx.execute(sql`SELECT set_config('beyu.global_scope', 'off', true)`);
      const leakedOrders = await tx.execute(sql`SELECT id FROM commerce_orders`);
      const leakedBrands = await tx.execute(sql`SELECT id FROM commerce_brands`);
      return {
        orders: (leakedOrders.rows as Array<{ id: string }>).length,
        brands: (leakedBrands.rows as Array<{ id: string }>).length,
      };
    });
    expect(rlsLeakCheck.orders).toBe(0);
    expect(rlsLeakCheck.brands).toBe(0);

    // Verify Tenant A DOES see its own rows under beyu_runtime
    const rlsOwnCheck = await db.transaction(async (tx) => {
      await tx.execute(sql`SET LOCAL ROLE beyu_runtime`);
      await tx.execute(sql`SELECT set_config('beyu.current_tenant_ids', ${tenantA}, true)`);
      await tx.execute(sql`SELECT set_config('beyu.global_scope', 'off', true)`);
      const ownOrders = await tx.execute(sql`SELECT id FROM commerce_orders`);
      return (ownOrders.rows as Array<{ id: string }>).length;
    });
    expect(rlsOwnCheck).toBeGreaterThanOrEqual(2);

    // Also verify NOELIA alerts & read-only tools registered cleanly with sideEffects: NONE
    const openAlerts = await withTenantDatabaseContext(principalMakerA, () =>
      db.select().from(commerceAlerts).where(and(eq(commerceAlerts.tenantId, tenantA), eq(commerceAlerts.status, "OPEN"))),
    );
    expect(openAlerts.length).toBeGreaterThanOrEqual(1);
    await withTenantDatabaseContext(principalCheckerA, () =>
      disposeCommerceAlert({ tenantId: tenantA, userId: checkerA }, { alertId: openAlerts[0].id, status: "ACKNOWLEDGED" }),
    );

    const registry = createDefaultNoeliaToolRegistry();
    for (const name of [
      "commerce.overview.read",
      "commerce.distribution.read",
      "commerce.telecom.readiness",
      "commerce.scenario.simulate",
    ]) {
      const tool = registry.definition(name);
      expect(tool, `missing NOELIA tool ${name}`).toBeTruthy();
      expect(tool?.metadata.sideEffects).toBe("NONE");
    }

    // Verify Postgres raw query confirms CAP_POSTING untouched and journalsPosted = false
    const [capRow] = await db.execute(
      sql`SELECT activation_status FROM governance_capability_registry WHERE capability_code = 'CAP_POSTING'`,
    ).then((r) => r.rows as Array<{ activation_status: string }>);
    expect(capRow?.activation_status).not.toBe("ACTIVATED");
  });
});
