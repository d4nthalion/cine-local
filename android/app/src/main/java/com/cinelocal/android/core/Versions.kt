package com.cinelocal.android.core

import kotlinx.serialization.Serializable

/** Una versión de una película (extendida, en color, en blanco y negro…): su archivo y el nombre que le da el servidor */
@Serializable
data class MovieVersion(
    val id: String,
    val path: String,
    val fileName: String = "",
    val label: String = "",
    val size: Long = 0,
    val subs: List<SubFile> = emptyList()
)

/**
 * Películas con varias versiones en un solo título (las junta CineLocal Server; ver src/renderer/versions.js).
 *
 * En la ruta de la película va el progreso de la versión que cuenta: si es la de otro archivo, con [Progress.v] (su
 * versión) y [Progress.own] (el del archivo de esa ruta). Así las carátulas, Continuar viendo… sólo miran esa ruta.
 */
object Versions {

    /** El progreso de un archivo concreto, no el de la película */
    fun own(p: Progress?): Progress? = if (p?.v != null) p.own else p

    /** Sólo lo de cada archivo, sin lo que se ha calculado para las películas */
    fun raw(progress: Map<String, Progress>): Map<String, Progress> =
        if (progress.values.none { it.v != null }) progress
        else progress.mapNotNull { (k, p) -> own(p)?.let { k to it } }.toMap()

    /** La versión que cuenta: la última que se vio; con una ya vista, otra empezada sólo desde los 5 minutos */
    private fun best(item: LibraryItem, progress: Map<String, Progress>): Pair<MovieVersion, Progress>? {
        val all = item.versions.mapNotNull { v -> own(progress[v.path])?.let { v to it } }.sortedByDescending { it.second.at }
        val min = if (all.any { it.second.watched }) 300 else 30
        return all.firstOrNull { it.second.watched || it.second.pos >= min } ?: all.firstOrNull()
    }

    /** [progress] con lo de la película [item] al día, después de cambiar lo de alguno de sus archivos */
    fun refresh(item: LibraryItem, progress: Map<String, Progress>): Map<String, Progress> {
        if (item.versions.isEmpty()) return progress
        val mine = own(progress[item.path])
        val b = best(item, progress)
        val shown = if (b != null && b.first.path != item.path) b.second.copy(v = b.first.id, own = mine) else mine
        return if (shown == null) progress - item.path else progress + (item.path to shown)
    }

    /** La que se reproduce sin elegir ninguna: la que se dejó a medias o la de por defecto (la primera) */
    fun current(item: LibraryItem, progress: Map<String, Progress>): MovieVersion? {
        val p = progress[item.path]
        val half = if (p != null && !p.watched && p.pos > 30) item.versions.firstOrNull { it.id == (p.v ?: item.id) } else null
        return half ?: item.versions.firstOrNull()
    }

    /** El título como si sólo tuviera esa versión: su archivo, su tamaño y sus subtítulos */
    fun only(t: Title, v: MovieVersion?): Title = if (v == null) t else t.copy(
        item = t.item.copy(path = v.path, fileName = v.fileName, size = v.size, subs = v.subs, versions = emptyList(), version = v.label)
    )
}
