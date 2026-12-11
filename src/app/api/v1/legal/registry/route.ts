import { z } from "zod";
import { apiError, apiOk, guarded, parseBody, withIdempotency } from "@/lib/api";
import { LEGAL_CATEGORIES, LEGAL_DOCUMENT_TYPES, LEGAL_LIFECYCLE_STATES, REGISTRY_ENTITY_CODES, SUB_JURISDICTIONS } from "@/lib/legal/lifecycle";
import { readLegalRegistry, registerLegalDocument } from "@/lib/legal/registry";
import { legalRefusal } from "../_shared";

export const dynamic = "force-dynamic";

const CreateSchema = z.object({
  title: z.string().trim().min(1).max(300),
  documentType: z.enum(LEGAL_DOCUMENT_TYPES),
  category: z.enum(LEGAL_CATEGORIES).optional(),
  entityCode: z.enum(REGISTRY_ENTITY_CODES),
  parentEntityCode: z.enum(REGISTRY_ENTITY_CODES).nullish(),
  country: z.string().trim().length(2).nullish(),
  jurisdictionCode: z.string().trim().min(2).max(8).nullish(),
  subJurisdiction: z.enum(SUB_JURISDICTIONS).nullish(),
  governingLaw: z.string().trim().max(200).nullish(),
  regulatoryAuthority: z.string().trim().max(200).nullish(),
  responsibleDepartment: z.string().trim().max(100).nullish(),
  responsibleOfficerRole: z.string().trim().max(60).nullish(),
  ownerRef: z.string().trim().max(100).nullish(),
  counterparties: z.array(z.string().trim().min(1).max(300)).max(100).optional(),
  classification: z.enum(["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED", "HIGHLY_RESTRICTED"]).optional(),
  version: z.string().trim().max(20).optional(),
  inventoryId: z.string().trim().max(20).nullish(),
  source: z.enum(["FRAMEWORK", "NATIVE", "EXTERNAL"]).optional(),
  frameworkDisposition: z.string().trim().max(40).nullish(),
  frameworkNote: z.string().trim().max(4000).nullish(),
  approvalAuthority: z.string().trim().max(300).nullish(),
  legalReviewAuthority: z.string().trim().max(300).nullish(),
  documentId: z.string().trim().max(100).nullish(),
  createdDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  renewalDueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  reviewDueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  retentionPolicyCode: z.string().trim().max(60).nullish(),
  retentionPeriodMonths: z.number().int().nonnegative().nullish(),
  relatedDocuments: z.array(z.string().trim().min(1).max(100)).max(100).optional(),
  relatedContracts: z.array(z.string().trim().min(1).max(100)).max(100).optional(),
  relatedResolutions: z.array(z.string().trim().min(1).max(100)).max(100).optional(),
  relatedApprovals: z.array(z.string().trim().min(1).max(100)).max(100).optional(),
  relatedOpinions: z.array(z.string().trim().min(1).max(100)).max(100).optional(),
  relatedObligations: z.array(z.string().trim().min(1).max(100)).max(100).optional(),
  relatedSmartContracts: z.array(z.string().trim().min(1).max(100)).max(100).optional(),
});

/**
 * GET /api/v1/legal/registry — the enterprise legal-document register with
 * entity / jurisdiction / category / state facets. Read-only, tenant-scoped,
 * RLS-backed; deny by default.
 */
export async function GET(request: Request) {
  return guarded(
    request,
    {
      permission: "documents:registry.read",
      action: "legal.registry.read",
      audit: { objectType: "LEGAL_DOCUMENT" },
    },
    async (ctx) => {
      const q = new URL(request.url).searchParams;
      try {
        const result = await readLegalRegistry(ctx.principal, {
          entityCode: q.get("entityCode"),
          jurisdictionCode: q.get("jurisdictionCode"),
          subJurisdiction: q.get("subJurisdiction"),
          category: q.get("category"),
          lifecycleState: q.get("lifecycleState"),
          documentType: q.get("documentType"),
          inventoryId: q.get("inventoryId"),
          search: q.get("q"),
          legalHold: q.get("legalHold") === null ? null : q.get("legalHold") === "true",
          limit: q.get("limit") ? Number(q.get("limit")) : undefined,
          offset: q.get("offset") ? Number(q.get("offset")) : undefined,
        });
        return apiOk(result, ctx.traceId);
      } catch (err) {
        const refusal = legalRefusal(err, ctx.traceId);
        if (refusal) return refusal;
        throw err;
      }
    },
  );
}

/** POST /api/v1/legal/registry — register a governed legal document (starts at IDENTIFIED). */
export async function POST(request: Request) {
  return guarded(
    request,
    {
      permission: "documents:registry.manage",
      action: "legal.registry.create",
      rateLimit: { limit: 30, windowMs: 60_000 },
      audit: { objectType: "LEGAL_DOCUMENT" },
      // Release the authorization transaction before the handler: the handler
      // claims its Idempotency-Key outside any request transaction.
      databaseContext: "handler",
    },
    async (ctx) => {
      try {
        const body = await parseBody(request, CreateSchema);
        // Transport-level replay protection: an identical Idempotency-Key +
        // payload replays the original creation instead of executing again;
        // a reused key with a different payload is refused (409).
        return await withIdempotency(ctx, "legal.registry.create", body, async () => {
          const result = await registerLegalDocument(ctx.principal, body, {
            traceId: ctx.traceId,
            ipAddress: ctx.ip,
            userAgent: ctx.userAgent,
          });
          return { status: 201, body: result };
        });
      } catch (err) {
        const refusal = legalRefusal(err, ctx.traceId);
        if (refusal) return refusal;
        throw err;
      }
    },
  );
}
