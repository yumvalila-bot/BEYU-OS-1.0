/**
 * BIEG-FMT — versioned international master workbook generator
 * (mandate Part XIII: versioned international master workbook upgrade,
 * preserving the original baseline).
 *
 * HONESTY ENVELOPE — READ BEFORE USE.
 * ────────────────────────────────────
 * The canonical baseline workbook `BEYU_Enterprise_Master_Business_System_X10THINK.xlsx`
 * (131 sheets) is MISSING from this repository and from every reachable source
 * consulted during the BIEG-FMT audit (shallow history, working tree, git
 * objects). The mandate forbids overwriting a baseline without preserving it —
 * and there is nothing here to preserve. Therefore this generator does NOT
 * attempt to recreate the 131-sheet baseline and does NOT claim to be an
 * upgrade of a workbook it has never seen. It produces a NEW, explicitly
 * versioned workbook that contains ONLY the international-foundation sheets
 * built in this phase, plus a disclosure sheet and a register of what is still
 * owed to the baseline. When the real baseline is recovered, the two artefacts
 * must be merged under human review; the merge is recorded as remaining work.
 *
 * Every sheet it writes is marked with its status:
 *   LIVE        — populated from the database of record (seeded, reviewable),
 *   STRUCTURE   — the register layout and governance rules; no invented data,
 *   DISCLOSURE  — provenance and scope statements.
 *
 * Usage:
 *   DATABASE_URL=postgresql://… npx tsx scripts/workbook/generate-international-workbook.ts
 */
import { Client } from "pg";
import ExcelJS from "exceljs";
import { mkdirSync, existsSync, unlinkSync } from "node:fs";
import { dirname, join } from "node:path";

const OUT = join(
  "workbook",
  "BEYU_Enterprise_Master_Business_System_X10THINK_v2.0.0-BIEG-FMT.xlsx",
);

const VERSION = "v2.0.0-BIEG-FMT";
const GENERATED_AT = new Date().toISOString();

interface Header {
  header: string;
  key: string;
  width: number;
}

function sheetWithStatus(
  wb: ExcelJS.Workbook,
  name: string,
  status: string,
  note: string,
  headers: Header[],
): ExcelJS.Worksheet {
  const ws = wb.addWorksheet(name, {
    views: [{ state: "frozen", ySplit: 3 }],
  });
  ws.addRow([`STATUS: ${status}`]);
  ws.addRow([note]);
  ws.addRow(headers.map((h) => h.header));
  ws.getRow(3).font = { bold: true };
  ws.getRow(1).font = { bold: true, color: { argb: "FF8B0000" } };
  headers.forEach((h, i) => {
    ws.getColumn(i + 1).width = h.width;
  });
  return ws;
}

async function main(): Promise<void> {
  const dsn =
    process.env.BEYU_ADMIN_DATABASE_URL ?? process.env.DATABASE_URL ?? "";
  if (!dsn) throw new Error("DATABASE_URL is required");
  const client = new Client({ connectionString: dsn });
  await client.connect();

  const wb = new ExcelJS.Workbook();
  wb.creator = "BEYU OS — BIEG-FMT autonomous phase";
  wb.created = new Date();

  // ------------------------------------------------------------------
  // 00 — Disclosure sheet. The single most important sheet in the file.
  // ------------------------------------------------------------------
  const readme = wb.addWorksheet("00 README & DISCLOSURE");
  readme.getColumn(1).width = 32;
  readme.getColumn(2).width = 110;
  const rows: [string, string][] = [
    ["Workbook", `BEYU_Enterprise_Master_Business_System_X10THINK ${VERSION}`],
    ["Generated", GENERATED_AT],
    ["Generator", "scripts/workbook/generate-international-workbook.ts"],
    ["", ""],
    ["BASELINE STATUS", "MISSING — READ THIS FIRST"],
    [
      "What is missing",
      "BEYU_Enterprise_Master_Business_System_X10THINK.xlsx (131 sheets) is not present in the repository, its git history, or any reachable source. The audit could not open, read, copy or preserve it.",
    ],
    [
      "What this file is",
      "A NEW versioned workbook containing only the BIEG-FMT international governance and financial-control foundation. It is not a rebuild of the 131-sheet baseline and never claims to be. Nothing was overwritten because nothing existed to overwrite.",
    ],
    [
      "What this file is NOT",
      "It is not the enterprise master workbook, not an upgrade of a workbook nobody has seen, and not a statement that the 131-sheet structure is implemented. Sheets marked STRUCTURE contain register layouts and governance rules only.",
    ],
    [
      "Merge obligation",
      "When the real baseline is recovered, merge these sheets into it under human review, preserving every original sheet and formula, and issue the next version. That merge is OPEN remaining work.",
    ],
    ["", ""],
    ["NON-CLAIMS", ""],
    [
      "Compliance",
      "No sheet in this workbook asserts compliance, certification, or conformity with any standard. Framework rows describe applicability and traceability only; assessment and evidence remain human work.",
    ],
    [
      "Tax",
      "No tax rate, threshold, or filing date is invented here. The tax sheets carry rules whose rates must be sourced from verified authorities with recorded source references; Tanzania Mainland and Zanzibar are separate jurisdictions throughout.",
    ],
    [
      "Control conclusions",
      "IFRS 10 control is never derived from an ownership percentage. The control register has no percentage-conclusion column by design; ownership percentages appear only as evidence context.",
    ],
    [
      "Automation",
      "The automation registers define single-entry multi-register propagation with idempotency and approval gates. No deliverable in this workbook was generated autonomously into a destination register without its recorded gate.",
    ],
  ];
  for (const [k, v] of rows) readme.addRow([k, v]);
  readme.getRow(5).font = { bold: true, color: { argb: "FF8B0000" } };
  readme.getRow(12).font = { bold: true, color: { argb: "FF8B0000" } };

  // ------------------------------------------------------------------
  // 01 — Standards registry — LIVE from the seeded catalogue.
  // ------------------------------------------------------------------
  const standards = await client.query(
    `select code, source_class, issuing_organisation, official_title,
            coalesce(current_edition,'') as current_edition, jurisdiction_scope,
            coalesce(effective_from::text,'') as effective_from,
            verification_status, certifiable, applicability
     from standards_catalogue order by code`,
  );
  const wsStd = sheetWithStatus(
    wb,
    "01 Standards Registry",
    "LIVE — from standards_catalogue (seeds of migration 0089; verification levels are honest and never inflated)",
    "Every row carries publisher, edition, dates and a verification status. NOT_VERIFIED and PARTIALLY_VERIFIED rows exist deliberately: unverified metadata is labelled, never dressed up. Mandatory-reference flags are framework classification, not compliance claims.",
    [
      { header: "Code", key: "code", width: 18 },
      { header: "Source class", key: "source_class", width: 26 },
      { header: "Issuing organisation", key: "issuing", width: 34 },
      { header: "Official title", key: "title", width: 60 },
      { header: "Edition", key: "edition", width: 16 },
      { header: "Jurisdiction scope", key: "jur", width: 26 },
      { header: "Effective from", key: "eff", width: 14 },
      { header: "Verification status", key: "ver", width: 20 },
      { header: "Certifiable / applicability", key: "mand", width: 24 },
    ],
  );
  for (const r of standards.rows) {
    wsStd.addRow([r.code, r.source_class, r.issuing_organisation, r.official_title, r.current_edition, r.jurisdiction_scope, r.effective_from, r.verification_status, `${r.certifiable ? "certifiable" : "not certifiable"} / ${r.applicability}`]);
  }

  // ------------------------------------------------------------------
  // 02 — Applicability register — STRUCTURE.
  // ------------------------------------------------------------------
  sheetWithStatus(
    wb,
    "02 Applicability Register",
    "STRUCTURE — register layout; assessments are governed records (standards_applicability) with mandatory evidence and approver for APPLICABLE conclusions",
    "Applicability is jurisdiction × entity × activity specific. VOLUNTARY and LEGALLY_MANDATORY classifications are never blended. An APPLICABLE row without an evidence reference and an approver is structurally refused by the service and the database.",
    [
      { header: "Assessment ID", key: "id", width: 22 },
      { header: "Legal entity", key: "entity", width: 26 },
      { header: "Framework code", key: "fw", width: 18 },
      { header: "Country / subnational", key: "jur", width: 24 },
      { header: "Requirement classification", key: "rc", width: 26 },
      { header: "Applicability status", key: "as", width: 22 },
      { header: "Evidence reference", key: "ev", width: 26 },
      { header: "Decided by / approved by", key: "who", width: 28 },
      { header: "Effective from / to", key: "eff", width: 22 },
      { header: "Next review", key: "rev", width: 14 },
    ],
  );

  // ------------------------------------------------------------------
  // 03 — IFRS 10 control assessment register — STRUCTURE (no % column).
  // ------------------------------------------------------------------
  sheetWithStatus(
    wb,
    "03 IFRS10 Control Assess",
    "STRUCTURE — the three-element register; a control conclusion has NO percentage input column anywhere in this engine",
    "Control is assessed as (1) power over relevant activities, (2) exposure to variable returns, (3) ability to use power to affect returns — each with a documented evidence reference. Ownership percentages are evidence context only and never determine the conclusion. Reviewer and approver are required before any assessment supports a consolidation decision.",
    [
      { header: "Assessment ID", key: "id", width: 22 },
      { header: "Investor entity", key: "inv", width: 26 },
      { header: "Investee entity", key: "invee", width: 26 },
      { header: "Power over investee + evidence ref", key: "power", width: 38 },
      { header: "Exposure to variable returns + evidence ref", key: "ret", width: 38 },
      { header: "Ability to affect returns + evidence ref", key: "link", width: 38 },
      { header: "Derived / recorded conclusion", key: "concl", width: 26 },
      { header: "Status (DRAFT → APPROVED)", key: "st", width: 24 },
      { header: "Reviewer / approver", key: "who", width: 26 },
      { header: "Ownership context note (evidence only)", key: "own", width: 34 },
    ],
  );

  // ------------------------------------------------------------------
  // 04 — Consolidation scope register — STRUCTURE.
  // ------------------------------------------------------------------
  sheetWithStatus(
    wb,
    "04 Consolidation Scope",
    "STRUCTURE — scope decisions gate on APPROVED control assessments; the BEYU Foundation is separately assessed, never auto-consolidated",
    "FULL_LINE_BY_LINE treatment requires a referenced, approved control assessment. An entity with no approved assessment is never consolidated. Scope/intercompany mismatches stay visible as critical failures until resolved; results carry a reproducibility hash.",
    [
      { header: "Scope row ID", key: "id", width: 22 },
      { header: "Parent entity", key: "p", width: 26 },
      { header: "Investee entity", key: "i", width: 26 },
      { header: "Classification (subsidiary/associate/JV/JO)", key: "c", width: 34 },
      { header: "Treatment", key: "t", width: 24 },
      { header: "Control assessment reference", key: "ca", width: 26 },
      { header: "Effective from / to / loss-of-control date", key: "e", width: 30 },
      { header: "NCI % (allocation only) + measurement basis", key: "nci", width: 34 },
    ],
  );

  // ------------------------------------------------------------------
  // 05 — Group chart of accounts — LIVE (G1000–G5900 seeds).
  // ------------------------------------------------------------------
  const gcoa = await client.query(
    `select code, name, category, coalesce(ifrs_reference,'') as ifrs_reference
     from group_chart_of_accounts order by code`,
  );
  const wsCoa = sheetWithStatus(
    wb,
    "05 Group Chart of Accounts",
    "LIVE — from group_chart_of_accounts (G1000–G5900 seeds of migration 0091)",
    "The group CoA is the canonical mapping spine: local ledgers map INTO these codes via account_mappings before any FX translation, intercompany elimination, NCI computation or group reporting. Local ledgers are never edited to force a group mapping.",
    [
      { header: "Code", key: "code", width: 12 },
      { header: "Name", key: "name", width: 48 },
      { header: "Category", key: "cat", width: 18 },
      { header: "IFRS reference", key: "ifrs", width: 22 },
    ],
  );
  for (const r of gcoa.rows) wsCoa.addRow([r.code, r.name, r.category, r.ifrs_reference]);

  // ------------------------------------------------------------------
  // 06 — Tax knowledge library — STRUCTURE.
  // ------------------------------------------------------------------
  sheetWithStatus(
    wb,
    "06 Tax Knowledge",
    "STRUCTURE — source-backed, effective-dated rules; Tanzania Mainland and Zanzibar are separate jurisdictions; no rate is hardcoded without a source",
    "Every rule carries source_id → tax_knowledge_sources (URL, access date, verifier) and an effective window; expired or unverified rules are refused by the determination engine with the refusal recorded. No filing or payment is ever executed autonomously.",
    [
      { header: "Source ID", key: "s", width: 20 },
      { header: "Authority + jurisdiction (MAINLAND / ZANZIBAR)", key: "a", width: 36 },
      { header: "Source URL + access date + verifier", key: "u", width: 44 },
      { header: "Rule ID", key: "r", width: 20 },
      { header: "Tax type + transaction type", key: "tt", width: 26 },
      { header: "Effective from / to", key: "e", width: 22 },
      { header: "Rate / basis (BUT: sourced, never invented)", key: "rate", width: 32 },
      { header: "Approval status + approved by", key: "ap", width: 26 },
      { header: "Rule version", key: "v", width: 18 },
    ],
  );

  // ------------------------------------------------------------------
  // 07 — HCM & payroll chain — STRUCTURE.
  // ------------------------------------------------------------------
  sheetWithStatus(
    wb,
    "07 HCM Payroll Chain",
    "STRUCTURE — one Global Employee ID per person; multi-entity assignments; the payroll chain with enforced separation of duties",
    "Chain: PREPARATION → PREPARED → REVIEWED → HR_AUTHORIZED → FINANCE_AUTHORIZED → PAYABLE → PAID → REMITTED → GL_POSTED (REVERSE with reference). Preparer ≠ reviewer ≠ HR authorizer ≠ finance authorizer is enforced by database CHECKs. Net = gross − deductions is enforced per line. One ACTIVE PRIMARY_EMPLOYMENT per person; secondments and transfers are recorded state changes, never erasures.",
    [
      { header: "Global Employee ID", key: "g", width: 24 },
      { header: "Party ID (one per person)", key: "p", width: 24 },
      { header: "Assignments (entity, type, period)", key: "a", width: 40 },
      { header: "Payroll run + period", key: "pr", width: 26 },
      { header: "Prepared by / reviewed by", key: "s1", width: 28 },
      { header: "HR authorized by / finance authorized by", key: "s2", width: 30 },
      { header: "Statutory deduction determinations", key: "d", width: 34 },
      { header: "GL journal reference (posted only)", key: "gl", width: 26 },
      { header: "Reversal reference (REVERSED only)", key: "rv", width: 26 },
    ],
  );

  // ------------------------------------------------------------------
  // 08 — Automation register map — LIVE (RMAP seeds).
  // ------------------------------------------------------------------
  const maps = await client.query(
    `select id, sheet_name, sheet_group, canonical_table, owning_module, classification
     from register_mappings order by id`,
  );
  const wsMap = sheetWithStatus(
    wb,
    "08 Automation Register Map",
    "LIVE — from register_mappings (RMAP-INTL-001…039 seeds of migration 0093)",
    "Single-entry multi-register: one authorized event → mapped register writes, each keyed by an idempotency key so replay never duplicates. Mappings carry approval gates; a gated mapping without approvals delivers NOTHING and raises a reconciliation exception instead.",
    [
      { header: "Sheet code", key: "c", width: 18 },
      { header: "Sheet name", key: "n", width: 42 },
      { header: "Register / table", key: "t", width: 36 },
      { header: "Owning module", key: "m", width: 30 },
      { header: "Classification", key: "k", width: 26 },
    ],
  );
  for (const r of maps.rows) wsMap.addRow([r.id, r.sheet_name, r.canonical_table ?? "—", r.owning_module, r.classification]);

  // ------------------------------------------------------------------
  // 09 — Data dictionary — STRUCTURE.
  // ------------------------------------------------------------------
  sheetWithStatus(
    wb,
    "09 Data Dictionary",
    "STRUCTURE — canonical definitions with owner, steward, source of truth, classification and permitted destinations",
    "A field that is not in the dictionary is not canonical. Group reporting and KPIs consume only dictionary-defined fields; source of truth points at the system of record, never at a spreadsheet cell that a destination register can rewrite.",
    [
      { header: "Canonical ID", key: "id", width: 26 },
      { header: "Business meaning", key: "m", width: 50 },
      { header: "Data type", key: "t", width: 18 },
      { header: "Owner role / steward role", key: "o", width: 30 },
      { header: "Source of truth", key: "s", width: 38 },
      { header: "Classification", key: "c", width: 18 },
      { header: "Permitted destinations", key: "d", width: 34 },
    ],
  );

  // ------------------------------------------------------------------
  // 10 — KPI dictionary — STRUCTURE (implementations not built).
  // ------------------------------------------------------------------
  sheetWithStatus(
    wb,
    "10 KPI Dictionary",
    "STRUCTURE ONLY — KPI definitions require evidence-approved metric specifications; the KPI engine is NOT implemented in this phase",
    "Definition fields: KPI code, formula in dictionary terms, period basis, entity scope, owner, source of truth, approval reference. Any KPI whose formula references a field outside the data dictionary is not a group KPI. No KPI values are computed in this workbook.",
    [
      { header: "KPI code", key: "c", width: 16 },
      { header: "Name", key: "n", width: 30 },
      { header: "Formula (dictionary terms only)", key: "f", width: 48 },
      { header: "Period basis / entity scope", key: "p", width: 26 },
      { header: "Owner role", key: "o", width: 24 },
      { header: "Approval reference", key: "a", width: 24 },
    ],
  );

  // ------------------------------------------------------------------
  // 11 — Sheet register: what the 131-sheet baseline owes and what this
  //      version actually contributes.
  // ------------------------------------------------------------------
  const ws131 = sheetWithStatus(
    wb,
    "11 Sheet Register",
    "DISCLOSURE — the 131-sheet inventory cannot be reproduced without the baseline; only the BIEG-FMT contributions are itemised here",
    "Sheet statuses: NEW-IN-V2 (created by this version), PENDING_BASELINE (named in the automation register map; exists in the missing baseline or still to be built — cannot be verified). The full 131-sheet list must be regenerated from the recovered baseline, not from this file.",
    [
      { header: "Sheet code", key: "c", width: 18 },
      { header: "Sheet name", key: "n", width: 42 },
      { header: "Status", key: "s", width: 24 },
      { header: "Note", key: "note", width: 60 },
    ],
  );
  const newSheets: [string, string, string, string][] = [
    ["—", "00 README & DISCLOSURE", "NEW-IN-V2", "provenance and non-claims"],
    ["—", "01 Standards Registry", "NEW-IN-V2", "live from standards_catalogue"],
    ["—", "02 Applicability Register", "NEW-IN-V2", "structure; governed service records"],
    ["—", "03 IFRS10 Control Assess", "NEW-IN-V2", "structure; three-element engine"],
    ["—", "04 Consolidation Scope", "NEW-IN-V2", "structure; scope gating engine"],
    ["—", "05 Group Chart of Accounts", "NEW-IN-V2", "live G1000–G5900"],
    ["—", "06 Tax Knowledge", "NEW-IN-V2", "structure; source-backed rules"],
    ["—", "07 HCM Payroll Chain", "NEW-IN-V2", "structure; SoD chain"],
    ["—", "08 Automation Register Map", "NEW-IN-V2", "live RMAP-INTL rows"],
    ["—", "09 Data Dictionary", "NEW-IN-V2", "structure"],
    ["—", "10 KPI Dictionary", "NEW-IN-V2", "structure only — engine not implemented"],
    ["—", "11 Sheet Register", "NEW-IN-V2", "this sheet"],
    ["—", "12 Remaining Work", "NEW-IN-V2", "explicit not-implemented list"],
  ];
  for (const row of newSheets) ws131.addRow(row);
  for (const r of maps.rows) {
    ws131.addRow([r.id, r.sheet_name, "PENDING_BASELINE", "named in automation register map; sheet body lives in the missing baseline or is still to be built"]);
  }

  // ------------------------------------------------------------------
  // 12 — Remaining work — the honest to-do list.
  // ------------------------------------------------------------------
  const wsTodo = sheetWithStatus(
    wb,
    "12 Remaining Work",
    "DISCLOSURE — items explicitly NOT implemented in this version",
    "Statuses: Not started / In progress / Blocked / Implemented but unverified / Verified.",
    [
      { header: "Item", key: "i", width: 52 },
      { header: "Status", key: "s", width: 28 },
      { header: "Note", key: "n", width: 60 },
    ],
  );
  const todo: [string, string, string][] = [
    ["Recover and merge the 131-sheet baseline workbook", "Blocked", "baseline missing from repo and history; merge under human review when found"],
    ["FX translation engine (rates source, rounding, cumulative translation adjustment)", "Not started", "fx_rates table exists (Finance OS); group translation pipeline not built"],
    ["Intercompany matching/elimination engine beyond pair detection", "In progress", "pairing, difference and dispute detection implemented; journal-level elimination entries not built"],
    ["Goodwill and business-combination interfaces", "Not started", "IFRS 3 measurement workflows not built"],
    ["IFRS 18 presentation-category reporting transformation", "Not started", "transition prep captured in the accounting policy register only"],
    ["IFRS for SMEs 3rd edition transition module", "Not started", "eligibility is entity-specific and never implied; policy register records the standard"],
    ["KPI computation engine", "Not started", "dictionary structure only"],
    ["Tax filing/payment automation", "Not started — deliberately", "no autonomous filing or payment under any circumstances"],
    ["Full 131-sheet register mapping", "Blocked", "depends on baseline recovery"],
    ["End-to-end consolidation close process automation", "Not started", "readiness gate and reproducibility hash implemented; close workflow not built"],
  ];
  for (const row of todo) wsTodo.addRow(row);

  // ------------------------------------------------------------------
  // Write.
  // ------------------------------------------------------------------
  await client.end();
  mkdirSync(dirname(OUT), { recursive: true });
  if (existsSync(OUT)) unlinkSync(OUT);
  await wb.xlsx.writeFile(OUT);
  console.log(`workbook written: ${OUT}`);
  console.log(`standards rows: ${standards.rows.length}, group CoA rows: ${gcoa.rows.length}, register map rows: ${maps.rows.length}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
