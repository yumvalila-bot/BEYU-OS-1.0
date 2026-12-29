import type { Classification } from "@/lib/constants";
import { classificationRank } from "@/lib/constants";
import type { ToolInvocationContext } from "./types";
import {
  type AIModelCapabilities,
  type AIModelKind,
  type AIModelMetadata,
  type AIModelProvider,
  type AIModelRequest,
  type AIModelResponse,
  type AIConfiguredMode,
  type AIError,
  type AIFinishReason,
  type AIProviderHealth,
  type AIProviderStatus,
  type AIProviderStatusReport,
  type AIUsage,
  type ModelExecutionRequest,
  type ModelExecutionResult,
} from "./model-provider";
import { readColibriCredential, resolveColibriRuntimeConfig, type ColibriRuntimeConfig } from "./colibri-config";

/**
 * Governed Colibri model runtime adapter.
 *
 * WHAT THIS IS
 *   The smallest adapter that satisfies the EXISTING provider-neutral contract
 *   (AIModelProvider) so an independently managed Colibri gateway
 *   (`coli serve`, OpenAI-compatible) can be selected through the governed
 *   model gateway. It adds no authority of its own: it cannot be reached
 *   unless (a) NOELIA_MODEL_PROVIDER=COLIBRI is explicitly configured
 *   server-side AND (b) the governed routing decision selects this provider
 *   for a registry-approved model.
 *
 *   Colibri is an optional inference runtime beneath HIVE. It never becomes
 *   a second NOELIA, a competing orchestrator, a parallel router or a
 *   governance authority. This adapter speaks only the OpenAI-compatible
 *   chat surface (`POST /v1/chat/completions`, `GET /health`,
 *   `GET /v1/models`); the Anthropic translation surface, the
 *   `/v1/systemone` decision API and the image endpoints are deliberately
 *   NOT used.
 *
 * INVARIANTS ENFORCED HERE
 *   - Fail closed when disabled, unconfigured or invalid: no network call.
 *   - Data-classification ceiling checked BEFORE any bytes leave the process.
 *   - Model allowlist checked BEFORE any bytes leave the process.
 *   - Bounded prompt size, bounded response size, bounded attempts, hard timeout.
 *   - Only http(s) endpoints, validated once in colibri-config.ts (no SSRF
 *     from user input; the endpoint is never taken from a request or a prompt).
 *   - Errors are stable machine codes. Raw upstream bodies, filesystem paths,
 *     credentials and prompt content are NEVER returned to callers or logs.
 *   - A failure NEVER falls back to another provider or model: the caller sees
 *     FAIL_CLOSED.
 *   - No automatic model download, no automatic provider switching, no paid
 *     fallback. A Colibri failure is terminal for the routed request.
 *
 * NON-GOALS
 *   - Streaming and embeddings are not implemented (the contract allows
 *     streaming to stay NOT_SUPPORTED; bounded non-streaming inference first).
 *   - No tool calls: this adapter cannot execute anything. Model output is
 *     untrusted data validated by the existing OutputGovernor.
 *   - No MCP surface: Colibri's MCP server is never exposed to NOELIA.
 *   - No lifecycle management: install/start/stop remain operator-only via
 *     the Colibri CLI.
 */

/* --------------------------------------------------------------------------
 * Injectable HTTP surface (keeps CI hermetic and tests deterministic).
 * ------------------------------------------------------------------------ */

export type ColibriHttpRequest = {
  url: string;
  method: "GET" | "POST";
  headers: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
};

export type ColibriStreamReader = {
  read(): Promise<{ done: boolean; value?: Uint8Array }>;
  cancel?: (reason?: unknown) => Promise<void> | void;
};

export type ColibriHttpResponse = {
  ok: boolean;
  status: number;
  /** Present on a real fetch Response; read with a hard byte cap when available. */
  body?: { getReader(): ColibriStreamReader } | null;
  text(): Promise<string>;
};

export type ColibriHttpClient = (request: ColibriHttpRequest) => Promise<ColibriHttpResponse>;

export const defaultColibriHttpClient: ColibriHttpClient = async (request) => {
  const response = await fetch(request.url, {
    method: request.method,
    headers: request.headers,
    body: request.body,
    signal: request.signal,
  });
  return response as unknown as ColibriHttpResponse;
};

export type ColibriProviderDependencies = {
  httpClient?: ColibriHttpClient;
  /**
   * Environment used ONLY to read the endpoint credential for a non-loopback
   * runtime. Injectable so tests never depend on the process environment and so
   * the secret stays out of the configuration object entirely.
   */
  env?: NodeJS.ProcessEnv;
  now?: () => Date;
};

/* --------------------------------------------------------------------------
 * Stable failure vocabulary (no upstream text ever leaves this module).
 * ------------------------------------------------------------------------ */

const HTTP_CODE = {
  RUNTIME_DISABLED: "COLIBRI_RUNTIME_DISABLED",
  RUNTIME_CONFIGURATION_INVALID: "COLIBRI_RUNTIME_CONFIGURATION_INVALID",
  CLASSIFICATION_LIMIT: "COLIBRI_CLASSIFICATION_LIMIT_EXCEEDED",
  PROMPT_SIZE: "COLIBRI_PROMPT_SIZE_LIMIT_EXCEEDED",
  MODEL_NOT_ALLOWED: "COLIBRI_MODEL_NOT_ALLOWED",
  TIMEOUT: "COLIBRI_TIMEOUT",
  UNREACHABLE: "COLIBRI_UNREACHABLE",
  HTTP_ERROR: "COLIBRI_HTTP_ERROR",
  MALFORMED: "COLIBRI_MALFORMED_RESPONSE",
  OVERSIZED: "COLIBRI_OVERSIZED_RESPONSE",
  MODEL_MISSING: "COLIBRI_MODEL_NOT_SERVED",
} as const;

const TRANSIENT_HTTP_STATUSES = new Set([502, 503, 504]);
const TRANSIENT_NETWORK_CODES = new Set(["ECONNRESET", "EAI_AGAIN", "ETIMEDOUT", "EPIPE", "UND_ERR_SOCKET"]);

type ColibriFailure = {
  code: string;
  message: string;
  category: AIError["category"];
  retryable: boolean;
  transient: boolean;
};

function failure(code: string, message: string, category: AIError["category"], transient = false): ColibriFailure {
  return { code, message, category, retryable: transient, transient };
}

function isAbortError(err: unknown): boolean {
  const name = (err as { name?: unknown })?.name;
  return name === "AbortError" || name === "TimeoutError";
}

function networkErrorCode(err: unknown): string | null {
  const direct = (err as { code?: unknown })?.code;
  if (typeof direct === "string") return direct;
  const cause = (err as { cause?: { code?: unknown } })?.cause?.code;
  return typeof cause === "string" ? cause : null;
}

/* --------------------------------------------------------------------------
 * Adapter
 * ------------------------------------------------------------------------ */

export type ColibriInferenceVerification = {
  ok: boolean;
  status: AIProviderStatus;
  detail: string;
  evidence: string[];
  checkedAt: string;
};

export class BeyuColibriProvider implements AIModelProvider {
  readonly id: string;
  readonly providerName: string;
  readonly kind: AIModelKind = "SELF_HOSTED";
  readonly modelId: string;
  readonly modelVersion: string;
  readonly mode: AIConfiguredMode;

  private readonly config: ColibriRuntimeConfig;
  private readonly http: ColibriHttpClient;
  private readonly env: NodeJS.ProcessEnv;
  private readonly now: () => Date;
  private lastStatus: AIProviderStatus = "NOT_CONNECTED";
  private lastStatusDetail = "Colibri runtime has not been probed in this process.";
  private lastStatusCheckedAt: string | null = null;

  constructor(config?: ColibriRuntimeConfig, dependencies?: ColibriProviderDependencies) {
    this.config = config ?? resolveColibriRuntimeConfig(dependencies?.env ?? process.env);
    this.http = dependencies?.httpClient ?? defaultColibriHttpClient;
    this.env = dependencies?.env ?? process.env;
    this.now = dependencies?.now ?? (() => new Date());
    this.id = this.config.providerId;
    this.providerName = this.config.providerName;
    this.modelId = this.config.model || "colibri-unconfigured";
    this.modelVersion = this.config.modelVersion;
    this.mode = this.config.enabled && this.config.valid ? "GENERATIVE" : "NOT_CONFIGURED";
  }

  private chatUrl(): string {
    return `${this.config.baseUrl}/v1/chat/completions`;
  }

  private healthUrl(): string {
    return `${this.config.baseUrl}/health`;
  }

  private modelsUrl(): string {
    return `${this.config.baseUrl}/v1/models`;
  }

  private headersFor(extra: Record<string, string>): Record<string, string> {
    const headers: Record<string, string> = { ...extra };
    // The credential is attached ONLY for an allowlisted non-loopback https
    // host. For loopback it is never attached (there is no credential).
    if (this.config.credentialEligible) {
      const credential = readColibriCredential(this.env);
      if (credential) headers.authorization = `Bearer ${credential}`;
    }
    return headers;
  }

  private recordStatus(status: AIProviderStatus, detail: string): void {
    this.lastStatus = status;
    this.lastStatusDetail = detail;
    this.lastStatusCheckedAt = this.now().toISOString();
  }

  getCapabilities(): string[] {
    return this.config.enabled && this.config.valid ? ["text-generation", "chat-completions"] : [];
  }

  async providerStatus(_context: ToolInvocationContext): Promise<AIProviderStatusReport> {
    if (!this.config.enabled || !this.config.valid) {
      this.recordStatus(
        "NOT_CONNECTED",
        !this.config.enabled
          ? "Colibri runtime is not selected in this environment."
          : "Colibri runtime configuration is invalid; fail closed.",
      );
    } else {
      const probe = await this.probeConnectivity();
      if (probe.ok) {
        this.recordStatus("CONNECTED", "Colibri gateway answered /health.");
      } else {
        this.recordStatus("FAILED", "Colibri gateway did not answer /health.");
      }
    }
    return {
      status: this.lastStatus,
      detail: this.lastStatusDetail,
      evidence: [`runtime-kind:${this.config.runtimeKind}`, `endpoint-scope:${this.config.endpointScope}`],
      checkedAt: this.lastStatusCheckedAt,
    };
  }

  async getMetadata(_context: ToolInvocationContext): Promise<Record<string, unknown>> {
    return {
      modelId: this.modelId,
      modelVersion: this.modelVersion,
      providerId: this.id,
      providerName: this.providerName,
      kind: this.kind,
      mode: this.mode,
      configured: this.config.enabled && this.config.valid,
      generativeInference: this.config.enabled && this.config.valid,
      runtime: "COLIBRI",
      endpointScope: this.config.endpointScope,
      runtimeKind: this.config.runtimeKind,
    };
  }

  async capabilities(_context: ToolInvocationContext): Promise<AIModelCapabilities> {
    return {
      capabilities: this.getCapabilities(),
      modalities: ["TEXT"],
      supportsStreaming: false,
      supportsEmbeddings: false,
      supportsToolCalls: false,
      contextWindow: null,
    };
  }

  async normalizedMetadata(context: ToolInvocationContext): Promise<AIModelMetadata> {
    const capabilities = await this.capabilities(context);
    return {
      ...capabilities,
      modelId: this.modelId,
      modelVersion: this.modelVersion,
      providerId: this.id,
      providerName: this.providerName,
      kind: this.kind,
      mode: this.mode,
      generativeInference: this.config.enabled && this.config.valid,
      deploymentType: "SELF_HOSTED",
      dataResidency: "BEYU_CONTROLLED",
      version: this.modelVersion,
    };
  }

  async health(_context: ToolInvocationContext): Promise<AIProviderHealth> {
    if (!this.config.enabled || !this.config.valid) {
      return {
        ok: false,
        detail: !this.config.enabled
          ? "Colibri runtime is not selected in this environment."
          : "Colibri runtime configuration is invalid; fail closed.",
        mode: this.mode,
        configured: false,
        reachable: false,
        checkedAt: this.now().toISOString(),
      };
    }
    const probe = await this.probeConnectivity();
    return {
      ok: probe.ok,
      detail: probe.ok ? "Colibri gateway is reachable." : "Colibri gateway is not reachable.",
      mode: this.mode,
      configured: true,
      reachable: probe.ok,
      checkedAt: this.now().toISOString(),
    };
  }

  async healthCheck(context: ToolInvocationContext): Promise<{ ok: boolean; detail: string }> {
    const report = await this.health(context);
    return { ok: report.ok, detail: report.detail };
  }

  /**
   * Prove the runtime can serve the configured model by listing /v1/models.
   * This is a connectivity + model-presence check only; it never runs
   * inference and never downloads anything.
   */
  async verifyInference(): Promise<ColibriInferenceVerification> {
    const checkedAt = this.now().toISOString();
    if (!this.config.enabled || !this.config.valid) {
      return {
        ok: false,
        status: "NOT_CONNECTED",
        detail: "Colibri runtime is not configured for verification.",
        evidence: [],
        checkedAt,
      };
    }
    const probe = await this.probeConnectivity();
    if (!probe.ok) {
      return { ok: false, status: "FAILED", detail: "Colibri gateway is not reachable.", evidence: [], checkedAt };
    }
    const outcome = await this.request({
      url: this.modelsUrl(),
      method: "GET",
      headers: this.headersFor({ accept: "application/json" }),
      timeoutMs: this.config.timeoutMs,
      attempts: 1,
    });
    if (!outcome.ok) {
      return {
        ok: false,
        status: "DEGRADED",
        detail: "Colibri gateway is reachable but /v1/models did not answer.",
        evidence: [],
        checkedAt,
      };
    }
    let payload: { data?: unknown };
    try {
      payload = JSON.parse(outcome.text) as { data?: unknown };
    } catch {
      return {
        ok: false,
        status: "DEGRADED",
        detail: "Colibri /v1/models returned a malformed body.",
        evidence: [],
        checkedAt,
      };
    }
    const served = Array.isArray(payload.data)
      ? payload.data
          .map((entry) => (entry as { id?: unknown })?.id)
          .filter((id): id is string => typeof id === "string")
      : [];
    const present = served.includes(this.config.model);
    return {
      ok: present,
      status: present ? "CONNECTED" : "DEGRADED",
      detail: present
        ? "Colibri gateway serves the configured model."
        : "Colibri gateway does not serve the configured model.",
      evidence: [`served-models:${served.length}`],
      checkedAt,
    };
  }

  async generate(request: ModelExecutionRequest): Promise<ModelExecutionResult> {
    const base = {
      requestId: request.requestId,
      routingId: request.routingId,
      modelId: this.modelId,
      modelVersion: this.modelVersion,
      providerId: this.id,
      providerName: this.providerName,
      modelKind: this.kind,
      executedAt: this.now().toISOString(),
    } as const;

    if (!this.config.enabled || !this.config.valid) {
      return {
        ...base,
        status: "NOT_SUPPORTED",
        output: null,
        error: `${HTTP_CODE.RUNTIME_DISABLED}: the Colibri runtime is not selected or not valid in this environment.`,
        metadata: {},
      };
    }
    return {
      ...base,
      status: "BLOCKED",
      output: null,
      error: "COLIBRI_GENERATIVE_SURFACE: use run() for governed generative execution; generate() is not a generative surface.",
      metadata: { configured: true },
    };
  }

  async execute(request: ModelExecutionRequest): Promise<ModelExecutionResult> {
    return {
      requestId: request.requestId,
      routingId: request.routingId,
      modelId: this.modelId,
      modelVersion: this.modelVersion,
      providerId: this.id,
      providerName: this.providerName,
      modelKind: this.kind,
      status: "NOT_SUPPORTED",
      output: null,
      error: "COLIBRI_HAS_NO_DETERMINISTIC_EXECUTE_PATH.",
      metadata: {},
      executedAt: this.now().toISOString(),
    };
  }

  async run(request: AIModelRequest): Promise<AIModelResponse> {
    const executedAt = this.now().toISOString();
    const base = {
      requestId: request.requestId,
      routingId: request.routingId,
      modelId: this.modelId,
      modelVersion: this.modelVersion,
      providerId: this.id,
      providerName: this.providerName,
      modelKind: this.kind,
      executedAt,
    } as const;

    if (!this.config.enabled) {
      return this.blocked(base, "NOT_SUPPORTED", `${HTTP_CODE.RUNTIME_DISABLED}: the Colibri runtime is not selected in this environment.`);
    }
    if (!this.config.valid) {
      return this.blocked(
        base,
        "NOT_SUPPORTED",
        `${HTTP_CODE.RUNTIME_CONFIGURATION_INVALID}: ${this.config.invalidReasons.length} configuration problem(s); fail closed.`,
      );
    }

    // Data-classification boundary — enforced BEFORE any byte leaves the process.
    // A policy denial is NOT a runtime fault, so the observed provider status is
    // deliberately left untouched.
    if (classificationRank(request.classification) > classificationRank(this.config.maxClassification)) {
      const detail = `${HTTP_CODE.CLASSIFICATION_LIMIT}: requested ${request.classification} exceeds the configured ceiling ${this.config.maxClassification}.`;
      return this.denied(base, detail, "classification-limit");
    }

    // Model allowlist boundary — enforced BEFORE any byte leaves the process.
    // The routed model must be the configured, allowlisted model. Any other
    // selection is a policy denial, never a silent substitution.
    if (request.selectedModelId !== this.config.model || !this.config.allowedModels.includes(this.config.model)) {
      // The registry-approved selection is authoritative; the adapter only
      // serves the exact configured allowlisted model. Even an additional
      // allowlisted model must not be silently substituted.
      return this.denied(base, `${HTTP_CODE.MODEL_NOT_ALLOWED}: the routed model does not exactly match the configured allowlisted model.`, "model-not-allowed");
    }

    const prompt = this.composePrompt(request);
    if (prompt.userPrompt.length > this.config.promptCharLimit) {
      return this.denied(
        base,
        `${HTTP_CODE.PROMPT_SIZE}: the governed prompt exceeds the ${this.config.promptCharLimit} character limit.`,
        "prompt-size-limit",
      );
    }

    const outcome = await this.chat({
      systemPolicy: prompt.systemPolicy,
      userPrompt: prompt.userPrompt,
      temperature: request.temperature ?? 0.2,
      maxTokens: request.maxTokens ?? 1024,
    });

    if (!outcome.ok) {
      const status = outcome.failure.category === "POLICY" ? "DENIED" : "FAIL_CLOSED";
      return this.blocked(
        base,
        status,
        `${outcome.failure.code}: the governed inference did not complete.`,
        { attempts: outcome.attempts, category: outcome.failure.category, retryable: outcome.failure.retryable },
        outcome.failure.code,
      );
    }

    if (outcome.reportedModel !== null && outcome.reportedModel !== this.config.model) {
      return this.blocked(
        base,
        "FAIL_CLOSED",
        `${HTTP_CODE.MODEL_NOT_ALLOWED}: runtime reported a different model than the configured selection.`,
        { attempts: outcome.attempts, category: "MODEL" },
        HTTP_CODE.MODEL_NOT_ALLOWED,
      );
    }

    return {
      ...base,
      // Model text is DATA. It is never an authorization, never a tool call and
      // never a policy decision. The existing OutputGovernor validates it again
      // before any consumer sees it.
      output: {
        text: outcome.content,
        content: outcome.content,
        generativeInference: true,
        runtime: "COLIBRI",
      },
      status: "COMPLETED",
      error: null,
      usage: outcome.usage,
      finishReason: outcome.finishReason,
      safety: { blocked: false, reasons: [] },
      metadata: {
        generativeInference: true,
        configured: true,
        runtime: "COLIBRI",
        endpointScope: this.config.endpointScope,
        runtimeKind: this.config.runtimeKind,
        attempts: outcome.attempts,
        timeoutMs: this.config.timeoutMs,
        // The reported model is what the RUNTIME said it served; the selected
        // model remains the registry-approved one. A mismatch is recorded, not
        // silently accepted as a substitution.
        runtimeReportedModel: outcome.reportedModel,
        modelMatchesSelection: outcome.reportedModel === this.modelId,
      },
    };
  }

  async stream(_request: ModelExecutionRequest): Promise<never> {
    throw new Error("NOT_SUPPORTED: streaming is not enabled for the Colibri adapter (bounded non-streaming inference first).");
  }

  async embed(_request: ModelExecutionRequest): Promise<never> {
    throw new Error("NOT_SUPPORTED: embeddings are not enabled for the Colibri adapter.");
  }

  /* ------------------------------------------------------------------------
   * Internals
   * ---------------------------------------------------------------------- */

  private composePrompt(request: AIModelRequest): { systemPolicy: string | null; userPrompt: string } {
    const systemPolicy = request.systemPolicy ?? null;
    return { systemPolicy, userPrompt: request.prompt };
  }

  private blocked(
    base: Record<string, unknown>,
    status: "NOT_SUPPORTED" | "DENIED" | "FAIL_CLOSED",
    error: string,
    metadata: Record<string, unknown> = {},
    code?: string,
  ): AIModelResponse {
    return {
      ...(base as unknown as AIModelResponse),
      status,
      output: null,
      error,
      usage: null,
      finishReason: "BLOCKED",
      safety: { blocked: true, reasons: [error] },
      metadata: { configured: this.config.enabled && this.config.valid, ...metadata, ...(code ? { code } : {}) },
    } as AIModelResponse;
  }

  private denied(base: Record<string, unknown>, detail: string, reason: string): AIModelResponse {
    return {
      ...(base as unknown as AIModelResponse),
      status: "DENIED",
      output: null,
      error: detail,
      usage: null,
      finishReason: "BLOCKED",
      safety: { blocked: true, reasons: [reason] },
      metadata: { configured: true, deniedBy: "COLIBRI_ADAPTER", reason },
    } as AIModelResponse;
  }

  private async probeConnectivity(): Promise<{ ok: boolean }> {
    const outcome = await this.request({
      url: this.healthUrl(),
      method: "GET",
      headers: this.headersFor({ accept: "application/json" }),
      timeoutMs: this.config.timeoutMs,
      attempts: 1,
    });
    return { ok: outcome.ok };
  }

  private async chat(input: {
    systemPolicy: string | null;
    userPrompt: string;
    temperature: number;
    maxTokens: number;
  }): Promise<
    | {
        ok: true;
        content: string;
        usage: AIUsage;
        finishReason: AIFinishReason;
        reportedModel: string | null;
        attempts: number;
      }
    | { ok: false; failure: ColibriFailure; attempts: number }
  > {
    const messages: Array<{ role: string; content: string }> = [];
    if (input.systemPolicy) messages.push({ role: "system", content: input.systemPolicy });
    messages.push({ role: "user", content: input.userPrompt });

    const body = JSON.stringify({
      model: this.config.model,
      messages,
      temperature: input.temperature,
      max_tokens: input.maxTokens,
      stream: false,
    });

    const outcome = await this.request({
      url: this.chatUrl(),
      method: "POST",
      headers: this.headersFor({ "content-type": "application/json", accept: "application/json" }),
      body,
      timeoutMs: this.config.timeoutMs,
      attempts: this.config.maxAttempts,
    });

    if (!outcome.ok) return { ok: false, failure: outcome.failure, attempts: outcome.attempts };

    let payload: ColibriChatPayload;
    try {
      payload = JSON.parse(outcome.text) as ColibriChatPayload;
    } catch {
      return { ok: false, failure: failure(HTTP_CODE.MALFORMED, "The runtime response was not valid JSON.", "MALFORMED_RESPONSE"), attempts: outcome.attempts };
    }

    const parsed = parseChatPayload(payload);
    if (!parsed.ok) {
      return { ok: false, failure: failure(HTTP_CODE.MALFORMED, parsed.reason, "MALFORMED_RESPONSE"), attempts: outcome.attempts };
    }

    return {
      ok: true,
      content: parsed.content,
      usage: parsed.usage,
      finishReason: parsed.finishReason,
      reportedModel: parsed.reportedModel,
      attempts: outcome.attempts,
    };
  }

  /** Single bounded HTTP attempt with timeout, plus the narrow retry policy. */
  private async request(input: {
    url: string;
    method: "GET" | "POST";
    headers: Record<string, string>;
    body?: string;
    timeoutMs: number;
    attempts: number;
  }): Promise<{ ok: true; text: string; attempts: number } | { ok: false; failure: ColibriFailure; attempts: number }> {
    let attemptsUsed = 0;
    let lastFailure: ColibriFailure = failure(HTTP_CODE.UNREACHABLE, "The runtime could not be reached.", "NETWORK", true);

    while (attemptsUsed < Math.max(1, input.attempts)) {
      attemptsUsed += 1;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), input.timeoutMs);
      try {
        const response = await this.http({
          url: input.url,
          method: input.method,
          headers: input.headers,
          body: input.body,
          signal: controller.signal,
        });

        if (!response.ok) {
          const transient = TRANSIENT_HTTP_STATUSES.has(response.status);
          lastFailure = failure(
            `${HTTP_CODE.HTTP_ERROR}_${response.status}`,
            "The runtime returned a non-success status.",
            response.status === 429 ? "RATE_LIMIT" : response.status === 401 || response.status === 403 ? "AUTHENTICATION" : "NETWORK",
            transient,
          );
          if (transient && attemptsUsed < input.attempts) continue;
          return { ok: false, failure: lastFailure, attempts: attemptsUsed };
        }

        const read = await readBoundedBody(response, this.config.responseByteLimit);
        if (!read.ok) {
          // An oversized or unreadable body is a protocol violation, not a
          // transient fault: fail closed without retrying.
          return {
            ok: false,
            failure: failure(
              read.oversized ? HTTP_CODE.OVERSIZED : HTTP_CODE.MALFORMED,
              read.oversized ? "The runtime response exceeded the accepted size." : "The runtime response could not be read.",
              "MALFORMED_RESPONSE",
            ),
            attempts: attemptsUsed,
          };
        }
        return { ok: true, text: read.text, attempts: attemptsUsed };
      } catch (err) {
        if (isAbortError(err)) {
          lastFailure = failure(HTTP_CODE.TIMEOUT, "The runtime did not answer within the configured timeout.", "TIMEOUT");
          return { ok: false, failure: lastFailure, attempts: attemptsUsed };
        }
        const code = networkErrorCode(err);
        const transient = code !== null && TRANSIENT_NETWORK_CODES.has(code);
        lastFailure = failure(HTTP_CODE.UNREACHABLE, "The runtime could not be reached.", "NETWORK", transient);
        if (transient && attemptsUsed < input.attempts) continue;
        return { ok: false, failure: lastFailure, attempts: attemptsUsed };
      } finally {
        clearTimeout(timer);
      }
    }

    return { ok: false, failure: lastFailure, attempts: attemptsUsed };
  }
}

/* --------------------------------------------------------------------------
 * Response parsing (bounded, shape-strict).
 * ------------------------------------------------------------------------ */

type ColibriChatPayload = {
  model?: unknown;
  choices?: unknown;
  usage?: unknown;
};

function asNonNegativeInt(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
}

export function parseChatPayload(payload: ColibriChatPayload): {
  ok: true;
  content: string;
  usage: AIUsage;
  finishReason: AIFinishReason;
  reportedModel: string | null;
} | { ok: false; reason: string } {
  const reportedModel = typeof payload.model === "string" ? payload.model : null;
  if (!Array.isArray(payload.choices) || payload.choices.length === 0) {
    return { ok: false, reason: "The runtime response contained no choices." };
  }
  const choice = payload.choices[0] as { message?: { content?: unknown }; finish_reason?: unknown } | null;
  if (!choice || typeof choice !== "object") {
    return { ok: false, reason: "The runtime response choice was malformed." };
  }
  const content = choice.message?.content;
  if (typeof content !== "string") {
    return { ok: false, reason: "The runtime response contained no text content." };
  }
  const finishReasonRaw = typeof choice.finish_reason === "string" ? choice.finish_reason : "unknown";
  const finishReason: AIFinishReason =
    finishReasonRaw === "stop" ? "STOP"
    : finishReasonRaw === "length" ? "LENGTH"
    : finishReasonRaw === "content_filter" ? "CONTENT_FILTER"
    : finishReasonRaw === "tool_calls" ? "TOOL_CALL"
    : "UNKNOWN";
  const usage = (payload.usage ?? {}) as { prompt_tokens?: unknown; completion_tokens?: unknown; total_tokens?: unknown };
  const inputTokens = asNonNegativeInt(usage.prompt_tokens);
  const outputTokens = asNonNegativeInt(usage.completion_tokens);
  const totalTokens = asNonNegativeInt(usage.total_tokens) || inputTokens + outputTokens;
  return {
    ok: true,
    content,
    usage: { inputTokens, outputTokens, totalTokens, inferenceCount: 1 },
    finishReason,
    reportedModel,
  };
}

export async function readBoundedBody(
  response: ColibriHttpResponse,
  byteLimit: number,
): Promise<{ ok: true; text: string } | { ok: false; oversized: boolean }> {
  if (response.body && typeof response.body.getReader === "function") {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.byteLength;
          if (total > byteLimit) {
            try {
              await reader.cancel?.();
            } catch {
              /* ignore */
            }
            return { ok: false, oversized: true };
          }
          chunks.push(value);
        }
      }
    } catch {
      return { ok: false, oversized: false };
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return { ok: true, text: new TextDecoder().decode(merged) };
  }
  const text = await response.text();
  if (new TextEncoder().encode(text).byteLength > byteLimit) return { ok: false, oversized: true };
  return { ok: true, text };
}

export function exceedsClassificationCeiling(classification: Classification | string, ceiling: Classification): boolean {
  return classificationRank(classification) > classificationRank(ceiling);
}
