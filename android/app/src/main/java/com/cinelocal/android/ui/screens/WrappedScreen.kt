package com.cinelocal.android.ui.screens

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Shader
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.key
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.runtime.withFrameNanos
import androidx.core.content.FileProvider
import androidx.core.content.res.ResourcesCompat
import androidx.core.graphics.drawable.toBitmap
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil.compose.AsyncImage
import coil.imageLoader
import coil.request.ImageRequest
import coil.request.SuccessResult
import com.cinelocal.android.Nav
import com.cinelocal.android.R
import com.cinelocal.android.data.CineServer
import com.cinelocal.android.repo
import com.cinelocal.android.ui.components.AccentButton
import com.cinelocal.android.ui.components.Artwork
import com.cinelocal.android.ui.components.TextAction
import com.cinelocal.android.ui.components.tapFade
import com.cinelocal.android.ui.theme.BrandGradient
import com.cinelocal.android.ui.theme.CL
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.time.LocalDate
import kotlin.math.roundToInt

// Wrapped de la temporada (como src/renderer/wrapped.js de la web): las diapositivas a pantalla completa, la tarjeta
// de Inicio, el aviso la primera vez y la imagen para compartir. Los datos los calcula el servidor (server/wrapped.js).

private const val SLIDE_MS = 7000f
private val MONTHS = listOf("enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre")
private val WEEKDAYS = listOf("lunes", "martes", "miércoles", "jueves", "viernes", "sábados", "domingos")
private val EaseOut = CubicBezierEasing(.2f, .8f, .2f, 1f)

/** 5708 → «5.708» (también con cuatro cifras, como en la web) */
internal fun wrNum(n: Int): String = n.toString().reversed().chunked(3).joinToString(".").reversed()
/** 'AAAA-MM-DD' → «3 de marzo» (con el año si se pide) */
internal fun wrDay(day: String, year: Boolean = false): String = runCatching {
    val d = LocalDate.parse(day)
    "${d.dayOfMonth} de ${MONTHS[d.monthValue - 1]}" + if (year) " de ${d.year}" else ""
}.getOrDefault(day)
/** El último día de la temporada (end es el día de cierre, sin incluir) */
internal fun wrPrevDay(day: String): String = runCatching { LocalDate.parse(day).minusDays(1).toString() }.getOrDefault(day)
private fun wrHours(min: Int): String {
    val h = min / 60; val d = h / 24
    return if (d >= 2) "$d días y ${h % 24} horas" else if (min % 60 == 0) "$h horas" else "$h horas y ${min % 60} minutos"
}

/** Una diapositiva: sus colores, la imagen de fondo (una o un mosaico de carátulas) y lo que lleva */
private class Slide(
    val c1: Color, val c2: Color, val c3: Color = Color(0xFF0B0B12),
    val images: List<String> = emptyList(), val last: Boolean = false,
    val content: @Composable ColumnScope.() -> Unit
)

@Composable
fun WrappedScreen(id: String, user: String?, nav: Nav) {
    val repo = LocalContext.current.repo
    var data by remember { mutableStateOf<CineServer.Wrapped?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(id, user) {
        error = attempt { data = repo.loadWrapped(id, user) }
        if (error == null && user == null) repo.wrappedSeen(id)
    }
    Box(Modifier.fillMaxSize().background(Color(0xFF050509))) {
        val d = data
        when {
            error != null -> Column(Modifier.align(Alignment.Center).padding(32.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(error!!, style = MaterialTheme.typography.bodyLarge, color = CL.text2)
                TextAction("Volver", CL.accentText) { nav.back() }
            }
            d == null -> Text("Preparando tu resumen…", Modifier.align(Alignment.Center), style = MaterialTheme.typography.bodyLarge, color = CL.text3)
            else -> StoryPlayer(d, user, onClose = { nav.back() })
        }
    }
}

@Composable
private fun StoryPlayer(d: CineServer.Wrapped, preview: String?, onClose: () -> Unit) {
    val slides = remember(d) { slidesOf(d) }
    var i by rememberSaveable { mutableIntStateOf(0) }
    var paused by remember { mutableStateOf(false) }
    var progress by remember { mutableFloatStateOf(0f) }
    fun go(n: Int) { if (n > slides.lastIndex) onClose() else i = n.coerceAtLeast(0) }
    // la barra de la diapositiva avanza sola (salvo en pausa); la última se queda quieta para compartir
    LaunchedEffect(i) {
        progress = 0f
        if (slides[i].last) { progress = 1f; return@LaunchedEffect }
        var last = withFrameNanos { it }
        while (progress < 1f) {
            val now = withFrameNanos { it }
            if (!paused) progress = (progress + (now - last) / 1e6f / SLIDE_MS).coerceAtMost(1f)
            last = now
        }
        go(i + 1)
    }
    val s = slides[i.coerceIn(0, slides.lastIndex)]
    Box(
        Modifier.fillMaxSize()
            .pointerInput(Unit) {
                detectTapGestures(
                    onPress = { paused = true; tryAwaitRelease(); paused = false },
                    // mantener pulsado sólo pausa; un toque a la izquierda vuelve y a la derecha avanza
                    onLongPress = {},
                    onTap = { o -> if (o.x < size.width * 0.3f) go(i - 1) else go(i + 1) }
                )
            }
    ) {
        key(i) { SlideView(s) }
        // las barras de arriba y cerrar
        Column(Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.statusBars).padding(horizontal = 10.dp, vertical = 8.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                slides.indices.forEach { k ->
                    Box(Modifier.weight(1f).height(3.dp).clip(RoundedCornerShape(2.dp)).background(Color(0x47FFFFFF))) {
                        val f = if (k < i) 1f else if (k == i) progress else 0f
                        Box(Modifier.fillMaxHeight().fillMaxWidth(f).background(Color.White))
                    }
                }
            }
            Row(Modifier.fillMaxWidth().padding(top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                if (preview != null) Text(
                    "Vista previa · $preview", Modifier.background(Color(0x73000000), RoundedCornerShape(50)).padding(horizontal = 9.dp, vertical = 4.dp),
                    style = MaterialTheme.typography.labelMedium, color = Color.White
                )
                Spacer(Modifier.weight(1f))
                Box(Modifier.size(40.dp).clip(CircleShape).background(Color(0x40000000)).tapFade(onClick = onClose), contentAlignment = Alignment.Center) {
                    Icon(Icons.Rounded.Close, "Cerrar", tint = Color.White)
                }
            }
        }
    }
}

@Composable
private fun SlideView(s: Slide) {
    Box(
        Modifier.fillMaxSize().drawBehind {
            drawRect(s.c3)
            drawRect(Brush.radialGradient(listOf(s.c1, Color.Transparent), center = Offset(size.width * .1f, 0f), radius = size.maxDimension * .75f))
            drawRect(Brush.radialGradient(listOf(s.c2, Color.Transparent), center = Offset(size.width, size.height), radius = size.maxDimension * .75f))
        }
    ) {
        if (s.images.size > 1) Mosaic(s.images, if (s.last) .1f else .22f)
        else if (s.images.size == 1) Backdrop(s.images[0], s.c3)
        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(.55f to Color.Transparent, 1f to Color(0x73000000))))
        Column(
            Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.navigationBars).padding(start = 28.dp, end = 28.dp, top = 90.dp, bottom = 40.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterVertically), content = s.content
        )
    }
}

@Composable
private fun BoxScope.Backdrop(url: String, fade: Color) {
    val a = remember { Animatable(1.12f) }
    LaunchedEffect(Unit) { a.animateTo(1f, tween(9000, easing = EaseOut)) }
    Box(Modifier.fillMaxWidth().fillMaxHeight(.7f)) {
        AsyncImage(url, null, Modifier.fillMaxSize().graphicsLayer { scaleX = a.value; scaleY = a.value; alpha = .3f }, contentScale = ContentScale.Crop)
        // se funde con el fondo hacia abajo (como la máscara de la web)
        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(.25f to Color.Transparent, 1f to fade)))
    }
}

/** Las carátulas de fondo, giradas y moviéndose despacio */
@Composable
private fun BoxScope.Mosaic(posters: List<String>, alpha: Float) {
    val t = rememberInfiniteTransition(label = "mosaic")
    val y by t.animateFloat(0f, -0.12f, infiniteRepeatable(tween(30000, easing = LinearEasing), RepeatMode.Reverse), label = "y")
    val all = (posters + posters + posters).take(30)
    Column(
        Modifier.matchParentSizeScaled().graphicsLayer { rotationZ = -12f; this.alpha = alpha; translationY = size.height * y },
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        all.chunked(5).forEach { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                row.forEach { p -> AsyncImage(p, null, Modifier.weight(1f).aspectRatio(2f / 3f).clip(RoundedCornerShape(8.dp)), contentScale = ContentScale.Crop) }
            }
        }
    }
}
private fun Modifier.matchParentSizeScaled() = this.fillMaxSize().graphicsLayer { scaleX = 1.5f; scaleY = 1.5f }

// ---------------------------------------------------------------- piezas de las diapositivas

/** Entra desde abajo con fundido, escalonado (step en décimas de segundo) */
@Composable
private fun Modifier.enter(step: Float): Modifier {
    val a = remember { Animatable(0f) }
    LaunchedEffect(Unit) { delay((step * 100).toLong()); a.animateTo(1f, tween(700, easing = EaseOut)) }
    return this.graphicsLayer { alpha = a.value; translationY = (1 - a.value) * 22.dp.toPx() }
}

@Composable private fun Kicker(text: String, step: Float = 1f) = Text(
    text.uppercase(), Modifier.enter(step), color = Color.White.copy(alpha = .82f), fontSize = 14.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 2.sp
)
@Composable private fun Huge(text: String, step: Float, size: TextUnit = 54.sp, brush: Brush? = null) = Text(
    text, Modifier.enter(step), fontSize = size, lineHeight = size * 1.02f, fontWeight = FontWeight.ExtraBold,
    style = if (brush != null) MaterialTheme.typography.displayLarge.copy(brush = brush) else MaterialTheme.typography.displayLarge, color = if (brush != null) Color.Unspecified else Color.White
)
@Composable private fun TitleText(text: String, step: Float) = Text(text, Modifier.enter(step), color = Color.White, fontSize = 30.sp, lineHeight = 33.sp, fontWeight = FontWeight.ExtraBold)
@Composable private fun Sub(text: String, step: Float) = Text(text, Modifier.enter(step), color = Color.White.copy(alpha = .92f), fontSize = 18.sp, lineHeight = 24.sp)
@Composable private fun Lead(text: String, step: Float) = Text(text, Modifier.padding(top = 10.dp).enter(step), color = Color.White.copy(alpha = .85f), fontSize = 17.sp, lineHeight = 24.sp)

/** Un número grande que cuenta hasta su valor */
@Composable
private fun CountUp(to: Int, step: Float, size: TextUnit = 96.sp) {
    val a = remember { Animatable(0f) }
    LaunchedEffect(Unit) { delay(300); a.animateTo(1f, tween(1400, easing = CubicBezierEasing(.33f, 1f, .68f, 1f))) }
    Text(wrNum((to * a.value).roundToInt()), Modifier.enter(step), color = Color.White, fontSize = size, lineHeight = size, fontWeight = FontWeight.ExtraBold)
}

@Composable
private fun Poster(url: String?, title: String, width: Dp, radius: Dp = 6.dp) =
    Box(Modifier.width(width).aspectRatio(2f / 3f).clip(RoundedCornerShape(radius))) { Artwork(url, title, null, Modifier.fillMaxSize(), placeholderSize = 9) }

@Composable
private fun Rank(list: List<CineServer.WCard>, sub: (CineServer.WCard) -> String) {
    Column(Modifier.padding(top = 6.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        list.forEachIndexed { k, m ->
            Row(Modifier.enter(3f + k * 2), verticalAlignment = Alignment.CenterVertically) {
                Text("${k + 1}", Modifier.width(26.dp), color = Color.White, fontSize = 24.sp, fontWeight = FontWeight.ExtraBold)
                Poster(m.poster, m.title, 44.dp)
                Column(Modifier.padding(start = 14.dp)) {
                    Text(m.title, color = Color.White, fontSize = 17.sp, fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    sub(m).takeIf { it.isNotEmpty() }?.let { Text(it, color = Color.White.copy(alpha = .75f), fontSize = 13.sp) }
                }
            }
        }
    }
}

/** Barra horizontal con su porcentaje (géneros, dónde ves) */
@Composable
private fun Bars(rows: List<Pair<String, Int>>, step: Float) {
    Column(Modifier.padding(top = 14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        rows.forEachIndexed { k, (name, pct) ->
            val a = remember { Animatable(0f) }
            LaunchedEffect(Unit) { delay(((step + k) * 100).toLong()); a.animateTo(1f, tween(1000, easing = EaseOut)) }
            Column(Modifier.enter(step + k)) {
                Row {
                    Text(name, Modifier.weight(1f), color = Color.White, fontSize = 15.sp)
                    Text("$pct%", color = Color.White.copy(alpha = .8f), fontSize = 15.sp)
                }
                Box(Modifier.padding(top = 4.dp).fillMaxWidth().height(10.dp).clip(RoundedCornerShape(6.dp)).background(Color(0x26FFFFFF))) {
                    Box(Modifier.fillMaxHeight().fillMaxWidth(pct.coerceIn(4, 100) / 100f * a.value).clip(RoundedCornerShape(6.dp)).background(Color.White))
                }
            }
        }
    }
}

/** Columnas que crecen (meses, décadas); on: la que va resaltada */
@Composable
private fun Columns(values: List<Pair<String, Int>>, on: Int, step: Float) {
    val max = values.maxOfOrNull { it.second }?.coerceAtLeast(1) ?: 1
    Row(Modifier.fillMaxWidth().height(220.dp).padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.Bottom) {
        values.forEachIndexed { k, (label, v) ->
            val a = remember { Animatable(0f) }
            LaunchedEffect(Unit) { delay(((step + k * .5f) * 100).toLong()); a.animateTo(1f, tween(900, easing = EaseOut)) }
            Column(Modifier.weight(1f).fillMaxHeight(), verticalArrangement = Arrangement.Bottom, horizontalAlignment = Alignment.CenterHorizontally) {
                Box(
                    Modifier.fillMaxWidth().fillMaxHeight((v.toFloat() / max).coerceAtLeast(.03f) * .85f * a.value)
                        .clip(RoundedCornerShape(topStart = 5.dp, topEnd = 5.dp, bottomStart = 2.dp, bottomEnd = 2.dp))
                        .background(if (k == on) Color.White else Color(0x59FFFFFF))
                )
                Text(label, Modifier.padding(top = 5.dp), color = Color.White.copy(alpha = .75f), fontSize = 10.sp, maxLines = 1)
            }
        }
    }
}

@Composable
private fun Face(p: CineServer.WPerson, step: Float) {
    Box(
        Modifier.enter(step).size(150.dp).clip(CircleShape).background(Color(0x24FFFFFF)).border(6.dp, Color(0x1FFFFFFF), CircleShape),
        contentAlignment = Alignment.Center
    ) {
        Text(p.name.split(" ").mapNotNull { it.firstOrNull()?.toString() }.take(2).joinToString(""), color = Color.White, fontSize = 48.sp, fontWeight = FontWeight.ExtraBold)
        if (p.photo != null) AsyncImage(p.photo, p.name, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
    }
}

// ---------------------------------------------------------------- las diapositivas

private fun slidesOf(d: CineServer.Wrapped): List<Slide> = buildList {
    val t = d.totals
    val s = d.season
    val end = wrPrevDay(s.end)
    val sameYear = s.start.take(4) == end.take(4)

    add(Slide(Color(0xFF7C3AED), Color(0xFFEC4899), images = d.posters) {
        Kicker("CineLocal")
        Huge(s.name, 3f)
        Sub("Del ${wrDay(s.start, !sameYear)} al ${wrDay(end, true)}", 6f)
        Lead("Esto es lo que has visto.", 9f)
    })
    add(Slide(Color(0xFFF97316), Color(0xFFDB2777), Color(0xFF1C0A12)) {
        Kicker("Has pasado")
        CountUp(t.minutes, 3f)
        Sub("minutos viendo películas y series", 4f)
        val titanic = t.minutes / 195
        Lead("Son ${wrHours(t.minutes)}." + if (titanic >= 2) " Te habría dado para ver «Titanic» $titanic veces." else "", 8f)
    })
    val grid = listOf(t.movies to if (t.movies == 1) "película" else "películas", t.episodes to if (t.episodes == 1) "episodio" else "episodios",
        t.series to if (t.series == 1) "serie" else "series", t.days to if (t.days == 1) "día con algo" else "días con algo").filter { it.first > 0 }
    add(Slide(Color(0xFF0EA5E9), Color(0xFF7C3AED), Color(0xFF0A0F1F)) {
        Kicker("En números")
        grid.chunked(2).forEachIndexed { r, row ->
            Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                row.forEachIndexed { c, (n, label) ->
                    Column(Modifier.weight(1f).enter(3f + (r * 2 + c) * 2).clip(RoundedCornerShape(16.dp)).background(Color(0x1AFFFFFF)).padding(16.dp)) {
                        CountUp(n, 0f, 42.sp)
                        Text(label, color = Color.White.copy(alpha = .85f), fontSize = 14.sp)
                    }
                }
                if (row.size == 1) Spacer(Modifier.weight(1f))
            }
        }
        if (t.movieViews > t.movies) Lead("Contando las que repetiste, ${t.movieViews} sesiones de cine.", 12f)
    })
    d.first?.let { f ->
        add(Slide(Color(0xFF10B981), Color(0xFF0E7490), Color(0xFF04140F), listOfNotNull(f.poster)) {
            Kicker("Todo empezó con")
            Box(Modifier.enter(3f)) { Poster(f.poster, f.title, 200.dp, 12.dp) }
            TitleText(f.title, 5f)
            val date = java.text.SimpleDateFormat("d 'de' MMMM", java.util.Locale.forLanguageTag("es-ES")).format(java.util.Date(f.at))
            Sub((if (f.season != null) "T${f.season}:E${f.episode} · " else "") + date, 7f)
        })
    }
    if (d.topMovies.isNotEmpty()) add(Slide(Color(0xFFB91C1C), Color(0xFF7C2D12), Color(0xFF120606), listOfNotNull(d.topMovies[0].backdrop)) {
        Kicker("Tus películas")
        Rank(d.topMovies) { m -> listOfNotNull(m.year?.toString(), if (m.views > 1) "${m.views} veces" else null).joinToString(" · ") }
    })
    d.rewatch?.let { r ->
        add(Slide(Color(0xFFEAB308), Color(0xFFC2410C), Color(0xFF140D02), listOfNotNull(r.backdrop)) {
            Kicker("La que más has repetido")
            Box(Modifier.enter(3f)) { Poster(r.poster, r.title, 200.dp, 12.dp) }
            TitleText(r.title, 5f)
            Sub("${r.views} veces. Lo bueno, si se repite, dos veces bueno.", 7f)
        })
    }
    if (d.topSeries.isNotEmpty()) add(Slide(Color(0xFF4F46E5), Color(0xFF0891B2), Color(0xFF070A1C), listOfNotNull(d.topSeries[0].backdrop)) {
        Kicker("Tus series")
        Rank(d.topSeries) { m -> (if (m.episodes > 0) "${m.episodes} ${if (m.episodes == 1) "episodio" else "episodios"} · " else "") + wrHours(m.minutes) }
    })
    d.binge?.let { b ->
        add(Slide(Color(0xFFE11D48), Color(0xFF9333EA), Color(0xFF12040C), listOfNotNull(b.backdrop)) {
            Kicker("Tu mayor maratón")
            CountUp(b.episodes, 3f)
            Sub("episodios de ${b.title}", 4f)
            Lead("En un solo día: el ${wrDay(b.day)}. «Sólo uno más».", 7f)
        })
    }
    if (d.genres.isNotEmpty()) add(Slide(Color(0xFF22C55E), Color(0xFFCA8A04), Color(0xFF07120A)) {
        Kicker("Lo que más te ha tirado")
        Huge(d.genres[0].name, 3f, 44.sp)
        Bars(d.genres.map { it.name to it.share }, 5f)
    })
    fun people(list: List<CineServer.WPerson>, label: String, one: String, c1: Color, c2: Color, c3: Color) {
        val p = list.firstOrNull() ?: return
        add(Slide(c1, c2, c3) {
            Kicker(label)
            Face(p, 3f)
            TitleText(p.name, 5f)
            Sub("${p.count} $one", 6f)
            Row(Modifier.padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                p.titles.take(5).forEachIndexed { k, x -> Box(Modifier.enter(7f + k)) { Poster(x.poster, x.title, 52.dp) } }
            }
            if (list.size > 1) Lead("Y después: " + list.drop(1).take(3).joinToString(", ") { it.name }, 10f)
        })
    }
    people(d.directors, "Tu director del año", "películas suyas", Color(0xFFA16207), Color(0xFF78350F), Color(0xFF110B03))
    people(d.actors, "La cara que más has visto", "títulos en los que sale", Color(0xFFDB2777), Color(0xFFF59E0B), Color(0xFF14050C))
    if (d.months.size > 1 || d.topHour != null) add(Slide(Color(0xFF1D4ED8), Color(0xFF312E81), Color(0xFF040716)) {
        Kicker("Cuándo ves")
        val top = d.months.maxByOrNull { it.minutes }
        top?.let { TitleText("Tu mes: ${it.name}", 3f) }
        Columns(d.months.map { it.name.take(3).replaceFirstChar(Char::uppercase) to it.minutes }, d.months.indexOf(top), 4f)
        d.topHour?.let { h ->
            val part = when { h < 6 -> "de madrugada"; h < 14 -> "por la mañana"; h < 21 -> "por la tarde"; else -> "por la noche" }
            Lead("Sobre todo $part, hacia las $h:00" + (d.topWeekday?.let { ", y los ${WEEKDAYS[it]}" } ?: "") + ".", 10f)
        }
    })
    val st = d.streak?.takeIf { it.days >= 2 }
    if (st != null || d.biggestDay != null) add(Slide(Color(0xFFF43F5E), Color(0xFFFB923C), Color(0xFF160608)) {
        Kicker("Días de sofá")
        if (st != null) {
            CountUp(st.days, 3f)
            Sub("días seguidos viendo algo, del ${wrDay(st.from)} al ${wrDay(st.to)}", 4f)
        }
        d.biggestDay?.let { Lead("Tu día más intenso fue el ${wrDay(it.day)}: ${wrHours(it.minutes)} delante de la pantalla.", 7f) }
    })
    val old = d.oldest
    if (old != null && d.decades.isNotEmpty()) add(Slide(Color(0xFFA3A3A3), Color(0xFF854D0E), Color(0xFF0D0C0A)) {
        Kicker("Viaje en el tiempo")
        val max = d.decades.maxOf { it.count }
        Columns(d.decades.map { "${it.decade.toString().takeLast(2)}s" to it.count }, d.decades.indexOfFirst { it.count == max }, 3f)
        Lead("La más antigua: ${old.title} (${old.year}).", 8f)
    })
    if (d.clients.size > 1) add(Slide(Color(0xFF06B6D4), Color(0xFF22C55E), Color(0xFF031214)) {
        val total = d.clients.sumOf { it.minutes }.coerceAtLeast(1)
        Kicker("Dónde lo ves")
        Huge(d.clients[0].name, 3f, 44.sp)
        Bars(d.clients.map { it.name to (it.minutes * 100f / total).roundToInt() }, 5f)
    })
    add(Slide(Color(0xFFEC4899), Color(0xFF8B5CF6), Color(0xFF0D0616)) {
        Kicker("Este año has sido")
        Huge(d.persona.name, 4f, 56.sp, Brush.linearGradient(listOf(Color.White, Color(0xFFFBCFE8), Color(0xFFDDD6FE))))
        Lead(d.persona.text, 8f)
    })
    add(Slide(Color(0xFF6D28D9), Color(0xFFBE185D), images = d.posters, last = true) { Summary(d) })
}

@Composable
private fun ColumnScope.Summary(d: CineServer.Wrapped) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    Column(Modifier.enter(1f)) {
        Text("CINELOCAL", color = Color.White.copy(alpha = .75f), fontSize = 12.sp, letterSpacing = 2.sp)
        Text(d.season.name, color = Color.White, fontSize = 32.sp, fontWeight = FontWeight.ExtraBold)
        Text(d.user, color = Color.White.copy(alpha = .7f), fontSize = 14.sp)
    }
    Row(Modifier.enter(2f), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        d.posters.take(4).forEach { p -> Box(Modifier.weight(1f).aspectRatio(2f / 3f).clip(RoundedCornerShape(6.dp))) { AsyncImage(p, null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop) } }
    }
    Row(Modifier.enter(3f), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
        for ((label, list) in listOf("PELÍCULAS" to d.topMovies, "SERIES" to d.topSeries)) Column(Modifier.weight(1f)) {
            if (list.isEmpty()) return@Column
            Text(label, color = Color.White.copy(alpha = .7f), fontSize = 11.sp, letterSpacing = 1.sp)
            list.take(5).forEachIndexed { k, m -> Text("${k + 1}  ${m.title}", color = Color.White, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis) }
        }
    }
    Row(Modifier.enter(4f), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
        listOfNotNull("MINUTOS" to wrNum(d.totals.minutes), d.genres.firstOrNull()?.let { "GÉNERO" to it.name }, "HAS SIDO" to d.persona.name).forEach { (l, v) ->
            Column(Modifier.weight(1f)) {
                Text(l, color = Color.White.copy(alpha = .7f), fontSize = 11.sp, letterSpacing = 1.sp)
                Text(v, color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.ExtraBold, lineHeight = 21.sp)
            }
        }
    }
    AccentButton(if (busy) "Preparando…" else "Compartir imagen", Modifier.enter(5f).padding(top = 4.dp)) {
        if (busy) return@AccentButton
        busy = true
        scope.launch {
            runCatching { shareWrapped(ctx, d) }.onFailure { android.widget.Toast.makeText(ctx, "No se ha podido crear la imagen", android.widget.Toast.LENGTH_SHORT).show() }
            busy = false
        }
    }
}

// ---------------------------------------------------------------- la imagen para compartir (1080 × 1920, como la de la web)

private suspend fun shareWrapped(ctx: Context, d: CineServer.Wrapped) {
    val posters = d.posters.take(4).mapNotNull { url ->
        (ctx.imageLoader.execute(ImageRequest.Builder(ctx).data(url).allowHardware(false).build()) as? SuccessResult)?.drawable?.toBitmap()
    }
    val file = withContext(Dispatchers.Default) {
        val bmp = Bitmap.createBitmap(1080, 1920, Bitmap.Config.ARGB_8888)
        val c = android.graphics.Canvas(bmp)
        val bg = Paint().apply { shader = LinearGradient(0f, 0f, 1080f, 1920f, intArrayOf(0xFF2E1065.toInt(), 0xFF831843.toInt(), 0xFF0B0B12.toInt()), floatArrayOf(0f, .55f, 1f), Shader.TileMode.CLAMP) }
        c.drawRect(0f, 0f, 1080f, 1920f, bg)
        val bold = ResourcesCompat.getFont(ctx, R.font.selawik_bold)
        val regular = ResourcesCompat.getFont(ctx, R.font.selawik_regular)
        fun paint(size: Float, b: Boolean, alpha: Int = 255) = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = android.graphics.Color.WHITE; textSize = size; typeface = if (b) bold else regular; this.alpha = alpha }
        val pw = 220f; val ph = 330f; val gap = 24f
        val x0 = (1080f - (posters.size * pw + (posters.size - 1).coerceAtLeast(0) * gap)) / 2
        posters.forEachIndexed { k, b ->
            c.save()
            c.translate(x0 + k * (pw + gap) + pw / 2, 300f + ph / 2)
            c.rotate((k - (posters.size - 1) / 2f) * 3f)
            c.drawBitmap(b, null, android.graphics.RectF(-pw / 2, -ph / 2, pw / 2, ph / 2), Paint(Paint.FILTER_BITMAP_FLAG))
            c.restore()
        }
        c.drawText("CineLocal", 80f, 140f, paint(40f, false, 190))
        c.drawText(d.season.name, 80f, 230f, paint(84f, true))
        fun col(x: Float, label: String, list: List<CineServer.WCard>) {
            if (list.isEmpty()) return
            c.drawText(label, x, 800f, paint(34f, false, 180))
            list.take(5).forEachIndexed { k, m ->
                val y = 870f + k * 70f
                c.drawText("${k + 1}", x, y, paint(40f, true))
                val p = paint(40f, false)
                var s = m.title
                while (p.measureText(s) > 380f && s.length > 3) s = s.dropLast(2)
                c.drawText(if (s == m.title) s else s.trimEnd() + "…", x + 48f, y, p)
            }
        }
        col(80f, "Películas", d.topMovies)
        col(560f, "Series", d.topSeries)
        fun stat(x: Float, y: Float, label: String, value: String) {
            c.drawText(label, x, y, paint(34f, false, 180))
            c.drawText(value, x, y + 76f, paint(64f, true))
        }
        stat(80f, 1300f, "Minutos", wrNum(d.totals.minutes))
        d.genres.firstOrNull()?.let { stat(560f, 1300f, "Género", it.name) }
        stat(80f, 1500f, "Has sido", d.persona.name)
        c.drawText("${d.totals.movies} películas · ${d.totals.episodes} episodios · ${d.totals.days} días", 80f, 1760f, paint(32f, false, 150))
        val dir = File(ctx.cacheDir, "share").apply { mkdirs() }
        File(dir, "wrapped.png").also { f -> f.outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) } }
    }
    val uri = FileProvider.getUriForFile(ctx, ctx.packageName + ".share", file)
    val send = Intent(Intent.ACTION_SEND).setType("image/png").putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    ctx.startActivity(Intent.createChooser(send, d.season.name).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
}

// ---------------------------------------------------------------- la tarjeta de Inicio y el aviso

/** En Inicio, durante dos meses desde que sale (o hasta abrirlo, si es más tarde) */
@Composable
fun WrappedBanner(nav: Nav) {
    val repo = LocalContext.current.repo
    val w by repo.wrapped.collectAsStateWithLifecycle()
    val info = w ?: return
    if (info.seen && System.currentTimeMillis() - (info.publishedAt ?: 0) > 60L * 86_400_000) return
    Row(
        Modifier.padding(horizontal = 16.dp, vertical = 8.dp).fillMaxWidth().clip(RoundedCornerShape(16.dp))
            .drawBehind {
                drawRect(Color(0xFF14101F))
                drawRect(Brush.radialGradient(listOf(Color(0xFF7C3AED), Color.Transparent), center = Offset.Zero, radius = size.maxDimension * .8f))
                drawRect(Brush.radialGradient(listOf(Color(0xFFDB2777), Color.Transparent), center = Offset(size.width, size.height), radius = size.maxDimension * .8f))
            }
            .tapFade { nav.wrapped(info.id) }.padding(18.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Rings(58.dp)
        Column(Modifier.weight(1f).padding(start = 16.dp)) {
            Text(if (info.seen) "TU RESUMEN" else "¡YA ESTÁ AQUÍ!", color = Color.White.copy(alpha = .8f), fontSize = 11.sp, letterSpacing = 1.5.sp)
            Text(info.name, color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.ExtraBold)
            Text("Todo lo que has visto en CineLocal en la temporada.", color = Color.White.copy(alpha = .8f), style = MaterialTheme.typography.bodySmall)
        }
    }
}

/** Los anillos del Wrapped (como en la web) */
@Composable
private fun Rings(size: Dp) {
    val t = rememberInfiniteTransition(label = "rings")
    val s by t.animateFloat(1f, 1.08f, infiniteRepeatable(tween(1500), RepeatMode.Reverse), label = "s")
    Box(Modifier.size(size).graphicsLayer { scaleX = s; scaleY = s }, contentAlignment = Alignment.Center) {
        Box(Modifier.fillMaxSize().border(size / 12, Color.White.copy(alpha = .9f), CircleShape))
        Box(Modifier.size(size * .62f).border(size / 12, Color.White.copy(alpha = .55f), CircleShape))
        Box(Modifier.size(size * .26f).background(Color.White, CircleShape))
    }
}

/** La primera vez que se abre la app tras publicarse: el aviso. Devuelve si lo está enseñando */
@Composable
fun WrappedNews(nav: Nav): Boolean {
    val repo = LocalContext.current.repo
    val w by repo.wrapped.collectAsStateWithLifecycle()
    var closed by rememberSaveable { mutableStateOf<String?>(null) }
    val info = w ?: return false
    if (info.seen || closed == info.id) return false
    Dialog(onDismissRequest = { closed = info.id }, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Column(
            Modifier.padding(20.dp).fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(CL.bg2)
                .drawBehind { drawRect(Brush.radialGradient(listOf(Color(0x8C7C3AED), Color.Transparent), center = Offset(size.width / 2, 0f), radius = size.width * .8f)) }
                .padding(top = 30.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Rings(96.dp)
            Text("CINELOCAL", Modifier.padding(top = 16.dp), color = CL.text2, fontSize = 12.sp, letterSpacing = 2.sp)
            Text(info.name, color = CL.text, fontSize = 28.sp, fontWeight = FontWeight.ExtraBold)
            Text(
                "Ya está tu resumen de la temporada: lo que más has visto, tus géneros, tus maratones y qué clase de espectador has sido.",
                Modifier.padding(horizontal = 24.dp, vertical = 10.dp), style = MaterialTheme.typography.bodyMedium, color = CL.text2,
                textAlign = androidx.compose.ui.text.style.TextAlign.Center
            )
            Row(Modifier.fillMaxWidth().padding(start = 8.dp, end = 12.dp, bottom = 12.dp)) {
                Spacer(Modifier.weight(1f))
                TextAction("Luego") { closed = info.id }
                TextAction("Verlo ahora", CL.accentText) { closed = info.id; nav.wrapped(info.id) }
            }
        }
    }
    return true
}
