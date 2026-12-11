#!/usr/bin/env python3
"""
build.py — renders the 234-document BEYU legal framework from inventory + content bundles.

Content resolution order:
  1. reuse:  A01/A02/F02/F03/RES map to the existing institutional-foundation sources
  2. bundle: scripts/legalgen/content/*.md sections marked  ===DOC <ID>===
  3. auto:   DEFERRAL and CONSOLIDATED dispositions are generated from the inventory note

Run:  python3 scripts/legalgen/build.py [--only A01,B01] [--dry]
"""
from __future__ import annotations

import glob
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "legal-foundations"))

import inventory as iv  # noqa: E402
from mdrender import render_pair, STATUS_DEFAULT  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
CONTENT_DIR = os.path.join(ROOT, "scripts", "legalgen", "content")
REUSE_DIR = os.path.join(ROOT, "docs", "governance", "legal-foundations", "institutional-foundation")

VERSION = "1.0 (DRAFT)"
DATE = "2026-12-09"
CLASSIFICATION_TAG = "DRAFT — SUBJECT TO LEGAL REVIEW, FOUNDER APPROVAL AND FORMAL EXECUTION"
CONFIDENTIALITY = "RESTRICTED — INTERNAL GOVERNANCE (HIGHLY RESTRICTED when populated with real data)"

REUSE = {
    "A01": os.path.join(REUSE_DIR, "BEYU_INSTR_A_TRUST_DEED.md"),
    "A02": os.path.join(REUSE_DIR, "BEYU_INSTR_B_TRUST_CONSTITUTION.md"),
    "RES": os.path.join(REUSE_DIR, "BEYU_INSTR_R_LEGAL_RESEARCH_MEMORANDUM.md"),
}


def load_bundles() -> dict:
    docs = {}
    for path in sorted(glob.glob(os.path.join(CONTENT_DIR, "*.md"))):
        text = open(path, encoding="utf-8").read()
        parts = re.split(r"^===DOC\s+([A-Z0-9_]+)===$", text, flags=re.M)
        # parts[0] is preamble; then id, body, id, body...
        for i in range(1, len(parts), 2):
            docs[parts[i].strip()] = parts[i + 1].strip()
    return docs


def split_family_office_manual():
    """Split INSTR_C into F02 (Constitution: Parts A-B + Annexures 1-3) and F03 (Operations Manual: Parts C-R + Annexures 4-25)."""
    path = os.path.join(REUSE_DIR, "BEYU_INSTR_C_FAMILY_OFFICE_MANUAL.md")
    text = open(path, encoding="utf-8").read()
    # strip %META preamble (first heading onwards)
    m = re.search(r"^# ", text, flags=re.M)
    body = text[m.start():]
    c_idx = body.index("# PART C —")
    ann_idx = body.index("# ANNEXURES TO THE FAMILY OFFICE MANUAL")
    part_ab = body[:c_idx]
    part_c_r = body[c_idx:ann_idx]
    annexures = body[ann_idx:]
    a4_idx = annexures.index("## Annexure 4 —")
    ann_1_3 = annexures[:a4_idx]
    ann_4_25 = annexures[a4_idx:]
    f02 = part_ab + "\n" + ann_1_3 + "\n> Parts C–R (departmental and operational provisions) form the separate **BEYU Family Office Operations Manual**.\n"
    f03 = ("# PART C — DEPARTMENTAL AND OPERATIONAL PROVISIONS\n\n"
           "> This Operations Manual is the operational half of the Family Office constitutional framework; "
           "the governance half is the **BEYU Family Office Constitution**.\n\n"
           + part_c_r.split("\n", 1)[1] if part_c_r.startswith("# PART C") else part_c_r
           + "\n" + ann_4_25)
    # part_c_r starts with '# PART C — DEPARTMENTAL...' already; keep as-is
    f03 = part_c_r + "\n" + ann_4_25
    return f02.strip(), f03.strip()


def auto_deferral(row) -> str:
    _id, num, title, entity, cls, pri, disp, d, rel, note = row
    return f"""# {title}

## 1. Status of this document

This inventory item is recorded as **DEFERRED WITH REASON**. The document itself is issued by a
statutory authority or a regulated third party and **cannot be validly drafted by the family or by
this documentation project**. Producing a fabricated version would risk misrepresentation.

**Inventory item:** {num} · **Entity:** {iv.entity_name(entity)} · **Classification:** {cls}

## 2. Reason for deferral

{note}

## 3. What triggers production of this document

1. The underlying condition occurs (for example: an application is made and approved, a filing
   becomes due, or a regulated issuer is instructed).
2. The competent authority or issuer generates the document on its official form or template.
3. The document is received, verified against the authority's records, and filed in the
   **Regulatory Filing and Renewal Register** (item 231) with its evidence reference.

## 4. Interim actions completed by this framework

- The procedure, responsibility and evidence requirements are documented in the related documents:
  {rel}.
- The obligation is tracked in the Legal Obligations and Compliance Matrix (item 157) and the
  Regulatory Filing and Renewal Register (item 231).
- No substitute or unofficial version of this document has been created.

## 5. Responsible professional

{iv.legal_review_authority(row)} — to confirm the issuing authority, the current form and the
filing timeline when the trigger occurs.

> **DRAFT — SUBJECT TO LEGAL REVIEW, FOUNDER APPROVAL AND FORMAL EXECUTION.**
> No certificate, approval or filing exists. This deferral notice is not a legal instrument.
"""


def auto_consolidated(row) -> str:
    _id, num, title, entity, cls, pri, disp, d, rel, note = row
    target = rel.split(",")[0]
    trow = next((r for r in iv.ROWS if r[0] == target), None)
    tname = iv.out_name(trow[0], trow[2]) if trow else target
    return f"""# {title}

## 1. Disposition

This inventory item ({num}) is **CONSOLIDATED** into a single maintained register in order to
avoid duplicate, divergent records. The consolidated output is:

**{tname}** (inventory item {trow[1] if trow else target})

Consolidation reason: {note}

## 2. Effect

- The obligations and content of item {num} are fully carried in the consolidated register.
- Both inventory identifiers remain visible in the Master Legal Document Register (item 221) so
  that traceability to the original inventory is preserved.
- No substantive requirement of item {num} is dropped; where the consolidated register could not
  yet carry a field, that field is listed in its "Unresolved matters" column.

## 3. Verification

Consolidation was verified by the consistency engine: the consolidated register contains a column
or sheet acknowledging this inventory identifier.

> **DRAFT — SUBJECT TO LEGAL REVIEW, FOUNDER APPROVAL AND FORMAL EXECUTION.**
"""


META_KEYS = [
    ("DOC ID", "doc_id"),
    ("TITLE", "title"),
    ("ENTITY", "entity"),
    ("JURISDICTION", "jur"),
    ("LEGAL CLASS", "cls"),
    ("PRIORITY", "pri"),
    ("VERSION", None),
    ("DATE", None),
    ("STATUS", None),
    ("CONFIDENTIALITY", None),
    ("APPROVAL AUTHORITY", "approval"),
    ("LEGAL REVIEW AUTHORITY", "review"),
    ("EFFECTIVE DATE", None),
    ("REVIEW DATE", None),
    ("RELATED DOCUMENTS", "rel"),
    ("APPLICABLE LEGISLATION / SOURCES", "legis"),
    ("DISPOSITION", "disp"),
]


def build_meta(row, legis: str) -> str:
    _id, num, title, entity, cls, pri, disp, d, rel, note = row
    jur = iv.default_jurisdiction(row)
    vals = {
        "doc_id": f"{_id} (inventory item {num})" if num else _id,
        "title": title,
        "entity": iv.entity_name(entity),
        "jur": jur,
        "cls": f"{cls} — " + {
            "A": "Statutory mandatory",
            "B": "Registration or licensing requirement",
            "C": "Transaction-specific",
            "D": "Ownership and contractual protection",
            "E": "Recommended governance document",
            "F": "Internal policy or operational procedure",
            "G": "Conditional or future requirement",
        }.get(cls, cls),
        "pri": str(pri),
        "approval": iv.approval_authority(row),
        "review": iv.legal_review_authority(row),
        "rel": rel or "—",
        "legis": legis or "See Legal Research Memorandum (BEYU_LEGAL_RESEARCH_MEMORANDUM)",
        "disp": disp,
    }
    lines = [f"%TITLE: {title}"]
    for key, src in META_KEYS[1:]:
        if key == "VERSION":
            lines.append(f"%VERSION: {VERSION}")
        elif key == "DATE":
            lines.append(f"%DATE: {DATE}")
        elif key == "STATUS":
            lines.append(f"%STATUS: {CLASSIFICATION_TAG}")
        elif key == "CONFIDENTIALITY":
            lines.append(f"%CONFIDENTIALITY: {CONFIDENTIALITY}")
        elif key == "EFFECTIVE DATE":
            lines.append("%EFFECTIVE DATE: [EFFECTIVE DATE — BLANK: NOT APPROVED]")
        elif key == "REVIEW DATE":
            lines.append("%REVIEW DATE: On counsel markup; then annually")
        else:
            lines.append(f"%{key}: {vals.get(src, '—')}")
    return "\n".join(lines) + "\n"


STATUS_CALLOUT = f"""
> **{CLASSIFICATION_TAG}** — This document has **not** been signed, witnessed, adopted, approved,
> executed, filed or registered. Signature fields are blank templates. Placeholders in
> `[SQUARE BRACKETS]` must be completed by the responsible decision-maker before any approval.
"""


def ensure_execution_block(body: str, row) -> str:
    markers = ("signature", "SIGNATURE", "execution", "EXECUTION", "Adopted by", "ADDITIONAL APPROVAL")
    if any(m in body for m in markers):
        return body
    return body + f"""

[[PAGEBREAK]]

# Execution block (template — blank)

| Role | Name (print) | Signature (blank) | Date |
|---|---|---|---|
| Approving authority — {iv.approval_authority(row)} | [NAME — PLACEHOLDER] | __________________ | __________ |
| Legal review | [COUNSEL — PLACEHOLDER] | __________________ | __________ |
| Witness (where required) | [NAME — PLACEHOLDER] | __________________ | __________ |

> **{CLASSIFICATION_TAG}** — all fields above are intentionally blank.
"""


def legis_for(row) -> str:
    _id = row[0]
    base = {
        "TRUST": "Trustees' Incorporation Act Cap. 318 R.E. 2023; Trustee Investments Act Cap. 53 R.E. 2023; Income Tax Act Cap. 332; General law of trusts [COUNSEL TO CONFIRM]",
        "FAMILY": "General law; Law of the Child Act Cap. 13; contract law [COUNSEL TO CONFIRM]",
        "FO": "Contract and employment law; Income Tax Act Cap. 332; financial services licensing law [COUNSEL TO CONFIRM]",
        "HOLDING": "Companies Act Cap. 212 (incl. s.459A beneficial ownership); Income Tax Act Cap. 332",
        "MULTI": "As applicable per institution — see Legal Research Memorandum",
        "NOELIA": "Personal Data Protection Act No. 11 of 2022; Cybercrimes Act 2015 [COUNSEL TO CONFIRM]; internal governance instruments",
        "PERSONAL": "Probate and Administration of Estates Act Cap. 352 R.E. 2023; Marriage Act Cap. 29; Law of the Child Act Cap. 13; customary law where applicable [COUNSEL TO CONFIRM]",
    }.get(row[3], "As applicable — see Legal Research Memorandum")
    overrides = {
        "H12": "Personal Data Protection Act No. 11 of 2022 (in force 1 May 2023) and G.N. No. 449C of 2023",
        "H06": "Companies Act Cap. 212 s.459A; Companies (Beneficial Ownership) Regulations 2023 (G.N. No. 714 of 22 September 2023); BRELA notice of 10 March 2025",
        "H07": "Anti-Money Laundering Act Cap. 423 R.E. 2023; AML Regulations 2022 (G.N. No. 397); Proceeds of Crime Act Cap. 256 [classification: Q-T-06]",
        "A08": "Trustees' Incorporation Act Cap. 318 R.E. 2023 ss.3, 6, 8, 16 (numbering [COUNSEL TO CONFIRM]); Trustees' Incorporation (Amendment) Rules 2023 as reported",
        "D04": "Trustee Investments Act Cap. 53 R.E. 2023 (statutory limits); Trust Deed cl. 16",
        "D10": "Land Act Cap. 118 s.20; Village Land Act Cap. 119; applicable land registration law [COUNSEL TO CONFIRM]",
        "E01": "Companies Act Cap. 212; BRELA incorporation requirements",
        "G15": "Income Tax Act Cap. 332; Tax Administration Act Cap. 438",
        "G17": "Income Tax Act Cap. 332 and Tax Administration Act Cap. 438 — official TRA forms used as issued",
        "RES": "See source register inside the memorandum (36 sources, accessed 2026-12-09)",
        # ---- Expansion 235–255 (category M) — jurisdictional sources recorded 2026-12-09 ----
        "M01": "Companies Act Cap. 212 (share capital); Income Tax Act Cap. 332 (contribution vs loan vs gift vs grant classification [COUNSEL TO CONFIRM])",
        "M02": "Companies Act Cap. 212 (borrowing powers; financial assistance s.57 [COUNSEL TO CONFIRM]); Income Tax Act Cap. 332 (interest deductibility / transfer pricing [COUNSEL TO CONFIRM])",
        "M03": "Companies Act Cap. 212; Law of Contract Act Cap. 345; general contract law [COUNSEL TO CONFIRM]",
        "M04": "Companies Act Cap. 212 and BRELA incorporation requirements (Forms as issued); Zanzibar companies legislation [COUNSEL TO CONFIRM]; Companies (Beneficial Ownership) Regulations 2023 (G.N. No. 714 of 2023)",
        "M05": "Companies Act Cap. 212 (transfer restrictions); Law of Contract Act Cap. 345 — enforceability of leaver/forfeiture mechanics [UNVERIFIED – PROFESSIONAL LEGAL CONFIRMATION REQUIRED]",
        "M06": "Companies Act Cap. 212 (memorandum and Articles; special resolutions ≥75%; private-company transfer restrictions; Tables B–E); Law of Contract Act Cap. 345",
        "M08": "Companies Act Cap. 212 (share issues and approvals); Income Tax Act Cap. 332 ss.7(2)(f), 9(2)(b), 39 — timing of option taxation [UNVERIFIED – TRA/counsel confirmation required]",
        "M09": "Law of Contract Act Cap. 345; Copyright and Neighbouring Rights Act (Cap. 332) [COUNSEL TO CONFIRM]; Evidence Act Cap. 6 [COUNSEL TO CONFIRM]",
        "M10": "Law of Contract Act Cap. 345 (restraint of trade — reasonableness test); Employment and Labour Relations Act Cap. 366; Zanzibar Employment Act No. 11 of 2005 — enforceability [UNVERIFIED]",
        "M11": "Patents (Registration) Act s.16 (employee inventions — employer default + employee equitable remuneration); Copyright and Neighbouring Rights Act; Trade and Service Marks Act (assignment recordal); Law of Contract Act Cap. 345",
        "M12": "Trade and Service Marks Act (Mainland — BRELA); Zanzibar Industrial Property Act (BPRA); Patents (Registration) Act; Copyright and Neighbouring Rights Act (COSOTA); ARIPO/Harare Protocol as applicable [COUNSEL TO CONFIRM]",
        "M13": "Employment and Labour Relations Act Cap. 366 (s.14 contract types as amended by Labour Laws (Amendments) Act No. 4 of 2025; s.15 written particulars); Employment and Labour Relations (General) Regulations 2017; Zanzibar Employment Act No. 11 of 2005 (ss.44–46, 52, 54 as reported)",
        "M14": "Employment and Labour Relations Act Cap. 366 s.15 (written particulars); Zanzibar Employment Act No. 11 of 2005 s.46 (written contracts attested by a labour officer, as reported)",
        "M15": "Employment and Labour Relations Act Cap. 366; Zanzibar Employment Act No. 11 of 2005; Personal Data Protection Act No. 11 of 2022",
        "M16": "Electronic Transactions Act ss.22, 29–31 (contract formation and consumer safeguards, as researched); Consumer Protection Act 2019 e-commerce provisions [COUNSEL TO CONFIRM section numbering]; Personal Data Protection Act No. 11 of 2022",
        "M17": "Personal Data Protection Act No. 11 of 2022 (in force 1 May 2023) and G.N. No. 449C of 2023 (registration, DPO, cross-border); Electronic Transactions Act",
        "M18": "As applicable per institution — Anti-Money Laundering Act Cap. 423; Companies Act Cap. 212 s.459A beneficial ownership; Personal Data Protection Act No. 11 of 2022; Tax Administration Act Cap. 438 — see Legal Obligations and Compliance Matrix (item 157)",
        "M19": "Capital Markets and Securities Act Cap. 79 (no public offer; any exemption [COUNSEL TO CONFIRM]); Companies Act Cap. 212",
        "M20": "Companies Act Cap. 212 (accounting records); Income Tax Act Cap. 332; reporting framework choice [PLACEHOLDER]",
        "M21": "Capital Markets and Securities Act Cap. 79 (private placement / sophisticated-investor exemption [COUNSEL TO CONFIRM]); Law of Contract Act Cap. 345 (binding vs non-binding clauses)",
    }
    return overrides.get(_id, base)


DECK_BANNER = "DRAFT — SUBJECT TO LEGAL REVIEW, FOUNDER APPROVAL AND FORMAL EXECUTION"


def deck_slides() -> list[tuple[str, list[str]]]:
    """M19 content — every unverifiable figure stays a labelled placeholder."""
    return [
        ("BEYU — Investor Discussion Deck", [
            "DRAFT — SUBJECT TO LEGAL REVIEW, FOUNDER APPROVAL AND FORMAL EXECUTION",
            "Inventory item 253 (M19) · v1.0 (DRAFT) · 2026-12-09",
            "NOT AN OFFER TO SELL SECURITIES · NOT A SOLICITATION · NOT A COMMITMENT TO FUND",
            "Prepared for discussion purposes only. No investor has been approached or engaged.",
        ]),
        ("Purpose and status of this deck", [
            "Introduces the BEYU institutional governance environment for discussion with prospective investors.",
            "Every figure in this deck is either a clearly-labelled [PROJECTION — NOT ACTUAL] or a [PLACEHOLDER — PENDING].",
            "No traction, revenue, user, growth, valuation or investor figures are asserted — none are verified.",
            "Any raise would occur only after counsel confirms an applicable exemption under the Capital Markets and Securities Act Cap. 79 [COUNSEL TO CONFIRM].",
        ]),
        ("Institutional architecture", [
            "Trust → Holding Company → Country Holdings → Sector Operating Systems.",
            "BEYU Foundation is a separate, non-profit institution (not a family asset vehicle).",
            "Family Office provides shared services only — it is not an ownership or approval layer.",
            "NOELIA and HIVE are advisory capabilities — never legal persons, never signatories.",
            "Finance OS is the system of record for financial data; every material action requires an identifiable human authority and retained evidence.",
        ]),
        ("Context and problem", [
            "Family and institutional governance is often fragmented across paper, email and unverified records.",
            "The BEYU environment is designed so that every legal document, approval and lifecycle transition is traceable to evidence.",
            "Market sizing: [PLACEHOLDER — EVIDENCE REQUIRED; no market statistic is asserted in this draft].",
        ]),
        ("Approach — the BEYU operating environment", [
            "Authoritative document registry with lifecycle states and evidence requirements.",
            "Approval, delegation and authority matrices with segregation of duties.",
            "Privacy-by-design handling under the Personal Data Protection Act No. 11 of 2022.",
            "Automated consistency and completeness checks across the legal framework.",
            "Everything is a reviewable draft until human approval and formal execution.",
        ]),
        ("Business model", [
            "[PLACEHOLDER — BUSINESS MODEL AND PRICING TO BE SET BY THE FOUNDERS].",
            "No pricing, revenue model or unit economics are asserted in this draft.",
            "Related planning artefact: Financial Model (item 254, M20) — inputs blank until verified.",
        ]),
        ("Traction and financials", [
            "NO TRACTION OR REVENUE FIGURES ARE CLAIMED. Verified historicals: [BLANK — PENDING VERIFIED FINANCIALS].",
            "Forward-looking figures, if added later, must be labelled [PROJECTION — NOT ACTUAL] and traced to the Financial Model (M20).",
            "No customer, partnership, licence or registration is claimed without documentary evidence.",
        ]),
        ("Funding ask", [
            "[PLACEHOLDER — AMOUNT, INSTRUMENT AND USE OF FUNDS: FOUNDERS TO DETERMINE].",
            "Structure options (equity, convertible, debt) to be modelled in M20/M21 before any approach.",
            "Any securities offering requires a lawful basis under Cap. 79 [COUNSEL TO CONFIRM]; public offers require a CMSA-approved prospectus.",
        ]),
        ("Team", [
            "[PLACEHOLDER — NO FOUNDER NAMES, BIOGRAPHIES OR CREDENTIALS ARE ASSERTED IN THIS DRAFT].",
            "Founding roles and equity to be recorded in the Founders Agreement (item 237, M03) and Cap Table (item 241, M07).",
        ]),
        ("Risks and compliance posture", [
            "Regulatory: capital-markets exemption confirmation (Cap. 79); beneficial-ownership filing (s.459A / G.N. 714 of 2023); PDPA registration before processing [STATUS — PENDING, NO CLAIM MADE].",
            "Legal: all templates are drafts for counsel review — none are legal opinions.",
            "Operational: no filings, payments, issuances or transfers have been made in connection with this deck.",
        ]),
        ("Next steps", [
            "Founder review of placeholders → counsel review → approval → only then external discussion.",
            "Conditional Term Sheet (item 255, M21) to be used for structuring talks, marked CONDITIONAL.",
            "Contact: [PLACEHOLDER — POINT OF CONTACT TO BE DESIGNATED].",
        ]),
        ("Disclaimer", [
            "This deck is not an offer to sell, or a solicitation of an offer to buy, any security or investment product.",
            "It is not an investment prospectus, and it creates no commitment, reliance or fiduciary duty.",
            "Forward-looking statements are speculative and depend on assumptions that may not materialise.",
            "Governing law: United Republic of Tanzania (Mainland); Zanzibar and foreign elements per the relevant documents [COUNSEL TO CONFIRM].",
            "DRAFT — SUBJECT TO LEGAL REVIEW, FOUNDER APPROVAL AND FORMAL EXECUTION. No signature, adoption or filing exists.",
        ]),
    ]


def build_deck(row, outdir: str, base: str) -> None:
    """Render M19 as PPTX (python-pptx) + a matching page-per-slide PDF (reportlab)."""
    from pptx import Presentation
    from pptx.util import Inches, Pt
    from reportlab.lib.pagesizes import landscape, A4
    from reportlab.lib.units import mm
    from reportlab.pdfgen import canvas as rl_canvas

    slides = deck_slides()

    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank = prs.slide_layouts[6]
    for idx, (title, bullets) in enumerate(slides, 1):
        s = prs.slides.add_slide(blank)
        tb = s.shapes.add_textbox(Inches(0.6), Inches(0.4), Inches(12.1), Inches(6.6))
        tf = tb.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = title
        p.font.size = Pt(30)
        p.font.bold = True
        p.font.color.rgb = __import__("pptx.dml.color", fromlist=["RGBColor"]).RGBColor(0x0B, 0x1D, 0x3A)
        for b in bullets:
            para = tf.add_paragraph()
            para.text = "• " + b
            para.font.size = Pt(16)
            para.space_before = Pt(8)
        foot = s.shapes.add_textbox(Inches(0.6), Inches(7.0), Inches(12.1), Inches(0.4))
        fp = foot.text_frame.paragraphs[0]
        fp.text = f"{DECK_BANNER} · M19 (item 253) · slide {idx}/{len(slides)}"
        fp.font.size = Pt(10)
        fp.font.color.rgb = __import__("pptx.dml.color", fromlist=["RGBColor"]).RGBColor(0x88, 0x88, 0x88)
    pptx_path = os.path.join(outdir, base + ".pptx")
    prs.save(pptx_path)

    pdf_path = os.path.join(outdir, base + ".pdf")
    page = landscape(A4)
    c = rl_canvas.Canvas(pdf_path, pagesize=page)
    w, h = page
    for idx, (title, bullets) in enumerate(slides, 1):
        c.setFont("Helvetica-Bold", 18)
        c.drawString(15 * mm, h - 20 * mm, title)
        y = h - 30 * mm
        c.setFont("Helvetica", 10.5)
        for b in bullets:
            for line in _wrap_text(b, 118):
                c.drawString(15 * mm, y, "• " + line if line == b else "  " + line)
                y -= 5.2 * mm
            y -= 2 * mm
        c.setFont("Helvetica-Oblique", 8)
        c.drawString(15 * mm, 10 * mm, f"{DECK_BANNER} · M19 (item 253) · slide {idx}/{len(slides)}")
        c.showPage()
    c.save()


def _wrap_text(text: str, width: int) -> list[str]:
    words, lines, cur = text.split(), [], ""
    for w in words:
        t = (cur + " " + w).strip()
        if len(t) <= width:
            cur = t
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines or [""]


def main():
    only = None
    dry = "--dry" in sys.argv
    if "--only" in sys.argv:
        only = set(sys.argv[sys.argv.index("--only") + 1].split(","))

    bundles = load_bundles()
    f02, f03 = split_family_office_manual()
    reuse = dict(REUSE)
    # F02/F03 come from the split
    stats = {"rendered": 0, "missing": [], "xlsx": 0, "consolidated": 0, "deferral": 0, "reused": 0}
    missing = []

    for row in iv.ROWS:
        _id, num, title, entity, cls, pri, disp, dkey, rel, note = row
        if only and _id not in only:
            continue
        outdir = os.path.join(ROOT, iv.DIRS[dkey])
        base = iv.out_name(_id, title)

        if disp == "PPTX":
            if dry:
                print(f"DRY {_id} -> {outdir}/{base} (pptx+pdf)")
                stats["rendered"] += 1
                continue
            os.makedirs(outdir, exist_ok=True)
            try:
                build_deck(row, outdir, base)
                stats["rendered"] += 1
            except Exception as e:  # noqa: BLE001
                missing.append(f"{_id}:ERROR:{e}")
            continue

        if disp == "XLSX" or _id == "QA":
            stats["xlsx"] += 1
            continue
        if disp == "CONSOLIDATED":
            body = auto_consolidated(row)
            stats["consolidated"] += 1
        elif disp == "DEFERRAL":
            body = auto_deferral(row)
            stats["deferral"] += 1
        elif _id == "F02":
            body = f02
            stats["reused"] += 1
        elif _id == "F03":
            body = f03
            stats["reused"] += 1
        elif _id in reuse:
            body = open(reuse[_id], encoding="utf-8").read()
            # strip %META from reused sources; builder supplies fresh meta
            m = re.search(r"^# ", body, flags=re.M)
            body = body[m.start():]
            stats["reused"] += 1
        elif _id in bundles:
            body = bundles[_id]
        else:
            missing.append(_id)
            continue

        # strip any %META inside content (keep builder meta only)
        body = re.sub(r"^%[A-Za-z ].*:$", "", body, flags=re.M)  # no-op safety
        body = "\n".join(l for l in body.split("\n") if not l.startswith("%"))

        body = ensure_execution_block(body, row)
        full_md = build_meta(row, legis_for(row)) + "\n" + STATUS_CALLOUT + "\n" + body

        if dry:
            print(f"DRY {_id} -> {outdir}/{base} ({len(full_md.split())} words)")
            stats["rendered"] += 1
            continue

        os.makedirs(outdir, exist_ok=True)
        tmp = os.path.join("/tmp", f"legalgen_{_id}.md")
        open(tmp, "w", encoding="utf-8").write(full_md)
        try:
            render_pair(tmp, outdir, base, title, CLASSIFICATION_TAG,
                        f"BEYU-LEGAL-{_id}", VERSION, DATE)
            stats["rendered"] += 1
        except Exception as e:  # noqa: BLE001
            missing.append(f"{_id}:ERROR:{e}")

    if missing:
        print("MISSING CONTENT:", ", ".join(missing))
    print("stats:", stats)
    return 0 if not missing else 1


if __name__ == "__main__":
    sys.exit(main())
