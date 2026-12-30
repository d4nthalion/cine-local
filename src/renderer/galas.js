// Pestaña «Premios» de Películas: las galas de los Óscar, Goya, Globos de Oro y BAFTA año a año, por categorías o por películas.
// Los datos los da src/main/galas.js. Como profile.js, usa lo de app.js cuando ya está todo cargado.
const GALA_NAMES = { oscar: 'Óscar', goya: 'Goya', globo: 'Globos de Oro', bafta: 'BAFTA' };
const GALA_SLUGS = { oscar: 'oscar', goya: 'goya', globo: 'globos-de-oro', bafta: 'bafta' };
const GA = { data: {}, open: new Set(), all: {} };
const galaSlug = id => GALA_SLUGS[id] || 'oscar';
const galaFromPath = (b, c) => { const id = Object.keys(GALA_SLUGS).find(k => GALA_SLUGS[k] === b); return id ? { id, ...(/^\d{4}(-2)?$/.test(c || '') && { y: c }) } : {}; };
const galaKey = r => `${r.id || 'oscar'}:${r.y || ''}`;
const galaNow = () => GA.data[galaKey(S.route)];
const galaYear = y => String(y).replace(/-2$/, ' (2.ª)');
function galaTitle(r) { const y = r.y || GA.data[galaKey(r)]?.d?.year; return r.id || y ? `${GALA_NAMES[r.id || 'oscar']}${y ? ' ' + galaYear(y) : ''}` : 'Premios'; }

async function loadGala() {
  const r = S.route, key = galaKey(r), had = GA.data[key];
  try { GA.data[key] = { d: await window.api.getGala({ award: r.id || 'oscar', year: r.y || null }) }; }
  catch (e) { GA.data[key] = had?.d ? had : { error: errText(e) }; }
  const d = GA.data[key].d;
  if (d) GA.data[`${d.award}:${d.year}`] = GA.data[key];
  if (S.route.name !== 'awards' || galaKey(S.route) !== key) return;
  if (JSON.stringify(d) !== JSON.stringify(had?.d) || GA.data[key].error) render(true);
}

const gaDay = s => new Date(s + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });
const gaDate = s => new Date(s + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
const gaLeft = s => Math.round((new Date(s + 'T12:00:00') - new Date(new Date().toDateString() + ' 12:00')) / 864e5);
const gaWait = n => n > 1 ? `Faltan ${n} días` : n === 1 ? 'Mañana' : n === 0 ? 'Hoy' : '';
const gaPoster = (w, size) => w.o ? `https://image.tmdb.org/t/p/${size}${w.o}` : null;

/** Lo que hace falta de cada título para pintarlo: si está en la biblioteca, si se ha visto y a dónde lleva */
function gaWorks(d) {
  const own = new Map();
  for (const it of S.lib.items) if (it.meta?.tmdbId) own.set(`${it.type}:${it.meta.tmdbId}`, it);
  return d.works.map(w => {
    const type = w.s ? 'series' : 'movie', id = w.m || w.s, it = id && own.get(`${type}:${id}`), title = it ? T(it) : w.n || w.t;
    const seen = it ? isSeen(it) || (type === 'movie' && !!lbOf(id)?.watched) : type === 'movie' && id && !!lbOf(id)?.watched;
    return { ...w, type, id, it, title, seen, open: it ? `data-open="${it.id}"` : id ? `data-title-type="${type}" data-title-id="${id}"` : '' };
  });
}
/** La marca de cada título: visto, en la biblioteca o, si no se tiene, el botón de la Watchlist */
function gaMark(w) {
  if (w.seen) return `<span class="ga-mark seen" title="Vista">${I.check}</span>`;
  if (w.it) return `<button class="ga-mark own" ${w.open} title="En tu biblioteca" aria-label="${esc(w.title)}: en tu biblioteca">${I.play}</button>`;
  if (!w.id) return '<span class="ga-mark none"></span>';
  const key = `${w.type}:${w.id}`, on = inWatchlist(key), text = on ? 'Quitar de la Watchlist' : 'Añadir a la Watchlist';
  const e = { key, tmdb: w.id, type: w.type, title: w.title, year: w.y || null, poster: gaPoster(w, 'w342') };
  return `<button class="ga-mark ${on ? 'saved' : 'add'}" data-action="wl-toggle" data-entry="${esc(JSON.stringify(e))}" title="${text}" aria-label="${text}: ${esc(w.title)}">${on ? I.bookmarkOn : I.plus}</button>`;
}
function gaArt(w, cls = '', size = 'w185') {
  const src = w && gaPoster(w, size), inner = src ? `<img loading="lazy" src="${src}" alt="">` : `<span class="ga-noart" style="background:hsl(${hue(w?.title || '')} 30% 22%)">${cls === 'mini' ? '' : esc(w?.title || '')}</span>`;
  return w?.open ? `<button class="ga-art ${cls}" ${w.open} aria-label="${esc(w.title)}" title="${esc(w.title)}">${inner}</button>` : `<span class="ga-art ${cls}">${inner}</span>`;
}
const gaTitle = w => w.open ? `<button class="ga-link" ${w.open}>${esc(w.title)}</button>` : esc(w.title);
/** Los nombres; quien tenga página aquí (reparto, dirección y guion), con enlace */
function gaWho(who, cat) {
  const as = /dirección(?! artística| de producción)/.test(cat.c) ? 'director' : /guion|argumento/.test(cat.c) ? 'writer' : cat.k === 'who' ? 'actor' : null;
  return who.map(([t, id]) => !id || !as ? esc(t) : `<button class="ga-link" ${as === 'director' ? `data-director="p${id}"` : as === 'writer' ? `data-writer="${id}" data-writer-name="${esc(t)}"` : `data-actor="${id}" data-actor-name="${esc(t)}"`}>${esc(t)}</button>`).join('');
}
/** Los dos renglones de un candidato: en interpretación y dirección manda la persona; en lo demás, la película */
function gaLines(e, cat, W) {
  const films = e.f.map(i => gaTitle(W[i])).join(', '), who = gaWho(e.who, cat);
  if (cat.k === 'song' && e.song) return [`«${esc(e.song)}»`, films];
  if (cat.k === 'who' && who) return [who, films];
  if (cat.k === 'intl' && e.land) return [films || who, esc(e.land)];
  return films ? [films, who] : [who, ''];
}

function gaMain(cat, W, i) {
  const cell = (e, w) => `<div class="ga-cell ${e.w ? 'won' : ''}">${gaArt(w, e.w ? 'gold' : '', 'w342')}
    ${e.w ? `<div class="ga-won">${awIcon(S.route.id || 'oscar')}Ganadora</div>` : ''}<div class="ga-cap"><span>${gaTitle(w)}</span>${gaMark(w)}</div></div>`;
  const list = cat.n.filter(e => e.f.length).sort((a, b) => (b.w || 0) - (a.w || 0));
  return `<section class="ga-main"><h3>${esc(cat.c)}</h3><div class="ga-main-row">${list.map(e => cell(e, W[e.f[0]])).join('')}</div></section>`;
}

function gaCard(cat, W, d, i) {
  const list = [...cat.n].sort((a, b) => (b.w || 0) - (a.w || 0)), top = list[0]?.w ? list[0] : null, rest = top ? list.slice(1) : list;
  const row = e => { const [a, b] = gaLines(e, cat, W), w = W[e.f[0]]; return `<li class="${e.w ? 'won' : ''}">${gaArt(w, 'mini', 'w92')}<div class="ga-line">${e.w ? awIcon(d.award) : ''}<b>${a}</b>${b ? `<span> · ${b}</span>` : ''}</div>${w ? gaMark(w) : ''}</li>`; };
  // la criba: las carátulas, que son muchas y aún no hay nombres
  if (d.state === 'criba' && cat.k !== 'song') {
    const key = `${d.year}:${i}`, open = GA.open.has(key), l = open ? list : list.slice(0, 6);
    return `<section class="ga-card ${open ? 'wide' : ''}"><header><h3>${esc(cat.c)}<span class="count">${list.length}</span></h3>${list.length > 6 ? `<button class="link-btn" data-ga-open="${key}" aria-expanded="${open}">${open ? 'Ver menos' : `Ver las ${list.length}`}</button>` : ''}</header>
      <div class="ga-strip">${l.map(e => { const w = W[e.f[0]]; return `<div class="ga-cell">${gaArt(w)}${gaMark(w)}${open ? `<div class="ga-cap"><span>${gaTitle(w)}${e.land ? `<small>${esc(e.land)}</small>` : ''}</span></div>` : ''}</div>`; }).join('')}</div></section>`;
  }
  const [a, b] = top ? gaLines(top, cat, W) : [], w = top && W[top.f[0]];
  return `<section class="ga-card ${top ? 'has-top' : ''}"><header><h3>${esc(cat.c)}</h3></header><div class="ga-body">
    ${top ? `<div class="ga-top">${w ? gaArt(w, 'gold') : ''}<div>${awIcon(d.award)}<b>${a}</b>${b ? `<span>${b}</span>` : ''}${w ? gaMark(w) : ''}</div></div>` : ''}
    ${rest.length ? `<ul>${rest.map(row).join('')}</ul>` : ''}</div></section>`;
}

/** Las fechas de una gala que aún no ha sido: la criba, las nominaciones y la gala, con lo que falta */
function gaSteps(d) {
  if (d.state === 'fin' || !d.gala || gaLeft(d.gala) < -3) return '';
  const step = (name, date, done, note) => `<li class="${done ? 'done' : ''}"><i>${done ? I.check : ''}</i><div><b>${name}</b>${date ? `<span>${gaDay(date)}</span>` : ''}${note ? `<small>${note}</small>` : ''}</div></li>`;
  const noms = d.state === 'noms', nl = d.noms ? gaLeft(d.noms) : null, gl = gaLeft(d.gala);
  return `<ol class="ga-steps">${d.criba ? step('Primera criba', d.criba, true, d.state === 'criba' ? `Ya publicada: ${d.cats.length} categorías` : '') : ''}
    ${noms || d.noms ? step('Nominaciones', d.noms, noms, noms ? 'Ya publicadas' : nl <= 0 ? 'A la espera de la lista' : gaWait(nl)) : ''}
    ${step('Gala', d.gala, false, gl < 0 ? 'A la espera de los ganadores' : gaWait(gl))}</ol>`;
}

function gaFilms(d, W) {
  const key = `${d.award}:${d.year}`, l = d.count.filter(c => c[1]), many = GA.all[key] ? l : l.slice(0, 15), max = l[0]?.[1] || 1;
  return `<div class="ga-films">${many.map(([i, n, w]) => {
    const f = W[i], cats = d.cats.filter(c => c.n.some(e => e.w && e.f.includes(i))).map(c => c.c.replace(/^Mejor(es)? /, '')).map(s => s.charAt(0).toUpperCase() + s.slice(1));
    return `<div class="ga-film">${gaArt(f, 'small', 'w92')}<div class="ga-film-t"><b>${gaTitle(f)}</b><span>${awNoms(n)}</span></div>
      <div class="ga-dots" role="img" aria-label="${w} de ${n}">${Array.from({ length: n }, (_, k) => `<i class="${k < w ? 'on' : ''}"></i>`).join('')}</div>
      <div class="ga-film-w">${w ? `<b>${esc(awCount(d.award, w === 1 ? 1 : w))}</b> ${esc(cats.join(' · '))}` : d.state === 'fin' ? 'Sin premio' : ''}</div>${gaMark(f)}</div>`;
  }).join('')}</div>${l.length > 15 ? `<div class="ga-more"><button class="btn btn-ghost btn-sm" data-ga-all="${key}">${GA.all[key] ? 'Ver menos' : `Ver los ${l.length} títulos`}</button></div>` : ''}`;
}

function viewGala() {
  const r = S.route, id = r.id || 'oscar', g = galaNow(), d = g?.d, y = d?.year || r.y;
  const head = `<h1 class="page-title">Premios</h1>${movieTabs('awards')}`;
  const tabs = `<div class="ga-tabs">${Object.entries(GALA_NAMES).map(([k, n]) => `<button class="ga-tab ${k === id ? 'on' : ''}" data-ga-award="${k}" aria-pressed="${k === id}">${awIcon(k)}${n}</button>`).join('')}</div>`;
  const films = r.v === 'films' && d?.state !== 'criba', toggle = d?.cats.length && d.state !== 'criba' ? `<div class="cal-seg">${[['', 'Por categorías'], ['films', 'Por películas']].map(([v, t]) => `<button class="${(films ? 'films' : '') === v ? 'on' : ''}" data-ga-view="${v}">${t}</button>`).join('')}</div>` : '';
  if (!d) return `<div class="page ga-page">${head}<div class="ga-bar">${tabs}</div>${g?.error ? `<div class="empty"><h2>${esc(g.error)}</h2><button class="btn btn-ghost" data-ga-retry>Reintentar</button></div>` : `<div class="loading"><div class="spinner"></div></div>`}</div>`;
  const at = d.years.indexOf(y), arrow = (k, icon, text) => `<button class="icon-btn ga-arrow" ${k ? `data-ga-year="${k}"` : 'disabled'} title="${k ? galaYear(k) : text}" aria-label="${text}">${icon}</button>`;
  const W = gaWorks(d), film = +y.slice(0, 4) - 1;
  const sub = [`${d.n}.ª edición`, d.gala && d.state === 'fin' ? gaDate(d.gala) : '', film >= 1934 ? `${id === 'globo' && film > 1955 ? 'cine y televisión' : 'cine'} de ${film}` : ''].filter(Boolean).join(' · ');
  const main = d.cats.map((c, i) => [c, i]).filter(([c]) => c.k === 'main' && c.n.some(e => e.f.length)), rest = d.cats.map((c, i) => [c, i]).filter(x => !main.includes(x) && !main.some(m => m[1] === x[1]));
  const body = !d.cats.length ? `<div class="empty"><p>${d.gala && gaLeft(d.gala) > 0 ? 'Todavía no hay nominaciones. Saldrán aquí en cuanto se anuncien.' : 'No hay datos de esta gala.'}</p></div>`
    : films ? gaFilms(d, W)
    : `${d.state === 'criba' ? '<div class="ga-intro"><h2>Primera criba</h2><span>De aquí saldrán las nominadas. En las demás categorías no hay criba.</span></div>' : ''}${main.map(([c, i]) => gaMain(c, W, i)).join('')}<div class="ga-grid">${rest.map(([c, i]) => gaCard(c, W, d, i)).join('')}</div>`;
  return `<div class="page ga-page">${head}<div class="ga-bar">${tabs}${toggle}</div>
    <div class="ga-head">${arrow(d.years[at - 1], I.left, 'Año anterior')}
      <h2 class="page-title">${GALA_NAMES[id]} <span class="ga-pick">${galaYear(y)}<select data-ga-pick aria-label="Elegir año">${[...d.years].reverse().map(k => `<option value="${k}" ${k === y ? 'selected' : ''}>${galaYear(k)}</option>`).join('')}</select></span></h2>
      ${arrow(d.years[at + 1], I.right, 'Año siguiente')}<p class="ga-sub">${esc(sub)}</p>
      <div class="ga-legend"><span><i class="ga-mark seen">${I.check}</i>Vista</span><span><i class="ga-mark own">${I.play}</i>En tu biblioteca</span><span><i class="ga-mark add">${I.plus}</i>No la tienes</span></div></div>
    ${gaSteps(d)}${body}
    ${d.cats.length ? `<p class="ga-src">Datos de ${d.state === 'criba' ? 'la Academia de Hollywood' : 'Wikipedia'}. Títulos y carátulas, de TMDB.</p>` : ''}</div>`;
}

const goGala = (id, y) => go('awards', { id, ...(y && { y }), ...(S.route.name === 'awards' && S.route.v && { v: S.route.v }) });
document.addEventListener('click', e => {
  const at = s => e.target.closest?.(s);
  const g = at('[data-gala]');
  if (g) { const [id, y] = g.dataset.gala.split(':'); closeAwards(); go('awards', { id, y }); return; }
  if (S.route.name !== 'awards') return;
  let b;
  if ((b = at('[data-ga-award]'))) { if (b.dataset.gaAward !== (S.route.id || 'oscar') || S.route.y) goGala(b.dataset.gaAward, S.route.id === b.dataset.gaAward ? null : S.route.y && galaNow()?.d?.year); }
  else if ((b = at('[data-ga-year]'))) goGala(S.route.id || 'oscar', b.dataset.gaYear);
  else if ((b = at('[data-ga-view]'))) { S.route = { ...S.route, v: b.dataset.gaView || undefined }; if (WEB) replaceRoute(); render(true); }
  else if ((b = at('[data-ga-open]'))) { const k = b.dataset.gaOpen; if (!GA.open.delete(k)) GA.open.add(k); render(true); }
  else if ((b = at('[data-ga-all]'))) { const k = b.dataset.gaAll; GA.all[k] = !GA.all[k]; render(true); }
  else if (at('[data-ga-retry]')) { delete GA.data[galaKey(S.route)]; render(); }
});
document.addEventListener('change', e => { if (e.target.matches?.('[data-ga-pick]')) goGala(S.route.id || 'oscar', e.target.value); });
