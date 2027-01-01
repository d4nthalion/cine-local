package com.cinelocal.android.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Label
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.automirrored.rounded.PlaylistAdd
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.EditNote
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.BookmarkBorder
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Replay
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.StarBorder
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.cinelocal.android.Nav
import com.cinelocal.android.core.ListEntry
import com.cinelocal.android.core.Lists
import com.cinelocal.android.core.Rating
import com.cinelocal.android.core.Title
import com.cinelocal.android.data.CardImage
import com.cinelocal.android.repo
import com.cinelocal.android.ui.SeriesMode
import com.cinelocal.android.ui.components.Artwork
import com.cinelocal.android.ui.components.CardTarget
import com.cinelocal.android.ui.components.ListSheet
import com.cinelocal.android.ui.components.LocalCardMenu
import com.cinelocal.android.ui.components.TextAction
import com.cinelocal.android.ui.isWatched
import com.cinelocal.android.ui.lbOf
import com.cinelocal.android.ui.seriesState
import com.cinelocal.android.ui.theme.CL
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

/** Lo que se abre desde el menú al elegir una opción que necesita su propio cuadro */
private sealed interface CardNext {
    data class PickList(val entry: ListEntry, val itemId: String?) : CardNext
    data class Rate(val t: Title) : CardNext
    data class Fix(val t: Title) : CardNext
    data class Tags(val t: Title) : CardNext
    data class Recommend(val entry: ListEntry) : CardNext
}

/**
 * El menú de una carátula (el del botón derecho de la web): aquí, manteniéndola pulsada en cualquier pantalla de
 * [content]. Lo piden las tarjetas con [LocalCardMenu].
 */
@Composable
fun CardMenuHost(nav: Nav, content: @Composable () -> Unit) {
    var target by remember { mutableStateOf<CardTarget?>(null) }
    var next by remember { mutableStateOf<CardNext?>(null) }
    // el menú se cierra antes de que acabe lo que ha pedido: su trabajo va con la app, no con él
    val scope = rememberCoroutineScope()
    val open: (CardTarget) -> Unit = remember { { target = it } }
    CompositionLocalProvider(LocalCardMenu provides open, content = content)
    target?.let { c ->
        val close = { target = null }
        when (c) {
            is CardTarget.Owned -> OwnedMenu(c, nav, scope, close) { target = null; next = it }
            is CardTarget.Missing -> MissingMenu(c, nav, scope, close) { target = null; next = it }
        }
    }
    val done = { next = null }
    when (val n = next) {
        null -> {}
        is CardNext.PickList -> ListSheet(n.entry, n.itemId, done)
        is CardNext.Rate -> RatingDialog(n.t, done)
        is CardNext.Fix -> IdentifyDialog(n.t, done)
        is CardNext.Tags -> TagsDialog(n.t.id, n.t.item.tags, done)
        is CardNext.Recommend -> RecommendSheet(n.entry, done)
    }
}

@Composable
private fun OwnedMenu(c: CardTarget.Owned, nav: Nav, scope: CoroutineScope, close: () -> Unit, go: (CardNext) -> Unit) {
    val repo = LocalContext.current.repo
    val t = c.title
    val progress by repo.progress.flow.collectAsStateWithLifecycle()
    val user by repo.userState.flow.collectAsStateWithLifecycle()
    val me by repo.me.collectAsStateWithLifecycle()
    val ratings by repo.ratings.collectAsStateWithLifecycle()
    val server = repo.settings.flow.collectAsStateWithLifecycle().value.server
    val seen = isWatched(t, progress)
    val inWl = repo.inWatchlist(t, user.lists)
    val firstPath = if (t.isMovie) t.item.path else t.item.episodes.firstOrNull()?.path.orEmpty()
    val canFix = !server || me?.admin == true || me?.mod.orEmpty().any { firstPath.startsWith(it.trimEnd('/') + "/") }
    fun act(block: () -> Unit) = { close(); block() }

    val groups = listOf(
        buildList {
            if (t.isMovie) {
                val p = progress[t.item.path]
                val resume = p != null && !p.watched && p.pos > 30
                add(SheetAction(Icons.Rounded.PlayArrow, if (resume) "Continuar" else "Reproducir", onClick = act { nav.play(t.id) }))
                if (resume) add(SheetAction(Icons.Rounded.Replay, "Desde el principio", onClick = act { nav.play(t.id, fromStart = true) }))
            } else if (t.item.episodes.isNotEmpty()) {
                val st = seriesState(t, progress)
                val go = st.mode == SeriesMode.RESUME || st.mode == SeriesMode.NEXT
                add(SheetAction(Icons.Rounded.PlayArrow, (if (go) "Continuar " else "Reproducir ") + st.ep.label, onClick = act { nav.play(t.id, st.ep.id, fromStart = st.mode == SeriesMode.DONE) }))
            }
            add(SheetAction(Icons.Outlined.Info, "Ver ficha", onClick = act { nav.detail(t.id) }))
        },
        buildList {
            val paths = if (t.isMovie) listOf(t.item.path) else t.item.episodes.map { it.path }
            val what = if (t.isMovie) (if (seen) "Marcar como no vista" else "Marcar como vista")
                else if (seen) "Marcar toda la serie como no vista" else "Marcar toda la serie como vista"
            if (paths.isNotEmpty()) add(SheetAction(if (seen) Icons.Rounded.Replay else Icons.Rounded.Visibility, what, onClick = act { repo.markWatched(paths, !seen) }))
            if (server) add(SheetAction(
                Icons.Rounded.StarBorder, "Puntuar…", ratings.all[Lists.entryOf(t).key]?.let { "Tu nota: " + it.show(ratings.scale) }
            ) { go(CardNext.Rate(t)) })
            add(SheetAction(if (inWl) Icons.Rounded.Bookmark else Icons.Rounded.BookmarkBorder, if (inWl) "Quitar de la Watchlist" else "Añadir a la Watchlist", onClick = act { repo.toggleWatchlist(t) }))
            add(SheetAction(Icons.AutoMirrored.Rounded.PlaylistAdd, "Guardar en una lista…") { go(CardNext.PickList(Lists.entryOf(t), t.id)) })
            c.note?.let { n -> add(SheetAction(Icons.Rounded.EditNote, if (n.text == null) "Añadir una nota…" else "Cambiar la nota…", n.text, onClick = act(n.edit))) }
            if (server && me?.social == true) add(SheetAction(Icons.AutoMirrored.Rounded.Send, "Recomendar…") { go(CardNext.Recommend(Lists.entryOf(t))) })
        },
        buildList {
            if (c.fromContinue) add(SheetAction(Icons.Rounded.Close, "Quitar de Continuar viendo", onClick = act { repo.hideContinue(t) }))
            if (Lists.isHidden(t, user.hidden)) add(SheetAction(Icons.Rounded.Visibility, "Volver a mostrar", "En Inicio y en " + kindOf(t), onClick = act { repo.hideTitle(t, undo = true) }))
            else add(SheetAction(Icons.Rounded.VisibilityOff, "Ocultar de Inicio y " + kindOf(t), "Sólo para ti; sigue en Buscar, en tus listas y en las colecciones", onClick = act { repo.hideTitle(t) }))
        },
        imageActions(c.image ?: t.meta?.poster, t.name + (t.year?.let { " ($it)" } ?: ""), nav, scope, close),
        buildList {
            if (canFix) {
                if (server) add(SheetAction(SheetIcons.poster, "Cambiar carátula", onClick = act { nav.posters(t.id) }))
                add(SheetAction(SheetIcons.fix, "Corregir emparejamiento") { go(CardNext.Fix(t)) })
            }
            if (server && canFix) add(SheetAction(Icons.AutoMirrored.Rounded.Label, "Etiquetas") { go(CardNext.Tags(t)) })
        }
    )
    val sub = listOfNotNull(t.year?.toString(), if (t.isMovie) "Película" else "Serie", if (seen) "Vista" else null).joinToString(" · ")
    CardSheet(t.meta?.poster, t.name, sub, groups, close)
}

private fun kindOf(t: Title) = if (t.isMovie) "Películas" else "Series"

/** Lo que no está en la biblioteca: lo que sabe su tarjeta */
@Composable
private fun MissingMenu(c: CardTarget.Missing, nav: Nav, scope: CoroutineScope, close: () -> Unit, go: (CardNext) -> Unit) {
    val repo = LocalContext.current.repo
    val user by repo.userState.flow.collectAsStateWithLifecycle()
    val settings by repo.settings.flow.collectAsStateWithLifecycle()
    val me by repo.me.collectAsStateWithLifecycle()
    val name = c.lb.localTitle ?: c.lb.film.title
    val entry = c.entry
    val inWl = entry != null && Lists.watchlist(user.lists)?.let { Lists.contains(listOf(it), entry.key) } == true
    val movie = entry == null || entry.type == "movie"
    fun act(block: () -> Unit) = { close(); block() }
    val groups = listOf(
        buildList {
            add(SheetAction(Icons.Outlined.Info, "Ver ficha", onClick = act(c.onOpen)))
            if (c.lb.key !in user.requested && (if (settings.server) c.lb.tmdbId != null else movie && settings.ntfyReady))
                add(SheetAction(Icons.Rounded.Add, "Pedir", onClick = act {
                    scope.launch { repo.say(attempt { repo.requestDownload(c.lb) }?.let { "No se ha podido pedir: $it" } ?: "«$name» pedida") }
                }))
        },
        buildList {
            if (entry != null) {
                add(SheetAction(if (inWl) Icons.Rounded.Bookmark else Icons.Rounded.BookmarkBorder, if (inWl) "Quitar de la Watchlist" else "Añadir a la Watchlist", onClick = act {
                    scope.launch { attempt { repo.listOp("toggle", id = Lists.WATCHLIST, entry = entry) }?.let { repo.say(it) } }
                }))
                add(SheetAction(Icons.AutoMirrored.Rounded.PlaylistAdd, "Guardar en una lista…") { go(CardNext.PickList(entry, null)) })
                c.note?.let { n -> add(SheetAction(Icons.Rounded.EditNote, if (n.text == null) "Añadir una nota…" else "Cambiar la nota…", n.text, onClick = act(n.edit))) }
                if (settings.server && me?.social == true) add(SheetAction(Icons.AutoMirrored.Rounded.Send, "Recomendar…") { go(CardNext.Recommend(entry)) })
            }
        },
        imageActions(c.lb.poster, name + (c.lb.film.year?.let { " ($it)" } ?: ""), nav, scope, close),
        c.onTags?.let { f -> listOf(SheetAction(Icons.AutoMirrored.Rounded.Label, "Etiquetas", onClick = act(f))) }.orEmpty()
    )
    CardSheet(c.lb.poster, name, listOfNotNull(c.lb.film.year?.toString(), "No está en tu biblioteca").joinToString(" · "), groups, close)
}

@Composable
private fun imageActions(url: String?, name: String, nav: Nav, scope: CoroutineScope, close: () -> Unit): List<SheetAction> {
    val ctx = LocalContext.current
    val repo = ctx.repo
    if (url == null) return emptyList()
    fun run(done: String?, block: suspend () -> Unit) {
        close()
        scope.launch { val e = attempt { block() }; repo.say(if (e != null) "No se ha podido: $e" else done) }
    }
    return listOf(
        // desde Android 13 ya avisa el sistema, con la imagen
        SheetAction(Icons.Rounded.ContentCopy, "Copiar imagen") { run("Imagen copiada".takeIf { android.os.Build.VERSION.SDK_INT < 33 }) { CardImage.copy(ctx, url, name) } },
        SheetAction(Icons.Rounded.Share, "Compartir o guardar imagen…") { run(null) { CardImage.share(ctx, url, name) } },
        SheetAction(Icons.AutoMirrored.Rounded.OpenInNew, "Abrir imagen en el navegador") { run(null) { nav.open(CardImage.full(url)) } }
    )
}

/** La hoja: la carátula, el nombre y las acciones por grupos */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun CardSheet(poster: String?, name: String, sub: String, groups: List<List<SheetAction>>, onDismiss: () -> Unit) {
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = Color(0xFF15151E),
        scrimColor = CL.veil(0.6f),
        shape = RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp),
        tonalElevation = 0.dp,
        dragHandle = { Box(Modifier.padding(top = 10.dp, bottom = 8.dp).size(40.dp, 4.dp).clip(RoundedCornerShape(2.dp)).background(Color(0x33FFFFFF))) }
    ) {
        Column(Modifier.fillMaxWidth().navigationBarsPadding().padding(bottom = 10.dp).verticalScroll(rememberScrollState())) {
            Row(Modifier.padding(horizontal = 20.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(width = 40.dp, height = 60.dp).clip(RoundedCornerShape(5.dp)).background(CL.bg3)) {
                    Artwork(poster, name, null, Modifier.fillMaxSize(), placeholderSize = 9)
                }
                Column(Modifier.padding(start = 12.dp).weight(1f)) {
                    Text(name, style = MaterialTheme.typography.titleMedium.copy(fontSize = 16.sp, fontWeight = FontWeight.Bold), color = CL.text, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    Text(sub, Modifier.padding(top = 2.dp), style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.5.sp), color = CL.text3)
                }
            }
            groups.filter { it.isNotEmpty() }.forEach { g ->
                SheetDivider()
                g.forEach { SheetActionRow(it) }
            }
        }
    }
}

/**
 * Puntuar: en la escala que use cada uno (o en la que ya tenga la nota): estrellas, 0 a 100 o, con la detallada, la nota
 * personal (los aspectos se ponen en la web o el escritorio y aquí se conservan).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RatingDialog(t: Title, onDismiss: () -> Unit) {
    val repo = LocalContext.current.repo
    val scope = rememberCoroutineScope()
    val ratings by repo.ratings.collectAsStateWithLifecycle()
    val lbById by repo.lbById.collectAsStateWithLifecycle()
    val own = remember { ratings.all[Lists.entryOf(t).key] }
    val mode = own?.mode ?: ratings.scale
    val lb = lbOf(t, lbById)?.film?.rating
    // de partida: su nota, la de Letterboxd o una intermedia
    val start = own?.v ?: lb?.let { it * 20 } ?: 70.0
    var value by remember {
        mutableFloatStateOf(when (mode) {
            "score" -> start.toFloat()
            "detail" -> (own?.personal ?: (start / 10)).toFloat()
            else -> (start / 20).toFloat().coerceAtLeast(.5f)
        })
    }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val clean = (if (mode == "score") value.roundToInt().toDouble() else (value * 2).roundToInt() / 2.0)
    val now = Rating.of(mode, clean, own?.aspects.orEmpty())
    fun save(r: Rating?) {
        if (busy) return
        busy = true
        scope.launch { error = attempt { repo.rate(t, r) }; busy = false; if (error == null) onDismiss() }
    }
    AlertDialog(
        onDismissRequest = onDismiss, containerColor = CL.bg3, shape = RoundedCornerShape(12.dp),
        title = {
            Column {
                Text(if (own != null) "Cambiar tu nota" else "Puntuar", style = MaterialTheme.typography.headlineSmall, color = CL.text)
                Text(t.name + (t.year?.let { " ($it)" } ?: ""), Modifier.padding(top = 2.dp), style = MaterialTheme.typography.bodyMedium, color = CL.text2, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        },
        text = {
            Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    if (mode == "detail") String.format(java.util.Locale("es", "ES"), "%.1f", clean) else now.show(mode),
                    style = MaterialTheme.typography.displaySmall.copy(fontSize = 34.sp), color = if (mode == "stars") Color(0xFFFBBF24) else CL.text, maxLines = 1
                )
                val range = if (mode == "score") 0f..100f else if (mode == "detail") 0f..10f else .5f..5f
                Slider(
                    value, { value = it }, valueRange = range, steps = if (mode == "score") 0 else if (mode == "detail") 19 else 8,
                    colors = SliderDefaults.colors(thumbColor = Color.White, activeTrackColor = CL.accent, inactiveTrackColor = CL.lineStrong, activeTickColor = Color.Transparent, inactiveTickColor = Color.Transparent)
                )
                if (mode == "detail") Text(
                    "Tu nota personal" + if (own?.aspects.isNullOrEmpty()) "" else ". Con los aspectos que ya pusiste: ${now.show("detail")}",
                    style = MaterialTheme.typography.bodySmall, color = CL.text3
                )
                if (own == null && lb != null) Text("En Letterboxd le diste " + com.cinelocal.android.core.Letterboxd.stars(lb), style = MaterialTheme.typography.bodySmall, color = CL.text3)
                error?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = CL.error) }
            }
        },
        confirmButton = { TextAction(if (busy) "Guardando…" else "Guardar", CL.accentText) { save(now) } },
        dismissButton = {
            Row {
                if (own != null) TextAction("Quitar nota", CL.error) { save(null) }
                TextAction("Cancelar", onClick = onDismiss)
            }
        }
    )
}
