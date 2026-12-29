/**
 * NOELIA — EMBEDDING SPACE CONTRACT (which vectors may be compared to which).
 *
 * THE DEFECT THIS MODULE CLOSES
 *   `knowledge-retrieval.ts` computed one query vector with the local lexical
 *   embedder (`beyu-local-lexical-v1`, 256 dimensions) and then scored EVERY
 *   stored row in `noelia_knowledge_embeddings`, which is keyed by
 *   `(source, chunk, embedding_model_id)` and therefore may hold vectors from
 *   several models at once. Two failure modes followed from that:
 *
 *     1. SILENT DROP — a vector from another model was passed to
 *        `decodeVector()`, which rejects anything whose element count is not 256.
 *        The row disappeared with no diagnostic. An operator who indexed with a
 *        different model saw an empty vector channel and no reason.
 *
 *     2. SILENT CROSS-SPACE COMPARISON — worse. Any future model that also
 *        produced 256 dimensions (a very common width) would decode successfully
 *        and be cosine-compared against a lexical query vector. The numbers would
 *        look plausible and mean nothing. Retrieval would rank documents by an
 *        accident of arithmetic.
 *
 *   The master prompt is explicit: "Never compare vectors from incompatible
 *   embedding models or dimensions. Do not silently mix lexical and neural
 *   embeddings in the same similarity space." This module is that rule, in code.
 *
 * DESIGN
 *   An embedding SPACE is identified by three things together:
 *     modelId + dimensions + encodingVersion
 *   Two vectors are comparable if and only if all three match. Matching
 *   dimensions alone is NOT sufficient: a 256-dimension lexical hash vector and a
 *   256-dimension neural sentence vector are different coordinate systems that
 *   happen to have the same width.
 *
 *   `family` exists so a surface can state honestly whether retrieval is LEXICAL,
 *   LEARNED_SEMANTIC or NEURAL. It is never inferred from the model id string.
 *
 * WHAT THIS MODULE DOES NOT DO
 *   It does not compute embeddings, call a provider, download weights or read the
 *   database. It is a registry plus compatibility arithmetic. Nothing here grants
 *   permission to run a model — that remains `zero-cost-policy.ts` plus the
 *   governed provider gateway.
 */

import { LOCAL_EMBEDDING_DIMENSIONS, LOCAL_EMBEDDING_MODEL_ID, cosineSimilarity } from "./embeddings";
import { SEMANTIC_EMBEDDING_DIMENSIONS, SEMANTIC_EMBEDDING_MODEL_ID } from "./semantic-embeddings";

/** How a vector was produced. Declared by the provider, never guessed. */
export const EMBEDDING_FAMILIES = ["LEXICAL", "LEARNED_SEMANTIC", "NEURAL"] as const;
export type EmbeddingFamily = (typeof EMBEDDING_FAMILIES)[number];

/**
 * A stored vector's coordinate system.
 *
 * `encodingVersion` increments when the SERIALIZED form changes (for example a
 * switch from comma-separated floats to base64). Stored rows encoded under a
 * different version must be re-indexed, not reinterpreted.
 */
export type EmbeddingSpace = {
  modelId: string;
  dimensions: number;
  family: EmbeddingFamily;
  encodingVersion: number;
  /** Where the weights came from, or why there are none. Evidence-bearing. */
  weightsProvenance: string;
  /** True when the space can be computed in-process with no network or download. */
  locallyComputable: boolean;
  /** Honest note about coverage/limits. Rendered beside any "semantic" claim. */
  notes: string;
};

/**
 * The spaces that exist in this build.
 *
 * A NEURAL space is deliberately ABSENT. No neural encoder ships with BEYU, and
 * declaring one would create a selectable option with no implementation behind
 * it. An optional adapter must `registerEmbeddingSpace()` before its vectors can
 * be indexed or compared; until then they are treated as incompatible, which is
 * the correct fail-closed behaviour.
 */
export const EMBEDDING_SPACES: readonly EmbeddingSpace[] = [
  {
    modelId: LOCAL_EMBEDDING_MODEL_ID,
    dimensions: LOCAL_EMBEDDING_DIMENSIONS,
    family: "LEXICAL",
    encodingVersion: 1,
    weightsProvenance: "None — deterministic FNV-1a hashing over tokens and character 3–5-grams. No model weights.",
    locallyComputable: true,
    notes:
      "Lexical thesaurus-effect only: resolves morphology and shared substrings. It does NOT resolve synonyms and must never be described as semantic.",
  },
  {
    modelId: SEMANTIC_EMBEDDING_MODEL_ID,
    dimensions: SEMANTIC_EMBEDDING_DIMENSIONS,
    family: "LEARNED_SEMANTIC",
    encodingVersion: 1,
    weightsProvenance:
      "Trained offline inside this repository from windowed co-occurrence (PPMI + truncated SVD) over an institutional corpus; artifact committed as JSON.",
    locallyComputable: true,
    notes:
      "Small domain-scoped vocabulary; unseen words fall back to the lexical pathway and coverage is reported per call. Not a sentence transformer and not a general-purpose model.",
  },
];

/** Fast lookup used by the guard. Unknown model ids resolve to `null`. */
const SPACE_BY_MODEL = new Map<string, EmbeddingSpace>(EMBEDDING_SPACES.map((space) => [space.modelId, space]));

export function findEmbeddingSpace(modelId: string): EmbeddingSpace | null {
  return SPACE_BY_MODEL.get(modelId) ?? null;
}

/**
 * Stable identity of a vector space. This is the key an index is partitioned by:
 * two vectors are comparable exactly when their fingerprints are equal.
 */
export function vectorSpaceFingerprint(space: Pick<EmbeddingSpace, "modelId" | "dimensions" | "encodingVersion">): string {
  return `${space.modelId}@${space.dimensions}#enc${space.encodingVersion}`;
}

/**
 * Register an OPTIONAL space (for example a locally hosted neural encoder).
 *
 * Registration is metadata, not authorization: an adapter still has to satisfy
 * the zero-cost policy and the governed gateway before it can run. Re-registering
 * the same id with different dimensions or encoding is REFUSED, because that would
 * silently reinterpret vectors already stored under the old definition.
 */
export function registerEmbeddingSpace(space: EmbeddingSpace): void {
  const existing = SPACE_BY_MODEL.get(space.modelId);
  if (existing) {
    if (
      existing.dimensions !== space.dimensions ||
      existing.encodingVersion !== space.encodingVersion ||
      existing.family !== space.family
    ) {
      throw new Error(
        `Embedding space '${space.modelId}' is already registered as ${vectorSpaceFingerprint(existing)}; ` +
          `re-registering it as ${vectorSpaceFingerprint(space)} (${space.family}) would reinterpret stored vectors. ` +
          "Use a new model id and a new index instead.",
      );
    }
    return;
  }
  if (!Number.isInteger(space.dimensions) || space.dimensions <= 0) {
    throw new Error(`Embedding space '${space.modelId}' declares an invalid dimensionality: ${space.dimensions}.`);
  }
  SPACE_BY_MODEL.set(space.modelId, Object.freeze({ ...space }));
}

/** True only when model id, dimensionality and encoding version all agree. */
export function areSpacesComparable(
  a: Pick<EmbeddingSpace, "modelId" | "dimensions" | "encodingVersion">,
  b: Pick<EmbeddingSpace, "modelId" | "dimensions" | "encodingVersion">,
): boolean {
  return vectorSpaceFingerprint(a) === vectorSpaceFingerprint(b);
}

/**
 * The vector the ACTIVE space produces for a query.
 *
 * Today the active space is the local lexical embedder, because no other space is
 * enabled for retrieval. This is a single function so that enabling a different
 * space later is one deliberate change rather than a scattered edit — and so the
 * active space and the query vector can never disagree about which model ran.
 */
export function resolveActiveEmbeddingSpace(): EmbeddingSpace {
  const space = findEmbeddingSpace(LOCAL_EMBEDDING_MODEL_ID);
  if (!space) {
    // Cannot happen unless the registry itself was corrupted; fail loudly rather
    // than silently retrieving with an unknown coordinate system.
    throw new Error(`Active embedding space '${LOCAL_EMBEDDING_MODEL_ID}' is not registered.`);
  }
  return space;
}

export type StoredVectorDescriptor = { modelId: string; dimensions: number | null };

export type VectorSpaceAssessment = {
  active: { modelId: string; dimensions: number; family: EmbeddingFamily; fingerprint: string };
  /** Rows that may be scored: same fingerprint as the active space. */
  comparableRows: number;
  /** Rows that were NOT scored, grouped by the reason. Never silently ignored. */
  excluded: Array<{
    modelId: string;
    dimensions: number | null;
    rows: number;
    reason: "MODEL_MISMATCH" | "DIMENSION_MISMATCH" | "ENCODING_UNKNOWN";
  }>;
  /** True when at least one stored row belongs to another space. */
  mixedSpaces: boolean;
};

/**
 * Partition stored vectors into comparable and excluded, with reasons.
 *
 * Pure: the caller does the reading. Retrieval feeds it the grouped counts from
 * SQL so that excluded rows are REPORTED rather than vanishing, and the benchmark
 * feeds it in-memory descriptors so the same rule is tested without a database.
 */
export function assessVectorSpaces(
  stored: readonly StoredVectorDescriptor[],
  active: EmbeddingSpace = resolveActiveEmbeddingSpace(),
): VectorSpaceAssessment {
  const excluded = new Map<string, VectorSpaceAssessment["excluded"][number]>();
  let comparableRows = 0;

  for (const descriptor of stored) {
    const space = findEmbeddingSpace(descriptor.modelId);
    if (!space) {
      // An unregistered model id: we cannot know its encoding version, so it is
      // never comparable, even at a matching width.
      const key = `${descriptor.modelId}|${descriptor.dimensions ?? "null"}|ENCODING_UNKNOWN`;
      const entry = excluded.get(key) ?? {
        modelId: descriptor.modelId,
        dimensions: descriptor.dimensions,
        rows: 0,
        reason: "ENCODING_UNKNOWN" as const,
      };
      entry.rows += 1;
      excluded.set(key, entry);
      continue;
    }
    if (space.modelId !== active.modelId) {
      const key = `${space.modelId}|${space.dimensions}|MODEL_MISMATCH`;
      const entry = excluded.get(key) ?? {
        modelId: space.modelId,
        dimensions: space.dimensions,
        rows: 0,
        reason: "MODEL_MISMATCH" as const,
      };
      entry.rows += 1;
      excluded.set(key, entry);
      continue;
    }
    if (descriptor.dimensions !== null && descriptor.dimensions !== space.dimensions) {
      const key = `${space.modelId}|${descriptor.dimensions}|DIMENSION_MISMATCH`;
      const entry = excluded.get(key) ?? {
        modelId: space.modelId,
        dimensions: descriptor.dimensions,
        rows: 0,
        reason: "DIMENSION_MISMATCH" as const,
      };
      entry.rows += 1;
      excluded.set(key, entry);
      continue;
    }
    comparableRows += 1;
  }

  return {
    active: {
      modelId: active.modelId,
      dimensions: active.dimensions,
      family: active.family,
      fingerprint: vectorSpaceFingerprint(active),
    },
    comparableRows,
    excluded: [...excluded.values()].sort((a, b) => b.rows - a.rows),
    mixedSpaces: excluded.size > 0,
  };
}

/**
 * Guarded cosine similarity.
 *
 * Returns `null` — never 0, never a number — when the two vectors do not belong
 * to the same space. A caller that wants a score must decide what to do with an
 * absence of one; it cannot accidentally rank unrelated vectors as "unrelated
 * but valid".
 */
export function compareVectorsInSpace(
  a: { vector: Float32Array; space: EmbeddingSpace },
  b: { vector: Float32Array; space: EmbeddingSpace },
): number | null {
  if (!areSpacesComparable(a.space, b.space)) return null;
  if (a.vector.length !== a.space.dimensions || b.vector.length !== b.space.dimensions) return null;
  return cosineSimilarity(a.vector, b.vector);
}

/**
 * Honest, renderable description of embedding capability in this build.
 *
 * `neuralAvailable` is false because no neural space is registered. Surfaces must
 * render this rather than asserting "semantic search" from a marketing memory.
 */
export function describeEmbeddingSpaces(): {
  active: string;
  fingerprint: string;
  family: EmbeddingFamily;
  spaces: Array<{ modelId: string; dimensions: number; family: EmbeddingFamily; locallyComputable: boolean }>;
  /** True only when a NEURAL space is actually registered in this process. */
  neuralAvailable: boolean;
  notes: string[];
} {
  const active = resolveActiveEmbeddingSpace();
  return {
    active: active.modelId,
    fingerprint: vectorSpaceFingerprint(active),
    family: active.family,
    spaces: EMBEDDING_SPACES.map((space) => ({
      modelId: space.modelId,
      dimensions: space.dimensions,
      family: space.family,
      locallyComputable: space.locallyComputable,
    })),
    neuralAvailable: [...SPACE_BY_MODEL.values()].some((space) => space.family === "NEURAL"),
    notes: [
      "Vectors are compared only within one space (model id + dimensions + encoding version).",
      "No neural encoder is registered in this build; retrieval never claims neural semantics.",
      "An optional adapter must register its space before its vectors may be indexed or compared.",
    ],
  };
}
