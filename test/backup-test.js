// Copias de seguridad (server/backup.js), también con el servidor de verdad: node test/backup-test.js
const assert = require('assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const zlib = require('zlib');
const { spawn, execFileSync } = require('child_process');
const { Backups, tar, untar } = require('../server/backup');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'copias-')), data = path.join(tmp, 'data'), disk = path.join(tmp, 'disco2'), second = path.join(disk, '@copias');
const w = (f, v) => { const p = path.join(data, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof v === 'string' || Buffer.isBuffer(v) ? v : JSON.stringify(v)); };
const r = f => fs.readFileSync(path.join(data, f), 'utf8');
const H = 36e5, D = 24 * H, t0 = Date.UTC(2026, 11, 29, 9);   // 10:00 en Madrid
const png = Buffer.from([0x89, 0, 1, 2, 255, 254]);
w('users/ana.json', { lists: ['ñandú'] }); w('users/ana.letterboxd.json', {}); w('history/ana.jsonl', '{"a":1}\n'); w('profiles.json', { users: {} }); w('collection-images/x.png', png);
w('sessions.json', { secreto: 1 }); w('firebase-service-account.json', {}); w('metadata.json', {}); w('metadata-en-US.json', {}); w('users/ana.json.antes', 'x'); w('cache/z.json', {}); w('nuevo.json', { algo: 1 });
fs.mkdirSync(disk);
const log = console.error; console.error = () => {};
(async () => {
  const b = new Backups(data, { dirs: [second], version: '1' });
  // sin nada más en el disco, no está montado: la principal se hace igual y el fallo se ve
  await b.tick(t0);
  let st = b.status(t0);
  assert.ok(!st.ok && st.places[0].ok && /sin montar/.test(st.places[1].error) && st.items.length === 1);
  assert.strictEqual(st.items[0].name, 'cinelocal-20261229-100000.tar.gz'); assert.strictEqual(st.items[0].at, t0);
  // en cuanto vuelve, se lleva sin hacer otra
  fs.mkdirSync(path.join(disk, 'Peliculas')); await b.tick(t0 + H);
  st = b.status(t0 + H); assert.ok(st.ok && st.items.length === 1 && st.items[0].places.length === 2);
  const names = untar(zlib.gunzipSync(fs.readFileSync(b.file(st.items[0].name)))).map(f => f.name).sort();
  assert.deepStrictEqual(names, ['collection-images/x.png', 'copia.json', 'history/ana.jsonl', 'metadata.json', 'nuevo.json', 'profiles.json', 'users/ana.json', 'users/ana.letterboxd.json'], 'lo que va y lo que no: ' + names);
  // la abre también el tar de siempre
  assert.ok(execFileSync('tar', ['tzf', st.items[0].name], { cwd: path.join(data, 'copias'), encoding: 'utf8' }).includes('history/ana.jsonl'));
  // una al día, desde las 5
  await b.tick(t0 + 17 * H); assert.strictEqual(b.status().items.length, 1, 'a las 3 de la noche, aún no');
  await b.tick(t0 + 20 * H); assert.strictEqual(b.status().items.length, 2, 'a las 6, sí');
  await b.tick(t0 + 23 * H); assert.strictEqual(b.status().items.length, 2);
  // un año entero: 14 diarias, 8 semanas y 12 meses (algunas coinciden)
  for (let i = 2; i < 400; i++) b.put(second, `cinelocal-${new Date(t0 + i * D).toISOString().slice(0, 10).replace(/-/g, '')}-060000.tar.gz`, Buffer.from('x'));
  const l = b.list(second), last = t0 + 399 * D;
  assert.ok(l.length >= 28 && l.length <= 34 && l.filter(x => last - x.at < 13.5 * D).length === 14, 'quedan ' + l.length);
  assert.ok(last - l[l.length - 1].at > 300 * D, 'la más antigua, de hace unos once meses');
  // restaurar: vuelve lo de antes, se guarda lo de ahora y lo más nuevo que la copia no se toca
  const name = await b.make('manual', t0 + 21 * H);
  w('users/ana.json', { lists: [] }); w('collection-images/x.png', 'otra'); w('users/luis.json', { lists: ['suya'] }); w('sessions.json', { secreto: 2 });
  const commit = await b.restore(name);
  assert.strictEqual(r('users/ana.json'), '{"lists":[]}', 'hasta confirmarlo no cambia nada');
  commit();
  assert.strictEqual(r('users/ana.json'), '{"lists":["ñandú"]}'); assert.ok(fs.readFileSync(path.join(data, 'collection-images/x.png')).equals(png));
  assert.strictEqual(r('users/luis.json'), '{"lists":["suya"]}'); assert.strictEqual(r('sessions.json'), '{"secreto":2}');
  assert.ok(b.status().items.some(x => x.kind === 'antes'));
  assert.ok(!fs.readdirSync(path.join(data, 'users')).some(f => f.endsWith('.nuevo')));
  // copias rotas o raras: no se toca nada
  const put = (n, buf) => fs.writeFileSync(path.join(data, 'copias', n), buf);
  put('cinelocal-20200101-000000.tar.gz', fs.readFileSync(b.file(name)).subarray(0, 300)); await assert.rejects(b.restore('cinelocal-20200101-000000.tar.gz'), /dañada/);
  put('cinelocal-20200102-000000.tar.gz', zlib.gzipSync(tar([{ name: '../fuera.json', data: Buffer.from('{}') }], t0))); await assert.rejects(b.restore('cinelocal-20200102-000000.tar.gz'), /dañada/);
  put('cinelocal-20200103-000000.tar.gz', zlib.gzipSync(tar([{ name: 'sessions.json', data: Buffer.from('{}') }], t0))); await assert.rejects(b.restore('cinelocal-20200103-000000.tar.gz'), /no debería/);
  for (const n of ['../profiles.json', 'x', '..\\sessions.json']) assert.strictEqual(b.file(n), null);
  // con un archivo dañado se avisa y no se borra ninguna antigua
  w('profiles.json', '{"users":'); const before = b.list(path.join(data, 'copias')).length;
  await b.make('', t0 + 500 * D); st = b.status(t0 + 500 * D);
  assert.ok(!st.ok && st.bad.join() === 'profiles.json' && b.list(path.join(data, 'copias')).length === before + 1);

  // el servidor de verdad
  const sd = path.join(tmp, 'srv'), media = path.join(tmp, 'media'); fs.mkdirSync(path.join(sd, 'users'), { recursive: true }); fs.mkdirSync(media); fs.writeFileSync(path.join(media, 'algo.txt'), '');
  const user = path.join(sd, 'users', 'dev.json'); fs.writeFileSync(user, JSON.stringify({ progress: {}, favorites: [], lists: [{ id: 'a', name: 'La buena', items: [], created: 1 }], lastPlayed: {}, prefs: {} }));
  const start = role => spawn('node', ['server/index.js'], { cwd: path.join(__dirname, '..'), stdio: 'ignore', env: { ...process.env, CINELOCAL_AUTH: 'none', CINELOCAL_DEV_ROLE: role, CINELOCAL_DATA: sd, CINELOCAL_LIBRARY: media, CINELOCAL_BACKUP_DIRS: path.join(media, '@copias'), PORT: '18231', HOST: '127.0.0.1' } });
  const url = 'http://127.0.0.1:18231', call = (p, body) => fetch(url + p, body ? { method: 'POST', headers: { 'x-cinelocal': '1', 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
  const up = async () => { for (let i = 0; i < 60; i++) { try { return await fetch(url); } catch { await new Promise(x => setTimeout(x, 100)); } } };
  let srv = start('user'); await up();
  assert.deepStrictEqual([(await call('/api/backups')).status, (await call('/api/backups', { op: 'make' })).status, (await call('/api/backups/cinelocal-20200101-000000.tar.gz')).status], [403, 403, 403], 'sólo administradores');
  srv.kill(); await new Promise(x => srv.once('exit', x));
  srv = start('admin'); await up();
  try {
    st = await (await call('/api/backups', { op: 'make' })).json();
    assert.ok(st.ok && st.items.length === 1 && st.places.length === 2, JSON.stringify(st.places));
    const dl = await call('/api/backups/' + st.items[0].name); assert.ok(dl.status === 200 && untar(zlib.gunzipSync(Buffer.from(await dl.arrayBuffer()))).some(f => f.name === 'users/dev.json'));
    assert.strictEqual((await call('/api/backups/cinelocal-20200101-000000.tar.gz')).status, 404);
    assert.strictEqual((await call('/api/backups', { op: 'restore', name: 'nada' })).status, 400);
    const lists = async () => (await (await call('/api/library')).json()).lists?.map(x => x.name).filter(n => n !== 'Watchlist').join();
    assert.strictEqual(await lists(), 'La buena');
    await call('/api/lists', { op: 'delete', id: 'a' }); assert.strictEqual(await lists(), '', 'borrada');
    const exit = new Promise(x => srv.once('exit', x));
    assert.strictEqual((await call('/api/backups', { op: 'restore', name: st.items[0].name })).status, 200);
    assert.strictEqual(await exit, 0, 'sale para que Docker lo arranque');
    srv = start('admin'); await up(); assert.strictEqual(await lists(), 'La buena', 'vuelve la lista');
  } finally { srv.kill(); }
  console.log('backup-test: OK');
})().catch(e => { log(e); process.exitCode = 1; }).finally(() => setTimeout(() => { fs.rmSync(tmp, { recursive: true, force: true }); process.exit(); }, 500));
