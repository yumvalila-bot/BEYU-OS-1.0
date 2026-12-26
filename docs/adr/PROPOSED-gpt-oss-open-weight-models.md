# ADR (PROPOSED): OpenAI open-weight models in NOELIA's local Ollama path

**Status:** PROPOSED, not yet decided. **Decided by:** pending.
**Proposed:** 2026-12-22.
Not recorded in `platform.architecture_decisions`: numbering and acceptance
belong to the architecture owner.

## Context

OpenAI publishes open-weight `gpt-oss` (20b, 120b) and `gpt-oss-safeguard`
(20b, 120b) models under Apache-2.0. NOELIA already has a governed, opt-in
Ollama adapter. Two facts make "point it at gpt-oss" unsafe as it stood:

1. A local Ollama daemon forwards `-cloud`/`:cloud` tags to ollama.com, so a
   loopback endpoint alone does not mean local, zero-cost inference.
2. The adapter sent the configured tag while the gateway attributed output to
   the routed registry model, without checking that they were the same.

## Decision

* Serve both families through the existing Ollama adapter. No OpenAI API, no
  new dependency, no second provider framework.
* Refuse cloud tags on non-cloud endpoints; discard any response that reports a
  remote origin; confirm a gpt-oss tag is a local artifact before its first
  prompt.
* Require the registry `model` to equal the Ollama tag (configured and
  reported), for every Ollama model.
* Never read, return or store reasoning traces.
* Mount `gpt-oss-safeguard` as a separate classifier-only provider, routed only
  by the explicit capability `safety-classification`. Its verdict is advisory
  and can only withhold. It is **not** wired into any answer path.

## Consequences

* A deployment whose registry `model` differs from its Ollama tag now fails
  closed (`GOVERNED_MODEL_BINDING_MISMATCH`).
* Running these models needs about 16 GB (20b) or 80 GB (120b) of GPU or
  unified memory.
* Behaviour with a real gpt-oss model is unverified.
* Every configured model, not only gpt-oss, is checked with `POST /api/show`
  before a prompt is sent. A cloud model copied to a local name is refused.
  This depends on the daemon reporting its remote origin; `OLLAMA_NO_CLOUD=1`
  on the daemon stays as defence in depth.
* Each request costs one extra `/api/show` call, and the verdict is not cached
  across requests because adapters are built per request.

## Alternatives

* A separate provider class for gpt-oss: rejected, it duplicates the governed
  HTTP, timeout, size and classification controls.
* OpenAI's hosted API: rejected, it is paid and external.
* Using the general gpt-oss model as the classifier: rejected, it is not
  trained for policy classification and would blur generation and control.

## Security analysis

The new outbound call is `POST /api/show` (model name only) to the already
validated endpoint. Model output, including verdicts and rationales, stays
untrusted data and grants no authority. The classifier enforces
`ai:noelia.query`, clearance and tenant scope, then routing, zero-cost, kill
switch, classification and binding gates.

## Compliance analysis

Weights are Apache-2.0 and subject to the gpt-oss usage policy (applicable
law). Registration still requires provenance, artifact digest, licence and
evaluation evidence. Inference is local (`LOCAL_FREE`).

## Rollback plan

Unset `NOELIA_OLLAMA_SAFEGUARD_MODEL` and select another model; no migration or
data change is involved. Reverting the code restores the previous adapter and
removes the binding check.

## Decisions still owned by people

* Approving and owning a safety policy, and whether to wire the classifier
  into any path (with verdict evidence).
* Registering, evaluating and approving any gpt-oss model.
* Providing hardware able to run it.
