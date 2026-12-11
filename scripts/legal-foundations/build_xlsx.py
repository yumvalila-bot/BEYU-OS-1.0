#!/usr/bin/env python3
"""
build_xlsx.py — generates the nine BEYU institutional governance workbooks.

All financial thresholds are marked [PLACEHOLDER] — none is invented.
Run:  python3 scripts/legal-foundations/build_xlsx.py
"""
from __future__ import annotations

import os
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

OUT = "deliverables/beyu-institutional-foundation"

NAVY = "0B1F4D"
DEEP = "07152F"
GOLD = "D4A017"
GREEN = "536D46"
LIGHT = "F2F5F9"
AMBER = "FFF6E0"
WHITE = "FFFFFF"

thin = Side(style="thin", color=NAVY)
BORDER = Border(left=thin, right=thin, top=thin, bottom=thin)
H_FONT = Font(name="Calibri", bold=True, color=WHITE, size=10)
H_FILL = PatternFill("solid", fgColor=NAVY)
T_FONT = Font(name="Calibri", size=9.5, color=DEEP)
B_FONT = Font(name="Calibri", size=9.5, bold=True, color=DEEP)
TITLE_FONT = Font(name="Calibri", size=14, bold=True, color=NAVY)
SUB_FONT = Font(name="Calibri", size=9, italic=True, color="8A6100")
WRAP = Alignment(wrap_text=True, vertical="top")
CENTER = Alignment(wrap_text=True, vertical="top", horizontal="center")


def make_book(filename: str, title: str, subtitle: str, sheets: list):
    """sheets: list of (sheet_name, headers, rows, widths)"""
    wb = Workbook()
    wb.remove(wb.active)
    for name, headers, rows, widths in sheets:
        ws = wb.create_sheet(name[:31])
        ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=len(headers))
        c = ws.cell(row=1, column=1, value=title)
        c.font = TITLE_FONT
        c.alignment = Alignment(vertical="center")
        ws.row_dimensions[1].height = 22
        ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=len(headers))
        c = ws.cell(row=2, column=1, value=subtitle + "  |  DRAFT — NOT APPROVED, NOT EXECUTED, NOT REGISTERED")
        c.font = SUB_FONT
        for ci, h in enumerate(headers, 1):
            cell = ws.cell(row=3, column=ci, value=h)
            cell.font, cell.fill, cell.border, cell.alignment = H_FONT, H_FILL, BORDER, CENTER
        ws.row_dimensions[3].height = 30
        for ri, row in enumerate(rows, 4):
            for ci, val in enumerate(row, 1):
                cell = ws.cell(row=ri, column=ci, value=val)
                cell.font = T_FONT
                cell.border = BORDER
                cell.alignment = WRAP
                if ri % 2 == 0:
                    cell.fill = PatternFill("solid", fgColor=LIGHT)
                if isinstance(val, str) and ("[PLACEHOLDER" in val or val.startswith("[")):
                    cell.fill = PatternFill("solid", fgColor=AMBER)
        for ci, w in enumerate(widths, 1):
            ws.column_dimensions[get_column_letter(ci)].width = w
        ws.freeze_panes = "A4"
        if rows:
            ws.auto_filter.ref = f"A3:{get_column_letter(len(headers))}{3 + len(rows)}"
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, filename)
    wb.save(path)
    print("wrote", path)


# ---------------------------------------------------------------------------
# 1. Institutional governance authority matrix
# ---------------------------------------------------------------------------
def authority_matrix():
    headers = ["ID", "Domain", "Decision / reserved matter", "Institution",
               "Proposal", "Review", "Approval", "Execution", "Oversight", "Audit",
               "Reporting responsibility", "Authority reference", "Threshold"]
    rows = [
        ["AM-01", "Trust — constitutional", "Amendment of Trust Deed (fundamental clauses)", "Trust",
         "Settlor or Board", "Legal committee + Tanzanian counsel", "Board supermajority + Settlor + Protector (if any) + adult Beneficiary notification",
         "Settlor & Trustees (deed of amendment)", "Family Council (notified)", "Auditor (records)", "Board → Council → Beneficiaries",
         "Deed cl. 22.1–22.4; Sch. 6 #1", "[MAJORITY — PLACEHOLDER]"],
        ["AM-02", "Trust — constitutional", "Amendment of Trust Deed (other clauses)", "Trust",
         "Board", "Legal committee + counsel", "Board supermajority", "Trustees", "Council (informed)", "Auditor",
         "Board minutes; amendment register", "Deed cl. 22.2; Sch. 6 #2", "[MAJORITY — PLACEHOLDER]"],
        ["AM-03", "Trust — constitutional", "Amendment of Trust Constitution", "Trust",
         "Board / Council / Settlor", "Legal review + consultation", "Board (ordinary or reserved majority per Art. 16.4)",
         "Secretary (reissue)", "Family Council (consent for reserved)", "Records audit", "Amendment register",
         "Constitution Art. 16", "[MAJORITY — PLACEHOLDER]"],
        ["AM-04", "Trust — people", "Appointment of a family Trustee", "Trust",
         "Governance & Nominations Committee / Council recommendation", "Eligibility due diligence (Deed cl. 8.2)",
         "Board (or Protector/Settlor per Deed)", "Signatory of acceptance (Sch. 10)", "Family Council", "Auditor (register)",
         "Officeholder register", "Deed cl. 8.4–8.5; Sch. 6 #3", "n/a"],
        ["AM-05", "Trust — people", "Appointment of Independent Trustee / corporate trustee", "Trust",
         "Governance & Nominations Committee", "Counsel review for corporate trustee", "Board + Protector consent (Sch. 6 #16)",
         "Acceptance (Sch. 10)", "Council", "Auditor", "Officeholder register", "Deed cl. 8.4, 8.13; Sch. 6 #16", "n/a"],
        ["AM-06", "Trust — people", "Removal of a Trustee for cause", "Trust",
         "Board / Protector / Settlor per Deed", "Independent review; due process (cl. 8.9, 21)",
         "Per Deed cl. 8.8 (Board majority excluding Trustee; Protector consent for cause)", "Chairperson notice",
         "Council (summary)", "Auditor", "Register + Council summary", "Deed cl. 8.8; Sch. 6 #4", "n/a"],
        ["AM-07", "Trust — people", "Appointment / removal of Protector", "Trust",
         "Settlor (while competent); thereafter Board on Council recommendation", "Eligibility check",
         "Per Deed Sch. 5", "Written instrument", "Council", "Auditor", "Sch. 5 register", "Deed cl. 9.2; Sch. 6 #5", "n/a"],
        ["AM-08", "Trust — assets", "Acquisition of immovable property", "Trust",
         "Board / officer", "Legal + land eligibility check (cl. 10.2) + valuation", "Board (+ Protector if above threshold per Sch. 6 #6)",
         "Officers under mandate", "Council (summary)", "Auditor", "Board minutes; asset register", "Deed cl. 6.6, 10.2; Sch. 6 #6",
         "[THRESHOLD — PLACEHOLDER]"],
        ["AM-09", "Trust — assets", "Disposal of immovable property or material business holding", "Trust",
         "Board", "Valuation + legal + tax review", "Board + Sch. 6 consents", "Officers", "Council", "Auditor",
         "Board minutes; register", "Deed cl. 6.6; Sch. 6 #7", "[THRESHOLD — PLACEHOLDER]"],
        ["AM-10", "Trust — finance", "Borrowing, guarantees or security", "Trust",
         "Board", "Legal + tax + liquidity review", "Board supermajority + Settlor (Sch. 6 #8)", "Officers",
         "Council", "Auditor", "Board minutes; accounts", "Deed cl. 10.1(p), 11.1(b)–(c); Sch. 6 #8", "[THRESHOLD — PLACEHOLDER]"],
        ["AM-11", "Trust — related parties", "Related-party transaction (Trustee, Settlor, Beneficiary, BEYU entity)", "Trust",
         "Interested party (full disclosure)", "Independent Trustee(s) + independent advice if material",
         "Disinterested Board majority + Protector if required", "Officers", "Audit, Risk & Compliance Committee",
         "Auditor", "Related-party register; annual report", "Deed cl. 8.18, 11.1(e), 17.12; Sch. 6 #9", "[THRESHOLD — PLACEHOLDER]"],
        ["AM-12", "Trust — beneficiaries", "Distribution within budget", "Trust",
         "Beneficiary application (Family Office prepares)", "Verification (Family Office) — no approval power",
         "Two Trustees (within limit) or Board", "Payment officers (dual authorisation)", "Beneficiary Welfare Committee (de-identified)",
         "Auditor", "Distribution register", "Deed cl. 13.3–13.5", "[THRESHOLD — PLACEHOLDER]"],
        ["AM-13", "Trust — beneficiaries", "Distribution outside budget / Reserved", "Trust",
         "Beneficiary application", "Board (conflicts excluded)", "Board + Sch. 6 consents (cl. 13.5)",
         "Payment officers", "Council (policy only) + Protector (if consent)", "Auditor", "Distribution register",
         "Deed cl. 13.5; Sch. 6 #11", "[THRESHOLD — PLACEHOLDER]"],
        ["AM-14", "Trust — beneficiaries", "Exclusion of a Class A Beneficiary", "Trust",
         "Board", "Ethics & Conflict Resolution Committee; counsel review", "Board + Settlor + Protector (Sch. 6 #10)",
         "Notice to Beneficiary via Board chairperson", "Council", "Auditor", "Register with reasons",
         "Deed cl. 12.7; Sch. 6 #10", "n/a"],
        ["AM-15", "Trust — investment", "Adoption / change of Investment Policy Statement", "Trust",
         "Investment & Wealth Stewardship Committee", "Legal + risk review", "Board (Sch. 6 #12) after Council consultation",
         "Board resolution", "Council (informed)", "Auditor", "IPS version register", "Deed cl. 16.1; Sch. 6 #12", "n/a"],
        ["AM-16", "Trust — investment", "Material investment within IPS and below Reserved threshold", "Trust",
         "Officers / investment managers", "Investment committee (recommendation)", "Board (or delegated investment mandate within IPS)",
         "Officers under mandate", "Investment committee monitoring", "Auditor", "Investment decision record",
         "Deed cl. 16.9–16.10", "[MANDATE LIMIT — PLACEHOLDER]"],
        ["AM-17", "Trust — corporate", "Sale, transfer or encumbrance of material interest in BEYU Holding Company", "Trust",
         "Board", "Investment committee + counsel + tax", "Board supermajority + Settlor + Council recommendation (Sch. 6 #13)",
         "Officers", "Council", "Auditor", "Board minutes; share register", "Deed cl. 17.9; Sch. 6 #13", "[THRESHOLD — PLACEHOLDER]"],
        ["AM-18", "Trust — corporate", "Exercise of shareholder votes in BEYU Holding Company", "Trust",
         "Board (informed by family recommendations)", "Investment committee analysis", "Board decision per IPS and fiduciary judgment",
         "Authorised proxy/director", "Council (recommendations only)", "Auditor", "Voting record",
         "Deed cl. 17.6–17.7", "n/a"],
        ["AM-19", "Trust — compliance", "Appointment of auditor", "Trust", "Audit, Risk & Compliance Committee",
         "Board", "Board (Sch. 6 #14)", "Engagement letter by chairperson", "Council (informed)", "Auditor",
         "Audit register", "Deed cl. 18.4; Sch. 6 #14", "n/a"],
        ["AM-20", "Trust — dissolution", "Termination of the Trust", "Trust", "Board / Settlor",
         "Counsel + auditor + tax adviser", "Board supermajority + Settlor + Protector + adult Beneficiary majority + counsel (Deed cl. 22.5; Sch. 6 #15)",
         "Trustees (deed of termination)", "Council + Beneficiaries", "Final audit", "Final accounts + registers",
         "Deed cl. 22.5, 22.8; Sch. 6 #15", "n/a"],
        ["AM-21", "Trust — governance", "Delegation of a bounded power to a committee", "Trust",
         "Board", "Governance & Nominations Committee", "Board (written delegation instrument)", "Committee within scope",
         "Board", "Auditor", "Delegation register", "Constitution Art. 8.2(d)", "n/a"],
        ["AM-22", "Family Council", "Recommendation to Board on distribution / investment / succession policy", "Trust (family body)",
         "Council", "Council deliberation", "Consultative only — no approval power", "n/a", "Assembly (receives report)",
         "Records audit", "Council minutes; Board response log", "Constitution Art. 6.3–6.4", "n/a"],
        ["AM-23", "Family Assembly", "Consultative resolution", "Trust (family body)", "Members", "Assembly debate",
         "Non-binding", "n/a", "Council", "Records audit", "Assembly minutes + Board response",
         "Constitution Art. 7.2(d)–(e)", "n/a"],
        ["AM-24", "Family Office", "Family Office annual budget", "Family Office", "CFO + ED",
         "COO + Risk review", "Governing Board / Oversight Committee", "CFO", "ED quarterly review", "Auditor / internal audit",
         "Budget pack to Governing Board", "Manual Part B.2, N.8", "[PLACEHOLDER]"],
        ["AM-25", "Family Office", "Appointment / removal of Executive Director", "Family Office",
         "Governing Board chairperson / search committee", "Governance & Nominations (independent members)",
         "Governing Board", "Board chairperson executes contract", "Founder / principal", "Auditor",
         "Board minutes", "Manual Part B.3", "n/a"],
        ["AM-26", "Family Office", "Material contract above threshold", "Family Office", "Department head",
         "Legal review + budget check", "Per financial approval matrix (ED or Governing Board)", "Authorised signatory",
         "Risk (register)", "Auditor", "Contract register", "Manual Annexure 6", "[BAND — PLACEHOLDER]"],
        ["AM-27", "Family Office", "Payment execution (any value)", "Family Office", "Initiator (officer)",
         "Verifier (three-way match)", "Approver per financial approval matrix", "Finance (dual authorisation)",
         "CFO monthly review", "Auditor / Risk sampling", "Payment register; ledger", "Manual Part G, N.3, N.5",
         "[BANDS — PLACEHOLDER]"],
        ["AM-28", "Family Office", "Transfer of funds to any account", "Family Office", "Finance officer",
         "Callback verification + approval evidence", "Never above delegated limit; Trust funds only on Trustees' instruction",
         "Dual authorised officers", "Head of Risk", "Auditor", "Bank + ledger reconciliation", "Manual N.3–N.4; P.2 (NOELIA prohibition)",
         "[BANDS — PLACEHOLDER]"],
        ["AM-29", "Family Office", "Disclosure of confidential family data", "Family Office", "Requesting party",
         "DPO / Head of Legal and Compliance", "Data owner authority + lawful basis", "Named officer", "DPO",
         "Internal audit (sample)", "Disclosure log", "Manual Part O; Trust Constitution Art. 15", "n/a"],
        ["AM-30", "Family Office", "Sensitivity: NOELIA-assisted action requiring human approval", "Family Office",
         "NOELIA (draft/alert only)", "Case owner verification", "Named human approver holding the delegation",
         "Named human executor", "Head of Legal and Compliance", "Risk quarterly sampling (10%)",
         "Tamper-evident approval log", "Manual Part P; Annexure 21", "n/a"],
        ["AM-31", "Holding Company", "Reserved shareholder matters at BEYU Holding Company", "Corporate tier",
         "Shareholders / board", "Company secretary + counsel", "Shareholders per constitution + SHA (Trust concurrence as shareholder)",
         "Company officers", "Trust as shareholder", "Company auditor", "Shareholder resolutions", "Deed Part K; corporate SHA [PLACEHOLDER]",
         "per SHA"],
        ["AM-32", "Holding Company", "Board appointment / removal at BEYU Holding Company", "Corporate tier",
         "Nominations committee", "Board", "Shareholders (as per constitution)", "Company secretary",
         "Trust as shareholder (if applicable)", "Company auditor", "Corporate registers", "Deed cl. 17.6, 17.10", "per constitution"],
        ["AM-33", "Foundation", "Grant approval", "BEYU Foundation (separate)", "Programme staff / Foundation board committees",
         "Foundation compliance", "Foundation board (its own authority only)", "Foundation officers", "Foundation regulator obligations",
         "Foundation auditor", "Foundation board minutes", "Separate NGO/society instruments [PLACEHOLDER]",
         "[FOUNDATION POLICY — PLACEHOLDER]"],
        ["AM-34", "Cross-institution", "Shared services agreement between Trust / Family Office / Foundation", "Cross",
         "ED of Family Office", "Legal + CFO", "Each institution's competent authority (separate approvals)",
         "Authorised signatories of each institution", "Governing bodies", "Auditors of each institution",
         "Agreement file; related-party register", "Constitution Art. 14.3–14.4; Manual Part J.6", "[VALUE — PLACEHOLDER]"],
        ["AM-35", "Cross-institution", "Use of BEYU brand / public statement about the family", "Cross",
         "Communications support", "Legal review", "Institution's Board chairperson (per institution)", "Communications officer",
         "All institutions", "Records audit", "Communications log", "Deed cl. 20.5", "n/a"],
        ["AM-36", "Trust — compliance", "Regulatory filing (BO, tax, RITA, PDPC)", "All institutions",
         "Family Office Legal & Compliance (preparation)", "Head of Legal and Compliance", "Authorised signatory of the filing institution",
         "Filing institution's officer", "Governing bodies", "Auditor", "Compliance calendar + evidence folder",
         "Deed cl. 6.10, 19.11; Manual Part H.3", "n/a"],
        ["AM-37", "Trust — risk", "Settlement of litigation / claim", "Trust / institutions", "Board or counsel",
         "Legal + insurance review", "Board (Trust) / competent authority (others); Sch. 6 consents if Reserved",
         "Counsel under authority", "ARC committee", "Auditor", "Litigation register", "Deed cl. 10.1(i), 21.5", "[THRESHOLD — PLACEHOLDER]"],
        ["AM-38", "Trust — people", "Trustee remuneration change", "Trust", "Settlor (while competent) / Board after death with Council consent",
         "Independent Trustee review", "Per Deed cl. 8.14 + Sch. 6 if connected", "Payment via Trust accounts",
         "Council (informed)", "Auditor", "Remuneration record", "Deed cl. 8.14", "[AMOUNT — PLACEHOLDER]"],
    ]
    widths = [8, 16, 42, 14, 26, 26, 34, 24, 22, 14, 26, 30, 24]
    make_book("BEYU_INSTITUTIONAL_GOVERNANCE_AUTHORITY_MATRIX.xlsx",
              "BEYU Institutional Governance Authority Matrix",
              "Proposal · Review · Approval · Execution · Oversight · Audit — separated to prevent self-approval",
              [("Authority Matrix", headers, rows, widths)])


# ---------------------------------------------------------------------------
# 2. Clause cross-reference
# ---------------------------------------------------------------------------
def clause_crossref():
    h1 = ["#", "Trust Deed (Document A)", "Trust Constitution (Document B)",
          "Family Office Manual (Document C)", "Consistency note"]
    rows = [
        [1, "cl. 1 — Name, date, place (BEYU FAMILY TRUST)", "Art. 1.1 — Name of Trust", "Part A.1 — Family Office identity (separate)", "Names consistent across all three"],
        [2, "cl. 2 / Recitals — parties, Settlor working reference", "Art. 1.4 — identity table", "Approval block — Founder working reference", "Same working name reference; confirm against ID before execution"],
        [3, "cl. 3.1–3.3 — declaration of trust; legal character", "Art. 1.2–1.3 — subordination; legal status", "Part A.2 — what Family Office is/is not", "All three deny automatic ownership / personality"],
        [4, "cl. 3.4–3.5 — governing law; jurisdiction (Mainland; Zanzibar situs)", "Art. 1.5 — interpretation (Tanzania = Mainland unless stated)", "Part A.4 — jurisdiction (Mainland; Zanzibar per law)", "Consistent Mainland/Zanzibar distinction"],
        [5, "cl. 3.9 — registration and legal status; Cap. 318 route-neutral", "Art. 1.3 — no incorporation assumed", "n/a", "No registration claimed anywhere"],
        [6, "cl. 3.10 / Art. 1.2 — relationship with Constitution (Deed prevails)", "Art. 1.2 — subordination to Deed and law", "n/a", "Explicit supremacy ladder: law > Deed > Constitution > Manual"],
        [7, "cl. 3.12 — defined terms", "Art. 1.5 — interpretation adopts Deed terms", "Part A.1 — defined terms", "Single definition set"],
        [8, "cl. 4.2 — purposes (family stewardship list)", "Art. 3 — constitutional objectives", "Part A.3 — purpose (coordination)", "Family Office purpose narrower than Trust purposes"],
        [9, "cl. 4.3 — no unlicensed regulated activity", "n/a", "Part E licensing boundary", "Both prohibit unlicensed financial activity"],
        [10, "cl. 4.4–4.5 — values; non-charitable private trust", "Art. 2 — vision, mission, values", "Part A.5 — values + slogan", "Values (Trust, Care, Integrity, Innovation, Impact) consistent"],
        [11, "cl. 5 — settlement; no property without transfer", "n/a", "Part A.2 — Family Office not owner of assets", "Ownership only by valid instrument"],
        [12, "cl. 6 — verification, valuation, custody, registers", "Art. 15.4 — asset/financial records", "Part G — financial administration", "Single source of truth per register owner"],
        [13, "cl. 6.10 — beneficial ownership filings", "Art. 11.7 / 15.4 — compliance records", "Part H.7 — BO coordination", "Filing duty on institution; Family Office prepares only"],
        [14, "cl. 7 — Settlor: reserved powers, incapacity, death, no retained ownership", "Art. 4.1 — Settlor row (reserved powers only)", "n/a", "Reserved powers exhaustive in Deed Sch. 5"],
        [15, "cl. 8 — Trustees: eligibility, composition, appointment, removal, insurance", "Art. 5 — Board of Trustees", "Part B — oversight vs management distinction", "Constitution operationalises Deed; cannot expand powers"],
        [16, "cl. 9 — Protector (oversight only) + Board procedure", "Art. 4.1 — Protector row", "n/a", "Protector never a trustee; powers exhaustive"],
        [17, "cl. 10–11 — powers and prohibitions", "Art. 5.3 — powers of Board", "Part M — delegation limits", "Family Office holds no trustee power"],
        [18, "cl. 12 — beneficiaries; classes; no vested rights (discretionary)", "Art. 12 — Beneficiary participation and protection", "Part D / Part E — support only", "Legal ownership with Trustees; expectations only for Beneficiaries"],
        [19, "cl. 12.7 — exclusion process (due process)", "Art. 12.4 — complaints", "Annexure 25 — complaints", "No exclusion as sanction for exercising information rights"],
        [20, "cl. 13 — Distributions: applications, thresholds, minor protections", "Art. 11 — financial governance (budget)", "Part G.4 — payment preparation only", "Approval always with Trustees; Family Office prepares only"],
        [21, "cl. 14–15 — family governance; Family Council has no fiduciary power", "Art. 6 — Family Council; Art. 7 — Assembly", "Part D — governance support", "Anti-capture rule consistent"],
        [22, "cl. 16 — investment framework (IPS, limits, related parties)", "Art. 11.6 — investment governance", "Parts E–F — coordination, research not advice", "Investment decisions only with Trustees/corporate boards"],
        [23, "cl. 17 — BEYU Holding Company relationship; separate personality", "Art. 14.2 — corporate tiers boundaries", "Part F.7 — corporate ownership coordination", "Canonical architecture identical in all three"],
        [24, "cl. 17.14 — Family Office relationship (mandate only)", "Art. 14.3 — Family Office boundaries", "Part A.2 — is/is not table", "Family Office never a subsidiary; authority from mandates"],
        [25, "cl. 14.4 / Foundation references — separate institution", "Art. 14.4 — BEYU Foundation boundaries", "Part J.6 — Foundation liaison", "No commingling; Foundation assets not family assets"],
        [26, "n/a (Deed silent on tools)", "Art. 14.5 — NOELIA/HIVE non-fiduciary limits", "Part P — NOELIA permissions/prohibitions + Annexure 21", "Human approval mandatory for sensitive actions"],
        [27, "cl. 18 — finance, accounting, tax; single-capture principle", "Art. 11 — financial governance", "Part N.6 — same single-capture principle", "Identical accounting principle in Deed and Manual"],
        [28, "cl. 18.9 / 10.4 — no tax evasion; no assumed exemptions", "Art. 11.7 — tax compliance", "Part G.7 — tax documentation", "No exemption claimed anywhere"],
        [29, "cl. 19 — compliance, AML, data protection, risk register", "Art. 10 / Art. 15 — ethics, records", "Parts H, O — compliance and privacy", "PDPA/AML obligations flagged [COUNSEL TO CONFIRM] in all three"],
        [30, "cl. 20 — confidentiality", "Art. 10.6 / 15 — confidentiality and records", "Parts O / Annexure 13 — confidentiality", "Consistent permitted-disclosure carve-outs (law, advisers, consent)"],
        [31, "cl. 21 — graduated disputes (internal → mediation → arbitration → courts)", "Art. 17 — governance disputes", "Annexure 25 — service complaints", "Same ladder; minors protected at every stage"],
        [32, "cl. 22 — amendment and termination thresholds", "Art. 16 — Constitution amendments (cannot amend Deed)", "Approval block (Manual status)", "Supremacy respected: Manual cannot alter Deed or Constitution"],
        [33, "cl. 23 — general; e-signature [COUNSEL TO CONFIRM]; costs; wills coordination", "Art. 19 — final provisions; adoption blocks blank", "Status and adoption block (blank signatures)", "All three carry DRAFT status labels and blank signatures"],
        [34, "Sch. 1–14 — schedules (reserved powers, reserved matters, IPS, forms)", "Annexures 1–14 — governance annexures", "Annexures 1–25 — operational annexures", "Schedule/annexure numbering disjoint and cross-referenced"],
        [35, "Deed cl. 8.2 eligibility / residency (Cap. 318)", "Art. 5.2 — appointment and eligibility", "n/a", "Eligibility sourced only to Deed"],
    ]
    h2 = ["Check ID", "Consistency check", "Result", "Evidence"]
    checks = [
        ["CC-01", "Institutional identities identical across documents", "PASS", "Cross-ref rows 1, 4, 23–25"],
        ["CC-02", "Legal personality statements consistent (Trust not corporate unless incorporated)", "PASS", "Cross-ref rows 3, 5"],
        ["CC-03", "Governing law consistent (Mainland; Zanzibar situs carve-out)", "PASS", "Cross-ref row 4"],
        ["CC-04", "Trustee powers appear only in Deed/Constitution, never in Family Office Manual", "PASS", "Cross-ref rows 17, 20, 22"],
        ["CC-05", "Beneficiary rights consistent (information, due process, no exclusion for complaints)", "PASS", "Cross-ref rows 18–19"],
        ["CC-06", "Family Council never exercises trustee power", "PASS", "Cross-ref row 21; Constitution Art. 6.4"],
        ["CC-07", "Family Office powers derived only from mandates/delegations", "PASS", "Cross-ref rows 24, 17"],
        ["CC-08", "Asset ownership: no automatic attribution; transfer required", "PASS", "Cross-ref row 11"],
        ["CC-09", "Financial controls: single-capture accounting identical", "PASS", "Cross-ref row 27"],
        ["CC-10", "Distribution approval always with Trustees; preparation vs approval split", "PASS", "Cross-ref row 20"],
        ["CC-11", "Succession provisions present in all three (Trustee, leadership, Family Office)", "PASS", "Deed cl. 8, 14.6; Constitution Art. 13; Manual Parts R/B.3"],
        ["CC-12", "Reserved matters schedule referenced consistently (Sch. 6)", "PASS", "Cross-ref rows 1, 6, 8–11, 17"],
        ["CC-13", "Conflicts rules aligned (Deed 8.18/11.1(e) = Constitution Art. 10 = Manual Annexure 12)", "PASS", "Cross-ref row 29"],
        ["CC-14", "Amendment supremacy ladder respected", "PASS", "Cross-ref row 32"],
        ["CC-15", "Dispute ladder aligned; minors/vulnerable protected", "PASS", "Cross-ref row 31"],
        ["CC-16", "Termination/winding-up only via Deed", "PASS", "Constitution Art. 18.1; Deed cl. 22"],
        ["CC-17", "Privacy/confidentiality carve-outs for lawful disclosure present everywhere", "PASS", "Cross-ref row 30"],
        ["CC-18", "NOELIA human-approval restriction present in Constitution and Manual", "PASS", "Cross-ref row 26"],
        ["CC-19", "All three documents carry DRAFT status label and blank signature blocks", "PASS", "Execution/adoption/approval blocks"],
        ["CC-20", "No monetary thresholds invented — all marked [PLACEHOLDER]", "PASS", "Search of sources for threshold markers"],
        ["CC-21", "No registration/eligibility assumed (Cap. 318 route-neutral)", "PASS", "Deed cl. 3.9; Research Memo Part 4"],
        ["CC-22", "No confidential personal data (IDs, accounts, assets) included", "PASS", "All placeholders marked"],
    ]
    widths1 = [5, 52, 44, 44, 46]
    widths2 = [9, 62, 10, 46]
    make_book("BEYU_FAMILY_TRUST_CLAUSE_CROSS_REFERENCE.xlsx",
              "BEYU Family Trust — Clause Cross-Reference and Consistency Register",
              "Document A ↔ Document B ↔ Document C, plus legal QA checks",
              [("Clause Cross-Reference", h1, rows, widths1),
               ("Consistency Checks", h2, checks, widths2)])


# ---------------------------------------------------------------------------
# 3. Open decisions and legal risks
# ---------------------------------------------------------------------------
def open_decisions():
    h = ["Ref", "Category", "Decision or question", "Type", "Impact if unresolved",
         "Linked clause / source", "Owner", "Target phase", "Status"]
    rows = [
        ["Q-T-01", "Legal structure", "Is a private family trust eligible for incorporation under s.3(1) Cap. 318 (kinship / charitable readings)?", "Counsel", "Legal form of the Trust; filing strategy", "Research Memo Part 4; Deed cl. 3.9", "Tanzanian counsel", "Phase 1", "Awaiting legal counsel"],
        ["Q-T-02", "Legal structure", "Correct section numbering/forms in the edition of Cap. 318 in force at filing", "Counsel", "Defective filing risk", "Research Memo 4.2", "Tanzanian counsel", "Phase 1", "Awaiting legal counsel"],
        ["Q-T-03", "Formalities", "Formalities for deed validity (attestation, stamp duty, registration per asset)", "Counsel", "Validity of settlement", "Deed cl. 23.4–23.5", "Tanzanian counsel", "Phase 1", "Awaiting legal counsel"],
        ["Q-T-04", "Asset protection", "Clawback / insolvency / fraudulent conveyance limits on settlement", "Counsel", "Asset protection expectations", "Research Memo Q-T-04", "Tanzanian counsel", "Phase 1", "Awaiting legal counsel"],
        ["Q-T-05", "Tax", "Trust-level vs beneficiary-level taxation; relief for tax paid at trust level", "Counsel (tax)", "Net wealth; distribution policy", "Research Memo 5.4; Deed cl. 13.14, 18.13", "Tax adviser", "Phase 1", "Awaiting legal counsel"],
        ["Q-T-06", "AML", "Are Trustees / Family Office 'reporting persons' under Cap. 423?", "Counsel", "AML programme obligations; STR duties", "Deed cl. 19.3; Research Memo 5.5", "Tanzanian counsel", "Phase 1", "Awaiting legal counsel"],
        ["Q-T-07", "Land", "May a trustee company hold Mainland land where any shareholder is non-citizen (Land Act s.20)?", "Counsel", "Land holding structure", "Deed cl. 10.2; Research Memo 5.2", "Tanzanian counsel", "Phase 1", "Awaiting legal counsel"],
        ["Q-T-08", "Zanzibar", "Zanzibar requirements for land holding and entity incorporation", "Counsel (Zanzibar)", "Zanzibar tier of structure", "Research Memo Part 6", "Zanzibar counsel", "Phase 1", "Awaiting legal counsel"],
        ["Q-T-09", "Family law", "Matrimonial property claims vs discretionary beneficial interest", "Counsel", "Spousal claims risk", "Deed cl. 12; Research Memo Q-T-09", "Tanzanian counsel", "Phase 2", "Awaiting legal counsel"],
        ["Q-T-10", "Children", "Court approval requirements for distributions for minors (Law of the Child Act)", "Counsel", "Minor distribution procedure", "Deed cl. 13.8", "Tanzanian counsel", "Phase 2", "Awaiting legal counsel"],
        ["Q-T-11", "Succession", "Guardianship/succession if both parents die while children are minors", "Counsel", "Continuity of minor beneficiaries", "Research Memo Q-T-11", "Tanzanian counsel", "Phase 2", "Awaiting legal counsel"],
        ["Q-T-12", "Enforceability", "Any unenforceable provisions (perpetuity, restraints, statutory inheritance)", "Counsel", "Final drafting", "Deed cl. 3.7, 22.6; Research Memo Q-T-12", "Tanzanian counsel", "Phase 4", "Awaiting legal counsel"],
        ["Q-T-13", "Data protection", "PDPA registration obligations; Zanzibar union-matter analysis", "Counsel + regulator", "Family Office launch; penalties", "Deed cl. 19.6; Manual Part O.2", "DPO + counsel", "Phase 3", "Awaiting legal counsel"],
        ["Q-T-14", "Filings", "What filings (if any) does the trust vehicle itself require beyond company BO filings", "Counsel + RITA", "Compliance calendar completeness", "Research Memo Q-T-14", "Tanzanian counsel", "Phase 1", "Awaiting legal counsel"],
        ["Q-T-15", "Foreign exchange", "Reporting obligations for cross-border receipts/payments", "Counsel + BoT", "Cross-border treasury", "Research Memo Q-T-15", "Tanzanian counsel", "Phase 2", "Awaiting legal counsel"],
        ["Q-T-16", "Costs", "Stamp duty / transfer fees on shares and land into the Trust", "Counsel + RRA", "Cost of settlement; funding schedule", "Research Memo Q-T-16", "Tax adviser", "Phase 1", "Awaiting legal counsel"],
        ["Q-T-17", "Shared services", "May Foundation and Trust share staff/services without breaching NGO/trust rules", "Counsel", "Family Office staffing model", "Research Memo Q-T-17", "Tanzanian counsel", "Phase 3", "Awaiting legal counsel"],
        ["Q-T-18", "International", "Interaction of Tanzanian trust with any foreign trust of the settlor (CFC/reporting)", "Counsel (intl tax)", "Foreign structure advice", "Research Memo Q-T-18", "Tax counsel", "Phase 2", "Awaiting legal counsel"],
        ["F-01", "Founder decision", "Confirm full legal name and identity particulars of the Settlor", "Founder", "Execution block cannot be completed", "Deed cl. 2.1", "Founder", "Phase 7", "Awaiting founder decision"],
        ["F-02", "Founder decision", "Elect interim legal form (unincorporated default vs Cap. 318 application)", "Founder + counsel", "Route in Deed cl. 3.9", "Deed cl. 3.9; Research Memo 4.5", "Founder", "Phase 1", "Awaiting founder decision"],
        ["F-03", "Founder decision", "Identify and appoint original Trustees (names, eligibility evidence)", "Founder", "Deed cannot be executed", "Deed cl. 2.2; Sch. 2", "Founder", "Phase 7", "Awaiting founder decision"],
        ["F-04", "Founder decision", "Set all reserved-matter thresholds (Deed Sch. 6) and approval bands (Manual Annexure 6)", "Founder + Board", "Authority matrix unusable without bands", "Deed Sch. 6; Manual Annexure 6", "Founder", "Phase 6", "Awaiting founder decision"],
        ["F-05", "Founder decision", "Set Distribution budget formula and application thresholds", "Founder + Board", "Distribution policy cannot be adopted", "Deed cl. 13.5; Sch. 8", "Founder", "Phase 6", "Awaiting founder decision"],
        ["F-06", "Founder decision", "Activate or defer spouse Beneficiary class", "Founder", "Class C status unclear", "Deed cl. 12.4; Sch. 3", "Founder", "Phase 6", "Awaiting founder decision"],
        ["F-07", "Founder decision", "Decide whether to constitute the Protector office at inception", "Founder", "Consent pathways in Sch. 6 change", "Deed cl. 9; Sch. 5", "Founder", "Phase 6", "Awaiting founder decision"],
        ["F-08", "Founder decision", "Select Family Office legal form (company / partnership / internal team)", "Founder + counsel", "Licensing, employment, liability analysis", "Manual Part A.4", "Founder", "Phase 2", "Awaiting founder decision"],
        ["F-09", "Founder decision", "Approve initial Schedule 1 property list and transfer sequence", "Founder", "Trust remains unfunded", "Deed Sch. 1", "Founder", "Phase 7", "Awaiting founder decision"],
        ["F-10", "Founder decision", "Confirm principal administration place and notice addresses", "Founder", "Notices clause incomplete", "Deed cl. 1.3; Sch. 14", "Founder", "Phase 7", "Awaiting founder decision"],
        ["F-11", "Founder decision", "Appoint auditor, and decide audit vs independent review", "Founder + Board", "Financial governance incomplete", "Deed cl. 18.4", "Founder", "Phase 8", "Awaiting founder decision"],
        ["F-12", "Founder decision", "Confirm accounting framework (TASB/IFRS as adopted) and year-end", "Founder + accountant", "Financial statements basis", "Deed cl. 18.3", "Founder", "Phase 8", "Awaiting founder decision"],
        ["F-13", "Founder decision", "Decide whether Family Council is activated at inception or after first funding", "Founder", "Governance rollout sequence", "Constitution Art. 6", "Founder", "Phase 8", "Awaiting founder decision"],
        ["F-14", "Founder decision", "Approve cost bearer for establishment (Settlor vs Trust Fund)", "Founder", "Deed cl. 23.6 incomplete", "Deed cl. 23.6", "Founder", "Phase 7", "Awaiting founder decision"],
        ["R-01", "Risk", "Cap. 318 application refused → no incorporation; deed continues unincorporated", "Legal risk", "Delay; reputational friction with registries", "Research Memo 4.3", "Board", "Phase 1", "Open — mitigated by route-neutral drafting"],
        ["R-02", "Risk", "Double taxation of resident-trust income and distributions (no identified relief)", "Tax risk", "Lower net returns; beneficiary outcomes", "Research Memo 5.4(2)", "Tax adviser", "Phase 1", "Open — escalated to tax counsel"],
        ["R-03", "Risk", "Beneficial ownership non-filing → registrar transaction block (from 15 Apr 2025)", "Compliance risk", "Companies cannot file annual returns etc.", "Research Memo 5.3", "Head of Legal and Compliance", "Phase 8", "Open — calendar built"],
        ["R-04", "Risk", "PDPA non-registration → offences and penalties", "Regulatory risk", "Fines/imprisonment as reported", "Research Memo 5.6", "DPO", "Phase 3", "Open — applicability Q-T-13"],
        ["R-05", "Risk", "Land transfer defective (consents, s.20) → loss or challenge to title", "Legal risk", "Asset loss", "Deed cl. 5.5, 10.2", "Board + counsel", "Phase 1", "Open — checklist built"],
        ["R-06", "Risk", "Spousal/matrimonial claim against a Beneficiary's expectation", "Legal risk", "Litigation; frozen distributions", "Research Memo Q-T-09", "Board", "Phase 2", "Open — counsel input pending"],
        ["R-07", "Risk", "Key-person dependency (Founder, ED, CFO, DPO)", "Operational risk", "Service interruption", "Manual Parts R.3, B.3", "Governing Board", "Phase 8", "Open — acting arrangements drafted"],
        ["R-08", "Risk", "NOELIA misuse (attempted autonomous fund movement or approval bypass)", "Technology / control risk", "Unauthorised transaction; loss of trust", "Manual Part P", "Head of Legal and Compliance", "Phase 3", "Open — prohibitions + audit sampling designed"],
        ["R-09", "Risk", "AML tipping-off or missed STR if classified as reporting person", "Regulatory risk", "Criminal exposure", "Deed cl. 19.3", "Board", "Phase 1", "Open — conservative internal controls pending Q-T-06"],
        ["R-10", "Risk", "Family dispute escalating to litigation without internal process", "Governance risk", "Cost; fragmentation", "Deed cl. 21; Constitution Art. 17", "Council + Board", "Phase 8", "Open — ladder drafted; facilitator to be appointed"],
        ["R-11", "Risk", "Undocumented 'understanding' about ownership outside instruments", "Legal risk", "Title disputes; false expectations", "Deed cl. 3.2, 17.3", "Board", "Phase 2", "Open — no-ownership rule prominent"],
        ["R-12", "Risk", "Foreign asset non-compliance (situs tax/reporting)", "Tax / legal risk", "Penalties abroad; reputational", "Deed cl. 5.7, 16.12", "Board + advisers", "Phase 2", "Open — foreign asset schedule mandated"],
    ]
    widths = [8, 16, 62, 14, 34, 30, 22, 12, 26]
    make_book("BEYU_FAMILY_TRUST_OPEN_DECISIONS_AND_LEGAL_RISKS.xlsx",
              "BEYU Family Trust — Open Decisions and Legal Risks Register",
              "Founder decisions · Counsel questions · Regulatory confirmations · Live risks",
              [("Open Decisions & Risks", h, rows, widths)])


# ---------------------------------------------------------------------------
# 4. Implementation and registration checklist
# ---------------------------------------------------------------------------
def impl_checklist():
    h = ["Phase", "#", "Task", "Dependency", "Authority / owner", "Evidence required", "Status"]
    rows = [
        ["1 — Legal feasibility", 1, "Engage Tanzanian counsel; brief on Q-T-01…Q-T-18", "—", "Founder", "Engagement letter", "Not started"],
        ["1 — Legal feasibility", 2, "Verify Cap. 318 R.E. 2023 text, section numbering and prescribed forms", "Task 1", "Counsel", "Counsel note citing official text", "Not started"],
        ["1 — Legal feasibility", 3, "Obtain opinion on incorporation eligibility (private family trust)", "Task 2", "Counsel", "Written opinion", "Not started"],
        ["1 — Legal feasibility", 4, "Tax opinion: trust income, distributions, CFT, dividend WHT interaction", "Task 1", "Tax adviser", "Written tax opinion", "Not started"],
        ["1 — Legal feasibility", 5, "Land opinion: trustee form eligibility under Land Act s.20", "Task 1", "Counsel", "Written opinion", "Not started"],
        ["1 — Legal feasibility", 6, "Zanzibar counsel briefing (entities, land, AML, succession)", "Task 1", "Founder", "Zanzibar counsel note", "Not started"],
        ["1 — Legal feasibility", 7, "Decide interim legal form (F-02) and record decision", "Tasks 3–5", "Founder", "Signed decision record", "Not started"],
        ["2 — Institutional design", 8, "Confirm canonical architecture boundaries with counsel (Trust/HoldCo/Foundation/FO)", "Task 7", "Board + counsel", "Design sign-off memo", "Not started"],
        ["2 — Institutional design", 9, "Set reserved-matter thresholds and approval bands (F-04, F-05)", "Task 7", "Founder", "Completed Sch. 6 and Annexure 6", "Not started"],
        ["2 — Institutional design", 10, "Decide Family Office legal form (F-08)", "Task 7", "Founder + counsel", "Decision record", "Not started"],
        ["2 — Institutional design", 11, "Confirm no-ownership rule communications to family (no informal understandings)", "Task 8", "Founder + Council", "Family brief note", "Not started"],
        ["3 — Document drafting", 12, "Counsel markup of Trust Deed (Document A)", "Task 7", "Counsel", "Marked-up deed + issues list", "Not started"],
        ["3 — Document drafting", 13, "Counsel markup of Trust Constitution (Document B)", "Task 12", "Counsel", "Marked-up constitution", "Not started"],
        ["3 — Document drafting", 14, "Counsel markup of Family Office Manual (Document C)", "Task 12", "Counsel", "Marked-up manual", "Not started"],
        ["3 — Document drafting", 15, "Founder review and completion of placeholders (names, addresses, thresholds)", "Tasks 12–14", "Founder", "Completed drafts", "Not started"],
        ["3 — Document drafting", 16, "Kiswahili translation plan (professional translator; English controls)", "Task 15", "Founder", "Translation scope agreement", "Not started"],
        ["4 — Cross-document validation", 17, "Clause-by-clause consistency re-run after counsel markup", "Task 16", "Documentation team", "Updated cross-reference workbook", "Not started"],
        ["4 — Cross-document validation", 18, "Authority matrix re-validation (no self-approval; segregation intact)", "Task 17", "Board", "Signed authority matrix", "Not started"],
        ["4 — Cross-document validation", 19, "Legal QA: no invented statutes/exemptions/thresholds", "Task 17", "Counsel", "QA sign-off", "Not started"],
        ["5 — Professional review", 20, "Tax adviser sign-off on distribution and investment tax treatment", "Task 4", "Tax adviser", "Tax sign-off letter", "Not started"],
        ["5 — Professional review", 21, "Accountant sign-off on accounting framework and controls (Deed cl. 18)", "Task 15", "Accountant", "Accounting policy memo", "Not started"],
        ["5 — Professional review", 22, "AML programme design review (pending Q-T-06)", "Task 3", "AML adviser", "AML programme document", "Not started"],
        ["5 — Professional review", 23, "Data protection applicability and registration plan (Q-T-13)", "Task 14", "DPO + counsel", "PDPA gap analysis", "Not started"],
        ["6 — Founder decisions", 24, "Founder decision register walkthrough (F-01…F-14)", "Tasks 12–15", "Founder", "Signed decision register", "Not started"],
        ["6 — Founder decisions", 25, "Confirm Settlor identity particulars against official ID (F-01)", "Task 24", "Founder", "ID verification note (kept offline)", "Not started"],
        ["6 — Founder decisions", 26, "Appoint original Trustees and collect eligibility evidence (F-03)", "Task 24", "Founder", "CVs, ID, PEP declarations", "Not started"],
        ["7 — Formal approval", 27, "Final counsel approval of execution versions", "Tasks 17–23", "Counsel", "Approval certificate/letter", "Not started"],
        ["7 — Formal approval", 28, "Founder approval of execution versions", "Task 27", "Founder", "Signed approval", "Not started"],
        ["7 — Formal approval", 29, "Execute Trust Deed (witnesses; notarisation if required)", "Task 28", "Settlor + Trustees", "Fully signed deed", "Not started"],
        ["7 — Formal approval", 30, "Adopt Trust Constitution by Board resolution", "Task 29", "Board", "Adoption resolution", "Not started"],
        ["7 — Formal approval", 31, "Approve Family Office Manual by Governing Board", "Task 29", "FO Governing Board", "Approval minute", "Not started"],
        ["7 — Formal approval", 32, "If elected: file Cap. 318 incorporation application (Form TI.1 + annexures + fees)", "Tasks 3, 27", "Trustees", "RITA receipt; certificate if granted", "Not started — only if F-02 elects"],
        ["7 — Formal approval", 33, "Register/Settle Schedule 1 property (per-asset transfer evidence)", "Task 29", "Settlor + Trustees", "Transfer instruments; updated Sch. 1", "Not started"],
        ["7 — Formal approval", 34, "Open Trust bank accounts; adopt banking mandates (dual control)", "Task 33", "Board", "Bank mandate documents", "Not started"],
        ["8 — Operational establishment", 35, "Constitute Board committees; adopt terms of reference", "Task 30", "Board", "Committee ToR pack", "Not started"],
        ["8 — Operational establishment", 36, "Activate Family Council and plan first Assembly", "F-13", "Founder + Council", "Council membership list; Assembly calendar", "Not started"],
        ["8 — Operational establishment", 37, "Recruit Family Office core team; sign contracts; code of conduct sign-off", "F-08", "ED + Governing Board", "Signed contracts and codes", "Not started"],
        ["8 — Operational establishment", 38, "Implement registers: officeholders, delegations, related-party, compliance calendar", "Task 31", "Secretariat", "Register exports", "Not started"],
        ["8 — Operational establishment", 39, "Implement financial controls: approval matrix, payment workflow, single-capture accounting", "Task 21", "CFO", "Control walkthrough evidence", "Not started"],
        ["8 — Operational establishment", 40, "Beneficial ownership filings for all entities (evidence of filing)", "Task 14", "Legal & Compliance", "BRELA/ORS receipts", "Not started"],
        ["8 — Operational establishment", 41, "PDPA registration (if required) + DPO appointment", "Task 23", "DPO", "PDPC certificate", "Not started"],
        ["8 — Operational establishment", 42, "Adopt IPS, Distribution Policy, risk register, continuity plan", "Task 9", "Board", "Adopted policies", "Not started"],
        ["8 — Operational establishment", 43, "NOELIA human-approval configuration and first audit sample", "Task 37", "Head of Legal & Compliance", "Configuration evidence + sample log", "Not started"],
        ["9 — Continuous governance", 44, "Annual review cycle calendar (Deed, Constitution, IPS, policies)", "Task 42", "Board", "Annual calendar", "Not started"],
        ["9 — Continuous Governance", 45, "First annual audit and Assembly reporting", "Task 39", "Board + auditor", "Audit report + Assembly minutes", "Not started"],
        ["9 — Continuous governance", 46, "Succession rehearsal (emergency Trustee appointment drill)", "Task 35", "Governance Committee", "Drill report", "Not started"],
        ["9 — Continuous Governance", 47, "Regulatory monitoring loop (BRELA/RITA/TRA/PDPC/FIU watch)", "Task 40", "Legal & Compliance", "Monthly watch notes", "Not started"],
        ["9 — Continuous Governance", 48, "Policy updates and retraining (ethics, AML, data, NOELIA rules)", "Task 44", "All heads", "Training records", "Not started"],
    ]
    # fix a malformed row (typo guard)
    fixed = []
    for r in rows:
        if r[1] == '10"':
            r[1] = 10
        fixed.append(r)
    widths = [22, 5, 70, 18, 24, 34, 24]
    make_book("BEYU_FAMILY_TRUST_IMPLEMENTATION_AND_REGISTRATION_CHECKLIST.xlsx",
              "BEYU Family Trust — Implementation and Registration Checklist",
              "Phases 1–9 · nothing marked complete · no filing has been made",
              [("Implementation Checklist", h, fixed, widths)])


if __name__ == "__main__":
    authority_matrix()
    clause_crossref()
    open_decisions()
    impl_checklist()


# ---------------------------------------------------------------------------
# 5. Family Office delegation of authority
# ---------------------------------------------------------------------------
def fo_delegation():
    h = ["Delegation ID", "Delegating authority", "Authorized recipient", "Scope",
         "Financial limit per transaction", "Period limit", "Duration", "Approval conditions",
         "Reporting", "Revocation trigger", "Audit evidence", "Status"]
    rows = [
        ["DOA-01", "FO Governing Board", "Executive Director", "Day-to-day management of Family Office within approved budget and policies", "[BAND — PLACEHOLDER]", "[BAND — PLACEHOLDER]", "Annual, renewable", "Within budget lines; no related-party contract without clearance", "Quarterly performance pack to Board", "Role change; Board resolution; 12 months", "Board minutes; budget", "Draft — not granted"],
        ["DOA-02", "FO Governing Board", "Chief Operating Officer", "Operational decisions, vendor management within procurement policy", "[BAND — PLACEHOLDER]", "[BAND — PLACEHOLDER]", "Annual", "Within procurement thresholds; contracts per Annexure 9", "Monthly ops report", "Role change; revocation notice", "Approval records; contracts", "Draft — not granted"],
        ["DOA-03", "FO Governing Board", "Chief Financial Officer", "Financial reporting, control monitoring, payment approval within matrix", "[BAND — PLACEHOLDER]", "[BAND — PLACEHOLDER]", "Annual", "Dual authorisation still required for execution", "Monthly finance pack", "Role change", "Payment approvals; reconciliations", "Draft — not granted"],
        ["DOA-04", "FO Governing Board", "Executive Director", "Execute material contracts for the Family Office", "[BAND — PLACEHOLDER]", "n/a", "Per contract", "Legal review completed; budget check; signatory list current", "Contract register entry", "End of contract; role change", "Signed contract; approval trail", "Draft — not granted"],
        ["DOA-05", "FO Governing Board", "Head of Legal and Compliance", "Approve filings preparation completion; instruct external counsel within matter budgets", "[BAND — PLACEHOLDER]", "[BAND — PLACEHOLDER]", "Annual", "Counsel on panel; engagement letter in place", "Monthly compliance status", "Role change", "Engagement letters; filing evidence", "Draft — not granted"],
        ["DOA-06", "Trust Board (as principal)", "Family Office (named case owner)", "Prepare Distribution payment packs for Trust Distributions", "n/a — preparation only", "n/a", "Per mandate", "Trustees' approval evidence required before any payment is prepared", "Case log to Trust Board quarterly", "Mandate termination", "Approval evidence in case file", "Draft — mandate not issued"],
        ["DOA-07", "Trust Board (as principal)", "Family Office (Finance)", "Prepare Trust payment packs and reconcile Trust bank statements", "n/a — preparation only", "n/a", "Per mandate", "Dual authorised execution remains with Trustees' signatories", "Monthly reconciliation pack", "Mandate termination", "Reconciliation files", "Draft — mandate not issued"],
        ["DOA-08", "Trust Board (as principal)", "Head of Family Governance", "Administer Board/Council/Assembly meetings (logistics, papers, minutes drafting)", "n/a", "n/a", "Per mandate", "Board approves its own minutes; no fiduciary drafting", "Meeting cycle report", "Mandate termination", "Minutes; papers archive", "Draft — mandate not issued"],
        ["DOA-09", "Trust Board (as principal)", "Head of Wealth Management and Planning", "Assemble consolidated wealth reporting from authorised data sources", "n/a", "n/a", "Per mandate", "No advice labels; data only from sources authorised by owner institutions", "Quarterly reporting pack", "Mandate termination", "Reporting pack; data-source permissions", "Draft — mandate not issued"],
        ["DOA-10", "FO Governing Board", "Head of Lifestyle and Family Services", "Book travel and household services within policy and budget", "[BAND — PLACEHOLDER]", "[BAND — PLACEHOLDER]", "Annual", "Travel policy compliance; security review for high-risk destinations", "Monthly spend report", "Role change", "Bookings; approvals", "Draft — not granted"],
        ["DOA-11", "FO Governing Board", "Head of Philanthropy Coordination", "Process approved donations; maintain grant register", "[BAND — PLACEHOLDER]", "[BAND — PLACEHOLDER]", "Annual", "Approval evidence from the giving authority (Trust Board / Foundation board / family principal) required", "Grant register report", "Role change", "Approval evidence; receipts", "Draft — not granted"],
        ["DOA-12", "FO Governing Board", "Head of Family Education and Human Development", "Contract trainers and deliver approved education programmes", "[BAND — PLACEHOLDER]", "[BAND — PLACEHOLDER]", "Annual", "Within approved education budget; vetted providers", "Programme report to Council", "Role change", "Contracts; attendance records", "Draft — not granted"],
        ["DOA-13", "FO Governing Board", "DPO", "Data-protection decisions: access requests, retention enforcement, breach containment", "n/a", "n/a", "Annual", "Escalation to Board for regulator notification decisions", "Quarterly DPO report", "Role change", "DPO log; breach file", "Draft — not granted"],
        ["DOA-14", "FO Governing Board", "Head of Risk and Internal Controls", "Control testing, fraud investigations initiation, register reviews", "n/a", "n/a", "Annual", "Findings escalated; sanctions decided by Board/ED per policy", "Quarterly risk report", "Role change", "Test working papers", "Draft — not granted"],
        ["DOA-15", "ED", "Department heads", "Departmental operational decisions within department budgets", "[BAND — PLACEHOLDER]", "[BAND — PLACEHOLDER]", "Annual", "No sub-delegation unless expressly permitted", "Monthly department report", "Role change; budget exhaustion", "Department approval log", "Draft — not granted"],
        ["DOA-16", "Department heads", "Officers/coordinators", "Execute approved cases; prepare payments; file documents", "[BAND — PLACEHOLDER]", "[BAND — PLACEHOLDER]", "Annual", "Approval by approver in matrix before execution; no self-approval", "Case metrics", "Role change", "Case system audit trail", "Draft — not granted"],
        ["DOA-17", "Trust Board", "Two named Trustees jointly", "Approve budgeted Distributions within Deed threshold", "[THRESHOLD — PLACEHOLDER]", "[THRESHOLD — PLACEHOLDER]", "Annual", "Within approved Distribution budget; conflicts checked", "Distribution register", "Board resolution", "Distribution decisions", "Draft — threshold not set"],
        ["DOA-18", "Trust Board", "Investment manager (licensed)", "Manage portfolio within IPS mandate", "[MANDATE — PLACEHOLDER]", "[MANDATE — PLACEHOLDER]", "Per mandate agreement", "IPS compliance; benchmark; reporting; termination rights", "Monthly manager report", "Mandate termination", "Mandate agreement; trade reports", "Draft — manager not appointed"],
        ["DOA-19", "FO Governing Board", "IT/Security lead [ROLE — PLACEHOLDER]", "Security incident containment within approved playbook", "n/a", "n/a", "Annual", "Post-incident report within 48 hours", "Incident register", "Role change", "Incident tickets", "Draft — not granted"],
        ["DOA-20", "FO Governing Board", "Secretariat", "Records management: filing, retention execution, legal-hold application", "n/a", "n/a", "Annual", "Disposal only after retention + legal-hold clearance", "Quarterly records report", "Role change", "Disposal certificates", "Draft — not granted"],
    ]
    widths = [12, 24, 28, 46, 24, 18, 14, 42, 26, 24, 28, 22]
    make_book("BEYU_FAMILY_OFFICE_DELEGATION_OF_AUTHORITY.xlsx",
              "BEYU Family Office — Delegation of Authority Register",
              "No delegation is effective until granted, entered here and within its limits",
              [("Delegation Register", h, rows, widths)])


# ---------------------------------------------------------------------------
# 6. Family Office service catalogue
# ---------------------------------------------------------------------------
def fo_service_catalogue():
    h = ["Service ID", "Department", "Service", "Who may request", "Channel", "Inputs required",
         "Output", "SLA (target)", "Exclusions / limits", "Escalation"]
    rows = [
        ["SV-01", "Family Governance", "Board meeting logistics and papers", "Trust Board Secretary", "Case portal", "Agenda; source documents", "Papers pack + logistics", "Papers out ≥ [14] days pre-meeting", "No fiduciary content drafting", "COO"],
        ["SV-02", "Family Governance", "Council/Assembly meeting support", "Council Chair", "Case portal", "Agenda; membership list", "Meeting pack; minutes draft", "Papers out ≥ [14] days", "Minutes approved by the body itself", "COO"],
        ["SV-03", "Family Governance", "Family directory maintenance", "Family member (opt-in)", "Portal form", "Consent record", "Updated directory", "[5] Business Days", "No third-party disclosure; opt-out honoured", "DPO"],
        ["SV-04", "Family Governance", "Succession dashboard update", "Governance Committee", "Case portal", "Role/term data", "Dashboard report", "Monthly refresh", "No appointment decisions", "COO"],
        ["SV-05", "Family Governance", "Dispute facilitation scheduling", "Any party to a dispute", "Email/portal", "Availability; conflict check", "Scheduled session; papers", "[10] Business Days", "No adjudication; mediation confidentiality", "Ethics Committee"],
        ["SV-06", "Wealth & Planning", "Consolidated wealth report", "Authorised principals", "Case portal", "Data from owner institutions", "Quarterly consolidated report", "Within [15] days of quarter-end", "No advice; data only as authorised", "ED"],
        ["SV-07", "Wealth & Planning", "Liquidity calendar update", "Trust CFO liaison", "Case portal", "Approved plans; tax dates", "Liquidity calendar + alerts", "Refreshed monthly; alerts ≥ [4] weeks ahead", "No movement of funds", "CFO"],
        ["SV-08", "Wealth & Planning", "Adviser coordination pack", "Head of Wealth", "Case portal", "Agenda; performance data", "Adviser meeting pack", "[5] Business Days pre-meeting", "No adviser selection decision", "ED"],
        ["SV-09", "Wealth & Planning", "Estate-planning life-event checklist", "Family member via Head of Wealth", "Case portal", "Life event details", "Checklist + counsel referral", "[5] Business Days", "No legal drafting in-house", "Head of Legal"],
        ["SV-10", "Investment Coordination", "Opportunity screening note", "Investment committee member / Trust officer", "Case portal", "Teaser/summary", "Screening note (pass/watch/decline)", "[5] Business Days", "Screening is not approval", "CIO/Head of Wealth"],
        ["SV-11", "Investment Coordination", "Due-diligence coordination", "Deal sponsor (authorised)", "Case portal", "DD scope; data room access list", "DD plan; issue log; report assembly", "Per deal plan", "No DD sign-off authority", "Investment committee"],
        ["SV-12", "Investment Coordination", "Portfolio monitoring pack", "Trust Board", "Case portal", "Manager reports; custodian data", "Monitoring pack vs IPS", "Monthly by [10] Business Days", "Read-only; no trade instructions", "Head of Wealth"],
        ["SV-13", "Investment Coordination", "Corporate shareholder meeting pack", "Trust Board (as shareholder)", "Case portal", "Company notices; analysis", "Shareholder pack + options note", "≥ [7] days before meeting", "Voting decided by Trustees", "Head of Legal"],
        ["SV-14", "Financial Administration", "Payment preparation", "Department head (approved case)", "Case portal", "Invoice; approval; receipt evidence", "Payment pack for approver", "2 Business Days before run date", "Never self-approved; never executed by preparer", "CFO"],
        ["SV-15", "Financial Administration", "Monthly management accounts", "ED / Governing Board", "System", "Ledger data", "Accounts pack", "Within [10] Business Days of month-end", "n/a", "CFO"],
        ["SV-16", "Financial Administration", "Bank reconciliation", "Finance officer", "System", "Statements; ledger", "Signed reconciliation", "Monthly by [5] Business Days", "Preparer ≠ reviewer", "CFO"],
        ["SV-17", "Financial Administration", "Expense reimbursement processing", "Staff member", "Portal form", "Receipts; pre-approval evidence", "Reimbursement pack", "[10] Business Days", "Policy limits apply [PLACEHOLDER]", "CFO"],
        ["SV-18", "Legal & Compliance", "Contract review coordination", "Department head", "Case portal", "Draft; counterparty; business case", "Legal review status; comments", "Standard [5] / material [10] Business Days", "External counsel decides legal risk", "Head of Legal"],
        ["SV-19", "Legal & Compliance", "Compliance calendar alerts", "All heads", "Automated", "Calendar data", "Alerts at [30/14/7] days", "Automated", "No filing without signatory authority", "Head of Legal"],
        ["SV-20", "Legal & Compliance", "Regulatory watch note", "Head of Legal", "System", "Regulator sources", "Monthly watch note", "Monthly", "No legal advice — flag only", "ED"],
        ["SV-21", "Legal & Compliance", "BO/annual return filing preparation", "Entity officer", "Case portal", "Verified ownership data", "Filing pack for signature", "Per statutory deadline minus [5] days", "No inaccurate filing; signatory executes", "Head of Legal"],
        ["SV-22", "Legal & Compliance", "Insurance schedule maintenance", "CFO", "Case portal", "Policy documents", "Schedule + renewal alerts", "Refreshed monthly", "No coverage decisions", "ED"],
        ["SV-23", "Lifestyle", "Travel planning and booking", "Family member (eligible)", "Portal/email", "Dates; preferences; budget", "Itinerary; bookings", "Standard [3] Business Days; urgent [24] hours", "Policy limits; security review for high-risk", "Head of Lifestyle"],
        ["SV-24", "Lifestyle", "Household service coordination", "Family member (eligible)", "Portal", "Request details; property", "Work order; vendor dispatch", "[2] Business Days", "No property transactions", "Head of Lifestyle"],
        ["SV-25", "Lifestyle", "Property management reporting", "Property owner principal", "Case portal", "Manager reports", "Consolidated property report", "Monthly", "No sale/lease/encumbrance authority", "Head of Lifestyle"],
        ["SV-26", "Lifestyle", "Healthcare administration support", "Family member (consent on file)", "Portal", "Consent; appointment details", "Appointments arranged; claims filed", "[2] Business Days", "No medical advice", "Head of Lifestyle"],
        ["SV-27", "Lifestyle", "Event planning", "Family member / Council", "Case portal", "Brief; budget; guest needs", "Event plan; suppliers", "Per event timeline", "Within approved budget", "COO"],
        ["SV-28", "Philanthropy", "Donation processing", "Giving authority (Trust Board / Foundation board / principal)", "Case portal", "Approval evidence; recipient due diligence", "Payment pack; receipt; ledger entry", "[3] Business Days", "Never without approval evidence; no Foundation funds for family purposes", "Head of Philanthropy"],
        ["SV-29", "Philanthropy", "Grant monitoring report", "Foundation board / family principal", "System", "Grantee reports", "Grant status report", "Quarterly", "No disbursement authority beyond approvals", "Head of Philanthropy"],
        ["SV-30", "Philanthropy", "Recipient due diligence", "Head of Philanthropy", "Case portal", "Recipient identity", "DD note (sanctions/PEP/entity status)", "[5] Business Days", "Enhanced checks for high-risk", "Head of Legal"],
        ["SV-31", "Education", "Financial literacy programme delivery", "Council education lead", "Case portal", "Curriculum; cohort list", "Delivered programme; attendance", "Per annual calendar", "Within approved budget", "Head of Education"],
        ["SV-32", "Education", "Next-gen mentorship matching", "Next-gen participant", "Portal form", "Interests; availability", "Match proposal", "[15] Business Days", "Voluntary participation", "Head of Education"],
        ["SV-33", "Education", "Scholarship administration (approved programmes)", "Beneficiary applicant", "Case portal (forwarded)", "Application; supporting evidence", "Forwarded application to Trustees; tracking", "[5] Business Days to forward", "No approval — Trustees decide", "Head of Education"],
        ["SV-34", "Cross-functional", "Case status enquiry", "Any requester", "Any", "Case ID", "Status update", "[24] hours", "Confidentiality maintained", "COO"],
        ["SV-35", "Cross-functional", "Complaint about a service", "Any requester", "Portal/whistle-blowing line", "Details; evidence", "Acknowledgement; outcome with reasons", "Ack [10] Business Days; outcome [30] Business Days", "No retaliation", "COO → Governing Board"],
    ]
    widths = [10, 20, 34, 30, 14, 30, 34, 28, 40, 18]
    make_book("BEYU_FAMILY_OFFICE_SERVICE_CATALOGUE.xlsx",
              "BEYU Family Office — Service Catalogue",
              "Service lines, eligibility, SLAs and exclusions — Family Office prepares, institutions approve",
              [("Service Catalogue", h, rows, widths)])


# ---------------------------------------------------------------------------
# 7. Family Office SOP register
# ---------------------------------------------------------------------------
def fo_sop_register():
    h = ["SOP ID", "Department", "Process", "Trigger", "Key steps (summary)", "Authority required",
         "Records produced", "Owner", "Version", "Review due", "Status"]
    rows = [
        ["SOP-001", "All", "Case intake, verification and triage (13-step workflow)", "Any request", "Receive → verify identity → verify authority → register → risk-classify → approve → execute → QA → file → report → reconcile → close → audit", "Per case type", "Case file", "COO", "0.1 draft", "Annual", "Draft"],
        ["SOP-002", "All", "Authority verification procedure", "Before any case work", "Check delegations register; check mandate; check approval matrix; refuse if no authority", "Delegation register", "Verification note in case", "Head of Legal", "0.1 draft", "Annual", "Draft"],
        ["SOP-003", "Financial Admin", "Payment preparation and dual execution", "Approved invoice", "3-way match → prepare pack → approver approves → dual execution → post → reconcile", "Matrix approver", "Payment pack; ledger", "CFO", "0.1 draft", "Annual", "Draft"],
        ["SOP-004", "Financial Admin", "Monthly close and reconciliation", "Month-end", "Ledger close → bank rec → register sync → variance analysis → pack", "CFO", "Accounts pack", "CFO", "0.1 draft", "Annual", "Draft"],
        ["SOP-005", "Financial Admin", "Procurement (competitive quotations)", "Spend above threshold", "Spec → quotes → evaluation → conflict check → approval → contract → receipt", "Per Annexure 6", "Procurement file", "COO", "0.1 draft", "Annual", "Draft"],
        ["SOP-006", "Financial Admin", "Vendor onboarding and bank-detail change verification", "New/changed vendor", "Due diligence → sanctions check → known-contact callback for bank changes → approval", "Department head + Finance", "Vendor file", "CFO", "0.1 draft", "Annual", "Draft"],
        ["SOP-007", "Legal & Compliance", "Contract lifecycle", "Contract request", "Draft/receive → review → negotiate → approve → execute → file → obligation tracking", "Per Annexure 6", "Contract register", "Head of Legal", "0.1 draft", "Annual", "Draft"],
        ["SOP-008", "Legal & Compliance", "Statutory filing (BO, annual returns, tax)", "Calendar alert", "Prepare from verified data → signatory approval → file → evidence → register update", "Authorised signatory", "Filing evidence", "Head of Legal", "0.1 draft", "Annual", "Draft"],
        ["SOP-009", "Legal & Compliance", "Regulatory change watch", "Continuous", "Monitor sources → assess impact → memo → policy change proposal → track", "Head of Legal", "Watch note", "Head of Legal", "0.1 draft", "Annual", "Draft"],
        ["SOP-010", "Legal & Compliance", "PDPA data subject request handling", "Request from individual", "Identify → verify → locate data → decide → respond within statutory period → log", "DPO", "DSAR file", "DPO", "0.1 draft", "Annual", "Draft"],
        ["SOP-011", "Legal & Compliance", "Personal data breach response", "Incident detected", "Contain → assess → notify DPO → Board → regulator/data subjects if required → recover → review", "DPO + Board", "Incident file", "DPO", "0.1 draft", "Annual", "Draft"],
        ["SOP-012", "All", "Whistle-blowing intake and triage", "Report received", "Acknowledge → protect reporter → triage → investigate → remediate → close", "Ethics Committee / ARC", "Restricted report file", "Head of Risk", "0.1 draft", "Annual", "Draft"],
        ["SOP-013", "All", "Confidentiality incident handling", "Suspected leak", "Contain → identify scope → assess harm → notify → reinforce controls", "Head of Legal", "Incident file", "Head of Legal", "0.1 draft", "Annual", "Draft"],
        ["SOP-014", "Family Governance", "Board meeting cycle", "Quarterly", "Notice → papers → meeting → minutes → approval → action tracking → archive", "Board Chair", "Minute book", "Secretariat", "0.1 draft", "Annual", "Draft"],
        ["SOP-015", "Family Governance", "Council/Assembly meeting cycle", "Per calendar", "Notice → agenda → papers → meeting → minutes → action/response log", "Council Chair", "Minutes", "Secretariat", "0.1 draft", "Annual", "Draft"],
        ["SOP-016", "Family Governance", "Trustee onboarding", "New trustee appointed", "Due diligence → Sch. 9/10 forms → induction pack → access setup → register update", "Board", "Onboarding file", "Secretariat", "0.1 draft", "Annual", "Draft"],
        ["SOP-017", "Family Governance", "Trustee offboarding and handover", "Resignation/removal/term end", "Notice → handover checklist → access revocation → records return → register update", "Board Chair", "Handover certificate", "Secretariat", "0.1 draft", "Annual", "Draft"],
        ["SOP-018", "Wealth & Planning", "Quarterly consolidated wealth reporting", "Quarter-end", "Request data → validate → consolidate → reconcile to owner records → review → distribute", "Head of Wealth", "Wealth pack", "Head of Wealth", "0.1 draft", "Annual", "Draft"],
        ["SOP-019", "Wealth & Planning", "Liquidity alert", "Forecast shortfall ≥ [4] weeks", "Model → confirm with owner institutions → written alert to Trustees → track response", "Head of Wealth", "Alert memo", "Head of Wealth", "0.1 draft", "Annual", "Draft"],
        ["SOP-020", "Investment Coordination", "Opportunity screening", "New opportunity", "Intake → checklist screen → note (pass/watch/decline) → log", "CIO/Head of Wealth", "Screening note", "Investment team", "0.1 draft", "Annual", "Draft"],
        ["SOP-021", "Investment Coordination", "Due-diligence coordination", "Deal approved for DD", "Plan → data room → workstream scheduling → issue log → assemble professional reports", "Deal sponsor authority", "DD file", "Investment team", "0.1 draft", "Annual", "Draft"],
        ["SOP-022", "Investment Coordination", "Portfolio monitoring and breach escalation", "Monthly", "Collect reports → test vs IPS → flag breach → escalate within [5] days → log", "Head of Wealth", "Monitoring pack", "Investment team", "0.1 draft", "Annual", "Draft"],
        ["SOP-023", "Lifestyle", "Travel booking and duty of care", "Travel request", "Policy check → security review if high-risk → book → traveller tracking → expense capture", "Head of Lifestyle", "Travel file", "Lifestyle team", "0.1 draft", "Annual", "Draft"],
        ["SOP-024", "Lifestyle", "Household maintenance dispatch", "Maintenance request", "Log → triage → quote (if above threshold) → approve → dispatch → verify → close", "Head of Lifestyle", "Work order", "Lifestyle team", "0.1 draft", "Annual", "Draft"],
        ["SOP-025", "Philanthropy", "Donation processing", "Approval received", "Verify approval → recipient DD → payment pack → execute → receipt → ledger → thank", "Giving authority", "Donation file", "Philanthropy team", "0.1 draft", "Annual", "Draft"],
        ["SOP-026", "Philanthropy", "Grant monitoring", "Grant active", "Collect reports → check milestones → flag issues → report quarterly", "Head of Philanthropy", "Grant register", "Philanthropy team", "0.1 draft", "Annual", "Draft"],
        ["SOP-027", "Education", "Programme delivery cycle", "Annual calendar", "Design → budget → contract providers → deliver → evaluate → report", "Head of Education", "Programme file", "Education team", "0.1 draft", "Annual", "Draft"],
        ["SOP-028", "All", "Records retention and disposal", "Quarterly", "Identify expired records → legal-hold check → approve disposal → secure destroy → certificate", "Secretariat + Head of Legal", "Disposal certificates", "Secretariat", "0.1 draft", "Annual", "Draft"],
        ["SOP-029", "All", "Access review (joiners/movers/leavers)", "Monthly + event-driven", "Provision by role → review quarterly → revoke within 24h of role change → evidence", "COO + DPO", "Access review log", "IT/Security lead", "0.1 draft", "Annual", "Draft"],
        ["SOP-030", "All", "NOELIA-assisted sensitive action approval", "Any NOELIA output on sensitive action", "NOELIA drafts/alerts → human verifies → named approver approves within delegation → execute → log", "Named human approver", "Tamper-evident approval log", "Head of Legal", "0.1 draft", "Annual", "Draft"],
        ["SOP-031", "All", "Business continuity activation", "Continuity scenario triggered", "Declare → activate playbook → manual workarounds → recovery → stand-down → review", "ED (or acting)", "Activation log", "COO", "0.1 draft", "Annual", "Draft"],
        ["SOP-032", "All", "KPI and SLA monthly reporting", "Month-end", "Collect metrics → validate → dashboard → exceptions → report to ED/Board", "COO", "KPI pack", "COO", "0.1 draft", "Annual", "Draft"],
    ]
    widths = [10, 20, 40, 24, 60, 26, 26, 18, 10, 12, 10]
    make_book("BEYU_FAMILY_OFFICE_SOP_REGISTER.xlsx",
              "BEYU Family Office — Standard Operating Procedure Register",
              "Index of SOPs — every material activity traceable from request to evidence",
              [("SOP Register", h, rows, widths)])


# ---------------------------------------------------------------------------
# 8. Family Office risk and control register
# ---------------------------------------------------------------------------
def fo_risk_register():
    h = ["Risk ID", "Category", "Risk description", "Likelihood (1–5)", "Impact (1–5)",
         "Inherent rating", "Key controls", "Owner", "Residual (1–5)", "Key risk indicator",
         "Review frequency", "Status"]
    rows = [
        ["FR-001", "Operational", "Service request executed without verified authority", 3, 5, "High",
         "SOP-002 authority verification; delegation register; case system hard-stop; QA sampling", "COO", 2, "% cases with complete authority trail", "Monthly", "Open — controls drafted"],
        ["FR-002", "Financial", "Payment fraud (internal collusion or social engineering)", 3, 5, "High",
         "Segregation of duties; dual authorisation; callback verification; vendor bank-change control; surprise reviews", "CFO", 2, "Number of payment exceptions", "Monthly", "Open — controls drafted"],
        ["FR-003", "Financial", "Payment error (duplicate, wrong payee, wrong amount)", 3, 4, "High",
         "3-way match; duplicate detection analytics; QA check; reconciliation", "CFO", 2, "Duplicate payment attempts", "Monthly", "Open"],
        ["FR-004", "Financial", "Budget overrun / undisclosed commitment", 3, 3, "Medium",
         "Commitment register; budget-vs-actual; approval matrix; contract-before-order", "CFO", 2, "Variance vs budget", "Quarterly", "Open"],
        ["FR-005", "Legal & regulatory", "Missed statutory filing (BO, tax, annual return, PDPC)", 3, 5, "High",
         "Compliance calendar with alerts; evidence-of-filing folder; monthly status to Head of Legal", "Head of Legal", 2, "Filings overdue", "Monthly", "Open"],
        ["FR-006", "Legal & regulatory", "Unlicensed regulated activity (investment advice, custody)", 2, 5, "High",
         "Licensing boundary in Manual Part E; legal review of service catalogue; referral to licensed providers", "Head of Legal", 1, "Complaints/allegations of unlicensed activity", "Quarterly", "Open"],
        ["FR-007", "Legal & regulatory", "Contract signed without review or by unauthorised signatory", 3, 4, "High",
         "Contract lifecycle SOP; signatory list; contract register; QA on executed contracts", "Head of Legal", 2, "Contracts off-register", "Monthly", "Open"],
        ["FR-008", "Privacy", "Unlawful processing of personal data (no PDPA registration/lawful basis)", 3, 5, "High",
         "Data inventory; registration analysis (Q-T-13); consent records; DPO oversight", "DPO", 2, "Data-subject requests; incidents", "Quarterly", "Open — Q-T-13 pending"],
        ["FR-009", "Privacy", "Unlawful cross-border transfer of family/Beneficiary data", 3, 5, "High",
         "Transfer check (Form 7 process as reported); vendor terms; classification controls", "DPO", 2, "Transfer requests without clearance", "Quarterly", "Open"],
        ["FR-010", "Cyber", "Ransomware / destructive attack", 2, 5, "High",
         "Backups (off-site, tested); endpoint protection; patching; MFA; playbook SOP-031", "IT/Security lead", 2, "Restore test success; time to detect", "Quarterly", "Open"],
        ["FR-011", "Cyber", "Business email compromise / payment redirection", 3, 5, "High",
         "Callback verification; MFA; email security; awareness training", "IT/Security lead", 2, "Failed callback attempts", "Monthly", "Open"],
        ["FR-012", "Cyber", "Credential compromise of privileged accounts", 3, 5, "High",
         "Privileged access management; MFA; access reviews; vaulting", "IT/Security lead", 2, "Privileged account review exceptions", "Quarterly", "Open"],
        ["FR-013", "Fraud", "Vendor kickbacks / false invoices", 2, 4, "Medium",
         "Vendor due diligence; competitive quotes; conflict declarations; spend analytics", "Head of Risk", 2, "Single-source justifications count", "Quarterly", "Open"],
        ["FR-014", "Fraud", "Theft of family records or assets (insider)", 2, 5, "High",
         "Least-privilege access; logs; surprise counts; background checks [PLACEHOLDER]; exit process", "Head of Risk", 2, "Access anomalies", "Quarterly", "Open"],
        ["FR-015", "Key person", "Loss/incapacity of Executive Director", 3, 4, "High",
         "Acting arrangements; documented roles; knowledge base; succession plan", "Governing Board", 2, "Days to interim coverage", "Annual", "Open"],
        ["FR-016", "Key person", "Loss of CFO or DPO", 3, 4, "High",
         "Cross-training; acting appointments; external co-sourcing option", "Governing Board", 2, "Cross-trained staff per critical role", "Annual", "Open"],
        ["FR-017", "Technology / AI", "NOELIA bypass attempt (autonomous transfer/approval)", 2, 5, "High",
         "Prohibition list (P.2); human-approval rule (P.3); tamper-evident logs; 10% quarterly sampling", "Head of Legal", 1, "Bypass attempts logged", "Quarterly", "Open — controls designed"],
        ["FR-018", "Technology / AI", "NOELIA confidently wrong output relied upon", 3, 4, "High",
         "Draft-only labelling; human verification; low-confidence fail-safe (P.4); QA sampling", "COO", 2, "Corrections caught in QA", "Quarterly", "Open"],
        ["FR-019", "Reputational", "Media/family dispute exposure through staff indiscretion", 2, 5, "High",
         "Confidentiality policy; NDAs; media protocol (single spokesperson); training", "ED", 2, "Incidents; media enquiries", "Annual", "Open"],
        ["FR-020", "Reputational", "Service failure affecting family trust in the office", 3, 3, "Medium",
         "SLA dashboard; complaints process; satisfaction survey; root-cause review", "COO", 2, "Complaint volume; satisfaction score", "Quarterly", "Open"],
        ["FR-021", "Operational", "Key register (delegations, contracts, BO) out of date", 4, 3, "High",
         "Register hygiene KPI (100% current); quarterly reviews; auto-alerts", "COO", 2, "% register entries current", "Quarterly", "Open"],
        ["FR-022", "Operational", "Vendor failure (critical service provider)", 3, 3, "Medium",
         "Vendor due diligence; SLAs; exit plan; secondary vendor list", "COO", 2, "Vendor SLA breaches", "Annual", "Open"],
        ["FR-023", "Financial", "Cash flow insufficient to fund Family Office operations", 2, 4, "Medium",
         "Budget approval; fee agreements with principals; 3-month reserve target [PLACEHOLDER]", "CFO", 2, "Months of runway", "Quarterly", "Open"],
        ["FR-024", "Legal & regulatory", "Conflict of interest not declared (staff or vendor)", 3, 4, "High",
         "Annual + deal-level declarations; gifts register; quarterly Risk review; sanctions", "Head of Risk", 2, "Undeclared conflicts found", "Quarterly", "Open"],
        ["FR-025", "Legal & regulatory", "AML exposure if Family Office is a reporting person (pending Q-T-06)", 3, 5, "High",
         "Conservative CDD/SANCTIONS screening internally; escalation channel; counsel confirmation pending", "Head of Legal", 3, "Screening hits; escalations", "Monthly", "Open — Q-T-06 pending"],
        ["FR-026", "Operational", "Loss of premises / inability to access records", 2, 4, "Medium",
         "Cloud records; encrypted off-site backups; remote work capability", "COO", 2, "Restore test results", "Annual", "Open"],
        ["FR-027", "Operational", "Pandemic/political disruption to operations", 2, 3, "Medium",
         "Continuity playbook; distributed team; communication tree", "ED", 2, "Scenario exercise completion", "Annual", "Open"],
        ["FR-028", "People", "Harassment/discrimination claim within the office", 2, 4, "Medium",
         "Code of conduct; training; confidential complaints line; investigation SOP", "ED", 2, "Complaints; training completion", "Annual", "Open"],
        ["FR-029", "Financial", "Tax non-compliance of the Family Office itself (PAYE, withholding)", 3, 4, "High",
         "Tax calendar; accountant review; filing evidence folder", "CFO", 2, "Filings on time", "Monthly", "Open"],
        ["FR-030", "Governance", "Family Office exceeds mandate and intrudes on fiduciary decisions", 2, 5, "High",
         "Mandate register; refusal rules; Board reporting; complaints channel to Trust Board", "Governing Board", 1, "Boundary incidents", "Quarterly", "Open"],
    ]
    widths = [9, 16, 52, 12, 11, 12, 56, 16, 11, 30, 13, 24]
    make_book("BEYU_FAMILY_OFFICE_RISK_AND_CONTROL_REGISTER.xlsx",
              "BEYU Family Office — Risk and Control Register",
              "ISO 31000 structure · inherent and residual ratings · owners and indicators",
              [("Risk & Control Register", h, rows, widths)])


# ---------------------------------------------------------------------------
# 9. Family Office implementation roadmap
# ---------------------------------------------------------------------------
def fo_roadmap():
    h = ["Phase", "Workstream", "Activity", "Start (relative)", "End (relative)",
         "Owner", "Dependency", "Deliverable", "Status"]
    rows = [
        ["Phase 1 — Legal feasibility", "Legal", "Instruct counsel on Q-T-01…Q-T-18", "Week 1", "Week 2", "Founder", "Budget approval", "Engagement letter", "Not started"],
        ["Phase 1 — Legal feasibility", "Legal", "Structure opinion (unincorporated vs Cap. 318)", "Week 2", "Week 6", "Counsel", "Engagement", "Structure opinion", "Not started"],
        ["Phase 1 — Legal feasibility", "Tax", "Trust tax opinion (income, distributions, CFT)", "Week 2", "Week 6", "Tax adviser", "Engagement", "Tax opinion", "Not started"],
        ["Phase 1 — Legal feasibility", "Zanzibar", "Zanzibar counsel briefing", "Week 2", "Week 6", "Founder", "Engagement", "Zanzibar note", "Not started"],
        ["Phase 2 — Institutional design", "Design", "Confirm boundaries (Trust/HoldCo/FO/Foundation/NOELIA)", "Week 6", "Week 8", "Founder + counsel", "Structure opinion", "Design sign-off", "Not started"],
        ["Phase 2 — Institutional design", "Design", "Family Office legal form decision (F-08)", "Week 6", "Week 9", "Founder", "Counsel input", "Decision record", "Not started"],
        ["Phase 2 — Institutional design", "Authority", "Set approval bands and reserved-matter thresholds (F-04)", "Week 8", "Week 10", "Founder", "Design sign-off", "Completed matrices", "Not started"],
        ["Phase 3 — Document drafting", "Drafting", "Counsel markup of Documents A/B/C", "Week 9", "Week 14", "Counsel", "Drafts delivered", "Marked-up drafts", "Not started"],
        ["Phase 3 — Document drafting", "Drafting", "Founder completion of placeholders", "Week 12", "Week 16", "Founder", "Markup", "Completed drafts", "Not started"],
        ["Phase 3 — Document drafting", "Technology", "Case system configuration (13-step workflow)", "Week 10", "Week 16", "COO", "Workflow design", "Configured case system", "Not started"],
        ["Phase 3 — Document drafting", "Technology", "NOELIA human-approval controls configuration (Part P)", "Week 12", "Week 18", "Head of Legal + tech", "Policy approval", "Approval workflow + logs", "Not started"],
        ["Phase 4 — Cross-document validation", "QA", "Consistency re-run; authority matrix validation", "Week 14", "Week 17", "Documentation team", "Markup merged", "Updated registers", "Not started"],
        ["Phase 4 — Cross-document validation", "QA", "No-invented-thresholds and no-invented-law sweep", "Week 16", "Week 18", "Counsel + team", "Drafts", "QA sign-off", "Not started"],
        ["Phase 5 — Professional review", "Advisers", "Tax/accounting/AML/data-protection sign-offs", "Week 16", "Week 22", "Advisers", "Opinions", "Sign-off letters", "Not started"],
        ["Phase 6 — Founder decisions", "Decisions", "Decision register walkthrough (F-01…F-14)", "Week 18", "Week 22", "Founder", "Adviser inputs", "Signed decision register", "Not started"],
        ["Phase 7 — Formal approval", "Approval", "Execute Trust Deed; adopt Constitution; approve Manual", "Week 22", "Week 24", "Founder + Trustees + Boards", "All sign-offs", "Executed instruments", "Not started"],
        ["Phase 7 — Formal approval", "Registration", "Incorporation filing (only if elected)", "Week 24", "Week 30", "Trustees", "F-02 election", "RITA receipt/certificate", "Not started — conditional"],
        ["Phase 7 — Formal approval", "Banking", "Open Trust/FO accounts; mandates", "Week 24", "Week 26", "Board", "Executed deed", "Bank mandates", "Not started"],
        ["Phase 8 — Operational establishment", "People", "Recruit core Family Office team", "Week 24", "Week 34", "ED", "F-08 decision", "Contracts; code sign-offs", "Not started"],
        ["Phase 8 — Operational establishment", "Governance", "Constitute committees; activate Council/Assembly plan", "Week 25", "Week 30", "Board", "Adoption", "ToR pack; calendar", "Not started"],
        ["Phase 8 — Operational establishment", "Controls", "Implement registers, approval matrix, payment workflow", "Week 26", "Week 32", "CFO + COO", "Bands set (F-04)", "Control evidence", "Not started"],
        ["Phase 8 — Operational establishment", "Compliance", "BO filings; PDPA registration; compliance calendar live", "Week 26", "Week 34", "Head of Legal", "Entity status", "Filing evidence; PDPC certificate", "Not started"],
        ["Phase 8 — Operational establishment", "Policy", "Adopt IPS, Distribution Policy, risk register, continuity plan", "Week 28", "Week 34", "Board", "Executed deed", "Adopted policies", "Not started"],
        ["Phase 8 — Operational establishment", "Assurance", "First control walkthrough + NOELIA approval audit sample", "Week 34", "Week 38", "Head of Risk", "Systems live", "Walkthrough report", "Not started"],
        ["Phase 9 — Continuous governance", "Assurance", "First annual audit and annual report", "Month 10", "Month 12", "Board + auditor", "Financial year", "Audit report; annual report", "Not started"],
        ["Phase 9 — Continuous governance", "Governance", "Annual review cycle (documents, IPS, policies, KPIs)", "Month 12", "Month 13", "Board", "First year complete", "Review minutes", "Not started"],
        ["Phase 9 — Continuous governance", "People", "Succession rehearsal and refresh training", "Month 12", "Month 14", "Governance Committee", "Committees live", "Drill report; training records", "Not started"],
        ["Phase 9 — Continuous governance", "Regulatory", "Ongoing regulatory monitoring loop", "Month 4", "Continuous", "Head of Legal", "Compliance calendar", "Monthly watch notes", "Not started"],
    ]
    widths = [26, 16, 56, 14, 14, 22, 24, 32, 22]
    make_book("BEYU_FAMILY_OFFICE_IMPLEMENTATION_ROADMAP.xlsx",
              "BEYU Family Office — Implementation Roadmap",
              "Phases 1–9 · indicative sequencing · no phase represented as completed",
              [("Implementation Roadmap", h, rows, widths)])


fo_delegation()
fo_service_catalogue()
fo_sop_register()
fo_risk_register()
fo_roadmap()
