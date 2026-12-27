// Listas de cada usuario: la Watchlist (siempre la primera; no se puede renombrar ni borrar; sustituye a la antigua
// «Mi lista», state.favorites, que se pasa a ella la primera vez) y las propias.
// Lo usan CineLocal Server (data/users/<usuario>.json) y la biblioteca local de la app de escritorio.
//
// Cada entrada describe la película o serie, no el archivo: { key, tmdb, type, title, year, poster } y, si se ha
// escrito, note: un texto breve de por qué está en la lista (lo ve también con quien se comparte).
// Así una lista puede tener títulos que aún no están en la biblioteca (aparecen como disponibles al conseguirlos),
// sobrevive a mover o renombrar archivos y vale igual en el PC, el servidor y el móvil.
// Sin ficha de TMDB se guarda el id de la biblioteca: { key: 'id:<id>', id, type, title, year }.
const crypto = require('crypto');

const MAX_LISTS = 50;
const MAX_ITEMS = 5000;
const MAX_NAME = 60;
const MAX_DESC = 600;
const MAX_NOTE = 300;

const WATCHLIST = 'watchlist';
const cleanName = n => String(n || '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
/** Nombres que no puede tener una lista propia */
const reserved = n => ['watchlist', 'mi lista'].includes(n.toLowerCase());
/** Imagen de TMDB o una subida al servidor (/api/collection-image/…); cualquier otra cosa, ninguna */
const cleanImage = u => typeof u === 'string' && (/^https:\/\/image\.tmdb\.org\//.test(u) || /^\/api\/collection-image\/[a-f0-9]{24}\.(jpg|png|webp)$/.test(u)) ? u.slice(0, 300) : null;

const cleanNote = n => String(n || '').replace(/\r/g, '').trim().slice(0, MAX_NOTE);

/** Sólo los campos conocidos y con valores razonables (lo que llega de la ventana o de otro dispositivo) */
function cleanEntry(e) {
  if (!e || typeof e !== 'object') throw new Error('Falta el título');
  const type = e.type === 'series' ? 'series' : 'movie';
  const tmdb = Number.isInteger(+e.tmdb) && +e.tmdb > 0 ? +e.tmdb : null;
  const id = typeof e.id === 'string' && /^[\w-]{1,64}$/.test(e.id) ? e.id : null;
  if (!tmdb && !id) throw new Error('Falta el título');
  const tmdbImg = u => typeof u === 'string' && /^https:\/\/image\.tmdb\.org\//.test(u) ? u.slice(0, 300) : null;
  const poster = tmdbImg(e.poster), backdrop = tmdbImg(e.backdrop), note = cleanNote(e.note);
  return {
    key: tmdb ? `${type}:${tmdb}` : `id:${id}`,
    ...(tmdb ? { tmdb } : { id }),
    type,
    title: String(e.title || '').slice(0, 200),
    year: Number.isInteger(+e.year) && +e.year > 1800 ? +e.year : null,
    poster,
    // el fondo, para la página de la lista (sólo si se sabe: lo de TMDB al añadirlo desde el editor)
    ...(backdrop && { backdrop }),
    ...(note && { note })
  };
}

/**
 * Aplica una operación y devuelve las listas nuevas (no modifica las de entrada).
 * op: create (name, entry opcional) · rename (id, name) · delete (id) · toggle (id, entry) ·
 * update (id, name, description, ranked, poster, backdrop, items): la lista entera, desde su editor (como las colecciones)
 */
function applyListOp(lists = [], { op, id, name, entry, ...q } = {}) {
  const out = lists.map(l => ({ ...l, items: [...l.items] }));
  const find = () => {
    const l = out.find(x => x.id === id);
    if (!l) throw new Error('Esa lista ya no existe');
    return l;
  };
  const sameName = (n, except) => out.some(x => x !== except && x.name.toLowerCase() === n.toLowerCase());
  if (op === 'create') {
    const n = cleanName(name);
    if (!n) throw new Error('Escribe un nombre para la lista');
    if (out.length >= MAX_LISTS) throw new Error(`Como mucho ${MAX_LISTS} listas`);
    if (sameName(n) || reserved(n)) throw new Error(`Ya tienes una lista llamada «${n}»`);
    out.push({ id: 'l' + crypto.randomBytes(5).toString('hex'), name: n, items: entry ? [cleanEntry(entry)] : [], created: Date.now() });
  } else if (op === 'rename') {
    const l = find(), n = cleanName(name);
    if (l.id === WATCHLIST) throw new Error('La Watchlist no se puede renombrar');
    if (!n) throw new Error('Escribe un nombre para la lista');
    if (sameName(n, l) || reserved(n)) throw new Error(`Ya tienes una lista llamada «${n}»`);
    l.name = n;
  } else if (op === 'delete') {
    if (find().id === WATCHLIST) throw new Error('La Watchlist no se puede borrar');
    return out.filter(l => l.id !== id);
  } else if (op === 'toggle') {
    const l = find(), e = cleanEntry(entry);
    const i = l.items.findIndex(x => x.key === e.key);
    if (i >= 0) l.items.splice(i, 1);
    else if (l.items.length < MAX_ITEMS) l.items.unshift(e);   // lo último añadido, primero (como Mi lista)
  } else if (op === 'update') {
    const l = find();
    if (l.id !== WATCHLIST) {
      const n = cleanName(name);
      if (!n) throw new Error('Escribe un nombre para la lista');
      if (sameName(n, l) || reserved(n)) throw new Error(`Ya tienes una lista llamada «${n}»`);
      l.name = n;
    }
    const desc = String(q.description || '').replace(/\r/g, '').trim().slice(0, MAX_DESC);
    if (desc) l.description = desc; else delete l.description;
    if (q.ranked) l.ranked = true; else delete l.ranked;
    // undefined: se queda la que tenga (la subida va aparte, después); null o '': automática
    for (const k of ['poster', 'backdrop']) {
      if (q[k] === undefined) continue;
      const v = cleanImage(q[k]);
      if (v) l[k] = v; else delete l[k];
    }
    if (Array.isArray(q.items)) l.items = cleanItems(q.items, l.items);
  } else {
    throw new Error('Operación de listas no válida');
  }
  return out;
}

/**
 * Los títulos de una lista, en su orden, sin repetidos ni los que no valen. Un título que llega sin note (una app de
 * antes de las notas) se queda con la que tenía en [before]; con note vacía, se le quita.
 */
function cleanItems(items, before = []) {
  const out = [], keys = new Set(), notes = new Map(before.filter(e => e.note).map(e => [e.key, e.note]));
  for (const e of items.slice(0, MAX_ITEMS)) {
    try {
      const c = cleanEntry(e);
      if (keys.has(c.key)) continue;
      keys.add(c.key);
      if (e.note === undefined && notes.has(c.key)) c.note = notes.get(c.key);
      out.push(c);
    } catch {}
  }
  return out;
}

/**
 * Las listas con la Watchlist delante (la crea si aún no existe, con [entries]: lo que había en «Mi lista»).
 * Devuelve las mismas listas si ya la tenían.
 */
function withWatchlist(lists = [], entries = []) {
  if (lists.some(l => l.id === WATCHLIST)) return lists;
  const items = [];
  for (const e of entries) {
    try { const c = cleanEntry(e); if (!items.some(x => x.key === c.key)) items.push(c); } catch {}
  }
  return [{ id: WATCHLIST, name: 'Watchlist', items, created: Date.now() }, ...lists];
}

module.exports = { applyListOp, cleanEntry, cleanItems, withWatchlist, WATCHLIST };
