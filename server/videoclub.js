// Videoclub 3D (server/web/vc/): la decoración de cada usuario, guardada en videoclub.json
// { users: { [usuario en minúsculas]: { decor: [{ type, room, x, z, ry, m }], walls: { [sala]: color }, at } } }
// (m: la película de un cartel, por su id de la biblioteca)
// Cada mueble va en coordenadas de su sala, así no se descoloca si aparece una sala nueva y cambia el plano.

const ID = /^[a-z0-9-]{1,40}$/;
const MAX_DECOR = 400;
const num = (v, lim) => Number.isFinite(+v) ? Math.max(-lim, Math.min(lim, Math.round(+v * 1000) / 1000)) : 0;

/** Lo que manda el navegador, limpio: tipos y salas con nombre corto, números acotados y nada más */
function clean(b) {
  const decor = (Array.isArray(b?.decor) ? b.decor : []).slice(0, MAX_DECOR)
    .filter(d => d && ID.test(String(d.type)) && ID.test(String(d.room)))
    .map(d => ({ type: String(d.type), room: String(d.room), x: num(d.x, 60), z: num(d.z, 60), ry: num(d.ry, 100), ...(typeof d.m === 'string' && /^[\w:.-]{1,80}$/.test(d.m) ? { m: d.m } : {}) }));
  const walls = {};
  for (const [k, v] of Object.entries(b?.walls && typeof b.walls === 'object' ? b.walls : {}).slice(0, 60)) {
    if (ID.test(k) && Number.isInteger(v) && v >= 0 && v <= 0xffffff) walls[k] = v;
  }
  return { decor, walls };
}

class Videoclub {
  constructor(store) { this.store = store; }
  get(user) { return this.store.data.users[String(user).toLowerCase()] || null; }
  set(user, body) {
    const v = { ...clean(body), at: Date.now() };
    this.store.data.users[String(user).toLowerCase()] = v;
    this.store.save();
    return v;
  }
}

module.exports = { Videoclub, clean };
