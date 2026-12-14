# Planificación de gastos semanales — Aquí Jaime / Cerebrus

**Lista maestra EN BLANCO (rellenar a mano):** regenerar con:

```bash
python3 docs/planificacion-gastos/generar_lista_maestra_cargas_pdf.py
# opcional CSV desde nube (no afecta el PDF en blanco):
python3 docs/planificacion-gastos/generar_lista_maestra_cargas_pdf.py --csv
```

- `Lista-maestra-cargas-EN-BLANCO.pdf` — nombres del maestro por sección + monto/día/○ frecuencia vacíos; Mercadería = solo «Mercadería semanal»; también en Escritorio (y alias `Lista-maestra-cargas-Cerebrus.pdf`).
- `01-gastos-recurrentes-maestro.csv` — solo con `--csv`, nombres desde `getState` (montos/freq vacíos en plantilla).
- En la app (v2026.12.14.3+): **Exportar → Imprimir lista maestra (EN BLANCO)**; opcional «Con datos sistema».

**Fuente histórica abajo:** respaldo Cerebrus 22-jun-2026 · **Horizonte:** 27-jul → 13-sep-2026.

> **Siguiente paso de producto (diseño, no este CSV):** plan mensual de cargas / compromisos vs entradas → [PLAN-MENSUAL-cargas-siguiente-paso.md](../PLAN-MENSUAL-cargas-siguiente-paso.md). Este README sigue siendo el corte histórico de referencia.

> **Facturas van aparte** — no están en el total semanal base. Usar `04-facturas-por-semana.csv`.

---

## Totales de referencia (sin facturas)

- **Núcleo bonos + operación:** $2.306.186 / semana
- **Créditos + retiros (Semanal):** $20.025.000 / semana
- **Base SAC completa (sin facturas):** $22.780.307 / semana
- **Facturas (referencia histórica, aparte):** $4.079.455 / semana

## 1. Núcleo operativo semanal

| Concepto | Monto |
|----------|-------|
| Bono Comedor | $120.000 |
| Bono Marcelo | $100.000 |
| Bono Chef | $200.000 |
| Bono Locomoción | $200.000 |
| Bono Basura | $21.000 |
| Turnos y Dobles | $797.500 |
| Lavado Jiménez | $69.500 |
| Abastible (Gas cocina) | $615.186 |
| Gas Comedor | $50.000 |
| Arriendo Lavavajillas | $133.000 |

**Subtotal:** $2.306.186

## 2. Créditos y retiros recurrentes

- **Alberto (Crédito Empresa):** $3.750.000 (Semanal)
- **Matías/Pancho (Crédito):** $3.750.000 (Semanal)
- **Créditos Informales (bloque):** $6.750.000 (Semanal)
- **Fogape Empresa:** $3.237.511 (Mensual≈)
- **Tarjetas y Créditos:** $3.000.000 (Semanal*)
- **Retiro Personal Sebastián:** $1.225.000 (Semanal)
- **Sra. Paty – Retiro Personal:** $250.000 (Semanal*)
- **Sra. Paty – Crédito Hipotecario:** $1.300.000 (Semanal*)

**Subtotal Semanal:** $20.025.000

## 3. Facturas — APARTADO

Referencia histórica: **$4.079.455** / semana.

Planificar en **`04-facturas-por-semana.csv`**.

## 4. Calendario semanal (sin facturas)

### Sem 1 — 27/07/2026 – 02/08/2026

| Concepto | Monto |
|----------|-------|
| Bono Comedor | $120.000 |
| Bono Marcelo | $100.000 |
| Bono Chef | $200.000 |
| Bono Locomoción | $200.000 |
| Bono Basura | $21.000 |
| Turnos y Dobles | $797.500 |
| Lavado Jiménez | $69.500 |
| Abastible (Gas cocina) | $615.186 |
| Gas Comedor | $50.000 |
| Arriendo Lavavajillas | $133.000 |
| Alberto (Crédito Empresa) | $3.750.000 |
| Matías/Pancho (Crédito) | $3.750.000 |
| Créditos Informales (bloque) | $6.750.000 |
| Tarjetas y Créditos | $3.000.000 |
| Retiro Personal Sebastián | $1.225.000 |
| Sra. Paty – Retiro Personal | $250.000 |
| Sra. Paty – Crédito Hipotecario | $1.300.000 |
| Supermercado | $449.121 |
| **TOTAL (sin facturas)** | **$22.780.307** |
| *Facturas (apartado)* | *CSV 04* |

### Sem 2 — 03/08/2026 – 09/08/2026

| Concepto | Monto |
|----------|-------|
| Bono Comedor | $120.000 |
| Bono Marcelo | $100.000 |
| Bono Chef | $200.000 |
| Bono Locomoción | $200.000 |
| Bono Basura | $21.000 |
| Turnos y Dobles | $797.500 |
| Lavado Jiménez | $69.500 |
| Abastible (Gas cocina) | $615.186 |
| Gas Comedor | $50.000 |
| Arriendo Lavavajillas | $133.000 |
| Alberto (Crédito Empresa) | $3.750.000 |
| Matías/Pancho (Crédito) | $3.750.000 |
| Créditos Informales (bloque) | $6.750.000 |
| Tarjetas y Créditos | $3.000.000 |
| Retiro Personal Sebastián | $1.225.000 |
| Sra. Paty – Retiro Personal | $250.000 |
| Sra. Paty – Crédito Hipotecario | $1.300.000 |
| Supermercado | $449.121 |
| **TOTAL (sin facturas)** | **$22.780.307** |
| *Facturas (apartado)* | *CSV 04* |

### Sem 3 — 10/08/2026 – 16/08/2026

| Concepto | Monto |
|----------|-------|
| Bono Comedor | $120.000 |
| Bono Marcelo | $100.000 |
| Bono Chef | $200.000 |
| Bono Locomoción | $200.000 |
| Bono Basura | $21.000 |
| Turnos y Dobles | $797.500 |
| Lavado Jiménez | $69.500 |
| Abastible (Gas cocina) | $615.186 |
| Gas Comedor | $50.000 |
| Arriendo Lavavajillas | $133.000 |
| Alberto (Crédito Empresa) | $3.750.000 |
| Matías/Pancho (Crédito) | $3.750.000 |
| Créditos Informales (bloque) | $6.750.000 |
| Tarjetas y Créditos | $3.000.000 |
| Retiro Personal Sebastián | $1.225.000 |
| Sra. Paty – Retiro Personal | $250.000 |
| Sra. Paty – Crédito Hipotecario | $1.300.000 |
| Supermercado | $449.121 |
| **TOTAL (sin facturas)** | **$22.780.307** |
| *Facturas (apartado)* | *CSV 04* |

### Sem 4 — 17/08/2026 – 23/08/2026

| Concepto | Monto |
|----------|-------|
| Bono Comedor | $120.000 |
| Bono Marcelo | $100.000 |
| Bono Chef | $200.000 |
| Bono Locomoción | $200.000 |
| Bono Basura | $21.000 |
| Turnos y Dobles | $797.500 |
| Lavado Jiménez | $69.500 |
| Abastible (Gas cocina) | $615.186 |
| Gas Comedor | $50.000 |
| Arriendo Lavavajillas | $133.000 |
| Alberto (Crédito Empresa) | $3.750.000 |
| Matías/Pancho (Crédito) | $3.750.000 |
| Créditos Informales (bloque) | $6.750.000 |
| Tarjetas y Créditos | $3.000.000 |
| Retiro Personal Sebastián | $1.225.000 |
| Sra. Paty – Retiro Personal | $250.000 |
| Sra. Paty – Crédito Hipotecario | $1.300.000 |
| Supermercado | $449.121 |
| **TOTAL (sin facturas)** | **$22.780.307** |
| *Facturas (apartado)* | *CSV 04* |

### Sem 5 — 24/08/2026 – 30/08/2026

| Concepto | Monto |
|----------|-------|
| Bono Comedor | $120.000 |
| Bono Marcelo | $100.000 |
| Bono Chef | $200.000 |
| Bono Locomoción | $200.000 |
| Bono Basura | $21.000 |
| Turnos y Dobles | $797.500 |
| Lavado Jiménez | $69.500 |
| Abastible (Gas cocina) | $615.186 |
| Gas Comedor | $50.000 |
| Arriendo Lavavajillas | $133.000 |
| Alberto (Crédito Empresa) | $3.750.000 |
| Matías/Pancho (Crédito) | $3.750.000 |
| Créditos Informales (bloque) | $6.750.000 |
| Tarjetas y Créditos | $3.000.000 |
| Retiro Personal Sebastián | $1.225.000 |
| Sra. Paty – Retiro Personal | $250.000 |
| Sra. Paty – Crédito Hipotecario | $1.300.000 |
| Supermercado | $449.121 |
| **TOTAL (sin facturas)** | **$22.780.307** |
| *Facturas (apartado)* | *CSV 04* |

### Sem 6 — 31/08/2026 – 06/09/2026

| Concepto | Monto |
|----------|-------|
| Bono Comedor | $120.000 |
| Bono Marcelo | $100.000 |
| Bono Chef | $200.000 |
| Bono Locomoción | $200.000 |
| Bono Basura | $21.000 |
| Turnos y Dobles | $797.500 |
| Lavado Jiménez | $69.500 |
| Abastible (Gas cocina) | $615.186 |
| Gas Comedor | $50.000 |
| Arriendo Lavavajillas | $133.000 |
| Alberto (Crédito Empresa) | $3.750.000 |
| Matías/Pancho (Crédito) | $3.750.000 |
| Créditos Informales (bloque) | $6.750.000 |
| Tarjetas y Créditos | $3.000.000 |
| Retiro Personal Sebastián | $1.225.000 |
| Sra. Paty – Retiro Personal | $250.000 |
| Sra. Paty – Crédito Hipotecario | $1.300.000 |
| Supermercado | $449.121 |
| **TOTAL (sin facturas)** | **$22.780.307** |
| *Facturas (apartado)* | *CSV 04* |

### Sem 7 — 07/09/2026 – 13/09/2026

| Concepto | Monto |
|----------|-------|
| Bono Comedor | $120.000 |
| Bono Marcelo | $100.000 |
| Bono Chef | $200.000 |
| Bono Locomoción | $200.000 |
| Bono Basura | $21.000 |
| Turnos y Dobles | $797.500 |
| Lavado Jiménez | $69.500 |
| Abastible (Gas cocina) | $615.186 |
| Gas Comedor | $50.000 |
| Arriendo Lavavajillas | $133.000 |
| Alberto (Crédito Empresa) | $3.750.000 |
| Matías/Pancho (Crédito) | $3.750.000 |
| Créditos Informales (bloque) | $6.750.000 |
| Tarjetas y Créditos | $3.000.000 |
| Retiro Personal Sebastián | $1.225.000 |
| Sra. Paty – Retiro Personal | $250.000 |
| Sra. Paty – Crédito Hipotecario | $1.300.000 |
| Supermercado | $449.121 |
| **TOTAL (sin facturas)** | **$22.780.307** |
| *Facturas (apartado)* | *CSV 04* |

## Archivos

- `02-plan-semanal-base.csv` — **sin facturas**
- `04-facturas-por-semana.csv` — facturas por semana
