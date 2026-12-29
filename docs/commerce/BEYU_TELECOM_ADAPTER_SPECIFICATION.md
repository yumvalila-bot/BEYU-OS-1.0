# BEYU OS — Telecom Fulfilment Adapter Specification

Status: `IMPLEMENTED` / `SIMULATED` (no live telecom operator credentials, agreements, or sandbox access verified in this repository)

## Scope & Constitutional Boundary
Telecom fulfilment is a **vertical adapter** inside Enterprise Commerce — **NOT** a `TELECOM_OS`.  
Strict prohibition: this repository implements **zero** SIM rotation, **zero** multi-SIM splitting, **zero** USSD scraping, **zero** unofficial API automation, and **zero** operator rate-limit circumvention.

## Provider-Neutral Contract (`src/lib/telecom/adapter.ts`)
Canonical integration states:
`NOT_CONFIGURED` | `CONFIGURED` | `CONNECTED` | `VERIFIED` | `DEGRADED` | `FAILED` | `SIMULATED`

| Provider Code | Status | `isMock` | Credential Env Var Ref | Notes |
|---|---|---|---|---|
| `MOCK_TELECOM_SANDBOX` | `SIMULATED` | `true` | `null` | Deterministic local simulator (`SUCCEEDED`, `FAILED`, `TIMEOUT_AMBIGUOUS`, `DEGRADED`) |
| `VODACOM_TZ` | `NOT_CONFIGURED` | `false` | `TELECOM_VODACOM_TZ_API_KEY` | Placeholder only — no live integration |
| `AIRTEL_TZ` | `NOT_CONFIGURED` | `false` | `TELECOM_AIRTEL_TZ_API_KEY` | Placeholder only — no live integration |
| `YAS_TZ` | `NOT_CONFIGURED` | `false` | `TELECOM_YAS_TZ_API_KEY` | Canonical code replacing legacy Tigo alias — no live integration |
| `HALOTEL_TZ` | `NOT_CONFIGURED` | `false` | `TELECOM_HALOTEL_TZ_API_KEY` | Placeholder only — no live integration |
| `AGGREGATOR_TZ` | `NOT_CONFIGURED` | `false` | `TELECOM_AGGREGATOR_TZ_API_KEY` | Licensed wholesale aggregator placeholder — no live integration |

No secret values exist in code or database tables — only environment variable reference **names**.

## Database-Enforced Real-Fulfilment Gate
`telecom_providers_real_gate_chk` blocks setting `real_fulfilment_enabled = true` unless **all** of the following hold simultaneously:
1. `is_mock = false`
2. `integration_state = 'VERIFIED'`
3. `contract_status = 'VERIFIED'` with non-null `contract_ref`, `contract_valid_from`, `contract_valid_to`
4. `licensing_assessment_status IN ('APPROVED','NOT_REQUIRED_CONFIRMED')`
5. `credential_env_ref IS NOT NULL`
6. `approved_by IS NOT NULL AND approved_at IS NOT NULL` with `approved_by <> created_by` (SoD)

Additionally, `telecom_providers_mock_never_verified_chk` guarantees a mock adapter can never carry `integration_state = 'VERIFIED'`.

## Configurable Operator Policy Engine (`src/lib/telecom/policy-engine.ts`)
- Distinguishes `CONSUMER_EXAMPLE`, `COMMERCIAL_CONTRACT`, and `REGULATORY` scopes.
- Defaults consumer examples to `UNVERIFIED_EXAMPLE` (visibly flagged via `containsUnverifiedExamples: true` — never misrepresented as approved operator terms).
- Supports source citations, effective windows, commercial-agreement requirement checks, single-bundle MB caps, daily MB caps per recipient, and daily transaction limits per recipient.
- Full policy evaluation report is persisted immutably on every `telecom_fulfilment_requests.policy_evaluation`.

## Idempotency & Ambiguous Timeout Safety
- Order payment must be `VERIFIED` before fulfilment may start.
- Unique `(tenant_id, idempotency_key)` and partial unique index `telecom_fulfil_order_active_uidx` prevent duplicate active delivery attempts for the same order.
- `TIMEOUT_AMBIGUOUS` responses **never** blindly retry: the request stays `TIMEOUT_AMBIGUOUS`, the order moves to `MANUAL_REVIEW`, and a deduplicated `CRITICAL` alert (`AMBIGUOUS_FULFILMENT`) is raised for operator reconciliation.
