# Plan mensual de cargas — siguiente paso (diseño)

Documento de producto / diseño. **No es implementación.**  
Horizonte: **después** del CRUD semanal de Pactos CxP.

Relacionado:

- [Pactos CxP — Plan CRUD](./pactos-proveedores/PLAN-CRUD-siguiente-paso.md) (loop semanal proveedores → confirmar → rebaja)
- [Planificación de gastos (histórico / CSV)](./planificacion-gastos/README-planificacion-gastos.md)
- App hoy: Configuración (`detalle` / secciones de state), SAC (`js/sac.js` + pestaña Semana Actual), Proyección Mensual (pestaña `semanas` / `calcWeeks`)

---

## 1. Entendimiento confirmado (lenguaje del usuario)

Después del trabajo semanal de Pactos CxP, quieren **revisitar / construir un plan mensual** — “una especie de SAC” que:

1. **Agrupa cargas con reglas** — qué día(s) pagar, semanal, mensual, etc. Gran parte de eso **ya existe** en Cerebrus (Configuración + proyección + SAC).
2. **No solo cargas del día a día** — un **plan mensual claro** de **compromisos vs entradas**.
3. El sistema puede **repartir automáticamente** las cargas en cada semana del mes **o de un periodo flexible** (no necesariamente amarrado a semanas del calendario civil), **respetando las fechas programadas** de las cargas que ya viven en la “base” (ingresos / mercadería / rrhh / operación / pasivos / socias / gestión + planes semanales de pactos CxP).
4. **Sebastián ya no se considera** — dejó de trabajar con ellos. El diseño del plan mensual **ignora / excluye** Gestión Sebastián, Aporte Sebastián, Retiro Personal Sebastián y el usuario Sebastián. La limpieza real en UI/state queda como **follow-up deliberado** (no romper Alberto / Diego / demás).

Orden mental: **Pactos CRUD semanal primero** → luego este plan mensual → luego pasada de limpieza Sebastián.

---

## 2. Cómo se relaciona con lo que ya hay

| Pieza actual | Qué hace hoy | Rol en el plan mensual |
|--------------|--------------|------------------------|
| **Configuración** (`detalle`, secciones `ingresos`…`gestion`) | Maestro de cargas fijas: monto, `freq` (1 mensual / 2 quincenal / 4 semanal / 30 diario), `day` / `weekday` opcional | **Fuente de verdad de reglas** de cargas recurrentes (compromisos + entradas base) |
| **SAC** (Semana Actual) | Ejecución de la **semana en curso**: qué se carga/paga esta semana | **Hijo operativo** del plan: cada semana del periodo se materializa / alimenta SAC (o se alinea con él) |
| **Pactos CxP** (plan CRUD) | Plan semanal de proveedores: simulación → confirmación → rebaja de saldos | **Fuente de compromisos de proveedores** por semana; el plan mensual debe **ingerir** esos planes (o cuotas con fecha) sin duplicar lógica de pago |
| **Proyección Mensual** (`semanas` / `calcWeeks`) | Vista **informativa** de 4 semanas del mes civil: coloca por freq/día y hace auto-balance de mensuales sin día | **Semilla de UX/algoritmo**; el plan mensual la **supera**: periodo flexible, KPIs entradas vs compromisos, sobrecarga, arrastre manual con candado de fecha fija, integración Pactos |

En una frase:

> Configuración = reglas · Plan mensual = foto del periodo (compromisos vs entradas + reparto) · SAC = semana viva · Pactos = tramo proveedores de esa semana.

No reemplazar SAC ni Pactos: el plan mensual es la **capa de horizonte** que mira varias semanas a la vez.

---

## 3. Modelo de periodo

### Periodo

- **Modo A — Mes civil:** p. ej. 1–31 (o 1–último día) del mes seleccionado.
- **Modo B — Rango custom:** `fecha_inicio`–`fecha_fin` (ej. 27-jul → 13-sep, o “próximas 5 semanas operativas”).

El periodo es el contenedor de planificación; no obliga a que las “semanas internas” coincidan 1:1 con lun–dom del calendario si el negocio prefiere otro corte.

### Semanas dentro del periodo

- Partir el periodo en **N buckets** llamados “semanas” (o “tramos”).
- Default sugerido: tramos lun–dom que intersectan el periodo (parciales al borde OK).
- Alternativa: tramos de 7 días desde `fecha_inicio`, o cortes manuales guardados en el plan.
- Cada tramo tiene: `inicio`, `fin`, etiqueta, totales derivados.

### Fechas de cargas vs “no amarrado al calendario”

- El **esqueleto de tramos** puede ser flexible (no amarrado al mes/semana civil).
- Las **fechas programadas de ítems individuales** (día del mes, weekday, cuota de pacto con fecha objetivo) **sí se respetan**: el ítem cae en el tramo que contiene esa fecha (o el tramo más cercano con regla explícita si la fecha cae fuera del periodo → flag “fuera de periodo”).

### Orígenes de ítems en el plan

1. **State Configuración** — secciones: `ingresos`, `mercaderia`, `rrhh`, `operacion`, `pasivos`, `socias` (+ `gestion` solo hasta limpieza Sebastián; en diseño nuevo = **excluida / monto 0 / no proyectar**).
2. **Planes semanales Pactos CxP** — líneas planificadas / cuotas con fecha en el rango.
3. **Overrides del plan** — reasignaciones manuales, bloqueos, notas (capa encima, no mutar Configuración al arrastrar salvo “aplicar a maestro” explícito).

---

## 4. Auto-reparto (boceto de algoritmo)

Objetivo: llenar cada tramo del periodo con compromisos y entradas, **sin pisar fechas fijas**, equilibrando lo movible y avisando sobrecarga.

### Paso 0 — Filtrar actores

- Excluir del universo de proyección (diseño): ítems / sección ligados a Sebastián (ver §6). Alberto, Diego, socias, pasivos comunes, etc. siguen.

### Paso 1 — Anclar fechados

Para cada carga/entrada con fecha o regla que implica fecha concreta:

| Regla | Colocación |
|-------|------------|
| Mensual (`freq:1`) + `day` | En el tramo que contiene ese día del mes (o cada ocurrencia en el rango) |
| Quincenal (`freq:2`) | Días ~15 y ~30 (o la convención actual de proyección) → tramos que los contienen |
| Semanal (`freq:4`) + `weekday` | Cada semana/tramo en ese weekday |
| Semanal sin weekday | Una instancia por tramo (como hoy en `calcWeeks`) |
| Diario (`freq:30`) | Prorrateo por días del tramo ∩ periodo |
| Cuota / línea Pactos con fecha | Tramo que contiene la fecha objetivo |
| Fecha fuera del periodo | Lista “fuera / a reprogramar”; no forzar |

Marcar estos ítems como **`fecha_fija` / locked** por defecto (candado encendido).

### Paso 2 — Cola movible

Mensuales (u otros) **sin día**: entrar a `autoQueue` (misma idea que `calcWeeks` hoy).

### Paso 3 — Reparto greedy de movibles

Mientras haya ítems en la cola:

1. Elegir el tramo con **menor `total_compromisos`** (o mejor score: menor carga neta vs entradas del tramo).
2. Asignar el siguiente ítem (ordenar por monto descendente suele estabilizar).
3. Recalcular totales del tramo.

Opcional fase 2: balancear también contra **entradas** del tramo (minimizar peores déficits semanales, no solo igualar egresos).

### Paso 4 — KPIs y flags

Por tramo y por periodo:

- Entradas vs compromisos (ver §5).
- **Sobrecarga:** `compromisos > entradas` (o umbral configurable) → flag visual.
- Tramos vacíos de entradas con muchos compromisos → prioridad de revisión.

### Paso 5 — Ajuste manual

- **Arrastrar / reasignar** ítem de un tramo a otro.
- Si el ítem tiene **candado “respetar fecha fija”**: no permitir drop fuera del tramo que contiene la fecha (o pedir confirmación explícita “romper fecha”).
- Ítems auto-repartidos: candado apagado por defecto; al mover, quedan como `override` del plan.
- No editar `sac.js` en esta fase de diseño; la UI nueva puede vivir como evolución de `semanas` o pestaña dedicada más adelante.

### Idempotencia

Re-ejecutar auto-reparto:

- Respeta locks y overrides marcados “no tocar”.
- Solo redistribuye la cola movible no bloqueada.

---

## 5. KPIs: entradas vs compromisos

### Periodo

| KPI | Definición |
|-----|------------|
| **Entradas** | Suma de ingresos / aportes proyectados en el periodo (sin Sebastián) |
| **Compromisos** | Suma de cargas + líneas Pactos planificadas en el periodo |
| **Neto** | Entradas − Compromisos |
| **Cobertura** | Entradas / Compromisos (o “días/semanas en rojo”) |

### Por semana / tramo

Mismos cuatro números +:

- Lista de ítems (origen: Config / Pactos / override).
- Indicador de sobrecarga.
- Link / puente a SAC de esa semana (cuando exista) y al plan Pactos de esa semana.

### Lectura de producto

El plan mensual responde: *“¿Este mes (o este rango) cierra? ¿Qué semanas se ahogan? ¿Qué puedo mover sin romper fechas pactadas?”*

---

## 6. Salida de Sebastián — checklist (sin implementar aún)

**No quitar de producción UI todavía.** Solo planificar. Al implementar limpieza, no romper Alberto / Diego / Priscila / Bodega / socias.

### Retirar o dejar de proyectar

| Área | Qué |
|------|-----|
| Sección **`gestion`** | Hoy “Cargas Sebastián — Gestión” / nav “Gestión Sebas”; ítem default `Retiro Personal Sebastián`. Decidir: archivar sección vs renombrar a “Gestión / créditos varios” **solo si** quedan ítems no-Sebastián (`Tarjetas y Créditos`, `Créditos Bancarios y Auto`) — reubicar esos a `pasivos` u otra sección antes de borrar `gestion`. |
| **Ingresos** | `Aporte Sebastián` en `makeDefaultState` / datos vivos |
| **USER_COLORS** | Entrada `'Sebastián'` |
| **SAC / listados / prints** | Labels “Gestión Sebastián”, filas de print, KPIs dashboard `d-ges`, waterfall “− Gestión Sebas”, exports Word/PDF que enumeren la sección |
| **Planificación docs / CSV** | Referencias históricas a Retiro Sebastián (solo nota; no reescribir historia) |
| **Usuarios / permisos** | Cualquier rol o filtro de usuario “Sebastián” si existe en flujos de propinas / informes |

### Conservar

- Alberto, Diego, Matías/Pancho, Priscila, Sra. Paty, Bodega.
- Créditos e ítems de `gestion` que **no** sean personales de Sebastián → **mover** antes de eliminar la sección.

### Criterio de “limpieza lista”

1. Plan mensual y proyección no suman aportes/retiros Sebastián.
2. Nav y sección `gestion` resueltas (eliminada o reconvertida sin su nombre).
3. Colores / prints / SAC labels coherentes.
4. Datos históricos: no borrar montos pasados; ocultar o etiquetar “legado” si hace falta auditoría.

---

## 7. Fases (orden)

| Fase | Qué | Dependencia |
|------|-----|-------------|
| **A** | **Pactos CRUD** — loop semanal plan → confirmar → rebaja ([doc](./pactos-proveedores/PLAN-CRUD-siguiente-paso.md)) | Ahora / mañana |
| **B** | **Revisión + diseño fino del plan mensual** (este doc → wireframes / modelo de datos de `PlanPeriodo`) | Tras happy path Pactos usable |
| **C** | **Implementación plan mensual** — periodo, auto-reparto, KPIs, drag con candado; leer Config + planes Pactos | Tras B |
| **D** | **Pasada limpieza Sebastián** — checklist §6 en UI/state/defaults | Tras C (o en paralelo tardío a C si el plan ya excluye por filtro) |

Fuera de alcance inmediato (igual que Pactos): sync Lisa, transferencias bancarias, reescritura de `sac.js` “por deporte”.

---

## 8. Criterio de “listo” (happy path del plan mensual)

En una sesión:

1. Elegir mes **o** rango custom.
2. Ver tramos/semanas del periodo.
3. Ver compromisos vs entradas (periodo + por tramo), **sin Sebastián**.
4. Auto-reparto respeta fechas fijas y llena el resto.
5. Flag de semanas sobrecargadas.
6. Mover a mano un ítem movible; uno con candado de fecha no se va a otro tramo.
7. Ver reflejadas (o enlazadas) líneas relevantes del plan Pactos de esas semanas.

---

## 9. Notas técnicas (para quien implemente después)

- Hoy el auto-balance vive en `calcWeeks()` (`index.html`): freq 1/2/4/30 + `dayToWeek` + `autoQueue` → menor `totalOut`. Reusar la idea; no copiar el límite rígido de ~4 semanas civiles.
- SAC sigue siendo la ejecución semanal; el plan mensual no debe duplicar confirmación de pagos de Pactos.
- Persistencia sugerida: objeto `planMensual` / `planPeriodo` (rango, tramos, assignments, locks) aparte del maestro Configuración.
- **No editar funcionalmente `js/sac.js` en esta fase de documentación.**
- **No eliminar Sebastián de la UI de producción hasta la fase D.**
