/**
 * BIEG-FMT — Single-Entry Multi-Register automation and standards
 * applicability acceptance tests (mandate Part XV §5, §7).
 *
 * Proves, against the real database:
 *   * repeated event delivery never creates duplicate destination records
 *     (at-most-once is structural — unique idempotency key),
 *   * one authorized lifecycle event generates the correct linked record at
 *     the correct stage (mapping + delivery handler),
 *   * approval gates block destination writes (exception, not record),
 *   * failed downstream processing is retried safely and dead-letters at the
 *     attempt budget — visible and recoverable, never lost,
 *   * replay after remediation delivers exactly once,
 *   * reconciliation exceptions cannot close without a resolution reference,
 *   * standards applicability: APPLICABLE requires evidence + approver, and
 *     requirement classifications are never blended.
 */
import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import {
  accountingPolicyRegister,
  automationDeliveries,
  dataDictionaryEntries,
  standardsControlMappings,
  integrationMappings,
  reconciliationExceptions,
  standardsApplicability,
} from "@/db/schema";
import {
  deliveryStatus,
  enqueueDelivery,
  failedDeliveries,
  mappingGateAllows,
  openExceptions,
  processDelivery,
  registerReconciliationException,
  replayDelivery,
  resolveReconciliationException,
} from "@/lib/international/automation";
import {
  applicableFrameworks,
  frameworkControlTrace,
  recordAccountingPolicy,
  recordApplicabilityAssessment,
  recordControlMapping,
} from "@/lib/international/standards";

const RUN = `AUT${Date.now().toString(36)}`.toUpperCase();
const TENANT = "TEN_BEYU_TZ";
const ENTITY = "LEN_BEYU_TZ_HOLDING";

const created = {
  mappings: [] as string[],
  deliveries: [] as string[],
  exceptions: [] as string[],
  dict: [] as string[],
  applicability: [] as string[],
  controlMappings: [] as string[],
  policies: [] as string[],
};

afterAll(async () => {
  for (const id of created.deliveries)
    await db.delete(automationDeliveries).where(eq(automationDeliveries.id, id));
  for (const id of created.mappings)
    await db.delete(integrationMappings).where(eq(integrationMappings.id, id));
  for (const id of created.exceptions)
    await db.delete(reconciliationExceptions).where(eq(reconciliationExceptions.id, id));
  for (const id of created.dict)
    await db.delete(dataDictionaryEntries).where(eq(dataDictionaryEntries.id, id));
  for (const id of created.policies)
    await db.delete(accountingPolicyRegister).where(eq(accountingPolicyRegister.id, id));
  for (const id of created.controlMappings)
    await db.delete(standardsControlMappings).where(eq(standardsControlMappings.id, id));
  for (const id of created.applicability)
    await db.delete(standardsApplicability).where(eq(standardsApplicability.id, id));
});

describe("BIEG-FMT automation delivery plane", () => {
  it("§5: repeated event delivery never duplicates the destination record", async () => {
    const mappingId = `IM_${RUN}_1`;
    await db.insert(integrationMappings).values({
      id: mappingId,
      tenantId: TENANT,
      mappingCode: `EMP-TO-HCM-${RUN}`,
      sourceRegister: "employee_registration",
      sourceEvent: "EMPLOYEE_REGISTERED",
      destinationRegister: "hcm_employee_master",
      triggerStage: "VERIFIED",
      validationRules: ["identity verified"],
      approvalGate: "NONE",
      effectiveFrom: "2026-01-01",
    });
    created.mappings.push(mappingId);

    // The destination "register" is a fixture table: deliveries themselves
    // carry the delivered record reference — the handler simulates the write.
    const records: string[] = [];
    const handler = async () => {
      const ref = `HCM-REC-${RUN}-${records.length + 1}`;
      records.push(ref);
      return ref;
    };

    // ONE event delivered THREE times (duplicate deliveries).
    const idemKey = `EVT-${RUN}-EMP1`;
    const e1 = await enqueueDelivery({
      tenantId: TENANT,
      eventId: `EVT_${RUN}_EMP1`,
      destinationRegister: "hcm_employee_master",
      idempotencyKey: idemKey,
      mappingId,
    });
    const e2 = await enqueueDelivery({
      tenantId: TENANT,
      eventId: `EVT_${RUN}_EMP1`,
      destinationRegister: "hcm_employee_master",
      idempotencyKey: idemKey,
      mappingId,
    });
    const e3 = await enqueueDelivery({
      tenantId: TENANT,
      eventId: `EVT_${RUN}_EMP1`,
      destinationRegister: "hcm_employee_master",
      idempotencyKey: idemKey,
      mappingId,
    });
    expect(e1.duplicate).toBe(false);
    expect(e2.duplicate).toBe(true);
    expect(e3.duplicate).toBe(true);
    expect(e2.id).toBe(e1.id);
    created.deliveries.push(e1.id);

    const p1 = await processDelivery({ deliveryId: e1.id, actor: `ENGINE_${RUN}`, handler });
    expect(p1.outcome).toBe("DELIVERED");
    // Re-processing a delivered delivery is a no-op: no second record.
    const p2 = await processDelivery({ deliveryId: e1.id, actor: `ENGINE_${RUN}`, handler });
    expect(p2.outcome).toBe("ALREADY_DELIVERED");
    expect(records).toHaveLength(1);

    const status = await deliveryStatus(e1.id);
    expect(status?.status).toBe("DELIVERED");
    expect(status?.deliveredRecordRef).toBe(records[0]);
  });

  it("§5: approval gates block destination writes; the failure is an exception, not a record", async () => {
    const mappingId = `IM_${RUN}_2`;
    await db.insert(integrationMappings).values({
      id: mappingId,
      tenantId: TENANT,
      mappingCode: `PO-TO-PAYABLE-${RUN}`,
      sourceRegister: "purchase_orders",
      sourceEvent: "PO_APPROVED",
      destinationRegister: "accounts_payable",
      triggerStage: "APPROVED",
      validationRules: ["approval complete"],
      approvalGate: "TWO_PERSON",
      effectiveFrom: "2026-01-01",
    });
    created.mappings.push(mappingId);

    const gate = await mappingGateAllows({ mappingId, approvalsSatisfied: false });
    expect(gate.allowed).toBe(false);

    const records: string[] = [];
    const enq = await enqueueDelivery({
      tenantId: TENANT,
      eventId: `EVT_${RUN}_PO1`,
      destinationRegister: "accounts_payable",
      idempotencyKey: `EVT-${RUN}-PO1`,
      mappingId,
    });
    created.deliveries.push(enq.id);
    const blocked = await processDelivery({
      deliveryId: enq.id,
      actor: `ENGINE_${RUN}`,
      handler: async () => {
        records.push("SHOULD_NOT_EXIST");
        return "SHOULD_NOT_EXIST";
      },
      approvalsSatisfied: false,
    });
    expect(blocked.outcome).toBe("BLOCKED_BY_GATE");
    expect(records).toHaveLength(0);

    // With approvals satisfied the same delivery proceeds.
    const allowed = await processDelivery({
      deliveryId: enq.id,
      actor: `ENGINE_${RUN}`,
      handler: async () => {
        const ref = `AP-${RUN}-1`;
        records.push(ref);
        return ref;
      },
      approvalsSatisfied: true,
    });
    expect(allowed.outcome).toBe("DELIVERED");
    expect(records).toHaveLength(1);
  });

  it("§5: failed downstream processing retries safely and dead-letters at budget", async () => {
    const enq = await enqueueDelivery({
      tenantId: TENANT,
      eventId: `EVT_${RUN}_FAIL1`,
      destinationRegister: "inventory",
      idempotencyKey: `EVT-${RUN}-FAIL1`,
      maxAttempts: 2,
    });
    created.deliveries.push(enq.id);
    const boom = async () => {
      throw new Error("downstream unavailable");
    };
    const r1 = await processDelivery({ deliveryId: enq.id, actor: `ENGINE_${RUN}`, handler: boom });
    expect(r1.outcome).toBe("FAILED");
    if (r1.outcome === "FAILED") {
      expect(r1.dead).toBe(false);
      expect(r1.attempt).toBe(1);
    }
    const r2 = await processDelivery({ deliveryId: enq.id, actor: `ENGINE_${RUN}`, handler: boom });
    expect(r2.outcome).toBe("FAILED");
    if (r2.outcome === "FAILED") expect(r2.dead).toBe(true);

    // Dead-lettered deliveries stay visible in the failure queue.
    const queue = await failedDeliveries(TENANT);
    expect(queue.some((q) => q.id === enq.id && q.status === "DEAD_LETTER")).toBe(true);

    // §5: corrections propagate through traceable replay — after remediation
    // the replay delivers exactly once.
    const delivered: string[] = [];
    const replay = await replayDelivery({
      deliveryId: enq.id,
      actor: `OPERATOR_${RUN}`,
      reason: "downstream restored",
      handler: async () => {
        const ref = `INV-${RUN}-1`;
        delivered.push(ref);
        return ref;
      },
    });
    expect(replay.outcome).toBe("DELIVERED");
    expect(delivered).toHaveLength(1);
    const again = await processDelivery({
      deliveryId: enq.id,
      actor: `ENGINE_${RUN}`,
      handler: async () => {
        delivered.push("DUPLICATE");
        return "DUPLICATE";
      },
    });
    expect(again.outcome).toBe("ALREADY_DELIVERED");
    expect(delivered).toHaveLength(1);
  });

  it("§5: reconciliation exceptions remain visible and require a resolution reference to close", async () => {
    const ex = await registerReconciliationException({
      tenantId: TENANT,
      domain: "AUTOMATION",
      reference: `RX-${RUN}`,
      description: "Destination register diverged from source after replay window",
      differenceAmount: "1500.00",
      currency: "TZS",
    });
    created.exceptions.push(ex.id);
    const open = await openExceptions(TENANT, "AUTOMATION");
    expect(open.some((o) => o.id === ex.id)).toBe(true);

    await expect(
      resolveReconciliationException({ id: ex.id, resolutionRef: "  " }),
    ).rejects.toThrow(/resolution reference/i);

    const resolved = await resolveReconciliationException({
      id: ex.id,
      resolutionRef: `RES-${RUN}`,
      evidenceRef: `EV-${RUN}`,
    });
    expect(resolved.status).toBe("RESOLVED");
    const stillOpen = await openExceptions(TENANT, "AUTOMATION");
    expect(stillOpen.some((o) => o.id === ex.id)).toBe(false);
  });
});

describe("BIEG-FMT standards applicability engine", () => {
  it("§7: APPLICABLE conclusions require evidence and an approver; classifications are never blended", async () => {
    await expect(
      recordApplicabilityAssessment({
        tenantId: TENANT,
        legalEntityId: ENTITY,
        frameworkCode: "ISO-IEC-27001",
        countryCode: "TZ",
        requirementClassification: "VOLUNTARY",
        applicabilityStatus: "APPLICABLE",
        decidedBy: `DECIDER_${RUN}`,
        effectiveFrom: "2026-01-01",
      }),
    ).rejects.toThrow(/evidence reference/i);

    await expect(
      recordApplicabilityAssessment({
        tenantId: TENANT,
        legalEntityId: ENTITY,
        frameworkCode: "ISO-IEC-27001",
        countryCode: "TZ",
        requirementClassification: "VOLUNTARY",
        applicabilityStatus: "APPLICABLE",
        evidenceRef: `EV-${RUN}`,
        decidedBy: `DECIDER_${RUN}`,
        effectiveFrom: "2026-01-01",
      }),
    ).rejects.toThrow(/requires an approver/i);

    const vol = await recordApplicabilityAssessment({
      tenantId: TENANT,
      legalEntityId: ENTITY,
      frameworkCode: "ISO-IEC-27001",
      countryCode: "TZ",
      entityLegalForm: "PRIVATE_COMPANY_LIMITED_BY_SHARES",
      sectorCode: "HOLDING",
      requirementClassification: "VOLUNTARY",
      applicabilityStatus: "APPLICABLE",
      evidenceRef: `EV-${RUN}-VOL`,
      decidedBy: `DECIDER_${RUN}`,
      reviewedBy: `REVIEWER_${RUN}`,
      approvedBy: `APPROVER_${RUN}`,
      effectiveFrom: "2026-01-01",
      nextReviewAt: "2027-01-01",
    });
    created.applicability.push(vol.id);

    // A statutory framework for the same entity records its OWN classification.
    const stat = await recordApplicabilityAssessment({
      tenantId: TENANT,
      legalEntityId: ENTITY,
      frameworkCode: "IFRS-10",
      countryCode: "TZ",
      requirementClassification: "LEGALLY_MANDATORY",
      applicabilityStatus: "UNDER_REVIEW",
      decidedBy: `DECIDER_${RUN}`,
      effectiveFrom: "2026-01-01",
    });
    created.applicability.push(stat.id);

    const list = await applicableFrameworks({
      tenantId: TENANT,
      legalEntityId: ENTITY,
      asOfDate: "2026-12-08",
    });
    const voluntary = list.find((f) => f.frameworkCode === "ISO-IEC-27001");
    expect(voluntary?.requirementClassification).toBe("VOLUNTARY");
    // UNDER_REVIEW rows are not presented as decided applicability.
    expect(list.find((f) => f.frameworkCode === "IFRS-10")).toBeUndefined();
    expect(vol.id).toBeTruthy();
    expect(stat.applicabilityStatus).toBe("UNDER_REVIEW");
  });

  it("§7: control mappings form the traceability matrix and are not compliance claims", async () => {
    const map = await recordControlMapping({
      tenantId: TENANT,
      frameworkCode: "ISO-IEC-27001",
      requirementRef: "A.5.1 (fixture)",
      requirementDescription: "Policies for information security (fixture mapping)",
      controlObjective: "Information security policy is defined and approved",
      controlRequirement: "Policy register entry with approval evidence",
      systemModule: "BEYU OS Governance",
      dataElement: "policy_register.approval_reference",
      processRef: "POLICY_MANAGEMENT",
      controlOwnerRole: "GROUP_CISO",
      evidenceRequirement: "Approved policy document + approval resolution",
      testingMethod: "Inspection of approval evidence",
      effectiveFrom: "2026-01-01",
    });
    created.controlMappings.push(map.id);
    const trace = await frameworkControlTrace("ISO-IEC-27001");
    const row = trace.find((t) => t.id === map.id);
    expect(row).toBeDefined();
    expect(row?.deficiencyStatus).toBe("NOT_TESTED");
    expect(row?.testingMethod).toBe("Inspection of approval evidence");
  });

  it("§7: accounting policies are approval-gated and versioned", async () => {
    await expect(
      recordAccountingPolicy({
        tenantId: TENANT,
        policyCode: `POL-REV-${RUN}`,
        topic: "Revenue recognition",
        standardCode: "IFRS-15",
        policyChoice: "Point-in-time over time per performance obligations (fixture)",
        effectiveFrom: "2026-01-01",
        status: "ACTIVE",
      }),
    ).rejects.toThrow(/approval reference/i);

    const draft = await recordAccountingPolicy({
      tenantId: TENANT,
      policyCode: `POL-REV-${RUN}`,
      topic: "Revenue recognition",
      standardCode: "IFRS-15",
      policyChoice: "Fixture policy choice",
      appliesToEntities: [ENTITY],
      effectiveFrom: "2026-01-01",
      status: "DRAFT",
    });
    created.policies.push(draft.id);
    expect(draft.status).toBe("DRAFT");

    const active = await recordAccountingPolicy({
      tenantId: TENANT,
      policyCode: `POL-REV-${RUN}-V2`,
      topic: "Revenue recognition",
      standardCode: "IFRS-15",
      policyChoice: "Fixture approved choice",
      effectiveFrom: "2026-07-01",
      supersedesId: draft.id,
      approvalReference: `BR-RES-${RUN}`,
      approvedBy: `APPROVER_${RUN}`,
      status: "ACTIVE",
    });
    created.policies.push(active.id);
    expect(active.status).toBe("ACTIVE");
  });

  it("§7: the data dictionary records owner, steward and source of truth", async () => {
    const id = `DD_${RUN}`;
    await db.insert(dataDictionaryEntries).values({
      id,
      tenantId: TENANT,
      canonicalId: `CANON_${RUN}`,
      businessMeaning: "Fixture canonical field for acceptance testing",
      dataType: "text",
      ownerRole: "GROUP_DATA_STEWARD",
      stewardRole: "FINANCE_DATA_STEWARD",
      sourceOfTruth: "FINANCE_OS/ledger_accounts.code",
      classification: "INTERNAL",
      permittedDestinations: ["GROUP_REPORTING"],
      accessScope: "TENANT",
    });
    created.dict.push(id);
    const [row] = await db
      .select()
      .from(dataDictionaryEntries)
      .where(eq(dataDictionaryEntries.id, id));
    expect(row.sourceOfTruth).toBe("FINANCE_OS/ledger_accounts.code");
    expect(row.ownerRole).toBe("GROUP_DATA_STEWARD");
  });
});
