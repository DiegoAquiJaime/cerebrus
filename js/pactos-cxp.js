/* Cerebrus — Pactos / Cuentas por pagar (CxP)
 * Reemplazo del módulo Facturas OCR (pFac). No tocar SAC ni sac.js.
 * Persistencia: state.pactosCxp en pMisc → saveParted / saveToCloud.
 */
var PACTOS_CXP_SEED_URL = 'docs/pactos-proveedores/seed-pactos-cxp.json';
var PACTOS_CXP_SEED_ID = '2026-12-11';
var _pcxView = 'semana';
var _pcxFacFilt = 'todas';
var _pcxProvFilt = '';
var _pcxFacQ = '';
var _pcxPdfFilt = 'todas';
var _pcxSeedInflight = null;
var _pcxProvDetailId = '';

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

/** Ofrece o dispara el mismo saveToCloud global (pMisc incluye pactosCxp). */
function pactosCxpSaveToCloud(force) {
  var canCloud = (typeof IS_CLOUD !== 'undefined' && IS_CLOUD && typeof currentUser !== 'undefined' && currentUser && typeof saveToCloud === 'function');
  if (!canCloud) {
    if (typeof notify === 'function') {
      notify('☁ Guarda con el botón global de Cerebrus (sesión nube). En local solo queda en este navegador hasta que subas.');
    }
    if (typeof saveLocalRaw === 'function') saveLocalRaw();
    return Promise.resolve(false);
  }
  if (!force && !confirm('¿Guardar Pactos/CxP (pactosCxp en pMisc) en la nube de Cerebrus ahora?\n\nEsto usa el guardado normal (saveParted). El próximo guardado sin pFac puede retirar Part_pFac antiguo — intencional.')) {
    return Promise.resolve(false);
  }
  return Promise.resolve(saveToCloud('Pactos/CxP (pactosCxp → pMisc)', false)).then(function() { return true; });
}

function pactosCxpOfferCloudAfterSeed() {
  var canCloud = (typeof IS_CLOUD !== 'undefined' && IS_CLOUD && typeof currentUser !== 'undefined' && currentUser && typeof saveToCloud === 'function');
  if (!canCloud) {
    if (typeof notify === 'function') {
      notify('✓ Semilla en local. Para que el equipo la vea: 1) desplegar Pages con esta versión, 2) abrir Pactos, 3) Guardar en nube.');
    }
    return;
  }
  if (confirm('Semilla cargada en esta sesión.\n\n¿Subir ahora a la nube (pMisc / pactosCxp) para que el resto del equipo la vea al actualizar?')) {
    pactosCxpSaveToCloud(true);
  } else if (typeof notify === 'function') {
    notify('Semilla lista en local — pulsa «☁ Guardar en nube» o el guardado global cuando quieras subirla.');
  }
}

function pactosCxpPostLoad() {
  pactosCxpEnsureState();
  if (pactosCxpNeedsSeed()) pactosCxpTrySeedFromFile(false);
}

function pactosCxpTrySeedFromFile(force) {
  if (_pcxSeedInflight) return _pcxSeedInflight;
  if (!force && !pactosCxpNeedsSeed()) return Promise.resolve(false);
  if (force) {
    var msg = '¿Importar / reemplazar la base de Pactos/CxP desde la semilla del repositorio?\n\n' +
      'Sobrescribe proveedores, facturas Lisa, pactos, cuotas y pagos locales de esta sesión.\n' +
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

function pactosCxpProvMap() {
  var m = {};
  (pactosCxpD().proveedores || []).forEach(function(p) { m[p.id] = p; });
  return m;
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

function pactosCxpSetView(v) {
  _pcxView = v;
  if (v !== 'por_prov') _pcxProvDetailId = '';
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
  pactosCxpRenderKpis();
  if (_pcxView === 'semana') pactosCxpRenderSemana();
  else if (_pcxView === 'facturas') pactosCxpRenderFacturas();
  else if (_pcxView === 'por_prov') pactosCxpRenderPorProv();
  else if (_pcxView === 'proveedores') pactosCxpRenderProveedores();
  else if (_pcxView === 'pactos') pactosCxpRenderPactos();
  else if (_pcxView === 'pagos') pactosCxpRenderPagos();
  else if (_pcxView === 'faltantes') pactosCxpRenderFaltantes();
  try { if (typeof cerebrusScheduleTableCards === 'function') cerebrusScheduleTableCards(document.getElementById('pactos')); } catch (e) {}
}

function pactosCxpRenderKpis() {
  var d = pactosCxpD();
  var facs = d.facturas || [];
  var ab = facs.filter(function(f) { return (f.saldo || 0) > 0 && f.clasificacion !== 'pactada'; });
  var pact = (d.pactos || []).filter(function(p) { return p.estado === 'vigente' || p.estado === 'propuesta'; });
  set('pcx-kpi-fac-abiertas', String(ab.length) + ' folios');
  set('pcx-kpi-fac-saldo', typeof fmt === 'function' ? fmt(ab.reduce(function(s, f) { return s + (f.saldo || 0); }, 0)) : '—');
  var conf = d.semana_confirmada_30nov_06dic;
  set('pcx-kpi-conf', conf && conf.total ? fmt(conf.total) : '—');
  var proy = d.semana_proyeccion_07_13dic;
  set('pcx-kpi-proy', proy && proy.total ? fmt(proy.total) : '—');
  set('pcx-kpi-pactos', String(pact.length));
  set('pcx-kpi-lisa-n', String(facs.length));
  var meta = d.meta || {};
  set('pcx-kpi-corte', meta.corte || '—');
}

function pactosCxpRenderSemana() {
  var d = pactosCxpD();
  var conf = d.semana_confirmada_30nov_06dic;
  var proy = d.semana_proyeccion_07_13dic;
  var fuera = d.fuera_de_semana || [];
  function rows(lines, tbodyId, totalId) {
    var tb = document.getElementById(tbodyId);
    if (!tb) return;
    if (!lines || !lines.length) {
      tb.innerHTML = '<tr><td colspan="4" style="color:var(--text-faint);font-size:11px;">Sin filas</td></tr>';
      if (totalId) set(totalId, fmt(0));
      return;
    }
    var sum = 0;
    tb.innerHTML = lines.map(function(L) {
      sum += Number(L.monto) || 0;
      return '<tr><td>' + esc(L.proveedor) + '</td><td>' + esc(L.detalle || '') + '</td><td style="text-align:right;font-weight:700;">' + fmt(L.monto) + '</td><td>' + esc(L.estado || L.fecha || '') + '</td></tr>';
    }).join('');
    if (totalId) set(totalId, fmt(sum));
  }
  rows(conf && conf.lineas, 'pcx-tbody-conf', 'pcx-total-conf');
  rows(proy && proy.lineas, 'pcx-tbody-proy', 'pcx-total-proy');
  var tf = document.getElementById('pcx-tbody-fuera');
  if (tf) {
    tf.innerHTML = fuera.map(function(f) {
      return '<tr><td>' + esc(f.item) + '</td><td colspan="2">' + esc(f.detalle) + '</td><td>' + esc(f.categoria) + '</td></tr>';
    }).join('') || '<tr><td colspan="4" style="color:var(--text-faint);">—</td></tr>';
  }
  var noteConf = document.getElementById('pcx-note-conf');
  if (noteConf && conf) noteConf.textContent = conf.nota || '';
  var noteProy = document.getElementById('pcx-note-proy');
  if (noteProy && proy) noteProy.textContent = proy.nota || '';
}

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
  set('pcx-fac-foot', (trunc ? 'Mostrando ' + lim + ' de ' + totalMatch + ' · ' : totalMatch + ' folios · ') + 'Saldo filtrado: ' + fmt(sumSaldo) + ' · Total Lisa en base: ' + all.length);
}

function pactosCxpProvStats(provId) {
  var d = pactosCxpD();
  var pactos = (d.pactos || []).filter(function(p) { return p.proveedor_id === provId; });
  var pactoIds = {};
  pactos.forEach(function(p) { pactoIds[p.id] = true; });
  var cuotas = (d.cuotas || []).filter(function(c) { return pactoIds[c.pacto_id]; });
  var pagos = (d.pagos || []).filter(function(p) { return p.proveedor_id === provId; });
  var facsSaldo = (d.facturas || []).filter(function(f) { return f.proveedor_id === provId && (f.saldo || 0) > 0; });
  var facsAll = (d.facturas || []).filter(function(f) { return f.proveedor_id === provId; });
  return { pactos: pactos, cuotas: cuotas, pagos: pagos, facsSaldo: facsSaldo, facsAll: facsAll };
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
  var rows = pm.map(function(p) {
    var st = pactosCxpProvStats(p.id);
    var weight = st.pactos.length * 10 + st.pagos.length + st.facsSaldo.length;
    return { p: p, st: st, weight: weight };
  }).filter(function(r) {
    return r.st.pactos.length || r.st.pagos.length || r.st.facsAll.length;
  }).sort(function(a, b) { return b.weight - a.weight || String(a.p.alias).localeCompare(String(b.p.alias), 'es'); });

  tb.innerHTML = rows.map(function(r) {
    return '<tr class="pcx-row-click" onclick="pactosCxpOpenProvDetail(\'' + esc(r.p.id) + '\')">' +
      '<td style="font-weight:700;">' + esc(r.p.alias) + '</td>' +
      '<td>' + esc(r.p.rut || '—') + '</td>' +
      '<td style="text-align:center;">' + r.st.pactos.length + '</td>' +
      '<td style="text-align:center;">' + r.st.cuotas.length + '</td>' +
      '<td style="text-align:center;">' + r.st.pagos.length + '</td>' +
      '<td style="text-align:center;">' + r.st.facsSaldo.length + '</td>' +
      '<td><button type="button" class="pcx-link-btn" onclick="event.stopPropagation();pactosCxpOpenProvDetail(\'' + esc(r.p.id) + '\')">Abrir</button></td>' +
      '</tr>';
  }).join('') || '<tr><td colspan="7" style="color:var(--text-faint);">Sin proveedores con pactos/Lisa. Importa la semilla.</td></tr>';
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

  var tbP = document.getElementById('pcx-det-pactos');
  if (tbP) {
    tbP.innerHTML = st.pactos.map(function(pa) {
      var saldoTxt = pa.saldo_estado === 'desconocido' ? 'Desconocido' : (pa.saldo_calculado != null ? fmt(pa.saldo_calculado) : (pa.saldo_inicial_pactado != null ? fmt(pa.saldo_inicial_pactado) : '—'));
      return '<tr><td>' + esc(pa.id) + ' · v' + esc(pa.version) + '</td><td>' + esc(pa.estado) + '</td><td>' + saldoTxt + '</td><td style="font-size:10px;">' + esc(pa.condiciones || '') + '</td></tr>';
    }).join('') || '<tr><td colspan="4" style="color:var(--text-faint);">Sin pactos para este proveedor</td></tr>';
  }

  var tbC = document.getElementById('pcx-det-cuotas');
  if (tbC) {
    var cuotas = st.cuotas.slice().sort(function(a, b) {
      return String(a.fecha_prevista || '').localeCompare(String(b.fecha_prevista || '')) || (a.numero || 0) - (b.numero || 0);
    });
    tbC.innerHTML = cuotas.map(function(c) {
      return '<tr><td>' + esc(c.pacto_id) + '</td><td style="text-align:center;">' + esc(c.numero) + '</td><td>' + esc(c.fecha_prevista || '—') + '</td><td style="text-align:right;">' + fmt(c.importe || 0) + '</td><td>' + esc(c.estado) + '</td></tr>';
    }).join('') || '<tr><td colspan="5" style="color:var(--text-faint);">Sin cuotas</td></tr>';
  }

  var tbF = document.getElementById('pcx-det-facs');
  if (tbF) {
    var facs = st.facsAll.slice().sort(function(a, b) { return (b.saldo || 0) - (a.saldo || 0); });
    var lim = 120;
    var trunc = facs.length > lim;
    if (trunc) facs = facs.slice(0, lim);
    tbF.innerHTML = facs.map(function(f) {
      return '<tr><td>' + esc(f.tipo_documento || 'factura') + '</td><td>' + esc(f.folio) + '</td><td>' + esc(f.emision) + '</td><td>' + esc(f.vencimiento) + '</td><td>' + esc(pactosCxpFacEstadoLabel(f)) + '</td><td style="text-align:right;">' + fmt(f.importe || 0) + '</td><td style="text-align:right;font-weight:700;">' + fmt(f.saldo || 0) + '</td><td>' + esc(f.clasificacion || '') + '</td></tr>';
    }).join('') || '<tr><td colspan="8" style="color:var(--text-faint);">Sin facturas Lisa vinculadas a este proveedor</td></tr>';
    if (trunc) {
      tbF.innerHTML += '<tr><td colspan="8" style="font-size:10px;color:#64748b;">Mostrando ' + lim + ' de ' + st.facsAll.length + ' folios Lisa</td></tr>';
    }
  }

  var tbG = document.getElementById('pcx-det-pagos');
  if (tbG) {
    var pagos = st.pagos.slice().sort(function(a, b) {
      return String(b.fecha_confirmacion || '').localeCompare(String(a.fecha_confirmacion || ''));
    });
    tbG.innerHTML = pagos.map(function(pg) {
      var nApp = apps.filter(function(a) { return a.pago_id === pg.id; }).length;
      return '<tr><td>' + esc(pg.id) + '</td><td>' + esc(pg.fecha_confirmacion || '—') + '</td><td>' + esc(pg.fecha_bancaria || '—') + '</td><td style="text-align:right;font-weight:700;">' + fmt(pg.monto || 0) + '</td><td>' + esc(pg.evidencia || '') + '</td><td style="text-align:center;">' + nApp + '</td></tr>';
    }).join('') || '<tr><td colspan="6" style="color:var(--text-faint);">Sin pagos registrados</td></tr>';
  }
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
  var kind = kindEl ? kindEl.value : 'semana';
  var provEl = document.getElementById('pcx-pdf-proveedor');
  var provId = provEl ? provEl.value : '';
  var d = pactosCxpD();
  var ts = new Date().toLocaleString('es-CL', { dateStyle: 'long', timeStyle: 'short' });
  var html = '';
  if (kind === 'semana') {
    html = pactosCxpPdfSemanaHtml(d, ts);
  } else if (kind === 'facturas') {
    html = pactosCxpPdfFacturasHtml(d, ts, provId);
  } else {
    html = pactosCxpPdfProveedorHtml(d, ts, provId);
  }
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

function pactosCxpPdfSemanaHtml(d, ts) {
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
  return '<div class="print-page"><div class="print-header"><div class="print-title">Pactos / Cuentas por pagar — Vista semanal</div><div class="print-sub">Aquí Jaime · ' + esc(ts) + ' · Corte ' + esc((d.meta && d.meta.corte) || '') + '</div></div>' +
    sec('Confirmados Diego (no mezclar con proyección)', conf.lineas, conf.total, conf.nota) +
    sec('Programados NO confirmados (foto documental)', proy.lineas, proy.total, proy.nota) +
    '<div class="print-sec"><div class="print-sec-title">Fuera de estos totales</div><ul style="font-size:10px;">' +
    (d.fuera_de_semana || []).map(function(f) { return '<li><b>' + esc(f.item) + '</b>: ' + esc(f.detalle) + '</li>'; }).join('') +
    '</ul></div></div>';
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
    '<div class="print-sec"><div class="print-sec-title">Facturas Lisa (' + st.facsAll.length + ', saldo&gt;0: ' + st.facsSaldo.length + ')</div><table class="print-table"><thead><tr><th>Tipo</th><th>Folio</th><th>Estado Lisa</th><th>Saldo</th></tr></thead><tbody>' +
    st.facsAll.slice(0, 60).map(function(f) {
      return '<tr><td>' + esc(f.tipo_documento || '') + '</td><td>' + esc(f.folio) + '</td><td>' + esc(pactosCxpFacEstadoLabel(f)) + '</td><td style="text-align:right;">' + fmt(f.saldo || 0) + '</td></tr>';
    }).join('') + '</tbody></table></div>' +
    '<div class="print-sec"><div class="print-sec-title">Pagos registrados</div><table class="print-table"><thead><tr><th>Fecha conf.</th><th>Monto</th><th>Evidencia</th></tr></thead><tbody>' +
    st.pagos.slice(0, 40).map(function(pg) {
      return '<tr><td>' + esc(pg.fecha_confirmacion || '—') + '</td><td style="text-align:right;">' + fmt(pg.monto || 0) + '</td><td>' + esc(pg.evidencia || '') + '</td></tr>';
    }).join('') + '</tbody></table></div></div>';
}
