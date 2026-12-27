package com.cinelocal.android.ui.screens

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Bedtime
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Flag
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.LocalFireDepartment
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.Replay
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.Tv
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.cinelocal.android.Nav
import com.cinelocal.android.core.Goal
import com.cinelocal.android.core.LbEntry
import com.cinelocal.android.core.Letterboxd
import com.cinelocal.android.core.Lists
import com.cinelocal.android.core.Profile
import com.cinelocal.android.core.ProfileAch
import com.cinelocal.android.core.ProfileEntry
import com.cinelocal.android.core.Profiles
import com.cinelocal.android.core.Rating
import com.cinelocal.android.core.Title
import com.cinelocal.android.data.Tmdb
import com.cinelocal.android.repo
import com.cinelocal.android.ui.components.Artwork
import com.cinelocal.android.ui.components.CardTarget
import com.cinelocal.android.ui.components.EmptyState
import com.cinelocal.android.ui.components.LbDots
import com.cinelocal.android.ui.components.LocalCardMenu
import com.cinelocal.android.ui.components.MainTopBar
import com.cinelocal.android.ui.components.MenuIcon
import com.cinelocal.android.ui.components.RequestSheet
import com.cinelocal.android.ui.components.ScanRefreshBox
import com.cinelocal.android.ui.components.SearchField
import com.cinelocal.android.ui.components.SmallButton
import com.cinelocal.android.ui.components.UserAvatar
import com.cinelocal.android.ui.components.posterHairline
import com.cinelocal.android.ui.components.tapFade
import com.cinelocal.android.ui.components.tapRow
import com.cinelocal.android.ui.components.tapScale
import com.cinelocal.android.ui.theme.BrandGradient
import com.cinelocal.android.ui.theme.BrandGradientH
import com.cinelocal.android.ui.theme.CL
import com.cinelocal.android.ui.theme.TNUM
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlin.math.roundToInt

private val SIDE = 20.dp
private val grey = Color(0xFF8A8A9C)
private val art = RoundedCornerShape(8.dp)

/** Lo que tienes, por su clave («movie:603» o «id:…»): los perfiles llevan muchos títulos y se busca cada uno */
internal class OwnedIndex(titles: List<Title>) {
    private val byKey = HashMap<String, Title>().apply {
        for (t in titles) { put("id:" + t.id, t); t.meta?.tmdbId?.let { put((if (t.isMovie) "movie:" else "series:") + it, t) } }
    }
    fun of(e: ProfileEntry): Title? = e.tmdbId?.let { byKey["${e.type}:$it"] } ?: e.id?.let { byKey["id:$it"] }
}

@Composable
internal fun rememberOwned(): OwnedIndex {
    val titles by LocalContext.current.repo.titles.collectAsStateWithLifecycle()
    return remember(titles) { OwnedIndex(titles) }
}

/** Mandar un cambio del perfil; si falla, el motivo sale abajo */
internal suspend fun com.cinelocal.android.data.Repository.profileEdit(now: ((Profile) -> Profile)? = null, block: com.cinelocal.android.data.CineServer.() -> Profile): Boolean {
    val e = attempt { editProfile(now, block) }
    if (e != null) say("No se ha podido guardar: $e")
    return e == null
}

/**
 * El perfil (server/profile.js, como en la web): foto, nombre y frase sobre su fondo, las cifras del año, las películas y
 * series favoritas, lo último visto, los objetivos, sus mejores notas, las listas que enseña, su año, los logros, sus
 * Wrapped y los perfiles de los demás. [user] null: el propio, que se edita y tiene arriba el menú con los ajustes.
 */
@Composable
fun ProfileScreen(user: String?, nav: Nav) {
    val repo = LocalContext.current.repo
    val scope = rememberCoroutineScope()
    val own by repo.profile.flow.collectAsStateWithLifecycle()
    val others by repo.others.collectAsStateWithLifecycle()
    val people by repo.people.collectAsStateWithLifecycle()
    val name = user?.lowercase()
    val mine = name == null || name == own.user
    val p = if (mine) own.takeIf { it.user.isNotEmpty() } else others[name]
    var error by remember { mutableStateOf<String?>(null) }
    fun load() { scope.launch { error = attempt { repo.loadProfile(name) } } }
    // al abrirlo y al volver (de ver algo, de editar…); mientras llega se ve lo que había
    LifecycleResumeEffect(name) { load(); onPauseOrDispose {} }

    var sheet by remember { mutableStateOf<LbEntry?>(null) }
    val owned = rememberOwned()
    val list = rememberLazyListState()
    val density = LocalDensity.current
    val top = with(density) { WindowInsets.statusBars.getTop(density).toDp() }
    val solid by remember { derivedStateOf { if (list.firstVisibleItemIndex > 0) 1f else (list.firstVisibleItemScrollOffset / with(density) { 170.dp.toPx() }).coerceIn(0f, 1f) } }
    val open: (ProfileEntry) -> Unit = { e ->
        val t = owned.of(e)
        if (t != null) nav.detail(t.id) else if (e.tmdbId != null) sheet = Lists.asLbEntry(e.asList())
    }

    val page = @Composable {
        if (p == null) Column(Modifier.fillMaxSize().padding(top = 56.dp + top)) {
            error?.let { EmptyState("No se puede abrir el perfil", "", "Reintentar", error = true, detail = it) { error = null; load() } }
                ?: Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator(Modifier.size(28.dp), strokeWidth = 2.5.dp, color = CL.accent, trackColor = Color.Transparent) }
        } else LazyColumn(Modifier.fillMaxSize(), state = list, contentPadding = PaddingValues(bottom = 32.dp)) {
            item(key = "head") { Head(p, nav, top) { open(it) } }
            item(key = "stats") { Stats(p) }
            for (type in listOf("movie", "series")) if (p.mine || p.favs(type).any { it != null }) item(key = "fav-$type") { Favorites(p, type, owned, open) }
            item(key = "recent") { Recent(p, owned, open) }
            if (p.mine || p.goals.isNotEmpty()) item(key = "goals") { Goals(p, owned, nav, open) }
            if (p.ranking.isNotEmpty()) item(key = "rank") { Ranking(p, owned, open) }
            if (p.mine || p.showcase.isNotEmpty()) item(key = "show") { Showcase(p, owned, nav, open) }
            item(key = "year") { Year(p, nav) }
            if (p.achievements.isNotEmpty()) item(key = "ach") { Achievements(p.achievements) }
            if (p.mine && p.wrapped.isNotEmpty()) item(key = "wrapped") { Wrappeds(p, nav) }
            val rest = people.filter { it.user != p.user }
            if (rest.isNotEmpty()) item(key = "people") {
                Head2(if (p.mine) "Otros perfiles" else "Más perfiles")
                LazyRow(contentPadding = PaddingValues(horizontal = SIDE), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    items(rest, key = { it.user }) { x ->
                        Column(Modifier.width(72.dp).tapScale { nav.profile(x.user) }, horizontalAlignment = Alignment.CenterHorizontally) {
                            UserAvatar(x.name, x.photo, 60.dp)
                            Text(x.name, Modifier.padding(top = 6.dp), style = MaterialTheme.typography.bodySmall, color = CL.text2, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
            }
        }
    }
    Box(Modifier.fillMaxSize()) {
        if (user == null) {
            // deslizar hacia abajo: la biblioteca y, con ella, el perfil
            ScanRefreshBox(indicatorTop = top + 56.dp) { page() }
            MainTopBar(nav, bgAlpha = if (p == null) 1f else solid, compactLogo = true) { MenuIcon(nav) }
        } else {
            page()
            Box(
                Modifier.windowInsetsPadding(WindowInsets.statusBars).padding(start = 6.dp, top = 8.dp).size(44.dp)
                    .clip(CircleShape).background(CL.bg.copy(alpha = .6f)).tapFade { nav.back() },
                contentAlignment = Alignment.Center
            ) { Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Volver", Modifier.size(22.dp), tint = Color.White) }
        }
    }
    sheet?.let { RequestSheet(it, nav) { sheet = null } }
}

// ---------------------------------------------------------------- piezas

/** Título de un apartado, con algo pequeño al lado y una acción a la derecha */
@Composable
private fun Head2(text: String, note: String? = null, action: String? = null, onAction: () -> Unit = {}) {
    Row(Modifier.fillMaxWidth().padding(start = SIDE, end = SIDE - 8.dp, top = 26.dp, bottom = 10.dp).heightIn(min = 32.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(text, style = MaterialTheme.typography.titleLarge.copy(fontSize = 18.sp), color = CL.text)
        if (note != null) Text(note, Modifier.padding(start = 10.dp), style = MaterialTheme.typography.bodySmall, color = CL.text3)
        Spacer(Modifier.weight(1f))
        if (action != null) LinkText(action, onAction)
    }
}

@Composable
private fun LinkText(text: String, onClick: () -> Unit) = Box(Modifier.heightIn(min = 40.dp).tapFade(onClick = onClick).padding(horizontal = 8.dp), contentAlignment = Alignment.Center) {
    Text(text, style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.5.sp), color = CL.accentText)
}

@Composable
private fun Note(text: String) = Text(text, Modifier.padding(horizontal = SIDE), style = MaterialTheme.typography.bodyMedium, color = CL.text3)

/** Una carátula del perfil: tocarla abre su ficha (o la de lo que no tienes) y mantenerla pulsada, su menú */
@Composable
internal fun ProfilePoster(e: ProfileEntry, owned: OwnedIndex, open: (ProfileEntry) -> Unit, modifier: Modifier = Modifier, over: @Composable BoxScope.() -> Unit = {}) {
    val repo = LocalContext.current.repo
    val menu = LocalCardMenu.current
    val t = owned.of(e)
    val name = t?.name ?: e.title
    val year = t?.year ?: e.year
    val canOpen = t != null || e.tmdbId != null
    Box(
        modifier.aspectRatio(2f / 3f).then(
            if (!canOpen) Modifier else Modifier.tapScale(onLong = {
                if (t != null) menu(CardTarget.Owned(t))
                else e.asList().let { l -> menu(CardTarget.Missing(Lists.asLbEntry(l), l, { open(e) })) }
            }) { open(e) }
        ).semantics(mergeDescendants = true) { contentDescription = name + (year?.let { " ($it)" } ?: "") }.clip(art).posterHairline(8.dp)
    ) {
        Artwork(t?.meta?.poster ?: repo.profileImage(e.poster), name, year?.toString(), Modifier.fillMaxSize(), placeholderSize = 12)
        over()
    }
}

@Composable
internal fun Bar(fraction: Float, modifier: Modifier = Modifier) = Box(modifier.fillMaxWidth().height(6.dp).clip(CircleShape).background(Color(0x1FFFFFFF))) {
    Box(Modifier.fillMaxWidth(fraction.coerceIn(0f, 1f)).height(6.dp).background(BrandGradientH, CircleShape))
}

// ---------------------------------------------------------------- cabecera y cifras

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Head(p: Profile, nav: Nav, top: Dp, open: (ProfileEntry) -> Unit) {
    val repo = LocalContext.current.repo
    val bg = p.backdrop ?: p.movies.firstNotNullOfOrNull { it }?.backdrop
    Box(Modifier.fillMaxWidth()) {
        Box(Modifier.fillMaxWidth().height(230.dp + top)) {
            if (bg != null) Artwork(repo.profileImage(bg), "", null, Modifier.fillMaxSize(), alpha = .7f)
            else Box(Modifier.fillMaxSize().background(Brush.linearGradient(listOf(Color(0x668B5CF6), Color(0x33EC4899)))))
            Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0f to CL.veil(.6f), .35f to CL.veil(.1f), 1f to CL.bg)))
        }
        Column(Modifier.fillMaxWidth().padding(start = SIDE, end = SIDE, top = top + 128.dp)) {
            Row(verticalAlignment = Alignment.Bottom) {
                Box(Modifier.background(CL.bg, CircleShape).padding(4.dp).then(if (p.mine) Modifier.tapFade { nav.editProfile() }.semantics { contentDescription = "Editar tu foto y tus datos" } else Modifier)) {
                    UserAvatar(p.name.ifEmpty { p.user }, p.photo, 96.dp)
                }
                Spacer(Modifier.weight(1f))
                if (p.mine) SmallButton("Editar perfil", ghost = true) { nav.editProfile() }
            }
            Text(p.name.ifEmpty { p.user }, Modifier.padding(top = 10.dp), style = MaterialTheme.typography.headlineLarge, color = CL.text)
            Text(
                listOfNotNull("@" + p.user, p.since?.let { "En CineLocal desde " + Profiles.since(it) }).joinToString(" · "), Modifier.padding(top = 3.dp),
                style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.5.sp), color = CL.text2
            )
            if (p.bio.isNotEmpty()) Text(p.bio, Modifier.padding(top = 10.dp), style = MaterialTheme.typography.bodyLarge, color = Color(0xFFD4D4DE))
            val w = p.watching
            if (w != null || p.affinity != null || p.letterboxd.isNotEmpty()) FlowRow(
                Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                if (w != null) Chip({ open(w.entry()) }) {
                    Box(Modifier.size(8.dp).background(CL.ok, CircleShape))
                    ChipText("Viendo ${w.title}" + (w.label?.let { " · $it" } ?: ""))
                }
                p.affinity?.let { a ->
                    Chip { Icon(Icons.Rounded.Star, null, Modifier.size(15.dp), tint = CL.accentText); ChipText("${a.pct} % de afinidad · ${a.common} en común") }
                }
                if (p.letterboxd.isNotEmpty()) Chip({ nav.open("https://letterboxd.com/" + android.net.Uri.encode(p.letterboxd) + "/") }) { LbDots(); ChipText(p.letterboxd) }
            }
        }
    }
}

@Composable
private fun Chip(onClick: (() -> Unit)? = null, content: @Composable () -> Unit) = Row(
    Modifier.then(if (onClick != null) Modifier.tapFade(onClick = onClick) else Modifier).heightIn(min = 32.dp)
        .background(Color(0x14FFFFFF), CircleShape).border(1.dp, CL.line, CircleShape).padding(horizontal = 12.dp),
    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)
) { content() }
@Composable
private fun ChipText(t: String) = Text(t, style = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp), color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis)

@Composable
private fun Stats(p: Profile) {
    val s = p.stats
    @Composable fun tile(n: Int, label: String, m: Modifier) = Column(m.background(Color(0x0DFFFFFF), RoundedCornerShape(12.dp)).border(1.dp, CL.line, RoundedCornerShape(12.dp)).padding(horizontal = 12.dp, vertical = 10.dp)) {
        Text(java.text.NumberFormat.getIntegerInstance(java.util.Locale("es", "ES")).format(n), style = MaterialTheme.typography.headlineMedium.copy(fontSize = 22.sp, fontFeatureSettings = TNUM), color = CL.text, maxLines = 1)
        Text(label, Modifier.padding(top = 1.dp), style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.sp), color = CL.text2, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
    Column(Modifier.padding(start = SIDE, end = SIDE, top = 20.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("En ${s.year}", style = MaterialTheme.typography.labelMedium, color = grey)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            tile(s.movies, if (s.movies == 1) "película" else "películas", Modifier.weight(1f))
            tile(s.episodes, if (s.episodes == 1) "episodio" else "episodios", Modifier.weight(1f))
            tile(s.hours, if (s.hours == 1) "hora" else "horas", Modifier.weight(1f))
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            tile(s.streak, if (s.streak == 1) "día seguido" else "días seguidos", Modifier.weight(1f))
            tile(s.total, "películas en total", Modifier.weight(1f))
        }
    }
}

// ---------------------------------------------------------------- favoritas

/**
 * Las 4 (o 5) favoritas de un tipo. En las propias, una casilla vacía se rellena tocándola y con «Editar» se cambian
 * (tocar), se quitan (✕) y se ordenan (arrastrar a otra casilla), como en la web.
 */
@Composable
private fun Favorites(p: Profile, type: String, owned: OwnedIndex, open: (ProfileEntry) -> Unit) {
    val repo = LocalContext.current.repo
    val scope = rememberCoroutineScope()
    val favs = p.favs(type)
    val n = p.slots(type)
    val field = if (type == "movie") "movies" else "series"
    var editing by rememberSaveable { mutableStateOf(false) }
    var picking by remember { mutableStateOf<Int?>(null) }
    val hasAny = favs.any { it != null }
    fun save(change: (List<ProfileEntry?>) -> List<ProfileEntry?>) {
        // sobre lo último que se ve, no sobre lo de cuando se empezó a tocar
        val next = change(repo.profile.value.favs(type))
        scope.launch { repo.profileEdit({ it.withFavs(type, next) }) { setProfile(buildJsonObject { put(field, entries(next)) }) } }
    }
    Column {
        Head2(if (type == "movie") "Películas favoritas" else "Series favoritas", action = if (p.mine && (hasAny || editing)) (if (editing) "Hecho" else "Editar") else null) { editing = !editing }
        BoxWithConstraints(Modifier.fillMaxWidth().padding(horizontal = SIDE)) {
            val gap = 8.dp
            val w = (maxWidth - gap * (n - 1)) / n
            val step = with(LocalDensity.current) { (w + gap).toPx() }
            var dragged by remember { mutableIntStateOf(-1) }
            var dx by remember { mutableFloatStateOf(0f) }
            val to = if (dragged < 0) -1 else (dragged + (dx / step).roundToInt()).coerceIn(0, n - 1)
            Row(horizontalArrangement = Arrangement.spacedBy(gap)) {
                for (i in 0 until n) key(i) {
                    val e = favs.getOrNull(i)
                    val mark = if (dragged >= 0 && i == to && i != dragged) Modifier.border(2.dp, CL.accent, art) else Modifier
                    if (e == null) {
                        if (p.mine) Box(
                            Modifier.width(w).aspectRatio(2f / 3f).tapScale { picking = i }.semantics { contentDescription = "Elegir la favorita ${i + 1}" }
                                .background(Color(0x0AFFFFFF), art).border(1.5.dp, Color(0x2EFFFFFF), art).then(mark), contentAlignment = Alignment.Center
                        ) { Icon(Icons.Rounded.Add, null, Modifier.size(26.dp), tint = CL.text3) }
                        else Box(Modifier.width(w).aspectRatio(2f / 3f).border(1.dp, CL.line, art))
                    } else if (!editing) ProfilePoster(e, owned, open, Modifier.width(w))
                    else {
                        val t = owned.of(e)
                        Box(
                            Modifier.width(w).zIndex(if (dragged == i) 1f else 0f).graphicsLayer {
                                if (dragged == i) { translationX = dx; scaleX = 1.05f; scaleY = 1.05f; alpha = .9f }
                            }.pointerInput(i, n, step) {
                                fun end(apply: Boolean) {
                                    val dest = (i + (dx / step).roundToInt()).coerceIn(0, n - 1)
                                    if (apply && dest != i) save { Profiles.swap(it, i, dest) }
                                    dragged = -1; dx = 0f
                                }
                                detectHorizontalDragGestures({ dragged = i; dx = 0f }, { end(true) }, { end(false) }) { c, d -> c.consume(); dx += d }
                            }.semantics {
                                customActions = listOfNotNull(
                                    if (i > 0) CustomAccessibilityAction("Mover a la izquierda") { save { Profiles.swap(it, i, i - 1) }; true } else null,
                                    if (i < n - 1) CustomAccessibilityAction("Mover a la derecha") { save { Profiles.swap(it, i, i + 1) }; true } else null
                                )
                            }
                        ) {
                            Box(Modifier.fillMaxWidth().aspectRatio(2f / 3f).tapFade { picking = i }.semantics { contentDescription = "Cambiar ${t?.name ?: e.title}" }.clip(art).then(mark)) {
                                Artwork(t?.meta?.poster ?: repo.profileImage(e.poster), t?.name ?: e.title, null, Modifier.fillMaxSize(), placeholderSize = 12)
                            }
                            Box(Modifier.align(Alignment.TopEnd).size(38.dp).tapFade { save { Profiles.put(it, i, null) } }, contentAlignment = Alignment.Center) {
                                Box(Modifier.size(26.dp).background(Color(0xD9000000), CircleShape), contentAlignment = Alignment.Center) {
                                    Icon(Icons.Rounded.Close, "Quitar ${t?.name ?: e.title}", Modifier.size(16.dp), tint = Color.White)
                                }
                            }
                        }
                    }
                }
            }
        }
        if (editing) Row(Modifier.padding(start = SIDE, end = SIDE - 8.dp, top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("Toca una para cambiarla o arrástrala a otra casilla.", Modifier.weight(1f), style = MaterialTheme.typography.bodySmall, color = CL.text3)
            val five = n == 5
            LinkText(if (five) "Volver a 4" else "Añadir una 5.ª") {
                scope.launch {
                    repo.profileEdit({ q ->
                        (if (type == "movie") q.copy(movies5 = !five) else q.copy(series5 = !five)).let { if (five) it.withFavs(type, it.favs(type).take(4)) else it }
                    }) { setProfile(buildJsonObject { put(field + "5", !five) }) }
                }
            }
        }
    }
    picking?.let { i ->
        PickTitleSheet(if (type == "movie") "Elige una película" else "Elige una serie", type, onDismiss = { picking = null }) { e ->
            picking = null
            if (repo.profile.value.favs(type).withIndex().any { (j, x) -> j != i && x?.key == e.key }) repo.say("Ya está entre tus favoritas")
            else save { Profiles.put(it, i, e) }
        }
    }
}

/** Buscar un título, de la biblioteca o de TMDB (también lo que no tienes). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun PickTitleSheet(title: String, type: String, exclude: Set<String> = emptySet(), onDismiss: () -> Unit, onPick: (ProfileEntry) -> Unit) {
    val repo = LocalContext.current.repo
    val titles by repo.titles.collectAsStateWithLifecycle()
    var q by remember { mutableStateOf("") }
    val movie = type == "movie"
    val all = remember(titles) { titles.filter { it.isMovie == movie }.sortedBy { Tmdb.norm(it.name) } }
    val ids = remember(all) { all.mapNotNullTo(HashSet()) { it.meta?.tmdbId } }
    val mine = remember(all, q, exclude) {
        val n = Tmdb.norm(q)
        all.asSequence().filter { n.isEmpty() || Tmdb.norm(it.name).contains(n) || Tmdb.norm(it.meta?.originalTitle.orEmpty()).contains(n) }
            .map { entryOf(it) }.filter { it.key !in exclude }.take(60).toList().sortedByDescending { n.isNotEmpty() && Tmdb.norm(it.title).startsWith(n) }
    }
    var online by remember { mutableStateOf<List<ProfileEntry>>(emptyList()) }
    var searching by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(q) {
        online = emptyList(); failed = null; searching = q.trim().length >= 2
        if (!searching) return@LaunchedEffect
        delay(400)
        try { online = repo.searchServer(type, q.trim(), null).map { r -> ProfileEntry("$type:${r.id}", r.id, null, type, r.title, r.year, r.poster, r.backdrop) } }
        catch (e: java.io.IOException) { failed = e.message }
        searching = false
    }
    val rest = online.filter { it.tmdb !in ids && it.key !in exclude }.take(20)
    ProfileSheet(onDismiss) {
        Text(title, Modifier.padding(horizontal = 20.dp), style = MaterialTheme.typography.titleLarge, color = CL.text)
        SearchField(q, { q = it }, Modifier.padding(horizontal = 16.dp, vertical = 10.dp).fillMaxWidth(), placeholder = "De tu biblioteca o de TMDB")
        LazyColumn(Modifier.heightIn(max = 460.dp)) {
            items(mine, key = { it.key }) { e -> AddRow(repo.profileImage(e.poster), e.title, listOfNotNull(e.year?.toString(), "En tu biblioteca").joinToString(" · ")) { onPick(e) } }
            items(rest, key = { "t-" + it.key }) { e -> AddRow(e.poster, e.title, listOfNotNull(e.year?.toString(), "No la tienes").joinToString(" · ")) { onPick(e) } }
            if (searching) item(key = "busy") {
                Box(Modifier.fillMaxWidth().padding(16.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp, color = CL.accent, trackColor = Color.Transparent) }
            } else if (failed != null || (mine.isEmpty() && rest.isEmpty())) item(key = "none") {
                Text(failed ?: "Nada con ese título.", Modifier.padding(20.dp), style = MaterialTheme.typography.bodyMedium, color = CL.text3)
            }
        }
    }
}

/** Un título de la biblioteca, para guardarlo en el perfil */
internal fun entryOf(t: Title): ProfileEntry = Lists.entryOf(t).let { l ->
    ProfileEntry(l.key, l.tmdb, l.id, l.type, t.name, t.year, t.meta?.poster, t.meta?.backdrop?.replace("/original/", "/w1280/"))
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ProfileSheet(onDismiss: () -> Unit, content: @Composable () -> Unit) = ModalBottomSheet(
    onDismissRequest = onDismiss,
    sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
    containerColor = Color(0xFF15151E), scrimColor = CL.veil(0.6f),
    shape = RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp), tonalElevation = 0.dp,
    dragHandle = { Box(Modifier.padding(top = 10.dp, bottom = 8.dp).size(40.dp, 4.dp).clip(RoundedCornerShape(2.dp)).background(Color(0x33FFFFFF))) }
) { Column(Modifier.fillMaxWidth().navigationBarsPadding().padding(bottom = 8.dp)) { content() } }

// ---------------------------------------------------------------- lo último visto y el ranking

@Composable
private fun Recent(p: Profile, owned: OwnedIndex, open: (ProfileEntry) -> Unit) {
    val scale = LocalContext.current.repo.ratings.collectAsStateWithLifecycle().value.scale
    if (p.recent.isEmpty()) { if (p.mine) Column { Head2("Visionados recientes"); Note("Lo que veas en CineLocal saldrá aquí.") }; return }
    Column {
        Head2("Visionados recientes")
        LazyRow(contentPadding = PaddingValues(horizontal = SIDE), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            items(p.recent) { r ->
                val e = r.entry()
                Column(Modifier.width(104.dp)) {
                    ProfilePoster(e, owned, open, Modifier.fillMaxWidth())
                    Text(owned.of(e)?.name ?: r.title, Modifier.padding(top = 7.dp), style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.sp, fontWeight = FontWeight.SemiBold), color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        val note = r.score?.let { Rating(v = it).show(scale) } ?: r.rating?.let { Letterboxd.stars(it) }
                        val st = MaterialTheme.typography.bodySmall.copy(fontSize = 12.sp)
                        if (note != null) Text(note, style = st, color = if (r.score != null) Color(0xFFFBBF24) else CL.lbGreen, maxLines = 1)
                        else Text(r.label ?: r.year?.toString().orEmpty(), Modifier.weight(1f, fill = false), style = st, color = grey, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        if (r.liked) Text("♥\uFE0E", style = st, color = CL.lbOrange)
                        if (r.rewatch) Icon(Icons.Rounded.Replay, "Otra vez", Modifier.size(13.dp), tint = grey)
                    }
                    Text(Profiles.ago(r.at), style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.sp), color = CL.text3)
                }
            }
        }
    }
}

@Composable
private fun Ranking(p: Profile, owned: OwnedIndex, open: (ProfileEntry) -> Unit) {
    val repo = LocalContext.current.repo
    val scale = repo.ratings.collectAsStateWithLifecycle().value.scale
    var all by rememberSaveable { mutableStateOf(false) }
    Column {
        Head2("Ranking", if (p.mine) "tus mejores notas" else "sus mejores notas")
        p.ranking.take(if (all) 20 else 5).forEachIndexed { i, r ->
            val e = r.entry()
            val t = owned.of(e)
            Row(Modifier.fillMaxWidth().tapRow { open(e) }.padding(horizontal = SIDE, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("${i + 1}", Modifier.width(30.dp), style = MaterialTheme.typography.titleLarge.copy(fontFeatureSettings = TNUM), color = if (i < 3) CL.accentText else CL.text3)
                Box(Modifier.size(width = 36.dp, height = 54.dp).clip(RoundedCornerShape(5.dp)).background(CL.bg3)) {
                    Artwork(t?.meta?.poster ?: repo.profileImage(r.poster), r.title, null, Modifier.fillMaxSize(), placeholderSize = 8)
                }
                Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                    Text(t?.name ?: r.title, style = MaterialTheme.typography.bodyLarge.copy(fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold), color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(
                        listOfNotNull(r.year?.toString(), "Serie".takeIf { r.type == "series" }, "Letterboxd".takeIf { r.from == "letterboxd" }).joinToString(" · "),
                        style = MaterialTheme.typography.bodySmall, color = grey
                    )
                }
                Text(Rating(v = r.v).show(scale), style = MaterialTheme.typography.titleMedium, color = if (scale == "stars") Color(0xFFFBBF24) else CL.text, maxLines = 1)
            }
        }
        if (p.ranking.size > 5) Box(Modifier.padding(start = SIDE - 8.dp)) { LinkText(if (all) "Ver menos" else "Ver más") { all = !all } }
    }
}

// ---------------------------------------------------------------- objetivos

@Composable
private fun Goals(p: Profile, owned: OwnedIndex, nav: Nav, open: (ProfileEntry) -> Unit) {
    val (done, going) = p.goals.partition { it.progress.status == "done" }
    Column {
        Head2("Objetivos", action = if (p.mine) "+ Nuevo" else null) { nav.editGoal() }
        p.plan?.takeIf { it.quota > 0 || it.items.isNotEmpty() }?.let { plan ->
            Text(Profiles.planTitle(plan), Modifier.padding(start = SIDE, end = SIDE, bottom = 8.dp), style = MaterialTheme.typography.titleMedium, color = CL.text2)
            if (plan.items.isEmpty()) Note("Hecho este mes.")
            else LazyRow(contentPadding = PaddingValues(horizontal = SIDE), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                items(plan.items) { e ->
                    Column(Modifier.width(92.dp)) {
                        ProfilePoster(e, owned, open, Modifier.fillMaxWidth()) { if (owned.of(e) == null) Missing() }
                        Text(e.goalTitle.orEmpty(), Modifier.padding(top = 5.dp), style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.sp), color = grey, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
            Spacer(Modifier.height(14.dp))
        }
        if (p.goals.isEmpty()) Note("Marca lo que quieres ver: un reto de películas al año, la filmografía de un director, una lista o las que elijas. Aquí verás cómo vas y qué te toca cada mes.")
        Column(Modifier.padding(horizontal = SIDE), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            going.forEach { GoalCard(it, owned) { nav.goal(p.user, it.id) } }
            if (done.isNotEmpty()) Text("Cumplidos", Modifier.padding(top = if (going.isEmpty()) 0.dp else 8.dp), style = MaterialTheme.typography.titleMedium, color = CL.text2)
            done.sortedByDescending { it.progress.doneAt ?: 0 }.forEach { GoalCard(it, owned) { nav.goal(p.user, it.id) } }
        }
    }
}

@Composable
internal fun BoxScope.Missing() = Text(
    "No la tienes", Modifier.align(Alignment.BottomCenter).fillMaxWidth().background(CL.veil(.85f)).padding(vertical = 3.dp),
    style = MaterialTheme.typography.labelMedium.copy(fontSize = 10.5.sp, textAlign = androidx.compose.ui.text.style.TextAlign.Center), color = Color(0xFFD4D4DE), maxLines = 1
)

internal fun statusColor(g: Goal) = when (g.progress.status) { "done", "ahead" -> Color(0xFF4ADE80); "late" -> Color(0xFFFBBF24); else -> CL.text2 }

@Composable
private fun GoalCard(g: Goal, owned: OwnedIndex, onClick: () -> Unit) {
    val repo = LocalContext.current.repo
    val pr = g.progress
    val shape = RoundedCornerShape(12.dp)
    Column(Modifier.fillMaxWidth().tapScale(.98f, onClick = onClick).background(CL.bg2, shape).border(1.dp, CL.line, shape).padding(14.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(g.title, Modifier.weight(1f).padding(end = 10.dp), style = MaterialTheme.typography.titleMedium, color = CL.text, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text(Profiles.status(g), Modifier.widthIn(max = 170.dp), style = MaterialTheme.typography.labelMedium, color = statusColor(g))
        }
        Bar(pr.fraction, Modifier.padding(top = 10.dp, bottom = 8.dp))
        Text("${pr.done} de ${pr.total}" + Profiles.terms(g).let { if (it.isEmpty()) "" else " · $it" }, style = MaterialTheme.typography.bodySmall, color = grey)
        val next = if (g.kind == "set") g.items.filter { pr.items[it.key] == "todo" }.take(6) else emptyList()
        if (next.isNotEmpty()) Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            next.forEach { e ->
                Box(Modifier.weight(1f).aspectRatio(2f / 3f).clip(RoundedCornerShape(5.dp)).background(CL.bg3)) {
                    Artwork(owned.of(e)?.meta?.poster ?: repo.profileImage(e.poster), e.title, null, Modifier.fillMaxSize(), placeholderSize = 7)
                }
            }
            repeat(6 - next.size) { Spacer(Modifier.weight(1f)) }
        }
    }
}

// ---------------------------------------------------------------- listas que enseña

@Composable
private fun Showcase(p: Profile, owned: OwnedIndex, nav: Nav, open: (ProfileEntry) -> Unit) {
    var picking by remember { mutableStateOf(false) }
    Column {
        Head2("Listas", action = if (!p.mine) null else if (p.showcase.isEmpty()) "Elegir" else "Cambiar") { picking = true }
        if (p.showcase.isEmpty()) Note("Elige hasta 3 de tus listas (o tu Watchlist) para enseñarlas en tu perfil.")
        p.showcase.forEachIndexed { n, l ->
            Row(
                Modifier.fillMaxWidth().then(if (p.mine) Modifier.tapRow { nav.openList(l.id) } else Modifier).padding(horizontal = SIDE).padding(top = if (n > 0) 14.dp else 0.dp, bottom = 8.dp).heightIn(min = 28.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(l.name, Modifier.weight(1f, fill = false), style = MaterialTheme.typography.titleMedium, color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(if (l.ranked) "Top ${l.count}" else if (l.count == 1) "1 título" else "${l.count} títulos", Modifier.padding(start = 10.dp), style = MaterialTheme.typography.bodySmall, color = grey)
                if (p.mine) Text("›", Modifier.padding(start = 8.dp), style = MaterialTheme.typography.titleLarge, color = grey)
            }
            if (l.items.isEmpty()) Note("Aún está vacía.")
            else LazyRow(contentPadding = PaddingValues(horizontal = SIDE), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                itemsIndexed(l.items) { i, e ->
                    ProfilePoster(e, owned, open, Modifier.width(84.dp)) {
                        if (l.ranked) Text("${i + 1}", Modifier.padding(5.dp).background(CL.veil(.8f), RoundedCornerShape(4.dp)).padding(horizontal = 6.dp, vertical = 1.dp), style = MaterialTheme.typography.labelMedium, color = Color.White)
                    }
                }
            }
        }
    }
    if (picking) ShowcaseSheet(p) { picking = false }
}

@Composable
private fun ShowcaseSheet(p: Profile, onDismiss: () -> Unit) {
    val repo = LocalContext.current.repo
    val scope = rememberCoroutineScope()
    val user by repo.userState.flow.collectAsStateWithLifecycle()
    var chosen by remember { mutableStateOf(p.showcase.map { it.id }) }
    var busy by remember { mutableStateOf(false) }
    ProfileSheet(onDismiss) {
        Text("Listas en tu perfil", Modifier.padding(horizontal = 20.dp), style = MaterialTheme.typography.titleLarge, color = CL.text)
        Text("Elige hasta 3. Quien vea tu perfil verá sus primeros títulos.", Modifier.padding(start = 20.dp, end = 20.dp, top = 2.dp, bottom = 8.dp), style = MaterialTheme.typography.bodyMedium, color = CL.text2)
        Column(Modifier.heightIn(max = 380.dp).verticalScroll(rememberScrollState())) {
            user.lists.forEach { l ->
                val on = l.id in chosen
                CheckLine(l.name, l.items.size.toString(), on, enabled = on || chosen.size < 3) { chosen = if (on) chosen - l.id else chosen + l.id }
            }
        }
        Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 10.dp), horizontalArrangement = Arrangement.End) {
            SmallButton(if (busy) "Guardando…" else "Guardar") {
                if (busy) return@SmallButton
                busy = true
                scope.launch {
                    if (repo.profileEdit { setProfile(buildJsonObject { put("showcase", buildJsonArray { chosen.forEach { add(JsonPrimitive(it)) } }) }) }) onDismiss()
                    busy = false
                }
            }
        }
    }
}

@Composable
internal fun CheckLine(name: String, extra: String?, on: Boolean, enabled: Boolean = true, onClick: () -> Unit) = Row(
    Modifier.fillMaxWidth().heightIn(min = 50.dp).graphicsLayer { alpha = if (enabled) 1f else .4f }
        .tapRow(enabled = enabled, role = androidx.compose.ui.semantics.Role.Checkbox, onClick = onClick).padding(horizontal = 20.dp),
    verticalAlignment = Alignment.CenterVertically
) {
    Box(
        Modifier.size(22.dp).clip(RoundedCornerShape(6.dp)).then(if (on) Modifier.background(CL.accent) else Modifier.border(2.dp, CL.text3, RoundedCornerShape(6.dp))),
        contentAlignment = Alignment.Center
    ) { if (on) Icon(Icons.Rounded.Check, "Elegida", Modifier.size(16.dp), tint = CL.text) }
    Text(name, Modifier.weight(1f).padding(horizontal = 14.dp), style = MaterialTheme.typography.bodyLarge, color = CL.text, maxLines = 2, overflow = TextOverflow.Ellipsis)
    if (extra != null) Text(extra, style = MaterialTheme.typography.bodyMedium, color = CL.text3)
}

// ---------------------------------------------------------------- su año, logros y Wrapped

@Composable
private fun Year(p: Profile, nav: Nav) {
    val d = p.days ?: return
    val y = p.yearStats
    if (y == null && d.minutes.isEmpty()) return
    val weeks = remember(d) { Profiles.weeks(d) }
    val active = d.minutes.values.count { it > 0 }
    val caption = "$active ${if (active == 1) "día" else "días"} con algo visto"
    fun color(level: Int) = if (level == 0) Color(0x12FFFFFF) else CL.accent.copy(alpha = listOf(.35f, .55f, .78f, 1f)[level - 1])
    Column {
        Head2("${if (p.mine) "Tu" else "Su"} ${d.year}", caption)
        val scroll = rememberScrollState()
        // lo de ahora, a la vista
        LaunchedEffect(scroll.maxValue) { scroll.scrollTo(scroll.maxValue) }
        Row(Modifier.horizontalScroll(scroll).padding(horizontal = SIDE)) {
            Canvas(Modifier.size(width = 14.dp * weeks.size, height = 14.dp * 7).semantics { contentDescription = caption }) {
                val s = 11.dp.toPx(); val step = 14.dp.toPx(); val r = CornerRadius(2.5.dp.toPx())
                weeks.forEachIndexed { x, w -> w.forEachIndexed { i, c -> if (c != null) drawRoundRect(color(Profiles.level(c.second)), Offset(x * step, i * step), Size(s, s), r) } }
            }
        }
        if (y == null) return@Column
        if (y.genres.isNotEmpty()) Bars("Géneros", y.genres.map { it.name to (it.share / 100).toFloat() })
        val max = y.decades.maxOfOrNull { it.count } ?: 0
        if (max > 0) Bars("Décadas", y.decades.map { "${it.decade}s" to it.count.toFloat() / max })
        if (y.directors.isNotEmpty()) {
            Sub("Directores")
            LazyRow(contentPadding = PaddingValues(horizontal = SIDE), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                items(y.directors) { x ->
                    Column(Modifier.width(84.dp).tapScale { nav.director(x.name) }, horizontalAlignment = Alignment.CenterHorizontally) {
                        UserAvatar(x.name, x.photo, 60.dp)
                        Text(x.name, Modifier.padding(top = 6.dp), style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold), color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(if (x.count == 1) "1 película" else "${x.count} películas", style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.sp), color = grey, maxLines = 1)
                    }
                }
            }
        }
    }
}

@Composable
private fun Sub(text: String) = Text(text, Modifier.padding(start = SIDE, end = SIDE, top = 18.dp, bottom = 8.dp), style = MaterialTheme.typography.titleMedium, color = CL.text2)

@Composable
private fun Bars(title: String, rows: List<Pair<String, Float>>) {
    Sub(title)
    Column(Modifier.padding(horizontal = SIDE), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        rows.forEach { (n, f) ->
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(n, Modifier.width(110.dp).padding(end = 10.dp), style = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp), color = CL.text2, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Bar(f, Modifier.weight(1f))
            }
        }
    }
}

private fun icon(a: ProfileAch) = when (a.icon) {
    "film" -> Icons.Rounded.Movie; "tv" -> Icons.Rounded.Tv; "fire" -> Icons.Rounded.LocalFireDepartment; "binge" -> Icons.Rounded.Replay
    "goal" -> Icons.Rounded.Flag; "clock" -> Icons.Rounded.History; "moon" -> Icons.Rounded.Bedtime; else -> Icons.Rounded.Star
}

@Composable
private fun Achievements(all: List<ProfileAch>) {
    // los conseguidos delante; de los que faltan, el siguiente de cada tipo
    val shown = remember(all) { Profiles.shown(all).sortedByDescending { it.got } }
    var open by rememberSaveable { mutableStateOf(false) }
    Column {
        Head2("Logros", "${all.count { it.got }} de ${all.size}")
        Column(Modifier.padding(horizontal = SIDE), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            (if (open) shown else shown.take(6)).chunked(2).forEach { pair ->
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    pair.forEach { a ->
                        Row(
                            Modifier.weight(1f).heightIn(min = 62.dp).background(if (a.got) Color(0x1FA855F7) else Color(0x08FFFFFF), RoundedCornerShape(10.dp))
                                .border(1.dp, if (a.got) Color(0x40A855F7) else CL.line, RoundedCornerShape(10.dp)).padding(10.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Box(Modifier.size(32.dp).then(if (a.got) Modifier.background(BrandGradient, CircleShape) else Modifier.background(CL.bg4, CircleShape)), contentAlignment = Alignment.Center) {
                                Icon(icon(a), if (a.got) "Conseguido" else "Sin conseguir", Modifier.size(18.dp), tint = if (a.got) Color.White else CL.text3)
                            }
                            Column(Modifier.padding(start = 10.dp)) {
                                Text(a.name, style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold), color = if (a.got) CL.text else CL.text2, maxLines = 3, overflow = TextOverflow.Ellipsis)
                                if (!a.got && a.need > 0) {
                                    Bar(a.have.toFloat() / a.need, Modifier.padding(top = 6.dp, bottom = 3.dp))
                                    Text("${a.have} de ${a.need}", style = MaterialTheme.typography.bodySmall.copy(fontSize = 11.sp), color = CL.text3)
                                }
                            }
                        }
                    }
                    if (pair.size == 1) Spacer(Modifier.weight(1f))
                }
            }
        }
        if (shown.size > 6) Box(Modifier.padding(start = SIDE - 8.dp)) { LinkText(if (open) "Ver menos" else "Ver todos") { open = !open } }
    }
}

@Composable
private fun Wrappeds(p: Profile, nav: Nav) = Column {
    Head2("Tus Wrapped")
    LazyRow(contentPadding = PaddingValues(horizontal = SIDE), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        items(p.wrapped, key = { it.id }) { w ->
            Column(Modifier.width(190.dp).tapScale { nav.wrapped(w.id) }.background(Brush.linearGradient(listOf(CL.gradStrongStart, CL.gradStrongEnd)), RoundedCornerShape(12.dp)).padding(14.dp)) {
                Text(w.name, style = MaterialTheme.typography.titleLarge, color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text("${wrDay(w.start, true)} – ${wrDay(wrPrevDay(w.end), true)}", Modifier.padding(top = 3.dp), style = MaterialTheme.typography.bodySmall, color = Color.White, maxLines = 2)
            }
        }
    }
}
