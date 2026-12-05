package com.cinelocal.android.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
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
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.cinelocal.android.Nav
import com.cinelocal.android.data.CineServer
import com.cinelocal.android.repo
import com.cinelocal.android.ui.components.BrandMark
import com.cinelocal.android.ui.components.tapFade
import com.cinelocal.android.ui.theme.BrandGradient
import com.cinelocal.android.ui.theme.CL
import com.cinelocal.android.ui.theme.Display
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.withStyle
import kotlinx.coroutines.launch

/**
 * Entrar (como el mockup): el logo, «Entra con tu usuario del NAS…», servidor, usuario, contraseña y el código de dos
 * pasos, «Entrar» y, debajo, «¿Sin servidor? Usar una carpeta de red» (Ajustes). Sale mientras no hay biblioteca.
 */
@Composable
fun LoginScreen(nav: Nav) {
    val repo = LocalContext.current.repo
    val scope = rememberCoroutineScope()
    val saved = repo.settings.value
    var url by rememberSaveable { mutableStateOf(saved.serverUrl) }
    var user by rememberSaveable { mutableStateOf(saved.serverUser) }
    var pass by remember { mutableStateOf("") }
    var otp by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun login() {
        if (busy || url.isBlank() || user.isBlank() || pass.isEmpty()) return
        busy = true; error = null
        scope.launch {
            try {
                val token = repo.serverLogin(url.trim(), user.trim(), pass, otp.trim().ifEmpty { null })
                repo.saveSettings(repo.settings.value.copy(serverMode = true, serverUrl = CineServer.normUrl(url.trim()), serverUser = user.trim(), serverToken = token))
            } catch (e: CineServer.LoginException) {
                error = e.message ?: "No se pudo entrar"
            } catch (e: Exception) {
                error = e.message ?: e.javaClass.simpleName
            }
            busy = false
        }
    }

    Box(
        Modifier.fillMaxSize().background(CL.bg)
            .background(Brush.radialGradient(listOf(Color(0x332E1F5E), Color.Transparent), center = androidx.compose.ui.geometry.Offset(1100f, 0f), radius = 1300f))
            .background(Brush.radialGradient(listOf(Color(0x263A1430), Color.Transparent), center = androidx.compose.ui.geometry.Offset(0f, 2400f), radius = 1100f))
    ) {
        Column(
            Modifier.fillMaxSize().statusBarsPadding().imePadding().verticalScroll(rememberScrollState()).padding(horizontal = 28.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Spacer(Modifier.height(64.dp))
            BrandMark(64.dp)
            Text(
                buildAnnotatedString {
                    append("Cine")
                    withStyle(SpanStyle(fontWeight = FontWeight.Bold, brush = BrandGradient)) { append("Local") }
                },
                Modifier.padding(top = 18.dp),
                style = TextStyle(fontFamily = Display, fontWeight = FontWeight.SemiBold, fontSize = 30.sp, letterSpacing = (-0.5).sp, color = CL.text)
            )
            Text(
                "Entra con tu usuario del NAS para ver tu biblioteca.", Modifier.padding(top = 18.dp),
                style = MaterialTheme.typography.bodyMedium.copy(fontSize = 14.sp), color = Color(0xFFB4B4C3), textAlign = TextAlign.Center
            )
            Column(
                Modifier.padding(top = 28.dp).fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Color(0xFF101018))
                    .border(1.dp, Color(0x12FFFFFF), RoundedCornerShape(14.dp)).padding(22.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                LoginField("Servidor", url, { url = it }, "https://tu-nas.synology.me:5443", KeyboardType.Uri)
                LoginField("Usuario", user, { user = it }, "")
                LoginField("Contraseña", pass, { pass = it }, "", KeyboardType.Password, password = true)
                LoginField("Código de verificación (si usas 2 pasos)", otp, { otp = it.filter(Char::isDigit).take(8) }, "123 456", KeyboardType.Number, last = true, onDone = ::login)
                error?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = CL.error) }
                val ready = url.isNotBlank() && user.isNotBlank() && pass.isNotEmpty() && !busy
                Box(
                    Modifier.fillMaxWidth().height(48.dp).clip(RoundedCornerShape(8.dp))
                        .background(if (ready || busy) BrandGradient else Brush.linearGradient(listOf(Color(0x40FFFFFF), Color(0x40FFFFFF))))
                        .tapFade(enabled = ready) { login() },
                    contentAlignment = Alignment.Center
                ) {
                    if (busy) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp, color = Color.White, trackColor = Color.Transparent)
                    else Text("Entrar", style = MaterialTheme.typography.labelLarge.copy(fontSize = 16.sp, fontWeight = FontWeight.Bold), color = Color.White)
                }
            }
            Row(Modifier.padding(top = 26.dp, bottom = 32.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("¿Sin servidor? ", style = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp), color = Color(0xFF9A9AAC))
                Text(
                    "Usar una carpeta de red", Modifier.tapFade {
                        repo.saveSettings(repo.settings.value.copy(serverMode = false))
                        nav.settings()
                    },
                    style = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp, textDecoration = TextDecoration.Underline), color = Color(0xFFC084FC)
                )
            }
        }
    }
}

@Composable
private fun LoginField(
    label: String, value: String, onChange: (String) -> Unit, placeholder: String, type: KeyboardType = KeyboardType.Text,
    password: Boolean = false, last: Boolean = false, onDone: () -> Unit = {}
) {
    var focused by remember { mutableStateOf(false) }
    Column {
        Text(label, Modifier.padding(bottom = 8.dp), style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.sp, fontWeight = FontWeight.SemiBold), color = CL.text2)
        Box(
            Modifier.fillMaxWidth().height(48.dp).clip(RoundedCornerShape(8.dp)).background(Color(0xFF191924))
                .border(1.dp, if (focused) Color(0x8CA855F7) else Color(0x14FFFFFF), RoundedCornerShape(8.dp)).padding(horizontal = 14.dp),
            contentAlignment = Alignment.CenterStart
        ) {
            if (value.isEmpty() && placeholder.isNotEmpty()) Text(placeholder, style = MaterialTheme.typography.bodyLarge, color = CL.text4, maxLines = 1)
            BasicTextField(
                value, onChange, singleLine = true,
                textStyle = MaterialTheme.typography.bodyLarge.copy(color = CL.text),
                cursorBrush = SolidColor(CL.accent),
                visualTransformation = if (password) PasswordVisualTransformation() else VisualTransformation.None,
                keyboardOptions = KeyboardOptions(keyboardType = type, imeAction = if (last) ImeAction.Go else ImeAction.Next, autoCorrectEnabled = false),
                keyboardActions = KeyboardActions(onGo = { onDone() }),
                modifier = Modifier.fillMaxWidth().onFocusChanged { focused = it.isFocused }
            )
        }
    }
}
