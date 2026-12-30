// Intro y créditos medidos sobre los propios archivos (data/skip-times.json). Manda sobre TheIntroDB, cuyos
// tiempos son de otras copias (otra velocidad, otros cortes).
//   { "times": { "tv:456:7:6": { "credits": 1254.5, "dur": 1313 } } }
// credits null: ese archivo no trae créditos (acaba con el capítulo) y no se usan los de TheIntroDB.
// intro [inicio, fin]: la cabecera medida; null: ese archivo no la trae; sin poner: la de TheIntroDB.
// Con varios archivos del mismo capítulo, una lista: se elige por la duración y, si no se sabe, ninguno.
const fs = require('fs');
const path = require('path');
const { cacheKey } = require('../src/main/introdb');

const SAME_FILE = 3;   // segundos de diferencia de duración con los que sigue siendo el mismo archivo

class SkipTimes {
  constructor(dir) { this.file = path.join(dir, 'skip-times.json'); this.mtime = -1; this.times = {}; }

  /** Se relee si el archivo ha cambiado (se puede actualizar sin reiniciar) */
  _load() {
    let m = 0;
    try { m = fs.statSync(this.file).mtimeMs; } catch {}
    if (m === this.mtime) return;
    this.mtime = m;
    try { this.times = m ? JSON.parse(fs.readFileSync(this.file, 'utf8')).times || {} : {}; }
    catch (e) { console.warn('skip-times.json:', e.message); }
  }

  /** Lo medido de este vídeo; null si no hay o si la duración dice que es otro archivo */
  get(media, dur = 0) {
    this._load();
    const key = cacheKey(media);
    const all = Object.hasOwn(this.times, key) ? [].concat(this.times[key]) : [];
    if (!(dur > 0)) return all.length === 1 ? all[0] : null;
    return all.find(t => !(t.dur > 0) || Math.abs(dur - t.dur) <= SAME_FILE) || null;
  }

  /** Los tramos de TheIntroDB (o null) con lo medido en lugar de lo suyo */
  apply(segs, t) {
    if (!t) return segs;
    const intro = t.intro === undefined ? segs?.intro || [] : t.intro ? [{ start: t.intro[0], end: t.intro[1] }] : [];
    return { intro, recap: segs?.recap || [], preview: [], credits: t.credits > 0 ? [{ start: t.credits, end: null }] : [] };
  }
}

module.exports = { SkipTimes };
