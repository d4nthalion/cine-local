// Las favoritas de Letterboxd (página del perfil y ZIP) y cómo salen en el perfil de CineLocal:
//   node test/lb-favs-test.js
const assert = require('assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { LetterboxdService, parseFavorites, parseExport } = require('../src/main/letterboxd');
const { LetterboxdUsers } = require('../server/letterboxd');
const { Profiles } = require('../server/profile');
const li = (slug, name) => `<li class="griditem favourite-film-poster-container"><div class="react-component" data-item-name="${name}" data-item-slug="${slug}" data-item-link="/film/${slug}/" data-item-full-display-name="${name}"><img alt="x"></div></li>`;
const PAGE = `<html><body class="profile"><section id="favourites" class="section"><h2>Favorite films</h2><ul class="grid">${li('heat-1995', 'Heat (1995)')}${li('no-vista', 'L&#39;Avventura (1960)')}</ul></section>
  <section id="recent-activity"><ul>${li('otra', 'Otra (2000)')}</ul></section></body></html>`;
assert.deepStrictEqual(parseFavorites(PAGE), [{ slug: 'heat-1995', title: 'Heat', year: 1995 }, { slug: 'no-vista', title: "L'Avventura", year: 1960 }], 'en su orden y sólo las de esa sección');
assert.deepStrictEqual(parseFavorites('<body class="profile"><p>nada</p></body>'), [], 'no tiene');
assert.strictEqual(parseFavorites('<body><h1>Just a moment</h1></body>'), null, 'una página que no es el perfil');

/** Un ZIP sin comprimir con esos archivos */
function zip(files) {
  const parts = [], dir = []; let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = Buffer.from(name), d = Buffer.from(text), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt32LE(d.length, 18); h.writeUInt32LE(d.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(d.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
    parts.push(h, n, d); dir.push(c, n); off += 30 + n.length + d.length;
  }
  const cd = Buffer.concat(dir), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(dir.length / 2, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, e]);
}
const WATCHED = 'Date,Name,Year,Letterboxd URI\n2024-01-01,Heat,1995,https://boxd.it/aa\n2024-01-01,Alien,1979,https://boxd.it/bb\n';
const ZIP = zip({ 'profile.csv': 'Username,Favorite Films\nana,"https://boxd.it/bb, https://boxd.it/zz, https://boxd.it/aa"\n', 'watched.csv': WATCHED });
assert.deepStrictEqual(parseExport(ZIP).favs.map(f => f.title), ['Alien', 'Heat'], 'del ZIP, en su orden');
assert.strictEqual(parseExport(zip({ 'watched.csv': WATCHED })).favs, undefined);

const T = { heat: { id: 949, title: 'Heat', year: 1995, poster: 'https://image.tmdb.org/t/p/w342/h.jpg' }, "l'avventura": { id: 5165, title: "L'Avventura", year: 1960, poster: 'https://image.tmdb.org/t/p/w342/a.jpg' }, alien: { id: 348, title: 'Alien', year: 1979, poster: 'https://image.tmdb.org/t/p/w342/al.jpg' } };
const tmdb = () => ({ enabled: true, language: 'es-ES', search: async (type, t) => type === 'movie' && T[t.toLowerCase()] ? [T[t.toLowerCase()]] : [], get: async p => { const m = Object.values(T).find(x => p === '/movie/' + x.id); return m ? { title: m.title, poster_path: m.poster.slice(m.poster.lastIndexOf('/')) } : null; } });
(async () => {
  const st = { data: { films: {}, ids: {}, user: '' }, save() {} };
  const svc = new LetterboxdService({ store: st, tmdb, libraryIndex: () => new Map([['heat|1995', 949]]) });
  let page = PAGE;
  svc.fetcher = { close() {}, get: async p => { if (p === '/ana/') { if (!page) throw new Error('cortado'); return page; } if (p === '/ana/films/') return `<ul>${li('heat-1995', 'Heat (1995)')}</ul>`; if (p === '/ana/rss/') return ''; const e = new Error('x'); e.code = 404; throw e; } };
  let snap = await svc.sync('ana');
  assert.deepStrictEqual(snap.favs.map(f => [f.tmdbId, !!f.poster]), [[949, true], [5165, true]], 'emparejadas y con carátula, también la que no ha visto');
  assert.ok(snap.films.length === 1 && !snap.films[0].watchlist, 'sin meterlas en las vistas ni en la watchlist');
  page = null; snap = await svc.sync('ana', { full: false });
  assert.strictEqual(snap.favs.length, 2, 'si esa página falla, se quedan');

  // en el servidor: se suben, y una app de antes (sin favs) no las borra
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lbfavs-')); fs.mkdirSync(path.join(dir, 'users'));
  const library = { tmdb, langOf: () => 'es-ES', library: { data: { items: [] } }, metaOf: () => null, prefs: () => ({ lbMarkWatched: false }), history: { read: () => [], nowPlaying: () => null }, knownUsers: () => ['ana', 'luis'], canProfiles: () => true, user: () => ({ data: {} }) };
  const lb = new LetterboxdUsers(dir, library), pf = new Profiles(dir, library, lb);
  const { user, favs, films, ids, syncedAt, fullAt } = st.data;
  lb.upload('ana', JSON.parse(JSON.stringify({ user, favs, films, ids, syncedAt, fullAt })));
  lb.upload('ana', { user, films, ids, syncedAt, fullAt });
  assert.strictEqual(lb.raw('ana').favs.length, 2);
  const keys = who => pf.view(who, 'ana').movies.map(m => m && m.key).join();
  let v = pf.view('ana', 'ana');
  assert.ok(v.moviesFrom === 'letterboxd' && keys('ana') === 'movie:949,movie:5165' && v.movies[1].poster && keys('luis') === keys('ana'), 'salen en su perfil, también para los demás');
  pf.update('ana', { movies: [{ tmdb: 348, title: 'Alien' }] });
  v = pf.view('ana', 'ana'); assert.ok(keys('ana') === 'movie:348' && !v.moviesFrom && v.lbFavs === 2, 'las elegidas aquí mandan');
  pf.update('ana', { movies: [] }); assert.strictEqual(keys('ana'), '', 'vaciadas a propósito, no vuelven solas');
  pf.update('ana', { moviesFrom: 'letterboxd' }); assert.strictEqual(keys('ana'), 'movie:949,movie:5165', 'y se pueden recuperar');
  await lb.import('ana', ZIP); assert.strictEqual(keys('ana'), 'movie:348,movie:949', 'con el ZIP subido desde la web');
  lb.upload('ana', { user: 'otra', films: {}, ids: {} }); assert.strictEqual(keys('ana'), '', 'al cambiar de cuenta, no las de antes');
  console.log('lb-favs-test: OK');
})().catch(e => { console.error(e); process.exit(1); });
