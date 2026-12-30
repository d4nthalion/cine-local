// CineLocal Server: la interfaz de CineLocal como servicio web del NAS, alternativa a Video Station / DS Video.
// Se entra con los usuarios de DSM; cada usuario tiene su propio progreso y su lista.
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { Library } = require('./library');
const { Auth } = require('./auth');
const { Requests } = require('./requests');
const { LetterboxdUsers } = require('./letterboxd');
const { AccessLog, clientOf } = require('./accesslog');
const media = require('./media');
const { store } = require('./store');
const { TvLink } = require('./tvlink');
const { listPage, missingPage } = require('./listpage');
const { Wrapped } = require('./wrapped');
const { Profiles } = require('./profile');
const { Push } = require('./push');
const { Backups } = require('./backup');
const { IntroDB, flatten, withoutEnding } = require('../src/main/introdb');
const { SkipTimes } = require('./skip-times');
const { isMultiEpisode } = require('../src/main/scanner');
const { AmuleClient } = require('./amule/client');
const { AmuleService } = require('./amule/service');

const env = process.env;
const PORT = +env.PORT || 8095;
const HOST = env.HOST || '0.0.0.0';
const DATA = env.CINELOCAL_DATA || path.join(__dirname, 'data');
const list = v => String(v || '').split(',').map(s => s.trim()).filter(Boolean);
const TRUST_PROXY = env.TRUST_PROXY === '1';   // detrás del proxy inverso de DSM: la IP real va en X-Forwarded-For
const VERSION = require('../package.json').version;

const RENDERER = path.join(__dirname, '..', 'src', 'renderer');
const WEB = path.join(__dirname, 'web');

const library = new Library(DATA);
const auth = new Auth({
  dsmUrl: env.DSM_URL || 'http://127.0.0.1:5000',
  store: store(DATA, 'sessions.json', { sessions: {} }),
  allowed: list(env.CINELOCAL_USERS),
  admins: list(env.CINELOCAL_ADMINS),
  // grupos de DSM: «cinelocal-admin» y «cinelocal-user» deciden quién entra y qué puede hacer
  groupFile: env.CINELOCAL_GROUP_FILE || null,
  adminGroup: env.CINELOCAL_ADMIN_GROUP || 'cinelocal-admin',
  userGroup: env.CINELOCAL_USER_GROUP || 'cinelocal-user',
  // sólo para desarrollo: sin DSM, todo el mundo entra como este usuario
  devUser: env.CINELOCAL_AUTH === 'none' ? (env.CINELOCAL_DEV_USER || 'dev') : null,
  devRole: env.CINELOCAL_DEV_ROLE === 'user' ? 'user' : 'admin',
  blocked: u => library.isBlocked(u)
});
library.isAdmin = u => auth.isAdmin(u);
if (auth.devUser) console.warn(`¡Atención! CINELOCAL_AUTH=none: no se pide contraseña (usuario «${auth.devUser}»). Sólo para desarrollo.`);
const requests = new Requests(DATA);
// Wrapped: el resumen de lo visto por cada uno en la temporada (server/wrapped.js)
const wrapped = new Wrapped(DATA, library);
library.wrapped = wrapped;
// idiomas de las pistas de cada película para la etiqueta «VOSE» (Library.indexTracks); con «old» el archivo no ha
// cambiado y sólo se vuelven a mirar los subtítulos aparte
library.probeTracks = async (it, old) => {
  const t = old ? { audio: old.audio, subs: old.subs } : await media.trackLangs(it.path);
  const ext = media.externalSubs({ path: it.path, item: it }, rootOf(it.path)).map(x => String(x.lang || '').toLowerCase());
  return { ...t, ext };
};
setTimeout(() => library.indexTracks(), 30000);
const lbUsers = new LetterboxdUsers(DATA, library);
// perfil de cada uno: nombre, foto, fondo, favoritas, lo último visto y cifras (server/profile.js)
const profiles = new Profiles(DATA, library, lbUsers);
library.profiles = profiles;
const access = new AccessLog(DATA, { months: +env.CINELOCAL_LOG_MONTHS || 12 });
const backups = new Backups(DATA, { dirs: list(env.CINELOCAL_BACKUP_DIRS), version: VERSION });
const introDb = new IntroDB({ fetch: globalThis.fetch, store: store(DATA, 'introdb.json', { entries: {} }), userAgent: `CineLocal-Server/${VERSION}` });
const skipTimes = new SkipTimes(DATA);
// aMule en el NAS (otro contenedor): sólo con AMULE_URL y AMULE_PASSWORD; lo terminado se coloca en la biblioteca
const amule = new AmuleService({
  client: env.AMULE_URL && env.AMULE_PASSWORD ? new AmuleClient({ url: env.AMULE_URL, password: env.AMULE_PASSWORD }) : null,
  library,
  store: store(DATA, 'amule.json', { plans: {}, tracked: {}, pending: {}, placed: [] }),
  incoming: env.AMULE_INCOMING || '/media/@amule/incoming'
});


// teles vinculadas con un código desde la web: cada una recibe una sesión propia del usuario que escribió el código
const tvLink = new TvLink({ open: user => auth.open(user) });

// ---------- utilidades HTTP ----------
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: https://image.tmdb.org; style-src 'self' 'unsafe-inline'; script-src 'self'; media-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
};

function json(res, status, data) {
  const body = Buffer.from(JSON.stringify(data));
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  // la biblioteca con miles de títulos: comprimida ocupa unas 6 veces menos
  if (body.length > 16384 && /gzip/.test(res.req?.headers['accept-encoding'] || '')) {
    res.writeHead(status, { ...headers, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' });
    return res.end(zlib.gzipSync(body, { level: body.length > 1e6 ? 1 : 6 }));
  }
  res.writeHead(status, headers);
  res.end(body);
}

function readBody(req, limit = 256 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(httpError(413, 'Petición demasiado grande')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(httpError(400, 'JSON no válido')); }
    });
    req.on('error', reject);
  });
}

const httpError = (status, message) => Object.assign(new Error(message), { status });

function cookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i <= 0) continue;
    // una cookie mal codificada («%») no puede tirar el servidor: se ignora
    try { out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); } catch {}
  }
  return out;
}

/** Sesión del navegador (cookie) o de una app (Authorization: Bearer) */
function sessionToken(req) {
  const m = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization || '');
  return m ? m[1] : cookies(req).cl_session;
}

// Las cabeceras X-Forwarded-* sólo valen si vienen del proxy inverso de DSM, que está en el propio NAS: quien entra
// directamente al puerto (red local, VPN) podría inventárselas para saltarse el límite de intentos de inicio de sesión
const LOOPBACK = /^(127\.\d+\.\d+\.\d+|::1|::ffff:127\.\d+\.\d+\.\d+)$/;
const viaProxy = req => TRUST_PROXY && LOOPBACK.test(req.socket.remoteAddress || '');
const isHttps = req => req.socket.encrypted || (viaProxy(req) && req.headers['x-forwarded-proto'] === 'https');
// la última IP de la lista es la que ha añadido el proxy (las anteriores las puede poner el cliente)
const clientIp = req => (viaProxy(req) && String(req.headers['x-forwarded-for'] || '').split(',').pop().trim()) || req.socket.remoteAddress || '';

function sessionCookie(req, token, maxAge) {
  return `cl_session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${isHttps(req) ? '; Secure' : ''}`;
}

/** Archivo estático, sin salir nunca de su carpeta */
function sendStatic(res, dir, rel) {
  const file = path.resolve(dir, '.' + path.posix.normalize('/' + rel));
  if (!file.startsWith(path.resolve(dir) + path.sep)) { res.writeHead(404); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end(); }
    const type = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2' }[path.extname(file)] || 'application/octet-stream';
    const text = /^text\/|svg/.test(type);
    res.writeHead(200, { 'Content-Type': text ? type + '; charset=utf-8' : type, 'Cache-Control': 'no-cache' });
    res.end(buf);
  });
}

/** index.html de la app de escritorio, con el puente window.api y el reproductor web en vez de Electron */
function indexHtml() {
  return fs.readFileSync(path.join(RENDERER, 'index.html'), 'utf8')
    .replace(/<meta http-equiv="Content-Security-Policy"[\s\S]*?>/, '')
    // rutas absolutas: la misma página se sirve en /peliculas/…, /series/…, etc. (ver la navegación de app.js)
    .replace('<link rel="stylesheet" href="styles.css">', '<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/web/web.css"><link rel="icon" href="/web/icon.svg">')
    .replace('<script src="filename.js"></script>', '<script src="/filename.js"></script>')
    .replace('<script src="versions.js"></script>', '<script src="/versions.js"></script>')
    .replace('<link rel="stylesheet" href="wrapped.css">', '<link rel="stylesheet" href="/wrapped.css">')
    .replace('<script src="wrapped.js"></script>', '<script src="/wrapped.js"></script>')
    .replace('<link rel="stylesheet" href="profile.css">', '<link rel="stylesheet" href="/profile.css">')
    .replace('<script src="world.js"></script>', '<script src="/world.js"></script>')
    .replace('<script src="profile.js"></script>', '<script src="/profile.js"></script>')
    .replace('<link rel="stylesheet" href="ratings.css">', '<link rel="stylesheet" href="/ratings.css">')
    .replace('<script src="ratings.js"></script>', '<script src="/ratings.js"></script>')
    .replace('<script src="awards.js"></script>', '<script src="/awards.js"></script>')
    .replace('<link rel="stylesheet" href="galas.css">', '<link rel="stylesheet" href="/galas.css">')
    .replace('<script src="galas.js"></script>', '<script src="/galas.js"></script>')
    .replace('<script src="app.js"></script>', '<script src="/web/api.js"></script><script src="/web/player.js"></script><script src="/app.js"></script>');
}

// ---------- notificaciones push (Android) ----------
// lo que su app avisaría con la app cerrada (data/RequestNotifier.kt): sus peticiones resueltas, las nuevas de otros
// (administradores), lo que llega de su watchlist y los avisos de los administradores. La hora de lo más nuevo
const watchOf = user => lbUsers.snapshot(user).films.filter(f => f.watchlist && f.tmdbId).map(f => 'movie:' + f.tmdbId);
function pushDue(user) {
  if (!auth.role(user)) return 0;
  const reqs = requests.list(user, auth.isAdmin(user));
  const bell = library.notifications(user, requests.list(user, false), watchOf(user), { announcements: true }).items;
  return Math.max(0,
    ...reqs.filter(r => r.mine && r.status !== 'pending').map(r => r.resolvedAt || 0),
    ...reqs.filter(r => !r.mine && r.status === 'pending').map(r => r.at || 0),
    ...bell.filter(n => n.kind === 'watchlist' || n.kind === 'admin').map(n => n.at || 0));
}
const push = new Push(DATA, { due: pushDue });
if (push.enabled) console.log('Notificaciones push con Firebase: proyecto', push.android.projectId);

// ---------- eventos en vivo (Server-Sent Events) ----------
const clients = new Set();   // { res, user }
function broadcast(event, dataFor) {
  for (const c of clients) {
    const data = typeof dataFor === 'function' ? dataFor(c.user) : dataFor;
    c.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }
}
let libTimer = null;
library.on('library', () => {
  // varias actualizaciones seguidas (metadatos) se juntan en una
  clearTimeout(libTimer);
  libTimer = setTimeout(() => {
    // sólo el aviso: cada cliente vuelve a pedir la biblioteca (comprimida) en vez de recibirla entera por aquí
    broadcast('library:changed', {});
    requests.matchLibrary(library.withMeta());
    // lo anunciado como «Próximamente» que acaba de llegar: su aviso pasa a «Ya está»
    for (const a of library.matchUpcoming()) access.event('upcoming-arrived', { user: a.createdBy, title: a.title, detail: a.date ? 'Anunciada para el ' + a.date : null });
  }, 250);
});

// peticiones: cada uno recibe las suyas (los administradores, todas) y los avisos que le tocan
const requestsView = user => ({ items: requests.list(user, auth.isAdmin(user)), pending: auth.isAdmin(user) ? requests.pendingCount() : 0 });
const sendTo = (pick, event, dataFor) => {
  for (const c of clients) if (pick(c.user)) c.res.write(`event: ${event}\ndata: ${JSON.stringify(dataFor(c.user))}\n\n`);
};
requests.on('changed', () => broadcast('requests:updated', requestsView));
// push: al pedir algo, a los administradores; al resolverse, a quienes la pidieron
requests.on('created', () => push.wake(push.users().filter(u => auth.isAdmin(u))));
requests.on('resolved', r => push.wake(r.users.map(u => u.name)));
// títulos nuevos (lo de su watchlist) y avisos de los administradores: a quien tenga algo nuevo
library.on('new', () => push.wake());
library.on('announce', a => { if (a) push.wake(a.to?.length ? a.to : null); });
requests.on('created', ({ request, by }) => sendTo(
  u => auth.isAdmin(u) && u.toLowerCase() !== by.toLowerCase(), 'toast',
  () => ({ type: 'request', text: `${by} ha pedido «${request.title}»${request.year ? ` (${request.year})` : ''}`, action: 'requests' })
));
requests.on('resolved', r => {
  const names = new Set(r.users.map(u => u.name));
  const text = r.status === 'done' ? `Ya está en la biblioteca: «${r.title}», que pediste` : `Tu petición de «${r.title}» se ha rechazado${r.reply ? ': ' + r.reply : ''}`;
  // request: la app de escritorio lo sustituye por el suyo, que también avisa con la ventana cerrada (checkRequests)
  sendTo(u => names.has(u.toLowerCase()), 'toast', () => ({ type: r.status === 'done' ? 'ok' : 'info', text, action: 'requests', request: r.id }));
});
// una película vista sale de su Watchlist: sus apps vuelven a pedir la biblioteca (lleva las listas)
library.on('watchlist', name => sendTo(u => u.toLowerCase() === name, 'library:changed', () => ({})));
// una recomendación o una lista compartida (o que cambia): a quien le toca se le vuelve a pedir la biblioteca
library.on('social', names => { const to = new Set(names); sendTo(u => to.has(u.toLowerCase()), 'library:changed', () => ({})); });
// títulos y carátulas de sus listas en su idioma, recién llegados de TMDB
library.on('titles', names => { const to = new Set(names); sendTo(u => to.has(u.toLowerCase()), 'library:changed', () => ({})); });
library.on('meta:progress', p => broadcast('meta:progress', p));
library.on('toast', t => broadcast('toast', t));
// títulos nuevos: a cada uno, sólo lo que puede ver (las carpetas privadas y los límites de cada usuario)
library.on('new', l => {
  for (const c of clients) {
    const mine = l.filter(n => library.canSee(c.user, n.id));
    if (mine.length) c.res.write(`event: library:new\ndata: ${JSON.stringify(mine)}\n\n`);
  }
});
// aviso nuevo de un administrador: a quien le toca, la campana y (si es emergente) la biblioteca, que lo lleva
library.on('announce', a => {
  for (const c of clients) {
    if (a?.to?.length && !a.to.includes(c.user.toLowerCase())) continue;
    c.res.write('event: library:changed\ndata: {}\n\n');
  }
});
// le cambian lo que puede ver: vuelve a pedir la biblioteca; si le quitan el acceso, se le cierra la conexión
library.on('rules', name => {
  for (const c of [...clients]) {
    if (name && c.user.toLowerCase() !== name) continue;
    if (!auth.role(c.user)) { c.res.end(); clients.delete(c); }
    else c.res.write('event: library:changed\ndata: {}\n\n');
  }
});
// descargas: a los administradores, todo; a los moderadores que descargan, sólo lo suyo
amule.on('update', () => sendTo(u => amule.canUse(u), 'emule:update', u => amule.snapshotFor(u)));
const toOwner = (by, event, data) => sendTo(u => auth.isAdmin(u) || (!!by && u.toLowerCase() === by), event, () => data);
amule.on('placed', ({ dest, by }) => toOwner(by, 'toast', { type: 'ok', text: `Descarga colocada en la biblioteca: ${dest}`, action: 'downloads' }));
amule.on('pending', p => toOwner(p.by, 'toast', { type: 'info', text: `«${p.name}» ha terminado y está pendiente de colocar: ${p.reason}`, action: 'downloads' }));
setInterval(() => { for (const c of clients) c.res.write(': ping\n\n'); }, 25000).unref();

// ---------- rutas ----------
const routes = [];
const route = (method, pattern, handler, opts = {}) => routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), handler, ...opts });

route('POST', '/api/login', async (req, res) => {
  const b = await readBody(req, 8192);
  const r = await auth.login({ user: b.user, password: b.password, otp: b.otp }, clientIp(req));
  // pedir el código de verificación no es un fallo
  if (r.ok || !r.otp || b.otp) act(req, r.ok ? r.user : String(b.user || '').slice(0, 64), r.ok ? 'login' : 'login-failed', null, r.ok ? null : r.error);
  if (!r.ok) return json(res, r.status || (r.otp ? 401 : 403), { ok: false, error: r.error, otp: !!r.otp });
  // las apps (escritorio, Android) guardan el token y lo envían como «Authorization: Bearer»; el navegador, en la cookie
  if (b.client === 'app') return json(res, 200, { ok: true, user: r.user, token: r.token, admin: auth.isAdmin(r.user), role: auth.role(r.user) });
  res.setHeader('Set-Cookie', sessionCookie(req, r.token, 30 * 86400));
  json(res, 200, { ok: true, user: r.user });
}, { public: true });

route('POST', '/api/logout', (req, res, { user }) => {
  if (user) act(req, user, 'logout');
  auth.logout(sessionToken(req));
  res.setHeader('Set-Cookie', sessionCookie(req, '', 0));
  json(res, 200, { ok: true });
}, { public: true });

// ---------- vincular una tele (Android TV) con un código que se escribe en la web (ver tvlink.js) ----------
route('POST', '/api/tv/link/start', (req, res) => json(res, 200, tvLink.start(clientIp(req))), { public: true });
route('POST', '/api/tv/link/poll', async (req, res) => {
  const r = tvLink.poll((await readBody(req, 1024)).secret);
  if (r.status === 'ok') act(req, r.user, 'login', null, 'Tele vinculada desde la web');
  json(res, 200, r);
}, { public: true });
route('POST', '/api/tv/link', async (req, res, { user }) => {
  if (!library.canLinkTv(user)) throw httpError(403, 'Un administrador tiene que darte permiso para vincular una tele');
  json(res, 200, tvLink.confirm((await readBody(req, 1024)).code, user));
  act(req, user, 'tv-link', null, 'Ha vinculado una tele');
});

// ---------- actualizaciones de la app de la tele: los APK que deja un administrador en data/apps ----------
const APPS = path.join(DATA, 'apps');
const TV_APK = /^CineLocal-tv-(\d+)\.(\d+)\.(\d+)\.apk$/i;
/** El APK de la tele con la versión más alta: { version, file, size }, o null */
function latestTvApk() {
  const newer = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
  let best = null;
  for (const name of (fs.existsSync(APPS) ? fs.readdirSync(APPS) : [])) {
    const m = TV_APK.exec(name);
    if (!m) continue;
    const v = [+m[1], +m[2], +m[3]];
    if (!best || newer(v, best.v) > 0) best = { v, name };
  }
  return best && { version: best.v.join('.'), file: best.name, size: fs.statSync(path.join(APPS, best.name)).size };
}
route('GET', '/api/apps/tv', (req, res) => json(res, 200, latestTvApk() || {}));
route('GET', '/api/apps/tv/:file', (req, res, { p, user }) => {
  const latest = latestTvApk();
  // sólo el último, por su nombre exacto: nunca una ruta
  if (!latest || latest.file !== p.file) throw httpError(404, 'No existe');
  act(req, user, 'tv-update', null, latest.file);
  res.writeHead(200, { 'Content-Type': 'application/vnd.android.package-archive', 'Content-Length': latest.size, 'Cache-Control': 'no-store' });
  fs.createReadStream(path.join(APPS, latest.file)).pipe(res);
});

route('GET', '/api/me', (req, res, { user }) => json(res, 200, {
  user, role: auth.role(user), admin: auth.isAdmin(user), version: VERSION, hwaccel: media.HWACCEL,
  // moderador: las carpetas de los NAS en los que puede corregir coincidencias
  mod: library.modRoots(user),
  // Descargas: los administradores y los moderadores con permiso de descargar en sus NAS
  downloads: amule.canUse(user),
  // vincular una tele: sólo a quien se lo da un administrador
  tvLink: library.canLinkTv(user),
  // lo social (compartir listas, recomendar): sólo a quien se lo da un administrador; sin él no se enseña nada
  social: library.canSocial(user),
  // lo social general: ver los perfiles de los demás (y que vean el suyo)
  profiles: library.canProfiles(user),
  // su nombre visible y su foto (el perfil propio lo tiene todo el mundo)
  profile: profiles.card(user),
  groups: auth.groupsActive() ? { admin: auth.adminGroup, user: auth.userGroup } : null
}));

route('GET', '/api/settings', (req, res, { user }) => json(res, 200, library.publicSettings(auth.isAdmin(user), user)));
// cada usuario cambia sus preferencias (idiomas, plataformas…); la biblioteca y TMDB, sólo un administrador
route('POST', '/api/settings', async (req, res, { user }) => {
  const patch = await readBody(req);
  if (patch.tmdbKey === '••••••••') delete patch.tmdbKey;
  const keys = Object.keys(patch);
  if (keys.length) act(req, user, 'settings', null, keys.join(', '));
  library.setPrefs(user, patch);
  if (auth.isAdmin(user)) await library.setSettings(patch);
  json(res, 200, library.publicSettings(auth.isAdmin(user), user));
});
route('POST', '/api/tmdb/test', async (req, res) => {
  const { key } = await readBody(req);
  try { await new (require('../src/main/metadata').TMDB)(key, 'es-ES').test(); json(res, 200, { ok: true }); }
  catch (e) { json(res, 200, { ok: false, error: e.message }); }
}, { admin: true });

/**
 * La biblioteca de un usuario, ya comprimida: se guarda hasta que cambia algo de lo que lleva (library.cacheKey) y se
 * monta con la lista de títulos ya preparada. Para las apps (enlaces firmados de 7 días) se rehace cada 6 horas.
 */
const libCache = new Map();
route('GET', '/api/library', (req, res, { user, q }) => {
  const slim = q.get('slim') === '1', app = q.get('client') === 'app';
  const who = `${user.toLowerCase()}|${slim}|${app}|`;
  const key = who + library.cacheKey(user) + (app ? '|' + Math.floor(Date.now() / 216e5) : '');
  let gz = libCache.get(key);
  if (!gz) {
    let body;
    if (app) { const v = library.view(user, { slim }); withLinks(v, user); body = JSON.stringify(v); }
    else { const { items, ...rest } = library.view(user, { slim }); body = '{"items":' + library.itemsJson(user, slim) + ',' + JSON.stringify(rest).slice(1); }
    gz = zlib.gzipSync(Buffer.from(body), { level: 1 });
    for (const k of libCache.keys()) if (k.startsWith(who)) libCache.delete(k);
    if (libCache.size >= 40) libCache.delete(libCache.keys().next().value);
    libCache.set(key, gz);
  }
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  // si la conexión se corta antes de mandarla entera, que quede apuntado (a alguien le llegaba vacía)
  const t0 = Date.now();
  res.on('close', () => { if (!res.writableFinished) console.warn(`Biblioteca cortada: ${user} · ${clientIp(req)} · ${gz.length} bytes · ${Date.now() - t0} ms`); });
  if (/gzip/.test(req.headers['accept-encoding'] || '')) { res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' }); return res.end(gz); }
  res.writeHead(200, headers);
  res.end(zlib.gunzipSync(gz));
});
// ficha completa de un título (la lista ligera sólo lleva lo necesario para las carátulas)
route('GET', '/api/item/:id', (req, res, { p, user }) => {
  const it = library.item(p.id, user);
  if (!it) throw httpError(404, 'Elemento no encontrado');
  json(res, 200, it);
});

/**
 * Android (LibVLC) no puede enviar la sesión al pedir el vídeo: cada película y episodio lleva su enlace firmado
 * (7 días, sólo para ese archivo) y los de sus subtítulos externos. La app vuelve a pedir la biblioteca al abrirse.
 */
function withLinks(v, user) {
  const subsCache = new Map();
  const link = (id, filePath) => {
    const sig = auth.sign(id, user, 24 * 7);
    const f = { path: filePath };
    const subs = media.sidecarSubs(f, subsCache).map((x, i) => ({ path: x.path, lang: x.lang || null, url: `/api/media/${id}/subs/x${i}?${sig}` }));
    return { url: `/api/media/${id}/file?${sig}`, subs };
  };
  v.items = v.items.map(it => it.type === 'movie'
    ? { ...it, ...link(it.id, it.path), ...(it.versions && { versions: it.versions.map(x => ({ ...x, ...link(x.id, x.path) })) }) }
    : { ...it, episodes: it.episodes.map(e => ({ ...e, ...link(e.id, e.path) })) });
}
// carátula: las de TMDB para elegir, y cambiarla (otra de TMDB o una imagen subida, ya reducida) o volver a la de la ficha.
// Los administradores y, como con las coincidencias, los moderadores de ese NAS
route('GET', '/api/item/:id/posters', async (req, res, { p, user }) => {
  // como la ficha: lo que no puede ver (carpetas privadas, límites) no existe para él
  if (!library.canSee(user, p.id)) throw httpError(404, 'Elemento no encontrado');
  json(res, 200, await library.posters(p.id));
});
route('POST', '/api/item/:id/poster', async (req, res, { p, user }) => {
  if (!library.canModerate(user, p.id)) throw httpError(403, 'No puedes cambiar las carátulas de este NAS');
  const b = await readBody(req, 512 * 1024);
  const it = library.library.data.items.find(i => i.id === p.id);
  act(req, user, 'poster', it && titleOf({ item: it }), b.poster ? (b.poster.startsWith('data:') ? 'Imagen propia' : 'Otra de TMDB') : 'La de la ficha');
  try { json(res, 200, library.setPoster(p.id, b.poster || null)); }
  catch (e) { throw httpError(400, e.message); }
});
// versiones de una película: el nombre de cada una y cuál se reproduce por defecto (quien puede corregir su ficha)
route('POST', '/api/item/:id/versions', async (req, res, { p, user }) => {
  const b = await readBody(req);
  const files = library.grouping().groups.get(library.mainId(p.id)) || [];
  if (!library.canModerate(user, p.id) || files.some(f => !library.canModerate(user, f.id))) throw httpError(403, 'No puedes cambiar las versiones de este título');
  let it;
  try { it = library.setVersions(p.id, b); }
  catch (e) { throw httpError(400, e.message); }
  act(req, user, 'versions', titleOf({ item: it }), it.versions.map(v => v.label).join(', '));
  json(res, 200, library.item(p.id, user));
});
// etiquetas propias de un título («VOSE», «4K»…): sólo los administradores
route('POST', '/api/item/:id/tags', async (req, res, { p, user }) => {
  const b = await readBody(req);
  const it = library.library.data.items.find(i => i.id === p.id);
  act(req, user, 'tags', it && titleOf({ item: it }), (b.tags || []).join(', ') || 'Sin etiquetas');
  try { json(res, 200, library.setTags(p.id, b.tags)); }
  catch (e) { throw httpError(400, e.message); }
}, { admin: true });
route('POST', '/api/scan', async (req, res, { user }) => { act(req, user, 'scan'); await library.scan(); json(res, 200, library.view(user, { slim: true })); }, { admin: true });
route('POST', '/api/meta/refresh', (req, res, { user }) => { act(req, user, 'meta-refresh'); library.fetchMissingMetadata(true); json(res, 200, true); }, { admin: true });
route('GET', '/api/person-find', async (req, res, { q, user }) => json(res, 200, { id: await library.findPerson(q.get('name'), user, q.get('role')) }));
route('POST', '/api/faces', async (req, res, { user }) => json(res, 200, await library.faces((await readBody(req))?.people, user)));
route('GET', '/api/person/:id', async (req, res, { p, user }) => json(res, 200, await library.person(+p.id, user)));
// premios de un título o de una persona (src/main/awards.js)
route('GET', '/api/awards/:type/:id', async (req, res, { p, q }) => {
  try { json(res, 200, await library.awardsOf(p.type, p.id, q.get('year'))); }
  catch (e) { throw e.status ? httpError(e.status, e.message) : e; }
});
// una gala de premios: categorías, nominados y ganadores (src/main/galas.js)
route('GET', '/api/galas/:award', async (req, res, { p, q }) => {
  try { json(res, 200, await library.gala(p.award, q.get('year'))); }
  catch (e) { throw e.status ? httpError(e.status, e.message) : e; }
});
// calendario de estrenos de un mes (pestaña «Estrenos» de Películas y de Series)
route('GET', '/api/calendar/:kind/:month', async (req, res, { p, user }) => {
  if (!['movies', 'series'].includes(p.kind)) throw httpError(400, 'Calendario no válido');
  try { json(res, 200, await library.calendar(p.kind, p.month, user)); }
  catch (e) { throw e.status ? e : httpError(502, e.message); }
});
// películas o series de un año para recomendar (página de un año › Descubrir)
route('GET', '/api/discover/:kind/:year', async (req, res, { p, user }) => {
  if (!['movies', 'series'].includes(p.kind) || !/^\d{4}$/.test(p.year)) throw httpError(400, 'Petición no válida');
  try { json(res, 200, await library.discoverYear(p.kind, +p.year, user)); }
  catch (e) { throw e.status ? e : httpError(502, e.message); }
});
route('GET', '/api/title/:type/:id', async (req, res, { p, user }) => {
  if (!['movie', 'series'].includes(p.type) || !/^\d{1,9}$/.test(p.id)) throw httpError(400, 'Título no válido');
  try { json(res, 200, await library.title(p.type, +p.id, user)); }
  catch (e) { throw e.status ? e : httpError(/404|not be found/i.test(e.message) ? 404 : 502, e.message); }
});
// el título en español (para buscar en aMule, donde suele haber más resultados así), aunque las fichas estén en otro idioma
route('GET', '/api/title-es/:type/:id', async (req, res, { p }) => {
  if (!['movie', 'series'].includes(p.type) || !/^\d{1,9}$/.test(p.id)) throw httpError(400, 'Título no válido');
  try {
    const d = await library.requireTmdb('es-ES').get(`/${p.type === 'movie' ? 'movie' : 'tv'}/${+p.id}`, { language: 'es-ES' });
    json(res, 200, { title: d.title || d.name || '', original: d.original_title || d.original_name || '' });
  } catch (e) { throw e.status ? e : httpError(502, e.message); }
});
route('POST', '/api/meta/search', async (req, res, { user }) => json(res, 200, await library.search(await readBody(req), user)));
// corregir la coincidencia: los administradores y los moderadores de ese NAS
route('POST', '/api/meta/identify', async (req, res, { user }) => {
  const b = await readBody(req);
  if (!library.canModerate(user, b.itemId)) throw httpError(403, 'No puedes corregir los títulos de este NAS');
  const it = library.library.data.items.find(i => i.id === b.itemId);
  act(req, user, 'identify', it && titleOf({ item: it }), `Ficha de TMDB ${b.tmdbId}`);
  json(res, 200, await library.identify(b, user));
});

route('POST', '/api/play', async (req, res, { user }) => {
  const q = await readBody(req);
  const playlist = library.playlist(user, q);
  if (!playlist?.length) return json(res, 404, { ok: false, error: 'Elemento no encontrado' });
  if (!fs.existsSync(library.file(playlist[0].id)?.path || '')) return json(res, 404, { ok: false, error: 'No se encuentra el archivo de vídeo en el servidor' });
  library.setLastPlayed(user, q.itemId, q.episodeId);
  // el título en el idioma del servidor, como el de la reproducción (el de la lista va en el idioma de cada uno)
  const f0 = library.file(playlist[0].id);
  act(req, user, 'open', f0 ? titleOf(f0) : playlist[0].title, q.fromStart ? 'Desde el principio' : null);
  const s = library.publicSettings(false, user);
  // las apps reproducen con mpv / LibVLC: enlaces firmados al archivo tal cual y a los subtítulos externos
  if (q.client === 'app') {
    for (const e of playlist) {
      const f = library.file(e.id);
      const sig = auth.sign(e.id, user);
      e.url = `/api/media/${e.id}/file?${sig}`;
      e.subs = media.externalSubs(f, rootOf(f.path)).map((x, i) => ({ url: `/api/media/${e.id}/subs/x${i}?${sig}`, lang: x.lang || '', title: x.title }));
    }
  }
  json(res, 200, { ok: true, playlist, prefs: { audioLang: s.audioLang, subLang: s.subLang, subMode: s.subMode, subSize: s.subSize, subBg: s.subBg, autoplayNext: s.autoplayNext } });
});
route('POST', '/api/progress', async (req, res, { user }) => {
  const { id, pos, dur } = await readBody(req);
  const prog = library.reportProgress(user, id, +pos, +dur, { client: clientOf(req) });
  if (prog) broadcastProgress(user, prog);
  json(res, 200, { ok: !!prog });
});
route('POST', '/api/progress/mark', async (req, res, { user }) => {
  const b = await readBody(req);
  const f = [...library.index.values()].find(x => x.path === b.paths?.[0]);
  // al registro sólo si cambia algo: la app de Android 0.14.0 vuelve a marcarla cada 10 s durante los créditos
  const had = library.progressView(user);
  const changes = (b.paths || []).some(p => !!b.watched !== !!had[p]?.watched || (!b.watched && had[p]));
  if (changes) act(req, user, b.watched ? 'watched' : 'unwatched', f && (b.paths.length > 1 ? titleOf({ item: f.item }) : titleOf(f)), b.paths?.length > 1 ? `${b.paths.length} archivos` : null);
  const prog = library.markProgress(user, b);
  broadcastProgress(user, prog);
  json(res, 200, prog);
});
route('POST', '/api/favorites/toggle', async (req, res, { user }) => {
  const { id } = await readBody(req);
  const favs = library.toggleFavorite(user, id);
  const it = library.library.data.items.find(i => i.id === id);
  act(req, user, favs.includes(id) ? 'fav-add' : 'fav-remove', it ? titleOf({ item: it }) : id);
  json(res, 200, favs);
});
// colecciones hechas a mano: las crean y cambian los administradores; el aviso de las nuevas, cada usuario
route('POST', '/api/collections', async (req, res, { user }) => {
  const b = await readBody(req, 65536);
  let c;
  try { c = library.collectionOp(user, b); }
  catch (e) { throw e.status ? e : httpError(400, e.message); }
  act(req, user, 'collection-' + b.op, c?.name, b.op === 'delete' ? null : `${c.items.length} títulos`);
  json(res, 200, c);
}, { admin: true });
route('POST', '/api/collections/seen', (req, res, { user }) => json(res, 200, { seenAt: library.collectionsSeen(user) }));
// imagen subida para una colección: la app la manda ya encuadrada (portada 2:3 o fondo 16:9) como data: en base64
const IMG_MAGIC = { jpg: [0xff, 0xd8, 0xff], png: [0x89, 0x50, 0x4e, 0x47], webp: [0x52, 0x49, 0x46, 0x46] };
route('POST', '/api/collections/image', async (req, res, { user }) => {
  const b = await readBody(req, 8 * 1024 * 1024);
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(b.data || '');
  if (!m) throw httpError(400, 'La imagen tiene que ser JPG, PNG o WebP');
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 5 * 1024 * 1024) throw httpError(413, 'La imagen es demasiado grande (máximo 5 MB)');
  if (!IMG_MAGIC[ext].every((v, i) => buf[i] === v)) throw httpError(400, 'El archivo no es una imagen válida');
  let c;
  try { c = library.setCollectionImage(b.id, b.kind, buf, ext); }
  catch (e) { throw httpError(400, e.message); }
  act(req, user, 'collection-update', c.name, b.kind === 'poster' ? 'Portada subida' : 'Fondo subido');
  json(res, 200, c);
}, { admin: true });
const IMG_TYPES = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
route('GET', '/api/collection-image/:file', (req, res, { p }) => {
  const f = library.collectionImagePath(p.file);
  if (!f || !fs.existsSync(f)) throw httpError(404, 'Imagen no encontrada');
  // el nombre cambia con cada imagen: se puede guardar para siempre
  res.writeHead(200, { 'Content-Type': IMG_TYPES[path.extname(f).slice(1)], 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' });
  fs.createReadStream(f).pipe(res);
}, { public: true });
route('POST', '/api/lists', async (req, res, { user }) => {
  const b = await readBody(req, 2 * 1024 * 1024);   // con «update» llega la lista entera
  const before = library.user(user).data.lists.find(l => l.id === b.id);
  try { json(res, 200, library.listOp(user, b)); }
  catch (e) { throw e.status ? e : httpError(400, e.message); }
  const after = library.user(user).data.lists.find(l => l.id === b.id);
  const what = b.op === 'toggle' ? (after?.items.some(x => x.key === b.entry?.key) ? 'list-add' : 'list-remove') : 'list-' + b.op;
  act(req, user, what, b.op === 'toggle' ? b.entry?.title : b.name || before?.name, b.op === 'toggle' || b.op === 'rename' ? `Lista «${b.op === 'rename' ? before?.name : after?.name}»`
    : b.op === 'update' ? `${after?.items.length || 0} títulos` : null);
});
// perfil: el propio siempre; el de otro, si los dos tienen lo social (Profiles.canSee). Sin permiso, como si no existiera
route('GET', '/api/profiles', (req, res, { user }) => json(res, 200, { people: profiles.peopleNow(user), me: profiles.card(user), names: profiles.names(user) }));
route('GET', '/api/profile/:name', async (req, res, { p, user }) => {
  let v;
  try { v = profiles.view(user, p.name); }
  catch (e) { throw httpError(e.status || 400, e.message); }
  json(res, 200, await profiles.localize(user, v).catch(() => v));
});
route('GET', '/api/profile/:name/ranking', async (req, res, { p, user }) => {
  let v;
  try { v = profiles.fullRanking(user, p.name); }
  catch (e) { throw httpError(e.status || 400, e.message); }
  json(res, 200, await profiles.localize(user, v).catch(() => v));
});
route('GET', '/api/profile/:name/map', (req, res, { p, user }) => {
  try { json(res, 200, profiles.fullMap(user, p.name)); }
  catch (e) { throw httpError(e.status || 400, e.message); }
});
route('POST', '/api/profile', async (req, res, { user }) => {
  const b = await readBody(req, 256 * 1024);
  try { profiles.update(user, b); }
  catch (e) { throw httpError(400, e.message); }
  const what = ['name', 'bio', 'photo', 'backdrop', 'letterboxd'].some(k => b[k] !== undefined) ? 'Datos del perfil' : b.rankTie || b.rankPicks ? 'Ranking' : 'Favoritas';
  act(req, user, 'profile', null, what);
  const v = profiles.view(user, user);
  json(res, 200, await profiles.localize(user, v).catch(() => v));
});
// objetivos del perfil: guardar uno (nuevo o cambiado) o borrarlo
route('POST', '/api/profile/goal', async (req, res, { user }) => {
  const b = await readBody(req, 1024 * 1024);
  let title = b.goal?.title || null;
  try {
    if (b.op === 'delete') { title = (profiles.raw(user).goals || []).find(g => g.id === b.id)?.title || null; profiles.dropGoal(user, b.id); }
    else profiles.saveGoal(user, b.goal || {});
  } catch (e) { throw httpError(400, e.message); }
  act(req, user, 'profile', title, b.op === 'delete' ? 'Objetivo borrado' : b.goal?.id ? 'Objetivo cambiado' : 'Objetivo nuevo');
  const v = profiles.view(user, user);
  json(res, 200, await profiles.localize(user, v).catch(() => v));
});
route('POST', '/api/profile/image', async (req, res, { user }) => {
  const b = await readBody(req, 8 * 1024 * 1024);
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(b.data || '');
  if (!m) throw httpError(400, 'La imagen tiene que ser JPG, PNG o WebP');
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 5 * 1024 * 1024) throw httpError(413, 'La imagen es demasiado grande (máximo 5 MB)');
  if (!IMG_MAGIC[ext].every((v, i) => buf[i] === v)) throw httpError(400, 'El archivo no es una imagen válida');
  try { profiles.setImage(user, b.kind, buf, ext); }
  catch (e) { throw httpError(400, e.message); }
  act(req, user, 'profile', null, b.kind === 'photo' ? 'Foto subida' : 'Fondo subido');
  const v = profiles.view(user, user);
  json(res, 200, await profiles.localize(user, v).catch(() => v));
});
// portada o fondo subidos para una lista propia (como los de las colecciones)
route('POST', '/api/lists/image', async (req, res, { user }) => {
  const b = await readBody(req, 8 * 1024 * 1024);
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(b.data || '');
  if (!m) throw httpError(400, 'La imagen tiene que ser JPG, PNG o WebP');
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 5 * 1024 * 1024) throw httpError(413, 'La imagen es demasiado grande (máximo 5 MB)');
  if (!IMG_MAGIC[ext].every((v, i) => buf[i] === v)) throw httpError(400, 'El archivo no es una imagen válida');
  let lists;
  try { lists = library.setListImage(user, b.id, b.kind, buf, ext); }
  catch (e) { throw httpError(400, e.message); }
  act(req, user, 'list-update', lists.find(l => l.id === b.id)?.name, b.kind === 'poster' ? 'Portada subida' : 'Fondo subido');
  json(res, 200, lists);
});
// lo social: con quién se puede compartir y las operaciones (Library.socialOp); sin el permiso, como si no existiera
route('GET', '/api/social/people', (req, res, { user }) => {
  if (!library.canSocial(user)) throw httpError(404, 'No encontrado');
  json(res, 200, { people: library.socialPeople(user) });
});
route('POST', '/api/social', async (req, res, { user }) => {
  const b = await readBody(req, 2 * 1024 * 1024);
  try { json(res, 200, library.socialOp(user, b)); }
  catch (e) { throw e.status ? httpError(e.status, e.message) : httpError(400, e.message); }
  const SOCIAL = { recommend: 'rec-send', share: 'list-share', 'shared-toggle': 'shared-edit', 'shared-update': 'shared-edit', 'shared-leave': 'shared-leave' };
  if (b.op === 'link') act(req, user, 'list-share', library.user(user).data.lists.find(l => l.id === b.id)?.name, b.on ? 'Enlace público creado' : 'Enlace público quitado');
  if (SOCIAL[b.op]) act(req, user, SOCIAL[b.op], b.entry?.title || b.name || null, b.to?.length ? 'Con ' + library.socialTo(user, b.to).join(', ') : b.owner ? 'Lista de ' + b.owner : null);
});
// notas: poner o quitar la de un título y la escala en la que puntúa (server/ratings.js)
route('POST', '/api/ratings', async (req, res, { user }) => {
  const b = await readBody(req, 64 * 1024);
  try { json(res, 200, library.rate(user, b)); }
  catch (e) { throw httpError(400, e.message); }
  if (b.key !== undefined) act(req, user, 'rate', titleByKey(b.key) || b.title || b.key, b.rating ? `${b.rating.mode === 'stars' ? b.rating.stars + ' ★' : b.rating.mode === 'score' ? b.rating.score + '/100' : 'Detallada'}` : 'Nota quitada');
});
route('POST', '/api/continue/hide', async (req, res, { user }) => {
  const b = await readBody(req);
  try { json(res, 200, library.hideContinue(user, b)); }
  catch (e) { throw e.status ? e : httpError(400, e.message); }
});
route('POST', '/api/hidden', async (req, res, { user }) => {
  const b = await readBody(req);
  try { json(res, 200, library.hideTitles(user, b)); }
  catch (e) { throw e.status ? e : httpError(400, e.message); }
});
route('GET', '/api/requests', (req, res, { user }) => json(res, 200, requestsView(user)));
// campana: peticiones propias resueltas y novedades de la biblioteca
route('GET', '/api/notifications', (req, res, { user, q }) => json(res, 200, library.notifications(user, requests.list(user, false),
  lbUsers.snapshot(user).films.filter(f => f.watchlist && f.tmdbId).map(f => 'movie:' + f.tmdbId), { announcements: +q.get('v') >= 2 })));
// push: la app pide la configuración de Firebase y apunta su móvil (o lo quita al salir)
route('GET', '/api/push/config', (req, res) => json(res, 200, push.config()));
route('POST', '/api/push/register', async (req, res, { user }) => { const b = await readBody(req); json(res, 200, push.register(user, b.token, b.device)); });
route('POST', '/api/push/unregister', async (req, res) => json(res, 200, push.unregister((await readBody(req)).token)));
route('POST', '/api/notifications/dismiss', async (req, res, { user }) => json(res, 200, library.notificationsDismiss(user, await readBody(req))));
// avisos de los administradores: una película o serie recomendada, una colección o un mensaje, con aviso emergente o sin él
// ---------- copias de seguridad (server/backup.js) ----------
route('GET', '/api/backups', (req, res) => json(res, 200, backups.status()), { admin: true });
route('POST', '/api/backups', async (req, res, { user }) => {
  const b = await readBody(req, 1024);
  if (b.op === 'make') {
    try { await backups.make('manual'); } catch (e) { throw httpError(500, e.message); }
    act(req, user, 'backup');
    return json(res, 200, backups.status());
  }
  if (b.op !== 'restore') throw httpError(400, 'Operación no válida');
  let commit;
  try { commit = await backups.restore(String(b.name || '')); } catch (e) { throw httpError(400, e.message); }
  act(req, user, 'backup-restore', null, String(b.name));
  // al enviarse la respuesta: se cambian los archivos y se sale sin guardar lo de memoria; Docker lo vuelve a arrancar
  let done = false;
  const swap = () => {
    if (done) return; done = true;
    try { console.log(`Restaurada la copia ${b.name}: ${commit()} archivos. Reiniciando…`); } catch (e) { console.error('Restaurar la copia:', e.message); }
    process.exit(0);
  };
  res.on('finish', () => setTimeout(swap, 200));
  res.on('close', () => setTimeout(swap, 200));
  json(res, 200, { ok: true, restarting: true });
}, { admin: true });
route('GET', '/api/backups/:name', (req, res, { user, p }) => {
  const f = backups.file(p.name);
  if (!f) throw httpError(404, 'Esa copia ya no está');
  act(req, user, 'backup-download', null, p.name);
  res.writeHead(200, { 'Content-Type': 'application/gzip', 'Content-Length': fs.statSync(f).size, 'Content-Disposition': `attachment; filename="${p.name}"`, 'Cache-Control': 'no-store' });
  fs.createReadStream(f).on('error', () => res.destroy()).pipe(res);
}, { admin: true });
route('GET', '/api/announcements', (req, res, { user }) => {
  const lang = library.langOf(user);
  const small = p => p ? p.replace(/\/w\d+\//, '/w185/') : null;
  json(res, 200, { items: library.announcements.data.items.map(a => {
    // el título y la carátula, aunque el aviso no fuera para quien lo mira
    const ids = a.kind === 'title' ? [a.target] : a.kind === 'upcoming' ? [a.arrivedId].filter(Boolean) : a.items || [];
    const m = ids.map(id => library.metaOf(id, lang)).find(x => x?.poster);
    const it = a.kind === 'title' && library.library.data.items.find(i => i.id === a.target);
    const title = a.kind === 'title' ? (it ? library.metaOf(it.id, lang)?.title || it.title : null) : a.name || a.title;
    return { ...a, title, poster: small(m?.poster || a.poster) };
  }) });
}, { admin: true });
// lo anunciado se pone al día solo: la fecha de cines pasa a la digital cuando TMDB la tiene (sin volver a avisar)
const refreshUpcoming = () => library.refreshUpcoming().then(ch => ch.forEach(c =>
  access.event('upcoming-date', { title: c.title, detail: `${c.from.filter(Boolean).join(' ') || 'sin fecha'} → ${c.to.join(' ')}` }))).catch(() => {});
setTimeout(refreshUpcoming, 60e3).unref();
setInterval(refreshUpcoming, 6 * 3600e3).unref();
// para anunciar que una película llegará: su ficha y la fecha del estreno digital (aquí o, si no, en EE. UU.)
route('GET', '/api/upcoming/:type/:id', async (req, res, { p, user }) => {
  try { json(res, 200, await library.upcomingInfo(p.type === 'series' ? 'series' : 'movie', +p.id, { user })); }
  catch (e) { throw e.status ? e : httpError(502, e.message); }
}, { admin: true });
route('POST', '/api/announcements', async (req, res, { user }) => {
  let b = await readBody(req, 1024 * 1024);
  // «Próximamente»: el título, la carátula y la fecha salen de TMDB; la fecha, la que haya puesto el administrador si la cambió
  if (b?.op === 'create' && b.kind === 'upcoming') {
    let info;
    // la fecha y lo de por defecto, en el idioma principal; el título y la carátula, además, en el de cada uno (i18n)
    try { info = await library.upcomingInfo(b.type, b.tmdb); info.i18n = await library.upcomingLooks(b.type, b.tmdb); }
    catch (e) { throw httpError(502, e.message); }
    // la fecha que ponga el administrador manda (y ya no se pone al día sola); si no, la de TMDB: digital o, si no hay, de cines
    const manual = !!b.date && b.date !== info.date;
    b = { ...b, ...info, date: manual ? b.date : info.date, country: manual ? null : info.country, when: manual ? 'manual' : info.when || 'digital' };
  }
  let a;
  try { a = library.announcementOp(user, b); }
  catch (e) { throw httpError(400, e.message); }
  if (b.op === 'create') act(req, user, 'announce-create', a.kind === 'title' ? titleOf({ item: library.library.data.items.find(i => i.id === a.target) }) : a.name || a.title + (a.kind === 'upcoming' && a.date ? ` (próximamente, ${a.date})` : ''),
    `${a.to.length ? 'Para ' + a.to.join(', ') : 'Para todos'}${a.popup ? ' · emergente' : ''}`);
  else act(req, user, 'announce-' + b.op);
  json(res, 200, { ok: true, item: a });
}, { admin: true });
// ---------- Wrapped (server/wrapped.js) ----------
// los suyos publicados; a los administradores, además, todas las temporadas
route('GET', '/api/wrapped', (req, res, { user }) => json(res, 200, { mine: wrapped.mine(user), ...(auth.isAdmin(user) && { seasons: wrapped.adminView() }) }));
// las cifras de una temporada: las suyas si está publicada; los administradores, las de cualquiera y en cualquier momento
route('GET', '/api/wrapped/:id', (req, res, { p, q, user }) => {
  const s = wrapped.season(p.id);
  const admin = auth.isAdmin(user);
  if (!s || (!s.publishedAt && !admin)) throw httpError(404, 'No existe ese Wrapped');
  const who = admin && q.get('user') ? q.get('user') : user;
  const r = wrapped.stats(s, who);
  if (!r || r.empty) throw httpError(404, admin ? `«${who}» no ha visto nada en esta temporada` : 'No has visto nada en esta temporada');
  json(res, 200, r);
});
route('GET', '/api/wrapped/:id/users', (req, res, { p }) => {
  const s = wrapped.season(p.id);
  if (!s) throw httpError(404, 'No existe esa temporada');
  json(res, 200, { users: wrapped.users(s) });
}, { admin: true });
// qué cuenta para un usuario: los títulos de su historial (con ?from=otro, los de otro para sumárselos) y sus ajustes
route('GET', '/api/wrapped/:id/titles', (req, res, { p, q }) => {
  const s = wrapped.season(p.id);
  if (!s) throw httpError(404, 'No existe esa temporada');
  const who = q.get('user') || '';
  if (q.get('from')) return json(res, 200, wrapped.titles(s, q.get('from'), { adjust: false }));
  json(res, 200, { ...wrapped.titles(s, who), others: wrapped.others(who) });
}, { admin: true });
route('POST', '/api/wrapped/seen', async (req, res, { user }) => json(res, 200, { ok: wrapped.seen(user, (await readBody(req)).id) }));
route('POST', '/api/wrapped', async (req, res, { user }) => {
  const b = await readBody(req);
  let s;
  try { s = wrapped.op(b); }
  catch (e) { throw httpError(400, e.message); }
  act(req, user, 'wrapped-' + b.op, s?.name || null, b.op === 'close' ? `Hasta el ${s.end}` : b.op === 'start' ? `Desde el ${s.start}` : b.op === 'adjust' ? `Qué cuenta para ${b.user}` : null);
  if (b.op === 'publish' || b.op === 'unpublish') wrappedChanged();
  json(res, 200, { ok: true, seasons: wrapped.adminView() });
}, { admin: true });
/** Publicado o retirado: las apps abiertas recargan la biblioteca (ahí va el aviso del Wrapped) */
function wrappedChanged() { library.emit('library'); }
wrapped.onPublish = wrappedChanged;
// lo visto antes de que hubiera historial (una sola vez), cuando ya están la biblioteca y el registro
setTimeout(() => {
  try { wrapped.backfill(access, name => lbUsers.service(name).store.data.marked || []); }
  catch (e) { console.error('Wrapped (recuperar lo visto):', e.message); }
}, 3000).unref();
route('POST', '/api/notifications/seen', (req, res, { user }) => json(res, 200, { seenAt: library.notificationsSeen(user) }));
// ---------- Letterboxd de cada usuario (server/letterboxd.js) ----------
const sameUser = name => u => u.toLowerCase() === name;
lbUsers.on('status', (name, st) => sendTo(sameUser(name), 'letterboxd:status', () => st));
lbUsers.on('updated', name => {
  sendTo(sameUser(name), 'letterboxd:update', () => lbUsers.snapshot(name));
  const n = lbUsers.markWatched(name);
  if (!n) return;
  const prog = library.user(name).data.progress;
  sendTo(sameUser(name), 'progress:updated', () => prog);
  sendTo(sameUser(name), 'toast', () => ({ type: 'ok', text: `Letterboxd: ${n === 1 ? '1 película marcada como vista' : `${n} películas marcadas como vistas`}` }));
});
/** Cuerpo binario (la exportación ZIP de Letterboxd) */
function readRaw(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(httpError(413, 'El archivo es demasiado grande')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
route('GET', '/api/letterboxd', (req, res, { user, q }) => json(res, 200, q.get('raw') === '1' ? lbUsers.raw(user) : lbUsers.snapshot(user)));
route('POST', '/api/letterboxd/upload', async (req, res, { user }) => json(res, 200, lbUsers.upload(user, await readBody(req, 40 * 1024 * 1024))));
route('POST', '/api/letterboxd/import', async (req, res, { user }) => {
  const buf = await readRaw(req, 60 * 1024 * 1024);
  if (buf.length < 22 || buf.readUInt32LE(0) !== 0x04034b50) throw httpError(400, 'No es un archivo .zip');
  if (lbUsers.service(user).job) throw httpError(409, 'Ya se está importando');
  lbUsers.import(user, buf).catch(() => {});   // el resultado llega por «letterboxd:update» / «letterboxd:status»
  json(res, 200, { ok: true });
});
route('POST', '/api/letterboxd/clear', (req, res, { user }) => json(res, 200, lbUsers.clear(user)));
route('POST', '/api/requests', async (req, res, { user }) => {
  const b = await readBody(req, 16384);
  const admin = auth.isAdmin(user);
  const r = requests.items.find(x => x.id === String(b.id));
  act(req, user, 'request-' + b.op, b.op === 'create' ? b.entry?.title : r?.title, b.op === 'resolve' ? { done: 'Conseguida', rejected: 'Rechazada', pending: 'Pendiente' }[b.status] : b.entry?.note);
  if (b.op === 'create') requests.create(user, b.entry);
  else if (b.op === 'cancel') requests.cancel(user, String(b.id));
  else if (b.op === 'resolve' && admin) requests.resolve(user, String(b.id), b);
  else if (b.op === 'remove' && admin) requests.remove(String(b.id));
  else throw httpError(admin ? 400 : 403, admin ? 'Operación no válida' : 'Sólo un administrador puede hacer esto');
  json(res, 200, requestsView(user));
});

// ---------- descargas (aMule en el NAS, administradores) ----------
// ---------- descargas (aMule en el NAS): administradores, y moderadores en sus NAS ----------
const canDownload = user => { if (!amule.canUse(user)) throw httpError(403, 'No tienes permiso para descargar'); };
route('GET', '/api/downloads', (req, res, { user }) => { canDownload(user); json(res, 200, amule.snapshotFor(user)); });
route('GET', '/api/downloads/folders', (req, res, { q, user }) => { canDownload(user); json(res, 200, amule.folders(user, q.get('path') || '')); });
route('POST', '/api/downloads', async (req, res, { user }) => {
  canDownload(user);
  const b = await readBody(req, 16384);
  const ops = {
    search: () => amule.search(user, { query: b.query, method: b.method }),
    results: () => amule.searchResults(user),
    download: () => amule.download(user, { hash: b.hash, link: b.link, entry: b.entry, dest: b.dest, version: b.version }).then(() => ({ ok: true })),
    op: () => amule.fileOp(user, b.hash, b.op).then(() => ({ ok: true })),
    place: () => amule.placePending(user, b).then(dest => ({ ok: true, dest })),
    dismiss: () => { amule.dismissPending(user, b.hash); return { ok: true }; },
    clearPlaced: () => { amule.clearPlaced(user); return { ok: true }; }
  };
  // la conexión de aMule (servidores, Kad) es de todos: sólo la tocan los administradores
  const adminOps = {
    connect: () => amule.run(c => c.connect()).then(() => ({ ok: true })),
    servers: () => amule.query(c => c.servers()),
    connectServer: () => amule.run(c => c.connectServer(b.ip, b.port)),
    disconnect: () => amule.run(c => c.disconnectServer()),
    kad: () => amule.run(c => c.kad(b.op, b.ip, b.port)),
    updateServerMet: () => amule.run(c => c.updateServerMet(b.url))
  };
  if (adminOps[b.action] && !auth.isAdmin(user)) throw httpError(403, 'Sólo un administrador puede cambiar la conexión de aMule');
  const fn = ops[b.action] || adminOps[b.action];
  if (!fn) throw httpError(400, 'Operación no válida');
  if (['download', 'place', 'dismiss'].includes(b.action) || (b.action === 'op' && b.op === 'cancel')) {
    act(req, user, 'download-' + (b.action === 'op' ? 'cancel' : b.action), b.entry?.title || b.name || null, b.dest ? library.folderLabel(String(b.dest)) : null);
  }
  try { json(res, 200, await fn()); }
  catch (e) { throw e.status ? e : httpError(e.code === 'offline' || e.code === 'unconfigured' ? 503 : 400, e.message); }
});

/** ¿El archivo de este capítulo trae varios seguidos? (con alguno que los traiga, basta) */
const multiEpisode = s => library.library.data.items.some(it => it.type === 'series' && library.metadata.data[it.id]?.tmdbId === s.tmdbId &&
  it.episodes.some(e => e.season === s.season && e.episode === s.episode && isMultiEpisode(e.path)));

route('GET', '/api/segments', async (req, res, { q }) => {
  const skip = { type: q.get('type'), tmdbId: +q.get('tmdbId'), ...(q.get('season') && { season: +q.get('season'), episode: +q.get('episode') }) };
  const dur = +q.get('dur') || 0;
  const own = skip.tmdbId ? skipTimes.get(skip, dur) : null;
  const db = skip.tmdbId ? await introDb.get(skip, { durationMs: dur * 1000 }).catch(() => null) : null;
  const multi = !own && skip.season >= 0 && multiEpisode(skip);
  const segs = skipTimes.apply(multi ? withoutEnding(db) : db, own);
  const list = segs ? flatten(segs, dur) : [];
  // v=2 (la tele): dice también si manda lo de aquí (medido, o un archivo con dos capítulos), para no preguntar a
  // TheIntroDB por su cuenta
  json(res, 200, q.get('v') === '2' ? { own: !!own || multi, segments: list } : list);
});

route('GET', '/api/media/:id/info', async (req, res, { p, user }) => {
  const f = mediaFile(p.id, user);
  json(res, 200, await media.info(f, rootOf(f.path)));
});
route('GET', '/api/media/:id/file', (req, res, { p, q, user }) => {
  const f = mediaFile(p.id, user);
  const dl = q.get('dl') === '1';
  logAccess(req, res, user, p.id, f, dl ? 'download' : 'play');
  // la web pide guardarlo (Android también manda dl=1, pero guarda él el archivo: la cabecera no le estorba)
  media.sendFile(req, res, f.path, { download: dl });
}, { signed: true });
route('GET', '/api/media/:id/stream', (req, res, { p, q, user }) => {
  const f = mediaFile(p.id, user);
  logAccess(req, res, user, p.id, f, q.get('mode') === 'transcode' ? 'transcode' : 'remux');
  // cada vez que la web vuelve a pedir el flujo: por qué (salto, atasco, corte…) y cuánto tenía cargado por delante
  // («sigue»: lo normal, la web corta cuando tiene bastante cargado y vuelve a pedir desde ahí)
  const why = String(q.get('why') || '').slice(0, 20);
  const range = req.headers.range && !/^bytes=0-$/.test(req.headers.range) ? ' · range ' + String(req.headers.range).slice(0, 40) : '';
  if ((why && why !== 'inicio' && why !== 'sigue') || range) {
    const d = k => String(q.get(k) || '').slice(0, 8);
    console.log(`flujo ${user} · ${titleOf(f)} · ${q.get('mode')} desde ${(+q.get('start') || 0).toFixed(0)} s · ${why || '?'} · tenía ${d('ahead')} s cargados (rs ${d('rs')}, ns ${d('ns')}, err ${d('err')})${range}`);
  }
  return media.sendStream(req, res, f, q, user);
});
route('GET', '/api/media/:id/keyframe', async (req, res, { p, q, user }) => {
  const f = mediaFile(p.id, user);
  json(res, 200, { t: await media.keyframeBefore(f.path, Math.max(0, +q.get('t') || 0)) });
});
route('GET', '/api/media/:id/subs/:key', (req, res, { p, user }) => {
  const f = mediaFile(p.id, user);
  if (!/^[ix]\d{1,3}$/.test(p.key)) throw httpError(400, 'Subtítulo no válido');
  return media.sendSubs(res, f, p.key, rootOf(f.path), path.join(DATA, 'cache', 'subs'));
}, { signed: true });

route('GET', '/api/access', (req, res, { q }) => json(res, 200, access.list({ days: +q.get('days') || 7, user: q.get('user') || '', q: q.get('q') || '', type: q.get('type') || '' })), { admin: true });
// ---------- usuarios (administradores): quién entra y qué puede ver cada uno ----------
function userRow(name) {
  const r = library.ruleView(name);
  return { ...r, items: undefined, count: r.items.length, role: auth.baseRole(name), online: [...clients].some(c => c.user.toLowerCase() === name) };
}
route('GET', '/api/users', (req, res) => {
  const names = [...new Set([...auth.members(), ...auth.sessionUsers(), ...library.knownUsers()])].sort((a, b) => a.localeCompare(b, 'es'));
  json(res, 200, { users: names.map(userRow), groups: auth.groupsActive() ? { admin: auth.adminGroup, user: auth.userGroup } : null,
    sources: library.sources().map(({ key, label }) => ({ key, label })),
    folders: library.privateFolders().map(f => ({ ...f, label: library.folderLabel(f.path) })),
    folderChoices: library.folderChoices().map(p => ({ path: p, label: library.folderLabel(p) })) });
}, { admin: true });
// carpetas privadas: { path, users } la hace privada (o cambia quién la ve) · { path, remove: true } deja de serlo
route('POST', '/api/users/folders', async (req, res, { user }) => {
  const b = await readBody(req, 64 * 1024);
  try { library.setFolder(b); }
  catch (e) { throw httpError(400, e.message); }
  act(req, user, 'folder-access', library.folderLabel(String(b.path || '')), b.remove ? 'Ya no es privada' : `La ven: ${(b.users || []).join(', ') || 'sólo los administradores'}`);
  json(res, 200, { folders: library.privateFolders().map(f => ({ ...f, label: library.folderLabel(f.path) })) });
}, { admin: true });
route('GET', '/api/users/:name', (req, res, { p }) => json(res, 200, { ...library.ruleView(p.name), ...userRow(p.name), items: library.ruleView(p.name).items,
  sources: library.sources().map(({ key, label }) => ({ key, label })),
  privateFolders: library.privateFolders().map(f => ({ path: f.path, label: library.folderLabel(f.path) })) }), { admin: true });
route('POST', '/api/users', async (req, res, { user }) => {
  const b = await readBody(req, 1024 * 1024);
  const name = String(b.name || '').toLowerCase().trim();
  if (!name) throw httpError(400, 'Falta el usuario');
  if (auth.baseRole(name) === 'admin') throw httpError(400, 'A los administradores no se les puede limitar');
  const before = library.ruleView(name);
  try { library.setRule(name, { mode: b.mode, items: b.items, blocked: b.blocked, mod: b.mod, dl: b.dl, tv: b.tv, social: b.social, profiles: b.profiles, folders: b.folders }); }
  catch (e) { throw httpError(400, e.message); }
  const after = library.ruleView(name);
  const MODES = { all: 'Ve todo', except: 'Todo menos lo elegido', only: 'Sólo lo elegido' };
  const label = k => library.sources().find(s => s.key === k)?.label || k;
  const detail = before.blocked !== after.blocked ? (after.blocked ? 'Acceso quitado' : 'Acceso devuelto')
    : before.mod.join() !== after.mod.join() ? (after.mod.length ? 'Moderador de ' + after.mod.map(label).join(', ') : 'Ya no es moderador')
    : before.dl !== after.dl ? (after.dl ? 'Puede descargar con aMule en sus NAS' : 'Ya no puede descargar con aMule')
    : before.tv !== after.tv ? (after.tv ? 'Puede vincular una tele' : 'Ya no puede vincular una tele')
    : before.profiles !== after.profiles ? (after.profiles ? 'Puede ver perfiles de otros' : 'Ya no puede ver perfiles de otros')
    : before.social !== after.social ? (after.social ? 'Puede compartir listas y recomendar' : 'Ya no puede compartir listas ni recomendar')
    : `${MODES[after.mode]}${after.mode === 'all' ? '' : ` (${after.items.length} ${after.items.length === 1 ? 'título' : 'títulos'})`}`;
  act(req, user, 'user-access', name, detail);
  json(res, 200, { ...after, ...userRow(name), items: after.items });
}, { admin: true });

// errores de la interfaz (web, escritorio): se apuntan para poder ver qué le pasó a cada uno
const clientErrors = new Map();   // usuario → { n, from }
route('POST', '/api/log', async (req, res, { user }) => {
  const b = await readBody(req, 16384);
  const now = Date.now();
  const c = clientErrors.get(user);
  const n = c && now - c.from < 60000 ? c.n + 1 : 1;
  clientErrors.set(user, n === 1 ? { n, from: now } : { n, from: c.from });
  // los de extensiones del navegador no son de CineLocal (las versiones anteriores de la web también los mandan)
  const extension = /(chrome|moz|safari(-web)?|ms-browser)-extension:\/\//.test(String(b.stack || ''));
  if (n <= 20 && !extension) act(req, user, 'client-error', b.where, [b.message, b.stack].filter(Boolean).join('\n'));
  json(res, 200, { ok: true });
});

route('GET', '/api/events', (req, res, { user }) => {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.write(': hola\n\n');
  const c = { res, user };
  clients.add(c);
  req.on('close', () => clients.delete(c));
});

function broadcastProgress(user, prog) {
  for (const c of clients) if (c.user === user) c.res.write(`event: progress:updated\ndata: ${JSON.stringify(prog)}\n\n`);
}

function mediaFile(id, user) {
  const f = library.file(id);
  if (!f || !library.canSee(user, id) || !fs.existsSync(f.path)) throw httpError(404, 'No se encuentra el archivo de vídeo');
  return f;
}
/** Título legible de una película, serie o episodio ({ item, episode? }) */
function titleOf(f) {
  const name = library.metadata.data[f.item.id]?.meta?.title || f.item.title;
  const e = f.episode;
  return e ? `${name} · T${e.season}:E${e.episode}` : name;
}
/** El título en el idioma del servidor de lo de la biblioteca con esa clave ('movie:603', 'series:1396', 'id:…') */
function titleByKey(key) {
  const m = /^(movie|series):(\d+)$/.exec(String(key || '')), id = /^id:(.+)$/.exec(String(key || ''))?.[1];
  const it = library.library.data.items.find(i => id ? i.id === id : m && i.type === m[1] && library.metadata.data[i.id]?.tmdbId === +m[2]);
  return it ? titleOf({ item: it }) : null;
}
/** Apunta una acción en el registro de actividad */
function act(req, user, kind, title, detail) {
  access.event(kind, { user, ip: clientIp(req), client: clientOf(req), title, detail });
}
/** Apunta en el registro quién pide este vídeo y cuántos datos se le envían */
function logAccess(req, res, user, id, f, kind) {
  const add = access.touch({ user, ip: clientIp(req), client: clientOf(req), kind, id, title: titleOf(f), file: f.path });
  const write = res.write;
  res.write = function (chunk, ...rest) { if (chunk) add(chunk.length); return write.call(this, chunk, ...rest); };
}
function rootOf(p) {
  return library.roots().find(r => { const rel = path.relative(r, p); return rel && !rel.startsWith('..') && !path.isAbsolute(rel); }) || library.settings.data.libraryPath;
}

// ---------- servidor ----------
const server = http.createServer(async (req, res) => {
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
  if (isHttps(req)) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  // dentro del try: una URL mal codificada («/%E0%A4%A») lanzaría un error que tumbaría el proceso entero
  let pathname = String(req.url || '').split('?')[0], user = null, url;
  try {
    url = new URL(req.url, 'http://x');
    try { pathname = decodeURIComponent(url.pathname); } catch { throw httpError(400, 'Dirección no válida'); }
    user = auth.check(sessionToken(req));
    if (pathname.startsWith('/api/')) {
      // Las peticiones que cambian algo llevan una cabecera propia: otra web no puede enviarla sin permiso (CORS),
      // y la cookie además es SameSite=Strict
      if (req.method !== 'GET' && req.headers['x-cinelocal'] !== '1') throw httpError(403, 'Petición no permitida');
      for (const r of routes) {
        if (r.method !== req.method) continue;
        const m = r.re.exec(pathname);
        if (!m) continue;
        if (!user && r.signed && m.groups?.id) user = auth.checkSigned(m.groups.id, url.searchParams);
        if (!r.public && !user) throw httpError(401, 'Inicia sesión');
        if (user) library.seen(user);
        if (r.admin && !auth.isAdmin(user)) throw httpError(403, 'Sólo un administrador puede hacer esto');
        return await r.handler(req, res, { user, p: m.groups || {}, q: url.searchParams });
      }
      throw httpError(404, 'No existe');
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw httpError(405, 'Método no permitido');
    if (pathname === '/login') return user ? redirect(res, '/') : sendStatic(res, WEB, 'login.html');
    if (pathname.startsWith('/l/')) return sendPublicList(req, res, pathname.slice(3));
    if (pathname.startsWith('/web/')) return sendStatic(res, WEB, pathname.slice(5));
    // sin sesión: a entrar, y después de vuelta a donde iba (/peliculas/…)
    if (!user) return redirect(res, pathname === '/' ? '/login' : '/login?next=' + encodeURIComponent(pathname + url.search));
    // la app es una sola página: cualquier dirección sin extensión (/peliculas, /series/estrenos…) es la app,
    // que mira la dirección y abre lo que toque
    if (pathname === '/' || pathname === '/index.html' || !path.extname(pathname)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
      return res.end(indexHtml());
    }
    return sendStatic(res, RENDERER, pathname.slice(1));
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error(req.method, pathname, e);
    // fallos que ve alguien con sesión: los del servidor, los de acciones y los de vídeo
    if (user && status !== 401 && (status >= 500 || req.method !== 'GET' || pathname.startsWith('/api/media/'))) {
      act(req, user, 'error', `${req.method} ${pathname}`, `${status} · ${e.message}`);
    }
    if (!res.headersSent) json(res, status, { ok: false, error: e.message });
    else res.end();
  }
});

/** Una lista compartida con un enlace: la ve cualquiera que lo tenga, sin sesión (ver listpage.js) */
function sendPublicList(req, res, token) {
  const found = library.publicList(token);
  const host = /^[\w.-]+(:\d+)?$/.test(req.headers.host || '') ? req.headers.host : '';
  // el usuario del NAS no se enseña: sólo el nombre que se haya puesto en su perfil
  const name = found && profiles.raw(found.owner).name;
  const by = name && name.toLowerCase() !== found.owner ? name : '';
  const html = found ? listPage(found.list, { by, base: host && `${isHttps(req) ? 'https' : 'http'}://${host}` }) : missingPage();
  res.writeHead(found ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
  res.end(req.method === 'HEAD' ? undefined : html);
}

function redirect(res, to) { res.writeHead(302, { Location: to }); res.end(); }

server.listen(PORT, HOST, () => {
  console.log(`CineLocal Server ${VERSION} en http://${HOST}:${PORT} · datos en ${DATA} · biblioteca: ${library.roots().join(', ') || '(sin configurar)'}`);
  library.start();
  amule.start();
  backups.start();
  // los premios de la biblioteca: al poco de arrancar y, después, los nuevos y los que toque renovar
  if (process.env.CINELOCAL_AWARDS !== 'off') {
    const warm = async () => { const ok = await library.warmAwards(); setTimeout(warm, ok === false ? 15 * 60e3 : 6 * 3600e3).unref(); };
    setTimeout(warm, 90e3).unref();
    // las galas de esta temporada, al día; y las de otros años, una cada pocos minutos hasta tenerlas todas
    const galas = () => library.galas.warm().catch(e => console.error('Galas:', e.message)).finally(() => setTimeout(galas, 3600e3).unref());
    setTimeout(galas, 60e3).unref();
    const fill = async () => { const more = await library.galas.fill().catch(() => true); setTimeout(fill, more ? 3 * 60e3 : 24 * 3600e3).unref(); };
    setTimeout(fill, 5 * 60e3).unref();
  }
  // de qué país es cada película, para el mapa del perfil
  const places = async () => { const ok = await profiles.warmCountries().catch(() => false); setTimeout(places, ok ? 6 * 3600e3 : 15 * 60e3).unref(); };
  setTimeout(places, 30e3).unref();
});

for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => {
  access.closeIdle(true);
  for (const s of [library.settings, library.library, library.metadata, library.people, library.awards.store, library.galas.store, profiles.countries.store, library.custom, library.entryLang, library.collections, library.rules, library.announcements, auth.store, requests.store, amule.store]) s.flushSync();
  for (const u of library.users.values()) u.flushSync();
  library.history.closeIdle(true);
  wrapped.store.flushSync();
  process.exit(0);
});
