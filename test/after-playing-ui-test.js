// Al salir del reproductor se vuelve a la ficha de lo que se veía, aunque se empezara desde Inicio:
//   npx electron test/after-playing-ui-test.js <carpetaTemporal> [web]
// Sin «web», la app de escritorio en modo local con mpv y vídeos de verdad; con «web», CineLocal Server en una ventana.
const { app, protocol, BrowserWindow, screen } = require('electron');
const path = require('path'); const fs = require('fs'); const { spawn, execFileSync } = require('child_process');
const { findMpv } = require('../src/main/player');
const args = process.argv.slice(process.argv.findIndex(a => /after-playing/.test(a)) + 1), ud = args[0], web = args[1] === 'web';
fs.rmSync(ud, { recursive: true, force: true });
const media = path.join(ud, 'media'), data = path.join(ud, 'local');
fs.mkdirSync(path.join(media, 'pelis'), { recursive: true }); fs.mkdirSync(path.join(data, 'users'), { recursive: true });
const film = path.join(media, 'pelis', 'Heat (1995).mkv'), ep = n => path.join(media, 'series', 'Dark', `Temporada ${n}`, `Dark S0${n}E01.mkv`);
const mpv = findMpv(null, null);
execFileSync(mpv, ['av://lavfi:testsrc2=duration=300:size=640x360:rate=10', '--o=' + film, '--ovc=libx264', '--ovcopts=preset=ultrafast', '--no-config', '--really-quiet']);
for (const n of [1, 2]) { fs.mkdirSync(path.dirname(ep(n)), { recursive: true }); fs.copyFileSync(film, ep(n)); }
const old = new Date(Date.now() - 36e5); for (const f of [film, ep(1), ep(2)]) fs.utimesSync(f, old, old);
fs.writeFileSync(path.join(ud, 'settings.json'), JSON.stringify({ autoUpdate: false, localMode: true, playerFullscreen: false, discordEnabled: false }));
fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ libraryPath: media, roots: [media] }));
fs.writeFileSync(path.join(data, 'users', 'local.json'), JSON.stringify({ progress: { [film]: { pos: 100, dur: 300, watched: false, at: Date.now() }, [ep(2)]: { pos: 100, dur: 300, watched: false, at: Date.now() - 1e3 } }, favorites: [], lists: [], lastPlayed: {}, prefs: {} }));
app.setPath('userData', web ? path.join(ud, 'electron') : ud);
const wait = ms => new Promise(r => setTimeout(r, ms));
let failed = false, srv;
const check = (c, m) => { console.log((c ? 'ok - ' : 'FALLO - ') + m); if (!c) failed = true; };

async function run(win) {
  const js = s => win.webContents.executeJavaScript(s, true);
  const until = async (s, n = 60) => { for (let i = 0; i < n; i++) { if (await js(s).catch(() => false)) return true; await wait(150); } return false; };
  win.webContents.on('console-message', (_e, l, m) => { if (l >= 3) console.log('[r]', m); });
  try {
    check(await until("S.lib?.items?.length === 2 && document.querySelectorAll('.card.wide[data-play]').length >= 2"), 'Continuar viendo, en Inicio');
    const id = async t => js(`S.lib.items.find(i => i.type === '${t}').id`), M = await id('movie'), D = await id('series');
    await js("window.__cerrado = 0; window.api.onPlayerClosed(() => { window.__cerrado++; }); 0");
    // abre, comprueba que está en marcha y sale
    const watch = async (n, sel) => {
      await js(`document.querySelector('${sel}').click()`);
      if (web) {
        check(await until("!!document.querySelector('video')"), 'se abre el reproductor'); await wait(500);
        check(await js("S.playing !== null"), 'mientras, no se mueve de donde estaba'); await js('window.webPlayer.close()');
      } else {
        check(await until('!!S.playing'), 'se abre el reproductor'); await wait(3500);
        check(await js('window.__cerrado') === n - 1, 'reproduciendo');
        win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'q' }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'q' });
      }
      check(await until(`window.__cerrado === ${n}`), 'cerrado');
    };
    await watch(1, `.card.wide[data-play="${M}"]`);
    check(await until(`S.route.name === 'detail' && S.route.id === '${M}' && !!document.querySelector('.detail')`), 'desde Inicio, a la ficha de la película');
    const depth = await js(web ? 'history.length' : 'S.history.length');
    await watch(2, `[data-play="${M}"]`); await wait(300);
    check(await js(`S.route.id === '${M}'`) && await js(web ? 'history.length' : 'S.history.length') === depth, 'desde la ficha se queda en ella, sin repetirla en el historial');
    await js('back()'); check(await until("S.route.name === 'home' && document.querySelectorAll('.card.wide[data-play]').length >= 2"), 'Volver lleva a Inicio');
    await js(`S.season['${D}'] = 1`);
    await watch(3, `.card.wide[data-play="${D}"]`);
    check(await until(`S.route.id === '${D}' && document.querySelector('.episode.current')?.dataset.ep === S.lib.items.find(i => i.id === '${D}').episodes.find(e => e.season === 2).id`), 'la serie, en la temporada por la que se va');
  } catch (e) { console.log('ERROR', e.message); failed = true; }
  srv?.kill(); app.exit(failed ? 1 : 0);
}

if (web) app.whenReady().then(async () => {
  const U = 'http://127.0.0.1:18239';
  fs.renameSync(path.join(data, 'users', 'local.json'), path.join(data, 'users', 'dev.json'));
  srv = spawn('node', ['server/index.js'], { cwd: path.join(__dirname, '..'), stdio: 'ignore', env: { ...process.env, CINELOCAL_AUTH: 'none', CINELOCAL_AWARDS: 'off', CINELOCAL_DATA: data, CINELOCAL_LIBRARY: media, PORT: '18239', HOST: '127.0.0.1' } });
  const win = new BrowserWindow({ x: 2570, y: 10, width: 1260, height: 690 });
  for (let i = 0; i < 40; i++) { try { await fetch(U); break; } catch { await wait(150); } }
  await win.loadURL(U + '/'); run(win);
});
else {
  app.whenReady().then(() => protocol.handle('https', () => new Response('', { status: 404 })));
  require('../src/main/main.js');
  app.on('browser-window-created', (_e, win) => {
    const small = screen.getAllDisplays().find(d => d.bounds.x === 2560);
    if (small) win.setBounds(small.workArea);
    win.webContents.once('did-finish-load', () => run(win));
  });
}
