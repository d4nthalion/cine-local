package com.cinelocal.android.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.cinelocal.android.R

/**
 * "Sala oscura" con la paleta del escritorio: negro frío, acento violeta y el degradado
 * violeta→rosa de la marca (el mismo --grad de styles.css) en logotipo, progreso y botones de acción.
 * El botón principal (Reproducir) es blanco, como el .btn-primary del escritorio.
 */
object CL {
    // capas (negro frío, el --bg/--bg-2/--bg-3 del escritorio; bg4 sigue la progresión)
    val bg = Color(0xFF08080C)
    val bg2 = Color(0xFF101018)
    val bg3 = Color(0xFF191924)
    val bg4 = Color(0xFF23232F)
    val scrim = Color(0xFF08080C)
    // líneas
    val line = Color(0x17FFFFFF)
    val lineStrong = Color(0x29FFFFFF)
    // texto
    val text = Color(0xFFF4F4F7)
    val text2 = Color(0xFFB4B4C3)
    val text3 = Color(0xFF7A7A8C)
    val text4 = Color(0xFF4E4E5E)
    // el acento: violeta plano para indicadores, foco, selección y relleno de controles
    val accent = Color(0xFFA855F7)
    val accentDim = Color(0x33A855F7)
    val onAccent = Color(0xFFFFFFFF)
    // violeta más claro para texto en acento (contraste AA también sobre bg4)
    val accentText = Color(0xFFC084FC)
    // segundo color de la marca
    val accent2 = Color(0xFFEC4899)
    // extremos del degradado de la marca (--grad: #8b5cf6 → #ec4899)
    val gradStart = Color(0xFF8B5CF6)
    val gradEnd = Color(0xFFEC4899)
    // versión más honda del degradado para rellenos con texto blanco encima (AA ≥ 4.5:1 en todo el recorrido)
    val gradStrongStart = Color(0xFF7C3AED)
    val gradStrongEnd = Color(0xFFDB2777)
    // botón principal: blanco con texto tinta (.btn-primary del escritorio)
    val paper = Color(0xFFFFFFFF)
    val paperPressed = Color(0xFFE4E4EA)
    val onPaper = Color(0xFF0A0A0F)
    // nota de TMDB (la estrella amarilla del .rating del escritorio)
    val star = Color(0xFFFDE047)
    // estados
    val error = Color(0xFFF87171)
    val ok = Color(0xFF22C55E)
    // velos sobre imágenes (el bg con alfa)
    fun veil(alpha: Float) = bg.copy(alpha = alpha)
    // tonos de los carteles de relleno (sin imagen): oscuros, fríos, con un punto de color
    val inks = listOf(Color(0xFF1C1A2B), Color(0xFF17202B), Color(0xFF261A28), Color(0xFF1A2224), Color(0xFF221C2E))
    // Letterboxd (colores de marca)
    val lbGreen = Color(0xFF00E054)
    val lbOrange = Color(0xFFFF8000)
    val lbBlue = Color(0xFF40BCF4)
}

/** El degradado de la marca, en diagonal como el linear-gradient(135deg) del escritorio */
val BrandGradient: Brush = Brush.linearGradient(listOf(CL.gradStart, CL.gradEnd))
/** El degradado en horizontal, para barras finas (progreso, indicadores) */
val BrandGradientH: Brush = Brush.horizontalGradient(listOf(CL.gradStart, CL.gradEnd))
/** El degradado en vertical, para filetes verticales */
val BrandGradientV: Brush = Brush.verticalGradient(listOf(CL.gradStart, CL.gradEnd))
/** Degradado hondo para botones con texto blanco */
val BrandGradientStrong: Brush = Brush.linearGradient(listOf(CL.gradStrongStart, CL.gradStrongEnd))

// Selawik: la letra libre de Microsoft con las mismas medidas que Segoe UI, la de la web y el escritorio
// (Segoe UI Variable Display). No tiene 800: los titulares van en Bold, como Segoe en Windows.
private val selawik = FontFamily(
    Font(R.font.selawik_semilight, FontWeight.Light),
    Font(R.font.selawik_regular, FontWeight.Normal),
    Font(R.font.selawik_semibold, FontWeight.Medium),
    Font(R.font.selawik_semibold, FontWeight.SemiBold),
    Font(R.font.selawik_bold, FontWeight.Bold),
    Font(R.font.selawik_bold, FontWeight.ExtraBold)
)

/** Títulos, cabeceras, logotipo, números del Top */
val Display = selawik
/** Cabeceras de fila, nombres en tarjetas */
val Semi = selawik
/** Texto corrido */
val TextFont = selawik
/** Antes la voz editorial en serif; ahora la misma letra que el resto, como en la web */
val Serif = selawik

private fun style(
    family: FontFamily, weight: FontWeight, size: TextUnit, line: TextUnit, tracking: TextUnit = 0.sp,
    italic: Boolean = false
) = TextStyle(
    fontFamily = family, fontWeight = weight, fontSize = size, lineHeight = line, letterSpacing = tracking,
    fontStyle = if (italic) FontStyle.Italic else FontStyle.Normal,
    platformStyle = PlatformTextStyle(includeFontPadding = false),
    lineHeightStyle = LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.None)
)

// Tamaños de la web (styles.css) pasados a sp: h1 28/700, títulos de ficha 32, filas 17/700, texto 14, botones 16/650
private val type = Typography(
    displayLarge = style(Display, FontWeight.Bold, 40.sp, 44.sp, (-0.6).sp),
    displayMedium = style(Display, FontWeight.Bold, 32.sp, 36.sp, (-0.5).sp),
    displaySmall = style(Display, FontWeight.Bold, 96.sp, 96.sp, (-2).sp),
    headlineLarge = style(Display, FontWeight.Bold, 28.sp, 32.sp, (-0.5).sp),
    headlineMedium = style(Display, FontWeight.Bold, 24.sp, 29.sp, (-0.3).sp),
    headlineSmall = style(Display, FontWeight.Bold, 20.sp, 25.sp),
    titleLarge = style(Semi, FontWeight.Bold, 17.sp, 22.sp),
    titleMedium = style(Semi, FontWeight.SemiBold, 15.sp, 20.sp),
    titleSmall = style(Serif, FontWeight.SemiBold, 17.sp, 23.sp),
    bodyLarge = style(TextFont, FontWeight.Normal, 15.sp, 22.sp),
    bodyMedium = style(TextFont, FontWeight.Normal, 14.sp, 20.sp),
    bodySmall = style(TextFont, FontWeight.Normal, 12.5.sp, 17.sp),
    labelLarge = style(TextFont, FontWeight.SemiBold, 16.sp, 20.sp),
    labelMedium = style(TextFont, FontWeight.SemiBold, 12.sp, 16.sp),
    labelSmall = style(TextFont, FontWeight.Bold, 11.sp, 14.sp, 0.9.sp)
)

/** Cifras tabulares: tiempos, contadores y notas que no bailan */
val TNUM = "tnum"

private val scheme = darkColorScheme(
    primary = CL.accent,
    onPrimary = CL.onAccent,
    secondary = CL.paper,
    onSecondary = CL.onPaper,
    background = CL.bg,
    onBackground = CL.text,
    surface = CL.bg,
    onSurface = CL.text,
    surfaceVariant = CL.bg3,
    onSurfaceVariant = CL.text2,
    surfaceContainerLowest = CL.bg,
    surfaceContainerLow = CL.bg2,
    surfaceContainer = CL.bg2,
    surfaceContainerHigh = CL.bg3,
    surfaceContainerHighest = CL.bg4,
    outline = CL.lineStrong,
    outlineVariant = CL.line,
    error = CL.error,
    surfaceTint = Color.Transparent
)

private val shapes = Shapes(
    extraSmall = RoundedCornerShape(4.dp),
    small = RoundedCornerShape(6.dp),
    medium = RoundedCornerShape(8.dp),
    large = RoundedCornerShape(10.dp),
    extraLarge = RoundedCornerShape(16.dp)
)

@Composable
fun CineLocalTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = scheme, typography = type, shapes = shapes, content = content)
}
