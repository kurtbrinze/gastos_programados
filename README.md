# Control de Pagos — Rinze Studio

App (PWA) para los pagos mensuales programados: TC, EEGSA, CASA, COLE y OTROS, con cuotas extraordinarias, total por rubro y total del mes. Parámetros: rubros y conceptos, cuotas extraordinarias y tipo de cambio. Instalable en celular y laptop; se sincroniza entre equipos con una clave.

| Archivo | Contenido |
|---|---|
| `index.html` | Página principal |
| `css/rinze-tema.css` | Copia local del tema global Rinze (la fuente común está en centrocontrolpana.vercel.app/tema/) |
| `css/app.css` | Estilos de la app (tema oscuro y claro con botón de cambio) |
| `js/app.js` | Toda la lógica (`VERSION` y `CHANGELOG` al inicio) |
| `api/sync.js` | Función de Vercel que sincroniza en Vercel Blob |
| `sw.js`, `manifest.webmanifest`, `icons/` | App instalable y sin conexión |

Datos en el navegador (localStorage); con la clave de Ajustes se copian a Vercel Blob (gana el cambio más reciente por registro, se guardan 5 versiones). Al actualizar: subir `VERSION` en `js/app.js` y el nombre de `CACHE` en `sw.js`.

## Despliegue
Proyecto de Vercel enlazado a este repositorio: cada `push` a `main` se publica solo. Requiere un Blob store conectado (`BLOB_READ_WRITE_TOKEN`).

Versiones: ver `CHANGELOG` en `js/app.js` (y Ajustes → Versiones dentro de la app).

## Por fecha y recordatorios (V.5)

- Vista **Por fecha**: pagos del mes con monto, ordenados por día de pago (día del concepto en Parámetros, o el día propio de ese mes). Marcar ahí también marca Pagado en el mes.
- **Recordatorios push**: cada equipo se suscribe en Ajustes (necesita la clave de sincronización). `api/push.js` guarda la suscripción en Blob (`push/<ns>/`). `api/recordatorios.js` corre a diario con Vercel Cron (14:00 UTC = 8:00 Guatemala) y avisa lo que vence en 5 días y lo que vence hoy sin pagar.
- Variables de entorno: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `CRON_SECRET`.

## Widget de Android

- Código en `android/` (Kotlin, sin dependencias salvo WorkManager). Pantalla para la clave de sincronización y widget con los pagos pendientes del mes (fecha, monto, total pendiente). Lee `api/widget.js`.
- GitHub Actions (`.github/workflows/android.yml`) compila el APK firmado en cada cambio de `android/` y lo publica en Releases.
- Descarga directa: https://github.com/kurtbrinze/gastos_programados/releases/latest/download/ControlPagos.apk
