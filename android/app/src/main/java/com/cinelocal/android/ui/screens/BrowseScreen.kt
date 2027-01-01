package com.cinelocal.android.ui.screens

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.Text
import androidx.compose.material3.MaterialTheme
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.ui.unit.Dp
import com.cinelocal.android.ui.components.MenuButton
import com.cinelocal.android.ui.components.ScanRefreshBox
import com.cinelocal.android.ui.components.TextTabs
import com.cinelocal.android.ui.components.PillChips
import com.cinelocal.android.ui.theme.TNUM
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.cinelocal.android.Nav
import com.cinelocal.android.core.DlSummary
import com.cinelocal.android.core.Progress
import com.cinelocal.android.core.videoPaths
import com.cinelocal.android.core.Lists
import com.cinelocal.android.core.Title
import com.cinelocal.android.repo
import com.cinelocal.android.ui.Sort
import com.cinelocal.android.ui.allGenres
import com.cinelocal.android.ui.fraction
import com.cinelocal.android.ui.isWatched
import com.cinelocal.android.ui.lbOf
import com.cinelocal.android.ui.sortTitles
import com.cinelocal.android.ui.components.EmptyState
import com.cinelocal.android.ui.components.rememberDlIndex
import com.cinelocal.android.ui.components.MainTopBar
import com.cinelocal.android.ui.components.PosterCard
import com.cinelocal.android.ui.theme.CL
import com.cinelocal.android.ui.components.PillChip
import com.cinelocal.android.ui.components.AppMenu
import com.cinelocal.android.ui.components.AppMenuItem
import com.cinelocal.android.ui.components.TextTabs
import com.cinelocal.android.ui.components.tapFade
import androidx.compose.foundation.border
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.FilterList
import androidx.compose.material3.Icon
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

enum class BrowseKind(val title: String) { MOVIES("Películas"), SERIES("Series") }

/**
 * Películas y Series como el mockup: título con el número pequeño, pestañas (Todas, Estrenos, Por año y, en películas,
 * Directores y Sagas; en series, Animación), píldoras (Géneros con su menú, el orden y lo que te queda por ver) y
 * la cuadrícula de 3 con el título y el año (o las temporadas) debajo.
 */
@Composable
fun BrowseScreen(kind: BrowseKind, nav: Nav, header: (@Composable () -> Unit)? = null) {
    val repo = LocalContext.current.repo
    val titles by repo.titles.collectAsStateWithLifecycle()
    val progress by repo.progress.flow.collectAsStateWithLifecycle()
    val lbById by repo.lbById.collectAsStateWithLifecycle()
    val user by repo.userState.flow.collectAsStateWithLifecycle()
    val onlyDownloaded by repo.onlyDownloaded.collectAsStateWithLifecycle()
    val dlIndex by rememberDlIndex()
    fun downloaded(t: Title) = DlSummary.of(videoPaths(t.item), dlIndex).done > 0
    val movies = kind == BrowseKind.MOVIES

    var view by rememberSaveable { mutableIntStateOf(0) }        // Todas · Estrenos · Por año · (Animación)
    var sort by rememberSaveable { mutableStateOf(Sort.ADDED) }
    var picked by rememberSaveable { mutableIntStateOf(0) }      // 0 todo · 1 no vistas / viéndolas · 2 sin empezar · 3 descargadas
    // 4: las ocultadas de aquí y de Inicio (para volver a mostrarlas)
    var genre by rememberSaveable { mutableStateOf<String?>(null) }

    val all = titles.filter { it.isMovie == movies }.let { l -> if (onlyDownloaded) l.filter(::downloaded) else l }
    val hidden = all.filter { Lists.isHidden(it, user.hidden) }
    // al recuperar la última, vuelve a todas
    val status = if (picked == 4 && hidden.isEmpty()) 0 else picked
    androidx.compose.runtime.LaunchedEffect(status) { picked = status }
    val base = if (status == 4) hidden else if (hidden.isEmpty()) all else all - hidden.toSet()
    val genres = allGenres(base).map { it.first }
    val year = java.util.Calendar.getInstance().get(java.util.Calendar.YEAR)
    fun started(t: Title) = t.item.episodes.any { progress[it.path] != null }
    val shown = base
        .filter { genre == null || genre in it.meta?.genres.orEmpty() }
        .filter {
            when (view) {
                1 -> (it.year ?: 0) >= year - 1
                3 -> !movies && "Animación" in it.meta?.genres.orEmpty()
                else -> true
            }
        }
        .filter {
            when (status) {
                1 -> if (movies) !isWatched(it, progress) else started(it) && !isWatched(it, progress)
                2 -> !started(it)
                3 -> downloaded(it)
                else -> true
            }
        }
        .let { l -> if (view == 2) l.sortedWith(compareByDescending<Title> { it.year ?: 0 }.thenBy { it.name }) else sortTitles(l, sort, lbById) }

    Column(Modifier.fillMaxSize()) {
        MainTopBar(nav, compactLogo = true)
        ScreenTitle(kind.title, if (header != null) null else base.size)
        if (header != null) header()
        else {
            val tabs = if (movies) movieTabs() else listOf("Todas", "Estrenos", "Por año", "Animación")
            TextTabs(tabs, view, { i ->
                when {
                    movies && i == 3 -> nav.directors()
                    movies && i == 4 -> nav.sagas()
                    movies && i == 5 -> nav.awards()
                    else -> view = i
                }
            }, Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp))
        }
        if (all.isEmpty()) {
            if (onlyDownloaded) EmptyState("Nada descargado", "No tienes ${kind.title.lowercase()} descargadas para ver sin conexión.", "Ver todo") {
                repo.onlyDownloaded.value = false
            } else EmptyState("Nada por aquí", "No hay ${kind.title.lowercase()} en la biblioteca.")
            return
        }
        Row(
            Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically
        ) {
            if (genres.isNotEmpty()) GenrePill(genre, genres) { genre = it }
            if (view != 2) {
                val sorts = listOfNotNull(Sort.ADDED, Sort.TITLE, Sort.YEAR.takeIf { movies }, Sort.RATING.takeIf { movies }, Sort.MINE.takeIf { movies && lbById.isNotEmpty() })
                sorts.forEach { so -> PillChip(so.chip, sort == so) { sort = so } }
            }
            val st = if (movies) listOf(1 to "No vistas") else listOf(1 to "Viéndolas", 2 to "Sin empezar")
            st.forEach { (k, l) -> PillChip(l, status == k) { picked = if (status == k) 0 else k } }
            if (status == 3 || base.any(::downloaded)) PillChip("Descargadas", status == 3) { picked = if (status == 3) 0 else 3 }
            if (hidden.isNotEmpty()) PillChip("Ocultas · ${hidden.size}", status == 4) { picked = if (status == 4) 0 else 4 }
        }
        if (shown.isEmpty()) Text(
            "No hay ninguna con estos filtros.", Modifier.padding(horizontal = 20.dp, vertical = 12.dp),
            style = MaterialTheme.typography.bodyMedium, color = CL.text3
        )
        ScanRefreshBox { androidx.compose.runtime.key(view) { TitleGrid(shown, progress, nav, byYear = view == 2) } }
    }
}

/** Píldora «Géneros» con su icono; abre la lista y, con uno elegido, lo muestra (y se ve marcada) */
@Composable
private fun GenrePill(genre: String?, genres: List<String>, onPick: (String?) -> Unit) {
    var open by rememberSaveable { mutableStateOf(false) }
    Box {
        val on = genre != null
        Row(
            Modifier.heightIn(min = 48.dp).tapFade { open = true },
            verticalAlignment = Alignment.CenterVertically
        ) {
            Row(
                Modifier.height(34.dp).background(if (on) Color.White else Color(0x0AFFFFFF), RoundedCornerShape(50))
                    .border(1.dp, if (on) Color.White else CL.line, RoundedCornerShape(50)).padding(horizontal = 14.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(Icons.Rounded.FilterList, null, Modifier.size(16.dp), tint = if (on) Color.Black else CL.text)
                Text(
                    genre ?: "Géneros", Modifier.padding(start = 6.dp),
                    style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold), color = if (on) Color.Black else CL.text
                )
            }
        }
        AppMenu(open, { open = false }) {
            AppMenuItem("Todos los géneros", genre == null) { open = false; onPick(null) }
            genres.forEach { g -> AppMenuItem(g, g == genre) { open = false; onPick(g) } }
        }
    }
}

/** Título de pantalla: «Películas» en 28 y el número pequeño en gris al lado (como el mockup) */
@Composable
fun ScreenTitle(title: String, count: Int?) {
    Row(Modifier.padding(start = 20.dp, end = 20.dp, top = 6.dp, bottom = 6.dp), verticalAlignment = Alignment.Bottom) {
        Text(title, style = MaterialTheme.typography.headlineLarge.copy(fontSize = 28.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.5).sp), color = CL.text)
        if (count != null && count > 0) Text(
            String.format(java.util.Locale("es", "ES"), "%,d", count).replace(',', '.'), Modifier.padding(start = 10.dp, bottom = 5.dp),
            style = MaterialTheme.typography.bodyLarge.copy(fontSize = 15.sp, fontFeatureSettings = TNUM), color = Color(0xFF8A8A9C)
        )
    }
}

/** Nombre del orden en su píldora */
private val Sort.chip get() = when (this) {
    Sort.ADDED -> "Recientes"
    Sort.TITLE -> "A-Z"
    Sort.YEAR -> "Año"
    Sort.RATING -> "Nota"
    Sort.MINE -> "Mi nota"
}

@Composable
fun TitleGrid(list: List<Title>, progress: Map<String, Progress>, nav: Nav, top: Dp = 8.dp, byYear: Boolean = false) {
    val lbById by LocalContext.current.repo.lbById.collectAsStateWithLifecycle()
    LazyVerticalGrid(
        columns = GridCells.Adaptive(100.dp),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = top, bottom = 24.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
        modifier = Modifier.fillMaxSize()
    ) {
        // «Por año»: un rótulo con el año antes de las suyas
        list.forEachIndexed { i, t ->
            if (byYear && (i == 0 || list[i - 1].year != t.year)) item(key = "y-${t.year}", span = { GridItemSpan(maxLineSpan) }) {
                Text(t.year?.toString() ?: "Sin año", Modifier.padding(start = 4.dp, top = if (i == 0) 0.dp else 8.dp), style = MaterialTheme.typography.titleLarge.copy(fontSize = 18.sp, fontWeight = FontWeight.Bold), color = CL.text)
            }
            item(key = t.id) {
                Box(Modifier.animateItem(fadeInSpec = tween(180), placementSpec = spring(stiffness = Spring.StiffnessMediumLow), fadeOutSpec = tween(120))) {
                    PosterCard(
                        t, isWatched(t, progress),
                        if (t.isMovie) fraction(progress[t.item.path]?.takeIf { !it.watched }) else 0f,
                        null, lbOf(t, lbById)
                    ) { nav.detail(t.id) }
                }
            }
        }
    }
}
