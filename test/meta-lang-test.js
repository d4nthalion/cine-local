// Pruebas de las fichas en varios idiomas (server/library.js): node test/meta-lang-test.js
// Con un TMDB falso: cada usuario ve las suyas, los otros idiomas usan el mismo id (sin volver a emparejar)
// y un idioma nuevo se descarga al elegirlo
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Library } = require('../server/library');

let failed = 0;
async function t(name, fn) {
  try { await fn(); console.log('ok  ', name); }
  catch (e) { failed++; console.log('FAIL', name, '\n    ', e.stack || e); }
}

const TITLES = { 'es-ES': 'Terminator 2: El juicio final', 'en-US': 'Terminator 2: Judgment Day', 'fr-FR': 'Terminator 2 : Le Jugement dernier' };
const calls = [];
const fakeFetch = async (url) => {
  const u = new URL(url);
  const lang = u.searchParams.get('language');
  calls.push(u.pathname + ' ' + (lang || ''));
  const body = u.pathname.endsWith('/search/movie')
    ? { results: [{ id: 280, title: TITLES[lang], original_title: 'Terminator 2: Judgment Day', release_date: '1991-07-03', vote_count: 15000 }] }
    : u.pathname.endsWith('/movie/124414') ? { id: 124414, title: lang === 'es-ES' ? 'Obrazy starého sveta' : 'Pictures of the Old World', poster_path: `/${lang}.jpg`, overview: lang }
    : u.pathname.endsWith('/movie/280') ? { id: 280, title: TITLES[lang], release_date: '1991-07-03', overview: 'x', genres: [] }
    : {};
  return { status: 200, ok: true, json: async () => body };
};

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-lang-'));
  const media = path.join(dir, 'media');
  fs.mkdirSync(media);
  fs.writeFileSync(path.join(media, 'Terminator 2 (1991).mkv'), 'x');
  fs.utimesSync(path.join(media, 'Terminator 2 (1991).mkv'), new Date(2020, 0, 1), new Date(2020, 0, 1));
  const lib = new Library(path.join(dir, 'data'), { defaults: { libraryPath: media, tmdbKey: 'k', metaLang: 'en-US', autoWatch: false }, fetch: fakeFetch });
  await lib.scan();
  while (lib.fetching) await new Promise(r => setTimeout(r, 20));
  const id = lib.library.data.items[0].id;
  const titleFor = u => lib.view(u).items[0].meta?.title;

  await t('el principal y los descargados (español) con la misma ficha de TMDB', () => {
    assert.strictEqual(titleFor('ana'), TITLES['en-US']);
    assert.strictEqual(lib.langStore('es-ES').data[id].tmdbId, 280);
    // se emparejó una sola vez (una búsqueda en cada idioma: el de las fichas y el otro de español/inglés)
    assert.deepStrictEqual(calls.filter(c => c.startsWith('/3/search')).map(c => c.split(' ')[1]).sort(), ['en-US', 'es-ES']);
  });

  await t('cada usuario ve su idioma (lista y ficha completa)', () => {
    lib.setPrefs('luis', { userMetaLang: 'es-ES' });
    assert.strictEqual(titleFor('luis'), TITLES['es-ES']);
    assert.strictEqual(lib.item(id, 'luis').meta.title, TITLES['es-ES']);
    assert.strictEqual(titleFor('ana'), TITLES['en-US']);
  });

  await t('un idioma nuevo se descarga al elegirlo, sin volver a buscar en TMDB', async () => {
    const before = calls.length;
    lib.setPrefs('eva', { userMetaLang: 'fr-FR' });
    assert.ok(lib.settings.data.metaLangs.includes('fr-FR'));
    while (lib.fetching || !lib.langStore('fr-FR').data[id]) await new Promise(r => setTimeout(r, 20));
    assert.strictEqual(titleFor('eva'), TITLES['fr-FR']);
    assert.deepStrictEqual(calls.slice(before).filter(c => c.startsWith('/3/search')), []);
  });

  await t('volver al del servidor y un valor no válido', () => {
    lib.setPrefs('luis', { userMetaLang: '' });
    assert.strictEqual(titleFor('luis'), TITLES['en-US']);
    lib.setPrefs('luis', { userMetaLang: '../x' });
    assert.strictEqual(lib.langOf('luis'), 'en-US');
  });

  await t('la biblioteca guardada se rehace sólo si cambia la biblioteca, el idioma o los datos del usuario', () => {
    const k0 = lib.cacheKey('ana');
    assert.strictEqual(lib.cacheKey('ana'), k0);
    assert.strictEqual(lib.items('en-US', true), lib.items('en-US', true));   // la misma lista, sin rehacerla
    lib.markProgress('ana', { paths: [lib.library.data.items[0].path], watched: true });
    const k1 = lib.cacheKey('ana');
    assert.notStrictEqual(k1, k0);                                         // su progreso
    lib.setPrefs('ana', { userMetaLang: 'es-ES' });
    assert.notStrictEqual(lib.cacheKey('ana'), k1);                        // su idioma (y sus preferencias)
    const k2 = lib.cacheKey('ana');
    const before = lib.items('es-ES', true);
    lib.emit('library');
    assert.notStrictEqual(lib.cacheKey('ana'), k2);                        // la biblioteca
    assert.notStrictEqual(lib.items('es-ES', true), before);
    assert.strictEqual(lib.itemsJson('ana', true), JSON.stringify(lib.items('es-ES', true)));
  });

  await t('lo que no tienes de una lista sale en el idioma de cada uno (título y carátula), sin cambiar lo guardado', async () => {
    const P = 'https://image.tmdb.org/t/p/w500';
    const entry = { tmdb: 124414, type: 'movie', title: 'Guardado', year: 1972, poster: P + '/guardado.jpg' };
    const waits = u => new Promise(r => { const f = names => { if (names.includes(u)) { lib.off('titles', f); r(); } }; lib.on('titles', f); });
    const item = u => lib.view(u).lists.find(l => l.name === 'Eggers').items[0];
    lib.setPrefs('ana', { userMetaLang: 'es-ES' });
    lib.setPrefs('luis', { userMetaLang: 'en-US' });
    for (const [u, title, poster] of [['ana', 'Obrazy starého sveta', '/es-ES.jpg'], ['luis', 'Pictures of the Old World', '/en-US.jpg']]) {
      const w = waits(u), k = lib.cacheKey(u);
      const r = lib.listOp(u, { op: 'create', name: 'Eggers', entry });
      assert.strictEqual(r.at(-1).items[0].title, 'Guardado');   // mientras llega, como se guardó
      const k2 = lib.cacheKey(u);
      await w;
      assert.notStrictEqual(lib.cacheKey(u), k2);
      assert.deepStrictEqual([item(u).title, item(u).poster], [title, P + poster]);
      assert.strictEqual(lib.user(u).data.lists.find(l => l.name === 'Eggers').items[0].title, 'Guardado');
      // también en lo que devuelve cambiar una lista (la app se queda con eso)
      const l = r.at(-1);
      assert.strictEqual(lib.listOp(u, { op: 'rename', id: l.id, name: 'Eggers' }).at(-1).items[0].title, title);
    }
    const n = calls.length;
    item('ana'); item('luis');
    await new Promise(r => setTimeout(r, 30));
    assert.strictEqual(calls.length, n);   // guardado: no se vuelve a pedir
  });

  await t('las colecciones, igual (también la sinopsis); lo que falla en TMDB se queda como estaba y no se repite', async () => {
    lib.collections.data.items.push({ id: 'c1', name: 'C', items: ['movie:124414', 'movie:999'], createdAt: 1,
      extra: { 'movie:124414': { title: 'Guardado', overview: 'x' }, 'movie:999': { title: 'Otra' } } });
    const get = () => lib.collectionsView('luis')[0].missing;
    assert.deepStrictEqual(get().map(m => [m.title, m.overview]), [['Pictures of the Old World', 'en-US'], ['Otra', '']]);
    await new Promise(r => setTimeout(r, 30));
    const n = calls.length;
    assert.strictEqual(get()[1].title, 'Otra');
    await new Promise(r => setTimeout(r, 30));
    assert.strictEqual(calls.length, n);
  });

  lib.watcher.stop();
  console.log(failed ? `\n${failed} fallos` : '\nTodo bien');
  process.exit(failed ? 1 : 0);
})();
