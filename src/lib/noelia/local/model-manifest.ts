/**
 * BEYU OS — LOCAL MODEL MANIFEST for on-device/offline inference (X10THINK P3).
 *
 * The governed register of local model artifacts (LLM, speech, VAD,
 * embeddings) that NOELIA's gateway MAY route to when the device is offline
 * or `offlineRequired` is set. It does not run anything: execution stays
 * behind the ONE model gateway and the fixed HIVE chain; routing stays in
 * `inference-routing.ts`; cost admission stays in `zero-cost-policy.ts`.
 *
 * NON-NEGOTIABLE RULES (mirrors of existing doctrine, not new policy):
 *   1. CONFIGURED ≠ VERIFIED. An entry starts CONFIGURED. It becomes VERIFIED
 *      only with (a) a matching artifact SHA-256 measured on the target
 *      device and (b) recorded benchmark evidence for every language it
 *      claims — for BEYU that includes Swahili (`sw`). No evidence → no
 *      VERIFIED, and the assessment function cannot be argued around.
 *   2. Only LOCAL_FREE: a local model is on-device by definition; any entry
 *      declaring another cost class is rejected at validation.
 *   3. NO model download by application code. Artifacts are provisioned by a
 *      human operator through a reviewed deployment act. This module stores
 *      checksums so a swapped or corrupted artifact FAILS CLOSED.
 *   4. Licences are declared per artifact for BOTH code and weights (they
 *      differ, e.g. MIT inference code serving restricted weights), and an
 *      UNKNOWN/NOASSERTION licence blocks the entry.
 *
 * The committed manifest is EMPTY. Populating it is a governed act that
 * requires the human approvals listed in the X10THINK upgrade report (model
 * licence + disk/RAM budget), exactly like every other registry in BEYU.
 */

export const LOCAL_MODEL_FAMILIES = ["LLM", "STT", "TTS", "VAD", "EMBEDDING"] as const;
export type LocalModelFamily = (typeof LOCAL_MODEL_FAMILIES)[number];

export const LOCAL_MODEL_RUNTIMES = ["OLLAMA", "LLAMA_CPP", "SHERPA_ONNX", "WHISPER_CPP"] as const;
export type LocalModelRuntime = (typeof LOCAL_MODEL_RUNTIMES)[number];

export type LocalModelBenchmark = {
  /** BCP-47 language the benchmark measured, e.g. "sw" or "en". */
  language: string;
  /** Word error rate percent for STT, null for non-speech families. */
  werPercent: number | null;
  /** Median latency on the named device, milliseconds. */
  latencyP50Ms: number;
  /** The physical device class measured, e.g. "Galaxy A21s", "mid laptop". */
  device: string;
  /** ISO date the measurement was recorded. */
  measuredOn: string;
};

export type LocalModelManifestEntry = {
  /** Stable id, e.g. "local-llm-qwen2.5-3b-q4". */
  modelId: string;
  family: LocalModelFamily;
  runtime: LocalModelRuntime;
  /** SHA-256 hex of the model artifact file as provisioned. */
  artifactSha256: string;
  sizeBytes: number;
  /** SPDX id of the INFERENCE CODE licence, e.g. "MIT". */
  codeLicenseSpdx: string;
  /** SPDX id (or declared custom id) of the WEIGHTS licence. */
  weightsLicenseSpdx: string;
  /** Languages the entry claims to serve, BCP-47. */
  languages: string[];
  /** Cost class — must be LOCAL_FREE; anything else is invalid. */
  costClass: "LOCAL_FREE";
  /** Recorded measurements. VERIFIED requires one per claimed language. */
  benchmarks: LocalModelBenchmark[];
};

export type LocalModelVerificationState = "CONFIGURED" | "VERIFIED";

export type LocalModelAssessment = {
  modelId: string;
  state: LocalModelVerificationState;
  valid: boolean;
  /** Machine-readable reasons an entry is invalid or not yet VERIFIED. */
  findings: string[];
};

/** Licence ids that block an entry outright (pending human review). */
const BLOCKED_LICENSE_IDS = new Set(["", "UNKNOWN", "NOASSERTION", "PROPRIETARY-UNREVIEWED"]);

const SHA256_HEX = /^[0-9a-f]{64}$/;

/**
 * The committed manifest. EMPTY by design: no model weights exist in this
 * repository and application code never downloads any. Adding an entry is a
 * reviewed governance change accompanied by licence and budget approval.
 */
export const LOCAL_MODEL_MANIFEST: readonly LocalModelManifestEntry[] = [];

/** Validate one entry's shape and licence posture. Fail-closed. */
export function validateManifestEntry(entry: LocalModelManifestEntry): string[] {
  const findings: string[] = [];
  if (!entry.modelId || entry.modelId.length < 3) findings.push("MODEL_ID_INVALID");
  if (!LOCAL_MODEL_FAMILIES.includes(entry.family)) findings.push("FAMILY_UNKNOWN");
  if (!LOCAL_MODEL_RUNTIMES.includes(entry.runtime)) findings.push("RUNTIME_UNKNOWN");
  if (!SHA256_HEX.test(entry.artifactSha256)) findings.push("ARTIFACT_CHECKSUM_MISSING");
  if (!Number.isInteger(entry.sizeBytes) || entry.sizeBytes <= 0) findings.push("SIZE_INVALID");
  if (BLOCKED_LICENSE_IDS.has(entry.codeLicenseSpdx.toUpperCase().trim())) findings.push("CODE_LICENSE_BLOCKED");
  if (BLOCKED_LICENSE_IDS.has(entry.weightsLicenseSpdx.toUpperCase().trim())) findings.push("WEIGHTS_LICENSE_BLOCKED");
  if (entry.languages.length === 0) findings.push("LANGUAGES_EMPTY");
  if ((entry.costClass as string) !== "LOCAL_FREE") findings.push("COST_CLASS_NOT_LOCAL_FREE");
  return findings;
}

/**
 * Assess an entry against measured reality.
 *
 * `measuredArtifactSha256` comes from hashing the provisioned artifact on the
 * ACTUAL device — never from the manifest itself. A mismatch is a corrupted
 * or substituted artifact and the entry is INVALID, not merely unverified.
 */
export function assessLocalModel(
  entry: LocalModelManifestEntry,
  measuredArtifactSha256: string | null,
): LocalModelAssessment {
  const findings = validateManifestEntry(entry);
  if (findings.length > 0) {
    return { modelId: entry.modelId, state: "CONFIGURED", valid: false, findings };
  }

  if (measuredArtifactSha256 !== null && measuredArtifactSha256 !== entry.artifactSha256) {
    return {
      modelId: entry.modelId,
      state: "CONFIGURED",
      valid: false,
      findings: ["ARTIFACT_CHECKSUM_MISMATCH"],
    };
  }

  const unbenchmarked = entry.languages.filter(
    (language) => !entry.benchmarks.some((benchmark) => benchmark.language === language),
  );

  if (measuredArtifactSha256 === null || unbenchmarked.length > 0) {
    return {
      modelId: entry.modelId,
      state: "CONFIGURED",
      valid: true,
      findings: [
        ...(measuredArtifactSha256 === null ? ["ARTIFACT_NOT_MEASURED_ON_DEVICE"] : []),
        ...unbenchmarked.map((language) => `BENCHMARK_MISSING:${language}`),
      ],
    };
  }

  return { modelId: entry.modelId, state: "VERIFIED", valid: true, findings: [] };
}

/**
 * Honest readiness summary for UIs and status endpoints. With the committed
 * empty manifest this reports NOT_CONFIGURED — which is the truth: BEYU has
 * local-inference PLUMBING (gateway, routing, zero-cost admission), not
 * local models.
 */
export function localInferenceReadiness(
  manifest: readonly LocalModelManifestEntry[] = LOCAL_MODEL_MANIFEST,
  /** SHA-256 hex per modelId, measured on the ACTUAL device. Without it nothing can be VERIFIED. */
  measuredChecksums?: ReadonlyMap<string, string>,
): {
  status: "NOT_CONFIGURED" | "CONFIGURED" | "VERIFIED";
  totalEntries: number;
  verifiedEntries: number;
  statement: string;
} {
  if (manifest.length === 0) {
    return {
      status: "NOT_CONFIGURED",
      totalEntries: 0,
      verifiedEntries: 0,
      statement:
        "No local model artifacts are provisioned. NOELIA's deterministic analyst remains the offline fallback; routing and cost admission for local models are implemented and tested.",
    };
  }
  const assessments = manifest.map((entry) => assessLocalModel(entry, measuredChecksums?.get(entry.modelId) ?? null));
  const verified = assessments.filter((assessment) => assessment.state === "VERIFIED").length;
  return {
    status: verified === manifest.length ? "VERIFIED" : "CONFIGURED",
    totalEntries: manifest.length,
    verifiedEntries: verified,
    statement:
      verified === manifest.length
        ? "Every manifest entry carries a measured checksum and per-language benchmarks."
        : "Some manifest entries lack on-device measurement or per-language benchmarks; they remain CONFIGURED and must not be presented as VERIFIED.",
  };
}
