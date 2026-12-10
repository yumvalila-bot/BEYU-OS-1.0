/**
 * Bank adapter boundary (mandate §10.1). CRDB and NMB adapters live behind
 * this interface; the interface is the reusable extension point for future
 * banks via configuration (bank_connectors rows).
 *
 * HONESTY RULE (non-negotiable): an adapter's existence is NOT an integration.
 * Every capability is answered with its verification state — nothing in this
 * environment holds bank credentials, no provider endpoint has ever been
 * called from here, and no adapter may claim a capability that
 * `bank_connectors.capabilities` evidence does not record. Production access
 * additionally requires the bank's own approval and certification.
 */

export type BankCapabilityState =
  | "NOT_INVESTIGATED"
  | "DOCUMENTATION_REVIEWED"
  | "SANDBOX_TESTED"
  | "BANK_APPROVED"
  | "PRODUCTION_CONNECTED";

export type BankCapabilityReport = {
  capability: string;
  state: BankCapabilityState;
  evidenceRef: string | null;
  note: string;
};

export interface BankAdapter {
  readonly bankCode: string;
  readonly displayName: string;
  /** Per-capability verification state — never a single boolean "integrated". */
  capabilities(): BankCapabilityReport[];
  /**
   * Every operational call fails closed with the precise blocker until the
   * corresponding capability is bank-approved and the tenant's
   * `bank_connectors` row enables it. Sandbox is never production.
   */
  assertOperational(capability: string, mode: "MANUAL" | "SANDBOX" | "PRODUCTION"): void;
}

export class BankIntegrationUnavailableError extends Error {
  constructor(
    public bankCode: string,
    public capability: string,
    public reason: string,
  ) {
    super(`[${bankCode}] ${capability} unavailable: ${reason}`);
    this.name = "BankIntegrationUnavailableError";
  }
}
