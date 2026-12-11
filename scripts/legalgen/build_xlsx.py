#!/usr/bin/env python3
"""build_xlsx.py — renders the XLSX registers of the BEYU 234-document framework."""
from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import inventory as iv  # noqa: E402

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))

NAVY = "0B1F4D"
GOLD = "D4A017"
AMBER = "FFF2CC"
GREEN = "E2EFDA"
BLUE = "DDEBF7"
GREY = "F2F2F2"
WHITE = "FFFFFF"

TITLE_F = Font(name="Calibri", size=14, bold=True, color=NAVY)
STATUS_F = Font(name="Calibri", size=10, italic=True, color="8B0000")
HEAD_F = Font(name="Calibri", size=10, bold=True, color=WHITE)
HEAD_FILL = PatternFill("solid", fgColor=NAVY)
AMBER_FILL = PatternFill("solid", fgColor=AMBER)
GREEN_FILL = PatternFill("solid", fgColor=GREEN)
BLUE_FILL = PatternFill("solid", fgColor=BLUE)
GREY_FILL = PatternFill("solid", fgColor=GREY)
THIN = Side(style="thin", color="BFBFBF")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)

STATUS_LINE = ("DRAFT — SUBJECT TO LEGAL REVIEW, FOUNDER APPROVAL AND FORMAL EXECUTION. "
               "No document in this workbook is approved, signed, executed or registered.")


def make_book(filename: str, title: str, sheets):
    """sheets: list of (sheet_name, headers, rows, widths)"""
    wb = Workbook()
    wb.remove(wb.active)
    for name, headers, rows, widths in sheets:
        ws = wb.create_sheet(name[:31])
        ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=max(len(headers), 1))
        ws.cell(1, 1, title).font = TITLE_F
        ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=max(len(headers), 1))
        ws.cell(2, 1, STATUS_LINE).font = STATUS_F
        for c, h in enumerate(headers, 1):
            cell = ws.cell(3, c, h)
            cell.font = HEAD_F
            cell.fill = HEAD_FILL
            cell.alignment = Alignment(wrap_text=True, vertical="center")
            cell.border = BORDER
        for r, row in enumerate(rows, 4):
            for c, val in enumerate(row, 1):
                cell = ws.cell(r, c, val)
                cell.alignment = Alignment(wrap_text=True, vertical="top")
                cell.border = BORDER
                cell.font = Font(name="Calibri", size=10)
                if isinstance(val, str) and ("[PLACEHOLDER" in val or val.strip() == "[PLACEHOLDER]"):
                    cell.fill = AMBER_FILL
                elif isinstance(val, str) and val.startswith("[BLANK"):
                    cell.fill = GREY_FILL
                elif isinstance(val, str) and val in ("NOT STARTED", "NOT EXECUTED", "NOT APPROVED",
                                                      "NOT OBTAINED", "NOT ENGAGED", "DEFERRED WITH REASON",
                                                      "NOT YET ENTERED INTO", "DRAFT — NOT YET GRANTED",
                                                      "NONE DECLARED", "CONSOLIDATED", "NOT PLACED",
                                                      "NOT APPLICABLE YET"):
                    cell.fill = BLUE_FILL
                elif isinstance(val, str) and val in ("DRAFTED — LEGAL REVIEW REQUIRED",
                                                      "DRAFTED — REVIEW REQUIRED"):
                    cell.fill = GREEN_FILL
        for i, w in enumerate(widths, 1):
            ws.column_dimensions[get_column_letter(i)].width = w
        ws.freeze_panes = "A4"
        if rows:
            ws.auto_filter.ref = f"A3:{get_column_letter(len(headers))}{3 + len(rows)}"
        ws.row_dimensions[3].height = 30
    out = os.path.join(ROOT, filename)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    wb.save(out)
    return out



def out(doc_id: str) -> str:
    for r in iv.ROWS:
        if r[0] == doc_id:
            return iv.out_name(doc_id, r[2])
    raise KeyError(doc_id)

def num_rows():
    return [r for r in iv.ROWS if r[1]]  # numbered 1..255


def build_master_register():
    rows = []
    for r in sorted(num_rows(), key=lambda x: x[1]):
        _id, n, title, entity, cls, pri, disp, dkey, rel, note = r
        fmt = "XLSX" if disp == "XLSX" else ("DOCX+PDF" if disp in ("FULL", "TEMPLATE", "DEFERRAL", "CONSOLIDATED") else disp)
        if disp == "XLSX":
            status = "DRAFTED — REVIEW REQUIRED"
        elif disp == "DEFERRAL":
            status = "DEFERRED WITH REASON"
        elif disp == "CONSOLIDATED":
            status = "CONSOLIDATED"
        else:
            status = "DRAFTED — LEGAL REVIEW REQUIRED"
        legal_rev = "AWAITING COUNSEL REVIEW"
        rows.append([
            _id, n, title, iv.entity_name(entity), iv.default_jurisdiction(r), cls, pri,
            disp, fmt, iv.out_name(_id, title), status, legal_rev,
            iv.approval_authority(r), iv.legal_review_authority(r), rel, note,
            iv.DIRS[dkey],
        ])
    return rows


def build_dependency_matrix():
    by_id = {r[0]: r for r in iv.ROWS}
    rows = []
    for r in sorted(num_rows(), key=lambda x: x[1]):
        _id, n, title = r[0], r[1], r[2]
        rel = r[8]
        if not rel:
            rows.append([_id, n, title, "—", "—", "No declared dependency"])
            continue
        for t in [x.strip() for x in rel.split(",") if x.strip()]:
            ttitle = by_id.get(t, (None, None, t))[2] if t in by_id else t
            dep = "prerequisite" if t in ("A01", "A02", "B01", "B02", "F02", "F03", "RES") else "related"
            rows.append([_id, n, title, t, ttitle, dep])
    return rows


def build_priority_roadmap():
    phase = {1: "Phase 1 — Foundation (immediate)", 2: "Phase 1 — Foundation (immediate)",
             3: "Phase 2 — Governance build", 4: "Phase 2 — Governance build",
             5: "Phase 3 — Maturation", 6: "Phase 3 — Maturation",
             7: "Phase 4 — Conditional / triggered", 8: "Phase 4 — Conditional / triggered"}
    rows = []
    for p in range(1, 9):
        items = [r for r in sorted(num_rows(), key=lambda x: x[1]) if r[5] == p]
        ids = ", ".join(r[0] for r in items)
        titles = "; ".join(r[2] for r in items)
        rows.append([f"P{p}", phase[p], len(items), ids, titles[:800],
                     "Counsel review before adoption" if p <= 4 else "Trigger-dependent",
                     "NOT STARTED"])
    return rows


COUNSEL_Q = [
    ("Q-T-01", "Route of establishment: incorporation eligibility (incl. 'kinship' basis) under Cap. 318", "HIGH", "Trust establishment"),
    ("Q-T-02", "Validity of the chosen trust form and deed under Tanzanian law", "HIGH", "Trust deed"),
    ("Q-T-03", "Trustee eligibility, residency and disqualification requirements", "HIGH", "Appointments"),
    ("Q-T-04", "Reserved powers enforceability", "MEDIUM", "Deed Sch. 5"),
    ("Q-T-05", "Tax treatment of resident trusts; distribution double-taxation (reported FA 2020 s.9/s.52(2)); controlled foreign trusts (reported s.75)", "HIGH", "Tax"),
    ("Q-T-06", "AML classification of the institutions (reporting persons?)", "HIGH", "AML"),
    ("Q-T-07", "Beneficial ownership obligations for the trust/institutions (G.N. 714/2023)", "HIGH", "BO filing"),
    ("Q-T-08", "Land constraints on trust-held land (Land Act s.20; village land; nominees)", "HIGH", "Assets"),
    ("Q-T-09", "Trustee remuneration, indemnity and insurance limits", "MEDIUM", "Trustee terms"),
    ("Q-T-10", "Investment powers and Cap. 53 limits application", "HIGH", "Investments"),
    ("Q-T-11", "PDPA compliance: registration, DPO, transfers for each institution", "HIGH", "Data protection"),
    ("Q-T-12", "Probate/ intestacy interface; forced heirship questions", "MEDIUM", "Estate"),
    ("Q-T-13", "Zanzibar separation: registries, land, tax, data", "HIGH", "Zanzibar"),
    ("Q-T-14", "Companies Act incorporation, BO and filing specifics", "HIGH", "Corporate"),
    ("Q-T-15", "Family governance bodies' legal personality and limits", "MEDIUM", "Family governance"),
    ("Q-T-16", "Employment law application to Family Office staff (ELRA)", "MEDIUM", "Employment"),
    ("Q-T-17", "E-signature validity for institutional documents", "MEDIUM", "Execution"),
    ("Q-T-18", "Financial services licensing triggers for any group activity", "HIGH", "Licensing"),
]
FOUNDER_D = [
    ("F-01", "Confirm founder legal name against official ID before execution", "OPEN"),
    ("F-02", "Elect establishment route (incorporated vs unincorporated trustees)", "OPEN"),
    ("F-03", "Confirm beneficiary classes and initial eligibility", "OPEN"),
    ("F-04", "Decide Family Office legal form", "OPEN"),
    ("F-05", "Set distribution thresholds and IPS ranges", "OPEN"),
    ("F-06", "Set reserved-matter thresholds for the holding tier", "OPEN"),
    ("F-07", "Confirm share capital structure of the holding company", "OPEN"),
    ("F-08", "Approve family policy set (items 38-48) for adoption", "OPEN"),
    ("F-09", "Confirm registered address for the trust", "OPEN"),
    ("F-10", "Appoint first trustees and protector (if any)", "OPEN"),
    ("F-11", "Decide initial settlement assets", "OPEN"),
    ("F-12", "Approve adviser panel engagements", "OPEN"),
    ("F-13", "Decide insurance programme scope", "OPEN"),
    ("F-14", "Approve implementation roadmap phases", "OPEN"),
]
RISKS = [
    ("R-01", "Trust route invalid/eligibility fails (Q-T-01)", "HIGH", "Counsel opinion before execution"),
    ("R-02", "Distribution double-taxation (reported, unverified)", "HIGH", "Tax opinion before first distribution"),
    ("R-03", "Land title/structure invalidity (s.20 constraints)", "HIGH", "Per-parcel counsel verification"),
    ("R-04", "BO/filing default blocking registry transactions", "MEDIUM", "Filing calendar + evidence"),
    ("R-05", "PDPA non-compliance penalties", "MEDIUM", "Registration assessment + DPO"),
    ("R-06", "AML classification surprises", "MEDIUM", "Q-T-06 opinion; baseline controls now"),
    ("R-07", "Family governance bodies overstepping into institutional decisions", "MEDIUM", "Charter/Code limits + training"),
    ("R-08", "Family Office authority creep", "MEDIUM", "Delegation matrix default-deny"),
    ("R-09", "AI misuse: fabricated citations/approvals", "HIGH", "Items 183-194 controls + QA"),
    ("R-10", "Key-person failure (founder/trustees/director)", "MEDIUM", "Items 210-216 plans"),
    ("R-11", "Data breach of beneficiary/family data", "HIGH", "Items 167-178 controls"),
    ("R-12", "Foreign asset/structure non-compliance", "MEDIUM", "Local counsel gate (items 195-209)"),
]


def build_risk_gaps():
    rows = []
    for q, text, sev, area in COUNSEL_Q:
        rows.append([q, "Counsel question", area, text, sev, "Tanzanian counsel (item 14/adviser register)", "OPEN — AWAITING COUNSEL", ""])
    for f, text, st in FOUNDER_D:
        rows.append([f, "Founder decision", "Governance/structure", text, "HIGH" if f in ("F-01", "F-02", "F-05") else "MEDIUM", "Founder", st, ""])
    for rid, text, sev, mit in RISKS:
        rows.append([rid, "Risk", "Cross-cutting", text, sev, "Trustees/Oversight Committee", "OPEN", mit])
    # gaps from dispositions
    rows.append(["GAP-01", "Gap", "Statutory documents", "Incorporation certificate (item 9) cannot be drafted — authority-issued", "HIGH", "Trustees via counsel", "DEFERRED WITH REASON", "Process pack (item 8) prepared"])
    rows.append(["GAP-02", "Gap", "Tax", "Tax returns (item 147) authority forms — not drafted", "HIGH", "Trustees + tax adviser", "DEFERRED WITH REASON", "Procedure (item 24) prepared"])
    rows.append(["GAP-03", "Gap", "Name approval", "Trust name approval (item 19) is an authority function", "MEDIUM", "Trustees via counsel", "DEFERRED WITH REASON", "Process noted"])
    rows.append(["GAP-04", "Gap", "Evidence", "No document approved/executed/registered yet — full review cycle outstanding", "HIGH", "Founder + counsel", "OPEN", "This framework is draft-only"])
    rows.append(["GAP-05", "Gap", "Enforceability", "Co-founder exit/forfeiture (item 239) and non-compete (item 244) enforceability unverified — Mainland case law not located; Zanzibar position unknown", "HIGH", "Founder + counsel", "OPEN — AWAITING COUNSEL", "M05 cl.7 review table blocks use until answered"])
    rows.append(["GAP-06", "Gap", "Tax", "ESOP option-tax timing: sources conflict (vesting vs exercise) — Income Tax Act Cap. 332 interpretation unverified", "HIGH", "Tax adviser + TRA", "OPEN — AWAITING COUNSEL", "No grant permitted until confirmed (M08 cl.5)"])
    rows.append(["GAP-07", "Gap", "Corporate", "Relationship between shareholders' agreements item 82 (E02) and item 240 (M06) undecided — neither may be signed", "HIGH", "Founder + counsel", "OPEN — FOUNDER DECISION", "Decision to be recorded in DECX"])
    rows.append(["GAP-08", "Gap", "Data protection", "PDPC registration status PENDING before any processing — no claim made; Zanzibar employment text unconsolidated (2005 Act as reported)", "HIGH", "Data protection counsel + Zanzibar advocate", "OPEN — AWAITING COUNSEL", "M17 cl.8; M13 Part B caveat"])
    return rows


def build_approval_register():
    rows = []
    for r in sorted(num_rows(), key=lambda x: x[1]):
        _id, n, title, entity, cls, pri, disp, dkey, rel, note = r
        rows.append([_id, n, title, iv.approval_authority(r), iv.legal_review_authority(r),
                     "NOT APPROVED", "NOT EXECUTED", "—", "—",
                     "Requires counsel mark-up, founder/competent-body approval, then formal execution"])
    return rows


def build_version_register():
    rows = []
    for r in sorted(num_rows(), key=lambda x: x[1]):
        _id, n, title = r[0], r[1], r[2]
        fmt = "XLSX" if r[6] == "XLSX" else ("PPTX+PDF" if r[6] == "PPTX" else "DOCX+PDF")
        rows.append([_id, n, title, "1.0", "2026-12-09", "Drafting framework (agent-assisted)", fmt,
                     "DRAFT", "Initial draft for legal review", "No prior version"])
    # supporting docs
    for sid, stitle in [("RES", "Legal Research Memorandum"), ("QA", "Completeness and QA Report"),
                        ("SOPX", "Family Office SOP Register"), ("RSK", "Institutional Risk and Control Register"),
                        ("RDM", "Legal Implementation Roadmap"), ("DECX", "Legal Information and Decision Register"),
                        ("DOAX", "Family Office Delegation Matrix"),
                        ("CAPX", "Cap Table and Option Register"), ("CCX", "Capital Contribution Register"),
                        ("LFX", "Loan and Financing Register"), ("IPX", "Intellectual Property and Trademark Register"),
                        ("HRX", "Employee and HR Register"), ("PRX", "Privacy Processing Register")]:
        rows.append([sid, 0, stitle, "1.0", "2026-12-09", "Drafting framework (agent-assisted)",
                     "XLSX" if sid != "QA" else "DOCX+PDF", "DRAFT", "Initial draft", "No prior version"])
    return rows


def build_review_register():
    rows = []
    for r in sorted(num_rows(), key=lambda x: x[1])[:40]:
        rows.append([r[0], r[1], r[2], iv.legal_review_authority(r), "AWAITING COUNSEL REVIEW",
                     "—", "—", "—", "Full review cycle pending; not yet submitted to counsel"])
    rows.append(["…", "", "(remaining documents listed in the Master Legal Document Register, item 221 — "
                 "all in the same state: AWAITING COUNSEL REVIEW)", "", "AWAITING COUNSEL REVIEW",
                 "—", "—", "—", f"Same status for all {len(num_rows())} numbered items"])
    return rows


def build_filing_register():
    base = [
        ("FIL-01", "Trust incorporation (Form TI.1 as issued)", "Administrator-General/RITA", "On establishment", "Item 9 certificate", "NOT STARTED", "A08/A09", "Route pending Q-T-01; fee schedule verify"),
        ("FIL-02", "Trust name approval (if required)", "RITA", "Before/with incorporation", "Approval evidence", "NOT STARTED", "A19", "Authority function"),
        ("FIL-03", "Trust TIN registration", "TRA", "After establishment", "TIN certificate", "NOT STARTED", "A20/G16", "Official forms as issued"),
        ("FIL-04", "Trust annual return (incorporated trustees)", "RITA", "Annual — due date [PLACEHOLDER]", "Filed return + receipt", "NOT STARTED", "A24", "Reported fee TZS 100,000 — verify"),
        ("FIL-05", "Company incorporation", "BRELA", "When decided", "Certificate of incorporation", "NOT STARTED", "E01", "External filing — prohibited in this project"),
        ("FIL-06", "Company BO filing / change (reported 30 days)", "BRELA", "On change — [CONFIRM timeline]", "Portal receipt", "NOT STARTED", "H06", "G.N. 714/2023 — verify"),
        ("FIL-07", "Company annual returns", "BRELA", "Annual — [PLACEHOLDER]", "Filed return", "NOT STARTED", "E24/A24 pattern", "Reported block on defaulters — verify"),
        ("FIL-08", "Income tax returns (trust/entities)", "TRA", "Annual — [PLACEHOLDER]", "Filed return + receipt", "NOT STARTED", "G15/G17", "Official forms"),
        ("FIL-09", "PAYE (if employees)", "TRA", "Monthly — [PLACEHOLDER]", "Returns + receipts", "NOT STARTED", "F10/G16", "Threshold confirm"),
        ("FIL-10", "VAT (if registered)", "TRA", "Monthly/quarterly [PLACEHOLDER]", "Returns + receipts", "NOT STARTED", "G16", "Threshold confirm"),
        ("FIL-11", "Withholding tax remittances", "TRA", "Per payment cycle [PLACEHOLDER]", "Receipts", "NOT STARTED", "G09/G15", "Rates verify per advice"),
        ("FIL-12", "PDPC registration (data controller/processor)", "Data Protection Commissioner", "Before processing — [CONFIRM]", "Registration certificate", "NOT STARTED", "H12", "Reported 5-year certificate — verify"),
        ("FIL-13", "PDPC certificate renewal", "Data Protection Commissioner", "3 months before expiry [CONFIRM]", "Renewal evidence", "NOT STARTED", "H12", "Diary entry"),
        ("FIL-14", "Cross-border data transfer approval (Form 7 reported)", "Data Protection Commissioner", "Before transfer [CONFIRM]", "Approval reference", "NOT STARTED", "H21", "Default: no transfer"),
        ("FIL-15", "Land transfers / consents", "Land registry / authorities", "Per transaction", "Registration evidence", "NOT STARTED", "D09/D10", "Fees per GN 448O — verify"),
        ("FIL-16", "Insurance renewals", "Insurers", "Annual [PLACEHOLDER]", "Renewal certificates", "NOT STARTED", "D16/H27", "No policy placed yet"),
        ("FIL-17", "AML reporting (if classified — STR within reported 24h)", "Financial Intelligence unit [CONFIRM]", "On suspicion", "Report reference", "NOT STARTED", "H07", "Q-T-06 pending"),
        ("FIL-18", "Sector licences (HEALTH/FINANCE/AGRICULTURE/UJENZI)", "Sector regulators [CONFIRM]", "Before activity", "Licence", "NOT STARTED", "E22", "No activity before licence"),
        ("FIL-19", "Zanzibar-specific filings (if Zanzibar operations)", "Zanzibar authorities [CONFIRM]", "As applicable", "Evidence", "NOT STARTED", "E21/Q-T-13", "Separate regime"),
        ("FIL-20", "Trust deed amendment filings (incorporated trustees)", "RITA", "On amendment — fee reported TZS 100,000", "Acknowledgement", "NOT STARTED", "A25", "Verify current fee"),
        ("FIL-21", "Trademark filing — Mainland (BRELA, TMSA; 7-year initial term as reported)", "Registrar of Trademarks / BRELA", "On approved adoption + clearance search", "Filing receipt / registration certificate", "NOT STARTED", "M12/IPX", "Evidence-based claims only; fees per current GN schedule [VERIFY]"),
        ("FIL-22", "Trademark filing — Zanzibar (BPRA, Zanzibar Industrial Property Act; 10-year initial term as reported)", "Registrar of Trademarks / BPRA", "On approved adoption + clearance search", "Filing receipt / registration certificate", "NOT STARTED", "M12/IPX", "Separate regime from Mainland [VERIFY]"),
        ("FIL-23", "Zanzibar employment contract attestation (s.46 as reported)", "Zanzibar labour officer", "Before employment commences", "Attested contract", "NOT STARTED", "M13", "No Zanzibar start without attestation"),
        ("FIL-24", "Share allotment / capital increase filings (return of allotments; Form 68 where authorised capital increases)", "BRELA", "On allotment / increase [window VERIFY]", "Filed return / form receipt", "NOT STARTED", "M06/M07/E03", "Companies Act Cap. 212 — verify current forms"),
    ]
    return [list(b) for b in base]


def build_contract_register():
    rows = []
    contract_items = [r for r in num_rows() if r[6] == "TEMPLATE" and r[0][0] in "ACDEFJHM"]
    for r in contract_items:
        rows.append([r[0], r[1], r[2], iv.entity_name(r[3]), "—", "—", "—", "NOT YET ENTERED INTO",
                     "—", "Template drafted; execution only on trigger with counsel review",
                     "Item 230 register line"])
    return rows


def build_adviser_register():
    adv = [
        ("ADV-01", "Tanzanian advocate — trust & governance", "Trust deed/constitution review, Cap. 318 route, Q-T-01..04", "NOT ENGAGED", "Engagement per item 117", "Priority 1"),
        ("ADV-02", "Tax adviser (Cap. 332)", "Q-T-05, distribution treatment, registrations", "NOT ENGAGED", "Item 117", "Priority 1"),
        ("ADV-03", "Zanzibar counsel", "Q-T-13 — Zanzibar registries/land/tax", "NOT ENGAGED", "Item 117", "Priority 2"),
        ("ADV-04", "Companies/transactions counsel", "Holding tier, SHA, BO filings (Q-T-14)", "NOT ENGAGED", "Item 117", "Priority 2"),
        ("ADV-05", "Data protection counsel/consultant", "PDPA registration, DPO, transfers (Q-T-11)", "NOT ENGAGED", "Item 117", "Priority 2"),
        ("ADV-06", "AML adviser", "Classification opinion (Q-T-06)", "NOT ENGAGED", "Item 117", "Priority 2"),
        ("ADV-07", "External auditor", "Annual audit engagement (item 143)", "NOT ENGAGED", "Item 143 agreement", "Priority 3"),
        ("ADV-08", "Valuer(s)", "Real estate/material asset valuations (item 62)", "NOT ENGAGED", "Item 117", "Priority 3"),
        ("ADV-09", "Insurance broker", "Programme placement (items 75/182)", "NOT ENGAGED", "Item 119", "Priority 3"),
        ("ADV-10", "Foreign jurisdiction counsel", "Item 207 opinions — per country when triggered", "NOT ENGAGED", "Item 117", "Trigger-based"),
        ("ADV-11", "Investment manager/custodian", "IPS implementation (items 64-67) — if appointed", "NOT ENGAGED", "Items 64-67", "Priority 3"),
        ("ADV-12", "Mediator/panel roster", "Family dispute ladder (item 42)", "NOT ENGAGED", "As needed", "Priority 3"),
        ("ADV-13", "Translation professional", "Kiswahili translation after counsel review (controlling English)", "NOT ENGAGED", "After legal review", "Post-review"),
        ("ADV-14", "Capital markets counsel (Cap. 79)", "Fundraising exemption for pitch deck/term sheet (items 253/255); prospectus triggers", "NOT ENGAGED", "Item 117", "Before any investor approach"),
        ("ADV-15", "Employee share plans / tax adviser", "ESOP design, PAYE timing on vesting/exercise (item 242) — TRA confirmation", "NOT ENGAGED", "Item 143 engagement", "Before any option grant"),
    ]
    return [list(a) for a in adv]


def build_delegation_matrix():
    rows = [
        ("DEL-01", "Family Office", "Prepare payment packets for review", "Any institution", "Prepare only — no approval", "DRAFT — NOT YET GRANTED", "Item 139 matrix", "Revocable"),
        ("DEL-02", "Family Office", "Maintain registers (document, contract, filing)", "All", "Data entry with evidence", "DRAFT — NOT YET GRANTED", "Items 221/230/231", "Revocable"),
        ("DEL-03", "Family Office", "File routine statutory returns", "Companies/Trust", "Prepare + submit ONLY on written institutional instruction", "DRAFT — NOT YET GRANTED", "Item 156/231", "Revocable; filings external"),
        ("DEL-04", "Family Office", "Correspond with advisers", "All", "Scheduling, papers; no instructions to counsel without authority", "DRAFT — NOT YET GRANTED", "Item 117", "Revocable"),
        ("DEL-05", "Family Office", "Beneficiary intake & completeness check", "Trust", "Intake only — no decisions", "DRAFT — NOT YET GRANTED", "Item 36", "Revocable"),
        ("DEL-06", "Family Office", "Investment administration (data, reports)", "Trust", "No investment decisions", "DRAFT — NOT YET GRANTED", "Item 121", "Revocable"),
        ("DEL-07", "Family Office", "Approve distributions", "Trust", "PROHIBITED — never delegable", "NOT GRANTED (prohibited)", "Deed cl. reserved", "N/A"),
        ("DEL-08", "Family Office", "Appoint/remove trustees or directors", "All", "PROHIBITED — never delegable", "NOT GRANTED (prohibited)", "Instruments", "N/A"),
        ("DEL-09", "Family Office", "Approve related-party transactions", "All", "PROHIBITED — never delegable", "NOT GRANTED (prohibited)", "Items 77/99", "N/A"),
        ("DEL-10", "Family Office", "Move money between accounts", "All", "PROHIBITED except payment execution within approved packets", "NOT GRANTED (prohibited)", "Items 138/139", "N/A"),
        ("DEL-11", "NOELIA/HIVE", "Any authority in this matrix", "All", "PROHIBITED — capability holds no authority", "NOT GRANTED (prohibited)", "Item 183", "N/A"),
        ("DEL-12", "Family Council", "Bind institutions", "All", "PROHIBITED — recommendations only", "NOT GRANTED (prohibited)", "Item 29 cl.6", "N/A"),
    ]
    return [list(r) for r in rows]


def build_service_catalogue():
    svc = [
        ("SVC-01", "Governance secretariat", "Meeting scheduling, papers, minutes support", "Family Council/Assembly; boards (support)", "[SLA — PLACEHOLDER]", "Institutional", "DRAFTED — REVIEW REQUIRED"),
        ("SVC-02", "Statutory filing preparation", "Prepare filing packs; submit on instruction", "Trust/companies", "[SLA — PLACEHOLDER]", "Institutional", "DRAFTED — REVIEW REQUIRED"),
        ("SVC-03", "Financial administration", "Bookkeeping, reconciliations, payment preparation", "Trust/Family Office", "[SLA — PLACEHOLDER]", "Institutional", "DRAFTED — REVIEW REQUIRED"),
        ("SVC-04", "Budgeting & reporting packs", "Draft budgets and management packs", "All", "[SLA — PLACEHOLDER]", "Institutional", "DRAFTED — REVIEW REQUIRED"),
        ("SVC-05", "Audit & tax liaison", "Coordinate auditors/advisers; assemble evidence", "Trust/companies", "[SLA — PLACEHOLDER]", "Institutional", "DRAFTED — REVIEW REQUIRED"),
        ("SVC-06", "Register maintenance", "Authoritative register upkeep with evidence", "All", "[SLA — PLACEHOLDER]", "Institutional", "DRAFTED — REVIEW REQUIRED"),
        ("SVC-07", "Contract administration", "Contract register, renewals, obligations tracking", "All", "[SLA — PLACEHOLDER]", "Institutional", "DRAFTED — REVIEW REQUIRED"),
        ("SVC-08", "Compliance calendar management", "Deadlines, reminders, status reporting", "All", "[SLA — PLACEHOLDER]", "Institutional", "DRAFTED — REVIEW REQUIRED"),
        ("SVC-09", "Beneficiary administration intake", "Receipt, completeness, tracking of requests", "Trust", "[SLA — PLACEHOLDER]", "Restricted", "DRAFTED — REVIEW REQUIRED"),
        ("SVC-10", "Investment administration support", "Data, reports, IPS logistics", "Trust", "[SLA — PLACEHOLDER]", "Institutional", "DRAFTED — REVIEW REQUIRED"),
        ("SVC-11", "Risk & continuity coordination", "Plans, tests, incident coordination", "All", "[SLA — PLACEHOLDER]", "Institutional", "DRAFTED — REVIEW REQUIRED"),
        ("SVC-12", "Data protection operations", "Consent records, requests, breach intake", "All", "[SLA — PLACEHOLDER]", "Restricted", "DRAFTED — REVIEW REQUIRED"),
        ("SVC-13", "NOELIA/HIVE oversight support", "Capability registry, logs, incident intake", "Family Office", "[SLA — PLACEHOLDER]", "Confidential", "DRAFTED — REVIEW REQUIRED"),
        ("SVC-14", "Education programme logistics", "Sessions, materials, records", "Family", "[SLA — PLACEHOLDER]", "Internal", "DRAFTED — REVIEW REQUIRED"),
        ("SVC-15", "Heritage programme support", "Archive, oral history logistics", "Family", "[SLA — PLACEHOLDER]", "Internal", "DRAFTED — REVIEW REQUIRED"),
        ("SVC-16", "Philanthropy coordination", "Due diligence, paperwork, monitoring", "Family/Foundation (if mandated)", "[SLA — PLACEHOLDER]", "Confidential", "DRAFTED — REVIEW REQUIRED"),
        ("SVC-17", "Business development coordination", "Screening, diligence coordination", "Companies", "[SLA — PLACEHOLDER]", "Confidential", "DRAFTED — REVIEW REQUIRED"),
        ("SVC-18", "Lifestyle services", "Approved personal coordination", "Family members", "[SLA — PLACEHOLDER]", "Restricted", "DRAFTED — REVIEW REQUIRED"),
        ("SVC-19", "Adviser panel coordination", "Scheduling, papers, follow-up", "All", "[SLA — PLACEHOLDER]", "Confidential", "DRAFTED — REVIEW REQUIRED"),
        ("SVC-20", "Records & continuity", "Backups, retrieval, disaster recovery ops", "All", "[SLA — PLACEHOLDER]", "Institutional", "DRAFTED — REVIEW REQUIRED"),
        ("SVC-21", "Payments execution (within approvals)", "Execute approved payment packets", "Trust/Family Office", "[SLA — PLACEHOLDER]", "Restricted", "DRAFTED — REVIEW REQUIRED"),
        ("SVC-22", "Insurance administration", "Renewal diary, claims support", "All", "[SLA — PLACEHOLDER]", "Institutional", "DRAFTED — REVIEW REQUIRED"),
        ("SVC-23", "Property administration support", "Manager liaison, reports", "Trust properties", "[SLA — PLACEHOLDER]", "Confidential", "DRAFTED — REVIEW REQUIRED"),
        ("SVC-24", "Training & induction support", "Onboarding, policy briefings", "All", "[SLA — PLACEHOLDER]", "Internal", "DRAFTED — REVIEW REQUIRED"),
        ("SVC-25", "Complaints administration", "Intake, tracking, responses (support)", "Family Office/family", "[SLA — PLACEHOLDER]", "Confidential", "DRAFTED — REVIEW REQUIRED"),
        ("SVC-26", "Benefit/entitlement tracking (trust)", "Track trustee decisions (no discretion)", "Trust", "[SLA — PLACEHOLDER]", "Restricted", "DRAFTED — REVIEW REQUIRED"),
        ("SVC-27", "Digital workplace administration", "Accounts, devices, access lifecycle", "Family Office", "[SLA — PLACEHOLDER]", "Confidential", "DRAFTED — REVIEW REQUIRED"),
        ("SVC-28", "Document production & version control", "Drafting support, registers, QA", "All", "[SLA — PLACEHOLDER]", "Institutional", "DRAFTED — REVIEW REQUIRED"),
        ("SVC-29", "Entity administration support", "Board packs, statutory registers prep", "Companies", "[SLA — PLACEHOLDER]", "Institutional", "DRAFTED — REVIEW REQUIRED"),
        ("SVC-30", "Exit/close-out support", "Transition assistance on termination", "All", "[SLA — PLACEHOLDER]", "Institutional", "DRAFTED — REVIEW REQUIRED"),
    ]
    return [list(s) for s in svc]


def build_financial_matrix():
    rows = [
        ("FM-01", "Expense up to [BAND A — PLACEHOLDER]", "Prepare", "Department lead", "Finance verification", "Dual bank authorisation", "Item 139"),
        ("FM-02", "Expense [BAND A+1]–[BAND B — PLACEHOLDER]", "Prepare", "Director", "Finance verification", "Dual bank authorisation", "Item 139"),
        ("FM-03", "Expense above [BAND B — PLACEHOLDER]", "Prepare", "Trustees/board per entity", "Finance + counsel if material", "Dual bank authorisation", "Item 136"),
        ("FM-04", "Any payment to a trustee/beneficiary", "Prepare", "Disinterested trustees per Deed", "Conflict check", "Dual authorisation", "Deed + items 36/77"),
        ("FM-05", "Related-party payment (any value)", "Prepare", "Independent approval per items 77/99", "Benchmark attached", "Dual authorisation", "Items 77/99"),
        ("FM-06", "Investment purchase/sale", "Prepare", "Trustees per IPS", "Manager involved per mandate", "Dual authorisation", "Items 63-66"),
        ("FM-07", "Emergency payment E1 up to [X — PLACEHOLDER]", "Prepare", "Two signatories (item 219)", "Log entry", "Dual authorisation", "Item 219"),
        ("FM-08", "Emergency payment E2 [X+1]–[Y — PLACEHOLDER]", "Prepare", "Chair + signatory", "Log + next-meeting review", "Dual authorisation", "Item 219"),
        ("FM-09", "Emergency payment E3 above [Y — PLACEHOLDER]", "Prepare", "Full trustee/board process", "No shortcut", "Dual authorisation", "Item 219"),
        ("FM-10", "Self-approval of own payment/expense", "—", "PROHIBITED", "—", "PROHIBITED", "Item 139"),
        ("FM-11", "Family Office budget line spend within approved budget", "Prepare", "Director", "Budget check", "Dual authorisation", "Items 119/120"),
        ("FM-12", "Payroll", "Prepare", "Director", "Budget check", "Dual authorisation", "Item 114"),
        ("FM-13", "Charitable/grant payment", "Prepare", "Per item 46 authority", "Due diligence complete", "Dual authorisation", "Items 46/125"),
        ("FM-14", "Bank signatory/account change", "Prepare", "Resolution required (items 21/118)", "—", "Bank dual control", "Items 21/118"),
        ("FM-15", "Guarantee/security issuance", "Prepare", "Per item 100 matrix", "Legal review", "Board/shareholders", "Item 100"),
    ]
    return [list(r) for r in rows]


def build_compliance_calendar():
    return build_filing_register()  # same obligation spine; renamed columns handled by caller


def build_ai_capability():
    rows = [
        ("CAP-01", "Summarise internal governance documents", "Family Office", "Approved list only", "Human spot-check", "ALLOWED (draft)", "Item 183"),
        ("CAP-02", "Draft documents/policies for human review", "Family Office", "No final output without review", "Mandatory human review", "ALLOWED (draft)", "Items 183/191"),
        ("CAP-03", "Research with source retrieval", "Family Office", "Sources must be real and checked", "Citation verification", "ALLOWED (draft)", "Items 191/207"),
        ("CAP-04", "Analyse non-restricted operational data", "Family Office", "No Restricted data", "Scope check", "ALLOWED (draft)", "Item 185"),
        ("CAP-05", "Prepare payment packets", "Finance staff", "No approval, no execution", "Human approval per item 192", "ALLOWED (draft)", "Item 184"),
        ("CAP-06", "Execute payments / move funds", "—", "PROHIBITED", "N/A", "NOT ALLOWED", "Item 183 cl.4.1"),
        ("CAP-07", "Approve distributions/appointments/waivers", "—", "PROHIBITED", "N/A", "NOT ALLOWED", "Item 183 cl.4.2-4.3"),
        ("CAP-08", "Determine beneficiary eligibility", "—", "PROHIBITED", "N/A", "NOT ALLOWED", "Item 183 cl.4.4"),
        ("CAP-09", "Sign or apply signatures to documents", "—", "PROHIBITED", "N/A", "NOT ALLOWED", "Item 183 cl.4.3"),
        ("CAP-10", "Communicate externally as an institution", "—", "PROHIBITED", "N/A", "NOT ALLOWED", "Item 183 cl.4.6"),
        ("CAP-11", "Invent legal citations/fees/legislation", "—", "PROHIBITED", "N/A", "NOT ALLOWED", "Item 183 cl.4.7"),
        ("CAP-12", "Make final people decisions (hire/discipline)", "—", "PROHIBITED (recommendations only)", "Human decides", "NOT ALLOWED", "Item 183 cl.4.5"),
        ("CAP-13", "Change its own permissions/logs", "—", "PROHIBITED", "N/A", "NOT ALLOWED", "Item 188 cl.3.2"),
        ("CAP-14", "Act across institutions with one token", "—", "PROHIBITED (institution-tagged)", "N/A", "NOT ALLOWED", "Item 188 cl.3.4"),
        ("CAP-15", "Access Restricted data by default", "—", "PROHIBITED without explicit approval", "Human Oversight Owner", "NOT ALLOWED", "Items 185/192"),
    ]
    return [list(r) for r in rows]


def build_ai_risk():
    rows = [
        ("AIR-01", "Hallucinated legal citation relied upon", "High", "Medium", "Citation verification; counsel review (items 191/184)", "Human Oversight Owner", "OPEN", "Item 189"),
        ("AIR-02", "Fabricated claim of approval/registration in output", "High", "Medium", "QA checks; status-label enforcement", "Human Oversight Owner", "OPEN", "Item 189"),
        ("AIR-03", "Restricted data exposure via prompt/output", "High", "Medium", "Classification gate; no Restricted inputs (item 185)", "Human Oversight Owner", "OPEN", "Item 189"),
        ("AIR-04", "Agent executes beyond bounds", "High", "Low", "Allow-lists; kill switch (item 188)", "Operators", "OPEN", "Item 189"),
        ("AIR-05", "Approval bypass (auto-proceed)", "High", "Low", "System blocks; logs (items 184/187)", "IT + Oversight", "OPEN", "Item 189"),
        ("AIR-06", "Vendor/model change degrades controls", "Medium", "Medium", "Re-assessment gate (item 194)", "Human Oversight Owner", "OPEN", "Item 189"),
        ("AIR-07", "Cross-border processing without approval", "High", "Low", "Default-deny providers; location checks (items 176/194)", "Privacy contact", "OPEN", "Item 189"),
        ("AIR-08", "Unlogged sensitive action", "High", "Low", "Append-only logs; sample audits (item 187)", "Audit function", "OPEN", "Item 189"),
        ("AIR-09", "Deepfake-based fraud instruction", "High", "Low", "Out-of-band verification; no voice-only authority (item 152)", "Finance lead", "OPEN", "Item 189"),
        ("AIR-10", "Over-reliance / rubber-stamp approvals", "Medium", "Medium", "Review-quality audits; escalation culture", "Human Oversight Owner", "OPEN", "Item 189"),
        ("AIR-11", "IP infringement in generated content", "Medium", "Medium", "Originality checks; licence review", "Family Office Director", "OPEN", "Item 189"),
        ("AIR-12", "Service outage disrupting operations", "Medium", "Medium", "Manual workarounds (item 213); exit path (item 194)", "IT lead", "OPEN", "Item 189"),
    ]
    return [list(r) for r in rows]


def build_authorization_matrix():
    rows = [
        ("AUTH-01", "Routine vendor payment within budget", "Finance preparer", "Department head", "Director", "Matrix item 139", "Logged"),
        ("AUTH-02", "Payment above [BAND — PLACEHOLDER]", "Finance preparer", "Director", "Trustees/board", "Item 136", "Logged + minutes"),
        ("AUTH-03", "Distribution payment", "Finance preparer", "Trustee panel per Deed", "All trustees as Deed requires", "Deed + item 36", "Minutes required"),
        ("AUTH-04", "New vendor onboarding above [X]", "Requester", "Department head", "Director", "Items 119/160", "KYC pack"),
        ("AUTH-05", "Contract execution above [X]", "Requester", "Director", "Counsel review + Director/board", "Items 128/117", "Signed copy"),
        ("AUTH-06", "Bank mandate change", "Requester", "—", "Resolution (trustees/Oversight)", "Items 21/118", "Resolution + bank"),
        ("AUTH-07", "Access grant to Restricted data", "System owner", "Human Oversight Owner", "Trustees for trust data", "Item 178", "Logged"),
        ("AUTH-08", "NOELIA/HIVE sensitive action release", "Operator", "Human approver per matrix", "Oversight Owner for high severity", "Item 184", "Approval log"),
        ("AUTH-09", "Kill-switch activation (AI)", "Operator", "Oversight Owner", "Director informed", "Item 188", "Incident log"),
        ("AUTH-10", "External statement/announcement", "Drafting", "Communications lead", "Competent body chair", "Item 214", "Approved copy"),
        ("AUTH-11", "Emergency payment E1/E2", "As available", "Per item 219 band", "Retrospective review", "Item 219", "Emergency log"),
        ("AUTH-12", "Self-approval", "—", "PROHIBITED", "PROHIBITED", "Item 139", "N/A"),
    ]
    return [list(r) for r in rows]


def build_country_register():
    rows = [
        ("CTR-01", "Tanzania (Mainland)", "Companies: BRELA incorporation, BO, annual returns", "Companies Act Cap. 212; G.N. 714/2023 [VERIFY]", "HOLDING/entities", "Owners per entity", "NOT STARTED", "Q-T-14"),
        ("CTR-02", "Tanzania (Mainland)", "Trust: incorporation (if elected), annual returns", "Cap. 318 [route Q-T-01]", "TRUST", "Trustees", "NOT STARTED", "A08/A24"),
        ("CTR-03", "Tanzania (Mainland)", "Tax: income tax, withholding, PAYE/VAT as applicable", "Cap. 332; TAA Cap. 438 [VERIFY]", "All", "Trustees/directors", "NOT STARTED", "G15"),
        ("CTR-04", "Tanzania (Mainland)", "Data protection: registration, DPO, transfers", "PDPA 2022; G.N. 449C [VERIFY]", "All", "Privacy contact", "NOT STARTED", "H12"),
        ("CTR-05", "Tanzania (Mainland)", "AML: classification + baseline controls", "AMLA Cap. 423; G.N. 397/2022 [VERIFY]", "All", "Adviser + MLRO role", "NOT STARTED", "H07/Q-T-06"),
        ("CTR-06", "Tanzania (Mainland)", "Land: transfers, registrations, consents", "Land Act Cap. 118 s.20 etc. [VERIFY]", "TRUST (assets)", "Trustees", "NOT STARTED", "D09/D10"),
        ("CTR-07", "Zanzibar", "All Zanzibar-specific registries, land, tax, data", "Separate regime [Q-T-13]", "If Zanzibar operations", "Per entity", "NOT APPLICABLE YET", "E21/Q-T-13"),
        ("CTR-08", "Foreign country: [COUNTRY — PLACEHOLDER]", "Local ownership/tax/succession/data rules", "Local counsel opinion required (item 207)", "TRUST/individuals", "Local counsel", "NOT APPLICABLE YET", "Items 195-209"),
        ("CTR-09", "Foreign country: [COUNTRY — PLACEHOLDER]", "(as above)", "Local counsel opinion required", "As applicable", "Local counsel", "NOT APPLICABLE YET", "Items 195-209"),
    ]
    return [list(r) for r in rows]


def build_sop_register():
    sops = [
        ("SOP-01", "Monthly close", "Finance", "Item 134 checklist", "Monthly", "Finance lead", "DRAFTED — REVIEW REQUIRED"),
        ("SOP-02", "Payment packet preparation", "Finance", "Item 139 steps", "On demand", "Finance staff", "DRAFTED — REVIEW REQUIRED"),
        ("SOP-03", "Meeting pack production", "Governance", "Item 48 procedures", "Per cycle", "Secretariat", "DRAFTED — REVIEW REQUIRED"),
        ("SOP-04", "Minutes drafting & approval", "Governance", "Item 48", "Per meeting", "Secretary", "DRAFTED — REVIEW REQUIRED"),
        ("SOP-05", "Filing preparation & submission", "Legal support", "Items 156/231", "Per deadline", "Legal support", "DRAFTED — REVIEW REQUIRED"),
        ("SOP-06", "Register update with evidence", "All", "Item 175 discipline", "On event", "Register owners", "DRAFTED — REVIEW REQUIRED"),
        ("SOP-07", "New vendor onboarding", "Finance/Ops", "Items 119/160", "On need", "Dept head", "DRAFTED — REVIEW REQUIRED"),
        ("SOP-08", "Access provisioning/revocation", "IT", "Item 178", "Join/move/leave", "IT lead", "DRAFTED — REVIEW REQUIRED"),
        ("SOP-09", "AI capability change", "Technology", "Items 189/194", "On change", "Oversight Owner", "DRAFTED — REVIEW REQUIRED"),
        ("SOP-10", "Incident intake & triage", "Risk", "Items 171/193", "On incident", "Oversight Owner", "DRAFTED — REVIEW REQUIRED"),
        ("SOP-11", "Beneficiary request intake", "Family Services", "Item 36", "On request", "Intake staff", "DRAFTED — REVIEW REQUIRED"),
        ("SOP-12", "Emergency payment", "Finance", "Item 219", "On emergency", "Signatories", "DRAFTED — REVIEW REQUIRED"),
        ("SOP-13", "Bank reconciliation", "Finance", "Item 134", "Monthly", "Finance (preparer≠approver)", "DRAFTED — REVIEW REQUIRED"),
        ("SOP-14", "Insurance renewal", "Risk", "Item 182/231", "Annual", "Risk lead", "DRAFTED — REVIEW REQUIRED"),
        ("SOP-15", "Contract renewal/obligation check", "Legal support", "Item 230", "Monthly", "Legal support", "DRAFTED — REVIEW REQUIRED"),
        ("SOP-16", "Board/trustee resolution production", "Secretariat", "Item 10 pattern", "On need", "Secretary", "DRAFTED — REVIEW REQUIRED"),
        ("SOP-17", "Backup & restore test", "IT", "Item 217", "Quarterly/annual", "IT lead", "DRAFTED — REVIEW REQUIRED"),
        ("SOP-18", "Privacy request handling", "Privacy", "Item 167", "On request", "Privacy contact", "DRAFTED — REVIEW REQUIRED"),
        ("SOP-19", "Whistleblowing intake", "Compliance", "Item 165", "On report", "Designated officer", "DRAFTED — REVIEW REQUIRED"),
        ("SOP-20", "Continuity test", "Risk", "Item 220", "Semi-annual", "Risk lead", "DRAFTED — REVIEW REQUIRED"),
    ]
    return [list(s) for s in sops]


def build_risk_register():
    rows = []
    for rid, text, sev, mit in RISKS:
        rows.append([rid, "Legal/institutional", text, sev, "Medium", "OPEN", "Mitigation: " + mit,
                     "Trustees/Oversight Committee", "Quarterly", "Item 226"])
    extra = [
        ("RSK-13", "Operational", "Register drift (registers disagree with reality)", "High", "Medium", "OPEN", "Quarterly register audits", "Family Office Director", "Quarterly", "Item 221"),
        ("RSK-14", "Operational", "Missed statutory deadline", "High", "Medium", "OPEN", "Calendar + reminders + escalation", "Legal support", "Monthly", "Item 158"),
        ("RSK-15", "Fraud", "Payment diversion / BEC fraud", "High", "Low", "OPEN", "Call-back verification; dual control", "Finance lead", "Continuous", "Item 152"),
        ("RSK-16", "Financial", "Liquidity shortfall vs commitments", "Medium", "Medium", "OPEN", "Cash forecast; commitment log", "Finance lead", "Monthly", "Item 137"),
        ("RSK-17", "People", "Family Office Director departure", "Medium", "Medium", "OPEN", "Deputy; succession list", "Oversight Committee", "Annual", "Item 213"),
        ("RSK-18", "Reputational", "Leak of family/beneficiary information", "High", "Low", "OPEN", "Classification; access; training", "All owners", "Continuous", "Item 174"),
        ("RSK-19", "Governance", "Founder reserved-power lapse handled incorrectly", "High", "Low", "OPEN", "Item 210 plan; counsel confirmation", "Trustees", "On event", "Item 210"),
        ("RSK-20", "Strategic", "Sector licensing delay blocks operations", "Medium", "Medium", "OPEN", "Licence-first gate (item 22)", "Boards", "Per sector", "E22"),
    ]
    rows.extend([list(r) for r in extra])
    return rows


def build_roadmap():
    stages = [
        ("ST-01", "Stage 1 — Legal review of foundation instruments", "Trust deed/constitution; charter; governance code; FO constitution/manual; research memo", "ADV-01, ADV-02", "Q-T-01..05", "Counsel review cycle", "NOT STARTED"),
        ("ST-02", "Stage 2 — Founder decisions", "F-01..F-14 decisions recorded and approved", "Founder", "ST-01", "Decision register updates", "NOT STARTED"),
        ("ST-03", "Stage 3 — Family governance adoption", "Items 27-49 adopted by family bodies", "Family Council", "ST-01, ST-02", "Assembly resolution", "NOT STARTED"),
        ("ST-04", "Stage 4 — Establishment route execution", "Cap. 318 route (if elected): forms, certificate, TIN, address", "Trustees + ADV-01", "ST-01, ST-02", "External filing (outside this project)", "NOT STARTED"),
        ("ST-05", "Stage 5 — Banking & first assets", "Accounts (items 21-22); initial settlement (items 5-7, 26)", "Trustees", "ST-04", "Verified asset particulars", "NOT STARTED"),
        ("ST-06", "Stage 6 — Corporate tier", "HoldCo constitution/SHA/registers (items 81-104)", "Founder + ADV-04", "ST-02", "BRELA filing (outside this project)", "NOT STARTED"),
        ("ST-07", "Stage 7 — Family Office stand-up", "Legal form (F-08); mandates (item 109); staffing (item 114)", "Founder + Oversight", "ST-02", "Budget approval", "NOT STARTED"),
        ("ST-08", "Stage 8 — Policies adoption", "Items 119-130, 131-155, 156-182 adopted by competent bodies", "All bodies", "ST-01", "Adoption minutes", "NOT STARTED"),
        ("ST-09", "Stage 9 — Compliance baseline", "PDPA assessment; BO filings; AML classification; calendars live", "ADV-05, ADV-06", "ST-04, ST-06", "Registrations (external)", "NOT STARTED"),
        ("ST-10", "Stage 10 — Investment framework", "IPS adopted; managers/custodians engaged if approved", "Trustees + ADV-11", "ST-05", "IPS ratification (F-05)", "NOT STARTED"),
        ("ST-11", "Stage 11 — Continuity & assurance", "Plans tested (items 179-180, 220); first internal audit cycle", "Risk + ADV-07", "ST-08", "Test records", "NOT STARTED"),
        ("ST-12", "Stage 12 — AI governance operationalisation", "Items 183-194 gates live; registers populated", "Oversight Owner", "ST-07", "Capability approvals", "NOT STARTED"),
        ("ST-13", "Stage 13 — Review & translation", "Full QA re-run; Kiswahili translation commissioned post-review", "Owner", "All prior", "Professional translation", "NOT STARTED"),
    ]
    return [list(s) for s in stages]


def build_obligations_matrix():
    rows = []
    for f in build_filing_register():
        # f: id, obligation, authority, frequency, evidence, status, related, note
        rows.append([f[0], f[1], "UNVERIFIED — confirm current law/form" if "verify" in (f[7] or "").lower() or "CONFIRM" in (f[2] or "") else "Reported/confirmed-in-draft",
                     f[2], f[3], f[6], "Legal support (administers); institution owns", f[4], f[5], f[7]])
    extra = [
        ("OBL-21", "Trust deed/constitution amendments properly consented and recorded", "Drafted — internal rule", "Trustees", "Event-driven", "A25", "Trustees", "Amendment instruments", "NOT STARTED", "Deed cl.22"),
        ("OBL-22", "Conflict declarations collected annually", "Drafted — internal rule", "All office-holders", "Annual", "A17/E12", "Secretaries", "Signed declarations", "NOT STARTED", "Items 17/92"),
        ("OBL-23", "Beneficial ownership accuracy maintained", "G.N. 714/2023 [VERIFY]", "Companies", "30 days on change [CONFIRM]", "H06", "Company secretaries", "Portal receipt", "NOT STARTED", "Q-T-07"),
        ("OBL-24", "Statutory registers kept current", "Companies Act [VERIFY]", "Companies", "Continuous", "E24", "Company secretaries", "Register extracts", "NOT STARTED", "Item 104"),
        ("OBL-25", "Trustee residence/eligibility maintained", "Cap. 318 s.15/16 [UNVERIFIED]", "Trust", "Continuous", "A12/C03", "Trustees", "Annual confirmation", "NOT STARTED", "Q-T-03"),
        ("OBL-26", "Insurance policies maintained where placed", "Contractual", "All", "Annual", "D16/H27", "Risk lead", "Certificates", "NOT STARTED", "Item 182"),
        ("OBL-27", "Whistleblowing channel operating", "Internal rule + law [CONFIRM]", "All", "Continuous", "H10", "Designated officer", "Channel test record", "NOT STARTED", "Item 165"),
        ("OBL-28", "Annual policy review cycle completed", "Internal rule", "All owners", "Annual", "Various", "Policy owners", "Review minutes", "NOT STARTED", "Item 232"),
        ("OBL-29", "Training: compliance/AI/confidentiality delivered", "Internal rule", "All", "Annual", "H01/I01/H18", "Family Office", "Attendance records", "NOT STARTED", "Items 156/183/174"),
        ("OBL-30", "Beneficiary information rights administered per Deed", "Trust Deed (once executed)", "Trust", "Continuous", "B09/B10", "Trustees", "Deed-based log", "NOT STARTED", "Item 35"),
        ("OBL-31", "Zanzibar employment contracts attested by a labour officer before start (s.46 as reported)", "Employment Act No. 11 of 2005 [VERIFY consolidated text]", "Zanzibar", "Per engagement", "M13", "HR lead", "Attested contract copy", "NOT STARTED", "M13 Part B"),
        ("OBL-32", "Trademark renewal diary maintained (Mainland 10-year renewals as reported; Zanzibar 7-year as reported)", "TMSA / Zanzibar IPA [VERIFY]", "Mainland + Zanzibar", "Before each expiry", "M12/IPX", "IP owner", "Renewal receipt", "NOT STARTED", "M12 Part A"),
        ("OBL-33", "Onboarding: NDA + IP assignment executed before access to confidential information", "Contractual internal rule", "All institutions", "Per engagement", "M09/M11/M13", "HR + hiring manager", "Signed instruments", "NOT STARTED", "M13 A5; M11"),
        ("OBL-34", "No securities offer without confirmed lawful basis under Cap. 79", "Capital Markets and Securities Act Cap. 79 [CONFIRM exemption]", "Holding", "Before each approach", "M19/M21", "Board + counsel", "Counsel confirmation memo", "NOT STARTED", "M21 cl.4"),
    ]
    rows.extend([list(e) for e in extra])
    # annotate consolidation of L02
    if rows:
        rows[0][-1] = "Consolidates inventory item 222 (L02)"
    return rows


EXPANSION_BANNER = "DRAFT — SUBJECT TO LEGAL REVIEW, FOUNDER APPROVAL AND FORMAL EXECUTION — no data fabricated; inputs blank"


def build_cap_table():
    """M07 — live formulas + data validation, all ownership inputs BLANK."""
    from openpyxl.worksheet.datavalidation import DataValidation
    wb = Workbook()
    ws = wb.active
    ws.title = "Cap table"
    ws.merge_cells("A1:K1")
    ws.cell(1, 1, "BEYU Cap Table (item 241 / M07) — v1.0 (DRAFT) — " + EXPANSION_BANNER).font = TITLE_F
    ws.merge_cells("A2:K2")
    ws.cell(2, 1, "ALL INPUT CELLS ARE BLANK — no shareholder, share count, percentage or value is asserted. "
                  "Percentages are live formulas. Formulas are tested ONLY on the separately labelled DUMMY TEST COPY "
                  "(see docs/legal/implementation/FORMULA_VALIDATION_EVIDENCE.md).").font = STATUS_F
    headers = ["Shareholder ref", "Shareholder (name)", "Capacity (personal/trustee)", "Share class",
               "Shares [INPUT]", "Par value TZS [INPUT]", "Capital contributed TZS [INPUT]",
               "Ownership % (formula)", "Capital % (formula)", "Evidence ref", "Status"]
    for c, h in enumerate(headers, 1):
        cell = ws.cell(3, c, h)
        cell.font = HEAD_F
        cell.fill = HEAD_FILL
        cell.alignment = Alignment(wrap_text=True, vertical="center")
        cell.border = BORDER
    for r in range(4, 24):  # 20 blank input rows
        ws.cell(r, 1, f"SH-{r-3:02d}")
        ws.cell(r, 2, "[BLANK — NO HOLDER ASSERTED]")
        ws.cell(r, 4, "[BLANK]")
        ws.cell(r, 5, None)
        ws.cell(r, 8, f'=IF(SUM($E$4:$E$23)=0,"",E{r}/SUM($E$4:$E$23))')
        ws.cell(r, 9, f'=IF(SUM($G$4:$G$23)=0,"",G{r}/SUM($G$4:$G$23))')
        ws.cell(r, 10, "[BLANK]")
        ws.cell(r, 11, "NOT STARTED")
        for c in range(1, 12):
            ws.cell(r, c).border = BORDER
            ws.cell(r, c).alignment = Alignment(wrap_text=True, vertical="top")
            if c in (2, 4, 10):
                ws.cell(r, c).fill = GREY_FILL
    # totals
    tr = 24
    ws.cell(tr, 4, "TOTAL").font = HEAD_F
    ws.cell(tr, 5, "=IF(SUM(E4:E23)=0,\"\",SUM(E4:E23))")
    ws.cell(tr, 7, "=IF(SUM(G4:G23)=0,\"\",SUM(G4:G23))")
    ws.cell(tr, 8, '=IF(SUM($E$4:$E$23)=0,"",1)')
    ws.cell(tr, 9, '=IF(SUM($G$4:$G$23)=0,"",1)')
    ws.cell(tr, 11, "BLANK — NO SHARES ISSUED")
    for c in range(1, 12):
        ws.cell(tr, c).border = BORDER
    notes = [
        "",
        "Notes:",
        "1. Share classes: Ordinary Shares. Preference Shares: [CLASS NOT YET CREATED — creation requires special resolution (≥75%) and Articles amendment under Companies Act Cap. 212 — M06 Annex].",
        "2. Every issuance/transfer entered here must match an executed instrument, board/shareholder resolutions, the Shareholders' Register (item 85 / E05) and evidence references (return of allotments / Form 68 where applicable — FIL-24).",
        "3. Ownership percentages recalculate automatically from the Shares column; they display blank while the model is empty.",
        "4. This workbook is a DRAFT register, not a register of legal title; legal title follows the share certificates and statutory registers once the company exists.",
    ]
    for i, n in enumerate(notes):
        ws.cell(26 + i, 1, n)
    dv_shares = DataValidation(type="whole", operator="greaterThanOrEqual", formula1="0", allow_blank=True)
    dv_shares.error = "Shares must be a whole number ≥ 0"
    dv_shares.errorTitle = "Invalid share count"
    ws.add_data_validation(dv_shares)
    dv_shares.add("E4:E23")
    dv_class = DataValidation(type="list", formula1='"Ordinary,Preference (not yet created)"', allow_blank=True)
    ws.add_data_validation(dv_class)
    dv_class.add("D4:D23")
    dv_money = DataValidation(type="decimal", operator="greaterThanOrEqual", formula1="0", allow_blank=True)
    dv_money.error = "Amounts must be ≥ 0"
    ws.add_data_validation(dv_money)
    dv_money.add("F4:G23")
    for i, w in enumerate([12, 34, 24, 22, 12, 16, 20, 16, 14, 16, 26], 1):
        ws.column_dimensions[get_column_letter(i)].width = w
    ws.freeze_panes = "A4"
    ws.auto_filter.ref = "A3:K23"
    # second sheet: approvals trail
    ws2 = wb.create_sheet("Approvals trail")
    ws2.cell(1, 1, "BEYU Cap Table — approvals trail (every change needs identifiable human authority + evidence)").font = TITLE_F
    hdr = ["Change ref", "What changed", "Authority (board/shareholders)", "Resolution ref", "Evidence ref", "Date", "Status"]
    for c, h in enumerate(hdr, 1):
        ws2.cell(3, c, h).font = HEAD_F
        ws2.cell(3, c).fill = HEAD_FILL
    ws2.cell(4, 1, "CH-01")
    ws2.cell(4, 2, "[BLANK — NO CHANGE RECORDED]")
    ws2.cell(4, 7, "NOT STARTED")
    for i, w in enumerate([12, 40, 34, 20, 20, 14, 16], 1):
        ws2.column_dimensions[get_column_letter(i)].width = w
    ws2.freeze_panes = "A4"
    ws2.auto_filter.ref = "A3:G4"
    path = os.path.join(ROOT, "docs/legal/founders-and-equity", out("M07") + ".xlsx")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    wb.save(path)
    return path


def build_financial_model():
    """M20 — live formulas, blank input cells, projections labelled, no actuals."""
    from openpyxl.worksheet.datavalidation import DataValidation
    wb = Workbook()
    readme = wb.active
    readme.title = "Read me"
    readme.cell(1, 1, "BEYU Financial Model (item 254 / M20) — v1.0 (DRAFT) — " + EXPANSION_BANNER).font = TITLE_F
    readme.cell(3, 1, "Guidance (read first)").font = HEAD_F
    readme.cell(3, 1).fill = HEAD_FILL
    lines = [
        "ALL INPUT CELLS ARE BLANK. No revenue, cost, growth, valuation or actual figure is asserted anywhere in this workbook.",
        "Every computed row is a projection and is labelled [PROJECTION — NOT ACTUAL].",
        "Historical / actual cells read: [BLANK — PENDING VERIFIED FINANCIALS] and must only be filled from verified books (Finance OS is the system of record).",
        "Formulas are tested ONLY on the separately labelled DUMMY TEST COPY (docs/legal/implementation/FORMULA_VALIDATION_EVIDENCE.md). Real model is never populated with dummy or invented data.",
        "Tax rate, growth rates and unit economics are inputs pending adviser confirmation [UNVERIFIED – PROFESSIONAL LEGAL CONFIRMATION REQUIRED].",
    ]
    for i, l in enumerate(lines, 4):
        readme.cell(i, 1, l)
        readme.cell(i, 1).alignment = Alignment(wrap_text=True, vertical="top")
        readme.cell(i, 1).border = BORDER
    readme.column_dimensions["A"].width = 120
    readme.freeze_panes = "A4"
    readme.auto_filter.ref = f"A3:A{3 + len(lines)}"
    # Inputs
    inp = wb.create_sheet("Inputs")
    inp.cell(1, 1, "Inputs — BLANK (yellow = input cell)").font = TITLE_F
    hdr = ["Input", "Value [INPUT]", "Unit", "Notes"]
    for c, h in enumerate(hdr, 1):
        inp.cell(3, c, h).font = HEAD_F
        inp.cell(3, c).fill = HEAD_FILL
    input_rows = [
        ("Base units sold per year", None, "units", "[BLANK — PENDING]"),
        ("Average price per unit (TZS)", None, "TZS", "[BLANK — PENDING]"),
        ("Annual growth rate (units)", None, "fraction 0–1", "[BLANK — PENDING]"),
        ("COGS as fraction of revenue", None, "fraction 0–1", "[BLANK — PENDING]"),
        ("Fixed opex per year (TZS)", None, "TZS", "[BLANK — PENDING]"),
        ("Other opex as fraction of revenue", None, "fraction 0–1", "[BLANK — PENDING]"),
        ("Tax rate", None, "fraction 0–1", "[BLANK — PENDING; default research CIT 30% NOT pre-filled]"),
        ("Scenario: upside multiplier", None, "×", "[BLANK — PENDING]"),
        ("Scenario: downside multiplier", None, "×", "[BLANK — PENDING]"),
    ]
    for r, (name, val, unit, note) in enumerate(input_rows, 4):
        inp.cell(r, 1, name)
        c = inp.cell(r, 2, val)
        c.fill = AMBER_FILL
        inp.cell(r, 3, unit)
        inp.cell(r, 4, note)
        for cc in range(1, 5):
            inp.cell(r, cc).border = BORDER
    dv = DataValidation(type="decimal", operator="greaterThanOrEqual", formula1="0", allow_blank=True)
    dv.error = "Enter a number ≥ 0"
    inp.add_data_validation(dv)
    dv.add("B4:B12")
    # Model
    md = wb.create_sheet("Model")
    md.cell(1, 1, "Model — all rows [PROJECTION — NOT ACTUAL]").font = TITLE_F
    mh = ["Line item", "Year 1", "Year 2", "Year 3", "Basis"]
    for c, h in enumerate(mh, 1):
        md.cell(3, c, h).font = HEAD_F
        md.cell(3, c).fill = HEAD_FILL
    rows_def = [
        ("Units sold", '=IF(Inputs!$B$4="","",Inputs!$B$4*(1+Inputs!$B$6))',
                     '=IF(Inputs!$B$4="","",Inputs!$B$4*(1+Inputs!$B$6)^2)',
                     '=IF(Inputs!$B$4="","",Inputs!$B$4*(1+Inputs!$B$6)^3)', "formula"),
        ("Revenue (TZS)", '=IF(B4="","",B4*Inputs!$B$5)', '=IF(C4="","",C4*Inputs!$B$5)', '=IF(D4="","",D4*Inputs!$B$5)', "formula"),
        ("COGS (TZS)", '=IF(B5="","",B5*Inputs!$B$7)', '=IF(C5="","",C5*Inputs!$B$7)', '=IF(D5="","",D5*Inputs!$B$7)', "formula"),
        ("Gross profit (TZS)", '=IF(B5="","",B5-B6)', '=IF(C5="","",C5-C6)', '=IF(D5="","",D5-D6)', "formula"),
        ("Fixed opex (TZS)", '=IF(Inputs!$B$8="","",Inputs!$B$8)', '=IF(Inputs!$B$8="","",Inputs!$B$8)', '=IF(Inputs!$B$8="","",Inputs!$B$8)', "formula"),
        ("Other opex (TZS)", '=IF(B5="","",B5*Inputs!$B$9)', '=IF(C5="","",C5*Inputs!$B$9)', '=IF(D5="","",D5*Inputs!$B$9)', "formula"),
        ("EBITDA (TZS)", '=IF(B7="","",B7-B8-B9)', '=IF(C7="","",C7-C8-C9)', '=IF(D7="","",D7-D8-D9)', "formula"),
        ("Tax (TZS)", '=IF(B10="","",IF(Inputs!$B$10="","",MAX(0,B10*Inputs!$B$10)))',
                    '=IF(C10="","",IF(Inputs!$B$10="","",MAX(0,C10*Inputs!$B$10)))',
                    '=IF(D10="","",IF(Inputs!$B$10="","",MAX(0,D10*Inputs!$B$10)))', "formula"),
        ("Net result (TZS)", '=IF(B10="","",B10-B11)', '=IF(C10="","",C10-C11)', '=IF(D10="","",D10-D11)', "formula"),
        ("Historical actuals", "[BLANK — PENDING VERIFIED FINANCIALS]", "[BLANK — PENDING VERIFIED FINANCIALS]", "[BLANK — PENDING VERIFIED FINANCIALS]", "actuals — never projected"),
    ]
    for r, (name, y1, y2, y3, basis) in enumerate(rows_def, 4):
        md.cell(r, 1, name)
        md.cell(r, 2, y1)
        md.cell(r, 3, y2)
        md.cell(r, 4, y3)
        md.cell(r, 5, "[PROJECTION — NOT ACTUAL]" if basis == "formula" else basis)
        for cc in range(1, 6):
            md.cell(r, cc).border = BORDER
            if basis != "formula" and cc in (2, 3, 4):
                md.cell(r, cc).fill = GREY_FILL
    # Scenarios
    sc = wb.create_sheet("Scenarios")
    sc.cell(1, 1, "Scenarios — multipliers are blank inputs").font = TITLE_F
    sh = ["Scenario", "Multiplier [INPUT]", "Year 3 net result (TZS)", "Basis"]
    for c, h in enumerate(sh, 1):
        sc.cell(3, c, h).font = HEAD_F
        sc.cell(3, c).fill = HEAD_FILL
    sc.cell(4, 1, "Base")
    sc.cell(4, 2, 1)
    sc.cell(4, 4, "[PROJECTION — NOT ACTUAL]")
    sc.cell(5, 1, "Upside")
    sc.cell(5, 2, None)
    sc.cell(5, 2).fill = AMBER_FILL
    sc.cell(5, 4, "[PROJECTION — NOT ACTUAL]")
    sc.cell(6, 1, "Downside")
    sc.cell(6, 2, None)
    sc.cell(6, 2).fill = AMBER_FILL
    sc.cell(6, 4, "[PROJECTION — NOT ACTUAL]")
    sc.cell(4, 3, "=IF('Model'!D12=\"\",\"\",'Model'!D12*B4)")
    sc.cell(5, 3, "=IF(OR(B5=\"\",'Model'!D12=\"\"),\"\",'Model'!D12*B5)")
    sc.cell(6, 3, "=IF(OR(B6=\"\",'Model'!D12=\"\"),\"\",'Model'!D12*B6)")
    dv2 = DataValidation(type="decimal", operator="greaterThanOrEqual", formula1="0", allow_blank=True)
    sc.add_data_validation(dv2)
    dv2.add("B4:B6")
    for i, w in enumerate([34, 18, 26, 30], 1):
        sc.column_dimensions[get_column_letter(i)].width = w
    for i, w in enumerate([34, 18, 18, 18, 30], 1):
        md.column_dimensions[get_column_letter(i)].width = w
    for i, w in enumerate([34, 16, 16, 44], 1):
        inp.column_dimensions[get_column_letter(i)].width = w
    md.freeze_panes = "A4"
    md.auto_filter.ref = "A3:E13"
    inp.freeze_panes = "A4"
    inp.auto_filter.ref = "A3:D12"
    sc.freeze_panes = "A4"
    sc.auto_filter.ref = "A3:D6"
    path = os.path.join(ROOT, "docs/legal/financial-tax-and-accounting", out("M20") + ".xlsx")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    wb.save(path)
    return path


def main():
    written = []

    written.append(make_book(os.path.join("docs/legal/master-registers", out("L01") + ".xlsx"),
                             f"BEYU Master Legal Document Register (all {len(num_rows())} numbered inventory items)",
                             [("Master Register",
                               ["Doc ID", "Inventory #", "Title", "Entity", "Jurisdiction", "Legal class",
                                "Priority", "Disposition", "Format", "Output file", "Completion status",
                                "Legal review status", "Approval authority", "Legal review authority",
                                "Related docs", "Notes / legal basis", "Directory"],
                               build_master_register(),
                               [8, 9, 46, 30, 34, 8, 8, 14, 10, 44, 26, 24, 34, 34, 16, 50, 40])]))

    written.append(make_book(os.path.join(iv.DIRS["comp"], out("H02") + ".xlsx"),
                             "BEYU Legal Obligations and Compliance Matrix (consolidates items 157 + 222)",
                             [("Obligations",
                               ["ID", "Obligation", "Legal basis status", "Authority/Regulator", "Frequency/Due",
                                "Related docs", "Owner", "Evidence required", "Status", "Notes",
                                "Consolidation note"],
                               build_obligations_matrix(),
                               [8, 46, 26, 28, 26, 14, 30, 24, 16, 34, 30])]))

    ownership = []
    for r in sorted(num_rows(), key=lambda x: x[1]):
        ownership.append([r[0], r[1], r[2], iv.entity_name(r[3]),
                          iv.approval_authority(r), iv.legal_review_authority(r),
                          "Institutional owner (via competent body)" if r[3] != "PERSONAL" else "Individual + own counsel",
                          iv.DIRS[r[7]]])
    written.append(make_book(os.path.join("docs/legal/master-registers", out("L03") + ".xlsx"),
                             "BEYU Legal Entity Document Ownership Matrix",
                             [("Ownership Matrix",
                               ["Doc ID", "Inventory #", "Title", "Primary entity", "Approval authority",
                                "Legal review authority", "Custody rule", "Storage directory"],
                               ownership, [8, 9, 46, 34, 40, 40, 34, 44])]))

    written.append(make_book(os.path.join("docs/legal/master-registers", out("L04") + ".xlsx"),
                             "BEYU Legal Document Dependency Matrix",
                             [("Dependencies",
                               ["Doc ID", "Inventory #", "Title", "Depends on ID", "Depends on title", "Relationship"],
                               build_dependency_matrix(), [8, 9, 44, 12, 44, 16])]))

    written.append(make_book(os.path.join("docs/legal/master-registers", out("L05") + ".xlsx"),
                             "BEYU Document Priority and Implementation Roadmap",
                             [("Priority Roadmap",
                               ["Band", "Phase", "Count", "Doc IDs", "Titles (extract)", "Gate", "Status"],
                               build_priority_roadmap(), [7, 34, 7, 60, 70, 34, 14])]))

    written.append(make_book(os.path.join("docs/legal/master-registers", out("L06") + ".xlsx"),
                             "BEYU Legal Risk and Gaps Register",
                             [("Risk & Gaps",
                               ["ID", "Type", "Area", "Description", "Severity", "Owner", "Status", "Mitigation"],
                               build_risk_gaps(), [9, 16, 22, 70, 10, 34, 26, 44])]))

    written.append(make_book(os.path.join("docs/legal/master-registers", out("L07") + ".xlsx"),
                             "BEYU Document Approval and Execution Register (all rows NOT EXECUTED)",
                             [("Approval & Execution",
                               ["Doc ID", "Inventory #", "Title", "Approval authority", "Legal review authority",
                                "Approval status", "Execution status", "Signature date", "Evidence ref", "Notes"],
                               build_approval_register(), [8, 9, 44, 36, 36, 16, 16, 14, 14, 50])]))

    written.append(make_book(os.path.join("docs/legal/master-registers", out("L09") + ".xlsx"),
                             "BEYU Trustee and Director Appointment Register",
                             [("Appointments",
                               ["ID", "Role", "Institution", "Appointing body", "Appointed (date)", "Instrument ref",
                                "Accepted", "Conflict decl.", "Residency confirmed", "BO updated", "Status", "Notes"],
                               [
                                   ["TR-01", "Trustee 1", "BEYU Family Trust", "Settlor/Board per Deed", "[BLANK — NOT APPOINTED]", "Item 10 resolution (draft)", "[BLANK]", "[BLANK]", "[BLANK]", "N/A", "NOT STARTED", "No trustee appointed; deed not executed"],
                                   ["TR-02", "Trustee 2", "BEYU Family Trust", "Settlor/Board per Deed", "[BLANK — NOT APPOINTED]", "Item 10 resolution (draft)", "[BLANK]", "[BLANK]", "[BLANK]", "N/A", "NOT STARTED", "As above"],
                                   ["TR-03", "Protector (if any)", "BEYU Family Trust", "Per Deed cl.9 [PLACEHOLDER]", "[BLANK — NOT APPOINTED]", "[PLACEHOLDER]", "[BLANK]", "[BLANK]", "[BLANK]", "N/A", "NOT STARTED", "Decision pending deed execution"],
                                   ["DR-01", "Director", "BEYU Holding Company", "Shareholders", "[BLANK — NO COMPANY]", "Item 90 agreement (draft)", "[BLANK]", "[BLANK]", "[BLANK]", "N/A", "NOT STARTED", "Company not incorporated"],
                                   ["DR-02", "Director (alternate/nominee)", "BEYU Holding Company", "Shareholders", "[BLANK — NO COMPANY]", "[PLACEHOLDER]", "[BLANK]", "[BLANK]", "[BLANK]", "N/A", "NOT STARTED", "As above"],
                                   ["DR-03", "Company secretary", "BEYU Holding Company", "Board", "[BLANK — NO COMPANY]", "[PLACEHOLDER]", "[BLANK]", "[BLANK]", "[BLANK]", "N/A", "NOT STARTED", "As above"],
                               ],
                               [8, 22, 26, 30, 26, 30, 12, 14, 18, 12, 14, 40])]))

    written.append(make_book(os.path.join("docs/legal/master-registers", out("L10") + ".xlsx"),
                             "BEYU Contract and Agreement Register",
                             [("Contracts",
                               ["Related doc ID", "Inventory #", "Contract/template", "Counterparty entity",
                                "Executed date", "Value [PLACEHOLDER]", "Renewal", "Status", "Obligations",
                                "Notes", "Register line"],
                               build_contract_register(),
                               [12, 9, 46, 30, 14, 18, 12, 22, 20, 44, 14])]))

    written.append(make_book(os.path.join("docs/legal/master-registers", out("L11") + ".xlsx"),
                             "BEYU Regulatory Filing and Renewal Register",
                             [("Filings",
                               ["ID", "Filing/renewal", "Authority", "Frequency/due", "Evidence", "Status",
                                "Related docs", "Notes"],
                               build_filing_register(),
                               [8, 46, 30, 30, 24, 14, 16, 40])]))

    written.append(make_book(os.path.join("docs/legal/master-registers", out("L12") + ".xlsx"),
                             "BEYU Legal Review and Amendment Register",
                             [("Review & Amendments",
                               ["Doc ID", "Inventory #", "Title", "Review authority", "Review status",
                                "Counsel markup date", "Amendment #", "Next review", "Notes"],
                               build_review_register(),
                               [10, 9, 60, 40, 26, 20, 14, 16, 50])]))

    written.append(make_book(os.path.join("docs/legal/master-registers", out("L13") + ".xlsx"),
                             "BEYU Document Version Control Register",
                             [("Version Control",
                               ["Doc ID", "Inventory #", "Title", "Version", "Date", "Author/agent", "Format",
                                "Status", "Change note", "Prior version"],
                               build_version_register(),
                               [10, 9, 50, 10, 12, 32, 12, 10, 34, 16])]))

    written.append(make_book(os.path.join("docs/legal/master-registers", out("L14") + ".xlsx"),
                             "BEYU Professional Adviser and Legal Opinion Register",
                             [("Advisers & Opinions",
                               ["ID", "Adviser/role", "Scope", "Status", "Engagement basis", "Priority",
                                "Engaged", "Fee basis", "Opinion obtained", "Notes"],
                               [[a[0], a[1], a[2], a[3], a[4], a[5], "NOT ENGAGED", "[PLACEHOLDER]",
                                 "NOT OBTAINED", "No adviser engaged as at 2026-12-09"] for a in build_adviser_register()],
                               [9, 40, 56, 16, 24, 14, 14, 16, 18, 40])]))

    # --- inventory-level registers ---
    a13 = make_book(os.path.join(iv.DIRS["t2"], out("A13") + ".xlsx"),
                    "Trustee Identity and Particulars Register (blank — secure data never in git)",
                    [("Trustee Particulars",
                      ["Ref", "Capacity", "Full name/entity", "ID reference [SECURE]", "Residence",
                       "Contact [SECURE]", "Tax residency", "PEP", "Eligibility decl. ref", "Conflict decl. ref",
                       "Date joined", "Date left", "Status"],
                      [["TR-01", "Trustee", "[BLANK — NO TRUSTEE APPOINTED]", "[BLANK]", "[BLANK]", "[BLANK]",
                        "[BLANK]", "[BLANK]", "[BLANK]", "[BLANK]", "[BLANK]", "[BLANK]", "NOT STARTED"]],
                      [8, 12, 34, 26, 20, 24, 18, 10, 22, 22, 14, 14, 14])])
    written.append(a13)

    b06 = make_book(os.path.join(iv.DIRS["g4"], out("B06") + ".xlsx"),
                    "Family Membership Register (opt-in; restricted personal data)",
                    [("Members",
                      ["Ref", "Name [SECURE]", "Branch/generation", "Adult/next-gen", "Council eligibility",
                       "Consent on file", "Confidentiality agreement (item 44)", "Contact [SECURE]", "Status"],
                      [["FM-01", "[BLANK — NO ENROLMENTS]", "[BLANK]", "[BLANK]", "[BLANK]", "[BLANK]", "[BLANK]",
                        "[BLANK]", "NOT STARTED"]],
                      [8, 30, 22, 16, 22, 16, 30, 26, 14])])
    written.append(b06)

    b07 = make_book(os.path.join(iv.DIRS["t3"], out("B07") + ".xlsx"),
                    "Beneficiary Register (confidential; empty by design)",
                    [("Beneficiaries",
                      ["Ref", "Class (A-D)", "Name [SECURE]", "Eligibility basis (Deed clause)", "On register from",
                       "Info-rights status", "Distribution ledger link", "Data consent", "Status"],
                      [["BN-01", "[BLANK — NO BENEFICIARY RECORDED]", "[BLANK]", "[BLANK]", "[BLANK]", "[BLANK]",
                        "[BLANK]", "[BLANK]", "NOT STARTED"]],
                      [8, 30, 30, 30, 18, 22, 24, 16, 14])])
    written.append(b07)

    d01 = make_book(os.path.join(iv.DIRS["t4"], out("D01") + ".xlsx"),
                    "BEYU Trust Asset and Ownership Register (consolidates items 60 + 228; empty by design)",
                    [("Assets",
                      ["Ref", "Class", "Description", "Title/registration ref", "Jurisdiction", "Held by",
                       "Acquired (date)", "Instrument", "Est. value [PLACEHOLDER]", "Encumbrance", "Insurance",
                       "Verification (item 61)", "Status"],
                      [["AS-01", "[BLANK — NO ASSET SETTLED]", "[BLANK]", "[BLANK]", "[BLANK]", "[BLANK]",
                        "[BLANK]", "[BLANK]", "[BLANK]", "NONE DECLARED", "NOT PLACED", "[BLANK]", "NOT STARTED"]],
                      [8, 14, 34, 26, 18, 24, 16, 22, 22, 18, 14, 24, 14]),
                     ("Ownership Verification",
                      ["Asset ref", "Check", "Evidence", "Verified by", "Date", "Result"],
                      [["AS-01", "Title search", "[BLANK]", "[BLANK]", "[BLANK]", "NOT STARTED"]],
                      [10, 24, 34, 20, 14, 16])])
    written.append(d01)

    d02 = make_book(os.path.join(iv.DIRS["t4"], out("D02") + ".xlsx"),
                    "Trust Asset Ownership Verification Register",
                    [("Verification",
                      ["Asset ref", "Verification step", "Evidence ref", "Performed by", "Date", "Result", "Notes"],
                      [["AS-01", "[BLANK — no assets]", "[BLANK]", "[BLANK]", "[BLANK]", "NOT STARTED", ""]],
                      [10, 34, 30, 20, 14, 16, 34])])
    written.append(d02)

    d13 = make_book(os.path.join(iv.DIRS["t4"], out("D13") + ".xlsx"),
                    "Securities Ownership Register",
                    [("Securities",
                      ["Ref", "Security", "Issuer", "Quantity", "Account/custody ref", "Held for",
                       "Acquired", "Valuation source", "Status"],
                      [["SC-01", "[BLANK — NO SECURITIES HELD]", "[BLANK]", "[BLANK]", "[BLANK]", "[BLANK]",
                        "[BLANK]", "[BLANK]", "NOT STARTED"]],
                      [8, 30, 24, 14, 26, 20, 14, 24, 14])])
    written.append(d13)

    d17 = make_book(os.path.join(iv.DIRS["t4"], out("D17") + ".xlsx"),
                    "Asset Encumbrance and Security Register",
                    [("Encumbrances",
                      ["Ref", "Asset", "Type (charge/pledge/guarantee)", "Creditor", "Amount [PLACEHOLDER]",
                       "Created", "Released", "Approval ref", "Status"],
                      [["EN-01", "All trust assets", "NONE DECLARED", "—", "—", "—", "—", "—", "NONE DECLARED"]],
                      [8, 26, 30, 24, 22, 14, 14, 16, 16])])
    written.append(d17)

    e05 = make_book(os.path.join(iv.DIRS["c2"], out("E05") + ".xlsx"),
                    "Shareholders' Register (template — company not incorporated)",
                    [("Shareholders",
                      ["Ref", "Shareholder", "Capacity (personal/trustee)", "Class", "Shares [PLACEHOLDER]",
                       "Certificate no.", "BO filing status", "Date entered", "Status"],
                      [["SH-01", "[BLANK — NO COMPANY/SHARES]", "[BLANK]", "[BLANK]", "[BLANK]", "[BLANK]",
                        "NOT STARTED", "[BLANK]", "NOT STARTED"]],
                      [8, 34, 26, 12, 20, 18, 22, 16, 14])])
    written.append(e05)

    f07 = make_book(os.path.join(iv.DIRS["f3"], out("F07") + ".xlsx"),
                    "BEYU Family Office Service Catalogue",
                    [("Service Catalogue",
                      ["ID", "Service line", "Description", "Client", "SLA", "Data class", "Status"],
                      build_service_catalogue(), [9, 34, 56, 34, 24, 16, 26])])
    written.append(f07)

    g06 = make_book(os.path.join(iv.DIRS["fin"], out("G06") + ".xlsx"),
                    "BEYU Financial Authority and Approval Matrix",
                    [("Authority Matrix",
                      ["ID", "Transaction band", "Prepared by", "Approved by", "Verified by", "Execution control",
                        "Source"],
                      build_financial_matrix(), [8, 46, 18, 44, 30, 28, 24])])
    written.append(g06)

    h03 = make_book(os.path.join(iv.DIRS["comp"], out("H03") + ".xlsx"),
                    "BEYU Regulatory Compliance Calendar",
                    [("Compliance Calendar",
                      ["ID", "Obligation", "Authority", "Frequency/due", "Evidence", "Status", "Related docs",
                        "Notes"],
                      build_filing_register(), [8, 46, 30, 30, 24, 14, 16, 40])])
    written.append(h03)

    i04 = make_book(os.path.join(iv.DIRS["ai"], out("I04") + ".xlsx"),
                    "NOELIA Delegated Capability Register",
                    [("Capabilities",
                      ["ID", "Capability", "User/actor", "Constraint", "Human gate", "Allowed?", "Basis"],
                      build_ai_capability(), [9, 44, 22, 40, 34, 24, 22])])
    written.append(i04)

    i07 = make_book(os.path.join(iv.DIRS["ai"], out("I07") + ".xlsx"),
                    "AI Risk Assessment Register",
                    [("AI Risks",
                      ["ID", "Risk", "Impact", "Likelihood", "Controls", "Owner", "Status", "Source"],
                      build_ai_risk(), [9, 44, 12, 14, 46, 26, 12, 14])])
    written.append(i07)

    i10 = make_book(os.path.join(iv.DIRS["ai"], out("I10") + ".xlsx"),
                    "Human Authorization and Escalation Matrix (NOELIA/HIVE actions)",
                    [("Authorization",
                      ["ID", "Action class", "Prepared by", "Level 1 approver", "Level 2 approver", "Basis",
                        "Evidence"],
                      build_authorization_matrix(), [9, 44, 20, 34, 40, 24, 24])])
    written.append(i10)

    j14 = make_book(os.path.join(iv.DIRS["intl"], out("J14") + ".xlsx"),
                    "Country-Specific Legal Compliance Register",
                    [("Countries",
                      ["ID", "Jurisdiction", "Obligation theme", "Legal basis status", "Applies to", "Owner",
                        "Status", "Related"],
                      build_country_register(), [9, 26, 46, 44, 26, 24, 20, 22])])
    written.append(j14)

    decx = make_book(os.path.join(iv.DIRS["reg"], out("DECX") + ".xlsx"),
                     "BEYU Legal Information and Decision Register",
                     [("Decisions",
                       ["ID", "Type", "Item", "Question/decision", "Severity/priority", "Owner", "Status",
                        "Resolution / evidence"],
                       build_risk_gaps(), [9, 16, 22, 70, 12, 34, 26, 44])])
    written.append(decx)

    doax = make_book(os.path.join(iv.DIRS["f4"], out("DOAX") + ".xlsx"),
                     "BEYU Family Office Delegation Matrix (companion to item 110)",
                     [("Delegations",
                       ["ID", "Grantee", "Authority", "Scope/institution", "Limits", "Status", "Instrument",
                        "Revocation"],
                       build_delegation_matrix(), [9, 20, 44, 40, 50, 28, 26, 16])])
    written.append(doax)

    sopx = make_book(os.path.join(iv.DIRS["f3"], out("SOPX") + ".xlsx"),
                     "BEYU Family Office SOP Register",
                     [("SOPs",
                       ["ID", "SOP", "Department", "Reference", "Frequency", "Owner", "Status"],
                       build_sop_register(), [9, 34, 20, 30, 16, 26, 26])])
    written.append(sopx)

    rsk = make_book(os.path.join(iv.DIRS["reg"], out("RSK") + ".xlsx"),
                    "BEYU Institutional Risk and Control Register",
                    [("Risks",
                      ["ID", "Category", "Risk", "Impact", "Likelihood", "Status", "Control/treatment", "Owner",
                       "Review cadence", "Source"],
                      build_risk_register(), [9, 18, 52, 10, 14, 12, 50, 30, 16, 14])])
    written.append(rsk)

    rdm = make_book(os.path.join(iv.DIRS["impl"], out("RDM") + ".xlsx"),
                    "BEYU Legal Implementation Roadmap (stage-based)",
                    [("Roadmap",
                      ["ID", "Stage", "Work items", "Owner", "Depends on", "Gate/output", "Status"],
                      build_roadmap(), [9, 44, 60, 24, 22, 34, 14])])
    written.append(rdm)

    # ---- Expansion registers (§14) ----------------------------------------
    written.append(make_book(os.path.join("docs/legal/master-registers", out("CAPX") + ".xlsx"),
                             "BEYU Cap Table and Option Register (no ownership, no options issued)",
                             [("Cap table versions",
                               ["Version", "Cap table file", "As-of date", "Prepared by", "Approved by", "Evidence ref", "Status"],
                               [["v0", out("M07") + ".xlsx", "[BLANK — NOT APPROVED]", "[BLANK]", "[BLANK — NOT APPROVED]", "[BLANK]", "DRAFT — REVIEW REQUIRED"]],
                               [10, 34, 22, 22, 26, 18, 24]),
                              ("Option register",
                               ["Grant ID", "Participant", "Options", "Exercise price", "Grant date", "Vesting commencement", "Vested to date", "Status", "Evidence ref"],
                               [["—", "[BLANK — NO GRANTS]", "—", "—", "—", "—", "—", "NO GRANTS ISSUED", "—"]],
                               [10, 30, 12, 16, 14, 22, 14, 22, 16])]))
    written.append(make_book(os.path.join("docs/legal/master-registers", out("CCX") + ".xlsx"),
                             "BEYU Capital Contribution Register (evidence-based; classification explicit)",
                             [("Contributions",
                               ["Ref", "Contributor", "Recipient institution", "Classification (contribution/loan/gift/grant/donation/distribution)",
                                "Amount TZS [PLACEHOLDER]", "Agreement ref", "Transfer date", "Evidence ref", "Approving authority", "Status"],
                               [["CC-01", "[BLANK — NO CONTRIBUTION RECORDED]", "[BLANK]",
                                 "[BLANK — CLASSIFICATION PENDING]", "[BLANK]", "M01", "[BLANK]", "[BLANK]", "[BLANK]", "NOT STARTED"]],
                               [10, 30, 30, 40, 22, 12, 16, 16, 26, 16])]))
    written.append(make_book(os.path.join("docs/legal/master-registers", out("LFX") + ".xlsx"),
                             "BEYU Loan and Financing Register",
                             [("Loans",
                               ["Ref", "Lender", "Borrower", "Principal TZS [PLACEHOLDER]", "Rate %", "Maturity", "Security",
                                "Agreement ref", "Approval ref (G06)", "Evidence ref", "Status"],
                               [["LN-01", "[BLANK — NO LOAN RECORDED]", "[BLANK]", "[BLANK]", "[BLANK]", "[BLANK]", "[BLANK]",
                                 "M02/E16", "[BLANK]", "[BLANK]", "NOT STARTED"]],
                               [10, 26, 26, 24, 12, 16, 20, 16, 20, 16, 16])]))
    written.append(make_book(os.path.join(iv.DIRS["ip"], out("IPX") + ".xlsx"),
                             "BEYU Intellectual Property and Trademark Register (claims require evidence)",
                             [("IP assets",
                               ["Ref", "Asset type", "Name / description", "Owner claimed", "Jurisdiction",
                                "Filing / registration no.", "Filing date", "Evidence ref", "Renewal due", "Status"],
                               [["IP-01", "[BLANK]", "[BLANK — NO ASSET CLAIMED]", "[BLANK]", "[BLANK — Mainland/Zanzibar/ARIPO/foreign]",
                                 "[BLANK — NO NUMBER CLAIMED]", "[BLANK]", "[BLANK]", "[BLANK]", "NOT CLAIMED — NO EVIDENCE"]],
                               [10, 16, 34, 24, 30, 26, 14, 16, 16, 26])]))
    written.append(make_book(os.path.join(iv.DIRS["emp"], out("HRX") + ".xlsx"),
                             "BEYU Employee and HR Register (no personal identifiers recorded here)",
                             [("People records",
                               ["Ref", "Participant ref (non-identifying)", "Institution", "Jurisdiction", "Contract type",
                                "Start date", "Attestation (Zanzibar)", "Contract evidence", "Policy ack. (M15)", "Status"],
                               [["HR-01", "[BLANK — NO PERSON ENGAGED]", "[BLANK]", "[BLANK — Mainland/Zanzibar]", "[BLANK]",
                                 "[BLANK]", "[BLANK — N/A/PENDING]", "[BLANK]", "[BLANK]", "NOT STARTED"]],
                               [10, 30, 24, 24, 26, 14, 22, 18, 20, 16])]))
    written.append(make_book(os.path.join(iv.DIRS["priv"], out("PRX") + ".xlsx"),
                             "BEYU Privacy Processing Register (no PDPC registration claimed)",
                             [("Processing activities",
                               ["Ref", "Processing activity", "Purpose", "Lawful basis (PDPA)", "Data categories",
                                "Recipients", "Retention", "Cross-border transfer", "PDPC registration", "Evidence ref", "Status"],
                               [["PR-01", "[BLANK — NO ACTIVITY RECORDED]", "[BLANK]", "[BLANK]", "[BLANK]", "[BLANK]",
                                 "[BLANK]", "[BLANK — NONE]", "PENDING — NO CLAIM MADE", "[BLANK]", "NOT STARTED"]],
                               [10, 34, 26, 24, 24, 24, 18, 24, 26, 16, 16])]))
    written.append(build_cap_table())
    written.append(build_financial_model())

    print(f"wrote {len(written)} workbooks:")
    for p in written:
        print(" -", os.path.relpath(p, ROOT))


if __name__ == "__main__":
    main()
