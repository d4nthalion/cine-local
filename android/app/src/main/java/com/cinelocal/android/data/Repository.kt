package com.cinelocal.android.data

import android.content.Context
import android.net.ConnectivityManager
import android.net.Uri
import com.cinelocal.android.core.Episode
import com.cinelocal.android.core.LbEntry
import com.cinelocal.android.core.Letterboxd
import com.cinelocal.android.core.ListEntry
import com.cinelocal.android.core.Lists
import com.cinelocal.android.core.UserList
import com.cinelocal.android.core.SharedList
import com.cinelocal.android.core.Social
import com.cinelocal.android.core.LibraryData
import com.cinelocal.android.core.LibraryItem
import com.cinelocal.android.core.LibraryScanner
import com.cinelocal.android.core.MetaEntry
import com.cinelocal.android.core.Profile
import com.cinelocal.android.core.ProfileCard
import com.cinelocal.android.core.Progress
import com.cinelocal.android.core.SegRequest
import com.cinelocal.android.core.Settings
import com.cinelocal.android.core.Title
import com.cinelocal.android.core.UserState
import com.cinelocal.android.core.Versions
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.serializer
import java.io.File
import java.io.IOException
import java.util.concurrent.atomic.AtomicInteger
import java.net.InetSocketAddress
import java.net.Socket

data class Status(
    val scanning: Boolean = false,
    val metaDone: Int = 0,
    val metaTotal: Int = 0,
    val message: String? = null,
    /** «Deshacer» en el aviso */
    val undo: (() -> Unit)? = null
)

/** Estado de la app: biblioteca, metadatos, progreso y ajustes (equivalente a main.js en escritorio) */
class Repository(private val context: Context) {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val dir: File = context.filesDir

    private fun <T> store(name: String, ser: kotlinx.serialization.KSerializer<T>, def: T) = JsonStore(File(dir, name), ser, def, scope)

    val settings = store("settings.json", Settings.serializer(), Settings())
    val library = store("library.json", LibraryData.serializer(), LibraryData())
    val metadata = store("metadata.json", MapSerializer(String.serializer(), MetaEntry.serializer()), emptyMap())
    val progress = store("progress.json", MapSerializer(String.serializer(), Progress.serializer()), emptyMap())
    val userState = store("state.json", UserState.serializer(), UserState())

    /** Actualizaciones desde las releases de GitHub */
    val updater = Updater(context, scope, dir) { settings.value.autoUpdate }

    private val _status = MutableStateFlow(Status())
    val status: StateFlow<Status> = _status.asStateFlow()

    /** Biblioteca con sus metadatos */
    val titles: StateFlow<List<Title>> = combine(library.flow, metadata.flow) { lib, meta ->
        lib.items.map { Title(it, meta[it.id]?.meta) }
    }.stateIn(scope, SharingStarted.Eagerly, emptyList())

    fun title(id: String): Title? = titles.value.firstOrNull { it.id == id }

    // ---------------------------------------------------------------- descargas y modo sin conexión

    /** Descargas para ver sin el PC (cola, servicio y archivos locales), desde la carpeta de red o desde CineLocal Server */
    val downloads = DownloadManager(context, scope, dir, { settings.value }) {
        if (settings.value.server) FileSource { path, dest, offset, onChunk ->
            val url = library.value.links[path] ?: throw IOException("Vuelve a cargar la biblioteca para descargar este archivo")
            server().download(url, dest, offset, onChunk)
        } else SmbLibrary(location(), credentials())
    }

    /** El último escaneo no pudo leer la carpeta compartida: solo se puede ver lo descargado */
    val offline: StateFlow<Boolean> = library.flow.map { it.error != null && it.items.isNotEmpty() }
        .stateIn(scope, SharingStarted.Eagerly, false)

    /** Filtro rápido "solo lo descargado" de Inicio, Películas y Series */
    val onlyDownloaded = MutableStateFlow(false)

    // ---------------------------------------------------------------- saltar intro (TheIntroDB)

    /** Tramos de intro, resumen y créditos, con caché en skip.json */
    val introDb = IntroDb(dir, scope, version = { updater.installed }, own = { r -> if (settings.value.server) server().segments(r) else null })

    /** Qué preguntar a TheIntroDB por una película ([e] null) o un episodio; null si el título no está identificado en TMDB */
    fun segRequest(t: Title, e: Episode?): SegRequest? {
        val id = t.meta?.tmdbId ?: return null
        return if (t.isMovie || e == null) SegRequest(id) else SegRequest(id, e.season, e.episode)
    }

    init {
        ensureLocalWatchlist()
        // Lo descargado (o en cola) guarda sus tramos al pedirlo, para tener el botón sin conexión
        @OptIn(kotlinx.coroutines.FlowPreview::class)
        scope.launch {
            combine(downloads.index.flow, titles) { idx, ts ->
                val byId = ts.associateBy { it.id }
                idx.files.mapNotNull { f ->
                    val t = byId[f.itemId] ?: return@mapNotNull null
                    segRequest(t, f.episodeId?.let { id -> t.item.episodes.firstOrNull { it.id == id } })
                }
            }.distinctUntilChanged().debounce(2000).collect { introDb.prefetch(it) }
        }
    }

    // ---------------------------------------------------------------- Letterboxd

    val letterboxd = LetterboxdService(
        context, dir, scope,
        tmdb = { settings.value.let { Tmdb(it.tmdbKey, it.metaLang, it.region) } },
        libraryIndex = ::libraryIndex,
        onUpdated = ::markLetterboxdWatched
    )

    /** Películas de Letterboxd con su id de TMDB */
    val lbEntries: StateFlow<List<LbEntry>> = letterboxd.store.flow
        .map { letterboxd.entries(it) }
        .stateIn(scope, SharingStarted.Eagerly, emptyList())

    /** Por id de TMDB, para cruzarlas con la biblioteca */
    val lbById: StateFlow<Map<Int, LbEntry>> = lbEntries
        .map { list -> list.filter { it.tmdbId != null }.associateBy { it.tmdbId!! } }
        .stateIn(scope, SharingStarted.Eagerly, emptyMap())

    /** Título y año de cada película de la biblioteca -> su id de TMDB */
    private fun libraryIndex(): Map<String, Int> {
        val out = HashMap<String, Int>()
        for (t in titles.value) {
            val id = t.meta?.tmdbId ?: continue
            if (!t.isMovie) continue
            val year = t.meta.year ?: t.item.year
            for (name in listOf(t.meta.title, t.meta.originalTitle, t.item.title)) if (!name.isNullOrBlank()) out[Letterboxd.keyOf(name, year)] = id
        }
        return out
    }

    /** Marca como vistas las películas de la biblioteca vistas en Letterboxd, si no tienen progreso en CineLocal */
    fun markLetterboxdWatched() {
        if (!settings.value.lbMarkWatched || settings.value.server) return
        // de lo guardado, no de lbEntries: justo después de sincronizar aún puede tener la lista anterior
        val seen = letterboxd.entries().filter { it.film.watched }.mapNotNull { it.tmdbId }.toSet()
        val now = System.currentTimeMillis()
        val add = titles.value.filter { it.isMovie && it.meta?.tmdbId in seen && progress.value[it.item.path] == null }
            .associate { it.item.path to Progress(watched = true, at = now, lb = true) }
        if (add.isNotEmpty()) progress.update { it + add }
    }

    fun lbSync(full: Boolean = true) = letterboxd.sync(settings.value.lbUser, full)

    fun lbImport(bytes: ByteArray) = letterboxd.importExport(bytes, settings.value.lbUser)

    /** Al abrir: sincronización completa si cambió el usuario o hace más de 3 días; si no, sólo lo último (RSS) */
    fun autoSyncLetterboxd() = scope.launch {
        delay(15_000)   // después del escaneo y los metadatos, como en escritorio
        val user = settings.value.lbUser
        if (user.isBlank()) return@launch
        val d = letterboxd.store.value
        val full = d.user != Letterboxd.cleanUser(user) || System.currentTimeMillis() - d.fullAt > 3L * 24 * 3600 * 1000
        letterboxd.sync(user, full)
    }

    /** Un aviso abajo, con «Deshacer» si se da cómo */
    fun say(message: String?, undo: (() -> Unit)? = null) = _status.update { it.copy(message = message, undo = undo) }
    fun clearMessage() = say(null)

    // ---------------------------------------------------------------- ajustes

    fun saveSettings(new: Settings) {
        val old = settings.value
        settings.set(new)
        if (old.server != new.server) { swapLibrary(toServer = new.server); ensureLocalWatchlist() }
        val libraryChanged = old.libraryPath != new.libraryPath || old.smbUser != new.smbUser || old.smbPassword != new.smbPassword ||
            old.server != new.server || old.serverUrl != new.serverUrl || old.serverToken != new.serverToken
        if (old.libraryPath != new.libraryPath && !new.server) library.set(LibraryData())
        if (libraryChanged) scan()
        else if (old.tmdbKey != new.tmdbKey || old.metaLang != new.metaLang) fetchMissingMetadata()
        if (Letterboxd.cleanUser(old.lbUser) != Letterboxd.cleanUser(new.lbUser)) {
            if (letterboxd.store.value.user.isNotEmpty()) letterboxd.reset()
            if (new.lbUser.isNotBlank()) letterboxd.sync(new.lbUser, full = true)
        }
        if (!old.lbMarkWatched && new.lbMarkWatched) markLetterboxdWatched()
    }

    // ---------------------------------------------------------------- CineLocal Server

    private fun server(s: Settings = settings.value) = CineServer(s.serverUrl, s.serverToken)

    /** Inicia sesión en el servidor con el usuario de DSM; devuelve el token (lanza CineServer.LoginException) */
    suspend fun serverLogin(url: String, user: String, password: String, otp: String?): String = withContext(Dispatchers.IO) {
        CineServer(url).login(user, password, otp)
    }

    suspend fun serverLogout() = withContext(Dispatchers.IO) { Push.unregister(context, server()); server().logout(); profile.set(Profile()); people.value = emptyList(); others.value = emptyMap(); me.value = null; social.value = Social(); awardsCache.clear(); rankings.value = emptyMap(); maps.value = emptyMap() }

    // La biblioteca, los metadatos, el progreso y las listas de la carpeta de red se guardan aparte mientras se usa
    // el servidor (y al revés), para que cambiar de origen no mezcle ni pierda nada
    private val stash = mapOf(
        true to Stash(store("library.server.json", LibraryData.serializer(), LibraryData()), store("metadata.server.json", MapSerializer(String.serializer(), MetaEntry.serializer()), emptyMap()),
            store("progress.server.json", MapSerializer(String.serializer(), Progress.serializer()), emptyMap()), store("favorites.server.json", ListSerializer(String.serializer()), emptyList()), store("lists.server.json", ListSerializer(UserList.serializer()), emptyList())),
        false to Stash(store("library.local.json", LibraryData.serializer(), LibraryData()), store("metadata.local.json", MapSerializer(String.serializer(), MetaEntry.serializer()), emptyMap()),
            store("progress.local.json", MapSerializer(String.serializer(), Progress.serializer()), emptyMap()), store("favorites.local.json", ListSerializer(String.serializer()), emptyList()), store("lists.local.json", ListSerializer(UserList.serializer()), emptyList()))
    )

    private class Stash(
        val library: JsonStore<LibraryData>, val metadata: JsonStore<Map<String, MetaEntry>>,
        val progress: JsonStore<Map<String, Progress>>, val favorites: JsonStore<List<String>>, val lists: JsonStore<List<UserList>>
    )

    private fun swapLibrary(toServer: Boolean) {
        stash.getValue(!toServer).apply {
            library.set(this@Repository.library.value); metadata.set(this@Repository.metadata.value)
            progress.set(this@Repository.progress.value); favorites.set(userState.value.favorites); lists.set(userState.value.lists)
        }
        stash.getValue(toServer).apply {
            this@Repository.library.set(library.value); this@Repository.metadata.set(metadata.value)
            this@Repository.progress.set(progress.value); userState.update { it.copy(favorites = favorites.value, lists = lists.value) }
        }
        onlyDownloaded.value = false
    }

    /** Ruta del archivo → id del vídeo en el servidor (película o episodio) */
    private fun serverId(path: String): String? {
        for (it in library.value.items) {
            if (it.isMovie) { if (it.path == path) return it.id; it.versions.firstOrNull { v -> v.path == path }?.let { v -> return v.id } } else it.episodes.firstOrNull { e -> e.path == path }?.let { e -> return e.id }
        }
        return null
    }

    private val progressSent = HashMap<String, Long>()
    /** Archivos que ya se han mandado como vistos: durante los créditos no se vuelven a mandar cada 10 s */
    private val watchedSent: MutableSet<String> = java.util.Collections.synchronizedSet(HashSet())

    /** Envía el progreso al servidor como mucho cada 10 s por archivo (siempre si se ha terminado) */
    private fun syncProgress(path: String, p: Progress, force: Boolean) {
        if (!settings.value.server) return
        if (!p.watched) watchedSent.remove(path)
        else if (!watchedSent.add(path)) return
        val now = System.currentTimeMillis()
        if (!force && !p.watched && now - (progressSent[path] ?: 0) < 10_000) return
        progressSent[path] = now
        val id = serverId(path) ?: return
        scope.launch(Dispatchers.IO) {
            runCatching { if (p.watched) server().mark(listOf(path), true, source = "player") else server().reportProgress(id, p.pos, p.dur) }
                .onFailure { if (p.watched) watchedSent.remove(path) }   // sin conexión: se reintenta en el siguiente
        }
    }

    /**
     * Biblioteca del servidor. El progreso se junta con el del móvil: lo más reciente de cada archivo gana. Lo que el
     * servidor ya no tiene sólo se sube si es de después de la última vez que se bajó (visto sin conexión); si es de
     * antes, es que se quitó en otro sitio (desmarcar como visto lo borra) y no hay que resucitarlo
     */
    private fun scanServer() {
        val r = server().library()
        collections.value = r.collections
        collectionsSeenAt.value = r.collectionsSeenAt
        news.value = r.news
        wrapped.value = r.wrapped
        upcoming.value = r.upcoming
        social.value = r.social
        Push.sync(context)   // apunta el móvil para los avisos push (sólo la primera vez o si algo cambia)
        val now = System.currentTimeMillis()
        val lastSync = library.value.scannedAt
        val lang = settings.value.metaLang
        library.set(LibraryData(r.items, now, r.error, r.links))
        metadata.set(r.items.associate { it.id to MetaEntry(r.meta[it.id]?.tmdbId, r.meta[it.id], lang, now, seasons = it.seasons) })
        // archivo por archivo; lo de las películas con versiones se vuelve a calcular al final
        val remote = Versions.raw(r.progress)
        val newer = Versions.raw(progress.value).filter { (k, v) -> remote[k]?.let { v.at > it.at } ?: (v.at > lastSync) }
        progress.set(r.items.fold(remote + newer) { all, it -> Versions.refresh(it, all) })
        // lo visto sin conexión (descargado) sube ahora
        for ((k, v) in newer) syncProgress(k, v, force = true)
        userState.update { it.copy(favorites = r.favorites, lists = r.lists, contHidden = r.contHidden, hidden = r.hidden) }
        ratings.value = r.ratings
        loadServerExtras()
    }

    private fun location(s: Settings = settings.value): SmbLocation =
        SmbLocation.parse(s.libraryPath) ?: throw IOException("Ruta de red no válida. Escríbela como \\\\EQUIPO\\Carpeta")

    private fun credentials(s: Settings = settings.value) = SmbCredentials(s.smbUser, s.smbPassword)

    /** Prueba la conexión con la carpeta de red; devuelve un resumen de lo que hay */
    suspend fun testConnection(s: Settings): String = withContext(Dispatchers.IO) {
        SmbLibrary(location(s), credentials(s)).use { fs ->
            val entries = fs.list("")
            val dirs = entries.count { it.isDir }
            val files = entries.count { !it.isDir }
            "Conectado: $dirs carpetas y $files archivos"
        }
    }

    suspend fun testTmdb(key: String) = withContext(Dispatchers.IO) { Tmdb(key).test() }

    /**
     * Si ahora mismo se llega al PC de la carpeta compartida (no depende del último escaneo, que puede ser
     * de antes de quitar el Wi-Fi): sin red no hay nada que probar; con red, se intenta abrir una conexión
     * al puerto SMB. Hace red: nunca desde el hilo principal.
     */
    fun pcReachable(timeoutMs: Int = 2000): Boolean {
        val s = settings.value
        val (host, port) = if (s.server) server(s).hostPort() ?: return false
            else SmbLocation.parse(s.libraryPath)?.let { it.host to (it.port ?: 445) } ?: return false
        val cm = context.getSystemService(ConnectivityManager::class.java)
        if (cm != null && cm.activeNetwork == null) return false
        return try {
            Socket().use { it.connect(InetSocketAddress(host, port), timeoutMs) }
            true
        } catch (_: Exception) {
            false
        }
    }

    /** Dirección por SMB para LibVLC. Lanza IOException si la ruta de red de Ajustes no es válida. */
    fun playbackUri(relPath: String): Uri {
        if (settings.value.server) {
            val url = library.value.links[relPath] ?: throw IOException("Vuelve a cargar la biblioteca: falta el enlace a este vídeo en el servidor.")
            return Uri.parse(url)
        }
        return SmbLibrary.playbackUri(location(), credentials(), relPath)
    }

    // ---------------------------------------------------------------- escaneo

    private var scanJob: Job? = null

    fun scan() {
        if (!settings.value.configured || scanJob?.isActive == true) return
        scanJob = scope.launch {
            _status.update { it.copy(scanning = true) }
            try {
                if (settings.value.server) {
                    withContext(Dispatchers.IO) { scanServer() }
                } else {
                    val items = withContext(Dispatchers.IO) {
                        SmbLibrary(location(), credentials()).use { LibraryScanner.scan(it) }
                    }
                    library.set(LibraryData(items, System.currentTimeMillis(), null))
                }
                onlyDownloaded.value = false
            } catch (e: Exception) {
                // Si el equipo no está encendido, se conserva la biblioteca conocida
                // errores de red en español ("failed to connect … ENETUNREACH" no le dice nada a nadie)
                val msg = DownloadManager.friendly(e)
                library.update { it.copy(error = msg) }
                say(msg)
            } finally {
                _status.update { it.copy(scanning = false) }
            }
            fetchMissingMetadata()
        }
    }

    // ---------------------------------------------------------------- metadatos

    private var metaJob: Job? = null

    private fun needsFetch(it: LibraryItem, lang: String, force: Boolean): Boolean {
        val m = metadata.value[it.id] ?: return true
        if (m.lang != lang) return true
        if (m.tmdbId == null) return force || System.currentTimeMillis() - m.at > 7L * 24 * 3600 * 1000
        if (force && !m.manual) return true
        return !it.isMovie && !m.seasons.containsAll(it.seasons)
    }

    fun fetchMissingMetadata(force: Boolean = false) {
        val s = settings.value
        if (s.server) return   // los metadatos los descarga el servidor
        val api = Tmdb(s.tmdbKey, s.metaLang, s.region)
        if (!api.enabled || metaJob?.isActive == true) return
        metaJob = scope.launch(Dispatchers.IO) {
            val todo = library.value.items.filter { needsFetch(it, s.metaLang, force) }
            if (todo.isEmpty()) return@launch
            _status.update { it.copy(metaDone = 0, metaTotal = todo.size) }
            for ((i, it) in todo.withIndex()) {
                try { fetchItem(api, it, s.metaLang) } catch (e: IOException) {
                    if (e.message?.contains(Regex("no válida|conectar")) == true) {
                        say(e.message)
                        break
                    }
                }
                _status.update { st -> st.copy(metaDone = i + 1) }
            }
            _status.update { it.copy(metaDone = 0, metaTotal = 0) }
            markLetterboxdWatched()   // películas recién identificadas que ya viste en Letterboxd
        }
    }

    private fun fetchItem(api: Tmdb, it: LibraryItem, lang: String, forcedId: Int? = null) {
        val prev = metadata.value[it.id]
        val type = if (it.isMovie) "movie" else "series"
        // Un título ya identificado conserva su id (también al cambiar de idioma); solo se busca si no lo hay
        val id = forcedId ?: prev?.tmdbId ?: api.findBest(type, it.title, it.year)
        val meta = id?.let { tid -> if (it.isMovie) api.movie(tid) else api.tv(tid, it.seasons) }
        metadata.update { m ->
            m + (it.id to MetaEntry(id, meta, lang, System.currentTimeMillis(), forcedId != null || prev?.manual == true, it.seasons))
        }
    }

    /** Corregir coincidencia: búsqueda manual en TMDB */
    suspend fun searchTmdb(type: String, query: String, year: Int?) = withContext(Dispatchers.IO) {
        val s = settings.value
        Tmdb(s.tmdbKey, s.metaLang, s.region).search(type, query, year)
    }

    suspend fun identify(itemId: String, tmdbId: Int) = withContext(Dispatchers.IO) {
        val s = settings.value
        if (s.server) { server(s).identify(itemId, tmdbId); scanServer(); return@withContext }
        val item = library.value.items.first { it.id == itemId }
        fetchItem(Tmdb(s.tmdbKey, s.metaLang, s.region), item, s.metaLang, tmdbId)
    }

    // ---------------------------------------------------------------- progreso y listas

    fun progressOf(path: String): Progress? = progress.value[path]

    /** La película con varias versiones a la que pertenece este archivo */
    private fun versioned(path: String): LibraryItem? = library.value.items.firstOrNull { it.versions.any { v -> v.path == path } }

    /** Posición de inicio en segundos (como startOf() en main.js) */
    fun startOf(path: String, fromStart: Boolean): Double {
        val pr = Versions.own(progress.value[path])
        if (fromStart || pr == null || pr.watched) return 0.0
        return if (pr.pos > 10 && pr.dur - pr.pos > 30) pr.pos else 0.0
    }

    /**
     * Las películas recién vistas salen de la Watchlist. Con CineLocal Server lo hace también el servidor (y manda la
     * lista buena al volver a pedir la biblioteca): aquí sólo se adelanta, para que se vea al momento
     */
    private fun dropWatchedFromWatchlist(paths: Collection<String>) {
        if (paths.isEmpty()) return
        val set = paths.toSet()
        val seen = titles.value.filter { t -> t.isMovie && (t.item.path in set || t.item.versions.any { v -> v.path in set }) }
        if (seen.isNotEmpty()) userState.update { it.copy(lists = Lists.withoutWatched(it.lists, seen)) }
    }

    fun saveProgress(path: String, pos: Double, dur: Double) {
        if (dur <= 0) return
        val film = versioned(path)
        val wasWatched = Versions.own(progress.value[path])?.watched == true
        progress.update { all ->
            val prev = Versions.own(all[path])
            val watched = pos / dur >= 0.92 || (dur - pos < 120 && dur > 600)
            val next = all + (path to Progress(
                pos = if (watched) 0.0 else pos, dur = dur,
                watched = watched || (prev?.watched == true && pos < 30),
                at = System.currentTimeMillis()
            ))
            film?.let { Versions.refresh(it, next) } ?: next
        }
        Versions.own(progress.value[path])?.let {
            if (it.watched && !wasWatched) dropWatchedFromWatchlist(listOf(path))
            syncProgress(path, it, force = it.watched)
        }
    }

    fun markWatched(paths: List<String>, watched: Boolean) {
        // «no vista» es de la película entera: todas sus versiones (el servidor hace lo mismo)
        val files = if (watched) paths else (paths + paths.flatMap { p -> versioned(p)?.versions.orEmpty().map { it.path } }).distinct()
        if (!watched) watchedSent.removeAll(files.toSet())
        else dropWatchedFromWatchlist(paths.filter { progress.value[it]?.watched != true })
        progress.update { all ->
            if (watched) all + paths.associateWith { Progress(0.0, all[it]?.dur ?: 0.0, true, System.currentTimeMillis()) }
            else all - files.toSet()
        }
        if (settings.value.server) scope.launch(Dispatchers.IO) { runCatching { server().mark(paths, watched) } }
    }

    private val listSeq = AtomicInteger()

    /**
     * Listas (la Watchlist y las propias). Con CineLocal Server, el servidor manda: se guardan en el usuario del NAS.
     * Añadir o quitar se ve al momento; si el servidor falla, se deshace. Con varios cambios seguidos sólo cuenta la
     * respuesta del último (las anteriores no traen los que vinieron después).
     * Lanza Lists.ListException / IOException con el motivo en español.
     */
    suspend fun listOp(op: String, id: String? = null, name: String? = null, entry: ListEntry? = null) {
        val before = userState.value.lists
        if (op == "toggle") userState.update { it.copy(lists = Lists.toggle(it.lists, id!!, entry!!)) }
        if (!settings.value.server) {
            if (op != "toggle") userState.update { st ->
                st.copy(lists = when (op) {
                    "create" -> Lists.create(st.lists, name.orEmpty(), entry)
                    "rename" -> Lists.rename(st.lists, id!!, name.orEmpty())
                    else -> Lists.delete(st.lists, id!!)
                })
            }
            return
        }
        val seq = listSeq.incrementAndGet()
        try {
            val lists = withContext(Dispatchers.IO) { server().listOp(op, id, name, entry) }
            if (seq == listSeq.get()) userState.update { it.copy(lists = lists) }
        } catch (e: Exception) {
            if (seq == listSeq.get()) userState.update { it.copy(lists = before) }
            throw e
        }
    }

    /**
     * La nota de un título en una lista propia. Se manda la lista entera, así que antes se pide la de ahora: si no, se
     * llevaría por delante lo añadido desde otro sitio
     */
    suspend fun noteOp(id: String, key: String, note: String) {
        if (!settings.value.server) { userState.update { it.copy(lists = Lists.setNote(it.lists, id, key, note)) }; return }
        val seq = listSeq.incrementAndGet()
        val lists = withContext(Dispatchers.IO) {
            val l = server().lists().firstOrNull { it.id == id } ?: throw IOException("Esa lista ya no existe")
            server().updateList(l.copy(items = Lists.withNote(l.items, key, note)))
        }
        if (seq == listSeq.get()) userState.update { it.copy(lists = lists) }
    }

    // ---------------------------------------------------------------- recomendar y compartir listas (sólo con el permiso)

    /** Lo que te recomiendan y las listas que comparten contigo */
    val social = MutableStateFlow(Social())
    suspend fun socialPeople() = withContext(Dispatchers.IO) { server().socialPeople() }
    /** El nombre que se ve de un usuario */
    fun nameOf(user: String) = people.value.firstOrNull { it.user == user }?.name?.ifEmpty { null } ?: user
    suspend fun recommend(e: ListEntry, to: List<String>, text: String) = withContext(Dispatchers.IO) { server().recommend(e, to, text) }
    suspend fun hideRecommendations(ids: List<String>) = withContext(Dispatchers.IO) {
        val sv = server()
        ids.forEach(sv::hideRecommendation)
        social.update { s -> s.copy(recs = s.recs.filter { it.id !in ids }) }
    }
    private fun changeList(id: String, f: (UserList) -> UserList) = userState.update { st -> st.copy(lists = st.lists.map { if (it.id == id) f(it) else it }) }
    suspend fun shareList(id: String, to: List<String>, edit: Boolean) = withContext(Dispatchers.IO) {
        server().shareList(id, to, edit)
        changeList(id) { it.copy(share = if (to.isEmpty()) null else com.cinelocal.android.core.ListShare(to, edit)) }
    }
    suspend fun linkList(id: String, on: Boolean): String? = withContext(Dispatchers.IO) {
        val link = server().linkList(id, on)
        changeList(id) { it.copy(link = link) }
        link
    }
    fun listUrl(link: String) = server().listUrl(link)
    /** Añadir o quitar un título de una lista de otro (si te deja); si falla, vuelve a como estaba */
    suspend fun sharedToggle(l: SharedList, e: ListEntry) {
        val before = social.value
        social.update { s -> s.copy(shared = s.shared.map { x -> if (x.key != l.key) x else x.copy(items = if (x.items.any { it.key == e.key }) x.items.filter { it.key != e.key } else listOf(e) + x.items) }) }
        try { withContext(Dispatchers.IO) { server().sharedToggle(l.owner, l.id, e) } } catch (ex: Exception) { social.value = before; throw ex }
    }
    suspend fun sharedNote(l: SharedList, key: String, note: String) = withContext(Dispatchers.IO) {
        val now = server().social().shared.firstOrNull { it.key == l.key } ?: throw IOException("Esa lista ya no está compartida contigo")
        val items = Lists.withNote(now.items, key, note)
        server().sharedUpdate(l.owner, l.id, items)
        social.update { s -> s.copy(shared = s.shared.map { if (it.key == l.key) it.copy(items = items) else it }) }
    }
    suspend fun sharedLeave(l: SharedList) = withContext(Dispatchers.IO) {
        server().sharedLeave(l.owner, l.id)
        social.update { s -> s.copy(shared = s.shared.filter { it.key != l.key }) }
    }

    // ---------------------------------------------------------------- premios y pistas

    private val awardsCache = java.util.concurrent.ConcurrentHashMap<String, List<com.cinelocal.android.core.AwardGroup>>()
    /** Los premios que ya se han pedido, para que salgan al momento */
    fun knownAwards(type: String, id: Int) = awardsCache["$type:$id"]
    /** Los de un título o una persona (sólo con el servidor); null si no se han podido pedir */
    suspend fun awards(type: String, id: Int, year: Int?) = knownAwards(type, id) ?: if (!settings.value.server) null else withContext(Dispatchers.IO) {
        runCatching { com.cinelocal.android.core.Awards.sorted(server().awards(type, id, year)) }.getOrNull()?.also { awardsCache["$type:$id"] = it }
    }
    suspend fun gala(award: String, year: String?) = withContext(Dispatchers.IO) { server().gala(award, year) }
    /** Las pistas de un vídeo; null sin servidor o si no se puede leer */
    suspend fun mediaInfo(id: String) = if (!settings.value.server) null else withContext(Dispatchers.IO) { runCatching { server().mediaInfo(id) }.getOrNull() }

    /**
     * Quitar un título de «Continuar viendo» (undo: volver a ponerlo). Se ve al momento; con servidor se guarda allí
     * (vale también en la web y el escritorio) y, si falla, se deshace con el motivo
     */
    fun hideContinue(t: Title, undo: Boolean = false) {
        val before = userState.value.contHidden
        userState.update { it.copy(contHidden = if (undo) it.contHidden - t.id else it.contHidden + (t.id to System.currentTimeMillis())) }
        if (!settings.value.server) return
        scope.launch {
            try {
                val h = withContext(Dispatchers.IO) { server().hideContinue(t.id, undo) }
                userState.update { it.copy(contHidden = h) }
            } catch (e: Exception) {
                userState.update { it.copy(contHidden = before) }
                say("No se ha podido quitar de Continuar viendo: ${e.message}")
            }
        }
    }

    /** Los cambios de ocultos, de uno en uno: «Deshacer» enseguida no puede llegar antes que lo que deshace */
    private val hideLock = kotlinx.coroutines.sync.Mutex()

    /**
     * Ocultar un título de Inicio, Películas y Series (o volver a enseñarlo). Se ve al momento; con servidor se guarda
     * en el usuario (vale también en la web y el escritorio) y, si falla, se deshace con el motivo
     */
    fun hideTitle(t: Title, undo: Boolean = false) {
        val before = userState.value.hidden
        val keys = if (undo) Lists.keysOf(t).filter { it in before } else listOf(Lists.entryOf(t).key)
        if (keys.isEmpty()) return
        fun apply(h: Map<String, Long>, hide: Boolean) = if (hide) h + keys.associateWith { before[it] ?: System.currentTimeMillis() } else h - keys.toSet()
        userState.update { it.copy(hidden = apply(it.hidden, !undo)) }
        if (undo) say("«${t.name}» vuelve a salir") else say("«${t.name}» oculta") { hideTitle(t, undo = true) }
        if (!settings.value.server) return
        scope.launch {
            hideLock.withLock {
                try { withContext(Dispatchers.IO) { server().hideTitles(keys, undo) } }
                catch (e: Exception) {
                    userState.update { it.copy(hidden = apply(it.hidden, undo)) }
                    say("No se ha podido ${if (undo) "volver a mostrar" else "ocultar"}: ${e.message}")
                }
            }
        }
    }

    /** Tus notas (sólo con CineLocal Server) */
    val ratings = MutableStateFlow(CineServer.Ratings())
    /** Puntuar un título ([r] null: quitar la nota) */
    suspend fun rate(t: Title, r: com.cinelocal.android.core.Rating?) { ratings.value = withContext(Dispatchers.IO) { server().rate(Lists.entryOf(t), r) } }

    /** Añadir o quitar de la Watchlist (botón de la ficha y del destacado); si falla, se deshace solo */
    fun toggleWatchlist(t: Title) {
        val entry = Lists.entryIn(Lists.watchlist(userState.value.lists), t)
        scope.launch { runCatching { listOp("toggle", id = Lists.WATCHLIST, entry = entry) } }
    }

    fun inWatchlist(t: Title, lists: List<UserList> = userState.value.lists) = Lists.watchlist(lists)?.let { Lists.containsTitle(listOf(it), t) } == true

    /**
     * Carpeta de red: la Watchlist sustituye a «Mi lista»; la primera vez se crea con lo que había en ella.
     * (Con CineLocal Server la crea el servidor.)
     */
    private fun ensureLocalWatchlist() {
        if (settings.value.server || Lists.watchlist(userState.value.lists) != null) return
        val titles = library.value.items.map { Title(it, metadata.value[it.id]?.meta) }
        val entries = userState.value.favorites.mapNotNull { id -> titles.firstOrNull { it.id == id }?.let(Lists::entryOf) }
        userState.update { it.copy(lists = Lists.withWatchlist(it.lists, entries), favorites = emptyList()) }
    }

    // ---------------------------------------------------------------- peticiones de descarga (servidor o ntfy)

    /**
     * Pide una película que no está en la biblioteca (de la watchlist o buscada en TMDB). Con CineLocal Server va a
     * su pantalla de Peticiones (y avisa a los administradores); sin servidor, por ntfy.
     */
    suspend fun requestDownload(e: LbEntry) = withContext(Dispatchers.IO) {
        val s = settings.value
        val f = e.film
        if (e.series) {
            if (!s.server || e.tmdbId == null) throw IOException("Las series sólo se pueden pedir con CineLocal Server")
            requestSeries(e.tmdbId, e.localTitle ?: f.title, f.year, e.poster, null)
            return@withContext
        }
        val name = e.localTitle ?: f.title
        if (s.server) {
            val id = e.tmdbId ?: throw IOException("No se ha encontrado esta película en TMDB y el servidor la necesita para pedirla")
            server().createRequest(id, name, f.year, e.poster, if (f.watchlist) "En mi watchlist de Letterboxd" else null)
            userState.update { it.copy(requested = it.requested + (e.key to System.currentTimeMillis())) }
            return@withContext
        }
        val year = f.year?.let { " ($it)" }.orEmpty()
        val tmdb = e.tmdbId?.let { "https://www.themoviedb.org/movie/$it" }
        val links = listOfNotNull(f.url?.let { Ntfy.Link("Letterboxd", it) }, tmdb?.let { Ntfy.Link("TMDB", it) })
        Ntfy(s.ntfyServer, s.ntfyTopic, s.ntfyToken).send(
            title = "Descargar: $name$year",
            message = listOfNotNull(
                if (name != f.title) "${f.title}$year" else null,
                if (f.watchlist) "Pedida desde CineLocal: está en tu watchlist de Letterboxd y no en la biblioteca."
                else "Pedida desde CineLocal: la buscaste en TMDB y no está en la biblioteca."
            ).joinToString("\n"),
            tags = listOf("movie_camera"),
            click = f.url ?: tmdb,
            links = links
        )
        userState.update { it.copy(requested = it.requested + (e.key to System.currentTimeMillis())) }
    }

    /** Pide una serie (sólo con CineLocal Server: va a su pantalla de Peticiones). Clave en requested: "tv:<id>" */
    suspend fun requestSeries(tmdbId: Int, title: String, year: Int?, poster: String?, note: String?) = withContext(Dispatchers.IO) {
        server().createRequest(tmdbId, title, year, poster, note?.takeIf { it.isNotBlank() }, type = "series")
        userState.update { it.copy(requested = it.requested + ("tv:$tmdbId" to System.currentTimeMillis())) }
        loadServerExtras()
    }

    // ---------------------------------------------------------------- CineLocal Server: quién soy, idioma, campana, peticiones y registro

    /** Usuario de la sesión (si es administrador ve Peticiones de todos y el Registro) */
    val me = MutableStateFlow<CineServer.Me?>(null)
    /** Idioma de las fichas: el suyo (userMetaLang, vacío = el del servidor) y el del servidor */
    val serverLang = MutableStateFlow<CineServer.UserSettings?>(null)
    /** Campana: lo que hay y hasta cuándo lo ha visto */
    val notifs = MutableStateFlow<CineServer.Notifs?>(null)
    /** Colecciones de los administradores y hasta cuándo se ha visto el aviso de las nuevas */
    val collections = MutableStateFlow<List<CineServer.Coll>>(emptyList())
    val collectionsSeenAt = MutableStateFlow(0L)
    /** Avisos de los administradores que salen al abrir la app */
    val news = MutableStateFlow<List<CineServer.Notif>>(emptyList())

    /** El último Wrapped publicado en el que sale (la tarjeta de Inicio y el aviso la primera vez) */
    val wrapped = MutableStateFlow<CineServer.WrappedInfo?>(null)
    /** «Próximamente»: lo que un administrador ha anunciado que llegará */
    val upcoming = MutableStateFlow<List<CineServer.Upcoming>>(emptyList())
    suspend fun loadWrapped(id: String, user: String? = null) = withContext(Dispatchers.IO) { server().wrapped(id, user) }
    suspend fun wrappedSeen(id: String) = withContext(Dispatchers.IO) {
        runCatching { server().wrappedSeen(id) }
        wrapped.value = wrapped.value?.let { if (it.id == id) it.copy(seen = true) else it }
    }

    suspend fun collectionsSeen() = withContext(Dispatchers.IO) {
        runCatching { server().collectionsSeen() }
        collectionsSeenAt.value = System.currentTimeMillis()
    }
    /** Peticiones pendientes (para los administradores) */
    val pendingRequests = MutableStateFlow(0)
    /** Tus peticiones aún sin atender (la línea de «Mis peticiones») */
    val myPendingRequests = MutableStateFlow(0)
    /** Descargas de aMule terminadas que hay que colocar a mano (el número de «Descargas» en Administración) */
    val amuleToPlace = MutableStateFlow(0)

    /** Tras cargar la biblioteca del servidor (en segundo plano: un fallo aquí no estropea la biblioteca) */
    private fun loadServerExtras() {
        if (!settings.value.server) return
        val sv = server()
        runCatching { me.value = sv.me() }
        // el propio perfil, guardado: la foto de la barra, el plan del mes en Inicio y verlo sin conexión
        me.value?.user?.lowercase()?.ifEmpty { null }?.let { u ->
            if (profile.value.user.let { it.isNotEmpty() && it != u }) profile.set(Profile())
            runCatching { gotProfile(sv.profile(u)) }
            people.value = if (me.value?.profiles == true) runCatching { sv.people() }.getOrDefault(people.value) else emptyList()
        }
        runCatching { serverLang.value = sv.userSettings() }
        runCatching { notifs.value = sv.notifications() }
        val reqs = runCatching { sv.requestsView() }.getOrNull()
        pendingRequests.value = if (me.value?.admin == true) reqs?.pending ?: 0 else 0
        myPendingRequests.value = reqs?.items?.count { it.mine && it.status == "pending" } ?: 0
    }

    // ---------------------------------------------------------------- perfil

    /** El propio, tal como estaba la última vez que se cargó (user vacío: aún no) */
    val profile = store("profile.json", Profile.serializer(), Profile())
    /** Los de otros que se han abierto */
    val others = MutableStateFlow<Map<String, Profile>>(emptyMap())
    /** Los de los demás que puede ver */
    val people = MutableStateFlow<List<ProfileCard>>(emptyList())
    /** Los cambios, de uno en uno; mientras quede alguno, lo que se ve es lo último que se ha tocado */
    private val profileLock = kotlinx.coroutines.sync.Mutex()
    private val profileSeq = AtomicInteger()
    private val profilePending = AtomicInteger()

    private fun gotProfile(p: Profile) { if (profilePending.get() == 0) profile.set(p) }

    /** El perfil de [user] (null, el propio: además se guarda) */
    suspend fun loadProfile(user: String? = null): Profile = withContext(Dispatchers.IO) {
        val own = me.value?.user?.ifEmpty { null } ?: profile.value.user.ifEmpty { null } ?: server().me().also { me.value = it }.user
        val before = profileSeq.get()
        val p = server().profile(user ?: own)
        // si se ha cambiado algo mientras llegaba, lo que trae ya es viejo
        if (!p.mine) others.update { it + (p.user to p) }
        else if (before == profileSeq.get()) gotProfile(p)
        p
    }

    /** El ranking y el mapa de cada perfil que se ha abierto */
    val rankings = MutableStateFlow<Map<String, com.cinelocal.android.core.FullRanking>>(emptyMap())
    val maps = MutableStateFlow<Map<String, com.cinelocal.android.core.FullMap>>(emptyMap())
    suspend fun loadRanking(user: String) = withContext(Dispatchers.IO) { server().ranking(user).let { r -> rankings.update { it + (r.user to r) } } }
    suspend fun loadMap(user: String) = withContext(Dispatchers.IO) { server().map(user).let { r -> maps.update { it + (r.user to r) } } }
    /** Los demás, con lo que está viendo cada uno ahora */
    suspend fun loadPeople() = withContext(Dispatchers.IO) { if (me.value?.profiles == true) people.value = server().people() }

    /** Lo último que ha confirmado el servidor: a lo que se vuelve si un cambio falla */
    @Volatile private var profileSaved = Profile()

    /**
     * Cambia el perfil en el servidor. [now]: cómo queda, para verlo ya; si falla, vuelve a como estaba y lanza el
     * motivo. Sigue aunque se salga de la pantalla
     */
    suspend fun editProfile(now: ((Profile) -> Profile)? = null, block: CineServer.() -> Profile) {
        profileSeq.incrementAndGet()
        if (profilePending.getAndIncrement() == 0) profileSaved = profile.value
        if (now != null) profile.update(now)
        val r = scope.async {
            profileLock.withLock {
                val r = runCatching { withContext(Dispatchers.IO) { server().block() } }.onSuccess { profileSaved = it }
                profileSeq.incrementAndGet()
                if (profilePending.decrementAndGet() == 0) profile.set(profileSaved)
                me.update { m -> m?.copy(profile = profile.value.card) }
                r
            }
        }.await()
        r.getOrThrow()
    }

    /** La dirección de una imagen del perfil (las subidas vienen sin el dominio) */
    fun profileImage(url: String?): String? = url?.let { if (it.startsWith("/")) server().absUrl(it) else it }

    suspend fun refreshServerExtras() = withContext(Dispatchers.IO) { loadServerExtras() }

    /** Cambia el idioma de sus fichas (en el servidor: igual en todas sus apps) y vuelve a cargar la biblioteca */
    suspend fun setUserMetaLang(lang: String) {
        withContext(Dispatchers.IO) { server().setUserMetaLang(lang); serverLang.value = server().userSettings() }
        scan()
    }

    /** La campana abierta: lo de hasta ahora queda visto (también en el escritorio y la web) */
    /** Borrar de la campana una notificación, o todas (null) */
    suspend fun notifsDismiss(n: CineServer.Notif?) = withContext(Dispatchers.IO) {
        notifs.value = notifs.value?.let { v -> v.copy(items = if (n == null) emptyList() else v.items.filter { it !== n }) }
        runCatching { server().notificationsDismiss(n?.let { it.kind + ":" + it.id }) }
    }

    suspend fun notifsSeen() = withContext(Dispatchers.IO) {
        runCatching { server().notificationsSeen() }
        notifs.value = notifs.value?.copy(seenAt = System.currentTimeMillis())
    }

    suspend fun requestsView() = withContext(Dispatchers.IO) { server().requestsView() }
    suspend fun requestOp(op: String, id: String, status: String? = null, reply: String? = null) = withContext(Dispatchers.IO) {
        server().requestOp(op, id, status, reply)
        loadServerExtras()
    }
    /** Administración del servidor (aMule, usuarios, avisos, fichas): llamar desde Dispatchers.IO */
    fun admin() = AdminApi(server())
    /** Ejecuta [block] con la administración en un hilo de E/S */
    suspend fun <T> admin(block: AdminApi.() -> T): T = withContext(Dispatchers.IO) { AdminApi(server()).block() }

    /** Ficha de una persona (actor o director) con su filmografía; sólo con el servidor (él tiene la clave de TMDB) */
    suspend fun person(name: String, id: Int? = null, directing: Boolean = false) = withContext(Dispatchers.IO) { server().person(name, id, directing) }
    suspend fun access(days: Int, user: String, type: String) = withContext(Dispatchers.IO) { server().access(days, user, type) }
    /** Búsqueda en TMDB a través del servidor (no hace falta clave en el móvil) */
    /** Ficha de TMDB de algo que no tienes (con CineLocal Server); null sin servidor o si falla */
    suspend fun tmdbTitle(type: String, id: Int): com.cinelocal.android.core.Meta? = if (!settings.value.server) null else withContext(Dispatchers.IO) {
        runCatching { titleJson.decodeFromString<com.cinelocal.android.core.Meta>(server().rawGet("/api/title/$type/$id")) }.getOrNull()
    }
    private val titleJson = kotlinx.serialization.json.Json { ignoreUnknownKeys = true; coerceInputValues = true; explicitNulls = false }

    suspend fun searchServer(type: String, query: String, year: Int?) = withContext(Dispatchers.IO) { server().searchMeta(type, query, year) }

    suspend fun testNtfy(s: Settings) = withContext(Dispatchers.IO) {
        Ntfy(s.ntfyServer, s.ntfyTopic, s.ntfyToken).send("CineLocal", "Aviso de prueba: las peticiones de descarga llegarán aquí.", listOf("white_check_mark"))
    }

    fun flushAll() {
        for (s in listOf(settings, library, metadata, progress, userState, letterboxd.store, updater.memory, downloads.index, introDb.store, profile)) s.flush()
    }
}
