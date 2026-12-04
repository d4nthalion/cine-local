// Prueba de server/tvlink.js (vincular una tele con un código escrito en la web): node test/tvlink-test.js
const assert = require('assert');
const { TvLink, ALPHABET } = require('../server/tvlink');

let now = 1e12;
let opened = [];
const link = new TvLink({ open: user => { opened.push(user); return { token: 'tok-' + opened.length }; }, now: () => now });

// la tele pide un código: 6 letras sin 0/O ni 1/I, y un secreto
const a = link.start('10.0.0.5');
assert.match(a.code, new RegExp(`^[${ALPHABET}]{6}$`));
assert.ok(a.secret.length > 30);
assert.strictEqual(link.poll(a.secret).status, 'pending');
assert.strictEqual(link.poll('otro').status, 'expired');

// un código equivocado no vincula nada
assert.throws(() => link.confirm('ZZZZZZ', 'ana'), /no es válido/);
// el bueno, escrito en minúsculas y con guion, sí; la sesión se abre al recogerla, y una sola vez
link.confirm(a.code.toLowerCase().slice(0, 3) + '-' + a.code.slice(3), 'ana');
assert.deepStrictEqual(opened, []);
assert.deepStrictEqual(link.poll(a.secret), { status: 'ok', user: 'ana', token: 'tok-1' });
assert.strictEqual(link.poll(a.secret).status, 'expired');
// ya usado: no vale para otro usuario
assert.throws(() => link.confirm(a.code, 'luis'), /no es válido/);

// caduca a los 10 minutos
const b = link.start('10.0.0.5');
now += 11 * 60e3;
assert.throws(() => link.confirm(b.code, 'ana'), /caducado/);
assert.strictEqual(link.poll(b.secret).status, 'expired');

// límites: 10 códigos por IP cada 10 minutos y 10 intentos fallidos por usuario cada 15
for (let i = 0; i < 10; i++) link.start('10.0.0.9');
assert.throws(() => link.start('10.0.0.9'), /Demasiados/);
link.start('10.0.0.10');
for (let i = 0; i < 10; i++) assert.throws(() => link.confirm('AAAAAA', 'pepe'), /no es válido/);
const c = link.start('10.0.0.11');
assert.throws(() => link.confirm(c.code, 'pepe'), /Demasiados/);
now += 16 * 60e3;
assert.throws(() => link.confirm(c.code, 'pepe'), /caducado/);   // el límite ya pasó, pero el código también

console.log('tvlink: todo bien');
