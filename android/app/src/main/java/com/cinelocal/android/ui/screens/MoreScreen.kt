package com.cinelocal.android.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowForwardIos
import androidx.compose.material.icons.outlined.Campaign
import androidx.compose.material.icons.outlined.CloudDownload
import androidx.compose.material.icons.outlined.CollectionsBookmark
import androidx.compose.material.icons.outlined.DownloadForOffline
import androidx.compose.material.icons.outlined.Group
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material.icons.outlined.PersonOutline
import androidx.compose.material.icons.outlined.PlaylistAdd
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.rememberCoroutineScope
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
import com.cinelocal.android.Nav
import com.cinelocal.android.repo
import com.cinelocal.android.ui.components.BackTopBar
import com.cinelocal.android.ui.components.MainTopBar
import com.cinelocal.android.ui.components.UserAvatar
import com.cinelocal.android.ui.components.rememberDlIndex
import com.cinelocal.android.ui.components.tapRow
import com.cinelocal.android.ui.theme.BrandGradient
import com.cinelocal.android.ui.theme.CL
import kotlinx.coroutines.launch

/**
 * "Más" (con el servidor, el menú de arriba a la derecha del perfil): lo que en la web está en el menú del usuario y en Administración. Arriba quién eres; luego la biblioteca
 * (colecciones, directores), tu cuenta (peticiones, descargas en el móvil, ajustes) y, si eres administrador,
 * la administración del servidor.
 */
@Composable
fun MoreScreen(nav: Nav) {
    val repo = LocalContext.current.repo
    val settings by repo.settings.flow.collectAsStateWithLifecycle()
    val me by repo.me.collectAsStateWithLifecycle()
    val pending by repo.pendingRequests.collectAsStateWithLifecycle()
    val mine by repo.myPendingRequests.collectAsStateWithLifecycle()
    // descargas de aMule por colocar (el número de «Descargas (aMule)»)
    val amule by repo.amuleToPlace.collectAsStateWithLifecycle()
    LaunchedEffect(me?.admin, me?.downloads) {
        if (me?.admin == true && me?.downloads == true) runCatching { repo.admin { downloads() } }.onSuccess { repo.amuleToPlace.value = it.pending.size }
    }
    val dl by rememberDlIndex()
    val scope = rememberCoroutineScope()
    LaunchedEffect(Unit) { repo.refreshServerExtras() }
    val server = settings.server
    val admin = server && me?.admin == true

    Column(Modifier.fillMaxSize()) {
        // con el servidor se llega desde el perfil; con la carpeta compartida es una sección de la barra de abajo
        if (server) BackTopBar("Más", onBack = { nav.back() }) else MainTopBar(nav)
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp).padding(bottom = 24.dp)) {
            // quién eres
            Row(Modifier.padding(start = 4.dp, end = 4.dp, top = 8.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                val card = me?.profile
                val name = if (server) card?.name ?: me?.user.orEmpty().ifEmpty { "…" } else "Este móvil"
                if (server) UserAvatar(name, card?.photo, 52.dp)
                else Box(Modifier.size(52.dp).background(BrandGradient, CircleShape), contentAlignment = Alignment.Center) {
                    Icon(Icons.Outlined.PersonOutline, null, Modifier.size(26.dp), tint = Color.White)
                }
                Column(Modifier.weight(1f).padding(start = 14.dp)) {
                    Text(name, style = MaterialTheme.typography.titleLarge.copy(fontSize = 18.sp), color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(
                        if (server) settings.serverUrl.removePrefix("https://").removePrefix("http://").trimEnd('/')
                        else "Carpeta compartida del PC",
                        style = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp), color = CL.text3, maxLines = 1, overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.padding(top = 2.dp)
                    )
                }
                if (admin) RolePill("Administrador")
                else if (server && me?.mod.orEmpty().isNotEmpty()) RolePill("Moderador")
            }

            GroupLabel("Biblioteca")
            MoreGroup {
                MoreRow(Icons.Outlined.CollectionsBookmark, "Colecciones y sagas", onClick = { nav.tab("collections") })
                MoreRow(Icons.Outlined.PersonOutline, "Directores", onClick = { nav.directors() })
            }

            GroupLabel("Tu cuenta")
            MoreGroup {
                if (server) MoreRow(
                    Icons.Outlined.PlaylistAdd, "Mis peticiones",
                    extra = when (mine) { 0 -> null; 1 -> "1 pendiente"; else -> "$mine pendientes" }, onClick = nav::myRequests
                )
                val n = dl.files.size
                MoreRow(
                    Icons.Outlined.DownloadForOffline, "Descargas en el móvil",
                    extra = if (n > 0) "$n · " + gb(dl.files.sumOf { it.size }) else null, onClick = nav::downloads
                )
                MoreRow(Icons.Outlined.Settings, "Ajustes", onClick = nav::settings)
            }

            if (admin) {
                GroupLabel("Administración")
                MoreGroup {
                    MoreRow(Icons.Outlined.Inbox, "Peticiones", count = pending, onClick = nav::requests)
                    if (me?.downloads == true) MoreRow(Icons.Outlined.CloudDownload, "Descargas (aMule)", count = amule, onClick = nav::adminDownloads)
                    MoreRow(Icons.Outlined.Group, "Usuarios", onClick = nav::users)
                    MoreRow(Icons.Outlined.Campaign, "Avisos", onClick = nav::announce)
                    MoreRow(Icons.Outlined.History, "Registro de accesos", onClick = nav::access)
                }
            }

            if (server) Box(
                Modifier.padding(top = 16.dp).fillMaxWidth().height(46.dp).clip(RoundedCornerShape(10.dp))
                    .border(1.dp, CL.line, RoundedCornerShape(10.dp))
                    .tapRow {
                        scope.launch {
                            repo.serverLogout()
                            repo.saveSettings(repo.settings.value.copy(serverToken = ""))
                        }
                    },
                contentAlignment = Alignment.Center
            ) { Text("Cerrar sesión", style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold), color = CL.error) }
        }
    }
}

private fun gb(bytes: Long): String {
    val g = bytes / 1_073_741_824.0
    return if (g >= 1) String.format(java.util.Locale("es", "ES"), "%.1f GB", g) else "${bytes / 1_048_576} MB"
}

@Composable
private fun RolePill(text: String) = Text(
    text, Modifier.background(CL.accent.copy(alpha = .18f), RoundedCornerShape(50)).padding(horizontal = 10.dp, vertical = 4.dp),
    style = MaterialTheme.typography.labelMedium, color = Color(0xFFD8B4FE)
)

@Composable
private fun GroupLabel(text: String) = Text(
    text.uppercase(), Modifier.padding(start = 4.dp, top = 14.dp, bottom = 6.dp),
    style = MaterialTheme.typography.labelMedium.copy(letterSpacing = 0.7.sp), color = Color(0xFF8A8A9C)
)

/** Grupo de filas: bg2, borde fino y radio 12 (el .grp del mockup) */
@Composable
fun MoreGroup(content: @Composable ColumnScope.() -> Unit) {
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(CL.bg2).border(1.dp, Color(0x12FFFFFF), RoundedCornerShape(12.dp)),
        content = content
    )
}

/** Fila con icono, texto, un dato a la derecha o un número con el degradado, y flecha */
@Composable
fun MoreRow(icon: ImageVector, text: String, extra: String? = null, count: Int = 0, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 50.dp).tapRow(onClick = onClick).padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Icon(icon, null, Modifier.size(22.dp), tint = CL.text2)
        Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically) {
            Text(text, style = MaterialTheme.typography.bodyLarge, color = CL.text, modifier = Modifier.weight(1f, fill = false), maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (count > 0) Box(
                Modifier.padding(start = 8.dp).heightIn(min = 20.dp).background(BrandGradient, RoundedCornerShape(10.dp)).padding(horizontal = 7.dp),
                contentAlignment = Alignment.Center
            ) { Text("$count", style = MaterialTheme.typography.labelMedium, color = Color.White) }
        }
        if (extra != null) Text(extra, style = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp), color = CL.text3)
        Icon(Icons.AutoMirrored.Rounded.ArrowForwardIos, null, Modifier.size(13.dp), tint = CL.text4)
    }
    Spacer(Modifier.fillMaxWidth().height(1.dp).background(Color(0x0FFFFFFF)))
}
