package com.cinelocal.android.data

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.cinelocal.android.MainActivity
import com.cinelocal.android.R
import com.cinelocal.android.repo
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/**
 * Aviso en el teléfono cuando se resuelve una petición propia (conseguida o rechazada) y, a los administradores,
 * cuando alguien pide algo, y cuando llega algo de su watchlist, aunque la app esté cerrada:
 * con push (data/Push.kt) al momento y, de reserva, WorkManager cada ~15 minutos (Android decide el momento exacto).
 */
class RequestNotifier(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {

    override suspend fun doWork(): Result {
        check(applicationContext)
        return Result.success()
    }

    companion object {
        private val lock = Mutex()

        /** Mira en el servidor y avisa de lo nuevo. Lo llaman el trabajo periódico y el push ([PushService]), nunca a la vez */
        suspend fun check(ctx: Context) { lock.withLock { withContext(Dispatchers.IO) { runCatching { checkNow(ctx) } } } }

        private fun checkNow(ctx: Context) {
            val s = ctx.repo.settings.value
            if (!s.server || s.serverUrl.isBlank() || s.serverToken.isBlank()) return
            val prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            // la primera vez sólo se apunta desde cuándo: no se avisa de lo resuelto antes de instalar esta versión
            val seen = prefs.getLong(SEEN, 0L)
            if (seen == 0L) { prefs.edit().putLong(SEEN, System.currentTimeMillis()).apply(); return }
            val server = CineServer(s.serverUrl, s.serverToken)
            val list = try { server.requests() } catch (_: Exception) { return }
            // lo que ha llegado a la biblioteca y estaba en su watchlist (de CineLocal o de Letterboxd)
            val bell = runCatching { server.notifications().items }.getOrDefault(emptyList())
            val arrived = bell.filter { it.kind == "watchlist" && it.at > seen }
            // lo que mandan los administradores (recomendaciones, colecciones y mensajes)
            val told = bell.filter { it.kind == "admin" && it.at > seen }
            val fresh = list.filter { it.mine && it.status != "pending" && (it.resolvedAt ?: 0) > seen }
            // a un administrador el servidor le da las de todos: las pendientes nuevas de otros, para avisarle
            val asked = list.filter { !it.mine && it.status == "pending" && it.at > seen }
            if (fresh.isEmpty() && asked.isEmpty() && arrived.isEmpty() && told.isEmpty()) return
            ensureChannel(ctx)
            for (r in fresh) notify(ctx, r)
            for (r in asked) notifyAsked(ctx, r)
            for (n in arrived) notifyArrived(ctx, n)
            for (n in told) notifyTold(ctx, n)
            prefs.edit().putLong(SEEN, (fresh.map { it.resolvedAt ?: 0 } + asked.map { it.at } + arrived.map { it.at } + told.map { it.at }).max()).apply()
        }

        /** Un aviso de un administrador: una recomendación, una colección o un mensaje */
        private fun notifyTold(ctx: Context, n: CineServer.Notif) {
            val name = n.title + (n.year?.let { " ($it)" } ?: "")
            val title = when (n.sub) {
                "upcoming" -> (if (n.arrived) "Ya está en CineLocal: " else "Próximamente en CineLocal: ") + name
                "title" -> (n.by?.let { "$it te recomienda " } ?: "Recomendación: ") + name
                "collection" -> (n.by?.let { "$it te recomienda la colección " } ?: "Colección recomendada: ") + "«${n.title}»"
                else -> n.title
            }
            val b = NotificationCompat.Builder(ctx, CHANNEL)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle(title)
                .setContentText(n.text.ifBlank {
                    when {
                        n.sub == "message" -> "Aviso de ${n.by ?: "un administrador"}"
                        n.sub == "upcoming" && !n.arrived -> com.cinelocal.android.ui.screens.upWhen(n.date, n.country, n.dateKind).replaceFirstChar { it.uppercase() }
                        else -> "Ábrela en CineLocal"
                    }
                })
                .setStyle(NotificationCompat.BigTextStyle().bigText(n.text.ifBlank { null }))
                .setAutoCancel(true)
                .setContentIntent(openApp(ctx))
            runCatching { NotificationManagerCompat.from(ctx).notify(("aviso:" + n.id).hashCode(), b.build()) }
        }

        /** Ha llegado a la biblioteca algo que estaba en su watchlist */
        private fun notifyArrived(ctx: Context, n: CineServer.Notif) {
            val name = n.title + (n.year?.let { " ($it)" } ?: "")
            val b = NotificationCompat.Builder(ctx, CHANNEL)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle("De tu watchlist: $name")
                .setContentText("Ya está en la biblioteca")
                .setAutoCancel(true)
                .setContentIntent(openApp(ctx))
            runCatching { NotificationManagerCompat.from(ctx).notify(("llega:" + n.id).hashCode(), b.build()) }
        }

        /** Administrador: alguien ha pedido algo */
        private fun notifyAsked(ctx: Context, r: CineServer.Req) {
            val name = r.title + (r.year?.let { " ($it)" } ?: "")
            val who = r.users.map { it.user }.filter { it.isNotBlank() }.distinct().joinToString(", ").ifBlank { "Un usuario" }
            val note = r.users.lastOrNull { !it.note.isNullOrBlank() }?.note
            val text = "Pedida por $who" + (note?.let { ": «$it»" } ?: "")
            val b = NotificationCompat.Builder(ctx, CHANNEL)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle("Nueva petición: $name")
                .setContentText(text)
                .setStyle(NotificationCompat.BigTextStyle().bigText(text))
                .setAutoCancel(true)
                .setContentIntent(openApp(ctx))
            runCatching { NotificationManagerCompat.from(ctx).notify(("nueva:" + r.id).hashCode(), b.build()) }
        }

        private fun openApp(ctx: Context) = PendingIntent.getActivity(
            ctx, 0,
            Intent(ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        private fun notify(ctx: Context, r: CineServer.Req) {
            val name = r.title + (r.year?.let { " ($it)" } ?: "")
            val done = r.status == "done"
            val b = NotificationCompat.Builder(ctx, CHANNEL)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle(if (done) "Ya puedes verla: $name" else "Petición rechazada: $name")
                .setContentText(if (done) "Lo que pediste ya está en la biblioteca" else r.reply ?: "No se va a añadir a la biblioteca")
                .setStyle(NotificationCompat.BigTextStyle().bigText(
                    if (done) "Lo que pediste ya está en la biblioteca" + (r.reply?.let { ". «$it»" } ?: "") else r.reply ?: "No se va a añadir a la biblioteca"
                ))
                .setAutoCancel(true)
                .setContentIntent(openApp(ctx))
            runCatching { NotificationManagerCompat.from(ctx).notify(r.id.hashCode(), b.build()) }
        }

        private const val CHANNEL = "peticiones"
        private const val PREFS = "peticiones"
        private const val SEEN = "vistasHasta"
        private const val WORK = "peticiones"

        /** Comprobación periódica y, además, una ahora (al abrir la app) */
        fun schedule(ctx: Context) {
            val net = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
            val wm = WorkManager.getInstance(ctx)
            wm.enqueueUniquePeriodicWork(
                WORK, ExistingPeriodicWorkPolicy.KEEP,
                PeriodicWorkRequestBuilder<RequestNotifier>(15, TimeUnit.MINUTES).setConstraints(net).build()
            )
            wm.enqueueUniqueWork("$WORK-ahora", ExistingWorkPolicy.REPLACE, OneTimeWorkRequestBuilder<RequestNotifier>().setConstraints(net).build())
        }

        private fun ensureChannel(ctx: Context) {
            val nm = ctx.getSystemService(NotificationManager::class.java) ?: return
            // con el mismo id sólo cambia el nombre y la descripción (lo que haya elegido el usuario se queda)
            nm.createNotificationChannel(
                NotificationChannel(CHANNEL, "Peticiones y avisos", NotificationManager.IMPORTANCE_HIGH).apply {
                    description = "Peticiones resueltas o nuevas, avisos y recomendaciones de los administradores y lo que llega de tu watchlist"
                }
            )
        }
    }
}
