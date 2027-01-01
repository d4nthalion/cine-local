package com.cinelocal.android.ui.screens

import com.cinelocal.android.data.AdminApi

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.withStyle
import com.cinelocal.android.ui.components.AppMenu
import com.cinelocal.android.ui.components.AppMenuItem
import com.cinelocal.android.ui.components.PillChip
import com.cinelocal.android.ui.components.PillChips
import com.cinelocal.android.ui.components.SmallButton
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material.icons.outlined.Campaign
import androidx.compose.ui.graphics.Brush
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.sp
import androidx.compose.material.icons.rounded.Search
import com.cinelocal.android.ui.components.tapFade
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.cinelocal.android.Nav
import com.cinelocal.android.core.Title
import com.cinelocal.android.data.CineServer
import com.cinelocal.android.repo
import com.cinelocal.android.ui.components.Artwork
import com.cinelocal.android.ui.components.BackTopBar
import com.cinelocal.android.ui.components.EmptyState
import com.cinelocal.android.ui.components.MainTopBar
import com.cinelocal.android.ui.components.MenuButton
import com.cinelocal.android.ui.components.TextAction
import com.cinelocal.android.ui.components.TextTabs
import com.cinelocal.android.ui.components.tapRow
import com.cinelocal.android.ui.isWatched
import com.cinelocal.android.ui.theme.CL
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

// Pantallas de lo que llegó al escritorio y a la web (las Colecciones, en Collections.kt): Directores (pestaña de Películas), la campana y, con
// CineLocal Server, Peticiones y el Registro de actividad (administradores)

private val ES = Locale.forLanguageTag("es-ES")

/** "hace 5 min", "hace 3 h", "ayer", "hace 4 días" */
fun ago(ts: Long): String {
    val m = ((System.currentTimeMillis() - ts) / 60000).coerceAtLeast(1)
    if (m < 60) return "hace $m min"
    val h = (m + 30) / 60
    if (h < 24) return "hace $h h"
    val d = (h + 12) / 24
    return if (d == 1L) "ayer" else "hace $d días"
}

// ---------------------------------------------------------------- Directores (pestaña de Películas)

/** Las pestañas de Películas; los premios los da CineLocal Server */
@Composable
fun movieTabs(): List<String> = listOf("Todas", "Estrenos", "Por año", "Directores", "Sagas") +
    if (LocalContext.current.repo.settings.flow.collectAsStateWithLifecycle().value.server) listOf("Premios") else emptyList()

/** Pestañas Películas · Directores, arriba de las dos pantallas */
@Composable
fun MovieTabs(selected: Int, nav: Nav) {
    TextTabs(movieTabs(), selected, { i ->
        if (i != selected) when (i) { 3 -> nav.directors(); 4 -> nav.sagas(); 5 -> nav.awards(); else -> nav.section("movies") }
    }, Modifier.horizontalScroll(androidx.compose.foundation.rememberScrollState(if (selected > 3) Int.MAX_VALUE else 0)).padding(horizontal = 16.dp))
}

data class Director(val name: String, val photo: String?, val films: List<Title>)

fun directorsOf(titles: List<Title>): List<Director> {
    val map = LinkedHashMap<String, Triple<String, String?, MutableList<Title>>>()
    for (t in titles) {
        if (!t.isMovie) continue
        val m = t.meta ?: continue
        val people = m.directors.ifEmpty { m.director?.split(",")?.map { com.cinelocal.android.core.Person(name = it.trim()) }.orEmpty() }
        for (p in people) {
            if (p.name.isBlank()) continue
            val e = map.getOrPut(p.name.lowercase()) { Triple(p.name, p.photo, mutableListOf()) }
            if (e.second == null && p.photo != null) map[p.name.lowercase()] = Triple(e.first, p.photo, e.third)
            map.getValue(p.name.lowercase()).third += t
        }
    }
    return map.values.map { Director(it.first, it.second, it.third.sortedBy { t -> t.year ?: 0 }) }
        .sortedWith(compareByDescending<Director> { it.films.size }.thenBy { it.name })
}

@Composable
fun DirectorsScreen(nav: Nav) {
    val repo = LocalContext.current.repo
    val titles by repo.titles.collectAsStateWithLifecycle()
    val list = remember(titles) { directorsOf(titles) }
    Column(Modifier.fillMaxSize()) {
        MainTopBar(nav, compactLogo = true)
        ScreenTitle("Películas", null)
        MovieTabs(3, nav)
        if (list.isEmpty()) {
            EmptyState("Todavía no hay directores", "Se obtienen de las fichas de TMDB.")
            return
        }
        // como el mockup: Más películas · A-Z, y filas con la foto, cuántas tienes y dos carátulas
        var az by rememberSaveable { mutableStateOf(false) }
        PillChips(listOf("Más películas", "A-Z"), if (az) 1 else 0, { az = it == 1 }, Modifier.padding(horizontal = 16.dp))
        val shown = if (az) list.sortedBy { it.name.lowercase() } else list
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 24.dp)) {
            items(shown, key = { it.name }) { d ->
                Column {
                    Row(Modifier.fillMaxWidth().tapRow { nav.director(d.name) }.padding(horizontal = 4.dp, vertical = 9.dp), verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(48.dp).clip(CircleShape).background(CL.bg3), contentAlignment = Alignment.Center) {
                            Text(d.name.split(' ').filter { it.isNotBlank() }.take(2).joinToString("") { it.take(1).uppercase() }, style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Bold), color = Color(0xFFB4B4C3))
                            if (d.photo != null) Artwork(d.photo, d.name, null, Modifier.fillMaxSize(), placeholderSize = 8)
                        }
                        Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                            Text(d.name, style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold), color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(
                                (if (d.films.size == 1) "1 película" else "${d.films.size} películas") + " · " + d.films.take(3).joinToString(", ") { it.name },
                                Modifier.padding(top = 2.dp), style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.5.sp), color = Color(0xFF8A8A9C),
                                maxLines = 1, overflow = TextOverflow.Ellipsis
                            )
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            d.films.take(2).forEach { t ->
                                Box(Modifier.size(30.dp, 45.dp).clip(RoundedCornerShape(4.dp))) { Artwork(t.meta?.poster, t.name, null, Modifier.fillMaxSize(), placeholderSize = 6) }
                            }
                        }
                    }
                    Box(Modifier.fillMaxWidth().height(1.dp).background(Color(0x0FFFFFFF)))
                }
            }
        }
    }
}

// ---------------------------------------------------------------- Campana

/** Peticiones propias resueltas, novedades y lo que llega de tu watchlist; al abrirla queda todo visto */
@Composable
fun NotificationsScreen(nav: Nav) {
    val repo = LocalContext.current.repo
    val notifs by repo.notifs.collectAsStateWithLifecycle()
    val me by repo.me.collectAsStateWithLifecycle()
    // lo que no había visto se marca mientras está abierta (aunque ya cuente como visto)
    val shownSeen = remember { mutableLongStateOf(notifs?.seenAt ?: 0L) }
    LaunchedEffect(Unit) {
        repo.refreshServerExtras()
        shownSeen.longValue = minOf(shownSeen.longValue, repo.notifs.value?.seenAt ?: shownSeen.longValue)
        repo.notifsSeen()
    }
    val titles by repo.titles.collectAsStateWithLifecycle()
    val rawColls by repo.collections.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    // un mensaje de un administrador (o un aviso cuyo título ya no está) se abre en el cuadro de novedades
    var showing by remember { mutableStateOf<NewsCard?>(null) }
    showing?.let { c -> NewsDialog(listOf(c), nav) { showing = null } }
    Column(Modifier.fillMaxSize()) {
        BackTopBar("Notificaciones", onBack = { nav.back() }, actions = {
            if (!notifs?.items.isNullOrEmpty()) TextAction("Borrar todas", Color(0xFFC084FC), Modifier.padding(end = 6.dp)) { scope.launch { repo.notifsDismiss(null) } }
        })
        val items = notifs?.items.orEmpty()
        if (items.isEmpty()) {
            EmptyState("Nada nuevo", "Aquí aparecen tus peticiones resueltas, lo que llega a la biblioteca y lo que estaba en tu watchlist, de los últimos 30 días.")
            return
        }
        fun open(n: CineServer.Notif) {
            when (n.kind) {
                "request" -> nav.myRequests()
                "collection" -> nav.collection(n.id)
                "admin" -> {
                    val colls = allCollectionsOf(rawColls, titles)
                    when {
                        (n.sub == "title" || n.sub == "upcoming") && titles.any { it.id == n.target } -> nav.detail(n.target!!)
                        n.sub == "collection" && colls.any { it.id == n.target } -> nav.collection(n.target!!)
                        else -> showing = newsCardOf(n, titles, colls)
                    }
                }
                else -> nav.detail(n.id)
            }
        }
        val (fresh, old) = items.partition { it.at > shownSeen.longValue }
        LazyColumn(
            Modifier.fillMaxSize(), contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            if (fresh.isNotEmpty()) item(key = "h-new") { NotifLabel("Nuevas") }
            items(fresh, key = { it.kind + it.id + it.at }) { n ->
                if (n.kind == "admin") AnnounceCard(n, onOpen = { open(n) })
                else NotifRow(n, true, onOpen = { open(n) }) { scope.launch { repo.notifsDismiss(n) } }
            }
            if (old.isNotEmpty() && fresh.isNotEmpty()) item(key = "h-old") { NotifLabel("Antes") }
            items(old, key = { it.kind + it.id + it.at }) { n ->
                NotifRow(n, false, onOpen = { open(n) }) { scope.launch { repo.notifsDismiss(n) } }
            }
        }
    }
}

@Composable
private fun NotifLabel(text: String) = Text(
    text.uppercase(), Modifier.padding(start = 4.dp, top = 8.dp, bottom = 4.dp),
    style = MaterialTheme.typography.labelMedium.copy(letterSpacing = 0.7.sp), color = Color(0xFF8A8A9C)
)

/** «Hace 2 h · Peticiones» */
private fun notifWhen(n: CineServer.Notif) = ago(n.at).replaceFirstChar { it.uppercase() } + when (n.kind) {
    "request" -> " · Peticiones"; "collection" -> " · Colecciones"; "admin" -> " · Aviso"; "watchlist" -> " · Watchlist"; else -> ""
}

/** Fila de una notificación: carátula, texto y cuándo; las nuevas sobre un fondo algo más claro */
@Composable
private fun NotifRow(n: CineServer.Notif, new: Boolean, onOpen: () -> Unit, onDismiss: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(if (new) Color(0x0FFFFFFF) else Color.Transparent)
            .tapRow(onClick = onOpen).padding(start = 10.dp, top = 10.dp, bottom = 10.dp, end = 4.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(Modifier.size(44.dp, 64.dp).clip(RoundedCornerShape(6.dp))) { Artwork(n.poster, n.title, null, Modifier.fillMaxSize(), placeholderSize = 9) }
        Column(Modifier.weight(1f).padding(start = 12.dp)) {
            Text(notifText(n), style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold, lineHeight = 19.sp), color = if (new) CL.text else Color(0xFFD4D4DE))
            Text(notifWhen(n), Modifier.padding(top = 4.dp), style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.sp), color = Color(0xFF9A9AAC))
        }
        Box(Modifier.size(44.dp).clip(CircleShape).tapRow(onClick = onDismiss), contentAlignment = Alignment.Center) {
            Icon(Icons.Rounded.Close, "Borrar", Modifier.size(18.dp), tint = Color(0xFF8A8A9C))
        }
    }
}

/** Aviso nuevo de un administrador, destacado (el del mockup): «x recomienda», el texto y «Ver ficha» */
@Composable
private fun AnnounceCard(n: CineServer.Notif, onOpen: () -> Unit) {
    val shape = RoundedCornerShape(12.dp)
    Column(
        Modifier.fillMaxWidth().clip(shape).background(Brush.linearGradient(listOf(Color(0x338B5CF6), Color(0x1FEC4899))))
            .border(1.dp, Color(0x59A855F7), shape).padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Row(verticalAlignment = Alignment.Top) {
            Box(Modifier.size(36.dp).clip(CircleShape).background(com.cinelocal.android.ui.theme.BrandGradient), contentAlignment = Alignment.Center) {
                Icon(Icons.Outlined.Campaign, null, Modifier.size(18.dp), tint = Color.White)
            }
            Column(Modifier.weight(1f).padding(start = 12.dp)) {
                val head = when (n.sub) {
                    "upcoming" -> if (n.arrived) "Ya está en CineLocal" else "Próximamente en CineLocal"
                    "title", "collection" -> n.by?.let { "$it recomienda" } ?: "Recomendación"
                    else -> n.title.ifBlank { n.by?.let { "Aviso de $it" } ?: "Aviso" }
                }
                Text(head, style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Bold), color = CL.text)
                val body = when (n.sub) {
                    "upcoming" -> "«${n.title}»" + (n.year?.let { " ($it)" } ?: "") + (if (n.arrived) ", que anunciamos" else ": " + upWhen(n.date, n.country, n.dateKind)) + n.text.takeIf { it.isNotBlank() }?.let { ". $it" }.orEmpty()
                    "title", "collection" -> "«${n.title}»" + (n.year?.let { " ($it)" } ?: "") + n.text.takeIf { it.isNotBlank() }?.let { ". $it" }.orEmpty()
                    else -> n.text
                }
                if (body.isNotBlank()) Text(body, Modifier.padding(top = 3.dp), style = MaterialTheme.typography.bodyMedium.copy(lineHeight = 20.sp), color = Color(0xFFD4D4DE))
                Text(notifWhen(n), Modifier.padding(top = 5.dp), style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.sp), color = Color(0xFF9A9AAC))
            }
        }
        SmallButton(
            when (n.sub) { "title" -> "Ver ficha"; "upcoming" -> if (n.arrived) "Ver ficha" else "Ver"; "collection" -> "Ver colección"; else -> "Abrir" }, Modifier.height(36.dp), onClick = onOpen
        )
    }
}

private fun notifText(n: CineServer.Notif): String {
    val name = "«${n.title}»" + (n.year?.let { " ($it)" } ?: "")
    return when (n.kind) {
        "request" -> if (n.status == "done") "Ya puedes ver $name, que pediste" else "Tu petición de $name se ha rechazado" + (n.reply?.let { ": $it" } ?: "")
        "watchlist" -> "De tu watchlist: $name ya está en la biblioteca"
        "collection" -> "Nueva colección: «${n.title}»"
        "admin" -> when (n.sub) {
            "upcoming" -> if (n.arrived) "Ya está en CineLocal: $name, que anunciamos" else "Próximamente en CineLocal: $name · ${upWhen(n.date, n.country, n.dateKind)}" + n.text.takeIf { it.isNotBlank() }?.let { ". $it" }.orEmpty()
            "title" -> (n.by?.let { "$it te recomienda" } ?: "Recomendación:") + " $name" + n.text.takeIf { it.isNotBlank() }?.let { ": $it" }.orEmpty()
            "collection" -> (n.by?.let { "$it te recomienda la colección" } ?: "Colección recomendada:") + " «${n.title}»" + n.text.takeIf { it.isNotBlank() }?.let { ": $it" }.orEmpty()
            else -> n.title + n.text.takeIf { it.isNotBlank() }?.let { ": $it" }.orEmpty()
        }
        else -> (if (n.type == "series") "Novedades en la biblioteca: " else "Nueva en la biblioteca: ") + name
    }
}

// ---------------------------------------------------------------- Peticiones

/** «Peticiones»: un administrador ve las de todos (Administración); los demás, las suyas */
@Composable
fun RequestsScreen(nav: Nav, mine: Boolean = false) {
    val me by LocalContext.current.repo.me.collectAsStateWithLifecycle()
    if (!mine && me?.admin == true) AdminRequests(nav) else MyRequests(nav)
}

/** Carga las peticiones y las vuelve a pedir tras cada cambio */
private class ReqState {
    var data by mutableStateOf<CineServer.Reqs?>(null)
    var error by mutableStateOf<String?>(null)
    var reload by mutableIntStateOf(0)
}

@Composable
private fun rememberReqs(): Pair<ReqState, (String, CineServer.Req, String?, String?) -> Unit> {
    val repo = LocalContext.current.repo
    val scope = rememberCoroutineScope()
    val st = remember { ReqState() }
    LaunchedEffect(st.reload) {
        st.data = try { repo.requestsView().also { st.error = null } } catch (e: Exception) { st.error = e.message; st.data }
    }
    return st to { op, r, status, reply ->
        scope.launch { try { repo.requestOp(op, r.id, status, reply); st.reload++; repo.refreshServerExtras() } catch (e: Exception) { st.error = e.message } }
    }
}

private fun reqSub(r: CineServer.Req) = listOfNotNull(r.year?.toString(), if (r.type == "series") "Serie" else "Película").joinToString(" · ")

/** Pedida hoy / ayer / hace 3 días */
private fun whenAsked(ts: Long): String {
    val d = ((System.currentTimeMillis() - ts) / 86_400_000L)
    return when { d < 1 -> "hoy"; d < 2 -> "ayer"; else -> "hace $d días" }
}

@Composable
private fun ReqLoading() = Box(Modifier.fillMaxWidth().padding(32.dp), contentAlignment = Alignment.Center) {
    CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp, color = CL.accent, trackColor = Color.Transparent)
}

/** Píldora de estado: verde (conseguida), amarilla, gris */
@Composable
private fun StatePill(text: String, kind: Int) {
    val (bg, fg) = when (kind) {
        1 -> Color(0x2422C55E) to Color(0xFF4ADE80)
        2 -> Color(0x24EAB308) to Color(0xFFFACC15)
        3 -> Color(0x24EF4444) to Color(0xFFF87171)
        else -> Color(0x1AFFFFFF) to Color(0xFFD4D4DE)
    }
    Text(
        text, Modifier.background(bg, RoundedCornerShape(50)).padding(horizontal = 8.dp, vertical = 2.dp),
        style = MaterialTheme.typography.labelMedium.copy(fontSize = 11.5.sp, fontWeight = FontWeight.Bold), color = fg, maxLines = 1
    )
}

private val reqCard = Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(Color(0xFF101018))
    .border(1.dp, Color(0x12FFFFFF), RoundedCornerShape(10.dp))

/** «Mis peticiones» como el mockup: Abiertas · Cumplidas · Rechazadas y tarjetas con su estado */
@Composable
private fun MyRequests(nav: Nav) {
    val (st, op) = rememberReqs()
    var tab by rememberSaveable { mutableIntStateOf(0) }
    val all = st.data?.items.orEmpty().filter { it.mine }
    val groups = listOf(all.filter { it.status == "pending" }, all.filter { it.status == "done" }, all.filter { it.status == "rejected" })
    Column(Modifier.fillMaxSize()) {
        BackTopBar("Mis peticiones", onBack = { nav.back() })
        Row(Modifier.padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("Abiertas", "Cumplidas", "Rechazadas").forEachIndexed { i, l -> PillChip("$l · ${groups[i].size}", tab == i) { tab = i } }
        }
        st.error?.let { Text(it, Modifier.padding(16.dp), style = MaterialTheme.typography.bodySmall, color = CL.error) }
        if (st.data == null && st.error == null) { ReqLoading(); return }
        LazyColumn(
            Modifier.fillMaxSize(), contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 6.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            val list = groups[tab]
            if (list.isEmpty()) item {
                Text(
                    when (tab) { 0 -> "No tienes nada pedido."; 1 -> "Aún no se ha cumplido ninguna."; else -> "Ninguna rechazada." },
                    Modifier.padding(vertical = 18.dp).fillMaxWidth(), style = MaterialTheme.typography.bodyMedium, color = CL.text3, textAlign = TextAlign.Center
                )
            }
            items(list, key = { it.id }) { r -> MyRequestCard(r) { op("cancel", r, null, null) } }
            item {
                Box(Modifier.fillMaxWidth().padding(top = 4.dp), contentAlignment = Alignment.Center) {
                    TextAction("Buscar algo para pedir", Color(0xFFC084FC)) { nav.search() }
                }
            }
        }
    }
}

@Composable
private fun MyRequestCard(r: CineServer.Req, onCancel: () -> Unit) {
    var menu by remember { mutableStateOf(false) }
    Box {
        Row(reqCard.tapRow { if (r.status == "pending") menu = true }.padding(12.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.size(52.dp, 78.dp).clip(RoundedCornerShape(6.dp))) { Artwork(r.poster, r.title, null, Modifier.fillMaxSize(), placeholderSize = 9) }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(r.title, Modifier.weight(1f), style = MaterialTheme.typography.titleSmall.copy(fontSize = 15.sp, fontWeight = FontWeight.SemiBold), color = CL.text)
                    when (r.status) {
                        "done" -> StatePill("Conseguida", 1)
                        "rejected" -> StatePill("Rechazada", 3)
                        else -> StatePill("Pendiente", 0)
                    }
                }
                Text(reqSub(r), style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.5.sp), color = Color(0xFF8A8A9C))
                Text(
                    when (r.status) {
                        "done" -> "Ya está en la biblioteca" + (r.resolvedAt?.let { " · " + ago(it) } ?: "")
                        "rejected" -> r.reply?.takeIf { it.isNotBlank() } ?: ("Rechazada" + (r.resolvedAt?.let { " " + ago(it) } ?: ""))
                        else -> "Pedida " + whenAsked(r.at)
                    },
                    style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.5.sp), color = Color(0xFFB4B4C3)
                )
            }
        }
        AppMenu(menu, { menu = false }) { AppMenuItem("Cancelar la petición") { menu = false; onCancel() } }
    }
}

/** Las pestañas de Administración (los .gchip del mockup): cambian de pantalla sin apilarlas */
@Composable
fun AdminTabs(selected: String, nav: Nav) {
    val repo = LocalContext.current.repo
    val me by repo.me.collectAsStateWithLifecycle()
    val pending by repo.pendingRequests.collectAsStateWithLifecycle()
    val toPlace by repo.amuleToPlace.collectAsStateWithLifecycle()
    val tabs = buildList {
        add("requests" to "Peticiones")
        if (me?.downloads == true) add("amule" to "Descargas")
        add("users" to "Usuarios"); add("announce" to "Avisos"); add("wrappedadmin" to "Wrapped"); add("access" to "Registro")
    }
    TextTabs(
        tabs.map { it.second }, tabs.indexOfFirst { it.first == selected }, { i -> if (tabs[i].first != selected) nav.swap(tabs[i].first) },
        Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 12.dp),
        counts = tabs.map { when (it.first) { "requests" -> pending; "amule" -> toPlace; else -> 0 }.takeIf { n -> n > 0 } }
    )
}

/** Peticiones de todos (Administración): «Buscar en aMule», «Ya está» y «Rechazar»; debajo, las resueltas */
@Composable
private fun AdminRequests(nav: Nav) {
    val me by LocalContext.current.repo.me.collectAsStateWithLifecycle()
    val (st, op) = rememberReqs()
    var reject by remember { mutableStateOf<CineServer.Req?>(null) }
    var showDone by rememberSaveable { mutableStateOf(false) }
    Column(Modifier.fillMaxSize()) {
        BackTopBar("Administración", onBack = { nav.back() })
        AdminTabs("requests", nav)
        st.error?.let { Text(it, Modifier.padding(16.dp), style = MaterialTheme.typography.bodySmall, color = CL.error) }
        if (st.data == null && st.error == null) { ReqLoading(); return@Column }
        val all = st.data?.items.orEmpty()
        val pending = all.filter { it.status == "pending" }
        val done = all.filter { it.status != "pending" }
        LazyColumn(
            Modifier.fillMaxSize(), contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            if (pending.isEmpty()) item {
                Text("No hay peticiones pendientes.", Modifier.padding(vertical = 18.dp).fillMaxWidth(), style = MaterialTheme.typography.bodyMedium, color = CL.text3, textAlign = TextAlign.Center)
            }
            items(pending, key = { it.id }) { r ->
                AdminRequestCard(r, op, onAmule = if (me?.downloads == true && (r.tmdb ?: 0) > 0) {
                    { nav.amuleSearch(r.title + (r.year?.let { " $it" } ?: ""), AdminApi.Target(r.tmdb!!, r.type, r.title, r.year)) }
                } else null) { reject = r }
            }
            if (done.isNotEmpty()) item(key = "done") {
                Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                    TextAction((if (showDone) "Ocultar" else "Ver") + " las resueltas · ${done.size}", Color(0xFFC084FC)) { showDone = !showDone }
                }
            }
            if (showDone) items(done, key = { it.id }) { r -> AdminRequestCard(r, op, null) {} }
        }
    }
    reject?.let { r -> RejectDialog(r, onDismiss = { reject = null }) { reply -> reject = null; op("resolve", r, "rejected", reply) } }
}

@Composable
private fun AdminRequestCard(r: CineServer.Req, op: (String, CineServer.Req, String?, String?) -> Unit, onAmule: (() -> Unit)?, onReject: () -> Unit) {
    Column(reqCard.padding(12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.size(48.dp, 72.dp).clip(RoundedCornerShape(6.dp))) { Artwork(r.poster, r.title, null, Modifier.fillMaxSize(), placeholderSize = 9) }
            Column(Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(r.title, Modifier.weight(1f), style = MaterialTheme.typography.titleSmall.copy(fontSize = 15.sp, fontWeight = FontWeight.SemiBold), color = CL.text)
                    if (r.status == "done") StatePill("Conseguida", 1) else if (r.status == "rejected") StatePill("Rechazada", 3)
                }
                Text(reqSub(r), Modifier.padding(top = 2.dp), style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.5.sp), color = Color(0xFF8A8A9C))
                val who = r.users.map { it.user }.let { if (it.size > 1) it.dropLast(1).joinToString(", ") + " y " + it.last() else it.firstOrNull().orEmpty() }
                Text(
                    buildAnnotatedString {
                        append("Pedida por "); withStyle(SpanStyle(color = CL.text, fontWeight = FontWeight.Bold)) { append(who) }; append(" · " + ago(r.at))
                    },
                    Modifier.padding(top = 6.dp), style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.5.sp), color = Color(0xFFB4B4C3)
                )
                r.users.mapNotNull { u -> u.note?.takeIf { it.isNotBlank() }?.let { "«$it»" + if (r.users.size > 1) " (${u.user})" else "" } }.forEach {
                    Text(it, Modifier.padding(top = 2.dp), style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.5.sp), color = CL.text2)
                }
                if (r.status != "pending") Text(
                    (if (r.status == "done") "Conseguida" else "Rechazada") + (r.resolvedAt?.let { " " + ago(it) } ?: "") +
                        (r.resolvedBy?.let { " por $it" } ?: "") + (r.reply?.let { " · «$it»" } ?: ""),
                    Modifier.padding(top = 2.dp), style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.5.sp), color = CL.text3
                )
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (r.status == "pending") {
                if (onAmule != null) SmallButton("Buscar en aMule", Modifier.weight(1f), grad = true, onClick = onAmule)
                else Spacer(Modifier.weight(1f))
                SmallButton("Ya está", ghost = true) { op("resolve", r, "done", null) }
                SmallButton("Rechazar", ghost = true, onClick = onReject)
            } else {
                Spacer(Modifier.weight(1f))
                SmallButton("Volver a pendiente", ghost = true) { op("resolve", r, "pending", null) }
                SmallButton("Borrar", ghost = true) { op("remove", r, null, null) }
            }
        }
    }
}

@Composable
private fun RejectDialog(r: CineServer.Req, onDismiss: () -> Unit, onConfirm: (String) -> Unit) {
    var reply by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss, containerColor = CL.bg4, shape = RoundedCornerShape(8.dp), tonalElevation = 0.dp,
        title = { Text("Rechazar «${r.title}»", style = MaterialTheme.typography.headlineSmall, color = CL.text) },
        text = {
            OutlinedTextField(
                reply, { reply = it.take(300) }, Modifier.fillMaxWidth(), placeholder = { Text("Motivo (opcional): no hay buena copia…") },
                colors = OutlinedTextFieldDefaults.colors(focusedTextColor = CL.text, unfocusedTextColor = CL.text, focusedBorderColor = CL.accent, cursorColor = CL.accent)
            )
        },
        confirmButton = { TextAction("Rechazar", CL.error) { onConfirm(reply.trim()) } },
        dismissButton = { TextAction("Cancelar") { onDismiss() } }
    )
}

// ---------------------------------------------------------------- Registro (administradores)

private val ACCESS_KIND = mapOf(
    "play" to "Reproducción", "remux" to "Reproducción (reempaquetado)", "transcode" to "Reproducción (convertido)", "download" to "Descarga",
    "login" to "Inicio de sesión", "login-failed" to "Intento fallido", "logout" to "Cierre de sesión",
    "open" to "Abrir reproductor", "watched" to "Marcado como visto", "unwatched" to "Marcado como no visto",
    "fav-add" to "Añadido a la Watchlist", "fav-remove" to "Quitado de la Watchlist",
    "collection-create" to "Colección creada", "collection-update" to "Colección cambiada", "collection-delete" to "Colección borrada",
    "list-create" to "Lista creada", "list-rename" to "Lista renombrada", "list-delete" to "Lista borrada", "list-add" to "Añadido a una lista", "list-remove" to "Quitado de una lista",
    "request-create" to "Petición", "request-cancel" to "Petición cancelada", "request-resolve" to "Petición resuelta", "request-remove" to "Petición borrada",
    "settings" to "Ajustes", "tv-link" to "Tele vinculada", "scan" to "Escaneo", "meta-refresh" to "Buscar fichas", "identify" to "Ficha corregida", "poster" to "Carátula cambiada",
    "error" to "Error", "client-error" to "Error en la app"
)
private val ACCESS_TYPES = listOf("" to "Todo", "video" to "Vídeo", "action" to "Acciones", "session" to "Sesiones", "error" to "Errores")
private val ACCESS_DAYS = listOf(1 to "Hoy y ayer", 7 to "7 días", 30 to "30 días", 90 to "90 días", 365 to "Último año")

/** Qué ha visto o descargado cada usuario, desde dónde, lo que ha hecho y sus errores (como Registro del escritorio) */
@Composable
fun AccessScreen(nav: Nav) {
    val repo = LocalContext.current.repo
    var type by rememberSaveable { mutableIntStateOf(0) }
    var days by rememberSaveable { mutableIntStateOf(1) }
    var user by rememberSaveable { mutableStateOf("") }
    var page by remember { mutableStateOf<CineServer.AccessPage?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(type, days, user) {
        page = null
        page = try { repo.access(ACCESS_DAYS[days].first, user, ACCESS_TYPES[type].first).also { error = null } } catch (e: Exception) { error = e.message; null }
    }
    Column(Modifier.fillMaxSize()) {
        BackTopBar("Administración", onBack = { nav.back() })
        AdminTabs("access", nav)
        PillChips(ACCESS_TYPES.map { it.second }, type, { type = it }, Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp))
        Row(Modifier.padding(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            MenuButton("Periodo", ACCESS_DAYS[days].second, ACCESS_DAYS.map { it.second }, days) { days = it }
            val users = listOf("") + (page?.users.orEmpty() + user).filter { it.isNotBlank() }.distinct()
            MenuButton("Usuario", user.ifBlank { "Todos" }, users.map { it.ifBlank { "Todos los usuarios" } }, users.indexOf(user).coerceAtLeast(0)) { user = users[it] }
        }
        error?.let { EmptyState("No se pudo cargar", "", error = true, detail = it); return }
        val p = page ?: run {
            Box(Modifier.fillMaxWidth().padding(32.dp), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp, color = CL.accent, trackColor = Color.Transparent)
            }
            return
        }
        if (p.items.isEmpty()) { EmptyState("Nada en este periodo", "Prueba con más días o quita los filtros."); return }
        val dayFmt = SimpleDateFormat("EEEE d 'de' MMMM", ES)
        val timeFmt = SimpleDateFormat("HH:mm", ES)
        val byDay = p.items.groupBy { dayFmt.format(Date(it.at)) }
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
            if (p.total > p.items.size) item { Text("Se muestran los ${p.items.size} más recientes de ${p.total}.", Modifier.padding(16.dp), style = MaterialTheme.typography.bodySmall, color = CL.text3) }
            byDay.forEach { (d, rows) ->
                item(key = "d$d") {
                    Text(d.replaceFirstChar { it.uppercase() }, Modifier.padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 4.dp), style = MaterialTheme.typography.labelSmall, color = CL.text3)
                }
                items(rows, key = { "${it.at}-${it.kind}-${it.user}-${it.file}" }) { e -> AccessRow(e, timeFmt.format(Date(e.at))) }
            }
        }
    }
}

/** Lo que ha hecho, como frase («ha pedido», «está viendo»…) */
private fun accessVerb(e: CineServer.Access): String = when (e.kind) {
    "play", "remux", "transcode" -> if (e.live) "está viendo" else "ha visto"
    "download" -> "ha descargado"
    "login" -> "ha entrado"; "login-failed" -> "intento de entrada fallido"; "logout" -> "ha salido"
    "watched" -> "ha marcado como vista"; "unwatched" -> "ha marcado como no vista"
    "fav-add" -> "ha añadido a la Watchlist"; "fav-remove" -> "ha quitado de la Watchlist"
    "list-add" -> "ha añadido a una lista"; "list-remove" -> "ha quitado de una lista"
    "list-create" -> "ha creado la lista"; "list-delete" -> "ha borrado la lista"; "list-rename" -> "ha renombrado la lista"
    "request-create" -> "ha pedido"; "request-cancel" -> "ha cancelado la petición de"; "request-resolve" -> "ha resuelto la petición de"
    "request-remove" -> "ha borrado la petición de"
    "poster" -> "ha cambiado la carátula de"; "identify" -> "ha corregido la ficha de"
    "tv-link" -> "ha vinculado una tele"
    "download-download" -> "ha mandado a aMule"; "download-place" -> "ha colocado"; "download-cancel" -> "ha cancelado la descarga de"
    "collection-create" -> "ha creado la colección"; "collection-update" -> "ha cambiado la colección"; "collection-delete" -> "ha borrado la colección"
    else -> (ACCESS_KIND[e.kind] ?: e.kind).replaceFirstChar { it.lowercase() } + if (e.title != null) ":" else ""
}

@Composable
private fun AccessRow(e: CineServer.Access, time: String) {
    val video = e.kind in setOf("play", "remux", "transcode", "download")
    val bad = e.kind in setOf("login-failed", "error", "client-error")
    val session = e.kind in setOf("login", "logout", "tv-link")
    val dot = when { bad -> Color(0xFFEF4444); video -> Color(0xFFA855F7); session -> Color(0xFF22C55E); else -> Color(0xFFFACC15) }
    val detail = e.detail?.lineSequence()?.firstOrNull()?.takeIf { it.isNotBlank() && it != accessVerb(e) && !it.startsWith("Ha vinculado") }
    val span = if (video && e.end != null) ((e.end - e.at) / 60000).let { if (it < 1) null else if (it < 60) "$it min" else "${it / 60} h ${it % 60} min" } else null
    val size = if (video && (e.bytes ?: 0) > 0) e.bytes!!.let { if (it >= 1e9) String.format(ES, "%.1f GB", it / 1e9) else "${(it / 1e6).toLong().coerceAtLeast(1)} MB" } else null
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
        Row(Modifier.fillMaxWidth().padding(vertical = 7.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.padding(top = 6.dp).size(8.dp).background(dot, CircleShape))
            Column(Modifier.weight(1f)) {
                Text(
                    buildAnnotatedString {
                        withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(e.user ?: "—") }
                        // «ha quitado Taxi Driver de una lista»: el título va antes del complemento
                        val v = accessVerb(e)
                        val tail = listOf(" de una lista", " a una lista", " a la Watchlist", " de la Watchlist").firstOrNull { v.endsWith(it) }
                        if (tail != null && e.title != null) append(" " + v.removeSuffix(tail) + " " + e.title + tail)
                        else { append(" $v"); e.title?.let { append(" $it") } }
                    },
                    style = MaterialTheme.typography.bodyMedium.copy(lineHeight = 20.sp), color = if (bad) Color(0xFFF87171) else CL.text,
                    maxLines = 2, overflow = TextOverflow.Ellipsis
                )
                val meta = listOfNotNull(detail, if (video) e.file?.substringAfterLast('/') else null, e.client, e.ip, span, size)
                if (meta.isNotEmpty()) Text(
                    meta.joinToString(" · "), Modifier.padding(top = 2.dp), style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.sp),
                    color = Color(0xFF7A7A8C), maxLines = 2, overflow = TextOverflow.Ellipsis
                )
            }
            Text(time, style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.sp, fontFeatureSettings = "tnum"), color = Color(0xFF8A8A9C))
        }
        Box(Modifier.fillMaxWidth().height(1.dp).background(Color(0x0FFFFFFF)))
    }
}

