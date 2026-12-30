// Premios en la ficha de un título o de una persona: los iconos junto a la nota (o a los datos) y, al pulsarlos, el detalle (src/main/awards.js)
const AW_ICON = {
  oscar: '<circle cx="12" cy="3.6" r="2.1"/><path d="M8.6 6.6h6.8l.5 3.2-2 2.4.5 6.3H9.6l.5-6.3-2-2.4z"/><path d="M8.2 19.1h7.6v1.3H8.2zM7 21h10v2H7z"/>',
  goya: '<path d="M12.300 1.500c3.600 0 6 2.300 6 5.600 0 1.300-.3 2-.1 2.900l1.200 2.100c.2.500 0 .8-.5.900l-.8.200.1 1.700c0 1.300-.8 1.900-2.100 1.800l-1.300-.1.300 2.100 3.600 1.500V22H5.300v-1.800l3.200-1.600.2-3.200C6.500 13.700 5.300 11 5.300 8.100c0-4 2.900-6.600 7-6.600z"/>',
  palma: '<path d="M3.2 21.6C8.5 19.6 14 14 18.6 4.2l1 .5C15.400 15 9.600 20.900 3.700 22.800z"/><path d="M19.600 1.200c1.200 1.500 1.200 3.200-.1 4.600-1.100-1.600-1.100-3.200.1-4.600zM17 5.600C15.600 4 13.800 3.200 11.800 3.300c.9 2.100 2.500 3.300 4.500 3.600zM15.300 9C13.400 7.300 11.200 6.700 8.900 7.100c1.300 2.200 3.200 3.200 5.600 3.200zM13 12.500c-2-1.500-4.200-1.900-6.500-1.200 1.500 2 3.400 2.800 5.700 2.500zM10.200 15.900c-1.900-1.100-3.900-1.300-5.900-.4 1.500 1.700 3.200 2.200 5.200 1.700zM18.600 8.200c2-.7 3.300-.3 4.400 1-1.700.9-3.400.8-5.100-.0zM16.800 11.600c2.200-.6 4-.1 5.400 1.500-2.100.9-4.100.7-6.200-.5zM14.200 15c2.200-.3 3.900.4 5.200 2.200-2.200.6-4.200.2-6.100-1.200zM10.900 18.100c2-.1 3.500.7 4.500 2.400-2.100.3-3.900-.2-5.500-1.600z"/>',
  leon: '<path d="M2 9.200C2 6 4.200 4 6.900 4c1.500 0 2.700.6 3.500 1.600C12.700 3.200 16.500 2 21.500 2.300c-.9 1.200-2 2-3.300 2.500 1 .1 1.900 0 2.800-.2-1 1.500-2.400 2.500-4.100 3 .8.200 1.500.200 2.300.1-.7 1.100-1.600 1.900-2.700 2.400 1.700.6 2.700 1.800 2.900 3.600l.6 6.200h1V22h-3.400l-1-5.600-1.700.6.300 3h1V22h-3.300l-.8-5.300-2.200-.3-.5 3.700h.9V22H6.900l-.4-6.500C4.500 14.800 3.300 13.500 3.200 11.800L2 11.200z"/>',
  oso: '<path d="M7.400 2.300c.8-.9 2.200-.6 2.500.5 1.400-.4 2.900-.3 4.200.1.500-1.100 1.900-1.200 2.500-.2.500.8.200 1.600-.4 2 .6.900.8 1.900.6 3 1.700 1.300 2.700 3.200 3 5.600l.7 1.500-1.900.9-1.100-1.500-.1 3.900 1.300 3.900H14l-.9-4.300h-2.200L10 22H5.300l1.300-3.900-.1-3.900-1.100 1.500-1.900-.9.700-1.500c.300-2.400 1.300-4.300 3-5.600-.2-1.200.1-2.300.7-3.200-.8-.4-1.100-1.400-.5-2.200z"/>',
  globo: '<path d="M12 1.500a6.600 6.600 0 1 0 0 13.200 6.600 6.600 0 0 0 0-13.200zm0 1.400c.8 0 1.700 1.300 2.100 3.300H9.900c.4-2 1.300-3.300 2.100-3.300zM9.200 3.700c-.4.700-.7 1.500-.9 2.500H7.200c.5-1 1.200-1.900 2-2.500zm5.600 0c.8.600 1.500 1.500 2 2.500h-1.100c-.2-1-.5-1.800-.9-2.500zM6.800 7.600h1.300v1.300H6.800zm2.700 0h5v1.300h-5zm6.400 0h1.300v1.300h-1.300zM7.200 10.300h1.100c.2.900.500 1.700.9 2.300-.8-.5-1.500-1.300-2-2.300zm2.700 0h4.200c-.4 1.900-1.300 3-2.100 3s-1.700-1.100-2.100-3zm5.800 0h1.100c-.5 1-1.200 1.800-2 2.300.4-.6.700-1.400.9-2.300z"/><path d="M10.700 15.500h2.600l.5 3.500h-3.600zM7.500 19.700h9V22.500h-9z"/>',
  bafta: '<path fill-rule="evenodd" d="M4.200 3.500C9 1.700 15 1.700 19.800 3.500c.9 8.200-1.500 15.300-7.800 18.700C5.700 18.800 3.300 11.700 4.200 3.500zM6.500 9.200c1.300 1.500 3 1.600 4.300.3-1.200-1.300-2.900-1.400-4.300-.3zm6.700.3c1.300 1.300 3 1.200 4.300-.3-1.400-1.100-3.100-1-4.300.3zM8.500 14.900c1.900 2.600 5.100 2.600 7 0-2.200.9-4.800.9-7 0z"/>',
  emmy: '<circle cx="14.500" cy="4.500" r="3.200" fill="none" stroke="currentColor" stroke-width="1.300"/><circle cx="14.500" cy="4.500" r="1"/><path d="M11.300 8.700 13 7.600l1.200 1-1.700 3.200.7 6.500h-3l-.300-5.200C6.700 13 4 10.700 2.300 5.700c2.200 1.800 4.700 2.700 7.500 2.600z"/><path d="M8.300 19.100h6.600v1.200H8.300zM7 21h9.200v2H7z"/>'
};
const AW_NAME = { oscar: ['Óscar', 'Óscar'], goya: ['Goya', 'Goyas'], palma: ['Palma de Oro', 'Palma de Oro'], leon: ['León de Oro', 'León de Oro'], oso: ['Oso de Oro', 'Oso de Oro'], globo: ['Globo de Oro', 'Globos de Oro'], bafta: ['BAFTA', 'BAFTA'], emmy: ['Emmy', 'Emmy'] };
const AW_FEST = { palma: 'Festival de Cannes', leon: 'Festival de Venecia', oso: 'Festival de Berlín' };
const AW = {};   // «movie:680» → los premios, null mientras se piden o si no se han podido pedir
const awIcon = k => `<svg class="aw-ic" viewBox="0 0 24 24" aria-hidden="true">${AW_ICON[k]}</svg>`;
const awCount = (k, n) => `${n > 1 ? n + ' ' : ''}${AW_NAME[k][n > 1 ? 1 : 0]}`;
const awNoms = n => `${n} ${n === 1 ? 'nominación' : 'nominaciones'}`;
/** Lo que se lee al pasar por encima: «4 Óscar, Palma de Oro» */
const awLabel = x => x.won.length ? awCount(x.k, x.won.length) : AW_FEST[x.k] ? `${AW_NAME[x.k][0]}: en la competición` : `${AW_NAME[x.k][0]}: ${awNoms(x.nom.length)}`;

/** El hueco de la línea de la ficha: se rellena solo cuando llegan */
function awardsSlot(type, id, year) {
  if (!id || !window.api.getAwards) return '';
  const key = `${type}:${id}`;
  if (!(key in AW)) {
    AW[key] = null;
    window.api.getAwards({ type, id, year: year || null }).catch(() => null).then(l => {
      if (!Array.isArray(l)) { delete AW[key]; return; }   // se vuelve a intentar al abrirla otra vez
      AW[key] = l.filter(x => AW_ICON[x.k]);
      for (const s of document.querySelectorAll('[data-aw-slot]')) if (s.dataset.awSlot === key) s.innerHTML = awardsButton(key);
    });
  }
  return `<span class="aw-slot" data-aw-slot="${esc(key)}">${awardsButton(key)}</span>`;
}

function awardsButton(key) {
  const l = AW[key];
  if (!l?.length) return '';
  // los ganados primero, en dorado; los que sólo tienen nominaciones, en gris
  const sorted = [...l.filter(x => x.won.length), ...l.filter(x => !x.won.length)];
  return `<i class="dot"></i><button class="aw-btn" data-aw="${esc(key)}" aria-haspopup="dialog" aria-label="Premios: ${esc(sorted.map(awLabel).join(', '))}">${sorted.map(x => {
    const n = x.won.length || (AW_FEST[x.k] ? 1 : x.nom.length);
    return `<span class="aw-it ${x.won.length ? '' : 'nom'}" title="${esc(awLabel(x))}">${awIcon(x.k)}${n > 1 ? `<b>${n}</b>` : ''}</span>`;
  }).join('')}</button>`;
}

const awLower = s => s.replace(/^Mejor(es)? /, '').replace(/^director$/, 'dirección');
const awJoin = l => l.length > 1 ? `${l.slice(0, -1).join(', ')} y ${l[l.length - 1]}` : l[0] || '';

/** El año de un premio: si tiene página, con enlace a su gala */
const awYear = (k, y) => GALA_NAMES[k] ? `<button class="aw-work" data-gala="${k}:${y}" title="Ver la gala de ${y}">${y}</button>` : esc(y);

function awardsGroup(x) {
  const years = [...new Set(x.won.map(w => w.y).filter(Boolean))], many = years.length > 1;
  const one = years.length === 1 ? years[0] : null;
  const line = w => `<div class="aw-line">${esc(w.c || AW_FEST[x.k] || '')}${many && w.y ? `<span>, </span>${awYear(x.k, w.y)}` : ''}${w.p?.length && !AW_FEST[x.k] ? ` <span>· ${esc(awJoin(w.p))}</span>` : ''}</div>`;
  // en las series, la misma categoría de varios años va en una línea
  const noms = [...new Set(x.nom.map(n => awLower(n.c)))];
  const nomText = AW_FEST[x.k] ? (x.won.length ? '' : `En la competición${x.nom[0]?.y ? `, ${x.nom[0].y}` : ''}`)
    : noms.length ? `${x.won.length ? 'También nominada' : 'Nominada'}: ${awJoin(noms)}` : '';
  return `<div class="aw-group ${x.won.length ? '' : 'nom'}">${awIcon(x.k)}<div>
    <h3>${esc(x.won.length ? awCount(x.k, x.won.length) : AW_FEST[x.k] ? AW_NAME[x.k][0] : `${AW_NAME[x.k][0]} · ${awNoms(x.nom.length)}`)}${one ? `, ${awYear(x.k, one)}` : ''}</h3>
    ${x.won.map(line).join('')}
    ${nomText ? `<p>${esc(nomText)}</p>` : ''}</div></div>`;
}

/** El título por el que se lo dieron: con enlace a su ficha y, si está en la biblioteca, con el nombre que tiene aquí */
function awardsWork(w) {
  if (!w) return '';
  const type = w.m ? 'movie' : 'series', tmdb = w.m || w.s, it = tmdb && ownedOf({ type, tmdb });
  if (!tmdb) return `<span>${esc(w.t)}</span>`;
  return `<button class="aw-work" ${it ? `data-open="${it.id}"` : `data-title-type="${type}" data-title-id="${tmdb}"`}>${esc(it ? T(it) : w.t)}</button>`;
}
/** Lo de una persona: cada premio con su año y su título, y las nominaciones por categorías */
function awardsPersonGroup(x) {
  const what = w => `${esc(w.c || AW_FEST[x.k] || '')}${w.y ? `${w.c || AW_FEST[x.k] ? ', ' : ''}${awYear(x.k, w.y)}` : ''}`;
  const cats = new Map();
  for (const n of x.nom) { const c = n.c || 'En la competición'; if (!cats.has(c)) cats.set(c, []); cats.get(c).push(n); }
  const noms = [...cats].map(([c, l]) => `<div class="aw-noms"><b>${esc(c)}</b>${l.map(n => `<div class="aw-line">${n.w ? `${awardsWork(n.w)}${n.y ? `<span>, ${n.y}</span>` : ''}` : `<span>${n.y || 'Sin fecha'}</span>`}</div>`).join('')}</div>`).join('');
  const n = AW_FEST[x.k] ? '' : awNoms(x.nom.length);
  return `<div class="aw-group ${x.won.length ? '' : 'nom'}">${awIcon(x.k)}<div>
    <h3>${esc(x.won.length ? awCount(x.k, x.won.length) : AW_FEST[x.k] ? AW_NAME[x.k][0] : `${AW_NAME[x.k][0]} · ${n}`)}</h3>
    ${x.won.map(w => `<div class="aw-line">${what(w)}${w.w ? ` <span>·</span> ${awardsWork(w.w)}` : ''}</div>`).join('')}
    ${noms ? x.won.length ? `<details><summary>${esc(n ? (x.nom.length === 1 ? '1 nominación más' : `${x.nom.length} nominaciones más`) : 'En la competición')}</summary>${noms}</details>` : noms : ''}</div></div>`;
}

let awFrom = null;
function closeAwards(focus) {
  const p = document.querySelector('#awPanel');
  if (!p) return false;
  p.remove();
  if (focus && awFrom?.isConnected) awFrom.focus();
  awFrom = null;
  return true;
}
function openAwards(btn) {
  const key = btn.dataset.aw, l = AW[key];
  if (closeAwards() || !l?.length) return;
  const p = document.createElement('div');
  p.id = 'awPanel'; p.className = 'aw-panel'; p.tabIndex = -1;
  p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Premios');
  p.innerHTML = `<div class="aw-head"><h2>Premios</h2><button class="aw-close" aria-label="Cerrar">${I.close}</button></div>
    <div class="aw-body">${[...l.filter(x => x.won.length), ...l.filter(x => !x.won.length)].map(key.startsWith('person:') ? awardsPersonGroup : awardsGroup).join('')}</div>`;
  document.body.append(p);
  awFrom = btn;
  p.focus({ preventScroll: true });
}
// en captura: con el panel abierto, pulsar fuera sólo lo cierra si no era en algo que hace otra cosa
document.addEventListener('click', e => {
  const b = e.target.closest?.('[data-aw]');
  if (b) { e.stopPropagation(); openAwards(b); return; }
  if (e.target.closest?.('.aw-close')) { closeAwards(true); return; }
  if (!e.target.closest?.('#awPanel')) closeAwards();
  else if (e.target.closest('.aw-work')) setTimeout(closeAwards);   // lleva a otra ficha
}, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && closeAwards(true)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
