// De qué país es cada película, para el mapa del perfil: el país de origen de TMDB (o los de sus productoras, si no lo
// dice). data/countries.json: { <id de TMDB>: 'ES,MX' } y, si TMDB no lo sabe, cuándo se preguntó.
const DAY = 864e5;
const RETRY = 30 * DAY;
const PARALLEL = 4;
/** Países que ya no existen, tal como los guarda TMDB → dónde se pintan */
const OLD = { SU: 'RU', XC: 'CZ', CS: 'CZ', XG: 'DE', DD: 'DE', YU: 'RS', BU: 'MM', ZR: 'CD', UK: 'GB' };

const ANGLO = ['US', 'GB'];

/** Los códigos de una ficha de TMDB, sin repetir */
function codesOf(d) {
  const made = (d?.production_countries || []).map(c => c.iso_3166_1);
  let l = d?.origin_country?.length ? d.origin_country : made;
  // «Roma» (en español, y rodada en México) sale como sólo de EE. UU.: se le suman los demás países que la hicieron
  if (d?.original_language && d.original_language !== 'en' && l.every(c => ANGLO.includes(c))) l = [...l, ...made.filter(c => !ANGLO.includes(c))];
  return [...new Set(l.filter(c => /^[A-Z]{2}$/.test(c)).map(c => OLD[c] || c))];
}

class Countries {
  /** st: el almacén de countries.json; api: () => cliente de TMDB */
  constructor(st, api) { this.store = st; this.api = api; this.queue = new Set(); this.failed = 0; }

  /** ['ES', 'MX']; [] si TMDB no lo sabe; null si aún no se ha preguntado */
  of(id) {
    const v = this.store.data[id];
    return typeof v === 'string' ? v.split(',') : v ? [] : null;
  }

  missing(ids) {
    return [...new Set(ids)].filter(id => { const v = this.store.data[id]; return typeof v !== 'string' && !(v && Date.now() - v < RETRY); });
  }

  /** Pide los que falten, de pocos en pocos. false si se ha quedado a medias (sin conexión o sin clave) */
  async warm(ids) {
    for (const id of this.missing(ids)) this.queue.add(id);
    if (this.busy) return this.busy;
    if (!this.queue.size) return true;
    const api = this.api();
    if (!api.enabled || Date.now() - this.failed < 5 * 60e3) { this.queue.clear(); return false; }
    let ok = true;
    const worker = async () => {
      while (ok && this.queue.size) {
        const id = this.queue.values().next().value;
        this.queue.delete(id);
        try { this.store.data[id] = codesOf(await api.get('/movie/' + id)).join(',') || Date.now(); }
        catch (e) {
          if (e.message === 'TMDB 404') this.store.data[id] = Date.now();
          else { ok = false; this.failed = Date.now(); console.error('Países:', e.message); }
        }
        this.store.save();
      }
    };
    this.busy = Promise.all(Array.from({ length: PARALLEL }, worker)).then(() => { this.busy = null; if (!ok) this.queue.clear(); return ok; });
    return this.busy;
  }
}

module.exports = { Countries, codesOf };
