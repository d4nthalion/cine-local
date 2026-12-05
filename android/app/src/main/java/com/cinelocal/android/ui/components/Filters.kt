package com.cinelocal.android.ui.components

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ArrowDropDown
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInParent
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.cinelocal.android.ui.theme.BrandGradientH
import com.cinelocal.android.ui.theme.CL
import com.cinelocal.android.ui.theme.Dur
import com.cinelocal.android.ui.theme.EaseEmphasized
import com.cinelocal.android.ui.theme.TNUM

/**
 * Pestañas como los .gchip de la web: texto gris y la elegida en blanco sobre una píldora rgba(255,255,255,.12).
 * Si no caben, quien la usa la mete en una fila que se desliza.
 */
@Composable
fun TextTabs(options: List<String>, selected: Int, onSelect: (Int) -> Unit, modifier: Modifier = Modifier, counts: List<Int?>? = null) {
    Row(
        modifier.selectableGroup(),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        options.forEachIndexed { i, label ->
            val sel = i == selected
            val bg by animateColorAsState(if (sel) GchipOn else Color.Transparent, tween(Dur.fast), label = "gchip")
            Row(
                Modifier
                    .heightIn(min = 48.dp)
                    .selectable(sel, interactionSource = null, indication = null, role = Role.Tab) { onSelect(i) },
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    Modifier.background(bg, RoundedCornerShape(6.dp)).padding(horizontal = 12.dp, vertical = 7.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        label, style = MaterialTheme.typography.bodyMedium.copy(fontWeight = if (sel) FontWeight.SemiBold else FontWeight.Normal),
                        color = if (sel) CL.text else CL.text2, maxLines = 1
                    )
                    counts?.getOrNull(i)?.let {
                        Text(
                            " · $it", style = MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings = TNUM),
                            color = if (sel) CL.text2 else CL.text3
                        )
                    }
                }
            }
        }
    }
}

/** Píldoras de filtro (.chip de la web): 34 dp, borde fino, la elegida blanca con texto negro */
@Composable
fun PillChips(options: List<String>, selected: Int, onSelect: (Int) -> Unit, modifier: Modifier = Modifier) {
    Row(modifier.selectableGroup(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        options.forEachIndexed { i, label -> PillChip(label, i == selected) { onSelect(i) } }
    }
}

@Composable
fun PillChip(label: String, on: Boolean, onClick: () -> Unit) {
    val bg by animateColorAsState(if (on) Color.White else ChipBg, tween(Dur.fast), label = "chipBg")
    Box(
        Modifier.heightIn(min = 48.dp).selectable(on, interactionSource = null, indication = null, role = Role.Tab, onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Box(
            Modifier.height(34.dp).background(bg, RoundedCornerShape(50)).border(1.dp, if (on) Color.White else CL.line, RoundedCornerShape(50))
                .padding(horizontal = 14.dp),
            contentAlignment = Alignment.Center
        ) {
            Text(label, style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold), color = if (on) Color.Black else CL.text2, maxLines = 1)
        }
    }
}

private val ChipBg = Color(0x0AFFFFFF)

/** Fondo de la pestaña elegida (.gchip.on de la web) */
val GchipOn = Color(0x1FFFFFFF)

private val menuShape = RoundedCornerShape(8.dp)

/** Menú desplegable con el estilo de la app (bg4, radio 8) */
@Composable
fun AppMenu(expanded: Boolean, onDismiss: () -> Unit, content: @Composable ColumnScope.() -> Unit) {
    DropdownMenu(
        expanded = expanded, onDismissRequest = onDismiss,
        shape = menuShape, containerColor = CL.bg4, tonalElevation = 0.dp, shadowElevation = 0.dp,
        border = androidx.compose.foundation.BorderStroke(1.dp, CL.line),
    ) {
        // ancho del elemento más largo (los elementos rellenan ese ancho)
        androidx.compose.foundation.layout.Column(Modifier.width(androidx.compose.foundation.layout.IntrinsicSize.Max).widthIn(min = 200.dp), content = content)
    }
}

/** Opción de menú: texto en bodyMedium y ✓ violeta en la elegida */
@Composable
fun AppMenuItem(text: String, selected: Boolean? = null, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 48.dp).tapRow(onClick = onClick).padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(text, style = MaterialTheme.typography.bodyMedium, color = if (selected == false) CL.text2 else CL.text, modifier = Modifier.weight(1f))
        Spacer(Modifier.width(16.dp))
        if (selected == true) Icon(Icons.Rounded.Check, null, Modifier.size(18.dp), tint = CL.accent)
    }
}

/** Botón rectangular "Orden: Añadido ▾" que abre un menú */
@Composable
fun MenuButton(label: String, value: String, options: List<String>, selected: Int, onSelect: (Int) -> Unit) {
    var open by rememberSaveable { mutableStateOf(false) }
    Box {
        Row(
            Modifier.height(34.dp)
                .background(ChipBg, RoundedCornerShape(50))
                .border(1.dp, CL.line, RoundedCornerShape(50))
                .tapFade { open = true }
                .padding(start = 14.dp, end = 8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(label, style = MaterialTheme.typography.labelMedium, color = CL.text3)
            Spacer(Modifier.width(6.dp))
            Text(value, style = MaterialTheme.typography.labelMedium, color = CL.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Icon(Icons.Rounded.ArrowDropDown, null, Modifier.size(18.dp), tint = CL.text2)
        }
        AppMenu(open, { open = false }) {
            options.forEachIndexed { i, o -> AppMenuItem(o, i == selected) { open = false; onSelect(i) } }
        }
    }
}
