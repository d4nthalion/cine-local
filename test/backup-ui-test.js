// Página «Copias» de Administración contra el servidor de verdad: npx electron test/backup-ui-test.js <carpetaTemporal> <carpetaCapturas>
const { app, BrowserWindow } = require('electron');
const fs = require('fs'); const path = require('path'); const { spawn } = require('child_process');
const [ud, out] = process.argv.slice(-2);
fs.rmSync(ud, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
const data = path.join(ud, 'data'), media = path.join(ud, 'media'), off = path.join(ud, 'sinmontar');
for (const d of [path.join(data, 'users'), media, off]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(media, 'Dune (2021).mkv'), Buffer.alloc(1e5));
fs.writeFileSync(path.join(data, 'users', 'dev.json'), JSON.stringify({ progress: {}, favorites: [], lists: [{ id: 'a', name: 'La buena', items: [], created: 1 }], lastPlayed: {}, prefs: {} }));
app.setPath('userData', path.join(ud, 'electron'));
let srv, quitting = false;
// como Docker: si sale, lo vuelve a arrancar
const start = () => {
  srv = spawn('node', ['server/index.js'], { cwd: path.join(__dirname, '..'), stdio: 'ignore', env: { ...process.env, CINELOCAL_AUTH: 'none', CINELOCAL_DEV_ROLE: 'admin', CINELOCAL_DATA: data, CINELOCAL_LIBRARY: media, CINELOCAL_BACKUP_DIRS: [path.join(media, '@copias'), path.join(off, '@copias')].join(), PORT: '18232', HOST: '127.0.0.1' } });
  srv.once('exit', () => { if (!quitting) start(); });
};
const wait = ms => new Promise(r => setTimeout(r, ms));
let failed = false;
const check = (c, m) => { console.log((c ? 'ok - ' : 'FALLO - ') + m); if (!c) failed = true; };
app.whenReady().then(async () => {
  start();
  const win = new BrowserWindow({ x: 2570, y: 10, width: 1240, height: 680 });
  const js = s => win.webContents.executeJavaScript(s);
  const until = async (s, n = 60) => { for (let i = 0; i < n; i++) { if (await js(s).catch(() => false)) return true; await wait(250); } return false; };
  const snap = async n => { await wait(600); fs.writeFileSync(path.join(out, n + '.png'), (await win.webContents.capturePage()).toPNG()); };
  const click = s => js(`document.querySelector(${JSON.stringify(s)}).click()`);
  win.webContents.on('console-message', (_e, l, m) => { if (l >= 3) console.log('[r]', m); });
  try {
    for (let i = 0; i < 40; i++) { try { await fetch('http://127.0.0.1:18232'); break; } catch { await wait(150); } }
    await win.loadURL('http://127.0.0.1:18232/copias');
    check(await until("!!document.querySelector('[data-backup=make]')"), 'se abre por su dirección');
    await click('[data-backup=make]');
    check(await until("S.backups.data?.items.length === 1 && !S.backups.busy"), 'hacer una copia');
    check(await js("[...document.querySelectorAll('.backups .status-pill')].map(x => x.textContent).join() === 'Al día,Al día,Falla'"), 'dos sitios al día y uno sin montar');
    check(await js("document.querySelector('#adminBadge').textContent === '!' && !document.querySelector('#adminBadge').classList.contains('hidden')"), 'aviso en Administración');
    check(await js("fetch(document.querySelector('.backups a[download]').href).then(r => r.status === 200)"), 'descargar');
    await wait(3500); await snap('copias');
    win.setSize(420, 680); await snap('copias-estrecha');
    check(await js("document.documentElement.scrollWidth <= innerWidth"), 'sin desbordar en estrecho');
    win.setSize(1240, 680);
    await js("window.api.lists.op({ op: 'delete', id: 'a' }).catch(e => String(e))");
    await click('[data-backup=restore]'); await until("!!document.querySelector('.modal')"); await snap('copias-restaurar');
    const old = srv.pid;
    await js("window.__vieja = 1; [...document.querySelectorAll('.modal button')].find(b => b.textContent.trim() === 'Restaurar').click()");
    check(await until("!window.__vieja && S.lib?.lists?.some(l => l.name === 'La buena')", 100), 'la página vuelve sola con la lista restaurada');
    check(srv.pid !== old, 'el servidor se ha reiniciado');
  } catch (e) { console.log('ERROR', e.message); failed = true; }
  quitting = true; srv.kill(); app.exit(failed ? 1 : 0);
});
