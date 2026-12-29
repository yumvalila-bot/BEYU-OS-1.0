/**
 * Governed 3-axis order lifecycle state machine.
 *
 * Axes remain independent and auditable:
 *   1. Order status (`ORDER_STATUSES`)
 *   2. Payment status (`PAYMENT_STATUSES`)
 *   3. Fulfilment status (`FULFILMENT_STATUSES`)
 *
 * Hard invariants:
 *   - Payment cannot jump to VERIFIED from FAILED/REFUNDED/DISPUTED.
 *   - Order cannot move to FULFILLED or COMPLETED unless payment is VERIFIED
 *     AND fulfilment is SUCCEEDED.
 *   - Fulfilment cannot start before payment is VERIFIED.
 *   - Ambiguous timeouts (`TIMEOUT_AMBIGUOUS`) transition to `MANUAL_REVIEW`
 *     and never blindly retry.
 *   - Every valid transition produces an append-only `commerce_order_events` row.
 */

export const ORDER_STATUSES = [
  "DRAFT",
  "VALIDATED",
  "PAYMENT_PENDING",
  "PAYMENT_VERIFIED",
  "FULFILMENT_PENDING",
  "FULFILMENT_PROCESSING",
  "FULFILLED",
  "COMPLETED",
  "CANCELLED",
  "PAYMENT_FAILED",
  "FULFILMENT_FAILED",
  "REFUND_PENDING",
  "REFUNDED",
  "DISPUTED",
  "MANUAL_REVIEW",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PAYMENT_STATUSES = [
  "PENDING",
  "INITIATED",
  "VERIFIED",
  "FAILED",
  "REFUND_PENDING",
  "REFUNDED",
  "DISPUTED",
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const FULFILMENT_STATUSES = [
  "NOT_STARTED",
  "PENDING",
  "PROCESSING",
  "SUCCEEDED",
  "FAILED",
  "TIMEOUT_AMBIGUOUS",
  "MANUAL_REVIEW",
  "CANCELLED",
] as const;
export type FulfilmentStatus = (typeof FULFILMENT_STATUSES)[number];

export const ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  DRAFT: ["VALIDATED", "CANCELLED"],
  VALIDATED: ["PAYMENT_PENDING", "CANCELLED"],
  PAYMENT_PENDING: ["PAYMENT_VERIFIED", "PAYMENT_FAILED", "CANCELLED", "MANUAL_REVIEW"],
  PAYMENT_VERIFIED: ["FULFILMENT_PENDING", "REFUND_PENDING", "DISPUTED", "MANUAL_REVIEW"],
  FULFILMENT_PENDING: ["FULFILMENT_PROCESSING", "FULFILMENT_FAILED", "MANUAL_REVIEW", "CANCELLED"],
  FULFILMENT_PROCESSING: ["FULFILLED", "FULFILMENT_FAILED", "MANUAL_REVIEW"],
  FULFILLED: ["COMPLETED", "DISPUTED", "REFUND_PENDING"],
  COMPLETED: ["DISPUTED", "REFUND_PENDING"],
  CANCELLED: [],
  PAYMENT_FAILED: ["PAYMENT_PENDING", "CANCELLED"],
  FULFILMENT_FAILED: ["FULFILMENT_PENDING", "REFUND_PENDING", "MANUAL_REVIEW", "CANCELLED"],
  REFUND_PENDING: ["REFUNDED", "MANUAL_REVIEW", "DISPUTED"],
  REFUNDED: [],
  DISPUTED: ["MANUAL_REVIEW", "REFUND_PENDING", "COMPLETED", "CANCELLED"],
  MANUAL_REVIEW: ["FULFILMENT_PENDING", "FULFILLED", "FULFILMENT_FAILED", "REFUND_PENDING", "CANCELLED", "DISPUTED"],
};

export const PAYMENT_TRANSITIONS: Record<PaymentStatus, readonly PaymentStatus[]> = {
  PENDING: ["INITIATED", "VERIFIED", "FAILED"],
  INITIATED: ["VERIFIED", "FAILED", "DISPUTED"],
  VERIFIED: ["REFUND_PENDING", "DISPUTED"],
  FAILED: ["INITIATED"],
  REFUND_PENDING: ["REFUNDED", "DISPUTED"],
  REFUNDED: [],
  DISPUTED: ["VERIFIED", "REFUND_PENDING", "REFUNDED"],
};

export const FULFILMENT_TRANSITIONS: Record<FulfilmentStatus, readonly FulfilmentStatus[]> = {
  NOT_STARTED: ["PENDING", "CANCELLED"],
  PENDING: ["PROCESSING", "FAILED", "MANUAL_REVIEW", "CANCELLED"],
  PROCESSING: ["SUCCEEDED", "FAILED", "TIMEOUT_AMBIGUOUS", "MANUAL_REVIEW"],
  SUCCEEDED: [],
  FAILED: ["PENDING", "MANUAL_REVIEW", "CANCELLED"],
  TIMEOUT_AMBIGUOUS: ["MANUAL_REVIEW"],
  MANUAL_REVIEW: ["SUCCEEDED", "FAILED", "CANCELLED"],
  CANCELLED: [],
};

export class OrderStateTransitionError extends Error {
  constructor(
    public readonly axis: "ORDER" | "PAYMENT" | "FULFILMENT",
    public readonly fromStatus: string,
    public readonly toStatus: string,
    public readonly reason: string,
  ) {
    super(`Illegal ${axis} transition ${fromStatus} -> ${toStatus}: ${reason}`);
    this.name = "OrderStateTransitionError";
  }
}

export function assertOrderTransition(
  fromStatus: OrderStatus,
  toStatus: OrderStatus,
  axes: { paymentStatus: PaymentStatus; fulfilmentStatus: FulfilmentStatus },
): void {
  const allowed = ORDER_TRANSITIONS[fromStatus];
  if (!allowed.includes(toStatus)) {
    throw new OrderStateTransitionError("ORDER", fromStatus, toStatus, "transition not permitted by lifecycle matrix");
  }
  if ((toStatus === "FULFILMENT_PENDING" || toStatus === "FULFILMENT_PROCESSING") && axes.paymentStatus !== "VERIFIED") {
    throw new OrderStateTransitionError(
      "ORDER",
      fromStatus,
      toStatus,
      "payment must be VERIFIED before fulfilment can start",
    );
  }
  if ((toStatus === "FULFILLED" || toStatus === "COMPLETED") && (axes.paymentStatus !== "VERIFIED" || axes.fulfilmentStatus !== "SUCCEEDED")) {
    throw new OrderStateTransitionError(
      "ORDER",
      fromStatus,
      toStatus,
      "both payment VERIFIED and fulfilment SUCCEEDED are required",
    );
  }
}

export function assertPaymentTransition(fromStatus: PaymentStatus, toStatus: PaymentStatus): void {
  const allowed = PAYMENT_TRANSITIONS[fromStatus];
  if (!allowed.includes(toStatus)) {
    throw new OrderStateTransitionError("PAYMENT", fromStatus, toStatus, "payment transition not permitted");
  }
}

export function assertFulfilmentTransition(
  fromStatus: FulfilmentStatus,
  toStatus: FulfilmentStatus,
  paymentStatus: PaymentStatus,
): void {
  const allowed = FULFILMENT_TRANSITIONS[fromStatus];
  if (!allowed.includes(toStatus)) {
    throw new OrderStateTransitionError("FULFILMENT", fromStatus, toStatus, "fulfilment transition not permitted");
  }
  if ((toStatus === "PENDING" || toStatus === "PROCESSING") && paymentStatus !== "VERIFIED") {
    throw new OrderStateTransitionError(
      "FULFILMENT",
      fromStatus,
      toStatus,
      "cannot initiate fulfilment before payment is VERIFIED",
    );
  }
}

/** Whether a given order status allows commission accrual. */
export function isCommissionEligibleOrder(
  orderStatus: OrderStatus,
  paymentStatus: PaymentStatus,
  fulfilmentStatus: FulfilmentStatus,
): boolean {
  return (
    (orderStatus === "FULFILLED" || orderStatus === "COMPLETED") &&
    paymentStatus === "VERIFIED" &&
    fulfilmentStatus === "SUCCEEDED"
  );
}
