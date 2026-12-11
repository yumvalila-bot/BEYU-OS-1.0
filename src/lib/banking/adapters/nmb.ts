/**
 * NMB Bank adapter boundary (mandate §10.3).
 *
 * STATUS IN THIS ENVIRONMENT (honest, not smoothed):
 *   - Public/secondary documentation for NMB's digital channels is indexed in
 *     docs/audit/PAYMENT_PROVIDER_RESEARCH_TANZANIA.md; nothing has been
 *     verified WITH the bank.
 *   - No NMB credentials, consent grant, sandbox or production approval
 *     exists here. No NMB endpoint has ever been called from this environment.
 *   - A sandbox is not production access: even after sandbox testing, the
 *     status ladder stays SANDBOX_TESTED until NMB grants production access
 *     and certification (bank_connectors.certification_status).
 *
 * The IMPLEMENTED, usable path today is MANUAL statement import and the
 * account registry. This adapter is the boundary future verified integration
 * plugs into — not a claim that any integration exists.
 */
import {
  BankIntegrationUnavailableError,
  type BankAdapter,
  type BankCapabilityReport,
} from "./index";

const CAPABILITIES: BankCapabilityReport[] = [
  ["Account access & consents", "NOT_INVESTIGATED", "requires NMB corporate/digital banking onboarding"],
  ["Balance retrieval", "DOCUMENTATION_REVIEWED", "public documentation references exist; NOT verified with the bank"],
  ["Transaction history", "DOCUMENTATION_REVIEWED", "public documentation references exist; NOT verified with the bank"],
  ["Payment initiation", "NOT_INVESTIGATED", "requires certification + signing mandates + bank approval"],
  ["Payment status inquiry", "NOT_INVESTIGATED", "required before any retry of an uncertain payment"],
  ["Authentication challenges / MFA", "NOT_INVESTIGATED", "bank-side authentication remains the bank's own control"],
  ["Webhooks", "NOT_INVESTIGATED", "no endpoint registered with the bank"],
  ["Sandbox vs production distinction", "DOCUMENTATION_REVIEWED", "sandbox is never production; production requires bank approval + certification"],
].map(([capability, state, note]) => ({
  capability: capability as string,
  state: state as BankCapabilityReport["state"],
  evidenceRef: "docs/audit/PAYMENT_PROVIDER_RESEARCH_TANZANIA.md",
  note: note as string,
}));

export class NmbAdapter implements BankAdapter {
  readonly bankCode = "NMB";
  readonly displayName = "NMB Bank Plc";

  capabilities(): BankCapabilityReport[] {
    return CAPABILITIES.map((c) => ({ ...c }));
  }

  assertOperational(capability: string, _mode: "MANUAL" | "SANDBOX" | "PRODUCTION"): void {
    throw new BankIntegrationUnavailableError(
      this.bankCode,
      capability,
      "no NMB onboarding, consent grant, certification or credentials exist in this environment; the supported path is MANUAL statement import via bank_ingest_batches. External blocker: NMB corporate onboarding and bank certification.",
    );
  }
}

export const nmbAdapter = new NmbAdapter();

import { crdbAdapter } from "./crdb";

/** Registry of the initial bank adapters; future banks extend by configuration. */
export const BANK_ADAPTERS = {
  CRDB: crdbAdapter,
  NMB: nmbAdapter,
} as const;
