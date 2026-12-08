/**
 * CRDB Bank adapter boundary (mandate §10.2).
 *
 * STATUS IN THIS ENVIRONMENT (honest, not smoothed):
 *   - Public/secondary documentation for CRDB's corporate channels is indexed
 *     in docs/audit/PAYMENT_PROVIDER_RESEARCH_TANZANIA.md; nothing has been
 *     verified WITH the bank.
 *   - No CRDB credentials, sandbox tenant or production approval exists here.
 *     No CRDB endpoint has ever been called from this environment.
 *   - Therefore every capability reports NOT_INVESTIGATED-or-
 *     DOCUMENTATION_REVIEWED at best, and every operational call fails closed
 *     with the precise external blocker (corporate API/STP onboarding,
 *     certification, signing mandates).
 *
 * The IMPLEMENTED, usable path today is MANUAL: statement import
 * (bank_transactions + bank_ingest_batches) and the account registry. The
 * adapter interface below is the boundary future verified integration plugs
 * into — it is not a claim that any integration exists.
 */
import {
  BankIntegrationUnavailableError,
  type BankAdapter,
  type BankCapabilityReport,
} from "./index";

const CAPABILITIES: BankCapabilityReport[] = [
  ["Corporate API / STP onboarding", "NOT_INVESTIGATED", "requires CRDB corporate banking agreement + onboarding"],
  ["Account information & balances", "DOCUMENTATION_REVIEWED", "public documentation references exist; NOT verified with the bank"],
  ["Transaction listing", "DOCUMENTATION_REVIEWED", "public documentation references exist; NOT verified with the bank"],
  ["Statement import (MT940 / CSV)", "DOCUMENTATION_REVIEWED", "manual statement import is the supported path today"],
  ["Payment initiation", "NOT_INVESTIGATED", "requires certification + signing mandates + bank approval"],
  ["Bulk payments / payroll", "NOT_INVESTIGATED", "requires certification + signing mandates + bank approval"],
  ["Beneficiary management", "NOT_INVESTIGATED", "requires corporate onboarding"],
  ["Webhooks", "NOT_INVESTIGATED", "no endpoint registered with the bank"],
  ["Production connectivity", "NOT_INVESTIGATED", "sandbox is not production; production requires bank approval"],
].map(([capability, state, note]) => ({
  capability: capability as string,
  state: state as BankCapabilityReport["state"],
  evidenceRef: "docs/audit/PAYMENT_PROVIDER_RESEARCH_TANZANIA.md",
  note: note as string,
}));

export class CrdbAdapter implements BankAdapter {
  readonly bankCode = "CRDB";
  readonly displayName = "CRDB Bank Plc";

  capabilities(): BankCapabilityReport[] {
    return CAPABILITIES.map((c) => ({ ...c }));
  }

  assertOperational(capability: string, _mode: "MANUAL" | "SANDBOX" | "PRODUCTION"): void {
    throw new BankIntegrationUnavailableError(
      this.bankCode,
      capability,
      "no CRDB onboarding, certification or credentials exist in this environment; the supported path is MANUAL statement import via bank_ingest_batches. External blocker: CRDB corporate API/STP onboarding and bank certification.",
    );
  }
}

export const crdbAdapter = new CrdbAdapter();
