package com.cinelocal.android.ui.screens

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.cinelocal.android.Nav
import com.cinelocal.android.core.Languages
import com.cinelocal.android.core.Letterboxd
import com.cinelocal.android.core.Settings
import com.cinelocal.android.core.Space
import com.cinelocal.android.data.CineServer
import com.cinelocal.android.data.Ntfy
import com.cinelocal.android.data.UpdatePhase
import com.cinelocal.android.repo
import com.cinelocal.android.ui.components.AppMenu
import com.cinelocal.android.ui.components.AppMenuItem
import com.cinelocal.android.ui.components.BackTopBar
import com.cinelocal.android.ui.components.BarIcon
import com.cinelocal.android.ui.components.PrimaryButton
import com.cinelocal.android.ui.components.TextAction
import com.cinelocal.android.ui.components.tapRow
import com.cinelocal.android.ui.theme.CL
import com.cinelocal.android.ui.theme.Dur
import com.cinelocal.android.ui.theme.TNUM
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private val META_LANGS = listOf("es-ES" to "Español (España)", "es-MX" to "Español (México)", "en-US" to "English", "ca-ES" to "Català", "fr-FR" to "Français", "de-DE" to "Deutsch", "it-IT" to "Italiano", "pt-PT" to "Português")
private val SUB_MODES = listOf(
    "always" to "Siempre",
    "foreign" to "Si el audio es de otro idioma",
    "off" to "Nunca"
)

@Composable
fun SettingsScreen(nav: Nav) {
    val ctx = LocalContext.current
    val repo = ctx.repo
    val scope = rememberCoroutineScope()
    val saved by repo.settings.flow.collectAsStateWithLifecycle()
    var s by remember { mutableStateOf(repo.settings.value) }
    var showPass by remember { mutableStateOf(false) }
    var libTest by remember { mutableStateOf<Pair<Boolean, String>?>(null) }
    var tmdbTest by remember { mutableStateOf<Pair<Boolean, String>?>(null) }
    var showToken by remember { mutableStateOf(false) }
    var ntfyTest by remember { mutableStateOf<Pair<Boolean, String>?>(null) }
    var serverPass by remember { mutableStateOf("") }
    var otp by remember { mutableStateOf("") }
    var needOtp by remember { mutableStateOf(false) }
    var serverTest by remember { mutableStateOf<Pair<Boolean, String>?>(null) }
    val serverLang by repo.serverLang.collectAsStateWithLifecycle()
    val me by repo.me.collectAsStateWithLifecycle()
    val pendingRequests by repo.pendingRequests.collectAsStateWithLifecycle()
    val connected = s.serverMode && s.serverToken.isNotBlank()
    val dirty = s != saved
    val scroll = rememberScrollState()

    fun save() { repo.saveSettings(s); nav.back() }

    Column(Modifier.fillMaxSize().imePadding()) {
        BackTopBar("Ajustes", onBack = { nav.back() }, divider = scroll.value > 0)
        Column(Modifier.weight(1f).verticalScroll(scroll).padding(horizontal = 16.dp).padding(bottom = 24.dp)) {
            // ---------------------------------------------------------------- Reproducción
            Header("Reproducción", top = 4.dp)
            Group {
                val langs = Languages.ALL.map { it.code to it.label }
                Picker("Idioma de audio", listOf("original" to "Original") + langs, s.audioLang) { s = s.copy(audioLang = it) }
                Sep()
                Picker("Subtítulos", listOf("none" to "Ninguno") + langs, s.subLang) { s = s.copy(subLang = it) }
                Sep()
                Picker("Mostrar subtítulos", SUB_MODES.map { it.first to it.second }, s.subMode) { s = s.copy(subMode = it) }
                Sep()
                SegRow("Tamaño de subtítulos", listOf("s" to "P", "m" to "N", "l" to "G", "xl" to "MG"), s.subSize) { s = s.copy(subSize = it) }
                Sep()
                SwitchRow("Franja negra detrás", null, s.subBg == "box") { s = s.copy(subBg = if (it) "box" else "none") }
                Sep()
                SwitchRow("Siguiente episodio solo", null, s.autoplayNext) { s = s.copy(autoplayNext = it) }
            }

            // ---------------------------------------------------------------- Descargas
            Header("Descargas")
            Group {
                SwitchRow("Sólo con wifi", null, s.downloadWifiOnly) { s = s.copy(downloadWifiOnly = it) }
                Sep()
                DownloadsRow(nav::downloads)
            }

            // ---------------------------------------------------------------- Cuenta
            Header("Cuenta")
            var lbOpen by rememberSaveable { mutableStateOf(false) }
            Group {
                if (connected) {
                    Picker("Idioma de las fichas", listOf("" to "El de por defecto") + META_LANGS, serverLang?.userMetaLang.orEmpty()) { lang ->
                        scope.launch { runCatching { repo.setUserMetaLang(lang) } }
                    }
                    Sep()
                }
                ValueRow(
                    "Letterboxd", s.lbUser.ifBlank { "Sin conectar" }, valueColor = if (s.lbUser.isNotBlank()) Color(0xFF4ADE80) else CL.text3,
                    chevron = if (lbOpen) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore
                ) { lbOpen = !lbOpen }
                if (lbOpen) LetterboxdDetails(s, onChange = { s = it }, saveFirst = { if (s != repo.settings.value) repo.saveSettings(s) })
                // sólo a quien se lo da un administrador (Administración → Usuarios)
                if (connected && me?.tvLink == true) {
                    var tv by remember { mutableStateOf(false) }
                    if (tv) TvLinkDialog { tv = false }
                    Sep()
                    ValueRow("Vincular una tele", "Con un código") { tv = true }
                }
            }

            // ---------------------------------------------------------------- Servidor / biblioteca
            var srvOpen by rememberSaveable { mutableStateOf(!connected) }
            if (s.serverMode) {
                Header("Servidor")
                Group {
                    ValueRow(
                        s.serverUrl.removePrefix("https://").removePrefix("http://").trimEnd('/').ifBlank { "CineLocal Server" },
                        if (connected) "Conectado" else "Sin conectar", valueColor = if (connected) Color(0xFF4ADE80) else CL.text3,
                        chevron = if (srvOpen) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore
                    ) { srvOpen = !srvOpen }
                    if (srvOpen) {
                        Sep()
                        SwitchRow("Usar CineLocal Server", null, s.serverMode) { s = s.copy(serverMode = it) }
                        Sep()
                        Field("Dirección del servidor", s.serverUrl, "https://nas.synology.me:5443") { s = s.copy(serverUrl = it.trim()) }
                        Sep()
                        Field("Usuario de DSM", s.serverUser, "") { s = s.copy(serverUser = it) }
                        Sep()
                        Field("Contraseña", serverPass, "", password = true, showPass = showPass, onTogglePass = { showPass = !showPass }) { serverPass = it }
                        if (needOtp) {
                            Sep()
                            Field("Código de verificación en dos pasos", otp, "123456") { otp = it.trim() }
                        }
                        Sep()
                        ActionRow(if (s.serverToken.isNotBlank()) "Volver a conectar" else "Conectar", enabled = serverPass.isNotEmpty(), result = serverTest) {
                            serverTest = null
                            scope.launch {
                                try {
                                    val token = repo.serverLogin(s.serverUrl, s.serverUser, serverPass, otp)
                                    s = s.copy(serverUrl = CineServer.normUrl(s.serverUrl), serverToken = token)
                                    repo.saveSettings(s)
                                    serverPass = ""; otp = ""; needOtp = false
                                    serverTest = true to "Conectado"
                                } catch (e: CineServer.LoginException) {
                                    needOtp = needOtp || e.otp
                                    serverTest = false to (e.message ?: "No se pudo iniciar sesión")
                                } catch (e: Exception) {
                                    serverTest = false to (e.message ?: e.javaClass.simpleName)
                                }
                            }
                        }
                        if (s.serverToken.isNotBlank()) {
                            Sep()
                            ActionRow("Cerrar sesión", color = CL.text2) {
                                scope.launch {
                                    repo.serverLogout()
                                    s = s.copy(serverToken = "")
                                    repo.saveSettings(s)
                                    serverTest = null
                                }
                            }
                        }
                    }
                    Sep()
                    ActionRow("Volver a cargar la biblioteca", color = CL.text) { repo.scan() }
                }
                if (srvOpen && !connected) Help("Entra con tu usuario de DSM. La contraseña no se guarda: sólo la sesión, durante 30 días.")
            } else {
                Header("Biblioteca")
                Group {
                    SwitchRow("Usar CineLocal Server", "La biblioteca de tu NAS por internet, sin VPN", s.serverMode) { s = s.copy(serverMode = it) }
                    Sep()
                    SwitchRow("Modo NAS", "La biblioteca está en un NAS (Synology…) en vez de en el PC", s.nasMode) { s = s.copy(nasMode = it) }
                    Sep()
                    Field("Carpeta de red", s.libraryPath, if (s.nasMode) "\\\\NAS\\Multimedia" else "\\\\MI-PC\\Peliculas") { s = s.copy(libraryPath = it) }
                    Sep()
                    Field(
                        if (s.nasMode) "Usuario del NAS" else "Usuario de Windows del PC", s.smbUser,
                        if (s.nasMode) "Usuario de DSM con permiso de lectura" else "Vacío para entrar como invitado"
                    ) { s = s.copy(smbUser = it) }
                    Sep()
                    Field("Contraseña", s.smbPassword, "", password = true, showPass = showPass, onTogglePass = { showPass = !showPass }) { s = s.copy(smbPassword = it) }
                    Sep()
                    ActionRow("Probar conexión", result = libTest) {
                        libTest = null
                        scope.launch { libTest = try { true to repo.testConnection(s) } catch (e: Exception) { false to (e.message ?: e.javaClass.simpleName) } }
                    }
                    Sep()
                    ActionRow("Volver a escanear", color = CL.text) { repo.scan() }
                }
                if (s.nasMode) Help("Carpeta compartida del NAS donde están las películas y series (SMB activado en Servicios de archivos). Fuera de casa, conecta la VPN del NAS y usa su IP dentro de la VPN, por ejemplo \\\\10.8.0.1\\Multimedia.")
                else Help("Carpeta compartida del PC donde están las películas y series. Si el PC usa una cuenta de Microsoft, el usuario es el correo y la contraseña la de Microsoft (no el PIN).")

                Header("Fichas · TMDB")
                Group {
                    Field("API key de TMDB", s.tmdbKey, "") { s = s.copy(tmdbKey = it.trim()) }
                    Sep()
                    ActionRow("Probar clave", result = tmdbTest) {
                        tmdbTest = null
                        scope.launch { tmdbTest = try { repo.testTmdb(s.tmdbKey); true to "Clave válida" } catch (e: Exception) { false to (e.message ?: "Error") } }
                    }
                    Sep()
                    Picker("Idioma de las fichas", META_LANGS, s.metaLang) { s = s.copy(metaLang = it, region = it.substringAfter('-')) }
                    Sep()
                    ActionRow("Actualizar fichas", color = CL.text) { repo.fetchMissingMetadata(force = true) }
                }
                Help("La clave es gratuita: themoviedb.org → Ajustes → API (v3 o el token de lectura v4).")

                Header("Peticiones · ntfy")
                Group {
                    Field("Servidor", s.ntfyServer, Ntfy.DEFAULT_SERVER) { s = s.copy(ntfyServer = it.trim()) }
                    Sep()
                    Field("Tema", s.ntfyTopic, "cinelocal-un-nombre-dificil") { s = s.copy(ntfyTopic = it.trim()) }
                    Sep()
                    Field("Token de acceso (opcional)", s.ntfyToken, "", password = true, showPass = showToken, onTogglePass = { showToken = !showToken }) { s = s.copy(ntfyToken = it.trim()) }
                    Sep()
                    ActionRow("Enviar aviso de prueba", enabled = s.ntfyReady, result = ntfyTest) {
                        ntfyTest = null
                        scope.launch { ntfyTest = try { repo.testNtfy(s); true to "Enviado" } catch (e: Exception) { false to (e.message ?: e.javaClass.simpleName) } }
                    }
                }
                Help("«Pedir» te manda un aviso a este tema: suscríbete a él en la app de ntfy. En ntfy.sh los temas son públicos: elige un nombre difícil de adivinar.")
            }

            // ---------------------------------------------------------------- Aplicación
            Header("Aplicación")
            Group { UpdatesRows(s, onChange = { s = it }) }
        }
        // barra fija de "Guardar" mientras hay cambios
        AnimatedVisibility(
            dirty,
            enter = slideInVertically(tween(Dur.base)) { it } + fadeIn(tween(Dur.base)),
            exit = slideOutVertically(tween(Dur.base)) { it } + fadeOut(tween(Dur.fast))
        ) {
            Column(Modifier.fillMaxWidth().background(CL.bg2)) {
                Box(Modifier.fillMaxWidth().height(1.dp).background(CL.line))
                Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("Cambios sin guardar", Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium, color = CL.text2)
                    PrimaryButton("Guardar", onClick = ::save)
                }
            }
        }
    }
}

/** «Descargas en el móvil»: cuántas y lo que ocupan, y abre la pantalla de descargas */
@Composable
private fun DownloadsRow(open: () -> Unit) {
    val dl = LocalContext.current.repo.downloads
    val index by dl.index.flow.collectAsStateWithLifecycle()
    val used by produceState(0L, index.files.size, index.finished.size) { value = withContext(Dispatchers.IO) { dl.usedBytes() } }
    val n = index.finished.size
    ValueRow("Descargas en el móvil", if (n == 0) "Ninguna" else "$n · ${Space.fmt(used)}", onClick = open)
}

/** Usuario, sincronización, estado, importación del ZIP y "marcar como vistas" (dentro de la fila de Letterboxd) */
@Composable
private fun LetterboxdDetails(s: Settings, onChange: (Settings) -> Unit, saveFirst: () -> Unit) {
    val ctx = LocalContext.current
    val repo = ctx.repo
    val scope = rememberCoroutineScope()
    val status by repo.letterboxd.status.collectAsStateWithLifecycle()
    val data by repo.letterboxd.store.flow.collectAsStateWithLifecycle()
    val entries by repo.lbEntries.collectAsStateWithLifecycle()
    var confirmClear by remember { mutableStateOf(false) }
    val pickZip = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) scope.launch {
            val bytes = withContext(Dispatchers.IO) { runCatching { ctx.contentResolver.openInputStream(uri)?.use { it.readBytes() } }.getOrNull() }
            if (bytes != null) { saveFirst(); repo.lbImport(bytes) }
        }
    }

    run {
        Sep()
        Field("Usuario de Letterboxd", s.lbUser, "tu_usuario") { onChange(s.copy(lbUser = it.trim())) }
        Sep()
        ActionRow("Sincronizar ahora", enabled = s.lbUser.isNotBlank() && !status.running) {
            val changed = Letterboxd.cleanUser(s.lbUser) != Letterboxd.cleanUser(repo.settings.value.lbUser)
            saveFirst()                       // un usuario nuevo ya lanza la sincronización completa al guardarse
            if (!changed) repo.lbSync(full = true)
        }
        Sep()
        Row(Modifier.fillMaxWidth().heightIn(min = 46.dp).padding(horizontal = 14.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            val body = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = TNUM)
            when {
                status.running -> {
                    CircularProgressIndicator(Modifier.size(14.dp), strokeWidth = 2.dp, color = CL.lbGreen, trackColor = Color.Transparent)
                    Text(status.text.ifEmpty { "Sincronizando…" }, Modifier.padding(start = 10.dp), style = body, color = CL.text2)
                }
                status.error != null -> Text(status.error!!, style = body, color = CL.error)
                data.syncedAt == 0L -> Text(if (s.lbUser.isNotBlank()) "Aún no se ha sincronizado." else "Sin conectar.", style = body, color = CL.text3)
                else -> {
                    val n = { f: (com.cinelocal.android.core.LbEntry) -> Boolean -> entries.count(f) }
                    val noId = n { it.tmdbId == null }
                    val date = java.text.DateFormat.getDateTimeInstance(java.text.DateFormat.MEDIUM, java.text.DateFormat.SHORT, java.util.Locale("es", "ES")).format(java.util.Date(data.syncedAt))
                    Text(
                        "${n { it.film.watched }} vistas · ${n { it.film.rating != null }} con nota · ${n { it.film.watchlist }} en la watchlist · " +
                            "${if (data.source == "export") "importado" else "sincronizado"} el $date" + (if (noId > 0) " · $noId sin identificar" else ""),
                        style = body, color = CL.text2
                    )
                }
            }
        }
    }
    Sep()
    SwitchRow(
        "Marcar como vistas las que ya has visto en Letterboxd",
        "Sólo películas de tu biblioteca que aún no hayas empezado en CineLocal.", s.lbMarkWatched
    ) { onChange(s.copy(lbMarkWatched = it)) }
    Sep()
    ActionRow("Importar la exportación (.zip)", enabled = !status.running) {
        pickZip.launch(arrayOf("application/zip", "application/x-zip-compressed", "application/octet-stream"))
    }
    if (data.syncedAt > 0) {
        Sep()
        ActionRow("Borrar datos de Letterboxd", color = CL.error) { confirmClear = true }
    }

    if (confirmClear) AlertDialog(
        onDismissRequest = { confirmClear = false },
        containerColor = CL.bg4, shape = RoundedCornerShape(8.dp), tonalElevation = 0.dp,
        title = { Text("¿Borrar los datos de Letterboxd?", style = MaterialTheme.typography.headlineSmall, color = CL.text) },
        text = {
            Text(
                "Se quitan tus notas y la watchlist de CineLocal. Las películas ya marcadas como vistas siguen vistas. Puedes volver a sincronizar cuando quieras.",
                style = MaterialTheme.typography.bodyMedium, color = CL.text2
            )
        },
        confirmButton = { TextAction("Borrar", CL.error) { confirmClear = false; repo.letterboxd.reset() } },
        dismissButton = { TextAction("Cancelar") { confirmClear = false } }
    )
}

/** Versión instalada y su estado (tocar: comprobar o ver la nueva) y buscar al abrir */
@Composable
private fun UpdatesRows(s: Settings, onChange: (Settings) -> Unit) {
    val updater = LocalContext.current.repo.updater
    val phase by updater.phase.collectAsStateWithLifecycle()
    val release = when (val p = phase) {
        is UpdatePhase.Available -> p.release
        is UpdatePhase.Downloading -> p.release
        is UpdatePhase.NeedsPermission -> p.release
        is UpdatePhase.Installing -> p.release
        is UpdatePhase.Failed -> p.release
        else -> null
    }
    val (state, color) = when (val p = phase) {
        UpdatePhase.Checking -> "buscando…" to CL.text3
        UpdatePhase.UpToDate -> "al día" to CL.text3
        UpdatePhase.Idle -> "" to CL.text3
        is UpdatePhase.Failed -> "no se pudo comprobar" to CL.error
        is UpdatePhase.Downloading -> "descargando ${if (p.total > 0) (p.done * 100 / p.total) else 0} %" to CL.text2
        else -> "disponible la ${release?.version}" to CL.accentText
    }
    ValueRow("Versión", updater.installed + if (state.isNotEmpty()) " · $state" else "", valueColor = color) {
        if (release != null) updater.showDialog() else if (phase != UpdatePhase.Checking) updater.check(manual = true)
    }
    Sep()
    SwitchRow("Buscar actualizaciones al abrir", null, s.autoUpdate) { onChange(s.copy(autoUpdate = it)) }
}

@Composable
private fun Header(text: String, top: androidx.compose.ui.unit.Dp = 14.dp) = Text(
    text.uppercase(), Modifier.padding(start = 4.dp, top = top, bottom = 6.dp),
    style = MaterialTheme.typography.labelMedium.copy(letterSpacing = 0.7.sp), color = Color(0xFF8A8A9C)
)

@Composable
private fun Help(text: String, top: androidx.compose.ui.unit.Dp = 8.dp) = Text(
    text, Modifier.padding(start = 4.dp, end = 4.dp, top = top),
    style = MaterialTheme.typography.bodySmall, color = CL.text3
)

/** Grupo de ajustes (el .grp del mockup): bg2, borde fino y radio 12 */
@Composable
private fun Group(content: @Composable ColumnScope.() -> Unit) = MoreGroup(content)

/** Separador entre filas */
@Composable
private fun Sep() = Box(Modifier.fillMaxWidth().height(1.dp).background(Color(0x0FFFFFFF)))

/** Fila con el nombre a la izquierda y el valor (y ›) a la derecha */
@Composable
private fun ValueRow(
    label: String, value: String, valueColor: Color = Color(0xFF8A8A9C),
    chevron: androidx.compose.ui.graphics.vector.ImageVector = Icons.Rounded.ChevronRight, onClick: () -> Unit
) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 50.dp).tapRow(onClick = onClick).padding(start = 14.dp, end = 10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(label, Modifier.weight(1f), style = MaterialTheme.typography.bodyLarge, color = CL.text, maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
        Text(value, Modifier.padding(start = 12.dp), style = MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings = TNUM), color = valueColor, maxLines = 1)
        Icon(chevron, null, Modifier.padding(start = 4.dp).size(18.dp), tint = CL.text4)
    }
}

/** Fila con un selector segmentado pequeño a la derecha (Tamaño de subtítulos: P N G MG) */
@Composable
private fun SegRow(label: String, options: List<Pair<String, String>>, value: String, onPick: (String) -> Unit) {
    Row(Modifier.fillMaxWidth().heightIn(min = 50.dp).padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.weight(1f), style = MaterialTheme.typography.bodyLarge, color = CL.text)
        Row(Modifier.clip(RoundedCornerShape(8.dp)).background(Color(0x0FFFFFFF)).padding(3.dp)) {
            for ((v, l) in options) {
                val on = v == value
                Box(
                    Modifier.clip(RoundedCornerShape(6.dp)).background(if (on) Color(0x1FFFFFFF) else Color.Transparent)
                        .tapRow(role = Role.RadioButton) { onPick(v) }.padding(horizontal = 10.dp, vertical = 5.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Text(l, style = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp, fontWeight = if (on) FontWeight.Bold else FontWeight.Medium), color = if (on) CL.text else CL.text2)
                }
            }
        }
    }
}

/** Campo propio: etiqueta arriba, valor con BasicTextField y línea violeta con foco */
@Composable
private fun Field(
    label: String, value: String, placeholder: String,
    password: Boolean = false, showPass: Boolean = false, onTogglePass: () -> Unit = {},
    onChange: (String) -> Unit
) {
    var focused by remember { mutableStateOf(false) }
    Box(Modifier.fillMaxWidth().heightIn(min = 64.dp)) {
        Row(Modifier.fillMaxWidth().padding(start = 14.dp, end = if (password) 4.dp else 14.dp, top = 10.dp, bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(label, style = MaterialTheme.typography.labelMedium, color = CL.text3)
                Box(Modifier.padding(top = 4.dp)) {
                    if (value.isEmpty() && placeholder.isNotEmpty()) Text(placeholder, style = MaterialTheme.typography.bodyLarge, color = CL.text4, maxLines = 1)
                    BasicTextField(
                        value, onChange, singleLine = true,
                        textStyle = MaterialTheme.typography.bodyLarge.copy(color = CL.text),
                        cursorBrush = SolidColor(CL.accent),
                        visualTransformation = if (password && !showPass) PasswordVisualTransformation() else VisualTransformation.None,
                        keyboardOptions = if (password) KeyboardOptions(keyboardType = KeyboardType.Password) else KeyboardOptions.Default,
                        modifier = Modifier.fillMaxWidth().onFocusChanged { focused = it.isFocused }
                    )
                }
            }
            if (password) BarIcon(if (showPass) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility, "Mostrar", tint = CL.text2, onClick = onTogglePass)
        }
        if (focused) Box(Modifier.align(Alignment.BottomStart).padding(horizontal = 16.dp).fillMaxWidth().height(1.dp).background(CL.accent))
    }
}

/** Selector: etiqueta a la izquierda, valor y › a la derecha; abre un menú */
@Composable
private fun Picker(label: String, options: List<Pair<String, String>>, value: String, onPick: (String) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        Row(
            Modifier.fillMaxWidth().heightIn(min = 50.dp).tapRow { open = true }.padding(start = 14.dp, end = 10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(label, Modifier.weight(1f), style = MaterialTheme.typography.bodyLarge, color = CL.text)
            Text(
                options.firstOrNull { it.first == value }?.second ?: value, Modifier.padding(start = 12.dp).widthIn(max = 160.dp),
                style = MaterialTheme.typography.bodyMedium, color = Color(0xFF8A8A9C), maxLines = 1, textAlign = TextAlign.End,
                overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis
            )
            Icon(Icons.Rounded.ChevronRight, null, Modifier.padding(start = 4.dp).size(18.dp), tint = CL.text4)
        }
        Box(Modifier.align(Alignment.TopEnd)) {
            AppMenu(open, { open = false }) {
                for ((v, l) in options) AppMenuItem(l, v == value) { open = false; onPick(v) }
            }
        }
    }
}

@Composable
private fun SwitchRow(title: String, desc: String?, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 50.dp).tapRow(role = Role.Switch) { onChange(!checked) }.padding(horizontal = 14.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(Modifier.weight(1f).padding(end = 12.dp)) {
            Text(title, style = MaterialTheme.typography.bodyLarge, color = CL.text)
            if (desc != null) Text(desc, Modifier.padding(top = 2.dp), style = MaterialTheme.typography.bodySmall, color = CL.text3)
        }
        GradSwitch(checked, onChange = onChange)
    }
}

/** Fila de acción con aspecto de enlace violeta; el resultado aparece a la derecha */
@Composable
private fun ActionRow(
    text: String, enabled: Boolean = true, color: Color = CL.accentText,
    result: Pair<Boolean, String>? = null, onClick: () -> Unit
) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 50.dp).tapRow(enabled = enabled, onClick = onClick).padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(text, style = MaterialTheme.typography.bodyLarge, color = if (enabled) color else CL.text4)
        if (result != null) {
            Spacer(Modifier.width(16.dp).weight(1f))
            Icon(
                if (result.first) Icons.Rounded.Check else Icons.Rounded.Close, null, Modifier.size(16.dp),
                tint = if (result.first) CL.ok else CL.error
            )
            Text(
                result.second, Modifier.padding(start = 6.dp).weight(2f, fill = false),
                style = MaterialTheme.typography.bodySmall, color = if (result.first) CL.ok else CL.error,
                textAlign = TextAlign.End, maxLines = 3
            )
        }
    }
}
