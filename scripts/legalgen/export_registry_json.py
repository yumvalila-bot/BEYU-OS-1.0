#!/usr/bin/env python3
"""
export_registry_json.py — export the institutional legal inventory to JSON for
the enterprise legal-document registry seed (src/lib/legal/registry.ts).

Reads scripts/legalgen/inventory.py (the single source of truth for the
255 numbered documents + 13 supporting outputs) and writes
src/lib/legal/framework-inventory.json. Ids and numbering are carried through
verbatim — never renumbered, never renumbered, never reordered.

Usage:  python3 scripts/legalgen/export_registry_json.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))

import inventory as iv  # noqa: E402


def main() -> None:
    rows = []
    for r in iv.all_rows():
        doc_id, num, title, entity, legal_class, priority, disposition, dir_key, rel, note = r
        rows.append(
            {
                "inventoryId": doc_id,
                "num": num if num else None,
                "title": title,
                "entityCode": entity,
                "entityName": iv.entity_name(entity),
                "legalClass": legal_class,
                "priority": priority,
                "disposition": disposition,
                "dirKey": dir_key,
                "directory": iv.DIRS.get(dir_key, ""),
                "related": rel,
                "note": note,
                "jurisdiction": iv.default_jurisdiction(r),
                "approvalAuthority": iv.approval_authority(r),
                "legalReviewAuthority": iv.legal_review_authority(r),
                "outName": iv.out_name(doc_id, title),
            }
        )

    numbered = [r for r in rows if r["num"] is not None]
    supporting = [r for r in rows if r["num"] is None]
    assert len(numbered) == 255, f"expected 255 numbered rows, got {len(numbered)}"
    ids = [r["inventoryId"] for r in rows]
    assert len(ids) == len(set(ids)), "duplicate inventory ids"

    payload = {
        "generatedFrom": "scripts/legalgen/inventory.py",
        "generatedBy": "scripts/legalgen/export_registry_json.py",
        "numberedCount": len(numbered),
        "supportingCount": len(supporting),
        "rowCount": len(rows),
        "rows": rows,
    }
    out = ROOT / "src" / "lib" / "legal" / "framework-inventory.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(payload, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {out.relative_to(ROOT)}: {len(rows)} rows ({len(numbered)} numbered + {len(supporting)} supporting)")


if __name__ == "__main__":
    main()
