# BEYU OS Enterprise Commerce — Gap Register

**Programme Phase:** Phase 1 — Architecture & Gap Closure

| Gap ID | Severity | Description | Resolution Status | Mitigation / Next Step |
|---|---|---|---|---|
| GAP-COM-01 | HIGH | No generic cross-sector product/service catalogue or order engine existed (only agriculture-specific tables) | IMPLEMENTED | `src/db/schema/commerce.ts`, `src/lib/commerce/` |
| GAP-COM-02 | HIGH | No configurable agent hierarchy, commission engine, or maker-checker settlement workflow existed | IMPLEMENTED | `src/db/schema/distribution.ts`, `src/lib/distribution/` |
| GAP-COM-03 | HIGH | No provider-neutral telecom fulfilment adapter, operator policy engine, or ambiguous-timeout quarantine existed | IMPLEMENTED | `src/db/schema/telecom.ts`, `src/lib/telecom/` |
| GAP-COM-04 | MEDIUM | `src/lib/finance/exact-money.ts` omits `TZS` from `CURRENCY_MINOR_UNITS` (defaults to scale 2) while `src/lib/payments/money.ts` sets `TZS: 0` | PARTIAL (documented, pre-existing) | Commerce uses `CURRENCY_EXPONENTS` (`TZS: 0`) and converts via `majorUnitsString()` at Finance OS boundary; Finance OS unification recommended in dedicated follow-up PR |
| GAP-COM-05 | LOW | `src/app/os/finance/payments/page.tsx` formats amounts with `value / 100` regardless of currency exponent | OPEN (pre-existing, outside scope) | Do not alter unrelated Finance page here; Commerce UI uses `currencyExponent()` |
| GAP-COM-06 | MEDIUM | Real Tanzanian payment rails (`MPESA_TZ`, `AIRTEL_MONEY_TZ`, `MIXX_YAS_TZ`, `HALOPESA_TZ`) have no adapters, agreements, or credentials | BLOCKED (external) | Reuse `MockProviderAdapter` in test; real adapters blocked on signed contracts + KYB + BoT review |
| GAP-COM-07 | MEDIUM | Real Tanzanian telecom operator APIs (Vodacom, Airtel, Yas, Halotel) have no agreements, verified docs, or credentials | BLOCKED (external) | `MockTelecomAdapter` only; `real_fulfilment_enabled = false` enforced by DB CHECK |
| GAP-COM-08 | MEDIUM | WhatsApp Business Cloud API (Meta) has no verified account, templates, or credentials | BLOCKED (external) | Bilingual router + HMAC webhook implemented; live sending disabled/simulated |
| GAP-COM-09 | MEDIUM | `DATA HARAKA TZ` entity incorporation, TRA VFD, TCRA licence review, PDPC registration not completed | BLOCKED (legal/external) | Configurable `commerce_brands` row starts in `PROPOSED` / `PENDING_ASSESSMENT` |
| GAP-COM-10 | LOW | No Playwright/Chromium browser or Ollama LLM available in sandbox | BLOCKED (environment) | Structural UI checks + deterministic NOELIA advisory tools |
| GAP-COM-11 | LOW | `TIGO_PESA_TZ` and `MIXX_YAS_TZ` duplicate alias in `payments/providers/index.ts` (pre-existing F-NEW-1a) | OPEN (pre-existing) | Telecom vertical uses canonical `YAS_TZ` and notes former Tigo brand |
| GAP-COM-12 | LOW | Historical consumer-sharing rules (250 MB min, 60-day active, 2 recipients/day, 10 txns/day) are unverified examples | IMPLEMENTED (honestly scoped) | Seeded/stored as `CONSUMER_EXAMPLE` / `UNVERIFIED_EXAMPLE`, never assumed for commercial wholesale |
