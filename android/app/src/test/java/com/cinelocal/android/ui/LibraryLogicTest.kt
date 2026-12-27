package com.cinelocal.android.ui

import com.cinelocal.android.core.Episode
import com.cinelocal.android.core.LibraryItem
import com.cinelocal.android.core.Progress
import com.cinelocal.android.core.Title
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LibraryLogicTest {

    private fun ep(s: Int, e: Int, name: String = "S${s}E$e") = Episode("$name-id", "Serie/$name.mkv", "$name.mkv", season = s, episode = e)

    // 1x02 tiene dos versiones (como «Galactica 1x02» y «Galáctica 1x02 [1080p][Dual]»)
    private val serie = Title(
        LibraryItem(
            "bsg", "series", "Serie", "Battlestar Galactica", seasons = listOf(1, 2),
            episodes = listOf(ep(1, 1), ep(1, 2), ep(1, 2, "S1E2-dual"), ep(1, 3), ep(2, 1))
        ), null
    )
    private fun seen(vararg paths: String, at: Long = 1) = paths.associateWith { Progress(0.0, 0.0, true, at) }

    @Test fun unaVersionVistaCuentaComoVisto() {
        val p = seen("Serie/S1E1.mkv", "Serie/S1E2.mkv", "Serie/S1E3.mkv", "Serie/S2E1.mkv")
        assertEquals(setOf(1 to 1, 1 to 2, 1 to 3, 2 to 1), seenEpisodes(serie, p))
        assertTrue(isWatched(serie, p))   // la otra versión de 1x02 no hace falta verla
    }

    @Test fun continuarSaltaLasVersionesYaVistas() {
        // visto hasta 1x02 (una versión): lo siguiente es 1x03, no la otra versión de 1x02
        val p = seen("Serie/S1E1.mkv", "Serie/S1E2.mkv", at = 5)
        val st = seriesState(serie, p)
        assertEquals(SeriesMode.NEXT, st.mode)
        assertEquals(1 to 3, st.ep.season to st.ep.episode)
    }

    @Test fun quitadosDeContinuarViendo() {
        val p = seen("Serie/S1E1.mkv", at = 100)
        assertEquals(listOf("bsg"), continueList(listOf(serie), p).map { it.title.id })
        // quitada después de lo último visto: no sale
        assertTrue(continueList(listOf(serie), p, mapOf("bsg" to 200L)).isEmpty())
        // se sigue viendo después de quitarla: vuelve a salir
        val later = p + seen("Serie/S1E2.mkv", at = 300)
        assertEquals(listOf("bsg"), continueList(listOf(serie), later, mapOf("bsg" to 200L)).map { it.title.id })
    }

    @Test fun archivosDeUnEpisodio() {
        assertEquals(listOf("Serie/S1E2.mkv", "Serie/S1E2-dual.mkv"), episodePaths(serie, serie.item.episodes[1]))
        assertFalse(isWatched(serie, seen("Serie/S1E2.mkv")))
    }

    private val hoy = java.time.LocalDate.of(2026, 12, 27)
    private fun em(d: String) = com.cinelocal.android.core.EpisodeMeta("Episodio", airDate = d)

    @Test fun proximosEpisodios() {
        val m = com.cinelocal.android.core.Meta(1, "Magos", seasons = mapOf(1 to com.cinelocal.android.core.SeasonMeta(episodes = mapOf(
            1 to em("2026-12-20"), 2 to em("2026-12-27"), 3 to em("2027-01-05"), 4 to em("2027-01-05")
        ))), coming = com.cinelocal.android.core.ComingSeason(2, airDate = "2027-11-20"))
        val all = comingEpisodes(m, listOf(ep(1, 1)), hoy.toString())
        assertEquals(listOf("T1:E2", "T1:E3", "T1:E4", "Temporada 2"), all.map { it.label })
        // el de hoy ya está en la biblioteca: lo siguiente, los dos del mismo día
        val rest = comingEpisodes(m, listOf(ep(1, 1), ep(1, 2)), hoy.toString())
        assertEquals(NextAir("Próximos episodios", "T1:E3-4", "martes, 5 de enero", "en 9 días"), nextAir(rest, hoy))
        assertEquals(NextAir("Próxima temporada", "Temporada 2", "sábado, 20 de noviembre de 2027", "en 328 días"), nextAir(rest.drop(2), hoy))
        assertEquals("hoy", inDays("2026-12-27", hoy))
        assertEquals("mañana", inDays("2026-12-28", hoy))
        assertTrue(comingEpisodes(null, emptyList()).isEmpty())
    }

    @Test fun ocultas() {
        val peli = Title(LibraryItem("abc123", "movie", "x.mkv", "X"), com.cinelocal.android.core.Meta(603, "Matrix"))
        val l = com.cinelocal.android.core.Lists
        assertFalse(l.isHidden(peli, emptyMap()))
        assertTrue(l.isHidden(peli, mapOf("movie:603" to 1L)))
        assertTrue(l.isHidden(peli, mapOf("id:abc123" to 1L)))   // ocultada antes de tener ficha
        assertFalse(l.isHidden(peli, mapOf("series:603" to 1L)))
    }
}
