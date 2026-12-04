// Vincular una tele (CineLocal para Android TV) sin escribir la contraseña con el mando:
// 1. la tele pide un código (start) y lo enseña en pantalla, junto con un secreto que sólo ella conoce;
// 2. el usuario, con su sesión abierta en la web, escribe el código en Ajustes → Vincular una tele (confirm);
// 3. la tele, que pregunta cada pocos segundos con su secreto (poll), recibe una sesión propia de ese usuario.
// Ver el código en pantalla no sirve para llevarse la sesión: hace falta el secreto. Todo está en memoria: si el
// servidor se reinicia, los códigos pendientes caducan y la tele pide otro.
const crypto = require('crypto');

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // sin 0/O ni 1/I, que se confunden en la tele
const CODE_LEN = 6;
const TTL = 10 * 60e3;
const STARTS_PER_IP = 10;      // códigos nuevos por IP cada 10 minutos
const FAILS_PER_USER = 10;     // códigos equivocados por usuario cada 15 minutos
const FAIL_WINDOW = 15 * 60e3;

const hash = t => crypto.createHash('sha256').update(t).digest('hex');

class TvLink {
  /** open(user): abre una sesión de ese usuario y devuelve { token } (auth.open) */
  constructor({ open, now = () => Date.now() }) {
    this.open = open;
    this.now = now;
    this.links = new Map();    // hash del secreto → { code, exp, user } (user: ya confirmado)
    this.codes = new Map();    // código → hash del secreto
    this.starts = new Map();   // ip → [instantes]
    this.fails = new Map();    // usuario → [instantes]
  }

  /** La tele pide un código. Devuelve { code, secret, expiresIn } (segundos) */
  start(ip = '') {
    this.prune();
    const t = this.now();
    const recent = (this.starts.get(ip) || []).filter(x => t - x < TTL);
    if (recent.length >= STARTS_PER_IP) throw Object.assign(new Error('Demasiados códigos seguidos: espera unos minutos'), { status: 429 });
    recent.push(t);
    this.starts.set(ip, recent);
    let code;
    do code = Array.from(crypto.randomBytes(CODE_LEN), b => ALPHABET[b % ALPHABET.length]).join('');
    while (this.codes.has(code));
    const secret = crypto.randomBytes(32).toString('base64url');
    this.links.set(hash(secret), { code, exp: t + TTL, user: null });
    this.codes.set(code, hash(secret));
    return { code, secret, expiresIn: TTL / 1000 };
  }

  /** La tele pregunta: { status: 'pending' | 'expired' } o, una sola vez, { status: 'ok', user, token } */
  poll(secret) {
    const key = hash(String(secret || ''));
    const l = this.links.get(key);
    if (!l || l.exp < this.now()) { this.drop(key); return { status: 'expired' }; }
    if (!l.user) return { status: 'pending' };
    this.drop(key);
    // la sesión se abre al recogerla: si la tele no llega a preguntar, no queda ninguna sesión suelta
    return { status: 'ok', user: l.user, token: this.open(l.user).token };
  }

  /** El usuario (con sesión en la web) escribe el código: la tele queda vinculada a su cuenta */
  confirm(code, user) {
    this.prune();
    const t = this.now();
    const fails = (this.fails.get(user) || []).filter(x => t - x < FAIL_WINDOW);
    if (fails.length >= FAILS_PER_USER) throw Object.assign(new Error('Demasiados códigos equivocados: espera unos minutos'), { status: 429 });
    const clean = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const key = this.codes.get(clean);
    const l = key && this.links.get(key);
    if (!l || l.exp < t || l.user) {
      fails.push(t);
      this.fails.set(user, fails);
      throw Object.assign(new Error('Ese código no es válido o ha caducado. Mira el que sale ahora en la tele'), { status: 400 });
    }
    l.user = user;
    // el código ya no vale para otra cosa; la tele lo recoge con su secreto en la siguiente pregunta
    this.codes.delete(clean);
    l.exp = Math.max(l.exp, t + 2 * 60e3);
    return { ok: true };
  }

  drop(key) {
    const l = this.links.get(key);
    if (l) this.codes.delete(l.code);
    this.links.delete(key);
  }

  prune() {
    const t = this.now();
    for (const [k, l] of this.links) if (l.exp < t) this.drop(k);
    for (const [ip, list] of this.starts) if (!list.some(x => t - x < TTL)) this.starts.delete(ip);
    for (const [u, list] of this.fails) if (!list.some(x => t - x < FAIL_WINDOW)) this.fails.delete(u);
  }
}

module.exports = { TvLink, ALPHABET };
