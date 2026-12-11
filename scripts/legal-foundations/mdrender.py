#!/usr/bin/env python3
"""
mdrender.py — BEYU institutional document renderer.

Renders a disciplined Markdown subset to (a) .docx via python-docx and
(b) .pdf via reportlab, so that both outputs carry identical content.

Markdown subset supported
-------------------------
%KEY: value            metadata lines (first block, before any heading)
# / ## / ### / ####    headings (levels 1-4)
plain paragraph        one or more consecutive non-blank lines
- item / * item        bullet list
1. item                ordered list (rendered as numbered paragraph list)
| a | b |              pipe table (header row + |---| separator + body rows)
> text                 callout / blockquote box
[[PAGEBREAK]]          explicit page break
---                    horizontal rule (gold rule)
**bold** *italic*      inline emphasis
[TBD: ...]             highlighted placeholder text (amber)

Author: BEYU institutional documentation pipeline
"""
from __future__ import annotations

import os
import re
import sys
from dataclasses import dataclass, field
from typing import List, Optional

# ---------------------------------------------------------------------------
# BEYU brand palette
# ---------------------------------------------------------------------------
NAVY = "#0B1F4D"
DEEP_NAVY = "#07152F"
GOLD = "#D4A017"
GREEN = "#536D46"
WHITE = "#FFFFFF"
AMBER_BG = "#FFF6E0"
CALLOUT_BG = "#EEF2F8"

STATUS_DEFAULT = "DRAFT — SUBJECT TO LEGAL REVIEW, FOUNDER APPROVAL AND FORMAL EXECUTION."


def hex_to_rgb(h: str):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


# ---------------------------------------------------------------------------
# Parser
# ---------------------------------------------------------------------------
@dataclass
class Node:
    kind: str                 # heading|para|bullet|ordered|table|callout|pagebreak|rule
    text: str = ""
    level: int = 0
    rows: List[List[str]] = field(default_factory=list)


@dataclass
class Document:
    meta: dict
    nodes: List[Node]


_META_RE = re.compile(r"^%([A-Za-z0-9_ -]+)\s*:\s*(.*)$")


def _inline(text: str) -> str:
    """Normalise inline markers to a canonical form used by both renderers."""
    text = text.replace("**", "\x01").replace("*", "\x02")
    # restore pairs
    text = text.replace("\x01", "**").replace("\x02", "*")
    return text


def parse_md(path: str) -> Document:
    with open(path, "r", encoding="utf-8") as fh:
        raw = fh.read()
    lines = raw.split("\n")
    meta: dict = {}
    nodes: List[Node] = []
    i = 0
    # metadata block (leading %KEY: value lines, allowing blank lines between)
    while i < len(lines):
        m = _META_RE.match(lines[i].strip())
        if m:
            meta[m.group(1).strip().upper()] = m.group(2).strip()
            i += 1
        elif lines[i].strip() == "" and meta:
            i += 1
        elif lines[i].strip().startswith("#") and meta:
            break
        elif not meta and lines[i].strip() == "":
            i += 1
        else:
            break

    para_buf: List[str] = []

    def flush():
        if para_buf:
            text = " ".join(x.strip() for x in para_buf).strip()
            if text:
                nodes.append(Node("para", text=_inline(text)))
            para_buf.clear()

    while i < len(lines):
        line = lines[i]
        s = line.strip()

        if s == "":
            flush()
            i += 1
            continue

        if s.upper() in ("[[PAGEBREAK]]", "<!-- PAGEBREAK -->"):
            flush()
            nodes.append(Node("pagebreak"))
            i += 1
            continue

        if s == "---":
            flush()
            nodes.append(Node("rule"))
            i += 1
            continue

        hm = re.match(r"^(#{1,4})\s+(.*)$", s)
        if hm:
            flush()
            nodes.append(Node("heading", text=_inline(hm.group(2).strip()),
                              level=len(hm.group(1))))
            i += 1
            continue

        if s.startswith("|") and s.endswith("|") and len(s) > 1:
            flush()
            rows = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                r = lines[i].strip()
                cells = [c.strip() for c in r.strip("|").split("|")]
                if not all(re.fullmatch(r":?-{2,}:?", c) for c in cells if c):
                    rows.append(cells)
                i += 1
            nodes.append(Node("table", rows=rows))
            continue

        if s.startswith("> "):
            flush()
            buf = [s[2:]]
            i += 1
            while i < len(lines) and lines[i].strip().startswith("> "):
                buf.append(lines[i].strip()[2:])
                i += 1
            nodes.append(Node("callout", text=_inline(" ".join(buf))))
            continue

        if re.match(r"^[-*]\s+", s):
            flush()
            items = []
            while i < len(lines) and re.match(r"^[-*]\s+", lines[i].strip()):
                items.append(_inline(re.sub(r"^[-*]\s+", "", lines[i].strip())))
                i += 1
            nodes.append(Node("bullet", text="\n".join(items)))
            continue

        if re.match(r"^\d+\.\s+", s):
            flush()
            items = []
            while i < len(lines) and re.match(r"^\d+\.\s+", lines[i].strip()):
                items.append(_inline(re.sub(r"^\d+\.\s+", "", lines[i].strip())))
                i += 1
            nodes.append(Node("ordered", text="\n".join(items)))
            continue

        para_buf.append(s)
        i += 1

    flush()
    return Document(meta, nodes)


def headings(doc: Document):
    return [(n.level, n.text) for n in doc.nodes if n.kind == "heading"]


def strip_md(t: str) -> str:
    return t.replace("**", "").replace("*", "")


# ---------------------------------------------------------------------------
# DOCX renderer
# ---------------------------------------------------------------------------
def render_docx(doc: Document, out_path: str, title: str, status: str,
                doc_id: str = "", version: str = "", date: str = ""):
    from docx import Document as Docx
    from docx.enum.section import WD_SECTION
    from docx.enum.table import WD_TABLE_ALIGNMENT
    from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_TAB_ALIGNMENT, WD_TAB_LEADER
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn
    from docx.shared import Cm, Pt, RGBColor

    navy = RGBColor.from_string(NAVY.lstrip("#"))
    deep = RGBColor.from_string(DEEP_NAVY.lstrip("#"))
    gold = RGBColor.from_string(GOLD.lstrip("#"))
    green = RGBColor.from_string(GREEN.lstrip("#"))
    white = RGBColor.from_string(WHITE.lstrip("#"))
    amber = RGBColor.from_string("9A6B00")

    d = Docx()

    # page setup
    sec = d.sections[0]
    sec.page_width, sec.page_height = Cm(21.0), Cm(29.7)
    sec.left_margin = sec.right_margin = Cm(2.4)
    sec.top_margin = Cm(2.2)
    sec.bottom_margin = Cm(2.0)
    sec.header_distance = Cm(1.1)
    sec.footer_distance = Cm(1.0)

    # base style
    st = d.styles["Normal"]
    st.font.name = "Georgia"
    st.font.size = Pt(10.5)
    st.element.rPr.rFonts.set(qn("w:eastAsia"), "Georgia")
    pf = st.paragraph_format
    pf.space_after = Pt(6)
    pf.line_spacing = 1.12

    def style_heading(name, size, color, before, after, bold=True, caps=False):
        s = d.styles[name]
        s.font.name = "Cambria"
        s.font.size = Pt(size)
        s.font.bold = bold
        s.font.color.rgb = color
        s.element.rPr.rFonts.set(qn("w:eastAsia"), "Cambria")
        s.paragraph_format.space_before = Pt(before)
        s.paragraph_format.space_after = Pt(after)
        s.paragraph_format.keep_with_next = True
        if caps:
            rPr = s.element.get_or_add_rPr()
            c = OxmlElement("w:caps")
            rPr.append(c)

    style_heading("Heading 1", 15, navy, 20, 8)
    style_heading("Heading 2", 12.5, navy, 14, 6)
    style_heading("Heading 3", 11, deep, 10, 4)
    style_heading("Heading 4", 10.5, green, 8, 3)

    # ---- helpers -------------------------------------------------------
    def set_cell_bg(cell, hexcolor):
        tcPr = cell._tc.get_or_add_tcPr()
        shd = OxmlElement("w:shd")
        shd.set(qn("w:val"), "clear")
        shd.set(qn("w:fill"), hexcolor.lstrip("#"))
        tcPr.append(shd)

    def add_field(paragraph, instr):
        r = paragraph.add_run()
        fc = OxmlElement("w:fldChar"); fc.set(qn("w:fldCharType"), "begin")
        it = OxmlElement("w:instrText"); it.set(qn("xml:space"), "preserve"); it.text = instr
        fc2 = OxmlElement("w:fldChar"); fc2.set(qn("w:fldCharType"), "end")
        r._r.append(fc); r._r.append(it); r._r.append(fc2)

    def add_hr(paragraph, color=GOLD, size=12):
        pPr = paragraph._p.get_or_add_pPr()
        pbdr = OxmlElement("w:pBdr")
        bottom = OxmlElement("w:bottom")
        bottom.set(qn("w:val"), "single")
        bottom.set(qn("w:sz"), str(size))
        bottom.set(qn("w:space"), "1")
        bottom.set(qn("w:color"), color.lstrip("#"))
        pbdr.append(bottom)
        pPr.append(pbdr)

    def rich(paragraph, text: str):
        """Write text with **bold** / *italic* / [TBD: ...] handling."""
        pattern = re.compile(r"(\*\*.+?\*\*|\*[^*]+?\*|\[TBD:[^\]]*\]|\[COUNSEL TO CONFIRM\]|\[PLACEHOLDER[^\]]*\])")
        pos = 0
        for m in pattern.finditer(text):
            if m.start() > pos:
                paragraph.add_run(text[pos:m.start()])
            tok = m.group(0)
            if tok.startswith("**"):
                r = paragraph.add_run(tok[2:-2]); r.bold = True
            elif tok.startswith("*") and tok.endswith("*"):
                r = paragraph.add_run(tok[1:-1]); r.italic = True
            else:
                r = paragraph.add_run(tok); r.font.color.rgb = amber
                r.bold = True
            pos = m.end()
        if pos < len(text):
            paragraph.add_run(text[pos:])

    # ---- header & footer ----------------------------------------------
    hdr = sec.header
    hp = hdr.paragraphs[0]
    hp.text = ""
    hp.paragraph_format.tab_stops.add_tab_stop(Cm(16.2), WD_TAB_ALIGNMENT.RIGHT)
    r = hp.add_run(title)
    r.font.size = Pt(8); r.font.color.rgb = navy; r.font.name = "Cambria"; r.bold = True
    r2 = hp.add_run("\t" + status)
    r2.font.size = Pt(7.5); r2.font.color.rgb = gold; r2.font.name = "Cambria"; r2.bold = True
    add_hr(hp, NAVY, 6)

    ftr = sec.footer
    fp = ftr.paragraphs[0]
    fp.text = ""
    fp.paragraph_format.tab_stops.add_tab_stop(Cm(8.1), WD_TAB_ALIGNMENT.CENTER)
    fp.paragraph_format.tab_stops.add_tab_stop(Cm(16.2), WD_TAB_ALIGNMENT.RIGHT)
    r = fp.add_run((doc_id + "  |  v" + version + "  |  " + date).strip(" |"))
    r.font.size = Pt(7.5); r.font.color.rgb = navy
    fp.add_run("\t")
    add_field(fp, " PAGE ")
    fp.add_run(" / ")
    add_field(fp, " NUMPAGES ")
    for run in fp.runs:
        run.font.size = Pt(7.5)
        run.font.color.rgb = navy
    r = fp.add_run("\tBEYU FAMILY INSTITUTIONAL FOUNDATION")
    r.font.size = Pt(7.5); r.font.color.rgb = navy; r.bold = True

    # ---- title page ----------------------------------------------------
    for _ in range(3):
        d.add_paragraph("")
    p = d.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run("BEYU FAMILY INSTITUTIONAL FOUNDATION")
    r.font.size = Pt(13); r.font.bold = True; r.font.color.rgb = gold; r.font.name = "Cambria"
    p = d.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    add_hr(p, GOLD, 18)

    p = d.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(28)
    for idx, line in enumerate(title.split("\n")):
        if idx:
            p.add_run("\n")
        r = p.add_run(line)
        r.font.size = Pt(26 if idx == 0 else 16)
        r.font.bold = True
        r.font.color.rgb = navy
        r.font.name = "Cambria"

    p = d.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(18)
    r = p.add_run(status)
    r.font.size = Pt(11.5); r.font.bold = True; r.font.color.rgb = gold

    p = d.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(6)
    r = p.add_run("NOT EXECUTED  ·  NOT REGISTERED  ·  NOT LEGALLY EFFECTIVE")
    r.font.size = Pt(10); r.font.bold = True; r.font.color.rgb = RGBColor.from_string("8A1C1C")

    # metadata table
    if doc.meta or doc_id:
        rows = []
        if doc_id:
            rows.append(("Document ID", doc_id))
        for k in ("VERSION", "DATE", "STATUS", "CLASSIFICATION", "PREPARED BY",
                  "DOCUMENT OWNER", "GOVERNING LAW", "SOURCE INSTRUMENT", "REVIEW CYCLE"):
            if k in doc.meta:
                rows.append((k.replace("_", " ").title(), doc.meta[k]))
        for k, v in doc.meta.items():
            if k not in {"VERSION", "DATE", "STATUS", "CLASSIFICATION", "PREPARED BY",
                         "DOCUMENT OWNER", "GOVERNING LAW", "SOURCE INSTRUMENT",
                         "REVIEW CYCLE", "TITLE"} and k not in dict(rows):
                rows.append((k.title(), v))
        if rows:
            p = d.add_paragraph(); p.paragraph_format.space_before = Pt(22)
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            r = p.add_run("DOCUMENT CONTROL")
            r.font.size = Pt(10.5); r.bold = True; r.font.color.rgb = navy
            t = d.add_table(rows=len(rows), cols=2)
            t.alignment = WD_TABLE_ALIGNMENT.CENTER
            t.autofit = False
            for i2, (k, v) in enumerate(rows):
                c0, c1 = t.rows[i2].cells
                c0.width, c1.width = Cm(5.0), Cm(10.5)
                pk = c0.paragraphs[0]; rk = pk.add_run(k)
                rk.bold = True; rk.font.size = Pt(9); rk.font.color.rgb = white
                pk.paragraph_format.space_after = Pt(2)
                set_cell_bg(c0, NAVY)
                pv = c1.paragraphs[0]; rv = pv.add_run(v)
                rv.font.size = Pt(9); rv.font.color.rgb = deep
                pv.paragraph_format.space_after = Pt(2)
                set_cell_bg(c1, "F5F7FA")

    d.add_page_break()

    # ---- table of contents ---------------------------------------------
    p = d.add_paragraph()
    r = p.add_run("TABLE OF CONTENTS")
    r.font.size = Pt(15); r.bold = True; r.font.color.rgb = navy; r.font.name = "Cambria"
    add_hr(p, GOLD, 12)

    toc_entries = [(lv, tx) for lv, tx in headings(doc) if lv <= 3]
    for lv, tx in toc_entries:
        tp = d.add_paragraph()
        tp.paragraph_format.space_after = Pt(2)
        tp.paragraph_format.left_indent = Cm(0.0 if lv == 1 else (0.6 if lv == 2 else 1.2))
        tp.paragraph_format.tab_stops.add_tab_stop(Cm(16.0), WD_TAB_ALIGNMENT.RIGHT,
                                                   WD_TAB_LEADER.DOTS)
        rr = tp.add_run(strip_md(tx) + "\t")
        rr.font.size = Pt(9.5 if lv == 1 else 9)
        rr.bold = (lv == 1)
        rr.font.color.rgb = navy if lv == 1 else deep
    d.add_page_break()

    # ---- body ----------------------------------------------------------
    for n in doc.nodes:
        if n.kind == "pagebreak":
            d.add_page_break()
        elif n.kind == "rule":
            p = d.add_paragraph()
            p.paragraph_format.space_before = Pt(4)
            p.paragraph_format.space_after = Pt(4)
            add_hr(p, GOLD, 8)
        elif n.kind == "heading":
            lvl = n.level
            p = d.add_paragraph(style=f"Heading {min(lvl,4)}")
            rich(p, n.text)
            if lvl == 1:
                add_hr(p, GOLD, 8)
        elif n.kind == "para":
            p = d.add_paragraph()
            p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
            rich(p, n.text)
        elif n.kind == "bullet":
            for item in n.text.split("\n"):
                p = d.add_paragraph(style="List Bullet")
                p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
                p.paragraph_format.space_after = Pt(3)
                rich(p, item)
        elif n.kind == "ordered":
            for item in n.text.split("\n"):
                p = d.add_paragraph(style="List Number")
                p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
                p.paragraph_format.space_after = Pt(3)
                rich(p, item)
        elif n.kind == "callout":
            p = d.add_paragraph()
            p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
            p.paragraph_format.left_indent = Cm(0.6)
            p.paragraph_format.right_indent = Cm(0.6)
            p.paragraph_format.space_before = Pt(6)
            p.paragraph_format.space_after = Pt(8)
            pPr = p._p.get_or_add_pPr()
            pbdr = OxmlElement("w:pBdr")
            for edge in ("top", "left", "bottom", "right"):
                e = OxmlElement(f"w:{edge}")
                e.set(qn("w:val"), "single")
                e.set(qn("w:sz"), "8" if edge != "left" else "24")
                e.set(qn("w:space"), "4")
                e.set(qn("w:color"), NAVY.lstrip("#") if edge != "left" else GOLD.lstrip("#"))
                pbdr.append(e)
            pPr.append(pbdr)
            shd = OxmlElement("w:shd")
            shd.set(qn("w:val"), "clear"); shd.set(qn("w:fill"), CALLOUT_BG.lstrip("#"))
            pPr.append(shd)
            rich(p, n.text)
            for run in p.runs:
                run.font.size = Pt(9.5)
        elif n.kind == "table":
            if not n.rows:
                continue
            ncols = max(len(r) for r in n.rows)
            t = d.add_table(rows=len(n.rows), cols=ncols)
            t.style = "Table Grid"
            t.alignment = 1
            total = 16.2
            widths = []
            for c in range(ncols):
                widths.append(total / ncols)
            for ri, row in enumerate(n.rows):
                for ci in range(ncols):
                    cell = t.rows[ri].cells[ci]
                    cell.width = Cm(widths[ci])
                    txt = row[ci] if ci < len(row) else ""
                    para = cell.paragraphs[0]
                    para.paragraph_format.space_after = Pt(2)
                    para.paragraph_format.space_before = Pt(2)
                    rich(para, txt)
                    for run in para.runs:
                        run.font.size = Pt(8.5)
                        run.font.name = "Cambria"
                        if ri == 0:
                            run.font.color.rgb = white
                            run.bold = True
                    if ri == 0:
                        set_cell_bg(cell, NAVY)
                    elif ri % 2 == 0:
                        set_cell_bg(cell, "F2F5F9")
            d.add_paragraph("")
        else:
            p = d.add_paragraph()
            rich(p, n.text)

    # final certification line
    p = d.add_paragraph()
    p.paragraph_format.space_before = Pt(18)
    add_hr(p, GOLD, 12)
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run("END OF DOCUMENT — " + STATUS_DEFAULT)
    r.font.size = Pt(9); r.bold = True; r.font.color.rgb = gold

    d.save(out_path)
    return out_path


# ---------------------------------------------------------------------------
# PDF renderer
# ---------------------------------------------------------------------------
def render_pdf(doc: Document, out_path: str, title: str, status: str,
               doc_id: str = "", version: str = "", date: str = ""):
    from reportlab.lib import colors
    from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import cm
    from reportlab.platypus import (BaseDocTemplate, Frame, HRFlowable, KeepTogether,
                                    ListFlowable, ListItem, PageBreak, PageTemplate,
                                    Paragraph, Spacer, Table, TableStyle)
    from reportlab.platypus.tableofcontents import TableOfContents

    c_navy = colors.HexColor(NAVY)
    c_deep = colors.HexColor(DEEP_NAVY)
    c_gold = colors.HexColor(GOLD)
    c_green = colors.HexColor(GREEN)
    c_white = colors.white
    c_amber = colors.HexColor("#8A6100")
    c_callout = colors.HexColor(CALLOUT_BG)

    ss = getSampleStyleSheet()
    styles = {
        "body": ParagraphStyle("body", parent=ss["Normal"], fontName="Times-Roman",
                               fontSize=9.8, leading=13.2, alignment=TA_JUSTIFY,
                               spaceAfter=6, textColor=c_deep),
        "h1": ParagraphStyle("h1", parent=ss["Heading1"], fontName="Helvetica-Bold",
                             fontSize=15, leading=18, textColor=c_navy,
                             spaceBefore=16, spaceAfter=6),
        "h2": ParagraphStyle("h2", parent=ss["Heading2"], fontName="Helvetica-Bold",
                             fontSize=12, leading=15, textColor=c_navy,
                             spaceBefore=12, spaceAfter=5),
        "h3": ParagraphStyle("h3", parent=ss["Heading3"], fontName="Helvetica-Bold",
                             fontSize=10.5, leading=13, textColor=c_deep,
                             spaceBefore=9, spaceAfter=4),
        "h4": ParagraphStyle("h4", parent=ss["Heading4"], fontName="Helvetica-Bold",
                             fontSize=9.8, leading=12, textColor=c_green,
                             spaceBefore=7, spaceAfter=3),
        "bullet": ParagraphStyle("bullet", parent=ss["Normal"], fontName="Times-Roman",
                                 fontSize=9.6, leading=12.6, alignment=TA_JUSTIFY,
                                 leftIndent=14, bulletIndent=4, spaceAfter=2),
        "callout": ParagraphStyle("callout", parent=ss["Normal"], fontName="Times-Italic",
                                  fontSize=9.2, leading=12.4, alignment=TA_JUSTIFY,
                                  textColor=c_navy, backColor=c_callout,
                                  borderPadding=(6, 8, 6, 8), spaceBefore=6, spaceAfter=8),
        "toc1": ParagraphStyle("toc1", fontName="Helvetica-Bold", fontSize=9.6,
                               leading=14, textColor=c_navy),
        "toc2": ParagraphStyle("toc2", fontName="Times-Roman", fontSize=9.2,
                               leading=13, textColor=c_deep, leftIndent=14),
        "toc3": ParagraphStyle("toc3", fontName="Times-Roman", fontSize=8.8,
                               leading=12, textColor=c_deep, leftIndent=30),
        "th": ParagraphStyle("th", fontName="Helvetica-Bold", fontSize=8,
                             leading=10, textColor=c_white),
        "td": ParagraphStyle("td", fontName="Times-Roman", fontSize=8,
                             leading=10, textColor=c_deep),
        "title": ParagraphStyle("title", fontName="Helvetica-Bold", fontSize=26,
                                leading=30, textColor=c_navy, alignment=TA_CENTER),
        "subtitle": ParagraphStyle("subtitle", fontName="Helvetica-Bold", fontSize=14,
                                   leading=18, textColor=c_navy, alignment=TA_CENTER),
        "center": ParagraphStyle("center", fontName="Helvetica", fontSize=10,
                                 leading=14, alignment=TA_CENTER, textColor=c_deep),
        "status": ParagraphStyle("status", fontName="Helvetica-Bold", fontSize=11,
                                 leading=15, alignment=TA_CENTER, textColor=c_gold),
        "red": ParagraphStyle("red", fontName="Helvetica-Bold", fontSize=9.5,
                              leading=13, alignment=TA_CENTER,
                              textColor=colors.HexColor("#8A1C1C")),
        "brand": ParagraphStyle("brand", fontName="Helvetica-Bold", fontSize=12,
                                leading=15, alignment=TA_CENTER, textColor=c_gold),
    }

    def P(text, s="body"):
        # convert inline markdown to reportlab mini-xml
        t = (text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;"))
        t = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", t)
        t = re.sub(r"(?<!\*)\*([^*]+?)\*(?!\*)", r"<i>\1</i>", t)
        t = t.replace("[TBD:", '<font color="#8A6100"><b>[TBD:')
        t = t.replace("]", "]</b></font>", 1) if "[TBD:" in t else t
        t = t.replace("[COUNSEL TO CONFIRM]",
                      '<font color="#8A6100"><b>[COUNSEL TO CONFIRM]</b></font>')
        return Paragraph(t, styles[s])

    class Doc(BaseDocTemplate):
        def __init__(self, *a, **kw):
            super().__init__(*a, **kw)
            self._bm = 0

        def beforeDocument(self):
            # reset bookmark counter every multiBuild pass so TOC keys are stable
            self._bm = 0

        def afterFlowable(self, flowable):
            if hasattr(flowable, "_toc_level"):
                lvl = flowable._toc_level
                txt = flowable._toc_text
                self._bm += 1
                key = f"bm{self._bm}"
                self.canv.bookmarkPage(key)
                self.notify("TOCEntry", (lvl, txt, self.page, key))

    page_w, page_h = A4
    frame = Frame(2.4 * cm, 2.0 * cm, page_w - 4.8 * cm, page_h - 4.4 * cm, id="main")

    def decorate(canvas, docu):
        canvas.saveState()
        # header
        canvas.setFont("Helvetica-Bold", 7.5)
        canvas.setFillColor(c_navy)
        canvas.drawString(2.4 * cm, page_h - 1.45 * cm, title.replace("\n", " ")[:78])
        canvas.setFillColor(c_gold)
        canvas.drawRightString(page_w - 2.4 * cm, page_h - 1.45 * cm, status[:64])
        canvas.setStrokeColor(c_navy)
        canvas.setLineWidth(0.6)
        canvas.line(2.4 * cm, page_h - 1.65 * cm, page_w - 2.4 * cm, page_h - 1.65 * cm)
        # footer
        canvas.setStrokeColor(c_gold)
        canvas.setLineWidth(0.6)
        canvas.line(2.4 * cm, 1.55 * cm, page_w - 2.4 * cm, 1.55 * cm)
        canvas.setFont("Helvetica", 7)
        canvas.setFillColor(c_navy)
        left = " ".join(x for x in (doc_id, "v" + version, date) if x).strip()
        canvas.drawString(2.4 * cm, 1.15 * cm, left)
        canvas.drawRightString(page_w - 2.4 * cm, 1.15 * cm,
                               f"Page {canvas.getPageNumber()}")
        canvas.drawCentredString(page_w / 2, 1.15 * cm,
                                 "BEYU FAMILY INSTITUTIONAL FOUNDATION")
        canvas.restoreState()

    story = []

    # ---- title page
    story += [
        Spacer(1, 2.2 * cm),
        P("BEYU FAMILY INSTITUTIONAL FOUNDATION", "brand"),
        HRFlowable(width="100%", thickness=2, color=c_gold, spaceBefore=6, spaceAfter=6),
        Spacer(1, 1.6 * cm),
    ]
    for idx, line in enumerate(title.split("\n")):
        story.append(P(line, "title" if idx == 0 else "subtitle"))
        story.append(Spacer(1, 4))
    story += [
        Spacer(1, 1.0 * cm),
        P(status, "status"),
        Spacer(1, 6),
        P("NOT EXECUTED  ·  NOT REGISTERED  ·  NOT LEGALLY EFFECTIVE", "red"),
        Spacer(1, 1.2 * cm),
    ]

    ctl = []
    if doc_id:
        ctl.append(("Document ID", doc_id))
    for k in ("VERSION", "DATE", "STATUS", "CLASSIFICATION", "PREPARED BY",
              "DOCUMENT OWNER", "GOVERNING LAW", "SOURCE INSTRUMENT", "REVIEW CYCLE"):
        if k in doc.meta:
            ctl.append((k.title(), doc.meta[k]))
    for k, v in doc.meta.items():
        if k not in {"VERSION", "DATE", "STATUS", "CLASSIFICATION", "PREPARED BY",
                     "DOCUMENT OWNER", "GOVERNING LAW", "SOURCE INSTRUMENT",
                     "REVIEW CYCLE", "TITLE"} and (k.title(), v) not in ctl:
            ctl.append((k.title(), v))
    if ctl:
        data = [[Paragraph(f"<b>{k}</b>", styles["th"]),
                 Paragraph(v, styles["td"])] for k, v in ctl]
        t = Table(data, colWidths=[4.6 * cm, 10.6 * cm])
        t.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (0, -1), c_navy),
            ("BACKGROUND", (1, 0), (1, -1), colors.HexColor("#F5F7FA")),
            ("GRID", (0, 0), (-1, -1), 0.4, c_navy),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("LEFTPADDING", (0, 0), (-1, -1), 6),
            ("RIGHTPADDING", (0, 0), (-1, -1), 6),
            ("TOPPADDING", (0, 0), (-1, -1), 4),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ]))
        story += [t]
    story.append(PageBreak())

    # ---- TOC
    story.append(P("TABLE OF CONTENTS", "h1"))
    story.append(HRFlowable(width="100%", thickness=1.4, color=c_gold,
                            spaceBefore=2, spaceAfter=10))
    toc = TableOfContents()
    toc.levelStyles = [styles["toc1"], styles["toc2"], styles["toc3"]]
    toc.dotsMinLevel = 0
    story.append(toc)
    story.append(PageBreak())

    # ---- body
    for n in doc.nodes:
        if n.kind == "pagebreak":
            story.append(PageBreak())
        elif n.kind == "rule":
            story.append(HRFlowable(width="100%", thickness=1, color=c_gold,
                                    spaceBefore=4, spaceAfter=6))
        elif n.kind == "heading":
            style = {1: "h1", 2: "h2", 3: "h3", 4: "h4"}[min(n.level, 4)]
            p = P(n.text, style)
            p._toc_level = min(n.level - 1, 2)
            p._toc_text = strip_md(n.text)
            story.append(p)
            if n.level == 1:
                story.append(HRFlowable(width="100%", thickness=1, color=c_gold,
                                        spaceBefore=0, spaceAfter=6))
        elif n.kind == "para":
            story.append(P(n.text))
        elif n.kind in ("bullet", "ordered"):
            items = n.text.split("\n")
            bullet = "•" if n.kind == "bullet" else None
            flow = ListFlowable(
                [ListItem(P(it, "bullet"), leftIndent=16) for it in items],
                bulletType="1" if n.kind == "ordered" else "bullet",
                start="1", leftIndent=16, bulletFontName="Times-Roman",
                bulletFontSize=9.4, spaceAfter=5)
            story.append(flow)
        elif n.kind == "callout":
            story.append(P(n.text, "callout"))
        elif n.kind == "table":
            if not n.rows:
                continue
            ncols = max(len(r) for r in n.rows)
            avail = page_w - 4.8 * cm
            data = []
            for ri, row in enumerate(n.rows):
                cells = []
                for ci in range(ncols):
                    txt = row[ci] if ci < len(row) else ""
                    cells.append(Paragraph(
                        re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>",
                               txt.replace("&", "&amp;").replace("<", "&lt;")),
                        styles["th"] if ri == 0 else styles["td"]))
                data.append(cells)
            # column widths: first col a bit narrower for clause tables
            if ncols == 2:
                widths = [avail * 0.28, avail * 0.72]
            elif ncols == 3:
                widths = [avail * 0.22, avail * 0.44, avail * 0.34]
            else:
                widths = [avail / ncols] * ncols
            t = Table(data, colWidths=widths, repeatRows=1)
            style_cmds = [
                ("BACKGROUND", (0, 0), (-1, 0), c_navy),
                ("GRID", (0, 0), (-1, -1), 0.4, c_navy),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 4),
                ("RIGHTPADDING", (0, 0), (-1, -1), 4),
                ("TOPPADDING", (0, 0), (-1, -1), 3),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
            ]
            for ri in range(1, len(data)):
                if ri % 2 == 0:
                    style_cmds.append(("BACKGROUND", (0, ri), (-1, ri),
                                       colors.HexColor("#F2F5F9")))
            t.setStyle(TableStyle(style_cmds))
            story.append(t)
            story.append(Spacer(1, 6))

    story.append(Spacer(1, 14))
    story.append(HRFlowable(width="100%", thickness=1.4, color=c_gold,
                            spaceBefore=4, spaceAfter=6))
    story.append(P(f"END OF DOCUMENT — {STATUS_DEFAULT}", "status"))

    docu = Doc(out_path, pagesize=A4,
               leftMargin=2.4 * cm, rightMargin=2.4 * cm,
               topMargin=2.2 * cm, bottomMargin=2.0 * cm,
               title=strip_md(title).replace("\n", " "),
               author="BEYU Family Institutional Foundation",
               subject=status)
    docu.addPageTemplates([PageTemplate(id="main", frames=[frame], onPage=decorate)])
    docu.multiBuild(story)
    return out_path


def render_pair(src_md: str, out_dir: str, base_name: str, title: str,
                status: str = STATUS_DEFAULT, doc_id: str = "", version: str = "",
                date: str = ""):
    doc = parse_md(src_md)
    os.makedirs(out_dir, exist_ok=True)
    x = render_docx(doc, os.path.join(out_dir, base_name + ".docx"), title, status,
                    doc_id, version, date)
    y = render_pdf(doc, os.path.join(out_dir, base_name + ".pdf"), title, status,
                   doc_id, version, date)
    return x, y


if __name__ == "__main__":
    src = sys.argv[1]
    outdir = sys.argv[2]
    base = sys.argv[3]
    ttl = sys.argv[4] if len(sys.argv) > 4 else base
    render_pair(src, outdir, base, ttl)
    print("rendered", base)
