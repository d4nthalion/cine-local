// Menú de una carátula con el botón derecho y títulos ocultos (modo local, TMDB simulado):
//   npx electron test/card-menu-ui-test.js <carpetaTemporal> <carpetaCapturas>
const { app, protocol, shell, clipboard, nativeImage } = require('electron');
const path = require('path'); const fs = require('fs');
const [ud, out] = process.argv.slice(-2);
fs.rmSync(ud, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const lib = path.join(ud, 'lib');
const mk = p => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, Buffer.alloc(1e5)); const t = new Date(Date.now() - 3600e3); fs.utimesSync(p, t, t); };
const heat = path.join(lib, 'Heat (1995).mkv');
mk(heat); mk(path.join(lib, 'Alien (1979).mkv')); mk(path.join(lib, 'Sin Ficha (2001).mkv')); mk(path.join(lib, 'Naves', 'Naves S01E01.mkv')); mk(path.join(lib, 'Naves', 'Naves S01E02.mkv'));
fs.mkdirSync(path.join(ud, 'local', 'users'), { recursive: true });
fs.writeFileSync(path.join(ud, 'settings.json'), JSON.stringify({ autoUpdate: false, localMode: true }));
fs.writeFileSync(path.join(ud, 'local', 'settings.json'), JSON.stringify({ libraryPath: lib, tmdbKey: 'prueba', metaLang: 'es-ES' }));
fs.writeFileSync(path.join(ud, 'local', 'users', 'local.json'), JSON.stringify({ progress: { [heat]: { pos: 3000, dur: 7800, watched: false, at: Date.now() } }, favorites: [], lists: [], lastPlayed: {}, prefs: {} }));
app.setPath('userData', ud);
app.commandLine.appendSwitch('no-sandbox');
const json = d => new Response(JSON.stringify(d), { headers: { 'content-type': 'application/json' } });
// carátula simulada de 40 × 60
const PIC = nativeImage.createFromBitmap(Buffer.alloc(40 * 60 * 4, 200), { width: 40, height: 60 }).toPNG(), asked = [], opened = [];
shell.openExternal = async u => { opened.push(u); };
const MOVIES = { 949: ['Heat', '1995-12-15'], 348: ['Alien', '1979-05-25'] };
function fakeTmdb(url) {
  const u = new URL(url), p = u.pathname.replace(/^\/3/, ''), q = (u.searchParams.get('query') || '').toLowerCase(); let m;
  if (p === '/search/movie') return json({ results: Object.entries(MOVIES).filter(([, x]) => x[0].toLowerCase() === q).map(([id, [t, d]]) => ({ id: +id, title: t, original_title: t, release_date: d, vote_count: 500 })) });
  if (p === '/search/tv') return json({ results: q === 'naves' ? [{ id: 7, name: 'Naves', original_name: 'Naves', first_air_date: '2001-01-01', vote_count: 90 }] : [] });
  if ((m = /^\/movie\/(\d+)$/.exec(p)) && MOVIES[m[1]]) return json({ id: +m[1], title: MOVIES[m[1]][0], original_title: MOVIES[m[1]][0], release_date: MOVIES[m[1]][1], runtime: 130, overview: 'x', genres: [], poster_path: '/' + m[1] + '.jpg' });
  if (p === '/tv/7') return json({ id: 7, name: 'Naves', original_name: 'Naves', status: 'Ended', first_air_date: '2001-01-01', last_air_date: '2001-02-01', genres: [], seasons: [] });
  return json({ results: [] });
}
app.whenReady().then(() => protocol.handle('https', req => (/image\.tmdb\.org/.test(req.url) ? (asked.push(req.url), new Response(PIC, { headers: { 'content-type': 'image/png', 'access-control-allow-origin': '*' } })) : /themoviedb\.org/.test(req.url) ? fakeTmdb(req.url) : new Response('', { status: 404 }))));
require('../src/main/main.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
let failed = false;
const check = (c, m) => { console.log((c ? 'ok - ' : 'FALLO - ') + m); if (!c) failed = true; };
app.on('browser-window-created', async (_e, win) => {
  const small = require('electron').screen.getAllDisplays().find(d => d.bounds.x === 2560);
  if (small) win.setBounds(small.workArea);
  win.webContents.once('did-finish-load', async () => {
    const js = s => win.webContents.executeJavaScript(s);
    const snap = async n => { await wait(400); fs.writeFileSync(path.join(out, n + '.png'), (await win.webContents.capturePage()).toPNG()); };
    win.webContents.on('console-message', (_e, l, m) => { if (l >= 2) console.log('[r]', m); });
    // clic de verdad en el centro de un elemento
    const click = async (sel, button = 'left') => {
      const r = await js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(), z = window.devicePixelRatio; return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`);
      await wait(150);
      const z = win.webContents.getZoomFactor(), at = { x: Math.round(r.x * z), y: Math.round(r.y * z), button, clickCount: 1 };
      win.webContents.sendInputEvent({ type: 'mouseDown', ...at }); win.webContents.sendInputEvent({ type: 'mouseUp', ...at });
      await wait(350);
    };
    const labels = () => js("[...document.querySelectorAll('.card-menu button')].map(b => b.textContent)");
    const pick = async t => { await js(`[...document.querySelectorAll('.card-menu button')].find(b => b.textContent.startsWith(${JSON.stringify(t)})).click()`); await wait(500); };
    const titles = sel => js(`[...document.querySelectorAll('${sel} .cap .t')].map(x => x.textContent)`);
    try {
      for (let i = 0; i < 40 && !(await js("S.lib.items.length === 4 && S.lib.items.filter(i => i.meta?.tmdbId).length === 3 && !S.lib.fetching")); i++) await wait(500);
      const id = await js("Object.fromEntries(S.lib.items.map(i => [i.title, i.id]))");
      const card = t => `.grid .card[data-open="${id[t]}"]`;
      await js("go('movies')"); await wait(500);
      await click(card('Alien'), 'right'); await snap('menu-1');
      let l = await labels();
      check(l[0] === 'Reproducir' && ['Ver ficha', 'Marcar como visto', 'Añadir a la Watchlist', 'Ocultar de Inicio y Películas', 'Cambiar carátula'].every(x => l.includes(x)), 'menú: ' + l.join(' | '));
      check(await js("(() => { const r = document.querySelector('.card-menu').getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })()"), 'dentro de la ventana');
      check(await js("S.route.name === 'movies'"), 'el clic derecho no abre la ficha');
      await js("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
      check(!(await labels()).length && await js("S.route.name === 'movies'"), 'Escape cierra el menú y no sale de la página');
      await click(card('Alien'), 'right'); await pick('Marcar como visto');
      check(await js(`isSeen(byId('${id.Alien}'))`) && !(await labels()).length, 'marcada como vista');
      await click(card('Alien'), 'right');
      check((await labels()).includes('Marcar como no visto'), 'y se puede desmarcar');
      await pick('Añadir a la Watchlist');
      check(await js("inWatchlist('movie:348')"), 'en la Watchlist');
      // el botón de la carátula: al pasar el ratón
      const wlBtn = card('Alien') + ' .card-wl', over = async sel => {
        const r = await js(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`), z = win.webContents.getZoomFactor();
        win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(r.x * z), y: Math.round(r.y * z) }); await wait(400);
        return js(`getComputedStyle(document.querySelector(${JSON.stringify(sel)})).opacity`);
      };
      await over('.page-title'); const off = await js(`getComputedStyle(document.querySelector(${JSON.stringify(wlBtn)})).opacity`);
      check(off === '0' && await over(wlBtn) === '1' && await js(`document.querySelector(${JSON.stringify(wlBtn)}).classList.contains('on')`), 'botón de Watchlist sólo al pasar el ratón, y marcado');
      await snap('menu-3-watchlist');
      await click(wlBtn);
      check(!(await js("inWatchlist('movie:348')")) && await js("S.route.name === 'movies'"), 'la quita sin abrir la ficha');
      await click(wlBtn);
      check(await js("inWatchlist('movie:348')") && await js("S.route.name === 'movies'"), 'y la vuelve a poner');
      // la imagen: copiarla y abrirla a tamaño completo (se deja el portapapeles como estaba)
      const had = clipboard.readText(), hadImg = clipboard.readImage();
      await click(card('Alien'), 'right'); await pick('Copiar imagen'); await wait(500);
      const size = clipboard.readImage().getSize();
      if (!hadImg.isEmpty()) clipboard.writeImage(hadImg); else if (had) clipboard.writeText(had); else clipboard.clear();
      check(size.width === 40 && size.height === 60 && asked.some(u => u.endsWith('/original/348.jpg')), 'imagen copiada, la de tamaño completo: ' + JSON.stringify(size));
      await click(card('Alien'), 'right'); await pick('Abrir imagen'); await wait(200);
      check(/\/t\/p\/original\/348\.jpg$/.test(opened[0] || ''), 'abierta en el navegador: ' + opened);
      await click(card('Sin Ficha'), 'right');
      check(!(await labels()).some(x => /imagen/.test(x)), 'sin carátula, no se ofrece');
      await js('closeCardMenu()');
      // ocultar: con ficha y sin ella
      await click(card('Heat'), 'right');
      check((await labels())[0] === 'Continuar' && (await labels())[1] === 'Desde el principio', 'a medias: continuar o desde el principio');
      await pick('Ocultar');
      check(!(await titles('.grid')).includes('Heat') && (await titles('.grid')).length === 2, 'oculta en Películas: ' + await titles('.grid'));
      await click(card('Sin Ficha'), 'right'); await pick('Ocultar');
      check((await titles('.grid')).join() === 'Alien', 'oculta también una sin ficha');
      check(await js("/Ocultas · 2/.test(document.querySelector('.toolbar').textContent) && /Todas · 1/.test(document.querySelector('.toolbar').textContent)"), 'filtro Ocultas y recuentos');
      await js("go('home')"); await wait(600);
      check(!/Heat|Sin Ficha/.test(await js("document.querySelector('#view').textContent")), 'tampoco en Inicio (ni en Continuar viendo)');
      check(JSON.stringify(Object.keys((await js('window.api.getLibrary()')).hidden)).includes('movie:949'), 'guardado en el servidor');
      await js("go('movies')"); await wait(300); await js("document.querySelector('[data-seen=hidden]').click()"); await snap('menu-2-ocultas');
      check((await titles('.grid')).sort().join() === 'Heat,Sin Ficha', 'el filtro enseña las ocultas');
      await click(card('Heat'), 'right'); await pick('Volver a mostrar');
      await click(card('Sin Ficha'), 'right'); await pick('Volver a mostrar');
      check((await titles('.grid')).length === 3 && await js("S.filters.movies.seen === 'all'"), 'recuperadas');
      // serie y Continuar viendo
      await js("go('home')"); await wait(600);
      await click('.card.wide[data-play]', 'right');
      check((await labels()).includes('Quitar de Continuar viendo'), 'en Continuar viendo: ' + (await labels()).join(' | '));
      await js("go('series')"); await wait(500);
      await click(card('Naves'), 'right'); l = await labels();
      check(l[0] === 'Reproducir T1:E1' && l.includes('Marcar toda la serie como vista'), 'serie: ' + l.join(' | '));
      await click('.page-title');
      check(!(await labels()).length && await js("S.route.name === 'series'"), 'un clic fuera lo cierra');
    } catch (e) { console.log('ERROR', e); failed = true; }
    app.exit(failed ? 1 : 0);
  });
});
