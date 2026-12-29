// Perfil en la web: sólo el reto del año y el top 5, sus páginas (objetivos y ranking), los meses del año, los logros por
// tipo, los perfiles arriba y la fila única de listas en Inicio (servidor sin contraseña):
//   npx electron test/profile-pages-ui-test.js <carpetaTemporal> <carpetaCapturas>
const { app, BrowserWindow } = require('electron');
const path = require('path'); const fs = require('fs'); const { spawn } = require('child_process');
const [ud, out] = process.argv.slice(-2);
fs.rmSync(ud, { recursive: true, force: true });
const media = path.join(ud, 'media'), data = path.join(ud, 'data'), Y = new Date().getFullYear();
for (const d of [media, path.join(data, 'users'), path.join(data, 'history'), out]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(media, 'Heat (1995).mkv'), Buffer.alloc(1e5)); fs.utimesSync(path.join(media, 'Heat (1995).mkv'), new Date(Date.now() - 36e5), new Date(Date.now() - 36e5));
const film = (n, title) => ({ key: 'movie:' + n, tmdb: n, type: 'movie', title, year: 1990 + n, poster: null });
// 7 notas: una de 5 estrellas, cuatro de 4½ y dos de 4
const ratings = Object.fromEntries([[1, 100], [2, 90], [3, 90], [4, 90], [5, 90], [6, 80], [7, 80]].map(([n, v]) => ['movie:' + n, { mode: 'stars', stars: v / 20, v, at: 1e12 - n * 1000, t: { title: 'Peli ' + n, year: 1990 + n, poster: null } }]));
fs.writeFileSync(path.join(data, 'users', 'dev.json'), JSON.stringify({ progress: {}, favorites: [], ratings, prefs: {}, lastPlayed: {},
  lists: [{ id: 'watchlist', name: 'Watchlist', items: [film(1, 'Peli 1')], created: 1 }, ...[1, 2, 3, 4].map(i => ({ id: 'l' + i, name: 'Lista ' + i, items: [film(i, 'Peli ' + i)], created: i }))] }));
fs.writeFileSync(path.join(data, 'profiles.json'), JSON.stringify({ users: { dev: { goals: [
  { id: 'aaaaaaaaaaaa', kind: 'set', title: 'Las de Bergman', items: [film(8, 'Peli 8'), film(9, 'Peli 9')], at: Date.now(), perMonth: 1 },
  { id: 'bbbbbbbbbbbb', kind: 'count', title: `100 películas en ${Y}`, target: 100, year: Y, at: Date.now() }] } } }));
const at = new Date(Y, 0, 1, 12).getTime(), snap0 = { file: '/x.mkv', key: 'movie:1', type: 'movie', title: 'Peli 1', year: 1925, genres: ['Drama'], runtime: 190 };
fs.writeFileSync(path.join(data, 'history', 'dev.jsonl'), [{ kind: 'watch', at, end: at + 114e5, sec: 11400, ...snap0 }, { kind: 'finish', at: at + 114e5, how: 'play', ...snap0 }].map(x => JSON.stringify(x)).join('\n') + '\n');
app.setPath('userData', path.join(ud, 'electron'));
app.commandLine.appendSwitch('no-sandbox');
const PORT = '18203', base = 'http://127.0.0.1:' + PORT;
const srv = spawn('node', ['server/index.js'], { cwd: path.join(__dirname, '..'), stdio: 'ignore', env: { ...process.env, CINELOCAL_AUTH: 'none', CINELOCAL_DATA: data, CINELOCAL_LIBRARY: media, CINELOCAL_ADMINS: 'dev', PORT, HOST: '127.0.0.1' } });
const wait = ms => new Promise(r => setTimeout(r, ms));
let failed = false;
const check = (c, m) => { console.log((c ? 'ok - ' : 'FALLO - ') + m); if (!c) failed = true; };
app.whenReady().then(async () => {
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(base); break; } catch { await wait(100); } }
    const win = new BrowserWindow({ x: 2570, y: 10, width: 1200, height: 690 });
    const js = s => win.webContents.executeJavaScript(s, true);
    const snap = async n => { win.moveTop(); await wait(600); const p = (await win.webContents.capturePage()).toPNG(); if (p.length) fs.writeFileSync(path.join(out, n + '.png'), p); };
    win.webContents.on('console-message', (_e, l, m) => { if (l >= 3) console.log('[r]', m); });
    const load = async (p, sel) => { await win.loadURL(base + p); for (let i = 0; i < 40 && !(await js(`!!document.querySelector(${JSON.stringify(sel)})`)); i++) await wait(200); };
    const show = sel => js(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({ block: 'center' })`);
    const names = () => js("[...document.querySelectorAll('.pf-rk')].map(r => r.querySelector('.pf-rk-t b').textContent.slice(5)).join('')");
    await load('/', '.row[data-row=lists]');
    check(await js("document.querySelectorAll('.row[data-row=lists] .list-card').length === 4 && !document.querySelector('.row[data-row^=list-]') && !!document.querySelector('.row[data-row=wl]')"), 'Inicio: una sola fila con las listas, y la Watchlist aparte');
    await show('.row[data-row=lists]'); await snap('perfil-1-inicio');
    await load('/perfil', '.pf-stats');
    check(await js("document.querySelector('#peopleWrap').classList.contains('hidden')"), 'sin nadie más, no sale el icono');
    await js("window.PP = [{ user: 'ana', name: 'Ana', photo: null, watching: { key: 'movie:949', type: 'movie', title: 'Heat' } }, { user: 'luis', name: 'Luis', photo: null }]; loadPeople = async () => { PF.people = window.PP; }; S.me.profiles = true; PF.people = window.PP; paintProfileButton()"); await wait(200);
    const open = () => js("!document.querySelector('#peoplePanel').classList.contains('hidden')"), click = q => js(`document.querySelector(${JSON.stringify(q)}).click()`);
    await click('#btnPeople'); await wait(200);
    check(await open() && await js("[...document.querySelectorAll('#peoplePanel .nt')].map(x => x.innerText.replace(/\\s+/g, ' ')).join() === 'Ana Viendo Heat,Luis'"), 'el icono abre los demás perfiles');
    check(await js("(() => { const r = document.querySelector('#peoplePanel').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })()"), 'y la ventanita cabe');
    await snap('perfil-2-arriba');
    await click('#btnNotif'); check(!await open(), 'se cierra al abrir la campana'); await click('#btnNotif');
    await click('#btnPeople'); await click('[data-person=ana]'); await wait(300);
    check(!await open() && await js("location.pathname === '/perfil/ana'"), 'elegir a alguien lleva a su perfil');
    await click('#btnProfile'); await wait(500);
    check(!await open() && await js("location.pathname === '/perfil' && !document.querySelector('.pf-people')"), 'y tu foto, al tuyo');
    win.setMinimumSize(300, 300); win.setContentSize(390, 680); await wait(400); await click('#btnPeople'); await wait(200);
    const fit = await js("[innerWidth, document.querySelector('.top-actions').getBoundingClientRect().right, document.querySelector('.top-actions').getBoundingClientRect().left - document.querySelector('.brand').getBoundingClientRect().right, document.querySelector('#peoplePanel').getBoundingClientRect().left].map(Math.round)");
    check(fit[1] <= fit[0] && fit[2] >= 0 && fit[3] >= 0, 'en un móvil también cabe: ' + fit);
    await snap('perfil-9-movil'); await click('#btnPeople'); win.setContentSize(1200, 660); await wait(400);
    check(await js("document.querySelectorAll('.pf-goal').length === 1 && document.querySelector('.pf-goal .t').textContent.startsWith('100 películas') && !document.querySelector('.pf-plan')"), 'sólo el reto de películas');
    check(await names() === '12345', 'top 5: ' + await names());
    const m = await js("[...document.querySelectorAll('.pf-heat-m span')].map(x => x.textContent).join()");
    check(m.startsWith('ene') && m.split(',').length === new Date().getMonth() + 1, 'los meses: ' + m);
    check(await js("(() => { const s = document.querySelectorAll('.pf-heat-m span'), d = document.querySelectorAll('.pf-day'); const first = document.querySelector('.pf-day:not(.out)'); return Math.abs(s[0].getBoundingClientRect().x - first.getBoundingClientRect().x) < 2; })()"), 'cada uno sobre su semana');
    await show('.pf-heat'); await snap('perfil-3-meses');
    const ach = await js("[...document.querySelectorAll('.pf-ach.got .pf-ach-t')].map(x => x.textContent).join(' | ')");
    check(/Los orígenes/.test(ach) && /3 horas/.test(ach) && /Año Nuevo/.test(ach), 'logros nuevos: ' + ach);
    check(await js("!document.querySelector('.pf-ach:not(.got)')"), 'en el perfil, sólo los conseguidos');
    await show('.pf-achs'); await snap('perfil-4-logros');
    await js("document.querySelector('[data-sub=profile-achievements]').click()"); await wait(500);
    const [nAll, nGot, nLeft] = await js("[PF.cache.dev.data.achievements.length, document.querySelectorAll('.pf-ach.got').length, document.querySelectorAll('.pf-ach:not(.got)').length]");
    check(await js("location.pathname === '/perfil/logros'") && nGot > 0 && nLeft > 0 && nGot + nLeft === nAll, `logros: todos (${nGot} conseguidos y ${nLeft} por conseguir)`);
    await snap('perfil-8-todos-los-logros');
    await js("document.querySelector('[data-action=back]').click()"); await wait(500);
    await js("document.querySelector('[data-sub=profile-goals]').click()"); await wait(500);
    check(await js("location.pathname === '/perfil/objetivos' && document.querySelectorAll('.pf-goal').length === 2 && !!document.querySelector('.pf-plan')"), 'objetivos: todos y el plan del mes');
    await snap('perfil-5-objetivos');
    await js("document.querySelector('[data-action=back]').click()"); await wait(500);
    check(await js("location.pathname === '/perfil'"), 'y se vuelve al perfil');
    await js("document.querySelector('[data-sub=profile-ranking]').click()"); await wait(700);
    check(await js("location.pathname === '/perfil/ranking' && !document.querySelector('.pf-rk') && !!document.querySelector('[data-pf=rank-pick]')"), 'sin elegir, se ofrece elegir');
    await js("document.querySelector('[data-pf=rank-pick]').click()"); await wait(400);
    const set = l => js(`(() => { for (const n of ${JSON.stringify(l)}) document.querySelector('.pf-rkp input[value="movie:' + n + '"]').click(); })()`);
    await set([1, 2, 3, 4, 5, 6]); await snap('perfil-7-elegir');
    await js("(() => { const i = document.querySelector('.pf-pick-q'); i.value = 'peli 7'; i.dispatchEvent(new Event('input', { bubbles: true })); })()");
    check(await js("document.querySelectorAll('.pf-rkp-r').length === 1 && document.querySelector('.pf-rkp-n').textContent === '6 elegidos'"), 'se busca sin perder lo marcado');
    await set([7]); await js("document.querySelector('[data-rkp=save]').click()"); await wait(900);
    check(await names() === '1234567', 'los elegidos: ' + await names());
    check(await js("document.querySelectorAll('.pf-rk[draggable=true]').length === 6"), 'sólo se mueven las empatadas');
    // arrastrar la 5 sobre la 2; y sobre una de otra nota, nada
    const drag = (a, b) => js(`(() => { const r = n => document.querySelector('.pf-rk[data-rk="movie:' + n + '"]') || document.querySelectorAll('.pf-rk')[0], dt = new DataTransfer();
      const ev = (t, el) => el.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt }));
      ev('dragstart', r(${a})); ev('dragover', r(${b})); ev('drop', r(${b})); ev('dragend', r(${a})); })()`);
    await drag(5, 2); await wait(500);
    check(await names() === '1523467', 'arrastrada: ' + await names());
    await drag(5, 6); await drag(5, 1); await wait(300);
    check(await names() === '1523467', 'no se puede pasar a otra nota');
    await snap('perfil-6-ranking');
    await js("document.querySelector('[data-pf=rank-down][data-key=\"movie:6\"]').click()"); await wait(600);
    check(await names() === '1523476' && await js("location.pathname === '/perfil/ranking'"), 'con las flechas: ' + await names());
    await load('/perfil/ranking', '.pf-rk'); check(await names() === '1523476', 'se guarda');
    await js("document.querySelector('[data-pf=rank-rm][data-key=\"movie:2\"]').click()"); await wait(900);
    check(await names() === '153476', 'se quita uno: ' + await names());
    await js("document.querySelector('[data-pf=rank-pick]').click()"); await wait(300); await set([2]); await js("document.querySelector('[data-rkp=save]').click()"); await wait(900);
    check((await names()).length === 7 && (await names()).startsWith('15'), 'y se vuelve a añadir: ' + await names());
    await load('/perfil', '.pf-rk'); check((await names()).startsWith('15') && (await names()).length === 5, 'y el top 5 lo respeta: ' + await names());
    await load('/perfil/logros', '.pf-ach'); check(await js("document.title.startsWith('Logros')"), 'logros, también desde su dirección');
    await load('/perfil/objetivos', '.pf-goal'); check(await js("document.title.startsWith('Objetivos')"), 'la dirección se puede abrir directamente');
  } catch (e) { console.error(e); failed = true; }
  srv.kill(); app.exit(failed ? 1 : 0);
});
