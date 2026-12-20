package com.rinze.pagos

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.concurrent.thread

class MainActivity : Activity() {
    private lateinit var estado: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        val clave = findViewById<EditText>(R.id.clave)
        estado = findViewById(R.id.estado)
        clave.setText(Datos.clave(this))
        mostrarEstado()
        findViewById<Button>(R.id.guardar).setOnClickListener {
            val k = clave.text.toString().trim()
            if (k.length < 8) { estado.text = "La clave debe tener al menos 8 caracteres."; return@setOnClickListener }
            Datos.guardarClave(this, k)
            estado.text = "Actualizando…"
            thread {
                val err = Datos.traer(this)
                PagosWidget.redibujar(this)
                Actualizar.programar(this)
                runOnUiThread { if (err != null) estado.text = err else mostrarEstado() }
            }
        }
        findViewById<Button>(R.id.abrir).setOnClickListener {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(Datos.APP_URL + "#fechas")))
        }
    }

    private fun mostrarEstado() {
        val j = Datos.cache(this)
        if (j == null) { estado.text = if (Datos.clave(this).isEmpty()) "Sin clave todavía." else Datos.error(this); return }
        val hora = SimpleDateFormat("d MMM, h:mm a", Locale("es", "GT")).format(Date(Datos.actualizado(this)))
        val n = j.optJSONArray("items")?.length() ?: 0
        estado.text = "Listo. ${j.optString("mesNombre").replaceFirstChar { it.uppercase() }}: $n pagos pendientes por ${j.optString("pendienteTxt")}.\nActualizado: $hora"
    }
}
