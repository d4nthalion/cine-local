// «Descubrir» en la página de un año: películas o series de ese año que valen la pena, para recomendar las que no tienes.
// Salen de TMDB: las mejor valoradas (con un mínimo de votos, para que no se cuele lo que casi nadie ha visto) y las más
// populares. De cada una se piden director, creadores, reparto, géneros y saga, para que la app la compare con tus
// gustos (el mismo perfil que «Recomendado para ti»). Cada año se guarda unos días en memoria.

const IMG = 'https://image.tmdb.org/t/p/';
const DAY = 86400e3;
const MIN_VOTES = { movie: 250, tv: 120 };
const NOISE_GENRES = '10763,10764,10766,10767';   // series: noticias, reality, culebrones, entrevistas

class Discover {
  constructor(tmdb) {
    this.tmdb = tmdb;
    this.years = new Map();     // «tipo:año:idioma» → { at, data } o { at, promise }
    this.details = new Map();   // «tipo:id:idioma» → { at, data }
  }

  async year(kind, year, lang) {
    const type = kind === 'series' ? 'tv' : 'movie';
    year = +year;
    if (!(year >= 1900 && year <= new Date().getFullYear() + 1)) throw Object.assign(new Error('Año no válido'), { status: 400 });
    const key = `${type}:${year}:${lang}`;
    const c = this.years.get(key);
    const ttl = year < new Date().getFullYear() ? 7 * DAY : DAY;
    if (c && Date.now() - c.at < ttl) return c.data ?? c.promise;
    const api = this.tmdb(lang);
    const promise = this.load(api, type, year)
      .then(data => { this.years.set(key, { at: Date.now(), data }); return data; })
      .catch(e => { this.years.delete(key); throw e; });
    this.years.set(key, { at: Date.now(), promise });
    if (this.years.size > 150) this.years.delete(this.years.keys().next().value);
    return promise;
  }

  async load(api, type, year) {
    const base = type === 'movie'
      ? { include_adult: false, primary_release_year: year, language: api.language }
      : { first_air_date_year: year, without_genres: NOISE_GENRES, language: api.language };
    const [best, popular] = await Promise.all([
      this.discover(api, type, { ...base, sort_by: 'vote_average.desc', 'vote_count.gte': MIN_VOTES[type] }, 3),
      this.discover(api, type, { ...base, sort_by: 'popularity.desc', 'vote_count.gte': Math.round(MIN_VOTES[type] / 5) }, 2)
    ]);
    const ids = [...new Set([...best, ...popular].filter(r => r.poster_path).map(r => r.id))];
    const details = await pool(ids, 6, id => this.detail(api, type, id).catch(() => null));
    const items = details.filter(Boolean).map(d => {
      const crew = d.credits?.crew || [];
      return {
        id: d.id,
        type: type === 'movie' ? 'movie' : 'series',
        title: d.title || d.name,
        original: d.original_title || d.original_name,
        year,
        poster: d.poster_path ? IMG + 'w342' + d.poster_path : null,
        rating: Math.round((d.vote_average || 0) * 10) / 10,
        votes: d.vote_count || 0,
        popularity: d.popularity || 0,
        genres: (d.genres || []).map(g => g.name),
        directors: crew.filter(c => c.job === 'Director').map(c => c.name),
        creators: (d.created_by || []).map(c => c.name),
        cast: (d.credits?.cast || []).slice(0, 6).map(c => c.name),
        collection: d.belongs_to_collection?.id || null,
        overview: (d.overview || '').slice(0, 300)
      };
    });
    return { year, items };
  }

  async discover(api, type, params, pages) {
    const out = [];
    for (let page = 1; page <= pages; page++) {
      const r = await api.get(`/discover/${type}`, { ...params, page });
      out.push(...(r.results || []));
      if (page >= (r.total_pages || 1)) break;
    }
    return out;
  }

  async detail(api, type, id) {
    const key = `${type}:${id}:${api.language}`;
    const c = this.details.get(key);
    if (c && Date.now() - c.at < 7 * DAY) return c.data;
    const data = await api.get(`/${type}/${id}`, { language: api.language, append_to_response: 'credits' });
    // sólo lo que se usa (las fichas con todo el reparto ocupan mucho)
    const slim = { ...data, credits: { cast: (data.credits?.cast || []).slice(0, 6), crew: (data.credits?.crew || []).filter(c => c.job === 'Director') } };
    if (this.details.size > 4000) this.details.delete(this.details.keys().next().value);
    this.details.set(key, { at: Date.now(), data: slim });
    return slim;
  }
}

async function pool(list, n, fn) {
  const out = new Array(list.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => {
    while (i < list.length) { const k = i++; out[k] = await fn(list[k]); }
  }));
  return out;
}

module.exports = { Discover };
