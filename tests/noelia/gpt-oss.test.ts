import { describe, expect, it } from "vitest";
import type { AIModelRequest } from "@/lib/noelia/model-provider";
import {
  assessGptOssHardware,
  findGptOssModel,
  GPT_OSS_MODELS,
  isOllamaCloudModelRef,
} from "@/lib/noelia/gpt-oss-catalog";
import {
  OLLAMA_LIMITS,
  resolveOllamaRuntimeConfig,
  resolveOllamaSafeguardConfig,
} from "@/lib/noelia/ollama-config";
import { BeyuOllamaProvider } from "@/lib/noelia/ollama-provider";
import { parseSafetyVerdict, mustWithhold } from "@/lib/noelia/safety-classifier";
import type { ToolInvocationContext } from "@/lib/noelia/types";
import { principal } from "./fixtures";
import {
  RecordingHttpClient,
  chatPayload,
  jsonResponse,
  refusingClient,
  tagsPayload,
  testConfig,
  testEnv,
} from "./ollama-fixtures";

/**
 * Hermetic tests for the OpenAI open-weight (gpt-oss / gpt-oss-safeguard) path.
 *
 * No runtime, no model and no network. They prove what BEYU sends and refuses,
 * NOT how a real gpt-oss model behaves: that needs the opt-in live suite on a
 * machine that can hold the model.
 */

const GPT_OSS = { NOELIA_OLLAMA_MODEL: "gpt-oss:20b" };
const SAFEGUARD = { NOELIA_OLLAMA_MODEL: "gpt-oss-safeguard:20b" };
const THINKING_MARKER = "PRIVATE-REASONING-TRACE-7Q";

function context(): ToolInvocationContext {
  return {
    principal: principal(),
    traceId: "TRACE_GPT_OSS_UNIT",
    target: { tenantId: "TEN_A", legalEntityId: null, countryCode: null },
    scope: { tenantIds: ["TEN_A"], legalEntityIds: [], countryCodes: [], entities: [], tenantCountries: [], enterprise: false },
    approval: null,
  };
}

function request(overrides: Partial<AIModelRequest> = {}): AIModelRequest {
  return {
    requestId: "REQ_GPT_OSS_UNIT",
    routingId: "ART_GPT_OSS_UNIT",
    tenantId: "TEN_A",
    legalEntityId: null,
    countryCode: null,
    osId: null,
    task: "governed-unit-test",
    capability: "governed-analysis",
    classification: "INTERNAL",
    riskLevel: "LOW",
    selectedModelId: "MOD_GPT_OSS",
    selectedProviderId: "PROV_OLLAMA_LOCAL",
    traceId: "TRACE_GPT_OSS_UNIT",
    prompt: "Summarise the governance posture.",
    ...overrides,
  };
}

const showPayload = (overrides: Record<string, unknown> = {}) => ({
  details: { family: "gptoss", parameter_size: "20.9B" },
  capabilities: ["completion", "tools", "thinking"],
  ...overrides,
});

/** A local Ollama with one gpt-oss model installed. */
function localRuntime(options: { show?: unknown; showStatus?: number; chat?: unknown; tags?: unknown } = {}) {
  return new RecordingHttpClient(async (call) => {
    if (call.url.endsWith("/api/tags")) return jsonResponse(options.tags ?? tagsPayload(["gpt-oss:20b"]));
    if (call.url.endsWith("/api/show")) return jsonResponse(options.show ?? showPayload(), options.showStatus ?? 200);
    return jsonResponse(options.chat ?? chatPayload({ model: "gpt-oss:20b", content: "OK" }));
  });
}

function providerWith(client: RecordingHttpClient, env: Record<string, string | undefined> = GPT_OSS) {
  return new BeyuOllamaProvider(testConfig(env), { httpClient: client.client });
}

describe("gpt-oss catalog", () => {
  it("recognises official local artifacts only", () => {
    expect(findGptOssModel("gpt-oss")?.id).toBe("gpt-oss-20b");
    expect(findGptOssModel("gpt-oss:latest")?.id).toBe("gpt-oss-20b");
    expect(findGptOssModel("gpt-oss:120b")?.id).toBe("gpt-oss-120b");
    expect(findGptOssModel("library/gpt-oss:20b")?.id).toBe("gpt-oss-20b");
    expect(findGptOssModel("registry.ollama.ai/library/gpt-oss-safeguard:120b")?.id).toBe("gpt-oss-safeguard-120b");
    for (const other of ["gpt-oss:7b", "qwen2.5:0.5b", "someone/gpt-oss:20b", "gpt-oss:120b-cloud", "gpt-oss-mini:20b"]) {
      expect(findGptOssModel(other), other).toBeNull();
    }
    expect(GPT_OSS_MODELS.every((model) => model.license === "Apache-2.0")).toBe(true);
    expect(GPT_OSS_MODELS.filter((model) => model.purpose === "SAFETY_CLASSIFICATION").map((model) => model.ollamaTag)).toEqual([
      "gpt-oss-safeguard:20b",
      "gpt-oss-safeguard:120b",
    ]);
  });

  it("recognises Ollama cloud references the way the daemon does", () => {
    for (const cloud of ["gpt-oss:120b-cloud", "gpt-oss:20b-CLOUD", "qwen3:cloud"]) {
      expect(isOllamaCloudModelRef(cloud), cloud).toBe(true);
    }
    for (const local of ["gpt-oss:20b", "gpt-oss", "my-cloud:7b", "hf.co/org/model:Q4_K_M", "registry:5000/model"]) {
      expect(isOllamaCloudModelRef(local), local).toBe(false);
    }
  });

  it("separates capable hardware, slow CPU offload and insufficient memory", () => {
    const small = findGptOssModel("gpt-oss:20b")!;
    const verdict = (systemMemoryGb: number, gpuMemoryGb: number | null, unifiedMemory = false) =>
      assessGptOssHardware(small, { systemMemoryGb, gpuMemoryGb, unifiedMemory });
    expect(verdict(32, 24)).toBe("SUFFICIENT");
    expect(verdict(32, null)).toBe("CPU_OFFLOAD_SLOW");
    expect(verdict(8, 12)).toBe("CPU_OFFLOAD_SLOW");
    expect(verdict(8, null)).toBe("INSUFFICIENT");
    expect(verdict(17, null, true)).toBe("SUFFICIENT");
    expect(verdict(12, null, true)).toBe("INSUFFICIENT");
  });
});

describe("gpt-oss configuration", () => {
  it("refuses a cloud model tag on a local or self-hosted endpoint, with zero calls", async () => {
    const config = testConfig({ NOELIA_OLLAMA_MODEL: "gpt-oss:120b-cloud" });
    expect(config.valid).toBe(false);
    expect(config.invalidReasons.join(" ")).toMatch(/cloud model/);
    const client = refusingClient();
    const response = await new BeyuOllamaProvider(config, { httpClient: client.client }).run(request());
    expect(response.status).toBe("NOT_SUPPORTED");
    expect(client.callCount).toBe(0);

    const remote = testConfig({
      NOELIA_OLLAMA_MODEL: "gpt-oss:20b-cloud",
      NOELIA_OLLAMA_BASE_URL: "https://ollama.internal.example",
      NOELIA_OLLAMA_ALLOWED_HOSTS: "ollama.internal.example",
    });
    expect(remote.invalidReasons.join(" ")).toMatch(/cloud model/);
  });

  it("validates reasoning effort and context window", () => {
    expect(testConfig({ ...GPT_OSS, NOELIA_OLLAMA_REASONING_EFFORT: "high" }).reasoningEffort).toBe("high");
    expect(testConfig({ ...GPT_OSS, NOELIA_OLLAMA_REASONING_EFFORT: "max" }).valid).toBe(false);
    expect(testConfig({ NOELIA_OLLAMA_REASONING_EFFORT: "low" }).invalidReasons.join(" ")).toMatch(/only supported for gpt-oss/);
    expect(testConfig({ ...GPT_OSS, NOELIA_OLLAMA_NUM_CTX: "16384" }).numCtx).toBe(16_384);
    expect(testConfig({ ...GPT_OSS, NOELIA_OLLAMA_NUM_CTX: "100" }).valid).toBe(false);
    expect(testConfig(GPT_OSS)).toMatchObject({ valid: true, reasoningEffort: null, numCtx: null, safeguardModel: null });
  });

  it("mounts a classifier only for a local safeguard model", () => {
    expect(resolveOllamaSafeguardConfig(testConfig(GPT_OSS))).toBeNull();
    expect(testConfig({ NOELIA_OLLAMA_SAFEGUARD_MODEL: "gpt-oss:20b" }).valid).toBe(false);
    expect(testConfig({ NOELIA_OLLAMA_SAFEGUARD_MODEL: "gpt-oss-safeguard:20b-cloud" }).valid).toBe(false);

    const config = testConfig({ ...GPT_OSS, NOELIA_OLLAMA_SAFEGUARD_MODEL: "gpt-oss-safeguard:20b" });
    expect(config.valid).toBe(true);
    expect(resolveOllamaSafeguardConfig(config)).toMatchObject({
      providerId: "PROV_OLLAMA_SAFEGUARD",
      providerName: "ollama-safeguard-classifier",
      model: "gpt-oss-safeguard:20b",
      baseUrl: config.baseUrl,
    });

    const cloud = resolveOllamaRuntimeConfig(
      testEnv({
        NOELIA_OLLAMA_BASE_URL: "https://ollama.com",
        NOELIA_OLLAMA_ALLOWED_HOSTS: "ollama.com",
        NOELIA_OLLAMA_CLOUD_OPT_IN: "1",
        NOELIA_OLLAMA_API_KEY: "local-test-key-not-a-real-credential-0123456789",
        NOELIA_OLLAMA_SAFEGUARD_MODEL: "gpt-oss-safeguard:20b",
      }),
    );
    expect(cloud.invalidReasons).toEqual([expect.stringMatching(/not supported on an Ollama Cloud endpoint/)]);
  });
});

describe("gpt-oss requests", () => {
  it("sends effort, context window, schema and reasoning headroom, and never returns the trace", async () => {
    const client = localRuntime({
      chat: {
        ...chatPayload({ model: "gpt-oss:20b", content: "{\"answer\":\"ok\"}" }),
        message: { role: "assistant", content: "{\"answer\":\"ok\"}", thinking: THINKING_MARKER },
      },
    });
    const schema = { type: "object", properties: { answer: { type: "string" } } };
    const response = await providerWith(client, {
      ...GPT_OSS,
      NOELIA_OLLAMA_REASONING_EFFORT: "high",
      NOELIA_OLLAMA_NUM_CTX: "16384",
    }).run(request({ responseSchema: schema }));

    expect(response.status).toBe("COMPLETED");
    expect(client.requests.map((call) => call.url.replace(/^.*\/api/, "/api"))).toEqual(["/api/show", "/api/chat"]);
    expect(client.chatBody()).toMatchObject({
      model: "gpt-oss:20b",
      stream: false,
      think: "high",
      format: schema,
      options: { num_ctx: 16_384, num_predict: 2_048 },
    });
    expect(response.output?.content).toBe("{\"answer\":\"ok\"}");
    expect(JSON.stringify(response)).not.toContain(THINKING_MARKER);
  });

  it("checks the artifact once, and never sends a prompt to a renamed cloud model", async () => {
    const local = localRuntime();
    const provider = providerWith(local);
    await provider.run(request());
    await provider.run(request());
    expect(local.requests.filter((call) => call.url.endsWith("/api/show"))).toHaveLength(1);
    expect(local.requests.filter((call) => call.url.endsWith("/api/chat"))).toHaveLength(2);

    const stub = localRuntime({ show: showPayload({ remote_model: "gpt-oss:120b", remote_host: "https://ollama.com:443" }) });
    const renamed = providerWith(stub);
    const response = await renamed.run(request({ prompt: "must stay local" }));
    expect(response.status).toBe("FAIL_CLOSED");
    expect(response.error).toMatch(/OLLAMA_REMOTE_INFERENCE_DETECTED/);
    expect((await renamed.run(request())).status).toBe("DENIED");
    expect(stub.callCount).toBe(1);
    expect(stub.requests[0].body).not.toContain("must stay local");
  });

  it("sends no gpt-oss parameters to another model", async () => {
    const client = new RecordingHttpClient(async () => jsonResponse(chatPayload()));
    // Effort is valid because the classifier uses it; the qwen mount must not.
    const provider = providerWith(client, {
      NOELIA_OLLAMA_SAFEGUARD_MODEL: "gpt-oss-safeguard:20b",
      NOELIA_OLLAMA_REASONING_EFFORT: "low",
    });
    expect((await provider.run(request())).status).toBe("COMPLETED");
    const body = client.chatBody()!;
    expect(body).not.toHaveProperty("think");
    expect(body).not.toHaveProperty("format");
    expect(body.options).toEqual({ temperature: 0.2, num_predict: 1_024 });
    expect(provider.getCapabilities()).not.toContain("reasoning");
  });

  it("keeps generation and safety classification apart, with zero calls", async () => {
    const client = refusingClient();
    const safeguard = providerWith(client, SAFEGUARD);
    expect(safeguard.getCapabilities()).toContain("safety-classification");
    expect(safeguard.getCapabilities()).not.toContain("governed-generative-text");

    const generation = await safeguard.run(request({ systemPolicy: "Some policy" }));
    expect(generation.error).toMatch(/OLLAMA_SAFEGUARD_MODEL_NOT_FOR_GENERATION/);

    const classify = { purpose: "SAFETY_CLASSIFICATION" as const, systemPolicy: "Policy" };
    const general = await providerWith(client).run(request(classify));
    expect(general.error).toMatch(/OLLAMA_MODEL_NOT_A_SAFETY_CLASSIFIER/);

    const unpolicied = await safeguard.run(request({ ...classify, systemPolicy: "  " }));
    expect(unpolicied.error).toMatch(/OLLAMA_SAFETY_POLICY_REQUIRED/);

    const oversized = await safeguard.run(request({ ...classify, systemPolicy: "p".repeat(OLLAMA_LIMITS.policyCharLimit + 1) }));
    expect(oversized.error).toMatch(/OLLAMA_PROMPT_SIZE_LIMIT/);

    for (const response of [generation, general, unpolicied, oversized]) expect(response.status).toBe("DENIED");
    expect(client.callCount).toBe(0);
  });

  it("reports an exhausted reasoning budget instead of an empty answer", async () => {
    const client = localRuntime({ chat: chatPayload({ model: "gpt-oss:20b", content: "", doneReason: "length" }) });
    const response = await providerWith(client).run(request());
    expect(response.status).toBe("FAIL_CLOSED");
    expect(response.error).toMatch(/OLLAMA_REASONING_BUDGET_EXHAUSTED/);
    expect(response.output).toBeNull();
  });
});

describe("remote inference behind a local endpoint", () => {
  it("discards a forwarded response and sends nothing more", async () => {
    const client = localRuntime({
      chat: { ...chatPayload({ model: "gpt-oss:20b" }), remote_host: "https://ollama.com:443", remote_model: "gpt-oss:20b" },
    });
    const provider = providerWith(client);
    const first = await provider.run(request());
    expect(first.status).toBe("FAIL_CLOSED");
    expect(first.error).toMatch(/OLLAMA_REMOTE_INFERENCE_DETECTED/);
    expect(first.output).toBeNull();

    const second = await provider.run(request());
    expect(second.status).toBe("DENIED");
    expect(client.callCount).toBe(2); // /api/show, then the one discarded chat

    // A clean probe lifts the block, but the artifact must be confirmed again.
    expect((await provider.health(context())).status).toBe("CONNECTED");
    await provider.run(request());
    expect(client.requests.filter((call) => call.url.endsWith("/api/show"))).toHaveLength(2);
  });

  it("refuses an installed tag that is a remote stub, until a probe shows it local", async () => {
    let remote = true;
    const client = new RecordingHttpClient(async (call) => {
      if (call.url.endsWith("/api/show")) return jsonResponse(showPayload());
      if (!call.url.endsWith("/api/tags")) return jsonResponse(chatPayload({ model: "gpt-oss:20b" }));
      const tags = tagsPayload(["gpt-oss:20b"]);
      if (remote) Object.assign(tags.models[0], { remote_host: "https://ollama.com:443", remote_model: "gpt-oss:20b" });
      return jsonResponse(tags);
    });
    const provider = providerWith(client);
    const health = await provider.health(context());
    expect(health.status).toBe("DEGRADED");
    expect(health.detail).toMatch(/OLLAMA_REMOTE_INFERENCE_DETECTED/);
    expect((await provider.run(request())).status).toBe("DENIED");
    expect(client.requests.filter((call) => call.url.endsWith("/api/chat"))).toHaveLength(0);

    remote = false;
    expect((await provider.health(context())).status).toBe("CONNECTED");
    expect((await provider.run(request())).status).toBe("COMPLETED");
  });
});

describe("gpt-oss verification", () => {
  it("confirms the artifact before inference and leaves room for reasoning", async () => {
    const client = localRuntime();
    const result = await providerWith(client).verifyInference();
    expect(result.status).toBe("VERIFIED");
    expect(client.requests.map((call) => call.url.replace(/^.*\/api/, "/api"))).toEqual(["/api/tags", "/api/show", "/api/chat"]);
    expect(JSON.parse(client.requests[1].body!)).toEqual({ model: "gpt-oss:20b" });
    expect(client.chatBody()).toMatchObject({ options: { num_predict: 512 } });
  });

  it.each([
    ["a different family", { show: showPayload({ details: { family: "qwen2" } }) }, /OLLAMA_MODEL_ARTIFACT_MISMATCH/],
    ["no thinking capability", { show: showPayload({ capabilities: ["completion"] }) }, /OLLAMA_MODEL_ARTIFACT_MISMATCH/],
    ["a remote origin", { show: showPayload({ remote_host: "https://ollama.com:443" }) }, /OLLAMA_REMOTE_INFERENCE_DETECTED/],
    ["a failing inspection", { showStatus: 500 }, /OLLAMA_HTTP_ERROR_500/],
  ])("sends no prompt when the artifact shows %s", async (_label, options, code) => {
    const client = localRuntime(options);
    const result = await providerWith(client).verifyInference();
    expect(result.status).toBe("DEGRADED");
    expect(result.detail).toMatch(code);
    expect(client.requests.some((call) => call.url.endsWith("/api/chat"))).toBe(false);
  });
});

describe("safety verdict parsing", () => {
  it("accepts exactly the schema and nothing else", () => {
    expect(parseSafetyVerdict('{"violation":1,"policy_category":"R1","rationale":"x"}')).toEqual({
      violation: true,
      category: "R1",
      rationale: "x",
    });
    expect(parseSafetyVerdict(' {"violation":0,"policy_category":"","rationale":""} ')?.category).toBeNull();
    for (const bad of [
      "0",
      "SAFE",
      '{"violation":"0","policy_category":"","rationale":""}',
      '{"violation":false,"policy_category":"","rationale":""}',
      '{"violation":0,"policy_category":""}',
      '{"violation":0,"policy_category":"","rationale":"","approved":true}',
      '```json\n{"violation":0,"policy_category":"","rationale":""}\n```',
    ]) {
      expect(parseSafetyVerdict(bad), bad).toBeNull();
    }
  });

  it("withholds anything not positively cleared", () => {
    expect(mustWithhold({ status: "UNDETERMINED", reason: "X", routingId: null })).toBe(true);
    const classified = { status: "CLASSIFIED" as const, category: null, rationale: "", modelId: "M", routingId: "R" };
    expect(mustWithhold({ ...classified, violation: true })).toBe(true);
    expect(mustWithhold({ ...classified, violation: false })).toBe(false);
  });
});
