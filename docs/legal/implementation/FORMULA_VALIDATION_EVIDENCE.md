# Formula Validation Evidence — Cap Table (241) & Financial Model (254)

> **DRAFT — SUBJECT TO LEGAL REVIEW, FOUNDER APPROVAL AND FORMAL EXECUTION.**
> Synthetic test data only. Dummy copies are validation artifacts, not registers or models.

- Script: `scripts/legalgen/validate_formulas.py` (run 2026-12-09)
- Evaluator: Python `formulas` package (independent recalculation of the workbook formulas)
- Real workbooks:
  - `docs/legal/founders-and-equity/M07_BEYU_CAP_TABLE.xlsx`
  - `docs/legal/financial-tax-and-accounting/M20_FINANCIAL_MODEL.xlsx`
- Dummy test copies (synthetic data, clearly labelled):
  - `docs/legal/implementation/BEYU_CAP_TABLE_DUMMY_TEST_COPY.xlsx`
  - `docs/legal/implementation/BEYU_FINANCIAL_MODEL_DUMMY_TEST_COPY.xlsx`

## Results

- Real workbook `docs/legal/founders-and-equity/M07_BEYU_CAP_TABLE.xlsx` blank-input check: PASS — 20 shareholder input rows blank
- Real workbook `docs/legal/financial-tax-and-accounting/M20_FINANCIAL_MODEL.xlsx` blank-input check: PASS — 9 model input cells blank
- Cap table formula cells: 44 (≥40 required) — PASS
- Financial model formula cells: 30 (≥30 required) — PASS
- Dummy copies written: `docs/legal/implementation/BEYU_CAP_TABLE_DUMMY_TEST_COPY.xlsx`, `docs/legal/implementation/BEYU_FINANCIAL_MODEL_DUMMY_TEST_COPY.xlsx` (banner + DUMMY filenames)
- Cap table dummy evaluation: H4=60.0000% H5=30.0000% H6=10.0000% total shares=1000 — PASS
- Financial model dummy evaluation: revY1=110000.00 ebitdaY1=5000.00 netY1=3500.00 netY3=11585.00 upside=17377.50 downside=5792.50 — PASS
- Real-workbook contamination re-check: PASS (20 shareholder input rows blank; 9 model input cells blank)

## VALIDATION RESULT: PASS

Notes:
- The real workbooks contain **no** shareholder, share count, price, growth rate or actual financial figure — inputs are blank by design and remain blank.
- Dummy rows use `DUMMY-A/B/C` holder labels and synthetic round numbers only; they are not, and must never be presented as, BEYU ownership or financial facts.
- Percentages and scenario outputs above were computed by recalculating the workbook formulas, not by re-typing expected values into the real files.
