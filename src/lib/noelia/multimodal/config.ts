/**
 * Multimodal interaction HTTP surface configuration.
 *
 * FEATURE FLAG (fail-closed): the multimodal endpoint only exists while
 * `NOELIA_MULTIMODAL_ENABLED` is exactly "1" or "true" server-side. An
 * unset, typo'd or empty value leaves the surface disabled — the same
 * narrow convention used by the Hermes runtime and the zero-cost policy.
 *
 * The endpoint accepts the Mode A (chained) interaction only:
 *   audio → STT (client) → THIS SURFACE → guarded() authn/authz/audit →
 *   HIVE (askNoelia) → governed answer → TTS (client).
 * There is no model call, no provider selection and no tool execution in
 * this module — those remain inside the governed runtime.
 */

import { z } from "zod";

export const MULTIMODAL_FLAG_ENV = "NOELIA_MULTIMODAL_ENABLED";

/** Only the exact strings "1"/"true" enable the surface. Everything else denies. */
export function resolveMultimodalConfig(
  env: Record<string, string | undefined> = process.env,
): { enabled: boolean } {
  const value = env[MULTIMODAL_FLAG_ENV];
  return { enabled: value === "1" || value === "true" };
}

/**
 * Strict schema: unknown fields are rejected (never silently widened), the
 * transcript is bounded, and the modality set matches the interaction layer.
 */
export const MultimodalAskSchema = z
  .object({
    transcript: z.string().trim().min(1).max(4000),
    modality: z.enum(["VOICE", "STREAMING_AUDIO", "TEXT"]).default("VOICE"),
    purpose: z.string().trim().min(1).max(128).default("noelia-interaction"),
    language: z
      .string()
      .regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/, "BCP-47 language tag expected")
      .max(16)
      .optional(),
    /** Client-side microphone permission attestation (device consent evidence). */
    microphoneGranted: z.boolean().default(false),
  })
  .strict();

export type MultimodalAskInput = z.infer<typeof MultimodalAskSchema>;
