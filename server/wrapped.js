// Wrapped de CineLocal: el resumen de lo que ha visto cada usuario en una temporada (al estilo de Spotify Wrapped).
// Las temporadas las llevan los administradores: se empieza a contar (por defecto el 1 de diciembre), se cierra el
// contador cuando se quiere, se construye (las cifras de cada uno quedan congeladas en data/wrapped/<id>/) y se
// publica (a mano o sola en la fecha prevista, por defecto el 1 de diciembre del año siguiente). Los datos salen del
// historial de cada usuario (server/history.js). Nada de comparar a unos con otros: cada uno ve sólo lo suyo.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { store } = require('./store');

const DAY = 864e5;
const TZ = process.env.CINELOCAL_TZ || process.env.TZ || 'Europe/Madrid';
// marcados a mano de golpe (ponerse al día con lo visto en otra parte): más de 12 seguidos, a menos de 30 min uno de otro
const BULK_SIZE = 12;
const BULK_GAP = 30 * 60 * 1000;
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

// ---------- fechas en la hora de España (el servidor va en UTC) ----------
const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' });
const WD = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
/** { y, m (1-12), d, h, wd (0 = lunes), day: 'AAAA-MM-DD' } de un instante */
function parts(ms) {
  const p = Object.fromEntries(fmt.formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  const r = { y: +p.year, m: +p.month, d: +p.day, h: +p.hour % 24, wd: WD[p.weekday] };
  r.day = `${p.year}-${p.month}-${p.day}`;
  return r;
}
/** Medianoche de un día ('AAAA-MM-DD') en la hora de España, en ms */
function dayStart(day) {
  const [y, m, d] = String(day).split('-').map(Number);
  let ms = Date.UTC(y, m - 1, d);
  // dos pasadas por el cambio de hora
  for (let i = 0; i < 2; i++) {
    const p = parts(ms);
    ms -= Date.UTC(p.y, p.m - 1, p.d, p.h) - Date.UTC(y, m - 1, d);
  }
  return ms;
}
const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s)) && !isNaN(dayStart(s));
const today = () => parts(Date.now()).day;
/** Cuándo sale, si no se dice otra cosa: el primer 1 de diciembre que esté a medio año o más del inicio */
function defaultPublish(start) {
  let y = +start.slice(0, 4);
  while (dayStart(`${y}-12-01`) - dayStart(start) < 180 * DAY) y++;
  return `${y}-12-01`;
}

// ---------- el cálculo ----------
/**
 * Las cifras de un usuario a partir de su historial. events: los de la temporada (history.read), en orden.
 * includeBulk: contar también lo marcado de golpe
 */
/**
 * Lo «terminado» al reproducir sin haberlo visto de verdad no cuenta: abrir el archivo (o saltar al final) y que la app
 * lo dé por visto (Ran, el 14-12: terminada sin un solo segundo reproducido; dos episodios de Twin Peaks a la vez con
 * 2 minutos). Hace falta haber reproducido al menos el 20 % de lo que dura (10 min si no se sabe) en los 7 días antes.
 * Lo visto de verdad pasa de sobra: en el historial real, del 33 % para arriba; lo falso, del 0 al 5 %
 */
function playedEnough(f, watches) {
  if (f.how !== 'play') return true;
  let sec = 0;
  for (const w of watches) if (w.file === f.file && w.at <= f.at + 60e3 && w.at >= f.at - 7 * DAY) sec += w.sec;
  return sec >= (f.runtime ? f.runtime * 60 * 0.2 : 600);
}

function compute(events, { includeBulk = false } = {}) {
  const watches = events.filter(e => e.kind === 'watch' && e.sec > 0);
  let finishes = events.filter(e => e.kind === 'finish' && e.how !== 'letterboxd' && playedEnough(e, watches));

  // desmarcar justo después (menos de un día) anula el «marcado a mano»: fue sin querer
  for (const u of events.filter(e => e.kind === 'unmark')) {
    const f = [...finishes].reverse().find(x => x.file === u.file && x.how === 'manual' && x.at <= u.at && u.at - x.at < DAY);
    if (f) finishes = finishes.filter(x => x !== f);
  }
  // el mismo archivo terminado dos veces en menos de 3 h (los créditos y luego marcarlo) es una vez
  finishes = finishes.filter((f, i) => !finishes.slice(0, i).some(x => x.file === f.file && f.at - x.at < 3 * 3600e3));

  // lo marcado a mano de golpe: grupos de marcados seguidos (a menos de BULK_GAP) de más de BULK_SIZE archivos
  const manual = finishes.filter(f => f.how === 'manual');
  const bulk = new Set();
  for (let i = 0; i < manual.length;) {
    let j = i + 1;
    while (j < manual.length && manual[j].at - manual[j - 1].at < BULK_GAP) j++;
    if (j - i > BULK_SIZE) manual.slice(i, j).forEach(f => bulk.add(f));
    i = j;
  }
  const bulkCount = bulk.size;
  if (!includeBulk) finishes = finishes.filter(f => !bulk.has(f));

  // ---- tiempo: lo visto de verdad, y lo marcado a mano por lo que dura (menos lo que se llegó a ver aquí)
  const secByFile = new Map();
  for (const w of watches) secByFile.set(w.file, (secByFile.get(w.file) || 0) + w.sec);
  const titles = new Map();   // key → { snap, minutes, views, episodes }
  const title = e => {
    let t = titles.get(e.key);
    if (!t) titles.set(e.key, t = { snap: e, minutes: 0, views: 0, episodes: new Set(), lastAt: 0 });
    if (e.at >= t.lastAt) { t.snap = { ...t.snap, ...e, poster: e.poster || t.snap.poster, backdrop: e.backdrop || t.snap.backdrop }; t.lastAt = e.at; }
    return t;
  };
  const daily = new Map();     // 'AAAA-MM-DD' → minutos
  const months = new Map();    // 'AAAA-MM' → minutos
  const hours = Array(24).fill(0), weekdays = Array(7).fill(0);
  const clients = new Map();
  const addDay = (ms, min) => {
    const p = parts(ms);
    daily.set(p.day, (daily.get(p.day) || 0) + min);
    months.set(p.day.slice(0, 7), (months.get(p.day.slice(0, 7)) || 0) + min);
  };
  for (const w of watches) {
    const min = w.sec / 60;
    title(w).minutes += min;
    if (w.client) clients.set(w.client, (clients.get(w.client) || 0) + min);
    // repartido por las horas que duró (una película de las 23:30 a la 1:30 es de noche y de dos días)
    const span = Math.max(w.end - w.at, 1), steps = Math.max(1, Math.ceil(span / 900e3));
    for (let k = 0; k < steps; k++) {
      const at = w.at + (span * (k + 0.5)) / steps, p = parts(at), part = min / steps;
      hours[p.h] += part;
      weekdays[p.wd] += part;
      addDay(at, part);
    }
  }
  const counted = [];
  for (const f of finishes) {
    const t = title(f);
    if (f.type === 'movie') t.views++;
    else t.episodes.add(`${f.season}x${f.episode}`);
    if (f.how === 'manual' && f.runtime) {
      const seen = (secByFile.get(f.file) || 0) / 60;
      const add = Math.max(0, f.runtime - seen);
      secByFile.set(f.file, Math.max(0, (secByFile.get(f.file) || 0) - f.runtime * 60));
      t.minutes += add;
      addDay(f.at, add);
    }
    counted.push(f);
  }
  // títulos con muy poco visto y sin terminar nada (abrir y cerrar) no cuentan como vistos
  const list = [...titles.values()].filter(t => t.views || t.episodes.size || t.minutes >= 20);
  const minutes = Math.round(list.reduce((s, t) => s + t.minutes, 0));
  const movies = list.filter(t => t.snap.type === 'movie' && t.views);
  const series = list.filter(t => t.snap.type === 'series');
  const episodes = series.reduce((s, t) => s + t.episodes.size, 0);
  const card = t => ({ key: t.snap.key, item: t.snap.item, type: t.snap.type, title: t.snap.title, year: t.snap.year, poster: t.snap.poster, backdrop: t.snap.backdrop, minutes: Math.round(t.minutes) });

  // ---- géneros, directores y actores (por lo que se ha visto de cada título)
  const genres = new Map();
  for (const t of list) for (const g of t.snap.genres || []) genres.set(g, (genres.get(g) || 0) + t.minutes);
  const gTotal = [...genres.values()].reduce((a, b) => a + b, 0) || 1;
  const people = (pick, from) => {
    const m = new Map();
    for (const t of from) for (const p of (pick(t.snap) || [])) {
      const k = p.id || p.name;
      const x = m.get(k) || { id: p.id, name: p.name, photo: p.photo, titles: [], minutes: 0 };
      if (!x.photo && p.photo) x.photo = p.photo;
      x.titles.push({ title: t.snap.title, poster: t.snap.poster });
      x.minutes += t.minutes;
      m.set(k, x);
    }
    return [...m.values()].filter(x => x.titles.length >= 2)
      .sort((a, b) => b.titles.length - a.titles.length || b.minutes - a.minutes).slice(0, 5)
      .map(x => ({ id: x.id, name: x.name, photo: x.photo, count: x.titles.length, titles: x.titles.slice(0, 6) }));
  };

  // ---- días: el más intenso, la racha y el mayor maratón
  const activeDays = [...daily.entries()].filter(([, m]) => m >= 5).map(([d]) => d).sort();
  let streak = { days: 0 }, run = 0, runFrom = null, prev = null;
  for (const d of activeDays) {
    run = prev && dayStart(d) - dayStart(prev) <= DAY + 3600e3 ? run + 1 : 1;
    if (run === 1) runFrom = d;
    if (run > streak.days) streak = { days: run, from: runFrom, to: d };
    prev = d;
  }
  const big = [...daily.entries()].sort((a, b) => b[1] - a[1])[0];
  const binges = new Map();
  for (const f of counted) if (f.type === 'series') {
    const k = parts(f.at).day + '|' + f.key;
    const x = binges.get(k) || { day: parts(f.at).day, snap: f, eps: new Set() };
    x.eps.add(`${f.season}x${f.episode}`);
    binges.set(k, x);
  }
  const binge = [...binges.values()].sort((a, b) => b.eps.size - a.eps.size)[0];

  // ---- años de las películas
  const years = movies.map(t => t.snap.year).filter(Boolean).sort((a, b) => a - b);
  const decades = new Map();
  for (const y of years) decades.set(Math.floor(y / 10) * 10, (decades.get(Math.floor(y / 10) * 10) || 0) + 1);
  const oldest = movies.filter(t => t.snap.year).sort((a, b) => a.snap.year - b.snap.year)[0];
  const first = counted[0] || watches[0];

  const night = hours.reduce((s, m, h) => s + (h >= 23 || h < 5 ? m : 0), 0);
  const sumH = hours.reduce((a, b) => a + b, 0) || 1;
  const topHour = hours.indexOf(Math.max(...hours));
  const topWd = weekdays.indexOf(Math.max(...weekdays));
  const rewatched = movies.filter(t => t.views > 1).sort((a, b) => b.views - a.views);
  const stats = {
    minutes, movies: movies.length, movieViews: movies.reduce((s, t) => s + t.views, 0), series: series.filter(t => t.episodes.size).length,
    episodes, days: activeDays.length, genreCount: genres.size,
    nightShare: hours.some(Boolean) ? night / sumH : 0,
    medianYear: years.length ? years[Math.floor(years.length / 2)] : null,
    bingeEps: binge?.eps.size || 0, rewatches: rewatched.reduce((s, t) => s + t.views - 1, 0)
  };
  return {
    empty: !list.length,
    totals: stats,
    topMovies: movies.sort((a, b) => b.views - a.views || b.minutes - a.minutes).slice(0, 5).map(t => ({ ...card(t), views: t.views })),
    topSeries: series.filter(t => t.episodes.size || t.minutes >= 20).sort((a, b) => b.minutes - a.minutes).slice(0, 5).map(t => ({ ...card(t), episodes: t.episodes.size })),
    genres: [...genres.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, m]) => ({ name, share: Math.round((m / gTotal) * 100) })),
    directors: people(s => s.directors, movies),
    actors: people(s => s.cast, list),
    months: [...months.entries()].sort().map(([m, min]) => ({ month: m, name: MONTHS[+m.slice(5) - 1], minutes: Math.round(min) })),
    hours: hours.map(Math.round), weekdays: weekdays.map(Math.round),
    topHour: hours.some(Boolean) ? topHour : null, topWeekday: weekdays.some(Boolean) ? topWd : null,
    biggestDay: big ? { day: big[0], minutes: Math.round(big[1]) } : null,
    streak: streak.days ? streak : null,
    binge: binge && binge.eps.size >= 3 ? { day: binge.day, episodes: binge.eps.size, title: binge.snap.title, poster: binge.snap.poster, backdrop: binge.snap.backdrop } : null,
    rewatch: rewatched[0] ? { ...card(rewatched[0]), views: rewatched[0].views } : null,
    oldest: oldest ? card(oldest) : null,
    decades: [...decades.entries()].sort((a, b) => a[0] - b[0]).map(([d, n]) => ({ decade: d, count: n })),
    first: first ? { at: first.at, title: first.title, poster: first.poster, type: first.type, ...(first.season && { season: first.season, episode: first.episode }) } : null,
    clients: [...clients.entries()].sort((a, b) => b[1] - a[1]).map(([name, m]) => ({ name, minutes: Math.round(m) })),
    posters: [...new Set(list.sort((a, b) => b.minutes - a.minutes).map(t => t.snap.poster).filter(Boolean))].slice(0, 30),
    persona: persona(stats),
    bulk: bulkCount
  };
}

/** Qué clase de espectador ha sido (lo primero que encaje) */
function persona(s) {
  const P = [
    [s.nightShare >= 0.35 && s.minutes >= 600, 'owl', 'Búho nocturno', 'Lo tuyo es ver cosas cuando los demás duermen.'],
    [s.bingeEps >= 6 && s.episodes > s.movieViews * 2, 'binge', 'Maratoniano', 'Un episodio más… y otro… y otro.'],
    [s.movies >= 8 && s.medianYear && s.medianYear < 1995, 'classic', 'Cinéfilo clásico', 'Las de antes no se hacen así.'],
    [s.rewatches >= 3, 'loyal', 'Fiel a los suyos', 'Volver a lo que te gusta también es un plan.'],
    [s.genreCount >= 12, 'explorer', 'Explorador', 'De todo un poco: ningún género se te resiste.'],
    [s.movieViews >= 40, 'cinephile', 'Cinéfilo', 'Una película detrás de otra.'],
    [s.episodes >= 60, 'series', 'Seriéfilo', 'Las temporadas caen una tras otra.'],
    [true, 'couch', 'Espectador de sofá', 'Sin prisa, pero sin pausa.']
  ];
  const [, id, name, text] = P.find(p => p[0]);
  return { id, name, text };
}

// ---------- temporadas ----------
class Wrapped {
  /** library: la de server/library.js (historial, fichas, preferencias) */
  constructor(dataDir, library) {
    this.library = library;
    this.dir = path.join(dataDir, 'wrapped');
    // { seasons: [{ id, name, start: 'AAAA-MM-DD', end: 'AAAA-MM-DD' | null (sin incluir), publishAt: 'AAAA-MM-DD' | null,
    //   builtAt, publishedAt, includeBulk: [usuarios a los que se les cuenta lo marcado de golpe] }] }
    this.store = store(dataDir, 'wrapped.json', { seasons: [] });
    if (!this.store.data.seasons.length) {
      // la primera: desde el 1 de diciembre de 2026, para publicarla el 1 de diciembre de 2027
      this.store.data = { ...this.store.data, seasons: [this.newSeason({ start: '2026-12-01' })] };
    }
    this.timer = setInterval(() => this.tick(), 3600e3);
    this.timer.unref?.();
    setTimeout(() => this.tick(), 5000).unref?.();
  }

  get seasons() { return this.store.data.seasons; }
  season(id) { return this.seasons.find(s => s.id === id) || null; }

  newSeason({ start, name, publishAt }) {
    const pub = publishAt || defaultPublish(start);
    return { id: crypto.randomBytes(6).toString('hex'), name: name || `Wrapped ${pub.slice(0, 4)}`, start, end: null, publishAt: pub, builtAt: null, publishedAt: null, includeBulk: [] };
  }

  status(s) {
    return s.publishedAt ? 'published' : s.builtAt ? 'built' : s.end ? 'closed' : 'counting';
  }

  /** Desde y hasta cuándo cuenta (ms); la que sigue abierta, hasta ahora */
  range(s) {
    return { from: dayStart(s.start), to: s.end ? dayStart(s.end) : Date.now() + 1 };
  }

  /** Las cifras de un usuario: las guardadas al construirla o, si no, calculadas ahora */
  stats(s, userName) {
    const key = String(userName).toLowerCase();
    if (s.builtAt) {
      try { return JSON.parse(fs.readFileSync(this.fileOf(s, key), 'utf8')); } catch { return null; }
    }
    return this.computeFor(s, key);
  }

  computeFor(s, key) {
    const r = compute(this.eventsFor(s, key), { includeBulk: (s.includeBulk || []).includes(key) });
    // sus objetivos del perfil tal como estaban al cerrar la temporada (server/profile.js)
    let goals = null;
    try { goals = this.library.profiles?.wrappedGoals(key, s) || null; } catch {}
    return { ...r, user: key, season: this.publicSeason(s), ...(goals?.length && { goals }) };
  }

  /**
   * Lo que cuenta para un usuario: su historial de la temporada, más lo que se le suma de otros (lo que vio con otro
   * usuario) y menos lo que se le quita (un título entero o una temporada de una serie). s.adjust[usuario]:
   * { exclude: ['series:123', 'series:123#1'], borrow: [{ from: 'otro', key: 'series:123', season: 2 | null }] }
   */
  eventsFor(s, key, { raw = false } = {}) {
    const { from, to } = this.range(s);
    const adj = s.adjust?.[key] || {};
    let evs = this.library.history.read(key, from, to);
    if (raw) return evs;
    const borrowed = [];
    for (const b of adj.borrow || []) {
      for (const e of this.library.history.read(b.from, from, to)) {
        if (e.key === b.key && (b.season == null || e.season === b.season)) borrowed.push({ ...e, borrowed: b.from });
      }
    }
    if (borrowed.length) evs = [...evs, ...borrowed].sort((a, b) => a.at - b.at);
    const ex = new Set(adj.exclude || []);
    if (ex.size) evs = evs.filter(e => !e.key || !(ex.has(e.key) || (e.season != null && ex.has(e.key + '#' + e.season))));
    return evs;
  }

  /**
   * Los títulos de su historial en la temporada (sin ajustes), con sus temporadas, para elegir qué cuenta. Con
   * adjust: también cómo están sus ajustes y lo que se le suma de otros
   */
  titles(s, userName, { adjust = true } = {}) {
    const key = String(userName).toLowerCase();
    const summarize = (evs, extra = {}) => {
      // como en compute(): lo marcado a mano y desmarcado enseguida no cuenta, y no se enseña
      const undone = new Set();
      for (const u of evs.filter(e => e.kind === 'unmark')) {
        const f = evs.filter(x => x.kind === 'finish' && x.file === u.file && x.how === 'manual' && x.at <= u.at && u.at - x.at < DAY && !undone.has(x)).pop();
        if (f) undone.add(f);
      }
      const m = new Map();
      for (const e of evs) {
        if (!e.key || (e.kind !== 'watch' && e.kind !== 'finish') || e.how === 'letterboxd' || undone.has(e)) continue;
        let t = m.get(e.key);
        if (!t) m.set(e.key, t = { key: e.key, type: e.type, title: e.title, year: e.year || null, poster: e.poster || null, minutes: 0, seasons: new Map(), lastAt: 0, ...extra });
        if (e.at >= t.lastAt) { t.title = e.title || t.title; t.poster = e.poster || t.poster; t.lastAt = e.at; }
        if (e.kind === 'watch') t.minutes += (e.sec || 0) / 60;
        if (e.season != null) {
          const se = t.seasons.get(e.season) || new Set();
          if (e.kind === 'finish') se.add(e.episode);
          t.seasons.set(e.season, se);
        }
      }
      return [...m.values()].sort((a, b) => b.lastAt - a.lastAt).map(t => ({
        ...t, minutes: Math.round(t.minutes),
        seasons: [...t.seasons.entries()].sort((a, b) => a[0] - b[0]).map(([n, eps]) => ({ season: n, episodes: eps.size }))
      }));
    };
    const own = summarize(this.eventsFor(s, key, { raw: true }));
    if (!adjust) return { titles: own };
    const adj = s.adjust?.[key] || {};
    const borrow = (adj.borrow || []).map(b => {
      const t = summarize(this.library.history.read(b.from, this.range(s).from, this.range(s).to).filter(e => e.key === b.key && (b.season == null || e.season === b.season)))[0];
      return { ...b, title: t?.title || b.title || b.key, poster: t?.poster || null, type: t?.type || null, episodes: t?.seasons.reduce((n, x) => n + x.episodes, 0) || 0, minutes: t?.minutes || 0 };
    });
    return { titles: own, exclude: adj.exclude || [], borrow };
  }

  /** Los demás usuarios con historial (para sumar lo visto con ellos) */
  others(userName) {
    const key = String(userName).toLowerCase();
    return [...new Set([...this.library.history.users(), ...this.library.knownUsers()])].map(n => String(n).toLowerCase()).filter(n => n !== key).sort();
  }

  /** Rehace las cifras guardadas de un usuario si la temporada ya está construida */
  rebuildUser(s, u) {
    if (!s.builtAt) return;
    const r = this.computeFor(s, u);
    if (r.empty) fs.rmSync(this.fileOf(s, u), { force: true });
    else fs.writeFileSync(this.fileOf(s, u), JSON.stringify(r));
  }

  fileOf(s, key) { return path.join(this.dir, s.id, key.replace(/[^a-z0-9._-]/g, '_') + '.json'); }

  publicSeason(s) {
    return { id: s.id, name: s.name, start: s.start, end: s.end || today(), publishedAt: s.publishedAt || null };
  }

  /** Cada usuario de la temporada con sus cifras principales (administradores) */
  users(s) {
    const names = new Set([...this.library.history.users(), ...this.library.knownUsers()]);
    return [...names].map(n => {
      const r = this.stats(s, n);
      const adj = s.adjust?.[String(n).toLowerCase()];
      return r && (!r.empty || adj) ? { name: n, minutes: r.totals.minutes, movies: r.totals.movies, episodes: r.totals.episodes, bulk: r.bulk, includeBulk: (s.includeBulk || []).includes(n),
        adjusted: adj ? (adj.exclude?.length || 0) + (adj.borrow?.length || 0) : 0 } : null;
    }).filter(Boolean).sort((a, b) => b.minutes - a.minutes);
  }

  build(s) {
    const dir = path.join(this.dir, s.id);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    s.builtAt = null;
    let n = 0;
    for (const name of new Set([...this.library.history.users(), ...this.library.knownUsers()])) {
      const r = this.computeFor(s, name);
      if (r.empty) continue;
      fs.writeFileSync(this.fileOf(s, name), JSON.stringify(r));
      n++;
    }
    s.builtAt = Date.now();
    s.builtUsers = n;
    return n;
  }

  /**
   * Lo que hacen los administradores. op: start · close · reopen · edit (name, publishAt) · build · publish ·
   * unpublish · bulk (user, on) · adjust (user, exclude, borrow) · delete
   */
  op(q = {}) {
    const all = this.seasons;
    const s = q.op === 'start' ? null : this.season(q.id);
    if (q.op !== 'start' && !s) throw new Error('No existe esa temporada');
    const save = () => { this.store.data = { ...this.store.data, seasons: all }; };
    switch (q.op) {
      case 'start': {
        if (all.some(x => !x.end)) throw new Error('Ya hay una temporada contando: cierra antes su contador');
        const start = q.start || today();
        if (!isDay(start)) throw new Error('Fecha no válida');
        const last = [...all].filter(x => x.end).sort((a, b) => b.end.localeCompare(a.end))[0];
        if (last && start < last.end) throw new Error(`No puede empezar antes del ${last.end}, cuando acaba «${last.name}»`);
        if (q.publishAt && !isDay(q.publishAt)) throw new Error('Fecha de publicación no válida');
        const n = this.newSeason({ start, name: String(q.name || '').trim().slice(0, 60) || undefined, publishAt: q.publishAt || undefined });
        all.push(n); save();
        return n;
      }
      case 'close': {
        if (s.publishedAt) throw new Error('Ya está publicada');
        const end = q.end || today();
        if (!isDay(end) || end <= s.start) throw new Error('La fecha de cierre tiene que ser después del inicio');
        const next = all.find(x => x !== s && x.start >= s.start);
        if (next && end > next.start) throw new Error(`No puede acabar después del ${next.start}, cuando empieza «${next.name}»`);
        s.end = end; s.builtAt = null; save();
        return s;
      }
      case 'reopen': {
        if (s.publishedAt) throw new Error('Ya está publicada: quítala antes');
        if (all.some(x => x !== s && (!x.end || x.start >= s.start))) throw new Error('Ya hay otra temporada después de esta');
        s.end = null; s.builtAt = null; save();
        return s;
      }
      case 'edit': {
        if (q.name != null) s.name = String(q.name).trim().slice(0, 60) || s.name;
        if (q.publishAt !== undefined) {
          if (q.publishAt && !isDay(q.publishAt)) throw new Error('Fecha de publicación no válida');
          s.publishAt = q.publishAt || null;
        }
        save();
        return s;
      }
      case 'build': {
        if (s.publishedAt) throw new Error('Ya está publicada: quítala antes de volver a construirla');
        if (!s.end) throw new Error('Cierra antes el contador');
        this.build(s); save();
        return s;
      }
      case 'publish': {
        if (!s.end) throw new Error('Cierra antes el contador');
        if (!s.builtAt) this.build(s);
        s.publishedAt = Date.now(); save();
        return s;
      }
      case 'unpublish': {
        s.publishedAt = null; save();
        return s;
      }
      case 'bulk': {
        const u = String(q.user || '').toLowerCase();
        s.includeBulk = (s.includeBulk || []).filter(x => x !== u).concat(q.on ? [u] : []);
        // si ya está construida, se rehace la suya
        this.rebuildUser(s, u);
        save();
        return s;
      }
      case 'adjust': {
        // qué cuenta para un usuario: exclude (claves «tipo:tmdb» o «tipo:tmdb#temporada») y borrow (lo visto con otro)
        const u = String(q.user || '').toLowerCase();
        if (!u) throw new Error('Falta el usuario');
        const okKey = k => typeof k === 'string' && /^(movie|series|id):[\w.-]{1,80}(#\d{1,3})?$/.test(k);
        const exclude = [...new Set((Array.isArray(q.exclude) ? q.exclude : []).filter(okKey))].slice(0, 500);
        const borrow = (Array.isArray(q.borrow) ? q.borrow : []).map(b => ({
          from: String(b?.from || '').toLowerCase().slice(0, 80), key: String(b?.key || ''),
          season: b?.season == null || b.season === '' ? null : Math.max(0, Math.floor(+b.season) || 0), title: String(b?.title || '').slice(0, 120) || undefined
        })).filter(b => b.from && b.from !== u && okKey(b.key) && !b.key.includes('#')).slice(0, 100);
        s.adjust = { ...(s.adjust || {}) };
        if (exclude.length || borrow.length) s.adjust[u] = { exclude, borrow };
        else delete s.adjust[u];
        this.rebuildUser(s, u);
        save();
        return s;
      }
      case 'delete': {
        if (s.publishedAt) throw new Error('Está publicada: quítala antes de borrarla');
        fs.rmSync(path.join(this.dir, s.id), { recursive: true, force: true });
        this.store.data = { ...this.store.data, seasons: all.filter(x => x !== s) };
        return null;
      }
      default: throw new Error('Operación no válida');
    }
  }

  /** Llegada la fecha de publicación: se cierra (si sigue contando), se construye y se publica sola */
  tick(now = Date.now()) {
    let changed = false;
    for (const s of this.seasons) {
      if (s.publishedAt || !s.publishAt || dayStart(s.publishAt) > now) continue;
      try {
        if (!s.end) s.end = s.publishAt;
        this.build(s);
        s.publishedAt = now;
        changed = true;
        console.log(`Wrapped «${s.name}» publicado (${s.builtUsers} usuarios)`);
      } catch (e) { console.error('Wrapped:', e.message); }
    }
    if (changed) { this.store.data = { ...this.store.data, seasons: this.seasons }; this.onPublish?.(); }
  }

  /** Para los administradores: todas, con su estado */
  adminView() {
    return this.seasons.map(s => ({ ...s, status: this.status(s), range: { start: s.start, end: s.end } }))
      .sort((a, b) => b.start.localeCompare(a.start));
  }

  /** Las publicadas en las que sale el usuario (la más reciente primero), y si ya ha visto la última */
  mine(userName) {
    const key = String(userName).toLowerCase();
    const seen = this.library.user(userName).data.prefs?.wrappedSeen || null;
    const list = this.seasons.filter(s => s.publishedAt && fs.existsSync(this.fileOf(s, key)))
      .sort((a, b) => b.publishedAt - a.publishedAt).map(s => ({ ...this.publicSeason(s), seen: seen === s.id }));
    return list;
  }

  /**
   * Una sola vez: lo visto desde el inicio de la primera temporada hasta que existió el historial (el contador empezó
   * el 1 de diciembre de 2026 y el historial, unos días después). Los ratos de ver salen del registro de accesos
   * (server/accesslog.js) y lo terminado, del progreso de cada uno. lbMarked(usuario): rutas marcadas por Letterboxd
   */
  backfill(access, lbMarked = () => []) {
    if (this.store.data.backfilled) return 0;
    const s = [...this.seasons].sort((a, b) => a.start.localeCompare(b.start))[0];
    const from = dayStart(s.start), to = Date.now();
    const sessions = access.list({ days: Math.ceil((to - from) / DAY) + 1, type: 'video' }).items
      .filter(e => e.at >= from && e.kind !== 'download' && !e.live && e.user && this.library.file(e.id));
    const byPath = new Map([...this.library.index.values()].map(f => [f.path, f]));
    const names = new Set([...this.library.knownUsers(), ...sessions.map(e => e.user.toLowerCase())]);
    let n = 0;
    for (const name of names) {
      const mine = sessions.filter(e => e.user.toLowerCase() === name);
      const evs = [];
      for (const e of mine) {
        const snap = this.library.historySnap(this.library.file(e.id));
        // del primer al último trozo pedido (con las pausas): como mucho, lo que dura
        const sec = Math.min((e.end - e.at) / 1000, (snap.runtime || 180) * 60 * 1.05);
        if (sec >= 60) evs.push({ kind: 'watch', at: e.at, end: e.end, sec: Math.round(sec), client: e.client || '', ...snap, backfill: true });
      }
      const lb = new Set(lbMarked(name));
      const prog = Object.entries(this.library.user(name).data.progress || {}).filter(([p, v]) => v.watched && v.at >= from && v.at < to && byPath.has(p) && !lb.has(p));
      for (const [p, v] of prog) {
        const f = byPath.get(p);
        const played = mine.some(e => e.id === (f.episode?.id || f.item.id) && e.end >= v.at - 30 * 60e3 && e.at <= v.at + 5 * 60e3);
        const batch = prog.filter(([, x]) => Math.abs(x.at - v.at) < 3000).length;
        evs.push({ kind: 'finish', at: v.at, how: played ? 'play' : 'manual', ...(played ? {} : { batch }), ...this.library.historySnap(f, v.dur), backfill: true });
      }
      if (!evs.length) continue;
      evs.sort((a, b) => a.at - b.at);
      for (const e of evs) this.library.history.append(name, e);
      n += evs.length;
    }
    this.store.data = { ...this.store.data, backfilled: Date.now() };
    console.log(`Wrapped: ${n} entradas recuperadas desde el ${s.start}`);
    return n;
  }

  /** Ya lo ha abierto: no se le vuelve a sacar el aviso */
  seen(userName, id) {
    const u = this.library.user(userName);
    u.data.prefs = { ...(u.data.prefs || {}), wrappedSeen: String(id || '') };
    u.save();
    return true;
  }
}

module.exports = { Wrapped, compute, persona, parts, dayStart, defaultPublish, BULK_SIZE, BULK_GAP, playedEnough };
