#!/usr/bin/env python3
"""Lista maestra EN BLANCO para rellenar a mano (Configuración / plan de cargas).

Plantilla imprimible: nombres de cargas desde la nube + campos vacíos
(monto / día / ○ frecuencia). Mercadería = solo «Mercadería semanal».
Sin Gestión Sebastián. Sin montos, días ni ● premarcados del sistema.

Salida:
  - Desktop/Lista-maestra-cargas-EN-BLANCO.pdf
  - Desktop/Lista-maestra-cargas-Cerebrus.pdf  (misma plantilla en blanco)
  - docs/planificacion-gastos/Lista-maestra-cargas-EN-BLANCO.pdf
  - docs/planificacion-gastos/Lista-maestra-cargas-Cerebrus.pdf

Opcional: --csv regenera 01-gastos-recurrentes-maestro.csv desde la nube.
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
from datetime import datetime
from pathlib import Path
from typing import Any
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

from reportlab.lib.pagesizes import letter
from reportlab.lib.units import inch
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
API = (
    "https://script.google.com/macros/s/"
    "AKfycbzuICFPRwtELyBL4oOmcQXfc_JuFpulUF0MhaeCDrEw2q1IwnmyxkeCe40AtnleVNkZgQ/exec"
)
OUT_DOCS_BLANK = HERE / "Lista-maestra-cargas-EN-BLANCO.pdf"
OUT_DOCS = HERE / "Lista-maestra-cargas-Cerebrus.pdf"
OUT_DESKTOP_BLANK = Path.home() / "Desktop" / "Lista-maestra-cargas-EN-BLANCO.pdf"
OUT_DESKTOP = Path.home() / "Desktop" / "Lista-maestra-cargas-Cerebrus.pdf"
CSV_OUT = HERE / "01-gastos-recurrentes-maestro.csv"
TZ = ZoneInfo("America/Santiago")

# Filas vacías extra al final de cada sección (además de los nombres).
EXTRA_BLANK_ROWS = 3

SECTIONS = [
    ("ingresos", "Ingresos e inyecciones"),
    ("mercaderia", "Mercadería y materia prima"),
    ("rrhh", "RRHH, bonos y turnos"),
    ("operacion", "Operación, software y mantenciones"),
    ("pasivos", "Pasivos empresa"),
    ("socias", "Obligaciones socias"),
]

SECTION_COLORS = {
    "ingresos": (0.15, 0.55, 0.35),
    "mercaderia": (0.70, 0.30, 0.25),
    "rrhh": (0.45, 0.25, 0.55),
    "operacion": (0.15, 0.40, 0.65),
    "pasivos": (0.65, 0.20, 0.20),
    "socias": (0.10, 0.50, 0.45),
}

FREQ_META = {
    0: ("una", "De una vez"),
    1: ("men", "Mensual"),
    2: ("qui", "Quincenal"),
    4: ("sem", "Semanal"),
    30: ("dia", "Diario"),
}

MERCADERIA_SOLO = "Mercadería semanal"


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


def circle(c: canvas.Canvas, x: float, y: float, filled: bool = False, r: float = 3.2) -> None:
    c.setStrokeColorRGB(0.2, 0.22, 0.26)
    c.setLineWidth(0.9)
    c.setFillColorRGB(1, 1, 1)
    c.circle(x, y, r, stroke=1, fill=1 if not filled else 1)
    if filled:
        c.setFillColorRGB(0.12, 0.35, 0.55)
        c.circle(x, y, r, stroke=1, fill=1)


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
        return amt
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


def section_names(state: dict[str, Any], key: str) -> list[str]:
    """Nombres a imprimir: mercadería = un solo ítem; resto desde nube."""
    if key == "mercaderia":
        return [MERCADERIA_SOLO]
    names: list[str] = []
    seen: set[str] = set()
    for item in state.get(key) or []:
        name = (item.get("name") or "").strip()
        if not name or name in seen:
            continue
        seen.add(name)
        names.append(name)
    return names


def write_csv(state: dict[str, Any], generated: str) -> None:
    rows: list[dict[str, Any]] = []
    n = 0
    for key, label in SECTIONS:
        if key == "mercaderia":
            n += 1
            rows.append(
                {
                    "id": f"{key[:3].upper()}{n:02d}",
                    "seccion": label,
                    "nombre": MERCADERIA_SOLO,
                    "monto_clp": "",
                    "frecuencia": "",
                    "freq_code": "",
                    "dia": "",
                    "impacto_mensual_clp": "",
                    "notas": "solo nombre — rellenar a mano",
                    "fuente": generated,
                }
            )
            continue
        for item in state.get(key) or []:
            n += 1
            rows.append(
                {
                    "id": f"{key[:3].upper()}{n:02d}",
                    "seccion": label,
                    "nombre": item.get("name") or "",
                    "monto_clp": "",
                    "frecuencia": "",
                    "freq_code": "",
                    "dia": "",
                    "impacto_mensual_clp": "",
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


class BlankPdfBuilder:
    """Plantilla: nombres de cargas + monto/día/○ frecuencia vacíos."""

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

    def meta_line(self, source: str) -> None:
        c = self.c
        c.setFont(self.body, 9)
        c.setFillColorRGB(0.20, 0.22, 0.26)
        c.drawString(self.m, self.y, "Semana: _______________  al  _______________")
        c.drawRightString(
            self.W - self.m, self.y, "Quién llena: ____________________"
        )
        self.y -= 14
        c.setFont(self.body, 7.5)
        c.setFillColorRGB(0.35, 0.37, 0.42)
        c.drawString(
            self.m,
            self.y,
            "Nombres desde maestro · montos / días / frecuencia vacíos (a mano).  "
            "Mercadería = solo «Mercadería semanal».  Sin Gestión Sebastián.",
        )
        self.y -= 11
        c.setFont(self.body, 7)
        c.setFillColorRGB(0.42, 0.44, 0.48)
        c.drawString(self.m, self.y, f"Fuente nombres: {source}")
        self.y -= 12
        x = self.m
        for label in ("Semanal", "De una vez", "Quincenal + veces", "Mensual + veces"):
            circle(c, x + 4, self.y + 2, False, 2.8)
            c.setFont(self.body, 7)
            c.setFillColorRGB(0.25, 0.27, 0.30)
            c.drawString(x + 10, self.y, label)
            x += 118
        self.y -= 14

    def section_header(self, label: str, color: tuple[float, float, float]) -> None:
        self.ensure(40, "Lista maestra de cargas (EN BLANCO)", "rellenar a mano")
        c = self.c
        c.setFillColorRGB(*color)
        c.roundRect(self.m, self.y - 4, self.W - 2 * self.m, 16, 3, stroke=0, fill=1)
        c.setFillColorRGB(1, 1, 1)
        c.setFont(self.bold, 9)
        c.drawString(self.m + 8, self.y, label.upper())
        c.setFont(self.body, 8)
        c.drawRightString(self.W - self.m - 8, self.y, "rellenar a mano")
        self.y -= 18

    def _cols(self) -> dict[str, float]:
        left = self.m
        right = self.W - self.m
        return {
            "name": left,
            "amt": left + 200,
            "day": left + 248,
            "sem": left + 290,
            "una": left + 318,
            "qui": left + 350,
            "men": left + 420,
            "notes": right,
        }

    def col_headers(self) -> None:
        c = self.c
        c.setFont(self.bold, 7)
        c.setFillColorRGB(0.45, 0.47, 0.52)
        xs = self._cols()
        c.drawString(xs["name"], self.y, "ÍTEM")
        c.drawCentredString(xs["amt"] - 20, self.y, "MONTO")
        c.drawCentredString(xs["day"], self.y, "DÍA")
        c.drawCentredString(xs["sem"], self.y, "SEM")
        c.drawCentredString(xs["una"], self.y, "1×")
        c.drawCentredString(xs["qui"], self.y, "QUI")
        c.drawString(xs["qui"] + 10, self.y, "veces")
        c.drawCentredString(xs["men"], self.y, "MEN")
        c.drawString(xs["men"] + 10, self.y, "veces")
        c.drawRightString(xs["notes"], self.y, "NOTAS")
        self.y -= 4
        c.setStrokeColorRGB(0.85, 0.86, 0.88)
        c.setLineWidth(0.5)
        c.line(self.m, self.y, self.W - self.m, self.y)
        self.y -= 10

    def named_row(self, name: str | None, zebra: bool) -> None:
        self.ensure(22, "Lista maestra de cargas (EN BLANCO)", "rellenar a mano")
        c = self.c
        xs = self._cols()
        row_h = 20
        y0 = self.y - 4
        if zebra:
            c.setFillColorRGB(0.97, 0.975, 0.98)
            c.rect(self.m, y0 - 2, self.W - 2 * self.m, row_h, stroke=0, fill=1)

        c.setStrokeColorRGB(0.72, 0.74, 0.78)
        c.setLineWidth(0.55)
        baseline = self.y - 1

        if name:
            c.setFillColorRGB(0.12, 0.14, 0.18)
            c.setFont(self.body, 8)
            # Truncate long names to fit name column
            max_w = xs["amt"] - 32 - xs["name"]
            shown = name
            while c.stringWidth(shown, self.body, 8) > max_w and len(shown) > 3:
                shown = shown[:-2]
            if shown != name:
                shown = shown.rstrip() + "…"
            c.drawString(xs["name"], self.y, shown)
        else:
            c.line(xs["name"], baseline, xs["amt"] - 28, baseline)

        # monto / día vacíos
        c.line(xs["amt"] - 24, baseline, xs["day"] - 14, baseline)
        c.line(xs["day"] - 10, baseline, xs["sem"] - 12, baseline)

        for cx in (xs["sem"], xs["una"], xs["qui"], xs["men"]):
            circle(c, cx, self.y + 2.2, False)

        c.setStrokeColorRGB(0.55, 0.57, 0.62)
        c.setLineWidth(0.6)
        c.line(xs["qui"] + 10, baseline, xs["qui"] + 42, baseline)
        c.line(xs["men"] + 10, baseline, xs["men"] + 42, baseline)

        c.setStrokeColorRGB(0.72, 0.74, 0.78)
        c.setLineWidth(0.55)
        c.line(xs["men"] + 48, baseline, xs["notes"], baseline)

        self.y -= row_h

    def save(self) -> None:
        self.c.save()


def build_blank_pdf(
    out: Path,
    state: dict[str, Any],
    source: str,
    extra_blank: int = EXTRA_BLANK_ROWS,
) -> None:
    body, bold = try_fonts()
    now = datetime.now(TZ)
    gen = now.strftime("%d-%m-%Y %H:%M")
    subtitle = (
        f"Nombres del maestro · montos/días/freq vacíos · Generado {gen} (America/Santiago)"
    )

    pdf = BlankPdfBuilder(out, body, bold)
    pdf.new_page("Lista maestra de cargas — EN BLANCO", subtitle)
    pdf.meta_line(source)

    for key, label in SECTIONS:
        color = SECTION_COLORS.get(key, (0.20, 0.30, 0.45))
        pdf.section_header(label, color)
        pdf.col_headers()
        names = section_names(state, key)
        i = 0
        for name in names:
            pdf.named_row(name, zebra=i % 2 == 1)
            i += 1
        extras = extra_blank if key != "mercaderia" else max(1, min(extra_blank, 2))
        for _ in range(extras):
            pdf.named_row(None, zebra=i % 2 == 1)
            i += 1

    pdf.ensure(28, "Lista maestra de cargas (EN BLANCO)", "rellenar a mano")
    pdf.c.setFont(body, 7.5)
    pdf.c.setFillColorRGB(0.40, 0.42, 0.46)
    pdf.c.drawString(
        pdf.m,
        pdf.y,
        "Nota: Gestión Sebastián no se incluye. Mercadería = un solo ítem «Mercadería semanal».",
    )
    pdf.save()


def main() -> None:
    ap = argparse.ArgumentParser(
        description="PDF lista maestra EN BLANCO (nombres + campos vacíos)"
    )
    ap.add_argument(
        "--csv",
        action="store_true",
        help="También regenerar CSV (nombres; montos/freq vacíos)",
    )
    ap.add_argument(
        "--extra",
        type=int,
        default=EXTRA_BLANK_ROWS,
        help=f"Filas vacías extra por sección (default {EXTRA_BLANK_ROWS})",
    )
    args = ap.parse_args()

    state, source = fetch_state()
    extra = args.extra if args.extra is not None and args.extra >= 0 else EXTRA_BLANK_ROWS

    build_blank_pdf(OUT_DOCS_BLANK, state, source, extra_blank=extra)
    OUT_DOCS.write_bytes(OUT_DOCS_BLANK.read_bytes())
    OUT_DESKTOP_BLANK.write_bytes(OUT_DOCS_BLANK.read_bytes())
    OUT_DESKTOP.write_bytes(OUT_DOCS_BLANK.read_bytes())

    print(f"PDF EN BLANCO docs:     {OUT_DOCS_BLANK}")
    print(f"PDF docs (alias):       {OUT_DOCS}")
    print(f"PDF Desktop EN BLANCO:  {OUT_DESKTOP_BLANK}")
    print(f"PDF Desktop (alias):    {OUT_DESKTOP}")
    print(f"Fuente nombres:         {source}")
    print(f"Extra blank rows:       {extra}")
    for key, lab in SECTIONS:
        names = section_names(state, key)
        print(f"  {lab}: {len(names)} ítem(s) — {', '.join(names[:6])}{'…' if len(names) > 6 else ''}")
    print("(Nombres sí · montos / días / ○ freq vacíos · sin Gestión)")

    if args.csv:
        now = datetime.now(TZ).strftime("%d-%m-%Y %H:%M")
        write_csv(state, f"{source} · {now}")
        print(f"CSV:                    {CSV_OUT}")


if __name__ == "__main__":
    main()
