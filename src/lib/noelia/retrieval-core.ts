/**
 * NOELIA — RETRIEVAL PRIMITIVES THAT DO NOT TOUCH A DATABASE.
 *
 * WHY THIS MODULE EXISTS
 *   These functions previously lived inside `knowledge-retrieval.ts`, which
 *   imports `@/db`. That import makes the module unusable anywhere a database
 *   connection is not configured — including the deterministic retrieval
 *   benchmark (`retrieval-bench.ts`) and its unit tests, which must run in an
 *   environment with no database at all.
 *
 *   Moving the pure primitives (channel vocabulary, rank fusion, query-term
 *   reduction, chunking) here lets evaluation code reuse the REAL fusion and
 *   the REAL chunker instead of a parallel copy that could silently drift from
 *   production behaviour.
 *
 * WHAT DID NOT MOVE
 *   Authorization, SQL, scope predicates, embedding-space enforcement and the
 *   retrieval entry point all remain in `knowledge-retrieval.ts`. Nothing here
 *   authorizes anything: these are arithmetic and string functions.
 *
 * BACKWARD COMPATIBILITY
 *   `knowledge-retrieval.ts` re-exports every symbol below, so existing imports
 *   (`chunkText` in the indexer, `searchTerms`/`chunkText` in tests) are
 *   unchanged.
 */

/* --------------------------------------------------------------------------
 * Channel vocabulary
 * ------------------------------------------------------------------------ */

export const RETRIEVAL_CHANNELS = ["LEXICAL", "FUZZY", "VECTOR"] as const;
export type RetrievalChannel = (typeof RETRIEVAL_CHANNELS)[number];

/**
 * Channel weights.
 *
 * The lexical channel is authoritative about relevance: it uses PostgreSQL's
 * stemming and stopword handling and is the only channel that understands
 * phrase structure. Fuzzy is lowest because character similarity is the least
 * trustworthy signal (hospital/hospitality). Vector sits between them: better
 * than characters alone, weaker than real lexical agreement.
 *
 * These are deliberately NOT normalized to sum to 1 — they are relative
 * confidences, and a fused score is only ever compared against another fused
 * score from the same query.
 */
export const CHANNEL_WEIGHTS: Record<RetrievalChannel, number> = {
  LEXICAL: 1,
  VECTOR: 0.55,
  FUZZY: 0.3,
};

/**
 * Reciprocal-rank fusion.
 *
 * Chosen over score normalization because the three channels produce scores on
 * incomparable scales (ts_rank ~0.0–0.1, trigram 0–1, cosine 0–1). Normalizing
 * them would mean inventing a common scale; rank fusion only assumes that each
 * channel's internal ordering is meaningful, which is true of all three.
 *
 * The constant 60 is the standard RRF damping factor: it keeps a channel from
 * dominating purely because it returned few results.
 */
export const RRF_K = 60;

export function fuseRanks(rankings: Array<{ channel: RetrievalChannel; orderedIds: string[] }>): Map<string, number> {
  const fused = new Map<string, number>();
  for (const { channel, orderedIds } of rankings) {
    orderedIds.forEach((id, index) => {
      const contribution = (CHANNEL_WEIGHTS[channel] * 1) / (RRF_K + index + 1);
      fused.set(id, (fused.get(id) ?? 0) + contribution);
    });
  }
  return fused;
}

/* --------------------------------------------------------------------------
 * Query preparation
 * ------------------------------------------------------------------------ */

/**
 * Reduce a natural-language question to bounded search terms.
 *
 * Kept intentionally simple and deterministic. Terms are lowercased and
 * length-3+; the result is capped so a pathological question cannot produce an
 * unbounded regex or trigram set.
 */
export function searchTerms(question: string, maxTerms = 8): string[] {
  const seen = new Set<string>();
  const terms: string[] = [];
  for (const raw of question.toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    if (raw.length < 3) continue;
    if (seen.has(raw)) continue;
    seen.add(raw);
    terms.push(raw);
    if (terms.length >= maxTerms) break;
  }
  return terms;
}

/* --------------------------------------------------------------------------
 * Chunking
 * ------------------------------------------------------------------------ */

export type ChunkingOptions = {
  /** Characters per chunk. Chosen to sit well inside a small local context. */
  chunkSize?: number;
  overlap?: number;
};

/**
 * Split text into overlapping chunks on paragraph/sentence boundaries where
 * possible.
 *
 * Overlap matters for retrieval: a sentence split across a boundary would
 * otherwise be unretrievable by either half. Chunk boundaries are derived from
 * the text alone, so re-running the indexer on unchanged content produces
 * identical `chunk_index` values and does not churn the store.
 */
export function chunkText(text: string, options: ChunkingOptions = {}): string[] {
  const chunkSize = options.chunkSize ?? 900;
  const overlap = options.overlap ?? 120;
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (normalized.length === 0) return [];
  if (normalized.length <= chunkSize) return [normalized];

  const chunks: string[] = [];
  let start = 0;
  while (start < normalized.length) {
    let end = Math.min(start + chunkSize, normalized.length);
    if (end < normalized.length) {
      // Prefer a paragraph break, then a sentence break, within the last 200
      // characters of the window.
      const window = normalized.slice(Math.max(start, end - 200), end);
      const paragraph = window.lastIndexOf("\n\n");
      const sentence = window.lastIndexOf(". ");
      const offset = paragraph >= 0 ? paragraph + 2 : sentence >= 0 ? sentence + 2 : -1;
      if (offset > 0) end = Math.max(start, end - 200) + offset;
    }
    const chunk = normalized.slice(start, end).trim();
    if (chunk.length > 0) chunks.push(chunk);
    if (end >= normalized.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return chunks;
}
