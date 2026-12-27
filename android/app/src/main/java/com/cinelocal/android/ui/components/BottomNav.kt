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
import androidx.compose.ui.graphics.Color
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

data class NavTab(val route: String, val label: String, val icon: ImageVector, val iconSelected: ImageVector, val badge: Int = 0,
    /** en vez del icono (la foto del perfil); recibe si está marcada */
    val picture: (@Composable (Boolean) -> Unit)? = null
)

/** Un número con el degradado de la marca */
@Composable
fun CountBadge(n: Int, modifier: Modifier = Modifier) = Box(
    modifier.defaultMinSize(minWidth = 16.dp).height(16.dp).background(BrandGradient, RoundedCornerShape(8.dp)).padding(horizontal = 4.dp),
    contentAlignment = Alignment.Center
) { Text(if (n > 9) "9+" else "$n", style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 0.sp, fontSize = 10.sp, fontWeight = FontWeight.ExtraBold), color = CL.onAccent) }

/**
 * Barra inferior: las secciones de la barra de arriba de la web (Inicio, Películas, Series, Listas) y el perfil
 * (con la carpeta compartida, sin perfil, "Más").
 * La pestaña marcada va en blanco con su icono relleno; las demás en gris. [badge]: un número con el degradado.
 */
@Composable
fun BottomNav(tabs: List<NavTab>, selected: String?, onSelect: (NavTab) -> Unit) {
    Column(Modifier.fillMaxWidth().background(CL.bg.copy(alpha = .97f)).windowInsetsPadding(WindowInsets.navigationBars)) {
        Box(Modifier.fillMaxWidth().height(1.dp).background(CL.line))
        Row(Modifier.fillMaxWidth().height(64.dp).selectableGroup()) {
            for (t in tabs) {
                val sel = t.route == selected
                Column(
                    Modifier.weight(1f).fillMaxHeight()
                        .selectable(sel, interactionSource = null, indication = null, role = Role.Tab) { onSelect(t) }
                        .padding(top = 8.dp),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    val c = if (sel) CL.text else Color(0xFF9A9AAC)
                    // la marcada, con una píldora morada detrás del icono (como el mockup)
                    Box(
                        Modifier.size(width = 56.dp, height = 30.dp).background(if (sel) Color(0x38A855F7) else Color.Transparent, RoundedCornerShape(15.dp)),
                        contentAlignment = Alignment.Center
                    ) {
                        if (t.picture != null) t.picture.invoke(sel) else Icon(t.icon, null, Modifier.size(22.dp), tint = c)
                        if (t.badge > 0) CountBadge(t.badge, Modifier.align(Alignment.TopEnd).offset(x = (-8).dp, y = 1.dp))
                    }
                    Spacer(Modifier.height(4.dp))
                    Text(t.label, style = MaterialTheme.typography.labelMedium.copy(fontSize = 11.5.sp, fontWeight = if (sel) FontWeight.Bold else FontWeight.Medium), color = c, maxLines = 1)
                }
            }
        }
    }
}
