/**
 * BEYU OS — client-side encryption for the offline store (X10THINK P1).
 *
 * Browser/WebView-safe: Web Crypto only (`globalThis.crypto.subtle`), no Node
 * built-ins, no dependencies. Runs identically in a modern browser, a Tauri
 * WebView and Node ≥ 20 (which is how the regression suite exercises it).
 *
 * DESIGN RULES
 *   - AES-256-GCM with a fresh random 96-bit IV per record; the IV is stored
 *     beside the ciphertext (it is not a secret), the key NEVER is.
 *   - The key is derived with PBKDF2-SHA-256 from a session-scoped secret the
 *     server hands the authenticated client — never from a hardcoded value —
 *     and is marked NON-EXTRACTABLE.
 *   - `destroy()` drops the only reference to the CryptoKey. After logout the
 *     persisted ciphertext is computationally undecryptable on that device:
 *     this is the "key destruction on logout" exit gate of P1.
 *   - This module encrypts BYTES AT REST on a provisionally-trusted device.
 *     It is not transport security, not authorization, and it never makes a
 *     PROHIBITED offline action possible.
 */

export type EncryptedRecord = {
  /** Format version for forward migration. */
  v: 1;
  /** Base64 96-bit IV, unique per encryption. */
  iv: string;
  /** Base64 AES-GCM ciphertext (includes the GCM tag). */
  data: string;
};

export class OfflineCryptoDestroyedError extends Error {
  constructor() {
    super("The offline encryption key has been destroyed (logout). Persisted records are no longer decryptable.");
    this.name = "OfflineCryptoDestroyedError";
  }
}

function subtle(): SubtleCrypto {
  const subtleCrypto = globalThis.crypto?.subtle;
  if (!subtleCrypto) throw new Error("Web Crypto (crypto.subtle) is required for the encrypted offline store.");
  return subtleCrypto;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  // btoa exists in browsers and Node ≥ 16.
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** SHA-256 hex digest of a UTF-8 string — Web Crypto, usable in any client. */
export async function sha256Hex(input: string): Promise<string> {
  const digest = await subtle().digest("SHA-256", new TextEncoder().encode(input));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Generate a random base64 salt for key derivation (persisted, not secret). */
export function generateSaltBase64(): string {
  const salt = new Uint8Array(16);
  globalThis.crypto.getRandomValues(salt);
  return toBase64(salt);
}

/** PBKDF2-SHA-256 iteration floor (OWASP 2023 recommendation for SHA-256). */
export const PBKDF2_ITERATIONS = 310_000;

export async function deriveOfflineKey(sessionSecret: string, saltBase64: string): Promise<CryptoKey> {
  if (sessionSecret.length < 16) {
    throw new Error("The offline store key must be derived from a session secret of at least 16 characters.");
  }
  const material = await subtle().importKey("raw", new TextEncoder().encode(sessionSecret), "PBKDF2", false, [
    "deriveKey",
  ]);
  return subtle().deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: fromBase64(saltBase64) as BufferSource, iterations: PBKDF2_ITERATIONS },
    material,
    { name: "AES-GCM", length: 256 },
    /* extractable */ false,
    ["encrypt", "decrypt"],
  );
}

export class OfflineCrypto {
  private key: CryptoKey | null;

  constructor(key: CryptoKey) {
    this.key = key;
  }

  static async fromSessionSecret(sessionSecret: string, saltBase64: string): Promise<OfflineCrypto> {
    return new OfflineCrypto(await deriveOfflineKey(sessionSecret, saltBase64));
  }

  get destroyed(): boolean {
    return this.key === null;
  }

  /** Drop the only key reference. Called on logout and on device revocation. */
  destroy(): void {
    this.key = null;
  }

  async encrypt(plaintext: string): Promise<EncryptedRecord> {
    if (!this.key) throw new OfflineCryptoDestroyedError();
    const iv = new Uint8Array(12);
    globalThis.crypto.getRandomValues(iv);
    const ciphertext = await subtle().encrypt(
      { name: "AES-GCM", iv: iv as BufferSource },
      this.key,
      new TextEncoder().encode(plaintext),
    );
    return { v: 1, iv: toBase64(iv), data: toBase64(new Uint8Array(ciphertext)) };
  }

  async decrypt(record: EncryptedRecord): Promise<string> {
    if (!this.key) throw new OfflineCryptoDestroyedError();
    if (record.v !== 1) throw new Error(`Unsupported encrypted record version: ${String(record.v)}`);
    const plaintext = await subtle().decrypt(
      { name: "AES-GCM", iv: fromBase64(record.iv) as BufferSource },
      this.key,
      fromBase64(record.data) as BufferSource,
    );
    return new TextDecoder().decode(plaintext);
  }
}
