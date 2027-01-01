package com.cinelocal.android.ui.screens

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.runtime.LaunchedEffect
import kotlinx.coroutines.delay
import com.cinelocal.android.ui.components.SecondaryButton
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil.compose.AsyncImage
import com.cinelocal.android.Nav
import com.cinelocal.android.core.DlSummary
import com.cinelocal.android.core.LbEntry
import com.cinelocal.android.core.Lists
import com.cinelocal.android.core.Profiles
import com.cinelocal.android.core.videoPaths
import com.cinelocal.android.core.Title
import com.cinelocal.android.repo
import com.cinelocal.android.ui.Sort
import com.cinelocal.android.ui.SeriesMode
import com.cinelocal.android.ui.allGenres
import com.cinelocal.android.ui.continueList
import com.cinelocal.android.ui.epMeta
import com.cinelocal.android.ui.fmtLeft
import com.cinelocal.android.ui.fmtRuntime
import com.cinelocal.android.ui.fraction
import com.cinelocal.android.ui.isWatched
import com.cinelocal.android.ui.lbOf
import com.cinelocal.android.ui.watchlistEntries
import com.cinelocal.android.ui.seriesState
import com.cinelocal.android.ui.sortTitles
import com.cinelocal.android.ui.components.ActionIcon
import com.cinelocal.android.ui.components.rememberDlIndex
import com.cinelocal.android.ui.components.Artwork
import com.cinelocal.android.ui.components.EmptyState
import com.cinelocal.android.ui.components.HomeSkeleton
import com.cinelocal.android.ui.components.MainTopBar
import com.cinelocal.android.ui.components.MissingCard
import com.cinelocal.android.ui.components.RequestSheet
import com.cinelocal.android.ui.components.PosterCard
import com.cinelocal.android.ui.components.PrimaryButton
import com.cinelocal.android.ui.components.RankedPosterCard
import com.cinelocal.android.ui.components.ScanRefreshBox
import com.cinelocal.android.ui.components.CardTarget
import com.cinelocal.android.ui.components.LocalCardMenu
import com.cinelocal.android.ui.components.WideCard
import com.cinelocal.android.ui.components.section
import com.cinelocal.android.ui.theme.BrandGradientV
import com.cinelocal.android.ui.theme.CL
import com.cinelocal.android.ui.theme.Dur
import com.cinelocal.android.ui.theme.rememberMotionEnabled
import com.cinelocal.android.ui.title

private val CARD_W = 112.dp
private const val HERO_RATIO = 0.83f  // 390 × 470 del mockup

@Composable
fun HomeScreen(nav: Nav) {
    val repo = LocalContext.current.repo
    val allTitles by repo.titles.collectAsStateWithLifecycle()
    val progress by repo.progress.flow.collectAsStateWithLifecycle()
    val user by repo.userState.flow.collectAsStateWithLifecycle()
    val settings by repo.settings.flow.collectAsStateWithLifecycle()
    // sin conexión con el PC se puede filtrar a lo descargado (aviso de la cabecera)
    val onlyDownloaded by repo.onlyDownloaded.collectAsStateWithLifecycle()
    val dlIndex by rememberDlIndex()
    val titles = if (onlyDownloaded) allTitles.filter { DlSummary.of(videoPaths(it.item), dlIndex).done > 0 } else allTitles
    val library by repo.library.flow.collectAsStateWithLifecycle()
    val status by repo.status.collectAsStateWithLifecycle()
    val lbById by repo.lbById.collectAsStateWithLifecycle()
    val lbEntries by repo.lbEntries.collectAsStateWithLifecycle()
    var sheet by remember { mutableStateOf<LbEntry?>(null) }
    val soon by repo.upcoming.collectAsStateWithLifecycle()
    val profile by repo.profile.flow.collectAsStateWithLifecycle()
    val plan = profile.plan
    val social by repo.social.collectAsStateWithLifecycle()

    // sin biblioteca: Entrar (con CineLocal Server) o, desde ahí, la carpeta de red en Ajustes
    if (!settings.configured) { LoginScreen(nav); return }
    if (titles.isEmpty() && onlyDownloaded) {
        Column {
            MainTopBar(nav)
            EmptyState(
                "Nada descargado",
                "Descarga películas o episodios desde su ficha cuando estés conectado al PC para verlos sin conexión.",
                "Ver toda la biblioteca"
            ) { repo.onlyDownloaded.value = false }
        }
        return
    }
    if (titles.isEmpty()) {
        if (status.scanning) {
            Box(Modifier.fillMaxSize()) {
                HomeSkeleton()
                MainTopBar(nav, bgAlpha = 0f)
                Text(
                    "Leyendo la biblioteca…", style = MaterialTheme.typography.labelMedium, color = CL.text3,
                    modifier = Modifier.align(Alignment.BottomStart).padding(16.dp)
                )
            }
            return
        }
        Column {
            MainTopBar(nav)
            if (library.error != null) EmptyState(
                "No se puede abrir la biblioteca", "No se ha podido leer la carpeta compartida.", "Reintentar",
                error = true, detail = library.error
            ) { repo.scan() } else EmptyState(
                "No hay vídeos",
                "En ${settings.libraryPath} no se han encontrado películas ni series. Los vídeos sueltos son películas y cada carpeta, una serie.",
                "Volver a escanear"
            ) { repo.scan() }
        }
        return
    }

    // como la web: unas cuantas de lo último añadido con fondo, en carrusel
    // las filas generales, sin lo que ha ocultado (en sus listas y en las colecciones sigue saliendo)
    val vis = remember(titles, user.hidden) { if (user.hidden.isEmpty()) titles else titles.filter { !Lists.isHidden(it, user.hidden) } }
    val picked = remember(titles.size, titles.count { it.meta?.backdrop != null }) {
        sortTitles(vis.filter { it.meta?.backdrop != null }, Sort.ADDED).take(12).shuffled().take(5)
    }
    val heroes = picked.filter { !Lists.isHidden(it, user.hidden) }
    val hero = heroes.firstOrNull()
    // con miles de títulos, recalcular las filas en cada recomposición (cada cambio de progreso o de listas) se nota
    val cont = remember(vis, progress, user.contHidden) { continueList(vis, progress, user.contHidden) }
    val recent = remember(vis) { sortTitles(vis, Sort.ADDED).take(24) }
    val series = remember(vis) { sortTitles(vis.filter { !it.isMovie }, Sort.ADDED).take(30) }
    val movies = remember(vis) { sortTitles(vis.filter { it.isMovie }, Sort.ADDED).take(30) }
    val topRated = remember(vis) { vis.filter { (it.meta?.rating ?: 0.0) >= 7.5 }.sortedByDescending { it.meta?.rating }.take(24) }
    val genres = remember(vis) { allGenres(vis).filter { it.second >= 4 }.take(8) }
    // colecciones: las de los administradores y, aparte, las que encajan con lo que ves (si ninguna encaja, no sale)
    val rawColls by repo.collections.collectAsStateWithLifecycle()
    val customColls = remember(rawColls, titles) { customCollectionsOf(rawColls, titles) }
    val forYou = remember(customColls, titles, progress) { recommendedCollections(customColls + sagasOf(titles).map { s -> Coll(s.id.toString(), s.name, "", s.poster, null, s.films, custom = false) }, titles, progress) }

    val cardMenu = LocalCardMenu.current
    fun movieProgress(t: Title) = if (t.isMovie) fraction(progress[t.item.path]?.takeIf { !it.watched }) else 0f

    @Composable
    fun poster(t: Title) = PosterCard(t, isWatched(t, progress), movieProgress(t), CARD_W, lbOf(t, lbById)) { nav.detail(t.id) }
    // watchlist de Letterboxd: primero las que ya puedes ver
    val wl = watchlistEntries(lbEntries, titles).let { l -> (l.filter { it.second != null } + l.filter { it.second == null }).take(30) }

    val listState = rememberLazyListState()
    val density = LocalDensity.current
    val heroPx = with(density) {
        if (hero != null) (LocalConfiguration.current.screenWidthDp.dp / HERO_RATIO).toPx() else 100.dp.toPx()
    }
    // la cabecera se rellena cuando el destacado ha salido en buena parte (antes: los pósteres pasaban por debajo)
    val barTarget by remember(heroPx) {
        derivedStateOf {
            if (listState.firstVisibleItemIndex > 0) 1f
            else (listState.firstVisibleItemScrollOffset / heroPx * 1.6f - 0.6f).coerceIn(0f, 1f)
        }
    }
    val barAlpha by animateFloatAsState(barTarget, tween(Dur.fast), label = "bar")

    // deslizar hacia abajo vuelve a escanear (igual que el icono de la cabecera)
    ScanRefreshBox(indicatorTop = with(density) { WindowInsets.statusBars.getTop(density).toDp() } + 56.dp) {
        LazyColumn(Modifier.fillMaxSize(), state = listState, contentPadding = PaddingValues(bottom = 28.dp)) {
            if (hero != null) item(key = "hero") { HeroCarousel(heroes, listState, nav) }
            else item(key = "pad") { Spacer(Modifier.height(100.dp)) }
            // el Wrapped de la temporada, cuando sale
            item(key = "wrapped") { WrappedBanner(nav) }

            var first = true
            fun isFirst() = first.also { first = false }

            if (cont.isNotEmpty()) section("Continuar viendo", first = isFirst(), gap = 12.dp) {
                items(cont, key = { it.title.id }) { c ->
                    val t = c.title
                    if (c.ep != null) {
                        val em = epMeta(t, c.ep)
                        val st = seriesState(t, progress)
                        WideCard(
                            em?.still ?: t.meta?.backdrop, t.name,
                            (if (st.mode == SeriesMode.NEXT) "Siguiente: " else "") + c.ep.label + (em?.title?.let { " · $it" } ?: ""),
                            c.p?.let { fmtLeft(it.dur - it.pos) },
                            fraction(c.p),
                            onLong = { cardMenu(CardTarget.Owned(t, em?.still ?: t.meta?.backdrop, fromContinue = true)) }
                        ) { nav.play(t.id, c.ep.id) }
                    } else {
                        WideCard(
                            t.meta?.backdrop, t.name, t.name,
                            c.p?.let { fmtLeft(it.dur - it.pos) } ?: listOfNotNull(t.year?.toString(), fmtRuntime(t.meta?.runtime).ifEmpty { null }).joinToString(" · "),
                            fraction(c.p),
                            onLong = { cardMenu(CardTarget.Owned(t, t.meta?.backdrop, fromContinue = true)) }
                        ) { nav.play(t.id) }
                    }
                }
            }
            section("Añadidas recientemente", { nav.tab("movies") }, first = isFirst(), gap = 10.dp) { items(recent, key = { "rec-" + it.id }) { poster(it) } }
            // lo que te han recomendado y aún no has visto, una vez cada título
            val recs = social.recs.groupBy { it.entry.key }.values.map { l -> Triple(l.first().entry, l.map { repo.nameOf(it.from) }.distinct().joinToString(", "), Lists.owned(l.first().entry, titles)) }
                .filter { (e, _, t) -> if (t != null) !isWatched(t, progress) else e.tmdb != null && !(e.type == "movie" && lbById[e.tmdb]?.film?.watched == true) }.take(30)
            if (recs.isNotEmpty()) section("Te han recomendado") {
                items(recs, key = { "rc-" + it.first.key }) { (e, from, t) ->
                    if (t != null) PosterCard(t, false, movieProgress(t), CARD_W, lbOf(t, lbById), sub = "De $from") { nav.detail(t.id) }
                    else Lists.asLbEntry(e).let { lb -> MissingCard(lb, CARD_W, lb.key in user.requested, sub = "De $from", entry = e) { sheet = lb } }
                }
            }
            // lo que un administrador ha anunciado que llegará (cuando salga en digital), por fecha
            if (soon.isNotEmpty()) section("Próximamente") {
                items(soon, key = { "up-" + it.id }) { u ->
                    val lb = LbEntry((if (u.type == "series") "tv:" else "tmdb:") + u.tmdb, com.cinelocal.android.core.LbFilm(u.title, u.year), u.tmdb, u.poster, u.title)
                    // la fecha va en la etiqueta; debajo, el año (no cabe más)
                    // en cines (aún sin fecha digital) se distingue de lo que llega a CineLocal
                    val cine = u.dateKind == "cinema" && u.date != null
                    MissingCard(lb, CARD_W, lb.key in user.requested, soon = u.date?.let { (if (cine) "Cines · " else "") + upDay(it, short = true) } ?: "Pronto", soonCinema = cine,
                        entry = com.cinelocal.android.core.ListEntry("${u.type}:${u.tmdb}", u.tmdb, null, u.type, u.title, u.year, u.poster)) { sheet = lb }
                }
            }
            // lo que toca ver este mes según los objetivos del perfil
            if (settings.server) plan?.takeIf { it.items.isNotEmpty() }?.let { p ->
                section(Profiles.planTitle(p, home = true), { nav.goals(profile.user) }) {
                    items(p.items, key = { "plan-" + it.key }) { e ->
                        val l = e.asList()
                        val t = Lists.owned(l, titles)
                        if (t != null) PosterCard(t, isWatched(t, progress), movieProgress(t), CARD_W, lbOf(t, lbById), sub = e.goalTitle) { nav.detail(t.id) }
                        else if (l.tmdb != null) Lists.asLbEntry(l).let { lb -> MissingCard(lb, CARD_W, lb.key in user.requested, sub = e.goalTitle, entry = l) { sheet = lb } }
                    }
                }
            }
            // la Watchlist (la primera) y las listas propias: lo que tienes, y lo que no, apagado (como la de Letterboxd)
            for (l in user.lists) {
                val shown = l.items.take(30).map { it to Lists.owned(it, titles) }.filter { (e, t) -> t != null || e.tmdb != null }
                if (shown.isNotEmpty()) section(l.name, { nav.tab("list") }) {
                    items(shown, key = { "l-" + l.id + "-" + it.first.key }) { (e, t) ->
                        if (t != null) poster(t) else Lists.asLbEntry(e).let { lb -> MissingCard(lb, CARD_W, lb.key in user.requested, entry = e) { sheet = lb } }
                    }
                }
            }
            if (wl.isNotEmpty()) section("Tu watchlist de Letterboxd", nav::watchlist) {
                items(wl, key = { "wl-" + it.first.key }) { (e, t) ->
                    if (t != null) poster(t) else MissingCard(e, CARD_W, e.key in user.requested) { sheet = e }
                }
            }
            if (forYou.isNotEmpty()) section("Colecciones para ti") {
                items(forYou, key = { "cf-" + it.first.id }) { (c, note) -> CollCard(c, progress, CARD_W, note) { if (c.custom) nav.collection(c.id) else nav.saga(c.id.toInt()) } }
            }
            if (series.isNotEmpty()) section("Series", { nav.tab("series") }) { items(series, key = { "s-" + it.id }) { poster(it) } }
            if (movies.isNotEmpty()) section("Películas", { nav.tab("movies") }) { items(movies, key = { "m-" + it.id }) { poster(it) } }
            if (customColls.isNotEmpty()) section("Colecciones", { nav.tab("collections") }) {
                items(customColls, key = { "c-" + it.id }) { c -> CollCard(c, progress, CARD_W) { nav.collection(c.id) } }
            }
            if (topRated.size >= 4) section(if (topRated.size >= 10) "Las 10 mejor valoradas" else "Las mejor valoradas") {
                itemsIndexed(topRated, key = { _, t -> "top-" + t.id }) { i, t ->
                    if (i < 10) RankedPosterCard(i + 1, t, isWatched(t, progress), movieProgress(t), lbOf(t, lbById)) { nav.detail(t.id) }
                    else poster(t)
                }
            }
            for ((g, _) in genres) {
                val list = sortTitles(vis.filter { g in it.meta?.genres.orEmpty() }, Sort.RATING)
                section(g) { items(list, key = { "g-$g-" + it.id }) { poster(it) } }
            }
        }
        MainTopBar(nav, bgAlpha = barAlpha)
    }
    sheet?.let { RequestSheet(it, nav) { sheet = null } }
}

/** Destacadas en carrusel (como en la web): pasan solas cada 10 s y se pueden deslizar; puntos debajo */
@Composable
private fun HeroCarousel(list: List<Title>, listState: LazyListState, nav: Nav) {
    val pager = rememberPagerState { list.size }
    // con settledPage y no currentPage: currentPage cambia a mitad del deslizamiento, eso reiniciaba este efecto y
    // cancelaba la animación en marcha, y el carrusel se quedaba parado entre dos destacadas
    if (list.size > 1) LaunchedEffect(pager.settledPage) {
        delay(10_000)
        pager.animateScrollToPage((pager.settledPage + 1) % list.size)
    }
    Box(Modifier.fillMaxWidth().aspectRatio(HERO_RATIO).clipToBounds()) {
        HorizontalPager(pager, Modifier.fillMaxSize(), key = { list[it].id }) { i -> Hero(list[i], listState, nav) }
        if (list.size > 1) Row(
            Modifier.align(Alignment.BottomCenter).padding(bottom = 18.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            repeat(list.size) { i ->
                Box(Modifier.size(width = 22.dp, height = 3.dp).background(if (i == pager.currentPage) Color.White else Color(0x40FFFFFF), RoundedCornerShape(2.dp)))
            }
        }
    }
}

/** Una destacada: fondo, «PELÍCULA · NUEVO», logo o título, año, etiquetas, duración y géneros, sinopsis y los dos botones */
@Composable
private fun Hero(t: Title, listState: LazyListState, nav: Nav) {
    val m = t.meta
    val motion = rememberMotionEnabled()
    // Ken Burns muy lento sobre la imagen
    val kb = if (motion) {
        val tr = rememberInfiniteTransition(label = "kb")
        tr.animateFloat(1f, 1.06f, infiniteRepeatable(tween(18_000, easing = LinearEasing), RepeatMode.Reverse), label = "kbScale").value
    } else 1f
    fun off(h: Float) = if (listState.firstVisibleItemIndex == 0) listState.firstVisibleItemScrollOffset.toFloat() else h

    var heroH by remember { mutableFloatStateOf(1f) }
    Box(Modifier.fillMaxSize().onSizeChanged { heroH = it.height.toFloat().coerceAtLeast(1f) }) {
        Box(
            Modifier.fillMaxSize().graphicsLayer {
                val o = off(size.height)
                if (motion) translationY = o * 0.45f
                alpha = 1f - (o / size.height).coerceIn(0f, 1f) * 0.6f
                scaleX = kb; scaleY = kb
            }
        ) { Artwork(m?.backdrop, t.name, null, Modifier.fillMaxSize()) }
        // como el mockup: arriba un velo para la barra; abajo, hacia el fondo de la página
        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0f to CL.veil(0.6f), 0.2f to Color.Transparent)))
        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0.18f to Color.Transparent, 0.45f to CL.bg.copy(alpha = .55f), 0.75f to CL.bg.copy(alpha = .85f), 0.97f to CL.bg)))

        Column(
            Modifier.align(Alignment.BottomStart).fillMaxWidth().padding(start = 20.dp, end = 20.dp, bottom = 40.dp)
                .graphicsLayer { alpha = 1f - (off(heroH) / (heroH * .5f)).coerceIn(0f, 1f) },
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            val new = System.currentTimeMillis() - t.item.added < 86_400_000L
            Text(
                ((if (t.isMovie) "Película" else "Serie") + if (new) " · Nuevo" else "").uppercase(),
                style = MaterialTheme.typography.labelMedium.copy(fontSize = 12.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.4.sp),
                color = Color(0xFFC084FC)
            )
            if (m?.logo != null) AsyncImage(
                m.logo, t.name, Modifier.widthIn(max = 250.dp).heightIn(max = 96.dp),
                contentScale = ContentScale.Fit, alignment = Alignment.CenterStart
            ) else Text(
                t.name, style = MaterialTheme.typography.displaySmall.copy(fontSize = 34.sp, lineHeight = 36.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = (-0.6).sp),
                color = CL.text, maxLines = 2, overflow = TextOverflow.Ellipsis
            )
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                (listOfNotNull(t.year?.toString()) + t.item.tags.take(2)).forEach { b ->
                    Text(
                        b, Modifier.border(1.dp, Color(0x59FFFFFF), RoundedCornerShape(4.dp)).padding(horizontal = 6.dp),
                        style = MaterialTheme.typography.labelMedium.copy(fontSize = 11.sp, lineHeight = 18.sp, fontWeight = FontWeight.SemiBold), color = CL.text2
                    )
                }
                val extra = listOfNotNull(
                    if (t.isMovie) fmtRuntime(m?.runtime).ifEmpty { null } else t.item.seasons.size.let { if (it == 1) "1 temporada" else "$it temporadas" },
                    m?.genres.orEmpty().take(2).joinToString(", ").ifEmpty { null }
                ).joinToString(" · ")
                Text(extra, style = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp), color = CL.text2, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            m?.overview?.takeIf { it.isNotBlank() }?.let {
                Text(it, style = MaterialTheme.typography.bodyMedium.copy(fontSize = 14.sp, lineHeight = 20.sp), color = Color(0xFFD4D4DE), maxLines = 3, overflow = TextOverflow.Ellipsis)
            }
            Row(Modifier.padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                PrimaryButton("Reproducir", Modifier.weight(1f), Icons.Rounded.PlayArrow) { nav.play(t.id) }
                SecondaryButton("Más información", Modifier.weight(1f), Icons.Outlined.Info) { nav.detail(t.id) }
            }
        }
    }
}
