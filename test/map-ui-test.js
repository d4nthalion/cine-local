// Mapa del cine en el perfil contra el servidor de verdad (countries.json ya lleno, sin salir a Internet):
//   npx electron test/map-ui-test.js <carpetaTemporal> <carpetaCapturas>
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const [ud, out] = process.argv.slice(-2);
fs.rmSync(ud, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
const data = path.join(ud, 'data'), media = path.join(ud, 'media');
for (const d of [path.join(data, 'history'), media]) fs.mkdirSync(d, { recursive: true });
const put = (f, v) => fs.writeFileSync(path.join(data, f), JSON.stringify(v));
const idOf = p => require('crypto').createHash('sha1').update(('movie:' + p).toLowerCase()).digest('hex').slice(0, 12);
// en la biblioteca y sin ver: dos de Japón, una de Senegal (sin nada visto) y una de Singapur (sólo un punto)
const OWN = [[901, 'Rashomon', 'JP'], [902, 'Tampopo', 'JP'], [903, 'Atlantique', 'SN'], [904, 'Ilo Ilo', 'SG']];
const items = OWN.map(([, title]) => { const p = path.join(media, title + ' (1990).mkv'); fs.writeFileSync(p, Buffer.alloc(1e5)); return { id: idOf(p), type: 'movie', path: p, fileName: path.basename(p), title, year: 1990, size: 1e5, added: 1 }; });
put('settings.json', { roots: [], tmdbKey: '' }); put('library.json', { items, scannedAt: Date.now(), error: null });
put('metadata.json', Object.fromEntries(OWN.map(([id, title], i) => [items[i].id, { tmdbId: id, meta: { tmdbId: id, title, year: 1990, genres: [], cast: [], directors: [] }, at: Date.now() }])));
const COUNT = { US: 70, GB: 30, FR: 12, JP: 9, 'ES,MX': 4, KR: 3, IT: 2, HK: 2, DE: 1, AR: 1, SE: 1 }, places = Object.fromEntries(OWN.map(([id, , c]) => [id, c])), events = [];
let id = 100, at = Date.now() - 300 * 864e5;
for (const [c, n] of Object.entries(COUNT)) for (let i = 0; i < n; i++) { id++; at += 36e5; places[id] = c; events.push({ kind: 'finish', how: 'manual', at, file: '/' + id, key: 'movie:' + id, type: 'movie', title: `${c} ${i + 1}`, year: 2000, runtime: 90 }); }
events.push({ ...events[0], at: at + 9e6, file: '/x', key: 'movie:9999', title: 'Sin situar' });
put('countries.json', places);
fs.writeFileSync(path.join(data, 'history', 'dev.jsonl'), events.map(x => JSON.stringify(x)).join('\n') + '\n');
app.setPath('userData', path.join(ud, 'electron'));
const wait = ms => new Promise(r => setTimeout(r, ms));
let failed = false;
const check = (c, m) => { console.log((c ? 'ok - ' : 'FALLO - ') + m); if (!c) failed = true; };
app.whenReady().then(async () => {
  const U = 'http://127.0.0.1:18236';
  const srv = spawn('node', ['server/index.js'], { cwd: path.join(__dirname, '..'), stdio: 'ignore', env: { ...process.env, CINELOCAL_AUTH: 'none', CINELOCAL_AWARDS: 'off', CINELOCAL_DATA: data, CINELOCAL_LIBRARY: media, PORT: '18236', HOST: '127.0.0.1' } });
  const win = new BrowserWindow({ x: 2570, y: 10, width: 1240, height: 690 });
  const js = s => win.webContents.executeJavaScript(s, true);
  const until = async (s, n = 40) => { for (let i = 0; i < n; i++) { if (await js(s).catch(() => false)) return true; await wait(200); } return false; };
  const snap = async n => { await wait(500); fs.writeFileSync(path.join(out, n + '.png'), (await win.webContents.capturePage()).toPNG()); };
  win.webContents.on('console-message', (_e, l, m) => { if (l >= 3) console.log('[r]', m); });
  try {
    for (let i = 0; i < 40; i++) { try { await fetch(U); break; } catch { await wait(150); } }
    await win.loadURL(U + '/perfil');
    check(await until("!!document.querySelector('.pf-map-sec .pf-map')"), 'el mapa sale en el perfil');
    check(await js("document.querySelector('.pf-map-top p b').textContent === '12'"), 'países: ' + await js("document.querySelector('.pf-map-top p').innerText"));
    check(await js("[...document.querySelectorAll('.pf-map-top button')].map(b => b.innerText.replace(/\\s+/g, ' ')).slice(0, 3).join() === 'Estados Unidos 70,Reino Unido 30,Francia 12'"), 'los que más');
    check(await js("document.querySelector('[data-country=US]').classList.contains('l5') && document.querySelector('path[data-country=JP]').classList.contains('l2') && document.querySelector('circle[data-country=HK]').classList.contains('l1') && !document.querySelector('path[data-country=RU]')"), 'los colores, y Hong Kong con un punto');
    check(await js("/son 1|es 1 película/.test(document.querySelector('.pf-map-wait').textContent)"), 'avisa de la que falta');
    check(await js("(() => { const a = document.querySelector('.pf-heat-wrap'), b = document.querySelector('.pf-map-sec'), c = document.querySelector('.pf-achs'); return (!a || a.compareDocumentPosition(b) & 4) && b.compareDocumentPosition(c) & 4; })()"), 'debajo del año y encima de los logros');
    await wait(1200); await js("document.querySelector('.pf-map-sec').scrollIntoView({ block: 'center', behavior: 'instant' })"); await snap('mapa-1-perfil');
    await js("document.querySelector('path[data-country=JP]').dispatchEvent(new MouseEvent('click', { bubbles: true }))");
    check(await until("document.querySelector('.pf-map-side h2')?.textContent === 'Japón'") && await js("location.pathname + location.search === '/perfil/mapa?pais=JP'"), 'pulsar un país lleva a su página');
    check(await js("document.querySelectorAll('.pf-map-films')[0].children.length === 6 && document.querySelectorAll('.pf-map-films')[1].children.length === 2"), 'lo visto y lo que hay sin ver');
    await snap('mapa-2-pagina');
    await js("document.querySelector('[data-country-all]').click()"); check(await js("document.querySelectorAll('.pf-map-films')[0].children.length === 9"), 'ver todas');
    check(await js("[...document.querySelectorAll('.pf-map-chip.new')].map(x => x.textContent).sort().join() === 'Senegal1,Singapur1'"), 'por descubrir');
    await js("document.querySelector('.pf-map-chip[data-country=SG]').scrollIntoView()"); await js("document.querySelector('.pf-map-chip[data-country=SG]').click()"); await wait(200);
    check(await js("(() => { const r = document.querySelector('.pf-map-side').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })()"), 'el panel se queda a la vista');
    check(await js("document.querySelector('.pf-map-side h2').textContent === 'Singapur' && !!document.querySelector('circle.on') && document.querySelectorAll('.pf-map-films').length === 1"), 'uno sin nada visto');
    await js("document.querySelector('.pf-map-films [data-open]').click()"); check(await until("location.pathname.startsWith('/peliculas/')"), 'una película abre su ficha');
    await js('history.back()'); check(await until("document.querySelector('.pf-map-side h2')?.textContent === 'Singapur'"), 'y atrás vuelve al mismo país');
    await js("document.querySelector('path[data-country=FR]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))"); check(await until("document.querySelector('.pf-map-side h2')?.textContent === 'Francia'"), 'con el teclado');
    await win.loadURL(U + '/perfil/mapa?pais=MX'); check(await until("document.querySelector('.pf-map-side h2')?.textContent === 'México'"), 'al recargar, el mismo');
    win.setMinimumSize(300, 300); win.setContentSize(390, 680); await wait(500);
    check(await js("document.querySelector('#view').scrollWidth <= innerWidth"), 'cabe en un móvil'); await snap('mapa-3-movil');
    await js("document.querySelector('.pf-map-chip[data-country=GB]').click()"); await wait(1200);
    check(await js("(() => { const r = document.querySelector('.pf-map-side').getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight / 2; })()"), 'en el móvil, al elegir uno se baja a sus películas: ' + await js("document.querySelector('.pf-map-side').getBoundingClientRect().top + ' de ' + innerHeight")); await snap('mapa-4-movil');
    await win.loadURL(U + '/perfil/logros'); check(await until("!!document.querySelector('.pf-ach')"), 'las demás páginas del perfil siguen');
  } catch (e) { console.log(e); failed = true; }
  srv.kill(); app.exit(failed ? 1 : 0);
});
