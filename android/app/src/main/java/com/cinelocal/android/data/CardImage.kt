package com.cinelocal.android.data

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.Request
import java.io.File
import java.io.IOException

/** La imagen de una carátula fuera de la app: copiarla o compartirla (y desde ahí guardarla), a tamaño completo */
object CardImage {

    /** Las de TMDB se enseñan reducidas: la original */
    fun full(url: String) = url.replace(Regex("^(https://image\\.tmdb\\.org/t/p/)w\\d+/"), "$1original/")

    /** La baja a la caché que se comparte (cache/share); las de otros días se borran */
    private suspend fun file(ctx: Context, url: String, name: String): File = withContext(Dispatchers.IO) {
        val dir = File(ctx.cacheDir, "share").apply { mkdirs() }
        dir.listFiles()?.filter { System.currentTimeMillis() - it.lastModified() > 86_400_000L }?.forEach { it.delete() }
        CineServer.client.newCall(Request.Builder().url(full(url)).build()).execute().use { res ->
            val type = res.body?.contentType()
            if (!res.isSuccessful || type?.type != "image") throw IOException("la imagen no está disponible")
            val ext = when (type.subtype) { "png" -> "png"; "webp" -> "webp"; else -> "jpg" }
            val base = name.replace(Regex("[^\\p{L}\\p{N} ()-]"), "").trim().take(80).ifEmpty { "Carátula" }
            File(dir, "$base-${Integer.toHexString(url.hashCode())}.$ext").also { f -> f.outputStream().use { out -> res.body!!.byteStream().copyTo(out) } }
        }
    }

    private fun uri(ctx: Context, f: File) = FileProvider.getUriForFile(ctx, ctx.packageName + ".share", f)

    suspend fun copy(ctx: Context, url: String, name: String) {
        val u = uri(ctx, file(ctx, url, name))
        ctx.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newUri(ctx.contentResolver, name, u))
    }

    suspend fun share(ctx: Context, url: String, name: String) {
        val u = uri(ctx, file(ctx, url, name))
        val send = Intent(Intent.ACTION_SEND).setType(ctx.contentResolver.getType(u) ?: "image/*").putExtra(Intent.EXTRA_STREAM, u)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        send.clipData = ClipData.newUri(ctx.contentResolver, name, u)   // la vista previa del menú de compartir
        ctx.startActivity(Intent.createChooser(send, name).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
}
