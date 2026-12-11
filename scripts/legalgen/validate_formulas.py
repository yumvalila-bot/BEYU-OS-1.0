#!/usr/bin/env python3
"""
validate_formulas.py — §15 formula validation for item 241 (cap table) and
item 254 (financial model).

RULES ENFORCED:
  1. The REAL workbooks stay blank (no fabricated ownership, no actuals).
  2. Formulas are exercised ONLY on clearly-labelled DUMMY TEST COPY workbooks
     containing synthetic test data (never real BEYU facts).
  3. Evidence is written to
     docs/legal/implementation/FORMULA_VALIDATION_EVIDENCE.md

Run:  python3 scripts/legalgen/validate_formulas.py
"""
from __future__ import annotations

import os
import shutil
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
LEGAL = os.path.join(ROOT, "docs", "legal")
IMPL = os.path.join(LEGAL, "implementation")
CAP_REAL = os.path.join(LEGAL, "founders-and-equity", "M07_BEYU_CAP_TABLE.xlsx")
FIN_REAL = os.path.join(LEGAL, "financial-tax-and-accounting", "M20_FINANCIAL_MODEL.xlsx")
CAP_DUMMY = os.path.join(IMPL, "BEYU_CAP_TABLE_DUMMY_TEST_COPY.xlsx")
FIN_DUMMY = os.path.join(IMPL, "BEYU_FINANCIAL_MODEL_DUMMY_TEST_COPY.xlsx")
EVIDENCE = os.path.join(IMPL, "FORMULA_VALIDATION_EVIDENCE.md")

DUMMY_BANNER = ("DUMMY TEST COPY — SYNTHETIC TEST DATA ONLY — NOT REAL BEYU DATA — "
                "NOT FOR USE AS A REGISTER OR MODEL — VALIDATION ARTIFACT")


def real_is_blank(path: str) -> tuple[bool, str]:
    """The real workbook must contain no filled input values."""
    from openpyxl import load_workbook
    wb = load_workbook(path)
    if path == CAP_REAL:
        ws = wb["Cap table"]
        for r in range(4, 24):
            for c in (5, 6, 7):  # shares, par, contributed
                if ws.cell(r, c).value not in (None, ""):
                    return False, f"input filled at {ws.cell(r, c).coordinate}"
        return True, "20 shareholder input rows blank"
    if path == FIN_REAL:
        ws = wb["Inputs"]
        for r in range(4, 13):
            if ws.cell(r, 2).value not in (None, ""):
                return False, f"input filled at B{r}"
        return True, "9 model input cells blank"
    return False, "unknown workbook"


def formulas_present(path: str, minimum: int) -> tuple[bool, int]:
    from openpyxl import load_workbook
    wb = load_workbook(path)
    n = 0
    for ws in wb.worksheets:
        for row in ws.iter_rows():
            for c in row:
                if isinstance(c.value, str) and c.value.startswith("="):
                    n += 1
    return n >= minimum, n


def make_cap_dummy() -> None:
    from openpyxl import load_workbook
    from openpyxl.worksheet.datavalidation import DataValidation
    shutil.copy(CAP_REAL, CAP_DUMMY)
    wb = load_workbook(CAP_DUMMY)
    ws = wb["Cap table"]
    ws.cell(1, 1, f"{DUMMY_BANNER} — {DUMMY_BANNER and ''}BEYU Cap Table synthetic test — ownership rows below are DUMMY")
    holders = [("DUMMY-A", 600, 600000), ("DUMMY-B", 300, 300000), ("DUMMY-C", 100, 100000)]
    for i, (name, shares, contributed) in enumerate(holders):
        r = 4 + i
        ws.cell(r, 2, name)
        ws.cell(r, 4, "Ordinary")
        ws.cell(r, 5, shares)
        ws.cell(r, 6, 1000)
        ws.cell(r, 7, contributed)
        ws.cell(r, 10, "DUMMY-TEST-EVIDENCE")
        ws.cell(r, 11, "DUMMY TEST ROW")
    wb.save(CAP_DUMMY)


def make_fin_dummy() -> None:
    from openpyxl import load_workbook
    shutil.copy(FIN_REAL, FIN_DUMMY)
    wb = load_workbook(FIN_DUMMY)
    ws = wb["Read me"]
    ws.cell(1, 1, DUMMY_BANNER)
    inp = wb["Inputs"]
    values = [1000, 100, 0.10, 0.40, 50000, 0.10, 0.30, 1.5, 0.5]
    for i, v in enumerate(values):
        inp.cell(4 + i, 2, v)
    # scenario multipliers live on the Scenarios sheet
    sc = wb["Scenarios"]
    sc.cell(5, 2, 1.5)
    sc.cell(6, 2, 0.5)
    wb.save(FIN_DUMMY)


def evaluate(path: str) -> dict[str, float]:
    """Evaluate the workbook with the `formulas` package; return key cells."""
    import formulas
    xl = formulas.ExcelModel().loads(path).finish()
    sol = xl.calculate()
    out: dict[str, float] = {}
    for k, v in sol.items():
        ku = k.upper()
        out[ku] = v
    return out


def cell(sol: dict, sheet: str, ref: str) -> float:
    import re
    pat = re.compile(r"^\'\[[^\]]+\]([^\']+)'!([A-Z]+[0-9]+)$", re.I)
    sheet_u = sheet.upper()
    ref_u = ref.upper()
    for k, v in sol.items():
        m = pat.match(k)
        if not m:
            continue
        if m.group(1).upper() != sheet_u or m.group(2).upper() != ref_u:
            continue
        val = v
        for attr in ("value", "_value"):
            if hasattr(val, attr):
                try:
                    val = getattr(val, attr)
                except Exception:  # noqa: BLE001
                    pass
                break
        try:
            import pandas as pd
            if isinstance(val, pd.DataFrame):
                val = val.iloc[0, 0]
        except Exception:  # noqa: BLE001
            pass
        if hasattr(val, "shape") and getattr(val, "size", 0) >= 1:
            try:
                val = val.flat[0]
            except Exception:  # noqa: BLE001
                pass
        elif hasattr(val, "__iter__") and not isinstance(val, (str, bytes)):
            try:
                val = next(iter(val))
            except Exception:  # noqa: BLE001
                pass
        return float(val)
    raise KeyError(f"{sheet}!{ref} not found in solution ({len(sol)} keys)")


def main() -> int:
    log: list[str] = []
    failures = 0

    # 1. real workbooks blank
    for p in (CAP_REAL, FIN_REAL):
        ok, detail = real_is_blank(p)
        log.append(f"- Real workbook `{os.path.relpath(p, ROOT)}` blank-input check: "
                   f"{'PASS' if ok else 'FAIL'} — {detail}")
        if not ok:
            failures += 1

    # 2. formula presence
    ok, n = formulas_present(CAP_REAL, 40)
    log.append(f"- Cap table formula cells: {n} (≥40 required) — {'PASS' if ok else 'FAIL'}")
    failures += 0 if ok else 1
    ok, n = formulas_present(FIN_REAL, 30)
    log.append(f"- Financial model formula cells: {n} (≥30 required) — {'PASS' if ok else 'FAIL'}")
    failures += 0 if ok else 1

    # 3. build dummy copies
    os.makedirs(IMPL, exist_ok=True)
    make_cap_dummy()
    make_fin_dummy()
    log.append(f"- Dummy copies written: `{os.path.relpath(CAP_DUMMY, ROOT)}`, "
               f"`{os.path.relpath(FIN_DUMMY, ROOT)}` (banner + DUMMY filenames)")

    # 4. evaluate dummy cap table: 600/300/100 -> 60/30/10 %
    try:
        sol = evaluate(CAP_DUMMY)
        p1 = cell(sol, "Cap table", "H4") * 100
        p2 = cell(sol, "Cap table", "H5") * 100
        p3 = cell(sol, "Cap table", "H6") * 100
        total = cell(sol, "Cap table", "E24")
        cap_ok = abs(p1 - 60) < 1e-6 and abs(p2 - 30) < 1e-6 and abs(p3 - 10) < 1e-6 and total == 1000
        log.append(f"- Cap table dummy evaluation: H4={p1:.4f}% H5={p2:.4f}% H6={p3:.4f}% "
                   f"total shares={total:.0f} — {'PASS' if cap_ok else 'FAIL'}")
        failures += 0 if cap_ok else 1
    except Exception as e:  # noqa: BLE001
        log.append(f"- Cap table dummy evaluation: FAIL — {e}")
        failures += 1

    # 5. evaluate dummy financial model
    # Expected (base inputs 1000 units, TZS100, 10% growth, 40% COGS, 50,000 fixed,
    # 10% other opex, 30% tax):
    # Y1 units 1100 -> rev 110000 -> cogs 44000 -> gp 66000 -> other 11000
    #   -> EBITDA 5000 -> tax 1500 -> net 3500
    # Y3 units 1331 -> rev 133100 -> cogs 53240 -> gp 79860 -> other 13310
    #   -> EBITDA 16550 -> tax 4965 -> net 11585
    # Upside net = 11585 * 1.5 = 17377.5 ; Downside = 5792.5
    try:
        sol = evaluate(FIN_DUMMY)
        rev1 = cell(sol, "Model", "B5")
        ebitda1 = cell(sol, "Model", "B10")
        net1 = cell(sol, "Model", "B12")
        net3 = cell(sol, "Model", "D12")
        up = cell(sol, "Scenarios", "C5")
        down = cell(sol, "Scenarios", "C6")
        fin_ok = (abs(rev1 - 110000) < 1e-6 and abs(ebitda1 - 5000) < 1e-6
                  and abs(net1 - 3500) < 1e-6 and abs(net3 - 11585) < 1e-6
                  and abs(up - 17377.5) < 1e-6 and abs(down - 5792.5) < 1e-6)
        log.append(f"- Financial model dummy evaluation: revY1={rev1:.2f} ebitdaY1={ebitda1:.2f} "
                   f"netY1={net1:.2f} netY3={net3:.2f} upside={up:.2f} downside={down:.2f} "
                   f"— {'PASS' if fin_ok else 'FAIL'}")
        failures += 0 if fin_ok else 1
    except Exception as e:  # noqa: BLE001
        log.append(f"- Financial model dummy evaluation: FAIL — {e}")
        failures += 1

    # 6. real model not contaminated
    ok1, d1 = real_is_blank(CAP_REAL)
    ok2, d2 = real_is_blank(FIN_REAL)
    log.append(f"- Real-workbook contamination re-check: {'PASS' if ok1 and ok2 else 'FAIL'} ({d1}; {d2})")
    failures += 0 if (ok1 and ok2) else 1

    verdict = "PASS" if failures == 0 else "FAIL"
    lines = [
        "# Formula Validation Evidence — Cap Table (241) & Financial Model (254)",
        "",
        "> **DRAFT — SUBJECT TO LEGAL REVIEW, FOUNDER APPROVAL AND FORMAL EXECUTION.**",
        "> Synthetic test data only. Dummy copies are validation artifacts, not registers or models.",
        "",
        "- Script: `scripts/legalgen/validate_formulas.py` (run 2026-12-09)",
        "- Evaluator: Python `formulas` package (independent recalculation of the workbook formulas)",
        "- Real workbooks:",
        "  - `docs/legal/founders-and-equity/M07_BEYU_CAP_TABLE.xlsx`",
        "  - `docs/legal/financial-tax-and-accounting/M20_FINANCIAL_MODEL.xlsx`",
        "- Dummy test copies (synthetic data, clearly labelled):",
        "  - `docs/legal/implementation/BEYU_CAP_TABLE_DUMMY_TEST_COPY.xlsx`",
        "  - `docs/legal/implementation/BEYU_FINANCIAL_MODEL_DUMMY_TEST_COPY.xlsx`",
        "",
        "## Results",
        "",
        *[f"{l}" for l in log],
        "",
        f"## VALIDATION RESULT: {verdict}",
        "",
        "Notes:",
        "- The real workbooks contain **no** shareholder, share count, price, growth rate or actual "
        "financial figure — inputs are blank by design and remain blank.",
        "- Dummy rows use `DUMMY-A/B/C` holder labels and synthetic round numbers only; they are "
        "not, and must never be presented as, BEYU ownership or financial facts.",
        "- Percentages and scenario outputs above were computed by recalculating the workbook "
        "formulas, not by re-typing expected values into the real files.",
        "",
    ]
    with open(EVIDENCE, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))

    print(f"validate_formulas: {failures} failures -> {os.path.relpath(EVIDENCE, ROOT)} (result {verdict})")
    return 0 if failures == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
