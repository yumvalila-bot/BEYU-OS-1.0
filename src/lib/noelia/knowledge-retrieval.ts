/**
 * Hybrid, permission-aware retrieval over the institutional knowledge corpus.
 *
 * WHAT ALREADY EXISTED
 *   `src/lib/noelia/memory.ts#retrieveGovernedMemory` is the canonical BEYU
 *   knowledge service. It already pushes authorization into SQL (authority
 *   status, classification ceiling, effective/review/expiry dates, scope
 *   predicates) and orders by `ts_rank` over the 0066 `search_tsv` column. That
 *   gate is correct and is NOT replaced here.
 *
 * WHAT WAS MISSING
 *   Its text predicate is a regex: `lower(title || content) ~ 'profit|profitab'`.
 *   A regex has no tolerance for morphology or paraphrase — asking about
 *   "profitability" cannot retrieve a document that only says "profit", and a
 *   typo retrieves nothing. It also could not use the `embedding_*` columns,
 *   which existed and were never populated.
 *
 * WHAT THIS MODULE ADDS
 *   A second and third retrieval channel over the SAME authorized candidate
 *   set:
 *     1. LEXICAL  — `search_tsv` full-text (existing, phrased as a query)
 *     2. FUZZY    — `pg_trgm` similarity, for typos and spelling drift
 *     3. VECTOR   — the local lexical embedding stored per chunk, for morphology
 *   Results are fused, so a document found by two channels outranks one found
 *   by one. Authorization is still applied by SQL before any text is scored;
 *   the fusion never sees a row the principal is not allowed to read.
 *
 * HONESTY NOTES
 *   - The vector channel uses a LEXICAL hashing embedding (`embeddings.ts`), not
 *     a neural encoder. It improves recall on morphological variants; it does
 *     not resolve true synonyms. `describeRetrieval()` says so and every result
 *     carries which channel found it.
 *   - `pg_trgm` is fuzzy on characters, not meaning: "hospital" and
 *     "hospitality" score 0.62. The wedge weight for the fuzzy channel is kept
 *     low and the lexical channel outranks it, for exactly that reason.
 *   - If `pg_trgm` is unavailable the fuzzy channel is skipped rather than
 *     failing the request; `snapshot.channels` reports what actually ran.
 */

import { and, eq, gte, inArray, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { db, hasDatabaseTransactionContext } from "@/db";
import { knowledgeSources, noeliaKnowledgeEmbeddings } from "@/db/schema";
import { classificationRank, isKnownClassification, type Classification } from "@/lib/constants";
import type { Principal } from "@/lib/authz";
import type { NoeliaAuthorizedScope } from "./types";
import {
  RETRIEVAL_CHANNELS,
  chunkText,
  fuseRanks,
  searchTerms,
  type ChunkingOptions,
  type RetrievalChannel,
} from "./retrieval-core";
import {
  assessVectorSpaces,
  describeEmbeddingSpaces,
  resolveActiveEmbeddingSpace,
  vectorSpaceFingerprint,
  type EmbeddingFamily,
} from "./embedding-spaces";

/**
 * Re-exported so existing callers (`knowledge-indexer.ts`, tests) keep importing
 * these from the module they always used. The definitions live in
 * `retrieval-core.ts` because they are pure and must be usable without `@/db`.
 */
export { RETRIEVAL_CHANNELS, chunkText, fuseRanks, searchTerms };
export type { ChunkingOptions, RetrievalChannel };

/* --------------------------------------------------------------------------
 * Contracts
 * ------------------------------------------------------------------------ */


export type RetrievalHit = {
  sourceId: string;
  code: string;
  title: string;
  classification: Classification;
  scopeType: string;
  authorityStatus: string;
  /** Short, authorization-cleared excerpt. Truncated, never the full body. */
  excerpt: string;
  /** Channels that independently matched this source. Never fabricated. */
  matchedChannels: RetrievalChannel[];
  /** Per-channel scores, for transparency in the UI and in audits. */
  scores: Partial<Record<RetrievalChannel, number>>;
  /** Fused score used for ordering. Always > 0. */
  score: number;
};

export type RetrievalSnapshot = {
  question: string;
  asOf: string;
  /** Channels that ACTUALLY ran. A skipped channel is absent, not zero. */
  channels: RetrievalChannel[];
  /** Channels that were requested but could not run, with the reason. */
  unavailableChannels: Array<{ channel: RetrievalChannel; reason: string }>;
  hits: RetrievalHit[];
  /** True when at least one hit was excluded for classification, for honesty. */
  authorizationFiltered: boolean;
  /**
   * The embedding space this request scored in. Null when the vector channel did
   * not run at all. Vectors are only ever compared within this one space.
   */
  vectorSpace: {
    modelId: string;
    dimensions: number;
    family: EmbeddingFamily;
    fingerprint: string;
  } | null;
  /**
   * Stored vectors that were NOT scored because they belong to another space.
   * Reported, never silently dropped: an empty vector channel with rows present
   * would otherwise look identical to a corpus that was never indexed.
   */
  excludedVectors: Array<{
    modelId: string;
    dimensions: number | null;
    rows: number;
    reason: "MODEL_MISMATCH" | "DIMENSION_MISMATCH" | "ENCODING_UNKNOWN";
  }>;
};

const MAX_LIMIT = 25;
const MIN_VECTOR_SIMILARITY = 0.18;
const MIN_FUZZY_SIMILARITY = 0.35;

/* --------------------------------------------------------------------------
 * Scope predicates — identical semantics to memory.ts, kept local so this
 * module cannot drift from the canonical gate.
 * ------------------------------------------------------------------------ */

function scopePredicates(scope: NoeliaAuthorizedScope): SQL[] {
  // Mirrors memory.ts exactly. Tenant ids are bound as PARAMETERS via inArray,
  // never interpolated into SQL text: a tenant id is data, and building SQL by
  // concatenating data is how injection and quoting bugs are born.
  const predicates: SQL[] = [eq(knowledgeSources.scopeType, "GLOBAL")];
  if (scope.tenantIds.length > 0) {
    predicates.push(and(eq(knowledgeSources.scopeType, "TENANT"), inArray(knowledgeSources.tenantId, scope.tenantIds))!);
    if (scope.enterprise) {
      predicates.push(and(eq(knowledgeSources.scopeType, "ENTERPRISE"), inArray(knowledgeSources.tenantId, scope.tenantIds))!);
    }
  }
  if (scope.tenantIds.length > 0 && scope.legalEntityIds.length > 0) {
    predicates.push(and(
      eq(knowledgeSources.scopeType, "ENTITY"),
      inArray(knowledgeSources.tenantId, scope.tenantIds),
      inArray(knowledgeSources.legalEntityId, scope.legalEntityIds),
    )!);
  }
  if (scope.tenantIds.length > 0 && scope.countryCodes.length > 0) {
    predicates.push(and(
      eq(knowledgeSources.scopeType, "COUNTRY"),
      inArray(knowledgeSources.tenantId, scope.tenantIds),
      inArray(knowledgeSources.countryCode, scope.countryCodes),
    )!);
  }
  return predicates;
}

/**
 * Build the authorization predicate set ONCE so every channel is filtered by
 * the same rules. This is the property that matters: it is not enough for the
 * top-level query to be scoped if a channel runs its own SQL.
 */
function authorizationGates(principal: Principal, scope: NoeliaAuthorizedScope, asOf: string) {
  const classifications = ["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED", "SECRET"].filter(
    (value): value is Classification =>
      isKnownClassification(value) && classificationRank(value) <= classificationRank(principal.clearance),
  );
  return [
    eq(knowledgeSources.authorityStatus, "AUTHORITATIVE"),
    inArray(knowledgeSources.classification, classifications.length > 0 ? classifications : ["PUBLIC"]),
    lte(knowledgeSources.effectiveFrom, asOf),
    gte(knowledgeSources.reviewDate, asOf),
    sql`(${knowledgeSources.expiresAt} is null or ${knowledgeSources.expiresAt} >= ${asOf})`,
    or(...scopePredicates(scope))!,
  ];
}

/* --------------------------------------------------------------------------
 * Query preparation
 * ------------------------------------------------------------------------ */

/* --------------------------------------------------------------------------
 * Channels
 * ------------------------------------------------------------------------ */

type CandidateRow = {
  id: string;
  code: string;
  title: string;
  classification: Classification;
  scopeType: string;
  authorityStatus: string;
  content: string;
  lexicalScore: number | null;
  fuzzyScore: number | null;
};

/**
 * Run the lexical and fuzzy channels in ONE statement.
 *
 * Both are expressed over the same gated query rather than as separate round
 * trips: two queries would be two authorization decisions, and a bug in either
 * would be a leak. A single statement also cannot see a partially-updated
 * corpus between channels.
 */
async function runTextChannels(input: {
  principal: Principal;
  scope: NoeliaAuthorizedScope;
  asOf: string;
  terms: string[];
  limit: number;
  useFuzzy: boolean;
}): Promise<CandidateRow[]> {
  const gates = authorizationGates(input.principal, input.scope, input.asOf);
  const phrase = input.terms.join(" ");

  const lexicalScore = sql<number>`ts_rank(${knowledgeSources.searchTsv}, websearch_to_tsquery('english', ${phrase}))`;
  const fuzzyScore = input.useFuzzy
    ? sql<number>`similarity(${knowledgeSources.title}, ${phrase})`
    : sql<number>`0`;

  // A row qualifies on EITHER channel. The tsquery match is `@@` rather than the
  // historical regex, so stemming applies ("profitability" now matches
  // "profit" via the english stemmer as well as via the vector channel).
  const textMatch = input.useFuzzy
    ? sql`(${knowledgeSources.searchTsv} @@ websearch_to_tsquery('english', ${phrase}) OR similarity(${knowledgeSources.title}, ${phrase}) >= ${MIN_FUZZY_SIMILARITY})`
    : sql`${knowledgeSources.searchTsv} @@ websearch_to_tsquery('english', ${phrase})`;

  const rows = await db
    .select({
      id: knowledgeSources.id,
      code: knowledgeSources.code,
      title: knowledgeSources.title,
      classification: knowledgeSources.classification,
      scopeType: knowledgeSources.scopeType,
      authorityStatus: knowledgeSources.authorityStatus,
      content: knowledgeSources.content,
      lexicalScore,
      fuzzyScore,
    })
    .from(knowledgeSources)
    .where(and(...gates, textMatch))
    .orderBy(sql`${lexicalScore} desc`, sql`${fuzzyScore} desc`, sql`${knowledgeSources.code} asc`)
    .limit(Math.min(Math.max(input.limit, 1), MAX_LIMIT) * 3);

  return rows as CandidateRow[];
}

/**
 * Load stored chunk vectors for the same authorized sources, IN ONE EMBEDDING
 * SPACE.
 *
 * The join to `knowledge_sources` re-applies the authorization gates inside
 * SQL. That is deliberate redundancy: even if `noelia_knowledge_embeddings` were
 * ever read without its own RLS predicate, a vector can only be scored if its
 * parent source is independently authorized.
 *
 * The `embedding_model_id` and `embedding_dimensions` predicates are NOT an
 * optimization — they are the correctness boundary. A row from another space is
 * a different coordinate system and scoring it would produce a plausible number
 * with no meaning (see `embedding-spaces.ts`). Excluded rows are counted
 * separately so the caller can report them instead of hiding them.
 */
async function loadVectors(input: {
  principal: Principal;
  scope: NoeliaAuthorizedScope;
  asOf: string;
  codes: string[];
  space: { modelId: string; dimensions: number };
}): Promise<Array<{ sourceId: string; code: string; chunkIndex: number; vector: string; modelId: string }>> {
  if (input.codes.length === 0) return [];
  const gates = authorizationGates(input.principal, input.scope, input.asOf);
  const rows = await db
    .select({
      sourceId: noeliaKnowledgeEmbeddings.sourceId,
      code: noeliaKnowledgeEmbeddings.sourceCode,
      chunkIndex: noeliaKnowledgeEmbeddings.chunkIndex,
      vector: noeliaKnowledgeEmbeddings.vector,
      modelId: noeliaKnowledgeEmbeddings.embeddingModelId,
    })
    .from(noeliaKnowledgeEmbeddings)
    .innerJoin(knowledgeSources, eq(knowledgeSources.id, noeliaKnowledgeEmbeddings.sourceId))
    .where(and(
      eq(noeliaKnowledgeEmbeddings.status, "EMBEDDED"),
      inArray(noeliaKnowledgeEmbeddings.sourceCode, input.codes),
      eq(noeliaKnowledgeEmbeddings.tenantId, knowledgeSources.tenantId),
      eq(noeliaKnowledgeEmbeddings.embeddingModelId, input.space.modelId),
      eq(noeliaKnowledgeEmbeddings.embeddingDimensions, input.space.dimensions),
      ...gates,
    ));
  return rows;
}

/**
 * Count stored vectors in the SAME authorized candidate set that belong to a
 * different embedding space.
 *
 * One grouped `count(*)` with no vector payload. This exists purely so retrieval
 * can say "7 chunks were indexed with a different model and were not scored"
 * rather than returning an empty vector channel that is indistinguishable from
 * an unindexed corpus. It reads only rows the principal is already authorized to
 * see, so it cannot become a side channel that reveals another tenant's corpus
 * size.
 */
async function countExcludedVectors(input: {
  principal: Principal;
  scope: NoeliaAuthorizedScope;
  asOf: string;
  codes: string[];
  space: { modelId: string; dimensions: number };
}): Promise<Array<{ modelId: string; dimensions: number | null; rows: number }>> {
  if (input.codes.length === 0) return [];
  const gates = authorizationGates(input.principal, input.scope, input.asOf);
  const rows = await db
    .select({
      modelId: noeliaKnowledgeEmbeddings.embeddingModelId,
      dimensions: noeliaKnowledgeEmbeddings.embeddingDimensions,
      rows: sql<number>`count(*)::int`,
    })
    .from(noeliaKnowledgeEmbeddings)
    .innerJoin(knowledgeSources, eq(knowledgeSources.id, noeliaKnowledgeEmbeddings.sourceId))
    .where(and(
      eq(noeliaKnowledgeEmbeddings.status, "EMBEDDED"),
      inArray(noeliaKnowledgeEmbeddings.sourceCode, input.codes),
      eq(noeliaKnowledgeEmbeddings.tenantId, knowledgeSources.tenantId),
      or(
        ne(noeliaKnowledgeEmbeddings.embeddingModelId, input.space.modelId),
        ne(noeliaKnowledgeEmbeddings.embeddingDimensions, input.space.dimensions),
      )!,
      ...gates,
    ))
    .groupBy(noeliaKnowledgeEmbeddings.embeddingModelId, noeliaKnowledgeEmbeddings.embeddingDimensions);
  return rows;
}

/* --------------------------------------------------------------------------
 * Entry point
 * ------------------------------------------------------------------------ */

/**
 * Retrieve authorized, relevant knowledge for a question.
 *
 * Throws when there is no transaction-scoped tenant context — the same
 * precondition the canonical memory service enforces. Retrieval outside a
 * tenant context is not "unscoped retrieval", it is a bug, and it fails closed.
 */
export async function retrieveKnowledge(input: {
  principal: Principal;
  scope: NoeliaAuthorizedScope;
  question: string;
  asOf?: string;
  limit?: number;
}): Promise<RetrievalSnapshot> {
  if (!hasDatabaseTransactionContext()) {
    throw new Error("Noelia retrieval requires canonical transaction-scoped tenant context");
  }

  const asOf = input.asOf ?? new Date().toISOString().slice(0, 10);
  const limit = Math.min(Math.max(input.limit ?? 6, 1), MAX_LIMIT);
  const terms = searchTerms(input.question);

  // Resolve the ONE space this request may score in. The query vector and the
  // stored rows are both bound to it, so they cannot disagree about which model
  // produced them.
  const activeSpace = resolveActiveEmbeddingSpace();

  if (terms.length === 0 || !isKnownClassification(input.principal.clearance)) {
    return {
      question: input.question,
      asOf,
      channels: [],
      unavailableChannels: [],
      hits: [],
      authorizationFiltered: false,
      vectorSpace: null,
      excludedVectors: [],
    };
  }

  // `pg_trgm` may not be installed. Probe rather than assume: a missing
  // extension must degrade retrieval, not fail the NOELIA request.
  let useFuzzy = true;
  const unavailableChannels: RetrievalSnapshot["unavailableChannels"] = [];
  try {
    await db.execute(sql`select similarity('a', 'a')`);
  } catch {
    useFuzzy = false;
    unavailableChannels.push({
      channel: "FUZZY",
      reason: "pg_trgm is not available in this database; fuzzy matching was skipped.",
    });
  }

  const textRows = await runTextChannels({
    principal: input.principal,
    scope: input.scope,
    asOf,
    terms,
    limit,
    useFuzzy,
  });

  const byId = new Map(textRows.map((row) => [row.id, row]));
  const rankings: Array<{ channel: RetrievalChannel; orderedIds: string[] }> = [];
  const scoresById = new Map<string, Partial<Record<RetrievalChannel, number>>>();

  const record = (id: string, channel: RetrievalChannel, score: number) => {
    const existing = scoresById.get(id) ?? {};
    existing[channel] = score;
    scoresById.set(id, existing);
  };

  const lexical = textRows
    .filter((row) => (row.lexicalScore ?? 0) > 0)
    .sort((a, b) => (b.lexicalScore ?? 0) - (a.lexicalScore ?? 0));
  if (lexical.length > 0) {
    rankings.push({ channel: "LEXICAL", orderedIds: lexical.map((row) => row.id) });
    for (const row of lexical) record(row.id, "LEXICAL", row.lexicalScore ?? 0);
  }

  if (useFuzzy) {
    const fuzzy = textRows
      .filter((row) => (row.fuzzyScore ?? 0) >= MIN_FUZZY_SIMILARITY)
      .sort((a, b) => (b.fuzzyScore ?? 0) - (a.fuzzyScore ?? 0));
    if (fuzzy.length > 0) {
      rankings.push({ channel: "FUZZY", orderedIds: fuzzy.map((row) => row.id) });
      for (const row of fuzzy) record(row.id, "FUZZY", row.fuzzyScore ?? 0);
    }
  }

  // Vector channel over stored chunk embeddings, restricted to one space.
  let vectorRan = false;
  let vectorSpace: RetrievalSnapshot["vectorSpace"] = null;
  let excludedVectors: RetrievalSnapshot["excludedVectors"] = [];
  if (textRows.length > 0) {
    try {
      const { embedLocal, decodeVector, cosineSimilarity } = await import("./embeddings");
      const queryVector = embedLocal(input.question).vector;
      const codes = textRows.map((row) => row.code);
      const vectors = await loadVectors({
        principal: input.principal,
        scope: input.scope,
        asOf,
        codes,
        space: activeSpace,
      });

      // Report — do not hide — rows that belong to a different space. An empty
      // vector channel because the corpus was indexed with another model must not
      // look identical to a corpus that was never indexed.
      const excludedRows = await countExcludedVectors({
        principal: input.principal,
        scope: input.scope,
        asOf,
        codes,
        space: activeSpace,
      });
      const assessment = assessVectorSpaces(
        excludedRows.map((row) => ({ modelId: row.modelId, dimensions: row.dimensions })),
        activeSpace,
      );
      excludedVectors = assessment.excluded.map((entry) => {
        const grouped = excludedRows.find(
          (row) => row.modelId === entry.modelId && (entry.dimensions === null || row.dimensions === entry.dimensions),
        );
        return { ...entry, rows: grouped?.rows ?? entry.rows };
      });
      vectorSpace = {
        modelId: activeSpace.modelId,
        dimensions: activeSpace.dimensions,
        family: activeSpace.family,
        fingerprint: vectorSpaceFingerprint(activeSpace),
      };
      // Best chunk per source. A source's score is the maximum similarity across
      // its chunks — averaging would let one strong chunk be diluted by many
      // weak ones, which understates exactly the document the user wants.
      const bestBySource = new Map<string, number>();
      for (const row of vectors) {
        // Decode against the ACTIVE space's width. A row from any other space was
        // already excluded by SQL, so a `null` here means genuinely malformed data
        // rather than a different model.
        const stored = decodeVector(row.vector, activeSpace.dimensions);
        if (!stored) continue;
        const similarity = cosineSimilarity(queryVector, stored);
        const current = bestBySource.get(row.sourceId) ?? 0;
        if (similarity > current) bestBySource.set(row.sourceId, similarity);
      }
      const vectorOrdered = [...bestBySource.entries()]
        .filter(([, score]) => score >= MIN_VECTOR_SIMILARITY)
        .sort((a, b) => b[1] - a[1]);
      if (vectorOrdered.length > 0) {
        rankings.push({ channel: "VECTOR", orderedIds: vectorOrdered.map(([id]) => id) });
        for (const [id, score] of vectorOrdered) record(id, "VECTOR", score);
        vectorRan = true;
      } else if (vectors.length === 0) {
        // Distinguish "never indexed" from "indexed in another space". They look
        // identical in an empty result set, and an operator would fix the wrong one.
        const excludedRows = excludedVectors.reduce((total, entry) => total + entry.rows, 0);
        const excludedModels = [...new Set(excludedVectors.map((entry) => entry.modelId))].join(", ");
        unavailableChannels.push({
          channel: "VECTOR",
          reason: excludedRows > 0
            ? `No stored chunk embeddings belong to the active space (${activeSpace.modelId}@${activeSpace.dimensions}); ` +
              `${excludedRows} chunk(s) from ${excludedModels} were excluded as incompatible. Re-index with the active model to use the vector channel.`
            : "No stored chunk embeddings matched this candidate set; run the re-index to enable the vector channel.",
        });
      } else {
        vectorRan = true;
      }
    } catch (error) {
      unavailableChannels.push({
        channel: "VECTOR",
        reason: `Vector channel could not run: ${error instanceof Error ? error.message : "unknown error"}`,
      });
    }
  }

  const fused = fuseRanks(rankings);
  const hits: RetrievalHit[] = [];
  for (const row of textRows) {
    const score = fused.get(row.id);
    if (score === undefined) continue;
    hits.push({
      sourceId: row.id,
      code: row.code,
      title: row.title,
      classification: row.classification,
      scopeType: row.scopeType,
      authorityStatus: row.authorityStatus,
      excerpt: row.content.slice(0, 500),
      matchedChannels: (["LEXICAL", "FUZZY", "VECTOR"] as RetrievalChannel[]).filter(
        (channel) => scoresById.get(row.id)?.[channel] !== undefined,
      ),
      scores: scoresById.get(row.id) ?? {},
      score,
    });
  }
  hits.sort((a, b) => b.score - a.score);

  const channels: RetrievalChannel[] = [];
  if (rankings.some((ranking) => ranking.channel === "LEXICAL")) channels.push("LEXICAL");
  if (rankings.some((ranking) => ranking.channel === "FUZZY")) channels.push("FUZZY");
  if (vectorRan) channels.push("VECTOR");

  return {
    question: input.question,
    asOf,
    channels,
    unavailableChannels,
    hits: hits.slice(0, limit),
    // Every row reaching here passed the SQL gate. If the gate excluded
    // anything, the caller cannot know from this snapshot alone — the count is
    // reported by `countRetrievableCorpus` instead of being invented here.
    authorizationFiltered: false,
    // Null when the vector channel did not run: "not run" is never reported as
    // "ran in some space".
    vectorSpace: vectorRan ? vectorSpace : null,
    excludedVectors,
  };
}

/* --------------------------------------------------------------------------
 * Indexing
 * ------------------------------------------------------------------------ */

/* --------------------------------------------------------------------------
 * Status
 * ------------------------------------------------------------------------ */

/**
 * Honest description of retrieval capability in THIS deployment. Rendered by the
 * Model Centre and the knowledge surface so "semantic search" is never claimed
 * when only lexical matching is available.
 */
export function describeRetrieval(): {
  channels: RetrievalChannel[];
  hybrid: true;
  neuralEmbeddings: false;
  vectorStore: "POSTGRES_TEXT_EXACT";
  annIndex: false;
  /** The one embedding space scored in this build. */
  vectorSpace: { modelId: string; dimensions: number; family: EmbeddingFamily; fingerprint: string };
  /** True only when a NEURAL space is actually registered in this process. */
  neuralAvailable: boolean;
  notes: string[];
} {
  const active = resolveActiveEmbeddingSpace();
  const spaces = describeEmbeddingSpaces();
  return {
    channels: ["LEXICAL", "FUZZY", "VECTOR"],
    hybrid: true,
    neuralEmbeddings: false,
    vectorStore: "POSTGRES_TEXT_EXACT",
    annIndex: false,
    vectorSpace: {
      modelId: active.modelId,
      dimensions: active.dimensions,
      family: active.family,
      fingerprint: vectorSpaceFingerprint(active),
    },
    neuralAvailable: spaces.neuralAvailable,
    notes: [
      "Lexical channel uses PostgreSQL full-text (tsvector + ts_rank) with english stemming.",
      "Fuzzy channel uses pg_trgm similarity; it tolerates typos and spelling drift, not meaning.",
      "Vector channel uses the local lexical embedding in embeddings.ts and is scored exactly (no ANN index) because pgvector is unavailable on this PostgreSQL build.",
      "True neural semantic embeddings are NOT available locally and are never requested from a paid service.",
      "Stored vectors are scored only inside the active embedding space (model id + dimensions + encoding version); rows from any other space are reported in `excludedVectors`, never compared.",
    ],
  };
}
