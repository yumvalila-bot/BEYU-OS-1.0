import { z } from "zod";
import { NOELIA_ANALYSIS_TYPES } from "./types";
import { NoeliaToolRegistry } from "./tool-registry";
import type { NoeliaFinding, NoeliaSource } from "./types";
import { BeyuNoeliaReadService } from "./read-services";
import { BeyuNoeliaAnalyticsService } from "./analytics-service";
import { BeyuNoeliaWorkforceService } from "./workforce-service";
import { BeyuNoeliaLegalService } from "./legal-service";
import { BeyuNoeliaHealthBoundary } from "./health-boundary";
import { BeyuNoeliaMemoryService, TAX_LEGAL_AUTHORITY_INPUT } from "./enterprise-memory";
import { BeyuNoeliaModelGateway } from "./model-gateway";
import { BeyuNoeliaAiPlatformService } from "./ai-platform";
import { registerFoundationTools } from "@/lib/foundation/noelia-tools";
import { registerFamilyOfficeTools } from "@/lib/family/office/noelia-tools";
import { registerAgricultureExportTools } from "@/lib/noelia/agriculture-export-tools";
import { registerVizTools } from "@/lib/viz/noelia-tools";
import { registerEnterpriseIntelligenceTools } from "@/lib/noelia/enterprise-intelligence-tools";
import { registerLegalIntelligenceTools } from "@/lib/noelia/legal-intelligence-tools";
import { registerMcmTools } from "@/lib/noelia/mcm-tools";
import { registerCommerceTools } from "@/lib/noelia/commerce-tools";
import { registerCognitiveCoreTools } from "@/lib/noelia/cognitive/tools";
import { can } from "@/lib/authz";
import { draftWithNoelia } from "@/lib/communications/noelia-service";

/**
 * Runtime envelope passed to every plan step: the question being asked.
 * Tools that take no structured input still declare this envelope so the
 * contract is explicit and unknown extra shapes never pass silently.
 */
const NOELIA_TOOL_ENVELOPE = z.object({ question: z.string().optional() }).passthrough().optional();

/**
 * Shared output contract for every registered capability. The registry
 * validates handler output against this shape after execution and DENIES
 * (OUTPUT_INVALID) on structural corruption — malformed output is never
 * propagated to a caller.
 */
export const noeliaToolOutputSchema = z.object({
  findings: z.array(z.object({
    label: z.string(),
    value: z.string(),
    kind: z.enum(["FACT", "INFERENCE", "RECOMMENDATION"]),
    status: z.string().optional(),
    metricCode: z.string().nullable().optional(),
    horizon: z.string().nullable().optional(),
    confidence: z.number().nullable().optional(),
    provenance: z.string().nullable().optional(),
  }).passthrough()).optional(),
  sources: z.array(z.object({
    kind: z.string(),
    ref: z.string(),
    label: z.string(),
    authority: z.string(),
  }).passthrough()).optional(),
  headline: z.string().optional(),
  narrative: z.string().optional(),
  confidence: z.number().optional(),
  humanReviewRequired: z.boolean().optional(),
  metrics: z.array(z.object({
    code: z.string(),
    label: z.string(),
    value: z.string(),
    status: z.string(),
    confidence: z.number().nullable(),
    source: z.string().nullable(),
    period: z.string().nullable(),
    trend: z.enum(["UP", "DOWN", "FLAT", "UNKNOWN"]),
  }).passthrough()).optional(),
  recommendations: z.array(z.object({ id: z.string() }).passthrough()).optional(),
  alternatives: z.array(z.string()).optional(),
  risks: z.array(z.string()).optional(),
  assumptions: z.array(z.string()).optional(),
  uncertainty: z.array(z.string()).optional(),
  limitations: z.array(z.string()).optional(),
  whatWouldChangeRecommendation: z.array(z.string()).optional(),
  observedFacts: z.array(z.string()).optional(),
  derivedConclusions: z.array(z.string()).optional(),
  forecasts: z.array(z.string()).optional(),
  scenarios: z.array(z.string()).optional(),
  whatIsMissing: z.array(z.string()).optional(),
  requiresHumanDecision: z.array(z.string()).optional(),
  deteriorating: z.array(z.string()).optional(),
  improving: z.array(z.string()).optional(),
  managementAttentionRequired: z.array(z.string()).optional(),
  opportunities: z.array(z.string()).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
}).passthrough();

/**
 * Build the production registry. Handlers are BEYU service adapters only.
 *
 * Every capability carries the full governed contract (stable id, version,
 * owner role, domain, side effects, idempotency, timeout, retry, jurisdiction
 * and entity restrictions, approval and audit requirements). Unknown tools,
 * unknown capabilities and unregistered handlers DENY.
 */
export function createDefaultNoeliaToolRegistry(
  services = new BeyuNoeliaReadService(),
  analytics = new BeyuNoeliaAnalyticsService(),
  workforce = new BeyuNoeliaWorkforceService(),
  legal = new BeyuNoeliaLegalService(),
  health = new BeyuNoeliaHealthBoundary(),
  memory = new BeyuNoeliaMemoryService(),
  models = new BeyuNoeliaModelGateway(),
  aiPlatform = new BeyuNoeliaAiPlatformService(),
): NoeliaToolRegistry {
  const registry = new NoeliaToolRegistry();

  /* ---------------- Finance OS intelligence ---------------- */

  registry.register({
    name: "finance.treasury.aggregate",
    permission: "finance:treasury.read",
    classification: "RESTRICTED",
    risk: "LOW",
    description: "Aggregate authorized treasury positions through Finance OS.",
    metadata: {
      stableId: "cap-finance-treasury-aggregate",
      version: "1.0.0",
      ownerRole: "GROUP_CFO",
      domain: "FINANCE",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: { maxRetries: 1, backoffMs: 200 },
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: NOELIA_TOOL_ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context) => services.treasury(context),
  });
  registry.register({
    name: "finance.capital.pipeline",
    permission: "finance:capital.read",
    classification: "CONFIDENTIAL",
    risk: "LOW",
    description: "Read the authorized capital request pipeline through Finance OS.",
    metadata: {
      stableId: "cap-finance-capital-pipeline",
      version: "1.0.0",
      ownerRole: "GROUP_CFO",
      domain: "FINANCE",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: { maxRetries: 1, backoffMs: 200 },
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: NOELIA_TOOL_ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context) => services.capitalPipeline(context),
  });
  registry.register({
    name: "finance.waterfall.latest",
    permission: "finance:waterfall.read",
    classification: "RESTRICTED",
    risk: "LOW",
    description: "Read the latest authorized waterfall result through Finance OS.",
    metadata: {
      stableId: "cap-finance-waterfall-latest",
      version: "1.0.0",
      ownerRole: "GROUP_CFO",
      domain: "FINANCE",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: { maxRetries: 1, backoffMs: 200 },
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: NOELIA_TOOL_ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context) => services.latestWaterfall(context),
  });
  registry.register({
    name: "finance.cash.position",
    permission: "finance:treasury.read",
    classification: "RESTRICTED",
    risk: "LOW",
    description: "Canonical cash position through the Finance OS treasury engine.",
    metadata: {
      stableId: "cap-finance-cash-position",
      version: "1.0.0",
      ownerRole: "GROUP_CFO",
      domain: "FINANCE",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: { maxRetries: 1, backoffMs: 200 },
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: NOELIA_TOOL_ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context) => analytics.kpiAnalysis(context),
  });
  registry.register({
    name: "finance.maturity.profile",
    permission: "finance:treasury.read",
    classification: "RESTRICTED",
    risk: "LOW",
    description: "Maturity profile through the Finance OS treasury engine (honest DATA_NOT_AVAILABLE).",
    metadata: {
      stableId: "cap-finance-maturity-profile",
      version: "1.0.0",
      ownerRole: "GROUP_CFO",
      domain: "FINANCE",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: NOELIA_TOOL_ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: async (context) => {
      const treasury = await analytics.loadTreasuryForTool(context);
      return {
        headline: treasury.length
          ? "Maturity profile is DATA_NOT_AVAILABLE: positions carry no maturity information."
          : "Maturity profile is UNAVAILABLE: no treasury positions in scope.",
        findings: [{
          label: "Maturity profile",
          value: "DATA_NOT_AVAILABLE",
          kind: "INFERENCE",
          status: "UNAVAILABLE",
        }],
        narrative: "treasury_positions has no maturity/tenor column; deriving a ladder from account type would be fabrication.",
        confidence: 0.4,
      };
    },
  });
  registry.register({
    name: "finance.fx.view",
    permission: "finance:treasury.read",
    classification: "RESTRICTED",
    risk: "LOW",
    description: "FX resolution through the Finance OS FX engine (honest REQUIRES_AUTHORITY).",
    metadata: {
      stableId: "cap-finance-fx-view",
      version: "1.0.0",
      ownerRole: "GROUP_CFO",
      domain: "FINANCE",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: z.object({
        fromCurrency: z.string().length(3).toUpperCase(),
        toCurrency: z.string().length(3).toUpperCase(),
      }),
      outputSchema: noeliaToolOutputSchema,
    },
    execute: async (context, input) => {
      const { fromCurrency, toCurrency } = z.object({
        fromCurrency: z.string().length(3).toUpperCase(),
        toCurrency: z.string().length(3).toUpperCase(),
      }).parse(input ?? {});
      const { resolveRate } = await import("@/lib/finance/fx");
      const result = await resolveRate({
        fromCurrency,
        toCurrency,
        asOf: new Date().toISOString().slice(0, 10),
        governedRates: [],
      });
      const rate = result.usable ? result.rate?.rate : null;
      return {
        headline: rate !== null
          ? `FX ${fromCurrency}→${toCurrency} resolves ${rate}.`
          : `FX ${fromCurrency}→${toCurrency} requires authority.`,
        findings: [{
          label: "FX resolution",
          value: rate ?? "REQUIRES_AUTHORITY",
          kind: rate !== null ? "FACT" : "INFERENCE",
          status: rate !== null ? "OBSERVED" : "REQUIRES_HUMAN_REVIEW",
        }],
        narrative: result.reason,
        confidence: rate !== null ? 0.9 : 0.6,
        humanReviewRequired: rate === null,
      };
    },
  });
  registry.register({
    name: "finance.reconciliation.status",
    permission: "finance:ledger.read",
    classification: "RESTRICTED",
    risk: "LOW",
    description: "Treasury-to-ledger reconciliation status through Finance OS.",
    metadata: {
      stableId: "cap-finance-reconciliation-status",
      version: "1.0.0",
      ownerRole: "GROUP_CFO",
      domain: "FINANCE",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: NOELIA_TOOL_ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: async (context) => {
      const { reconcileTreasuryToLedger } = await import("@/lib/finance/reconciliation");
      const result = await reconcileTreasuryToLedger(context.target.tenantId);
      const reconciled = result.status === "RECONCILED";
      return {
        headline: reconciled
          ? "Treasury reconciles to ledger."
          : `Reconciliation state: ${result.status}.`,
        findings: [{
          label: "Reconciliation",
          value: result.status,
          kind: reconciled ? "FACT" : "INFERENCE",
          status: reconciled ? "OBSERVED" : "REQUIRES_HUMAN_REVIEW",
        }],
        narrative: result.reason,
        confidence: 0.85,
        humanReviewRequired: !reconciled,
      };
    },
  });

  /* ---------------- Risk / compliance / governance ---------------- */

  registry.register({
    name: "risk.register.query",
    permission: "risk:register.read",
    classification: "CONFIDENTIAL",
    risk: "LOW",
    description: "Read authorized risk register evidence.",
    metadata: {
      stableId: "cap-risk-register-query",
      version: "1.0.0",
      ownerRole: "CHIEF_RISK_COMPLIANCE",
      domain: "RISK",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: { maxRetries: 1, backoffMs: 200 },
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: NOELIA_TOOL_ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context) => services.riskRegister(context),
  });
  registry.register({
    name: "risk.analysis",
    permission: "risk:register.read",
    classification: "CONFIDENTIAL",
    risk: "LOW",
    description: "Deterministic risk analysis over the canonical risk register.",
    metadata: {
      stableId: "cap-risk-analysis",
      version: "1.0.0",
      ownerRole: "CHIEF_RISK_COMPLIANCE",
      domain: "RISK",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: { maxRetries: 1, backoffMs: 200 },
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: NOELIA_TOOL_ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context) => analytics.riskAnalysis(context),
  });
  registry.register({
    name: "compliance.obligation.query",
    permission: "compliance:obligation.read",
    classification: "CONFIDENTIAL",
    risk: "LOW",
    description: "Read authorized obligations and confirmed assessments.",
    metadata: {
      stableId: "cap-compliance-obligation-query",
      version: "1.0.0",
      ownerRole: "CHIEF_RISK_COMPLIANCE",
      domain: "COMPLIANCE",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: { maxRetries: 1, backoffMs: 200 },
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: NOELIA_TOOL_ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context) => services.compliance(context),
  });
  registry.register({
    name: "compliance.analysis",
    permission: "compliance:obligation.read",
    classification: "CONFIDENTIAL",
    risk: "LOW",
    description: "Deterministic compliance analysis over confirmed obligations.",
    metadata: {
      stableId: "cap-compliance-analysis",
      version: "1.0.0",
      ownerRole: "CHIEF_RISK_COMPLIANCE",
      domain: "COMPLIANCE",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: NOELIA_TOOL_ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context) => analytics.complianceAnalysis(context),
  });

  /* ---------------- Analytics dispatcher (17 governed types) ---------------- */

  registry.register({
    name: "analytics.run",
    permission: "ai:analytics.read",
    classification: "CONFIDENTIAL",
    risk: "LOW",
    description: "Governed analytics dispatcher over the 17 canonical analysis types; every measure comes from a specialist engine with scope pushdown.",
    metadata: {
      stableId: "cap-analytics-run",
      version: "1.0.0",
      ownerRole: "GROUP_CFO",
      domain: "ANALYTICS",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 30000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      outputSchema: noeliaToolOutputSchema,
      inputSchema: z.object({
        analysisType: z.enum(NOELIA_ANALYSIS_TYPES),
        options: z.record(z.string(), z.unknown()).optional(),
      }).strict(),
    },
    execute: (context, input) => {
      const { analysisType, options } = z.object({
        analysisType: z.enum(NOELIA_ANALYSIS_TYPES),
        options: z.record(z.string(), z.unknown()).optional(),
      }).parse(input ?? {});
      return analytics.analyze(analysisType, context, options ?? {});
    },
  });

  registry.register({
    name: "governance.resolution.query",
    permission: "governance:resolution.read",
    classification: "RESTRICTED",
    risk: "LOW",
    description: "Read authorized resolution evidence.",
    metadata: {
      stableId: "cap-governance-resolution-query",
      version: "1.0.0",
      ownerRole: "CHIEF_GOVERNANCE_OFFICER",
      domain: "GOVERNANCE",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: { maxRetries: 1, backoffMs: 200 },
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: NOELIA_TOOL_ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context) => services.governance(context),
  });

  registry.register({
    name: "governance.strategic.objectives",
    permission: "governance:resolution.read",
    classification: "RESTRICTED",
    risk: "LOW",
    description: "Read strategic objectives with DERIVED progress (current vs governed target); evidence, never authority.",
    metadata: {
      stableId: "cap-governance-strategic-objectives",
      version: "1.0.0",
      ownerRole: "GROUP_CEO",
      domain: "GOVERNANCE",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: NOELIA_TOOL_ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context) => services.strategicObjectives(context),
  });

  /* ---------------- Tax / legal intelligence ---------------- */

  registry.register({
    name: "tax.knowledge.query",
    permission: "finance:tax.read",
    classification: "CONFIDENTIAL",
    risk: "LOW",
    description: "Read authoritative tax intelligence for an explicit country, regional or subnational jurisdiction; historical as-of queries supported.",
    metadata: {
      stableId: "cap-tax-knowledge-query",
      version: "1.1.0",
      ownerRole: "GROUP_CFO",
      domain: "TAX",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: z.object({
        question: z.string().min(1).max(500),
        jurisdictionCode: z.string().regex(/^[A-Z][A-Z0-9_]{1,11}$/),
        asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      }).strict(),
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context, input) => legal.knowledge(context, { ...(input as Record<string, unknown>), domain: "TAX" }),
  });
  registry.register({
    name: "tax.computation.explain",
    permission: "finance:tax.read",
    classification: "CONFIDENTIAL",
    risk: "LOW",
    description: "Explain a persisted FINANCE_OS tax calculation, its source evidence, filing deadlines and compliance risks. Does not approve or submit returns.",
    metadata: {
      stableId: "cap-tax-computation-explain",
      version: "1.0.0",
      ownerRole: "GROUP_CFO",
      domain: "TAX",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: z.object({ draftId: z.string().min(1).max(128) }).strict(),
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context, input) => legal.taxComputation(context, input),
  });

  registry.register({
    name: "legal.knowledge.query",
    permission: "legal:matter.read",
    classification: "RESTRICTED",
    risk: "LOW",
    description: "Jurisdiction-aware legal knowledge retrieval; unknown authority fails closed.",
    metadata: {
      stableId: "cap-legal-knowledge-query",
      version: "1.1.0",
      ownerRole: "CHIEF_GOVERNANCE_OFFICER",
      domain: "LEGAL",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: z.object({
        question: z.string().min(1).max(500),
        jurisdictionCode: z.string().regex(/^[A-Z][A-Z0-9_]{1,11}$/).optional(),
        asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        domain: z.enum(["LEGAL", "TAX"]).default("LEGAL"),
      }).strict(),
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context, input) => legal.knowledge(context, input),
  });
  registry.register({
    name: "legal.authority.status",
    permission: "legal:matter.read",
    classification: "RESTRICTED",
    risk: "LOW",
    description: "Authority status for a cited legal/tax source; unknown authorities fail closed.",
    metadata: {
      stableId: "cap-legal-authority-status",
      version: "1.1.0",
      ownerRole: "CHIEF_GOVERNANCE_OFFICER",
      domain: "LEGAL",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: z.object({
        citation: z.string().min(2).max(200),
        jurisdictionCode: z.string().regex(/^[A-Z][A-Z0-9_]{1,11}$/).optional(),
      }).strict(),
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context, input) => legal.authorityStatus(context, input),
  });

  /* ---------------- HCM intelligence ---------------- */

  registry.register({
    name: "hcm.employee.aggregate",
    permission: "hcm:employee.read",
    classification: "CONFIDENTIAL",
    risk: "LOW",
    description: "Aggregate workforce through the canonical HCM service.",
    metadata: {
      stableId: "cap-hcm-employee-aggregate",
      version: "1.0.0",
      ownerRole: "HCM_DIRECTOR",
      domain: "HCM",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: { maxRetries: 1, backoffMs: 200 },
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: NOELIA_TOOL_ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context) => services.workforce(context),
  });
  registry.register({
    name: "hcm.workforce.observe",
    permission: "hcm:employee.read",
    classification: "CONFIDENTIAL",
    risk: "LOW",
    description: "Canonical workforce observation (headcount, status, occupancy).",
    metadata: {
      stableId: "cap-hcm-workforce-observe",
      version: "1.0.0",
      ownerRole: "HCM_DIRECTOR",
      domain: "HCM",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: NOELIA_TOOL_ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context) => workforce.observe(context),
  });
  registry.register({
    name: "hcm.organization.structure",
    permission: "hcm:employee.read",
    classification: "CONFIDENTIAL",
    risk: "LOW",
    description: "Canonical organizational structure through HCM.",
    metadata: {
      stableId: "cap-hcm-organization-structure",
      version: "1.0.0",
      ownerRole: "HCM_DIRECTOR",
      domain: "HCM",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: NOELIA_TOOL_ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context) => workforce.organization(context),
  });
  registry.register({
    name: "hcm.workforce.quality",
    permission: "hcm:employee.read",
    classification: "CONFIDENTIAL",
    risk: "LOW",
    description: "Workforce data-quality assessment through HCM observe.",
    metadata: {
      stableId: "cap-hcm-workforce-quality",
      version: "1.0.0",
      ownerRole: "HCM_DIRECTOR",
      domain: "HCM",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: NOELIA_TOOL_ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context) => workforce.quality(context),
  });
  registry.register({
    name: "hcm.turnover.analyze",
    permission: "hcm:employee.read",
    classification: "CONFIDENTIAL",
    risk: "LOW",
    description: "Turnover analysis from employment-event history; UNAVAILABLE where no history exists.",
    metadata: {
      stableId: "cap-hcm-turnover-analyze",
      version: "1.0.0",
      ownerRole: "HCM_DIRECTOR",
      domain: "HCM",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: NOELIA_TOOL_ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context) => workforce.turnover(context),
  });
  registry.register({
    name: "hcm.succession.signals",
    permission: "hcm:employee.read",
    classification: "CONFIDENTIAL",
    risk: "LOW",
    description: "Succession-relevant signals from organizational structure; no invented readiness scores.",
    metadata: {
      stableId: "cap-hcm-succession-signals",
      version: "1.0.0",
      ownerRole: "HCM_DIRECTOR",
      domain: "HCM",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: NOELIA_TOOL_ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context) => workforce.successionSignals(context),
  });

  /* ---------------- Health OS boundary ---------------- */

  registry.register({
    name: "health.runtime.status",
    permission: "ai:noelia.query",
    classification: "CONFIDENTIAL",
    risk: "LOW",
    description: "Health OS integration boundary: reports registered runtime status; never fabricates clinical data.",
    metadata: {
      stableId: "cap-health-runtime-status",
      version: "1.0.0",
      ownerRole: "PLATFORM_ADMIN",
      domain: "HEALTH",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "NONE",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: NOELIA_TOOL_ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context) => health.status(context),
  });

  /* ---------------- Agriculture OS observation ---------------- */

  registry.register({
    name: "agriculture.operations.observe",
    permission: "agriculture:data.read",
    classification: "CONFIDENTIAL",
    risk: "LOW",
    description: "Observe Agriculture OS operational counts. Never posts journals or executes capital.",
    metadata: {
      stableId: "cap-agriculture-operations-observe",
      version: "1.0.0",
      ownerRole: "SECTOR_OPERATOR",
      domain: "AGRICULTURE",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: { maxRetries: 1, backoffMs: 200 },
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: NOELIA_TOOL_ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context) => services.agriculture(context),
  });

  /* ---------------- Ujenzi OS observation ---------------- */

  registry.register({
    name: "ujenzi.operations.observe",
    permission: "ujenzi:data.read",
    classification: "CONFIDENTIAL",
    risk: "LOW",
    description: "Observe Ujenzi OS construction operational counts. Never posts journals, certifies payments or approves changes.",
    metadata: {
      stableId: "cap-ujenzi-operations-observe",
      version: "1.0.0",
      ownerRole: "SECTOR_OPERATOR",
      domain: "UJENZI",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: { maxRetries: 1, backoffMs: 200 },
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: NOELIA_TOOL_ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context) => services.ujenzi(context),
  });

  /* ---------------- Knowledge / RAG / memory ---------------- */

  registry.register({
    name: "knowledge.rag.search",
    permission: "ai:noelia.query",
    classification: "CONFIDENTIAL",
    risk: "LOW",
    description: "Retrieve governed, scoped and classification-filtered knowledge.",
    metadata: {
      stableId: "cap-knowledge-rag-search",
      version: "1.0.0",
      ownerRole: "CHIEF_GOVERNANCE_OFFICER",
      domain: "KNOWLEDGE",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: { maxRetries: 1, backoffMs: 200 },
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: NOELIA_TOOL_ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context, input) => services.knowledge(context, input),
  });
  registry.register({
    name: "knowledge.ingest",
    permission: "ai:knowledge.ingest",
    classification: "CONFIDENTIAL",
    risk: "HIGH",
    approverRole: "CHIEF_GOVERNANCE_OFFICER",
    description: "Register an immutable governed knowledge source UNDER_REVIEW; publication is a separate action.",
    metadata: {
      stableId: "cap-knowledge-ingest",
      version: "1.1.0",
      ownerRole: "CHIEF_GOVERNANCE_OFFICER",
      domain: "KNOWLEDGE",
      sideEffects: "DOMAIN_WRITE",
      idempotent: false,
      timeoutMs: 10000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: { approverRole: "CHIEF_GOVERNANCE_OFFICER", reason: "Knowledge registration becomes governed retrieval content." },
      auditRequirements: { event: "NOELIA_KNOWLEDGE_INGESTED", objectType: "KNOWLEDGE_SOURCE" },
      outputSchema: noeliaToolOutputSchema,
      inputSchema: z.object({
        code: z.string().min(3).max(64),
        title: z.string().min(3).max(200),
        domain: z.string().min(2).max(40),
        content: z.string().min(10).max(20000),
        sourceUri: z.string().url().optional(),
        jurisdictionCode: z.string().regex(/^[A-Z][A-Z0-9_]{1,11}$/).optional(),
        scopeType: z.enum(["GLOBAL", "ENTERPRISE", "TENANT", "ENTITY", "COUNTRY"]),
        classification: z.enum(["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED", "HIGHLY_RESTRICTED"]),
        version: z.string().min(1).max(40).default("1.0.0"),
        effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        reviewDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        expiresAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
        provenance: z.string().min(3).max(500),
        keywords: z.array(z.string().min(1).max(40)).max(30).default([]),
        taxLegalAuthority: TAX_LEGAL_AUTHORITY_INPUT.optional(),
      }).strict(),
    },
    execute: (context, input) => memory.ingestKnowledge(context, input),
  });
  registry.register({
    name: "knowledge.replace",
    permission: "ai:knowledge.ingest",
    classification: "CONFIDENTIAL",
    risk: "HIGH",
    approverRole: "CHIEF_GOVERNANCE_OFFICER",
    description: "Prepare an immutable UNDER_REVIEW replacement bound to the authoritative predecessor digest/version.",
    metadata: {
      stableId: "cap-knowledge-replace",
      version: "1.1.0",
      ownerRole: "CHIEF_GOVERNANCE_OFFICER",
      domain: "KNOWLEDGE",
      sideEffects: "DOMAIN_WRITE",
      idempotent: false,
      timeoutMs: 10000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: { approverRole: "CHIEF_GOVERNANCE_OFFICER", reason: "Replacement must bind the immutable predecessor and remain under review." },
      auditRequirements: { event: "NOELIA_KNOWLEDGE_REPLACEMENT_PREPARED", objectType: "KNOWLEDGE_SOURCE" },
      outputSchema: noeliaToolOutputSchema,
      inputSchema: z.object({
        supersedesCode: z.string().min(3).max(64),
        expectedDigest: z.string().length(64),
        expectedVersion: z.string().min(1).max(40),
        replacement: z.object({
          code: z.string().min(3).max(64),
          title: z.string().min(3).max(200),
          domain: z.string().min(2).max(40),
          content: z.string().min(10).max(20000),
          sourceUri: z.string().url().optional(),
          jurisdictionCode: z.string().regex(/^[A-Z][A-Z0-9_]{1,11}$/).optional(),
          scopeType: z.enum(["GLOBAL", "ENTERPRISE", "TENANT", "ENTITY", "COUNTRY"]),
          classification: z.enum(["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED", "HIGHLY_RESTRICTED"]),
          version: z.string().min(1).max(40),
          effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          reviewDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          expiresAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
          provenance: z.string().min(3).max(500),
          keywords: z.array(z.string().min(1).max(40)).max(30).default([]),
          taxLegalAuthority: TAX_LEGAL_AUTHORITY_INPUT.optional(),
        }).strict(),
      }).strict(),
    },
    execute: (context, input) => memory.prepareReplacement(context, input),
  });
  registry.register({
    name: "knowledge.publish",
    permission: "ai:knowledge.ingest",
    classification: "RESTRICTED",
    risk: "HIGH",
    approverRole: "CHIEF_GOVERNANCE_OFFICER",
    description: "Publish reviewed knowledge as AUTHORITATIVE with exact digest/version and replacement checks.",
    metadata: {
      stableId: "cap-knowledge-publish",
      version: "1.0.0",
      ownerRole: "CHIEF_GOVERNANCE_OFFICER",
      domain: "KNOWLEDGE",
      sideEffects: "DOMAIN_WRITE",
      idempotent: false,
      timeoutMs: 10000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: { approverRole: "CHIEF_GOVERNANCE_OFFICER", reason: "Authoritative publication is separate from registration and binds exact content." },
      auditRequirements: { event: "NOELIA_KNOWLEDGE_PUBLISHED", objectType: "KNOWLEDGE_SOURCE" },
      outputSchema: noeliaToolOutputSchema,
      inputSchema: z.object({
        code: z.string().min(3).max(64),
        expectedDigest: z.string().length(64),
        expectedVersion: z.string().min(1).max(40),
        expectedSupersededDigest: z.string().length(64).optional(),
        expectedSupersededVersion: z.string().min(1).max(40).optional(),
      }).strict(),
    },
    execute: (context, input) => memory.publishKnowledge(context, input),
  });
  registry.register({
    name: "communications.message.draft",
    permission: "communications:message.send",
    classification: "INTERNAL",
    risk: "LOW",
    description: "Prepare a message draft for human review. It cannot send; a second person must approve any send.",
    metadata: {
      stableId: "cap-communications-message-draft",
      version: "1.0.0",
      ownerRole: "CHIEF_GOVERNANCE_OFFICER",
      domain: "COMMUNICATIONS",
      sideEffects: "AUDIT_ONLY",
      idempotent: false,
      timeoutMs: 10000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      outputSchema: noeliaToolOutputSchema,
      inputSchema: z.object({
        contactId: z.string().max(60).optional(),
        channel: z.enum(["WHATSAPP", "SMS", "EMAIL", "IN_APP", "INTERNAL"]),
        messageType: z.string().min(2).max(50),
        purpose: z.string().min(2).max(30).default("TRANSACTIONAL"),
        context: z.record(z.string(), z.unknown()).default({}),
        originalMessage: z.string().max(10000).optional(),
        language: z.string().max(10).optional(),
      }).strict(),
    },
    execute: async (context, input) => {
      const request = input as Omit<Parameters<typeof draftWithNoelia>[0], "tenantId">;
      const draft = await draftWithNoelia(
        { ...request, tenantId: context.target.tenantId },
        { userId: context.principal.userId, tenantId: context.target.tenantId },
      );
      return {
        headline: "Draft prepared. It needs approval by a second person before sending.",
        metadata: { draft },
        humanReviewRequired: true,
      };
    },
  });
  registry.register({
    name: "memory.read",
    permission: "ai:memory.read",
    classification: "RESTRICTED",
    risk: "LOW",
    description: "Read governed enterprise memory within the resolved scope and clearance.",
    metadata: {
      stableId: "cap-memory-read",
      version: "1.0.0",
      ownerRole: "CHIEF_GOVERNANCE_OFFICER",
      domain: "MEMORY",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      outputSchema: noeliaToolOutputSchema,
      inputSchema: z.object({
        query: z.string().min(1).max(500),
        memoryClass: z.string().max(60).optional(),
        limit: z.number().int().min(1).max(50).default(10),
      }).strict(),
    },
    execute: (context, input) => memory.search(context, input),
  });
  registry.register({
    name: "memory.write",
    permission: "ai:memory.write",
    classification: "RESTRICTED",
    risk: "LOW",
    description: "Write governed enterprise memory owned by the requesting principal.",
    metadata: {
      stableId: "cap-memory-write",
      version: "1.0.0",
      ownerRole: "CHIEF_GOVERNANCE_OFFICER",
      domain: "MEMORY",
      sideEffects: "DOMAIN_WRITE",
      idempotent: false,
      timeoutMs: 10000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_MEMORY_WRITTEN", objectType: "ENTERPRISE_MEMORY" },
      outputSchema: noeliaToolOutputSchema,
      inputSchema: z.object({
        memoryClass: z.string().min(3).max(60),
        content: z.string().min(5).max(10000),
        classification: z.enum(["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED", "HIGHLY_RESTRICTED"]),
        legalEntityId: z.string().nullable().optional(),
        countryCode: z.string().length(2).nullable().optional(),
        expiresAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
        retentionCode: z.string().min(2).max(40).default("STANDARD"),
        legalHold: z.boolean().default(false),
        metadata: z.record(z.string(), z.unknown()).default({}),
      }).strict(),
    },
    execute: (context, input) => memory.write(context, input),
  });

  /* ---------------- Model gateway ---------------- */

  registry.register({
    name: "model.registry.read",
    permission: "ai:model.registry.read",
    classification: "INTERNAL",
    risk: "LOW",
    description: "Read the governed model registry (approved models and providers).",
    metadata: {
      stableId: "cap-model-registry-read",
      version: "1.0.0",
      ownerRole: "PLATFORM_ADMIN",
      domain: "AI",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "NONE",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: NOELIA_TOOL_ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context) => models.registry(context),
  });

  /* ---------------- Noelia AI platform (schema 0023) ---------------- */

  registry.register({
    name: "ai.identity.read",
    permission: "ai:identity.read",
    classification: "INTERNAL",
    risk: "LOW",
    description: "Read the canonical BEYU AI identity registry (e.g. NOELIA).",
    metadata: {
      stableId: "cap-ai-identity-read",
      version: "1.0.0",
      ownerRole: "AI_GOVERNANCE_OFFICER",
      domain: "AI",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "NONE",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: NOELIA_TOOL_ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context) => aiPlatform.identity(context),
  });
  registry.register({
    name: "ai.providers.list",
    permission: "ai:provider.registry.read",
    classification: "INTERNAL",
    risk: "LOW",
    description: "List the governed AI provider registry; external providers always reported as optional/inactive unless activated.",
    metadata: {
      stableId: "cap-ai-providers-list",
      version: "1.0.0",
      ownerRole: "AI_GOVERNANCE_OFFICER",
      domain: "AI",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "NONE",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: NOELIA_TOOL_ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context) => aiPlatform.providers(context),
  });
  registry.register({
    name: "ai.evaluations.list",
    permission: "ai:evaluation.read",
    classification: "INTERNAL",
    risk: "LOW",
    description: "List governed model evaluation evidence (evidence, not certificates).",
    metadata: {
      stableId: "cap-ai-evaluations-list",
      version: "1.0.0",
      ownerRole: "AI_GOVERNANCE_OFFICER",
      domain: "AI",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "NONE",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: NOELIA_TOOL_ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context) => aiPlatform.evaluations(context),
  });
  registry.register({
    name: "ai.risk.register.list",
    permission: "ai:risk.register.read",
    classification: "RESTRICTED",
    risk: "LOW",
    description: "Read the BEYU AI risk register.",
    metadata: {
      stableId: "cap-ai-risk-register-list",
      version: "1.0.0",
      ownerRole: "AI_GOVERNANCE_OFFICER",
      domain: "AI",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "NONE",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: NOELIA_TOOL_ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context) => aiPlatform.riskRegister(context),
  });
  registry.register({
    name: "ai.incidents.list",
    permission: "ai:incident.manage",
    classification: "RESTRICTED",
    risk: "LOW",
    description: "List AI incidents visible in the requesting tenant scope.",
    metadata: {
      stableId: "cap-ai-incidents-list",
      version: "1.0.0",
      ownerRole: "AI_SECURITY_OFFICER",
      domain: "AI",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: NOELIA_TOOL_ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context) => aiPlatform.incidents(context),
  });
  registry.register({
    name: "ai.killswitch.list",
    permission: "ai:killswitch.manage",
    classification: "RESTRICTED",
    risk: "LOW",
    description: "List active and historical kill switch records.",
    metadata: {
      stableId: "cap-ai-killswitch-list",
      version: "1.0.0",
      ownerRole: "AI_SECURITY_OFFICER",
      domain: "AI",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: NOELIA_TOOL_ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context) => aiPlatform.killSwitches(context),
  });
  registry.register({
    name: "ai.routing.decisions.list",
    permission: "ai:model.router.read",
    classification: "RESTRICTED",
    risk: "LOW",
    description: "Read non-sensitive model routing decision metadata within the requesting tenant scope.",
    metadata: {
      stableId: "cap-ai-routing-decisions-list",
      version: "1.0.0",
      ownerRole: "AI_GOVERNANCE_OFFICER",
      domain: "AI",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: NOELIA_TOOL_ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context) => aiPlatform.routingDecisions(context),
  });
  registry.register({
    name: "ai.model.route",
    permission: "ai:model.registry.read",
    classification: "RESTRICTED",
    risk: "LOW",
    description: "Deterministically route a capability to a governed model; fails closed when no approved model satisfies the context.",
    metadata: {
      stableId: "cap-ai-model-route",
      version: "1.0.0",
      ownerRole: "AI_GOVERNANCE_OFFICER",
      domain: "AI",
      sideEffects: "DOMAIN_WRITE",
      idempotent: false,
      timeoutMs: 10000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_ROUTING_DECISION" },
      inputSchema: z.object({
        task: z.string().min(2).max(200),
        capability: z.string().min(2).max(100),
        classification: z.enum(["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED", "HIGHLY_RESTRICTED"]),
        riskLevel: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).default("LOW"),
        legalEntityId: z.string().nullable().optional(),
        countryCode: z.string().length(2).nullable().optional(),
        osId: z.string().nullable().optional(),
      }).strict(),
      outputSchema: noeliaToolOutputSchema,
    },
    execute: (context, input) => {
      const parsed = z.object({
        task: z.string().min(2).max(200),
        capability: z.string().min(2).max(100),
        classification: z.enum(["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED", "HIGHLY_RESTRICTED"]),
        riskLevel: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).default("LOW"),
        legalEntityId: z.string().nullable().optional(),
        countryCode: z.string().length(2).nullable().optional(),
        osId: z.string().nullable().optional(),
      }).parse(input ?? {});
      return aiPlatform.routeOutput(context, {
        tenantId: context.target.tenantId,
        legalEntityId: parsed.legalEntityId ?? context.target.legalEntityId,
        countryCode: parsed.countryCode ?? context.target.countryCode,
        osId: parsed.osId ?? null,
        task: parsed.task,
        capability: parsed.capability,
        classification: parsed.classification,
        riskLevel: parsed.riskLevel,
      });
    },
  });

  /* ---------------- Cross-OS intelligence ---------------- */

  registry.register({
    name: "cross.os.intelligence",
    permission: "ai:analytics.read",
    classification: "CONFIDENTIAL",
    risk: "LOW",
    description: "Cross-OS aggregation; every domain independently authorized; cross-tenant DENY.",
    metadata: {
      stableId: "cap-cross-os-intelligence",
      version: "1.0.0",
      ownerRole: "GROUP_CEO",
      domain: "CROSS_OS",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 15000,
      retryPolicy: null,
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      outputSchema: noeliaToolOutputSchema,
      inputSchema: z.object({
        domains: z.array(z.enum([
          "FINANCE", "HCM", "HEALTH", "AGRICULTURE", "TAX", "LEGAL",
          "RISK", "COMPLIANCE", "GOVERNANCE", "FOUNDATION", "FAMILY_OFFICE", "TRUST",
          "MULTI_COMPANY",
        ])).min(2).max(10),
        focus: z.string().max(300).optional(),
      }).strict(),
    },
    execute: async (context, input) => {
      const { domains } = z.object({
        domains: z.array(z.enum([
          "FINANCE", "HCM", "HEALTH", "AGRICULTURE", "TAX", "LEGAL",
          "RISK", "COMPLIANCE", "GOVERNANCE", "FOUNDATION", "FAMILY_OFFICE", "TRUST",
          "MULTI_COMPANY",
        ])).min(2).max(10),
        focus: z.string().max(300).optional(),
      }).parse(input ?? {});
      // Each domain must be independently authorized: possessing one domain's
      // permission never implies another's. Domains without a registered
      // governed capability report UNAVAILABLE — never fabricated findings.
      const domainPermission: Record<string, string> = {
        FINANCE: "finance:treasury.read",
        HCM: "hcm:employee.read",
        HEALTH: "ai:noelia.query",
        AGRICULTURE: "agriculture:data.read",
        RISK: "risk:register.read",
        COMPLIANCE: "compliance:obligation.read",
        GOVERNANCE: "governance:resolution.read",
        TAX: "finance:tax.read",
        LEGAL: "legal:matter.read",
        MULTI_COMPANY: "mcm:company.read",
      };
      const toolByDomain: Record<string, string> = {
        FINANCE: "finance.treasury.aggregate",
        HCM: "hcm.workforce.observe",
        HEALTH: "health.runtime.status",
        AGRICULTURE: "agriculture.operations.observe",
        UJENZI: "ujenzi.operations.observe",
        RISK: "risk.register.query",
        COMPLIANCE: "compliance.obligation.query",
        GOVERNANCE: "governance.resolution.query",
        TAX: "tax.knowledge.query",
        LEGAL: "legal.knowledge.query",
        MULTI_COMPANY: "mcm.portfolio.hierarchy",
      };
      const findings: NoeliaFinding[] = [];
      const sources: NoeliaSource[] = [];
      const denied: string[] = [];
      const unavailable: string[] = [];
      for (const domain of domains) {
        const tool = toolByDomain[domain];
        if (!tool) {
          // No governed capability is registered for this domain in the
          // canonical registry; intelligence is UNAVAILABLE, never invented.
          unavailable.push(domain);
          findings.push({
            label: `${domain} intelligence`,
            value: "No governed capability registered; UNAVAILABLE.",
            kind: "INFERENCE",
            status: "UNAVAILABLE",
            provenance: "CROSS_OS:REGISTRY",
          });
          continue;
        }
        const permission = domainPermission[domain] as Parameters<typeof can>[1];
        const access = can(context.principal, permission, {
          tenantId: context.target.tenantId,
          entityId: context.target.legalEntityId,
          countryCode: context.target.countryCode,
        });
        if (!access.allowed) {
          denied.push(`${domain}:${access.reason.split(":")[0]}`);
          continue;
        }
        const result = await registry.invoke(tool, context, {});
        if (!result.allowed) {
          denied.push(`${domain}:${result.decision.code}`);
          continue;
        }
        findings.push(...(result.output.findings ?? []).map((f) => ({ ...f, provenance: `${domain}:${f.provenance ?? "tool"}` })));
        sources.push(...(result.output.sources ?? []));
      }
      return {
        headline: denied.length || unavailable.length
          ? `Cross-OS view assembled with ${denied.length} domain(s) denied and ${unavailable.length} unavailable.`
          : "Cross-OS view assembled.",
        findings,
        sources,
        metadata: { domains, denied, unavailable },
        confidence: sources.length > 0 ? 0.8 : 0.4,
        humanReviewRequired: denied.length > 0,
      };
    },
  });

  /* ---------------- Government Integration Fabric (read-only) ---------------- */
  // Noelia may READ the government integration registry to analyze compliance
  // posture and PREPARE submissions. It can NEVER transmit to a government
  // system: no tool carries government:submission.manage, so autonomous
  // government action is structurally unreachable (§31 — Noelia cannot claim
  // "submitted" because it cannot submit).
  registry.register({
    name: "government.integration.status",
    permission: "government:integration.read",
    classification: "CONFIDENTIAL",
    risk: "LOW",
    description: "Read the government integration registry: per-agency verified status, blockers and adapter state. Read-only; submission requires a human with government:submission.manage.",
    metadata: {
      stableId: "cap-government-integration-status",
      version: "1.0.0",
      ownerRole: "CHIEF_RISK_COMPLIANCE",
      domain: "COMPLIANCE",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 8000,
      retryPolicy: { maxRetries: 1, backoffMs: 200 },
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" },
      inputSchema: NOELIA_TOOL_ENVELOPE,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: async () => {
      const { db } = await import("@/db");
      const { governmentAgencies } = await import("@/db/schema");
      const rows = await db.select().from(governmentAgencies);
      const findings: NoeliaFinding[] = rows.map((row) => ({
        label: `${row.code} — ${row.name}`,
        value: `${row.integrationStatus}${row.blockedReason ? ` (${row.blockedReason})` : ""}`,
        kind: "FACT" as const,
        status: "OBSERVED" as const,
        provenance: "government_agencies registry",
      }));
      const sources: NoeliaSource[] = rows.map((row) => ({
        kind: "REGISTRY",
        ref: `government_agencies/${row.code}`,
        label: row.name,
        authority: row.officialDocsUrl ?? "BEYU Government Integration Registry",
      }));
      const live = rows.filter((r) => r.integrationStatus === "LIVE").length;
      const blocked = rows.filter((r) => r.integrationStatus === "EXTERNAL_BLOCKED").length;
      const pending = rows.filter((r) => r.integrationStatus === "CONTRACT_PENDING").length;
      return {
        headline: `Government integrations: ${live} live, ${blocked} externally blocked, ${pending} contract-pending of ${rows.length} registered.`,
        narrative:
          "Statuses are read from the governed registry; a status claiming external verification requires recorded evidence and, for production, a recorded human approval (database CHECK constraints).",
        findings,
        sources,
        confidence: 1,
        humanReviewRequired: false,
      };
    },
  });

  /* ---------------- Foundation organization intelligence (read-only + drafts) ---------------- */
  registerFoundationTools(registry);
  /**
   * Family Office capital, wealth & generational capabilities. These extend the
   * canonical Noelia identity with domain tools; they are not a second AI system.
   * All are sideEffects NONE — approve, transfer, execute and CAP_POSTING have no
   * tool path here and remain human-governed.
   */
  registerFamilyOfficeTools(registry);
  /**
   * Agriculture OS Food Export intelligence — governed, read-only, no hold release,
   * no shipment authorization, no Finance posting.
   */
  registerAgricultureExportTools(registry);
  /**
   * Universal Dimensional Graphics Foundation — ONE shared capability (NOT an
   * OS): governed, read-only visualization intelligence (dimension registry
   * explainer + authorized scene summarizer). No scene creation, no twin
   * registration, no export and no sector mutation has a tool path; those
   * remain human-governed. CAP_POSTING stays LOCKED.
   */
  registerVizTools(registry);
  /**
   * Enterprise intelligence expansion (§26) — governed FINANCE intelligence and valuation, private
   * capital, capital formation, PRICING and HCM compensation capability. Every tool is sideEffects
   * NONE: approval, posting and payment have no Noelia tool path and remain human-governed.
   */
  registerEnterpriseIntelligenceTools(registry);
  /**
   * Legal intelligence (X10THINK) — governed, read-only tools over the
   * enterprise legal-document registry, its audited lifecycle history and the
   * legal-to-code consistency register. Every tool is sideEffects NONE:
   * transitions, approvals, dispute opening and consistency verdicts have no
   * Noelia tool path and remain human-governed (`contracts:authority`).
   */
  registerLegalIntelligenceTools(registry);
  /**
   * Multi-Company Management — governed, read-only portfolio intelligence. The
   * tools are adapters over `src/lib/mcm/read-services.ts`, so the entity
   * boundary is decided in exactly one place. Every tool is sideEffects NONE:
   * company creation, lifecycle transitions, ownership validation, statutory
   * filing, intercompany reconciliation, consolidation runs, capital proposals
   * and module mutations have no Noelia tool path and remain human-governed.
   */
  registerMcmTools(registry);
  /**
   * Enterprise Commerce, Distribution & Telecom — read-only advisory tools.
   * Every tool is sideEffects NONE and explicitly labels outputs RECORDED,
   * DERIVED, SIMULATED, or UNAVAILABLE. Order creation, payment verification,
   * telecom fulfilment, settlement approval and posting have no Noelia tool path.
   */
  registerCommerceTools(registry);
  /**
   * NOELIA COGNITIVE CORE — the eight-brain unified intelligence ecosystem.
   *
   * These capabilities (world model, knowledge graph, decision memory, the
   * Intelligence Council, strategic simulation, evaluation posture, personal
   * context and operational awareness) are registered in the ONE registry so
   * they pass through the ONE authorization gate. Every one is sideEffects NONE:
   * the cognitive core observes and advises; it never mutates an authoritative
   * record, posts a transaction, approves an action or widens its own authority.
   */
  registerCognitiveCoreTools(registry);

  return registry;
}
