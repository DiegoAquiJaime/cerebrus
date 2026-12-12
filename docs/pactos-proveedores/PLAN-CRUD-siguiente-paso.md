# Pactos CxP — Plan CRUD (siguiente paso)

Documento de producto / diseño. **No es implementación.**  
Centro de gravedad: **plan semanal → simulación de carga → confirmación → rebaja automática de saldos**.

Relacionado: [README de la carpeta](./README.md) · [Corte base 11/12/2026](./README-corte-2026-12-11.md)

---

## Confirmed understanding

Lo que quieres es un CRUD completo e intuitivo (tablet-friendly) de proveedores, documentos, montos y **pactos de pago por proveedor** — cada pacto puede agrupar saldos/abonos y/o facturas concretas (folios). El corazón operativo es semanal: armar el **programa de la semana** (qué cuotas, facturas o montos pretendes pagar) como **simulación de carga** (plan, aún no pagado); luego, en ese mismo plan, confirmar línea a línea pagado / no pagado / parcial; al confirmar, el sistema **registra el pago, aplica correctamente y rebaja** cuotas, facturas y pactos. Cada vista útil tiene su **informe PDF**.

---

## Happy path (flujo semanal)

1. **Elegir semana** (rango lun–dom o el corte operativo que uses).
2. **Armar el plan**: marcar cuotas de pactos, facturas sueltas y/o montos libres a pagar esa semana.
3. **Ver total simulado**: suma del plan = “carga de la semana” (aún no es pago).
4. **Ejecutar la semana** en la vida real (transferencias fuera del sistema por ahora).
5. **Confirmar cada línea** en el mismo plan: `pagado` / `parcial` / `no pagado` (y opcionalmente `reprogramado`).
6. El sistema **crea Pagos + Aplicaciones**, actualiza saldos de cuota / documento / pacto, y deja trazabilidad.
7. **PDF del plan** (antes/durante) y **PDF del resultado** (después de confirmar).

Estados mentales claros:

| Momento | Qué es |
|--------|--------|
| Plan / simulación | Intención de carga de la semana |
| Confirmación Diego | “Sí, esto se pagó / no / parcial” (≠ comprobante bancario) |
| Post-confirmación | Pagos + aplicaciones + saldos rebajados |

---

## Entities

| Entidad | Rol |
|---------|-----|
| **Proveedor** | RUT, nombre, datos de contacto/pago. CRUD completo. |
| **Documento** | Factura / guía / nota de crédito. Clave natural: **RUT + tipo + folio**. Saldo abierto. |
| **Pacto** | Acuerdo de pago **por proveedor**. Puede agrupar **documentos** y/o un **monto** (saldo/abono) sin folio. |
| **Cuota** | Tramo calendarizado del pacto (fecha objetivo, monto, saldo pendiente). |
| **LíneaDePlanSemanal** | Ítem del plan de una semana: apunta a cuota, documento y/o monto; lleva monto **planificado** y monto **pagado** (separados). |
| **Pago** | Registro de desembolso confirmado (fecha, monto, medio opcional, nota). |
| **Aplicación** | Cruce Pago → cuota / documento / pacto (cómo se rebaja el saldo). |

Relaciones (visión):

```
Proveedor
  ├── Documento(s)          [corriente / pactado]
  ├── Pacto(s)
  │     ├── Documento(s) vinculados (opc.)
  │     ├── Monto/saldo pactado (opc.)
  │     └── Cuota(s)
  └── …
PlanSemanal (semana)
  └── LíneaDePlanSemanal → (Cuota | Documento | monto libre)
        └── al confirmar → Pago + Aplicación(es) → rebaja saldos
```

---

## Plan semanal model

### Cabecera `PlanSemanal`
- `semana_inicio` / `semana_fin`
- Totales derivados: `total_planificado`, `total_confirmado_pagado`, `total_no_pagado`, etc.
- Estado agregado opcional (derivado de líneas).

### Línea `LíneaDePlanSemanal`

**Status** (por línea):

| Status | Significado |
|--------|-------------|
| `programado` | En el plan; aún no confirmado |
| `confirmado_pagado` | Se pagó el monto planificado (o el acordado al confirmar) |
| `confirmado_parcial` | Se pagó solo una parte |
| `confirmado_no_pagado` | No se pagó en esta semana |
| `reprogramado` | Se mueve a otra semana / otro plan |

**Montos (siempre separados):**

- `monto_planificado` — simulación / intención
- `monto_pagado` — lo confirmado realmente (0 si no pagado; &lt; planificado si parcial)

No mezclar “foto del plan” con “resultado de la semana”. El PDF de plan usa planificado; el PDF de resultado usa pagado + status.

### Orígenes de una línea
- Cuota de un pacto
- Documento (factura/guía) corriente o vinculada a pacto
- Monto libre / abono (sin folio), tipicamente anclado a proveedor o pacto

---

## Rules

1. **Confirmación Diego ≠ comprobante bancario.** Confirmar en el plan registra el pago operativo y rebaja saldos; el voucher/cartola puede adjuntarse después (fuera de alcance inmediato o fase posterior liviana).
2. **Parcial:** crea Aplicación por la parte pagada; el resto queda saldo en cuota/documento/pacto (y la línea queda `confirmado_parcial`).
3. **No doble-contar corriente vs pactado.** Un folio en un pacto no debe sumarse otra vez como “corriente a pagar” en la misma simulación; vistas e informes deben etiquetar el origen.
4. **Clave de documento:** `RUT + tipo + folio` (única). Altas/ediciones validan colisión.
5. **Al confirmar pagado/parcial:** crear Pago + Aplicación(es) y **rebajar** saldos de cuota, documento y/o pacto de forma consistente (misma lógica que hoy se hace a mano en el corte Excel).
6. **No pagado / reprogramado:** no crea pago; no rebaja; puede generar línea en semana destino si se reprograma.
7. **CRUD real:** alta/baja/edición de proveedores, documentos, montos, pactos, cuotas, líneas de plan — no es solo lectura del corte.

---

## UI IA (orientación)

Prioridad tablet / dedo; rediseño OK si mejora el flujo.

1. **Home = Semana**  
   - Selector de semana  
   - Lista del plan (simulación): proveedor, concepto, monto planificado, status  
   - Total simulado prominente  
   - Acciones: armar plan, confirmar líneas, PDF plan / PDF resultado  

2. **Ficha proveedor**  
   - Datos CRUD  
   - Documentos abiertos (corriente vs pactado)  
   - Pactos + cuotas + saldos  
   - Accesos a armar/ver líneas de esa semana  

3. **Informes PDF**  
   - Por proveedor  
   - Por pacto  
   - Por semana (plan y resultado)  
   - Plan vs confirmado  
   - Otras vistas “con sentido” que salgan del mismo modelo (no PDFs huérfanos)

---

## Phased build (mañana / valor primero)

Ordenado por valor de uso, no por “completitud técnica”:

| Fase | Entrega | Por qué primero |
|------|---------|-----------------|
| **(1)** | Ficha proveedor + CRUD básico (alta/edición/listado) | Base para todo lo demás |
| **(2)** | Pacto que agrupa facturas y/o montos + cuotas | Modelo de deuda pactada |
| **(3)** | Plan semanal = simulación de carga (marcar líneas, total) | El corazón operativo visible |
| **(4)** | Confirmación línea a línea + rebaja automática (Pago + Aplicación) | Cierra el ciclo sin Excel |
| **(5)** | PDFs por vista significativa | Entregable operativo / archivo |
| **(6)** | Polish tablet (gestos, tipografía, densidad, flujos táctiles) | Usabilidad diaria |

Cada fase debe dejar algo usable; no bloquear (3)/(4) esperando PDFs perfectos.

---

## Out of scope (explícito)

- Sync en vivo con Lisa
- Ejecución bancaria / transferencias desde la app
- Revivir OCR / flujo pFac antiguo

El corte CSV/Excel/JSON de `docs/pactos-proveedores/` es **semilla / verdad de partida**, no el producto final.

---

## Criterio de “listo” del happy path

Puedes, en una sola sesión de uso:

1. Abrir la semana  
2. Armar un plan con cuotas + facturas + un monto  
3. Ver el total simulado  
4. Confirmar: una línea pagada, una parcial, una no pagada  
5. Ver saldos rebajados donde corresponde  
6. Bajar PDF del plan y PDF del resultado  

Eso es el centro. El resto (más informes, polish, adjuntos bancarios) gira alrededor de ese eje.

---

## Siguiente horizonte

Después de que este loop semanal de Pactos esté usable: **plan mensual de cargas** (compromisos vs entradas, auto-reparto por semanas/periodo flexible, sin Sebastián). Diseño en [PLAN-MENSUAL-cargas-siguiente-paso.md](../PLAN-MENSUAL-cargas-siguiente-paso.md). No bloquea el CRUD de mañana.
