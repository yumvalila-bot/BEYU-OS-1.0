# NOELIA Cloud Inference: Gemini, Groq, OpenRouter and Ollama disposition

**Status:** optional Gemini/Groq/OpenRouter adapters are implemented, but the HIVE gateway deliberately blocks every cloud inference call until a durable atomic quota-reservation ledger exists. The official Ollama Cloud API is a guarded extension of the existing Ollama adapter but is also hard-blocked for unknown/metered cost. Cloud inference is disabled by default and has not been live-tested.
**Authority:** existing NOELIA HIVE/model gateway only. These adapters add no agent, identity, registry, tool authority, or approval capability.
**Cost ceiling:** USD $0.00. If an operator cannot positively verify a no-billing account state and current model eligibility, deny the provider; Ollama's current public pricing is token-metered. See [NOELIA_OLLAMA_CLOUD_INTEGRATION.md](./NOELIA_OLLAMA_CLOUD_INTEGRATION.md) for the API contract, config and blockers.

The separate [OllamaFreeAPI community-inference candidate assessment](./NOELIA_OLLAMAFREEAPI_ASSESSMENT.md) rejects that project for integration: its published node catalog is HTTP-only and the license/integrity gates are unresolved. It is not a provider or fallback.

## 1. What is implemented

- Native provider-neutral adapters for Google's Gemini `generateContent` API, Groq's OpenAI-compatible chat completions API, and OpenRouter's OpenAI-compatible chat completions API.
- Opt-in mounting via one global server-side flag and an independent provider flag. With defaults, HIVE still mounts only the deterministic provider; existing local Ollama selection remains unchanged.
- The existing HIVE route, provider/model activation, approval/evaluation, kill-switch and zero-cost checks remain authoritative. Cloud models additionally require `FREE_HOSTED`, exact model binding, valid model-specific cost evidence, both remote/hosted flags, and sufficient quota evidence. **Even when all pass, the gateway currently returns `CLOUD_QUOTA_LEDGER_UNAVAILABLE` before the adapter call** because no durable atomic quota reservation exists.
- Cloud adapters accept `PUBLIC` requests only. Confidential, restricted, and internal data are not eligible. A credential-pattern scanner is additional defense in depth, not a data-classification substitute.
- Request/response bounds, fixed HTTPS provider hosts, API-key headers (Gemini key header; Groq/OpenRouter bearer header), no caller-controlled endpoint, no tools/embeddings/streaming, no retries, no paid fallback, bounded output reads, normalized usage, and suppressed upstream error bodies.
- OpenRouter model IDs must end with `:free`; its request explicitly disables provider fallbacks. This is a routing guard, not proof that a model is free.
- 429 is a quota/rate-limit refusal; HTTP 402 is explicitly refused as possible billing/paid-route response; other failures stop without retry or provider substitution. A successful response without valid positive token usage is rejected.

These controls do **not** mean cloud inference is currently authorized or verified. A model listing, API key, vendor free-tier page, test double, or account existence is not proof of zero cost.

## 2. Independent, default-off configuration

All variables are server-side only. Do not add provider keys to `NEXT_PUBLIC_*`, browser code, logs, source control, screenshots, or issue text. Set flags only in a non-production environment after an authorized human has completed the checks in §3. This change did not configure any environment or secret.

```dotenv
NOELIA_CLOUD_ENABLED=false
NOELIA_GEMINI_ENABLED=false
NOELIA_GEMINI_API_KEY=
NOELIA_GEMINI_MODEL=
NOELIA_GROQ_ENABLED=false
NOELIA_GROQ_API_KEY=
NOELIA_GROQ_MODEL=
NOELIA_OPENROUTER_ENABLED=false
NOELIA_OPENROUTER_API_KEY=
NOELIA_OPENROUTER_MODEL=
BEYU_ALLOW_REMOTE_AI_INFERENCE=false
BEYU_ALLOW_FREE_HOSTED_AI=false
```

Mounting requires the global `NOELIA_CLOUD_ENABLED=true` **and** the specific provider flag `true` (or `1`). In addition, the model must already be approved/active in the canonical registry and its provider activated by the existing governance path. The exact configured model string must equal `model_registry.model`; OpenRouter's string must end in `:free`. Both existing zero-cost policy flags must be explicitly true. A missing/invalid key or model yields `NOT_CONFIGURED`; flags alone never prove connectivity. Importantly, these flags do **not** enable inference today: the HIVE gateway blocks all cloud calls at `CLOUD_QUOTA_LEDGER_UNAVAILABLE` before any HTTP transmission.

The setup does not register/approve a provider or model and does not modify policy, account billing, database, or deployment secrets. Ask the authorized platform operator to perform those separate governance steps. Never use a trial, promotional credit, card-required tier, auto-top-up, automatic upgrade, or paid plan.

## 3. Required fresh hosted-free attestation

`model_registry.capability_metadata.hostedFreeCostEvidence` must contain a reviewer-approved record exactly bound to the registry provider ID and model name. The validator accepts only an HTTPS source on the provider's fixed official host list, an attestation no older than 24 hours, a future expiry no more than 24 hours after verification, positive remaining request and token counts sufficient for the request's bounded output plus a conservative UTF-8-byte input budget, `zeroSpendCapUsd: 0`, and explicit false values for billing, automatic upgrade, payment details, and trial credits.

Example shape (illustrative only; **not** evidence and not a recommendation to enable a provider):

```json
{
  "hostedFreeCostEvidence": {
    "status": "VERIFIED_FREE",
    "providerId": "PROV_GEMINI",
    "model": "exact-model-id-from-registry",
    "sourceUrl": "https://ai.google.dev/gemini-api/docs/pricing",
    "verifiedBy": "authorized-reviewer-record-id",
    "verifiedAt": "2026-12-06T12:00:00.000Z",
    "expiresAt": "2026-12-07T00:00:00.000Z",
    "billingEnabled": false,
    "automaticUpgradeEnabled": false,
    "paymentDetailsRequired": false,
    "trialCreditsUsed": false,
    "zeroSpendCapUsd": 0,
    "remainingRequests": 1,
    "remainingTokens": 100
  }
}
```

Accepted source hosts are `ai.google.dev` / `aistudio.google.com`, `console.groq.com`, and `openrouter.ai` respectively. A reviewer must verify the exact provider account, model, applicable terms, quota and billing controls from current official materials and account settings. The application cannot inspect account billing or attest this on a human's behalf; a stale/missing/mismatched record fails closed. The human reviewer must revoke the attestation promptly if terms, quota, billing state, or account configuration changes. No quota introspection endpoint or atomic cross-process quota reservation exists in this increment. The gateway therefore denies every cloud call with `CLOUD_QUOTA_LEDGER_UNAVAILABLE` before HTTP transmission, even when the evidence is otherwise valid. A reviewer must not attest a quota that cannot be monitored and safely bounded; a durable quota ledger is a prerequisite to any future activation.

Pricing and free-tier terms change. Official starting points for re-verification: [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing), [Groq documentation](https://console.groq.com/docs), [OpenRouter models](https://openrouter.ai/models). No prices or free eligibility are asserted here.

## 4. Privacy and prompt policy

1. Use cloud only for explicitly authorized `PUBLIC` content. `INTERNAL`, `CONFIDENTIAL`, `RESTRICTED`, `HIGHLY_RESTRICTED`, unknown classification, credentials, authentication tokens, private keys, or sensitive records must stay local or be denied.
2. Do not paste personal, financial, health, employment, legal, identity, tenant-private, customer, or non-public operational records into a prompt. Data labels and access control must be established before HIVE builds the prompt; do not relabel data to make cloud routing pass.
3. The credential detector catches common key/token/private-key patterns, but it cannot recognize every credential or infer privacy from arbitrary prose. It is defense in depth only.
4. Treat model output as untrusted advice. These providers receive no tool authority, autonomous execution, approval rights, or write capability. A human remains responsible for decisions.
5. Provider data handling, residency, retention, training use and deletion terms must be reviewed and recorded for the specific account before use. Current adapter metadata reports provider region as unknown.

## 5. Routing, quota and failure behavior

The existing registry-selected route remains authoritative. No adapter selects a model, and this increment adds no failover route. HIVE denies disabled providers, unapproved/inactive registry entries, model-name mismatch, policy denial, kill-switch hit, or classification violation before `run()`. The runtime itself repeats the public-data limit.

A cloud response is never retried. `429` stops as `CLOUD_QUOTA_OR_RATE_LIMIT_EXHAUSTED`; `402` stops as `CLOUD_BILLING_REQUIRED_OR_PAID_ROUTE_REFUSED`; 401/403, 5xx, timeouts, oversized/invalid output, missing usage and network failures are sanitized and fail closed. No paid fallback, auto-upgrade or provider substitution occurs. Error response bodies are not returned or logged by the adapter. Application-side rate/quota introspection and durable atomic usage reservation are not implemented. Accordingly, HIVE returns `CLOUD_QUOTA_LEDGER_UNAVAILABLE` before any provider HTTP call; operators must not claim cloud inference is usable or authorized.

## 6. HIVE specialist profile inventory

The adapters are shared infrastructure, not specialist agents. They create no profiles or authorities. The twelve registered specialist profiles and their bounded capability decisions remain inventoried in [NOELIA Twelve-Agent Workforce Audit](./NOELIA_TWELVE_AGENT_WORKFORCE_AUDIT.md) and [NOELIA Free-Agent Integration Register](./NOELIA_FREE_AGENT_INTEGRATION_REGISTER.md). HIVE continues capability-aware routing to those existing profiles; provider choice does not grant a profile new tools, memory, autonomy, or approval. This work is not evidence that all twelve profiles executed, or that twelve autonomous agents exist.

## 7. Verification evidence and limitations

Automated tests use injected HTTP doubles only. They prove request construction, transport normalization, no-call privacy/configuration denials, 429/402/5xx behavior, secret/error suppression and absence of retries; they are **mock tests**, not provider connectivity or live inference. The all-cloud-disabled HIVE regression verifies the default deterministic adapter set. No API keys, provider calls, billing settings, production secrets, deployment, database writes, model downloads, or spend were used for these tests.

Before any future non-production inference, require an approved model/provider registry state, valid current attestation, reviewed privacy/residency terms, provider-side billing lockout and quota controls, server-side secret, kill switch, and an operator observing the first call. Current implementation status is `CONFIGURED` at most, never `CONNECTED`/`VERIFIED` absent a real round-trip.

## 8. Disable / rollback

Immediate disable: set all four flags (`NOELIA_CLOUD_ENABLED` and the three provider flags) to `false`, and set both `BEYU_ALLOW_REMOTE_AI_INFERENCE` and `BEYU_ALLOW_FREE_HOSTED_AI` to `false`; remove the relevant server-side keys from the secret manager and revoke them at their provider accounts. Confirm the HIVE runtime lists only its non-cloud adapters. Existing kill switches can also disable the selected provider/model. Do not use this implementation to modify account billing or production secrets.

Code rollback is an ordinary reviewed revert of the cloud adapter, gateway mount/gate, zero-cost evidence validator, tests and this document. There is no migration or durable application data introduced by this increment. No merge or deployment is part of this work.
