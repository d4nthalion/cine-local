// Escáner de la biblioteca: archivo suelto = película, carpeta = serie.
// Excepción: en la raíz, una carpeta «Películas» / «Movies» contiene películas y una «Series» / «TV» contiene series.
// Una carpeta de la raíz que tenga dentro sus propias «Películas» / «Series» (por ejemplo «Peticiones») se lee igual.
// Cada carpeta de biblioteca puede organizarse «por categorías» (options.layouts[raíz]): ver scanCategories.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { stripEdition, startsWithEdition, norm } = require('../renderer/versions');

const VIDEO_EXT = new Set([
  '.mkv', '.mp4', '.avi', '.m4v', '.mov', '.wmv', '.ts', '.m2ts', '.mts',
  '.webm', '.mpg', '.mpeg', '.flv', '.vob', '.ogv', '.divx', '.3gp'
]);

const SKIP_DIRS = /^(sample|samples|extras?|featurettes?|behind the scenes|deleted scenes|trailers?|\$recycle\.bin|system volume information|\..*|@.*|#recycle|#snapshot)$/i;
// carpetas de categoría (sólo en la raíz de la biblioteca)
const MOVIES_DIR = /^(pel[ií]culas|pelis|movies|films|cine)$/i;
const SERIES_DIR = /^(series|tv|tv shows|shows)$/i;
const SKIP_FILES = /(^|[\s._-])sample([\s._-]|$)/i;

const JUNK = [
  '2160p', '1080p', '1080i', '720p', '576p', '480p', '4k', 'uhd', 'hdr', 'hdr10', 'dv', 'dolby vision',
  'bluray', 'blu-ray', 'bdrip', 'brrip', 'bdremux', 'remux', 'web-dl', 'webdl', 'webrip', 'web', 'hdtv',
  'dvdrip', 'dvdscr', 'dvd', 'hdrip', 'microhd', 'screener', 'hdcam', 'cam', 'ts-screener',
  'x264', 'x265', 'h264', 'h.264', 'h265', 'h.265', 'hevc', 'avc', 'xvid', 'divx', '10bit', '8bit',
  'aac', 'ac3', 'eac3', 'dts', 'dts-hd', 'truehd', 'atmos', 'ddp', 'dd5', 'flac', 'mp3', '5.1', '7.1', '2.0',
  'castellano', 'español', 'espanol', 'spanish', 'latino', 'english', 'ingles', 'inglés', 'vose', 'vos', 'subs',
  'multi', 'dual', 'dual audio', 'multisub', 'subbed', 'dubbed',
  'proper', 'repack', 'extended', 'extendida', 'versión extendida', 'version extendida', 'montaje del director', 'theatrical', 'unrated', 'directors cut', "director's cut", 'remastered', 'imax',
  'internal', 'limited', 'complete', 'completa', 'temporada', 'season', 'amzn', 'nf', 'hmax', 'dsnp', 'atvp'
];
const JUNK_RE = new RegExp(
  '(^|\\s)(' + JUNK.map(j => j.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')(\\s|$)', 'i'
);

function hashId(str) {
  return crypto.createHash('sha1').update(str.toLowerCase()).digest('hex').slice(0, 12);
}

function isVideo(name) {
  return VIDEO_EXT.has(path.extname(name).toLowerCase());
}

/** Convierte "The.Matrix.1999.1080p.BluRay.x264" en { title: "The Matrix", year: 1999 } */
function parseName(raw) {
  let s = raw;
  if (isVideo(s)) s = s.slice(0, -path.extname(s).length);
  s = s.replace(/\[[^\]]*\]/g, ' ')          // [etiquetas]
       .replace(/\{[^}]*\}/g, ' ')
       .replace(/[._]+/g, ' ')
       .replace(/(\p{L})(\d{3,4}p)\b/giu, '$1 $2')   // "Drácula720p"
       .replace(/\s+/g, ' ')
       .trim();

  let year = null;
  // año entre paréntesis tiene prioridad: "Dune (2021)"; delante del título, "(1958) Drácula"
  const maxYear = new Date().getFullYear() + 1;
  let m = s.match(/\((19\d{2}|20\d{2})\)/);
  if (m && +m[1] <= maxYear) {
    year = parseInt(m[1], 10);
    s = m.index === 0 ? s.slice(m[0].length) : s.slice(0, m.index);
  } else {
    // último año que no esté al principio del título ("2001 Una odisea... 1968")
    const re = /(?:^|\s)(19\d{2}|20\d{2})(?=\s|$|-)/g;
    let last = null, r;
    while ((r = re.exec(s))) {
      if (r.index === 0 || +r[1] > maxYear) continue;
      // sólo es un año si detrás no queda más título ("2001 A Space Odyssey" no es del 2001)
      const rest = s.slice(r.index + r[0].length).trim();
      const restClean = rest.replace(/^[-–\s]+/, '');
      if (!restClean || JUNK_RE.test(' ' + restClean.split(' ')[0] + ' ') || /^[\[(]/.test(restClean) || startsWithEdition(restClean)) last = r;
    }
    if (last) {
      year = parseInt(last[1], 10);
      s = s.slice(0, last.index);
    }
  }
  s = s.replace(/\([^)]*\)/g, ' ');
  // cortar en la primera etiqueta basura
  const j = s.match(JUNK_RE);
  if (j && j.index > 0) s = s.slice(0, j.index);
  // quitar marcadores de temporada/episodio en nombres de carpeta
  s = s.replace(/\s(S\d{1,2}(?:E\d{1,3})?(?:\s*-\s*S?\d{1,2})?|\d{1,2}x\d{2,3})(\s.*)?$/i, '');
  s = s.replace(/\s[-–]\s*$/, '').replace(/\s+/g, ' ').trim();
  if (!s) s = raw;
  return { title: s, year };
}

function seasonFromDir(name) {
  const m = name.match(/(?:season|temporada|temp|series|serie|staffel|saison|^s)\s*\.?\s*(\d{1,2})\b/i)
        || name.match(/^(\d{1,2})$/);
  if (m) return parseInt(m[1], 10);
  if (/^(specials?|especiales?)$/i.test(name)) return 0;
  return null;
}

/**
 * ¿El archivo trae varios capítulos? «3x12 3x13», «4x01 - 4x02», «2x10 y 2x11», «4x01-02», «S01E01-E02».
 * «7x21 - 22 Cortometrajes…» no: con espacio tras el guion, el número es del título.
 */
function isMultiEpisode(fileName) {
  const base = String(fileName || '').split(/[\\/]/).pop().replace(/[._]/g, ' ');
  const m = base.match(/(?:^|\D)(\d{1,2})x(\d{2,3})(?:\s*[-y&+]?\s*\1x(\d{2,3})|\s*-(\d{2,3}))(?!\d)/i)
        || base.match(/S(\d{1,2})\s*[-.]?\s*E(\d{1,3})\s*-?\s*E(\d{1,3})(?!\d)/i);
  return !!m && +(m[3] || m[4]) === +m[2] + 1;
}

/** Intenta extraer temporada y episodio de un nombre de archivo */
function parseEpisode(fileName, dirSeason) {
  const base = fileName.slice(0, -path.extname(fileName).length).replace(/[._]/g, ' ');
  let m;
  if ((m = base.match(/S(\d{1,2})\s*[-.]?\s*E(\d{1,3})(?:\s*-?\s*E(\d{1,3}))?/i)))
    return { season: +m[1], episode: +m[2], episodeEnd: m[3] ? +m[3] : null };
  if ((m = base.match(/(?:^|\D)(\d{1,2})x(\d{2,3})(?:\D|$)/i)))
    return { season: +m[1], episode: +m[2] };
  // "Cap.102" / "Capitulo 102" (formato habitual en releases españolas)
  if ((m = base.match(/cap(?:itulo|ítulo)?\s*\.?\s*(\d{1,2})(\d{2})(?!\d)/i)))
    return { season: +m[1], episode: +m[2] };
  if ((m = base.match(/(?:episod(?:e|io)|ep|cap(?:itulo|ítulo)?|e)\s*\.?\s*(\d{1,3})(?!\d)/i)))
    return { season: dirSeason ?? 1, episode: +m[1] };
  if ((m = base.match(/^(\d{1,3})(?:\s|-|$)/)))
    return { season: dirSeason ?? 1, episode: +m[1] };
  return null;
}

function safeStat(p) {
  try { return fs.statSync(p); } catch { return null; }
}

function walkVideos(dir, depth = 0, out = []) {
  if (depth > 4) return out;
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (!SKIP_DIRS.test(e.name)) walkVideos(full, depth + 1, out);
    } else if (e.isFile() && isVideo(e.name) && !SKIP_FILES.test(e.name)) {
      out.push(full);
    }
  }
  return out;
}

function naturalCompare(a, b) {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

function scanSeries(dirPath, dirName, options) {
  const files = walkVideos(dirPath).sort(naturalCompare);
  if (!files.length) return null;
  const st = safeStat(dirPath);
  const info = parseName(dirName);

  // Excepción opcional: carpeta con un único vídeo sin patrón de episodio -> película
  if (options.singleFileFolderAsMovie && files.length === 1 &&
      !parseEpisode(path.basename(files[0]), null)?.episode) {
    return movieItem(files[0], dirPath);
  }

  const episodes = [];
  const unplaced = [];
  for (const f of files) {
    const rel = path.relative(dirPath, f);
    const parts = rel.split(path.sep);
    let dirSeason = null;
    for (let i = parts.length - 2; i >= 0; i--) {
      const s = seasonFromDir(parts[i]);
      if (s !== null) { dirSeason = s; break; }
    }
    const ep = parseEpisode(path.basename(f), dirSeason);
    const fst = safeStat(f);
    const base = {
      id: hashId('ep:' + f), path: f, fileName: path.basename(f),
      size: fst?.size || 0, added: fst?.birthtimeMs || fst?.mtimeMs || 0
    };
    if (ep) episodes.push({ ...base, season: ep.season, episode: ep.episode, episodeEnd: ep.episodeEnd || null });
    else unplaced.push({ ...base, dirSeason });
  }
  // Archivos sin numeración: se colocan detrás, por orden natural
  for (const u of unplaced) {
    const season = u.dirSeason ?? 1;
    const max = episodes.filter(e => e.season === season).reduce((a, e) => Math.max(a, e.episode), 0);
    const { dirSeason, ...rest } = u;
    episodes.push({ ...rest, season, episode: max + 1, guessed: true });
  }
  episodes.sort((a, b) => a.season - b.season || a.episode - b.episode || naturalCompare(a.fileName, b.fileName));

  return {
    id: hashId('series:' + dirPath), type: 'series', path: dirPath, folderName: dirName,
    title: info.title, year: info.year,
    added: Math.max(st?.mtimeMs || 0, ...episodes.map(e => e.added)),
    seasons: [...new Set(episodes.map(e => e.season))].sort((a, b) => a - b),
    episodes
  };
}

function scanLibrary(root, options = {}) {
  if (!root || !fs.existsSync(root)) {
    return { ok: false, error: `No se encuentra la carpeta "${root}"`, items: [] };
  }
  const items = [];
  let entries;
  try { entries = fs.readdirSync(root, { withFileTypes: true }); }
  catch (e) { return { ok: false, error: e.message, items: [] }; }

  const layout = options.layouts?.[root];
  if (layout?.mode === 'categories') scanCategories(root, entries, layout, options, items);
  else scanEntries(root, entries, options, items, true);
  items.sort((a, b) => naturalCompare(a.title, b.title));
  return { ok: true, items, scannedAt: Date.now() };
}

/**
 * Vídeo suelto = película, carpeta = serie; en la raíz (top) se respetan las carpetas de categoría, también dentro de
 * una carpeta que las agrupe (group: ya se está dentro de una, no se mira más hondo)
 */
function scanEntries(dir, entries, options, items, top, group = false) {
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (SKIP_DIRS.test(e.name)) continue;
      let inner;
      if (top && MOVIES_DIR.test(e.name)) scanMovies(full, items);
      else if (top && !group && (inner = categoryGroup(full))) scanEntries(full, inner, options, items, true, true);
      else if (top && SERIES_DIR.test(e.name)) {
        try { scanEntries(full, fs.readdirSync(full, { withFileTypes: true }), options, items, false); } catch {}
      } else {
        const s = scanSeries(full, e.name, options);
        if (s) items.push(s);
      }
    } else if (e.isFile() && isVideo(e.name) && !SKIP_FILES.test(e.name)) {
      items.push(movieItem(full));
    }
  }
}

/**
 * Biblioteca organizada por categorías: cada carpeta de la raíz es una categoría («Peliculas Humor», «Series Sci-Fi»…).
 * layout: { movies: [prefijos], series: [prefijos], folderMovie: bool, ignore: [nombres] }
 * - Las que empiezan por un prefijo de películas sólo tienen películas, y las de series, sólo series.
 * - En las demás se decide por carpeta: con episodios (S01E02, 1x02, Temporada 1…) es una serie; si no, películas.
 * - folderMovie: una película sola en su carpeta toma el nombre de la carpeta («Dune (2021)/Dune.mkv»).
 */
function scanCategories(root, entries, layout, options, items) {
  const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  const starts = (name, list) => (list || []).map(norm).filter(Boolean).some(p => norm(name).startsWith(p));
  const ignore = new Set((layout.ignore || []).map(norm));
  const folderMovie = layout.folderMovie !== false;
  for (const e of entries) {
    const full = path.join(root, e.name);
    if (e.isFile()) { if (isVideo(e.name) && !SKIP_FILES.test(e.name)) items.push(movieItem(full)); continue; }
    if (!e.isDirectory() || SKIP_DIRS.test(e.name) || ignore.has(norm(e.name))) continue;
    if (starts(e.name, layout.movies)) { scanMovies(full, items, folderMovie); continue; }
    let inner;
    try { inner = fs.readdirSync(full, { withFileTypes: true }); } catch { continue; }
    if (starts(e.name, layout.series)) { scanEntries(full, inner, options, items, false); continue; }
    for (const x of inner) {
      const p = path.join(full, x.name);
      if (x.isFile()) { if (isVideo(x.name) && !SKIP_FILES.test(x.name)) items.push(movieItem(p)); continue; }
      if (!x.isDirectory() || SKIP_DIRS.test(x.name) || ignore.has(norm(x.name))) continue;
      if (looksLikeSeries(p)) { const s = scanSeries(p, x.name, options); if (s) items.push(s); }
      else items.push(...folderMovies(p, folderMovie));
    }
  }
}

/** ¿Carpeta de una serie? Algún vídeo con S01E02 / 1x02 / Cap.102, o subcarpetas de temporada */
function looksLikeSeries(dir) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return false; }
  if (entries.some(e => e.isDirectory() && !SKIP_DIRS.test(e.name) && /^(season|temporada|temp|staffel|saison|s)\s*\.?\s*\d{1,2}$/i.test(e.name.trim()))) return true;
  return walkVideos(dir).some(f => /S\d{1,2}\s*[-.]?\s*E\d{1,3}|(?:^|\D)\d{1,2}x\d{2,3}(?:\D|$)|cap(?:itulo|ítulo)?\s*\.?\s*\d{3}(?!\d)/i.test(path.basename(f)));
}

/** Carpeta «Películas»: cada vídeo es una película; si está solo en su carpeta, el título sale de la carpeta */
function scanMovies(dir, items, folderMovie = true) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (SKIP_DIRS.test(e.name)) continue;
      items.push(...folderMovies(full, folderMovie));
    } else if (e.isFile() && isVideo(e.name) && !SKIP_FILES.test(e.name)) {
      items.push(movieItem(full));
    }
  }
}

/**
 * Carpeta que agrupa sus propias «Películas» / «Series» (y ningún vídeo suelto): devuelve lo que tiene dentro, o null.
 * Una serie con una carpeta «Series» dentro no pasa por esto: sus vídeos están en carpetas de temporada, no en «Series».
 */
function categoryGroup(dir) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return null; }
  const cats = entries.some(e => e.isDirectory() && (MOVIES_DIR.test(e.name) || SERIES_DIR.test(e.name)));
  const loose = entries.some(e => e.isFile() && isVideo(e.name));
  return cats && !loose ? entries : null;
}

/** Carpeta de categoría («Películas» o «Series») que haya en la raíz de la biblioteca, o null */
function categoryDir(root, kind) {
  const re = kind === 'movies' ? MOVIES_DIR : SERIES_DIR;
  try { return fs.readdirSync(root, { withFileTypes: true }).filter(e => e.isDirectory() && re.test(e.name)).map(e => path.join(root, e.name))[0] || null; }
  catch { return null; }
}

/**
 * Las películas de una carpeta: con un solo vídeo, el título sale de la carpeta. Con varios, también el de los que son
 * versiones de la misma («Qué bello es vivir (1946)/En color.mkv»): la carpeta lleva el año y el archivo se llama igual
 * o sólo dice qué versión es. En las demás (una saga, una carpeta de género), cada uno el suyo.
 */
function folderMovies(dir, folderMovie = true) {
  const files = walkVideos(dir);
  if (!folderMovie) return files.map(f => movieItem(f));
  if (files.length === 1) return [movieItem(files[0], dir)];
  const own = parseName(path.basename(dir));
  return files.map(f => {
    const info = parseName(path.basename(f)), title = stripEdition(info.title);
    const version = own.year && (!info.year || info.year === own.year) && (!title || title === norm(own.title));
    return movieItem(f, null, version ? own : info);
  });
}

function movieItem(file, folder = null, info = parseName(path.basename(folder || file))) {
  const st = safeStat(file);
  return {
    id: hashId('movie:' + file), type: 'movie', path: file, ...(folder && { folder }), fileName: path.basename(file),
    title: info.title, year: info.year,
    size: st?.size || 0, added: st?.birthtimeMs || st?.mtimeMs || 0
  };
}

/**
 * Escanea varias carpetas de biblioteca y junta el resultado.
 * Una serie repartida entre carpetas (mismo título y año) se muestra como una sola, con el id de la primera.
 * Devuelve también qué carpetas fallaron, para conservar lo que ya se conocía de ellas.
 */
function scanLibraries(roots, options = {}) {
  const items = [], failed = [];
  const shows = new Map();
  for (const root of roots) {
    const r = scanLibrary(root, options);
    if (!r.ok) { failed.push({ root, error: r.error }); continue; }
    for (const it of r.items) {
      if (it.type !== 'series') { items.push(it); continue; }
      const key = it.title.toLowerCase() + '|' + (it.year || '');
      const prev = shows.get(key);
      if (!prev) { shows.set(key, it); items.push(it); continue; }
      prev.episodes = [...prev.episodes, ...it.episodes]
        .sort((a, b) => a.season - b.season || a.episode - b.episode || naturalCompare(a.fileName, b.fileName));
      prev.seasons = [...new Set(prev.episodes.map(e => e.season))].sort((a, b) => a - b);
      prev.added = Math.max(prev.added, it.added);
      (prev.extraPaths ||= []).push(it.path);
    }
  }
  items.sort((a, b) => naturalCompare(a.title, b.title));
  return { ok: failed.length < roots.length, items, failed, scannedAt: Date.now() };
}

module.exports = { scanLibrary, scanLibraries, parseName, parseEpisode, isMultiEpisode, isVideo, hashId, categoryDir };
