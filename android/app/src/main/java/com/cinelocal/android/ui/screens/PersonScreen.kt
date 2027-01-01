package com.cinelocal.android.ui.screens

import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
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
import com.cinelocal.android.core.LbEntry
import com.cinelocal.android.core.LbFilm
import com.cinelocal.android.core.Title
import com.cinelocal.android.data.CineServer
import com.cinelocal.android.repo
import com.cinelocal.android.ui.components.Artwork
import com.cinelocal.android.ui.components.BackTopBar
import com.cinelocal.android.ui.components.MissingCard
import com.cinelocal.android.ui.components.PillChips
import com.cinelocal.android.ui.components.PosterCard
import com.cinelocal.android.ui.components.RequestSheet
import com.cinelocal.android.ui.components.TextTabs
import com.cinelocal.android.ui.components.tapFade
import com.cinelocal.android.ui.fraction
import com.cinelocal.android.ui.isWatched
import com.cinelocal.android.ui.lbOf
import com.cinelocal.android.ui.theme.CL
import com.cinelocal.android.ui.theme.TNUM

/** Una entrada de la filmografía: lo que dice TMDB ([credit]) y, si la tienes, el título de la biblioteca ([owned]) */
private data class FilmoEntry(val key: String, val credit: CineServer.Credit?, val owned: Title?) {
    val year get() = credit?.year ?: owned?.year
    val title get() = owned?.name ?: credit?.title.orEmpty()
}

private fun norm(s: String) = java.text.Normalizer.normalize(s.lowercase(), java.text.Normalizer.Form.NFD).replace(Regex("\\p{M}+"), "").trim()

private val ROLES = listOf("director", "actor", "writer")

/**
 * Página de una persona, como la de la web: foto, cuántas tienes, sus premios y su biografía; debajo, si hace más de una
 * cosa, las pestañas Director, Actor y Guionista ([role]: la que se abre) y su filmografía, con las que tienes en color y
 * las que te faltan apagadas (se pueden pedir). [id]: su número de TMDB, si se sabe.
 * Sin CineLocal Server (sin clave de TMDB en el móvil) sólo se ve lo de la biblioteca.
 */
@Composable
fun PersonScreen(name: String, role: String, id: Int?, nav: Nav) {
    val repo = LocalContext.current.repo
    val titles by repo.titles.collectAsStateWithLifecycle()
    val progress by repo.progress.flow.collectAsStateWithLifecycle()
    val settings by repo.settings.flow.collectAsStateWithLifecycle()
    val user by repo.userState.flow.collectAsStateWithLifecycle()
    val lbById by repo.lbById.collectAsStateWithLifecycle()
    var info by remember(name) { mutableStateOf<CineServer.PersonInfo?>(null) }
    var loading by remember(name) { mutableStateOf(settings.server) }
    var picked by rememberSaveable(name) { mutableStateOf(role) }
    LaunchedEffect(name, settings.server) {
        if (!settings.server) return@LaunchedEffect
        // el id de TMDB si alguna ficha lo trae (los directores sí); si no, se busca por el nombre y el oficio
        fun idIn(l: (com.cinelocal.android.core.Meta) -> List<com.cinelocal.android.core.Person>) = titles.firstNotNullOfOrNull { t -> t.meta?.let(l)?.firstOrNull { norm(it.name) == norm(name) }?.id }
        val known = id ?: when (role) { "director" -> idIn { it.directors }; "writer" -> idIn { it.writers }; else -> null }
        info = runCatching { repo.person(name, known, role == "director") }.getOrNull()
        loading = false
    }
    var bioOpen by rememberSaveable(name) { mutableStateOf(false) }
    var sheet by remember { mutableStateOf<LbEntry?>(null) }

    val who = norm(name)
    // en la biblioteca, por el nombre en el reparto, en la dirección o en el guion (vale también sin la ficha de TMDB)
    val byRole = remember(titles, who) {
        fun directs(m: com.cinelocal.android.core.Meta) = m.directors.any { norm(it.name) == who } || m.director?.split(",")?.any { norm(it) == who } == true
        mapOf(
            "director" to titles.filter { t -> t.meta?.let(::directs) == true },
            "actor" to titles.filter { t -> t.meta?.cast?.any { norm(it.name) == who } == true },
            // lo que escribe y también dirige ya sale en Director
            "writer" to titles.filter { t -> t.meta?.let { m -> !directs(m) && m.writers.any { norm(it.name) == who } } == true }
        )
    }
    val roles = ROLES.filter { r ->
        byRole.getValue(r).isNotEmpty() || info?.let { i -> when (r) { "director" -> i.films; "writer" -> i.written; else -> i.acted }.isNotEmpty() } == true
    }
    val now = if (picked in roles || roles.isEmpty()) picked else roles.first()
    val directing = now == "director"
    val mine = byRole.getValue(if (now in ROLES) now else "actor")
    var filter by rememberSaveable(name, now) { mutableStateOf(0) }
    val entries = remember(info, mine, titles, now) {
        val p = info
        val movies = titles.filter { it.isMovie && it.meta != null }.associateBy { it.meta!!.tmdbId }
        val credits = if (p == null) emptyList() else when (now) { "director" -> p.films; "writer" -> p.written; else -> p.acted }
        val list = credits.distinctBy { it.id }.map { c -> FilmoEntry("m${c.id}", c, movies[c.id]) }.toMutableList()
        // películas tuyas que TMDB no le apunta (por si acaso) o todas, si no hay ficha
        for (t in mine.filter { it.isMovie }) if (list.none { it.owned?.id == t.id }) list += FilmoEntry("l${t.id}", null, t)
        list.sortedBy { it.year ?: 9999 }
    }
    val series = remember(info, mine, titles, now) {
        // las series de TMDB son en las que sale
        val ids = if (now == "actor") info?.shows?.toSet().orEmpty() else emptySet()
        (titles.filter { !it.isMovie && it.meta?.tmdbId in ids } + mine.filter { !it.isMovie }).distinctBy { it.id }
    }
    val have = entries.count { it.owned != null }
    val shown = when (filter) { 1 -> entries.filter { it.owned != null }; 2 -> entries.filter { it.owned == null }; else -> entries }
    val p = info

    Column(Modifier.fillMaxSize()) {
        BackTopBar("", onBack = { nav.back() })
        LazyVerticalGrid(
            columns = GridCells.Fixed(3),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 24.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
            modifier = Modifier.fillMaxSize()
        ) {
            item(key = "head", span = { GridItemSpan(maxLineSpan) }) {
                Column(Modifier.padding(horizontal = 4.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        // la misma en todas las pestañas
                        val photo = p?.photo ?: byRole.values.flatten().firstNotNullOfOrNull { t ->
                            t.meta?.let { it.directors + it.writers }?.firstOrNull { norm(it.name) == who && it.photo != null }?.photo ?: t.meta?.cast?.firstOrNull { norm(it.name) == who && it.photo != null }?.photo
                        }
                        Box(Modifier.size(96.dp).clip(CircleShape).background(CL.bg3), contentAlignment = Alignment.Center) {
                            if (photo != null) Artwork(photo, name, null, Modifier.fillMaxSize(), placeholderSize = 14)
                            else Text(
                                name.split(' ').filter { it.isNotBlank() }.take(2).joinToString("") { it.take(1) }.uppercase(),
                                style = MaterialTheme.typography.headlineMedium, color = CL.text2
                            )
                        }
                        Column(Modifier.padding(start = 16.dp)) {
                            Text(p?.name?.ifEmpty { null } ?: name, style = MaterialTheme.typography.headlineMedium.copy(fontSize = 26.sp, fontWeight = FontWeight.ExtraBold), color = CL.text)
                            val fem = p?.gender == 1
                            fun label(r: String) = when (r) {
                                "director" -> if (fem) "Directora" else if (p?.gender == 2) "Director" else "Dirección"
                                "writer" -> "Guionista"
                                else -> if (fem) "Actriz" else if (p?.gender == 2) "Actor" else "Reparto"
                            }
                            val born = p?.birthday?.take(4); val died = p?.deathday?.take(4)
                            val life = when {
                                born != null && died != null -> "$born–$died"
                                born != null -> (if (fem) "Nacida en " else "Nacido en ") + born
                                else -> null
                            }
                            Text(listOfNotNull(roles.ifEmpty { listOf(now) }.map(::label).joinToString(", ").let { it.take(1) + it.drop(1).lowercase() }, life).joinToString(" · "), Modifier.padding(top = 4.dp), style = MaterialTheme.typography.bodyMedium, color = CL.text2)
                            val n = remember(byRole) { byRole.values.flatten().distinctBy { it.id }.size }.coerceAtLeast(have + series.size)
                            Text(
                                if (n == 1) "1 en tu biblioteca" else "$n en tu biblioteca", Modifier.padding(top = 4.dp),
                                style = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp, fontWeight = FontWeight.SemiBold), color = OwnGreen
                            )
                        }
                    }
                    p?.let { AwardsButton("person", it.id, null, nav) }
                    p?.bio?.takeIf { it.isNotBlank() }?.let { bio ->
                        Column(Modifier.animateContentSize()) {
                            Text(
                                bio, style = MaterialTheme.typography.bodyMedium.copy(lineHeight = 21.sp), color = Color(0xFFD4D4DE),
                                maxLines = if (bioOpen) Int.MAX_VALUE else 3, overflow = TextOverflow.Ellipsis
                            )
                            if (bio.length > 220) Text(
                                if (bioOpen) "Menos" else "Más", Modifier.padding(top = 4.dp).tapFade { bioOpen = !bioOpen },
                                style = MaterialTheme.typography.labelLarge.copy(fontSize = 14.sp), color = CL.accentText
                            )
                        }
                    }
                    if (loading) Text("Cargando la filmografía…", style = MaterialTheme.typography.bodySmall, color = CL.text3)
                    if (roles.size > 1) TextTabs(
                        roles.map { r -> when (r) { "director" -> if (p?.gender == 1) "Directora" else "Director"; "writer" -> "Guionista"; else -> if (p?.gender == 1) "Actriz" else "Actor" } },
                        roles.indexOf(now), { picked = roles[it] }
                    )
                    if (entries.isNotEmpty()) {
                        if (p != null) PillChips(
                            listOf("Todas · ${entries.size}", "Las tienes · $have", "Te faltan · ${entries.size - have}"),
                            filter, { filter = it }, Modifier.horizontalScroll(rememberScrollState())
                        )
                    }
                }
            }
            items(shown, key = { it.key }) { e ->
                Column {
                    val t = e.owned
                    val sub = listOfNotNull(e.year?.toString(), e.credit?.character?.takeIf { it.isNotBlank() && now == "actor" }).joinToString(" · ").ifEmpty { null }
                    if (t != null) PosterCard(
                        t, isWatched(t, progress), fraction(progress[t.item.path]?.takeIf { !it.watched }), null, lbOf(t, lbById), sub = sub
                    ) { nav.detail(t.id) }
                    else {
                        val c = e.credit!!
                        val lb = LbEntry("tmdb:${c.id}", LbFilm(c.title, c.year), c.id, c.poster, c.title)
                        MissingCard(lb, null, lb.key in user.requested) { if (settings.server) sheet = lb }
                    }
                }
            }
            if (series.isNotEmpty()) {
                item(key = "seriesH", span = { GridItemSpan(maxLineSpan) }) {
                    Text("Series en tu biblioteca", Modifier.padding(start = 4.dp, top = 10.dp), style = MaterialTheme.typography.titleMedium.copy(fontSize = 17.sp, fontWeight = FontWeight.Bold), color = CL.text)
                }
                items(series, key = { "s" + it.id }) { t ->
                    Column {
                        PosterCard(t, isWatched(t, progress), 0f, null, null) { nav.detail(t.id) }
                    }
                }
            }
            if (!loading && entries.isEmpty() && series.isEmpty()) item(key = "none", span = { GridItemSpan(maxLineSpan) }) {
                Text("No hay nada de $name en la biblioteca.", Modifier.padding(4.dp), style = MaterialTheme.typography.bodyMedium, color = CL.text2)
            }
        }
    }
    sheet?.let { RequestSheet(it, nav) { sheet = null } }
}

/** El verde de "en tu biblioteca" (#4ade80 de la web) */
private val OwnGreen = Color(0xFF4ADE80)
