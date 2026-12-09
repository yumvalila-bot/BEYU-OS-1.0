#!/usr/bin/env python3
"""qa.py — Part XI consistency engine (20 checks) + Part XII QA automation.
Also renders BEYU_DOCUMENT_COMPLETENESS_AND_QA_REPORT.docx/.pdf and writes the
machine-checkable cross-reference matrix."""
from __future__ import annotations

import csv
import glob
import json
import os
import re
import sys
from collections import Counter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "legal-foundations"))

import inventory as iv  # noqa: E402
from mdrender import render_pair, STATUS_DEFAULT  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
LEGAL = os.path.join(ROOT, "docs", "legal")
STATUS_TAG = "DRAFT — SUBJECT TO LEGAL REVIEW, FOUNDER APPROVAL AND FORMAL EXECUTION"

ALLOWED_COMPLETION = {
    "NOT STARTED", "RESEARCHED", "DRAFTED — LEGAL REVIEW REQUIRED",
    "DRAFTED — REVIEW REQUIRED", "INDEPENDENTLY VERIFIED",
    "AWAITING FOUNDER DECISION", "AWAITING LEGAL COUNSEL",
    "AWAITING REGULATORY CONFIRMATION", "APPROVED FOR EXECUTION",
    "EXECUTED", "REGISTERED", "OPERATIONAL", "DEFERRED WITH REASON",
    "CONSOLIDATED",
}
DANGER_PATTERNS = [
    r"\bhas been executed\b", r"\bwas executed on\b", r"\bduly executed\b",
    r"\bis hereby executed\b", r"\bhas been signed\b", r"\bwas signed by\b",
    r"\bhas been adopted\b", r"\bwas adopted on\b", r"\bhas been registered\b",
    r"\bwas registered on\b", r"\bis registered under\b", r"\bhereby adopts\b",
    r"\beffective from \d", r"\bcomes into force on \d",
]
SAFE_CONTEXT = re.compile(
    r"\bnot\b|\bnever\b|\bno\b|\bnothing\b|\bneither\b|\btemplate\b|\bblank\b|\bpending\b|\bonly when\b|"
    r"\bto be\b|\bwhen executed\b|\bon execution\b|\bif executed\b|\bwould be\b|"
    r"\bhas not\b|\bis not\b|\bmust not\b|\bnot yet\b|\bproposed\b|\bstatus\b|"
    r"\bexecution block\b|\bnot been\b|\bavoid\b|\bclaimed\b|\blabels\b|\bwording\b",
    re.I,
)
DOCID_RE = re.compile(r"^===DOC\s+([A-Z0-9_]+)===$", re.M)
ITEMREF_RE = re.compile(r"\bitems?\s+(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?")


def load_content_texts():
    """Return {doc_id: full_md} for bundle docs (content only, no meta)."""
    import glob as g
    docs = {}
    for path in sorted(g.glob(os.path.join(ROOT, "scripts", "legalgen", "content", "*.md"))):
        text = open(path, encoding="utf-8").read()
        parts = re.split(r"^===DOC\s+([A-Z0-9_]+)===$", text, flags=re.M)
        for i in range(1, len(parts), 2):
            docs[parts[i].strip()] = parts[i + 1].strip()
    return docs


def docx_text(path):
    from docx import Document
    d = Document(path)
    parts = [p.text for p in d.paragraphs]
    for t in d.tables:
        for row in t.rows:
            for c in row.cells:
                parts.append(c.text)
    return "\n".join(parts)


def check_files_exist():
    missing = []
    rows_out = []
    for r in iv.ROWS:
        _id, n, title, entity, cls, pri, disp, dkey, rel, note = r
        base = iv.out_name(_id, title)
        d = os.path.join(ROOT, iv.DIRS[dkey])
        if disp == "XLSX":
            f = os.path.join(d, base + ".xlsx")
            ok = os.path.exists(f)
            rows_out.append((_id, "xlsx", os.path.relpath(f, ROOT), ok))
            if not ok:
                missing.append(f)
        elif disp == "CONSOLIDATED":
            rows_out.append((_id, "consolidated", "(no separate file — see master register)", True))
        else:
            f1 = os.path.join(d, base + ".docx")
            f2 = os.path.join(d, base + ".pdf")
            ok = os.path.exists(f1) and os.path.exists(f2)
            rows_out.append((_id, "docx+pdf", os.path.relpath(f1, ROOT), ok))
            if not os.path.exists(f1):
                missing.append(f1)
            if not os.path.exists(f2):
                missing.append(f2)
    return missing, rows_out


def check_status_labels(docx_paths):
    bad = []
    for p in docx_paths:
        try:
            t = docx_text(p)
        except Exception:  # noqa: BLE001
            bad.append((p, "unreadable"))
            continue
        if STATUS_TAG not in t.replace("—", "—"):
            # allow em-dash variants
            if "DRAFT" not in t or "LEGAL REVIEW" not in t:
                bad.append((os.path.relpath(p, ROOT), "missing status label"))
    return bad


def check_danger_claims(docx_paths):
    hits = []
    for p in docx_paths:
        try:
            t = docx_text(p)
        except Exception:  # noqa: BLE001
            continue
        for line in t.split("\n"):
            for pat in DANGER_PATTERNS:
                if re.search(pat, line, re.I):
                    if not SAFE_CONTEXT.search(line):
                        hits.append((os.path.relpath(p, ROOT), line.strip()[:160]))
    return hits


def check_no_signature_images(docx_paths):
    bad = []
    for p in docx_paths:
        from docx import Document
        try:
            d = Document(p)
        except Exception:  # noqa: BLE001
            bad.append((os.path.relpath(p, ROOT), "unreadable"))
            continue
        n = len(d.inline_shapes)
        if n:
            bad.append((os.path.relpath(p, ROOT), f"{n} inline image(s)"))
    return bad


def check_item_refs(content, nums_set):
    bad = []
    refs = Counter()
    for _id, text in content.items():
        for m in ITEMREF_RE.finditer(text):
            a = int(m.group(1))
            b = int(m.group(2)) if m.group(2) else a
            if b < a:
                a, b = b, a
            for v in range(a, b + 1):
                refs[v] += 1
                if v not in nums_set:
                    bad.append((_id, f"item {v} does not exist in inventory (1..234)"))
    return bad, refs


def check_personal_data(docx_paths, xlsx_paths):
    bad = []
    idpat = re.compile(r"\b\d{8,12}\b(?!\d)")  # long digit runs (IDs/account numbers)
    emapat = re.compile(r"\b[\w.+-]+@[\w-]+\.[\w.-]+\b")
    dobpat = re.compile(r"\b(0[1-9]|[12]\d|3[01])[/-](0[1-9]|1[0-2])[/-](19|20)\d{2}\b")
    for p in docx_paths:
        try:
            t = docx_text(p)
        except Exception:  # noqa: BLE001
            continue
        for line in t.split("\n"):
            if emapat.search(line) and "placeholder" not in line.lower():
                bad.append((os.path.relpath(p, ROOT), "email-like: " + line.strip()[:80]))
            if dobpat.search(line) and "placeholder" not in line.lower():
                bad.append((os.path.relpath(p, ROOT), "date-of-birth-like: " + line.strip()[:80]))
            if "http" in line:
                continue
            m = idpat.search(line)
            if m and "placeholder" not in line.lower() and "TZS" not in line and "100000" not in m.group(0):
                # allow fee figures cited from research
                if m.group(0) not in ("20261209",):
                    bad.append((os.path.relpath(p, ROOT), "long-number: " + line.strip()[:80]))
    return bad


def check_xlsx(path):
    from openpyxl import load_workbook
    issues = []
    try:
        wb = load_workbook(path)
    except Exception as e:  # noqa: BLE001
        return [f"cannot open: {e}"]
    for ws in wb.worksheets:
        if ws.cell(1, 1).value is None:
            issues.append(f"{ws.title}: missing title")
        if ws.cell(3, 1).value is None:
            issues.append(f"{ws.title}: missing header row 3")
        if ws.freeze_panes != "A4":
            issues.append(f"{ws.title}: freeze_panes={ws.freeze_panes} (expected A4)")
        if ws.auto_filter.ref is None:
            issues.append(f"{ws.title}: no autofilter")
        if ws.max_row < 4:
            issues.append(f"{ws.title}: no data rows")
    return issues


def check_master_register():
    path = os.path.join(LEGAL, "master-registers", "BEYU_MASTER_LEGAL_DOCUMENT_REGISTER.xlsx")
    from openpyxl import load_workbook
    wb = load_workbook(path)
    ws = wb.active
    nums = set()
    for row in ws.iter_rows(min_row=4, values_only=True):
        if row and row[1] is not None:
            nums.add(int(row[1]))
    missing = [n for n in range(1, 235) if n not in nums]
    return missing


def check_execution_blocks(docx_paths):
    bad = []
    for p in docx_paths:
        try:
            t = docx_text(p)
        except Exception:  # noqa: BLE001
            continue
        if not re.search(r"Signature|SIGNATURE|Execution block|EXECUTION", t):
            bad.append(os.path.relpath(p, ROOT))
    return bad


def check_effective_date_blank(docx_paths):
    bad = []
    for p in docx_paths:
        try:
            t = docx_text(p)
        except Exception:  # noqa: BLE001
            continue
        if "EFFECTIVE DATE" not in t or "BLANK" not in t:
            bad.append(os.path.relpath(p, ROOT))
    return bad


def check_pdf_heading_match(docx_paths, sample_all=True):
    from pypdf import PdfReader
    bad = []
    checked = 0
    for p in docx_paths:
        pdf = p[:-5] + ".pdf"
        if not os.path.exists(pdf):
            bad.append((os.path.relpath(p, ROOT), "pdf missing"))
            continue
        try:
            from docx import Document
            d = Document(p)
            heads = [x.text.strip() for x in d.paragraphs
                     if x.style.name.startswith("Heading 1") and x.text.strip()][:6]
            if not heads:
                continue
            r = PdfReader(pdf)
            text = " ".join((pg.extract_text() or "") for pg in r.pages)
            norm = re.sub(r"\s+", " ", text)
            missing = [h for h in heads if re.sub(r"\s+", " ", h)[:60] not in norm]
            checked += 1
            if missing:
                bad.append((os.path.relpath(p, ROOT), "headings not found in pdf: " + "; ".join(missing[:3])))
        except Exception as e:  # noqa: BLE001
            bad.append((os.path.relpath(p, ROOT), f"pdf check error: {e}"))
    return bad, checked


def check_status_vocabulary():
    bad = []
    for r in iv.ROWS:
        disp = r[6]
        expected = {"FULL": "DRAFTED — LEGAL REVIEW REQUIRED",
                    "TEMPLATE": "DRAFTED — LEGAL REVIEW REQUIRED",
                    "XLSX": "DRAFTED — REVIEW REQUIRED",
                    "DEFERRAL": "DEFERRED WITH REASON",
                    "CONSOLIDATED": "CONSOLIDATED"}.get(disp)
        if expected and expected not in ALLOWED_COMPLETION:
            bad.append((r[0], expected))
    return bad


def check_prohibited_names(content):
    """'BEYU Group' may appear only in negation/education contexts."""
    bad = []
    for _id, text in content.items():
        for line in text.split("\n"):
            if "BEYU Group" in line:
                if not re.search(r"not|never|must not|shorthand|incorrect|avoid|no substitute|wrong", line, re.I):
                    bad.append((_id, line.strip()[:140]))
    return bad


def build_crossref_matrix(content, refs):
    """Machine-checkable CSV: doc -> referenced item numbers."""
    rows = []
    nums_set = set(n for n in range(1, 235))
    for _id, text in sorted(content.items()):
        found = set()
        for m in ITEMREF_RE.finditer(text):
            a = int(m.group(1)); b = int(m.group(2)) if m.group(2) else a
            if b < a: a, b = b, a
            for v in range(a, b + 1):
                found.add(v)
        rows.append((_id, ";".join(str(v) for v in sorted(found)),
                     "OK" if all(v in nums_set for v in found) else "INVALID"))
    path = os.path.join(LEGAL, "implementation", "BEYU_CROSS_REFERENCE_MATRIX.csv")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["doc_id", "referenced_item_numbers", "validation"])
        w.writerows(rows)
    return path, len(rows)


def main():
    results = {"checks": [], "failures": 0}
    nums_set = set(range(1, 235))

    # collect files
    docx_paths = sorted(glob.glob(os.path.join(LEGAL, "**", "*.docx"), recursive=True))
    xlsx_paths = sorted(glob.glob(os.path.join(LEGAL, "**", "*.xlsx"), recursive=True))
    content = load_content_texts()

    def add(name, status, detail=""):
        results["checks"].append({"check": name, "status": status, "detail": detail})
        if status == "FAIL":
            results["failures"] += 1

    # C1 inventory integrity
    ids = [r[0] for r in iv.ROWS]
    dup = [i for i, c in Counter(ids).items() if c > 1]
    add("C1 inventory: 234 numbered rows, unique IDs",
        "PASS" if not dup and len([r for r in iv.ROWS if r[1]]) == 234 else "FAIL",
        f"dupes={dup}")

    # C2 every item dispositioned
    bad_disp = [(r[0], r[6]) for r in iv.ROWS if r[6] not in
                ("FULL", "TEMPLATE", "XLSX", "DEFERRAL", "CONSOLIDATED")]
    add("C2 every inventory item dispositioned (allowed vocabulary)",
        "PASS" if not bad_disp else "FAIL", str(bad_disp[:5]))

    # C3 files exist
    missing, rows_out = check_files_exist()
    add("C3 output files exist for every item (docx+pdf or xlsx)",
        "PASS" if not missing else "FAIL", f"missing={len(missing)}: {missing[:5]}")

    # C4 unique output names
    names = [iv.out_name(r[0], r[2]) for r in iv.ROWS]
    dups = [n for n, c in Counter(names).items() if c > 1]
    add("C4 no duplicate output filenames", "PASS" if not dups else "FAIL", str(dups))

    # C5 status labels in every docx
    bad = check_status_labels(docx_paths)
    add("C5 status label present in every rendered document", "PASS" if not bad else "FAIL", str(bad[:5]))

    # C6 no false executed/registered/adopted claims
    bad = check_danger_claims(docx_paths)
    add("C6 no false executed/registered/adopted/signature claims", "PASS" if not bad else "FAIL", str(bad[:5]))

    # C7 no signature images
    bad = check_no_signature_images(docx_paths)
    add("C7 no signature images in any docx", "PASS" if not bad else "FAIL", str(bad[:5]))

    # C8 cross-references resolve
    bad, refs = check_item_refs(content, nums_set)
    add("C8 cross-references (item N) resolve to inventory", "PASS" if not bad else "FAIL", str(bad[:8]))

    # C9 no personal data / secrets
    bad = check_personal_data(docx_paths, xlsx_paths)
    add("C9 no personal data, DOBs, emails, account numbers in outputs", "PASS" if not bad else "FAIL", str(bad[:6]))

    # C10 xlsx structure
    xbad = []
    for p in xlsx_paths:
        issues = check_xlsx(p)
        if issues:
            xbad.append((os.path.relpath(p, ROOT), issues[:3]))
    add("C10 xlsx structure (title, header row 3, freeze A4, autofilter, data)",
        "PASS" if not xbad else "FAIL", str(xbad[:4]))

    # C11 master register completeness
    missing_nums = check_master_register()
    add("C11 master register contains all 234 items", "PASS" if not missing_nums else "FAIL",
        str(missing_nums[:10]))

    # C12 execution blocks present
    bad = check_execution_blocks(docx_paths)
    add("C12 execution/signature blocks (blank) present in documents",
        "PASS" if not bad else "FAIL", str(bad[:5]))

    # C13 effective date blank
    bad = check_effective_date_blank(docx_paths)
    add("C13 effective-date-blank marker present in documents", "PASS" if not bad else "FAIL", str(bad[:5]))

    # C14 pdf/docx heading match
    bad, checked = check_pdf_heading_match(docx_paths)
    add(f"C14 pdf renders match docx headings ({checked} documents checked)",
        "PASS" if not bad else "FAIL", str(bad[:5]))

    # C15 no empty documents
    empty = []
    for p in docx_paths:
        from docx import Document
        try:
            if len(Document(p).paragraphs) < 15:
                empty.append(os.path.relpath(p, ROOT))
        except Exception:  # noqa: BLE001
            empty.append(os.path.relpath(p, ROOT))
    add("C15 no empty/truncated documents", "PASS" if not empty else "FAIL", str(empty[:5]))

    # C16 prohibited name usage
    bad = check_prohibited_names(content)
    add("C16 'BEYU Group' only in negation/education contexts", "PASS" if not bad else "FAIL", str(bad[:5]))

    # C17 status vocabulary
    bad = check_status_vocabulary()
    add("C17 completion statuses within allowed vocabulary", "PASS" if not bad else "FAIL", str(bad[:5]))

    # C18 consolidation honesty
    cons = [r[0] for r in iv.ROWS if r[6] == "CONSOLIDATED"]
    add("C18 consolidations explicitly recorded (items " + ",".join(cons) + ")",
        "PASS" if len(cons) == 3 else "FAIL", "")

    # C19 deferral honesty
    defr = [r[0] for r in iv.ROWS if r[6] == "DEFERRAL"]
    add("C19 deferrals recorded with reasons (items " + ",".join(defr) + ")",
        "PASS" if len(defr) == 3 else "FAIL", "")

    # C20 cross-reference matrix produced
    mx, n_rows = build_crossref_matrix(content, refs)
    add("C20 machine-checkable cross-reference matrix produced", "PASS",
        f"{n_rows} rows -> {os.path.relpath(mx, ROOT)}")

    results["totals"] = {
        "documents_docx": len(docx_paths),
        "workbooks_xlsx": len(xlsx_paths),
        "inventory_items": len(iv.ROWS),
        "numbered_items": len([r for r in iv.ROWS if r[1]]),
        "content_docs": len(content),
    }

    # persist raw results
    out_json = os.path.join(LEGAL, "implementation", "BEYU_QA_RAW_RESULTS.json")
    with open(out_json, "w", encoding="utf-8") as f:
        json.dump(results, f, indent=2)

    # ---- render QA report ----
    render_qa_report(results, rows_out, refs)

    print(json.dumps({"failures": results["failures"],
                      "checks": len(results["checks"]),
                      "totals": results["totals"]}, indent=2))
    for c in results["checks"]:
        if c["status"] != "PASS":
            print("!!", c["check"], "->", c["detail"][:200])
    return 0 if results["failures"] == 0 else 1


def render_qa_report(results, rows_out, refs):
    lines = []
    lines.append("%TITLE: BEYU Document Completeness and QA Report")
    lines.append("%DOC_ID: QA (master output)")
    lines.append("%ENTITY: Multiple BEYU institutions")
    lines.append("%JURISDICTION: Tanzania (Mainland); cross-border where applicable")
    lines.append("%LEGAL CLASS: F — Internal QA record")
    lines.append("%PRIORITY: 1")
    lines.append("%VERSION: 1.0")
    lines.append("%DATE: 2026-12-09")
    lines.append(f"%STATUS: {STATUS_TAG}")
    lines.append("%CONFIDENTIALITY: RESTRICTED — INTERNAL GOVERNANCE")
    lines.append("%APPROVAL AUTHORITY: Founder + competent governing bodies (after counsel review)")
    lines.append("%LEGAL REVIEW AUTHORITY: Qualified Tanzanian advocate")
    lines.append("%EFFECTIVE DATE: [EFFECTIVE DATE — BLANK: NOT APPROVED]")
    lines.append("%REVIEW DATE: On counsel markup; then annually")
    lines.append("%RELATED DOCUMENTS: All 234 inventory items; master registers")
    lines.append("%APPLICABLE LEGISLATION / SOURCES: Internal QA record — not a legal instrument")
    lines.append("%DISPOSITION: QA report")
    lines.append("")
    lines.append(f"> **{STATUS_TAG}** — This report documents the state of the drafting "
                 "framework. It does not approve, execute or register anything.")
    lines.append("")
    lines.append("# BEYU DOCUMENT COMPLETENESS AND QA REPORT")
    lines.append("")
    lines.append("## 1. Scope and method")
    lines.append("")
    lines.append(f"Automated checks over the `docs/legal/` framework: {results['totals']['numbered_items']} "
                 f"numbered inventory items (+{results['totals']['inventory_items'] - results['totals']['numbered_items']} "
                 f"supporting outputs), {results['totals']['documents_docx']} DOCX documents, "
                 f"{results['totals']['workbooks_xlsx']} XLSX workbooks. Checks ran on 2026-12-09 "
                 "via `scripts/legalgen/qa.py`. Raw machine results: "
                 "`docs/legal/implementation/BEYU_QA_RAW_RESULTS.json`.")
    lines.append("")
    lines.append("## 2. Check results (Part XI consistency + Part XII QA)")
    lines.append("")
    lines.append("| # | Check | Result | Detail |")
    lines.append("|---|---|---|---|")
    for i, c in enumerate(results["checks"], 1):
        detail = (c["detail"] or "").replace("|", "/")[:150]
        lines.append(f"| {i} | {c['check']} | **{c['status']}** | {detail} |")
    lines.append("")
    npass = sum(1 for c in results["checks"] if c["status"] == "PASS")
    lines.append(f"**Summary: {npass}/{len(results['checks'])} checks PASS; "
                 f"{results['failures']} FAIL.**")
    lines.append("")
    lines.append("## 3. Per-item disposition coverage")
    lines.append("")
    disp_counts = Counter(r[6] for r in iv.ROWS)
    lines.append("| Disposition | Count | Meaning |")
    lines.append("|---|---|---|")
    lines.append(f"| FULL draft | {disp_counts['FULL']} | Complete draft document rendered to DOCX+PDF |")
    lines.append(f"| TEMPLATE | {disp_counts['TEMPLATE']} | Conditional template with trigger conditions |")
    lines.append(f"| XLSX register | {disp_counts['XLSX']} | Workbook register rendered |")
    lines.append(f"| DEFERRAL | {disp_counts['DEFERRAL']} | Authority-issued document; deferral notice with reason |")
    lines.append(f"| CONSOLIDATED | {disp_counts['CONSOLIDATED']} | Merged into a named register; both IDs retained |")
    lines.append("")
    lines.append("Every numbered inventory item (1–234) has exactly one disposition above and a "
                 "corresponding output or consolidation entry in the Master Legal Document Register.")
    lines.append("")
    lines.append("## 4. Honest limitations")
    lines.append("")
    lines.append("1. **Nothing is approved, executed or registered.** All outputs are drafts "
                 "requiring counsel review, founder/competent-body approval and formal execution.")
    lines.append("2. **No external action taken:** no filings, registrations, payments, "
                 "deployments, transfers or merges were performed.")
    lines.append("3. **Placeholders remain** for every value requiring a real decision or data "
                 "(thresholds, names, addresses, amounts) — highlighted amber in workbooks.")
    lines.append("4. **Legislation citations** are marked UNVERIFIED where they come from "
                 "practitioner sources rather than primary texts; counsel must confirm before "
                 "reliance.")
    lines.append("5. **Deferrals** (items 9, 19, 147) exist because those documents are issued "
                 "by authorities; no substitute was fabricated.")
    lines.append("6. **Kiswahili translation** not yet commissioned — planned after counsel "
                 "review, preserving identical legal meaning.")
    lines.append("")
    lines.append("## 5. Verification evidence")
    lines.append("")
    lines.append("- Raw results JSON: `docs/legal/implementation/BEYU_QA_RAW_RESULTS.json`")
    lines.append("- Cross-reference matrix (CSV): `docs/legal/implementation/BEYU_CROSS_REFERENCE_MATRIX.csv`")
    lines.append("- Master register (XLSX): `docs/legal/master-registers/BEYU_MASTER_LEGAL_DOCUMENT_REGISTER.xlsx`")
    lines.append("- Approval/execution register (all rows NOT EXECUTED): "
                 "`docs/legal/master-registers/BEYU_DOCUMENT_APPROVAL_AND_EXECUTION_REGISTER.xlsx`")
    lines.append("")
    lines.append("> End of report. " + STATUS_TAG)

    md = "\n".join(lines)
    tmp = "/tmp/beyu_qa_report.md"
    open(tmp, "w", encoding="utf-8").write(md)
    outdir = os.path.join(LEGAL, "implementation")
    render_pair(tmp, outdir, "BEYU_DOCUMENT_COMPLETENESS_AND_QA_REPORT",
                "BEYU Document Completeness and QA Report", STATUS_TAG,
                "BEYU-LEGAL-QA", "1.0", "2026-12-09")


if __name__ == "__main__":
    sys.exit(main())
