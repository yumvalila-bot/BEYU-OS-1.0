/**
 * X10THINK P1 — encrypted client store + provisional mutation queue.
 *
 * Exit-gate evidence: encryption at rest, logout destroys decryptability,
 * queue depth cap, OFFLINE_SAFE-only enqueue, conflict reconciliation that
 * never merges, and the IndexedDB adapter behaving identically to memory
 * (exercised against fake-indexeddb).
 */
import { describe, expect, it } from "vitest";
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import {
  OfflineCrypto,
  OfflineCryptoDestroyedError,
  generateSaltBase64,
  sha256Hex,
} from "../../src/lib/offline/client/crypto";
import {
  EncryptedOfflineStore,
  IndexedDbStorageAdapter,
  MemoryStorageAdapter,
  type KeyValueStorageAdapter,
} from "../../src/lib/offline/client/store";
import { ProvisionalMutationQueue } from "../../src/lib/offline/client/queue";
import { DEFAULT_OFFLINE_POLICY } from "../../src/lib/offline/policy";

const SECRET = "session-secret-material-0123456789";

async function freshStore(adapter: KeyValueStorageAdapter = new MemoryStorageAdapter()) {
  const crypto = await OfflineCrypto.fromSessionSecret(SECRET, generateSaltBase64());
  return { store: new EncryptedOfflineStore(adapter, crypto, "beyu-test"), crypto, adapter };
}

describe("CS1 — encryption at rest", () => {
  it("persists only ciphertext: the adapter never sees plaintext", async () => {
    const adapter = new MemoryStorageAdapter();
    const { store } = await freshStore(adapter);
    await store.put("draft/1", { note: "TENANT-CONFIDENTIAL-CONTENT", amount: 1234 });

    const rawKeys = await adapter.keys();
    expect(rawKeys).toHaveLength(1);
    const raw = (await adapter.get(rawKeys[0]))!;
    expect(raw).not.toContain("TENANT-CONFIDENTIAL-CONTENT");
    expect(raw).not.toContain("1234");
    expect(JSON.parse(raw)).toMatchObject({ v: 1 });

    expect(await store.get("draft/1")).toEqual({ note: "TENANT-CONFIDENTIAL-CONTENT", amount: 1234 });
  });

  it("a different session key cannot decrypt the persisted records", async () => {
    const adapter = new MemoryStorageAdapter();
    const salt = generateSaltBase64();
    const cryptoA = await OfflineCrypto.fromSessionSecret(SECRET, salt);
    const storeA = new EncryptedOfflineStore(adapter, cryptoA, "beyu-test");
    await storeA.put("record", { secret: true });

    const cryptoB = await OfflineCrypto.fromSessionSecret("another-session-secret-xyz", salt);
    const storeB = new EncryptedOfflineStore(adapter, cryptoB, "beyu-test");
    await expect(storeB.get("record")).rejects.toThrow();
  });

  it("each encryption uses a fresh IV — identical plaintexts differ at rest", async () => {
    const crypto = await OfflineCrypto.fromSessionSecret(SECRET, generateSaltBase64());
    const first = await crypto.encrypt("same");
    const second = await crypto.encrypt("same");
    expect(first.iv).not.toBe(second.iv);
    expect(first.data).not.toBe(second.data);
  });
});

describe("CS2 — logout destroys decryptability", () => {
  it("wipeAndDestroy clears ciphertext and destroys the key", async () => {
    const adapter = new MemoryStorageAdapter();
    const { store, crypto } = await freshStore(adapter);
    await store.put("a", 1);
    await store.put("b", 2);

    await store.wipeAndDestroy();

    expect(await adapter.keys()).toHaveLength(0);
    expect(crypto.destroyed).toBe(true);
    await expect(store.get("a")).rejects.toThrow(OfflineCryptoDestroyedError);
    await expect(store.put("c", 3)).rejects.toThrow(OfflineCryptoDestroyedError);
  });

  it("even if the wipe partially fails, the key still dies", async () => {
    const adapter = new MemoryStorageAdapter();
    const { store, crypto } = await freshStore(adapter);
    await store.put("a", 1);
    adapter.delete = async () => {
      throw new Error("disk error");
    };
    await expect(store.wipeAndDestroy()).rejects.toThrow("disk error");
    expect(crypto.destroyed).toBe(true);
  });
});

describe("CS3 — provisional queue enforces the policy locally", () => {
  it("queues an OFFLINE_SAFE action and hashes the payload", async () => {
    const { store } = await freshStore();
    const queue = new ProvisionalMutationQueue(store);
    const result = await queue.enqueue({
      actionId: "AGRICULTURE_HARVEST_OBSERVATION",
      payload: { farmId: "F1", quantity: 10 },
      occurredAt: new Date().toISOString(),
      expectedRecordVersion: 4,
      offlineAuthorizationId: "DOA_X",
    });
    expect(result.queued).toBe(true);
    if (result.queued) {
      expect(result.payloadHash).toBe(await sha256Hex(JSON.stringify({ farmId: "F1", quantity: 10 })));
    }
    expect(await queue.depth()).toBe(1);
  });

  it("refuses PROHIBITED and unregistered actions before anything is persisted", async () => {
    const { store } = await freshStore();
    const queue = new ProvisionalMutationQueue(store);

    const prohibited = await queue.enqueue({
      actionId: "FINANCIAL_POSTING",
      payload: {},
      occurredAt: new Date().toISOString(),
      expectedRecordVersion: 1,
      offlineAuthorizationId: null,
    });
    expect(prohibited.queued).toBe(false);

    const unknown = await queue.enqueue({
      actionId: "NOT_IN_REGISTRY",
      payload: {},
      occurredAt: new Date().toISOString(),
      expectedRecordVersion: 1,
      offlineAuthorizationId: null,
    });
    expect(unknown.queued).toBe(false);

    expect(await queue.depth()).toBe(0);
  });

  it("refuses an unversioned write with the server's own rule", async () => {
    const { store } = await freshStore();
    const queue = new ProvisionalMutationQueue(store);
    const result = await queue.enqueue({
      actionId: "TASK_NOTE",
      payload: { body: "note" },
      occurredAt: new Date().toISOString(),
      expectedRecordVersion: null,
      offlineAuthorizationId: null,
    });
    expect(result.queued).toBe(false);
    if (!result.queued) expect(result.reason).toBe("REJECT_UNVERSIONED_WRITE");
  });

  it("caps queue depth at the policy maximum", async () => {
    const { store } = await freshStore();
    const queue = new ProvisionalMutationQueue(store, { ...DEFAULT_OFFLINE_POLICY, maximumQueueDepth: 2 });
    for (let i = 0; i < 2; i += 1) {
      const result = await queue.enqueue({
        actionId: "TASK_NOTE",
        payload: { i },
        occurredAt: new Date().toISOString(),
        expectedRecordVersion: 1,
        offlineAuthorizationId: null,
      });
      expect(result.queued).toBe(true);
    }
    const overflow = await queue.enqueue({
      actionId: "TASK_NOTE",
      payload: { i: 3 },
      occurredAt: new Date().toISOString(),
      expectedRecordVersion: 1,
      offlineAuthorizationId: null,
    });
    expect(overflow.queued).toBe(false);
    if (!overflow.queued) expect(overflow.reason).toBe("QUEUE_LIMIT_EXCEEDED");
  });

  it("reconciliation removes accepted/replayed envelopes and parks conflicts for a human", async () => {
    const { store } = await freshStore();
    const queue = new ProvisionalMutationQueue(store);
    const ids: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const result = await queue.enqueue({
        actionId: "TASK_NOTE",
        payload: { i },
        occurredAt: new Date().toISOString(),
        expectedRecordVersion: 1,
        offlineAuthorizationId: null,
      });
      if (result.queued) ids.push(result.envelopeId);
    }

    const summary = await queue.reconcile([
      { envelopeId: ids[0], verdict: "ACCEPT" },
      { envelopeId: ids[1], verdict: "DUPLICATE_REPLAY" },
      { envelopeId: ids[2], verdict: "CONFLICT_STALE_WRITE", explanation: "v1 vs v3" },
    ]);

    expect(summary).toEqual({ removed: 2, conflicts: 1, refused: 0 });
    const conflicts = await queue.list("CONFLICT");
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].statusReason).toBe("v1 vs v3");
    // The conflicted envelope is parked, never merged or force-retried.
    expect(await queue.list("PENDING")).toHaveLength(0);
  });
});

describe("CS4 — IndexedDB adapter parity (fake-indexeddb)", () => {
  it("round-trips encrypted records through IndexedDB", async () => {
    const adapter = new IndexedDbStorageAdapter(`beyu-test-${Date.now()}`, new IDBFactory());
    const { store } = await freshStore(adapter);

    await store.put("queue/e1", { hello: "world" });
    expect(await store.get("queue/e1")).toEqual({ hello: "world" });
    expect(await store.keys()).toEqual(["queue/e1"]);

    // At rest in IndexedDB: ciphertext only.
    const raw = (await adapter.get("beyu-test:queue/e1"))!;
    expect(raw).not.toContain("world");

    await store.wipeAndDestroy();
    expect(await adapter.keys()).toHaveLength(0);
  });
});
