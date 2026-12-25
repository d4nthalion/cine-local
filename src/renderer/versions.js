// Varias versiones de la misma película (extendida, montaje del director, en color y en blanco y negro, 4K y 1080p…):
// cada una es un archivo con su id y su progreso, y en la biblioteca salen como un solo título (server/library.js).
// Lo usan el servidor, el escáner y el diálogo de descargas (app.js, como window.versions). Aquí, lo que no depende de la biblioteca: el nombre de cada versión según su archivo y el progreso del conjunto.

(function () {
/** minúsculas, sin acentos y sólo con letras, números y «&» («Director's.Cut» → «director s cut») */
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^\p{L}\p{N}&]+/gu, ' ').trim();

// cómo se llama cada versión y cómo la nombran los archivos (ya pasados por norm)
const EDITIONS = [
  ['Montaje del director', "director s cut|directors cut|director cut|(?:montaje|version|corte) del director"],
  ['Montaje final', 'the final cut|final cut|montaje final'],
  ['Extendida', '(?:version |edicion |montaje )?(?:extended|extendid[ao])(?: cut| edition| version)?'],
  ['De cines', 'theatrical(?: cut| edition| version)?|(?:version|montaje) de cines?|version cinematografica'],
  ['Sin censura', 'unrated|uncut|uncensored|(?:version )?sin censura'],
  ['Edición especial', 'special edition|edicion especial'],
  ['Redux', 'redux'],
  ['Remasterizada', 'remaster|remastered|remasterizad[ao]|restored|restaurad[ao]'],
  ['IMAX', 'imax(?: edition)?'],
  ['Open Matte', 'open matte'],
  ['3D', '3d'],
  ['Blanco y negro', '(?:version )?(?:en )?blanco y negro|black (?:and |& )?white|black (?:and |& )?chrome|b ?& ?n|b ?& ?w|byn|bn|bw'],
  ['En color', '(?:version )?(?:en )?color|colorized|colou?rised|colorizad[ao]|coloread[ao]'],
  ['Disco 1', '(?:cd|disc|disco) ?1'],
  ['Disco 2', '(?:cd|disc|disco) ?2']
].map(([label, re]) => [label, new RegExp(`(?:^| )(?:${re})(?= |$)`), re]);
const ALL = EDITIONS.map(e => e[2]).join('|');
const QUALITY = '2160p|4k|uhd|1080[pi]|720p|576p|480p';
const TRAILING = new RegExp(`(?:^| )(?:${ALL}|${QUALITY}|version)$`);
/** Lo que queda detrás del año empieza por el nombre de una versión («1946 Color 1080p») */
const startsWithEdition = s => new RegExp(`^(?:${ALL})(?= |$)`).test(norm(s));

/** El título sin el nombre de la versión del final («Que bello es vivir en color» → «que bello es vivir») */
function stripEdition(title) {
  let s = norm(title), prev;
  do { prev = s; s = s.replace(TRAILING, '').trim(); } while (s !== prev);
  return s;
}

/** Lo que hay en el nombre detrás del título: ahí se busca la versión, no en el título («Color Out of Space») */
function tailOf(name, titles) {
  const n = norm(name);
  const hit = titles.map(norm).filter(t => t && (n === t || n.startsWith(t + ' '))).sort((a, b) => b.length - a.length)[0];
  if (hit) return n.slice(hit.length).trim();
  // con otro título (otro idioma): lo de detrás del año y lo que va entre paréntesis o corchetes
  const year = n.match(/^.+? (?:19|20)\d{2}(?= |$)/);
  if (year) return n.slice(year[0].length).trim();
  const own = [...String(name).matchAll(/[([]([^)\]]*)[)\]]/g)].map(m => norm(m[1])).join(' ');
  return own || n.slice(stripEdition(n).length).trim();
}

const editionsIn = (name, titles) => {
  const tail = tailOf(name, titles);
  return EDITIONS.filter(([, re]) => re.test(tail)).map(([label]) => label);
};

function qualityOf(name) {
  const m = norm(name).match(new RegExp(`(?:^| )(${QUALITY})(?= |$)`));
  if (!m) return '';
  return /2160p|4k|uhd/.test(m[1]) ? '4K' : m[1];
}

/**
 * El nombre de cada versión: el que le haya puesto un administrador (custom) o el que dice su archivo (o su carpeta).
 * Si dos se llamarían igual, con la calidad y, si aun así, numeradas.
 * list: [{ path, custom? }] · titles: los títulos de la película · devuelve los nombres, en el mismo orden
 */
function versionLabels(list, titles) {
  const files = list.map(v => {
    const parts = v.path.split(/[\\/]/);
    const file = parts.pop().replace(/\.[^.]+$/, ''), folder = parts.pop() || '';
    const found = editionsIn(file, titles);
    return { custom: v.custom || '', edition: (found.length ? found : editionsIn(folder, titles)).join(' · '), quality: qualityOf(file) || qualityOf(folder) };
  });
  const base = files.map(f => f.custom || f.edition);
  let out = files.map((f, i) => {
    if (f.custom) return f.custom;
    const same = files.filter((_, j) => base[j] === base[i]);
    const byQuality = f.quality && new Set(same.map(x => x.quality)).size > 1;
    return [f.edition, byQuality && f.quality].filter(Boolean).join(' · ') || 'Normal';
  });
  const seen = new Map();
  out = out.map((l, i) => {
    if (out.filter(x => x === l).length < 2 || files[i].custom) return l;
    seen.set(l, (seen.get(l) || 0) + 1);
    return `${l} ${seen.get(l)}`;
  });
  return out;
}

/**
 * El progreso de una película con varias versiones: el de la última que se vio. Con una ya vista, empezar otra sólo
 * cuenta a partir de 5 minutos (echar un vistazo a la versión en color no la deja como «no vista»).
 * versions: [{ id, path }] · devuelve { v: versión, p: su progreso } o null
 */
function groupProgress(versions, progress) {
  const all = versions.map(v => ({ v, p: progress[v.path] })).filter(x => x.p).sort((a, b) => (b.p.at || 0) - (a.p.at || 0));
  const min = all.some(x => x.p.watched) ? 300 : 30;
  return all.find(x => x.p.watched || x.p.pos >= min) || all[0] || null;
}

/** El nombre de la versión que dice un archivo («En color», «Extendida»…), o la calidad si se pide; '' si nada */
function editionOf(name, titles = [], { quality = false } = {}) {
  const base = String(name || '').replace(/\.[a-z0-9]{2,4}$/i, '');
  return editionsIn(base, titles).join(' · ') || (quality ? qualityOf(base) : '');
}

const api = { versionLabels, groupProgress, stripEdition, startsWithEdition, editionOf, norm };
if (typeof module === 'object' && module.exports) module.exports = api;
else window.versions = api;
})();
