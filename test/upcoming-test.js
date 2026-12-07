// «Próximamente» (avisos de tipo upcoming, server/library.js): node test/upcoming-test.js
// Se anuncia una película que aún no está; sale en la campana y en la fila de Inicio de a quien le toca y, al llegar a
// la biblioteca, el aviso pasa a «Ya está» (con otro id y otra hora: vuelve a avisar) y deja de estar en «Próximamente».
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Library } = require('../server/library');
const { digitalRelease, cinemaRelease } = require('../server/calendar');

// ---------- la fecha del estreno digital: la de aquí o, si no hay, la de EE. UU. ----------
const rd = (...countries) => ({ release_dates: { results: countries.map(([c, list]) => ({ iso_3166_1: c, release_dates: list.map(([type, d]) => ({ type, release_date: d + 'T00:00:00.000Z' })) })) } });
assert.deepStrictEqual(digitalRelease(rd(['ES', [[3, '2026-10-23']]], ['US', [[3, '2026-10-23'], [4, '2026-12-08']]]), 'ES'), { date: '2026-12-08', country: 'US' });
assert.deepStrictEqual(digitalRelease(rd(['ES', [[4, '2026-12-20']]], ['US', [[4, '2026-12-08']]]), 'ES'), { date: '2026-12-20' });
assert.strictEqual(digitalRelease(rd(['ES', [[3, '2026-10-23']]]), 'ES'), null);
// sin digital: la de cines (Werwulf: 8 de enero en España, antes en EE. UU.)
assert.deepStrictEqual(cinemaRelease(rd(['ES', [[3, '2027-01-08']]], ['US', [[3, '2026-12-25']]]), 'ES'), { date: '2027-01-08' });

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-up-'));
  const lib = path.join(tmp, 'lib');
  const mk = p => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, Buffer.alloc(1e5)); const t = new Date(Date.now() - 3600e3); fs.utimesSync(p, t, t); };
  mk(path.join(lib, 'Heat (1995).mkv'));
  const library = new Library(path.join(tmp, 'data'), { defaults: { libraryPath: lib, tmdbKey: '', metaLangs: [] } });
  library.isAdmin = () => false;
  await library.scan();
  const heat = library.library.data.items[0];
  library.metadata.data[heat.id] = { tmdbId: 949, meta: { tmdbId: 949, title: 'Heat' } };

  const events = [];
  library.on('announce', a => events.push(a));
  const ww = { op: 'create', kind: 'upcoming', type: 'movie', tmdb: 791523, title: 'Wildwood', year: 2026, poster: 'https://image.tmdb.org/t/p/w342/ww.jpg', date: '2026-12-08', country: 'US', text: 'En cuanto salga', popup: true, to: ['ana'] };
  const a = library.announcementOp('Admin', ww);
  assert.strictEqual(a.kind, 'upcoming');
  assert.strictEqual(events.length, 1);
  // ni repetida ni de algo que ya está
  assert.throws(() => library.announcementOp('Admin', ww), /Ya está anunciada/);
  assert.throws(() => library.announcementOp('Admin', { ...ww, tmdb: 949, title: 'Heat' }), /Ya está en la biblioteca/);
  assert.throws(() => library.announcementOp('Admin', { ...ww, tmdb: 0 }), /Falta/);

  // a Ana le toca; a Luis no
  const bell = n => library.announcementsFor(n);
  assert.deepStrictEqual(bell('Luis'), []);
  assert.deepStrictEqual(library.upcomingFor('Luis'), []);
  const [n] = bell('Ana');
  assert.strictEqual(n.sub, 'upcoming');
  assert.strictEqual(n.arrived, false);
  assert.strictEqual(n.tmdb, 791523);
  assert.strictEqual(n.date, '2026-12-08');
  assert.strictEqual(library.upcomingFor('Ana')[0].title, 'Wildwood');
  assert.ok(library.view('Ana').upcoming.length === 1 && library.view('Ana').news.length === 1);   // emergente

  // sin llegar todavía: nada cambia
  assert.deepStrictEqual(library.matchUpcoming(), []);

  // llega: se escanea y se le pone la ficha
  mk(path.join(lib, 'Wildwood (2026).mkv'));
  await library.scan(); await library.scan();
  const w = library.library.data.items.find(i => i.title === 'Wildwood');
  assert.ok(w, 'no se ha escaneado Wildwood');
  library.metadata.data[w.id] = { tmdbId: 791523, meta: { tmdbId: 791523, title: 'Wildwood: El Bosque Salvaje', poster: 'https://image.tmdb.org/t/p/w500/ww2.jpg' } };
  const arrived = library.matchUpcoming();
  assert.strictEqual(arrived.length, 1);
  assert.strictEqual(events.length, 2);
  assert.ok(library.matchUpcoming().length === 0);   // una sola vez
  const [m] = bell('Ana');
  assert.strictEqual(m.arrived, true);
  assert.strictEqual(m.id, a.id + '-ya');            // otro id: vuelve a salir como nuevo (y emergente)
  assert.strictEqual(m.target, w.id);
  assert.ok(m.at >= n.at);
  assert.strictEqual(m.title, 'Wildwood: El Bosque Salvaje');
  assert.deepStrictEqual(library.upcomingFor('Ana'), []);
  // ya está: se puede volver a anunciar otra cosa, pero no esa
  assert.throws(() => library.announcementOp('Admin', ww), /Ya está en la biblioteca/);

  // con la fecha de cines: no caduca aunque haya pasado, y se pone al día sola cuando TMDB tiene la digital
  const wf = library.announcementOp('Admin', { op: 'create', kind: 'upcoming', type: 'movie', tmdb: 1421903, title: 'Werwulf', date: '2026-01-08', when: 'cinema', to: [] });
  assert.strictEqual(library.upcomingFor('Luis')[0].when, 'cinema');
  const hand = library.announcementOp('Admin', { op: 'create', kind: 'upcoming', type: 'movie', tmdb: 5, title: 'A mano', date: '2027-02-02', when: 'manual', to: [] });
  let asked = [];
  // Luis tiene las fichas en inglés: a él, título y carátula en inglés; a los demás, en el idioma principal
  library.setPrefs('Luis', { userMetaLang: 'en-US' });
  library.upcomingInfo = async (type, tmdb, { lang } = {}) => {
    if (!lang) asked.push(tmdb);
    const en = lang === 'en-US';
    return { tmdb, type, title: tmdb === 1421903 ? (en ? 'Werwulf' : 'Licántropo') : 'A mano', year: 2026, poster: en ? 'p-en' : 'p', backdrop: 'b', date: '2027-03-20', when: 'digital', country: null };
  };
  const ch = await library.refreshUpcoming();
  assert.deepStrictEqual(asked.filter(t => t === 1421903).length, 1);
  assert.ok(library.upcomingFor('Luis').some(u => u.title === 'Werwulf' && u.poster === 'p-en'));
  assert.ok(library.upcomingFor('Pepa').some(u => u.title === 'Licántropo' && u.poster === 'p'));
  assert.ok(library.announcementsFor('Luis').some(n => n.title === 'Werwulf'));
  assert.strictEqual(ch.length, 1);
  assert.deepStrictEqual([wf.title, wf.date, wf.when], ['Licántropo', '2027-03-20', 'digital']);
  assert.strictEqual(hand.date, '2027-02-02');                 // la fecha puesta a mano no se toca
  assert.deepStrictEqual(await library.refreshUpcoming(), []);   // sin cambios: nada

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('upcoming-test: OK');
})().catch(e => { console.error(e); process.exit(1); });
