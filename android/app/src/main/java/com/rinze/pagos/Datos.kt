package com.rinze.pagos

import android.content.Context
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/** Guarda la clave y la última respuesta del servidor, y trae los pendientes del mes. */
object Datos {
    const val APP_URL = "https://gastosprogramados.vercel.app/"
    private const val API = "https://gastosprogramados.vercel.app/api/widget"
    private const val PREFS = "pagos"

    private fun prefs(c: Context) = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    fun clave(c: Context): String = prefs(c).getString("clave", "") ?: ""
    fun guardarClave(c: Context, k: String) = prefs(c).edit().putString("clave", k).apply()
    fun cache(c: Context): JSONObject? = prefs(c).getString("json", null)?.let { runCatching { JSONObject(it) }.getOrNull() }
    fun actualizado(c: Context): Long = prefs(c).getLong("cuando", 0L)
    fun error(c: Context): String = prefs(c).getString("error", "") ?: ""

    /** Devuelve null si salió bien, o el mensaje de error. */
    fun traer(c: Context): String? {
        val k = clave(c)
        if (k.length < 8) return guardarError(c, "Falta la clave de sincronización")
        return try {
            val con = URL(API).openConnection() as HttpURLConnection
            con.connectTimeout = 15000
            con.readTimeout = 20000
            con.setRequestProperty("x-pagos-key", k)
            con.setRequestProperty("Cache-Control", "no-cache")
            val code = con.responseCode
            val body = (if (code in 200..299) con.inputStream else con.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
            con.disconnect()
            when {
                code in 200..299 -> {
                    JSONObject(body)
                    prefs(c).edit().putString("json", body).putLong("cuando", System.currentTimeMillis()).putString("error", "").apply()
                    null
                }
                code == 404 -> guardarError(c, "No hay datos con esa clave. Revisa que sea la misma de la app.")
                code == 401 -> guardarError(c, "Clave inválida (mínimo 8 caracteres)")
                else -> guardarError(c, "El servidor respondió $code")
            }
        } catch (e: Exception) {
            guardarError(c, "Sin conexión")
        }
    }

    private fun guardarError(c: Context, m: String): String {
        prefs(c).edit().putString("error", m).apply()
        return m
    }
}
