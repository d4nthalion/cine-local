// Tiempos en el escritorio y archivos con varios capítulos: node test/segments-test.js
const assert = require('assert');
const { segmentsFor } = require('../src/main/segments');
const { isMultiEpisode } = require('../src/main/scanner');
const { flatten } = require('../src/main/introdb');

for (const n of ['The Office 3x12 3x13 Carrera.de.vendedores y El.regreso.avi', 'The Office 4x01 - 4x02 Una carrera benefica.avi',
  'Me llamo Earl 2x10 y 2x11 Al sur.mkv', 'Prison Break 4x01-02.mkv', 'Prison Break 4x23-24 Evasion Final.mkv', 'Expediente X 2x16 -17.mkv',
  'Battlestar Galáctica 4x19-20-21 - Amanecer [1080p][Dual].mkv', 'Stargate SG-1 7x21-7x22 La ciudad perdida.avi', 'Serie.S01E01-E02.mkv', 'S01E01E02.mkv',
  'C:\\Series\\The Office 3x12 3x13 x.avi', '/nas2/T4/Lost 6x17 - 6x18 - El Fin.mkv']) assert.ok(isMultiEpisode(n), n);
for (const n of ['Battlestar Galáctica 1x01 - 33 [1080p][Dual].mkv', 'Battlestar Galactica 1x01 - 33 minutos.mkv', '7x21 - 22 Cortometrajes Sobre Springfield.mkv',
  '18x21 - 24 Minutos.avi', 'Lost 5x06 - 316.mkv', 'Sobrenatural 5x17 - 99 Problemas.mkv', 'The Big Bang Theory 4x08 - 21 segundos.avi',
  'Serie 1x02 1920x1080.mkv', 'Serie S01E02 1080p.mkv', 'The Office 3x14 El regreso.avi', '', undefined]) assert.ok(!isMultiEpisode(n), String(n));

const seg = (start, end = null) => ({ start, end });
const db = { intro: [seg(76, 103)], recap: [], credits: [seg(1255.9)], preview: [] };
assert.deepEqual(flatten(db, 2458).map(s => s.kind), ['intro'], 'créditos a mitad del vídeo: fuera');
assert.deepEqual(flatten(db, 1290).map(s => s.kind), ['intro', 'credits']);

(async () => {
  const warn = console.warn; console.warn = () => {};
  let asked = 0, url;
  const introDb = { get: async () => { asked++; return db; } };
  const item = { skip: { type: 'tv', tmdbId: 2316, season: 3, episode: 12 } };
  const own = [{ kind: 'credits', start: 2421.9, end: 2458 }];
  const ok = { get: async u => { url = u; return own; } };
  assert.deepEqual(await segmentsFor(item, { remote: ok, introDb, dur: 2458 }), own);
  assert.equal(url, '/api/segments?type=tv&tmdbId=2316&season=3&episode=12&dur=2458');
  assert.equal(asked, 0, 'con servidor no se pregunta a TheIntroDB');
  assert.deepEqual(await segmentsFor(item, { remote: { get: async () => [] }, introDb, dur: 2458 }), [], 'el servidor dice que no hay');
  assert.equal(asked, 0);
  const kinds = async (it, o) => (await segmentsFor(it, { introDb, ...o })).map(s => s.kind);
  assert.deepEqual(await kinds(item, { dur: 1290, remote: { get: async () => { throw new Error('sin red'); } } }), ['intro', 'credits'], 'sin conexión');
  assert.deepEqual(await kinds(item, { dur: 1290, timeout: 30, remote: { get: () => new Promise(() => {}) } }), ['intro', 'credits'], 'no contesta');
  assert.deepEqual(await kinds({ ...item, multi: true }, { dur: 0 }), ['intro'], 'dos capítulos, modo local');
  assert.deepEqual(await segmentsFor(item, { introDb: { get: async () => null }, dur: 1290 }), []);
  console.warn = warn;
  console.log('segments: OK');
})().catch(e => { console.error(e); process.exit(1); });
