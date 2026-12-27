// El enlace público de una lista (/l/<código>), contra un servidor de verdad y sin sesión: node test/list-link-test.js
const assert = require('assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { spawn } = require('child_process');
const { Library } = require('../server/library');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-enlace-')), media = path.join(dir, 'media'), data = path.join(dir, 'data');
fs.mkdirSync(media);
const TMDB = 'https://image.tmdb.org/t/p/w500/a.jpg';
const lib = new Library(data, { defaults: { libraryPath: media, tmdbKey: '', metaLangs: [], autoWatch: false } });
let failed = 0;
const t = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { failed++; console.log('FAIL', name, '\n    ', e.stack || e); } };
const deny = fn => { try { fn(); } catch (e) { return e.message; } return null; };

(async () => {
  lib.setRule('ana', { social: true });
  let lists = lib.listOp('ana', { op: 'create', name: 'Terror <script>alert(1)</script>' });
  const id = lists[0].id === 'watchlist' ? lists[1].id : lists[0].id;
  lib.listOp('ana', { op: 'update', id, name: 'Terror <script>alert(1)</script>', description: 'Para "octubre"', ranked: true, items: [
    { tmdb: 348, type: 'movie', title: 'Alien', year: 1979, poster: TMDB, note: 'En el espacio <b>nadie</b>\npuede oír' },
    { id: 'abc123', type: 'movie', title: 'Sin ficha' }] });
  let link;
  await t('crear el enlace: el mismo si ya lo tiene; no para la Watchlist ni sin permiso', () => {
    link = lib.socialOp('ana', { op: 'link', id, on: true }).link;
    assert.match(link, /^[\w-]{22}$/);
    assert.strictEqual(lib.socialOp('ana', { op: 'link', id, on: true }).link, link);
    assert.match(deny(() => lib.socialOp('ana', { op: 'link', id: 'watchlist', on: true })), /Watchlist|ya no existe/);
    assert.match(deny(() => lib.socialOp('luis', { op: 'link', id, on: true })), /No disponible/);
  });
  await t('editar la lista no cambia el enlace', () => {
    lib.listOp('ana', { op: 'rename', id, name: 'Terror <script>alert(1)</script> 2' });
    assert.strictEqual(lib.user('ana').data.lists.find(l => l.id === id).link, link);
  });
  await t('sin permiso (o bloqueada) sus enlaces dejan de valer', () => {
    lib.setRule('ana', { social: false }); assert.strictEqual(lib.publicList(link), null);
    lib.setRule('ana', { social: true, blocked: true }); assert.strictEqual(lib.publicList(link), null);
    lib.setRule('ana', { social: true, blocked: false }); assert.ok(lib.publicList(link));
  });
  for (const s of [lib.rules, lib.user('ana'), lib.settings]) s.flushSync();

  const PORT = '18197', base = 'http://127.0.0.1:' + PORT;
  const env = { ...process.env, CINELOCAL_DATA: data, CINELOCAL_LIBRARY: media, PORT, HOST: '127.0.0.1' };
  delete env.CINELOCAL_AUTH;
  const srv = spawn(process.execPath, ['server/index.js'], { cwd: path.join(__dirname, '..'), env, stdio: 'ignore' });
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(base + '/login'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
    const r = await fetch(base + '/l/' + link, { redirect: 'manual' }), html = await r.text();
    await t('se ve sin sesión, con título, puesto y nota', () => {
      assert.strictEqual(r.status, 200);
      assert.ok(html.includes('Alien') && html.includes('Sin ficha') && html.includes('<span class="n">2</span>') && html.includes('puede oír'));
      assert.match(html, /og:image" content="https:\/\/image\.tmdb\.org/);
      assert.match(r.headers.get('x-robots-tag'), /noindex/);
    });
    await t('lo escrito por el usuario va escapado', () => assert.ok(!html.includes('<script') && !html.includes('<b>nadie') && html.includes('&lt;b&gt;nadie') && html.includes('Para &quot;octubre&quot;')));
    await t('no dice el usuario ni los ids de la biblioteca', () => assert.ok(!/\bana\b/i.test(html) && !html.includes('abc123')));
    await t('un código equivocado, 404; el resto sigue pidiendo sesión', async () => {
      for (const x of ['x', 'A'.repeat(22), '..%2f..%2fdata', link + '/x', '']) assert.strictEqual((await fetch(base + '/l/' + x, { redirect: 'manual' })).status, 404, x);
      assert.strictEqual((await fetch(base + '/listas', { redirect: 'manual' })).status, 302);
      assert.strictEqual((await fetch(base + '/api/library')).status, 401);
      assert.strictEqual((await fetch(base + '/api/social', { method: 'POST', headers: { 'x-cinelocal': '1' }, body: '{}' })).status, 401);
    });
  } finally { srv.kill(); }
  await t('al quitarlo deja de valer, y el siguiente es otro', () => {
    lib.socialOp('ana', { op: 'link', id, on: false });
    assert.strictEqual(lib.publicList(link), null);
    assert.notStrictEqual(lib.socialOp('ana', { op: 'link', id, on: true }).link, link);
  });
  console.log(failed ? `${failed} con fallos` : 'Todo bien');
  process.exit(failed ? 1 : 0);
})();
