// Notas de películas y series (server/ratings.js) y el ranking del perfil: node test/ratings-test.js
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { cleanRating, setRating } = require('../server/ratings');
const { WatchHistory } = require('../server/history');
const { Profiles } = require('../server/profile');

// estrellas: de ½ en ½ hasta 5 → ×20
assert.deepStrictEqual(cleanRating({ mode: 'stars', stars: 4.5 }), { mode: 'stars', stars: 4.5, v: 90 });
assert.strictEqual(cleanRating({ mode: 'stars', stars: 3.7 }).stars, 3.5, 'al medio más cercano');
assert.throws(() => cleanRating({ mode: 'stars', stars: 0 }), /½ a 5/);
assert.throws(() => cleanRating({ mode: 'stars', stars: 6 }), /½ a 5/);
// de 0 a 100
assert.deepStrictEqual(cleanRating({ mode: 'score', score: 87.4 }), { mode: 'score', score: 87, v: 87 });
assert.strictEqual(cleanRating({ mode: 'score', score: 0 }).v, 0, 'un 0 vale');
assert.throws(() => cleanRating({ mode: 'score', score: 101 }), /0 a 100/);
// detallada: 50 % personal y 50 % la media de los aspectos valorados (los demás no cuentan)
const d = cleanRating({ mode: 'detail', personal: 9, aspects: { direccion: 10, guion: 8, musica: 6, inventado: 1, montaje: null } });
assert.deepStrictEqual(d.aspects, { direccion: 10, guion: 8, musica: 6 });
assert.strictEqual(d.mean, 8);
assert.strictEqual(d.v, 85, '5 × 9 + 5 × 8');
assert.strictEqual(cleanRating({ mode: 'detail', personal: 7.5 }).v, 75, 'sin aspectos, sólo la personal');
assert.throws(() => cleanRating({ mode: 'detail', personal: 7, aspects: { guion: 11 } }), /0 a 10/);
assert.throws(() => cleanRating({ mode: 'raro' }), /no válida/);

// poner, cambiar (se queda el título si no llega) y quitar
let r = setRating({}, 'movie:603', { mode: 'stars', stars: 5 }, 1, { title: 'Matrix', year: 1999, poster: 'https://image.tmdb.org/t/p/w342/m.jpg' });
r = setRating(r, 'movie:603', { mode: 'score', score: 93 }, 2);
assert.deepStrictEqual(r['movie:603'], { mode: 'score', score: 93, v: 93, at: 2, t: { title: 'Matrix', year: 1999, poster: 'https://image.tmdb.org/t/p/w342/m.jpg' } });
r = setRating(r, 'series:1399', { mode: 'stars', stars: 4 }, 3, { title: 'Juego de tronos', poster: 'javascript:x' });
assert.strictEqual(r['series:1399'].t.poster, null, 'sólo carátulas de TMDB');
assert.throws(() => setRating(r, 'movie:abc', { mode: 'stars', stars: 4 }), /Título no válido/);
r = setRating(r, 'series:1399', null);
assert.deepStrictEqual(Object.keys(r), ['movie:603']);

// ranking del perfil: las de CineLocal y, de lo que no ha puntuado aquí, las de Letterboxd, de mejor a peor
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ratings-'));
const history = new WatchHistory(dir);
clearInterval(history.timer);
// visto de verdad: un rato (el 25 % de lo que dura) y luego «terminada» (lo terminado sin verlo no cuenta)
const played = (u, at, snap) => { const sec = (snap.runtime || 40) * 15; history.append(u, { kind: 'watch', at: at - sec * 1000, end: at, sec, ...snap }); history.append(u, { kind: 'finish', at, how: 'play', ...snap }); };
const ratings = { ...r, 'movie:238': { mode: 'stars', stars: 3, v: 60, at: 5, t: { title: 'El padrino', year: 1972 } } };
const library = { history, knownUsers: () => ['carlos'], canProfiles: () => true, user: () => ({ data: { ratings } }) };
const lb = [
  { k: 'a', title: 'The Matrix', watched: true, rating: 2, tmdbId: 603 },          // ya puntuada aquí: manda la de CineLocal
  { k: 'b', title: 'Heat', localTitle: 'Heat', watched: true, rating: 4.5, tmdbId: 949, liked: true },
  { k: 'c', title: 'Sin nota', watched: true, rating: null, tmdbId: 1 }
];
const pf = new Profiles(dir, library, { snapshot: () => ({ user: '', films: lb }) });
const rk = pf.view('carlos', 'carlos').ranking;
assert.deepStrictEqual(rk.map(x => [x.title, x.v, x.from]), [['Matrix', 93, 'cinelocal'], ['Heat', 90, 'letterboxd'], ['El padrino', 60, 'cinelocal']]);

// los empates se ordenan a mano (en estrellas empatan 93 y 90: se ven iguales) y lo nuevo va detrás
assert.throws(() => pf.update('carlos', { rankTie: ['movie:949', 'movie:238'] }), /misma nota/);
assert.throws(() => pf.update('carlos', { rankTie: [] }), /misma nota/);
pf.update('carlos', { rankTie: ['movie:949', 'movie:603'] });
const order = () => pf.fullRanking('carlos', 'carlos').ranking.map(x => x.key).join();
assert.strictEqual(order(), 'movie:949,movie:603,movie:238');
ratings['movie:7'] = { mode: 'stars', stars: 4.5, v: 90, at: 9e15, t: { title: 'Nueva' } };
assert.strictEqual(order(), 'movie:949,movie:603,movie:7,movie:238');
// si cambia de nota, deja de contar el orden que tenía en la otra
ratings['movie:949'] = { mode: 'stars', stars: 5, v: 100, at: 1, t: { title: 'Heat' } };
ratings['movie:238'] = { ...ratings['movie:238'], v: 90 };
assert.strictEqual(order(), 'movie:949,movie:603,movie:7,movie:238');
// sólo salen los que elige; al quitarlos todos, otra vez sus mejores notas
pf.update('carlos', { rankPicks: ['movie:238', 'movie:949', 'movie:nada', 7] });
assert.strictEqual(order(), 'movie:949,movie:238');
assert.strictEqual(pf.fullRanking('carlos', 'carlos').all.length, 4);
assert.ok(pf.view('carlos', 'carlos').rankPicked && pf.view('carlos', 'carlos').ranking.length === 2);
assert.ok(!('all' in pf.fullRanking('otro', 'carlos')), 'a los demás no se les da todo lo que tiene nota');
pf.update('carlos', { rankPicks: [] });
assert.strictEqual(pf.view('carlos', 'carlos').ranking.length, 4);
delete ratings['movie:7']; delete ratings['movie:949'];

// en lo visto hace poco, su nota
played('carlos', Date.now() - 3600e3, { file: '/m.mkv', item: 'i', key: 'movie:603', type: 'movie', title: 'Matrix', year: 1999 });
assert.strictEqual(pf.view('carlos', 'carlos').recent[0].score, 93);

fs.rmSync(dir, { recursive: true, force: true });
console.log('ratings-test: OK');
