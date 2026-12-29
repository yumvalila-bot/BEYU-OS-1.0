/**
 * Provider-neutral Telecom Fulfilment Adapter Contract.
 *
 * Canonical states:
 *   NOT_CONFIGURED | CONFIGURED | CONNECTED | VERIFIED | DEGRADED | FAILED | SIMULATED
 *
 * Strict honesty & safety rules:
 *   - Real fulfilment is DISABLED by default (`realFulfilmentEnabled: false`).
 *   - Only `MOCK_TELECOM_SANDBOX` is runnable locally (`isMock: true`).
 *   - All real Tanzania operators (`VODACOM_TZ`, `AIRTEL_TZ`, `YAS_TZ`,
 *     `HALOTEL_TZ`, `AGGREGATOR_TZ`) default to `NOT_CONFIGURED`.
 *   - Zero credentials/secrets in code — only env var reference names.
 *   - Strictly NO SIM rotation, NO USSD scraping, NO unofficial API bypassing,
 *     NO multi-SIM limit circumvention.
 */
import { newId, ID_PREFIX } from "@/lib/ids";

export const TELECOM_PROVIDER_CODES = [
  "VODACOM_TZ",
  "AIRTEL_TZ",
  "YAS_TZ",
  "HALOTEL_TZ",
  "AGGREGATOR_TZ",
  "MOCK_TELECOM_SANDBOX",
] as const;
export type TelecomProviderCode = (typeof TELECOM_PROVIDER_CODES)[number];

export const TELECOM_INTEGRATION_STATES = [
  "NOT_CONFIGURED",
  "CONFIGURED",
  "CONNECTED",
  "VERIFIED",
  "DEGRADED",
  "FAILED",
  "SIMULATED",
] as const;
export type TelecomIntegrationState = (typeof TELECOM_INTEGRATION_STATES)[number];

export interface TelecomFulfilmentInput {
  idempotencyKey: string;
  orderId: string;
  operatorCode: string;
  supplierSkuRef: string | null;
  bundleSizeMb: number;
  msisdnMasked: string;
  /** Optional deterministic outcome directive honoured ONLY by MOCK_TELECOM_SANDBOX. */
  simulateOutcome?: "SUCCEEDED" | "FAILED" | "TIMEOUT_AMBIGUOUS" | "DEGRADED";
}

export interface TelecomFulfilmentResult {
  status: "SUCCEEDED" | "FAILED" | "TIMEOUT_AMBIGUOUS";
  providerReference: string | null;
  errorCode: string | null;
  errorDetail: string | null;
  isSimulated: boolean;
  providerStateObserved: TelecomIntegrationState;
  rawSummary: Record<string, unknown>;
}

export interface TelecomProviderDescriptor {
  providerCode: TelecomProviderCode;
  displayName: string;
  isMock: boolean;
  defaultState: TelecomIntegrationState;
  credentialEnvRef: string | null;
  supportedCapabilities: readonly string[];
  publicNote: string;
}

export const TELECOM_PROVIDER_CATALOGUE: readonly TelecomProviderDescriptor[] = [
  {
    providerCode: "MOCK_TELECOM_SANDBOX",
    displayName: "Simulated Telecom Sandbox (Non-Production)",
    isMock: true,
    defaultState: "SIMULATED",
    credentialEnvRef: null,
    supportedCapabilities: ["FULFILMENT_SIMULATION", "STATUS_CHECK_SIMULATION", "HEALTH_CHECK"],
    publicNote: "Deterministic local sandbox for testing happy paths, failures, and ambiguous timeouts. Never fulfils real bundles.",
  },
  {
    providerCode: "VODACOM_TZ",
    displayName: "Vodacom Tanzania (M-Pesa / Enterprise API Placeholder)",
    isMock: false,
    defaultState: "NOT_CONFIGURED",
    credentialEnvRef: "TELECOM_VODACOM_TZ_API_KEY",
    supportedCapabilities: ["BUNDLE_FULFILMENT", "BALANCE_QUERY", "STATUS_QUERY"],
    publicNote: "No partner agreement, credentials, or production sandbox verified in this repo.",
  },
  {
    providerCode: "AIRTEL_TZ",
    displayName: "Airtel Tanzania (Enterprise API Placeholder)",
    isMock: false,
    defaultState: "NOT_CONFIGURED",
    credentialEnvRef: "TELECOM_AIRTEL_TZ_API_KEY",
    supportedCapabilities: ["BUNDLE_FULFILMENT", "BALANCE_QUERY", "STATUS_QUERY"],
    publicNote: "No partner agreement, credentials, or production sandbox verified in this repo.",
  },
  {
    providerCode: "YAS_TZ",
    displayName: "Yas Tanzania (formerly Tigo — Enterprise API Placeholder)",
    isMock: false,
    defaultState: "NOT_CONFIGURED",
    credentialEnvRef: "TELECOM_YAS_TZ_API_KEY",
    supportedCapabilities: ["BUNDLE_FULFILMENT", "BALANCE_QUERY", "STATUS_QUERY"],
    publicNote: "Canonical code YAS_TZ (replaces legacy Tigo alias). No live credentials verified.",
  },
  {
    providerCode: "HALOTEL_TZ",
    displayName: "Halotel Tanzania (Enterprise API Placeholder)",
    isMock: false,
    defaultState: "NOT_CONFIGURED",
    credentialEnvRef: "TELECOM_HALOTEL_TZ_API_KEY",
    supportedCapabilities: ["BUNDLE_FULFILMENT", "STATUS_QUERY"],
    publicNote: "No partner agreement, credentials, or production sandbox verified in this repo.",
  },
  {
    providerCode: "AGGREGATOR_TZ",
    displayName: "Licensed Tanzania Aggregator Placeholder",
    isMock: false,
    defaultState: "NOT_CONFIGURED",
    credentialEnvRef: "TELECOM_AGGREGATOR_TZ_API_KEY",
    supportedCapabilities: ["MULTI_OPERATOR_BUNDLE_FULFILMENT", "BALANCE_QUERY", "STATUS_QUERY"],
    publicNote: "Placeholder for a TCRA-licensed wholesale aggregator contract.",
  },
];

export interface TelecomFulfilmentProvider {
  readonly descriptor: TelecomProviderDescriptor;
  checkHealth(): Promise<{ state: TelecomIntegrationState; message: string }>;
  fulfilBundle(input: TelecomFulfilmentInput): Promise<TelecomFulfilmentResult>;
  queryStatus(providerReference: string): Promise<{ status: "SUCCEEDED" | "FAILED" | "PENDING" | "UNKNOWN"; isSimulated: boolean }>;
}

export function createMockTelecomProvider(): TelecomFulfilmentProvider {
  const descriptor = TELECOM_PROVIDER_CATALOGUE[0];
  return {
    descriptor,
    async checkHealth() {
      return { state: "SIMULATED", message: "Local deterministic mock sandbox ready (non-production)." };
    },
    async fulfilBundle(input) {
      const outcome = input.simulateOutcome ?? "SUCCEEDED";
      if (outcome === "TIMEOUT_AMBIGUOUS") {
        return {
          status: "TIMEOUT_AMBIGUOUS",
          providerReference: null,
          errorCode: "SIMULATED_GATEWAY_TIMEOUT",
          errorDetail: "Ambiguous provider response — DO NOT BLINDLY RETRY. Routed to MANUAL_REVIEW.",
          isSimulated: true,
          providerStateObserved: "DEGRADED",
          rawSummary: { simulated: true, outcome, idempotencyKey: input.idempotencyKey },
        };
      }
      if (outcome === "FAILED" || outcome === "DEGRADED") {
        return {
          status: "FAILED",
          providerReference: null,
          errorCode: outcome === "DEGRADED" ? "SIMULATED_PROVIDER_DEGRADED" : "SIMULATED_REJECTED",
          errorDetail: `Simulated failure (${outcome}) for operator ${input.operatorCode}.`,
          isSimulated: true,
          providerStateObserved: outcome === "DEGRADED" ? "DEGRADED" : "SIMULATED",
          rawSummary: { simulated: true, outcome, idempotencyKey: input.idempotencyKey },
        };
      }
      return {
        status: "SUCCEEDED",
        providerReference: `SIM-TEL-${newId(ID_PREFIX.telecomFulfilmentRequest).slice(-10)}`,
        errorCode: null,
        errorDetail: null,
        isSimulated: true,
        providerStateObserved: "SIMULATED",
        rawSummary: {
          simulated: true,
          operatorCode: input.operatorCode,
          bundleSizeMb: input.bundleSizeMb,
          idempotencyKey: input.idempotencyKey,
        },
      };
    },
    async queryStatus(providerReference) {
      if (providerReference.startsWith("SIM-TEL-")) {
        return { status: "SUCCEEDED", isSimulated: true };
      }
      return { status: "UNKNOWN", isSimulated: true };
    },
  };
}

export function createUnconfiguredTelecomProvider(code: Exclude<TelecomProviderCode, "MOCK_TELECOM_SANDBOX">): TelecomFulfilmentProvider {
  const descriptor = TELECOM_PROVIDER_CATALOGUE.find((d) => d.providerCode === code)!;
  return {
    descriptor,
    async checkHealth() {
      return {
        state: "NOT_CONFIGURED",
        message: `${descriptor.displayName} is NOT_CONFIGURED (missing partner contract and ${descriptor.credentialEnvRef}).`,
      };
    },
    async fulfilBundle() {
      return {
        status: "FAILED",
        providerReference: null,
        errorCode: "PROVIDER_NOT_CONFIGURED",
        errorDetail: `Real fulfilment via ${code} is disabled. Contract, licensing approval, credentials, and explicit human activation are required.`,
        isSimulated: false,
        providerStateObserved: "NOT_CONFIGURED",
        rawSummary: { blocked: true, reason: "NOT_CONFIGURED" },
      };
    },
    async queryStatus() {
      return { status: "UNKNOWN", isSimulated: false };
    },
  };
}

export function getTelecomAdapter(code: TelecomProviderCode): TelecomFulfilmentProvider {
  if (code === "MOCK_TELECOM_SANDBOX") {
    return createMockTelecomProvider();
  }
  return createUnconfiguredTelecomProvider(code);
}
