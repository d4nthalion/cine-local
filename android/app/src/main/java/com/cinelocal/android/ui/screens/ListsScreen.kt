package com.cinelocal.android.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.MoreVert
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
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
import com.cinelocal.android.core.Lists
import com.cinelocal.android.core.Title
import com.cinelocal.android.core.UserList
import com.cinelocal.android.repo
import com.cinelocal.android.ui.components.AppMenu
import com.cinelocal.android.ui.components.AppMenuItem
import com.cinelocal.android.ui.components.Artwork
import com.cinelocal.android.ui.components.BarIcon
import com.cinelocal.android.ui.components.EmptyState
import com.cinelocal.android.ui.components.ListNameDialog
import com.cinelocal.android.ui.components.MainTopBar
import com.cinelocal.android.ui.components.MissingCard
import com.cinelocal.android.ui.components.PillChip
import com.cinelocal.android.ui.components.PosterCard
import com.cinelocal.android.ui.components.RequestSheet
import com.cinelocal.android.ui.components.TextTabs
import com.cinelocal.android.ui.components.tapFade
import com.cinelocal.android.ui.components.tapRow
import com.cinelocal.android.ui.fraction
import com.cinelocal.android.ui.isWatched
import com.cinelocal.android.ui.lbOf
import com.cinelocal.android.ui.theme.CL
import kotlinx.coroutines.launch

/** La pestaña de Listas que está abierta (Watchlist, Mis listas o Letterboxd), compartida con Colecciones */
object ListsTab {
    var value by mutableIntStateOf(0)
    /** la lista que hay que abrir al llegar (desde el perfil) */
    var pending by mutableStateOf<String?>(null)
    const val WATCHLIST = 0
    const val MINE = 1
    const val COLLECTIONS = 2
    const val LETTERBOXD = 3
}

/** ¿Sale la pestaña de Letterboxd? (con perfil o con algo en su watchlist) */
@Composable
fun rememberLbOn(): Boolean {
    val repo = LocalContext.current.repo
    val settings by repo.settings.flow.collectAsStateWithLifecycle()
    val lb by repo.lbEntries.collectAsStateWithLifecycle()
    return settings.lbUser.isNotBlank() || lb.any { it.film.watchlist }
}

/** Pestañas de Listas como el mockup: Watchlist · Mis listas · Colecciones · Letterboxd */
@Composable
fun ListsSections(selected: Int, nav: Nav, onPick: ((Int) -> Unit)? = null) {
    val lbOn = rememberLbOn()
    val tabs = listOf("Watchlist", "Mis listas", "Colecciones") + if (lbOn) listOf("Letterboxd") else emptyList()
    TextTabs(tabs, selected, { i ->
        if (i == selected) return@TextTabs
        if (i == ListsTab.COLLECTIONS) nav.tab("collections")
        else {
            ListsTab.value = i
            if (onPick != null) onPick(i) else nav.tab("list")
        }
    }, Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp))
}

/**
 * Listas: la Watchlist (lo que tienes y, apagado, lo que no; debajo, tus listas), Mis listas (abrir, crear, renombrar,
 * eliminar) y la watchlist de Letterboxd. Las colecciones tienen su propia pantalla con estas mismas pestañas.
 */
@Composable
fun ListsScreen(nav: Nav) {
    val repo = LocalContext.current.repo
    val scope = rememberCoroutineScope()
    val user by repo.userState.flow.collectAsStateWithLifecycle()
    val lbOn = rememberLbOn()
    var open by rememberSaveable { mutableStateOf<String?>(null) }
    var creating by remember { mutableStateOf(false) }
    var renaming by remember { mutableStateOf<UserList?>(null) }
    var deleting by remember { mutableStateOf<UserList?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    val watchlist = Lists.watchlist(user.lists) ?: UserList(Lists.WATCHLIST, "Watchlist")
    val mine = user.lists.filter { it.id != Lists.WATCHLIST }
    val tab = ListsTab.value.let { if (it == ListsTab.LETTERBOXD && !lbOn) ListsTab.WATCHLIST else it }
    val opened = mine.firstOrNull { it.id == open }.takeIf { tab == ListsTab.MINE }
    BackHandler(opened != null) { open = null }
    LaunchedEffect(ListsTab.pending) {
        val id = ListsTab.pending ?: return@LaunchedEffect
        ListsTab.value = if (id == Lists.WATCHLIST) ListsTab.WATCHLIST else ListsTab.MINE
        open = id.takeIf { it != Lists.WATCHLIST }
        ListsTab.pending = null
    }

    fun op(block: suspend () -> Unit) = scope.launch {
        error = try { block(); null } catch (e: Exception) { e.message ?: e.javaClass.simpleName }
    }

    Column(Modifier.fillMaxSize()) {
        MainTopBar(nav, compactLogo = true)
        ScreenTitle("Listas", null)
        ListsSections(tab, nav) { open = null }
        error?.let { Text(it, Modifier.padding(horizontal = 20.dp), style = MaterialTheme.typography.bodySmall, color = CL.error) }
        when {
            tab == ListsTab.LETTERBOXD -> WatchlistBody(nav)
            opened != null -> ListBody(opened, nav, header = {
                Row(Modifier.fillMaxWidth().padding(end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                    BarIcon(Icons.AutoMirrored.Rounded.ArrowBack, "Volver a tus listas") { open = null }
                    Text(opened.name, Modifier.weight(1f), style = MaterialTheme.typography.titleLarge.copy(fontSize = 18.sp, fontWeight = FontWeight.Bold), color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    var menu by remember { mutableStateOf(false) }
                    Box {
                        BarIcon(Icons.Rounded.MoreVert, "Opciones de la lista") { menu = true }
                        AppMenu(menu, { menu = false }) {
                            AppMenuItem("Renombrar") { menu = false; renaming = opened }
                            AppMenuItem("Eliminar") { menu = false; deleting = opened }
                        }
                    }
                }
            })
            tab == ListsTab.MINE -> MyLists(mine, nav, onOpen = { open = it.id }, onCreate = { creating = true })
            else -> ListBody(watchlist, nav, footer = mine to { l: UserList -> ListsTab.value = ListsTab.MINE; open = l.id }, onCreate = { creating = true })
        }
    }

    if (creating) ListNameDialog("Nueva lista", onDismiss = { creating = false }) { name ->
        creating = false
        op { repo.listOp("create", name = name); ListsTab.value = ListsTab.MINE; open = repo.userState.value.lists.lastOrNull()?.id }
    }
    renaming?.let { l ->
        ListNameDialog("Renombrar lista", l.name, onDismiss = { renaming = null }) { name ->
            renaming = null
            op { repo.listOp("rename", id = l.id, name = name) }
        }
    }
    deleting?.let { l ->
        AlertDialog(
            onDismissRequest = { deleting = null },
            containerColor = CL.bg2,
            title = { Text("¿Eliminar «${l.name}»?", color = CL.text) },
            text = { Text("Se borra la lista y sus ${l.items.size} títulos guardados en ella. Las películas y series de tu biblioteca no se tocan.", color = CL.text2) },
            confirmButton = { TextButton({ deleting = null; open = null; op { repo.listOp("delete", id = l.id) } }) { Text("Eliminar", color = CL.error) } },
            dismissButton = { TextButton({ deleting = null }) { Text("Cancelar", color = CL.text2) } }
        )
    }
}

private enum class Have(val label: String) { ALL("Todo"), OWNED("Disponibles"), MISSING("Por pedir") }

/**
 * Una lista en cuadrícula: píldoras «Todo · 14 / Disponibles · 9 / Por pedir · 5», lo que tienes con su póster y lo que
 * no, apagado. En la Watchlist, debajo, «Mis listas» con «+ Nueva lista» ([footer]).
 */
@Composable
private fun ListBody(
    l: UserList, nav: Nav, header: (@Composable () -> Unit)? = null,
    footer: Pair<List<UserList>, (UserList) -> Unit>? = null, onCreate: (() -> Unit)? = null
) {
    val repo = LocalContext.current.repo
    val titles by repo.titles.collectAsStateWithLifecycle()
    val progress by repo.progress.flow.collectAsStateWithLifecycle()
    val user by repo.userState.flow.collectAsStateWithLifecycle()
    val lbById by repo.lbById.collectAsStateWithLifecycle()
    var sheet by remember { mutableStateOf<LbEntry?>(null) }
    var have by rememberSaveable(l.id) { mutableStateOf(Have.ALL) }
    val entries = l.items.map { it to Lists.owned(it, titles) }.filter { (e, t) -> t != null || e.tmdb != null }
    val owned = entries.count { it.second != null }
    val shown = when (have) {
        Have.ALL -> entries
        Have.OWNED -> entries.filter { it.second != null }
        Have.MISSING -> entries.filter { it.second == null }
    }

    LazyVerticalGrid(
        columns = GridCells.Adaptive(100.dp),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 24.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
        modifier = Modifier.fillMaxSize()
    ) {
        header?.let { h -> item(key = "head", span = { GridItemSpan(maxLineSpan) }) { h() } }
        if (entries.isNotEmpty()) item(key = "pills", span = { GridItemSpan(maxLineSpan) }) {
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(Have.ALL to entries.size, Have.OWNED to owned, Have.MISSING to entries.size - owned).forEach { (h, n) ->
                    PillChip("${h.label} · $n", have == h) { have = h }
                }
            }
        }
        if (entries.isEmpty()) item(key = "empty", span = { GridItemSpan(maxLineSpan) }) {
            Text(
                if (l.id == Lists.WATCHLIST) "Tu Watchlist está vacía: pulsa «Watchlist» en la ficha de una película o serie para apuntarla aquí."
                else "Lista vacía: pulsa «Lista» en la ficha de una película o serie, o «Guardar en lista» en una que no tengas.",
                Modifier.padding(horizontal = 4.dp, vertical = 12.dp), style = MaterialTheme.typography.bodyMedium, color = CL.text3
            )
        }
        items(shown, key = { it.first.key }) { (e, t) ->
            if (t != null) PosterCard(t, isWatched(t, progress), if (t.isMovie) fraction(progress[t.item.path]?.takeIf { !it.watched }) else 0f, null, lbOf(t, lbById)) { nav.detail(t.id) }
            else Lists.asLbEntry(e).let { lb -> MissingCard(lb, null, lb.key in user.requested, entry = e) { sheet = lb } }
        }
        if (footer != null) {
            item(key = "mineH", span = { GridItemSpan(maxLineSpan) }) { MyListsHeader(Modifier.padding(top = 8.dp), onCreate) }
            items(footer.first, key = { "row-" + it.id }, span = { GridItemSpan(maxLineSpan) }) { ul -> ListRow(ul, titles) { footer.second(ul) } }
        }
    }
    sheet?.let { RequestSheet(it, nav) { sheet = null } }
}

@Composable
private fun MyListsHeader(modifier: Modifier = Modifier, onCreate: (() -> Unit)?) {
    Row(modifier.fillMaxWidth().padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Text("Mis listas", Modifier.weight(1f), style = MaterialTheme.typography.titleLarge.copy(fontSize = 17.sp, fontWeight = FontWeight.Bold), color = CL.text)
        if (onCreate != null) Text(
            "+ Nueva lista", Modifier.tapFade(onClick = onCreate).padding(vertical = 8.dp),
            style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.5.sp), color = Color(0xFFC084FC)
        )
    }
}

/** Mis listas: una fila por lista y «+ Nueva lista» */
@Composable
private fun MyLists(lists: List<UserList>, nav: Nav, onOpen: (UserList) -> Unit, onCreate: () -> Unit) {
    val titles by LocalContext.current.repo.titles.collectAsStateWithLifecycle()
    Column(Modifier.fillMaxSize().padding(horizontal = 16.dp)) {
        MyListsHeader(onCreate = onCreate)
        if (lists.isEmpty()) Text(
            "Aún no tienes listas. Crea una y añade títulos desde su ficha («Lista») o desde los que no tienes («Guardar en lista»).",
            Modifier.padding(horizontal = 4.dp, vertical = 8.dp), style = MaterialTheme.typography.bodyMedium, color = CL.text3
        )
        lists.forEach { ListRow(it, titles) { onOpen(it) } }
    }
}

/** Fila de una lista: dos carátulas superpuestas, el nombre y cuántos títulos tiene */
@Composable
private fun ListRow(l: UserList, titles: List<Title>, onClick: () -> Unit) {
    Row(Modifier.fillMaxWidth().tapRow(onClick = onClick).padding(horizontal = 4.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(width = 54.dp, height = 51.dp)) {
            l.items.take(2).forEachIndexed { i, e ->
                val poster = Lists.owned(e, titles)?.meta?.poster ?: e.poster
                Box(Modifier.offset(x = if (i == 1) 20.dp else 0.dp).size(width = 34.dp, height = 51.dp).clip(RoundedCornerShape(4.dp)).background(CL.bg3)) {
                    Artwork(poster, e.title, null, Modifier.fillMaxSize(), placeholderSize = 8)
                }
            }
            if (l.items.isEmpty()) Box(Modifier.size(width = 34.dp, height = 51.dp).clip(RoundedCornerShape(4.dp)).background(CL.bg3))
        }
        Column(Modifier.weight(1f).padding(start = 12.dp)) {
            Text(l.name, style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold), color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(if (l.items.size == 1) "1 título" else "${l.items.size} títulos", style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.5.sp), color = Color(0xFF8A8A9C))
        }
    }
}

