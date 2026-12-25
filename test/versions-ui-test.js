// Versiones de una película en la ficha (modo local, TMDB simulado):
//   npx electron test/versions-ui-test.js <carpetaTemporal> <carpetaCapturas>
const { app, protocol } = require('electron');
const path = require('path'); const fs = require('fs');
const [ud, out] = process.argv.slice(-2);
fs.rmSync(ud, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const lib = path.join(ud, 'lib');
const mk = p => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, Buffer.alloc(1e5)); const t = new Date(Date.now() - 3600e3); fs.utimesSync(p, t, t); };
const bn = path.join(lib, 'Qué bello es vivir (1946) blanco y negro.mkv'), color = path.join(lib, 'Qué bello es vivir (1946) en color.mkv');
mk(bn); mk(color);
mk(path.join(lib, 'Heat (1995).mkv'));
fs.mkdirSync(path.join(ud, 'local', 'users'), { recursive: true });
fs.writeFileSync(path.join(ud, 'settings.json'), JSON.stringify({ autoUpdate: false, localMode: true }));
fs.writeFileSync(path.join(ud, 'local', 'settings.json'), JSON.stringify({ libraryPath: lib, tmdbKey: 'prueba', metaLang: 'es-ES' }));
fs.writeFileSync(path.join(ud, 'local', 'users', 'local.json'), JSON.stringify({ progress: { [color]: { pos: 3000, dur: 7800, watched: false, at: Date.now() } }, favorites: [], lists: [], lastPlayed: {}, prefs: {} }));
app.setPath('userData', ud);
app.commandLine.appendSwitch('no-sandbox');

const MOVIES = { 1585: ['¡Qué bello es vivir!', '1946-12-20', 'bello'], 949: ['Heat', '1995-12-15', 'heat'] };
const json = d => new Response(JSON.stringify(d), { headers: { 'content-type': 'application/json' } });
function fakeTmdb(url) {
  const u = new URL(url), p = u.pathname.replace(/^\/3/, ''), q = (u.searchParams.get('query') || '').toLowerCase();
  if (p === '/search/movie') return json({ results: Object.entries(MOVIES).filter(([, x]) => q.includes(x[2])).map(([id, [t, d]]) => ({ id: +id, title: t, original_title: t, release_date: d, popularity: 50, vote_count: 500 })) });
  const m = /^\/movie\/(\d+)$/.exec(p);
  if (m && MOVIES[m[1]]) {
    const [t, d] = MOVIES[m[1]];
    return json({ id: +m[1], title: t, original_title: t, release_date: d, runtime: 130, overview: 'Un ángel ayuda a un hombre desesperado.', genres: [], credits: { cast: [], crew: [] }, images: { logos: [], backdrops: [] }, release_dates: { results: [] }, videos: { results: [] }, recommendations: { results: [] } });
  }
  return json({ results: [] });
}
app.whenReady().then(() => protocol.handle('https', req => (/themoviedb\.org/.test(req.url) ? fakeTmdb(req.url) : new Response('', { status: 404 }))));
require('../src/main/main.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
let failed = false;
const check = (c, m) => { console.log((c ? 'ok - ' : 'FALLO - ') + m); if (!c) failed = true; };
app.on('browser-window-created', async (_e, win) => {
  // en la pantalla pequeña, si la hay
  const small = require('electron').screen.getAllDisplays().find(d => d.bounds.x === 2560);
  if (small) win.setBounds(small.workArea);
  win.webContents.once('did-finish-load', async () => {
    const js = s => win.webContents.executeJavaScript(s);
    const snap = async n => { await wait(600); fs.writeFileSync(path.join(out, n + '.png'), (await win.webContents.capturePage()).toPNG()); };
    win.webContents.on('console-message', (_e, l, m) => { if (l >= 2) console.log('[r]', m); });
    try {
      for (let i = 0; i < 40 && !(await js("S.lib.items.filter(i => i.meta?.tmdbId).length === 2")); i++) await wait(500);
      check(await js('S.lib.items.length === 2'), 'la película sale una sola vez');
      const id = await js("S.lib.items.find(i => i.versions).id");
      await js("go('movies')"); await snap('1-peliculas');
      check(await js(`document.querySelectorAll('.card[data-open="${id}"]').length === 1`), 'una carátula en Películas');
      await js(`go('detail', { id: '${id}' })`); await snap('2-ficha');
      const chips = () => js("JSON.stringify([...document.querySelectorAll('.versions .chip')].map(c => [c.textContent, c.classList.contains('on')]))").then(JSON.parse);
      let c = await chips();
      check(c.length === 2 && c.find(x => x[1])?.[0].startsWith('En color'), 'marcada la que se dejó a medias: ' + JSON.stringify(c));
      check(await js("/Continuar/.test(document.querySelector('.detail .btn-primary').textContent)"), 'botón Continuar');
      await js("[...document.querySelectorAll('.versions .chip')].find(c => /Blanco/.test(c.textContent)).click()");
      c = await chips();
      check(c.find(x => x[1])?.[0] === 'Blanco y negro', 'se elige la otra');
      check(await js("/Reproducir/.test(document.querySelector('.detail .btn-primary').textContent)"), 'su botón, Reproducir');
      // gestionar: nombre y por defecto
      await js(`editVersions('${id}')`); await snap('3-versiones');
      await js("(() => { const i = [...document.querySelectorAll('[data-ver]')].find(x => x.placeholder === 'En color'); i.value = 'Coloreada'; document.querySelector(`[name=verDef][value=\"${i.dataset.ver}\"]`).checked = true; document.querySelector('#verSave').click(); })()");
      await wait(1500);
      c = await chips();
      check(c[0][0].startsWith('Coloreada'), 'nombre cambiado y la primera: ' + JSON.stringify(c));
      // vista / no vista: la película entera
      await js(`markPaths([byId('${id}').path], false)`); await wait(300);
      check(await js('Object.keys(S.lib.progress).length === 0'), '«no vista» quita el progreso de todas');
      await snap('4-final');
      // descargar otra: reconoce la película que ya se tiene y propone el nombre de la versión
      await js("window.__plan = placeDialog({ mode: 'download', name: 'Que.bello.es.vivir.(1946).Extendida.[BDrip.1080p].mkv' }); 0"); await snap('5-descarga');
      check(await js("/¿Es otra versión de/.test(document.querySelector('#plEntry').textContent) && document.querySelector('#plVer').classList.contains('hidden')"), 'descargas: pregunta si es otra versión');
      await js("document.querySelector('[data-act=same]').click()"); await snap('6-descarga-version');
      check(await js("document.querySelector('[name=version]').value === 'Extendida'"), 'propone el nombre que dice el archivo');
      await js("document.querySelector('[data-r=\"1\"]').click()");
      const plan = await js('window.__plan');
      check(plan.version === 'Extendida' && plan.entry.tmdb === 1585, 'y se envía: ' + JSON.stringify(plan));
      await js("window.__plan = placeDialog({ mode: 'download', name: 'Alien.1979.mkv' }); 0");
      check(await js("!document.querySelector('[data-act=same]')"), 'de una que no se tiene, no pregunta');
      await js("document.querySelector('[data-r=\"0\"]').click()");
      // corregir una de ellas la separa
      const other = await js(`byId('${id}').versions.find(v => v.label === 'Coloreada').id`);
      await js(`window.api.identify({ itemId: '${other}', tmdbId: 949 })`); await wait(1000);
      check(await js(`!byId('${id}').versions && S.lib.items.find(i => i.meta.tmdbId === 949).versions.length === 2`), 'al corregir la ficha de una, pasa a la otra película');
    } catch (e) { console.log('ERROR', e); failed = true; }
    app.exit(failed ? 1 : 0);
  });
});
