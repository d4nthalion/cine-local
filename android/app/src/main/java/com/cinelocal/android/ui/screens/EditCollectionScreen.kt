package com.cinelocal.android.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DragIndicator
import androidx.compose.material.icons.rounded.Remove
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.cinelocal.android.Nav
import com.cinelocal.android.core.Title
import com.cinelocal.android.data.CineServer
import com.cinelocal.android.data.Tmdb
import com.cinelocal.android.repo
import com.cinelocal.android.ui.components.Artwork
import com.cinelocal.android.ui.components.EmptyState
import com.cinelocal.android.ui.components.SearchField
import com.cinelocal.android.ui.components.TextAction
import com.cinelocal.android.ui.components.tapFade
import com.cinelocal.android.ui.components.tapRow
import com.cinelocal.android.ui.theme.CL
import kotlinx.coroutines.launch

private val ROW = 64.dp

/** Un título del editor: de la biblioteca o, si aún no está, lo que se sabe de él por TMDB */
internal data class Pick(val key: String, val name: String, val year: Int?, val poster: String?, val backdrop: String?, val missing: Boolean, val series: Boolean)

/**
 * Editar una colección de los administradores (como el mockup): nombre, tipo (colección o top), el fondo, los títulos
 * (añadir, quitar y ordenar arrastrando del asa) y borrarla. «Guardar» manda todo junto.
 */
@Composable
fun EditCollectionScreen(id: String, nav: Nav) {
    val repo = LocalContext.current.repo
    val scope = rememberCoroutineScope()
    val raw by repo.collections.collectAsStateWithLifecycle()
    val titles by repo.titles.collectAsStateWithLifecycle()
    val c = raw.firstOrNull { it.id == id }
    if (c == null) {
        Column(Modifier.fillMaxSize().statusBarsPadding()) {
            EditBar(nav, false, false) {}
            EmptyState("No encontrada", "Esta colección se ha borrado.")
        }
        return
    }
    val byId = remember(titles) { titles.associateBy { it.id } }
    var name by remember(c.id) { mutableStateOf(c.name) }
    var ranked by remember(c.id) { mutableStateOf(c.ranked) }
    // "" = el automático (el del primer título que lo tenga)
    var backdrop by remember(c.id) { mutableStateOf(c.backdrop.orEmpty()) }
    // los que no están en la biblioteca, por su clave de TMDB («movie:603»): los de la colección y los que se añadan
    var extra by remember(c.id) { mutableStateOf(c.missing.associateBy { it.key }) }
    fun pick(k: String): Pick? = byId[k]?.let { Pick(k, it.name, it.year, it.meta?.poster, it.meta?.backdrop, false, !it.isMovie) }
        ?: extra[k]?.let { Pick(k, it.title, it.year, it.poster, it.backdrop, true, it.type == "series") }
    val start = remember(c, byId) { c.items.filter { it in byId || c.missing.any { m -> m.key == it } } }
    var items by remember(c.id) { mutableStateOf(start) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var adding by remember { mutableStateOf(false) }
    var pickingBg by remember { mutableStateOf(false) }
    var deleting by remember { mutableStateOf(false) }
    val dirty = name.trim() != c.name || ranked != c.ranked || backdrop != c.backdrop.orEmpty() || items != start
    val valid = name.isNotBlank() && items.size >= 2

    fun save() {
        if (busy || !dirty || !valid) return
        busy = true; error = null
        scope.launch {
            error = attempt {
                repo.admin {
                    updateCollection(
                        c.id, name.trim().takeIf { it != c.name }, items.takeIf { it != c.items }, null,
                        ranked.takeIf { it != c.ranked }, backdrop.takeIf { it != c.backdrop.orEmpty() },
                        extra = items.filter { byId[it] == null }.mapNotNull { extra[it] }
                    )
                }
            }
            busy = false
            if (error == null) { repo.scan(); nav.back() }
        }
    }

    Column(Modifier.fillMaxSize().statusBarsPadding()) {
        EditBar(nav, dirty && valid && !busy, busy, ::save)
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp).padding(bottom = 32.dp)) {
            FieldLabel("Nombre")
            FormField(name, { name = it.take(80) }, "Nombre de la colección")
            Spacer(Modifier.height(16.dp))
            FieldLabel("Tipo")
            Segmented(listOf("Colección", "Top (ranking)"), if (ranked) 1 else 0) { ranked = it == 1 }
            Text(
                if (ranked) "Un ranking: cada título lleva su puesto, del 1 en adelante." else "Una selección de títulos, en el orden que elijas.",
                Modifier.padding(top = 6.dp, start = 2.dp), style = MaterialTheme.typography.bodySmall, color = CL.text3
            )
            Spacer(Modifier.height(16.dp))
            FieldLabel("Fondo")
            val autoBg = items.firstNotNullOfOrNull { pick(it)?.backdrop }
            Box(Modifier.fillMaxWidth().height(110.dp).clip(RoundedCornerShape(10.dp)).background(CL.bg3)) {
                Artwork(backdrop.ifEmpty { autoBg }, name, null, Modifier.fillMaxSize(), placeholderSize = 12)
                Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(listOf(Color.Transparent, Color(0x99000000)))))
                if (backdrop.isEmpty()) Text(
                    "Automático", Modifier.align(Alignment.BottomStart).padding(10.dp),
                    style = MaterialTheme.typography.labelMedium, color = Color(0xFFD4D4DE)
                )
                Text(
                    "Cambiar", Modifier.align(Alignment.BottomEnd).padding(10.dp).clip(RoundedCornerShape(6.dp)).background(Color(0xE60A0A0F))
                        .tapFade { pickingBg = true }.padding(horizontal = 10.dp, vertical = 6.dp),
                    style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp, fontWeight = FontWeight.Bold), color = Color.White
                )
            }
            Row(Modifier.fillMaxWidth().padding(top = 20.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("Títulos · ${items.size}", Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.sp, fontWeight = FontWeight.SemiBold), color = CL.text2)
                Text(
                    "+ Añadir", Modifier.tapFade { adding = true }.padding(4.dp),
                    style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp, fontWeight = FontWeight.Bold), color = Color(0xFFC084FC)
                )
            }
            ReorderList(items, ::pick, ranked, onMove = { items = it }, onRemove = { rid -> items = items - rid })
            if (items.size < 2) Text("Una colección necesita al menos dos títulos.", Modifier.padding(top = 8.dp), style = MaterialTheme.typography.bodySmall, color = CL.error)
            error?.let { Text(it, Modifier.padding(top = 8.dp), style = MaterialTheme.typography.bodySmall, color = CL.error) }
            Text(
                "Borrar colección", Modifier.align(Alignment.CenterHorizontally).padding(top = 22.dp).tapFade { deleting = true }.padding(8.dp),
                style = MaterialTheme.typography.labelLarge.copy(fontSize = 14.sp, fontWeight = FontWeight.Bold), color = Color(0xFFF87171)
            )
        }
    }

    if (adding) AddTitlesSheet(titles, items, onAdd = { items = items + it }, onAddTmdb = { m -> extra = extra + (m.key to m); items = items + m.key }) { adding = false }
    if (pickingBg) BackdropSheet(items.mapNotNull { k -> pick(k)?.let { p -> p.backdrop?.let { p.name to it } } }, backdrop, onPick = { backdrop = it; pickingBg = false }) { pickingBg = false }
    if (deleting) AlertDialog(
        onDismissRequest = { deleting = false },
        containerColor = CL.bg2,
        title = { Text("¿Borrar «${c.name}»?", style = MaterialTheme.typography.headlineSmall, color = CL.text) },
        text = { Text("Desaparece para todos. Los títulos siguen en la biblioteca.", style = MaterialTheme.typography.bodyMedium, color = CL.text2) },
        dismissButton = { TextAction("Cancelar", CL.text2) { deleting = false } },
        confirmButton = {
            TextAction("Borrar", Color(0xFFF87171)) {
                deleting = false
                scope.launch {
                    error = attempt { repo.admin { deleteCollection(c.id) } }
                    if (error == null) { repo.scan(); nav.back(); nav.back() }
                }
            }
        }
    )
}

/** ✕, «Editar colección» y «Guardar» (blanco) */
@Composable
private fun EditBar(nav: Nav, canSave: Boolean, busy: Boolean, onSave: () -> Unit) {
    Row(Modifier.fillMaxWidth().height(60.dp).padding(start = 6.dp, end = 16.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(44.dp).tapFade { nav.back() }, contentAlignment = Alignment.Center) {
            Icon(Icons.Rounded.Close, "Cerrar", Modifier.size(24.dp), tint = CL.text)
        }
        Text("Editar colección", Modifier.weight(1f).padding(start = 6.dp), style = MaterialTheme.typography.titleLarge.copy(fontSize = 20.sp, fontWeight = FontWeight.Bold), color = CL.text)
        Box(
            Modifier.height(36.dp).clip(RoundedCornerShape(8.dp)).background(if (canSave) Color.White else Color(0x33FFFFFF))
                .tapFade(enabled = canSave, onClick = onSave).padding(horizontal = 14.dp),
            contentAlignment = Alignment.Center
        ) {
            Text(if (busy) "Guardando…" else "Guardar", style = MaterialTheme.typography.labelLarge.copy(fontSize = 14.sp, fontWeight = FontWeight.Bold), color = if (canSave) Color(0xFF0A0A0F) else CL.text3)
        }
    }
}

/**
 * Las filas con su asa: al arrastrar, la fila sigue al dedo y las demás se apartan; el orden nuevo se aplica al soltar
 * (cambiar la lista a mitad del gesto lo cortaría)
 */
@Composable
internal fun ReorderList(items: List<String>, pick: (String) -> Pick?, ranked: Boolean, onMove: (List<String>) -> Unit, onRemove: (String) -> Unit) {
    val step = with(LocalDensity.current) { (ROW + 1.dp).toPx() }
    var dragging by remember { mutableStateOf<String?>(null) }
    var offset by remember { mutableFloatStateOf(0f) }
    val current by androidx.compose.runtime.rememberUpdatedState(items)
    val move by androidx.compose.runtime.rememberUpdatedState(onMove)
    val from = dragging?.let { items.indexOf(it) } ?: -1
    val to = if (from < 0) -1 else (from + kotlin.math.round(offset / step).toInt()).coerceIn(0, items.lastIndex)
    Column {
        items.forEachIndexed { i, rid ->
            val t = pick(rid)
            if (t != null) key(rid) {
                val on = dragging == rid
                // las demás se apartan para dejarle sitio
                val shift = when {
                    on || from < 0 -> 0f
                    i in (from + 1)..to -> -step
                    i in to until from -> step
                    else -> 0f
                }
                val anim by androidx.compose.animation.core.animateFloatAsState(shift, label = "shift")
                Column(
                    Modifier.fillMaxWidth().zIndex(if (on) 1f else 0f)
                        .graphicsLayer { translationY = if (on) offset else anim }
                        .background(if (on) CL.bg2 else Color.Transparent, RoundedCornerShape(8.dp))
                ) {
                    Row(Modifier.fillMaxWidth().height(ROW), verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            Icons.Rounded.DragIndicator, "Arrastrar para ordenar",
                            Modifier.size(40.dp).padding(8.dp).pointerInput(rid) {
                                fun end(apply: Boolean) {
                                    val list = current
                                    val f = list.indexOf(rid)
                                    val dest = (f + kotlin.math.round(offset / step).toInt()).coerceIn(0, list.lastIndex)
                                    if (apply && f >= 0 && dest != f) move(list.toMutableList().apply { add(dest, removeAt(f)) })
                                    dragging = null; offset = 0f
                                }
                                detectDragGestures(
                                    onDragStart = { dragging = rid; offset = 0f },
                                    onDragEnd = { end(true) },
                                    onDragCancel = { end(false) }
                                ) { change, d -> change.consume(); offset += d.y }
                            },
                            tint = CL.text4
                        )
                        if (ranked) Text(
                            "${(if (on) to else if (from >= 0 && shift != 0f) i + (if (shift < 0) -1 else 1) else i) + 1}", Modifier.width(22.dp),
                            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.ExtraBold), color = Color(0xFFC084FC)
                        )
                        Box(Modifier.size(width = 34.dp, height = 51.dp).clip(RoundedCornerShape(4.dp)).background(CL.bg3)) {
                            Artwork(t.poster, t.name, null, Modifier.fillMaxSize(), placeholderSize = 8)
                        }
                        Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                            Text(t.name, style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Bold), color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            val sub = listOfNotNull(t.year?.toString(), if (t.missing) "No la tienes" else null).joinToString(" · ")
                            if (sub.isNotEmpty()) Text(sub, style = MaterialTheme.typography.bodySmall, color = if (t.missing) Color(0xFFC084FC) else CL.text3)
                        }
                        Box(Modifier.size(40.dp).tapFade { onRemove(rid) }, contentAlignment = Alignment.Center) {
                            Icon(Icons.Rounded.Remove, "Quitar ${t.name}", Modifier.size(20.dp), tint = CL.text2)
                        }
                    }
                    Box(Modifier.fillMaxWidth().height(1.dp).background(if (i < items.lastIndex && !on) Color(0x0DFFFFFF) else Color.Transparent))
                }
            }
        }
    }
}

/**
 * Añadir títulos: buscar en la biblioteca y, debajo, en TMDB lo que no tienes (sale como «No la tienes» hasta que llegue).
 * Cada uno se añade al tocarlo (la hoja sigue abierta para añadir más).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun AddTitlesSheet(
    titles: List<Title>, inList: List<String>, onAdd: (String) -> Unit, onAddTmdb: (CineServer.Missing) -> Unit, onDismiss: () -> Unit
) {
    val repo = LocalContext.current.repo
    var q by remember { mutableStateOf("") }
    val shown = remember(q, titles, inList) {
        val n = Tmdb.norm(q)
        titles.filter { it.id !in inList && (n.isEmpty() || Tmdb.norm(it.name).contains(n)) }.sortedBy { it.name }.take(60)
    }
    val owned = remember(titles) { titles.mapNotNull { t -> t.meta?.tmdbId?.let { (if (t.isMovie) "movie:" else "series:") + it } }.toSet() }
    // en TMDB (películas y series, con la clave del servidor), al dejar de escribir
    var online by remember { mutableStateOf<List<CineServer.Missing>>(emptyList()) }
    var searching by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(q) {
        online = emptyList(); failed = null
        val query = q.trim()
        if (query.length < 2) { searching = false; return@LaunchedEffect }
        searching = true
        kotlinx.coroutines.delay(400)
        val found = mutableListOf<Pair<CineServer.Missing, Int>>()
        for (type in listOf("movie", "series")) {
            runCatching { repo.searchServer(type, query, null) }
                .onSuccess { list -> list.forEach { r -> found += CineServer.Missing("$type:${r.id}", type, r.id, r.title, r.year, r.poster, r.backdrop, r.overview.orEmpty().take(600)) to r.votes } }
                .onFailure { failed = it.message }
        }
        online = found.sortedByDescending { it.second }.map { it.first }
        searching = false
    }
    val tmdb = online.filter { it.key !in owned && it.key !in inList }.take(30)
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = Color(0xFF15151E), scrimColor = CL.veil(0.6f),
        shape = RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp), tonalElevation = 0.dp,
        dragHandle = { Box(Modifier.padding(top = 10.dp, bottom = 8.dp).size(40.dp, 4.dp).clip(RoundedCornerShape(2.dp)).background(Color(0x33FFFFFF))) }
    ) {
        Column(Modifier.fillMaxWidth().navigationBarsPadding().padding(bottom = 8.dp)) {
            Text("Añadir títulos", Modifier.padding(horizontal = 20.dp), style = MaterialTheme.typography.titleLarge, color = CL.text)
            SearchField(q, { q = it }, Modifier.padding(horizontal = 16.dp, vertical = 10.dp).fillMaxWidth(), placeholder = "Buscar en la biblioteca y en TMDB")
            LazyColumn(Modifier.heightIn(max = 460.dp)) {
                items(shown, key = { it.id }) { t ->
                    AddRow(t.meta?.poster, t.name, listOfNotNull(t.year?.toString(), if (t.isMovie) "Película" else "Serie").joinToString(" · ")) { onAdd(t.id) }
                }
                if (q.trim().length >= 2) {
                    item(key = "h-tmdb") {
                        Row(Modifier.fillMaxWidth().padding(start = 20.dp, end = 20.dp, top = 14.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text("En TMDB · no las tienes", Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.sp, fontWeight = FontWeight.SemiBold), color = CL.text2)
                            if (searching) androidx.compose.material3.CircularProgressIndicator(Modifier.size(14.dp), strokeWidth = 2.dp, color = CL.accent, trackColor = Color.Transparent)
                        }
                    }
                    if (!searching && tmdb.isEmpty()) item(key = "none") {
                        Text(failed ?: "Nada más en TMDB con ese nombre.", Modifier.padding(horizontal = 20.dp, vertical = 6.dp), style = MaterialTheme.typography.bodySmall, color = CL.text3)
                    }
                    items(tmdb, key = { it.key }) { m ->
                        AddRow(m.poster, m.title, listOfNotNull(m.year?.toString(), if (m.type == "movie") "Película" else "Serie", "No la tienes").joinToString(" · ")) { onAddTmdb(m) }
                    }
                }
            }
        }
    }
}

@Composable
internal fun AddRow(poster: String?, name: String, sub: String, onClick: () -> Unit) {
    Row(Modifier.fillMaxWidth().tapRow(onClick = onClick).padding(horizontal = 20.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(width = 34.dp, height = 51.dp).clip(RoundedCornerShape(4.dp)).background(CL.bg3)) {
            Artwork(poster, name, null, Modifier.fillMaxSize(), placeholderSize = 8)
        }
        Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
            Text(name, style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold), color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(sub, style = MaterialTheme.typography.bodySmall, color = CL.text3)
        }
        Icon(Icons.Rounded.Add, "Añadir", Modifier.size(22.dp), tint = Color(0xFFC084FC))
    }
}

/** El fondo: el automático o el de uno de sus títulos */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun BackdropSheet(
    all: List<Pair<String, String>>, current: String, onPick: (String) -> Unit,
    auto: String = "Automático: el del primer título que lo tenga", onUpload: (() -> Unit)? = null, onDismiss: () -> Unit
) {
    val opts = all.distinctBy { it.second }
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = Color(0xFF15151E), scrimColor = CL.veil(0.6f),
        shape = RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp), tonalElevation = 0.dp,
        dragHandle = { Box(Modifier.padding(top = 10.dp, bottom = 8.dp).size(40.dp, 4.dp).clip(RoundedCornerShape(2.dp)).background(Color(0x33FFFFFF))) }
    ) {
        Column(Modifier.fillMaxWidth().navigationBarsPadding().padding(bottom = 16.dp)) {
            Text("Fondo", Modifier.padding(horizontal = 20.dp), style = MaterialTheme.typography.titleLarge, color = CL.text)
            Text(
                auto, Modifier.padding(horizontal = 20.dp, vertical = 10.dp).tapFade { onPick("") },
                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = if (current.isEmpty()) FontWeight.Bold else FontWeight.Normal),
                color = if (current.isEmpty()) Color(0xFFC084FC) else CL.text
            )
            if (onUpload != null) Text(
                "Elegir una imagen del móvil…", Modifier.padding(start = 20.dp, end = 20.dp, bottom = 12.dp).tapFade(onClick = onUpload),
                style = MaterialTheme.typography.bodyMedium, color = CL.text
            )
            Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                opts.forEach { (n, url) ->
                    val on = url == current
                    Column(Modifier.width(200.dp).tapFade { onPick(url) }) {
                        Box(
                            Modifier.fillMaxWidth().height(112.dp).clip(RoundedCornerShape(8.dp)).background(CL.bg3)
                                .border(if (on) 2.dp else 0.dp, if (on) Color(0xFFA855F7) else Color.Transparent, RoundedCornerShape(8.dp))
                        ) { Artwork(url, n, null, Modifier.fillMaxSize(), placeholderSize = 10) }
                        Text(n, Modifier.padding(top = 4.dp), style = MaterialTheme.typography.bodySmall, color = CL.text2, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
        }
    }
}
