// Próximos episodios en la ficha de una serie (modo local, TMDB simulado):
//   npx electron test/airing-ui-test.js <carpetaTemporal> <carpetaCapturas>
const { app, protocol } = require('electron');
const path = require('path'); const fs = require('fs');
const [ud, out] = process.argv.slice(-2);
fs.rmSync(ud, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const lib = path.join(ud, 'lib');
const mk = p => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, Buffer.alloc(1e5)); const t = new Date(Date.now() - 3600e3); fs.utimesSync(p, t, t); };
for (const n of [1, 2]) mk(path.join(lib, 'Harry Potter', `Harry Potter S01E0${n}.mkv`));
mk(path.join(lib, 'Naves', 'Naves S01E01.mkv'));
mk(path.join(lib, 'Barcos', 'Barcos S01E01.mkv'));
fs.mkdirSync(path.join(ud, 'local'), { recursive: true });
fs.writeFileSync(path.join(ud, 'settings.json'), JSON.stringify({ autoUpdate: false, localMode: true }));
fs.writeFileSync(path.join(ud, 'local', 'settings.json'), JSON.stringify({ libraryPath: lib, tmdbKey: 'prueba', metaLang: 'es-ES', singleFileFolderAsMovie: false }));
app.setPath('userData', ud);
app.commandLine.appendSwitch('no-sandbox');
const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const ep = (n, d, name) => ({ episode_number: n, name: name || 'Episodio ' + n, air_date: d });
const SHOWS = {
  1: { name: 'Harry Potter', status: 'Returning Series', next_episode_to_air: { season_number: 1 }, seasons: { 1: [ep(1, day(0), 'El niño que sobrevivió'), ep(2, day(0), 'El sombrero seleccionador'), ep(3, day(1)), ep(4, day(9), 'El espejo de Oesed'), ep(5, day(16))] } },
  2: { name: 'Naves', status: 'Returning Series', seasons: { 1: [ep(1, day(-400))], 2: [] }, dates: { 2: day(60) } },
  3: { name: 'Barcos', status: 'Ended', last_air_date: '2001-02-02', seasons: { 1: [ep(1, '2001-01-01')] } },
  4: { name: 'Trenes', status: 'Returning Series', next_episode_to_air: { season_number: 3 }, seasons: { 3: [ep(1, day(5)), ep(2, day(5)), ep(3, day(5))] } }
};
const json = d => new Response(JSON.stringify(d), { headers: { 'content-type': 'application/json' } });
function fakeTmdb(url) {
  const u = new URL(url), p = u.pathname.replace(/^\/3/, ''), q = (u.searchParams.get('query') || '').toLowerCase(); let m;
  if (p === '/search/tv') return json({ results: Object.entries(SHOWS).filter(([, s]) => s.name.toLowerCase() === q).map(([id, s]) => ({ id: +id, name: s.name, original_name: s.name, first_air_date: '2001-01-01', vote_count: 900 })) });
  if ((m = /^\/tv\/(\d+)\/season\/(\d+)$/.exec(p))) return json({ name: 'Temporada ' + m[2], episodes: SHOWS[m[1]].seasons[m[2]] });
  if ((m = /^\/tv\/(\d+)$/.exec(p))) { const s = SHOWS[m[1]]; return json({ ...s, id: +m[1], original_name: s.name, overview: 'Una serie.', first_air_date: '2001-01-01', genres: [], seasons: Object.entries(s.seasons).map(([n, e]) => ({ season_number: +n, air_date: e[0]?.air_date || s.dates?.[n] || null, name: 'Temporada ' + n })) }); }
  return json({ results: [] });
}
app.whenReady().then(() => protocol.handle('https', req => (/themoviedb\.org/.test(req.url) ? fakeTmdb(req.url) : new Response('', { status: 404 }))));
require('../src/main/main.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
let failed = false;
const check = (c, m) => { console.log((c ? 'ok - ' : 'FALLO - ') + m); if (!c) failed = true; };
app.on('browser-window-created', async (_e, win) => {
  const small = require('electron').screen.getAllDisplays().find(d => d.bounds.x === 2560);
  if (small) win.setBounds(small.workArea);
  win.webContents.once('did-finish-load', async () => {
    const js = s => win.webContents.executeJavaScript(s);
    const snap = async n => { await wait(500); fs.writeFileSync(path.join(out, n + '.png'), (await win.webContents.capturePage()).toPNG()); };
    win.webContents.on('console-message', (_e, l, m) => { if (l >= 2) console.log('[r]', m); });
    try {
      for (let i = 0; i < 40 && !(await js("S.lib.items.filter(i => i.meta?.tmdbId).length === 3")); i++) await wait(500);
      const open = async t => { await js(`go('detail', { id: S.lib.items.find(i => i.title === '${t}').id }); 0`); await wait(900); };
      const line = () => js("document.querySelector('.next-air')?.innerText.replace(/\\s+/g, ' ') || ''");
      const rows = () => js("[...document.querySelectorAll('.coming-ep')].map(x => x.innerText.replace(/\\s+/g, ' '))");
      await open('Harry Potter'); await snap('air-1-cabecera');
      let l = await line(), r = await rows();
      check(/^Próximo episodio T1:E3 .*mañana$/.test(l), 'cabecera: ' + l);
      check(r.length === 3 && /^T1:E4 El espejo de Oesed .* en 9 días$/.test(r[1]), 'los que faltan, sin los que ya están: ' + JSON.stringify(r));
      await js("document.querySelector('.coming').scrollIntoView({ block: 'center' })"); await snap('air-2-lista');
      win.setSize(420, 800); await wait(500); await js("document.querySelector('.coming').scrollIntoView({ block: 'center' })"); await snap('air-3-estrecha');
      check(await js('document.querySelector(".coming").scrollWidth <= document.querySelector(".coming").clientWidth'), 'cabe en una ventana estrecha');
      await open('Naves'); l = await line();
      check(/^Próxima temporada Temporada 2 .* en 60 días$/.test(l) && !(await rows()).length, 'temporada anunciada: ' + l);
      await open('Barcos');
      check(!(await line()) && !(await rows()).length, 'terminada: nada');
      await js("go('title', { type: 'series', id: 4 }); 0"); await wait(1200); l = await line();
      check(/^Próximos episodios T3:E1-3 .* en 5 días$/.test(l) && (await rows()).length === 3, 'sin tenerla, varios el mismo día: ' + l);
    } catch (e) { console.log('ERROR', e); failed = true; }
    app.exit(failed ? 1 : 0);
  });
});
