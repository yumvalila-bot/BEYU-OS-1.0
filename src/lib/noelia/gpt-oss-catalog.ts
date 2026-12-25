/**
 * OpenAI open-weight models that NOELIA recognises (gpt-oss, gpt-oss-safeguard).
 *
 * This is reference data, not a registry and not an approval: running one of
 * these models still requires an ACTIVE/APPROVED/evaluated model_registry row,
 * an active provider and the zero-cost gate, exactly like any other model.
 *
 * Sources (read December 2026): github.com/openai/gpt-oss (README: Apache-2.0,
 * 16 GB / 80 GB targets; USAGE_POLICY: comply with applicable law),
 * ollama.com/library/gpt-oss and /gpt-oss-safeguard (tags, 14 / 65 GB
 * artifacts, 128K context) and the Hugging Face config.json
 * (max_position_embeddings 131072).
 */

export const GPT_OSS_REASONING_EFFORTS = ["low", "medium", "high"] as const;
export type GptOssReasoningEffort = (typeof GPT_OSS_REASONING_EFFORTS)[number];

export type GptOssPurpose = "GENERATION" | "SAFETY_CLASSIFICATION";

export type GptOssModel = {
  id: "gpt-oss-20b" | "gpt-oss-120b" | "gpt-oss-safeguard-20b" | "gpt-oss-safeguard-120b";
  huggingFaceId: string;
  ollamaTag: string;
  /** gpt-oss-safeguard is for safety classification only, never general answers. */
  purpose: GptOssPurpose;
  /** GPU VRAM or unified memory (GB) for usable speed; CPU offload is slow. */
  minMemoryGb: number;
  /** Maximum context in tokens. The runtime default is usually far smaller. */
  contextWindow: number;
  license: "Apache-2.0";
};

function model(id: GptOssModel["id"], ollamaTag: string, purpose: GptOssPurpose, minMemoryGb: number): GptOssModel {
  return { id, huggingFaceId: `openai/${id}`, ollamaTag, purpose, minMemoryGb, contextWindow: 131_072, license: "Apache-2.0" };
}

export const GPT_OSS_MODELS: readonly GptOssModel[] = [
  model("gpt-oss-20b", "gpt-oss:20b", "GENERATION", 16),
  model("gpt-oss-120b", "gpt-oss:120b", "GENERATION", 80),
  model("gpt-oss-safeguard-20b", "gpt-oss-safeguard:20b", "SAFETY_CLASSIFICATION", 16),
  model("gpt-oss-safeguard-120b", "gpt-oss-safeguard:120b", "SAFETY_CLASSIFICATION", 80),
];

/**
 * True when an Ollama model reference selects HOSTED (cloud) execution, mirroring
 * Ollama's own rule (internal/modelref): the text after the last ":" is "cloud"
 * or ends with "-cloud". A local daemon forwards such a request to ollama.com,
 * so a loopback endpoint alone does not mean local inference.
 */
export function isOllamaCloudModelRef(ref: string): boolean {
  const trimmed = ref.trim();
  const separator = trimmed.lastIndexOf(":");
  if (separator < 0) return false;
  const suffix = trimmed.slice(separator + 1).trim().toLowerCase();
  if (suffix === "cloud") return true;
  return !suffix.includes("/") && suffix.endsWith("-cloud");
}

/**
 * Recognise an official gpt-oss artifact from an Ollama model reference.
 * Third-party namespaces and cloud references are deliberately not recognised:
 * they are not the artifacts this catalog describes.
 */
export function findGptOssModel(ref: string): GptOssModel | null {
  if (isOllamaCloudModelRef(ref)) return null;
  const name = ref
    .trim()
    .toLowerCase()
    .replace(/^registry\.ollama\.ai\//, "")
    .replace(/^library\//, "");
  if (name.includes("/")) return null;
  const [family, tag = "latest"] = name.split(":");
  if (family !== "gpt-oss" && family !== "gpt-oss-safeguard") return null;
  const size = tag === "latest" ? "20b" : /^(20b|120b)(-|$)/.exec(tag)?.[1];
  if (!size) return null;
  return GPT_OSS_MODELS.find((entry) => entry.ollamaTag === `${family}:${size}`) ?? null;
}

export type HostHardware = {
  systemMemoryGb: number;
  /** Total discrete GPU memory, or null when none was detected. */
  gpuMemoryGb: number | null;
  /** Apple-silicon style memory shared by CPU and GPU. */
  unifiedMemory: boolean;
};

export type HardwareVerdict = "SUFFICIENT" | "CPU_OFFLOAD_SLOW" | "INSUFFICIENT";

/** Whether this machine can hold the model. Not a measurement of speed. */
export function assessGptOssHardware(target: GptOssModel, hardware: HostHardware): HardwareVerdict {
  const gpu = hardware.gpuMemoryGb ?? 0;
  const accelerator = hardware.unifiedMemory ? hardware.systemMemoryGb : gpu;
  if (accelerator >= target.minMemoryGb) return "SUFFICIENT";
  const total = hardware.unifiedMemory ? hardware.systemMemoryGb : hardware.systemMemoryGb + gpu;
  return total >= target.minMemoryGb ? "CPU_OFFLOAD_SLOW" : "INSUFFICIENT";
}
