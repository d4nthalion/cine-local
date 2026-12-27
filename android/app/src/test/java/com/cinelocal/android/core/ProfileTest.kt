package com.cinelocal.android.core

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.LocalDate
import java.time.ZoneId

class ProfileTest {
    private val a = ProfileEntry("movie:1", 1, title = "A")
    private val b = ProfileEntry("movie:2", 2, title = "B")
    private val zone = ZoneId.of("Europe/Madrid")
    private val today = LocalDate.of(2026, 12, 27)
    private fun at(y: Int, m: Int, d: Int) = LocalDate.of(y, m, d).atTime(23, 30).atZone(zone).toInstant().toEpochMilli()

    @Test fun casillasConHuecos() {
        assertEquals(listOf(null, null, a), Profiles.put(emptyList(), 2, a))
        assertEquals(listOf(a, null, b), Profiles.put(listOf(a, a, b), 1, null))
        assertEquals(listOf(a), Profiles.put(listOf(a, null, b), 2, null))
        assertEquals(listOf(null, null, a), Profiles.swap(listOf(a), 0, 2))
        assertEquals(listOf(b, a), Profiles.swap(listOf(a, b), 1, 0))
    }

    @Test fun claveDeLoVisto() {
        assertEquals(603, ProfileEntry("movie:603").tmdbId)
        assertNull(ProfileEntry("id:abc", id = "abc").tmdbId)
        assertEquals("series:7", ProfileEntry("", 7, type = "series").asList().key)
        // una serie que no tienes se abre y se guarda como serie
        val lb = Lists.asLbEntry(ProfileEntry("series:7", 7, type = "series", title = "S").asList())
        assertEquals("tv:7", lb.key); assertEquals("series:7", Lists.entryOf(lb)!!.key); assertEquals("series", Lists.entryOf(lb)!!.type)
        assertEquals("movie:2", Lists.entryOf(Lists.asLbEntry(b.asList()))!!.key)
    }

    @Test fun fechas() {
        assertEquals("hoy", Profiles.ago(at(2026, 12, 27), today, zone))
        assertEquals("ayer", Profiles.ago(at(2026, 12, 26), today, zone))
        assertEquals("hace 6 días", Profiles.ago(at(2026, 12, 21), today, zone))
        assertEquals("20 dic", Profiles.ago(at(2026, 12, 20), today, zone))
        assertEquals("4 mar 2025", Profiles.ago(at(2025, 3, 4), today, zone))
        assertEquals("4 de marzo de 2027", Profiles.date("2027-03-04", today))
        assertEquals("AG", Profiles.initials("ana garcía lópez")); assertEquals("D", Profiles.initials("danthalion")); assertEquals("?", Profiles.initials(" "))
    }

    @Test fun objetivos() {
        val g = Goal("x", title = "K", perMonth = 2, deadline = "2026-12-31", source = GoalSource("director", "Akira Kurosawa"), progress = GoalProgress(3, 10, 1, status = "late", behind = 1))
        assertEquals("Te falta 1", Profiles.status(g, today, zone))
        assertEquals("De Akira Kurosawa · 2 al mes · hasta el 31 de diciembre · 1 ya vista antes", Profiles.terms(g, today))
        assertEquals("Cumplido el 1 de mayo", Profiles.status(g.copy(progress = GoalProgress(status = "done", doneAt = at(2026, 5, 1))), today, zone))
        assertEquals("Fuera de plazo · faltan 4", Profiles.status(g.copy(progress = GoalProgress(status = "late", behind = 4, over = true)), today, zone))
        assertEquals("Tu plan de diciembre · 1 / 3", Profiles.planTitle(GoalPlan("2026-12", 3, 1), home = true))
        assertEquals(0f, GoalProgress().fraction)
    }

    @Test fun elAnioPorSemanas() {
        // el 1 de enero de 2026 fue jueves
        val w = Profiles.weeks(ProfileDays(2026, "2026-01-01", "2026-01-06", mapOf("2026-01-05" to 120)))
        assertEquals(2, w.size)
        assertEquals(listOf(null, null, null), w[0].take(3)); assertEquals(LocalDate.of(2026, 1, 1) to 0, w[0][3])
        assertEquals(LocalDate.of(2026, 1, 5) to 120, w[1][0]); assertEquals(7, w[1].size); assertNull(w[1][2])
        assertEquals(listOf(0, 1, 2, 3, 4), listOf(0, 44, 45, 100, 200).map(Profiles::level))
        assertEquals(emptyList<Any>(), Profiles.weeks(ProfileDays()))
    }

    @Test fun logrosQueSeEnsenan() {
        fun l(id: String, got: Boolean) = ProfileAch(id, got = got)
        val shown = Profiles.shown(listOf(l("films-10", true), l("films-50", false), l("films-100", false), l("night", false), l("eps-50", false)))
        assertEquals(listOf("films-10", "films-50", "night", "eps-50"), shown.map { it.id })
    }

    @Test fun encuadre() {
        // una foto de 200×100 en un marco cuadrado de 50: se ve el centro
        val c = Profiles.centered(200, 100, 50f, 50f)
        assertArrayEquals(intArrayOf(50, 0, 100, 100), Profiles.source(c, 200, 100, 50f, 50f))
        // al doble hacia el centro, la mitad
        assertArrayEquals(intArrayOf(75, 25, 50, 50), Profiles.source(Profiles.move(c, 2f, 25f, 25f, 0f, 0f, 200, 100, 50f, 50f), 200, 100, 50f, 50f))
        // no se puede sacar del marco ni alejar más de lo que lo cubre
        assertArrayEquals(intArrayOf(0, 0, 100, 100), Profiles.source(Profiles.move(c, .2f, 0f, 0f, 999f, 999f, 200, 100, 50f, 50f), 200, 100, 50f, 50f))
        assertArrayEquals(intArrayOf(100, 0, 100, 100), Profiles.source(Profiles.move(c, 1f, 0f, 0f, -999f, -999f, 200, 100, 50f, 50f), 200, 100, 50f, 50f))
    }
}
