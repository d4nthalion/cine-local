package com.cinelocal.android.ui.components

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import com.cinelocal.android.ui.theme.BrandGradient
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import com.cinelocal.android.ui.theme.CL
import com.cinelocal.android.ui.theme.Dur
import com.cinelocal.android.ui.theme.EaseEmphasized

data class NavTab(val route: String, val label: String, val icon: ImageVector, val iconSelected: ImageVector, val badge: Int = 0)

/**
 * Barra inferior: las secciones de la barra de arriba de la web (Inicio, Películas, Series, Listas) y "Más".
 * La pestaña marcada va en blanco con su icono relleno; las demás en gris. [badge]: un número con el degradado.
 */
@Composable
fun BottomNav(tabs: List<NavTab>, selected: String?, onSelect: (NavTab) -> Unit) {
    Column(Modifier.fillMaxWidth().background(CL.bg.copy(alpha = .97f)).windowInsetsPadding(WindowInsets.navigationBars)) {
        Box(Modifier.fillMaxWidth().height(1.dp).background(CL.line))
        Row(Modifier.fillMaxWidth().height(62.dp).selectableGroup()) {
            for (t in tabs) {
                val sel = t.route == selected
                Column(
                    Modifier.weight(1f).fillMaxHeight()
                        .selectable(sel, interactionSource = null, indication = null, role = Role.Tab) { onSelect(t) },
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center
                ) {
                    val c = if (sel) CL.text else CL.text3
                    Box {
                        Icon(if (sel) t.iconSelected else t.icon, null, Modifier.size(24.dp), tint = c)
                        if (t.badge > 0) Box(
                            Modifier.align(Alignment.TopEnd).offset(x = 9.dp, y = (-5).dp)
                                .defaultMinSize(minWidth = 17.dp).height(17.dp)
                                .background(BrandGradient, RoundedCornerShape(9.dp)).padding(horizontal = 4.dp),
                            contentAlignment = Alignment.Center
                        ) { Text(if (t.badge > 9) "9+" else "${t.badge}", style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 0.sp, fontSize = 10.sp), color = CL.onAccent) }
                    }
                    Spacer(Modifier.height(4.dp))
                    Text(t.label, style = MaterialTheme.typography.labelMedium.copy(fontWeight = if (sel) FontWeight.SemiBold else FontWeight.Medium), color = c, maxLines = 1)
                }
            }
        }
    }
}
