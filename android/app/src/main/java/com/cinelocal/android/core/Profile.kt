package com.cinelocal.android.core

import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.Serializable
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

// El perfil de un usuario tal como lo da CineLocal Server (server/profile.js) y la lógica de src/renderer/profile.js.

/** Un título del perfil: como los de las listas, con su fondo (y, en el plan del mes, de qué objetivo es) */
@OptIn(kotlinx.serialization.ExperimentalSerializationApi::class)
@Serializable
data class ProfileEntry(
    // el tipo va siempre: el servidor lo mira en las películas de un objetivo
    val key: String = "", val tmdb: Int? = null, val id: String? = null, @EncodeDefault val type: String = "movie", val title: String = "",
    val year: Int? = null, val poster: String? = null, val backdrop: String? = null, val goalTitle: String? = null
) {
    /** El id de TMDB, también cuando sólo viene en la clave («movie:603», en lo último visto) */
    val tmdbId: Int? get() = tmdb ?: Regex("^(?:movie|series):(\\d+)$").find(key)?.groupValues?.get(1)?.toIntOrNull()
    fun asList() = ListEntry(tmdbId?.let { "$type:$it" } ?: key, tmdbId, id, type, title, year, poster)
}

/** [watching]: lo que está viendo ahora (sólo en la lista de los demás) */
@Serializable data class ProfileCard(val user: String = "", val name: String = "", val photo: String? = null, val watching: ProfileRecent? = null)
@Serializable data class ProfileStats(val year: Int = 0, val movies: Int = 0, val episodes: Int = 0, val series: Int = 0, val hours: Int = 0, val streak: Int = 0, val total: Int = 0)

/** Algo visto hace poco (los episodios seguidos de un día van juntos: [label] «T2 · E3–E6») */
@Serializable data class ProfileRecent(
    val key: String = "", val type: String = "movie", val item: String? = null, val title: String = "", val year: Int? = null, val poster: String? = null,
    val backdrop: String? = null, val at: Long = 0, val from: String = "cinelocal", val rewatch: Boolean = false, val label: String? = null,
    /** su nota de CineLocal (0 a 100) o, si no, la de Letterboxd en estrellas */
    val score: Double? = null, val rating: Double? = null, val liked: Boolean = false
) { fun entry() = ProfileEntry(key, id = item, type = type, title = title, year = year, poster = poster, backdrop = backdrop) }

@Serializable data class ProfileRank(
    val key: String = "", val type: String = "movie", val tmdb: Int? = null, val id: String? = null, val title: String = "", val year: Int? = null,
    val poster: String? = null, val v: Double = 0.0, val from: String = "cinelocal",
    /** con qué empata: los del mismo se ordenan a mano */
    val g: String = ""
) { fun entry() = ProfileEntry(key, tmdb, id, type, title, year, poster) }

@Serializable data class ProfileShow(val id: String = "", val name: String = "", val count: Int = 0, val ranked: Boolean = false, val items: List<ProfileEntry> = emptyList())
@Serializable data class ProfileDays(val year: Int = 0, val from: String = "", val to: String = "", val minutes: Map<String, Int> = emptyMap())
@Serializable data class ProfileGenre(val name: String = "", val share: Double = 0.0)
@Serializable data class ProfileDecade(val decade: Int = 0, val count: Int = 0)
@Serializable data class ProfilePerson(val name: String = "", val photo: String? = null, val count: Int = 0)
@Serializable data class ProfileYear(val genres: List<ProfileGenre> = emptyList(), val decades: List<ProfileDecade> = emptyList(), val directors: List<ProfilePerson> = emptyList())
@Serializable data class ProfileAch(val id: String = "", val icon: String = "", val name: String = "", val got: Boolean = false, val have: Int = 0, val need: Int = 0, val tier: Int = 0)
@Serializable data class ProfileAffinity(val common: Int = 0, val pct: Int = 0)
@Serializable data class ProfileWrapped(val id: String = "", val name: String = "", val start: String = "", val end: String = "")

@Serializable data class GoalSource(val kind: String = "", val name: String = "")
@Serializable data class GoalMonth(val quota: Int = 0, val done: Int = 0)
/** Cómo va un objetivo. status: done · ahead · ontrack · open · soon · late; items: clave → done · before · todo */
@Serializable data class GoalProgress(
    val done: Int = 0, val total: Int = 0, val before: Int = 0, val items: Map<String, String> = emptyMap(), val doneAt: Long? = null,
    val status: String = "open", val behind: Int = 0, val over: Boolean = false, val month: GoalMonth? = null
) { val fraction get() = if (total > 0) (done.toFloat() / total).coerceIn(0f, 1f) else 0f }
/** Un objetivo: «set» (ver unas películas) o «count» (un reto: tantas películas en un año) */
@Serializable data class Goal(
    val id: String = "", val kind: String = "set", val title: String = "", val items: List<ProfileEntry> = emptyList(), val target: Int = 0, val year: Int = 0,
    val start: String? = null, val deadline: String? = null, val perMonth: Int? = null, val countBefore: Boolean = false, val source: GoalSource? = null,
    val progress: GoalProgress = GoalProgress()
)
/** Lo que toca ver este mes ('AAAA-MM') según los objetivos */
@Serializable data class GoalPlan(val month: String = "", val quota: Int = 0, val done: Int = 0, val items: List<ProfileEntry> = emptyList())

@Serializable
data class Profile(
    val user: String = "", val mine: Boolean = false, val name: String = "", val bio: String = "", val photo: String? = null, val backdrop: String? = null,
    val letterboxd: String = "",
    /** las favoritas van por casillas: null, una vacía. movies5 y series5: con la quinta */
    val movies: List<ProfileEntry?> = emptyList(), val series: List<ProfileEntry?> = emptyList(), val movies5: Boolean = false, val series5: Boolean = false,
    val since: Long? = null, val stats: ProfileStats = ProfileStats(), val recent: List<ProfileRecent> = emptyList(),
    val goals: List<Goal> = emptyList(), val plan: GoalPlan? = null, val yearStats: ProfileYear? = null, val days: ProfileDays? = null,
    val achievements: List<ProfileAch> = emptyList(), val watching: ProfileRecent? = null, val wrapped: List<ProfileWrapped> = emptyList(),
    val affinity: ProfileAffinity? = null, val ranking: List<ProfileRank> = emptyList(), val showcase: List<ProfileShow> = emptyList(),
    /** el ranking son los títulos que ha elegido (si no, sus mejores notas) */
    val rankPicked: Boolean = false,
    /** de qué países es lo que ha visto */
    val map: MapSummary? = null
) {
    val card get() = ProfileCard(user, name.ifEmpty { user }, photo)
    fun favs(type: String) = if (type == "movie") movies else series
    fun slots(type: String) = if (if (type == "movie") movies5 else series5) 5 else 4
    fun withFavs(type: String, list: List<ProfileEntry?>) = if (type == "movie") copy(movies = list) else copy(series = list)
}

/** El ranking en su página; [all]: en el propio, todo lo que tiene nota, para elegir */
@Serializable data class FullRanking(
    val user: String = "", val name: String = "", val photo: String? = null, val mine: Boolean = false, val rankPicked: Boolean = false,
    val ranking: List<ProfileRank> = emptyList(), val all: List<ProfileRank> = emptyList()
)

object Profiles {
    val MONTHS = listOf("enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre")

    /** Las iniciales de quien no tiene foto: «Ana García» → AG */
    fun initials(name: String) = name.split(Regex("[\\s._-]+")).filter { it.isNotEmpty() }.take(2).joinToString("") { it.take(1) }.uppercase().ifEmpty { "?" }

    // ---------------------------------------------------------------- favoritas

    /** La casilla [i] con [e] (null: vacía); los huecos de antes se respetan */
    fun put(list: List<ProfileEntry?>, i: Int, e: ProfileEntry?): List<ProfileEntry?> =
        (list + List(max(0, i + 1 - list.size)) { null }).toMutableList().also { it[i] = e }.dropLastWhile { it == null }

    /** Cambiar dos casillas de sitio */
    fun swap(list: List<ProfileEntry?>, a: Int, b: Int): List<ProfileEntry?> {
        val l = (list + List(max(0, max(a, b) + 1 - list.size)) { null }).toMutableList()
        val x = l[a]; l[a] = l[b]; l[b] = x
        return l.dropLastWhile { it == null }
    }

    // ---------------------------------------------------------------- fechas

    private fun day(at: Long, zone: ZoneId) = Instant.ofEpochMilli(at).atZone(zone).toLocalDate()

    /** «hoy», «ayer», «hace 3 días», «4 mar» o «4 mar 2025» */
    fun ago(at: Long, today: LocalDate = LocalDate.now(), zone: ZoneId = ZoneId.systemDefault()): String {
        val d = day(at, zone)
        val n = today.toEpochDay() - d.toEpochDay()
        return when {
            n <= 0 -> "hoy"
            n == 1L -> "ayer"
            n < 7 -> "hace $n días"
            else -> "${d.dayOfMonth} ${MONTHS[d.monthValue - 1].take(3)}" + if (d.year != today.year) " ${d.year}" else ""
        }
    }

    fun since(at: Long, zone: ZoneId = ZoneId.systemDefault()) = day(at, zone).let { "${MONTHS[it.monthValue - 1]} de ${it.year}" }

    /** «4 de marzo» o, de otro año, «4 de marzo de 2027» */
    fun date(d: LocalDate, today: LocalDate = LocalDate.now()) = "${d.dayOfMonth} de ${MONTHS[d.monthValue - 1]}" + if (d.year != today.year) " de ${d.year}" else ""
    fun date(iso: String, today: LocalDate = LocalDate.now()) = runCatching { date(LocalDate.parse(iso), today) }.getOrDefault(iso)

    // ---------------------------------------------------------------- objetivos

    /** «Al día», «Te faltan 3», «Cumplido el 4 de marzo»… */
    fun status(g: Goal, today: LocalDate = LocalDate.now(), zone: ZoneId = ZoneId.systemDefault()): String = with(g.progress) {
        when (status) {
            "done" -> "Cumplido" + (doneAt?.let { " el " + date(day(it, zone), today) } ?: "")
            "ahead" -> "Adelantado"
            "ontrack" -> "Al día"
            "soon" -> "Empieza el " + date(g.start.orEmpty(), today)
            "late" -> if (over) "Fuera de plazo · faltan $behind" else "Te ${if (behind == 1) "falta" else "faltan"} $behind"
            else -> "Sin plazo"
        }
    }

    /** De dónde sale, la cuota y las fechas: «De «Kurosawa» · 2 al mes · hasta el 31 de diciembre» */
    fun terms(g: Goal, today: LocalDate = LocalDate.now()): String = listOfNotNull(
        if (g.kind == "count") "Reto de ${g.year}" else g.source?.name?.ifEmpty { null }?.let { if (g.source.kind == "director") "De $it" else "De «$it»" },
        g.perMonth?.let { "$it al mes" },
        g.start?.takeIf { g.progress.status != "soon" }?.let { "desde el " + date(it, today) },
        g.deadline?.let { "hasta el " + date(it, today) },
        g.progress.before.takeIf { g.kind == "set" && it > 0 }?.let { "$it ya ${if (it == 1) "vista" else "vistas"} antes" }
    ).joinToString(" · ")

    fun planTitle(p: GoalPlan, home: Boolean = false): String {
        val m = p.month.substringAfter('-', "").toIntOrNull()?.let { MONTHS.getOrNull(it - 1) } ?: "este mes"
        return "${if (home) "Tu plan" else "Plan"} de $m · ${p.done} / ${p.quota}"
    }

    // ---------------------------------------------------------------- el año y los logros

    /** Cuánto se vio un día, de 0 (nada) a 4 */
    fun level(minutes: Int) = when { minutes <= 0 -> 0; minutes < 45 -> 1; minutes < 100 -> 2; minutes < 200 -> 3; else -> 4 }

    /** Los días del año hasta hoy en columnas de lunes a domingo; los de fuera, null */
    fun weeks(d: ProfileDays): List<List<Pair<LocalDate, Int>?>> = runCatching {
        val from = LocalDate.parse(d.from); val to = LocalDate.parse(d.to)
        val cells = List<Pair<LocalDate, Int>?>(from.dayOfWeek.value - 1) { null } +
            generateSequence(from) { it.plusDays(1) }.takeWhile { !it.isAfter(to) }.map { it to (d.minutes[it.toString()] ?: 0) }
        cells.chunked(7).map { it + List(7 - it.size) { null } }
    }.getOrDefault(emptyList())

    /** Los conseguidos y, de cada familia con niveles, el siguiente */
    fun shown(all: List<ProfileAch>): List<ProfileAch> {
        fun fam(a: ProfileAch) = a.id.replace(Regex("-\\d+$"), "")
        val next = all.filter { !it.got }.distinctBy(::fam).toSet()
        return all.filter { it.got || it in next }
    }

    /** De cada familia, el logro más alto que ha conseguido y el siguiente (null: no hay más); los de más nivel, delante */
    fun best(all: List<ProfileAch>, max: Int = 8): List<Pair<ProfileAch, ProfileAch?>> =
        all.groupBy { it.id.replace(Regex("-\\d+$"), "") }.values
            .mapNotNull { l -> l.lastOrNull { it.got }?.let { it to l.firstOrNull { x -> !x.got } } }
            .sortedByDescending { it.first.tier }.take(max)

    /** Los que faltan, primero los que están más cerca */
    fun left(all: List<ProfileAch>) = all.filter { !it.got }.sortedByDescending { if (it.need > 0) it.have.toFloat() / it.need else 0f }

    /** El objetivo que sale en el perfil: el reto de películas del año (o, si no, el de otro año sin cumplir) */
    fun mainGoal(goals: List<Goal>, year: Int = LocalDate.now().year): Goal? = goals.filter { it.kind == "count" }
        .sortedWith(compareByDescending<Goal> { it.year == year }.thenBy { it.progress.status == "done" }.thenByDescending { it.year }).firstOrNull()

    // ---------------------------------------------------------------- ranking

    /** Si el título [i] se puede subir o bajar: sólo entre los que tienen la misma nota */
    fun tie(r: List<ProfileRank>, i: Int): Pair<Boolean, Boolean> {
        val g = r.getOrNull(i)?.g?.ifEmpty { null } ?: return false to false
        return (r.getOrNull(i - 1)?.g == g) to (r.getOrNull(i + 1)?.g == g)
    }
    /** [r] con el título [i] un puesto más arriba ([by] −1) o más abajo (1); igual si no empata con ese */
    fun moveTie(r: List<ProfileRank>, i: Int, by: Int): List<ProfileRank> {
        val (up, down) = tie(r, i)
        if (!(if (by < 0) up else down)) return r
        return r.toMutableList().also { l -> val x = l[i]; l[i] = l[i + by]; l[i + by] = x }
    }

    // ---------------------------------------------------------------- encuadrar una foto

    /** Una imagen dentro de un marco: [scale] ≥ 1 sobre la que lo cubre entero; [x] e [y], dónde empieza (en píxeles del marco, ≤ 0) */
    data class Crop(val scale: Float = 1f, val x: Float = 0f, val y: Float = 0f)
    private fun cover(iw: Int, ih: Int, fw: Float, fh: Float) = max(fw / iw, fh / ih)

    /** Que la imagen no deje hueco en el marco */
    fun clamp(c: Crop, iw: Int, ih: Int, fw: Float, fh: Float): Crop {
        val z = c.scale.coerceIn(1f, 4f); val s = cover(iw, ih, fw, fh) * z
        return Crop(z, c.x.coerceIn(min(0f, fw - iw * s), 0f), c.y.coerceIn(min(0f, fh - ih * s), 0f))
    }
    fun centered(iw: Int, ih: Int, fw: Float, fh: Float): Crop = cover(iw, ih, fw, fh).let { Crop(1f, (fw - iw * it) / 2, (fh - ih * it) / 2) }

    /** Acercar por [zoom] hacia el punto ([cx], [cy]) y mover ([dx], [dy]) */
    fun move(c: Crop, zoom: Float, cx: Float, cy: Float, dx: Float, dy: Float, iw: Int, ih: Int, fw: Float, fh: Float): Crop {
        val z = (c.scale * zoom).coerceIn(1f, 4f); val k = z / c.scale
        return clamp(Crop(z, cx - (cx - c.x) * k + dx, cy - (cy - c.y) * k + dy), iw, ih, fw, fh)
    }

    /** El trozo de la imagen que se ve: izquierda, arriba, ancho y alto en sus píxeles */
    fun source(c: Crop, iw: Int, ih: Int, fw: Float, fh: Float): IntArray {
        val s = cover(iw, ih, fw, fh) * c.scale
        val w = (fw / s).roundToInt().coerceIn(1, iw); val h = (fh / s).roundToInt().coerceIn(1, ih)
        return intArrayOf((-c.x / s).roundToInt().coerceIn(0, iw - w), (-c.y / s).roundToInt().coerceIn(0, ih - h), w, h)
    }
}
