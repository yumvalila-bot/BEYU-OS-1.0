/**
 * gpt-oss PREFLIGHT: can this machine and local runtime serve the OpenAI
 * open-weight models?
 *
 * Reports host memory (plus NVIDIA or Apple-silicon unified memory), a verdict
 * per model, whether the daemon can still forward to Ollama Cloud, and whether
 * the configured models are installed on a LOOPBACK Ollama runtime. With --verify it also runs one real inference per configured
 * gpt-oss model with a fixed "OK" prompt. No enterprise data is ever sent.
 *
 * It never downloads a model and never contacts a non-loopback endpoint.
 *
 * Usage:
 *   npx tsx scripts/noelia/gpt-oss-preflight.ts
 *   NOELIA_OLLAMA_MODEL=gpt-oss:20b npx tsx scripts/noelia/gpt-oss-preflight.ts --verify
 *
 * Exit 0 only when every configured gpt-oss model is installed locally (and,
 * with --verify, produced a real response). Hardware verdicts are estimates of
 * capacity, never a measurement of speed.
 */
import { execFileSync } from "node:child_process";
import { arch, platform, totalmem } from "node:os";
import { assessGptOssHardware, findGptOssModel, GPT_OSS_MODELS, type HostHardware } from "../../src/lib/noelia/gpt-oss-catalog";
import { resolveOllamaRuntimeConfig, resolveOllamaSafeguardConfig } from "../../src/lib/noelia/ollama-config";
import {
  BeyuOllamaProvider,
  isRemoteBackedModel,
  modelIsInstalled,
  parseInstalledModels,
} from "../../src/lib/noelia/ollama-provider";

/** Ollama's own switch (GET /api/status; absent on older versions). */
async function cloudDisabled(baseUrl: string): Promise<boolean | null> {
  try {
    const response = await fetch(`${baseUrl}/api/status`, { signal: AbortSignal.timeout(10_000) });
    const status = (await response.json()) as { cloud?: { disabled?: unknown } };
    return typeof status.cloud?.disabled === "boolean" ? status.cloud.disabled : null;
  } catch {
    return null;
  }
}

/** NVIDIA only; other GPUs are reported as "not detected", not as absent. */
function nvidiaMemoryGb(): number | null {
  try {
    const out = execFileSync("nvidia-smi", ["--query-gpu=memory.total", "--format=csv,noheader,nounits"], {
      encoding: "utf8",
      timeout: 5_000,
      stdio: ["ignore", "pipe", "ignore"],
    });
    const mib = out.split("\n").map((line) => Number(line.trim())).filter((value) => value > 0);
    return mib.length ? (mib.reduce((sum, value) => sum + value, 0) * 1024 * 1024) / 1e9 : null;
  } catch {
    return null;
  }
}

async function main(): Promise<number> {
  const verify = process.argv.includes("--verify");
  const hardware: HostHardware = {
    systemMemoryGb: totalmem() / 1e9,
    gpuMemoryGb: nvidiaMemoryGb(),
    unifiedMemory: platform() === "darwin" && arch() === "arm64",
  };
  const gpu = hardware.gpuMemoryGb === null ? "no NVIDIA GPU detected" : `${hardware.gpuMemoryGb.toFixed(1)} GB NVIDIA`;
  console.log(
    `Host: ${hardware.systemMemoryGb.toFixed(1)} GB memory${hardware.unifiedMemory ? " (unified)" : ""}, ${gpu}.`,
  );
  for (const model of GPT_OSS_MODELS) {
    console.log(`  ${model.ollamaTag.padEnd(26)} needs ~${model.minMemoryGb} GB: ${assessGptOssHardware(model, hardware)}`);
  }

  const config = resolveOllamaRuntimeConfig({ ...process.env, NOELIA_MODEL_PROVIDER: "OLLAMA" });
  if (!config.valid) {
    console.log(`Configuration invalid:\n  ${config.invalidReasons.join("\n  ")}`);
    return 1;
  }
  if (config.endpointScope !== "LOCAL_PROCESS") {
    console.log("The configured endpoint is not loopback; this script only inspects a local runtime.");
    return 1;
  }

  const configured = [config, resolveOllamaSafeguardConfig(config)].filter(
    (entry): entry is NonNullable<typeof entry> => entry !== null && findGptOssModel(entry.model) !== null,
  );
  if (configured.length === 0) {
    console.log("No gpt-oss model is configured (NOELIA_OLLAMA_MODEL / NOELIA_OLLAMA_SAFEGUARD_MODEL).");
    return 1;
  }

  let tags: string;
  let installed: string[];
  try {
    const response = await fetch(`${config.baseUrl}/api/tags`, { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    tags = await response.text();
    installed = parseInstalledModels(tags);
  } catch (error) {
    console.log(`No usable Ollama runtime at ${config.baseUrl}: ${(error as Error).message}`);
    return 1;
  }

  const disabled = await cloudDisabled(config.baseUrl);
  console.log(
    disabled
      ? "Ollama cloud features: disabled."
      : `WARNING: Ollama cloud features ${disabled === false ? "are ENABLED" : "could not be checked"}. Set OLLAMA_NO_CLOUD=1 on the daemon.`,
  );

  let ready = true;
  for (const entry of configured) {
    if (!modelIsInstalled(installed, entry.model)) {
      console.log(`${entry.model}: NOT INSTALLED (ollama pull ${entry.model})`);
      ready = false;
    } else if (isRemoteBackedModel(tags, entry.model)) {
      console.log(`${entry.model}: installed tag forwards to a REMOTE host; refused.`);
      ready = false;
    } else if (!verify) {
      console.log(`${entry.model}: installed (not verified; add --verify for one real inference).`);
    } else {
      const result = await new BeyuOllamaProvider(entry).verifyInference();
      console.log(`${entry.model}: ${result.status}. ${result.detail}`);
      ready &&= result.ok;
    }
  }
  return ready ? 0 : 1;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(`Preflight failed: ${(error as Error).message}`);
    process.exit(1);
  },
);
