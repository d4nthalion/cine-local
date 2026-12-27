package com.cinelocal.android.ui

import com.cinelocal.android.core.Episode
import com.cinelocal.android.core.EpisodeMeta
import com.cinelocal.android.core.LbEntry
import com.cinelocal.android.core.Meta
import com.cinelocal.android.core.NameParser
import com.cinelocal.android.core.PlayQueue
import com.cinelocal.android.core.Progress
import com.cinelocal.android.core.Title
import java.time.LocalDate
import java.time.temporal.ChronoUnit

// Misma lógica que las funciones equivalentes de src/renderer/app.js

enum class SeriesMode { START, RESUME, NEXT, DONE }
data class SeriesState(val ep: Episode, val mode: SeriesMode, val at: Long, val p: Progress? = null)

/**
 * Episodios vistos por temporada y número: un episodio cuenta como visto si se ha visto cualquiera de sus versiones
 * (dos archivos del mismo episodio, p. ej. en distinta calidad)
 */
fun seenEpisodes(t: Title, progress: Map<String, Progress>): Set<Pair<Int, Int>> =
    t.item.episodes.filter { progress[it.path]?.watched == true }.mapTo(HashSet()) { it.season to it.episode }

/** Los archivos de un episodio (todas sus versiones) */
fun episodePaths(t: Title, e: Episode): List<String> = t.item.episodes.filter { it.season == e.season && it.episode == e.episode }.map { it.path }

/** Para una serie: episodio a reproducir y estado */
fun seriesState(t: Title, progress: Map<String, Progress>): SeriesState {
    val eps = t.item.episodes
    var last: Episode? = null
    var lastAt = 0L
    for (e in eps) {
        val p = progress[e.path]
        if (p != null && p.at > lastAt) { lastAt = p.at; last = e }
    }
    if (last == null) return SeriesState(eps.first(), SeriesMode.START, 0)
    val p = progress.getValue(last.path)
    if (!p.watched && p.pos > 0) return SeriesState(last, SeriesMode.RESUME, lastAt, p)
    val idx = eps.indexOf(last)
    val seen = seenEpisodes(t, progress)
    val next = eps.drop(idx + 1).firstOrNull { (it.season to it.episode) !in seen }
    if (next != null) return SeriesState(next, SeriesMode.NEXT, lastAt)
    return SeriesState(eps.first(), SeriesMode.DONE, lastAt)
}

/**
 * Sin conexión con el PC, el episodio que de verdad reproducirá el botón principal (el mismo criterio que
 * [PlayQueue.start] en el reproductor): si el de [st] no está descargado, el siguiente descargado.
 */
fun offlineSeriesState(t: Title, st: SeriesState, progress: Map<String, Progress>, isLocal: (String) -> Boolean): SeriesState {
    val eps = t.item.episodes
    val req = eps.indexOf(st.ep)
    val i = PlayQueue.start(eps.map { it.path }, req, explicit = false, isMovie = false, isLocal = isLocal, reachable = { false }).index
    if (i == null || i == req) return st
    val p = progress[eps[i].path]
    return if (p != null && !p.watched && p.pos > 0) SeriesState(eps[i], SeriesMode.RESUME, st.at, p)
    else SeriesState(eps[i], SeriesMode.START, st.at)
}

data class ContinueEntry(val title: Title, val at: Long, val p: Progress?, val ep: Episode?)

/** hidden: los quitados a mano (id → cuándo); no salen hasta que se ve algo suyo después de quitarlos */
fun continueList(titles: List<Title>, progress: Map<String, Progress>, hidden: Map<String, Long> = emptyMap()): List<ContinueEntry> {
    val out = mutableListOf<ContinueEntry>()
    fun shown(t: Title, at: Long): Boolean = (hidden[t.id] ?: return true) < at
    for (t in titles) {
        if (t.isMovie) {
            val p = progress[t.item.path]
            if (p != null && !p.watched && p.pos > 30 && shown(t, p.at)) out += ContinueEntry(t, p.at, p, null)
        } else if (t.item.episodes.isNotEmpty()) {
            val st = seriesState(t, progress)
            if ((st.mode == SeriesMode.RESUME || st.mode == SeriesMode.NEXT) && shown(t, st.at)) out += ContinueEntry(t, st.at, st.p, st.ep)
        }
    }
    return out.sortedByDescending { it.at }
}

enum class Sort(val label: String) { ADDED("Añadido recientemente"), TITLE("Título"), YEAR("Año"), RATING("Valoración"), MINE("Mi nota (Letterboxd)") }

fun sortTitles(list: List<Title>, sort: Sort, lb: Map<Int, LbEntry> = emptyMap()): List<Title> = when (sort) {
    Sort.TITLE -> list.sortedWith(compareBy(NameParser.naturalOrder) { it.name })
    Sort.YEAR -> list.sortedByDescending { it.year ?: 0 }
    Sort.RATING -> list.sortedByDescending { it.meta?.rating ?: 0.0 }
    Sort.ADDED -> list.sortedByDescending { it.item.added }
    // tu nota primero; sin nota, las que te gustaron; después el resto por valoración de TMDB
    Sort.MINE -> list.sortedWith(
        compareByDescending<Title> { lbOf(it, lb)?.film?.rating ?: 0.0 }
            .thenByDescending { lbOf(it, lb)?.film?.liked == true }
            .thenByDescending { it.meta?.rating ?: 0.0 }
    )
}

/** Datos de Letterboxd de una película de la biblioteca */
fun lbOf(t: Title, lb: Map<Int, LbEntry>): LbEntry? = if (t.isMovie) t.meta?.tmdbId?.let { lb[it] } else null

/** Watchlist de Letterboxd en su orden, con la película de la biblioteca si ya la tienes */
fun watchlistEntries(entries: List<LbEntry>, titles: List<Title>): List<Pair<LbEntry, Title?>> {
    val owned = titles.filter { it.isMovie && it.meta?.tmdbId != null }.associateBy { it.meta!!.tmdbId }
    return entries.filter { it.film.watchlist }.sortedBy { it.film.wlOrder ?: Int.MAX_VALUE }
        .map { it to it.tmdbId?.let { id -> owned[id] } }
}

private val MONTHS = listOf("enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre")

/** "2024-01-28" -> "28 de enero de 2024" */
fun fmtDate(iso: String): String {
    val p = iso.take(10).split('-').mapNotNull { it.toIntOrNull() }
    return if (p.size == 3 && p[1] in 1..12) "${p[2]} de ${MONTHS[p[1] - 1]} de ${p[0]}" else iso
}

private val MONTHS_SHORT = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")

/** "2024-01-28" -> "28 ene 2024" */
fun fmtDateShort(iso: String): String {
    val p = iso.take(10).split('-').mapNotNull { it.toIntOrNull() }
    return if (p.size == 3 && p[1] in 1..12) "${p[2]} ${MONTHS_SHORT[p[1] - 1]} ${p[0]}" else iso
}

/** Un episodio con fecha de hoy en adelante que no está en la biblioteca; episode null: temporada anunciada sin episodios aún */
data class ComingEpisode(val season: Int, val episode: Int?, val date: String, val meta: EpisodeMeta? = null) {
    val label get() = if (episode == null) "Temporada $season" else "T$season:E$episode"
}

/** Los que faltan por salir, por fecha: los de las temporadas que hay y los de la que viene (como comingEpisodes de app.js) */
fun comingEpisodes(m: Meta?, episodes: List<Episode>, today: String = LocalDate.now().toString()): List<ComingEpisode> {
    if (m == null) return emptyList()
    val have = episodes.flatMapTo(HashSet()) { e -> (e.episode..(e.episodeEnd ?: e.episode)).map { e.season to it } }
    val out = mutableListOf<ComingEpisode>()
    fun add(season: Int, eps: Map<Int, EpisodeMeta>) = eps.forEach { (n, em) ->
        val d = em.airDate?.take(10).orEmpty()
        if (d >= today && (season to n) !in have) out += ComingEpisode(season, n, d, em)
    }
    m.seasons.forEach { (s, x) -> if (s > 0) add(s, x.episodes) }
    m.coming?.takeIf { it.season !in m.seasons }?.let { c ->
        add(c.season, c.episodes)
        val d = c.airDate?.take(10).orEmpty()
        if (c.episodes.isEmpty() && d >= today) out += ComingEpisode(c.season, null, d)
    }
    return out.sortedWith(compareBy({ it.date }, { it.season }, { it.episode ?: 0 }))
}

/** «hoy», «mañana» o «en 9 días» */
fun inDays(iso: String, today: LocalDate = LocalDate.now()): String {
    val n = runCatching { ChronoUnit.DAYS.between(today, LocalDate.parse(iso)) }.getOrNull() ?: return ""
    return if (n <= 0) "hoy" else if (n == 1L) "mañana" else "en $n días"
}

private val WEEKDAYS = listOf("lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo")

/** «domingo, 3 de enero» (con el año si no es dentro de unos meses) */
fun airDay(iso: String, today: LocalDate = LocalDate.now()): String {
    val d = runCatching { LocalDate.parse(iso) }.getOrNull() ?: return iso
    return "${WEEKDAYS[d.dayOfWeek.value - 1]}, ${d.dayOfMonth} de ${MONTHS[d.monthValue - 1]}" + if (ChronoUnit.DAYS.between(today, d) > 300) " de ${d.year}" else ""
}

/** Lo de la cabecera de la ficha: qué sale, qué día y cuánto falta (o los que salgan ese mismo día); null si nada */
data class NextAir(val title: String, val what: String, val day: String, val left: String)
fun nextAir(all: List<ComingEpisode>, today: LocalDate = LocalDate.now()): NextAir? {
    val a = all.firstOrNull() ?: return null
    val same = all.filter { it.date == a.date && it.season == a.season }
    val z = same.last()
    return NextAir(
        if (a.episode == null) "Próxima temporada" else if (same.size > 1) "Próximos episodios" else "Próximo episodio",
        a.label + if (z.episode != a.episode) "-${z.episode}" else "", airDay(a.date, today), inDays(a.date, today)
    )
}

fun allGenres(list: List<Title>): List<Pair<String, Int>> =
    list.flatMap { it.meta?.genres.orEmpty() }.groupingBy { it }.eachCount().toList().sortedByDescending { it.second }

fun isWatched(t: Title, progress: Map<String, Progress>): Boolean =
    if (t.isMovie) progress[t.item.path]?.watched == true
    else t.item.episodes.isNotEmpty() && seenEpisodes(t, progress).let { seen -> t.item.episodes.all { (it.season to it.episode) in seen } }

fun epMeta(t: Title, e: Episode): EpisodeMeta? = t.meta?.seasons?.get(e.season)?.episodes?.get(e.episode)

// TMDB devuelve el nombre genérico en inglés ("Season 1", "Episode 3", "Specials") cuando no está traducido
private val GENERIC_SEASON = Regex("""^(season|series|temporada|staffel|saison|stagione)\s*\d+$|^(specials|especiales)$""", RegexOption.IGNORE_CASE)
private val GENERIC_EPISODE = Regex("""^(episode|episodio|cap[ií]tulo|folge|épisode)\s*\d+$""", RegexOption.IGNORE_CASE)

/** "Temporada 2", o el nombre propio de la temporada si TMDB tiene uno de verdad */
fun seasonLabel(t: Title, s: Int): String =
    t.meta?.seasons?.get(s)?.name?.trim()?.takeIf { it.isNotEmpty() && !GENERIC_SEASON.matches(it) }
        ?: if (s == 0) "Especiales" else "Temporada $s"

/** Nombre del capítulo, o null si TMDB solo tiene el genérico ("Episode 3") */
val EpisodeMeta?.title: String?
    get() = this?.name?.trim()?.takeIf { it.isNotEmpty() && !GENERIC_EPISODE.matches(it) }

fun fraction(p: Progress?): Float = if (p == null || p.dur <= 0) 0f else (p.pos / p.dur).toFloat().coerceIn(0f, 1f)

fun fmtRuntime(min: Int?): String {
    if (min == null || min <= 0) return ""
    val h = min / 60
    val m = min % 60
    return if (h > 0) (if (m > 0) "$h h $m min" else "$h h") else "$m min"
}

fun fmtLeft(sec: Double): String {
    val m = Math.round(sec / 60).toInt()
    return if (m >= 60) "Quedan ${m / 60} h ${m % 60} min" else "Quedan ${maxOf(1, m)} min"
}

fun fmtClock(ms: Long): String {
    val s = (ms / 1000).coerceAtLeast(0)
    val h = s / 3600
    val m = (s % 3600) / 60
    val sec = s % 60
    return if (h > 0) "%d:%02d:%02d".format(h, m, sec) else "%d:%02d".format(m, sec)
}

/** "2019 · 2 h 12 min · 16 · ★ 7.8" */
fun metaLine(t: Title): String {
    val m = t.meta
    val parts = mutableListOf<String>()
    t.year?.let { y -> parts += if (m?.endYear != null && m.endYear != y) "$y–${m.endYear}" else "$y" }
    if (t.isMovie) fmtRuntime(m?.runtime).takeIf { it.isNotEmpty() }?.let { parts += it }
    else {
        val n = t.item.seasons.size
        parts += if (n == 1) "1 temporada" else "$n temporadas"
    }
    m?.certification?.let { parts += it }
    m?.rating?.let { parts += "★ $it" }
    return parts.joinToString("  ·  ")
}
