// Copias de seguridad de los datos del servidor: usuarios (listas, notas, progreso, Letterboxd), historial, perfiles,
// colecciones con sus imágenes, permisos, peticiones, avisos, ajustes y fichas corregidas a mano. Una al día, en un
// .tar.gz que abre cualquier programa, en data/copias y en las carpetas de CINELOCAL_BACKUP_DIRS (mejor en otros discos).
// No van: lo que se vuelve a descargar (carátulas en caché, fichas en otros idiomas, personas), los registros, las
// sesiones y las claves de Firebase. Las copias llevan los datos de todos: sólo las ven los administradores.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { promisify } = require('util');
const gzip = promisify(zlib.gzip), gunzip = promisify(zlib.gunzip);

const TZ = process.env.CINELOCAL_TZ || process.env.TZ || 'Europe/Madrid';
const HOUR = 5;                       // la diaria, a partir de esta hora
const DAY = 864e5;
const DIRS = ['users', 'history', 'collection-images'];
const SKIP = /^(sessions|push|people|profile-titles|tracks|awards|galas|countries|introdb|firebase-service-account|google-services|metadata-[\w-]+)\.json$/;
const NAME = /^cinelocal-(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)(-manual|-antes)?\.tar\.gz$/;
const INSIDE = /^(?:(?:users|history|collection-images)\/)?[^/\\]+$/;
const KEEP = { days: 14, weeks: 8, months: 12, extra: 5 };

const local = ms => new Date(ms).toLocaleString('sv-SE', { timeZone: TZ });   // «2026-12-29 19:17:02»
const dayOf = ms => local(ms).slice(0, 10);

// ---------- tar (sólo archivos sueltos, con nombres de menos de 100 bytes) ----------
function tar(files, at) {
  const out = [];
  for (const { name, data } of files) {
    const h = Buffer.alloc(512), n = Buffer.from(name);
    if (n.length > 100) throw new Error('Nombre demasiado largo: ' + name);
    n.copy(h, 0);
    h.write('0000600\0', 100); h.write('0000000\0', 108); h.write('0000000\0', 116);
    h.write(data.length.toString(8).padStart(11, '0') + '\0', 124);
    h.write(Math.floor(at / 1000).toString(8).padStart(11, '0') + '\0', 136);
    h.write('        ', 148); h.write('0', 156); h.write('ustar\0' + '00', 257);
    h.write(h.reduce((a, b) => a + b, 0).toString(8).padStart(6, '0') + '\0 ', 148);
    out.push(h, data, Buffer.alloc((512 - data.length % 512) % 512));
  }
  out.push(Buffer.alloc(1024));
  return Buffer.concat(out);
}
function untar(buf) {
  const files = [];
  for (let p = 0; p + 512 <= buf.length && buf[p]; ) {
    const str = (a, n) => buf.toString('utf8', p + a, p + a + n).replace(/\0[\s\S]*$/, '');
    const name = str(0, 100), size = parseInt(str(124, 12), 8);
    if (!INSIDE.test(name) || name.includes('..') || !(size >= 0) || p + 512 + size > buf.length) throw new Error('La copia está dañada');
    files.push({ name, data: buf.subarray(p + 512, p + 512 + size) });
    p += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}

class Backups {
  /** dirs: carpetas además de data/copias */
  constructor(dataDir, { dirs = [], version = '' } = {}) {
    this.data = dataDir;
    this.version = version;
    this.places = [path.join(dataDir, 'copias'), ...dirs];
    this.errors = new Map();   // carpeta → lo que falló la última vez
    this.bad = [];             // archivos que no se pudieron leer bien en la última copia
    this.job = null;
  }

  /** La primera al minuto de arrancar (si toca) y luego se mira cada 10 min: una noche apagado no la salta */
  start() {
    const run = () => this.tick().catch(e => console.error('Copia de seguridad:', e.message));
    setTimeout(run, 60e3).unref();
    setInterval(run, 600e3).unref();
  }

  async tick(now = Date.now()) {
    const last = this.list(this.places[0])[0];
    const due = !last || now - last.at > 30 * 36e5 || (dayOf(last.at) !== dayOf(now) && +local(now).slice(11, 13) >= HOUR);
    if (due) return this.make('', now);
    // lo que no llegó a otra carpeta (el otro NAS apagado…) se lleva en cuanto se pueda
    for (const dir of this.places.slice(1)) {
      if (this.list(dir).some(x => x.name === last.name)) continue;
      this.put(dir, last.name, fs.readFileSync(path.join(this.places[0], last.name)));
    }
  }

  /** Las copias de una carpeta, de la más nueva a la más vieja */
  list(dir) {
    let names = [];
    try { names = fs.readdirSync(dir); } catch { return []; }
    return names.map(name => {
      const m = NAME.exec(name);
      if (!m) return null;
      let size = 0; try { size = fs.statSync(path.join(dir, name)).size; } catch { return null; }
      const [, y, mo, d, h, mi, s, kind] = m, utc = Date.UTC(y, mo - 1, d, h, mi, s);
      // el nombre lleva la hora local
      const off = Date.parse(local(utc).replace(' ', 'T') + 'Z') - utc;
      return { name, at: utc - off, size, kind: kind ? kind.slice(1) : 'diaria' };
    }).filter(Boolean).sort((a, b) => b.at - a.at || b.name.localeCompare(a.name));
  }

  status(now = Date.now()) {
    const all = new Map();
    const places = this.places.map((dir, i) => {
      const l = this.list(dir);
      for (const x of l) { if (!all.has(x.name)) all.set(x.name, { ...x, places: [] }); all.get(x.name).places.push(i); }
      const error = this.errors.get(dir) || null, last = l[0]?.at || null;
      return { path: dir, last, count: l.length, error, ok: !error && !!last && now - last < 2 * DAY };
    });
    return { items: [...all.values()].sort((a, b) => b.at - a.at), places, bad: this.bad, busy: !!this.job, ok: places.every(p => p.ok) && !this.bad.length };
  }

  /** Lo que se guarda: todo lo de data que no se pueda volver a descargar (un archivo nuevo entra solo) */
  collect() {
    const files = [], bad = [];
    const add = name => {
      const data = fs.readFileSync(path.join(this.data, name));
      if (name.endsWith('.json')) { try { JSON.parse(data); } catch { bad.push(name); } }
      files.push({ name, data });
    };
    for (const e of fs.readdirSync(this.data, { withFileTypes: true })) if (e.isFile() && /\.json$/.test(e.name) && !SKIP.test(e.name)) add(e.name);
    for (const d of DIRS) {
      let l = []; try { l = fs.readdirSync(path.join(this.data, d), { withFileTypes: true }); } catch {}
      for (const e of l) if (e.isFile() && /\.(json|jsonl|jpg|png|webp)$/.test(e.name)) add(d + '/' + e.name);
    }
    return { files, bad };
  }

  /** Hace una copia y la lleva a todas las carpetas. kind: '' (diaria), 'manual' o 'antes' (de restaurar) */
  make(kind = '', now = Date.now()) {
    if (this.job) return this.job;
    this.job = this._make(kind, now).finally(() => { this.job = null; });
    return this.job;
  }

  async _make(kind, now) {
    const name = `cinelocal-${local(now).replace(/[-:]/g, '').replace(' ', '-')}${kind ? '-' + kind : ''}.tar.gz`;
    const { files, bad } = this.collect();
    this.bad = bad;
    if (bad.length) console.error('Copia de seguridad: archivos dañados:', bad.join(', '));
    const users = files.filter(f => f.name.startsWith('users/')).length;
    files.unshift({ name: 'copia.json', data: Buffer.from(JSON.stringify({ app: 'cinelocal', version: this.version, at: now, files: files.length, users })) });
    const buf = await gzip(tar(files, now));
    // se comprueba abriéndola: una copia que no se puede leer no sirve
    const back = untar(await gunzip(buf));
    if (back.length !== files.length || back.some((f, i) => f.name !== files[i].name || !f.data.equals(files[i].data))) throw new Error('La copia no ha salido bien');
    for (const dir of this.places) this.put(dir, name, buf);
    if (this.errors.has(this.places[0])) throw new Error(this.errors.get(this.places[0]));
    return name;
  }

  /** Escribe la copia en una carpeta y quita las viejas; si falla, se apunta y se sigue con las demás */
  put(dir, name, buf) {
    try {
      if (dir !== this.places[0]) {
        // un disco sin montar deja una carpeta vacía: ahí la copia iría al mismo disco de siempre sin que se notara
        let up = []; try { up = fs.readdirSync(path.dirname(dir)); } catch {}
        if (!up.some(x => x !== path.basename(dir))) throw new Error('La carpeta no está disponible (¿el disco sin montar?)');
      }
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, name);
      try {
        fs.writeFileSync(file + '.tmp', buf, { mode: 0o600 });
        if (!fs.readFileSync(file + '.tmp').equals(buf)) throw new Error('Lo guardado no coincide');
        fs.renameSync(file + '.tmp', file);
      } catch (e) { try { fs.unlinkSync(file + '.tmp'); } catch {} throw e; }
      this.errors.delete(dir);
      // con algo dañado no se borra ninguna: la buena puede ser de las viejas
      if (!this.bad.length) this.prune(dir);
    } catch (e) {
      if (this.errors.get(dir) !== e.message) console.error(`Copia de seguridad en ${dir}:`, e.message);
      this.errors.set(dir, e.message);
    }
  }

  /** Las de los últimos 14 días, una por semana de las 8 últimas, una por mes de los 12 últimos, y 5 de las hechas a mano */
  prune(dir) {
    const all = this.list(dir), keep = new Set();
    for (const k of ['manual', 'antes']) all.filter(x => x.kind === k).slice(0, KEEP.extra).forEach(x => keep.add(x.name));
    const pick = (group, n) => {
      const seen = new Set();
      for (const x of all) if (x.kind === 'diaria') { const g = group(dayOf(x.at)); if (seen.has(g)) continue; if (seen.size >= n) break; seen.add(g); keep.add(x.name); }
    };
    pick(d => d, KEEP.days);
    pick(d => Math.floor((Date.parse(d) / DAY + 3) / 7), KEEP.weeks);
    pick(d => d.slice(0, 7), KEEP.months);
    for (const x of all) if (!keep.has(x.name)) fs.unlinkSync(path.join(dir, x.name));
  }

  /** Dónde está una copia (por su nombre exacto), o null */
  file(name) {
    if (!NAME.test(name)) return null;
    return this.places.map(d => path.join(d, name)).find(f => fs.existsSync(f)) || null;
  }

  /**
   * Prepara la vuelta a una copia: la abre, la comprueba y guarda antes una de cómo está todo ahora. Devuelve la función
   * que cambia los archivos: el servidor tiene que salir en ese mismo momento, sin guardar lo que lleva en memoria.
   * Lo que no estaba en la copia (un usuario más nuevo) se queda como está.
   */
  async restore(name) {
    const file = this.file(name);
    if (!file) throw new Error('Esa copia ya no está');
    const files = untar(await gunzip(fs.readFileSync(file)).catch(() => { throw new Error('La copia está dañada'); })).filter(f => f.name !== 'copia.json');
    if (!files.length) throw new Error('La copia está vacía');
    for (const f of files) {
      if (!f.name.includes('/') && (SKIP.test(f.name) || !f.name.endsWith('.json'))) throw new Error('La copia lleva algo que no debería: ' + f.name);
      if (f.name.endsWith('.json')) { try { JSON.parse(f.data); } catch { throw new Error('La copia tiene dañado ' + f.name); } }
    }
    if (this.job) await this.job.catch(() => {});
    await this.make('antes');
    return () => {
      // primero todos al lado y luego se cambian: si no hay sitio, no se queda a medias
      for (const f of files) { fs.mkdirSync(path.dirname(path.join(this.data, f.name)), { recursive: true }); fs.writeFileSync(path.join(this.data, f.name + '.nuevo'), f.data); }
      for (const f of files) fs.renameSync(path.join(this.data, f.name + '.nuevo'), path.join(this.data, f.name));
      return files.length;
    };
  }
}

module.exports = { Backups, tar, untar };
