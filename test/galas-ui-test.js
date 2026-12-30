// Página «Premios» contra el servidor de verdad (galas.json ya lleno con galas reales, sin salir a Internet):
//   npx electron test/galas-ui-test.js <carpetaTemporal> <carpetaCapturas>
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const { AWARDS } = require('../src/main/galas');
const [ud, out] = process.argv.slice(-2);
fs.rmSync(ud, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
const data = path.join(ud, 'data'), media = path.join(ud, 'media');
for (const d of [path.join(data, 'users'), media]) fs.mkdirSync(d, { recursive: true });
const put = (f, v) => fs.writeFileSync(path.join(data, f), JSON.stringify(v));
const G = require('./fixtures/galas.json'), day = n => new Date(Date.now() + n * 864e5).toLocaleDateString('sv-SE');
G['bafta:2027'] = G['goya:2027']; delete G['goya:2027'];   // una gala con nominados y sin ganadores, para los BAFTA
Object.assign(G['oscar:2027'], { noms: day(22), gala: day(74) }); Object.assign(G['bafta:2027'], { gala: day(38) });
const store = Object.fromEntries(Object.entries(G).map(([k, d]) => [k, { at: Date.now(), d }]));
// las que faltan, como si aún no tuvieran nada: así no se pide ninguna
for (const a of Object.keys(AWARDS)) for (let y = 2025; y < 2060; y++) store[`${a}:${y}`] ||= { at: Date.now() + 4e11, d: { gala: null, noms: null, state: '', cats: [], works: [], count: [] } };
put('galas.json', store);
// en la biblioteca: tres nominadas de 2026, una de ellas vista
const idOf = p => require('crypto').createHash('sha1').update(('movie:' + p).toLowerCase()).digest('hex').slice(0, 12);
const OWN = [[1054867, 'Una batalla tras otra'], [1233413, 'Los pecadores (mi título)'], [858024, 'Hamnet']];
const items = OWN.map(([, title]) => { const p = path.join(media, title + ' (2025).mkv'); fs.writeFileSync(p, Buffer.alloc(1e5)); return { id: idOf(p), type: 'movie', path: p, fileName: path.basename(p), title, year: 2025, size: 1e5, added: 1 }; });
put('settings.json', { roots: [], tmdbKey: '' }); put('library.json', { items, scannedAt: Date.now(), error: null });
put('metadata.json', Object.fromEntries(OWN.map(([id, title], i) => [items[i].id, { tmdbId: id, meta: { tmdbId: id, title, year: 2025, genres: [], cast: [], directors: [] }, at: Date.now() }])));
app.setPath('userData', path.join(ud, 'electron'));
const wait = ms => new Promise(r => setTimeout(r, ms));
let failed = false;
const check = (c, m) => { console.log((c ? 'ok - ' : 'FALLO - ') + m); if (!c) failed = true; };
app.whenReady().then(async () => {
  const U = 'http://127.0.0.1:18237';
  const srv = spawn('node', ['server/index.js'], { cwd: path.join(__dirname, '..'), stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, CINELOCAL_AUTH: 'none', CINELOCAL_AWARDS: 'off', CINELOCAL_DATA: data, CINELOCAL_LIBRARY: media, PORT: '18237', HOST: '127.0.0.1' } });
  const win = new BrowserWindow({ x: 2570, y: 10, width: 1260, height: 690 });
  const js = s => win.webContents.executeJavaScript(s, true);
  const until = async (s, n = 40) => { for (let i = 0; i < n; i++) { if (await js(s).catch(() => false)) return true; await wait(150); } return false; };
  const snap = async (n, h) => { if (h) { win.setContentSize(win.getContentSize()[0], h); } await wait(900); fs.writeFileSync(path.join(out, n + '.png'), (await win.webContents.capturePage()).toPNG()); };
  const T = s => js(`document.querySelector(${JSON.stringify(s)})?.innerText.replace(/\\s+/g, ' ')`);
  win.webContents.on('console-message', (_e, l, m) => { if (l >= 3) { console.log('[r]', m); if (/Error/.test(m) && !/Failed to load resource/.test(m)) failed = true; } });
  try {
    for (let i = 0; i < 40; i++) { try { await fetch(U); break; } catch { await wait(150); } }
    await win.loadURL(U + '/'); await until("!!document.querySelector('#nav [data-nav=movies]')"); await wait(500);
    await js("document.querySelector('#nav [data-nav=movies]').click()"); check(await until("!!document.querySelector('.page-tabs [data-nav=awards]')") && await js("!document.querySelector('#nav [data-nav=awards]')"), 'es una pestaña de Películas');
    await js("document.querySelector('.page-tabs [data-nav=awards]').click()");
    check(await until("document.querySelectorAll('.ga-card').length === 12"), 'del menú, a la última con algo: la criba, con sus 12 categorías');
    check(/Óscar 2027/.test(await T('.ga-head h2')) && await js("location.pathname === '/peliculas/premios' && document.querySelector('#nav .active').dataset.nav === 'movies'"), 'título y menú: ' + await T('.ga-head h2'));
    check(/Primera criba.*Ya publicada: 12 categorías.*Nominaciones.*Faltan 22 días.*Gala.*Faltan 74 días/.test(await T('.ga-steps')), 'las fechas: ' + await T('.ga-steps'));
    check(await js("document.querySelectorAll('.ga-card')[0].querySelectorAll('.ga-cell').length === 6 && document.querySelector('.ga-arrow:last-of-type').disabled && !document.querySelector('.cal-seg')"), 'seis carátulas y no hay año siguiente');
    await snap('premios-1-criba');
    await js("document.querySelector('[data-ga-open]').click()");
    check(await js("document.querySelectorAll('.ga-card')[0].querySelectorAll('.ga-cell').length === 15 && /España/.test(document.querySelector('.ga-card.wide').innerText)"), 'ver las 15, con su país');
    await js("document.querySelector('.ga-arrow[title=\"2026\"]').click()");
    check(await until("document.querySelectorAll('.ga-main .ga-cell').length === 10") && await js("location.pathname === '/peliculas/premios/oscar/2026'"), 'año anterior, con su dirección');
    check(await js("document.querySelectorAll('.ga-card').length === 23 && !document.querySelector('.ga-steps')"), 'las otras 23 categorías');
    check(/Ganadora Una batalla tras otra/.test(await T('.ga-cell.won')) && await js("!!document.querySelector('.ga-cell.won .ga-mark.own[data-open]')"), 'la ganadora, y la marca de la biblioteca');
    check(/Los pecadores \(mi título\)/.test(await T('.ga-main')), 'con el título que tiene aquí');
    check(/Mejor dirección Paul Thomas Anderson Una batalla tras otra Chloé Zhao · Hamnet/.test(await T('.ga-card')), 'dirección: ' + (await T('.ga-card')).slice(0, 90));
    check(await js("[...document.querySelectorAll('.ga-card')].some(c => /canción/.test(c.innerText) && /«Golden»/.test(c.innerText)) && [...document.querySelectorAll('.ga-card')].some(c => /internacional/.test(c.innerText) && /España/.test(c.innerText)) && [...document.querySelectorAll('.ga-card')].find(c => /corto de ficción/.test(c.innerText)).querySelectorAll('.ga-top, li.won').length === 2"), 'canción, país y un premio compartido');
    check(await js("document.querySelector('#view').scrollWidth <= innerWidth"), 'sin desbordar');
    await snap('premios-2-categorias');
    await js("document.querySelectorAll('.ga-card')[4].scrollIntoView({ behavior: 'instant' })"); await snap('premios-3-categorias');
    // la Watchlist, sin salir de la página
    await js("document.querySelector('#view').scrollTo({ top: 0, behavior: 'instant' }); document.querySelector('.ga-main .ga-mark.add').click()");
    check(await until("!!document.querySelector('.ga-main .ga-mark.saved')") && await js("location.pathname === '/peliculas/premios/oscar/2026'"), 'a la Watchlist');
    await js(`(async () => { const it = S.lib.items.find(i => /batalla/.test(i.title)); document.body.insertAdjacentHTML('beforeend', '<button id="x" data-action="mark-all" data-id="' + it.id + '" data-watched="1"></button>'); document.querySelector('#x').click(); })()`);
    check(await until("!!document.querySelector('.ga-cell.won .ga-mark.seen')"), 'al marcarla como vista, su marca');
    await js("document.querySelector('[data-ga-view=films]').click()");
    check(await js("document.querySelectorAll('.ga-film').length === 15 && location.search === '?ver=peliculas'"), 'por películas');
    check(/Los pecadores \(mi título\) 16 nominaciones 4 Óscar/.test(await T('.ga-film')) && await js("document.querySelector('.ga-dots').querySelectorAll('.on').length === 4 && document.querySelector('.ga-dots').children.length === 16"), 'recuento: ' + await T('.ga-film'));
    await js("document.querySelector('#view').scrollTo({ top: 0, behavior: 'instant' })"); await snap('premios-4-peliculas');
    await js("document.querySelector('[data-ga-all]').click()"); check(await js("document.querySelectorAll('.ga-film').length === 50"), 'todos los títulos');
    await js("document.querySelector('.ga-film .ga-link').click()"); check(await until("location.pathname.startsWith('/peliculas/')"), 'un título abre su ficha');
    await js('history.back()'); check(await until("document.querySelectorAll('.ga-film').length > 0 && location.search === '?ver=peliculas'"), 'y atrás vuelve a lo mismo');
    await js("document.querySelector('[data-ga-view=\"\"]').click()");
    await js("document.querySelector('[data-ga-award=bafta]').click()"); await wait(400);
    await win.loadURL(U + '/peliculas/premios/bafta/2027'); check(await until("/BAFTA 2027/.test(document.querySelector('.ga-head h2')?.innerText)") && /Nominaciones Ya publicadas Gala/.test(await T('.ga-steps')), 'los BAFTA, con nominados y sin ganadores: ' + await T('.ga-steps'));
    check(await js("document.querySelectorAll('.ga-main .ga-cell').length === 5 && !document.querySelector('.ga-won, .ga-top') && document.querySelectorAll('.ga-card')[0].querySelectorAll('li').length === 5"), 'los cinco de cada categoría'); await snap('premios-5-nominados');
    await win.loadURL(U + '/premios/globos-de-oro/1993'); check(await until("document.querySelectorAll('.ga-main').length === 2"), 'los Globos: drama y comedia'); await snap('premios-6-globos');
    await win.loadURL(U + '/premios/oscar/1930-2'); check(await until("/1930 \\(2/.test(document.querySelector('.ga-head h2')?.innerText)"), 'el año con dos galas');
    await js("(() => { const s = document.querySelector('[data-ga-pick]'); s.value = '2026'; s.dispatchEvent(new Event('change', { bubbles: true })); })()"); check(await until("location.pathname === '/peliculas/premios/oscar/2026' && document.querySelectorAll('.ga-main .ga-cell').length === 10"), 'elegir el año en el desplegable');
    await js("document.querySelector('.ga-card [data-director]').click()"); check(await until("location.pathname.startsWith('/directores/p')"), 'una persona abre su página');
    await win.loadURL(U + '/premios/goya/2026'); check(await until("/Óscar 2027/.test(document.querySelector('.ga-head h2')?.innerText)") && await js("[...document.querySelectorAll('.ga-tab')].map(b => b.dataset.gaAward).join() === 'oscar,globo,bafta'") && (await fetch(U + '/api/galas/goya')).status === 400, 'los Goya no están');
    await win.loadURL(U + '/premios/bafta/2026'); check(await until("/No hay datos/.test(document.querySelector('.ga-page .empty')?.innerText)"), 'una sin datos lo dice');
    const bad = await fetch(U + '/api/galas/otra'); check(bad.status === 400 && (await fetch(U + '/api/galas/oscar?year=../x')).status === 400, 'petición no válida');
    win.setMinimumSize(300, 300); win.setContentSize(390, 690); await win.loadURL(U + '/premios/oscar/2026'); await until("!!document.querySelector('.ga-card')");
    check(await js("document.querySelector('#view').scrollWidth <= innerWidth"), 'cabe en un móvil'); await snap('premios-7-movil');
    await js("document.querySelector('.ga-card').scrollIntoView({ behavior: 'instant' })"); await snap('premios-8-movil');
    await js("document.querySelector('[data-ga-view=films]').click()"); check(await js("document.querySelector('#view').scrollWidth <= innerWidth"), 'y por películas'); await js("document.querySelector('#view').scrollTo({ top: 0, behavior: 'instant' })"); await snap('premios-9-movil');
  } catch (e) { console.log(e); failed = true; }
  srv.kill(); app.exit(failed ? 1 : 0);
});
