package com.cinelocal.android.core

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonPrimitive
import java.time.LocalDate
import java.time.temporal.ChronoUnit

// Las galas de los Óscar, Globos de Oro y BAFTA (src/main/galas.js en el servidor) y cómo se leen (src/renderer/galas.js)

/** Un título de la gala: [t] como sale en ella, [n] el de TMDB, [o] su carátula y [m] o [s] su número (película o serie) */
@Serializable data class GalaWork(val t: String = "", val n: String? = null, val m: Int? = null, val s: Int? = null, val o: String? = null, val y: Int? = null) {
    val type get() = if (s != null) "series" else "movie"
    val tmdb get() = m ?: s
    val title get() = n ?: t
    fun poster(size: String = "w342") = o?.let { "https://image.tmdb.org/t/p/$size$it" }
    fun entry(title: String = this.title): ListEntry? = tmdb?.let { ListEntry("$type:$it", it, null, type, title, y, poster()) }
}
/** Un candidato: [w] = 1 si ganó, [f] sus títulos (posiciones en works), [who] [[nombre, id?]] */
@Serializable data class GalaNominee(val w: Int = 0, val f: List<Int> = emptyList(), val who: List<JsonArray> = emptyList(), val song: String? = null, val land: String? = null) {
    val won get() = w == 1
    val people: List<GalaPerson> get() = who.mapNotNull { a ->
        a.getOrNull(0)?.jsonPrimitive?.contentOrNull?.let { GalaPerson(it, a.getOrNull(1)?.jsonPrimitive?.intOrNull) }
    }
}
data class GalaPerson(val name: String, val id: Int?)
/** [k]: main (las de película), who (de personas), song, intl o nada */
@Serializable data class GalaCategory(val c: String = "", val k: String = "", val n: List<GalaNominee> = emptyList())
@Serializable data class Gala(
    val award: String = "oscar", val year: String = "", val n: Int = 0, val years: List<String> = emptyList(),
    /** fechas de la gala, las nominaciones y la criba */
    val gala: String? = null, val noms: String? = null, val criba: String? = null,
    /** fin (con ganadores), noms, criba o nada */
    val state: String = "", val cats: List<GalaCategory> = emptyList(), val works: List<GalaWork> = emptyList(),
    /** [título, nominaciones, ganados], de más a menos */
    val count: List<List<Int>> = emptyList()
)

data class GalaStep(val name: String, val date: String?, val done: Boolean, val note: String)

object Galas {
    val NAMES = linkedMapOf("oscar" to "Óscar", "globo" to "Globos de Oro", "bafta" to "BAFTA")

    /** ¿Tiene página la gala de este premio? */
    fun has(award: String) = award in NAMES

    /** «1930-2» (hubo dos ese año) → «1930 (2.ª)» */
    fun year(y: String) = y.replace(Regex("-2$"), " (2.ª)")

    fun day(iso: String) = runCatching { LocalDate.parse(iso).let { "${it.dayOfMonth} de ${Profiles.MONTHS[it.monthValue - 1]}" } }.getOrDefault(iso)
    fun date(iso: String) = runCatching { day(iso) + " de ${LocalDate.parse(iso).year}" }.getOrDefault(iso)
    fun left(iso: String, today: LocalDate = LocalDate.now()): Long? = runCatching { ChronoUnit.DAYS.between(today, LocalDate.parse(iso)) }.getOrNull()
    private fun wait(n: Long?) = when { n == null || n < 0 -> ""; n == 0L -> "Hoy"; n == 1L -> "Mañana"; else -> "Faltan $n días" }

    /** «98.ª edición · 15 de marzo de 2026 · cine de 2025» */
    fun sub(g: Gala): String {
        val film = (g.year.take(4).toIntOrNull() ?: 0) - 1
        return listOfNotNull(
            "${g.n}.ª edición", g.gala?.takeIf { g.state == "fin" }?.let(::date),
            if (film >= 1934) (if (g.award == "globo" && film > 1955) "cine y televisión" else "cine") + " de $film" else null
        ).joinToString(" · ")
    }

    /** Las fechas de una gala que aún no ha sido: la criba, las nominaciones y la gala, con lo que falta */
    fun steps(g: Gala, today: LocalDate = LocalDate.now()): List<GalaStep> {
        val gl = g.gala?.let { left(it, today) }
        if (g.state == "fin" || gl == null || gl < -3) return emptyList()
        val noms = g.state == "noms"
        val nl = g.noms?.let { left(it, today) }
        return buildList {
            g.criba?.let { add(GalaStep("Primera criba", it, true, if (g.state == "criba") "Ya publicada: ${g.cats.size} categorías" else "")) }
            if (noms || g.noms != null) add(GalaStep("Nominaciones", g.noms, noms, if (noms) "Ya publicadas" else if (nl != null && nl <= 0) "A la espera de la lista" else wait(nl)))
            add(GalaStep("Gala", g.gala, false, if (gl < 0) "A la espera de los ganadores" else wait(gl)))
        }
    }

    /** Las de la película entera delante (con sus carátulas grandes) y las demás detrás */
    fun split(g: Gala): Pair<List<GalaCategory>, List<GalaCategory>> = g.cats.partition { c -> c.k == "main" && c.n.any { it.f.isNotEmpty() } }

    /** Los candidatos, con quien ganó delante */
    fun ordered(c: GalaCategory) = c.n.sortedByDescending { it.w }

    /** A qué página va una persona de esta categoría: directing, writing, acting o ninguna */
    fun role(c: GalaCategory): String? = when {
        Regex("dirección(?! artística| de producción)").containsMatchIn(c.c) -> "director"
        Regex("guion|argumento").containsMatchIn(c.c) -> "writer"
        c.k == "who" -> "actor"
        else -> null
    }

    /** Lo que manda en cada candidato: la persona (interpretación y dirección), la canción o, en lo demás, la película */
    fun lines(e: GalaNominee, c: GalaCategory, title: (Int) -> String): Pair<String, String> {
        val films = e.f.joinToString(", ", transform = title); val who = e.people.joinToString(", ") { it.name }
        return when {
            c.k == "song" && e.song != null -> "«${e.song}»" to films
            c.k == "who" && who.isNotEmpty() -> who to films
            c.k == "intl" && e.land != null -> films.ifEmpty { who } to e.land
            films.isNotEmpty() -> films to who
            else -> who to ""
        }
    }

    data class Film(val work: Int, val noms: Int, val won: Int, val cats: List<String>)
    /** «Por películas»: cuántas nominaciones tuvo cada una y qué ganó */
    fun films(g: Gala): List<Film> = g.count.filter { it.size >= 3 && it[1] > 0 && it[0] in g.works.indices }.map { (i, n, w) ->
        Film(i, n, w, g.cats.filter { c -> c.n.any { it.won && i in it.f } }.map { c -> c.c.replace(Regex("^Mejor(es)? "), "").replaceFirstChar(Char::uppercase) })
    }
}
