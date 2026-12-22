package com.rinze.pagos

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.view.View
import android.widget.RemoteViews
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class PagosWidget : AppWidgetProvider() {

    override fun onEnabled(context: Context) {
        Actualizar.programar(context)
        Actualizar.ahora(context)
    }

    override fun onDisabled(context: Context) { Actualizar.cancelar(context) }

    override fun onUpdate(context: Context, mgr: AppWidgetManager, ids: IntArray) {
        dibujar(context, mgr, ids)
        Actualizar.programar(context)
        Actualizar.ahora(context)
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action == REFRESCAR || intent.action == ANTERIOR || intent.action == SIGUIENTE) {
            val v = RemoteViews(context.packageName, R.layout.widget)
            if (intent.action != REFRESCAR) {
                Datos.moverMes(context, if (intent.action == ANTERIOR) -1 else 1)
                v.setTextViewText(R.id.total, encabezado(Datos.nombreMes(context)))
            }
            v.setTextViewText(R.id.sub, "Actualizando…")
            AppWidgetManager.getInstance(context).partiallyUpdateAppWidget(ids(context), v)
            Actualizar.ahora(context)
        }
    }

    companion object {
        const val REFRESCAR = "com.rinze.pagos.REFRESCAR"
        const val ANTERIOR = "com.rinze.pagos.ANTERIOR"
        const val SIGUIENTE = "com.rinze.pagos.SIGUIENTE"

        /** "enero 2027" → "Pendiente ENERO" (sin montos en el encabezado, por privacidad). */
        fun encabezado(mesNombre: String) = "Pendiente " + mesNombre.substringBefore(" ").uppercase(java.util.Locale("es"))

        private fun ids(c: Context): IntArray =
            AppWidgetManager.getInstance(c).getAppWidgetIds(ComponentName(c, PagosWidget::class.java))

        fun redibujar(c: Context) {
            val mgr = AppWidgetManager.getInstance(c)
            val ids = ids(c)
            if (ids.isEmpty()) return
            dibujar(c, mgr, ids)
            @Suppress("DEPRECATION")
            mgr.notifyAppWidgetViewDataChanged(ids, R.id.lista)
        }

        private fun abrir(c: Context, req: Int, url: String): PendingIntent {
            val i = Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            return PendingIntent.getActivity(c, req, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        }

        fun dibujar(c: Context, mgr: AppWidgetManager, ids: IntArray) {
            val j = Datos.cache(c)
            val err = Datos.error(c)
            for (id in ids) {
                val v = RemoteViews(c.packageName, R.layout.widget)
                if (j == null) {
                    v.setTextViewText(R.id.total, encabezado(Datos.nombreMes(c)))
                    v.setTextViewText(R.id.sub, err)
                    v.setTextViewText(R.id.vacio, if (Datos.clave(c).isEmpty()) "Abre la app Pagos Widget y escribe tu clave de sincronización" else "Toca actualizar para cargar los pagos")
                } else {
                    val n = j.optJSONArray("items")?.length() ?: 0
                    v.setTextViewText(R.id.total, encabezado(j.optString("mesNombre")))
                    val hora = SimpleDateFormat("h:mm a", Locale("es", "GT")).format(Date(Datos.actualizado(c)))
                    val anio = j.optString("mesNombre").substringAfter(" ", "")
                    val base = "$anio · $n por pagar · ${j.optInt("pagados")} de ${j.optInt("total")} pagados · $hora"
                    v.setTextViewText(R.id.sub, if (err.isNotEmpty()) "$err · $hora" else base)
                    v.setTextViewText(R.id.vacio, "Todo pagado este mes")
                }
                // Lista
                val svc = Intent(c, WidgetService::class.java).apply {
                    putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id)
                    data = Uri.parse(toUri(Intent.URI_INTENT_SCHEME))
                }
                @Suppress("DEPRECATION")
                v.setRemoteAdapter(R.id.lista, svc)
                v.setEmptyView(R.id.lista, R.id.vacio)
                v.setPendingIntentTemplate(R.id.lista, abrir(c, 2, Datos.APP_URL + "#fechas"))
                // Toques
                v.setOnClickPendingIntent(R.id.centro, abrir(c, 1, Datos.APP_URL + "#fechas"))
                v.setOnClickPendingIntent(R.id.vacio, if (Datos.clave(c).isEmpty())
                    PendingIntent.getActivity(c, 3, Intent(c, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE)
                else abrir(c, 1, Datos.APP_URL + "#fechas"))
                val r = Intent(c, PagosWidget::class.java).setAction(REFRESCAR)
                v.setOnClickPendingIntent(R.id.refrescar, PendingIntent.getBroadcast(c, 4, r, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
                v.setViewVisibility(R.id.refrescar, View.VISIBLE)
                v.setOnClickPendingIntent(R.id.anterior, PendingIntent.getBroadcast(c, 5, Intent(c, PagosWidget::class.java).setAction(ANTERIOR), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
                v.setOnClickPendingIntent(R.id.siguiente, PendingIntent.getBroadcast(c, 6, Intent(c, PagosWidget::class.java).setAction(SIGUIENTE), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
                mgr.updateAppWidget(id, v)
            }
        }
    }
}
