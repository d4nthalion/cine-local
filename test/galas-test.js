// Las galas (src/main/galas.js) con Wikipedia, Wikidata y TMDB simulados: node test/galas-test.js
const assert = require('assert');
const { Galas, editionOf, yearsOf, lastYear, parseGala, datesOf, dateOf, catOf, landOf } = require('../src/main/galas');
const cribas = require('../src/main/cribas.json');

// ediciones y años
assert.deepStrictEqual([['oscar', 2026], ['oscar', 1930], ['oscar', '1930-2'], ['oscar', 1933], ['goya', 1987], ['globo', 1993], ['bafta', 1949], ['bafta', '1949-2'], ['bafta', 2026], ['oscar', 1928], ['oscar', 'x'], ['nada', 2000]].map(([a, y]) => editionOf(a, y)), [98, 2, 3, 0, 0, 50, 1, 2, 79, 0, 0, 0]);
assert.strictEqual(lastYear(new Date(2026, 7, 31)), 2026); assert.strictEqual(lastYear(new Date(2026, 8, 1)), 2027);
assert.deepStrictEqual(yearsOf('oscar', new Date(1934, 0, 1)), ['1929', '1930', '1930-2', '1931', '1932', '1934']);
for (const s of ['March 14, 2027', '14 March 2027', '{{Start date|2027|3|14}} 2027-03-14']) assert.strictEqual(dateOf(s), '2027-03-14');
assert.strictEqual(dateOf('por decidir'), null);
assert.deepStrictEqual(['Best Motion Picture – Drama', 'Best Actress in a Supporting Role', 'Best International Feature Film', 'Best Original Song', 'Best Cinematography, Black-and-White'].map(c => { const x = catOf(c); return [x.c, x.kind]; }),
  [['Mejor película · drama', 'main'], ['Mejor actriz de reparto', 'who'], ['Mejor película internacional', 'intl'], ['Mejor canción original', 'song'], ['Mejor fotografía · blanco y negro', '']]);
assert.deepStrictEqual(['Spain', 'West Germany', 'Narnia'].map(landOf), ['España', 'Alemania Occidental', null]);

// las tres formas en que Wikipedia escribe una categoría
const PAGE = win => `{{Infobox film awards
| date = March 14, 2027
}}
{| class="wikitable"
! Date !! Event
|-
| January 21, 2027 || Nominations announcement
|}
== Winners and nominees ==
{| class=wikitable
|-
| {{Award category|#F9EFAA|[[Academy Award for Best Picture|Best Picture]]}}
* ${win ? "'''" : ''}''[[Alfa (film)|Alfa]]'' – Ana Ruiz and Luis Gil, producers${win ? "'''{{double-dagger}}" : ''}<ref>x</ref>
** ''[[Beta (film)|Beta]]'' – Eva Sol, producer
** ''Gamma'' – Leo Paz, producer
| {{Award category|#F9EFAA|[[Academy Award for Best Director|Best Director]]}}
* ${win ? "'''" : ''}[[Ana Ruiz]] – ''[[Alfa (film)|Alfa]]''${win ? "'''{{double-dagger}}" : ''}
** [[Eva Sol]] – ''[[Beta (film)|Beta]]''
|-
| {{Award category|#F9EFAA|[[Academy Award for Best International Feature Film|Best International Feature Film]]}}
* ''[[Beta (film)|Beta]]'' (Spain) in Spanish – directed by [[Eva Sol]]
|}`;
const table = parseGala(PAGE(true));
assert.deepStrictEqual(table.map(c => [c.en, c.n.length, c.n.filter(x => x.win).length]), [['Best Picture', 3, 1], ['Best Director', 2, 1], ['Best International Feature Film', 1, 0]]);
assert.deepStrictEqual(datesOf(PAGE(false)), { gala: '2027-03-14', noms: '2027-01-21' });
const heads = parseGala(`{|
! [[Goya Award for Best Film|Best Film]] !! [[Goya Award for Best Director|Best Director]]
|-
| '''''[[Uno]]'''''
* ''[[Dos]]''
| '''[[Ana]] – ''[[Uno]]'''''
* [[Eva]] – ''[[Dos]]''
|}`);
assert.deepStrictEqual(heads.map(c => [c.en, c.n.map(x => x.win)]), [['Best Film', [true, false]], ['Best Director', [true, false]]]);
const old = parseGala("=== Best Film ===\n* ''[[Uno]]''\n=== Films with multiple nominations ===\n* ''[[Uno]]''", { old: true });
assert.deepStrictEqual(old.map(c => [c.en, c.n.map(x => x.win)]), [['Best Film', [true]]], 'de las antiguas sólo salían los ganadores');

// la clase: criba → nominados → ganadores
const IDS = { 'Alfa (film)': { m: 1 }, 'Beta (film)': { m: 2 }, 'Ana Ruiz': { p: 10 }, 'Eva Sol': { p: 11 } };
let text = null, status = 200, asked = 0, together = 0, most = 0;
const json = d => ({ ok: true, status: 200, json: async () => d });
const fetch = async (url, o) => {
  asked++; most = Math.max(most, ++together); await new Promise(ok => setTimeout(ok, 1)); together--;
  if (status !== 200) return { ok: false, status, headers: { get: () => null } };
  const q = new URLSearchParams(o.body);
  if (url.includes('sparql')) return json({ results: { bindings: [...q.get('query').matchAll(/"([^"]+)"@en/g)].filter(m => IDS[m[1]]).map(m => ({ n: { value: m[1] }, ...Object.fromEntries(Object.entries(IDS[m[1]]).map(([k, v]) => [k, { value: String(v) }])) })) } });
  if (q.get('prop') === 'pageprops') return json({ query: { pages: q.get('titles').split('|').map(title => ({ title })) } });
  return json({ query: { pages: [text === null ? { missing: true } : { revisions: [{ slots: { main: { content: text } } }] }] } });
};
const tmdb = [];
const api = () => ({ enabled: true, language: 'es-ES', get: async (p, q) => {
  tmdb.push(p);
  if (p === '/search/movie') return { results: [{ id: 9, title: 'Gamma ray', release_date: '2026-01-01' }, { id: 4, title: 'Gamma', release_date: '1990-01-01' }, { id: 3, title: q.query, release_date: '2026-05-01' }] };
  const id = +p.split('/').pop();
  return { title: `Título ${id}`, poster_path: `/${id}.jpg`, release_date: '2026-03-03' };
} });
const store = () => ({ data: {}, saved: 0, save() { this.saved++; } });
const CR = { 'oscar:2027': { date: '2026-12-15', noms: '2027-01-21', cats: [{ c: 'Mejor película internacional', k: 'intl', n: [{ t: 'Beta', m: 2, land: 'España' }, { t: 'Sin ficha', land: 'Francia' }] }] } };
const quiet = async f => { const e = console.error; console.error = () => {}; try { return await f(); } finally { console.error = e; } };
(async () => {
  const s = store(), g = new Galas(s, { fetch, api, pause: 0, cribas: CR }), K = 'oscar:2027';
  const old1 = () => { s.data[K].at = 0; g.failed.clear(); };
  // se devuelve lo guardado mientras se renueva: se espera a que acabe
  const again = async () => { old1(); await g.get('oscar', 2027); await g.busy.get(K); return s.data[K].d; };

  let d = await g.get('oscar', 2027);
  assert.deepStrictEqual([d.state, d.criba, d.noms, d.cats.length], ['criba', '2026-12-15', '2027-01-21', 1]);
  assert.deepStrictEqual(d.works.map(w => [w.t, w.m]), [['Beta', 2], ['Sin ficha', undefined]]); assert.ok(!tmdb.includes('/search/movie'), 'lo que se sabe que no tiene ficha no se busca');
  const n = asked; await g.get('oscar', 2027); assert.strictEqual(asked, n, 'guardada');

  text = PAGE(false); tmdb.length = 0; d = await again();
  assert.deepStrictEqual([d.state, d.gala, d.noms, d.cats.map(c => c.c)], ['noms', '2027-03-14', '2027-01-21', ['Mejor película', 'Mejor dirección', 'Mejor película internacional']]);
  assert.ok(!tmdb.includes('/movie/2'), 'lo que ya se sabía de TMDB no se vuelve a pedir');
  assert.deepStrictEqual(d.works.map(w => [w.m, w.n]), [[1, 'Título 1'], [2, 'Título 2'], [3, 'Título 3']]);
  assert.deepStrictEqual(d.cats[1].n, [{ f: [0], who: [['Ana Ruiz', 10]] }, { f: [1], who: [['Eva Sol', 11]] }]);
  assert.strictEqual(d.cats[2].n[0].land, 'España');

  text = PAGE(true); d = await again();
  assert.strictEqual(d.state, 'fin'); assert.deepStrictEqual(d.count, [[1, 3, 0], [0, 2, 2], [2, 1, 0]]); assert.strictEqual(d.cats[0].n[0].w, 1);

  // una página estropeada, sin ganadores o que no contesta no se lleva lo que había
  for (const t of ['vandalismo', PAGE(false)]) { text = t; assert.strictEqual((await quiet(again)).state, 'fin'); }
  text = PAGE(true); status = 429; assert.strictEqual((await quiet(again)).state, 'fin');
  const m = asked; await g.get('oscar', 2027); assert.strictEqual(asked, m, 'tras un fallo no se insiste enseguida');
  assert.strictEqual(await quiet(() => g.get('oscar', 2020)), null); assert.strictEqual(await g.get('oscar', 1933), null);
  status = 200;

  // de una en una, aunque se pidan a la vez
  most = 0; const h = new Galas(store(), { fetch, api, pause: 0, cribas: {} });
  await Promise.all([h.get('globo', 2001), h.get('globo', 2002), h.get('bafta', 2003), h.get('globo', 2001)]);
  assert.strictEqual(most, 1); assert.strictEqual(h.store.saved, 3);
  // sin año, la última que tenga algo; una sin página no sale en la lista de años
  text = null; const v = new Galas(store(), { fetch, api, pause: 0, cribas: {} }), last = lastYear();
  v.store.data['globo:' + (last - 1)] = { at: Date.now(), d: { gala: null, noms: null, state: 'fin', cats: [{ c: 'x', n: [] }], works: [], count: [] } };
  const w = await v.view('globo'); assert.strictEqual(w.year, String(last - 1)); assert.ok(!w.years.includes(String(last)));
  // se van llenando de la más reciente a la más antigua
  assert.strictEqual(await v.fill(), true); assert.ok(v.store.data['oscar:' + last]);

  // cuánto vale lo guardado
  const now = new Date(2027, 0, 21, 15).getTime(), H = 36e5, L = (y, x, t = now) => g.life('oscar', y, x, t) / H;
  assert.strictEqual(L(2027, { state: 'criba', noms: '2027-01-21' }), 1, 'el día de las nominaciones');
  assert.strictEqual(L(2027, { state: 'criba', noms: '2027-02-21' }), 24);
  assert.strictEqual(L(2027, { state: 'noms', noms: '2027-01-21', gala: '2027-03-14' }), 24);
  assert.strictEqual(L(2027, { state: 'noms', gala: '2027-01-20' }), 1, 'la mañana siguiente a la gala');
  assert.strictEqual(L(2027, { state: 'fin', gala: '2026-12-01' }), 720); assert.strictEqual(L(1990, { state: 'fin' }), 2880);

  for (const [k, c] of Object.entries(cribas)) { assert.ok(dateOf(c.date) && dateOf(c.noms), k); for (const x of c.cats) assert.ok(x.c && x.n.length && x.n.every(e => e.t), k); }
  console.log('galas: ok');
})().catch(e => { console.error(e); process.exit(1); });
