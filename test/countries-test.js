// Mapa del cine: países de cada película y lo que da el perfil: node test/countries-test.js
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { Countries, codesOf } = require('../server/countries');
const { Profiles } = require('../server/profile');
const mem = d => ({ data: d, save() {} });
(async () => {
  assert.deepEqual(codesOf({ origin_country: ['KR'], production_countries: [{ iso_3166_1: 'US' }] }), ['KR'], 'manda el país de origen');
  assert.deepEqual(codesOf({ origin_country: [], production_countries: [{ iso_3166_1: 'ES' }, { iso_3166_1: 'MX' }] }), ['ES', 'MX']);
  assert.deepEqual(codesOf({ origin_country: ['SU', 'RU', 'XC'] }), ['RU', 'CZ'], 'los que ya no existen');
  const made = l => l.map(iso_3166_1 => ({ iso_3166_1 }));
  assert.deepEqual(codesOf({ origin_country: ['US'], original_language: 'es', production_countries: made(['GB', 'US', 'MX']) }), ['US', 'MX'], 'Roma');
  assert.deepEqual(codesOf({ origin_country: ['US'], original_language: 'en', production_countries: made(['US', 'DE']) }), ['US'], 'en inglés, sólo el origen');
  assert.deepEqual(codesOf({ origin_country: ['CA'], original_language: 'fr', production_countries: made(['CA', 'FR']) }), ['CA']);
  assert.deepEqual(codesOf({}), []);
  const err = console.error; console.error = () => {};
  let asked = [], fail = null, now = 0, top = 0;
  const api = { enabled: true, get: async p => { asked.push(p); top = Math.max(top, ++now); await new Promise(r => setTimeout(r, 2)); now--; if (fail) throw new Error(fail); return p === '/movie/9' ? {} : { origin_country: ['FR'] }; } };
  const st = mem({ 1: 'ES,MX' }), c = new Countries(st, () => api);
  assert.deepEqual(c.of(1), ['ES', 'MX']); assert.equal(c.of(2), null);
  const [a, b] = await Promise.all([c.warm([1, 2, 3, 9, 2]), c.warm([4, 5, 6, 7])]);
  assert.ok(a && b); assert.equal(asked.length, 7, 'cada una, una vez'); assert.ok(top <= 4, 'de pocas en pocas');
  assert.deepEqual(c.of(2), ['FR']); assert.deepEqual(c.of(9), [], 'TMDB no lo sabe'); assert.deepEqual(c.missing([1, 2, 9]), []);
  st.data[9] = Date.now() - 31 * 864e5; assert.deepEqual(c.missing([9]), [9], 'se vuelve a mirar al mes');
  fail = 'TMDB 404'; assert.ok(await c.warm([20])); assert.deepEqual(c.of(20), [], 'ya no está en TMDB');
  fail = 'No se pudo conectar'; asked = []; assert.equal(await c.warm([21, 22, 23, 24, 25, 26, 27, 28]), false); assert.ok(asked.length <= 4, 'sin conexión no insiste');
  assert.equal(c.of(21), null); fail = null; asked = []; assert.equal(await c.warm([21]), false); assert.equal(asked.length, 0, 'espera un rato tras fallar');
  assert.equal(await new Countries(mem({}), () => ({ enabled: false })).warm([1]), false, 'sin clave');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-map-')), D = Date.now() - 864e5;
  const fin = (id, at, title) => ({ kind: 'finish', how: 'manual', at, file: '/' + id, key: 'movie:' + id, type: 'movie', title, year: 2000 });
  const events = { ana: [fin(1, D, 'Una'), fin(2, D + 4e6, 'Dos'), { ...fin(3, D + 8e6, 'Serie'), key: 'series:3', type: 'series', season: 1, episode: 1 }], luis: [], eva: [] };
  const lib = { history: { read: u => events[u] || [], nowPlaying: () => null }, knownUsers: () => ['ana', 'luis', 'eva'], canProfiles: u => u !== 'eva', langOf: () => 'es-ES', tmdb: () => ({ enabled: false }),
    ownKeys: () => new Set(['movie:2', 'movie:8', 'movie:10', 'series:3']), tmdbIds: () => new Map([['movie:8', 'x'], ['series:3', 'y']]), user: () => ({ data: {} }) };
  const lb = { snapshot: () => ({ films: [{ tmdbId: 1, title: 'One', watched: true, date: '2020-01-01' }, { tmdbId: 5, title: 'Five', localTitle: 'Cinco', watched: true }, { tmdbId: 6, title: 'Six', watchlist: true }, { title: 'Sin id', watched: true }] }) };
  const p = new Profiles(dir, lib, lb);
  Object.assign(p.countries.store.data, { 1: 'ES,MX', 2: 'ES', 8: 'JP', 10: Date.now() });
  const films = p.seenFilms('ana', lb.snapshot().films);
  assert.deepEqual(films.map(f => f.tmdb), [2, 1, 5], 'cada una una vez, la última primero, sin series ni pendientes');
  assert.deepEqual(p.mapSummary(films), { countries: [{ c: 'ES', n: 2 }, { c: 'MX', n: 1 }], pending: 1 }, 'la coproducción cuenta en los dos');
  const m = p.fullMap('ana', 'ana');
  assert.deepEqual(m.films.map(f => [f.title, f.c.join()]), [['Dos', 'ES'], ['Una', 'ES,MX']]);
  assert.deepEqual(m.library, { 2: ['ES'], 8: ['JP'] }, 'de la biblioteca, las que se sabe');
  assert.equal(p.fullMap('luis', 'ana').library, undefined, 'en el de otro, sólo lo suyo');
  assert.throws(() => p.fullMap('eva', 'ana'), /no existe/); assert.throws(() => p.fullMap('luis', 'eva'), /no existe/);
  let want; p.countries.warm = async ids => { want = ids; return true; }; await p.warmCountries();
  assert.deepEqual([...new Set(want)].sort((x, y) => x - y), [1, 2, 5, 8]);
  console.error = err;
  setTimeout(() => { fs.rmSync(dir, { recursive: true, force: true }); console.log('countries: OK'); }, 400);
})().catch(e => { console.log(e); process.exit(1); });
