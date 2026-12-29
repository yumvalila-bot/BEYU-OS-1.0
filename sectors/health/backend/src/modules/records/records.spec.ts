/**
 * Records governance — legal holds and electronic signatures.
 *
 * Both services sit between a clinician and an irreversible act (destroying a
 * record; attesting to one), so the tests assert the two properties that matter
 * legally:
 *   - a hold blocks destructive work on exactly the held scope, and stops
 *     blocking once released;
 *   - a signature records who attested to what, when, without ever storing the
 *     signed content itself.
 */
import "reflect-metadata";
import { buildTestBed, TestBed } from "../../common/testing/test-bed";
import { LegalHoldsService } from "./legal-holds.service";
import { SignaturesService } from "./signatures.service";

const RESOURCE_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const RESOURCE_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ACTOR = "00000000-0000-0000-0000-000000000001";

describe("records governance", () => {
  let bed: TestBed;
  let holds: LegalHoldsService;
  let signatures: SignaturesService;

  beforeAll(async () => {
    bed = await buildTestBed();
    holds = new LegalHoldsService(bed.conn, bed.tenantCtx, bed.audit);
    signatures = new SignaturesService(bed.conn, bed.tenantCtx, bed.audit);
  });

  afterAll(async () => {
    await bed.close();
  });

  describe("legal holds", () => {
    it("places a hold attributed to the ordering authority and the recording actor", async () => {
      const { hold_id } = await bed.run(() =>
        holds.place({
          resource_type: "encounter",
          resource_id: RESOURCE_A,
          reason: "litigation hold — case 2026/114",
          ordered_by: "High Court of Tanzania",
        }),
      );
      const rows = await bed.conn.query<any>(
        `SELECT * FROM health.legal_holds WHERE hold_id=$1`,
        [hold_id],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        resource_type: "encounter",
        resource_id: RESOURCE_A,
        ordered_by: "High Court of Tanzania",
        created_by: ACTOR,
      });
      expect(rows[0].released_at).toBeNull();
    });

    it("blocks destructive work on the held resource and nothing else", async () => {
      await bed.run(() =>
        holds.place({
          resource_type: "note",
          resource_id: RESOURCE_A,
          reason: "audit investigation",
          ordered_by: "Internal Audit",
        }),
      );

      await expect(
        bed.run(() => holds.assertNotHeld("note", RESOURCE_A)),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        bed.run(() => holds.assertNotHeld("note", RESOURCE_A)),
      ).rejects.toThrow(/LEGAL_HOLD_ACTIVE/);

      // Different resource, same type and different type: both permitted.
      await expect(
        bed.run(() => holds.assertNotHeld("note", RESOURCE_B)),
      ).resolves.toBeUndefined();
      await expect(
        bed.run(() => holds.assertNotHeld("encounter", RESOURCE_B)),
      ).resolves.toBeUndefined();
    });

    it("treats a resource-wide hold (no resource_id) as blocking every id of that type", async () => {
      await bed.run(() =>
        holds.place({
          resource_type: "patient",
          reason: "regulator preservation order",
          ordered_by: "Registrar",
        }),
      );
      await expect(
        bed.run(() => holds.assertNotHeld("patient", RESOURCE_A)),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        bed.run(() => holds.assertNotHeld("patient", RESOURCE_B)),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      // A patient-wide hold must not block a note.
      await expect(
        bed.run(() => holds.assertNotHeld("note", RESOURCE_B)),
      ).resolves.toBeUndefined();
    });

    it("stops blocking once the hold is released, idempotently", async () => {
      const { hold_id } = await bed.run(() =>
        holds.place({
          resource_type: "order",
          resource_id: RESOURCE_B,
          reason: "temporary hold",
          ordered_by: "Medical Records Officer",
        }),
      );
      await expect(
        bed.run(() => holds.assertNotHeld("order", RESOURCE_B)),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });

      await bed.run(() => holds.release(hold_id));
      await expect(
        bed.run(() => holds.assertNotHeld("order", RESOURCE_B)),
      ).resolves.toBeUndefined();

      // Releasing twice is not an error and never resurrects the hold.
      await bed.run(() => holds.release(hold_id));
      await expect(
        bed.run(() => holds.assertNotHeld("order", RESOURCE_B)),
      ).resolves.toBeUndefined();
    });

    it("audits both placement and release", async () => {
      const { hold_id } = await bed.run(() =>
        holds.place({
          resource_type: "document",
          resource_id: RESOURCE_A,
          reason: "audited",
          ordered_by: "Court",
        }),
      );
      await bed.run(() => holds.release(hold_id));

      const rows = await bed.conn.query<any>(
        `SELECT operation FROM health.audit_log
          WHERE resource_type='legal_hold' AND resource_id=$1::text
          ORDER BY created_at`,
        [hold_id],
      );
      expect(rows.map((r) => r.operation)).toEqual([
        "legal_hold.place",
        "legal_hold.release",
      ]);
    });
  });

  describe("electronic signatures", () => {
    it("records a signature reference with a sha-256 hash and unverified status", async () => {
      const res = await bed.run(() =>
        signatures.sign({
          resourceType: "clinical_note",
          resourceId: RESOURCE_A,
          action: "sign",
          payloadToSign: { note: "patient stable" },
        }),
      );
      expect(res.signature_id).toBeTruthy();
      expect(res.signature_hash).toMatch(/^[0-9a-f]{64}$/);

      const rows = await bed.conn.query<any>(
        `SELECT * FROM health.signatures WHERE signature_id=$1`,
        [res.signature_id],
      );
      expect(rows[0]).toMatchObject({
        signer_global_user_id: ACTOR,
        resource_type: "clinical_note",
        resource_id: RESOURCE_A,
        action: "sign",
        signature_hash: res.signature_hash,
        verification_status: "unverified",
        signature_method: "application_session",
      });
      expect(rows[0].correlation_id).toBe("test-cid");
    });

    it("never stores the signed payload, only its reference", async () => {
      const secret = "SUPER-SECRET-PAYLOAD-MARKER";
      const res = await bed.run(() =>
        signatures.sign({
          resourceType: "clinical_note",
          resourceId: RESOURCE_B,
          payloadToSign: { text: secret },
          metadata: { template: "discharge-summary" },
        }),
      );
      const rows = await bed.conn.query<any>(
        `SELECT row_to_json(s)::text AS json FROM health.signatures s WHERE signature_id=$1`,
        [res.signature_id],
      );
      expect(rows[0].json).not.toContain(secret);
      expect(rows[0].json).not.toContain("payloadToSign");
      // Only the caller-declared metadata is retained.
      const meta = await bed.conn.query<any>(
        `SELECT metadata FROM health.signatures WHERE signature_id=$1`,
        [res.signature_id],
      );
      expect(meta[0].metadata).toEqual({ template: "discharge-summary" });
    });

    it("scopes existence checks by resource and by action", async () => {
      const resource = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
      await expect(
        bed.run(() => signatures.hasSignature("consent", resource, "sign")),
      ).resolves.toBe(false);

      await bed.run(() =>
        signatures.sign({
          resourceType: "consent",
          resourceId: resource,
          action: "sign",
        }),
      );

      await expect(
        bed.run(() => signatures.hasSignature("consent", resource, "sign")),
      ).resolves.toBe(true);
      await expect(
        bed.run(() =>
          signatures.hasSignature("consent", resource, "authorize"),
        ),
      ).resolves.toBe(false);
      await expect(
        bed.run(() => signatures.hasSignature("consent", RESOURCE_A, "sign")),
      ).resolves.toBe(false);
    });

    it("fail-closes assertSigned until the signature exists", async () => {
      const resource = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
      await expect(
        bed.run(() =>
          signatures.assertSigned("referral", resource, "authorize"),
        ),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });

      await bed.run(() =>
        signatures.sign({
          resourceType: "referral",
          resourceId: resource,
          action: "authorize",
        }),
      );
      await expect(
        bed.run(() =>
          signatures.assertSigned("referral", resource, "authorize"),
        ),
      ).resolves.toBeUndefined();
    });

    it("audits every signature against the signed resource", async () => {
      const resource = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
      await bed.run(() =>
        signatures.sign({
          resourceType: "procedure",
          resourceId: resource,
          action: "sign",
        }),
      );
      const rows = await bed.conn.query<any>(
        `SELECT operation, resource_type, resource_id FROM health.audit_log
          WHERE resource_type='procedure' AND resource_id=$1::text`,
        [resource],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].operation).toBe("signature.sign");
    });

    it("produces a different hash for a repeated attestation (timestamp is inside the hash)", async () => {
      const resource = "ffffffff-ffff-4fff-8fff-ffffffffffff";
      const first = await bed.run(() =>
        signatures.sign({ resourceType: "note", resourceId: resource }),
      );
      await new Promise((r) => setTimeout(r, 5));
      const second = await bed.run(() =>
        signatures.sign({ resourceType: "note", resourceId: resource }),
      );
      // Two attestations are two distinct events; neither overwrites the other.
      expect(first.signature_id).not.toBe(second.signature_id);
      expect(first.signature_hash).not.toBe(second.signature_hash);
      await expect(
        bed.run(() => signatures.hasSignature("note", resource, "sign")),
      ).resolves.toBe(true);
    });
  });
});
