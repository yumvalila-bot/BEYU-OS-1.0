#!/usr/bin/env node
/**
 * X10THINK — retrieval quality evaluation entry point.
 *
 * Runs the deterministic, database-free benchmark over the synthetic corpus and
 * prints the measured metrics. This exists so the retrieval claim in
 * `knowledge-retrieval.ts` can be re-checked by a reviewer with one command
 * instead of a code reading.
 *
 * It needs no DATABASE_URL, no network and no model. If it ever starts needing
 * one of those, the benchmark has stopped being a measurement of this codebase.
 *
 *   npm run eval:retrieval            # human-readable
 *   npm run eval:retrieval -- --json  # machine-readable
 *
 * The numbers printed are the benchmark's own output. They are NOT a claim that
 * production retrieval performs identically: the lexical channel here is token
 * overlap, not PostgreSQL `ts_rank`. See the report's `limitations`.
 */
import {
  SYNTHETIC_RETRIEVAL_CORPUS,
  runRetrievalBenchmark,
  type VectorCandidateScope,
} from "../../src/lib/noelia/retrieval-bench";

function format(scope: VectorCandidateScope): string {
  const report = runRetrievalBenchmark(SYNTHETIC_RETRIEVAL_CORPUS, { k: 5, vectorCandidateScope: scope });
  const percent = (value: number) => `${(value * 100).toFixed(1)}%`;

  const lines = [
    `corpus: ${report.corpus} (${report.queryCount} queries, k=${report.k}, vector candidates=${report.vectorCandidateScope})`,
    `  BASELINE  recall@k ${percent(report.baseline.recallAtK)}  precision@k ${percent(report.baseline.precisionAtK)}  MRR ${percent(report.baseline.mrr)}`,
    `  AUGMENTED recall@k ${percent(report.augmented.recallAtK)}  precision@k ${percent(report.augmented.precisionAtK)}  MRR ${percent(report.augmented.mrr)}`,
    `  delta     recall@k ${percent(report.delta.recallAtK)}  precision@k ${percent(report.delta.precisionAtK)}  MRR ${percent(report.delta.mrr)}`,
    `  verdict: ${report.verdict}`,
    `  isolation: unauthorized retrievals ${report.isolation.unauthorizedRetrievals}, cross-tenant candidates excluded ${report.isolation.crossTenantCandidatesExcluded}`,
    `  limitations:`,
    ...report.limitations.map((limitation) => `    - ${limitation}`),
  ];
  return lines.join("\n");
}

const json = process.argv.includes("--json");
const scopes: VectorCandidateScope[] = ["TEXT_MATCHED", "ALL_AUTHORIZED"];

if (json) {
  console.log(
    JSON.stringify(
      scopes.map((scope) => runRetrievalBenchmark(SYNTHETIC_RETRIEVAL_CORPUS, { k: 5, vectorCandidateScope: scope })),
      null,
      2,
    ),
  );
} else {
  console.log("X10THINK retrieval benchmark — deterministic, offline, synthetic corpus\n");
  for (const scope of scopes) {
    console.log(format(scope));
    console.log("");
  }
  console.log("TEXT_MATCHED reproduces production candidate scoping (the vector channel re-ranks text matches).");
  console.log("ALL_AUTHORIZED models a wider channel; a gain there is a hypothesis, not a current capability.");
}
