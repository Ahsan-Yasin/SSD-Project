"""Generate the StaffHub final-presentation deck (PPTX) with speaker notes.

Usage (from anywhere):
    python Deliverables/prep/tools/build_slides.py            # writes the .pptx
    python Deliverables/prep/tools/build_slides.py --pdf      # also exports PDF via PowerPoint COM
    python Deliverables/prep/tools/build_slides.py --pdf --png <dir>   # plus PNG previews for checking

Outputs:
    Deliverables/upload/StaffHub_Final_Presentation.pptx
    Deliverables/upload/StaffHub_Final_Presentation.pdf
"""

import argparse
import re
import subprocess
from pathlib import Path

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_CONNECTOR, MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, MSO_AUTO_SIZE, PP_ALIGN
from pptx.oxml.ns import qn
from pptx.oxml.xmlchemy import OxmlElement
from pptx.util import Emu, Inches, Pt

ROOT = Path(__file__).resolve().parents[3]
OUT_DIR = ROOT / "Deliverables" / "upload"
PPTX_PATH = OUT_DIR / "StaffHub_Final_Presentation.pptx"
PDF_PATH = OUT_DIR / "StaffHub_Final_Presentation.pdf"

LIVE_URL = "https://ssd-sable.vercel.app"
LIVE_URL_SHORT = "ssd-sable.vercel.app"
DECIDE = "[Presenter: decide – Ahsan or Taneer]"

# ---------------------------------------------------------------- palette
NAVY = RGBColor(0x0B, 0x1F, 0x33)
NAVY_2 = RGBColor(0x15, 0x33, 0x52)
TEAL = RGBColor(0x14, 0xB8, 0xA6)
TEAL_DARK = RGBColor(0x0B, 0x76, 0x6C)
TEAL_TINT = RGBColor(0xE6, 0xF6, 0xF4)
INK = RGBColor(0x1B, 0x27, 0x33)
MUTED = RGBColor(0x5B, 0x6B, 0x7B)
LINE = RGBColor(0xD5, 0xDE, 0xE6)
CARD = RGBColor(0xF3, 0xF6, 0xF9)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
PASS_GREEN = RGBColor(0x16, 0x7D, 0x45)
PASS_TINT = RGBColor(0xE3, 0xF4, 0xEA)
WARN = RGBColor(0xB4, 0x3C, 0x2E)
PALE_ON_NAVY = RGBColor(0xB9, 0xC8, 0xD6)

FONT = "Segoe UI"
FONT_SEMI = "Segoe UI Semibold"
FONT_CODE = "Consolas"

SLIDE_W = Inches(13.333)
SLIDE_H = Inches(7.5)


# ---------------------------------------------------------------- helpers
def set_bg(slide, color):
    fill = slide.background.fill
    fill.solid()
    fill.fore_color.rgb = color


def rect(slide, x, y, w, h, fill=None, line=None, shape=MSO_SHAPE.RECTANGLE, line_w=1.0):
    shp = slide.shapes.add_shape(shape, Inches(x), Inches(y), Inches(w), Inches(h))
    if fill is None:
        shp.fill.background()
    else:
        shp.fill.solid()
        shp.fill.fore_color.rgb = fill
    if line is None:
        shp.line.fill.background()
    else:
        shp.line.color.rgb = line
        shp.line.width = Pt(line_w)
    shp.shadow.inherit = False
    if shape == MSO_SHAPE.ROUNDED_RECTANGLE:
        shp.adjustments[0] = 0.08
    shp.text_frame.text = ""
    return shp


_TOKEN = re.compile(r"(\*\*.+?\*\*|`.+?`)")


def add_runs(p, text, size, color, bold=False, font=FONT):
    """Add runs to paragraph p. Supports **bold** and `code` inline markup."""
    for part in _TOKEN.split(text):
        if not part:
            continue
        run = p.add_run()
        f = run.font
        f.size = Pt(size)
        f.color.rgb = color
        f.name = font
        f.bold = bold
        if part.startswith("**") and part.endswith("**"):
            run.text = part[2:-2]
            f.bold = True
            f.name = FONT_SEMI if font == FONT else font
            f.bold = False if f.name == FONT_SEMI else True
        elif part.startswith("`") and part.endswith("`"):
            run.text = part[1:-1]
            f.name = FONT_CODE
            f.color.rgb = TEAL_DARK if color != WHITE else TEAL
        else:
            run.text = part


def set_bullet(p, color=TEAL, indent_in=0.32, char="■", size_pct=70):
    pPr = p._p.get_or_add_pPr()
    pPr.set("marL", str(Inches(indent_in)))
    pPr.set("indent", str(-Inches(indent_in)))
    bu_clr = OxmlElement("a:buClr")
    srgb = OxmlElement("a:srgbClr")
    srgb.set("val", str(color))
    bu_clr.append(srgb)
    bu_sz = OxmlElement("a:buSzPct")
    bu_sz.set("val", str(size_pct * 1000))
    bu_font = OxmlElement("a:buFont")
    bu_font.set("typeface", "Arial")
    bu_char = OxmlElement("a:buChar")
    bu_char.set("char", char)
    for el in (bu_clr, bu_sz, bu_font, bu_char):
        pPr.append(el)


def text(slide, x, y, w, h, paras, size=20, color=INK, bold=False, align=PP_ALIGN.LEFT,
         anchor=MSO_ANCHOR.TOP, font=FONT, bullets=False, space_after=8, line_spacing=None,
         margins=(0.05, 0.03, 0.05, 0.03), bullet_color=TEAL):
    """paras: str or list of str / dict(text=..., size=, color=, bold=, font=, bullet=, align=)."""
    box = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = box.text_frame
    fill_text_frame(tf, paras, size, color, bold, align, anchor, font, bullets, space_after,
                    line_spacing, margins, bullet_color)
    return box


def fill_text_frame(tf, paras, size=20, color=INK, bold=False, align=PP_ALIGN.LEFT,
                    anchor=MSO_ANCHOR.TOP, font=FONT, bullets=False, space_after=8,
                    line_spacing=None, margins=(0.05, 0.03, 0.05, 0.03), bullet_color=TEAL):
    tf.word_wrap = True
    tf.auto_size = MSO_AUTO_SIZE.NONE
    tf.vertical_anchor = anchor
    tf.margin_left, tf.margin_top, tf.margin_right, tf.margin_bottom = (Inches(m) for m in margins)
    if isinstance(paras, str):
        paras = [paras]
    for i, item in enumerate(paras):
        spec = {"text": item} if isinstance(item, str) else dict(item)
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = spec.get("align", align)
        p.space_after = Pt(spec.get("space_after", space_after))
        if line_spacing:
            p.line_spacing = line_spacing
        add_runs(p, spec["text"], spec.get("size", size), spec.get("color", color),
                 spec.get("bold", bold), spec.get("font", font))
        if spec.get("bullet", bullets):
            set_bullet(p, color=spec.get("bullet_color", bullet_color))
    return tf


def arrow(slide, x1, y1, x2, y2, color=MUTED, width=2.0):
    conn = slide.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(x1), Inches(y1),
                                      Inches(x2), Inches(y2))
    conn.line.color.rgb = color
    conn.line.width = Pt(width)
    ln = conn.line._get_or_add_ln()
    tail = OxmlElement("a:tailEnd")
    tail.set("type", "triangle")
    tail.set("w", "med")
    tail.set("len", "med")
    ln.append(tail)
    return conn


def notes(slide, speaker, seconds, say, do=None):
    body = [f"SPEAKER: {speaker}", f"TIME: about {seconds} seconds", "", "SAY: " + say]
    if do:
        body += ["", "DO: " + do]
    slide.notes_slide.notes_text_frame.text = "\n".join(body)


def content_slide(prs, title, kicker, number):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    set_bg(slide, WHITE)
    # left accent + title
    rect(slide, 0.6, 0.55, 0.09, 0.78, fill=TEAL)
    text(slide, 0.85, 0.32, 9.6, 0.36, kicker.upper(), size=13, color=TEAL_DARK, font=FONT_SEMI,
         margins=(0, 0, 0, 0))
    text(slide, 0.85, 0.62, 11.8, 0.8, title, size=34, color=NAVY, font=FONT_SEMI,
         margins=(0, 0, 0, 0))
    # footer
    rect(slide, 0.6, 6.98, 12.13, 0.015, fill=LINE)
    text(slide, 0.6, 7.04, 6.0, 0.32, "StaffHub · Secure Software Development – Final Project",
         size=11, color=MUTED, margins=(0, 0, 0, 0))
    text(slide, 6.2, 7.04, 6.0, 0.32, "Live: " + LIVE_URL, size=11, color=TEAL_DARK,
         align=PP_ALIGN.RIGHT, margins=(0, 0, 0, 0))
    text(slide, 12.25, 7.04, 0.48, 0.32, str(number), size=11, color=MUTED, align=PP_ALIGN.RIGHT,
         margins=(0, 0, 0, 0))
    return slide


def card(slide, x, y, w, h, heading, lines, size=18, fill=CARD, heading_color=NAVY,
         bullets=True, heading_size=20, accent=TEAL):
    rect(slide, x, y, w, h, fill=fill, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
    rect(slide, x, y + 0.22, 0.07, 0.5, fill=accent)
    text(slide, x + 0.25, y + 0.15, w - 0.45, 0.6, heading, size=heading_size,
         color=heading_color, font=FONT_SEMI, anchor=MSO_ANCHOR.MIDDLE, margins=(0, 0, 0, 0))
    text(slide, x + 0.25, y + 0.85, w - 0.45, h - 1.0, lines, size=size, bullets=bullets,
         space_after=7, margins=(0, 0, 0, 0))


def style_cell(cell, value, size=18, color=INK, bold=False, fill=WHITE, align=PP_ALIGN.LEFT,
               font=FONT):
    cell.fill.solid()
    cell.fill.fore_color.rgb = fill
    cell.margin_left = cell.margin_right = Inches(0.12)
    cell.margin_top = cell.margin_bottom = Inches(0.05)
    cell.vertical_anchor = MSO_ANCHOR.MIDDLE
    tf = cell.text_frame
    tf.word_wrap = True
    tf.text = ""
    p = tf.paragraphs[0]
    p.alignment = align
    add_runs(p, value, size, color, bold, font)


def table(slide, x, y, col_widths, rows, row_h=0.5, header_h=0.5, size=18, header_size=16,
          col_align=None, result_col=None):
    n_rows, n_cols = len(rows), len(col_widths)
    gt = slide.shapes.add_table(n_rows, n_cols, Inches(x), Inches(y),
                                Inches(sum(col_widths)), Inches(header_h + row_h * (n_rows - 1)))
    tbl = gt.table
    # drop the built-in style banding so our colours are the only ones applied
    tbl_pr = gt._element.graphic.graphicData.tbl.tblPr
    tbl_pr.set("firstRow", "0")
    tbl_pr.set("bandRow", "0")
    for i, wd in enumerate(col_widths):
        tbl.columns[i].width = Inches(wd)
    for r, row in enumerate(rows):
        tbl.rows[r].height = Inches(header_h if r == 0 else row_h)
        for c, value in enumerate(row):
            align = (col_align or {}).get(c, PP_ALIGN.LEFT)
            if r == 0:
                style_cell(tbl.cell(r, c), value, header_size, WHITE, False, NAVY, align, FONT_SEMI)
            elif result_col is not None and c == result_col:
                style_cell(tbl.cell(r, c), value, size, PASS_GREEN, False, PASS_TINT, align,
                           FONT_SEMI)
            else:
                fill = WHITE if r % 2 else CARD
                style_cell(tbl.cell(r, c), value, size, INK, False, fill, align)
    return tbl


# ---------------------------------------------------------------- slides
def slide_title(prs):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    set_bg(s, NAVY)
    rect(s, 0, 0, 0.22, 7.5, fill=TEAL)
    text(s, 0.95, 0.85, 11, 0.4, "SECURE SOFTWARE DEVELOPMENT – FINAL PROJECT", size=15,
         color=TEAL, font=FONT_SEMI, margins=(0, 0, 0, 0))
    text(s, 0.95, 1.35, 11.5, 1.3, "StaffHub", size=72, color=WHITE, font=FONT_SEMI,
         margins=(0, 0, 0, 0))
    text(s, 0.95, 2.6, 11.5, 0.7, "Secure Employee Management", size=32, color=PALE_ON_NAVY,
         margins=(0, 0, 0, 0))
    # live URL pill
    pill = rect(s, 0.95, 3.65, 9.4, 0.9, fill=NAVY_2, line=TEAL, shape=MSO_SHAPE.ROUNDED_RECTANGLE,
                line_w=1.5)
    pill.adjustments[0] = 0.5
    text(s, 1.3, 3.65, 1.3, 0.9, "LIVE", size=16, color=TEAL, font=FONT_SEMI,
         anchor=MSO_ANCHOR.MIDDLE, margins=(0, 0, 0, 0))
    text(s, 2.15, 3.65, 8.1, 0.9, LIVE_URL, size=22, color=WHITE, font=FONT_SEMI,
         anchor=MSO_ANCHOR.MIDDLE, margins=(0, 0, 0, 0))
    # members
    for i, (name, reg, module) in enumerate([("Ahsan", "23F-3063", "Employee Directory"),
                                             ("Taneer", "23F-3100", "Add Employee Record")]):
        x = 0.95 + i * 4.6
        rect(s, x, 5.25, 0.06, 1.05, fill=TEAL)
        text(s, x + 0.25, 5.2, 4.2, 1.2, [
            {"text": name, "size": 26, "color": WHITE, "font": FONT_SEMI, "space_after": 0},
            {"text": f"{reg}  ·  {module}", "size": 18, "color": PALE_ON_NAVY},
        ], margins=(0, 0, 0, 0))
    notes(s, "Ahsan", 20,
          "Good morning. We are Ahsan and Taneer, and this is StaffHub, a secure employee "
          "management web app. It is live on Vercel at the URL on screen, and almost everything "
          "we show today will be on the live site, not localhost.",
          "Have the live site already open in a second browser tab before starting.")


def slide_overview(prs, n):
    s = content_slide(prs, "What StaffHub does", "Project overview", n)
    text(s, 0.85, 1.55, 11.8, 0.9,
         "A small HR system: HR adds and manages employee records; every employee signs in to "
         "see the directory, their own profile and leave, and to request leave.",
         size=22, color=INK, margins=(0, 0, 0, 0))
    cards = [
        ("Add Employee Record", "Taneer · 23F-3100",
         ["HR / Admin only", "Server-side validated form", "Duplicate ID / email → 409"]),
        ("Employee Directory", "Ahsan · 23F-3063",
         ["Any signed-in user", "Search, filter, sort", "Employee details view"]),
        ("Employee Portal", "Shared",
         ["Profile, balances, news", "Own leave requests only", "Supporting document upload"]),
    ]
    for i, (head, owner, lines) in enumerate(cards):
        x = 0.85 + i * 4.0
        rect(s, x, 2.75, 3.7, 3.6, fill=CARD, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
        rect(s, x, 2.75, 3.7, 0.09, fill=TEAL)
        text(s, x + 0.3, 3.0, 3.2, 0.5, head, size=22, color=NAVY, font=FONT_SEMI,
             margins=(0, 0, 0, 0))
        text(s, x + 0.3, 3.5, 3.2, 0.4, owner, size=16, color=TEAL_DARK, font=FONT_SEMI,
             margins=(0, 0, 0, 0))
        text(s, x + 0.3, 4.1, 3.2, 2.1, lines, size=19, bullets=True, space_after=9,
             margins=(0, 0, 0, 0))
    text(s, 0.85, 6.5, 11.8, 0.4,
         "Fictional demo data only  ·  HTTPS on Vercel  ·  roles: HR, Admin, Employee",
         size=16, color=MUTED, margins=(0, 0, 0, 0))
    notes(s, "Ahsan", 30,
          "StaffHub has two core modules. Taneer built Add Employee Record, which only HR or Admin "
          "can use, and I built the Employee Directory, which any signed-in user can search. "
          "Both sit on one shared backend with an employee portal for profile and leave requests. "
          "All data is fictional.")


def slide_architecture(prs, n):
    s = content_slide(prs, "Architecture", "How a request flows", n)

    def box(x, y, w, h, title, sub, fill=CARD, title_color=NAVY, line=None):
        rect(s, x, y, w, h, fill=fill, line=line, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
        text(s, x + 0.12, y + 0.15, w - 0.24, h - 0.3, [
            {"text": title, "size": 20, "color": title_color, "font": FONT_SEMI, "space_after": 6},
            {"text": sub, "size": 16, "color": MUTED},
        ], align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE, margins=(0, 0, 0, 0))

    box(0.6, 2.75, 2.35, 2.0, "Browser", "HTML, CSS, JS\nrenders data as text")
    arrow(s, 2.95, 3.75, 3.6, 3.75, color=TEAL_DARK, width=2.5)
    text(s, 2.85, 3.25, 0.85, 0.4, "HTTPS", size=14, color=TEAL_DARK, font=FONT_SEMI,
         align=PP_ALIGN.CENTER, margins=(0, 0, 0, 0))
    box(3.6, 2.75, 2.2, 2.0, "Vercel edge", "HTTPS + HSTS\n(trust proxy)")
    arrow(s, 5.8, 3.75, 6.45, 3.75, color=TEAL_DARK, width=2.5)

    # Express API with security layers
    rect(s, 6.45, 1.6, 3.75, 5.0, fill=NAVY, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
    text(s, 6.6, 1.72, 3.45, 0.5, "Express 5 · Vercel function", size=19, color=WHITE,
         font=FONT_SEMI, align=PP_ALIGN.CENTER, margins=(0, 0, 0, 0))
    layers = ["Helmet: CSP, nosniff, no framing",
              "Origin check · no-store · 10 KB",
              "requireAuth  (JWT cookie)",
              "requireRole  (HR / Admin / Emp.)",
              "Validation → prepared SQL"]
    for i, label in enumerate(layers):
        y = 2.32 + i * 0.83
        rect(s, 6.68, y, 3.3, 0.68, fill=NAVY_2, line=TEAL, shape=MSO_SHAPE.ROUNDED_RECTANGLE,
             line_w=0.75)
        text(s, 6.75, y, 3.16, 0.68, label, size=15, color=WHITE, align=PP_ALIGN.CENTER,
             anchor=MSO_ANCHOR.MIDDLE, margins=(0, 0, 0, 0))

    arrow(s, 10.2, 2.95, 10.75, 2.95, color=TEAL_DARK, width=2.5)
    arrow(s, 10.2, 5.25, 10.75, 5.25, color=TEAL_DARK, width=2.5)
    box(10.75, 2.0, 2.0, 1.9, "MongoDB Atlas", "shared cloud DB", fill=TEAL_TINT)
    box(10.75, 4.3, 2.0, 1.9, "Attachments", "binary in MongoDB,\nnot on disk", fill=TEAL_TINT)
    text(s, 10.6, 6.25, 2.3, 0.4, "One DB shared by all instances", size=12, color=MUTED,
         align=PP_ALIGN.CENTER, margins=(0, 0, 0, 0))

    text(s, 0.6, 5.2, 5.4, 1.4, [
        {"text": "Stack", "size": 16, "color": TEAL_DARK, "font": FONT_SEMI, "space_after": 2},
        {"text": "Node.js 20 · Express 5 · MongoDB · bcryptjs · "
                 "jsonwebtoken · Helmet · express-rate-limit · vanilla HTML/CSS/JS",
         "size": 16, "color": INK},
    ], margins=(0, 0, 0, 0))
    notes(s, "Taneer", 40,
          "The browser talks to the app only over HTTPS. Vercel's edge ends TLS and runs our "
          "Express API as one serverless function, and every request, even for HTML pages, passes "
          "through security layers in order: headers, origin check, authentication, role check, "
          "then validation before any database call. Data lives in a shared MongoDB Atlas database "
          "used by every instance, and leave attachments are stored inside MongoDB, so nothing "
          "depends on the function's local disk.")


def slide_auth(prs, n):
    s = content_slide(prs, "Authentication: secure login & logout", "Security implementation 1/5", n)
    text(s, 0.85, 1.65, 6.9, 5.2, [
        "Passwords stored as **bcrypt** hashes (cost 12)",
        "Signed **JWT** (HS256), expires after **1 hour**",
        "Issuer, audience and algorithm pinned when verifying",
        "Same message for wrong email or password",
        "Rate limit: **10 logins / 15 min** → 429",
        "Logout clears the cookie → API returns 401",
    ], size=21, bullets=True, space_after=14, margins=(0, 0, 0, 0))
    # cookie card
    rect(s, 8.05, 1.7, 4.7, 4.9, fill=NAVY, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
    text(s, 8.4, 1.95, 4.1, 0.45, "SESSION COOKIE", size=14, color=TEAL, font=FONT_SEMI,
         margins=(0, 0, 0, 0))
    text(s, 8.4, 2.45, 4.1, 2.5, [
        {"text": "staffhub_session=<JWT>", "font": FONT_CODE, "size": 18, "color": WHITE},
        {"text": "HttpOnly", "font": FONT_CODE, "size": 18, "color": TEAL},
        {"text": "Secure", "font": FONT_CODE, "size": 18, "color": TEAL},
        {"text": "SameSite=Strict", "font": FONT_CODE, "size": 18, "color": TEAL},
        {"text": "Max-Age=3600", "font": FONT_CODE, "size": 18, "color": TEAL},
    ], space_after=4, margins=(0, 0, 0, 0))
    text(s, 8.4, 5.05, 4.1, 1.4,
         "JavaScript cannot read it, it only travels over HTTPS, and other sites cannot send it.",
         size=17, color=PALE_ON_NAVY, margins=(0, 0, 0, 0))
    notes(s, "Taneer", 35,
          "Passwords are never stored, only bcrypt hashes. After login the server issues a "
          "one-hour signed token inside an HttpOnly, Secure, SameSite Strict cookie, so page "
          "scripts cannot steal it and other sites cannot ride on it. Wrong email and wrong "
          "password give the same message, logins are rate limited, and logout clears the cookie.")


def slide_authz(prs, n):
    s = content_slide(prs, "Authorization: roles & ownership", "Security implementation 2/5", n)
    roles = [("HR / Admin", ["Add employees", "View directory", "Own portal & leave"]),
             ("Employee", ["View directory", "Own portal & leave", "Add Employee → 403"])]
    for i, (role, caps) in enumerate(roles):
        x = 0.85 + i * 3.05
        rect(s, x, 1.7, 2.8, 2.75, fill=CARD, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
        rect(s, x, 1.7, 2.8, 0.6, fill=NAVY if i == 0 else TEAL_DARK,
             shape=MSO_SHAPE.ROUNDED_RECTANGLE)
        text(s, x, 1.7, 2.8, 0.6, role, size=19, color=WHITE, font=FONT_SEMI,
             align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE, margins=(0, 0, 0, 0))
        text(s, x + 0.25, 2.5, 2.4, 1.9, caps, size=18, bullets=True, space_after=8,
             margins=(0, 0, 0, 0))
    text(s, 7.15, 1.7, 5.6, 2.8, [
        "**requireAuth** + **requireRole** on API routes **and** on protected HTML pages",
        "Checked on the server, not just hidden in the UI",
    ], size=20, bullets=True, space_after=14, margins=(0, 0, 0, 0))
    # ownership strip
    rect(s, 0.85, 4.8, 11.9, 1.85, fill=NAVY, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
    text(s, 1.2, 4.95, 5.2, 0.45, "OWNERSHIP IN EVERY QUERY", size=14, color=TEAL,
         font=FONT_SEMI, margins=(0, 0, 0, 0))
    text(s, 1.2, 5.4, 6.3, 1.1, "... WHERE id = ? AND user_id = ?", size=22, color=WHITE,
         font=FONT_CODE, anchor=MSO_ANCHOR.MIDDLE, margins=(0, 0, 0, 0))
    text(s, 7.7, 4.95, 4.85, 1.6,
         "Someone else's record returns **404, not 403**, so attackers cannot even learn it exists.",
         size=19, color=WHITE, anchor=MSO_ANCHOR.MIDDLE, margins=(0, 0, 0, 0))
    notes(s, "Ahsan", 35,
          "There are three roles. Only HR and Admin can add employees; everyone signed in can use "
          "the directory and their own portal. The checks run on the server for both the API and "
          "the HTML pages, so typing a URL does not bypass them. For personal data, the user's ID "
          "is part of the SQL query itself, and another user's record simply returns 404, which "
          "does not even confirm it exists.")


def slide_validation(prs, n):
    s = content_slide(prs, "Input validation & secure database", "Security implementation 3/5", n)
    card(s, 0.85, 1.65, 5.8, 5.0, "Server-side validation", [
        "Allowlist patterns: name, `EMP-0000` ID, `@staffhub.example` email",
        "Department from a fixed list",
        "Real calendar dates and valid ranges",
        "Leave reason max 200 characters",
        "JSON body max **10 KB** → 413",
        "Client checks are only for convenience",
    ], size=18)
    card(s, 6.95, 1.65, 5.8, 5.0, "Database layer", [
        "Only **prepared statements** with `?` placeholders",
        "CHECK constraints: role, status, leave type, end ≥ start",
        "UNIQUE email and ID → 409 Conflict",
        "Foreign keys with ON DELETE CASCADE",
        "DB errors logged on server; client gets a generic message",
    ], size=18)
    notes(s, "Taneer", 30,
          "We never trust the browser. Every field is checked again on the server against strict "
          "allowlist patterns, dates must be real and in range, and request bodies over 10 KB are "
          "refused. In the database every query uses placeholders, and constraints like CHECK, "
          "UNIQUE and foreign keys stop bad data even if a bug slipped past validation.")


def slide_sqli_xss(prs, n):
    s = content_slide(prs, "Query injection & XSS protection", "Security implementation 4/5", n)
    card(s, 0.85, 1.65, 5.8, 5.0, "Query injection (NoSQL)", [
        "User input is always a parameter, never built into a query string",
        "`' OR '1'='1' --` at login → **401**",
        "`EMP-0042' OR '1'='1` as ID → **404**",
    ], size=19)
    rect(s, 1.1, 5.0, 5.3, 1.35, fill=NAVY, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
    text(s, 1.3, 5.0, 5.0, 1.35, [
        {"text": "db.collection(\"users\")", "space_after": 0},
        {"text": "  .findOne({ email })", "space_after": 0},
    ], size=16, color=WHITE, font=FONT_CODE, anchor=MSO_ANCHOR.MIDDLE, margins=(0, 0, 0, 0))
    card(s, 6.95, 1.65, 5.8, 5.0, "XSS, clickjacking & CSRF", [
        "User data shown with `textContent`, never `innerHTML`",
        "CSP `script-src 'self'`: no inline scripts run",
        "`nosniff` and `frame-ancestors 'none'`",
        "Origin check on POST / PUT / PATCH / DELETE → 403",
        "Plus SameSite=Strict cookie",
    ], size=19)
    notes(s, "Ahsan", 30,
          "For query injection, we only use driver filter objects, never string queries, plus strict input validation, so a classic "
          "OR 1 equals 1 payload is just a wrong password. For XSS, we write user data with "
          "textContent, so HTML is shown as plain text, and our Content Security Policy blocks "
          "inline scripts anyway. Cross-site requests are blocked by the origin check and the "
          "SameSite cookie.")


def slide_files(prs, n):
    s = content_slide(prs, "Secure file handling & sensitive data", "Security implementation 5/5", n)
    text(s, 0.85, 1.5, 11.9, 0.45, "Leave request supporting document upload: server checks, in order",
         size=18, color=MUTED, margins=(0, 0, 0, 0))
    steps = [("Signed in, owns a Pending request", "else 401 / 404"),
             ("One file per request, max 2 MB", "else 409 / 413"),
             ("Magic bytes: PDF, PNG or JPEG; extension must agree", "else 415"),
             ("Random UUID name, SHA-256 recorded", "original name sanitised"),
             ("Stored as binary in MongoDB", "never served statically")]
    w, gap = 2.22, 0.2
    for i, (label, sub) in enumerate(steps):
        x = 0.85 + i * (w + gap)
        rect(s, x, 2.05, w, 1.55, fill=NAVY, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
        text(s, x + 0.12, 2.1, w - 0.24, 1.45, [
            {"text": str(i + 1), "size": 14, "color": TEAL, "font": FONT_SEMI, "space_after": 2},
            {"text": label, "size": 16, "color": WHITE},
        ], anchor=MSO_ANCHOR.MIDDLE, margins=(0, 0, 0, 0))
        is_error = sub.startswith("else")
        text(s, x, 3.68, w, 0.4, sub, size=15, color=WARN if is_error else TEAL_DARK,
             font=FONT_SEMI, align=PP_ALIGN.CENTER, margins=(0, 0, 0, 0))
        if i < len(steps) - 1:
            arrow(s, x + w + 0.02, 2.825, x + w + gap - 0.02, 2.825, color=TEAL_DARK, width=2)
    card(s, 0.85, 4.25, 5.8, 2.45, "Download", [
        "Owner only; anyone else gets 404",
        "Sent as attachment with `nosniff`",
        "`Cache-Control: no-store`",
    ], size=18)
    card(s, 6.95, 4.25, 5.8, 2.45, "Secrets & sensitive data", [
        "`JWT_SECRET` only in Vercel env vars, never in the repo",
        "Fictional demo data only",
        "No stack traces sent to clients",
    ], size=18)
    notes(s, DECIDE, 40,
          "Employees can attach a supporting document to a pending leave request. The server, not "
          "the browser, decides if it is safe: it checks the owner, a 2 MB limit, and the real "
          "file type from its first bytes, so renaming a file to .pdf does not work. Files get a "
          "random name, are stored inside MongoDB, and only the owner can download them. "
          "Secrets such as the JWT key live only in Vercel's environment variables, never in "
          "our code.")


def slide_demo_setup(prs, n):
    s = content_slide(prs, "Live demo: separate account per role", "Live security testing", n)
    rect(s, 0.85, 1.65, 11.9, 1.1, fill=NAVY, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
    text(s, 1.2, 1.65, 1.4, 1.1, "LIVE", size=18, color=TEAL, font=FONT_SEMI,
         anchor=MSO_ANCHOR.MIDDLE, margins=(0, 0, 0, 0))
    text(s, 2.2, 1.65, 10.4, 1.1, LIVE_URL, size=26, color=WHITE, font=FONT_SEMI,
         anchor=MSO_ANCHOR.MIDDLE, margins=(0, 0, 0, 0))
    table(s, 0.85, 3.1, [3.0, 5.6, 3.3], [
        ["Role", "Email", "Password"],
        ["HR (can add employees)", "hr@staffhub.example", "StaffHubAdmin!2026"],
        ["Employee 1", "samira.malik@staffhub.example", "StaffHubUser!2026"],
        ["Employee 2", "bilal.ahmed@staffhub.example", "StaffHubUser!2026"],
    ], row_h=0.62, header_h=0.55, size=19, header_size=17)
    text(s, 0.85, 5.85, 11.9, 0.9,
         "Public classroom accounts with fictional data. Employee 2 exists so we can show "
         "cross-user access being blocked.",
         size=18, color=MUTED, margins=(0, 0, 0, 0))
    notes(s, DECIDE, 10,
          "These are the three demo accounts on the live site, one per role, plus a second "
          "employee so we can prove one user cannot reach another user's data. All the data is "
          "fictional.",
          "Leave this slide up only briefly, then switch to the browser. Note: the login rate "
          "limit counts only FAILED attempts (10 per 15 minutes per IP), so normal logins are safe; "
          "just do not run the brute-force test right before the talk.")


def slide_testing(prs, n):
    s = content_slide(prs, "Live security testing", "Expected vs actual", n)
    rows = [
        ["ID", "Attack attempted", "Expected", "Actual", "Result"],
        ["SEC-01", "Open portal with no session", "401", "401", "PASS"],
        ["SEC-02", "Tampered JWT cookie", "401", "401", "PASS"],
        ["SEC-03", "Employee opens Add Employee", "403", "403", "PASS"],
        ["SEC-14", "Employee 2 downloads Employee 1's file", "404", "404", "PASS"],
        ["SEC-09", "Login with  ' OR '1'='1' --", "401", "401", "PASS"],
        ["SEC-11", "<img src=x onerror=alert(1)> as reason", "Shown as text", "Shown as text", "PASS"],
        ["SEC-12", "HTML file renamed to .pdf", "415", "415", "PASS"],
        ["SEC-17", "11th login attempt in 15 min", "429", "429", "PASS"],
    ]
    center = {0: PP_ALIGN.CENTER, 2: PP_ALIGN.CENTER, 3: PP_ALIGN.CENTER, 4: PP_ALIGN.CENTER}
    table(s, 0.85, 1.6, [1.25, 5.55, 1.85, 1.85, 1.4], rows, row_h=0.56, header_h=0.5,
          size=18, header_size=16, col_align=center, result_col=4)
    notes(s, DECIDE, 150,
          "Now we attack our own live site. For each test we say what should happen, do it, and "
          "show what actually happened. Every one of these is blocked by the server, not just by "
          "the page.",
          "Suggested order (about 15-20 s each): "
          "SEC-01 private window, open /portal.html -> 401. "
          "SEC-03 log in as Samira, type /add-employee.html -> 403. "
          "SEC-11 as Samira, submit a leave request with the reason <img src=x onerror=alert(1)> "
          "-> it shows as plain text, no popup. "
          "SEC-12 as Samira, attach a prepared HTML file renamed to fake.pdf -> 415 message. "
          "SEC-02 DevTools > Application > Cookies, change one character of staffhub_session, "
          "reload -> 401. "
          "SEC-14 log in as Bilal, open /api/leave-requests/<Samira's request id>/attachment "
          "-> 404 (prepare Samira's request with a real PDF and note its id beforehand). "
          "SEC-09 login with a real email and password ' OR '1'='1' -- -> generic 401. "
          "SEC-17 LAST, because it locks this IP out of login for 15 minutes: repeat wrong "
          "logins until 429. If time is short, show SEC-17 from the recorded test output instead. "
          "Confirm every Actual value on the live site before presenting. Demo data resets on a "
          "serverless cold start, so re-create the SEC-14 attachment shortly before the talk.")


def slide_weaknesses(prs, n):
    s = content_slide(prs, "Weaknesses found → fixed → retested", "Security review", n)
    rows = [
        ["Weakness found", "Fix", "Retest: PASS"],
        ["Protected pages served before client redirect", "Server-side requireAuth / requireRole on page routes", "401 / 403"],
        ["No clear response to oversized bodies", "10 KB limit with a controlled error", "413"],
        ["No CSP or anti-framing headers", "Helmet CSP, frame-ancestors 'none', nosniff", "Headers set"],
        ["File \"upload\" checked only in the browser", "Magic bytes, 2 MB, random names, stored in MongoDB, owner-only download", "SEC-12 to 16"],
        ["First Vercel deploy was static only: pages public, login 404", "Express as a Vercel function; all routes pass auth guards; trust proxy, Secure cookie", "401 / login OK"],
        ["Final live test: cookie Path=/api, logged-in users got 401 on portal", "Cookie Path=/ (HttpOnly, Secure, SameSite kept); login limit counts failures only", "Portal 200"],
    ]
    table(s, 0.85, 1.55, [4.5, 5.55, 1.85], rows, row_h=0.74, header_h=0.48, size=16,
          header_size=16, col_align={2: PP_ALIGN.CENTER})
    notes(s, DECIDE, 40,
          "Testing our own app found these weaknesses, including two found during final live testing (cookie path and a login limiter that also counted good logins). The biggest were that protected pages could "
          "be loaded before the browser redirected, and that the document upload was only checked "
          "in the browser. Each one now has a server-side fix, and we re-ran the same test after "
          "the fix; all six pass, including on the live HTTPS deployment.")


def slide_contributions(prs, n):
    s = content_slide(prs, "Individual contributions", "Each member demos their module", n)
    members = [
        ("Ahsan", "23F-3063", "Employee Directory", [
            "Authenticated `GET /api/employees` and `/:id`",
            "Search, department & status filters, sorting",
            "Employee details view loaded from MongoDB",
            "Safe rendering with `textContent`",
        ], "Demo: search, filter, open details"),
        ("Taneer", "23F-3100", "Add Employee Record", [
            "HR / Admin-only page and `POST /api/employees`",
            "Server-side validation of every field",
            "Duplicate ID / email → 409",
            "Recent records list from the database",
        ], "Demo: add an employee, then a duplicate"),
    ]
    for i, (name, reg, module, lines, demo) in enumerate(members):
        x = 0.85 + i * 6.1
        rect(s, x, 1.6, 5.8, 4.65, fill=CARD, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
        rect(s, x, 1.6, 5.8, 1.05, fill=NAVY, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
        text(s, x + 0.3, 1.6, 5.3, 1.05, [
            {"text": f"{name}  ·  {reg}", "size": 22, "color": WHITE, "font": FONT_SEMI,
             "space_after": 0},
            {"text": module, "size": 17, "color": TEAL},
        ], anchor=MSO_ANCHOR.MIDDLE, margins=(0, 0, 0, 0))
        text(s, x + 0.3, 2.9, 5.3, 2.5, lines, size=18, bullets=True, space_after=9,
             margins=(0, 0, 0, 0))
        text(s, x + 0.3, 5.55, 5.3, 0.5, demo, size=17, color=TEAL_DARK, font=FONT_SEMI,
             margins=(0, 0, 0, 0))
    text(s, 0.85, 6.4, 11.9, 0.45,
         "Final phase: live deployment, secure file upload, extended security tests",
         size=16, color=MUTED, margins=(0, 0, 0, 0))
    notes(s, "Ahsan, then Taneer (about 60 s each)", 120,
          "Ahsan: I built the Employee Directory. It loads employees from the protected API, and "
          "you can search, filter by department or status, sort, and open an employee's details; "
          "all values are written as text, so stored HTML cannot run. "
          "Taneer: I built Add Employee Record. Only HR or Admin can open it; every field is "
          "validated again on the server, and a duplicate ID or email is rejected with 409. "
          "Final-phase work (live deployment, file upload, extra tests): " + DECIDE + ".",
          "Ahsan: as HR, search the directory, filter by department, open one employee's "
          "details. Taneer: as HR, add a new fictional employee, show it in the recent list, then "
          "submit the same ID again to show the 409 message.")


def slide_thanks(prs, n):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    set_bg(s, NAVY)
    rect(s, 0, 0, 0.22, 7.5, fill=TEAL)
    text(s, 0.95, 1.45, 11.5, 1.2, "Thank you", size=66, color=WHITE, font=FONT_SEMI,
         margins=(0, 0, 0, 0))
    text(s, 0.95, 2.75, 11.5, 0.7, "Questions?", size=32, color=PALE_ON_NAVY,
         margins=(0, 0, 0, 0))
    pill = rect(s, 0.95, 3.85, 9.4, 0.9, fill=NAVY_2, line=TEAL, shape=MSO_SHAPE.ROUNDED_RECTANGLE,
                line_w=1.5)
    pill.adjustments[0] = 0.5
    text(s, 1.3, 3.85, 1.3, 0.9, "LIVE", size=16, color=TEAL, font=FONT_SEMI,
         anchor=MSO_ANCHOR.MIDDLE, margins=(0, 0, 0, 0))
    text(s, 2.15, 3.85, 8.1, 0.9, LIVE_URL, size=22, color=WHITE, font=FONT_SEMI,
         anchor=MSO_ANCHOR.MIDDLE, margins=(0, 0, 0, 0))
    text(s, 0.95, 5.5, 11.5, 0.5,
         "Ahsan  ·  23F-3063          Taneer  ·  23F-3100", size=20, color=WHITE,
         margins=(0, 0, 0, 0))
    text(s, 0.95, 6.05, 11.5, 0.5, "StaffHub  ·  Secure Software Development – Final Project",
         size=16, color=PALE_ON_NAVY, margins=(0, 0, 0, 0))
    notes(s, "Ahsan and Taneer", 10,
          "Thank you. The site stays live at this URL with the demo accounts we showed, and we "
          "are happy to take questions.")


def build():
    prs = Presentation()
    prs.slide_width = SLIDE_W
    prs.slide_height = SLIDE_H
    slide_title(prs)
    builders = [slide_overview, slide_architecture, slide_auth, slide_authz, slide_validation,
                slide_sqli_xss, slide_files, slide_demo_setup, slide_testing, slide_weaknesses,
                slide_contributions]
    for i, fn in enumerate(builders, start=2):
        fn(prs, i)
    slide_thanks(prs, len(builders) + 2)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    prs.save(PPTX_PATH)
    print(f"Wrote {PPTX_PATH} ({len(prs.slides)} slides)")


def export_pdf(png_dir=None):
    """Export via PowerPoint COM. Raises if PowerPoint automation fails."""
    png_part = ""
    if png_dir:
        Path(png_dir).mkdir(parents=True, exist_ok=True)
        png_part = (
            f"$i = 1; foreach ($s in $p.Slides) {{ "
            f"$s.Export((Join-Path '{png_dir}' ('slide' + $i.ToString('00') + '.png')), 'PNG', 1600, 900); "
            f"$i++ }}; "
        )
    script = (
        "$ErrorActionPreference = 'Stop'; "
        "$app = New-Object -ComObject PowerPoint.Application; "
        f"$p = $app.Presentations.Open('{PPTX_PATH}', $true, $false, $false); "
        f"$p.SaveAs('{PDF_PATH}', 32); "
        f"{png_part}"
        "$p.Close(); $app.Quit(); "
        "[System.Runtime.Interopservices.Marshal]::ReleaseComObject($app) | Out-Null"
    )
    subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", script], check=True)
    print(f"Wrote {PDF_PATH}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--pdf", action="store_true", help="export PDF with PowerPoint COM")
    parser.add_argument("--png", metavar="DIR", help="also export slide PNGs to DIR")
    args = parser.parse_args()
    build()
    if args.pdf or args.png:
        export_pdf(args.png)
