// Qué cuenta para cada uno en el Wrapped (server/wrapped.js, op «adjust»): node test/wrapped-adjust-test.js
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WatchHistory } = require('../server/history');
const { Wrapped, dayStart } = require('../server/wrapped');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wrapped-adj-'));
const at = (day, h = 21, min = 0) => dayStart(day) + h * 3600e3 + min * 60e3;
const ep = (s, e) => ({ file: `/s/mob/${s}x${e}.mkv`, item: 'mob', key: 'series:99', type: 'series', title: 'MobLand', year: 2025, poster: 'https://p/mob.jpg', genres: ['Crimen'], cast: [], runtime: 50, season: s, episode: e });
const movie = n => ({ file: `/m/${n}.mkv`, item: 'i' + n, key: 'movie:' + n, type: 'movie', title: 'Peli ' + n, year: 2000, poster: null, genres: ['Drama'], directors: [], cast: [], runtime: 100 });

const history = new WatchHistory(dir);
clearInterval(history.timer);
// visto de verdad: un rato (el 25 % de lo que dura) y luego «terminada» (lo terminado sin verlo no cuenta)
const played = (u, at, snap) => { const sec = (snap.runtime || 40) * 15; history.append(u, { kind: 'watch', at: at - sec * 1000, end: at, sec, ...snap }); history.append(u, { kind: 'finish', at, how: 'play', ...snap }); };
const library = { history, knownUsers: () => ['carlos', 'familia'], user: () => ({ data: { prefs: {} }, save() {} }) };

// carlos marca a mano la temporada 1 entera (10 episodios, no llega a «de golpe») y ve una película
for (let e = 1; e <= 10; e++) history.append('carlos', { kind: 'finish', at: at('2026-12-07', 12, e), how: 'manual', ...ep(1, e) });
history.append('carlos', { kind: 'watch', at: at('2026-12-03'), end: at('2026-12-03', 22, 40), sec: 6000, ...movie(1) });
history.append('carlos', { kind: 'finish', at: at('2026-12-03', 22, 40), how: 'play', ...movie(1) });
// la temporada 2 la ve con el usuario «familia», que además ve otra cosa
for (let e = 1; e <= 3; e++) {
  history.append('familia', { kind: 'watch', at: at('2026-12-0' + (e + 3)), end: at('2026-12-0' + (e + 3), 21, 50), sec: 3000, ...ep(2, e) });
  history.append('familia', { kind: 'finish', at: at('2026-12-0' + (e + 3), 21, 50), how: 'play', ...ep(2, e) });
}
played('familia', at('2026-12-05', 18), { ...movie(2) });
// carlos marca sin querer dos episodios de la temporada 2 y los desmarca: ni cuentan ni salen en la lista
for (let e = 1; e <= 2; e++) history.append('carlos', { kind: 'finish', at: at('2026-12-07', 13, e), how: 'manual', ...ep(2, e) });
for (let e = 1; e <= 2; e++) history.append('carlos', { kind: 'unmark', at: at('2026-12-07', 13, 5 + e), file: ep(2, e).file });

const w = new Wrapped(dir, library);
clearInterval(w.timer);
const [s] = w.seasons;

let r = w.stats(s, 'carlos');
assert.strictEqual(r.totals.episodes, 10);
assert.strictEqual(r.totals.movies, 1);

// lo que tiene: la serie con su temporada 1 y la película
const t = w.titles(s, 'carlos');
assert.deepStrictEqual(t.titles.map(x => x.key).sort(), ['movie:1', 'series:99']);
assert.deepStrictEqual(t.titles.find(x => x.key === 'series:99').seasons, [{ season: 1, episodes: 10 }]);
assert.deepStrictEqual(w.others('carlos'), ['familia']);
assert.deepStrictEqual(w.titles(s, 'familia', { adjust: false }).titles.find(x => x.key === 'series:99').seasons, [{ season: 2, episodes: 3 }]);

// quitar la temporada 1 y sumar la 2 vista por «familia» (sólo esa serie, no su película)
w.op({ op: 'adjust', id: s.id, user: 'Carlos', exclude: ['series:99#1', 'no vale'], borrow: [{ from: 'familia', key: 'series:99', season: 2, title: 'MobLand' }, { from: 'carlos', key: 'movie:1' }] });
assert.deepStrictEqual(s.adjust.carlos.exclude, ['series:99#1']);
assert.strictEqual(s.adjust.carlos.borrow.length, 1, 'no se suma de sí mismo');
r = w.stats(s, 'carlos');
assert.strictEqual(r.totals.episodes, 3);
assert.strictEqual(r.totals.movies, 1, 'la película de familia no se suma');
assert.strictEqual(r.topSeries[0].episodes, 3);
assert.strictEqual(r.totals.minutes, 100 + 150);
// a «familia» no se le quita nada
assert.strictEqual(w.stats(s, 'familia').totals.episodes, 3);
// lo guardado se ve al volver a abrirlo; la lista de títulos sigue mostrando lo suyo sin ajustes
const t2 = w.titles(s, 'carlos');
assert.deepStrictEqual(t2.exclude, ['series:99#1']);
assert.strictEqual(t2.borrow[0].episodes, 3);
assert.strictEqual(t2.titles.find(x => x.key === 'series:99').seasons[0].episodes, 10);
assert.strictEqual(w.users(s).find(u => u.name === 'carlos').adjusted, 2);

// quitar un título entero
w.op({ op: 'adjust', id: s.id, user: 'carlos', exclude: ['movie:1', 'series:99#1'], borrow: s.adjust.carlos.borrow });
assert.strictEqual(w.stats(s, 'carlos').totals.movies, 0);

// ya construida: se rehace la suya al cambiarlo
w.op({ op: 'close', id: s.id, end: '2027-11-20' });
w.op({ op: 'build', id: s.id });
assert.strictEqual(w.stats(s, 'carlos').totals.episodes, 3);
w.op({ op: 'adjust', id: s.id, user: 'carlos', exclude: [], borrow: [] });
assert.ok(!s.adjust.carlos);
assert.strictEqual(w.stats(s, 'carlos').totals.episodes, 10);
assert.strictEqual(w.stats(s, 'carlos').totals.movies, 1);

w.store.flushSync();
console.log('wrapped-adjust-test: OK');
process.exit(0);
