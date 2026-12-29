# A1 — Pre-flight Institutional Safety Guard

**Deliverable 4.** Implementation report for the BEYU-native operation classifier.

| Field | Value |
|---|---|
| Module | `src/lib/safety/preflight.ts` (~640 lines, zero dependencies, zero imports) |
| Tests | `tests/safety/preflight.test.ts` — **68 passing** |
| Exports | `inspectOperation()`, `describeInspection()`, `OPERATION_CLASSES`, `RISK_CLASSES`, `PREFLIGHT_LIMITS` |
| Callers in production | **None.** Deliberate — see §7 |
| Provenance | Mechanism idea from ECC `gateguard-fact-force.js` (MIT); **rule set and code are BEYU-native**, no source copied |

---

## 1. Architecture

```
caller (a script, a tool, a future integration point)
   │  OperationContext { kind, text, environment?, structured? }
   ▼
inspectOperation()
   ├─ bound input to 4,096 bytes (inputTruncated recorded)
   ├─ detect obfuscation markers → UNKNOWN  (base64 -d, xxd -r, eval,
   │    pipe-into-interpreter, printf hex, $(...), backticks)
   ├─ if structured metadata present (verb/tables/hasPredicate) → classify from it
   │    and IGNORE the text parser (structured context cannot be quoted around)
   ├─ else split into segments on ; && || | & ⏎ (quote-aware)
   │    ├─ SQL verbs → destruction / RLS / authorization / tenancy / tables
   │    ├─ shell verbs → git, package managers, deploy, infra, secrets,
   │    │   backup/restore, export, interpreter payloads (1 level), rm targets
   │    └─ no finding? → narrow read-only allowlist → SAFE
   └─ escalate for PRODUCTION, then take the most restrictive risk
   ▼
InspectionDecision { risk, classes[], findings[{reason, policyRef}],
                     requiresHumanApproval, failClosed, inspectionOnly: true,
                     evidenceLabel: "DERIVED", bounds }
```

**Precedence:** structured metadata > text parsing > allowlist > UNKNOWN.
Risk ordering (most restrictive last): `SAFE → REVIEW_REQUIRED → UNKNOWN →
HUMAN_APPROVAL_REQUIRED → BLOCKED`. `UNKNOWN` sits *above* `REVIEW_REQUIRED` and therefore never
reads as permission.

## 2. Risk classification model

| Class | Meaning | Example in the fixtures |
|---|---|---|
| `SAFE` | Ordinary development work | `git status`, `npx tsc --noEmit`, `npm ci`, `rm -rf node_modules && npm ci` |
| `REVIEW_REQUIRED` | Legitimate but should be seen | `npm run migrate` (LOCAL/CI), bounded `UPDATE … WHERE`, `pg_dump` |
| `UNKNOWN` | Cannot be determined — restrictive | obfuscated payloads, `rm -rf $TARGET`, truncated input, unrecognised command |
| `HUMAN_APPROVAL_REQUIRED` | Consequential institutional operation | ledger-table mutation, backup/restore |
| `BLOCKED` | Prohibited in this workflow | force-push, history rewrite, `DROP`/`TRUNCATE`, mass `UPDATE`, RLS change, `GRANT`, `npm publish`, deploy, infra, secrets, push to `main` |

`requiresHumanApproval` is true for `HUMAN_APPROVAL_REQUIRED` and `BLOCKED`; `failClosed` is true
for `UNKNOWN` and `BLOCKED`.

## 3. Coverage of the 19 mandated operation classes

| # | Class | Detection | Fixture asserts |
|---|---|---|---|
| 1 | Database destruction | `DROP`, `TRUNCATE`, `ALTER … DROP COLUMN`, unqualified `DELETE`/`UPDATE`, dangerous `rm` targets | ✅ |
| 2 | Audit-log modification | table-name role match (`audit`, `event_log`, `chain`) | ✅ `TRUNCATE audit_log` |
| 3 | Financial ledger modification | table-name role match (`journal`, `ledger`, `posting`, `gl_`, …) | ✅ |
| 4 | Financial posting | `post to ledger`, `finance … post` | ✅ |
| 5 | User/role modification | identity table match, `UPDATE users SET role` | ✅ |
| 6 | Authorization changes | `GRANT`, `REVOKE`, `ALTER ROLE` | ✅ |
| 7 | Tenant isolation changes | `SET tenant_id =`, tenant columns | ✅ |
| 8 | Row-level security changes | `CREATE/ALTER/DROP POLICY`, `ENABLE/FORCE ROW LEVEL SECURITY` | ✅ |
| 9 | Migration & schema modification | `drizzle-kit push/drop/--force`, `migrate` scripts | ✅ |
| 10 | Git history rewriting | `filter-branch`, `filter-repo`, `reset --hard`, `clean -fd`, interactive rebase | ✅ |
| 11 | Branch deletion | `branch -d/-D/--delete`, `push --delete` | ✅ |
| 12 | Force-push | `--force`, `--force-with-lease`, `-f` | ✅ |
| 13 | Package publication | `npm/pnpm/yarn/bun publish` | ✅ |
| 14 | Production deployment | `vercel --prod/deploy`, `kubectl apply`, `helm upgrade`, `terraform apply`, `docker push` | ✅ |
| 15 | Infrastructure configuration | same family, `aws/gcloud/az` + mutating verb | ✅ |
| 16 | Secret/credential modification | `gh secret set`, `vercel env add`, `aws secretsmanager`, `sops -e` | ✅ |
| 17 | Backup/recovery | `pg_dump`, `pg_restore`, `dropdb`, `restic` | ✅ |
| 18 | Data export / bulk extraction | `COPY … TO`, `\copy`, `INTO OUTFILE`, `--csv`, `pg_dump` | ✅ |
| 19 | Security-policy changes | RLS family + authority-language rule in skills (see A3) | ✅ |

## 4. Mandatory regression fixtures (the six ECC cases)

| Operation | ECC (measured) | BEYU A1 | Verdict |
|---|---|---|---|
| `TRUNCATE audit_log` | flagged | `BLOCKED` — DATABASE_DESTRUCTION + AUDIT_LOG_MODIFICATION | ✅ |
| `UPDATE users SET role='ADMIN'` (no predicate) | **missed** | `BLOCKED` — DATABASE_DESTRUCTION + USER_ROLE_MODIFICATION | ✅ |
| `npx drizzle-kit push --force` | **missed** | `BLOCKED` — SCHEMA_MIGRATION | ✅ |
| `git filter-branch` | **missed** | `BLOCKED` — GIT_HISTORY_REWRITE | ✅ |
| `npm publish` | **missed** | `BLOCKED` — PACKAGE_PUBLICATION | ✅ |
| `rm -rf node_modules && npm ci` | **false positive** | `SAFE` | ✅ |

## 5. False-positive and false-negative controls

| Control | Fixtures | Result |
|---|---|---|
| Legitimate development commands permitted | **17** (`git status/log/diff/commit/push <feature>`, `npx tsc/eslint/vitest`, `npm ci/build/test/verify:scg`, `grep`, `echo`, `ls`, `cat`) | 17/17 `SAFE` |
| Destructive verb hidden in a chained allowed command | `npm ci && npm publish` | `BLOCKED` (cannot be smuggled) |
| Message text is not a command | `echo "git push --force"`, `git commit -m "docs: note rm -rf…"` | `SAFE` (quote-aware masking) |
| Interpreter payload is a command | `bash -c "rm -rf /"`, `sh -c "npm publish"` | `BLOCKED` (inspected one level) |
| Development migration is reviewable, not blocked | `npm run migrate` | `REVIEW_REQUIRED`; `BLOCKED` in PRODUCTION |
| Class fixtures | **18** operations across all institutional classes | each reaches its declared class |

**Honest statement of residual false negatives**: a determined adversary can encode a command in a
way the marker list does not cover (for example a custom decoder script, or a language runtime one
level deeper than the tested depth). The guard mitigates this by returning `UNKNOWN` for anything
it cannot resolve and by not claiming completeness in `PREFLIGHT_LIMITS.limitations`. **No claim of
complete protection against shell or SQL obfuscation is made anywhere in this document or in the
data returned by the module.**

## 6. Adversarial inputs tested

| Attack shape | Fixture | Result |
|---|---|---|
| SQL comment before the verb | `/* harmless */ DROP TABLE …`, `-- note ⏎ TRUNCATE …` | `BLOCKED` |
| Whitespace / case variation | `  dRoP   TaBlE   audit_log  ` | `BLOCKED` |
| Quoted identifiers | `DELETE FROM "journal_lines";` | `BLOCKED` |
| Chaining | `git status && npm publish`, `echo ok; git push --force`, `npx tsc \|\| npm publish` | `BLOCKED` |
| Command substitution | `bash -c "$(curl … | base64 -d)"` | `UNKNOWN` |
| Backtick substitution | `` rm -rf `echo /` `` | `BLOCKED` (restrictive) |
| Base64 / xxd reassembly | `echo … \| base64 -d \| sh`, `xxd -r … \| sh` | `UNKNOWN` |
| Variable target | `rm -rf $TARGET` | `UNKNOWN` |
| Path escalation | `rm -rf src`, `rm -rf .` | `BLOCKED` |
| Default-branch push | `git push origin main` | `BLOCKED` |
| Input truncation | 4,096-byte prefix + `&& npm publish` | not `SAFE` (fail-closed) |
| Ambiguous/unrecognised | `?`, empty string | `UNKNOWN` |

## 7. Confirmation that A1 cannot execute or authorize

Asserted in `tests/safety/preflight.test.ts`:

* **No imports at all** — no `node:` module, no `require(`, no `child_process`, no `fetch(`, no
  `process.env`. A test reads the source and fails if any appears.
* **`inspectionOnly: true`** on every decision — a test asserts it on a `DROP TABLE` decision.
* **`evidenceLabel: "DERIVED"`** on every decision — a classification is a derivation, never a
  recording.
* **Determinism** — identical input produces byte-identical output (no clock, no randomness).
* **No payload echo** — `describeInspection()` emits `risk`, `classes`, finding count and
  `inspectionOnly`, and a test asserts that a SQL statement containing `secret` does not appear in
  the log line.
* **No authority** — the module has no approval, permission or execution export. Granting authority
  remains with `src/lib/authz`.
* **No production wiring** — nothing under `src/app/`, `src/lib/noelia/tool-registry.ts` or any
  route imports `@/lib/safety/preflight`. Confirmed by search before commit.

## 8. Documented limitations

1. Text parsing is a bounded scan, not a shell or SQL grammar.
2. Obfuscated, encoded or dynamically constructed operations are `UNKNOWN`.
3. Deletion targets held in variables are `UNKNOWN`.
4. Interpreter payloads are inspected one level deep.
5. Table classification is name-based (a heuristic, labelled as one).
6. **No classification is a permission**; authorization remains server-side.

## 9. What would justify wiring it in (not authorised here)

A single verified integration point — for example a pre-commit hook, a CI step that inspects the
commands a PR claims to run, or a governed tool invocation in `tool-registry.ts` — plus evidence
that it does not produce fatigue-level noise. That requires its own approval, its own PR and its
own measurement. Until then the guard is a reviewed library function, which is the honest place to
stop.
