/**
 * BEYU OS — Noelia LEGAL INTELLIGENCE tools (X10THINK).
 *
 * Read-only advisory capability over the enterprise legal-document registry,
 * its lifecycle history and the legal-to-code consistency register. Same
 * canonical Noelia, same one tool registry, same RBAC/ABAC gate — this module
 * adds no new authorization path and no write path.
 *
 * WHAT NOELIA MAY DO HERE
 *   · search and report registry rows inside the caller's tenant scope;
 *   · report a document's lifecycle state and its audited transition history;
 *   · report registry counts and framework reconciliation (present/missing);
 *   · report legal-to-code consistency statuses, including AMENDMENT_PENDING.
 *
 * WHAT NOELIA MAY NOT DO HERE, AND WHY THERE IS NO TOOL FOR IT
 *   · transition a document, open a dispute, approve, or record a verdict —
 *     consequential legal movement is a human authority (`contracts:authority`)
 *     and the registry refuses machine-initiated consequential moves;
 *   · claim approval, execution, filing or registration — states are workflow
 *     positions reported exactly as stored, never asserted as legal effect;
 *   · invent a document, date, authority or statutory reference — missing rows
 *     are reported as absent.
 */
import { z } from "zod";
import type { NoeliaToolRegistry } from "./tool-registry";
import { noeliaToolOutputSchema } from "./default-tools";
import type { NoeliaFinding, ToolInvocationContext } from "./types";
import { readConsistencyLinks } from "@/lib/legal/consistency";
import { LEGAL_LIFECYCLE_STATES } from "@/lib/legal/lifecycle";
import { legalRegistrySummary, readLegalDocument, readLegalRegistry } from "@/lib/legal/registry";

const AUDIT = { event: "NOELIA_TOOL_INVOKED", objectType: "AI_DECISION" } as const;

const SearchInput = z
  .object({
    q: z.string().max(200).optional(),
    entityCode: z.string().max(60).optional(),
    jurisdictionCode: z.string().max(8).optional(),
    lifecycleState: z.enum(LEGAL_LIFECYCLE_STATES).optional(),
    category: z.string().max(2).optional(),
    inventoryId: z.string().max(20).optional(),
    limit: z.number().int().min(1).max(100).optional(),
  })
  .passthrough();

export function registerLegalIntelligenceTools(registry: NoeliaToolRegistry): void {
  /* ------------------------------------------------------------------ */
  /* Registry search                                                     */
  /* ------------------------------------------------------------------ */
  registry.register({
    name: "legal.registry.search",
    permission: "documents:registry.read",
    classification: "CONFIDENTIAL",
    risk: "LOW",
    description:
      "Search the enterprise legal-document registry (tenant-scoped): title, entity, jurisdiction, category, lifecycle state or inventory id. Reports rows exactly as governed; never invents a document.",
    metadata: {
      stableId: "cap-legal-registry-search",
      version: "1.0.0",
      ownerRole: "CHIEF_GOVERNANCE_OFFICER",
      domain: "LEGAL",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 5000,
      retryPolicy: { maxRetries: 1, backoffMs: 200 },
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: AUDIT,
      inputSchema: SearchInput,
      outputSchema: noeliaToolOutputSchema,
    },
    execute: async (context: ToolInvocationContext, input: unknown) => {
      const parsed = SearchInput.parse(input ?? {});
      const result = await readLegalRegistry(context.principal, {
        search: parsed.q ?? null,
        entityCode: parsed.entityCode ?? null,
        jurisdictionCode: parsed.jurisdictionCode ?? null,
        lifecycleState: parsed.lifecycleState ?? null,
        category: parsed.category ?? null,
        inventoryId: parsed.inventoryId ?? null,
        limit: parsed.limit ?? 25,
      });
      const findings: NoeliaFinding[] = result.items.slice(0, 50).map((row) => ({
        label: `${row.registryCode} — ${row.title}`,
        value: `state=${row.lifecycleState}; type=${row.documentType}; entity=${row.entityCode}; jurisdiction=${row.jurisdictionCode}${row.subJurisdiction ? `/${row.subJurisdiction}` : ""}${row.legalHold ? "; LEGAL_HOLD" : ""}`,
        kind: "FACT" as const,
        status: "OBSERVED" as const,
      }));
      return {
        headline:
          result.items.length === 0
            ? "No registry rows match this query"
            : `${result.items.length} registry row(s) match`,
        narrative:
          "Reported from the governed legal-document registry under the caller's tenant scope. Lifecycle states are workflow positions, not legal conclusions.",
        findings:
          findings.length > 0
            ? findings
            : [{ label: "Rows", value: "0 — no matching document in this tenant", kind: "FACT", status: "UNAVAILABLE" }],
        humanReviewRequired: false,
      };
    },
  });

  /* ------------------------------------------------------------------ */
  /* Lifecycle history                                                   */
  /* ------------------------------------------------------------------ */
  registry.register({
    name: "legal.registry.lifecycle",
    permission: "documents:registry.read",
    classification: "CONFIDENTIAL",
    risk: "LOW",
    description:
      "Report one legal document's registry record and its audited transition history (actor, reason, authority ref, evidence). Read-only: transitions are never performed by this tool.",
    metadata: {
      stableId: "cap-legal-registry-lifecycle",
      version: "1.0.0",
      ownerRole: "CHIEF_GOVERNANCE_OFFICER",
      domain: "LEGAL",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 5000,
      retryPolicy: { maxRetries: 1, backoffMs: 200 },
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: AUDIT,
      inputSchema: z.object({ registryId: z.string().min(1).max(100) }).passthrough(),
      outputSchema: noeliaToolOutputSchema,
    },
    execute: async (context: ToolInvocationContext, input: unknown) => {
      const { registryId } = z.object({ registryId: z.string().min(1).max(100) }).passthrough().parse(input ?? {});
      const { row, transitions } = await readLegalDocument(context.principal, registryId);
      const findings: NoeliaFinding[] = [
        {
          label: `${row.registryCode} — ${row.title}`,
          value: `state=${row.lifecycleState}; type=${row.documentType}; version=${row.version}; legalHold=${row.legalHold}`,
          kind: "FACT",
          status: "OBSERVED" as const,
        },
        ...transitions.slice(0, 30).map((t) => ({
          label: `${t.fromState} → ${t.toState}`,
          value: `${t.createdAt.toISOString()} by ${t.actorUserId}; reason: ${t.reason}${t.authorityRef ? `; authority: ${t.authorityRef}` : ""}${t.evidenceRefs.length ? `; evidence: ${t.evidenceRefs.join(", ")}` : ""}`,
          kind: "FACT" as const,
          status: "OBSERVED" as const,
        })),
      ];
      return {
        headline: `${row.registryCode} is at ${row.lifecycleState}`,
        narrative:
          transitions.length === 0
            ? "No transitions recorded yet — the document sits at its registration state."
            : `${transitions.length} audited transition(s) recorded. This is workflow history, not a legal opinion.`,
        findings,
        humanReviewRequired: false,
      };
    },
  });

  /* ------------------------------------------------------------------ */
  /* Registry summary + framework reconciliation                         */
  /* ------------------------------------------------------------------ */
  registry.register({
    name: "legal.registry.summary",
    permission: "documents:registry.read",
    classification: "CONFIDENTIAL",
    risk: "LOW",
    description:
      "Report registry counts by lifecycle state, entity and jurisdiction plus the institutional-framework reconciliation (expected vs present vs missing inventory ids). Missing rows are named, never hidden.",
    metadata: {
      stableId: "cap-legal-registry-summary",
      version: "1.0.0",
      ownerRole: "CHIEF_GOVERNANCE_OFFICER",
      domain: "LEGAL",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 5000,
      retryPolicy: { maxRetries: 1, backoffMs: 200 },
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: AUDIT,
      inputSchema: z.object({ asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).passthrough(),
      outputSchema: noeliaToolOutputSchema,
    },
    execute: async (context: ToolInvocationContext, input: unknown) => {
      const { asOf } = z
        .object({ asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() })
        .passthrough()
        .parse(input ?? {});
      const summary = await legalRegistrySummary(context.principal, asOf ?? new Date().toISOString().slice(0, 10));
      const stateFindings = Object.entries(summary.byState)
        .sort((a, b) => b[1] - a[1])
        .map(([state, n]) => ({
          label: `State ${state}`,
          value: String(n),
          kind: "FACT" as const,
          status: "OBSERVED" as const,
        }));
      return {
        headline: `${summary.total} governed legal document(s); framework ${summary.framework.present}/${summary.framework.expected} present`,
        narrative:
          summary.framework.missing.length === 0
            ? "Every institutional-framework inventory row is registered. States are workflow positions; nothing here asserts approval or execution."
            : `Missing inventory rows: ${summary.framework.missing.join(", ")}. A missing row is reported, not concealed.`,
        findings: [
          ...stateFindings,
          {
            label: "Framework reconciliation",
            value: `expected=${summary.framework.expected}; present=${summary.framework.present}; missing=${summary.framework.missing.length}`,
            kind: "FACT",
            status: summary.framework.missing.length === 0 ? "OBSERVED" : "UNAVAILABLE",
          },
          { label: "Legal hold", value: String(summary.legalHold), kind: "FACT", status: "OBSERVED" },
        ],
        humanReviewRequired: false,
      };
    },
  });

  /* ------------------------------------------------------------------ */
  /* Legal-to-code consistency                                           */
  /* ------------------------------------------------------------------ */
  registry.register({
    name: "legal.consistency.check",
    permission: "contracts:read",
    classification: "CONFIDENTIAL",
    risk: "LOW",
    description:
      "Report legal-to-code consistency links (clause-to-function mapping and verification status, including AMENDMENT_PENDING after an amendment). Read-only: verdicts are human determinations and are never recorded by this tool.",
    metadata: {
      stableId: "cap-legal-consistency-check",
      version: "1.0.0",
      ownerRole: "CHIEF_GOVERNANCE_OFFICER",
      domain: "LEGAL",
      sideEffects: "NONE",
      idempotent: true,
      timeoutMs: 5000,
      retryPolicy: { maxRetries: 1, backoffMs: 200 },
      jurisdictionRestrictions: null,
      entityRestrictions: "SCOPED",
      approvalRequirements: null,
      auditRequirements: AUDIT,
      inputSchema: z
        .object({
          legalDocumentId: z.string().max(100).optional(),
          smartContractId: z.string().max(100).optional(),
          status: z.string().max(40).optional(),
        })
        .passthrough(),
      outputSchema: noeliaToolOutputSchema,
    },
    execute: async (context: ToolInvocationContext, input: unknown) => {
      const parsed = z
        .object({
          legalDocumentId: z.string().max(100).optional(),
          smartContractId: z.string().max(100).optional(),
          status: z.string().max(40).optional(),
        })
        .passthrough()
        .parse(input ?? {});
      const { items } = await readConsistencyLinks(context.principal, {
        legalDocumentId: parsed.legalDocumentId ?? null,
        smartContractId: parsed.smartContractId ?? null,
        status: parsed.status ?? null,
      });
      const findings: NoeliaFinding[] = items.slice(0, 50).map((link) => ({
        label: `Contract ${link.smartContractId} ↔ document ${link.legalDocumentId} @ ${link.agreementVersion}`,
        value: `status=${link.consistencyStatus}; clauses=${link.clauseRefs.length}; functions=${link.executableFunctions.length}; unimplemented=${link.unimplementedProvisions.length}${link.lastReviewedAt ? `; lastReviewed=${link.lastReviewedAt.toISOString()}` : "; never reviewed"}`,
        kind: "FACT",
        status: "OBSERVED" as const,
      }));
      return {
        headline:
          items.length === 0
            ? "No consistency links match"
            : `${items.length} consistency link(s); ${items.filter((l) => l.consistencyStatus === "AMENDMENT_PENDING").length} pending amendment re-verification`,
        narrative:
          "Statuses are recorded human verification claims. AMENDMENT_PENDING means a linked legal document was amended and a human must re-verify before any CONSISTENT claim stands again.",
        findings:
          findings.length > 0
            ? findings
            : [{ label: "Links", value: "0 — none in this tenant/scope", kind: "FACT", status: "UNAVAILABLE" }],
        humanReviewRequired: false,
      };
    },
  });
}
