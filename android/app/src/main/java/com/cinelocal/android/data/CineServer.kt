package com.cinelocal.android.data

import com.cinelocal.android.core.Episode
import com.cinelocal.android.core.LibraryItem
import com.cinelocal.android.core.Meta
import com.cinelocal.android.core.MovieVersion
import com.cinelocal.android.core.Goal
import com.cinelocal.android.core.Profile
import com.cinelocal.android.core.ProfileCard
import com.cinelocal.android.core.ProfileEntry
import com.cinelocal.android.core.Progress
import com.cinelocal.android.core.Rating
import com.cinelocal.android.core.SubFile
import com.cinelocal.android.core.ListEntry
import com.cinelocal.android.core.UserList
import com.cinelocal.android.core.AwardGroup
import com.cinelocal.android.core.FullMap
import com.cinelocal.android.core.FullRanking
import com.cinelocal.android.core.Gala
import com.cinelocal.android.core.MediaInfo
import com.cinelocal.android.core.SegKind
import com.cinelocal.android.core.SegRequest
import com.cinelocal.android.core.Segment
import com.cinelocal.android.core.SkipSegments
import com.cinelocal.android.core.Social
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.nullable
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.URI
import java.util.concurrent.TimeUnit

/**
 * Cliente de CineLocal Server (el servicio web del NAS): la biblioteca, los metadatos, el progreso y Mi lista
 * vienen del servidor por HTTPS, sin VPN. Se entra con el usuario de DSM; se guarda el token de la sesión, no la contraseña.
 * El vídeo y los subtítulos se abren con enlaces firmados (LibVLC no puede enviar la sesión).
 */
class CineServer(url: String, private val token: String = "", private val http: OkHttpClient = client) {

    val base: String = normUrl(url)

    // ---------------------------------------------------------------- formato de la respuesta del servidor

    @Serializable data class Sub(val path: String, val url: String, val lang: String? = null)

    @Serializable data class Ep(
        val id: String, val path: String, val fileName: String, val size: Long = 0, val added: Double = 0.0,
        val season: Int, val episode: Int, val episodeEnd: Int? = null, val guessed: Boolean = false,
        val url: String? = null, val subs: List<Sub> = emptyList()
    )

    @Serializable data class Ver(
        val id: String, val path: String, val fileName: String = "", val label: String = "", val size: Long = 0,
        val url: String? = null, val subs: List<Sub> = emptyList()
    )

    @Serializable data class Item(
        val id: String, val type: String, val path: String, val title: String, val year: Int? = null,
        val fileName: String? = null, val size: Long = 0, val added: Double = 0.0,
        val seasons: List<Int> = emptyList(), val episodes: List<Ep> = emptyList(),
        val meta: JsonObject? = null, val url: String? = null, val subs: List<Sub> = emptyList(),
        val tags: List<String> = emptyList(), val poster: String? = null, val versions: List<Ver> = emptyList()
    )

    @Serializable data class View(
        val items: List<Item> = emptyList(), val error: String? = null,
        val progress: Map<String, Progress> = emptyMap(), val favorites: List<String> = emptyList(),
        val lists: List<UserList> = emptyList(),
        /** quitados a mano de «Continuar viendo» (servidor 1.23.10) */
        val contHidden: Map<String, Long> = emptyMap(),
        /** ocultados de Inicio, Películas y Series (servidor 1.25) */
        val hidden: Map<String, Long> = emptyMap(),
        /** sus notas y en qué escala puntúa (stars · score · detail) */
        val ratings: JsonObject? = null, val ratingScale: String = "stars",
        val collections: List<Coll> = emptyList(), val collectionsSeenAt: Long = 0,
        /** avisos de los administradores que salen al abrir la app (con el mismo «visto» que las colecciones) */
        val news: List<Notif> = emptyList(),
        /** el último Wrapped publicado en el que sale (server/wrapped.js) */
        val wrapped: WrappedInfo? = null,
        /** anunciadas que aún no han llegado */
        val upcoming: List<Upcoming> = emptyList(),
        /** lo que le recomiendan y las listas que comparten con él (sólo con el permiso) */
        val social: JsonObject? = null
    )

    // ---------------------------------------------------------------- Wrapped (el resumen de la temporada)

    /** Un Wrapped publicado: fechas 'AAAA-MM-DD' (end, sin incluir) y si ya lo ha abierto */
    @Serializable data class WrappedInfo(
        val id: String, val name: String = "", val start: String = "", val end: String = "", val publishedAt: Long? = null, val seen: Boolean = false
    )
    @Serializable data class WCard(
        val key: String = "", val type: String = "", val title: String = "", val year: Int? = null, val poster: String? = null,
        val backdrop: String? = null, val minutes: Int = 0, val views: Int = 0, val episodes: Int = 0
    )
    @Serializable data class WPerson(val id: Int? = null, val name: String = "", val photo: String? = null, val count: Int = 0, val titles: List<WCard> = emptyList())
    @Serializable data class WTotals(val minutes: Int = 0, val movies: Int = 0, val movieViews: Int = 0, val series: Int = 0, val episodes: Int = 0, val days: Int = 0)
    @Serializable data class WGenre(val name: String = "", val share: Int = 0)
    @Serializable data class WMonth(val month: String = "", val name: String = "", val minutes: Int = 0)
    @Serializable data class WDay(val day: String = "", val minutes: Int = 0)
    @Serializable data class WStreak(val days: Int = 0, val from: String = "", val to: String = "")
    @Serializable data class WBinge(val day: String = "", val episodes: Int = 0, val title: String = "", val poster: String? = null, val backdrop: String? = null)
    @Serializable data class WDecade(val decade: Int = 0, val count: Int = 0)
    @Serializable data class WFirst(val at: Long = 0, val title: String = "", val poster: String? = null, val type: String = "", val season: Int? = null, val episode: Int? = null)
    @Serializable data class WClient(val name: String = "", val minutes: Int = 0)
    @Serializable data class WPersona(val id: String = "", val name: String = "", val text: String = "")
    @Serializable data class WSeason(val id: String = "", val name: String = "", val start: String = "", val end: String = "")
    /** Las cifras de un usuario en una temporada (las calcula el servidor) */
    @Serializable data class Wrapped(
        val user: String = "", val season: WSeason = WSeason(), val totals: WTotals = WTotals(),
        val topMovies: List<WCard> = emptyList(), val topSeries: List<WCard> = emptyList(), val genres: List<WGenre> = emptyList(),
        val directors: List<WPerson> = emptyList(), val actors: List<WPerson> = emptyList(), val months: List<WMonth> = emptyList(),
        val topHour: Int? = null, val topWeekday: Int? = null, val biggestDay: WDay? = null, val streak: WStreak? = null,
        val binge: WBinge? = null, val rewatch: WCard? = null, val oldest: WCard? = null, val decades: List<WDecade> = emptyList(),
        val first: WFirst? = null, val clients: List<WClient> = emptyList(), val posters: List<String> = emptyList(),
        val persona: WPersona = WPersona()
    )

    fun wrapped(id: String, user: String? = null): Wrapped = json.decodeFromString(get(
        "/api/wrapped/" + java.net.URLEncoder.encode(id, "UTF-8") + (user?.let { "?user=" + java.net.URLEncoder.encode(it, "UTF-8").replace("+", "%20") } ?: "")
    ))
    fun wrappedSeen(id: String) { request(post("/api/wrapped/seen", """{"id":${json.encodeToString(id)}}""")) }

    /** Colección hecha por un administrador: títulos de la biblioteca (ids) en el orden que eligió */
    @Serializable data class Coll(
        val id: String, val name: String, val description: String = "", val items: List<String> = emptyList(),
        val createdAt: Long = 0, val createdBy: String? = null,
        /** portada y fondo elegidos por el administrador (si no, los del primer título que los tenga) */
        val poster: String? = null, val backdrop: String? = null,
        /** «Top»: un ranking, en el orden de items */
        val ranked: Boolean = false,
        /** los que aún no están en la biblioteca (en items van con su clave de TMDB, «movie:603»), con sus etiquetas */
        val missing: List<Missing> = emptyList()
    )
    @Serializable data class Missing(
        val key: String, val type: String = "movie", val tmdb: Int = 0, val title: String = "", val year: Int? = null,
        val poster: String? = null, val backdrop: String? = null, val overview: String = "", val tags: List<String> = emptyList()
    )

    /** Biblioteca convertida al formato de la app, con los enlaces (ruta → dirección completa) */
    data class Library(
        val items: List<LibraryItem>, val meta: Map<String, Meta>, val links: Map<String, String>,
        val progress: Map<String, Progress>, val favorites: List<String>, val lists: List<UserList>, val error: String?,
        val collections: List<Coll> = emptyList(), val collectionsSeenAt: Long = 0,
        val news: List<Notif> = emptyList(),
        val wrapped: WrappedInfo? = null,
        val upcoming: List<Upcoming> = emptyList(),
        val contHidden: Map<String, Long> = emptyMap(),
        val hidden: Map<String, Long> = emptyMap(),
        val ratings: Ratings = Ratings(),
        val social: Social = Social()
    )

    /** Sus notas (clave «movie:603») y la escala en la que puntúa */
    data class Ratings(val all: Map<String, Rating> = emptyMap(), val scale: String = "stars")
    /** Nota por nota: una rara no deja sin las demás (ni sin biblioteca) */
    private fun ratingsOf(all: JsonObject?, scale: String?) = Ratings(
        all.orEmpty().mapNotNull { (k, v) -> runCatching { k to json.decodeFromJsonElement(Rating.serializer(), v) }.getOrNull() }.toMap(), scale ?: "stars"
    )

    // ---------------------------------------------------------------- peticiones

    /** Inicia sesión con el usuario de DSM. Devuelve el token, o lanza IOException con el motivo (otp = falta el código) */
    fun login(user: String, password: String, otp: String?): String {
        val body = buildMap {
            put("user", user.trim()); put("password", password); put("client", "app")
            if (!otp.isNullOrBlank()) put("otp", otp.trim())
        }
        val res = call(post("/api/login", json.encodeToString(body), auth = false))
        val o = res.second
        if (o?.get("ok")?.jsonPrimitive?.booleanOrNull == true) return o["token"]!!.jsonPrimitive.content
        val msg = o?.get("error")?.jsonPrimitive?.contentOrNull ?: "El servidor no ha respondido como CineLocal Server (HTTP ${res.first})"
        throw LoginException(msg, o?.get("otp")?.jsonPrimitive?.booleanOrNull == true)
    }

    class LoginException(message: String, val otp: Boolean) : IOException(message)

    fun library(): Library {
        val text = request(Request.Builder().url("$base/api/library?client=app").get().auth().build())
        val v = json.decodeFromString<View>(text)
        val links = HashMap<String, String>()
        fun subs(list: List<Sub>) = list.map { s -> links[s.path] = abs(s.url); SubFile(s.path, s.lang) }
        val items = v.items.map { it ->
            it.url?.let { u -> links[it.path] = abs(u) }
            LibraryItem(
                id = it.id, type = it.type, path = it.path, title = it.title, year = it.year, fileName = it.fileName,
                size = it.size, added = it.added.toLong(), seasons = it.seasons, subs = subs(it.subs), tags = it.tags,
                versions = it.versions.map { v ->
                    v.url?.let { u -> links[v.path] = abs(u) }
                    MovieVersion(v.id, v.path, v.fileName, v.label, v.size, subs(v.subs))
                },
                episodes = it.episodes.map { e ->
                    e.url?.let { u -> links[e.path] = abs(u) }
                    Episode(e.id, e.path, e.fileName, e.size, e.added.toLong(), e.season, e.episode, e.episodeEnd, e.guessed, subs(e.subs))
                }
            )
        }
        // cada ficha por separado: una que no encaje (un campo nulo raro) no deja sin biblioteca
        // la carátula elegida por un administrador (item.poster) manda sobre la de TMDB
        val meta = v.items.mapNotNull { i ->
            i.meta?.let { m -> runCatching { json.decodeFromJsonElement(Meta.serializer(), m) }.getOrNull()?.let { i.id to (if (i.poster != null) it.copy(poster = abs(i.poster)) else it) } }
        }.toMap()
        // las imágenes subidas a una colección vienen como /api/collection-image/…: con el dominio del servidor
        val colls = v.collections.map { c -> c.copy(poster = c.poster?.let(::abs), backdrop = c.backdrop?.let(::abs)) }
        return Library(items, meta, links, v.progress, v.favorites, v.lists, v.error, colls, v.collectionsSeenAt, v.news.map(::absNotif), v.wrapped, v.upcoming.map { it.copy(poster = it.poster?.let(::abs)) }, v.contHidden, v.hidden, ratingsOf(v.ratings, v.ratingScale),
            v.social?.let { s -> runCatching { json.decodeFromJsonElement(Social.serializer(), s) }.getOrNull() } ?: Social())
    }

    fun reportProgress(id: String, pos: Double, dur: Double) {
        request(post("/api/progress", """{"id":${json.encodeToString(id)},"pos":$pos,"dur":$dur}"""))
    }

    /** source: «player» si lo manda el reproductor al llegar a los créditos (para el Wrapped: visto entero, no marcado a mano) */
    fun mark(paths: List<String>, watched: Boolean, source: String? = null) {
        val src = source?.let { ""","source":${json.encodeToString(it)}""" } ?: ""
        request(post("/api/progress/mark", """{"paths":${json.encodeToString(paths)},"watched":$watched$src}"""))
    }

    fun toggleFavorite(id: String) {
        request(post("/api/favorites/toggle", """{"id":${json.encodeToString(id)}}"""))
    }

    /** Quitar un título de «Continuar viendo» (undo: volver a ponerlo). Devuelve todos los quitados */
    fun hideContinue(itemId: String, undo: Boolean = false): Map<String, Long> {
        val body = "{\"itemId\":${json.encodeToString(itemId)},\"undo\":$undo}"
        return json.decodeFromString(MapSerializer(String.serializer(), Long.serializer()), request(post("/api/continue/hide", body)))
    }

    /** Ocultar títulos de Inicio, Películas y Series por sus claves (undo: volver a enseñarlos). Devuelve todos los ocultos */
    fun hideTitles(keys: List<String>, undo: Boolean = false): Map<String, Long> {
        val body = "{\"keys\":${json.encodeToString(keys)},\"undo\":$undo}"
        return json.decodeFromString(MapSerializer(String.serializer(), Long.serializer()), request(post("/api/hidden", body)))
    }

    /** Poner la nota de un título ([r] null: quitarla). Devuelve todas */
    fun rate(entry: ListEntry, r: Rating?): Ratings {
        val body = buildJsonObject {
            put("key", entry.key); put("title", entry.title)
            put("rating", if (r == null) JsonNull else buildJsonObject {
                put("mode", r.mode)
                r.stars?.let { put("stars", it) }; r.score?.let { put("score", it) }; r.personal?.let { put("personal", it) }
                if (r.aspects.isNotEmpty()) put("aspects", buildJsonObject { r.aspects.forEach { (k, n) -> put(k, n) } })
            })
            put("info", buildJsonObject { put("title", entry.title); entry.year?.let { put("year", it) }; entry.poster?.let { put("poster", it) } })
        }
        val o = json.parseToJsonElement(request(post("/api/ratings", body.toString()))) as JsonObject
        return ratingsOf(o["ratings"] as? JsonObject, o["ratingScale"]?.jsonPrimitive?.contentOrNull)
    }

    /** Listas propias: create · rename · delete · toggle (src/main/lists.js en el servidor). Devuelve todas */
    fun listOp(op: String, id: String? = null, name: String? = null, entry: ListEntry? = null): List<UserList> {
        val body = buildString {
            append("{\"op\":").append(json.encodeToString(op))
            id?.let { append(",\"id\":").append(json.encodeToString(it)) }
            name?.let { append(",\"name\":").append(json.encodeToString(it)) }
            entry?.let { append(",\"entry\":").append(json.encodeToString(ListEntry.serializer(), it)) }
            append('}')
        }
        return json.decodeFromString(ListSerializer(UserList.serializer()), request(post("/api/lists", body)))
    }

    /** Sólo las listas, tal como están ahora en el servidor */
    fun lists(): List<UserList> = json.decodeFromString<ListsOnly>(get("/api/library?client=app")).lists
    @Serializable private data class ListsOnly(val lists: List<UserList> = emptyList())

    /** Cambiar una lista entera (para las notas). Una nota vacía la quita; las imágenes de la lista no se tocan */
    fun updateList(l: UserList): List<UserList> = json.decodeFromString(ListSerializer(UserList.serializer()), request(post("/api/lists", buildJsonObject {
        put("op", "update"); put("id", l.id); put("name", l.name); put("description", l.description); put("ranked", l.ranked); put("items", noted(l.items))
    }.toString())))
    private fun noted(items: List<ListEntry>) = json.encodeToJsonElement(ListSerializer(ListEntry.serializer()), items.map { it.copy(note = it.note ?: "") })

    // ---------------------------------------------------------------- lo social: recomendar y compartir listas (Library.socialOp)

    @Serializable private data class Names(val people: List<String> = emptyList())
    /** Con quién puede compartir y a quién recomendar */
    fun socialPeople(): List<String> = json.decodeFromString<Names>(get("/api/social/people")).people
    private fun social(o: JsonObject) = json.parseToJsonElement(request(post("/api/social", o.toString()))) as JsonObject
    private fun names(l: List<String>) = json.encodeToJsonElement(ListSerializer(String.serializer()), l)
    private fun entry(e: ListEntry) = json.encodeToJsonElement(ListEntry.serializer(), e)

    fun recommend(e: ListEntry, to: List<String>, text: String) { social(buildJsonObject { put("op", "recommend"); put("to", names(to)); put("entry", entry(e.copy(note = null))); put("text", text) }) }
    fun hideRecommendation(id: String) { social(buildJsonObject { put("op", "rec-hide"); put("id", id) }) }
    /** [to] vacío: deja de compartirla */
    fun shareList(id: String, to: List<String>, edit: Boolean) { social(buildJsonObject { put("op", "share"); put("id", id); put("to", names(to)); put("edit", edit) }) }
    /** Crea o quita el enlace público de una lista; devuelve su clave */
    fun linkList(id: String, on: Boolean): String? = social(buildJsonObject { put("op", "link"); put("id", id); put("on", on) })["link"]?.jsonPrimitive?.contentOrNull
    /** La dirección que se pasa: cualquiera que la tenga ve la lista */
    fun listUrl(link: String) = "$base/l/$link"
    fun sharedToggle(owner: String, id: String, e: ListEntry) { social(buildJsonObject { put("op", "shared-toggle"); put("owner", owner); put("id", id); put("entry", entry(e)) }) }
    fun sharedUpdate(owner: String, id: String, items: List<ListEntry>) { social(buildJsonObject { put("op", "shared-update"); put("owner", owner); put("id", id); put("items", noted(items)) }) }
    fun sharedLeave(owner: String, id: String) { social(buildJsonObject { put("op", "shared-leave"); put("owner", owner); put("id", id) }) }
    /** Las listas compartidas y las recomendaciones, tal como están ahora */
    fun social(): Social = json.decodeFromString<SocialOnly>(get("/api/library?client=app")).social
    @Serializable private data class SocialOnly(val social: Social = Social())

    // ---------------------------------------------------------------- premios, pistas y tramos

    /** type: movie, series o person. Vacío si no tiene; lanza si no se han podido pedir */
    fun awards(type: String, id: Int, year: Int?): List<AwardGroup> =
        json.decodeFromString(ListSerializer(AwardGroup.serializer()).nullable, get("/api/awards/$type/$id" + (year?.let { "?year=$it" } ?: ""))) ?: throw IOException("Sin datos de premios")
    /** La gala de un año («1930-2» la segunda) o, sin él, la última */
    fun gala(award: String, year: String?): Gala = json.decodeFromString(get("/api/galas/$award" + (year?.let { "?year=" + java.net.URLEncoder.encode(it, "UTF-8") } ?: "")))
    /** Las pistas de audio y subtítulos de un vídeo */
    fun mediaInfo(id: String): MediaInfo = json.decodeFromString(get("/api/media/" + java.net.URLEncoder.encode(id, "UTF-8") + "/info"))

    @Serializable private data class SegJson(val kind: String = "", val start: Double = 0.0, val end: Double? = null)
    @Serializable private data class SegsJson(val own: Boolean = false, val segments: List<SegJson> = emptyList())
    /** Intro, resumen y créditos medidos en los archivos del servidor; null si de este vídeo no los tiene */
    fun segments(r: SegRequest): List<Segment>? {
        val q = if (r.isEpisode) "type=tv&tmdbId=${r.tmdbId}&season=${r.season}&episode=${r.episode}" else "type=movie&tmdbId=${r.tmdbId}"
        val o = json.decodeFromString<SegsJson>(get("/api/segments?v=2&$q"))
        if (!o.own) return null
        return o.segments.mapNotNull { s ->
            val kind = SegKind.entries.firstOrNull { it.name.equals(s.kind, ignoreCase = true) } ?: return@mapNotNull null
            SkipSegments.normalize(kind, (s.start * 1000).toLong(), s.end?.let { (it * 1000).toLong() })
        }
    }

    /**
     * Pide una película que no está en la biblioteca: llega a Peticiones del servidor y a los administradores
     * (server/requests.js). Si otro usuario ya la pidió, se suma a esa petición.
     */
    fun createRequest(tmdbId: Int, title: String, year: Int?, poster: String?, note: String?, type: String = "movie") {
        val entry = buildString {
            append("{\"tmdb\":").append(tmdbId).append(",\"type\":").append(json.encodeToString(type)).append(",\"title\":").append(json.encodeToString(title))
            year?.let { append(",\"year\":").append(it) }
            poster?.let { append(",\"poster\":").append(json.encodeToString(it)) }
            note?.let { append(",\"note\":").append(json.encodeToString(it)) }
            append('}')
        }
        request(post("/api/requests", """{"op":"create","entry":$entry}"""))
    }

    @Serializable data class Req(
        val id: String, val title: String, val year: Int? = null, val status: String, val resolvedAt: Long? = null,
        val reply: String? = null, val mine: Boolean = false,
        /** cuándo se pidió (o se volvió a pedir) y quién: para avisar a los administradores */
        val at: Long = 0, val users: List<ReqUser> = emptyList(),
        val type: String = "movie", val tmdb: Int? = null, val poster: String? = null, val resolvedBy: String? = null
    )
    @Serializable data class ReqUser(val user: String = "", val note: String? = null, val at: Long = 0)
    @Serializable data class Reqs(val items: List<Req> = emptyList(), val pending: Int = 0)

    /** Peticiones del usuario (un administrador recibe todas: `mine` dice cuáles son suyas) */
    fun requests(): List<Req> = requestsView().items
    fun requestsView(): Reqs = json.decodeFromString<Reqs>(get("/api/requests"))

    /** cancel (la propia) · resolve con status done | rejected | pending y respuesta opcional · remove (administradores) */
    fun requestOp(op: String, id: String, status: String? = null, reply: String? = null) {
        val body = buildString {
            append("{\"op\":").append(json.encodeToString(op)).append(",\"id\":").append(json.encodeToString(id))
            status?.let { append(",\"status\":").append(json.encodeToString(it)) }
            reply?.let { append(",\"reply\":").append(json.encodeToString(it)) }
            append('}')
        }
        request(post("/api/requests", body))
    }

    // ---------------------------------------------------------------- sesión, ajustes, campana y registro

    /** mod: carpetas de los NAS en los que, sin ser administrador, puede corregir coincidencias (moderador) */
    @Serializable data class Me(val user: String = "", val admin: Boolean = false, val mod: List<String> = emptyList(), val downloads: Boolean = false, val tvLink: Boolean = false,
        /** puede ver los perfiles de otros (y ellos el suyo); su nombre visible y su foto */
        val profiles: Boolean = false, val profile: ProfileCard? = null,
        /** puede compartir listas y recomendar */
        val social: Boolean = false)
    fun me(): Me = json.decodeFromString(get("/api/me"))

    // ---------------------------------------------------------------- perfil (server/profile.js)

    @Serializable data class People(val people: List<ProfileCard> = emptyList())
    /** Los perfiles de los demás que puede ver */
    fun people(): List<ProfileCard> = json.decodeFromString<People>(get("/api/profiles")).people
    private fun profilePath(user: String) = "/api/profile/" + java.net.URLEncoder.encode(user, "UTF-8").replace("+", "%20")
    fun profile(user: String): Profile = json.decodeFromString(get(profilePath(user)))
    fun ranking(user: String): FullRanking = json.decodeFromString(get(profilePath(user) + "/ranking"))
    fun map(user: String): FullMap = json.decodeFromString(get(profilePath(user) + "/map"))
    /** Cambiar lo que venga en [patch] (name, bio, letterboxd, photo, backdrop, movies, series, movies5, series5, showcase, rankPicks, rankTie); lo demás queda igual */
    fun setProfile(patch: JsonObject): Profile = json.decodeFromString(request(post("/api/profile", patch.toString())))
    /** kind: photo (cuadrada) o backdrop (16:9), ya encuadrada, en JPEG */
    fun setProfileImage(kind: String, jpeg: ByteArray): Profile {
        val data = "data:image/jpeg;base64," + java.util.Base64.getEncoder().encodeToString(jpeg)
        return json.decodeFromString(request(post("/api/profile/image", """{"kind":${json.encodeToString(kind)},"data":"$data"}""")))
    }
    fun saveGoal(g: Goal): Profile {
        val goal = buildJsonObject {
            if (g.id.isNotEmpty()) put("id", g.id)
            put("kind", g.kind); put("title", g.title)
            g.start?.let { put("start", it) }; g.deadline?.let { put("deadline", it) }; g.perMonth?.let { put("perMonth", it) }
            if (g.kind == "count") { put("target", g.target); put("year", g.year) }
            else {
                put("items", entries(g.items)); put("countBefore", g.countBefore)
                g.source?.let { put("source", buildJsonObject { put("kind", it.kind); put("name", it.name) }) }
            }
        }
        return json.decodeFromString(request(post("/api/profile/goal", buildJsonObject { put("op", "save"); put("goal", goal) }.toString())))
    }
    fun deleteGoal(id: String): Profile = json.decodeFromString(request(post("/api/profile/goal", """{"op":"delete","id":${json.encodeToString(id)}}""")))

    /** Títulos para mandar al perfil: las imágenes propias, sin el dominio (el servidor sólo admite así las suyas) */
    fun entries(list: List<ProfileEntry?>): JsonElement = json.encodeToJsonElement(
        ListSerializer(ProfileEntry.serializer().nullable), list.map { it?.copy(poster = it.poster?.removePrefix(base), backdrop = it.backdrop?.removePrefix(base), goalTitle = null) }
    )

    /** Sus ajustes (los del servidor con sus preferencias encima): de aquí sólo se usa el idioma de las fichas */
    @Serializable data class UserSettings(val metaLang: String = "es-ES", val userMetaLang: String = "")
    fun userSettings(): UserSettings = json.decodeFromString(get("/api/settings"))
    fun setUserMetaLang(lang: String) { request(post("/api/settings", """{"userMetaLang":${json.encodeToString(lang)}}""")) }

    /** Campana: peticiones propias resueltas, novedades y lo que llega de tu watchlist (server/library.js notifications) */
    @Serializable data class Notif(
        val kind: String, val id: String, val at: Long, val title: String, val year: Int? = null, val type: String? = null,
        val status: String? = null, val reply: String? = null, val poster: String? = null,
        /** avisos de los administradores (kind «admin»): sub «title» (target: el título), «collection» (target, items) o «message» */
        val sub: String? = null, val target: String? = null, val text: String = "", val by: String? = null,
        val popup: Boolean = false, val items: List<String> = emptyList(), val backdrop: String? = null,
        /** sub «upcoming»: llegará cuando salga en digital (date 'AAAA-MM-DD', country si es la de fuera); arrived: ya está (target) */
        val tmdb: Int? = null, val date: String? = null, val country: String? = null, val arrived: Boolean = false,
        /** de qué es la fecha: digital (llega a CineLocal), cinema (aún sin digital: la de cines) o manual */
        @kotlinx.serialization.SerialName("when") val dateKind: String = "digital"
    )
    /** Anunciada por un administrador y aún no en la biblioteca: la fila «Próximamente» */
    @Serializable data class Upcoming(
        val id: String, val tmdb: Int, val type: String = "movie", val title: String, val year: Int? = null,
        val poster: String? = null, val date: String? = null, val country: String? = null, val text: String = "",
        @kotlinx.serialization.SerialName("when") val dateKind: String = "digital"
    )
    @Serializable data class Notifs(val items: List<Notif> = emptyList(), val seenAt: Long = 0)
    private fun absNotif(n: Notif) = n.copy(poster = n.poster?.let(::abs), backdrop = n.backdrop?.let(::abs))
    // v=2: con los avisos de los administradores (las versiones de antes no los piden: los tomarían por títulos)
    fun notifications(): Notifs = json.decodeFromString<Notifs>(get("/api/notifications?v=2")).let { n -> n.copy(items = n.items.map(::absNotif)) }
    fun notificationsSeen() { request(post("/api/notifications/seen", "{}")) }
    /** Borra de su campana una notificación («kind:id») o, con key null, todas */
    fun notificationsDismiss(key: String?) {
        request(post("/api/notifications/dismiss", if (key == null) "{\"all\":true}" else "{\"key\":${json.encodeToString(key)}}"))
    }
    /** El aviso de colecciones nuevas, cerrado: las de hasta ahora quedan vistas */
    fun collectionsSeen() { request(post("/api/collections/seen", "{}")) }

    /** Registro de actividad (sólo administradores) */
    @Serializable data class Access(
        val at: Long, val kind: String, val user: String? = null, val title: String? = null, val file: String? = null,
        val detail: String? = null, val client: String? = null, val ip: String? = null, val end: Long? = null,
        val bytes: Long? = null, val live: Boolean = false
    )
    @Serializable data class AccessPage(val items: List<Access> = emptyList(), val total: Int = 0, val users: List<String> = emptyList())
    fun access(days: Int, user: String, type: String): AccessPage {
        val url = "$base/api/access".toHttpUrl().newBuilder()
            .addQueryParameter("days", days.toString()).addQueryParameter("user", user).addQueryParameter("type", type).build()
        return json.decodeFromString(request(Request.Builder().url(url).get().auth().build()))
    }

    /** Búsqueda en TMDB a través del servidor (con su clave): películas o series («series») */
    @Serializable private data class Found(
        val id: Int, val title: String = "", val originalTitle: String? = null, val year: String? = null, val poster: String? = null,
        val backdrop: String? = null, val overview: String? = null, val votes: Int = 0
    )
    fun searchMeta(type: String, query: String, year: Int?): List<Tmdb.SearchResult> {
        val body = buildString {
            append("{\"type\":").append(json.encodeToString(type)).append(",\"query\":").append(json.encodeToString(query))
            year?.let { append(",\"year\":").append(it) }
            append('}')
        }
        return json.decodeFromString(ListSerializer(Found.serializer()), request(post("/api/meta/search", body)))
            .map { Tmdb.SearchResult(it.id, it.title, it.originalTitle, it.year?.toIntOrNull(), it.poster, it.overview, it.votes, it.backdrop) }
    }

    /** Una película o serie en la que ha trabajado una persona (TMDB, a través del servidor) */
    @Serializable data class Credit(
        val id: Int, val title: String = "", val year: Int? = null, val poster: String? = null,
        val character: String? = null, val popularity: Double = 0.0, val votes: Int = 0,
        /** estreno (AAAA-MM-DD) y minutos: para dejar fuera lo que no ha salido y los cortos */
        val date: String? = null, val runtime: Int? = null
    )
    /** Ficha de una persona: biografía y lo que ha dirigido (films), escrito sin dirigirlo (written), interpretado (acted) y los ids de sus series (shows) */
    @Serializable data class PersonInfo(
        val id: Int, val name: String = "", val bio: String? = null, val photo: String? = null,
        val birthday: String? = null, val deathday: String? = null, val place: String? = null, val department: String? = null, val gender: Int = 0,
        val films: List<Credit> = emptyList(), val written: List<Credit> = emptyList(), val acted: List<Credit> = emptyList(), val shows: List<Int> = emptyList()
    )
    @Serializable private data class FoundId(val id: Int? = null)

    /** Busca a la persona por su nombre (los repartos no llevan el id) y trae su ficha; null si TMDB no la conoce */
    fun person(name: String, id: Int? = null, directing: Boolean = false): PersonInfo? {
        val pid = id ?: json.decodeFromString<FoundId>(get(
            "/api/person-find?name=" + java.net.URLEncoder.encode(name, "UTF-8").replace("+", "%20") + if (directing) "&role=director" else ""
        )).id ?: return null
        val body = get("/api/person/$pid")
        if (body.trim() == "null") return null
        return json.decodeFromString<PersonInfo>(body)
    }

    /** Para las llamadas de administración (AdminApi): GET y POST con la sesión, devuelven el JSON tal cual */
    fun rawGet(path: String): String = get(path)
    fun rawPost(path: String, body: String): String = request(post(path, body))
    fun absUrl(path: String) = abs(path)

    private fun get(path: String) = request(Request.Builder().url(base + path).get().auth().build())

    fun identify(itemId: String, tmdbId: Int) {
        request(post("/api/meta/identify", """{"itemId":${json.encodeToString(itemId)},"tmdbId":$tmdbId}"""))
    }

    fun logout() = runCatching { request(post("/api/logout", "{}")) }

    /** Copia el archivo enlazado al final de [dest] desde [offset] (reanuda un .part). Como SmbLibrary.download */
    fun download(url: String, dest: File, offset: Long, onChunk: (Long) -> Boolean): Long? {
        // «dl=1»: el registro de accesos del servidor lo apunta como descarga y no como reproducción
        val link = if ("/file?" in url) "$url&dl=1" else url
        val req = Request.Builder().url(link).apply { if (offset > 0) header("Range", "bytes=$offset-") }.build()
        http.newBuilder().readTimeout(60, TimeUnit.SECONDS).build().newCall(req).execute().use { res ->
            if (res.code == 416) return offset   // ya estaba entero
            if (!res.isSuccessful) throw IOException(httpError(res.code))
            val body = res.body ?: throw IOException("Respuesta vacía del servidor")
            // si el servidor no respeta el Range (200), se empieza de cero
            val start = if (res.code == 206) offset else 0L
            // los subtítulos (WebVTT generado al vuelo) llegan sin tamaño: entonces vale lo que se haya recibido
            val length = body.contentLength()
            FileOutputStream(dest, start > 0).use { out ->
                val input = body.byteStream()
                val buf = ByteArray(256 * 1024)
                var total = start
                while (true) {
                    val n = input.read(buf)
                    if (n < 0) break
                    out.write(buf, 0, n)
                    total += n
                    if (!onChunk(total)) return null
                }
                out.fd.sync()
                return if (length >= 0) start + length else total
            }
        }
    }

    /** host y puerto, para comprobar si se llega al servidor sin hacer una petición entera */
    fun hostPort(): Pair<String, Int>? = runCatching {
        val u = URI(base)
        u.host to (if (u.port > 0) u.port else if (u.scheme == "http") 80 else 443)
    }.getOrNull()

    // ---------------------------------------------------------------- utilidades

    private fun abs(path: String) = if (path.startsWith("http")) path else base + path

    private fun Request.Builder.auth() = apply { if (token.isNotEmpty()) header("Authorization", "Bearer $token") }

    private fun post(path: String, body: String, auth: Boolean = true) = Request.Builder().url(base + path)
        .post(body.toRequestBody(JSON))
        .header("X-CineLocal", "1")
        .apply { if (auth) auth() }
        .build()

    private fun call(req: Request): Pair<Int, JsonObject?> = try {
        http.newCall(req).execute().use { res -> res.code to runCatching { json.parseToJsonElement(res.body!!.string()) as JsonObject }.getOrNull() }
    } catch (e: IOException) {
        throw IOException("No se puede conectar con CineLocal Server (${e.message})", e)
    }

    private fun request(req: Request): String {
        try {
            http.newCall(req).execute().use { res: Response ->
                val text = res.body?.string().orEmpty()
                if (!res.isSuccessful) {
                    val msg = runCatching { (json.parseToJsonElement(text) as JsonObject)["error"]?.jsonPrimitive?.contentOrNull }.getOrNull()
                    throw IOException(msg ?: httpError(res.code))
                }
                return text
            }
        } catch (e: IOException) {
            if (e.message?.startsWith("No se puede") == true || e.message?.contains("sesión") == true) throw e
            throw IOException(e.message?.takeIf { it.isNotBlank() && !it.contains("Failed to connect", true) && !it.contains("Unable to resolve", true) }
                ?: "No se puede conectar con CineLocal Server", e)
        }
    }

    private fun httpError(code: Int) = when (code) {
        401 -> "La sesión de CineLocal Server ha caducado: vuelve a conectar en Ajustes"
        403 -> "CineLocal Server no permite esta acción"
        404 -> "No se encuentra el archivo en el servidor"
        else -> "CineLocal Server: error $code"
    }

    companion object {
        private val JSON = "application/json".toMediaType()
        private val json = Json { ignoreUnknownKeys = true; coerceInputValues = true; explicitNulls = false }

        val client: OkHttpClient by lazy {
            OkHttpClient.Builder().connectTimeout(15, TimeUnit.SECONDS).readTimeout(60, TimeUnit.SECONDS).build()
        }

        /** «cine.dominio.com:5443» → «https://cine.dominio.com:5443», sin barra final */
        fun normUrl(u: String): String {
            val s = u.trim().trimEnd('/')
            if (s.isEmpty()) return ""
            return if (Regex("^https?://", RegexOption.IGNORE_CASE).containsMatchIn(s)) s else "https://$s"
        }
    }
}
