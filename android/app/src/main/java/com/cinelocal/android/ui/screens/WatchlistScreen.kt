package com.cinelocal.android.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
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
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.cinelocal.android.Nav
import com.cinelocal.android.core.LbEntry
import com.cinelocal.android.repo
import com.cinelocal.android.ui.components.Artwork
import com.cinelocal.android.ui.components.BackTopBar
import com.cinelocal.android.ui.components.EmptyState
import com.cinelocal.android.ui.components.LbDots
import com.cinelocal.android.ui.components.PillChip
import com.cinelocal.android.ui.components.RequestSheet
import com.cinelocal.android.ui.components.tapFade
import com.cinelocal.android.ui.components.tapRow
import com.cinelocal.android.ui.theme.CL
import com.cinelocal.android.ui.watchlistEntries
import kotlinx.coroutines.launch

/** Watchlist de Letterboxd: las que tienes en la biblioteca y las que no */
@Composable
fun WatchlistScreen(nav: Nav) {
    Column(Modifier.fillMaxSize()) {
        BackTopBar("Watchlist", onBack = { nav.back() }, kicker = "LETTERBOXD", kickerDots = true)
        WatchlistBody(nav)
    }
}

/**
 * La watchlist de Letterboxd como el mockup: arriba de quién es, cuántas y «Actualizar»; píldoras «En CineLocal · n» y
 * «No las tienes · n»; y una fila por película con «Ver» (la tienes), «Pedir» o «Pedida»
 */
@Composable
fun WatchlistBody(nav: Nav) {
    val repo = LocalContext.current.repo
    val scope = rememberCoroutineScope()
    val titles by repo.titles.collectAsStateWithLifecycle()
    val entries by repo.lbEntries.collectAsStateWithLifecycle()
    val settings by repo.settings.flow.collectAsStateWithLifecycle()
    val user by repo.userState.flow.collectAsStateWithLifecycle()
    var owned by rememberSaveable { mutableStateOf(true) }
    var syncing by remember { mutableStateOf(false) }
    var sheet by remember { mutableStateOf<LbEntry?>(null) }

    val all = watchlistEntries(entries, titles)
    val have = all.count { it.second != null }
    if (all.isEmpty()) {
        EmptyState(
            "Tu watchlist de Letterboxd está vacía",
            if (settings.lbUser.isNotBlank()) "Sincroniza tu perfil desde Ajustes." else "Conecta tu perfil de Letterboxd en Ajustes.",
            "Ajustes", onAction = nav::settings
        )
        return
    }
    val shown = all.filter { (it.second != null) == owned }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 24.dp)) {
        item(key = "head") {
            Row(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(CL.bg2).border(1.dp, Color(0x17FFFFFF), RoundedCornerShape(10.dp))
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                LbDots(10.dp, 3.dp)
                Text(
                    buildAnnotatedString {
                        append("Watchlist")
                        if (settings.lbUser.isNotBlank()) { append(" de "); withStyle(SpanStyle(color = CL.text, fontWeight = FontWeight.Bold)) { append(settings.lbUser) } }
                        append(" · ${all.size} títulos")
                    },
                    Modifier.weight(1f).padding(horizontal = 10.dp), style = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp), color = CL.text2
                )
                if (settings.lbUser.isNotBlank()) SmallButton(if (syncing) "Actualizando…" else "Actualizar", ghost = true) {
                    if (!syncing) scope.launch { syncing = true; runCatching { repo.lbSync() }; syncing = false }
                }
            }
        }
        item(key = "pills") {
            Row(Modifier.padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                PillChip("En CineLocal · $have", owned) { owned = true }
                PillChip("No las tienes · ${all.size - have}", !owned) { owned = false }
            }
        }
        items(shown, key = { it.first.key }) { (e, t) ->
            Row(
                Modifier.fillMaxWidth().tapRow { if (t != null) nav.detail(t.id) else sheet = e }.padding(vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Box(Modifier.size(width = 40.dp, height = 60.dp).clip(RoundedCornerShape(5.dp)).background(CL.bg3)) {
                    Artwork(t?.meta?.poster ?: e.poster, e.film.title, null, Modifier.fillMaxSize(), placeholderSize = 8)
                }
                Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                    Text(t?.name ?: e.localTitle ?: e.film.title, style = MaterialTheme.typography.bodyMedium.copy(fontSize = 14.sp, fontWeight = FontWeight.SemiBold), color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    val dir = t?.meta?.director?.split(",")?.firstOrNull()?.trim()
                    Text(listOfNotNull((t?.year ?: e.film.year)?.toString(), dir).joinToString(" · "), Modifier.padding(top = 2.dp), style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.5.sp), color = Color(0xFF8A8A9C))
                }
                when {
                    t != null -> SmallButton("Ver") { nav.play(t.id) }
                    e.key in user.requested -> SmallButton("Pedida", done = true) { sheet = e }
                    else -> SmallButton("Pedir", ghost = true) { sheet = e }
                }
            }
            Box(Modifier.fillMaxWidth().height(1.dp).background(Color(0x0FFFFFFF)))
        }
    }
    sheet?.let { RequestSheet(it, nav) { sheet = null } }
}

/** El botón pequeño (.sm del mockup): 32 de alto, blanco, gris o verde */
@Composable
private fun SmallButton(text: String, ghost: Boolean = false, done: Boolean = false, onClick: () -> Unit) {
    val (bg, fg) = when {
        done -> Color(0x2422C55E) to Color(0xFF4ADE80)
        ghost -> Color(0x6B6E6E82) to Color.White
        else -> Color.White to Color(0xFF0A0A0F)
    }
    Box(Modifier.height(32.dp).clip(RoundedCornerShape(8.dp)).background(bg).tapFade(onClick = onClick).padding(horizontal = 12.dp), contentAlignment = Alignment.Center) {
        Text(text, style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp, fontWeight = FontWeight.SemiBold), color = fg, maxLines = 1)
    }
}
