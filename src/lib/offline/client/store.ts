/**
 * BEYU OS — encrypted client-side store (X10THINK P1).
 *
 * A small, dependency-free persistence layer for offline-capable BEYU
 * clients. Every VALUE is encrypted with `OfflineCrypto` (AES-256-GCM,
 * session-derived non-extractable key) BEFORE it reaches the adapter, so the
 * at-rest representation in IndexedDB — or any other adapter — is ciphertext.
 * Keys (record names) are namespaced identifiers and carry no tenant data.
 *
 * Adapters:
 *   - `IndexedDbStorageAdapter` — browsers, PWAs, Tauri WebViews (raw
 *     IndexedDB API; no wrapper dependency).
 *   - `MemoryStorageAdapter` — tests and non-persistent fallbacks.
 *
 * `wipeAndDestroy()` is the logout/revocation path: it clears the persisted
 * ciphertext AND destroys the key, so even a forensic copy of the database
 * made before the wipe is undecryptable without the session secret.
 *
 * This store never bypasses authorization: it holds PROVISIONAL drafts and
 * queue envelopes that the authoritative backend revalidates in full.
 */
import { OfflineCrypto, OfflineCryptoDestroyedError, type EncryptedRecord } from "./crypto";

export interface KeyValueStorageAdapter {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
  keys(): Promise<string[]>;
  clear(): Promise<void>;
}

export class MemoryStorageAdapter implements KeyValueStorageAdapter {
  private readonly map = new Map<string, string>();

  async get(key: string): Promise<string | null> {
    return this.map.get(key) ?? null;
  }
  async put(key: string, value: string): Promise<void> {
    this.map.set(key, value);
  }
  async delete(key: string): Promise<void> {
    this.map.delete(key);
  }
  async keys(): Promise<string[]> {
    return [...this.map.keys()];
  }
  async clear(): Promise<void> {
    this.map.clear();
  }
}

const DB_VERSION = 1;
const OBJECT_STORE = "beyu_encrypted_kv";

/** Raw-IndexedDB adapter. One database per namespace, one object store. */
export class IndexedDbStorageAdapter implements KeyValueStorageAdapter {
  private dbPromise: Promise<IDBDatabase> | null = null;

  constructor(
    private readonly databaseName: string,
    private readonly factory: IDBFactory = globalThis.indexedDB,
  ) {
    if (!this.factory) throw new Error("IndexedDB is not available in this environment.");
  }

  private open(): Promise<IDBDatabase> {
    this.dbPromise ??= new Promise((resolve, reject) => {
      const request = this.factory.open(this.databaseName, DB_VERSION);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(OBJECT_STORE)) {
          request.result.createObjectStore(OBJECT_STORE);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("IndexedDB open failed"));
    });
    return this.dbPromise;
  }

  private async run<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await this.open();
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(OBJECT_STORE, mode);
      const request = operation(tx.objectStore(OBJECT_STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("IndexedDB operation failed"));
    });
  }

  async get(key: string): Promise<string | null> {
    const value = await this.run("readonly", (store) => store.get(key) as IDBRequest<string | undefined>);
    return typeof value === "string" ? value : null;
  }
  async put(key: string, value: string): Promise<void> {
    await this.run("readwrite", (store) => store.put(value, key));
  }
  async delete(key: string): Promise<void> {
    await this.run("readwrite", (store) => store.delete(key));
  }
  async keys(): Promise<string[]> {
    const keys = await this.run("readonly", (store) => store.getAllKeys());
    return keys.map(String);
  }
  async clear(): Promise<void> {
    await this.run("readwrite", (store) => store.clear());
  }
}

export class EncryptedOfflineStore {
  constructor(
    private readonly adapter: KeyValueStorageAdapter,
    private readonly crypto: OfflineCrypto,
    private readonly namespace: string,
  ) {
    if (!/^[a-z0-9_.-]{1,64}$/i.test(namespace)) throw new Error("Invalid offline store namespace.");
  }

  private qualified(key: string): string {
    return `${this.namespace}:${key}`;
  }

  get destroyed(): boolean {
    return this.crypto.destroyed;
  }

  async put(key: string, value: unknown): Promise<void> {
    const record = await this.crypto.encrypt(JSON.stringify(value));
    await this.adapter.put(this.qualified(key), JSON.stringify(record));
  }

  async get<T>(key: string): Promise<T | null> {
    // Fail closed after logout: a destroyed store answers nothing, not even
    // "not found" — the session that could read it no longer exists.
    if (this.crypto.destroyed) throw new OfflineCryptoDestroyedError();
    const raw = await this.adapter.get(this.qualified(key));
    if (raw === null) return null;
    const record = JSON.parse(raw) as EncryptedRecord;
    return JSON.parse(await this.crypto.decrypt(record)) as T;
  }

  async delete(key: string): Promise<void> {
    await this.adapter.delete(this.qualified(key));
  }

  async keys(): Promise<string[]> {
    const prefix = `${this.namespace}:`;
    const all = await this.adapter.keys();
    return all.filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length));
  }

  /**
   * Logout / device-revocation path: remove the ciphertext AND destroy the
   * key, in that order. Even if the wipe is interrupted, the key is destroyed
   * in the finally block, so remaining ciphertext stays undecryptable.
   */
  async wipeAndDestroy(): Promise<void> {
    try {
      const prefix = `${this.namespace}:`;
      const all = await this.adapter.keys();
      await Promise.all(all.filter((k) => k.startsWith(prefix)).map((k) => this.adapter.delete(k)));
    } finally {
      this.crypto.destroy();
    }
  }
}
