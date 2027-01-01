package com.cinelocal.android.ui.components

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.outlined.BookmarkBorder
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.cinelocal.android.Nav
import com.cinelocal.android.core.LbEntry
import com.cinelocal.android.core.Lists
import com.cinelocal.android.core.Meta
import com.cinelocal.android.repo
import com.cinelocal.android.ui.fmtRuntime
import com.cinelocal.android.ui.fraction
import com.cinelocal.android.ui.isWatched
import com.cinelocal.android.ui.lbOf
import com.cinelocal.android.ui.theme.CL
import kotlinx.coroutines.launch
import java.text.DateFormat
import java.util.Date
import java.util.Locale

/**
 * Ficha de una película o serie que no está en la biblioteca (de la watchlist, de una lista, de un actor o buscada en TMDB),
 * a pantalla completa como el mockup: fondo, «No está en tu biblioteca», datos, Pedir (a Peticiones de CineLocal
 * Server o, sin servidor, por ntfy), Buscar en aMule (quien puede descargar), Watchlist y Guardar en lista, quién la ha
 * pedido, la sinopsis, dirección y reparto, y lo del mismo director que ya tienes.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun RequestSheet(
    e: LbEntry, nav: Nav,
    /** las etiquetas que le ha puesto un administrador aunque no esté (en una colección) y cómo cambiarlas */
    tags: List<String> = emptyList(), onEditTags: (() -> Unit)? = null,
    onDismiss: () -> Unit
) {
    val ctx = LocalContext.current
    val repo = ctx.repo
    val scope = rememberCoroutineScope()
    // con el servidor, aviso en el teléfono cuando se resuelva (RequestNotifier): hace falta el permiso (Android 13+)
    val notifLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { }
    fun askNotif() {
        if (Build.VERSION.SDK_INT >= 33 && repo.settings.value.server &&
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) notifLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
    }
    val settings by repo.settings.flow.collectAsStateWithLifecycle()
    val state by repo.userState.flow.collectAsStateWithLifecycle()
    val me by repo.me.collectAsStateWithLifecycle()
    val titles by repo.titles.collectAsStateWithLifecycle()
    val progress by repo.progress.flow.collectAsStateWithLifecycle()
    val lbById by repo.lbById.collectAsStateWithLifecycle()
    val requestedAt = state.requested[e.key]
    var sending by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val title = e.localTitle ?: e.film.title
    val entry = Lists.entryOf(e)
    val kind = if (e.series) "series" else "movie"
    var showLists by remember { mutableStateOf(false) }
    var recommending by remember { mutableStateOf(false) }
    val meta by produceState<Meta?>(null, e.tmdbId) { value = e.tmdbId?.let { repo.tmdbTitle(kind, it) } }
    // quién más la ha pedido (con el servidor)
    var askedBy by remember { mutableStateOf<List<String>>(emptyList()) }
    LaunchedEffect(e.tmdbId, requestedAt) {
        if (settings.server && e.tmdbId != null) askedBy = runCatching {
            repo.requestsView().items.firstOrNull { it.tmdb == e.tmdbId && it.type == kind && it.status == "pending" }?.users?.map { it.user }.orEmpty()
        }.getOrDefault(emptyList())
    }
    val close = onDismiss

    Dialog(onDismissRequest = close, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        BackHandler(onBack = close)
        Box(Modifier.fillMaxSize().background(CL.bg)) {
            Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).navigationBarsPadding().padding(bottom = 24.dp)) {
                // fondo
                Box(Modifier.fillMaxWidth().height(260.dp)) {
                    Artwork(meta?.backdrop ?: e.poster, title, null, Modifier.fillMaxSize(), placeholderSize = 12)
                    Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0f to CL.bg.copy(alpha = .45f), 0.4f to CL.bg.copy(alpha = .15f), 1f to CL.bg)))
                }
                Column(Modifier.padding(horizontal = 20.dp).padding(top = 0.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Row(
                        Modifier.background(Color.White.copy(alpha = .1f), CircleShape).padding(horizontal = 10.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        if (e.film.watchlist) LbDots(5.dp, 2.dp, Modifier.padding(end = 6.dp))
                        Text(
                            if (e.film.watchlist) "En tu watchlist · no la tienes" else "No está en tu biblioteca",
                            style = MaterialTheme.typography.labelMedium.copy(fontSize = 12.sp, fontWeight = FontWeight.SemiBold), color = Color(0xFFD4D4DE)
                        )
                    }
                    Text(title, style = MaterialTheme.typography.headlineLarge.copy(fontSize = 30.sp, fontWeight = FontWeight.ExtraBold, lineHeight = 34.sp), color = CL.text)
                    val m = meta
                    val line = buildAnnotatedString {
                        val parts = listOfNotNull(
                            (m?.year ?: e.film.year)?.toString(),
                            fmtRuntime(m?.runtime).ifEmpty { null },
                            m?.genres?.take(2)?.joinToString(", ")?.ifEmpty { null },
                            e.film.title.takeIf { it != title }
                        )
                        append(parts.joinToString(" · "))
                        m?.rating?.takeIf { it > 0 }?.let {
                            if (parts.isNotEmpty()) append(" · ")
                            withStyle(SpanStyle(color = CL.text, fontWeight = FontWeight.SemiBold)) { append("★ " + String.format(Locale.forLanguageTag("es-ES"), "%.1f", it)) }
                        }
                    }
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp), itemVerticalAlignment = Alignment.CenterVertically) {
                        Text(line, style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.5.sp), color = Color(0xFFB4B4C3))
                        if (e.tmdbId != null) com.cinelocal.android.ui.screens.AwardsButton(kind, e.tmdbId, e.film.year, nav, onLeave = close)
                    }
                    val recs = repo.social.collectAsStateWithLifecycle().value.recs.filter { it.entry.key == entry?.key }
                    if (recs.isNotEmpty()) com.cinelocal.android.ui.screens.RecommendedLine(recs)
                    LbBadge(e)
                    if (tags.isNotEmpty() || onEditTags != null) FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        tags.forEach { com.cinelocal.android.ui.screens.TagPill(it) }
                        if (onEditTags != null) com.cinelocal.android.ui.screens.AddTagPill(onEditTags)
                    }

                    // acciones
                    when {
                        !settings.server && !settings.ntfyReady -> {
                            Text("Para pedir descargas, indica en Ajustes el tema de ntfy al que estás suscrito.", style = MaterialTheme.typography.bodyMedium, color = CL.text2)
                            SecondaryButton("Configurar ntfy", Modifier.fillMaxWidth()) { close(); nav.settings() }
                        }
                        sending -> Row(Modifier.fillMaxWidth().height(44.dp), horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
                            CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp, color = CL.accent, trackColor = Color.Transparent)
                            Text("Enviando…", Modifier.padding(start = 10.dp), style = MaterialTheme.typography.bodyMedium, color = CL.text2)
                        }
                        else -> {
                            val send = {
                                error = null
                                sending = true
                                scope.launch {
                                    error = try { repo.requestDownload(e); null } catch (ex: Exception) { ex.message ?: ex.javaClass.simpleName }
                                    sending = false
                                    if (error == null) askNotif()
                                }
                                Unit
                            }
                            if (requestedAt == null) PrimaryButton("Pedir", Modifier.fillMaxWidth(), Icons.Rounded.Add, send)
                            else SecondaryButton("Volver a pedirla", Modifier.fillMaxWidth(), Icons.Rounded.Add, onClick = send)
                        }
                    }
                    // quien puede descargar con aMule la busca directamente (y se coloca sola al terminar)
                    if (me?.downloads == true && e.tmdbId != null) AccentButton("Buscar en aMule", Modifier.fillMaxWidth(), Icons.Rounded.Download) {
                        close()
                        nav.amuleSearch(e.film.title + (e.film.year?.let { " $it" } ?: ""), com.cinelocal.android.data.AdminApi.Target(e.tmdbId, kind, title, e.film.year))
                    }
                    if (entry != null) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        val inWl = Lists.watchlist(state.lists)?.let { Lists.contains(listOf(it), entry.key) } == true
                        SecondaryButton("Watchlist", Modifier.weight(1f), if (inWl) Icons.Rounded.Bookmark else Icons.Outlined.BookmarkBorder) {
                            scope.launch { runCatching { repo.listOp("toggle", id = Lists.WATCHLIST, entry = entry) } }
                        }
                        val saved = Lists.contains(state.lists.filter { it.id != Lists.WATCHLIST }, entry.key)
                        SecondaryButton(if (saved) "En tus listas" else "Guardar en lista", Modifier.weight(1f), if (saved) Icons.Rounded.Check else Icons.Rounded.Add) { showLists = true }
                    }
                    if (entry != null && settings.server && me?.social == true) SecondaryButton("Recomendar", Modifier.fillMaxWidth(), Icons.AutoMirrored.Rounded.Send) { recommending = true }
                    error?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = CL.error) }

                    // quién la ha pedido
                    val others = askedBy.filterNot { it.equals(me?.user, ignoreCase = true) }
                    val note = buildString {
                        if (requestedAt != null) append("La pediste el " + DateFormat.getDateInstance(DateFormat.MEDIUM, Locale.forLanguageTag("es-ES")).format(Date(requestedAt)) + ".")
                        if (others.isNotEmpty()) {
                            if (isNotEmpty()) append(" ")
                            append((if (requestedAt != null) "También la han pedido " else "La han pedido ") + others.joinWithY() + ".")
                        }
                        if (isNotEmpty() && me?.downloads == true) append(" «Buscar en aMule» sólo lo ven los administradores.")
                    }
                    if (note.isNotEmpty()) Row(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(Color(0x14A855F7))
                            .border(1.dp, Color(0x40A855F7), RoundedCornerShape(10.dp)).padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.Top
                    ) {
                        Icon(Icons.Outlined.Info, null, Modifier.padding(top = 1.dp).size(16.dp), tint = Color(0xFFC084FC))
                        Text(note, Modifier.padding(start = 8.dp), style = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp), color = Color(0xFFD8B4FE))
                    }

                    // sinopsis, dirección y reparto
                    m?.overview?.takeIf { it.isNotBlank() }?.let {
                        Text(it, style = MaterialTheme.typography.bodyMedium.copy(fontSize = 14.sp, lineHeight = 21.sp), color = Color(0xFFD4D4DE))
                    }
                    val directors = m?.directors?.map { it.name }?.ifEmpty { null } ?: m?.director?.split(",")?.map { it.trim() }.orEmpty()
                    if (directors.isNotEmpty() || m?.writers?.isNotEmpty() == true || m?.cast?.isNotEmpty() == true) Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        if (directors.isNotEmpty()) PeopleLine("Dirección", directors) { close(); nav.director(it) }
                        m?.writers?.takeIf { it.isNotEmpty() }?.let { ws ->
                            PeopleLine("Guion", ws.map { it.name }) { n ->
                                val w = ws.first { it.name == n }
                                close()
                                if (w.id != null && m.directors.any { it.id == w.id }) nav.director(n, w.id) else nav.writer(n, w.id)
                            }
                        }
                        m?.cast?.take(4)?.map { it.name }?.takeIf { it.isNotEmpty() }?.let { cast -> PeopleLine("Reparto", cast) { close(); nav.person(it) } }
                    }
                    e.film.url?.let { url ->
                        Row(Modifier.tapFade { nav.open(url) }, verticalAlignment = Alignment.CenterVertically) {
                            Text("Ver en Letterboxd", style = MaterialTheme.typography.labelLarge.copy(fontSize = 14.sp), color = Color(0xFFC084FC))
                            Icon(Icons.AutoMirrored.Rounded.OpenInNew, null, Modifier.padding(start = 4.dp).size(14.dp), tint = Color(0xFFC084FC))
                        }
                    }
                }
                // del mismo director en tu biblioteca
                val dir = meta?.directors?.firstOrNull()?.name ?: meta?.director?.substringBefore(",")?.trim()
                val same = remember(titles, dir) {
                    if (dir.isNullOrBlank()) emptyList() else titles.filter { t ->
                        t.meta?.directors?.any { it.name.equals(dir, true) } == true || t.meta?.director?.split(",")?.any { it.trim().equals(dir, true) } == true
                    }
                }
                if (same.isNotEmpty()) {
                    Text(
                        "Del mismo director en tu biblioteca", Modifier.padding(start = 20.dp, end = 20.dp, top = 22.dp, bottom = 10.dp),
                        style = MaterialTheme.typography.titleMedium.copy(fontSize = 17.sp, fontWeight = FontWeight.Bold), color = CL.text
                    )
                    Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        same.forEach { t ->
                            PosterCard(t, isWatched(t, progress), fraction(progress[t.item.path]?.takeIf { !it.watched }), 110.dp, lbOf(t, lbById), menu = false) { close(); nav.detail(t.id) }
                        }
                    }
                }
            }
            // volver
            Box(
                Modifier.windowInsetsPadding(WindowInsets.statusBars).padding(start = 6.dp, top = 8.dp).size(44.dp)
                    .clip(CircleShape).background(CL.bg.copy(alpha = .45f)).tapFade(onClick = close),
                contentAlignment = Alignment.Center
            ) { Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Volver", Modifier.size(22.dp), tint = Color.White) }
        }
        if (showLists && entry != null) ListSheet(entry, null) { showLists = false }
        if (recommending && entry != null) com.cinelocal.android.ui.screens.RecommendSheet(entry) { recommending = false }
    }
}

/** «a, b y c» */
private fun List<String>.joinWithY() = if (size > 1) dropLast(1).joinToString(", ") + " y " + last() else firstOrNull().orEmpty()

/** «Dirección: Christopher Nolan» con los nombres que se pueden tocar */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PeopleLine(label: String, names: List<String>, onClick: (String) -> Unit) {
    FlowRow(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text("$label: ", style = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp), color = Color(0xFF8A8A9C))
        names.forEachIndexed { i, n ->
            Text(
                n + if (i < names.lastIndex) ", " else "", Modifier.tapFade { onClick(n) },
                style = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp), color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis
            )
        }
    }
}
