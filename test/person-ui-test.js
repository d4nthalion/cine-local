// Buscar personas (directores y reparto juntos) y las pestañas Director / Actor de su página, en la web (TMDB simulado):
//   npx electron test/person-ui-test.js <carpetaTemporal> <carpetaCapturas>
const { app, BrowserWindow } = require('electron');
const path = require('path'); const fs = require('fs'); const { spawn } = require('child_process');
const [ud, out] = process.argv.slice(-2);
fs.rmSync(ud, { recursive: true, force: true });
const media = path.join(ud, 'media');
const FILMS = ['Sin Perdon (1992)', 'Mystic River (2003)', 'El Bueno (1966)', 'Alien (1979)'];
for (const f of FILMS) { const p = path.join(media, f + '.mkv'), t = new Date(Date.now() - 3600e3); fs.mkdirSync(media, { recursive: true }); fs.writeFileSync(p, Buffer.alloc(1e5)); fs.utimesSync(p, t, t); }
fs.mkdirSync(path.join(ud, 'data', 'users'), { recursive: true }); fs.mkdirSync(out, { recursive: true });
app.setPath('userData', path.join(ud, 'electron'));
app.commandLine.appendSwitch('no-sandbox');
const PORT = '18201', base = 'http://127.0.0.1:' + PORT;
const srv = spawn('node', ['server/index.js'], { cwd: path.join(__dirname, '..'), stdio: 'ignore', env: { ...process.env, CINELOCAL_AUTH: 'none', CINELOCAL_DATA: path.join(ud, 'data'), CINELOCAL_LIBRARY: media, CINELOCAL_ADMINS: 'dev', PORT, HOST: '127.0.0.1' } });
const wait = ms => new Promise(r => setTimeout(r, ms));
let failed = false;
const check = (c, m) => { console.log((c ? 'ok - ' : 'FALLO - ') + m); if (!c) failed = true; };
app.whenReady().then(async () => {
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(base); break; } catch { await wait(100); } }
    const win = new BrowserWindow({ x: 2570, y: 10, width: 1200, height: 690 });
    const js = s => win.webContents.executeJavaScript(s, true);
    const snap = async n => { win.moveTop(); await wait(600); fs.writeFileSync(path.join(out, n + '.png'), (await win.webContents.capturePage()).toPNG()); };
    win.webContents.on('console-message', (_e, l, m) => { if (l >= 3) console.log('[r]', m); });
    await win.loadURL(base);
    for (let i = 0; i < 40 && !(await js("typeof S !== 'undefined' && S.lib?.items?.length === 4 && !!S.me").catch(() => false)); i++) await wait(300);
    await js(`(() => {
      const ce = { id: 190, name: 'Clint Eastwood', photo: null }, by = t => S.lib.items.find(i => i.title.startsWith(t));
      by('Sin').meta = { tmdbId: 33, title: 'Sin perdón', year: 1992, directors: [ce], people: ['Clint Eastwood', 'Gene Hackman'] };
      by('Mystic').meta = { tmdbId: 322, title: 'Mystic River', year: 2003, directors: [ce], people: ['Sean Penn', 'Kevin Bacon'] };
      by('El Bueno').meta = { tmdbId: 429, title: 'El bueno, el feo y el malo', year: 1966, directors: [{ id: 4385, name: 'Sergio Leone' }], people: ['Clint Eastwood', 'Eli Wallach'] };
      by('Alien').meta = { tmdbId: 348, title: 'Alien', year: 1979, directors: [{ id: 578, name: 'Ridley Scott' }], people: ['Sigourney Weaver'] };
      S.lib.hasKey = true;
      const f = (id, title, year, character) => ({ id, title, year, date: year + '-01-01', character, votes: 1, popularity: 1, rating: 7, runtime: 120, poster: null });
      const P = {
        190: { id: 190, name: 'Clint Eastwood', gender: 2, bio: 'x', films: [f(33, 'Sin perdón', 1992), f(322, 'Mystic River', 2003), f(1, 'Gran Torino', 2008)], acted: [f(33, 'Sin perdón', 1992, 'Will Munny'), f(429, 'El bueno', 1966, 'Rubio')], shows: [] },
        10205: { id: 10205, name: 'Sigourney Weaver', gender: 1, bio: 'x', films: [], acted: [f(348, 'Alien', 1979, 'Ripley')], shows: [] },
        578: { id: 578, name: 'Ridley Scott', gender: 2, bio: 'x', films: [f(348, 'Alien', 1979)], acted: [f(9, 'Un documental', 2010, 'Self')], shows: [] },
        2228: { id: 2228, name: 'Sean Penn', gender: 2, bio: 'x', films: [f(5915, 'Hacia rutas salvajes', 2007)], acted: [f(322, 'Mystic River', 2003, 'Jimmy')], shows: [] }
      };
      window.__asked = [];
      window.api.getPerson = async id => { window.__asked.push(id); return P[id] || null; };
      window.api.findPerson = async n => ({ id: +Object.keys(P).find(k => P[k].name === n) || null });
      window.api.searchMeta = async () => [];
    })()`);
    const search = async q => { await js(`(() => { S.query = ${JSON.stringify(q)}; S.route = { name: 'search', q: S.query }; render(); })()`); await wait(300); };
    const chips = () => js("[...document.querySelectorAll('.dir-strip .dir-chip')].map(c => c.textContent.replace(/\\s+/g, ' ').trim())");
    const tabs = () => js("[...document.querySelectorAll('.role-tabs .gchip')].map(b => (b.classList.contains('on') ? '*' : '') + b.textContent).join()");
    const count = () => js("document.querySelector('.filmo-head [data-filmo=all]')?.textContent");
    await search('clint east');
    let c = await chips();
    check(c.length === 1 && /Clint Eastwood\s*Dirección y reparto\s*3 títulos/.test(c[0]), 'sale una vez, con las dos cosas: ' + c);
    await snap('persona-1-busqueda');
    await js("document.querySelector('.dir-strip .dir-chip').click()"); await wait(400);
    check(await tabs() === '*Director,Actor' && await count() === 'Todas · 3', 'su página, como director: ' + await tabs());
    await snap('persona-2-director');
    const depth = await js('history.length');
    await js("document.querySelector('[data-role-tab=actor]').click()"); await wait(400);
    check(await tabs() === 'Director,*Actor' && await count() === 'Todas · 2' && await js("location.pathname") === '/reparto/190/clint-eastwood', 'y como actor: ' + await js('location.pathname'));
    await snap('persona-3-actor');
    check(await js('history.length') === depth && await js("document.title.startsWith('Clint Eastwood')"), 'cambiar de pestaña no llena el historial');
    await search('weaver'); c = await chips();
    check(c.length === 1 && /Reparto\s*1 título$/.test(c[0]), 'por el apellido, alguien que sólo actúa: ' + c);
    await js("document.querySelector('.dir-strip .dir-chip').click()"); await wait(400);
    check(await tabs() === '' && await js("document.querySelector('.kicker').textContent") === 'Actriz', 'sin pestañas si sólo actúa');
    await search('ridley'); await js("document.querySelector('.dir-strip .dir-chip').click()"); await wait(400);
    check(await tabs() === '' && await js("document.querySelector('.kicker').textContent") === 'Director', 'salir como uno mismo en un documental no cuenta como actor');
    await search('sean penn'); await js("document.querySelector('.dir-strip .dir-chip').click()"); await wait(400);
    check(await tabs() === 'Director,*Actor', 'un actor que dirige, aunque no tengas ninguna suya');
    await js("document.querySelector('[data-role-tab=director]').click()"); await wait(400);
    check(await tabs() === '*Director,Actor' && await count() === 'Todas · 1' && await js("document.querySelector('.title-text').textContent") === 'Sean Penn', 'y su página de director se abre igual');
    await js("S.people = {}; S.route = { name: 'director', id: 'p2228' }; render()"); await wait(500);
    check(await js("document.querySelector('.title-text').textContent") === 'Sean Penn' && await count() === 'Todas · 1', 'también al entrar directamente por su dirección');
    await search('wa'); check(!(await chips()).some(x => /Wallach/.test(x)), 'con dos letras no sale el reparto');
    await search('zzz'); check(await js("!document.querySelector('.dir-strip')"), 'sin coincidencias, nada');
  } catch (e) { console.error(e); failed = true; }
  srv.kill(); app.exit(failed ? 1 : 0);
});
