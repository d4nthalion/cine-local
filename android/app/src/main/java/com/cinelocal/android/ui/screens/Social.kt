package com.cinelocal.android.ui.screens

import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Link
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.cinelocal.android.core.ListEntry
import com.cinelocal.android.core.Lists
import com.cinelocal.android.core.Recommendation
import com.cinelocal.android.core.UserList
import com.cinelocal.android.repo
import com.cinelocal.android.ui.components.SmallButton
import com.cinelocal.android.ui.components.TextAction
import com.cinelocal.android.ui.components.tapFade
import com.cinelocal.android.ui.theme.CL
import kotlinx.coroutines.launch

// Lo social: recomendar un título, compartir una lista (con usuarios o con un enlace) y las notas de las listas

/** «ana te la recomienda: «…»», en la ficha, con la opción de quitarla de «Te han recomendado» */
@Composable
fun RecommendedLine(recs: List<Recommendation>) {
    val repo = LocalContext.current.repo
    val scope = rememberCoroutineScope()
    val people by repo.people.collectAsState()
    val text = remember(recs, people) {
        buildAnnotatedString {
            recs.forEachIndexed { i, r ->
                if (i > 0) append(" · ")
                withStyle(SpanStyle(fontWeight = FontWeight.SemiBold, color = CL.text)) { append(repo.nameOf(r.from)) }
                append(" te la recomienda" + if (r.text.isNotEmpty()) ": «${r.text}»" else "")
            }
        }
    }
    val shape = RoundedCornerShape(10.dp)
    Row(Modifier.fillMaxWidth().background(Color(0x14A855F7), shape).border(1.dp, Color(0x40A855F7), shape).padding(start = 12.dp, end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(Icons.AutoMirrored.Rounded.Send, null, Modifier.size(16.dp), tint = CL.accentText)
        Text(text, Modifier.weight(1f).padding(horizontal = 10.dp, vertical = 10.dp), style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.5.sp), color = Color(0xFFD4D4DE))
        TextAction("Quitar", CL.accentText) { scope.launch { attempt { repo.hideRecommendations(recs.map { it.id }) }?.let { repo.say("No se ha podido quitar: $it") } } }
    }
}

/** A quién: las casillas con los demás usuarios; null mientras llegan */
@Composable
private fun rememberPeople(): Pair<List<String>?, String?> {
    val repo = LocalContext.current.repo
    var list by remember { mutableStateOf<List<String>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(Unit) { error = attempt { list = repo.socialPeople() } }
    return list to error
}

@Composable
private fun PeopleChecks(list: List<String>?, error: String?, chosen: Set<String>, empty: String, onChange: (Set<String>) -> Unit) {
    val repo = LocalContext.current.repo
    when {
        error != null -> Text(error, Modifier.padding(20.dp), style = MaterialTheme.typography.bodyMedium, color = CL.error)
        list == null -> Box(Modifier.fillMaxWidth().padding(20.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp, color = CL.accent, trackColor = Color.Transparent) }
        list.isEmpty() -> Text(empty, Modifier.padding(horizontal = 20.dp, vertical = 10.dp), style = MaterialTheme.typography.bodyMedium, color = CL.text3)
        else -> list.forEach { u -> val on = u in chosen; CheckLine(repo.nameOf(u), null, on) { onChange(if (on) chosen - u else chosen + u) } }
    }
}

/** Un texto de varias líneas, con cuántos caracteres quedan cuando ya son pocos */
@Composable
private fun LongField(value: String, placeholder: String, max: Int, modifier: Modifier = Modifier, onChange: (String) -> Unit) = Column(modifier) {
    Box(Modifier.fillMaxWidth().heightIn(min = 84.dp).background(CL.bg3, RoundedCornerShape(8.dp)).border(1.dp, CL.lineStrong, RoundedCornerShape(8.dp)).padding(12.dp)) {
        if (value.isEmpty()) Text(placeholder, style = MaterialTheme.typography.bodyLarge, color = CL.text3)
        BasicTextField(
            value, { onChange(it.take(max)) }, Modifier.fillMaxWidth(), maxLines = 6, textStyle = MaterialTheme.typography.bodyLarge.copy(color = CL.text),
            cursorBrush = SolidColor(CL.accent), keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences)
        )
    }
    if (max - value.length <= 60) Text("${max - value.length}", Modifier.align(Alignment.End).padding(top = 3.dp), style = MaterialTheme.typography.bodySmall, color = CL.text3)
}

/** Recomendar un título a otros usuarios, con unas palabras si se quiere */
@Composable
fun RecommendSheet(entry: ListEntry, onDismiss: () -> Unit) {
    val repo = LocalContext.current.repo
    val scope = rememberCoroutineScope()
    val (people, error) = rememberPeople()
    var to by remember { mutableStateOf(emptySet<String>()) }
    var text by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    ProfileSheet(onDismiss) {
        Text("Recomendar", Modifier.padding(horizontal = 20.dp), style = MaterialTheme.typography.titleLarge, color = CL.text)
        Text(entry.title + (entry.year?.let { " ($it)" } ?: ""), Modifier.padding(start = 20.dp, end = 20.dp, top = 2.dp, bottom = 8.dp), style = MaterialTheme.typography.bodyMedium, color = CL.text2, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Column(Modifier.imePadding().weight(1f, fill = false).verticalScroll(rememberScrollState())) {
            PeopleChecks(people, error, to, "No hay nadie más a quien recomendársela.") { to = it }
            if (!people.isNullOrEmpty()) {
                LongField(text, "Por qué (opcional)", 300, Modifier.padding(horizontal = 20.dp, vertical = 10.dp)) { text = it }
                Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 6.dp), horizontalArrangement = Arrangement.End) {
                    SmallButton(if (busy) "Enviando…" else "Enviar", grad = to.isNotEmpty(), ghost = to.isEmpty()) {
                        if (busy || to.isEmpty()) return@SmallButton
                        busy = true
                        scope.launch {
                            val e = attempt { repo.recommend(entry, to.toList(), text.trim()) }
                            busy = false
                            if (e == null) { repo.say("Recomendada a " + to.joinToString(", ") { repo.nameOf(it) }); onDismiss() } else repo.say("No se ha podido recomendar: $e")
                        }
                    }
                }
            }
        }
    }
}

/** Compartir una lista: un enlace para cualquiera (se crea, se copia y se quita al momento) y con quién de CineLocal */
@Composable
internal fun ShareListSheet(l: UserList, onDismiss: () -> Unit) {
    val ctx = LocalContext.current
    val repo = ctx.repo
    val scope = rememberCoroutineScope()
    val (people, error) = rememberPeople()
    var to by remember { mutableStateOf(l.share?.to.orEmpty().toSet()) }
    var edit by remember { mutableStateOf(l.share?.edit == true) }
    var busy by remember { mutableStateOf(false) }
    val url = l.link?.let(repo::listUrl)
    fun copy(u: String) {
        ctx.getSystemService(android.content.ClipboardManager::class.java)?.setPrimaryClip(android.content.ClipData.newPlainText("CineLocal", u))
        repo.say("Enlace copiado")
    }
    fun link(on: Boolean) {
        if (busy) return
        busy = true
        scope.launch {
            attempt { val k = repo.linkList(l.id, on); if (k != null) copy(repo.listUrl(k)) else repo.say("El enlace ya no funciona") }?.let { repo.say(it) }
            busy = false
        }
    }
    ProfileSheet(onDismiss) {
        Text("Compartir lista", Modifier.padding(horizontal = 20.dp), style = MaterialTheme.typography.titleLarge, color = CL.text)
        Text(l.name, Modifier.padding(start = 20.dp, end = 20.dp, top = 2.dp, bottom = 10.dp), style = MaterialTheme.typography.bodyMedium, color = CL.text2, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState())) {
            val shape = RoundedCornerShape(12.dp)
            Column(Modifier.padding(horizontal = 16.dp).fillMaxWidth().background(CL.bg3, shape).border(1.dp, CL.line, shape).padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Enlace para compartir", style = MaterialTheme.typography.titleMedium, color = CL.text)
                Text("Quien lo tenga ve la lista con sus notas, aunque no use CineLocal. Sólo para ver.", style = MaterialTheme.typography.bodySmall, color = CL.text2)
                if (url == null) SmallButton(if (busy) "Creando…" else "Crear enlace", ghost = true, icon = Icons.Rounded.Link) { link(true) }
                else {
                    Text(url, style = MaterialTheme.typography.bodySmall, color = CL.accentText, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        SmallButton("Copiar", icon = Icons.Rounded.ContentCopy) { copy(url) }
                        SmallButton("Enviar", ghost = true, icon = Icons.Rounded.Share) {
                            ctx.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, url).putExtra(Intent.EXTRA_SUBJECT, l.name), null))
                        }
                        TextAction("Quitar", CL.error) { link(false) }
                    }
                }
            }
            if (people?.isEmpty() != true) {
                Text("Con quién", Modifier.padding(start = 20.dp, end = 20.dp, top = 18.dp, bottom = 2.dp), style = MaterialTheme.typography.titleMedium, color = CL.text)
                PeopleChecks(people, error, to, "") { to = it }
                if (!people.isNullOrEmpty()) {
                    Row(Modifier.fillMaxWidth().tapFade { edit = !edit }.padding(horizontal = 20.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f).padding(end = 12.dp)) {
                            Text("Pueden añadir y quitar títulos", style = MaterialTheme.typography.bodyLarge, color = CL.text)
                            Text("Si no, sólo la ven.", style = MaterialTheme.typography.bodySmall, color = CL.text3)
                        }
                        Switch(edit, { edit = it }, colors = SwitchDefaults.colors(checkedTrackColor = CL.accent, checkedThumbColor = Color.White))
                    }
                    Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 8.dp), horizontalArrangement = Arrangement.End) {
                        SmallButton(if (busy) "Guardando…" else "Guardar") {
                            if (busy) return@SmallButton
                            busy = true
                            scope.launch {
                                val e = attempt { repo.shareList(l.id, to.toList(), edit) }
                                busy = false
                                if (e == null) { repo.say(if (to.isEmpty()) "Ya no está compartida" else "Compartida con " + to.joinToString(", ") { repo.nameOf(it) }); onDismiss() }
                                else repo.say("No se ha podido compartir: $e")
                            }
                        }
                    }
                }
            }
        }
    }
}

/** Escribir la nota de un título en una lista (vacía: sin nota). [onSave] devuelve el motivo si falla */
@Composable
internal fun NoteDialog(e: ListEntry, onDismiss: () -> Unit, onSave: suspend (String) -> String?) {
    val scope = rememberCoroutineScope()
    var text by remember { mutableStateOf(e.note.orEmpty()) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    AlertDialog(
        onDismissRequest = onDismiss, containerColor = CL.bg2,
        title = { Text("Nota de «${e.title}»", style = MaterialTheme.typography.headlineSmall, color = CL.text) },
        text = {
            Column {
                LongField(text, "Por qué está en la lista…", Lists.MAX_NOTE) { text = it }
                error?.let { Text(it, Modifier.padding(top = 8.dp), style = MaterialTheme.typography.bodySmall, color = CL.error) }
            }
        },
        dismissButton = { TextAction("Cancelar", onClick = onDismiss) },
        confirmButton = {
            TextAction(if (busy) "Guardando…" else "Guardar", CL.accentText) {
                if (busy) return@TextAction
                busy = true
                scope.launch { error = onSave(text); busy = false; if (error == null) onDismiss() }
            }
        }
    )
}
