package com.cinelocal.android.core

import kotlinx.serialization.Serializable

// Los premios de un título o de una persona (src/main/awards.js en el servidor) y cómo se leen (src/renderer/awards.js)

/** El título por el que se lo dieron a una persona, con su número de TMDB ([m], película; [s], serie) si se sabe */
@Serializable data class AwardWork(val t: String = "", val m: Int? = null, val s: Int? = null) {
    val type get() = if (m != null) "movie" else "series"
    val tmdb get() = m ?: s
}
/** [c]: la categoría (vacía en los festivales); [y]: el año; [p]: quién lo recogió; [w]: por qué título (en las personas) */
@Serializable data class AwardItem(val c: String = "", val y: Int? = null, val p: List<String> = emptyList(), val w: AwardWork? = null)
@Serializable data class AwardGroup(val k: String = "", val won: List<AwardItem> = emptyList(), val nom: List<AwardItem> = emptyList())

object Awards {
    private val NAMES = mapOf(
        "oscar" to ("Óscar" to "Óscar"), "goya" to ("Goya" to "Goyas"), "palma" to ("Palma de Oro" to "Palma de Oro"), "leon" to ("León de Oro" to "León de Oro"),
        "oso" to ("Oso de Oro" to "Oso de Oro"), "globo" to ("Globo de Oro" to "Globos de Oro"), "bafta" to ("BAFTA" to "BAFTA"), "emmy" to ("Emmy" to "Emmy")
    )
    private val FESTIVALS = mapOf("palma" to "Festival de Cannes", "leon" to "Festival de Venecia", "oso" to "Festival de Berlín")

    fun known(k: String) = k in NAMES
    fun name(k: String) = NAMES[k]?.first ?: k
    fun festival(k: String) = FESTIVALS[k]

    /** Los que se conocen, con los ganados delante */
    fun sorted(l: List<AwardGroup>) = l.filter { known(it.k) && (it.won.isNotEmpty() || it.nom.isNotEmpty()) }.sortedBy { it.won.isEmpty() }

    /** «4 Óscar», «Palma de Oro» */
    fun count(k: String, n: Int) = (if (n > 1) "$n " else "") + (NAMES[k]?.let { if (n > 1) it.second else it.first } ?: k)
    fun noms(n: Int) = if (n == 1) "1 nominación" else "$n nominaciones"

    /** El número junto al icono: los ganados o, sin ninguno, las nominaciones */
    fun number(g: AwardGroup) = g.won.size.takeIf { it > 0 } ?: if (festival(g.k) != null) 1 else g.nom.size

    /** «4 Óscar», «Palma de Oro: en la competición», «Goya: 3 nominaciones» */
    fun label(g: AwardGroup) = when {
        g.won.isNotEmpty() -> count(g.k, g.won.size)
        festival(g.k) != null -> "${name(g.k)}: en la competición"
        else -> "${name(g.k)}: ${noms(g.nom.size)}"
    }

    /** El rótulo de cada premio en el detalle */
    fun title(g: AwardGroup) = when {
        g.won.isNotEmpty() -> count(g.k, g.won.size)
        festival(g.k) != null -> name(g.k)
        else -> "${name(g.k)} · ${noms(g.nom.size)}"
    }

    /** El año del título de un premio: sólo si todos los ganados son del mismo (si no, va en cada línea) */
    fun year(g: AwardGroup): Int? = g.won.mapNotNull { it.y }.distinct().singleOrNull()

    /** «Mejor película · A, B y C» (con el año si los ganó en varios) */
    fun line(g: AwardGroup, w: AwardItem): String {
        val fest = festival(g.k)
        val many = g.won.mapNotNull { it.y }.distinct().size > 1
        return w.c.ifEmpty { fest.orEmpty() } + (if (many && w.y != null) ", ${w.y}" else "") + (if (w.p.isNotEmpty() && fest == null) " · " + join(w.p) else "")
    }

    /** «También nominada: fotografía y montaje»; en las series, la misma categoría de varios años va una vez */
    fun nominated(g: AwardGroup): String? {
        if (festival(g.k) != null) return if (g.won.isNotEmpty()) null else "En la competición" + (g.nom.firstOrNull()?.y?.let { ", $it" } ?: "")
        val cats = g.nom.map { it.c.replace(Regex("^Mejor(es)? "), "").replace(Regex("^director$"), "dirección") }.filter { it.isNotEmpty() }.distinct()
        return if (cats.isEmpty()) null else (if (g.won.isNotEmpty()) "También nominada: " else "Nominada: ") + join(cats)
    }

    /** Lo de una persona en una línea: «Mejor dirección, 1994» */
    fun personLine(g: AwardGroup, w: AwardItem) = listOfNotNull(w.c.ifEmpty { festival(g.k) }, w.y?.toString()).joinToString(", ")

    /** Las nominaciones de una persona, por categorías en el orden en que llegan */
    fun byCategory(g: AwardGroup): List<Pair<String, List<AwardItem>>> = g.nom.groupBy { it.c.ifEmpty { "En la competición" } }.toList()

    fun join(l: List<String>) = if (l.size > 1) l.dropLast(1).joinToString(", ") + " y " + l.last() else l.firstOrNull().orEmpty()
}
