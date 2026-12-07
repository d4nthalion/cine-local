// Notificaciones push a la app de Android con Firebase Cloud Messaging (API HTTP v1, sin dependencias).
//
// Configuración: dos ficheros de la consola de Firebase en la carpeta de datos (o donde digan las variables):
//   - firebase-service-account.json (Configuración del proyecto › Cuentas de servicio › Generar nueva clave privada):
//     con él el servidor firma y manda los avisos  · FIREBASE_SERVICE_ACCOUNT
//   - google-services.json (la app Android com.cinelocal.android del proyecto): la app lo pide al servidor
//     para conectarse a Firebase, así el APK no lleva nada de un proyecto concreto  · FIREBASE_ANDROID_CONFIG
//
// El aviso que se manda es sólo «comprueba ahora» (un mensaje de datos de prioridad alta): la app pide al servidor
// sus peticiones y su campana y enseña lo nuevo con su propio aviso, igual que hace cada ~15 min sin push.
// Por eso aquí sólo se decide a quién despertar: a quien tiene algo nuevo que la app avisaría (wake()).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { store } = require('./store');

const PACKAGE = 'com.cinelocal.android';
const b64url = b => Buffer.from(b).toString('base64url');

class Push {
  /** due(user): la hora de lo más nuevo que su app avisaría (0 si nada) */
  constructor(dir, { fetch = globalThis.fetch, due, env = process.env, log = console } = {}) {
    this.fetch = fetch;
    this.due = due;
    this.log = log;
    this.store = store(dir, 'push.json', { devices: {}, last: {} });
    const read = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
    this.account = read(env.FIREBASE_SERVICE_ACCOUNT || path.join(dir, 'firebase-service-account.json'));
    this.android = this.clientOf(read(env.FIREBASE_ANDROID_CONFIG || path.join(dir, 'google-services.json')));
    if (this.account && !this.account.private_key) this.account = null;
    this.token = null;
  }

  get enabled() { return !!(this.account && this.android); }

  /** De google-services.json, lo que necesita FirebaseOptions en la app */
  clientOf(g) {
    if (!g?.project_info) return null;
    const c = (g.client || []).find(c => c.client_info?.android_client_info?.package_name === PACKAGE);
    if (!c) return null;
    return {
      projectId: g.project_info.project_id, senderId: String(g.project_info.project_number),
      appId: c.client_info.mobilesdk_app_id, apiKey: c.api_key?.[0]?.current_key
    };
  }

  config() { return this.enabled ? { enabled: true, android: this.android } : { enabled: false }; }

  /** Un móvil de [user]: lo que ya tenía pendiente no se le avisa (sólo lo que llegue a partir de ahora) */
  register(user, token, device) {
    if (typeof token !== 'string' || token.length < 20 || token.length > 4096) throw Object.assign(new Error('Token no válido'), { status: 400 });
    const name = String(user).toLowerCase(), d = this.store.data;
    d.devices[token] = { user: String(user), device: String(device || '').slice(0, 80), at: Date.now() };
    d.last[name] = Math.max(d.last[name] || 0, this.due?.(String(user)) || 0);
    this.store.save();
    return { ok: true };
  }

  unregister(token) {
    if (this.store.data.devices[token]) { delete this.store.data.devices[token]; this.store.save(); }
    return { ok: true };
  }

  users() { return [...new Set(Object.values(this.store.data.devices).map(d => d.user))]; }

  /**
   * Despierta a los móviles de [users] (todos los que tienen móvil, con null) que tengan algo nuevo que avisar.
   * Se espera un momento: lo que cambia junto (varias peticiones resueltas a la vez) va en un solo aviso.
   */
  wake(users = null) {
    if (!this.enabled) return;
    for (const u of users || this.users()) (this.pending ||= new Set()).add(String(u).toLowerCase());
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush().catch(e => this.log.error('Push:', e.message)), 1500);
    this.timer.unref?.();
  }

  async flush() {
    const names = [...(this.pending || [])];
    this.pending = new Set();
    const d = this.store.data;
    for (const name of names) {
      const tokens = Object.keys(d.devices).filter(t => d.devices[t].user.toLowerCase() === name);
      if (!tokens.length) continue;
      const due = this.due?.(d.devices[tokens[0]].user) || 0;
      if (!(due > (d.last[name] || 0))) continue;
      d.last[name] = due;
      this.store.save();
      for (const t of tokens) await this.send(t);
    }
  }

  /** Mensaje de datos «check» a un móvil; si Firebase dice que ya no existe, se olvida */
  async send(token) {
    const res = await this.fetch(`https://fcm.googleapis.com/v1/projects/${this.android.projectId}/messages:send`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + await this.accessToken(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: { token, data: { t: 'check' }, android: { priority: 'HIGH', ttl: '86400s' } } })
    });
    if (res.ok) return true;
    const body = await res.text().catch(() => '');
    if (res.status === 404 || /UNREGISTERED|registration-token-not-registered|not a valid FCM registration token/.test(body)) this.unregister(token);
    else this.log.error('Push: Firebase respondió', res.status, body.slice(0, 300));
    return false;
  }

  /** Token de acceso OAuth de la cuenta de servicio (JWT firmado con su clave), que dura una hora */
  async accessToken() {
    if (this.token && this.token.until > Date.now() + 60e3) return this.token.value;
    const now = Math.floor(Date.now() / 1000), a = this.account;
    const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claim = b64url(JSON.stringify({
      iss: a.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: a.token_uri || 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600
    }));
    const sig = crypto.createSign('RSA-SHA256').update(head + '.' + claim).sign(a.private_key).toString('base64url');
    const res = await this.fetch(a.token_uri || 'https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claim}.${sig}` })
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j.access_token) throw new Error('No se pudo entrar en Firebase: ' + (j.error_description || j.error || res.status));
    this.token = { value: j.access_token, until: Date.now() + (j.expires_in || 3600) * 1000 };
    return this.token.value;
  }
}

module.exports = { Push };
