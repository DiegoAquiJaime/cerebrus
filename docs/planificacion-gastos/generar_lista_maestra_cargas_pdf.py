#!/usr/bin/env python3
"""Lista maestra imprimible de cargas Cerebrus (Configuración).

Fuente: nube getState (fallback: JSON local).
Salida:
  - Desktop/Lista-maestra-cargas-Cerebrus.pdf
  - docs/planificacion-gastos/Lista-maestra-cargas-Cerebrus.pdf
  - docs/planificacion-gastos/01-gastos-recurrentes-maestro.csv (alineado a nube)

Cada fila incluye casillas para marcar a mano:
  Semanal | De una vez | Quincenal (veces __) | Mensual (veces __)
y marca la frecuencia actual del sistema (●).
"""
from __future__ import annotations

import csv
import json
import sys
from datetime import datetime
from pathlib import Path
from typing import Any
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

from reportlab.lib.pagesizes import letter
from reportlab.lib.units import inch, mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
API = (
    "https://script.google.com/macros/s/"
    "AKfycbzuICFPRwtELyBL4oOmcQXfc_JuFpulUF0MhaeCDrEw2q1IwnmyxkeCe40AtnleVNkZgQ/exec"
)
OUT_DOCS = HERE / "Lista-maestra-cargas-Cerebrus.pdf"
OUT_DESKTOP = Path.home() / "Desktop" / "Lista-maestra-cargas-Cerebrus.pdf"
CSV_OUT = HERE / "01-gastos-recurrentes-maestro.csv"
TZ = ZoneInfo("America/Santiago")

SECTIONS = [
    ("ingresos", "Ingresos e inyecciones"),
    ("mercaderia", "Mercadería y materia prima"),
    ("rrhh", "RRHH, bonos y turnos"),
    ("operacion", "Operación, software y mantenciones"),
    ("pasivos", "Pasivos empresa"),
    ("socias", "Obligaciones socias"),
]
GESTION_KEY = "gestion"
GESTION_LABEL = "Gestión Sebastián (archivado — no entra al plan)"

FREQ_META = {
    0: ("una", "De una vez"),
    1: ("men", "Mensual"),
    2: ("qui", "Quincenal"),
    4: ("sem", "Semanal"),
    30: ("dia", "Diario"),
}


def try_fonts() -> tuple[str, str]:
    for regular, bold in (
        (
            "/System/Library/Fonts/Supplemental/Arial.ttf",
            "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        ),
        ("/Library/Fonts/Arial.ttf", "/Library/Fonts/Arial Bold.ttf"),
    ):
        if not Path(regular).exists():
            continue
        try:
            pdfmetrics.registerFont(TTFont("Body", regular))
            pdfmetrics.registerFont(
                TTFont("Body-Bold", bold if Path(bold).exists() else regular)
            )
            return "Body", "Body-Bold"
        except Exception:
            continue
    return "Helvetica", "Helvetica-Bold"


def clp(n: float | int | None) -> str:
    if n is None:
        return "—"
    return "$" + f"{int(round(n)):,}".replace(",", ".")


def fetch_state() -> tuple[dict[str, Any], str]:
    url = API + "?action=getState"
    try:
        req = Request(url, headers={"User-Agent": "Cerebrus-ListaMaestra/1.0"})
        with urlopen(req, timeout=60) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        if not payload.get("ok") or not payload.get("data", {}).get("state"):
            raise RuntimeError("getState sin state")
        meta = payload.get("meta") or {}
        src = (
            f"nube · {meta.get('lastUser', '?')} · {meta.get('lastDate', '?')}"
        )
        return payload["data"]["state"], src
    except Exception as exc:
        print(f"⚠ Nube falló ({exc}); buscando respaldo…", file=sys.stderr)
        backups = sorted(
            (REPO / "backups").glob("**/cerebrus*.json"),
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        )
        # also try tmp
        candidates = list(backups) + [
            Path("/tmp/cerebrus-state.json"),
            Path("/tmp/cerebrus-master-cargas.json"),
        ]
        for path in candidates:
            if not path.exists():
                continue
            raw = json.loads(path.read_text(encoding="utf-8"))
            if "data" in raw and isinstance(raw["data"], dict) and "state" in raw["data"]:
                return raw["data"]["state"], f"respaldo {path.name}"
            if any(k in raw for k in ("ingresos", "rrhh", "pasivos")):
                return raw, f"respaldo {path.name}"
        raise SystemExit("No se pudo obtener estado de nube ni respaldo local")


def item_freq(item: dict[str, Any]) -> int:
    if item.get("once") is True or str(item.get("note") or "").lower().startswith(
        "una_vez"
    ):
        return 0
    try:
        return int(item.get("freq") if item.get("freq") is not None else 1)
    except (TypeError, ValueError):
        return 1


def item_impact(item: dict[str, Any]) -> float:
    amt = float(item.get("amount") or 0)
    f = item_freq(item)
    if f == 0:
        return amt  # de una vez: impacta una vez
    return amt * f


def day_label(item: dict[str, Any]) -> str:
    f = item_freq(item)
    day = item.get("day") or 0
    wd = item.get("weekday") or 0
    wdays = {
        1: "Lun",
        2: "Mar",
        3: "Mié",
        4: "Jue",
        5: "Vie",
        6: "Sáb",
        7: "Dom",
    }
    if f == 4 and wd:
        return wdays.get(int(wd), "—")
    if f == 2:
        return "15 y 30"
    if day and int(day) > 0:
        return f"día {int(day)}"
    return "—"


def circle(c: canvas.Canvas, x: float, y: float, filled: bool, r: float = 3.2) -> None:
    c.setStrokeColorRGB(0.2, 0.22, 0.26)
    c.setLineWidth(0.9)
    if filled:
        c.setFillColorRGB(0.12, 0.35, 0.55)
        c.circle(x, y, r, stroke=1, fill=1)
    else:
        c.setFillColorRGB(1, 1, 1)
        c.circle(x, y, r, stroke=1, fill=1)


def write_csv(state: dict[str, Any], generated: str) -> None:
    rows: list[dict[str, Any]] = []
    n = 0
    for key, label in SECTIONS:
        for item in state.get(key) or []:
            n += 1
            f = item_freq(item)
            code, fname = FREQ_META.get(f, ("men", "Mensual"))
            rows.append(
                {
                    "id": f"{key[:3].upper()}{n:02d}",
                    "seccion": label,
                    "nombre": item.get("name") or "",
                    "monto_clp": int(round(float(item.get("amount") or 0))),
                    "frecuencia": fname,
                    "freq_code": f,
                    "dia": day_label(item),
                    "impacto_mensual_clp": int(round(item_impact(item))),
                    "notas": (item.get("note") or "").strip(),
                    "fuente": generated,
                }
            )
    with CSV_OUT.open("w", encoding="utf-8", newline="") as fh:
        w = csv.DictWriter(
            fh,
            fieldnames=[
                "id",
                "seccion",
                "nombre",
                "monto_clp",
                "frecuencia",
                "freq_code",
                "dia",
                "impacto_mensual_clp",
                "notas",
                "fuente",
            ],
        )
        w.writeheader()
        w.writerows(rows)


class PdfBuilder:
    def __init__(self, path: Path, body: str, bold: str):
        self.path = path
        self.body = body
        self.bold = bold
        self.W, self.H = letter
        self.m = 0.55 * inch
        self.c = canvas.Canvas(str(path), pagesize=letter)
        self.page = 0
        self.y = 0.0

    def new_page(self, title: str, subtitle: str) -> None:
        if self.page:
            self.c.showPage()
        self.page += 1
        self.y = self.H - self.m
        c = self.c
        c.setFillColorRGB(0.10, 0.12, 0.16)
        c.setFont(self.bold, 11)
        c.drawString(self.m, self.y, "AQUÍ JAIME  ·  CEREBRUS")
        c.setFont(self.body, 8.5)
        c.setFillColorRGB(0.40, 0.42, 0.46)
        c.drawRightString(self.W - self.m, self.y, f"Pág. {self.page}")
        self.y -= 16
        c.setFillColorRGB(0.10, 0.12, 0.16)
        c.setFont(self.bold, 15)
        c.drawString(self.m, self.y, title)
        self.y -= 13
        c.setFont(self.body, 8.5)
        c.setFillColorRGB(0.32, 0.34, 0.38)
        c.drawString(self.m, self.y, subtitle)
        self.y -= 10
        c.setStrokeColorRGB(0.78, 0.80, 0.84)
        c.setLineWidth(0.7)
        c.line(self.m, self.y, self.W - self.m, self.y)
        self.y -= 14

    def ensure(self, need: float, title: str, subtitle: str) -> None:
        if self.y - need < self.m + 18:
            self.new_page(title, subtitle + "  ·  (cont.)")

    def legend(self) -> None:
        c = self.c
        c.setFont(self.body, 7.5)
        c.setFillColorRGB(0.30, 0.32, 0.36)
        msg = (
            "Frecuencia en papel: marque ○ → ●.  "
            "Sistema actual = círculo relleno.  "
            "Semanal=×4 · Quincenal=×2 · Mensual=×1 · De una vez=1 pago · Diario=×30.  "
            "Impacto mensual = monto × factor (una vez = monto)."
        )
        c.drawString(self.m, self.y, msg)
        self.y -= 12
        # mini legend boxes
        x = self.m
        for label, key in (
            ("Semanal", "sem"),
            ("De una vez", "una"),
            ("Quincenal + veces", "qui"),
            ("Mensual + veces", "men"),
        ):
            circle(c, x + 4, self.y + 2, False, 2.8)
            c.setFont(self.body, 7)
            c.setFillColorRGB(0.25, 0.27, 0.30)
            c.drawString(x + 10, self.y, label)
            x += 118
        self.y -= 14

    def section_header(self, label: str, subtotal: float, color=(0.12, 0.35, 0.55)) -> None:
        self.ensure(36, "Lista maestra de cargas", "")
        c = self.c
        c.setFillColorRGB(*color)
        c.roundRect(self.m, self.y - 4, self.W - 2 * self.m, 16, 3, stroke=0, fill=1)
        c.setFillColorRGB(1, 1, 1)
        c.setFont(self.bold, 9)
        c.drawString(self.m + 8, self.y, label.upper())
        c.setFont(self.body, 8)
        c.drawRightString(self.W - self.m - 8, self.y, f"Subtotal impacto: {clp(subtotal)}")
        self.y -= 18

    def col_headers(self) -> None:
        c = self.c
        c.setFont(self.bold, 7)
        c.setFillColorRGB(0.45, 0.47, 0.52)
        xs = self._cols()
        c.drawString(xs["name"], self.y, "ÍTEM")
        c.drawRightString(xs["amt"], self.y, "MONTO")
        c.drawCentredString(xs["day"], self.y, "DÍA")
        c.drawCentredString(xs["sem"], self.y, "SEM")
        c.drawCentredString(xs["una"], self.y, "1×")
        c.drawCentredString(xs["qui"], self.y, "QUI")
        c.drawString(xs["qui"] + 10, self.y, "veces")
        c.drawCentredString(xs["men"], self.y, "MEN")
        c.drawString(xs["men"] + 10, self.y, "veces")
        c.drawRightString(xs["imp"], self.y, "IMPACTO MES")
        self.y -= 4
        c.setStrokeColorRGB(0.85, 0.86, 0.88)
        c.setLineWidth(0.5)
        c.line(self.m, self.y, self.W - self.m, self.y)
        self.y -= 10

    def _cols(self) -> dict[str, float]:
        # layout tuned for letter + checkboxes
        left = self.m
        right = self.W - self.m
        return {
            "name": left,
            "amt": left + 228,
            "day": left + 262,
            "sem": left + 300,
            "una": left + 328,
            "qui": left + 360,
            "men": left + 430,
            "imp": right,
        }

    def draw_row(
        self,
        item: dict[str, Any],
        zebra: bool,
        highlight_weekly: bool,
    ) -> None:
        self.ensure(22, "Lista maestra de cargas", "")
        c = self.c
        xs = self._cols()
        row_h = 18
        y0 = self.y - 4
        if zebra:
            c.setFillColorRGB(0.97, 0.975, 0.98)
            c.rect(self.m, y0 - 2, self.W - 2 * self.m, row_h, stroke=0, fill=1)
        if highlight_weekly and item_freq(item) == 4:
            c.setFillColorRGB(0.93, 0.96, 1.0)
            c.rect(self.m, y0 - 2, self.W - 2 * self.m, row_h, stroke=0, fill=1)

        name = str(item.get("name") or "").strip() or "(sin nombre)"
        amt = float(item.get("amount") or 0)
        f = item_freq(item)
        imp = item_impact(item)

        c.setFillColorRGB(0.12, 0.14, 0.18)
        c.setFont(self.bold if f == 4 else self.body, 8)
        # truncate name
        max_w = xs["amt"] - xs["name"] - 8
        while c.stringWidth(name, c._fontname, 8) > max_w and len(name) > 4:
            name = name[:-2] + "…"
        c.drawString(xs["name"], self.y, name)

        c.setFont(self.body, 8)
        c.setFillColorRGB(0.15, 0.17, 0.20)
        c.drawRightString(xs["amt"], self.y, clp(amt) if amt else "—")
        c.setFillColorRGB(0.35, 0.37, 0.42)
        c.drawCentredString(xs["day"], self.y, day_label(item))

        # frequency circles — filled = current system value
        for key, cx in (
            ("sem", xs["sem"]),
            ("una", xs["una"]),
            ("qui", xs["qui"]),
            ("men", xs["men"]),
        ):
            filled = (
                (key == "sem" and f == 4)
                or (key == "una" and f == 0)
                or (key == "qui" and f == 2)
                or (key == "men" and f in (1, 30))
            )
            # diario maps to mensual checkbox with note in veces
            circle(c, cx, self.y + 2.2, filled)

        # blank "veces" underlines for hand fill (pre-fill system times)
        c.setStrokeColorRGB(0.55, 0.57, 0.62)
        c.setLineWidth(0.6)
        # quincenal veces
        qx1, qx2 = xs["qui"] + 10, xs["qui"] + 42
        c.line(qx1, self.y - 1, qx2, self.y - 1)
        c.setFont(self.body, 7)
        c.setFillColorRGB(0.45, 0.47, 0.52)
        if f == 2:
            c.drawCentredString((qx1 + qx2) / 2, self.y + 1, "2")
        # mensual veces
        mx1, mx2 = xs["men"] + 10, xs["men"] + 42
        c.line(mx1, self.y - 1, mx2, self.y - 1)
        if f == 1:
            c.drawCentredString((mx1 + mx2) / 2, self.y + 1, "1")
        elif f == 30:
            c.drawCentredString((mx1 + mx2) / 2, self.y + 1, "30")
        elif f == 4:
            # also show 4 as hint under sem? optional blank for override
            pass

        c.setFillColorRGB(0.10, 0.12, 0.16)
        c.setFont(self.bold, 8)
        c.drawRightString(xs["imp"], self.y, clp(imp) if (amt or f == 0) else "—")
        self.y -= row_h

    def footnote_gestion(self, items: list[dict[str, Any]]) -> None:
        if not items:
            return
        self.ensure(40, "Lista maestra de cargas", "")
        c = self.c
        tot = sum(item_impact(i) for i in items)
        c.setFont(self.body, 7.5)
        c.setFillColorRGB(0.45, 0.35, 0.20)
        c.drawString(
            self.m,
            self.y,
            f"Nota: {GESTION_LABEL} — {len(items)} ítems · impacto ref. {clp(tot)} (excluido del plan operativo).",
        )
        self.y -= 12

    def save(self) -> None:
        self.c.save()


def build_pdf(state: dict[str, Any], source: str, out: Path) -> dict[str, Any]:
    body, bold = try_fonts()
    now = datetime.now(TZ)
    gen = now.strftime("%d-%m-%Y %H:%M")
    subtitle = (
        f"Generado {gen} (America/Santiago)  ·  Fuente: {source}  ·  Montos CLP"
    )

    stats = {
        "weekly": 0,
        "monthly": 0,
        "biweekly": 0,
        "once": 0,
        "daily": 0,
        "sections": {},
        "total_impact": 0.0,
        "weekly_impact": 0.0,
    }

    pdf = PdfBuilder(out, body, bold)
    pdf.new_page("Lista maestra de cargas (Configuración)", subtitle)
    pdf.legend()

    for key, label in SECTIONS:
        items = list(state.get(key) or [])
        sub = sum(item_impact(i) for i in items)
        stats["sections"][key] = {"label": label, "count": len(items), "subtotal": sub}
        stats["total_impact"] += sub
        color = {
            "ingresos": (0.15, 0.55, 0.35),
            "mercaderia": (0.70, 0.30, 0.25),
            "rrhh": (0.45, 0.25, 0.55),
            "operacion": (0.15, 0.40, 0.65),
            "pasivos": (0.65, 0.20, 0.20),
            "socias": (0.10, 0.50, 0.45),
        }.get(key, (0.20, 0.30, 0.45))
        pdf.section_header(label, sub, color)
        pdf.col_headers()
        for idx, item in enumerate(items):
            f = item_freq(item)
            if f == 4:
                stats["weekly"] += 1
                stats["weekly_impact"] += float(item.get("amount") or 0)
            elif f == 1:
                stats["monthly"] += 1
            elif f == 2:
                stats["biweekly"] += 1
            elif f == 0:
                stats["once"] += 1
            elif f == 30:
                stats["daily"] += 1
            pdf.draw_row(item, zebra=idx % 2 == 1, highlight_weekly=True)

    gestion = list(state.get(GESTION_KEY) or [])
    pdf.footnote_gestion(gestion)

    # Page 2: only week-to-week recurrents
    weekly_rows: list[tuple[str, dict[str, Any]]] = []
    for key, label in SECTIONS:
        for item in state.get(key) or []:
            if item_freq(item) == 4:
                weekly_rows.append((label, item))

    pdf.new_page(
        "Resumen: cargas semanales (semana a semana)",
        subtitle
        + f"  ·  {len(weekly_rows)} ítems · suma semanal {clp(stats['weekly_impact'])}",
    )
    pdf.c.setFont(body, 8)
    pdf.c.setFillColorRGB(0.30, 0.32, 0.36)
    pdf.c.drawString(
        pdf.m,
        pdf.y,
        "Solo freq Semanal (×4). Use las casillas para confirmar o cambiar a mano.",
    )
    pdf.y -= 14

    cur_sec = None
    for idx, (label, item) in enumerate(weekly_rows):
        if label != cur_sec:
            cur_sec = label
            sub = sum(
                float(i.get("amount") or 0)
                for lab, i in weekly_rows
                if lab == label
            )
            pdf.section_header(label + " · semanales", sub * 4, (0.12, 0.35, 0.55))
            pdf.col_headers()
        pdf.draw_row(item, zebra=idx % 2 == 1, highlight_weekly=True)

    # totals footer box on last page
    pdf.ensure(70, "Resumen semanal", subtitle)
    pdf.y -= 6
    pdf.c.setStrokeColorRGB(0.20, 0.30, 0.45)
    pdf.c.setLineWidth(1)
    box_h = 52
    pdf.c.roundRect(pdf.m, pdf.y - box_h, pdf.W - 2 * pdf.m, box_h, 4, stroke=1, fill=0)
    pdf.c.setFont(bold, 9)
    pdf.c.setFillColorRGB(0.12, 0.14, 0.18)
    pdf.c.drawString(pdf.m + 10, pdf.y - 14, "Totales de referencia (sin Gestión Sebastián)")
    pdf.c.setFont(body, 8)
    pdf.c.drawString(
        pdf.m + 10,
        pdf.y - 28,
        f"Ítems: {stats['weekly']} semanales · {stats['biweekly']} quincenales · "
        f"{stats['monthly']} mensuales · {stats['once']} de una vez · {stats['daily']} diarios",
    )
    pdf.c.drawString(
        pdf.m + 10,
        pdf.y - 42,
        f"Impacto mensual agregado: {clp(stats['total_impact'])}  ·  "
        f"Suma montos semanales (por semana): {clp(stats['weekly_impact'])}",
    )

    pdf.save()
    return stats


def main() -> None:
    state, source = fetch_state()
    now = datetime.now(TZ).strftime("%d-%m-%Y %H:%M")
    write_csv(state, f"{source} · {now}")
    stats = build_pdf(state, source, OUT_DOCS)
    OUT_DESKTOP.write_bytes(OUT_DOCS.read_bytes())
    print(f"PDF docs:     {OUT_DOCS}")
    print(f"PDF Desktop:  {OUT_DESKTOP}")
    print(f"CSV:          {CSV_OUT}")
    print(f"Fuente:       {source}")
    print(
        "Conteos:",
        f"semanal={stats['weekly']}",
        f"quincenal={stats['biweekly']}",
        f"mensual={stats['monthly']}",
        f"una_vez={stats['once']}",
        f"diario={stats['daily']}",
    )
    print("Subtotales por sección:")
    for key, info in stats["sections"].items():
        print(f"  {info['label']}: {clp(info['subtotal'])} ({info['count']} ítems)")
    print(f"Impacto mensual total: {clp(stats['total_impact'])}")
    print(f"Suma semanal (montos freq 4): {clp(stats['weekly_impact'])}")


if __name__ == "__main__":
    main()
