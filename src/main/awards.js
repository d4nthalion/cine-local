// Premios y nominaciones de cada título (Óscar, Goya, Palma, León y Oso de Oro, Globos de Oro, BAFTA y Emmy), de Wikidata:
// gratis y sin clave. Se guardan en awards.json; el servidor pide los de toda la biblioteca de golpe (warm) y los demás
// se piden al abrir su ficha. Lo usan el servidor y el modo local (a través de Library).
const URL_ = 'https://query.wikidata.org/sparql';
const DAY = 864e5, CHUNK = 100;
const ORDER = ['oscar', 'palma', 'leon', 'oso', 'goya', 'globo', 'bafta', 'emmy'];
const FIXED = { Q179808: 'palma', Q209459: 'leon', Q154590: 'oso' };

/** De qué premio es una categoría, por sus nombres; null si no es de los que se enseñan (o no dice en qué categoría) */
function familyOf(id, { en = '', es = '' } = {}) {
  if (FIXED[id]) return FIXED[id];
  es = es.replace(/^Anexo:\s*/, '');
  if (/^(Academy Award for|Academy Honorary Award|Academy Juvenile Award|Special Achievement Academy Award)/.test(en) || (!en && /^Óscar /.test(es))) return 'oscar';
  if (/^Goya Award for/.test(en) || (!en && /^Premio Goya a/.test(es))) return 'goya';
  if (/^Golden Globe Award for/.test(en)) return 'globo';
  if (/^(BAFTA (Award for|Rising|Outstanding)|British Academy (Television|Film) Award for)/.test(en)) return 'bafta';
  if (/\bEmmy Award for\b/.test(en) || (!en && /\bEmmy\b.* mejor /i.test(es))) return 'emmy';
  return null;
}

// para las categorías que Wikidata no tiene en español (sobre todo, las técnicas de los Emmy)
const WHAT = [[/^art direction, black.and.white/i, 'dirección artística en blanco y negro'], [/^(art direction|production design)/i, 'dirección artística'], [/^casting/i, 'reparto (casting)'], [/^cinematography, black.and.white/i, 'fotografía en blanco y negro'], [/^cinematography, color/i, 'fotografía en color'],
  [/^(achievement in )?cinematography/i, 'fotografía'], [/^costume design, black.and.white/i, 'vestuario en blanco y negro'], [/^costume/i, 'vestuario'], [/^(main )?title design/i, 'diseño de los créditos'], [/^original main title theme/i, 'música de cabecera'],
  [/^original music and lyrics/i, 'música y letra originales'], [/^(music composition|original.*score|score|original music)/i, 'música'], [/picture editing|^editing/i, 'montaje'], [/^sound editing/i, 'edición de sonido'], [/^sound mixing/i, 'mezcla de sonido'], [/^sound/i, 'sonido'],
  [/^special visual effects|^visual effects/i, 'efectos visuales'], [/^stunt/i, 'coordinación de especialistas'], [/voice.over/i, 'interpretación de voz'], [/^hairstyl/i, 'peluquería'], [/^(prosthetic )?make-?up/i, 'maquillaje'], [/^main title/i, 'diseño de los créditos'], [/^directing/i, 'dirección'], [/^writing/i, 'guion'],
  [/^supporting actress/i, 'actriz de reparto'], [/^supporting actor/i, 'actor de reparto'], [/^(lead )?actress/i, 'actriz'], [/^(lead )?actor/i, 'actor'], [/^miniseries or movie|^limited/i, 'miniserie o telefilme'], [/^drama series/i, 'serie dramática'], [/^comedy series/i, 'serie de comedia'],
  [/^television movie/i, 'telefilme'], [/^international programme/i, 'programa internacional'], [/^single drama/i, 'telefilme'], [/^(mini-?series)/i, 'miniserie'], [/^narrator/i, 'narración'], [/^interactive/i, 'programa interactivo']];
const KIND = [[/miniseries|limited|anthology|movie/i, 'miniserie o telefilme'], [/comedy/i, 'comedia'], [/drama/i, 'drama']];
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

/** El nombre corto de una categoría: «Óscar al mejor guion original» → «Mejor guion original» */
function categoryName({ en = '', es = '' } = {}) {
  es = es.replace(/^Anexo:\s*/, '').trim();
  const m = /(?:^|\s)(?:al|a los|a las|a la|a|por)\s+((?:mejor|mejores|nueva|estrella)\b.*)$/i.exec(es);
  if (m) return cap(m[1].toLowerCase().replace(/\s*-\s*/, ' · '));
  if (es) return cap(es.replace(/^(Óscar|BAFTA)\s+(para una\s+)?/, ''));
  const rest = /\bfor (?:Best |Outstanding )?(.*)$/.exec(en)?.[1] || en;
  const w = WHAT.find(([re]) => re.test(rest))?.[1];
  if (!w) return rest;
  const kind = /\bfor an? (.*)$/i.exec(rest)?.[1], k = kind && KIND.find(([re]) => re.test(kind))?.[1];
  return `Mejor${/^efectos/.test(w) ? 'es' : ''} ${w}${k ? ' · ' + k : ''}`;
}

/** ¿Es un premio a la película entera? Se lo dan a quien la produce, pero en la ficha de quien la dirigió también cuenta */
const forFilm = l => !!l && /^Mejor (película|filme?|largometraje)\b/i.test(categoryName({ en: text(l, 'en'), es: text(l, 'es') }));

const text = (o, ...langs) => { for (const l of langs) if (o?.[l]) return o[l]; return ''; };

/**
 * Las filas de un título, listas para enseñar: [{ k: 'oscar', won: [{ c, y, p: [nombres] }], nom: [{ c, y }] }].
 * Una película gana una categoría una vez (los que la comparten van juntos); una serie, una por año.
 */
function group(rows, labels, series) {
  const fams = new Map();
  for (const r of rows) {
    const l = labels[r.a], k = l && familyOf(r.a, { en: text(l, 'en'), es: text(l, 'es') });
    if (!k) continue;
    if (!fams.has(k)) fams.set(k, { won: new Map(), nom: new Map() });
    const map = fams.get(k)[r.won ? 'won' : 'nom'];
    const id = series ? `${r.a}:${r.y || ''}` : r.a;
    if (!map.has(id)) map.set(id, { a: r.a, c: FIXED[r.a] ? '' : categoryName({ en: text(l, 'en'), es: text(l, 'es') }), y: r.y || null, p: [] });
    const x = map.get(id);
    if (r.y && (!x.y || r.y < x.y)) x.y = r.y;
    const name = r.won && r.p && text(labels[r.p], 'es', 'mul', 'en');
    if (name && !x.p.includes(name)) x.p.push(name);
  }
  return [...fams].map(([k, f]) => {
    const won = [...f.won.values()], nom = [...f.nom.values()];
    const dup = (x, l) => l.some(y => y !== x && y.a === x.a && (!series || !x.y || y.y === x.y));
    const clean = x => ({ c: x.c, y: x.y, ...(x.p.length ? { p: x.p.slice(0, 6) } : {}) });
    const by = (a, b) => (a.y || 0) - (b.y || 0) || (/^Mejor (película|serie)/.test(b.c) - /^Mejor (película|serie)/.test(a.c)) || a.c.localeCompare(b.c, 'es');
    return { k, won: won.filter(x => x.y || !dup(x, won)).sort(by).map(clean), nom: nom.filter(x => !dup(x, won) && (x.y || !dup(x, nom))).sort(by).map(clean) };
  }).sort((a, b) => ORDER.indexOf(a.k) - ORDER.indexOf(b.k));
}

/**
 * Las de una persona: [{ k: 'oscar', won: [{ c, y, w: { t, m | s } }], nom: [igual] }]. w: por qué título, con su número de
 * TMDB (m, película; s, serie). Cada categoría cuenta una vez por película; con una serie, una por año.
 */
function groupPerson(rows, labels) {
  const near = (a, b) => !a.y || !b.y || Math.abs(a.y - b.y) <= 1;
  const same = (a, b) => a.a === b.a && (a.q && b.q ? a.q === b.q && (!(a.s || b.s) || !a.y || !b.y || a.y === b.y) : near(a, b));
  const fams = new Map();
  // primero lo que dice el título: lo que no lo dice se junta con ello si es del mismo año
  for (const r of [...rows].sort((a, b) => !!b.q - !!a.q)) {
    const l = labels[r.a], k = l && familyOf(r.a, { en: text(l, 'en'), es: text(l, 'es') });
    if (!k) continue;
    if (!fams.has(k)) fams.set(k, { won: [], nom: [] });
    const list = fams.get(k)[r.won ? 'won' : 'nom'], x = list.find(y => same(y, r));
    if (!x) list.push({ ...r });
    else { x.y = x.y && r.y ? Math.min(x.y, r.y) : x.y || r.y; if (x.q === r.q) { x.m ||= r.m; x.s ||= r.s; } }
  }
  const out = x => {
    const l = labels[x.a], t = x.q && text(labels[x.q], 'es', 'mul', 'en');
    return { c: FIXED[x.a] ? '' : categoryName({ en: text(l, 'en'), es: text(l, 'es') }), y: x.y || null, ...(t && { w: { t, ...(x.m ? { m: x.m } : x.s ? { s: x.s } : {}) } }) };
  };
  const by = (a, b) => (b.y || 0) - (a.y || 0) || a.c.localeCompare(b.c, 'es');
  return [...fams].map(([k, f]) => ({ k, won: f.won.map(out).sort(by), nom: f.nom.filter(x => !f.won.some(w => same(w, x))).map(out).sort(by) }))
    .filter(f => f.won.length || f.nom.length).sort((a, b) => ORDER.indexOf(a.k) - ORDER.indexOf(b.k));
}

class Awards {
  /** st: el almacén (store) de awards.json; fetch: el de Electron en la app; title: (tipo, id) => su título en TMDB */
  constructor(st, { fetch = globalThis.fetch, pause = 1500, title = null } = {}) {
    this.title = title;
    this.store = st; this.fetch = fetch; this.pause = pause;
    this.busy = new Map();   // «movie:680» → lo que se está pidiendo
    this.failed = 0;         // cuándo falló la última vez: mientras, no se insiste
  }

  async ask(query, limit = 30000) {
    const r = await this.fetch(URL_, { method: 'POST', body: 'query=' + encodeURIComponent(query), signal: AbortSignal.timeout(limit),
      headers: { 'user-agent': 'media-library/1.0', 'content-type': 'application/x-www-form-urlencoded', accept: 'application/sparql-results+json' } });
    if (!r.ok) throw new Error('Wikidata: ' + r.status);
    return (await r.json()).results.bindings.map(b => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, String(v.value).replace(/^https?:\/\/www\.wikidata\.org\/entity\//, '')])));
  }

  /** Como ask, y si Wikidata da un error suelto (502, demasiadas a la vez…) o se queda colgada, lo intenta otra vez */
  async askAgain(q) {
    try { return await this.ask(q, 8000); }
    catch (e) { if (e.name !== 'TimeoutError' && !/^Wikidata: (429|5)/.test(e.message)) throw e; await this.wait(); return this.ask(q); }
  }

  /** Los nombres de las categorías, personas y títulos (Q…) que falten en labels */
  async names(labels, list) {
    const want = [...new Set(list)].filter(x => /^Q\d+$/.test(x || '') && !labels[x]);
    for (let i = 0; i < want.length; i += 400) {
      for (const r of await this.ask(`SELECT ?a ?l ?n { VALUES ?a { ${want.slice(i, i + 400).map(x => 'wd:' + x).join(' ')} } ?a rdfs:label ?n . BIND(LANG(?n) AS ?l) FILTER(?l IN ("es", "en", "mul")) }`)) (labels[r.a] ||= {})[r.l] = r.n;
    }
  }

  /** Pide los de una persona: los suyos, los apuntados en la película con ella como ganadora y los de mejor película de las que dirigió */
  async loadPerson(id) {
    const ids = 'OPTIONAL { ?w wdt:P4947 ?m } OPTIONAL { ?w wdt:P4983 ?t }', who = `?p wdt:P4985 "${id}" .`;
    const got = await Promise.all([
      [true, `${who} ?p p:P166 ?s . ?s ps:P166 ?a . OPTIONAL { ?s pq:P1686 ?w . ${ids} }`],
      [false, `${who} ?p p:P1411 ?s . ?s ps:P1411 ?a . OPTIONAL { ?s pq:P1686 ?w . ${ids} }`],
      [true, `${who} ?s pq:P1346 ?p . ?w p:P166 ?s . ?s ps:P166 ?a . ${ids} FILTER(BOUND(?m) || BOUND(?t))`],   // sólo títulos: también se apunta en quien lo compartió
      ...[[true, 'P166'], [false, 'P1411']].map(([won, pr]) => [won, `${who} ?w wdt:P57 ?p . ?w wdt:P4947 ?m . ?w p:${pr} ?s . ?s ps:${pr} ?a .`, true])
    ].map(async ([won, q, film]) => (await this.askAgain(`SELECT ?a ?d ?w ?m ?t { hint:Query hint:optimizer "None" . ${q} OPTIONAL { ?s pq:P585 ?d } }`)).map(r => ({ a: r.a, y: +(/^(\d{4})/.exec(r.d || '')?.[1]) || null, q: /^Q\d+$/.test(r.w || '') ? r.w : null, m: +r.m || null, s: +r.t || null, won, film }))));
    const rows = got.flat(), labels = {};
    await this.names(labels, rows.map(r => r.a));
    const shown = rows.filter(r => labels[r.a] && (!r.film || forFilm(labels[r.a])) && familyOf(r.a, { en: text(labels[r.a], 'en'), es: text(labels[r.a], 'es') }));
    await this.names(labels, shown.map(r => r.q));
    const d = groupPerson(shown, labels);
    // en Wikidata muchos títulos están en inglés o como en América: se ponen los de TMDB
    const works = new Map();
    for (const { w } of d.flatMap(f => [...f.won, ...f.nom])) if (w?.m || w?.s) { const k = w.m ? 'movie:' + w.m : 'series:' + w.s; if (!works.has(k)) works.set(k, []); works.get(k).push(w); }
    const queue = this.title ? [...works] : [];
    await Promise.all(Array.from({ length: 6 }, async () => {
      while (queue.length) {
        const [k, l] = queue.pop(), [type, n] = k.split(':'), t = await Promise.resolve(this.title(type, +n)).catch(() => null);
        if (t) for (const w of l) w.t = t;
      }
    }));
    this.store.data[`person:${id}`] = { at: Date.now(), d };
    this.store.save();
  }

  /** Pide los de varios títulos del mismo tipo y los guarda (los que no tienen, también, para no volver a pedirlos) */
  async load(type, ids) {
    const prop = type === 'series' ? 'P4983' : 'P4947', rows = [];
    // en cuatro consultas: ganados y nominaciones, apuntados en la película o en la persona («por su trabajo en…»). Juntas tardan demasiado
    for (const [pr, won] of [['P166', true], ['P1411', false]]) for (const person of [false, true]) {
      const q = `SELECT ?t ?a ?d ?p { hint:Query hint:optimizer "None" . VALUES ?t { ${ids.map(i => `"${i}"`).join(' ')} } ?f wdt:${prop} ?t . ${person
        ? `?s pq:P1686 ?f . ?s ps:${pr} ?a . ?p p:${pr} ?s .` : `?f p:${pr} ?s . ?s ps:${pr} ?a . OPTIONAL { ?s pq:P1346 ?p }`} OPTIONAL { ?s pq:P585 ?d } }`;
      for (const r of await this.ask(q)) rows.push({ t: r.t, a: r.a, y: +(/^(\d{4})/.exec(r.d || '')?.[1]) || null, p: r.p || null, won });
    }
    const labels = {};
    const name = list => this.names(labels, list);
    await name(rows.map(r => r.a));
    const shown = rows.filter(r => labels[r.a] && familyOf(r.a, { en: text(labels[r.a], 'en'), es: text(labels[r.a], 'es') }));
    await name(shown.filter(r => r.won).map(r => r.p));
    for (const id of ids) this.store.data[`${type}:${id}`] = { at: Date.now(), d: group(shown.filter(r => r.t === String(id)), labels, type === 'series') };
    this.store.save();
  }

  /** Lo guardado sirve un mes; si es de este año o del pasado, tres días: aún le pueden dar premios */
  fresh(key, year) {
    const c = this.store.data[key];
    return !!c && Date.now() - c.at < (year && year < new Date().getFullYear() - 1 ? 30 : 3) * DAY;
  }

  /** Los de un título: [] si no tiene, null si no se han podido pedir */
  async get(type, id, year = null) {
    const key = `${type}:${id}`, have = () => this.store.data[key]?.d ?? null;
    if (this.fresh(key, year)) return have();
    if (Date.now() - this.failed < 10 * 60e3) return have();
    if (!this.busy.has(key)) this.busy.set(key, (type === 'person' ? this.loadPerson(id) : this.load(type, [id])).catch(e => { this.failed = Date.now(); console.error('Premios:', e.message); }).finally(() => this.busy.delete(key)));
    if (have()) return have();   // lo de antes, mientras se renueva
    await this.busy.get(key);
    return have();
  }

  /** Los que falten o estén pasados de una lista [{ type, id, year }], por tandas. false si se ha quedado a medias */
  async warm(list) {
    if (this.warming) return;
    this.warming = true;
    try {
      for (const type of ['movie', 'series']) {
        const ids = [...new Set(list.filter(x => x.type === type && !this.fresh(`${type}:${x.id}`, x.year)).map(x => x.id))];
        for (let i = 0; i < ids.length; i += CHUNK) { await this.loadSplit(type, ids.slice(i, i + CHUNK)); await this.wait(); }
      }
      return true;
    } catch (e) { console.error('Premios:', e.message); return false; }
    finally { this.warming = false; }
  }

  wait(n = 1) { return new Promise(r => setTimeout(r, this.pause * n)); }

  /** A veces Wikidata tarda demasiado con una tanda: se parte en dos, y si ni con pocos títulos contesta, se deja para luego */
  async loadSplit(type, ids) {
    try { await this.load(type, ids); }
    catch (e) {
      if (ids.length <= 25) throw e;
      await this.wait(5);
      const half = Math.ceil(ids.length / 2);
      await this.loadSplit(type, ids.slice(0, half));
      await this.loadSplit(type, ids.slice(half));
    }
  }
}

module.exports = { Awards, familyOf, categoryName, group, groupPerson };
