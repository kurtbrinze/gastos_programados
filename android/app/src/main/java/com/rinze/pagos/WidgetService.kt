package com.rinze.pagos

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.widget.RemoteViews
import android.widget.RemoteViewsService
import org.json.JSONObject

class WidgetService : RemoteViewsService() {
    override fun onGetViewFactory(intent: Intent): RemoteViewsFactory = Filas(applicationContext)
}

private class Filas(private val c: Context) : RemoteViewsService.RemoteViewsFactory {
    private var items: List<JSONObject> = emptyList()

    override fun onCreate() {}
    override fun onDestroy() {}
    override fun onDataSetChanged() {
        val a = Datos.cache(c)?.optJSONArray("items")
        items = if (a == null) emptyList() else (0 until a.length()).map { a.getJSONObject(it) }
    }
    override fun getCount() = items.size
    override fun getViewTypeCount() = 1
    override fun getItemId(position: Int) = position.toLong()
    override fun hasStableIds() = false
    override fun getLoadingView(): RemoteViews? = null

    override fun getViewAt(position: Int): RemoteViews {
        val v = RemoteViews(c.packageName, R.layout.widget_fila)
        val it = items.getOrNull(position) ?: return v
        val estado = it.optString("estado")
        val color = when (estado) {
            "vencido", "hoy" -> Color.parseColor("#FCA5A5")
            "pronto" -> Color.parseColor("#FBBF24")
            else -> Color.parseColor("#8B919C")
        }
        val falta = if (it.isNull("falta")) null else it.optInt("falta")
        val fecha = it.optString("fechaTxt").split(" ").take(2).joinToString(" ")
        v.setTextViewText(R.id.fecha, if (estado == "hoy") "Hoy" else fecha)
        v.setTextColor(R.id.fecha, color)
        v.setTextViewText(R.id.nombre, it.optString("nombre"))
        val extra = when {
            estado == "vencido" && falta != null -> " · vencido hace ${-falta} d"
            estado == "pronto" && falta != null -> " · en $falta ${if (falta == 1) "día" else "días"}"
            else -> ""
        }
        v.setTextViewText(R.id.rubro, it.optString("rubro") + extra)
        v.setTextViewText(R.id.monto, it.optString("montoTxt"))
        v.setOnClickFillInIntent(R.id.fila, Intent())
        return v
    }
}
