// Datos para el widget de Android: pagos pendientes del mes actual (hora de Guatemala) y total pendiente.
import { list } from '@vercel/blob';
import { createHash } from 'node:crypto';
import { itemsMes, hoyGT, diasEntre, fechaCorta, fmtN, MESES, AVISO_DIAS } from './_core.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Método no permitido' });
  const key = String(req.headers['x-pagos-key'] || '');
  if (key.length < 8) return res.status(401).json({ error: 'Clave inválida' });
  const ns = createHash('sha256').update('pagos:' + key).digest('hex');
  try {
    const { blobs } = await list({ prefix: `pagos/${ns}/`, limit: 100 });
    blobs.sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
    if (!blobs[0]) return res.status(404).json({ error: 'No hay datos con esa clave' });
    const data = await fetch(blobs[0].url, { cache: 'no-store' }).then((r) => r.json());
    const hoy = String((req.query && req.query.hoy) || '').match(/^\d{4}-\d{2}-\d{2}$/) ? req.query.hoy : hoyGT();
    const mes = String((req.query && req.query.mes) || '').match(/^\d{4}-\d{2}$/) ? req.query.mes : hoy.slice(0, 7);
    const todos = itemsMes(data.col, mes);
    const pend = todos.filter((i) => !i.pagado).map((i) => {
      const falta = i.fecha ? diasEntre(hoy, i.fecha) : null;
      return {
        nombre: i.nombre, rubro: i.rubro, monto: Math.round(i.monto * 100) / 100, montoTxt: 'Q' + fmtN(i.monto), det: i.det,
        fecha: i.fecha, fechaTxt: i.fecha ? fechaCorta(i.fecha) : 'Sin día',
        estado: falta === null ? '' : falta < 0 ? 'vencido' : falta === 0 ? 'hoy' : falta <= AVISO_DIAS ? 'pronto' : '',
        falta,
      };
    }).sort((a, b) => (a.fecha || '9999').localeCompare(b.fecha || '9999') || b.monto - a.monto);
    const [y, m] = mes.split('-');
    return res.status(200).json({
      mes, mesNombre: MESES[+m - 1] + ' ' + y, hoy,
      pendiente: Math.round(pend.reduce((a, i) => a + i.monto, 0) * 100) / 100,
      pendienteTxt: 'Q' + fmtN(pend.reduce((a, i) => a + i.monto, 0)),
      pagados: todos.length - pend.length, total: todos.length, items: pend,
    });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Error', detalle: String((e && e.message) || e).slice(0, 200) });
  }
}
