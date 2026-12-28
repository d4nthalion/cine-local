// Puntuar en la ficha sólo con la película vista, y el cuadro al marcarla (web, servidor sin contraseña):
//   npx electron test/rate-seen-ui-test.js <carpetaTemporal> <carpetaCapturas>
const { app, BrowserWindow } = require('electron');
const path = require('path'); const fs = require('fs'); const { spawn } = require('child_process');
const [ud, out] = process.argv.slice(-2);
fs.rmSync(ud, { recursive: true, force: true });
const media = path.join(ud, 'media');
for (const f of ['Heat (1995).mkv', 'Alien (1979).mkv', 'Naves/Naves S01E01.mkv']) {
  const p = path.join(media, f), t = new Date(Date.now() - 3600e3);
  fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, Buffer.alloc(1e5)); fs.utimesSync(p, t, t);
}
fs.mkdirSync(path.join(ud, 'data', 'users'), { recursive: true }); fs.mkdirSync(out, { recursive: true });
app.setPath('userData', path.join(ud, 'electron'));
app.commandLine.appendSwitch('no-sandbox');
const PORT = '18199', base = 'http://127.0.0.1:' + PORT;
const srv = spawn('node', ['server/index.js'], { cwd: path.join(__dirname, '..'), stdio: 'ignore', env: { ...process.env, CINELOCAL_AUTH: 'none', CINELOCAL_DATA: path.join(ud, 'data'), CINELOCAL_LIBRARY: media, PORT, CINELOCAL_PORT: PORT } });
const wait = ms => new Promise(r => setTimeout(r, ms));
let failed = false;
const check = (c, m) => { console.log((c ? 'ok - ' : 'FALLO - ') + m); if (!c) failed = true; };
app.whenReady().then(async () => {
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(base); break; } catch { await wait(100); } }
    const win = new BrowserWindow({ x: 2570, y: 10, width: 1200, height: 690 });
    const js = s => win.webContents.executeJavaScript(s, true);
    const snap = async n => { win.moveTop(); win.focus(); await wait(700); fs.writeFileSync(path.join(out, n + '.png'), (await win.webContents.capturePage()).toPNG()); };
    await win.loadURL(base);
    for (let i = 0; i < 40 && !(await js("typeof S !== 'undefined' && S.lib?.items?.length === 3 && !!S.me").catch(() => false)); i++) await wait(300);
    const open = async t => { await js(`go('detail', { id: S.lib.items.find(i => i.title === '${t}').id })`); await wait(500); };
    const line = () => js("document.querySelector('.rt-line')?.textContent.replace(/\\s+/g, ' ').trim() || ''");
    // abierto y a la vista: lo que hay en el centro de la ventana es el cuadro
    const popup = () => js("!!document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('.rt-modal')");
    const mark = async () => { await js("document.querySelector('[data-action=menu]').click()"); await js("document.querySelector('#detailMenu [data-action=mark-all]').click()"); await wait(600); };
    await open('Heat');
    check(await line() === '' && await js("!!document.querySelector('#detailMenu')"), 'sin ver: no sale lo de puntuar');
    await snap('puntuar-1-sin-ver');
    await mark();
    check(await popup(), 'al marcarla como vista, sale el cuadro');
    await snap('puntuar-2-cuadro');
    await js("document.querySelector('[data-rt=cancel]').click()"); await wait(300);
    check(!(await popup()) && /Aún no la has puntuado/.test(await line()), 'si se cancela, queda vista y se puede puntuar en la ficha');
    await mark();
    check(!(await popup()) && await line() === '', 'al desmarcarla, ni cuadro ni línea');
    await mark(); await js("document.querySelector('[data-rt-star=\"4\"]').click()"); await js("document.querySelector('[data-rt=save]').click()"); await wait(700);
    check(/Tu nota ★★★★/.test(await line()), 'con nota: ' + await line());
    await snap('puntuar-3-con-nota');
    await mark(); check(/Tu nota/.test(await line()), 'una nota ya puesta no se esconde al desmarcarla');
    await mark(); check(!(await popup()), 'y al volver a marcarla no se pregunta otra vez');
    await open('Naves');
    check(/Aún no la has puntuado/.test(await line()), 'las series, como siempre');
    await mark(); check(!(await popup()), 'y sin cuadro');
    await js("go('movies')"); await wait(400);
    await js("document.querySelector('.grid .card[data-open=\"' + S.lib.items.find(i => i.title === 'Alien').id + '\"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }))");
    check(/Puntuar/.test(await js("document.querySelector('.card-menu').textContent")), 'el menú de la carátula sigue igual');
  } catch (e) { console.error(e); failed = true; }
  srv.kill(); app.exit(failed ? 1 : 0);
});
