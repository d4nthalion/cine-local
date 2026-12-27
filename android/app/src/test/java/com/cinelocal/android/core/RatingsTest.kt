package com.cinelocal.android.core

import org.junit.Assert.assertEquals
import org.junit.Test

class RatingsTest {
    @Test fun enCadaEscala() {
        val r = Rating.of("stars", 3.5)
        assertEquals(70.0, r.v, 0.0)
        assertEquals("★★★½", r.show("stars"))
        assertEquals("70", r.show("score"))
        assertEquals("7,0", r.show("detail"))
    }
    @Test fun laDetalladaConservaLosAspectos() {
        val r = Rating.of("detail", 8.0, mapOf("guion" to 6.0, "musica" to 10.0))
        assertEquals(80.0, r.v, 0.0)
        assertEquals(2, r.aspects.size)
        assertEquals(90.0, Rating.of("detail", 9.0).v, 0.0)
    }
}
