package com.cinelocal.android.core

import java.text.Normalizer
import java.util.Locale

/**
 * El nombre de una versión de una película («En color», «Extendida»…) según el nombre del archivo: la misma lógica que
 * src/renderer/versions.js, para proponerlo al descargar o colocar con aMule algo que ya se tiene.
 */
object Editions {
    private val ACCENTS = Regex("[\\u0300-\\u036f]")
    private val OTHER = Regex("[^\\p{L}\\p{N}&]+")

    /** minúsculas, sin acentos y sólo con letras, números y «&» («Director's.Cut» → «director s cut») */
    fun norm(s: String?): String = Normalizer.normalize(s.orEmpty().lowercase(Locale.ROOT), Normalizer.Form.NFD)
        .replace(ACCENTS, "").replace(OTHER, " ").trim()

    // cómo se llama cada versión y cómo la nombran los archivos (ya pasados por norm)
    private val EDITIONS = listOf(
        "Montaje del director" to "director s cut|directors cut|director cut|(?:montaje|version|corte) del director",
        "Montaje final" to "the final cut|final cut|montaje final",
        "Extendida" to "(?:version |edicion |montaje )?(?:extended|extendid[ao])(?: cut| edition| version)?",
        "De cines" to "theatrical(?: cut| edition| version)?|(?:version|montaje) de cines?|version cinematografica",
        "Sin censura" to "unrated|uncut|uncensored|(?:version )?sin censura",
        "Edición especial" to "special edition|edicion especial",
        "Redux" to "redux",
        "Remasterizada" to "remaster|remastered|remasterizad[ao]|restored|restaurad[ao]",
        "IMAX" to "imax(?: edition)?",
        "Open Matte" to "open matte",
        "3D" to "3d",
        "Blanco y negro" to "(?:version )?(?:en )?blanco y negro|black (?:and |& )?white|black (?:and |& )?chrome|b ?& ?n|b ?& ?w|byn|bn|bw",
        "En color" to "(?:version )?(?:en )?color|colorized|colou?rised|colorizad[ao]|coloread[ao]",
        "Disco 1" to "(?:cd|disc|disco) ?1",
        "Disco 2" to "(?:cd|disc|disco) ?2"
    )
    private val FIND = EDITIONS.map { (label, re) -> label to Regex("(?:^| )(?:$re)(?= |$)") }
    private const val QUALITY = "2160p|4k|uhd|1080[pi]|720p|576p|480p"
    private val TRAILING = Regex("(?:^| )(?:" + EDITIONS.joinToString("|") { it.second } + "|$QUALITY|version)$")
    private val QUALITY_RE = Regex("(?:^| )($QUALITY)(?= |$)")
    private val UNTIL_YEAR = Regex("^.+? (?:19|20)\\d{2}(?= |$)")
    private val BRACKETS = Regex("[(\\[]([^)\\]]*)[)\\]]")

    /** El título sin el nombre de la versión del final («Que bello es vivir en color» → «que bello es vivir») */
    fun strip(title: String?): String {
        var s = norm(title)
        while (true) {
            val next = s.replace(TRAILING, "").trim()
            if (next == s) return s
            s = next
        }
    }

    /** Lo que hay en el nombre detrás del título: ahí se busca la versión, no en el título («Color Out of Space») */
    private fun tail(name: String, titles: List<String>): String {
        val n = norm(name)
        titles.map(::norm).filter { it.isNotEmpty() && (n == it || n.startsWith("$it ")) }.maxByOrNull { it.length }
            ?.let { return n.substring(it.length).trim() }
        // con otro título (otro idioma): lo de detrás del año y lo que va entre paréntesis o corchetes
        UNTIL_YEAR.find(n)?.let { return n.substring(it.value.length).trim() }
        val own = BRACKETS.findAll(name).joinToString(" ") { norm(it.groupValues[1]) }.trim()
        return own.ifEmpty { n.substring(strip(n).length.coerceAtMost(n.length)).trim() }
    }

    private fun quality(name: String): String = when (val q = QUALITY_RE.find(norm(name))?.groupValues?.get(1)) {
        null -> ""
        "2160p", "4k", "uhd" -> "4K"
        else -> q
    }

    /** El nombre de la versión que dice un archivo o, si no dice ninguna, su calidad; "" si nada */
    fun of(name: String, titles: List<String> = emptyList()): String {
        val base = name.replace(Regex("\\.[a-z0-9]{2,4}$", RegexOption.IGNORE_CASE), "")
        val t = tail(base, titles)
        return FIND.filter { it.second.containsMatchIn(t) }.joinToString(" · ") { it.first }.ifEmpty { quality(base) }
    }

    /** Una película que ya tienes con el título de [fileName], por si es otra versión; null si es un episodio o no hay */
    fun sameMovie(fileName: String, titles: List<Title>): Title? {
        val base = if (NameParser.isVideo(fileName)) NameParser.baseName(fileName) else fileName
        if (NameParser.parseEpisode(base, null) != null) return null
        val guess = NameParser.parseName(base)
        val name = strip(guess.title)
        if (name.isEmpty()) return null
        return titles.firstOrNull { t ->
            val y = t.year
            t.isMovie && t.meta != null && (guess.year == null || y == null || kotlin.math.abs(y - guess.year) <= 1) &&
                listOf(t.name, t.meta.originalTitle, t.item.title).any { !it.isNullOrBlank() && strip(it) == name }
        }
    }
}
