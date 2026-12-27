package com.cinelocal.android.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Los mismos casos que el servidor (test/versions-test.js): el nombre propuesto debe ser el que pondría él */
class EditionsTest {
    private fun film(title: String, year: Int, original: String? = null, id: Int = 1) =
        Title(LibraryItem("m$id", "movie", "$title.mkv", title, year), Meta(id, title, original, year = year))
    private val bello = film("¡Qué bello es vivir!", 1946, "It's a Wonderful Life")

    @Test fun nombreSegunElArchivo() {
        val t = listOf("¡Qué bello es vivir!", "It's a Wonderful Life")
        assertEquals("En color", Editions.of("Que bello es vivir (1946) en color [1080p].mkv", t))
        assertEquals("En color", Editions.of("It's.a.Wonderful.Life.1946.COLORIZED.1080p.mkv", t))
        assertEquals("Blanco y negro", Editions.of("Que bello es vivir B&N.avi", t))
        assertEquals("Montaje del director", Editions.of("Blade Runner 1982 Director's Cut.mkv", listOf("Blade Runner")))
        assertEquals("Extendida", Editions.of("La comunidad del anillo (Version Extendida).mkv", listOf("El señor de los anillos")))
        // sin versión, la calidad; sin nada, vacío
        assertEquals("4K", Editions.of("Dune.2021.2160p.mkv", listOf("Dune")))
        assertEquals("1080p", Editions.of("Dune.2021.1080p.mkv", listOf("Dune")))
        assertEquals("", Editions.of("Dune (2021).mkv", listOf("Dune")))
    }

    @Test fun laVersionNoSeBuscaEnElTitulo() {
        assertEquals("", Editions.of("Color Out of Space (2019).mkv", listOf("Color Out of Space")))
        assertEquals("El color del dinero".lowercase(), Editions.strip("El color del dinero"))
        assertEquals("que bello es vivir", Editions.strip("Qué bello es vivir en color 1080p"))
    }

    @Test fun laQueYaTienes() {
        val lib = listOf(film("Dune", 2021, id = 2), bello)
        assertEquals("m1", Editions.sameMovie("Que bello es vivir en color (1946).mkv", lib)?.id)
        assertEquals("m1", Editions.sameMovie("It's a Wonderful Life 1946 1080p.mkv", lib)?.id)
        assertNull(Editions.sameMovie("Dune (1984).mkv", lib))          // otra película con el mismo título
        assertNull(Editions.sameMovie("Dune S01E02.mkv", lib))          // un episodio
        assertNull(Editions.sameMovie("Otra cosa (1946).mkv", lib))
    }
}
