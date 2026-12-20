// Cálculo de los pagos del mes con su fecha (igual que la vista "Por fecha" de la app).
// Lo usa el envío diario de recordatorios.
export const AVISO_DIAS = 5;
export const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MESES_C = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DIAS_C = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const TC_DEF = 8;

export function evalExpr(s) {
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
export const fmtN = (n) => (Math.round((n || 0) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esMes = (s) => /^\d{4}-\d{2}$/.test(String(s || ''));
const mesesEntre = (a, b) => { const [ya, ma] = a.split('-').map(Number), [yb, mb] = b.split('-').map(Number); return (yb - ya) * 12 + (mb - ma); };
export const mesMas = (id, n) => { const [y, m] = id.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0'); };
const diasDelMes = (mes) => { const [y, m] = mes.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
const isoUTC = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
export const diasEntre = (a, b) => Math.round((isoUTC(b) - isoUTC(a)) / 864e5);
export const fechaCorta = (iso) => { const [y, m, d] = iso.split('-').map(Number); return DIAS_C[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] + ' ' + d + ' ' + MESES_C[m - 1]; };
/** Fecha de hoy en Guatemala (UTC-6, sin horario de verano). */
export const hoyGT = () => new Date(Date.now() - 6 * 3600e3).toISOString().slice(0, 10);
const diaValido = (v) => { const n = parseInt(v, 10); return n >= 1 && n <= 31 ? n : 0; };

export function itemsMes(col, mes) {
  const vivos = (c) => Object.values((col && col[c]) || {}).filter((r) => !r._d);
  const get = (c, id) => { const r = col && col[c] && col[c][id]; return r && !r._d ? r : null; };
  const cfg = get('config', 'general'), mm = get('meses', mes);
  const tc = (mm && String(mm.tc || '').trim() && evalExpr(mm.tc)) || (cfg && evalExpr(cfg.tc)) || TC_DEF;
  const dm = diasDelMes(mes), fecha = (d) => (d ? mes + '-' + String(Math.min(d, dm)).padStart(2, '0') : '');
  const pago = (con) => get('pagos', mes + '|' + con) || {};
  const out = [];
  vivos('rubros').filter((r) => r.activo !== false).forEach((r) => {
    vivos('conceptos').filter((c) => c.rubro === r.id && c.activo !== false).forEach((c) => {
      const p = pago(c.id), q = evalExpr(p.q) || 0, u = evalExpr(p.usd) || 0, monto = q + u * tc;
      if (!monto) return;
      const det = q && u ? `Q${fmtN(q)} + $${fmtN(u)} = Q${fmtN(monto)}` : u ? `$${fmtN(u)} = Q${fmtN(monto)}` : `Q${fmtN(monto)}`;
      out.push({ con: c.id, nombre: c.nombre, rubro: r.nombre, monto, det, pagado: !!p.pagado, fecha: fecha(diaValido(p.dia) || diaValido(c.dia)) });
    });
    vivos('cuotas').filter((q) => q.rubro === r.id && q.activo !== false && esMes(q.inicio)).forEach((q) => {
      const n = mesesEntre(q.inicio, mes) + 1, tot = Math.max(1, parseInt(q.cuotas, 10) || 1);
      if (n < 1 || n > tot) return;
      const con = 'q-' + q.id, p = pago(con), c = get('conceptos', q.concepto), monto = (evalExpr(q.q) || 0) + (evalExpr(q.usd) || 0) * tc;
      out.push({ con, nombre: (q.desc || 'Cuota extraordinaria') + (c ? ' ' + c.nombre : ''), rubro: r.nombre, monto, det: `Q${fmtN(monto)} · cuota ${n} de ${tot}`, pagado: !!p.pagado, fecha: fecha(diaValido(p.dia) || diaValido(c && c.dia)) });
    });
  });
  return out;
}

/** Recordatorios de hoy: lo que vence en 5 días y lo que vence hoy sin pagar. */
export function avisosDeHoy(col, hoy = hoyGT()) {
  const res = [];
  for (const m of [hoy.slice(0, 7), mesMas(hoy.slice(0, 7), 1)]) {
    for (const it of itemsMes(col, m)) {
      if (it.pagado || !it.fecha) continue;
      const falta = diasEntre(hoy, it.fecha);
      if (falta !== 0 && falta !== AVISO_DIAS) continue;
      res.push({
        title: falta === 0 ? `Hoy vence: ${it.rubro} ${it.nombre}` : `En ${AVISO_DIAS} días: ${it.rubro} ${it.nombre}`,
        body: `${it.det} · ${fechaCorta(it.fecha)}`,
        tag: `pago-${it.fecha}-${it.con}-${falta === 0 ? 'hoy' : 'antes'}`,
        url: './#fechas',
      });
    }
  }
  return res;
}
