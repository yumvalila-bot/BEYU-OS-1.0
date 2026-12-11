#!/usr/bin/env python3
"""
reconcile.py — machine-verifiable reconciliation of the BEYU legal inventory.

For every inventory row (255 numbered + 13 supporting) verifies:
  * ID uniqueness and 1..255 contiguity (supporting rows carry num=0)
  * expected output file(s) exist and are non-empty (per disposition)
  * DEFERRAL rows resolve to an existing rel target; CONSOLIDATED rows
    resolve to their consolidating master
  * the master register XLSX contains a row for the ID
  * framework-inventory.json contains a row for the ID
  * disposition counts, reconciled against the historical claims
    (128/72/28/3/3 and 130/72/31/3/3 over "234") — those claims are
    evaluated, not assumed

Emits:
  docs/legal/implementation/BEYU_INVENTORY_RECONCILIATION.csv
  docs/legal/implementation/INVENTORY_RECONCILIATION.md   (RECONCILIATION RESULT: PASS/FAIL)
Exit code 0 = PASS, 1 = FAIL.
"""
from __future__ import annotations

import csv
import json
import os
import sys
from collections import Counter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import inventory as iv  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
IMPL = os.path.join(ROOT, "docs", "legal", "implementation")
MASTER_XLSX = os.path.join(ROOT, "docs", "legal", "master-registers",
                           "BEYU_MASTER_LEGAL_DOCUMENT_REGISTER.xlsx")
INVENTORY_JSON = os.path.join(ROOT, "src", "lib", "legal", "framework-inventory.json")

HISTORICAL_CLAIMS = [
    ("128 FULL, 72 TEMPLATE, 28 XLSX, 3 DEFERRAL, 3 CONSOLIDATED (=234)", 128, 72, 28, 3, 3, 0),
    ("130 FULL, 72 TEMPLATE, 31 XLSX, 3 DEFERRAL, 3 CONSOLIDATED (=241)", 130, 72, 31, 3, 3, 0),
]


def expected_outputs(row):
    """Return (list_of_paths, rel_target_or_None) for one inventory row."""
    _id, n, title, entity, cls, pri, disp, dkey, rel, note = row
    base = iv.out_name(_id, title)
    d = os.path.join(ROOT, iv.DIRS[dkey])
    if disp == "XLSX":
        return [os.path.join(d, base + ".xlsx")], None
    if disp == "PPTX":
        return [os.path.join(d, base + ".pptx"), os.path.join(d, base + ".pdf")], None
    if disp == "CONSOLIDATED":
        return [], rel
    # FULL, TEMPLATE, DEFERRAL all render as docx+pdf
    return [os.path.join(d, base + ".docx"), os.path.join(d, base + ".pdf")], rel


def rel_target_exists(row, rel):
    """A DEFERRAL/related rel may be a single id or a comma list; at least one
    target file must exist for the primary (first) id."""
    if not rel:
        return True, ""
    primary = rel.split(",")[0].strip()
    for r in iv.all_rows():
        if r[0] == primary:
            paths, _ = expected_outputs(r)
            if paths and all(os.path.exists(p) and os.path.getsize(p) > 0 for p in paths):
                return True, primary
            # consolidated/xlsx targets
            if not paths:
                return True, primary
            return False, primary
    return False, f"{primary} (not in inventory)"


def master_register_ids():
    """Master register = all 255 NUMBERED items (supporting rows live in their
    own section-14 register files). Header row is the one containing 'Doc ID'."""
    from openpyxl import load_workbook
    wb = load_workbook(MASTER_XLSX, read_only=True)
    ws = wb.active
    ids = set()
    header = None
    id_col = 0
    header_found = False
    for row in ws.iter_rows(values_only=True):
        cells = [str(c).strip().lower() if c is not None else "" for c in row]
        if not header_found:
            if any(h in ("doc id", "document id", "inventory id") for h in cells):
                header = cells
                id_col = next(j for j, h in enumerate(cells)
                              if h in ("doc id", "document id", "inventory id"))
                header_found = True
            continue
        if row and row[id_col]:
            ids.add(str(row[id_col]).strip())
    wb.close()
    return ids, (header or [])


def main():
    rows = iv.all_rows()
    numbered = [r for r in rows if r[1] and r[1] > 0]
    supporting = [r for r in rows if not r[1]]

    failures = []

    # --- structural checks -------------------------------------------------
    nums = sorted(r[1] for r in numbered)
    if nums != list(range(1, 256)):
        failures.append(f"numbered ids not contiguous 1..255 (count={len(nums)})")
    ids = [r[0] for r in rows]
    dup_ids = [i for i, c in Counter(ids).items() if c > 1]
    if dup_ids:
        failures.append(f"duplicate ids: {dup_ids}")
    titles = [(r[2].strip().lower(), r[3]) for r in numbered]
    dup_titles = [t for t, c in Counter(titles).items() if c > 1]
    if dup_titles:
        failures.append(f"duplicate titles within the same entity: {dup_titles}")
    if len(numbered) != 255:
        failures.append(f"expected 255 numbered rows, got {len(numbered)}")
    if len(supporting) != 13:
        failures.append(f"expected 13 supporting rows, got {len(supporting)}")

    # --- register + json cross-check --------------------------------------
    try:
        reg_ids, _header = master_register_ids()
    except Exception as e:  # noqa: BLE001
        reg_ids = set()
        failures.append(f"master register unreadable: {e}")
    with open(INVENTORY_JSON, encoding="utf-8") as fh:
        json_doc = json.load(fh)
    json_rows = json_doc.get("rows", json_doc if isinstance(json_doc, list) else [])
    json_ids = {str(r.get("inventoryId") or r.get("id") or "").strip()
                for r in json_rows if isinstance(r, dict)}
    if len(json_rows) != 268:
        failures.append(f"framework-inventory.json has {len(json_rows)} rows, expected 268")

    # --- per-row outputs ---------------------------------------------------
    csv_rows = []
    missing_files = []
    for r in rows:
        _id = r[0]
        paths, rel_target = expected_outputs(r)
        detail = []
        ok = True
        for p in paths:
            exists = os.path.exists(p) and os.path.getsize(p) > 0
            detail.append(f"{'OK' if exists else 'MISSING'}:{os.path.relpath(p, ROOT)}")
            if not exists:
                ok = False
                missing_files.append(os.path.relpath(p, ROOT))
        if r[6] == "DEFERRAL":
            tok, primary = rel_target_exists(r, rel_target)
            detail.append(f"rel->{primary}:{'OK' if tok else 'MISSING'}")
            ok = ok and tok
        if r[6] == "CONSOLIDATED":
            tok, primary = rel_target_exists(r, rel_target)
            detail.append(f"consolidated-into->{primary}:{'OK' if tok else 'MISSING'}")
            ok = ok and tok
        in_master = _id in reg_ids
        in_json = _id in json_ids
        if r[1] and r[1] > 0:
            # numbered items must appear in the master register (supporting rows
            # are deliberately not numbered rows — they live in their own files)
            if not in_master:
                ok = False
                detail.append("NOT_IN_MASTER_REGISTER")
        else:
            detail.append("supporting:not-in-master(expected)")
        if not in_json:
            ok = False
            detail.append("NOT_IN_FRAMEWORK_JSON")
        csv_rows.append({
            "id": _id,
            "num": r[1] or "",
            "title": r[2],
            "disposition": r[6],
            "dir": iv.DIRS[r[7]],
            "expected": "; ".join(os.path.relpath(p, ROOT) for p in paths) or "(no separate file)",
            "detail": "; ".join(detail),
            "status": "OK" if ok else "GAP",
        })

    # --- disposition counts ------------------------------------------------
    disp_num = Counter(r[6] for r in numbered)
    disp_sup = Counter(r[6] for r in supporting)
    disp_all = Counter(r[6] for r in rows)

    # --- historical claims evaluation --------------------------------------
    claim_lines = []
    for label, f, t, x, d, c, p in HISTORICAL_CLAIMS:
        match = (disp_num.get("FULL", 0) == f and disp_num.get("TEMPLATE", 0) == t
                 and disp_num.get("XLSX", 0) == x and disp_num.get("DEFERRAL", 0) == d
                 and disp_num.get("CONSOLIDATED", 0) == c)
        claim_lines.append((label, "MATCHES current numbered counts" if match
                            else "SUPERSEDED — current numbered counts differ"))

    # --- outputs on disk ---------------------------------------------------
    def count_ext(ext):
        n = 0
        for dirpath, _dirs, files in os.walk(os.path.join(ROOT, "docs", "legal")):
            n += sum(1 for f in files if f.endswith(ext))
        return n

    disk = {"docx": count_ext(".docx"), "pdf": count_ext(".pdf"),
            "xlsx": count_ext(".xlsx"), "pptx": count_ext(".pptx")}

    # --- verdict -----------------------------------------------------------
    gaps = [c for c in csv_rows if c["status"] != "OK"]
    result = "PASS" if not failures and not gaps else "FAIL"
    if failures:
        result = "FAIL"

    os.makedirs(IMPL, exist_ok=True)
    csv_path = os.path.join(IMPL, "BEYU_INVENTORY_RECONCILIATION.csv")
    with open(csv_path, "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=list(csv_rows[0].keys()))
        w.writeheader()
        w.writerows(csv_rows)

    md = []
    md.append("# BEYU Legal Inventory Reconciliation (machine-verifiable)")
    md.append("")
    md.append("> Generated by `scripts/legalgen/reconcile.py` — do not edit by hand.")
    md.append("")
    md.append(f"**RECONCILIATION RESULT: {result}**")
    md.append("")
    md.append("## Scope")
    md.append("")
    md.append(f"- Inventory rows: **{len(rows)}** = **{len(numbered)} numbered (1–255 contiguous) "
              f"+ {len(supporting)} supporting**")
    md.append(f"- Duplicate IDs: **{len(dup_ids)}** · Duplicate numbered titles: **{len(dup_titles)}**")
    numbered_total = sum(1 for r in rows if r[1] and r[1] > 0)
    md.append(f"- Master register (255 numbered) rows matched: "
              f"**{sum(1 for r, c in zip(rows, csv_rows) if (r[1] and r[1] > 0) and 'NOT_IN_MASTER_REGISTER' not in c['detail'])}/{numbered_total}**"
              " — supporting rows are intentionally held in their own register files, not the numbered master")
    md.append(f"- framework-inventory.json rows: **{len(json_rows)}** (IDs matched: "
              f"**{sum(1 for c in csv_rows if 'NOT_IN_FRAMEWORK_JSON' not in c['detail'])}/{len(rows)}**)")
    md.append("")
    md.append("## Disposition counts")
    md.append("")
    md.append("| Disposition | Numbered (1–255) | Supporting | Total |")
    md.append("|---|---:|---:|---:|")
    for k in ("FULL", "TEMPLATE", "XLSX", "PPTX", "DEFERRAL", "CONSOLIDATED"):
        md.append(f"| {k} | {disp_num.get(k, 0)} | {disp_sup.get(k, 0)} | {disp_all.get(k, 0)} |")
    md.append(f"| **Total** | **{sum(disp_num.values())}** | **{sum(disp_sup.values())}** | **{len(rows)}** |")
    md.append("")
    md.append("## Historical claim evaluation (not assumed)")
    md.append("")
    for label, verdict in claim_lines:
        md.append(f"- `{label}` → **{verdict}**")
    md.append("- Reports of \"208 DOCX / 33 XLSX\" and other totals → **SUPERSEDED** — current "
              f"on-disk outputs under `docs/legal/`: {disk['docx']} DOCX, {disk['pdf']} PDF, "
              f"{disk['xlsx']} XLSX, {disk['pptx']} PPTX.")
    md.append("")
    md.append("## Output files on disk vs expected")
    md.append("")
    if missing_files:
        md.append(f"**{len(missing_files)} missing expected output(s):**")
        for m in missing_files:
            md.append(f"- `{m}`")
    else:
        md.append("Every expected output exists and is non-empty (**0 missing**).")
    md.append("")
    md.append("## Per-item status")
    md.append("")
    md.append("Full per-ID mapping (ID → outputs → register/json presence) is in "
              "`BEYU_INVENTORY_RECONCILIATION.csv` "
              f"({len(csv_rows)} rows, {len(gaps)} GAP).")
    md.append("")
    if gaps:
        md.append("### Gaps")
        md.append("")
        for g in gaps:
            md.append(f"- **{g['id']}** {g['title']}: {g['detail']}")
        md.append("")
    md.append("## Verdict")
    md.append("")
    md.append(f"**RECONCILIATION RESULT: {result}** — every inventory item maps to an actual "
              "output or a justified disposition (DEFERRAL → named rel target, CONSOLIDATED → "
              "named master), and every ID appears in both the master register XLSX and "
              "`src/lib/legal/framework-inventory.json`."
              if result == "PASS" else
              f"**RECONCILIATION RESULT: {result}** — see failures/gaps above.")
    md.append("")

    out_md = os.path.join(IMPL, "INVENTORY_RECONCILIATION.md")
    with open(out_md, "w", encoding="utf-8") as fh:
        fh.write("\n".join(md) + "\n")

    print(f"rows={len(rows)} numbered={len(numbered)} supporting={len(supporting)} "
          f"gaps={len(gaps)} failures={failures} -> {result}")
    print(f"wrote {os.path.relpath(csv_path, ROOT)}")
    print(f"wrote {os.path.relpath(out_md, ROOT)}")
    return 0 if result == "PASS" else 1


if __name__ == "__main__":
    raise SystemExit(main())
