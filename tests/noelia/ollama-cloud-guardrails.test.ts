import { describe, expect, it } from "vitest";
import { BeyuOllamaProvider } from "@/lib/noelia/ollama-provider";
import {
  ENV_MODEL_PROVIDER,
  ENV_OLLAMA_ALLOWED_HOSTS,
  ENV_OLLAMA_API_KEY,
  ENV_OLLAMA_CLOUD_API_KEY,
  ENV_OLLAMA_BASE_URL,
  ENV_OLLAMA_CLOUD_OPT_IN,
  ENV_OLLAMA_MODEL,
  describeOllamaRuntimeConfig,
  isOllamaCloudHost,
  resolveOllamaRuntimeConfig,
} from "@/lib/noelia/ollama-config";
import { AI_PROVIDER_STATUSES } from "@/lib/noelia/model-provider";
import { defaultGovernedModelProviders } from "@/lib/noelia/model-gateway";
import { RecordingHttpClient, chatPayload, jsonResponse, refusingClient, tagsPayload } from "./ollama-fixtures";

/**
 * OLLAMA CLOUD — GUARDRAILS ONLY.
 *
 * NOTHING in this file contacts ollama.com, or any network at all: every case
 * injects a recording HTTP client. The suite exists to prove the ZERO-COST and
 * NO-PAID-FALLBACK rules that the operator asked for:
 *
 *   1. Cloud is DISABLED unless explicitly opted in, allowlisted, https and
 *      given a credential.
 *   2. The credential is attached ONLY to an authorised non-loopback request —
 *      never to a loopback one, and never recorded in configuration/status.
 *   3. A billing/quota response (402/429) is terminal, sanitized and NEVER
 *      retried, NEVER converted into a paid request, and NEVER followed by a
 *      fallback to another provider or model.
 *   4. Configuration alone never reports CONNECTED/VERIFIED.
 *
 * The native Cloud adapter is configured for Ollama's official API, but all
 * live inference is fail-closed because current pricing is metered and no $0
 * account guarantee or atomic quota ledger is verified. Tests use HTTP doubles.
 */

const CLOUD_URL = "https://ollama.com";
const FAKE_KEY = "local-test-key-not-a-real-credential-0123456789";

function cloudEnv(overrides: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  return {
    [ENV_MODEL_PROVIDER]: "OLLAMA",
    [ENV_OLLAMA_BASE_URL]: CLOUD_URL,
    [ENV_OLLAMA_MODEL]: "qwen2.5:0.5b",
    [ENV_OLLAMA_ALLOWED_HOSTS]: "ollama.com",
    [ENV_OLLAMA_CLOUD_OPT_IN]: "1",
    [ENV_OLLAMA_CLOUD_API_KEY]: FAKE_KEY,
    ...overrides,
  } as unknown as NodeJS.ProcessEnv;
}

describe("Ollama Cloud is disabled by default (zero-cost policy)", () => {
  it("recognises only the exact official cloud host", () => {
    expect(isOllamaCloudHost("ollama.com")).toBe(true);
    expect(isOllamaCloudHost("OLLAMA.COM")).toBe(true);
    expect(isOllamaCloudHost("api.ollama.com")).toBe(false);
    expect(isOllamaCloudHost("ollama.com.evil.internal")).toBe(false);
    expect(isOllamaCloudHost("notollama.com")).toBe(false);
    expect(isOllamaCloudHost("localhost")).toBe(false);
  });

  it("refuses a cloud endpoint with no explicit opt-in", () => {
    const config = resolveOllamaRuntimeConfig(
      cloudEnv({ [ENV_OLLAMA_CLOUD_OPT_IN]: undefined }),
    );
    expect(config.valid).toBe(false);
    expect(config.invalidReasons.join(" ")).toMatch(/disabled by default/);
    // A refused configuration cannot call anything: the adapter is not even
    // usable in a generative mode.
    const provider = new BeyuOllamaProvider(config, { httpClient: refusingClient().client });
    expect(provider.mode).toBe("NOT_CONFIGURED");
  });

  it("refuses a cloud endpoint that is not explicitly allowlisted", () => {
    const config = resolveOllamaRuntimeConfig(cloudEnv({ [ENV_OLLAMA_ALLOWED_HOSTS]: "" }));
    expect(config.valid).toBe(false);
    expect(config.invalidReasons.join(" ")).toMatch(/not allowlisted/);
    expect(config.runtimeKind).toBe("OLLAMA_CLOUD");
  });

  it("refuses plaintext http to a cloud host", () => {
    const config = resolveOllamaRuntimeConfig(cloudEnv({ [ENV_OLLAMA_BASE_URL]: "http://ollama.com" }));
    expect(config.valid).toBe(false);
    expect(config.invalidReasons.join(" ")).toMatch(/must use https: for a non-loopback endpoint/);
  });

  it("requires an explicit model, PUBLIC ceiling, one attempt and bounded cloud timeout", () => {
    const missingModel = resolveOllamaRuntimeConfig(cloudEnv({ [ENV_OLLAMA_MODEL]: undefined }));
    expect(missingModel.valid).toBe(false);
    expect(missingModel.invalidReasons.join(" ")).toMatch(/NOELIA_OLLAMA_MODEL is not a valid/);

    const internal = resolveOllamaRuntimeConfig(cloudEnv({ NOELIA_OLLAMA_MAX_CLASSIFICATION: "INTERNAL" }));
    expect(internal.valid).toBe(false);
    expect(internal.invalidReasons.join(" ")).toMatch(/must be PUBLIC/);

    const retries = resolveOllamaRuntimeConfig(cloudEnv({ NOELIA_OLLAMA_MAX_ATTEMPTS: "2" }));
    expect(retries.valid).toBe(false);
    expect(retries.invalidReasons.join(" ")).toMatch(/must be 1 for cloud/);

    const longTimeout = resolveOllamaRuntimeConfig(cloudEnv({ NOELIA_OLLAMA_TIMEOUT_MS: "40000" }));
    expect(longTimeout.valid).toBe(false);
    expect(longTimeout.invalidReasons.join(" ")).toMatch(/must not exceed 30000/);
  });

  it("requires the official OLLAMA_API_KEY name and never echoes the value", () => {
    const missing = resolveOllamaRuntimeConfig(cloudEnv({ [ENV_OLLAMA_CLOUD_API_KEY]: undefined }));
    expect(missing.valid).toBe(false);
    expect(missing.invalidReasons.join(" ")).toMatch(/OLLAMA_API_KEY is required/);

    const legacyOnly = resolveOllamaRuntimeConfig(cloudEnv({
      [ENV_OLLAMA_CLOUD_API_KEY]: undefined,
      [ENV_OLLAMA_API_KEY]: FAKE_KEY,
    }));
    expect(legacyOnly.valid).toBe(false);
    expect(legacyOnly.invalidReasons.join(" ")).toMatch(/not the official Ollama Cloud credential/);

    for (const config of [missing, legacyOnly]) {
      const described = JSON.stringify(describeOllamaRuntimeConfig(config));
      expect(described).not.toContain(FAKE_KEY);
    }
  });

  it("accepts an explicitly opted-in, allowlisted, keyed cloud endpoint as CONFIGURED only", () => {
    const config = resolveOllamaRuntimeConfig(cloudEnv());
    expect(config.valid).toBe(true);
    expect(config.enabled).toBe(true);
    expect(config.cloudMode).toBe(true);
    expect(config.runtimeKind).toBe("OLLAMA_CLOUD");
    expect(config.providerId).toBe("PROV_OLLAMA_CLOUD");
    expect(config.providerName).toBe("Ollama Cloud");
    expect(config.maxClassification).toBe("PUBLIC");
    expect(config.maxAttempts).toBe(1);
    expect(config.timeoutMs).toBe(20_000);
    expect(config.endpointScope).toBe("CONFIGURED_REMOTE_HOST");
    // The credential VALUE is not part of the configuration object at all.
    expect(JSON.stringify(config)).not.toContain(FAKE_KEY);
    expect(JSON.stringify(describeOllamaRuntimeConfig(config))).not.toContain(FAKE_KEY);

    const provider = new BeyuOllamaProvider(config, { httpClient: refusingClient().client, env: cloudEnv() });
    // Configuration is never connectivity.
    expect(provider.mode).toBe("GENERATIVE");
    return provider.providerStatus({} as never).then((report) => {
      expect(AI_PROVIDER_STATUSES).toContain(report.status);
      expect(["CONFIGURED", "FAILED", "NOT_CONNECTED"]).toContain(report.status);
      expect(report.status).not.toBe("CONNECTED");
      expect(report.status).not.toBe("VERIFIED");
      expect(JSON.stringify(report)).not.toContain(FAKE_KEY);
    });
  });

  it("rejects a credential on a loopback endpoint (a local runtime has none)", () => {
    const config = resolveOllamaRuntimeConfig(
      cloudEnv({ [ENV_OLLAMA_BASE_URL]: "http://127.0.0.1:11434", [ENV_OLLAMA_ALLOWED_HOSTS]: "", [ENV_OLLAMA_CLOUD_OPT_IN]: undefined, [ENV_OLLAMA_CLOUD_API_KEY]: undefined, [ENV_OLLAMA_API_KEY]: FAKE_KEY }),
    );
    expect(config.valid).toBe(false);
    expect(config.invalidReasons.join(" ")).toMatch(/must not be set for a loopback endpoint/);
  });

  it("rejects a credential aimed at a host that is not an authorised https remote", () => {
    const config = resolveOllamaRuntimeConfig(
      cloudEnv({ [ENV_OLLAMA_BASE_URL]: "https://inference.example.internal:11434", [ENV_OLLAMA_ALLOWED_HOSTS]: "" }),
    );
    expect(config.valid).toBe(false);
    expect(config.invalidReasons.join(" ")).toMatch(/not allowlisted/);
  });
});

describe("Cloud credential handling (mock only — no real cloud request)", () => {
  it("never attaches a credential to a loopback request", async () => {
    // Even a hostile environment (a stray key) must not leak onto a local call.
    const client = new RecordingHttpClient(async () => jsonResponse(tagsPayload(["qwen2.5:0.5b"])));
    const config = resolveOllamaRuntimeConfig({
      [ENV_MODEL_PROVIDER]: "OLLAMA",
      [ENV_OLLAMA_BASE_URL]: "http://127.0.0.1:11434",
      [ENV_OLLAMA_MODEL]: "qwen2.5:0.5b",
    } as unknown as NodeJS.ProcessEnv);
    const provider = new BeyuOllamaProvider(config, { httpClient: client.client, env: { [ENV_OLLAMA_API_KEY]: FAKE_KEY } as unknown as NodeJS.ProcessEnv });

    const health = await provider.health({} as never);
    expect(health.status).toBe("CONNECTED");
    expect(client.callCount).toBe(1);
    const headers = client.requests[0].headers;
    expect(headers.authorization).toBeUndefined();
    expect(JSON.stringify(client.requests)).not.toContain(FAKE_KEY);
  });

  it("blocks Cloud endpoint health checks before sending the key or making any request", async () => {
    const client = new RecordingHttpClient(async () => jsonResponse(tagsPayload(["qwen2.5:0.5b"])));
    const env = cloudEnv();
    const provider = new BeyuOllamaProvider(resolveOllamaRuntimeConfig(env), { httpClient: client.client, env });

    const health = await provider.health({} as never);
    expect(health.status).toBe("NOT_CONNECTED");
    expect(health.ok).toBe(false);
    expect(health.detail).toMatch(/no request was sent/);
    expect(client.callCount).toBe(0);
    expect(JSON.stringify(health)).not.toContain(FAKE_KEY);
    const status = await provider.providerStatus({} as never);
    expect(JSON.stringify(status)).not.toContain(FAKE_KEY);
  });

  it("blocks cloud inference verification rather than sending a billable synthetic prompt", async () => {
    const client = new RecordingHttpClient(async () => jsonResponse(chatPayload()));
    const provider = new BeyuOllamaProvider(resolveOllamaRuntimeConfig(cloudEnv()), {
      httpClient: client.client,
      env: cloudEnv(),
    });
    const verification = await provider.verifyInference();
    expect(verification.status).toBe("BLOCKED");
    expect(verification.evidence).toContain("cost-unknown");
    expect(verification.evidence).toContain("no-request-sent");
    expect(client.callCount).toBe(0);
    expect(JSON.stringify(verification)).not.toContain(FAKE_KEY);
  });
});

describe("Official cloud inference remains denied by the $0.00 policy", () => {
  it("refuses even synthetic public inference before HTTP while cost eligibility is unknown", async () => {
    const client = new RecordingHttpClient(async () => jsonResponse(chatPayload()));
    const env = cloudEnv();
    const provider = new BeyuOllamaProvider(resolveOllamaRuntimeConfig(env), { httpClient: client.client, env });
    const response = await provider.run({
      requestId: "REQ_CLOUD_BLOCKED",
      routingId: "ART_CLOUD_BLOCKED",
      tenantId: "TEN_CLOUD",
      legalEntityId: null,
      countryCode: null,
      osId: null,
      task: "synthetic-public-test",
      capability: "governed-analysis",
      classification: "PUBLIC",
      riskLevel: "LOW",
      selectedModelId: "qwen2.5:0.5b",
      selectedProviderId: "PROV_OLLAMA_CLOUD",
      traceId: "TRACE_CLOUD_BLOCKED",
      prompt: "Synthetic public prompt only.",
      temperature: 0,
      maxTokens: 8,
    });
    expect(response.status).toBe("BLOCKED");
    expect(response.error).toMatch(/OLLAMA_CLOUD_COST_UNKNOWN/);
    expect(response.safety?.blocked).toBe(true);
    expect(response.output).toBeNull();
    expect(response.metadata.noRequestSent).toBe(true);
    expect(client.callCount).toBe(0);
    expect(JSON.stringify(response)).not.toContain(FAKE_KEY);
  });

  it("rejects sensitive classifications before composing or sending a prompt", async () => {
    const client = new RecordingHttpClient(async () => jsonResponse(chatPayload()));
    const env = cloudEnv();
    const provider = new BeyuOllamaProvider(resolveOllamaRuntimeConfig(env), { httpClient: client.client, env });
    const response = await provider.run({
      requestId: "REQ_CLOUD_SENSITIVE",
      routingId: "ART_CLOUD_SENSITIVE",
      tenantId: "TEN_CLOUD",
      legalEntityId: null,
      countryCode: null,
      osId: null,
      task: "restricted-data",
      capability: "governed-analysis",
      classification: "HIGHLY_RESTRICTED",
      riskLevel: "HIGH",
      selectedModelId: "qwen2.5:0.5b",
      selectedProviderId: "PROV_OLLAMA_CLOUD",
      traceId: "TRACE_CLOUD_SENSITIVE",
      prompt: "synthetic sensitive marker must not be sent",
      temperature: 0,
      maxTokens: 8,
    });
    expect(response.status).toBe("DENIED");
    expect(response.error).toMatch(/OLLAMA_CLASSIFICATION_LIMIT_EXCEEDED/);
    expect(client.callCount).toBe(0);
  });

  it("does not mount Cloud by default and requires both global and Ollama-specific opt-ins", () => {
    const env = cloudEnv();
    expect(defaultGovernedModelProviders(env).some((provider) => provider.id === "PROV_OLLAMA_CLOUD")).toBe(false);
    const mounted = defaultGovernedModelProviders({
      ...env,
      NOELIA_CLOUD_ENABLED: "true",
    } as NodeJS.ProcessEnv);
    expect(mounted.some((provider) => provider.id === "PROV_OLLAMA_CLOUD")).toBe(true);
    expect(mounted.map((provider) => provider.id)).not.toContain("PROV_GEMINI");
    expect(mounted.map((provider) => provider.id)).not.toContain("PROV_GROQ");
    expect(mounted.map((provider) => provider.id)).not.toContain("PROV_OPENROUTER");
  });
});
