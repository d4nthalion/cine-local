// Metadatos desde TMDB (The Movie Database). Requiere API key gratuita (v3) o token de lectura (v4).
const API = 'https://api.themoviedb.org/3';
const IMG = 'https://image.tmdb.org/t/p/';

class TMDB {
  /** region: país para plataformas y calificaciones por edad; por defecto, el del idioma */
  constructor(key, language = 'es-ES', fetchImpl = globalThis.fetch, region = null) {
    this.fetch = fetchImpl;
    this.key = (key || '').trim();
    this.language = language;
    this.region = (region || language.split('-')[1] || 'ES').toUpperCase();
  }

  get enabled() { return !!this.key; }

  async get(endpoint, params = {}, attempt = 0) {
    const url = new URL(API + endpoint);
    const headers = { accept: 'application/json' };
    if (this.key.startsWith('eyJ')) headers.Authorization = 'Bearer ' + this.key;
    else url.searchParams.set('api_key', this.key);
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
    let res;
    try { res = await this.fetch(url.toString(), { headers }); }
    catch { throw new Error('No se pudo conectar con TMDB. Comprueba tu conexión a Internet.'); }
    if (res.status === 429 && attempt < 4) {
      await new Promise(r => setTimeout(r, 1000 * (attempt + 1)));
      return this.get(endpoint, params, attempt + 1);
    }
    if (res.status === 401) throw new Error('API key de TMDB no válida');
    if (!res.ok) throw new Error(`TMDB ${res.status}`);
    return res.json();
  }

  async test() {
    await this.get('/configuration');
    return true;
  }

  /**
   * Las carátulas de una película o serie en el idioma de las fichas, en español, sin texto y en inglés (en ese
   * orden; dentro de cada grupo, las más votadas)
   */
  async posters(type, id) {
    const langs = [...new Set([this.language.split('-')[0], 'es', 'null', 'en'])];
    const d = await this.get(`/${type === 'movie' ? 'movie' : 'tv'}/${id}/images`, { include_image_language: langs.join(',') });
    const rank = l => langs.indexOf(l ?? 'null');
    return (d.posters || [])
      .sort((a, b) => rank(a.iso_639_1) - rank(b.iso_639_1) || (b.vote_average || 0) - (a.vote_average || 0) || (b.vote_count || 0) - (a.vote_count || 0))
      .slice(0, 150)
      .map(p => ({ url: img(p.file_path, 'w500'), thumb: img(p.file_path, 'w185'), lang: p.iso_639_1 || null }));
  }

  async search(type, query, year, language = this.language) {
    const ep = type === 'movie' ? '/search/movie' : '/search/tv';
    const yearKey = type === 'movie' ? 'year' : 'first_air_date_year';
    const base = { query, language, include_adult: 'false' };
    let r = await this.get(ep, year ? { ...base, [yearKey]: year } : base);
    if (!r.results?.length && year) r = await this.get(ep, base);
    return (r.results || []).map(x => ({
      id: x.id,
      title: x.title || x.name,
      originalTitle: x.original_title || x.original_name,
      year: (x.release_date || x.first_air_date || '').slice(0, 4) || null,
      votes: x.vote_count || 0,
      poster: img(x.poster_path, 'w342'),
      backdrop: img(x.backdrop_path, 'w1280'),
      overview: x.overview
    }));
  }

  /**
   * Para emparejar: la búsqueda en el idioma de las fichas y en español o inglés (el otro), con los títulos de los
   * dos en `titles`: los archivos suelen llamarse en español aunque las fichas estén en inglés (y al revés)
   */
  async searchMatch(type, query, year) {
    const other = /^es/.test(this.language) ? 'en-US' : 'es-ES';
    const [main, alt] = await Promise.all([this.search(type, query, year), this.search(type, query, year, other).catch(() => [])]);
    const byId = new Map(main.map(r => [r.id, { ...r, titles: [r.title] }]));
    for (const r of alt) {
      if (byId.has(r.id)) byId.get(r.id).titles.push(r.title);
      else byId.set(r.id, { ...r, titles: [r.title] });
    }
    return [...byId.values()];
  }

  /**
   * Busca la mejor coincidencia para un nombre de archivo/carpeta.
   * Entiende "Director - Título" (y "Título - Subtítulo"), comprueba el director
   * contra TMDB tolerando faltas de ortografía ("Scorssese", "Robbert Eggers"...).
   * Devuelve el id de TMDB o null.
   */
  async findBest(type, rawTitle, year) {
    let title = cleanQuery(rawTitle);
    // "1955 - El rey de los monstruos": el año delante, no un director
    const ym = title.match(/^((?:19|20)\d\d)\s+[-–—]\s+(.+)$/);
    if (ym) { title = ym[2]; year = year || +ym[1]; }
    const parts = title.split(/\s+[-–—]\s+/).map(s => s.trim()).filter(Boolean);
    const attempts = [];
    if (parts.length >= 2) {
      const left = parts[0], right = parts.slice(1).join(' ');
      attempts.push({ q: right, hint: left }, { q: title, hint: null }, { q: left, hint: right });
    } else {
      attempts.push({ q: title, hint: null });
    }
    // variantes: "The VVitch" -> "The Witch"; números romanos al final ("The Godfather II" -> "Part II")
    for (const a of [...attempts]) {
      if (/VV/.test(a.q)) attempts.push({ ...a, q: a.q.replace(/VV/g, 'W') });
      const rm = a.q.match(/^(.*\S)\s+(II|III|IV|V|VI)$/);
      if (rm) attempts.push({ ...a, q: `${rm[1]} Part ${rm[2]}` }, { ...a, q: `${rm[1]} ${romanToInt(rm[2])}` });
    }
    // "Godzilla 2000, el dinosaurio mutante" -> "Godzilla 2000" si con todo no hay nada
    for (const a of [...attempts]) {
      const head = a.q.split(',')[0].trim();
      if (head !== a.q && head.length > 2) attempts.push({ ...a, q: head });
    }
    // "El Cementerio Viviente" -> "Cementerio Viviente" (TMDB a veces no lo encuentra con el artículo)
    for (const a of [...attempts]) {
      const art = a.q.match(/^(?:el|la|los|las|the|un|una|a|an)\s+(.{3,})$/i);
      if (art) attempts.push({ ...a, q: art[1] });
    }

    let fallback = null;
    for (const a of attempts) {
      let results;
      try { results = await this.searchMatch(type, a.q, year); } catch (e) { if (/no válida|conectar/.test(e.message)) throw e; continue; }
      if (!results.length) continue;
      const ranked = rankResults(results, a.q, year);
      if (!fallback) fallback = ranked[0].id;
      // la mejor está a más de un año del archivo: se prueban las otras variantes y, si ninguna cuadra, la primera
      // (con el título exacto sí vale: es el año del archivo el que está mal)
      if (!a.hint && year && !(ranked[0].year && Math.abs(+ranked[0].year - year) <= 1) && titleScore(ranked[0], norm(a.q)) < 10) continue;
      if (a.hint && type === 'movie') {
        // ¿el texto que sobra es el director? Mirar los 5 primeros resultados
        for (const r of ranked.slice(0, 5)) {
          const directors = await this.directorsOf(r.id).catch(() => []);
          if (directors.some(d => personMatches(a.hint, d))) return r.id;
        }
      } else if (a.hint && type === 'series') {
        continue; // en series no comprobamos creador; seguimos probando el resto
      } else {
        return ranked[0].id;
      }
    }
    return fallback;
  }

  async directorsOf(movieId) {
    const c = await this.get(`/movie/${movieId}/credits`);
    return (c.crew || []).filter(p => p.job === 'Director').map(p => p.name);
  }

  pickLogo(images) {
    const logos = images?.logos || [];
    const lang = this.language.split('-')[0];
    // el del país primero: en español TMDB suele tener el de España y el de México (MobLand: «Tierra de mafiosos» y «Tierra de mafia»)
    const pick = logos.find(l => l.iso_639_1 === lang && l.iso_3166_1 === this.region) || logos.find(l => l.iso_639_1 === lang)
      || logos.find(l => l.iso_639_1 === 'en') || logos[0];
    return pick ? img(pick.file_path, 'w500') : null;
  }

  async movie(id) {
    const lang = this.language.split('-')[0];
    const d = await this.get(`/movie/${id}`, {
      language: this.language,
      append_to_response: 'credits,images,release_dates,videos,recommendations',
      include_image_language: `${lang},en,null`
    });
    let overview = d.overview;
    if (!overview) overview = (await this.get(`/movie/${id}`, { language: 'en-US' }).catch(() => ({}))).overview;
    const rel = d.release_dates?.results || [];
    const cert = (rel.find(r => r.iso_3166_1 === this.region) || rel.find(r => r.iso_3166_1 === 'US'))
      ?.release_dates?.map(x => x.certification).find(Boolean) || null;
    return {
      tmdbId: d.id,
      imdbId: d.imdb_id || d.external_ids?.imdb_id || null,
      title: d.title,
      originalTitle: d.original_title,
      tagline: d.tagline,
      overview,
      year: d.release_date ? +d.release_date.slice(0, 4) : null,
      releaseDate: d.release_date,
      runtime: d.runtime,
      rating: d.vote_average ? Math.round(d.vote_average * 10) / 10 : null,
      genres: (d.genres || []).map(g => g.name),
      poster: img(d.poster_path, 'w500'),
      backdrop: img(d.backdrop_path, 'original') || img(d.images?.backdrops?.[0]?.file_path, 'original'),
      logo: this.pickLogo(d.images),
      certification: cert,
      director: (d.credits?.crew || []).filter(c => c.job === 'Director').map(c => c.name).join(', '),
      directors: (d.credits?.crew || []).filter(c => c.job === 'Director').map(c => ({ id: c.id, name: c.name, photo: img(c.profile_path, 'w342') })),
      writers: writersOf(d.credits),
      cast: castOf(d.credits),
      trailer: trailerOf(d.videos),
      collection: d.belongs_to_collection ? { id: d.belongs_to_collection.id, name: d.belongs_to_collection.name, poster: img(d.belongs_to_collection.poster_path, 'w342'), backdrop: img(d.belongs_to_collection.backdrop_path, 'w1280') } : null,
      recs: recsOf(d.recommendations)
    };
  }

  /** Ficha de una persona (biografía, foto, fechas) */
  async person(id) {
    const d = await this.get(`/person/${id}`, { language: this.language, append_to_response: 'movie_credits,tv_credits' });
    let bio = d.biography;
    if (!bio) bio = (await this.get(`/person/${id}`, { language: 'en-US' }).catch(() => ({}))).biography;
    const films = directedFilms(d.movie_credits);
    // la lista de TMDB no trae la duración, y hace falta para separar los cortos: se pide la de cada una (6 a la vez)
    let next = 0;
    const worker = async () => {
      while (next < films.length) {
        const f = films[next++];
        f.runtime = (await this.get(`/movie/${f.id}`, { language: this.language }).catch(() => null))?.runtime || null;
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    return {
      id: d.id, name: d.name, bio: bio || '', photo: img(d.profile_path, 'h632'),
      birthday: d.birthday, deathday: d.deathday, place: d.place_of_birth, department: d.known_for_department || null, gender: d.gender || 0,
      films, written: writtenFilms(d.movie_credits), acted: actedFilms(d.movie_credits), shows: [...new Set((d.tv_credits?.cast || []).map(c => c.id))]
    };
  }

  /** Sólo su foto (la misma que da person) */
  async personPhoto(id) { return img((await this.get(`/person/${id}`, { language: this.language })).profile_path, 'h632'); }

  /** El id de TMDB de una persona por su nombre (repartos guardados antes de que llevaran el id) */
  /** dept: el oficio que se busca ('Acting' o 'Directing'): con nombres repetidos, manda sobre la popularidad */
  async findPerson(name, dept = 'Acting') {
    const r = (await this.get('/search/person', { query: name, language: this.language })).results || [];
    const same = r.filter(x => norm(x.name) === norm(name));
    return ((same.length ? same : r).sort((a, b) => (b.known_for_department === dept) - (a.known_for_department === dept) || b.popularity - a.popularity)[0])?.id || null;
  }

  async tv(id, seasons = []) {
    const lang = this.language.split('-')[0];
    const d = await this.get(`/tv/${id}`, {
      language: this.language,
      append_to_response: 'credits,images,content_ratings,videos,recommendations',
      include_image_language: `${lang},en,null`
    });
    let overview = d.overview;
    if (!overview) overview = (await this.get(`/tv/${id}`, { language: 'en-US' }).catch(() => ({}))).overview;
    const cr = d.content_ratings?.results || [];
    const cert = (cr.find(r => r.iso_3166_1 === this.region) || cr.find(r => r.iso_3166_1 === 'US'))?.rating || null;

    const episode = e => ({
      name: e.name,
      overview: e.overview,
      still: img(e.still_path, 'w500'),
      runtime: e.runtime,
      airDate: e.air_date,
      rating: e.vote_average ? Math.round(e.vote_average * 10) / 10 : null
    });
    // en disco hay temporadas que TMDB no tiene (p. ej. el anime, que TMDB suele poner entero en una «temporada 1»):
    // se usa un orden alternativo de TMDB por temporadas que sí las tenga todas
    const tmdbSeasons = new Set((d.seasons || []).map(s => s.season_number));
    const group = seasons.some(n => !tmdbSeasons.has(n)) ? await this.seasonGroup(id, seasons).catch(() => null) : null;
    const seasonData = {};
    if (group) {
      for (const g of group.groups) {
        if (!seasons.includes(g.order)) continue;
        const eps = [...g.episodes].sort((a, b) => a.order - b.order);
        // los nombres de los órdenes alternativos no se traducen («Season 2»)
        const name = this.language.startsWith('es') ? (g.order ? `Temporada ${g.order}` : 'Especiales') : g.name;
        seasonData[g.order] = { name, overview: '', poster: null, episodes: Object.fromEntries(eps.map((e, i) => [i + 1, episode(e)])) };
      }
    }
    for (const n of seasons) {
      if (seasonData[n]) continue;
      try {
        const s = await this.get(`/tv/${id}/season/${n}`, { language: this.language });
        seasonData[n] = {
          name: s.name,
          overview: s.overview,
          poster: img(s.poster_path, 'w342'),
          episodes: Object.fromEntries((s.episodes || []).map(e => [e.episode_number, episode(e)]))
        };
      } catch { /* temporada inexistente en TMDB */ }
    }
    // la temporada que viene, si no está en disco: la del próximo episodio o la siguiente con fecha. Con un orden
    // alternativo no: la numeración no es la de los archivos
    let coming = null;
    const from = new Date(Date.now() - 864e5).toISOString().slice(0, 10);   // desde ayer, por la zona horaria
    const last = Math.max(0, ...seasons);
    const next = group ? null : d.next_episode_to_air?.season_number
      || (d.seasons || []).filter(s => s.season_number > last && s.air_date >= from).map(s => s.season_number).sort((a, b) => a - b)[0];
    if (next && !seasonData[next]) {
      const s = await this.get(`/tv/${id}/season/${next}`, { language: this.language }).catch(() => null);
      const info = (d.seasons || []).find(x => x.season_number === next);
      if (s || info) coming = {
        season: next, name: s?.name || info?.name || '', airDate: s?.air_date || info?.air_date || null,
        episodes: Object.fromEntries((s?.episodes || []).filter(e => e.air_date >= from).map(e => [e.episode_number, episode(e)]))
      };
    }

    return {
      tmdbId: d.id,
      title: d.name,
      originalTitle: d.original_name,
      tagline: d.tagline,
      overview,
      year: d.first_air_date ? +d.first_air_date.slice(0, 4) : null,
      endYear: d.status === 'Ended' && d.last_air_date ? +d.last_air_date.slice(0, 4) : null,
      runtime: d.episode_run_time?.[0] || null,
      rating: d.vote_average ? Math.round(d.vote_average * 10) / 10 : null,
      genres: (d.genres || []).map(g => g.name),
      poster: img(d.poster_path, 'w500'),
      backdrop: img(d.backdrop_path, 'original') || img(d.images?.backdrops?.[0]?.file_path, 'original'),
      logo: this.pickLogo(d.images),
      certification: cert,
      creators: (d.created_by || []).map(c => c.name).join(', '),
      networks: (d.networks || []).map(n => n.name),
      numberOfSeasons: d.number_of_seasons,
      cast: castOf(d.credits),
      trailer: trailerOf(d.videos),
      recs: recsOf(d.recommendations),
      status: d.status || '',
      coming,
      seasons: seasonData
    };
  }

  /**
   * Orden alternativo por temporadas de TMDB («episode group») que tenga todas las temporadas de disco: el de nombre
   * «Seasons»/«Temporadas» antes que otros (p. ej. «TV Cours»), y el que más de ellas cubre (con los especiales)
   */
  async seasonGroup(id, seasons) {
    const list = (await this.get(`/tv/${id}/episode_groups`)).results || [];
    const need = seasons.filter(n => n > 0);
    const tried = [];
    for (const x of list.filter(x => x.type === 6 || x.type === 7)) {
      const g = await this.get(`/tv/episode_group/${x.id}`, { language: this.language }).catch(() => null);
      const orders = new Set((g?.groups || []).filter(gr => gr.episodes?.length).map(gr => gr.order));
      if (!g || !need.every(n => orders.has(n))) continue;
      tried.push({ g, named: /season|temporada/i.test(x.name), covers: seasons.filter(n => orders.has(n)).length });
    }
    tried.sort((a, b) => b.named - a.named || b.covers - a.covers);
    return tried[0]?.g || null;
  }
}

/**
 * Guionistas: los del guion («Screenplay», «Writer»); si no hay, los del argumento o la novela de la que sale. Sin
 * repetir a quien sale con dos créditos
 */
function writersOf(credits) {
  const crew = (credits?.crew || []).filter(c => c.department === 'Writing');
  const main = crew.filter(c => /^(screenplay|writer|teleplay)$/i.test(c.job));
  const list = main.length ? main : crew.filter(c => /^(story|original story|novel|author)$/i.test(c.job));
  const seen = new Set();
  return list.filter(c => !seen.has(c.id) && seen.add(c.id)).map(c => ({ id: c.id, name: c.name }));
}

/** Ids de TMDB de lo que TMDB recomienda a partir de este título (para «Porque viste…») */
function recsOf(r) {
  return (r?.results || []).slice(0, 20).map(x => x.id);
}

// ---------- utilidades de coincidencia ----------
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/&/g, ' and ').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

function cleanQuery(t) {
  return String(t)
    .replace(/\((?:imax|remastered|remasterizad[ao]|extended|director'?s cut|version extendida|versión extendida|4k|uhd)\)/ig, ' ')
    .replace(/\s+I$/, '')            // "The Godfather I" -> "The Godfather"
    .replace(/\b(Spider|Ant|Iron|Bat|Super|Aqua|X)(Man|Men|Woman)\b/g, '$1-$2')   // "SpiderMan", "AntMan", "XMen" -> "Spider-Man"…
    .replace(/\s+/g, ' ').trim();
}

function romanToInt(r) { return { II: 2, III: 3, IV: 4, V: 5, VI: 6 }[r] || r; }

function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m || !n) return m || n;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

/** "Scorssese" ~ "Martin Scorsese", "Hitchcock" ~ "Alfred Hitchcock", "Satosi Kon" ~ "Satoshi Kon" */
function personMatches(hint, name) {
  const h = norm(hint).split(' ').filter(w => w.length >= 3);
  const n = norm(name).split(' ').filter(w => w.length >= 2);
  if (!h.length || !n.length) return false;
  const surname = n[n.length - 1];
  return h.some(w => {
    const tol = w.length >= 7 ? 2 : w.length >= 4 ? 1 : 0;
    return lev(w, surname) <= tol || n.some(x => x.length >= 4 && lev(w, x) <= tol && w[0] === x[0]);
  });
}

/** Ordena resultados: título exacto y año cercano primero, manteniendo la popularidad de TMDB como desempate */
/** Cuánto se parece el título de un resultado a la búsqueda (ya normalizada); 0 si nada */
function titleScore(r, q) {
  // el título en el idioma de las fichas, el original y, al emparejar, también el del otro idioma (searchMatch)
  const all = [...new Set([r.title, r.originalTitle, ...(r.titles || [])].filter(Boolean).map(norm))];
  let s = 0;
  if (all.some(t => t === q)) s += 10;
  else if (all.some(t => t.startsWith(q))) s += 4;
  const qt = q.split(' ');
  const has = t2 => { const set = new Set(t2.split(' ')); return qt.every(w => set.has(w)); };
  if (all.some(has)) s += 3;   // contiene todas las palabras ("The Godfather II" -> "...Part II")
  return s;
}

function rankResults(results, query, year) {
  const q = norm(query);
  return results.map((r, i) => {
    let s = -i * 0.5 + titleScore(r, q);
    // el año pesa más que el título exacto: «Terminator 2 (1991)» es la de Cameron y no «Shocking Dark» (1989),
    // que en Italia se llamó «Terminator 2»; «Predator (2018)» es «The Predator» y no la de 1987
    if (year) { const d = r.year ? Math.abs(+r.year - year) : 6; s += d === 0 ? 6 : d === 1 ? 3 : -Math.min(6, d); }
    // y entre parecidos, la conocida (votos de TMDB: de 0 a ~9); si no, «La Niebla (1980)» acaba en
    // «Cuando la niebla levante» y no en «The Fog», que en inglés no se parece al nombre del archivo
    s += 2 * Math.log10((r.votes || 0) + 1);
    return { ...r, _s: s };
  }).sort((a, b) => b._s - a._s);
}

/** Películas dirigidas (sin duplicados), ordenadas por fecha; sin fecha al final */
const directedFilms = credits => crewFilms((credits?.crew || []).filter(c => c.job === 'Director'));

/** Las que escribe sin dirigirlas (guion o argumento; no la novela ni los personajes de los que salen) */
function writtenFilms(credits) {
  const crew = credits?.crew || [], directed = new Set(crew.filter(c => c.job === 'Director').map(c => c.id));
  return crewFilms(crew.filter(c => !directed.has(c.id) && /^(screenplay|(co-)?writer|teleplay|(original )?story|screenstory|adaptation|dialogue|additional writing)$/i.test(c.job)));
}

function crewFilms(crew) {
  const seen = new Set();
  return crew
    .filter(c => !seen.has(c.id) && seen.add(c.id))
    .map(c => ({
      id: c.id, title: c.title, originalTitle: c.original_title,
      date: c.release_date || null, year: c.release_date ? +c.release_date.slice(0, 4) : null,
      poster: img(c.poster_path, 'w342'), rating: c.vote_average ? Math.round(c.vote_average * 10) / 10 : null,
      votes: c.vote_count || 0, popularity: c.popularity || 0, overview: c.overview || ''
    }))
    .sort((a, b) => (a.date ? 0 : 1) - (b.date ? 0 : 1) || String(a.date).localeCompare(String(b.date)));
}

/** Películas en las que sale (sin duplicados, con su personaje), ordenadas por fecha; sin fecha al final */
function actedFilms(credits) {
  const seen = new Set();
  return (credits?.cast || [])
    .filter(c => !seen.has(c.id) && seen.add(c.id))
    .map(c => ({
      id: c.id, title: c.title, originalTitle: c.original_title, character: c.character || '',
      date: c.release_date || null, year: c.release_date ? +c.release_date.slice(0, 4) : null,
      poster: img(c.poster_path, 'w342'), rating: c.vote_average ? Math.round(c.vote_average * 10) / 10 : null,
      votes: c.vote_count || 0, popularity: c.popularity || 0
    }))
    .sort((a, b) => (a.date ? 0 : 1) - (b.date ? 0 : 1) || String(a.date).localeCompare(String(b.date)));
}

function img(p, size) { return p ? IMG + size + p : null; }

function castOf(credits) {
  return (credits?.cast || []).slice(0, 15).map(c => ({
    id: c.id, name: c.name, character: c.character, photo: img(c.profile_path, 'w185')
  }));
}

function trailerOf(videos) {
  const v = (videos?.results || []).find(v => v.site === 'YouTube' && v.type === 'Trailer');
  return v ? `https://www.youtube.com/watch?v=${v.key}` : null;
}

module.exports = { TMDB, personMatches, cleanQuery, rankResults };
