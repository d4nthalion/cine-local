// Perfil de cada usuario: nombre visible, frase, foto, fondo, favoritas (películas y series, 4 y una 5.ª opcional),
// lo visto hace poco (CineLocal y el diario de Letterboxd) y unas cifras del año.
// data/profiles.json: { users: { <usuario>: { name, bio, photo, backdrop, letterboxd, movies: [entrada], series: [entrada],
//                                               movies5, series5, at } } }
// Las entradas son como las de las listas: { key: 'movie:603', tmdb, type, title, year, poster, backdrop }.
// Los perfiles de los demás sólo se ven con el permiso social (Library.canProfiles), y sólo los de quien también lo tiene.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { store } = require('./store');
const { Countries } = require('./countries');
const { compute, parts, dayStart, BULK_SIZE, BULK_GAP, playedEnough } = require('./wrapped');

const DAY = 864e5;
const MAX_FAV = 5;
const MAX_GOALS = 40;
const MAX_GOAL_ITEMS = 500;
const isDay = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(dayStart(v));
/** Desde cuándo cuenta un objetivo: el día en que empieza (planeado por adelantado) o cuando se creó */
const goalStart = g => g.start ? dayStart(g.start) : g.at;
/** 'AAAA-MM' del momento dado */
const monthOf = ms => parts(ms).day.slice(0, 7);
/** Meses del primero al segundo, los dos incluidos ('2027-01' a '2027-03' → 3) */
const monthsBetween = (a, b) => { const [y1, m1] = a.split('-').map(Number), [y2, m2] = b.split('-').map(Number); return (y2 - y1) * 12 + (m2 - m1) + 1; };
const IMG_DIR = 'collection-images';   // con las imágenes subidas de colecciones y listas (/api/collection-image/…)
const OWN_IMG = /^\/api\/collection-image\/([a-f0-9]{24}\.(?:jpg|png|webp))$/;
const TMDB_IMG = /^https:\/\/image\.tmdb\.org\/t\/p\/[a-z0-9]+\/[\w.-]+$/;

const str = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/** Una favorita tal como llega de la app (sólo lo que hace falta, y comprobado) */
function cleanEntry(e, type) {
  if (!e || typeof e !== 'object') return null;
  const tmdb = Number.isInteger(+e.tmdb) && +e.tmdb > 0 ? +e.tmdb : null;
  const id = typeof e.id === 'string' && /^[\w-]{1,40}$/.test(e.id) ? e.id : null;
  if (!tmdb && !id) return null;
  const img = u => typeof u === 'string' && (TMDB_IMG.test(u) || OWN_IMG.test(u)) ? u : null;
  return {
    key: tmdb ? `${type}:${tmdb}` : 'id:' + id, ...(tmdb ? { tmdb } : { id }), type,
    title: str(e.title, 200) || 'Sin título', year: Number.isInteger(+e.year) && +e.year > 1800 ? +e.year : null,
    poster: img(e.poster), backdrop: img(e.backdrop)
  };
}

class Profiles {
  /** library: server/library.js (historial, permisos, usuarios); lb: server/letterboxd.js */
  constructor(dataDir, library, lb) {
    this.dir = dataDir;
    this.library = library;
    this.lb = lb;
    this.data = store(dataDir, 'profiles.json', { users: {} });
    this.countries = new Countries(store(dataDir, 'countries.json', {}), () => library.tmdb('es-ES'));
    this.titles = store(dataDir, 'profile-titles.json', {});   // { <idioma>: { 'movie:603': 'Matrix' } }
  }

  /**
   * Pone los títulos en el idioma de quien mira: lo que viene de Letterboxd o se guardó en otro idioma
   * («Ver para creer» en vez de «Puedes verlo todo», «Parasite»…). Se piden a TMDB una vez y se guardan.
   */
  async localize(viewer, v) {
    const api = this.library.tmdb(this.library.langOf(viewer));
    if (!api.enabled || !v) return v;
    const lang = api.language, cache = this.titles.data[lang] || {};
    const keyOf = e => { const t = e?.tmdb || +(/^(movie|series):(\d+)$/.exec(e?.key || '') || [])[2]; return t ? `${e.type === 'series' ? 'series' : 'movie'}:${t}` : null; };
    const entries = [...(v.ranking || []), ...(v.all || []), ...(v.recent || []), v.watching, ...(v.movies || []), ...(v.series || [])].filter(e => e && keyOf(e));
    const missing = [...new Set(entries.map(keyOf))].filter(k => !(k in cache)).slice(0, 80);
    let changed = false;
    for (let i = 0; i < missing.length; i += 6) {
      await Promise.all(missing.slice(i, i + 6).map(async k => {
        const [type, id] = k.split(':');
        const d = await api.get(`/${type === 'series' ? 'tv' : 'movie'}/${id}`, { language: lang }).catch(() => null);
        const t = d && (d.title || d.name);
        if (t) { cache[k] = t; changed = true; }
      }));
    }
    // objetivos, plan del mes y listas del escaparate: como en las listas (título y carátula, sin esperar a TMDB)
    const own = this.library.ownKeys(viewer), local = l => l.map(e => this.library.localEntry(viewer, e, own));
    if (v.goals) v.goals = v.goals.map(g => g.items ? { ...g, items: local(g.items) } : g);
    if (v.plan?.items) v.plan = { ...v.plan, items: local(v.plan.items) };
    if (v.showcase) v.showcase = v.showcase.map(l => ({ ...l, items: local(l.items) }));
    if (changed) { this.titles.data = { ...this.titles.data, [lang]: cache }; this.titles.save(); }
    for (const e of entries) { const t = cache[keyOf(e)]; if (t) e.title = t; }
    return v;
  }

  raw(userName) { return this.data.data.users[String(userName).toLowerCase()] || {}; }

  /** El nombre que se enseña (el elegido o el del NAS) y la foto, para ponerlos en cualquier sitio */
  card(userName) {
    const name = String(userName).toLowerCase(), p = this.raw(name);
    return { user: name, name: p.name || name, photo: p.photo || null };
  }

  /** Si viewer puede ver el perfil de userName: el suyo siempre; el de otro, si los dos tienen lo social */
  canSee(viewer, userName) {
    const a = String(viewer).toLowerCase(), b = String(userName).toLowerCase();
    if (a === b) return true;
    if (!this.exists(b)) return false;
    return this.library.canProfiles(a) && this.library.canProfiles(b);
  }

  exists(userName) {
    const n = String(userName).toLowerCase();
    return this.library.knownUsers().some(u => !u.includes('.') && u.toLowerCase() === n);
  }

  /** El nombre visible de cada uno con quien tiene trato (recomendaciones, listas compartidas, perfiles) */
  names(viewer) {
    const me = String(viewer).toLowerCase();
    const out = { [me]: this.card(me).name };
    const who = new Set([...(this.library.socialPeople?.(me) || []), ...this.people(me).map(p => p.user)]);
    for (const u of who) out[u] = this.card(u).name;
    return out;
  }

  /** Los perfiles que puede ver (sin el suyo), para el apartado «Perfiles» */
  people(viewer) {
    const me = String(viewer).toLowerCase();
    if (!this.library.canProfiles(me)) return [];
    const names = [...new Set(this.library.knownUsers().filter(u => !u.includes('.')).map(u => u.toLowerCase()))];
    return names.filter(n => n !== me && this.library.canProfiles(n)).map(n => this.card(n))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }

  /** Sus favoritas de Letterboxd: las que salen mientras no elija otras aquí */
  lbFavs(userName) {
    let l = [];
    try { l = this.lb.snapshot(userName).favs || []; } catch {}
    return l.filter(f => f.tmdbId).map(f => cleanEntry({ tmdb: f.tmdbId, title: f.localTitle || f.title, year: f.year, poster: f.poster }, 'movie'));
  }

  /** Los mismos, con lo que está viendo cada uno, para la ventanita de la barra */
  peopleNow(viewer) {
    return this.people(viewer).map(p => {
      const w = this.watching(p.user);
      return w ? { ...p, watching: { key: w.key, type: w.type, item: w.item, title: w.title } } : p;
    });
  }

  /** El perfil para enseñar: lo elegido, las cifras y lo último visto */
  view(viewer, userName, now = Date.now()) {
    const name = String(userName).toLowerCase();
    if (!this.canSee(viewer, name)) throw Object.assign(new Error('Ese perfil no existe o no lo puedes ver'), { status: 404 });
    const p = this.raw(name), lb = this.lbFilms(name), lbFavs = this.lbFavs(name);
    return {
      user: name, mine: name === String(viewer).toLowerCase(),
      name: p.name || name, bio: p.bio || '', photo: p.photo || null, backdrop: p.backdrop || null,
      letterboxd: p.letterboxd || this.lbUser(name) || '',
      movies: p.movies || lbFavs, moviesFrom: !p.movies && lbFavs.length ? 'letterboxd' : null, lbFavs: name === String(viewer).toLowerCase() ? lbFavs.length : 0, series: p.series || [], movies5: !!p.movies5, series5: !!p.series5,
      since: this.since(name),
      stats: this.stats(name, lb, now),
      recent: this.recent(name, lb),
      ...this.goalsView(name, lb, now),
      ...this.extras(viewer, name, lb, now),
      ranking: this.shownRanking(name, lb), rankPicked: !!p.rankPicks?.length,
      showcase: this.showcase(name, p),
      map: this.mapSummary(this.seenFilms(name, lb))
    };
  }

  // ---------- extras: estadísticas del año, días, logros, lo que está viendo, sus Wrapped y la afinidad ----------
  extras(viewer, userName, lb, now = Date.now()) {
    const all = this.library.history.read(userName);
    const year = +parts(now).day.slice(0, 4), from = dayStart(`${year}-01-01`);
    const c = compute(all.filter(e => e.at >= from));
    // el año día a día (minutos de lo visto en CineLocal y, sin minutos, lo de Letterboxd con fecha)
    const days = {};
    for (const w of all) if (w.kind === 'watch' && w.at >= from) { const d = parts(w.at).day; days[d] = (days[d] || 0) + w.sec / 60; }
    // lo marcado a mano, por lo que dura menos lo que ya se vio aquí de ese archivo (como en el Wrapped)
    const secOf = new Map();
    for (const w of all) if (w.kind === 'watch') secOf.set(w.file, (secOf.get(w.file) || 0) + w.sec);
    for (const f of this.finishes(all)) {
      if (f.how !== 'manual' || !f.runtime) continue;
      const seen = (secOf.get(f.file) || 0) / 60, add = Math.max(0, f.runtime - seen);
      secOf.set(f.file, Math.max(0, (secOf.get(f.file) || 0) - f.runtime * 60));
      if (f.at >= from && add > 0) { const d = parts(f.at).day; days[d] = (days[d] || 0) + add; }
    }
    for (const f of lb) if (f.watched && isDay(f.date) && f.date.startsWith(String(year))) days[f.date] = (days[f.date] || 0) + (days[f.date] ? 0 : 100);
    for (const d of Object.keys(days)) days[d] = Math.round(days[d]);
    const out = {
      yearStats: c.empty ? null : { genres: c.genres, decades: c.decades, directors: c.directors.slice(0, 5), actors: c.actors.slice(0, 5), topHour: c.topHour, topWeekday: c.topWeekday },
      days: { year, from: `${year}-01-01`, to: parts(now).day, minutes: days },
      achievements: this.achievements(userName, lb, now),
      watching: this.watching(userName, now)
    };
    if (String(viewer).toLowerCase() === String(userName).toLowerCase()) {
      try { out.wrapped = (this.library.wrapped?.mine(userName) || []).map(w => ({ id: w.id, name: w.name, start: w.start, end: w.end })); } catch { out.wrapped = []; }
    } else out.affinity = this.affinity(viewer, userName);
    return out;
  }

  /** Lo que está reproduciendo en este momento (con el episodio, si es serie); si no, null */
  watching(userName, now = Date.now()) {
    const w = this.library.history.nowPlaying(userName, now);
    if (!w) return null;
    const card = { key: w.key, type: w.type, item: w.item || null, title: w.title, year: w.year || null, poster: w.poster || null, backdrop: w.backdrop || null, at: w.end };
    return w.type === 'series' ? { ...card, label: `T${w.season} · E${w.episode}${w.epTitle ? ' · ' + w.epTitle : ''}` } : card;
  }

  /** Logros: cuántas películas, rachas, maratones, objetivos cumplidos… (los conseguidos y lo que falta para los demás) */
  achievements(userName, lb, now = Date.now()) {
    const all = this.library.history.read(userName);
    const fin = this.finishes(all);
    const lbKey = f => f.tmdbId ? 'movie:' + f.tmdbId : 'lb:' + f.k;
    const movies = new Set([...fin.filter(f => f.type === 'movie').map(f => f.key), ...lb.filter(f => f.watched).map(lbKey)]).size;
    const episodes = new Set(fin.filter(f => f.type === 'series').map(f => f.key + '#' + f.season + 'x' + f.episode)).size;
    // la racha más larga y el día con más episodios de una serie
    const dayset = [...new Set([...fin.map(f => parts(f.at).day), ...lb.filter(f => f.watched && isDay(f.date)).map(f => f.date)])].sort();
    let best = 0, run = 0, prev = null;
    for (const d of dayset) { run = prev && dayStart(d) - dayStart(prev) <= DAY + 3600e3 ? run + 1 : 1; best = Math.max(best, run); prev = d; }
    const binge = new Map();
    for (const f of fin) if (f.type === 'series') { const k = parts(f.at).day + f.key; binge.set(k, (binge.get(k) || 0) + 1); }
    const maxBinge = Math.max(0, ...binge.values());
    const night = fin.some(f => { const h = parts(f.at).h; return h >= 3 && h < 6; });
    const decades = new Set(fin.filter(f => f.type === 'movie' && f.year).map(f => Math.floor(f.year / 10)));
    for (const f of lb) if (f.watched && f.year) decades.add(Math.floor(f.year / 10));
    // lo que tiene fecha (CineLocal y diario de Letterboxd): películas distintas en un día y en un año, y en fechas señaladas
    const dated = [...fin.filter(f => f.type === 'movie').map(f => ({ key: f.key, day: parts(f.at).day, genres: f.genres })),
      ...lb.filter(f => f.watched && isDay(f.date)).map(f => ({ key: lbKey(f), day: f.date }))];
    const most = by => { const m = new Map(); for (const x of dated) { const k = by(x); if (!m.has(k)) m.set(k, new Set()); m.get(k).add(x.key); } return Math.max(0, ...[...m.values()].map(s => s.size)); };
    const onDay = (...md) => dated.some(x => md.includes(x.day.slice(5)));
    // vistas otra vez: la misma película en días distintos (con más de un día en medio: acabarla mañana no es repetir)
    const daysOf = new Map();
    for (const x of dated) { if (!daysOf.has(x.key)) daysOf.set(x.key, []); daysOf.get(x.key).push(dayStart(x.day)); }
    let again = 0;
    for (const l of daysOf.values()) { l.sort((a, b) => a - b); if (l.some((d, i) => i && d - l[i - 1] > 3 * DAY)) again++; }
    const byDirector = new Map(), genres = new Set();
    for (const f of fin) {
      for (const g of f.genres || []) genres.add(g);
      if (f.type === 'movie') for (const d of f.directors || []) { const k = d?.id || d?.name || d; if (!byDirector.has(k)) byDirector.set(k, new Set()); byDirector.get(k).add(f.key); }
    }
    const topDirector = Math.max(0, ...[...byDirector.values()].map(s => s.size));
    const hours = Math.round((compute(all).totals?.minutes || 0) / 60);
    const rated = this.ranking(userName, lb, Infinity).length;
    const before = y => fin.some(f => f.type === 'movie' && f.year && f.year < y) || lb.some(f => f.watched && f.year && f.year < y);
    const goals = (this.raw(userName).goals || []).length ? this.goalsView(userName, lb, now).goals.filter(g => g.progress.status === 'done').length : 0;
    const steps = (id, icon, name, n, levels, unit) => levels.map((t, i) => ({ id: `${id}-${t}`, icon, name: name(t), got: n >= t, have: Math.min(n, t), need: t, tier: i, unit }));
    return [
      ...steps('films', 'film', t => `${t} películas`, movies, [10, 50, 100, 250, 500, 1000, 2000]),
      ...steps('eps', 'tv', t => `${t} episodios`, episodes, [50, 250, 1000, 2500]),
      ...steps('hours', 'clock', t => `${t} horas viendo cosas`, hours, [100, 500, 1000, 2500]),
      ...steps('streak', 'fire', t => `${t} días seguidos`, best, [7, 14, 30, 100]),
      ...steps('year', 'calendar', t => t === 52 ? 'Una por semana: 52 películas en un año' : `${t} películas en un año`, most(x => x.day.slice(0, 4)), [52, 100, 200, 365]),
      ...steps('day', 'film', t => t === 2 ? 'Sesión doble: 2 películas en un día' : `${t} películas en un día`, most(x => x.day), [2, 3, 5]),
      ...steps('binge', 'binge', t => `Maratón: ${t} episodios en un día`, maxBinge, [6, 12, 20]),
      ...steps('director', 'person', t => `${t} películas del mismo director`, topDirector, [5, 10, 20]),
      ...steps('genres', 'mask', t => `De todo un poco: ${t} géneros distintos`, genres.size, [10, 15]),
      ...steps('decades', 'clock', t => `Películas de ${t} décadas distintas`, decades.size, [6, 8, 10]),
      ...steps('rated', 'star', t => `${t} títulos puntuados`, rated, [10, 50, 100, 250, 500]),
      ...steps('again', 'binge', t => t === 1 ? 'Volver a ver una película' : `${t} películas vistas más de una vez`, again, [1, 10, 25]),
      ...steps('goals', 'goal', t => t === 1 ? 'Primer objetivo cumplido' : `${t} objetivos cumplidos`, goals, [1, 5, 10]),
      { id: 'classic', icon: 'clock', name: 'Una película de antes de 1950', got: before(1950) },
      { id: 'silent', icon: 'film', name: 'Los orígenes: una película de antes de 1930', got: before(1930) },
      { id: 'long', icon: 'clock', name: 'Una película de 3 horas o más', got: fin.some(f => f.type === 'movie' && f.runtime >= 180) },
      { id: 'halloween', icon: 'moon', name: 'Una de terror en Halloween', got: dated.some(x => x.day.endsWith('-10-31') && (x.genres || []).some(g => /terror|horror/i.test(g))) },
      { id: 'xmas', icon: 'star', name: 'Una película en Nochebuena o Navidad', got: onDay('12-24', '12-25') },
      { id: 'newyear', icon: 'calendar', name: 'Una película en Nochevieja o Año Nuevo', got: onDay('12-31', '01-01') },
      { id: 'night', icon: 'moon', name: 'Terminar algo entre las 3 y las 6 de la mañana', got: night }
    ];
  }

  /** Afinidad con otro: películas vistas por los dos y lo que se parecen (coseno de los dos conjuntos) */
  affinity(a, b) {
    const set = u => { const lb = this.lbFilms(u); return new Set([...this.seenMap(u, lb).keys()].filter(k => k.startsWith('movie:'))); };
    const A = set(a), B = set(b);
    if (!A.size || !B.size) return null;
    let common = 0;
    for (const k of A) if (B.has(k)) common++;
    return { common, pct: Math.round(100 * common / Math.sqrt(A.size * B.size)) };
  }

  ratingsOf(userName) { try { return this.library.user(userName).data.ratings || {}; } catch { return {}; } }

  /**
   * Con qué empata una nota: en estrellas, las que se ven iguales; si no, el mismo número. Los empates se ordenan como
   * haya dejado él (rankOrder: { <empate>: [claves] }) y lo nuevo va detrás; sin ordenar, por nota y fecha
   */
  rankGroup(userName) {
    let scale = 'stars';
    try { scale = this.library.user(userName).data.ratingScale || 'stars'; } catch {}
    return v => scale === 'stars' ? 's' + Math.max(1, Math.round(v / 10)) : 'v' + v;
  }

  /** Sus mejores notas: las de CineLocal y, de lo que no ha puntuado aquí, las de Letterboxd (0 a 100) */
  ranking(userName, lb, n = 30) {
    const mine = this.ratingsOf(userName), out = [];
    for (const [key, r] of Object.entries(mine)) {
      const tmdb = (/^(movie|series):(\d+)$/.exec(key) || [])[2];
      out.push({ key, type: key.startsWith('series:') ? 'series' : 'movie', ...(tmdb && { tmdb: +tmdb }), ...(key.startsWith('id:') && { id: key.slice(3) }),
        title: r.t?.title || '', year: r.t?.year || null, poster: r.t?.poster || null, v: r.v, mode: r.mode, at: r.at, from: 'cinelocal' });
    }
    for (const f of lb) {
      if (f.rating && f.tmdbTv && !mine['series:' + f.tmdbTv]) {   // miniserie que Letterboxd tiene como película
        out.push({ key: 'series:' + f.tmdbTv, type: 'series', tmdb: f.tmdbTv, title: f.localTitle || f.title, year: f.year || null, poster: f.poster || null, v: Math.round(f.rating * 20), from: 'letterboxd', liked: !!f.liked });
        continue;
      }
      if (!f.rating || !f.tmdbId || mine['movie:' + f.tmdbId]) continue;
      out.push({ key: 'movie:' + f.tmdbId, type: 'movie', tmdb: f.tmdbId, title: f.localTitle || f.title, year: f.year || null, poster: f.poster || null, v: Math.round(f.rating * 20), from: 'letterboxd', liked: !!f.liked });
    }
    const group = this.rankGroup(userName), order = this.raw(userName).rankOrder || {}, pos = new Map();
    for (const [g, keys] of Object.entries(order)) keys.forEach((k, i) => pos.set(g + '|' + k, i));
    const top = {};   // lo más alto de cada empate, para ordenar los empates entre sí
    for (const x of out) { x.g = group(x.v); top[x.g] = Math.max(top[x.g] ?? 0, x.v); }
    const at = x => pos.get(x.g + '|' + x.key) ?? Infinity;
    return out.filter(x => x.title).sort((a, b) => top[b.g] - top[a.g] || (at(a) === at(b) ? 0 : at(a) - at(b)) || b.v - a.v || (b.at || 0) - (a.at || 0)).slice(0, n);
  }

  /** El que se enseña: los títulos que ha elegido (rankPicks) o, si no ha elegido ninguno, sus mejores notas */
  shownRanking(userName, lb, all = null) {
    const picks = this.raw(userName).rankPicks;
    if (!picks?.length) return all ? all.slice(0, 30) : this.ranking(userName, lb);
    const on = new Set(picks);
    return (all || this.ranking(userName, lb, Infinity)).filter(x => on.has(x.key));
  }

  /** El ranking para su página; al suyo se le añade todo lo que tiene nota, para elegir */
  fullRanking(viewer, userName, n = 2000) {
    const name = String(userName).toLowerCase();
    if (!this.canSee(viewer, name)) throw Object.assign(new Error('Ese perfil no existe o no lo puedes ver'), { status: 404 });
    const mine = name === String(viewer).toLowerCase(), all = this.ranking(name, this.lbFilms(name), Infinity);
    return { ...this.card(name), mine, rankPicked: !!this.raw(name).rankPicks?.length, ranking: this.shownRanking(name, null, all), ...(mine && { all: all.slice(0, n) }) };
  }

  // ---------- mapa del cine: de qué países son las películas que ha visto (las mismas que «películas en total») ----------
  /** Cada película vista (CineLocal y Letterboxd), una vez, la última primero; sin las que no se sabe cuáles son en TMDB */
  seenFilms(userName, lb) {
    const out = new Map();
    const add = (tmdb, at, e) => { const o = out.get(tmdb); if (!o) out.set(tmdb, { tmdb, type: 'movie', title: e.title, year: e.year || null, poster: e.poster || null, at }); else if (at > o.at) o.at = at; };
    for (const f of this.finishes(this.library.history.read(userName))) { const m = /^movie:(\d+)$/.exec(f.key || ''); if (m) add(+m[1], f.at, f); }
    for (const f of lb) if (f.watched && f.tmdbId) add(+f.tmdbId, isDay(f.date) ? dayStart(f.date) : 0, { title: f.localTitle || f.title, year: f.year, poster: f.poster });
    return [...out.values()].sort((a, b) => b.at - a.at);
  }

  /** Cuántas de cada país (una coproducción cuenta en todos los suyos) y cuántas faltan por situar */
  mapSummary(films) {
    const n = {};
    let pending = 0;
    for (const f of films) { const c = this.countries.of(f.tmdb); if (!c) pending++; else for (const x of c) n[x] = (n[x] || 0) + 1; }
    if (pending) this.countries.warm(films.map(f => f.tmdb)).catch(() => {});
    return { countries: Object.entries(n).map(([c, n]) => ({ c, n })).sort((a, b) => b.n - a.n || a.c.localeCompare(b.c)), pending };
  }

  /** Para su página: también las películas y, en la suya, los países de las de la biblioteca que puede ver */
  fullMap(viewer, userName) {
    const name = String(userName).toLowerCase();
    if (!this.canSee(viewer, name)) throw Object.assign(new Error('Ese perfil no existe o no lo puedes ver'), { status: 404 });
    const mine = name === String(viewer).toLowerCase(), films = this.seenFilms(name, this.lbFilms(name));
    const titles = this.titles.data[this.library.langOf(viewer)] || {};
    const out = {
      ...this.card(name), mine, ...this.mapSummary(films),
      films: films.map(({ at, ...f }) => ({ ...f, title: titles['movie:' + f.tmdb] || f.title, c: this.countries.of(f.tmdb) || [] })).filter(f => f.c.length)
    };
    if (mine) {
      const ids = [...this.library.ownKeys(viewer)].filter(k => k.startsWith('movie:')).map(k => +k.slice(6));
      out.library = Object.fromEntries(ids.map(id => [id, this.countries.of(id)]).filter(([, c]) => c?.length));
    }
    return out;
  }

  /** Los países de toda la biblioteca y de lo que ha visto cada uno, para que el mapa salga ya hecho */
  warmCountries() {
    const ids = [...this.library.tmdbIds().keys()].filter(k => k.startsWith('movie:')).map(k => +k.slice(6));
    for (const u of new Set(this.library.knownUsers().map(u => u.toLowerCase()))) for (const f of this.seenFilms(u, this.lbFilms(u))) ids.push(f.tmdb);
    return this.countries.warm(ids);
  }

  /** Las listas que enseña en su perfil (como mucho 3, con sus primeras carátulas) */
  showcase(userName, p) {
    const ids = p.showcase || [];
    if (!ids.length) return [];
    let lists = [];
    try { lists = this.library.user(userName).data.lists || []; } catch {}
    return ids.map(id => lists.find(l => l.id === id)).filter(Boolean).map(l => ({
      id: l.id, name: l.name, count: l.items.length, ranked: !!l.ranked,
      // sin las notas: son para con quien se comparte la lista
      items: l.items.slice(0, 12).map(({ note, ...e }) => e)
    }));
  }

  // ---------- objetivos ----------
  /**
   * Un objetivo: 'set' (ver unas películas concretas, elegidas a mano o traídas de una lista, colección o director)
   * o 'count' (un reto: N películas en un año). Con fecha límite o cuota al mes, para saber si se va al día.
   * { id, kind, title, items: [entrada], target, year, deadline, perMonth, countBefore, at }
   */
  saveGoal(userName, g = {}) {
    const name = String(userName).toLowerCase();
    const p = { ...this.raw(name) };
    const goals = [...(p.goals || [])];
    const old = g.id ? goals.find(x => x.id === g.id) : null;
    if (g.id && !old) throw new Error('Ese objetivo ya no existe');
    if (!old && goals.length >= MAX_GOALS) throw new Error(`Como mucho ${MAX_GOALS} objetivos`);
    const kind = g.kind === 'count' ? 'count' : 'set';
    const out = { id: old?.id || crypto.randomBytes(6).toString('hex'), kind, at: old?.at || Date.now() };
    out.title = str(g.title, 80);
    if (kind === 'set') {
      if (!Array.isArray(g.items)) throw new Error('Faltan las películas');
      const seen = new Set();
      out.items = g.items.map(e => cleanEntry(e, e?.type === 'series' ? 'series' : 'movie')).filter(e => e && !seen.has(e.key) && seen.add(e.key)).slice(0, MAX_GOAL_ITEMS);
      if (!out.items.length) throw new Error('Añade al menos una película');
      if (!out.title) throw new Error('Ponle un nombre al objetivo');
      if (g.source && typeof g.source === 'object') out.source = { kind: str(g.source.kind, 20), name: str(g.source.name, 80) };
      out.countBefore = !!g.countBefore;
    } else {
      out.target = Math.round(+g.target);
      if (!(out.target >= 1 && out.target <= 5000)) throw new Error('El reto tiene que ser de 1 a 5000 películas');
      out.year = Math.round(+g.year) || +parts(Date.now()).day.slice(0, 4);
      if (out.year < 2000 || out.year > 2100) throw new Error('Año no válido');
      if (!out.title) out.title = `${out.target} películas en ${out.year}`;
    }
    if (g.start) { if (!isDay(g.start)) throw new Error('Fecha de inicio no válida'); out.start = g.start; }
    if (g.deadline) { if (!isDay(g.deadline)) throw new Error('Fecha límite no válida'); out.deadline = g.deadline; }
    if (out.start && out.deadline && out.deadline < out.start) throw new Error('La fecha límite es antes de empezar');
    const pm = Math.round(+g.perMonth);
    if (g.perMonth && pm >= 1 && pm <= 300) out.perMonth = pm;
    if (old) goals[goals.indexOf(old)] = out; else goals.push(out);
    p.goals = goals;
    p.at = Date.now();
    this.data.data.users[name] = p;
    this.data.save();
    return out;
  }

  dropGoal(userName, id) {
    const name = String(userName).toLowerCase(), p = { ...this.raw(name) };
    const goals = (p.goals || []).filter(g => g.id !== id);
    if (goals.length === (p.goals || []).length) throw new Error('Ese objetivo ya no existe');
    if (goals.length) p.goals = goals; else delete p.goals;
    this.data.data.users[name] = p;
    this.data.save();
  }

  /** Lo visto de cada película: clave → fechas (lo de Letterboxd sin fecha cuenta como «de antes», 0) */
  seenMap(userName, lb) {
    const m = new Map();
    const add = (k, at) => { if (!m.has(k)) m.set(k, []); m.get(k).push(at); };
    for (const f of this.finishes(this.library.history.read(userName))) add(f.key, f.at);
    for (const f of lb) if (f.watched && f.tmdbId) add('movie:' + f.tmdbId, isDay(f.date) ? dayStart(f.date) + 12 * 3600e3 : 0);
    for (const v of m.values()) v.sort((a, b) => a - b);
    return m;
  }

  /** Cómo va un objetivo: hechas, de cuántas, si va al día, y el estado de cada película */
  goalProgress(g, seen, now = Date.now()) {
    const out = { done: 0, total: 0, before: 0, items: {}, doneAt: null };
    // desde cuándo cuenta: el día en que empieza (si se planeó por adelantado) o cuando se creó
    const from = goalStart(g);
    let last = 0;
    if (g.kind === 'set') {
      for (const e of g.items) {
        const dates = seen.get(e.key) || [];
        const after = dates.find(d => d >= from);
        const before = dates.some(d => d < from);
        if (g.countBefore && dates.length) { out.items[e.key] = 'done'; out.done++; last = Math.max(last, after ?? from); }
        else if (after) { out.items[e.key] = 'done'; out.done++; last = Math.max(last, after); }
        else if (before) { out.items[e.key] = 'before'; out.before++; }
        else out.items[e.key] = 'todo';
      }
      out.total = g.items.length - (g.countBefore ? 0 : out.before);
    } else {
      // reto del año: las películas distintas vistas ese año (en CineLocal o con fecha en Letterboxd)
      const from = dayStart(`${g.year}-01-01`), to = dayStart(`${g.year + 1}-01-01`);
      const hits = [];
      for (const [k, dates] of seen) {
        if (!k.startsWith('movie:') && !k.startsWith('id:')) continue;
        const d = dates.find(x => x >= from && x < to);
        if (d) hits.push(d);
      }
      hits.sort((a, b) => a - b);
      out.done = Math.min(hits.length, g.target);
      out.total = g.target;
      if (hits.length >= g.target) last = hits[g.target - 1];
    }
    if (out.total && out.done >= out.total) { out.status = 'done'; out.doneAt = last || now; return out; }
    // aún no ha empezado: ni retraso ni plan
    if (g.start && now < from) { out.status = 'soon'; return out; }
    // lo que debería llevar hoy: por la cuota de cada mes o repartiendo hasta la fecha límite
    const start = g.kind === 'count' && !g.start ? dayStart(`${g.year}-01-01`) : from;
    const end = g.deadline ? dayStart(g.deadline) + DAY : g.kind === 'count' ? dayStart(`${g.year + 1}-01-01`) : null;
    // con cuota, el mes en curso no cuenta como retraso hasta que acaba (lo que falta de él sale en el plan)
    let expected = null, ahead = null;
    if (g.perMonth) {
      const m = Math.max(1, monthsBetween(monthOf(start), monthOf(now)));
      expected = Math.min(out.total, g.perMonth * (m - 1));
      ahead = Math.min(out.total, g.perMonth * m);
    } else if (end && end > start) { expected = out.total * Math.min(1, Math.max(0, (now - start) / (end - start))); ahead = expected + 1; }
    if (end && now >= end) { out.status = 'late'; out.behind = out.total - out.done; out.over = true; }
    else if (expected == null) out.status = 'open';
    else {
      const behind = Math.ceil(expected - out.done - 1e-6);
      if (behind > 0) { out.status = 'late'; out.behind = behind; }
      else out.status = out.done > ahead || (g.perMonth && out.done >= ahead + 1) ? 'ahead' : 'ontrack';
    }
    // cuántas tocan este mes (para el plan)
    const month = monthOf(now);
    const left = out.total - out.done;
    const monthsLeft = end ? Math.max(1, monthsBetween(month, monthOf(end - 1))) : null;
    const thisMonth = g.kind === 'set'
      ? g.items.filter(e => out.items[e.key] === 'done' && monthOf((seen.get(e.key) || []).find(d => d >= (g.countBefore ? 0 : from)) || 0) === month).length
      : 0;
    const quota = g.perMonth || (monthsLeft ? Math.ceil((left + thisMonth) / monthsLeft) : 0);
    out.month = { quota: Math.min(quota, left + thisMonth), done: thisMonth };
    return out;
  }

  /** Para el Wrapped: los objetivos que tenía durante la temporada, cómo acabaron (o cómo iban) al cerrarla */
  wrappedGoals(userName, s) {
    const goals = this.raw(userName).goals || [];
    if (!goals.length) return [];
    const from = dayStart(s.start), end = s.end ? dayStart(s.end) : Date.now(), at = Math.min(end, Date.now()) - 1;
    const seen = this.seenMap(userName, this.lbFilms(userName));
    // lo visto hasta el cierre de la temporada
    for (const [k, v] of seen) seen.set(k, v.filter(d => d < end));
    return goals.filter(g => goalStart(g) < end).map(g => ({ g, pr: this.goalProgress(g, seen, at) }))
      .filter(({ pr }) => pr.status !== 'done' || (pr.doneAt && pr.doneAt >= from))
      .map(({ g, pr }) => ({ title: g.title, done: pr.done, total: pr.total, status: pr.status, doneAt: pr.doneAt || null }))
      .sort((a, b) => (b.status === 'done') - (a.status === 'done') || b.done / (b.total || 1) - a.done / (a.total || 1));
  }

  /** Los objetivos con su progreso (los en curso y los cumplidos) y el plan del mes */
  goalsView(userName, lb, now = Date.now()) {
    const goals = this.raw(userName).goals || [];
    if (!goals.length) return { goals: [], plan: null };
    const seen = this.seenMap(userName, lb);
    const list = goals.map(g => ({ ...g, progress: this.goalProgress(g, seen, now) }));
    // plan del mes: de cada objetivo con cuota, las siguientes que faltan, en su orden, alternando objetivos
    const queues = list.filter(g => g.kind === 'set' && g.progress.status !== 'done' && g.progress.month?.quota)
      .map(g => ({ g, need: Math.max(0, g.progress.month.quota - g.progress.month.done), next: g.items.filter(e => g.progress.items[e.key] === 'todo') }));
    const items = [];
    for (let round = 0; queues.some(q => q.need > 0 && q.next.length); round++) {
      for (const q of queues) if (q.need > 0 && q.next.length) { items.push({ ...q.next.shift(), goal: q.g.id, goalTitle: q.g.title }); q.need--; }
      if (round > 600) break;
    }
    const planned = list.filter(g => g.kind === 'set' && g.progress.month?.quota);
    const plan = planned.length ? {
      month: monthOf(now),
      quota: planned.reduce((s, g) => s + g.progress.month.quota, 0),
      done: planned.reduce((s, g) => s + Math.min(g.progress.month.done, g.progress.month.quota), 0),
      items
    } : null;
    return { goals: list, plan };
  }

  /** Guardar lo que se cambia en «Editar perfil» o en las favoritas; lo que no llega se queda como estaba */
  update(userName, q = {}) {
    const name = String(userName).toLowerCase();
    const p = { ...this.raw(name) };
    if (q.name !== undefined) { const v = str(q.name, 40); if (v) p.name = v; else delete p.name; }
    if (q.bio !== undefined) { const v = str(q.bio, 160); if (v) p.bio = v; else delete p.bio; }
    if (q.letterboxd !== undefined) {
      const v = str(q.letterboxd, 60).replace(/^@/, '').replace(/^https?:\/\/(www\.)?letterboxd\.com\//i, '').replace(/\/.*$/, '');
      if (v && !/^[\w-]{1,40}$/.test(v)) throw new Error('Ese usuario de Letterboxd no es válido');
      if (v) p.letterboxd = v; else delete p.letterboxd;
    }
    for (const kind of ['photo', 'backdrop']) {
      if (q[kind] === undefined) continue;
      const v = q[kind];
      if (v && !(typeof v === 'string' && (TMDB_IMG.test(v) || (OWN_IMG.test(v) && v === p[kind])))) throw new Error('Imagen no válida');
      if (p[kind] !== v) { this.dropImage(p[kind]); if (v) p[kind] = v; else delete p[kind]; }
    }
    for (const type of ['movie', 'series']) {
      const k = type === 'movie' ? 'movies' : 'series';
      if (q[k] !== undefined) {
        if (!Array.isArray(q[k])) throw new Error('Favoritas no válidas');
        const seen = new Set();
        // las casillas van por orden y pueden quedar huecos (null): «la 3.ª vacía» se respeta
        const list = q[k].slice(0, MAX_FAV).map(e => {
          const c = cleanEntry(e, type);
          if (!c || seen.has(c.key)) return null;
          seen.add(c.key);
          return c;
        });
        while (list.length && !list[list.length - 1]) list.pop();
        // vacías a propósito: se quedan vacías (si no, volverían las de Letterboxd)
        if (list.length || (type === 'movie' && this.lbFavs(name).length)) p[k] = list; else delete p[k];
      }
      if (q[k + '5'] !== undefined) { if (q[k + '5']) p[k + '5'] = true; else { delete p[k + '5']; if (p[k]?.length > 4) p[k] = p[k].slice(0, 4); } }
    }
    if (q.moviesFrom === 'letterboxd') delete p.movies;
    if (q.showcase !== undefined) {
      if (!Array.isArray(q.showcase)) throw new Error('Listas no válidas');
      let mine = [];
      try { mine = (this.library.user(name).data.lists || []).map(l => l.id); } catch {}
      const v = [...new Set(q.showcase.filter(id => typeof id === 'string' && mine.includes(id)))].slice(0, 3);
      if (v.length) p.showcase = v; else delete p.showcase;
    }
    // qué títulos salen en el ranking (sólo con nota); ninguno: vuelven a ser sus mejores notas
    if (q.rankPicks !== undefined) {
      if (!Array.isArray(q.rankPicks)) throw new Error('Ranking no válido');
      const has = new Set(this.ranking(name, this.lbFilms(name), Infinity).map(x => x.key));
      const v = [...new Set(q.rankPicks.filter(k => typeof k === 'string' && has.has(k)))].slice(0, 500);
      if (v.length) p.rankPicks = v; else delete p.rankPicks;
    }
    // el orden de los que empatan a nota: llegan todas sus claves, en el orden nuevo
    if (q.rankTie !== undefined) {
      const keys = Array.isArray(q.rankTie) ? [...new Set(q.rankTie.filter(k => typeof k === 'string'))] : [];
      const all = this.ranking(name, this.lbFilms(name), Infinity), of = new Map(all.map(x => [x.key, x.g]));
      const g = of.get(keys[0]);
      if (!g || keys.some(k => of.get(k) !== g)) throw new Error('Sólo se pueden ordenar los títulos con la misma nota');
      const had = new Set(keys);
      p.rankOrder = { ...(p.rankOrder || {}), [g]: [...keys, ...all.filter(x => x.g === g && !had.has(x.key)).map(x => x.key)] };
    }
    p.at = Date.now();
    this.data.data.users[name] = p;
    this.data.save();
    return p;
  }

  /** Foto (cuadrada) o fondo (16:9) subidos, ya encuadrados en la app */
  setImage(userName, kind, buf, ext) {
    if (!['photo', 'backdrop'].includes(kind)) throw new Error('Imagen no válida');
    const name = String(userName).toLowerCase(), p = { ...this.raw(name) };
    const dir = path.join(this.dir, IMG_DIR);
    fs.mkdirSync(dir, { recursive: true });
    const file = crypto.randomBytes(12).toString('hex') + '.' + ext;
    fs.writeFileSync(path.join(dir, file), buf);
    this.dropImage(p[kind]);
    p[kind] = '/api/collection-image/' + file;
    p.at = Date.now();
    this.data.data.users[name] = p;
    this.data.save();
    return p;
  }

  dropImage(url) {
    const m = typeof url === 'string' && url.match(OWN_IMG);
    if (m) fs.rm(path.join(this.dir, IMG_DIR, m[1]), { force: true }, () => {});
  }

  // ---------- lo que se calcula ----------
  lbUser(userName) { try { return this.lb?.snapshot(userName).user || ''; } catch { return ''; } }
  lbFilms(userName) { try { return this.lb?.snapshot(userName).films || []; } catch { return []; } }

  /** Desde cuándo usa CineLocal: lo primero de su historial */
  since(userName) {
    const first = this.library.history.read(userName).find(e => e.kind === 'watch' || e.kind === 'finish');
    return first ? first.at : null;
  }

  /**
   * Lo terminado de verdad, en orden: sin lo de Letterboxd, sin lo desmarcado justo después (fue sin querer) y sin lo
   * marcado de golpe (media serie de una vez no es haberla visto ahora), como en el Wrapped
   */
  finishes(events) {
    const watches = events.filter(e => e.kind === 'watch' && e.sec > 0);
    let f = events.filter(e => e.kind === 'finish' && e.how !== 'letterboxd' && playedEnough(e, watches));
    for (const u of events.filter(e => e.kind === 'unmark')) {
      const x = [...f].reverse().find(y => y.file === u.file && y.how === 'manual' && y.at <= u.at && u.at - y.at < DAY);
      if (x) f = f.filter(y => y !== x);
    }
    const manual = f.filter(x => x.how === 'manual'), bulk = new Set();
    for (let i = 0; i < manual.length;) {
      let j = i + 1;
      while (j < manual.length && manual[j].at - manual[j - 1].at < BULK_GAP) j++;
      if (j - i > BULK_SIZE) manual.slice(i, j).forEach(x => bulk.add(x));
      i = j;
    }
    return f.filter(x => !bulk.has(x));
  }

  /** Cifras del año en curso y de siempre */
  stats(userName, lb, now = Date.now()) {
    const year = +parts(now).day.slice(0, 4);
    const from = dayStart(`${year}-01-01`);
    const all = this.library.history.read(userName);
    const yearEv = all.filter(e => e.at >= from);
    const c = compute(yearEv);
    const fin = this.finishes(all);
    const movieKeys = new Set(fin.filter(f => f.type === 'movie').map(f => f.key));
    const yearKeys = new Set(fin.filter(f => f.type === 'movie' && f.at >= from).map(f => f.key));
    const lbKey = f => f.tmdbId ? 'movie:' + f.tmdbId : 'lb:' + f.k;
    const lbWatched = lb.filter(f => f.watched);
    const lbYear = lbWatched.filter(f => f.date && f.date.startsWith(String(year)) && !yearKeys.has(lbKey(f))).length;
    const total = new Set([...movieKeys, ...lbWatched.map(lbKey)]).size;
    // racha: días seguidos con algo visto hasta hoy (o hasta ayer, si hoy aún no)
    const days = new Set(fin.map(f => parts(f.at).day));
    for (const f of lbWatched) if (f.date) days.add(f.date);
    for (const w of all) if (w.kind === 'watch' && w.sec >= 20 * 60) days.add(parts(w.at).day);
    let streak = 0, d = dayStart(parts(now).day);
    if (!days.has(parts(d).day)) d -= DAY;
    while (days.has(parts(d + 12 * 3600e3).day)) { streak++; d -= DAY; }
    return {
      year, movies: c.totals.movies + lbYear, episodes: c.totals.episodes, series: c.totals.series,
      hours: Math.round(c.totals.minutes / 60), streak, total
    };
  }

  /** Lo último visto en CineLocal; de Letterboxd sólo la nota y el ♥ de la misma película esos días */
  recent(userName, lb, n = 18) {
    const fin = this.finishes(this.library.history.read(userName));
    const out = [];
    const count = new Map();
    for (const f of fin) {
      const card = { key: f.key, type: f.type, item: f.item || null, title: f.title, year: f.year || null, poster: f.poster || null, backdrop: f.backdrop || null, at: f.at, from: 'cinelocal' };
      if (f.type === 'movie') {
        // los créditos y luego marcarla a mano: una vez
        const last = out.find(o => o.key === f.key);
        if (last && f.at - last.at < 3 * 3600e3) { last.at = f.at; continue; }
        const k = (count.get(f.key) || 0) + 1;
        count.set(f.key, k);
        out.push({ ...card, ...(k > 1 && { rewatch: true }) });
      } else {
        // los episodios seguidos de la misma serie el mismo día, juntos
        const day = parts(f.at).day, prev = out[out.length - 1];
        const ep = { season: f.season, episode: f.episode };
        if (prev && prev.key === f.key && prev.day === day) { prev.episodes.push(ep); prev.at = f.at; continue; }
        out.push({ ...card, day, episodes: [ep] });
      }
    }
    // su nota de CineLocal (0 a 100)
    const mine = this.ratingsOf(userName);
    for (const o of out) if (mine[o.key]) o.score = mine[o.key].v;
    // el diario de Letterboxd (una fecha por película: la última vez): si coincide con lo de aquí, se le pone la nota;
    // lo visto sólo en Letterboxd no sale
    for (const f of lb) {
      if (!f.watched || !f.date || !/^\d{4}-\d{2}-\d{2}$/.test(f.date)) continue;
      const key = f.tmdbId ? 'movie:' + f.tmdbId : null, at = dayStart(f.date) + 12 * 3600e3;
      const twin = key && out.find(o => o.key === key && Math.abs(o.at - at) < 3 * DAY);
      const extra = { ...(f.rating != null && { rating: f.rating }), ...(f.liked && { liked: true }) };
      if (twin) Object.assign(twin, extra);
    }
    return out.sort((a, b) => b.at - a.at).slice(0, n).map(({ day, ...o }) => {
      if (!o.episodes) return o;
      const eps = o.episodes.sort((a, b) => a.season - b.season || a.episode - b.episode);
      return { ...o, episodes: eps.length, label: epLabel(eps) };
    });
  }
}

/** «T2 · E5», «T2 · E3–E6» o «T1 E9 – T2 E1» */
function epLabel(eps) {
  const a = eps[0], b = eps[eps.length - 1];
  if (eps.length === 1) return `T${a.season} · E${a.episode}`;
  if (a.season === b.season) return `T${a.season} · E${a.episode}–E${b.episode}`;
  return `T${a.season} E${a.episode} – T${b.season} E${b.episode}`;
}

module.exports = { Profiles, cleanEntry, epLabel };
