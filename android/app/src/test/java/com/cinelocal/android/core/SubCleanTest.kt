package com.cinelocal.android.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class SubCleanTest {
    private val ass = """
[Script Info]
ScriptType: v4.00+

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour
Style: Default,Comic Sans MS,90,&H0000FFFF

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Comment: 0,0:00:00.00,0:00:01.00,Default,,0,0,0,,no sale
Dialogue: 0,0:00:03.50,0:00:05.00,Default,,0,0,0,,{\fad(200,200)\c&H00FFFF&}Segunda, con comas,\Ny {\i1}cursiva{\i0}
Dialogue: 0,0:00:01.00,0:00:02.25,Default,,0,0,0,,{\b1}Hola{\b0}\hmundo
Dialogue: 0,0:00:06.00,0:00:07.00,Default,,0,0,0,,{\p1}m 0 0 l 100 0 100 100
Dialogue: 0,0:00:08.00,0:00:09.00,Default,,0,0,0,,{\i1}sin cerrar
""".trimIndent()

    @Test fun assToSrt() {
        val out = SubClean.toSrt(ass.toByteArray())!!
        assertEquals("""
1
00:00:01,000 --> 00:00:02,250
<b>Hola</b> mundo

2
00:00:03,500 --> 00:00:05,000
Segunda, con comas,
y <i>cursiva</i>

3
00:00:08,000 --> 00:00:09,000
<i>sin cerrar</i>
""".trimStart(), out)
    }

    @Test fun srtSinColoresNiPosicion() {
        val srt = "1\r\n00:00:01,000 --> 00:00:02,000\r\n{\\an8}<font color=\"#ffff00\">¿Qué <i>quieres</i>?</font>\r\n\r\n2\r\n00:00:03,000 --> 00:00:04,000\r\n<B>Nada</B>\r\n"
        assertEquals("1\n00:00:01,000 --> 00:00:02,000\n¿Qué <i>quieres</i>?\n\n2\n00:00:03,000 --> 00:00:04,000\n<B>Nada</B>\n", SubClean.toSrt(srt.toByteArray()))
    }

    @Test fun windows1252() {
        val srt = "1\n00:00:01,000 --> 00:00:02,000\nCanción\n".toByteArray(charset("windows-1252"))
        assertEquals("1\n00:00:01,000 --> 00:00:02,000\nCanción\n", SubClean.toSrt(srt))
    }

    @Test fun vacio() { assertNull(SubClean.toSrt("nada".toByteArray())) }
}
