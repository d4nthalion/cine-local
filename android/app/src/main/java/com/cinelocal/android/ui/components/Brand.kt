package com.cinelocal.android.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.cinelocal.android.ui.theme.BrandGradient
import com.cinelocal.android.ui.theme.CL
import com.cinelocal.android.ui.theme.Display

/**
 * La marca de la web y el escritorio: cuadrado redondeado con el degradado y un triángulo de "play" blanco
 * (el SVG de 32×32: rect 2,2 28×28 rx 8; triángulo 12.5,9.5 → 12.5,22.5 → 22.5,16).
 */
@Composable
fun BrandMark(size: Dp = 30.dp, modifier: Modifier = Modifier) {
    Canvas(modifier.size(size)) {
        val u = this.size.width / 32f
        drawRoundRect(
            Brush.linearGradient(listOf(CL.gradStart, CL.gradEnd), Offset(2 * u, 2 * u), Offset(30 * u, 30 * u)),
            topLeft = Offset(2 * u, 2 * u), size = androidx.compose.ui.geometry.Size(28 * u, 28 * u),
            cornerRadius = CornerRadius(8 * u)
        )
        val p = Path().apply {
            moveTo(12.5f * u, 9.5f * u); lineTo(12.5f * u, 22.5f * u); lineTo(22.5f * u, 16f * u); close()
        }
        drawPath(p, Color.White)
    }
}

/** Logotipo: marca + "Cine" normal y "Local" en negrita con el degradado (el .brand de la web) */
@Composable
fun BrandLogo(modifier: Modifier = Modifier, small: Boolean = false) {
    val fs = if (small) 17.sp else 20.sp
    Row(
        modifier.semantics(mergeDescendants = true) { contentDescription = "CineLocal" },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(if (small) 8.dp else 10.dp)
    ) {
        BrandMark(if (small) 26.dp else 30.dp)
        Text(
            buildAnnotatedString {
                append("Cine")
                withStyle(SpanStyle(fontWeight = FontWeight.Bold, brush = BrandGradient)) { append("Local") }
            },
            style = TextStyle(fontFamily = Display, fontWeight = FontWeight.Medium, fontSize = fs, letterSpacing = (-0.4).sp, color = CL.text)
        )
    }
}
