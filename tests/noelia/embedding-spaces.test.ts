import { describe, expect, it } from "vitest";
import {
  EMBEDDING_SPACES,
  areSpacesComparable,
  assessVectorSpaces,
  compareVectorsInSpace,
  describeEmbeddingSpaces,
  findEmbeddingSpace,
  registerEmbeddingSpace,
  resolveActiveEmbeddingSpace,
  vectorSpaceFingerprint,
  type EmbeddingSpace,
} from "../../src/lib/noelia/embedding-spaces";
import {
  LOCAL_EMBEDDING_DIMENSIONS,
  LOCAL_EMBEDDING_MODEL_ID,
  cosineSimilarity,
  embedLocal,
} from "../../src/lib/noelia/embeddings";
import { SEMANTIC_EMBEDDING_DIMENSIONS, SEMANTIC_EMBEDDING_MODEL_ID } from "../../src/lib/noelia/semantic-embeddings";

/**
 * TESTS ES1–ES6 — the embedding-space boundary.
 *
 * Evidence for the defect recorded in the X10THINK audit: before this guard,
 * `knowledge-retrieval.ts` loaded stored vectors of ANY `embedding_model_id` and
 * scored them against one lexical query vector. Rows at a different width were
 * silently dropped; rows at the same width would have been silently compared
 * across incompatible coordinate systems.
 */

describe("ES1 — registered spaces are exactly the locally computable ones", () => {
  it("declares the two real local spaces and no neural space", () => {
    const ids = EMBEDDING_SPACES.map((space) => space.modelId).sort();
    expect(ids).toEqual([LOCAL_EMBEDDING_MODEL_ID, SEMANTIC_EMBEDDING_MODEL_ID].sort());

    // No neural encoder ships in this build. Declaring one would create a
    // selectable option with no implementation behind it.
    expect(EMBEDDING_SPACES.some((space) => space.family === "NEURAL")).toBe(false);
    expect(describeEmbeddingSpaces().neuralAvailable).toBe(false);
  });

  it("matches the dimensions the embedding modules actually produce", () => {
    expect(findEmbeddingSpace(LOCAL_EMBEDDING_MODEL_ID)?.dimensions).toBe(LOCAL_EMBEDDING_DIMENSIONS);
    expect(findEmbeddingSpace(SEMANTIC_EMBEDDING_MODEL_ID)?.dimensions).toBe(SEMANTIC_EMBEDDING_DIMENSIONS);
    // The registry is not allowed to disagree with the encoder it describes.
    expect(embedLocal("governance").vector.length).toBe(LOCAL_EMBEDDING_DIMENSIONS);
  });

  it("does not misrepresent the lexical encoder as semantic", () => {
    const lexical = findEmbeddingSpace(LOCAL_EMBEDDING_MODEL_ID)!;
    expect(lexical.family).toBe("LEXICAL");
    expect(lexical.notes.toLowerCase()).toContain("synonym");
  });
});

describe("ES2 — comparability requires model, dimensions AND encoding version", () => {
  const active = resolveActiveEmbeddingSpace();

  it("treats identical spaces as comparable and any difference as not", () => {
    expect(areSpacesComparable(active, { ...active })).toBe(true);

    expect(areSpacesComparable(active, { ...active, modelId: "other-model" })).toBe(false);
    expect(areSpacesComparable(active, { ...active, dimensions: active.dimensions + 128 })).toBe(false);
    expect(areSpacesComparable(active, { ...active, encodingVersion: active.encodingVersion + 1 })).toBe(false);
  });

  it("does not treat equal width as equal coordinate system", () => {
    // This is the failure the guard exists to prevent: two 256-dimension vectors
    // from different models are NOT comparable, and matching width must not be
    // read as compatibility.
    const impostor: EmbeddingSpace = {
      modelId: "test-neural-256",
      dimensions: active.dimensions,
      family: "NEURAL",
      encodingVersion: 1,
      weightsProvenance: "test fixture",
      locallyComputable: false,
      notes: "test only",
    };
    expect(impostor.dimensions).toBe(active.dimensions);
    expect(areSpacesComparable(active, impostor)).toBe(false);
  });

  it("produces a stable fingerprint", () => {
    expect(vectorSpaceFingerprint(active)).toBe(`${active.modelId}@${active.dimensions}#enc${active.encodingVersion}`);
  });
});

describe("ES3 — guarded comparison refuses cross-space vectors", () => {
  const lexical = resolveActiveEmbeddingSpace();
  const semantic = findEmbeddingSpace(SEMANTIC_EMBEDDING_MODEL_ID)!;

  it("returns a score inside one space and null across spaces", () => {
    const a = embedLocal("treasury liquidity");
    const b = embedLocal("treasury liquidity policy");

    const sameSpace = compareVectorsInSpace(
      { vector: a.vector, space: lexical },
      { vector: b.vector, space: lexical },
    );
    expect(sameSpace).not.toBeNull();
    expect(sameSpace!).toBeGreaterThan(0.5);

    // Different space, same nominal width: null, not a plausible number.
    const crossSpace = compareVectorsInSpace(
      { vector: a.vector, space: lexical },
      { vector: b.vector, space: { ...lexical, modelId: "not-this-model" } },
    );
    expect(crossSpace).toBeNull();

    // Different dimensions: also null.
    const differentWidth = compareVectorsInSpace(
      { vector: a.vector, space: lexical },
      { vector: new Float32Array(semantic.dimensions), space: semantic },
    );
    expect(differentWidth).toBeNull();
  });

  it("rejects a vector whose length disagrees with its declared space", () => {
    const vector = embedLocal("governance").vector;
    const truncated = vector.slice(0, 10);
    expect(compareVectorsInSpace({ vector: truncated, space: lexical }, { vector, space: lexical })).toBeNull();
  });

  it("sanity-check: raw cosine is what the guard is protecting", () => {
    // Raw cosine happily compares two 256-wide vectors from different models,
    // which is exactly why the guard cannot live in the arithmetic.
    const a = embedLocal("approve").vector;
    const b = embedLocal("ratify").vector;
    expect(typeof cosineSimilarity(a, b)).toBe("number");
  });
});

describe("ES4 — assessment reports excluded rows instead of hiding them", () => {
  const active = resolveActiveEmbeddingSpace();

  it("counts comparable rows and explains every exclusion", () => {
    const assessment = assessVectorSpaces(
      [
        { modelId: LOCAL_EMBEDDING_MODEL_ID, dimensions: LOCAL_EMBEDDING_DIMENSIONS },
        { modelId: LOCAL_EMBEDDING_MODEL_ID, dimensions: LOCAL_EMBEDDING_DIMENSIONS },
        { modelId: SEMANTIC_EMBEDDING_MODEL_ID, dimensions: SEMANTIC_EMBEDDING_DIMENSIONS },
        { modelId: "unregistered-model", dimensions: 384 },
        { modelId: LOCAL_EMBEDDING_MODEL_ID, dimensions: 128 },
      ],
      active,
    );

    expect(assessment.comparableRows).toBe(2);
    expect(assessment.mixedSpaces).toBe(true);

    const reasons = assessment.excluded.map((entry) => entry.reason).sort();
    expect(reasons).toEqual(["DIMENSION_MISMATCH", "ENCODING_UNKNOWN", "MODEL_MISMATCH"]);
    // Every excluded entry carries a row count; nothing is reported as "0 unknown".
    for (const entry of assessment.excluded) expect(entry.rows).toBeGreaterThan(0);
  });

  it("reports an empty exclusion list for a single-space store", () => {
    const assessment = assessVectorSpaces(
      [{ modelId: LOCAL_EMBEDDING_MODEL_ID, dimensions: LOCAL_EMBEDDING_DIMENSIONS }],
      active,
    );
    expect(assessment.mixedSpaces).toBe(false);
    expect(assessment.excluded).toEqual([]);
  });
});

describe("ES5 — optional adapters must register, and cannot redefine a space", () => {
  it("accepts a new space and refuses to reinterpret an existing one", () => {
    const neural: EmbeddingSpace = {
      modelId: "test-local-neural-v1",
      dimensions: 384,
      family: "NEURAL",
      encodingVersion: 1,
      weightsProvenance: "test fixture; not shipped",
      locallyComputable: true,
      notes: "test only",
    };
    registerEmbeddingSpace(neural);
    expect(findEmbeddingSpace(neural.modelId)?.dimensions).toBe(384);

    // Re-registering the same id at a different width would reinterpret vectors
    // already stored under the old definition.
    expect(() => registerEmbeddingSpace({ ...neural, dimensions: 512 })).toThrow(/already registered/i);
    expect(() => registerEmbeddingSpace({ ...neural, encodingVersion: 2 })).toThrow(/already registered/i);

    // Idempotent re-registration of the same definition is allowed.
    expect(() => registerEmbeddingSpace(neural)).not.toThrow();

    // Registering a neural space is metadata only — it does not make it active,
    // and the active space is unchanged.
    expect(resolveActiveEmbeddingSpace().modelId).toBe(LOCAL_EMBEDDING_MODEL_ID);
  });

  it("rejects a non-positive dimensionality", () => {
    expect(() =>
      registerEmbeddingSpace({
        modelId: "test-broken-v1",
        dimensions: 0,
        family: "LEXICAL",
        encodingVersion: 1,
        weightsProvenance: "test",
        locallyComputable: true,
        notes: "test",
      }),
    ).toThrow(/dimensionality/i);
  });
});

describe("ES6 — the description cannot overclaim", () => {
  it("names the active space and states that comparison is space-bound", () => {
    const description = describeEmbeddingSpaces();
    expect(description.active).toBe(LOCAL_EMBEDDING_MODEL_ID);
    expect(description.family).toBe("LEXICAL");
    expect(description.notes.join(" ")).toMatch(/only within one space/i);
    expect(description.notes.join(" ")).toMatch(/no neural encoder/i);
  });
});
