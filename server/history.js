// Historial de lo visto por cada usuario, para el Wrapped (server/wrapped.js): un archivo por usuario al que sólo se
// añaden líneas (data/history/<usuario>.jsonl) y que no se borra nunca. A diferencia del progreso, que sólo guarda el
// último estado de cada archivo, aquí queda cada vez que se ve algo, y con una copia de su ficha (el Wrapped no depende
// de que el archivo siga en su sitio ni de cómo esté la ficha después).
//   { kind: 'watch', at, end, sec, client, ...ficha }   un rato viendo un vídeo (los segundos que de verdad avanzó)
//   { kind: 'finish', at, how, batch?, ...ficha }      lo ha terminado. how: play (lo ha visto entero en CineLocal) ·
//                                                      manual (marcado a mano) · letterboxd (marcado por estar visto allí)
//   { kind: 'unmark', at, file }                       lo ha desmarcado (anula un «marcado a mano» de justo antes)
const fs = require('fs');
const path = require('path');

const IDLE_MS = 10 * 60 * 1000;      // un rato de ver se cierra tras 10 min sin avisos de progreso
const LIVE_MS = 30 * 1000;           // reproduciendo ahora: los reproductores avisan cada 10-15 s, y en pausa o cerrados no avanzan
const MIN_SEC = 60;                  // menos de un minuto no se guarda (abrir y cerrar)

class WatchHistory {
  constructor(dataDir) {
    this.dir = path.join(dataDir, 'history');
    this.open = new Map();   // usuario|archivo → rato en curso { entry, pos, last, moved }
    this.timer = setInterval(() => this.closeIdle(), 60 * 1000);
    this.timer.unref?.();
  }

  fileOf(userName) {
    return path.join(this.dir, String(userName).toLowerCase().replace(/[^a-z0-9._-]/g, '_') + '.jsonl');
  }

  append(userName, entry) {
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      fs.appendFileSync(this.fileOf(userName), JSON.stringify(entry) + '\n');
    } catch (e) { console.warn('Historial:', e.message); }
  }

  /**
   * Un aviso de progreso del reproductor. snap: la ficha del vídeo (Library.historySnap). Sólo cuenta lo que avanza
   * al ritmo de la reproducción (hasta x1,5 y algo de margen): los saltos hacia delante no son haberlo visto.
   */
  progress(userName, snap, pos, { client = '', now = Date.now() } = {}) {
    const key = String(userName).toLowerCase() + '|' + snap.file;
    let o = this.open.get(key);
    if (o && now - o.last > IDLE_MS) { this.close(key); o = null; }
    if (!o) {
      o = { user: userName, entry: { kind: 'watch', at: now, end: now, sec: 0, client, ...snap }, pos, last: now };
      this.open.set(key, o);
      return o;
    }
    const d = pos - o.pos, elapsed = (now - o.last) / 1000;
    if (d > 0 && d <= elapsed * 1.5 + 15) { o.entry.sec += d; o.entry.end = now; o.moved = now; }
    o.pos = pos;
    o.last = now;
    if (client) o.entry.client = client;
    return o;
  }

  /** Si se estaba viendo ese archivo hace un momento (un «visto» de la app al llegar a los créditos) */
  playing(userName, file, now = Date.now()) {
    const o = this.open.get(String(userName).toLowerCase() + '|' + file);
    return !!o && now - o.last < IDLE_MS;
  }

  /** Lo que está reproduciendo en este momento (la ficha del vídeo), o null: en pausa o cerrado, nada */
  nowPlaying(userName, now = Date.now()) {
    const u = String(userName).toLowerCase();
    let best = null;
    for (const o of this.open.values()) if (o.user.toLowerCase() === u && o.moved && now - o.moved < LIVE_MS && (!best || o.moved > best.moved)) best = o;
    return best?.entry || null;
  }

  close(key) {
    const o = this.open.get(key);
    if (!o) return;
    this.open.delete(key);
    if (o.entry.sec >= MIN_SEC) this.append(o.user, { ...o.entry, sec: Math.round(o.entry.sec) });
  }

  closeIdle(all = false) {
    const limit = Date.now() - IDLE_MS;
    for (const [key, o] of this.open) if (all || o.last < limit) this.close(key);
  }

  finish(userName, snap, how, extra = {}) {
    // lo visto hasta los créditos queda guardado antes que el «terminado»
    this.close(String(userName).toLowerCase() + '|' + snap.file);
    this.append(userName, { kind: 'finish', at: Date.now(), how, ...extra, ...snap });
  }

  unmark(userName, file) {
    this.append(userName, { kind: 'unmark', at: Date.now(), file });
  }

  /** Lo de un usuario entre dos fechas (ms; to sin incluir), en orden; con los ratos que siguen abiertos */
  read(userName, from = 0, to = Infinity) {
    const out = [];
    let text = '';
    try { text = fs.readFileSync(this.fileOf(userName), 'utf8'); } catch {}
    for (const line of text.split('\n')) {
      if (!line) continue;
      let e; try { e = JSON.parse(line); } catch { continue; }
      if (e.at >= from && e.at < to) out.push(e);
    }
    const u = String(userName).toLowerCase();
    for (const o of this.open.values()) {
      if (o.user.toLowerCase() === u && o.entry.sec >= MIN_SEC && o.entry.at >= from && o.entry.at < to) out.push({ ...o.entry, sec: Math.round(o.entry.sec) });
    }
    return out.sort((a, b) => a.at - b.at);
  }

  /** Usuarios con historial (por el nombre de su archivo) */
  users() {
    try { return fs.readdirSync(this.dir).filter(f => f.endsWith('.jsonl')).map(f => f.slice(0, -6)); } catch { return []; }
  }
}

module.exports = { WatchHistory };
