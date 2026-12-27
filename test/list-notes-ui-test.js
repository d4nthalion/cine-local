// Notas en las listas, en la app (modo local, sin TMDB):
//   npx electron test/list-notes-ui-test.js <carpetaTemporal> <carpetaCapturas>
const { app } = require('electron');
const path = require('path'); const fs = require('fs');
const [ud, out] = process.argv.slice(-2);
fs.rmSync(ud, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const lib = path.join(ud, 'lib');
fs.mkdirSync(lib, { recursive: true });
for (const n of ['Dune (2021)', 'Heat (1995)', 'Alien (1979)']) fs.writeFileSync(path.join(lib, n + '.mkv'), Buffer.alloc(1e5));
fs.mkdirSync(path.join(ud, 'local'), { recursive: true });
fs.writeFileSync(path.join(ud, 'settings.json'), JSON.stringify({ autoUpdate: false, localMode: true }));
fs.writeFileSync(path.join(ud, 'local', 'settings.json'), JSON.stringify({ libraryPath: lib, tmdbKey: '', metaLang: 'es-ES' }));
app.setPath('userData', ud);
app.commandLine.appendSwitch('no-sandbox');
require('../src/main/main.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
let failed = false;
const check = (c, m) => { console.log((c ? 'ok - ' : 'FALLO - ') + m); if (!c) failed = true; };
app.on('browser-window-created', (_e, win) => {
  win.setPosition(2570, 10);   // en la pantalla secundaria, si la hay
  win.webContents.once('did-finish-load', async () => {
    const js = s => win.webContents.executeJavaScript(s);
    const snap = async n => { await wait(400); fs.writeFileSync(path.join(out, n + '.png'), (await win.webContents.capturePage()).toPNG()); };
    win.webContents.on('console-message', (_e, l, m) => { if (l >= 2) console.log('[r]', m); });
    const saved = async () => JSON.parse(await js("JSON.stringify(listsOf()[0].items.map(e => [e.title, e.note || '']))"));
    const type = (title, text) => js(`(() => { const id = S.lib.items.find(i => i.title === '${title}').id;
      document.querySelector('[data-coll-note-add="' + id + '"]')?.click();
      const a = document.getElementById('note-' + id), focused = document.activeElement === a;
      a.value = ${JSON.stringify(text)}; a.dispatchEvent(new Event('input', { bubbles: true })); return focused; })()`);
    try {
      for (let i = 0; i < 40 && !(await js('S.lib.items.length === 3')); i++) await wait(250);
      await js(`openListEditor(); S.collEdit.name = 'Para octubre'; S.collEdit.items = ['Dune', 'Heat', 'Alien'].map(t => S.lib.items.find(i => i.title === t).id); paintCollectionEdit()`);
      await wait(300);
      check(await js("document.querySelectorAll('.coll-note-add').length") === 3, 'cada título elegido tiene «Añadir nota»');
      check(await type('Dune', 'La primera parte.\nMejor en pantalla grande.'), 'al pulsarlo, se escribe directamente');
      check(await type('Alien', 'El ejemplo perfecto de terror en el espacio: despacio, a oscuras y casi sin enseñar al bicho. '.repeat(3).trim()), 'otra nota (larga)');
      check(await js("[...document.querySelectorAll('.coll-note')].every(a => a.offsetWidth <= a.parentElement.clientWidth)"), 'el cuadro de la nota cabe en su columna');
      await snap('notas-1-editor');
      await js("document.querySelector('[data-coll-move=\"0:1\"]').click()"); await wait(200);
      check(await js("document.querySelector('.coll-picks').querySelectorAll('.coll-note').length") === 2, 'al mover un título, las notas siguen');
      await js("document.querySelector('[data-action=list-save]').click()"); await wait(700);
      const s = await saved();
      check(s.map(x => x[0]).join() === 'Heat,Dune,Alien' && s[0][1] === '' && s[1][1].includes('\n') && s[2][1].length > 200, 'guardadas con su título');
      check(await js("document.querySelectorAll('.li-note').length") === 2 && await js("[...document.querySelectorAll('.note-cell')].every(c => c.scrollWidth <= c.clientWidth)"), 'la página de la lista las enseña');
      await snap('notas-2-lista');
      // en un top: la fila no se arrastra mientras se escribe
      await js("openListEditor(listsOf()[0].id)"); await wait(200);
      await js("document.querySelector('[data-coll-ranked=\"1\"]').click()"); await wait(200);
      check(await js("(() => { const a = document.querySelector('.rank-row .coll-note'), r = a.closest('.rank-row'); a.focus(); const x = r.draggable; a.blur(); return !x && r.draggable; })()"), 'en un top, al escribir la fila no se arrastra');
      await snap('notas-3-editor-top');
      await type('Dune', '');
      await js("document.querySelector('[data-action=list-save]').click()"); await wait(700);
      check((await saved())[1][1] === '' && (await saved())[2][1] !== '', 'al vaciarla, se quita');
      await snap('notas-4-top');
      // ancho de móvil
      win.setSize(1000, 900); win.webContents.setZoomFactor(1000 / 400); await wait(400);
      await js("go('list', { id: listsOf()[0].id })"); await wait(200);
      check(await js("document.querySelector('#view').scrollWidth <= document.querySelector('#view').clientWidth"), 'en el móvil no se sale de ancho');
      await snap('notas-5-movil'); await js("document.querySelector('.li-note').scrollIntoView({ block: 'center' })"); await snap('notas-5-movil-b');
      await js("openListEditor(listsOf()[0].id)"); await wait(200); await js("document.querySelector('.rank-row:last-child').scrollIntoView({ block: 'center' })"); await snap('notas-6-movil-editor');
    } catch (e) { console.error(e); failed = true; }
    app.exit(failed ? 1 : 0);
  });
});
