# docs/legal — BEYU Family Trust, Family Governance and Family Office Legal Documentation Framework

> **DRAFT — SUBJECT TO LEGAL REVIEW, FOUNDER APPROVAL AND FORMAL EXECUTION.**
> Nothing in this tree is approved, signed, executed, filed or registered.

## What this is

The complete **255-document master inventory** (Categories A–M) of the BEYU
institutional framework, drafted, validated and organised as reviewable DOCX+PDF documents,
XLSX registers and one PPTX+PDF deck, plus thirteen supporting outputs (research memorandum,
QA report, roadmap and §14 registers). Includes the 235–255 documentation expansion (founders,
equity, IP, people, digital terms, fundraising). Start with:

- **`implementation/FINAL_REPORT_BEYU_LEGAL_FRAMEWORK.md`** — FINAL REPORT: 28 sections +
  full numbered-item status table (255 items).
- **`implementation/BEYU_DOCUMENT_COMPLETENESS_AND_QA_REPORT.docx/.pdf`** — QA evidence.
- **`master-registers/BEYU_MASTER_LEGAL_DOCUMENT_REGISTER.xlsx`** — every inventory item with
  disposition, status and evidence path.

## Directory map (per inventory)

| Directory | Contents |
|---|---|
| `beyu-family-trust/01-establishment` | Deed, Constitution, settlement, incorporation support (Cat. A) |
| `beyu-family-trust/02-trust-governance` | Trustee instruments, registers (Cat. A) |
| `beyu-family-trust/03-beneficiaries` | Beneficiary policies/registers (Cat. B subset) |
| `beyu-family-trust/04-assets-and-ownership` | Asset registers, IPS, transaction templates (Cat. D) |
| `beyu-family-trust/05-succession-and-estate` | Personal estate templates (Cat. C) |
| `beyu-family-governance/01..04` | Charter, Council, Assembly, family policies (Cat. B) |
| `beyu-holding-company/01..04` | Constitution, SHA, board, intercompany (Cat. E) |
| `beyu-family-office/01..05` | Constitution, manual, operations, delegation, policies (Cat. F) |
| `financial-tax-and-accounting` | Finance/tax policy set (Cat. G) |
| `compliance-and-regulatory` | Compliance, AML, BO, obligations/calendar (Cat. H) |
| `privacy-and-cybersecurity` | PDPA, security, access, breach (Cat. H subset) |
| `noelia-and-hive-governance` | AI governance set + registers (Cat. I) |
| `international-and-cross-border` | Cross-border set (Cat. J) |
| `emergency-and-continuity` | Continuity set (Cat. K + BCP/DRP) |
| `master-registers` | Master XLSX registers (Cat. L + masters) |
| `legal-research` | Legal Research Memorandum |
| `founders-and-equity` | Capital contribution, founders/exit/SHA, cap table, ESOP (Cat. M, 235/237/239–242) |
| `intellectual-property` | NDA, IP assignment, trademark package, IP register (Cat. M, 243/245/246) |
| `employment-and-people` | Non-compete, employment contracts, offer letters, HR manual (Cat. M, 244/247–249) |
| `website-and-digital` | Terms of Service with sector schedules (Cat. M, 250) |
| `investment-and-fundraising` | Investor pitch deck, conditional term sheet (Cat. M, 253/255) |
| `implementation` | FINAL REPORT, QA report, raw QA JSON, cross-reference matrix, roadmap, consistency report, formula evidence, dummy test copies |

## Standing rules for this tree

1. Status label on every document: `DRAFT — SUBJECT TO LEGAL REVIEW, FOUNDER APPROVAL AND
   FORMAL EXECUTION.`
2. Signature fields stay blank; no signature images; never mark anything signed/adopted/
   executed/registered without register evidence.
3. Placeholders `[SQUARE BRACKETS]` mark every value needing real data or a real decision.
4. Practitioner-sourced legal points are marked `UNVERIFIED — PROFESSIONAL LEGAL CONFIRMATION
   REQUIRED` until counsel confirms.
5. Beneficiary/family/identity data never enters git — registers are empty by design.
6. The Family Office is a shared capability (never owner/trustee); NOELIA/HIVE hold no legal
   authority; "BEYU Group" is never a substitute name; the BEYU Foundation is separate.

## Regeneration

```bash
python3 scripts/legalgen/build.py              # all DOCX+PDF documents (+ PPTX/PDF deck)
python3 scripts/legalgen/build_xlsx.py         # all XLSX registers (incl. cap table + model)
python3 scripts/legalgen/qa.py                 # 27 checks + QA report
python3 scripts/legalgen/crosscheck.py         # §12 cross-document consistency report
python3 scripts/legalgen/validate_formulas.py  # §15 dummy-copy formula validation + evidence
python3 scripts/legalgen/export_registry_json.py  # framework-inventory.json (268 rows)
python3 scripts/legalgen/final_report.py       # FINAL REPORT with live status table
```

Pipeline sources: `scripts/legalgen/inventory.py` (241-row inventory) +
`scripts/legalgen/content/*.md` (content bundles) + reuse of
`docs/governance/legal-foundations/institutional-foundation/` for the Deed, Constitution,
Family Office manual halves and research memorandum.
