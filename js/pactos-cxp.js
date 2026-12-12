/* Cerebrus — Pactos / Cuentas por pagar (CxP)
 * CRUD + dashboard/carrito (mismos planes_semanales) + plan semanal + PDF.
 * Persistencia: state.pactosCxp en pMisc → saveParted / saveToCloud.
 * No tocar SAC ni sac.js. No revive pFac OCR.
 */
var PACTOS_CXP_SEED_URL = 'docs/pactos-proveedores/seed-pactos-cxp.json';
var PACTOS_CXP_SEED_ID = '2026-12-11';
var _pcxView = 'pagar';
var _pcxFacFilt = 'todas';
var _pcxProvFilt = '';
var _pcxFacQ = '';
var _pcxSeedInflight = null;
var _pcxProvDetailId = '';
var _pcxWeekStart = ''; // DD/MM/AAAA lunes
var _pcxPickerMode = ''; // cuota | factura | monto
var _pcxEditCtx = null;
var _pcxShowPagadas = false;

/* ─── State / seed / cloud ─── */

function pactosCxpEnsureState() {
  if (!state.pactosCxp || typeof state.pactosCxp !== 'object') state.pactosCxp = {};
  var d = state.pactosCxp;
  if (!d.meta) d.meta = {};
  if (!Array.isArray(d.proveedores)) d.proveedores = [];
  if (!Array.isArray(d.facturas)) d.facturas = [];
  if (!Array.isArray(d.pactos)) d.pactos = [];
  if (!Array.isArray(d.cuotas)) d.cuotas = [];
  if (!Array.isArray(d.pagos)) d.pagos = [];
  if (!Array.isArray(d.aplicaciones)) d.aplicaciones = [];
  if (!Array.isArray(d.faltantes)) d.faltantes = [];
  if (!Array.isArray(d.planes_semanales)) d.planes_semanales = [];
  if (!d.semana_confirmada_30nov_06dic) d.semana_confirmada_30nov_06dic = null;
  if (!d.semana_proyeccion_07_13dic) d.semana_proyeccion_07_13dic = null;
  if (!Array.isArray(d.fuera_de_semana)) d.fuera_de_semana = [];
}

function pactosCxpNeedsSeed() {
  pactosCxpEnsureState();
  return !(state.pactosCxp.proveedores && state.pactosCxp.proveedores.length);
}

function pactosCxpTouch(note) {
  if (typeof markUnsaved === 'function') markUnsaved();
  if (note && typeof notify === 'function') notify(note);
}

function pactosCxpSaveToCloud(force) {
  var canCloud = (typeof IS_CLOUD !== 'undefined' && IS_CLOUD && typeof currentUser !== 'undefined' && currentUser && typeof saveToCloud === 'function');
  if (!canCloud) {
    if (typeof notify === 'function') {
      notify('☁ Guarda con el botón global de Cerebrus (sesión nube). En local solo queda en este navegador hasta que subas.');
    }
    if (typeof saveLocalRaw === 'function') saveLocalRaw();
    return Promise.resolve(false);
  }
  if (!force && !confirm('¿Guardar Pactos/CxP (pactosCxp en pMisc) en la nube de Cerebrus ahora?\n\nEsto usa el guardado normal (saveParted).')) {
    return Promise.resolve(false);
  }
  return Promise.resolve(saveToCloud('Pactos/CxP (pactosCxp → pMisc)', false)).then(function() { return true; });
}

function pactosCxpOfferCloudAfterSeed() {
  var canCloud = (typeof IS_CLOUD !== 'undefined' && IS_CLOUD && typeof currentUser !== 'undefined' && currentUser && typeof saveToCloud === 'function');
  if (!canCloud) {
    if (typeof notify === 'function') {
      notify('✓ Semilla en local. Para que el equipo la vea: Importar semilla → Guardar en nube.');
    }
    return;
  }
  if (confirm('Semilla cargada en esta sesión.\n\n¿Subir ahora a la nube (pMisc / pactosCxp)?')) {
    pactosCxpSaveToCloud(true);
  } else if (typeof notify === 'function') {
    notify('Semilla lista en local — pulsa «☁ Guardar en nube» cuando quieras subirla.');
  }
}

function pactosCxpPostLoad() {
  pactosCxpEnsureState();
  if (!_pcxWeekStart) _pcxWeekStart = pactosCxpMondayOf(new Date());
  if (pactosCxpNeedsSeed()) pactosCxpTrySeedFromFile(false);
}

function pactosCxpTrySeedFromFile(force) {
  if (_pcxSeedInflight) return _pcxSeedInflight;
  if (!force && !pactosCxpNeedsSeed()) return Promise.resolve(false);
  if (force) {
    var msg = '¿Importar / reemplazar la base de Pactos/CxP desde la semilla del repositorio?\n\n' +
      'Sobrescribe proveedores, facturas Lisa, pactos, cuotas, pagos y planes locales de esta sesión.\n' +
      'Luego podrás guardar en la nube (pMisc).';
    if (!confirm(msg)) return Promise.resolve(false);
  }
  _pcxSeedInflight = fetch(PACTOS_CXP_SEED_URL + '?_=' + Date.now())
    .then(function(res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    })
    .then(function(json) {
      if (!json || !Array.isArray(json.proveedores)) throw new Error('Semilla inválida');
      if (!Array.isArray(json.planes_semanales)) json.planes_semanales = [];
      state.pactosCxp = json;
      state.pactosCxp._seedId = PACTOS_CXP_SEED_ID;
      var nFac = (json.facturas || []).length;
      var nPac = (json.pactos || []).length;
      pactosCxpTouch('✓ Semilla Pactos/CxP: ' + json.proveedores.length + ' proveedores · ' + nFac + ' Lisa · ' + nPac + ' pactos');
      if (typeof saveLocalRaw === 'function') saveLocalRaw();
      pactosCxpFillProvSelect();
      if (_pcxView && document.getElementById('pactos') && document.getElementById('pactos').classList.contains('active')) pactosCxpRender();
      if (force || nFac > 0) setTimeout(pactosCxpOfferCloudAfterSeed, 200);
      return true;
    })
    .catch(function(e) {
      console.warn('[PACTOS CxP] seed:', e);
      if (typeof notify === 'function') notify('⚠ No se pudo cargar semilla Pactos/CxP: ' + (e.message || e));
      return false;
    })
    .finally(function() { _pcxSeedInflight = null; });
  return _pcxSeedInflight;
}

function pactosCxpD() { pactosCxpEnsureState(); return state.pactosCxp; }

/* ─── Helpers ─── */

function pactosCxpUid(prefix) {
  return (prefix || 'PCX') + '-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).slice(2, 7).toUpperCase();
}

function pactosCxpProvMap() {
  var m = {};
  (pactosCxpD().proveedores || []).forEach(function(p) { m[p.id] = p; });
  return m;
}

function pactosCxpParseDate(s) {
  if (!s) return null;
  var m = String(s).trim().match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (!m) return null;
  var d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  return isNaN(d.getTime()) ? null : d;
}

function pactosCxpFmtDate(d) {
  if (!d || isNaN(d.getTime())) return '';
  var dd = String(d.getDate()).padStart(2, '0');
  var mm = String(d.getMonth() + 1).padStart(2, '0');
  return dd + '/' + mm + '/' + d.getFullYear();
}

function pactosCxpTodayCL() {
  try {
    var parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    var y = parts.find(function(p) { return p.type === 'year'; }).value;
    var m = parts.find(function(p) { return p.type === 'month'; }).value;
    var d = parts.find(function(p) { return p.type === 'day'; }).value;
    return new Date(Number(y), Number(m) - 1, Number(d));
  } catch (e) {
    var n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), n.getDate());
  }
}

function pactosCxpMondayOf(dateObj) {
  var d = dateObj instanceof Date ? new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate()) : pactosCxpTodayCL();
  var day = d.getDay(); // 0=dom
  var diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return pactosCxpFmtDate(d);
}

function pactosCxpSundayOfMonday(mondayStr) {
  var d = pactosCxpParseDate(mondayStr);
  if (!d) return '';
  d.setDate(d.getDate() + 6);
  return pactosCxpFmtDate(d);
}

function pactosCxpShiftWeek(delta) {
  var d = pactosCxpParseDate(_pcxWeekStart) || pactosCxpTodayCL();
  d.setDate(d.getDate() + (delta * 7));
  _pcxWeekStart = pactosCxpMondayOf(d);
  pactosCxpRender();
}

function pactosCxpRutKey(rut) {
  return String(rut || '').replace(/[^0-9kK]/g, '').toUpperCase();
}

function pactosCxpDocClave(rut, tipo, folio) {
  return pactosCxpRutKey(rut) + '|' + String(tipo || 'factura').toLowerCase() + '|' + String(folio || '').trim();
}

function pactosCxpCuotaSaldo(c) {
  if (!c) return 0;
  if (c.saldo_cuota != null && c.saldo_cuota !== '') return Number(c.saldo_cuota) || 0;
  if (c.estado === 'saldada' || c.estado === 'pagada') return 0;
  return Number(c.importe) || 0;
}

function pactosCxpFacEstadoLabel(f) {
  if (!f) return '—';
  if (f.estado_lisa) return String(f.estado_lisa);
  if (f.estado === 'saldada' || f.estado_lisa === 'Pagada') return 'Pagada';
  if (f.estado === 'parcial') return 'Parcial';
  if (f.estado === 'pactada') return 'Pactada';
  if (f.estado === 'vencida') return 'Vencida';
  if (f.estado === 'no_pagada') return 'Por vencer / abierta';
  return String(f.estado || '—');
}

function pactosCxpFacGrupo(f) {
  if (!f) return 'otros';
  if (f.estado === 'saldada' || f.estado_lisa === 'Pagada' || (f.saldo === 0 && f.importe > 0)) return 'pagadas';
  if (f.estado === 'parcial') return 'parciales';
  if (f.estado_lisa === 'Vencida' || f.estado === 'vencida') return 'vencidas';
  if (f.clasificacion === 'pactada' || f.estado === 'pactada') return 'pactadas';
  if (f.saldo > 0) return 'no_pagadas';
  return 'otros';
}

function pactosCxpLineStatusLabel(st) {
  var map = {
    programado: 'Programado',
    confirmado_pagado: 'Pagado',
    confirmado_parcial: 'Parcial',
    confirmado_no_pagado: 'No pagado',
    reprogramado: 'Reprogramado'
  };
  return map[st] || st || '—';
}

function pactosCxpMoneyInput(raw) {
  var n = parseInt(String(raw || '').replace(/[^\d]/g, ''), 10);
  return isNaN(n) ? 0 : n;
}

/* ─── Plan semanal model ─── */

function pactosCxpGetOrCreatePlan(weekStart) {
  pactosCxpEnsureState();
  var d = pactosCxpD();
  var start = weekStart || _pcxWeekStart || pactosCxpMondayOf(pactosCxpTodayCL());
  var plan = (d.planes_semanales || []).find(function(p) { return p.semana_inicio === start; });
  if (!plan) {
    plan = {
      id: 'PS-' + start.replace(/\//g, ''),
      semana_inicio: start,
      semana_fin: pactosCxpSundayOfMonday(start),
      lineas: [],
      nota: ''
    };
    d.planes_semanales.push(plan);
  }
  if (!Array.isArray(plan.lineas)) plan.lineas = [];
  return plan;
}

function pactosCxpPlanTotals(plan) {
  var t = { planificado: 0, pagado: 0, no_pagado: 0, parcial: 0, programado: 0 };
  (plan && plan.lineas || []).forEach(function(L) {
    var mp = Number(L.monto_planificado) || 0;
    var mo = Number(L.monto_pagado) || 0;
    t.planificado += mp;
    if (L.status === 'confirmado_pagado') t.pagado += mo || mp;
    else if (L.status === 'confirmado_parcial') { t.parcial += mo; t.pagado += mo; }
    else if (L.status === 'confirmado_no_pagado') t.no_pagado += mp;
    else if (L.status === 'programado') t.programado += mp;
  });
  return t;
}

function pactosCxpAddLineToPlan(opts) {
  var plan = pactosCxpGetOrCreatePlan(_pcxWeekStart);
  var silent = !!(opts && opts.silent);
  var line = {
    id: pactosCxpUid('PL'),
    proveedor_id: opts.proveedor_id || '',
    origen: opts.origen || 'monto',
    cuota_id: opts.cuota_id || '',
    factura_id: opts.factura_id || '',
    pacto_id: opts.pacto_id || '',
    concepto: opts.concepto || '',
    monto_planificado: Number(opts.monto_planificado) || 0,
    monto_pagado: 0,
    status: 'programado',
    nota: opts.nota || '',
    clasificacion: opts.clasificacion || ''
  };
  // Avoid duplicate cuota/factura in same plan
  if (line.cuota_id && plan.lineas.some(function(L) { return L.cuota_id === line.cuota_id && L.status === 'programado'; })) {
    if (!silent && typeof notify === 'function') notify('⚠ Esa cuota ya está en el plan');
    return null;
  }
  if (line.factura_id && plan.lineas.some(function(L) { return L.factura_id === line.factura_id && L.status === 'programado'; })) {
    if (!silent && typeof notify === 'function') notify('⚠ Ese folio ya está en el plan');
    return null;
  }
  plan.lineas.push(line);
  if (!silent) pactosCxpTouch('✓ Línea agregada al plan');
  else if (typeof markUnsaved === 'function') markUnsaved();
  return line;
}

/** Líneas programadas del plan = carrito de la semana. */
function pactosCxpCartLines() {
  var plan = pactosCxpGetOrCreatePlan(_pcxWeekStart);
  return (plan.lineas || []).filter(function(L) {
    return !L.status || L.status === 'programado' || L.status === 'reprogramado';
  });
}

function pactosCxpFindCartLineByFac(facId) {
  if (!facId) return null;
  return pactosCxpCartLines().find(function(L) { return L.factura_id === facId; }) || null;
}

function pactosCxpFindCartLineByCuota(cuotaId) {
  if (!cuotaId) return null;
  return pactosCxpCartLines().find(function(L) { return L.cuota_id === cuotaId; }) || null;
}

function pactosCxpCartRemoveLineSilent(lineId) {
  var plan = pactosCxpGetOrCreatePlan(_pcxWeekStart);
  var L = (plan.lineas || []).find(function(x) { return x.id === lineId; });
  if (!L) return false;
  if (L.status && String(L.status).indexOf('confirmado_') === 0 && L.status !== 'confirmado_no_pagado') return false;
  plan.lineas = plan.lineas.filter(function(x) { return x.id !== lineId; });
  if (typeof markUnsaved === 'function') markUnsaved();
  return true;
}

function pactosCxpRemovePlanLine(lineId) {
  var plan = pactosCxpGetOrCreatePlan(_pcxWeekStart);
  var L = plan.lineas.find(function(x) { return x.id === lineId; });
  if (!L) return;
  if (L.status && L.status.indexOf('confirmado_') === 0 && L.status !== 'confirmado_no_pagado') {
    if (!confirm('Esta línea ya fue confirmada con pago. ¿Eliminarla del plan? (no revierte saldos — preferí «Deshacer conf.»)')) return;
  }
  plan.lineas = plan.lineas.filter(function(x) { return x.id !== lineId; });
  pactosCxpTouch('Línea quitada del plan');
  pactosCxpRender();
}

function pactosCxpFindPlanLine(lineId) {
  var plan = pactosCxpGetOrCreatePlan(_pcxWeekStart);
  return { plan: plan, line: (plan.lineas || []).find(function(x) { return x.id === lineId; }) || null };
}

/** Editar monto planificado / concepto / nota (antes de confirmar, o si quedó no pagado). */
function pactosCxpEditPlanLine(lineId) {
  var hit = pactosCxpFindPlanLine(lineId);
  var L = hit.line;
  if (!L) return;
  if (L.status === 'confirmado_pagado' || L.status === 'confirmado_parcial') {
    if (typeof notify === 'function') notify('⚠ Línea confirmada con pago: usá «Ajustar pagado» o «Deshacer conf.»');
    return;
  }
  pactosCxpModalOpen('Editar línea del plan',
    '<label class="pcx-field">Concepto<input id="pcx-e-concepto" value="' + esc(L.concepto || '') + '"></label>' +
    '<label class="pcx-field">Monto planificado (CLP)<input id="pcx-e-mp" inputmode="numeric" value="' + esc(String(L.monto_planificado || 0)) + '"></label>' +
    '<label class="pcx-field">Nota<input id="pcx-e-nota" value="' + esc(L.nota || '') + '"></label>',
    function() {
      var concepto = String((document.getElementById('pcx-e-concepto') || {}).value || '').trim();
      var mp = pactosCxpMoneyInput((document.getElementById('pcx-e-mp') || {}).value);
      var nota = String((document.getElementById('pcx-e-nota') || {}).value || '').trim();
      if (mp <= 0) { notify('⚠ Monto inválido'); return false; }
      L.concepto = concepto || L.concepto;
      L.monto_planificado = mp;
      L.nota = nota;
      if (L.status === 'confirmado_no_pagado' || L.status === 'reprogramado') L.status = 'programado';
      pactosCxpTouch('✓ Línea del plan actualizada');
      pactosCxpRender();
      return true;
    });
}

/** Mover línea a otra semana (lun–dom). Si estaba confirmada con pago, pide deshacer primero. */
function pactosCxpReprogramLine(lineId) {
  var hit = pactosCxpFindPlanLine(lineId);
  var L = hit.line;
  var fromPlan = hit.plan;
  if (!L) return;
  if (L.status === 'confirmado_pagado' || L.status === 'confirmado_parcial') {
    if (!confirm('Esta línea ya tiene pago confirmado. ¿Deshacer confirmación (revierte saldos) y reprogramar?')) return;
    if (!pactosCxpUndoConfirmLine(lineId, true)) return;
    hit = pactosCxpFindPlanLine(lineId);
    L = hit.line;
    fromPlan = hit.plan;
    if (!L) return;
  }
  var sug = pactosCxpMondayOf(new Date(pactosCxpParseDate(_pcxWeekStart).getTime() + 7 * 86400000));
  var raw = prompt('Lunes destino (DD/MM/AAAA) para reprogramar esta línea:', sug);
  if (raw === null) return;
  var destMon = String(raw || '').trim();
  var dObj = pactosCxpParseDate(destMon);
  if (!dObj) { notify('⚠ Fecha inválida'); return; }
  destMon = pactosCxpMondayOf(dObj);
  if (destMon === _pcxWeekStart) { notify('Ya está en esa semana'); return; }
  var dest = pactosCxpGetOrCreatePlan(destMon);
  fromPlan.lineas = fromPlan.lineas.filter(function(x) { return x.id !== lineId; });
  L.status = 'programado';
  L.monto_pagado = 0;
  L.reprogramado_desde = _pcxWeekStart;
  L.nota = (L.nota ? L.nota + ' · ' : '') + 'Reprog. desde ' + _pcxWeekStart;
  dest.lineas.push(L);
  pactosCxpTouch('✓ Línea reprogramada → ' + destMon);
  pactosCxpRender();
}

function pactosCxpReverseRebate(line, monto) {
  var paid = Number(monto) || 0;
  if (paid <= 0) return;
  if (line.cuota_id) {
    var c = pactosCxpFindCuota(line.cuota_id);
    if (c) {
      var sal = pactosCxpCuotaSaldo(c);
      c.saldo_cuota = sal + paid;
      c.estado = c.saldo_cuota >= (Number(c.importe) || c.saldo_cuota) ? 'pendiente' : 'parcial';
      var pac = pactosCxpFindPacto(c.pacto_id);
      if (pac && pac.saldo_calculado != null) {
        pac.saldo_calculado = (Number(pac.saldo_calculado) || 0) + paid;
        if (pac.saldo_calculado > 0) { pac.saldo_estado = 'referencia'; pac.estado = pac.estado === 'saldado' ? 'vigente' : pac.estado; }
      }
    }
  }
  if (line.factura_id) {
    var f = pactosCxpFindFac(line.factura_id);
    if (f) {
      f.saldo = (Number(f.saldo) || 0) + paid;
      f.estado = f.saldo >= (Number(f.importe) || f.saldo) ? 'no_pagada' : 'parcial';
      if (f.estado_lisa === 'Pagada') f.estado_lisa = '';
    }
  }
  if (line.pacto_id && !line.cuota_id) {
    var p = pactosCxpFindPacto(line.pacto_id);
    if (p && p.saldo_calculado != null) {
      p.saldo_calculado = (Number(p.saldo_calculado) || 0) + paid;
      if (p.saldo_calculado > 0) { p.saldo_estado = 'referencia'; if (p.estado === 'saldado') p.estado = 'vigente'; }
    }
  }
}

/**
 * Deshace confirmación con pago: anula Pago/Aplicación ligados a la línea,
 * revierte saldos y deja la línea en programado. silent=true omite confirm UI.
 * @returns {boolean}
 */
function pactosCxpUndoConfirmLine(lineId, silent) {
  var hit = pactosCxpFindPlanLine(lineId);
  var L = hit.line;
  var plan = hit.plan;
  if (!L) return false;
  if (L.status !== 'confirmado_pagado' && L.status !== 'confirmado_parcial') {
    if (L.status === 'confirmado_no_pagado') {
      L.status = 'programado';
      L.monto_pagado = 0;
      if (!silent) pactosCxpTouch('↩ Volvió a programado');
      pactosCxpRender();
      return true;
    }
    if (!silent && typeof notify === 'function') notify('Nada que deshacer en esta línea');
    return false;
  }
  var paid = Number(L.monto_pagado) || 0;
  if (!silent && !confirm('¿Deshacer confirmación de ' + (typeof fmt === 'function' ? fmt(paid) : paid) + '?\n\nSe anula el pago operativo (≠ voucher bancario) y se restauran saldos de cuota/factura/pacto.')) {
    return false;
  }
  var d = pactosCxpD();
  var fuente = 'plan_semanal:' + plan.id;
  var pagosToVoid = (d.pagos || []).filter(function(pg) {
    return pg.fuente === fuente && pg.proveedor_id === L.proveedor_id &&
      Math.abs((Number(pg.monto) || 0) - paid) < 1 &&
      pg.evidencia === 'confirmacion_diego' && !pg.anulado &&
      (!L._pago_id || pg.id === L._pago_id);
  });
  if (L._pago_id) {
    var byId = (d.pagos || []).find(function(pg) { return pg.id === L._pago_id; });
    if (byId && pagosToVoid.indexOf(byId) < 0) pagosToVoid = [byId];
  }
  if (!pagosToVoid.length && paid > 0) {
    // Fallback: último pago no anulado del mismo proveedor/monto en este plan
    pagosToVoid = (d.pagos || []).filter(function(pg) {
      return !pg.anulado && pg.fuente === fuente && pg.proveedor_id === L.proveedor_id &&
        Math.abs((Number(pg.monto) || 0) - paid) < 1;
    }).slice(-1);
  }
  pagosToVoid.forEach(function(pg) {
    pg.anulado = true;
    pg.anulado_en = pactosCxpFmtDate(pactosCxpTodayCL());
    pg.nota = (pg.nota ? pg.nota + ' · ' : '') + 'ANULADO (deshacer conf. plan)';
    (d.aplicaciones || []).forEach(function(a) {
      if (a.pago_id === pg.id) {
        a.anulado = true;
        a.estado_aplicacion = 'anulado';
      }
    });
  });
  pactosCxpReverseRebate(L, paid);
  L.monto_pagado = 0;
  L.status = 'programado';
  L._pago_id = '';
  L.nota = (L.nota ? L.nota + ' · ' : '') + 'Conf. deshecha ' + pactosCxpFmtDate(pactosCxpTodayCL());
  if (!silent) pactosCxpTouch('↩ Confirmación deshecha · saldos restaurados');
  pactosCxpRender();
  return true;
}

/** Corrige monto pagado tras confirmación (delta = nuevo − actual). */
function pactosCxpAdjustConfirmPaid(lineId) {
  var hit = pactosCxpFindPlanLine(lineId);
  var L = hit.line;
  var plan = hit.plan;
  if (!L) return;
  if (L.status !== 'confirmado_pagado' && L.status !== 'confirmado_parcial') {
    notify('⚠ Solo líneas ya confirmadas con pago');
    return;
  }
  var planned = Number(L.monto_planificado) || 0;
  var cur = Number(L.monto_pagado) || 0;
  var raw = prompt('Nuevo monto pagado (CLP). Planificado: ' + (typeof fmt === 'function' ? fmt(planned) : planned) + ' · Actual: ' + (typeof fmt === 'function' ? fmt(cur) : cur), String(cur));
  if (raw === null) return;
  var next = pactosCxpMoneyInput(raw);
  if (next < 0) { notify('⚠ Monto inválido'); return; }
  if (next === 0) {
    pactosCxpUndoConfirmLine(lineId, false);
    return;
  }
  var delta = next - cur;
  if (delta === 0) return;
  if (delta < 0) {
    pactosCxpReverseRebate(L, -delta);
  } else {
    pactosCxpRebateBalances(L, delta);
  }
  var d = pactosCxpD();
  var pagoId = pactosCxpUid('PAG');
  d.pagos.push({
    id: pagoId,
    proveedor_id: L.proveedor_id,
    fecha_bancaria: '',
    fecha_confirmacion: pactosCxpFmtDate(pactosCxpTodayCL()),
    monto: Math.abs(delta),
    medio: '',
    comprobante: '',
    fuente: 'plan_semanal:' + plan.id,
    evidencia: 'confirmacion_diego',
    nota: (delta < 0 ? 'Ajuste − ' : 'Ajuste + ') + (L.concepto || '') + ' · línea ' + L.id,
    ajuste_delta: delta
  });
  d.aplicaciones.push({
    id: pactosCxpUid('APL'),
    pago_id: pagoId,
    cuota_id: L.cuota_id || '',
    factura_id: L.factura_id || '',
    monto_aplicado: Math.abs(delta),
    nota: 'Ajuste plan ' + plan.semana_inicio + (delta < 0 ? ' (reversa)' : ''),
    estado_aplicacion: delta < 0 ? 'ajuste_reversa' : (L.cuota_id ? 'aplicado_a_cuota' : (L.factura_id ? 'aplicado_a_factura' : 'aplicado_a_monto'))
  });
  L.monto_pagado = next;
  L.status = next < planned ? 'confirmado_parcial' : 'confirmado_pagado';
  L._pago_id = pagoId;
  pactosCxpTouch('✓ Pagado ajustado a ' + (typeof fmt === 'function' ? fmt(next) : next));
  pactosCxpRender();
}

function pactosCxpFindCuota(id) {
  return (pactosCxpD().cuotas || []).find(function(c) { return c.id === id; });
}
function pactosCxpFindFac(id) {
  return (pactosCxpD().facturas || []).find(function(f) { return f.id === id; });
}
function pactosCxpFindPacto(id) {
  return (pactosCxpD().pactos || []).find(function(p) { return p.id === id; });
}

function pactosCxpRebateBalances(line, monto) {
  var d = pactosCxpD();
  var paid = Number(monto) || 0;
  if (paid <= 0) return;

  if (line.cuota_id) {
    var c = pactosCxpFindCuota(line.cuota_id);
    if (c) {
      var sal = pactosCxpCuotaSaldo(c);
      var nuevo = Math.max(0, sal - paid);
      c.saldo_cuota = nuevo;
      if (nuevo <= 0) c.estado = 'saldada';
      else if (nuevo < (Number(c.importe) || sal)) c.estado = 'parcial';
      var pac = pactosCxpFindPacto(c.pacto_id);
      if (pac && pac.saldo_calculado != null) {
        pac.saldo_calculado = Math.max(0, (Number(pac.saldo_calculado) || 0) - paid);
        if (pac.saldo_calculado <= 0) { pac.saldo_estado = 'saldado'; pac.estado = 'saldado'; }
      }
    }
  }
  if (line.factura_id) {
    var f = pactosCxpFindFac(line.factura_id);
    if (f) {
      f.saldo = Math.max(0, (Number(f.saldo) || 0) - paid);
      if (f.saldo <= 0) { f.estado = 'saldada'; f.estado_lisa = 'Pagada'; }
      else { f.estado = 'parcial'; }
    }
  }
  if (line.pacto_id && !line.cuota_id) {
    var p = pactosCxpFindPacto(line.pacto_id);
    if (p && p.saldo_calculado != null) {
      p.saldo_calculado = Math.max(0, (Number(p.saldo_calculado) || 0) - paid);
      if (p.saldo_calculado <= 0) { p.saldo_estado = 'saldado'; p.estado = 'saldado'; }
    }
  }
}

/** Aplica pago+aplicación+rebaja a una línea. opts: { paid, mode, silent, skipAlreadyPrompt }. */
function pactosCxpApplyConfirmToLine(line, plan, opts) {
  opts = opts || {};
  if (!line || !plan) return null;
  var mode = opts.mode || 'pagado';
  var planned = Number(line.monto_planificado) || 0;
  var paid = opts.paid != null ? Number(opts.paid) : planned;
  if (mode === 'no_pagado') {
    line.status = 'confirmado_no_pagado';
    line.monto_pagado = 0;
    return { paid: 0, mode: mode };
  }
  if (paid <= 0) return null;
  if (paid >= planned) mode = 'pagado';
  else mode = 'parcial';

  var pagoId = pactosCxpUid('PAG');
  var d = pactosCxpD();
  d.pagos.push({
    id: pagoId,
    proveedor_id: line.proveedor_id,
    fecha_bancaria: '',
    fecha_confirmacion: pactosCxpFmtDate(pactosCxpTodayCL()),
    monto: paid,
    medio: '',
    comprobante: '',
    fuente: 'plan_semanal:' + plan.id,
    evidencia: 'confirmacion_diego',
    nota: line.concepto || ''
  });
  d.aplicaciones.push({
    id: pactosCxpUid('APL'),
    pago_id: pagoId,
    cuota_id: line.cuota_id || '',
    factura_id: line.factura_id || '',
    monto_aplicado: paid,
    nota: 'Plan ' + plan.semana_inicio,
    estado_aplicacion: line.cuota_id ? 'aplicado_a_cuota' : (line.factura_id ? 'aplicado_a_factura' : 'aplicado_a_monto')
  });

  pactosCxpRebateBalances(line, paid);
  line.monto_pagado = paid;
  line._pago_id = pagoId;
  line.status = (mode === 'parcial' || paid < planned) ? 'confirmado_parcial' : 'confirmado_pagado';
  return { paid: paid, mode: mode, pagoId: pagoId };
}

function pactosCxpConfirmLine(lineId, mode) {
  // mode: 'pagado' | 'parcial' | 'no_pagado'
  var plan = pactosCxpGetOrCreatePlan(_pcxWeekStart);
  var line = plan.lineas.find(function(x) { return x.id === lineId; });
  if (!line) return;
  if (line.status && line.status.indexOf('confirmado_') === 0) {
    if (!confirm('Esta línea ya está confirmada. ¿Re-confirmar? (puede duplicar pagos si no tienes cuidado)')) return;
  }

  var planned = Number(line.monto_planificado) || 0;
  var paid = 0;

  if (mode === 'no_pagado') {
    pactosCxpApplyConfirmToLine(line, plan, { mode: 'no_pagado' });
    pactosCxpTouch('Marcado no pagado');
    pactosCxpRender();
    return;
  }

  if (mode === 'parcial') {
    var raw = prompt('Monto parcial pagado (CLP). Planificado: ' + (typeof fmt === 'function' ? fmt(planned) : planned), String(Math.round(planned / 2)));
    if (raw === null) return;
    paid = pactosCxpMoneyInput(raw);
    if (paid <= 0) { if (typeof notify === 'function') notify('⚠ Monto inválido'); return; }
  } else {
    paid = planned;
  }

  var res = pactosCxpApplyConfirmToLine(line, plan, { paid: paid, mode: mode });
  if (!res) return;
  pactosCxpTouch('✓ Confirmado · pago ' + (typeof fmt === 'function' ? fmt(res.paid) : res.paid) + ' · saldos rebajados');
  pactosCxpRender();
}

/* ─── Views / navigation ─── */

function pactosCxpSetView(v) {
  _pcxView = v;
  if (v !== 'por_prov' && v !== 'ficha') _pcxProvDetailId = '';
  document.querySelectorAll('#pactos .pcx-tab').forEach(function(btn) {
    btn.classList.toggle('active', btn.getAttribute('data-pcx-view') === v);
  });
  document.querySelectorAll('#pactos .pcx-panel').forEach(function(p) {
    p.style.display = p.getAttribute('data-pcx-panel') === v ? 'block' : 'none';
  });
  pactosCxpRender();
}

function pactosCxpOpenProvDetail(provId) {
  _pcxProvDetailId = provId || '';
  _pcxView = 'por_prov';
  document.querySelectorAll('#pactos .pcx-tab').forEach(function(btn) {
    btn.classList.toggle('active', btn.getAttribute('data-pcx-view') === 'por_prov');
  });
  document.querySelectorAll('#pactos .pcx-panel').forEach(function(p) {
    p.style.display = p.getAttribute('data-pcx-panel') === 'por_prov' ? 'block' : 'none';
  });
  pactosCxpRenderPorProv();
}

function pactosCxpCloseProvDetail() {
  _pcxProvDetailId = '';
  pactosCxpRenderPorProv();
}

function pactosCxpOpenProvByAlias(alias) {
  if (!alias) {
    pactosCxpSetView('por_prov');
    return;
  }
  pactosCxpEnsureState();
  var q = String(alias).trim().toLowerCase();
  var hit = (pactosCxpD().proveedores || []).find(function(p) {
    return String(p.alias || '').toLowerCase() === q ||
      String(p.razon_social || '').toLowerCase() === q ||
      String(p.razon_social || '').toLowerCase().indexOf(q) >= 0 ||
      String(p.alias || '').toLowerCase().indexOf(q) >= 0;
  });
  if (hit) pactosCxpOpenProvDetail(hit.id);
  else pactosCxpSetView('por_prov');
}

function pactosCxpRender() {
  pactosCxpEnsureState();
  if (!_pcxWeekStart) _pcxWeekStart = pactosCxpMondayOf(pactosCxpTodayCL());
  pactosCxpRenderKpis();
  if (_pcxView === 'pagar') pactosCxpRenderPagar();
  else if (_pcxView === 'semana') pactosCxpRenderSemana();
  else if (_pcxView === 'facturas') pactosCxpRenderFacturas();
  else if (_pcxView === 'por_prov') pactosCxpRenderPorProv();
  else if (_pcxView === 'proveedores') pactosCxpRenderProveedores();
  else if (_pcxView === 'pactos') pactosCxpRenderPactos();
  else if (_pcxView === 'pagos') pactosCxpRenderPagos();
  else if (_pcxView === 'faltantes') pactosCxpRenderFaltantes();
  try { if (typeof cerebrusScheduleTableCards === 'function') cerebrusScheduleTableCards(document.getElementById('pactos')); } catch (e) {}
}

/* ─── Dashboard Pagar / Carrito (mismo planes_semanales) ─── */

function pactosCxpTogglePagadasSec() {
  _pcxShowPagadas = !_pcxShowPagadas;
  var box = document.getElementById('pcx-dash-pagadas');
  if (box) box.style.display = _pcxShowPagadas ? 'block' : 'none';
  var btn = document.getElementById('pcx-dash-toggle-pagadas');
  if (btn) btn.textContent = _pcxShowPagadas ? 'Ocultar pagadas' : 'Ver pagadas (semana)';
  if (_pcxShowPagadas) pactosCxpRenderPagar();
}

function pactosCxpToggleFacInCart(facId) {
  if (!facId) return;
  var existing = pactosCxpFindCartLineByFac(facId);
  if (existing) {
    pactosCxpCartRemoveLineSilent(existing.id);
    if (typeof notify === 'function') notify('Quitado del carrito');
  } else {
    var f = pactosCxpFindFac(facId);
    if (!f) return;
    if ((Number(f.saldo) || 0) <= 0) {
      if (typeof notify === 'function') notify('⚠ Esa factura ya no tiene saldo');
      return;
    }
    pactosCxpAddLineToPlan({
      proveedor_id: f.proveedor_id,
      origen: 'factura',
      factura_id: f.id,
      concepto: (f.tipo_documento || 'factura') + ' ' + f.folio + ' · ' + (f.vencimiento || ''),
      monto_planificado: Number(f.saldo) || 0,
      clasificacion: f.clasificacion === 'pactada' ? 'pactada' : 'corriente',
      silent: true
    });
    if (typeof notify === 'function') notify('✓ En carrito · ' + (f.folio || ''));
  }
  pactosCxpRender();
}

function pactosCxpCartRemoveItem(lineId) {
  if (pactosCxpCartRemoveLineSilent(lineId)) {
    if (typeof notify === 'function') notify('Quitado del carrito');
    pactosCxpRender();
  }
}

function pactosCxpClearCart() {
  var lines = pactosCxpCartLines();
  if (!lines.length) return;
  if (!confirm('¿Vaciar el carrito (' + lines.length + ' ítems)? Solo quita líneas programadas; no toca confirmadas.')) return;
  lines.forEach(function(L) { pactosCxpCartRemoveLineSilent(L.id); });
  pactosCxpTouch('Carrito vacío');
  pactosCxpRender();
}

function pactosCxpConfirmCartAll() {
  var plan = pactosCxpGetOrCreatePlan(_pcxWeekStart);
  var lines = pactosCxpCartLines();
  if (!lines.length) {
    if (typeof notify === 'function') notify('Carrito vacío');
    return;
  }
  var total = lines.reduce(function(s, L) { return s + (Number(L.monto_planificado) || 0); }, 0);
  var msg = '¿Confirmar pago del carrito?\n\n' +
    lines.length + ' ítems · Total ' + (typeof fmt === 'function' ? fmt(total) : total) +
    '\nSemana ' + plan.semana_inicio + ' → ' + (plan.semana_fin || '') +
    '\n\nSe crean pagos + aplicaciones y se rebajan saldos (≠ voucher bancario).';
  if (!confirm(msg)) return;
  var n = 0;
  var paidSum = 0;
  lines.forEach(function(L) {
    var res = pactosCxpApplyConfirmToLine(L, plan, { mode: 'pagado', paid: Number(L.monto_planificado) || 0 });
    if (res) { n++; paidSum += res.paid; }
  });
  _pcxShowPagadas = true;
  var box = document.getElementById('pcx-dash-pagadas');
  if (box) box.style.display = 'block';
  var btn = document.getElementById('pcx-dash-toggle-pagadas');
  if (btn) btn.textContent = 'Ocultar pagadas';
  pactosCxpTouch('✓ Carrito pagado · ' + n + ' ítems · ' + (typeof fmt === 'function' ? fmt(paidSum) : paidSum));
  pactosCxpRender();
}

function pactosCxpPdfCart() {
  var kindEl = document.getElementById('pcx-pdf-kind');
  if (kindEl) kindEl.value = 'carrito';
  pactosCxpPdfGenerate();
}

function pactosCxpRenderPagar() {
  var plan = pactosCxpGetOrCreatePlan(_pcxWeekStart);
  var pm = pactosCxpProvMap();
  var startEl = document.getElementById('pcx-dash-week-start');
  if (startEl) startEl.textContent = _pcxWeekStart;
  var endEl = document.getElementById('pcx-dash-week-end');
  if (endEl) endEl.textContent = plan.semana_fin || pactosCxpSundayOfMonday(_pcxWeekStart);
  set('pcx-cart-week-lbl', (_pcxWeekStart || '—') + ' → ' + (plan.semana_fin || pactosCxpSundayOfMonday(_pcxWeekStart)));

  var q = String((document.getElementById('pcx-dash-q') || {}).value || '').trim().toLowerCase();
  var includePactadas = !!(document.getElementById('pcx-dash-pactadas') || {}).checked;
  var cartByFac = {};
  pactosCxpCartLines().forEach(function(L) {
    if (L.factura_id) cartByFac[L.factura_id] = L;
  });

  var pending = (pactosCxpD().facturas || []).filter(function(f) {
    if ((Number(f.saldo) || 0) <= 0) return false;
    if (f.estado === 'saldada' || f.estado_lisa === 'Pagada') return false;
    if (!includePactadas && f.clasificacion === 'pactada') return false;
    if (q) {
      var p = pm[f.proveedor_id];
      var blob = [f.folio, f.rut_emisor, f.proveedor, p && p.alias, p && p.razon_social, f.tipo_documento].join(' ').toLowerCase();
      if (blob.indexOf(q) < 0) return false;
    }
    return true;
  });

  var byProv = {};
  pending.forEach(function(f) {
    var pid = f.proveedor_id || f.rut_emisor || '_sin';
    if (!byProv[pid]) byProv[pid] = { id: pid, facs: [], saldo: 0 };
    byProv[pid].facs.push(f);
    byProv[pid].saldo += Number(f.saldo) || 0;
  });

  var provIds = Object.keys(byProv).sort(function(a, b) {
    var na = (pm[a] && pm[a].alias) || byProv[a].facs[0].proveedor || a;
    var nb = (pm[b] && pm[b].alias) || byProv[b].facs[0].proveedor || b;
    return String(na).localeCompare(String(nb), 'es');
  });

  var main = document.getElementById('pcx-dash-provs');
  if (main) {
    if (!provIds.length) {
      main.innerHTML = '<div class="pcx-empty">Sin facturas pendientes' + (q ? ' para esa búsqueda' : '') + '. Importa semilla o revisa Documentos.</div>';
    } else {
      main.innerHTML = provIds.map(function(pid) {
        var group = byProv[pid];
        var p = pm[pid];
        var nom = (p && p.alias) || (group.facs[0] && group.facs[0].proveedor) || pid;
        var facs = group.facs.slice().sort(function(a, b) { return (b.saldo || 0) - (a.saldo || 0); });
        var chips = facs.map(function(f) {
          var sel = !!cartByFac[f.id];
          var pact = f.clasificacion === 'pactada';
          return '<button type="button" class="pcx-fac-chip' + (sel ? ' selected' : '') + (pact ? ' pactada' : '') +
            '" onclick="pactosCxpToggleFacInCart(\'' + esc(f.id) + '\')" title="' + esc((f.tipo_documento || 'factura') + ' ' + f.folio) + '">' +
            '<span class="pcx-chip-folio">' + esc((f.tipo_documento || 'Fac.') + ' ' + f.folio) + '</span>' +
            '<span class="pcx-chip-amt">' + fmt(f.saldo || 0) + '</span>' +
            '<span class="pcx-chip-sub">' + esc(pact ? 'Pactada' : (f.vencimiento || f.estado_lisa || 'Pendiente')) +
            (sel ? ' · en carrito' : '') + '</span></button>';
        }).join('');
        return '<section class="pcx-prov-block">' +
          '<div class="pcx-prov-block-head">' +
          '<div><div class="pcx-prov-block-name">' + esc(nom) + '</div>' +
          '<div class="pcx-prov-block-meta">' + facs.length + ' pendientes · ' + fmt(group.saldo) +
          (p && p.rut ? ' · RUT ' + esc(p.rut) : '') + '</div></div>' +
          '<button type="button" class="pcx-link-btn" onclick="pactosCxpOpenProvDetail(\'' + esc(pid) + '\')">Ficha →</button>' +
          '</div><div class="pcx-fac-chips">' + chips + '</div></section>';
      }).join('');
    }
  }

  // Cart panel
  var cart = pactosCxpCartLines();
  var cartTotal = cart.reduce(function(s, L) { return s + (Number(L.monto_planificado) || 0); }, 0);
  set('pcx-cart-grand', typeof fmt === 'function' ? fmt(cartTotal) : String(cartTotal));
  set('pcx-cart-count', cart.length + (cart.length === 1 ? ' ítem' : ' ítems'));
  var byProvCart = {};
  cart.forEach(function(L) {
    var k = L.proveedor_id || '?';
    if (!byProvCart[k]) byProvCart[k] = 0;
    byProvCart[k] += Number(L.monto_planificado) || 0;
  });
  var subEl = document.getElementById('pcx-cart-by-prov');
  if (subEl) {
    var parts = Object.keys(byProvCart).map(function(k) {
      var p = pm[k];
      return esc((p && p.alias) || k) + ': ' + fmt(byProvCart[k]);
    });
    subEl.textContent = parts.length ? ('Por proveedor · ' + parts.join(' · ')) : '';
  }
  var linesEl = document.getElementById('pcx-cart-lines');
  if (linesEl) {
    if (!cart.length) {
      linesEl.innerHTML = '<div class="pcx-empty" style="padding:12px;">Toca facturas a la izquierda para armar el pago de la semana.</div>';
    } else {
      linesEl.innerHTML = cart.map(function(L) {
        var p = pm[L.proveedor_id];
        var nom = (p && p.alias) || L.proveedor_id || '—';
        return '<div class="pcx-cart-line">' +
          '<div><strong>' + esc(nom) + '</strong><span style="font-size:11px;color:#64748b;">' + esc(L.concepto || L.origen || '') + '</span></div>' +
          '<div style="display:flex;align-items:center;gap:6px;">' +
          '<span class="pcx-cart-amt">' + fmt(L.monto_planificado) + '</span>' +
          '<button type="button" class="pcx-tap warn" style="min-height:36px;padding:6px 10px;" onclick="pactosCxpConfirmLine(\'' + esc(L.id) + '\',\'parcial\')" title="Pago parcial">◐</button>' +
          '<button type="button" class="pcx-tap danger" style="min-height:36px;padding:6px 10px;" onclick="pactosCxpCartRemoveItem(\'' + esc(L.id) + '\')">✕</button>' +
          '</div></div>';
      }).join('');
    }
  }

  // Pagadas section
  var pagBox = document.getElementById('pcx-dash-pagadas');
  if (pagBox) pagBox.style.display = _pcxShowPagadas ? 'block' : 'none';
  var pagList = document.getElementById('pcx-dash-pagadas-list');
  if (pagList && _pcxShowPagadas) {
    var paidLines = (plan.lineas || []).filter(function(L) {
      return L.status === 'confirmado_pagado' || L.status === 'confirmado_parcial';
    });
    if (!paidLines.length) {
      pagList.innerHTML = '<div class="pcx-empty">Aún no hay confirmaciones en esta semana.</div>';
    } else {
      pagList.innerHTML = paidLines.map(function(L) {
        var p = pm[L.proveedor_id];
        return '<div class="pcx-pagada-row"><div><strong>' + esc((p && p.alias) || L.proveedor_id) + '</strong> · ' +
          esc(L.concepto || '') + ' · <span class="pcx-badge">' + esc(pactosCxpLineStatusLabel(L.status)) + '</span></div>' +
          '<strong>' + fmt(L.monto_pagado || L.monto_planificado || 0) + '</strong></div>';
      }).join('');
    }
  }
}

function pactosCxpRenderKpis() {
  var d = pactosCxpD();
  var facs = d.facturas || [];
  var ab = facs.filter(function(f) { return (f.saldo || 0) > 0 && f.clasificacion !== 'pactada'; });
  var pact = (d.pactos || []).filter(function(p) { return p.estado === 'vigente' || p.estado === 'propuesta' || p.estado === 'por_conciliar'; });
  var plan = pactosCxpGetOrCreatePlan(_pcxWeekStart);
  var tot = pactosCxpPlanTotals(plan);
  set('pcx-kpi-fac-abiertas', String(ab.length) + ' folios');
  set('pcx-kpi-fac-saldo', typeof fmt === 'function' ? fmt(ab.reduce(function(s, f) { return s + (f.saldo || 0); }, 0)) : '—');
  set('pcx-kpi-conf', typeof fmt === 'function' ? fmt(tot.pagado) : '—');
  set('pcx-kpi-proy', typeof fmt === 'function' ? fmt(tot.planificado) : '—');
  set('pcx-kpi-pactos', String(pact.length));
  set('pcx-kpi-lisa-n', String(facs.length));
  var meta = d.meta || {};
  set('pcx-kpi-corte', meta.corte || '—');
  var wkLbl = document.getElementById('pcx-kpi-week-lbl');
  if (wkLbl) wkLbl.textContent = (_pcxWeekStart || '—') + ' → ' + pactosCxpSundayOfMonday(_pcxWeekStart);
}

/* ─── Semana (core) ─── */

function pactosCxpRenderSemana() {
  var plan = pactosCxpGetOrCreatePlan(_pcxWeekStart);
  var tot = pactosCxpPlanTotals(plan);
  var pm = pactosCxpProvMap();
  var startEl = document.getElementById('pcx-week-start');
  if (startEl) startEl.textContent = _pcxWeekStart;
  var endEl = document.getElementById('pcx-week-end');
  if (endEl) endEl.textContent = plan.semana_fin || pactosCxpSundayOfMonday(_pcxWeekStart);
  set('pcx-plan-total', typeof fmt === 'function' ? fmt(tot.planificado) : String(tot.planificado));
  set('pcx-plan-pagado', typeof fmt === 'function' ? fmt(tot.pagado) : String(tot.pagado));
  set('pcx-plan-pendiente', typeof fmt === 'function' ? fmt(tot.programado) : String(tot.programado));

  var list = document.getElementById('pcx-plan-lines');
  if (!list) return;

  if (!plan.lineas.length) {
    list.innerHTML = '<div class="pcx-empty">Sin líneas en esta semana. Agrega cuotas, facturas corrientes o un monto libre.</div>';
  } else {
    list.innerHTML = plan.lineas.map(function(L) {
      var prov = pm[L.proveedor_id];
      var nom = (prov && prov.alias) || L.proveedor_id || '—';
      var stClass = 'pcx-st-' + (L.status || 'programado');
      var canConfirm = L.status === 'programado' || !L.status || L.status === 'reprogramado';
      var isPaidConf = L.status === 'confirmado_pagado' || L.status === 'confirmado_parcial';
      var actions;
      if (canConfirm) {
        actions = '<div class="pcx-line-actions">' +
          '<button type="button" class="pcx-tap ok" onclick="pactosCxpConfirmLine(\'' + esc(L.id) + '\',\'pagado\')">✓ Pagado</button>' +
          '<button type="button" class="pcx-tap warn" onclick="pactosCxpConfirmLine(\'' + esc(L.id) + '\',\'parcial\')">◐ Parcial</button>' +
          '<button type="button" class="pcx-tap mute" onclick="pactosCxpConfirmLine(\'' + esc(L.id) + '\',\'no_pagado\')">✕ No</button>' +
          '<button type="button" class="pcx-tap" onclick="pactosCxpEditPlanLine(\'' + esc(L.id) + '\')">✎ Editar</button>' +
          '<button type="button" class="pcx-tap" onclick="pactosCxpReprogramLine(\'' + esc(L.id) + '\')">↗ Otra sem.</button>' +
          '<button type="button" class="pcx-tap danger" onclick="pactosCxpRemovePlanLine(\'' + esc(L.id) + '\')">🗑</button>' +
          '</div>';
      } else if (isPaidConf) {
        actions = '<div class="pcx-line-actions"><span class="pcx-badge ' + stClass + '">' + esc(pactosCxpLineStatusLabel(L.status)) +
          (L.monto_pagado ? ' · ' + fmt(L.monto_pagado) : '') + '</span>' +
          '<button type="button" class="pcx-tap warn" onclick="pactosCxpAdjustConfirmPaid(\'' + esc(L.id) + '\')">◐ Ajustar pagado</button>' +
          '<button type="button" class="pcx-tap mute" onclick="pactosCxpUndoConfirmLine(\'' + esc(L.id) + '\')">↩ Deshacer conf.</button>' +
          '<button type="button" class="pcx-tap" onclick="pactosCxpReprogramLine(\'' + esc(L.id) + '\')">↗ Otra sem.</button>' +
          '</div>';
      } else {
        actions = '<div class="pcx-line-actions"><span class="pcx-badge ' + stClass + '">' + esc(pactosCxpLineStatusLabel(L.status)) + '</span>' +
          '<button type="button" class="pcx-tap" onclick="pactosCxpEditPlanLine(\'' + esc(L.id) + '\')">✎ Editar</button>' +
          '<button type="button" class="pcx-tap" onclick="pactosCxpReprogramLine(\'' + esc(L.id) + '\')">↗ Otra sem.</button>' +
          '<button type="button" class="pcx-tap mute" onclick="pactosCxpUndoConfirmLine(\'' + esc(L.id) + '\')">↩ A plan</button>' +
          '<button type="button" class="pcx-tap danger" onclick="pactosCxpRemovePlanLine(\'' + esc(L.id) + '\')">Quitar</button></div>';
      }
      var origenTag = L.origen === 'cuota' ? 'Cuota' : (L.origen === 'factura' ? 'Folio' : 'Monto');
      var clas = L.clasificacion === 'pactada' ? ' · pactado' : (L.clasificacion === 'corriente' ? ' · corriente' : '');
      return '<article class="pcx-line-card ' + stClass + '">' +
        '<div class="pcx-line-top"><span class="pcx-line-prov">' + esc(nom) + '</span>' +
        '<span class="pcx-line-amt" onclick="pactosCxpEditPlanLine(\'' + esc(L.id) + '\')" title="Editar monto" style="cursor:pointer;">' + fmt(L.monto_planificado) + '</span></div>' +
        '<div class="pcx-line-sub">' + esc(origenTag + clas) + ' · ' + esc(L.concepto || '') + (L.nota ? ' · ' + esc(L.nota) : '') + '</div>' +
        actions + '</article>';
    }).join('');
  }

  // Legacy corte snapshot (collapsed reference)
  var conf = pactosCxpD().semana_confirmada_30nov_06dic;
  var proy = pactosCxpD().semana_proyeccion_07_13dic;
  var legacy = document.getElementById('pcx-legacy-corte');
  if (legacy) {
    function rowsHtml(lines) {
      return (lines || []).map(function(L) {
        return '<tr><td>' + esc(L.proveedor) + '</td><td>' + esc(L.detalle || '') + '</td><td style="text-align:right;">' + fmt(L.monto) + '</td></tr>';
      }).join('') || '<tr><td colspan="3">—</td></tr>';
    }
    legacy.innerHTML =
      '<details class="pcx-legacy"><summary>Foto corte semilla (solo lectura)</summary>' +
      '<p class="pcx-note">Confirmados 30/11–06/12: ' + fmt((conf && conf.total) || 0) + ' · Proyección 07–13/12: ' + fmt((proy && proy.total) || 0) + '</p>' +
      '<table class="pcx-table"><thead><tr><th>Proveedor</th><th>Detalle</th><th>Monto</th></tr></thead><tbody>' +
      rowsHtml(conf && conf.lineas) + '</tbody></table></details>';
  }
}

function pactosCxpOpenPicker(mode) {
  _pcxPickerMode = mode;
  var title = mode === 'cuota' ? 'Agregar cuota al plan' : (mode === 'factura' ? 'Agregar factura corriente' : 'Agregar monto libre');
  var body = '';
  if (mode === 'monto') {
    body = '<label class="pcx-field">Proveedor<select id="pcx-pick-prov">' + pactosCxpProvOptionsHtml() + '</select></label>' +
      '<label class="pcx-field">Concepto<input id="pcx-pick-concepto" placeholder="Abono / saldo / nota"></label>' +
      '<label class="pcx-field">Monto planificado (CLP)<input id="pcx-pick-monto" inputmode="numeric" placeholder="0"></label>' +
      '<label class="pcx-field">Pacto (opcional)<select id="pcx-pick-pacto"><option value="">—</option></select></label>';
  } else if (mode === 'cuota') {
    body = '<label class="pcx-field">Buscar<input id="pcx-pick-q" placeholder="Proveedor / pacto / fecha" oninput="pactosCxpFillPickerList()"></label>' +
      '<div id="pcx-pick-list" class="pcx-pick-list"></div>';
  } else {
    body = '<p class="pcx-note">Solo corrientes con saldo (no pactadas — evita doble conteo).</p>' +
      '<label class="pcx-field">Buscar<input id="pcx-pick-q" placeholder="Folio / proveedor / RUT" oninput="pactosCxpFillPickerList()"></label>' +
      '<div id="pcx-pick-list" class="pcx-pick-list"></div>';
  }
  pactosCxpModalOpen(title, body, function() {
    if (mode === 'monto') {
      var pid = (document.getElementById('pcx-pick-prov') || {}).value || '';
      var concepto = (document.getElementById('pcx-pick-concepto') || {}).value || '';
      var monto = pactosCxpMoneyInput((document.getElementById('pcx-pick-monto') || {}).value);
      var pactoId = (document.getElementById('pcx-pick-pacto') || {}).value || '';
      if (!pid || monto <= 0) { notify('⚠ Proveedor y monto requeridos'); return false; }
      pactosCxpAddLineToPlan({
        proveedor_id: pid,
        origen: 'monto',
        pacto_id: pactoId,
        concepto: concepto || 'Monto libre',
        monto_planificado: monto,
        clasificacion: pactoId ? 'pactada' : 'corriente'
      });
      pactosCxpRender();
      return true;
    }
    return true;
  });
  if (mode === 'monto') {
    var sel = document.getElementById('pcx-pick-prov');
    if (sel) sel.addEventListener('change', pactosCxpFillPactoOptionsForProv);
    pactosCxpFillPactoOptionsForProv();
  } else {
    pactosCxpFillPickerList();
  }
}

function pactosCxpProvOptionsHtml(selected) {
  return '<option value="">— Elegir —</option>' + (pactosCxpD().proveedores || []).slice().sort(function(a, b) {
    return String(a.alias || '').localeCompare(String(b.alias || ''), 'es');
  }).map(function(p) {
    return '<option value="' + esc(p.id) + '"' + (selected === p.id ? ' selected' : '') + '>' + esc(p.alias || p.razon_social) + '</option>';
  }).join('');
}

function pactosCxpFillPactoOptionsForProv() {
  var pid = (document.getElementById('pcx-pick-prov') || {}).value || '';
  var sel = document.getElementById('pcx-pick-pacto');
  if (!sel) return;
  var list = (pactosCxpD().pactos || []).filter(function(p) { return !pid || p.proveedor_id === pid; });
  sel.innerHTML = '<option value="">—</option>' + list.map(function(p) {
    return '<option value="' + esc(p.id) + '">' + esc(p.id) + ' · ' + esc(p.estado) + '</option>';
  }).join('');
}

function pactosCxpFillPickerList() {
  var q = String((document.getElementById('pcx-pick-q') || {}).value || '').trim().toLowerCase();
  var box = document.getElementById('pcx-pick-list');
  if (!box) return;
  var pm = pactosCxpProvMap();
  var html = '';
  if (_pcxPickerMode === 'cuota') {
    var cuotas = (pactosCxpD().cuotas || []).filter(function(c) {
      var sal = pactosCxpCuotaSaldo(c);
      if (sal <= 0 && c.estado === 'saldada') return false;
      if (!c.fecha_prevista && sal <= 0) return false;
      var pac = pactosCxpFindPacto(c.pacto_id);
      var prov = pac && pm[pac.proveedor_id];
      var blob = [c.id, c.pacto_id, c.fecha_prevista, c.numero, prov && prov.alias].join(' ').toLowerCase();
      return !q || blob.indexOf(q) >= 0;
    }).slice(0, 80);
    html = cuotas.map(function(c) {
      var pac = pactosCxpFindPacto(c.pacto_id);
      var prov = pac && pm[pac.proveedor_id];
      var sal = pactosCxpCuotaSaldo(c) || Number(c.importe) || 0;
      return '<button type="button" class="pcx-pick-item" onclick="pactosCxpPickCuota(\'' + esc(c.id) + '\')">' +
        '<strong>' + esc((prov && prov.alias) || '?') + '</strong> · cuota ' + esc(c.numero) +
        ' · ' + esc(c.fecha_prevista || 's/f') +
        '<span>' + fmt(sal) + '</span></button>';
    }).join('') || '<div class="pcx-empty">Sin cuotas con saldo</div>';
  } else {
    var facs = (pactosCxpD().facturas || []).filter(function(f) {
      if ((f.saldo || 0) <= 0) return false;
      if (f.clasificacion === 'pactada') return false; // no doble-contar
      var p = pm[f.proveedor_id];
      var blob = [f.folio, f.rut_emisor, f.proveedor, p && p.alias, f.tipo_documento].join(' ').toLowerCase();
      return !q || blob.indexOf(q) >= 0;
    }).sort(function(a, b) { return (b.saldo || 0) - (a.saldo || 0); }).slice(0, 80);
    html = facs.map(function(f) {
      var p = pm[f.proveedor_id];
      return '<button type="button" class="pcx-pick-item" onclick="pactosCxpPickFactura(\'' + esc(f.id) + '\')">' +
        '<strong>' + esc((p && p.alias) || f.proveedor || '?') + '</strong> · ' + esc(f.tipo_documento || 'factura') +
        ' ' + esc(f.folio) +
        '<span>' + fmt(f.saldo || 0) + '</span></button>';
    }).join('') || '<div class="pcx-empty">Sin facturas corrientes con saldo</div>';
  }
  box.innerHTML = html;
}

function pactosCxpPickCuota(cuotaId) {
  var c = pactosCxpFindCuota(cuotaId);
  if (!c) return;
  var pac = pactosCxpFindPacto(c.pacto_id);
  var sal = pactosCxpCuotaSaldo(c) || Number(c.importe) || 0;
  pactosCxpAddLineToPlan({
    proveedor_id: pac ? pac.proveedor_id : '',
    origen: 'cuota',
    cuota_id: c.id,
    pacto_id: c.pacto_id,
    concepto: 'Cuota ' + (c.numero || '') + ' · ' + (c.fecha_prevista || '') + ' · ' + (c.pacto_id || ''),
    monto_planificado: sal,
    clasificacion: 'pactada'
  });
  pactosCxpModalClose();
  pactosCxpRender();
}

function pactosCxpPickFactura(facId) {
  var f = pactosCxpFindFac(facId);
  if (!f) return;
  pactosCxpAddLineToPlan({
    proveedor_id: f.proveedor_id,
    origen: 'factura',
    factura_id: f.id,
    concepto: (f.tipo_documento || 'factura') + ' ' + f.folio + ' · ' + (f.vencimiento || ''),
    monto_planificado: Number(f.saldo) || 0,
    clasificacion: 'corriente'
  });
  pactosCxpModalClose();
  pactosCxpRender();
}

function pactosCxpSuggestWeekFromCuotas() {
  var start = pactosCxpParseDate(_pcxWeekStart);
  var end = pactosCxpParseDate(pactosCxpSundayOfMonday(_pcxWeekStart));
  if (!start || !end) return;
  var added = 0;
  (pactosCxpD().cuotas || []).forEach(function(c) {
    var sal = pactosCxpCuotaSaldo(c);
    if (sal <= 0) return;
    var fd = pactosCxpParseDate(c.fecha_prevista);
    if (!fd || fd < start || fd > end) return;
    var pac = pactosCxpFindPacto(c.pacto_id);
    var line = pactosCxpAddLineToPlan({
      proveedor_id: pac ? pac.proveedor_id : '',
      origen: 'cuota',
      cuota_id: c.id,
      pacto_id: c.pacto_id,
      concepto: 'Cuota ' + (c.numero || '') + ' · ' + (c.fecha_prevista || ''),
      monto_planificado: sal,
      clasificacion: 'pactada'
    });
    if (line) added++;
  });
  pactosCxpTouch(added ? ('✓ ' + added + ' cuotas sugeridas para la semana') : 'No hay cuotas con fecha en esta semana');
  pactosCxpRender();
}

/* ─── Facturas ─── */

function pactosCxpRenderFacturas() {
  var sel = document.getElementById('pcx-fac-filtro');
  if (sel) _pcxFacFilt = sel.value;
  var provSel = document.getElementById('pcx-fac-proveedor');
  if (provSel) _pcxProvFilt = provSel.value;
  var qEl = document.getElementById('pcx-fac-q');
  _pcxFacQ = qEl ? String(qEl.value || '').trim().toLowerCase() : '';
  var pm = pactosCxpProvMap();
  var all = pactosCxpD().facturas || [];
  var list = all.slice();
  if (_pcxProvFilt) list = list.filter(function(f) { return f.proveedor_id === _pcxProvFilt || f.rut_emisor === _pcxProvFilt; });
  if (_pcxFacFilt === 'corriente') list = list.filter(function(f) { return f.clasificacion !== 'pactada'; });
  else if (_pcxFacFilt === 'pactada') list = list.filter(function(f) { return f.clasificacion === 'pactada'; });
  else if (_pcxFacFilt === 'pagadas') list = list.filter(function(f) { return pactosCxpFacGrupo(f) === 'pagadas'; });
  else if (_pcxFacFilt === 'parciales') list = list.filter(function(f) { return pactosCxpFacGrupo(f) === 'parciales'; });
  else if (_pcxFacFilt === 'vencidas') list = list.filter(function(f) { return pactosCxpFacGrupo(f) === 'vencidas' || f.estado_lisa === 'Vencida'; });
  else if (_pcxFacFilt === 'no_pagadas') list = list.filter(function(f) { return (f.saldo || 0) > 0; });
  if (_pcxFacQ) {
    list = list.filter(function(f) {
      var p = pm[f.proveedor_id];
      var blob = [f.folio, f.rut_emisor, f.proveedor, p && p.alias, p && p.razon_social, f.tipo_documento, f.estado_lisa].join(' ').toLowerCase();
      return blob.indexOf(_pcxFacQ) >= 0;
    });
  }
  list.sort(function(a, b) { return (b.saldo || 0) - (a.saldo || 0); });
  var totalMatch = list.length;
  var lim = 250;
  var trunc = list.length > lim;
  if (trunc) list = list.slice(0, lim);
  var tb = document.getElementById('pcx-tbody-facturas');
  if (!tb) return;
  var sumSaldo = list.reduce(function(s, f) { return s + (f.saldo || 0); }, 0);
  tb.innerHTML = list.map(function(f) {
    var p = pm[f.proveedor_id];
    var nom = (p && p.alias) || f.proveedor || f.rut_emisor || '—';
    var tipo = f.tipo_documento || 'factura';
    var pid = f.proveedor_id || '';
    return '<tr class="pcx-row-click" onclick="pactosCxpOpenProvDetail(\'' + esc(pid) + '\')"><td>' + esc(nom) + '</td><td>' + esc(tipo) + '</td><td>' + esc(f.folio) + '</td><td>' + esc(f.rut_emisor) + '</td><td>' + esc(f.emision) + '</td><td>' + esc(f.vencimiento) + '</td><td>' + esc(pactosCxpFacEstadoLabel(f)) + '</td><td style="text-align:right;">' + fmt(f.importe || 0) + '</td><td style="text-align:right;font-weight:700;">' + fmt(f.saldo || 0) + '</td><td>' + esc(f.clasificacion || '') + '</td></tr>';
  }).join('') || '<tr><td colspan="10" style="color:var(--text-faint);">Sin facturas Lisa. Usa «Importar semilla».</td></tr>';
  set('pcx-fac-foot', (trunc ? 'Mostrando ' + lim + ' de ' + totalMatch + ' · ' : totalMatch + ' folios · ') + 'Saldo filtrado: ' + fmt(sumSaldo) + ' · Total Lisa: ' + all.length);
}

/* ─── Ficha proveedor ─── */

function pactosCxpProvStats(provId) {
  var d = pactosCxpD();
  var pactos = (d.pactos || []).filter(function(p) { return p.proveedor_id === provId; });
  var pactoIds = {};
  pactos.forEach(function(p) { pactoIds[p.id] = true; });
  var cuotas = (d.cuotas || []).filter(function(c) { return pactoIds[c.pacto_id]; });
  var pagos = (d.pagos || []).filter(function(p) { return p.proveedor_id === provId; });
  var facsSaldo = (d.facturas || []).filter(function(f) { return f.proveedor_id === provId && (f.saldo || 0) > 0; });
  var facsAll = (d.facturas || []).filter(function(f) { return f.proveedor_id === provId; });
  var facsCorriente = facsSaldo.filter(function(f) { return f.clasificacion !== 'pactada'; });
  var facsPactada = facsSaldo.filter(function(f) { return f.clasificacion === 'pactada'; });
  return { pactos: pactos, cuotas: cuotas, pagos: pagos, facsSaldo: facsSaldo, facsAll: facsAll, facsCorriente: facsCorriente, facsPactada: facsPactada };
}

function pactosCxpRenderPorProv() {
  var listWrap = document.getElementById('pcx-por-prov-list');
  var detWrap = document.getElementById('pcx-por-prov-detail');
  if (!listWrap || !detWrap) return;

  if (_pcxProvDetailId) {
    listWrap.style.display = 'none';
    detWrap.style.display = 'block';
    pactosCxpRenderProvDetail(_pcxProvDetailId);
    return;
  }
  listWrap.style.display = 'block';
  detWrap.style.display = 'none';
  var pm = pactosCxpD().proveedores || [];
  var tb = document.getElementById('pcx-tbody-por-prov');
  if (!tb) return;
  var q = String((document.getElementById('pcx-prov-q') || {}).value || '').trim().toLowerCase();
  var rows = pm.map(function(p) {
    var st = pactosCxpProvStats(p.id);
    var weight = st.pactos.length * 10 + st.pagos.length + st.facsSaldo.length;
    return { p: p, st: st, weight: weight };
  }).filter(function(r) {
    if (q) {
      var blob = [r.p.alias, r.p.razon_social, r.p.rut].join(' ').toLowerCase();
      if (blob.indexOf(q) < 0) return false;
    }
    return r.st.pactos.length || r.st.pagos.length || r.st.facsAll.length || true;
  }).sort(function(a, b) { return b.weight - a.weight || String(a.p.alias).localeCompare(String(b.p.alias), 'es'); });

  tb.innerHTML = rows.map(function(r) {
    return '<tr class="pcx-row-click" onclick="pactosCxpOpenProvDetail(\'' + esc(r.p.id) + '\')">' +
      '<td style="font-weight:700;">' + esc(r.p.alias) + '</td>' +
      '<td>' + esc(r.p.rut || '—') + '</td>' +
      '<td style="text-align:center;">' + r.st.pactos.length + '</td>' +
      '<td style="text-align:center;">' + r.st.cuotas.length + '</td>' +
      '<td style="text-align:center;">' + r.st.pagos.length + '</td>' +
      '<td style="text-align:center;">' + r.st.facsSaldo.length + '</td>' +
      '<td><button type="button" class="pcx-link-btn" onclick="event.stopPropagation();pactosCxpOpenProvDetail(\'' + esc(r.p.id) + '\')">Ficha</button></td>' +
      '</tr>';
  }).join('') || '<tr><td colspan="7" style="color:var(--text-faint);">Sin proveedores. Importa la semilla o crea uno.</td></tr>';
}

function pactosCxpRenderProvDetail(provId) {
  var pm = pactosCxpProvMap();
  var p = pm[provId];
  var head = document.getElementById('pcx-prov-detail-head');
  if (head) {
    head.textContent = p
      ? ((p.alias || '') + ' · ' + (p.razon_social || '') + ' · RUT ' + (p.rut || '—'))
      : ('Proveedor ' + provId);
  }
  var st = pactosCxpProvStats(provId);
  var d = pactosCxpD();
  var apps = d.aplicaciones || [];

  var editBox = document.getElementById('pcx-prov-edit-box');
  if (editBox && p) {
    editBox.innerHTML =
      '<div class="pcx-ficha-actions">' +
      '<button type="button" class="pcx-tap" onclick="pactosCxpEditProveedor(\'' + esc(provId) + '\')">✎ Editar datos</button>' +
      '<button type="button" class="pcx-tap" onclick="pactosCxpEditDocumento(\'' + esc(provId) + '\',null)">+ Documento</button>' +
      '<button type="button" class="pcx-tap" onclick="pactosCxpEditPacto(\'' + esc(provId) + '\',null)">+ Pacto</button>' +
      '<button type="button" class="pcx-tap ok" onclick="pactosCxpSetView(\'pagar\')">🛒 Ir al carrito</button>' +
      '<button type="button" class="pcx-tap danger" onclick="pactosCxpDeleteProveedor(\'' + esc(provId) + '\')">Eliminar</button>' +
      '</div>' +
      '<div class="pcx-ficha-meta">' +
      '<div><b>Alias</b> ' + esc(p.alias || '—') + '</div>' +
      '<div><b>Razón</b> ' + esc(p.razon_social || '—') + '</div>' +
      '<div><b>RUT</b> ' + esc(p.rut || '—') + (p.rut_verificado ? ' ✓' : '') + '</div>' +
      '<div><b>Notas</b> ' + esc(p.notas || '—') + '</div>' +
      '<div class="pcx-note">Corriente abiertas: ' + st.facsCorriente.length + ' · Pactadas c/ saldo: ' + st.facsPactada.length + ' (no sumar ambas en el mismo plan). Usa «+ Carrito» en cada folio o el dashboard global.</div>' +
      '</div>';
  }

  var tbP = document.getElementById('pcx-det-pactos');
  if (tbP) {
    tbP.innerHTML = st.pactos.map(function(pa) {
      var saldoTxt = pa.saldo_estado === 'desconocido' ? 'Desconocido' : (pa.saldo_calculado != null ? fmt(pa.saldo_calculado) : (pa.saldo_inicial_pactado != null ? fmt(pa.saldo_inicial_pactado) : '—'));
      return '<tr><td>' + esc(pa.id) + ' · v' + esc(pa.version) + '</td><td>' + esc(pa.estado) + '</td><td>' + saldoTxt + '</td><td style="font-size:10px;">' + esc(pa.condiciones || '') +
        '</td><td><button type="button" class="pcx-link-btn" onclick="pactosCxpEditPacto(\'' + esc(provId) + '\',\'' + esc(pa.id) + '\')">Editar</button> ' +
        '<button type="button" class="pcx-link-btn" onclick="pactosCxpEditCuota(\'' + esc(pa.id) + '\',null)">+ Cuota</button></td></tr>';
    }).join('') || '<tr><td colspan="5" style="color:var(--text-faint);">Sin pactos</td></tr>';
  }

  var tbC = document.getElementById('pcx-det-cuotas');
  if (tbC) {
    var cuotas = st.cuotas.slice().sort(function(a, b) {
      return String(a.fecha_prevista || '').localeCompare(String(b.fecha_prevista || '')) || (Number(a.numero) || 0) - (Number(b.numero) || 0);
    });
    tbC.innerHTML = cuotas.map(function(c) {
      var sal = pactosCxpCuotaSaldo(c);
      return '<tr><td>' + esc(c.pacto_id) + '</td><td style="text-align:center;">' + esc(c.numero) + '</td><td>' + esc(c.fecha_prevista || '—') +
        '</td><td style="text-align:right;">' + fmt(c.importe || 0) + '</td><td style="text-align:right;font-weight:700;">' + fmt(sal) +
        '</td><td>' + esc(c.estado) + '</td><td><button type="button" class="pcx-link-btn" onclick="pactosCxpEditCuota(\'' + esc(c.pacto_id) + '\',\'' + esc(c.id) + '\')">✎</button> ' +
        '<button type="button" class="pcx-link-btn" onclick="pactosCxpDeleteCuota(\'' + esc(c.id) + '\')">🗑</button></td></tr>';
    }).join('') || '<tr><td colspan="7" style="color:var(--text-faint);">Sin cuotas</td></tr>';
  }

  var tbF = document.getElementById('pcx-det-facs');
  if (tbF) {
    var facs = st.facsAll.slice().sort(function(a, b) { return (b.saldo || 0) - (a.saldo || 0); });
    var lim = 120;
    var trunc = facs.length > lim;
    if (trunc) facs = facs.slice(0, lim);
    tbF.innerHTML = facs.map(function(f) {
      var inCart = !!pactosCxpFindCartLineByFac(f.id);
      var cartBtn = (Number(f.saldo) || 0) > 0
        ? (' <button type="button" class="pcx-link-btn" onclick="pactosCxpToggleFacInCart(\'' + esc(f.id) + '\')">' +
          (inCart ? '✕ Carrito' : '+ Carrito') + '</button>')
        : '';
      return '<tr' + (inCart ? ' style="background:rgba(15,118,110,.06);"' : '') + '><td>' + esc(f.tipo_documento || 'factura') + '</td><td>' + esc(f.folio) + '</td><td>' + esc(f.emision) + '</td><td>' + esc(f.vencimiento) +
        '</td><td>' + esc(pactosCxpFacEstadoLabel(f)) + '</td><td style="text-align:right;">' + fmt(f.importe || 0) +
        '</td><td style="text-align:right;font-weight:700;">' + fmt(f.saldo || 0) + '</td><td>' + esc(f.clasificacion || '') +
        '</td><td><button type="button" class="pcx-link-btn" onclick="pactosCxpEditDocumento(\'' + esc(provId) + '\',\'' + esc(f.id) + '\')">✎</button>' + cartBtn + '</td></tr>';
    }).join('') || '<tr><td colspan="9" style="color:var(--text-faint);">Sin documentos</td></tr>';
    if (trunc) {
      tbF.innerHTML += '<tr><td colspan="9" style="font-size:10px;color:#64748b;">Mostrando ' + lim + ' de ' + st.facsAll.length + '</td></tr>';
    }
  }

  var tbG = document.getElementById('pcx-det-pagos');
  if (tbG) {
    var pagos = st.pagos.slice().sort(function(a, b) {
      return String(b.fecha_confirmacion || '').localeCompare(String(a.fecha_confirmacion || ''));
    });
    tbG.innerHTML = pagos.map(function(pg) {
      var nApp = apps.filter(function(a) { return a.pago_id === pg.id; }).length;
      return '<tr><td>' + esc(pg.id) + '</td><td>' + esc(pg.fecha_confirmacion || '—') + '</td><td>' + esc(pg.fecha_bancaria || '—') +
        '</td><td style="text-align:right;font-weight:700;">' + fmt(pg.monto || 0) + '</td><td>' + esc(pg.evidencia || '') +
        '</td><td style="text-align:center;">' + nApp + '</td></tr>';
    }).join('') || '<tr><td colspan="6" style="color:var(--text-faint);">Sin pagos registrados</td></tr>';
  }
}

/* ─── CRUD proveedores / docs / pactos / cuotas ─── */

function pactosCxpModalOpen(title, bodyHtml, onOk) {
  var m = document.getElementById('pcxEditModal');
  if (!m) return;
  set('pcx-edit-title', title || 'Editar');
  var body = document.getElementById('pcx-edit-body');
  if (body) body.innerHTML = bodyHtml || '';
  _pcxEditCtx = { onOk: onOk };
  m.classList.add('open');
}

function pactosCxpModalClose() {
  var m = document.getElementById('pcxEditModal');
  if (m) m.classList.remove('open');
  _pcxEditCtx = null;
}

function pactosCxpModalCloseBg(e) {
  if (e.target === document.getElementById('pcxEditModal')) pactosCxpModalClose();
}

function pactosCxpModalOk() {
  if (_pcxEditCtx && typeof _pcxEditCtx.onOk === 'function') {
    var ok = _pcxEditCtx.onOk();
    if (ok === false) return;
  }
  pactosCxpModalClose();
}

function pactosCxpEditProveedor(provId) {
  var p = provId ? pactosCxpProvMap()[provId] : null;
  var isNew = !p;
  pactosCxpModalOpen(isNew ? 'Nuevo proveedor' : 'Editar proveedor',
    '<label class="pcx-field">Alias<input id="pcx-e-alias" value="' + esc(p && p.alias || '') + '"></label>' +
    '<label class="pcx-field">Razón social<input id="pcx-e-razon" value="' + esc(p && p.razon_social || '') + '"></label>' +
    '<label class="pcx-field">RUT<input id="pcx-e-rut" value="' + esc(p && p.rut || '') + '"></label>' +
    '<label class="pcx-field">Notas<input id="pcx-e-notas" value="' + esc(p && p.notas || '') + '"></label>',
    function() {
      var alias = String((document.getElementById('pcx-e-alias') || {}).value || '').trim();
      var razon = String((document.getElementById('pcx-e-razon') || {}).value || '').trim();
      var rut = String((document.getElementById('pcx-e-rut') || {}).value || '').trim();
      var notas = String((document.getElementById('pcx-e-notas') || {}).value || '').trim();
      if (!alias) { notify('⚠ Alias requerido'); return false; }
      if (isNew) {
        var id = pactosCxpUid('PRV');
        pactosCxpD().proveedores.push({
          id: id, alias: alias, razon_social: razon || alias, rut: rut,
          rut_key: pactosCxpRutKey(rut), rut_verificado: !!rut, notas: notas
        });
        pactosCxpTouch('✓ Proveedor creado');
        pactosCxpOpenProvDetail(id);
      } else {
        p.alias = alias; p.razon_social = razon || alias; p.rut = rut;
        p.rut_key = pactosCxpRutKey(rut); p.notas = notas;
        pactosCxpTouch('✓ Proveedor actualizado');
        pactosCxpRender();
      }
      return true;
    });
}

function pactosCxpDeleteProveedor(provId) {
  if (!confirm('¿Eliminar proveedor y dejar huérfanos sus pactos/facturas? Mejor editar. Continuar?')) return;
  var d = pactosCxpD();
  d.proveedores = d.proveedores.filter(function(p) { return p.id !== provId; });
  _pcxProvDetailId = '';
  pactosCxpTouch('Proveedor eliminado');
  pactosCxpRender();
}

function pactosCxpEditDocumento(provId, facId) {
  var p = pactosCxpProvMap()[provId];
  var f = facId ? pactosCxpFindFac(facId) : null;
  var isNew = !f;
  pactosCxpModalOpen(isNew ? 'Nuevo documento' : 'Editar documento',
    '<label class="pcx-field">Tipo<select id="pcx-e-tipo"><option value="factura"' + (!f || f.tipo_documento === 'factura' ? ' selected' : '') + '>Factura</option>' +
    '<option value="guia"' + (f && f.tipo_documento === 'guia' ? ' selected' : '') + '>Guía</option>' +
    '<option value="nota_credito"' + (f && f.tipo_documento === 'nota_credito' ? ' selected' : '') + '>Nota de crédito</option></select></label>' +
    '<label class="pcx-field">Folio<input id="pcx-e-folio" value="' + esc(f && f.folio || '') + '"></label>' +
    '<label class="pcx-field">RUT emisor<input id="pcx-e-rut" value="' + esc(f && f.rut_emisor || (p && p.rut) || '') + '"></label>' +
    '<label class="pcx-field">Emisión (DD/MM/AAAA)<input id="pcx-e-emi" value="' + esc(f && f.emision || '') + '"></label>' +
    '<label class="pcx-field">Vencimiento<input id="pcx-e-venc" value="' + esc(f && f.vencimiento || '') + '"></label>' +
    '<label class="pcx-field">Importe<input id="pcx-e-imp" inputmode="numeric" value="' + esc(f ? String(f.importe || 0) : '') + '"></label>' +
    '<label class="pcx-field">Saldo<input id="pcx-e-sal" inputmode="numeric" value="' + esc(f ? String(f.saldo || 0) : '') + '"></label>' +
    '<label class="pcx-field">Clasificación<select id="pcx-e-clas"><option value="corriente"' + (!f || f.clasificacion !== 'pactada' ? ' selected' : '') + '>Corriente</option>' +
    '<option value="pactada"' + (f && f.clasificacion === 'pactada' ? ' selected' : '') + '>Pactada</option></select></label>',
    function() {
      var tipo = (document.getElementById('pcx-e-tipo') || {}).value || 'factura';
      var folio = String((document.getElementById('pcx-e-folio') || {}).value || '').trim();
      var rut = String((document.getElementById('pcx-e-rut') || {}).value || '').trim();
      var emi = String((document.getElementById('pcx-e-emi') || {}).value || '').trim();
      var venc = String((document.getElementById('pcx-e-venc') || {}).value || '').trim();
      var imp = pactosCxpMoneyInput((document.getElementById('pcx-e-imp') || {}).value);
      var sal = pactosCxpMoneyInput((document.getElementById('pcx-e-sal') || {}).value);
      var clas = (document.getElementById('pcx-e-clas') || {}).value || 'corriente';
      if (!folio) { notify('⚠ Folio requerido'); return false; }
      var clave = pactosCxpDocClave(rut, tipo, folio);
      var clash = (pactosCxpD().facturas || []).find(function(x) {
        return x.clave === clave && (!f || x.id !== f.id);
      });
      if (clash) { notify('⚠ Ya existe RUT+tipo+folio'); return false; }
      if (isNew) {
        pactosCxpD().facturas.push({
          id: pactosCxpUid('FAC'),
          proveedor_id: provId,
          proveedor: (p && p.alias) || '',
          rut_emisor: rut,
          tipo_documento: tipo,
          folio: folio,
          emision: emi,
          vencimiento: venc,
          importe: imp,
          saldo: sal || imp,
          estado: sal === 0 ? 'saldada' : 'no_pagada',
          estado_lisa: '',
          clasificacion: clas,
          fuente: 'manual',
          clave: clave
        });
        pactosCxpTouch('✓ Documento creado');
      } else {
        f.tipo_documento = tipo; f.folio = folio; f.rut_emisor = rut;
        f.emision = emi; f.vencimiento = venc; f.importe = imp; f.saldo = sal;
        f.clasificacion = clas; f.clave = clave;
        if (sal <= 0) f.estado = 'saldada';
        else if (sal < imp) f.estado = 'parcial';
        else f.estado = 'no_pagada';
        pactosCxpTouch('✓ Documento actualizado');
      }
      pactosCxpRender();
      return true;
    });
}

function pactosCxpEditPacto(provId, pactoId) {
  var pa = pactoId ? pactosCxpFindPacto(pactoId) : null;
  var isNew = !pa;
  pactosCxpModalOpen(isNew ? 'Nuevo pacto' : 'Editar pacto',
    '<label class="pcx-field">Estado<select id="pcx-e-est">' +
    ['vigente', 'propuesta', 'por_conciliar', 'saldado', 'historico'].map(function(s) {
      return '<option value="' + s + '"' + ((pa && pa.estado === s) || (!pa && s === 'vigente') ? ' selected' : '') + '>' + s + '</option>';
    }).join('') + '</select></label>' +
    '<label class="pcx-field">Saldo pactado / calculado<input id="pcx-e-sal" inputmode="numeric" value="' + esc(pa && pa.saldo_calculado != null ? String(pa.saldo_calculado) : (pa && pa.saldo_inicial_pactado != null ? String(pa.saldo_inicial_pactado) : '')) + '"></label>' +
    '<label class="pcx-field">Condiciones<textarea id="pcx-e-cond" rows="3">' + esc(pa && pa.condiciones || '') + '</textarea></label>' +
    '<label class="pcx-field">Notas<input id="pcx-e-notas" value="' + esc(pa && pa.notas || '') + '"></label>' +
    '<p class="pcx-note">El pacto puede agrupar montos y/o folios vía cuotas y clasificación «pactada» en documentos.</p>',
    function() {
      var est = (document.getElementById('pcx-e-est') || {}).value || 'vigente';
      var sal = pactosCxpMoneyInput((document.getElementById('pcx-e-sal') || {}).value);
      var cond = String((document.getElementById('pcx-e-cond') || {}).value || '').trim();
      var notas = String((document.getElementById('pcx-e-notas') || {}).value || '').trim();
      if (isNew) {
        var id = pactosCxpUid('PAC');
        pactosCxpD().pactos.push({
          id: id,
          proveedor_id: provId,
          version: 1,
          reemplaza: '',
          fecha: pactosCxpFmtDate(pactosCxpTodayCL()),
          estado: est,
          saldo_inicial_pactado: sal || null,
          saldo_inicial_conocido: sal > 0,
          saldo_calculado: sal || 0,
          saldo_estado: sal > 0 ? 'referencia' : 'desconocido',
          condiciones: cond,
          fuente: 'manual',
          tipo_calendario: 'manual',
          notas: notas,
          documentos_ids: []
        });
        pactosCxpTouch('✓ Pacto creado');
      } else {
        pa.estado = est;
        pa.saldo_calculado = sal;
        pa.saldo_inicial_pactado = sal;
        pa.condiciones = cond;
        pa.notas = notas;
        pactosCxpTouch('✓ Pacto actualizado');
      }
      pactosCxpRender();
      return true;
    });
}

function pactosCxpEditCuota(pactoId, cuotaId) {
  var c = cuotaId ? pactosCxpFindCuota(cuotaId) : null;
  var isNew = !c;
  pactosCxpModalOpen(isNew ? 'Nueva cuota' : 'Editar cuota',
    '<label class="pcx-field">Número<input id="pcx-e-num" value="' + esc(c && c.numero != null ? String(c.numero) : '') + '"></label>' +
    '<label class="pcx-field">Fecha prevista (DD/MM/AAAA)<input id="pcx-e-fec" value="' + esc(c && c.fecha_prevista || '') + '"></label>' +
    '<label class="pcx-field">Importe<input id="pcx-e-imp" inputmode="numeric" value="' + esc(c && c.importe != null ? String(c.importe) : '') + '"></label>' +
    '<label class="pcx-field">Saldo cuota<input id="pcx-e-sal" inputmode="numeric" value="' + esc(c && c.saldo_cuota != null ? String(c.saldo_cuota) : (c && c.importe != null ? String(c.importe) : '')) + '"></label>' +
    '<label class="pcx-field">Estado<select id="pcx-e-est">' +
    ['pendiente', 'parcial', 'saldada', 'por_definir'].map(function(s) {
      return '<option value="' + s + '"' + ((c && c.estado === s) || (!c && s === 'pendiente') ? ' selected' : '') + '>' + s + '</option>';
    }).join('') + '</select></label>',
    function() {
      var num = String((document.getElementById('pcx-e-num') || {}).value || '').trim();
      var fec = String((document.getElementById('pcx-e-fec') || {}).value || '').trim();
      var imp = pactosCxpMoneyInput((document.getElementById('pcx-e-imp') || {}).value);
      var sal = pactosCxpMoneyInput((document.getElementById('pcx-e-sal') || {}).value);
      var est = (document.getElementById('pcx-e-est') || {}).value || 'pendiente';
      if (isNew) {
        pactosCxpD().cuotas.push({
          id: pactosCxpUid('CUO'),
          pacto_id: pactoId,
          numero: num || String((pactosCxpD().cuotas.filter(function(x) { return x.pacto_id === pactoId; }).length) + 1),
          fecha_prevista: fec,
          importe: imp,
          saldo_cuota: sal || imp,
          estado: est,
          excel_id: ''
        });
        pactosCxpTouch('✓ Cuota creada');
      } else {
        c.numero = num; c.fecha_prevista = fec; c.importe = imp; c.saldo_cuota = sal; c.estado = est;
        pactosCxpTouch('✓ Cuota actualizada');
      }
      pactosCxpRender();
      return true;
    });
}

function pactosCxpDeleteCuota(cuotaId) {
  if (!confirm('¿Eliminar esta cuota?')) return;
  var d = pactosCxpD();
  d.cuotas = d.cuotas.filter(function(c) { return c.id !== cuotaId; });
  pactosCxpTouch('Cuota eliminada');
  pactosCxpRender();
}

function pactosCxpRenderProveedores() {
  var pm = pactosCxpD().proveedores || [];
  var tb = document.getElementById('pcx-tbody-prov');
  if (!tb) return;
  tb.innerHTML = pm.map(function(p) {
    return '<tr class="pcx-row-click" onclick="pactosCxpOpenProvDetail(\'' + esc(p.id) + '\')"><td style="font-weight:700;">' + esc(p.alias) + '</td><td>' + esc(p.razon_social) + '</td><td>' + esc(p.rut || '—') + '</td><td style="text-align:center;">' + (p.rut_verificado ? '✓' : '—') + '</td><td style="font-size:10px;color:var(--text-muted);">' + esc(p.notas || '') + '</td><td><button type="button" class="pcx-link-btn" onclick="event.stopPropagation();pactosCxpOpenProvDetail(\'' + esc(p.id) + '\')">Ficha</button></td></tr>';
  }).join('') || '<tr><td colspan="6">—</td></tr>';
  pactosCxpFillProvSelect();
}

function pactosCxpRenderPactos() {
  var pm = pactosCxpProvMap();
  var cuotas = pactosCxpD().cuotas || [];
  var tb = document.getElementById('pcx-tbody-pactos');
  if (!tb) return;
  tb.innerHTML = (pactosCxpD().pactos || []).map(function(p) {
    var prov = pm[p.proveedor_id];
    var nCuotas = cuotas.filter(function(c) { return c.pacto_id === p.id; }).length;
    var saldoTxt = p.saldo_estado === 'desconocido' ? 'Desconocido' : (p.saldo_calculado != null ? fmt(p.saldo_calculado) : (p.saldo_inicial_pactado != null ? fmt(p.saldo_inicial_pactado) : '—'));
    return '<tr class="pcx-row-click" onclick="pactosCxpOpenProvDetail(\'' + esc(p.proveedor_id) + '\')"><td>' + esc((prov && prov.alias) || p.proveedor_id) + '</td><td>v' + esc(p.version) + ' · ' + esc(p.id) + '</td><td>' + esc(p.estado) + '</td><td>' + saldoTxt + '</td><td style="text-align:center;">' + nCuotas + '</td><td style="font-size:10px;">' + esc((p.condiciones || '').slice(0, 120)) + '</td></tr>';
  }).join('') || '<tr><td colspan="6">—</td></tr>';
}

function pactosCxpRenderPagos() {
  var pm = pactosCxpProvMap();
  var list = (pactosCxpD().pagos || []).slice().sort(function(a, b) {
    return String(b.fecha_confirmacion || '').localeCompare(String(a.fecha_confirmacion || ''));
  });
  var lim = 150;
  var trunc = list.length > lim;
  if (trunc) list = list.slice(0, lim);
  var tb = document.getElementById('pcx-tbody-pagos');
  if (!tb) return;
  tb.innerHTML = list.map(function(p) {
    var prov = pm[p.proveedor_id];
    return '<tr class="pcx-row-click" onclick="pactosCxpOpenProvDetail(\'' + esc(p.proveedor_id) + '\')"><td>' + esc(p.id) + '</td><td>' + esc((prov && prov.alias) || p.proveedor_id) + '</td><td>' + esc(p.fecha_confirmacion || '—') + '</td><td>' + esc(p.fecha_bancaria || '—') + '</td><td style="text-align:right;font-weight:700;">' + fmt(p.monto || 0) + '</td><td>' + esc(p.evidencia || '') + '</td><td style="font-size:10px;">' + esc((p.fuente || '').slice(0, 80)) + '</td></tr>';
  }).join('') || '<tr><td colspan="7">—</td></tr>';
  set('pcx-pagos-foot', trunc ? 'Mostrando ' + lim + ' pagos recientes' : (list.length + ' pagos'));
}

function pactosCxpRenderFaltantes() {
  var tb = document.getElementById('pcx-tbody-faltantes');
  if (!tb) return;
  tb.innerHTML = (pactosCxpD().faltantes || []).map(function(f) {
    return '<tr><td style="font-weight:700;">' + esc(f.tema) + '</td><td>' + esc(f.detalle) + '</td><td style="font-size:10px;color:#0f766e;">' + esc(f.respaldo_que_resuelve) + '</td></tr>';
  }).join('') || '<tr><td colspan="3">Sin pendientes documentados</td></tr>';
}

function pactosCxpFillProvSelect() {
  var sels = [document.getElementById('pcx-fac-proveedor'), document.getElementById('pcx-pdf-proveedor')];
  var pm = pactosCxpD().proveedores || [];
  sels.forEach(function(sel) {
    if (!sel) return;
    var cur = sel.value;
    var first = sel.id === 'pcx-pdf-proveedor' ? '<option value="">—</option>' : '<option value="">Todos los proveedores</option>';
    sel.innerHTML = first + pm.map(function(p) {
      return '<option value="' + esc(p.id) + '">' + esc(p.alias) + '</option>';
    }).join('');
    if (cur) sel.value = cur;
  });
}

/* ─── PDF ─── */

function pactosCxpPdfOpen() {
  pactosCxpFillProvSelect();
  var m = document.getElementById('pcxPdfModal');
  if (m) m.classList.add('open');
}

function pactosCxpPdfClose() {
  var m = document.getElementById('pcxPdfModal');
  if (m) m.classList.remove('open');
}

function pactosCxpPdfCloseBg(e) {
  if (e.target === document.getElementById('pcxPdfModal')) pactosCxpPdfClose();
}

function pactosCxpPdfGenerate() {
  var kindEl = document.getElementById('pcx-pdf-kind');
  var kind = kindEl ? kindEl.value : 'carrito';
  var provEl = document.getElementById('pcx-pdf-proveedor');
  var provId = provEl ? provEl.value : '';
  var d = pactosCxpD();
  var ts = new Date().toLocaleString('es-CL', { dateStyle: 'long', timeStyle: 'short' });
  var html = '';
  if (kind === 'carrito') html = pactosCxpPdfCarritoHtml(d, ts);
  else if (kind === 'resultado_semana') html = pactosCxpPdfResultadoSemanaHtml(d, ts);
  else if (kind === 'semana') html = pactosCxpPdfSemanaLegacyHtml(d, ts);
  else if (kind === 'facturas' || kind === 'por_estado') html = pactosCxpPdfFacturasHtml(d, ts, provId);
  else if (kind === 'proveedor') html = pactosCxpPdfProveedorHtml(d, ts, provId);
  else html = pactosCxpPdfPlanSemanaHtml(d, ts);
  var area = document.getElementById('pdf-print-area');
  if (!area) return;
  area.innerHTML = html;
  area.style.display = 'block';
  pactosCxpPdfClose();
  setTimeout(function() {
    window.print();
    setTimeout(function() {
      area.style.display = 'none';
      area.innerHTML = '';
    }, 800);
  }, 200);
  if (typeof notify === 'function') notify('🖨 Informe Pactos/CxP → imprimir / PDF');
}

function pactosCxpPdfCarritoHtml(d, ts) {
  var plan = pactosCxpGetOrCreatePlan(_pcxWeekStart);
  var pm = pactosCxpProvMap();
  var cart = pactosCxpCartLines();
  var paid = (plan.lineas || []).filter(function(L) {
    return L.status === 'confirmado_pagado' || L.status === 'confirmado_parcial';
  });
  var cartTotal = cart.reduce(function(s, L) { return s + (Number(L.monto_planificado) || 0); }, 0);
  var paidTotal = paid.reduce(function(s, L) { return s + (Number(L.monto_pagado) || Number(L.monto_planificado) || 0); }, 0);
  var cartRows = cart.map(function(L) {
    var prov = pm[L.proveedor_id];
    return '<tr><td>' + esc((prov && prov.alias) || L.proveedor_id) + '</td><td>' + esc(L.concepto || '') +
      '</td><td>' + esc(L.origen || '') + '</td><td style="text-align:right;">' + fmt(L.monto_planificado) + '</td></tr>';
  }).join('') || '<tr><td colspan="4">Carrito vacío</td></tr>';
  var paidRows = paid.map(function(L) {
    var prov = pm[L.proveedor_id];
    return '<tr><td>' + esc((prov && prov.alias) || L.proveedor_id) + '</td><td>' + esc(L.concepto || '') +
      '</td><td style="text-align:right;">' + fmt(L.monto_pagado || 0) +
      '</td><td>' + esc(pactosCxpLineStatusLabel(L.status)) + '</td></tr>';
  }).join('') || '<tr><td colspan="4">Sin confirmaciones aún</td></tr>';
  return '<div class="print-page"><div class="print-header"><div class="print-title">Lista de pago / Carrito Pactos CxP</div>' +
    '<div class="print-sub">Semana ' + esc(plan.semana_inicio) + ' → ' + esc(plan.semana_fin) + ' · ' + esc(ts) +
    ' · Carrito ' + fmt(cartTotal) + ' · Ya confirmado ' + fmt(paidTotal) + '</div></div>' +
    '<div class="print-sec"><div class="print-sec-title">Pendiente de confirmar (carrito) · ' + cart.length + ' ítems · ' + fmt(cartTotal) + '</div>' +
    '<table class="print-table"><thead><tr><th>Proveedor</th><th>Concepto / folio</th><th>Origen</th><th>Monto</th></tr></thead><tbody>' +
    cartRows + '</tbody></table></div>' +
    '<div class="print-sec"><div class="print-sec-title">Confirmado esta semana · ' + paid.length + ' · ' + fmt(paidTotal) + '</div>' +
    '<table class="print-table"><thead><tr><th>Proveedor</th><th>Concepto</th><th>Pagado</th><th>Status</th></tr></thead><tbody>' +
    paidRows + '</tbody></table></div>' +
    '<p style="font-size:10px;color:#64748b;">Confirmación Diego ≠ comprobante bancario. El carrito usa el mismo plan semanal (planes_semanales).</p></div>';
}

function pactosCxpPdfPlanSemanaHtml(d, ts) {
  var plan = pactosCxpGetOrCreatePlan(_pcxWeekStart);
  var tot = pactosCxpPlanTotals(plan);
  var pm = pactosCxpProvMap();
  var rows = (plan.lineas || []).map(function(L) {
    var prov = pm[L.proveedor_id];
    return '<tr><td>' + esc((prov && prov.alias) || L.proveedor_id) + '</td><td>' + esc(L.concepto || '') +
      '</td><td>' + esc(L.origen) + '</td><td style="text-align:right;">' + fmt(L.monto_planificado) +
      '</td><td>' + esc(pactosCxpLineStatusLabel(L.status)) + '</td></tr>';
  }).join('');
  return '<div class="print-page"><div class="print-header"><div class="print-title">Plan semanal Pactos/CxP (simulación)</div>' +
    '<div class="print-sub">Semana ' + esc(plan.semana_inicio) + ' → ' + esc(plan.semana_fin) + ' · ' + esc(ts) +
    ' · Carga planificada ' + fmt(tot.planificado) + '</div></div>' +
    '<div class="print-sec"><div class="print-sec-title">Líneas del plan</div>' +
    '<table class="print-table"><thead><tr><th>Proveedor</th><th>Concepto</th><th>Origen</th><th>Planificado</th><th>Status</th></tr></thead><tbody>' +
    rows + '</tbody></table></div>' +
    '<p style="font-size:10px;color:#64748b;">Confirmación Diego ≠ comprobante bancario. Totales: planificado ' + fmt(tot.planificado) +
    ' · ya pagado ' + fmt(tot.pagado) + ' · aún programado ' + fmt(tot.programado) + '</p></div>';
}

function pactosCxpPdfResultadoSemanaHtml(d, ts) {
  var plan = pactosCxpGetOrCreatePlan(_pcxWeekStart);
  var tot = pactosCxpPlanTotals(plan);
  var pm = pactosCxpProvMap();
  var rows = (plan.lineas || []).map(function(L) {
    var prov = pm[L.proveedor_id];
    return '<tr><td>' + esc((prov && prov.alias) || L.proveedor_id) + '</td><td>' + esc(L.concepto || '') +
      '</td><td style="text-align:right;">' + fmt(L.monto_planificado) +
      '</td><td style="text-align:right;">' + fmt(L.monto_pagado || 0) +
      '</td><td>' + esc(pactosCxpLineStatusLabel(L.status)) + '</td></tr>';
  }).join('');
  return '<div class="print-page"><div class="print-header"><div class="print-title">Resultado semanal Pactos/CxP</div>' +
    '<div class="print-sub">Semana ' + esc(plan.semana_inicio) + ' → ' + esc(plan.semana_fin) + ' · ' + esc(ts) +
    ' · Confirmado pagado ' + fmt(tot.pagado) + '</div></div>' +
    '<div class="print-sec"><div class="print-sec-title">Plan vs confirmado</div>' +
    '<table class="print-table"><thead><tr><th>Proveedor</th><th>Concepto</th><th>Planificado</th><th>Pagado</th><th>Status</th></tr></thead><tbody>' +
    rows + '</tbody></table></div></div>';
}

function pactosCxpPdfSemanaLegacyHtml(d, ts) {
  var conf = d.semana_confirmada_30nov_06dic || {};
  var proy = d.semana_proyeccion_07_13dic || {};
  function sec(title, lines, total, nota) {
    var rows = (lines || []).map(function(L) {
      return '<tr><td>' + esc(L.proveedor) + '</td><td>' + esc(L.detalle || '') + '</td><td style="text-align:right;">' + fmt(L.monto) + '</td></tr>';
    }).join('');
    return '<div class="print-sec"><div class="print-sec-title">' + esc(title) + ' · ' + fmt(total || 0) + '</div>' +
      (nota ? '<p style="font-size:10px;color:#64748b;">' + esc(nota) + '</p>' : '') +
      '<table class="print-table"><thead><tr><th>Proveedor</th><th>Detalle</th><th>Monto</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }
  return '<div class="print-page"><div class="print-header"><div class="print-title">Pactos / CxP — Foto corte semilla</div><div class="print-sub">Aquí Jaime · ' + esc(ts) + ' · Corte ' + esc((d.meta && d.meta.corte) || '') + '</div></div>' +
    sec('Confirmados Diego (no mezclar con proyección)', conf.lineas, conf.total, conf.nota) +
    sec('Programados NO confirmados (foto documental)', proy.lineas, proy.total, proy.nota) +
    '</div>';
}

function pactosCxpPdfFacturasHtml(d, ts, provId) {
  var filtEl = document.getElementById('pcx-pdf-estado');
  var filt = filtEl ? filtEl.value : 'no_pagadas';
  var pm = pactosCxpProvMap();
  var list = (d.facturas || []).filter(function(f) {
    if (provId && f.proveedor_id !== provId) return false;
    if (filt === 'pagadas') return pactosCxpFacGrupo(f) === 'pagadas';
    if (filt === 'parciales') return pactosCxpFacGrupo(f) === 'parciales';
    if (filt === 'pactadas') return f.clasificacion === 'pactada';
    if (filt === 'corriente') return f.clasificacion !== 'pactada';
    if (filt === 'no_pagadas') return (f.saldo || 0) > 0;
    return true;
  });
  list.sort(function(a, b) { return (b.saldo || 0) - (a.saldo || 0); });
  var totalSaldo = list.reduce(function(s, f) { return s + (f.saldo || 0); }, 0);
  var byProv = {};
  list.forEach(function(f) {
    var k = f.proveedor_id || f.rut_emisor || '?';
    if (!byProv[k]) byProv[k] = { nom: (pm[f.proveedor_id] && pm[f.proveedor_id].alias) || f.proveedor || k, saldo: 0, n: 0 };
    byProv[k].saldo += f.saldo || 0;
    byProv[k].n++;
  });
  var provRows = Object.keys(byProv).map(function(k) {
    var x = byProv[k];
    return '<tr><td>' + esc(x.nom) + '</td><td style="text-align:center;">' + x.n + '</td><td style="text-align:right;">' + fmt(x.saldo) + '</td></tr>';
  }).join('');
  var detRows = list.slice(0, 120).map(function(f) {
    var p = pm[f.proveedor_id];
    return '<tr><td>' + esc((p && p.alias) || f.proveedor) + '</td><td>' + esc(f.tipo_documento || '') + '</td><td>' + esc(f.folio) + '</td><td>' + esc(f.rut_emisor) + '</td><td>' + esc(pactosCxpFacEstadoLabel(f)) + '</td><td style="text-align:right;">' + fmt(f.saldo || 0) + '</td></tr>';
  }).join('');
  var tit = 'Facturas Lisa — ' + filt.replace(/_/g, ' ');
  return '<div class="print-page"><div class="print-header"><div class="print-title">Pactos / CxP — ' + esc(tit) + '</div><div class="print-sub">Aquí Jaime · ' + esc(ts) + ' · ' + list.length + ' folios · Saldo ' + fmt(totalSaldo) + '</div></div>' +
    '<div class="print-sec"><div class="print-sec-title">Resumen por proveedor</div><table class="print-table"><thead><tr><th>Proveedor</th><th>#</th><th>Saldo</th></tr></thead><tbody>' + provRows + '</tbody></table></div>' +
    '<div class="print-sec"><div class="print-sec-title">Detalle (máx. 120)</div><table class="print-table"><thead><tr><th>Proveedor</th><th>Tipo</th><th>Folio</th><th>RUT</th><th>Estado Lisa</th><th>Saldo</th></tr></thead><tbody>' + detRows + '</tbody></table></div></div>';
}

function pactosCxpPdfProveedorHtml(d, ts, provId) {
  if (!provId) {
    if (typeof notify === 'function') notify('⚠ Elige un proveedor en el informe');
    return '<div class="print-page"><p>Selecciona proveedor</p></div>';
  }
  var pm = pactosCxpProvMap();
  var p = pm[provId];
  var st = pactosCxpProvStats(provId);
  return '<div class="print-page"><div class="print-header"><div class="print-title">' + esc((p && p.razon_social) || provId) + '</div><div class="print-sub">RUT ' + esc((p && p.rut) || '—') + ' · ' + esc(ts) + '</div></div>' +
    '<div class="print-sec"><div class="print-sec-title">Pactos (' + st.pactos.length + ')</div><table class="print-table"><thead><tr><th>ID</th><th>Estado</th><th>Saldo ref.</th></tr></thead><tbody>' +
    st.pactos.map(function(pa) {
      return '<tr><td>' + esc(pa.id) + '</td><td>' + esc(pa.estado) + '</td><td>' + esc(pa.saldo_estado || '') + ' ' + (pa.saldo_calculado != null ? fmt(pa.saldo_calculado) : '') + '</td></tr>';
    }).join('') + '</tbody></table></div>' +
    '<div class="print-sec"><div class="print-sec-title">Cuotas (' + st.cuotas.length + ')</div><table class="print-table"><thead><tr><th>#</th><th>Fecha</th><th>Monto</th><th>Estado</th></tr></thead><tbody>' +
    st.cuotas.slice(0, 50).map(function(c) {
      return '<tr><td>' + esc(c.numero) + '</td><td>' + esc(c.fecha_prevista || '—') + '</td><td style="text-align:right;">' + fmt(c.importe || 0) + '</td><td>' + esc(c.estado) + '</td></tr>';
    }).join('') + '</tbody></table></div>' +
    '<div class="print-sec"><div class="print-sec-title">Documentos (' + st.facsAll.length + ', saldo&gt;0: ' + st.facsSaldo.length + ')</div><table class="print-table"><thead><tr><th>Tipo</th><th>Folio</th><th>Estado</th><th>Clasif.</th><th>Saldo</th></tr></thead><tbody>' +
    st.facsAll.slice(0, 60).map(function(f) {
      return '<tr><td>' + esc(f.tipo_documento || '') + '</td><td>' + esc(f.folio) + '</td><td>' + esc(pactosCxpFacEstadoLabel(f)) + '</td><td>' + esc(f.clasificacion || '') + '</td><td style="text-align:right;">' + fmt(f.saldo || 0) + '</td></tr>';
    }).join('') + '</tbody></table></div>' +
    '<div class="print-sec"><div class="print-sec-title">Pagos registrados</div><table class="print-table"><thead><tr><th>Fecha conf.</th><th>Monto</th><th>Evidencia</th></tr></thead><tbody>' +
    st.pagos.slice(0, 40).map(function(pg) {
      return '<tr><td>' + esc(pg.fecha_confirmacion || '—') + '</td><td style="text-align:right;">' + fmt(pg.monto || 0) + '</td><td>' + esc(pg.evidencia || '') + '</td></tr>';
    }).join('') + '</tbody></table></div></div>';
}

/** Totales de planes Pactos del mes calendario (para proyección mensual). */
function pactosCxpMonthPlanSummary(year, month0) {
  pactosCxpEnsureState();
  var plans = pactosCxpD().planes_semanales || [];
  var out = [];
  plans.forEach(function(plan) {
    var d = pactosCxpParseDate(plan.semana_inicio);
    if (!d) return;
    if (d.getFullYear() !== year || d.getMonth() !== month0) return;
    var tot = pactosCxpPlanTotals(plan);
    out.push({
      semana_inicio: plan.semana_inicio,
      semana_fin: plan.semana_fin,
      planificado: tot.planificado,
      pagado: tot.pagado,
      programado: tot.programado
    });
  });
  return out;
}
