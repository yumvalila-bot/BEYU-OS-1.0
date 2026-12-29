import { apiError, apiOk, guarded, parseBody } from "@/lib/api";
import { askNoelia } from "@/lib/noelia";
import {
  MultimodalAskSchema,
  resolveMultimodalConfig,
} from "@/lib/noelia/multimodal/config";
import { validateInteractionPayload } from "@/lib/noelia/multimodal/gateway";

export const dynamic = "force-dynamic";

/**
 * POST /api/v1/ai/noelia/multimodal — Mode A chained multimodal interaction.
 *
 * Flow (master prompt §9, Mode A prioritised for auditability):
 *   capture → (client-side STT + voice session + device permission ledger)
 *   → this surface → guarded() authentication / authorization / rate limit /
 *   audit → payload validation (size, shape, trust marking) → askNoelia
 *   (the governed NOELIA facade → HIVE) → governed answer.
 *
 * The device-modality consent itself was enforced in the interaction layer
 * before the transcript was produced; this surface re-validates the payload
 * as defence in depth and requires the client to attest the microphone
 * grant. It never executes a tool or selects a model itself.
 */
export async function POST(request: Request) {
  const flag = resolveMultimodalConfig();
  if (!flag.enabled) {
    // Fail closed: the multimodal surface is opt-in server-side.
    return apiError(
      "FEATURE_DISABLED",
      "The NOELIA multimodal interaction surface is not enabled on this deployment.",
      503,
      "MULTIMODAL_DISABLED",
    );
  }

  return guarded(
    request,
    {
      permission: "ai:noelia.query",
      action: "ai.noelia.multimodal",
      rateLimit: { limit: 30, windowMs: 60_000 },
      audit: { objectType: "AI_DECISION" },
    },
    async (ctx) => {
      const body = await parseBody(ctx.request, MultimodalAskSchema);

      if (body.microphoneGranted !== true && body.modality !== "TEXT") {
        return apiError(
          "MODALITY_NOT_GRANTED",
          "The microphone permission attestation is required for voice interactions.",
          403,
          ctx.traceId,
        );
      }

      const validated = validateInteractionPayload(body.modality, {
        kind: body.modality === "TEXT" ? "TEXT" : "TRANSCRIPT",
        text: body.transcript,
        ...(body.language ? { languages: [body.language] } : {}),
      });
      if (!validated.ok) {
        return apiError(validated.code, validated.message, 422, ctx.traceId);
      }

      const answer = await askNoelia({
        principal: ctx.principal,
        question: validated.question,
        traceId: ctx.traceId,
      });

      return apiOk(
        {
          answer,
          interaction: {
            modality: body.modality,
            purpose: body.purpose,
            language: body.language ?? null,
            untrustedInputs: validated.untrustedInputs,
            execution: { authority: "HIVE", mode: "CHAINED_A", requiresHiveExecution: true },
          },
        },
        ctx.traceId,
      );
    },
  );
}
