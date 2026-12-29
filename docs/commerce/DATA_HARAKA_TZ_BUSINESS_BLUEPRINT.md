# DATA HARAKA TZ — Commercial Business Blueprint (First Use Case)

**Brand Name**: `DATA HARAKA TZ`  
**Slogan**: `DATA POPOTE, MUDA WOWOTE`  
**Platform Classification**: First commercial brand configured inside the reusable **Enterprise Commerce** shared capability — **NOT** a Sector OS (`COMMERCE_OS` and `TELECOM_OS` do not exist).  
**Legal Status**: `PROPOSED` / `PRE_LAUNCH` — configuring this brand inside BEYU OS does **not** incorporate a company, obtain a licence, or activate real commercial operations.

## Reuse Philosophy
DATA HARAKA TZ is modelled entirely as **data rows** inside:
- `commerce_brands` (`code: DATA_HARAKA_TZ`, `registration_status: PROPOSED`, `licensing_status: PENDING_ASSESSMENT`, `operating_status: SIMULATION_ONLY`, `currency: TZS`)
- `commerce_products` + `commerce_telecom_bundle_specs` (data bundles across configurable operators `VODACOM_TZ`, `AIRTEL_TZ`, `YAS_TZ`, `HALOTEL_TZ`, `OTHER_AUTHORIZED`)
- `distribution_agents` (`COMPANY_DIRECT → MASTER_AGENT → SUPER_AGENT → AGENT`)
- `distribution_commission_plans` (versioned fixed/percentage/tiered/bonus plans)

Any future commercial brand (retail, agri-inputs, health supplies, construction materials) reuses the exact same tables and services.

## Illustrative Profitability Model (`SIMULATED` — NOT Actual or Audited Revenue)
Computed deterministically via `src/lib/commerce/simulator.ts` (`DATA_HARAKA_ILLUSTRATIVE_SCENARIO`) and `/os/commerce/simulator`:

| Metric | Value | Label |
|---|---|---|
| Active Agents | `30` | `SIMULATED` |
| Daily Orders / Agent | `10` | `SIMULATED` |
| Days in Period | `30` | `SIMULATED` |
| Total Successful Orders | `9,000` (assuming 0% failure/refund for base illustration) | `SIMULATED` |
| Illustrative Retail Price | `TZS 1,500` | `SIMULATED` |
| Illustrative Wholesale Cost | `TZS 1,300` | `SIMULATED` |
| Unit Gross Profit | `TZS 200` | `SIMULATED` |
| **Gross Profit Before Costs** (`30 × 10 × 200 × 30`) | **`TZS 1,800,000`** | **`SIMULATED`** |
| Illustrative Agent Commission (`TZS 50/order`) | `TZS 450,000` | `SIMULATED` |
| **Net Profit Before Payment Fees/Tax/Fixed Costs** | **`TZS 1,350,000`** | **`SIMULATED`** |
| Benchmark Target | `TZS 1,000,000` (`+TZS 350,000` variance) | `SIMULATED` |

> **Important disclaimer**: Payment rail fees, VAT/excise/corporate taxes, failed/refunded transaction friction, support costs, working-capital float cost, and executed wholesale operator margins are **not** verified in this repository. Actual commercial viability must be re-simulated once verified supplier contracts, fee schedules, and TRA tax classifications are recorded.

## Mandatory Pre-Launch Gates (Before Any Real Transaction)
1. **Legal Entity & BRELA**: Confirm operating entity registration and authorized business activities.
2. **TRA Compliance**: TIN, VRN/VAT assessment, EFD/VFD fiscal invoicing configuration, withholding/income tax treatment.
3. **TCRA & Operator Authorization**: Written legal assessment and executed wholesale/aggregator agreements authorizing commercial bundle resale.
4. **Payment Rails**: Authorized merchant contracts and verified server-side webhook integration (no screenshots).
5. **BoT Boundary Confirmation**: Confirm operational float visibility does not trigger payment-service/e-money licensing.
6. **PDPC Compliance**: Privacy notice, consent capture, data retention, security posture, and registration assessment under Tanzania PDPA 2022.
7. **Governance Activation**: Independent approval of `telecom_providers.real_fulfilment_enabled` and Finance OS posting rules (when approved).
