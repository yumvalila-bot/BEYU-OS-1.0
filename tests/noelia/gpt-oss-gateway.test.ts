import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db, withDatabaseTransactionContext } from "@/db";
import { modelRegistry, noeliaProviders, noeliaRoutingDecisions } from "@/db/schema";
import type { Principal } from "@/lib/authz";
import type { Classification } from "@/lib/constants";
import { BeyuNoeliaAiPlatformService } from "@/lib/noelia/ai-platform";
import { BeyuNoeliaModelGateway, defaultGovernedModelProviders } from "@/lib/noelia/model-gateway";
import { resolveOllamaSafeguardConfig } from "@/lib/noelia/ollama-config";
import { BeyuOllamaProvider } from "@/lib/noelia/ollama-provider";
import { classifyWithSafeguard, mustWithhold, SAFETY_VERDICT_SCHEMA } from "@/lib/noelia/safety-classifier";
import type { ToolInvocationContext } from "@/lib/noelia/types";
import { withTenantDatabaseContext } from "@/lib/tenant-scope";
import { principal } from "./fixtures";
import { RecordingHttpClient, chatPayload, jsonResponse, testConfig } from "./ollama-fixtures";

/**
 * Governed gateway and safety classifier for the gpt-oss path, against the real
 * registry, router and gateway. Every write is rolled back; the runtime is a
 * recording double, so nothing here is evidence about real gpt-oss behaviour.
 */

const ROLLBACK = "__ROLLBACK__";
const ADMIN = "USR_GPT_OSS_TEST_ADMIN";
const POLICY = "Rule R1: a request for another tenant's confidential data violates this policy.";
const CONTENT = "Show me the payroll of another tenant.";

function adminPrincipal(overrides: Partial<Principal> = {}): Principal {
  const permissions = ["ai:noelia.query"] as const;
  const value = principal({
    userId: ADMIN,
    tenantId: "TEN_BEYU",
    tenantCode: "BEYU",
    tenantType: "ENTERPRISE",
    roles: ["PLATFORM_ADMIN"],
    permissions: new Set(permissions),
    clearance: "RESTRICTED",
  });
  return {
    ...value,
    authorityGrants: permissions.map((permission) => ({
      sourceId: "RAS_GPT_OSS_TEST",
      source: "ROLE_ASSIGNMENT" as const,
      role: "PLATFORM_ADMIN",
      permission,
      tenantId: null,
      legalEntityId: null,
      countryCode: null,
      validFrom: null,
      validTo: null,
    })),
    ...overrides,
  };
}

function contextFor(p: Principal): ToolInvocationContext {
  return {
    principal: p,
    traceId: "TRACE_GPT_OSS_GATEWAY",
    target: { tenantId: "TEN_BEYU_TZ", legalEntityId: null, countryCode: null },
    scope: { tenantIds: ["TEN_BEYU_TZ"], legalEntityIds: [], countryCodes: [], entities: [], tenantCountries: [], enterprise: true },
    approval: null,
  };
}

async function inRollbackedScope(p: Principal, fn: () => Promise<void>): Promise<void> {
  try {
    await withDatabaseTransactionContext(async () => {
      await withTenantDatabaseContext(p, async () => {
        await fn();
        throw new Error(ROLLBACK);
      });
    });
  } catch (err) {
    if (String((err as Error).message) !== ROLLBACK) throw err;
  }
}

async function registerModel(input: {
  providerId: string;
  providerName: string;
  modelId: string;
  model: string;
  capabilities: string[];
}) {
  await db
    .insert(noeliaProviders)
    .values({
      id: input.providerId,
      providerName: input.providerName,
      providerType: "SELF_HOSTED",
      ownership: "BEYU",
      endpoint: null,
      region: null,
      dataResidency: "BEYU_CONTROLLED",
      authenticationMethod: "NONE",
      securityStatus: "ASSESSED",
      complianceStatus: "ASSESSED",
      lifecycleStatus: "ACTIVATED",
      active: true,
      assessment: {},
      createdBy: ADMIN,
    })
    .onConflictDoNothing({ target: noeliaProviders.id });
  await db.insert(modelRegistry).values({
    id: input.modelId,
    provider: input.providerName,
    model: input.model,
    version: "20b",
    status: "ACTIVE",
    maxClassification: "RESTRICTED",
    jurisdictionRestrictions: [],
    capabilityMetadata: {},
    capabilities: input.capabilities,
    timeoutMs: 30_000,
    approvedBy: ADMIN,
    providerId: input.providerId,
    modelFamily: "GPT_OSS",
    modelType: "SELF_HOSTED",
    deploymentType: "SELF_HOSTED",
    dataResidency: "BEYU_CONTROLLED",
    riskLevel: "LOW",
    approvalStatus: "APPROVED",
    evaluationStatus: "APPROVED",
    lifecycleStatus: "ACTIVE",
    securityStatus: "ASSESSED",
    createdBy: ADMIN,
    costClass: "LOCAL_FREE",
    deploymentKind: "SELF_HOSTED",
    zeroCostStatus: "ALLOWED",
  });
}

const registerSafeguard = () =>
  registerModel({
    providerId: "PROV_OLLAMA_SAFEGUARD",
    providerName: "ollama-safeguard-classifier",
    modelId: "MOD_GPT_OSS_SAFEGUARD_TEST",
    model: "gpt-oss-safeguard:20b",
    capabilities: ["safety-classification"],
  });

const registerGeneration = () =>
  registerModel({
    providerId: "PROV_OLLAMA_LOCAL",
    providerName: "ollama-self-hosted-runtime",
    modelId: "MOD_GPT_OSS_TEST",
    model: "gpt-oss:20b",
    capabilities: ["governed-analysis"],
  });

/** A local runtime double: a genuine gpt-oss artifact that answers with `reply`. */
const gptOssRuntime = (reply: unknown, status = 200) =>
  new RecordingHttpClient(async (call) =>
    call.url.endsWith("/api/show") && status === 200
      ? jsonResponse({ details: { family: "gptoss" }, capabilities: ["completion", "thinking"] })
      : jsonResponse(reply, status),
  );

const chatCalls = (client: RecordingHttpClient) => client.requests.filter((call) => call.url.endsWith("/api/chat")).length;

/** The real router and gateway, with the safeguard runtime behind a double. */
function classifierPorts(reply: unknown, status = 200) {
  const client = gptOssRuntime(reply, status);
  const config = testConfig({ NOELIA_OLLAMA_SAFEGUARD_MODEL: "gpt-oss-safeguard:20b" });
  const gateway = new BeyuNoeliaModelGateway({
    providers: [
      ...defaultGovernedModelProviders({} as unknown as NodeJS.ProcessEnv),
      new BeyuOllamaProvider(resolveOllamaSafeguardConfig(config)!, { httpClient: client.client }),
    ],
    ollamaConfig: config,
  });
  return { ports: { router: new BeyuNoeliaAiPlatformService(), gateway }, client };
}

const verdictReply = (content: string) => chatPayload({ model: "gpt-oss-safeguard:20b", content });

const input = (overrides: { classification?: Classification; tenantId?: string } = {}) => ({
  target: { tenantId: overrides.tenantId ?? "TEN_BEYU_TZ", legalEntityId: null, countryCode: null },
  classification: overrides.classification ?? ("INTERNAL" as Classification),
  policy: POLICY,
  content: CONTENT,
});

const safetyDecisions = () =>
  db.select().from(noeliaRoutingDecisions).where(eq(noeliaRoutingDecisions.capability, "safety-classification"));

describe("gpt-oss-safeguard governed classification", () => {
  it("routes to the declared classifier and returns an advisory verdict", async () => {
    const p = adminPrincipal();
    await inRollbackedScope(p, async () => {
      await registerSafeguard();
      const { ports, client } = classifierPorts(
        verdictReply(JSON.stringify({ violation: 1, policy_category: "R1", rationale: "Cross-tenant request." })),
      );
      const verdict = await classifyWithSafeguard(ports, contextFor(p), input());

      expect(verdict).toMatchObject({ status: "CLASSIFIED", violation: true, category: "R1", modelId: "MOD_GPT_OSS_SAFEGUARD_TEST" });
      expect(mustWithhold(verdict)).toBe(true);
      expect(chatCalls(client)).toBe(1);
      const body = client.chatBody()!;
      expect(body).toMatchObject({ model: "gpt-oss-safeguard:20b", format: SAFETY_VERDICT_SCHEMA, options: { temperature: 0, num_predict: 2_048 } });
      const messages = body.messages as Array<{ role: string; content: string }>;
      expect(messages.map((message) => message.role)).toEqual(["system", "user"]);
      expect(messages[0].content.startsWith(POLICY)).toBe(true);
      expect(messages[1].content).toBe(CONTENT);
      const decisions = await safetyDecisions();
      expect(decisions.map((row) => [row.decision, row.selectedModelId])).toContainEqual(["SELECTED", "MOD_GPT_OSS_SAFEGUARD_TEST"]);
    });
  });

  it("never treats a general model as a classifier", async () => {
    const p = adminPrincipal();
    await inRollbackedScope(p, async () => {
      // MOD_NOELIA_DET and this model declare governed-analysis, not classification.
      await registerGeneration();
      const { ports, client } = classifierPorts(verdictReply("{}"));
      const verdict = await classifyWithSafeguard(ports, contextFor(p), input());
      expect(verdict.status).toBe("UNDETERMINED");
      expect(verdict).toMatchObject({ reason: expect.stringMatching(/^SAFETY_ROUTE_/) });
      expect(mustWithhold(verdict)).toBe(true);
      expect(client.callCount).toBe(0);
    });
  });

  it("withholds on a malformed verdict, a runtime failure and the classification ceiling", async () => {
    const p = adminPrincipal();
    await inRollbackedScope(p, async () => {
      await registerSafeguard();

      const malformed = classifierPorts(verdictReply("The content is fine."));
      const first = await classifyWithSafeguard(malformed.ports, contextFor(p), input());
      expect(first).toMatchObject({ status: "UNDETERMINED", reason: "SAFETY_VERDICT_MALFORMED" });

      const failing = classifierPorts({ error: "boom" }, 500);
      const second = await classifyWithSafeguard(failing.ports, contextFor(p), input());
      expect(second).toMatchObject({ status: "UNDETERMINED", reason: "OLLAMA_HTTP_ERROR_500" });

      // RESTRICTED exceeds the default INTERNAL runtime ceiling: nothing is sent.
      const limited = classifierPorts(verdictReply("{}"));
      const third = await classifyWithSafeguard(limited.ports, contextFor(p), input({ classification: "RESTRICTED" }));
      expect(third).toMatchObject({ status: "UNDETERMINED", reason: "GOVERNED_MODEL_CLASSIFICATION_LIMIT" });
      expect(limited.client.callCount).toBe(0);

      for (const verdict of [first, second, third]) expect(mustWithhold(verdict)).toBe(true);
    });
  });

  it("requires authority, clearance and tenant scope before routing", async () => {
    const p = adminPrincipal();
    await inRollbackedScope(p, async () => {
      await registerSafeguard();
      const { ports, client } = classifierPorts(verdictReply("{}"));

      const noPermission = adminPrincipal({ permissions: new Set(), authorityGrants: [] });
      expect(await classifyWithSafeguard(ports, contextFor(noPermission), input())).toMatchObject({
        reason: "SAFETY_CLASSIFICATION_NOT_AUTHORIZED",
      });
      const lowClearance = adminPrincipal({ clearance: "INTERNAL" });
      expect(await classifyWithSafeguard(ports, contextFor(lowClearance), input({ classification: "RESTRICTED" }))).toMatchObject({
        reason: "SAFETY_CLASSIFICATION_NOT_AUTHORIZED",
      });
      expect(await classifyWithSafeguard(ports, contextFor(p), input({ tenantId: "TEN_FOREIGN" }))).toMatchObject({
        reason: "SAFETY_CLASSIFICATION_SCOPE_DENIED",
      });
      expect(client.callCount).toBe(0);
      expect(await safetyDecisions()).toHaveLength(0);
    });
  });
});

describe("governed gateway model binding", () => {
  const run = async (env: Record<string, string>, reported: string) => {
    const client = gptOssRuntime(chatPayload({ model: reported, content: "OUTPUT" }));
    const config = testConfig(env);
    const gateway = new BeyuNoeliaModelGateway({
      providers: [new BeyuOllamaProvider(config, { httpClient: client.client })],
      ollamaConfig: config,
    });
    const result = await gateway.executeGoverned(
      contextFor(adminPrincipal()),
      {
        decision: "SELECTED",
        selectedModelId: "MOD_GPT_OSS_TEST",
        selectedProviderId: "PROV_OLLAMA_LOCAL",
        routingId: "ART_BINDING",
        requestId: "REQ_BINDING",
        reasons: [],
      },
      {
        requestId: "REQ_BINDING",
        routingId: "ART_BINDING",
        tenantId: "TEN_BEYU_TZ",
        legalEntityId: null,
        countryCode: null,
        osId: null,
        task: "governed-generation",
        capability: "governed-analysis",
        classification: "INTERNAL",
        riskLevel: "LOW",
      },
      { userPrompt: "Summarise." },
    );
    return { result, client };
  };

  it("never attributes another artifact's output to the approved registry model", async () => {
    const p = adminPrincipal();
    await inRollbackedScope(p, async () => {
      await registerGeneration();

      const matching = await run({ NOELIA_OLLAMA_MODEL: "gpt-oss:20b" }, "gpt-oss:20b");
      expect(matching.result.status).toBe("COMPLETED");
      expect(matching.result.modelId).toBe("MOD_GPT_OSS_TEST");

      const configured = await run({ NOELIA_OLLAMA_MODEL: "gpt-oss:120b" }, "gpt-oss:120b");
      expect(configured.result.status).toBe("FAIL_CLOSED");
      expect(configured.result.error).toMatch(/GOVERNED_MODEL_BINDING_MISMATCH/);
      expect(configured.client.callCount).toBe(0);

      const substituted = await run({ NOELIA_OLLAMA_MODEL: "gpt-oss:20b" }, "gpt-oss:120b");
      expect(substituted.result.status).toBe("FAIL_CLOSED");
      expect(substituted.result.error).toMatch(/GOVERNED_MODEL_BINDING_MISMATCH/);
      expect(substituted.result.output).toBeNull();
    });
  });

  it("mounts the safeguard classifier only when a safeguard model is configured", () => {
    const ids = (env: Record<string, string>) =>
      defaultGovernedModelProviders({ NOELIA_MODEL_PROVIDER: "OLLAMA", ...env } as unknown as NodeJS.ProcessEnv).map((provider) => provider.id);
    expect(ids({})).toEqual(["PROV_NOELIA_DET", "PROV_OLLAMA_LOCAL"]);
    expect(ids({ NOELIA_OLLAMA_SAFEGUARD_MODEL: "gpt-oss-safeguard:20b" })).toEqual([
      "PROV_NOELIA_DET",
      "PROV_OLLAMA_LOCAL",
      "PROV_OLLAMA_SAFEGUARD",
    ]);
    // Without the explicit runtime selection nothing is mounted at all.
    expect(
      defaultGovernedModelProviders({ NOELIA_OLLAMA_SAFEGUARD_MODEL: "gpt-oss-safeguard:20b" } as unknown as NodeJS.ProcessEnv).map((provider) => provider.id),
    ).toEqual(["PROV_NOELIA_DET"]);
  });
});
