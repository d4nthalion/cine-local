package com.cinelocal.android.ui.screens

import com.cinelocal.android.ui.components.tapScale
import androidx.compose.foundation.layout.offset
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.layout.layout
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.PlayArrow
import com.cinelocal.android.ui.components.PosterCard
import com.cinelocal.android.ui.components.PrimaryButton
import com.cinelocal.android.ui.components.rememberDlActions
import com.cinelocal.android.ui.fraction
import com.cinelocal.android.ui.fmtLeft
import com.cinelocal.android.ui.lbOf
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.ui.graphics.graphicsLayer
import com.cinelocal.android.ui.components.RequestSheet
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.cinelocal.android.Nav
import com.cinelocal.android.core.Progress
import com.cinelocal.android.core.Title
import com.cinelocal.android.core.videoPaths
import com.cinelocal.android.data.CineServer
import com.cinelocal.android.repo
import com.cinelocal.android.ui.components.Artwork
import com.cinelocal.android.ui.components.BackTopBar
import com.cinelocal.android.ui.components.EmptyState
import com.cinelocal.android.ui.components.MainTopBar
import com.cinelocal.android.ui.components.TextAction
import com.cinelocal.android.ui.components.TextTabs
import com.cinelocal.android.ui.components.tapRow
import com.cinelocal.android.ui.isWatched
import com.cinelocal.android.ui.theme.BrandGradientH
import com.cinelocal.android.ui.theme.CL
import kotlinx.coroutines.launch

// Colecciones (como en el escritorio y la web): las que preparan los administradores en CineLocal Server y, en su
// pestaña, las sagas de TMDB. Las crean y cambian los administradores desde el escritorio o la web.

/**
 * Una colección: de los administradores (custom, con su id de texto) o una saga de TMDB (id numérico).
 * films, en el orden de la colección (las sagas, por año).
 */
data class Coll(
    val id: String, val name: String, val description: String, val poster: String?, val backdrop: String?,
    val films: List<Title>, val custom: Boolean, val createdBy: String? = null, val createdAt: Long = 0,
    /** «Top»: un ranking, en su orden */
    val ranked: Boolean = false,
    /** los que aún no están en la biblioteca (sólo las de los administradores) y el orden de todos (ids y claves de TMDB) */
    val missing: List<CineServer.Missing> = emptyList(), val order: List<String> = emptyList()
)

/** Saga de TMDB con las películas que tienes de ella (2 o más), por año */
data class Saga(val id: Int, val name: String, val poster: String?, val films: List<Title>)

fun sagasOf(titles: List<Title>): List<Saga> =
    titles.filter { it.isMovie && it.meta?.collection != null }
        .groupBy { it.meta!!.collection!!.id }
        .filter { it.value.size >= 2 }
        .map { (id, films) ->
            val c = films.first().meta!!.collection!!
            Saga(id, sagaName(c.name), c.poster ?: films.firstNotNullOfOrNull { it.meta?.poster }, films.sortedBy { it.year ?: 0 })
        }
        .sortedWith(compareByDescending<Saga> { it.films.size }.thenBy { it.name })

/** "Terminator - Colección" -> "Terminator" (como sagaName() de app.js) */
private fun sagaName(n: String) = n.replace(Regex("\\s*[-–:]?\\s*(Colecci[oó]n|Collection|Saga)$", RegexOption.IGNORE_CASE), "")
    .replace(Regex("^(Colecci[oó]n|Saga)\\s*:?\\s*", RegexOption.IGNORE_CASE), "").ifBlank { n }

/** Las de los administradores, con los títulos que sigue habiendo en la biblioteca */
fun customCollectionsOf(colls: List<CineServer.Coll>, titles: List<Title>): List<Coll> {
    val byId = titles.associateBy { it.id }
    return colls.mapNotNull { c ->
        val films = c.items.mapNotNull { byId[it] }
        // los que faltan, si el servidor no los ha cambiado ya por el de la biblioteca
        val missing = c.missing.filter { m -> m.key in c.items && byId[m.key] == null }
        if (films.isEmpty() && missing.isEmpty()) null
        else Coll(
            c.id, c.name, c.description,
            c.poster ?: films.firstNotNullOfOrNull { it.meta?.poster } ?: missing.firstNotNullOfOrNull { it.poster },
            c.backdrop ?: films.firstNotNullOfOrNull { it.meta?.backdrop } ?: missing.firstNotNullOfOrNull { it.backdrop },
            films, custom = true, createdBy = c.createdBy, createdAt = c.createdAt, ranked = c.ranked,
            missing = missing, order = c.items.filter { it in byId || missing.any { m -> m.key == it } }
        )
    }
}

private fun Saga.asColl() = Coll(id.toString(), name, "", poster, films.firstNotNullOfOrNull { it.meta?.backdrop }, films, custom = false)

private fun filmsLabel(films: List<Title>, missing: List<CineServer.Missing> = emptyList()): String {
    val movies = films.count { it.isMovie } + missing.count { it.type == "movie" }
    val series = films.size + missing.size - movies
    return listOfNotNull(
        movies.takeIf { it > 0 }?.let { if (it == 1) "1 película" else "$it películas" },
        series.takeIf { it > 0 }?.let { if (it == 1) "1 serie" else "$it series" },
        missing.size.takeIf { it > 0 }?.let { "$it que no tienes" }
    ).joinToString(" · ")
}

/**
 * «Colecciones para ti» en Inicio (como recommendedCollections() de app.js): primero las empezadas y sin terminar; luego,
 * de las que no has empezado, las que más se parecen por géneros a lo último que has visto. Sin nada que encaje, ninguna.
 */
fun recommendedCollections(colls: List<Coll>, titles: List<Title>, progress: Map<String, Progress>): List<Pair<Coll, String?>> {
    val recent = titles.mapNotNull { t ->
        val at = videoPaths(t.item).mapNotNull { p -> progress[p]?.takeIf { it.watched || it.pos > 600 }?.at }.maxOrNull()
        at?.let { t to it }
    }.sortedByDescending { it.second }.take(20).map { it.first }
    if (recent.isEmpty()) return emptyList()
    val recentIds = recent.map { it.id }.toSet()
    val taste = HashMap<String, Int>()
    for (t in recent) for (g in t.meta?.genres.orEmpty()) taste[g] = (taste[g] ?: 0) + 1
    val top = (taste.values.maxOrNull() ?: 1).toDouble()
    val out = mutableListOf<Triple<Coll, Double, String?>>()
    for (c in colls) {
        val seen = c.films.count { isWatched(it, progress) }
        if (seen == c.films.size) continue
        if (seen > 0 || c.films.any { it.id in recentIds }) {
            val left = c.films.size - seen
            out += Triple(c, 2.0 + seen.toDouble() / c.films.size, if (left == 1) "Te falta 1" else "Te faltan $left")
            continue
        }
        val genres = c.films.flatMap { it.meta?.genres.orEmpty() }
        if (genres.isEmpty()) continue
        val score = genres.sumOf { taste[it] ?: 0 } / genres.size.toDouble() / top + if (c.custom) 0.15 else 0.0
        if (score >= 0.45) out += Triple(c, score, null)
    }
    return out.sortedByDescending { it.second }.take(10).map { it.first to it.third }
}

/** Secciones de «Listas» (la pestaña de abajo): tus listas, las colecciones y las sagas */
/** Carátula de una colección; las de los administradores llevan la etiqueta «Colección» */
@Composable
fun CollCard(c: Coll, progress: Map<String, Progress>, width: Dp?, note: String? = null, onClick: () -> Unit) {
    val seen = c.films.count { isWatched(it, progress) }
    Column((if (width != null) Modifier.width(width) else Modifier).tapRow(onClick = onClick)) {
        Box(Modifier.fillMaxWidth().aspectRatio(2f / 3f).clip(RoundedCornerShape(8.dp))) {
            Artwork(c.poster, c.name, null, Modifier.fillMaxSize())
            if (c.custom) Text(
                "COLECCIÓN", Modifier.padding(6.dp).background(BrandGradientH, RoundedCornerShape(50)).padding(horizontal = 7.dp, vertical = 2.dp),
                color = Color.White, fontSize = 9.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = 0.6.sp
            )
            if (c.films.isNotEmpty() && seen == c.films.size) Box(
                Modifier.align(Alignment.TopEnd).padding(6.dp).size(22.dp).background(CL.accent, CircleShape),
                contentAlignment = Alignment.Center
            ) { Icon(Icons.Rounded.Check, "Todo visto", Modifier.size(14.dp), tint = CL.onAccent) }
        }
        Text(c.name, Modifier.padding(top = 6.dp), style = MaterialTheme.typography.bodySmall, color = CL.text, maxLines = 2, overflow = TextOverflow.Ellipsis)
        Text(
            note ?: (filmsLabel(c.films, c.missing) + if (seen in 1 until c.films.size) " · $seen ${if (seen == 1) "vista" else "vistas"}" else ""),
            style = MaterialTheme.typography.labelMedium, color = CL.text3, maxLines = 1, overflow = TextOverflow.Ellipsis
        )
    }
}

@Composable
private fun CollGrid(list: List<Coll>, progress: Map<String, Progress>, onOpen: (Coll) -> Unit) {
    LazyVerticalGrid(
        columns = GridCells.Adaptive(104.dp),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 24.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
        modifier = Modifier.fillMaxSize()
    ) {
        items(list, key = { it.id }) { c -> CollCard(c, progress, null) { onOpen(c) } }
    }
}

@Composable
fun CollectionsScreen(nav: Nav) {
    val repo = LocalContext.current.repo
    val titles by repo.titles.collectAsStateWithLifecycle()
    val raw by repo.collections.collectAsStateWithLifecycle()
    val list = remember(raw, titles) { customCollectionsOf(raw, titles) }
    Column(Modifier.fillMaxSize()) {
        MainTopBar(nav, compactLogo = true)
        ScreenTitle("Listas", null)
        ListsSections(ListsTab.COLLECTIONS, nav)
        if (list.isEmpty()) EmptyState(
            "Sin colecciones", "Las preparan los administradores desde el escritorio o la web. Mientras tanto, mira las Sagas en Películas."
        ) else androidx.compose.foundation.lazy.LazyColumn(
            Modifier.fillMaxSize(), contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            items(list.size, key = { list[it].id }) { i -> CollWideCard(list[i]) { nav.collection(list[i].id) } }
        }
    }
}

/** Colección como el mockup: franja de 112 con el fondo, tres carátulas superpuestas a la derecha, nombre y datos */
@Composable
fun CollWideCard(c: Coll, onClick: () -> Unit) {
    val shape = RoundedCornerShape(10.dp)
    Box(Modifier.fillMaxWidth().height(112.dp).clip(shape).background(CL.bg2).tapScale(0.98f, onClick = onClick)) {
        Artwork(c.backdrop ?: c.films.firstNotNullOfOrNull { it.meta?.backdrop }, c.name, null, Modifier.fillMaxSize(), placeholderSize = 14)
        Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(0f to CL.bg.copy(alpha = .88f), 0.55f to CL.bg.copy(alpha = .55f), 1f to CL.bg.copy(alpha = .25f))))
        Box(Modifier.align(Alignment.TopEnd).padding(top = 14.dp, end = 14.dp)) {
            val posters = (c.films.mapNotNull { it.meta?.poster } + c.missing.mapNotNull { it.poster }).take(3)
            Box(Modifier.size(width = (46 + 28 * (posters.size - 1).coerceAtLeast(0)).dp, height = 69.dp)) {
                posters.forEachIndexed { i, p ->
                    Box(
                        Modifier.offset(x = (28 * i).dp).size(width = 46.dp, height = 69.dp)
                            .shadow(8.dp, RoundedCornerShape(5.dp)).clip(RoundedCornerShape(5.dp))
                    ) { Artwork(p, "", null, Modifier.fillMaxSize(), placeholderSize = 8) }
                }
            }
        }
        Column(Modifier.align(Alignment.BottomStart).padding(start = 16.dp, end = 120.dp, bottom = 14.dp)) {
            Text(c.name, style = MaterialTheme.typography.titleLarge.copy(fontSize = 17.sp, fontWeight = FontWeight.Bold), color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(
                listOf(filmsLabel(c.films, c.missing), c.description).filter { it.isNotBlank() }.joinToString(" · "), Modifier.padding(top = 2.dp),
                style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.5.sp), color = Color(0xFFD4D4DE), maxLines = 1, overflow = TextOverflow.Ellipsis
            )
        }
    }
}

@Composable
fun SagasScreen(nav: Nav) {
    val repo = LocalContext.current.repo
    val titles by repo.titles.collectAsStateWithLifecycle()
    val progress by repo.progress.flow.collectAsStateWithLifecycle()
    val sagas = remember(titles) { sagasOf(titles).map { it.asColl() } }
    Column(Modifier.fillMaxSize()) {
        MainTopBar(nav, compactLogo = true)
        ScreenTitle("Películas", null)
        MovieTabs(4, nav)
        if (sagas.isEmpty()) EmptyState("Sin sagas", "Aquí aparecen las sagas de las que tienes dos películas o más (salen de las fichas de TMDB).")
        else androidx.compose.foundation.lazy.LazyColumn(
            Modifier.fillMaxSize(), contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            items(sagas.size, key = { sagas[it].id }) { i -> CollWideCard(sagas[i]) { nav.saga(sagas[i].id.toInt()) } }
        }
    }
}

@Composable
fun SagaScreen(id: Int, nav: Nav) {
    val repo = LocalContext.current.repo
    val titles by repo.titles.collectAsStateWithLifecycle()
    val saga = remember(titles, id) { sagasOf(titles).firstOrNull { it.id == id }?.asColl() }
    if (saga == null) Column(Modifier.fillMaxSize()) {
        BackTopBar("Saga", onBack = { nav.back() })
        EmptyState("No encontrada", "Esta saga ya no tiene dos películas en la biblioteca.")
    } else CollDetail(saga, "Saga", nav)
}

/** Una colección de los administradores: su descripción y sus títulos, en su orden */
@Composable
fun CollectionScreen(id: String, nav: Nav) {
    val repo = LocalContext.current.repo
    val titles by repo.titles.collectAsStateWithLifecycle()
    val raw by repo.collections.collectAsStateWithLifecycle()
    val c = remember(raw, titles, id) { customCollectionsOf(raw, titles).firstOrNull { it.id == id } }
    if (c == null) Column(Modifier.fillMaxSize()) {
        BackTopBar("Colección", onBack = { nav.back() })
        EmptyState("No encontrada", "Esta colección se ha borrado o ya no tiene títulos en la biblioteca.")
    } else {
        // editarla: los administradores, con CineLocal Server
        val me by repo.me.collectAsStateWithLifecycle()
        CollDetail(c, if (c.ranked) "Top" else "Colección", nav, onEdit = if (me?.admin == true) ({ nav.editCollection(c.id) }) else null)
    }
}

/**
 * Ficha de una colección o saga como el mockup: fondo de 220 con volver, la etiqueta («Saga» o «Colección»), el nombre,
 * «años · N películas · Has visto K», «Seguir: …» y descargar todo al móvil, y sus títulos en tres columnas
 * («2001 · Vista», «2002 · Quedan 1 h 50 min»).
 */
@Composable
private fun CollDetail(c: Coll, kind: String, nav: Nav, onEdit: (() -> Unit)? = null) {
    val repo = LocalContext.current.repo
    val progress by repo.progress.flow.collectAsStateWithLifecycle()
    val lbById by repo.lbById.collectAsStateWithLifecycle()
    val dla = rememberDlActions()
    val me by repo.me.collectAsStateWithLifecycle()
    // por su clave: al cambiar las etiquetas llega la colección nueva y se ven ya
    var opened by remember { mutableStateOf<String?>(null) }
    var tagging by remember { mutableStateOf<String?>(null) }
    val films = c.films
    val seen = films.count { isWatched(it, progress) }
    fun started(t: Title) = if (t.isMovie) progress[t.item.path]?.let { !it.watched && it.pos > 0 } == true
        else !isWatched(t, progress) && videoPaths(t.item).any { progress[it] != null }
    val next = films.firstOrNull(::started) ?: films.firstOrNull { !isWatched(it, progress) }
    val years = films.mapNotNull { it.year }
    val meta = listOfNotNull(
        if (c.ranked) "Top ${films.size + c.missing.size}" else null,
        years.takeIf { it.isNotEmpty() }?.let { if (it.min() == it.max()) "${it.min()}" else "${it.min()}–${it.max()}" },
        filmsLabel(films, c.missing),
        if (films.isNotEmpty() && seen == films.size) (if (c.missing.isEmpty()) "Las has visto todas" else "Has visto todas las que tienes") else if (seen > 0) "Has visto $seen" else null,
        c.createdBy?.let { "por $it" }
    ).joinToString(" · ")
    LazyVerticalGrid(
        columns = GridCells.Fixed(3),
        contentPadding = PaddingValues(start = 20.dp, end = 20.dp, bottom = 24.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
        modifier = Modifier.fillMaxSize()
    ) {
        item(key = "head", span = { GridItemSpan(maxLineSpan) }) {
            Box(Modifier.bleed(20.dp)) {
                Box(Modifier.fillMaxWidth().height(220.dp)) {
                    Artwork(c.backdrop, c.name, null, Modifier.fillMaxSize(), placeholderSize = 14)
                    Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0f to CL.bg.copy(alpha = .5f), 0.45f to CL.bg.copy(alpha = .2f), 0.97f to CL.bg)))
                }
                    Box(
                        Modifier.windowInsetsPadding(WindowInsets.statusBars).padding(start = 6.dp, top = 8.dp).size(44.dp)
                            .clip(CircleShape).background(CL.bg.copy(alpha = .45f)).tapRow { nav.back() },
                        contentAlignment = Alignment.Center
                    ) { Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Volver", Modifier.size(22.dp), tint = Color.White) }
                if (onEdit != null) Box(
                    Modifier.align(Alignment.TopEnd).windowInsetsPadding(WindowInsets.statusBars).padding(end = 6.dp, top = 8.dp).size(44.dp)
                        .clip(CircleShape).background(CL.bg.copy(alpha = .45f)).tapRow(onClick = onEdit),
                    contentAlignment = Alignment.Center
                ) { Icon(Icons.Rounded.Edit, "Editar colección", Modifier.size(20.dp), tint = Color.White) }
                Column(Modifier.fillMaxWidth().padding(start = 20.dp, end = 20.dp, top = 156.dp, bottom = 6.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(
                        kind, Modifier.background(Color.White.copy(alpha = .1f), CircleShape).padding(horizontal = 10.dp, vertical = 4.dp),
                        style = MaterialTheme.typography.labelMedium.copy(fontSize = 12.sp, fontWeight = FontWeight.SemiBold), color = Color(0xFFD4D4DE)
                    )
                    Text(c.name, style = MaterialTheme.typography.headlineLarge.copy(fontSize = 30.sp, fontWeight = FontWeight.ExtraBold, lineHeight = 34.sp), color = CL.text)
                    Text(meta, style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.5.sp), color = Color(0xFFB4B4C3))
                    if (c.description.isNotBlank()) Text(c.description, style = MaterialTheme.typography.bodyMedium.copy(fontSize = 14.sp, lineHeight = 21.sp), color = Color(0xFFD4D4DE))
                    if (films.isNotEmpty()) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        val t = next ?: films.first()
                        val label = when {
                            next == null -> "Volver a ver: ${t.name}"
                            seen > 0 || started(t) -> "Seguir: ${t.name}"
                            else -> "Reproducir: ${t.name}"
                        }
                        PrimaryButton(label, Modifier.weight(1f), Icons.Rounded.PlayArrow) { nav.play(t.id, fromStart = next == null) }
                        Box(
                            Modifier.size(44.dp).clip(RoundedCornerShape(8.dp)).background(Color(0x6B6E6E82))
                                .tapScale(0.95f) { dla.startMany(films, "«${c.name}» completa") },
                            contentAlignment = Alignment.Center
                        ) { Icon(Icons.Rounded.Download, "Descargar todas al móvil", Modifier.size(22.dp), tint = Color.White) }
                    }
                }
            }
        }
        // en su orden, con los que aún no hay en su sitio («No la tienes»: tocarlos abre su ficha de TMDB para pedirlos)
        val cells: List<Any> = if (c.order.isEmpty()) films else c.order.mapNotNull { k -> films.firstOrNull { it.id == k } ?: c.missing.firstOrNull { it.key == k } }
        itemsIndexed(cells, key = { _, x -> if (x is Title) x.id else (x as CineServer.Missing).key }) { i, x ->
            if (x is CineServer.Missing) {
                com.cinelocal.android.ui.components.MissingCard(
                    com.cinelocal.android.core.LbEntry((if (x.type == "series") "tv:" else "tmdb:") + x.tmdb, com.cinelocal.android.core.LbFilm(x.title, x.year), x.tmdb, x.poster, x.title), null,
                    tags = x.tags, sub = listOfNotNull(if (c.ranked) "#${i + 1}" else null, x.year?.toString(), if (x.type == "series") "Serie" else null).joinToString(" · "),
                    entry = com.cinelocal.android.core.ListEntry(x.key, x.tmdb, null, x.type, x.title, x.year, x.poster),
                    onTags = if (me?.admin == true) ({ tagging = x.key }) else null
                ) { opened = x.key }
                return@itemsIndexed
            }
            val t = x as Title
            val p = progress[t.item.path]
            val sub = listOfNotNull(
                if (c.ranked) "#${i + 1}" else null,
                t.year?.toString(),
                when {
                    isWatched(t, progress) -> "Vista"
                    t.isMovie && p != null && p.pos > 0 && p.dur > 0 -> fmtLeft(p.dur - p.pos)
                    else -> null
                }
            ).joinToString(" · ").ifEmpty { null }
            PosterCard(
                t, isWatched(t, progress), if (t.isMovie) fraction(p?.takeIf { !it.watched }) else 0f,
                null, lbOf(t, lbById), sub = sub
            ) { nav.detail(t.id) }
        }
    }
    opened?.let { k -> c.missing.firstOrNull { it.key == k } }?.let { m ->
        val canTag = me?.admin == true
        if (m.type == "movie") RequestSheet(
            com.cinelocal.android.core.OnlineSearch.entryFor(m.tmdb, m.title, null, m.year, m.poster, lbById[m.tmdb]), nav,
            tags = m.tags, onEditTags = if (canTag) ({ tagging = m.key }) else null
        ) { opened = null }
        else SeriesRequestDialog(
            com.cinelocal.android.data.Tmdb.SearchResult(m.tmdb, m.title, null, m.year, m.poster, m.overview), false,
            tags = m.tags, onEditTags = if (canTag) ({ tagging = m.key }) else null
        ) { opened = null }
    }
    tagging?.let { k -> c.missing.firstOrNull { it.key == k } }?.let { m -> TagsDialog(m.key, m.tags) { tagging = null } }
}

/** Ocupa también el margen lateral de la cuadrícula (para el fondo de la cabecera) */
private fun Modifier.bleed(h: Dp) = layout { m, c ->
    val px = h.roundToPx()
    val p = m.measure(c.copy(minWidth = c.minWidth + 2 * px, maxWidth = c.maxWidth + 2 * px))
    layout(p.width - 2 * px, p.height) { p.place(-px, 0) }
}

/**
 * Aviso de colecciones nuevas (de otros) desde la última vez, al estilo de las novedades de Steam: la imagen, el nombre,
 * la descripción y sus carátulas, con «Ver colección» o «Ahora no». Una vez cerrado no vuelve a salir.
 */
/** Una novedad del cuadro emergente: una colección nueva o un aviso de un administrador */
data class NewsCard(
    val key: String, val at: Long, val tag: String, val title: String, val meta: String, val desc: String,
    val backdrop: String?, val films: List<Title>, val openLabel: String? = null, val open: ((Nav) -> Unit)? = null
)

/** Todas las colecciones (las de los administradores y las sagas), para abrir la de un aviso */
fun allCollectionsOf(raw: List<CineServer.Coll>, titles: List<Title>) = customCollectionsOf(raw, titles) + sagasOf(titles).map { it.asColl() }

/** «8 de diciembre» (o «8 dic» corto) de una fecha 'AAAA-MM-DD' */
fun upDay(date: String, short: Boolean = false): String = runCatching {
    java.time.LocalDate.parse(date).format(java.time.format.DateTimeFormatter.ofPattern(if (short) "d MMM" else "d 'de' MMMM", java.util.Locale("es", "ES"))).trimEnd('.')
}.getOrDefault(date)

/** «llega el 8 de diciembre (en digital en EE. UU.)», «llega en breve», «llega pronto» o, sólo con fecha de cines, «en cines el…» */
fun upWhen(date: String?, country: String?, kind: String = "digital"): String = when {
    date == null -> "llega pronto"
    kind == "cinema" -> (if (date <= java.time.LocalDate.now().toString()) "ya en cines" else "en cines el ${upDay(date)}" + if (country == "US") " (en EE. UU.)" else "") +
        "; llegará cuando salga en digital"
    date <= java.time.LocalDate.now().toString() -> "llega en breve"
    else -> "llega el ${upDay(date)}" + if (country == "US") " (en digital en EE. UU.)" else ""
}

/** El aviso de un administrador (de la campana o de los emergentes) listo para el cuadro; null si ya no hay qué enseñar */
fun newsCardOf(n: CineServer.Notif, titles: List<Title>, colls: List<Coll>): NewsCard? {
    val by = n.by?.let { " · de $it" } ?: ""
    return when (n.sub) {
        "upcoming" -> {
            if (n.arrived) {
                val t = titles.firstOrNull { it.id == n.target } ?: return null
                NewsCard(
                    "admin:${n.id}", n.at, "YA ESTÁ EN CINELOCAL", t.name, listOfNotNull(t.year?.toString(), "Película").joinToString(" · ") + by,
                    n.text.ifBlank { t.meta?.overview.orEmpty() }, n.backdrop ?: t.meta?.backdrop, listOf(t), "Ver ficha"
                ) { it.detail(t.id) }
            } else NewsCard(
                "admin:${n.id}", n.at, "PRÓXIMAMENTE EN CINELOCAL", n.title,
                listOfNotNull(n.year?.toString(), upWhen(n.date, n.country, n.dateKind)).joinToString(" · ") + by, n.text, n.backdrop, emptyList()
            )
        }
        "title" -> {
            val t = titles.firstOrNull { it.id == n.target } ?: return null
            NewsCard(
                "admin:${n.id}", n.at, "RECOMENDACIÓN", t.name, listOfNotNull(t.year?.toString(), if (t.isMovie) "Película" else "Serie").joinToString(" · ") + by,
                n.text.ifBlank { t.meta?.overview.orEmpty() }, n.backdrop ?: t.meta?.backdrop, listOf(t), "Ver ficha"
            ) { it.detail(t.id) }
        }
        "collection" -> {
            val c = colls.firstOrNull { it.id == n.target }
            val byId = titles.associateBy { it.id }
            val films = c?.films ?: n.items.mapNotNull { byId[it] }
            NewsCard(
                "admin:${n.id}", n.at, "COLECCIÓN RECOMENDADA", n.title, filmsLabel(films) + by, n.text.ifBlank { c?.description.orEmpty() },
                n.backdrop ?: c?.backdrop, films, c?.let { "Ver colección" }, c?.let { cc -> { nav: Nav -> nav.collection(cc.id) } }
            )
        }
        else -> NewsCard("admin:${n.id}", n.at, "AVISO", n.title, n.by?.let { "De $it" } ?: "", n.text, null, emptyList())
    }
}

/** Colecciones nuevas de otros y avisos emergentes de los administradores desde la última vez, una sola vez */
@Composable
fun CollectionNews(nav: Nav) {
    val repo = LocalContext.current.repo
    val titles by repo.titles.collectAsStateWithLifecycle()
    val raw by repo.collections.collectAsStateWithLifecycle()
    val news by repo.news.collectAsStateWithLifecycle()
    val seenAt by repo.collectionsSeenAt.collectAsStateWithLifecycle()
    val me by repo.me.collectAsStateWithLifecycle()
    val settings by repo.settings.flow.collectAsStateWithLifecycle()
    var closed by rememberSaveable { mutableStateOf(false) }
    if (closed || !settings.server || seenAt == 0L || me == null) return
    val fresh = remember(raw, news, titles, seenAt, me) {
        val custom = customCollectionsOf(raw, titles)
        val all = custom + sagasOf(titles).map { it.asColl() }
        val colls = custom.filter { it.createdAt > seenAt && !it.createdBy.equals(me?.user, ignoreCase = true) }.map { c ->
            NewsCard(
                "collection:${c.id}", c.createdAt, "NUEVA COLECCIÓN", c.name, filmsLabel(c.films) + (c.createdBy?.let { " · creada por $it" } ?: ""),
                c.description, c.backdrop, c.films, "Ver colección"
            ) { it.collection(c.id) }
        }
        (colls + news.filter { it.at > seenAt && !it.by.equals(me?.user, ignoreCase = true) }.mapNotNull { newsCardOf(it, titles, all) })
            .sortedByDescending { it.at }
    }
    if (fresh.isEmpty()) return
    val scope = rememberCoroutineScope()
    NewsDialog(fresh, nav) { closed = true; scope.launch { repo.collectionsSeen() } }
}

/** El cuadro de novedades, al estilo de las de Steam: una o varias, con «Anterior / Siguiente» */
@Composable
fun NewsDialog(fresh: List<NewsCard>, nav: Nav, onClose: () -> Unit) {
    var i by remember { mutableIntStateOf(0) }
    val c = fresh[i.coerceIn(0, fresh.size - 1)]
    fun close(open: Boolean) {
        onClose()
        if (open) c.open?.invoke(nav)
    }
    Dialog(onDismissRequest = { close(false) }, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Column(
            Modifier.padding(20.dp).fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(CL.bg2)
        ) {
            Box(Modifier.fillMaxWidth().height(170.dp)) {
                if (c.backdrop != null) Artwork(c.backdrop, c.title, null, Modifier.fillMaxSize())
                else Box(Modifier.fillMaxSize().background(Brush.linearGradient(listOf(CL.gradStart.copy(alpha = .55f), CL.gradEnd.copy(alpha = .35f)))))
                Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0.35f to Color.Transparent, 1f to CL.bg2)))
                Text(
                    c.tag, Modifier.padding(14.dp).background(BrandGradientH, RoundedCornerShape(50)).padding(horizontal = 10.dp, vertical = 4.dp),
                    color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = 0.8.sp
                )
                if (fresh.size > 1) Text(
                    "${i + 1} de ${fresh.size}", Modifier.align(Alignment.TopEnd).padding(14.dp).background(Color(0x99000000), RoundedCornerShape(50)).padding(horizontal = 9.dp, vertical = 3.dp),
                    color = Color.White, style = MaterialTheme.typography.labelMedium
                )
            }
            Column(Modifier.padding(horizontal = 20.dp).verticalScroll(rememberScrollState()).weight(1f, fill = false)) {
                Text(c.title, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.ExtraBold, color = CL.text)
                if (c.meta.isNotBlank()) Text(c.meta, Modifier.padding(top = 2.dp), style = MaterialTheme.typography.labelMedium, color = CL.text3)
                if (c.desc.isNotBlank()) Text(c.desc, Modifier.padding(top = 10.dp), style = MaterialTheme.typography.bodyMedium, color = CL.text2)
                if (c.films.isEmpty()) Spacer(Modifier.height(16.dp))
                else Row(Modifier.padding(vertical = 14.dp).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    for (f in c.films.take(8)) Box(Modifier.width(56.dp).aspectRatio(2f / 3f).clip(RoundedCornerShape(3.dp))) {
                        Artwork(f.meta?.poster, f.name, null, Modifier.fillMaxSize(), placeholderSize = 9)
                    }
                }
            }
            Row(Modifier.fillMaxWidth().padding(start = 8.dp, end = 12.dp, bottom = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                if (fresh.size > 1) {
                    TextAction("Anterior", if (i > 0) CL.text2 else CL.text3) { if (i > 0) i-- }
                    TextAction("Siguiente", if (i < fresh.size - 1) CL.text2 else CL.text3) { if (i < fresh.size - 1) i++ }
                }
                Spacer(Modifier.weight(1f))
                if (c.open != null) {
                    TextAction("Ahora no") { close(false) }
                    TextAction(c.openLabel ?: "Ver", CL.accentText) { close(true) }
                } else TextAction("Entendido", CL.accentText) { close(false) }
            }
        }
    }
}
