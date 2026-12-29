# Committed credential-literal scan repair

**Status:** narrow false-positive correction implemented and locally verified; remote Actions rerun awaits PR update.  
**Affected workflow:** `.github/workflows/ci.yml` — **Committed secret scan** job, step “Scan recent history for added credential literals”.  
**Original run:** [47763981593](https://github.com/yumvalila-bot/BEYU-OS-1.0/actions/runs/47763981593), job `146480870696`.

## Finding and cause

The reported commit `eab3e3734859a7d37a7b06d3ed46c1d0df121230` added Cloud configuration constants to `src/lib/noelia/ollama-config.ts`; the synthetic PR merge commit `64f265f9bbab6bb88860861cbce3de795a3703c0` has parents `7febb5ac90a30aead3c8dc0a83ae66ba29284e9c` and `eab3e3734859a7d37a7b06d3ed46c1d0df121230`.

The history scanner's broad assignment pattern treated these source forms alike:

- a configuration constant `ENV_*_API_KEY` assigned the *name* of an environment variable; and
- an application `API_KEY`/`PASSWORD` variable assigned a literal value.

The former are identifiers used to read server-side environment settings, not secret material. The regex matched the credential-like identifier on the left and reported the safe uppercase environment-variable name on the right. The same distinction also mattered for the tracked-source scanner, so both narrowly targeted scanners now share the structural rule. No evidence in the two reported revisions indicates an actual credential in those declarations. The separate high-confidence committed-tree and recent-history checks passed in the original run, and the local secret scan reports no literal credentials. No real credential was found or printed by this investigation.

The merge commit is not the defect: `64f265f` is a two-parent merge, and `git log -m` intentionally checks each parent comparison. This can report the same topic-branch addition under both the original commit and its merge commit. The traversal was retained; merge-only additions are covered by a regression test. The scanner also uses `--no-renames`, so a rename is inspected as deleted old content plus added new-path content rather than skipped.

## Change

Both `scripts/ci/scan-history-literals.mjs` and `scripts/ci/scan-credential-literals.mjs` now recognize only a narrow structural case as metadata: an `ENV_`-prefixed credential-named constant assigned a syntactically valid uppercase environment-variable name. Direct `API_KEY`/`PASSWORD` assignments, values with token punctuation, and unrelated identifiers remain detections. A small exact set of documentation placeholders (`CHANGE_ME`, `REPLACE_ME`, `YOUR_API_KEY`, `YOUR_PASSWORD`) is accepted; near-matches and labels such as “ephemeral” are not exempt. Existing exact-line, path-pinned synthetic-fixture handling remains unchanged.

No file-wide exclusion, API-key-name blanket suppression, workflow weakening, or high-confidence pattern change was made. The independently passing high-confidence token scans remain enabled.

## Regression coverage

`tests/ci/secret-scan-redaction.test.mjs` covers both current-tree and history scanners. Added cases verify:

- environment-variable-name constants and references to `process.env` are accepted;
- empty values and only the documented exact placeholders are accepted;
- an actual token-shaped value assigned to an `ENV_*_API_KEY` constant is still detected;
- real-looking API-key/password literals, hardcoded quoted bearer headers, comments, and literals embedded in a larger string remain detected;
- a credential introduced only by merge conflict resolution is detected;
- a rename cannot hide an added credential;
- diagnostic output does not disclose the synthetic test value.

## Verification recorded

- `node --test tests/ci/secret-scan-redaction.test.mjs` — **46/46 passed** for the original history-scanner repair at PR head `f9602b8`; the current head adds two independent-scanner regressions (see follow-up below).
- `node scripts/ci/scan-credential-literals.mjs` — **passed** (1,686 tracked source files in the original repair workspace).
- `node scripts/ci/scan-history-literals.mjs` — **passed** (200 recent commits in the current workspace refs).
- Reproduced the original PR merge checkout in a detached temporary worktree at `64f265f9bbab6bb88860861cbce3de795a3703c0`, running the updated scanner against that Git history — **passed**, no findings across 200 commits.
- At this original repair checkpoint, `npm run scan:secrets` reported three `api-key-assignment` findings in later-added provider metadata because its property name implied the values were credential material. Follow-up verification below establishes that these were environment-variable names, and resolves the ambiguity in the source without changing or exempting the scanner.
- Existing workflow “Credential literal scan” grep command — **passed** on the working tree.
- `git diff --check` — **passed**.
- Original Actions run metadata shows high-confidence tree scan, high-confidence bounded history scan, scanner diagnostic tests, root PostgreSQL security gate, and DB-free P3 governance job passed; step 6 failed. The exact downloaded step log could not be retrieved in this environment (Actions log endpoint returned EOF), so its raw failure text is unavailable. The local reproduction identifies the same scanner finding and the corrected PR-merge-history scan is clean.

## Independent scanner follow-up at PR head `4573ca2`

The three `scan:secrets` findings were false positives from a misleading metadata property: each string is the *name* of an environment variable, never an API-key value. Renamed only that field from `apiKey` to `apiKeyEnv` in `CLOUD_PROVIDER_ENV`; provider behavior and lookup paths are unchanged. The heuristic scanner and its pattern were not weakened or allowlisted.

- `node --test tests/ci/secret-scan-redaction.test.mjs` — **48/48 passed**, including two regression cases: an `apiKeyEnv` reference is accepted; a literal in `apiKey` is still rejected and its value is not printed.
- `npm run scan:secrets` — **PASS**, clean across **3,134 tracked files**.
- The change is on the working tree for continuation commit; recorded checks above are local, not yet CI on that continuation SHA.

## Limits

The scanner is heuristic, not a guarantee that all credentials are recognizable. Historical scanning remains bounded to the latest 200 commits by design. The original failed-step log was not retrievable. The remote CI job has not yet rerun with these edits; do not represent its status as green until the updated PR commit runs the workflow. No history rewriting or credential rotation was warranted by the evidence found here.
