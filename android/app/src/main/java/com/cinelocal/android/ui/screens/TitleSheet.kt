package com.cinelocal.android.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.CollectionsBookmark
import androidx.compose.material.icons.rounded.DoneAll
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.Replay
import androidx.compose.material.icons.rounded.Sync
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.cinelocal.android.core.Title
import com.cinelocal.android.repo
import com.cinelocal.android.ui.components.Artwork
import com.cinelocal.android.ui.components.tapFade
import com.cinelocal.android.ui.components.tapRow
import com.cinelocal.android.ui.theme.CL
import kotlinx.coroutines.launch

/** Una acción de la hoja: icono, texto, una línea debajo (opcional) y, si es peligrosa, en rojo */
data class SheetAction(val icon: ImageVector, val text: String, val sub: String? = null, val danger: Boolean = false, val onClick: () -> Unit)

/**
 * La hoja del ··· de una ficha (como el mockup): la carátula, el nombre, «TMDB id · carpeta», las etiquetas (con ✕ y
 * «+ Etiqueta» para quien corrige) y las acciones: corregir, carátula, colecciones, desde el principio, descargar…
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun TitleSheet(t: Title, canTag: Boolean, actions: List<SheetAction>, onAddTag: () -> Unit, onDismiss: () -> Unit) {
    val repo = LocalContext.current.repo
    val scope = rememberCoroutineScope()
    var tags by remember(t.item.tags) { mutableStateOf(t.item.tags) }
    var error by remember { mutableStateOf<String?>(null) }
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = Color(0xFF15151E),
        scrimColor = CL.veil(0.6f),
        shape = RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp),
        tonalElevation = 0.dp,
        dragHandle = { Box(Modifier.padding(top = 10.dp, bottom = 8.dp).size(40.dp, 4.dp).clip(RoundedCornerShape(2.dp)).background(Color(0x33FFFFFF))) }
    ) {
        Column(Modifier.fillMaxWidth().navigationBarsPadding().padding(bottom = 10.dp).verticalScroll(rememberScrollState())) {
            Row(Modifier.padding(horizontal = 20.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(width = 40.dp, height = 60.dp).clip(RoundedCornerShape(5.dp)).background(CL.bg3)) {
                    Artwork(t.meta?.poster, t.name, null, Modifier.fillMaxSize(), placeholderSize = 9)
                }
                Column(Modifier.padding(start = 12.dp).weight(1f)) {
                    Text(t.name, style = MaterialTheme.typography.titleMedium.copy(fontSize = 16.sp, fontWeight = FontWeight.Bold), color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(
                        listOfNotNull(t.meta?.tmdbId?.let { "TMDB $it" }, folderOf(t)).joinToString(" · "), Modifier.padding(top = 2.dp),
                        style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.5.sp), color = CL.text3, maxLines = 1, overflow = TextOverflow.Ellipsis
                    )
                }
            }
            SheetDivider()
            if (canTag) {
                Text(
                    "ETIQUETAS", Modifier.padding(start = 20.dp, top = 8.dp, bottom = 8.dp),
                    style = MaterialTheme.typography.labelMedium.copy(fontSize = 11.sp, letterSpacing = 0.8.sp, fontWeight = FontWeight.Bold), color = Color(0xFF8A8A9C)
                )
                FlowRow(Modifier.padding(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    tags.forEach { tag ->
                        Row(
                            Modifier.height(28.dp).clip(RoundedCornerShape(4.dp)).border(1.dp, Color(0x33FFFFFF), RoundedCornerShape(4.dp))
                                .padding(start = 9.dp, end = 5.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(tag.uppercase(), style = MaterialTheme.typography.labelMedium.copy(fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 0.5.sp), color = CL.text)
                            Icon(
                                Icons.Rounded.Close, "Quitar $tag",
                                Modifier.padding(start = 4.dp).size(18.dp).tapFade {
                                    val next = tags - tag
                                    tags = next
                                    scope.launch {
                                        error = attempt { repo.admin { setTags(t.id, next) } }
                                        if (error == null) repo.scan() else tags = t.item.tags
                                    }
                                },
                                tint = CL.text2
                            )
                        }
                    }
                    AddTagPill(onAddTag)
                }
                error?.let { Text(it, Modifier.padding(horizontal = 20.dp, vertical = 4.dp), style = MaterialTheme.typography.bodySmall, color = CL.error) }
                Box(Modifier.padding(top = 10.dp))
            }
            actions.forEachIndexed { i, a ->
                if (i > 0) Box(Modifier.padding(start = 20.dp).fillMaxWidth().height(1.dp).background(Color(0x0DFFFFFF)))
                SheetActionRow(a)
            }
        }
    }
}

/** Una acción de una hoja */
@Composable
internal fun SheetActionRow(a: SheetAction) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 52.dp).tapRow { a.onClick() }.padding(horizontal = 20.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(a.icon, null, Modifier.size(22.dp), tint = if (a.danger) Color(0xFFF87171) else CL.text2)
        Column(Modifier.padding(start = 16.dp).weight(1f)) {
            Text(a.text, style = MaterialTheme.typography.bodyLarge.copy(fontSize = 15.sp), color = if (a.danger) Color(0xFFF87171) else CL.text)
            a.sub?.let { Text(it, Modifier.padding(top = 1.dp), style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.sp), color = CL.text3) }
        }
    }
}

/** Raya entre grupos de una hoja */
@Composable
internal fun SheetDivider() = Box(Modifier.padding(horizontal = 20.dp, vertical = 6.dp).fillMaxWidth().height(1.dp).background(Color(0x12FFFFFF)))

/** La carpeta del título, corta: las dos últimas partes de la ruta (/Series/Twin Peaks) */
private fun folderOf(t: Title): String? {
    val p = (if (t.isMovie) t.item.path.substringBeforeLast('/', "") else t.item.path).replace('\\', '/').trimEnd('/')
    if (p.isEmpty()) return null
    return "/" + p.split('/').filter { it.isNotEmpty() }.takeLast(2).joinToString("/")
}

/**
 * Añadir a una colección (o quitar de ella): las colecciones de los administradores con su casilla. Una colección no
 * puede quedarse con menos de dos títulos (lo dice el servidor).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CollectionPickSheet(t: Title, onDismiss: () -> Unit) {
    val repo = LocalContext.current.repo
    val scope = rememberCoroutineScope()
    val colls by repo.collections.collectAsStateWithLifecycle()
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf<String?>(null) }
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = Color(0xFF15151E),
        scrimColor = CL.veil(0.6f),
        shape = RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp),
        tonalElevation = 0.dp,
        dragHandle = { Box(Modifier.padding(top = 10.dp, bottom = 8.dp).size(40.dp, 4.dp).clip(RoundedCornerShape(2.dp)).background(Color(0x33FFFFFF))) }
    ) {
        Column(Modifier.fillMaxWidth().navigationBarsPadding().padding(bottom = 16.dp)) {
            Text("Añadir a una colección", Modifier.padding(horizontal = 20.dp), style = MaterialTheme.typography.titleLarge, color = CL.text)
            Text(t.name, Modifier.padding(start = 20.dp, end = 20.dp, top = 2.dp, bottom = 8.dp), style = MaterialTheme.typography.bodyMedium, color = CL.text2, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (colls.isEmpty()) Text(
                "Todavía no hay colecciones. Se crean en la web (Colecciones → Nueva colección).", Modifier.padding(20.dp),
                style = MaterialTheme.typography.bodyMedium, color = CL.text3
            )
            Column(Modifier.heightIn(max = 380.dp).verticalScroll(rememberScrollState())) {
                colls.forEach { c ->
                    val on = t.id in c.items
                    Row(
                        Modifier.fillMaxWidth().heightIn(min = 52.dp).tapRow {
                            if (busy != null) return@tapRow
                            busy = c.id
                            scope.launch {
                                error = attempt { repo.admin { updateCollection(c.id, null, if (on) c.items - t.id else c.items + t.id) } }
                                if (error == null) repo.scan()
                                busy = null
                            }
                        }.padding(horizontal = 20.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(c.name, style = MaterialTheme.typography.bodyLarge, color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text("${c.items.size} títulos", style = MaterialTheme.typography.bodySmall, color = CL.text3)
                        }
                        Box(
                            Modifier.size(22.dp).clip(RoundedCornerShape(5.dp))
                                .background(if (on) CL.accent else Color.Transparent)
                                .border(if (on) 0.dp else 2.dp, Color(0x4DFFFFFF), RoundedCornerShape(5.dp)),
                            contentAlignment = Alignment.Center
                        ) { if (on) Icon(Icons.Rounded.Check, null, Modifier.size(16.dp), tint = Color.White) }
                    }
                }
            }
            error?.let { Text(it, Modifier.padding(horizontal = 20.dp, vertical = 8.dp), style = MaterialTheme.typography.bodySmall, color = CL.error) }
        }
    }
}

/** Iconos de las acciones (para no importarlos en la ficha) */
object SheetIcons {
    val fix = Icons.Rounded.Sync
    val poster = Icons.Rounded.Image
    val collection = Icons.Rounded.CollectionsBookmark
    val fromStart = Icons.Rounded.Replay
    val watched = Icons.Rounded.DoneAll
    val download = Icons.Rounded.Download
}
