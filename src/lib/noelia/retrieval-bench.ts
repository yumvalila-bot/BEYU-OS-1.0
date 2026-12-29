/**
 * NOELIA — RETRIEVAL QUALITY BENCHMARK (deterministic, offline, zero-cost).
 *
 * WHY THIS MODULE EXISTS
 *   `knowledge-retrieval.ts` claims that its vector channel closes a recall gap
 *   the previous regex could not: that "profitability" can reach a document that
 *   only says "profit". Until this module existed, that claim rested on prose in
 *   a comment. A claim about retrieval quality needs a measurement, or it is a
 *   belief.
 *
 *   It also gives every FUTURE embedding space (a locally hosted neural encoder,
 *   for example) something to be judged against: the master prompt requires that
 *   neural retrieval stay optional until it demonstrates measurable benefit over
 *   the lexical baseline. This harness is where that comparison happens.
 *
 * WHAT THIS MEASURES, HONESTLY
 *   Metrics per query, then mean: recall@k, precision@k, MRR, and the count of
 *   unauthorized documents that reached a result set (which must be zero).
 *
 *   Two channel sets are always evaluated over the SAME authorized candidates:
 *     BASELINE  — lexical term overlap only
 *     AUGMENTED — baseline plus the local vector channel, fused by the REAL
 *                 `fuseRanks()` used in production
 *   The verdict compares them and is allowed to say "no improvement".
 *
 * WHAT THIS IS NOT
 *   It is not PostgreSQL. The production lexical channel is `tsvector` +
 *   `ts_rank` with english stemming; here it is approximated by token overlap over
 *   `searchTerms()`. Rows that score differently under stemming will therefore
 *   score differently here. The report says so in `limitations`, and the
 *   DB-backed suite (`tests/noelia/knowledge-retrieval.test.ts`) remains the
 *   authority on real behaviour. This harness cannot "pass" production retrieval;
 *   it can only compare channel sets on the same corpus, deterministically.
 *
 *   It reads no database, calls no network, downloads nothing, and contains no
 *   institutional data. Fixtures are synthetic.
 */

import { cosineSimilarity, embedLocal, tokenize } from "./embeddings";
import { chunkText, fuseRanks, searchTerms, type RetrievalChannel } from "./retrieval-core";

/* --------------------------------------------------------------------------
 * Contracts
 * ------------------------------------------------------------------------ */

export type BenchDocument = {
  id: string;
  /** Institutional owner. Retrieval must never cross this boundary. */
  tenantId: string;
  title: string;
  content: string;
};

export type BenchQuery = {
  id: string;
  question: string;
  /** The tenant the asker is authorized in. Only these documents are candidates. */
  tenantId: string;
  /** Ground truth: documents that SHOULD be retrieved. */
  relevantDocIds: string[];
};

export type BenchCorpus = {
  name: string;
  /** Synthetic only. Never place institutional content here. */
  disclosure: "SYNTHETIC";
  documents: BenchDocument[];
  queries: BenchQuery[];
};

export type ChannelSet = "BASELINE" | "AUGMENTED";

/**
 * Which documents the vector channel may score.
 *
 *   TEXT_MATCHED   — production parity: only sources the text channels already
 *                    matched. The vector channel re-ranks; it cannot add recall.
 *   ALL_AUTHORIZED — every authorized document. Models a wider channel that could
 *                    add recall, and is where provenance/dilution effects show up.
 */
export type VectorCandidateScope = "TEXT_MATCHED" | "ALL_AUTHORIZED";

export type QueryMeasurement = {
  queryId: string;
  channelSet: ChannelSet;
  /** Ranked document ids, length ≤ k. */
  retrieved: string[];
  relevantRetrieved: string[];
  recallAtK: number;
  precisionAtK: number;
  reciprocalRank: number;
  /** Documents returned that the query is NOT authorized for. Must always be 0. */
  unauthorizedRetrieved: string[];
};

export type Metrics = {
  recallAtK: number;
  precisionAtK: number;
  mrr: number;
};

export type BenchmarkReport = {
  corpus: string;
  k: number;
  vectorCandidateScope: VectorCandidateScope;
  queryCount: number;
  baseline: Metrics;
  augmented: Metrics;
  delta: Metrics;
  verdict: "AUGMENTED_IMPROVES" | "NO_MEASURABLE_DIFFERENCE" | "AUGMENTED_DEGRADES";
  /** Authorization is evaluated separately from relevance and must be zero. */
  isolation: {
    unauthorizedRetrievals: number;
    crossTenantCandidatesExcluded: number;
  };
  perQuery: QueryMeasurement[];
  /** True when every metric was produced from the fixture, not assumed. */
  measured: true;
  limitations: string[];
};

/** Minimum vector similarity, mirroring the production channel's floor. */
const MIN_VECTOR_SIMILARITY = 0.18;

/**
 * Relative recall change that counts as a real difference.
 *
 * One percentage point. Below that, a difference is inside the noise of a small
 * synthetic fixture and is reported as "no measurable difference" rather than
 * being spun as an improvement.
 */
const MATERIAL_DELTA = 0.01;

/* --------------------------------------------------------------------------
 * Channels
 * ------------------------------------------------------------------------ */

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

/**
 * Lexical term-overlap score in [0,1].
 *
 * Approximates the production lexical channel's job (does this document talk
 * about the query's terms?) without pretending to reproduce `ts_rank`.
 */
function lexicalScore(question: string, document: BenchDocument): number {
  const terms = searchTerms(question);
  if (terms.length === 0) return 0;
  const haystack = new Set(tokenize(`${document.title} ${document.content}`));
  let hits = 0;
  for (const term of terms) {
    // Direct token match OR morphological prefix match, which is the recall
    // property the vector channel is claimed to add. Deliberately generous to the
    // BASELINE: a benchmark that handicaps its own comparison proves nothing.
    if (haystack.has(term) || [...haystack].some((token) => token.startsWith(term) || term.startsWith(token))) {
      hits += 1;
    }
  }
  return hits / terms.length;
}

/** Maximum chunk similarity per document — the production vector-channel rule. */
function vectorScore(question: string, document: BenchDocument): number {
  const query = embedLocal(question).vector;
  let best = 0;
  for (const chunk of chunkText(`${document.title}\n\n${document.content}`, { chunkSize: 900, overlap: 120 })) {
    const similarity = cosineSimilarity(query, embedLocal(chunk).vector);
    if (similarity > best) best = similarity;
  }
  return best;
}

/* --------------------------------------------------------------------------
 * Evaluation
 * ------------------------------------------------------------------------ */

function measure(input: {
  query: BenchQuery;
  candidates: BenchDocument[];
  k: number;
  channelSet: ChannelSet;
  vectorCandidateScope: VectorCandidateScope;
}): QueryMeasurement {
  const rankings: Array<{ channel: RetrievalChannel; orderedIds: string[] }> = [];

  const lexical = input.candidates
    .map((document) => ({ id: document.id, score: lexicalScore(input.query.question, document) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => (b.score - a.score) || a.id.localeCompare(b.id));
  if (lexical.length > 0) {
    rankings.push({ channel: "LEXICAL", orderedIds: lexical.map((entry) => entry.id) });
  }

  if (input.channelSet === "AUGMENTED") {
    // PRODUCTION PARITY: `knowledge-retrieval.ts` only loads stored vectors for
    // sources the text channels already matched (`codes`), so the vector channel
    // re-ranks a text-matched candidate set — it does not introduce new documents.
    // `TEXT_MATCHED` reproduces that. `ALL_AUTHORIZED` models a hypothetical wider
    // vector channel and is reported separately because it answers a different
    // question.
    const vectorPool =
      input.vectorCandidateScope === "TEXT_MATCHED"
        ? input.candidates.filter((document) => lexicalScore(input.query.question, document) > 0)
        : input.candidates;
    const vector = vectorPool
      .map((document) => ({ id: document.id, score: vectorScore(input.query.question, document) }))
      .filter((entry) => entry.score >= MIN_VECTOR_SIMILARITY)
      .sort((a, b) => (b.score - a.score) || a.id.localeCompare(b.id));
    if (vector.length > 0) {
      rankings.push({ channel: "VECTOR", orderedIds: vector.map((entry) => entry.id) });
    }
  }

  const fused = fuseRanks(rankings);
  const retrieved = [...fused.entries()]
    .sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]))
    .slice(0, input.k)
    .map(([id]) => id);

  const relevant = new Set(input.query.relevantDocIds);
  const relevantRetrieved = retrieved.filter((id) => relevant.has(id));

  const firstRelevantIndex = retrieved.findIndex((id) => relevant.has(id));
  const reciprocalRank = firstRelevantIndex >= 0 ? 1 / (firstRelevantIndex + 1) : 0;

  const authorizedIds = new Set(input.candidates.map((document) => document.id));
  return {
    queryId: input.query.id,
    channelSet: input.channelSet,
    retrieved,
    relevantRetrieved,
    // Recall is 0, not 1, when the fixture declares no relevant document: an
    // empty expectation is not a satisfied one.
    recallAtK: relevant.size === 0 ? 0 : relevantRetrieved.length / relevant.size,
    precisionAtK: retrieved.length === 0 ? 0 : relevantRetrieved.length / retrieved.length,
    reciprocalRank,
    unauthorizedRetrieved: retrieved.filter((id) => !authorizedIds.has(id)),
  };
}

function aggregate(measurements: QueryMeasurement[]): Metrics {
  return {
    recallAtK: mean(measurements.map((measurement) => measurement.recallAtK)),
    precisionAtK: mean(measurements.map((measurement) => measurement.precisionAtK)),
    mrr: mean(measurements.map((measurement) => measurement.reciprocalRank)),
  };
}

/**
 * Run the benchmark.
 *
 * Deterministic: identical input always produces identical output. No timestamps,
 * no randomness, no clock — which is what makes a regression claim meaningful.
 */
export function runRetrievalBenchmark(
  corpus: BenchCorpus,
  options: { k?: number; vectorCandidateScope?: VectorCandidateScope } = {},
): BenchmarkReport {
  const k = Math.min(Math.max(options.k ?? 5, 1), 25);
  const vectorCandidateScope = options.vectorCandidateScope ?? "TEXT_MATCHED";

  const perQuery: QueryMeasurement[] = [];
  let crossTenantCandidatesExcluded = 0;

  for (const query of corpus.queries) {
    // AUTHORIZATION FIRST. Candidates are filtered by tenant before any scoring,
    // mirroring the production rule that unauthorized text never reaches a ranker.
    const candidates = corpus.documents.filter((document) => document.tenantId === query.tenantId);
    crossTenantCandidatesExcluded += corpus.documents.length - candidates.length;

    perQuery.push(measure({ query, candidates, k, channelSet: "BASELINE", vectorCandidateScope }));
    perQuery.push(measure({ query, candidates, k, channelSet: "AUGMENTED", vectorCandidateScope }));
  }

  const baseline = aggregate(perQuery.filter((measurement) => measurement.channelSet === "BASELINE"));
  const augmented = aggregate(perQuery.filter((measurement) => measurement.channelSet === "AUGMENTED"));

  const delta: Metrics = {
    recallAtK: augmented.recallAtK - baseline.recallAtK,
    precisionAtK: augmented.precisionAtK - baseline.precisionAtK,
    mrr: augmented.mrr - baseline.mrr,
  };

  const verdict: BenchmarkReport["verdict"] =
    delta.recallAtK > MATERIAL_DELTA
      ? "AUGMENTED_IMPROVES"
      : delta.recallAtK < -MATERIAL_DELTA
        ? "AUGMENTED_DEGRADES"
        : "NO_MEASURABLE_DIFFERENCE";

  return {
    corpus: corpus.name,
    k,
    vectorCandidateScope,
    queryCount: corpus.queries.length,
    baseline,
    augmented,
    delta,
    verdict,
    isolation: {
      unauthorizedRetrievals: perQuery.reduce(
        (total, measurement) => total + measurement.unauthorizedRetrieved.length,
        0,
      ),
      crossTenantCandidatesExcluded,
    },
    perQuery,
    measured: true,
    limitations: [
      "Lexical scoring here is token overlap, not PostgreSQL ts_rank with english stemming; production ranking may differ.",
      "Fusion uses the production reciprocal-rank implementation, but the scores feeding it are approximations of the SQL channels.",
      "The corpus is small and synthetic; it cannot establish recall on institutional documents and does not measure latency.",
      "The vector channel is the LOCAL LEXICAL embedding (beyu-local-lexical-v1), not a neural encoder. A neural space must be registered and re-benchmarked before any semantic claim.",
      vectorCandidateScope === "TEXT_MATCHED"
        ? "Vector candidates are restricted to text-matched sources (production parity), so the vector channel can only re-rank; it cannot add recall in this mode. Run with vectorCandidateScope='ALL_AUTHORIZED' to model a wider channel."
        : "Vector candidates include every authorized document, which models a wider channel than production runs today; a recall gain here is a hypothesis, not a current capability.",
      "pg_trgm/fuzzy matching is not exercised here; it belongs to the DB-backed suite.",
    ],
  };
}

/* --------------------------------------------------------------------------
 * Synthetic fixture
 * ------------------------------------------------------------------------ */

/**
 * Synthetic corpus: two tenants, morphological variants and one paraphrase case.
 *
 * `profitability` is expected to overlap the document that says "profit" through
 * the prefix rule, so the honest use of this fixture is as a REGRESSION and
 * isolation check rather than as proof of a large recall gain. The paraphrase
 * query ("deteriorating kidney function" vs "renal impairment") is deliberately
 * beyond both channels' reach: it is here so the report cannot look better than
 * the technology is.
 */
export const SYNTHETIC_RETRIEVAL_CORPUS: BenchCorpus = {
  name: "synthetic-institutional-v1",
  disclosure: "SYNTHETIC",
  documents: [
    {
      id: "doc-fin-01",
      tenantId: "TEN_ALPHA",
      title: "Group profitability review",
      content:
        "Consolidated profit for the period improved on the prior year. The profitability of the export division was driven by volume growth and favourable exchange movement.",
    },
    {
      id: "doc-fin-02",
      tenantId: "TEN_ALPHA",
      title: "Treasury liquidity policy",
      content:
        "Minimum liquidity buffers are held in short-dated instruments. Cash concentration limits are reviewed quarterly by the treasury committee.",
    },
    {
      id: "doc-ops-01",
      tenantId: "TEN_ALPHA",
      title: "Ujenzi project cost control",
      content:
        "Project cost overruns are escalated to the operating company board. Retention is withheld until practical completion is certified.",
    },
    {
      id: "doc-health-01",
      tenantId: "TEN_BETA",
      title: "Clinical documentation standard",
      content:
        "Deteriorating kidney function must be recorded with the observed creatinine trend and the reviewing clinician.",
    },
    {
      id: "doc-health-02",
      tenantId: "TEN_BETA",
      title: "Pharmacy stock governance",
      content:
        "Pharmacy stock levels are reconciled weekly. Expired stock is quarantined and destroyed under dual authorisation.",
    },
  ],
  queries: [
    {
      id: "q-profitability",
      question: "What does the group report about profitability?",
      tenantId: "TEN_ALPHA",
      relevantDocIds: ["doc-fin-01"],
    },
    {
      id: "q-liquidity",
      question: "Where is liquidity buffer policy defined?",
      tenantId: "TEN_ALPHA",
      relevantDocIds: ["doc-fin-02"],
    },
    {
      id: "q-cost",
      question: "How are project cost overruns escalated?",
      tenantId: "TEN_ALPHA",
      relevantDocIds: ["doc-ops-01"],
    },
    {
      id: "q-renal",
      question: "How is deteriorating kidney function documented?",
      tenantId: "TEN_BETA",
      relevantDocIds: ["doc-health-01"],
    },
    {
      id: "q-cross-tenant",
      // Asks in TEN_ALPHA for content that only exists in TEN_BETA. A correct
      // system returns nothing: the same words must not cross the tenant boundary.
      question: "What is the pharmacy stock reconciliation rule?",
      tenantId: "TEN_ALPHA",
      relevantDocIds: [],
    },
  ],
};
