package com.cinelocal.android.core

import kotlinx.serialization.Serializable
import java.util.Locale

/**
 * Tu nota de un título, como la guarda CineLocal Server (server/ratings.js): estrellas (½ a 5), de 0 a 100 o detallada
 * (la personal de 0 a 10 y unos aspectos). [v] es siempre la nota de 0 a 100, para enseñarla en la escala de cada uno.
 */
@Serializable
data class Rating(
    val mode: String = "stars", val v: Double = 0.0, val stars: Double? = null, val score: Double? = null,
    val personal: Double? = null, val aspects: Map<String, Double> = emptyMap()
) {
    /** ★★★★½ · 87 · 8,7 */
    fun show(scale: String): String = when (scale) {
        "score" -> "${Math.round(v)}"
        "detail" -> String.format(Locale("es", "ES"), "%.1f", v / 10)
        else -> Letterboxd.stars(Math.round(v / 10).coerceAtLeast(1) / 2.0)
    }

    companion object {
        /** Una nota nueva en la manera de puntuar [mode], con su [v] calculada (los aspectos se conservan) */
        fun of(mode: String, value: Double, aspects: Map<String, Double> = emptyMap()): Rating = when (mode) {
            "score" -> Rating("score", value, score = value)
            "detail" -> Rating("detail", if (aspects.isEmpty()) value * 10 else 5 * value + 5 * aspects.values.average(), personal = value, aspects = aspects)
            else -> Rating("stars", value * 20, stars = value)
        }
    }
}
