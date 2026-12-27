package com.cinelocal.android.ui.screens

import android.graphics.Bitmap
import android.graphics.Rect
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.graphics.drawable.toBitmap
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil.imageLoader
import coil.request.ErrorResult
import coil.request.ImageRequest
import coil.request.SuccessResult
import com.cinelocal.android.Nav
import com.cinelocal.android.core.Profiles
import com.cinelocal.android.repo
import com.cinelocal.android.ui.components.Artwork
import com.cinelocal.android.ui.components.BackTopBar
import com.cinelocal.android.ui.components.EmptyState
import com.cinelocal.android.ui.components.SmallButton
import com.cinelocal.android.ui.components.TextAction
import com.cinelocal.android.ui.components.UserAvatar
import com.cinelocal.android.ui.theme.CL
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.io.ByteArrayOutputStream

/** «Editar perfil»: la foto y el fondo (se guardan al elegirlos), el nombre visible, la frase y el usuario de Letterboxd */
@Composable
fun EditProfileScreen(nav: Nav) {
    val ctx = LocalContext.current
    val repo = ctx.repo
    val scope = rememberCoroutineScope()
    val p by repo.profile.flow.collectAsStateWithLifecycle()
    if (p.user.isEmpty()) {
        Column { BackTopBar("Editar perfil", onBack = { nav.back() }); EmptyState("Aún no se ha cargado tu perfil", "Vuelve atrás y prueba otra vez con conexión al servidor.") }
        return
    }
    val realName = p.name.takeIf { it != p.user }.orEmpty()
    var name by rememberSaveable { mutableStateOf(realName) }
    var bio by rememberSaveable { mutableStateOf(p.bio) }
    var lb by rememberSaveable { mutableStateOf(p.letterboxd) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var pickingBg by remember { mutableStateOf(false) }
    // la imagen elegida, mientras se encuadra: qué es y cuál
    var crop by remember { mutableStateOf<Pair<String, Uri>?>(null) }
    var kind by rememberSaveable { mutableStateOf("photo") }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri -> if (uri != null) crop = kind to uri }
    fun choose(k: String) { kind = k; picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }
    fun run(back: Boolean = false, block: com.cinelocal.android.data.CineServer.() -> com.cinelocal.android.core.Profile) {
        if (busy) return
        busy = true; error = null
        scope.launch {
            error = attempt { repo.editProfile(block = block) }
            busy = false
            if (error == null && back) nav.back()
        }
    }

    Column(Modifier.fillMaxSize().imePadding()) {
        BackTopBar("Editar perfil", onBack = { nav.back() }) {
            val changed = name.trim() != realName || bio.trim() != p.bio || lb.trim() != p.letterboxd
            if (busy) CircularProgressIndicator(Modifier.padding(end = 16.dp).size(20.dp), strokeWidth = 2.dp, color = CL.accent, trackColor = Color.Transparent)
            else SmallButton("Guardar", Modifier.padding(end = 10.dp), ghost = !changed) {
                if (!changed) nav.back() else run(back = true) { setProfile(buildJsonObject { put("name", name.trim()); put("bio", bio.trim()); put("letterboxd", lb.trim()) }) }
            }
        }
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).padding(top = 8.dp, bottom = 32.dp)) {
            error?.let { Text(it, Modifier.padding(bottom = 12.dp), style = MaterialTheme.typography.bodyMedium, color = CL.error) }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                UserAvatar(p.name.ifEmpty { p.user }, p.photo, 88.dp)
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    SmallButton(if (p.photo == null) "Poner una foto" else "Cambiar la foto", ghost = true) { choose("photo") }
                    if (p.photo != null) SmallButton("Quitar la foto", ghost = true) { run { setProfile(buildJsonObject { put("photo", "") }) } }
                }
            }
            Spacer(Modifier.height(20.dp))
            FieldLabel("Fondo")
            Box(Modifier.fillMaxWidth().aspectRatio(16f / 7f).clip(RoundedCornerShape(10.dp)).background(CL.bg3)) {
                (p.backdrop ?: p.movies.firstNotNullOfOrNull { it }?.backdrop)?.let { Artwork(repo.profileImage(it), "", null, Modifier.fillMaxSize()) }
                if (p.backdrop == null) Text("Automático", Modifier.align(Alignment.BottomStart).padding(10.dp).background(CL.veil(.7f), RoundedCornerShape(6.dp)).padding(horizontal = 8.dp, vertical = 3.dp), style = MaterialTheme.typography.labelMedium, color = CL.text)
                SmallButton("Cambiar", Modifier.align(Alignment.BottomEnd).padding(10.dp)) { pickingBg = true }
            }
            Spacer(Modifier.height(20.dp))
            FieldLabel("Nombre")
            FormField(name, { name = it.take(40) }, p.user)
            Text("Tu usuario (@${p.user}) no cambia; el nombre es el que se enseña.", Modifier.padding(top = 6.dp), style = MaterialTheme.typography.bodySmall, color = CL.text3)
            Spacer(Modifier.height(16.dp))
            FieldLabel("Sobre ti")
            FormField(bio, { bio = it.take(160) }, "Una frase: lo que te gusta ver, tu director favorito…", singleLine = false, minHeight = 84)
            Text("${bio.length} / 160", Modifier.fillMaxWidth().padding(top = 4.dp), style = MaterialTheme.typography.bodySmall, color = CL.text3, textAlign = TextAlign.End)
            Spacer(Modifier.height(8.dp))
            FieldLabel("Usuario de Letterboxd")
            FormField(lb, { lb = it.take(60) }, "Para el enlace de tu perfil")
        }
    }

    if (pickingBg) {
        // de sus favoritas y lo último que ha visto
        val opts = remember(p) {
            (p.movies.filterNotNull().map { it.title to it.backdrop } + p.series.filterNotNull().map { it.title to it.backdrop } + p.recent.map { it.title to it.backdrop })
                .mapNotNull { (t, b) -> b?.takeIf { it.startsWith("https:") }?.let { t to it } }.distinctBy { it.second }.take(24)
        }
        BackdropSheet(
            opts, p.backdrop.orEmpty(), auto = "Automático: el de tu primera película favorita", onUpload = { pickingBg = false; choose("backdrop") },
            onPick = { pickingBg = false; if (it != p.backdrop.orEmpty()) run { setProfile(buildJsonObject { put("backdrop", it) }) } }
        ) { pickingBg = false }
    }
    crop?.let { (k, uri) -> CropDialog(uri, k == "photo", onDismiss = { crop = null }) { jpeg -> crop = null; run { setProfileImage(k, jpeg) } } }
}

/** Encuadrar la imagen elegida: moverla con un dedo y acercarla con dos (o con la barra). Sale en JPEG al tamaño de la web */
@Composable
private fun CropDialog(uri: Uri, photo: Boolean, onDismiss: () -> Unit, onDone: (ByteArray) -> Unit) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var bmp by remember { mutableStateOf<Bitmap?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var frame by remember { mutableStateOf(IntSize.Zero) }
    var c by remember { mutableStateOf<Profiles.Crop?>(null) }
    var busy by remember { mutableStateOf(false) }
    androidx.compose.runtime.LaunchedEffect(uri) {
        // con Coil: la gira como diga la cámara y la reduce (una foto de 50 MP no cabría en memoria)
        when (val r = ctx.imageLoader.execute(ImageRequest.Builder(ctx).data(uri).size(2560).scale(coil.size.Scale.FIT).allowHardware(false).build())) {
            is SuccessResult -> bmp = r.drawable.toBitmap()
            is ErrorResult -> error = "Ese archivo no es una imagen que se pueda abrir."
        }
    }
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        Column(Modifier.fillMaxSize().background(CL.bg).statusBarsPadding().navigationBarsPadding().padding(20.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(if (photo) "Encuadra la foto" else "Encuadra el fondo", Modifier.fillMaxWidth(), style = MaterialTheme.typography.headlineSmall, color = CL.text)
            Text("Arrástrala para moverla y sepárala con dos dedos para acercarla.", Modifier.fillMaxWidth().padding(top = 4.dp), style = MaterialTheme.typography.bodyMedium, color = CL.text2)
            Spacer(Modifier.weight(1f))
            val b = bmp
            Box(
                Modifier.fillMaxWidth().aspectRatio(if (photo) 1f else 16f / 9f).background(CL.bg3).clipToBounds().onSizeChanged { frame = it }
                    .semantics { contentDescription = "La imagen dentro del marco" },
                contentAlignment = Alignment.Center
            ) {
                if (b == null) error?.let { Text(it, Modifier.padding(20.dp), style = MaterialTheme.typography.bodyMedium, color = CL.error) }
                    ?: CircularProgressIndicator(Modifier.size(28.dp), strokeWidth = 2.5.dp, color = CL.accent, trackColor = Color.Transparent)
                else if (frame.width > 0) {
                    val fw = frame.width.toFloat(); val fh = frame.height.toFloat()
                    val now = c ?: Profiles.centered(b.width, b.height, fw, fh)
                    val img = remember(b) { b.asImageBitmap() }
                    Canvas(Modifier.fillMaxSize().pointerInput(b, frame) {
                        detectTransformGestures { at, pan, zoom, _ ->
                            c = Profiles.move(c ?: Profiles.centered(b.width, b.height, fw, fh), zoom, at.x, at.y, pan.x, pan.y, b.width, b.height, fw, fh)
                        }
                    }) {
                        val (x, y, w, h) = Profiles.source(now, b.width, b.height, fw, fh)
                        drawImage(img, IntOffset(x, y), IntSize(w, h), IntOffset.Zero, IntSize(size.width.toInt(), size.height.toInt()), filterQuality = FilterQuality.Medium)
                    }
                    if (photo) Box(Modifier.fillMaxSize().border(2.dp, Color(0xB3FFFFFF), CircleShape))
                }
            }
            if (b != null && frame.width > 0) Slider(
                (c?.scale ?: 1f), { z ->
                    val fw = frame.width.toFloat(); val fh = frame.height.toFloat()
                    val now = c ?: Profiles.centered(b.width, b.height, fw, fh)
                    c = Profiles.move(now, z / now.scale, fw / 2, fh / 2, 0f, 0f, b.width, b.height, fw, fh)
                }, Modifier.padding(top = 14.dp).semantics { contentDescription = "Acercar" }, valueRange = 1f..4f,
                colors = SliderDefaults.colors(thumbColor = Color.White, activeTrackColor = CL.accent, inactiveTrackColor = CL.lineStrong)
            )
            Spacer(Modifier.weight(1f))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                TextAction("Cancelar", onClick = onDismiss)
                if (b != null) TextAction(if (busy) "Preparando…" else "Usar esta imagen", CL.accentText) {
                    if (busy || frame.width == 0) return@TextAction
                    busy = true
                    val fw = frame.width.toFloat(); val fh = frame.height.toFloat()
                    val now = c ?: Profiles.centered(b.width, b.height, fw, fh)
                    scope.launch { onDone(withContext(Dispatchers.Default) { jpeg(b, Profiles.source(now, b.width, b.height, fw, fh), photo) }) }
                }
            }
        }
    }
}

/** El trozo elegido, al tamaño final (como la web: 512×512 la foto, 1600×900 el fondo) */
private fun jpeg(b: Bitmap, s: IntArray, photo: Boolean): ByteArray {
    val (w, h) = if (photo) 512 to 512 else 1600 to 900
    val out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val canvas = android.graphics.Canvas(out)
    canvas.drawColor(android.graphics.Color.BLACK)   // lo transparente de un PNG
    canvas.drawBitmap(b, Rect(s[0], s[1], s[0] + s[2], s[1] + s[3]), Rect(0, 0, w, h), android.graphics.Paint(android.graphics.Paint.FILTER_BITMAP_FLAG))
    return ByteArrayOutputStream().also { out.compress(Bitmap.CompressFormat.JPEG, 88, it) }.toByteArray()
}
