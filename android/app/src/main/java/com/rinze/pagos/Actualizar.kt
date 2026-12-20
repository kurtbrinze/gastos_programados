package com.rinze.pagos

import android.content.Context
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit

/** Trae los pendientes del servidor y redibuja el widget. */
class Actualizar(ctx: Context, params: WorkerParameters) : Worker(ctx, params) {
    override fun doWork(): Result {
        Datos.traer(applicationContext)
        PagosWidget.redibujar(applicationContext)
        return Result.success()
    }

    companion object {
        private val red = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

        fun ahora(c: Context) {
            val req = OneTimeWorkRequestBuilder<Actualizar>().setConstraints(red).build()
            WorkManager.getInstance(c).enqueueUniqueWork("pagos-ahora", ExistingWorkPolicy.REPLACE, req)
        }

        fun programar(c: Context) {
            val req = PeriodicWorkRequestBuilder<Actualizar>(30, TimeUnit.MINUTES).setConstraints(red).build()
            WorkManager.getInstance(c).enqueueUniquePeriodicWork("pagos-periodico", ExistingPeriodicWorkPolicy.KEEP, req)
        }

        fun cancelar(c: Context) = WorkManager.getInstance(c).cancelUniqueWork("pagos-periodico")
    }
}
