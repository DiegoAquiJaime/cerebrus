/* Cerebrus — Proyección de materia prima
 * Lista semanal para simular lo que se estima pagar.
 * La lista vive en pMisc (proyeccionMateriaPrima + espejo en planMensual).
 * No entra sola al cálculo SAC: solo el ítem «Materia prima» cuando se envía.
 */
var MP_SAC_NOMBRE = 'Materia prima';
var MP_SEED_WEEK = { start: '2026-12-21', end: '2026-12-27' };
var _mpEditId = '';

var MP_SEED_21_27 = [
  { proveedor: 'FLACA', factura: '1603', monto: 266560, rut: '77.522.381-2' },
  { proveedor: 'BENBO', factura: '43761', monto: 100880, rut: '77.168.593-5' },
  { proveedor: 'FRUTTATO', factura: '4618', monto: 194083, rut: '76.691.432-2' },
  { proveedor: 'EUROPACK', factura: '7462-7520', monto: 95117, rut: '77.522.689-7' },
  { proveedor: 'CHACRA', factura: '1712-1713-1714-1715-1723-1724-1725-1726', monto: 958320, rut: '78.185.344-5' },
  { proveedor: 'JUAN ARDILES', factura: '24069', monto: 220505, rut: '9.063.782-7' },
  { proveedor: 'LEPE', factura: '25-26', monto: 386548, rut: '99.554.560-8' },
  { proveedor: 'COHESA', factura: '8091', monto: 85204, rut: '77.927.507-8' },
  { proveedor: 'Ebisu', factura: '2901', monto: 811283, rut: '77.222.754-K', nombrePlanilla: 'EBISO' },
  { proveedor: 'AGROLMUE', factura: '32725', monto: 98651, rut: '76.725.350-8' },
  { proveedor: 'Araya Torres', factura: '56040', monto: 66688, rut: '11.826.149-6', nombrePlanilla: 'TORRES' },
  { proveedor: 'COSTERA', factura: '16626-16720', monto: 704778, rut: '77.988.186-5' },
  { proveedor: 'VINOTECA', factura: '732892-732894', monto: 513355, rut: '78.766.490-3' },
  { proveedor: 'SEASON FISH', factura: '507', monto: 2468679, rut: '21.165.293-4' },
  { proveedor: 'DON CARLOS', factura: '6373', monto: 121499, rut: '6.437.252-1' },
  { proveedor: 'MARIBEL', factura: '4970', monto: 516460, rut: '77.306.749-k' },
  { proveedor: 'VALEA', factura: '', monto: 111000, rut: '76.708.911-2' },
  { proveedor: 'PATAGONIA', factura: '1273-1313-1376', monto: 120958, rut: '78.397.296-4' },
  { proveedor: 'PREMIUM BRAND', factura: '', monto: 500000, rut: '' },
  { proveedor: 'COMERCIAL LOGISTIC', factura: '50796-50810', monto: 164267, rut: '77.054.649-4' },
  { proveedor: 'BROTES', factura: '', monto: 80000, rut: '' },
  { proveedor: 'FLORES', factura: '', monto: 100000, rut: '' },
  { proveedor: 'BERNARDO. PALTA', factura: '', monto: 300000, rut: '' },
  { proveedor: 'MASAS', factura: '', monto: 120000, rut: '' },
  { proveedor: 'SUPERMERCADO', factura: '', monto: 400000, rut: '' },
  { proveedor: 'ASF', factura: '', monto: 400000, rut: '' },
  { proveedor: 'TRIGAL', factura: '', monto: 200000, rut: '' },
  { proveedor: 'SAN FERMIN', factura: '', monto: 1000000, rut: '' },
  { proveedor: 'ARIZTIA', factura: '', monto: 200000, rut: '' },
  { proveedor: 'COLUN', factura: '', monto: 600000, rut: '' },
  { proveedor: 'FRIGOSORNO', factura: '', monto: 800000, rut: '' },
  { proveedor: 'RIO SUR', factura: 'ABONO', monto: 400000, rut: '' },
  { proveedor: 'SEVEN', factura: '', monto: 200000, rut: '' },
  { proveedor: 'BRAVO', factura: '', monto: null, rut: '' },
  { proveedor: 'SHEVA( Quesos)', factura: '', monto: null, rut: '' },
  { proveedor: 'SEGAFREDO', factura: '73371', monto: 109014, rut: '' },
  { proveedor: 'OLIVARES ALBERTO', factura: '', monto: null, rut: '' }
];

function mpEsc(s) {
  if (typeof esc === 'function') return esc(s);
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}
function mpFmt(n) {
  if (typeof fmt === 'function') return fmt(n || 0);
  return '$' + Math.round(Number(n) || 0).toLocaleString('es-CL');
}
function mpParseMonto(raw) {
  var s = String(raw == null ? '' : raw).trim();
  if (!s) return null;
  if (typeof parseNumCL === 'function') {
    var n = parseNumCL(s, false);
    return n > 0 ? Math.round(n) : (s === '0' ? 0 : null);
  }
  var d = parseInt(s.replace(/[^\d]/g, ''), 10);
  return isNaN(d) ? null : d;
}
function mpNormRut(rut) {
  return String(rut || '').toUpperCase().replace(/[^0-9K]/g, '');
}
function mpWeekKey(start, end) {
  return 'R|' + start + '|' + end;
}
function mpTodayYMD() {
  if (typeof sacYMDLocal === 'function') return sacYMDLocal(new Date());
  var d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function mpIsoWeekContaining(dayYmd) {
  var p = String(dayYmd || mpTodayYMD()).split('-').map(Number);
  var d = new Date(p[0], p[1] - 1, p[2]);
  if (typeof sacMondaySundayRangeContaining === 'function') return sacMondaySundayRangeContaining(d);
  var dow = d.getDay();
  var delta = dow === 0 ? -6 : 1 - dow;
  var mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() + delta);
  var sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
  function fmtDay(x) {
    return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
  }
  return { type: 'range', start: fmtDay(mon), end: fmtDay(sun) };
}
function mpSacWeek() {
  if (typeof sacPeriodBoundsYMD === 'function') {
    var b = sacPeriodBoundsYMD();
    if (b && b.start && b.end) return { start: b.start, end: b.end };
  }
  return mpIsoWeekContaining(mpTodayYMD());
}
function mpEnsureState() {
  if (!state || typeof state !== 'object') return { semanas: {} };
  var nested = state.planMensual && state.planMensual.materiaPrimaLista;
  if (!state.proyeccionMateriaPrima || typeof state.proyeccionMateriaPrima !== 'object') {
    state.proyeccionMateriaPrima = nested && typeof nested === 'object'
      ? JSON.parse(JSON.stringify(nested))
      : { semanas: {} };
  }
  if (!state.proyeccionMateriaPrima.semanas || typeof state.proyeccionMateriaPrima.semanas !== 'object') {
    state.proyeccionMateriaPrima.semanas = {};
  }
  if (!state.planMensual || typeof state.planMensual !== 'object') state.planMensual = {};
  state.planMensual.materiaPrimaLista = state.proyeccionMateriaPrima;
  return state.proyeccionMateriaPrima;
}
function mpMirrorPersist() {
  mpEnsureState();
  if (!state.planMensual || typeof state.planMensual !== 'object') state.planMensual = {};
  state.planMensual.materiaPrimaLista = state.proyeccionMateriaPrima;
}
function mpGetWeek(start, end, create) {
  mpEnsureState();
  var key = mpWeekKey(start, end);
  var w = state.proyeccionMateriaPrima.semanas[key];
  if (!w && create) {
    w = { start: start, end: end, enviadoSac: false, items: [] };
    state.proyeccionMateriaPrima.semanas[key] = w;
  }
  if (w && !Array.isArray(w.items)) w.items = [];
  return w || null;
}
function mpCurrentWeek(create) {
  var b = mpSacWeek();
  return mpGetWeek(b.start, b.end, create);
}
function mpItemMonto(it) {
  if (!it || it.monto == null || it.monto === '') return 0;
  return Math.max(0, Math.round(Number(it.monto) || 0));
}
function mpItemPagado(it) {
  return Math.max(0, Math.round(Number(it && it.pagado) || 0));
}
function mpItemPendiente(it) {
  if (!it) return 0;
  if (it.estado === 'pausa' || it.estado === 'pagado') return 0;
  var monto = mpItemMonto(it);
  if (monto <= 0) return 0;
  return Math.max(0, monto - mpItemPagado(it));
}
function mpReconcilePago(it) {
  if (!it || it.estado === 'pausa') return;
  var monto = mpItemMonto(it);
  var pagado = mpItemPagado(it);
  if (monto > 0 && pagado >= monto) {
    it.pagado = monto;
    it.estado = 'pagado';
  } else {
    it.estado = 'pendiente';
  }
}
function mpFmtInput(n) {
  if (n == null || n === '') return '';
  var v = Math.round(Number(n) || 0);
  if (!v) return v === 0 ? '0' : '';
  return typeof fmtInputCL === 'function' ? fmtInputCL(v) : String(v);
}
function mpWeekPendiente(week) {
  week = week || mpCurrentWeek(false);
  if (!week) return 0;
  return Math.round((week.items || []).reduce(function(s, it) { return s + mpItemPendiente(it); }, 0));
}
function mpWeekPagado(week) {
  week = week || mpCurrentWeek(false);
  if (!week) return 0;
  return Math.round((week.items || []).reduce(function(s, it) {
    if (!it) return s;
    if (it.estado === 'pagado') return s + mpItemMonto(it);
    return s + Math.min(mpItemPagado(it), mpItemMonto(it));
  }, 0));
}
function mpFindProveedor(rut, nombre) {
  var list = (state.pactosCxp && state.pactosCxp.proveedores) || [];
  var rk = mpNormRut(rut);
  var nom = String(nombre || '').trim().toLowerCase();
  if (rk) {
    var byRut = list.filter(function(p) { return mpNormRut(p.rut) === rk; });
    if (byRut.length === 1) {
      var alias = String(byRut[0].alias || '').toLowerCase();
      var razon = String(byRut[0].razon_social || '').toLowerCase();
      // LEPE en la planilla trae RUT de CCU: no enlazar a otro proveedor.
      if (nom === 'lepe' && alias.indexOf('lepe') < 0 && razon.indexOf('lepe') < 0) return null;
      return byRut[0];
    }
  }
  if (!nom) return null;
  var hits = list.filter(function(p) {
    var blob = (String(p.alias || '') + ' ' + String(p.razon_social || '')).toLowerCase();
    return blob.indexOf(nom) >= 0;
  });
  return hits.length === 1 ? hits[0] : null;
}
function mpDisplayName(src) {
  var nom = String(src.proveedor || '').trim();
  var planilla = String(src.nombrePlanilla || nom).trim().toUpperCase();
  if (planilla === 'EBISO' || nom.toUpperCase() === 'EBISO') return 'Ebisu';
  if ((planilla === 'TORRES' || nom.toUpperCase() === 'TORRES') && mpNormRut(src.rut) === '118261496') return 'Araya Torres';
  return nom;
}
function mpMakeItem(src, idx) {
  var nombre = mpDisplayName(src);
  var prov = mpFindProveedor(src.rut, nombre);
  var monto = src.monto == null || src.monto === '' ? null : Math.round(Number(src.monto) || 0);
  return {
    id: 'mp_' + Date.now() + '_' + (idx || 0) + '_' + Math.floor(Math.random() * 1000),
    proveedor: nombre,
    nombrePlanilla: src.nombrePlanilla || src.proveedor || nombre,
    factura: src.factura || '',
    rut: src.rut || (prov && prov.rut) || '',
    proveedor_id: prov ? prov.id : '',
    monto: monto,
    pagado: 0,
    estado: 'pendiente',
    nota: src.nota || ''
  };
}
function mpTouch(note) {
  mpMirrorPersist();
  if (typeof markUnsaved === 'function') markUnsaved();
  if (note && typeof notify === 'function') notify(note);
}
function mpSaveSoon(desc) {
  mpMirrorPersist();
  if (typeof saveState === 'function') saveState(desc || 'Proyección materia prima', true);
}
function mpIsSacItem(c) {
  return !!(c && (c._mpSac || String(c.nombre || '') === MP_SAC_NOMBRE && c._mpSac !== false && c.cat === 'Proveedor' && /proyecci[oó]n de materia prima/i.test(String(c.nota || ''))));
}
function mpFindSacCarga(key) {
  if (typeof sacGetCargas !== 'function') return null;
  var cargas = sacGetCargas(key) || [];
  return cargas.find(function(c) { return c && (c._mpSac || c.nombre === MP_SAC_NOMBRE); }) || null;
}
function mpSyncSacItem(opts) {
  opts = opts || {};
  if (typeof sacGetCargas !== 'function' || typeof sacDataKey !== 'function') return false;
  var bounds = mpSacWeek();
  var week = mpGetWeek(bounds.start, bounds.end, false);
  if (!week || !week.enviadoSac) return false;
  var pend = mpWeekPendiente(week);
  var keys = (typeof sacRelatedDataKeys === 'function') ? sacRelatedDataKeys() : [sacDataKey()];
  var changed = false;
  keys.forEach(function(key) {
    if (!state.sacCargas) state.sacCargas = {};
    if (!state.sacCargas[key]) state.sacCargas[key] = [];
    var cargas = state.sacCargas[key];
    var c = cargas.find(function(x) { return x && (x._mpSac || x.nombre === MP_SAC_NOMBRE); });
    if (!c) {
      c = {
        id: 'sc_mp_' + bounds.start.replace(/-/g, ''),
        nombre: MP_SAC_NOMBRE,
        cat: 'Proveedor',
        monto: pend,
        montoReal: null,
        estado: pend > 0 ? 'nopagado' : 'pagado',
        resp: (typeof currentUser !== 'undefined' && currentUser) ? currentUser : '',
        nota: 'Total pendiente de la proyección de materia prima. Pausados y pagados no suman.',
        _mpSac: true,
        pagadoParcial: 0
      };
      cargas.push(c);
      changed = true;
    } else {
      var nextEstado = pend > 0 ? 'nopagado' : 'pagado';
      if (c.nombre !== MP_SAC_NOMBRE || c.monto !== pend || c.estado !== nextEstado || !c._mpSac) {
        c.nombre = MP_SAC_NOMBRE;
        c.cat = c.cat || 'Proveedor';
        c.monto = pend;
        c.estado = nextEstado;
        c.pagadoParcial = 0;
        c._mpSac = true;
        c.nota = 'Total pendiente de la proyección de materia prima. Pausados y pagados no suman.';
        if (typeof sacTouchCarga === 'function') sacTouchCarga(c);
        changed = true;
      }
    }
  });
  if (changed && !opts.silent && typeof markUnsaved === 'function') markUnsaved();
  return changed;
}
function mpOpenSacWeekIfNeeded() {
  var today = mpIsoWeekContaining(mpTodayYMD());
  if (today.start !== MP_SEED_WEEK.start || today.end !== MP_SEED_WEEK.end) return false;
  if (typeof sacPeriodBoundsYMD !== 'function') return false;
  var cur = sacPeriodBoundsYMD();
  if (cur && cur.start === MP_SEED_WEEK.start && cur.end === MP_SEED_WEEK.end) return false;
  state.sacPeriodoTrabajo = { type: 'range', start: MP_SEED_WEEK.start, end: MP_SEED_WEEK.end };
  if (state.sacSemanaTrabajo) delete state.sacSemanaTrabajo;
  return true;
}
function mpApplySeed21_27(force) {
  mpEnsureState();
  var week = mpGetWeek(MP_SEED_WEEK.start, MP_SEED_WEEK.end, true);
  if (!force && week.items && week.items.length) return false;
  week.items = MP_SEED_21_27.map(function(src, i) { return mpMakeItem(src, i); });
  week.enviadoSac = true;
  week.seedId = 'diego-21-27-2026';
  mpMirrorPersist();
  return true;
}
function mpCloudReady() {
  if (typeof IS_CLOUD !== 'undefined' && IS_CLOUD) {
    if (typeof _cloudInitialLoadDone !== 'undefined' && _cloudInitialLoadDone) return true;
    if (state && (state.sacCargas || state.pactosCxp)) return true;
    return false;
  }
  return true;
}
function mpMaybeSeedAndOpenWeek() {
  if (typeof cerebrusUsuarioBodega === 'function' && cerebrusUsuarioBodega()) return false;
  if (typeof cerebrusUsuarioPaty === 'function' && cerebrusUsuarioPaty()) return false;
  if (!mpCloudReady()) return false;
  mpEnsureState();
  var today = mpIsoWeekContaining(mpTodayYMD());
  if (today.start !== MP_SEED_WEEK.start) return false;
  var week = mpGetWeek(MP_SEED_WEEK.start, MP_SEED_WEEK.end, false);
  var seeded = false;
  if (!week || !week.items || !week.items.length) {
    mpApplySeed21_27(false);
    week = mpGetWeek(MP_SEED_WEEK.start, MP_SEED_WEEK.end, true);
    seeded = true;
  } else if (!week.enviadoSac) {
    week.enviadoSac = true;
    seeded = true;
  }
  var opened = false;
  if (!week.semanaSacAbierta) {
    opened = mpOpenSacWeekIfNeeded();
    week.semanaSacAbierta = true;
    if (opened) seeded = true;
  }
  if (seeded || opened) {
    mpSyncSacItem({ silent: true });
    mpMirrorPersist();
    if (typeof markUnsaved === 'function') markUnsaved();
    if (!window._mpSeedSavedOnce && typeof saveState === 'function' && typeof currentUser !== 'undefined' && currentUser) {
      window._mpSeedSavedOnce = true;
      try { saveState('Proyección materia prima 21–27 dic', true); } catch (e) {}
    }
    return true;
  }
  mpSyncSacItem({ silent: true });
  return false;
}
function mpGuardSacAction(c, accion) {
  if (!mpIsSacItem(c) && !(c && c._mpSac)) return false;
  if (typeof notify === 'function') {
    notify('⚠ El ítem «Materia prima» sigue el total de la lista. ' + (accion || 'Edítalo') + ' desde Proyección materia prima.');
  }
  var fold = document.getElementById('mp-fold');
  if (fold) {
    fold.open = true;
    try { fold.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
  }
  return true;
}
function mpRender() {
  var wrap = document.getElementById('mp-list');
  if (!wrap) return;
  mpEnsureState();
  var bounds = mpSacWeek();
  var week = mpGetWeek(bounds.start, bounds.end, true);
  var pend = mpWeekPendiente(week);
  var pag = mpWeekPagado(week);
  var setTxt = function(id, v) { var el = document.getElementById(id); if (el) el.textContent = v; };
  setTxt('mp-total', mpFmt(pend));
  setTxt('mp-pagado', mpFmt(pag));
  setTxt('mp-count', String((week.items || []).length));
  var sacLbl = document.getElementById('mp-sac-status');
  if (sacLbl) {
    sacLbl.textContent = week.enviadoSac
      ? 'En SAC: Materia prima ' + mpFmt(pend)
      : 'Aún no está en el SAC. El cálculo semanal no usa esta lista.';
  }
  var sendBtn = document.getElementById('mp-send-sac');
  if (sendBtn) sendBtn.textContent = week.enviadoSac ? '↻ Actualizar SAC' : '→ Enviar al SAC';

  if (!week.items.length) {
    wrap.innerHTML = '<div class="mp-empty">Sin ítems esta semana. Usa + Agregar.</div>';
    return;
  }
  wrap.innerHTML = week.items.map(function(it) {
    var est = it.estado || 'pendiente';
    var montoTxt = (it.monto == null || it.monto === '') ? '—' : mpFmt(mpItemPendiente(it) || (est === 'pagado' ? mpItemMonto(it) : mpItemMonto(it)));
    if (est !== 'pagado' && est !== 'pausa' && mpItemPagado(it) > 0) montoTxt = mpFmt(mpItemPendiente(it));
    if (it.monto == null || it.monto === '') montoTxt = '—';
    else if (est === 'pausa') montoTxt = mpFmt(mpItemMonto(it));
    else if (est === 'pagado') montoTxt = mpFmt(mpItemMonto(it));
    else montoTxt = mpFmt(mpItemPendiente(it) || mpItemMonto(it));
    var sub = [];
    if (it.factura) sub.push('F° ' + it.factura);
    if (it.rut) sub.push(it.rut);
    if (it.proveedor_id) sub.push('en Cerebrus');
    if (it.monto != null && it.monto !== '') sub.push('Monto ' + mpFmt(mpItemMonto(it)));
    if (mpItemPagado(it) > 0) sub.push('Pagado ' + mpFmt(mpItemPagado(it)));
    if (est !== 'pagado' && est !== 'pausa' && mpItemPagado(it) > 0) sub.push('Pendiente ' + mpFmt(mpItemPendiente(it)));
    if (it.monto == null || it.monto === '') sub.push('Sin monto · no suma');
    var cls = est === 'pausa' ? ' pausa' : (est === 'pagado' ? ' pagado' : '');
    if (_mpEditId === it.id) {
      return '<div class="mp-row edit" id="mp-row-' + mpEsc(it.id) + '">' +
        '<label class="mp-edit-lbl">Proveedor<input class="sac-edit-inp" id="mp-e-prov" value="' + mpEsc(it.proveedor || '') + '" placeholder="Proveedor"></label>' +
        '<label class="mp-edit-lbl">Factura o ref.<input class="sac-edit-inp" id="mp-e-fac" value="' + mpEsc(it.factura || '') + '" placeholder="Factura o referencia"></label>' +
        '<label class="mp-edit-lbl">RUT<input class="sac-edit-inp" id="mp-e-rut" value="' + mpEsc(it.rut || '') + '" placeholder="RUT"></label>' +
        '<label class="mp-edit-lbl">Monto<input class="sac-edit-inp" id="mp-e-monto" inputmode="numeric" value="' + (it.monto == null || it.monto === '' ? '' : mpFmtInput(it.monto)) + '" placeholder="Monto"></label>' +
        '<label class="mp-edit-lbl">Pagado<input class="sac-edit-inp" id="mp-e-pagado" inputmode="numeric" value="' + mpFmtInput(mpItemPagado(it)) + '" placeholder="Pagado"></label>' +
        '<div class="mp-edit-actions">' +
        '<button type="button" class="fac-btn primary" onclick="mpSaveEdit(\'' + it.id + '\')">Guardar</button>' +
        '<button type="button" class="fac-btn" onclick="mpCancelEdit()">✕</button>' +
        '</div></div>';
    }
    return '<div class="mp-row' + cls + '" id="mp-row-' + mpEsc(it.id) + '">' +
      '<div><div class="mp-name">' + mpEsc(it.proveedor || '') + '</div>' +
      '<div class="mp-sub">' + mpEsc(sub.join(' · ')) + '</div></div>' +
      '<div class="mp-amt">' + montoTxt + '</div>' +
      '<div class="mp-est">' + (est === 'pausa' ? '⏸ Pausa' : est === 'pagado' ? '✓ Pagado' : 'Pendiente') + '</div>' +
      '<div class="mp-actions">' +
        (est === 'pausa'
          ? '<button type="button" class="fac-btn" onclick="mpTogglePausa(\'' + it.id + '\')">Reactivar</button>'
          : '<button type="button" class="fac-btn" onclick="mpTogglePausa(\'' + it.id + '\')">Pausa</button>') +
        (est !== 'pagado' && est !== 'pausa'
          ? '<button type="button" class="fac-btn" onclick="mpAbono(\'' + it.id + '\')">Abono</button>'
          : '') +
        (est === 'pagado'
          ? '<button type="button" class="fac-btn" onclick="mpDeshacerPago(\'' + it.id + '\')">Deshacer</button>'
          : '') +
        '<button type="button" class="fac-btn" onclick="mpStartEdit(\'' + it.id + '\')">Modificar</button>' +
        '<button type="button" class="fac-btn" onclick="mpQuitar(\'' + it.id + '\')">Quitar</button>' +
      '</div></div>';
  }).join('');
}
function mpFindItem(id) {
  var week = mpCurrentWeek(true);
  return (week.items || []).find(function(it) { return it.id === id; }) || null;
}
function mpAfterChange(msg) {
  mpSyncSacItem({ silent: true });
  mpRender();
  if (typeof sacRenderCargas === 'function') sacRenderCargas();
  if (typeof sacCalcAll === 'function') sacCalcAll();
  mpTouch(msg);
  mpSaveSoon('Proyección materia prima');
}
function mpTogglePausa(id) {
  var it = mpFindItem(id);
  if (!it) return;
  if (typeof pushUndo === 'function') pushUndo();
  if (it.estado === 'pausa') {
    it.estado = 'pendiente';
    mpReconcilePago(it);
  } else {
    it._prevEstado = it.estado || 'pendiente';
    it.estado = 'pausa';
  }
  mpAfterChange(it.estado === 'pausa' ? '⏸ Ítem en pausa (no suma)' : '↩ Pausa quitada');
}
function mpQuitar(id) {
  var it = mpFindItem(id);
  if (!it) return;
  if (!confirm('¿Quitar «' + (it.proveedor || 'este ítem') + '» de la proyección?')) return;
  if (typeof pushUndo === 'function') pushUndo();
  var week = mpCurrentWeek(true);
  week.items = week.items.filter(function(x) { return x.id !== id; });
  mpAfterChange('Ítem quitado de la proyección');
}
function mpStartEdit(id) {
  _mpEditId = id;
  mpRender();
}
function mpCancelEdit() {
  _mpEditId = '';
  mpRender();
}
function mpSaveEdit(id) {
  var it = mpFindItem(id);
  if (!it) return;
  if (typeof pushUndo === 'function') pushUndo();
  var provNom = String((document.getElementById('mp-e-prov') || {}).value || '').trim();
  if (provNom) it.proveedor = provNom;
  it.factura = String((document.getElementById('mp-e-fac') || {}).value || '').trim();
  it.rut = String((document.getElementById('mp-e-rut') || {}).value || '').trim();
  var monto = mpParseMonto((document.getElementById('mp-e-monto') || {}).value);
  it.monto = monto;
  var pagadoRaw = String((document.getElementById('mp-e-pagado') || {}).value || '').trim();
  var pagado = pagadoRaw ? mpParseMonto(pagadoRaw) : 0;
  if (pagado == null) pagado = 0;
  it.pagado = Math.max(0, pagado);
  var prov = mpFindProveedor(it.rut, it.proveedor);
  it.proveedor_id = prov ? prov.id : '';
  mpReconcilePago(it);
  _mpEditId = '';
  mpAfterChange('Ítem modificado · pendiente ' + mpFmt(mpWeekPendiente()));
}
function mpAgregar() {
  var prov = prompt('Proveedor', '');
  if (prov == null) return;
  prov = String(prov).trim();
  if (!prov) { notify('⚠ Escribe el proveedor'); return; }
  var fac = prompt('Factura (opcional)', '') || '';
  var rut = prompt('RUT (opcional)', '') || '';
  var montoRaw = prompt('Monto (déjalo vacío si aún no hay monto)', '');
  if (montoRaw == null) return;
  if (typeof pushUndo === 'function') pushUndo();
  var week = mpCurrentWeek(true);
  week.items.push(mpMakeItem({ proveedor: prov, factura: String(fac).trim(), rut: String(rut).trim(), monto: mpParseMonto(montoRaw) }, week.items.length));
  mpAfterChange('Ítem agregado');
}
function mpAbono(id) {
  var it = mpFindItem(id);
  if (!it) return;
  if (it.estado === 'pausa') { notify('⚠ Quita la pausa antes de abonar'); return; }
  var pend = mpItemPendiente(it);
  if (pend <= 0) { notify('⚠ Este ítem no suma (sin monto o ya pagado)'); return; }
  var raw = prompt('¿Cuánto abonas ahora a «' + it.proveedor + '»?\nPendiente: ' + mpFmt(pend) + '\nPuedes poner el total o una parte.', String(pend));
  if (raw == null) return;
  var add = mpParseMonto(raw);
  if (!add || add <= 0) { notify('⚠ Monto inválido'); return; }
  if (add > pend) add = pend;
  if (typeof pushUndo === 'function') pushUndo();
  it.pagado = mpItemPagado(it) + add;
  mpReconcilePago(it);
  var queda = mpItemPendiente(it);
  mpAfterChange(queda > 0
    ? 'Abono ' + mpFmt(add) + ' · pendiente de la fila ' + mpFmt(queda) + ' · SAC Materia prima baja ' + mpFmt(add)
    : 'Abono ' + mpFmt(add) + ' · fila pagada · SAC Materia prima baja ' + mpFmt(add));
}
function mpPagar(id) {
  mpAbono(id);
}
function mpDeshacerPago(id) {
  var it = mpFindItem(id);
  if (!it) return;
  if (typeof pushUndo === 'function') pushUndo();
  it.pagado = 0;
  it.estado = 'pendiente';
  mpAfterChange('Pago deshecho');
}
function mpEnviarSac() {
  var week = mpCurrentWeek(true);
  if (typeof pushUndo === 'function') pushUndo();
  week.enviadoSac = true;
  mpSyncSacItem({ silent: true });
  mpAfterChange('Materia prima enviada al SAC · ' + mpFmt(mpWeekPendiente(week)));
}
var MP_VENTAS_21_27 = [2000000, 2000000, 2000000, 1500000, 6000000, 7000000, 6000000];
function mpApplyVentas21_27() {
  if (!state || typeof state !== 'object') return false;
  var key = 'R|2026-12-21|2026-12-27';
  if (!state.planMensual || typeof state.planMensual !== 'object') state.planMensual = {};
  var pack = {
    start: '2026-12-21',
    end: '2026-12-27',
    total: 26500000,
    dias: [
      { fecha: '2026-12-21', dia: 'lunes', est: 2000000 },
      { fecha: '2026-12-22', dia: 'martes', est: 2000000 },
      { fecha: '2026-12-23', dia: 'miercoles', est: 2000000 },
      { fecha: '2026-12-24', dia: 'jueves', est: 1500000 },
      { fecha: '2026-12-25', dia: 'viernes', est: 6000000 },
      { fecha: '2026-12-26', dia: 'sabado', est: 7000000 },
      { fecha: '2026-12-27', dia: 'domingo', est: 6000000 }
    ]
  };
  var prev = state.planMensual.ventasDiariasSemana && state.planMensual.ventasDiariasSemana[key];
  var changed = !prev || Number(prev.total) !== 26500000;
  state.planMensual.ventasDiariasSemana = state.planMensual.ventasDiariasSemana || {};
  state.planMensual.ventasDiariasSemana[key] = pack;
  if (!state.vsData) state.vsData = {};
  var days = state.vsData[key];
  var empty = !Array.isArray(days) || !days.some(function(d) { return d && ((d.est || d.e || 0) > 0 || (d.real || d.r || 0) > 0); });
  if (empty) {
    state.vsData[key] = MP_VENTAS_21_27.map(function(est) {
      return { est: est, real: 0, caja: 0, cerrado: false };
    });
    changed = true;
  }
  return changed;
}
function mpOnSacRender() {
  try { mpMaybeSeedAndOpenWeek(); } catch (e) {}
  try { mpApplyVentas21_27(); } catch (eV) {}
  try { mpSyncSacItem({ silent: true }); } catch (e2) {}
  try { mpRender(); } catch (e3) {}
}
function mpOpenSection() {
  if (typeof showTab === 'function') showTab('sac');
  var fold = document.getElementById('mp-fold');
  if (fold) {
    fold.open = true;
    try { fold.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
  }
  mpRender();
}
