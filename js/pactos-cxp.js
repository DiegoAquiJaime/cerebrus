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
var _pcxProgDestino = 'carrito'; // carrito | programadas
var _pcxProgGrupoId = '';
var _pcxCloudSaveTimer = null;
var PCX_FAC_SORT_KEY = 'cerebrus_pcx_fac_sort';
var PCX_FAC_SORT_PROV_KEY = 'cerebrus_pcx_fac_sort_by_prov';
var _pcxFacSort = 'amt_desc'; // age_asc | age_desc | amt_desc | amt_asc
var _pcxFacSortByProv = {}; // proveedor_id → sort mode (override)
var _pcxFacSortLoaded = false;
var PCX_DET_FAC_SORT_KEY = 'cerebrus_pcx_det_fac_sort';
var _pcxDetFacSortByProv = {};
var _pcxDetFacSortLoaded = false;
/* Filtros de documentos en ficha proveedor (DOM ids pcx-det-fac-*) */

function pactosCxpOptionalMoney(raw) {
  var s = String(raw || '').trim();
  if (!s) return null;
  var n = parseInt(s.replace(/[^\d]/g, ''), 10);
  return isNaN(n) ? null : n;
}

function pactosCxpReadDetFacFilt() {
  return {
    estado: String((document.getElementById('pcx-det-fac-estado') || {}).value || 'todas'),
    q: String((document.getElementById('pcx-det-fac-q') || {}).value || '').trim().toLowerCase(),
    fechaCampo: String((document.getElementById('pcx-det-fac-fecha-campo') || {}).value || 'emision'),
    desde: String((document.getElementById('pcx-det-fac-desde') || {}).value || '').trim(),
    hasta: String((document.getElementById('pcx-det-fac-hasta') || {}).value || '').trim(),
    montoMin: pactosCxpOptionalMoney((document.getElementById('pcx-det-fac-monto-min') || {}).value),
    montoMax: pactosCxpOptionalMoney((document.getElementById('pcx-det-fac-monto-max') || {}).value)
  };
}

function pactosCxpDetFacFiltActive(filt) {
  if (!filt) return false;
  if (filt.estado && filt.estado !== 'todas') return true;
  if (filt.q) return true;
  if (pactosCxpParseFiltDate(filt.desde)) return true;
  if (pactosCxpParseFiltDate(filt.hasta)) return true;
  if (filt.montoMin != null) return true;
  if (filt.montoMax != null) return true;
  return false;
}

function pactosCxpFilterDetFacs(facs, filt) {
  filt = filt || pactosCxpReadDetFacFilt();
  var list = (facs || []).slice();
  var est = filt.estado || 'todas';
  if (est === 'corriente') list = list.filter(function(f) { return f.clasificacion !== 'pactada'; });
  else if (est === 'pactada') list = list.filter(function(f) { return f.clasificacion === 'pactada'; });
  else if (est === 'pagadas') list = list.filter(function(f) { return pactosCxpFacGrupo(f) === 'pagadas'; });
  else if (est === 'parciales') list = list.filter(function(f) { return pactosCxpFacGrupo(f) === 'parciales'; });
  else if (est === 'vencidas') list = list.filter(function(f) { return pactosCxpFacGrupo(f) === 'vencidas' || f.estado_lisa === 'Vencida'; });
  else if (est === 'no_pagadas') list = list.filter(function(f) { return (Number(f.saldo) || 0) > 0; });

  if (filt.q) {
    list = list.filter(function(f) {
      var blob = [f.folio, f.tipo_documento, f.estado_lisa, f.estado, f.clasificacion, f.emision, f.vencimiento, pactosCxpDisplayDate(f.emision), pactosCxpDisplayDate(f.vencimiento)].join(' ').toLowerCase();
      return blob.indexOf(filt.q) >= 0;
    });
  }

  var desdeD = pactosCxpParseFiltDate(filt.desde);
  var hastaD = pactosCxpParseFiltDate(filt.hasta);
  if (desdeD || hastaD) {
    var campo = filt.fechaCampo === 'vencimiento' ? 'vencimiento' : 'emision';
    list = list.filter(function(f) {
      return pactosCxpDateInRange(f[campo], desdeD, hastaD);
    });
  }

  if (filt.montoMin != null || filt.montoMax != null) {
    list = list.filter(function(f) {
      var monto = Number(f.importe);
      if (isNaN(monto)) monto = 0;
      if (filt.montoMin != null && monto < filt.montoMin) return false;
      if (filt.montoMax != null && monto > filt.montoMax) return false;
      return true;
    });
  }
  return list;
}

function pactosCxpFacRowClass(f) {
  var g = pactosCxpFacGrupo(f);
  if (g === 'pagadas') return 'pcx-fac-row-pagada';
  if (g === 'parciales') return 'pcx-fac-row-parcial';
  if (g === 'vencidas' || (f && f.estado_lisa === 'Vencida')) return 'pcx-fac-row-vencida';
  if ((Number(f && f.saldo) || 0) > 0) return 'pcx-fac-row-pendiente';
  return '';
}

function pactosCxpClearDetFacFilt() {
  var ids = ['pcx-det-fac-estado', 'pcx-det-fac-q', 'pcx-det-fac-fecha-campo', 'pcx-det-fac-desde', 'pcx-det-fac-hasta', 'pcx-det-fac-desde-cal', 'pcx-det-fac-hasta-cal', 'pcx-det-fac-monto-min', 'pcx-det-fac-monto-max'];
  ids.forEach(function(id) {
    var el = document.getElementById(id);
    if (!el) return;
    if (id === 'pcx-det-fac-estado') el.value = 'todas';
    else if (id === 'pcx-det-fac-fecha-campo') el.value = 'emision';
    else el.value = '';
  });
  pactosCxpApplyDetFacFilt();
}

function pactosCxpDetFacProvId_() {
  if (_pcxProvDetailId) return _pcxProvDetailId;
  var det = document.getElementById('pcx-por-prov-detail');
  if (det && det.style.display !== 'none') {
    return String(det.getAttribute('data-prov-id') || '').trim();
  }
  return '';
}

function pactosCxpBindDetFacFilt() {
  var box = document.getElementById('pcx-det-fac-filters');
  if (!box || box.getAttribute('data-bound') === '1') return;
  box.setAttribute('data-bound', '1');
  var handler = function() { pactosCxpApplyDetFacFilt(); };
  ['pcx-det-fac-estado', 'pcx-det-fac-q', 'pcx-det-fac-fecha-campo', 'pcx-det-fac-monto-min', 'pcx-det-fac-monto-max'].forEach(function(id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', handler);
    el.addEventListener('change', handler);
    el.addEventListener('keyup', handler);
  });
  ['pcx-det-fac-desde', 'pcx-det-fac-hasta'].forEach(function(id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', function() { pactosCxpOnDetFacDateInput(el); });
    el.addEventListener('change', function() { pactosCxpOnDetFacDateBlur(el); });
    el.addEventListener('blur', function() { pactosCxpOnDetFacDateBlur(el); });
    el.addEventListener('keyup', function(ev) {
      if (ev && (ev.key === 'Enter' || ev.key === 'Tab')) pactosCxpOnDetFacDateBlur(el);
      else pactosCxpApplyDetFacFilt();
    });
  });
  ['pcx-det-fac-desde-cal', 'pcx-det-fac-hasta-cal'].forEach(function(id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', function() { pactosCxpOnDetFacDateCal(el); });
    el.addEventListener('change', function() { pactosCxpOnDetFacDateCal(el); });
  });
}

function pactosCxpMaskDetFacDateValue(raw) {
  raw = String(raw || '');
  var iso = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return iso[3] + '/' + iso[2] + '/' + iso[1];
  var digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length >= 5) return digits.slice(0, 2) + '/' + digits.slice(2, 4) + '/' + digits.slice(4);
  if (digits.length >= 3) return digits.slice(0, 2) + '/' + digits.slice(2);
  return digits;
}

function pactosCxpSyncDetFacDateCal(textEl) {
  if (!textEl) return;
  var cal = document.getElementById(textEl.id + '-cal');
  if (!cal) return;
  var d = pactosCxpParseFiltDate(textEl.value) || pactosCxpParseDate(textEl.value);
  cal.value = d ? pactosCxpToIsoDate(d) : '';
}

function pactosCxpOnDetFacDateInput(el) {
  if (!el) {
    pactosCxpApplyDetFacFilt();
    return;
  }
  var masked = pactosCxpMaskDetFacDateValue(el.value);
  if (el.value !== masked) el.value = masked;
  pactosCxpSyncDetFacDateCal(el);
  pactosCxpApplyDetFacFilt();
}

function pactosCxpOnDetFacDateBlur(el) {
  if (el) {
    var d = pactosCxpParseDate(el.value);
    if (d) el.value = pactosCxpFmtDate(d);
    pactosCxpSyncDetFacDateCal(el);
  }
  pactosCxpApplyDetFacFilt();
}

function pactosCxpOnDetFacDateCal(cal) {
  if (!cal) return;
  var targetId = cal.getAttribute('data-target') || String(cal.id || '').replace(/-cal$/, '');
  var el = document.getElementById(targetId);
  if (el) el.value = cal.value ? pactosCxpFromIsoDate(cal.value) : '';
  pactosCxpApplyDetFacFilt();
}

function pactosCxpApplyDetFacFilt() {
  var pid = pactosCxpDetFacProvId_();
  if (!pid) return;
  _pcxProvDetailId = pid;
  pactosCxpBindDetFacFilt();
  pactosCxpRenderProvDetailFacs(pid);
}

function pactosCxpRenderProvDetailFacs(provId) {
  var tbF = document.getElementById('pcx-det-facs');
  if (!tbF) return;
  var st = pactosCxpProvStats(provId);
  var filt = pactosCxpReadDetFacFilt();
  var matched = pactosCxpFilterDetFacs(st.facsAll, filt);
  matched = pactosCxpSortDetFacs(matched, provId);
  pactosCxpPaintDetFacSortHeaders(provId);
  var totalMatch = matched.length;
  var sumSaldo = matched.reduce(function(s, f) { return s + (Number(f.saldo) || 0); }, 0);
  var lim = pactosCxpDetFacFiltActive(filt) ? matched.length : 120;
  var trunc = matched.length > lim;
  var facs = trunc ? matched.slice(0, lim) : matched;
  tbF.innerHTML = facs.map(function(f) {
    var inCart = !!pactosCxpFindCartLineByFac(f.id);
    var sal = Number(f.saldo) || 0;
    var cartBtn = sal > 0
      ? (' <button type="button" class="pcx-link-btn" onclick="pactosCxpToggleFacInCart(\'' + esc(f.id) + '\')">' +
        (inCart ? '✕ Carrito' : '+ Carrito') + '</button>')
      : '';
    var inProg = pactosCxpFacEnProgramadas(f.id);
    var progBtn = sal > 0
      ? (' <button type="button" class="pcx-link-btn" onclick="pactosCxpToggleFacInProgramadas(\'' + esc(f.id) + '\')">' +
        (inProg ? '✕ Prog.' : '+ Prog.') + '</button>')
      : '';
    var abonoBtn = sal > 0
      ? (' <button type="button" class="pcx-link-btn" onclick="pactosCxpAbonarFactura(\'' + esc(f.id) + '\')">Abono</button>')
      : '';
    var ncBtn = (f.tipo_documento !== 'nota_credito')
      ? (' <button type="button" class="pcx-link-btn" onclick="pactosCxpNotaCredito(\'' + esc(provId) + '\',\'' + esc(f.id) + '\')">NC</button>')
      : '';
    var rowClass = pactosCxpFacRowClass(f) + (inCart ? ' pcx-fac-row-cart' : '');
    return '<tr class="' + rowClass.trim() + '"><td>' + esc(f.tipo_documento || 'factura') + '</td><td>' + esc(f.folio) + '</td><td>' + esc(pactosCxpDisplayDate(f.emision)) + '</td><td>' + esc(pactosCxpDisplayDate(f.vencimiento)) +
      '</td><td>' + esc(pactosCxpFacEstadoLabel(f)) + '</td><td style="text-align:right;">' + fmt(f.importe || 0) +
      '</td><td style="text-align:right;font-weight:700;">' + fmt(sal) + '</td><td>' + esc(f.clasificacion || '') +
      '</td><td style="white-space:nowrap;"><button type="button" class="pcx-link-btn" onclick="pactosCxpEditDocumento(\'' + esc(provId) + '\',\'' + esc(f.id) + '\')">✎</button>' +
      abonoBtn + ncBtn + cartBtn + progBtn + '</td></tr>';
  }).join('') || '<tr><td colspan="9" style="color:var(--text-faint);">' +
    (st.facsAll.length ? 'Ningún documento con estos filtros' : 'Sin documentos') + '</td></tr>';
  if (trunc) {
    tbF.innerHTML += '<tr><td colspan="9" style="font-size:10px;color:#64748b;">Mostrando ' + lim + ' de ' + totalMatch + '</td></tr>';
  }
  var foot = document.getElementById('pcx-det-fac-foot');
  if (foot) {
    var parts = [];
    if (pactosCxpDetFacFiltActive(filt)) {
      parts.push(totalMatch + ' de ' + st.facsAll.length + ' docs');
    } else {
      parts.push(st.facsAll.length + ' docs');
    }
    var sumMonto = matched.reduce(function(s, f) { return s + (Number(f.importe) || 0); }, 0);
    parts.push('Monto filtrado: ' + (typeof fmt === 'function' ? fmt(sumMonto) : sumMonto));
    parts.push('Saldo filtrado: ' + (typeof fmt === 'function' ? fmt(sumSaldo) : sumSaldo));
    if (trunc) parts.push('vista limitada a ' + lim);
    foot.textContent = parts.join(' · ');
  }
}

/* ─── State / seed / cloud ─── */

function pactosCxpEnsureState() {
  if (!state.pactosCxp || typeof state.pactosCxp !== 'object') state.pactosCxp = {};
  var d = state.pactosCxp;
  if (!d.meta) d.meta = {};
  if (!d.ui || typeof d.ui !== 'object') d.ui = {};
  if (!Array.isArray(d.proveedores)) d.proveedores = [];
  if (!Array.isArray(d.facturas)) d.facturas = [];
  if (!Array.isArray(d.pactos)) d.pactos = [];
  if (!Array.isArray(d.cuotas)) d.cuotas = [];
  if (!Array.isArray(d.pagos)) d.pagos = [];
  if (!Array.isArray(d.aplicaciones)) d.aplicaciones = [];
  if (!Array.isArray(d.abonos)) d.abonos = [];
  if (!Array.isArray(d.faltantes)) d.faltantes = [];
  if (!Array.isArray(d.planes_semanales)) d.planes_semanales = [];
  if (!Array.isArray(d.programadas)) d.programadas = [];
  if (!d.semana_confirmada_30nov_06dic) d.semana_confirmada_30nov_06dic = null;
  if (!d.semana_proyeccion_07_13dic) d.semana_proyeccion_07_13dic = null;
  if (!d.semana_abonos || typeof d.semana_abonos !== 'object') d.semana_abonos = {};
  if (!Array.isArray(d.fuera_de_semana)) d.fuera_de_semana = [];
  (d.pactos || []).forEach(function(p) {
    if (!p || typeof p !== 'object') return;
    if (p.activo === undefined || p.activo === null) p.activo = true;
    else p.activo = !!p.activo;
    if (p.nombre == null) p.nombre = '';
  });
  if (!_pcxFacSortLoaded) pactosCxpLoadFacSortPrefs();
}

function pactosCxpLoadFacSortPrefs() {
  if (!state.pactosCxp || typeof state.pactosCxp !== 'object') return;
  var d = state.pactosCxp;
  if (!d.ui || typeof d.ui !== 'object') d.ui = {};
  var fromState = d.ui.facSort;
  var fromLs = '';
  try { fromLs = localStorage.getItem(PCX_FAC_SORT_KEY) || ''; } catch (e) {}
  var mode = fromState || fromLs || _pcxFacSort || 'amt_desc';
  if (['age_asc', 'age_desc', 'amt_desc', 'amt_asc'].indexOf(mode) < 0) mode = 'amt_desc';
  _pcxFacSort = mode;
  var byProv = d.ui.facSortByProv;
  if (!byProv || typeof byProv !== 'object') {
    try {
      var raw = localStorage.getItem(PCX_FAC_SORT_PROV_KEY);
      byProv = raw ? JSON.parse(raw) : {};
    } catch (e2) { byProv = {}; }
  }
  _pcxFacSortByProv = byProv && typeof byProv === 'object' ? byProv : {};
  d.ui.facSort = _pcxFacSort;
  d.ui.facSortByProv = _pcxFacSortByProv;
  _pcxFacSortLoaded = true;
}

function pactosCxpPersistFacSortPrefs() {
  if (!state.pactosCxp || typeof state.pactosCxp !== 'object') state.pactosCxp = {};
  if (!state.pactosCxp.ui || typeof state.pactosCxp.ui !== 'object') state.pactosCxp.ui = {};
  state.pactosCxp.ui.facSort = _pcxFacSort;
  state.pactosCxp.ui.facSortByProv = _pcxFacSortByProv;
  _pcxFacSortLoaded = true;
  try {
    localStorage.setItem(PCX_FAC_SORT_KEY, _pcxFacSort);
    localStorage.setItem(PCX_FAC_SORT_PROV_KEY, JSON.stringify(_pcxFacSortByProv || {}));
  } catch (e) {}
}

function pactosCxpFacAgeMs(f) {
  var d = pactosCxpParseDate(f && f.emision) || pactosCxpParseDate(f && f.vencimiento);
  return d ? d.getTime() : 0;
}

function pactosCxpFacAmt(f) {
  if (!f) return 0;
  if (f.saldo != null && f.saldo !== '') {
    var s = Number(f.saldo);
    if (!isNaN(s)) return s;
  }
  return Number(f.importe) || 0;
}

function pactosCxpResolveFacSort(provId) {
  var ov = provId && _pcxFacSortByProv ? _pcxFacSortByProv[provId] : '';
  if (ov && ['age_asc', 'age_desc', 'amt_desc', 'amt_asc'].indexOf(ov) >= 0) return ov;
  return _pcxFacSort || 'amt_desc';
}

function pactosCxpSortFacs(facs, mode) {
  var m = mode || _pcxFacSort || 'amt_desc';
  var arr = (facs || []).slice();
  arr.sort(function(a, b) {
    if (m === 'age_asc' || m === 'age_desc') {
      var ta = pactosCxpFacAgeMs(a);
      var tb = pactosCxpFacAgeMs(b);
      if (!ta && !tb) return pactosCxpFacAmt(b) - pactosCxpFacAmt(a);
      if (!ta) return 1;
      if (!tb) return -1;
      return m === 'age_asc' ? (ta - tb) : (tb - ta);
    }
    var aa = pactosCxpFacAmt(a);
    var bb = pactosCxpFacAmt(b);
    return m === 'amt_asc' ? (aa - bb) : (bb - aa);
  });
  return arr;
}

function pactosCxpSetFacSort(mode) {
  if (['age_asc', 'age_desc', 'amt_desc', 'amt_asc'].indexOf(mode) < 0) return;
  _pcxFacSort = mode;
  pactosCxpPersistFacSortPrefs();
  var sel = document.getElementById('pcx-dash-sort');
  if (sel && sel.value !== mode) sel.value = mode;
  if (_pcxView === 'pagar') pactosCxpRenderPagar();
}

function pactosCxpSetProvFacSort(provId, mode) {
  if (!provId) return;
  if (!mode || mode === 'default') delete _pcxFacSortByProv[provId];
  else if (['age_asc', 'age_desc', 'amt_desc', 'amt_asc'].indexOf(mode) >= 0) _pcxFacSortByProv[provId] = mode;
  else return;
  pactosCxpPersistFacSortPrefs();
  if (_pcxView === 'pagar') pactosCxpRenderPagar();
}

var PCX_DET_FAC_SORT_COLS = {
  tipo: 1, folio: 1, emision: 1, vencimiento: 1, estado: 1, importe: 1, saldo: 1, clasif: 1
};

function pactosCxpLoadDetFacSortPrefs() {
  if (_pcxDetFacSortLoaded) return;
  _pcxDetFacSortLoaded = true;
  try {
    var raw = localStorage.getItem(PCX_DET_FAC_SORT_KEY);
    var parsed = raw ? JSON.parse(raw) : {};
    _pcxDetFacSortByProv = parsed && typeof parsed === 'object' ? parsed : {};
  } catch (e) {
    _pcxDetFacSortByProv = {};
  }
}

function pactosCxpDetFacSortState(provId) {
  pactosCxpLoadDetFacSortPrefs();
  var st = provId && _pcxDetFacSortByProv ? _pcxDetFacSortByProv[provId] : null;
  if (st && PCX_DET_FAC_SORT_COLS[st.col] && (st.dir === 'asc' || st.dir === 'desc')) return st;
  return { col: 'saldo', dir: 'desc' };
}

function pactosCxpPersistDetFacSortPrefs() {
  try { localStorage.setItem(PCX_DET_FAC_SORT_KEY, JSON.stringify(_pcxDetFacSortByProv || {})); } catch (e) {}
}

function pactosCxpToggleDetFacSort(col) {
  if (!PCX_DET_FAC_SORT_COLS[col]) return;
  var pid = pactosCxpDetFacProvId_();
  if (!pid) return;
  _pcxProvDetailId = pid;
  var cur = pactosCxpDetFacSortState(pid);
  var nextDir = (cur.col === col && cur.dir === 'asc') ? 'desc' : 'asc';
  _pcxDetFacSortByProv[pid] = { col: col, dir: nextDir };
  pactosCxpPersistDetFacSortPrefs();
  pactosCxpRenderProvDetailFacs(pid);
}

function pactosCxpDetFacSortValue(f, col) {
  if (!f) return col === 'importe' || col === 'saldo' ? 0 : '';
  if (col === 'importe') return Number(f.importe) || 0;
  if (col === 'saldo') return Number(f.saldo) || 0;
  if (col === 'emision' || col === 'vencimiento') {
    var d = pactosCxpParseDate(f[col]);
    return d ? d.getTime() : null;
  }
  if (col === 'estado') return String(pactosCxpFacEstadoLabel(f) || '').toLowerCase();
  if (col === 'folio') return String(f.folio || '').trim();
  if (col === 'tipo') return String(f.tipo_documento || 'factura').toLowerCase();
  if (col === 'clasif') return String(f.clasificacion || '').toLowerCase();
  return '';
}

function pactosCxpCmpDetFac(a, b, col, dir) {
  var va = pactosCxpDetFacSortValue(a, col);
  var vb = pactosCxpDetFacSortValue(b, col);
  var mul = dir === 'desc' ? -1 : 1;
  if (col === 'emision' || col === 'vencimiento') {
    if (va == null && vb == null) return 0;
    if (va == null) return 1;
    if (vb == null) return -1;
    return (va - vb) * mul;
  }
  if (col === 'importe' || col === 'saldo') return (va - vb) * mul;
  if (col === 'folio') {
    var na = parseInt(String(va).replace(/[^\d]/g, ''), 10);
    var nb = parseInt(String(vb).replace(/[^\d]/g, ''), 10);
    var aNum = String(va).replace(/\D/g, '') !== '' && !isNaN(na);
    var bNum = String(vb).replace(/\D/g, '') !== '' && !isNaN(nb);
    if (aNum && bNum && na !== nb) return (na - nb) * mul;
  }
  return String(va).localeCompare(String(vb), 'es', { numeric: true, sensitivity: 'base' }) * mul;
}

function pactosCxpSortDetFacs(facs, provId) {
  var st = pactosCxpDetFacSortState(provId);
  var arr = (facs || []).slice();
  arr.sort(function(a, b) {
    var c = pactosCxpCmpDetFac(a, b, st.col, st.dir);
    if (c) return c;
    return pactosCxpCmpDetFac(a, b, 'folio', 'asc');
  });
  return arr;
}

function pactosCxpPaintDetFacSortHeaders(provId) {
  var st = pactosCxpDetFacSortState(provId);
  var heads = document.querySelectorAll('#pcx-por-prov-detail th[data-pcx-sort]');
  for (var i = 0; i < heads.length; i++) {
    var th = heads[i];
    var col = th.getAttribute('data-pcx-sort');
    var active = col === st.col;
    th.classList.toggle('pcx-th-sort-on', active);
    th.setAttribute('aria-sort', active ? (st.dir === 'desc' ? 'descending' : 'ascending') : 'none');
    var ind = th.querySelector('.pcx-sort-ind');
    if (ind) ind.textContent = active ? (st.dir === 'desc' ? '▼' : '▲') : '↕';
  }
}

function pactosCxpFacSortLabel(mode) {
  return ({
    age_asc: 'Antigüedad ↑ (viejas primero)',
    age_desc: 'Antigüedad ↓ (nuevas primero)',
    amt_desc: 'Monto ↓ (mayor primero)',
    amt_asc: 'Monto ↑ (menor primero)'
  })[mode] || mode;
}

function pactosCxpNeedsSeed() {
  pactosCxpEnsureState();
  return !(state.pactosCxp.proveedores && state.pactosCxp.proveedores.length);
}

function pactosCxpTouch(note) {
  if (typeof cerebrusUsuarioPaty === 'function' && cerebrusUsuarioPaty()) {
    try { if (typeof cerebrusPatyCheckRemoteSoon_ === 'function') cerebrusPatyCheckRemoteSoon_(); } catch (ePatyTouch) {}
    var banner = document.getElementById('conflict-banner');
    if (banner && banner.classList.contains('show') && typeof notify === 'function') {
      notify('⚠ Hay un conflicto de sincronización. Pulsa «Actualizar desde nube» antes de guardar.');
    }
  }
  if (typeof markUnsaved === 'function') markUnsaved();
  if (note && typeof notify === 'function') notify(note);
  try { pactosCxpSyncSacItem({ silent: true }); } catch (eSac) {}
  pactosCxpQueueCloudSave();
}

function pactosCxpQueueCloudSave() {
  if (typeof window !== 'undefined' && window._pcxSkipCloudSave) return;
  var canCloud = (typeof IS_CLOUD !== 'undefined' && IS_CLOUD && typeof currentUser !== 'undefined' && currentUser && typeof saveToCloud === 'function');
  if (!canCloud) {
    if (typeof saveLocalRaw === 'function') saveLocalRaw();
    return;
  }
  if (_pcxCloudSaveTimer) clearTimeout(_pcxCloudSaveTimer);
  _pcxCloudSaveTimer = setTimeout(function() {
    _pcxCloudSaveTimer = null;
    try {
      Promise.resolve(saveToCloud('Pactos/CxP (pactosCxp → pMisc)', true));
    } catch (eSave) {}
  }, 800);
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
  try { pactosCxpEnsureSemana2127(); } catch (eSem2127) {}
  try { pactosCxpBindDetFacFilt(); } catch (eBind) {}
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
      _pcxFacSortLoaded = false;
      pactosCxpLoadFacSortPrefs();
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

function pactosCxpMakeDate(year, month, day) {
  year = Number(year);
  month = Number(month);
  day = Number(day);
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return null;
  var d = new Date(year, month - 1, day);
  if (isNaN(d.getTime())) return null;
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return null;
  return d;
}

function pactosCxpParseDate(s) {
  if (!s) return null;
  if (s instanceof Date) return isNaN(s.getTime()) ? null : s;
  var raw = String(s).trim();
  var iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return pactosCxpMakeDate(iso[1], iso[2], iso[3]);
  var m = raw.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2}|\d{4})$/);
  if (!m) return null;
  var year = Number(m[3]);
  if (year < 100) year += 2000;
  return pactosCxpMakeDate(year, m[2], m[1]);
}

/** Fecha completa para el filtro tipo Excel: dd/mm/aaaa, dd-mm-aaaa o ISO. */

function pactosCxpParseFiltDate(s) {
  if (!s) return null;
  if (s instanceof Date) return isNaN(s.getTime()) ? null : s;
  var raw = String(s).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return pactosCxpParseDate(raw);
  if (/^\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{4}$/.test(raw)) return pactosCxpParseDate(raw);
  return null;
}

function pactosCxpDateKey(d) {
  if (!d || isNaN(d.getTime())) return 0;
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

/** Clave cronológica para ordenar; acepta rangos como «26/10–01/11/2026». */
function pactosCxpDateSortKey(s) {
  var d = pactosCxpParseDate(s);
  if (!d && s) {
    var m = String(s).match(/\d{1,2}\/\d{1,2}\/\d{4}/);
    if (m) d = pactosCxpParseDate(m[0]);
  }
  return d ? pactosCxpDateKey(d) : 0;
}

/** Compara fechas en orden cronológico. Las fechas vacías o ilegibles quedan al final. */
function pactosCxpCmpDate(a, b, desc) {
  var ka = pactosCxpDateSortKey(a);
  var kb = pactosCxpDateSortKey(b);
  if (ka === kb) return 0;
  if (!ka) return 1;
  if (!kb) return -1;
  return desc ? (kb - ka) : (ka - kb);
}

function pactosCxpDateInRange(dateStr, fromDate, toDate) {
  if (!fromDate && !toDate) return true;
  var d = pactosCxpParseDate(dateStr);
  if (!d) return false;
  var key = pactosCxpDateKey(d);
  if (fromDate && key < pactosCxpDateKey(fromDate)) return false;
  if (toDate && key > pactosCxpDateKey(toDate)) return false;
  return true;
}

function pactosCxpFmtDate(d) {
  if (!d || isNaN(d.getTime())) return '';
  var dd = String(d.getDate()).padStart(2, '0');
  var mm = String(d.getMonth() + 1).padStart(2, '0');
  return dd + '/' + mm + '/' + d.getFullYear();
}

function pactosCxpDisplayDate(s) {
  if (s == null || s === '') return '';
  var d = pactosCxpParseDate(s);
  return d ? pactosCxpFmtDate(d) : String(s);
}

/** DD/MM/AAAA → YYYY-MM-DD for <input type="date"> */
function pactosCxpToIsoDate(s) {
  var d = s instanceof Date ? s : pactosCxpParseDate(s);
  if (!d) return '';
  var y = d.getFullYear();
  var m = String(d.getMonth() + 1).padStart(2, '0');
  var day = String(d.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + day;
}

/** YYYY-MM-DD → DD/MM/AAAA */
function pactosCxpFromIsoDate(iso) {
  var m = String(iso || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  return m[3] + '/' + m[2] + '/' + m[1];
}

function pactosCxpAddDays(dateObj, days) {
  var d = dateObj instanceof Date
    ? new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate())
    : pactosCxpTodayCL();
  d.setDate(d.getDate() + (Number(days) || 0));
  return d;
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

/** Formatea RUT chileno (12.345.678-9). Si ya viene con puntos/guión, lo normaliza. */
function pactosCxpFmtRut(rut) {
  var key = pactosCxpRutKey(rut);
  if (!key) return '';
  var body = key.slice(0, -1);
  var dv = key.slice(-1);
  if (!body) return key;
  var withDots = body.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return withDots + '-' + dv;
}

/** Mejor nombre completo: razón social, si no alias / fallback factura. */
function pactosCxpProvFullName(p, fallback) {
  if (!p) return fallback || '—';
  var razon = String(p.razon_social || '').trim();
  var alias = String(p.alias || '').trim();
  if (razon) return razon;
  if (alias) return alias;
  return fallback || p.id || '—';
}

/** Texto plano: «Razón Social · RUT 12.345.678-9» (+ alias si difiere). */
function pactosCxpProvLabel(p, fallback) {
  var name = pactosCxpProvFullName(p, fallback);
  if (!p) return name;
  var rut = pactosCxpFmtRut(p.rut);
  var alias = String(p.alias || '').trim();
  var razon = String(p.razon_social || '').trim();
  var parts = [name];
  if (rut) parts.push('RUT ' + rut);
  if (alias && razon && alias.toLowerCase() !== razon.toLowerCase()) {
    parts.push('(' + alias + ')');
  }
  return parts.join(' · ');
}

/**
 * Cabecera HTML proveedor (2 líneas en tablet): nombre completo + RUT;
 * alias secundario si es distinto de la razón social.
 */
function pactosCxpProvHeaderHtml(p, fallback) {
  var name = pactosCxpProvFullName(p, fallback);
  var rut = p ? pactosCxpFmtRut(p.rut) : '';
  var alias = p ? String(p.alias || '').trim() : '';
  var razon = p ? String(p.razon_social || '').trim() : '';
  var showAlias = !!(alias && razon && alias.toLowerCase() !== razon.toLowerCase());
  return '<div class="pcx-prov-name-wrap">' +
    '<div class="pcx-prov-block-name">' + esc(name) + '</div>' +
    '<div class="pcx-prov-block-meta">' +
    (rut ? ('RUT ' + esc(rut)) : '') +
    (showAlias ? ((rut ? ' · ' : '') + 'Alias: ' + esc(alias)) : '') +
    '</div></div>';
}

function pactosCxpIsPactoActivo(pacto) {
  if (!pacto) return false;
  return pacto.activo !== false;
}

function pactosCxpPactoNombre(pacto) {
  if (!pacto) return '—';
  var n = String(pacto.nombre || '').trim();
  if (n) return n;
  return pacto.id || 'Pacto';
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
      pactosCxpPactoRestaurarSaldo(pac, paid);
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
    pactosCxpPactoRestaurarSaldo(pactosCxpFindPacto(line.pacto_id), paid);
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
      pactosCxpPactoRebajarSaldo(pactosCxpFindPacto(c.pacto_id), paid);
      var sal = pactosCxpCuotaSaldo(c);
      var nuevo = Math.max(0, sal - paid);
      c.saldo_cuota = nuevo;
      if (nuevo <= 0) c.estado = 'saldada';
      else if (nuevo < (Number(c.importe) || sal)) c.estado = 'parcial';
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
    pactosCxpPactoRebajarSaldo(pactosCxpFindPacto(line.pacto_id), paid);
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
    pactosCxpModalOpen('Pago parcial',
      '<p class="pcx-hint">Planificado: <b>' + esc(typeof fmt === 'function' ? fmt(planned) : String(planned)) + '</b></p>' +
      '<label class="pcx-field">Monto pagado<input id="pcx-e-parcial" inputmode="numeric" value="' + esc(String(Math.round(planned / 2))) + '"></label>' +
      '<div class="pcx-chip-row">' +
      '<button type="button" class="pcx-chip" onclick="document.getElementById(\'pcx-e-parcial\').value=\'' + planned + '\'">Todo</button>' +
      '<button type="button" class="pcx-chip" onclick="document.getElementById(\'pcx-e-parcial\').value=\'' + Math.round(planned / 2) + '\'">Mitad</button>' +
      '</div>',
      function() {
        var paidNow = pactosCxpMoneyInput((document.getElementById('pcx-e-parcial') || {}).value);
        if (paidNow <= 0) { notify('⚠ Monto inválido'); return false; }
        var res2 = pactosCxpApplyConfirmToLine(line, plan, { paid: paidNow, mode: 'parcial' });
        if (!res2) return false;
        pactosCxpTouch('✓ Confirmado · pago ' + (typeof fmt === 'function' ? fmt(res2.paid) : res2.paid) + ' · saldos rebajados');
        pactosCxpRender();
        return true;
      },
      { okLabel: 'Confirmar parcial' });
    return;
  }

  paid = planned;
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
  pactosCxpRenderWeekAbonos();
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

function pactosCxpProgDestino() {
  var ui = pactosCxpD().ui || {};
  var d = String(ui.progDestino || _pcxProgDestino || 'carrito');
  return d === 'programadas' ? 'programadas' : 'carrito';
}

function pactosCxpSetProgDestino(dest) {
  _pcxProgDestino = dest === 'programadas' ? 'programadas' : 'carrito';
  var d = pactosCxpD();
  if (!d.ui || typeof d.ui !== 'object') d.ui = {};
  d.ui.progDestino = _pcxProgDestino;
  pactosCxpSyncProgDestinoUi();
  pactosCxpRenderPagar();
}

function pactosCxpSyncProgDestinoUi() {
  var dest = pactosCxpProgDestino();
  var cartBtn = document.getElementById('pcx-dest-carrito');
  var progBtn = document.getElementById('pcx-dest-programadas');
  if (cartBtn) cartBtn.classList.toggle('active', dest === 'carrito');
  if (progBtn) progBtn.classList.toggle('active', dest === 'programadas');
}

function pactosCxpEnsureProgGrupo() {
  var d = pactosCxpD();
  if (!Array.isArray(d.programadas)) d.programadas = [];
  if (!d.programadas.length) {
    d.programadas.push({
      id: pactosCxpUid('PRG'),
      nombre: 'PROGRAMADAS',
      factura_ids: []
    });
  }
  d.programadas.forEach(function(g) {
    if (!g || typeof g !== 'object') return;
    if (!g.id) g.id = pactosCxpUid('PRG');
    if (!g.nombre) g.nombre = 'PROGRAMADAS';
    if (!Array.isArray(g.factura_ids)) g.factura_ids = [];
  });
  if (!_pcxProgGrupoId || !d.programadas.some(function(g) { return g && g.id === _pcxProgGrupoId; })) {
    _pcxProgGrupoId = d.programadas[0].id;
  }
  return d.programadas.find(function(g) { return g && g.id === _pcxProgGrupoId; }) || d.programadas[0];
}

function pactosCxpProgGrupoActivo() {
  return pactosCxpEnsureProgGrupo();
}

function pactosCxpFindProgGrupoByFac(facId) {
  if (!facId) return null;
  var groups = pactosCxpD().programadas || [];
  for (var i = 0; i < groups.length; i++) {
    var g = groups[i];
    if (g && Array.isArray(g.factura_ids) && g.factura_ids.indexOf(facId) >= 0) return g;
  }
  return null;
}

function pactosCxpFacEnProgramadas(facId) {
  return !!pactosCxpFindProgGrupoByFac(facId);
}

function pactosCxpPruneProgramadas() {
  var d = pactosCxpD();
  if (!Array.isArray(d.programadas)) return;
  d.programadas.forEach(function(g) {
    if (!g || !Array.isArray(g.factura_ids)) return;
    g.factura_ids = g.factura_ids.filter(function(id) {
      var f = pactosCxpFindFac(id);
      return !!(f && (Number(f.saldo) || 0) > 0);
    });
  });
}

function pactosCxpToggleFacInProgramadas(facId, grupoId) {
  if (!facId) return;
  var f = pactosCxpFindFac(facId);
  if (!f) return;
  if ((Number(f.saldo) || 0) <= 0) {
    if (typeof notify === 'function') notify('⚠ Esa factura ya no tiene saldo');
    return;
  }
  var existing = pactosCxpFindProgGrupoByFac(facId);
  if (existing) {
    existing.factura_ids = existing.factura_ids.filter(function(id) { return id !== facId; });
    pactosCxpTouch('Quitada de PROGRAMADAS · F°' + (f.folio || ''));
    pactosCxpRender();
    return;
  }
  var g = grupoId
    ? ((pactosCxpD().programadas || []).find(function(x) { return x && x.id === grupoId; }) || pactosCxpEnsureProgGrupo())
    : pactosCxpEnsureProgGrupo();
  g.factura_ids.push(facId);
  _pcxProgGrupoId = g.id;
  pactosCxpTouch('✓ En PROGRAMADAS · F°' + (f.folio || '') + ' · el saldo no se descuenta hasta pagar');
  pactosCxpRender();
}

function pactosCxpOnFacChip(facId) {
  if (pactosCxpProgDestino() === 'programadas') pactosCxpToggleFacInProgramadas(facId);
  else pactosCxpToggleFacInCart(facId);
}

function pactosCxpSetProgGrupo(grupoId) {
  _pcxProgGrupoId = String(grupoId || '');
  pactosCxpEnsureProgGrupo();
  pactosCxpRenderProgramadas();
}

function pactosCxpNuevoGrupoProgramadas() {
  pactosCxpModalOpen('Nuevo grupo de pagos',
    '<label class="pcx-field">Nombre<input id="pcx-e-prog-nombre" value="Grupo ' + ((pactosCxpD().programadas || []).length + 1) + '" maxlength="40"></label>' +
    '<p class="pcx-hint">El grupo junta facturas para pagarlas una a una. El saldo no baja hasta que pagues.</p>',
    function() {
      var nom = String((document.getElementById('pcx-e-prog-nombre') || {}).value || '').trim() || 'PROGRAMADAS';
      var d = pactosCxpD();
      if (!Array.isArray(d.programadas)) d.programadas = [];
      var g = { id: pactosCxpUid('PRG'), nombre: nom, factura_ids: [] };
      d.programadas.push(g);
      _pcxProgGrupoId = g.id;
      pactosCxpTouch('✓ Grupo creado · ' + nom);
      pactosCxpRender();
      return true;
    },
    { okLabel: 'Crear grupo' });
}

function pactosCxpQuitarDeProgramadas(facId) {
  var g = pactosCxpFindProgGrupoByFac(facId);
  if (!g) return;
  g.factura_ids = (g.factura_ids || []).filter(function(id) { return id !== facId; });
  var f = pactosCxpFindFac(facId);
  pactosCxpTouch('Quitada de PROGRAMADAS' + (f && f.folio ? (' · F°' + f.folio) : ''));
  pactosCxpRender();
}

function pactosCxpPagarFactura(facId) {
  var f = pactosCxpFindFac(facId);
  if (!f) { if (typeof notify === 'function') notify('⚠ Factura no encontrada'); return; }
  var sal = Number(f.saldo) || 0;
  if (sal <= 0) { if (typeof notify === 'function') notify('⚠ Sin saldo por pagar'); return; }
  var p = pactosCxpProvMap()[f.proveedor_id];
  pactosCxpModalOpen('Pago · F°' + (f.folio || ''),
    '<p class="pcx-hint">' + esc(pactosCxpProvLabel(p, f.proveedor || '')) +
    ' · Saldo: <b>' + esc(typeof fmt === 'function' ? fmt(sal) : String(sal)) + '</b></p>' +
    '<p class="pcx-hint">Paga esta factura ahora. El saldo se rebaja al confirmar (≠ voucher bancario).</p>' +
    '<div class="pcx-action-row">' +
    '<button type="button" class="pcx-tap ok" onclick="pactosCxpPagarFacturaApply(\'' + esc(facId) + '\')">Confirmar pago ' + esc(typeof fmt === 'function' ? fmt(sal) : String(sal)) + '</button>' +
    '</div>',
    null,
    { hideOk: true });
}

function pactosCxpPagarFacturaApply(facId) {
  var f = pactosCxpFindFac(facId);
  if (!f) { if (typeof notify === 'function') notify('⚠ Factura no encontrada'); return; }
  var sal = Number(f.saldo) || 0;
  if (sal <= 0) { if (typeof notify === 'function') notify('⚠ Sin saldo por pagar'); return; }
  var plan = pactosCxpGetOrCreatePlan(_pcxWeekStart || pactosCxpMondayOf(pactosCxpTodayCL()));
  var line = pactosCxpFindCartLineByFac(facId);
  if (!line) {
    line = pactosCxpAddLineToPlan({
      proveedor_id: f.proveedor_id,
      factura_id: f.id,
      concepto: (f.tipo_documento || 'factura') + ' ' + f.folio + ' · pago',
      monto_planificado: sal,
      origen: 'pago_programadas',
      silent: true
    });
  } else {
    line.monto_planificado = sal;
  }
  if (!line) { if (typeof notify === 'function') notify('⚠ No se pudo registrar el pago'); return; }
  var res = pactosCxpApplyConfirmToLine(line, plan, { paid: sal, mode: 'pagado' });
  if (!res) { if (typeof notify === 'function') notify('⚠ No se aplicó el pago'); return; }
  pactosCxpPruneProgramadas();
  pactosCxpModalClose();
  pactosCxpTouch('✓ Pago F°' + (f.folio || '') + ' · ' + (typeof fmt === 'function' ? fmt(sal) : sal) + ' · saldo rebajado');
  pactosCxpRender();
}

function pactosCxpRenderProgramadas() {
  pactosCxpPruneProgramadas();
  var box = document.getElementById('pcx-prog-groups');
  if (!box) return;
  var d = pactosCxpD();
  var groups = Array.isArray(d.programadas) ? d.programadas : [];
  var active = groups.length ? pactosCxpEnsureProgGrupo() : null;
  var sel = document.getElementById('pcx-prog-grupo');
  if (sel) {
    sel.innerHTML = groups.length
      ? groups.map(function(g) {
          return '<option value="' + esc(g.id) + '"' + (active && g.id === active.id ? ' selected' : '') + '>' + esc(g.nombre || 'PROGRAMADAS') + '</option>';
        }).join('')
      : '<option value="">PROGRAMADAS</option>';
  }
  var pm = pactosCxpProvMap();
  var ids = active && Array.isArray(active.factura_ids) ? active.factura_ids.slice() : [];
  var facs = ids.map(function(id) { return pactosCxpFindFac(id); }).filter(Boolean);
  var total = facs.reduce(function(s, f) { return s + (Number(f.saldo) || 0); }, 0);
  set('pcx-prog-grand', typeof fmt === 'function' ? fmt(total) : String(total));
  set('pcx-prog-count', facs.length + (facs.length === 1 ? ' factura' : ' facturas') + ' · saldo intacto hasta pagar');
  if (!facs.length) {
    box.innerHTML = '<div class="pcx-empty" style="padding:12px;">Toca facturas con destino PROGRAMADAS, o usa + Prog. en la ficha. El total no se descuenta hasta pagar una a una.</div>';
    return;
  }
  var byProv = {};
  facs.forEach(function(f) {
    var pid = f.proveedor_id || '_sin';
    if (!byProv[pid]) byProv[pid] = [];
    byProv[pid].push(f);
  });
  box.innerHTML = Object.keys(byProv).map(function(pid) {
    var p = pm[pid];
    var rows = byProv[pid].map(function(f) {
      return '<div class="pcx-prog-line">' +
        '<div class="pcx-prog-line-main">' +
        '<strong>F°' + esc(f.folio || '') + '</strong>' +
        '<span class="pcx-prog-meta">' + esc(pactosCxpDisplayDate(f.emision) || '—') +
        (f.vencimiento ? (' · vence ' + esc(pactosCxpDisplayDate(f.vencimiento))) : '') + '</span>' +
        '<span class="pcx-prog-amt">' + fmt(f.saldo || 0) + '</span>' +
        '</div>' +
        '<div class="pcx-prog-actions">' +
        '<button type="button" class="pcx-tap" onclick="pactosCxpAbonarFactura(\'' + esc(f.id) + '\')">Abono</button>' +
        '<button type="button" class="pcx-tap ok" onclick="pactosCxpPagarFactura(\'' + esc(f.id) + '\')">Pago</button>' +
        '<button type="button" class="pcx-tap" onclick="pactosCxpEditDocumento(\'' + esc(pid) + '\',\'' + esc(f.id) + '\')">Editar</button>' +
        ((f.tipo_documento !== 'nota_credito')
          ? ('<button type="button" class="pcx-tap" onclick="pactosCxpNotaCredito(\'' + esc(pid) + '\',\'' + esc(f.id) + '\')">NC</button>')
          : '') +
        '<button type="button" class="pcx-tap mute" onclick="pactosCxpQuitarDeProgramadas(\'' + esc(f.id) + '\')">Quitar</button>' +
        '</div></div>';
    }).join('');
    var sub = byProv[pid].reduce(function(s, f) { return s + (Number(f.saldo) || 0); }, 0);
    return '<section class="pcx-prog-prov">' +
      '<div class="pcx-prog-prov-head"><strong>' + esc(pactosCxpProvFullName(p, (byProv[pid][0] && byProv[pid][0].proveedor) || pid)) + '</strong>' +
      '<span>' + fmt(sub) + '</span></div>' + rows + '</section>';
  }).join('');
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
  pactosCxpPdfOpen('carrito');
  pactosCxpPdfSetVal('pcx-pdf-scope', 'carrito');
  pactosCxpPdfSyncFields();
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
  pactosCxpSyncProgDestinoUi();
  var destProg = pactosCxpProgDestino() === 'programadas';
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
    var na = pactosCxpProvFullName(pm[a], (byProv[a].facs[0] && byProv[a].facs[0].proveedor) || a);
    var nb = pactosCxpProvFullName(pm[b], (byProv[b].facs[0] && byProv[b].facs[0].proveedor) || b);
    return String(na).localeCompare(String(nb), 'es');
  });

  var sortSel = document.getElementById('pcx-dash-sort');
  if (sortSel && sortSel.value !== _pcxFacSort) sortSel.value = _pcxFacSort;

  var main = document.getElementById('pcx-dash-provs');
  if (main) {
    if (!provIds.length) {
      main.innerHTML = '<div class="pcx-empty">Sin facturas pendientes' + (q ? ' para esa búsqueda' : '') + '. Importa semilla o revisa Documentos.</div>';
    } else {
      main.innerHTML = provIds.map(function(pid) {
        var group = byProv[pid];
        var p = pm[pid];
        var fallbackNom = (group.facs[0] && group.facs[0].proveedor) || pid;
        var sortMode = pactosCxpResolveFacSort(pid);
        var facs = pactosCxpSortFacs(group.facs, sortMode);
        var ov = _pcxFacSortByProv[pid] || '';
        var chips = facs.map(function(f) {
          var inCart = !!cartByFac[f.id];
          var inProg = pactosCxpFacEnProgramadas(f.id);
          var sel = destProg ? inProg : inCart;
          var pact = f.clasificacion === 'pactada';
          var ageHint = pactosCxpDisplayDate(f.emision) || pactosCxpDisplayDate(f.vencimiento) || '';
          var tags = [];
          if (inCart) tags.push('en carrito');
          if (inProg) tags.push('programada');
          return '<button type="button" class="pcx-fac-chip' + (sel ? ' selected' : '') + (inProg ? ' programada' : '') + (pact ? ' pactada' : '') +
            '" onclick="pactosCxpOnFacChip(\'' + esc(f.id) + '\')" title="' + esc((f.tipo_documento || 'factura') + ' ' + f.folio + (ageHint ? ' · ' + ageHint : '')) + '">' +
            '<span class="pcx-chip-folio">' + esc((f.tipo_documento || 'Fac.') + ' ' + f.folio) + '</span>' +
            '<span class="pcx-chip-amt">' + fmt(f.saldo || 0) + '</span>' +
            '<span class="pcx-chip-sub">' + esc(pact ? 'Pactada' : (ageHint || f.estado_lisa || 'Pendiente')) +
            (tags.length ? (' · ' + tags.join(' · ')) : '') + '</span></button>';
        }).join('');
        return '<section class="pcx-prov-block">' +
          '<div class="pcx-prov-block-head">' +
          '<div>' + pactosCxpProvHeaderHtml(p, fallbackNom) +
          '<div class="pcx-prov-block-meta" style="margin-top:2px;">' + facs.length + ' pendientes · ' + fmt(group.saldo) + '</div></div>' +
          '<div class="pcx-prov-block-actions">' +
          '<select class="pcx-prov-sort" title="Orden de este proveedor" onchange="pactosCxpSetProvFacSort(\'' + esc(pid) + '\', this.value)">' +
          '<option value="default"' + (!ov ? ' selected' : '') + '>Orden global</option>' +
          '<option value="age_asc"' + (ov === 'age_asc' ? ' selected' : '') + '>Antigüedad ↑</option>' +
          '<option value="age_desc"' + (ov === 'age_desc' ? ' selected' : '') + '>Antigüedad ↓</option>' +
          '<option value="amt_desc"' + (ov === 'amt_desc' ? ' selected' : '') + '>Monto ↓</option>' +
          '<option value="amt_asc"' + (ov === 'amt_asc' ? ' selected' : '') + '>Monto ↑</option>' +
          '</select>' +
          '<button type="button" class="pcx-link-btn" onclick="pactosCxpOpenProvDetail(\'' + esc(pid) + '\')">Ficha →</button>' +
          '</div></div><div class="pcx-fac-chips">' + chips + '</div></section>';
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
      return esc(pactosCxpProvFullName(p, k)) + ': ' + fmt(byProvCart[k]);
    });
    subEl.innerHTML = parts.length ? ('Por proveedor · ' + parts.join(' · ')) : '';
  }
  var linesEl = document.getElementById('pcx-cart-lines');
  if (linesEl) {
    if (!cart.length) {
      linesEl.innerHTML = '<div class="pcx-empty" style="padding:12px;">Toca facturas a la izquierda para armar el pago de la semana.</div>';
    } else {
      linesEl.innerHTML = cart.map(function(L) {
        var p = pm[L.proveedor_id];
        var rut = p ? pactosCxpFmtRut(p.rut) : '';
        return '<div class="pcx-cart-line">' +
          '<div><strong class="pcx-cart-prov-name">' + esc(pactosCxpProvFullName(p, L.proveedor_id || '—')) + '</strong>' +
          (rut ? '<span class="pcx-cart-prov-rut">RUT ' + esc(rut) + '</span>' : '') +
          '<span style="font-size:11px;color:#64748b;display:block;">' + esc(L.concepto || L.origen || '') + '</span></div>' +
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
        return '<div class="pcx-pagada-row"><div><strong>' + esc(pactosCxpProvLabel(p, L.proveedor_id)) + '</strong> · ' +
          esc(L.concepto || '') + ' · <span class="pcx-badge">' + esc(pactosCxpLineStatusLabel(L.status)) + '</span></div>' +
          '<strong>' + fmt(L.monto_pagado || L.monto_planificado || 0) + '</strong></div>';
      }).join('');
    }
  }

  pactosCxpRenderProgramadas();
}

function pactosCxpRenderKpis() {
  var d = pactosCxpD();
  var facs = d.facturas || [];
  var ab = facs.filter(function(f) { return (f.saldo || 0) > 0 && f.clasificacion !== 'pactada'; });
  var pact = (d.pactos || []).filter(function(p) {
    return pactosCxpIsPactoActivo(p) && (p.estado === 'vigente' || p.estado === 'propuesta' || p.estado === 'por_conciliar');
  });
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
      var nom = pactosCxpProvFullName(prov, L.proveedor_id || '—');
      var rut = prov ? pactosCxpFmtRut(prov.rut) : '';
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
        '<div class="pcx-line-top"><span class="pcx-line-prov">' + esc(nom) +
        (rut ? '<span class="pcx-line-rut">RUT ' + esc(rut) + '</span>' : '') +
        '</span>' +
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
    return String(pactosCxpProvFullName(a)).localeCompare(String(pactosCxpProvFullName(b)), 'es');
  }).map(function(p) {
    var lab = pactosCxpProvFullName(p);
    var rut = pactosCxpFmtRut(p.rut);
    return '<option value="' + esc(p.id) + '"' + (selected === p.id ? ' selected' : '') + '>' +
      esc(lab + (rut ? ' · ' + rut : '')) + '</option>';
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
      var blob = [c.id, c.pacto_id, c.fecha_prevista, c.numero, prov && prov.alias, prov && prov.razon_social, prov && prov.rut].join(' ').toLowerCase();
      return !q || blob.indexOf(q) >= 0;
    }).slice(0, 80);
    html = cuotas.map(function(c) {
      var pac = pactosCxpFindPacto(c.pacto_id);
      var prov = pac && pm[pac.proveedor_id];
      var sal = pactosCxpCuotaSaldo(c) || Number(c.importe) || 0;
      return '<button type="button" class="pcx-pick-item" onclick="pactosCxpPickCuota(\'' + esc(c.id) + '\')">' +
        '<strong>' + esc(pactosCxpProvLabel(prov, '?')) + '</strong> · cuota ' + esc(c.numero) +
        ' · ' + esc(c.fecha_prevista || 's/f') +
        '<span>' + fmt(sal) + '</span></button>';
    }).join('') || '<div class="pcx-empty">Sin cuotas con saldo</div>';
  } else {
    var facs = (pactosCxpD().facturas || []).filter(function(f) {
      if ((f.saldo || 0) <= 0) return false;
      if (f.clasificacion === 'pactada') return false; // no doble-contar
      var p = pm[f.proveedor_id];
      var blob = [f.folio, f.rut_emisor, f.proveedor, p && p.alias, p && p.razon_social, f.tipo_documento].join(' ').toLowerCase();
      return !q || blob.indexOf(q) >= 0;
    }).sort(function(a, b) { return (b.saldo || 0) - (a.saldo || 0); }).slice(0, 80);
    html = facs.map(function(f) {
      var p = pm[f.proveedor_id];
      return '<button type="button" class="pcx-pick-item" onclick="pactosCxpPickFactura(\'' + esc(f.id) + '\')">' +
        '<strong>' + esc(pactosCxpProvLabel(p, f.proveedor || '?')) + '</strong> · ' + esc(f.tipo_documento || 'factura') +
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
    if (pac && !pactosCxpIsPactoActivo(pac)) return;
    var line = pactosCxpAddLineToPlan({
      proveedor_id: pac ? pac.proveedor_id : '',
      origen: 'cuota',
      cuota_id: c.id,
      pacto_id: c.pacto_id,
      concepto: 'Cuota ' + (c.numero || '') + ' · ' + (c.fecha_prevista || ''),
      monto_planificado: sal,
      clasificacion: 'pactada',
      silent: true
    });
    if (line) added++;
  });
  pactosCxpTouch(added ? ('✓ ' + added + ' cuotas sugeridas para la semana') : 'No hay cuotas con fecha en esta semana');
  pactosCxpRender();
}

/**
 * Lista semanal de abonos a pactos.
 * Semana 14/12/2026: catálogo fijo de 10 pactos · total $3.145.430.
 * Semana 21/12/2026: catálogo de arranque con los 10 pactos de esa semana
 * más Aseo cuota 2. Si la nube ya tiene semana_abonos, esa lista se conserva
 * (incluye pactos extra) y no se reescribe al catálogo.
 * Otras semanas: pactos activos; cuota de la semana, atrasada o sin fecha;
 * si no queda cuota abierta, usa el abono semanal de condiciones.
 * No adelanta cheques ni cuotas con fecha posterior al domingo.
 * No manda la lista al carrito: cada pacto se abona con Abono.
 */
var PACTOS_CXP_SEMANA_ABONOS_FIJAS = {
  '14/12/2026': {
    total: 3145430,
    nota: 'Abonos pactos 14–20/12/2026',
    items: [
      { pacto_id: 'PAC-VEI-CAL', proveedor_id: 'PRV-VEI', monto: 580000, nombre: 'Veit' },
      { pacto_id: 'PAC-KHA-V1', proveedor_id: 'PRV-KHA', monto: 500000, nombre: 'Khater Sharif' },
      { pacto_id: 'PAC-MAZ-DIC', proveedor_id: 'PRV-MAZ', monto: 400000, nombre: 'Mar Azul' },
      { pacto_id: 'PAC-MPS-V1', proveedor_id: 'PRV-MPS', monto: 400000, nombre: 'Marpesca' },
      { pacto_id: 'PAC-EBI-V2', proveedor_id: 'PRV-EBI', monto: 300000, nombre: 'Ebisu' },
      { pacto_id: 'PAC-VIN-V2', proveedor_id: 'PRV-VIN', monto: 215430, nombre: 'La Vinoteca' },
      { pacto_id: 'PAC-COS-V1', proveedor_id: 'PRV-COS', monto: 200000, nombre: 'Logística Costera' },
      { pacto_id: 'PAC-VAL-V1', proveedor_id: 'PRV-VAL', monto: 200000, nombre: 'Valea Internacional' },
      { pacto_id: 'PAC-SEV-V1', proveedor_id: 'PRV-SEV', monto: 200000, nombre: 'Seven SpA (Pan)' },
      { pacto_id: 'PAC-HIE-V1', proveedor_id: 'PRV-HIE', monto: 150000, nombre: 'Hielo Escalona' }
    ]
  },
  '21/12/2026': {
    total: 3332669,
    fecha_prevista: '27/12/2026',
    nota: 'Abonos pactos 21–27/12/2026 · cuotas previstas 27/12/2026',
    items: [
      { pacto_id: 'PAC-VEI-CAL', proveedor_id: 'PRV-VEI', monto: 580000, nombre: 'Veit' },
      { pacto_id: 'PAC-KHA-V1', proveedor_id: 'PRV-KHA', monto: 500000, nombre: 'Khater Sharif' },
      { pacto_id: 'PAC-MAZ-DIC', proveedor_id: 'PRV-MAZ', monto: 400000, nombre: 'Mar Azul' },
      { pacto_id: 'PAC-MPS-V1', proveedor_id: 'PRV-MPS', monto: 400000, nombre: 'Marpesca' },
      { pacto_id: 'PAC-EBI-V2', proveedor_id: 'PRV-EBI', monto: 300000, nombre: 'Ebisu' },
      { pacto_id: 'PAC-VIN-V2', proveedor_id: 'PRV-VIN', monto: 215430, nombre: 'La Vinoteca' },
      { pacto_id: 'PAC-COS-V1', proveedor_id: 'PRV-COS', monto: 200000, nombre: 'Logística Costera' },
      { pacto_id: 'PAC-VAL-V1', proveedor_id: 'PRV-VAL', monto: 200000, nombre: 'Valea Internacional' },
      { pacto_id: 'PAC-SEV-V1', proveedor_id: 'PRV-SEV', monto: 200000, nombre: 'Seven SpA (Pan)' },
      { pacto_id: 'PAC-HIE-V1', proveedor_id: 'PRV-HIE', monto: 150000, nombre: 'Hielo Escalona' },
      { pacto_id: 'PAC-ASE-V1', proveedor_id: 'PRV-ASE', monto: 187239, nombre: 'Distribuidora de Artículos de Aseo' }
    ]
  }
};

function pactosCxpPactoCerradoSugerencia(pac) {
  if (!pac) return true;
  if (!pactosCxpIsPactoActivo(pac)) return true;
  var est = String(pac.estado || '');
  return est === 'saldado' || est === 'historico' || est === 'cerrado_trasladado';
}

function pactosCxpPactoNoProgramar(pac) {
  var txt = String((pac && pac.condiciones) || '') + ' ' + String((pac && pac.notas) || '');
  return /no programar/i.test(txt);
}

function pactosCxpPactoWeeklyMonto(pac) {
  if (!pac) return 0;
  if (pac.abono_sugerido != null && pac.abono_sugerido !== '') {
    var sug = Number(pac.abono_sugerido);
    if (!isNaN(sug) && sug > 0) return Math.round(sug);
  }
  var cond = String(pac.condiciones || '') + ' ' + String(pac.notas || '');
  var patterns = [
    /abonos?\s+semanales?\s+\$?\s*([\d\.]+)/i,
    /abono\s+semanal\s+\$?\s*([\d\.]+)/i,
    /cuota\s+semanal\s+(?:vigente\s+)?\$?\s*([\d\.]+)/i,
    /\$?\s*([\d\.]+)\s+semanales?/i,
    /cuotas?\s+presupuestadas\s+\$?\s*([\d\.]+)/i
  ];
  for (var i = 0; i < patterns.length; i++) {
    var m = cond.match(patterns[i]);
    if (!m) continue;
    var v = pactosCxpMoneyInput(m[1]);
    if (v > 0) return v;
  }
  return 0;
}

function pactosCxpCuotaSortWeek(a, b) {
  var byDate = pactosCxpCmpDate(a.fecha_prevista, b.fecha_prevista);
  if (byDate) return byDate;
  var na = Number(a.numero);
  var nb = Number(b.numero);
  if (isNaN(na)) na = 9999;
  if (isNaN(nb)) nb = 9999;
  if (na !== nb) return na - nb;
  return String(a.id || '').localeCompare(String(b.id || ''));
}

function pactosCxpCuotasPendientesPacto(pactoId) {
  return (pactosCxpD().cuotas || []).filter(function(c) {
    if (!c || c.pacto_id !== pactoId) return false;
    if (c.estado === 'saldada' || c.estado === 'pagada') return false;
    return pactosCxpCuotaSaldo(c) > 0;
  }).sort(pactosCxpCuotaSortWeek);
}

function pactosCxpPickCuotaSemana(pac, weekStart) {
  if (!pac) return null;
  var start = pactosCxpParseDate(weekStart);
  var end = pactosCxpParseDate(pactosCxpSundayOfMonday(weekStart));
  if (!start || !end) return null;
  var pending = pactosCxpCuotasPendientesPacto(pac.id);
  var inWeek = pending.filter(function(c) {
    var fd = pactosCxpParseDate(c.fecha_prevista);
    return fd && fd >= start && fd <= end;
  });
  if (inWeek.length) return inWeek[0];
  var undated = pending.filter(function(c) { return !pactosCxpParseDate(c.fecha_prevista); });
  if (undated.length) return undated[0];
  var overdue = pending.filter(function(c) {
    var fd = pactosCxpParseDate(c.fecha_prevista);
    return fd && fd < start;
  });
  if (overdue.length) return overdue[0];
  return null;
}

function pactosCxpWeekAbonoCatalog(weekStart) {
  pactosCxpEnsureState();
  var stored = pactosCxpD().semana_abonos && pactosCxpD().semana_abonos[weekStart];
  if (stored && Array.isArray(stored.items) && stored.items.length) return stored;
  return PACTOS_CXP_SEMANA_ABONOS_FIJAS[weekStart] || null;
}

function pactosCxpWeekAbonoPagadoMonto(pactoId, weekStart) {
  var start = pactosCxpParseDate(weekStart);
  var end = pactosCxpParseDate(pactosCxpSundayOfMonday(weekStart));
  var planPaid = 0;
  var plan = (pactosCxpD().planes_semanales || []).find(function(p) { return p.semana_inicio === weekStart; });
  if (plan) {
    (plan.lineas || []).forEach(function(L) {
      if (!L || L.pacto_id !== pactoId) return;
      if (L.status === 'confirmado_pagado' || L.status === 'confirmado_parcial') {
        planPaid += Number(L.monto_pagado) || Number(L.monto_planificado) || 0;
      }
    });
  }
  var abonoPaid = 0;
  (pactosCxpD().abonos || []).forEach(function(a) {
    if (!a || a.anulado || a.pacto_id !== pactoId) return;
    var fd = pactosCxpParseDate(a.fecha);
    if (fd && start && end && fd >= start && fd <= end) abonoPaid += Number(a.monto) || 0;
  });
  return Math.max(planPaid, abonoPaid);
}

function pactosCxpComputeWeekAbonoItems(weekStart) {
  var items = [];
  var start = pactosCxpParseDate(weekStart);
  var end = pactosCxpParseDate(pactosCxpSundayOfMonday(weekStart));
  if (!start || !end) return items;
  (pactosCxpD().pactos || []).forEach(function(pac) {
    if (pactosCxpPactoCerradoSugerencia(pac)) return;
    if (pactosCxpPactoNoProgramar(pac)) return;
    var paid = pactosCxpWeekAbonoPagadoMonto(pac.id, weekStart);
    var cuota = pactosCxpPickCuotaSemana(pac, weekStart);
    var monto = 0;
    var cuotaId = '';
    if (cuota) {
      monto = pactosCxpCuotaSaldo(cuota) || Number(cuota.importe) || 0;
      cuotaId = cuota.id;
    } else if (pac.sugerir_semanal !== false && pac.id !== 'PAC-ASE-V1') {
      var pendingDatedFuture = pactosCxpCuotasPendientesPacto(pac.id).some(function(c) {
        var fd = pactosCxpParseDate(c.fecha_prevista);
        return fd && fd > end;
      });
      if (pendingDatedFuture) return;
      monto = pactosCxpPactoWeeklyMonto(pac);
    }
    if (paid > 0 && monto <= 0) monto = paid;
    if (monto <= 0 && paid <= 0) return;
    items.push({
      pacto_id: pac.id,
      proveedor_id: pac.proveedor_id || '',
      monto: Math.round(monto || paid),
      cuota_id: cuotaId,
      nombre: pactosCxpPactoNombre(pac)
    });
  });
  return items;
}

function pactosCxpWeekAbonoItems(weekStart) {
  weekStart = weekStart || _pcxWeekStart || pactosCxpMondayOf(pactosCxpTodayCL());
  var catalog = pactosCxpWeekAbonoCatalog(weekStart);
  var raw = catalog ? (catalog.items || []) : pactosCxpComputeWeekAbonoItems(weekStart);
  var pm = pactosCxpProvMap();
  return raw.map(function(it) {
    var pac = pactosCxpFindPacto(it.pacto_id);
    var prov = pm[it.proveedor_id || (pac && pac.proveedor_id) || ''];
    var monto = Math.round(Number(it.monto) || 0);
    var paidAmt = pactosCxpWeekAbonoPagadoMonto(it.pacto_id, weekStart);
    var pagado = paidAmt >= monto && monto > 0;
    var nombre = it.nombre ||
      (prov && (prov.razon_social || prov.alias || prov.nombre)) ||
      (pac ? pactosCxpPactoNombre(pac) : it.pacto_id);
    return {
      pacto_id: it.pacto_id,
      proveedor_id: it.proveedor_id || (pac && pac.proveedor_id) || '',
      monto: monto,
      nombre: nombre,
      pagado: pagado,
      pagado_monto: paidAmt,
      pendiente: pagado ? 0 : Math.max(0, monto - paidAmt)
    };
  }).filter(function(it) { return it.pacto_id && it.monto > 0; });
}

function pactosCxpFechaCuotaSemana(weekStart) {
  var catalog = pactosCxpWeekAbonoCatalog(weekStart);
  if (catalog && catalog.fecha_prevista) return catalog.fecha_prevista;
  var today = pactosCxpTodayCL();
  var start = pactosCxpParseDate(weekStart);
  var end = pactosCxpParseDate(pactosCxpSundayOfMonday(weekStart));
  if (start && end && today >= start && today <= end) return pactosCxpFmtDate(today);
  if (start) {
    var fri = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 4);
    return pactosCxpFmtDate(fri);
  }
  return pactosCxpFmtDate(today);
}

function pactosCxpEnsureCuotaSemana(pac, monto, weekStart) {
  if (!pac || !(Number(monto) > 0)) return null;
  var existing = pactosCxpPickCuotaSemana(pac, weekStart);
  var fechaCat = pactosCxpFechaCuotaSemana(weekStart);
  if (existing && pactosCxpCuotaSaldo(existing) > 0) {
    if (fechaCat && existing.fecha_prevista !== fechaCat) existing.fecha_prevista = fechaCat;
    if (Math.round(Number(existing.importe) || 0) !== Math.round(monto) && pactosCxpCuotaSaldo(existing) === (Number(existing.importe) || 0)) {
      existing.importe = Math.round(monto);
      existing.saldo_cuota = Math.round(monto);
    }
    if (existing.estado === 'saldada' || existing.estado === 'pagada') {
      /* no reabrir pagadas */
    } else if (!existing.estado || existing.estado === 'por_definir') {
      existing.estado = 'programada';
    }
    return existing;
  }
  var d = pactosCxpD();
  var empty = (d.cuotas || []).filter(function(c) {
    if (!c || c.pacto_id !== pac.id) return false;
    if (c.estado === 'saldada' || c.estado === 'pagada') return false;
    if (pactosCxpCuotaSaldo(c) > 0) return false;
    var imp = Number(c.importe);
    return !c.importe || isNaN(imp) || imp <= 0;
  }).sort(pactosCxpCuotaSortWeek);
  var fecha = pactosCxpFechaCuotaSemana(weekStart);
  if (empty.length) {
    var fill = empty[0];
    fill.importe = Math.round(monto);
    fill.saldo_cuota = Math.round(monto);
    var catalogFecha = pactosCxpWeekAbonoCatalog(weekStart);
    if (catalogFecha && catalogFecha.fecha_prevista) fill.fecha_prevista = fecha;
    else if (!fill.fecha_prevista) fill.fecha_prevista = fecha;
    fill.estado = 'programada';
    return fill;
  }
  var maxN = 0;
  (d.cuotas || []).forEach(function(c) {
    if (!c || c.pacto_id !== pac.id) return;
    var n = Number(c.numero);
    if (!isNaN(n) && n > maxN) maxN = n;
  });
  var neu = {
    id: pactosCxpUid('CUO'),
    pacto_id: pac.id,
    proveedor_id: pac.proveedor_id || '',
    numero: maxN + 1,
    fecha_prevista: fecha,
    importe: Math.round(monto),
    saldo_cuota: Math.round(monto),
    estado: 'programada',
    nota: 'Abono semanal ' + weekStart
  };
  d.cuotas.push(neu);
  return neu;
}

function pactosCxpEnsureWeekAbonoCuotas() {
  var weekStart = _pcxWeekStart || pactosCxpMondayOf(pactosCxpTodayCL());
  var created = 0;
  pactosCxpWeekAbonoItems(weekStart).forEach(function(it) {
    if (it.pagado) return;
    var pac = pactosCxpFindPacto(it.pacto_id);
    if (!pac) return;
    var beforeLen = (pactosCxpD().cuotas || []).length;
    var beforePick = pactosCxpPickCuotaSemana(pac, weekStart);
    var cuota = pactosCxpEnsureCuotaSemana(pac, it.monto, weekStart);
    var afterLen = (pactosCxpD().cuotas || []).length;
    if (cuota && (!beforePick || afterLen > beforeLen)) created++;
    if (pac.abono_sugerido == null || pac.abono_sugerido === '') pac.abono_sugerido = it.monto;
  });
  return created;
}

/** Semana 21–27/12/2026: conserva la lista ya guardada; si no hay, usa el catálogo. */
function pactosCxpEnsureSemana2127() {
  pactosCxpEnsureState();
  var weekStart = '21/12/2026';
  var catalog = PACTOS_CXP_SEMANA_ABONOS_FIJAS[weekStart];
  if (!catalog) return false;
  var d = pactosCxpD();
  if (!d.semana_abonos || typeof d.semana_abonos !== 'object') d.semana_abonos = {};
  var stored = d.semana_abonos[weekStart];
  var hasStored = !!(stored && Array.isArray(stored.items) && stored.items.length);
  if (!hasStored) d.semana_abonos[weekStart] = JSON.parse(JSON.stringify(catalog));
  var prevWeek = _pcxWeekStart;
  _pcxWeekStart = weekStart;
  pactosCxpEnsureWeekAbonoCuotas();
  _pcxWeekStart = prevWeek;
  return true;
}

function pactosCxpRenderWeekAbonos() {
  var boxes = document.querySelectorAll('[data-pcx-week-abonos]');
  if (!boxes.length) return;
  var weekStart = _pcxWeekStart || pactosCxpMondayOf(pactosCxpTodayCL());
  var weekEnd = pactosCxpSundayOfMonday(weekStart);
  var items = pactosCxpWeekAbonoItems(weekStart);
  var total = items.reduce(function(s, it) { return s + it.monto; }, 0);
  var pend = items.reduce(function(s, it) { return s + it.pendiente; }, 0);
  var paidN = items.filter(function(it) { return it.pagado; }).length;
  var money = function(n) { return typeof fmt === 'function' ? fmt(n) : String(n); };
  var rows = items.map(function(it) {
    var actions = it.pagado
      ? '<span class="pcx-badge pcx-st-confirmado_pagado">Pagado · ' + money(it.pagado_monto || it.monto) + '</span>'
      : '<button type="button" class="pcx-tap ok" onclick="pactosCxpAbonarSemanaPacto(\'' + esc(it.pacto_id) + '\')">Abono</button>';
    return '<article class="pcx-week-abono-row' + (it.pagado ? ' is-paid' : '') + '">' +
      '<div class="pcx-week-abono-main">' +
      '<div class="pcx-week-abono-name">' + esc(it.nombre) + '</div>' +
      '<div class="pcx-week-abono-sub">' + esc(it.pacto_id) + (it.pagado ? ' · cubierto esta semana' : ' · abono directo') + '</div>' +
      '</div>' +
      '<div class="pcx-week-abono-amt">' + money(it.monto) + '</div>' +
      '<div class="pcx-week-abono-act">' + actions + '</div>' +
      '</article>';
  }).join('') || '<div class="pcx-empty">Sin abonos de pactos para esta semana.</div>';
  var html =
    '<div class="pcx-week-abonos-head">' +
    '<div><div class="pcx-week-abonos-kicker">Abonos pactos esta semana</div>' +
    '<div class="pcx-week-abonos-range">' + esc(weekStart) + ' → ' + esc(weekEnd) + '</div></div>' +
    '<div class="pcx-week-abonos-tot">' +
    '<div><span>Lista</span><strong>' + money(total) + '</strong></div>' +
    '<div><span>Pagado</span><strong>' + paidN + '/' + items.length + '</strong></div>' +
    '<div><span>Falta abonar</span><strong>' + money(pend) + '</strong></div>' +
    '</div></div>' +
    '<p class="pcx-note">Abono registra el pago del pacto. La lista no entra sola al SAC: el ítem <b>Pactos proveedores</b> sigue lo pendiente y baja al pagar.</p>' +
    '<div class="pcx-week-abono-list">' + rows + '</div>';
  boxes.forEach(function(box) { box.innerHTML = html; });
}

var PCX_SAC_NOMBRE = 'Pactos proveedores';
var PCX_SAC_WEEK = '21/12/2026';

function pactosCxpSacWeekStart() {
  if (typeof sacPeriodBoundsYMD === 'function') {
    var b = sacPeriodBoundsYMD();
    if (b && b.start) return pactosCxpFromIsoDate(b.start);
  }
  return pactosCxpMondayOf(pactosCxpTodayCL());
}

function pactosCxpWeekPendienteSac(weekStart) {
  weekStart = weekStart || pactosCxpSacWeekStart();
  return Math.round(pactosCxpWeekAbonoItems(weekStart).reduce(function(s, it) {
    return s + (Number(it.pendiente) || 0);
  }, 0));
}

function pactosCxpIsSacItem(c) {
  return !!(c && (c._pcxSac || (String(c.nombre || '') === PCX_SAC_NOMBRE && c._pcxSac !== false && /abonos de pactos|pactos proveedores/i.test(String(c.nota || '')))));
}

function pactosCxpEnsureSacFlag(weekStart) {
  pactosCxpEnsureState();
  var d = pactosCxpD();
  if (!d.sacPactosEnviado || typeof d.sacPactosEnviado !== 'object') d.sacPactosEnviado = {};
  if (weekStart === PCX_SAC_WEEK) d.sacPactosEnviado[weekStart] = true;
  return !!d.sacPactosEnviado[weekStart];
}

function pactosCxpSyncSacItem(opts) {
  opts = opts || {};
  if (typeof sacGetCargas !== 'function' || typeof sacDataKey !== 'function') return false;
  var weekStart = pactosCxpSacWeekStart();
  if (!weekStart) return false;
  var catalog = pactosCxpWeekAbonoCatalog(weekStart);
  if (!catalog) return false;
  if (!pactosCxpEnsureSacFlag(weekStart) && weekStart !== PCX_SAC_WEEK) return false;
  var pend = pactosCxpWeekPendienteSac(weekStart);
  var keys = (typeof sacRelatedDataKeys === 'function') ? sacRelatedDataKeys() : [sacDataKey()];
  var changed = false;
  keys.forEach(function(key) {
    if (!state.sacCargas) state.sacCargas = {};
    if (!state.sacCargas[key]) state.sacCargas[key] = [];
    var cargas = state.sacCargas[key];
    var c = cargas.find(function(x) { return x && (x._pcxSac || x.nombre === PCX_SAC_NOMBRE); });
    if (!c) {
      if (weekStart !== PCX_SAC_WEEK) return;
      c = {
        id: 'sc_pcx_' + String(weekStart).replace(/\//g, ''),
        nombre: PCX_SAC_NOMBRE,
        cat: 'Proveedor',
        monto: pend,
        montoReal: null,
        estado: pend > 0 ? 'nopagado' : 'pagado',
        resp: (typeof currentUser !== 'undefined' && currentUser) ? currentUser : '',
        nota: 'Total pendiente de los abonos de pactos de esta semana. La lista no suma sola.',
        _pcxSac: true,
        pagadoParcial: 0
      };
      cargas.push(c);
      changed = true;
    } else {
      var nextEstado = pend > 0 ? 'nopagado' : 'pagado';
      if (c.nombre !== PCX_SAC_NOMBRE || c.monto !== pend || c.estado !== nextEstado || !c._pcxSac) {
        c.nombre = PCX_SAC_NOMBRE;
        c.cat = c.cat || 'Proveedor';
        c.monto = pend;
        c.estado = nextEstado;
        c.pagadoParcial = 0;
        c._pcxSac = true;
        c.nota = 'Total pendiente de los abonos de pactos de esta semana. La lista no suma sola.';
        if (typeof sacTouchCarga === 'function') sacTouchCarga(c);
        changed = true;
      }
    }
  });
  if (changed && !opts.silent && typeof markUnsaved === 'function') markUnsaved();
  if (changed && typeof sacRenderCargas === 'function' && typeof sacCalcAll === 'function' && !opts.silent) {
    try { sacRenderCargas(); sacCalcAll(); } catch (eRen) {}
  }
  return changed;
}

function pactosCxpGuardSacAction(c, accion) {
  if (!pactosCxpIsSacItem(c) && !(c && c._pcxSac)) return false;
  if (typeof notify === 'function') {
    notify('⚠ El ítem «Pactos proveedores» sigue el total pendiente de la lista. ' + (accion || 'Edítalo') + ' con Abono en Pactos.');
  }
  return true;
}

function pactosCxpOnSacRender() {
  try { pactosCxpEnsureSemana2127(); } catch (eSem) {}
  try { pactosCxpSyncSacItem({ silent: true }); } catch (eSync) {}
}

function pactosCxpProposeWeekFromActivePactos() {
  pactosCxpEnsureState();
  var start = pactosCxpParseDate(_pcxWeekStart);
  var end = pactosCxpParseDate(pactosCxpSundayOfMonday(_pcxWeekStart));
  if (!start || !end) {
    if (typeof notify === 'function') notify('⚠ Semana no válida');
    return;
  }
  var created = pactosCxpEnsureWeekAbonoCuotas();
  var items = pactosCxpWeekAbonoItems(_pcxWeekStart);
  var total = items.reduce(function(s, it) { return s + it.monto; }, 0);
  var pend = items.reduce(function(s, it) { return s + it.pendiente; }, 0);
  var money = function(n) { return typeof fmt === 'function' ? fmt(n) : String(n); };
  var msg = '✓ Abonos pactos esta semana: ' + items.length + ' · total ' + money(total) +
    ' · falta ' + money(pend) + '. Usa Abono en cada pacto.';
  if (created) msg += ' · cuotas de la semana listas';
  pactosCxpTouch(msg);
  pactosCxpRender();
  var box = document.querySelector('#pactos .pcx-panel[style*="block"] [data-pcx-week-abonos]') ||
    document.querySelector('[data-pcx-week-abonos]');
  if (box && typeof box.scrollIntoView === 'function') {
    try { box.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (eScr) {}
  }
}

function pactosCxpAbonarSemanaPacto(pactoId) {
  var items = pactosCxpWeekAbonoItems(_pcxWeekStart);
  var it = items.find(function(x) { return x.pacto_id === pactoId; });
  if (!it) { notify('⚠ Ese pacto no está en la lista de esta semana'); return; }
  if (it.pagado) { notify('Este pacto ya tiene abono esta semana'); return; }
  var pac = pactosCxpFindPacto(pactoId);
  if (!pac) { notify('⚠ Pacto no encontrado'); return; }
  var cuota = pactosCxpEnsureCuotaSemana(pac, it.monto, _pcxWeekStart);
  if (pac.abono_sugerido == null || pac.abono_sugerido === '') pac.abono_sugerido = it.monto;
  pactosCxpAbonarPacto(pactoId, it.monto, cuota ? cuota.id : '');
}

function pactosCxpTogglePactoActivo(pactoId, force) {
  var pa = pactosCxpFindPacto(pactoId);
  if (!pa) return;
  if (force === true || force === false) pa.activo = force;
  else pa.activo = !pactosCxpIsPactoActivo(pa);
  pactosCxpTouch(pa.activo ? ('✓ Pacto activo: ' + pactosCxpPactoNombre(pa)) : ('Pacto inactivo: ' + pactosCxpPactoNombre(pa)));
  pactosCxpRender();
}

/* ─── Abono directo a pacto (ledger) ─── */

function pactosCxpParseMoneyTokens(txt) {
  var out = [];
  String(txt || '').replace(/\$?\s*(\d{1,3}(?:\.\d{3})+|\d{4,9})/g, function(_, n) {
    var v = pactosCxpMoneyInput(n);
    if (v > 0) out.push(v);
    return _;
  });
  return out;
}

function pactosCxpPactoAbonosList(pactoId) {
  return (pactosCxpD().abonos || []).filter(function(a) {
    return a && !a.anulado && a.pacto_id === pactoId;
  });
}

function pactosCxpPactoAbonadoTotal(pactoId) {
  return pactosCxpPactoAbonosList(pactoId).reduce(function(s, a) {
    return s + (Number(a.monto) || 0);
  }, 0);
}

/**
 * Pacto marcado con saldo desconocido y sin saldo_calculado positivo.
 * Un saldo_inicial_pactado guardado en ese estado se ignora: antes se
 * rellenaba por error con la suma de los abonos anteriores.
 */
function pactosCxpPactoSaldoDesconocido(pa) {
  if (!pa || pa.saldo_estado !== 'desconocido') return false;
  var sal = pa.saldo_calculado != null && pa.saldo_calculado !== '' ? Number(pa.saldo_calculado) : 0;
  return !(sal > 0);
}

/** Total pactado original: saldo_inicial_pactado (congelado) o saldo actual + abonos ya hechos. */
function pactosCxpPactoOriginalTotal(pa) {
  if (!pa || pactosCxpPactoSaldoDesconocido(pa)) return 0;
  if (pa.saldo_inicial_pactado != null && pa.saldo_inicial_pactado !== '') {
    var ini = Number(pa.saldo_inicial_pactado);
    if (!isNaN(ini) && ini > 0) return ini;
  }
  if (pa.saldo_calculado == null || pa.saldo_calculado === '') return 0;
  var ab = pactosCxpPactoAbonadoTotal(pa.id);
  var sal = Number(pa.saldo_calculado);
  if (!isNaN(sal) && (sal > 0 || ab > 0)) return sal + ab;
  return 0;
}

/** Saldo conocido del pacto, o null si el total aún es desconocido. */
function pactosCxpPactoSaldoConocido(pa) {
  if (!pa || pactosCxpPactoSaldoDesconocido(pa)) return null;
  if (pa.saldo_calculado != null && pa.saldo_calculado !== '') {
    var s = Number(pa.saldo_calculado);
    if (!isNaN(s)) return Math.max(0, s);
  }
  var orig = 0;
  if (pa.saldo_inicial_pactado != null && pa.saldo_inicial_pactado !== '') {
    orig = Number(pa.saldo_inicial_pactado) || 0;
  }
  if (orig <= 0) return null;
  var paidCuotas = 0;
  (pactosCxpD().cuotas || []).forEach(function(c) {
    if (!c || c.pacto_id !== pa.id) return;
    var imp = Number(c.importe) || 0;
    if (imp <= 0) return;
    paidCuotas += Math.max(0, imp - pactosCxpCuotaSaldo(c));
  });
  var paidAbonoLibre = pactosCxpPactoAbonosList(pa.id).reduce(function(sum, a) {
    if (a && !a.cuota_id) return sum + (Number(a.monto) || 0);
    return sum;
  }, 0);
  return Math.max(0, orig - paidCuotas - paidAbonoLibre);
}

function pactosCxpPactoSaldoActual(pa) {
  var known = pactosCxpPactoSaldoConocido(pa);
  return known == null ? 0 : known;
}

function pactosCxpPactoSaldoTxt(pa) {
  var known = pactosCxpPactoSaldoConocido(pa);
  if (known == null) return 'Desconocido';
  return typeof fmt === 'function' ? fmt(known) : String(known);
}

function pactosCxpPactoRebajarSaldo(pac, paid) {
  if (!pac) return;
  var sal = pactosCxpPactoSaldoConocido(pac);
  if (sal == null) return;
  pac.saldo_calculado = Math.max(0, sal - (Number(paid) || 0));
  if (pac.saldo_calculado <= 0) {
    pac.saldo_estado = 'saldado';
    pac.estado = 'saldado';
  } else if (pac.saldo_estado === 'desconocido' || !pac.saldo_estado) {
    pac.saldo_estado = 'referencia';
  }
}

function pactosCxpPactoRestaurarSaldo(pac, paid) {
  if (!pac) return;
  var sal = pactosCxpPactoSaldoConocido(pac);
  if (sal == null) return;
  pac.saldo_calculado = sal + (Number(paid) || 0);
  if (pac.saldo_calculado > 0) {
    pac.saldo_estado = pac.saldo_estado === 'saldado' ? 'referencia' : (pac.saldo_estado || 'referencia');
    if (pac.estado === 'saldado') pac.estado = 'vigente';
  }
}

/**
 * Cuota que recibe el abono: la indicada, la de la semana si el pacto tiene
 * abono pendiente en ella, o la pendiente más antigua.
 */
function pactosCxpPactoNextCuota(pactoId, cuotaId) {
  var pending = pactosCxpCuotasPendientesPacto(pactoId);
  if (!pending.length) return null;
  var chosen = cuotaId ? pending.find(function(c) { return c.id === cuotaId; }) : null;
  if (chosen) return chosen;
  var weekStart = _pcxWeekStart || pactosCxpMondayOf(pactosCxpTodayCL());
  var weekHit = pactosCxpWeekAbonoItems(weekStart).find(function(it) {
    return it.pacto_id === pactoId && !it.pagado;
  });
  if (weekHit) {
    var weekCuota = pactosCxpPickCuotaSemana(pactosCxpFindPacto(pactoId), weekStart);
    if (weekCuota) return weekCuota;
  }
  return pending[0];
}

/** Monto sugerido: abono de la semana → abono_sugerido → próxima cuota → parseo de condiciones → min(saldo, típico). */
function pactosCxpPactoSuggestedAbono(pa) {
  if (!pa) return 0;
  var weekHit = pactosCxpWeekAbonoItems(_pcxWeekStart).find(function(it) {
    return it.pacto_id === pa.id && !it.pagado;
  });
  if (weekHit && weekHit.monto > 0) return weekHit.monto;
  if (pa.abono_sugerido != null && pa.abono_sugerido !== '') {
    var sug = Number(pa.abono_sugerido);
    if (!isNaN(sug) && sug > 0) return Math.round(sug);
  }
  var next = pactosCxpPactoNextCuota(pa.id);
  if (next) {
    var cs = pactosCxpCuotaSaldo(next) || Number(next.importe) || 0;
    if (cs > 0) return Math.round(cs);
  }
  var cond = String(pa.condiciones || '') + ' ' + String(pa.notas || '');
  var patterns = [
    /abonos?\s+semanales?\s+\$?\s*([\d\.]+)/i,
    /abono\s+semanal\s+\$?\s*([\d\.]+)/i,
    /cuota\s+semanal\s+(?:vigente\s+)?\$?\s*([\d\.]+)/i,
    /\$?\s*([\d\.]+)\s+semanales?/i,
    /(\d+)\s*[x×]\s*\$?\s*([\d\.]+)/i,
    /cuotas?\s+de\s+\$?\s*([\d\.]+)/i
  ];
  for (var i = 0; i < patterns.length; i++) {
    var m = cond.match(patterns[i]);
    if (!m) continue;
    var raw = m[2] != null ? m[2] : m[1];
    var v = pactosCxpMoneyInput(raw);
    if (v > 0) return v;
  }
  var tokens = pactosCxpParseMoneyTokens(cond).filter(function(v) {
    return v >= 50000 && v <= 2000000;
  });
  if (tokens.length) {
    // prefer modal / most common-looking weekly amounts
    tokens.sort(function(a, b) { return a - b; });
    return tokens[Math.floor(tokens.length / 2)] || tokens[0];
  }
  var sal = pactosCxpPactoSaldoActual(pa);
  return sal > 0 ? Math.min(sal, 200000) : 0;
}

function pactosCxpEnsurePactoOriginal(pa) {
  if (!pa || pactosCxpPactoSaldoDesconocido(pa)) return 0;
  if (pa.saldo_inicial_pactado != null && pa.saldo_inicial_pactado !== '' && Number(pa.saldo_inicial_pactado) > 0) {
    return Number(pa.saldo_inicial_pactado);
  }
  var orig = pactosCxpPactoOriginalTotal(pa);
  if (orig > 0) {
    pa.saldo_inicial_pactado = orig;
    pa.saldo_inicial_conocido = true;
  }
  return orig;
}

function pactosCxpAbonarPacto(pactoId, montoOpt, cuotaIdOpt) {
  var pa = pactosCxpFindPacto(pactoId);
  if (!pa) { notify('⚠ Pacto no encontrado'); return; }
  var orig = pactosCxpEnsurePactoOriginal(pa);
  var abonado = pactosCxpPactoAbonadoTotal(pactoId);
  var saldoKnown = pactosCxpPactoSaldoConocido(pa);
  var saldo = saldoKnown == null ? 0 : saldoKnown;
  var sugerido = Number(montoOpt) > 0 ? Math.round(Number(montoOpt)) : pactosCxpPactoSuggestedAbono(pa);
  if (sugerido <= 0 && saldo > 0) sugerido = saldo;
  var next = pactosCxpPactoNextCuota(pactoId, cuotaIdOpt);
  var nextHint = next
    ? ('Próx. cuota #' + (next.numero || '?') + ' · ' + (next.fecha_prevista || 's/fecha') + ' · ' +
      (typeof fmt === 'function' ? fmt(pactosCxpCuotaSaldo(next)) : String(pactosCxpCuotaSaldo(next))))
    : 'Sin cuotas pendientes (abono libre al saldo del pacto)';
  var p = pactosCxpProvMap()[pa.proveedor_id];
  pactosCxpModalOpen('Abono · ' + pactosCxpPactoNombre(pa),
    '<p class="pcx-hint">' + esc(pactosCxpProvLabel(p, pa.proveedor_id)) + '</p>' +
    '<div class="pcx-hint" style="display:grid;gap:4px;">' +
    '<div>Total pactado original: <b>' + esc(saldoKnown == null ? 'Desconocido' : (typeof fmt === 'function' ? fmt(orig) : String(orig))) + '</b></div>' +
    '<div>Ya abonado: <b>' + esc(typeof fmt === 'function' ? fmt(abonado) : String(abonado)) + '</b></div>' +
    '<div>Saldo actual: <b>' + esc(saldoKnown == null ? 'Desconocido' : (typeof fmt === 'function' ? fmt(saldo) : String(saldo))) + '</b></div>' +
    '<div>' + esc(nextHint) + '</div></div>' +
    '<label class="pcx-field">Monto a abonar<input id="pcx-e-abono-pacto" inputmode="numeric" value="' + esc(String(sugerido || '')) + '"></label>' +
    '<div class="pcx-chip-row">' +
    (sugerido ? ('<button type="button" class="pcx-chip sel" onclick="document.getElementById(\'pcx-e-abono-pacto\').value=\'' + sugerido + '\'">Sugerido</button>') : '') +
    (saldo ? ('<button type="button" class="pcx-chip" onclick="document.getElementById(\'pcx-e-abono-pacto\').value=\'' + saldo + '\'">Todo el saldo</button>') : '') +
    (sugerido && sugerido > 1 ? ('<button type="button" class="pcx-chip" onclick="document.getElementById(\'pcx-e-abono-pacto\').value=\'' + Math.round(sugerido / 2) + '\'">Mitad sugerido</button>') : '') +
    '</div>' +
    '<label class="pcx-field">Nota (opcional)<input id="pcx-e-abono-pacto-nota" placeholder="Ej. transferencia / semana"></label>' +
    '<p class="pcx-hint">' + (saldoKnown == null
      ? 'Confirmar registra el abono y el saldo del pacto sigue desconocido (≠ voucher bancario).'
      : 'Confirmar descuenta del total pactado original y queda en el historial de abonos (≠ voucher bancario).') + '</p>',
    function() {
      return pactosCxpAbonoPactoApply(pactoId, next ? next.id : '');
    },
    { okLabel: 'Abonar' });
}

function pactosCxpAbonoPactoApply(pactoId, cuotaIdOpt) {
  var pa = pactosCxpFindPacto(pactoId);
  if (!pa) { notify('⚠ Pacto no encontrado'); return false; }
  var amt = pactosCxpMoneyInput((document.getElementById('pcx-e-abono-pacto') || {}).value);
  var nota = String((document.getElementById('pcx-e-abono-pacto-nota') || {}).value || '').trim();
  if (amt <= 0) { notify('⚠ Monto inválido'); return false; }
  var orig = pactosCxpEnsurePactoOriginal(pa);
  var saldoAntes = pactosCxpPactoSaldoConocido(pa);
  if (saldoAntes != null && amt > saldoAntes) {
    notify('⚠ El abono no puede superar el saldo del pacto');
    return false;
  }
  var saldoDespues = saldoAntes == null ? null : Math.max(0, saldoAntes - amt);
  if (saldoAntes != null) {
    pa.saldo_calculado = saldoDespues;
    pa.saldo_estado = saldoDespues <= 0 ? 'saldado' : 'referencia';
    if (saldoDespues <= 0) pa.estado = 'saldado';
    else if (pa.estado === 'saldado') pa.estado = 'vigente';
  }

  var next = pactosCxpPactoNextCuota(pactoId, cuotaIdOpt);
  var cuotaId = '';
  var aplicadoCuota = 0;
  if (next) {
    var cSal = pactosCxpCuotaSaldo(next);
    aplicadoCuota = Math.min(amt, cSal);
    if (aplicadoCuota > 0) {
      next.saldo_cuota = Math.max(0, cSal - aplicadoCuota);
      if (next.saldo_cuota <= 0) next.estado = 'saldada';
      else if (next.saldo_cuota < (Number(next.importe) || cSal)) next.estado = 'parcial';
      cuotaId = next.id;
    }
  }

  var fecha = pactosCxpFmtDate(pactosCxpTodayCL());
  var pagoId = pactosCxpUid('PAG');
  var abonoId = pactosCxpUid('ABN');
  var d = pactosCxpD();
  d.pagos.push({
    id: pagoId,
    proveedor_id: pa.proveedor_id,
    fecha_bancaria: '',
    fecha_confirmacion: fecha,
    monto: amt,
    medio: 'abono_pacto',
    comprobante: '',
    fuente: 'abono_directo_pacto:' + pa.id,
    evidencia: 'abono_directo',
    nota: 'Abono pacto ' + pactosCxpPactoNombre(pa) + (nota ? ' · ' + nota : '')
  });
  d.aplicaciones.push({
    id: pactosCxpUid('APL'),
    pago_id: pagoId,
    cuota_id: cuotaId,
    factura_id: '',
    pacto_id: pa.id,
    monto_aplicado: amt,
    nota: 'Abono directo pacto' + (cuotaId ? (' · cuota ' + (next && next.numero || '')) : ''),
    estado_aplicacion: cuotaId ? 'aplicado_a_cuota' : 'aplicado_a_pacto'
  });
  d.abonos.push({
    id: abonoId,
    pacto_id: pa.id,
    proveedor_id: pa.proveedor_id,
    monto: amt,
    fecha: fecha,
    nota: nota,
    cuota_id: cuotaId,
    pago_id: pagoId,
    fuente: 'abono_directo_pacto',
    total_pactado_original: orig,
    saldo_antes: saldoAntes,
    saldo_despues: saldoDespues,
    anulado: false
  });

  pactosCxpTouch('✓ Abono ' + (typeof fmt === 'function' ? fmt(amt) : amt) +
    ' · ' + pactosCxpPactoNombre(pa) + ' · saldo ' + (saldoDespues == null ? 'Desconocido' : (typeof fmt === 'function' ? fmt(saldoDespues) : saldoDespues)));
  pactosCxpRender();
  return true;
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
    var nom = pactosCxpProvLabel(p, f.proveedor || f.rut_emisor || '—');
    var tipo = f.tipo_documento || 'factura';
    var pid = f.proveedor_id || '';
    var rutShow = (p && pactosCxpFmtRut(p.rut)) || pactosCxpFmtRut(f.rut_emisor) || f.rut_emisor || '—';
    return '<tr class="pcx-row-click ' + pactosCxpFacRowClass(f) + '" onclick="pactosCxpOpenProvDetail(\'' + esc(pid) + '\')"><td>' + esc(nom) + '</td><td>' + esc(tipo) + '</td><td>' + esc(f.folio) + '</td><td>' + esc(rutShow) + '</td><td>' + esc(pactosCxpDisplayDate(f.emision)) + '</td><td>' + esc(pactosCxpDisplayDate(f.vencimiento)) + '</td><td>' + esc(pactosCxpFacEstadoLabel(f)) + '</td><td style="text-align:right;">' + fmt(f.importe || 0) + '</td><td style="text-align:right;font-weight:700;">' + fmt(f.saldo || 0) + '</td><td>' + esc(f.clasificacion || '') + '</td></tr>';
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
  }).sort(function(a, b) {
    return b.weight - a.weight || String(pactosCxpProvFullName(a.p)).localeCompare(String(pactosCxpProvFullName(b.p)), 'es');
  });

  tb.innerHTML = rows.map(function(r) {
    var alias = String(r.p.alias || '').trim();
    var razon = String(r.p.razon_social || '').trim();
    var showAlias = alias && razon && alias.toLowerCase() !== razon.toLowerCase();
    return '<tr class="pcx-row-click" onclick="pactosCxpOpenProvDetail(\'' + esc(r.p.id) + '\')">' +
      '<td><div style="font-weight:700;">' + esc(pactosCxpProvFullName(r.p)) + '</div>' +
      (showAlias ? '<div style="font-size:10px;color:#64748b;">Alias: ' + esc(alias) + '</div>' : '') + '</td>' +
      '<td>' + esc(pactosCxpFmtRut(r.p.rut) || '—') + '</td>' +
      '<td style="text-align:center;">' + r.st.pactos.length + '</td>' +
      '<td style="text-align:center;">' + r.st.cuotas.length + '</td>' +
      '<td style="text-align:center;">' + r.st.pagos.length + '</td>' +
      '<td style="text-align:center;">' + r.st.facsSaldo.length + '</td>' +
      '<td><button type="button" class="pcx-link-btn" onclick="event.stopPropagation();pactosCxpOpenProvDetail(\'' + esc(r.p.id) + '\')">Ficha</button></td>' +
      '</tr>';
  }).join('') || '<tr><td colspan="7" style="color:var(--text-faint);">Sin proveedores. Importa la semilla o crea uno.</td></tr>';
}

function pactosCxpRenderProvDetail(provId) {
  var detWrap = document.getElementById('pcx-por-prov-detail');
  if (detWrap) detWrap.setAttribute('data-prov-id', provId || '');
  try { pactosCxpBindDetFacFilt(); } catch (eBindDet) {}
  var pm = pactosCxpProvMap();
  var p = pm[provId];
  var head = document.getElementById('pcx-prov-detail-head');
  if (head) {
    if (p) {
      head.innerHTML = pactosCxpProvHeaderHtml(p);
    } else {
      head.textContent = 'Proveedor ' + provId;
    }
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
      '<button type="button" class="pcx-tap" onclick="pactosCxpPdfOpen(\'proveedor\')">📑 PDF ficha</button>' +
      '<button type="button" class="pcx-tap danger" onclick="pactosCxpDeleteProveedor(\'' + esc(provId) + '\')">Eliminar</button>' +
      '</div>' +
      '<div class="pcx-ficha-meta">' +
      '<div><b>Razón social</b> ' + esc(p.razon_social || '—') + '</div>' +
      '<div><b>Alias</b> ' + esc(p.alias || '—') + '</div>' +
      '<div><b>RUT</b> ' + esc(pactosCxpFmtRut(p.rut) || '—') + (p.rut_verificado ? ' ✓' : '') + '</div>' +
      '<div><b>Notas</b> ' + esc(p.notas || '—') + '</div>' +
      '<div class="pcx-note">Corriente abiertas: ' + st.facsCorriente.length + ' · Pactadas c/ saldo: ' + st.facsPactada.length + ' (no sumar ambas en el mismo plan). Usa «+ Carrito» o «+ Prog.» en cada folio.</div>' +
      '</div>';
  }

  var tbP = document.getElementById('pcx-det-pactos');
  if (tbP) {
    tbP.innerHTML = st.pactos.map(function(pa) {
      var orig = pactosCxpPactoOriginalTotal(pa);
      var abonado = pactosCxpPactoAbonadoTotal(pa.id);
      var saldoKnown = pactosCxpPactoSaldoConocido(pa);
      var saldoTxt = saldoKnown == null
        ? 'Desconocido'
        : (fmt(saldoKnown) +
          '<div style="font-size:10px;color:#64748b;font-weight:600;">Orig. ' + fmt(orig) + ' · Abonado ' + fmt(abonado) + '</div>');
      var act = pactosCxpIsPactoActivo(pa);
      var sug = pactosCxpPactoSuggestedAbono(pa);
      return '<tr class="' + (act ? '' : 'pcx-pacto-inactive-row') + '"><td>' +
        '<div style="font-weight:700;">' + esc(pactosCxpPactoNombre(pa)) + '</div>' +
        '<div style="font-size:10px;color:#64748b;">' + esc(pa.id) + ' · v' + esc(pa.version) +
        (sug ? (' · sug. ' + fmt(sug)) : '') + '</div></td>' +
        '<td><span class="pcx-badge ' + (act ? 'pcx-badge-activo' : 'pcx-badge-inactivo') + '">' + (act ? 'Activo' : 'Inactivo') + '</span> · ' + esc(pa.estado) + '</td>' +
        '<td>' + saldoTxt + '</td><td style="font-size:10px;">' + esc(pa.condiciones || '') +
        '</td><td style="white-space:nowrap;">' +
        '<button type="button" class="pcx-link-btn" onclick="pactosCxpAbonarPacto(\'' + esc(pa.id) + '\')">Abono</button> ' +
        '<button type="button" class="pcx-link-btn" onclick="pactosCxpTogglePactoActivo(\'' + esc(pa.id) + '\')">' + (act ? 'Desactivar' : 'Activar') + '</button> ' +
        '<button type="button" class="pcx-link-btn" onclick="pactosCxpEditPacto(\'' + esc(provId) + '\',\'' + esc(pa.id) + '\')">Editar</button> ' +
        '<button type="button" class="pcx-link-btn" onclick="pactosCxpEditCuota(\'' + esc(pa.id) + '\',null)">+ Cuota</button></td></tr>';
    }).join('') || '<tr><td colspan="5" style="color:var(--text-faint);">Sin pactos</td></tr>';
  }

  var tbC = document.getElementById('pcx-det-cuotas');
  if (tbC) {
    var cuotas = st.cuotas.slice().sort(pactosCxpCuotaSortWeek);
    tbC.innerHTML = cuotas.map(function(c) {
      var sal = pactosCxpCuotaSaldo(c);
      return '<tr><td>' + esc(c.pacto_id) + '</td><td style="text-align:center;">' + esc(c.numero) + '</td><td>' + esc(c.fecha_prevista || '—') +
        '</td><td style="text-align:right;">' + fmt(c.importe || 0) + '</td><td style="text-align:right;font-weight:700;">' + fmt(sal) +
        '</td><td>' + esc(c.estado) + '</td><td><button type="button" class="pcx-link-btn" onclick="pactosCxpEditCuota(\'' + esc(c.pacto_id) + '\',\'' + esc(c.id) + '\')">✎</button> ' +
        '<button type="button" class="pcx-link-btn" onclick="pactosCxpDeleteCuota(\'' + esc(c.id) + '\')">🗑</button></td></tr>';
    }).join('') || '<tr><td colspan="7" style="color:var(--text-faint);">Sin cuotas</td></tr>';
  }

  pactosCxpRenderProvDetailFacs(provId);

  var tbA = document.getElementById('pcx-det-abonos');
  if (tbA) {
    var abonosProv = (d.abonos || []).filter(function(a) {
      return a && !a.anulado && a.proveedor_id === provId;
    }).sort(function(a, b) {
      return pactosCxpCmpDate(a.fecha, b.fecha, true) || String(b.id || '').localeCompare(String(a.id || ''));
    });
    tbA.innerHTML = abonosProv.map(function(a) {
      var pac = pactosCxpFindPacto(a.pacto_id);
      return '<tr><td>' + esc(a.fecha || '—') + '</td><td>' + esc(pactosCxpPactoNombre(pac) || a.pacto_id || '—') +
        '</td><td style="text-align:right;font-weight:700;">' + fmt(a.monto || 0) +
        '</td><td style="text-align:right;">' + fmt(a.saldo_despues != null ? a.saldo_despues : 0) +
        '</td><td style="font-size:10px;">' + esc(a.nota || '') + '</td></tr>';
    }).join('') || '<tr><td colspan="5" style="color:var(--text-faint);">Sin abonos a pactos</td></tr>';
  }

  var tbG = document.getElementById('pcx-det-pagos');
  if (tbG) {
    var pagos = st.pagos.slice().sort(function(a, b) {
      return pactosCxpCmpDate(a.fecha_confirmacion, b.fecha_confirmacion, true);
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

function pactosCxpModalOpen(title, bodyHtml, onOk, opts) {
  opts = opts || {};
  var m = document.getElementById('pcxEditModal');
  if (!m) return;
  set('pcx-edit-title', title || 'Editar');
  var body = document.getElementById('pcx-edit-body');
  if (body) body.innerHTML = bodyHtml || '';
  var okBtn = m.querySelector('.cred-modal-ok');
  if (okBtn) {
    okBtn.textContent = opts.okLabel || 'Guardar';
    okBtn.style.display = opts.hideOk ? 'none' : '';
  }
  _pcxEditCtx = { onOk: onOk, opts: opts };
  m.classList.add('open');
}

function pactosCxpModalClose() {
  var m = document.getElementById('pcxEditModal');
  if (m) {
    m.classList.remove('open');
    var okBtn = m.querySelector('.cred-modal-ok');
    if (okBtn) {
      okBtn.textContent = 'Guardar';
      okBtn.style.display = '';
    }
  }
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

function pactosCxpDocVencPreset(days) {
  var emiIso = (document.getElementById('pcx-e-emi') || {}).value || '';
  var base = emiIso ? pactosCxpParseDate(pactosCxpFromIsoDate(emiIso)) : pactosCxpTodayCL();
  if (!base) base = pactosCxpTodayCL();
  var venc = pactosCxpAddDays(base, days);
  var iso = pactosCxpToIsoDate(venc);
  var vencEl = document.getElementById('pcx-e-venc');
  var wrap = document.getElementById('pcx-e-venc-wrap');
  if (vencEl) vencEl.value = iso;
  if (wrap) wrap.style.display = 'none';
  document.querySelectorAll('#pcx-e-venc-presets .pcx-chip').forEach(function(btn) {
    btn.classList.toggle('sel', String(btn.getAttribute('data-days')) === String(days));
  });
  var other = document.getElementById('pcx-e-venc-other');
  if (other) other.classList.remove('sel');
}

function pactosCxpDocVencOther() {
  var wrap = document.getElementById('pcx-e-venc-wrap');
  if (wrap) wrap.style.display = '';
  document.querySelectorAll('#pcx-e-venc-presets .pcx-chip').forEach(function(btn) {
    btn.classList.remove('sel');
  });
  var other = document.getElementById('pcx-e-venc-other');
  if (other) other.classList.add('sel');
  var vencEl = document.getElementById('pcx-e-venc');
  if (vencEl) {
    try { vencEl.focus(); vencEl.showPicker && vencEl.showPicker(); } catch (e) {}
  }
}

function pactosCxpEditDocumento(provId, facId) {
  var p = pactosCxpProvMap()[provId];
  var f = facId ? pactosCxpFindFac(facId) : null;
  var isNew = !f;
  var todayIso = pactosCxpToIsoDate(pactosCxpTodayCL());
  var emiIso = f && f.emision ? pactosCxpToIsoDate(f.emision) : todayIso;
  var vencIso = f && f.vencimiento ? pactosCxpToIsoDate(f.vencimiento) : '';
  var saldoHint = isNew
    ? '<p class="pcx-hint">Nueva factura queda <b>no pagada</b>: el saldo = valor total hasta que la pagues con el carrito (o Abono).</p>'
    : '<p class="pcx-hint">Saldo actual: <b>' + esc(typeof fmt === 'function' ? fmt(f.saldo || 0) : String(f.saldo || 0)) +
      '</b>. El valor total no cambia el saldo ya abonado; usa Abono / carrito / NC.</p>';
  pactosCxpModalOpen(isNew ? 'Nuevo documento' : 'Editar documento',
    '<label class="pcx-field">Tipo<select id="pcx-e-tipo"><option value="factura"' + (!f || f.tipo_documento === 'factura' ? ' selected' : '') + '>Factura</option>' +
    '<option value="guia"' + (f && f.tipo_documento === 'guia' ? ' selected' : '') + '>Guía</option>' +
    '<option value="nota_credito"' + (f && f.tipo_documento === 'nota_credito' ? ' selected' : '') + '>Nota de crédito</option></select></label>' +
    '<label class="pcx-field">Folio<input id="pcx-e-folio" value="' + esc(f && f.folio || '') + '" inputmode="numeric"></label>' +
    '<label class="pcx-field">RUT emisor<input id="pcx-e-rut" value="' + esc(f && f.rut_emisor || (p && p.rut) || '') + '"></label>' +
    '<label class="pcx-field">Fecha emisión<input type="date" id="pcx-e-emi" value="' + esc(emiIso) + '"></label>' +
    '<div class="pcx-field" style="margin-bottom:4px;">Vencimiento</div>' +
    '<div class="pcx-chip-row" id="pcx-e-venc-presets">' +
    '<button type="button" class="pcx-chip" data-days="0" onclick="pactosCxpDocVencPreset(0)">Al día</button>' +
    '<button type="button" class="pcx-chip" data-days="7" onclick="pactosCxpDocVencPreset(7)">7 días</button>' +
    '<button type="button" class="pcx-chip" data-days="15" onclick="pactosCxpDocVencPreset(15)">15 días</button>' +
    '<button type="button" class="pcx-chip" data-days="30" onclick="pactosCxpDocVencPreset(30)">30 días</button>' +
    '<button type="button" class="pcx-chip" id="pcx-e-venc-other" onclick="pactosCxpDocVencOther()">Otro</button>' +
    '</div>' +
    '<label class="pcx-field" id="pcx-e-venc-wrap" style="' + (vencIso ? '' : 'display:none;') + '">Fecha vencimiento' +
    '<input type="date" id="pcx-e-venc" value="' + esc(vencIso) + '"></label>' +
    '<label class="pcx-field">Valor total<input id="pcx-e-total" inputmode="numeric" placeholder="Ej. 150000" value="' +
      esc(f ? String(f.importe || 0) : '') + '"></label>' +
    saldoHint +
    '<label class="pcx-field">Clasificación<select id="pcx-e-clas"><option value="corriente"' + (!f || f.clasificacion !== 'pactada' ? ' selected' : '') + '>Corriente</option>' +
    '<option value="pactada"' + (f && f.clasificacion === 'pactada' ? ' selected' : '') + '>Pactada</option></select></label>',
    function() {
      var tipo = (document.getElementById('pcx-e-tipo') || {}).value || 'factura';
      var folio = String((document.getElementById('pcx-e-folio') || {}).value || '').trim();
      var rut = String((document.getElementById('pcx-e-rut') || {}).value || '').trim();
      var emi = pactosCxpFromIsoDate((document.getElementById('pcx-e-emi') || {}).value || '');
      var venc = pactosCxpFromIsoDate((document.getElementById('pcx-e-venc') || {}).value || '');
      var total = pactosCxpMoneyInput((document.getElementById('pcx-e-total') || {}).value);
      var clas = (document.getElementById('pcx-e-clas') || {}).value || 'corriente';
      if (!folio) { notify('⚠ Folio requerido'); return false; }
      if (!emi) { notify('⚠ Fecha de emisión requerida'); return false; }
      if (!venc) { notify('⚠ Elige vencimiento (Al día / 7 / 15 / 30 / Otro)'); return false; }
      if (total <= 0) { notify('⚠ Valor total inválido'); return false; }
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
          importe: total,
          saldo: total,
          estado: 'no_pagada',
          estado_lisa: 'Por vencer',
          clasificacion: clas,
          fuente: 'manual',
          clave: clave
        });
        pactosCxpTouch('✓ Documento creado · no pagado');
      } else {
        var oldImp = Number(f.importe) || 0;
        var oldSal = Number(f.saldo) || 0;
        f.tipo_documento = tipo; f.folio = folio; f.rut_emisor = rut;
        f.emision = emi; f.vencimiento = venc; f.importe = total;
        f.clasificacion = clas; f.clave = clave;
        // Si nunca se abonó (saldo == importe), sincronizar saldo al nuevo total.
        if (oldSal >= oldImp || oldSal === oldImp) f.saldo = total;
        else f.saldo = Math.min(oldSal, total);
        if (f.saldo <= 0) { f.estado = 'saldada'; f.estado_lisa = 'Pagada'; }
        else if (f.saldo < total) f.estado = 'parcial';
        else { f.estado = 'no_pagada'; }
        pactosCxpTouch('✓ Documento actualizado');
      }
      pactosCxpRender();
      return true;
    });
  if (!vencIso && isNew) pactosCxpDocVencPreset(30);
}

function pactosCxpAbonarFactura(facId) {
  var f = pactosCxpFindFac(facId);
  if (!f) { notify('⚠ Factura no encontrada'); return; }
  var sal = Number(f.saldo) || 0;
  if (sal <= 0) { notify('⚠ Sin saldo por abonar'); return; }
  var p = pactosCxpProvMap()[f.proveedor_id];
  pactosCxpModalOpen('Abono · F°' + (f.folio || ''),
    '<p class="pcx-hint">' + esc(pactosCxpProvLabel(p, f.proveedor || '')) +
    ' · Saldo: <b>' + esc(typeof fmt === 'function' ? fmt(sal) : String(sal)) + '</b></p>' +
    '<label class="pcx-field">Monto a abonar<input id="pcx-e-abono" inputmode="numeric" value="' + esc(String(sal)) + '"></label>' +
    '<div class="pcx-chip-row">' +
    '<button type="button" class="pcx-chip" onclick="document.getElementById(\'pcx-e-abono\').value=\'' + sal + '\'">Todo</button>' +
    '<button type="button" class="pcx-chip" onclick="document.getElementById(\'pcx-e-abono\').value=\'' + Math.round(sal / 2) + '\'">Mitad</button>' +
    '</div>' +
    '<div class="pcx-action-row">' +
    '<button type="button" class="pcx-tap" onclick="pactosCxpAbonoApply(\'' + esc(facId) + '\',\'cart\')">Al carrito</button>' +
    '<button type="button" class="pcx-tap ok" onclick="pactosCxpAbonoApply(\'' + esc(facId) + '\',\'now\')">Confirmar abono</button>' +
    '</div>' +
    '<p class="pcx-hint">«Al carrito» deja el monto en la semana. «Confirmar abono» rebaja el saldo ahora (≠ voucher bancario).</p>',
    null,
    { hideOk: true });
}

function pactosCxpAbonoApply(facId, mode) {
  var f = pactosCxpFindFac(facId);
  if (!f) { notify('⚠ Factura no encontrada'); return; }
  var sal = Number(f.saldo) || 0;
  var amt = pactosCxpMoneyInput((document.getElementById('pcx-e-abono') || {}).value);
  if (amt <= 0) { notify('⚠ Monto inválido'); return; }
  if (amt > sal) { notify('⚠ El abono no puede superar el saldo'); return; }
  if (mode === 'cart') {
    var existing = pactosCxpFindCartLineByFac(facId);
    if (existing) {
      existing.monto_planificado = amt;
      existing.concepto = (f.tipo_documento || 'factura') + ' ' + f.folio + ' · abono';
      existing.status = 'programado';
      pactosCxpTouch('✓ Abono en carrito · ' + (typeof fmt === 'function' ? fmt(amt) : amt));
    } else {
      pactosCxpAddLineToPlan({
        proveedor_id: f.proveedor_id,
        factura_id: f.id,
        concepto: (f.tipo_documento || 'factura') + ' ' + f.folio + ' · abono',
        monto_planificado: amt,
        origen: 'abono_parcial'
      });
      pactosCxpTouch('✓ Abono en carrito · ' + (typeof fmt === 'function' ? fmt(amt) : amt));
    }
    pactosCxpModalClose();
    pactosCxpRender();
    return;
  }
  // Confirmar ahora: pago + aplicación + rebaja
  var plan = pactosCxpGetOrCreatePlan(_pcxWeekStart || pactosCxpMondayOf(pactosCxpTodayCL()));
  var line = pactosCxpFindCartLineByFac(facId);
  if (!line) {
    line = pactosCxpAddLineToPlan({
      proveedor_id: f.proveedor_id,
      factura_id: f.id,
      concepto: (f.tipo_documento || 'factura') + ' ' + f.folio + ' · abono',
      monto_planificado: amt,
      origen: 'abono_parcial',
      silent: true
    });
  } else {
    line.monto_planificado = amt;
  }
  if (!line) { notify('⚠ No se pudo crear la línea'); return; }
  var res = pactosCxpApplyConfirmToLine(line, plan, {
    paid: amt,
    mode: amt >= sal ? 'pagado' : 'parcial'
  });
  if (!res) { notify('⚠ No se aplicó el abono'); return; }
  pactosCxpPruneProgramadas();
  pactosCxpModalClose();
  pactosCxpTouch('✓ Abono ' + (typeof fmt === 'function' ? fmt(amt) : amt) + ' · saldo rebajado');
  pactosCxpRender();
}

function pactosCxpNotaCredito(provId, facId) {
  var p = pactosCxpProvMap()[provId];
  var f = facId ? pactosCxpFindFac(facId) : null;
  var sal = f ? (Number(f.saldo) || 0) : 0;
  var todayIso = pactosCxpToIsoDate(pactosCxpTodayCL());
  pactosCxpModalOpen('Nota de crédito',
    '<p class="pcx-hint">' + esc(pactosCxpProvLabel(p, f && f.proveedor || '')) +
    (f ? (' · aplica a F°' + esc(f.folio) + ' · saldo ' + esc(typeof fmt === 'function' ? fmt(sal) : String(sal))) : '') +
    '</p>' +
    '<label class="pcx-field">Folio NC<input id="pcx-e-nc-folio" inputmode="numeric" placeholder="N° nota de crédito"></label>' +
    '<label class="pcx-field">Monto NC<input id="pcx-e-nc-monto" inputmode="numeric" value="' + esc(sal > 0 ? String(sal) : '') + '"></label>' +
    '<label class="pcx-field">Fecha<input type="date" id="pcx-e-nc-emi" value="' + esc(todayIso) + '"></label>' +
    '<label class="pcx-field">Glosa / motivo<input id="pcx-e-nc-nota" placeholder="Opcional"></label>' +
    '<p class="pcx-hint">Registra la NC y rebaja el saldo de la factura (máx. el saldo abierto).</p>',
    function() {
      var folio = String((document.getElementById('pcx-e-nc-folio') || {}).value || '').trim();
      var monto = pactosCxpMoneyInput((document.getElementById('pcx-e-nc-monto') || {}).value);
      var emi = pactosCxpFromIsoDate((document.getElementById('pcx-e-nc-emi') || {}).value || '') || pactosCxpFmtDate(pactosCxpTodayCL());
      var nota = String((document.getElementById('pcx-e-nc-nota') || {}).value || '').trim();
      if (!folio) { notify('⚠ Folio NC requerido'); return false; }
      if (monto <= 0) { notify('⚠ Monto NC inválido'); return false; }
      var rut = (f && f.rut_emisor) || (p && p.rut) || '';
      var clave = pactosCxpDocClave(rut, 'nota_credito', folio);
      if ((pactosCxpD().facturas || []).some(function(x) { return x.clave === clave; })) {
        notify('⚠ Ya existe esa NC (RUT+folio)'); return false;
      }
      var apply = f ? Math.min(monto, Number(f.saldo) || 0) : 0;
      pactosCxpD().facturas.push({
        id: pactosCxpUid('FAC'),
        proveedor_id: provId,
        proveedor: (p && p.alias) || (f && f.proveedor) || '',
        rut_emisor: rut,
        tipo_documento: 'nota_credito',
        folio: folio,
        emision: emi,
        vencimiento: emi,
        importe: monto,
        saldo: 0,
        estado: 'saldada',
        estado_lisa: 'Pagada',
        clasificacion: (f && f.clasificacion) || 'corriente',
        fuente: 'manual_nc',
        clave: clave,
        factura_ref_id: facId || '',
        factura_ref_folio: f ? f.folio : '',
        notas: nota
      });
      if (f && apply > 0) {
        f.saldo = Math.max(0, (Number(f.saldo) || 0) - apply);
        if (f.saldo <= 0) { f.estado = 'saldada'; f.estado_lisa = 'Pagada'; }
        else f.estado = 'parcial';
        f.notas = ((f.notas ? f.notas + ' | ' : '') + 'NC ' + folio + ' −' + apply).trim();
        var pagoId = pactosCxpUid('PAG');
        pactosCxpD().pagos.push({
          id: pagoId,
          proveedor_id: provId,
          fecha_bancaria: '',
          fecha_confirmacion: emi,
          monto: apply,
          medio: 'nota_credito',
          comprobante: folio,
          fuente: 'nc_manual',
          evidencia: 'nota_credito',
          nota: 'NC ' + folio + (nota ? ' · ' + nota : '')
        });
        pactosCxpD().aplicaciones.push({
          id: pactosCxpUid('APL'),
          pago_id: pagoId,
          cuota_id: '',
          factura_id: f.id,
          monto_aplicado: apply,
          nota: 'NC ' + folio,
          estado_aplicacion: 'aplicado_a_factura'
        });
      }
      pactosCxpTouch('✓ NC ' + folio + (apply ? (' · rebaja ' + (typeof fmt === 'function' ? fmt(apply) : apply)) : ''));
      pactosCxpRender();
      return true;
    },
    { okLabel: 'Aplicar NC' });
}

function pactosCxpEditPacto(provId, pactoId) {
  var pa = pactoId ? pactosCxpFindPacto(pactoId) : null;
  var isNew = !pa;
  var actChecked = isNew ? true : pactosCxpIsPactoActivo(pa);
  var saldoDesconocido = !isNew && pactosCxpPactoSaldoConocido(pa) == null;
  var salValue = '';
  if (pa && !saldoDesconocido) {
    if (pa.saldo_calculado != null) salValue = String(pa.saldo_calculado);
    else if (pa.saldo_inicial_pactado != null) salValue = String(pa.saldo_inicial_pactado);
  }
  pactosCxpModalOpen(isNew ? 'Nuevo pacto' : 'Editar pacto',
    '<label class="pcx-field">Nombre / etiqueta<input id="pcx-e-nombre" value="' + esc(pa && pa.nombre || '') + '" placeholder="Ej. Cuotas semanales Recuperos"></label>' +
    '<label class="pcx-field">Estado<select id="pcx-e-est">' +
    ['vigente', 'propuesta', 'por_conciliar', 'saldado', 'historico'].map(function(s) {
      return '<option value="' + s + '"' + ((pa && pa.estado === s) || (!pa && s === 'vigente') ? ' selected' : '') + '>' + s + '</option>';
    }).join('') + '</select></label>' +
    '<label class="pcx-field" style="flex-direction:row;align-items:center;gap:10px;">' +
    '<input type="checkbox" id="pcx-e-activo"' + (actChecked ? ' checked' : '') + '> Activo (entra en propuesta semanal)</label>' +
    '<label class="pcx-field">Saldo pactado / calculado<input id="pcx-e-sal" inputmode="numeric" value="' + esc(salValue) + '"></label>' +
    '<label class="pcx-field">Tipo calendario<select id="pcx-e-cal">' +
    ['manual', 'cuota_fija_semanal', 'cuota_fija_mensual', 'mixto'].map(function(s) {
      return '<option value="' + s + '"' + ((pa && pa.tipo_calendario === s) || (!pa && s === 'manual') ? ' selected' : '') + '>' + s + '</option>';
    }).join('') + '</select></label>' +
    '<label class="pcx-field">Condiciones<textarea id="pcx-e-cond" rows="3">' + esc(pa && pa.condiciones || '') + '</textarea></label>' +
    '<label class="pcx-field">Notas<input id="pcx-e-notas" value="' + esc(pa && pa.notas || '') + '"></label>' +
    '<p class="pcx-note">Los abonos de la semana se registran con Abono en la lista de arriba. Estado (vigente/saldado…) es el ciclo del acuerdo.</p>',
    function() {
      var nombre = String((document.getElementById('pcx-e-nombre') || {}).value || '').trim();
      var est = (document.getElementById('pcx-e-est') || {}).value || 'vigente';
      var activo = !!(document.getElementById('pcx-e-activo') || {}).checked;
      var sal = pactosCxpMoneyInput((document.getElementById('pcx-e-sal') || {}).value);
      var cal = (document.getElementById('pcx-e-cal') || {}).value || 'manual';
      var cond = String((document.getElementById('pcx-e-cond') || {}).value || '').trim();
      var notas = String((document.getElementById('pcx-e-notas') || {}).value || '').trim();
      if (isNew) {
        var id = pactosCxpUid('PAC');
        pactosCxpD().pactos.push({
          id: id,
          proveedor_id: provId,
          nombre: nombre,
          version: 1,
          reemplaza: '',
          fecha: pactosCxpFmtDate(pactosCxpTodayCL()),
          estado: est,
          activo: activo,
          saldo_inicial_pactado: sal || null,
          saldo_inicial_conocido: sal > 0,
          saldo_calculado: sal > 0 ? sal : null,
          saldo_estado: sal > 0 ? 'referencia' : 'desconocido',
          condiciones: cond,
          fuente: 'manual',
          tipo_calendario: cal,
          notas: notas,
          documentos_ids: []
        });
        pactosCxpTouch('✓ Pacto creado');
      } else {
        pa.nombre = nombre;
        pa.estado = est;
        pa.activo = activo;
        if (saldoDesconocido) {
          if (sal > 0) {
            pa.saldo_calculado = sal;
            pa.saldo_inicial_pactado = sal;
            pa.saldo_inicial_conocido = true;
            pa.saldo_estado = 'referencia';
          }
        } else {
          pa.saldo_calculado = sal;
          if (pa.saldo_estado === 'desconocido') pa.saldo_estado = 'referencia';
        }
        // No pisar el total pactado original si ya existe (los abonos descuentan del original).
        if (!saldoDesconocido && (pa.saldo_inicial_pactado == null || pa.saldo_inicial_pactado === '' || Number(pa.saldo_inicial_pactado) <= 0)) {
          pa.saldo_inicial_pactado = sal;
          pa.saldo_inicial_conocido = sal > 0;
        }
        pa.tipo_calendario = cal;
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
    return '<tr class="pcx-row-click" onclick="pactosCxpOpenProvDetail(\'' + esc(p.id) + '\')"><td style="font-weight:700;">' + esc(p.alias) + '</td><td>' + esc(p.razon_social) + '</td><td>' + esc(pactosCxpFmtRut(p.rut) || '—') + '</td><td style="text-align:center;">' + (p.rut_verificado ? '✓' : '—') + '</td><td style="font-size:10px;color:var(--text-muted);">' + esc(p.notas || '') + '</td><td><button type="button" class="pcx-link-btn" onclick="event.stopPropagation();pactosCxpOpenProvDetail(\'' + esc(p.id) + '\')">Ficha</button></td></tr>';
  }).join('') || '<tr><td colspan="6">—</td></tr>';
  pactosCxpFillProvSelect();
}

function pactosCxpRenderPactos() {
  var pm = pactosCxpProvMap();
  var cuotas = pactosCxpD().cuotas || [];
  var box = document.getElementById('pcx-pactos-cards');
  if (!box) return;
  var list = (pactosCxpD().pactos || []).slice().sort(function(a, b) {
    var actA = pactosCxpIsPactoActivo(a) ? 0 : 1;
    var actB = pactosCxpIsPactoActivo(b) ? 0 : 1;
    if (actA !== actB) return actA - actB;
    var na = pactosCxpProvFullName(pm[a.proveedor_id], a.proveedor_id);
    var nb = pactosCxpProvFullName(pm[b.proveedor_id], b.proveedor_id);
    return String(na).localeCompare(String(nb), 'es');
  });
  if (!list.length) {
    box.innerHTML = '<div class="pcx-empty">Sin pactos. Ábrelos desde la ficha del proveedor o importa la semilla.</div>';
    return;
  }
  box.innerHTML = list.map(function(p) {
    var prov = pm[p.proveedor_id];
    var pactCuotas = cuotas.filter(function(c) { return c.pacto_id === p.id; });
    var pend = pactCuotas.filter(function(c) { return pactosCxpCuotaSaldo(c) > 0 && c.estado !== 'saldada'; });
    var salPend = pend.reduce(function(s, c) { return s + pactosCxpCuotaSaldo(c); }, 0);
    var next = pactosCxpPactoNextCuota(p.id);
    var orig = pactosCxpPactoOriginalTotal(p);
    var abonado = pactosCxpPactoAbonadoTotal(p.id);
    var saldoTxt = pactosCxpPactoSaldoTxt(p);
    var act = pactosCxpIsPactoActivo(p);
    var sug = pactosCxpPactoSuggestedAbono(p);
    var resumenCuotas = pactCuotas.length
      ? (pend.length + ' pendientes / ' + pactCuotas.length + ' cuotas' + (next ? ' · próx. #' + (next.numero || '?') + ' ' + (next.fecha_prevista || 's/f') + ' · ' + fmt(pactosCxpCuotaSaldo(next)) : ''))
      : 'Sin cuotas';
    return '<article class="pcx-pacto-card' + (act ? '' : ' pcx-pacto-card-off') + '">' +
      '<div class="pcx-pacto-card-top">' +
      '<div class="pcx-pacto-card-prov">' + pactosCxpProvHeaderHtml(prov, p.proveedor_id) + '</div>' +
      '<div class="pcx-pacto-card-badges">' +
      '<span class="pcx-badge ' + (act ? 'pcx-badge-activo' : 'pcx-badge-inactivo') + '">' + (act ? 'Activo' : 'Inactivo') + '</span>' +
      '<span class="pcx-badge pcx-badge-estado">' + esc(p.estado || '—') + '</span>' +
      '</div></div>' +
      '<div class="pcx-pacto-card-title">' + esc(pactosCxpPactoNombre(p)) +
      '<span class="pcx-pacto-card-id"> · ' + esc(p.id) + ' · v' + esc(p.version) + '</span></div>' +
      '<div class="pcx-pacto-card-grid">' +
      '<div><span class="pcx-kpi-label">Saldo</span><div class="pcx-pacto-card-val">' + saldoTxt + '</div>' +
      '<div style="font-size:10px;color:#64748b;">Orig. ' + (pactosCxpPactoSaldoConocido(p) == null ? 'Desconocido' : fmt(orig)) + ' · Abon. ' + fmt(abonado) +
      (sug ? (' · Sug. ' + fmt(sug)) : '') + '</div></div>' +
      '<div><span class="pcx-kpi-label">Cuotas</span><div class="pcx-pacto-card-val" style="font-size:13px;">' + esc(resumenCuotas) + '</div></div>' +
      '<div><span class="pcx-kpi-label">Pendiente cuotas</span><div class="pcx-pacto-card-val">' + fmt(salPend) + '</div></div>' +
      '</div>' +
      (p.condiciones ? '<div class="pcx-pacto-card-cond">' + esc(p.condiciones) + '</div>' : '') +
      '<div class="pcx-line-actions" style="margin-top:10px;">' +
      '<button type="button" class="pcx-tap ok" onclick="pactosCxpAbonarPacto(\'' + esc(p.id) + '\')">Abono</button>' +
      '<button type="button" class="pcx-tap ' + (act ? 'mute' : 'ok') + '" onclick="pactosCxpTogglePactoActivo(\'' + esc(p.id) + '\')">' +
      (act ? 'Desactivar' : 'Activar') + '</button>' +
      '<button type="button" class="pcx-tap" onclick="pactosCxpEditPacto(\'' + esc(p.proveedor_id) + '\',\'' + esc(p.id) + '\')">✎ Editar</button>' +
      '<button type="button" class="pcx-tap" onclick="pactosCxpEditCuota(\'' + esc(p.id) + '\',null)">+ Cuota</button>' +
      '<button type="button" class="pcx-tap" onclick="pactosCxpOpenProvDetail(\'' + esc(p.proveedor_id) + '\')">Ficha proveedor</button>' +
      '</div></article>';
  }).join('');
}

function pactosCxpRenderPagos() {
  var pm = pactosCxpProvMap();
  var list = (pactosCxpD().pagos || []).slice().sort(function(a, b) {
    return pactosCxpCmpDate(a.fecha_confirmacion, b.fecha_confirmacion, true);
  });
  var lim = 150;
  var trunc = list.length > lim;
  if (trunc) list = list.slice(0, lim);
  var tb = document.getElementById('pcx-tbody-pagos');
  if (!tb) return;
  tb.innerHTML = list.map(function(p) {
    var prov = pm[p.proveedor_id];
    return '<tr class="pcx-row-click" onclick="pactosCxpOpenProvDetail(\'' + esc(p.proveedor_id) + '\')"><td>' + esc(p.id) + '</td><td>' + esc(pactosCxpProvLabel(prov, p.proveedor_id)) + '</td><td>' + esc(p.fecha_confirmacion || '—') + '</td><td>' + esc(p.fecha_bancaria || '—') + '</td><td style="text-align:right;font-weight:700;">' + fmt(p.monto || 0) + '</td><td>' + esc(p.evidencia || '') + '</td><td style="font-size:10px;">' + esc((p.fuente || '').slice(0, 80)) + '</td></tr>';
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
      var lab = pactosCxpProvFullName(p);
      var rut = pactosCxpFmtRut(p.rut);
      return '<option value="' + esc(p.id) + '">' + esc(lab + (rut ? ' · ' + rut : '')) + '</option>';
    }).join('');
    if (cur) sel.value = cur;
  });
}

/* ─── PDF ─── */

function pactosCxpPdfDefaultKindForView() {
  if (_pcxView === 'pagar') return 'carrito';
  if (_pcxView === 'semana') return 'plan_semana';
  if (_pcxView === 'facturas') return 'facturas';
  if (_pcxView === 'por_prov') return 'proveedor';
  if (_pcxView === 'pagos') return 'pagos';
  if (_pcxView === 'pactos') return 'pactos_lista';
  if (_pcxView === 'proveedores') return 'proveedores_lista';
  if (_pcxView === 'faltantes') return 'faltantes';
  return 'carrito';
}

function pactosCxpPdfVal(id, fallback) {
  var el = document.getElementById(id);
  if (!el) return fallback == null ? '' : fallback;
  if (el.type === 'checkbox') return !!el.checked;
  return el.value != null ? el.value : (fallback == null ? '' : fallback);
}

function pactosCxpPdfSetVal(id, value) {
  var el = document.getElementById(id);
  if (!el) return;
  if (el.type === 'checkbox') el.checked = !!value;
  else el.value = value == null ? '' : value;
}

function pactosCxpPdfInDateRange(dateStr, fromStr, toStr) {
  if (!fromStr && !toStr) return true;
  var d = pactosCxpParseDate(dateStr);
  if (!d) return !fromStr && !toStr;
  var key = pactosCxpDateKey(d);
  if (fromStr) {
    var f = pactosCxpParseDate(fromStr);
    if (f && key < pactosCxpDateKey(f)) return false;
  }
  if (toStr) {
    var t = pactosCxpParseDate(toStr);
    if (t && key > pactosCxpDateKey(t)) return false;
  }
  return true;
}

function pactosCxpPdfFiltHint(parts) {
  var txt = (parts || []).filter(Boolean).join(' · ');
  if (!txt) return '';
  return '<div class="print-sec"><div class="print-sec-title">Filtros aplicados</div><p style="font-size:11px;color:#34495e;line-height:1.5;margin:0;">' + esc(txt) + '</p></div>';
}

function pactosCxpPdfSyncFields() {
  var kind = pactosCxpPdfVal('pcx-pdf-kind', 'carrito');
  var showProv = ['carrito', 'pendientes', 'plan_semana', 'resultado_semana', 'facturas', 'proveedor', 'pagos', 'abonos', 'pactos_lista'].indexOf(kind) >= 0;
  var showEstado = kind === 'facturas' || kind === 'pendientes';
  var showScope = kind === 'carrito' || kind === 'pendientes';
  var showDates = kind === 'facturas' || kind === 'pagos' || kind === 'abonos';
  var showMonth = kind === 'plan_mensual';
  var showWeek = ['carrito', 'pendientes', 'plan_semana', 'resultado_semana'].indexOf(kind) >= 0;
  function vis(id, on) {
    var el = document.getElementById(id);
    if (el) el.style.display = on ? '' : 'none';
  }
  vis('pcx-pdf-row-prov', showProv);
  vis('pcx-pdf-row-estado', showEstado);
  vis('pcx-pdf-row-scope', showScope);
  vis('pcx-pdf-row-dates', showDates);
  vis('pcx-pdf-row-month', showMonth);
  vis('pcx-pdf-row-week', showWeek);
  var weekLbl = document.getElementById('pcx-pdf-week-lbl');
  if (weekLbl) {
    var plan = pactosCxpGetOrCreatePlan(_pcxWeekStart);
    weekLbl.textContent = (_pcxWeekStart || '—') + ' → ' + (plan.semana_fin || pactosCxpSundayOfMonday(_pcxWeekStart) || '—');
  }
}

function pactosCxpPdfOpen(kindOpt) {
  pactosCxpFillProvSelect();
  var kind = kindOpt || pactosCxpPdfDefaultKindForView();
  pactosCxpPdfSetVal('pcx-pdf-kind', kind);

  // Prefill from current view filters when useful
  if (kind === 'facturas') {
    var facFilt = document.getElementById('pcx-fac-filtro');
    var facProv = document.getElementById('pcx-fac-proveedor');
    if (facFilt) {
      var map = { no_pagadas: 'no_pagadas', pagadas: 'pagadas', parciales: 'parciales', vencidas: 'vencidas', corriente: 'corriente', pactada: 'pactadas', todas: 'todas' };
      pactosCxpPdfSetVal('pcx-pdf-estado', map[facFilt.value] || 'no_pagadas');
    }
    if (facProv && facProv.value) pactosCxpPdfSetVal('pcx-pdf-proveedor', facProv.value);
  }
  if (kind === 'proveedor' && _pcxProvDetailId) {
    pactosCxpPdfSetVal('pcx-pdf-proveedor', _pcxProvDetailId);
  }
  if (kind === 'carrito' || kind === 'pendientes') {
    var pactChk = document.getElementById('pcx-dash-pactadas');
    pactosCxpPdfSetVal('pcx-pdf-pactadas', !!(pactChk && pactChk.checked));
    pactosCxpPdfSetVal('pcx-pdf-scope', kind === 'pendientes' ? 'pendientes' : 'carrito');
    pactosCxpPdfSetVal('pcx-pdf-kind', 'carrito');
    kind = 'carrito';
  }
  if (kind === 'plan_mensual') {
    var now = pactosCxpTodayCL();
    pactosCxpPdfSetVal('pcx-pdf-year', String(now.getFullYear()));
    pactosCxpPdfSetVal('pcx-pdf-month', String(now.getMonth()));
  }

  pactosCxpPdfSyncFields();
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
  var kind = pactosCxpPdfVal('pcx-pdf-kind', 'carrito');
  var provId = pactosCxpPdfVal('pcx-pdf-proveedor', '');
  var d = pactosCxpD();
  var ts = new Date().toLocaleString('es-CL', { dateStyle: 'long', timeStyle: 'short' });
  var html = '';
  if (kind === 'carrito') html = pactosCxpPdfCarritoHtml(d, ts, provId);
  else if (kind === 'resultado_semana') html = pactosCxpPdfResultadoSemanaHtml(d, ts, provId);
  else if (kind === 'semana') html = pactosCxpPdfSemanaLegacyHtml(d, ts);
  else if (kind === 'facturas' || kind === 'por_estado') html = pactosCxpPdfFacturasHtml(d, ts, provId);
  else if (kind === 'proveedor') html = pactosCxpPdfProveedorHtml(d, ts, provId);
  else if (kind === 'pagos') html = pactosCxpPdfPagosHtml(d, ts, provId);
  else if (kind === 'abonos') html = pactosCxpPdfAbonosHtml(d, ts, provId);
  else if (kind === 'plan_mensual') html = pactosCxpPdfPlanMensualHtml(d, ts);
  else if (kind === 'pactos_lista') html = pactosCxpPdfPactosListaHtml(d, ts, provId);
  else if (kind === 'proveedores_lista') html = pactosCxpPdfProveedoresListaHtml(d, ts);
  else if (kind === 'faltantes') html = pactosCxpPdfFaltantesHtml(d, ts);
  else html = pactosCxpPdfPlanSemanaHtml(d, ts, provId);
  if (!html) return;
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

function pactosCxpPdfCarritoHtml(d, ts, provId) {
  var plan = pactosCxpGetOrCreatePlan(_pcxWeekStart);
  var pm = pactosCxpProvMap();
  var scope = pactosCxpPdfVal('pcx-pdf-scope', 'carrito');
  var includePactadas = !!pactosCxpPdfVal('pcx-pdf-pactadas', false);
  var filtParts = [
    'Semana ' + (plan.semana_inicio || _pcxWeekStart) + ' → ' + (plan.semana_fin || ''),
    scope === 'pendientes' ? 'Todas pendientes' : 'Solo carrito',
    includePactadas ? 'Incluye pactadas' : 'Sin pactadas',
    provId ? ('Proveedor ' + pactosCxpProvLabel(pm[provId], provId)) : 'Todos los proveedores'
  ];

  if (scope === 'pendientes') {
    var pending = (d.facturas || []).filter(function(f) {
      if ((Number(f.saldo) || 0) <= 0) return false;
      if (f.estado === 'saldada' || f.estado_lisa === 'Pagada') return false;
      if (!includePactadas && f.clasificacion === 'pactada') return false;
      if (provId && f.proveedor_id !== provId) return false;
      return true;
    });
    pending = pactosCxpSortFacs(pending, _pcxFacSort);
    var pendTotal = pending.reduce(function(s, f) { return s + (Number(f.saldo) || 0); }, 0);
    var pendRows = pending.slice(0, 200).map(function(f) {
      var prov = pm[f.proveedor_id];
      return '<tr><td>' + esc(pactosCxpProvLabel(prov, f.proveedor || f.proveedor_id)) + '</td><td>' + esc((f.tipo_documento || 'Fac.') + ' ' + f.folio) +
        '</td><td>' + esc(f.emision || '—') + '</td><td>' + esc(f.vencimiento || '—') +
        '</td><td style="text-align:right;">' + fmt(f.saldo || 0) + '</td><td>' + esc(f.clasificacion || '') + '</td></tr>';
    }).join('') || '<tr><td colspan="6">Sin pendientes</td></tr>';
    return '<div class="print-page"><div class="print-header"><div class="print-title">Pendientes por pagar — Pactos/CxP</div>' +
      '<div class="print-sub">' + esc(ts) + ' · ' + pending.length + ' folios · Saldo ' + fmt(pendTotal) + '</div></div>' +
      pactosCxpPdfFiltHint(filtParts) +
      '<div class="print-sec"><div class="print-sec-title">Facturas con saldo (máx. 200)</div>' +
      '<table class="print-table"><thead><tr><th>Proveedor</th><th>Documento</th><th>Emisión</th><th>Venc.</th><th>Saldo</th><th>Clasif.</th></tr></thead><tbody>' +
      pendRows + '</tbody></table></div></div>';
  }

  var cart = pactosCxpCartLines().filter(function(L) {
    return !provId || L.proveedor_id === provId;
  });
  var paid = (plan.lineas || []).filter(function(L) {
    if (!(L.status === 'confirmado_pagado' || L.status === 'confirmado_parcial')) return false;
    return !provId || L.proveedor_id === provId;
  });
  var cartTotal = cart.reduce(function(s, L) { return s + (Number(L.monto_planificado) || 0); }, 0);
  var paidTotal = paid.reduce(function(s, L) { return s + (Number(L.monto_pagado) || Number(L.monto_planificado) || 0); }, 0);
  var cartRows = cart.map(function(L) {
    var prov = pm[L.proveedor_id];
    return '<tr><td>' + esc(pactosCxpProvLabel(prov, L.proveedor_id)) + '</td><td>' + esc(L.concepto || '') +
      '</td><td>' + esc(L.origen || '') + '</td><td style="text-align:right;">' + fmt(L.monto_planificado) + '</td></tr>';
  }).join('') || '<tr><td colspan="4">Carrito vacío</td></tr>';
  var paidRows = paid.map(function(L) {
    var prov = pm[L.proveedor_id];
    return '<tr><td>' + esc(pactosCxpProvLabel(prov, L.proveedor_id)) + '</td><td>' + esc(L.concepto || '') +
      '</td><td style="text-align:right;">' + fmt(L.monto_pagado || 0) +
      '</td><td>' + esc(pactosCxpLineStatusLabel(L.status)) + '</td></tr>';
  }).join('') || '<tr><td colspan="4">Sin confirmaciones aún</td></tr>';
  return '<div class="print-page"><div class="print-header"><div class="print-title">Lista de pago / Carrito Pactos CxP</div>' +
    '<div class="print-sub">Semana ' + esc(plan.semana_inicio) + ' → ' + esc(plan.semana_fin) + ' · ' + esc(ts) +
    ' · Carrito ' + fmt(cartTotal) + ' · Ya confirmado ' + fmt(paidTotal) + '</div></div>' +
    pactosCxpPdfFiltHint(filtParts) +
    '<div class="print-sec"><div class="print-sec-title">Pendiente de confirmar (carrito) · ' + cart.length + ' ítems · ' + fmt(cartTotal) + '</div>' +
    '<table class="print-table"><thead><tr><th>Proveedor</th><th>Concepto / folio</th><th>Origen</th><th>Monto</th></tr></thead><tbody>' +
    cartRows + '</tbody></table></div>' +
    '<div class="print-sec"><div class="print-sec-title">Confirmado esta semana · ' + paid.length + ' · ' + fmt(paidTotal) + '</div>' +
    '<table class="print-table"><thead><tr><th>Proveedor</th><th>Concepto</th><th>Pagado</th><th>Status</th></tr></thead><tbody>' +
    paidRows + '</tbody></table></div>' +
    '<p style="font-size:10px;color:#64748b;">Confirmación Diego ≠ comprobante bancario. El carrito usa el mismo plan semanal (planes_semanales).</p></div>';
}

function pactosCxpPdfPlanSemanaHtml(d, ts, provId) {
  var plan = pactosCxpGetOrCreatePlan(_pcxWeekStart);
  var pm = pactosCxpProvMap();
  var lines = (plan.lineas || []).filter(function(L) { return !provId || L.proveedor_id === provId; });
  var totPlan = lines.reduce(function(s, L) { return s + (Number(L.monto_planificado) || 0); }, 0);
  var totPag = lines.reduce(function(s, L) {
    if (L.status === 'confirmado_pagado' || L.status === 'confirmado_parcial') return s + (Number(L.monto_pagado) || 0);
    return s;
  }, 0);
  var totProg = lines.reduce(function(s, L) {
    return L.status === 'programado' ? s + (Number(L.monto_planificado) || 0) : s;
  }, 0);
  var rows = lines.map(function(L) {
    var prov = pm[L.proveedor_id];
    return '<tr><td>' + esc(pactosCxpProvLabel(prov, L.proveedor_id)) + '</td><td>' + esc(L.concepto || '') +
      '</td><td>' + esc(L.origen) + '</td><td style="text-align:right;">' + fmt(L.monto_planificado) +
      '</td><td>' + esc(pactosCxpLineStatusLabel(L.status)) + '</td></tr>';
  }).join('') || '<tr><td colspan="5">Sin líneas</td></tr>';
  var filt = [
    'Semana ' + (plan.semana_inicio || '') + ' → ' + (plan.semana_fin || ''),
    provId ? ('Proveedor ' + pactosCxpProvLabel(pm[provId], provId)) : 'Todos'
  ];
  return '<div class="print-page"><div class="print-header"><div class="print-title">Plan semanal Pactos/CxP (simulación)</div>' +
    '<div class="print-sub">Semana ' + esc(plan.semana_inicio) + ' → ' + esc(plan.semana_fin) + ' · ' + esc(ts) +
    ' · Carga planificada ' + fmt(totPlan) + '</div></div>' +
    pactosCxpPdfFiltHint(filt) +
    '<div class="print-sec"><div class="print-sec-title">Líneas del plan</div>' +
    '<table class="print-table"><thead><tr><th>Proveedor</th><th>Concepto</th><th>Origen</th><th>Planificado</th><th>Status</th></tr></thead><tbody>' +
    rows + '</tbody></table></div>' +
    '<p style="font-size:10px;color:#64748b;">Confirmación Diego ≠ comprobante bancario. Totales filtrados: planificado ' + fmt(totPlan) +
    ' · ya pagado ' + fmt(totPag) + ' · aún programado ' + fmt(totProg) + '</p></div>';
}

function pactosCxpPdfResultadoSemanaHtml(d, ts, provId) {
  var plan = pactosCxpGetOrCreatePlan(_pcxWeekStart);
  var pm = pactosCxpProvMap();
  var lines = (plan.lineas || []).filter(function(L) { return !provId || L.proveedor_id === provId; });
  var totPag = lines.reduce(function(s, L) {
    if (L.status === 'confirmado_pagado' || L.status === 'confirmado_parcial') return s + (Number(L.monto_pagado) || 0);
    return s;
  }, 0);
  var rows = lines.map(function(L) {
    var prov = pm[L.proveedor_id];
    return '<tr><td>' + esc(pactosCxpProvLabel(prov, L.proveedor_id)) + '</td><td>' + esc(L.concepto || '') +
      '</td><td style="text-align:right;">' + fmt(L.monto_planificado) +
      '</td><td style="text-align:right;">' + fmt(L.monto_pagado || 0) +
      '</td><td>' + esc(pactosCxpLineStatusLabel(L.status)) + '</td></tr>';
  }).join('') || '<tr><td colspan="5">Sin líneas</td></tr>';
  var filt = [
    'Semana ' + (plan.semana_inicio || '') + ' → ' + (plan.semana_fin || ''),
    provId ? ('Proveedor ' + pactosCxpProvLabel(pm[provId], provId)) : 'Todos'
  ];
  return '<div class="print-page"><div class="print-header"><div class="print-title">Resultado semanal Pactos/CxP</div>' +
    '<div class="print-sub">Semana ' + esc(plan.semana_inicio) + ' → ' + esc(plan.semana_fin) + ' · ' + esc(ts) +
    ' · Confirmado pagado ' + fmt(totPag) + '</div></div>' +
    pactosCxpPdfFiltHint(filt) +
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
  var filt = pactosCxpPdfVal('pcx-pdf-estado', 'no_pagadas');
  var fromStr = pactosCxpPdfVal('pcx-pdf-from', '');
  var toStr = pactosCxpPdfVal('pcx-pdf-to', '');
  var pm = pactosCxpProvMap();
  var list = (d.facturas || []).filter(function(f) {
    if (provId && f.proveedor_id !== provId) return false;
    if (filt === 'pagadas') { if (pactosCxpFacGrupo(f) !== 'pagadas') return false; }
    else if (filt === 'parciales') { if (pactosCxpFacGrupo(f) !== 'parciales') return false; }
    else if (filt === 'vencidas') { if (!(pactosCxpFacGrupo(f) === 'vencidas' || f.estado_lisa === 'Vencida')) return false; }
    else if (filt === 'pactadas') { if (f.clasificacion !== 'pactada') return false; }
    else if (filt === 'corriente') { if (f.clasificacion === 'pactada') return false; }
    else if (filt === 'no_pagadas') { if (!((f.saldo || 0) > 0)) return false; }
    if (!pactosCxpPdfInDateRange(f.emision || f.vencimiento, fromStr, toStr)) return false;
    return true;
  });
  list = pactosCxpSortFacs(list, _pcxFacSort);
  var totalSaldo = list.reduce(function(s, f) { return s + (f.saldo || 0); }, 0);
  var byProv = {};
  list.forEach(function(f) {
    var k = f.proveedor_id || f.rut_emisor || '?';
    if (!byProv[k]) byProv[k] = { nom: pactosCxpProvLabel(pm[f.proveedor_id], f.proveedor || k), saldo: 0, n: 0 };
    byProv[k].saldo += f.saldo || 0;
    byProv[k].n++;
  });
  var provRows = Object.keys(byProv).map(function(k) {
    var x = byProv[k];
    return '<tr><td>' + esc(x.nom) + '</td><td style="text-align:center;">' + x.n + '</td><td style="text-align:right;">' + fmt(x.saldo) + '</td></tr>';
  }).join('') || '<tr><td colspan="3">—</td></tr>';
  var detRows = list.slice(0, 200).map(function(f) {
    var p = pm[f.proveedor_id];
    return '<tr><td>' + esc(pactosCxpProvLabel(p, f.proveedor)) + '</td><td>' + esc(f.tipo_documento || '') + '</td><td>' + esc(f.folio) +
      '</td><td>' + esc(f.emision || '—') + '</td><td>' + esc(f.vencimiento || '—') +
      '</td><td>' + esc(pactosCxpFacEstadoLabel(f)) + '</td><td style="text-align:right;">' + fmt(f.importe || 0) +
      '</td><td style="text-align:right;">' + fmt(f.saldo || 0) + '</td></tr>';
  }).join('') || '<tr><td colspan="8">Sin documentos</td></tr>';
  var filtParts = [
    'Estado: ' + filt.replace(/_/g, ' '),
    provId ? ('Proveedor ' + pactosCxpProvLabel(pm[provId], provId)) : 'Todos',
    fromStr ? ('Desde ' + fromStr) : '',
    toStr ? ('Hasta ' + toStr) : ''
  ];
  var tit = 'Facturas Lisa — ' + filt.replace(/_/g, ' ');
  return '<div class="print-page"><div class="print-header"><div class="print-title">Pactos / CxP — ' + esc(tit) + '</div><div class="print-sub">Aquí Jaime · ' + esc(ts) + ' · ' + list.length + ' folios · Saldo ' + fmt(totalSaldo) + '</div></div>' +
    pactosCxpPdfFiltHint(filtParts) +
    '<div class="print-sec"><div class="print-sec-title">Resumen por proveedor</div><table class="print-table"><thead><tr><th>Proveedor</th><th>#</th><th>Saldo</th></tr></thead><tbody>' + provRows + '</tbody></table></div>' +
    '<div class="print-sec"><div class="print-sec-title">Detalle (máx. 200)</div><table class="print-table"><thead><tr><th>Proveedor</th><th>Tipo</th><th>Folio</th><th>Emisión</th><th>Venc.</th><th>Estado</th><th>Importe</th><th>Saldo</th></tr></thead><tbody>' + detRows + '</tbody></table></div></div>';
}

function pactosCxpPdfProveedorHtml(d, ts, provId) {
  if (!provId) {
    if (typeof notify === 'function') notify('⚠ Elige un proveedor en el informe');
    return '';
  }
  var pm = pactosCxpProvMap();
  var p = pm[provId];
  var st = pactosCxpProvStats(provId);
  var pend = st.facsSaldo.slice().sort(function(a, b) { return pactosCxpFacAmt(b) - pactosCxpFacAmt(a); });
  var paid = st.facsAll.filter(function(f) { return pactosCxpFacGrupo(f) === 'pagadas'; });
  return '<div class="print-page"><div class="print-header"><div class="print-title">' + esc(pactosCxpProvFullName(p, provId)) + '</div>' +
    '<div class="print-sub">' + esc(pactosCxpProvLabel(p, '')) + ' · ' + esc(ts) + '</div></div>' +
    pactosCxpPdfFiltHint(['Ficha proveedor']) +
    '<div class="print-sec"><div class="print-sec-title">Pactos (' + st.pactos.length + ')</div><table class="print-table"><thead><tr><th>ID</th><th>Estado</th><th>Saldo ref.</th><th>Condiciones</th></tr></thead><tbody>' +
    (st.pactos.map(function(pa) {
      return '<tr><td>' + esc(pa.id) + '</td><td>' + esc(pa.estado) + '</td><td>' + esc(pa.saldo_estado || '') + ' ' + (pa.saldo_calculado != null ? fmt(pa.saldo_calculado) : '') +
        '</td><td style="font-size:10px;">' + esc((pa.condiciones || '').slice(0, 120)) + '</td></tr>';
    }).join('') || '<tr><td colspan="4">Sin pactos</td></tr>') + '</tbody></table></div>' +
    '<div class="print-sec"><div class="print-sec-title">Pendientes c/ saldo (' + pend.length + ')</div><table class="print-table"><thead><tr><th>Tipo</th><th>Folio</th><th>Emisión</th><th>Venc.</th><th>Clasif.</th><th>Saldo</th></tr></thead><tbody>' +
    (pend.slice(0, 80).map(function(f) {
      return '<tr><td>' + esc(f.tipo_documento || '') + '</td><td>' + esc(f.folio) + '</td><td>' + esc(f.emision || '—') + '</td><td>' + esc(f.vencimiento || '—') +
        '</td><td>' + esc(f.clasificacion || '') + '</td><td style="text-align:right;">' + fmt(f.saldo || 0) + '</td></tr>';
    }).join('') || '<tr><td colspan="6">Sin pendientes</td></tr>') + '</tbody></table></div>' +
    '<div class="print-sec"><div class="print-sec-title">Pagadas (muestra) · ' + paid.length + '</div><table class="print-table"><thead><tr><th>Tipo</th><th>Folio</th><th>Emisión</th><th>Importe</th></tr></thead><tbody>' +
    (paid.slice(0, 40).map(function(f) {
      return '<tr><td>' + esc(f.tipo_documento || '') + '</td><td>' + esc(f.folio) + '</td><td>' + esc(f.emision || '—') +
        '</td><td style="text-align:right;">' + fmt(f.importe || 0) + '</td></tr>';
    }).join('') || '<tr><td colspan="4">—</td></tr>') + '</tbody></table></div>' +
    '<div class="print-sec"><div class="print-sec-title">Cuotas (' + st.cuotas.length + ')</div><table class="print-table"><thead><tr><th>#</th><th>Fecha</th><th>Monto</th><th>Saldo</th><th>Estado</th></tr></thead><tbody>' +
    (st.cuotas.slice(0, 50).map(function(c) {
      return '<tr><td>' + esc(c.numero) + '</td><td>' + esc(c.fecha_prevista || '—') + '</td><td style="text-align:right;">' + fmt(c.importe || 0) +
        '</td><td style="text-align:right;">' + fmt(pactosCxpCuotaSaldo(c)) + '</td><td>' + esc(c.estado) + '</td></tr>';
    }).join('') || '<tr><td colspan="5">Sin cuotas</td></tr>') + '</tbody></table></div>' +
    '<div class="print-sec"><div class="print-sec-title">Pagos registrados (' + st.pagos.length + ')</div><table class="print-table"><thead><tr><th>Fecha conf.</th><th>F. bancaria</th><th>Monto</th><th>Evidencia</th></tr></thead><tbody>' +
    (st.pagos.slice(0, 40).map(function(pg) {
      return '<tr><td>' + esc(pg.fecha_confirmacion || '—') + '</td><td>' + esc(pg.fecha_bancaria || '—') +
        '</td><td style="text-align:right;">' + fmt(pg.monto || 0) + '</td><td>' + esc(pg.evidencia || '') + '</td></tr>';
    }).join('') || '<tr><td colspan="4">Sin pagos</td></tr>') + '</tbody></table></div></div>';
}

function pactosCxpPdfPagosHtml(d, ts, provId) {
  var fromStr = pactosCxpPdfVal('pcx-pdf-from', '');
  var toStr = pactosCxpPdfVal('pcx-pdf-to', '');
  var pm = pactosCxpProvMap();
  var list = (d.pagos || []).filter(function(p) {
    if (p.anulado) return false;
    if (provId && p.proveedor_id !== provId) return false;
    if (!pactosCxpPdfInDateRange(p.fecha_confirmacion || p.fecha_bancaria, fromStr, toStr)) return false;
    return true;
  }).sort(function(a, b) {
    return pactosCxpCmpDate(a.fecha_confirmacion, b.fecha_confirmacion, true);
  });
  var total = list.reduce(function(s, p) { return s + (Number(p.monto) || 0); }, 0);
  var rows = list.slice(0, 200).map(function(p) {
    var prov = pm[p.proveedor_id];
    return '<tr><td>' + esc(p.id) + '</td><td>' + esc(pactosCxpProvLabel(prov, p.proveedor_id)) +
      '</td><td>' + esc(p.fecha_confirmacion || '—') + '</td><td>' + esc(p.fecha_bancaria || '—') +
      '</td><td style="text-align:right;">' + fmt(p.monto || 0) + '</td><td>' + esc(p.evidencia || '') +
      '</td><td style="font-size:10px;">' + esc((p.fuente || '').slice(0, 60)) + '</td></tr>';
  }).join('') || '<tr><td colspan="7">Sin pagos</td></tr>';
  var filtParts = [
    provId ? ('Proveedor ' + pactosCxpProvLabel(pm[provId], provId)) : 'Todos',
    fromStr ? ('Desde ' + fromStr) : '',
    toStr ? ('Hasta ' + toStr) : ''
  ];
  return '<div class="print-page"><div class="print-header"><div class="print-title">Pagos confirmados — Pactos/CxP</div>' +
    '<div class="print-sub">' + esc(ts) + ' · ' + list.length + ' pagos · Total ' + fmt(total) + '</div></div>' +
    pactosCxpPdfFiltHint(filtParts) +
    '<div class="print-sec"><div class="print-sec-title">Detalle (máx. 200)</div>' +
    '<table class="print-table"><thead><tr><th>ID</th><th>Proveedor</th><th>Conf. Diego</th><th>F. bancaria</th><th>Monto</th><th>Evidencia</th><th>Fuente</th></tr></thead><tbody>' +
    rows + '</tbody></table></div>' +
    '<p style="font-size:10px;color:#64748b;">Confirmación Diego ≠ comprobante bancario.</p></div>';
}

function pactosCxpPdfAbonosHtml(d, ts, provId) {
  var fromStr = pactosCxpPdfVal('pcx-pdf-from', '');
  var toStr = pactosCxpPdfVal('pcx-pdf-to', '');
  var pm = pactosCxpProvMap();
  var list = (d.abonos || []).filter(function(a) {
    if (!a || a.anulado) return false;
    if (provId && a.proveedor_id !== provId) return false;
    if (!pactosCxpPdfInDateRange(a.fecha, fromStr, toStr)) return false;
    return true;
  }).sort(function(a, b) {
    return pactosCxpCmpDate(a.fecha, b.fecha, true) || String(b.id || '').localeCompare(String(a.id || ''));
  });
  var total = list.reduce(function(s, a) { return s + (Number(a.monto) || 0); }, 0);
  var rows = list.slice(0, 300).map(function(a) {
    var prov = pm[a.proveedor_id];
    var pac = pactosCxpFindPacto(a.pacto_id);
    return '<tr><td>' + esc(a.fecha || '—') + '</td><td>' + esc(pactosCxpProvLabel(prov, a.proveedor_id)) +
      '</td><td>' + esc(pactosCxpPactoNombre(pac) || a.pacto_id || '—') +
      '</td><td style="text-align:right;">' + fmt(a.monto || 0) +
      '</td><td style="text-align:right;">' + fmt(a.total_pactado_original || 0) +
      '</td><td style="text-align:right;">' + fmt(a.saldo_antes != null ? a.saldo_antes : 0) +
      '</td><td style="text-align:right;">' + fmt(a.saldo_despues != null ? a.saldo_despues : 0) +
      '</td><td style="font-size:10px;">' + esc(a.nota || '') + '</td></tr>';
  }).join('') || '<tr><td colspan="8">Sin abonos a pactos</td></tr>';
  var filtParts = [
    provId ? ('Proveedor ' + pactosCxpProvLabel(pm[provId], provId)) : 'Todos',
    fromStr ? ('Desde ' + fromStr) : '',
    toStr ? ('Hasta ' + toStr) : '',
    'Ledger abonos directos'
  ];
  return '<div class="print-page"><div class="print-header"><div class="print-title">Abonos a pactos — Pactos/CxP</div>' +
    '<div class="print-sub">' + esc(ts) + ' · ' + list.length + ' abonos · Total ' + fmt(total) + '</div></div>' +
    pactosCxpPdfFiltHint(filtParts) +
    '<div class="print-sec"><div class="print-sec-title">Historial (máx. 300)</div>' +
    '<table class="print-table"><thead><tr><th>Fecha</th><th>Proveedor</th><th>Pacto</th><th>Monto</th><th>Total orig.</th><th>Saldo antes</th><th>Saldo tras</th><th>Nota</th></tr></thead><tbody>' +
    rows + '</tbody></table></div>' +
    '<p style="font-size:10px;color:#64748b;">Cada abono descuenta del total pactado original. Confirmación operativa ≠ voucher bancario.</p></div>';
}

function pactosCxpPdfPlanMensualHtml(d, ts) {
  var year = parseInt(pactosCxpPdfVal('pcx-pdf-year', String((pactosCxpTodayCL()).getFullYear())), 10);
  var month0 = parseInt(pactosCxpPdfVal('pcx-pdf-month', String((pactosCxpTodayCL()).getMonth())), 10);
  if (isNaN(year)) year = (pactosCxpTodayCL()).getFullYear();
  if (isNaN(month0) || month0 < 0 || month0 > 11) month0 = (pactosCxpTodayCL()).getMonth();
  var weeks = pactosCxpMonthPlanSummary(year, month0);
  var totP = weeks.reduce(function(s, w) { return s + (w.planificado || 0); }, 0);
  var totG = weeks.reduce(function(s, w) { return s + (w.pagado || 0); }, 0);
  var totR = weeks.reduce(function(s, w) { return s + (w.programado || 0); }, 0);
  var monthNames = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  var rows = weeks.map(function(w) {
    return '<tr><td>' + esc(w.semana_inicio) + ' → ' + esc(w.semana_fin) +
      '</td><td style="text-align:right;">' + fmt(w.planificado) +
      '</td><td style="text-align:right;">' + fmt(w.pagado) +
      '</td><td style="text-align:right;">' + fmt(w.programado) + '</td></tr>';
  }).join('') || '<tr><td colspan="4">Sin planes semanales en este mes</td></tr>';
  return '<div class="print-page"><div class="print-header"><div class="print-title">Plan mensual Pactos/CxP</div>' +
    '<div class="print-sub">' + esc(monthNames[month0] + ' ' + year) + ' · ' + esc(ts) +
    ' · Planificado ' + fmt(totP) + ' · Confirmado ' + fmt(totG) + '</div></div>' +
    pactosCxpPdfFiltHint([monthNames[month0] + ' ' + year]) +
    '<div class="print-sec"><div class="print-sec-title">Semanas del mes</div>' +
    '<table class="print-table"><thead><tr><th>Semana</th><th>Planificado</th><th>Confirmado</th><th>Aún en plan</th></tr></thead><tbody>' +
    rows + '</tbody></table></div>' +
    '<p style="font-size:10px;color:#64748b;">Totales: planificado ' + fmt(totP) + ' · confirmado ' + fmt(totG) + ' · programado ' + fmt(totR) + '</p></div>';
}

function pactosCxpPdfPactosListaHtml(d, ts, provId) {
  var pm = pactosCxpProvMap();
  var list = (d.pactos || []).filter(function(p) { return !provId || p.proveedor_id === provId; });
  var rows = list.map(function(p) {
    var prov = pm[p.proveedor_id];
    var saldoTxt = pactosCxpPactoSaldoTxt(p);
    var act = pactosCxpIsPactoActivo(p) ? 'Activo' : 'Inactivo';
    return '<tr><td>' + esc(pactosCxpProvLabel(prov, p.proveedor_id)) + '</td><td>' + esc(pactosCxpPactoNombre(p)) +
      ' · ' + esc(p.id) + '</td><td>' + esc(act + ' · ' + (p.estado || '')) + '</td><td style="text-align:right;">' + esc(saldoTxt) +
      '</td><td style="font-size:10px;">' + esc((p.condiciones || '').slice(0, 100)) + '</td></tr>';
  }).join('') || '<tr><td colspan="5">Sin pactos</td></tr>';
  return '<div class="print-page"><div class="print-header"><div class="print-title">Pactos con proveedores</div>' +
    '<div class="print-sub">' + esc(ts) + ' · ' + list.length + ' pactos</div></div>' +
    pactosCxpPdfFiltHint([provId ? pactosCxpProvLabel(pm[provId], provId) : 'Todos']) +
    '<div class="print-sec"><div class="print-sec-title">Listado</div>' +
    '<table class="print-table"><thead><tr><th>Proveedor</th><th>Pacto</th><th>Estado</th><th>Saldo</th><th>Condiciones</th></tr></thead><tbody>' +
    rows + '</tbody></table></div></div>';
}

function pactosCxpPdfProveedoresListaHtml(d, ts) {
  var list = d.proveedores || [];
  var rows = list.map(function(p) {
    var st = pactosCxpProvStats(p.id);
    return '<tr><td>' + esc(p.alias) + '</td><td>' + esc(p.razon_social || '') + '</td><td>' + esc(pactosCxpFmtRut(p.rut) || '—') +
      '</td><td style="text-align:center;">' + st.pactos.length + '</td><td style="text-align:center;">' + st.facsSaldo.length +
      '</td><td style="text-align:center;">' + st.pagos.length + '</td></tr>';
  }).join('') || '<tr><td colspan="6">Sin proveedores</td></tr>';
  return '<div class="print-page"><div class="print-header"><div class="print-title">Proveedores — Pactos/CxP</div>' +
    '<div class="print-sub">' + esc(ts) + ' · ' + list.length + ' proveedores</div></div>' +
    '<div class="print-sec"><div class="print-sec-title">Listado</div>' +
    '<table class="print-table"><thead><tr><th>Alias</th><th>Razón social</th><th>RUT</th><th>Pactos</th><th>Lisa c/ saldo</th><th>Pagos</th></tr></thead><tbody>' +
    rows + '</tbody></table></div></div>';
}

function pactosCxpPdfFaltantesHtml(d, ts) {
  var list = d.faltantes || [];
  var rows = list.map(function(f) {
    return '<tr><td style="font-weight:700;">' + esc(f.tema) + '</td><td>' + esc(f.detalle) +
      '</td><td style="font-size:10px;">' + esc(f.respaldo_que_resuelve || '') + '</td></tr>';
  }).join('') || '<tr><td colspan="3">Sin pendientes documentados</td></tr>';
  return '<div class="print-page"><div class="print-header"><div class="print-title">Faltantes / pendientes documentales</div>' +
    '<div class="print-sub">' + esc(ts) + '</div></div>' +
    '<div class="print-sec"><div class="print-sec-title">Temas</div>' +
    '<table class="print-table"><thead><tr><th>Tema</th><th>Detalle</th><th>Respaldo</th></tr></thead><tbody>' +
    rows + '</tbody></table></div></div>';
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
