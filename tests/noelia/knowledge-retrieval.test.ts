import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db, pool } from "../../src/db";
import { knowledgeSources, noeliaKnowledgeEmbeddings } from "../../src/db/schema";
import { ID_PREFIX, newId } from "../../src/lib/ids";
import { retrieveKnowledge, chunkText, searchTerms, describeRetrieval } from "../../src/lib/noelia/knowledge-retrieval";
import { indexKnowledgeSource, markStaleEmbeddings } from "../../src/lib/noelia/knowledge-indexer";
import { resolveNoeliaAuthorizedScope } from "../../src/lib/noelia/scope-service";
import { withTenantDatabaseContext } from "../../src/lib/tenant-scope";
import { seededPrincipal } from "./db-fixtures";

/**
 * Database-backed acceptance tests for hybrid, permission-aware retrieval.
 *
 * These exercise the REAL schema, the REAL extension state and the REAL
 * authorization scope — no mocks. They are the evidence for:
 *   TEST R1 lexical + fuzzy + vector channels
 *   TEST R2 morphological recall the previous regex could not achieve
 *   TEST R3 per-channel scoring is reported, not invented
 *   TEST R4 unauthorized content is excluded before scoring
 *   TEST R5 re-indexing is idempotent
 *   TEST R6 honest degradation when a channel is unavailable
 *
 * Content-dependent cases use a synthetic source inside a top-level
 * transaction that is deliberately rolled back after each case. It is never
 * committed or visible to other connections, so immutable evidence is not
 * added to the institutional corpus and concurrent suites cannot race to seed
 * it.
 */

const RUN = Math.random().toString(36).slice(2, 8).toUpperCase();
let fixtureSequence = 0;
let principal: Awaited<ReturnType<typeof seededPrincipal>>;

type RetrievalSource = { id: string; title: string; code: string };
const ROLLBACK_FIXTURE_TRANSACTION = Symbol("rollback retrieval fixture transaction");

/**
 * `knowledge_sources` is immutable evidence: DELETE is refused unconditionally,
 * and non-owner writes require a governed dual-control action. To exercise the
 * real retrieval/indexing code without relying on seed data (which is correctly
 * UNDER_REVIEW by default), each positive case creates one tenant-scoped source
 * under the privileged test role and rolls back the outer transaction. Nested
 * tenant-context transactions stay on that same connection; no row is ever
 * committed, and another test connection cannot observe it.
 */
async function withTemporaryAuthoritativeSource<T>(
  operation: (source: RetrievalSource) => Promise<T>,
): Promise<T> {
  let result: T;
  let completed = false;
  const fixtureNumber = ++fixtureSequence;
  const code = `KRET-${RUN}-${fixtureNumber}`;

  try {
    await db.transaction(async () => {
      await withTenantDatabaseContext(principal, async () => {
        const [source] = await db
          .insert(knowledgeSources)
          .values({
            id: newId(ID_PREFIX.knowledge),
            code,
            title: `Noelia retrieval fixture ${RUN} ${fixtureNumber}`,
            domain: "TEST",
            ownerRole: "CHIEF_GOVERNANCE_OFFICER",
            scopeType: "TENANT",
            tenantId: principal.tenantId,
            authorityStatus: "AUTHORITATIVE",
            provenance: "Synthetic retrieval fixture; outer test transaction is rolled back",
            classification: "INTERNAL",
            effectiveFrom: "2026-01-01",
            reviewDate: "2027-12-31",
            content: `Synthetic tenant-scoped content for Noelia retrieval test ${RUN} ${fixtureNumber}. Profit is one reported measure of financial performance.`,
            keywords: ["retrieval", "fixture", "governance"],
          })
          .returning({
            id: knowledgeSources.id,
            title: knowledgeSources.title,
            code: knowledgeSources.code,
          });
        if (!source) throw new Error("Failed to create the transaction-local retrieval fixture.");
        result = await operation(source);
        completed = true;
      });
      // Never DELETE immutable evidence. Force the whole test fixture transaction
      // to roll back, including any derived embeddings written by the indexer.
      throw ROLLBACK_FIXTURE_TRANSACTION;
    });
  } catch (error) {
    if (error !== ROLLBACK_FIXTURE_TRANSACTION) throw error;
  }

  if (!completed) throw new Error("Retrieval fixture transaction rolled back before the test completed.");
  return result!;
}

beforeAll(async () => {
  principal = await seededPrincipal("fatma.juma@beyu.os").catch(() => seededPrincipal("governance@beyu.os"));
});

afterAll(async () => {
  try {
    if (fixtureSequence > 0) {
      const leftovers = await db.execute(sql`select code from knowledge_sources where code like ${`KRET-${RUN}-%`}`);
      expect(leftovers.rows).toHaveLength(0);
    }
  } finally {
    await pool.end().catch(() => undefined);
  }
});

describe("retrieval channels (TEST R1)", () => {
  it("reports which channels actually ran and never invents one", async () => {
    await withTemporaryAuthoritativeSource(async (source) => {
      const scope = await resolveNoeliaAuthorizedScope(principal);
      // Search using words from a transaction-local source so all channels have
      // content to rank without relying on another suite or a corpus seed.
      const snapshot = await retrieveKnowledge({
        principal,
        scope,
        question: source.title,
        asOf: "2026-06-01",
      });

      expect(snapshot.channels).toContain("LEXICAL");
      expect(snapshot.hits.some((hit) => hit.sourceId === source.id)).toBe(true);
      for (const channel of snapshot.channels) {
        expect(["LEXICAL", "FUZZY", "VECTOR"]).toContain(channel);
      }
      // Every hit must name the channel(s) that found it, and the score for each
      // named channel must be present — never a channel with no evidence.
      for (const hit of snapshot.hits) {
        expect(hit.matchedChannels.length).toBeGreaterThan(0);
        for (const channel of hit.matchedChannels) {
          expect(hit.scores[channel]).toBeDefined();
        }
        expect(hit.matchedChannels.length).toBe(Object.keys(hit.scores).length);
      }
    });
  });

  it("orders results by fused score and never returns an empty provenance", async () => {
    await withTemporaryAuthoritativeSource(async (source) => {
      const scope = await resolveNoeliaAuthorizedScope(principal);
      const snapshot = await retrieveKnowledge({ principal, scope, question: source.title, asOf: "2026-06-01" });
      expect(snapshot.hits.some((hit) => hit.sourceId === source.id)).toBe(true);
      const scores = snapshot.hits.map((hit) => hit.score);
      expect(scores).toEqual([...scores].sort((a, b) => b - a));
      for (const hit of snapshot.hits) {
        expect(hit.code).toBeTruthy();
        expect(hit.authorityStatus).toBe("AUTHORITATIVE");
        expect(hit.excerpt.length).toBeGreaterThan(0);
      }
    });
  });

  it("respects the requested limit", async () => {
    await withTenantDatabaseContext(principal, async () => {
      const scope = await resolveNoeliaAuthorizedScope(principal);
      const snapshot = await retrieveKnowledge({ principal, scope, question: "institutional policy compliance", asOf: "2026-06-01", limit: 2 });
      expect(snapshot.hits.length).toBeLessThanOrEqual(2);
    });
  });
});

describe("morphological recall (TEST R2)", () => {
  it("retrieves a stemmed match from a query word the document does not contain", async () => {
    // The transaction-local fixture contains "profit" but not "profitability".
    // PostgreSQL's English stemming must therefore match the lexical channel;
    // the previous raw-regex gate could not match this morphological variant.
    await withTemporaryAuthoritativeSource(async (source) => {
      const scope = await resolveNoeliaAuthorizedScope(principal);
      const snapshot = await retrieveKnowledge({ principal, scope, question: "profitability", asOf: "2026-06-01" });
      const hit = snapshot.hits.find((candidate) => candidate.sourceId === source.id);
      expect(hit).toBeDefined();
      expect(hit?.matchedChannels).toContain("LEXICAL");
    });
  });

  it("still resolves a query with no corpus overlap without inventing hits", async () => {
    await withTenantDatabaseContext(principal, async () => {
      const scope = await resolveNoeliaAuthorizedScope(principal);
      const snapshot = await retrieveKnowledge({ principal, scope, question: "zzzqqq nonexistent term xyzzy", asOf: "2026-06-01" });
      expect(snapshot.hits).toHaveLength(0);
    });
  });
});

describe("embedding index for a scoped source fixture (TEST R5)", () => {
  it("indexes an authorized source and reports it EMBEDDED idempotently", async () => {
    await withTemporaryAuthoritativeSource(async (source) => {
      const first = await indexKnowledgeSource({ sourceId: source.id, force: true });
      expect(first.chunks).toBeGreaterThanOrEqual(1);
      expect(first.written).toBe(first.chunks);

      const second = await indexKnowledgeSource({ sourceId: source.id });
      expect(second.written).toBe(0);
      expect(second.skipped).toBe(second.chunks);
      expect(second.chunks).toBe(first.chunks);
    });
  });

  it("writes vectors that round-trip and are scoped to the source tenant", async () => {
    await withTemporaryAuthoritativeSource(async (source) => {
      await indexKnowledgeSource({ sourceId: source.id });
      const rows = await db.execute<{ tenant_id: string; embedding_dimensions: number; vector: string }>(sql`
        select tenant_id, embedding_dimensions, vector from noelia_knowledge_embeddings
         where source_id = ${source.id} limit 1
      `);
      expect(rows.rows.length).toBe(1);
      const row = rows.rows[0];
      expect(row.tenant_id).toBeTruthy();
      expect(row.embedding_dimensions).toBe(256);
      expect(row.vector.split(",")).toHaveLength(256);
    });
  });

  it("marks stale digests rather than serving them silently", async () => {
    await withTemporaryAuthoritativeSource(async (source) => {
      await indexKnowledgeSource({ sourceId: source.id });
      const ids = await db.execute<{ id: string }>(sql`select id from noelia_knowledge_embeddings where source_id = ${source.id}`);
      expect(ids.rows.length).toBeGreaterThan(0);

      // Corrupt the digest of the first chunk to simulate content drift.
      const target = ids.rows[0].id;
      await db.execute(sql`update noelia_knowledge_embeddings set content_digest = 'deadbeef' where id = ${target}`);

      const marked = await markStaleEmbeddings();
      expect(marked).toBeGreaterThan(0);
      const stale = await db.execute<{ n: number }>(sql`
        select count(*)::int as n from noelia_knowledge_embeddings where id = ${target} and status = 'STALE'
      `);
      expect(Number(stale.rows[0].n)).toBe(1);

      // A forced re-index repairs it.
      await indexKnowledgeSource({ sourceId: source.id, force: true });
      const repaired = await db.execute<{ n: number }>(sql`
        select count(*)::int as n from noelia_knowledge_embeddings where id = ${target} and status = 'EMBEDDED'
      `);
      expect(Number(repaired.rows[0].n)).toBe(1);
    });
  });

  it("refuses to index a GLOBAL source that has no tenant scope", async () => {
    // GLOBAL sources are readable by every tenant. Storing a vector under a
    // tenant would create derived data attributed to the wrong scope, so the
    // indexer refuses instead of guessing.
    await withTenantDatabaseContext(principal, async () => {
      const [global] = await db
        .select({ id: knowledgeSources.id })
        .from(knowledgeSources)
        .where(sql`${knowledgeSources.authorityStatus} = 'AUTHORITATIVE' and ${knowledgeSources.tenantId} is null`)
        .limit(1);
      if (!global) return; // no GLOBAL source in this corpus; nothing to assert
      await expect(indexKnowledgeSource({ sourceId: global.id })).rejects.toThrow(/GLOBAL/);
    });
  });
});

describe("authorization precedes scoring (TEST R4)", () => {
  it("never returns a classification above the principal's clearance", async () => {
    await withTenantDatabaseContext(principal, async () => {
      const scope = await resolveNoeliaAuthorizedScope(principal);
      const snapshot = await retrieveKnowledge({
        principal,
        scope,
        question: "board resolution restricted highly restricted confidential",
        asOf: "2026-06-01",
        limit: 25,
      });
      const { classificationRank } = await import("../../src/lib/constants");
      for (const hit of snapshot.hits) {
        expect(classificationRank(hit.classification)).toBeLessThanOrEqual(classificationRank(principal.clearance));
      }
    });
  });

  it("excludes every non-AUTHORITATIVE source (drafts and superseded material)", async () => {
    await withTenantDatabaseContext(principal, async () => {
      const scope = await resolveNoeliaAuthorizedScope(principal);
      const snapshot = await retrieveKnowledge({
        principal,
        scope,
        question: "internal confidential enterprise tenant policy draft",
        asOf: "2026-06-01",
        limit: 25,
      });
      for (const hit of snapshot.hits) expect(hit.authorityStatus).toBe("AUTHORITATIVE");
    });
  });

  it("excludes a source that is not yet effective as of the query date", async () => {
    await withTenantDatabaseContext(principal, async () => {
      const scope = await resolveNoeliaAuthorizedScope(principal);
      // An as-of date far in the past: nothing seeded on 2026-01-01+ is effective.
      const snapshot = await retrieveKnowledge({ principal, scope, question: "policy", asOf: "2000-01-01", limit: 25 });
      expect(snapshot.hits).toHaveLength(0);
    });
  });

  it("fails closed without a transaction-scoped tenant context", async () => {
    await expect(
      retrieveKnowledge({
        principal,
        scope: { tenantIds: [], legalEntityIds: [], countryCodes: [], entities: [], tenantCountries: [], enterprise: false },
        question: "anything",
      }),
    ).rejects.toThrow(/transaction-scoped tenant context/);
  });

  it("records that knowledge_sources is delete-protected by a trigger", async () => {
    // This is a security assertion about the EXISTING control, recorded here
    // because this suite deliberately does not write to the table: if the
    // protection were ever removed, the reason this suite reads instead of
    // seeding would silently stop being true.
    //
    // The assertion has to inspect the trigger rather than attempt a DELETE:
    // a DELETE that matches no rows never fires a row-level BEFORE trigger, so
    // "delete a non-existent id and expect an error" proves nothing. Verified
    // against a real existing row, the trigger refuses with SQLSTATE 55000.
    const trigger = await db.execute<{ tgname: string; enabled: string }>(sql`
      select t.tgname, t.tgenabled::text as enabled
        from pg_trigger t
       where t.tgrelid = 'knowledge_sources'::regclass
         and not t.tgisinternal
         and t.tgname = 'protect_knowledge_original'
    `);
    expect(trigger.rows).toHaveLength(1);
    // 'O' = enabled normally (not disabled, not replica-only).
    expect(trigger.rows[0].enabled).toBe("O");

    // And the function body refuses DELETE before doing anything else.
    const fn = await db.execute<{ def: string }>(sql`
      select pg_get_functiondef(oid) as def from pg_proc where proname = 'beyu_protect_knowledge_original'
    `);
    expect(fn.rows).toHaveLength(1);
    expect(fn.rows[0].def).toMatch(/knowledge sources are immutable evidence/);
  });
});

describe("embedding space boundary (TEST R7)", () => {
  /**
   * Evidence for the X10THINK audit finding: before this change, stored vectors
   * were loaded regardless of `embedding_model_id` and decoded against the lexical
   * width. A row from another model was silently dropped (or, at a matching width,
   * silently compared across coordinate systems).
   *
   * These cases write a REAL row under a REAL different model id in the privileged
   * test transaction and roll it back, so nothing durable is added to the corpus.
   */
  const FOREIGN_MODEL_ID = "beyu-local-semantic-v1";
  const FOREIGN_DIMENSIONS = 64;

  async function insertForeignSpaceChunk(sourceId: string, tenantId: string, code: string): Promise<void> {
    const vector = Array.from({ length: FOREIGN_DIMENSIONS }, (_, index) => (index === 0 ? 1 : 0)).join(",");
    await db.insert(noeliaKnowledgeEmbeddings).values({
      id: newId(ID_PREFIX.knowledge),
      tenantId,
      sourceId,
      sourceCode: code,
      chunkIndex: 0,
      chunkText: "foreign-space fixture chunk",
      contentDigest: "deadbeef",
      embeddingModelId: FOREIGN_MODEL_ID,
      embeddingDimensions: FOREIGN_DIMENSIONS,
      vector,
      status: "EMBEDDED",
    });
  }

  it("reports vectors from another embedding space instead of silently ignoring them", async () => {
    await withTemporaryAuthoritativeSource(async (source) => {
      // A row in a DIFFERENT space, and no row in the active space.
      await insertForeignSpaceChunk(source.id, principal.tenantId, source.code);

      const scope = await resolveNoeliaAuthorizedScope(principal);
      const snapshot = await retrieveKnowledge({ principal, scope, question: source.title, asOf: "2026-06-01" });

      // The document is still found by the text channels.
      expect(snapshot.hits.some((hit) => hit.sourceId === source.id)).toBe(true);

      // The vector channel did not run in some other coordinate system...
      expect(snapshot.channels).not.toContain("VECTOR");
      expect(snapshot.vectorSpace).toBeNull();

      // ...and the exclusion is REPORTED with the model that caused it.
      const excluded = snapshot.excludedVectors.find((entry) => entry.modelId === FOREIGN_MODEL_ID);
      expect(excluded).toBeDefined();
      expect(excluded!.reason).toBe("MODEL_MISMATCH");
      expect(excluded!.rows).toBeGreaterThanOrEqual(1);

      const reason = snapshot.unavailableChannels.find((channel) => channel.channel === "VECTOR")?.reason ?? "";
      expect(reason).toMatch(/excluded as incompatible/i);
      expect(reason).toContain(FOREIGN_MODEL_ID);
    });
  });

  it("scores only the active space when both spaces are present", async () => {
    await withTemporaryAuthoritativeSource(async (source) => {
      await indexKnowledgeSource({ sourceId: source.id });
      await insertForeignSpaceChunk(source.id, principal.tenantId, source.code);

      const scope = await resolveNoeliaAuthorizedScope(principal);
      const snapshot = await retrieveKnowledge({ principal, scope, question: source.title, asOf: "2026-06-01" });

      // The active space is named explicitly, with its fingerprint.
      expect(snapshot.vectorSpace).not.toBeNull();
      expect(snapshot.vectorSpace!.modelId).toBe("beyu-local-lexical-v1");
      expect(snapshot.vectorSpace!.dimensions).toBe(256);
      expect(snapshot.vectorSpace!.family).toBe("LEXICAL");
      expect(snapshot.vectorSpace!.fingerprint).toBe("beyu-local-lexical-v1@256#enc1");

      // Every VECTOR score came from the 256-dimension lexical space; the 64-dimension
      // row was excluded and had no influence on ranking.
      const scored = snapshot.hits.filter((hit) => hit.scores.VECTOR !== undefined);
      expect(scored.length).toBeGreaterThan(0);
      for (const hit of scored) {
        expect(hit.scores.VECTOR!).toBeGreaterThanOrEqual(0);
        expect(hit.scores.VECTOR!).toBeLessThanOrEqual(1);
      }
      expect(snapshot.excludedVectors.some((entry) => entry.modelId === FOREIGN_MODEL_ID)).toBe(true);
    });
  });

  it("describes the active vector space without claiming neural embeddings", () => {
    const description = describeRetrieval();
    expect(description.vectorSpace.modelId).toBe("beyu-local-lexical-v1");
    expect(description.vectorSpace.family).toBe("LEXICAL");
    expect(description.neuralAvailable).toBe(false);
    expect(description.notes.join(" ")).toMatch(/excludedVectors/);
  });
});

describe("chunking and terms (unit)", () => {
  it("splits long text into overlapping chunks on boundaries", () => {
    const text = Array.from({ length: 40 }, (_, i) => `Sentence number ${i} about institutional capacity.`).join(" ");
    const chunks = chunkText(text, { chunkSize: 300, overlap: 50 });
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) expect(chunk.length).toBeGreaterThan(0);
    // Overlap means consecutive chunks share material. Assert against the
    // actual property (shared content), not against tails, which can repeat by
    // coincidence in synthetic text.
    expect(chunks.length).toBeGreaterThan(1);
    for (let i = 1; i < chunks.length; i += 1) {
      const head = chunks[i].slice(0, 40);
      expect(chunks[i - 1]).toContain(head.slice(0, 20));
    }
  });

  it("returns a single chunk for short text and none for empty text", () => {
    expect(chunkText("short text")).toEqual(["short text"]);
    expect(chunkText("")).toEqual([]);
    expect(chunkText("   ")).toEqual([]);
  });

  it("bounds and de-duplicates search terms", () => {
    const terms = searchTerms("the profitability profitability of diagnostic capacity expansion across regions");
    expect(terms.length).toBeLessThanOrEqual(8);
    expect(new Set(terms).size).toBe(terms.length);
    // "the" is 3 characters, so it passes the length filter; the vector and
    // lexical channels each handle stopwords themselves (tokenize() drops them
    // and websearch_to_tsquery ignores them). What matters here is the BOUND.
    expect(terms.length).toBeGreaterThan(0);
  });
});

describe("capability description is honest (TEST R6)", () => {
  it("declares hybrid retrieval without claiming neural embeddings", () => {
    const description = describeRetrieval();
    expect(description.hybrid).toBe(true);
    expect(description.neuralEmbeddings).toBe(false);
    expect(description.annIndex).toBe(false);
    expect(description.notes.join(" ")).toMatch(/pgvector/i);
    expect(description.notes.join(" ")).toMatch(/never requested from a paid service/i);
  });
});
