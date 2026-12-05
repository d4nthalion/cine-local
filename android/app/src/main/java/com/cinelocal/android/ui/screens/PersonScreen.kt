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

/**
 * Página de una persona, como la de la web: foto, de qué trabaja, cuántas tienes y su biografía; debajo su filmografía
 * (como actor o actriz, o lo que ha dirigido) con las que tienes en color y las que te faltan apagadas (se pueden pedir).
 * Sin CineLocal Server (sin clave de TMDB en el móvil) sólo se ve lo de la biblioteca.
 */
@Composable
fun PersonScreen(name: String, directing: Boolean, nav: Nav) {
    val repo = LocalContext.current.repo
    val titles by repo.titles.collectAsStateWithLifecycle()
    val progress by repo.progress.flow.collectAsStateWithLifecycle()
    val settings by repo.settings.flow.collectAsStateWithLifecycle()
    val user by repo.userState.flow.collectAsStateWithLifecycle()
    val lbById by repo.lbById.collectAsStateWithLifecycle()
    var info by remember(name) { mutableStateOf<CineServer.PersonInfo?>(null) }
    var loading by remember(name) { mutableStateOf(settings.server) }
    LaunchedEffect(name, settings.server) {
        if (!settings.server) return@LaunchedEffect
        info = runCatching { repo.person(name) }.getOrNull()
        loading = false
    }
    var filter by rememberSaveable(name) { mutableStateOf(0) }
    var bioOpen by rememberSaveable(name) { mutableStateOf(false) }
    var sheet by remember { mutableStateOf<LbEntry?>(null) }

    val who = norm(name)
    // en la biblioteca, por el nombre en el reparto o en la dirección (vale también sin la ficha de TMDB)
    val mine = remember(titles, who, directing) {
        titles.filter { t ->
            val m = t.meta ?: return@filter false
            if (directing) m.directors.any { norm(it.name) == who } || m.director?.split(",")?.any { norm(it) == who } == true
            else m.cast.any { norm(it.name) == who }
        }
    }
    val entries = remember(info, mine, titles, directing) {
        val p = info
        val movies = titles.filter { it.isMovie && it.meta != null }.associateBy { it.meta!!.tmdbId }
        val credits = if (p == null) emptyList() else if (directing) p.films else p.acted
        val list = credits.distinctBy { it.id }.map { c -> FilmoEntry("m${c.id}", c, movies[c.id]) }.toMutableList()
        // películas tuyas que TMDB no le apunta (por si acaso) o todas, si no hay ficha
        for (t in mine.filter { it.isMovie }) if (list.none { it.owned?.id == t.id }) list += FilmoEntry("l${t.id}", null, t)
        list.sortedBy { it.year ?: 9999 }
    }
    val series = remember(info, mine, titles) {
        val ids = info?.shows?.toSet().orEmpty()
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
                        val photo = p?.photo ?: mine.firstNotNullOfOrNull { t ->
                            if (directing) t.meta?.directors?.firstOrNull { norm(it.name) == who }?.photo
                            else t.meta?.cast?.firstOrNull { norm(it.name) == who }?.photo
                        }
                        Box(Modifier.size(96.dp).clip(CircleShape).background(CL.bg3), contentAlignment = Alignment.Center) {
                            if (photo != null) Artwork(photo, name, null, Modifier.fillMaxSize(), placeholderSize = 14)
                            else Text(
                                name.split(' ').filter { it.isNotBlank() }.take(2).joinToString("") { it.take(1) }.uppercase(),
                                style = MaterialTheme.typography.headlineMedium, color = CL.text2
                            )
                        }
                        Column(Modifier.padding(start = 16.dp)) {
                            Text(p?.name?.ifEmpty { null } ?: name, style = MaterialTheme.typography.headlineMedium.copy(fontSize = 26.sp), color = CL.text)
                            val fem = p?.gender == 1
                            val role = when {
                                directing -> if (fem) "Directora" else if (p?.gender == 2) "Director" else "Dirección"
                                fem -> "Actriz"
                                p?.gender == 2 -> "Actor"
                                else -> "Reparto"
                            }
                            val born = p?.birthday?.take(4); val died = p?.deathday?.take(4)
                            val life = when {
                                born != null && died != null -> "$born–$died"
                                born != null -> (if (fem) "Nacida en " else "Nacido en ") + born
                                else -> null
                            }
                            Text(listOfNotNull(role, life).joinToString(" · "), Modifier.padding(top = 4.dp), style = MaterialTheme.typography.bodyMedium, color = CL.text2)
                            val n = have + series.size
                            Text(
                                if (n == 1) "1 en tu biblioteca" else "$n en tu biblioteca", Modifier.padding(top = 4.dp),
                                style = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp, fontWeight = FontWeight.SemiBold), color = OwnGreen
                            )
                        }
                    }
                    p?.bio?.takeIf { it.isNotBlank() }?.let { bio ->
                        Column(Modifier.animateContentSize()) {
                            Text(
                                bio, style = MaterialTheme.typography.bodyMedium.copy(lineHeight = 21.sp), color = Color(0xFFD4D4DE),
                                maxLines = if (bioOpen) Int.MAX_VALUE else 4, overflow = TextOverflow.Ellipsis
                            )
                            if (bio.length > 220) Text(
                                if (bioOpen) "Menos" else "Más", Modifier.padding(top = 4.dp).tapFade { bioOpen = !bioOpen },
                                style = MaterialTheme.typography.labelLarge.copy(fontSize = 14.sp), color = CL.accentText
                            )
                        }
                    }
                    if (loading) Text("Cargando la filmografía…", style = MaterialTheme.typography.bodySmall, color = CL.text3)
                    if (entries.isNotEmpty()) {
                        Text(if (directing) "Filmografía" else "Películas", Modifier.padding(top = 4.dp), style = MaterialTheme.typography.titleLarge, color = CL.text)
                        if (p != null) PillChips(
                            listOf("Todas · ${entries.size}", "En tu biblioteca · $have", "Te faltan · ${entries.size - have}"),
                            filter, { filter = it }, Modifier.horizontalScroll(rememberScrollState())
                        )
                    }
                }
            }
            items(shown, key = { it.key }) { e ->
                Column {
                    val t = e.owned
                    if (t != null) PosterCard(
                        t, isWatched(t, progress), fraction(progress[t.item.path]?.takeIf { !it.watched }), null, lbOf(t, lbById)
                    ) { nav.detail(t.id) }
                    else {
                        val c = e.credit!!
                        val lb = LbEntry("tmdb:${c.id}", LbFilm(c.title, c.year), c.id, c.poster, c.title)
                        MissingCard(lb, null, lb.key in user.requested) { if (settings.server) sheet = lb }
                    }
                    Text(
                        e.title, Modifier.padding(top = 6.dp), style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                        color = if (t != null) CL.text else CL.text2, maxLines = 1, overflow = TextOverflow.Ellipsis
                    )
                    val sub = listOfNotNull(e.year?.toString(), e.credit?.character?.takeIf { it.isNotBlank() && !directing }).joinToString(" · ")
                    if (sub.isNotEmpty()) Text(sub, style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Normal, fontFeatureSettings = TNUM), color = CL.text3, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            if (series.isNotEmpty()) {
                item(key = "seriesH", span = { GridItemSpan(maxLineSpan) }) {
                    Text("Series en tu biblioteca", Modifier.padding(start = 4.dp, top = 10.dp), style = MaterialTheme.typography.titleLarge, color = CL.text)
                }
                items(series, key = { "s" + it.id }) { t ->
                    Column {
                        PosterCard(t, isWatched(t, progress), 0f, null, null) { nav.detail(t.id) }
                        Text(t.name, Modifier.padding(top = 6.dp), style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold), color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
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
