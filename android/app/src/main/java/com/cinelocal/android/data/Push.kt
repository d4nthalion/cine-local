package com.cinelocal.android.data

import android.content.Context
import android.os.Build
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import com.cinelocal.android.repo
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlin.coroutines.resume

/**
 * Notificaciones push con Firebase Cloud Messaging (server/push.js). El proyecto de Firebase lo da el servidor
 * (/api/push/config), así que el APK no lleva google-services.json: se guarda aquí y se arranca Firebase a mano,
 * también cuando Android abre la app sólo para entregar un aviso. El aviso es «comprueba ahora»: lo enseña
 * [RequestNotifier], el mismo que mira cada ~15 min (que sigue de reserva si no hay push).
 */
object Push {
    private const val PREFS = "push"
    private const val OPTIONS = "options"
    private const val SENT = "registrado"
    private val json = Json { ignoreUnknownKeys = true }
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    @Serializable data class Android(val projectId: String = "", val senderId: String = "", val appId: String = "", val apiKey: String = "")
    @Serializable data class Config(val enabled: Boolean = false, val android: Android? = null)

    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** Al arrancar la app (Application.onCreate): Firebase con el proyecto que dio el servidor la última vez */
    fun restore(ctx: Context) {
        val saved = prefs(ctx).getString(OPTIONS, null) ?: return
        runCatching { start(ctx, json.decodeFromString<Android>(saved)) }
    }

    private fun start(ctx: Context, a: Android): Boolean {
        if (FirebaseApp.getApps(ctx).isNotEmpty()) return true
        if (a.appId.isBlank() || a.apiKey.isBlank() || a.projectId.isBlank()) return false
        FirebaseApp.initializeApp(ctx, FirebaseOptions.Builder()
            .setApplicationId(a.appId).setApiKey(a.apiKey).setProjectId(a.projectId).setGcmSenderId(a.senderId).build())
        return true
    }

    /** Con el servidor: apunta este móvil para que le lleguen los avisos (sólo si algo ha cambiado desde la última vez) */
    fun sync(ctx: Context) {
        val app = ctx.applicationContext
        scope.launch { runCatching { register(app) }.onFailure { android.util.Log.w("CineLocalPush", "No se pudo apuntar el móvil: $it") } }
    }

    private suspend fun register(ctx: Context) {
        val s = ctx.repo.settings.value
        if (!s.server || s.serverUrl.isBlank() || s.serverToken.isBlank()) return
        val server = CineServer(s.serverUrl, s.serverToken)
        val cfg = json.decodeFromString<Config>(server.rawGet("/api/push/config"))
        val a = cfg.android
        if (!cfg.enabled || a == null) return
        val p = prefs(ctx)
        val saved = json.encodeToString(a)
        if (p.getString(OPTIONS, null) != saved) p.edit().putString(OPTIONS, saved).apply()
        if (!start(ctx, a)) return
        val token = fcmToken() ?: return
        // el mismo móvil con el mismo usuario y servidor: ya está apuntado
        val key = "$token|${s.serverUrl}|${s.serverToken.hashCode()}"
        if (p.getString(SENT, null) == key) return
        server.rawPost("/api/push/register", """{"token":${json.encodeToString(token)},"device":${json.encodeToString(Build.MANUFACTURER + " " + Build.MODEL)}}""")
        p.edit().putString(SENT, key).apply()
    }

    /** Al cerrar sesión: este móvil deja de recibir los avisos de ese usuario */
    fun unregister(ctx: Context, server: CineServer) {
        val p = prefs(ctx)
        val token = p.getString(SENT, null)?.substringBefore('|') ?: return
        runCatching { server.rawPost("/api/push/unregister", """{"token":${json.encodeToString(token)}}""") }
        p.edit().remove(SENT).apply()
    }

    /** Token nuevo (Firebase lo cambia a veces): se vuelve a apuntar */
    fun tokenChanged(ctx: Context) {
        prefs(ctx).edit().remove(SENT).apply()
        sync(ctx)
    }

    private suspend fun fcmToken(): String? = suspendCancellableCoroutine { c ->
        FirebaseMessaging.getInstance().token.addOnCompleteListener { t ->
            if (!t.isSuccessful) android.util.Log.w("CineLocalPush", "Firebase no da el token: ${t.exception}")
            c.resume(if (t.isSuccessful) t.result else null)
        }
    }
}

/** Lo que manda Firebase: el servidor dice que hay algo nuevo; se mira y se avisa al momento */
class PushService : FirebaseMessagingService() {
    override fun onMessageReceived(message: RemoteMessage) {
        // aquí ya se está en un hilo aparte, y Android da unos segundos: lo bastante para preguntar al servidor
        runBlocking { withTimeoutOrNull(15_000) { RequestNotifier.check(applicationContext) } }
    }

    override fun onNewToken(token: String) = Push.tokenChanged(applicationContext)
}
