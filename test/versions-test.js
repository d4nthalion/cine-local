// Varias versiones de una película en un solo título (server/library.js, src/renderer/versions.js): node test/versions-test.js
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Library } = require('../server/library');
const { versionLabels, stripEdition } = require('../src/renderer/versions');
const { parseName } = require('../src/main/scanner');

const names = (files, ...titles) => versionLabels(files.map(f => ({ path: '/m/' + f })), titles);
assert.deepStrictEqual(names(['Qué bello es vivir (1946) en color.mkv', 'Qué bello es vivir (1946) [B&N].mkv'], '¡Qué bello es vivir!'), ['En color', 'Blanco y negro']);
assert.deepStrictEqual(names(['Alien.1979.Directors.Cut.1080p.mkv', 'Alien (1979).mkv'], 'Alien'), ['Montaje del director', 'Normal']);
// el título no cuenta como versión; iguales, por la calidad
assert.deepStrictEqual(names(['Color Out of Space 2019 1080p.mkv', 'Color Out of Space 2019 2160p.mkv'], 'Color Out of Space'), ['1080p', '4K']);
assert.deepStrictEqual(names(['X (1946)/a.mkv', 'X (1946)/b.mkv'], 'X'), ['Normal 1', 'Normal 2']);
assert.strictEqual(stripEdition('Qué bello es vivir en color'), 'que bello es vivir');
assert.deepStrictEqual(parseName('Alien 1979 Directors Cut 1080p.mkv'), { title: 'Alien', year: 1979 });

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-ver-'));
  const lib = path.join(tmp, 'lib');
  const mk = p => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, Buffer.alloc(1e5)); const t = new Date(Date.now() - 3600e3); fs.utimesSync(p, t, t); };
  const P = n => path.join(lib, 'Películas', n);
  mk(P('Qué bello es vivir (1946)/Blanco y negro.mkv'));
  mk(P('Qué bello es vivir (1946)/En color.mkv'));
  mk(P('Privadas/Qué bello es vivir (1946) extendida.mkv'));
  mk(P('Saga Alien/Alien (1979).mkv'));
  mk(P('Saga Alien/Aliens (1986).mkv'));
  mk(P('Heat (1995).mkv'));

  const library = new Library(path.join(tmp, 'data'), { defaults: { libraryPath: lib, tmdbKey: '', metaLangs: [] } });
  library.isAdmin = u => u === 'admin';
  await library.scan();
  const raw = library.library.data.items;
  const file = n => raw.find(i => i.path === P(n));
  const bn = file('Qué bello es vivir (1946)/Blanco y negro.mkv'), color = file('Qué bello es vivir (1946)/En color.mkv');
  const ext = file('Privadas/Qué bello es vivir (1946) extendida.mkv'), heat = file('Heat (1995).mkv');
  // en su carpeta, el título es el de la carpeta; en una saga, cada una el suyo
  assert.deepStrictEqual([bn.title, bn.year, color.title], ['Qué bello es vivir', 1946, 'Qué bello es vivir']);
  assert.deepStrictEqual(raw.filter(i => /Saga/.test(i.path)).map(i => i.title).sort(), ['Alien', 'Aliens']);
  bn.added = 1000; color.added = 2000; ext.added = 3000;
  // sin ficha no se juntan
  library.emit('library');
  assert.strictEqual(library.view('admin').items.length, 6);
  for (const it of [bn, color, ext]) library.metadata.data[it.id] = { tmdbId: 1585, meta: { tmdbId: 1585, title: '¡Qué bello es vivir!' } };
  library.metadata.data[heat.id] = { tmdbId: 949, meta: { tmdbId: 949, title: 'Heat' } };
  library.emit('library');

  // un solo título, con el id del archivo más antiguo y sus versiones
  const film = u => library.view(u).items.filter(i => i.meta?.tmdbId === 1585);
  assert.strictEqual(film('admin').length, 1);
  assert.strictEqual(film('admin')[0].id, bn.id);
  assert.deepStrictEqual(film('admin')[0].versions.map(v => v.label), ['Blanco y negro', 'En color', 'Extendida']);
  assert.strictEqual(JSON.parse(library.itemsJson('admin', true)).length, 4);
  assert.strictEqual(library.item(color.id, 'admin').id, bn.id, 'con el id de una versión, el título');

  // una versión en una carpeta privada: no la ve quien no puede, y no se le puede colar
  library.setFolder({ path: P('Privadas'), users: ['luis'] });
  assert.deepStrictEqual(film('ana')[0].versions.map(v => v.id), [bn.id, color.id]);
  assert.strictEqual(film('luis')[0].versions.length, 3);
  assert.strictEqual(library.playlist('ana', { itemId: bn.id, versionId: ext.id })[0].id, bn.id);
  assert.strictEqual(library.canSee('ana', ext.id), false);
  // ocultar la película oculta todas sus versiones
  library.setRule('luis', { mode: 'except', items: [bn.id] });
  assert.strictEqual(film('luis').length, 0);
  library.setRule('luis', { mode: 'only', items: [bn.id] });
  assert.strictEqual(library.view('luis').items.length, 1);

  // progreso: el de la versión que se está viendo, también en la ruta del título
  let p = library.reportProgress('ana', color.id, 1200, 7800);
  assert.strictEqual(p[bn.path].pos, 1200);
  assert.strictEqual(p[bn.path].v, color.id);
  assert.strictEqual(p[bn.path].own, null);
  let q = library.playlist('ana', { itemId: bn.id })[0];
  assert.deepStrictEqual([q.id, q.itemId, q.start, q.title], [color.id, bn.id, 1200, '¡Qué bello es vivir! · En color'], 'se sigue con la que se dejó a medias');
  assert.strictEqual(library.playlist('ana', { itemId: bn.id, versionId: bn.id })[0].start, 0);
  // vista una, vista la película; un vistazo a otra no lo cambia, ponerse a verla sí
  p = library.reportProgress('ana', bn.id, 7700, 7800);
  assert.strictEqual(p[bn.path].watched, true);
  p = library.reportProgress('ana', color.id, 60, 7800);
  assert.strictEqual(p[bn.path].watched, true);
  p = library.reportProgress('ana', color.id, 900, 7800);
  assert.ok(!p[bn.path].watched);
  // «no vista»: todas las versiones
  p = library.markProgress('ana', { paths: [bn.path], watched: false });
  assert.deepStrictEqual(p, {});

  // nombre y versión por defecto; el id del título no cambia
  const it = library.setVersions(bn.id, { labels: { [color.id]: 'Coloreada 2007' }, def: color.id });
  assert.strictEqual(it.id, bn.id);
  assert.deepStrictEqual(it.versions.map(v => v.label), ['Coloreada 2007', 'Blanco y negro', 'Extendida']);
  assert.strictEqual(library.playlist('ana', { itemId: bn.id })[0].id, color.id);
  assert.throws(() => library.setVersions(heat.id, { def: heat.id }), /sólo tiene una versión/);
  assert.throws(() => library.setVersions(bn.id, { def: heat.id }), /no encontrada/);

  // etiquetas: las del título, y se quitan aunque las tuviera otra versión; sin perder los nombres
  library.setCustom(color.id, { tags: ['4K'] });
  assert.deepStrictEqual(library.item(bn.id).tags, ['4K']);
  library.setTags(bn.id, []);
  assert.strictEqual(library.item(bn.id).tags, undefined);
  assert.strictEqual(library.item(bn.id).versions[0].label, 'Coloreada 2007');

  // lo que coloca aMule: con el nombre elegido desde el primer escaneo
  const got = P("It's a Wonderful Life (1946) - Coloreada.mkv");
  mk(got);
  library.pinMatch('movie', got, 1585, 'Coloreada: 2007');
  await library.scan();
  assert.ok(film('ana')[0].versions.some(v => v.label === 'Coloreada: 2007'), 'versión recién descargada');

  // una colección con dos de sus versiones: una sola vez, y también por su ficha
  library.collectionOp('admin', { op: 'create', name: 'Navidad', items: [color.id, bn.id, 'movie:1585', heat.id] });
  assert.deepStrictEqual(library.collectionsView('ana')[0].items, [bn.id, heat.id]);
  assert.strictEqual(library.idOfTmdb('movie', 1585), bn.id);
  assert.strictEqual(library.notifications('ana').items.filter(n => n.id === color.id).length, 0);

  library.watcher.stop();
  clearInterval(library.history.timer);
  console.log('versions-test: OK');
  setTimeout(() => { fs.rmSync(tmp, { recursive: true, force: true }); process.exit(0); }, 600);
})().catch(e => { console.error(e); process.exit(1); });
