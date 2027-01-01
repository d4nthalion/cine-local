package com.cinelocal.android.core

import kotlinx.serialization.Serializable

// Rutas: siempre relativas a la carpeta de la biblioteca y con "/" (p. ej. "Breaking Bad/Temporada 1/x.mkv").

@Serializable
data class SubFile(val path: String, val lang: String? = null, val forced: Boolean = false)

@Serializable
data class Episode(
    val id: String,
    val path: String,
    val fileName: String,
    val size: Long = 0,
    val added: Long = 0,
    val season: Int,
    val episode: Int,
    val episodeEnd: Int? = null,
    val guessed: Boolean = false,
    val subs: List<SubFile> = emptyList()
) {
    val label get() = "T$season:E$episode" + (episodeEnd?.let { "-$it" } ?: "")
}

@Serializable
data class LibraryItem(
    val id: String,
    val type: String,                 // "movie" | "series"
    val path: String,
    val title: String,
    val year: Int? = null,
    val fileName: String? = null,
    val size: Long = 0,
    val added: Long = 0,
    val seasons: List<Int> = emptyList(),
    val episodes: List<Episode> = emptyList(),
    val subs: List<SubFile> = emptyList(),
    val tags: List<String> = emptyList(),      // etiquetas propias de los administradores («VOSE», «4K»…)
    val versions: List<MovieVersion> = emptyList(),   // varias versiones de la película, la de por defecto primero (Versions)
    val version: String? = null                // el nombre de la versión elegida (Versions.only)
) {
    val isMovie get() = type == "movie"
}

@Serializable
data class LibraryData(
    val items: List<LibraryItem> = emptyList(),
    val scannedAt: Long = 0,
    val error: String? = null,
    val links: Map<String, String> = emptyMap()   // CineLocal Server: ruta del archivo → enlace firmado (vídeo y subtítulos)
)

@Serializable
data class CastMember(val name: String, val character: String? = null, val photo: String? = null)

@Serializable
data class EpisodeMeta(
    val name: String? = null,
    val overview: String? = null,
    val still: String? = null,
    val runtime: Int? = null,
    val airDate: String? = null
)

@Serializable
data class SeasonMeta(
    val name: String? = null,
    val overview: String? = null,
    val poster: String? = null,
    val episodes: Map<Int, EpisodeMeta> = emptyMap()
)

@Serializable
data class Meta(
    val tmdbId: Int,
    val title: String,
    val originalTitle: String? = null,
    val tagline: String? = null,
    val overview: String? = null,
    val year: Int? = null,
    val endYear: Int? = null,
    val runtime: Int? = null,
    val rating: Double? = null,
    val genres: List<String> = emptyList(),
    val poster: String? = null,
    val backdrop: String? = null,
    val logo: String? = null,
    val certification: String? = null,
    val director: String? = null,
    val creators: String? = null,
    val cast: List<CastMember> = emptyList(),
    val trailer: String? = null,
    val seasons: Map<Int, SeasonMeta> = emptyMap(),
    /** saga de TMDB a la que pertenece la película (Sagas) */
    val collection: MetaCollection? = null,
    /** directores con su foto (Directores) */
    val directors: List<Person> = emptyList(),
    /** guionistas, con su número de TMDB (sólo las películas) */
    val writers: List<Person> = emptyList(),
    /** series en emisión: la temporada que viene, con las fechas de sus episodios (lo pone el servidor) */
    val coming: ComingSeason? = null
)

@Serializable
data class ComingSeason(val season: Int, val name: String? = null, val airDate: String? = null, val episodes: Map<Int, EpisodeMeta> = emptyMap())

@Serializable
data class MetaCollection(val id: Int, val name: String, val poster: String? = null, val backdrop: String? = null)

@Serializable
data class Person(val id: Int? = null, val name: String, val photo: String? = null)

/** Metadatos guardados de un título. tmdbId == null: se buscó y no se encontró. */
@Serializable
data class MetaEntry(
    val tmdbId: Int? = null,
    val meta: Meta? = null,
    val lang: String,
    val at: Long,
    val manual: Boolean = false,
    val seasons: List<Int> = emptyList()
)

/** Progreso por archivo, en segundos (mismo formato que progress.json del escritorio) */
@Serializable
data class Progress(val pos: Double = 0.0, val dur: Double = 0.0, val watched: Boolean = false, val at: Long = 0, val lb: Boolean = false,   // lb: marcada por Letterboxd
    val v: String? = null, val own: Progress? = null)   // de otra versión de la película (ver Versions)

/**
 * Título guardado en una lista propia (como src/main/lists.js): por su ficha de TMDB, así puede no estar en la
 * biblioteca y vale igual en el móvil, el PC y el servidor. Sin ficha, por el id de la biblioteca ("id:<id>").
 */
@Serializable
data class ListEntry(
    val key: String,
    val tmdb: Int? = null,
    val id: String? = null,
    val type: String = "movie",
    val title: String = "",
    val year: Int? = null,
    val poster: String? = null,
    val backdrop: String? = null,
    /** por qué está en la lista (la ve también con quien se comparte) */
    val note: String? = null
)

/** Con quién comparte una lista y si pueden cambiarla */
@Serializable
data class ListShare(val to: List<String> = emptyList(), val edit: Boolean = false)

@Serializable
data class UserList(
    val id: String, val name: String, val items: List<ListEntry> = emptyList(), val created: Long = 0,
    val description: String = "", val ranked: Boolean = false, val share: ListShare? = null,
    /** la clave de su enlace público, si lo tiene */
    val link: String? = null
)

/** Una lista que otro comparte contigo; [edit]: puedes añadir y quitar títulos */
@Serializable
data class SharedList(
    val owner: String, val id: String, val name: String, val items: List<ListEntry> = emptyList(), val edit: Boolean = false,
    val description: String = "", val ranked: Boolean = false
) {
    val key get() = "$owner/$id"
    fun asList() = UserList(id, name, items, description = description, ranked = ranked)
}

/** Algo que te ha recomendado otro */
@Serializable
data class Recommendation(val id: String, val from: String = "", val text: String = "", val at: Long = 0, val entry: ListEntry, val itemId: String? = null)

@Serializable
data class Social(val recs: List<Recommendation> = emptyList(), val shared: List<SharedList> = emptyList())

@Serializable
data class UserState(
    val favorites: List<String> = emptyList(),
    val lists: List<UserList> = emptyList(),      // la Watchlist (la primera) y las listas propias
    val requested: Map<String, Long> = emptyMap(),   // películas pedidas por ntfy: clave de Letterboxd (o "tmdb:<id>" si se buscó en TMDB) → cuándo
    /** quitados a mano de «Continuar viendo»: id del título → cuándo (vuelven al ver algo suyo después) */
    val contHidden: Map<String, Long> = emptyMap(),
    /** ocultados de Inicio, Películas y Series: clave de lista del título → cuándo (Lists.isHidden) */
    val hidden: Map<String, Long> = emptyMap()
)

@Serializable
data class Settings(
    val libraryPath: String = "",        // \\EQUIPO\Carpeta o smb://equipo/carpeta
    val nasMode: Boolean = false,        // la carpeta está en un NAS: el usuario y la contraseña son los del NAS
    val serverMode: Boolean = false,     // la biblioteca viene de CineLocal Server (el NAS por HTTPS, sin VPN)
    val serverUrl: String = "",          // https://tu-nas.synology.me:5443
    val serverUser: String = "",
    val serverToken: String = "",        // sesión del servidor (30 días); la contraseña no se guarda
    val smbUser: String = "",
    val smbPassword: String = "",
    val tmdbKey: String = "",
    val metaLang: String = "es-ES",
    val region: String = "ES",
    val audioLang: String = "spa",
    val subLang: String = "spa",
    val subMode: String = "foreign",     // always | foreign | off
    val subSize: String = "m",           // tamaño de los subtítulos de texto: s | m | l | xl (como en la web y el escritorio)
    val subBg: String = "none",          // fondo: none (letra blanca con borde) | box (franja negra semitransparente)
    val autoplayNext: Boolean = true,
    val lbUser: String = "",             // usuario de Letterboxd
    val lbMarkWatched: Boolean = true,   // marcar como vistas las películas que ya has visto en Letterboxd
    val ntfyServer: String = "",         // vacío: https://ntfy.sh
    val ntfyTopic: String = "",          // tema de ntfy al que llegan las peticiones de descarga
    val ntfyToken: String = "",          // token de acceso, sólo si el tema está protegido
    val autoUpdate: Boolean = true,      // buscar actualizaciones en GitHub al abrir la app
    val downloadWifiOnly: Boolean = true // descargar para ver sin conexión solo con Wi-Fi
) {
    val server get() = serverMode && serverUrl.isNotBlank() && serverToken.isNotBlank()
    val configured get() = if (serverMode) server else libraryPath.isNotBlank()
    val ntfyReady get() = ntfyTopic.isNotBlank()
}

/** Un título con sus metadatos, listo para pintar */
data class Title(val item: LibraryItem, val meta: Meta?) {
    val id get() = item.id
    val name get() = meta?.title ?: item.title
    val year get() = meta?.year ?: item.year
    val isMovie get() = item.isMovie
}
