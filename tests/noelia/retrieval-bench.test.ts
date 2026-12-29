import { describe, expect, it } from "vitest";
import {
  SYNTHETIC_RETRIEVAL_CORPUS,
  runRetrievalBenchmark,
  type BenchCorpus,
} from "../../src/lib/noelia/retrieval-bench";

/**
 * TESTS RB1–RB5 — retrieval quality is MEASURED, not asserted.
 *
 * These are deterministic, database-free and network-free. They assert exact
 * metric values where the arithmetic is hand-checkable, and they assert the
 * direction of the two properties that actually matter institutionally:
 *   • cross-tenant content never reaches a result set, and
 *   • the vector channel is allowed to show no benefit.
 */

const TINY_CORPUS: BenchCorpus = {
  name: "tiny-hand-checked",
  disclosure: "SYNTHETIC",
  documents: [
    {
      id: "only-doc",
      tenantId: "TEN_A",
      title: "Treasury liquidity policy",
      content: "Minimum liquidity buffers are reviewed quarterly by the treasury committee.",
    },
    {
      id: "other-tenant-doc",
      tenantId: "TEN_B",
      title: "Treasury liquidity policy",
      content: "Minimum liquidity buffers are reviewed quarterly by the treasury committee.",
    },
  ],
  queries: [
    {
      id: "exact",
      question: "treasury liquidity policy",
      tenantId: "TEN_A",
      relevantDocIds: ["only-doc"],
    },
  ],
};

describe("RB1 — metric arithmetic is exact on a hand-checkable corpus", () => {
  it("computes recall 1, precision 1 and MRR 1 for a single exact hit", () => {
    const report = runRetrievalBenchmark(TINY_CORPUS, { k: 5 });
    expect(report.queryCount).toBe(1);
    expect(report.baseline.recallAtK).toBe(1);
    expect(report.baseline.precisionAtK).toBe(1);
    expect(report.baseline.mrr).toBe(1);
    expect(report.augmented.recallAtK).toBe(1);

    const measurement = report.perQuery.find((entry) => entry.channelSet === "BASELINE")!;
    expect(measurement.retrieved).toEqual(["only-doc"]);
    expect(measurement.relevantRetrieved).toEqual(["only-doc"]);
    expect(measurement.reciprocalRank).toBe(1);
  });

  it("returns recall 0 — not 1 — when a query declares no relevant document", () => {
    const report = runRetrievalBenchmark(SYNTHETIC_RETRIEVAL_CORPUS, { k: 5 });
    const empty = report.perQuery.filter((entry) => entry.queryId === "q-cross-tenant");
    expect(empty.length).toBe(2);
    for (const measurement of empty) {
      // An empty expectation is not a satisfied one.
      expect(measurement.recallAtK).toBe(0);
      expect(measurement.reciprocalRank).toBe(0);
    }
  });
});

describe("RB2 — tenant isolation holds before scoring", () => {
  it("never returns a document from another tenant, even when the text is identical", () => {
    const report = runRetrievalBenchmark(TINY_CORPUS, { k: 5 });
    // Both documents are byte-identical; only `tenantId` differs.
    for (const measurement of report.perQuery) {
      expect(measurement.retrieved).not.toContain("other-tenant-doc");
      expect(measurement.unauthorizedRetrieved).toEqual([]);
    }
    expect(report.isolation.unauthorizedRetrievals).toBe(0);
    expect(report.isolation.crossTenantCandidatesExcluded).toBeGreaterThan(0);
  });

  it("counts excluded cross-tenant candidates on the shared synthetic corpus", () => {
    const report = runRetrievalBenchmark(SYNTHETIC_RETRIEVAL_CORPUS, { k: 5 });
    expect(report.isolation.unauthorizedRetrievals).toBe(0);
    expect(report.isolation.crossTenantCandidatesExcluded).toBeGreaterThan(0);
  });
});

describe("RB3 — the benchmark is allowed to find no improvement", () => {
  it("reports NO_MEASURABLE_DIFFERENCE at production parity on the synthetic corpus", () => {
    const report = runRetrievalBenchmark(SYNTHETIC_RETRIEVAL_CORPUS, { k: 5 });
    // Recorded measurement at commit 92cea2c: both channel sets score 0.8 recall.
    // The vector channel re-ranks a text-matched set, so it cannot add recall.
    expect(report.vectorCandidateScope).toBe("TEXT_MATCHED");
    expect(report.baseline.recallAtK).toBeCloseTo(0.8, 10);
    expect(report.augmented.recallAtK).toBeCloseTo(0.8, 10);
    expect(report.delta.recallAtK).toBeCloseTo(0, 10);
    expect(report.verdict).toBe("NO_MEASURABLE_DIFFERENCE");
    expect(report.measured).toBe(true);
  });

  it("detects precision DILUTION when the vector channel is allowed wider candidates", () => {
    const wide = runRetrievalBenchmark(SYNTHETIC_RETRIEVAL_CORPUS, { k: 5, vectorCandidateScope: "ALL_AUTHORIZED" });
    expect(wide.vectorCandidateScope).toBe("ALL_AUTHORIZED");
    // Serving low-similarity documents lowers precision. The report must say so
    // rather than quietly ranking them as relevant.
    expect(wide.delta.precisionAtK).toBeLessThan(0);
    expect(wide.limitations.join(" ")).toMatch(/wider channel/i);
  });

  it("states its own limitations and never claims neural semantics", () => {
    const report = runRetrievalBenchmark(SYNTHETIC_RETRIEVAL_CORPUS, { k: 5 });
    const limitations = report.limitations.join(" ");
    expect(limitations).toMatch(/not PostgreSQL ts_rank/i);
    expect(limitations).toMatch(/not a neural encoder/i);
    expect(limitations).toMatch(/synthetic/i);
  });
});

describe("RB4 — determinism", () => {
  it("produces identical output across runs", () => {
    const first = runRetrievalBenchmark(SYNTHETIC_RETRIEVAL_CORPUS, { k: 3 });
    const second = runRetrievalBenchmark(SYNTHETIC_RETRIEVAL_CORPUS, { k: 3 });
    expect(second).toEqual(first);
    // No clock leaked into the result.
    expect(JSON.stringify(first)).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
  });

  it("bounds k so a pathological request cannot unbound the ranking", () => {
    expect(runRetrievalBenchmark(TINY_CORPUS, { k: 0 }).k).toBe(1);
    expect(runRetrievalBenchmark(TINY_CORPUS, { k: 1000 }).k).toBe(25);
  });
});

describe("RB5 — an apparent gain must be attributable, and misses are reported", () => {
  const SYNONYM_CORPUS: BenchCorpus = {
    name: "synonym-gap",
    disclosure: "SYNTHETIC",
    documents: [
      {
        id: "renal-doc",
        tenantId: "TEN_A",
        title: "Renal impairment guidance",
        content: "Impairment of renal function requires review by the attending physician.",
      },
      {
        id: "pharmacy-doc",
        tenantId: "TEN_A",
        title: "Pharmacy stock governance",
        content: "Pharmacy stock levels are reconciled weekly; expired stock is quarantined.",
      },
    ],
    queries: [
      { id: "synonym", question: "how is a kidney disorder documented", tenantId: "TEN_A", relevantDocIds: ["renal-doc"] },
    ],
  };

  it("records a miss at production parity when no term overlaps", () => {
    const report = runRetrievalBenchmark(SYNONYM_CORPUS, { k: 5 });
    // "kidney" appears in no document. With production parity the vector channel
    // only re-ranks text-matched candidates, so nothing is retrieved at all.
    expect(report.baseline.recallAtK).toBe(0);
    expect(report.augmented.recallAtK).toBe(0);
    expect(report.verdict).toBe("NO_MEASURABLE_DIFFERENCE");
  });

  it("labels a wide-channel gain as character overlap, never as semantics", () => {
    // MEASURED at commit 92cea2c: the wider vector channel retrieves the renal
    // document for a "kidney" query — because "disorder" and "documented" share
    // character 3-grams, NOT because the encoder knows kidney≈renal. The harness
    // reports the gain AND the dilution (the unrelated pharmacy document is also
    // returned, precision 0.5), and every report states that the encoder is not
    // neural. This test exists so the gain can never be quoted as semantic recall.
    const report = runRetrievalBenchmark(SYNONYM_CORPUS, { k: 5, vectorCandidateScope: "ALL_AUTHORIZED" });
    expect(report.augmented.recallAtK).toBe(1);
    expect(report.verdict).toBe("AUGMENTED_IMPROVES");
    expect(report.augmented.precisionAtK).toBeLessThan(1);
    expect(report.limitations.join(" ")).toMatch(/not a neural encoder/i);

    const augmented = report.perQuery.find((entry) => entry.channelSet === "AUGMENTED")!;
    expect(augmented.retrieved).toContain("renal-doc");
    expect(augmented.retrieved).toContain("pharmacy-doc");
  });
});
