import { describe, expect, it } from "vitest";
import { resolveColibriRuntimeConfig } from "@/lib/noelia/colibri-config";
import { BeyuColibriProvider, parseChatPayload, type ColibriHttpClient } from "@/lib/noelia/colibri-provider";
import type { AIModelRequest } from "@/lib/noelia/model-provider";

function enabledConfig() {
  return resolveColibriRuntimeConfig({
    NOELIA_MODEL_PROVIDER: "COLIBRI",
    NOELIA_COLIBRI_BASE_URL: "http://127.0.0.1:8000",
    NOELIA_COLIBRI_MODEL: "qwen3-test",
    NOELIA_COLIBRI_ALLOWED_MODELS: "qwen3-test",
  } as unknown as NodeJS.ProcessEnv);
}

function request(overrides: Partial<AIModelRequest> = {}): AIModelRequest {
  return {
    requestId: "req-test",
    routingId: "route-test",
    tenantId: "tenant-test",
    classification: "INTERNAL",
    countryCode: "TZ",
    capability: "text-generation",
    riskLevel: "LOW",
    selectedModelId: "qwen3-test",
    selectedProviderId: "PROV_COLIBRI_LOCAL",
    traceId: "trace-test",
    prompt: "Summarize synthetic test data.",
    systemPolicy: "Respond safely.",
    ...overrides,
  } as AIModelRequest;
}

function response(payload: unknown, status = 200) {
  const text = JSON.stringify(payload);
  return { ok: status >= 200 && status < 300, status, body: null, text: async () => text };
}

describe("Colibri provider contract (hermetic mocks; no real inference)", () => {
  it("is not configured by default and makes no request", async () => {
    let calls = 0;
    const http: ColibriHttpClient = async () => {
      calls += 1;
      return response({});
    };
    const provider = new BeyuColibriProvider(resolveColibriRuntimeConfig({} as NodeJS.ProcessEnv), { httpClient: http });
    expect(provider.mode).toBe("NOT_CONFIGURED");
    expect(provider.getCapabilities()).toEqual([]);
    const result = await provider.run(request());
    expect(result.status).toBe("NOT_SUPPORTED");
    expect(calls).toBe(0);
  });

  it("translates governed system and user messages to OpenAI-compatible chat", async () => {
    const seen: Array<{ url: string; body?: string }> = [];
    const http: ColibriHttpClient = async (input) => {
      seen.push({ url: input.url, body: input.body });
      return response({
        model: "qwen3-test",
        choices: [{ message: { role: "assistant", content: "Synthetic answer" }, finish_reason: "stop" }],
        usage: { prompt_tokens: 5, completion_tokens: 2, total_tokens: 7 },
      });
    };
    const provider = new BeyuColibriProvider(enabledConfig(), { httpClient: http });
    const result = await provider.run(request());
    expect(result.status).toBe("COMPLETED");
    expect(result.output?.text).toBe("Synthetic answer");
    expect(seen[0].url).toBe("http://127.0.0.1:8000/v1/chat/completions");
    expect(JSON.parse(seen[0].body!).messages).toEqual([
      { role: "system", content: "Respond safely." },
      { role: "user", content: "Summarize synthetic test data." },
    ]);
  });

  it("denies classification and model violations before network access", async () => {
    let calls = 0;
    const provider = new BeyuColibriProvider(enabledConfig(), {
      httpClient: async () => {
        calls += 1;
        return response({});
      },
    });
    const highClass = await provider.run(request({ classification: "RESTRICTED" as never }));
    const unapproved = await provider.run(request({ selectedModelId: "other-model" }));
    expect(highClass.status).toBe("DENIED");
    expect(unapproved.status).toBe("DENIED");
    expect(calls).toBe(0);
  });

  it("fails closed when runtime reports a different model", async () => {
    const provider = new BeyuColibriProvider(enabledConfig(), {
      httpClient: async () => response({
        model: "unexpected-model",
        choices: [{ message: { content: "not accepted" }, finish_reason: "stop" }],
      }),
    });
    const result = await provider.run(request());
    expect(result.status).toBe("FAIL_CLOSED");
    expect(result.output).toBeNull();
  });

  it("fails closed on malformed responses and disables unsupported features", async () => {
    const provider = new BeyuColibriProvider(enabledConfig(), {
      httpClient: async () => response({ choices: [] }),
    });
    const result = await provider.run(request());
    expect(result.status).toBe("FAIL_CLOSED");
    await expect(provider.stream(request())).rejects.toThrow("NOT_SUPPORTED");
    await expect(provider.embed(request())).rejects.toThrow("NOT_SUPPORTED");
    expect((await provider.capabilities({} as never)).supportsToolCalls).toBe(false);
    expect((await provider.capabilities({} as never)).supportsStreaming).toBe(false);
  });

  it("parses usage and finish reason without inferring unsupported capabilities", () => {
    expect(parseChatPayload({
      model: "qwen3-test",
      choices: [{ message: { content: "ok" }, finish_reason: "length" }],
      usage: { prompt_tokens: 3, completion_tokens: 4, total_tokens: 7 },
    })).toMatchObject({ ok: true, content: "ok", finishReason: "LENGTH", usage: { inputTokens: 3, outputTokens: 4, totalTokens: 7 } });
    expect(parseChatPayload({ choices: [{ message: { content: { unsafe: true } } }] })).toMatchObject({ ok: false });
  });
});
