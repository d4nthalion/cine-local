// Prueba del historial (server/history.js) y del Wrapped (server/wrapped.js): node test/wrapped-test.js
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WatchHistory } = require('../server/history');
const { Wrapped, compute, dayStart, parts, defaultPublish } = require('../server/wrapped');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wrapped-'));
const at = (day, h = 21, min = 0) => dayStart(day) + h * 3600e3 + min * 60e3;
const movie = (n, extra = {}) => ({ file: `/m/${n}.mkv`, item: 'i' + n, key: 'movie:' + n, type: 'movie', title: 'Peli ' + n, year: 1980 + n, poster: `https://p/${n}.jpg`, genres: ['Drama'], directors: [{ id: 7, name: 'Directora' }], cast: [{ id: 1, name: 'Actor' }], runtime: 100, ...extra });
const ep = (s, e, extra = {}) => ({ file: `/s/mob/${s}x${e}.mkv`, item: 'mob', key: 'series:99', type: 'series', title: 'MobLand', year: 2025, poster: 'https://p/mob.jpg', genres: ['Crimen'], creators: '', cast: [{ id: 2, name: 'Tom' }], runtime: 50, season: s, episode: e, ...extra });

// ---------- fechas en la hora de España ----------
assert.strictEqual(new Date(dayStart('2026-12-01')).toISOString(), '2026-11-30T23:00:00.000Z');
assert.strictEqual(new Date(dayStart('2027-07-01')).toISOString(), '2027-06-30T22:00:00.000Z');
assert.strictEqual(parts(at('2027-03-10', 23, 30)).h, 23);
assert.strictEqual(defaultPublish('2026-12-01'), '2027-12-01');
assert.strictEqual(defaultPublish('2027-11-25'), '2028-12-01');   // empezada tarde: no sale a la semana

// ---------- historial: sólo cuenta lo que avanza al ritmo de la reproducción ----------
{
  const h = new WatchHistory(path.join(dir, 'h1'));
  clearInterval(h.timer);
  const t0 = at('2026-12-02');
  const snap = movie(1);
  h.progress('Ana', snap, 0, { client: 'Web', now: t0 });
  for (let i = 1; i <= 30; i++) h.progress('Ana', snap, i * 10, { now: t0 + i * 10e3 });     // 5 minutos viendo
  h.progress('Ana', snap, 3000, { now: t0 + 310e3 });                                       // salto hacia delante: no cuenta
  h.progress('Ana', snap, 3010, { now: t0 + 320e3 });
  assert.ok(h.playing('ana', snap.file, t0 + 330e3));
  h.finish('Ana', snap, 'play');
  const evs = h.read('ana');
  assert.deepStrictEqual(evs.map(e => e.kind), ['watch', 'finish']);
  assert.strictEqual(evs[0].sec, 310);
  assert.strictEqual(evs[0].client, 'Web');
  assert.strictEqual(evs[1].how, 'play');
  // pausa de más de 10 minutos: otro rato
  h.progress('Ana', snap, 0, { now: t0 + 3600e3 });
  assert.ok(!h.playing('ana', snap.file, t0 + 3600e3 + 11 * 60e3));
}

// ---------- el cálculo ----------
{
  const E = [];
  const watch = (snap, start, min, client = 'Android TV') => E.push({ kind: 'watch', at: start, end: start + min * 60e3, sec: min * 60, client, ...snap });
  const finish = (snap, when, how = 'play', extra = {}) => E.push({ kind: 'finish', at: when, how, ...extra, ...snap });
  // dos películas vistas en CineLocal, una de ellas dos veces
  watch(movie(1), at('2026-12-02'), 100); finish(movie(1), at('2026-12-02', 22, 40));
  watch(movie(1), at('2027-02-02'), 100); finish(movie(1), at('2027-02-02', 22, 40));
  watch(movie(2), at('2026-12-03', 1), 100, 'Web'); finish(movie(2), at('2026-12-03', 2, 40));
  // MobLand con la cuenta del padre: marcados a mano uno a uno (cuentan, con lo que dura cada episodio)
  for (let e = 1; e <= 4; e++) finish(ep(1, e), at('2026-12-04', 19 + e), 'manual', { batch: 1 });
  // créditos y luego marcarlo: es una vez
  finish(movie(2), at('2026-12-03', 3), 'manual', { batch: 1 });
  // marcado sin querer y desmarcado al momento: no cuenta
  finish(movie(3), at('2026-12-05', 12), 'manual', { batch: 1 });
  E.push({ kind: 'unmark', at: at('2026-12-05', 12, 1), file: movie(3).file });
  // lo de Letterboxd nunca cuenta
  finish(movie(4), at('2026-12-05', 13), 'letterboxd');
  // ponerse al día de golpe: 15 películas en unos minutos
  for (let i = 10; i < 25; i++) finish(movie(i), at('2026-12-06', 10, i - 10), 'manual', { batch: 1 });
  E.sort((a, b) => a.at - b.at);

  const r = compute(E);
  assert.strictEqual(r.bulk, 15);
  assert.strictEqual(r.totals.movies, 2);
  assert.strictEqual(r.totals.movieViews, 3);
  assert.strictEqual(r.totals.episodes, 4);
  assert.strictEqual(r.totals.series, 1);
  assert.strictEqual(r.totals.minutes, 300 + 4 * 50);
  assert.deepStrictEqual(r.topMovies.map(m => [m.title, m.views]), [['Peli 1', 2], ['Peli 2', 1]]);
  assert.strictEqual(r.rewatch.title, 'Peli 1');
  assert.strictEqual(r.topSeries[0].title, 'MobLand');
  assert.strictEqual(r.topSeries[0].episodes, 4);
  assert.strictEqual(r.binge.episodes, 4);
  assert.strictEqual(r.directors[0].name, 'Directora');
  assert.strictEqual(r.directors[0].count, 2);
  assert.strictEqual(r.streak.days, 3);            // del 2 al 4 de diciembre
  assert.deepStrictEqual(r.clients.map(c => c.name), ['Android TV', 'Web']);
  assert.strictEqual(r.genres[0].name, 'Drama');
  assert.strictEqual(r.hours[21] > 0, true);
  assert.ok(r.oldest.year === 1981);
  // los marcados a mano no cuentan en las horas del día (no se sabe cuándo se vieron)
  assert.strictEqual(r.hours.reduce((a, b) => a + b, 0), 300);

  // contando también lo marcado de golpe
  const all = compute(E, { includeBulk: true });
  assert.strictEqual(all.totals.movies, 17);
  assert.strictEqual(all.totals.minutes, 500 + 15 * 100);

  // sin nada
  assert.ok(compute([]).empty);
}

// ---------- temporadas ----------
{
  const data = path.join(dir, 'srv');
  const prefs = {};
  const history = new WatchHistory(data);
  clearInterval(history.timer);
// visto de verdad: un rato (el 25 % de lo que dura) y luego «terminada» (lo terminado sin verlo no cuenta)
const played = (u, at, snap) => { const sec = (snap.runtime || 40) * 15; history.append(u, { kind: 'watch', at: at - sec * 1000, end: at, sec, ...snap }); history.append(u, { kind: 'finish', at, how: 'play', ...snap }); };
  const library = {
    history,
    knownUsers: () => ['ana', 'luis'],
    user: n => prefs[n] || (prefs[n] = { data: { prefs: {} }, save() {} })
  };
  history.append('ana', { kind: 'watch', at: at('2026-12-02'), end: at('2026-12-02', 22, 40), sec: 6000, ...movie(1) });
  history.append('ana', { kind: 'finish', at: at('2026-12-02', 22, 40), how: 'play', ...movie(1) });
  played('ana', at('2027-12-02'), { ...movie(2) });   // ya en la siguiente

  const w = new Wrapped(data, library);
  clearInterval(w.timer);
  const [s] = w.seasons;
  assert.deepStrictEqual([s.start, s.end, s.publishAt, w.status(s)], ['2026-12-01', null, '2027-12-01', 'counting']);
  assert.match(s.name, /2027/);
  // los administradores la ven mientras cuenta; los demás no tienen nada publicado
  assert.strictEqual(w.stats(s, 'ana').totals.movies, 1);   // mientras cuenta, hasta ahora
  assert.deepStrictEqual(w.mine('ana'), []);
  assert.throws(() => w.op({ op: 'start' }), /Ya hay una temporada contando/);
  assert.throws(() => w.op({ op: 'build', id: s.id }), /Cierra antes/);

  // cerrar el contador el 20 de noviembre, construir y publicar
  w.op({ op: 'close', id: s.id, end: '2027-11-20' });
  assert.strictEqual(w.stats(s, 'ana').totals.movies, 1);
  w.op({ op: 'build', id: s.id });
  assert.strictEqual(w.status(s), 'built');
  assert.deepStrictEqual(w.users(s).map(u => u.name), ['ana']);   // luis no ha visto nada
  assert.ok(!fs.existsSync(w.fileOf(s, 'luis')));
  w.op({ op: 'publish', id: s.id });
  assert.strictEqual(w.mine('ana').length, 1);
  assert.strictEqual(w.mine('ana')[0].seen, false);
  assert.deepStrictEqual(w.mine('luis'), []);
  w.seen('ana', s.id);
  assert.strictEqual(w.mine('ana')[0].seen, true);
  assert.throws(() => w.op({ op: 'build', id: s.id }), /publicada/);

  // la siguiente no empieza sola: con «Comenzar temporada», y no antes del cierre de la anterior
  assert.throws(() => w.op({ op: 'start', start: '2027-11-01' }), /No puede empezar antes/);
  const n = w.op({ op: 'start', start: '2027-12-01' });
  assert.strictEqual(n.publishAt, '2028-12-01');
  assert.ok(w.stats(n, 'ana').empty);   // lo de diciembre de 2027 aún no ha pasado

  // se publica sola llegada la fecha (cerrándola ese día)
  w.op({ op: 'edit', id: n.id, publishAt: '2028-01-01' });
  w.tick(dayStart('2028-01-01') + 1000);
  assert.strictEqual(n.end, '2028-01-01');
  assert.ok(n.publishedAt);
  assert.strictEqual(w.mine('ana')[0].id, n.id);
}

fs.rmSync(dir, { recursive: true, force: true });
console.log('wrapped-test: OK');
