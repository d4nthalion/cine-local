package com.cinelocal.android.ui.screens

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.asAndroidPath
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.cinelocal.android.Nav
import com.cinelocal.android.core.CineMap
import com.cinelocal.android.core.CountryCount
import com.cinelocal.android.core.FullRanking
import com.cinelocal.android.core.LbEntry
import com.cinelocal.android.core.Lists
import com.cinelocal.android.core.Profile
import com.cinelocal.android.core.ProfileEntry
import com.cinelocal.android.core.ProfileRank
import com.cinelocal.android.core.Profiles
import com.cinelocal.android.core.Rating
import com.cinelocal.android.data.Tmdb
import com.cinelocal.android.repo
import com.cinelocal.android.ui.components.Artwork
import com.cinelocal.android.ui.components.BackTopBar
import com.cinelocal.android.ui.components.BarIcon
import com.cinelocal.android.ui.components.EmptyState
import com.cinelocal.android.ui.components.RequestSheet
import com.cinelocal.android.ui.components.SearchField
import com.cinelocal.android.ui.components.SmallButton
import com.cinelocal.android.ui.components.tapFade
import com.cinelocal.android.ui.components.tapRow
import com.cinelocal.android.ui.isWatched
import com.cinelocal.android.ui.theme.CL
import com.cinelocal.android.ui.theme.TNUM
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

// Las páginas de un perfil: objetivos, ranking, logros y el mapa del cine (en el perfil sólo va lo principal de cada una)

private val grey = Color(0xFF8A8A9C)

@Composable
private fun Loading() = Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
    CircularProgressIndicator(Modifier.size(28.dp), strokeWidth = 2.5.dp, color = CL.accent, trackColor = Color.Transparent)
}

/** El perfil de [user] (se vuelve a pedir al entrar) y el motivo si no llega */
@Composable
private fun rememberProfile(user: String): Pair<Profile?, String?> {
    val repo = LocalContext.current.repo
    val scope = rememberCoroutineScope()
    val own by repo.profile.flow.collectAsStateWithLifecycle()
    val others by repo.others.collectAsStateWithLifecycle()
    var error by remember { mutableStateOf<String?>(null) }
    val mine = user == own.user
    LifecycleResumeEffect(user) { scope.launch { error = attempt { repo.loadProfile(if (mine) null else user) } }; onPauseOrDispose {} }
    return (if (mine) own else others[user]) to error
}

/** «Objetivos» o, en el de otro, «Objetivos de Ana» */
private fun of(title: String, mine: Boolean, name: String) = if (mine) title else "$title de $name"

/** Abrir un título: su ficha o, si no se tiene, la hoja para pedirlo */
@Composable
private fun rememberOpener(owned: OwnedIndex, nav: Nav): (ProfileEntry) -> Unit {
    var sheet by remember { mutableStateOf<LbEntry?>(null) }
    sheet?.let { RequestSheet(it, nav) { sheet = null } }
    return { e -> owned.of(e)?.let { nav.detail(it.id) } ?: run { if (e.tmdbId != null) sheet = Lists.asLbEntry(e.asList()) } }
}

// ---------------------------------------------------------------- objetivos

/** Todos los objetivos, con el plan del mes arriba y los cumplidos al final */
@Composable
fun GoalsScreen(user: String, nav: Nav) {
    val (p, error) = rememberProfile(user)
    val owned = rememberOwned()
    val open = rememberOpener(owned, nav)
    Column(Modifier.fillMaxSize()) {
        BackTopBar(of("Objetivos", p?.mine != false, p?.name?.ifEmpty { user } ?: user), onBack = { nav.back() }) { if (p?.mine == true) BarIcon(Icons.Rounded.Add, "Nuevo objetivo") { nav.editGoal() } }
        if (p == null) { if (error != null) EmptyState("No se pueden abrir los objetivos", error, error = true) else Loading(); return@Column }
        val (done, going) = p.goals.partition { it.progress.status == "done" }
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 28.dp)) {
            p.plan?.takeIf { it.quota > 0 || it.items.isNotEmpty() }?.let { plan ->
                item(key = "plan") {
                    Column(Modifier.padding(bottom = 16.dp)) {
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
                    }
                }
            }
            if (p.goals.isEmpty()) item(key = "none") {
                Column {
                    Note(if (p.mine) "Marca lo que quieres ver: un reto de películas al año, la filmografía de un director, una lista o las que elijas. Aquí verás cómo vas y qué te toca cada mes." else "Todavía no tiene objetivos.")
                    if (p.mine) SmallButton("Nuevo objetivo", Modifier.padding(start = SIDE, top = 14.dp), icon = Icons.Rounded.Add) { nav.editGoal() }
                }
            }
            items(going, key = { it.id }) { g -> Box(Modifier.padding(start = SIDE, end = SIDE, bottom = 10.dp)) { GoalCard(g, owned) { nav.goal(p.user, g.id) } } }
            if (done.isNotEmpty()) item(key = "doneH") { Sub("Cumplidos") }
            items(done.sortedByDescending { it.progress.doneAt ?: 0 }, key = { it.id }) { g -> Box(Modifier.padding(start = SIDE, end = SIDE, bottom = 10.dp)) { GoalCard(g, owned) { nav.goal(p.user, g.id) } } }
        }
    }
}

// ---------------------------------------------------------------- logros

/** Todos los logros: los conseguidos y los que faltan (primero los que están más cerca) */
@Composable
fun AchievementsScreen(user: String, nav: Nav) {
    val (p, error) = rememberProfile(user)
    Column(Modifier.fillMaxSize()) {
        BackTopBar(of("Logros", p?.mine != false, p?.name?.ifEmpty { user } ?: user), onBack = { nav.back() })
        if (p == null) { if (error != null) EmptyState("No se pueden abrir los logros", error, error = true) else Loading(); return@Column }
        val got = p.achievements.filter { it.got }; val left = Profiles.left(p.achievements)
        LazyVerticalGrid(
            GridCells.Adaptive(150.dp), Modifier.fillMaxSize(), contentPadding = PaddingValues(start = SIDE, end = SIDE, bottom = 28.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            fun title(t: String, k: String) = item(key = k, span = { GridItemSpan(maxLineSpan) }) { Text(t, Modifier.padding(top = 10.dp, bottom = 2.dp), style = MaterialTheme.typography.titleMedium, color = CL.text2) }
            if (got.isNotEmpty()) title("Conseguidos · ${got.size} de ${p.achievements.size}", "gotH")
            items(got, key = { it.id }) { AchCard(it, null, Modifier) }
            if (left.isNotEmpty()) title("Por conseguir", "leftH")
            items(left, key = { it.id }) { AchCard(it, it, Modifier) }
        }
    }
}

// ---------------------------------------------------------------- ranking

/** Una fila del ranking: el puesto, la carátula, el título y la nota; [end], lo de la derecha del todo */
@Composable
internal fun RankRow(i: Int, r: ProfileRank, owned: OwnedIndex, open: (ProfileEntry) -> Unit, end: @Composable () -> Unit = {}) {
    val repo = LocalContext.current.repo
    val scale = repo.ratings.collectAsStateWithLifecycle().value.scale
    val e = r.entry()
    val t = owned.of(e)
    Row(Modifier.fillMaxWidth().tapRow { open(e) }.padding(start = SIDE, end = 8.dp, top = 6.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        Text("${i + 1}", Modifier.width(34.dp), style = MaterialTheme.typography.titleLarge.copy(fontFeatureSettings = TNUM), color = if (i < 3) CL.accentText else CL.text3, maxLines = 1)
        Box(Modifier.size(width = 36.dp, height = 54.dp).clip(RoundedCornerShape(5.dp)).background(CL.bg3)) {
            Artwork(t?.meta?.poster ?: repo.profileImage(r.poster), r.title, null, Modifier.fillMaxSize(), placeholderSize = 8)
        }
        Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
            Text(t?.name ?: r.title, style = MaterialTheme.typography.bodyLarge.copy(fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold), color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(
                listOfNotNull(r.year?.toString(), "Serie".takeIf { r.type == "series" }, "Letterboxd".takeIf { r.from == "letterboxd" }).joinToString(" · "),
                style = MaterialTheme.typography.bodySmall, color = grey, maxLines = 1, overflow = TextOverflow.Ellipsis
            )
        }
        RankScore(r.v, scale)
        end()
        Spacer(Modifier.width(SIDE - 8.dp))
    }
}

@Composable
private fun RankScore(v: Double, scale: String) = Text(Rating(v = v).show(scale), style = MaterialTheme.typography.titleMedium, color = if (scale == "stars") Color(0xFFFBBF24) else CL.text, maxLines = 1)

/** El ranking entero: en el propio se eligen los títulos, se quitan y se ordenan los que empatan */
@Composable
fun RankingScreen(user: String, nav: Nav) {
    val repo = LocalContext.current.repo
    val scope = rememberCoroutineScope()
    val all by repo.rankings.collectAsStateWithLifecycle()
    val d = all[user]
    val owned = rememberOwned()
    val open = rememberOpener(owned, nav)
    var error by remember { mutableStateOf<String?>(null) }
    var picking by remember { mutableStateOf(false) }
    LifecycleResumeEffect(user) { scope.launch { error = attempt { repo.loadRanking(user) } }; onPauseOrDispose {} }

    suspend fun savePicks(keys: List<String>): Boolean {
        if (!repo.profileEdit { setProfile(buildJsonObject { put("rankPicks", buildJsonArray { keys.forEach { add(JsonPrimitive(it)) } }) }) }) return false
        attempt { repo.loadRanking(user) }?.let { repo.say(it) }
        return true
    }
    fun move(r: FullRanking, i: Int, by: Int) {
        val next = Profiles.moveTie(r.ranking, i, by)
        if (next === r.ranking) return
        val g = r.ranking[i].g
        // se ve al momento; si no se guarda, vuelve a como está en el servidor
        repo.rankings.value = repo.rankings.value + (user to r.copy(ranking = next))
        scope.launch {
            val ok = repo.profileEdit { setProfile(buildJsonObject { put("rankTie", buildJsonArray { next.filter { it.g == g }.forEach { add(JsonPrimitive(it.key)) } }) }) }
            if (!ok) attempt { repo.loadRanking(user) }
        }
    }

    Column(Modifier.fillMaxSize()) {
        BackTopBar(of("Ranking", d?.mine != false, d?.name?.ifEmpty { user } ?: user), onBack = { nav.back() }) {
            if (d != null && d.mine && d.rankPicked) Box(Modifier.padding(end = 14.dp)) { SmallButton("Añadir títulos") { picking = true } }
        }
        if (d == null) { error?.let { EmptyState("No se puede abrir el ranking", it, error = true) } ?: Loading(); return@Column }
        if (d.mine && !d.rankPicked) {
            if (d.all.isEmpty()) Note("Puntúa algo y podrás ponerlo en tu ranking.")
            else Column(Modifier.padding(horizontal = SIDE, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Text(
                    "Elige qué títulos salen en tu ranking, de los ${d.all.size} que tienen nota. Se ordenan por ella y los que empatan, como tú quieras. Mientras no elijas, en tu perfil salen tus 5 mejores notas.",
                    style = MaterialTheme.typography.bodyLarge, color = CL.text2
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    SmallButton("Elegir títulos") { picking = true }
                    if (d.all.size > 10) SmallButton("Empezar con mis 10 mejores", ghost = true) { scope.launch { savePicks(d.all.take(10).map { it.key }) } }
                }
            }
        } else LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 28.dp)) {
            val r = d.ranking
            if (d.mine && r.indices.any { Profiles.tie(r, it) != (false to false) }) item(key = "tip") {
                Column(Modifier.padding(bottom = 8.dp)) { Note("Con las flechas ordenas los títulos que tienen la misma nota.") }
            }
            if (r.isEmpty()) item(key = "none") { Note("Todavía no hay nada.") }
            itemsIndexed(r, key = { _, x -> x.key }) { i, x ->
                Box(Modifier.animateItem()) {
                    RankRow(i, x, owned, open) {
                        if (d.mine) {
                            val (up, down) = Profiles.tie(r, i)
                            Row(Modifier.padding(start = 4.dp)) {
                                Column(Modifier.width(36.dp)) {
                                    if (up || down) {
                                        Arrow(Icons.Rounded.KeyboardArrowUp, "Subir ${x.title}", up) { move(d, i, -1) }
                                        Arrow(Icons.Rounded.KeyboardArrowDown, "Bajar ${x.title}", down) { move(d, i, 1) }
                                    }
                                }
                                Box(Modifier.size(width = 32.dp, height = 60.dp).tapFade { scope.launch { savePicks(r.map { it.key } - x.key) } }, contentAlignment = Alignment.Center) {
                                    Icon(Icons.Rounded.Close, "Quitar ${x.title} del ranking", Modifier.size(18.dp), tint = CL.text3)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    if (picking && d != null) PickRankingSheet(d, owned, { picking = false }) { keys -> savePicks(keys).also { if (it) { picking = false; repo.say("Ranking guardado") } } }
}

@Composable
private fun Arrow(icon: androidx.compose.ui.graphics.vector.ImageVector, text: String, on: Boolean, onClick: () -> Unit) =
    Box(Modifier.size(width = 36.dp, height = 30.dp).tapFade(enabled = on, onClick = onClick), contentAlignment = Alignment.Center) { Icon(icon, text, Modifier.size(22.dp), tint = if (on) CL.text else CL.text4) }

/** Elegir los títulos del ranking, entre todo lo que tiene nota */
@Composable
private fun PickRankingSheet(d: FullRanking, owned: OwnedIndex, onDismiss: () -> Unit, onSave: suspend (List<String>) -> Boolean) {
    val repo = LocalContext.current.repo
    val scope = rememberCoroutineScope()
    val scale = repo.ratings.collectAsStateWithLifecycle().value.scale
    var q by remember { mutableStateOf("") }
    var on by remember { mutableStateOf(if (d.rankPicked) d.ranking.map { it.key }.toSet() else emptySet()) }
    var busy by remember { mutableStateOf(false) }
    val named = remember(d, owned) { d.all.map { r -> r to (owned.of(r.entry())) } }
    val shown = remember(named, q) { val n = Tmdb.norm(q); named.filter { (r, t) -> n.isEmpty() || Tmdb.norm(r.title).contains(n) || (t != null && Tmdb.norm(t.name).contains(n)) } }
    ProfileSheet(onDismiss) {
        Text("Títulos de tu ranking", Modifier.padding(horizontal = 20.dp), style = MaterialTheme.typography.titleLarge, color = CL.text)
        SearchField(q, { q = it }, Modifier.padding(horizontal = 16.dp, vertical = 10.dp).fillMaxWidth(), placeholder = "Busca por título")
        LazyColumn(Modifier.weight(1f, fill = false).heightIn(max = 460.dp)) {
            if (shown.isEmpty()) item(key = "none") { Text("Nada con nota y ese título.", Modifier.padding(20.dp), style = MaterialTheme.typography.bodyMedium, color = CL.text3) }
            items(shown, key = { it.first.key }) { (r, t) ->
                val sel = r.key in on
                Row(Modifier.fillMaxWidth().tapRow(role = androidx.compose.ui.semantics.Role.Checkbox) { on = if (sel) on - r.key else on + r.key }.padding(horizontal = 20.dp, vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(22.dp).clip(RoundedCornerShape(6.dp)).then(if (sel) Modifier.background(CL.accent) else Modifier.border(2.dp, CL.text3, RoundedCornerShape(6.dp))), contentAlignment = Alignment.Center) {
                        if (sel) Icon(Icons.Rounded.Check, "Elegido", Modifier.size(16.dp), tint = CL.text)
                    }
                    Box(Modifier.padding(start = 12.dp).size(width = 30.dp, height = 45.dp).clip(RoundedCornerShape(4.dp)).background(CL.bg3)) { Artwork(t?.meta?.poster ?: repo.profileImage(r.poster), r.title, null, Modifier.fillMaxSize(), placeholderSize = 7) }
                    Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                        Text(t?.name ?: r.title, style = MaterialTheme.typography.bodyLarge.copy(fontSize = 14.5.sp), color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        r.year?.let { Text("$it", style = MaterialTheme.typography.bodySmall, color = grey) }
                    }
                    RankScore(r.v, scale)
                }
            }
        }
        Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(if (on.size == 1) "1 elegido" else "${on.size} elegidos", Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium, color = CL.text2)
            SmallButton(if (busy) "Guardando…" else "Guardar") { if (!busy) { busy = true; scope.launch { onSave(on.toList()); busy = false } } }
        }
    }
}

// ---------------------------------------------------------------- mapa del cine

@Serializable private class WorldJson(val w: Float, val h: Float, val dots: Map<String, List<Float>>, val rest: String, val land: Map<String, String>)
/** El dibujo del mundo, ya preparado para pintarlo y para saber qué país se toca */
private class World(val w: Float, val h: Float, val rest: Path, val land: Map<String, Path>, val dots: Map<String, Offset>) {
    private val regions = land.mapValues { (_, p) ->
        // ×4: los países pequeños no se pierden al pasar a enteros
        val big = android.graphics.Path(p.asAndroidPath()).apply { transform(android.graphics.Matrix().apply { setScale(4f, 4f) }) }
        android.graphics.Region().apply { setPath(big, android.graphics.Region(0, 0, (w * 4).toInt(), (h * 4).toInt())) }
    }
    /** El país de un punto; los que son un punto en el mapa, con algo de margen ([near]) */
    fun at(x: Float, y: Float, near: Float, shown: (String) -> Boolean): String? =
        dots.filter { shown(it.key) }.minByOrNull { (it.value - Offset(x, y)).getDistance() }?.takeIf { (it.value - Offset(x, y)).getDistance() <= near }?.key
            ?: regions.entries.firstOrNull { it.value.contains((x * 4).toInt(), (y * 4).toInt()) }?.key

    /** De dónde a dónde va un país a lo ancho (0–1) */
    fun span(c: String): Pair<Float, Float>? = land[c]?.getBounds()?.let { it.left / w to it.right / w } ?: dots[c]?.let { it.x / w to it.x / w }

    companion object {
        @Volatile private var cached: World? = null
        fun load(ctx: android.content.Context): World = cached ?: run {
            val j = Json.decodeFromString<WorldJson>(ctx.assets.open("world.json").bufferedReader().use { it.readText() })
            fun path(d: String) = PathParser().parsePathString(d).toPath()
            World(j.w, j.h, path(j.rest), j.land.mapValues { path(it.value) }, j.dots.mapValues { Offset(it.value[0], it.value[1]) }).also { cached = it }
        }
    }
}

private val MAP_COLORS = listOf(Color(0xFF20202C), Color(0xFF46307C), Color(0xFF6A3FBF), Color(0xFF9257F0), Color(0xFFBD93FB), Color(0xFFEADCFF))

/** El mapamundi: cada país, más claro cuantas más películas. [on]: el elegido */
@Composable
internal fun WorldMap(countries: List<CountryCount>, modifier: Modifier = Modifier, on: String? = null, onPick: (String) -> Unit) {
    val ctx = LocalContext.current
    val world by produceState<World?>(null) { value = withContext(Dispatchers.Default) { runCatching { World.load(ctx.applicationContext) }.getOrNull() } }
    val n = remember(countries) { countries.associate { it.c to it.n } }
    val pick by rememberUpdatedState(onPick)
    Canvas(
        modifier.aspectRatio(1000f / 432f).semantics { contentDescription = "Mapa del mundo con " + CineMap.countries(countries.size) + " de las películas vistas" }
            .pointerInput(world, n) {
                val w = world ?: return@pointerInput
                detectTapGestures { p -> val k = w.w / size.width; w.at(p.x * k, p.y * k, 14.dp.toPx() * k) { it in n || it == on }?.takeIf { it in n || it == on }?.let(pick) }
            }
    ) {
        val w = world ?: return@Canvas
        val k = size.width / w.w
        scale(k, k, Offset.Zero) {
            drawPath(w.rest, MAP_COLORS[0])
            w.land.forEach { (c, p) -> drawPath(p, MAP_COLORS[CineMap.level(n[c] ?: 0)]); drawPath(p, CL.bg, style = Stroke(.6f)) }
            w.dots.forEach { (c, o) -> if (c in n || c == on) { drawCircle(if (c == on) CL.accent2 else MAP_COLORS[CineMap.level(n[c] ?: 0)], 4.5f, o); drawCircle(CL.bg, 4.5f, o, style = Stroke(.6f)) } }
            if (on != null) w.land[on]?.let { drawPath(it, CL.accent2); drawPath(it, Color.White, style = Stroke(1.2f)) }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun MapLegend(modifier: Modifier = Modifier) = FlowRow(modifier, horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
    val st = MaterialTheme.typography.bodySmall.copy(fontSize = 11.5.sp)
    CineMap.LEGEND.forEachIndexed { i, t ->
        Row(verticalAlignment = Alignment.CenterVertically) { Box(Modifier.size(10.dp).background(MAP_COLORS[i + 1], RoundedCornerShape(2.dp))); Text(t, Modifier.padding(start = 5.dp), style = st, color = grey) }
    }
    Text("películas", style = st, color = grey)
}

/** El mapa en el perfil: el dibujo, cuántos países y de los que más ha visto */
@Composable
internal fun MapSection(p: Profile, nav: Nav) {
    val m = p.map ?: return
    val l = m.countries
    Column {
        Head2("${if (p.mine) "Tu" else "Su"} mapa del cine", if (l.isEmpty()) null else CineMap.countries(l.size), "Ver más ›") { nav.map(p.user) }
        WorldMap(l, Modifier.fillMaxWidth().padding(horizontal = 12.dp)) { nav.map(p.user, it) }
        MapLegend(Modifier.padding(start = SIDE, end = SIDE, top = 8.dp, bottom = 10.dp))
        if (m.pending > 0) Note(CineMap.pending(m.pending))
        val max = kotlin.math.sqrt((l.firstOrNull()?.n ?: 1).toFloat())
        l.take(5).forEach { x ->
            Row(Modifier.fillMaxWidth().tapRow { nav.map(p.user, x.c) }.padding(horizontal = SIDE, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(CineMap.name(x.c), Modifier.width(130.dp).padding(end = 10.dp), style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.5.sp), color = CL.text2, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Box(Modifier.weight(1f).height(6.dp).background(Color(0x1FFFFFFF), CircleShape)) {
                    Box(Modifier.fillMaxWidth((kotlin.math.sqrt(x.n.toFloat()) / max).coerceIn(.03f, 1f)).height(6.dp).background(MAP_COLORS[CineMap.level(x.n)], CircleShape))
                }
                Text("${x.n}", Modifier.width(44.dp), style = MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings = TNUM, textAlign = androidx.compose.ui.text.style.TextAlign.End), color = CL.text)
            }
        }
        if (l.size > 5) Text(if (l.size == 6) "y otro país" else "y otros ${l.size - 5} países", Modifier.padding(horizontal = SIDE, vertical = 4.dp), style = MaterialTheme.typography.bodySmall, color = CL.text3)
    }
}

/** El mapa en su página: las películas del país elegido y, en el propio, lo que hay sin ver de cada país en la biblioteca */
@Composable
fun CineMapScreen(user: String, country: String?, nav: Nav) {
    val repo = LocalContext.current.repo
    val maps by repo.maps.collectAsStateWithLifecycle()
    val titles by repo.titles.collectAsStateWithLifecycle()
    val progress by repo.progress.flow.collectAsStateWithLifecycle()
    val m = maps[user]
    val owned = rememberOwned()
    val open = rememberOpener(owned, nav)
    var error by remember { mutableStateOf<String?>(null) }
    var picked by rememberSaveable { mutableStateOf(country) }
    LaunchedEffect(user) {
        // mientras el servidor sigue preguntando de dónde es cada una, el mapa se va llenando
        while (true) {
            error = attempt { repo.loadMap(user) }
            if ((repo.maps.value[user]?.pending ?: 0) == 0) break
            delay(8000)
        }
    }
    Column(Modifier.fillMaxSize()) {
        BackTopBar(of("Mapa del cine", m?.mine != false, m?.name?.ifEmpty { user } ?: user), onBack = { nav.back() })
        if (m == null) { error?.let { EmptyState("No se puede abrir el mapa", it, error = true) } ?: Loading(); return@Column }
        val unseen = remember(m, titles, progress) { CineMap.unseen(m, titles) { isWatched(it, progress) } }
        val fresh = remember(m, unseen) { CineMap.toDiscover(m, unseen) }
        val n = remember(m) { m.countries.associate { it.c to it.n } }
        val on = picked?.takeIf { it in n || it in unseen } ?: m.countries.firstOrNull()?.c ?: fresh.firstOrNull()?.first
        if (on == null) { Note(if (m.pending > 0) CineMap.pending(m.pending) else "Cuando haya películas vistas, saldrán aquí sus países."); return@Column }
        val films = remember(m, on) { m.films.filter { on in it.c } }
        val left = unseen[on].orEmpty()
        var all by rememberSaveable(on) { mutableStateOf(false) }
        val full: (androidx.compose.foundation.lazy.grid.LazyGridItemSpanScope.() -> GridItemSpan) = { GridItemSpan(maxLineSpan) }
        LazyVerticalGrid(
            GridCells.Adaptive(96.dp), Modifier.fillMaxSize(), contentPadding = PaddingValues(start = SIDE, end = SIDE, bottom = 28.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item(key = "map", span = full) {
                Column(Modifier.bleed(SIDE)) {
                    // más ancho que la pantalla, para acertar con los países
                    BoxWithConstraints {
                        val w: Dp = if (maxWidth < 700.dp) maxWidth * 1.8f else maxWidth
                        val (full, view) = with(androidx.compose.ui.platform.LocalDensity.current) { w.toPx() to maxWidth.toPx() }
                        val scroll = rememberScrollState(((full - view) * .55f).toInt())
                        val ctx = LocalContext.current
                        // el elegido, a la vista: si no cabe entero donde está, al centro
                        LaunchedEffect(on, full) {
                            val (from, to) = withContext(Dispatchers.Default) { runCatching { World.load(ctx.applicationContext).span(on) }.getOrNull() } ?: return@LaunchedEffect
                            val a = from * full; val b = to * full
                            if (a < scroll.value || b > scroll.value + view) scroll.animateScrollTo(((a + b - view) / 2).toInt().coerceIn(0, (full - view).toInt()))
                        }
                        Box(Modifier.horizontalScroll(scroll)) { WorldMap(m.countries, Modifier.width(w), on) { picked = it } }
                    }
                    MapLegend(Modifier.padding(horizontal = SIDE, vertical = 8.dp))
                    if (m.pending > 0) Note(CineMap.pending(m.pending))
                    CountryChips(m.countries.map { it.c to it.n }, on) { picked = it }
                    if (fresh.isNotEmpty()) {
                        Sub("Por descubrir")
                        Note("Países de los que aún no has visto nada y hay películas en tu biblioteca.")
                        CountryChips(fresh, on) { picked = it }
                    }
                }
            }
            item(key = "name", span = full) {
                Row(Modifier.padding(top = 10.dp), verticalAlignment = Alignment.Bottom) {
                    Text(CineMap.name(on), style = MaterialTheme.typography.headlineMedium.copy(fontSize = 22.sp), color = CL.text)
                    Text(if (films.size == 1) "1 vista" else "${films.size} vistas", Modifier.padding(start = 10.dp, bottom = 3.dp), style = MaterialTheme.typography.bodyMedium, color = grey)
                }
            }
            items(if (all) films else films.take(6), key = { "f${it.tmdb}" }) { f -> ProfilePoster(f.entry(), owned, open, Modifier.fillMaxWidth()) }
            if (films.size > 6) item(key = "more", span = full) { Row { LinkText(if (all) "Ver menos" else "Ver las ${films.size}") { all = !all } } }
            if (left.isNotEmpty()) {
                item(key = "leftH", span = full) { Text("En tu biblioteca y sin ver · ${left.size}", Modifier.padding(top = 8.dp), style = MaterialTheme.typography.titleMedium, color = CL.text2) }
                items(left, key = { "l" + it.id }) { t -> ProfilePoster(entryOf(t), owned, open, Modifier.fillMaxWidth()) }
            }
        }
    }
}

/** Que ocupe también los márgenes de los lados de la cuadrícula */
private fun Modifier.bleed(side: Dp) = this.then(Modifier.layout { m, c ->
    val s = side.roundToPx()
    val p = m.measure(c.copy(minWidth = 0, maxWidth = c.maxWidth + 2 * s))
    layout(c.maxWidth, p.height) { p.place(-s, 0) }
})

@Composable
private fun CountryChips(l: List<Pair<String, Int>>, on: String, onPick: (String) -> Unit) = LazyRow(contentPadding = PaddingValues(horizontal = SIDE), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
    items(l, key = { it.first }) { (c, n) ->
        val sel = c == on
        Box(Modifier.heightIn(min = 46.dp).tapFade { onPick(c) }, contentAlignment = Alignment.Center) {
            Row(Modifier.height(34.dp).background(if (sel) Color.White else Color(0x0AFFFFFF), CircleShape).border(1.dp, if (sel) Color.White else CL.line, CircleShape).padding(horizontal = 13.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(CineMap.name(c), style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold), color = if (sel) Color.Black else CL.text, maxLines = 1)
                Text("$n", Modifier.padding(start = 6.dp), style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.sp), color = if (sel) Color(0xFF55555F) else CL.text3)
            }
        }
    }
}
