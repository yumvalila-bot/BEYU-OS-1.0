# BEYU Institutional Foundation — Source Pack and Deliverables

Document ID: `BEYU-LF-INSTF` · Version 1.0 · Date 2026-12-09
Status: **`DRAFT PACK` — no instrument executed, filed or registered**
Classification: `INTERNAL`

This folder holds the **source Markdown** for the BEYU Family Institutional Foundation document set
produced under the X10THINK master implementation brief (Trust Deed + Trust Organizational
Constitution + Family Office Constitution and Operations Manual, with legal research and governance
registers).

## Rendered deliverables

Rendered outputs (DOCX + PDF + XLSX) live in **`deliverables/beyu-institutional-foundation/`**
(17 files — see the inventory below). They are generated from these sources; **the Markdown sources
are authoritative for editing**, and the rendered files must be regenerated after any source change.

| Source file | Deliverable(s) |
|---|---|
| `BEYU_INSTR_A_TRUST_DEED.md` | `BEYU_FAMILY_TRUST_DEED_DRAFT.docx` / `.pdf` |
| `BEYU_INSTR_B_TRUST_CONSTITUTION.md` | `BEYU_FAMILY_TRUST_CONSTITUTION_DRAFT.docx` / `.pdf` |
| `BEYU_INSTR_C_FAMILY_OFFICE_MANUAL.md` | `BEYU_FAMILY_OFFICE_CONSTITUTION_AND_OPERATIONS_MANUAL.docx` / `.pdf` |
| `BEYU_INSTR_R_LEGAL_RESEARCH_MEMORANDUM.md` | `BEYU_FAMILY_TRUST_LEGAL_RESEARCH_MEMORANDUM.docx` / `.pdf` |

Registers (built by `scripts/legal-foundations/build_xlsx.py`):

| Deliverable | Contents |
|---|---|
| `BEYU_INSTITUTIONAL_GOVERNANCE_AUTHORITY_MATRIX.xlsx` | 38-row proposal→review→approval→execution→oversight→audit matrix across all institutions |
| `BEYU_FAMILY_TRUST_CLAUSE_CROSS_REFERENCE.xlsx` | 35 clause mappings A↔B↔C + 22 consistency checks |
| `BEYU_FAMILY_TRUST_OPEN_DECISIONS_AND_LEGAL_RISKS.xlsx` | 18 counsel questions, 14 founder decisions, 12 live risks |
| `BEYU_FAMILY_TRUST_IMPLEMENTATION_AND_REGISTRATION_CHECKLIST.xlsx` | 48 tasks across Phases 1–9 |
| `BEYU_FAMILY_OFFICE_DELEGATION_OF_AUTHORITY.xlsx` | 20 delegation instruments (all limits `[PLACEHOLDER]`) |
| `BEYU_FAMILY_OFFICE_SERVICE_CATALOGUE.xlsx` | 35 services with SLAs, exclusions, escalation |
| `BEYU_FAMILY_OFFICE_SOP_REGISTER.xlsx` | 32 SOPs |
| `BEYU_FAMILY_OFFICE_RISK_AND_CONTROL_REGISTER.xlsx` | 30 risks with controls, owners, KRIs |
| `BEYU_FAMILY_OFFICE_IMPLEMENTATION_ROADMAP.xlsx` | 28 activities across Phases 1–9 |

## Regeneration

```bash
python3 scripts/legal-foundations/build_xlsx.py          # rebuild the nine workbooks
python3 scripts/legal-foundations/mdrender.py <src.md> <outdir> <base> "<Title>"
```

Dependencies: `python-docx`, `openpyxl`, `reportlab`, `pypdf` (QA only).

## Standing rules

1. **No monetary threshold is invented.** Every limit is `[PLACEHOLDER]` pending founder decisions
   (register: `F-04`, `F-05` in the open-decisions workbook).
2. **No registration, incorporation or eligibility is assumed.** The Trust Deed is route-neutral
   (clause 3.9) pending counsel opinion `Q-T-01`.
3. **Signature blocks stay blank.** All three instruments carry the status label
   `DRAFT — SUBJECT TO LEGAL REVIEW, FOUNDER APPROVAL AND FORMAL EXECUTION`.
4. **No confidential personal data** (IDs, addresses, accounts, asset values) is stored in this pack.
5. These documents sit **within** the existing `legal-foundations` pack (D01–D75 etc.) and do not
   replace it; where numbering or conventions interact, `MASTER_DOCUMENT_REGISTER.md` and
   `CHANGE_LOG.md` remain the pack-level registers.
