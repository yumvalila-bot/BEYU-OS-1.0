/**
 * POST /api/v1/communications/noelia/draft — AI-assisted drafting via Noelia/HIVE
 * Canonical identity NOELIA_AI, never NOELIA_WHATSAPP etc.
 */

import { NextRequest } from "next/server";
import { z } from "zod";
import { guarded, apiOk, apiError, parseBody } from "@/lib/api";
import { recommendChannelWithNoelia, type NoeliaDraftResult } from "@/lib/communications/noelia-service";
import { createDefaultNoeliaToolRegistry } from "@/lib/noelia/default-tools";
import { assertNoeliaExecutionAllowed, ExecutionStoppedError } from "@/lib/noelia/execution-control";
import { requestedNoeliaTarget, resolveNoeliaAuthorizedScope } from "@/lib/noelia/scope-service";

export const dynamic = "force-dynamic";

const DraftSchema = z.object({
  contactId: z.string().max(60).optional(),
  channel: z.enum(["WHATSAPP", "SMS", "EMAIL", "IN_APP", "INTERNAL"]),
  messageType: z.string().min(2).max(50),
  purpose: z.string().min(2).max(30).default("TRANSACTIONAL"),
  context: z.record(z.string(), z.unknown()).default({}),
  originalMessage: z.string().max(10000).optional(),
  language: z.string().max(10).optional(),
});

const RecommendSchema = z.object({
  contactId: z.string().min(1).max(60),
  messageType: z.string().min(2).max(50),
  priority: z.string().min(2).max(20).default("NORMAL"),
  purpose: z.string().min(2).max(30).default("TRANSACTIONAL"),
  context: z.record(z.string(), z.unknown()).default({}),
});

export async function POST(request: NextRequest) {
  const url = new URL(request.url);
  const action = url.searchParams.get("action") ?? "draft";

  if (action === "recommend") {
    return guarded(
      request,
      {
        permission: "communications:read",
        action: "communications.noelia.recommend",
        rateLimit: { limit: 30, windowMs: 60_000 },
      },
      async (ctx) => {
        const body = await parseBody(request, RecommendSchema);
        try {
          await assertNoeliaExecutionAllowed({
            principal: ctx.principal,
            permission: "communications:read",
            target: requestedNoeliaTarget(ctx.principal),
            toolName: "communications.channel.recommend",
            capability: "cap-communications-channel-recommend",
          });
        } catch (error) {
          if (error instanceof ExecutionStoppedError) return apiError(error.code, error.message, 403, ctx.traceId);
          throw error;
        }
        const recommendation = await recommendChannelWithNoelia({
          tenantId: ctx.principal.tenantId,
          contactId: body.contactId,
          messageType: body.messageType,
          priority: body.priority ?? "NORMAL",
          purpose: body.purpose ?? "TRANSACTIONAL",
          context: body.context ?? {},
        });
        return apiOk({ recommendation, note: "Noelia RECOMMENDS, governance DECIDES — advisory only" }, ctx.traceId);
      },
    );
  }

  return guarded(
    request,
    {
      permission: "communications:message.send",
      action: "communications.noelia.draft",
      rateLimit: { limit: 30, windowMs: 60_000 },
    },
    async (ctx) => {
      const body = await parseBody(request, DraftSchema);
      const principal = ctx.principal;
      const invocation = await createDefaultNoeliaToolRegistry().invoke(
        "communications.message.draft",
        {
          principal,
          traceId: ctx.traceId,
          target: requestedNoeliaTarget(principal),
          scope: await resolveNoeliaAuthorizedScope(principal),
          approval: null,
        },
        body,
      );
      if (!invocation.allowed) {
        return apiError(invocation.decision.code, invocation.decision.reason, 403, ctx.traceId);
      }
      const result = (invocation.output.metadata as { draft: NoeliaDraftResult }).draft;
      return apiOk(
        {
          draft: result,
          governance: {
            identity: "NOELIA_AI",
            runtime: "HIVE",
            cannot: [
              "grant permissions",
              "change roles",
              "bypass RLS/RBAC/ABAC",
              "override consent",
              "approve financial transactions",
              "post journals",
              "move money",
              "disable audit",
              "impersonate human",
            ],
            flow: "AI_DRAFT → POLICY_CHECK → SECOND_PERSON_APPROVAL → SEND → AUDIT",
          },
        },
        ctx.traceId,
      );
    },
  );
}
