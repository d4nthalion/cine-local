// Notas de cada usuario a películas y series (u.data.ratings en server/library.js). Tres maneras de puntuar, y todas
// se guardan también en una nota de 0 a 100 (v) para poder enseñarlas en la escala que prefiera cada uno:
//   stars:  de ½ a 5 estrellas (como Letterboxd)            → v = estrellas × 20
//   score:  de 0 a 100                                       → v = la nota
//   detail: nota personal de 0 a 10 (el 50 %) y la media de los aspectos valorados de 0 a 10 (el otro 50 %); sin
//           ningún aspecto, sólo la personal                 → v = 5 × personal + 5 × media
// { [clave]: { mode, v, stars?, score?, personal?, aspects?: { direccion: 8, … }, at } }; clave: 'movie:603', 'series:1399'
// o 'id:<título>' (sin ficha de TMDB). La escala que usa por defecto: u.data.ratingScale.

const ASPECTS = [
  ['direccion', 'Dirección'], ['guion', 'Guion'], ['interpretaciones', 'Interpretaciones'], ['fotografia', 'Fotografía'],
  ['montaje', 'Montaje'], ['musica', 'Música'], ['arte', 'Dirección artística y vestuario'], ['sonido', 'Sonido'], ['efectos', 'Efectos visuales']
];
const ASPECT_KEYS = new Set(ASPECTS.map(a => a[0]));
const SCALES = ['stars', 'score', 'detail'];
const KEY = /^(movie|series):\d{1,9}$|^id:[\w-]{1,40}$/;

const half = n => Math.round(n * 2) / 2;
const isNum = n => typeof n === 'number' && Number.isFinite(n);

/** Una nota tal como llega de la app, comprobada y con su v; null si no vale */
function cleanRating(r) {
  if (!r || typeof r !== 'object' || !SCALES.includes(r.mode)) throw new Error('Nota no válida');
  if (r.mode === 'stars') {
    const s = half(+r.stars);
    if (!(s >= 0.5 && s <= 5)) throw new Error('Las estrellas van de ½ a 5');
    return { mode: 'stars', stars: s, v: Math.round(s * 20) };
  }
  if (r.mode === 'score') {
    const s = Math.round(+r.score);
    if (!(s >= 0 && s <= 100)) throw new Error('La nota va de 0 a 100');
    return { mode: 'score', score: s, v: s };
  }
  const p = half(+r.personal);
  if (!(p >= 0 && p <= 10)) throw new Error('La nota personal va de 0 a 10');
  const aspects = {};
  for (const [k, n] of Object.entries(r.aspects || {})) {
    if (!ASPECT_KEYS.has(k) || n == null || n === '') continue;
    const x = half(+n);
    if (!(x >= 0 && x <= 10)) throw new Error('Cada aspecto va de 0 a 10');
    aspects[k] = x;
  }
  const vals = Object.values(aspects);
  const mean = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  const v = Math.round(mean == null ? p * 10 : 5 * p + 5 * mean);
  return { mode: 'detail', personal: p, aspects, ...(mean != null && { mean: Math.round(mean * 10) / 10 }), v };
}

const IMG = /^https:\/\/image\.tmdb\.org\/t\/p\/[a-z0-9]+\/[\w.-]+$/;
/** Lo que se guarda del título con la nota, para enseñarla sin buscarlo (el perfil, el ranking) */
function cleanInfo(t) {
  if (!t || typeof t !== 'object') return null;
  const title = String(t.title || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 200);
  if (!title) return null;
  return { title, year: Number.isInteger(+t.year) && +t.year > 1800 ? +t.year : null, poster: typeof t.poster === 'string' && IMG.test(t.poster) ? t.poster : null };
}

/** Poner (r) o quitar (null) la nota de un título; devuelve todas las del usuario. info: título, año y carátula */
function setRating(ratings, key, r, now = Date.now(), info = null) {
  if (typeof key !== 'string' || !KEY.test(key)) throw new Error('Título no válido');
  const out = { ...(ratings || {}) };
  if (r == null) delete out[key];
  else { const t = cleanInfo(info) || out[key]?.t || null; out[key] = { ...cleanRating(r), at: now, ...(t && { t }) }; }
  return out;
}

module.exports = { ASPECTS, SCALES, cleanRating, setRating, isNum };
