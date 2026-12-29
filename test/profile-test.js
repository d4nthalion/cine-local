// Perfil de cada usuario (server/profile.js): node test/profile-test.js
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WatchHistory } = require('../server/history');
const { dayStart } = require('../server/wrapped');
const { Profiles, epLabel } = require('../server/profile');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'profile-'));
const at = (day, h = 21, min = 0) => dayStart(day) + h * 3600e3 + min * 60e3;
const movie = n => ({ file: `/m/${n}.mkv`, item: 'i' + n, key: 'movie:' + n, type: 'movie', title: 'Peli ' + n, year: 2000, poster: 'https://image.tmdb.org/t/p/w500/p' + n + '.jpg', backdrop: null, genres: ['Drama'], directors: [], cast: [], runtime: 100 });
const ep = (s, e) => ({ file: `/s/x/${s}x${e}.mkv`, item: 'sx', key: 'series:77', type: 'series', title: 'Serie X', year: 2020, poster: null, genres: [], cast: [], runtime: 40, season: s, episode: e });

const history = new WatchHistory(dir);
clearInterval(history.timer);
// visto de verdad: un rato (el 25 % de lo que dura) y luego «terminada» (lo terminado sin verlo no cuenta)
const played = (u, at, snap) => { const sec = (snap.runtime || 40) * 15; history.append(u, { kind: 'watch', at: at - sec * 1000, end: at, sec, ...snap }); history.append(u, { kind: 'finish', at, how: 'play', ...snap }); };
const perms = { carlos: true, ana: true, luis: false };
const library = {
  history,
  knownUsers: () => ['carlos', 'ana', 'luis', 'carlos.letterboxd'],
  canProfiles: u => !!perms[String(u).toLowerCase()]
};
const lbFilms = {
  carlos: [
    // la misma que vio en CineLocal el 20: se junta con ella (y le pone la nota)
    { k: 'peli 1|2000', title: 'Peli 1', year: 2000, watched: true, date: '2026-12-20', rating: 4.5, liked: true, tmdbId: 1, poster: null },
    // sólo en Letterboxd, con fecha de este año
    { k: 'otra|1999', title: 'Other', localTitle: 'Otra', year: 1999, watched: true, date: '2026-12-18', rating: 3, tmdbId: 9, poster: 'https://image.tmdb.org/t/p/w500/o.jpg' },
    // vista sin fecha (importada): cuenta en el total, no en lo reciente
    { k: 'vieja|1980', title: 'Vieja', year: 1980, watched: true, date: null, tmdbId: 10 }
  ]
};
const lb = { snapshot: u => ({ user: u === 'carlos' ? 'Danthalion' : '', films: lbFilms[u] || [] }) };

// carlos: una película el 20, una serie en dos días, 3 episodios seguidos el 21, una marcada y desmarcada, y una
// temporada entera marcada de golpe (no es haberla visto ahora)
history.append('carlos', { kind: 'watch', at: at('2026-12-20', 20), end: at('2026-12-20', 21, 40), sec: 6000, ...movie(1) });
history.append('carlos', { kind: 'finish', at: at('2026-12-20', 21, 40), how: 'play', ...movie(1) });
history.append('carlos', { kind: 'finish', at: at('2026-12-20', 21, 45), how: 'manual', ...movie(1) });   // créditos y luego marcada: una vez
for (let e = 1; e <= 3; e++) played('carlos', at('2026-12-21', 20, e * 40), { ...ep(1, e) });
played('carlos', at('2026-12-22', 20), { ...ep(1, 4) });
history.append('carlos', { kind: 'finish', at: at('2026-12-22', 23), how: 'manual', ...movie(2) });
history.append('carlos', { kind: 'unmark', at: at('2026-12-22', 23, 1), file: movie(2).file });
for (let e = 1; e <= 20; e++) history.append('carlos', { kind: 'finish', at: at('2026-12-22', 10, e), how: 'manual', ...ep(2, e) });
// la volvió a ver (otra vez) el 23
played('carlos', at('2026-12-23', 18), { ...movie(1) });

const pf = new Profiles(dir, library, lb);
const now = at('2026-12-23', 22);

// ---- permisos: el propio siempre; el de otro, si los dos tienen lo social; los que no existen, no
assert.ok(pf.canSee('luis', 'luis'));
assert.ok(pf.canSee('carlos', 'ana'));
assert.ok(!pf.canSee('carlos', 'luis'), 'luis no tiene el permiso');
assert.ok(!pf.canSee('luis', 'carlos'), 'sin permiso no ve a nadie');
assert.ok(!pf.canSee('carlos', 'nadie'));
assert.ok(!pf.canSee('carlos', 'carlos.letterboxd'));
assert.deepStrictEqual(pf.people('carlos').map(p => p.user), ['ana']);
assert.deepStrictEqual(pf.peopleNow('carlos').map(p => p.user), ['ana']);
assert.deepStrictEqual(pf.people('luis'), []);
assert.throws(() => pf.view('luis', 'carlos'), /no lo puedes ver/);

// ---- lo último visto
const v = pf.view('carlos', 'carlos', now);
assert.ok(v.mine);
assert.strictEqual(v.letterboxd, 'Danthalion', 'el usuario de Letterboxd, si no ha puesto otro');
const r = v.recent;
assert.deepStrictEqual(r.map(x => x.title), ['Peli 1', 'Serie X', 'Serie X', 'Peli 1'], 'sólo lo visto en CineLocal (Otra, sólo en Letterboxd, no)');
assert.ok(r[0].rewatch, 'la segunda vez sale como «otra vez»');
assert.ok(!r[3].rewatch);
assert.strictEqual(r[3].rating, 4.5, 'la nota de Letterboxd del mismo día');
assert.ok(r[3].liked);
assert.strictEqual(r[1].label, 'T1 · E4');
assert.strictEqual(r[2].label, 'T1 · E1–E3');
assert.strictEqual(r[2].episodes, 3);
assert.ok(!r.some(x => x.key === 'movie:2'), 'lo desmarcado justo después no sale');
assert.ok(!r.some(x => x.label?.startsWith('T2')), 'lo marcado de golpe no sale');

// ---- cifras
const st = v.stats;
assert.strictEqual(st.year, 2026);
assert.strictEqual(st.movies, 2, 'Peli 1 (CineLocal) y Otra (sólo en Letterboxd)');
assert.strictEqual(st.episodes, 4);
assert.strictEqual(st.total, 3, 'Peli 1, Otra y Vieja, sin repetir');
assert.strictEqual(st.streak, 4, 'del 20 al 23 (el 19 no vio nada, así que el 18 de Letterboxd no suma)');
assert.strictEqual(st.hours, 3, '165 min: los 100 de la película (lo marcado a mano después no suma lo ya visto) y los ratos de los episodios y de volver a verla');

// ---- extras: el año día a día, logros, lo que está viendo, sus Wrapped (sólo el propio) y la afinidad (sólo el de otro)
assert.strictEqual(v.days.minutes['2026-12-20'], 100);
assert.strictEqual(v.days.minutes['2026-12-18'], 100, 'lo de Letterboxd con fecha, sin minutos: como una película');
const ach = Object.fromEntries(v.achievements.map(a => [a.id, a]));
assert.ok(!ach['films-10'].got && ach['films-10'].have === 3, '3 películas (Peli 1, Otra y Vieja) de 10');
assert.ok(ach['classic'].got === false);
assert.ok(ach['night'].got === false);
assert.ok(ach['year-52'].have >= 2 && !ach['year-52'].got && !ach['xmas'].got && !ach['silent'].got, 'logros nuevos');
assert.strictEqual(new Set(v.achievements.map(a => a.id)).size, v.achievements.length, 'sin repetir');
assert.strictEqual(v.watching, null, 'no está reproduciendo nada');
assert.deepStrictEqual(v.wrapped, []);
assert.strictEqual(v.affinity, undefined);
played('ana', at('2026-12-01'), { ...movie(1) });
played('ana', at('2026-12-02'), { ...movie(7) });
const va = pf.view('carlos', 'ana', now);
assert.strictEqual(va.affinity.common, 1);
assert.strictEqual(va.affinity.pct, Math.round(100 / Math.sqrt(3 * 2)), 'Peli 1 en común: carlos 3 (1, 9, 10), ana 2 (1, 7)');
assert.strictEqual(va.wrapped, undefined, 'los Wrapped de otro no se enseñan');
history.append('carlos', { kind: 'watch', at: at('2026-12-23', 20), end: at('2026-12-23', 20, 30), sec: 1800, ...ep(1, 5) });
// una película terminada y los créditos que siguen contando después: no la está viendo
history.append('carlos', { kind: 'watch', at: at('2026-12-23', 20, 40), end: at('2026-12-23', 21, 50), sec: 4200, ...movie(3) });
history.append('carlos', { kind: 'finish', at: at('2026-12-23', 21, 50), how: 'play', ...movie(3) });
history.append('carlos', { kind: 'watch', at: at('2026-12-23', 21, 50) + 11e3, end: at('2026-12-23', 21, 56), sec: 334, ...movie(3) });
history.append('carlos', { kind: 'watch', at: at('2026-12-23', 21, 58), end: at('2026-12-23', 21, 59), sec: 60, ...movie(4) });
history.append('carlos', { kind: 'watch', at: at('2026-12-23', 21, 59), end: at('2026-12-23', 22), sec: 60, ...movie(4) });
// lo que está viendo: sólo lo que se reproduce en ese momento
const w = (t = now) => pf.view('carlos', 'carlos', t).watching;
assert.strictEqual(w(), null, 'lo que dejó a medias hace un minuto, no');
const tick = (pos, t) => history.progress('carlos', { ...ep(1, 5) }, pos, { now: t });
tick(100, now); assert.strictEqual(w(), null, 'recién abierto, todavía no');
tick(110, now + 10e3); assert.strictEqual(w(now + 12e3).label, 'T1 · E5', 'reproduciendo');
assert.ok(!pf.watching('ana', now + 12e3), 'cada uno, lo suyo');
tick(110, now + 20e3); tick(110, now + 30e3); tick(110, now + 41e3); assert.strictEqual(w(now + 41e3), null, 'en pausa, no (aunque el reproductor siga avisando)');
tick(118, now + 51e3); assert.ok(w(now + 52e3), 'al seguir, otra vez'); assert.strictEqual(w(now + 82e3), null, 'cerrado, no');
history.open.clear();
// abrir el archivo y que la app la dé por terminada sin verla (Ran, 14-12): ni en lo reciente ni en las cifras
const before = pf.view('carlos', 'carlos', now);
history.append('carlos', { kind: 'finish', at: at('2026-12-23', 21, 59), how: 'play', ...movie(11) });
const after = pf.view('carlos', 'carlos', now);
assert.ok(!after.recent.some(o => o.key === 'movie:11'), 'terminada sin un segundo visto: no sale');
assert.strictEqual(after.stats.movies, before.stats.movies);

// ---- guardar: nombre, frase, Letterboxd, favoritas con huecos, sin repetir, y la 5.ª casilla
const fav = (n, extra = {}) => ({ tmdb: n, title: 'F' + n, year: 1990 + n, poster: 'https://image.tmdb.org/t/p/w500/f' + n + '.jpg', ...extra });
pf.update('Carlos', { name: '  Carlos   B. ', bio: 'Kurosawa\nante todo', letterboxd: 'https://letterboxd.com/danthalion/films/' });
pf.update('carlos', { movies: [fav(1), null, fav(3), fav(1), fav(5), fav(6)] });
let raw = pf.raw('carlos');
assert.strictEqual(raw.name, 'Carlos B.');
assert.strictEqual(raw.bio, 'Kurosawa ante todo');
assert.strictEqual(raw.letterboxd, 'danthalion');
assert.deepStrictEqual(raw.movies.map(e => e && e.key), ['movie:1', null, 'movie:3', null, 'movie:5'], 'huecos respetados, la repetida fuera, como mucho 5');
pf.update('carlos', { movies5: true });
assert.ok(pf.raw('carlos').movies5);
pf.update('carlos', { movies5: false });
assert.strictEqual(pf.raw('carlos').movies.length, 4, 'al volver a 4 se quita la 5.ª');
assert.strictEqual(pf.raw('carlos').movies[3], null);
// una imagen que no es de TMDB ni subida: no
assert.throws(() => pf.update('carlos', { backdrop: 'https://evil.example/x.jpg' }), /Imagen no válida/);
assert.throws(() => pf.update('carlos', { photo: '/api/collection-image/aaaaaaaaaaaaaaaaaaaaaaaa.jpg' }), /Imagen no válida/, 'una subida que no es la suya');
pf.update('carlos', { backdrop: 'https://image.tmdb.org/t/p/w1280/b.jpg', series: [{ tmdb: 77, title: 'Serie X', poster: 'javascript:alert(1)' }] });
raw = pf.raw('carlos');
assert.strictEqual(raw.backdrop, 'https://image.tmdb.org/t/p/w1280/b.jpg');
assert.strictEqual(raw.series[0].key, 'series:77');
assert.strictEqual(raw.series[0].poster, null);
assert.throws(() => pf.update('carlos', { letterboxd: 'no vale con espacios' }), /Letterboxd/);
// foto subida, y quitarla borra el archivo
pf.setImage('carlos', 'photo', Buffer.from([0xff, 0xd8, 0xff, 0]), 'jpg');
const photo = pf.raw('carlos').photo;
assert.match(photo, /^\/api\/collection-image\/[a-f0-9]{24}\.jpg$/);
const file = path.join(dir, 'collection-images', photo.split('/').pop());
assert.ok(fs.existsSync(file));
pf.update('carlos', { photo: photo });   // la suya sí vale (no cambia nada)
pf.update('carlos', { photo: '' });
assert.strictEqual(pf.raw('carlos').photo, undefined);
setTimeout(() => {
  assert.ok(!fs.existsSync(file), 'la foto quitada se borra');
  assert.deepStrictEqual(pf.card('CARLOS'), { user: 'carlos', name: 'Carlos B.', photo: null });
  assert.deepStrictEqual(pf.card('ana'), { user: 'ana', name: 'ana', photo: null });
  assert.strictEqual(epLabel([{ season: 1, episode: 9 }, { season: 2, episode: 1 }]), 'T1 E9 – T2 E1');
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('profile-test: OK');
}, 100);
