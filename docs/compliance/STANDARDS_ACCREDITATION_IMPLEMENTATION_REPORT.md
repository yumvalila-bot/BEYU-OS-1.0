# BEYU OS — Standards & Accreditation Implementation Report
### Sections 12–15 (companion to PART XVII framework)

**Date:** 2026-12-02 · **Branch:** `arena/60ce39c8-beyu-os-1-0` · **Scope:** PART XVII/XVIII compliance extension

---

## 12. Standards Catalogue & Legal-Force Classification

**Delivered**

- 28-row authoritative catalogue (`standards_catalogue`) seeded by migration `0087` and mirrored compiled (`src/lib/standards/catalogue.ts`); parity enforced by test.
- 10 source classes + 8 legal-force classifications as closed vocabularies (database CHECK, drizzle consts, integrity tests).
- `standards_crosswalk` (12 rows) + `STANDARDS_CROSSWALK` compiled mirror; every row marked verify; child-employment statutory floor row present.
- `standards_change_monitor` watch register (edition transitions for ISO/NABH/WHO, verified 2026-12-02 where published; unverified items flagged for re-verification).
- Runtime privilege classifications: catalogue read-only global; the three instance registers NO_DELETE.
- Seed wiring: `src/db/seed.ts` re-seeds the 28 rows idempotently (migration remains authoritative).

**Honest verification posture (2026-12-02)**

- VERIFIED (official source read/queried 2026-12-02): the four WHO rows, ISO 9001:2026 (iso.org news 2026-09-16), ISO 14001:2026 (iso.org news 2026-04-15), ISO 37301:2021 (stage 90.93 confirmed 2026-08-03), ISO 7101:2023 (stage 60.60), NABH-HOSP-6E (official 6th Edition PDF). Remaining ISO rows: PARTIALLY_VERIFIED (27001, 22301, 45001, 55001, 42001, 27701, 22000, 37001, 19011) or NOT_VERIFIED (31000, 26000, 50001, 37002, 45003, 20400, 41001, 13485, 35001) — none may be relied on for certification decisions.
- ISO 9001:2026 and ISO 14001:2026 (2026 editions) and ISO 37001:2025 are recorded as published with reported transition dates; none may be treated as effective until edition text is sighted through official ISO channels.
- No ISO/NABH copyrighted text is reproduced; no element-level NABH text exists in-repo.

**Known gaps / follow-ups**

1. Direct confirmation of every ISO row against iso.org (catalogue stage + edition text) by the appointed verifier; update `verification_status`/`verified_at` accordingly.
2. NABH official 6th Edition PDF ingestion through the governed import path before any objective-element assessment is possible.
3. Legal sign-off register: no applicability determination is recorded for any Tanzanian instrument yet — that is intentionally a human act.
4. No facility is assessed; all dashboards show NOT_ASSESSED.

## 13. NABH Accreditation Framework

**Delivered**

- Migration 0087: NABH-HOSP-6E row VERIFIED 2026-12-02 (official 6th-Edition PDF read that day: effective 2025-01-01; operating HCO >50 sanctioned inpatient beds; whole organisation; ten chapters AAC/COP/MOM/PRE/IPC/PSQ/ROM/FMS/HRM/IMS; 639 OEs = 105 Core + 457 Commitment + 60 Achievement + 17 Excellence; ISBN 978-81-965264-9-8; ISQua EEA accredited).
- Migration 047 (Health): `health.healthcare_standards_profile` (facility scope), `health.nabh_assessment_events` (11-stage lifecycle with decision evidence enforcement; Hospital 6E requires sanctioned_beds > 50), `health.who_framework_adoptions`.
- `NABH_CHAPTERS_V6` + `NABH_V6_AGGREGATE` compiled mirrors; lifecycle `NABH_LIFECYCLE` (PART 52.5).
- Guards: eligibility scope check (>50 sanctioned inpatient beds, whole organisation; ≤50 → investigate SHCO/entry-level; unknown → cannot decide), accreditation claim guard (verified decision + certificate required), no automatic software advancement.
- HEALTH_OS frontend: **NABH screen rewritten** — fabricated "5th Edition / MET %" demo removed; replaced by verified 6th Edition structure, honest NOT ASSESSED states, lifecycle view, programmes register and the four-layer boundary banner.

**Facts the implementation encodes**

- NABH (QCI, India) is a voluntary Indian accreditation scheme — not Tanzanian law, licensing, registration or regulator.
- Hospital Accreditation Standards, 6th Edition (Jan 2025, effective 2025-01-01): only framework for new hospital applications; >50 sanctioned inpatient beds; whole-organisation scope.
- 5th Edition closed to new applicants; 5th-gen counts (651 OEs/102 Core) differ; NABH 6th file names must be quoted exactly.
- No BEYU facility is accredited; `assessedElements` = 0; accreditation requires independent NABH decision + verified certificate.

## 14. WHO Normative Frameworks

**Delivered**

- 4 WHO guidance rows in the catalogue (GPASP 2021–2030; IPC GAP/MF 2024–2030 WHA77(9); Medication Without Harm 2017; WASH GFA 2024–2030), all VERIFIED against WHO sources accessed 2026-12-02.
- `health.who_framework_adoptions` records adoption decisions; ADOPTED/PARTIALLY_ADOPTED require evidence reference + deciding authority + review date (CHECK enforced — refusal proven on live embedded PostgreSQL).
- Guard `whoIsNotTanzanianLaw`; RLS isolation; runtime privilege classification.
- Frontend Quality tab renders the adoption register as NOT_ASSESSED.

**Honest limits**

- No facility or enterprise has adopted any WHO framework yet; no adoption is claimed.
- WHO guidance is not Tanzanian law; any claimed legal force must be tied to a specific domestic instrument identified by Legal.
- IPC/WHO adoption requires clinical governance (IPC lead + medical staff) sign-off and a dated review.

## 15. Quality Metrics, Dashboards & Evidence

**Delivered**

- Exactly seven PART 57 metrics (QS-LEGAL-COMPLIANCE, QS-ISO-IMPLEMENTATION, QS-ISO-CERTIFICATION, QS-NABH-READINESS, QS-NABH-STATUS, QS-WHO-ADOPTION, QS-INTERNAL-POLICY); owners; units; no composite.
- 7 QS `metric_definitions` seeded by migration 0087 (owner, definition, unit, authority status = not self-executing).
- `qualityMetricsUnassessed()` sanctioned render state; `noCombinedQualityScore()` refuses aggregation; tested.
- HEALTH_OS **Quality, Standards & Accreditation** tab added (all nav roles) and **NABH Accreditation** screen rewritten honest; typecheck + production build clean.
- Root integrity: `scripts/migration/integrity.ts` PASSED (0087 registered in KNOWN_METADATA_DEBT for the hand-authored-no-snapshot gap, same policy as 0063–0086).

**Verification evidence**

| Gate | Result |
| --- | --- |
| Health live Supabase apply (2026-12-02) | All 47 migrations applied to project `ztulvqnvtxmiejnvdcit` via MCP `create_migration`; `public.beyu_migrations` 47/47 `APPLIED` (owner `health`, sector `HEALTH_OS`); DB-side fingerprint `f25d6834…` matches committed source byte-exactly; 119 health tables, 123 RLS-enabled (health+beyu_identity); noelia_tools 13 seeded; all data tables empty — nothing certified/accredited/assessed is claimed |
| `tsc --noEmit` (root, `--max-old-space-size=3584`) | PASS |
| `vitest run` targeted suites (standards, journal-head, privilege allowlist via integrity suite) | PASS (29 + 104) |
| `scripts/migration/integrity.ts` | PASS |
| Health backend migration round-trip (PGlite embedded PostgreSQL) | PASS (4/4) |
| Health 047 behaviour checks (5 rejected inserts, 3 allowed) | refuse-by-CHECK confirmed |
| Health frontend `tsc --noEmit` + `vite build` | PASS |
| Root `npm run build` | PASS (exit 0) with `NODE_OPTIONS=--max-old-space-size=3584`; default heap OOMs in Next's type-check phase (4 GB sandbox RAM, not a code fault) |
| Root full `vitest run` (6624 tests) | 3855 passed · 702 failed · 2036 skipped — **all 702 failures are pre-existing database-dependent integration tests** (`DATABASE_URL is required` / `ECONNREFUSED`) that cannot run in this sandbox; zero failures trace to this change (verified: no failing suite imports `src/lib/standards`, `src/db/schema/standards` or the new migration; the 29 new standards tests + 104 journal-head/allowlist-adjacent assertions all pass) |

**Open items before any external communication**

1. Root CI run of the full test suite (DB-backed integration tests) and the default-heap build on a machine with more RAM, confirming identical outcomes.
2. ISO/NABH sources re-verified on iso.org / nabh.co by the appointed verifier; verification statuses updated in seed + compiled mirror; test re-run.
3. Legal register population (TZ Mainland/Zanzibar applicability per instrument).
4. Facilities assessed; evidence recorded; then — and only then — the QS metrics move.
