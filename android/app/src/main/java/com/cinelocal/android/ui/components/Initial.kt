package com.cinelocal.android.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Dp
import com.cinelocal.android.ui.theme.Display

/**
 * La inicial de un usuario en su círculo de [box]: como en la web, algo más de la mitad del círculo y centrada por la
 * altura de la mayúscula (0,7 de la letra), no por la de la línea, que la dejaba descolocada.
 */
@Composable
fun UserInitial(name: String, box: Dp) {
    val m = rememberTextMeasurer()
    val fs = with(LocalDensity.current) { (box * 0.525f).toPx() }
    val size = with(LocalDensity.current) { (box * 0.525f).toSp() }
    val t = remember(name, size) { m.measure(name.take(1).uppercase(), TextStyle(fontFamily = Display, fontWeight = FontWeight.Bold, fontSize = size, color = Color.White)) }
    Canvas(Modifier.size(box)) {
        drawText(t, topLeft = Offset((this.size.width - t.size.width) / 2, this.size.height / 2 + fs * 0.35f - t.firstBaseline))
    }
}
