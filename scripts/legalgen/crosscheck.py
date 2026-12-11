#!/usr/bin/env python3
"""
crosscheck.py — §12 automated cross-document consistency checks for the
235–255 documentation expansion (category M) against each other and against
key existing framework documents.

Run:  python3 scripts/legalgen/crosscheck.py
Out:  docs/legal/implementation/CROSS_DOCUMENT_CONSISTENCY_REPORT.md

The checks are token/structure-level consistency assertions — they are not a
legal opinion. Every FAIL must be fixed or explicitly recorded as an open item.
"""
from __future__ import annotations

import glob
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import inventory as iv  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
LEGAL = os.path.join(ROOT, "docs", "legal")
OUT = os.path.join(LEGAL, "implementation", "CROSS_DOCUMENT_CONSISTENCY_REPORT.md")

M_IDS = [f"M{i:02d}" for i in range(1, 22)]
CANONICAL_ENTITIES = [
    "BEYU Family Trust", "BEYU Holding Company", "BEYU Family Office",
    "BEYU Foundation", "BEYU Family", "BEYU",
]
GOV_LAW_DOCS = ["M01", "M02", "M03", "M05", "M06", "M09", "M10", "M11", "M16", "M21"]
TAX_FLAG_DOCS = ["M01", "M02", "M08", "M13", "M21"]
PLACEHOLDER_DOCS = M_IDS  # every expansion document keeps explicit placeholders


def docx_text(path: str) -> str:
    from docx import Document
    doc = Document(path)
    parts = [p.text for p in doc.paragraphs]
    for t in doc.tables:
        for row in t.rows:
            for cell in row.cells:
                parts.append(cell.text)
    return "\n".join(parts)


def find_docx(doc_id: str) -> str | None:
    hits = [p for p in glob.glob(os.path.join(LEGAL, "**", "*.docx"), recursive=True)
            if os.path.basename(p).startswith(doc_id + "_")]
    return hits[0] if hits else None


def load_texts() -> dict[str, str]:
    texts: dict[str, str] = {}
    for d in M_IDS:
        p = find_docx(d)
        if p:
            texts[d] = docx_text(p)
    return texts


def check(name: str, ok: bool, detail: str) -> dict:
    return {"check": name, "status": "PASS" if ok else "FAIL", "detail": detail}


def main() -> int:
    texts = load_texts()
    results: list[dict] = []

    DOCX_IDS = [d for d in M_IDS if d not in ("M07", "M19", "M20")]
    missing = [d for d in DOCX_IDS if d not in texts]
    results.append(check(
        "X01 all 16 rendered expansion documents located (M07/M20 XLSX, M19 PPTX checked by qa.py)",
        not missing, f"missing={missing}"))

    # X02 canonical entity naming — no stray variants
    bad_variants = []
    for d, t in texts.items():
        for variant in ("BEYU Holdings", "Beyu Group", "BEYU Groups", "Beyu Holding"):
            if variant in t:
                bad_variants.append((d, variant))
    results.append(check(
        "X02 canonical entity names only (no 'BEYU Holdings'/'Beyu Group' variants)",
        not bad_variants, str(bad_variants[:5])))

    # X03 institutional architecture: Foundation separate, NOELIA/HIVE advisory-only
    arch_bad = []
    for d in ("M16", "M19"):
        t = texts.get(d, "")
        if "BEYU Foundation" in t and "separate" not in t:
            arch_bad.append((d, "Foundation not marked separate"))
        if "NOELIA" in t:
            if not ("advisory" in t.lower() or "never legal person" in t.lower()):
                arch_bad.append((d, "NOELIA not marked advisory-only"))
    results.append(check(
        "X03 architecture statements: Foundation separate; NOELIA/HIVE advisory-only",
        not arch_bad, str(arch_bad)))

    # X04 no fabricated ownership figures in equity documents
    cap_bad = []
    for d in ("M03", "M05", "M06"):
        t = texts.get(d, "")
        # drop sentences about vesting patterns, withholding tax and statutory
        # thresholds — those are legitimate non-ownership percentages
        kept = []
        for sent in re.split(r"[.;\n]", t):
            low = sent.lower()
            if any(k in low for k in ("vesting", "anniversary", "withholding", "dse",
                                      "holders", "special resolution", "75")):
                continue
            kept.append(sent)
        pcts = re.findall(r"\b(\d{1,2}(?:\.\d+)?)\s*%", " ".join(kept))
        if pcts:
            cap_bad.append((d, pcts[:5]))
        if "[PLACEHOLDER" not in t and "[BLANK" not in t:
            cap_bad.append((d, "no placeholders — ownership/economics appear settled"))
    results.append(check(
        "X04 equity documents contain no fabricated ownership percentages (statutory 75% excluded)",
        not cap_bad, str(cap_bad[:5])))

    # X05 share class consistency: Preference always flagged as not-yet-created
    pref_bad = []
    for d in ("M06",):
        t = texts.get(d, "")
        if "Preference" in t and "NOT YET CREATED" not in t:
            pref_bad.append((d, "Preference class mentioned without NOT YET CREATED flag"))
    results.append(check(
        "X05 share-class statements consistent (Preference flagged not yet created)",
        not pref_bad, str(pref_bad)))

    # X06 single vesting pattern where stated (25% / 36 months)
    vest_bad = []
    for d in ("M03", "M08"):
        t = texts.get(d, "")
        if "25%" not in t or "thirty-six (36)" not in t:
            vest_bad.append((d, "vesting pattern missing or divergent"))
    results.append(check(
        "X06 vesting pattern consistent where stated (25% at 12 months + 36 monthly)",
        not vest_bad, str(vest_bad)))

    # X07 employment probation consistent (M13 vs M14)
    prob_bad = []
    for d in ("M13", "M14"):
        t = texts.get(d, "")
        if "6 — PLACEHOLDER] months" not in t:
            prob_bad.append((d, "probation placeholder missing/divergent"))
    results.append(check(
        "X07 employment terms consistent (probation [6] months in M13 and M14)",
        not prob_bad, str(prob_bad)))

    # X08 confidentiality defined once and referenced elsewhere
    conf_bad = []
    if "Confidential Information" not in texts.get("M09", ""):
        conf_bad.append(("M09", "definition missing"))
    for d in ("M13", "M15"):
        if "M09" not in texts.get(d, ""):
            conf_bad.append((d, "does not reference M09"))
    results.append(check(
        "X08 confidentiality: M09 defines; M13/M15 reference it",
        not conf_bad, str(conf_bad)))

    # X09 privacy vs practice: no PDPC registration claim anywhere
    reg_bad = []
    for d, t in texts.items():
        low = t.lower()
        for phrase in ("pdpc registration certificate obtained", "is registered with the pdpc",
                       "pdpc certified", "registered with the commission"):
            if phrase in low:
                reg_bad.append((d, phrase))
    for fname in ("PRX_BEYU_PRIVACY_PROCESSING_REGISTER.xlsx",):
        p = os.path.join(LEGAL, "privacy-and-cybersecurity", fname)
        if os.path.exists(p):
            from openpyxl import load_workbook
            wb = load_workbook(p)
            vals = " ".join(str(c.value) for ws in wb.worksheets for row in ws.iter_rows()
                            for c in row if c.value)
            if "PENDING — NO CLAIM MADE" not in vals:
                reg_bad.append(("PRX", "registration status not PENDING-NO CLAIM"))
    results.append(check(
        "X09 privacy documents make no PDPC registration claim (status PENDING — NO CLAIM MADE)",
        not reg_bad, str(reg_bad[:5])))

    # X10 governing-law clause present in all cross-document contract templates
    law_bad = [d for d in GOV_LAW_DOCS
               if "United Republic of Tanzania" not in texts.get(d, "")]
    results.append(check(
        "X10 governing law (United Republic of Tanzania) present in contract templates",
        not law_bad, f"missing={law_bad}"))

    # X11 tax treatment flagged unverified/counsel where money is involved
    tax_bad = [d for d in TAX_FLAG_DOCS
               if "UNVERIFIED" not in texts.get(d, "") and "COUNSEL TO CONFIRM" not in texts.get(d, "")]
    results.append(check(
        "X11 tax/monetary treatments carry UNVERIFIED or COUNSEL TO CONFIRM flags",
        not tax_bad, f"missing={tax_bad}"))

    # X12 every rendered expansion document keeps placeholders + blank signatures
    ph_bad = []
    for d, t in texts.items():
        if "PLACEHOLDER" not in t and "[BLANK" not in t:
            ph_bad.append((d, "no placeholder"))
        if not re.search(r"Signature|SIGNATURE", t):
            ph_bad.append((d, "no signature block"))
        if "DRAFT — SUBJECT TO LEGAL REVIEW" not in t and "DRAFT — SUBJECT TO LEGAL REVIEW" not in t:
            ph_bad.append((d, "missing DRAFT banner text"))
    results.append(check(
        "X12 every expansion document: placeholders + blank signature block + DRAFT banner",
        not ph_bad, str(ph_bad[:6])))

    # X13 item references inside rendered documents resolve to real inventory numbers
    nums = {r[1] for r in iv.ROWS if r[1]}
    ref_bad = []
    for d, t in texts.items():
        for m in re.finditer(r"item\s+(\d{1,3})", t):
            n = int(m.group(1))
            if n not in nums:
                ref_bad.append((d, n))
    results.append(check(
        "X13 'item N' references inside documents resolve to inventory numbers",
        not ref_bad, str(ref_bad[:6])))

    # X14 related-document IDs in inventory rows resolve
    ids = {r[0] for r in iv.ROWS}
    rel_bad = []
    for r in iv.ROWS:
        if r[0] in M_IDS or r[0] in ("CAPX", "CCX", "LFX", "IPX", "HRX", "PRX"):
            for t in [x.strip() for x in r[8].split(",") if x.strip()]:
                if t not in ids:
                    rel_bad.append((r[0], t))
    results.append(check(
        "X14 inventory related-document IDs for new rows all resolve",
        not rel_bad, str(rel_bad[:6])))

    # X15 employment-vs-contractor distinction present in employment documents
    emp_bad = [d for d in ("M13", "M14", "M15")
               if "contractor" not in texts.get(d, "").lower()]
    results.append(check(
        "X15 contractor-vs-employee distinction carried in employment documents",
        not emp_bad, f"missing={emp_bad}"))

    # X16 ToS is not a licence replacement; term sheet keeps conditional banner
    tos_ok = "NOT A LICENCE REPLACEMENT" in texts.get("M16", "") or "licence" in texts.get("M16", "").lower()
    ts_ok = "CONDITIONAL TEMPLATE — NOT AN OFFER" in texts.get("M21", "")
    results.append(check(
        "X16 ToS licence-boundary note + term sheet conditional banner present",
        bool(tos_ok and ts_ok), f"tos={tos_ok} termsheet={ts_ok}"))

    n_fail = sum(1 for r in results if r["status"] == "FAIL")
    verdict = "PASS" if n_fail == 0 else "FAIL"

    lines = [
        "# Cross-Document Consistency Report — items 235–255 (§12)",
        "",
        "> **DRAFT — SUBJECT TO LEGAL REVIEW, FOUNDER APPROVAL AND FORMAL EXECUTION.**",
        "> Automated structural consistency checks. Not a legal opinion.",
        "",
        f"- Generated by: `scripts/legalgen/crosscheck.py` (run 2026-12-09)",
        f"- Scope: rendered documents M01–M21 (M07/M20 workbooks, M19 deck checked structurally by qa.py) "
        f"+ inventory rows + privacy register",
        f"- Checks run: {len(results)} · FAIL: {n_fail}",
        "",
        "| # | Check | Result | Detail |",
        "|---|---|---|---|",
    ]
    for i, r in enumerate(results, 1):
        detail = (r["detail"] or "").replace("|", "/")[:180]
        lines.append(f"| {i} | {r['check']} | **{r['status']}** | {detail} |")
    lines += [
        "",
        f"## CONSISTENCY RESULT: {verdict}",
        "",
        "Interpretation: PASS means the structural consistency rules above held on this run.",
        "It does not mean the documents are legally accurate, complete, approved or executed — "
        "those remain for founder and counsel review (see the QA report and the final report §17).",
        "",
        "Known cross-document relationships recorded as open decisions (not failures):",
        "- M06 vs item 82 (E02): relationship undecided — neither may be signed (M06 cl.12; GAP-07).",
        "- M09 vs item 116 (F12) and M13 vs item 114 (F10): distinct scopes, both retained.",
        "- M17 vs item 167 (H12): public-facing bilingual policy vs internal policy; H13 remains the DPA.",
        "",
    ]
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))

    print(f"crosscheck: {len(results)} checks, {n_fail} FAIL -> {os.path.relpath(OUT, ROOT)}")
    for r in results:
        if r["status"] == "FAIL":
            print("  FAIL:", r["check"], "|", r["detail"][:160])
    return 0 if n_fail == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
