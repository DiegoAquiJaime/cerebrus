#!/usr/bin/env python3
"""PDF carta: lista categorizada de cargas SAC para rellenar montos a mano."""
from __future__ import annotations

import json
from pathlib import Path

from reportlab.lib.pagesizes import letter
from reportlab.lib.units import inch
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

HERE = Path(__file__).resolve().parent
OUT = HERE / "Lista-cargas-SAC-carta.pdf"
DATA = HERE / "cargas-sac-hoja-mano.json"


def load_secciones():
    data = json.loads(DATA.read_text(encoding="utf-8"))
    secciones = []
    for sec in data.get("secciones") or []:
        cat = str(sec.get("cat") or "").strip() or "Otros"
        items = [str(x).strip() for x in (sec.get("items") or []) if str(x).strip()]
        if items:
            secciones.append((cat, items))
    return secciones, data


def try_register_fonts():
    candidates = [
        ("/System/Library/Fonts/Supplemental/Arial.ttf", "/System/Library/Fonts/Supplemental/Arial Bold.ttf"),
        ("/Library/Fonts/Arial.ttf", "/Library/Fonts/Arial Bold.ttf"),
    ]
    for regular, bold in candidates:
        if not Path(regular).exists():
            continue
        try:
            pdfmetrics.registerFont(TTFont("Body", regular))
            if bold and Path(bold).exists():
                pdfmetrics.registerFont(TTFont("Body-Bold", bold))
            else:
                pdfmetrics.registerFont(TTFont("Body-Bold", regular))
            return "Body", "Body-Bold"
        except Exception:
            continue
    return "Helvetica", "Helvetica-Bold"


def draw_header(c, W, H, m, body, bold, page, pages, updated):
    y = H - m
    c.setFillColorRGB(0.12, 0.12, 0.14)
    c.setFont(bold, 13)
    c.drawString(m, y, "AQUÍ JAIME  ·  CEREBRUS SAC")
    c.setFont(body, 9)
    c.setFillColorRGB(0.35, 0.35, 0.38)
    c.drawRightString(W - m, y, f"Página {page} de {pages}")
    y -= 16
    c.setFillColorRGB(0.12, 0.12, 0.14)
    c.setFont(bold, 16)
    c.drawString(m, y, "Lista de cargas para rellenar a mano")
    y -= 14
    c.setFont(body, 9.5)
    c.setFillColorRGB(0.28, 0.28, 0.32)
    c.drawString(m, y, f"Historial SAC (maestra {updated})  ·  una línea = un pago  ·  luego pasar a digital")
    y -= 18
    c.setFillColorRGB(0.12, 0.12, 0.14)
    c.setFont(body, 10)
    c.drawString(m, y, "Semana: __________________  al  __________________")
    c.drawRightString(W - m, y, "Quién llena: ____________________")
    y -= 8
    c.setStrokeColorRGB(0.75, 0.75, 0.78)
    c.setLineWidth(0.6)
    c.line(m, y, W - m, y)
    return y - 14


def main():
    secciones, meta = load_secciones()
    updated = str(meta.get("updated") or "")
    body, bold = try_register_fonts()
    W, H = letter
    m = 0.62 * inch
    row_h = 26
    name_x = m + 28
    dollar_x = W - m - 168
    line_x1 = dollar_x + 14
    line_x2 = W - m

    items = []
    for seccion, nombres in secciones:
        items.append(("sec", seccion))
        for n in nombres:
            items.append(("row", n))

    header_h = 88
    usable = H - 2 * m - header_h
    pages_layout = []
    page_items = []
    used = 0
    for kind, text in items:
        h = 18 if kind == "sec" else row_h
        if page_items and used + h > usable:
            pages_layout.append(page_items)
            page_items = []
            used = 0
        page_items.append((kind, text))
        used += h
    if page_items:
        pages_layout.append(page_items)
    pages = len(pages_layout)

    c = canvas.Canvas(str(OUT), pagesize=letter)
    c.setTitle("Lista de cargas SAC — para rellenar a mano")
    c.setAuthor("Cerebrus")

    n = 0
    for pi, block in enumerate(pages_layout, 1):
        y = draw_header(c, W, H, m, body, bold, pi, pages, updated)
        for kind, text in block:
            if kind == "sec":
                y -= 4
                c.setFillColorRGB(0.45, 0.28, 0.08)
                c.setFont(bold, 9)
                label = text.upper()
                c.drawString(m, y + 4, label)
                c.setStrokeColorRGB(0.85, 0.72, 0.55)
                c.setLineWidth(0.5)
                c.line(m + c.stringWidth(label, bold, 9) + 8, y + 6, W - m, y + 6)
                y -= 18
                continue
            n += 1
            if n % 2 == 0:
                c.setFillColorRGB(0.97, 0.96, 0.94)
                c.rect(m - 4, y - 7, W - 2 * m + 8, row_h - 2, stroke=0, fill=1)
            c.setFillColorRGB(0.12, 0.12, 0.14)
            c.setFont(bold, 11)
            c.drawString(m, y, f"{n})")
            c.setFont(body, 11.5)
            if text == "OTROS":
                c.setFont(bold, 11.5)
                c.drawString(name_x, y, "OTROS")
                w = c.stringWidth("OTROS ", bold, 11.5)
                c.setStrokeColorRGB(0.35, 0.35, 0.38)
                c.setLineWidth(0.8)
                c.line(name_x + w, y - 1, dollar_x - 12, y - 1)
            else:
                c.drawString(name_x, y, text)
            c.setFont(bold, 11.5)
            c.drawString(dollar_x, y, "$")
            c.setStrokeColorRGB(0.25, 0.25, 0.28)
            c.setLineWidth(0.9)
            c.line(line_x1, y - 1, line_x2, y - 1)
            y -= row_h
        if pi < pages:
            c.showPage()

    c.save()
    print(f"OK {OUT}  items={n}  pages={pages}")


if __name__ == "__main__":
    main()
