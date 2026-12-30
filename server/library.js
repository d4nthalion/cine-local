// Biblioteca del servidor: escaneo, metadatos de TMDB y estado de cada usuario.
// Misma lógica que src/main/main.js (escaneo, needsFetch, fetchItem…), pero sin Electron y con
// el progreso, la lista y lo último visto guardados por usuario de DSM.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const EventEmitter = require('events');
const { scanLibraries, hashId } = require('../src/main/scanner');
const { setRating, SCALES } = require('./ratings');
const { TMDB } = require('../src/main/metadata');
const { LibraryWatcher, isStable } = require('../src/main/watcher');
const { GENERIC_EPISODE } = require('../src/main/discord');
const { versionLabels, groupProgress, stripEdition, norm } = require('../src/renderer/versions');
const { applyListOp, cleanEntry, cleanItems, withWatchlist, WATCHLIST } = require('../src/main/lists');
const { store } = require('./store');
const { WatchHistory } = require('./history');
const { Calendar } = require('./calendar');
const { Awards } = require('../src/main/awards');
const { Galas, AWARDS: GALAS } = require('../src/main/galas');
const { Discover } = require('./discover');

const DEFAULT_SETTINGS = {
  libraryPath: process.env.CINELOCAL_LIBRARY || '/media',
  // nombre de cada NAS (las carpetas de la biblioteca agrupadas por su primera carpeta: /media, /nas2…)
  sourceLabels: {},
  extraLibraryPaths: [],
  tmdbKey: '',
  metaLang: 'es-ES',          // idioma principal de las fichas: el de quien no elige otro (y con el que se empareja)
  metaLangs: ['es-ES', 'en-US'],   // idiomas que se tienen descargados además del principal (y los que elija alguien)
  audioLang: 'spa',
  subLang: 'spa',
  subMode: 'foreign',          // always | foreign | off
  subSize: 'm',                // tamaño de los subtítulos de texto: s | m | l | xl (igual en web, escritorio y móvil)
  subBg: 'none',               // fondo: none (letra blanca con borde, como Netflix) | box (franja negra semitransparente)
  autoplayNext: true,
  autoWatch: true,
  singleFileFolderAsMovie: false,
  // cómo está organizada cada carpeta de la biblioteca: { [ruta]: { mode: 'categories', movies, series, folderMovie, ignore } }
  libraryLayouts: {},
  myProviders: [],
  region: 'ES',
  discordClientId: ''         // aplicación de Discord (Rich Presence) para todos: cada uno lo activa en su app
};
// lo único que se puede cambiar desde la web (el resto de ajustes de la app de escritorio no aplican aquí)
const EDITABLE = new Set(Object.keys(DEFAULT_SETTINGS));
// preferencias de cada usuario: las suyas pisan las del servidor (que quedan como valor por defecto)
// (userMetaLang: el idioma de las fichas de cada uno; sin él, el principal del servidor)
const PREF_KEYS = new Set(['audioLang', 'subLang', 'subMode', 'subSize', 'subBg', 'autoplayNext', 'myProviders', 'userMetaLang', 'lbMarkWatched']);
const LANG_RE = /^[a-z]{2}-[A-Z]{2}$/;
// imagen de una colección subida al servidor (setCollectionImage)
const COLL_IMG = /^\/api\/collection-image\/([a-f0-9]{24}\.(?:jpg|png|webp))$/;
// título que no está en la biblioteca, por su ficha de TMDB («movie:603», «series:1396»): en colecciones y con etiquetas
const TMDB_KEY = /^(movie|series):(\d{1,9})$/;
// etiqueta que se pone sola a las películas en versión original con subtítulos en español (Library.isVose)
const VOSE = 'VOSE';
const isSpanish = l => /^(spa|es|esp|cas)$|^es-/.test(String(l || '').toLowerCase());
const TMDB_IMG = /^https:\/\/image\.tmdb\.org\/t\/p\/\w+\/[\w.-]+$/;

// al cambiar cómo se elige la ficha de TMDB (findBest / rankResults en metadata.js) se sube y se empareja todo de nuevo
const MATCHER_VERSION = 3;

const cut = (s, n) => s && s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '…' : s;

/** Organización de cada carpeta de biblioteca, sólo con lo que entiende el escáner */
function cleanLayouts(v) {
  const words = a => (Array.isArray(a) ? a : String(a || '').split(',')).map(s => String(s).trim()).filter(Boolean).slice(0, 30).map(s => s.slice(0, 80));
  const out = {};
  for (const [root, l] of Object.entries(v && typeof v === 'object' ? v : {})) {
    if (!root || l?.mode !== 'categories') continue;
    out[root] = { mode: 'categories', movies: words(l.movies), series: words(l.series), folderMovie: l.folderMovie !== false, ignore: words(l.ignore) };
  }
  return out;
}

/** Una ficha renovada no pierde las temporadas que TMDB no ha devuelto esta vez (un corte de red) */
function keepSeasons(meta, prev, seasons) {
  if (meta.seasons && prev?.seasons && prev.tmdbId === meta.tmdbId) {
    for (const n of seasons) if (!meta.seasons[n] && prev.seasons[n]) meta.seasons[n] = prev.seasons[n];
  }
  return meta;
}

/** ¿Toca renovar la ficha de una serie? En emisión, dos veces al día; sin terminar, cada semana; terminada, no */
function airingDue(e, now = Date.now()) {
  const m = e?.meta;
  if (!m?.seasons || e.failed || m.endYear || /^(Ended|Canceled)$/.test(m.status || '')) return false;
  if (m.status === undefined) return true;   // fichas de antes de los próximos episodios
  const from = new Date(now - 7 * 864e5).toISOString().slice(0, 10);
  const live = !!m.coming || Object.values(m.seasons).some(s => Object.values(s.episodes || {}).some(x => x.airDate >= from));
  return now - (e.at || 0) > (live ? 12 : 7 * 24) * 3600e3;
}

// el título y la carátula de lo que no está en la biblioteca se vuelven a pedir pasados estos días (Library.localEntry)
const ENTRY_DAYS = 60;

/** Ficha reducida para la lista (ver Library.view) */
function slimMeta(m) {
  const out = {
    slim: true, tmdbId: m.tmdbId, title: m.title, originalTitle: m.originalTitle, year: m.year, endYear: m.endYear,
    runtime: m.runtime, rating: m.rating, certification: m.certification, genres: m.genres,
    poster: m.poster, backdrop: m.backdrop, logo: m.logo, overview: cut(m.overview, 260),
    directors: m.directors, director: m.director, writers: m.writers, creators: m.creators, people: (m.cast || []).slice(0, 8).map(c => c.name),
    collection: m.collection ? { id: m.collection.id, name: m.collection.name, poster: m.collection.poster, backdrop: m.collection.backdrop } : null,
    recs: m.recs
  };
  // series: nombres y fotogramas de los episodios (Continuar viendo), sin sinopsis
  if (m.seasons) {
    out.seasons = Object.fromEntries(Object.entries(m.seasons).map(([n, s]) => [n, {
      name: s.name, episodes: Object.fromEntries(Object.entries(s.episodes || {}).map(([k, e]) => [k, { name: e.name, still: e.still }]))
    }]));
  }
  return out;
}

/** ¿Está p dentro de la carpeta dir (no la propia carpeta)? */
function isInside(dir, p) {
  if (!dir || !p) return false;
  const rel = path.relative(dir, p);
  return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/** { idioma: { title, poster, backdrop } } que llega con un aviso «Próximamente», con sólo lo que vale */
function cleanLooks(o) {
  const out = {}, str = v => typeof v === 'string' ? v.slice(0, 400) : null;
  for (const [k, v] of Object.entries(o).slice(0, 20)) {
    if (!LANG_RE.test(k) || !v || typeof v !== 'object' || !str(v.title)) continue;
    out[k] = { title: str(v.title).slice(0, 200), poster: str(v.poster), backdrop: str(v.backdrop) };
  }
  return out;
}

class Library extends EventEmitter {
  /**
   * La usan CineLocal Server y, en modo local, la app de escritorio (src/main/local.js).
   * defaults: ajustes iniciales propios · fetch: el de Electron en la app · prepare(roots): antes de cada escaneo
   * (la app inicia sesión en el NAS); si devuelve { ok: false, error }, el error se muestra con los del escaneo.
   */
  constructor(dataDir, { defaults = {}, fetch = globalThis.fetch, prepare = null } = {}) {
    super();
    this.dir = dataDir;
    this.fetch = fetch;
    this.prepare = prepare;
    this.settings = store(dataDir, 'settings.json', { ...DEFAULT_SETTINGS, ...defaults });
    this.library = store(dataDir, 'library.json', { items: [], scannedAt: 0, error: null });
    this.metadata = store(dataDir, 'metadata.json', {});
    // fichas en los otros idiomas: metadata-en-US.json… { [id]: { tmdbId, meta, at } }, siempre de la misma película
    // que la ficha principal (el emparejamiento y las correcciones van sólo en metadata.json)
    this.langStores = new Map();
    this.people = store(dataDir, 'people.json', {});
    this.awards = new Awards(store(dataDir, 'awards.json', {}), { fetch, title: async (type, id) => {
      const api = this.tmdb();
      if (!api.enabled) return null;
      const d = await api.get(`/${type === 'series' ? 'tv' : 'movie'}/${id}`, { language: api.language });
      return d.title || d.name || null;
    } });
    this.galas = new Galas(store(dataDir, 'galas.json', {}), { fetch, api: () => this.tmdb() });
    // título y carátula, en cada idioma, de lo que está en listas o colecciones sin estar en la biblioteca (localEntry):
    // { [idioma]: { 'movie:603': { title, poster, overview, at } } }
    this.entryLang = store(dataDir, 'entry-lang.json', {});
    this.entryVer = 0;
    this.entryWant = new Map();   // «idioma|movie:603» → usuarios que lo esperan
    this.entryFailed = new Map(); // «idioma|movie:603» → cuándo falló
    this.entryBusy = false;
    // carátulas elegidas a mano: { [id del título]: { poster } }; aparte de metadata.json para que no las borre recargar las fichas
    this.custom = store(dataDir, 'custom.json', {});
    // idiomas de las pistas de cada película, para la etiqueta automática «VOSE»: { [id]: { key, audio, subs, ext } }
    // (lo rellena indexTracks con this.probeTracks, que pone el servidor; sin él, como en la app sin servidor, no hay)
    this.tracks = store(dataDir, 'tracks.json', {});
    this.probeTracks = null;
    // colecciones hechas a mano por los administradores (las de TMDB salen solas de las fichas):
    // { items: [{ id, name, description, items: [ids de títulos], createdAt, createdBy, updatedAt }] }
    this.collections = store(dataDir, 'collections.json', { items: [] });
    // qué puede ver cada usuario y si puede entrar; por defecto, todo. Lo cambian los administradores:
    // { users: { [nombre en minúsculas]: { mode: 'except' | 'only', items: [ids de títulos], blocked, mod } }, seen: { [nombre]: ms },
    //   folders: [{ path, users: [nombres] }] (carpetas privadas: sólo las ven esos usuarios y los administradores) }
    this.rules = store(dataDir, 'access.json', { users: {}, seen: {}, folders: [] });
    this.rulesVer = 0;
    // avisos que mandan los administradores (una película o serie recomendada, una colección o un mensaje):
    // { items: [{ id, kind: 'title' | 'collection' | 'message' | 'upcoming', target, name, items, title, text, popup, to: [nombres], createdAt, createdBy }] }
    // upcoming: una película que llegará cuando salga en digital { tmdb, type, title, year, poster, backdrop, date, country,
    // when: 'digital' | 'cinema' (aún sin fecha digital: la de cines) | 'manual' (la puso el administrador), arrivedAt, arrivedId }:
    // se avisa al anunciarla y otra vez al llegar a la biblioteca (matchUpcoming); la fecha se pone al día sola (refreshUpcoming).
    // i18n: { idioma: { title, poster, backdrop } } en cada idioma de fichas en uso: cada uno la ve en el suyo (upLook)
    this.announcements = store(dataDir, 'announcements.json', { items: [] });
    this.annVer = 0;
    // lo social (sólo con el permiso; Library.canSocial): recomendaciones de unos usuarios a otros
    // { recs: [{ id, from, to: [nombres en minúsculas], entry: { key, tmdb, type, title, year, poster }, text, at }] }
    // Las listas compartidas van en la propia lista de su dueño: list.share = { to: [nombres], edit, at: { [nombre]: ms } }
    this.social = store(dataDir, 'social.json', { recs: [] });
    this.socialVer = 0;
    this.visCache = new Map();
    this.groupCache = new Map();
    // lo pone el servidor: a los administradores no se les limita nada
    this.isAdmin = () => false;
    this.users = new Map();
    // lo visto por cada uno, con fecha y para siempre (el Wrapped: server/history.js y server/wrapped.js)
    this.history = new WatchHistory(dataDir);
    this.fetching = false;
    this.fetchAgain = false;
    this.scanning = null;
    this.rescan = false;
    this.watcher = new LibraryWatcher();
    this.watcher.on('change', () => this.scan());
    this.index = new Map();
    this.reindex();
    // lista de títulos ya preparada (por idioma y ligera o completa): se rehace sólo cuando cambia la biblioteca
    this.gen = 0;
    this.itemsCache = new Map();
    this.on('library', () => { this.gen++; this.itemsCache.clear(); });
  }

  start() {
    // series en emisión: cada hora se mira si alguna toca (ver airingDue)
    this.airTimer = setInterval(() => this.refreshAiring(), 3600e3);
    this.airTimer.unref?.();
    setTimeout(() => this.refreshAiring(), 90e3).unref?.();
    this.restartWatcher();
    this.scan();
  }

  // ---------- usuarios ----------
  /** Progreso, lista y último visto de un usuario de DSM (un archivo por usuario) */
  user(name) {
    const key = String(name).toLowerCase();
    if (!this.users.has(key)) {
      const safe = key.replace(/[^a-z0-9._-]/g, '_');
      const raw = store(path.join(this.dir, 'users'), safe + '.json', { progress: {}, favorites: [], lists: [], lastPlayed: {}, prefs: {} });
      // ver: sube con cada cambio (progreso, listas, preferencias), para saber si su biblioteca guardada sigue valiendo
      let ver = 0;
      const u = {
        get data() { return raw.data; }, set data(v) { ver++; raw.data = v; },
        save() { ver++; raw.save(); }, flushSync: () => raw.flushSync(), get ver() { return ver; }
      };
      this.users.set(key, u);
      // la Watchlist sustituye a «Mi lista»: la primera vez se crea con lo que había en ella
      if (!(u.data.lists || []).some(l => l.id === WATCHLIST)) {
        u.data.lists = withWatchlist(u.data.lists || [], (u.data.favorites || []).map(id => this.entryOf(id)).filter(Boolean));
        u.data.favorites = [];
        u.save();
      }
    }
    return this.users.get(key);
  }

  // ---------- qué puede ver cada usuario ----------
  /** Su regla ({ mode, items, blocked }), o null si no tiene (o es administrador): lo ve todo */
  ruleOf(userName) {
    if (!userName || this.isAdmin(userName)) return null;
    return this.rules.data.users[String(userName).toLowerCase()] || null;
  }

  /** Si puede vincular una tele con su sesión: los administradores siempre; los demás, si se lo ha dado uno */
  canLinkTv(userName) {
    if (!userName) return false;
    if (this.isAdmin(userName)) return true;
    return !!this.rules.data.users[String(userName).toLowerCase()]?.tv;
  }

  /** Ids de los títulos que puede ver, o null si puede verlo todo */
  visibleIds(userName) {
    if (!userName || this.isAdmin(userName)) return null;
    const key = String(userName).toLowerCase();
    const r = this.ruleOf(userName);
    // las carpetas privadas en las que no está
    const hidden = this.privateFolders().filter(f => !f.users.includes(key)).map(f => f.path);
    if (!r?.mode && !hidden.length) return null;
    const ver = this.gen + '|' + this.rulesVer;
    const c = this.visCache.get(key);
    if (c?.ver === ver) return c.ids;
    const picked = new Set(r?.items || []);
    // elegir una película es elegir todas sus versiones (también las que lleguen después)
    const films = new Set(this.library.data.items.filter(i => picked.has(i.id)).map(i => this.groupKey(i)));
    const ids = new Set(this.library.data.items.filter(i => {
      if (r?.mode && films.has(this.groupKey(i)) !== (r.mode === 'only')) return false;
      // lo que se le ha elegido uno a uno («Sólo…») lo ve aunque esté en una carpeta privada
      return !hidden.some(f => isInside(f, i.path)) || (r?.mode === 'only' && picked.has(i.id));
    }).map(i => i.id));
    this.visCache.set(key, { ver, ids });
    return ids;
  }

  /** ¿Puede ver este título (o el episodio o la película de este archivo)? */
  canSee(userName, id) {
    const ids = this.visibleIds(userName);
    return !ids || ids.has(this.index.get(id)?.item.id || id);
  }

  // ---------- versiones: varios archivos de la misma película salen como un solo título ----------
  /** Las películas con la misma ficha de TMDB son versiones de una; lo demás (y lo que no tiene ficha), cada uno lo suyo */
  groupKey(it) {
    const t = it.type === 'movie' ? this.metadata.data[it.id]?.tmdbId : null;
    return t ? 'movie:' + t : it.id;
  }

  /**
   * Los títulos que ve un usuario (sin usuario, todos), con las versiones juntas:
   * { list: [título], groups: Map(id del título → sus archivos), mainOf: Map(id de cualquier versión → id del título) }
   * El título es su archivo más antiguo que puede ver, así su id no cambia al llegar otra versión.
   */
  grouping(userName) {
    const vis = this.visibleIds(userName);
    const key = vis ? String(userName).toLowerCase() : '';
    const ver = this.gen + '|' + this.rulesVer;
    const c = this.groupCache.get(key);
    if (c?.ver === ver) return c;
    const by = new Map();
    for (const it of this.library.data.items) {
      const k = this.groupKey(it);
      if (!by.has(k)) by.set(k, []);
      by.get(k).push(it);
    }
    const mains = new Map(), groups = new Map(), mainOf = new Map();
    for (const all of by.values()) {
      const seen = (vis ? all.filter(i => vis.has(i.id)) : all).sort((a, b) => (a.added || 0) - (b.added || 0) || a.path.localeCompare(b.path));
      if (!seen.length) continue;
      const main = seen[0];
      mains.set(main.id, seen.length > 1 ? { ...main, added: Math.max(...seen.map(i => i.added || 0)) } : main);
      if (seen.length > 1) groups.set(main.id, seen);
      if (all.length > 1) for (const i of all) mainOf.set(i.id, main.id);
    }
    const g = { ver, list: this.library.data.items.map(i => mains.get(i.id)).filter(Boolean), groups, mainOf };
    this.groupCache.set(key, g);
    return g;
  }

  titles(userName) { return this.grouping(userName).list; }
  /** El id del título de cualquiera de sus versiones (el mismo, si no tiene) */
  mainId(id, userName) { return this.grouping(userName).mainOf.get(id) || id; }

  /** Un título con sus versiones; of(id): cada archivo con su ficha y lo suyo (withCustom). La primera, la de por defecto */
  withVersions(main, files, of) {
    const items = files.map(f => of(f.id));
    const it = { ...of(main.id), added: Math.max(...files.map(f => f.added || 0)) };
    const custom = f => this.custom.data[f.id] || {};
    const titles = [it.meta?.title, it.meta?.originalTitle, this.metadata.data[main.id]?.meta?.title, stripEdition(it.title)].filter(Boolean);
    const labels = versionLabels(files.map(f => ({ path: f.path, custom: custom(f).label })), titles);
    const def = files.find(f => custom(f).def) || files[0];
    it.versions = files.map((f, i) => ({ id: f.id, path: f.path, fileName: f.fileName, size: f.size, added: f.added, label: labels[i], ...(custom(f).label && { named: true }) }))
      .sort((a, b) => (b.id === def.id) - (a.id === def.id));
    // la carátula y las etiquetas puestas a cualquiera de ellas; «VOSE», sólo si lo son todas
    const withPoster = !it.poster && items.find(x => x.poster);
    if (withPoster) {
      it.poster = withPoster.poster;
      if (it.meta && /^https:/.test(it.poster)) it.meta = { ...it.meta, poster: it.poster };
    }
    const allVose = items.every(x => x.autoTags?.includes(VOSE));
    const tags = [...new Set(items.flatMap(x => (x.tags || []).filter(t => allVose || !x.autoTags?.includes(t))))];
    delete it.tags; delete it.autoTags;
    if (tags.length) it.tags = tags;
    if (allVose) it.autoTags = [VOSE];
    return it;
  }

  /**
   * El progreso de un usuario para las apps: en la ruta de cada película con versiones va el de la que cuenta
   * (groupProgress), con v: el id de esa versión y own: el de ese archivo, si es otro. Así también vale para las apps
   * que sólo miran la ruta de la película.
   */
  progressView(userName) {
    const raw = this.user(userName).data.progress;
    const { groups } = this.grouping(userName);
    if (!groups.size) return raw;
    const out = { ...raw };
    for (const files of groups.values()) {
      const best = groupProgress(files, raw), main = files[0].path;
      if (best && best.v.path !== main) out[main] = { ...best.p, v: best.v.id, own: raw[main] || null };
    }
    return out;
  }

  /** Nombre de cada versión (labels: { id: nombre }; vacío, el del archivo) y cuál se reproduce por defecto (def: id) */
  setVersions(id, { labels, def } = {}) {
    const main = this.mainId(id);
    const files = this.grouping().groups.get(main);
    if (!files) throw new Error('Esta película sólo tiene una versión');
    if (def !== undefined && !files.some(f => f.id === def)) throw new Error('Versión no encontrada');
    for (const f of files) {
      const c = { ...this.custom.data[f.id] };
      if (labels && typeof labels[f.id] === 'string') {
        const l = labels[f.id].replace(/\s+/g, ' ').trim().slice(0, 40);
        if (l) c.label = l; else delete c.label;
      }
      if (def !== undefined) { if (f.id === def) c.def = true; else delete c.def; }
      this.saveCustom(f.id, c);
    }
    this.custom.save();
    this.emit('library');
    return this.item(main);
  }

  // ---------- carpetas privadas: sólo las ven los usuarios elegidos (y los administradores) ----------
  privateFolders() {
    return this.rules.data.folders || [];
  }

  /** Hace privada una carpeta (de una de las de la biblioteca) con quién puede verla, o deja de serlo (remove) */
  setFolder({ path: dir, users, remove } = {}) {
    dir = String(dir || '').trim().replace(/[\\/]+$/, '');
    if (!this.roots().some(r => isInside(r, dir))) throw new Error('La carpeta tiene que estar dentro de la biblioteca');
    const all = this.rules.data.folders || (this.rules.data.folders = []);
    const i = all.findIndex(f => f.path === dir);
    if (remove) { if (i >= 0) all.splice(i, 1); }
    else {
      const list = Array.isArray(users) ? [...new Set(users.filter(u => typeof u === 'string').map(u => u.toLowerCase().trim()).filter(Boolean))] : (all[i]?.users || []);
      if (i >= 0) all[i] = { path: dir, users: list }; else all.push({ path: dir, users: list });
    }
    this.rulesVer++;
    this.rules.save();
    this.emit('rules', null);
  }

  /** Las carpetas de la biblioteca (uno o dos niveles por debajo de cada raíz) que tienen títulos, para elegir cuál hacer privada */
  folderChoices() {
    const out = new Set();
    for (const it of this.library.data.items) {
      const r = this.roots().find(x => isInside(x, it.path));
      if (!r) continue;
      const parts = path.relative(r, it.path).split(/[\\/]/).slice(0, -1).slice(0, 2);
      for (let n = 1; n <= parts.length; n++) out.add(path.join(r, ...parts.slice(0, n)).replace(/\\/g, '/'));
    }
    return [...out].sort((a, b) => a.localeCompare(b, 'es'));
  }

  /** «danthalion-nas › Peticiones»: el nombre del NAS y la carpeta dentro de él */
  folderLabel(dir) {
    const s = this.sources().find(x => x.roots.some(r => r === dir || isInside(r, dir)));
    const r = s?.roots.find(x => x === dir || isInside(x, dir));
    const rel = r ? path.relative(s.key, dir).replace(/\\/g, '/') : dir;
    return s ? `${s.label} › ${rel || '/'}` : dir;
  }

  /** Un administrador le ha quitado el acceso (a los administradores no se les puede quitar: lo comprueba auth.role()) */
  isBlocked(userName) {
    return !!userName && !!this.rules.data.users[String(userName).toLowerCase()]?.blocked;
  }

  /**
   * Cambia lo que puede ver: mode 'all' (todo), 'except' (todo menos items) u 'only' (sólo items), y si puede entrar.
   * Lo que no se envía se queda como estaba.
   */
  setRule(userName, { mode, items, blocked, mod, dl, tv, social, profiles, folders } = {}) {
    const key = String(userName || '').toLowerCase().trim();
    if (!key) throw new Error('Falta el usuario');
    const r = { ...(this.rules.data.users[key] || {}) };
    if (mode !== undefined) {
      if (!['all', 'except', 'only'].includes(mode)) throw new Error('Modo no válido');
      if (mode === 'all') delete r.mode; else r.mode = mode;
    }
    if (items !== undefined) {
      if (!Array.isArray(items)) throw new Error('Lista de títulos no válida');
      const known = new Set(this.library.data.items.map(i => i.id));
      r.items = [...new Set(items.filter(id => typeof id === 'string' && known.has(id)))].slice(0, 20000);
    }
    if (blocked !== undefined) { if (blocked) r.blocked = true; else delete r.blocked; }
    if (mod !== undefined) {
      if (!Array.isArray(mod)) throw new Error('Permisos no válidos');
      const keys = new Set(this.sources().map(s => s.key));
      r.mod = [...new Set(mod.filter(k => keys.has(k)))];
      if (!r.mod.length) delete r.mod;
    }
    // descargar con aMule en los NAS que modera
    if (dl !== undefined) { if (dl) r.dl = true; else delete r.dl; }
    if (!r.mod) delete r.dl;
    // vincular una tele con su sesión (por defecto, no)
    if (tv !== undefined) { if (tv) r.tv = true; else delete r.tv; }
    // lo social: compartir listas y recomendar (por defecto, no; sin él no ve nada de eso)
    if (social !== undefined) { if (social) r.social = true; else delete r.social; this.socialVer++; }
    // lo social general: ver los perfiles de los demás que también lo tienen, y que ellos vean el suyo (por defecto, no)
    if (profiles !== undefined) { if (profiles) r.profiles = true; else delete r.profiles; }
    // las carpetas privadas que puede ver (las demás, no)
    if (Array.isArray(folders)) {
      for (const f of this.privateFolders()) {
        const has = f.users.includes(key), want = folders.includes(f.path);
        if (want && !has) f.users.push(key);
        if (!want && has) f.users = f.users.filter(u => u !== key);
      }
    }
    if (!r.mode) r.items = r.items || [];
    if (!r.mode && !r.blocked && !r.items.length && !r.mod && !r.dl && !r.tv && !r.social && !r.profiles) delete this.rules.data.users[key];
    else this.rules.data.users[key] = r;
    this.rulesVer++;
    this.rules.save();
    this.emit('rules', key);
    return this.ruleView(key);
  }

  /** Lo que ve un administrador de la regla de un usuario */
  ruleView(userName) {
    const key = String(userName).toLowerCase();
    const r = this.rules.data.users[key] || {};
    return {
      name: key, mode: r.mode || 'all', items: [...new Set((r.items || []).map(id => this.mainId(id)))], blocked: !!r.blocked, mod: r.mod || [], dl: !!r.dl, tv: !!r.tv, social: !!r.social, profiles: !!r.profiles,
      folders: this.privateFolders().filter(f => f.users.includes(key)).map(f => f.path), seenAt: this.rules.data.seen?.[key] || null
    };
  }

  /** Apunta cuándo se le vio por última vez (como mucho una vez cada 10 minutos) */
  seen(userName) {
    const key = String(userName).toLowerCase();
    const seen = this.rules.data.seen || (this.rules.data.seen = {});
    if (Date.now() - (seen[key] || 0) < 10 * 60e3) return;
    seen[key] = Date.now();
    this.rules.save();
  }

  // ---------- permisos de moderador: corregir las coincidencias de los títulos de un NAS ----------
  /** Los NAS de la biblioteca: sus carpetas agrupadas por la primera (/media, /nas2…), con el nombre que se les dé */
  sources() {
    const labels = this.settings.data.sourceLabels || {};
    const groups = new Map();
    for (const r of this.roots()) {
      const key = '/' + (r.replace(/\\/g, '/').split('/').filter(Boolean)[0] || '');
      if (!groups.has(key)) groups.set(key, { key, label: labels[key] || key.slice(1) || key, roots: [] });
      groups.get(key).roots.push(r);
    }
    return [...groups.values()];
  }

  /** El NAS de un título (por la carpeta de la película o de su primer episodio) */
  sourceOf(id) {
    const it = this.library.data.items.find(i => i.id === id);
    const p = it && (it.type === 'movie' ? it.path : it.episodes?.[0]?.path);
    if (!p) return null;
    const inside = r => { const rel = path.relative(r, p); return rel && !rel.startsWith('..') && !path.isAbsolute(rel); };
    return this.sources().find(s => s.roots.some(inside))?.key || null;
  }

  /** ¿Puede corregir la coincidencia de este título? Los administradores, siempre; un moderador, en sus NAS */
  canModerate(userName, id) {
    if (this.isAdmin(userName)) return true;
    const mod = this.rules.data.users[String(userName).toLowerCase()]?.mod || [];
    return mod.length > 0 && mod.includes(this.sourceOf(id));
  }

  /** Las carpetas de los NAS que modera (la app enseña «Corregir coincidencia» en sus títulos) */
  modRoots(userName) {
    const mod = this.isAdmin(userName) ? [] : this.rules.data.users[String(userName).toLowerCase()]?.mod || [];
    return this.sources().filter(s => mod.includes(s.key)).flatMap(s => s.roots);
  }

  /**
   * Las carpetas de la biblioteca en las que puede guardar descargas: un administrador, en todas; un moderador con
   * permiso de descargar, en las de sus NAS. Que se pueda escribir en ellas lo comprueba quien las usa
   */
  downloadRoots(userName) {
    if (this.isAdmin(userName)) return this.roots();
    return this.rules.data.users[String(userName).toLowerCase()]?.dl ? this.modRoots(userName) : [];
  }

  /** «vorgak4b · video»: el NAS y, si tiene varias carpetas en la biblioteca, cuál */
  rootLabel(root) {
    const s = this.sources().find(x => x.roots.includes(root));
    if (!s) return path.basename(root) || root;
    return s.roots.length > 1 ? `${s.label} · ${path.basename(root)}` : s.label;
  }

  /** Nombres de los usuarios con datos guardados (progreso, listas…) o con regla */
  knownUsers() {
    let files = [];
    try { files = fs.readdirSync(path.join(this.dir, 'users')).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)); } catch {}
    return [...new Set([...files, ...Object.keys(this.rules.data.users), ...Object.keys(this.rules.data.seen || {})])];
  }

  /** Entrada de lista de un título de la biblioteca (por su ficha de TMDB; sin ficha, por su id). Como entryOf() de app.js */
  entryOf(id) {
    const it = this.library.data.items.find(i => i.id === id);
    if (!it) return null;
    const m = this.metadata.data[id]?.meta;
    const base = { type: it.type, title: m?.title || it.title, year: m?.year || it.year || null };
    return m?.tmdbId ? { key: `${it.type}:${m.tmdbId}`, tmdb: m.tmdbId, ...base, poster: m.poster || null } : { key: 'id:' + id, id, ...base };
  }

  /**
   * Para las apps de antes de la Watchlist («Mi lista» = favorites): los títulos de la biblioteca que están en ella,
   * en su orden
   */
  favoritesOf(u, userName) {
    const wl = (u.lists || []).find(l => l.id === WATCHLIST);
    if (!wl?.items.length) return [];
    // por su ficha o, si se guardó antes de tenerla, por su id
    const byKey = new Map();
    const g = this.grouping(userName);
    for (const it of g.list) {
      const t = this.metadata.data[it.id]?.meta?.tmdbId;
      if (t) byKey.set(`${it.type}:${t}`, it.id);
      byKey.set('id:' + it.id, it.id);
    }
    for (const [id, main] of g.mainOf) byKey.set('id:' + id, main);
    return [...new Set(wl.items.map(e => byKey.get(e.key)).filter(Boolean))];
  }

  // ---------- ajustes ----------
  /** Ajustes del servidor con las preferencias del usuario encima */
  publicSettings(isAdmin, userName) {
    const s = { ...this.settings.data, ...(userName ? this.prefs(userName) : {}) };
    if (!isAdmin) s.tmdbKey = s.tmdbKey ? '••••••••' : '';
    return s;
  }

  prefs(userName) {
    return this.user(userName).data.prefs || {};
  }

  /** Preferencias propias (cualquier usuario); el resto de claves se ignoran */
  setPrefs(userName, patch) {
    const u = this.user(userName);
    const clean = Object.fromEntries(Object.entries(patch || {}).filter(([k]) => PREF_KEYS.has(k)));
    if (clean.userMetaLang && !LANG_RE.test(clean.userMetaLang)) delete clean.userMetaLang;
    u.data.prefs = { ...(u.data.prefs || {}), ...clean };
    u.save();
    // un idioma que no tiene nadie: se descarga
    const l = clean.userMetaLang, s = this.settings.data;
    if (l && l !== s.metaLang && !(s.metaLangs || []).includes(l)) {
      this.settings.data = { ...s, metaLangs: [...(s.metaLangs || []), l] };
      this.fetchMissingMetadata();
    }
  }

  /**
   * Notificaciones de la campana: sus peticiones resueltas y lo añadido a la biblioteca (los últimos 30 días), lo
   * más nuevo primero; `seenAt` es hasta cuándo las ha visto (la primera vez, ahora: no se estrena con todo sin leer).
   * requests: las suyas (server/requests.js list()), o [] sin servidor · watch: claves «movie:id» de su watchlist de
   * Letterboxd: lo nuevo que estaba en una de sus watchlists se avisa aparte («De tu watchlist»)
   */
  notifications(userName, requests = [], watch = [], { announcements = false } = {}) {
    const u = this.user(userName);
    const prefs = u.data.prefs || (u.data.prefs = {});
    if (!prefs.notifSeenAt) { prefs.notifSeenAt = Date.now(); u.save(); }
    const cleared = new Set(prefs.notifCleared || []), clearedAt = prefs.notifClearedAt || 0;
    const since = Date.now() - 30 * 864e5;
    const lang = this.langOf(userName);
    const small = p => p ? p.replace(/\/w\d+\//, '/w185/') : null;
    const out = [];
    for (const r of requests) {
      if (!r.mine || r.status === 'pending' || !(r.resolvedAt > since)) continue;
      out.push({ kind: 'request', id: r.id, at: r.resolvedAt, status: r.status, title: r.title, year: r.year || null, reply: r.reply || null, poster: small(r.poster) });
    }
    const wl = (u.data.lists || []).find(l => l.id === WATCHLIST);
    const wanted = new Set([...(wl?.items || []).map(e => e.key), ...watch]);
    for (const it of this.titles(userName)) {
      if (!(it.added > since)) continue;
      const m = this.metaOf(it.id, lang);
      const tmdb = this.metadata.data[it.id]?.tmdbId;
      out.push({ kind: tmdb && wanted.has(`${it.type}:${tmdb}`) ? 'watchlist' : 'new', id: it.id, at: Math.round(it.added), type: it.type, title: m?.title || it.title, year: m?.year || it.year || null, poster: small(this.custom.data[it.id]?.poster?.startsWith('https:') ? this.custom.data[it.id].poster : m?.poster) });
    }
    for (const c of this.collectionsView(userName)) {
      if (!(c.createdAt > since) || c.createdBy?.toLowerCase() === String(userName).toLowerCase()) continue;
      const first = c.items.map(id => this.metaOf(id, lang)).find(m => m?.poster);
      out.push({ kind: 'collection', id: c.id, at: c.createdAt, title: c.name, year: null, poster: small(c.poster || first?.poster || c.missing.find(m => m.poster)?.poster) });
    }
    // los avisos de los administradores, sólo a las apps que saben mostrarlos (las de antes los tomarían por títulos)
    if (announcements) out.push(...this.announcementsFor(userName));
    // lo social: recomendaciones y listas compartidas con él (también sólo a las que saben mostrarlas)
    if (announcements && this.canSocial(userName)) {
      for (const r of this.recsFor(userName)) {
        if (!(r.at > since)) continue;
        out.push({ kind: 'rec', id: r.id, at: r.at, by: r.from, text: r.text, type: r.entry.type, tmdb: r.entry.tmdb || null, target: r.itemId,
          title: (r.itemId && this.metaOf(r.itemId, lang)?.title) || r.entry.title, year: r.entry.year || null, poster: small(r.entry.poster) });
      }
      for (const l of this.sharedWith(userName)) {
        if (l.at > since) out.push({ kind: 'share', id: l.owner + '/' + l.id, at: l.at, by: l.owner, title: l.name, year: null, poster: small(l.items.find(e => e.poster)?.poster) });
      }
    }
    const kept = out.filter(n => n.at > clearedAt && !cleared.has(n.kind + ':' + n.id));
    kept.sort((a, b) => b.at - a.at);
    return { items: kept.slice(0, 40), seenAt: prefs.notifSeenAt };
  }

  /** Borra de la campana una notificación («kind:id») o todas las que hay hasta ahora */
  notificationsDismiss(userName, { key, all } = {}) {
    const u = this.user(userName);
    const prefs = u.data.prefs || (u.data.prefs = {});
    if (all) { prefs.notifClearedAt = Date.now(); prefs.notifCleared = []; }
    else if (typeof key === 'string' && key.length < 200) prefs.notifCleared = [...(prefs.notifCleared || []), key].slice(-500);
    u.save();
    return { ok: true };
  }

  // ---------- avisos de los administradores ----------
  /** Los avisos de los últimos 60 días que le tocan, con lo que puede ver (sin los de títulos que tiene ocultos) */
  announcementsFor(userName) {
    const me = String(userName).toLowerCase(), lang = this.langOf(userName);
    const since = Date.now() - 60 * 864e5;
    const small = p => p ? p.replace(/\/w\d+\//, '/w185/') : null;
    const vis = this.visibleIds(userName);
    const titles = new Map(this.titles(userName).map(i => [i.id, i]));
    const byId = { get: id => titles.get(this.mainId(id, userName)), has: id => titles.has(this.mainId(id, userName)) };
    const out = [];
    for (const a of this.announcements.data.items) {
      if (!((a.arrivedAt || a.createdAt) > since) || (a.to?.length && !a.to.includes(me))) continue;
      const base = { kind: 'admin', sub: a.kind, id: a.id, target: a.target || null, at: a.createdAt, text: a.text || '', popup: !!a.popup, by: a.createdBy || null };
      if (a.kind === 'upcoming') {
        // anunciada: «Próximamente»; ya en la biblioteca: «Ya está», con otro id y su hora (vuelve a avisar)
        const up = { tmdb: a.tmdb, type: a.type, title: a.title, year: a.year || null, date: a.date || null, country: a.country || null, when: a.when || 'digital' };
        if (a.arrivedAt) {
          const it = byId.get(a.arrivedId);
          if (!it || (vis && !vis.has(it.id))) continue;
          const m = this.metaOf(it.id, lang);
          out.push({ ...base, ...up, id: a.id + '-ya', target: it.id, at: a.arrivedAt, arrived: true, title: m?.title || a.title,
            poster: small(m?.poster || a.poster), backdrop: m?.backdrop?.replace('/original/', '/w1280/') || a.backdrop || null });
        } else {
          const lk = this.upLook(a, userName);
          out.push({ ...base, ...up, arrived: false, title: lk.title, poster: small(lk.poster), backdrop: lk.backdrop || null });
        }
        continue;
      }
      if (a.kind === 'title') {
        const it = byId.get(a.target);
        if (!it || (vis && !vis.has(it.id))) continue;
        const m = this.metaOf(it.id, lang);
        const custom = this.custom.data[it.id]?.poster;
        out.push({ ...base, target: it.id, type: it.type, title: m?.title || it.title, year: m?.year || it.year || null,
          poster: small(custom?.startsWith('https:') ? custom : m?.poster), backdrop: m?.backdrop?.replace('/original/', '/w1280/') || null });
      } else if (a.kind === 'collection') {
        const items = [...new Set((a.items || []).filter(id => byId.has(id)).map(id => byId.get(id).id))];
        if (!items.length) continue;
        const c = this.collections.data.items.find(x => x.id === a.target);
        const first = items.map(id => this.metaOf(id, lang)).find(m => m?.poster);
        out.push({ ...base, title: c?.name || a.name, items, poster: small(c?.poster || first?.poster),
          backdrop: c?.backdrop || items.map(id => this.metaOf(id, lang)?.backdrop).find(Boolean)?.replace('/original/', '/w1280/') || null });
      } else out.push({ ...base, title: a.title || 'Aviso' });
    }
    return out;
  }

  /**
   * create: { kind: 'title' (target: id de un título) | 'collection' (target, name, items) | 'message' (title), text, popup,
   * to: [nombres] (vacío: todos) } · delete: { id } · clear: todos. Sólo administradores (lo comprueba la ruta)
   */
  announcementOp(userName, q = {}) {
    const all = this.announcements.data.items;
    const str = (v, n) => typeof v === 'string' ? v.trim().slice(0, n) : '';
    if (q.op === 'delete') {
      const i = all.findIndex(a => a.id === q.id);
      if (i < 0) throw new Error('Aviso no encontrado');
      all.splice(i, 1);
    } else if (q.op === 'clear') all.length = 0;
    else if (q.op === 'create') {
      const a = { id: 'a' + crypto.randomBytes(6).toString('hex'), kind: q.kind, text: str(q.text, 600), popup: !!q.popup,
        to: Array.isArray(q.to) ? [...new Set(q.to.filter(n => typeof n === 'string').map(n => n.toLowerCase().trim()).filter(Boolean))].slice(0, 200) : [],
        createdAt: Date.now(), createdBy: userName };
      const known = new Set(this.library.data.items.map(i => i.id));
      if (q.kind === 'title') {
        if (!known.has(q.target)) throw new Error('Ese título no está en la biblioteca');
        a.target = q.target;
      } else if (q.kind === 'collection') {
        a.target = str(q.target, 80);
        a.name = str(q.name, 120);
        a.items = Array.isArray(q.items) ? [...new Set(q.items.filter(id => known.has(id)))] : [];
        if (!a.name || !a.items.length) throw new Error('Elige una colección con títulos');
      } else if (q.kind === 'message') {
        a.title = str(q.title, 100);
        if (!a.title) throw new Error('Escribe el título del aviso');
      } else if (q.kind === 'upcoming') {
        const type = q.type === 'series' ? 'series' : 'movie', tmdb = Math.floor(+q.tmdb) || 0;
        if (!tmdb) throw new Error('Falta la película');
        if (this.idOfTmdb(type, tmdb)) throw new Error('Ya está en la biblioteca');
        if (all.some(x => x.kind === 'upcoming' && !x.arrivedAt && x.type === type && x.tmdb === tmdb)) throw new Error('Ya está anunciada');
        Object.assign(a, { tmdb, type, title: str(q.title, 200), year: Math.floor(+q.year) || null, poster: str(q.poster, 400) || null,
          backdrop: str(q.backdrop, 400) || null, date: /^\d{4}-\d\d-\d\d$/.test(q.date) ? q.date : null, country: /^[A-Z]{2}$/.test(q.country) ? q.country : null,
          when: ['digital', 'cinema', 'manual'].includes(q.when) ? q.when : 'digital' });
        if (q.i18n && typeof q.i18n === 'object') a.i18n = cleanLooks(q.i18n);
        if (!a.title) throw new Error('Falta el título');
      } else throw new Error('Tipo de aviso no válido');
      all.unshift(a);
      all.splice(300);
      this.announcements.save();
      this.annVer++;
      this.emit('announce', a);
      return a;
    } else throw new Error('Operación no válida');
    this.announcements.save();
    this.annVer++;
    this.emit('announce', null);
    return null;
  }

  /** El título de la biblioteca con esa ficha de TMDB (película o serie), si está */
  idOfTmdb(type, tmdb) {
    for (const it of this.titles()) if (it.type === type && this.metadata.data[it.id]?.tmdbId === tmdb) return it.id;
    return null;
  }

  /** Lo anunciado que aún no ha llegado y le toca (la fila «Próximamente» y la marca del calendario), por fecha */
  upcomingFor(userName) {
    const me = String(userName).toLowerCase();
    // anunciada y nunca llegó: se deja de enseñar (salvo con la fecha de cines: la digital aún no se sabe)
    const old = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
    return this.announcements.data.items
      .filter(a => a.kind === 'upcoming' && !a.arrivedAt && (!a.to?.length || a.to.includes(me)) && !(a.date && a.date < old && a.when !== 'cinema'))
      .map(a => ({ id: a.id, tmdb: a.tmdb, type: a.type, ...this.upLook(a, userName), year: a.year || null, date: a.date || null, country: a.country || null, when: a.when || 'digital', text: a.text || '' }))
      .sort((x, y) => (x.date || '9999').localeCompare(y.date || '9999'));
  }

  /**
   * Pone al día la fecha de lo anunciado que aún no ha llegado (salvo la puesta a mano): la de cines pasa a la digital
   * cuando TMDB la tiene, o cambia si la mueven. Sin volver a avisar. Devuelve los que han cambiado
   */
  async refreshUpcoming() {
    const changed = [];
    let touched = false;
    for (const a of this.announcements.data.items) {
      if (a.kind !== 'upcoming' || a.arrivedAt) continue;
      // el título y las carátulas en cada idioma en uso (por si alguien cambia el suyo o TMDB los traduce más tarde)
      const looks = await this.upcomingLooks(a.type, a.tmdb, { fresh: true });
      if (Object.keys(looks).length && JSON.stringify(looks) !== JSON.stringify(a.i18n || {})) { a.i18n = looks; touched = true; }
      const info = await this.upcomingInfo(a.type, a.tmdb).catch(() => null);
      if (!info) continue;
      // lo de por defecto (sin idioma elegido o uno que aún no está): el idioma principal
      const look = { title: info.title || a.title, year: info.year || a.year, poster: info.poster || a.poster, backdrop: info.backdrop || a.backdrop };
      if (Object.entries(look).some(([k, v]) => a[k] !== v)) { Object.assign(a, look); touched = true; }
      if (a.when === 'manual' || !info.when) continue;
      if (info.date === a.date && info.when === (a.when || 'digital') && (info.country || null) === (a.country || null)) continue;
      changed.push({ title: a.title, from: [a.when, a.date], to: [info.when, info.date] });
      Object.assign(a, { date: info.date, when: info.when, country: info.country || null });
      touched = true;
    }
    if (touched) {
      this.announcements.save();
      this.annVer++;
      this.emit('announce', null);
    }
    return changed;
  }

  /** Lo anunciado que acaba de entrar en la biblioteca (con su ficha): el aviso pasa a «Ya está» y vuelve a sonar */
  matchUpcoming() {
    const wait = this.announcements.data.items.filter(a => a.kind === 'upcoming' && !a.arrivedAt);
    if (!wait.length) return [];
    const arrived = [];
    for (const a of wait) {
      const id = this.idOfTmdb(a.type, a.tmdb);
      if (!id) continue;
      Object.assign(a, { arrivedAt: Date.now(), arrivedId: id });
      arrived.push(a);
    }
    if (arrived.length) {
      this.announcements.save();
      this.annVer++;
      for (const a of arrived) this.emit('announce', a);
    }
    return arrived;
  }

  // ---------- colecciones de los administradores ----------
  /**
   * Las colecciones con los títulos que siguen en la biblioteca, las más nuevas primero. Con userName, sólo con los
   * títulos que puede ver (y sin las que se quedan vacías)
   */
  collectionsView(userName) {
    const ids = (userName && this.visibleIds(userName)) || new Set(this.library.data.items.map(i => i.id));
    // «movie:603» → el título de la biblioteca con esa ficha, si ya está (y lo puede ver)
    const byKey = new Map();
    for (const it of this.library.data.items) {
      const t = this.metadata.data[it.id]?.tmdbId;
      if (t) byKey.set(`${it.type}:${t}`, this.mainId(it.id, userName));
    }
    return this.collections.data.items
      .map(({ extra, ...c }) => {
        const items = [], missing = [];
        for (const c0 of c.items) {
          const x = this.mainId(c0, userName);
          let id = ids.has(x) ? x : null;
          const k = !id && x.match(TMDB_KEY);
          if (k) {
            const have = byKey.get(x);
            if (have) { if (ids.has(have)) id = have; else continue; }
          }
          if (id) { if (!items.includes(id)) items.push(id); continue; }
          if (!k) continue;
          // los que aún no hay van en items con su clave (las apps de antes no los encuentran y los saltan) y en missing
          items.push(x);
          const e = extra?.[x] || {};
          const tags = this.custom.data[x]?.tags;
          missing.push(this.localEntry(userName, { key: x, type: k[1], tmdb: +k[2], title: e.title || '', year: e.year || null, poster: e.poster || null,
            backdrop: e.backdrop || null, overview: e.overview || '', ...(tags?.length ? { tags } : {}) }));
        }
        return { ...c, items, missing };
      })
      .filter(c => !userName || c.items.length)
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  /** Hasta cuándo ha visto el aviso de colecciones nuevas (la primera vez, ahora: no se estrena con todas) */
  collectionsSeenAt(userName) {
    const u = this.user(userName);
    const prefs = u.data.prefs || (u.data.prefs = {});
    // la primera vez, las de las dos últimas semanas: quien abre la app de tarde en tarde también se entera
    if (!prefs.collectionsSeenAt) { prefs.collectionsSeenAt = Date.now() - 14 * 864e5; u.save(); }
    return prefs.collectionsSeenAt;
  }

  collectionsSeen(userName) {
    const u = this.user(userName);
    u.data.prefs = { ...(u.data.prefs || {}), collectionsSeenAt: Date.now() };
    u.save();
    return u.data.prefs.collectionsSeenAt;
  }

  /** create (name, description, items, poster, backdrop) · update (id, …) · delete (id). Sólo administradores (lo comprueba la ruta) */
  collectionOp(userName, q = {}) {
    const all = this.collections.data.items;
    const known = new Set(this.library.data.items.map(i => i.id));
    const name = typeof q.name === 'string' ? q.name.trim().slice(0, 80) : null;
    const description = typeof q.description === 'string' ? q.description.trim().slice(0, 600) : null;
    const items = Array.isArray(q.items) ? [...new Set(q.items.filter(id => typeof id === 'string' && (known.has(id) || TMDB_KEY.test(id))))].slice(0, 300) : null;
    // los que no están en la biblioteca: lo que se enseña de ellos (título, año, carátula…) hasta que lleguen
    const extra = {};
    for (const e of Array.isArray(q.extra) ? q.extra : []) {
      if (!e || typeof e.key !== 'string' || !TMDB_KEY.test(e.key)) continue;
      const year = parseInt(e.year, 10);
      extra[e.key] = {
        title: typeof e.title === 'string' ? e.title.trim().slice(0, 200) : '',
        year: year >= 1870 && year <= 2200 ? year : null,
        poster: typeof e.poster === 'string' && TMDB_IMG.test(e.poster) ? e.poster : null,
        backdrop: typeof e.backdrop === 'string' && TMDB_IMG.test(e.backdrop) ? e.backdrop : null,
        overview: typeof e.overview === 'string' ? e.overview.trim().slice(0, 600) : ''
      };
    }
    const keepExtra = (c) => {
      const all = { ...(c.extra || {}), ...extra };
      c.extra = Object.fromEntries(c.items.filter(x => all[x]).map(x => [x, all[x]]));
    };
    // portada (vertical) y fondo (horizontal) elegidos a mano: imágenes de TMDB, o null para la automática
    const img = v => v === undefined ? undefined : typeof v === 'string' && (/^https:\/\/image\.tmdb\.org\/t\/p\/\w+\/[\w.-]+$/.test(v) || COLL_IMG.test(v)) ? v : null;
    const poster = img(q.poster), backdrop = img(q.backdrop);
    let c;
    if (q.op === 'create') {
      if (!name) throw new Error('Ponle un nombre a la colección');
      if (!items || items.length < 2) throw new Error('Una colección necesita al menos dos títulos');
      c = { id: 'c' + crypto.randomBytes(5).toString('hex'), name, description: description || '', items, ranked: !!q.ranked, poster: poster || null, backdrop: backdrop || null, createdAt: Date.now(), createdBy: userName, updatedAt: Date.now() };
      keepExtra(c);
      all.push(c);
    } else if (q.op === 'update') {
      c = all.find(x => x.id === q.id);
      if (!c) throw new Error('Colección no encontrada');
      if (name !== null) { if (!name) throw new Error('Ponle un nombre a la colección'); c.name = name; }
      if (description !== null) c.description = description;
      if (typeof q.ranked === 'boolean') c.ranked = q.ranked;   // «Top»: un ranking, en el orden de items
      if (items !== null) { if (items.length < 2) throw new Error('Una colección necesita al menos dos títulos'); c.items = items; }
      keepExtra(c);
      // la imagen subida que se deja de usar, fuera
      if (poster !== undefined) { if (poster !== c.poster) this.removeCollectionImage(c.poster); c.poster = poster; }
      if (backdrop !== undefined) { if (backdrop !== c.backdrop) this.removeCollectionImage(c.backdrop); c.backdrop = backdrop; }
      c.updatedAt = Date.now();
    } else if (q.op === 'delete') {
      c = all.find(x => x.id === q.id);
      if (!c) throw new Error('Colección no encontrada');
      this.collections.data.items = all.filter(x => x !== c);
      this.removeCollectionImage(c.poster);
      this.removeCollectionImage(c.backdrop);
    } else throw new Error('Operación de colecciones no válida');
    this.collections.save();
    // cambia lo que lleva la biblioteca de todos: se rehace y las apps la vuelven a pedir
    this.emit('library');
    return c;
  }

  /**
   * Imagen subida para una colección (ya encuadrada en la app): portada o fondo. Se guarda en collection-images/ con un
   * nombre al azar (la sirve /api/collection-image/ sin sesión: el nombre no se puede adivinar)
   */
  setCollectionImage(id, kind, buf, ext) {
    const c = this.collections.data.items.find(x => x.id === id);
    if (!c) throw new Error('Colección no encontrada');
    if (!['poster', 'backdrop'].includes(kind)) throw new Error('Imagen no válida');
    const dir = path.join(this.dir, 'collection-images');
    fs.mkdirSync(dir, { recursive: true });
    const file = crypto.randomBytes(12).toString('hex') + '.' + ext;
    fs.writeFileSync(path.join(dir, file), buf);
    this.removeCollectionImage(c[kind]);
    c[kind] = '/api/collection-image/' + file;
    c.updatedAt = Date.now();
    this.collections.save();
    this.emit('library');
    return c;
  }

  /** Archivo de una imagen subida (null si el nombre no es de una) */
  collectionImagePath(file) {
    return /^[a-f0-9]{24}\.(jpg|png|webp)$/.test(file) ? path.join(this.dir, 'collection-images', file) : null;
  }

  removeCollectionImage(url) {
    const m = typeof url === 'string' && url.match(COLL_IMG);
    if (m) fs.rm(this.collectionImagePath(m[1]), { force: true }, () => {});
  }

  /** La campana abierta: todo lo de hasta ahora queda visto */
  notificationsSeen(userName) {
    const u = this.user(userName);
    u.data.prefs = { ...(u.data.prefs || {}), notifSeenAt: Date.now() };
    u.save();
    return u.data.prefs.notifSeenAt;
  }

  /** Idioma de las fichas de un usuario (sin usuario o sin elegir, el principal) */
  langOf(userName) {
    const l = userName ? this.prefs(userName).userMetaLang : null;
    return l && LANG_RE.test(l) ? l : this.settings.data.metaLang;
  }

  /** Idiomas descargados además del principal */
  extraLangs() {
    const s = this.settings.data;
    return [...new Set((s.metaLangs || []).filter(l => LANG_RE.test(l) && l !== s.metaLang))];
  }

  langStore(lang) {
    if (!this.langStores.has(lang)) this.langStores.set(lang, store(this.dir, `metadata-${lang}.json`, {}));
    return this.langStores.get(lang);
  }

  /** Ficha de un título en un idioma; mientras no esté descargada, la del idioma principal */
  metaOf(id, lang) {
    const m = this.metadata.data[id];
    if (!m || m.failed) return null;
    if (!lang || lang === this.settings.data.metaLang) return m.meta;
    const x = this.langStore(lang).data[id];
    return x && x.tmdbId === m.tmdbId ? x.meta : m.meta;
  }

  /**
   * Una entrada de lista (o de colección) con el título y la carátula en el idioma de las fichas de userName: se guarda con
   * los del idioma de quien la añadió. Lo que aún no se sabe se pide a TMDB aparte (fetchEntries) y, mientras, sale
   * como se guardó. No cambia la entrada. own: claves de lo que tiene en la biblioteca (sale con su propia ficha).
   */
  localEntry(userName, e, own) {
    if (!e?.tmdb || !this.settings.data.tmdbKey) return e;
    const key = `${e.type === 'series' ? 'series' : 'movie'}:${e.tmdb}`;
    if (own?.has(key)) return e;
    const lang = this.langOf(userName), c = this.entryLang.data[lang]?.[key];
    if (!c || Date.now() - c.at > ENTRY_DAYS * 864e5) this.wantEntry(lang, key, userName);
    if (!c) return e;
    return { ...e, title: c.title, poster: c.poster || e.poster || null, ...('overview' in e && { overview: c.overview || e.overview }) };
  }

  /** Las claves de TMDB de lo que tiene y puede ver en la biblioteca */
  ownKeys(userName) {
    return new Set([...this.tmdbIds(userName)].filter(([, id]) => this.canSee(userName, id)).map(([k]) => k));
  }

  /** Listas (o cualquier cosa con items) con sus entradas en el idioma de userName */
  localLists(userName, lists, own = this.ownKeys(userName)) {
    return lists.map(l => ({ ...l, items: l.items.map(e => this.localEntry(userName, e, own)) }));
  }

  wantEntry(lang, key, userName) {
    const k = lang + '|' + key;
    if (Date.now() - (this.entryFailed.get(k) || 0) < 3600e3) return;
    if (!this.entryWant.has(k)) this.entryWant.set(k, new Set());
    if (userName) this.entryWant.get(k).add(String(userName).toLowerCase());
    if (this.entryBusy) return;
    this.entryBusy = true;
    Promise.resolve().then(() => this.fetchEntries()).catch(e => { this.entryBusy = false; console.error('Títulos de las listas:', e.message); });
  }

  /** Pide a TMDB lo apuntado por wantEntry, de 6 en 6, y al acabar avisa a quien lo esperaba ('titles') */
  async fetchEntries() {
    const changed = new Set();
    while (this.entryWant.size) {
      await Promise.all([...this.entryWant].slice(0, 6).map(async ([k, who]) => {
        const [lang, key] = k.split('|'), [type, id] = key.split(':');
        try {
          const d = await this.tmdb(lang).get(`/${type === 'series' ? 'tv' : 'movie'}/${id}`, { language: lang });
          const title = d.title || d.name;
          if (!title) throw new Error('Sin título');
          const all = this.entryLang.data[lang] || (this.entryLang.data[lang] = {}), old = all[key];
          all[key] = { title, poster: d.poster_path ? 'https://image.tmdb.org/t/p/w500' + d.poster_path : null, overview: cut(d.overview, 600) || '', at: Date.now() };
          this.entryLang.save();
          if (old?.title !== title || old?.poster !== all[key].poster) for (const u of this.entryWant.get(k) || who) changed.add(u);
        } catch { this.entryFailed.set(k, Date.now()); }
        this.entryWant.delete(k);
      }));
    }
    this.entryBusy = false;   // antes de avisar: lo que se pida a partir de aquí es otra tanda
    if (changed.size) { this.entryVer++; this.emit('titles', [...changed]); }
  }

  async setSettings(patch) {
    const before = { ...this.settings.data };
    const clean = Object.fromEntries(Object.entries(patch || {}).filter(([k]) => EDITABLE.has(k) && !PREF_KEYS.has(k)));
    if (clean.libraryLayouts) clean.libraryLayouts = cleanLayouts(clean.libraryLayouts);
    if ('discordClientId' in clean) clean.discordClientId = /^\d{17,20}$/.test(String(clean.discordClientId).trim()) ? String(clean.discordClientId).trim() : '';
    if (!Object.keys(clean).length) return this.settings.data;
    this.settings.data = { ...this.settings.data, ...clean };
    const s = this.settings.data;
    const roots = x => this.roots(x).join('|');
    if (roots(before) !== roots(s) || before.autoWatch !== s.autoWatch) this.restartWatcher();
    if (roots(before) !== roots(s) || before.singleFileFolderAsMovie !== s.singleFileFolderAsMovie
      || JSON.stringify(before.libraryLayouts || {}) !== JSON.stringify(s.libraryLayouts || {})) await this.scan();
    else if (before.tmdbKey !== s.tmdbKey || before.metaLang !== s.metaLang
      || JSON.stringify(before.metaLangs) !== JSON.stringify(s.metaLangs)) this.fetchMissingMetadata();
    return s;
  }

  roots(s = this.settings.data) {
    const seen = new Set();
    return [s.libraryPath, ...(s.extraLibraryPaths || [])]
      .map(p => (p || '').trim()).filter(Boolean)
      .filter(p => { const k = path.resolve(p); return !seen.has(k) && seen.add(k); });
  }

  restartWatcher() {
    this.watcher.stop();
    if (this.settings.data.autoWatch !== false) this.watcher.start(this.roots());
  }

  tmdb(lang) {
    const s = this.settings.data;
    return new TMDB(s.tmdbKey, lang || s.metaLang || 'es-ES', this.fetch, s.region || 'ES');
  }

  // ---------- vista ----------
  /**
   * Biblioteca para un usuario. slim: sólo lo que hace falta para carátulas, filas, filtros y búsqueda
   * (la ficha completa se pide al abrir el título con item()); con miles de títulos la completa pesa varios MB.
   */
  view(userName, { slim = false } = {}) {
    const u = this.user(userName).data, own = this.ownKeys(userName);
    return {
      items: this.itemsFor(userName, slim),
      scannedAt: this.library.data.scannedAt,
      error: this.library.data.error,
      nas: null,
      progress: this.progressView(userName),
      // quitados a mano de «Continuar viendo»: { [id del título]: cuándo } (hideContinue)
      contHidden: u.contHidden || {},
      // ocultos de Inicio, Películas y Series: { «movie:603» o «id:…»: cuándo } (hideTitles)
      hidden: u.hidden || {},
      // sus notas (server/ratings.js) y la escala en la que puntúa
      ratings: u.ratings || {},
      ratingScale: u.ratingScale || 'stars',
      favorites: this.favoritesOf(u, userName),
      lists: this.localLists(userName, u.lists || [], own),
      collections: this.collectionsView(userName),
      // colecciones nuevas desde la última vez (el aviso al estilo de las novedades de Steam)
      collectionsSeenAt: this.collectionsSeenAt(userName),
      // avisos de los administradores que salen al abrir la app (con el mismo «visto» que las colecciones)
      news: this.announcementsFor(userName).filter(a => a.popup),
      // anunciadas que aún no han llegado (fila «Próximamente» de Inicio y marca del calendario)
      upcoming: this.upcomingFor(userName),
      // el último Wrapped publicado en el que sale (server/wrapped.js), con si ya lo ha abierto
      wrapped: this.wrapped?.mine(userName)[0] || null,
      // lo social (sólo con el permiso): lo que le han recomendado y las listas que otros comparten con él
      ...(this.canSocial(userName) && { social: { recs: this.recsFor(userName), shared: this.sharedWith(userName) } }),
      mpv: 'web',            // en la web no hace falta mpv: no mostrar el aviso
      hasKey: !!this.settings.data.tmdbKey,
      fetching: this.fetching
    };
  }

  /** Los títulos que ve un usuario, en su idioma y con las versiones juntas */
  itemsFor(userName, slim) {
    const lang = this.langOf(userName), list = this.items(lang, slim);
    const c = this.visibleIds(userName) ? {} : this.itemsCache.get(lang + '|' + slim);
    if (c.grouped) return c.grouped;
    const g = this.grouping(userName), byId = new Map(list.map(i => [i.id, i]));
    return c.grouped = g.list.map(it => g.groups.has(it.id) ? this.withVersions(it, g.groups.get(it.id), id => byId.get(id)) : byId.get(it.id));
  }

  /** Los archivos (con las versiones sueltas) y su ficha en un idioma (la misma lista para todos; no se modifica) */
  items(lang, slim) {
    const k = lang + '|' + slim;
    let c = this.itemsCache.get(k);
    if (!c) {
      const list = this.library.data.items.map(it => {
        const meta = this.metaOf(it.id, lang);
        return this.withCustom({ ...it, meta: slim && meta ? slimMeta(meta) : meta, metaFailed: !!this.metadata.data[it.id]?.failed });
      });
      c = { list, json: null };
      this.itemsCache.set(k, c);
    }
    return c.list;
  }

  /** La misma lista ya en JSON (para montar la respuesta de /api/library sin volver a convertirla) */
  itemsJson(userName, slim) {
    const list = this.itemsFor(userName, slim);
    if (this.visibleIds(userName)) return JSON.stringify(list);
    const c = this.itemsCache.get(this.langOf(userName) + '|' + slim);
    return c.json || (c.json = JSON.stringify(list));
  }

  /** Cambia si cambia algo de lo que lleva su /api/library: la biblioteca, su idioma o sus datos */
  cacheKey(userName) {
    return `${this.gen}|${this.langOf(userName)}|${this.user(userName).ver}|${this.rulesVer}|${this.annVer}|${this.socialVer}|${this.entryVer}`;
  }

  /** Títulos de la biblioteca con su ficha (para dar por conseguidas las peticiones) */
  withMeta() {
    return this.library.data.items.map(it => ({ type: it.type, meta: this.metadata.data[it.id]?.meta || null }));
  }

  /** Carpeta y ficha de cada serie: para dejar los episodios descargados junto a los demás */
  seriesFolders() {
    return this.library.data.items.filter(it => it.type === 'series')
      .map(it => ({ type: 'series', path: it.path, meta: { tmdbId: this.metadata.data[it.id]?.tmdbId || null } }));
  }

  /** Un título con su ficha completa, en el idioma del usuario (con el id de una versión, el título con todas) */
  item(id, userName) {
    id = this.mainId(id, userName);
    if (userName && !this.canSee(userName, id)) return null;
    const lang = this.langOf(userName);
    const of = x => {
      const it = this.library.data.items.find(i => i.id === x);
      return it ? this.withCustom({ ...it, meta: this.metaOf(x, lang), metaFailed: !!this.metadata.data[x]?.failed }) : null;
    };
    const files = this.grouping(userName).groups.get(id);
    return files ? this.withVersions(files[0], files, of) : of(id);
  }

  /**
   * Carátula elegida a mano: va en `poster` (también sin ficha de TMDB). Si es otra de TMDB, además sustituye a la
   * de la ficha, y así la ven también las apps que sólo miran meta.poster (Android, Discord); una imagen subida
   * (data:) sólo va en `poster`, para no copiarla en las listas.
   */
  withCustom(it) {
    const { poster, tags: own } = this.custom.data[it.id] || {};
    // las que se le pusieron cuando aún no estaba (en una colección, por su ficha de TMDB)
    const t = this.metadata.data[it.id]?.tmdbId;
    const early = t ? this.custom.data[`${it.type}:${t}`]?.tags : null;
    let tags = early?.length ? [...new Set([...(own || []), ...early])] : own;
    const vose = this.isVose(it);
    if (vose && !tags?.includes(VOSE)) tags = [...(tags || []), VOSE];
    if (tags?.length) it = { ...it, tags, ...(vose && { autoTags: [VOSE] }) };
    if (!poster) return it;
    const meta = it.meta && /^https:/.test(poster) ? { ...it.meta, poster } : it.meta;
    return { ...it, meta, poster };
  }

  /**
   * Película sólo en versión original con subtítulos en español: ninguna pista de audio en español (y todas con su
   * idioma puesto: si falta alguno no se sabe) y algún subtítulo en español, del archivo o aparte
   */
  isVose(it) {
    const t = it.type === 'movie' && this.tracks.data[it.id];
    if (!t?.audio?.length || t.audio.some(l => !l || /^(und|unk|mis|zxx)$/.test(l))) return false;
    return !t.audio.some(isSpanish) && [...(t.subs || []), ...(t.ext || [])].some(isSpanish);
  }

  /**
   * Repasa en segundo plano, de una en una, las películas nuevas o cambiadas (tras cada escaneo y al arrancar).
   * Los subtítulos aparte de las que no tienen nada en español en el archivo se vuelven a mirar una vez al día:
   * buscarlos recorre la carpeta «Subtítulos» entera y es síncrono (cientos de películas bloqueaban el servidor
   * casi un minuto en cada arranque). Entre película y película se para un poco, para que siga atendiendo.
   */
  async indexTracks() {
    if (!this.probeTracks) return;
    if (this.indexingTracks) { this.indexTracksAgain = true; return; }
    this.indexingTracks = true;
    let changed = 0;
    try {
      const movies = this.library.data.items.filter(it => it.type === 'movie');
      const live = new Set(movies.map(it => it.id));
      for (const id of Object.keys(this.tracks.data)) if (!live.has(id)) { delete this.tracks.data[id]; this.tracks.save(); }
      for (const it of movies) {
        const key = `${it.path}:${it.size}`;
        const old = this.tracks.data[it.id];
        const fresh = old?.key === key;
        if (fresh && (old.audio.some(isSpanish) || old.subs.some(isSpanish) || Date.now() - (old.extAt || 0) < 864e5)) continue;
        const was = this.isVose(it);
        try {
          const t = await this.probeTracks(it, fresh ? old : null);
          this.tracks.data[it.id] = { key, ...t, extAt: Date.now() };
          this.tracks.save();
        } catch {}   // archivo que no se puede leer ahora: en el próximo repaso
        await new Promise(r => setTimeout(r, 150));
        if (this.isVose(it) !== was && ++changed % 50 === 0) this.emit('library');
      }
    } finally {
      this.indexingTracks = false;
      if (changed % 50) this.emit('library');
      if (this.indexTracksAgain) { this.indexTracksAgain = false; this.indexTracks(); }
    }
  }

  /** Guarda lo elegido a mano de un título (carátula, etiquetas); sin nada, se borra la entrada */
  setCustom(id, patch) {
    if (!this.library.data.items.some(i => i.id === id) && !TMDB_KEY.test(id)) throw new Error('Elemento no encontrado');
    this.saveCustom(id, { ...this.custom.data[id], ...patch });
    // la carátula y las etiquetas son del título: las que tuviera otra de sus versiones dejan de contar
    for (const f of this.grouping().groups.get(this.mainId(id)) || []) {
      if (f.id === id || !this.custom.data[f.id]) continue;
      this.saveCustom(f.id, { ...this.custom.data[f.id], ...Object.fromEntries(Object.keys(patch).map(k => [k, null])) });
    }
    this.custom.save();
    this.emit('library');
    return TMDB_KEY.test(id) ? { id, tags: this.custom.data[id]?.tags || [] } : this.item(id);
  }

  saveCustom(id, c) {
    c = Object.fromEntries(Object.entries(c).filter(([k, v]) => k !== 'at' && v != null && !(Array.isArray(v) && !v.length)));
    if (Object.keys(c).length) this.custom.data[id] = { ...c, at: Date.now() };
    else delete this.custom.data[id];
  }

  /** Etiquetas puestas por un administrador («VOSE», «4K», «IMAX»…): se ven en la carátula y en la ficha */
  setTags(id, tags) {
    const seen = new Set();
    let list = (Array.isArray(tags) ? tags : []).map(t => String(t).replace(/\s+/g, ' ').trim().slice(0, 20)).filter(t => {
      const k = t.toLowerCase();
      if (!t || seen.has(k)) return false;
      seen.add(k);
      return true;
    }).slice(0, 8);
    if (TMDB_KEY.test(id)) return this.setCustom(id, { tags: list });
    const lib = this.library.data.items.find(i => i.id === id);
    // la automática no se guarda como puesta a mano (si un día tiene doblaje, se quita sola)
    if (lib && this.isVose(lib)) list = list.filter(t => t.toUpperCase() !== VOSE);
    // ya en la biblioteca: las de antes de tenerlo pasan a ser suyas (y se pueden quitar)
    const t = this.metadata.data[id]?.tmdbId, it = this.library.data.items.find(i => i.id === id);
    const early = t && it ? `${it.type}:${t}` : null;
    if (early && this.custom.data[early]) { delete this.custom.data[early].tags; if (!this.custom.data[early].poster) delete this.custom.data[early]; }
    return this.setCustom(id, { tags: list });
  }

  /** Carátulas de TMDB para elegir, con la que se usa ahora */
  async posters(id) {
    const it = this.item(id);
    if (!it) throw new Error('Elemento no encontrado');
    id = it.id;
    const tmdbId = this.metadata.data[id]?.meta?.tmdbId;
    const list = tmdbId ? await this.requireTmdb().posters(it.type, tmdbId) : [];
    return { posters: list, current: it.poster || it.meta?.poster || null, custom: !!it.poster, tmdb: this.metadata.data[id]?.meta?.poster || null };
  }

  /** Cambia la carátula: una de TMDB, una imagen subida (data:image/…, ya reducida) o null para volver a la de la ficha */
  setPoster(id, poster) {
    if (poster) {
      const tmdb = /^https:\/\/image\.tmdb\.org\/t\/p\/\w+\/[\w-]+\.(jpg|jpeg|png|webp)$/i.test(poster);
      const upload = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(poster);
      if (!tmdb && !upload) throw new Error('Imagen no válida');
      if (upload && poster.length > 400 * 1024) throw new Error('La imagen es demasiado grande');
    }
    return this.setCustom(id, { poster: poster || null });
  }

  /** Archivo de vídeo por su id (el de la película o el del episodio); nunca por ruta */
  file(id) {
    return this.index.get(id) || null;
  }

  reindex() {
    this.index.clear();
    for (const it of this.library.data.items) {
      if (it.type === 'movie') this.index.set(it.id, { path: it.path, item: it });
      else for (const e of it.episodes) this.index.set(e.id, { path: e.path, item: it, episode: e });
    }
  }

  // ---------- escaneo ----------
  scan() {
    if (this.scanning) { this.rescan = true; return this.scanning; }
    this.scanning = this.doScan().catch(e => console.error('Escaneo:', e)).finally(() => {
      this.scanning = null;
      if (this.rescan) { this.rescan = false; this.scan(); }
    });
    return this.scanning;
  }

  async doScan() {
    const prevItems = this.library.data.items || [];
    const hadLibrary = prevItems.length > 0;
    const known = new Set();
    for (const it of prevItems) {
      if (it.type === 'movie') known.add(it.path);
      else for (const e of it.episodes) known.add(e.path);
    }
    const prevIds = new Set(prevItems.map(i => i.id));
    const roots = this.roots();
    const isUnder = (p, root) => { const rel = path.relative(root, p); return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel); };
    const prep = this.prepare ? await Promise.resolve(this.prepare(roots)).catch(e => ({ ok: false, error: e.message })) : null;

    const r = roots.length
      ? scanLibraries(roots, { singleFileFolderAsMovie: this.settings.data.singleFileFolderAsMovie, layouts: this.settings.data.libraryLayouts || {} })
      : { ok: false, items: [], failed: [{ root: '', error: 'No hay ninguna carpeta de biblioteca configurada' }] };
    if (r.ok && r.failed.length) {
      const ids = new Set(r.items.map(i => i.id));
      for (const it of prevItems) if (!ids.has(it.id) && r.failed.some(f => isUnder(it.path, f.root))) r.items.push(it);
      r.items.sort((a, b) => a.title.localeCompare(b.title, 'es', { numeric: true }));
    }
    r.error = r.failed.map(f => f.error).join(' · ') || null;
    if (prep && !prep.ok) r.error = 'NAS: ' + prep.error + (r.error ? ' · ' + r.error : '');
    // alguna carpeta no se ha podido leer (quizá se cerró la sesión en el NAS): la app la vuelve a abrir la próxima vez
    else if (r.failed.length) this.emit('scan:failed', r.failed);

    let pending = false;
    const items = [];
    for (const it of r.items) {
      if (it.type === 'movie') {
        if (known.has(it.path) || isStable(it.path)) items.push(it); else pending = true;
      } else {
        const eps = it.episodes.filter(e => known.has(e.path) || isStable(e.path));
        if (eps.length < it.episodes.length) pending = true;
        if (eps.length) items.push({ ...it, episodes: eps, seasons: [...new Set(eps.map(e => e.season))].sort((a, b) => a - b) });
      }
    }
    if (pending) this.watcher.schedule(8000);

    const added = [];
    if (hadLibrary && r.ok) {
      for (const it of items) {
        if (it.type === 'movie') { if (!known.has(it.path)) added.push({ it, eps: null, newShow: false }); }
        else {
          const eps = it.episodes.filter(e => !known.has(e.path));
          if (eps.length) added.push({ it, eps, newShow: !prevIds.has(it.id) });
        }
      }
    }

    if (!r.ok && hadLibrary) this.library.data = { ...this.library.data, error: r.error };
    else this.library.data = { items, scannedAt: Date.now(), error: r.error };
    this.reindex();
    this.emit('library');
    if (added.length) this.announceNew(added);
    this.fetchMissingMetadata();
    this.indexTracks();
  }

  async announceNew(added) {
    const api = this.tmdb();
    if (api.enabled) {
      for (const a of added) if (this.needsFetch(a.it, this.settings.data.metaLang)) await this.fetchItem(api, a.it).catch(() => {});
    }
    const news = new Set(added.map(a => a.it.id));
    this.emit('new', added.map(({ it, eps, newShow }) => {
      const m = this.metadata.data[it.id]?.meta;
      let sub = it.type === 'movie' ? (this.library.data.items.some(o => o.id !== it.id && !news.has(o.id) && this.groupKey(o) === this.groupKey(it)) ? 'Nueva versión' : 'Película') : 'Serie nueva';
      if (it.type === 'series' && !newShow) {
        sub = eps.length === 1 ? `Nuevo episodio · T${eps[0].season}:E${eps[0].episode}` : `${eps.length} episodios nuevos`;
      }
      return { id: it.id, title: m?.title || it.title, sub, poster: m?.poster ? m.poster.replace('/w500/', '/w185/') : null };
    }));
  }

  // ---------- metadatos ----------
  needsFetch(it, lang) {
    const m = this.metadata.data[it.id];
    if (!m) return true;
    if (!m.manual && m.matcher !== MATCHER_VERSION) return true;
    if (m.lang !== lang && !m.failed) return true;
    if (it.type === 'movie' && !m.failed && m.meta && !Array.isArray(m.meta.directors)) return true;
    // fichas de antes de los guionistas
    if (it.type === 'movie' && !m.failed && m.meta && !Array.isArray(m.meta.writers)) return true;
    // fichas de antes de las sagas y las recomendaciones
    if (!m.failed && m.meta && !Array.isArray(m.meta.recs)) return true;
    if (m.failed) return Date.now() - (m.at || 0) > 1000 * 60 * 60 * 24 * 3;
    if (it.type === 'series') {
      const have = Object.keys(m.meta?.seasons || {}).map(Number);
      // temporada nueva en disco (p. ej. se está copiando la serie): se pide ya; si TMDB no la tiene, se reintenta a las 6 h
      const missing = it.seasons.filter(s => !have.includes(s));
      if (missing.some(s => !(m.asked || []).includes(s))) return true;
      if (missing.length && Date.now() - (m.at || 0) > 1000 * 60 * 60 * 6) return true;
    }
    return false;
  }

  async fetchItem(api, it, forcedId) {
    const lang = this.settings.data.metaLang;
    try {
      const prev = this.metadata.data[it.id];
      let id = forcedId || (prev?.manual || prev?.matcher === MATCHER_VERSION ? prev?.tmdbId : null);
      if (!id) id = await api.findBest(it.type, it.title, it.year);
      // «Qué bello es vivir en color»: sin la versión, si con ella no sale nada
      const plain = it.type === 'movie' ? stripEdition(it.title) : '';
      if (!id && plain && plain !== norm(it.title)) id = await api.findBest(it.type, plain, it.year);
      if (!id) {
        this.metadata.data[it.id] = { failed: true, at: Date.now(), lang, matcher: MATCHER_VERSION };
      } else if (!forcedId && id === prev?.tmdbId && prev.meta && prev.lang === lang && prev.matcher !== MATCHER_VERSION
        && (it.type === 'movie' || it.seasons.every(s => prev.meta.seasons?.[s]))) {
        // el emparejador nuevo da la misma película: vale la ficha que había
        prev.matcher = MATCHER_VERSION;
      } else {
        const meta = it.type === 'movie' ? await api.movie(id) : keepSeasons(await api.tv(id, it.seasons), prev?.lang === lang ? prev.meta : null, it.seasons);
        this.metadata.data[it.id] = { tmdbId: id, meta, at: Date.now(), lang, matcher: MATCHER_VERSION, manual: !!forcedId || !!prev?.manual, asked: it.type === 'series' ? it.seasons : undefined };
        for (const l of this.extraLangs()) await this.fetchLang(it, l);
      }
    } catch (e) {
      if (/no válida/.test(e.message)) throw e;
      console.warn('Metadatos:', it.title, e.message);
    }
    this.metadata.save();
  }

  /** ¿Falta la ficha de un título en otro idioma (o es de antes que la principal)? */
  needsLangFetch(it, lang) {
    const m = this.metadata.data[it.id];
    if (!m || m.failed || !m.tmdbId || !m.meta) return false;
    const x = this.langStore(lang).data[it.id];
    if (!x || x.tmdbId !== m.tmdbId || x.at < m.at) return true;
    return it.type === 'series' && Object.keys(m.meta.seasons || {}).some(n => !x.meta?.seasons?.[n]);
  }

  /** La ficha de un título en otro idioma, de la misma película o serie que la principal */
  async fetchLang(it, lang) {
    const m = this.metadata.data[it.id];
    if (!m?.tmdbId) return;
    try {
      const api = this.tmdb(lang);
      const seasons = Object.keys(m.meta?.seasons || {}).map(Number);
      const st = this.langStore(lang);
      const meta = it.type === 'movie' ? await api.movie(m.tmdbId) : keepSeasons(await api.tv(m.tmdbId, seasons.length ? seasons : it.seasons), st.data[it.id]?.meta, seasons);
      st.data[it.id] = { tmdbId: m.tmdbId, meta, at: Date.now() };
      st.save();
    } catch (e) {
      if (/no válida/.test(e.message)) throw e;
      console.warn(`Metadatos (${lang}):`, it.title, e.message);
    }
  }

  /** Las series sin terminar se vuelven a pedir a TMDB de vez en cuando: las fechas de los próximos episodios cambian */
  async refreshAiring() {
    const api = this.tmdb();
    if (!api.enabled || this.fetching || this.airing) return 0;
    this.airing = true;
    let n = 0;
    try {
      for (const it of this.library.data.items.filter(i => i.type === 'series' && airingDue(this.metadata.data[i.id]))) {
        if (this.fetching) break;   // se están pidiendo fichas: lo que falte, la próxima vez
        const before = this.metadata.data[it.id];
        await this.fetchItem(api, it);
        if (this.metadata.data[it.id] !== before) n++;
      }
    } catch (e) {
      console.warn('Series en emisión:', e.message);
    } finally {
      this.airing = false;
      if (n) this.emit('library');
    }
    return n;
  }

  async fetchMissingMetadata(force = false) {
    const api = this.tmdb();
    if (!api.enabled) return;
    if (this.fetching) { this.fetchAgain = true; return; }
    this.fetching = true;
    try {
      const lang = this.settings.data.metaLang;
      const todo = this.library.data.items.filter(it => force || this.needsFetch(it, lang)).map(it => ({ it }));
      let done = 0;
      this.emit('meta:progress', { done, total: todo.length });
      const queue = [...todo];
      // cuando se acaban, lo que falte en los otros idiomas (de lo que acaba de pedir ya los trae fetchItem)
      let langsQueued = false;
      const worker = async () => {
        for (;;) {
          if (!queue.length && !langsQueued) {
            langsQueued = true;
            const more = this.extraLangs().flatMap(l => this.library.data.items.filter(it => this.needsLangFetch(it, l)).map(it => ({ it, l })));
            todo.push(...more);
            queue.push(...more);
          }
          if (!queue.length) break;
          const { it, l } = queue.shift();
          if (l) await this.fetchLang(it, l); else await this.fetchItem(api, it);
          done++;
          this.emit('meta:progress', { done, total: todo.length, title: it.title });
          if (done % 25 === 0) this.emit('library');
        }
      };
      await Promise.all([worker(), worker(), worker(), worker()]);
    } catch (e) {
      this.emit('toast', { type: 'error', text: e.message });
    } finally {
      this.fetching = false;
      this.emit('meta:progress', null);
      this.emit('library');
      if (this.fetchAgain) { this.fetchAgain = false; this.fetchMissingMetadata(); }
    }
  }

  async person(id, userName) {
    const lang = this.langOf(userName);
    // en el idioma principal con su id, como siempre; en los otros, aparte
    const key = lang === this.settings.data.metaLang ? id : `${id}:${lang}`;
    const c = this.people.data[key];
    if (c && Date.now() - c.at < 1000 * 60 * 60 * 24 * 30 && c.lang === lang && Array.isArray(c.data?.films) && c.data.films.every(f => 'popularity' in f && 'runtime' in f) && Array.isArray(c.data.acted) && Array.isArray(c.data.written)) return c.data;
    const api = this.tmdb(lang);
    if (!api.enabled) return null;
    try {
      const data = await api.person(id);
      this.people.data[key] = { data, at: Date.now(), lang };
      this.people.save();
      return data;
    } catch { return c?.data || null; }
  }

  /**
   * Las fotos de unas personas, las mismas que en su página: { nombre: { id, photo } }. list: [{ name, id }]; sin id, el
   * que lleve en el reparto de algún título. Las que fallen no salen
   */
  async faces(list, userName) {
    const api = this.tmdb(this.langOf(userName)), out = {};
    if (!api.enabled || !Array.isArray(list)) return out;
    this.faceCache ||= new Map();
    const want = list.filter(x => typeof x?.name === 'string' && x.name).slice(0, 12);
    let ids = null;
    const idOf = name => {
      if (!ids) { ids = new Map(); for (const it of this.itemsFor(userName, false)) for (const c of it.meta?.cast || []) if (c.id && !ids.has(c.name)) ids.set(c.name, c.id); }
      return ids.get(name) || null;
    };
    await Promise.all(want.map(async ({ name, id }) => {
      try {
        id = Math.floor(+id) || idOf(name) || await this.findPerson(name, userName);
        if (!id) return;
        const page = this.people.data[id] || Object.entries(this.people.data).find(([k]) => k.startsWith(id + ':'))?.[1];
        let c = this.faceCache.get(id);
        if (!page?.data && !(c && Date.now() - c.at < 864e5)) this.faceCache.set(id, c = { photo: await api.personPhoto(id), at: Date.now() });
        out[name] = { id, photo: (page?.data ? page.data.photo : c.photo) || null };
      } catch {}
    }));
    return out;
  }

  /** Una gala de premios (src/main/galas.js): la del año pedido o, sin él, la última que tenga algo */
  async gala(award, year) {
    if (!GALAS[award] || (year && !/^\d{4}(-2)?$/.test(year))) throw Object.assign(new Error('Gala no válida'), { status: 400 });
    const d = await this.galas.view(award, year || null);
    if (!d) throw Object.assign(new Error('No se han podido pedir los datos de esta gala. Prueba dentro de un minuto.'), { status: 502 });
    return d;
  }

  /** Los premios de un título o de una persona (src/main/awards.js), estén o no en la biblioteca */
  awardsOf(type, id, year) {
    id = Math.floor(+id);
    if (!(id > 0) || !['movie', 'series', 'person'].includes(type)) throw Object.assign(new Error('Título no válido'), { status: 400 });
    return this.awards.get(type, id, Math.floor(+year) || null);
  }

  /** Los de toda la biblioteca, para que salgan al momento */
  warmAwards() {
    return this.awards.warm(this.library.data.items.map(i => ({ type: i.type, id: this.metadata.data[i.id]?.meta?.tmdbId, year: +String(this.metadata.data[i.id]?.meta?.year || i.year || 0).slice(0, 4) || null })).filter(x => x.id));
  }

  /** El id de TMDB de un actor por su nombre (los repartos guardados antes no lo llevan) */
  async findPerson(name, userName, role) {
    this.personIds ||= new Map();
    const dept = role === 'director' ? 'Directing' : 'Acting';
    const k = String(name || '').trim().toLowerCase() + '|' + dept;
    if (k.startsWith('|')) return null;
    if (!this.personIds.has(k)) this.personIds.set(k, await this.requireTmdb(this.langOf(userName)).findPerson(name, dept));
    return this.personIds.get(k);
  }

  /** Ficha de TMDB de un título que no está en la biblioteca (película o serie, sin temporadas) */
  /** Calendario de estrenos de un mes («2026-11») de películas o series (ver calendar.js) */
  calendar(kind, month, userName) {
    this.cal ||= new Calendar(lang => this.requireTmdb(lang));
    return this.cal.month(kind === 'series' ? 'series' : 'movies', month, this.langOf(userName));
  }

  /** Para anunciar que llegará: título, carátula y fecha del estreno digital (calendar.js upcoming) */
  upcomingInfo(type, tmdb, { user = null, lang = null, fresh = false } = {}) {
    this.cal ||= new Calendar(l => this.requireTmdb(l));
    return this.cal.upcoming(this.requireTmdb(lang || (user ? this.langOf(user) : undefined)), type, Math.floor(+tmdb), { fresh });
  }

  /** Idiomas de las fichas en uso: el principal y los demás que se descargan (el que elige cada usuario se añade ahí) */
  usedLangs() {
    return [...new Set([this.settings.data.metaLang, ...this.extraLangs()].filter(Boolean))];
  }

  /** Título y carátulas de una película en cada idioma en uso: { idioma: { title, poster, backdrop } } */
  async upcomingLooks(type, tmdb, { fresh = false } = {}) {
    const out = {};
    for (const lang of this.usedLangs()) {
      const i = await this.upcomingInfo(type, tmdb, { lang, fresh }).catch(() => null);
      if (i?.title) out[lang] = { title: i.title, poster: i.poster || null, backdrop: i.backdrop || null };
    }
    return out;
  }

  /** Una anunciada en el idioma de fichas de ese usuario (o, si aún no está en ese, la principal) */
  upLook(a, userName) {
    const l = a.i18n?.[this.langOf(userName)];
    return { title: l?.title || a.title, poster: l?.poster || a.poster || null, backdrop: l?.backdrop || a.backdrop || null };
  }

  /** Películas o series de un año que valen la pena (TMDB), para recomendar las que no tienes (ver discover.js) */
  discoverYear(kind, year, userName) {
    this.disc ||= new Discover(lang => this.requireTmdb(lang));
    return this.disc.year(kind, year, this.langOf(userName));
  }

  async title(type, id, userName) {
    this.titleCache ||= new Map();
    const lang = this.langOf(userName);
    const k = `${type}:${id}:${lang}`;
    const c = this.titleCache.get(k);
    if (c && Date.now() - c.at < 1000 * 60 * 60 * 12) return c.data;
    const api = this.requireTmdb(lang);
    const data = type === 'series' ? await api.tv(id) : await api.movie(id);
    if (this.titleCache.size > 500) this.titleCache.clear();
    this.titleCache.set(k, { data, at: Date.now() });
    return data;
  }

  search({ type, query, year }, userName) {
    return this.requireTmdb(this.langOf(userName)).search(type, query, year);
  }

  /**
   * Ficha ya sabida de una película (su archivo) o una serie (su carpeta) que va a aparecer en el próximo escaneo,
   * como si se hubiera corregido a mano: lo que descarga aMule no se empareja por el nombre. No toca una que ya tenga.
   * version: el nombre elegido para esa versión de la película
   */
  pinMatch(type, p, tmdbId, version = '') {
    const id = hashId((type === 'movie' ? 'movie:' : 'series:') + p);
    if (type === 'movie' && version) { this.saveCustom(id, { ...this.custom.data[id], label: version }); this.custom.save(); }
    if (this.metadata.data[id]?.tmdbId) return;
    this.metadata.data[id] = { tmdbId, manual: true, at: 0 };
    this.metadata.save();
  }

  async identify({ itemId, tmdbId }, userName) {
    const it = this.library.data.items.find(i => i.id === itemId);
    if (!it) throw new Error('Elemento no encontrado');
    await this.fetchItem(this.tmdb(), it, tmdbId);
    this.emit('library');
    return this.item(itemId, userName);
  }

  requireTmdb(lang) {
    const api = this.tmdb(lang);
    if (!api.enabled) throw new Error('Falta la API key de TMDB en Ajustes');
    return api;
  }

  // ---------- estado del usuario ----------
  /** Progreso que envía el reproductor web (ruta del archivo como clave, igual que en la app de escritorio) */
  reportProgress(userName, id, pos, dur, { client = '' } = {}) {
    const f = this.file(id);
    if (!f || !(dur > 0)) return null;
    const u = this.user(userName);
    const prev = u.data.progress[f.path] || {};
    const watched = pos / dur >= 0.92 || (dur - pos < 120 && dur > 600);
    u.data.progress[f.path] = { pos: watched ? 0 : pos, dur, watched: watched || (prev.watched && pos < 30), at: Date.now() };
    const snap = this.historySnap(f, dur);
    this.history.progress(userName, snap, pos, { client });
    if (watched && !prev.watched) {
      this.history.finish(userName, snap, 'play');
      this.dropFromWatchlist(userName, [f]);
    }
    u.save();
    return this.progressView(userName);
  }

  /**
   * Lo que se guarda en el historial de cada vídeo: su ficha tal como está ahora (en el idioma principal), para que el
   * Wrapped no dependa de que el archivo siga ahí. f: entrada del índice ({ path, item, episode? })
   */
  historySnap(f, dur = 0) {
    const it = f.item, m = this.metaOf(it.id) || {}, e = f.episode;
    const tmdb = this.metadata.data[it.id]?.tmdbId || m.tmdbId || null;
    const em = e && m.seasons?.[e.season]?.episodes?.[e.episode];
    const people = a => (a || []).slice(0, 6).map(p => ({ id: p.id || null, name: p.name, photo: p.photo || null }));
    const runtime = (e ? em?.runtime || m.runtime : m.runtime) || (dur > 0 ? Math.round(dur / 60) : null);
    return {
      file: f.path,
      item: it.id,
      key: tmdb ? `${it.type}:${tmdb}` : 'id:' + it.id,
      type: it.type,
      title: m.title || it.title,
      year: m.year || it.year || null,
      poster: this.custom.data[it.id]?.poster?.startsWith('https:') ? this.custom.data[it.id].poster : m.poster || null,
      backdrop: m.backdrop || null,
      genres: m.genres || [],
      ...(it.type === 'movie' ? { directors: people(m.directors) } : { creators: m.creators || '' }),
      cast: people(m.cast),
      runtime,
      ...(e && { season: e.season, episode: e.episode, epTitle: em?.name || null })
    };
  }

  /**
   * Marcar como visto o no visto. keepWatchlist: no tocar la Watchlist (lo marcado automáticamente con lo visto en
   * Letterboxd, que no es haberla visto ahora en CineLocal)
   */
  /**
   * Quitar un título de «Continuar viendo» (undo: volver a ponerlo). Se guarda cuándo se quitó: vuelve a salir solo
   * en cuanto se ve algo suyo después (lo calculan las apps comparando con el progreso)
   */
  hideContinue(userName, { itemId, undo } = {}) {
    const known = new Set(this.library.data.items.map(i => i.id));
    if (typeof itemId !== 'string' || !known.has(itemId)) throw new Error('Elemento no encontrado');
    const u = this.user(userName);
    const h = { ...(u.data.contHidden || {}) };
    if (undo) delete h[itemId]; else h[itemId] = Date.now();
    // de paso, fuera los de títulos que ya no están en la biblioteca
    u.data.contHidden = Object.fromEntries(Object.entries(h).filter(([id]) => known.has(id)));
    u.save();
    return u.data.contHidden;
  }

  /** Ocultar títulos de sus vistas generales, sólo para ese usuario (undo: volver a enseñarlos). Por su clave de lista */
  hideTitles(userName, { keys, undo } = {}) {
    const list = Array.isArray(keys) ? keys.filter(k => typeof k === 'string' && (TMDB_KEY.test(k) || /^id:[a-f0-9]{6,40}$/.test(k))).slice(0, 50) : [];
    if (!list.length) throw new Error('Elemento no encontrado');
    const u = this.user(userName);
    const h = { ...(u.data.hidden || {}) };
    for (const k of list) if (undo) delete h[k]; else h[k] = Date.now();
    u.data.hidden = h;
    u.save();
    return h;
  }

  /** Poner o quitar la nota de un título (rating: null la quita) y, de paso, la escala que usa por defecto */
  rate(userName, { key, rating, scale, info } = {}) {
    const u = this.user(userName);
    if (key !== undefined) u.data.ratings = setRating(u.data.ratings, key, rating ?? null, Date.now(), info);
    if (scale !== undefined) { if (!SCALES.includes(scale)) throw new Error('Escala no válida'); u.data.ratingScale = scale; }
    u.save();
    return { ratings: u.data.ratings || {}, ratingScale: u.data.ratingScale || 'stars' };
  }

  markProgress(userName, { paths, watched, source }, { keepWatchlist = false } = {}) {
    const u = this.user(userName);
    const byPath = new Map([...this.index.values()].map(f => [f.path, f]));
    const newlyWatched = [];
    const known = (paths || []).filter(p => byPath.has(p));
    // «no vista» es de la película entera: todas sus versiones
    if (!watched) {
      const g = this.grouping(userName);
      for (const p of [...known]) for (const f of g.groups.get(g.mainOf.get(byPath.get(p).item.id)) || []) if (!known.includes(f.path)) known.push(f.path);
    }
    for (const p of known) {
      const f = byPath.get(p);
      const was = u.data.progress[p];
      if (watched && !was?.watched) {
        newlyWatched.push(f);
        // al historial: lo de Letterboxd no es haberlo visto ahora; el «visto» que manda la app al llegar a los créditos
        // de lo que se estaba viendo (o, desde Android 0.17.2, con source: 'player') es haberlo visto entero
        const how = keepWatchlist || source === 'letterboxd' ? 'letterboxd'
          : source === 'player' || this.history.playing(userName, p) ? 'play' : 'manual';
        this.history.finish(userName, this.historySnap(f, was?.dur), how, how === 'manual' ? { batch: known.length } : {});
      }
      if (!watched && was?.watched) this.history.unmark(userName, p);
      if (watched) u.data.progress[p] = { pos: 0, dur: was?.dur || 0, watched: true, at: Date.now() };
      else delete u.data.progress[p];
    }
    if (!keepWatchlist) this.dropFromWatchlist(userName, newlyWatched);
    u.save();
    return this.progressView(userName);
  }

  /**
   * Las películas recién vistas salen de la Watchlist (lo que se quería ver ya se ha visto). Sólo películas: ver un
   * episodio no es haber visto la serie. files: entradas del índice ({ item, episode? }). Avisa con «watchlist»
   */
  dropFromWatchlist(userName, files) {
    const keys = new Set();
    for (const f of files) {
      if (f.item?.type !== 'movie' || f.episode) continue;
      const tmdb = this.metadata.data[f.item.id]?.meta?.tmdbId;
      if (tmdb) keys.add(`movie:${tmdb}`);
      keys.add('id:' + f.item.id);
    }
    if (!keys.size) return;
    const u = this.user(userName);
    const wl = (u.data.lists || []).find(l => l.id === WATCHLIST);
    if (!wl?.items.some(e => keys.has(e.key))) return;
    u.data.lists = u.data.lists.map(l => l.id === WATCHLIST ? { ...l, items: l.items.filter(e => !keys.has(e.key)) } : l);
    u.save();
    this.emit('watchlist', String(userName).toLowerCase());
  }

  /** Listas propias del usuario (src/main/lists.js): create · rename · delete · toggle */
  listOp(userName, q) {
    const u = this.user(userName);
    const shared = u.data.lists.find(l => l.id === q.id)?.share;
    const before = u.data.lists;
    u.data.lists = applyListOp(u.data.lists, q);
    u.save();
    this.dropListImages(before, u.data.lists);
    // una lista compartida que cambia (o se borra): a los demás se les pone al día
    if (shared?.to?.length) { this.socialVer++; this.emit('social', shared.to); }
    return this.localLists(userName, u.data.lists);
  }

  /** Las imágenes subidas para listas que ya no usa ninguna (al cambiarlas, al volver a «Automática» o al borrar la lista) */
  dropListImages(before, after) {
    const used = new Set(after.flatMap(l => [l.poster, l.backdrop]));
    for (const l of before) for (const u of [l.poster, l.backdrop]) if (u && !used.has(u)) this.removeCollectionImage(u);
  }

  /** Imagen subida para una lista propia (ya encuadrada en la app): portada o fondo; con las de las colecciones */
  setListImage(userName, id, kind, buf, ext) {
    const u = this.user(userName);
    const l = u.data.lists.find(x => x.id === id);
    if (!l) throw new Error('Esa lista ya no existe');
    if (!['poster', 'backdrop'].includes(kind)) throw new Error('Imagen no válida');
    const dir = path.join(this.dir, 'collection-images');
    fs.mkdirSync(dir, { recursive: true });
    const file = crypto.randomBytes(12).toString('hex') + '.' + ext;
    fs.writeFileSync(path.join(dir, file), buf);
    const old = l[kind];
    l[kind] = '/api/collection-image/' + file;
    u.save();
    if (old) this.removeCollectionImage(old);
    if (l.share?.to?.length) { this.socialVer++; this.emit('social', l.share.to); }
    return this.localLists(userName, u.data.lists);
  }

  // ---------- lo social: listas compartidas y recomendaciones (sólo con el permiso) ----------
  /** Si tiene lo social: los administradores siempre; los demás, si se lo ha dado uno */
  canSocial(userName) {
    if (!userName) return false;
    if (this.isAdmin(userName)) return true;
    const r = this.rules.data.users[String(userName).toLowerCase()];
    return !!r?.social && !r.blocked;
  }

  /** Lo social general (ver perfiles de otros y que vean el suyo): los administradores siempre; los demás, con el permiso */
  canProfiles(userName) {
    if (!userName) return false;
    if (this.isAdmin(userName)) return true;
    const r = this.rules.data.users[String(userName).toLowerCase()];
    return !!r?.profiles && !r.blocked;
  }

  /** Con quién puede compartir y a quién recomendar: los demás que también lo tienen */
  socialPeople(userName) {
    const me = String(userName).toLowerCase();
    return this.knownUsers().map(n => n.toLowerCase()).filter((n, i, a) => n !== me && a.indexOf(n) === i && this.canSocial(n)).sort((a, b) => a.localeCompare(b, 'es'));
  }

  /** Sólo los nombres de la lista que pueden recibirlo (se ignoran los demás sin decir nada) */
  socialTo(userName, to) {
    const ok = new Set(this.socialPeople(userName));
    return [...new Set((Array.isArray(to) ? to : []).map(n => String(n).toLowerCase().trim()))].filter(n => ok.has(n));
  }

  /** «movie:123» → id del título de la biblioteca (una vez por consulta; idOfTmdb recorre toda la biblioteca) */
  tmdbIds(userName) {
    const out = new Map();
    for (const it of this.library.data.items) { const t = this.metadata.data[it.id]?.tmdbId; if (t) out.set(`${it.type}:${t}`, this.mainId(it.id, userName)); }
    return out;
  }

  /** El id de la biblioteca de una entrada de lista (por su ficha de TMDB o, sin ella, el suyo), o null */
  entryId(e, ids = this.tmdbIds()) {
    return (e.tmdb ? ids.get(`${e.type}:${e.tmdb}`) : e.id) || null;
  }

  /** El título de la biblioteca de una entrada, si lo tiene y lo puede ver (si no, se enseña su ficha de TMDB) */
  socialItem(userName, e, ids) {
    const id = this.entryId(e, ids);
    return id && this.canSee(userName, id) ? id : null;
  }

  /** Lo que le han recomendado en los últimos 180 días, sin lo que ha quitado; lo más nuevo primero */
  recsFor(userName) {
    const me = String(userName).toLowerCase();
    const hidden = new Set(this.user(userName).data.prefs?.recHidden || []);
    const since = Date.now() - 180 * 864e5;
    const ids = this.tmdbIds(userName);
    // las de un título sin ficha de TMDB (un vídeo de la biblioteca) que no puede ver, fuera: sólo se sabría su nombre
    return this.social.data.recs.filter(r => r.at > since && r.to.includes(me) && !hidden.has(r.id))
      .map(r => ({ id: r.id, from: r.from, text: r.text, at: r.at, entry: r.entry, itemId: this.socialItem(userName, r.entry, ids) }))
      .filter(r => r.entry.tmdb || r.itemId)
      .map(r => r.itemId ? r : { ...r, entry: this.localEntry(userName, r.entry) });
  }

  /** Las listas que otros comparten con él (sin las que ha quitado), con sólo los títulos que puede ver */
  sharedWith(userName) {
    const me = String(userName).toLowerCase();
    const hidden = new Set(this.user(userName).data.prefs?.sharedHidden || []);
    const out = [];
    const ids = this.tmdbIds(userName);
    for (const owner of this.socialPeople(userName)) {
      for (const l of this.user(owner).data.lists || []) {
        if (!l.share?.to?.includes(me) || hidden.has(owner + '/' + l.id)) continue;
        const items = l.items.filter(e => { const id = this.entryId(e, ids); return !id || this.canSee(userName, id); });
        out.push({ owner, id: l.id, name: l.name, items, edit: !!l.share.edit, at: l.share.at?.[me] || 0,
          ...(l.description && { description: l.description }), ...(l.ranked && { ranked: true }),
          ...(l.poster && { poster: l.poster }), ...(l.backdrop && { backdrop: l.backdrop }) });
      }
    }
    return this.localLists(userName, out.sort((a, b) => b.at - a.at));
  }

  /**
   * link { id, on }: crea (o quita) el enlace público de una lista propia, de sólo lectura (ver publicList) ·
   * recommend { to, entry, text } · rec-hide { id } · share { id, to, edit } (to vacío: deja de compartirla) ·
   * shared-toggle { owner, id, entry } · shared-update { owner, id, items } (en una lista compartida que se puede editar:
   * un título o todos, desde el editor) · shared-leave { owner, id }
   */
  socialOp(userName, q = {}) {
    if (!this.canSocial(userName)) throw Object.assign(new Error('No disponible'), { status: 404 });
    const me = String(userName).toLowerCase();
    const u = this.user(userName);
    const prefs = u.data.prefs || (u.data.prefs = {});
    const done = (to = []) => { this.socialVer++; if (to.length) this.emit('social', to); return { ok: true }; };
    if (q.op === 'recommend') {
      const to = this.socialTo(userName, q.to);
      if (!to.length) throw new Error('Elige a quién se la recomiendas');
      const r = { id: 'r' + crypto.randomBytes(6).toString('hex'), from: me, to, entry: cleanEntry(q.entry), text: String(q.text || '').trim().slice(0, 300), at: Date.now() };
      // si ya se la había recomendado a alguno de ellos, la nueva sustituye a la de antes (no salen dos)
      const recs = this.social.data.recs;
      for (const old of recs) if (old.from === me && old.entry.key === r.entry.key) old.to = old.to.filter(n => !to.includes(n));
      this.social.data.recs = recs.filter(x => x.to.length);
      this.social.data.recs.unshift(r);
      this.social.data.recs.splice(2000);
      this.social.save();
      this.emit('recommend', r);
      return done(to);
    }
    if (q.op === 'rec-hide') {
      prefs.recHidden = [...new Set([...(prefs.recHidden || []), String(q.id)])].slice(-1000);
      u.save();
      return done();
    }
    if (q.op === 'share') {
      const l = u.data.lists.find(x => x.id === q.id);
      if (!l) throw new Error('Esa lista ya no existe');
      if (l.id === WATCHLIST) throw new Error('La Watchlist no se puede compartir');
      const to = this.socialTo(userName, q.to);
      const before = l.share?.to || [];
      if (!to.length) delete l.share;
      else {
        const at = Object.fromEntries(to.map(n => [n, l.share?.at?.[n] || Date.now()]));
        l.share = { to, edit: !!q.edit, at };
      }
      u.save();
      const fresh = to.filter(n => !before.includes(n));
      if (fresh.length) this.emit('share', { from: me, to: fresh, name: l.name });
      return done([...new Set([...before, ...to])]);
    }
    if (q.op === 'link') {
      const l = u.data.lists.find(x => x.id === q.id);
      if (!l) throw new Error('Esa lista ya no existe');
      if (l.id === WATCHLIST) throw new Error('La Watchlist no se puede compartir');
      // quitarlo lo anula: si se vuelve a crear, es otro
      if (!q.on) delete l.link; else if (!l.link) l.link = crypto.randomBytes(16).toString('base64url');
      u.save();
      return { ...done(), link: l.link || null };
    }
    if (q.op === 'shared-toggle' || q.op === 'shared-update' || q.op === 'shared-leave') {
      const owner = String(q.owner || '').toLowerCase();
      const ou = this.socialPeople(userName).includes(owner) ? this.user(owner) : null;
      const l = ou?.data.lists.find(x => x.id === q.id);
      if (!l?.share?.to?.includes(me)) throw new Error('Esa lista ya no está compartida contigo');
      if (q.op === 'shared-leave') {
        prefs.sharedHidden = [...new Set([...(prefs.sharedHidden || []), owner + '/' + l.id])];
        u.save();
        return done();
      }
      if (!l.share.edit) throw new Error('Esa lista sólo se puede ver');
      if (q.op === 'shared-update') {
        // lo que él no ve sigue en la lista, en su sitio (no lo puede quitar sin saberlo)
        const ids = this.tmdbIds(userName);
        const hidden = l.items.filter(e => { const id = this.entryId(e, ids); return id && !this.canSee(userName, id); });
        const mine = cleanItems(Array.isArray(q.items) ? q.items : [], l.items).filter(e => !hidden.some(h => h.key === e.key));
        const items = [];
        let k = 0;
        l.items.forEach(e => { if (hidden.includes(e)) items.push(e); else if (k < mine.length) items.push(mine[k++]); });
        items.push(...mine.slice(k));
        ou.data.lists = applyListOp(ou.data.lists, { op: 'update', id: l.id, name: l.name, description: l.description, ranked: l.ranked,
          items: items.map(e => ({ ...e, note: e.note || '' })) });   // las notas ya van resueltas: la vacía es que la ha quitado
        ou.save();
        return done([owner, ...l.share.to.filter(n => n !== me)]);
      }
      // lo que hay en la lista y él no ve (carpetas privadas) no le sale: tampoco lo puede quitar sin saberlo
      const e = cleanEntry(q.entry), had = l.items.find(x => x.key === e.key);
      if (had) { const id = this.entryId(had, this.tmdbIds(userName)); if (id && !this.canSee(userName, id)) throw new Error('Ese título no lo puedes cambiar en esta lista'); }
      ou.data.lists = applyListOp(ou.data.lists, { op: 'toggle', id: l.id, entry: q.entry });
      ou.save();
      return done([owner, ...l.share.to.filter(n => n !== me)]);
    }
    throw new Error('Operación no válida');
  }

  /**
   * La lista de un enlace público, con lo justo para enseñarla ({ owner, list }), o null. Sólo mientras su dueño pueda
   * compartir: si se le quita el permiso o se le bloquea, sus enlaces dejan de valer
   */
  publicList(token) {
    if (!/^[\w-]{22}$/.test(token || '')) return null;
    for (const owner of new Set(this.knownUsers().map(n => n.toLowerCase()))) {
      if (!this.canSocial(owner)) continue;
      const l = (this.user(owner).data.lists || []).find(x => x.link === token);
      if (!l) continue;
      const [{ name, description, ranked, poster, backdrop, items }] = this.localLists(owner, [l]);
      return { owner, list: { name, description, ranked, poster, backdrop,
        items: items.map(({ tmdb, type, title, year, poster, backdrop, note }) => ({ tmdb, type, title, year, poster, backdrop, note })) } };
    }
    return null;
  }

  /** «Mi lista» de las apps de antes de la Watchlist: añade o quita el título de la Watchlist */
  toggleFavorite(userName, id) {
    const u = this.user(userName);
    const fresh = this.entryOf(id);
    // si ya está (por su ficha o, guardado antes de tenerla, por su id), se quita esa entrada
    const wl = u.data.lists.find(l => l.id === WATCHLIST);
    const entry = fresh && (wl?.items.find(x => x.key === fresh.key || x.key === 'id:' + id) || fresh);
    if (entry) {
      u.data.lists = applyListOp(u.data.lists, { op: 'toggle', id: WATCHLIST, entry });
      u.save();
    }
    return this.favoritesOf(u.data, userName);
  }

  setLastPlayed(userName, itemId, episodeId) {
    const u = this.user(userName);
    u.data.lastPlayed[itemId] = { episodeId: episodeId || null, at: Date.now() };
    u.save();
  }

  /**
   * Lista de reproducción como la de la app de escritorio, con ids en vez de rutas. versionId: qué versión de la
   * película; sin él, la que se dejó a medias y, si no, la de por defecto
   */
  playlist(userName, { itemId, episodeId, fromStart, versionId }) {
    const it = this.item(itemId, userName);
    if (!it) return null;
    itemId = it.id;
    const prog = this.user(userName).data.progress;
    const startOf = p => {
      const pr = prog[p];
      if (fromStart || !pr || pr.watched) return 0;
      return pr.pos > 10 && pr.dur - pr.pos > 30 ? pr.pos : 0;
    };
    const skip = (type, e) => it.meta?.tmdbId ? { type, tmdbId: it.meta.tmdbId, ...(e && { season: e.season, episode: e.episode }) } : null;
    if (it.type === 'movie') {
      const best = it.versions && groupProgress(it.versions, prog);
      const v = it.versions ? it.versions.find(x => x.id === versionId) || (best && !best.p.watched && best.p.pos > 30 && best.v) || it.versions[0] : it;
      return [{ id: v.id, itemId, title: (it.meta?.title || it.title) + (v.label ? ' · ' + v.label : ''), start: startOf(v.path), skip: skip('movie') }];
    }
    const eps = it.episodes;
    const idx = Math.max(0, eps.findIndex(e => e.id === episodeId));
    const list = { ...this.settings.data, ...this.prefs(userName) }.autoplayNext ? eps.slice(idx) : [eps[idx]];
    const series = it.meta?.title || it.title;
    return list.map((e, i) => {
      const em = it.meta?.seasons?.[e.season]?.episodes?.[e.episode];
      const name = em?.name && !GENERIC_EPISODE.test(em.name.trim()) ? ' · ' + em.name : '';
      return { id: e.id, itemId, episodeId: e.id, title: `${series} · T${e.season}:E${e.episode}${name}`, start: i === 0 ? startOf(e.path) : 0, skip: skip('tv', e) };
    });
  }
}

module.exports = { Library, DEFAULT_SETTINGS };
