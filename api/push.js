// Suscripciones a recordatorios (Web Push). Cada clave de sincronización tiene sus equipos.
// GET: llave pública VAPID. POST {sub, equipo}: guarda el equipo. POST {probar:true}: aviso de prueba. DELETE {endpoint}: lo quita.
import { put, list, del } from '@vercel/blob';
import { createHash } from 'node:crypto';
import webpush from 'web-push';

const sha = (s) => createHash('sha256').update(s).digest('hex');
export const nsDe = (key) => sha('pagos:' + key);

export function configurarVapid() {
  const pub = process.env.VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return false;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'https://gastosprogramados.vercel.app', pub, priv);
  return true;
}
export async function equipos(ns) {
  const out = []; let cursor;
  do {
    const r = await list({ prefix: `push/${ns}/`, limit: 1000, cursor });
    out.push(...r.blobs); cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  return out;
}
/** Envía a una suscripción guardada; si ya no existe (404/410) la borra. */
export async function enviar(blob, payload) {
  try {
    const sub = await fetch(blob.url, { cache: 'no-store' }).then((r) => r.json());
    await webpush.sendNotification(sub.sub, JSON.stringify(payload), { TTL: 86400, urgency: 'high' });
    return true;
  } catch (e) {
    if (e && (e.statusCode === 404 || e.statusCode === 410)) await del(blob.url).catch(() => {});
    else console.error('push', e && (e.statusCode || e.message));
    return false;
  }
}
async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  const chunks = []; for await (const ch of req) chunks.push(ch);
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') return res.status(200).json({ publicKey: process.env.VAPID_PUBLIC_KEY || '' });
  const key = String(req.headers['x-pagos-key'] || '');
  if (key.length < 8) return res.status(401).json({ error: 'Clave inválida' });
  if (!configurarVapid()) return res.status(503).json({ error: 'Avisos no configurados' });
  const ns = nsDe(key);
  try {
    const body = await readBody(req);
    if (req.method === 'POST' && body.probar) {
      const bs = await equipos(ns); let enviados = 0;
      for (const b of bs) if (await enviar(b, { title: 'Control de Pagos', body: 'Aviso de prueba: así te llegarán los recordatorios de pago.', tag: 'prueba', url: './#fechas' })) enviados++;
      return res.status(200).json({ enviados });
    }
    if (req.method === 'POST') {
      const s = body.sub;
      if (!s || typeof s.endpoint !== 'string' || !/^https:\/\//.test(s.endpoint) || !s.keys || !s.keys.p256dh || !s.keys.auth) return res.status(400).json({ error: 'Suscripción inválida' });
      const rec = { sub: { endpoint: s.endpoint, keys: { p256dh: String(s.keys.p256dh), auth: String(s.keys.auth) } }, equipo: String(body.equipo || '').slice(0, 30), creado: new Date().toISOString() };
      await put(`push/${ns}/${sha(s.endpoint).slice(0, 24)}.json`, JSON.stringify(rec), { access: 'public', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json', cacheControlMaxAge: 60 });
      return res.status(200).json({ ok: true });
    }
    if (req.method === 'DELETE') {
      const ep = String(body.endpoint || ''); if (!ep) return res.status(400).json({ error: 'Falta el equipo' });
      const bs = (await equipos(ns)).filter((b) => b.pathname === `push/${ns}/${sha(ep).slice(0, 24)}.json`);
      if (bs.length) await del(bs.map((b) => b.url));
      return res.status(200).json({ ok: true });
    }
    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).json({ error: 'Método no permitido' });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Error de avisos', detalle: String((e && e.message) || e).slice(0, 200) });
  }
}
