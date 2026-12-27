package com.cinelocal.android.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.VideoLibrary
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.cinelocal.android.Nav
import com.cinelocal.android.core.Goal
import com.cinelocal.android.core.GoalSource
import com.cinelocal.android.core.LbEntry
import com.cinelocal.android.core.ListEntry
import com.cinelocal.android.core.Lists
import com.cinelocal.android.core.ProfileEntry
import com.cinelocal.android.core.Profiles
import com.cinelocal.android.data.Tmdb
import com.cinelocal.android.repo
import com.cinelocal.android.ui.components.BackTopBar
import com.cinelocal.android.ui.components.BarIcon
import com.cinelocal.android.ui.components.EmptyState
import com.cinelocal.android.ui.components.RequestSheet
import com.cinelocal.android.ui.components.SearchField
import com.cinelocal.android.ui.components.SmallButton
import com.cinelocal.android.ui.components.TextAction
import com.cinelocal.android.ui.components.tapFade
import com.cinelocal.android.ui.components.tapRow
import com.cinelocal.android.ui.theme.CL
import kotlinx.coroutines.launch
import java.time.LocalDate

/** Un objetivo entero: cómo va y todas sus películas con su marca (vista, ya vista antes o pendiente) */
@Composable
fun GoalScreen(user: String, id: String, nav: Nav) {
    val repo = LocalContext.current.repo
    val scope = rememberCoroutineScope()
    val own by repo.profile.flow.collectAsStateWithLifecycle()
    val others by repo.others.collectAsStateWithLifecycle()
    val p = if (user == own.user) own else others[user]
    val g = p?.goals?.firstOrNull { it.id == id }
    val owned = rememberOwned()
    var sheet by remember { mutableStateOf<LbEntry?>(null) }
    var deleting by remember { mutableStateOf(false) }
    if (g == null) {
        Column { BackTopBar("Objetivo", onBack = { nav.back() }); EmptyState("Ese objetivo ya no está", "") }
        return
    }
    val open: (ProfileEntry) -> Unit = { e -> owned.of(e)?.let { nav.detail(it.id) } ?: run { if (e.tmdbId != null) sheet = Lists.asLbEntry(e.asList()) } }
    Column(Modifier.fillMaxSize()) {
        BackTopBar("Objetivo", onBack = { nav.back() }) {
            if (p.mine) {
                BarIcon(Icons.Rounded.Edit, "Editar objetivo") { nav.editGoal(g.id) }
                BarIcon(Icons.Rounded.DeleteOutline, "Borrar objetivo") { deleting = true }
            }
        }
        LazyVerticalGrid(
            GridCells.Adaptive(96.dp), Modifier.fillMaxSize(), contentPadding = PaddingValues(start = 20.dp, end = 20.dp, bottom = 28.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item(key = "head", span = { GridItemSpan(maxLineSpan) }) {
                Column(Modifier.padding(bottom = 8.dp)) {
                    Text(g.title, style = MaterialTheme.typography.headlineMedium, color = CL.text)
                    Row(Modifier.padding(top = 6.dp, bottom = 10.dp)) {
                        Text("${g.progress.done} de ${g.progress.total} · ", style = MaterialTheme.typography.bodyMedium, color = CL.text)
                        Text(Profiles.status(g), style = MaterialTheme.typography.bodyMedium, color = statusColor(g))
                    }
                    Bar(g.progress.fraction)
                    Profiles.terms(g).takeIf { it.isNotEmpty() }?.let { Text(it, Modifier.padding(top = 8.dp), style = MaterialTheme.typography.bodySmall, color = CL.text3) }
                    if (g.kind == "count") Text(
                        "Cuenta cada película distinta que ${if (p.mine) "veas" else "vea"} en ${g.year}, en CineLocal o con fecha en ${if (p.mine) "tu" else "su"} diario de Letterboxd.",
                        Modifier.padding(top = 14.dp), style = MaterialTheme.typography.bodyMedium, color = CL.text2
                    )
                }
            }
            items(g.items, key = { it.key }) { e ->
                ProfilePoster(e, owned, open, Modifier.fillMaxWidth()) {
                    when (g.progress.items[e.key]) {
                        "done" -> Box(Modifier.align(Alignment.TopEnd).padding(6.dp).size(24.dp).background(Color(0xFF16A34A), CircleShape), contentAlignment = Alignment.Center) { Icon(Icons.Rounded.Check, "Vista", Modifier.size(16.dp), tint = Color.White) }
                        "before" -> Text("Ya vista", Modifier.align(Alignment.TopEnd).padding(6.dp).background(CL.veil(.85f), RoundedCornerShape(4.dp)).padding(horizontal = 6.dp, vertical = 2.dp), style = MaterialTheme.typography.labelMedium.copy(fontSize = 10.5.sp), color = Color(0xFFD4D4DE))
                    }
                    if (owned.of(e) == null) Missing()
                }
            }
        }
    }
    if (deleting) AlertDialog(
        onDismissRequest = { deleting = false }, containerColor = CL.bg2,
        title = { Text("¿Borrar «${g.title}»?", style = MaterialTheme.typography.headlineSmall, color = CL.text) },
        text = { Text("Se borra el objetivo; lo que has visto no se toca.", style = MaterialTheme.typography.bodyMedium, color = CL.text2) },
        dismissButton = { TextAction("Cancelar") { deleting = false } },
        confirmButton = {
            TextAction("Borrar", CL.error) {
                deleting = false
                scope.launch { if (repo.profileEdit { deleteGoal(g.id) }) nav.back() }
            }
        }
    )
    sheet?.let { RequestSheet(it, nav) { sheet = null } }
}

/**
 * Crear o cambiar un objetivo: unas películas concretas (a mano, de una lista, de una colección o de un director), con
 * fechas y cuota al mes opcionales, o un reto de tantas películas en un año.
 */
@Composable
fun EditGoalScreen(id: String?, nav: Nav) {
    val ctx = LocalContext.current
    val repo = ctx.repo
    val scope = rememberCoroutineScope()
    val own by repo.profile.flow.collectAsStateWithLifecycle()
    val year = remember { LocalDate.now().year }
    val old = remember(id) { own.goals.firstOrNull { it.id == id } }
    var g by remember(id) { mutableStateOf(old ?: Goal(target = 50, year = year)) }
    var target by remember(id) { mutableStateOf((old?.target?.takeIf { it > 0 } ?: 50).toString()) }
    var perMonth by remember(id) { mutableStateOf(old?.perMonth?.toString().orEmpty()) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var adding by remember { mutableStateOf(false) }
    var importing by remember { mutableStateOf(false) }
    val owned = rememberOwned()
    if (id != null && old == null) {
        Column { BackTopBar("Editar objetivo", onBack = { nav.back() }); EmptyState("Ese objetivo ya no está", "") }
        return
    }
    val count = g.kind == "count"
    fun add(list: List<ProfileEntry>, from: GoalSource? = null) {
        val have = g.items.mapTo(HashSet()) { it.key }
        val fresh = list.filter { it.type == "movie" && it.key.isNotEmpty() && have.add(it.key) }
        g = g.copy(items = g.items + fresh, title = g.title.ifBlank { from?.name.orEmpty().take(80) }, source = g.source ?: from)
        repo.say(when (fresh.size) { 0 -> "Ya estaban todas"; 1 -> "1 película añadida"; else -> "${fresh.size} películas añadidas" })
    }
    fun save() {
        if (busy) return
        busy = true; error = null
        val out = g.copy(title = g.title.trim(), target = target.toIntOrNull() ?: 0, perMonth = perMonth.toIntOrNull()?.takeIf { it > 0 }.takeIf { !count })
        scope.launch {
            error = attempt { repo.editProfile { saveGoal(out) } }
            busy = false
            if (error == null) nav.back()
        }
    }

    Column(Modifier.fillMaxSize().imePadding()) {
        BackTopBar(if (id == null) "Nuevo objetivo" else "Editar objetivo", onBack = { nav.back() }) {
            if (busy) CircularProgressIndicator(Modifier.padding(end = 16.dp).size(20.dp), strokeWidth = 2.dp, color = CL.accent, trackColor = Color.Transparent)
            else SmallButton(if (id == null) "Crear" else "Guardar", Modifier.padding(end = 10.dp), onClick = ::save)
        }
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).padding(top = 6.dp, bottom = 32.dp)) {
            error?.let { Text(it, Modifier.padding(bottom = 12.dp), style = MaterialTheme.typography.bodyMedium, color = CL.error) }
            Segmented(listOf("Ver unas películas", "Reto del año"), if (count) 1 else 0) { g = g.copy(kind = if (it == 1) "count" else "set") }
            Spacer(Modifier.height(16.dp))
            FieldLabel("Nombre")
            FormField(g.title, { g = g.copy(title = it.take(80)) }, if (count) "${target.ifEmpty { "50" }} películas en ${g.year.takeIf { it > 0 } ?: year}" else "Kurosawa entero, las 14 de Bergman…")
            Spacer(Modifier.height(16.dp))
            if (count) {
                FieldLabel("Películas")
                FormField(target, { v -> target = v.filter { it.isDigit() }.take(4) }, "50", number = true)
                Spacer(Modifier.height(16.dp))
                FieldLabel("Año")
                val years = listOf(year - 1, year, year + 1).let { if (g.year == 0 || g.year in it) it else (it + g.year).sorted() }
                Segmented(years.map { it.toString() }, years.indexOf(g.year.takeIf { it > 0 } ?: year)) { g = g.copy(year = years[it]) }
                Text("Cuenta cada película distinta que veas ese año, en CineLocal o con fecha en tu diario de Letterboxd.", Modifier.padding(top = 10.dp), style = MaterialTheme.typography.bodySmall, color = CL.text3)
                return@Column
            }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Column(Modifier.weight(1f)) { FieldLabel("Empieza (opcional)"); DayField(g.start) { g = g.copy(start = it) } }
                Column(Modifier.weight(1f)) { FieldLabel("Fecha límite (opcional)"); DayField(g.deadline) { g = g.copy(deadline = it) } }
            }
            Spacer(Modifier.height(16.dp))
            FieldLabel("Cuántas al mes (opcional)")
            FormField(perMonth, { v -> perMonth = v.filter { it.isDigit() }.take(3) }, "Las que salgan de la fecha límite", number = true)
            Spacer(Modifier.height(10.dp))
            Box(Modifier.fillMaxWidth().background(CL.bg2, RoundedCornerShape(10.dp))) {
                ToggleRow("Contar las que ya había visto", "También lo visto antes de empezar", g.countBefore) { g = g.copy(countBefore = it) }
            }
            Row(Modifier.padding(top = 22.dp, bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("Películas", style = MaterialTheme.typography.titleLarge, color = CL.text)
                Text("${g.items.size}", Modifier.weight(1f).padding(start = 8.dp), style = MaterialTheme.typography.bodyMedium, color = CL.text3)
                if (g.items.size > 1) Text("Ordenar por año", Modifier.tapFade { g = g.copy(items = g.items.sortedBy { it.year ?: 9999 }) }.padding(vertical = 8.dp), style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp), color = CL.accentText)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                SmallButton("Añadir película", ghost = true, icon = Icons.Rounded.Add) { adding = true }
                SmallButton("Traer varias…", ghost = true, icon = Icons.Rounded.VideoLibrary) { importing = true }
            }
            Text(
                if (g.items.isEmpty()) "Añádelas a mano o tráelas de una lista, una colección o la filmografía de un director, también las que no tienes." else "El plan de cada mes va por este orden: arrástralas del asa para cambiarlo.",
                Modifier.padding(top = 10.dp, bottom = 6.dp), style = MaterialTheme.typography.bodySmall, color = CL.text3
            )
            val byKey = remember(g.items, owned) {
                g.items.associate { e -> val t = owned.of(e); e.key to Pick(e.key, t?.name ?: e.title, t?.year ?: e.year, t?.meta?.poster ?: repo.profileImage(e.poster), null, t == null, false) }
            }
            ReorderList(g.items.map { it.key }, byKey::get, false, onMove = { keys -> val m = g.items.associateBy { it.key }; g = g.copy(items = keys.mapNotNull(m::get)) }) { k -> g = g.copy(items = g.items.filter { it.key != k }) }
        }
    }
    if (adding) PickTitleSheet("Añadir película", "movie", g.items.mapTo(HashSet()) { it.key }, onDismiss = { adding = false }) { add(listOf(it)) }
    if (importing) ImportSheet({ importing = false }) { list, from -> importing = false; add(list, from) }
}

/** Una fecha que se elige en el calendario; ✕ la quita */
@Composable
private fun DayField(value: String?, onChange: (String?) -> Unit) {
    val ctx = LocalContext.current
    Row(
        Modifier.fillMaxWidth().height(46.dp).background(CL.bg2, RoundedCornerShape(8.dp)).border(1.dp, Color(0x1FFFFFFF), RoundedCornerShape(8.dp)).tapFade { pickDay(ctx, value) { onChange(it) } }.padding(start = 12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        val text = value?.let { runCatching { LocalDate.parse(it) }.getOrNull() }?.let { "${it.dayOfMonth} ${Profiles.MONTHS[it.monthValue - 1].take(3)} ${it.year}" }
        Text(text ?: "Sin fecha", Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium, color = if (text != null) CL.text else CL.text3, maxLines = 1)
        if (value != null) Box(Modifier.size(44.dp).tapFade { onChange(null) }, contentAlignment = Alignment.Center) { Icon(Icons.Rounded.Close, "Quitar la fecha", Modifier.size(18.dp), tint = CL.text2) }
        else Icon(Icons.Rounded.CalendarMonth, null, Modifier.padding(end = 12.dp).size(18.dp), tint = CL.text3)
    }
}

private fun ListEntry.toProfile() = ProfileEntry(key, tmdb, id, type, title, year, poster)

/** De dónde traer varias películas: las listas, las colecciones y sagas, o la filmografía de un director */
@Composable
private fun ImportSheet(onDismiss: () -> Unit, onPick: (List<ProfileEntry>, GoalSource) -> Unit) {
    val repo = LocalContext.current.repo
    val scope = rememberCoroutineScope()
    val titles by repo.titles.collectAsStateWithLifecycle()
    val user by repo.userState.flow.collectAsStateWithLifecycle()
    val raw by repo.collections.collectAsStateWithLifecycle()
    var tab by remember { mutableStateOf(0) }
    var q by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val n = Tmdb.norm(q)
    val colls = remember(raw, titles) { allCollectionsOf(raw, titles) }
    val directors = remember(titles) { directorsOf(titles) }
    fun director(name: String) {
        if (busy || name.isBlank()) return
        busy = true; error = null
        scope.launch {
            error = attempt {
                val info = repo.person(name.trim(), directing = true) ?: throw java.io.IOException("No encuentro a «${name.trim()}»")
                val today = LocalDate.now().toString()
                val owned = OwnedIndex(titles)
                // las estrenadas, sin los cortos (40 minutos o menos)
                val films = info.films.filter { f -> f.date?.let { it.isNotEmpty() && it <= today } == true && (f.runtime ?: 0).let { it == 0 || it > 40 } }.distinctBy { it.id }
                    .map { f -> ProfileEntry("movie:${f.id}", f.id, null, "movie", f.title, f.year, f.poster).let { e -> owned.of(e)?.let(::entryOf) ?: e } }
                if (films.isEmpty()) throw java.io.IOException("No hay películas suyas en TMDB")
                onPick(films, GoalSource("director", info.name.ifEmpty { name.trim() }))
            }
            busy = false
        }
    }
    ProfileSheet(onDismiss) {
        Text("Traer varias películas", Modifier.padding(horizontal = 20.dp), style = MaterialTheme.typography.titleLarge, color = CL.text)
        Segmented(listOf("Listas", "Colecciones", "Director"), tab, Modifier.padding(horizontal = 16.dp, vertical = 10.dp)) { tab = it; q = ""; error = null }
        if (tab > 0) SearchField(q, { q = it }, Modifier.padding(start = 16.dp, end = 16.dp, bottom = 8.dp).fillMaxWidth(), placeholder = if (tab == 2) "Nombre de un director" else "Buscar una colección", onSearch = { if (tab == 2) director(q) })
        error?.let { Text(it, Modifier.padding(horizontal = 20.dp, vertical = 6.dp), style = MaterialTheme.typography.bodySmall, color = CL.error) }
        if (busy) Box(Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(Modifier.size(24.dp), strokeWidth = 2.dp, color = CL.accent, trackColor = Color.Transparent) }
        else LazyColumn(Modifier.heightIn(max = 420.dp)) {
            when (tab) {
                0 -> {
                    val lists = user.lists.map { l -> l to l.items.filter { it.type == "movie" } }.filter { it.second.isNotEmpty() }
                    if (lists.isEmpty()) item { Empty("No tienes listas con películas.") }
                    items(lists, key = { it.first.id }) { (l, films) -> SourceRow(l.name, films.size) { onPick(films.map { e -> Lists.owned(e, titles)?.let(::entryOf) ?: e.toProfile() }, GoalSource("list", l.name)) } }
                }
                1 -> {
                    val shown = colls.map { c ->
                        c to (c.films.filter { it.isMovie }.map(::entryOf) + c.missing.filter { it.type == "movie" }.map { ProfileEntry(it.key, it.tmdb, null, "movie", it.title, it.year, it.poster, it.backdrop) }).sortedBy { it.year ?: 9999 }
                    }.filter { (c, f) -> f.isNotEmpty() && Tmdb.norm(c.name).contains(n) }
                    if (shown.isEmpty()) item { Empty(if (n.isEmpty()) "No hay colecciones con películas." else "Ninguna colección con ese nombre.") }
                    items(shown, key = { it.first.id }) { (c, films) -> SourceRow(c.name, films.size) { onPick(films, GoalSource("collection", c.name)) } }
                }
                else -> {
                    if (q.isNotBlank()) item(key = "buscar") { SourceRow("Buscar «${q.trim()}» en TMDB", null) { director(q) } }
                    items(directors.filter { Tmdb.norm(it.name).contains(n) }.take(40), key = { it.name }) { d -> SourceRow(d.name, null) { director(d.name) } }
                }
            }
        }
    }
}

@Composable
private fun Empty(text: String) = Text(text, Modifier.padding(20.dp), style = MaterialTheme.typography.bodyMedium, color = CL.text3)

@Composable
private fun SourceRow(name: String, films: Int?, onClick: () -> Unit) = Row(
    Modifier.fillMaxWidth().heightIn(min = 50.dp).tapRow(onClick = onClick).padding(horizontal = 20.dp), verticalAlignment = Alignment.CenterVertically
) {
    Text(name, Modifier.weight(1f), style = MaterialTheme.typography.bodyLarge, color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
    if (films != null) Text(if (films == 1) "1 película" else "$films películas", Modifier.padding(start = 10.dp), style = MaterialTheme.typography.bodySmall, color = CL.text3)
}
