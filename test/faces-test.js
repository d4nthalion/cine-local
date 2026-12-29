// Las fotos de la búsqueda (library.faces) y los guionistas (metadata.person), con TMDB simulado:
//   node test/faces-test.js
const assert = require('assert');
const { TMDB } = require('../src/main/metadata');
const { Library } = require('../server/library');
const crew = (id, title, job, y) => ({ id, title, job, department: job === 'Director' ? 'Directing' : 'Writing', release_date: y + '-01-01' });
const asked = [];
const fake = async url => {
  const p = new URL(url).pathname.replace('/3', '');
  asked.push(p);
  const d = p === '/person/138' ? { id: 138, name: 'Quentin Tarantino', biography: 'x', profile_path: '/qt.jpg', movie_credits: { cast: [], crew: [
    crew(680, 'Pulp Fiction', 'Director', 1994), crew(680, 'Pulp Fiction', 'Screenplay', 1994), crew(319, 'Amor a quemarropa', 'Writer', 1993), crew(241, 'Asesinos natos', 'Story', 1994),
    crew(241, 'Asesinos natos', 'Writer', 1994), crew(999, 'Una secuela', 'Characters', 1999)] } }
    : p === '/person/7' ? { id: 7, profile_path: '/siete.jpg' } : p.startsWith('/movie/') ? { runtime: 100 } : null;
  return { ok: !!d, status: d ? 200 : 404, json: async () => d || {}, text: async () => JSON.stringify(d || {}) };
};
(async () => {
  const api = new TMDB('clave', 'es-ES', fake), qt = await api.person(138);
  assert.deepStrictEqual(qt.films.map(f => f.title), ['Pulp Fiction']);
  assert.deepStrictEqual(qt.written.map(f => f.title), ['Amor a quemarropa', 'Asesinos natos'], 'sólo lo que escribe y no dirige, sin repetir');
  const lib = Object.assign(Object.create(Library.prototype), { people: { data: { 138: { data: qt } } }, langOf: () => 'es-ES', tmdb: () => api,
    itemsFor: () => [{ meta: { cast: [{ id: 7, name: 'Alguien' }] } }], findPerson: async () => null });
  asked.length = 0;
  const r = await lib.faces([{ name: 'Quentin Tarantino', id: 138 }, { name: 'Alguien', id: null }, { name: 'Nadie' }, { name: 'Falla', id: 404404 }, null], 'ana');
  assert.strictEqual(r['Quentin Tarantino'].photo, qt.photo, 'la de su página');
  assert.ok(r.Alguien.id === 7 && r.Alguien.photo.endsWith('/h632/siete.jpg'), 'por el reparto de la biblioteca');
  assert.deepStrictEqual(Object.keys(r), ['Quentin Tarantino', 'Alguien'], 'las que fallan no salen');
  asked.length = 0; await lib.faces([{ name: 'Alguien' }], 'ana'); assert.deepStrictEqual(asked, [], 'no se vuelve a pedir');
  assert.deepStrictEqual(await lib.faces('x', 'ana'), {});
  console.log('faces-test: OK');
})().catch(e => { console.error(e); process.exit(1); });
