import { describe, expect, it } from "vitest";
import { resolveColibriRuntimeConfig } from "@/lib/noelia/colibri-config";
import { assessColibriFit, hardwareFactsToDevice, validateHardwareFacts, type ColibriHardwareFacts } from "@/lib/noelia/colibri-hardware";

const enabled = {
  NOELIA_MODEL_PROVIDER: "COLIBRI",
  NOELIA_COLIBRI_MODEL: "approved-model",
  NOELIA_COLIBRI_ALLOWED_MODELS: "approved-model",
};

describe("Colibri governed configuration and recorded hardware assessment", () => {
  it("is disabled by default", () => {
    const config = resolveColibriRuntimeConfig({} as unknown as NodeJS.ProcessEnv);
    expect(config.enabled).toBe(false);
  });

  it("requires an explicit model allowlist and rejects unsafe remote endpoints", () => {
    const noAllowlist = resolveColibriRuntimeConfig({
      NOELIA_MODEL_PROVIDER: "COLIBRI",
      NOELIA_COLIBRI_MODEL: "approved-model",
    } as unknown as NodeJS.ProcessEnv);
    expect(noAllowlist.valid).toBe(false);
    const remote = resolveColibriRuntimeConfig({
      ...enabled,
      NOELIA_COLIBRI_BASE_URL: "http://example.test:8000",
      NOELIA_COLIBRI_ALLOWED_HOSTS: "example.test",
    } as unknown as NodeJS.ProcessEnv);
    expect(remote.valid).toBe(false);
    expect(remote.credentialEligible).toBe(false);
    const remoteWithoutKey = resolveColibriRuntimeConfig({
      ...enabled,
      NOELIA_COLIBRI_BASE_URL: "https://inference.example.test:8000",
      NOELIA_COLIBRI_ALLOWED_HOSTS: "inference.example.test",
    } as unknown as NodeJS.ProcessEnv);
    expect(remoteWithoutKey.valid).toBe(false);
    const remoteWithSyntheticKey = resolveColibriRuntimeConfig({
      ...enabled,
      NOELIA_COLIBRI_BASE_URL: "https://inference.example.test:8000",
      NOELIA_COLIBRI_ALLOWED_HOSTS: "inference.example.test",
      NOELIA_COLIBRI_API_KEY: "synthetic-test-key-123456",
    } as unknown as NodeJS.ProcessEnv);
    expect(remoteWithSyntheticKey.valid).toBe(true);
    expect(remoteWithSyntheticKey.credentialEligible).toBe(true);
  });

  it("accepts allowlisted model only for the local development endpoint", () => {
    const config = resolveColibriRuntimeConfig({ ...enabled } as unknown as NodeJS.ProcessEnv);
    expect(config.valid).toBe(true);
    expect(config.model).toBe("approved-model");
    expect(config.endpointScope).toBe("LOCAL_PROCESS");
  });

  it("maps only validated recorded free resources to the router", () => {
    const facts: ColibriHardwareFacts = {
      ramTotalGb: 32,
      ramFreeGb: 12,
      diskFreeGb: 100,
      vramTotalGb: 8,
      vramFreeGb: 6,
      backend: "cuda",
      os: "windows",
      arch: "x86_64",
      recordedAt: "2026-12-20T00:00:00.000Z",
    };
    expect(validateHardwareFacts(facts)).toEqual([]);
    expect(hardwareFactsToDevice(facts)).toEqual({ availableRamGb: 12, availableVramGb: 6 });
    expect(assessColibriFit(facts, {
      modelId: "synthetic", ramMinGb: 8, ramGoodGb: 12, diskGb: 20, vramMinGb: 4, backends: ["cuda"],
    })).toMatchObject({ fits: true, evidence: "DERIVED" });
    expect(assessColibriFit(facts, {
      modelId: "synthetic", ramMinGb: 14, ramGoodGb: 20, diskGb: 20, vramMinGb: 4, backends: ["cuda"],
    })).toMatchObject({ fits: false, reasons: ["RAM_INSUFFICIENT"] });
  });
});
