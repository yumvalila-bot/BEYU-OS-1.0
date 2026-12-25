/**
 * Colibri hardware facts and fit assessment (read-only, pure).
 *
 * WHAT THIS IS
 *   A small, deterministic helper that turns OPERATOR-SUPPLIED hardware facts
 *   (recorded from `coli setup --list` on the inference host) into a routing
 *   device descriptor and a model-fit verdict. It performs NO probing, NO
 *   network calls and NO filesystem access. It never installs anything and
 *   never downloads anything.
 *
 * WHY A SEPARATE MODULE
 *   BEYU's inference router (`inference-routing.ts`) already consumes a
 *   device descriptor `{ availableRamGb, availableVramGb }`. This module is
 *   the governed boundary between "what the operator recorded" and "what the
 *   router may assume": measured facts are RECORDED, derived numbers are
 *   DERIVED, and Colibri's own tok/s estimates are ESTIMATED — never
 *   presented as measured BEYU performance.
 *
 * WHAT THIS IS NOT
 *   - NOT a hardware probe. BEYU does not probe the inference host from the
 *     backend process (the backend may run on Vercel while Colibri runs on
 *     the operator's Windows PC). The operator records facts with
 *     `coli setup --list` and supplies them as configuration.
 *   - NOT a model recommendation engine. Colibri's `model_fit.py` remains
 *     the estimator; this module only checks recorded requirements against
 *     recorded facts and reports fit/fail with reasons.
 *   - NOT an authorization. A "fits" verdict never activates a provider;
 *     registry approval and zero-cost evaluation remain authoritative.
 */

export type ColibriHardwareFacts = {
  /** Total system RAM in GB, as recorded by the operator. */
  ramTotalGb: number;
  /** Free RAM in GB at record time. */
  ramFreeGb: number;
  /** Free disk in GB where models are stored. */
  diskFreeGb: number;
  /** GPU VRAM total in GB (0 when no GPU). */
  vramTotalGb: number;
  /** GPU VRAM free in GB (0 when no GPU). */
  vramFreeGb: number;
  /** Backend the engine would use on this host. */
  backend: "cpu" | "vulkan" | "cuda" | "metal" | "unknown";
  /** Operating system family. */
  os: "windows" | "linux" | "macos" | "wsl" | "unknown";
  /** CPU architecture. */
  arch: "x86_64" | "arm64" | "unknown";
  /** When the facts were recorded (ISO string). */
  recordedAt: string;
};

export type ColibriModelRequirements = {
  /** Model identifier (catalog id or gateway model id). */
  modelId: string;
  /** Minimum always-resident RAM in GB (dense part + KV + workspace). */
  ramMinGb: number;
  /** Recommended RAM in GB for smooth decode. */
  ramGoodGb: number;
  /** Download / on-disk size in GB. */
  diskGb: number;
  /** Minimum VRAM in GB for the chosen backend (0 = CPU-only acceptable). */
  vramMinGb: number;
  /** Backends this model supports. */
  backends: readonly string[];
};

export type ColibriFitVerdict = {
  modelId: string;
  fits: boolean;
  /** Machine-readable reason codes. */
  reasons: string[];
  /** Human-readable explanation (no secrets, no paths). */
  explanation: string;
  /** Evidence classification for the verdict inputs. */
  evidence: "RECORDED" | "DERIVED";
};

function isFiniteNonNegative(value: number): boolean {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

/** Validate operator-supplied facts. Returns non-sensitive problem codes. */
export function validateHardwareFacts(facts: ColibriHardwareFacts): string[] {
  const problems: string[] = [];
  if (!isFiniteNonNegative(facts.ramTotalGb) || facts.ramTotalGb <= 0) problems.push("RAM_TOTAL_INVALID");
  if (!isFiniteNonNegative(facts.ramFreeGb)) problems.push("RAM_FREE_INVALID");
  if (!isFiniteNonNegative(facts.diskFreeGb)) problems.push("DISK_FREE_INVALID");
  if (!isFiniteNonNegative(facts.vramTotalGb)) problems.push("VRAM_TOTAL_INVALID");
  if (!isFiniteNonNegative(facts.vramFreeGb)) problems.push("VRAM_FREE_INVALID");
  if (facts.ramFreeGb > facts.ramTotalGb) problems.push("RAM_FREE_EXCEEDS_TOTAL");
  if (facts.vramFreeGb > facts.vramTotalGb) problems.push("VRAM_FREE_EXCEEDS_TOTAL");
  if (!facts.recordedAt || Number.isNaN(Date.parse(facts.recordedAt))) problems.push("RECORDED_AT_INVALID");
  return problems;
}

/**
 * Map recorded facts to the router's device descriptor.
 *
 * Free RAM/VRAM are used (not totals): a model that fits on paper but not
 * against free memory must not be routed. Unknown/invalid facts yield zeros,
 * which fail closed in the router (no local candidate is eligible).
 */
export function hardwareFactsToDevice(facts: ColibriHardwareFacts): { availableRamGb: number; availableVramGb: number } {
  if (validateHardwareFacts(facts).length > 0) return { availableRamGb: 0, availableVramGb: 0 };
  return { availableRamGb: facts.ramFreeGb, availableVramGb: facts.vramFreeGb };
}

/**
 * Assess whether a model's recorded requirements fit recorded hardware facts.
 *
 * Pure and deterministic. "Fits" means: RAM, disk and VRAM requirements are
 * met AND the host backend is supported by the model. It does NOT mean the
 * model will decode smoothly — that requires Colibri's estimator (ESTIMATED)
 * and, ultimately, measured BEYU benchmarks (Stage 4).
 */
export function assessColibriFit(facts: ColibriHardwareFacts, requirements: ColibriModelRequirements): ColibriFitVerdict {
  const reasons: string[] = [];
  const problems = validateHardwareFacts(facts);
  if (problems.length > 0) {
    return {
      modelId: requirements.modelId,
      fits: false,
      reasons: ["FACTS_INVALID", ...problems],
      explanation: "Hardware facts are invalid; no fit assessment is possible. Fail closed.",
      evidence: "RECORDED",
    };
  }
  if (!isFiniteNonNegative(requirements.ramMinGb) || !isFiniteNonNegative(requirements.diskGb) || !isFiniteNonNegative(requirements.vramMinGb)) {
    return {
      modelId: requirements.modelId,
      fits: false,
      reasons: ["REQUIREMENTS_INVALID"],
      explanation: "Model requirements are invalid; no fit assessment is possible. Fail closed.",
      evidence: "RECORDED",
    };
  }
  if (facts.ramFreeGb < requirements.ramMinGb) {
    reasons.push("RAM_INSUFFICIENT");
  }
  if (facts.diskFreeGb < requirements.diskGb) {
    reasons.push("DISK_INSUFFICIENT");
  }
  if (requirements.vramMinGb > 0 && facts.vramFreeGb < requirements.vramMinGb) {
    reasons.push("VRAM_INSUFFICIENT");
  }
  if (facts.backend !== "unknown" && requirements.backends.length > 0 && !requirements.backends.includes(facts.backend)) {
    reasons.push("BACKEND_UNSUPPORTED");
  }
  const fits = reasons.length === 0;
  return {
    modelId: requirements.modelId,
    fits,
    reasons: fits ? ["FITS"] : reasons,
    explanation: fits
      ? `Model ${requirements.modelId} fits the recorded hardware facts. Decode speed is not assessed here.`
      : `Model ${requirements.modelId} does not fit: ${reasons.join(", ")}.`,
    evidence: "DERIVED",
  };
}
