package com.cinelocal.android

import android.os.Bundle
import android.view.ViewGroup
import android.webkit.WebView
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.toArgb
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import com.cinelocal.android.core.ProfileCard
import com.cinelocal.android.player.PlayerActivity
import com.cinelocal.android.ui.components.UserAvatar
import com.cinelocal.android.ui.screens.EditGoalScreen
import com.cinelocal.android.ui.screens.EditProfileScreen
import com.cinelocal.android.ui.screens.GoalScreen
import com.cinelocal.android.ui.screens.ProfileScreen
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.outlined.PersonOutline
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Movie
import androidx.compose.material.icons.filled.Tv
import androidx.compose.material.icons.outlined.BookmarkBorder
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Movie
import androidx.compose.material.icons.outlined.Tv
import androidx.compose.material3.Snackbar
import androidx.navigation.NavBackStackEntry
import com.cinelocal.android.ui.components.BottomNav
import com.cinelocal.android.ui.components.NavTab
import com.cinelocal.android.ui.components.TextAction
import com.cinelocal.android.ui.components.UpdateDialog
import com.cinelocal.android.ui.theme.Dur
import com.cinelocal.android.ui.theme.EaseEmphasized
import com.cinelocal.android.ui.theme.EaseExit
import com.cinelocal.android.ui.screens.BrowseKind
import com.cinelocal.android.ui.screens.CardMenuHost
import com.cinelocal.android.ui.screens.WrappedAdminScreen
import com.cinelocal.android.ui.screens.WrappedNews
import com.cinelocal.android.ui.screens.WrappedScreen
import com.cinelocal.android.ui.screens.BrowseScreen
import com.cinelocal.android.ui.screens.ListsScreen
import com.cinelocal.android.ui.screens.DetailScreen
import com.cinelocal.android.ui.screens.DownloadsScreen
import com.cinelocal.android.ui.screens.HomeScreen
import com.cinelocal.android.ui.screens.MoreScreen
import com.cinelocal.android.ui.screens.PersonScreen
import com.cinelocal.android.ui.screens.GalaScreen
import com.cinelocal.android.ui.screens.GoalsScreen
import com.cinelocal.android.ui.screens.RankingScreen
import com.cinelocal.android.ui.screens.AchievementsScreen
import com.cinelocal.android.ui.screens.CineMapScreen
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.outlined.Menu
import com.cinelocal.android.ui.screens.SearchScreen
import com.cinelocal.android.ui.screens.SettingsScreen
import com.cinelocal.android.ui.screens.WatchlistScreen
import com.cinelocal.android.ui.screens.AccessScreen
import com.cinelocal.android.ui.screens.AdminDownloadsScreen
import com.cinelocal.android.ui.screens.AmuleSearchScreen
import com.cinelocal.android.ui.screens.PlaceScreen
import com.cinelocal.android.ui.screens.UsersScreen
import com.cinelocal.android.ui.screens.UserScreen
import com.cinelocal.android.ui.screens.AnnounceScreen
import com.cinelocal.android.ui.screens.PostersScreen
import com.cinelocal.android.ui.screens.DirectorsScreen
import com.cinelocal.android.ui.screens.MovieTabs
import com.cinelocal.android.ui.screens.NotificationsScreen
import com.cinelocal.android.ui.screens.RequestsScreen
import com.cinelocal.android.ui.screens.SagaScreen
import com.cinelocal.android.ui.screens.CollectionNews
import com.cinelocal.android.ui.screens.CollectionScreen
import com.cinelocal.android.ui.screens.EditCollectionScreen
import com.cinelocal.android.ui.screens.CollectionsScreen
import com.cinelocal.android.ui.screens.SagasScreen
import androidx.compose.material.icons.filled.CollectionsBookmark
import androidx.compose.material.icons.outlined.CollectionsBookmark
import com.cinelocal.android.ui.theme.CL
import com.cinelocal.android.ui.theme.CineLocalTheme

class MainActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(CL.bg.toArgb())
        )
        // Al abrir: mostrar lo conocido y volver a escanear la carpeta de red
        if (savedInstanceState == null) {
            repo.scan()
            repo.autoSyncLetterboxd()
            repo.downloads.resumeOnLaunch()   // descargas que quedaron a medias al cerrarse la app
            route(intent)
        }
        repo.updater.autoCheck()   // actualizaciones en GitHub: una vez por proceso, como mucho cada 6 h
        setContent { CineLocalTheme { App() } }
    }

    override fun onNewIntent(intent: android.content.Intent) {
        super.onNewIntent(intent)
        route(intent)
    }

    /** La notificación de descargas abre la pantalla de Descargas */
    private fun route(intent: android.content.Intent?) {
        intent?.getStringExtra(EXTRA_ROUTE)?.let { pendingRoute.value = it }
        intent?.removeExtra(EXTRA_ROUTE)
    }

    companion object {
        const val EXTRA_ROUTE = "route"
        val pendingRoute = kotlinx.coroutines.flow.MutableStateFlow<String?>(null)
        /** Lo que se ha abierto en el reproductor: al volver de él se va a su ficha */
        var playing: String? = null
    }

    override fun onResume() {
        super.onResume()
        // vuelta de "Instalar aplicaciones desconocidas": si ya hay permiso, sigue la instalación
        repo.updater.onResume()
        playing?.let { if (repo.title(it) != null) pendingRoute.value = "detail/$it" }
        playing = null
    }

    override fun onStop() {
        super.onStop()
        repo.flushAll()
    }
}

/** Acciones de navegación compartidas por las pantallas */
class Nav(private val nav: NavHostController, private val ctx: android.content.Context) {
    fun detail(id: String) = nav.navigate("detail/$id")
    fun search() = nav.navigate("search")
    fun settings() = nav.navigate("settings")
    fun watchlist() = nav.navigate("watchlist")
    fun downloads() = nav.navigate("downloads") { launchSingleTop = true }
    fun saga(id: Int) = nav.navigate("saga/$id")
    fun sagas() = nav.navigate("sagas") { launchSingleTop = true }
    fun collection(id: String) = nav.navigate("collection/" + android.net.Uri.encode(id))
    fun editCollection(id: String) = nav.navigate("editcoll/" + android.net.Uri.encode(id))
    fun directors() = nav.navigate("directors") { launchSingleTop = true }
    private fun who(role: String, name: String, id: Int?) = nav.navigate("person/$role/" + android.net.Uri.encode(name) + (id?.let { "?id=$it" } ?: ""))
    /** La página de una persona, por lo que dirige, lo que interpreta o lo que escribe (se cambia en ella); [id]: su número de TMDB, si se sabe */
    fun director(name: String, id: Int? = null) = who("director", name, id)
    fun person(name: String, id: Int? = null) = who("actor", name, id)
    fun writer(name: String, id: Int? = null) = who("writer", name, id)
    /** Las galas de los premios: la última o la de un año */
    fun awards(award: String? = null, year: String? = null) =
        nav.navigate("awards" + (award?.let { "?award=$it" + (year?.let { y -> "&year=$y" } ?: "") } ?: "")) { launchSingleTop = award == null }
    /** Al salir del reproductor: la ficha de lo que se veía, si no es ya lo que hay debajo */
    fun afterPlayer(id: String) {
        val e = nav.currentBackStackEntry
        if (e?.destination?.route != "detail/{id}" || e.arguments?.getString("id") != id) detail(id)
    }
    // las páginas de un perfil
    private fun page(route: String, user: String) = nav.navigate("$route/" + android.net.Uri.encode(user)) { launchSingleTop = true }
    fun goals(user: String) = page("goals", user)
    fun ranking(user: String) = page("ranking", user)
    fun achievements(user: String) = page("achievements", user)
    fun map(user: String, country: String? = null) = nav.navigate("map/" + android.net.Uri.encode(user) + (country?.let { "?c=$it" } ?: "")) { launchSingleTop = true }
    fun notifications() = nav.navigate("notifications") { launchSingleTop = true }
    fun requests() = nav.navigate("requests") { launchSingleTop = true }
    fun myRequests() = nav.navigate("myrequests") { launchSingleTop = true }
    /** Otra pestaña de Administración: sustituye a la actual (volver lleva al menú) */
    fun swap(route: String) = nav.navigate(route) {
        nav.currentDestination?.id?.let { popUpTo(it) { inclusive = true } }
        launchSingleTop = true
    }
    fun access() = nav.navigate("access") { launchSingleTop = true }
    fun adminDownloads() = nav.navigate("amule") { launchSingleTop = true }
    /** Buscar en aMule; con [target] la descarga lleva su ficha y se coloca sola */
    fun amuleSearch(query: String = "", target: com.cinelocal.android.data.AdminApi.Target? = null) {
        fun e(v: String) = android.net.Uri.encode(v)
        nav.navigate("amulesearch?q=${e(query)}" + (target?.let { "&tmdb=${it.tmdb}&type=${it.type}&title=${e(it.title)}&year=${it.year ?: 0}" } ?: ""))
    }
    fun place(hash: String) = nav.navigate("place/$hash")
    fun users() = nav.navigate("users") { launchSingleTop = true }
    fun user(name: String) = nav.navigate("user/" + android.net.Uri.encode(name))
    fun announce() = nav.navigate("announce") { launchSingleTop = true }
    /** El Wrapped de una temporada; [user]: el de otro (vista previa de los administradores) */
    fun wrapped(id: String, user: String? = null) = nav.navigate("wrapped/" + android.net.Uri.encode(id) + (user?.let { "?user=" + android.net.Uri.encode(it) } ?: ""))
    fun posters(itemId: String) = nav.navigate("posters/" + android.net.Uri.encode(itemId))
    fun open(url: String) = ctx.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(url)))
    fun tab(route: String) = nav.navigate(route) {
        popUpTo(nav.graph.findStartDestination().id) { saveState = true }
        launchSingleTop = true
        restoreState = true
    }
    /** El menú con la biblioteca, la cuenta, los ajustes y la administración */
    fun more() = nav.navigate("more") { launchSingleTop = true }
    /** El perfil de otro usuario */
    fun profile(user: String) = nav.navigate("profile/" + android.net.Uri.encode(user))
    fun editProfile() = nav.navigate("editprofile") { launchSingleTop = true }
    fun goal(user: String, id: String) = nav.navigate("goal/" + android.net.Uri.encode(user) + "/" + android.net.Uri.encode(id))
    /** Editar un objetivo o, sin [id], uno nuevo */
    fun editGoal(id: String? = null) = nav.navigate("goaledit" + (id?.let { "?id=" + android.net.Uri.encode(it) } ?: "")) { launchSingleTop = true }
    /** Una de tus listas, encima de lo que había: volver lleva de nuevo ahí (al perfil) */
    fun openList(id: String) { com.cinelocal.android.ui.screens.ListsTab.pending = id; nav.navigate("list") }
    fun back() = nav.popBackStack()
    /** Toque en la barra de abajo: vuelve a la sección si está debajo en la pila; si no, cambia de pestaña */
    fun section(route: String) { if (nav.currentDestination?.route == route || !nav.popBackStack(route, false)) tab(route) }
    /** [explicit]: se tocó ese episodio en concreto (ver [PlayerActivity.intent]) */
    fun play(itemId: String, episodeId: String? = null, fromStart: Boolean = false, explicit: Boolean = false, version: String? = null, tracks: com.cinelocal.android.core.TrackPick? = null) {
        MainActivity.playing = itemId
        ctx.startActivity(PlayerActivity.intent(ctx, itemId, episodeId, fromStart, explicit, version, tracks))
    }
}

/** [me]: con el servidor, la última es el perfil con su foto; con la carpeta compartida no hay y es «Más» */
private fun tabsFor(more: Int, me: ProfileCard?) = listOf(
    NavTab("home", "Inicio", Icons.Outlined.Home, Icons.Filled.Home),
    NavTab("movies", "Películas", Icons.Outlined.Movie, Icons.Filled.Movie),
    NavTab("series", "Series", Icons.Outlined.Tv, Icons.Filled.Tv),
    NavTab("list", "Listas", Icons.Outlined.BookmarkBorder, Icons.Filled.Bookmark),
    if (me == null) NavTab("more", "Más", Icons.Outlined.Menu, Icons.Filled.Menu)
    else NavTab("profile", "Perfil", Icons.Outlined.PersonOutline, Icons.Filled.Person, badge = more) { on ->
        if (me.user.isEmpty()) androidx.compose.material3.Icon(Icons.Outlined.PersonOutline, null, Modifier.size(22.dp), tint = if (on) CL.text else CL.text2)
        else UserAvatar(me.name.ifEmpty { me.user }, me.photo, 24.dp, if (on) Modifier.border(1.5.dp, CL.text, CircleShape) else Modifier)
    }
)
// Las secciones de la barra de abajo y las pestañas que cuelgan de ellas (con la barra y la sección marcada)
private const val AWARDS = "awards?award={award}&year={year}"
private val tabOf = mapOf(
    "home" to "home", "movies" to "movies", "directors" to "movies", "series" to "series",
    "list" to "list", "collections" to "list", "sagas" to "movies", AWARDS to "movies", "more" to "more", "profile" to "profile"
)
private val tabRoutes = tabOf.keys
/** Pantallas que cuelgan de una sección y la llevan marcada en la barra de abajo (como los mockups) */
private fun sectionOf(route: String?, server: Boolean): String? = route?.let { r ->
    val more = if (server) "profile" else "more"
    (if (r == "more" || r == "profile") more else tabOf[r]) ?: when (r.substringBefore('/').substringBefore('?')) {
        "collection", "editcoll", "watchlist" -> "list"
        "saga", "person" -> "movies"
        "search" -> "home"
        "requests", "myrequests", "access", "amule", "amulesearch", "place", "users", "user", "announce", "wrappedadmin", "settings", "downloads" -> more
        "profile", "goal", "goals", "ranking", "achievements", "map" -> "profile"
        else -> null
    }
}
// «Más» con el servidor se abre desde el perfil: entra de lado, como las demás pantallas
private fun isTab(e: NavBackStackEntry) = e.destination.route in tabRoutes && e.destination.route != "more"

@Composable
private fun App() {
    val navController = rememberNavController()
    val ctx = androidx.compose.ui.platform.LocalContext.current
    val nav = remember { Nav(navController, ctx) }
    val repo = ctx.repo
    val status by repo.status.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    val backStack by navController.currentBackStackEntryAsState()
    val route = backStack?.destination?.route
    // con el servidor, los avisos llegan al teléfono (peticiones, avisos de los administradores): Android 13+ pide permiso.
    // Se pregunta una vez al conectarse; si lo deniega, ya no se insiste (se puede dar en los ajustes del sistema)
    val settingsNow by repo.settings.flow.collectAsStateWithLifecycle()
    val notifAsk = androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.RequestPermission()) { }
    LaunchedEffect(settingsNow.server) {
        val prefs = ctx.getSharedPreferences("push", android.content.Context.MODE_PRIVATE)
        if (settingsNow.server && android.os.Build.VERSION.SDK_INT >= 33 && !prefs.getBoolean("permisoPedido", false) &&
            androidx.core.content.ContextCompat.checkSelfPermission(ctx, android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED
        ) { prefs.edit().putBoolean("permisoPedido", true).apply(); notifAsk.launch(android.Manifest.permission.POST_NOTIFICATIONS) }
    }
    // número en el perfil: peticiones pendientes (sólo los administradores las tienen)
    val pendingReqs by repo.pendingRequests.collectAsStateWithLifecycle()

    // la foto de la barra: la guardada, para que esté desde el principio
    val myProfile by repo.profile.flow.collectAsStateWithLifecycle()
    val me by repo.me.collectAsStateWithLifecycle()
    val myCard = me?.let { it.profile ?: ProfileCard(it.user, it.user) } ?: myProfile.card

    // abrir una pantalla pedida desde fuera (notificación de descargas)
    val pending by MainActivity.pendingRoute.collectAsStateWithLifecycle()
    LaunchedEffect(pending) {
        if (pending == "downloads") nav.downloads()
        pending?.takeIf { it.startsWith("detail/") }?.let { nav.afterPlayer(it.removePrefix("detail/")) }
        MainActivity.pendingRoute.value = null
    }

    LaunchedEffect(status.message) {
        status.message?.let {
            val undo = status.undo
            val r = snackbar.showSnackbar(it, if (undo != null) "Deshacer" else null, duration = if (undo != null) SnackbarDuration.Long else SnackbarDuration.Short)
            repo.clearMessage()
            if (r == SnackbarResult.ActionPerformed) undo?.invoke()
        }
    }

    // Letterboxd: comprobación de Cloudflare que no pasa sola en segundo plano
    val challenge by repo.letterboxd.challenge.collectAsStateWithLifecycle()
    challenge?.let { CloudflareDialog(it) { repo.letterboxd.cancel() } }

    // Actualización: diálogo y ventana de confirmación del instalador de Android
    val updater = repo.updater
    val showUpdate by updater.dialog.collectAsStateWithLifecycle()
    val updatePhase by updater.phase.collectAsStateWithLifecycle()
    if (showUpdate) UpdateDialog(updatePhase, updater)
    val confirmInstall by updater.confirm.collectAsStateWithLifecycle()
    LaunchedEffect(confirmInstall) {
        confirmInstall?.let { runCatching { ctx.startActivity(it) }; updater.consumeConfirm() }
    }

    Scaffold(
        containerColor = CL.bg,
        snackbarHost = {
            SnackbarHost(snackbar) { data ->
                Snackbar(
                    data, shape = RoundedCornerShape(4.dp), containerColor = CL.bg4, contentColor = CL.text,
                    actionColor = CL.accentText, dismissActionContentColor = CL.text2
                )
            }
        },
        bottomBar = {
            // sin biblioteca (Entrar) no hay barra de abajo
            val configured = repo.settings.flow.collectAsStateWithLifecycle().value.configured
            if (configured || route != "home") sectionOf(route, settingsNow.server)?.let { sec -> BottomNav(tabsFor(pendingReqs, if (settingsNow.server) myCard else null), sec) { nav.section(it.route) } }
        }
    ) { pad ->
        // mantener pulsada una carátula, en cualquier pantalla: su menú
        CardMenuHost(nav) { NavHost(
            navController, startDestination = "home",
            modifier = Modifier.padding(bottom = pad.calculateBottomPadding()),
            // entre pestañas sólo fundido; hacia ficha, buscar, ajustes y watchlist, entrada lateral corta
            enterTransition = {
                if (isTab(initialState) && isTab(targetState)) fadeIn(tween(180, easing = LinearEasing))
                else fadeIn(tween(Dur.base)) + slideInHorizontally(tween(Dur.slow, easing = EaseEmphasized)) { it / 10 }
            },
            exitTransition = {
                if (isTab(initialState) && isTab(targetState)) fadeOut(tween(120))
                else fadeOut(tween(Dur.fast)) + scaleOut(tween(Dur.base), targetScale = 0.97f)
            },
            popEnterTransition = {
                if (isTab(initialState) && isTab(targetState)) fadeIn(tween(180, easing = LinearEasing))
                else fadeIn(tween(Dur.base)) + scaleIn(tween(Dur.base), initialScale = .97f)
            },
            popExitTransition = {
                if (isTab(initialState) && isTab(targetState)) fadeOut(tween(120))
                else fadeOut(tween(Dur.fast)) + slideOutHorizontally(tween(Dur.base, easing = EaseExit)) { it / 10 }
            }
        ) {
            composable("home") { HomeScreen(nav) }
            composable("more") { MoreScreen(nav) }
            // al apagar el servidor en Ajustes, el perfil que quedaba debajo pasa a ser el menú
            composable("profile") { if (settingsNow.server) ProfileScreen(null, nav) else MoreScreen(nav) }
            composable("profile/{user}") { entry -> ProfileScreen(entry.arguments?.getString("user").orEmpty(), nav) }
            composable("editprofile") { EditProfileScreen(nav) }
            composable("goal/{user}/{id}") { entry -> GoalScreen(entry.arguments?.getString("user").orEmpty(), entry.arguments?.getString("id").orEmpty(), nav) }
            composable(
                "goaledit?id={id}",
                arguments = listOf(androidx.navigation.navArgument("id") { type = androidx.navigation.NavType.StringType; nullable = true; defaultValue = null })
            ) { entry -> EditGoalScreen(entry.arguments?.getString("id"), nav) }
            composable("movies") { BrowseScreen(BrowseKind.MOVIES, nav) }
            composable("directors") { DirectorsScreen(nav) }
            composable("person/{role}/{name}?id={id}", arguments = listOf(optional("id"))) { entry ->
                val a = entry.arguments
                PersonScreen(a?.getString("name").orEmpty(), a?.getString("role") ?: "actor", a?.getString("id")?.toIntOrNull(), nav)
            }
            composable(AWARDS, arguments = listOf(optional("award"), optional("year"))) { entry ->
                GalaScreen(entry.arguments?.getString("award"), entry.arguments?.getString("year"), nav)
            }
            composable("goals/{user}") { entry -> GoalsScreen(entry.arguments?.getString("user").orEmpty(), nav) }
            composable("ranking/{user}") { entry -> RankingScreen(entry.arguments?.getString("user").orEmpty(), nav) }
            composable("achievements/{user}") { entry -> AchievementsScreen(entry.arguments?.getString("user").orEmpty(), nav) }
            composable("map/{user}?c={c}", arguments = listOf(optional("c"))) { entry ->
                CineMapScreen(entry.arguments?.getString("user").orEmpty(), entry.arguments?.getString("c"), nav)
            }
            composable("collections") { CollectionsScreen(nav) }
            composable("collection/{id}") { entry -> CollectionScreen(entry.arguments?.getString("id").orEmpty(), nav) }
            composable("editcoll/{id}") { entry -> EditCollectionScreen(entry.arguments?.getString("id").orEmpty(), nav) }
            composable("sagas") { SagasScreen(nav) }
            composable("saga/{id}") { entry -> SagaScreen(entry.arguments?.getString("id")?.toIntOrNull() ?: 0, nav) }
            composable("notifications") { NotificationsScreen(nav) }
            composable("requests") { RequestsScreen(nav) }
            composable("myrequests") { RequestsScreen(nav, mine = true) }
            composable("access") { AccessScreen(nav) }
            composable("amule") { AdminDownloadsScreen(nav) }
            composable(
                "amulesearch?q={q}&tmdb={tmdb}&type={type}&title={title}&year={year}",
                arguments = listOf("q", "tmdb", "type", "title", "year").map { n ->
                    androidx.navigation.navArgument(n) { type = androidx.navigation.NavType.StringType; nullable = true; defaultValue = null }
                }
            ) { entry ->
                val a = entry.arguments
                val tmdb = a?.getString("tmdb")?.toIntOrNull() ?: 0
                val target = if (tmdb > 0) com.cinelocal.android.data.AdminApi.Target(
                    tmdb, a?.getString("type") ?: "movie", a?.getString("title").orEmpty(), a?.getString("year")?.toIntOrNull()?.takeIf { it > 0 }
                ) else null
                AmuleSearchScreen(a?.getString("q").orEmpty(), target, nav)
            }
            composable("place/{hash}") { entry -> PlaceScreen(entry.arguments?.getString("hash").orEmpty(), nav) }
            composable("users") { UsersScreen(nav) }
            composable("user/{name}") { entry -> UserScreen(entry.arguments?.getString("name").orEmpty(), nav) }
            composable("announce") { AnnounceScreen(nav) }
            composable("wrappedadmin") { WrappedAdminScreen(nav) }
            composable(
                "wrapped/{id}?user={user}",
                arguments = listOf(androidx.navigation.navArgument("user") { type = androidx.navigation.NavType.StringType; nullable = true; defaultValue = null })
            ) { entry -> WrappedScreen(entry.arguments?.getString("id").orEmpty(), entry.arguments?.getString("user"), nav) }
            composable("posters/{id}") { entry -> PostersScreen(entry.arguments?.getString("id").orEmpty(), nav) }
            composable("series") { BrowseScreen(BrowseKind.SERIES, nav) }
            composable("list") { ListsScreen(nav) }
            composable("search") { SearchScreen(nav) }
            composable("settings") { SettingsScreen(nav) }
            composable("watchlist") { WatchlistScreen(nav) }
            composable("downloads") { DownloadsScreen(nav) }
            composable("detail/{id}") { entry -> DetailScreen(entry.arguments?.getString("id").orEmpty(), nav) }
        } }
        // colecciones nuevas desde la última vez: el aviso, encima de lo que haya
        // el Wrapped recién publicado va antes que nada (una vez); después, las novedades
        if (!WrappedNews(nav)) CollectionNews(nav)
    }
}

private fun optional(name: String) = androidx.navigation.navArgument(name) { type = androidx.navigation.NavType.StringType; nullable = true; defaultValue = null }

/** Muestra la página de Letterboxd mientras Cloudflare la comprueba; se cierra sola al pasar */
@Composable
private fun CloudflareDialog(web: WebView, onCancel: () -> Unit) {
    // sólo se cancela con el botón: un toque fuera sin querer no debe cortar la sincronización
    Dialog(onDismissRequest = {}, properties = DialogProperties(usePlatformDefaultWidth = false, dismissOnClickOutside = false, dismissOnBackPress = false)) {
        Column(
            Modifier.fillMaxWidth(0.94f).clip(RoundedCornerShape(8.dp)).background(CL.bg2).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text("Comprobando la conexión con Letterboxd", style = MaterialTheme.typography.headlineSmall, color = CL.text)
            Text("Letterboxd verifica que la conexión viene de un navegador. Suele pasar sola en unos segundos; si aparece una casilla, márcala.",
                style = MaterialTheme.typography.bodyMedium, color = CL.text2)
            AndroidView(
                factory = { web.also { (it.parent as? ViewGroup)?.removeView(it) } },
                onRelease = { (it.parent as? ViewGroup)?.removeView(it) },
                modifier = Modifier.fillMaxWidth().height(560.dp).clip(RoundedCornerShape(8.dp))
            )
            TextAction("Cancelar", modifier = Modifier.align(Alignment.End), onClick = onCancel)
        }
    }
}
