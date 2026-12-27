// La ventana de compartir y la página del enlace, en la web (servidor sin contraseña):
//   npx electron test/list-link-ui-test.js <carpetaTemporal> <carpetaCapturas>
const { app, BrowserWindow, clipboard } = require('electron');
const path = require('path'); const fs = require('fs'); const { spawn } = require('child_process');
const [ud, out] = process.argv.slice(-2);
fs.rmSync(ud, { recursive: true, force: true });
fs.mkdirSync(path.join(ud, 'media'), { recursive: true }); fs.mkdirSync(path.join(ud, 'data', 'users'), { recursive: true }); fs.mkdirSync(out, { recursive: true });
const P = 'https://image.tmdb.org/t/p/w500';
const items = [['Matrix', 603, 1999, '/f89U3ADr1oiB1s9GkdPOEpXUk5H.jpg', 'La que me hizo querer ver cine. Mejor sin saber nada antes.'], ['El club de la lucha', 550, 1999, '/pB8BM7pdSp6B6Ih7QZ4DrQ3PmJK.jpg', ''], ['Una sin carátula', 77, 2000, null, 'Nota']]
  .map(([title, tmdb, year, p, note]) => ({ key: 'movie:' + tmdb, tmdb, type: 'movie', title, year, poster: p && P + p, ...(note && { note }) }));
fs.writeFileSync(path.join(ud, 'data', 'users', 'dev.json'), JSON.stringify({ progress: {}, favorites: [], lists: [{ id: 'watchlist', name: 'Watchlist', items: [], created: 1 }, { id: 'l1', name: 'Para empezar', description: 'Tres para un fin de semana.', items, created: 1 }], lastPlayed: {}, prefs: {} }));
app.setPath('userData', path.join(ud, 'electron'));
app.commandLine.appendSwitch('no-sandbox');
const PORT = '18198', base = 'http://127.0.0.1:' + PORT;
const srv = spawn('node', ['server/index.js'], { cwd: path.join(__dirname, '..'), stdio: 'ignore', env: { ...process.env, CINELOCAL_AUTH: 'none', CINELOCAL_DATA: path.join(ud, 'data'), CINELOCAL_LIBRARY: path.join(ud, 'media'), CINELOCAL_ADMINS: 'dev', PORT, HOST: '127.0.0.1' } });
const wait = ms => new Promise(r => setTimeout(r, ms));
let failed = false;
const check = (c, m) => { console.log((c ? 'ok - ' : 'FALLO - ') + m); if (!c) failed = true; };
app.whenReady().then(async () => {
  const before = clipboard.readText();
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(base); break; } catch { await wait(100); } }
    const win = new BrowserWindow({ x: 2570, y: 10, width: 1200, height: 690 });
    const js = s => win.webContents.executeJavaScript(s, true);
    const snap = async n => { await wait(500); fs.writeFileSync(path.join(out, n + '.png'), (await win.webContents.capturePage()).toPNG()); };
    await win.loadURL(base + '/listas/l1'); await wait(1200); win.focus();
    await js("document.querySelector('[data-action=list-share]').click()"); await wait(500);
    check(await js("!!document.querySelector('[data-ll=on]') && !document.querySelector('.social-people')"), 'sin nadie más, se puede crear el enlace');
    await snap('enlace-1-antes');
    await js("document.querySelector('[data-ll=on]').click()"); await wait(700);
    const url = await js("document.querySelector('.list-link input').value");
    check(/^http:\/\/127\.0\.0\.1:18198\/l\/[\w-]{22}$/.test(url), 'sale el enlace completo');
    check(clipboard.readText() === url, 'y queda copiado');
    await snap('enlace-2-creado');
    await win.loadURL(url); await snap('enlace-3-pagina');
    check(await js("document.querySelectorAll('li').length === 3 && document.querySelectorAll('.note').length === 2"), 'la página enseña los títulos y sus notas');
    win.webContents.setZoomFactor(2.9); await snap('enlace-4-movil');
    check(await js('document.documentElement.scrollWidth <= innerWidth'), 'en el móvil no se sale de ancho');
    win.webContents.setZoomFactor(1);
    await win.loadURL(base + '/listas/l1'); await wait(1000);
    check(await js("document.querySelector('.req-intro').textContent.includes('compartida con un enlace')"), 'la lista dice que está compartida con un enlace');
    await js("document.querySelector('[data-action=list-share]').click()"); await wait(400);
    await js("document.querySelector('[data-ll=off]').click()"); await wait(500);
    check((await fetch(url)).status === 404 && await js("!!document.querySelector('[data-ll=on]')"), 'al quitarlo, deja de funcionar');
    // con alguien más con el permiso: primero las personas y debajo el enlace
    await js("fetch('/api/users', { method: 'POST', headers: { 'x-cinelocal': '1', 'content-type': 'application/json' }, body: JSON.stringify({ name: 'luis', mode: 'all', social: true }) }).then(r => r.text())");
    await win.loadURL(base + '/listas/l1'); await wait(1000);
    await js("document.querySelector('[data-action=list-share]').click()"); await wait(400);
    await js("document.querySelector('[data-ll=on]').click()"); await wait(500);
    await js("document.querySelector('.social-people input').click()"); await snap('enlace-5-personas');
    await js("document.querySelector('[data-pp=ok]').click()"); await wait(600);
    const l = await js("(({ link, share }) => ({ link, to: share?.to }))(listsOf()[0])");
    check(l.link && l.to?.join() === 'luis', 'compartir con personas y el enlace no se estorban');
  } catch (e) { console.error(e); failed = true; }
  clipboard.writeText(before);
  srv.kill(); app.exit(failed ? 1 : 0);
});
