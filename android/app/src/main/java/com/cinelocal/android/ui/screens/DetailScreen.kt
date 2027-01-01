@file:OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
package com.cinelocal.android.ui.screens

import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.outlined.CheckCircleOutline
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ArrowDropDown
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.BookmarkBorder
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.DownloadDone
import androidx.compose.material.icons.rounded.Downloading
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.MoreVert
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Replay
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil.compose.AsyncImage
import com.cinelocal.android.Nav
import com.cinelocal.android.core.DlSummary
import com.cinelocal.android.core.Lists
import com.cinelocal.android.core.DownloadIndex
import com.cinelocal.android.core.Episode
import com.cinelocal.android.core.Space
import com.cinelocal.android.core.LbEntry
import com.cinelocal.android.core.Letterboxd
import com.cinelocal.android.core.Progress
import com.cinelocal.android.core.Title
import com.cinelocal.android.core.Versions
import com.cinelocal.android.data.Tmdb
import com.cinelocal.android.repo
import com.cinelocal.android.ui.SeriesMode
import com.cinelocal.android.core.DlState
import com.cinelocal.android.ui.SeriesState
import com.cinelocal.android.ui.airDay
import com.cinelocal.android.ui.comingEpisodes
import com.cinelocal.android.ui.epMeta
import com.cinelocal.android.ui.inDays
import com.cinelocal.android.ui.nextAir
import com.cinelocal.android.ui.fmtDateShort
import com.cinelocal.android.ui.fmtLeft
import com.cinelocal.android.ui.fmtRuntime
import com.cinelocal.android.ui.fraction
import com.cinelocal.android.ui.isWatched
import com.cinelocal.android.ui.lbOf
import com.cinelocal.android.ui.seriesState
import com.cinelocal.android.ui.offlineSeriesState
import com.cinelocal.android.ui.seenEpisodes
import com.cinelocal.android.ui.episodePaths
import com.cinelocal.android.ui.components.ActionIcon
import com.cinelocal.android.ui.components.ListSheet
import com.cinelocal.android.ui.components.DlActions
import com.cinelocal.android.ui.components.DlMenuItems
import com.cinelocal.android.ui.components.DlTarget
import com.cinelocal.android.ui.components.DownloadRing
import com.cinelocal.android.core.MediaInfo
import com.cinelocal.android.core.TrackPick
import com.cinelocal.android.core.Tracks
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.ExpandMore
import com.cinelocal.android.ui.components.EpisodeDownloadIcon
import com.cinelocal.android.ui.components.dlStatusText
import com.cinelocal.android.ui.components.rememberDlActions
import com.cinelocal.android.ui.components.rememberDlIndex
import com.cinelocal.android.ui.components.AppMenu
import com.cinelocal.android.ui.components.AppMenuItem
import com.cinelocal.android.ui.components.Artwork
import com.cinelocal.android.ui.components.EmptyState
import com.cinelocal.android.ui.components.LbDots
import com.cinelocal.android.ui.components.PillChip
import com.cinelocal.android.ui.components.PlayRing
import com.cinelocal.android.ui.components.PrimaryButton
import com.cinelocal.android.ui.components.ProgressBar
import com.cinelocal.android.ui.components.SearchField
import com.cinelocal.android.ui.components.SecondaryButton
import com.cinelocal.android.ui.components.TextAction
import com.cinelocal.android.ui.components.TextTabs
import com.cinelocal.android.ui.components.cardShape
import com.cinelocal.android.ui.components.posterHairline
import com.cinelocal.android.ui.components.tapFade
import com.cinelocal.android.ui.components.tapRow
import com.cinelocal.android.ui.components.tapScale
import com.cinelocal.android.ui.theme.CL
import com.cinelocal.android.ui.theme.Display
import com.cinelocal.android.ui.theme.Dur
import com.cinelocal.android.ui.theme.TNUM
import com.cinelocal.android.ui.theme.TextFont
import com.cinelocal.android.ui.theme.rememberMotionEnabled
import kotlinx.coroutines.launch
import com.cinelocal.android.ui.title
import com.cinelocal.android.ui.seasonLabel
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.draw.drawBehind
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.FlowRow

private const val HEADER_RATIO = 1.3f     // 390 × 300 del mockup
private const val SERIES_RATIO = 1.7f     // 390 × 230

@Composable
fun DetailScreen(id: String, nav: Nav) {
    val repo = LocalContext.current.repo
    val titles by repo.titles.collectAsStateWithLifecycle()
    val progress by repo.progress.flow.collectAsStateWithLifecycle()
    val user by repo.userState.flow.collectAsStateWithLifecycle()
    val lbById by repo.lbById.collectAsStateWithLifecycle()
    val t = titles.firstOrNull { it.id == id }
    if (t == null) {
        EmptyState("No encontrado", "Este título ya no está en la biblioteca.", "Volver") { nav.back() }
        return
    }
    val m = t.meta
    val inWl = repo.inWatchlist(t, user.lists)
    val inLists = Lists.containsTitle(user.lists.filter { it.id != Lists.WATCHLIST }, t)
    var showLists by remember { mutableStateOf(false) }
    val watched = isWatched(t, progress)
    var identifying by remember { mutableStateOf(false) }
    var tagging by remember { mutableStateOf(false) }
    val ratings by repo.ratings.collectAsStateWithLifecycle()
    var rating by remember { mutableStateOf(false) }
    val coming = remember(t) { if (t.isMovie) emptyList() else comingEpisodes(t.meta, t.item.episodes) }
    var collecting by remember { mutableStateOf(false) }
    // con CineLocal Server, corregir es de los administradores y de los moderadores del NAS en el que está
    val me by repo.me.collectAsStateWithLifecycle()
    val server = repo.settings.flow.collectAsStateWithLifecycle().value.server
    val firstPath = if (t.isMovie) t.item.path else t.item.episodes.firstOrNull()?.path.orEmpty()
    val canFix = !server || me?.admin == true || me?.mod.orEmpty().any { firstPath.startsWith(it.trimEnd('/') + "/") }

    val dlIndex by rememberDlIndex()
    val offline by repo.offline.collectAsStateWithLifecycle()
    // sin conexión con el PC, el botón principal ofrece el episodio descargado que de verdad se reproducirá
    val st = if (t.isMovie) null else seriesState(t, progress).let { s ->
        if (offline) offlineSeriesState(t, s, progress) { dlIndex.get(it)?.state == DlState.DONE } else s
    }
    var season by rememberSaveable(id) { mutableStateOf(st?.ep?.season ?: t.item.seasons.firstOrNull() ?: 1) }
    val canPlayFromStart = t.isMovie || t.item.episodes.isNotEmpty()
    // con varias versiones, la elegida: de ella son el botón, su progreso y la descarga
    var versionId by rememberSaveable(id) { mutableStateOf<String?>(null) }
    val version = t.item.versions.firstOrNull { it.id == versionId } ?: Versions.current(t.item, progress)
    val tv = remember(t, version) { Versions.only(t, version) }
    // las pistas del vídeo elegido (con el servidor), para escoger audio y subtítulos antes de reproducir
    val videoId = version?.id ?: t.item.id
    val tracksInfo by androidx.compose.runtime.produceState<MediaInfo?>(null, videoId, t.isMovie, offline) {
        value = null
        if (t.isMovie && server && !offline) value = repo.mediaInfo(videoId)?.let { i ->
            // los archivos de al lado que la app no conoce no se pueden poner
            i.copy(subs = i.subs.filter { s -> !s.key.startsWith("x") || (s.key.drop(1).toIntOrNull() ?: 99) < tv.item.subs.size })
        }
    }
    var audioPick by rememberSaveable(id, videoId) { mutableStateOf<Int?>(null) }
    var subPick by rememberSaveable(id, videoId) { mutableStateOf<String?>(null) }
    val tracks = TrackPick(audioPick, subPick).takeIf { audioPick != null || subPick != null }
    val playFromStart = { nav.play(t.id, st?.ep?.id, fromStart = true, version = version?.id, tracks = tracks) }
    val recs = repo.social.collectAsStateWithLifecycle().value.recs.filter { it.entry.key in Lists.keysOf(t) }
    var recommending by remember { mutableStateOf(false) }

    val dla = rememberDlActions()

    val listState = rememberLazyListState()
    val density = LocalDensity.current
    val headerPx = with(density) { (LocalConfiguration.current.screenWidthDp.dp / HEADER_RATIO).toPx() }
    // la barra se rellena justo cuando el logotipo de la cabecera llega a ella (sin superponerse)
    val barPx = with(density) { WindowInsets.statusBars.getTop(density) + 56.dp.toPx() }
    val rampPx = with(density) { 96.dp.toPx() }
    val barTarget by remember(headerPx, barPx) {
        derivedStateOf {
            if (listState.firstVisibleItemIndex > 0) 1f
            else ((listState.firstVisibleItemScrollOffset - (headerPx - barPx - rampPx)) / rampPx).coerceIn(0f, 1f)
        }
    }
    val bar by animateFloatAsState(barTarget, tween(Dur.fast), label = "bar")

    if (showLists) ListSheet(Lists.entryOf(t), t.id) { showLists = false }

    Box(Modifier.fillMaxSize()) {
        LazyColumn(Modifier.fillMaxSize(), state = listState, contentPadding = PaddingValues(bottom = 32.dp)) {
            item(key = "header") { Header(t, listState, bar) }
            item(key = "info") {
                Column(Modifier.padding(start = 20.dp, end = 20.dp, top = 12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    // etiquetas propias y, para quien corrige, «+ Etiqueta» (como el mockup)
                    if (t.item.tags.isNotEmpty() || (server && canFix)) FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        t.item.tags.forEach { TagPill(it) }
                        if (server && canFix) AddTagPill { tagging = true }
                    }
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp), itemVerticalAlignment = Alignment.CenterVertically) {
                        MetaLine(t)
                        m?.tmdbId?.let { AwardsButton(if (t.isMovie) "movie" else "series", it, t.year, nav) }
                    }
                    if (recs.isNotEmpty()) RecommendedLine(recs)
                    lbOf(t, lbById)?.let { LbLine(it, nav) }
                    ratings.all[Lists.entryOf(t).key]?.takeIf { server }?.let { r -> MyRating(r.show(ratings.scale)) { rating = true } }

                    if (t.isMovie) {
                        if (t.item.versions.isNotEmpty()) FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            t.item.versions.forEach { v -> PillChip(v.label, v.id == version?.id) { versionId = v.id } }
                        }
                        tracksInfo?.let { i -> TrackPickers(i, audioPick, subPick, { audioPick = it }) { subPick = it } }
                        PlayButtons(tv, progress, st, nav, version = version?.id, tracks = tracks)
                        Row(Modifier.fillMaxWidth().padding(top = 4.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                            ActionIcon(if (inWl) Icons.Rounded.Bookmark else Icons.Rounded.BookmarkBorder, "Watchlist", on = inWl) { repo.toggleWatchlist(t) }
                            ActionIcon(if (inLists) Icons.Rounded.Check else Icons.Rounded.Add, "Lista", on = inLists) { showLists = true }
                            ActionIcon(Icons.Rounded.Check, "Vista", on = watched) { repo.markWatched(listOf(t.item.path), !watched) }
                            ActionIcon(Icons.Rounded.Replay, "Desde 0") { playFromStart() }
                            DownloadAction(tv, dlIndex, dla)
                        }
                    } else {
                        // serie: el botón y, al lado, watchlist y lista (sin rótulo)
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Box(Modifier.weight(1f)) { PlayButtons(t, progress, st, nav, bar = false) }
                            RoundIcon(if (inWl) Icons.Rounded.Bookmark else Icons.Rounded.BookmarkBorder, "Watchlist", inWl) { repo.toggleWatchlist(t) }
                            RoundIcon(if (inLists) Icons.Rounded.Check else Icons.Rounded.Add, "Guardar en lista", inLists) { showLists = true }
                        }
                        if (st?.mode == SeriesMode.RESUME && st.p != null) ProgressLine(fraction(st.p))
                        nextAir(coming)?.let { NextAirLine(it) }
                    }

                    if (t.isMovie) About(t, nav)
                    if (m == null) Text(
                        if (repo.settings.value.tmdbKey.isBlank()) "Pon una API key de TMDB en Ajustes para ver carátulas y sinopsis."
                        else "Sin datos de TMDB para «${t.item.title}». Usa ··· → Corregir coincidencia.",
                        color = CL.text3, style = MaterialTheme.typography.bodyMedium
                    )
                }
            }
            if (t.isMovie) {
            if (m?.cast?.isNotEmpty() == true) {
                    item(key = "castH") { BlockTitle("Reparto") }
                    item(key = "cast") {
                        LazyRow(contentPadding = PaddingValues(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                            items(m.cast) { c -> CastCard(c.name, c.character, c.photo) { nav.person(c.name) } }
                        }
                    }
                }
            }
            if (!t.isMovie) {
                item(key = "epsH") {
                    Spacer(Modifier.height(14.dp))
                    SeasonTabs(t, season, progress, { season = it }) { paths, w -> repo.markWatched(paths, w) }
                    SeasonDownloadRow(t, season, dlIndex, dla)
                }
                val eps = t.item.episodes.filter { it.season == season }
                val seen = seenEpisodes(t, progress)
                itemsIndexed(eps, key = { _, e -> e.id }) { i, e ->
                    // visto si se ha visto cualquiera de sus versiones
                    val p = progress[e.path]
                    val shown = if ((e.season to e.episode) in seen && p?.watched != true) Progress(0.0, p?.dur ?: 0.0, true, p?.at ?: 0) else p
                    EpisodeRow(
                        t, e, shown, onPlay = { nav.play(t.id, e.id, explicit = true) },
                        // con todas sus versiones (dos archivos del mismo episodio)
                        onToggleWatched = { repo.markWatched(episodePaths(t, e), (e.season to e.episode) !in seenEpisodes(t, progress)) }
                    ) {
                        val target = remember(t, e) { DlTarget(t, listOf(e), "${e.label} de «${t.name}»") }
                        EpisodeDownloadIcon(target, DlSummary.of(target.paths, dlIndex), dla)
                    }
                }
                // los que faltan por salir, con su fecha
                val soon = coming.filter { it.episode != null }
                if (soon.isNotEmpty()) {
                    item(key = "soonH") { BlockTitle("Próximos episodios") }
                    itemsIndexed(soon, key = { _, c -> "soon-${c.season}-${c.episode}" }) { i, c -> ComingRow(c, i > 0) }
                }
                item(key = "about") { About(t, nav, Modifier.padding(start = 20.dp, end = 20.dp, top = 20.dp)) }
                if (m?.cast?.isNotEmpty() == true) {
                    item(key = "castH") { BlockTitle("Reparto") }
                    item(key = "cast") {
                        LazyRow(contentPadding = PaddingValues(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                            items(m.cast) { c -> CastCard(c.name, c.character, c.photo) { nav.person(c.name) } }
                        }
                    }
                }
            }
        }

        // barra superior flotante: se rellena al pasar la cabecera y muestra el título
        Box(Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.statusBars).padding(top = 56.dp).height(1.dp).background(CL.line.copy(alpha = CL.line.alpha * bar)))
        Row(
            Modifier.fillMaxWidth().background(CL.bg.copy(alpha = .96f * bar))
                .windowInsetsPadding(WindowInsets.statusBars).height(56.dp).padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            FloatingIcon(Icons.AutoMirrored.Rounded.ArrowBack, "Volver", bar) { nav.back() }
            Text(
                t.name, Modifier.weight(1f).padding(horizontal = 12.dp)
                    .graphicsLayer { alpha = bar; translationY = (1 - bar) * 8.dp.toPx() },
                style = MaterialTheme.typography.titleMedium, color = CL.text, maxLines = 1,
                overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center
            )
            var menu by remember { mutableStateOf(false) }
            FloatingIcon(Icons.Rounded.MoreVert, "Más", bar) { menu = true }
            if (menu) {
                val acts = buildList {
                    if (canFix) add(SheetAction(SheetIcons.fix, "Corregir emparejamiento", "Si TMDB ha puesto la que no es") { menu = false; identifying = true })
                    if (server && canFix) add(SheetAction(SheetIcons.poster, "Cambiar carátula") { menu = false; nav.posters(t.id) })
                    if (server && me?.admin == true) add(SheetAction(SheetIcons.collection, "Añadir a una colección") { menu = false; collecting = true })
                    if (server && me?.social == true) add(SheetAction(Icons.AutoMirrored.Rounded.Send, "Recomendar…", "A otros usuarios de CineLocal") { menu = false; recommending = true })
                    if (canPlayFromStart) add(SheetAction(SheetIcons.fromStart, "Reproducir desde el principio") { menu = false; playFromStart() })
                    if (!t.isMovie) {
                        add(SheetAction(SheetIcons.watched, if (watched) "Marcar la serie como no vista" else "Marcar la serie como vista") {
                            menu = false; repo.markWatched(t.item.episodes.map { it.path }, !watched)
                        })
                        if (t.item.episodes.isNotEmpty()) {
                            val seasonEps = t.item.episodes.filter { it.season == season }
                            if (t.item.seasons.size > 1 && seasonEps.isNotEmpty()) add(SheetAction(SheetIcons.download, "Descargar la temporada $season al móvil") {
                                menu = false; dla.start(DlTarget(t, seasonEps, "Temporada $season de «${t.name}»"))
                            })
                            add(SheetAction(SheetIcons.download, "Descargar la serie completa al móvil") {
                                menu = false; dla.start(DlTarget(t, t.item.episodes, "«${t.name}» completa"))
                            })
                        }
                    }
                }
                TitleSheet(t, canTag = server && canFix, actions = acts, onAddTag = { menu = false; tagging = true }) { menu = false }
            }
        }
    }

    // con versiones, se corrige la elegida (la otra se queda como está)
    if (identifying) IdentifyDialog(version?.let { tv.copy(item = tv.item.copy(id = it.id)) } ?: t) { identifying = false }
    if (rating) RatingDialog(t) { rating = false }
    if (collecting) CollectionPickSheet(t) { collecting = false }
    if (recommending) RecommendSheet(Lists.entryOf(t)) { recommending = false }
    if (tagging) TagsDialog(t.id, t.item.tags) { tagging = false }
}

/** Botón redondo de 40 dp sobre la imagen; su fondo desaparece cuando la barra ya es opaca */
@Composable
private fun FloatingIcon(icon: androidx.compose.ui.graphics.vector.ImageVector, desc: String, bar: Float, onClick: () -> Unit) {
    Box(
        Modifier.size(48.dp).tapFade(onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Box(Modifier.size(40.dp).clip(CircleShape).background(CL.veil(0.45f * (1 - bar))), contentAlignment = Alignment.Center) {
            Icon(icon, desc, Modifier.size(24.dp), tint = CL.text)
        }
    }
}

@Composable
private fun Header(t: Title, listState: LazyListState, bar: Float) {
    val m = t.meta
    val motion = rememberMotionEnabled()
    var h by remember { mutableFloatStateOf(1f) }
    fun off() = if (listState.firstVisibleItemIndex == 0) listState.firstVisibleItemScrollOffset.toFloat() else h
    Box(Modifier.fillMaxWidth().aspectRatio(if (t.isMovie) HEADER_RATIO else SERIES_RATIO).clipToBounds().onSizeChanged { h = it.height.toFloat().coerceAtLeast(1f) }) {
        Box(Modifier.fillMaxSize().graphicsLayer {
            val o = off()
            if (motion) translationY = o * 0.45f
            alpha = 1f - (o / h).coerceIn(0f, 1f) * 0.6f
        }) { Artwork(m?.backdrop ?: m?.poster, t.name, null, Modifier.fillMaxSize(), placeholderSize = 28) }
        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0f to CL.veil(0.55f), 0.25f to Color.Transparent)))
        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0.4f to Color.Transparent, 0.75f to CL.bg.copy(alpha = .55f), 0.98f to CL.bg)))
        Box(Modifier.align(Alignment.BottomStart).padding(horizontal = 20.dp).graphicsLayer { alpha = 1f - bar }) {
            if (m?.logo != null) AsyncImage(
                m.logo, t.name, Modifier.widthIn(max = 260.dp).heightIn(max = 96.dp),
                contentScale = ContentScale.Fit, alignment = Alignment.BottomStart
            )
            else Text(t.name, style = MaterialTheme.typography.displaySmall.copy(fontSize = if (t.isMovie) 30.sp else 32.sp, lineHeight = 34.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = (-0.6).sp), color = CL.text, maxLines = 3, overflow = TextOverflow.Ellipsis)
        }
    }
}

/** Sinopsis y créditos («Dirección: …», «Reparto: …») */
@Composable
private fun About(t: Title, nav: Nav, modifier: Modifier = Modifier) {
    val m = t.meta
    Column(modifier, verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Overview(m?.overview ?: "Sin sinopsis.", Modifier.padding(top = 4.dp))
        val cast = m?.cast.orEmpty().take(3).map { it.name }
        if (m?.director != null || m?.creators != null || !m?.writers.isNullOrEmpty() || cast.isNotEmpty()) Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            m?.director?.let { Credit("Dirección", it.split(",").map(String::trim)) { name -> nav.director(name) } }
            // quien también la dirige, a su página de director
            m?.writers?.takeIf { it.isNotEmpty() }?.let { ws ->
                Credit("Guion", ws.map { it.name }) { name ->
                    val w = ws.first { it.name == name }
                    if (m.directors.any { it.id == w.id && w.id != null }) nav.director(name, w.id) else nav.writer(name, w.id)
                }
            }
            m?.creators?.let { Credit("Creada por", it.split(",").map(String::trim), null) }
            if (cast.isNotEmpty()) Credit("Reparto", cast) { name -> nav.person(name) }
        }
    }
}

/** «2001 · 2 h 59 min · Aventura, Fantasía · ★ 8,5» (la nota en blanco), como el mockup */
@Composable
private fun MetaLine(t: Title) {
    val m = t.meta
    val parts = mutableListOf<String>()
    t.year?.let { y -> parts += if (m?.endYear != null && m.endYear != y) "$y–${m.endYear}" else "$y" }
    if (t.isMovie) fmtRuntime(m?.runtime).takeIf { it.isNotEmpty() }?.let { parts += it }
    else t.item.seasons.size.let { n -> parts += if (n == 1) "1 temporada" else "$n temporadas" }
    m?.genres.orEmpty().take(2).joinToString(", ").takeIf { it.isNotEmpty() }?.let { parts += it }
    m?.certification?.takeIf { it.isNotBlank() }?.let { parts += "+$it".replace("++", "+") }
    Text(
        buildAnnotatedString {
            append(parts.joinToString(" · "))
            m?.rating?.let {
                if (parts.isNotEmpty()) append(" · ")
                withStyle(SpanStyle(color = CL.text, fontWeight = FontWeight.SemiBold)) { append("★ " + String.format(java.util.Locale("es", "ES"), "%.1f", it)) }
            }
        },
        style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.5.sp, fontFeatureSettings = TNUM), color = CL.text2
    )
}

/** «+ Etiqueta» con borde discontinuo */
@Composable
internal fun AddTagPill(onClick: () -> Unit) {
    val c = Color(0x4DFFFFFF)
    Text(
        "+ Etiqueta",
        Modifier.tapFade(onClick = onClick).drawBehind {
            drawRoundRect(c, cornerRadius = androidx.compose.ui.geometry.CornerRadius(5.dp.toPx()), style = androidx.compose.ui.graphics.drawscope.Stroke(
                width = 1.dp.toPx(), pathEffect = androidx.compose.ui.graphics.PathEffect.dashPathEffect(floatArrayOf(4.dp.toPx(), 3.dp.toPx()))
            ))
        }.padding(horizontal = 9.dp, vertical = 3.dp),
        style = MaterialTheme.typography.labelMedium.copy(fontSize = 12.sp), color = CL.text2
    )
}

/** Barra de 3 dp con el degradado y esquinas redondas, debajo del botón de continuar */
@Composable
private fun ProgressLine(f: Float) {
    Box(Modifier.fillMaxWidth().height(3.dp).clip(RoundedCornerShape(2.dp)).background(Color(0x26FFFFFF))) {
        Box(Modifier.fillMaxWidth(f).height(3.dp).background(com.cinelocal.android.ui.theme.BrandGradientH))
    }
}

/** Botón redondo sin rótulo (los de al lado de «Continuar» en las series) */
@Composable
private fun RoundIcon(icon: androidx.compose.ui.graphics.vector.ImageVector, desc: String, on: Boolean, onClick: () -> Unit) {
    Box(
        Modifier.size(48.dp).clip(CircleShape).then(
            if (on) Modifier.background(com.cinelocal.android.ui.theme.BrandGradient)
            else Modifier.background(Color(0x8014141C)).border(2.dp, Color(0x73FFFFFF), CircleShape)
        ).tapFade(onClick = onClick),
        contentAlignment = Alignment.Center
    ) { Icon(icon, desc, Modifier.size(22.dp), tint = Color.White) }
}

@Composable
private fun PlayButtons(t: Title, progress: Map<String, Progress>, st: SeriesState?, nav: Nav, bar: Boolean = true, version: String? = null, tracks: TrackPick? = null) {
    if (t.isMovie) {
        val p = if (version != null) Versions.own(progress[t.item.path]) else progress[t.item.path]
        val resume = p != null && !p.watched && p.pos > 30
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            PrimaryButton(if (resume) "Continuar · " + fmtLeft(p!!.dur - p.pos).replaceFirstChar { it.lowercase() } else "Reproducir", Modifier.fillMaxWidth(), Icons.Rounded.PlayArrow) { nav.play(t.id, version = version, tracks = tracks) }
            if (resume && bar) ProgressLine(fraction(p))
        }
    } else if (st != null) {
        val label = when (st.mode) {
            SeriesMode.START -> "Reproducir ${st.ep.label}"
            SeriesMode.RESUME -> "Continuar ${st.ep.label}"
            SeriesMode.NEXT -> "Siguiente ${st.ep.label}"
            SeriesMode.DONE -> "Volver a ver"
        }
        PrimaryButton(label, Modifier.fillMaxWidth(), if (st.mode == SeriesMode.DONE) Icons.Rounded.Replay else Icons.Rounded.PlayArrow) {
            nav.play(t.id, st.ep.id, fromStart = st.mode == SeriesMode.DONE)
        }
    }
}

/** «Audio: Español · 5.1» y «Subtítulos: Desactivados»: las pistas del vídeo, con lo que se pondrá marcado, para elegir otra */
@Composable
private fun TrackPickers(info: MediaInfo, audio: Int?, sub: String?, onAudio: (Int) -> Unit, onSub: (String) -> Unit) {
    if (info.audio.size < 2 && info.subs.isEmpty()) return
    val s = LocalContext.current.repo.settings.flow.collectAsStateWithLifecycle().value
    val auto = Tracks.auto(info, s.audioLang, s.subLang, s.subMode, audio)
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        if (info.audio.isNotEmpty()) TrackMenu("Audio", remember(info) { Tracks.audioLabels(info.audio) }, audio ?: auto.audio ?: 0, Modifier.weight(1f), onAudio)
        val keys = listOf(Tracks.OFF) + info.subs.map { it.key }
        TrackMenu("Subtítulos", remember(info) { listOf("Desactivados") + Tracks.subLabels(info.subs) }, keys.indexOf(sub ?: auto.sub).coerceAtLeast(0), Modifier.weight(1f)) { onSub(keys[it]) }
    }
}

@Composable
private fun TrackMenu(title: String, options: List<String>, selected: Int, modifier: Modifier, onPick: (Int) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box(modifier) {
        Row(
            Modifier.fillMaxWidth().tapFade(enabled = options.size > 1) { open = true }.background(CL.bg2, RoundedCornerShape(10.dp)).border(1.dp, CL.line, RoundedCornerShape(10.dp))
                .padding(start = 12.dp, end = 8.dp, top = 8.dp, bottom = 8.dp).semantics(mergeDescendants = true) {},
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(Modifier.weight(1f)) {
                Text(title, style = MaterialTheme.typography.labelMedium.copy(fontSize = 11.5.sp), color = CL.text3)
                Text(options.getOrElse(selected) { "" }, style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold), color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            if (options.size > 1) Icon(Icons.Rounded.ExpandMore, null, Modifier.size(20.dp), tint = CL.text2)
        }
        AppMenu(open, { open = false }) { options.forEachIndexed { i, o -> AppMenuItem(o, i == selected) { open = false; onPick(i) } } }
    }
}

/** Descargar la película al móvil: un botón redondo más (el anillo con el progreso mientras baja; con algo descargado, menú) */
@Composable
private fun DownloadAction(t: Title, index: DownloadIndex, a: DlActions) {
    val target = remember(t) { DlTarget(t, null, "«${t.name}»" + (t.item.version?.let { " ($it)" } ?: "")) }
    val s = DlSummary.of(target.paths, index)
    var menu by remember { mutableStateOf(false) }
    Box {
        Column(
            Modifier.width(64.dp).heightIn(min = 52.dp).tapFade { if (s.none) a.start(target) else menu = true }.padding(vertical = 4.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            val on = s.complete
            Box(
                Modifier.size(46.dp).clip(CircleShape).then(
                    if (on) Modifier.background(com.cinelocal.android.ui.theme.BrandGradient)
                    else Modifier.background(Color(0x8014141C)).border(2.dp, Color(0x73FFFFFF), CircleShape)
                ),
                contentAlignment = Alignment.Center
            ) {
                when {
                    s.failed > 0 && s.active == 0 -> Icon(Icons.Rounded.ErrorOutline, null, Modifier.size(22.dp), tint = CL.error)
                    s.downloading || s.paused > 0 -> DownloadRing(s.fraction, 26.dp, dim = !s.downloading)
                    s.complete -> Icon(Icons.Rounded.DownloadDone, null, Modifier.size(22.dp), tint = Color.White)
                    else -> Icon(Icons.Rounded.Download, null, Modifier.size(22.dp), tint = Color.White)
                }
            }
            Spacer(Modifier.height(6.dp))
            Text(
                when {
                    s.downloading -> "${s.percent} %"
                    s.paused > 0 -> "En pausa"
                    s.complete -> "Descargada"
                    else -> "Descargar"
                },
                style = MaterialTheme.typography.labelMedium.copy(fontSize = 11.5.sp, fontFeatureSettings = TNUM), color = CL.text2, maxLines = 1
            )
        }
        AppMenu(menu, { menu = false }) { DlMenuItems(target, s, a) { menu = false } }
    }
}

/** Debajo de las temporadas: "8 episodios · 3,2 GB" y descargar la temporada (o su estado) */
@Composable
private fun SeasonDownloadRow(t: Title, season: Int, index: DownloadIndex, a: DlActions) {
    val eps = t.item.episodes.filter { it.season == season }
    if (eps.isEmpty()) return
    val sname = seasonLabel(t, season)
    val target = remember(t, season) { DlTarget(t, eps, "$sname de «${t.name}»") }
    val s = DlSummary.of(target.paths, index)
    var menu by remember { mutableStateOf(false) }
    Row(Modifier.fillMaxWidth().padding(start = 20.dp, end = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(
            (if (eps.size == 1) "1 episodio" else "${eps.size} episodios") + " · " + Space.fmt(eps.sumOf { it.size }),
            Modifier.weight(1f), style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = TNUM), color = CL.text3
        )
        Box {
            Row(
                Modifier.heightIn(min = 48.dp).tapFade { if (s.none) a.start(target) else menu = true }.padding(horizontal = 12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                when {
                    s.downloading || s.paused > 0 -> DownloadRing(s.fraction, 18.dp, dim = !s.downloading)
                    s.complete -> Icon(Icons.Rounded.DownloadDone, null, Modifier.size(18.dp), tint = CL.accentText)
                    else -> Icon(Icons.Rounded.Download, null, Modifier.size(18.dp), tint = CL.accentText)
                }
                Text(
                    when {
                        s.none -> "Descargar temporada"
                        s.complete -> "Temporada descargada"
                        else -> dlStatusText(s).ifEmpty { "${s.done} de ${s.total} descargados" }
                    },
                    Modifier.padding(start = 6.dp),
                    style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp, fontFeatureSettings = TNUM),
                    color = if (s.complete) CL.text2 else CL.accentText
                )
            }
            AppMenu(menu, { menu = false }) { DlMenuItems(target, s, a) { menu = false } }
        }
    }
}

/** Franja de Letterboxd: "Tu nota ★★★★ ♥" y debajo "Vista el 28 ene 2024 · En tu watchlist"; al tocarla abre Letterboxd */
@Composable
private fun LbLine(lb: LbEntry, nav: Nav, modifier: Modifier = Modifier) {
    val f = lb.film
    val line2 = listOfNotNull(
        if (f.watched) (if (f.date != null) "Vista el ${fmtDateShort(f.date)}" else "Vista") else null,
        if (f.watchlist) "En tu watchlist" else null
    ).joinToString(" · ")
    if (f.rating == null && !f.liked && line2.isEmpty()) return
    Column(modifier.fillMaxWidth()) {
        Box(Modifier.fillMaxWidth().height(1.dp).background(CL.line))
        Row(
            Modifier.fillMaxWidth().then(if (f.url != null) Modifier.tapRow { nav.open(f.url!!) } else Modifier).padding(vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    LbDots(6.dp, 2.dp, Modifier.padding(end = 10.dp))
                    val label = when {
                        f.rating != null -> "Tu nota"
                        f.liked -> "Te gustó"
                        else -> "Letterboxd"
                    }
                    Text(label, style = MaterialTheme.typography.bodyMedium, color = CL.text2)
                    val st = TextStyle(fontFamily = TextFont, fontWeight = FontWeight.SemiBold, fontSize = 16.sp, letterSpacing = 0.5.sp)
                    if (f.rating != null) Text(Letterboxd.stars(f.rating), Modifier.padding(start = 8.dp), style = st, color = CL.lbGreen)
                    if (f.liked) Text("♥\uFE0E", Modifier.padding(start = 8.dp), style = st, color = CL.lbOrange)
                }
                if (line2.isNotEmpty()) Text(line2, Modifier.padding(top = 4.dp), style = MaterialTheme.typography.bodySmall, color = CL.text3)
            }
            if (f.url != null) Icon(Icons.AutoMirrored.Rounded.OpenInNew, "Abrir en Letterboxd", Modifier.size(16.dp), tint = CL.text3)
        }
        Box(Modifier.fillMaxWidth().height(1.dp).background(CL.line))
    }
}

/** Sinopsis: hasta 5 líneas con "Más" para desplegar */
@Composable
private fun Overview(text: String, modifier: Modifier = Modifier) {
    var expanded by rememberSaveable { mutableStateOf(false) }
    var overflows by remember { mutableStateOf(false) }
    Column(modifier.animateContentSize()) {
        Text(
            text, style = MaterialTheme.typography.bodyMedium.copy(fontSize = 14.sp, lineHeight = 21.sp), color = Color(0xFFD4D4DE),
            maxLines = if (expanded) Int.MAX_VALUE else 5, overflow = TextOverflow.Ellipsis,
            onTextLayout = { if (!expanded) overflows = it.hasVisualOverflow }
        )
        if (overflows && !expanded) Text(
            "Más", Modifier.padding(top = 2.dp).heightIn(min = 32.dp).tapFade { expanded = true }.padding(top = 6.dp),
            style = MaterialTheme.typography.labelMedium, color = CL.text
        )
    }
}

/** «Dirección: John Ford» / «Reparto: …»: rótulo gris y los nombres en blanco (cada uno lleva a su página) */
@Composable
private fun Credit(label: String, names: List<String>, onName: ((String) -> Unit)?) {
    val st = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp, lineHeight = 21.sp)
    FlowRow(verticalArrangement = Arrangement.Center) {
        Text("$label: ", style = st, color = Color(0xFF9A9AAC))
        names.filter { it.isNotEmpty() }.forEachIndexed { i, n ->
            Text(n, if (onName != null) Modifier.tapFade { onName(n) } else Modifier, style = st, color = CL.text)
            if (i < names.size - 1) Text(", ", style = st, color = Color(0xFF9A9AAC))
        }
    }
}

@Composable
private fun BlockTitle(text: String) = Text(
    text, Modifier.padding(start = 20.dp, end = 20.dp, top = 24.dp, bottom = 12.dp),
    style = MaterialTheme.typography.titleLarge.copy(fontSize = 17.sp, fontWeight = FontWeight.Bold), color = CL.text
)

/** «Tu nota ★★★★ · Cambiar» (se pone desde el menú de la carátula) */
@Composable
private fun MyRating(text: String, onChange: () -> Unit) {
    Row(Modifier.tapFade(onClick = onChange), verticalAlignment = Alignment.CenterVertically) {
        val st = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.5.sp)
        Text("Tu nota  ", style = st, color = CL.text2)
        Text(text, style = st.copy(fontWeight = FontWeight.SemiBold), color = Color(0xFFFBBF24))
        Text("  Cambiar", style = st, color = Color(0xFFC084FC))
    }
}

/** «Próximo episodio T1:E3 · domingo, 3 de enero · en 9 días» */
@Composable
private fun NextAirLine(n: com.cinelocal.android.ui.NextAir) = Text(
    buildAnnotatedString {
        withStyle(SpanStyle(color = CL.text, fontWeight = FontWeight.SemiBold)) { append(n.title) }
        append("  ${n.what} · ${n.day} · ")
        withStyle(SpanStyle(color = Color(0xFFC084FC), fontWeight = FontWeight.SemiBold)) { append(n.left.replace(' ', '\u00a0')) }
    },
    style = MaterialTheme.typography.bodyMedium.copy(fontSize = 14.sp, lineHeight = 20.sp), color = CL.text2
)

/** Un episodio que aún no ha salido: número, título y cuándo */
@Composable
private fun ComingRow(c: com.cinelocal.android.ui.ComingEpisode, line: Boolean) {
    if (line) Box(Modifier.padding(horizontal = 20.dp).fillMaxWidth().height(1.dp).background(Color(0x12FFFFFF)))
    Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(c.label, Modifier.width(64.dp), style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.sp, fontWeight = FontWeight.Bold), color = CL.text3)
        Column(Modifier.weight(1f)) {
            Text(c.meta.title ?: "Episodio ${c.episode}", style = MaterialTheme.typography.bodyMedium.copy(fontSize = 14.sp, fontWeight = FontWeight.SemiBold), color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(airDay(c.date), Modifier.padding(top = 2.dp), style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.5.sp), color = CL.text2)
        }
        Text(inDays(c.date), Modifier.padding(start = 12.dp), style = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp, fontWeight = FontWeight.SemiBold), color = Color(0xFFC084FC))
    }
}

/** Reparto: foto redonda (o las iniciales), nombre y personaje; al tocarlo, su página con lo que ha hecho */
@Composable
private fun CastCard(name: String, character: String?, photo: String?, onClick: () -> Unit) {
    Column(
        Modifier.width(76.dp).tapScale(0.96f, onClick = onClick).semantics(mergeDescendants = true) { role = Role.Button },
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        val box = Modifier.size(68.dp).clip(CircleShape)
        if (photo != null) Artwork(photo, name, null, box, placeholderSize = 14)
        else Box(box.background(CL.bg3), contentAlignment = Alignment.Center) {
            Text(
                name.split(' ').filter { it.isNotBlank() }.take(2).joinToString("") { it.take(1) }.uppercase(),
                style = TextStyle(fontFamily = Display, fontWeight = FontWeight.Bold, fontSize = 20.sp), color = CL.text2
            )
        }
        Text(name, Modifier.padding(top = 6.dp), style = MaterialTheme.typography.labelMedium.copy(fontSize = 12.sp, fontWeight = FontWeight.SemiBold), color = CL.text, maxLines = 2, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center)
        character?.let { Text(it, style = MaterialTheme.typography.bodySmall.copy(fontSize = 11.sp), color = Color(0xFF8A8A9C), maxLines = 1, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center) }
    }
}

/** Temporadas como pestañas «T1 T2 T3» y, a la derecha, «Marcar temporada» (o «Desmarcar» si ya está vista) */
@Composable
private fun SeasonTabs(t: Title, season: Int, progress: Map<String, Progress>, onPick: (Int) -> Unit, onMark: (List<String>, Boolean) -> Unit) {
    val seasons = t.item.seasons
    val eps = t.item.episodes.filter { it.season == season }
    val seen = seenEpisodes(t, progress)
    val all = eps.isNotEmpty() && eps.all { (it.season to it.episode) in seen }
    Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp), verticalAlignment = Alignment.CenterVertically) {
        TextTabs(
            seasons.map { if (it == 0) "Especiales" else "T$it" }, seasons.indexOf(season).coerceAtLeast(0), { onPick(seasons[it]) },
            Modifier.weight(1f).horizontalScroll(rememberScrollState())
        )
        if (eps.isNotEmpty()) Text(
            if (all) "Desmarcar temporada" else "Marcar temporada",
            Modifier.heightIn(min = 40.dp).tapFade { onMark(eps.map { it.path }, !all) }.padding(start = 8.dp, top = 10.dp, bottom = 10.dp),
            style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.5.sp), color = Color(0xFFC084FC)
        )
    }
}

/**
 * Episodio: miniatura de 120 × 68 (✓ verde si está visto, barra si está a medias), «4  Título» y «58 min · quedan 21 min»,
 * y la descarga. Tocar reproduce; mantener pulsado marca o desmarca como visto.
 */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
private fun EpisodeRow(
    t: Title, e: Episode, p: Progress?, onPlay: () -> Unit, onToggleWatched: () -> Unit,
    download: @Composable () -> Unit
) {
    val em = epMeta(t, e)
    val w = p?.watched == true
    Row(
        Modifier.fillMaxWidth().combinedClickable(interactionSource = null, indication = null, onLongClick = onToggleWatched, onClick = onPlay)
            .padding(start = 20.dp, end = 8.dp, top = 6.dp, bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(Modifier.size(width = 120.dp, height = 68.dp).clip(RoundedCornerShape(6.dp)).posterHairline()) {
            Artwork(em?.still ?: t.meta?.backdrop, e.label, null, Modifier.fillMaxSize(), placeholderSize = 12)
            if (w) Box(Modifier.align(Alignment.TopEnd).padding(5.dp).size(20.dp).clip(CircleShape).background(Color(0xB3000000)), contentAlignment = Alignment.Center) {
                Icon(Icons.Rounded.Check, "Visto", Modifier.size(14.dp), tint = Color(0xFF22C55E))
            }
            if (p != null && !p.watched && p.pos > 0) ProgressBar(fraction(p), Modifier.align(Alignment.BottomStart).fillMaxWidth())
        }
        Column(Modifier.weight(1f).padding(start = 12.dp)) {
            Text(
                buildAnnotatedString {
                    withStyle(SpanStyle(color = Color(0xFF8A8A9C))) { append("${e.episode}  ") }
                    append(em?.title ?: e.fileName)
                },
                style = MaterialTheme.typography.bodyMedium.copy(fontSize = 14.sp, fontWeight = FontWeight.SemiBold), color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis
            )
            val left = if (p != null && !p.watched && p.pos > 30) fmtLeft(p.dur - p.pos).replaceFirstChar { it.lowercase() } else null
            Text(
                listOfNotNull(fmtRuntime(em?.runtime).ifEmpty { null }, left).joinToString(" · ").ifEmpty { e.label },
                Modifier.padding(top = 3.dp), style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.sp), color = Color(0xFF8A8A9C)
            )
        }
        download()
    }
}

/** Corregir coincidencia: buscar en TMDB y elegir el resultado correcto (se recuerda al reescanear) */
@Composable
internal fun IdentifyDialog(t: Title, onClose: () -> Unit) {
    val repo = LocalContext.current.repo
    val scope = rememberCoroutineScope()
    var query by remember { mutableStateOf(t.item.title) }
    var results by remember { mutableStateOf<List<Tmdb.SearchResult>?>(null) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val type = if (t.isMovie) "movie" else "series"

    fun search() = scope.launch {
        busy = true; error = null
        try { results = repo.searchTmdb(type, query, null) } catch (e: Exception) { error = e.message }
        busy = false
    }
    LaunchedEffect(Unit) { search() }

    AlertDialog(
        onDismissRequest = onClose,
        containerColor = CL.bg4, shape = RoundedCornerShape(8.dp), tonalElevation = 0.dp,
        confirmButton = { TextAction("Cerrar", onClick = onClose) },
        title = { Text("Corregir coincidencia", style = MaterialTheme.typography.headlineSmall, color = CL.text) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    SearchField(query, { query = it }, Modifier.weight(1f), placeholder = "Título", onSearch = { search() })
                    TextAction("Buscar", CL.accentText) { search() }
                }
                if (busy) LinearProgressIndicator(
                    modifier = Modifier.fillMaxWidth().height(2.dp), color = CL.accent, trackColor = Color.Transparent, gapSize = 0.dp
                ) else Spacer(Modifier.height(2.dp))
                error?.let { Text(it, color = CL.error, style = MaterialTheme.typography.bodyMedium) }
                androidx.compose.foundation.lazy.LazyColumn(Modifier.height(320.dp)) {
                    items(results.orEmpty()) { r ->
                        Row(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(4.dp)).tapRow {
                                scope.launch {
                                    busy = true
                                    try { repo.identify(t.id, r.id); onClose() } catch (e: Exception) { error = e.message }
                                    busy = false
                                }
                            }.padding(vertical = 6.dp, horizontal = 4.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Artwork(r.poster, r.title, null, Modifier.width(46.dp).aspectRatio(2f / 3f).clip(cardShape), placeholderSize = 10)
                            Column(Modifier.padding(start = 10.dp)) {
                                Text(r.title + (r.year?.let { " ($it)" } ?: ""), style = MaterialTheme.typography.titleMedium, color = CL.text)
                                if (r.originalTitle != null && r.originalTitle != r.title) Text(r.originalTitle, style = MaterialTheme.typography.bodySmall, color = CL.text3)
                            }
                        }
                    }
                }
            }
        }
    )
}
