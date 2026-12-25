package com.cinelocal.android.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class VersionsTest {
    private val bn = MovieVersion("bn", "bn.mkv", label = "Blanco y negro")
    private val color = MovieVersion("color", "color.mkv", label = "En color", size = 7)
    private val item = LibraryItem("bn", "movie", "bn.mkv", "Qué bello es vivir", versions = listOf(bn, color))
    private fun with(vararg p: Pair<String, Progress>) = Versions.refresh(item, mapOf(*p))

    @Test fun laQueSeEstaViendo() {
        val p = with("color.mkv" to Progress(1200.0, 7800.0, at = 5))
        assertEquals(1200.0, p["bn.mkv"]!!.pos, 0.0)
        assertEquals("color", p["bn.mkv"]!!.v)
        assertNull(Versions.own(p["bn.mkv"]))
        assertEquals(color, Versions.current(item, p))
        assertEquals(setOf("color.mkv"), Versions.raw(p).keys)
        // calcularlo otra vez no cambia nada
        assertEquals(p, Versions.refresh(item, p))
    }

    @Test fun unVistazoNoLaDejaComoNoVista() {
        val seen = "bn.mkv" to Progress(0.0, 7800.0, true, 1)
        assertEquals(true, with(seen, "color.mkv" to Progress(60.0, 7800.0, at = 2))["bn.mkv"]!!.watched)
        val p = with(seen, "color.mkv" to Progress(900.0, 7800.0, at = 2))
        assertEquals(false, p["bn.mkv"]!!.watched)
        assertEquals(true, Versions.own(p["bn.mkv"])!!.watched)
    }

    @Test fun sinProgresoLaDePorDefecto() {
        assertEquals(bn, Versions.current(item, emptyMap()))
        assertEquals(emptyMap<String, Progress>(), Versions.refresh(item, emptyMap()))
        val only = Versions.only(Title(item, null), color).item
        assertEquals(listOf("color.mkv"), videoPaths(only))
        assertEquals("En color", only.version)
        assertEquals(listOf("bn.mkv", "color.mkv"), videoPaths(item))
    }
}
