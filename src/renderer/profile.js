// Perfil de cada usuario en la web y en la app de escritorio (con el servidor): cabecera con foto, nombre, frase y
// fondo; las cifras del año; las películas y series favoritas (4 casillas y una 5.ª opcional); lo último visto (de
// CineLocal y del diario de Letterboxd) y, con el permiso social, los perfiles de los demás.
// Los datos los da el servidor (server/profile.js). Usa lo de app.js (S, esc, modal…), que se carga después: aquí sólo
// se llama a ello cuando ya está todo cargado.

const PF = { cache: {}, rank: {}, map: {}, people: null, names: {}, drag: null };
/** El nombre visible de un usuario (el que eligió en su perfil) */
const whoName = u => PF.names?.[String(u || '').toLowerCase()] || u;
const PF_MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** Si hay perfil: en la web y en el escritorio conectado al servidor (no con la biblioteca local) */
const profileOn = () => !!S.me && !LOCAL() && !!window.api.profile;
const myName = () => String(S.me?.user || '').toLowerCase();
/** El perfil que se ve: el de la dirección o el propio */
const profileName = () => String((onProfile() && S.route.id) || myName()).toLowerCase();
/** El perfil o una de sus páginas (objetivos, ranking) */
const onProfile = () => ['profile', 'profile-goals', 'profile-ranking', 'profile-achievements', 'profile-map'].includes(S.route.name);

/** Las iniciales, en un SVG: el texto normal se redondea a píxeles enteros y, según el tamaño, queda alto o bajo */
function pfInitials(t) {
  const size = t.length === 1 ? 21 : 17;   // en un círculo de 40; la mayúscula mide 0,7 de la letra
  return `<svg class="pf-ini" viewBox="0 0 40 40" aria-hidden="true"><text x="20" y="${(20 + size * 0.35).toFixed(2)}" font-size="${size}">${esc(t)}</text></svg>`;
}

/** Foto redonda del usuario (la suya o sus iniciales) */
function pfAvatar(p, cls = '') {
  const name = p?.name || p?.user || '?';
  const initials = name.split(/[\s._-]+/).filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase();
  return `<span class="pf-avatar ${cls}" style="--h:${hue(name)}">${p?.photo ? `<img src="${esc(imgSrc(p.photo))}" alt="">` : pfInitials(initials)}</span>`;
}

/** Los perfiles que puede ver y los nombres visibles de con quien tiene trato */
async function loadPeople() {
  try { const r = await window.api.profile.people(); PF.people = r.people || []; PF.names = r.names || {}; }
  catch { PF.people = []; }
}

/** El botón del perfil de la barra de arriba: la foto o las iniciales */
function paintProfileButton() {
  const b = $('#btnProfile');
  if (!b) return;
  b.classList.toggle('hidden', !profileOn());
  if (profileOn()) b.innerHTML = pfAvatar(S.me.profile || { user: S.me.user }, 'sm');
  paintPeople();
  if (profileOn() && !PF.people) loadPeople().then(() => { paintPeople(); if (Object.keys(PF.names).length > 1) render(true); });
}

/** Los demás perfiles: el icono de personas de la barra (si hay alguien a quien ver) y su ventanita */
let peopleOpen = false;
function paintPeople() {
  const people = profileOn() ? (PF.people || []).filter(x => x.user !== myName()) : [];
  if (!people.length) peopleOpen = false;
  $('#peopleWrap').classList.toggle('hidden', !people.length);
  $('#btnPeople').setAttribute('aria-expanded', peopleOpen);
  const box = $('#peoplePanel');
  box.classList.toggle('hidden', !peopleOpen);
  if (!peopleOpen) return;
  const now = w => { const tmdb = (/^(?:movie|series):(\d+)$/.exec(w.key) || [])[1], it = (w.item && byId(w.item)) || (tmdb && ownedOf({ type: w.type, tmdb: +tmdb })); return it ? T(it) : w.title; };
  box.innerHTML = `<div class="notif-h">Otros perfiles</div><div class="notif-list">${people.map(x => `<button class="notif-it" data-person="${esc(x.user)}">${pfAvatar(x, 'sm')}
    <span class="nt"><span>${esc(x.name)}</span>${x.watching ? `<small>Viendo ${esc(now(x.watching))}</small>` : ''}</span></button>`).join('')}</div>`;
}
document.querySelector('#btnPeople').addEventListener('click', () => {
  peopleOpen = !peopleOpen;
  paintPeople();
  if (peopleOpen) loadPeople().then(paintPeople);   // lo que están viendo, al día
});
document.querySelector('#peoplePanel').addEventListener('click', e => {
  const b = e.target.closest('[data-person]');
  if (!b) return;
  peopleOpen = false;
  paintPeople();
  if (S.route.name !== 'profile' || b.dataset.person !== profileName()) go('profile', { id: b.dataset.person });
});
// se cierra al pulsar fuera (en la captura: la campana no deja pasar sus clics) o con Escape
document.addEventListener('click', e => { if (peopleOpen && !e.target.closest('#peopleWrap')) { peopleOpen = false; paintPeople(); } }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && peopleOpen) { peopleOpen = false; paintPeople(); $('#btnPeople').focus(); } });

// con un «Viendo…» a la vista, se comprueba cada 30 s que sigue (o que ha cambiado de episodio)
setInterval(async () => {
  const name = S.route?.name === 'profile' && !document.hidden && profileOn() ? profileName() : null;
  const old = name && PF.cache[name]?.data;
  if (!old?.watching) return;
  const data = await window.api.profile.get(name).catch(() => null);
  if (!data || PF.cache[name]?.data !== old) return;
  const id = w => w ? w.key + (w.label || '') : '';
  if (id(data.watching) === id(old.watching)) return;
  PF.cache[name] = { data, at: Date.now() };
  if (S.route.name === 'profile' && profileName() === name) render(true);
}, 30e3);

async function loadProfile(name, force = false) {
  const c = PF.cache[name];
  if (c && !force && (c.loading || Date.now() - c.at < 30e3)) return;
  PF.cache[name] = { ...(c || {}), loading: true };
  try {
    const data = await window.api.profile.get(name);
    PF.cache[name] = { data, at: Date.now() };
  } catch (e) { PF.cache[name] = { error: errText(e), at: Date.now() }; }
  if (!PF.people) await loadPeople();
  if (onProfile() && profileName() === name) render(true);
  else if (S.route.name === 'home' && name === myName() && JSON.stringify(c?.data?.plan || null) !== JSON.stringify(PF.cache[name]?.data?.plan || null)) render(true);
}

/** Lo guardado: el perfil que devuelve el servidor, y el nombre y la foto de la barra si es el propio */
function profileSaved(p) {
  PF.cache[p.user] = { data: p, at: Date.now() };
  if (p.mine && S.me) { S.me.profile = { user: p.user, name: p.name, photo: p.photo }; paintProfileButton(); }
  if (onProfile() && profileName() === p.user) render(true);
}
async function profileSet(q, ok) {
  try { profileSaved(await window.api.profile.set(q)); if (ok) toast(ok, 'ok'); return true; }
  catch (e) { toast(errText(e), 'error'); return false; }
}

// ---------- la página
/** Lo que se enseña mientras llega el perfil (o si no llega); '' si ya está */
function profileWait() {
  if (!profileOn()) return `<div class="page"><div class="empty"><h2>El perfil necesita el servidor</h2><p>Conéctate a CineLocal Server para tener perfil.</p></div></div>`;
  const name = profileName(), c = PF.cache[name];
  if (!c?.data) {
    if (!c?.loading && !c?.error) loadProfile(name);
    return c?.error ? `<div class="page"><div class="empty"><h2>${esc(c.error)}</h2></div></div>` : `<div class="page"><div class="loading"><div class="spinner"></div></div></div>`;
  }
  return '';
}
function viewProfile() {
  const wait = profileWait();
  if (wait) return wait;
  const p = PF.cache[profileName()].data, mine = p.mine;
  const since = p.since ? new Date(p.since) : null;
  const sub = [
    `@${esc(p.user)}`,
    since ? `En CineLocal desde ${PF_MONTHS[since.getMonth()]} de ${since.getFullYear()}` : '',
    p.letterboxd ? `<button class="link-btn pf-lb" data-url="https://letterboxd.com/${esc(encodeURIComponent(p.letterboxd))}/"><span class="lb-logo sm"><i></i><i></i><i></i></span>${esc(p.letterboxd)}</button>` : ''
  ].filter(Boolean).join('<i class="dot"></i>');
  const st = p.stats || {};
  const tile = (n, label, title = '') => `<div class="pf-stat" ${title ? `title="${esc(title)}"` : ''}><b>${Number(n || 0).toLocaleString('es-ES')}</b><span>${label}</span></div>`;
  const bg = p.backdrop || p.movies.find(Boolean)?.backdrop || null;
  return `<div class="page pf-page">
    ${bg ? `<div class="pf-bg" style="background-image:url('${esc(imgSrc(bg))}')"></div>` : '<div class="pf-bg empty"></div>'}
    <div class="pf-head">
      ${mine ? `<button class="pf-photo-btn" data-pf="photo" title="Cambiar la foto">${pfAvatar(p, 'xl')}<span class="pf-photo-edit">${I.image}</span></button>` : pfAvatar(p, 'xl')}
      <div class="pf-id">
        <h1 class="page-title">${esc(p.name)}</h1>
        <div class="pf-sub">${sub}</div>
        ${p.bio ? `<p class="pf-bio">${esc(p.bio)}</p>` : mine ? `<p class="pf-bio muted">Aún no has escrito nada sobre ti.</p>` : ''}
        ${p.watching || p.affinity ? `<div class="pf-chips">${p.watching ? watchingChip(p.watching) : ''}${p.affinity ? `<span class="pf-chip" title="Películas vistas por los dos">${I.star}<b>${p.affinity.pct} %</b> de afinidad · ${p.affinity.common} ${p.affinity.common === 1 ? 'película' : 'películas'} en común</span>` : ''}</div>` : ''}
      </div>
      ${mine ? `<div class="pf-actions"><button class="btn btn-ghost btn-sm" data-pf="edit">Editar perfil</button><button class="btn btn-ghost btn-sm" data-pf="backdrop">${I.image}Fondo</button></div>` : ''}
    </div>
    <div class="pf-stats">
      ${tile(st.movies, `películas en ${st.year}`, 'Lo visto en CineLocal y lo que tiene fecha en tu diario de Letterboxd')}
      ${tile(st.episodes, `episodios en ${st.year}`)}
      ${tile(st.hours, `horas en ${st.year}`, 'Lo reproducido en CineLocal y lo marcado como visto a mano')}
      ${tile(st.streak, st.streak === 1 ? 'día seguido' : 'días seguidos', 'Días seguidos viendo algo, hasta hoy')}
      ${tile(st.total, 'películas en total', 'En CineLocal y en Letterboxd, sin repetir')}
    </div>
    ${favSection(p, 'movie')}
    ${favSection(p, 'series')}
    ${recentSection(p)}
    ${goalsSection(p)}
    ${rankingSection(p)}
    ${showcaseSection(p)}
    ${yearSection(p)}
    ${mapSection(p)}
    ${achievementsSection(p)}
    ${wrappedSection(p)}
  </div>`;
}

/** Favoritas: 4 casillas (o 5 con la opcional); en el propio, se eligen, se quitan y se ordenan arrastrando */
function favSection(p, type) {
  const k = type === 'movie' ? 'movies' : 'series', five = p[k + '5'];
  const list = p[k] || [], n = five ? 5 : 4;
  if (!p.mine && !list.some(Boolean)) return '';
  const slots = Array.from({ length: n }, (_, i) => favSlot(p, type, list[i] || null, i));
  const toggle = !p.mine ? '' : five
    ? `<button class="link-btn" data-pf="five" data-type="${type}" data-on="0">Volver a 4</button>`
    : `<button class="link-btn" data-pf="five" data-type="${type}" data-on="1">${I.plus}Añadir una 5.ª casilla</button>`;
  const fromLb = type === 'movie' && p.moviesFrom === 'letterboxd';
  const useLb = p.mine && type === 'movie' && !fromLb && p.lbFavs ? '<button class="link-btn" data-pf="lb-favs">Usar las de Letterboxd</button>' : '';
  return `<section class="pf-sec">
    <div class="pf-sec-h"><h2 class="section-title">${type === 'movie' ? 'Películas favoritas' : 'Series favoritas'}${fromLb ? ' <span class="count">de Letterboxd</span>' : ''}</h2>${toggle}${useLb}</div>
    <div class="pf-favs ${five ? 'five' : ''}">${slots.join('')}</div>
  </section>`;
}
function favSlot(p, type, e, i) {
  if (!e) return p.mine
    ? `<button class="pf-fav empty" data-pf="pick" data-type="${type}" data-i="${i}" data-slot="${i}">${I.plus}<span>Elegir</span></button>`
    : `<div class="pf-fav empty ghost"></div>`;
  const it = ownedOf(e);
  const open = it ? `data-open="${it.id}"` : e.tmdb ? `data-title-type="${type}" data-title-id="${e.tmdb}"` : '';
  const poster = (it && posterOf(it)) || e.poster;
  return `<div class="pf-fav" ${p.mine ? `draggable="true" data-slot="${i}" data-type="${type}"` : ''}>
    <div class="art" ${open} tabindex="0" title="${esc(e.title)}${e.year ? ` (${e.year})` : ''}">${poster ? `<img loading="lazy" src="${esc(imgSrc(poster))}" alt="" draggable="false">` : placeholder({ title: e.title, year: e.year, type })}</div>
    ${p.mine ? `<button class="pf-fav-x" data-pf="unfav" data-type="${type}" data-i="${i}" title="Quitar">${I.close}</button>` : ''}
  </div>`;
}

const pfAgo = at => {
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  const days = Math.round((d0 - new Date(at).setHours(0, 0, 0, 0)) / 864e5);
  if (days <= 0) return 'hoy';
  if (days === 1) return 'ayer';
  if (days < 7) return `hace ${days} días`;
  const d = new Date(at);
  return `${d.getDate()} ${PF_MONTHS[d.getMonth()].slice(0, 3)}${d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''}`;
};

/** Actividad reciente: CineLocal y Letterboxd juntos, lo último primero */
function recentSection(p) {
  const r = p.recent || [];
  if (!r.length) return p.mine ? `<section class="pf-sec"><h2 class="section-title">Actividad reciente</h2><p class="req-intro">Lo que veas en CineLocal saldrá aquí.</p></section>` : '';
  const cell = (o, i) => {
    const tmdb = o.tmdb || (/^(movie|series):(\d+)$/.exec(o.key) || [])[2];
    const it = (o.item && byId(o.item)) || (tmdb && ownedOf({ type: o.type, tmdb: +tmdb })) || null;
    const open = it ? `data-open="${it.id}"` : tmdb ? `data-title-type="${o.type}" data-title-id="${tmdb}"` : '';
    const poster = (it && posterOf(it)) || o.poster;
    const marks = [o.score != null && typeof fmtRating === 'function' ? `<b class="pf-stars ${ratingCls()}">${fmtRating(o.score)}</b>` : o.rating ? `<b class="pf-stars">${lbStars(o.rating)}</b>` : '', o.liked ? '<i class="pf-like">♥</i>' : '', o.rewatch ? `<i class="pf-re" title="Otra vez">${I.restart}</i>` : ''].join('');
    if (it && o.type === 'movie') o = { ...o, title: T(it) };
    return `<div class="pf-rec${i >= 4 ? ' more' : ''}" ${open} tabindex="0" title="${esc(o.title)}${o.from === 'letterboxd' ? ' · de tu diario de Letterboxd' : ''}">
      <div class="art">${poster ? `<img loading="lazy" src="${esc(imgSrc(poster))}" alt="">` : placeholder({ title: o.title, year: o.year, type: o.type })}
        ${o.from === 'letterboxd' ? '<span class="pf-src lb-logo sm"><i></i><i></i><i></i></span>' : ''}</div>
      <div class="cap"><div class="t">${esc(o.title)}</div><div class="s">${esc(o.label || (o.year || ''))}${marks ? ` <span class="pf-marks">${marks}</span>` : ''}</div><div class="s pf-when">${pfAgo(o.at)}</div></div>
    </div>`;
  };
  const more = r.length > 4 ? `<button class="link-btn" data-pf="recent-more">Ver más</button>` : '';
  return `<section class="pf-sec pf-recent-sec"><div class="pf-sec-h"><h2 class="section-title">Actividad reciente</h2>${more}</div><div class="pf-recent">${r.map(cell).join('')}</div></section>`;
}

// ---------- elegir una favorita: de la biblioteca o de TMDB (también lo que no tienes)
function pickFavorite(type) {
  return new Promise(resolve => {
    let done = false, q = '', timer = null, online = [], seq = 0;
    const finish = v => { if (done) return; done = true; closeModal(); resolve(v); };
    const m = modal(`<div class="modal-head"><h2>${type === 'movie' ? 'Elige una película' : 'Elige una serie'}</h2><p>De tu biblioteca o de TMDB, también las que no tienes.</p></div>
      <div class="pf-pick"><input type="search" class="pf-pick-q" placeholder="Busca por título…" spellcheck="false"><div class="pf-pick-res"></div></div>
      <div class="modal-foot"><button class="btn btn-ghost btn-sm" data-pick="cancel">Cancelar</button></div>`);
    m.classList.add('pf-pick-modal');
    const input = $('.pf-pick-q', m), box = $('.pf-pick-res', m);
    const fromLib = it => ({ ...(it.meta?.tmdbId ? { tmdb: it.meta.tmdbId } : { id: it.id }), type, title: T(it), year: Y(it), poster: posterOf(it), backdrop: it.meta?.backdrop?.replace('/original/', '/w1280/') || null });
    const paint = () => {
      const nq = normName(q);
      const lib = S.lib.items.filter(i => i.type === type && (!nq || normName(T(i)).includes(nq) || normName(i.title).includes(nq)))
        .sort((a, b) => nq ? (normName(T(a)).startsWith(nq) ? 0 : 1) - (normName(T(b)).startsWith(nq) ? 0 : 1) : 0).slice(0, nq ? 12 : 0);
      const have = new Set(lib.map(i => i.meta?.tmdbId).filter(Boolean));
      const rest = online.filter(r => !have.has(r.tmdb)).slice(0, 12);
      const cell = (e, tag) => `<button class="pf-pick-it" data-pick="${esc(JSON.stringify(e))}">
        <span class="art">${e.poster ? `<img loading="lazy" src="${esc(imgSrc(e.poster))}" alt="">` : placeholder({ title: e.title, year: e.year, type })}</span>
        <span class="t">${esc(e.title)}</span><span class="s">${[e.year, tag].filter(Boolean).join(' · ')}</span></button>`;
      box.innerHTML = !nq ? '<p class="req-intro">Escribe para buscar.</p>'
        : (lib.map(i => cell(fromLib(i), 'En tu biblioteca')).join('') + rest.map(e => cell(e, 'No la tienes')).join('')) || '<p class="req-intro">Nada con ese título.</p>';
    };
    const search = async () => {
      const mySeq = ++seq, asked = q.trim();
      if (asked.length < 2) { online = []; paint(); return; }
      try {
        const rs = await window.api.searchMeta({ type, query: asked });
        if (mySeq !== seq) return;
        online = rs.map(r => ({ tmdb: r.id, type, title: r.title, year: r.year ? +r.year : null, poster: r.poster || null, backdrop: r.backdrop || null }));
      } catch { online = []; }
      if (!done && mySeq === seq) paint();
    };
    input.addEventListener('input', () => { q = input.value; paint(); clearTimeout(timer); timer = setTimeout(search, 350); });
    m.addEventListener('click', ev => {
      const b = ev.target.closest('[data-pick]');
      if (!b) return;
      ev.stopPropagation();
      finish(b.dataset.pick === 'cancel' ? null : JSON.parse(b.dataset.pick));
    });
    paint();
    setTimeout(() => input.focus(), 30);
  });
}

/** Elegir una imagen del equipo, encuadrarla y subirla como foto o fondo */
function uploadProfileImage(kind) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/jpeg,image/png,image/webp';
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    const data = await cropImage(file, kind);
    if (!data) return;
    try { profileSaved(await window.api.profile.image({ kind, data })); toast(kind === 'photo' ? 'Foto cambiada' : 'Fondo cambiado', 'ok'); }
    catch (e) { toast(errText(e), 'error'); }
  };
  input.click();
}

/** «Editar perfil»: nombre visible, frase, Letterboxd y quitar la foto */
function editProfile(p) {
  const m = modal(`<div class="modal-head"><h2>Editar perfil</h2><p>Tu usuario (@${esc(p.user)}) no cambia; el nombre es el que se enseña.</p></div>
    <div class="pf-form">
      <label>Nombre<input id="pfName" maxlength="40" value="${esc(p.name === p.user ? '' : p.name)}" placeholder="${esc(p.user)}"></label>
      <label>Sobre ti<textarea id="pfBio" maxlength="160" rows="3" placeholder="Una frase: lo que te gusta ver, tu director favorito…">${esc(p.bio)}</textarea></label>
      <label>Usuario de Letterboxd<input id="pfLb" maxlength="60" value="${esc(p.letterboxd)}" placeholder="Para el enlace de tu perfil"></label>
      ${p.photo ? `<label class="pf-check"><input type="checkbox" id="pfNoPhoto"> Quitar la foto (vuelven las iniciales)</label>` : ''}
    </div>
    <div class="modal-foot" style="gap:10px"><button class="btn btn-ghost btn-sm" data-pfe="0">Cancelar</button><button class="btn btn-accent btn-sm" data-pfe="1">Guardar</button></div>`);
  m.addEventListener('click', async ev => {
    const b = ev.target.closest('[data-pfe]');
    if (!b) return;
    ev.stopPropagation();
    if (b.dataset.pfe === '0') { closeModal(); return; }
    const q = { name: $('#pfName', m).value, bio: $('#pfBio', m).value, letterboxd: $('#pfLb', m).value };
    if ($('#pfNoPhoto', m)?.checked) q.photo = '';
    b.disabled = true;
    if (await profileSet(q, 'Perfil guardado')) closeModal(); else b.disabled = false;
  });
  setTimeout(() => $('#pfName', m)?.focus(), 30);
}

/** El fondo: uno de sus favoritas o de lo último visto, uno subido o ninguno */
function pickBackdrop(p) {
  const opts = [...new Set([p.backdrop, ...p.movies.map(e => e?.backdrop), ...p.series.map(e => e?.backdrop),
    ...(p.recent || []).map(o => o.backdrop)].filter(u => u && /^https:/.test(u)))].slice(0, 24);
  const m = modal(`<div class="modal-head"><h2>Fondo del perfil</h2><p>De tus favoritas y lo último que has visto, o una imagen tuya.</p></div>
    <div class="coll-imgs pf-bgs">
      <button class="coll-img coll-upload wide" data-pfb="upload">${I.plus}<span>Subir imagen</span></button>
      <button class="coll-img wide ${!p.backdrop ? 'on' : ''}" data-pfb=""><span>Automático</span></button>
      ${p.backdrop && !/^https:/.test(p.backdrop) ? `<button class="coll-img wide on" data-pfb="${esc(p.backdrop)}"><img src="${esc(imgSrc(p.backdrop))}" alt=""></button>` : ''}
      ${opts.map(u => `<button class="coll-img wide ${u === p.backdrop ? 'on' : ''}" data-pfb="${esc(u)}"><img loading="lazy" src="${esc(u.replace('/w1280/', '/w300/').replace('/original/', '/w300/'))}" alt=""></button>`).join('')}
    </div>
    <div class="modal-foot"><button class="btn btn-ghost btn-sm" data-pfb-close>Cerrar</button></div>`);
  m.addEventListener('click', async ev => {
    if (ev.target.closest('[data-pfb-close]')) { ev.stopPropagation(); closeModal(); return; }
    const b = ev.target.closest('[data-pfb]');
    if (!b) return;
    ev.stopPropagation();
    if (b.dataset.pfb === 'upload') { closeModal(); uploadProfileImage('backdrop'); return; }
    if (b.dataset.pfb === (p.backdrop || '')) { closeModal(); return; }
    if (await profileSet({ backdrop: b.dataset.pfb }, 'Fondo cambiado')) closeModal();
  });
}

/** Las favoritas de un tipo con un cambio (casilla i = e, o null para vaciarla) */
function favsWith(p, type, i, e) {
  const k = type === 'movie' ? 'movies' : 'series';
  const list = [...(p[k] || [])];
  while (list.length <= i) list.push(null);
  list[i] = e;
  return { [k]: list };
}

// ---------- clics y arrastrar
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-pf]');
  if (b?.id === 'btnProfile' || e.target.closest('#btnProfile')) { go('profile'); return; }
  if (!b || !onProfile()) return;
  const p = PF.cache[profileName()]?.data;
  const act = b.dataset.pf;
  if (act === 'recent-more') {
    const sec = b.closest('.pf-recent-sec'), on = sec.classList.toggle('all');
    b.textContent = on ? 'Ver menos' : 'Ver más';
    return;
  }
  if (act === 'sub') { const own = profileName() === myName(); go(b.dataset.sub, own ? {} : { id: profileName() }); return; }
  if (act === 'open') { if (S.route.name !== 'profile' || b.dataset.user !== profileName()) go('profile', b.dataset.user === myName() ? {} : { id: b.dataset.user }); return; }
  if (act === 'rank-up' || act === 'rank-down') { e.stopPropagation(); moveRank(b.dataset.key, act === 'rank-up' ? -1 : 1); return; }
  if (act.startsWith('rank-')) {
    const d = PF.rank[myName()]?.data;
    if (!d?.mine || S.route.name !== 'profile-ranking') return;
    e.stopPropagation();
    if (act === 'rank-pick') pickRanking(d);
    else if (act === 'rank-top') saveRankPicks(d.all.slice(0, 10).map(x => x.key));
    else if (act === 'rank-rm') saveRankPicks(d.ranking.map(x => x.key).filter(k => k !== b.dataset.key));
    return;
  }
  if (!p?.mine) return;
  if (act === 'edit') editProfile(p);
  else if (act === 'photo') uploadProfileImage('photo');
  else if (act === 'backdrop') pickBackdrop(p);
  else if (act === 'five') {
    const k = b.dataset.type === 'movie' ? 'movies' : 'series';
    profileSet({ [k + '5']: b.dataset.on === '1' });
  } else if (act === 'pick') {
    const type = b.dataset.type, chosen = await pickFavorite(type);
    if (!chosen) return;
    const k = type === 'movie' ? 'movies' : 'series';
    const key = chosen.tmdb ? `${type}:${chosen.tmdb}` : 'id:' + chosen.id;
    if ((p[k] || []).some(x => x?.key === key)) return toast('Ya está entre tus favoritas', 'info');
    profileSet(favsWith(p, type, +b.dataset.i, chosen));
  } else if (act === 'lb-favs') {
    profileSet({ moviesFrom: 'letterboxd' });
  } else if (act === 'unfav') {
    e.stopPropagation();
    profileSet(favsWith(p, b.dataset.type, +b.dataset.i, null));
  }
}, true);

document.addEventListener('dragstart', e => {
  const s = e.target.closest?.('.pf-fav[draggable]');
  if (!s) return;
  PF.drag = { type: s.dataset.type, from: +s.dataset.slot };
  e.dataTransfer.effectAllowed = 'move';
  s.classList.add('dragging');
});
document.addEventListener('dragend', () => { PF.drag = null; $$('.pf-fav.dragging, .pf-fav.over').forEach(x => x.classList.remove('dragging', 'over')); });
document.addEventListener('dragover', e => {
  const s = PF.drag && e.target.closest?.('.pf-fav[data-slot]');
  if (!s || s.dataset.type !== PF.drag.type) return;
  e.preventDefault();
  $$('.pf-fav.over').forEach(x => x !== s && x.classList.remove('over'));
  s.classList.add('over');
});
document.addEventListener('drop', e => {
  const s = PF.drag && e.target.closest?.('.pf-fav[data-slot]');
  if (!s || s.dataset.type !== PF.drag.type) return;
  e.preventDefault();
  const p = PF.cache[profileName()]?.data, { type, from } = PF.drag, to = +s.dataset.slot;
  PF.drag = null;
  if (!p?.mine || from === to) return;
  const k = type === 'movie' ? 'movies' : 'series';
  const list = [...(p[k] || [])];
  while (list.length < Math.max(from, to) + 1) list.push(null);
  [list[from], list[to]] = [list[to], list[from]];
  // al momento en pantalla; luego lo que diga el servidor
  PF.cache[p.user] = { data: { ...p, [k]: list }, at: Date.now() };
  render(true);
  profileSet({ [k]: list });
});

// ---------- objetivos ----------
const GOAL_STATUS = {
  done: g => `Cumplido${g.progress.doneAt ? ' el ' + pfDate(g.progress.doneAt) : ''}`,
  ahead: () => 'Adelantado', ontrack: () => 'Al día', open: () => 'Sin plazo', soon: g => `Empieza el ${pfDate(g.start)}`,
  late: g => g.progress.over ? `Fuera de plazo · faltan ${g.progress.behind}` : `Te ${g.progress.behind === 1 ? 'falta' : 'faltan'} ${g.progress.behind}`
};
const pfDate = (v, year = true) => {
  const d = typeof v === 'string' ? new Date(v + 'T12:00:00') : new Date(v);
  return `${d.getDate()} de ${PF_MONTHS[d.getMonth()]}${year && d.getFullYear() !== new Date().getFullYear() ? ' de ' + d.getFullYear() : ''}`;
};
const goalById = (p, id) => (p?.goals || []).find(g => g.id === id);
const goalTerms = g => [
  g.kind === 'count' ? `Reto de ${g.year}` : g.source?.name ? `De ${g.source.kind === 'director' ? '' : '«'}${g.source.name}${g.source.kind === 'director' ? '' : '»'}` : '',
  g.perMonth ? `${g.perMonth} al mes` : '',
  g.start && g.progress.status !== 'soon' ? `desde el ${pfDate(g.start)}` : '',
  g.deadline ? `hasta el ${pfDate(g.deadline)}` : '',
  g.kind === 'set' && g.progress.before ? `${g.progress.before} ya ${g.progress.before === 1 ? 'vista' : 'vistas'} antes` : ''
].filter(Boolean).join(' · ');

/** Una película de un objetivo, con su marca: vista, ya vista antes o pendiente */
function goalCell(e, state) {
  const it = ownedOf(e);
  const open = it ? `data-open="${it.id}"` : e.tmdb ? `data-title-type="${e.type}" data-title-id="${e.tmdb}"` : '';
  const poster = (it && posterOf(it)) || e.poster;
  return `<div class="pf-gcell ${state || ''}" ${open} tabindex="0" title="${esc(e.title)}${e.year ? ` (${e.year})` : ''}${state === 'before' ? ' · ya la habías visto' : ''}${!it ? ' · no la tienes' : ''}">
    <div class="art">${poster ? `<img loading="lazy" src="${esc(imgSrc(poster))}" alt="">` : placeholder({ title: e.title, year: e.year, type: e.type })}
      ${state === 'done' ? `<span class="pf-gmark">${I.check}</span>` : state === 'before' ? '<span class="pf-gmark before">Ya vista</span>' : ''}
      ${!it ? '<span class="pf-gmiss">No la tienes</span>' : ''}</div>
  </div>`;
}

function goalCard(p, g) {
  const pr = g.progress, pct = pr.total ? Math.round(pr.done / pr.total * 100) : 0;
  const next = g.kind === 'set' ? g.items.filter(e => pr.items[e.key] === 'todo').slice(0, 6) : [];
  return `<button class="pf-goal ${pr.status}" data-pf="goal" data-goal="${esc(g.id)}">
    <div class="pf-goal-top"><span class="t">${esc(g.title)}</span><span class="pf-gstatus ${pr.status}">${esc(GOAL_STATUS[pr.status](g))}</span></div>
    <div class="pf-bar"><i style="width:${pct}%"></i></div>
    <div class="pf-goal-n"><b>${pr.done}</b> / ${pr.total}<span>${esc(goalTerms(g))}</span></div>
    ${next.length ? `<div class="pf-goal-next">${next.map(e => {
      const it = ownedOf(e), poster = (it && posterOf(it)) || e.poster;
      return `<span class="art">${poster ? `<img loading="lazy" src="${esc(imgSrc(poster))}" alt="">` : placeholder({ title: e.title, year: e.year, type: e.type })}</span>`;
    }).join('')}</div>` : ''}
  </button>`;
}

/** El plan del mes: lo que toca ver de cada objetivo con cuota (o con fecha límite), alternando */
function planBlock(p, { home = false } = {}) {
  const plan = p?.plan;
  if (!plan || (!plan.items.length && !plan.quota)) return '';
  const mes = PF_MONTHS[+plan.month.slice(5) - 1];
  const title = `${home ? 'Tu plan' : 'Plan'} de ${mes} · ${plan.done} / ${plan.quota}`;
  if (home) return plan.items.length ? row(title, plan.items.map(e => listEntryCard(e).replace('<div class="cap">', `<div class="cap"><div class="pf-plan-tag">${esc(e.goalTitle)}</div>`)).join(''), 'plan', 'profile-goals') : '';
  return `<div class="pf-plan">
    <div class="pf-sec-h"><h3>${esc(title)}</h3>${plan.items.length ? '' : '<span class="pf-gstatus done">Hecho este mes</span>'}</div>
    ${plan.items.length ? `<div class="pf-plan-items">${plan.items.map(e => `<div class="pf-plan-it">${goalCell(e, 'todo')}<div class="pf-plan-tag">${esc(e.goalTitle)}</div></div>`).join('')}</div>` : ''}
  </div>`;
}

/** Fila del plan del mes en Inicio (con el perfil propio ya cargado) */
function planRow() {
  if (!profileOn()) return '';
  return planBlock(PF.cache[myName()]?.data, { home: true });
}

/** En el perfil, sólo el reto de películas del año; los demás objetivos y el plan del mes, en su página */
function goalsSection(p) {
  const goals = p.goals || [];
  if (!p.mine && !goals.length) return '';
  const y = new Date().getFullYear();
  const main = goals.filter(g => g.kind === 'count').sort((a, b) => (b.year === y) - (a.year === y) || (a.progress.status === 'done') - (b.progress.status === 'done') || b.year - a.year)[0];
  const open = goals.filter(g => g.progress.status !== 'done').length;
  const more = goals.length ? `<button class="link-btn" data-pf="sub" data-sub="profile-goals">Ver más ›</button>` : '';
  return `<section class="pf-sec pf-goals-sec">
    <div class="pf-sec-h"><h2 class="section-title">Objetivos</h2>${more}</div>
    ${main ? `<div class="pf-goals">${goalCard(p, main)}</div>`
      : goals.length ? `<p class="req-intro">${open ? `${open} en marcha` : 'Todos cumplidos'}${p.mine ? `. Con un reto de películas al año, saldría aquí. <button class="link-btn" data-pf="goal-new">${I.plus}Nuevo objetivo</button>` : ''}</p>` : goalsEmpty}
  </section>`;
}
const goalsEmpty = `<div class="pf-goal-empty"><p>Marca lo que quieres ver: un reto de películas al año, la filmografía de un director, una lista o las que elijas a mano. Aquí verás cómo vas y qué te toca cada mes.</p>
          <button class="btn btn-accent btn-sm" data-pf="goal-new">Nuevo objetivo</button></div>`;

/** La cabecera de una página del perfil: volver, el título y de quién es */
const subHead = (p, title, extra = '') => `<button class="btn btn-ghost btn-sm saga-back" data-action="back">${I.left}Volver</button>
    <div class="pf-sub-top"><h1 class="page-title">${title}</h1>${p.mine ? '' : `<button class="pf-person" data-pf="open" data-user="${esc(p.user)}">${pfAvatar(p)}<span>${esc(p.name)}</span></button>`}${extra}</div>`;

/** /perfil/objetivos: el plan del mes, los que están en marcha y los cumplidos */
function viewProfileGoals() {
  const wait = profileWait();
  if (wait) return wait;
  const p = PF.cache[profileName()].data, goals = p.goals || [];
  const open = goals.filter(g => g.progress.status !== 'done'), done = goals.filter(g => g.progress.status === 'done')
    .sort((a, b) => (b.progress.doneAt || 0) - (a.progress.doneAt || 0));
  return `<div class="page">${subHead(p, 'Objetivos', p.mine && goals.length ? `<button class="btn btn-accent btn-sm" data-pf="goal-new">Nuevo objetivo</button>` : '')}
    ${planBlock(p)}
    ${open.length ? `<div class="pf-goals">${open.map(g => goalCard(p, g)).join('')}</div>` : ''}
    ${done.length ? `<h3 class="pf-sub-h">Cumplidos</h3><div class="pf-goals done">${done.map(g => goalCard(p, g)).join('')}</div>` : ''}
    ${goals.length ? '' : p.mine ? goalsEmpty : '<p class="req-intro">Aún no tiene objetivos.</p>'}
  </div>`;
}

/** Un objetivo entero: todas sus películas con su marca */
function showGoal(p, g) {
  const pr = g.progress;
  const body = g.kind === 'set'
    ? `<div class="pf-gitems">${g.items.map(e => goalCell(e, pr.items[e.key])).join('')}</div>`
    : `<p class="req-intro">Cuenta cada película distinta que veas en ${g.year}, en CineLocal o con fecha en tu diario de Letterboxd.</p>`;
  const m = modal(`<div class="modal-head"><h2>${esc(g.title)}</h2>
      <p><b>${pr.done} de ${pr.total}</b> · ${esc(GOAL_STATUS[pr.status](g))}${goalTerms(g) ? ' · ' + esc(goalTerms(g)) : ''}</p>
      <div class="pf-bar"><i style="width:${pr.total ? Math.round(pr.done / pr.total * 100) : 0}%"></i></div></div>
    <div class="pf-goal-body">${body}</div>
    <div class="modal-foot">${p.mine ? `<button class="btn btn-ghost btn-sm danger" data-gv="delete">Borrar</button><span style="flex:1"></span><button class="btn btn-ghost btn-sm" data-gv="edit">Editar</button>` : ''}<button class="btn btn-ghost btn-sm" data-gv="close">Cerrar</button></div>`);
  m.classList.add('pf-goal-modal');
  m.addEventListener('click', async ev => {
    const b = ev.target.closest('[data-gv]');
    // una película: abre su ficha (lo hace app.js); el cuadro se cierra
    if (!b) { if (ev.target.closest('[data-open], [data-title-id]')) closeModal(); return; }
    ev.stopPropagation();
    if (b.dataset.gv === 'close') closeModal();
    else if (b.dataset.gv === 'edit') { closeModal(); editGoal(g); }
    else if (b.dataset.gv === 'delete') {
      if (!confirm(`¿Borrar el objetivo «${g.title}»?`)) return;
      try { profileSaved(await window.api.profile.goal({ op: 'delete', id: g.id })); closeModal(); toast('Objetivo borrado', 'ok'); }
      catch (e) { toast(errText(e), 'error'); }
    }
  });
}

// ---------- el editor de un objetivo (una página, para poder buscar películas encima)
function goalState(g = null) {
  const y = new Date().getFullYear();
  return g
    ? { id: g.id, kind: g.kind, title: g.title, items: (g.items || []).map(e => ({ ...e })), target: g.target || 50, year: g.year || y,
        start: g.start || '', deadline: g.deadline || '', perMonth: g.perMonth || '', countBefore: !!g.countBefore, source: g.source || null }
    : { kind: 'set', title: '', items: [], target: 50, year: y, start: '', deadline: '', perMonth: '', countBefore: false, source: null };
}
function editGoal(g = null) {
  S.goalEdit = goalState(g);
  go('goal-edit', g ? { id: g.id } : {});
}

function viewGoalEdit() {
  // al recargar la página (o con «Adelante»): el objetivo de la dirección, cuando llega el perfil
  if (!S.goalEdit || (S.goalEdit.id || '') !== (S.route.id || '')) {
    const p = PF.cache[myName()]?.data;
    if (S.route.id && !p) { loadProfile(myName()); return `<div class="page"><div class="loading"><div class="spinner"></div></div></div>`; }
    const g = S.route.id ? goalById(p, S.route.id) : null;
    if (S.route.id && !g) return `<div class="page"><div class="empty"><h2>Ese objetivo ya no está</h2></div></div>`;
    S.goalEdit = goalState(g);
  }
  const e = S.goalEdit;
  const y = new Date().getFullYear();
  const lists = [{ id: WL, name: 'Watchlist' }, ...listsOf()].filter(l => (allLists().find(x => x.id === l.id)?.items || watchlistOf().items).length);
  const colls = allCollections().filter(c => c.films.length + (c.missing?.length || 0) >= 2);
  const items = e.items.map((x, i) => `<div class="pf-eitem" draggable="true" data-gi="${i}">${goalCell(x, '')}<button class="pf-fav-x" data-ge="rm" data-i="${i}" title="Quitar">${I.close}</button></div>`).join('');
  return `<div class="page pf-gedit">
    <button class="btn btn-ghost btn-sm saga-back" data-action="back">${I.left}Perfil</button>
    <h1 class="page-title">${e.id ? 'Editar objetivo' : 'Nuevo objetivo'}</h1>
    <div class="cal-seg pf-kind"><button class="${e.kind === 'set' ? 'on' : ''}" data-ge="kind" data-kind="set">Ver unas películas</button><button class="${e.kind === 'count' ? 'on' : ''}" data-ge="kind" data-kind="count">Reto: películas en un año</button></div>
    <div class="pf-form pf-gform">
      <label>Nombre<input id="geTitle" maxlength="80" value="${esc(e.title)}" placeholder="${e.kind === 'count' ? `${e.target} películas en ${e.year}` : 'Kurosawa entero, las 14 de Bergman…'}"></label>
      ${e.kind === 'count' ? `<div class="pf-grow">
        <label>Películas<input id="geTarget" type="number" min="1" max="5000" value="${esc(e.target)}"></label>
        <label>Año<select id="geYear">${[y - 1, y, y + 1].map(v => `<option ${v === +e.year ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      </div>
      <p class="req-intro">Cuenta cada película distinta que veas ese año, en CineLocal o con fecha en tu diario de Letterboxd.</p>` : `
      <div class="pf-grow">
        <label><b>Empieza <span>(opcional)</span></b><input id="geStart" type="date" value="${esc(e.start)}"></label>
        <label><b>Fecha límite <span>(opcional)</span></b><input id="geDeadline" type="date" value="${esc(e.deadline)}"></label>
        <label><b>Al mes <span>(opcional)</span></b><input id="gePer" type="number" min="1" max="300" value="${esc(e.perMonth)}" placeholder="—"></label>
      </div>
      <label class="pf-check"><input type="checkbox" id="geBefore" ${e.countBefore ? 'checked' : ''}> Contar también las que ya había visto antes de empezar</label>`}
    </div>
    ${e.kind === 'set' ? `<h2 class="coll-sec">Películas <span class="count">${e.items.length}</span></h2>
    <div class="pf-gadd">
      <button class="btn btn-ghost btn-sm" data-ge="add">${I.plus}Añadir película</button>
      <select id="geFrom"><option value="">Traer de una lista o colección…</option>
        ${lists.length ? `<optgroup label="Listas">${lists.map(l => `<option value="list:${esc(l.id)}">${esc(l.name)}</option>`).join('')}</optgroup>` : ''}
        ${colls.length ? `<optgroup label="Colecciones y sagas">${colls.map(c => `<option value="coll:${esc(c.id)}">${esc(sagaName(c))}</option>`).join('')}</optgroup>` : ''}
      </select>
      <span class="pf-gdir"><input id="geDir" placeholder="o la filmografía de un director…" list="geDirs"><datalist id="geDirs">${allDirectors().slice(0, 400).map(d => `<option value="${esc(d.name)}">`).join('')}</datalist><button class="btn btn-ghost btn-sm" data-ge="dir">Traer</button></span>
      ${e.items.length > 1 ? `<button class="link-btn" data-ge="sort">Ordenar por año</button>` : ''}
    </div>
    ${e.items.length ? `<p class="req-intro">Arrastra para cambiar el orden: el plan de cada mes va por él.</p><div class="pf-gitems edit">${items}</div>`
      : '<p class="req-intro">Añade películas a mano o tráelas de una lista, una colección o la filmografía de un director (también las que no tienes).</p>'}` : ''}
    <div class="pf-gsave"><button class="btn btn-ghost" data-action="back">Cancelar</button><button class="btn btn-accent" data-ge="save">${e.id ? 'Guardar' : 'Crear objetivo'}</button></div>
  </div>`;
}

/** Lo escrito en el editor, al estado (antes de repintar) */
function readGoalForm() {
  const e = S.goalEdit, v = id => document.getElementById(id);
  if (!e) return;
  if (v('geTitle')) e.title = v('geTitle').value;
  if (v('geTarget')) e.target = v('geTarget').value;
  if (v('geYear')) e.year = +v('geYear').value;
  if (v('geStart')) e.start = v('geStart').value;
  if (v('geDeadline')) e.deadline = v('geDeadline').value;
  if (v('gePer')) e.perMonth = v('gePer').value;
  if (v('geBefore')) e.countBefore = v('geBefore').checked;
}
function goalAdd(entries, source = null) {
  const e = S.goalEdit, have = new Set(e.items.map(x => x.tmdb ? `${x.type}:${x.tmdb}` : 'id:' + x.id));
  const fresh = entries.filter(x => x && (x.tmdb || x.id)).filter(x => { const k = x.tmdb ? `${x.type}:${x.tmdb}` : 'id:' + x.id; return !have.has(k) && have.add(k); });
  e.items.push(...fresh);
  if (source) { if (!e.title.trim()) e.title = source.name; if (!e.source) e.source = source; }
  render(true);
  toast(fresh.length ? `${fresh.length} ${fresh.length === 1 ? 'película añadida' : 'películas añadidas'}` : 'Ya estaban todas', fresh.length ? 'ok' : 'info');
}
const entryOfItem = it => ({ ...(it.meta?.tmdbId ? { tmdb: it.meta.tmdbId } : { id: it.id }), type: it.type, title: T(it), year: Y(it) || null, poster: posterOf(it), backdrop: it.meta?.backdrop?.replace('/original/', '/w1280/') || null });

document.addEventListener('click', async ev => {
  const b = ev.target.closest('[data-ge]');
  if (b && S.route.name === 'goal-edit' && S.goalEdit) {
    const e = S.goalEdit, act = b.dataset.ge;
    readGoalForm();
    if (act === 'kind') { e.kind = b.dataset.kind; render(true); }
    else if (act === 'rm') { e.items.splice(+b.dataset.i, 1); render(true); }
    else if (act === 'sort') { e.items.sort((a, c) => (a.year || 9999) - (c.year || 9999)); render(true); }
    else if (act === 'add') { const x = await pickFavorite('movie'); if (x) goalAdd([x]); }
    else if (act === 'dir') {
      const name = document.getElementById('geDir')?.value.trim();
      if (!name) return;
      const d = allDirectors().find(x => normName(x.name) === normName(name));
      let id = d?.id;
      if (!id) id = (await window.api.findPerson(name).catch(() => null))?.id;
      if (!id) return toast(`No encuentro a «${name}»`, 'error');
      b.disabled = true;
      try {
        const p = await window.api.getPerson(id);
        const today = new Date().toISOString().slice(0, 10);
        // las películas estrenadas, sin los cortos (40 minutos o menos)
        const films = (p.films || []).filter(f => f.date && f.date <= today && !(f.runtime && f.runtime <= 40));
        goalAdd(films.map(f => ({ tmdb: f.id, type: 'movie', title: ownedOf({ type: 'movie', tmdb: f.id }) ? T(ownedOf({ type: 'movie', tmdb: f.id })) : f.title, year: f.year, poster: f.poster })), { kind: 'director', name: p.name || name });
      } catch (err) { toast(errText(err), 'error'); }
      finally { b.disabled = false; }
    } else if (act === 'save') {
      const goal = { id: e.id, kind: e.kind, title: e.title.trim(), start: e.start || null, deadline: e.deadline || null, perMonth: +e.perMonth || null };
      if (e.kind === 'count') Object.assign(goal, { target: +e.target, year: +e.year });
      else Object.assign(goal, { items: e.items, countBefore: e.countBefore, source: e.source });
      b.disabled = true;
      try {
        profileSaved(await window.api.profile.goal({ op: 'save', goal }));
        toast(e.id ? 'Objetivo guardado' : 'Objetivo creado', 'ok');
        S.goalEdit = null;
        back();
      } catch (err) { toast(errText(err), 'error'); b.disabled = false; }
    }
    return;
  }
  const g = ev.target.closest('[data-pf="goal"], [data-pf="goal-new"]');
  if (g && onProfile()) {
    const p = PF.cache[profileName()]?.data;
    if (g.dataset.pf === 'goal-new') { if (p?.mine) editGoal(); }
    else { const goal = goalById(p, g.dataset.goal); if (goal) showGoal(p, goal); }
  }
});
document.addEventListener('change', ev => {
  if (ev.target.id !== 'geFrom' || !S.goalEdit) return;
  readGoalForm();
  const v = ev.target.value;
  ev.target.value = '';
  if (v.startsWith('list:')) {
    const l = v === 'list:' + WL ? watchlistOf() : allLists().find(x => x.id === v.slice(5));
    if (l) goalAdd(l.items.filter(x => x.type === 'movie').map(x => { const it = ownedOf(x); return it ? entryOfItem(it) : { ...x }; }), { kind: 'list', name: l.name });
  } else if (v.startsWith('coll:')) {
    const c = collById(v.slice(5));
    if (c) goalAdd([...c.films.filter(f => f.type === 'movie').map(entryOfItem), ...(c.missing || []).filter(m => m.type === 'movie').map(m => ({ tmdb: m.tmdb, type: 'movie', title: m.title, year: m.year || null, poster: m.poster || null }))]
      .sort((a, b) => (a.year || 9999) - (b.year || 9999)), { kind: 'collection', name: sagaName(c) });
  }
});
// arrastrar para ordenar las películas del objetivo
let pfGDrag = null;
document.addEventListener('dragstart', ev => { const s = ev.target.closest?.('.pf-eitem'); if (s) { pfGDrag = +s.dataset.gi; ev.dataTransfer.effectAllowed = 'move'; s.classList.add('dragging'); } });
document.addEventListener('dragend', () => { pfGDrag = null; $$('.pf-eitem.dragging, .pf-eitem.over').forEach(x => x.classList.remove('dragging', 'over')); });
document.addEventListener('dragover', ev => { const s = pfGDrag != null && ev.target.closest?.('.pf-eitem'); if (s) { ev.preventDefault(); $$('.pf-eitem.over').forEach(x => x !== s && x.classList.remove('over')); s.classList.add('over'); } });
document.addEventListener('drop', ev => {
  const s = pfGDrag != null && ev.target.closest?.('.pf-eitem');
  if (!s || !S.goalEdit) return;
  ev.preventDefault();
  readGoalForm();
  const from = pfGDrag, to = +s.dataset.gi, list = S.goalEdit.items;
  pfGDrag = null;
  if (from === to) return;
  const [x] = list.splice(from, 1);
  list.splice(to, 0, x);
  render(true);
});


// ---------- extras
function watchingChip(w) {
  const tmdb = (/^(movie|series):(\d+)$/.exec(w.key) || [])[2];
  const it = (w.item && byId(w.item)) || (tmdb && ownedOf({ type: w.type, tmdb: +tmdb })) || null;
  const open = it ? `data-open="${it.id}"` : tmdb ? `data-title-type="${w.type}" data-title-id="${tmdb}"` : '';
  return `<button class="pf-chip live" ${open}><i class="pf-live"></i>Viendo <b>${esc(w.title)}</b>${w.label ? ` · ${esc(w.label)}` : ''}</button>`;
}

/** Las listas que enseña (como mucho 3, también la Watchlist), elegidas por él */
function showcaseSection(p) {
  const lists = p.showcase || [];
  if (!lists.length && !p.mine) return '';
  const head = `<div class="pf-sec-h"><h2 class="section-title">Listas</h2>${p.mine ? `<button class="link-btn" data-pf="showcase">${lists.length ? 'Cambiar' : `${I.plus}Elegir qué listas enseñar`}</button>` : ''}</div>`;
  if (!lists.length) return `<section class="pf-sec">${head}<p class="req-intro">Elige hasta 3 de tus listas (o tu Watchlist) para enseñarlas en tu perfil.</p></section>`;
  return `<section class="pf-sec">${head}${lists.map(l => `<div class="pf-show">
      <div class="pf-show-h"><b>${esc(l.name)}</b><span>${l.ranked ? `Top ${l.count}` : `${l.count} ${l.count === 1 ? 'título' : 'títulos'}`}</span>${p.mine ? `<button class="link-btn" data-nav="list:${esc(l.id)}">Ver la lista ›</button>` : ''}</div>
      ${l.items.length ? '' : '<p class="req-intro">Aún está vacía.</p>'}<div class="pf-gitems pf-strip">${l.items.map((e, i) => goalCell(e, '').replace('<div class="art">', l.ranked ? `<div class="art"><span class="pf-rank">${i + 1}</span>` : '<div class="art">')).join('')}</div>
    </div>`).join('')}</section>`;
}
function pickShowcase(p) {
  const all = [watchlistOf(), ...listsOf()];
  const chosen = new Set((p.showcase || []).map(l => l.id));
  const m = modal(`<div class="modal-head"><h2>Listas en tu perfil</h2><p>Elige hasta 3. Quien vea tu perfil verá sus primeros títulos.</p></div>
    <div class="pf-form">${all.map(l => `<label class="pf-check"><input type="checkbox" value="${esc(l.id)}" ${chosen.has(l.id) ? 'checked' : ''}> ${esc(l.name)} <span class="muted">· ${l.items.length}</span></label>`).join('')}</div>
    <div class="modal-foot" style="gap:10px"><button class="btn btn-ghost btn-sm" data-sc="0">Cancelar</button><button class="btn btn-accent btn-sm" data-sc="1">Guardar</button></div>`);
  const limit = () => { const on = $$('input:checked', m); $$('input', m).forEach(i => { i.disabled = !i.checked && on.length >= 3; }); };
  m.addEventListener('change', limit);
  limit();
  m.addEventListener('click', async ev => {
    const b = ev.target.closest('[data-sc]');
    if (!b) return;
    ev.stopPropagation();
    if (b.dataset.sc === '0') { closeModal(); return; }
    if (await profileSet({ showcase: $$('input:checked', m).map(i => i.value) }, 'Listas guardadas')) closeModal();
  });
}

const PF_WD = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
/** El año: un cuadro por día (más oscuro, más visto), géneros, décadas y directores */
function yearSection(p) {
  const d = p.days, ys = p.yearStats;
  if (!d || (!ys && !Object.keys(d.minutes).length)) return '';
  const start = new Date(d.from + 'T12:00:00'), end = new Date(d.to + 'T12:00:00');
  const lead = (start.getDay() + 6) % 7;
  const cells = [], months = [];
  for (let i = 0; i < lead; i++) cells.push('<i class="pf-day out"></i>');
  for (const t = new Date(start); t <= end; t.setDate(t.getDate() + 1)) {
    const k = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`, m = d.minutes[k] || 0;
    const lv = !m ? 0 : m < 45 ? 1 : m < 100 ? 2 : m < 200 ? 3 : 4;
    const len = m ? ` · ${m >= 60 ? Math.floor(m / 60) + ' h ' : ''}${m % 60 ? (m % 60) + ' min' : ''}` : '';
    // el nombre de cada mes, sobre la semana de su día 1
    if (t.getDate() === 1) months.push(`<span style="grid-column:${Math.floor(cells.length / 7) + 1}">${PF_MONTHS[t.getMonth()].slice(0, 3)}</span>`);
    cells.push(`<i class="pf-day l${lv}" title="${t.getDate()} de ${PF_MONTHS[t.getMonth()]}${len}"></i>`);
  }
  const active = Object.values(d.minutes).filter(Boolean).length;
  const bars = (list, label, val) => `<div class="pf-bars">${list.map(x => `<div class="pf-bar-row"><span>${esc(label(x))}</span><div class="pf-bar"><i style="width:${val(x)}%"></i></div></div>`).join('')}</div>`;
  const maxDec = Math.max(1, ...(ys?.decades || []).map(x => x.count));
  return `<section class="pf-sec"><h2 class="section-title">${p.mine ? 'Tu' : 'Su'} ${d.year}</h2>
    <div class="pf-heat-wrap"><div class="pf-heat-wd">${PF_WD.map(w => `<span>${w}</span>`).join('')}</div><div><div class="pf-heat-m">${months.join('')}</div><div class="pf-heat">${cells.join('')}</div></div></div>
    <p class="req-intro pf-heat-cap">${active} ${active === 1 ? 'día' : 'días'} con algo visto · <span class="pf-legend">menos <i class="pf-day l1"></i><i class="pf-day l2"></i><i class="pf-day l3"></i><i class="pf-day l4"></i> más</span></p>
    ${ys ? `<div class="pf-yeargrid">
      ${ys.genres.length ? `<div><h3>Géneros</h3>${bars(ys.genres, x => x.name, x => x.share)}</div>` : ''}
      ${ys.decades.length ? `<div><h3>Décadas</h3>${bars(ys.decades, x => x.decade + 's', x => Math.round(x.count / maxDec * 100))}</div>` : ''}
      ${ys.directors.length ? `<div><h3>Directores</h3><div class="pf-people-list">${ys.directors.map(x => `<div class="pf-dir">${pfAvatar({ name: x.name, photo: x.photo })}<span><b>${esc(x.name)}</b>${x.count} películas</span></div>`).join('')}</div></div>` : ''}
    </div>` : ''}
  </section>`;
}

const pfSvg = d => `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`;
const ACH_SVG = {
  fire: pfSvg('M13.5.67s.74 2.65.74 4.8c0 2.06-1.35 3.73-3.41 3.73-2.07 0-3.63-1.67-3.63-3.73l.03-.36C5.21 7.51 4 10.62 4 14c0 4.42 3.58 8 8 8s8-3.58 8-8C20 8.61 17.41 3.8 13.5.67z'),
  clock: pfSvg('M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 2a8 8 0 1 1 0 16 8 8 0 0 1 0-16zm-1 3v6l5 3 1-1.6-4-2.4V7z'),
  moon: pfSvg('M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z'),
  calendar: pfSvg('M7 2v2H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2V2h-2v2H9V2zm-2 8h14v9H5z'),
  person: pfSvg('M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-4 0-8 2-8 5v1h16v-1c0-3-4-5-8-5z'),
  goal: pfSvg('M5 3v18h2v-7h5l1 2h7V6h-6l-1-2H7V3z')
};
const ACH_ICON = { film: 'film', tv: 'play', binge: 'restart', mask: 'tag', star: 'star' };
/** Logros: uno por tipo, con el nivel al que ha llegado y lo que falta para el siguiente (todos los niveles, al pasar el ratón) */
/** Un logro: el dibujo, el nombre y, si le falta, cuánto lleva */
const achCard = (x, got, foot = '', title = '') => `<div class="pf-ach ${got ? 'got' : ''}" title="${esc(title || x.name)}">
      <span class="pf-ach-i t${x.tier || 0}">${ACH_SVG[x.icon] || I[ACH_ICON[x.icon]] || I.star}</span>
      <span class="pf-ach-b"><span class="pf-ach-t">${esc(x.name)}</span>${foot}</span>
    </div>`;
const achBar = (x, pre = '') => x.need ? `<span class="pf-bar"><i style="width:${Math.round(x.have / x.need * 100)}%"></i></span><span class="pf-ach-n">${pre}${x.have} / ${x.need}</span>` : '';
/** En el perfil, de cada tipo el más alto que ha conseguido (hasta 8); todos, en /perfil/logros */
function achievementsSection(p) {
  const a = p.achievements || [];
  if (!a.length) return '';
  const fams = new Map();
  for (const x of a) { const k = x.id.replace(/-\d+$/, ''); if (!fams.has(k)) fams.set(k, []); fams.get(k).push(x); }
  const cards = [...fams.values()].filter(l => l.some(x => x.got)).map(l => {
    const x = l.filter(y => y.got).pop(), next = l.find(y => !y.got);
    return { x, html: achCard(x, true, next ? achBar(next, 'Siguiente: ') : l.length > 1 ? '<span class="pf-ach-n">Todos los niveles</span>' : '') };
  }).sort((c, d) => (d.x.tier || 0) - (c.x.tier || 0)).slice(0, 8);
  return `<section class="pf-sec"><div class="pf-sec-h"><h2 class="section-title">Logros <span class="count">${a.filter(x => x.got).length} de ${a.length}</span></h2><button class="link-btn" data-pf="sub" data-sub="profile-achievements">Ver más ›</button></div>
    ${cards.length ? `<div class="pf-achs">${cards.map(c => c.html).join('')}</div>` : '<p class="req-intro">Todavía ninguno.</p>'}</section>`;
}
/** /perfil/logros: todos, los conseguidos y los que faltan (primero los que están más cerca) */
function viewProfileAchievements() {
  const wait = profileWait();
  if (wait) return wait;
  const p = PF.cache[profileName()].data, a = p.achievements || [], pct = x => x.need ? x.have / x.need : 0;
  const got = a.filter(x => x.got), left = a.filter(x => !x.got).sort((x, y) => pct(y) - pct(x));
  return `<div class="page">${subHead(p, `Logros<span class="count">${got.length} de ${a.length}</span>`)}
    ${got.length ? `<h3 class="pf-sub-h">Conseguidos</h3><div class="pf-achs">${got.map(x => achCard(x, true)).join('')}</div>` : ''}
    ${left.length ? `<h3 class="pf-sub-h">Por conseguir</h3><div class="pf-achs">${left.map(x => achCard(x, false, achBar(x))).join('')}</div>` : ''}
  </div>`;
}

/** Sus Wrapped (sólo en el propio) */
function wrappedSection(p) {
  if (!p.mine || !p.wrapped?.length) return '';
  return `<section class="pf-sec"><h2 class="section-title">Tus Wrapped</h2><div class="pf-wraps">${p.wrapped.map(w => `<button class="pf-wrap" data-pf="wrapped" data-id="${esc(w.id)}"><b>${esc(w.name)}</b><span>${esc(typeof wrDay === 'function' ? `${wrDay(w.start, true)} – ${wrDay(wrPrevDay(w.end), true)}` : `${w.start} – ${w.end}`)}</span></button>`).join('')}</div></section>`;
}

document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-pf="showcase"], [data-pf="wrapped"]');
  if (!b || !onProfile()) return;
  const p = PF.cache[profileName()]?.data;
  if (!p?.mine) return;
  if (b.dataset.pf === 'showcase') pickShowcase(p);
  else if (typeof openWrapped === 'function') openWrapped(b.dataset.id);
});


/** Una fila del ranking. tie: se puede mover entre las que tienen la misma nota ({ up, down }); edit: se puede quitar */
function rankRow(o, i, tie = null, edit = false) {
  const it = ownedOf(o);
  const open = it ? `data-open="${it.id}"` : o.tmdb ? `data-title-type="${o.type}" data-title-id="${o.tmdb}"` : '';
  const poster = (it && posterOf(it)) || o.poster;
  o = { ...o, title: it ? T(it) : o.title };
  const arrow = (act, icon, on, label) => `<button data-pf="${act}" data-key="${esc(o.key)}" ${on ? '' : 'disabled'} title="${label}" aria-label="${label}">${icon}</button>`;
  return `<div class="pf-rk ${tie ? 'sort' : ''}" ${open} tabindex="0" ${tie ? `draggable="true" data-rk="${esc(o.key)}" data-rg="${esc(o.g)}"` : ''} title="${esc(o.title)}${o.year ? ` (${o.year})` : ''}${o.from === 'letterboxd' ? ' · nota de Letterboxd' : ''}">
      <span class="pf-rk-n ${i < 3 ? 'podium' : ''}">${i + 1}</span>
      <span class="art">${poster ? `<img loading="lazy" src="${esc(imgSrc(poster))}" alt="" draggable="false">` : placeholder({ title: o.title, year: o.year, type: o.type })}</span>
      <span class="pf-rk-t"><b>${esc(o.title)}</b><small>${[o.year, o.type === 'series' ? 'Serie' : ''].filter(Boolean).join(' · ')}${o.from === 'letterboxd' ? ' · Letterboxd' : ''}</small></span>
      <b class="pf-rk-v ${ratingCls()}">${fmtRating(o.v)}</b>
      ${tie ? `<span class="pf-rk-mv">${arrow('rank-up', I.up, tie.up, 'Subir')}${arrow('rank-down', I.down, tie.down, 'Bajar')}</span>` : edit ? '<span></span>' : ''}
      ${edit ? `<button class="pf-rk-x" data-pf="rank-rm" data-key="${esc(o.key)}" title="Quitar del ranking" aria-label="Quitar del ranking">${I.close}</button>` : ''}
    </div>`;
}

/** En el perfil, las 5 primeras de las que ha elegido o, si no ha elegido, sus 5 mejores notas (de CineLocal o Letterboxd) */
function rankingSection(p) {
  const r = p.ranking || [];
  if (!r.length) return '';
  return `<section class="pf-sec"><div class="pf-sec-h"><h2 class="section-title">Ranking ${p.rankPicked ? '' : `<span class="count">${p.mine ? 'tus' : 'sus'} mejores notas</span>`}</h2>${p.rankPicked ? (r.length > 5 || p.mine ? '<button class="link-btn" data-pf="sub" data-sub="profile-ranking">Ver más ›</button>' : '') : p.mine ? '<button class="link-btn" data-pf="sub" data-sub="profile-ranking">Elegir cuáles salen ›</button>' : ''}</div>
    <div class="pf-ranking">${r.slice(0, 5).map((o, i) => rankRow(o, i)).join('')}</div></section>`;
}

async function loadRanking(name) {
  if (!profileOn()) return;
  try { PF.rank[name] = { data: await window.api.profile.ranking(name) }; }
  catch (e) { PF.rank[name] = { error: errText(e) }; }
  if (S.route.name === 'profile-ranking' && profileName() === name) render(true);
}
/** /perfil/ranking: los títulos que ha elegido, por nota; en el propio se añaden, se quitan y se ordenan los empates */
function viewProfileRanking() {
  if (!profileOn()) return profileWait();
  const c = PF.rank[profileName()], p = c?.data;
  if (c?.error) return `<div class="page"><div class="empty"><h2>${esc(c.error)}</h2></div></div>`;
  if (!p) return `<div class="page"><div class="loading"><div class="spinner"></div></div></div>`;
  if (p.mine && !p.rankPicked) return `<div class="page pf-rank-page">${subHead(p, 'Ranking')}
    ${p.all.length ? `<div class="pf-goal-empty"><p>Elige qué títulos salen en tu ranking, de los ${p.all.length} que tienen nota. Se ordenan por ella, y los que empatan, como tú quieras. Mientras no elijas, en tu perfil salen tus 5 mejores notas.</p>
      <button class="btn btn-accent btn-sm" data-pf="rank-pick">Elegir títulos</button> ${p.all.length > 10 ? '<button class="btn btn-ghost btn-sm" data-pf="rank-top">Empezar con mis 10 mejores</button>' : ''}</div>`
      : '<p class="req-intro">Puntúa algo y podrás ponerlo en tu ranking.</p>'}
  </div>`;
  const r = p.ranking;
  const tieOf = i => { const up = r[i - 1]?.g === r[i].g, down = r[i + 1]?.g === r[i].g; return p.mine && r[i].g && (up || down) ? { up, down } : null; };
  return `<div class="page pf-rank-page">${subHead(p, `Ranking<span class="count">${r.length}</span>`, p.mine ? '<button class="btn btn-accent btn-sm" data-pf="rank-pick">Añadir títulos</button>' : '')}
    ${p.mine && r.some((_, i) => tieOf(i)) ? '<p class="req-intro">Arrastra (o usa las flechas) para ordenar los títulos que tienen la misma nota.</p>' : ''}
    <div class="pf-ranking all ${p.mine ? 'edit' : ''}">${r.map((o, i) => rankRow(o, i, tieOf(i), p.mine)).join('')}</div>
  </div>`;
}
/** Guardar qué títulos salen en el ranking */
async function saveRankPicks(keys) {
  try {
    const p = await window.api.profile.set({ rankPicks: keys });
    PF.cache[p.user] = { data: p, at: Date.now() };
    await loadRanking(p.user);
    return true;
  } catch (e) { toast(errText(e), 'error'); return false; }
}
/** Elegir los títulos del ranking, entre todo lo que tiene nota */
function pickRanking(d) {
  const on = new Set(d.rankPicked ? d.ranking.map(x => x.key) : []);
  let q = '';
  const m = modal(`<div class="modal-head"><h2>Títulos de tu ranking</h2><p>Lo que tiene nota, de mejor a peor. Marca los que quieras que salgan.</p></div>
    <div class="pf-pick"><input type="search" class="pf-pick-q" placeholder="Busca por título…" spellcheck="false"><div class="pf-rkp"></div></div>
    <div class="modal-foot" style="gap:10px;align-items:center"><span class="pf-rkp-n"></span><span style="flex:1"></span><button class="btn btn-ghost btn-sm" data-rkp="cancel">Cancelar</button><button class="btn btn-accent btn-sm" data-rkp="save">Guardar</button></div>`);
  m.classList.add('pf-pick-modal');
  const box = $('.pf-rkp', m), titleOf = o => { const it = ownedOf(o); return it ? T(it) : o.title; };
  const count = () => { $('.pf-rkp-n', m).textContent = `${on.size} ${on.size === 1 ? 'elegido' : 'elegidos'}`; };
  const paint = () => {
    const nq = normName(q), l = d.all.filter(o => !nq || normName(titleOf(o)).includes(nq) || normName(o.title).includes(nq));
    box.innerHTML = l.map(o => {
      const it = ownedOf(o), poster = (it && posterOf(it)) || o.poster;
      return `<label class="pf-rkp-r"><input type="checkbox" value="${esc(o.key)}" ${on.has(o.key) ? 'checked' : ''}>
        <span class="art">${poster ? `<img loading="lazy" src="${esc(imgSrc(poster))}" alt="">` : ''}</span>
        <span class="t">${esc(titleOf(o))} <small>${o.year || ''}</small></span><b class="${ratingCls()}">${fmtRating(o.v)}</b></label>`;
    }).join('') || '<p class="req-intro">Nada con nota y ese título.</p>';
    count();
  };
  $('.pf-pick-q', m).addEventListener('input', ev => { q = ev.target.value; paint(); });
  box.addEventListener('change', ev => { if (ev.target.checked) on.add(ev.target.value); else on.delete(ev.target.value); count(); });
  m.addEventListener('click', async ev => {
    const b = ev.target.closest('[data-rkp]');
    if (!b) return;
    ev.stopPropagation();
    if (b.dataset.rkp === 'cancel') { closeModal(); return; }
    b.disabled = true;
    if (await saveRankPicks([...on])) { closeModal(); toast('Ranking guardado', 'ok'); } else b.disabled = false;
  });
  paint();
  setTimeout(() => $('.pf-pick-q', m)?.focus(), 30);
}
/** Deja un título en el sitio de otro con la misma nota: al momento en pantalla y luego en el servidor */
let rankSeq = 0;
async function setRank(key, toKey) {
  const c = PF.rank[myName()], r = c?.data?.ranking;
  const from = r?.findIndex(x => x.key === key), to = r?.findIndex(x => x.key === toKey);
  if (!r || from < 0 || to < 0 || from === to || r[from].g !== r[to].g) return;
  const list = [...r], [x] = list.splice(from, 1);
  list.splice(to, 0, x);
  c.data = { ...c.data, ranking: list };
  render(true);
  const seq = ++rankSeq;
  try {
    const p = await window.api.profile.set({ rankTie: list.filter(y => y.g === x.g).map(y => y.key) });
    if (seq === rankSeq) PF.cache[p.user] = { data: p, at: Date.now() };
  } catch (e) { toast(errText(e), 'error'); loadRanking(myName()); }
}
function moveRank(key, d) {
  const r = PF.rank[myName()]?.data?.ranking || [], i = r.findIndex(x => x.key === key);
  if (r[i + d]) setRank(key, r[i + d].key);
}
let rkDrag = null;
const rkRow = ev => rkDrag && ev.target.closest?.('.pf-rk[data-rk]');
document.addEventListener('dragstart', ev => {
  const s = ev.target.closest?.('.pf-rk[data-rk]');
  if (!s) return;
  rkDrag = { key: s.dataset.rk, g: s.dataset.rg };
  ev.dataTransfer.effectAllowed = 'move';
  s.classList.add('dragging');
  // sólo se puede soltar en las que tienen la misma nota: las demás se apagan
  $$('.pf-rk').forEach(x => x.classList.toggle('no', x.dataset.rg !== rkDrag.g));
});
document.addEventListener('dragend', () => { rkDrag = null; $$('.pf-rk').forEach(x => x.classList.remove('dragging', 'over', 'no')); });
document.addEventListener('dragover', ev => {
  const s = rkRow(ev);
  if (!s || s.dataset.rg !== rkDrag.g) return;
  ev.preventDefault();
  $$('.pf-rk.over').forEach(x => x !== s && x.classList.remove('over'));
  s.classList.add('over');
});
document.addEventListener('drop', ev => {
  const s = rkRow(ev);
  if (!s || s.dataset.rg !== rkDrag.g) return;
  ev.preventDefault();
  const { key } = rkDrag;
  rkDrag = null;
  setRank(key, s.dataset.rk);
});

// ---------- mapa del cine: los países de las películas vistas (server/profile.js; el dibujo, en world.js) ----------
const MAP_STEPS = [1, 3, 10, 25, 60];
const MAP_LEGEND = ['1–2', '3–9', '10–24', '25–59', '60 o más'];
const mapLevel = n => MAP_STEPS.filter(x => n >= x).length;
const MAP_NAMES = { HK: 'Hong Kong', MO: 'Macao', PS: 'Palestina', XK: 'Kosovo', CZ: 'Chequia', CD: 'R. D. del Congo', CG: 'Congo' };
const regionNames = new Intl.DisplayNames(['es'], { type: 'region' });
const countryName = c => { try { return MAP_NAMES[c] || regionNames.of(c) || c; } catch { return c; } };
const filmsN = n => `${n} ${n === 1 ? 'película' : 'películas'}`;

/** El mapamundi con cada país más claro cuantas más películas; los que no se ven a esta escala, un punto */
function mapSvg(countries, on = null) {
  const n = Object.fromEntries(countries.map(x => [x.c, x.n]));
  const attrs = c => `class="pf-land l${mapLevel(n[c] || 0)}${c === on ? ' on' : ''}" ${n[c] || c === on ? `data-country="${c}" tabindex="0" role="button" aria-label="${esc(countryName(c))}: ${filmsN(n[c] || 0)}"` : ''}`;
  const tip = c => n[c] || c === on ? `<title>${esc(countryName(c))}: ${filmsN(n[c] || 0)}</title>` : '';
  // el elegido, el último: así su borde queda por encima de los vecinos
  const land = Object.keys(WORLD.land).sort((a, b) => (a === on) - (b === on));
  return `<svg class="pf-map" viewBox="0 0 ${WORLD.w} ${WORLD.h}" role="group" aria-label="Mapa del mundo con los países de las películas vistas"><path class="pf-land l0" d="${WORLD.rest}"/>${
    land.map(c => `<path d="${WORLD.land[c]}" ${attrs(c)}>${tip(c)}</path>`).join('')}${
    Object.entries(WORLD.dots).filter(([c]) => n[c] || c === on).map(([c, [x, y]]) => `<circle cx="${x}" cy="${y}" r="4.5" ${attrs(c)}>${tip(c)}</circle>`).join('')}</svg>`;
}
const mapLegend = () => `<div class="pf-map-leg">${MAP_LEGEND.map((t, i) => `<span><i class="l${i + 1}"></i>${t}</span>`).join('')}<span>películas</span></div>`;
const mapPending = m => m.pending ? `<p class="req-intro pf-map-wait">Aún no se sabe de qué país ${m.pending === 1 ? 'es 1 película' : `son ${m.pending} películas`}: se está mirando.</p>` : '';

/** En el perfil: el mapa, cuántos países y de los que más ha visto */
function mapSection(p) {
  const m = p.map, l = m?.countries || [];
  if (!l.length && !m?.pending) return '';
  const max = Math.sqrt(l[0]?.n || 1);
  return `<section class="pf-sec pf-map-sec"><div class="pf-sec-h"><h2 class="section-title">${p.mine ? 'Tu' : 'Su'} mapa del cine</h2><button class="link-btn" data-pf="sub" data-sub="profile-map">Ver más ›</button></div>
    <div class="pf-map-grid"><div>${mapSvg(l)}${mapLegend()}${mapPending(m)}</div>
      <div class="pf-map-top"><p><b>${l.length}</b> ${l.length === 1 ? 'país' : 'países'}</p>
        ${l.slice(0, 8).map(x => `<button data-country="${x.c}"><span>${esc(countryName(x.c))}</span><span class="pf-map-bar"><i class="l${mapLevel(x.n)}" style="width:${Math.max(3, Math.round(Math.sqrt(x.n) / max * 100))}%"></i></span><b>${x.n}</b></button>`).join('')}
        ${l.length > 8 ? `<small>y ${l.length === 9 ? 'otro país' : `otros ${l.length - 8} países`}</small>` : ''}</div></div></section>`;
}

let mapTimer = null;
async function loadMap(name) {
  const had = PF.map[name];
  try { PF.map[name] = { data: await window.api.profile.map(name), all: had?.all }; }
  catch (e) { PF.map[name] = had?.data ? had : { error: errText(e) }; }
  if (S.route.name !== 'profile-map' || profileName() !== name) return;
  if (JSON.stringify(PF.map[name].data) !== JSON.stringify(had?.data) || PF.map[name].error) render(true);
  // mientras el servidor sigue preguntando de dónde es cada una, el mapa se va llenando
  clearTimeout(mapTimer);
  if (PF.map[name].data?.pending) mapTimer = setTimeout(() => { if (S.route.name === 'profile-map' && profileName() === name) loadMap(name); }, 8000);
}

function mapFilm(f) {
  const it = f.item || ownedOf({ type: 'movie', tmdb: f.tmdb }), title = it ? T(it) : f.title, poster = (it && posterOf(it)) || f.poster;
  return `<div class="pf-gcell" ${it ? `data-open="${it.id}"` : `data-title-type="movie" data-title-id="${f.tmdb}"`} tabindex="0" title="${esc(title)}">
    <div class="art">${poster ? `<img loading="lazy" src="${esc(imgSrc(poster))}" alt="${esc(title)}">` : placeholder({ title, year: f.year, type: 'movie' })}</div></div>`;
}

/** /perfil/mapa: el mapa, las películas del país elegido y, en el propio, lo que hay en la biblioteca de cada país */
function viewProfileMap() {
  if (!profileOn()) return profileWait();
  const m = PF.map[profileName()], d = m?.data;
  if (!d) return m?.error ? `<div class="page"><div class="empty"><h2>${esc(m.error)}</h2></div></div>` : '<div class="page"><div class="loading"><div class="spinner"></div></div></div>';
  const l = d.countries, count = Object.fromEntries(l.map(x => [x.c, x.n]));
  const seen = new Set(d.films.map(f => f.tmdb)), left = {};
  if (d.library) for (const it of S.lib.items) {
    const id = it.type === 'movie' && it.meta?.tmdbId;
    if (id && !seen.has(id) && ![it, ...(it.versions || [])].some(v => prog(v.path)?.watched)) for (const c of d.library[id] || []) (left[c] ||= []).push({ item: it, tmdb: id });
  }
  const fresh = Object.keys(left).filter(c => !count[c]).sort((a, b) => left[b].length - left[a].length);
  const on = S.route.c && (count[S.route.c] || left[S.route.c]) ? S.route.c : l[0]?.c || fresh[0] || null;
  if (!on) return `<div class="page">${subHead(d, 'Mapa del cine')}${mapPending(d) || '<p class="req-intro">Cuando haya películas vistas, saldrán aquí sus países.</p>'}</div>`;
  const films = d.films.filter(f => f.c.includes(on)), un = left[on] || [], all = m.all === on;
  const chip = (c, n, cls = '') => `<button class="pf-map-chip ${cls} ${c === on ? 'on' : ''}" data-country="${c}" aria-pressed="${c === on}">${esc(countryName(c))}<b>${n}</b></button>`;
  return `<div class="page pf-map-page">${subHead(d, `Mapa del cine<span class="count">${l.length} ${l.length === 1 ? 'país' : 'países'}</span>`)}
    <div class="pf-map-grid"><div>${mapSvg(l, on)}${mapLegend()}${mapPending(d)}
        <div class="pf-map-chips">${l.map(x => chip(x.c, x.n)).join('')}</div>
        ${fresh.length ? `<h2 class="section-title">Por descubrir</h2><p class="req-intro">Países de los que aún no has visto nada y hay películas en tu biblioteca.</p><div class="pf-map-chips">${fresh.map(c => chip(c, left[c].length, 'new')).join('')}</div>` : ''}</div>
      <aside class="pf-map-side"><header><h2>${esc(countryName(on))}</h2><span>${films.length === 1 ? '1 vista' : `${films.length} vistas`}</span></header>
        ${films.length ? `<div class="pf-map-films">${(all ? films : films.slice(0, 6)).map(mapFilm).join('')}</div>${films.length > 6 ? `<button class="link-btn pf-map-more" data-country-all="${on}">${all ? 'Ver menos' : `Ver las ${films.length}`}</button>` : ''}` : ''}
        ${un.length ? `<h3>En tu biblioteca y sin ver <span class="count">${un.length}</span></h3><div class="pf-map-films">${(films.length && !all ? un.slice(0, 6) : un).map(mapFilm).join('')}</div>` : ''}</aside></div></div>`;
}

function pickCountry(c) {
  if (S.route.name !== 'profile-map') { go('profile-map', { ...(profileName() === myName() ? {} : { id: profileName() }), c }); return; }
  S.route.c = c;
  if (PF.map[profileName()]) PF.map[profileName()].all = null;
  if (WEB) replaceRoute();
  render(true);
  const side = $('.pf-map-side');
  if (side && getComputedStyle(side).position === 'static') side.scrollIntoView({ behavior: 'smooth', block: 'start' });   // en el móvil queda debajo
}
document.addEventListener('click', e => {
  if (!onProfile()) return;
  const b = e.target.closest?.('[data-country], [data-country-all]');
  if (!b) return;
  if (b.dataset.country) return pickCountry(b.dataset.country);
  const m = PF.map[profileName()];
  m.all = m.all === b.dataset.countryAll ? null : b.dataset.countryAll;
  render(true);
});
document.addEventListener('keydown', e => {
  const b = (e.key === 'Enter' || e.key === ' ') && onProfile() && e.target.closest?.('.pf-map [data-country]');
  if (b) { e.preventDefault(); pickCountry(b.dataset.country); }
});
