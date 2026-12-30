// Premios (src/main/awards.js) con Wikidata simulado: node test/awards-test.js
const assert = require('assert');
const { Awards, familyOf, categoryName, groupPerson } = require('../src/main/awards');
const L = { Q1: { en: 'Academy Award for Best Director', es: 'Óscar al mejor director' }, Q2: { en: 'Academy Award for Best Picture', es: 'Óscar a la mejor película' }, Q179808: { en: "Palme d'Or", es: 'Palma de Oro' },
  Q3: { en: 'Primetime Emmy Award for Outstanding Casting for a Drama Series' }, Q4: { en: 'International Submission to the Academy Awards' }, Q5: { en: 'MTV Movie Award' }, Q6: { en: 'Academy Awards' },
  Q90: { mul: 'Ana Ruiz' }, Q91: { es: 'Luis Gil' } };
const W = [ // título, propiedad, en la persona, premio, fecha, persona
  ['10', 'P166', 0, 'Q2', '2020-02-09T00:00:00Z', 'Q90'], ['10', 'P166', 0, 'Q2', '2020-02-09T00:00:00Z', 'Q91'], ['10', 'P166', 1, 'Q1', null, 'Q90'], ['10', 'P166', 0, 'Q1', '2020-02-09T00:00:00Z', null],
  ['10', 'P1411', 0, 'Q1', '2020-02-09T00:00:00Z', null], ['10', 'P1411', 0, 'Q179808', '2019-05-01T00:00:00Z', null], ['10', 'P166', 0, 'Q5', null, null], ['10', 'P1411', 0, 'Q4', null, null],
  ['7', 'P166', 1, 'Q3', '2015-01-01T00:00:00Z', 'Q90'], ['7', 'P166', 0, 'Q3', '2016-01-01T00:00:00Z', null], ['7', 'P166', 0, 'Q3', null, null], ['7', 'P1411', 0, 'Q3', '2016-01-01T00:00:00Z', null], ['7', 'P1411', 0, 'Q3', '2017-01-01T00:00:00Z', null]];
let calls = 0, down = false;
const e = q => ({ value: 'http://www.wikidata.org/entity/' + q }), v = value => ({ value });
const fetch = async (_u, o) => {
  calls++;
  if (down) return { ok: false, status: 503 };
  const q = decodeURIComponent(o.body.slice(6)), ids = [...q.matchAll(/"(\d+)"/g)].map(m => m[1]);
  const rows = q.includes('rdfs:label') ? [...q.matchAll(/wd:(Q\d+)/g)].flatMap(m => Object.entries(L[m[1]] || {}).map(([l, n]) => ({ a: e(m[1]), l: v(l), n: v(n) })))
    : W.filter(w => ids.includes(w[0]) && q.includes(`ps:${w[1]} `) && q.includes('pq:P1686') === !!w[2] && q.includes(w[0] === '7' ? 'P4983' : 'P4947')).map(w => ({ t: v(w[0]), a: e(w[3]), ...(w[4] ? { d: v(w[4]) } : {}), ...(w[5] ? { p: e(w[5]) } : {}) }));
  return { ok: true, json: async () => ({ results: { bindings: rows } }) };
};
const store = () => ({ data: {}, save() {} });
(async () => {
  const s = store(), a = new Awards(s, { fetch, pause: 0 });
  assert.deepStrictEqual(await a.get('movie', 10, 2019), [
    { k: 'oscar', won: [{ c: 'Mejor película', y: 2020, p: ['Ana Ruiz', 'Luis Gil'] }, { c: 'Mejor director', y: 2020, p: ['Ana Ruiz'] }], nom: [] },
    { k: 'palma', won: [], nom: [{ c: '', y: 2019 }] }]);
  const n = calls; await a.get('movie', 10, 2019); assert.strictEqual(calls, n, 'guardado');
  assert.deepStrictEqual(await a.get('series', 7), [{ k: 'emmy', won: [{ c: 'Mejor reparto (casting) · drama', y: 2015, p: ['Ana Ruiz'] }, { c: 'Mejor reparto (casting) · drama', y: 2016 }], nom: [{ c: 'Mejor reparto (casting) · drama', y: 2017 }] }], 'en las series, una por año');
  assert.deepStrictEqual(await a.get('movie', 99), [], 'sin premios');
  // se renueva: antes si es reciente; si falla, se queda lo de antes y no se insiste
  s.data['movie:10'].at -= 5 * 864e5; assert.ok(a.fresh('movie:10', 1990)); assert.ok(!a.fresh('movie:10', new Date().getFullYear()));
  const err = console.error; console.error = () => {};
  down = true; assert.strictEqual((await a.get('movie', 10, new Date().getFullYear())).length, 2);
  assert.strictEqual(await a.get('movie', 11), null); const m = calls; assert.strictEqual(await a.get('movie', 12), null); assert.strictEqual(calls, m); console.error = err;
  // toda la biblioteca, por tandas y sólo lo que falta
  down = false; const b = new Awards(store(), { fetch, pause: 0 }); calls = 0;
  await b.warm([...Array.from({ length: 260 }, (_, i) => ({ type: 'movie', id: i + 1 })), { type: 'series', id: 7 }]);
  assert.strictEqual(Object.keys(b.store.data).length, 261); assert.strictEqual(b.store.data['movie:10'].d.length, 2);
  calls = 0; await b.warm([{ type: 'movie', id: 10 }]); assert.strictEqual(calls, 0);
  // una tanda que no contesta se parte; si nada contesta, se queda a medias y lo dice
  const slow = async (u, o) => { if ((decodeURIComponent(o.body).match(/"\d+"/g) || []).length > 60) throw new Error('timeout'); return fetch(u, o); };
  const c = new Awards(store(), { fetch: slow, pause: 0 }), many = Array.from({ length: 150 }, (_, i) => ({ type: 'movie', id: i + 1 }));
  assert.strictEqual(await c.warm(many), true); assert.strictEqual(Object.keys(c.store.data).length, 150);
  console.error = () => {}; down = true; const d = new Awards(store(), { fetch, pause: 0 }); assert.strictEqual(await d.warm(many), false); console.error = err; down = false;
  assert.deepStrictEqual(await d.get('movie', 99), [], 'y una ficha suelta se puede pedir');
  for (const [x, k] of [[{ en: 'Polish Academy Award for Best Film' }, null], [{ en: "BAFTA's Children & Young People Award - Feature Film" }, null], [{ en: 'Primetime Emmy Award' }, null], [{ es: 'Anexo:Primetime Emmy al mejor guion - Miniserie' }, 'emmy'], [{ es: 'Premio Goya al mejor sonido', en: 'Goya Award for Best Sound' }, 'goya']]) assert.strictEqual(familyOf('Q1', x), k, JSON.stringify(x));
  assert.strictEqual(categoryName({ es: 'Anexo:Globo de Oro al mejor actor de serie de televisión - Drama' }), 'Mejor actor de serie de televisión · drama');
  assert.strictEqual(categoryName({ es: 'Óscar honorífico' }), 'Honorífico');
  // los de una persona: por cada título, una vez; lo que no dice el título se junta con lo del mismo año
  const PL = { ...L, Q7: { en: 'Primetime Emmy Award for Outstanding Lead Actor in a Drama Series' }, Q50: { en: 'Work', es: 'Obra' }, Q51: { mul: 'Serie' }, Q52: { es: 'Dirigida y nominada' }, Q53: { es: 'Sólo dirigida' } };
  const pr = (a, y, q, won = true, x = {}) => ({ a, y, q, m: null, s: null, won, ...x });
  const g = groupPerson([pr('Q1', 2020, null), pr('Q1', 2020, 'Q50', true, { m: 5 }), pr('Q1', 2019, 'Q50', true, { m: 5 }), pr('Q1', 2010, null), pr('Q6', 2020, null), pr('Q5', 2020, null),
    pr('Q1', 2020, 'Q50', false, { m: 5 }), pr('Q2', 2020, 'Q50', false), pr('Q7', 2009, 'Q51', true, { s: 8 }), pr('Q7', 2010, 'Q51', true, { s: 8 }), pr('Q7', 2010, 'Q51', true, { s: 8 })], PL);
  assert.deepStrictEqual(g.map(f => [f.k, f.won.length, f.nom.length]), [['oscar', 2, 1], ['emmy', 2, 0]]);
  assert.deepStrictEqual(g[0].won, [{ c: 'Mejor director', y: 2019, w: { t: 'Obra', m: 5 } }, { c: 'Mejor director', y: 2010 }]);
  assert.deepStrictEqual(g[0].nom, [{ c: 'Mejor película', y: 2020, w: { t: 'Obra' } }], 'lo ganado no sale también como nominación');
  assert.deepStrictEqual(g[1].won.map(w => [w.y, w.w.s]), [[2010, 8], [2009, 8]], 'con una serie, una por año');
  const uri = x => ({ value: 'http://www.wikidata.org/entity/' + x }), qs = [];
  let first = true;
  const pf = async (u, o) => {
    const q = decodeURIComponent(o.body.slice(6)); qs.push(q);
    if (first) { first = false; return { ok: false, status: 502 }; }
    const rows = /rdfs:label/.test(q) ? Object.entries(PL).filter(([k]) => q.includes('wd:' + k + ' ')).flatMap(([k, l]) => Object.entries(l).map(([x, n]) => ({ a: uri(k), l: { value: x }, n: { value: n } })))
      : /wdt:P57/.test(q) ? (/p:P1411/.test(q) ? [['Q2', 'Q52', 6]] : [['Q2', 'Q50', 5], ['Q2', 'Q53', 9], ['Q1', 'Q53', 9]]).map(([x, w, m]) => ({ a: uri(x), w: uri(w), m: { value: String(m) }, d: { value: '2020-02-09T00:00:00Z' } }))
      : /p:P1411/.test(q) ? [] : /P1346/.test(q) ? [{ a: uri('Q2'), w: uri('Q50'), m: { value: '5' }, d: { value: '2020-02-09T00:00:00Z' } }] : [{ a: uri('Q1'), w: uri('Q50'), m: { value: '5' }, d: { value: '2020-02-09T00:00:00Z' } }];
    return { ok: true, json: async () => ({ results: { bindings: rows } }) };
  };
  const pa = new Awards(store(), { fetch: pf, pause: 0, title: async (t, id) => t === 'movie' && id === 5 ? 'Título de aquí' : null });
  // mejor película cuenta también para quien la dirigió (una vez, si además la produjo); lo demás de sus películas, no
  assert.deepStrictEqual(await pa.get('person', 7), [{ k: 'oscar', won: [{ c: 'Mejor director', y: 2020, w: { t: 'Título de aquí', m: 5 } }, { c: 'Mejor película', y: 2020, w: { t: 'Título de aquí', m: 5 } }, { c: 'Mejor película', y: 2020, w: { t: 'Sólo dirigida', m: 9 } }],
    nom: [{ c: 'Mejor película', y: 2020, w: { t: 'Dirigida y nominada', m: 6 } }] }], 'tras un error suelto lo intenta otra vez');
  assert.ok(qs.filter(q => /P4985/.test(q)).every(q => q.includes('"7"'))); const nq = qs.length; await pa.get('person', 7); assert.strictEqual(qs.length, nq, 'se guarda');
  let hung = true; const pt = new Awards(store(), { pause: 0, fetch: async (u, o) => { if (hung) { hung = false; throw new DOMException('colgada', 'TimeoutError'); } return pf(u, o); } });
  assert.strictEqual((await pt.get('person', 7))?.[0].won.length, 3, 'si una se queda colgada, también');
  console.log('awards-test: OK');
})().catch(x => { console.error(x); process.exit(1); });
