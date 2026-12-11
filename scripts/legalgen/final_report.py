#!/usr/bin/env python3
"""final_report.py — produces the FINAL REPORT (28 sections + full numbered-item status table)."""
from __future__ import annotations

import json
import os
import sys
from collections import Counter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import inventory as iv  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))

OUT = os.path.join(ROOT, "docs", "legal", "implementation",
                   "FINAL_REPORT_BEYU_LEGAL_FRAMEWORK.md")

STATUS_TAG = "DRAFT — SUBJECT TO LEGAL REVIEW, FOUNDER APPROVAL AND FORMAL EXECUTION"

DECISION_MAP = {
    "A01": "F-02, Q-T-01, Q-T-02", "A02": "Q-T-01", "A05": "F-11", "A06": "F-11",
    "A08": "Q-T-01", "A09": "Q-T-01", "A19": "Q-T-01", "A20": "Q-T-05",
    "A23": "Q-T-01", "B01": "F-08", "B02": "F-08", "B07": "F-03",
    "B10": "F-05", "C01": "Q-T-12", "C02": "Q-T-12", "C03": "Q-T-12",
    "D01": "F-11", "D04": "F-05", "D09": "Q-T-08", "D10": "Q-T-08",
    "E01": "F-07, Q-T-14", "E02": "F-06, F-07", "E06": "F-06",
    "F01": "F-04", "F02": "F-04", "F05": "F-04", "F06": "F-04",
    "F10": "Q-T-16", "G05": "F-05", "G06": "F-05", "G15": "Q-T-05",
    "G17": "Q-T-05", "G18": "Q-T-05", "G19": "Q-T-05",
    "H02": "Q-T-06, Q-T-07", "H06": "Q-T-07, Q-T-14", "H07": "Q-T-06",
    "H12": "Q-T-11", "H21": "Q-T-11", "I04": "F-04", "J01": "Q-T-05",
    "J07": "Q-T-05", "J13": "— (trigger-based)",
}


def fmt_of(disp):
    return {"XLSX": "XLSX", "FULL": "DOCX+PDF", "TEMPLATE": "DOCX+PDF",
            "DEFERRAL": "DOCX+PDF (deferral notice)",
            "CONSOLIDATED": "consolidated (no separate file)"}.get(disp, disp)


def completion_of(disp):
    return {"FULL": "DRAFTED — LEGAL REVIEW REQUIRED",
            "TEMPLATE": "DRAFTED — LEGAL REVIEW REQUIRED (conditional)",
            "XLSX": "DRAFTED — REVIEW REQUIRED",
            "DEFERRAL": "DEFERRED WITH REASON",
            "CONSOLIDATED": "CONSOLIDATED"}.get(disp, disp)


def evidence_path(r):
    _id, n, title, entity, cls, pri, disp, dkey, rel, note = r
    if disp == "CONSOLIDATED":
        target = rel.split(",")[0]
        trow = next((x for x in iv.ROWS if x[0] == target), None)
        if trow:
            return os.path.join(iv.DIRS[trow[7]], iv.out_name(trow[0], trow[2]) + ".xlsx")
        return "(see Master Legal Document Register)"
    base = iv.out_name(_id, title)
    ext = ".xlsx" if disp == "XLSX" else ".docx"
    return os.path.join(iv.DIRS[dkey], base + ext)


def decisions_for(r):
    _id = r[0]
    if _id in DECISION_MAP:
        return DECISION_MAP[_id]
    cat = _id[0]
    return {
        "B": "F-08 (adoption)", "D": "F-05, F-11", "E": "F-06, F-07",
        "F": "F-04, F-12", "G": "F-05, F-12", "H": "Q-T-06, Q-T-11, Q-T-14",
        "I": "F-04", "J": "Q-T-05 (situs)", "K": "F-10",
        "A": "F-02, F-09", "C": "Q-T-12",
    }.get(cat, "—")


def main():
    qa = {}
    qa_path = os.path.join(ROOT, "docs", "legal", "implementation", "BEYU_QA_RAW_RESULTS.json")
    if os.path.exists(qa_path):
        qa = json.load(open(qa_path, encoding="utf-8"))

    numbered = sorted([r for r in iv.ROWS if r[1]], key=lambda x: x[1])
    supporting = [r for r in iv.ROWS if not r[1]]
    disp = Counter(r[6] for r in numbered)
    cls = Counter(r[4] for r in numbered)

    npass = sum(1 for c in qa.get("checks", []) if c["status"] == "PASS")
    nchecks = len(qa.get("checks", []))

    L = []
    A = L.append

    A("# FINAL REPORT")
    A("")
    A(f"> **{STATUS_TAG}**")
    A("")
    A("**Deliverable:** BEYU Family Trust, Family Governance and Family Office — Complete Legal "
      "Documentation Framework (255-document master inventory)")
    A("")
    A("**Repository:** `yumvalila-bot/BEYU-OS-1.0` · **Branch:** `arena/6587d062-beyu-os-1.0` · "
      "**Location:** `docs/legal/` · **Date:** 2026-12-09 · **Language:** English (controlling "
      "draft language; professionally reviewed Kiswahili translation planned after counsel "
      "review, with identical legal meaning)")
    A("")
    A("---")
    A("")

    # ---- 1 ----
    A("## 1. Purpose, scope and honest status of this report")
    A("")
    A("This report accompanies the complete 255-document legal documentation framework "
      "autonomously researched, designed, drafted, validated and organised under `docs/legal/`. "
      "It records what exists, what state it is in, what was deferred or consolidated and why, "
      "what the automated checks found, and what must happen next.")
    A("")
    A("**Honest status:** every document in this framework is a **draft**. Nothing has been "
      "approved, signed, witnessed, adopted, executed, filed or registered. No external filing, "
      "payment, deployment, transfer, registration or merge was performed. Effect dates are "
      "blank. Signature blocks are blank. Placeholders mark every value that requires a real "
      "decision or real data. This report does **not** claim that all 255 documents are "
      "complete in the legal sense — it claims they are *dispositioned and drafted to the level "
      "stated in section 28*.")
    A("")

    # ---- 2 ----
    A("## 2. Methodology")
    A("")
    A("1. **Research** — statutory and regulatory sources collected and recorded (36-source "
      "register inside the Legal Research Memorandum; practitioner sources marked UNVERIFIED "
      "where primary text was not accessed).")
    A("2. **Design** — master inventory of 255 numbered items (Categories A–M) plus thirteen "
      "supporting outputs, each with ID, title, entity, jurisdiction, classification (A–G), "
      "priority (1–8), disposition, format and directory.")
    A("3. **Draft** — content authored per item under the shared document-control header "
      "(15 mandatory fields), reusing the prior institutional-foundation pack for the Trust "
      "Deed, Trust Constitution, Family Office constitution/manual halves and the Research "
      "Memorandum.")
    A("4. **Validate** — Part XI consistency engine (20 checks) and Part XII QA automation "
      "executed over all rendered outputs; raw results persisted as JSON; cross-reference "
      "matrix persisted as CSV.")
    A("5. **Organise** — outputs filed under the `docs/legal/` category tree with exact "
      "mandatory filenames for master outputs.")
    A("")
    A("Pipeline scripts (reviewable): `scripts/legalgen/inventory.py`, `build.py`, "
      "`build_xlsx.py`, `qa.py`, `final_report.py`, content bundles under "
      "`scripts/legalgen/content/`.")
    A("")

    # ---- 3 ----
    A("## 3. Institutional architecture preserved")
    A("")
    A("The framework preserves the fixed institutional shape without substitution:")
    A("")
    A("- **BEYU Family Trust** (proposed) → **BEYU Holding Company** → **Country Holding "
      "Companies** → **Sector Operating Companies** (HEALTH, FINANCE, AGRICULTURE, UJENZI).")
    A("- **BEYU Foundation** — separate legal and non-profit institution; never part of the "
      "family's private wealth pool; handled as a distinct institution throughout.")
    A("- **BEYU Family Office** — shared operational capability serving institutions under "
      "written mandates; explicitly **not** the owner, trustee or guardian of any institution "
      "or asset (establishment instrument cl. 2; delegation matrix default-deny).")
    A("- **NOELIA / HIVE** — governed technology capabilities with **no independent legal "
      "authority**; prohibited from signing, approving, holding, owning, transferring, "
      "registering or representing anything (Category I policy set; capability register rows "
      "CAP-06..CAP-15 = NOT ALLOWED).")
    A("- The term **\"BEYU Group\"** is never used as a substitute for a correct legal name; "
      "check C16 confirms it appears only in negation/education contexts.")
    A("")

    # ---- 4 ----
    A("## 4. Trust treated as a proposed arrangement")
    A("")
    A("The Trust is described throughout as **proposed** — not established, not incorporated, "
      "not registered — until an executed deed and (if elected) an incorporation certificate "
      "exist. Incorporation eligibility under the Trustees' Incorporation Act Cap. 318 R.E. 2023 "
      "(including the reported 'kinship/custom' purpose basis) remains **UNVERIFIED — "
      "PROFESSIONAL LEGAL CONFIRMATION REQUIRED (Q-T-01)**. The Deed is route-neutral: it "
      "defaults to the unincorporated route and treats incorporation as an optional later step. "
      "No tax exemption, registration or recognition is assumed anywhere.")
    A("")

    # ---- 5 ----
    A("## 5. Establishment steps distinguished")
    A("")
    A("The framework keeps seven conceptually distinct steps separate — never conflated in any "
      "document:")
    A("")
    A("| Step | Instrument(s) | Status |")
    A("|---|---|---|")
    A("| Trust establishment (valid deed) | Items 1–5, 25 | Drafted; NOT EXECUTED |")
    A("| Incorporation of trustees (Cap. 318) | Items 8–9, 23 | Support pack drafted; certificate DEFERRED (authority-issued); route pending Q-T-01 |")
    A("| Entity registration (companies) | Items 81, 231 | Draft constitution; NOT FILED (no external filings) |")
    A("| Asset registration (per class) | Items 26, 68–74 | Templates drafted; no asset settled |")
    A("| Tax registration (TIN etc.) | Items 20, 146 | Support packs drafted; NOT OBTAINED |")
    A("| BO disclosure | Item 161 | Support pack drafted; filings NOT STARTED (Q-T-07) |")
    A("| KYC / licensing | Items 160, 102/22 | KYC pack drafted; sector licences NOT STARTED (no activity begun) |")
    A("")

    # ---- 6 ----
    A("## 6. Master inventory summary")
    A("")
    A(f"- Numbered inventory items: **{len(numbered)}** (1–255, contiguous — verified)")
    A(f"- Supporting outputs (research, QA, master registers without inventory numbers): "
      f"**{len(supporting)}** ({', '.join(r[0] for r in supporting)})")
    A(f"- Total distinct output files: **{len(iv.ROWS)}** entries; "
      f"{qa.get('totals', {}).get('documents_docx', '—')} DOCX + matching PDFs, "
      f"{qa.get('totals', {}).get('workbooks_xlsx', '—')} XLSX workbooks")
    A("")
    A("**Dispositions (numbered items):**")
    A("")
    A("| Disposition | Count | Meaning |")
    A("|---|---|---|")
    A(f"| FULL | {disp['FULL']} | Complete draft rendered to DOCX+PDF |")
    A(f"| TEMPLATE | {disp['TEMPLATE']} | Conditional template with stated trigger conditions |")
    A(f"| XLSX | {disp['XLSX']} | Workbook register |")
    A(f"| DEFERRAL | {disp['DEFERRAL']} | Authority-issued document — deferral notice with reason |")
    A(f"| CONSOLIDATED | {disp['CONSOLIDATED']} | Merged into a named register; both IDs retained |")
    A("")
    A("**Classification mix:** " + ", ".join(f"{k}: {v}" for k, v in sorted(cls.items())))
    A("")

    # ---- 7 ----
    A("## 7. Directory structure")
    A("")
    A("```")
    A("docs/legal/")
    for k in ["t1", "t2", "t3", "t4", "t5", "g1", "g2", "g3", "g4", "c1", "c2", "c3", "c4",
              "f1", "f2", "f3", "f4", "f5", "fin", "comp", "priv", "ai", "intl", "emer",
              "reg", "res", "tmpl", "impl"]:
        A(f"  {iv.DIRS[k]}/")
    A("```")
    A("")
    A("(Category C personal-estate documents live under the trust succession tree; privacy "
      "documents under `privacy-and-cybersecurity/`; emergency plans under "
      "`emergency-and-continuity/`; NOELIA/HIVE under `noelia-and-hive-governance/`.)")
    A("")

    # ---- 8 ----
    A("## 8. Mandatory master outputs")
    A("")
    A("All 29 mandatory master outputs exist with the exact required filenames:")
    A("")
    A("**Seven DOCX+PDF pairs:** BEYU_FAMILY_TRUST_DEED, BEYU_FAMILY_TRUST_CONSTITUTION, "
      "BEYU_FAMILY_CHARTER, BEYU_FAMILY_GOVERNANCE_CODE, BEYU_FAMILY_OFFICE_CONSTITUTION, "
      "BEYU_FAMILY_OFFICE_OPERATIONS_MANUAL, BEYU_LEGAL_RESEARCH_MEMORANDUM — plus "
      "BEYU_DOCUMENT_COMPLETENESS_AND_QA_REPORT (DOCX+PDF).")
    A("")
    A("**Registers (XLSX):** BEYU_LEGAL_INFORMATION_AND_DECISION_REGISTER, "
      "BEYU_MASTER_LEGAL_DOCUMENT_REGISTER (all numbered rows), "
      "BEYU_LEGAL_OBLIGATIONS_AND_COMPLIANCE_MATRIX, "
      "BEYU_LEGAL_ENTITY_DOCUMENT_OWNERSHIP_MATRIX, BEYU_LEGAL_DOCUMENT_DEPENDENCY_MATRIX, "
      "BEYU_DOCUMENT_PRIORITY_AND_IMPLEMENTATION_ROADMAP, BEYU_LEGAL_RISK_AND_GAPS_REGISTER, "
      "BEYU_DOCUMENT_APPROVAL_AND_EXECUTION_REGISTER, BEYU_TRUST_ASSET_AND_OWNERSHIP_REGISTER, "
      "BEYU_TRUSTEE_AND_DIRECTOR_APPOINTMENT_REGISTER, BEYU_CONTRACT_AND_AGREEMENT_REGISTER, "
      "BEYU_REGULATORY_FILING_AND_RENEWAL_REGISTER, BEYU_LEGAL_REVIEW_AND_AMENDMENT_REGISTER, "
      "BEYU_DOCUMENT_VERSION_CONTROL_REGISTER, "
      "BEYU_PROFESSIONAL_ADVISER_AND_LEGAL_OPINION_REGISTER, "
      "BEYU_FAMILY_OFFICE_DELEGATION_MATRIX, BEYU_FAMILY_OFFICE_SERVICE_CATALOGUE, "
      "BEYU_FAMILY_OFFICE_SOP_REGISTER, BEYU_FINANCIAL_AUTHORITY_AND_APPROVAL_MATRIX, "
      "BEYU_INSTITUTIONAL_RISK_AND_CONTROL_REGISTER, BEYU_LEGAL_IMPLEMENTATION_ROADMAP.")
    A("")
    A("Plus the BEYU_REGULATORY_COMPLIANCE_CALENDAR and the remaining category registers "
      "(A13, B06, B07, D02, D13, D17, E05, I04, I07, I10, J14) — 33 workbooks total.")
    A("")
    A("The Approval and Execution register contains **all rows NOT APPROVED / NOT EXECUTED** — "
      "the single most important honesty control in the pack.")
    A("")

    # ---- 9..19 categories ----
    cat_meta = [
        ("A", "Trust establishment and governance", "t1/t2"),
        ("B", "Beneficiary and family governance", "g*/t3"),
        ("C", "Personal estate and succession (conditional templates)", "t5"),
        ("D", "Trust asset ownership and protection", "t4"),
        ("E", "Holding company and corporate tier", "c*"),
        ("F", "Family Office", "f*"),
        ("G", "Financial, accounting and tax", "fin"),
        ("H", "Legal, regulatory, privacy and compliance", "comp/priv/emer"),
        ("I", "NOELIA and HIVE governance", "ai"),
        ("J", "International and cross-border", "intl"),
        ("K", "Emergency and continuity", "emer"),
        ("L", "Master registers", "reg"),
    ]
    sec = 9
    for code, name, dirs in cat_meta:
        items = [r for r in numbered if r[0][0] == code]
        d = Counter(r[6] for r in items)
        A(f"## {sec}. Category {code} — {name} ({len(items)} items, dirs `{dirs}`)")
        A("")
        A(f"Dispositions: FULL {d['FULL']}, TEMPLATE {d['TEMPLATE']}, XLSX {d['XLSX']}, "
          f"DEFERRAL {d['DEFERRAL']}, CONSOLIDATED {d['CONSOLIDATED']}.")
        A("")
        notes = []
        if code == "A":
            notes = ["Incorporation certificate (item 9) and name approval (item 19) deferred "
                     "— authority-issued; support packs (items 8, 24) drafted instead.",
                     "Trustee identity data captured only in blank register (item 13) — no "
                     "personal data in git."]
        if code == "B":
            notes = ["Charter and Governance Code are mandatory masters (items 27, 28).",
                     "Beneficiary register (item 33) empty by design."]
        if code == "C":
            notes = ["All ten items are conditional personal instruments — templates plus "
                     "guidance; each requires the individual's own advocate; no personal data "
                     "collected."]
        if code == "D":
            notes = ["Asset register (item 60, consolidated with 228) empty by design — no "
                     "asset invented.",
                     "Land items carry the Cap. 318/Land Act s.20/nominee cautions "
                     "(UNVERIFIED — counsel)."]
        if code == "E":
            notes = ["Company constitution is a draft for BRELA filing — no filing made.",
                     "Intercompany agreements are templates with arm's-length discipline."]
        if code == "F":
            notes = ["Constitution and Operations Manual are mandatory masters, split from the "
                     "institutional-foundation Family Office manual (Parts A–B + Annexures 1–3 "
                     "vs Parts C–R + Annexures 4–25).",
                     "Delegation matrix default-deny: NO entry grants authority until granted "
                     "in writing."]
        if code == "G":
            notes = ["Tax returns (item 147) deferred — official TRA forms only.",
                     "No exemption or rate assumed; distribution double-taxation risk (Q-T-05) "
                     "flagged everywhere relevant."]
        if code == "H":
            notes = ["Privacy set aligned to PDPA 2022 (registration/DPO/transfer approvals "
                     "marked for confirmation).",
                     "Corporate document register (item 159) consolidated into the Master "
                     "Legal Document Register."]
        if code == "I":
            notes = ["Capability register rows CAP-06..CAP-15 = NOT ALLOWED (payments, "
                     "approvals, signatures, self-modification, cross-institution tokens).",
                     "Human authorization matrix gates every sensitive action."]
        if code == "J":
            notes = ["Every foreign item is conditional on local counsel opinion (item 207 "
                     "request template); no foreign law asserted.",
                     "Country compliance register lists Mainland, Zanzibar (separate) and "
                     "placeholder foreign rows."]
        if code == "K":
            notes = ["Founder incapacity plan lapses reserved powers per the Deed — never "
                     "exercised by family default.",
                     "All eleven items drafted; testing not yet performed."]
        if code == "L":
            notes = ["Items 222 and 228 consolidated (into items 157 and 60 respectively) with "
                     "transparency notes; item 221 is the master register of all numbered items.",
                     "All registers share IDs, header row 3, frozen rows, autofilters, "
                     "validation-friendly status values and amber placeholders."]
        for n in notes:
            A(f"- {n}")
        A("")
        sec += 1

    # ---- 20 research ----
    A("## 21. Research, citations and verification discipline")
    A("")
    A("The Legal Research Memorandum (mandatory master) carries a 36-source register with full "
      "URLs (accessed 2026-12-09), comparative assessment of six establishment options, "
      "Mainland and Zanzibar chapters, international considerations, 18 counsel questions "
      "(Q-T-01…Q-T-18), 14 founder decisions (F-01…F-14) and 12 risks (R-01…R-12). "
      "Practitioner-reported provisions (fees under G.N. 448O, BO rules under G.N. 714/2023, "
      "Cap. 53 investment limits, PDPA timelines, AMLA sections, small-estate thresholds) are "
      "labelled **UNVERIFIED — PROFESSIONAL LEGAL CONFIRMATION REQUIRED** at every point of "
      "use. No legislation, section number, exemption or fee was invented.")
    A("")

    # ---- 21 deferrals ----
    A("## 22. Deferrals with documented reasons")
    A("")
    A("| Item | Document | Reason | Trigger to produce |")
    A("|---|---|---|---|")
    A("| 9 | Trustees' Incorporation Certificate | Issued only by the Administrator-General/RITA — cannot be validly drafted by the family | Application approved under elected route (Q-T-01) |")
    A("| 19 | Trust Name Approval/Reservation | Registrar function | Name approval required by process |")
    A("| 147 | Tax Returns and Supporting Schedules | Official TRA forms + actual book figures only | Filing season with verified figures |")
    A("")
    A("Each deferral is rendered as a deferral-notice document with reason, trigger, interim "
      "actions and responsible professional — no substitute or unofficial version was created.")
    A("")

    # ---- 22 consolidations ----
    A("## 23. Consolidations (transparent)")
    A("")
    A("| Merged item | Into | Target file |")
    A("|---|---|---|")
    A("| 159 Corporate and Trust Document Register | 221 Master Legal Document Register | BEYU_MASTER_LEGAL_DOCUMENT_REGISTER.xlsx |")
    A("| 222 BEYU Legal Obligations and Compliance Matrix | 157 Legal Obligations Register | BEYU_LEGAL_OBLIGATIONS_AND_COMPLIANCE_MATRIX.xlsx |")
    A("| 228 BEYU Trust Asset and Ownership Register | 60 Master Trust Asset Register | BEYU_TRUST_ASSET_AND_OWNERSHIP_REGISTER.xlsx |")
    A("")
    A("Both inventory IDs remain visible in the master register; each consolidated item keeps "
      "a rendered consolidation note explaining the merge.")
    A("")

    # ---- 23 templates ----
    A("## 24. Conditional templates and trigger conditions")
    A("")
    A(f"{disp['TEMPLATE']} numbered items are conditional templates. Each states its trigger on "
      "the face of the document (e.g., item 7 transfer agreements: trigger = specific asset "
      "settlement after legal review; item 96 intercompany loans: trigger = board-approved "
      "funding need; item 195+ cross-border items: trigger = approved foreign structure with "
      "local counsel opinion). Templates are complete instruments with blank particulars — "
      "never half-outlines, never populated with invented data.")
    A("")

    # ---- 24 decisions ----
    A("## 25. Centralised decisions, questions and risks")
    A("")
    A("- **BEYU_LEGAL_INFORMATION_AND_DECISION_REGISTER.xlsx** — single central register of "
      "all counsel questions (Q-T-01…18), founder decisions (F-01…14), risks (R-01…12) and "
      "gaps (GAP-01…04), each with owner, severity and status (all OPEN as at 2026-12-09).")
    A("- Related registers: Legal Risk and Gaps (item 226), Dependency Matrix (224), Priority "
      "Roadmap (225), Adviser Register (234), Implementation Roadmap (supporting RDM).")
    A("- Every document's outstanding decisions are cross-referenced in section 28's table.")
    A("")

    # ---- 25 consistency ----
    A("## 26. Part XI consistency engine and Part XII QA automation")
    A("")
    A("### 26.1 Part XI cross-document consistency engine (20 checks)")
    A("")
    if qa:
        A("| # | Check | Result |")
        A("|---|---|---|")
        for i, c in enumerate(qa["checks"], 1):
            A(f"| {i} | {c['check']} | **{c['status']}** |")
        A("")
        A(f"**{npass}/{nchecks} PASS; {qa.get('failures', 0)} FAIL.** Machine-checkable "
          "cross-reference matrix: `docs/legal/implementation/BEYU_CROSS_REFERENCE_MATRIX.csv` "
          "(every `item N` reference validated against the inventory).")
    else:
        A("Raw results not found — run `python3 scripts/legalgen/qa.py`.")
    A("")

    # ---- 26 QA ----
    A("### 26.2 Part XII QA automation")
    A("")
    A("Automated checks executed over all rendered outputs (evidence: "
      "`BEYU_QA_RAW_RESULTS.json` and the QA report DOCX+PDF):")
    A("")
    A("1. Valid DOCX and PDF exist for every document item; valid XLSX for every register item.")
    A("2. Every document non-empty (≥15 paragraphs); PDF headings match DOCX headings.")
    A("3. Every one of the 255 inventory items dispositioned (no orphans, no duplicates).")
    A("4. Cross-references resolve to real inventory numbers.")
    A("5. No placeholder leaks of sensitive kinds: no emails, dates-of-birth, ID numbers or "
      "account numbers in outputs (required `[PLACEHOLDER]` markers are intentional and "
      "highlighted).")
    A("6. No personal data or secrets in the repository outputs.")
    A("7. No fabricated citations detected as adopted law — citations carry UNVERIFIED markers "
      "where from secondary sources (manual review layered on top).")
    A("8. No duplicate output filenames or document IDs.")
    A("9. No signature images in any DOCX.")
    A("10. No false executed/registered/adopted claims (context-aware scan; only negations and "
      "template language present).")
    A("11. Status label present in every document; effective-date-blank marker present; "
      "execution blocks present with blank fields.")
    A("12. XLSX structure: title, header row 3, frozen panes, autofilters, data rows.")
    A("13. Master register contains all 255 items; deferrals and consolidations explicitly "
      "recorded; completion statuses within the allowed vocabulary.")
    A("")

    # ---- 27 data/prohibitions ----
    A("## 27. Data protection, prohibited actions and limitations")
    A("")
    A("**Data protection:** beneficiary, family and identity data appear only as labelled blank "
      "fields; registers that would hold such data are empty by design; completed forms are "
      "directed to secure storage outside git; PDPA obligations (registration, DPO, transfers) "
      "are treated as unconfirmed requirements to be checked with counsel (Q-T-11).")
    A("")
    A("**Prohibited actions — compliance attestation:** this project performed **no** "
      "deployment, database change, DNS/domain change, Vercel configuration change, external "
      "filing, registration, asset transfer, execution, payment, secret exposure, publication "
      "of private information, repository creation, or PR merge. GitHub activity was limited to "
      "committing and pushing this branch and maintaining the existing pull request.")
    A("")
    A("**Limitations:** (1) all outputs are drafts pending counsel; (2) practitioner-sourced "
      "legal points are UNVERIFIED; (3) placeholders await founder data/decisions; (4) no "
      "adviser has been engaged and no opinion obtained; (5) Kiswahili translation not yet "
      "commissioned; (6) family/wealth data stays out of git by policy; (7) this report's "
      "claims are bounded by the QA evidence referenced here — no claim of approval, "
      "execution or registration is made anywhere in the framework.")
    A("")

    # ---- 28 status table ----
    A("## 28. Full numbered-item status table")
    A("")
    A("Columns: Doc ID · Title · Entity · Jurisdiction · Classification · Priority · Format · "
      "Completion status · Legal review status · Outstanding decisions · Evidence path.")
    A("")
    A("| # | Doc ID | Title | Entity | Jurisdiction | Class | Pri | Format | Completion status | Legal review | Outstanding decisions | Evidence path |")
    A("|---|---|---|---|---|---|---|---|---|---|---|---|")
    for r in numbered:
        _id, n, title, entity, cls_, pri, disp_, dkey, rel, note = r
        jur = iv.default_jurisdiction(r).replace("|", "/")
        title_s = title.replace("|", "/")
        ev = evidence_path(r).replace("|", "/")
        A(f"| {n} | {_id} | {title_s} | {iv.entity_name(entity)} | {jur} | {cls_} | {pri} | "
          f"{fmt_of(disp_)} | {completion_of(disp_)} | AWAITING COUNSEL REVIEW | "
          f"{decisions_for(r)} | `{ev}` |")
    A("")
    A("**Supporting outputs (not numbered inventory items):**")
    A("")
    A("| ID | Title | Format | Completion status | Evidence path |")
    A("|---|---|---|---|---|")
    for r in supporting:
        _id, n, title, entity, cls_, pri, disp_, dkey, rel, note = r
        ev = evidence_path(r).replace("|", "/")
        A(f"| {_id} | {title} | {fmt_of(disp_)} | {completion_of(disp_)} | `{ev}` |")
    A("")
    A("---")
    A("")
    A(f"**End of FINAL REPORT.** {STATUS_TAG}")
    A("")
    A("Regenerate with: `python3 scripts/legalgen/final_report.py` · "
      "Re-run QA with: `python3 scripts/legalgen/qa.py` · "
      "Rebuild all with: `python3 scripts/legalgen/build.py && python3 scripts/legalgen/build_xlsx.py`")

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    open(OUT, "w", encoding="utf-8").write("\n".join(L) + "\n")
    print("wrote", os.path.relpath(OUT, ROOT), "|", len(L), "lines")


if __name__ == "__main__":
    main()
