/**
 * Deduplicated commercial alert evaluation helpers.
 * Alerts use deterministic `dedupeKey` values backed by the partial unique index
 * `commerce_alerts_open_dedupe_uidx (tenant_id, dedupe_key) WHERE status = 'OPEN'`.
 */

export const COMMERCE_ALERT_TYPES = [
  "LOW_SUPPLIER_CREDIT",
  "LOW_OPERATIONAL_FLOAT",
  "FAILED_FULFILMENT",
  "UNVERIFIED_PAYMENT",
  "DUPLICATE_ORDER",
  "NEGATIVE_MARGIN",
  "UNUSUAL_ACTIVITY",
  "INACTIVE_AGENT",
  "UNSETTLED_COMMISSION",
  "OUTSTANDING_RECONCILIATION",
  "EXPIRING_SUPPLIER_CONTRACT",
  "EXPIRING_OPERATOR_AUTH",
  "SALES_TARGET_ACHIEVED",
  "EXCESSIVE_REFUND_RATE",
  "AMBIGUOUS_FULFILMENT",
] as const;

export type CommerceAlertType = (typeof COMMERCE_ALERT_TYPES)[number];
export type AlertSeverity = "INFO" | "WARNING" | "HIGH" | "CRITICAL";

export interface AlertCandidate {
  alertType: CommerceAlertType;
  severity: AlertSeverity;
  dedupeKey: string;
  entityRef: string;
  message: string;
  isSimulated?: boolean;
}

export function buildFloatThresholdAlert(input: {
  accountId: string;
  accountKind: "SUPPLIER_PREPAID_CREDIT" | "AGENT_OPERATIONAL_FLOAT";
  availableMinor: bigint;
  lowThresholdMinor: bigint;
  currency: string;
  isSimulated?: boolean;
}): AlertCandidate | null {
  if (input.lowThresholdMinor <= BigInt(0) || input.availableMinor > input.lowThresholdMinor) {
    return null;
  }
  const isSupplier = input.accountKind === "SUPPLIER_PREPAID_CREDIT";
  return {
    alertType: isSupplier ? "LOW_SUPPLIER_CREDIT" : "LOW_OPERATIONAL_FLOAT",
    severity: input.availableMinor === BigInt(0) ? "HIGH" : "WARNING",
    dedupeKey: `${isSupplier ? "LOW_SUP_CR" : "LOW_AGT_FLT"}:${input.accountId}`,
    entityRef: input.accountId,
    message: `${isSupplier ? "Supplier prepaid credit" : "Agent operational float"} ${input.accountId} is at ${input.availableMinor} ${input.currency} (threshold: ${input.lowThresholdMinor} ${input.currency}).`,
    isSimulated: input.isSimulated,
  };
}

export function buildExpiryAlert(input: {
  kind: "SUPPLIER_CONTRACT" | "OPERATOR_AUTH";
  entityId: string;
  label: string;
  validToDate: string;
  todayDate: string;
  warnDays?: number;
}): AlertCandidate | null {
  const warnDays = input.warnDays ?? 30;
  const endMs = Date.parse(`${input.validToDate}T00:00:00Z`);
  const nowMs = Date.parse(`${input.todayDate}T00:00:00Z`);
  if (Number.isNaN(endMs) || Number.isNaN(nowMs)) return null;
  const daysLeft = Math.floor((endMs - nowMs) / 86_400_000);
  if (daysLeft > warnDays) return null;
  return {
    alertType: input.kind === "SUPPLIER_CONTRACT" ? "EXPIRING_SUPPLIER_CONTRACT" : "EXPIRING_OPERATOR_AUTH",
    severity: daysLeft <= 7 ? "CRITICAL" : "WARNING",
    dedupeKey: `EXP:${input.kind}:${input.entityId}`,
    entityRef: input.entityId,
    message: `${input.label} expires in ${daysLeft} day(s) on ${input.validToDate}.`,
  };
}
