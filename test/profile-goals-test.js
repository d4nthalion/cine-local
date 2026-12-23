// Objetivos del perfil (server/profile.js): node test/profile-goals-test.js
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WatchHistory } = require('../server/history');
const { dayStart } = require('../server/wrapped');
const { Profiles } = require('../server/profile');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'goals-'));
const at = (day, h = 21) => dayStart(day) + h * 3600e3;
const movie = n => ({ file: `/m/${n}.mkv`, item: 'i' + n, key: 'movie:' + n, type: 'movie', title: 'Peli ' + n, year: 1950 + n, poster: null, genres: [], directors: [], cast: [], runtime: 100 });
const history = new WatchHistory(dir);
clearInterval(history.timer);
// visto de verdad: un rato (el 25 % de lo que dura) y luego «terminada» (lo terminado sin verlo no cuenta)
const played = (u, at, snap) => { const sec = (snap.runtime || 40) * 15; history.append(u, { kind: 'watch', at: at - sec * 1000, end: at, sec, ...snap }); history.append(u, { kind: 'finish', at, how: 'play', ...snap }); };
const library = { history, knownUsers: () => ['carlos'], canProfiles: () => true };
// en Letterboxd: la 2 vista hace años (sin fecha) y la 5 el 3 de enero
const lb = { snapshot: () => ({ user: '', films: [
  { k: 'a', title: 'Peli 2', watched: true, date: null, tmdbId: 2 },
  { k: 'b', title: 'Peli 5', watched: true, date: '2027-01-03', tmdbId: 5 }
] }) };
const pf = new Profiles(dir, library, lb);
const entry = n => ({ tmdb: n, type: 'movie', title: 'Peli ' + n, year: 1950 + n });

// Kurosawa: 6 películas, 2 al mes, creado el 1 de enero de 2027
const realNow = Date.now;
Date.now = () => at('2027-01-01', 10);
const g = pf.saveGoal('carlos', { kind: 'set', title: 'Kurosawa', items: [1, 2, 3, 4, 5, 6, 3].map(entry).concat([{ title: 'sin id' }]), perMonth: 2, source: { kind: 'director', name: 'Akira Kurosawa' } });
Date.now = realNow;
assert.strictEqual(g.items.length, 6, 'sin repetidas ni las que no tienen id');
assert.deepStrictEqual(g.source, { kind: 'director', name: 'Akira Kurosawa' });
played('carlos', at('2026-12-20'), { ...movie(1) });   // antes de empezar
played('carlos', at('2027-01-10'), { ...movie(3) });
played('carlos', at('2027-02-02'), { ...movie(4) });

// a 20 de febrero: hechas la 3, la 4 y la 5 (Letterboxd); la 1 y la 2 ya estaban vistas: no cuentan, de 4
let v = pf.view('carlos', 'carlos', at('2027-02-20'));
let k = v.goals[0].progress;
assert.strictEqual(k.done, 3);
assert.strictEqual(k.total, 4);
assert.strictEqual(k.before, 2);
assert.deepStrictEqual(k.items, { 'movie:1': 'before', 'movie:2': 'before', 'movie:3': 'done', 'movie:4': 'done', 'movie:5': 'done', 'movie:6': 'todo' });
assert.strictEqual(k.status, 'ontrack', 'enero cumplido (2) y en febrero lleva 1 de 2: va al día, lo que falta sale en el plan');
// el plan de febrero: 2 al mes, ya ha visto 1 en febrero: queda la 6
assert.deepStrictEqual(v.plan.items.map(e => e.key), ['movie:6']);
assert.strictEqual(v.plan.quota, 2);
assert.strictEqual(v.plan.done, 1);
assert.strictEqual(v.plan.month, '2027-02');

// contando lo de antes: 5 de 6
pf.saveGoal('carlos', { ...g, countBefore: true });
v = pf.view('carlos', 'carlos', at('2027-02-20'));
k = v.goals[0].progress;
assert.strictEqual(k.done, 5);
assert.strictEqual(k.total, 6);
assert.strictEqual(pf.raw('carlos').goals.length, 1, 'cambiar no duplica');

// la última: cumplido, con fecha
played('carlos', at('2027-02-21'), { ...movie(6) });
v = pf.view('carlos', 'carlos', at('2027-02-22'));
k = v.goals[0].progress;
assert.strictEqual(k.status, 'done');
assert.strictEqual(k.doneAt, at('2027-02-21'));
assert.strictEqual(v.plan, null, 'cumplido: ya no hay plan');

// reto del año: 3 en 2027 sólo con lo visto ese año (3, 4, 5 de Letterboxd, 6), con fecha límite el final del año
const r = pf.saveGoal('carlos', { kind: 'count', target: 12, year: 2027 });
assert.strictEqual(r.title, '12 películas en 2027');
v = pf.view('carlos', 'carlos', at('2027-03-31'));
k = v.goals.find(x => x.id === r.id).progress;
assert.strictEqual(k.done, 4);
assert.strictEqual(k.total, 12);
assert.strictEqual(k.status, 'ahead', 'a final de marzo tocaban 3 y lleva 4');
v = pf.view('carlos', 'carlos', at('2027-07-01'));
k = v.goals.find(x => x.id === r.id).progress;
assert.strictEqual(k.status, 'late');
assert.strictEqual(k.behind, 2, 'a 1 de julio tocaban 6');

// con fecha límite pasada sin acabar
const d = pf.saveGoal('carlos', { kind: 'set', title: 'Bergman', items: [entry(7), entry(8)], deadline: '2027-03-01' });
v = pf.view('carlos', 'carlos', at('2027-04-01'));
k = v.goals.find(x => x.id === d.id).progress;
assert.ok(k.over);
assert.strictEqual(k.behind, 2);

// para el Wrapped: cómo estaban al cerrar la temporada (lo visto después no cuenta)
const wg = pf.wrappedGoals('carlos', { start: '2026-12-01', end: '2027-02-15' });
const kuro = wg.find(x => x.title === 'Kurosawa');
assert.strictEqual(kuro.status, 'ahead', 'a 15 de febrero aún no la había acabado (la 6 la vio el 21), pero iba adelantado');
assert.strictEqual(kuro.done, 5, '1 y 2 de antes (cuentan: countBefore), 3, 4 y 5');
const wg2 = pf.wrappedGoals('carlos', { start: '2026-12-01', end: '2027-03-01' });
assert.strictEqual(wg2[0].title, 'Kurosawa');
assert.strictEqual(wg2[0].status, 'done', 'los cumplidos primero');
assert.ok(!pf.wrappedGoals('carlos', { start: '2025-01-01', end: '2025-12-01' }).length, 'los creados después de la temporada, no');

// planeado por adelantado: empieza el 1 de abril; antes, ni retraso ni plan; lo visto antes, «ya vista»
Date.now = () => at('2027-03-10', 10);
const fu = pf.saveGoal('carlos', { kind: 'set', title: 'Primavera', items: [entry(3), entry(9), entry(10)], start: '2027-04-01', deadline: '2027-06-30' });
Date.now = realNow;
v = pf.view('carlos', 'carlos', at('2027-03-20'));
k = v.goals.find(x => x.id === fu.id).progress;
assert.strictEqual(k.status, 'soon');
assert.ok(!v.plan || !v.plan.items.some(e => e.goal === fu.id), 'aún no sale en el plan');
v = pf.view('carlos', 'carlos', at('2027-04-05'));
k = v.goals.find(x => x.id === fu.id).progress;
assert.strictEqual(k.items['movie:3'], 'before', 'la 3 la vio en enero: ya vista');
assert.strictEqual(k.total, 2);
assert.strictEqual(k.month.quota, 1, '2 en 3 meses: 1 en abril');
assert.ok(v.plan.items.some(e => e.goal === fu.id));
assert.throws(() => pf.saveGoal('carlos', { kind: 'set', title: 'x', items: [entry(1)], start: '2027-05-01', deadline: '2027-04-01' }), /antes de empezar/);
pf.dropGoal('carlos', fu.id);

// validación y borrar
assert.throws(() => pf.saveGoal('carlos', { kind: 'set', title: 'Vacío', items: [] }), /al menos una/);
assert.throws(() => pf.saveGoal('carlos', { kind: 'set', items: [entry(1)] }), /nombre/);
assert.throws(() => pf.saveGoal('carlos', { kind: 'count', target: 0 }), /1 a 5000/);
assert.throws(() => pf.saveGoal('carlos', { kind: 'set', title: 'x', items: [entry(1)], deadline: '31/12/2027' }), /Fecha/);
assert.throws(() => pf.saveGoal('carlos', { id: 'nope', kind: 'set', title: 'x', items: [entry(1)] }), /ya no existe/);
pf.dropGoal('carlos', d.id);
assert.strictEqual(pf.raw('carlos').goals.length, 2);
assert.throws(() => pf.dropGoal('carlos', d.id), /ya no existe/);

fs.rmSync(dir, { recursive: true, force: true });
console.log('profile-goals-test: OK');
