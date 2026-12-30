// Los premios en la ficha contra el servidor de verdad (awards.json ya lleno, sin salir a Internet):
//   npx electron test/awards-ui-test.js <carpetaTemporal> <carpetaCapturas>
const { app, BrowserWindow } = require('electron');
const fs = require('fs'); const path = require('path'); const { spawn } = require('child_process');
const [ud, out] = process.argv.slice(-2);
fs.rmSync(ud, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
const data = path.join(ud, 'data'), media = path.join(ud, 'media');
for (const d of [data, media]) fs.mkdirSync(d, { recursive: true });
const put = (f, v) => fs.writeFileSync(path.join(data, f), JSON.stringify(v));
const FILMS = [['Parásitos', 496243, 2019], ['Sólo nominada', 2, 2001], ['Sin premios', 3, 2002], ['Aún no se sabe', 4, 2003]];
const idOf = p => require('crypto').createHash('sha1').update(('movie:' + p).toLowerCase()).digest('hex').slice(0, 12);   // como scanner.js
const items = FILMS.map(([title, , year]) => { const p = path.join(media, `${title} (${year}).mkv`); fs.writeFileSync(p, Buffer.alloc(1e5)); return { id: idOf(p), type: 'movie', path: p, fileName: path.basename(p), title, year, size: 1e5, added: 1 }; });
put('settings.json', { roots: [], tmdbKey: '' });
put('library.json', { items, scannedAt: Date.now(), error: null });
const meta = ([title, tmdbId, year]) => ({ tmdbId, title, year, rating: 8.5, runtime: 133, certification: '16', genres: ['Comedia', 'Suspense', 'Drama'], overview: 'Toda la familia de Ki-taek está sin trabajo. Cuando el hijo mayor empieza a dar clases en casa de los Park, las dos familias quedan unidas.', cast: [], directors: [{ id: 1, name: 'Bong Joon-ho' }] });
put('metadata.json', Object.fromEntries(FILMS.map((f, i) => [items[i].id, { tmdbId: f[1], meta: meta(f), at: Date.now() }])));
const w = (c, y, ...p) => ({ c, y, ...(p.length ? { p } : {}) }), at = Date.now();
put('awards.json', { 'movie:496243': { at, d: [
  { k: 'oscar', won: [w('Mejor película', 2020), w('Mejor director', 2020, 'Bong Joon-ho'), w('Mejor guion original', 2020, 'Bong Joon-ho', 'Han Jin-won'), w('Mejor película de habla no inglesa', 2020)], nom: [w('Mejor diseño de producción', 2020), w('Mejor montaje', 2020)] },
  { k: 'palma', won: [w('', 2019, 'Bong Joon-ho')], nom: [] }, { k: 'globo', won: [w('Mejor película en lengua no inglesa', 2020)], nom: [w('Mejor director', 2020), w('Mejor guion', 2020)] },
  { k: 'bafta', won: [w('Mejor película de habla no inglesa', 2020), w('Mejor guion original', 2020)], nom: [w('Mejor película', 2020), w('Mejor director', 2020)] }] },
  'movie:2': { at, d: [{ k: 'oscar', won: [], nom: [w('Mejor sonido', 2002), w('<b>Mejor</b> montaje', 2002)] }, { k: 'leon', won: [], nom: [w('', 2001)] }] }, 'movie:3': { at, d: [] },
  'person:1': { at, d: [{ k: 'oscar', won: [{ c: 'Mejor director', y: 2020, w: { t: 'Parasite', m: 496243 } }, { c: 'Honorífico', y: 2024 }], nom: [{ c: 'Mejor guion', y: 2020, w: { t: 'Fuera <b>', m: 77 } }, { c: 'Mejor guion', y: 2010, w: { t: 'Sin ficha' } }, { c: 'Mejor montaje', y: 2010 }] },
    { k: 'palma', won: [{ c: '', y: 2019, w: { t: 'Parasite', m: 496243 } }], nom: [] }, { k: 'goya', won: [], nom: [{ c: 'Mejor dirección', y: 2021, w: { t: 'Una serie', s: 9 } }] }] } });
app.setPath('userData', path.join(ud, 'electron'));
const wait = ms => new Promise(r => setTimeout(r, ms));
let failed = false;
const check = (c, m) => { console.log((c ? 'ok - ' : 'FALLO - ') + m); if (!c) failed = true; };
app.whenReady().then(async () => {
  const U = 'http://127.0.0.1:18233';
  const srv = spawn('node', ['server/index.js'], { cwd: path.join(__dirname, '..'), stdio: 'ignore', env: { ...process.env, CINELOCAL_AUTH: 'none', CINELOCAL_DEV_ROLE: 'admin', CINELOCAL_AWARDS: 'off', CINELOCAL_DATA: data, CINELOCAL_LIBRARY: media, PORT: '18233', HOST: '127.0.0.1' } });
  const win = new BrowserWindow({ x: 2570, y: 10, width: 1240, height: 680 });
  const js = s => win.webContents.executeJavaScript(s);
  const until = async (s, n = 40) => { for (let i = 0; i < n; i++) { if (await js(s).catch(() => false)) return true; await wait(200); } return false; };
  const snap = async n => { await wait(600); fs.writeFileSync(path.join(out, n + '.png'), (await win.webContents.capturePage()).toPNG()); };
  const open = t => js(`go('detail', { id: S.lib.items.find(i => i.meta?.title === ${JSON.stringify(t)})?.id })`);
  win.webContents.on('console-message', (_e, l, m) => { if (l >= 3) console.log('[r]', m); });
  try {
    for (let i = 0; i < 40; i++) { try { await fetch(U); break; } catch { await wait(150); } }
    await win.loadURL(U);
    check(await until("S.lib?.items?.some(i => i.meta?.tmdbId === 496243)"), 'biblioteca');
    await open('Parásitos');
    check(await until("document.querySelectorAll('.aw-btn .aw-it').length === 4"), 'cuatro iconos');
    check(await js("[...document.querySelectorAll('.aw-it')].map(x => x.textContent).join() === '4,,,2'"), 'con su número si es más de uno');
    check(await js("(() => { const a = document.querySelector('.aw-btn').getBoundingClientRect(), b = document.querySelector('.meta-line .rating').getBoundingClientRect(); return Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) < 3; })()"), 'en la línea de la nota');
    await snap('premios-ficha');
    await js("document.querySelector('.aw-btn').click()");
    check(await js("document.querySelectorAll('#awPanel .aw-group').length === 4 && document.querySelector('#awPanel').textContent.includes('Bong Joon-ho y Han Jin-won')"), 'detalle');
    check(await js("document.querySelector('#awPanel').textContent.includes('También nominada: diseño de producción y montaje')"), 'nominaciones');
    await snap('premios-detalle');
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    check(await until("!document.querySelector('#awPanel')", 5) && await js("S.route.name === 'detail'"), 'Escape cierra sólo el detalle');
    await js("document.querySelector('.aw-btn').click(); document.querySelector('.aw-btn').click()"); check(await js("!document.querySelector('#awPanel')"), 'otra vez, lo cierra');
    await js("document.querySelector('.aw-btn').click(); document.querySelector('.overview').click()"); check(await js("!document.querySelector('#awPanel')"), 'fuera, lo cierra');
    win.setSize(400, 680); await wait(400); await js("document.querySelector('.aw-btn').scrollIntoView({ block: 'center' })"); await snap('premios-estrecha');
    await js("document.querySelector('.aw-btn').click()"); await snap('premios-estrecha-detalle');
    check(await js("document.documentElement.scrollWidth <= innerWidth"), 'sin desbordar');
    win.setSize(1240, 680);
    await open('Sólo nominada'); check(await until("document.querySelectorAll('.aw-it.nom').length === 2") && await js("!document.querySelector('#awPanel')"), 'sólo nominada: en gris; al cambiar de ficha se cierra');
    await js("document.querySelector('.aw-btn').click()"); check(await js("document.querySelector('#awPanel p').textContent.includes('<b>') && document.querySelector('#awPanel').textContent.includes('En la competición, 2001')"), 'texto sin interpretar');
    await snap('premios-nominada');
    await open('Sin premios'); await wait(700); check(await js("S.route.name === 'detail' && !document.querySelector('.aw-btn') && document.querySelector('.aw-slot').innerHTML === ''"), 'sin premios, como antes');
    // en la ficha de una persona
    await js("go('director', { id: 'p1' })");
    check(await until("document.querySelectorAll('.dir-info .aw-it').length === 3") && await js("[...document.querySelectorAll('.aw-it')].map(x => x.textContent).join() === '2,,' && document.querySelectorAll('.aw-it.nom').length === 1"), 'persona: sus iconos');
    await snap('premios-persona'); await js("document.querySelector('.aw-btn').click()");
    const txt = await js("document.querySelector('#awPanel').innerText.replace(/\\s+/g, ' ')");
    check(/2 Óscar Honorífico, 2024 Mejor director, 2020 · Parásitos 3 nominaciones más Palma de Oro Festival de Cannes, 2019 · Parásitos/.test(txt.replace('Mejor director, 2020 · Parásitos Honorífico, 2024', 'Honorífico, 2024 Mejor director, 2020 · Parásitos')) && /Goya · 1 nominación Mejor dirección Una serie, 2021/.test(txt), 'persona, detalle: ' + txt);
    await js("document.querySelector('#awPanel summary').click()"); await snap('premios-persona-detalle');
    check(await js("!!document.querySelector('#awPanel details[open]') && [...document.querySelectorAll('#awPanel .aw-noms')].some(x => x.textContent.includes('Fuera <b>, 2020Sin ficha, 2010'))"), 'las nominaciones se despliegan');
    await js("document.querySelector('#awPanel .aw-work[data-open]').click()"); await wait(400);
    check(await js("S.route.name === 'detail' && !document.querySelector('#awPanel')"), 'el título abre su ficha');
    await js("go('actor', { id: 1, who: 'Bong Joon-ho' })"); check(await until("document.querySelectorAll('.dir-info .aw-it').length === 3"), 'también como actor');
    await js("document.querySelector('.aw-btn').click(); document.querySelector('#awPanel [data-gala=\"oscar:2020\"]').click()"); check(await js("S.route.name === 'awards' && location.pathname === '/peliculas/premios/oscar/2020' && !document.querySelector('#awPanel')"), 'el año abre su gala');
    check((await fetch(U + '/api/awards/otra/1')).status === 400, 'tipo no válido');
  } catch (e) { console.log('ERROR', e.message); failed = true; }
  srv.kill(); app.exit(failed ? 1 : 0);
});
