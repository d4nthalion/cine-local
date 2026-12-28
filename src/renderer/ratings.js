// Notas de películas y series (web y escritorio con el servidor; lo guarda server/ratings.js). Tres maneras de
// puntuar: estrellas (½ a 5), de 0 a 100 o detallada (50 % la nota personal y 50 % la media de los aspectos valorados);
// todas se guardan también de 0 a 100 (v) y se enseñan en la escala que elija cada uno. Sin nota en CineLocal, la de
// Letterboxd. Usa lo de app.js (S, esc, modal…), que se carga después.

const RT_ASPECTS = [
  ['direccion', 'Dirección'], ['guion', 'Guion'], ['interpretaciones', 'Interpretaciones'], ['fotografia', 'Fotografía'],
  ['montaje', 'Montaje'], ['musica', 'Música'], ['arte', 'Dirección artística y vestuario'], ['sonido', 'Sonido'], ['efectos', 'Efectos visuales']
];
const RT_SCALES = [['stars', 'Estrellas'], ['score', '0 a 100'], ['detail', 'Detallada']];

const ratingOn = () => !!S.me && !LOCAL() && !!window.api.rate;
const ratingScale = () => S.lib.ratingScale || 'stars';
const hasRatings = () => ratingOn() && Object.keys(S.lib.ratings || {}).length > 0;
/** La clave de un título (de la biblioteca o una entrada de lista / de TMDB) */
function ratingKey(x) {
  if (!x) return null;
  if (x.key && /^(movie|series):\d+$|^id:/.test(x.key)) return x.key;
  if (x.tmdb) return `${x.type}:${x.tmdb}`;
  if (x.meta?.tmdbId) return `${x.type}:${x.meta.tmdbId}`;
  return x.id ? 'id:' + x.id : null;
}
/** Su nota de un título: la de CineLocal o, si no tiene, la de Letterboxd ({ v, lb: true }) */
function myRating(x) {
  const k = ratingKey(x), r = k && S.lib.ratings?.[k];
  if (r) return r;
  const tmdb = x?.tmdb || x?.meta?.tmdbId;
  const lb = (x?.type || 'movie') === 'movie' && tmdb ? lbOf(tmdb) : null;
  return lb?.rating ? { mode: 'stars', stars: lb.rating, v: Math.round(lb.rating * 20), lb: true } : null;
}
/** Una nota (0 a 100) en la escala del usuario: ★★★★½ · 87 · 8,7 */
function fmtRating(v, scale = ratingScale()) {
  if (v == null) return '';
  if (scale === 'stars') return lbStars(Math.max(1, Math.round(v / 10)) / 2);
  if (scale === 'score') return String(Math.round(v));
  return (Math.round(v) / 10).toFixed(1).replace('.', ',');
}
const ratingCls = (scale = ratingScale()) => 'rt-val ' + (scale === 'stars' ? 'stars' : 'num');

/** La marca de la carátula: su nota (o la de Letterboxd, con el ♥) */
function rateBadge(it, lb) {
  const r = ratingOn() ? myRating(it) : null;
  if (!r || r.lb) return lbBadge(lb);
  return `<span class="lb-badge rt-badge" title="Tu nota"><b class="${ratingCls()}">${fmtRating(r.v)}</b>${lb?.liked ? '<i>♥</i>' : ''}</span>`;
}

/** Lo que necesita el cuadro de puntuar de un título */
const rateInfo = x => ({ key: ratingKey(x), type: x.type, title: x.meta?.title || x.title, year: x.meta?.year || x.year || null, poster: posterOf(x) || x.poster || null });

/** «Tu nota» en la ficha, con el botón para puntuar o cambiarla */
function ratingLine(x) {
  if (!ratingOn()) return '';
  const r = myRating(x), info = rateInfo(x);
  const detail = r?.mode === 'detail' && !r.lb ? ` <span class="rt-sub">· personal ${String(r.personal).replace('.', ',')}${r.mean != null ? ` · aspectos ${String(r.mean).replace('.', ',')}` : ''}</span>` : '';
  return `<div class="rt-line">
    ${r ? `<span>Tu nota <b class="${ratingCls()}">${fmtRating(r.v)}</b>${r.lb ? ' <span class="rt-sub">· de Letterboxd</span>' : detail}</span>` : '<span class="rt-sub">Aún no la has puntuado</span>'}
    <button class="btn btn-ghost btn-sm" data-rate="${esc(JSON.stringify(info))}">${I.star}${r && !r.lb ? 'Cambiar' : 'Puntuar'}</button>
  </div>`;
}

/** El cuadro para puntuar: en la escala elegida (se puede cambiar ahí mismo y se queda para las siguientes) */
function openRating(info) {
  const own = S.lib.ratings?.[info.key] || null, lbr = !own ? myRating(info) : null;
  const st = { mode: own?.mode || ratingScale(), stars: own?.stars ?? lbr?.stars ?? 0, score: own ? (own.score ?? own.v) : lbr ? lbr.v : 70,
    personal: own?.personal ?? (own ? own.v / 10 : lbr ? lbr.v / 10 : 7), aspects: { ...(own?.aspects || {}) } };
  const m = modal(`<div class="modal-head"><h2>${own ? 'Cambiar tu nota' : 'Puntuar'}</h2><p>${esc(info.title)}${info.year ? ` (${info.year})` : ''}${lbr ? ' · en Letterboxd le diste ' + lbStars(lbr.stars) : ''}</p></div>
    <div class="rt-body"></div>
    <div class="modal-foot">${own ? '<button class="btn btn-ghost btn-sm danger" data-rt="clear">Quitar nota</button><span style="flex:1"></span>' : ''}<button class="btn btn-ghost btn-sm" data-rt="cancel">Cancelar</button><button class="btn btn-accent btn-sm" data-rt="save">Guardar</button></div>`);
  m.classList.add('rt-modal');
  const body = $('.rt-body', m);
  const total = () => {
    const vals = Object.values(st.aspects).filter(v => v != null);
    const mean = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    return { v: Math.round(mean == null ? st.personal * 10 : 5 * st.personal + 5 * mean), mean };
  };
  const num = v => String(v).replace('.', ',');
  const paint = () => {
    let inner = '';
    if (st.mode === 'stars') {
      inner = `<div class="rt-stars" role="radiogroup">${[1, 2, 3, 4, 5].map(i => {
        const full = st.stars >= i, halfOn = !full && st.stars >= i - 0.5;
        return `<span class="rt-star ${full ? 'on' : halfOn ? 'half' : ''}"><button data-rt-star="${i - 0.5}" title="${num(i - 0.5)}"></button><button data-rt-star="${i}" title="${i}"></button>★</span>`;
      }).join('')}</div><p class="rt-big">${st.stars ? `${num(st.stars)} de 5` : 'Elige de ½ a 5 estrellas'}</p>`;
    } else if (st.mode === 'score') {
      inner = `<div class="rt-score"><input type="range" min="0" max="100" step="1" value="${st.score}" data-rt-in="score"><input type="number" min="0" max="100" value="${st.score}" data-rt-in="score"></div><p class="rt-big">${st.score} / 100</p>`;
    } else {
      const t = total();
      const row = (k, label, v, note = '') => `<div class="rt-asp ${v == null ? 'off' : ''}">
        <span class="rt-asp-l">${label}${note}</span>
        <input type="range" min="0" max="10" step="0.5" value="${v ?? 5}" data-rt-in="${k}">
        <b>${v == null ? '—' : num(v)}</b>
        ${k === 'personal' ? '<i></i>' : `<button class="rt-asp-x" data-rt-skip="${k}" title="${v == null ? 'Valorar' : 'No valorar'}">${v == null ? I.plus : I.close}</button>`}</div>`;
      inner = `<p class="rt-help">La mitad es tu nota personal; la otra mitad, la media de los aspectos que valores (los que no apliquen, déjalos sin valorar).</p>
        <div class="rt-asps">${row('personal', 'Tu nota personal', st.personal, ' <small>50 %</small>')}
          <div class="rt-asp-h">Aspectos <small>50 %${t.mean != null ? ` · media ${num(Math.round(t.mean * 10) / 10)}` : ' · sin valorar ninguno, cuenta sólo la personal'}</small></div>
          ${RT_ASPECTS.map(([k, l]) => row(k, l, st.aspects[k] ?? null)).join('')}</div>
        <p class="rt-big">${num(Math.round(t.v) / 10)} <small>/ 10 · ${t.v} / 100</small></p>`;
    }
    body.innerHTML = `<div class="cal-seg rt-scales">${RT_SCALES.map(([k, l]) => `<button class="${st.mode === k ? 'on' : ''}" data-rt-mode="${k}">${l}</button>`).join('')}</div>${inner}`;
  };
  const save = async rating => {
    try {
      const r = await window.api.rate({ key: info.key, rating, scale: rating ? st.mode : undefined, info, title: info.title });
      S.lib.ratings = r.ratings; S.lib.ratingScale = r.ratingScale;
      closeModal();
      toast(rating ? 'Nota guardada' : 'Nota quitada', 'ok');
      render(true);
    } catch (e) { toast(errText(e), 'error'); }
  };
  m.addEventListener('input', ev => {
    const k = ev.target.dataset.rtIn;
    if (!k) return;
    const v = +ev.target.value;
    if (k === 'score') st.score = Math.max(0, Math.min(100, Math.round(v)));
    else if (k === 'personal') st.personal = v;
    else st.aspects[k] = v;
    // al arrastrar, sólo el número (repintar quitaría el foco de la barra)
    if (st.mode === 'score') { $$('[data-rt-in="score"]', m).forEach(i => { if (i !== ev.target) i.value = st.score; }); $('.rt-big', m).textContent = `${st.score} / 100`; }
    else { ev.target.closest('.rt-asp')?.classList.remove('off'); ev.target.nextElementSibling.textContent = num(v); const t = total(); $('.rt-big', m).innerHTML = `${num(Math.round(t.v) / 10)} <small>/ 10 · ${t.v} / 100</small>`; }
  });
  m.addEventListener('change', ev => { if (ev.target.dataset.rtIn && st.mode === 'detail') paint(); });
  m.addEventListener('click', ev => {
    const t = ev.target.closest('[data-rt], [data-rt-mode], [data-rt-star], [data-rt-skip]');
    if (!t) return;
    ev.stopPropagation();
    if (t.dataset.rtMode) {
      // al cambiar de escala, la nota se pasa a la nueva
      const v = st.mode === 'stars' ? st.stars * 20 : st.mode === 'score' ? st.score : total().v;
      st.mode = t.dataset.rtMode;
      if (v) { st.stars = Math.max(0.5, Math.round(v / 10) / 2); st.score = Math.round(v); if (st.mode === 'detail' && !Object.keys(st.aspects).length) st.personal = Math.round(v / 5) / 2; }
      paint();
    } else if (t.dataset.rtStar) { st.stars = +t.dataset.rtStar; paint(); }
    else if (t.dataset.rtSkip) { const k = t.dataset.rtSkip; if (st.aspects[k] == null) st.aspects[k] = 5; else delete st.aspects[k]; paint(); }
    else if (t.dataset.rt === 'cancel') closeModal();
    else if (t.dataset.rt === 'clear') save(null);
    else if (t.dataset.rt === 'save') {
      if (st.mode === 'stars' && !st.stars) return toast('Elige cuántas estrellas', 'info');
      save(st.mode === 'stars' ? { mode: 'stars', stars: st.stars } : st.mode === 'score' ? { mode: 'score', score: st.score }
        : { mode: 'detail', personal: st.personal, aspects: Object.fromEntries(Object.entries(st.aspects).filter(([, v]) => v != null)) });
    }
  });
  paint();
}

document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-rate]');
  if (!b) return;
  ev.stopPropagation();
  try { openRating(JSON.parse(b.dataset.rate)); } catch {}
}, true);
