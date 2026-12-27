package com.cinelocal.android.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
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
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowForwardIos
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Folder
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material.icons.rounded.Tv
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import kotlinx.serialization.json.put
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.cinelocal.android.Nav
import com.cinelocal.android.ui.components.UserInitial
import com.cinelocal.android.core.Title
import com.cinelocal.android.core.Editions
import com.cinelocal.android.data.AdminApi
import com.cinelocal.android.repo
import com.cinelocal.android.ui.components.SmallButton
import com.cinelocal.android.ui.components.AccentButton
import com.cinelocal.android.ui.components.Artwork
import com.cinelocal.android.ui.components.BackTopBar
import com.cinelocal.android.ui.components.BarIcon
import com.cinelocal.android.ui.components.EmptyState
import com.cinelocal.android.ui.components.PillChips
import com.cinelocal.android.ui.components.PillChip
import com.cinelocal.android.ui.components.SearchField
import com.cinelocal.android.ui.components.PrimaryButton
import com.cinelocal.android.ui.components.SecondaryButton
import com.cinelocal.android.ui.components.TextAction
import com.cinelocal.android.ui.components.tapFade
import com.cinelocal.android.ui.components.tapRow
import com.cinelocal.android.ui.theme.BrandGradient
import com.cinelocal.android.ui.theme.BrandGradientH
import com.cinelocal.android.ui.theme.CL
import com.cinelocal.android.ui.theme.TNUM
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

// ------------------------------------------------------------------------------------------------ piezas comunes

private val okC = Color(0xFF4ADE80)
private val warnC = Color(0xFFFACC15)
private val cardBorder = Color(0x12FFFFFF)

/** Tarjeta de administración: bg2, borde fino, radio 10 */
@Composable
internal fun AdminCard(modifier: Modifier = Modifier, tint: Color? = null, content: @Composable ColumnScope.() -> Unit) {
    val shape = RoundedCornerShape(10.dp)
    Column(
        modifier.fillMaxWidth().clip(shape).background(tint?.copy(alpha = .06f) ?: CL.bg2)
            .border(1.dp, tint?.copy(alpha = .3f) ?: cardBorder, shape).padding(12.dp),
        content = content
    )
}

/** Píldora de estado (ok, aviso, neutra) */
@Composable
internal fun StatusPill(text: String, color: Color) = Text(
    text, Modifier.background(color.copy(alpha = .14f), RoundedCornerShape(50)).padding(horizontal = 8.dp, vertical = 3.dp),
    style = MaterialTheme.typography.labelMedium.copy(fontSize = 11.sp), color = color, maxLines = 1
)

@Composable
private fun SectionTitle(text: String, modifier: Modifier = Modifier) = Text(
    text, modifier.padding(top = 6.dp, bottom = 2.dp), style = MaterialTheme.typography.titleMedium, color = CL.text2
)

/** Interruptor con el degradado de la marca cuando está activo (como los de la web) */
@Composable
internal fun GradSwitch(on: Boolean, enabled: Boolean = true, onChange: (Boolean) -> Unit) {
    Box(
        Modifier.size(width = 42.dp, height = 24.dp).clip(RoundedCornerShape(12.dp))
            .background(if (on) BrandGradient else SolidColor(Color(0x2EFFFFFF)))
            .tapFade(enabled = enabled) { onChange(!on) }
    ) {
        Box(Modifier.align(if (on) Alignment.CenterEnd else Alignment.CenterStart).padding(3.dp).size(18.dp).background(Color.White, CircleShape))
    }
}

/** Fila de ajuste con interruptor */
@Composable
internal fun ToggleRow(title: String, desc: String? = null, on: Boolean, enabled: Boolean = true, onChange: (Boolean) -> Unit) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 50.dp).tapRow(enabled = enabled) { onChange(!on) }.padding(horizontal = 14.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(Modifier.weight(1f).padding(end = 12.dp)) {
            Text(title, style = MaterialTheme.typography.bodyLarge, color = if (enabled) CL.text else CL.text3)
            desc?.let { Text(it, Modifier.padding(top = 2.dp), style = MaterialTheme.typography.bodySmall, color = CL.text3) }
        }
        GradSwitch(on, enabled, onChange)
    }
}

/** Selector de segmentos (la .seg de los mockups) */
@Composable
internal fun Segmented(options: List<String>, selected: Int, modifier: Modifier = Modifier, onSelect: (Int) -> Unit) {
    Row(modifier.fillMaxWidth().background(Color(0x0FFFFFFF), RoundedCornerShape(8.dp)).padding(3.dp)) {
        options.forEachIndexed { i, o ->
            val on = i == selected
            Box(
                Modifier.weight(1f).heightIn(min = 36.dp).clip(RoundedCornerShape(6.dp))
                    .background(if (on) Color(0x24FFFFFF) else Color.Transparent).tapFade { onSelect(i) },
                contentAlignment = Alignment.Center
            ) {
                Text(o, style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.sp, fontWeight = if (on) FontWeight.SemiBold else FontWeight.Normal), color = if (on) CL.text else CL.text2, maxLines = 1)
            }
        }
    }
}

/** Campo de texto con el aspecto de los formularios de la web: fondo bg2, borde y radio 8 */
@Composable
internal fun FormField(
    value: String, onChange: (String) -> Unit, placeholder: String = "", modifier: Modifier = Modifier,
    singleLine: Boolean = true, minHeight: Int = 46, number: Boolean = false, onDone: (() -> Unit)? = null
) {
    BasicTextField(
        value, onChange, singleLine = singleLine,
        textStyle = MaterialTheme.typography.bodyLarge.copy(color = CL.text),
        cursorBrush = SolidColor(CL.accent),
        keyboardOptions = KeyboardOptions(
            keyboardType = if (number) KeyboardType.Number else KeyboardType.Text,
            imeAction = if (onDone != null) androidx.compose.ui.text.input.ImeAction.Search else androidx.compose.ui.text.input.ImeAction.Default
        ),
        keyboardActions = androidx.compose.foundation.text.KeyboardActions(onDone = { onDone?.invoke() }, onSearch = { onDone?.invoke() }, onGo = { onDone?.invoke() }),
        modifier = modifier.fillMaxWidth().heightIn(min = minHeight.dp).background(CL.bg2, RoundedCornerShape(8.dp))
            .border(1.dp, Color(0x1FFFFFFF), RoundedCornerShape(8.dp)).padding(horizontal = 14.dp, vertical = 12.dp),
        decorationBox = { inner ->
            Box(contentAlignment = if (singleLine) Alignment.CenterStart else Alignment.TopStart) {
                if (value.isEmpty()) Text(placeholder, style = MaterialTheme.typography.bodyLarge, color = CL.text3)
                inner()
            }
        }
    )
}

@Composable
internal fun FieldLabel(text: String) = Text(text, Modifier.padding(bottom = 6.dp), style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.sp, fontWeight = FontWeight.SemiBold), color = CL.text2)

internal fun size(bytes: Long): String {
    val g = bytes / 1_073_741_824.0
    val es = java.util.Locale("es", "ES")
    return when {
        g >= 1 -> String.format(es, "%.1f GB", g)
        bytes >= 1_048_576 -> "${bytes / 1_048_576} MB"
        else -> "${bytes / 1024} kB"
    }
}
internal fun speed(b: Long) = if (b >= 1_048_576) String.format(java.util.Locale("es", "ES"), "%.1f MB/s", b / 1_048_576.0) else "${b / 1024} kB/s"

/** Hace la llamada y devuelve el error como texto (o null) */
internal suspend fun attempt(block: suspend () -> Unit): String? = try { block(); null } catch (e: Exception) { e.message ?: e.javaClass.simpleName }

// ------------------------------------------------------------------------------------------------ Descargas (aMule)

/**
 * Descargas de aMule en el NAS (como Administración → Descargas en la web): el estado de la conexión, lo que hay que
 * colocar a mano, lo que se está bajando (pausar, reanudar, cancelar) y lo último colocado. Se refresca cada 3 s.
 */
@Composable
fun AdminDownloadsScreen(nav: Nav) {
    val repo = LocalContext.current.repo
    val scope = rememberCoroutineScope()
    var data by remember { mutableStateOf<AdminApi.Downloads?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var tick by remember { mutableStateOf(0) }
    LaunchedEffect(Unit) {
        while (true) {
            error = attempt { data = repo.admin { downloads() }.also { repo.amuleToPlace.value = it.pending.size } }
            delay(3000)
        }
    }
    fun op(block: AdminApi.() -> Unit) = scope.launch {
        error = attempt { repo.admin(block) }
        error ?: attempt { data = repo.admin { downloads() } }.also { tick++ }
    }
    Column(Modifier.fillMaxSize()) {
        BackTopBar("Administración", onBack = { nav.back() })
        AdminTabs("amule", nav)
        val d = data
        if (d == null) {
            if (error != null) EmptyState("No se puede leer aMule", error!!, "Reintentar", error = true) { tick++ }
            return@Column
        }
        LazyColumn(
            Modifier.fillMaxSize(), contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            item(key = "status") {
                AdminCard {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        val st = d.status
                        val good = d.ok && st != null && (st.server == "high" || st.kad == "ok")
                        Box(Modifier.size(8.dp).background(if (good) okC else if (d.ok) warnC else CL.error, CircleShape))
                        Spacer(Modifier.width(10.dp))
                        Text(
                            when {
                                !d.ok -> d.error ?: "aMule no responde"
                                st == null -> "aMule"
                                else -> buildString {
                                    append("aMule · ")
                                    append(when (st.server) { "high" -> "ID alta"; "low" -> "ID baja"; "connecting" -> "Conectando…"; else -> "Sin servidor" })
                                    if (st.kad == "ok" || st.kad == "firewalled") append(" · Kad")
                                    append(" · ↓ ").append(speed(st.down)).append(" · ↑ ").append(speed(st.up))
                                }
                            },
                            Modifier.weight(1f), style = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp), color = CL.text2
                        )
                        Spacer(Modifier.width(10.dp))
                        SmallButton("Buscar", grad = true) { nav.amuleSearch() }
                    }
                    if (d.ok && d.status?.server == "off" && d.status.kad == "off") Text(
                        "Conectar", Modifier.padding(top = 8.dp).tapFade { op { connect() } },
                        style = MaterialTheme.typography.labelLarge.copy(fontSize = 14.sp), color = CL.accentText
                    )
                    if (!d.canWrite) Text(
                        "No hay ninguna carpeta de la biblioteca en la que se pueda escribir.", Modifier.padding(top = 6.dp),
                        style = MaterialTheme.typography.bodySmall, color = warnC
                    )
                }
            }
            error?.let { e -> item(key = "err") { Text(e, style = MaterialTheme.typography.bodySmall, color = CL.error) } }
            if (d.pending.isNotEmpty()) {
                item(key = "pendH") { SectionTitle("Por colocar") }
                items(d.pending, key = { "p" + it.hash }) { p ->
                    AdminCard(tint = okC) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(p.name, style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold, fontSize = 13.5.sp), color = CL.text)
                                Text(
                                    listOfNotNull(size(p.size), p.reason, p.by?.let { "de $it" }).joinToString(" · "), Modifier.padding(top = 3.dp),
                                    style = MaterialTheme.typography.bodySmall, color = CL.text3
                                )
                            }
                            Spacer(Modifier.width(10.dp))
                            Box(
                                Modifier.height(34.dp).background(Color.White, RoundedCornerShape(8.dp)).tapFade { nav.place(p.hash) }.padding(horizontal = 12.dp),
                                contentAlignment = Alignment.Center
                            ) { Text("Colocar", style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp), color = CL.onPaper) }
                        }
                        Text(
                            "Descartar", Modifier.padding(top = 6.dp).tapFade { op { dismiss(p.hash) } },
                            style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold), color = CL.text3
                        )
                    }
                }
            }
            item(key = "dlH") { SectionTitle(if (d.downloads.isEmpty()) "Nada descargándose" else "Descargando") }
            items(d.downloads, key = { "d" + it.hash }) { t -> TransferRow(t, onPause = { op { fileOp(t.hash, "pause") } }, onResume = { op { fileOp(t.hash, "resume") } }, onCancel = { op { fileOp(t.hash, "cancel") } }) }
            if (d.placed.isNotEmpty()) {
                item(key = "plH") {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        SectionTitle("Colocadas", Modifier.weight(1f))
                        Text("Vaciar", Modifier.tapFade { op { clearPlaced() } }.padding(8.dp), style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp), color = CL.accentText)
                    }
                }
                items(d.placed.take(15), key = { "c" + it.hash + it.at }) { p ->
                    Column(Modifier.fillMaxWidth().padding(vertical = 2.dp)) {
                        Text(p.name, style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold), color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(listOfNotNull(p.dest, p.by).joinToString(" · "), style = MaterialTheme.typography.bodySmall, color = CL.text3, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
        }
    }
}

@Composable
private fun TransferRow(t: AdminApi.Transfer, onPause: () -> Unit, onResume: () -> Unit, onCancel: () -> Unit) {
    Row(Modifier.fillMaxWidth().padding(vertical = 2.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(t.name, Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold, fontSize = 13.5.sp), color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Spacer(Modifier.width(8.dp))
                val (label, color) = when (t.state) {
                    "downloading" -> "Bajando" to okC
                    "stalled" -> "Sin fuentes" to warnC
                    "paused", "stopped" -> "En pausa" to CL.text2
                    "complete", "completing" -> "Terminada" to okC
                    "error" -> "Error" to CL.error
                    else -> "En cola" to CL.text2
                }
                StatusPill(label, color)
            }
            Box(Modifier.padding(vertical = 7.dp).fillMaxWidth().height(4.dp).clip(RoundedCornerShape(2.dp)).background(Color(0x1AFFFFFF))) {
                Box(Modifier.fillMaxWidth(t.progress.toFloat().coerceIn(0f, 1f)).height(4.dp).background(BrandGradientH))
            }
            Text(
                listOfNotNull(
                    "${size(t.done)} de ${size(t.size)}",
                    if (t.speed > 0) speed(t.speed) else null,
                    "${t.sources}/${t.sourcesTotal} fuentes",
                    t.target
                ).joinToString(" · "),
                style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = TNUM), color = CL.text3, maxLines = 2, overflow = TextOverflow.Ellipsis
            )
        }
        val paused = t.state == "paused" || t.state == "stopped"
        BarIcon(if (paused) Icons.Rounded.PlayArrow else Icons.Rounded.Pause, if (paused) "Reanudar" else "Pausar", tint = CL.text2, onClick = if (paused) onResume else onPause)
        BarIcon(Icons.Rounded.Close, "Cancelar", tint = CL.text2, onClick = onCancel)
    }
}

// ------------------------------------------------------------------------------------------------ Buscar en aMule

/**
 * Buscar en aMule y descargar: los resultados con su tamaño y fuentes; la carpeta de destino se elige arriba.
 * Si viene de una petición o de un título que no tienes ([target]), la descarga lleva su ficha y se coloca sola.
 */
@Composable
fun AmuleSearchScreen(initial: String, target: AdminApi.Target?, nav: Nav) {
    val repo = LocalContext.current.repo
    val scope = rememberCoroutineScope()
    var query by rememberSaveable { mutableStateOf(initial) }
    var page by remember { mutableStateOf<AdminApi.SearchPage?>(null) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var dest by rememberSaveable { mutableStateOf("") }
    var destLabel by rememberSaveable { mutableStateOf("Automática") }
    var picking by remember { mutableStateOf(false) }
    var started by remember { mutableStateOf(setOf<String>()) }
    // filtros que se suman (como el mockup): Vídeo, Español, 1080p, + 2 GB
    var filters by rememberSaveable { mutableStateOf(listOf(true, false, false, false)) }

    fun run() {
        if (query.isBlank()) return
        scope.launch {
            busy = true; page = null
            error = attempt { page = repo.admin { search(query.trim()) } }
            // aMule sigue buscando un rato: se va preguntando hasta que acaba
            var n = 0
            while (error == null && page?.done == false && n++ < 20) {
                delay(1500)
                error = attempt { page = repo.admin { searchResults() } }
            }
            busy = false
        }
    }
    LaunchedEffect(Unit) { if (initial.isNotBlank()) run() }

    // una película que ya está en la biblioteca: se ofrece añadir la descarga como otra versión suya
    val titles by repo.titles.collectAsStateWithLifecycle()
    var asking by remember { mutableStateOf<Pair<AdminApi.SearchHit, Title>?>(null) }
    fun start(r: AdminApi.SearchHit, t: AdminApi.Target?, version: String? = null) = scope.launch {
        error = attempt { repo.admin { download(r.hash, t, dest, version) } }
        if (error == null) started = started + r.hash
    }

    Column(Modifier.fillMaxSize()) {
        BackTopBar("Buscar en aMule", onBack = { nav.back() })
        Column(Modifier.padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            SearchField(query, { query = it }, Modifier.fillMaxWidth(), placeholder = "Título, año, idioma…", onSearch = ::run)
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("Vídeo", "Español", "1080p", "+ 2 GB").forEachIndexed { i, l ->
                    PillChip(l, filters[i]) { filters = filters.toMutableList().also { it[i] = !it[i] } }
                }
            }
            AdminCard {
                Row(Modifier.tapFade { picking = true }, verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Rounded.Folder, null, Modifier.size(18.dp), tint = CL.text3)
                    Text("Guardar en", Modifier.padding(start = 8.dp), style = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp), color = CL.text2)
                    Text(destLabel, Modifier.weight(1f).padding(start = 8.dp), style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold), color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text("Cambiar", Modifier.padding(start = 10.dp), style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp), color = CL.accentText)
                }
            }
            error?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = CL.error) }
            val p = page
            if (busy && (p == null || p.results.isEmpty())) Text("Buscando…", style = MaterialTheme.typography.bodySmall, color = CL.text3)
            else if (p != null) Text(
                p.message.ifEmpty { shownCount(p.results, filters).let { n -> if (n == 1) "1 resultado" else "$n resultados" } + " · ordenados por fuentes" + if (!p.done) " · sigue buscando…" else "" },
                style = MaterialTheme.typography.bodySmall, color = CL.text3
            )
        }
        val shown = filtered(page?.results.orEmpty(), filters).sortedByDescending { it.sources }
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 24.dp)) {
            items(shown, key = { it.hash }) { r ->
                Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(r.name, style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold, fontSize = 13.5.sp), color = CL.text)
                        Row(Modifier.padding(top = 5.dp), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                            StatusPill(size(r.size), CL.text2)
                            StatusPill("${r.sources} fuentes", if (r.sources > 50) okC else if (r.sources > 10) warnC else CL.error)
                        }
                    }
                    Spacer(Modifier.width(10.dp))
                    val done = r.hash in started
                    Box(
                        Modifier.size(40.dp).clip(CircleShape)
                            .background(if (done) SolidColor(okC.copy(alpha = .2f)) else BrandGradient)
                            .tapFade(enabled = !done) {
                                val same = if (target != null) ownedOf(target, titles) else Editions.sameMovie(r.name, titles)
                                if (same != null) asking = r to same else start(r, target)
                            },
                        contentAlignment = Alignment.Center
                    ) {
                        if (done) Text("✓", color = okC, style = MaterialTheme.typography.titleMedium)
                        else Icon(Icons.Rounded.Download, "Descargar", Modifier.size(20.dp), tint = Color.White)
                    }
                }
                Box(Modifier.fillMaxWidth().height(1.dp).background(Color(0x0FFFFFFF)))
            }
            if (started.isNotEmpty()) item(key = "go") {
                SecondaryButton("Ver las descargas", Modifier.fillMaxWidth().padding(top = 14.dp)) { nav.adminDownloads() }
            }
        }
    }
    asking?.let { (r, same) ->
        VersionDialog(r.name, same, onDismiss = { asking = null }, onPlain = { asking = null; start(r, target) }) { name ->
            asking = null
            start(r, AdminApi.Target(same.meta!!.tmdbId, "movie", same.name, same.year), name)
        }
    }
    if (picking) FolderPicker(onDismiss = { picking = false }) { path, label ->
        dest = path; destLabel = label.ifEmpty { "Automática" }; picking = false
    }
}

/** La película de la biblioteca de una ficha, si ya se tiene (las series no tienen versiones) */
private fun ownedOf(t: AdminApi.Target?, titles: List<Title>): Title? =
    if (t == null || t.type != "movie") null else titles.firstOrNull { it.isMovie && it.meta?.tmdbId == t.tmdb }

private val VERSION_NAMES = listOf("En color", "Blanco y negro", "Extendida", "Montaje del director", "4K")

/** «Ya tienes esta película…»: el nombre de la versión, escrito o de los habituales */
@Composable
private fun VersionFields(same: Title, name: String, onName: (String) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        val have = same.item.versions.joinToString(", ") { it.label }
        Text(
            "Ya tienes «${same.name}»" + (if (have.isEmpty()) "" else " ($have)") + ": se añadirá como otra versión, en la misma ficha.",
            style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.5.sp), color = CL.text2
        )
        FormField(name, { onName(it.take(40)) }, "Nombre: En color, Extendida…")
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            VERSION_NAMES.forEach { v -> PillChip(v, name == v) { onName(v) } }
        }
    }
}

/** Al descargar algo que parece una película que ya se tiene: como otra versión suya, o sin más */
@Composable
private fun VersionDialog(file: String, same: Title, onDismiss: () -> Unit, onPlain: () -> Unit, onVersion: (String) -> Unit) {
    var name by remember { mutableStateOf(Editions.of(file, listOfNotNull(same.name, same.meta?.originalTitle))) }
    AlertDialog(
        onDismissRequest = onDismiss, containerColor = CL.bg3, shape = RoundedCornerShape(12.dp),
        title = { Text("¿Es otra versión?", style = MaterialTheme.typography.headlineSmall, color = CL.text) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(file, style = MaterialTheme.typography.bodySmall, color = CL.text3)
                VersionFields(same, name) { name = it }
            }
        },
        confirmButton = { TextAction("Añadir como versión", if (name.isBlank()) CL.text4 else CL.accentText) { if (name.isNotBlank()) onVersion(name.trim()) } },
        dismissButton = { TextAction("Descargar sin más", onClick = onPlain) }
    )
}

/** Elegir una carpeta de la biblioteca (las que el servidor deja escribir), entrando en las subcarpetas */
@Composable
private fun FolderPicker(onDismiss: () -> Unit, onPick: (String, String) -> Unit) {
    val repo = LocalContext.current.repo
    var path by remember { mutableStateOf("") }
    var f by remember { mutableStateOf<AdminApi.Folders?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(path) { error = attempt { f = repo.admin { folders(path) } } }
    AlertDialog(
        onDismissRequest = onDismiss, containerColor = CL.bg3, shape = RoundedCornerShape(12.dp),
        title = { Text("Guardar en", style = MaterialTheme.typography.headlineSmall, color = CL.text) },
        text = {
            Column(Modifier.heightIn(max = 420.dp).verticalScroll(rememberScrollState())) {
                val cur = f
                if (cur != null) {
                    Row(Modifier.horizontalScroll(rememberScrollState()).padding(bottom = 8.dp)) {
                        cur.crumbs.forEachIndexed { i, c ->
                            if (i > 0) Text(" / ", color = CL.text3, style = MaterialTheme.typography.bodySmall)
                            Text(c.name, Modifier.tapFade { path = c.path }, style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold), color = if (i == cur.crumbs.lastIndex) CL.text else CL.accentText)
                        }
                    }
                    cur.dirs.forEach { d ->
                        Row(Modifier.fillMaxWidth().heightIn(min = 44.dp).tapRow { path = d.path }, verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Rounded.Folder, null, Modifier.size(20.dp), tint = CL.text3)
                            Text(d.name, Modifier.weight(1f).padding(start = 10.dp), style = MaterialTheme.typography.bodyLarge, color = CL.text)
                            Icon(Icons.AutoMirrored.Rounded.ArrowForwardIos, null, Modifier.size(12.dp), tint = CL.text4)
                        }
                    }
                    if (cur.dirs.isEmpty()) Text("No hay subcarpetas.", style = MaterialTheme.typography.bodySmall, color = CL.text3)
                }
                error?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = CL.error) }
            }
        },
        confirmButton = {
            val cur = f
            TextAction(if (cur?.path.isNullOrEmpty()) "Automática" else "Guardar aquí", CL.accentText) {
                onPick(cur?.path.orEmpty(), if (cur?.path.isNullOrEmpty()) "" else cur!!.crumbs.takeLast(2).joinToString(" / ") { it.name })
            }
        },
        dismissButton = { TextAction("Cancelar", onClick = onDismiss) }
    )
}

// ------------------------------------------------------------------------------------------------ Colocar

/** Colocar una descarga que no se pudo colocar sola: qué título es (TMDB), episodio si es una serie y carpeta */
@Composable
fun PlaceScreen(hash: String, nav: Nav) {
    val repo = LocalContext.current.repo
    val scope = rememberCoroutineScope()
    var pending by remember { mutableStateOf<AdminApi.Pending?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var series by rememberSaveable { mutableStateOf(false) }
    var query by rememberSaveable { mutableStateOf("") }
    var results by remember { mutableStateOf<List<com.cinelocal.android.data.Tmdb.SearchResult>>(emptyList()) }
    var chosen by remember { mutableStateOf<AdminApi.Target?>(null) }
    var season by rememberSaveable { mutableStateOf("") }
    var episode by rememberSaveable { mutableStateOf("") }
    var dest by rememberSaveable { mutableStateOf("") }
    var destLabel by rememberSaveable { mutableStateOf("Automática") }
    var picking by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    // como el mockup: la ficha que parece y «Buscar otro en TMDB…» para ver la búsqueda y la lista
    var browsing by rememberSaveable { mutableStateOf(false) }
    var chosenPoster by remember { mutableStateOf<String?>(null) }
    var chosenSub by remember { mutableStateOf<String?>(null) }
    // si la película elegida ya se tiene, se añade como otra versión: hasta que se escriba otro nombre, el que dice el archivo
    val titles by repo.titles.collectAsStateWithLifecycle()
    var typed by rememberSaveable { mutableStateOf<String?>(null) }
    val same = ownedOf(chosen, titles)
    val version = typed ?: same?.let { Editions.of(pending?.name.orEmpty(), listOfNotNull(it.name, it.meta?.originalTitle, chosen?.title)) }.orEmpty()

    fun search() = scope.launch {
        if (query.isBlank()) return@launch
        error = attempt { results = repo.searchServer(if (series) "series" else "movie", query.trim(), null) }
        val cur = chosen
        if (cur == null) {
            // la que más se parece: la del año del nombre del archivo, si no la primera
            val year = com.cinelocal.android.core.NameParser.parseName(pending?.name.orEmpty()).year
            val best = results.firstOrNull { year != null && it.year == year } ?: results.firstOrNull()
            if (best != null) {
                chosen = AdminApi.Target(best.id, if (series) "series" else "movie", best.title, best.year)
                chosenPoster = best.poster; chosenSub = listOfNotNull(best.year?.toString(), best.originalTitle?.takeIf { it != best.title }).joinToString(" · ")
            } else browsing = true
        } else results.firstOrNull { it.id == cur.tmdb }?.let { r ->
            chosenPoster = r.poster; chosenSub = listOfNotNull(r.year?.toString(), r.originalTitle?.takeIf { it != r.title }).joinToString(" · ")
        }
    }
    LaunchedEffect(hash) {
        error = attempt {
            val p = repo.admin { downloads() }.pending.firstOrNull { it.hash == hash }
            pending = p
            if (typed == null) typed = p?.version?.ifEmpty { null }
            p?.suggestion?.let { s ->
                series = s.type == "series" || s.type == "tv"
                chosen = AdminApi.Target(s.tmdb, if (series) "series" else "movie", s.title, s.year)
                query = s.title
            } ?: p?.let { query = com.cinelocal.android.core.NameParser.parseName(it.name).title }
            Regex("[Ss](\\d{1,2})[Ee](\\d{1,3})|(\\d{1,2})x(\\d{2,3})").find(p?.name.orEmpty())?.let { m ->
                season = (m.groupValues[1].ifEmpty { m.groupValues[3] }).trimStart('0').ifEmpty { "0" }
                episode = (m.groupValues[2].ifEmpty { m.groupValues[4] }).trimStart('0').ifEmpty { "0" }
                series = true
            }
        }
        search()
    }

    Column(Modifier.fillMaxSize()) {
        BackTopBar("Colocar", onBack = { nav.back() })
        val p = pending
        if (p == null) {
            if (error != null) EmptyState("No se encuentra", error!!) else Text("Cargando…", Modifier.padding(16.dp), color = CL.text3)
            return@Column
        }
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp).padding(bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            AdminCard {
                Text(p.name, style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.sp), color = CL.text2)
                Text(listOfNotNull(size(p.size), p.reason).joinToString(" · "), Modifier.padding(top = 3.dp), style = MaterialTheme.typography.bodySmall, color = CL.text3)
            }
            Column {
                FieldLabel("Es una…")
                Segmented(listOf("Película", "Episodio"), if (series) 1 else 0) { series = it == 1; chosen = null; browsing = false; search() }
            }
            Column {
                FieldLabel("¿Cuál es? (TMDB)")
                val c = chosen
                if (c != null && !browsing) Row(Modifier.fillMaxWidth().padding(top = 2.dp), verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(width = 56.dp, height = 84.dp).clip(RoundedCornerShape(6.dp)).background(CL.bg3)) {
                        Artwork(chosenPoster, c.title, null, Modifier.fillMaxSize(), placeholderSize = 10)
                    }
                    Column(Modifier.weight(1f).padding(horizontal = 14.dp)) {
                        Text(c.title, style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.Bold), color = CL.text)
                        chosenSub?.takeIf { it.isNotEmpty() }?.let { Text(it, Modifier.padding(top = 2.dp), style = MaterialTheme.typography.bodySmall, color = CL.text3) }
                    }
                }
                if (!browsing) Text(
                    "Buscar otro en TMDB…", Modifier.padding(top = 12.dp).tapFade { browsing = true },
                    style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp, fontWeight = FontWeight.Bold), color = Color(0xFFC084FC)
                ) else Row(verticalAlignment = Alignment.CenterVertically) {
                    FormField(query, { query = it }, "Título", Modifier.weight(1f), onDone = { search() })
                    Spacer(Modifier.width(8.dp))
                    Box(Modifier.size(46.dp).background(CL.bg3, RoundedCornerShape(8.dp)).tapFade { search() }, contentAlignment = Alignment.Center) {
                        Icon(Icons.Rounded.Search, "Buscar", Modifier.size(22.dp), tint = CL.text)
                    }
                }
            }
            if (browsing) results.take(8).forEach { r ->
                val on = chosen?.tmdb == r.id
                val shape = RoundedCornerShape(10.dp)
                Row(
                    Modifier.fillMaxWidth().clip(shape).background(if (on) CL.accent.copy(alpha = .08f) else CL.bg2)
                        .border(1.dp, if (on) CL.accent.copy(alpha = .6f) else cardBorder, shape)
                        .tapRow {
                            chosen = AdminApi.Target(r.id, if (series) "series" else "movie", r.title, r.year)
                            chosenPoster = r.poster; chosenSub = listOfNotNull(r.year?.toString(), r.originalTitle?.takeIf { it != r.title }).joinToString(" · ")
                            browsing = false
                        }.padding(10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Box(Modifier.size(width = 44.dp, height = 66.dp).clip(RoundedCornerShape(5.dp)).background(CL.bg3)) {
                        Artwork(r.poster, r.title, null, Modifier.fillMaxSize(), placeholderSize = 10)
                    }
                    Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                        Text(r.title, style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold), color = CL.text)
                        Text(listOfNotNull(r.year?.toString(), r.originalTitle?.takeIf { it != r.title }).joinToString(" · "), style = MaterialTheme.typography.bodySmall, color = CL.text3)
                    }
                    Box(Modifier.size(22.dp).clip(CircleShape).then(if (on) Modifier.border(6.dp, CL.accent, CircleShape).background(Color.White, CircleShape) else Modifier.border(2.dp, Color(0x4DFFFFFF), CircleShape)))
                }
            }
            if (series) Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Column(Modifier.weight(1f)) { FieldLabel("Temporada"); FormField(season, { season = it.filter(Char::isDigit) }, "1", number = true) }
                Column(Modifier.weight(1f)) { FieldLabel("Episodio"); FormField(episode, { episode = it.filter(Char::isDigit) }, "1", number = true) }
            }
            if (same != null) Column {
                FieldLabel("Versión")
                VersionFields(same, version) { typed = it }
            }
            Column {
                FieldLabel("Carpeta")
                AdminCard {
                    Row(Modifier.tapFade { picking = true }, verticalAlignment = Alignment.CenterVertically) {
                        Text(destLabel, Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium, color = CL.text)
                        Text("Cambiar", Modifier.padding(start = 10.dp), style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp), color = CL.accentText)
                    }
                }
            }
            error?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = CL.error) }
            // «Colocar y avisar a …» a quien lo pidió (le llega el aviso de que ya está)
            val me = repo.me.collectAsStateWithLifecycle().value?.user.orEmpty()
            val notify = p.by?.takeIf { !it.equals(me, true) }
            Box(
                Modifier.padding(top = 4.dp).fillMaxWidth().height(50.dp).clip(RoundedCornerShape(10.dp)).background(Color.White).tapFade(enabled = !busy) {
                    val c = chosen ?: run { error = "Elige la ficha del título"; return@tapFade }
                    if (same != null && version.isBlank()) { error = "Ponle un nombre a la versión"; return@tapFade }
                    scope.launch {
                        busy = true
                        error = attempt { repo.admin { place(hash, c, season.toIntOrNull()?.takeIf { series }, episode.toIntOrNull()?.takeIf { series }, dest, version.trim().takeIf { same != null }) } }
                        busy = false
                        if (error == null) { repo.scan(); nav.back() }
                    }
                },
                contentAlignment = Alignment.Center
            ) {
                Text(
                    if (busy) "Colocando…" else if (notify != null) "Colocar y avisar a $notify" else "Colocar",
                    style = MaterialTheme.typography.labelLarge.copy(fontSize = 16.sp, fontWeight = FontWeight.Bold), color = Color(0xFF0A0A0F)
                )
            }
        }
    }
    if (picking) FolderPicker(onDismiss = { picking = false }) { path, label -> dest = path; destLabel = label.ifEmpty { "Automática" }; picking = false }
}

private val VIDEO_EXT = Regex("""\.(mkv|mp4|avi|m4v|mov|wmv|mpe?g|ts|m2ts|webm|divx|xvid|iso)$""", RegexOption.IGNORE_CASE)
private val SPANISH = Regex("""(castellano|espa[ñn]ol|spanish|\bspa\b|\besp\b|\bdual\b|\bcast\b|latino|multi)""", RegexOption.IGNORE_CASE)
private val P1080 = Regex("""(1080|2160|4k|uhd)""", RegexOption.IGNORE_CASE)

/** Los resultados que pasan los filtros elegidos (Vídeo, Español, 1080p o más, + 2 GB) */
private fun filtered(r: List<AdminApi.SearchHit>, f: List<Boolean>) = r.filter {
    (!f[0] || VIDEO_EXT.containsMatchIn(it.name)) && (!f[1] || SPANISH.containsMatchIn(it.name)) &&
        (!f[2] || P1080.containsMatchIn(it.name)) && (!f[3] || it.size >= 2L * 1_073_741_824L)
}
private fun shownCount(r: List<AdminApi.SearchHit>, f: List<Boolean>) = filtered(r, f).size

// ------------------------------------------------------------------------------------------------ Usuarios

/** Quién entra (como Administración → Usuarios): su papel, si está conectado y cuándo se le vio */
@Composable
fun UsersScreen(nav: Nav) {
    val repo = LocalContext.current.repo
    var data by remember { mutableStateOf<AdminApi.Users?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(Unit) { error = attempt { data = repo.admin { users() } } }
    Column(Modifier.fillMaxSize()) {
        BackTopBar("Administración", onBack = { nav.back() })
        AdminTabs("users", nav)
        val d = data
        if (d == null) { error?.let { EmptyState("No se pueden leer los usuarios", it, error = true) }; return@Column }
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 24.dp)) {
            items(d.users, key = { it.name }) { u ->
                Row(Modifier.fillMaxWidth().heightIn(min = 64.dp).tapRow { nav.user(u.name) }.padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(42.dp).clip(CircleShape).background(avatarBrush(u.name)), contentAlignment = Alignment.Center) {
                        UserInitial(u.name, 42.dp)
                        if (u.online) Box(Modifier.align(Alignment.BottomEnd).size(12.dp).background(CL.bg, CircleShape).padding(2.dp).background(okC, CircleShape))
                    }
                    Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(u.name, style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold), color = CL.text)
                            RolePillFor(u)
                        }
                        Text(userLine(u), Modifier.padding(top = 3.dp), style = MaterialTheme.typography.bodySmall, color = CL.text3)
                    }
                    Icon(Icons.AutoMirrored.Rounded.ArrowForwardIos, null, Modifier.size(13.dp), tint = CL.text4)
                }
                Box(Modifier.fillMaxWidth().height(1.dp).background(Color(0x0FFFFFFF)))
            }
        }
    }
}

private fun avatarBrush(name: String): Brush {
    val h = (name.hashCode() and 0x7fffffff) % 360
    return Brush.linearGradient(listOf(Color.hsl(h.toFloat(), .55f, .45f), Color(0xFF1A1A24)))
}

@Composable
private fun RolePillFor(u: AdminApi.UserRow) = when {
    u.role == "admin" -> Text("Admin", Modifier.background(BrandGradient, RoundedCornerShape(50)).padding(horizontal = 8.dp, vertical = 2.dp), style = MaterialTheme.typography.labelMedium.copy(fontSize = 11.sp), color = Color.White)
    u.blocked -> StatusPill("Sin acceso", CL.error)
    u.mod.isNotEmpty() -> StatusPill("Moderador", Color(0xFFD8B4FE))
    else -> StatusPill("Usuario", CL.text2)
}

private fun userLine(u: AdminApi.UserRow): String {
    val seen = when {
        u.online -> "Conectado ahora"
        u.seenAt != null -> "Visto " + ago(u.seenAt)
        else -> "Nunca ha entrado"
    }
    val mode = if (u.count == 0) null else when (u.mode) { "except" -> "Todo menos ${u.count}"; "only" -> "Sólo ${u.count} títulos"; else -> null }
    return listOfNotNull(seen, mode).joinToString(" · ")
}


/**
 * Un usuario (como el mockup): su papel (usuario o moderador; administrador lo da el grupo del NAS), qué puede hacer
 * (atender peticiones y editar fichas en sus NAS, descargar con aMule, vincular una tele), las carpetas privadas que ve
 * y «Quitar acceso».
 */
@Composable
fun UserScreen(name: String, nav: Nav) {
    val repo = LocalContext.current.repo
    val scope = rememberCoroutineScope()
    var data by remember { mutableStateOf<AdminApi.Users?>(null) }
    var u by remember { mutableStateOf<AdminApi.UserRow?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(name) { error = attempt { data = repo.admin { users() }; u = data?.users?.firstOrNull { it.name == name } } }
    fun save(block: AdminApi.(AdminApi.UserRow) -> AdminApi.UserRow) = scope.launch {
        val cur = u ?: return@launch
        error = attempt { u = repo.admin { block(cur) } }
    }
    Column(Modifier.fillMaxSize()) {
        BackTopBar(name, onBack = { nav.back() })
        val user = u
        val d = data
        if (user == null || d == null) { error?.let { EmptyState("No se puede leer", it, error = true) }; return@Column }
        val admin = user.role == "admin"
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp).padding(bottom = 24.dp)) {
            Row(Modifier.padding(top = 4.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(64.dp).clip(CircleShape).background(avatarBrush(user.name)), contentAlignment = Alignment.Center) {
                    UserInitial(user.name, 64.dp)
                }
                Column(Modifier.padding(start = 14.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(user.name, style = MaterialTheme.typography.titleMedium.copy(fontSize = 17.sp, fontWeight = FontWeight.Bold), color = CL.text)
                        if (user.blocked && !admin) StatusPill("Sin acceso", CL.error)
                    }
                    Text(userLine(user), Modifier.padding(top = 2.dp), style = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp), color = CL.text3)
                }
            }
            GroupHead("Papel")
            val role = if (admin) "admin" else if (user.mod.isNotEmpty()) "mod" else "user"
            MoreGroup {
                RolePicker(role, enabled = !admin) { r ->
                    if (r == role || r == "admin") return@RolePicker
                    save { setUser(it.name, mod = if (r == "mod") d.sources.map { s -> s.key } else emptyList()) }
                }
            }
            if (admin) {
                Text(
                    "Es administrador porque está en el grupo de administradores del NAS: puede con todo y no se le puede limitar.",
                    Modifier.padding(top = 10.dp, start = 4.dp), style = MaterialTheme.typography.bodySmall, color = CL.text3
                )
                return@Column
            }
            GroupHead("Puede…")
            MoreGroup {
                val many = d.sources.size > 1
                d.sources.forEach { s ->
                    ToggleRow(if (many) "Atender peticiones y editar fichas · ${s.label}" else "Atender peticiones y editar fichas", null, s.key in user.mod) { on ->
                        save { setUser(it.name, mod = if (on) it.mod + s.key else it.mod - s.key) }
                    }
                }
                ToggleRow("Descargar con aMule", if (user.mod.isEmpty()) "Sólo los moderadores" else null, user.dl && user.mod.isNotEmpty(), enabled = user.mod.isNotEmpty()) { on -> save { setUser(it.name, dl = on) } }
                ToggleRow("Vincular una tele", null, user.tv) { on -> save { setUser(it.name, tv = on) } }
            }
            if (d.folders.isNotEmpty()) {
                GroupHead("Carpetas privadas que ve")
                MoreGroup {
                    d.folders.forEach { f ->
                        ToggleRow(f.label.ifEmpty { f.path }, null, f.path in user.folders) { on ->
                            save { setUser(it.name, folders = if (on) it.folders + f.path else it.folders - f.path) }
                        }
                    }
                }
            }
            Text(
                when (user.mode) {
                    "except" -> "Ve toda la biblioteca menos ${user.count} títulos. Eso se cambia en la web (Usuarios)."
                    "only" -> "Sólo ve ${user.count} títulos. Eso se cambia en la web (Usuarios)."
                    else -> "Ve toda la biblioteca."
                },
                Modifier.padding(top = 10.dp, start = 4.dp), style = MaterialTheme.typography.bodySmall, color = CL.text3
            )
            Box(
                Modifier.padding(top = 18.dp).fillMaxWidth().height(48.dp).clip(RoundedCornerShape(10.dp))
                    .background(if (user.blocked) Color(0x1F22C55E) else Color(0x29EF4444))
                    .tapFade { save { setUser(it.name, blocked = !it.blocked) } },
                contentAlignment = Alignment.Center
            ) {
                Text(
                    if (user.blocked) "Devolver el acceso" else "Quitar acceso",
                    style = MaterialTheme.typography.labelLarge.copy(fontSize = 15.sp, fontWeight = FontWeight.Bold),
                    color = if (user.blocked) Color(0xFF4ADE80) else Color(0xFFF87171)
                )
            }
            if (!user.blocked) Text(
                "Se le cierra la sesión en todas sus apps y no podrá volver a entrar hasta que se lo devuelvas.",
                Modifier.padding(top = 8.dp, start = 4.dp), style = MaterialTheme.typography.bodySmall, color = CL.text4
            )
            error?.let { Text(it, Modifier.padding(top = 10.dp), style = MaterialTheme.typography.bodySmall, color = CL.error) }
        }
    }
}

/** Usuario · Moderador · Admin, como un control segmentado (administrador no se elige aquí) */
@Composable
private fun RolePicker(value: String, enabled: Boolean, onPick: (String) -> Unit) {
    Row(Modifier.fillMaxWidth().padding(8.dp).clip(RoundedCornerShape(8.dp)).background(Color(0x0FFFFFFF)).padding(3.dp)) {
        for ((v, l) in listOf("user" to "Usuario", "mod" to "Moderador", "admin" to "Admin")) {
            val on = v == value
            Box(
                Modifier.weight(1f).height(30.dp).clip(RoundedCornerShape(6.dp)).background(if (on) Color(0x1FFFFFFF) else Color.Transparent)
                    .tapFade(enabled = enabled && v != "admin") { onPick(v) },
                contentAlignment = Alignment.Center
            ) {
                Text(l, style = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp, fontWeight = if (on) FontWeight.Bold else FontWeight.Medium),
                    color = if (on) CL.text else if (enabled && v != "admin") CL.text2 else CL.text4)
            }
        }
    }
}

@Composable
private fun GroupHead(text: String) = Text(
    text.uppercase(), Modifier.padding(start = 4.dp, top = 16.dp, bottom = 6.dp),
    style = MaterialTheme.typography.labelMedium.copy(letterSpacing = 0.7.sp), color = Color(0xFF8A8A9C)
)

// ------------------------------------------------------------------------------------------------ Avisos

/**
 * Mandar un aviso (como Administración → Avisos): recomendar un título de la biblioteca, una colección o un mensaje,
 * a todos o a algunos, y si sale como ventana al abrir la app. Debajo, los ya mandados (se pueden borrar).
 */
@Composable
fun AnnounceScreen(nav: Nav) {
    val repo = LocalContext.current.repo
    val scope = rememberCoroutineScope()
    val titles by repo.titles.collectAsStateWithLifecycle()
    val colls by repo.collections.collectAsStateWithLifecycle()
    var kind by rememberSaveable { mutableStateOf(0) }
    var titleQuery by rememberSaveable { mutableStateOf("") }
    var target by rememberSaveable { mutableStateOf<String?>(null) }
    var coll by rememberSaveable { mutableStateOf<String?>(null) }
    var msgTitle by rememberSaveable { mutableStateOf("") }
    var text by rememberSaveable { mutableStateOf("") }
    var popup by rememberSaveable { mutableStateOf(true) }
    var toAll by rememberSaveable { mutableStateOf(true) }
    var to by remember { mutableStateOf(setOf<String>()) }
    var users by remember { mutableStateOf<List<String>>(emptyList()) }
    var sent by remember { mutableStateOf<List<AdminApi.Announcement>>(emptyList()) }
    var error by remember { mutableStateOf<String?>(null) }
    var ok by remember { mutableStateOf<String?>(null) }
    fun reload() = scope.launch { attempt { sent = repo.admin { announcements() } } }
    LaunchedEffect(Unit) {
        attempt { users = repo.admin { users() }.users.filter { it.role != "admin" }.map { it.name } }
        reload()
    }
    Column(Modifier.fillMaxSize()) {
        BackTopBar("Administración", onBack = { nav.back() })
        AdminTabs("announce", nav)
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp).padding(bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Column { FieldLabel("Tipo"); Segmented(listOf("Recomendación", "Colección", "Mensaje"), kind) { kind = it } }
            when (kind) {
                0 -> Column {
                    FieldLabel("Título de la biblioteca")
                    val t = titles.firstOrNull { it.id == target }
                    if (t != null) AdminCard {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Box(Modifier.size(width = 30.dp, height = 45.dp).clip(RoundedCornerShape(4.dp))) { Artwork(t.meta?.poster, t.name, null, Modifier.fillMaxSize(), placeholderSize = 8) }
                            Text(t.name + (t.year?.let { " ($it)" } ?: ""), Modifier.weight(1f).padding(horizontal = 10.dp), style = MaterialTheme.typography.bodyLarge, color = CL.text)
                            BarIcon(Icons.Rounded.Close, "Quitar", tint = CL.text3) { target = null }
                        }
                    } else {
                        FormField(titleQuery, { titleQuery = it }, "Busca en la biblioteca…")
                        val q = com.cinelocal.android.data.Tmdb.norm(titleQuery)
                        if (q.length >= 2) titles.filter { com.cinelocal.android.data.Tmdb.norm(it.name).contains(q) }.take(5).forEach { r ->
                            Text(
                                r.name + (r.year?.let { " ($it)" } ?: ""), Modifier.fillMaxWidth().tapRow { target = r.id; titleQuery = "" }.padding(vertical = 10.dp, horizontal = 4.dp),
                                style = MaterialTheme.typography.bodyLarge, color = CL.text
                            )
                        }
                    }
                }
                1 -> Column {
                    FieldLabel("Colección")
                    if (colls.isEmpty()) Text("No hay colecciones.", style = MaterialTheme.typography.bodySmall, color = CL.text3)
                    PillChips(colls.map { it.name }, colls.indexOfFirst { it.id == coll }, { coll = colls[it].id }, Modifier.horizontalScroll(rememberScrollState()))
                }
                else -> Column { FieldLabel("Título del aviso"); FormField(msgTitle, { msgTitle = it }, "Ya está Oppenheimer") }
            }
            Column { FieldLabel("Mensaje"); FormField(text, { text = it }, "Opcional", singleLine = false, minHeight = 92) }
            Column {
                FieldLabel("Para")
                Segmented(listOf("Todos", "Elegir…"), if (toAll) 0 else 1) { toAll = it == 0 }
                if (!toAll) Row(Modifier.horizontalScroll(rememberScrollState()).padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    users.forEach { n -> com.cinelocal.android.ui.components.PillChip(n, n in to) { to = if (n in to) to - n else to + n } }
                }
            }
            MoreGroup { ToggleRow("Mostrar como ventana", "Sale al abrir la app, además de en avisos", popup) { popup = it } }
            error?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = CL.error) }
            ok?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = okC) }
            AccentButton("Mandar aviso", Modifier.fillMaxWidth()) {
                scope.launch {
                    ok = null
                    val dest = if (toAll) emptyList() else to.toList()
                    error = attempt {
                        repo.admin {
                            when (kind) {
                                0 -> announce("title", text, popup, dest, target = target ?: throw IllegalStateException("Elige un título"))
                                1 -> {
                                    val c = colls.firstOrNull { it.id == coll } ?: throw IllegalStateException("Elige una colección")
                                    announce("collection", text, popup, dest, target = c.id, name = c.name, items = c.items)
                                }
                                else -> announce("message", text, popup, dest, title = msgTitle.ifBlank { throw IllegalStateException("Escribe el título del aviso") })
                            }
                        }
                    }
                    if (error == null) { ok = "Aviso mandado"; text = ""; msgTitle = ""; target = null; reload() }
                }
            }
            if (sent.isNotEmpty()) {
                GroupHead("Mandados")
                sent.take(20).forEach { a ->
                    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(a.title ?: a.name ?: "Aviso", style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold), color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(
                                listOfNotNull(
                                    when (a.kind) { "title" -> "Recomendación"; "collection" -> "Colección"; "upcoming" -> "Próximamente" + (if (a.arrivedAt != null) " · ya ha llegado" else a.date?.let { " · " + upDay(it, short = true) } ?: ""); else -> "Mensaje" },
                                    if (a.to.isEmpty()) "Para todos" else "Para " + a.to.joinToString(", "),
                                    if (a.popup) "ventana" else null, ago(a.createdAt)
                                ).joinToString(" · "),
                                style = MaterialTheme.typography.bodySmall, color = CL.text3, maxLines = 1, overflow = TextOverflow.Ellipsis
                            )
                        }
                        BarIcon(Icons.Rounded.Delete, "Borrar", tint = CL.text3) { scope.launch { error = attempt { repo.admin { deleteAnnouncement(a.id) } }; reload() } }
                    }
                }
            }
        }
    }
}

// ------------------------------------------------------------------------------------------------ Carátulas

/** Elegir la carátula de un título entre las de TMDB (o volver a la de la ficha) */
@Composable
fun PostersScreen(itemId: String, nav: Nav) {
    val repo = LocalContext.current.repo
    val scope = rememberCoroutineScope()
    var data by remember { mutableStateOf<AdminApi.Posters?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(itemId) { error = attempt { data = repo.admin { posters(itemId) } } }
    fun pick(url: String?) = scope.launch {
        error = attempt { repo.admin { setPoster(itemId, url) } }
        if (error == null) { repo.scan(); nav.back() }
    }
    Column(Modifier.fillMaxSize()) {
        BackTopBar("Cambiar carátula", onBack = { nav.back() }) {
            if (data?.custom == true) TextAction("La de la ficha", CL.accentText) { pick(null) }
        }
        error?.let { Text(it, Modifier.padding(horizontal = 16.dp), style = MaterialTheme.typography.bodySmall, color = CL.error) }
        val d = data ?: return@Column
        LazyVerticalGrid(
            GridCells.Fixed(3), Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            items(d.posters, key = { it.url }) { p ->
                val cur = d.current == p.url
                Box(
                    Modifier.fillMaxWidth().aspectRatio(2f / 3f).clip(RoundedCornerShape(8.dp))
                        .then(if (cur) Modifier.border(3.dp, CL.accent, RoundedCornerShape(8.dp)) else Modifier)
                        .tapFade { pick(p.url) }
                ) {
                    Artwork(p.thumb.ifEmpty { p.url }, "", null, Modifier.fillMaxSize(), placeholderSize = 10)
                    p.lang?.let { Text(it.uppercase(), Modifier.align(Alignment.BottomStart).padding(5.dp).background(CL.veil(.8f), RoundedCornerShape(4.dp)).padding(horizontal = 5.dp, vertical = 1.dp), style = MaterialTheme.typography.labelSmall, color = CL.text2) }
                }
            }
        }
    }
}

// ------------------------------------------------------------------------------------------------ Etiquetas

/** Etiqueta propia de un título («VOSE», «4K»…), como en la ficha de la web */
@Composable
internal fun TagPill(text: String) = Text(
    text, Modifier.border(1.dp, Color(0x33FFFFFF), RoundedCornerShape(5.dp)).padding(horizontal = 7.dp, vertical = 2.dp),
    style = MaterialTheme.typography.labelMedium.copy(fontSize = 11.sp), color = CL.text2
)

/** Poner o quitar etiquetas: separadas por comas; las que ya se usan en la biblioteca, para tocarlas */
@Composable
internal fun TagsDialog(itemId: String, current: List<String>, onDismiss: () -> Unit) {
    val repo = LocalContext.current.repo
    val scope = rememberCoroutineScope()
    val titles by repo.titles.collectAsStateWithLifecycle()
    var tags by remember { mutableStateOf(current) }
    var input by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    val known = remember(titles) { titles.flatMap { it.item.tags }.distinct().sorted() }
    fun add(t: String) { val v = t.trim(); if (v.isNotEmpty() && tags.none { it.equals(v, true) }) tags = tags + v; input = "" }
    AlertDialog(
        onDismissRequest = onDismiss, containerColor = CL.bg3, shape = RoundedCornerShape(12.dp),
        title = { Text("Etiquetas", style = MaterialTheme.typography.headlineSmall, color = CL.text) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (tags.isNotEmpty()) Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    tags.forEach { t -> com.cinelocal.android.ui.components.PillChip("$t  ✕", true) { tags = tags - t } }
                }
                FormField(input, { v -> if (v.endsWith(",")) add(v.dropLast(1)) else input = v }, "VOSE, 4K, Para niños…", onDone = { add(input) })
                val sug = known.filter { k -> tags.none { it.equals(k, true) } }
                if (sug.isNotEmpty()) Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    sug.forEach { k -> com.cinelocal.android.ui.components.PillChip(k, false) { add(k) } }
                }
                error?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = CL.error) }
            }
        },
        confirmButton = {
            TextAction("Guardar", CL.accentText) {
                val all = if (input.isNotBlank()) tags + input.trim() else tags
                scope.launch {
                    error = attempt { repo.admin { setTags(itemId, all) } }
                    if (error == null) { repo.scan(); onDismiss() }
                }
            }
        },
        dismissButton = { TextAction("Cancelar", onClick = onDismiss) }
    )
}

/** «Vincular una tele»: el código de 6 letras que sale en la tele (la tele queda con tu sesión) */
@Composable
fun TvLinkDialog(onClose: () -> Unit) {
    val repo = LocalContext.current.repo
    val scope = rememberCoroutineScope()
    var code by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var done by remember { mutableStateOf(false) }
    AlertDialog(
        onDismissRequest = onClose, containerColor = CL.bg4, shape = RoundedCornerShape(8.dp), tonalElevation = 0.dp,
        title = { Text(if (done) "Tele vinculada" else "Vincular una tele", style = MaterialTheme.typography.headlineSmall, color = CL.text) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    if (done) "En unos segundos la tele entra con tu cuenta." else "Escribe el código de 6 letras que enseña CineLocal en la tele al elegir vincularla desde la web. Caduca a los 10 minutos.",
                    style = MaterialTheme.typography.bodyMedium, color = CL.text2
                )
                if (!done) FormField(code, { code = it.uppercase().filter { c -> c.isLetterOrDigit() }.take(6) }, "Código de 6 letras")
                error?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = CL.error) }
            }
        },
        confirmButton = {
            if (done) TextAction("Cerrar", CL.accentText, onClick = onClose)
            else TextAction(if (busy) "Vinculando…" else "Vincular", if (code.length == 6 && !busy) CL.accentText else CL.text4) {
                if (code.length != 6 || busy) return@TextAction
                busy = true
                scope.launch { error = attempt { repo.admin { linkTv(code) } }; busy = false; if (error == null) done = true }
            }
        },
        dismissButton = { if (!done) TextAction("Cancelar", onClick = onClose) }
    )
}

// ------------------------------------------------------------------------------------------------ Wrapped

/** Elegir un día con el calendario de Android; day: 'AAAA-MM-DD' de partida */
internal fun pickDay(ctx: android.content.Context, day: String?, onPick: (String) -> Unit) {
    val d = runCatching { java.time.LocalDate.parse(day) }.getOrNull() ?: java.time.LocalDate.now()
    android.app.DatePickerDialog(ctx, { _, y, m, dd -> onPick(java.time.LocalDate.of(y, m + 1, dd).toString()) }, d.year, d.monthValue - 1, d.dayOfMonth).show()
}

/**
 * Las temporadas del Wrapped (como Administración → Wrapped en la web): comenzar una, cerrar el contador, construir,
 * publicar o retirar, cuándo se publica sola, y quién sale (con la vista previa de cada uno y si se le cuenta lo
 * marcado de golpe).
 */
@Composable
fun WrappedAdminScreen(nav: Nav) {
    val repo = LocalContext.current.repo
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var seasons by remember { mutableStateOf<List<AdminApi.WrappedSeason>?>(null) }
    var open by rememberSaveable { mutableStateOf<String?>(null) }
    var users by remember { mutableStateOf<Map<String, List<AdminApi.WrappedUser>>>(emptyMap()) }
    var error by remember { mutableStateOf<String?>(null) }
    var confirm by remember { mutableStateOf<Triple<String, String, () -> Unit>?>(null) }
    var newName by rememberSaveable { mutableStateOf("") }
    var newStart by rememberSaveable { mutableStateOf(java.time.LocalDate.now().toString()) }
    var closeOn by rememberSaveable { mutableStateOf(java.time.LocalDate.now().toString()) }
    fun loadUsers(id: String) = scope.launch { attempt { users = users + (id to repo.admin { wrappedUsers(id) }) } }
    fun op(op: String, id: String? = null, fill: kotlinx.serialization.json.JsonObjectBuilder.() -> Unit = {}) = scope.launch {
        error = attempt { seasons = repo.admin { wrappedOp(op, id, fill) } }
        if (op == "start") open = seasons?.firstOrNull { it.status == "counting" }?.id
        open?.let { loadUsers(it) }
    }
    LaunchedEffect(Unit) {
        error = attempt { seasons = repo.admin { wrappedSeasons() } }
        if (open == null) open = seasons?.firstOrNull()?.id
        open?.let { loadUsers(it) }
    }
    Column(Modifier.fillMaxSize()) {
        BackTopBar("Administración", onBack = { nav.back() })
        AdminTabs("wrappedadmin", nav)
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp).padding(bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(
                "El resumen de la temporada de cada uno. Cuenta lo visto en CineLocal (también lo marcado a mano, salvo si se marcan muchas cosas de golpe) y nunca lo que llega de Letterboxd. Cada uno ve sólo lo suyo.",
                style = MaterialTheme.typography.bodySmall, color = CL.text3
            )
            error?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = CL.error) }
            val list = seasons ?: return@Column
            if (list.none { it.status == "counting" }) AdminCard {
                Text("Comenzar temporada", style = MaterialTheme.typography.titleMedium, color = CL.text)
                Text("Ahora mismo no se está contando nada para ningún Wrapped.", Modifier.padding(top = 2.dp, bottom = 10.dp), style = MaterialTheme.typography.bodySmall, color = CL.text3)
                FormField(newName, { newName = it }, "Nombre (por ejemplo, Wrapped ${java.time.LocalDate.now().year + 1})")
                Row(Modifier.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("Desde el ${wrDay(newStart, true)}", Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium, color = CL.text2)
                    TextAction("Cambiar", CL.accentText) { pickDay(ctx, newStart) { newStart = it } }
                }
                AccentButton("Comenzar", Modifier.fillMaxWidth().padding(top = 6.dp)) {
                    op("start") { put("name", newName); put("start", newStart) }
                }
            }
            list.forEach { s ->
                val isOpen = open == s.id
                AdminCard {
                    Row(Modifier.fillMaxWidth().tapFade { open = if (isOpen) null else s.id; if (!isOpen && s.id !in users) loadUsers(s.id) }, verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(s.name, style = MaterialTheme.typography.titleMedium, color = CL.text)
                            Text(
                                listOfNotNull(
                                    "Desde el ${wrDay(s.start, true)}",
                                    s.end?.let { "hasta el ${wrDay(wrPrevDay(it), true)}" } ?: "sigue contando",
                                    s.publishedAt?.let { "publicado ${ago(it)}" } ?: s.builtAt?.let { "construido ${ago(it)}" }
                                ).joinToString(" · "),
                                style = MaterialTheme.typography.bodySmall, color = CL.text3
                            )
                        }
                        when (s.status) {
                            "counting" -> StatusPill("Contando", okC)
                            "closed" -> StatusPill("Cerrado", warnC)
                            "built" -> StatusPill("Construido", warnC)
                            else -> StatusPill("Publicado", okC)
                        }
                    }
                    if (!isOpen) return@AdminCard
                    if (s.status != "published") Row(Modifier.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(s.publishAt?.let { "Se publica solo el ${wrDay(it, true)}" } ?: "Sin fecha: sólo se publica a mano",
                            Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium, color = CL.text2)
                        TextAction("Cambiar", CL.accentText) { pickDay(ctx, s.publishAt) { d -> op("edit", s.id) { put("publishAt", d) } } }
                    }
                    Row(Modifier.padding(top = 4.dp).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        when (s.status) {
                            "counting" -> {
                                TextAction("Cierre: ${wrDay(closeOn)}", CL.text2) { pickDay(ctx, closeOn) { closeOn = it } }
                                SecondaryButton("Cerrar contador") {
                                    confirm = Triple("Cerrar el contador", "Lo que se vea desde el ${wrDay(closeOn, true)} (incluido) ya no cuenta para «${s.name}». Para que se cuente en otro, comienza después una temporada nueva.") { op("close", s.id) { put("end", closeOn) } }
                                }
                            }
                            "closed" -> {
                                SecondaryButton("Reabrir contador") { op("reopen", s.id) }
                                AccentButton("Construir") { op("build", s.id) }
                            }
                            "built" -> {
                                SecondaryButton("Reabrir") { op("reopen", s.id) }
                                SecondaryButton("Reconstruir") { op("build", s.id) }
                                AccentButton("Publicar") {
                                    confirm = Triple("Publicar el Wrapped", "Cada uno verá el suyo: en Inicio y, la primera vez, como aviso al abrir la app.") { op("publish", s.id) }
                                }
                            }
                            else -> SecondaryButton("Retirar") {
                                confirm = Triple("Retirar el Wrapped", "Dejará de verse hasta que lo publiques otra vez.") { op("unpublish", s.id) }
                            }
                        }
                        if (s.status != "published") TextAction("Borrar", CL.error) {
                            confirm = Triple("Borrar la temporada", "Se borra la temporada (el historial de lo visto se queda). No se puede deshacer.") { op("delete", s.id) }
                        }
                    }
                    GroupHead("Quién sale")
                    val us = users[s.id]
                    when {
                        us == null -> Text("Cargando…", style = MaterialTheme.typography.bodySmall, color = CL.text3)
                        us.isEmpty() -> Text("Nadie ha visto nada todavía en esta temporada.", style = MaterialTheme.typography.bodySmall, color = CL.text3)
                        else -> us.forEach { u ->
                            Column(Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Column(Modifier.weight(1f)) {
                                        Text(u.name, style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold), color = CL.text)
                                        Text("${u.minutes / 60} h · ${u.movies} películas · ${u.episodes} episodios", style = MaterialTheme.typography.bodySmall, color = CL.text3)
                                    }
                                    TextAction("Ver", CL.accentText) { nav.wrapped(s.id, u.name) }
                                }
                                if (u.bulk > 0 || u.includeBulk) Row(Modifier.padding(top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Text("Contar ${u.bulk} marcados de golpe", Modifier.weight(1f), style = MaterialTheme.typography.bodySmall, color = CL.text2)
                                    GradSwitch(u.includeBulk) { on -> op("bulk", s.id) { put("user", u.name); put("on", on) } }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    confirm?.let { (title, text, ok) ->
        AlertDialog(
            onDismissRequest = { confirm = null }, containerColor = CL.bg3, shape = RoundedCornerShape(12.dp),
            title = { Text(title, style = MaterialTheme.typography.headlineSmall, color = CL.text) },
            text = { Text(text, style = MaterialTheme.typography.bodyMedium, color = CL.text2) },
            confirmButton = { TextAction("Aceptar", CL.accentText) { confirm = null; ok() } },
            dismissButton = { TextAction("Volver") { confirm = null } }
        )
    }
}
