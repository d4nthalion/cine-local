// Wrapped de CineLocal en la web y en la app de escritorio: el resumen de la temporada a pantalla completa (diapositivas
// como las historias, con la imagen final para compartir), el aviso cuando sale y la pestaña de Administración para
// llevar las temporadas. Los datos los calcula el servidor (server/wrapped.js). Usa lo de app.js (S, esc, modal…),
// que se carga después: aquí sólo se llama a ello cuando ya está todo cargado.

const WR = { data: null, slides: [], i: 0, timer: null, t0: 0, left: 0, paused: false, admin: { seasons: null, users: {}, open: null, error: null } };
const WR_SLIDE_MS = 7000;
const WR_MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const WR_DAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados', 'domingos'];

const wrNum = n => Math.round(n).toLocaleString('es-ES', { useGrouping: 'always' });
/** 'AAAA-MM-DD' → «3 de marzo» (con el año si se pide) */
function wrDay(day, year = false) {
  const [y, m, d] = String(day).split('-').map(Number);
  return `${d} de ${WR_MONTHS[m - 1]}${year ? ` de ${y}` : ''}`;
}
/** El día antes (la temporada acaba el día de cierre sin incluirlo) */
function wrPrevDay(day) {
  const d = new Date(day + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
const wrHours = min => {
  const h = Math.floor(min / 60), d = Math.floor(h / 24);
  return d >= 2 ? `${d} días y ${h % 24} horas` : `${h} horas y ${Math.round(min % 60)} minutos`;
};
const wrImg = u => u ? (typeof imgSrc === 'function' ? imgSrc(u) : u) : '';
const wrArt = (x, cls = '') => `<div class="wr-art ${cls}">${x?.poster ? `<img src="${esc(wrImg(x.poster))}" alt="">` : `<span>${esc((x?.title || '?')[0])}</span>`}</div>`;
const wrFace = p => `<div class="wr-face">${p.photo ? `<img src="${esc(wrImg(p.photo))}" alt="">` : `<span>${esc(p.name.split(' ').map(w => w[0]).slice(0, 2).join(''))}</span>`}</div>`;
// los elementos entran escalonados: style="--d:N" (en décimas de segundo)
const wrIn = (n, html, tag = 'div', cls = '') => `<${tag} class="wr-in ${cls}" style="--d:${n}">${html}</${tag}>`;

/** Las diapositivas de un Wrapped (las que no tienen datos no salen) */
function wrappedSlides(d) {
  const t = d.totals, s = d.season, out = [];
  const add = (theme, html, bg = null) => out.push({ theme, html, bg });
  const end = wrPrevDay(s.end);
  const sameYear = s.start.slice(0, 4) === end.slice(0, 4);

  add('intro', `${wrIn(1, 'CineLocal', 'p', 'wr-kicker')}
    ${wrIn(3, esc(s.name), 'h1', 'wr-huge')}
    ${wrIn(6, `Del ${wrDay(s.start, !sameYear)} al ${wrDay(end, true)}`, 'p', 'wr-sub')}
    ${wrIn(9, 'Esto es lo que has visto.', 'p', 'wr-lead')}`, d.posters);

  const titanic = Math.floor(t.minutes / 195);
  add('time', `${wrIn(1, 'Has pasado', 'p', 'wr-kicker')}
    ${wrIn(3, `<b data-count="${t.minutes}">0</b>`, 'div', 'wr-big')}
    ${wrIn(4, 'minutos viendo películas y series', 'p', 'wr-sub')}
    ${wrIn(8, `Son ${wrHours(t.minutes)}.${titanic >= 2 ? ` Te habría dado para ver «Titanic» ${titanic} veces.` : ''}`, 'p', 'wr-lead')}`);

  const grid = [[t.movies, t.movies === 1 ? 'película' : 'películas'], [t.episodes, t.episodes === 1 ? 'episodio' : 'episodios'],
    [t.series, t.series === 1 ? 'serie' : 'series'], [t.days, t.days === 1 ? 'día con algo' : 'días con algo']].filter(x => x[0]);
  add('totals', `${wrIn(1, 'En números', 'p', 'wr-kicker')}
    <div class="wr-grid">${grid.map(([n, l], k) => wrIn(3 + k * 2, `<b data-count="${n}">0</b><span>${l}</span>`, 'div', 'wr-cell')).join('')}</div>
    ${t.movieViews > t.movies ? wrIn(12, `Contando las que repetiste, ${t.movieViews} sesiones de cine.`, 'p', 'wr-lead') : ''}`);

  if (d.first) add('first', `${wrIn(1, 'Todo empezó con', 'p', 'wr-kicker')}
    ${wrIn(3, wrArt(d.first, 'lg'))}
    ${wrIn(5, esc(d.first.title), 'h2', 'wr-title')}
    ${wrIn(7, `${d.first.season ? `T${d.first.season}:E${d.first.episode} · ` : ''}${new Date(d.first.at).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}`, 'p', 'wr-sub')}`, d.first.poster ? [d.first.poster] : null);

  if (d.topMovies.length) add('movies', `${wrIn(1, 'Tus películas', 'p', 'wr-kicker')}
    <ol class="wr-rank">${d.topMovies.map((m, k) => wrIn(3 + k * 2, `<em>${k + 1}</em>${wrArt(m, 'sm')}<div><b>${esc(m.title)}</b><span>${[m.year, m.views > 1 ? `${m.views} veces` : ''].filter(Boolean).join(' · ')}</span></div>`, 'li')).join('')}</ol>`,
  d.topMovies[0].backdrop ? [d.topMovies[0].backdrop] : null);

  if (d.rewatch) add('rewatch', `${wrIn(1, 'La que más has repetido', 'p', 'wr-kicker')}
    ${wrIn(3, wrArt(d.rewatch, 'lg'))}
    ${wrIn(5, esc(d.rewatch.title), 'h2', 'wr-title')}
    ${wrIn(7, `<b>${d.rewatch.views} veces</b>. Lo bueno, si se repite, dos veces bueno.`, 'p', 'wr-sub')}`, d.rewatch.backdrop ? [d.rewatch.backdrop] : null);

  if (d.topSeries.length) add('series', `${wrIn(1, 'Tus series', 'p', 'wr-kicker')}
    <ol class="wr-rank">${d.topSeries.map((m, k) => wrIn(3 + k * 2, `<em>${k + 1}</em>${wrArt(m, 'sm')}<div><b>${esc(m.title)}</b><span>${m.episodes ? `${m.episodes} ${m.episodes === 1 ? 'episodio' : 'episodios'} · ` : ''}${wrHours(m.minutes).replace(/ y 0 minutos$/, '')}</span></div>`, 'li')).join('')}</ol>`,
  d.topSeries[0].backdrop ? [d.topSeries[0].backdrop] : null);

  if (d.binge) add('binge', `${wrIn(1, 'Tu mayor maratón', 'p', 'wr-kicker')}
    ${wrIn(3, `<b data-count="${d.binge.episodes}">0</b>`, 'div', 'wr-big')}
    ${wrIn(4, `episodios de <b>${esc(d.binge.title)}</b>`, 'p', 'wr-sub')}
    ${wrIn(7, `En un solo día: el ${wrDay(d.binge.day)}. «Sólo uno más».`, 'p', 'wr-lead')}`, d.binge.backdrop ? [d.binge.backdrop] : null);

  if (d.genres.length) add('genres', `${wrIn(1, 'Lo que más te ha tirado', 'p', 'wr-kicker')}
    ${wrIn(3, esc(d.genres[0].name), 'h2', 'wr-huge sm')}
    <div class="wr-bars">${d.genres.map((g, k) => wrIn(5 + k, `<span>${esc(g.name)}</span><i style="--w:${Math.max(4, g.share)}%"></i><em>${g.share}%</em>`, 'div', 'wr-bar')).join('')}</div>`);

  const people = (list, label, one) => list.length ? `${wrIn(1, label, 'p', 'wr-kicker')}
    ${wrIn(3, wrFace(list[0]), 'div', 'wr-face-in')}
    ${wrIn(5, esc(list[0].name), 'h2', 'wr-title')}
    ${wrIn(6, `${list[0].count} ${one}`, 'p', 'wr-sub')}
    <div class="wr-strip">${list[0].titles.map((x, k) => wrIn(7 + k, wrArt(x, 'xs'))).join('')}</div>
    ${list.length > 1 ? wrIn(10, `Y después: ${list.slice(1, 4).map(p => esc(p.name)).join(', ')}`, 'p', 'wr-lead') : ''}` : '';
  if (d.directors.length) add('directors', people(d.directors, 'Tu director del año', 'películas suyas'));
  if (d.actors.length) add('actors', people(d.actors, 'La cara que más has visto', 'títulos en los que sale'));

  if (d.months.length > 1 || d.topHour != null) {
    const top = [...d.months].sort((a, b) => b.minutes - a.minutes)[0];
    const max = Math.max(...d.months.map(m => m.minutes), 1);
    const h = d.topHour, when = h == null ? '' : h < 6 ? 'de madrugada' : h < 14 ? 'por la mañana' : h < 21 ? 'por la tarde' : 'por la noche';
    add('when', `${wrIn(1, 'Cuándo ves', 'p', 'wr-kicker')}
      ${top ? wrIn(3, `Tu mes: <b>${top.name}</b>`, 'h2', 'wr-title') : ''}
      <div class="wr-months">${d.months.map((m, k) => wrIn(4 + k * 0.5, `<i style="--h:${Math.max(3, (m.minutes / max) * 100)}%" class="${m === top ? 'on' : ''}"></i><span>${m.name.slice(0, 3)}</span>`, 'div', 'wr-month')).join('')}</div>
      ${h != null ? wrIn(10, `Sobre todo ${when}, hacia las ${h}:00${d.topWeekday != null ? `, y los ${WR_DAYS[d.topWeekday]}` : ''}.`, 'p', 'wr-lead') : ''}`);
  }

  if (d.streak?.days >= 2 || d.biggestDay) add('days', `${wrIn(1, 'Días de sofá', 'p', 'wr-kicker')}
    ${d.streak?.days >= 2 ? `${wrIn(3, `<b data-count="${d.streak.days}">0</b>`, 'div', 'wr-big')}
      ${wrIn(4, `días seguidos viendo algo, del ${wrDay(d.streak.from)} al ${wrDay(d.streak.to)}`, 'p', 'wr-sub')}` : ''}
    ${d.biggestDay ? wrIn(7, `Tu día más intenso fue el <b>${wrDay(d.biggestDay.day)}</b>: ${wrHours(d.biggestDay.minutes).replace(/ y 0 minutos$/, '')} delante de la pantalla.`, 'p', 'wr-lead') : ''}`);

  if (d.oldest && d.decades.length) {
    const max = Math.max(...d.decades.map(x => x.count));
    add('decades', `${wrIn(1, 'Viaje en el tiempo', 'p', 'wr-kicker')}
      <div class="wr-decades">${d.decades.map((x, k) => wrIn(3 + k * 0.6, `<i style="--h:${(x.count / max) * 100}%"></i><span>${String(x.decade).slice(2)}s</span>`, 'div', 'wr-month')).join('')}</div>
      ${wrIn(8, `La más antigua: <b>${esc(d.oldest.title)}</b> (${d.oldest.year}).`, 'p', 'wr-lead')}`);
  }

  if (d.clients.length > 1) {
    const total = d.clients.reduce((a, c) => a + c.minutes, 0) || 1;
    add('clients', `${wrIn(1, 'Dónde lo ves', 'p', 'wr-kicker')}
      ${wrIn(3, esc(d.clients[0].name), 'h2', 'wr-huge sm')}
      <div class="wr-bars">${d.clients.map((c, k) => wrIn(5 + k, `<span>${esc(c.name)}</span><i style="--w:${Math.max(4, (c.minutes / total) * 100)}%"></i><em>${Math.round((c.minutes / total) * 100)}%</em>`, 'div', 'wr-bar')).join('')}</div>`);
  }

  // sus objetivos del perfil (server/profile.js): los cumplidos y lo cerca que quedaron los demás
  if (d.goals?.length) {
    const ok = d.goals.filter(g => g.status === 'done');
    add('goals', `${wrIn(1, 'Tus objetivos', 'p', 'wr-kicker')}
      ${wrIn(3, ok.length ? `<b data-count="${ok.length}">0</b>` : 'En marcha', 'div', ok.length ? 'wr-big' : 'wr-huge sm')}
      ${ok.length ? wrIn(4, ok.length === 1 ? 'objetivo cumplido' : 'objetivos cumplidos', 'p', 'wr-sub') : ''}
      <div class="wr-bars">${d.goals.slice(0, 6).map((g, k) => wrIn(6 + k, `<span>${esc(g.title)}</span><i style="--w:${Math.max(4, Math.round(g.done / (g.total || 1) * 100))}%"></i><em>${g.status === 'done' ? '✓' : `${g.done}/${g.total}`}</em>`, 'div', 'wr-bar')).join('')}</div>`);
  }

  add('persona', `${wrIn(1, 'Este año has sido', 'p', 'wr-kicker')}
    ${wrIn(4, esc(d.persona.name), 'h1', 'wr-huge persona')}
    ${wrIn(8, esc(d.persona.text), 'p', 'wr-lead')}`);

  add('summary', wrSummaryHTML(d), d.posters);
  return out;
}

function wrSummaryHTML(d) {
  const t = d.totals;
  const col = (label, list, sub) => list.length ? `<div class="wr-sum-col"><small>${label}</small>${list.slice(0, 5).map((x, k) => `<p><em>${k + 1}</em>${esc(x.title)}</p>`).join('')}</div>` : '';
  return `<div class="wr-sum">
    ${wrIn(1, `<span>CineLocal</span><b>${esc(d.season.name)}</b>${S.me?.user ? `<small>${esc(d.user || S.me.user)}</small>` : ''}`, 'div', 'wr-sum-head')}
    ${wrIn(2, `<div class="wr-sum-posters">${d.posters.slice(0, 4).map(p => `<img src="${esc(wrImg(p))}" alt="">`).join('')}</div>`)}
    ${wrIn(3, `${col('Películas', d.topMovies)}${col('Series', d.topSeries)}`, 'div', 'wr-sum-cols')}
    ${wrIn(4, `<div><small>Minutos</small><b>${wrNum(t.minutes)}</b></div>${d.genres[0] ? `<div><small>Género</small><b>${esc(d.genres[0].name)}</b></div>` : ''}<div><small>Has sido</small><b>${esc(d.persona.name)}</b></div>`, 'div', 'wr-sum-stats')}
    ${wrIn(5, `<button class="btn btn-accent btn-sm" data-wr="save">Guardar imagen</button>`, 'div', 'wr-sum-btns')}
  </div>`;
}

// ---------- el reproductor de diapositivas ----------
/** Abre un Wrapped. user: el de otro (vista previa de los administradores) */
async function openWrapped(id, { user = null } = {}) {
  let d;
  try { d = await window.api.wrapped.get(id, user); }
  catch (e) { toast(errText(e), 'error'); return; }
  if (!user && window.api.wrapped.seen && S.lib.wrapped?.id === id && !S.lib.wrapped.seen) {
    S.lib.wrapped.seen = true;
    window.api.wrapped.seen(id).catch(() => {});
  }
  WR.data = d;
  WR.slides = wrappedSlides(d);
  WR.i = 0;
  closeModal();
  let el = $('#wrapped');
  if (!el) { el = document.createElement('div'); el.id = 'wrapped'; document.body.appendChild(el); }
  el.className = 'wr';
  el.innerHTML = `<div class="wr-stage">
      <div class="wr-bars-top">${WR.slides.map(() => '<i><b></b></i>').join('')}</div>
      <button class="wr-close" data-wr="close" title="Cerrar">${I.close}</button>
      ${user ? `<span class="wr-preview">Vista previa · ${esc(user)}</span>` : ''}
      <div class="wr-slide" id="wrSlide"></div>
      <button class="wr-nav prev" data-wr="prev" aria-label="Anterior"></button>
      <button class="wr-nav next" data-wr="next" aria-label="Siguiente"></button>
    </div>`;
  document.body.classList.add('wr-open');
  wrShow(0);
}

function closeWrapped() {
  clearTimeout(WR.timer);
  $('#wrapped')?.remove();
  document.body.classList.remove('wr-open');
  if (S.route?.name === 'home') render(true);
}

function wrShow(i) {
  if (i < 0) i = 0;
  if (i >= WR.slides.length) { closeWrapped(); return; }
  WR.i = i;
  const sl = WR.slides[i];
  const box = $('#wrSlide');
  if (!box) return;
  const bg = sl.bg?.length
    ? sl.bg.length > 1
      ? `<div class="wr-mosaic">${[...sl.bg, ...sl.bg].slice(0, 24).map(p => `<img src="${esc(wrImg(p))}" alt="">`).join('')}</div>`
      : `<div class="wr-backdrop" style="background-image:url('${esc(wrImg(sl.bg[0]))}')"></div>` : '';
  box.className = `wr-slide t-${sl.theme}`;
  box.innerHTML = `${bg}<div class="wr-content">${sl.html}</div>`;
  $$('.wr-bars-top i', $('#wrapped')).forEach((b, k) => { b.className = k < i ? 'done' : k === i ? 'on' : ''; });
  wrCount(box);
  // la última se queda quieta (para guardar la imagen)
  WR.paused = false;
  WR.left = i === WR.slides.length - 1 ? 0 : WR_SLIDE_MS;
  wrRun();
}

function wrRun() {
  clearTimeout(WR.timer);
  const bar = $('.wr-bars-top i.on b', $('#wrapped'));
  if (!WR.left) { if (bar) bar.style.cssText = 'transition:none;width:100%'; return; }
  WR.t0 = performance.now();
  if (bar) {
    const done = 100 * (1 - WR.left / WR_SLIDE_MS);
    bar.style.cssText = `transition:none;width:${done}%`;
    void bar.offsetWidth;
    bar.style.cssText = `transition:width ${WR.left}ms linear;width:100%`;
  }
  WR.timer = setTimeout(() => wrShow(WR.i + 1), WR.left);
}
function wrPause(on) {
  if (!WR.left || on === WR.paused) return;
  WR.paused = on;
  $('#wrapped')?.classList.toggle('paused', on);
  if (on) {
    clearTimeout(WR.timer);
    WR.left = Math.max(300, WR.left - (performance.now() - WR.t0));
    const bar = $('.wr-bars-top i.on b', $('#wrapped'));
    if (bar) bar.style.cssText = `transition:none;width:${100 * (1 - WR.left / WR_SLIDE_MS)}%`;
  } else wrRun();
}

/** Los números grandes cuentan hasta su valor */
function wrCount(root) {
  for (const b of $$('[data-count]', root)) {
    const to = +b.dataset.count, t0 = performance.now() + 300, dur = 1400;
    const step = now => {
      if (!b.isConnected) return;
      const k = Math.min(1, Math.max(0, (now - t0) / dur));
      b.textContent = wrNum(to * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
}

// ---------- la imagen para compartir (1080 × 1920) ----------
function wrLoadImg(src) {
  return new Promise(res => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => res(img);
    img.onerror = () => res(null);
    // otra dirección: la carátula ya cargada en la página está en la caché sin permiso para dibujarla (CORS)
    const u = wrImg(src);
    img.src = /^https?:/.test(u) ? u + (u.includes('?') ? '&' : '?') + 'wr=1' : u;
  });
}
async function wrSaveImage() {
  const d = WR.data, t = d.totals;
  const c = document.createElement('canvas');
  c.width = 1080; c.height = 1920;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 1080, 1920);
  grad.addColorStop(0, '#2e1065'); grad.addColorStop(.55, '#831843'); grad.addColorStop(1, '#0b0b12');
  g.fillStyle = grad; g.fillRect(0, 0, 1080, 1920);
  const font = (w, px) => `${w} ${px}px "Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif`;
  // carátulas arriba
  const imgs = (await Promise.all(d.posters.slice(0, 4).map(wrLoadImg))).filter(Boolean);
  const pw = 220, ph = 330, gap = 24, x0 = (1080 - (imgs.length * pw + (imgs.length - 1) * gap)) / 2;
  imgs.forEach((im, k) => {
    g.save();
    g.translate(x0 + k * (pw + gap) + pw / 2, 300 + ph / 2);
    g.rotate((k - (imgs.length - 1) / 2) * 0.05);
    g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 40;
    g.drawImage(im, -pw / 2, -ph / 2, pw, ph);
    g.restore();
  });
  g.fillStyle = '#fff'; g.textAlign = 'left';
  g.font = font(600, 40); g.globalAlpha = .75; g.fillText('CineLocal', 80, 140); g.globalAlpha = 1;
  g.font = font(800, 84); g.fillText(d.season.name, 80, 230);
  const col = (x, label, list) => {
    g.font = font(600, 34); g.globalAlpha = .7; g.fillText(label, x, 800); g.globalAlpha = 1;
    list.slice(0, 5).forEach((m, k) => {
      g.font = font(700, 40); g.fillText(`${k + 1}`, x, 870 + k * 70);
      g.font = font(500, 40);
      let s = m.title;
      while (g.measureText(s).width > 380 && s.length > 3) s = s.slice(0, -2);
      g.fillText(s === m.title ? s : s.trimEnd() + '…', x + 48, 870 + k * 70);
    });
  };
  col(80, 'Películas', d.topMovies);
  col(560, 'Series', d.topSeries);
  const stat = (x, y, label, value) => {
    g.font = font(600, 34); g.globalAlpha = .7; g.fillText(label, x, y); g.globalAlpha = 1;
    g.font = font(800, 64); g.fillText(value, x, y + 76);
  };
  stat(80, 1300, 'Minutos', wrNum(t.minutes));
  if (d.genres[0]) stat(560, 1300, 'Género', d.genres[0].name);
  stat(80, 1500, 'Has sido', d.persona.name);
  g.font = font(500, 32); g.globalAlpha = .6;
  g.fillText(`${t.movies} películas · ${t.episodes} episodios · ${t.days} días`, 80, 1760);
  g.globalAlpha = 1;
  let blob;
  try { blob = await new Promise(r => c.toBlob(r, 'image/png')); }
  catch { toast('No se ha podido crear la imagen', 'error'); return; }
  const name = `${d.season.name.replace(/[^\w\- ]+/g, '').trim() || 'Wrapped'}.png`;
  const file = new File([blob], name, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] }) && /Android|iPhone|iPad/i.test(navigator.userAgent)) {
    try { await navigator.share({ files: [file], title: d.season.name }); return; } catch {}
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// ---------- el aviso: tarjeta en Inicio y, la primera vez, emergente ----------
/** La tarjeta de Inicio (durante dos meses desde que se publica, o hasta abrirlo si es más tarde) */
function wrappedBanner() {
  const w = S.lib.wrapped;
  if (!w || !window.api.wrapped || (w.seen && Date.now() - (w.publishedAt || 0) > 60 * 864e5)) return '';
  return `<section class="wr-banner" data-wr-open="${esc(w.id)}" tabindex="0">
    <div class="wr-banner-art"><i></i><i></i><i></i></div>
    <div class="wr-banner-text"><small>${w.seen ? 'Tu resumen' : '¡Ya está aquí!'}</small><b>${esc(w.name)}</b>
      <span>Todo lo que has visto en CineLocal, del ${wrDay(w.start, true)} al ${wrDay(wrPrevDay(w.end), true)}.</span></div>
    <span class="btn btn-accent btn-sm">${w.seen ? 'Volver a verlo' : 'Descúbrelo'}</span>
  </section>`;
}

/** Al abrir la app: si hay uno nuevo sin abrir, sale una vez. Devuelve si lo ha enseñado */
const wrTeased = new Set();
function maybeWrappedTeaser() {
  const w = S.lib.wrapped;
  if (!w || w.seen || !window.api.wrapped || wrTeased.has(w.id) || $('#modalRoot').innerHTML || $('#wrapped')) return false;
  wrTeased.add(w.id);
  const m = modal(`<div class="wr-teaser">
      <div class="wr-banner-art big"><i></i><i></i><i></i></div>
      <small>CineLocal</small><h2>${esc(w.name)}</h2>
      <p>Ya está tu resumen de la temporada: lo que más has visto, tus géneros, tus maratones y qué clase de espectador has sido.</p>
    </div>
    <div class="modal-foot" style="gap:10px"><button class="btn btn-ghost btn-sm" data-r="0">Luego</button><button class="btn btn-accent btn-sm" data-r="1">Verlo ahora</button></div>`);
  m.classList.add('wr-teaser-modal');
  m.addEventListener('click', e => {
    const b = e.target.closest('[data-r]');
    if (!b) return;
    closeModal();
    if (b.dataset.r === '1') openWrapped(w.id);
  });
  return true;
}

// ---------- Administración → Wrapped ----------
const WR_STATUS = { counting: ['Contando', 'ok'], closed: ['Contador cerrado', 'warn'], built: ['Construido', 'warn'], published: ['Publicado', 'ok'] };

async function loadWrappedAdmin() {
  try { WR.admin.seasons = (await window.api.wrapped.list()).seasons || []; WR.admin.error = null; }
  catch (e) { WR.admin.error = errText(e); }
  if (!WR.admin.open && WR.admin.seasons?.length) WR.admin.open = WR.admin.seasons[0].id;
  if (WR.admin.open) loadWrappedUsers(WR.admin.open);
  if (S.route.name === 'wrapped') render(true);
}
async function loadWrappedUsers(id) {
  try { WR.admin.users[id] = (await window.api.wrapped.users(id)).users; }
  catch (e) { WR.admin.users[id] = { error: errText(e) }; }
  if (S.route.name === 'wrapped') render(true);
}

function viewWrappedAdmin() {
  const a = WR.admin, list = a.seasons;
  const counting = list?.some(s => s.status === 'counting');
  const today = new Date().toLocaleDateString('sv-SE');
  const season = s => {
    const [label, pill] = WR_STATUS[s.status];
    const open = a.open === s.id;
    const users = a.users[s.id];
    const range = `Desde el ${wrDay(s.start, true)} · ${s.end ? `hasta el ${wrDay(wrPrevDay(s.end), true)}` : 'sigue contando'}`;
    const btns = {
      counting: `<label class="wr-adm-date">Cerrar el contador el <input class="input" type="date" data-wr-date="end" value="${today}"></label>
        <button class="btn btn-ghost btn-sm" data-wr-op="close" data-id="${s.id}">Cerrar contador</button>`,
      closed: `<button class="btn btn-ghost btn-sm" data-wr-op="reopen" data-id="${s.id}">Reabrir contador</button>
        <button class="btn btn-accent btn-sm" data-wr-op="build" data-id="${s.id}">Construir</button>`,
      built: `<button class="btn btn-ghost btn-sm" data-wr-op="reopen" data-id="${s.id}">Reabrir contador</button>
        <button class="btn btn-ghost btn-sm" data-wr-op="build" data-id="${s.id}">Volver a construir</button>
        <button class="btn btn-accent btn-sm" data-wr-op="publish" data-id="${s.id}">Publicar</button>`,
      published: `<button class="btn btn-ghost btn-sm" data-wr-op="unpublish" data-id="${s.id}">Retirar</button>`
    }[s.status];
    const userRows = !open ? '' : !users ? '<p class="coll-hint">Cargando…</p>' : users.error ? `<p class="coll-hint" style="color:#f87171">${esc(users.error)}</p>`
      : !users.length ? '<p class="coll-hint">Nadie ha visto nada todavía en esta temporada.</p>'
      : `<div class="wr-adm-users">${users.map(u => `<div class="wr-adm-user">
          <span class="user-av">${esc(u.name[0].toUpperCase())}</span>
          <div class="wr-adm-u"><b>${esc(u.name)}</b><small>${wrHours(u.minutes).replace(/ y 0 minutos$/, '')} · ${u.movies} películas · ${u.episodes} episodios</small></div>
          ${u.bulk || u.includeBulk ? `<label class="wr-adm-bulk" title="Películas o episodios marcados como vistos de golpe (más de 12 seguidos): ponerse al día con lo visto en otra parte"><label class="switch"><input type="checkbox" data-wr-bulk="${esc(u.name)}" data-id="${s.id}" ${u.includeBulk ? 'checked' : ''}><span></span></label><span>Contar ${u.bulk} marcados de golpe</span></label>` : ''}
          <button class="btn btn-ghost btn-sm" data-wr-adjust="${esc(u.name)}" data-id="${s.id}" title="Quitar lo que no debe contar o sumar lo visto con otro usuario">Qué cuenta${u.adjusted ? ` <span class="count">${u.adjusted}</span>` : ''}</button>
          <button class="btn btn-ghost btn-sm" data-wr-preview="${esc(u.name)}" data-id="${s.id}">Vista previa</button>
        </div>`).join('')}</div>`;
    return `<div class="wr-adm-season ${open ? 'open' : ''}">
      <div class="wr-adm-head" data-wr-toggle="${s.id}">
        <div><input class="wr-adm-name" data-wr-name="${s.id}" value="${esc(s.name)}" maxlength="60" title="Cambiar el nombre">
          <small>${range}${s.builtAt ? ` · construido ${ago(s.builtAt)}` : ''}${s.publishedAt ? ` · publicado ${ago(s.publishedAt)}` : ''}</small></div>
        <span class="status-pill ${pill}">${label}</span>
      </div>
      ${s.status !== 'published' ? `<label class="wr-adm-date">Se publica solo el <input class="input" type="date" data-wr-pub="${s.id}" value="${esc(s.publishAt || '')}">
        <small>${s.publishAt ? 'Ese día se cierra el contador (si sigue abierto), se construye y se publica.' : 'Sin fecha: sólo se publica a mano.'}</small></label>` : ''}
      <div class="wr-adm-btns">${btns}${s.status !== 'published' ? `<span style="flex:1"></span><button class="btn btn-ghost btn-sm" data-wr-op="delete" data-id="${s.id}">Borrar</button>` : ''}</div>
      ${open ? `<h3 class="wr-adm-sub">Quién sale <span class="count">${Array.isArray(users) ? users.length : ''}</span></h3>${userRows}` : ''}
    </div>`;
  };
  const start = counting || !list ? '' : `<div class="wr-adm-new">
      <h2 class="coll-sec" style="margin-top:0">Comenzar temporada</h2>
      <p class="coll-hint">Ahora mismo no se está contando nada para ningún Wrapped.</p>
      <div class="wr-adm-btns">
        <input class="input" id="wrNewName" maxlength="60" placeholder="Nombre (por ejemplo, Wrapped ${new Date().getFullYear() + 1})">
        <label class="wr-adm-date">Desde el <input class="input" type="date" id="wrNewStart" value="${today}"></label>
        <button class="btn btn-accent btn-sm" data-wr-op="start">Comenzar</button>
      </div></div>`;
  return `<div class="page wr-admin">${adminHead('wrapped')}
    <p class="req-intro">El resumen de la temporada de cada uno, al estilo de Spotify Wrapped. Cuenta lo visto en CineLocal (también lo marcado a mano, salvo si se marcan muchas cosas de golpe) y nunca lo que llega de Letterboxd. Cada uno ve sólo lo suyo.</p>
    ${a.error ? `<p class="coll-hint" style="color:#f87171">${esc(a.error)}</p>` : !list ? '<p class="coll-hint">Cargando…</p>' : ''}
    ${start}
    ${(list || []).map(season).join('')}
  </div>`;
}

async function wrAdminOp(q, confirmText) {
  if (confirmText && !await confirmModal(...confirmText)) return;
  try {
    WR.admin.seasons = (await window.api.wrapped.op(q)).seasons;
    if (q.op === 'start') WR.admin.open = WR.admin.seasons.find(s => s.status === 'counting')?.id || null;
    if (q.op === 'delete') delete WR.admin.users[q.id];
    const ok = { close: 'Contador cerrado', reopen: 'Contador abierto de nuevo', build: 'Wrapped construido', publish: 'Wrapped publicado: ya lo pueden ver', unpublish: 'Wrapped retirado', start: 'Temporada comenzada', delete: 'Temporada borrada' }[q.op];
    if (ok) toast(ok, 'ok');
    if (WR.admin.open && q.op !== 'delete') loadWrappedUsers(WR.admin.open);
    render(true);
  } catch (e) { toast(errText(e), 'error'); }
}

/**
 * Qué cuenta para un usuario en una temporada: quitar títulos o temporadas de una serie (lo marcado como visto que no se
 * vio ahora) y sumar lo que vio con otro usuario (una serie entera o una temporada)
 */
async function wrAdjust(id, user) {
  const season = WR.admin.seasons?.find(x => x.id === id);
  let data;
  try { data = await window.api.wrapped.titles(id, user); } catch (e) { toast(errText(e), 'error'); return; }
  const st = { exclude: new Set(data.exclude || []), borrow: data.borrow || [], from: '', fromTitles: null, pick: '', pickSeason: '' };
  const m = modal(`<div class="modal-head"><h2>Qué cuenta para ${esc(user)}</h2>
      <p>${esc(season?.name || 'Wrapped')}. Quita lo que no se vio de verdad en la temporada (por ejemplo, una temporada marcada como vista para ponerse al día) y suma lo que vio con otro usuario.</p></div>
    <div class="wr-adj" id="wrAdj"></div>
    <div class="modal-foot" style="gap:10px"><button class="btn btn-ghost btn-sm" data-r="0">Cancelar</button><button class="btn btn-accent btn-sm" data-r="1">Guardar</button></div>`);
  const thumb = p => p ? `<img src="${esc(p)}" alt="" loading="lazy">` : '<span></span>';
  const eps = n => n === 1 ? '1 episodio' : `${n} episodios`;
  const paint = () => {
    const own = data.titles.map(t => {
      const off = st.exclude.has(t.key);
      const seasons = t.type === 'series' && t.seasons.length ? `<div class="wr-adj-seasons">${t.seasons.map(x => {
        const k = t.key + '#' + x.season, on = !off && !st.exclude.has(k);
        return `<button class="chip ${on ? 'on' : ''}" data-adj-season="${esc(k)}" ${off ? 'disabled' : ''} title="${on ? 'Cuenta: tocar para quitarla' : 'No cuenta: tocar para que cuente'}">T${x.season} · ${x.episodes ? eps(x.episodes) : 'empezada'}</button>`;
      }).join('')}</div>` : '';
      const info = t.type === 'movie' ? `Película${t.minutes ? ` · ${t.minutes} min vistos aquí` : ' · marcada como vista'}` : `Serie · ${eps(t.seasons.reduce((n, x) => n + x.episodes, 0))}`;
      return `<div class="wr-adj-row ${off ? 'off' : ''}">${thumb(t.poster)}
        <div class="wr-adj-t"><b>${esc(t.title)}${t.year ? ` <small>(${t.year})</small>` : ''}</b><small>${info}</small>${seasons}</div>
        <label class="switch" title="${off ? 'No cuenta' : 'Cuenta'}"><input type="checkbox" data-adj-title="${esc(t.key)}" ${off ? '' : 'checked'}><span></span></label></div>`;
    }).join('') || '<p class="coll-hint">No tiene nada en su historial de esta temporada.</p>';
    const borrowed = st.borrow.map((b, i) => `<div class="wr-adj-row">${thumb(b.poster)}
        <div class="wr-adj-t"><b>${esc(b.title || b.key)}</b><small>${b.season != null ? `Temporada ${b.season}` : 'Todo'} · lo visto por ${esc(b.from)}${b.episodes ? ` · ${eps(b.episodes)}` : ''}</small></div>
        <button class="btn btn-ghost btn-sm" data-adj-unborrow="${i}">Quitar</button></div>`).join('');
    const ft = st.fromTitles, sel = ft?.find(t => t.key === st.pick);
    const add = `<div class="wr-adj-add">
        <select class="input" data-adj-from><option value="">Usuario…</option>${(data.others || []).map(n => `<option ${n === st.from ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
        ${st.from ? !ft ? '<span class="coll-hint">Cargando…</span>' : !ft.length ? '<span class="coll-hint">No ha visto nada en esta temporada</span>'
          : `<select class="input" data-adj-pick><option value="">Título…</option>${ft.map(t => `<option value="${esc(t.key)}" ${t.key === st.pick ? 'selected' : ''}>${esc(t.title)}${t.year ? ` (${t.year})` : ''}</option>`).join('')}</select>` : ''}
        ${sel?.type === 'series' && sel.seasons.length ? `<select class="input" data-adj-season-pick><option value="">Todas las temporadas</option>${sel.seasons.map(x => `<option value="${x.season}" ${String(x.season) === st.pickSeason ? 'selected' : ''}>Temporada ${x.season} (${eps(x.episodes)})</option>`).join('')}</select>` : ''}
        ${sel ? '<button class="btn btn-ghost btn-sm" data-adj-borrow>Sumar</button>' : ''}
      </div>`;
    $('#wrAdj', m).innerHTML = `<h3 class="wr-adm-sub">Lo que ha visto</h3><div class="wr-adj-list">${own}</div>
      <h3 class="wr-adm-sub">Visto con otro usuario</h3>${borrowed ? `<div class="wr-adj-list">${borrowed}</div>` : '<p class="coll-hint">Lo que vio desde la cuenta de otro (una serie entera o una temporada) cuenta también para su Wrapped.</p>'}${add}`;
  };
  paint();
  m.addEventListener('change', async e => {
    const t = e.target;
    if (t.dataset.adjTitle) { t.checked ? st.exclude.delete(t.dataset.adjTitle) : st.exclude.add(t.dataset.adjTitle); paint(); }
    else if ('adjFrom' in t.dataset) {
      st.from = t.value; st.fromTitles = null; st.pick = ''; st.pickSeason = ''; paint();
      if (st.from) {
        const from = st.from;
        try { const r = await window.api.wrapped.titles(id, null, from); if (st.from === from) st.fromTitles = r.titles; }
        catch (err) { toast(errText(err), 'error'); st.fromTitles = []; }
        paint();
      }
    } else if ('adjPick' in t.dataset) { st.pick = t.value; st.pickSeason = ''; paint(); }
    else if ('adjSeasonPick' in t.dataset) { st.pickSeason = t.value; }
  });
  m.addEventListener('click', async e => {
    const t = e.target;
    const sb = t.closest('[data-adj-season]');
    if (sb && !sb.disabled) { const k = sb.dataset.adjSeason; st.exclude.has(k) ? st.exclude.delete(k) : st.exclude.add(k); paint(); return; }
    const ub = t.closest('[data-adj-unborrow]');
    if (ub) { st.borrow.splice(+ub.dataset.adjUnborrow, 1); paint(); return; }
    if (t.closest('[data-adj-borrow]')) {
      const sel = st.fromTitles?.find(x => x.key === st.pick);
      if (!sel) return;
      const season = st.pickSeason === '' ? null : +st.pickSeason;
      const x = sel.seasons.find(y => y.season === season);
      if (!st.borrow.some(b => b.from === st.from && b.key === sel.key && b.season === season)) {
        st.borrow.push({ from: st.from, key: sel.key, season, title: sel.title, poster: sel.poster,
          episodes: season == null ? sel.seasons.reduce((n, y) => n + y.episodes, 0) : x?.episodes || 0 });
      }
      st.pick = ''; st.pickSeason = ''; paint();
      return;
    }
    const b = t.closest('[data-r]');
    if (!b) return;
    if (b.dataset.r === '0') { closeModal(); return; }
    b.disabled = true;
    try {
      WR.admin.seasons = (await window.api.wrapped.op({ op: 'adjust', id, user, exclude: [...st.exclude], borrow: st.borrow.map(({ from, key, season, title }) => ({ from, key, season, title })) })).seasons;
      closeModal();
      toast('Guardado: el Wrapped de ' + user + ' ya cuenta así', 'ok');
      loadWrappedUsers(id);
    } catch (err) { b.disabled = false; toast(errText(err), 'error'); }
  });
}

// ---------- eventos ----------
document.addEventListener('click', e => {
  const t = e.target;
  const w = t.closest('[data-wr]');
  if (w) {
    const a = w.dataset.wr;
    if (a === 'close') closeWrapped();
    // al soltar después de mantener pulsado (pausa) no se pasa de diapositiva
    else if ((a === 'prev' || a === 'next') && performance.now() - (WR.down || 0) > 350) return;
    else if (a === 'prev') wrShow(WR.i - 1);
    else if (a === 'next') wrShow(WR.i + 1);
    else if (a === 'save') wrSaveImage();
    return;
  }
  const open = t.closest('[data-wr-open]');
  if (open) { openWrapped(open.dataset.wrOpen); return; }
  const adj = t.closest('[data-wr-adjust]');
  if (adj) { wrAdjust(adj.dataset.id, adj.dataset.wrAdjust); return; }
  const prev = t.closest('[data-wr-preview]');
  if (prev) { openWrapped(prev.dataset.id, { user: prev.dataset.wrPreview }); return; }
  const op = t.closest('[data-wr-op]');
  if (op) {
    const id = op.dataset.id, kind = op.dataset.wrOp;
    const s = WR.admin.seasons?.find(x => x.id === id);
    if (kind === 'close') {
      const end = $('[data-wr-date="end"]', op.closest('.wr-adm-season'))?.value;
      wrAdminOp({ op: 'close', id, end }, ['Cerrar el contador', `Lo que se vea desde el ${end ? wrDay(end, true) : 'hoy'} (incluido) ya no cuenta para «${s?.name}». Para que se cuente en otro, comienza después una temporada nueva.`, 'Cerrar contador']);
    } else if (kind === 'start') {
      wrAdminOp({ op: 'start', name: $('#wrNewName')?.value || '', start: $('#wrNewStart')?.value || '' });
    } else if (kind === 'publish') {
      wrAdminOp({ op: 'publish', id }, ['Publicar el Wrapped', 'Cada uno verá el suyo: en Inicio y, la primera vez, como aviso al abrir la app.', 'Publicar']);
    } else if (kind === 'unpublish') {
      wrAdminOp({ op: 'unpublish', id }, ['Retirar el Wrapped', 'Dejará de verse hasta que lo publiques otra vez.', 'Retirar']);
    } else if (kind === 'delete') {
      wrAdminOp({ op: 'delete', id }, ['Borrar la temporada', 'Se borra la temporada (el historial de lo visto se queda). No se puede deshacer.', 'Borrar']);
    } else wrAdminOp({ op: kind, id });
    return;
  }
  const tog = t.closest('[data-wr-toggle]');
  if (tog && !t.closest('input')) {
    const id = tog.dataset.wrToggle;
    WR.admin.open = WR.admin.open === id ? null : id;
    if (WR.admin.open && !WR.admin.users[id]) loadWrappedUsers(id);
    render(true);
  }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.wrBulk) wrAdminOp({ op: 'bulk', id: t.dataset.id, user: t.dataset.wrBulk, on: t.checked });
  else if (t.dataset.wrPub) wrAdminOp({ op: 'edit', id: t.dataset.wrPub, publishAt: t.value || null });
  else if (t.dataset.wrName && t.value.trim()) wrAdminOp({ op: 'edit', id: t.dataset.wrName, name: t.value.trim() });
});
document.addEventListener('keydown', e => {
  if (!$('#wrapped')) return;
  if (e.key === 'Escape') { e.stopPropagation(); closeWrapped(); }
  else if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); wrShow(WR.i + 1); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); wrShow(WR.i - 1); }
  else return;
  e.stopImmediatePropagation();
}, true);
// mantener pulsado pausa (como en las historias)
document.addEventListener('pointerdown', e => {
  if (!e.target.closest('#wrapped .wr-nav')) return;
  WR.down = performance.now();
  WR.hold = setTimeout(() => wrPause(true), 200);
});
document.addEventListener('pointerup', () => { clearTimeout(WR.hold); if ($('#wrapped')) wrPause(false); });
document.addEventListener('visibilitychange', () => { if ($('#wrapped')) wrPause(document.hidden); });
