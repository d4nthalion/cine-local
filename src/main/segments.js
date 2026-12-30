// De dónde saca la app de escritorio los tiempos de intro y créditos: de CineLocal Server (que da los medidos en
// los propios archivos y, si no, los de TheIntroDB) y, en modo local o si no contesta, de TheIntroDB.
const { flatten, withoutEnding } = require('./introdb');

const TIMEOUT = 6000;

const wait = (p, ms) => {
  let t;
  return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('sin respuesta')), ms); })]).finally(() => clearTimeout(t));
};

/**
 * Lista plana [{ kind, start, end }] del vídeo.
 * @param {{ skip: object, multi?: boolean }} item   multi: el archivo trae varios capítulos
 * @param {{ remote?: { get: Function }|null, introDb: object, dur?: number, timeout?: number }} o
 */
async function segmentsFor(item, { remote, introDb, dur = 0, timeout = TIMEOUT }) {
  if (remote) {
    try {
      const list = await wait(remote.get('/api/segments?' + new URLSearchParams({ ...item.skip, ...(dur > 0 && { dur }) })), timeout);
      if (Array.isArray(list)) return list;
    } catch (e) { console.warn('Tiempos de CineLocal Server:', e.message); }
  }
  const segs = await introDb.get(item.skip, { durationMs: dur * 1000 });
  return flatten(item.multi ? withoutEnding(segs) : segs, dur);
}

module.exports = { segmentsFor };
