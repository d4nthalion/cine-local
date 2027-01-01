package com.cinelocal.android.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ArrowDropDown
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.cinelocal.android.Nav
import com.cinelocal.android.core.AwardGroup
import com.cinelocal.android.core.AwardWork
import com.cinelocal.android.core.Awards
import com.cinelocal.android.core.Gala
import com.cinelocal.android.core.GalaCategory
import com.cinelocal.android.core.GalaNominee
import com.cinelocal.android.core.GalaPerson
import com.cinelocal.android.core.GalaWork
import com.cinelocal.android.core.Galas
import com.cinelocal.android.core.LbEntry
import com.cinelocal.android.core.ListEntry
import com.cinelocal.android.core.Lists
import com.cinelocal.android.core.ProfileEntry
import com.cinelocal.android.core.Title
import com.cinelocal.android.repo
import com.cinelocal.android.ui.components.Artwork
import com.cinelocal.android.ui.components.AppMenuItem
import com.cinelocal.android.ui.components.CardTarget
import com.cinelocal.android.ui.components.EmptyState
import com.cinelocal.android.ui.components.LocalCardMenu
import com.cinelocal.android.ui.components.MainTopBar
import com.cinelocal.android.ui.components.PillChips
import com.cinelocal.android.ui.components.RequestSheet
import com.cinelocal.android.ui.components.awardIcon
import com.cinelocal.android.ui.components.posterHairline
import com.cinelocal.android.ui.components.tapFade
import com.cinelocal.android.ui.components.tapScale
import com.cinelocal.android.ui.isWatched
import com.cinelocal.android.ui.theme.CL
import kotlinx.coroutines.launch

// Los premios: los iconos de las fichas con su detalle al tocarlos y la pestaña «Premios» de Películas (las galas año a año)

private val Gold = Color(0xFFE8C15A)
private val grey = Color(0xFF8A8A9C)

/**
 * Los premios de una película, una serie o una persona ([type]: movie, series o person): un icono por premio, en dorado
 * los ganados y en gris los que se quedaron en nominación. Al tocarlos sale el detalle. Sin premios (o sin servidor) no
 * ocupa nada. [onLeave]: lo que haya que cerrar al irse a otra página.
 */
@Composable
fun AwardsButton(type: String, id: Int, year: Int?, nav: Nav, onLeave: () -> Unit = {}) {
    val repo = LocalContext.current.repo
    val list by produceState(repo.knownAwards(type, id), type, id) { value = repo.awards(type, id, year) }
    val l = list.orEmpty()
    var open by remember(type, id) { mutableStateOf(false) }
    if (l.isEmpty()) return
    Row(
        Modifier.heightIn(min = 40.dp).tapFade { open = true }.semantics(mergeDescendants = true) { contentDescription = "Premios: " + l.joinToString(", ", transform = Awards::label) },
        horizontalArrangement = Arrangement.spacedBy(9.dp), verticalAlignment = Alignment.CenterVertically
    ) {
        l.forEach { g ->
            val tint = if (g.won.isNotEmpty()) Gold else CL.text2.copy(alpha = .75f)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(awardIcon(g.k), null, Modifier.size(18.dp), tint = tint)
                Awards.number(g).takeIf { it > 1 }?.let { Text("$it", Modifier.padding(start = 2.dp), style = MaterialTheme.typography.labelMedium.copy(fontSize = 13.sp, fontWeight = FontWeight.SemiBold), color = tint) }
            }
        }
    }
    if (open) AwardsSheet(type, l, nav, { open = false; onLeave() }) { open = false }
}

@Composable
private fun AwardsSheet(type: String, l: List<AwardGroup>, nav: Nav, leave: () -> Unit, onDismiss: () -> Unit) {
    val owned = rememberOwned()
    var sheet by remember { mutableStateOf<LbEntry?>(null) }
    val open: (AwardWork) -> Unit = { w ->
        w.tmdb?.let { id ->
            val e = ProfileEntry("${w.type}:$id", id, null, w.type, w.t)
            val t = owned.of(e)
            if (t != null) { leave(); nav.detail(t.id) } else sheet = Lists.asLbEntry(e.asList())
        }
    }
    val gala: (String, Int) -> Unit = { k, y -> leave(); nav.awards(k, y.toString()) }
    ProfileSheet(onDismiss) {
        Text("Premios", Modifier.padding(horizontal = 20.dp), style = MaterialTheme.typography.titleLarge, color = CL.text)
        Column(
            Modifier.heightIn(max = 560.dp).verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(20.dp)
        ) {
            l.forEach { g ->
                Row {
                    Icon(awardIcon(g.k), null, Modifier.size(30.dp), tint = if (g.won.isNotEmpty()) Gold else CL.text3)
                    Column(Modifier.weight(1f).padding(start = 14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        if (type == "person") PersonAwards(g, owned, open, gala) else TitleAwards(g, gala)
                    }
                }
            }
        }
    }
    sheet?.let { RequestSheet(it, nav) { sheet = null } }
}

private val lineStyle @Composable get() = MaterialTheme.typography.bodyMedium.copy(fontSize = 14.sp, lineHeight = 20.sp)

/** Un año que, si su gala tiene página, lleva a ella */
@Composable
private fun YearLink(k: String, y: Int, gala: (String, Int) -> Unit, big: Boolean = false) {
    val st = if (big) MaterialTheme.typography.titleMedium else lineStyle
    if (Galas.has(k)) Text("$y", Modifier.tapFade { gala(k, y) }, style = st, color = CL.accentText) else Text("$y", style = st, color = if (big) CL.text else CL.text2)
}

@Composable
private fun TitleAwards(g: AwardGroup, gala: (String, Int) -> Unit) {
    val one = Awards.year(g)
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(Awards.title(g) + if (one != null) ", " else "", style = MaterialTheme.typography.titleMedium, color = CL.text)
        if (one != null) YearLink(g.k, one, gala, big = true)
    }
    g.won.forEach { w ->
        val text = Awards.line(g, w)
        // con premios de varios años, cada uno lleva a su gala
        val y = w.y?.takeIf { one == null && Galas.has(g.k) }
        Text(text, if (y != null) Modifier.tapFade { gala(g.k, y) } else Modifier, style = lineStyle, color = CL.text2)
    }
    Awards.nominated(g)?.let { Text(it, style = lineStyle, color = if (g.won.isEmpty()) CL.text2 else CL.text3) }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PersonAwards(g: AwardGroup, owned: OwnedIndex, open: (AwardWork) -> Unit, gala: (String, Int) -> Unit) {
    @Composable fun work(w: AwardWork) {
        val t = w.tmdb?.let { owned.of(ProfileEntry("${w.type}:$it", it, null, w.type)) }
        Text(t?.name ?: w.t, if (w.tmdb != null) Modifier.tapFade { open(w) } else Modifier, style = lineStyle, color = if (w.tmdb != null) CL.accentText else CL.text2)
    }
    Text(Awards.title(g), style = MaterialTheme.typography.titleMedium, color = CL.text)
    g.won.forEach { w ->
        FlowRow {
            val y = w.y
            Text(Awards.personLine(g, w.copy(y = null)) + if (y != null) ", " else "", style = lineStyle, color = CL.text2)
            if (y != null) YearLink(g.k, y, gala)
            w.w?.let { Text(" · ", style = lineStyle, color = CL.text3); work(it) }
        }
    }
    if (g.nom.isEmpty()) return
    var all by remember { mutableStateOf(g.won.isEmpty()) }
    if (!all) Text(
        when { Awards.festival(g.k) != null -> "En la competición"; g.nom.size == 1 -> "Ver 1 nominación más"; else -> "Ver ${g.nom.size} nominaciones más" },
        Modifier.heightIn(min = 36.dp).tapFade { all = true }.padding(top = 6.dp), style = lineStyle, color = CL.accentText
    )
    else Awards.byCategory(g).forEach { (c, items) ->
        Text(c, Modifier.padding(top = 4.dp), style = lineStyle.copy(fontWeight = FontWeight.SemiBold), color = CL.text)
        items.forEach { n ->
            FlowRow {
                n.w?.let { work(it) }
                val y = n.y
                if (y != null) { if (n.w != null) Text(", ", style = lineStyle, color = CL.text3); YearLink(g.k, y, gala) } else if (n.w == null) Text("Sin fecha", style = lineStyle, color = CL.text3)
            }
        }
    }
}

// ---------------------------------------------------------------- la pestaña de Películas

/** Un título de la gala con lo que hace falta para pintarlo: el de la biblioteca, si está, y si se ha visto */
private class GWork(val w: GalaWork, val t: Title?, val seen: Boolean) {
    val title get() = t?.name ?: w.title
    val entry: ListEntry? get() = w.entry(title)
}

/** Lo que pueden hacer las piezas de la gala */
private class GActions(val award: String, val open: (GWork) -> Unit, val watchlist: (GWork) -> Unit, val saved: (GWork) -> Boolean, val person: (GalaPerson, GalaCategory) -> Unit)

/** Las galas de los Óscar, Globos de Oro y BAFTA, por categorías o por películas; sin [award] ni [year], la última de los Óscar */
@Composable
fun GalaScreen(award: String?, year: String?, nav: Nav) {
    val repo = LocalContext.current.repo
    val scope = rememberCoroutineScope()
    val titles by repo.titles.collectAsStateWithLifecycle()
    val progress by repo.progress.flow.collectAsStateWithLifecycle()
    val lbById by repo.lbById.collectAsStateWithLifecycle()
    val user by repo.userState.flow.collectAsStateWithLifecycle()
    var aw by rememberSaveable { mutableStateOf(award?.takeIf(Galas::has) ?: "oscar") }
    var yr by rememberSaveable { mutableStateOf(year) }
    var films by rememberSaveable { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var again by remember { mutableIntStateOf(0) }
    val cache = remember { mutableStateMapOf<String, Gala>() }
    val g = cache["$aw:${yr.orEmpty()}"]
    LaunchedEffect(aw, yr, again) {
        error = null
        val key = "$aw:${yr.orEmpty()}"
        if (key in cache) return@LaunchedEffect
        try { val r = repo.gala(aw, yr); cache["${r.award}:${r.year}"] = r; cache[key] = r }
        catch (e: kotlinx.coroutines.CancellationException) { throw e }
        catch (e: Exception) { error = e.message ?: e.javaClass.simpleName }
    }
    val owned = rememberOwned()
    val works = remember(g, titles, progress, lbById) {
        g?.works.orEmpty().map { w ->
            val t = w.tmdb?.let { owned.of(ProfileEntry("${w.type}:$it", it, null, w.type)) }
            GWork(w, t, (t != null && isWatched(t, progress)) || (w.m != null && lbById[w.m]?.film?.watched == true))
        }
    }
    var sheet by remember { mutableStateOf<LbEntry?>(null) }
    val wl = remember(user.lists) { Lists.watchlist(user.lists)?.items?.mapTo(HashSet()) { it.key }.orEmpty() }
    val act = GActions(
        aw,
        open = { x -> if (x.t != null) nav.detail(x.t.id) else x.entry?.let { sheet = Lists.asLbEntry(it) } },
        watchlist = { x -> x.entry?.let { e -> scope.launch { attempt { repo.listOp("toggle", id = Lists.WATCHLIST, entry = e) }?.let { repo.say(it) } } } },
        saved = { x -> x.entry?.key in wl },
        person = { p, c -> when (Galas.role(c)) { "director" -> nav.director(p.name, p.id); "writer" -> nav.writer(p.name, p.id); "actor" -> nav.person(p.name, p.id) } }
    )
    Column(Modifier.fillMaxSize()) {
        MainTopBar(nav, compactLogo = true)
        ScreenTitle("Películas", null)
        MovieTabs(5, nav)
        val names = Galas.NAMES.keys.toList()
        Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            names.forEach { k -> AwardPill(k, k == aw) { if (k != aw) { yr = yr?.let { g?.year ?: it }; aw = k } } }
        }
        if (g == null) {
            if (error != null) EmptyState("No se pueden abrir los premios", "", "Reintentar", error = true, detail = error) { again++ }
            else Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator(Modifier.size(28.dp), strokeWidth = 2.5.dp, color = CL.accent, trackColor = Color.Transparent) }
            return@Column
        }
        val criba = g.state == "criba"
        val byFilm = films && !criba
        var allFilms by rememberSaveable(g.award, g.year) { mutableStateOf(false) }
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 28.dp)) {
            item(key = "head") { GalaHead(g) { yr = it } }
            val steps = Galas.steps(g)
            if (steps.isNotEmpty()) item(key = "steps") { Steps(steps) }
            if (g.cats.isEmpty()) {
                item(key = "none") {
                    Text(
                        if (g.gala?.let { Galas.left(it) }?.let { it > 0 } == true) "Todavía no hay nominaciones. Saldrán aquí en cuanto se anuncien." else "No hay datos de esta gala.",
                        Modifier.padding(20.dp), style = MaterialTheme.typography.bodyLarge, color = CL.text2
                    )
                }
                return@LazyColumn
            }
            if (!criba) item(key = "view") { PillChips(listOf("Por categorías", "Por películas"), if (byFilm) 1 else 0, { films = it == 1 }, Modifier.padding(horizontal = 16.dp)) }
            if (byFilm) {
                val l = Galas.films(g)
                items(if (allFilms) l else l.take(15), key = { "f${it.work}" }) { FilmRow(it, works[it.work], g, act) }
                if (l.size > 15) item(key = "more") {
                    Text(if (allFilms) "Ver menos" else "Ver los ${l.size} títulos", Modifier.padding(horizontal = 20.dp).heightIn(min = 44.dp).tapFade { allFilms = !allFilms }.padding(top = 12.dp), style = MaterialTheme.typography.labelLarge, color = CL.accentText)
                }
            } else {
                if (criba) item(key = "intro") {
                    Text("De aquí saldrán las nominadas. En las demás categorías no hay criba.", Modifier.padding(horizontal = 20.dp, vertical = 8.dp), style = MaterialTheme.typography.bodyMedium, color = CL.text2)
                }
                val (main, rest) = Galas.split(g)
                main.forEachIndexed { i, c -> item(key = "m$i") { MainCategory(c, works, act) } }
                rest.forEachIndexed { i, c -> item(key = "r$i") { if (criba && c.k != "song") ShortList(c, works, act) else CategoryCard(c, works, act) } }
            }
            item(key = "src") {
                Text(
                    "Datos de ${if (criba) "la Academia de Hollywood" else "Wikipedia"}. Títulos y carátulas, de TMDB.",
                    Modifier.padding(horizontal = 20.dp, vertical = 16.dp), style = MaterialTheme.typography.bodySmall, color = CL.text3
                )
            }
        }
    }
    sheet?.let { RequestSheet(it, nav) { sheet = null } }
}

@Composable
private fun AwardPill(k: String, on: Boolean, onClick: () -> Unit) = Box(Modifier.heightIn(min = 48.dp).tapFade(role = androidx.compose.ui.semantics.Role.Tab, onClick = onClick), contentAlignment = Alignment.Center) {
    Row(
        Modifier.height(36.dp).background(if (on) Gold.copy(alpha = .16f) else Color(0x0AFFFFFF), CircleShape).border(1.dp, if (on) Gold.copy(alpha = .6f) else CL.line, CircleShape).padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)
    ) {
        Icon(awardIcon(k), null, Modifier.size(17.dp), tint = if (on) Gold else CL.text2)
        Text(Galas.NAMES[k].orEmpty(), style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold), color = if (on) CL.text else CL.text2, maxLines = 1)
    }
}

/** «Óscar 2026» con las flechas de año, la lista de años al tocarlo y la leyenda de las marcas */
@Composable
private fun GalaHead(g: Gala, go: (String) -> Unit) {
    val at = g.years.indexOf(g.year)
    var menu by remember { mutableStateOf(false) }
    @Composable fun arrow(y: String?, icon: androidx.compose.ui.graphics.vector.ImageVector, text: String) = Box(
        Modifier.size(44.dp).then(if (y != null) Modifier.tapFade { go(y) } else Modifier), contentAlignment = Alignment.Center
    ) { Icon(icon, text, Modifier.size(28.dp), tint = if (y != null) CL.text else CL.text4) }
    Column(Modifier.padding(horizontal = 12.dp, vertical = 4.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            arrow(g.years.getOrNull(at - 1), Icons.AutoMirrored.Rounded.KeyboardArrowLeft, "Año anterior")
            Box(Modifier.weight(1f), contentAlignment = Alignment.Center) {
                Row(Modifier.heightIn(min = 44.dp).tapFade { menu = true }, verticalAlignment = Alignment.CenterVertically) {
                    Text("${Galas.NAMES[g.award]} ${Galas.year(g.year)}", style = MaterialTheme.typography.headlineMedium.copy(fontSize = 23.sp, fontWeight = FontWeight.Bold), color = CL.text, maxLines = 1)
                    Icon(Icons.Rounded.ArrowDropDown, "Elegir año", Modifier.size(26.dp), tint = CL.text2)
                }
                DropdownMenu(menu, { menu = false }, Modifier.heightIn(max = 420.dp), containerColor = CL.bg4, tonalElevation = 0.dp, border = BorderStroke(1.dp, CL.line)) {
                    Column(Modifier.width(180.dp)) { g.years.asReversed().forEach { y -> AppMenuItem(Galas.year(y), y == g.year) { menu = false; go(y) } } }
                }
            }
            arrow(g.years.getOrNull(at + 1).takeIf { at >= 0 }, Icons.AutoMirrored.Rounded.KeyboardArrowRight, "Año siguiente")
        }
        Text(Galas.sub(g), Modifier.fillMaxWidth(), style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.5.sp, textAlign = androidx.compose.ui.text.style.TextAlign.Center), color = CL.text2)
        Row(Modifier.fillMaxWidth().padding(top = 10.dp, bottom = 4.dp), horizontalArrangement = Arrangement.spacedBy(14.dp, Alignment.CenterHorizontally), verticalAlignment = Alignment.CenterVertically) {
            listOf("seen" to "Vista", "own" to "En tu biblioteca", "add" to "No la tienes").forEach { (k, t) ->
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) { MarkDot(k, 16.dp); Text(t, style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.sp), color = grey) }
            }
        }
    }
}

@Composable
private fun Steps(steps: List<com.cinelocal.android.core.GalaStep>) = Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
    steps.forEach { s ->
        Column(Modifier.weight(1f).heightIn(min = 92.dp).background(CL.bg2, RoundedCornerShape(10.dp)).border(1.dp, if (s.done) Color(0x5516A34A) else CL.line, RoundedCornerShape(10.dp)).padding(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (s.done) Icon(Icons.Rounded.Check, "Hecho", Modifier.padding(end = 4.dp).size(14.dp), tint = Color(0xFF4ADE80))
                Text(s.name, style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold), color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            s.date?.let { Text(Galas.day(it), style = MaterialTheme.typography.bodySmall, color = CL.text2) }
            if (s.note.isNotEmpty()) Text(s.note, Modifier.padding(top = 2.dp), style = MaterialTheme.typography.bodySmall.copy(fontSize = 11.5.sp), color = CL.text3)
        }
    }
}

@Composable
private fun MarkDot(kind: String, size: Dp) {
    val (bg, icon) = when (kind) {
        "seen" -> Color(0xFF16A34A) to Icons.Rounded.Check
        "own" -> Color(0xFF7C3AED) to Icons.Rounded.PlayArrow
        "saved" -> CL.accent to Icons.Rounded.Bookmark
        else -> Color(0x33FFFFFF) to Icons.Rounded.Add
    }
    Box(Modifier.size(size).background(bg, CircleShape), contentAlignment = Alignment.Center) { Icon(icon, null, Modifier.size(size * .7f), tint = Color.White) }
}

/** La marca de un título: visto, en la biblioteca (lo abre) o, si no se tiene, añadirlo a la Watchlist */
@Composable
private fun Mark(x: GWork, a: GActions) {
    if (x.w.tmdb == null) { Spacer(Modifier.size(40.dp)); return }
    val saved = a.saved(x)
    val (kind, text) = when {
        x.seen -> "seen" to "${x.title}: vista"
        x.t != null -> "own" to "${x.title}: en tu biblioteca"
        saved -> "saved" to "Quitar ${x.title} de la Watchlist"
        else -> "add" to "Añadir ${x.title} a la Watchlist"
    }
    Box(
        Modifier.size(40.dp).then(if (kind == "seen") Modifier else Modifier.tapFade { if (kind == "own") a.open(x) else a.watchlist(x) }).semantics { contentDescription = text },
        contentAlignment = Alignment.Center
    ) { MarkDot(kind, 22.dp) }
}

@Composable
private fun Art(x: GWork?, a: GActions, modifier: Modifier, gold: Boolean = false, size: String = "w185") {
    val menu = LocalCardMenu.current
    val shape = RoundedCornerShape(6.dp)
    val e = x?.entry
    Box(
        modifier.aspectRatio(2f / 3f).then(
            if (x == null || (x.t == null && e == null)) Modifier
            else Modifier.tapScale(onLong = { if (x.t != null) menu(CardTarget.Owned(x.t)) else if (e != null) menu(CardTarget.Missing(Lists.asLbEntry(e), e, { a.open(x) })) }) { a.open(x) }.semantics { contentDescription = x.title }
        ).clip(shape).then(if (gold) Modifier.border(2.dp, Gold, shape) else Modifier.posterHairline(6.dp))
    ) { Artwork(x?.w?.poster(size), x?.title.orEmpty(), null, Modifier.fillMaxSize(), placeholderSize = 9) }
}

@Composable
private fun CatTitle(text: String, count: Int? = null) = Row(Modifier.padding(start = 20.dp, end = 20.dp, top = 22.dp, bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
    Text(text, style = MaterialTheme.typography.titleLarge.copy(fontSize = 18.sp), color = CL.text)
    if (count != null) Text("$count", Modifier.padding(start = 8.dp), style = MaterialTheme.typography.bodyMedium, color = CL.text3)
}

/** Las de la película entera: carátulas grandes en fila, la ganadora delante y con borde dorado */
@Composable
private fun MainCategory(c: GalaCategory, works: List<GWork>, a: GActions) {
    val list = Galas.ordered(c).filter { it.f.isNotEmpty() }
    Column {
        CatTitle(c.c)
        Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            list.forEach { e ->
                val x = works.getOrNull(e.f[0])
                Column(Modifier.width(if (e.won) 142.dp else 118.dp)) {
                    Art(x, a, Modifier.fillMaxWidth(), gold = e.won, size = "w342")
                    if (e.won) Row(Modifier.padding(top = 6.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        Icon(awardIcon(a.award), null, Modifier.size(14.dp), tint = Gold)
                        Text("Ganadora", style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold), color = Gold)
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(x?.title.orEmpty(), Modifier.weight(1f), style = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp, fontWeight = FontWeight.SemiBold), color = CL.text, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        if (x != null) Mark(x, a)
                    }
                }
            }
        }
    }
}

/** Los dos renglones de un candidato; las personas con página se pueden tocar */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Lines(e: GalaNominee, c: GalaCategory, works: List<GWork>, a: GActions, modifier: Modifier) {
    val (top, sub) = Galas.lines(e, c) { works.getOrNull(it)?.title.orEmpty() }
    val who = e.people.joinToString(", ") { it.name }
    @Composable fun line(text: String, first: Boolean) {
        val st = if (first) MaterialTheme.typography.bodyMedium.copy(fontSize = 14.sp, fontWeight = FontWeight.SemiBold) else MaterialTheme.typography.bodySmall.copy(fontSize = 12.5.sp)
        val color = if (first) CL.text else grey
        if (text == who && Galas.role(c) != null) FlowRow {
            e.people.forEachIndexed { i, p ->
                Text(p.name + if (i < e.people.lastIndex) ", " else "", if (p.id != null) Modifier.tapFade { a.person(p, c) } else Modifier, style = st, color = color)
            }
        } else Text(text, style = st, color = color, maxLines = 3, overflow = TextOverflow.Ellipsis)
    }
    Column(modifier) { line(top, true); if (sub.isNotEmpty()) line(sub, false) }
}

/** Las demás: una tarjeta con quien ganó arriba y los otros candidatos en filas */
@Composable
private fun CategoryCard(c: GalaCategory, works: List<GWork>, a: GActions) {
    val shape = RoundedCornerShape(12.dp)
    Column(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 12.dp).background(CL.bg2, shape).border(1.dp, CL.line, shape).padding(vertical = 12.dp)) {
        Text(c.c, Modifier.padding(start = 14.dp, end = 14.dp, bottom = 6.dp), style = MaterialTheme.typography.titleMedium, color = CL.text)
        Galas.ordered(c).forEach { e ->
            val x = e.f.firstOrNull()?.let(works::getOrNull)
            Row(Modifier.fillMaxWidth().then(if (e.won) Modifier.background(Gold.copy(alpha = .08f)) else Modifier).padding(start = 14.dp, end = 6.dp, top = 6.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                if (x != null) Art(x, a, Modifier.width(if (e.won) 56.dp else 34.dp), gold = e.won, size = if (e.won) "w185" else "w92")
                if (e.won) Icon(awardIcon(a.award), "Ganó", Modifier.padding(start = 12.dp).size(18.dp), tint = Gold)
                Lines(e, c, works, a, Modifier.weight(1f).padding(horizontal = if (e.won) 8.dp else 12.dp))
                if (x != null) Mark(x, a)
            }
        }
    }
}

/** La criba: sólo las carátulas, que son muchas */
@Composable
private fun ShortList(c: GalaCategory, works: List<GWork>, a: GActions) = Column {
    CatTitle(c.c, c.n.size)
    Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        c.n.forEach { e ->
            val x = e.f.firstOrNull()?.let(works::getOrNull)
            Column(Modifier.width(92.dp)) {
                Art(x, a, Modifier.fillMaxWidth())
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(x?.title ?: e.people.joinToString(", ") { it.name }, style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.sp), color = CL.text, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        e.land?.let { Text(it, style = MaterialTheme.typography.bodySmall.copy(fontSize = 11.5.sp), color = grey, maxLines = 1, overflow = TextOverflow.Ellipsis) }
                    }
                    if (x != null) Mark(x, a)
                }
            }
        }
    }
}

/** «Por películas»: cuántas nominaciones y qué ganó, con un punto por cada una (dorados los premios) */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FilmRow(f: Galas.Film, x: GWork, g: Gala, a: GActions) = Row(Modifier.fillMaxWidth().padding(start = 20.dp, end = 12.dp, top = 8.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
    Art(x, a, Modifier.width(48.dp), gold = f.won > 0, size = "w92")
    Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
        Text(x.title, style = MaterialTheme.typography.bodyLarge.copy(fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold), color = CL.text, maxLines = 2, overflow = TextOverflow.Ellipsis)
        FlowRow(Modifier.padding(vertical = 5.dp).semantics { contentDescription = "${f.won} de ${f.noms}" }, horizontalArrangement = Arrangement.spacedBy(4.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            repeat(f.noms) { i -> Box(Modifier.size(7.dp).background(if (i < f.won) Gold else Color(0x33FFFFFF), CircleShape)) }
        }
        Text(
            Awards.noms(f.noms) + when { f.won > 0 -> " · " + Awards.count(g.award, f.won) + ": " + f.cats.joinToString(", "); g.state == "fin" -> " · sin premio"; else -> "" },
            style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.5.sp), color = if (f.won > 0) Gold else grey
        )
    }
    Mark(x, a)
}
