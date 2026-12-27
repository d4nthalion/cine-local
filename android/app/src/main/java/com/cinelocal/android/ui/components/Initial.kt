package com.cinelocal.android.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Dp
import com.cinelocal.android.core.Profiles
import com.cinelocal.android.repo
import com.cinelocal.android.ui.theme.Display

/**
 * La inicial de un usuario en su círculo de [box]: como en la web, algo más de la mitad del círculo y centrada por la
 * altura de la mayúscula (0,7 de la letra), no por la de la línea, que la dejaba descolocada.
 */
@Composable
fun UserInitial(name: String, box: Dp, letters: Int = 1) {
    val m = rememberTextMeasurer()
    val text = if (letters == 1) name.take(1).uppercase() else Profiles.initials(name)
    val k = if (text.length > 1) 0.425f else 0.525f
    val fs = with(LocalDensity.current) { (box * k).toPx() }
    val size = with(LocalDensity.current) { (box * k).toSp() }
    val t = remember(text, size) { m.measure(text, TextStyle(fontFamily = Display, fontWeight = FontWeight.Bold, fontSize = size, color = Color.White)) }
    Canvas(Modifier.size(box)) {
        drawText(t, topLeft = Offset((this.size.width - t.size.width) / 2, this.size.height / 2 + fs * 0.35f - t.firstBaseline))
    }
}

/** La foto redonda de un usuario o, sin ella, sus iniciales sobre su color (como en la web) */
@Composable
fun UserAvatar(name: String, photo: String?, size: Dp, modifier: Modifier = Modifier) {
    val h = hue(name)
    Box(modifier.size(size).clip(CircleShape).background(Brush.linearGradient(listOf(Color.hsl(h, .55f, .42f), Color.hsl((h + 45) % 360, .6f, .24f))))) {
        UserInitial(name, size, letters = 2)
        if (photo != null) coil.compose.AsyncImage(LocalContext.current.repo.profileImage(photo), null, Modifier.size(size), contentScale = ContentScale.Crop)
    }
}
