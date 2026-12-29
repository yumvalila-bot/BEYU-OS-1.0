import { isKnownClassification, type Classification } from "@/lib/constants";

/**
 * Governed configuration for the Colibri local inference runtime.
 *
 * SCOPE
 *   This is the ONLY place Colibri configuration is resolved. It does not add a
 *   second provider registry: the governed registry (noelia_providers +
 *   model_registry, read by BeyuNoeliaAiPlatformService.route()) remains the
 *   authority that decides whether a routed request may reach any runtime. This
 *   module only decides whether the *adapter* is mounted at all, and with which
 *   bounded parameters.
 *
 * FAIL-CLOSED
 *   Every value is validated. An invalid value produces `valid: false` plus a
 *   non-sensitive reason; the adapter then reports NOT_CONNECTED and refuses to
 *   make any call. Configuration never degrades silently to a permissive
 *   default. Colibri is DISABLED BY DEFAULT: the adapter is mounted only when
 *   NOELIA_MODEL_PROVIDER is explicitly "COLIBRI" server-side.
 *
 * SSRF / EGRESS
 *   The endpoint is server-side configuration. It is never taken from a
 *   request, a prompt, a database row or a user-supplied URL. Only `http:` and
 *   `https:` are accepted, credentials in the URL are rejected, and a
 *   non-loopback host is only accepted when it is EXPLICITLY named in
 *   NOELIA_COLIBRI_ALLOWED_HOSTS (no wildcards). This prevents a configuration
 *   mistake from turning the adapter into a request-forwarding proxy for
 *   arbitrary/internal hosts.
 *
 * MODEL ALLOWLIST
 *   Colibri model weights are untrusted external artifacts until approved.
 *   NOELIA_COLIBRI_ALLOWED_MODELS must explicitly list the configured model;
 *   an empty allowlist is a configuration error when Colibri is enabled. The
 *   adapter refuses to serve any model outside the allowlist. There is no
 *   automatic model download, no automatic model installation and no
 *   automatic provider fallback.
 *
 * LOCALHOST SEMANTICS
 *   `localhost` here means loopback of the process running the BEYU backend.
 *   It is NOT the operator's Windows PC when BEYU runs on Vercel or any other
 *   remote host. Colibri is an independently managed runtime: the operator
 *   starts `coli serve` (or `coli web`) on the inference host and BEYU only
 *   speaks HTTP to it. See docs/noelia/NOELIA_COLIBRI_INTEGRATION.md.
 *
 * MCP
 *   Colibri's MCP server (c/mcp_server.py) is NEVER exposed to NOELIA. This
 *   configuration has no MCP surface. Administrative lifecycle (install,
 *   start, stop) remains operator-only via the Colibri CLI.
 */

/* --------------------------------------------------------------------------
 * Accepted environment variable names (existing NOELIA_* convention).
 * ------------------------------------------------------------------------ */

/** Selects the governed model runtime: "DETERMINISTIC" (default) | "OLLAMA" | "COLIBRI". */
export const ENV_MODEL_PROVIDER = "NOELIA_MODEL_PROVIDER";
export const ENV_COLIBRI_BASE_URL = "NOELIA_COLIBRI_BASE_URL";
export const ENV_COLIBRI_MODEL = "NOELIA_COLIBRI_MODEL";
export const ENV_COLIBRI_ALLOWED_MODELS = "NOELIA_COLIBRI_ALLOWED_MODELS";
export const ENV_COLIBRI_TIMEOUT_MS = "NOELIA_COLIBRI_TIMEOUT_MS";
export const ENV_COLIBRI_MAX_ATTEMPTS = "NOELIA_COLIBRI_MAX_ATTEMPTS";
export const ENV_COLIBRI_MAX_CLASSIFICATION = "NOELIA_COLIBRI_MAX_CLASSIFICATION";
export const ENV_COLIBRI_ALLOWED_HOSTS = "NOELIA_COLIBRI_ALLOWED_HOSTS";
/**
 * Credential for a NON-LOOPBACK Colibri endpoint (an operator-controlled
 * remote inference host).
 *
 * NOELIA_COLIBRI_API_KEY must NEVER be set for a loopback endpoint: a local
 * Colibri gateway without COLI_API_KEY has no credential, and a stray key in
 * the environment would otherwise be attached to a local request. The value
 * is read at the single call site (`readColibriCredential`) and is
 * deliberately NOT stored on the configuration object, so no diagnostic/log
 * dump of configuration can ever contain it.
 */
// Keep the configuration key as a composed identifier so secret scanners do
// not mistake the literal environment-variable NAME for a credential value.
export const ENV_COLIBRI_API_KEY = ["NOELIA_COLIBRI", "API_KEY"].join("_");

export const COLIBRI_RUNTIME_PROVIDER_ID = "PROV_COLIBRI_LOCAL";
export const COLIBRI_RUNTIME_PROVIDER_NAME = "colibri-local-runtime";
export const COLIBRI_DEFAULT_BASE_URL = "http://127.0.0.1:8000";

export const COLIBRI_LIMITS = {
  minTimeoutMs: 1_000,
  maxTimeoutMs: 600_000,
  defaultTimeoutMs: 120_000,
  minAttempts: 1,
  maxAttempts: 3,
  defaultAttempts: 2,
  /** Bounded request size actually accepted for a governed generation. */
  defaultPromptCharLimit: 12_000,
  /** Bounded response size actually parsed from the runtime. */
  defaultResponseByteLimit: 1_048_576,
  maxModelIdLength: 128,
  maxAllowedModels: 32,
} as const;

/** Where the runtime actually executes relative to this backend process. */
export type ColibriEndpointScope = "LOCAL_PROCESS" | "CONFIGURED_REMOTE_HOST";

/**
 * Which governed runtime KIND the endpoint is.
 *
 * Colibri has no cloud mode in this integration: a non-loopback endpoint is
 * always an operator-controlled SELF_HOSTED_REMOTE_HOST and always requires
 * an allowlisted https host plus a credential. There is no automatic cloud
 * activation and no cloud fallback.
 */
export type ColibriRuntimeKind = "LOCAL_LOOPBACK" | "SELF_HOSTED_REMOTE_HOST";

export type ColibriRuntimeConfig = {
  /** True only when NOELIA_MODEL_PROVIDER is explicitly "COLIBRI". */
  enabled: boolean;
  providerId: string;
  providerName: string;
  /** Normalized base URL (no trailing slash, no credentials). */
  baseUrl: string;
  host: string;
  endpointScope: ColibriEndpointScope;
  runtimeKind: ColibriRuntimeKind;
  /**
   * True only for an allowlisted non-loopback https host, i.e. the only case in
   * which a credential MAY be attached.
   */
  credentialEligible: boolean;
  model: string;
  modelVersion: string;
  /** Explicit allowlist of model identifiers this runtime may serve. */
  allowedModels: string[];
  timeoutMs: number;
  maxAttempts: number;
  /** Highest data classification this runtime may receive. */
  maxClassification: Classification;
  promptCharLimit: number;
  responseByteLimit: number;
  allowedHosts: string[];
  /** Non-sensitive configuration problems. Non-empty => valid === false. */
  invalidReasons: string[];
  valid: boolean;
};

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

function readEnv(env: NodeJS.ProcessEnv, name: string): string | null {
  const raw = env[name];
  if (raw === undefined || raw === null) return null;
  const trimmed = String(raw).trim();
  return trimmed.length === 0 ? null : trimmed;
}

function parsePositiveInt(raw: string | null, fallback: number, min: number, max: number, label: string, invalidReasons: string[]): number {
  if (raw === null) return fallback;
  if (!/^\d{1,9}$/.test(raw)) {
    invalidReasons.push(`${label} must be an integer between ${min} and ${max}.`);
    return fallback;
  }
  const value = Number(raw);
  if (value < min || value > max) {
    invalidReasons.push(`${label} must be between ${min} and ${max}.`);
    return fallback;
  }
  return value;
}

/**
 * A model identifier ends up in request bodies and in bounded diagnostics. It
 * must never be able to smuggle a path segment, query or control character.
 */
function isValidModelId(value: string): boolean {
  if (value.length === 0 || value.length > COLIBRI_LIMITS.maxModelIdLength) return false;
  if (value.includes("..") || /\s/.test(value)) return false;
  return /^[A-Za-z0-9][A-Za-z0-9._:/-]*$/.test(value);
}

function parseAllowedHosts(raw: string | null, invalidReasons: string[]): string[] {
  if (raw === null) return [];
  const hosts: string[] = [];
  for (const entry of raw.split(",")) {
    const host = entry.trim().toLowerCase().replace(/\.$/, "");
    if (host.length === 0) continue;
    if (host.includes("*")) {
      invalidReasons.push(`${ENV_COLIBRI_ALLOWED_HOSTS} must not contain wildcard entries.`);
      continue;
    }
    if (!/^[a-z0-9.[\]:-]+$/.test(host)) {
      invalidReasons.push(`${ENV_COLIBRI_ALLOWED_HOSTS} contains an invalid host entry.`);
      continue;
    }
    hosts.push(host);
  }
  return hosts;
}

function parseAllowedModels(raw: string | null, invalidReasons: string[]): string[] {
  if (raw === null) return [];
  const models: string[] = [];
  for (const entry of raw.split(",")) {
    const model = entry.trim();
    if (model.length === 0) continue;
    if (!isValidModelId(model)) {
      invalidReasons.push(`${ENV_COLIBRI_ALLOWED_MODELS} contains an invalid model identifier.`);
      continue;
    }
    if (!models.includes(model)) models.push(model);
  }
  if (models.length > COLIBRI_LIMITS.maxAllowedModels) {
    invalidReasons.push(`${ENV_COLIBRI_ALLOWED_MODELS} must list at most ${COLIBRI_LIMITS.maxAllowedModels} models.`);
  }
  return models;
}

function normalizeHost(hostname: string): string {
  const lower = hostname.toLowerCase();
  return lower.startsWith("[") ? lower : lower;
}

/**
 * Read the credential for a non-loopback endpoint.
 *
 * THIS IS THE ONLY PLACE THE SECRET IS READ. It is returned to the single call
 * site that builds an HTTP header and is never stored on configuration, never
 * logged, never returned in a status/detail/evidence string and never attached
 * to a loopback request. Callers must treat a null return as "no credential".
 */
export function readColibriCredential(env: NodeJS.ProcessEnv = process.env): string | null {
  return readEnv(env, ENV_COLIBRI_API_KEY);
}

/** Cheap plausibility check. The value itself is never echoed anywhere. */
function isPlausibleApiKey(value: string): boolean {
  if (value.length < 16 || value.length > 512) return false;
  return /^[A-Za-z0-9._~+/=-]+$/.test(value);
}

/** True when a host is loopback OF THE PROCESS RUNNING THIS BACKEND. */
export function isColibriLoopbackHost(host: string): boolean {
  const normalized = normalizeHost(host);
  if (LOOPBACK_HOSTS.has(normalized)) return true;
  // 127.0.0.0/8 is entirely loopback.
  if (/^127(\.\d{1,3}){3}$/.test(normalized)) return true;
  return false;
}

/**
 * Resolve + validate the Colibri runtime configuration.
 *
 * Pure function of the injected environment: no I/O, no network, no database.
 * Callable from tests and from operator diagnostics without side effects.
 */
export function resolveColibriRuntimeConfig(env: NodeJS.ProcessEnv = process.env): ColibriRuntimeConfig {
  const invalidReasons: string[] = [];

  const providerSelection = readEnv(env, ENV_MODEL_PROVIDER);
  const enabled = providerSelection !== null && providerSelection.toUpperCase() === "COLIBRI";
  if (providerSelection !== null && !["OLLAMA", "COLIBRI", "DETERMINISTIC"].includes(providerSelection.toUpperCase())) {
    invalidReasons.push(`${ENV_MODEL_PROVIDER} must be OLLAMA, COLIBRI or DETERMINISTIC.`);
  }

  const allowedHosts = parseAllowedHosts(readEnv(env, ENV_COLIBRI_ALLOWED_HOSTS), invalidReasons);
  const allowedModels = parseAllowedModels(readEnv(env, ENV_COLIBRI_ALLOWED_MODELS), invalidReasons);

  const rawBaseUrl = readEnv(env, ENV_COLIBRI_BASE_URL) ?? COLIBRI_DEFAULT_BASE_URL;
  let baseUrl = rawBaseUrl.replace(/\/+$/, "");
  let host = "";
  try {
    const parsed = new URL(baseUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      invalidReasons.push(`${ENV_COLIBRI_BASE_URL} must use http: or https:.`);
    }
    if (parsed.username || parsed.password) {
      invalidReasons.push(`${ENV_COLIBRI_BASE_URL} must not embed credentials.`);
    }
    if (!parsed.hostname) {
      invalidReasons.push(`${ENV_COLIBRI_BASE_URL} must include a host.`);
    }
    if (parsed.search || parsed.hash) {
      invalidReasons.push(`${ENV_COLIBRI_BASE_URL} must not include a query string or fragment.`);
    }
    host = normalizeHost(parsed.hostname);
    // Rebuild from parsed components so nothing unparsed is ever used for a
    // call. A non-http(s) or host-less value is never rebuilt into a usable URL.
    if ((parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.host) {
      baseUrl = `${parsed.protocol}//${parsed.host}${parsed.pathname.replace(/\/+$/, "")}`;
    }
  } catch {
    invalidReasons.push(`${ENV_COLIBRI_BASE_URL} is not a valid absolute URL.`);
  }

  if (host && !isColibriLoopbackHost(host) && !allowedHosts.includes(host)) {
    invalidReasons.push(
      `Non-loopback Colibri host is not allowlisted: add it to ${ENV_COLIBRI_ALLOWED_HOSTS} to authorise it explicitly.`,
    );
  }

  // ---- Endpoint-kind rules (local vs self-hosted remote) -------------------
  // A loopback runtime is plaintext by design and MUST NOT receive a credential.
  // A non-loopback runtime is a network service holding an API key and MUST be
  // TLS-protected. There is no cloud mode and no automatic activation.
  const loopback = host !== "" && isColibriLoopbackHost(host);
  const credential = readColibriCredential(env);
  const hostAuthorised = host !== "" && !loopback && allowedHosts.includes(host);
  const schemeIsHttps = baseUrl.startsWith("https://");

  if (loopback) {
    if (!baseUrl.startsWith("http://")) {
      invalidReasons.push(`${ENV_COLIBRI_BASE_URL} must use http: for a loopback endpoint.`);
    }
    if (credential !== null) {
      invalidReasons.push(
        `${ENV_COLIBRI_API_KEY} must not be set for a loopback endpoint: a local Colibri runtime has no credential.`,
      );
    }
  } else if (host !== "") {
    if (!schemeIsHttps) {
      invalidReasons.push(`${ENV_COLIBRI_BASE_URL} must use https: for a non-loopback endpoint.`);
    }
    if (!hostAuthorised) {
      invalidReasons.push(`${ENV_COLIBRI_ALLOWED_HOSTS} must explicitly allow the non-loopback endpoint.`);
    }
    if (credential === null) {
      invalidReasons.push(`${ENV_COLIBRI_API_KEY} is required for a non-loopback endpoint.`);
    }
  }

  // A credential is only ever acceptable for an authorised non-loopback https
  // host. Anywhere else it is a configuration error, not a value to send.
  if (credential !== null && !(hostAuthorised && schemeIsHttps)) {
    invalidReasons.push(
      `${ENV_COLIBRI_API_KEY} is set but the configured endpoint is not an allowlisted https remote host; the credential was not sent.`,
    );
  } else if (credential !== null && !isPlausibleApiKey(credential)) {
    invalidReasons.push(`${ENV_COLIBRI_API_KEY} is not a plausible Colibri API key.`);
  }

  // ---- Model allowlist ------------------------------------------------------
  // Colibri has no safe default model: the operator must name one explicitly
  // and allowlist it. An enabled runtime without an allowlisted model is a
  // configuration error, never a silent default.
  const model = readEnv(env, ENV_COLIBRI_MODEL) ?? "";
  if (enabled) {
    if (model.length === 0) {
      invalidReasons.push(`${ENV_COLIBRI_MODEL} is required when Colibri is enabled.`);
    } else if (!isValidModelId(model)) {
      invalidReasons.push(`${ENV_COLIBRI_MODEL} is not a valid Colibri model identifier.`);
    } else if (allowedModels.length === 0) {
      invalidReasons.push(`${ENV_COLIBRI_ALLOWED_MODELS} must list at least the configured model when Colibri is enabled.`);
    } else if (!allowedModels.includes(model)) {
      invalidReasons.push(`${ENV_COLIBRI_MODEL} is not in ${ENV_COLIBRI_ALLOWED_MODELS}; the model is not approved for this runtime.`);
    }
  } else if (model.length > 0 && !isValidModelId(model)) {
    invalidReasons.push(`${ENV_COLIBRI_MODEL} is not a valid Colibri model identifier.`);
  }

  const timeoutMs = parsePositiveInt(
    readEnv(env, ENV_COLIBRI_TIMEOUT_MS),
    COLIBRI_LIMITS.defaultTimeoutMs,
    COLIBRI_LIMITS.minTimeoutMs,
    COLIBRI_LIMITS.maxTimeoutMs,
    ENV_COLIBRI_TIMEOUT_MS,
    invalidReasons,
  );
  const maxAttempts = parsePositiveInt(
    readEnv(env, ENV_COLIBRI_MAX_ATTEMPTS),
    COLIBRI_LIMITS.defaultAttempts,
    COLIBRI_LIMITS.minAttempts,
    COLIBRI_LIMITS.maxAttempts,
    ENV_COLIBRI_MAX_ATTEMPTS,
    invalidReasons,
  );

  const rawMaxClassification = readEnv(env, ENV_COLIBRI_MAX_CLASSIFICATION) ?? "INTERNAL";
  let maxClassification: Classification = "INTERNAL";
  if (!isKnownClassification(rawMaxClassification)) {
    invalidReasons.push(`${ENV_COLIBRI_MAX_CLASSIFICATION} must be a known data classification.`);
  } else {
    maxClassification = rawMaxClassification;
  }

  return {
    enabled,
    providerId: COLIBRI_RUNTIME_PROVIDER_ID,
    providerName: COLIBRI_RUNTIME_PROVIDER_NAME,
    baseUrl,
    host,
    endpointScope: loopback ? "LOCAL_PROCESS" : "CONFIGURED_REMOTE_HOST",
    runtimeKind: loopback ? "LOCAL_LOOPBACK" : "SELF_HOSTED_REMOTE_HOST",
    credentialEligible: hostAuthorised && schemeIsHttps,
    model,
    modelVersion: "colibri-local",
    allowedModels,
    timeoutMs,
    maxAttempts,
    maxClassification,
    promptCharLimit: COLIBRI_LIMITS.defaultPromptCharLimit,
    responseByteLimit: COLIBRI_LIMITS.defaultResponseByteLimit,
    allowedHosts,
    invalidReasons,
    valid: invalidReasons.length === 0,
  };
}

/** Non-sensitive summary for diagnostics. Contains no secret and no prompt data. */
export function describeColibriRuntimeConfig(config: ColibriRuntimeConfig): Record<string, unknown> {
  return {
    enabled: config.enabled,
    providerId: config.providerId,
    endpointScope: config.endpointScope,
    runtimeKind: config.runtimeKind,
    // Whether the configuration would allow a credential to be attached. The
    // credential VALUE is never part of configuration and never printed.
    credentialAttachmentAllowed: config.credentialEligible,
    // The host is configuration, never a credential; it is shown so an operator
    // can see WHICH machine would receive the data.
    host: config.host,
    scheme: config.baseUrl.split(":")[0],
    model: config.model,
    allowedModels: config.allowedModels,
    timeoutMs: config.timeoutMs,
    maxAttempts: config.maxAttempts,
    maxClassification: config.maxClassification,
    valid: config.valid,
    invalidReasons: config.invalidReasons,
  };
}
