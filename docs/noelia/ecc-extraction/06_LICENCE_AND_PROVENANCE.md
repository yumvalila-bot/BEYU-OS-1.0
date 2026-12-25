# Licence and Provenance Register

**Deliverable 7.** Upstream attribution, what was copied (nothing), what was reimplemented, and how
a reviewer can verify that claim.

---

## 1. Upstream facts (`RECORDED`)

| Field | Value | How verified |
|---|---|---|
| Repository | `affaan-m/ECC` | `GET /repos/affaan-m/ECC` |
| Licence | **MIT** | repository metadata + `LICENSE` |
| Copyright holder | © 2026 Affaan Mustafa | `LICENSE` |
| Commit examined | `88e768f5966094ce7ee163d205ce61c0a566ae31` | `GET /repos/affaan-m/ECC/commits/main` |
| Commit date | 2026-12-23T12:51:01Z | same |
| Default branch | `main` | same |
| Size at clone | 69,248 KB, 5,268 blobs | `git/trees/main?recursive=1` |
| Published package | `ecc-universal@2.2.3` | `registry.npmjs.org/ecc-universal` |
| Companion package | `ecc-agentshield@1.6.0` (MIT) | `registry.npmjs.org/ecc-agentshield` |
| Re-verified | 2026-12-24 (this session) — **same commit, same version** | `gh api` |

### MIT obligations, and why none are triggered

MIT requires the copyright notice and permission notice to accompany "copies or substantial
portions of the Software". **No ECC source file was copied, in whole or in part**, so no notice is
required. The attribution in `src/lib/safety/preflight.ts` is therefore voluntary and exists so a
reviewer can see where the *idea* came from:

```
 * `scripts/hooks/gateguard-fact-force.js` (MIT, © 2026 Affaan Mustafa). No ECC
 * source code was copied — the rule set below is BEYU-native.
```

If a future change does copy ECC code, that change must add the MIT notice and be reviewed as a
licensing event.

## 2. Provenance of idea → implementation

| Idea-level source (ECC, MIT) | BEYU artefact | Relationship |
|---|---|---|
| `scripts/hooks/gateguard-fact-force.js`, `block-destructive-ops.js` | `src/lib/safety/preflight.ts` | **Mechanism re-implemented.** ECC inspects argv of a hook payload with a regex list; BEYU inspects an `OperationContext`, with its own 19 classes, its own risk ladder, structured-metadata precedence, quote-aware segmentation and a fail-closed UNKNOWN. No expression, identifier, constant or comment was reused |
| `skills/agent-eval` (YAML task + executable judge CLI), `agents/agent-evaluator.md` | `src/lib/noelia/benchmark/task-bench.ts` | **Shape informed.** The idea "a task declares an executable judge, not a rubric" is reused; the catalogue, metrics, scoring, respondents and judges are BEYU's and call BEYU modules |
| `scripts/ci/validate-{skills,agents,commands}.js`, `check-spec-freshness.js` | `src/lib/noelia/cognitive/skill-registry-gate.ts`, `scripts/verify-skill-registry.ts` | **Validation category reused**, implementation independent. The rules are derived from `assertSkillRegistryIntegrity()` in the existing BEYU catalogue, not from ECC's validators |

## 3. Verification that nothing was copied

| Check | Command | Result |
|---|---|---|
| No ECC-identifying tokens | `grep -rniE "gateguard\|homunculus\|instinct\|ecc2\|ecc-universal\|agentshield\|\.claude\|\.mcp\.json"` over all 8 new files | **1 hit**, and it is the voluntary attribution comment above |
| No ECC imports/paths | same grep family over new files | none |
| No new dependency | `git diff 92cea2c HEAD -- package-lock.json` | **0 lines** |
| `package.json` delta | `git diff 92cea2c HEAD -- package.json` | **+3 script lines** (`verify:skills`, `eval:agent`; `eval:retrieval` pre-existing) |
| No harness surface added | `.mcp.json`, `.claude/`, `.codex/`, `.cursor/`, `.agents/` | **still absent** |

Total new code: **2,683 lines** across 8 files (implementation + tests + scripts).

## 4. Packages examined and refused

| Package | Version | Licence | Cost class | Decision |
|---|---|---|---|---|
| `ecc-universal` | 2.2.3 | MIT | FREE (install) / PAID (its models) | **Refused** — installs the hook layer, workforce and memory store |
| `ecc-agentshield` | 1.6.0 | MIT | FREE | **Refused** — no target surface; 7 transitive deps incl. `@anthropic-ai/sdk` |
| `chrome-devtools-mcp` | 1.15.0 | Apache-2.0 | FREE | **Refused** — MCP surface; new execution path |
| `@anthropic-ai/sdk` | — | MIT | PAID at use | **Refused** — commercial provider dependency |

## 5. Licence inventory of the surrounding ecosystem (from the audit, unchanged)

Kept for completeness because the programme reviewed these as candidate dependencies and admitted
none of them.

| Licence | Projects |
|---|---|
| MIT | ECC, ecc-agentshield, PyPortfolioOpt, ollama, docling, simpy, promptfoo, dspy, faster-whisper, silero-vad |
| Apache-2.0 | or-tools, graphiti, age, PaddleOCR, tesseract, statsforecast, mlflow, otel-collector, powersync-service, Cesium, kokoro, opencv, sam2, opa |
| BSD-3-Clause | scipy, scikit-learn |
| BSD-2-Clause | pyod |
| NOASSERTION (unclear) | z3, networkx, pgvector, pymc, ragas, hindsight |
| GPL-3.0 | ComfyUI — **rejected** (copyleft incompatible with the intended distribution) |

**Dependencies added by this work: zero.** Every artefact runs on the dependencies the repository
already had (TypeScript, tsx, vitest, eslint).

## 6. Cost posture

| Item | Class | Note |
|---|---|---|
| A1, A2, A3 at rest and in CI | `LOCAL_FREE` | No network, no credentials, no provider |
| A live-model benchmark arm | `PAID`/`UNKNOWN` | Not run, not configured, not authorised |
| ECC runtime | `FREE` to install, `PAID` in practice | Its default model is `claude-opus-4-6` |

**Zero paid software ≠ zero total cost.** The engineering time to build, test and maintain these
three capabilities is real, and the CI minutes for the new gate are real. Neither is a subscription,
and neither is concealed here.
