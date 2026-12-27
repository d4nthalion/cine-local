// Página pública de una lista (enlace /l/<código>): la ve cualquiera que tenga el enlace, sin sesión y sin scripts.
// Sólo lleva lo de la lista: títulos, carátulas y notas. Nada de la biblioteca (ni qué hay, ni archivos, ni ids) ni el
// nombre de usuario del NAS: de quién es se dice sólo si se ha puesto un nombre en su perfil.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const LOGO = '<svg viewBox="0 0 32 32" aria-hidden="true"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8b5cf6"/><stop offset="1" stop-color="#ec4899"/></linearGradient></defs><rect x="2" y="2" width="28" height="28" rx="8" fill="url(#g)"/><path d="M12.5 9.5v13l10-6.5z" fill="#fff"/></svg>';
const isImg = u => /^https:\/\/image\.tmdb\.org\//.test(u || '') || /^\/api\/collection-image\/[a-f0-9]{24}\.(jpg|png|webp)$/.test(u || '');
const count = n => `${n} ${n === 1 ? 'título' : 'títulos'}`;

const CSS = `
:root{--bg:#08080c;--bg-3:#1a1a24;--line:rgba(255,255,255,.1);--text:#f4f4f7;--text-2:#b4b4c2;--text-3:#8a8a9c;--grad:linear-gradient(135deg,#8b5cf6,#ec4899)}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;background:var(--bg);color:var(--text);font:15px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.bg{position:absolute;inset:0 0 auto;height:460px;background-size:cover;background-position:center 25%;opacity:.35;-webkit-mask-image:linear-gradient(#000,transparent);mask-image:linear-gradient(#000,transparent)}
main{position:relative;max-width:1180px;margin:0 auto;padding:24px 20px 56px}
.brand{display:flex;align-items:center;gap:9px;font-size:19px;font-weight:700}
.brand svg{width:28px;height:28px}
.brand b{background:var(--grad);-webkit-background-clip:text;background-clip:text;color:transparent}
h1{margin:56px 0 6px;font-size:clamp(28px,5vw,42px);line-height:1.15;overflow-wrap:anywhere}
.info{margin:0;color:var(--text-3)}
.desc{max-width:760px;margin:14px 0 0;color:var(--text-2);white-space:pre-line;overflow-wrap:anywhere}
ol{list-style:none;margin:32px 0 0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:26px 18px}
ol.noted{grid-template-columns:repeat(auto-fill,minmax(min(100%,340px),1fr));gap:26px 28px}
.noted li{display:grid;grid-template-columns:112px minmax(0,1fr);gap:16px;align-items:start}
.art{position:relative;aspect-ratio:2/3;border-radius:10px;overflow:hidden;background:var(--bg-3)}
.art img{width:100%;height:100%;object-fit:cover;display:block}
.none{display:grid;place-items:center;height:100%;padding:10px;text-align:center;color:var(--text-3);font-size:13px}
.n{position:absolute;left:0;bottom:0;min-width:34px;padding:3px 9px;border-top-right-radius:10px;background:rgba(8,8,12,.86);font-weight:800;font-size:17px;text-align:center}
h2{margin:9px 0 0;font-size:14.5px;line-height:1.3;overflow-wrap:anywhere}
.noted h2{margin-top:2px;font-size:16px}
h2 a{color:inherit;text-decoration:none}
h2 a:hover,h2 a:focus-visible{text-decoration:underline;text-underline-offset:3px}
.y{color:var(--text-3);font-size:13px}
.note{margin:8px 0 0;color:var(--text-2);font-size:14px;white-space:pre-line;overflow-wrap:anywhere}
footer{margin-top:52px;padding-top:16px;border-top:1px solid var(--line);color:var(--text-3);font-size:12.5px}`;

function shell(title, head, body) {
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><meta name="robots" content="noindex, nofollow"><link rel="icon" href="/web/icon.svg">${head}<style>${CSS}</style></head>
<body>${body}</body></html>`;
}
const brand = `<div class="brand">${LOGO}<span>Cine<b>Local</b></span></div>`;

/** La página de una lista ({ name, description, ranked, poster, backdrop, items }); by: el nombre de su dueño, si lo tiene; base: https://servidor */
function listPage(l, { by = '', base = '' } = {}) {
  const noted = l.items.some(e => e.note);
  const first = k => l.items.find(e => isImg(e[k]))?.[k];
  const bg = isImg(l.backdrop) ? l.backdrop : first('backdrop');
  // la imagen de la vista previa (WhatsApp, Telegram…): tiene que ser una dirección completa
  const cover = [l.poster, l.backdrop, first('poster')].find(isImg);
  const info = [l.ranked ? `Top ${l.items.length}` : count(l.items.length), by ? `lista de ${by}` : ''].filter(Boolean).join(' · ');
  const item = (e, i) => {
    const link = e.tmdb ? `https://www.themoviedb.org/${e.type === 'series' ? 'tv' : 'movie'}/${+e.tmdb}` : null;
    const name = link ? `<a href="${link}" target="_blank" rel="noopener noreferrer">${esc(e.title)}</a>` : esc(e.title);
    return `<li><div class="art">${isImg(e.poster) ? `<img loading="lazy" src="${esc(e.poster)}" alt="">` : `<div class="none">${esc(e.title)}</div>`}${l.ranked ? `<span class="n">${i + 1}</span>` : ''}</div>
<div><h2>${name}</h2><div class="y">${[e.year, e.type === 'series' ? 'Serie' : ''].filter(Boolean).map(esc).join(' · ')}</div>${e.note ? `<p class="note">${esc(e.note)}</p>` : ''}</div></li>`;
  };
  const about = (l.description || info).replace(/\s+/g, ' ').slice(0, 200);
  const head = `<meta property="og:type" content="website"><meta property="og:site_name" content="CineLocal"><meta property="og:title" content="${esc(l.name)}"><meta property="og:description" content="${esc(about)}">${cover && (base || cover.startsWith('https:')) ? `<meta property="og:image" content="${esc(cover.startsWith('/') ? base + cover : cover)}">` : ''}`;
  return shell(`${l.name} · CineLocal`, head, `${bg ? `<div class="bg" style="background-image:url('${esc(bg)}')"></div>` : ''}<main>${brand}
<h1>${esc(l.name)}</h1><p class="info">${esc(info)}</p>${l.description ? `<p class="desc">${esc(l.description)}</p>` : ''}
${l.items.length ? `<ol class="${noted ? 'noted' : ''}">${l.items.map(item).join('\n')}</ol>` : '<p class="desc">Todavía no tiene títulos.</p>'}
<footer>Carátulas y datos de TMDB. CineLocal usa la API de TMDB, pero no está avalado ni certificado por TMDB.</footer></main>`);
}

const missingPage = () => shell('Lista no disponible · CineLocal', '', `<main>${brand}<h1>Esta lista ya no está</h1><p class="desc">El enlace no es correcto o quien la compartió lo ha quitado.</p></main>`);

module.exports = { listPage, missingPage };
