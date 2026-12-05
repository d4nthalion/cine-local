package com.cinelocal.android.ui.components

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.cinelocal.android.ui.theme.BrandGradientStrong
import com.cinelocal.android.ui.theme.CL

private val btnShape = RoundedCornerShape(8.dp)
/** .btn del mockup: 15 sp, peso 650 (Selawik: semibold) */
private val btnText @Composable get() = MaterialTheme.typography.labelLarge.copy(fontSize = 15.sp, fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold)
/** .btn-ghost de la web: gris translúcido, sin borde */
private val ghost = Color(0x6B6E6E82)
private val ghostPressed = Color(0x8C6E6E82)

/** Botón principal: blanco con texto tinta (el .btn-primary del escritorio), 46 dp, sin ripple */
@Composable
fun PrimaryButton(text: String, modifier: Modifier = Modifier, icon: ImageVector? = null, onClick: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val bg by animateColorAsState(if (pressed) CL.paperPressed else CL.paper, tween(90), label = "bg")
    Row(
        modifier
            .pressScale(interaction, 0.97f)
            .height(44.dp)
            .background(bg, btnShape)
            .clickable(interaction, indication = null, role = Role.Button, onClick = onClick)
            .padding(horizontal = 14.dp),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (icon != null) {
            Icon(icon, null, Modifier.size(22.dp), tint = CL.onPaper)
            Spacer(Modifier.width(8.dp))
        }
        Text(text, style = btnText, color = CL.onPaper, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/**
 * Botón de acción con el degradado de la marca y texto blanco (el .btn-accent del escritorio):
 * Pedir descarga, Actualizar. Mismo tamaño y gesto que PrimaryButton.
 */
@Composable
fun AccentButton(text: String, modifier: Modifier = Modifier, icon: ImageVector? = null, onClick: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val dim by animateFloatAsState(if (pressed) .82f else 1f, tween(90), label = "dim")
    Row(
        modifier
            .pressScale(interaction, 0.97f)
            .height(44.dp)
            .graphicsLayer { alpha = dim }
            .background(com.cinelocal.android.ui.theme.BrandGradient, btnShape)
            .clickable(interaction, indication = null, role = Role.Button, onClick = onClick)
            .padding(horizontal = 14.dp),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (icon != null) {
            Icon(icon, null, Modifier.size(22.dp), tint = CL.onAccent)
            Spacer(Modifier.width(8.dp))
        }
        Text(text, style = btnText, color = CL.onAccent, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/** Botón secundario: el .btn-ghost de la web (gris translúcido); vale igual encima de una imagen */
@Composable
fun SecondaryButton(
    text: String, modifier: Modifier = Modifier, icon: ImageVector? = null, enabled: Boolean = true,
    overImage: Boolean = false, onClick: () -> Unit
) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val bg by animateColorAsState(if (pressed) ghostPressed else ghost, tween(90), label = "bg")
    val fg = if (enabled) CL.text else CL.text4
    Row(
        modifier
            .pressScale(interaction, 0.97f)
            .height(44.dp)
            .background(bg, btnShape)
            .clickable(interaction, indication = null, enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = 14.dp),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (icon != null) {
            Icon(icon, null, Modifier.size(20.dp), tint = fg)
            Spacer(Modifier.width(8.dp))
        }
        Text(text, style = btnText, color = fg, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/** Acción de texto (diálogos: "Cancelar", "Borrar") */
@Composable
fun TextAction(text: String, color: Color = CL.text2, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Box(
        modifier.heightIn(min = 48.dp).tapFade(onClick = onClick).padding(horizontal = 12.dp),
        contentAlignment = Alignment.Center
    ) { Text(text, style = MaterialTheme.typography.labelLarge, color = color) }
}

/**
 * Botón redondo con su nombre debajo (los .round-btn de la ficha en la web): círculo de 46 dp con borde blanco
 * translúcido; [on] (en la watchlist, vista…) lo rellena con el degradado de la marca.
 */
@Composable
fun ActionIcon(icon: ImageVector, label: String, modifier: Modifier = Modifier, on: Boolean = false, onClick: () -> Unit) {
    Column(
        modifier.width(64.dp).heightIn(min = 52.dp).tapFade(onClick = onClick).padding(vertical = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {
        val shape = androidx.compose.foundation.shape.CircleShape
        Box(
            Modifier.size(46.dp).then(
                if (on) Modifier.background(com.cinelocal.android.ui.theme.BrandGradient, shape)
                else Modifier.background(Color(0x8014141C), shape).border(2.dp, Color(0x73FFFFFF), shape)
            ),
            contentAlignment = Alignment.Center
        ) { Icon(icon, null, Modifier.size(22.dp), tint = Color.White) }
        Spacer(Modifier.height(6.dp))
        Text(label, style = MaterialTheme.typography.labelMedium.copy(fontSize = 11.5.sp), color = CL.text2, maxLines = 1, textAlign = TextAlign.Center, overflow = TextOverflow.Ellipsis)
    }
}

/** Icono suelto de 24 dp con zona táctil de 48 dp, sin ripple */
@Composable
fun BarIcon(icon: ImageVector, desc: String, modifier: Modifier = Modifier, tint: Color = CL.text, onClick: () -> Unit) {
    Box(modifier.size(48.dp).tapFade(onClick = onClick), contentAlignment = Alignment.Center) {
        Icon(icon, desc, Modifier.size(24.dp), tint = tint)
    }
}

/** El botón pequeño (.sm del mockup): 34 de alto; blanco, gris, verde o con el degradado */
@Composable
fun SmallButton(
    text: String, modifier: Modifier = Modifier, ghost: Boolean = false, done: Boolean = false, grad: Boolean = false,
    icon: ImageVector? = null, onClick: () -> Unit
) {
    val (bg, fg) = when {
        done -> Color(0x2422C55E) to Color(0xFF4ADE80)
        ghost -> Color(0x6B6E6E82) to Color.White
        grad -> Color.Transparent to Color.White
        else -> Color.White to Color(0xFF0A0A0F)
    }
    Row(
        modifier.height(34.dp).clip(RoundedCornerShape(8.dp)).then(if (grad) Modifier.background(com.cinelocal.android.ui.theme.BrandGradient) else Modifier.background(bg))
            .tapFade(onClick = onClick).padding(horizontal = 12.dp),
        horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically
    ) {
        if (icon != null) Icon(icon, null, Modifier.padding(end = 6.dp).size(16.dp), tint = fg)
        Text(text, style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp, fontWeight = FontWeight.SemiBold), color = fg, maxLines = 1)
    }
}
