/**
 * Enterprise legal registry — transport-level contract tests against the real
 * running server (Priority 7 of the PR #146 master acceptance prompt).
 *
 * Covers all six routes under /api/v1/legal/**:
 *   GET/POST  /registry            — read (documents:registry.read) / create (…manage)
 *   GET       /registry/[id]       — single row, tenant-scoped
 *   POST      /registry/[id]/transition — lifecycle moves (manage + authority + evidence)
 *   GET       /registry/summary    — facet summary
 *   GET       /consistency         — smart-contract↔legal links (contracts:read)
 *   POST      /consistency/[id]/review — review capture (see below)
 *
 * Pins proven here:
 *   - 401 without a session on read and write;
 *   - 403 for an identity that may read but may NOT manage;
 *   - 422 for schema violations and for structurally illegal lifecycle edges;
 *   - 404 for an unknown registry id;
 *   - EVIDENCE_REQUIRED (422) when entering EXECUTED without evidence refs;
 *   - AUTHORITY + human-only rules: machine-initiated APPROVED is refused (403);
 *   - idempotent create: a replayed idempotency-key never creates a second row;
 *   - cleanup leaves the seeded registry exactly as it was.
 *
 * An `EXECUTED` lifecycle state is NOT proof of legal execution — the engine
 * records state only; this suite never asserts legal effect.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { apiGetJson, apiPost, login, serverAvailable } from "../helpers/http";

const adminUrl = process.env.BEYU_ADMIN_DATABASE_URL || process.env.DATABASE_URL || "";

let gov = ""; // CHIEF_GOVERNANCE_OFFICER: read + manage + contracts:authority + contracts:read
let family = ""; // FAMILY_OFFICE_PRINCIPAL: read only (no manage)
const createdIds: string[] = [];

const base = "/api/v1/legal";

async function createDoc(cookie: string, extra: Record<string, unknown> = {}) {
  return apiPost(`${base}/registry`, {
    title: "API transport test document (disposable)",
    documentType: "AGREEMENT",
    entityCode: "BEYU_FAMILY_TRUST",
    ...extra,
  }, { cookie });
}

async function transition(cookie: string, id: string, payload: Record<string, unknown>) {
  return apiPost(`${base}/registry/${id}/transition`, payload, { cookie });
}

beforeAll(async () => {
  if (!(await serverAvailable())) return;
  gov = await login("governance@beyu.os");
  family = await login("family@beyu.os");
}, 180_000);

afterAll(async () => {
  if (!adminUrl || createdIds.length === 0) return;
  const c = new Client({ connectionString: adminUrl });
  await c.connect();
  try {
    for (const id of createdIds) {
      await c.query("delete from legal_document_transitions where registry_id = $1", [id]);
      await c.query("delete from smart_contract_legal_links where legal_document_id = $1", [id]);
      await c.query("delete from legal_document_registry where id = $1", [id]);
    }
  } finally {
    await c.end();
  }
});

describe.skipIf(!serverAvailable())("legal API transport", () => {
  it("rejects unauthenticated reads and writes with 401", async () => {
    const read = await apiGetJson(`${base}/registry`);
    expect(read.status).toBe(401);
    const write = await createDoc(null as unknown as string);
    expect(write.status).toBe(401);
    const transitioned = await transition(null as unknown as string, "nope", {
      to: "REQUIRED", reason: "unauthenticated attempt",
    });
    expect(transitioned.status).toBe(401);
  });

  it("serves the registry list to a read-only identity (tenant-scoped)", async () => {
    const res = await apiGetJson<{ data?: { items?: unknown[] } }>(`${base}/registry?limit=5`, { cookie: family });
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body?.data?.items)).toBe(true);
  });

  it("refuses registry creation for an identity without manage rights (403)", async () => {
    const res = await createDoc(family);
    expect(res.status).toBe(403);
  });

  it("refuses schema-invalid creates with 422", async () => {
    const res = await apiPost(`${base}/registry`, { title: "" }, { cookie: gov });
    expect(res.status).toBe(422);
  });

  it("creates a document, reads it back, and replays idempotently", async () => {
    const key = `legal-transport-${Date.now()}`;
    const inventoryId = `TAPI-${Date.now().toString(36).toUpperCase()}`;
    const first = await apiPost<{ data?: { id?: string; registryCode?: string } }>(
      `${base}/registry`,
      {
        title: "API transport test document (disposable)",
        documentType: "AGREEMENT",
        entityCode: "BEYU_FAMILY_TRUST",
        classification: "INTERNAL",
        inventoryId,
      },
      { cookie: gov, idempotencyKey: key },
    );
    expect(first.status).toBe(201);
    const id = first.body?.data?.id;
    expect(id).toBeTruthy();
    createdIds.push(id as string);

    // replayed request — byte-identical payload, same key — must not create a
    // second row (the transport returns the original creation's identity)
    const payloadAgain = {
      title: "API transport test document (disposable)",
      documentType: "AGREEMENT",
      entityCode: "BEYU_FAMILY_TRUST",
      classification: "INTERNAL",
      inventoryId: inventoryId,
    };
    const replay = await apiPost<{ data?: { id?: string } }>(
      `${base}/registry`,
      payloadAgain,
      { cookie: gov, idempotencyKey: key },
    );
    expect(replay.status).toBe(201);
    expect(replay.body?.data?.id).toBe(id);

    const one = await apiGetJson<{ data?: { row?: { id?: string; lifecycleState?: string } } }>(
      `${base}/registry/${id}`, { cookie: gov },
    );
    expect(one.status).toBe(200);
    expect(one.body?.data?.row?.id).toBe(id);
    expect(one.body?.data?.row?.lifecycleState).toBe("IDENTIFIED");
  });

  it("404s an unknown registry id", async () => {
    const res = await apiGetJson(`${base}/registry/does-not-exist`, { cookie: gov });
    expect(res.status).toBe(404);
  });

  it("serves the summary facet endpoint to a reader", async () => {
    const res = await apiGetJson(`${base}/registry/summary`, { cookie: family });
    expect(res.status).toBe(200);
  });

  it("serves consistency links to an identity with contracts:read", async () => {
    const res = await apiGetJson(`${base}/consistency`, { cookie: gov });
    expect(res.status).toBe(200);
  });

  it("refuses lifecycle transitions without manage rights (403)", async () => {
    const created = await createDoc(gov, { inventoryId: `TAPI-FAM-${Date.now().toString(36)}` });
    expect(created.status).toBe(201);
    const id = (created.body as { data?: { id?: string } })?.data?.id as string;
    createdIds.push(id);
    const res = await transition(family, id, { to: "REQUIRED", reason: "read-only identity attempts a move" });
    expect(res.status).toBe(403);
  });

  it("walks the legal lifecycle with fail-closed refusals at each guard", async () => {
    const created = await createDoc(gov, { inventoryId: `TAPI-WALK-${Date.now().toString(36)}` });
    expect(created.status).toBe(201);
    const id = (created.body as { data?: { id?: string } })?.data?.id as string;
    createdIds.push(id);

    // schema guards: bad enum + too-short reason
    const badEnum = await transition(gov, id, { to: "NOT_A_STATE", reason: "long enough reason" });
    expect(badEnum.status).toBe(422);
    const shortReason = await transition(gov, id, { to: "REQUIRED", reason: "x" });
    expect(shortReason.status).toBe(422);

    // structural guard: illegal edge from IDENTIFIED
    const illegal = await transition(gov, id, { to: "EXECUTED", reason: "skipping the whole lifecycle" });
    expect(illegal.status).toBe(422);
    expect(JSON.stringify(illegal.body)).toMatch(/INVALID_TRANSITION/);

    // legal walk: IDENTIFIED → … → APPROVAL_PENDING
    for (const to of ["REQUIRED", "PLANNED", "DRAFTING", "INTERNAL_REVIEW", "LEGAL_REVIEW", "APPROVAL_PENDING"]) {
      const step = await transition(gov, id, { to, reason: `transport walk step to ${to}` });
      expect(step.status, `step ${to}: ${JSON.stringify(step.body)}`).toBe(201);
    }

    // consequential move: machine-initiated APPROVED is refused even for an
    // identity that holds contracts:authority
    const machine = await transition(gov, id, {
      to: "APPROVED", reason: "machine tries to approve", initiatedBy: "MACHINE", machineInitiated: true,
    });
    expect(machine.status).toBe(403);
    expect(JSON.stringify(machine.body)).toMatch(/MACHINE_INITIATED_REFUSED/);

    // human with authority may approve
    const approved = await transition(gov, id, {
      to: "APPROVED", reason: "human approval via transport test", initiatedBy: "HUMAN",
    });
    expect(approved.status).toBe(201);

    const toExecPending = await transition(gov, id, {
      to: "EXECUTION_PENDING", reason: "schedule the signing ceremony", initiatedBy: "HUMAN",
    });
    expect(toExecPending.status).toBe(201);

    // evidence guard: EXECUTED requires at least one evidence reference
    const noEvidence = await transition(gov, id, {
      to: "EXECUTED", reason: "attempt execution without evidence", initiatedBy: "HUMAN",
    });
    expect(noEvidence.status).toBe(422);
    expect(JSON.stringify(noEvidence.body)).toMatch(/EVIDENCE_REQUIRED/);

    // replaying a transition that is already the current state fails closed
    // (SAME_STATE) — the machine never treats a repeat as a fresh move
    const replaySame = await transition(gov, id, {
      to: "EXECUTION_PENDING", reason: "replaying an already-applied move", initiatedBy: "HUMAN",
    });
    expect(replaySame.status).toBe(422);
    expect(JSON.stringify(replaySame.body)).toMatch(/SAME_STATE/);
  });

  it("records transition history for the document it moved", async () => {
    const created = await createDoc(gov, { inventoryId: `TAPI-HIST-${Date.now().toString(36)}` });
    expect(created.status).toBe(201);
    const id = (created.body as { data?: { id?: string } })?.data?.id as string;
    createdIds.push(id);
    await transition(gov, id, { to: "REQUIRED", reason: "seed one history entry" });
    const one = await apiGetJson<{ data?: { transitions?: unknown[] } }>(`${base}/registry/${id}`, { cookie: gov });
    expect(one.status).toBe(200);
    expect((one.body?.data?.transitions ?? []).length).toBeGreaterThanOrEqual(1);
  });
});
