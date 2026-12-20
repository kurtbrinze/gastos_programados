// Envío diario de recordatorios (Vercel Cron, 8:00 hora de Guatemala).
// A cada equipo suscrito le avisa lo que vence en 5 días y lo que vence hoy sin pagar.
import { list } from '@vercel/blob';
import { configurarVapid, enviar } from './push.js';
import { avisosDeHoy, hoyGT } from './_core.js';

async function todos(prefix) {
  const out = []; let cursor;
  do { const r = await list({ prefix, limit: 1000, cursor }); out.push(...r.blobs); cursor = r.hasMore ? r.cursor : undefined; } while (cursor);
  return out;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({ error: 'No autorizado' });
  if (!configurarVapid()) return res.status(503).json({ error: 'Avisos no configurados' });
  const hoy = String((req.query && req.query.hoy) || '') .match(/^\d{4}-\d{2}-\d{2}$/) ? req.query.hoy : hoyGT();
  const porNs = {};
  for (const b of await todos('push/')) { const ns = b.pathname.split('/')[1]; (porNs[ns] = porNs[ns] || []).push(b); }
  const resumen = [];
  for (const [ns, subs] of Object.entries(porNs)) {
    const ver = (await todos(`pagos/${ns}/`)).sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt))[0];
    if (!ver) continue;
    const data = await fetch(ver.url, { cache: 'no-store' }).then((r) => r.json()).catch(() => null);
    if (!data || !data.col) continue;
    const avisos = avisosDeHoy(data.col, hoy);
    let ok = 0;
    for (const a of avisos) for (const s of subs) if (await enviar(s, a)) ok++;
    resumen.push({ equipos: subs.length, avisos: avisos.length, enviados: ok });
  }
  return res.status(200).json({ hoy, resumen });
}
