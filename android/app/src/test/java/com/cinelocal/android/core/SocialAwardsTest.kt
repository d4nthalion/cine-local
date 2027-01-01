package com.cinelocal.android.core

import kotlinx.serialization.json.Json
import org.junit.Assert.*
import org.junit.Test
import java.time.LocalDate

/** Premios, galas, pistas, mapa del cine, notas y ranking: lo mismo que los tests de la web */
class SocialAwardsTest {
    private val json = Json { ignoreUnknownKeys = true }

    @Test fun premiosDeUnTitulo() {
        val g = AwardGroup("oscar", listOf(AwardItem("Mejor película", 1994, listOf("A", "B", "C")), AwardItem("Mejor guion", 1994)), listOf(AwardItem("Mejor director"), AwardItem("Mejor fotografía")))
        assertEquals("2 Óscar", Awards.title(g)); assertEquals(1994, Awards.year(g))
        assertEquals("Mejor película · A, B y C", Awards.line(g, g.won[0]))
        assertEquals("También nominada: dirección y fotografía", Awards.nominated(g))
        val palma = AwardGroup("palma", nom = listOf(AwardItem("", 2001)))
        assertEquals("En la competición, 2001", Awards.nominated(palma)); assertEquals(1, Awards.number(palma))
        assertEquals(listOf("oscar", "palma"), Awards.sorted(listOf(palma, AwardGroup("raro", g.won), g)).map { it.k })
        assertEquals("Nominada: fotografía", Awards.nominated(AwardGroup("goya", nom = listOf(AwardItem("Mejor fotografía", 2001), AwardItem("Mejor fotografía", 2002)))))
    }

    @Test fun gala() {
        val g = json.decodeFromString<Gala>("""{"award":"oscar","year":"2026","n":98,"years":["2025","2026"],"gala":"2026-03-15","state":"fin",
            "cats":[{"c":"Mejor película","k":"main","n":[{"f":[1]},{"w":1,"f":[0]}]},{"c":"Mejor dirección","k":"who","n":[{"w":1,"f":[0],"who":[["Ana",7]]}]},{"c":"Mejor dirección artística","k":"","n":[{"f":[1],"who":[["Leo"]]}]}],
            "works":[{"t":"Uno","m":10,"o":"/a.jpg"},{"t":"Two","n":"Dos","s":11}],"count":[[0,5,2],[1,3,0]]}""")
        assertEquals("98.ª edición · 15 de marzo de 2026 · cine de 2025", Galas.sub(g))
        val (main, rest) = Galas.split(g); assertEquals(1, main.size); assertEquals(2, rest.size)
        assertEquals(listOf(0), Galas.ordered(main[0])[0].f)
        assertEquals("director", Galas.role(g.cats[1])); assertNull(Galas.role(g.cats[2]))
        assertEquals("Ana" to "Uno", Galas.lines(g.cats[1].n[0], g.cats[1]) { g.works[it].title })
        assertEquals("Dos" to "Leo", Galas.lines(g.cats[2].n[0], g.cats[2]) { g.works[it].title })
        assertEquals(listOf("Película", "Dirección"), Galas.films(g)[0].cats)
        assertEquals("series:11", g.works[1].entry()!!.key); assertEquals(emptyList<GalaStep>(), Galas.steps(g))
        assertEquals("1930 (2.ª)", Galas.year("1930-2"))
        val next = g.copy(state = "noms", gala = "2027-03-14")
        assertEquals("Faltan 72 días", Galas.steps(next, LocalDate.of(2027, 1, 1)).last().note)
    }

    @Test fun mapa() {
        assertEquals(listOf(0, 1, 1, 2, 3, 4, 5), listOf(0, 1, 2, 3, 10, 25, 60).map(CineMap::level))
        assertEquals("España", CineMap.name("ES")); assertEquals("Chequia", CineMap.name("CZ"))
        val m = FullMap(countries = listOf(CountryCount("US", 2)), films = listOf(MapFilm(1, c = listOf("US"))), library = mapOf("1" to listOf("US"), "2" to listOf("FR", "US"), "3" to listOf("JP")))
        fun t(id: Int) = Title(LibraryItem(id = "i$id", type = "movie", path = "p$id", title = "T$id"), Meta(id, "T$id"))
        val un = CineMap.unseen(m, listOf(t(1), t(2), t(3))) { it.id == "i3" }
        assertEquals(setOf("FR", "US"), un.keys); assertEquals(listOf("FR" to 1), CineMap.toDiscover(m, un))
    }

    @Test fun rankingYObjetivo() {
        val r = listOf("a" to "10", "b" to "9", "c" to "9", "d" to "").map { ProfileRank(it.first, g = it.second) }
        assertEquals(false to true, Profiles.tie(r, 1)); assertEquals(false to false, Profiles.tie(r, 3))
        assertEquals("acbd", Profiles.moveTie(r, 1, 1).joinToString("") { it.key }); assertSame(r, Profiles.moveTie(r, 0, 1))
        val goals = listOf(Goal("x", "set"), Goal("v", "count", year = 2026), Goal("n", "count", year = 2027))
        assertEquals("n", Profiles.mainGoal(goals, 2027)!!.id); assertNull(Profiles.mainGoal(goals.take(1), 2027))
        val a = listOf(ProfileAch("film-1", got = true, tier = 1), ProfileAch("film-2", got = true, tier = 2), ProfileAch("film-3", have = 5, need = 10), ProfileAch("noche", have = 1, need = 10))
        assertEquals("film-2" to "film-3", Profiles.best(a).single().let { it.first.id to it.second!!.id })
        assertEquals(listOf("film-3", "noche"), Profiles.left(a).map { it.id })
    }

    @Test fun notasYCompartir() {
        val l = listOf(UserList("l1", "Una", listOf(ListEntry("movie:1", title = "A"), ListEntry("movie:2", title = "B"))))
        val n = Lists.setNote(l, "l1", "movie:2", "  por esto \r\n"); assertEquals("por esto", n[0].items[1].note); assertNull(n[0].items[0].note)
        assertNull(Lists.setNote(n, "l1", "movie:2", " ")[0].items[1].note)
        assertEquals(Lists.MAX_NOTE, Lists.withNote(l[0].items, "movie:1", "x".repeat(999))[0].note!!.length)
        assertEquals("con ana y otros 2", Lists.sharedWith(ListShare(listOf("ana", "leo", "eva")))); assertNull(Lists.sharedWith(ListShare()))
    }

    @Test fun pistas() {
        val i = MediaInfo(listOf(AudioTrack(0, 6, "eng", def = true), AudioTrack(1, 2, "spa")), listOf(SubTrack("i0", "spa", forced = true), SubTrack("i1", "spa"), SubTrack("x0", "eng")))
        assertEquals(TrackPick(1, "i0"), Tracks.auto(i, "spa", "spa", "foreign")); assertEquals(TrackPick(0, "i1"), Tracks.auto(i, "spa", "spa", "foreign", 0))
        assertEquals(TrackPick(1, Tracks.OFF), Tracks.auto(i, "spa", "spa", "off"))
        assertEquals("b", Tracks.find("i1", listOf("a" to null, "x" to 0, "b" to null))); assertEquals("x", Tracks.find("x0", listOf("a" to null, "x" to 0))); assertNull(Tracks.find("i5", listOf("a" to null)))
    }
}
