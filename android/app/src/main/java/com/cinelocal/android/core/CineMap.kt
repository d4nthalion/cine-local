package com.cinelocal.android.core

import kotlinx.serialization.Serializable
import java.util.Locale

// El mapa del cine del perfil: de qué países son las películas vistas (server/profile.js). El dibujo, en assets/world.json

@Serializable data class CountryCount(val c: String = "", val n: Int = 0)
/** [pending]: películas de las que aún no se sabe el país (el servidor lo está mirando) */
@Serializable data class MapSummary(val countries: List<CountryCount> = emptyList(), val pending: Int = 0)
@Serializable data class MapFilm(val tmdb: Int = 0, val title: String = "", val year: Int? = null, val poster: String? = null, val c: List<String> = emptyList()) {
    fun entry() = ProfileEntry("movie:$tmdb", tmdb, null, "movie", title, year, poster)
}
@Serializable data class FullMap(
    val user: String = "", val name: String = "", val photo: String? = null, val mine: Boolean = false,
    val countries: List<CountryCount> = emptyList(), val pending: Int = 0, val films: List<MapFilm> = emptyList(),
    /** en el propio: de qué países es cada película de la biblioteca (número de TMDB → países) */
    val library: Map<String, List<String>> = emptyMap()
)

object CineMap {
    private val STEPS = listOf(1, 3, 10, 25, 60)
    val LEGEND = listOf("1–2", "3–9", "10–24", "25–59", "60 o más")
    fun level(n: Int) = STEPS.count { n >= it }

    private val ES = Locale.forLanguageTag("es-ES")
    private val OWN = mapOf("HK" to "Hong Kong", "MO" to "Macao", "PS" to "Palestina", "XK" to "Kosovo", "CZ" to "Chequia", "CD" to "R. D. del Congo", "CG" to "Congo")
    fun name(c: String) = OWN[c] ?: Locale("", c).getDisplayCountry(ES).ifEmpty { c }

    fun countries(n: Int) = if (n == 1) "1 país" else "$n países"
    fun pending(n: Int) = "Aún no se sabe de qué país " + (if (n == 1) "es 1 película" else "son $n películas") + ": se está mirando."

    /** Lo que hay sin ver en la biblioteca, por países */
    fun unseen(m: FullMap, titles: List<Title>, watched: (Title) -> Boolean): Map<String, List<Title>> {
        val seen = m.films.mapTo(HashSet()) { it.tmdb }
        val out = LinkedHashMap<String, MutableList<Title>>()
        for (t in titles) {
            val id = t.meta?.tmdbId ?: continue
            if (!t.isMovie || id in seen || watched(t)) continue
            m.library[id.toString()].orEmpty().forEach { out.getOrPut(it) { mutableListOf() } += t }
        }
        return out
    }
    /** Los países de los que no ha visto nada y tiene algo, del que más al que menos */
    fun toDiscover(m: FullMap, unseen: Map<String, List<Title>>): List<Pair<String, Int>> {
        val has = m.countries.mapTo(HashSet()) { it.c }
        return unseen.filterKeys { it !in has }.map { it.key to it.value.size }.sortedByDescending { it.second }
    }
}
