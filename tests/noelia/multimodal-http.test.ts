import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db, pool } from "../../src/db";
import { aiDecisions } from "../../src/db/schema";
import { apiPost, login, serverAvailable } from "../helpers/http";

/**
 * HTTP evidence for the Mode A multimodal surface
 * (POST /api/v1/ai/noelia/multimodal).
 *
 * Runs against the REAL production server (same harness as http.test.ts).
 * The feature flag is probed behaviourally:
 *   - flag OFF  → the surface must fail closed with 503 FEATURE_DISABLED
 *                 BEFORE any interaction is accepted;
 *   - flag ON   → 401 unauthenticated, 422 strict schema, 403 missing
 *                 microphone attestation, 200 governed execution through
 *                 HIVE with an audited, persisted AI decision.
 */

const ENDPOINT = "/api/v1/ai/noelia/multimodal";
const available = await serverAvailable();

type ErrorBody = { error?: { code?: string; message?: string } };
type OkBody = {
  data: {
    answer?: { decisionId?: string; engine?: string; headline?: string };
    interaction?: {
      modality?: string;
      untrustedInputs?: Array<{ trust?: string; instructionMarkersDetected?: boolean }>;
      execution?: { authority?: string; mode?: string; requiresHiveExecution?: boolean };
    };
  };
};

let flagEnabled = false;
let cookie = "";

beforeAll(async () => {
  if (!available) return;
  // Behavioural flag probe: an unauthenticated call must never execute.
  const probe = await apiPost<ErrorBody>(ENDPOINT, { transcript: "probe" });
  if (probe.status === 503 && probe.body?.error?.code === "FEATURE_DISABLED") {
    flagEnabled = false;
    return;
  }
  flagEnabled = probe.status === 401;
  if (flagEnabled) cookie = await login("governance@beyu.os");
}, 180_000);

afterAll(async () => {
  await pool.end().catch(() => undefined);
});

describe.skipIf(!available)("NOELIA multimodal HTTP surface", () => {
  it("fails closed with FEATURE_DISABLED when the flag is off (or 401 when on)", async () => {
    const probe = await apiPost<ErrorBody>(ENDPOINT, { transcript: "what is our liquidity?" });
    if (!flagEnabled) {
      expect(probe.status).toBe(503);
      expect(probe.body?.error?.code).toBe("FEATURE_DISABLED");
    } else {
      expect(probe.status).toBe(401);
      expect(probe.body?.error?.code).toBe("UNAUTHENTICATED");
    }
  });

  it.runIf(true)("rejects unknown request fields rather than widening the contract", async () => {
    if (!flagEnabled) return;
    const response = await apiPost<ErrorBody>(
      ENDPOINT,
      { transcript: "what is our liquidity?", unrestrictedDatabase: true },
      { cookie },
    );
    expect(response.status).toBe(422);
    expect(response.body?.error?.code).toBe("VALIDATION_FAILED");
  });

  it("refuses a voice interaction without the microphone permission attestation", async () => {
    if (!flagEnabled) return;
    const response = await apiPost<ErrorBody>(
      ENDPOINT,
      { transcript: "what is our liquidity?", modality: "VOICE", microphoneGranted: false },
      { cookie },
    );
    expect(response.status).toBe(403);
    expect(response.body?.error?.code).toBe("MODALITY_NOT_GRANTED");
  });

  it("executes a governed multimodal query through HIVE and persists the decision", async () => {
    if (!flagEnabled) return;
    const transcript = `What is our liquidity position? MM-${Date.now()}`;
    const response = await apiPost<OkBody>(
      ENDPOINT,
      { transcript, modality: "VOICE", language: "en", microphoneGranted: true },
      { cookie },
    );
    expect(response.status).toBe(200);
    const interaction = response.body.data.interaction!;
    expect(interaction.modality).toBe("VOICE");
    expect(interaction.execution).toEqual({
      authority: "HIVE",
      mode: "CHAINED_A",
      requiresHiveExecution: true,
    });
    expect(interaction.untrustedInputs?.[0]?.trust).toBe("UNTRUSTED_DATA");

    const decisionId = response.body.data.answer?.decisionId;
    expect(decisionId).toBeTruthy();
    const [decision] = await db
      .select()
      .from(aiDecisions)
      .where(eq(aiDecisions.id, decisionId!));
    expect(decision).toBeTruthy();
    expect(decision!.agent).toBe("NOELIA");
    expect(decision!.question).toBe(transcript);
  });

  it("accepts the text fallback modality without a microphone attestation", async () => {
    if (!flagEnabled) return;
    const response = await apiPost<OkBody>(
      ENDPOINT,
      { transcript: `Summarise our risk posture. TXT-${Date.now()}`, modality: "TEXT" },
      { cookie },
    );
    expect(response.status).toBe(200);
    expect(response.body.data.answer?.decisionId).toBeTruthy();
  });
});
