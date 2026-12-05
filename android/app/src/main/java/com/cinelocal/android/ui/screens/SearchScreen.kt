package com.cinelocal.android.ui.screens

import kotlinx.coroutines.launch
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material3.MaterialTheme
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.ui.Alignment
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import com.cinelocal.android.ui.allGenres
import com.cinelocal.android.ui.components.BarIcon
import com.cinelocal.android.ui.components.SearchField
import com.cinelocal.android.ui.theme.CL
import com.cinelocal.android.ui.theme.Display
import com.cinelocal.android.ui.theme.TNUM
import androidx.compose.material3.Text
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import com.cinelocal.android.ui.components.PillChips
import com.cinelocal.android.ui.components.SmallButton
import com.cinelocal.android.ui.components.Artwork
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.Box
import com.cinelocal.android.ui.components.tapRow
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.cinelocal.android.Nav
import com.cinelocal.android.core.Title
import com.cinelocal.android.data.Tmdb
import com.cinelocal.android.repo
import com.cinelocal.android.ui.components.EmptyState
import com.cinelocal.android.core.LbEntry
import com.cinelocal.android.core.OnlineSearch
import com.cinelocal.android.core.Progress
import com.cinelocal.android.ui.components.GridSkeleton
import com.cinelocal.android.ui.components.MissingCard
import com.cinelocal.android.ui.components.PosterCard
import com.cinelocal.android.ui.components.RequestSheet
import com.cinelocal.android.ui.fraction
import com.cinelocal.android.ui.isWatched
import com.cinelocal.android.ui.lbOf
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items as gridItems
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.ui.text.style.TextOverflow
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import androidx.compose.runtime.produceState
import kotlinx.coroutines.delay
import kotlinx.coroutines.runInterruptible

/**
 * Búsqueda por título, título original, reparto, director, género o etiqueta (sin distinguir acentos), como el mockup:
 * Todo · Películas · Series · Personas · Etiquetas, y por secciones: Personas, En tu biblioteca y No las tienes (TMDB,
 * para pedirlas).
 */
@Composable
fun SearchScreen(nav: Nav) {
    val repo = LocalContext.current.repo
    val titles by repo.titles.collectAsStateWithLifecycle()
    val progress by repo.progress.flow.collectAsStateWithLifecycle()
    var query by rememberSaveable { mutableStateOf("") }
    var filter by rememberSaveable { mutableIntStateOf(0) }
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { focus.requestFocus() }

    // El texto de búsqueda de cada título (título, original, dirección, géneros, reparto), normalizado una sola vez y
    // en segundo plano: antes se normalizaba todo con cada tecla, y con miles de títulos la pantalla se atascaba
    val index by produceState<List<Pair<Title, String>>?>(null, titles) {
        value = withContext(Dispatchers.Default) { titles.map { it to searchText(it) } }
    }
    val genres = remember(titles) { allGenres(titles) }
    val hasTags = remember(titles) { titles.any { it.item.tags.isNotEmpty() } }
    val q = Tmdb.norm(query)
    val results = remember(index, q) { if (q.isEmpty()) emptyList() else index.orEmpty().filter { it.second.contains(q) }.map { it.first } }
    val people = remember(titles, q) { if (q.length < 3) emptyList() else peopleMatching(titles, q) }
    val tagged = remember(titles, q) { if (q.isEmpty()) emptyList() else titles.filter { t -> t.item.tags.any { Tmdb.norm(it).contains(q) } } }

    Column(Modifier.fillMaxSize()) {
        Row(
            Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.statusBars).padding(start = 6.dp, end = 12.dp, top = 10.dp, bottom = 10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            BarIcon(Icons.AutoMirrored.Rounded.ArrowBack, "Volver") { nav.back() }
            SearchField(query, { query = it }, Modifier.weight(1f).padding(start = 4.dp), textModifier = Modifier.focusRequester(focus))
        }
        if (q.isEmpty()) { GenreList(genres) { query = it }; return@Column }
        val filters = listOf("Todo", "Películas", "Series", "Personas") + if (hasTags) listOf("Etiquetas") else emptyList()
        PillChips(filters, filter.coerceAtMost(filters.lastIndex), { filter = it }, Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 20.dp))
        if (index == null) { GridSkeleton(); return@Column }
        val lib = when (filter) {
            1 -> results.filter { it.isMovie }
            2 -> results.filter { !it.isMovie }
            3 -> emptyList()
            4 -> tagged
            else -> results
        }
        SearchSections(query, if (filter == 0 || filter == 3) people else emptyList(), lib, filter, titles, progress, nav)
    }
}

/** Alguien del reparto o de la dirección de tu biblioteca */
private data class PersonHit(val name: String, val photo: String?, val directing: Boolean, val count: Int)

private fun peopleMatching(titles: List<Title>, q: String): List<PersonHit> {
    data class Acc(val name: String, var photo: String?, var directing: Boolean, val ids: MutableSet<String>)
    val map = LinkedHashMap<String, Acc>()
    fun add(name: String, photo: String?, directing: Boolean, id: String) {
        if (name.isBlank() || !Tmdb.norm(name).contains(q)) return
        val a = map.getOrPut(name.lowercase()) { Acc(name, photo, directing, mutableSetOf()) }
        if (a.photo == null) a.photo = photo
        a.directing = a.directing || directing
        a.ids += id
    }
    for (t in titles) {
        val m = t.meta ?: continue
        m.directors.ifEmpty { m.director?.split(",")?.map { com.cinelocal.android.core.Person(name = it.trim()) }.orEmpty() }.forEach { add(it.name, it.photo, true, t.id) }
        m.cast.forEach { add(it.name, it.photo, false, t.id) }
    }
    return map.values.map { PersonHit(it.name, it.photo, it.directing, it.ids.size) }.sortedByDescending { it.count }.take(5)
}

@Composable
private fun Kicker(text: String) = Text(
    text, Modifier.padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 8.dp),
    style = MaterialTheme.typography.labelSmall, color = CL.text3
)

/** Con la consulta vacía: explorar por género (matches ya busca por género) */
@Composable
private fun GenreList(genres: List<Pair<String, Int>>, onPick: (String) -> Unit) {
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
        item { Kicker("EXPLORAR POR GÉNERO") }
        items(genres, key = { it.first }) { (g, n) ->
            val interaction = remember { MutableInteractionSource() }
            val pressed by interaction.collectIsPressedAsState()
            Row(
                Modifier.fillMaxWidth().height(52.dp)
                    .background(if (pressed) CL.bg3 else Color.Transparent)
                    .clickable(interaction, indication = null) { onPick(g) }
                    .padding(horizontal = 16.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    g, Modifier.weight(1f), color = if (pressed) CL.text else CL.text2, maxLines = 1,
                    style = TextStyle(fontFamily = Display, fontWeight = FontWeight.SemiBold, fontSize = 26.sp, lineHeight = 30.sp)
                )
                Text("$n", style = MaterialTheme.typography.labelMedium.copy(fontFeatureSettings = TNUM), color = CL.text4)
            }
        }
    }
}

/**
 * Todo lo que se puede buscar de un título, normalizado, un campo por línea: como la consulta normalizada no lleva
 * saltos de línea, nunca coincide a caballo entre dos campos
 */
private fun searchText(t: Title): String {
    val m = t.meta
    val fields = buildList {
        add(t.name); add(t.item.title); m?.originalTitle?.let(::add)
        m?.director?.let(::add); m?.creators?.let(::add)
        addAll(m?.genres.orEmpty()); addAll(m?.cast.orEmpty().map { it.name })
    }
    return fields.joinToString("\n") { Tmdb.norm(it) }
}

// ---------------------------------------------------------------- TMDB, cuando la biblioteca no tiene nada

/** Búsqueda en TMDB, siempre con la consulta a la que corresponde (para no pintar la respuesta de una anterior) */
private sealed interface Online {
    val q: OnlineSearch.Query
    data class Loading(override val q: OnlineSearch.Query) : Online
    data class Done(override val q: OnlineSearch.Query, val results: List<Tmdb.SearchResult>, val series: List<Tmdb.SearchResult> = emptyList()) : Online
    data class Failed(override val q: OnlineSearch.Query, val message: String) : Online
}

/** Pausa tras la última tecla antes de preguntar a TMDB */
private const val DEBOUNCE_MS = 450L

/** Personas, En tu biblioteca (en tres columnas) y No las tienes (TMDB, con «Pedir»), según el filtro */
@Composable
private fun SearchSections(
    query: String, people: List<PersonHit>, lib: List<Title>, filter: Int,
    titles: List<Title>, progress: Map<String, Progress>, nav: Nav
) {
    val repo = LocalContext.current.repo
    val settings by repo.settings.flow.collectAsStateWithLifecycle()
    val user by repo.userState.flow.collectAsStateWithLifecycle()
    val lbById by repo.lbById.collectAsStateWithLifecycle()
    var sheet by remember { mutableStateOf<LbEntry?>(null) }
    var seriesSheet by remember { mutableStateOf<Tmdb.SearchResult?>(null) }

    val key = settings.tmdbKey.trim()
    // con CineLocal Server se busca a través de él (su clave de TMDB), también series para pedirlas
    val viaServer = settings.server
    val q = OnlineSearch.parse(query)
    val online = filter in 0..2 && q != null && (key.isNotEmpty() || viaServer)
    var state by remember { mutableStateOf<Online?>(null) }
    // Cada tecla relanza el efecto, que cancela la búsqueda anterior y espera a que se deje de escribir
    LaunchedEffect(q, key, settings.metaLang, settings.region, viaServer, online) {
        if (!online || q == null) return@LaunchedEffect
        state = Online.Loading(q)
        delay(DEBOUNCE_MS)
        state = try {
            if (viaServer) {
                val movies = repo.searchServer("movie", q.text, q.year)
                val series = runCatching { repo.searchServer("series", q.text, q.year) }.getOrDefault(emptyList())
                Online.Done(q, movies.distinctBy { it.id }.take(OnlineSearch.LIMIT), series.distinctBy { it.id }.take(OnlineSearch.LIMIT / 2))
            } else {
                val found = runInterruptible(Dispatchers.IO) { Tmdb(key, settings.metaLang, settings.region).search("movie", q.text, q.year) }
                Online.Done(q, found.distinctBy { it.id }.take(OnlineSearch.LIMIT))
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Online.Failed(q, e.message ?: e.javaClass.simpleName)
        }
    }
    val current = if (online) state?.takeIf { it.q == q } ?: Online.Loading(q!!) else null
    val owned = remember(titles) { titles.filter { it.isMovie && it.meta?.tmdbId != null }.mapTo(HashSet()) { it.meta!!.tmdbId } }
    val ownedSeries = remember(titles) { titles.filter { !it.isMovie && it.meta?.tmdbId != null }.mapTo(HashSet()) { it.meta!!.tmdbId } }
    // lo de TMDB que no tienes: películas y series, según el filtro
    val missing: List<Pair<Tmdb.SearchResult, Boolean>> = (current as? Online.Done)?.let { d ->
        (if (filter != 2) d.results.filter { it.id !in owned }.map { it to false } else emptyList()) +
            (if (filter != 1) d.series.filter { it.id !in ownedSeries }.map { it to true } else emptyList())
    }.orEmpty()

    if (people.isEmpty() && lib.isEmpty() && missing.isEmpty() && current !is Online.Loading) {
        EmptyState(
            "Sin resultados",
            when {
                current is Online.Failed -> "No hay nada en tu biblioteca que coincida con «$query» y la búsqueda en TMDB ha fallado."
                filter == 3 -> "Nadie del reparto ni de la dirección de tu biblioteca se llama así."
                filter == 4 -> "Ningún título tiene una etiqueta así."
                !online && filter in 0..2 && key.isEmpty() && !viaServer -> "No hay nada en tu biblioteca que coincida con «$query». Con una API key de TMDB en Ajustes también se buscaría en TMDB para pedirlo."
                else -> "Ni en tu biblioteca ni en TMDB hay nada que coincida con «$query». Prueba con otro título, un actor o un género."
            },
            error = current is Online.Failed, detail = (current as? Online.Failed)?.message
        )
        return
    }
    LazyVerticalGrid(
        columns = GridCells.Fixed(3),
        contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 4.dp, bottom = 24.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
        modifier = Modifier.fillMaxSize()
    ) {
        if (people.isNotEmpty()) {
            item(key = "h-people", span = { GridItemSpan(maxLineSpan) }) { SectionHead("Personas") }
            people.forEach { p ->
                item(key = "p-" + p.name, span = { GridItemSpan(maxLineSpan) }) {
                    PersonRow(p) { if (p.directing) nav.director(p.name) else nav.person(p.name) }
                }
            }
        }
        if (lib.isNotEmpty()) {
            item(key = "h-lib", span = { GridItemSpan(maxLineSpan) }) { SectionHead("En tu biblioteca") }
            gridItems(lib, key = { it.id }) { t ->
                Box(Modifier.animateItem(fadeInSpec = tween(180), placementSpec = spring(stiffness = Spring.StiffnessMediumLow), fadeOutSpec = tween(120))) {
                    PosterCard(t, isWatched(t, progress), if (t.isMovie) fraction(progress[t.item.path]?.takeIf { !it.watched }) else 0f, null, lbOf(t, lbById)) { nav.detail(t.id) }
                }
            }
        }
        if (online) {
            if (missing.isNotEmpty() || current is Online.Loading) item(key = "h-miss", span = { GridItemSpan(maxLineSpan) }) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    SectionHead("No las tienes")
                    if (current is Online.Loading) CircularProgressIndicator(Modifier.padding(start = 10.dp, top = 8.dp).size(14.dp), strokeWidth = 2.dp, color = CL.accent, trackColor = Color.Transparent)
                }
            }
            missing.forEach { (r, series) ->
                item(key = (if (series) "tv" else "m") + r.id, span = { GridItemSpan(maxLineSpan) }) {
                    val k = if (series) "tv:${r.id}" else OnlineSearch.entryFor(r.id, r.title, r.originalTitle, r.year, r.poster, lbById[r.id]).key
                    val open = {
                        if (series) seriesSheet = r
                        else sheet = OnlineSearch.entryFor(r.id, r.title, r.originalTitle, r.year, r.poster, lbById[r.id])
                    }
                    MissingRow(r, series, k in user.requested, open)
                }
            }
        }
    }
    sheet?.let { RequestSheet(it, nav) { sheet = null } }
    seriesSheet?.let { r -> SeriesRequestDialog(r, "tv:${r.id}" in user.requested) { seriesSheet = null } }
}

@Composable
private fun SectionHead(text: String) = Text(
    text, Modifier.padding(top = 8.dp),
    style = MaterialTheme.typography.titleMedium.copy(fontSize = 17.sp, fontWeight = FontWeight.Bold), color = CL.text
)

/** «Christopher Nolan · Dirección · 9 en tu biblioteca» */
@Composable
private fun PersonRow(p: PersonHit, onClick: () -> Unit) {
    Row(Modifier.fillMaxWidth().tapRow(onClick = onClick).padding(vertical = 2.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(52.dp).clip(CircleShape).background(Brush.linearGradient(listOf(Color(0xFF3A3A48), Color(0xFF16161E)))), contentAlignment = Alignment.Center) {
            Text(p.name.split(' ').filter { it.isNotBlank() }.take(2).joinToString("") { it.take(1).uppercase() }, style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold), color = Color(0xFFB4B4C3))
            if (p.photo != null) Artwork(p.photo, "", null, Modifier.fillMaxSize(), placeholderSize = 8)
        }
        Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
            Text(p.name, style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold), color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(
                (if (p.directing) "Dirección" else "Reparto") + " · " + if (p.count == 1) "1 en tu biblioteca" else "${p.count} en tu biblioteca",
                style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.5.sp), color = Color(0xFF8A8A9C)
            )
        }
        Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, null, Modifier.size(20.dp), tint = Color(0xFF8A8A9C))
    }
}

/** Lo que no tienes: carátula, «2023 · Película» y Pedir (o Pedida, en verde) */
@Composable
private fun MissingRow(r: Tmdb.SearchResult, series: Boolean, requested: Boolean, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(Color(0x08FFFFFF)).tapRow(onClick = onClick).padding(8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(Modifier.width(56.dp).aspectRatio(2f / 3f).clip(RoundedCornerShape(6.dp))) { Artwork(r.poster, r.title, null, Modifier.fillMaxSize(), placeholderSize = 8) }
        Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
            Text(r.title, style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold), color = CL.text, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text(
                listOfNotNull(r.year?.toString(), if (series) "Serie" else "Película", if (requested) "Pedida" else null).joinToString(" · "),
                style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.5.sp), color = Color(0xFF8A8A9C)
            )
        }
        SmallButton(if (requested) "Pedida" else "Pedir", Modifier.height(36.dp), ghost = !requested, done = requested, onClick = onClick)
    }
}

/** Pedir una serie que no tienes (con CineLocal Server), con una nota opcional */
@Composable
internal fun SeriesRequestDialog(
    r: Tmdb.SearchResult, requested: Boolean,
    tags: List<String> = emptyList(), onEditTags: (() -> Unit)? = null,
    onDismiss: () -> Unit
) {
    val repo = LocalContext.current.repo
    val scope = rememberCoroutineScope()
    var note by remember { mutableStateOf("") }
    var sending by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    androidx.compose.material3.AlertDialog(
        onDismissRequest = onDismiss, containerColor = CL.bg4, shape = androidx.compose.foundation.shape.RoundedCornerShape(8.dp), tonalElevation = 0.dp,
        title = { Text("Pedir «${r.title}»" + (r.year?.let { " ($it)" } ?: ""), style = MaterialTheme.typography.headlineSmall, color = CL.text) },
        text = {
            Column {
                if (tags.isNotEmpty() || onEditTags != null) Row(Modifier.padding(bottom = 12.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    tags.forEach { TagPill(it) }
                    if (onEditTags != null) AddTagPill(onEditTags)
                }
                Text(
                    if (requested) "Ya la pediste: puedes volver a pedirla con otra nota." else "Llegará a Peticiones y avisará a los administradores; te avisaremos cuando esté.",
                    style = MaterialTheme.typography.bodyMedium, color = CL.text2
                )
                androidx.compose.material3.OutlinedTextField(
                    note, { note = it.take(300) }, Modifier.fillMaxWidth().padding(top = 12.dp),
                    placeholder = { Text("Nota (opcional): temporadas, idioma…") },
                    colors = androidx.compose.material3.OutlinedTextFieldDefaults.colors(focusedTextColor = CL.text, unfocusedTextColor = CL.text, focusedBorderColor = CL.accent, cursorColor = CL.accent)
                )
                error?.let { Text(it, Modifier.padding(top = 8.dp), style = MaterialTheme.typography.bodySmall, color = CL.error) }
            }
        },
        confirmButton = {
            com.cinelocal.android.ui.components.TextAction(if (sending) "Enviando…" else "Pedir", CL.accentText) {
                if (!sending) {
                    sending = true
                    scope.launch {
                        try { repo.requestSeries(r.id, r.title, r.year, r.poster, note); onDismiss() }
                        catch (e: Exception) { error = e.message ?: e.javaClass.simpleName; sending = false }
                    }
                }
            }
        },
        dismissButton = { com.cinelocal.android.ui.components.TextAction("Cancelar") { onDismiss() } }
    )
}
