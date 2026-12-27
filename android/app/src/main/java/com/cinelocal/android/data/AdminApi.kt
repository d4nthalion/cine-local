package com.cinelocal.android.data

import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/**
 * Lo de administración de CineLocal Server (lo mismo que la web): descargas con aMule, usuarios, avisos,
 * etiquetas, carátulas y colecciones. Sólo lo usan los administradores (y los moderadores en lo suyo).
 */
class AdminApi(private val sv: CineServer) {

    // ---------------------------------------------------------------- aMule

    @Serializable data class AmuleStatus(
        val server: String = "off", val serverName: String = "", val kad: String = "off", val kadContacts: Int = 0,
        val down: Long = 0, val up: Long = 0, val freeBytes: Long? = null
    )
    @Serializable data class Transfer(
        val hash: String, val name: String = "", val size: Long = 0, val done: Long = 0, val progress: Double = 0.0,
        val speed: Long = 0, val sources: Int = 0, val sourcesTotal: Int = 0, val state: String = "waiting",
        val priority: String = "normal", val target: String? = null, val by: String? = null
    )
    @Serializable data class Suggestion(val type: String = "movie", val tmdb: Int = 0, val title: String = "", val year: Int? = null)
    @Serializable data class Pending(
        val hash: String, val name: String = "", val size: Long = 0, val reason: String? = null,
        val suggestion: Suggestion? = null, val dest: String = "", val version: String = "", val by: String? = null, val at: Long = 0
    )
    @Serializable data class Placed(val hash: String = "", val name: String = "", val dest: String? = null, val by: String? = null, val at: Long = 0)
    @Serializable data class Downloads(
        val ok: Boolean = false, val code: String? = null, val error: String? = null, val status: AmuleStatus? = null,
        val downloads: List<Transfer> = emptyList(), val pending: List<Pending> = emptyList(), val placed: List<Placed> = emptyList(),
        val canWrite: Boolean = true
    )
    @Serializable data class SearchHit(val hash: String, val name: String = "", val size: Long = 0, val sources: Int = 0, val complete: Int = 0)
    @Serializable data class SearchPage(val message: String = "", val results: List<SearchHit> = emptyList(), val done: Boolean = true, val expired: Boolean = false)
    @Serializable data class Crumb(val path: String = "", val name: String = "")
    @Serializable data class Folders(val path: String = "", val label: String = "", val crumbs: List<Crumb> = emptyList(), val dirs: List<Crumb> = emptyList())

    /** Para qué título es una descarga (así se coloca sola al terminar) */
    data class Target(val tmdb: Int, val type: String, val title: String, val year: Int?)

    fun downloads(): Downloads = json.decodeFromString(sv.rawGet("/api/downloads"))
    fun folders(path: String): Folders = json.decodeFromString(sv.rawGet("/api/downloads/folders?path=" + enc(path)))

    fun search(query: String): SearchPage = json.decodeFromString(dl(buildJsonObject { put("action", "search"); put("query", query); put("method", "global") }))
    fun searchResults(): SearchPage = json.decodeFromString(dl(buildJsonObject { put("action", "results") }))

    /** version: la película ya se tiene y se añade como otra versión suya, con ese nombre */
    fun download(hash: String, target: Target?, dest: String?, version: String? = null) {
        dl(buildJsonObject {
            put("action", "download"); put("hash", hash)
            if (!dest.isNullOrEmpty()) put("dest", dest)
            if (target != null) put("entry", entryJson(target))
            if (!version.isNullOrBlank()) put("version", version)
        })
    }
    /** pause | resume | cancel | priohigh… */
    fun fileOp(hash: String, op: String) { dl(buildJsonObject { put("action", "op"); put("hash", hash); put("op", op) }) }
    fun place(hash: String, target: Target, season: Int?, episode: Int?, dest: String?, version: String? = null) {
        dl(buildJsonObject {
            put("action", "place"); put("hash", hash)
            if (!version.isNullOrBlank()) put("version", version)
            if (!dest.isNullOrEmpty()) put("dest", dest)
            put("entry", buildJsonObject {
                put("tmdb", target.tmdb); put("type", target.type); put("title", target.title)
                target.year?.let { put("year", it) }
                season?.let { put("season", it) }; episode?.let { put("episode", it) }
            })
        })
    }
    fun dismiss(hash: String) { dl(buildJsonObject { put("action", "dismiss"); put("hash", hash) }) }
    fun clearPlaced() { dl(buildJsonObject { put("action", "clearPlaced") }) }
    fun connect() { dl(buildJsonObject { put("action", "connect") }) }

    private fun entryJson(t: Target) = buildJsonObject {
        put("tmdb", t.tmdb); put("type", t.type); put("title", t.title); t.year?.let { put("year", it) }
    }
    private fun dl(body: JsonObject) = sv.rawPost("/api/downloads", body.toString())

    // ---------------------------------------------------------------- usuarios

    @Serializable data class UserRow(
        val name: String, val mode: String = "all", val blocked: Boolean = false, val mod: List<String> = emptyList(),
        val dl: Boolean = false, val tv: Boolean = false, val folders: List<String> = emptyList(), val seenAt: Long? = null,
        val count: Int = 0, val role: String? = null, val online: Boolean = false
    )
    @Serializable data class Source(val key: String, val label: String = "")
    @Serializable data class PrivateFolder(val path: String, val users: List<String> = emptyList(), val label: String = "")
    @Serializable data class Users(
        val users: List<UserRow> = emptyList(), val sources: List<Source> = emptyList(),
        val folders: List<PrivateFolder> = emptyList()
    )

    fun users(): Users = json.decodeFromString(sv.rawGet("/api/users"))
    /** Cambia lo que se pase (lo demás se queda como está) */
    fun setUser(name: String, blocked: Boolean? = null, mod: List<String>? = null, dl: Boolean? = null, tv: Boolean? = null, folders: List<String>? = null): UserRow =
        json.decodeFromString(sv.rawPost("/api/users", buildJsonObject {
            put("name", name)
            blocked?.let { put("blocked", it) }
            dl?.let { put("dl", it) }
            tv?.let { put("tv", it) }
            mod?.let { put("mod", JsonArray(it.map(::JsonPrimitive))) }
            folders?.let { put("folders", JsonArray(it.map(::JsonPrimitive))) }
        }.toString()))

    /** Vincula una tele (Android TV) con el código de 6 letras que enseña: queda con la sesión de quien lo escribe */
    fun linkTv(code: String) { sv.rawPost("/api/tv/link", buildJsonObject { put("code", code) }.toString()) }

    // ---------------------------------------------------------------- avisos

    @Serializable data class Announcement(
        val id: String, val kind: String = "message", val title: String? = null, val name: String? = null, val text: String = "",
        val popup: Boolean = false, val to: List<String> = emptyList(), val createdAt: Long = 0, val createdBy: String? = null,
        val poster: String? = null,
        /** «Próximamente»: fecha del estreno digital y cuándo llegó a la biblioteca */
        val date: String? = null, val arrivedAt: Long? = null
    )
    @Serializable private data class Announcements(val items: List<Announcement> = emptyList())

    fun announcements(): List<Announcement> = json.decodeFromString<Announcements>(sv.rawGet("/api/announcements")).items
    /** kind: title (target = id del título) · collection (target, name, items) · message (title) */
    fun announce(kind: String, text: String, popup: Boolean, to: List<String>, target: String? = null, title: String? = null, name: String? = null, items: List<String>? = null) {
        sv.rawPost("/api/announcements", buildJsonObject {
            put("op", "create"); put("kind", kind); put("text", text); put("popup", popup)
            put("to", JsonArray(to.map(::JsonPrimitive)))
            target?.let { put("target", it) }; title?.let { put("title", it) }; name?.let { put("name", it) }
            items?.let { put("items", JsonArray(it.map(::JsonPrimitive))) }
        }.toString())
    }
    fun deleteAnnouncement(id: String) { sv.rawPost("/api/announcements", buildJsonObject { put("op", "delete"); put("id", id) }.toString()) }

    // ---------------------------------------------------------------- fichas

    fun setTags(itemId: String, tags: List<String>) {
        sv.rawPost("/api/item/${enc(itemId)}/tags", buildJsonObject { put("tags", JsonArray(tags.map(::JsonPrimitive))) }.toString())
    }
    @Serializable data class PosterOpt(val url: String, val thumb: String = "", val lang: String? = null)
    @Serializable data class Posters(val posters: List<PosterOpt> = emptyList(), val current: String? = null, val custom: Boolean = false)
    fun posters(itemId: String): Posters = json.decodeFromString(sv.rawGet("/api/item/${enc(itemId)}/posters"))
    /** null: la de la ficha de TMDB */
    fun setPoster(itemId: String, url: String?) {
        sv.rawPost("/api/item/${enc(itemId)}/poster", buildJsonObject { if (url != null) put("poster", url) }.toString())
    }

    // ---------------------------------------------------------------- colecciones

    /** [backdrop]: "" para el automático (el del primer título), null para no cambiarlo */
    /** extra: lo que se enseña de los que no están en la biblioteca (por su clave de TMDB en items) */
    fun updateCollection(
        id: String, name: String?, items: List<String>?, description: String? = null, ranked: Boolean? = null, backdrop: String? = null,
        extra: List<CineServer.Missing> = emptyList()
    ) {
        sv.rawPost("/api/collections", buildJsonObject {
            put("op", "update"); put("id", id)
            if (extra.isNotEmpty()) put("extra", JsonArray(extra.map { m ->
                buildJsonObject {
                    put("key", m.key); put("title", m.title); m.year?.let { put("year", it) }
                    m.poster?.let { put("poster", it) }; m.backdrop?.let { put("backdrop", it) }; put("overview", m.overview.take(600))
                }
            }))
            name?.let { put("name", it) }; description?.let { put("description", it) }
            ranked?.let { put("ranked", it) }
            backdrop?.let { if (it.isEmpty()) put("backdrop", kotlinx.serialization.json.JsonNull) else put("backdrop", it) }
            items?.let { put("items", JsonArray(it.map(::JsonPrimitive))) }
        }.toString())
    }
    fun createCollection(name: String, items: List<String>) {
        sv.rawPost("/api/collections", buildJsonObject { put("op", "create"); put("name", name); put("items", JsonArray(items.map(::JsonPrimitive))) }.toString())
    }
    fun deleteCollection(id: String) { sv.rawPost("/api/collections", buildJsonObject { put("op", "delete"); put("id", id) }.toString()) }

    // ---------------------------------------------------------------- Wrapped (temporadas)

    @Serializable data class WrappedSeason(
        val id: String, val name: String = "", val start: String = "", val end: String? = null, val publishAt: String? = null,
        val builtAt: Long? = null, val publishedAt: Long? = null, val includeBulk: List<String> = emptyList(),
        /** counting · closed · built · published */
        val status: String = "counting"
    )
    @Serializable data class WrappedSeasons(val seasons: List<WrappedSeason> = emptyList())
    @Serializable data class WrappedUser(val name: String, val minutes: Int = 0, val movies: Int = 0, val episodes: Int = 0, val bulk: Int = 0, val includeBulk: Boolean = false)
    @Serializable data class WrappedUsers(val users: List<WrappedUser> = emptyList())

    fun wrappedSeasons(): List<WrappedSeason> = json.decodeFromString<WrappedSeasons>(sv.rawGet("/api/wrapped")).seasons
    fun wrappedUsers(id: String): List<WrappedUser> = json.decodeFromString<WrappedUsers>(sv.rawGet("/api/wrapped/${enc(id)}/users")).users
    /** start · close · reopen · edit · build · publish · unpublish · bulk · delete (server/wrapped.js). Devuelve todas */
    fun wrappedOp(op: String, id: String? = null, fill: kotlinx.serialization.json.JsonObjectBuilder.() -> Unit = {}): List<WrappedSeason> =
        json.decodeFromString<WrappedSeasons>(sv.rawPost("/api/wrapped", buildJsonObject { put("op", op); id?.let { put("id", it) }; fill() }.toString())).seasons

    private fun enc(s: String) = java.net.URLEncoder.encode(s, "UTF-8").replace("+", "%20")

    companion object {
        private val json = Json { ignoreUnknownKeys = true; coerceInputValues = true; explicitNulls = false }
        @Suppress("unused") private val strList = ListSerializer(String.serializer())
    }
}
