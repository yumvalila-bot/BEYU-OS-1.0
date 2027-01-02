/**
 * X10THINK P3 — local model manifest: CONFIGURED ≠ VERIFIED, fail-closed.
 */
import { describe, expect, it } from "vitest";
import {
  LOCAL_MODEL_MANIFEST,
  assessLocalModel,
  localInferenceReadiness,
  validateManifestEntry,
  type LocalModelManifestEntry,
} from "../../src/lib/noelia/local/model-manifest";

const SHA = "a".repeat(64);

function entry(overrides: Partial<LocalModelManifestEntry> = {}): LocalModelManifestEntry {
  return {
    modelId: "local-llm-test-3b-q4",
    family: "LLM",
    runtime: "LLAMA_CPP",
    artifactSha256: SHA,
    sizeBytes: 2_000_000_000,
    codeLicenseSpdx: "MIT",
    weightsLicenseSpdx: "Apache-2.0",
    languages: ["en", "sw"],
    costClass: "LOCAL_FREE",
    benchmarks: [],
    ...overrides,
  };
}

describe("LM1 — the committed manifest claims nothing", () => {
  it("ships EMPTY: no weights exist in the repository and none are downloaded", () => {
    expect(LOCAL_MODEL_MANIFEST).toHaveLength(0);
  });

  it("readiness therefore reports NOT_CONFIGURED, honestly", () => {
    const readiness = localInferenceReadiness();
    expect(readiness.status).toBe("NOT_CONFIGURED");
    expect(readiness.verifiedEntries).toBe(0);
    expect(readiness.statement).toMatch(/deterministic analyst/i);
  });
});

describe("LM2 — validation fails closed", () => {
  it("blocks NOASSERTION/unknown licences for code AND weights", () => {
    expect(validateManifestEntry(entry({ codeLicenseSpdx: "NOASSERTION" }))).toContain("CODE_LICENSE_BLOCKED");
    expect(validateManifestEntry(entry({ weightsLicenseSpdx: "UNKNOWN" }))).toContain("WEIGHTS_LICENSE_BLOCKED");
  });

  it("blocks anything that is not LOCAL_FREE", () => {
    const findings = validateManifestEntry(entry({ costClass: "METERED_PAID" as never }));
    expect(findings).toContain("COST_CLASS_NOT_LOCAL_FREE");
  });

  it("requires a real SHA-256 checksum", () => {
    expect(validateManifestEntry(entry({ artifactSha256: "deadbeef" }))).toContain("ARTIFACT_CHECKSUM_MISSING");
  });
});

describe("LM3 — CONFIGURED ≠ VERIFIED", () => {
  const swBenchmark = { language: "sw", werPercent: 18.2, latencyP50Ms: 900, device: "Galaxy A21s", measuredOn: "2026-12-01" };
  const enBenchmark = { language: "en", werPercent: 9.1, latencyP50Ms: 700, device: "Galaxy A21s", measuredOn: "2026-12-01" };

  it("no on-device measurement → CONFIGURED, even with full benchmarks", () => {
    const assessment = assessLocalModel(entry({ benchmarks: [swBenchmark, enBenchmark] }), null);
    expect(assessment.state).toBe("CONFIGURED");
    expect(assessment.findings).toContain("ARTIFACT_NOT_MEASURED_ON_DEVICE");
  });

  it("a checksum mismatch is INVALID — a substituted artifact never degrades to 'configured'", () => {
    const assessment = assessLocalModel(entry(), "b".repeat(64));
    expect(assessment.valid).toBe(false);
    expect(assessment.findings).toContain("ARTIFACT_CHECKSUM_MISMATCH");
  });

  it("a missing Swahili benchmark keeps the entry CONFIGURED", () => {
    const assessment = assessLocalModel(entry({ benchmarks: [enBenchmark] }), SHA);
    expect(assessment.state).toBe("CONFIGURED");
    expect(assessment.findings).toContain("BENCHMARK_MISSING:sw");
  });

  it("VERIFIED requires measured checksum AND a benchmark per claimed language", () => {
    const assessment = assessLocalModel(entry({ benchmarks: [swBenchmark, enBenchmark] }), SHA);
    expect(assessment.state).toBe("VERIFIED");
    expect(assessment.findings).toHaveLength(0);
  });

  it("readiness aggregates without self-verification: manifest checksums alone cannot verify", () => {
    const manifest = [entry({ benchmarks: [swBenchmark, enBenchmark] })];
    expect(localInferenceReadiness(manifest).status).toBe("CONFIGURED");
    expect(
      localInferenceReadiness(manifest, new Map([["local-llm-test-3b-q4", SHA]])).status,
    ).toBe("VERIFIED");
  });
});
