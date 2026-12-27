// Notas de los títulos de una lista (src/main/lists.js y las compartidas de server/library.js): node test/list-notes-test.js
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { applyListOp, cleanEntry } = require('../src/main/lists');
const { Library } = require('../server/library');
const { Profiles } = require('../server/profile');

let failed = 0;
function t(name, fn) {
  try { fn(); console.log('ok  ', name); }
  catch (e) { failed++; console.log('FAIL', name, '\n    ', e.stack || e); }
}
const E = (n, note) => ({ tmdb: n, type: 'movie', title: 'Peli ' + n, year: 2000, ...(note !== undefined && { note }) });
const notes = l => l.items.map(e => e.note);
const upd = (lists, items) => applyListOp(lists, { op: 'update', id: 'l1', name: 'Terror', items });

t('se guarda recortada y sin espacios sobrantes; vacía, no se guarda', () => {
  assert.strictEqual(cleanEntry(E(1, '  Hola\r\nadiós ')).note, 'Hola\nadiós');
  assert.strictEqual(cleanEntry(E(1, 'x'.repeat(900))).note.length, 300);
  assert.ok(!('note' in cleanEntry(E(1, '   '))));
});
let lists = upd([{ id: 'l1', name: 'Terror', items: [] }], [E(1, 'Por el final'), E(2)]);
t('la nota va con su título aunque se reordene', () => {
  assert.deepStrictEqual(notes(upd(lists, [E(2, ''), E(1, 'Por el final')])[0]), [undefined, 'Por el final']);
});
t('una app de antes (sin note) no las borra; la nota vacía, sí', () => {
  assert.deepStrictEqual(notes(upd(lists, [E(2), E(1)])[0]), [undefined, 'Por el final']);
  assert.deepStrictEqual(notes(upd(lists, [E(1, ''), E(2)])[0]), [undefined, undefined]);
});
t('añadir otro título desde su ficha no toca las que hay', () => {
  assert.deepStrictEqual(notes(applyListOp(lists, { op: 'toggle', id: 'l1', entry: E(3) })[0]), [undefined, 'Por el final', undefined]);
});

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-notas-'));
fs.mkdirSync(path.join(dir, 'media'));
const lib = new Library(path.join(dir, 'data'), { defaults: { libraryPath: path.join(dir, 'media'), tmdbKey: '', metaLangs: [], autoWatch: false } });
lib.isAdmin = () => true;   // todos con lo social
lib.knownUsers = () => ['ana', 'luis'];
lib.user('ana').data.lists.push(...lists);
lib.socialOp('ana', { op: 'share', id: 'l1', to: ['luis'], edit: true });
const mine = () => lib.user('ana').data.lists.find(l => l.id === 'l1');
const update = items => lib.socialOp('luis', { op: 'shared-update', owner: 'ana', id: 'l1', items });
t('con quien se comparte ve las notas', () => assert.deepStrictEqual(notes(lib.sharedWith('luis')[0]), ['Por el final', undefined]));
t('quien la edita: pone la suya, y sin mandarlas no se pierden', () => {
  update([E(1), E(2, 'De luis')]);
  assert.deepStrictEqual(notes(mine()), ['Por el final', 'De luis']);
});
t('quien la edita puede quitar una', () => {
  update([E(1, ''), E(2)]);
  assert.deepStrictEqual(notes(mine()), [undefined, 'De luis']);
});
t('en el perfil la lista se enseña sin las notas', () => {
  const [s] = Profiles.prototype.showcase.call({ library: lib }, 'ana', { showcase: ['l1'] });
  assert.strictEqual(s.items.length, 2);
  assert.deepStrictEqual(notes(s), [undefined, undefined]);
});
console.log(failed ? `${failed} con fallos` : 'Todo bien');
process.exit(failed ? 1 : 0);
