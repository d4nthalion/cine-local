// Próximos episodios de las series en emisión (metadata.js tv, library.js refreshAiring): node test/airing-test.js
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Library } = require('../server/library');

const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const ep = (n, d) => ({ episode_number: n, name: 'Episodio ' + n, air_date: d });
// 1: a media temporada · 2: con la siguiente temporada anunciada · 3: terminada
const SHOWS = {
  1: { name: 'Magos', status: 'Returning Series', next_episode_to_air: { season_number: 1, episode_number: 2 }, seasons: { 1: [ep(1, day(-3)), ep(2, day(4)), ep(3, day(11))] } },
  2: { name: 'Naves', status: 'Returning Series', next_episode_to_air: { season_number: 2, episode_number: 1 }, seasons: { 1: [ep(1, day(-400))], 2: [ep(1, day(30)), ep(2, day(37))] } },
  3: { name: 'Barcos', status: 'Ended', last_air_date: '2001-02-02', seasons: { 1: [ep(1, '2001-01-01')] } }
};
let calls = [], broken = null;
const fakeFetch = async url => {
  const u = new URL(url), p = u.pathname.replace('/3', '');
  calls.push(p);
  let body = {}, m;
  if (p === '/search/tv') body = { results: Object.entries(SHOWS).filter(([, s]) => s.name.toLowerCase() === u.searchParams.get('query').toLowerCase()).map(([id, s]) => ({ id: +id, name: s.name, original_name: s.name, first_air_date: '2001-01-01', vote_count: 900 })) };
  else if ((m = /^\/tv\/(\d+)\/season\/(\d+)$/.exec(p))) {
    if (broken === p) throw new Error('corte');
    body = { name: 'Temporada ' + m[2], episodes: SHOWS[m[1]].seasons[m[2]] };
  } else if ((m = /^\/tv\/(\d+)$/.exec(p))) {
    const s = SHOWS[m[1]];
    body = { ...s, id: +m[1], original_name: s.name, first_air_date: '2001-01-01', genres: [], seasons: Object.entries(s.seasons).map(([n, e]) => ({ season_number: +n, air_date: e[0]?.air_date || s.dates?.[n] || null, name: 'Temporada ' + n })) };
  }
  return { status: 200, ok: true, json: async () => body };
};

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-air-')), media = path.join(dir, 'media');
  for (const s of Object.values(SHOWS)) {
    const f = path.join(media, s.name, `${s.name} S01E01.mkv`);
    fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'x'); fs.utimesSync(f, new Date(2020, 0, 1), new Date(2020, 0, 1));
  }
  const lib = new Library(path.join(dir, 'data'), { defaults: { libraryPath: media, tmdbKey: 'k', metaLang: 'es-ES', metaLangs: [], autoWatch: false, singleFileFolderAsMovie: false }, fetch: fakeFetch });
  await lib.scan();
  while (lib.fetching) await new Promise(r => setTimeout(r, 20));
  const E = n => lib.metadata.data[lib.library.data.items.find(i => i.title === n).id];

  // la temporada en curso ya trae sus episodios; la que viene va aparte, sin contar como temporada de la biblioteca
  assert.strictEqual(E('Magos').meta.coming, null);
  assert.strictEqual(E('Magos').meta.seasons[1].episodes[2].airDate, day(4));
  assert.deepStrictEqual(Object.keys(E('Naves').meta.seasons), ['1']);
  assert.strictEqual(E('Naves').meta.coming.season, 2);
  assert.strictEqual(E('Naves').meta.coming.episodes[2].airDate, day(37));
  assert.strictEqual(E('Barcos').meta.coming, null);

  // recién pedidas: no se piden otra vez
  calls = [];
  assert.strictEqual(await lib.refreshAiring(), 0);
  assert.deepStrictEqual(calls, []);

  // al día siguiente, las que están en emisión: cambia la fecha; la terminada no se pide
  for (const n of ['Magos', 'Naves', 'Barcos']) E(n).at -= 864e5;
  SHOWS[1].seasons[1][1].air_date = day(6);
  assert.strictEqual(await lib.refreshAiring(), 2);
  assert.strictEqual(E('Magos').meta.seasons[1].episodes[2].airDate, day(6));
  assert.ok(!calls.some(c => c.startsWith('/tv/3') || c.startsWith('/search')), calls.join());

  // un corte al pedir la temporada no borra la que había
  E('Magos').at -= 864e5; broken = '/tv/1/season/1';
  await lib.refreshAiring();
  assert.ok(E('Magos').meta.seasons[1].episodes[1]);
  broken = null;

  // fichas de antes (sin estado): una vez, menos las terminadas
  for (const n of ['Magos', 'Naves', 'Barcos']) { delete E(n).meta.status; delete E(n).meta.coming; }
  assert.strictEqual(await lib.refreshAiring(), 2);
  assert.strictEqual(E('Naves').meta.coming.season, 2);

  // temporada anunciada con fecha pero sin episodios
  SHOWS[2].next_episode_to_air = null; SHOWS[2].seasons[2] = []; SHOWS[2].dates = { 2: day(90) };
  E('Naves').at -= 864e5;
  await lib.refreshAiring();
  assert.strictEqual(E('Naves').meta.coming.airDate, day(90));
  assert.deepStrictEqual(E('Naves').meta.coming.episodes, {});
  console.log('airing-test: OK');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
