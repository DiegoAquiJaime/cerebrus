#!/usr/bin/env python3
"""Carga la semana SAC 30 nov–6 dic 2026 con las líneas que tienen monto.

Solo escribe sacCargas de R|2026-11-30|2026-12-06 y fija el período.
No modifica otras semanas, cierres, créditos, facturas, ventas, propinas ni inventario.
No envía pInv. No inventa montos ni carga conceptos en blanco.

PRISCILA BCI queda en 550000 (no 600000). Priscila – Gastos Comunes es otra línea, 600000.
Si esa línea BCI ya existía en 600000, se corrige el monto sin duplicarla.
"""
import copy
import json
import time
import unicodedata
from pathlib import Path
from urllib.request import Request, build_opener, HTTPHandler, HTTPSHandler

API = 'https://script.google.com/macros/s/AKfycbzuICFPRwtELyBL4oOmcQXfc_JuFpulUF0MhaeCDrEw2q1IwnmyxkeCe40AtnleVNkZgQ/exec'
OUT = Path(__file__).resolve().parent
NEW_KEY = 'R|2026-11-30|2026-12-06'
PERIOD = {'type': 'range', 'start': '2026-11-30', 'end': '2026-12-06'}

P_FAC = ['facturas']
P_SEM = [
    'sacCargas', 'sacBorrados', 'sacIngresos', 'sacCierresHistorial', 'sacPeriodoTrabajo',
    'sacSemanaTrabajo', 'sacFinanciamientoRegistro', 'sacEfectivo', 'sacCajaChica',
    'sacCajaChicaNota', 'sacReservaSaldo', 'sacReservaMovs', 'sacMerc',
    'pagosSemanales', 'vsData', 'vsExtraData', 'facSemana', 'facSemHoySel',
    'facSemHoyMeta', 'facSemHistorialPagos', 'mercaderiaSemanasSimple',
]
P_MISC = ['propinas', 'informesDiarios', 'sebasFinanzas', 'creditos']
P_INV = [
    'inventario', 'preciosProveedor', 'semanaActiva', 'semanasHistorial',
    'catInventario', 'unidadesInventario', 'movimientos', 'movimientosAudit',
    'movimientosArchivo', 'invFamilias', 'invBodegaN3Applied',
    'inventorySnapshotId', 'inventorySnapshotDate', 'inventorySnapshotSource',
]
PART_KEYS = set(P_FAC + P_SEM + P_MISC + P_INV)

# Solo líneas con monto legible en la hoja del 30 nov al 6 dic 2026.
# Tachados (1ª quincena, supermercado, cuota Matías anterior, Serviplaga anterior) no entran.
CARGAS = [
    ('2ª Quincena (Día 30)', 'RRHH', 3218250),
    ('Turnos y Dobles', 'RRHH', 1200000),
    ('Bono Locomoción', 'RRHH', 200000),
    ('Bono Basura', 'Bono', 21000),
    ('Bono Comedor', 'RRHH', 120000),
    ('Bono Marcelo', 'RRHH', 100000),
    ('Bono Chef', 'RRHH', 200000),
    ('Lavado Jiménez', 'RRHH', 70000),
    ('Javier Audiovisual', 'RRHH', 297500),
    ('Abogada', 'Servicio', 350000),
    ('Abastible', 'Servicio', 671671),
    ('Chilquinta (Luz / Abono)', 'Servicio', 400000),
    ('Mantención', 'Servicio', 600000),
    ('Bodegaje', 'Servicio', 174000),
    ('Pacto Proveedores', 'Proveedor', 3732669),
    ('Crédito Informal Alberto', 'Crédito', 2250000),
    ('Crédito Informal Matías/Pancho', 'Crédito', 3000000),
    ('Crédito Matías a Priscila', 'Crédito', 303000),
    ('Cuota Matías', 'Crédito', 1250000),
    ('Crédito Fogape', 'Crédito', 3600000),
    ('Caja Los Andes Paula', 'Crédito', 235000),
    ('Retiro Personal Sebastián', 'Retiro', 250000),
    ('Sra. Paty – Retiro Personal', 'Retiro', 550000),
    ('PRISCILA BCI', 'Otro', 550000),
    ('Priscila – Gastos Comunes', 'Otro', 600000),
    ('Fruttalo F°50438', 'Otro', 429938),
    ('Comercial Logistic F°50438', 'Otro', 220511),
    ('Comercial Logistic F°50439', 'Otro', 266892),
    ('La Vinoteca F°730043', 'Otro', 501529),
    ('Lepe F°13417', 'Otro', 210437),
    ('Gustavo Schele', 'Otro', 827657),
    ('Ebisu P°2802', 'Otro', 852387),
    ('Intertrade', 'Otro', 140000),
    ('Serviplaga', 'Otro', 523600),
    ('Río Sur F°5150', 'Otro', 831753),
    ('Beef and Fish', 'Otro', 110000),
    ('Comercial Logistic F°50442', 'Otro', 228561),
    ('Cohesa SPA F°7649, 7777, 7867', 'Otro', 424116),
]


class NoRedirect(HTTPHandler):
    def http_response(self, req, resp):
        return resp
    https_response = http_response


def opener():
    return build_opener(NoRedirect, HTTPSHandler)


def fetch_json(method, url, data=None, tries=5):
    last = None
    body = json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode('utf-8') if data is not None else None
    for _ in range(tries):
        headers = {'Cache-Control': 'no-cache'}
        if body is not None:
            headers['Content-Type'] = 'application/json'
        req = Request(url, data=body, headers=headers, method=method)
        try:
            resp = opener().open(req, timeout=300)
            loc = resp.headers.get('Location')
            if loc and resp.status in (301, 302, 303, 307, 308):
                req2 = Request(loc, data=body, headers=headers, method=method)
                resp = opener().open(req2, timeout=300)
            raw = resp.read()
            text = raw.decode('utf-8', errors='replace')
            if not text.lstrip().startswith('{'):
                last = f'non-json {resp.status} {text[:180]!r}'
                continue
            return json.loads(text)
        except Exception as e:
            last = str(e)
    raise SystemExit(f'{method} falló: {last}')


def dump(obj):
    return json.dumps(obj, sort_keys=True, ensure_ascii=False, separators=(',', ':'))


def fold(s):
    s = str(s or '').replace('–', ' ').replace('—', ' ').replace('-', ' ')
    s = ''.join(ch for ch in unicodedata.normalize('NFD', s) if unicodedata.category(ch) != 'Mn')
    return ' '.join(s.upper().split())


def kind(nombre):
    n = fold(nombre)
    if 'BCI' in n and 'PRISCILA' in n:
        return 'bci'
    if 'GASTOS COMUNES' in n and 'PRISCILA' in n:
        return 'ggcc'
    return 'name:' + n


def split_parts(st, nid):
    stripped = copy.deepcopy(st)
    parts = {}
    for part_id, keys in (('pFac', P_FAC), ('pSem', P_SEM), ('pMisc', P_MISC)):
        obj = {}
        for k in keys:
            if k in stripped:
                obj[k] = stripped[k]
                del stripped[k]
        parts[part_id] = json.dumps(obj, ensure_ascii=False, separators=(',', ':'))
    for k in list(PART_KEYS):
        stripped.pop(k, None)
    stripped['_partitioned'] = True
    stripped['_partitionV'] = 1
    stripped['_partitionIds'] = ['pInv', 'pFac', 'pSem', 'pMisc']
    parts['main'] = json.dumps({'state': stripped, 'nid': nid}, ensure_ascii=False, separators=(',', ':'))
    if 'pInv' in parts:
        raise SystemExit('NO se debe enviar pInv')
    return parts


def other_week_cargas(st):
    bag = st.get('sacCargas') or {}
    if not isinstance(bag, dict):
        return bag
    return {k: bag[k] for k in bag if k != NEW_KEY}


def new_row(now_ms, i, nombre, cat, monto):
    return {
        'id': f'sc_{now_ms}_{i:02d}',
        'nombre': nombre,
        'cat': cat,
        'monto': monto,
        'montoReal': None,
        'estado': 'nopagado',
        'resp': '',
        'nota': '',
        '_updatedAt': now_ms,
    }


def merge_week(existing, now_ms):
    """Actualiza la semana en el orden de la hoja. No duplica BCI ni gastos comunes."""
    existing = [c for c in (existing or []) if isinstance(c, dict)]
    consumed = set()
    result = []
    dropped = []

    def take(k):
        found = None
        for i, c in enumerate(existing):
            if i in consumed:
                continue
            if kind(c.get('nombre')) == k:
                if found is None:
                    found = i
                else:
                    consumed.add(i)
                    dropped.append(c.get('nombre'))
        return found

    for i, (nombre, cat, monto) in enumerate(CARGAS):
        idx = take(kind(nombre))
        if idx is None:
            result.append(new_row(now_ms, i, nombre, cat, monto))
            continue
        consumed.add(idx)
        c = copy.deepcopy(existing[idx])
        changed = (c.get('nombre') != nombre) or (int(c.get('monto') or 0) != monto)
        c['nombre'] = nombre
        c['monto'] = monto
        if not c.get('cat'):
            c['cat'] = cat
        if changed:
            c['_updatedAt'] = now_ms
        result.append(c)

    extras = []
    for i, c in enumerate(existing):
        if i not in consumed:
            extras.append(copy.deepcopy(c))
            result.append(extras[-1])
    return result, dropped, extras


def sheet_view(rows):
    return [
        {'nombre': c.get('nombre'), 'cat': c.get('cat'), 'monto': int(c.get('monto') or 0), 'estado': c.get('estado')}
        for c in rows
        if kind(c.get('nombre')) in {kind(n) for n, _, _ in CARGAS}
        or any(kind(c.get('nombre')) == kind(n) for n, _, _ in CARGAS)
    ]


def assert_sheet(rows):
    by = {}
    for c in rows:
        k = kind(c.get('nombre'))
        by.setdefault(k, []).append(c)
    errors = []
    for nombre, _cat, monto in CARGAS:
        k = kind(nombre)
        hits = by.get(k) or []
        if len(hits) != 1:
            errors.append(f'{nombre}: {len(hits)} líneas')
            continue
        got = hits[0]
        if got.get('nombre') != nombre:
            errors.append(f'nombre {got.get("nombre")!r} != {nombre!r}')
        if int(got.get('monto') or 0) != monto:
            errors.append(f'{nombre}: monto {got.get("monto")} != {monto}')
    bci = by.get('bci') or []
    if any(int(c.get('monto') or 0) == 600000 for c in bci):
        errors.append('PRISCILA BCI sigue en 600000')
    if errors:
        raise SystemExit('hoja no cuadra: ' + '; '.join(errors))


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    names = [n for n, _, _ in CARGAS]
    if len(names) != len(set(kind(n) for n in names)):
        raise SystemExit('hay dos líneas de la hoja con la misma clave')
    bci = [m for n, _, m in CARGAS if n == 'PRISCILA BCI']
    ggcc = [m for n, _, m in CARGAS if n == 'Priscila – Gastos Comunes']
    q = [m for n, _, m in CARGAS if n.startswith('2ª Quincena')]
    aba = [m for n, _, m in CARGAS if n == 'Abastible']
    if bci != [550000] or ggcc != [600000] or q != [3218250] or aba != [671671]:
        raise SystemExit('montos corregidos no están en la lista')
    expected_n = len(CARGAS)
    expected_total = sum(m for _, _, m in CARGAS)

    print('1) Leyendo nube…')
    cloud = fetch_json('GET', API + '?action=getState&merge=1')
    if not cloud.get('ok'):
        raise SystemExit(cloud)
    st = cloud['data']['state']
    nid = cloud['data'].get('nid')
    (OUT / '00-cloud-before.json').write_text(json.dumps(cloud, ensure_ascii=False), encoding='utf-8')

    existing = (st.get('sacCargas') or {}).get(NEW_KEY) or []
    if not isinstance(existing, list):
        raise SystemExit('sacCargas de la semana nueva no es una lista')

    other_before = dump(other_week_cargas(st))
    vs_before = dump(st.get('vsData'))
    extra_before = dump(st.get('vsExtraData'))
    ing_before = dump(st.get('sacIngresos'))
    cierres_before = dump(st.get('sacCierresHistorial'))
    cred_before = dump(st.get('creditos'))
    fac_before = dump(st.get('facturas'))
    prop_before = dump(st.get('propinas'))
    inf_before = dump(st.get('informesDiarios'))
    inv_before = dump({k: st.get(k) for k in P_INV})
    period_before = st.get('sacPeriodoTrabajo')

    now_ms = int(time.time() * 1000)
    # Reemplaza solo esta clave por la lista de la hoja. No conserva ni duplica lo que hubiera.
    rows = [new_row(now_ms, i, n, c, m) for i, (n, c, m) in enumerate(CARGAS)]
    dropped = [c.get('nombre') for c in existing if isinstance(c, dict)]
    extras = []
    assert_sheet(rows)
    sheet_total = sum(int(c.get('monto') or 0) for c in rows if any(kind(c.get('nombre')) == kind(n) for n, _, _ in CARGAS))
    if sheet_total != expected_total:
        raise SystemExit(f'total de la hoja no cuadra: {sheet_total} != {expected_total}')

    work = copy.deepcopy(st)
    if not isinstance(work.get('sacCargas'), dict):
        work['sacCargas'] = {}
    work['sacCargas'][NEW_KEY] = rows
    work['sacPeriodoTrabajo'] = PERIOD
    if 'sacSemanaTrabajo' in work:
        del work['sacSemanaTrabajo']

    if dump(other_week_cargas(work)) != other_before:
        raise SystemExit('ABORT: se iban a tocar otras semanas')
    if dump(work.get('vsData')) != vs_before or dump(work.get('vsExtraData')) != extra_before:
        raise SystemExit('ABORT: ventas')
    if dump(work.get('sacIngresos')) != ing_before:
        raise SystemExit('ABORT: ingresos')
    if dump(work.get('sacCierresHistorial')) != cierres_before:
        raise SystemExit('ABORT: cierres')
    if dump(work.get('creditos')) != cred_before:
        raise SystemExit('ABORT: créditos')
    if dump(work.get('facturas')) != fac_before:
        raise SystemExit('ABORT: facturas')
    if dump(work.get('propinas')) != prop_before or dump(work.get('informesDiarios')) != inf_before:
        raise SystemExit('ABORT: propinas o informes')
    if dump({k: work.get(k) for k in P_INV}) != inv_before:
        raise SystemExit('ABORT: inventario')

    preview = {
        'period_before': period_before,
        'new_key': NEW_KEY,
        'existing_n': len(existing),
        'existing_bci': [
            {'nombre': c.get('nombre'), 'monto': c.get('monto')}
            for c in existing if isinstance(c, dict) and kind(c.get('nombre')) == 'bci'
        ],
        'dropped_duplicates': dropped,
        'extras': [{'nombre': c.get('nombre'), 'monto': c.get('monto')} for c in extras],
        'n': len(rows),
        'sheet_n': expected_n,
        'total': sum(int(c.get('monto') or 0) for c in rows),
        'sheet_total': expected_total,
        'cargas': [{'nombre': c.get('nombre'), 'cat': c.get('cat'), 'monto': c.get('monto')} for c in rows],
    }
    (OUT / '01-payload-preview.json').write_text(json.dumps(preview, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({k: preview[k] for k in (
        'period_before', 'new_key', 'existing_n', 'existing_bci', 'dropped_duplicates', 'n', 'sheet_n', 'total', 'sheet_total'
    )}, ensure_ascii=False, indent=2))

    unchanged = dump(rows) == dump(existing) and period_before == PERIOD and 'sacSemanaTrabajo' not in st
    if unchanged:
        print('La semana ya estaba correcta. No reescribo.')
        (OUT / '03-verify.json').write_text(json.dumps({'skipped_save': True, **preview}, ensure_ascii=False, indent=2), encoding='utf-8')
        return

    parts = split_parts(work, nid)
    print('part sizes', {k: len(v) for k, v in parts.items()})
    if 'pInv' in parts:
        raise SystemExit('ABORT pInv')

    print('2) Guardando…')
    result = fetch_json('POST', API, {
        'action': 'saveParted',
        'user': 'Diego',
        'description': 'Semana SAC 30 nov–6 dic 2026. PRISCILA BCI 550000 y Gastos Comunes 600000, sin duplicar. No toca otras semanas.',
        'parts': parts,
    })
    (OUT / '02-save-result.json').write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
    if not result.get('ok'):
        raise SystemExit('saveParted falló: ' + json.dumps(result, ensure_ascii=False)[:800])

    print('3) Verificando…')
    after = fetch_json('GET', API + '?action=getState&merge=1')
    ast = after['data']['state']
    got = (ast.get('sacCargas') or {}).get(NEW_KEY) or []
    assert_sheet(got)
    got_total = sum(int((c or {}).get('monto') or 0) for c in got)
    bci_rows = [c for c in got if kind(c.get('nombre')) == 'bci']
    ggcc_rows = [c for c in got if kind(c.get('nombre')) == 'ggcc']
    checks = {
        'ok': after.get('ok'),
        'version': (after.get('meta') or {}).get('version'),
        'lastUser': (after.get('meta') or {}).get('lastUser'),
        'other_weeks_equal': dump(other_week_cargas(ast)) == other_before,
        'vs_equal': dump(ast.get('vsData')) == vs_before,
        'extra_equal': dump(ast.get('vsExtraData')) == extra_before,
        'ingresos_equal': dump(ast.get('sacIngresos')) == ing_before,
        'cierres_equal': dump(ast.get('sacCierresHistorial')) == cierres_before,
        'creditos_equal': dump(ast.get('creditos')) == cred_before,
        'facturas_equal': dump(ast.get('facturas')) == fac_before,
        'propinas_equal': dump(ast.get('propinas')) == prop_before,
        'informes_equal': dump(ast.get('informesDiarios')) == inf_before,
        'inventario_equal': dump({k: ast.get(k) for k in P_INV}) == inv_before,
        'period': ast.get('sacPeriodoTrabajo'),
        'new_n': len(got),
        'new_total': got_total,
        'bci': [{'nombre': c.get('nombre'), 'monto': c.get('monto')} for c in bci_rows],
        'gastos_comunes': [{'nombre': c.get('nombre'), 'monto': c.get('monto')} for c in ggcc_rows],
        'new_names': [c.get('nombre') for c in got],
        'new_montos': [int(c.get('monto') or 0) for c in got],
        'sac_keys': sorted((ast.get('sacCargas') or {}).keys()),
    }
    (OUT / '03-verify.json').write_text(json.dumps(checks, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({k: checks[k] for k in checks if k not in ('new_names', 'new_montos', 'sac_keys')}, ensure_ascii=False, indent=2))
    ok = (
        checks['other_weeks_equal'] and checks['vs_equal'] and checks['extra_equal']
        and checks['ingresos_equal'] and checks['cierres_equal'] and checks['creditos_equal']
        and checks['facturas_equal'] and checks['propinas_equal'] and checks['informes_equal']
        and checks['inventario_equal']
        and checks['period'] == PERIOD
        and checks['new_n'] == expected_n + len(extras)
        and checks['new_total'] == expected_total + sum(int(c.get('monto') or 0) for c in extras)
        and len(bci_rows) == 1 and bci_rows[0].get('nombre') == 'PRISCILA BCI' and int(bci_rows[0].get('monto') or 0) == 550000
        and len(ggcc_rows) == 1 and int(ggcc_rows[0].get('monto') or 0) == 600000
        and checks['new_names'][:expected_n] == [n for n, _, _ in CARGAS]
        and checks['new_montos'][:expected_n] == [m for _, _, m in CARGAS]
        and [c.get('cat') for c in got[:expected_n]] == [c for _, c, _ in CARGAS]
        and {c.get('estado') for c in got} == {'nopagado'}
    )
    if not ok:
        raise SystemExit('VERIFICACIÓN FALLÓ')
    print('OK', expected_n, expected_total, OUT)


if __name__ == '__main__':
    main()
