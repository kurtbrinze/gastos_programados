/* Control de Pagos · Rinze Studio
   Pagos mensuales programados por rubro (TC, EEGSA, CASA, COLE, OTROS),
   con cuotas extraordinarias, total por rubro y total del mes. Datos en el
   navegador y, con una clave, sincronizados entre equipos por api/sync.js
   (Vercel Blob). Tablas y botones con las reglas comunes de Rinze
   (rz-tablas.js: ordenar/mover columnas, sin saltos, botones de tamaño fijo). */
'use strict';

const VERSION = 'V.5';
const CHANGELOG = [
  ['V.5', '2026-12-20', 'Vista Por fecha: los pagos del mes ordenados por día de pago, con el monto ya calculado, vencidos y próximos resaltados y los completados abajo. Marcar ahí también marca Pagado en el mes. El día sale de Parámetros y se puede cambiar sólo para un mes. Recordatorios en el celular y la laptop 5 días antes y el día de pago si no está pagado.'],
  ['V.4', '2026-12-20', 'Títulos de las columnas centrados en todas las tablas.'],
  ['V.3', '2026-12-20', 'Pagos del mes: columna propia para la conversión del $ a Q (Monto Q · Monto $ · $ en Q · Nota · Total Q), con encabezados alineados a cada columna.'],
  ['V.2', '2026-12-20', 'Módulo Parámetros: rubros y conceptos (agregar, cambiar, ocultar, ordenar y quitar), cuotas extraordinarias por rubro o concepto (monto, número de cuotas y primer mes; aparecen solas en cada mes con su número de cuota) y tipo de cambio general y por mes. Botón de tema oscuro/claro en la barra. Tablas de ancho fijo que no saltan al escribir; Enter baja al mismo campo de la siguiente fila. Reglas de tablas de Rinze (ordenar y mover columnas). Enero 2027: Mant C Q1,245 + cuota extraordinaria Q350 (6/6); ACF sin monto.'],
  ['V.1', '2026-12-20', 'Primera versión: pagos del mes por rubro con montos en Q y en $, sumas en la casilla (41.99+222.07), marca de pagado, totales por rubro y del mes, resumen anual, copiar el mes anterior, respaldo y sincronización entre celular y laptop.'],
];
const LS_STATE = 'pagos.state.v1';
const LS_KEY = 'pagos.syncKey';
const LS_PENDING = 'pagos.pending';
const LS_LASTSYNC = 'pagos.lastSync';
const LS_MES = 'pagos.mes';
const COLS = ['rubros', 'conceptos', 'meses', 'pagos', 'cuotas', 'config'];
const TC_DEF = 8; // tipo de cambio de fábrica (Q por $)

/* ---------------- Utilidades ---------------- */
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MESES_C = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const fmtN = (n) => (Math.round((n || 0) * 100) / 100).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const Q = (n) => 'Q ' + fmtN(n);
const mesId = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
const mesNombre = (id) => { const [y, m] = String(id).split('-'); return MESES[+m - 1] + ' ' + y; };
const mesCorto = (id) => { const [y, m] = String(id).split('-'); return MESES_C[+m - 1] + ' ' + y; };
const mesMas = (id, n) => { const [y, m] = id.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return mesId(d); };
const mesesEntre = (a, b) => { const [ya, ma] = a.split('-').map(Number), [yb, mb] = b.split('-').map(Number); return (yb - ya) * 12 + (mb - ma); };
const esMes = (s) => /^\d{4}-\d{2}$/.test(String(s || ''));

/* Evalúa lo que se escribe en un monto: 1,245 + 350 · 41.99+222.07+14.67 · 24*8.
   Devuelve null si no es una expresión válida. */
function evalExpr(s) {
  s = String(s ?? '').trim();
  if (!s) return 0;
  s = s.replace(/[Qq$\s]/g, '').replace(/,(?=\d{3}(\D|$))/g, '').replace(/,/g, '.').replace(/[x×]/gi, '*');
  if (!/^[0-9.+\-*/()]+$/.test(s)) return null;
  let i = 0;
  const peek = () => s[i];
  function num() {
    if (peek() === '(') { i++; const v = add(); if (peek() !== ')') throw 0; i++; return v; }
    if (peek() === '-') { i++; return -num(); }
    const m = /^\d*\.?\d+|^\d+\.?/.exec(s.slice(i)); if (!m) throw 0; i += m[0].length; return parseFloat(m[0]);
  }
  function mul() { let v = num(); while (peek() === '*' || peek() === '/') { const o = s[i++]; const w = num(); v = o === '*' ? v * w : v / w; } return v; }
  function add() { let v = mul(); while (peek() === '+' || peek() === '-') { const o = s[i++]; const w = mul(); v = o === '+' ? v + w : v - w; } return v; }
  try { const v = add(); if (i !== s.length || !isFinite(v)) return null; return v; } catch (_) { return null; }
}
const hasOp = (s) => /[+\-*/x×]/.test(String(s || '').replace(/^\s*-/, ''));

const ICON = {
  mes: '<path d="M4 6h16v14H4zM4 10h16M9 3v4M15 3v4"/>',
  anual: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',
  param: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  ajustes: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  izq: '<path d="M15 18l-6-6 6-6"/>',
  der: '<path d="M9 18l6-6-6-6"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  copiar: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  arriba: '<path d="M18 15l-6-6-6 6"/>',
  abajo: '<path d="M6 9l6 6 6-6"/>',
  ojo: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  ojoNo: '<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  borrar: '<path d="M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3"/>',
  mas: '<path d="M12 5v14M5 12h14"/>',
  imprimir: '<path d="M6 9V3h12v6M6 18H4v-7h16v7h-2M8 14h8v7H8z"/>',
  sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  luna: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  fechas: '<path d="M4 6h16v14H4zM4 10h16M9 3v4M15 3v4M8.5 15l2 2 4-4"/>',
  campana: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
  extra: '<path d="M7 4v8a3 3 0 0 0 3 3h9M15 11l4 4-4 4"/>',
};
const ic = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n]}</svg>`;
let rzN = 0;
/* Logo oficial Rinze Studio con los colores del tema (se lee en oscuro y en claro). */
const rinze = (h = 22) => {
  const g = 'rzg' + rzN, t = 'rzt' + rzN, f = 'rzf' + (rzN++);
  const st = `fill="none" stroke="url(#${g})" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"`;
  return `<span class="rinze" title="Rinze Studio"><svg role="img" aria-label="Rinze Studio" height="${h}" width="${Math.round(h * 920 / 320)}" viewBox="0 0 920 320"><defs>
<linearGradient id="${g}" x1="10%" y1="10%" x2="90%" y2="90%"><stop offset="0%" style="stop-color:var(--rz-logo-1,#F3F4F6)"/><stop offset="45%" style="stop-color:var(--rz-logo-2,#9CA3AF)"/><stop offset="100%" style="stop-color:var(--rz-logo-2,#9CA3AF)"/></linearGradient>
<linearGradient id="${t}" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" style="stop-color:var(--rz-logo-1,#F3F4F6)"/><stop offset="100%" style="stop-color:var(--rz-logo-2,#9CA3AF)"/></linearGradient>
<filter id="${f}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="5" result="blur"/><feComposite in="SourceGraphic" in2="blur" operator="over"/></filter></defs>
<g transform="translate(55,45)"><path d="M35 25L135 25A68 68 0 0 1 135 161L122 161L195 235L152 235L88 168L58 168L58 235L35 235L35 142L85 142" ${st}/><path d="M85 68L132 68A26 26 0 0 1 132 120L95 120" ${st}/><path d="M35 102L35 25L85 142" ${st}/>
<g fill="url(#${g})"><circle cx="35" cy="25" r="13"/><circle cx="85" cy="68" r="12"/><circle cx="85" cy="142" r="12"/><circle cx="122" cy="161" r="12"/><circle cx="35" cy="235" r="13"/><circle cx="195" cy="235" r="13"/></g></g>
<g transform="translate(315,45)" font-family="Inter,-apple-system,'Segoe UI',Roboto,sans-serif"><text x="0" y="138" font-size="136" font-weight="600" fill="var(--rz-tx,#F3F4F6)" letter-spacing="-2">Rinze</text><text x="6" y="218" font-size="52" font-weight="500" fill="url(#${t})" letter-spacing="22">STUDIO</text></g></svg></span>`;
};

/* ---------------- Estado ---------------- */
function emptyState() { const c = {}; COLS.forEach((k) => (c[k] = {})); return { v: 1, col: c }; }
let S = loadState();
function loadState() {
  try {
    const raw = localStorage.getItem(LS_STATE);
    if (raw) { const s = JSON.parse(raw); s.col = s.col || {}; COLS.forEach((k) => (s.col[k] = s.col[k] || {})); return s; }
  } catch (e) { console.error(e); }
  return emptyState();
}
function persist(push = true) {
  localStorage.setItem(LS_STATE, JSON.stringify(S));
  if (push) { localStorage.setItem(LS_PENDING, '1'); schedulePush(); updateSyncUI(); }
}
function all(col) { return Object.values(S.col[col]).filter((r) => !r._d); }
function get(col, id) { const r = S.col[col][id]; return r && !r._d ? r : null; }
function put(col, rec, push = true) { rec._u = Date.now(); S.col[col][rec.id] = rec; persist(push); }
function del(col, id) { S.col[col][id] = { id, _d: 1, _u: Date.now() }; persist(); }
function mergeCols(a, b) {
  const out = {};
  COLS.forEach((c) => {
    out[c] = Object.assign({}, (a && a[c]) || {});
    const src = (b && b[c]) || {};
    Object.keys(src).forEach((id) => { const r = src[id], cur = out[c][id]; if (!cur || (r._u || 0) > (cur._u || 0)) out[c][id] = r; });
  });
  return out;
}

const byOrden = (a, b) => (a.orden || 0) - (b.orden || 0) || String(a.nombre).localeCompare(String(b.nombre), 'es', { numeric: true });
const rubros = (todos) => all('rubros').filter((r) => todos || r.activo !== false).sort(byOrden);
const conceptos = (rubroId, todos) => all('conceptos').filter((c) => c.rubro === rubroId && (todos || c.activo !== false)).sort(byOrden);
const pagoId = (mes, con) => mes + '|' + con;
const pago = (mes, con) => get('pagos', pagoId(mes, con));
const config = () => get('config', 'general') || { id: 'general', tc: String(TC_DEF) };
const tcGeneral = () => evalExpr(config().tc) || TC_DEF;
const tcPropio = (mes) => { const m = get('meses', mes); return m && String(m.tc || '').trim() && evalExpr(m.tc) ? m.tc : ''; };
const tcMes = (mes) => { const p = tcPropio(mes); return p ? evalExpr(p) : tcGeneral(); };

/* Cuotas extraordinarias: monto fijo durante N meses desde el primer mes. */
function cuotaEn(c, mes) {
  if (!c || c.activo === false || !esMes(c.inicio)) return 0;
  const n = mesesEntre(c.inicio, mes) + 1, tot = Math.max(1, parseInt(c.cuotas, 10) || 1);
  return n >= 1 && n <= tot ? n : 0;
}
const ultimoMes = (c) => (esMes(c.inicio) ? mesMas(c.inicio, Math.max(1, parseInt(c.cuotas, 10) || 1) - 1) : '');
const cuotas = () => all('cuotas').sort((a, b) => String(a.inicio).localeCompare(String(b.inicio)) || String(a.desc).localeCompare(String(b.desc)));
const cuotasMes = (mes, rubroId) => cuotas().filter((c) => c.rubro === rubroId && cuotaEn(c, mes));
const montoCuota = (c, tc) => (evalExpr(c.q) || 0) + (evalExpr(c.usd) || 0) * tc;

/* Monto en Q de un pago: Q + ($ × tipo de cambio) */
function montoPago(p, tc) {
  if (!p) return 0;
  return (evalExpr(p.q) || 0) + (evalExpr(p.usd) || 0) * tc;
}
function totalesMes(mes) {
  const tc = tcMes(mes); const por = {}; let total = 0, pagado = 0;
  rubros(true).forEach((r) => {
    let t = 0;
    conceptos(r.id, true).forEach((c) => {
      const p = pago(mes, c.id), m = montoPago(p, tc);
      t += m; if (p && p.pagado) pagado += m;
    });
    cuotasMes(mes, r.id).forEach((c) => {
      const m = montoCuota(c, tc), p = pago(mes, 'q-' + c.id);
      t += m; if (p && p.pagado) pagado += m;
    });
    por[r.id] = t; total += t;
  });
  return { por, total, pagado, pendiente: total - pagado, tc };
}
const mesTieneDatos = (mes) => all('pagos').some((p) => p.mes === mes && (evalExpr(p.q) || evalExpr(p.usd)));

/* ---------------- Carga inicial ----------------
   Rubros y conceptos de la hoja de pagos, y lo anotado para enero 2027.
   Ids fijos y _u bajo: cualquier cambio real (de cualquier equipo) gana. */
const SEED = {
  rubros: [
    { id: 'r-tc', nombre: 'TC', desc: 'Tarjetas de crédito', orden: 1 },
    { id: 'r-eegsa', nombre: 'EEGSA', desc: 'Empresa eléctrica', orden: 2 },
    { id: 'r-casa', nombre: 'CASA', desc: 'Mantenimiento y agua', orden: 3 },
    { id: 'r-cole', nombre: 'COLE', desc: 'Colegiaturas de Cori y cursos extra aula', orden: 4 },
    { id: 'r-otros', nombre: 'OTROS', desc: 'GPS del carro y gastos de casa (ACF)', orden: 5 },
  ],
  conceptos: [
    ['c-tc-8948', 'r-tc', '8948'], ['c-tc-999', 'r-tc', '999'], ['c-tc-bac', 'r-tc', 'BAC'], ['c-tc-interb', 'r-tc', 'INTERB'], ['c-tc-ficohsa', 'r-tc', 'FICOHSA'],
    ['c-ee-cortijo', 'r-eegsa', 'Cortijo'], ['c-ee-ll', 'r-eegsa', 'LL'],
    ['c-ca-mantc', 'r-casa', 'Mant C'], ['c-ca-mantll', 'r-casa', 'Mant LL'], ['c-ca-agualuz', 'r-casa', 'Agualuz'],
    ['c-co-mens', 'r-cole', 'Mens'], ['c-co-inge', 'r-cole', 'Curso Inge'],
    ['c-ot-gps', 'r-otros', 'GPS'], ['c-ot-acf', 'r-otros', 'ACF'],
  ],
  mes: '2027-01',
  pagos: {
    'c-tc-8948': { q: '11296' },
    'c-tc-999': { q: '2846' },
    'c-tc-bac': { q: '240', usd: '24' },
    'c-ee-ll': { q: '41.99+222.07+14.67' },
    'c-ca-mantc': { q: '1245' },
    'c-ca-mantll': { q: '1300' },
    'c-ca-agualuz': { q: '448' },
  },
};
function seed() {
  if (!localStorage.getItem('pagos.seeded')) {
    const T = 1;
    SEED.rubros.forEach((r) => { if (!S.col.rubros[r.id]) S.col.rubros[r.id] = Object.assign({ activo: true, _u: T }, r); });
    SEED.conceptos.forEach(([id, rubro, nombre], i) => { if (!S.col.conceptos[id]) S.col.conceptos[id] = { id, rubro, nombre, dia: '', orden: i + 1, activo: true, _u: T }; });
    Object.entries(SEED.pagos).forEach(([con, v]) => {
      const id = pagoId(SEED.mes, con);
      if (!S.col.pagos[id]) S.col.pagos[id] = Object.assign({ id, mes: SEED.mes, concepto: con, q: '', usd: '', nota: '', pagado: false, _u: T }, v);
    });
    localStorage.setItem('pagos.seeded', '1');
  }
  /* V.2 (confirmado por Kurt): tipo de cambio general 8; Mant C es 1245 fijo y los 350 son una cuota
     extraordinaria de 6 meses que termina en enero 2027; ACF sin monto. Sólo corrige lo que nadie tocó. */
  if (!localStorage.getItem('pagos.seeded2')) {
    const T = 2;
    if (!S.col.config.general) S.col.config.general = { id: 'general', tc: String(TC_DEF), _u: T };
    if (!S.col.cuotas['q-mantc-350']) S.col.cuotas['q-mantc-350'] = { id: 'q-mantc-350', rubro: 'r-casa', concepto: 'c-ca-mantc', desc: 'Cuota extraordinaria', q: '350', usd: '', cuotas: 6, inicio: '2026-08', activo: true, _u: T };
    const mc = S.col.pagos[pagoId(SEED.mes, 'c-ca-mantc')];
    if (!mc || (mc._u || 0) <= 1) S.col.pagos[pagoId(SEED.mes, 'c-ca-mantc')] = Object.assign({}, mc || { id: pagoId(SEED.mes, 'c-ca-mantc'), mes: SEED.mes, concepto: 'c-ca-mantc', usd: '', pagado: false }, { q: '1245', nota: '', _u: T });
    const acf = S.col.pagos[pagoId(SEED.mes, 'c-ot-acf')];
    if (acf && (acf._u || 0) <= 1) S.col.pagos[acf.id] = Object.assign({}, acf, { q: '', usd: '', nota: '', _u: T });
    const m1 = S.col.meses[SEED.mes];
    if (m1 && (m1._u || 0) <= 1) S.col.meses[SEED.mes] = { id: SEED.mes, tc: '', _u: T }; // usa el general
    localStorage.setItem('pagos.seeded2', '1');
  }
  if (!localStorage.getItem('pagos.seeded3')) {
    // Días de pago tomados de la lista de pagos de To Do (sólo en conceptos sin cambios del usuario).
    const DIAS = { 'c-tc-8948': '7', 'c-tc-bac': '8', 'c-tc-999': '9', 'c-tc-interb': '19', 'c-tc-ficohsa': '24', 'c-ee-cortijo': '4', 'c-ee-ll': '16' };
    Object.entries(DIAS).forEach(([id, dia]) => { const c = S.col.conceptos[id]; if (c && !c._d && (c._u || 0) <= 2 && !c.dia) S.col.conceptos[id] = Object.assign({}, c, { dia, _u: 3 }); });
    localStorage.setItem('pagos.seeded3', '1');
  }
  persist(false);
}

/* ---------------- Tema oscuro / claro ---------------- */
const temaActual = () => (document.documentElement.getAttribute('data-tema') === 'claro' ? 'claro' : 'oscuro');
function ponerTema(t) {
  document.documentElement.setAttribute('data-tema', t);
  try { localStorage.setItem('rz.tema', t); } catch (_) {}
  const mc = document.querySelector('meta[name="theme-color"]'); if (mc) mc.content = t === 'claro' ? '#E6EAEF' : '#0D0F12';
  document.querySelectorAll('[data-act="tema"]').forEach((b) => { b.innerHTML = temaBtn(); b.title = 'Cambiar a tema ' + (t === 'oscuro' ? 'claro' : 'oscuro'); });
  document.querySelectorAll('[data-act="tema-set"]').forEach((b) => b.classList.toggle('on', b.dataset.v === t));
}
const temaBtn = () => ic(temaActual() === 'oscuro' ? 'sol' : 'luna') + '<span class="t">' + (temaActual() === 'oscuro' ? 'Tema claro' : 'Tema oscuro') + '</span>';
addEventListener('message', (e) => { if (e.data && e.data.tipo === 'cc:tema' && (e.data.tema === 'claro' || e.data.tema === 'oscuro')) ponerTema(e.data.tema); });

/* ---------------- Interfaz ---------------- */
const ui = { view: 'mes', mes: localStorage.getItem(LS_MES) || '', anio: '', ptab: 'rubros' };
const NAV = [['mes', 'Mes', 'mes'], ['fechas', 'Por fecha', 'fechas'], ['anual', 'Resumen anual', 'anual'], ['param', 'Parámetros', 'param'], ['ajustes', 'Ajustes', 'ajustes']];
const NAV_C = { mes: 'Mes', fechas: 'Fechas', anual: 'Anual', param: 'Parámetros', ajustes: 'Ajustes' };

function shell() {
  $('#sidebar').innerHTML = `<div class="brand"><img src="icons/favicon.svg" alt=""><b>Control de Pagos</b></div>
    ${NAV.map(([v, t, i]) => `<button class="nav-item${ui.view === v ? ' active' : ''}" data-go="${v}">${ic(i)}${t}</button>`).join('')}
    <div class="side-foot"><button class="nav-item tema-btn" data-act="tema" title="Cambiar de tema">${temaBtn()}</button>${rinze(30)}<button class="sync" data-act="sync-now"><span class="dot" data-syncdot></span><span data-synctext></span></button><span class="version">Control de Pagos ${VERSION}</span></div>`;
  $('#topbar').innerHTML = `<div class="brand"><img src="icons/favicon.svg" alt=""><b>Pagos</b><span class="version">${VERSION}</span></div><div class="top-acts"><button class="sync" data-act="sync-now" aria-label="Estado de sincronización"><span class="dot" data-syncdot></span></button><button class="icon-btn tema-movil" data-act="tema" title="Cambiar de tema">${temaBtn()}</button></div>`;
  $('#bottomnav').innerHTML = NAV.map(([v, t, i]) => `<button class="bn-item${ui.view === v ? ' active' : ''}" data-go="${v}">${ic(i)}<span>${NAV_C[v]}</span></button>`).join('');
  updateSyncUI();
}
function render() {
  shell();
  const v = $('#view');
  if (ui.view === 'mes') v.innerHTML = viewMes();
  else if (ui.view === 'fechas') v.innerHTML = viewFechas();
  else if (ui.view === 'anual') v.innerHTML = viewAnual();
  else if (ui.view === 'param') v.innerHTML = viewParam();
  else v.innerHTML = viewAjustes();
  updateSyncUI();
}
function go(view) { ui.view = view; render(); window.scrollTo(0, 0); }

/* ----- Vista: Mes ----- */
const COLG_PAGOS = '<colgroup><col class="w-pag"><col class="w-con"><col class="w-q"><col class="w-usd"><col class="w-cq"><col class="w-nota"><col class="w-tot"></colgroup>';
function viewMes() {
  const mes = ui.mes, t = totalesMes(mes);
  const pct = t.total ? Math.round((t.pagado / t.total) * 100) : 0;
  const rs = rubros(), propio = tcPropio(mes);
  let html = `<div class="mes-head">
    <div class="mes-nav"><button class="icon-btn" data-act="mes-prev" aria-label="Mes anterior">${ic('izq')}</button><h1>${esc(mesNombre(mes))}</h1><button class="icon-btn" data-act="mes-next" aria-label="Mes siguiente">${ic('der')}</button></div>
    <div class="mes-tools">
      <label class="tc-box" title="Vacío usa el tipo de cambio general de Parámetros">Tipo de cambio $ <input class="inp num" id="tc" inputmode="decimal" value="${esc(propio)}" placeholder="${esc(fmtN(tcGeneral()))}" aria-label="Tipo de cambio de este mes"></label>
      <button class="btn sm" data-act="copiar-ant" title="Copiar montos del mes anterior">${ic('copiar')}Copiar mes anterior</button>
      <button class="btn sm ghost${mes === mesId() ? ' invisible' : ''}" data-act="mes-hoy">Mes actual</button>
    </div></div>
  <div class="kpis">
    <div class="kpi total"><div class="lab">Total del mes</div><div class="val" data-k="total">${Q(t.total)}</div><div class="bar"><i data-k="bar" style="width:${pct}%"></i></div></div>
    <div class="kpi ok"><div class="lab">Pagado</div><div class="val" data-k="pagado">${Q(t.pagado)}</div></div>
    <div class="kpi pend"><div class="lab">Pendiente</div><div class="val" data-k="pendiente">${Q(t.pendiente)}</div></div>
  </div>
  <div class="chips">${rs.map((r) => `<a class="chip" href="#rb-${r.id}">${esc(r.nombre)} <b data-rt="${r.id}">${Q(t.por[r.id])}</b></a>`).join('')}</div>`;
  if (!rs.length) html += `<div class="empty">No hay rubros. Agrégalos en Parámetros.</div>`;
  rs.forEach((r) => {
    const cs = conceptos(r.id), qs = cuotasMes(mes, r.id);
    let filas = '';
    cs.forEach((c) => { filas += filaPago(mes, c, t.tc); qs.filter((q) => q.concepto === c.id).forEach((q) => (filas += filaCuota(mes, q, t.tc, c))); });
    qs.filter((q) => !q.concepto || !cs.some((c) => c.id === q.concepto)).forEach((q) => (filas += filaCuota(mes, q, t.tc, get('conceptos', q.concepto))));
    html += `<section class="rubro" id="rb-${r.id}">
      <div class="rubro-h"><div><h2>${esc(r.nombre)}</h2><div class="desc">${esc(r.desc || '')}</div></div><div class="tot" data-rt="${r.id}">${Q(t.por[r.id])}</div></div>
      <table class="tbl pagos">${COLG_PAGOS}<thead><tr><th class="c-pag">Pagado</th><th class="c-con">Concepto</th><th class="c-q r">Monto Q</th><th class="c-usd r">Monto $</th><th class="c-cq r">$ en Q</th><th class="c-nota">Nota</th><th class="c-tot r">Total Q</th></tr></thead><tbody>
      ${filas || `<tr><td colspan="7" class="empty">Sin conceptos</td></tr>`}
      </tbody></table>
      <div class="rubro-f"><span>Total ${esc(r.nombre)}</span><b data-rt="${r.id}">${Q(t.por[r.id])}</b></div>
    </section>`;
  });
  html += `<div class="gran-total"><span>Total ${esc(mesNombre(mes))}</span><span data-k="total">${Q(t.total)}</span></div>`;
  return html;
}
function filaPago(mes, c, tc) {
  const p = pago(mes, c.id) || {};
  const tot = montoPago(p, tc);
  return `<tr class="${p.pagado ? 'pagado' : ''}" data-con="${c.id}">
    <td class="c-pag"><button class="chk${p.pagado ? ' on' : ''}" data-act="pagado" aria-pressed="${!!p.pagado}" aria-label="Marcar ${esc(c.nombre)} como pagado">${ic('check')}</button></td>
    <td class="c-con"><span class="con-name">${esc(c.nombre)}</span><span class="con-dia">${c.dia ? 'Vence día ' + esc(c.dia) : ''}</span></td>
    <td class="c-q"><input class="inp money" data-f="q" inputmode="text" placeholder="Monto Q" value="${esc(p.q || '')}" aria-label="Monto en quetzales de ${esc(c.nombre)}"><span class="calc" data-calc="q">${calcTxt(p.q)}</span></td>
    <td class="c-usd"><input class="inp money" data-f="usd" inputmode="text" placeholder="$" value="${esc(p.usd && p.usd !== '0' ? p.usd : '')}" aria-label="Monto en dólares de ${esc(c.nombre)}"><span class="calc" data-calc="usd">${usdTxt(p.usd)}</span></td>
    <td class="c-cq r"><span class="ro" data-cq>${cqTxt(p.usd, tc)}</span><span class="calc"></span></td>
    <td class="c-nota"><input class="inp" data-f="nota" placeholder="Nota" value="${esc(p.nota || '')}" aria-label="Nota de ${esc(c.nombre)}"><span class="calc"></span></td>
    <td class="c-tot tot-cell" data-tot>${tot ? Q(tot) : '<span class="muted">—</span>'}</td>
  </tr>`;
}
function filaCuota(mes, q, tc, con) {
  const p = pago(mes, 'q-' + q.id) || {}, n = cuotaEn(q, mes), tot = montoCuota(q, tc), u = evalExpr(q.usd) || 0;
  return `<tr class="extra${p.pagado ? ' pagado' : ''}" data-con="q-${q.id}" data-cuota="${q.id}">
    <td class="c-pag"><button class="chk${p.pagado ? ' on' : ''}" data-act="pagado" aria-pressed="${!!p.pagado}" aria-label="Marcar cuota extraordinaria como pagada">${ic('check')}</button></td>
    <td class="c-con"><span class="con-name">${ic('extra')}${esc(q.desc || 'Cuota extraordinaria')}</span><span class="con-dia">${con ? esc(con.nombre) + ' · ' : ''}Cuota ${n} de ${esc(q.cuotas)}</span></td>
    <td class="c-q r"><span class="ro">${evalExpr(q.q) ? fmtN(evalExpr(q.q)) : '—'}</span><span class="calc"></span></td>
    <td class="c-usd r"><span class="ro">${u ? '$' + fmtN(u) : ''}</span><span class="calc"></span></td>
    <td class="c-cq r"><span class="ro">${u ? fmtN(u * tc) : ''}</span><span class="calc"></span></td>
    <td class="c-nota"><span class="ro muted">${n === (parseInt(q.cuotas, 10) || 1) ? 'Última cuota' : 'Termina ' + esc(mesCorto(ultimoMes(q)))}</span><span class="calc"></span></td>
    <td class="c-tot tot-cell" data-tot>${Q(tot)}</td>
  </tr>`;
}
function calcTxt(s) { const v = evalExpr(s); if (v === null) return '<span class="err-t">Revisa la suma</span>'; return hasOp(s) ? '= ' + fmtN(v) : ''; }
function usdTxt(s) { const v = evalExpr(s); if (v === null) return '<span class="err-t">Revisa la suma</span>'; return hasOp(s) ? '= ' + fmtN(v) : ''; }
function cqTxt(s, tc) { const v = evalExpr(s); return v ? fmtN(v * tc) : ''; }

/* Actualiza totales en pantalla sin redibujar (para no perder el cursor al escribir). */
function refreshTotals() {
  if (ui.view !== 'mes') return;
  const t = totalesMes(ui.mes);
  document.querySelectorAll('[data-k="total"]').forEach((e) => (e.textContent = Q(t.total)));
  const pg = $('[data-k="pagado"]'); if (pg) pg.textContent = Q(t.pagado);
  const pe = $('[data-k="pendiente"]'); if (pe) pe.textContent = Q(t.pendiente);
  const bar = $('[data-k="bar"]'); if (bar) bar.style.width = (t.total ? Math.round((t.pagado / t.total) * 100) : 0) + '%';
  document.querySelectorAll('[data-rt]').forEach((e) => (e.textContent = Q(t.por[e.dataset.rt])));
  document.querySelectorAll('tr[data-con]').forEach((tr) => {
    if (tr.dataset.cuota) { const q = get('cuotas', tr.dataset.cuota); if (q) tr.querySelector('[data-tot]').textContent = Q(montoCuota(q, t.tc)); return; }
    const p = pago(ui.mes, tr.dataset.con) || {}, tot = montoPago(p, t.tc);
    tr.querySelector('[data-tot]').innerHTML = tot ? Q(tot) : '<span class="muted">—</span>';
    tr.querySelector('[data-calc="q"]').innerHTML = calcTxt(p.q);
    tr.querySelector('[data-calc="usd"]').innerHTML = usdTxt(p.usd);
    tr.querySelector('[data-cq]').textContent = cqTxt(p.usd, t.tc);
    tr.querySelector('[data-f="q"]').classList.toggle('err', evalExpr(p.q) === null);
    tr.querySelector('[data-f="usd"]').classList.toggle('err', evalExpr(p.usd) === null);
  });
}
function editPago(con, field, value, save) {
  const id = pagoId(ui.mes, con);
  const p = Object.assign({ id, mes: ui.mes, concepto: con, q: '', usd: '', nota: '', pagado: false }, get('pagos', id) || {});
  p[field] = value;
  if (save) put('pagos', p); else S.col.pagos[id] = Object.assign(p, { _u: Date.now() });
  refreshTotals();
}

/* Copiar montos del mes anterior a los conceptos vacíos. Las cuotas extraordinarias no se copian:
   salen solas cada mes desde Parámetros. */
async function copiarAnterior() {
  const ant = mesMas(ui.mes, -1);
  const prev = all('pagos').filter((p) => p.mes === ant && get('conceptos', p.concepto));
  if (!prev.length) return toast(`No hay pagos en ${mesNombre(ant)}`);
  const ocupados = all('pagos').filter((p) => p.mes === ui.mes && get('conceptos', p.concepto) && (String(p.q || '').trim() || String(p.usd || '').trim())).length;
  if (ocupados && !(await confirmBox(`Se copiarán los montos de ${mesNombre(ant)} sólo a los conceptos vacíos de ${mesNombre(ui.mes)}. ¿Continuar?`, 'Copiar'))) return;
  let n = 0;
  prev.forEach((p) => {
    const id = pagoId(ui.mes, p.concepto), cur = get('pagos', id);
    if (cur && (String(cur.q || '').trim() || String(cur.usd || '').trim())) return;
    if (!String(p.q || '').trim() && !String(p.usd || '').trim()) return;
    S.col.pagos[id] = { id, mes: ui.mes, concepto: p.concepto, q: p.q || '', usd: p.usd || '', nota: p.nota || '', pagado: false, _u: Date.now() };
    n++;
  });
  persist();
  render();
  toast(n ? `Se copiaron ${n} pagos de ${mesNombre(ant)}.` : 'No había nada que copiar');
}

/* ----- Vista: Por fecha (como la lista de pagos de To Do, armada sola con los datos del mes) ----- */
const DIAS_C = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const AVISO_DIAS = 5;
const diasDelMes = (mes) => { const [y, m] = mes.split('-').map(Number); return new Date(y, m, 0).getDate(); };
const hoyISO = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const isoUTC = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const diasEntre = (a, b) => Math.round((isoUTC(b) - isoUTC(a)) / 864e5);
const fechaCorta = (iso) => { const [y, m, d] = iso.split('-').map(Number); return DIAS_C[new Date(y, m - 1, d).getDay()] + ' ' + d + ' ' + MESES_C[m - 1].toLowerCase(); };
function diaValido(v) { const n = parseInt(v, 10); return n >= 1 && n <= 31 ? n : 0; }
/* Todos los pagos con monto (o ya marcados) de un mes, con su fecha de pago. */
function itemsMes(mes) {
  const tc = tcMes(mes), out = [], dm = diasDelMes(mes);
  const fecha = (dia) => (dia ? mes + '-' + String(Math.min(dia, dm)).padStart(2, '0') : '');
  rubros().forEach((r) => {
    conceptos(r.id).forEach((c) => {
      const p = pago(mes, c.id) || {}, monto = montoPago(p, tc);
      if (!monto && !p.pagado) return;
      const q = evalExpr(p.q) || 0, u = evalExpr(p.usd) || 0;
      const det = q && u ? `Q${fmtN(q)} + $${fmtN(u)} = Q${fmtN(monto)}` : u ? `$${fmtN(u)} = Q${fmtN(monto)}` : `Q${fmtN(monto)}`;
      const dia = diaValido(p.dia) || diaValido(c.dia);
      out.push({ con: c.id, nombre: c.nombre, rubro: r.nombre, monto, det, nota: p.nota || '', pagado: !!p.pagado, diaPropio: diaValido(p.dia), diaBase: diaValido(c.dia), fecha: fecha(dia) });
    });
    cuotasMes(mes, r.id).forEach((qq) => {
      const con = 'q-' + qq.id, p = pago(mes, con) || {}, c = get('conceptos', qq.concepto), monto = montoCuota(qq, tc);
      const dia = diaValido(p.dia) || diaValido(c && c.dia);
      out.push({ con, cuota: true, nombre: (qq.desc || 'Cuota extraordinaria') + (c ? ' ' + c.nombre : ''), rubro: r.nombre, monto, det: `Q${fmtN(monto)} · cuota ${cuotaEn(qq, mes)} de ${qq.cuotas}`, nota: '', pagado: !!p.pagado, diaPropio: diaValido(p.dia), diaBase: diaValido(c && c.dia), fecha: fecha(dia) });
    });
  });
  const hoy = hoyISO();
  out.forEach((it) => {
    it.falta = it.fecha ? diasEntre(hoy, it.fecha) : null;
    it.estado = it.pagado ? 'ok' : it.falta === null ? '' : it.falta < 0 ? 'vencido' : it.falta === 0 ? 'hoy' : it.falta <= AVISO_DIAS ? 'pronto' : '';
  });
  return out.sort((a, b) => (a.fecha || '9999').localeCompare(b.fecha || '9999') || b.monto - a.monto);
}
function viewFechas() {
  const mes = ui.mes, its = itemsMes(mes);
  const pend = its.filter((i) => !i.pagado), comp = its.filter((i) => i.pagado);
  const sinFecha = pend.filter((i) => !i.fecha).length;
  const totPend = pend.reduce((a, i) => a + i.monto, 0);
  const av = avisosEstado();
  const avTxt = { bloq: 'Los avisos están bloqueados en este navegador. Permítelos en la configuración del sitio.', nokey: 'Para recibir recordatorios 5 días antes y el día de pago, activa primero la sincronización.', nosup: 'Este navegador no permite avisos. Instala la app desde Chrome.', off: 'Recibe un aviso 5 días antes y el día de pago si no está pagado.' }[av];
  const avBtn = av === 'off' ? '<button class="btn sm pri" data-act="avisos-on">Activar avisos</button>' : av === 'nokey' ? '<button class="btn sm" data-go="ajustes">Ir a Ajustes</button>' : '';
  return `<div class="mes-head">
    <div class="mes-nav"><button class="icon-btn" data-act="mes-prev" aria-label="Mes anterior">${ic('izq')}</button><h1>${esc(mesNombre(mes))}</h1><button class="icon-btn" data-act="mes-next" aria-label="Mes siguiente">${ic('der')}</button></div>
    <div class="mes-tools"><span class="fx-tot">Pendiente <b>${Q(totPend)}</b></span><button class="btn sm ghost${mes === mesId() ? ' invisible' : ''}" data-act="mes-hoy">Mes actual</button></div></div>
  ${av !== 'on' ? `<div class="fx-aviso">${ic('campana')}<span>${avTxt}</span>${avBtn}</div>` : ''}
  ${its.length ? '' : '<div class="empty card">Este mes no tiene pagos con monto. Anótalos en la vista Mes.</div>'}
  ${pend.length ? `<div class="fx-list">${pend.map(filaFecha).join('')}</div>` : its.length ? '<div class="empty card">Todo pagado este mes.</div>' : ''}
  ${sinFecha ? `<p class="hint">${sinFecha === 1 ? 'Un pago no tiene' : sinFecha + ' pagos no tienen'} día de pago. Escríbelo en la casilla Día (sólo este mes) o en Parámetros (todos los meses).</p>` : ''}
  ${comp.length ? `<details class="fx-comp" open><summary>${ic('abajo')}Completados <span class="rz-badge">${comp.length}</span></summary><div class="fx-list">${comp.map(filaFecha).join('')}</div></details>` : ''}`;
}
function filaFecha(it) {
  const n = Math.abs(it.falta), dd = n === 1 ? 'día' : 'días';
  const badge = it.pagado ? '' : it.estado === 'vencido' ? `<span class="rz-badge crit">Vencido hace ${n} ${dd}</span>` : it.estado === 'hoy' ? '<span class="rz-badge crit">Hoy</span>' : it.estado === 'pronto' ? `<span class="rz-badge warn">En ${n} ${dd}</span>` : '';
  return `<div class="fx-item ${it.estado}${it.pagado ? ' pagado' : ''}" data-fcon="${esc(it.con)}">
    <button class="chk${it.pagado ? ' on' : ''}" data-act="f-pagado" aria-pressed="${it.pagado}" aria-label="Marcar ${esc(it.nombre)} como pagado">${ic('check')}</button>
    <div class="fx-main"><div class="fx-t"><span class="fx-rub">${esc(it.rubro)}</span> <b>${esc(it.nombre)}</b> <span class="fx-det">${esc(it.det)}</span></div>
      <div class="fx-s">${ic('mes')}<span>${it.fecha ? esc(fechaCorta(it.fecha)) : 'Sin día de pago'}</span>${badge}${it.nota ? `<span class="fx-nota">${esc(it.nota)}</span>` : ''}</div></div>
    <label class="fx-dia" title="${it.diaBase ? 'Día de pago normal: ' + it.diaBase + '. Cambiarlo aquí sólo afecta este mes.' : 'Día de pago de este mes'}"><span>Día</span><input class="inp money${it.diaPropio && it.diaPropio !== it.diaBase ? ' cambiado' : ''}" data-fdia inputmode="numeric" maxlength="2" value="${it.diaPropio || it.diaBase || ''}" placeholder="—" aria-label="Día de pago de ${esc(it.nombre)} en este mes"></label>
  </div>`;
}
function marcarPagado(mes, con, on) {
  const id = pagoId(mes, con);
  put('pagos', Object.assign({ id, mes, concepto: con, q: '', usd: '', nota: '' }, get('pagos', id) || {}, { pagado: on, fechaPago: on ? hoyISO() : '' }));
}
function cambiarDia(mes, con, v) {
  const cId = con.startsWith('q-') ? (get('cuotas', con.slice(2)) || {}).concepto : con;
  const base = diaValido((get('conceptos', cId) || {}).dia), d = diaValido(v), id = pagoId(mes, con);
  const r = Object.assign({ id, mes, concepto: con, q: '', usd: '', nota: '' }, get('pagos', id) || {});
  r.dia = d && d !== base ? String(d) : '';
  put('pagos', r);
}

/* ----- Recordatorios (notificaciones push) ----- */
const LS_AVISOS = 'pagos.avisos';
function avisosEstado() {
  if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) return 'nosup';
  if (Notification.permission === 'denied') return 'bloq';
  if (!localStorage.getItem(LS_KEY)) return 'nokey';
  return Notification.permission === 'granted' && localStorage.getItem(LS_AVISOS) === '1' ? 'on' : 'off';
}
const b64u = (s) => { const p = '='.repeat((4 - (s.length % 4)) % 4); const b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, (c) => c.charCodeAt(0)); };
const equipoNombre = () => { const u = navigator.userAgent; return /Android/i.test(u) ? 'Android' : /iPhone|iPad/i.test(u) ? 'iPhone' : /Windows/i.test(u) ? 'Windows' : /Mac/i.test(u) ? 'Mac' : 'Equipo'; };
async function activarAvisos() {
  const key = localStorage.getItem(LS_KEY);
  if (!key) { go('ajustes'); return toast('Primero activa la sincronización con tu clave'); }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') { render(); return toast('No se dio permiso para avisos'); }
  try {
    const reg = await navigator.serviceWorker.ready;
    const { publicKey } = await fetch('api/push', { cache: 'no-store' }).then((r) => r.json());
    if (!publicKey) throw new Error('sin llave');
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(publicKey) });
    const r = await fetch('api/push', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-pagos-key': key }, body: JSON.stringify({ sub: sub.toJSON(), equipo: equipoNombre() }) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    localStorage.setItem(LS_AVISOS, '1'); render(); toast('Avisos activados en este equipo');
    avisosLocales();
  } catch (e) { console.warn('push', e); toast('No se pudieron activar los avisos. Revisa la conexión.'); }
}
async function desactivarAvisos() {
  const key = localStorage.getItem(LS_KEY);
  try {
    const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription();
    if (sub) { if (key) await fetch('api/push', { method: 'DELETE', headers: { 'Content-Type': 'application/json', 'x-pagos-key': key }, body: JSON.stringify({ endpoint: sub.endpoint }) }); await sub.unsubscribe(); }
  } catch (_) {}
  localStorage.removeItem(LS_AVISOS); render(); toast('Avisos desactivados en este equipo');
}
async function probarAviso() {
  const key = localStorage.getItem(LS_KEY);
  const r = await fetch('api/push', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-pagos-key': key }, body: JSON.stringify({ probar: true }) }).catch(() => null);
  const j = r && r.ok ? await r.json() : null;
  toast(j ? `Aviso de prueba enviado a ${j.enviados} ${j.enviados === 1 ? 'equipo' : 'equipos'}` : 'No se pudo enviar el aviso de prueba');
}
/* Respaldo local: al abrir la app avisa de lo que vence hoy o en 5 días. Usa la misma etiqueta que el aviso del servidor, así no se duplica. */
async function avisosLocales() {
  if (avisosEstado() !== 'on') return;
  const hoy = hoyISO(), hechos = JSON.parse(localStorage.getItem('pagos.avisados') || '{}');
  const reg = await navigator.serviceWorker.ready;
  for (const m of [hoy.slice(0, 7), mesMas(hoy.slice(0, 7), 1)]) for (const it of itemsMes(m)) {
    if (it.pagado || !it.fecha || (it.falta !== 0 && it.falta !== AVISO_DIAS)) continue;
    const tag = `pago-${it.fecha}-${it.con}-${it.falta === 0 ? 'hoy' : 'antes'}`;
    if (hechos[tag]) continue;
    hechos[tag] = hoy;
    await reg.showNotification(it.falta === 0 ? `Hoy vence: ${it.rubro} ${it.nombre}` : `En ${AVISO_DIAS} días: ${it.rubro} ${it.nombre}`, { body: `${it.det} · ${fechaCorta(it.fecha)}`, tag, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { url: './#fechas' } });
  }
  Object.keys(hechos).forEach((k) => { if (diasEntre(hechos[k], hoy) > 40) delete hechos[k]; });
  localStorage.setItem('pagos.avisados', JSON.stringify(hechos));
}

/* ----- Vista: Resumen anual ----- */
function viewAnual() {
  const anios = [...new Set(all('pagos').map((p) => p.mes.slice(0, 4)).concat([ui.mes.slice(0, 4)]))].sort();
  const anio = ui.anio || ui.mes.slice(0, 4);
  const rs = rubros(true);
  const filas = MESES.map((_, i) => { const id = anio + '-' + String(i + 1).padStart(2, '0'); return { id, t: totalesMes(id) }; });
  const conDatos = filas.filter((f) => f.t.total > 0);
  const tot = {}; rs.forEach((r) => (tot[r.id] = filas.reduce((s, f) => s + (f.t.por[r.id] || 0), 0)));
  const totalAnio = filas.reduce((s, f) => s + f.t.total, 0);
  const pagadoAnio = filas.reduce((s, f) => s + f.t.pagado, 0);
  const max = Math.max(1, ...filas.map((f) => f.t.total));
  return `<div class="mes-head"><h1 class="h1">Resumen anual</h1>
    <div class="mes-tools"><select class="inp" id="anio" style="width:110px">${anios.map((a) => `<option${a === anio ? ' selected' : ''}>${a}</option>`).join('')}</select>
    <button class="btn sm" data-act="imprimir">${ic('imprimir')}Imprimir</button></div></div>
  <div class="kpis">
    <div class="kpi total"><div class="lab">Total ${anio}</div><div class="val">${Q(totalAnio)}</div></div>
    <div class="kpi"><div class="lab">Promedio mensual</div><div class="val">${Q(conDatos.length ? totalAnio / conDatos.length : 0)}</div></div>
    <div class="kpi ok"><div class="lab">Pagado</div><div class="val">${Q(pagadoAnio)}</div></div>
  </div>
  <div class="card scroll-x"><table class="tbl anual"><thead><tr><th>Mes</th>${rs.map((r) => `<th class="r">${esc(r.nombre)}</th>`).join('')}<th class="r">Total</th><th class="c-graf">Gráfica</th></tr></thead><tbody>
  ${filas.map((f, i) => `<tr class="clic" data-mes="${f.id}"><td>${MESES_C[i]}</td>${rs.map((r) => `<td class="r">${f.t.por[r.id] ? fmtN(f.t.por[r.id]) : '<span class="muted">—</span>'}</td>`).join('')}<td class="r"><b>${f.t.total ? fmtN(f.t.total) : '<span class="muted">—</span>'}</b></td><td class="c-graf"><span class="mini-bar" style="width:${Math.round((f.t.total / max) * 100)}%"></span></td></tr>`).join('')}
  </tbody><tfoot><tr class="tot"><td>Total</td>${rs.map((r) => `<td class="r">${fmtN(tot[r.id])}</td>`).join('')}<td class="r">${fmtN(totalAnio)}</td><td></td></tr></tfoot></table></div>
  <p class="hint">Toca un mes para abrirlo. Incluye las cuotas extraordinarias. Los pagos en dólares se convierten con el tipo de cambio de cada mes.</p>`;
}

/* ----- Vista: Parámetros ----- */
const PTABS = [['rubros', 'Rubros y conceptos'], ['cuotas', 'Cuotas extraordinarias'], ['tc', 'Tipo de cambio']];
function viewParam() {
  return `<div class="mes-head"><h1 class="h1">Parámetros</h1></div>
  <div class="seg tabs" role="tablist">${PTABS.map(([k, t]) => `<button role="tab" class="${ui.ptab === k ? 'on' : ''}" aria-selected="${ui.ptab === k}" data-act="ptab" data-v="${k}">${t}</button>`).join('')}</div>
  <div id="param-body">${ui.ptab === 'cuotas' ? paramCuotas() : ui.ptab === 'tc' ? paramTC() : paramRubros()}</div>`;
}
function paramRubros() {
  const rs = rubros(true);
  return `<p class="hint">Cada rubro es una sección del mes. Ocultar un rubro o concepto lo quita de la vista del mes sin borrar lo registrado; quitar lo elimina.</p>
  ${rs.map((r, i) => `<section class="card set-rubro${r.activo === false ? ' off' : ''}" data-rubro="${r.id}">
    <div class="set-rubro-h">
      <input class="inp nombre" data-rf="nombre" value="${esc(r.nombre)}" aria-label="Nombre del rubro">
      <input class="inp" data-rf="desc" value="${esc(r.desc || '')}" placeholder="Descripción" aria-label="Descripción del rubro">
      <div class="acc"><button class="icon-btn" data-act="r-mover" data-d="-1" ${i === 0 ? 'disabled' : ''} title="Subir" aria-label="Subir rubro">${ic('arriba')}</button><button class="icon-btn" data-act="r-mover" data-d="1" ${i === rs.length - 1 ? 'disabled' : ''} title="Bajar" aria-label="Bajar rubro">${ic('abajo')}</button><button class="icon-btn" data-act="r-ocultar" title="${r.activo === false ? 'Mostrar' : 'Ocultar'}" aria-label="${r.activo === false ? 'Mostrar' : 'Ocultar'} rubro">${ic(r.activo === false ? 'ojoNo' : 'ojo')}</button><button class="icon-btn danger" data-act="r-borrar" title="Quitar rubro" aria-label="Quitar rubro">${ic('borrar')}</button></div>
    </div>
    <table class="tbl set" data-rz-no>
      <colgroup><col><col class="w-dia"><col class="w-est"><col class="w-acc"></colgroup>
      <thead><tr><th>Concepto</th><th class="r">Día de pago</th><th>Estado</th><th class="r">Acciones</th></tr></thead>
      <tbody>${conceptos(r.id, true).map((c, j, arr) => `<tr class="${c.activo === false ? 'off' : ''}" data-concepto="${c.id}">
        <td><input class="inp" data-cf="nombre" value="${esc(c.nombre)}" aria-label="Concepto"></td>
        <td><input class="inp money" data-cf="dia" value="${esc(c.dia || '')}" placeholder="—" inputmode="numeric" aria-label="Día de pago"></td>
        <td><span class="rz-badge ${c.activo === false ? '' : 'ok'}">${c.activo === false ? 'Oculto' : 'Visible'}</span></td>
        <td class="r acc"><button class="icon-btn" data-act="c-mover" data-d="-1" ${j === 0 ? 'disabled' : ''} title="Subir" aria-label="Subir concepto">${ic('arriba')}</button><button class="icon-btn" data-act="c-mover" data-d="1" ${j === arr.length - 1 ? 'disabled' : ''} title="Bajar" aria-label="Bajar concepto">${ic('abajo')}</button><button class="icon-btn" data-act="c-ocultar" title="${c.activo === false ? 'Mostrar' : 'Ocultar'}" aria-label="${c.activo === false ? 'Mostrar' : 'Ocultar'} concepto">${ic(c.activo === false ? 'ojoNo' : 'ojo')}</button><button class="icon-btn danger" data-act="c-borrar" title="Quitar concepto" aria-label="Quitar concepto">${ic('borrar')}</button></td>
      </tr>`).join('') || '<tr><td colspan="4" class="empty">Sin conceptos</td></tr>'}</tbody>
    </table>
    <button class="btn sm ghost" data-act="c-nuevo">${ic('mas')}Agregar concepto</button>
  </section>`).join('')}
  <button class="btn pri" data-act="r-nuevo">${ic('mas')}Agregar rubro</button>`;
}
function paramCuotas() {
  const rs = rubros(true), hoy = ui.mes || mesId(), lista = cuotas();
  const estado = (c) => {
    if (c.activo === false) return '<span class="rz-badge">Pausada</span>';
    if (!esMes(c.inicio)) return '<span class="rz-badge warn">Falta el mes</span>';
    const n = cuotaEn(c, hoy);
    if (n) return `<span class="rz-badge warn">Cuota ${n}/${esc(c.cuotas)} en ${esc(mesCorto(hoy))}</span>`;
    return mesesEntre(c.inicio, hoy) < 0 ? `<span class="rz-badge">Empieza ${esc(mesCorto(c.inicio))}</span>` : '<span class="rz-badge ok">Terminada</span>';
  };
  return `<p class="hint">Un monto que se paga varios meses además del pago normal (por ejemplo, Q350 durante 6 meses en Mant C). Se suma sola en cada mes del periodo con su número de cuota. El estado se calcula para ${esc(mesNombre(hoy))}.</p>
  <div class="card scroll-x"><table class="tbl set cuotas" data-rz-no>
    <colgroup><col class="w-rub"><col class="w-con2"><col><col class="w-mq"><col class="w-mu"><col class="w-n"><col class="w-mes"><col class="w-est2"><col class="w-acc2"></colgroup>
    <thead><tr><th>Rubro</th><th>Concepto</th><th>Descripción</th><th class="r">Monto Q</th><th class="r">Monto $</th><th class="r">Cuotas</th><th>Primer mes</th><th>Estado</th><th class="r">Acciones</th></tr></thead>
    <tbody>${lista.map((c) => `<tr data-cuota="${c.id}" class="${c.activo === false ? 'off' : ''}">
      <td><select class="inp" data-qf="rubro" aria-label="Rubro">${rs.map((r) => `<option value="${r.id}"${r.id === c.rubro ? ' selected' : ''}>${esc(r.nombre)}</option>`).join('')}</select></td>
      <td><select class="inp" data-qf="concepto" aria-label="Concepto"><option value="">(línea propia)</option>${conceptos(c.rubro, true).map((k) => `<option value="${k.id}"${k.id === c.concepto ? ' selected' : ''}>${esc(k.nombre)}</option>`).join('')}</select></td>
      <td><input class="inp" data-qf="desc" value="${esc(c.desc || '')}" placeholder="Cuota extraordinaria" aria-label="Descripción"></td>
      <td><input class="inp money" data-qf="q" value="${esc(c.q || '')}" placeholder="0.00" aria-label="Monto en quetzales"></td>
      <td><input class="inp money" data-qf="usd" value="${esc(c.usd || '')}" placeholder="$" aria-label="Monto en dólares"></td>
      <td><input class="inp money" data-qf="cuotas" value="${esc(c.cuotas || '')}" inputmode="numeric" aria-label="Número de cuotas"></td>
      <td><input class="inp" type="month" data-qf="inicio" value="${esc(c.inicio || '')}" aria-label="Primer mes"></td>
      <td>${estado(c)}<span class="est-sub">${esMes(c.inicio) ? 'Última: ' + esc(mesCorto(ultimoMes(c))) : ''}</span></td>
      <td class="r acc"><button class="icon-btn" data-act="q-pausar" title="${c.activo === false ? 'Reanudar' : 'Pausar'}" aria-label="${c.activo === false ? 'Reanudar' : 'Pausar'} cuota">${ic(c.activo === false ? 'ojoNo' : 'ojo')}</button><button class="icon-btn danger" data-act="q-borrar" title="Quitar cuota" aria-label="Quitar cuota">${ic('borrar')}</button></td>
    </tr>`).join('') || '<tr><td colspan="9" class="empty">No hay cuotas extraordinarias.</td></tr>'}</tbody>
  </table></div>
  <button class="btn pri" data-act="q-nuevo"${rs.length ? '' : ' disabled'}>${ic('mas')}Agregar cuota extraordinaria</button>`;
}
function paramTC() {
  const meses = all('meses').filter((m) => tcPropio(m.id)).sort((a, b) => b.id.localeCompare(a.id));
  return `<div class="card"><h2>Tipo de cambio general</h2>
    <p class="hint">Quetzales por dólar. Convierte los montos en $ de todos los meses que no tienen uno propio.</p>
    <div class="row"><label class="tc-box">Q por $1 <input class="inp num" id="tc-general" inputmode="decimal" value="${esc(config().tc)}" style="width:110px" aria-label="Tipo de cambio general"></label></div></div>
  <div class="card"><h2>Meses con tipo de cambio propio</h2>
    <p class="hint">Se cambia en la casilla «Tipo de cambio» del mes. Déjala vacía para volver al general.</p>
    <table class="tbl set" data-rz-no><colgroup><col><col class="w-mq"><col class="w-acc2"></colgroup><thead><tr><th>Mes</th><th class="r">Q por $1</th><th class="r">Acciones</th></tr></thead><tbody>
    ${meses.map((m) => `<tr data-mtc="${m.id}"><td>${esc(mesNombre(m.id))}</td><td class="r num">${esc(fmtN(evalExpr(m.tc)))}</td><td class="r"><button class="btn sm" data-act="tc-quitar">Usar general</button></td></tr>`).join('') || '<tr><td colspan="3" class="empty">Todos los meses usan el general.</td></tr>'}
    </tbody></table></div>`;
}

/* ----- Vista: Ajustes ----- */
function viewAjustes() {
  const key = localStorage.getItem(LS_KEY) || '';
  const tema = temaActual();
  return `<h1 class="h1" style="margin-bottom:16px">Ajustes</h1>
  <div class="card"><h2>Sincronización entre equipos</h2>
    <p class="hint">Usa la misma clave en el celular y en la laptop para ver los mismos pagos. Mínimo 8 caracteres; guárdala, sin ella no se recuperan los datos de la nube.</p>
    <div class="row"><input class="inp" id="sync-key" type="password" style="max-width:320px" placeholder="Clave de sincronización" value="${esc(key)}" autocomplete="new-password" aria-label="Clave de sincronización">
      <button class="btn pri" data-act="sync-save">${key ? 'Cambiar clave' : 'Activar sincronización'}</button>
      ${key ? '<button class="btn" data-act="sync-now">Sincronizar ahora</button><button class="btn danger" data-act="sync-off">Desactivar</button>' : ''}</div>
    <p class="hint" style="margin-top:10px">Estado: <span data-synctext></span></p>
  </div>
  <div class="card"><h2>Recordatorios de pago</h2>
    <p class="hint">Aviso en este equipo 5 días antes de la fecha de pago y el mismo día si todavía no está marcado como pagado. Actívalo en el celular y en la laptop. El día de pago de cada concepto se configura en Parámetros.</p>
    <div class="row">${(() => { const a = avisosEstado(); return a === 'on' ? '<span class="rz-badge ok">Activos en este equipo</span><button class="btn" data-act="avisos-probar">Enviar aviso de prueba</button><button class="btn danger" data-act="avisos-off">Desactivar</button>' : a === 'off' ? '<button class="btn pri" data-act="avisos-on">Activar avisos en este equipo</button>' : a === 'nokey' ? '<span class="muted">Primero activa la sincronización (arriba).</span>' : a === 'bloq' ? '<span class="rz-badge crit">Bloqueados</span><span class="muted">Permite las notificaciones de este sitio en la configuración del navegador.</span>' : '<span class="muted">Este navegador no permite avisos.</span>'; })()}</div>
  </div>
  <div class="card"><h2>Apariencia</h2><div class="seg"><button class="${tema === 'oscuro' ? 'on' : ''}" data-act="tema-set" data-v="oscuro">${ic('luna')}Oscuro</button><button class="${tema === 'claro' ? 'on' : ''}" data-act="tema-set" data-v="claro">${ic('sol')}Claro</button></div></div>
  <div class="card"><h2>Respaldo</h2><div class="row"><button class="btn" data-act="backup">Descargar respaldo (.json)</button><button class="btn" data-act="restore">Cargar respaldo</button></div></div>
  <div class="card"><h2>Versiones</h2><table class="tbl" data-rz-no><tbody>${CHANGELOG.map(([v, f, t]) => `<tr><td style="width:60px"><b>${v}</b></td><td style="width:100px" class="muted">${f}</td><td>${esc(t)}</td></tr>`).join('')}</tbody></table>
    <div style="margin-top:14px">${rinze(34)}</div></div>`;
}

/* ---------------- Eventos ---------------- */
document.addEventListener('input', (ev) => {
  const el = ev.target;
  if (el.dataset.f) { const tr = el.closest('tr[data-con]'); editPago(tr.dataset.con, el.dataset.f, el.value, false); }
  else if (el.id === 'tc') { const m = Object.assign({ id: ui.mes }, get('meses', ui.mes) || {}); m.tc = el.value; S.col.meses[ui.mes] = Object.assign(m, { _u: Date.now() }); el.classList.toggle('err', !!el.value.trim() && !evalExpr(el.value)); refreshTotals(); }
});
document.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el.dataset.f) { const tr = el.closest('tr[data-con]'); editPago(tr.dataset.con, el.dataset.f, el.value.trim(), true); }
  else if (el.id === 'tc') { const m = Object.assign({ id: ui.mes }, get('meses', ui.mes) || {}); m.tc = el.value.trim(); put('meses', m); refreshTotals(); }
  else if (el.id === 'tc-general') { const v = el.value.trim(); if (!evalExpr(v)) { el.classList.add('err'); return toast('Escribe un tipo de cambio válido'); } put('config', Object.assign(config(), { tc: v })); el.classList.remove('err'); toast('Tipo de cambio general: Q' + fmtN(evalExpr(v)) + ' por $1'); }
  else if (el.hasAttribute && el.hasAttribute('data-fdia')) { const v = el.value.trim(); if (v && !diaValido(v)) { el.classList.add('err'); return toast('Escribe un día del 1 al 31'); } cambiarDia(ui.mes, el.closest('[data-fcon]').dataset.fcon, v); render(); }
  else if (el.id === 'anio') { ui.anio = el.value; render(); }
  else if (el.dataset.rf) { const r = get('rubros', el.closest('[data-rubro]').dataset.rubro); r[el.dataset.rf] = el.value.trim(); put('rubros', r); }
  else if (el.dataset.cf) { const c = get('conceptos', el.closest('[data-concepto]').dataset.concepto); c[el.dataset.cf] = el.value.trim(); put('conceptos', c); }
  else if (el.dataset.qf) {
    const c = get('cuotas', el.closest('[data-cuota]').dataset.cuota), f = el.dataset.qf;
    let v = el.value.trim();
    if (f === 'cuotas') v = Math.max(1, parseInt(v, 10) || 1);
    c[f] = v;
    if (f === 'rubro') c.concepto = '';
    put('cuotas', c); render();
  }
});
document.addEventListener('keydown', (ev) => {
  const t = ev.target;
  if (ev.key !== 'Enter' || !t.matches || !t.matches('input.inp') || t.closest('.modal')) return;
  // Enter baja al mismo campo de la siguiente fila (como en una hoja de cálculo).
  if (t.dataset.f) {
    ev.preventDefault();
    const lista = [...document.querySelectorAll(`input[data-f="${t.dataset.f}"]`)];
    const sig = lista[lista.indexOf(t) + 1];
    if (sig) { sig.focus({ preventScroll: false }); sig.select(); } else t.blur();
  } else t.blur();
});
document.addEventListener('click', async (ev) => {
  const g = ev.target.closest('[data-go]'); if (g) return go(g.dataset.go);
  const fila = ev.target.closest('tr[data-mes]'); if (fila && !ev.target.closest('th')) { setMes(fila.dataset.mes); return go('mes'); }
  const b = ev.target.closest('[data-act]'); if (!b || b.disabled) return;
  const act = b.dataset.act;
  const rEl = b.closest('[data-rubro]'), cEl = b.closest('[data-concepto]'), qEl = b.closest('[data-cuota]');
  switch (act) {
    case 'mes-prev': setMes(mesMas(ui.mes, -1)); render(); break;
    case 'mes-next': setMes(mesMas(ui.mes, 1)); render(); break;
    case 'mes-hoy': setMes(mesId()); render(); break;
    case 'copiar-ant': await copiarAnterior(); break;
    case 'f-pagado': { const con = b.closest('[data-fcon]').dataset.fcon, p = pago(ui.mes, con) || {}; marcarPagado(ui.mes, con, !p.pagado); render(); break; }
    case 'avisos-on': await activarAvisos(); break;
    case 'avisos-off': await desactivarAvisos(); break;
    case 'avisos-probar': await probarAviso(); break;
    case 'pagado': {
      const con = b.closest('tr[data-con]').dataset.con, p = pago(ui.mes, con) || {};
      const on = !p.pagado;
      const id = pagoId(ui.mes, con);
      const r = Object.assign({ id, mes: ui.mes, concepto: con, q: '', usd: '', nota: '' }, get('pagos', id) || {}, { pagado: on, fechaPago: on ? new Date().toISOString().slice(0, 10) : '' });
      put('pagos', r);
      const tr = b.closest('tr'); tr.classList.toggle('pagado', on); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
      refreshTotals();
      break;
    }
    case 'imprimir': window.print(); break;
    case 'tema': ponerTema(temaActual() === 'oscuro' ? 'claro' : 'oscuro'); break;
    case 'tema-set': ponerTema(b.dataset.v); break;
    case 'ptab': ui.ptab = b.dataset.v; render(); break;
    /* Rubros y conceptos */
    case 'r-nuevo': { const n = rubros(true).length; const id = 'r-' + uid(); put('rubros', { id, nombre: 'NUEVO', desc: '', orden: n + 1, activo: true }); render(); const i = document.querySelector(`[data-rubro="${id}"] [data-rf="nombre"]`); if (i) { i.focus(); i.select(); } break; }
    case 'r-mover': moverOrden(rubros(true), rEl.dataset.rubro, +b.dataset.d, 'rubros'); break;
    case 'r-ocultar': { const r = get('rubros', rEl.dataset.rubro); r.activo = r.activo === false; put('rubros', r); render(); break; }
    case 'r-borrar': {
      const r = get('rubros', rEl.dataset.rubro);
      if (!(await confirmBox(`¿Quitar el rubro ${r.nombre} con sus conceptos y cuotas extraordinarias? Los meses ya registrados dejarán de sumarlos. Si sólo no lo usas, mejor ocúltalo.`, 'Quitar', true))) return;
      conceptos(r.id, true).forEach((c) => del('conceptos', c.id)); all('cuotas').filter((q) => q.rubro === r.id).forEach((q) => del('cuotas', q.id)); del('rubros', r.id); render(); break;
    }
    case 'c-nuevo': { const rid = rEl.dataset.rubro; const cs = conceptos(rid, true); const id = 'c-' + uid(); put('conceptos', { id, rubro: rid, nombre: 'Nuevo concepto', dia: '', orden: (cs.length ? Math.max(...cs.map((c) => c.orden || 0)) : 0) + 1, activo: true }); render(); const i = document.querySelector(`[data-concepto="${id}"] [data-cf="nombre"]`); if (i) { i.focus(); i.select(); } break; }
    case 'c-mover': { const c = get('conceptos', cEl.dataset.concepto); moverOrden(conceptos(c.rubro, true), c.id, +b.dataset.d, 'conceptos'); break; }
    case 'c-ocultar': { const c = get('conceptos', cEl.dataset.concepto); c.activo = c.activo === false; put('conceptos', c); render(); break; }
    case 'c-borrar': {
      const c = get('conceptos', cEl.dataset.concepto);
      if (!(await confirmBox(`¿Quitar ${c.nombre}? Los meses ya registrados dejarán de sumarlo. Si sólo no lo usas, mejor ocúltalo.`, 'Quitar', true))) return;
      del('conceptos', c.id); all('cuotas').filter((q) => q.concepto === c.id).forEach((q) => { q.concepto = ''; put('cuotas', q); }); render(); break;
    }
    /* Cuotas extraordinarias */
    case 'q-nuevo': { const r = rubros()[0] || rubros(true)[0]; if (!r) return; put('cuotas', { id: 'q-' + uid(), rubro: r.id, concepto: '', desc: 'Cuota extraordinaria', q: '', usd: '', cuotas: 1, inicio: ui.mes || mesId(), activo: true }); render(); break; }
    case 'q-pausar': { const q = get('cuotas', qEl.dataset.cuota); q.activo = q.activo === false; put('cuotas', q); render(); break; }
    case 'q-borrar': {
      const q = get('cuotas', qEl.dataset.cuota);
      if (!(await confirmBox(`¿Quitar «${q.desc || 'Cuota extraordinaria'}»? Dejará de sumarse en todos los meses, también en los pasados. Si ya no aplica, basta con que termine o pausarla.`, 'Quitar', true))) return;
      del('cuotas', q.id); render(); break;
    }
    /* Tipo de cambio */
    case 'tc-quitar': { const m = get('meses', b.closest('[data-mtc]').dataset.mtc); m.tc = ''; put('meses', m); render(); break; }
    /* Ajustes */
    case 'backup': {
      const blob = new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `control-pagos-${new Date().toISOString().slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); break;
    }
    case 'restore': {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/json,.json';
      inp.onchange = async () => {
        try { const s = JSON.parse(await inp.files[0].text()); if (!s.col) throw 0; S.col = mergeCols(S.col, s.col); COLS.forEach((k) => (S.col[k] = S.col[k] || {})); persist(); render(); toast('Respaldo cargado'); }
        catch (_) { toast('El archivo no es un respaldo válido'); }
      };
      inp.click(); break;
    }
    case 'sync-save': { const k = $('#sync-key').value.trim(); if (k.length < 8) return toast('La clave debe tener al menos 8 caracteres'); localStorage.setItem(LS_KEY, k); localStorage.setItem(LS_PENDING, '1'); await syncNow(true); render(); break; }
    case 'sync-off': localStorage.removeItem(LS_KEY); localStorage.removeItem(LS_LASTSYNC); render(); toast('Sincronización desactivada'); break;
    case 'sync-now': if (!localStorage.getItem(LS_KEY)) { go('ajustes'); toast('Activa la sincronización con tu clave'); } else { await syncNow(true); } break;
  }
});
function moverOrden(lista, id, d, col) {
  const i = lista.findIndex((x) => x.id === id), j = i + d;
  if (i < 0 || j < 0 || j >= lista.length) return;
  lista.splice(j, 0, lista.splice(i, 1)[0]);
  lista.forEach((x, k) => { if (x.orden !== k + 1) { x.orden = k + 1; put(col, x); } });
  render();
}
function setMes(m) { ui.mes = m; localStorage.setItem(LS_MES, m); }

/* ---------------- Avisos ---------------- */
let toastT = null;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 3200); }
function confirmBox(msg, ok = 'Aceptar', danger = false) {
  return new Promise((res) => {
    const root = $('#modal-root');
    root.innerHTML = `<div class="back"><div class="modal" role="dialog" aria-modal="true"><p>${esc(msg)}</p><div class="row"><button class="btn" data-m="0">Cancelar</button><button class="btn ${danger ? 'danger' : 'pri'}" data-m="1">${esc(ok)}</button></div></div></div>`;
    const close = (v) => { root.innerHTML = ''; res(v); };
    root.querySelector('.back').addEventListener('click', (e) => { if (e.target.classList.contains('back')) close(false); const m = e.target.closest('[data-m]'); if (m) close(m.dataset.m === '1'); });
    root.querySelector('[data-m="1"]').focus();
  });
}

/* ---------------- Sincronización ---------------- */
let pushTimer = null, syncing = false, syncErr = false;
function schedulePush() { if (!localStorage.getItem(LS_KEY)) return; clearTimeout(pushTimer); pushTimer = setTimeout(() => syncNow(), 1500); }
async function syncNow(manual) {
  const key = localStorage.getItem(LS_KEY);
  if (!key || syncing) return;
  if (!navigator.onLine) { syncErr = true; updateSyncUI(); return; }
  syncing = true; updateSyncUI();
  try {
    const pending = localStorage.getItem(LS_PENDING) === '1';
    const res = await fetch('api/sync', pending
      ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-pagos-key': key }, body: JSON.stringify({ col: S.col }) }
      : { method: 'GET', headers: { 'x-pagos-key': key }, cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const j = await res.json();
    if (j.data && j.data.col) {
      const before = JSON.stringify(S.col);
      S.col = mergeCols(S.col, j.data.col);
      COLS.forEach((k) => (S.col[k] = S.col[k] || {}));
      localStorage.setItem(LS_STATE, JSON.stringify(S));
      if (JSON.stringify(S.col) !== before && !$('#modal-root').innerHTML && !isTyping()) render();
    }
    if (pending) localStorage.removeItem(LS_PENDING);
    else if (!j.data) { localStorage.setItem(LS_PENDING, '1'); syncing = false; return syncNow(manual); }
    localStorage.setItem(LS_LASTSYNC, String(Date.now()));
    syncErr = false;
    if (manual) toast('Sincronizado');
  } catch (e) {
    console.warn('sync', e); syncErr = true;
    if (manual) toast('No se pudo sincronizar. Se reintentará.');
  } finally { syncing = false; updateSyncUI(); }
}
function isTyping() { const a = document.activeElement; return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT'); }
function updateSyncUI() {
  const key = localStorage.getItem(LS_KEY), pend = localStorage.getItem(LS_PENDING) === '1', last = localStorage.getItem(LS_LASTSYNC);
  let cls = '', txt = 'Solo en este equipo';
  if (key) {
    if (syncing) { cls = 'pend'; txt = 'Sincronizando…'; }
    else if (syncErr) { cls = 'err'; txt = 'Sin conexión · pendiente'; }
    else if (pend) { cls = 'pend'; txt = 'Cambios pendientes'; }
    else { cls = 'ok'; txt = 'Sincronizado' + (last ? ' · ' + new Date(+last).toLocaleTimeString('es-GT', { hour: '2-digit', minute: '2-digit' }) : ''); }
  }
  document.querySelectorAll('[data-syncdot]').forEach((d) => { d.className = 'dot ' + cls; d.parentElement.title = txt; });
  document.querySelectorAll('[data-synctext]').forEach((d) => (d.textContent = txt));
}

/* ---------------- Inicio ---------------- */
seed();
if (!ui.mes) {
  // Primera vez: el mes actual si tiene pagos; si no, el próximo mes con pagos; si no, el actual.
  const hoy = mesId(); let m = hoy;
  if (!mesTieneDatos(hoy)) { const fut = [...new Set(all('pagos').map((p) => p.mes))].filter((x) => x > hoy).sort(); if (fut.length) m = fut[0]; }
  setMes(m);
}
ponerTema(temaActual());
if (location.hash === '#fechas') ui.view = 'fechas';
window.addEventListener('hashchange', () => { if (location.hash === '#fechas') go('fechas'); });
render();
if (localStorage.getItem(LS_KEY)) syncNow().finally(() => avisosLocales().catch(() => {})); else avisosLocales().catch(() => {});
window.addEventListener('online', () => { syncErr = false; syncNow(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { syncNow(); avisosLocales().catch(() => {}); } });
setInterval(() => { if (document.visibilityState === 'visible' && !isTyping()) syncNow(); }, 60000);
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
