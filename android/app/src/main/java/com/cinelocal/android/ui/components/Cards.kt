package com.cinelocal.android.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.border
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
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.zIndex
import coil.compose.AsyncImage
import coil.compose.AsyncImagePainter
import coil.request.ImageRequest
import com.cinelocal.android.core.LbEntry
import com.cinelocal.android.core.Letterboxd
import com.cinelocal.android.core.ListEntry
import com.cinelocal.android.core.Lists
import com.cinelocal.android.core.Title
import com.cinelocal.android.ui.theme.BrandGradient
import com.cinelocal.android.ui.theme.BrandGradientH
import com.cinelocal.android.ui.theme.CL
import com.cinelocal.android.ui.theme.Display
import com.cinelocal.android.ui.theme.TNUM
import com.cinelocal.android.ui.theme.TextFont

val cardShape = RoundedCornerShape(8.dp)

fun hue(s: String): Float {
    var h = 0L
    for (c in s) h = (h * 31 + c.code) and 0xFFFFFFFFL
    return (h % 360).toFloat()
}

private val INKS = CL.inks

/** Portada provisional tipo cartel, para lo que aún no tiene imagen */
@Composable
fun Placeholder(title: String, sub: String?, modifier: Modifier = Modifier, titleSize: Int = 20) {
    Box(modifier.background(INKS[hue(title).toInt() % INKS.size]).padding(10.dp), contentAlignment = Alignment.BottomStart) {
        Column {
            Box(Modifier.padding(bottom = 8.dp).width(18.dp).height(1.dp).background(CL.lineStrong))
            Text(
                title.uppercase(), color = CL.text, maxLines = 4, overflow = TextOverflow.Ellipsis,
                style = TextStyle(fontFamily = Display, fontWeight = FontWeight.Bold, fontSize = titleSize.sp, lineHeight = (titleSize + 1).sp)
            )
            if (!sub.isNullOrEmpty()) Text(sub.uppercase(), Modifier.padding(top = 4.dp), style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 0.6.sp), color = CL.text3, maxLines = 2)
        }
    }
}

/** Imagen remota con fundido de 220 ms, esqueleto mientras carga y cartel provisional si falla */
@Composable
fun Artwork(
    url: String?, title: String, sub: String?, modifier: Modifier = Modifier,
    colorFilter: ColorFilter? = null, alpha: Float = 1f, placeholderSize: Int = 20
) {
    if (url == null) {
        Placeholder(title, sub, modifier, placeholderSize)
        return
    }
    val ctx = LocalContext.current
    var state by remember(url) { mutableStateOf<AsyncImagePainter.State>(AsyncImagePainter.State.Empty) }
    Box(modifier) {
        when (state) {
            is AsyncImagePainter.State.Error -> Placeholder(title, sub, Modifier.fillMaxSize(), placeholderSize)
            is AsyncImagePainter.State.Success -> {}
            else -> Box(Modifier.fillMaxSize().skeleton())
        }
        AsyncImage(
            model = remember(url) { ImageRequest.Builder(ctx).data(url).crossfade(220).build() },
            contentDescription = null,
            contentScale = ContentScale.Crop,
            colorFilter = colorFilter,
            alpha = alpha,
            onState = { state = it },
            modifier = Modifier.fillMaxSize()
        )
    }
}

/** Barra de progreso de 3 dp con el degradado de la marca (.progress del escritorio) */
@Composable
fun ProgressBar(fraction: Float, modifier: Modifier = Modifier) {
    Box(modifier.height(3.dp).background(Color(0x33FFFFFF))) {
        Box(Modifier.fillMaxWidth(fraction).height(3.dp).background(BrandGradientH))
    }
}

/** Los tres puntos del logotipo de Letterboxd */
@Composable
fun LbDots(size: Dp = 6.dp, gap: Dp = 2.dp, modifier: Modifier = Modifier) {
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(gap), verticalAlignment = Alignment.CenterVertically) {
        for (c in listOf(CL.lbOrange, CL.lbGreen, CL.lbBlue)) Box(Modifier.size(size).clip(CircleShape).background(c))
    }
}

private fun hasLb(lb: LbEntry?) = lb != null && (lb.film.rating != null || lb.film.liked)

private val lbVeil = Brush.verticalGradient(0.55f to Color.Transparent, 0.8f to CL.veil(0.65f), 1f to CL.veil(0.95f))

/** Insignia de "vista": círculo oscuro con ✓, nada de verde */
@Composable
private fun WatchedBadge(modifier: Modifier) {
    Box(modifier.size(20.dp).clip(CircleShape).background(CL.veil(0.72f)), contentAlignment = Alignment.Center) {
        Icon(Icons.Rounded.Check, null, Modifier.size(14.dp), tint = Color(0xFF22C55E))
    }
}

/** «Nuevo» (con el degradado) y las etiquetas propias (VOSE, 4K…), arriba a la izquierda, como el .tag de la web */
@Composable
fun PosterTags(new: Boolean, tags: List<String>, modifier: Modifier = Modifier) {
    if (!new && tags.isEmpty()) return
    @OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
    androidx.compose.foundation.layout.FlowRow(modifier, horizontalArrangement = Arrangement.spacedBy(4.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        val st = TextStyle(fontFamily = TextFont, fontWeight = FontWeight.ExtraBold, fontSize = 9.sp, letterSpacing = 0.7.sp)
        if (new) Text("NUEVO", Modifier.background(BrandGradient, RoundedCornerShape(4.dp)).padding(horizontal = 6.dp, vertical = 2.dp), style = st, color = Color.White, maxLines = 1, softWrap = false)
        tags.take(2).forEach {
            Text(
                it.uppercase(), Modifier.background(CL.veil(.78f), RoundedCornerShape(4.dp)).border(1.dp, Color(0x38FFFFFF), RoundedCornerShape(4.dp))
                    .padding(horizontal = 6.dp, vertical = 2.dp), style = st, color = Color.White, maxLines = 1, softWrap = false
            )
        }
    }
}

fun isNew(t: Title) = System.currentTimeMillis() - t.item.added < 86_400_000L

/** De qué tarjeta se pide el menú al mantenerla pulsada (ui/screens/CardMenu.kt) */
sealed interface CardTarget {
    /** image: la que enseña la tarjeta, si no es la carátula */
    data class Owned(val title: Title, val image: String? = null, val fromContinue: Boolean = false, val note: CardNote? = null) : CardTarget
    /** entry: para guardarla en listas (sin ella no se puede) · onTags: sus etiquetas en una colección (administradores) */
    data class Missing(val lb: LbEntry, val entry: ListEntry?, val onOpen: () -> Unit, val onTags: (() -> Unit)? = null, val note: CardNote? = null) : CardTarget
}
/** En una lista que se puede cambiar: la nota del título (null: no tiene) y cómo cambiarla */
data class CardNote(val text: String?, val edit: () -> Unit)
val LocalCardMenu = staticCompositionLocalOf<(CardTarget) -> Unit> { {} }

/** Tarjeta vertical (póster) con el título y el año debajo ([caption]), como las del mockup */
@Composable
fun PosterCard(t: Title, watched: Boolean, progress: Float, width: Dp?, lb: LbEntry? = null, caption: Boolean = true, sub: String? = null, menu: Boolean = true, onClick: () -> Unit) {
    val w = if (width != null) Modifier.width(width) else Modifier.fillMaxWidth()
    val openMenu = LocalCardMenu.current
    val desc = listOfNotNull(t.name, t.year?.toString(), if (watched) "vista" else null).joinToString(", ")
    Column(w.tapScale(0.96f, onLong = if (menu) ({ openMenu(CardTarget.Owned(t)) }) else null, onClick = onClick).semantics(mergeDescendants = true) { contentDescription = desc }) {
        Box(Modifier.fillMaxWidth().aspectRatio(2f / 3f).clip(cardShape).posterHairline()) {
            Artwork(t.meta?.poster, t.name, listOfNotNull(t.year?.toString(), if (t.isMovie) "Película" else "Serie").joinToString(" · "), Modifier.fillMaxSize())
            if (hasLb(lb)) Box(Modifier.fillMaxSize().background(lbVeil))
            if (watched) WatchedBadge(Modifier.align(Alignment.TopEnd).padding(6.dp))
            Column(Modifier.align(Alignment.TopStart).padding(6.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                PosterTags(isNew(t) && !watched, t.item.tags)
                PosterDownloadBadge(t)
            }
            LbBadge(lb, Modifier.align(Alignment.BottomStart).padding(start = 6.dp, bottom = if (progress > 0f) 11.dp else 6.dp))
            if (progress > 0f) ProgressBar(progress, Modifier.align(Alignment.BottomStart).fillMaxWidth())
        }
        if (caption) {
            Text(t.name, Modifier.padding(top = 7.dp), style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.sp, fontWeight = FontWeight.SemiBold), color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
            (sub ?: if (t.isMovie) t.year?.toString() else t.item.seasons.size.let { if (it == 1) "1 temporada" else "$it temporadas" }.takeIf { t.item.seasons.isNotEmpty() })?.let { Text(it, Modifier.padding(top = 1.dp), style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.sp), color = Color(0xFF8A8A9C), maxLines = 1) }
        }
    }
}

/** Tu nota de Letterboxd en estrellas verdes y el ♥ si te gustó (sin caja: la lectura la da el velo del póster) */
@Composable
fun LbBadge(lb: LbEntry?, modifier: Modifier = Modifier) {
    val f = lb?.film ?: return
    if (f.rating == null && !f.liked) return
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        val st = TextStyle(fontFamily = TextFont, fontWeight = FontWeight.SemiBold, fontSize = 11.sp, letterSpacing = 0.5.sp)
        if (f.rating != null) Text(Letterboxd.stars(f.rating), color = CL.lbGreen, style = st)
        if (f.liked) Text((if (f.rating != null) " " else "") + "♥\uFE0E", color = CL.lbOrange, style = st)
    }
}

private val desaturate = ColorFilter.colorMatrix(ColorMatrix().apply { setToSaturation(0.15f) })

/** Lo que no está en la biblioteca: póster y título apagados (como la web), sin rótulo; «PEDIDA» si ya se pidió */
@Composable
fun MissingCard(
    e: LbEntry, width: Dp?, requested: Boolean = false, caption: Boolean = true,
    /** cómo se guarda en una lista: por defecto, como película (de una serie hay que darla) */
    entry: ListEntry? = Lists.entryOf(e),
    /** en una colección: «NO LA TIENES», sus etiquetas, lo de debajo («#2 · 2003») y cambiar las etiquetas (en el menú) */
    tags: List<String>? = null, sub: String? = null, onTags: (() -> Unit)? = null,
    /** «Próximamente»: la fecha en una etiqueta y la carátula en color (llegará) */
    soon: String? = null, soonCinema: Boolean = false,
    onClick: () -> Unit
) {
    val w = if (width != null) Modifier.width(width) else Modifier.fillMaxWidth()
    val title = e.localTitle ?: e.film.title
    val openMenu = LocalCardMenu.current
    Column(w.tapScale(0.96f, onLong = { openMenu(CardTarget.Missing(e, entry, onClick, onTags)) }, onClick = onClick).semantics(mergeDescendants = true) { contentDescription = "$title, " + if (requested) "pedida" else "no la tienes" }) {
        Box(Modifier.fillMaxWidth().aspectRatio(2f / 3f).clip(cardShape).posterHairline()) {
            if (soon != null) Artwork(e.poster, title, e.film.year?.toString(), Modifier.fillMaxSize())
            else Artwork(e.poster, title, e.film.year?.toString(), Modifier.fillMaxSize(), colorFilter = desaturate, alpha = 0.45f)
            // ámbar: llega a CineLocal; oscura con borde dorado: de momento sólo la fecha de cines
            if (soon != null) Text(
                soon.uppercase(),
                Modifier.align(Alignment.TopStart).padding(6.dp)
                    .then(if (soonCinema) Modifier.background(CL.veil(.88f), RoundedCornerShape(4.dp)).border(1.dp, Color(0x73FBBF24), RoundedCornerShape(4.dp)) else Modifier.background(Color(0xFFF59E0B), RoundedCornerShape(4.dp)))
                    .padding(horizontal = 6.dp, vertical = 2.dp),
                style = TextStyle(fontFamily = TextFont, fontWeight = FontWeight.ExtraBold, fontSize = 10.sp, letterSpacing = 0.5.sp),
                color = if (soonCinema) Color(0xFFFBBF24) else Color(0xFF111111), maxLines = 1, softWrap = false
            )
            if (e.film.watchlist) LbDots(5.dp, 2.dp, Modifier.align(Alignment.TopStart).padding(7.dp))
            if (tags != null) @OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class) androidx.compose.foundation.layout.FlowRow(
                Modifier.align(Alignment.TopStart).padding(6.dp), horizontalArrangement = Arrangement.spacedBy(4.dp), verticalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                val st = TextStyle(fontFamily = TextFont, fontWeight = FontWeight.ExtraBold, fontSize = 9.sp, letterSpacing = 0.7.sp)
                Text("NO LA TIENES", Modifier.background(CL.veil(.85f), RoundedCornerShape(4.dp)).padding(horizontal = 6.dp, vertical = 2.dp), style = st, color = Color(0xFFD4D4DE), maxLines = 1, softWrap = false)
                tags.take(2).forEach {
                    Text(
                        it.uppercase(), Modifier.background(CL.veil(.78f), RoundedCornerShape(4.dp)).border(1.dp, Color(0x38FFFFFF), RoundedCornerShape(4.dp))
                            .padding(horizontal = 6.dp, vertical = 2.dp), style = st, color = Color.White, maxLines = 1, softWrap = false
                    )
                }
            }
            Column(Modifier.align(Alignment.BottomStart).fillMaxWidth()) {
                LbBadge(e, Modifier.padding(start = 6.dp, bottom = 5.dp))
                if (requested) Box(Modifier.fillMaxWidth().height(22.dp).background(CL.veil(0.9f)), contentAlignment = Alignment.Center) {
                    Text("PEDIDA", style = MaterialTheme.typography.labelSmall, color = CL.accentText)
                }
            }
        }
        if (caption) Column(Modifier.graphicsLayer { alpha = if (soon != null) 1f else .45f }) {
            Text(title, Modifier.padding(top = 7.dp), style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.sp, fontWeight = FontWeight.SemiBold), color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
            (sub ?: e.film.year?.toString())?.let { Text(it, Modifier.padding(top = 1.dp), style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.sp), color = Color(0xFF8A8A9C), maxLines = 1) }
        }
    }
}

/** Póster con número grande de contorno detrás (fila "Las 10 mejor valoradas") */
@Composable
fun RankedPosterCard(rank: Int, t: Title, watched: Boolean, progress: Float, lb: LbEntry?, onClick: () -> Unit) {
    val stroke = with(LocalDensity.current) { 2.dp.toPx() }
    Box(Modifier.width(168.dp)) {
        // el número queda un poco por debajo del póster (las cifras traen margen propio)
        Box(Modifier.align(Alignment.BottomStart).width(168.dp - 104.dp + 6.dp), contentAlignment = Alignment.BottomEnd) {
            Text(
                "$rank",
                style = MaterialTheme.typography.displaySmall.copy(drawStyle = Stroke(width = stroke)),
                color = CL.text3, maxLines = 1, softWrap = false
            )
        }
        Box(Modifier.align(Alignment.BottomEnd).zIndex(1f)) { PosterCard(t, watched, progress, 104.dp, lb, caption = false, onClick = onClick) }
    }
}

/**
 * Tarjeta horizontal de "Continuar viendo": 230 × 130, el título sobre la imagen y, debajo, el episodio y lo que queda.
 * onLong: manteniéndola pulsada sale el menú, con «Quitar de Continuar viendo»
 */
@Composable
fun WideCard(image: String?, title: String, caption: String, sub: String?, progress: Float, onLong: (() -> Unit)? = null, onClick: () -> Unit) {
    Column(Modifier.width(230.dp).tapScale(0.96f, onLong = onLong, onClick = onClick).semantics(mergeDescendants = true) {}) {
        Box(Modifier.fillMaxWidth().height(130.dp).clip(cardShape).posterHairline()) {
            Artwork(image, title, null, Modifier.fillMaxSize(), placeholderSize = 18)
            Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0.4f to Color.Transparent, 1f to CL.veil(0.85f))))
            Text(
                title, Modifier.align(Alignment.BottomStart).padding(start = 12.dp, end = 12.dp, bottom = 12.dp),
                style = MaterialTheme.typography.titleMedium.copy(fontSize = 15.sp, fontWeight = FontWeight.Bold), color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis
            )
            ProgressBar(progress, Modifier.align(Alignment.BottomStart).fillMaxWidth())
        }
        Text(caption, Modifier.padding(top = 7.dp), style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.sp, fontWeight = FontWeight.SemiBold), color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (!sub.isNullOrEmpty()) Text(sub, Modifier.padding(top = 2.dp), style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.sp, fontFeatureSettings = TNUM), color = Color(0xFF8A8A9C), maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/** ▶ dentro de un círculo con contorno */
@Composable
fun PlayRing(size: Dp, icon: Dp, modifier: Modifier = Modifier) {
    Box(
        modifier.size(size).clip(CircleShape).background(CL.veil(0.4f)).border(1.5.dp, CL.text.copy(alpha = .9f), CircleShape),
        contentAlignment = Alignment.Center
    ) { Icon(Icons.Rounded.PlayArrow, null, Modifier.size(icon), tint = CL.text) }
}

/** Cabecera de fila (18 sp, negrita) con «Ver todo ›» opcional, como el mockup */
@Composable
fun SectionHeader(title: String, onMore: (() -> Unit)? = null, first: Boolean = false) {
    Row(
        Modifier.fillMaxWidth().padding(start = 20.dp, end = 20.dp, top = if (first) 4.dp else 22.dp, bottom = 12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(title, style = MaterialTheme.typography.titleLarge.copy(fontSize = 18.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.2).sp), color = CL.text, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (onMore != null) Text(
            "Ver todo ›", Modifier.tapFade(onClick = onMore).padding(start = 12.dp, top = 6.dp, bottom = 6.dp),
            style = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp), color = CL.text2
        )
    }
}

/** Fila con título y carrusel horizontal */
fun LazyListScope.section(
    title: String, onMore: (() -> Unit)? = null, first: Boolean = false, gap: Dp = 10.dp,
    content: LazyListScope.() -> Unit
) {
    item(key = "h-$title") { SectionHeader(title, onMore, first) }
    item(key = "r-$title") {
        LazyRow(contentPadding = PaddingValues(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(gap), content = content)
    }
}
