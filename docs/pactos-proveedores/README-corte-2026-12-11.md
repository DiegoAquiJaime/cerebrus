# Pactos CxP — corte 11/12/2026

Base privada editable. Moneda CLP. No modifica Lisa ni ejecuta pagos.

**Siguiente paso (producto):** [PLAN-CRUD-siguiente-paso.md](./PLAN-CRUD-siguiente-paso.md) — plan semanal → simulación → confirmación → rebaja automática.  
**Índice de la carpeta:** [README.md](./README.md)

## Conteos
- Proveedores: 37 (altas 16/12/2026: **Lepe** RUT 78.476.089-8; **Araya Torres** RUT 11.826.149-6)
- Facturas: 665 (+6 Lepe; +10 Araya Torres con saldo Lisa)
- Pactos: 19
- Cuotas: 264
- Pagos: 144
- Aplicaciones: 148

## Carga semanal

### Confirmados Diego — 30/11–06/12 — total $3.432.669
- Veit: Cuota 20 — $580.000
- José Gallina: Abono semanal — $500.000
- Khater Sharif: Cuota semanal — $500.000
- Marpesca: Cuota 2 de 24 — $400.000
- Ebisu: Cuota 1 nuevo pacto — $300.000
- Vinoteca: Cuota 2 · folios por conciliar — $215.430
- Logística Costera: Abono — $200.000
- Valea Internacional: Cuota 1 — $200.000
- SEVEN SpA: Abono 1 — $200.000
- Dist. Artículos de Aseo: Cuota 1 de 2 — $187.239
- Hielo Escalona: Cuota 1 — $150.000

### Programados NO confirmados — 07–13/12 — foto $3.832.669
- Veit: Cuota semanal · 11/12 — $580.000 (11/12/2026)
- José Gallina: Abono semanal — $500.000
- Khater Sharif: Cuota semanal — $500.000
- Mar Azul: Primera cuota pacto dic · 11/12 — $400.000 (11/12/2026)
- Marpesca: Cuota semanal — $400.000
- Ebisu: Abono semanal — $300.000
- Vinoteca: Cuota semanal · 11/12 — $215.430 (11/12/2026)
- Logística Costera: Cuota semanal · 11/12 — $200.000
- Valea Internacional: Cuota semanal — $200.000
- SEVEN SpA: Abono referencial (sin día fijo) — $200.000
- Dist. Artículos de Aseo: 2ª cuota si se acredita la 1ª — $187.239
- Hielo Escalona: Cuota semanal — $150.000

### Separado (no mezclar en un gran total)
- [sin_fecha] ICB: Saldo ref $536.159 folios 5632711+5642655
- [sin_fecha] Toso: Abono sin fecha ni importe
- [saldado] Recuperos: Saldado 30/11 — no reprogramar
- [programado_fuera] Luis Ojeda: Cheque 1 $1.714.354 fecha 24/12 (fuera de semana)
- [historico] Mar Azul histórico $300k: No cargar ni descontar del pacto dic sin conciliación

## Faltantes / cruces
- **ICB folios abiertos**: 5632711 ($276.023) y 5642655 ($260.136) suman $536.159; no están en el PDF Lisa adjunto. Sin fecha autorizada. → _Export Lisa filtrado ICB + autorización de Diego para programar._
- **SEVEN aplicación 1er abono**: El $200.000 del lote 30/11–06/12 está confirmado por Diego; falta verificar aplicación al pacto vs facturas corrientes Lisa (saldo Lisa ~$1.023.362). → _Comprobante bancario + conciliación de folios SEVEN en Lisa._
- **Vinoteca folio 711495**: Folio 711495 por $335.854 va fuera del pacto V2 hasta aclararlo. No está en el parseo Lisa. → _PDF/factura 711495 + decisión de Diego si se incorpora o es corriente._
- **Vinoteca cuota 2**: Confirmada en lote 30/11–06/12 por $215.430; saldo/folios aún por conciliar. → _Detalle de aplicación a folios del pacto._
- **Veit deuda posterior**: Existe deuda nueva además del calendario de 32 cuotas (REVISION Excel). No consolidada. → _Informe histórico Veit / pacto firmado de la deuda posterior._
- **Costera plan diciembre**: Conciliar plan dic vs pacto antiguo antes de consolidar saldos. Lisa muestra saldo corriente ~$1.149.755. → _Calendario firmado Costera + cruce Lisa._
- **Khater RUT**: Excel SEMANA 77.273.175-2 vs otra fuente 77.754.733-K (RUT SEVEN). No está en Lisa. → _Cartola/transferencia con RUT beneficiario + ficha proveedor._
- **Toso**: Abono sin fecha fija ni importe verificado. → _Mensaje/autorización de Diego con monto y medio._
- **Comprobantes bancarios**: Ningún pago del corte trae comprobante adjunto; solo confirmación Diego. → _Cartolas/comprobantes de transferencia por cada lote._
- **Export Lisa completo**: Se importó el PDF «Informe de facturas · Lisa Pay» (39 págs, ~630 facturas parseadas). No es una exportación completa/API de Lisa; nombres multilínea pueden quedar truncados. → _Export CSV/Excel nativo de Lisa o API._
- **RUTs faltantes**: Gallina, Valea, Aseo, Escalona, Ojeda, Toso sin RUT documentado. → _Ficha tributaria / factura / cartola._

## Archivos
- `Pactos_CxP_base_corte_2026-12-11.xlsx`
- `01-proveedores.csv` … `06-faltantes.csv`
- `seed-pactos-cxp.json`

## Corrección 16/12/2026
- F°44758/45412/45450 reasignados de SEVEN → **Sociedad Bravo y Hermanos SPA** (alias Beef and Fish, RUT 76.520.024-5).
- Altas Lisa faltantes con saldo: 8 proveedores (ver seed).
- Conteos seed ahora: 45 proveedores · 650 facturas.

## Merge 18/12/2026
- **Escalona / Hielo**: `PRV-HIE` ← Lisa `PRV-LISA-782734148` (RUT `78.273.414-8`). Pactos se conservan en `PRV-HIE`.
- **Ojeda**: `PRV-OJE` ← Lisa `PRV-LISA-778703289` (RUT `77.870.328-9`). Pactos se conservan en `PRV-OJE`.
- No se unió Veit (`PRV-VEI` RUT persona `11.476.883-9`) con Lisa Veit EIRL (`76.461.070-9`): RUTs distintos.
