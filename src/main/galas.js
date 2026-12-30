// Las galas de premios (Óscar, Goya, Globos de Oro y BAFTA) año a año: categorías, nominados y ganadores, de Wikipedia
// en inglés, que es donde están completas y al día. Los títulos y personas se reconocen por su artículo (Wikidata dice
// cuál es en TMDB), no por el nombre; la carátula y el título en español, de TMDB. Se guardan en galas.json.
const WIKI = 'https://en.wikipedia.org/w/api.php', SPARQL = 'https://query.wikidata.org/sparql';
const UA = 'media-library/1.0';
const HOUR = 36e5, DAY = 24 * HOUR;
const CRIBAS = require('./cribas.json');   // la primera criba de los Óscar, de la nota de la Academia: Wikipedia no la trae

const ord = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
// de qué año es cada edición; las que no siguen la cuenta, en «odd» (año → edición)
const AWARDS = {
  oscar: { first: 1929, off: 1928, title: n => `${ord(n)} Academy Awards`, odd: { 1929: 1, 1930: 2, '1930-2': 3, 1931: 4, 1932: 5, 1933: 0 } },
  goya: { first: 1987, off: 1986, title: n => `${ord(n)} Goya Awards`, odd: {} },
  globo: { first: 1944, off: 1943, title: n => `${ord(n)} Golden Globe Awards`, odd: {} },
  bafta: { first: 1949, off: 1947, title: n => `${ord(n)} British Academy Film Awards`, odd: { 1949: 1, '1949-2': 2 } }
};
/** La edición de un año («1930-2»: la segunda de 1930); 0 si ese año no hubo */
function editionOf(award, year) {
  const a = AWARDS[award], y = String(year);
  if (!a) return 0;
  if (y in a.odd) return a.odd[y];
  return /^\d{4}$/.test(y) && +y >= a.first ? +y - a.off : 0;
}
/** El último año del que puede haber algo: la temporada empieza en septiembre del año anterior */
const lastYear = (now = new Date()) => now.getFullYear() + (now.getMonth() >= 8 ? 1 : 0);
/** Los años de un premio, del primero al último */
function yearsOf(award, now) {
  const l = [];
  for (let y = AWARDS[award].first; y <= lastYear(now); y++) for (const k of [String(y), y + '-2']) if ((k === String(y) || k in AWARDS[award].odd) && editionOf(award, k)) l.push(k);
  return l;
}

// ---------- el texto de Wikipedia ----------
function tidy(w) {
  w = w.replace(/<!--[\s\S]*?-->/g, '').replace(/<ref[^>]*\/>/g, '').replace(/<ref[\s\S]*?<\/ref>/g, '').replace(/\[\[(?:File|Image):(?:[^\[\]]|\[\[[^\]]*\]\])*\]\]/gi, '')
    .replace(/<small>|<\/small>|<\/?(span|nowiki|abbr|center|big|i|b|div|sup|sub)[^>]*>/gi, '').replace(/&nbsp;|\u00a0/g, ' ').replace(/&ndash;|&mdash;/g, '–').replace(/&amp;/g, '&');
  w = w.replace(/\{\{\s*(?:double[- ]?dagger|ddagger|‡)\s*\}\}/gi, '‡').replace(/\{\{\s*(?:ndash|spaced ndash|snd|dash|en dash|em dash|mdash|spnd|–)\s*\}\}/gi, ' – ');
  // plantillas, de dentro afuera: las que sólo dan formato se quedan en su texto
  for (let i = 0; i < 6; i++) {
    const n = w.replace(/\{\{([^{}]*)\}\}/g, (all, s) => {
      const p = s.split('|').map(x => x.trim()), name = p[0].toLowerCase(), arg = p.slice(1).filter(x => !/^\w+\s*=/.test(x));
      if (/^award ?category$/.test(name)) return `\u0001${s.slice(s.indexOf('|', s.indexOf('|') + 1) + 1)}\u0002`;
      if (/^(ill|interlanguage link)/.test(name)) return (p.find(x => /^lt\s*=/.test(x)) || '').replace(/^lt\s*=\s*/, '') || (arg[0] || '');
      if (/^(nowrap|nobr|no wrap|small|smaller|sortname|sort|lang|abbr|not a typo|visible anchor)$/.test(name)) return name === 'sortname' ? arg.slice(0, 2).join(' ') : name === 'lang' || name === 'sort' ? arg[1] || '' : /^posth/i.test(arg[0] || '') ? '' : arg[0] || '';
      if (/^(flag|flagcountry|flagu|flagdeco)$/.test(name)) return arg[0] || '';
      if (/^(start date|film date)/.test(name)) return arg.slice(0, 3).join('-');
      return '';
    });
    if (n === w) break;
    w = n;
  }
  return w.replace(/\[\[List of posthumous[^\]]*\]\]/gi, '').replace(/\[\[[^\]|]*\|\s*(posth\.?|posthumous(ly)?)?\s*\]\]/gi, '').replace(/\(\s*(posth\.?|posthumous(ly)?)?\s*\)/gi, '');
}

const LINK = /\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g;
const plain = s => s.replace(LINK, (_a, a, t) => t || a).replace(/'''?/g, '');

/** «''[[Hamnet (film)|Hamnet]]'' – [[A]] y B» → [{ t: 'Hamnet', a: 'Hamnet (film)', i: true }, { t: ' – ' }, …] */
function tokens(s) {
  const out = [];
  let italic = false;
  const push = (t, a) => { if (t) { const p = out[out.length - 1]; if (!a && p && !p.a && !!p.i === italic) p.t += t; else out.push({ t, ...(a && { a }), ...(italic && { i: true }) }); } };
  for (const part of s.replace(/'''(?!')/g, '').split(/(''|\[\[[^\]]*\]\])/)) {
    if (part === "''") { italic = !italic; continue; }
    const m = /^\[\[([^\]|]+)(?:\|([^\]]*))?\]\]$/.exec(part);
    if (m) push((m[2] || m[1].replace(/ \([^)]*\)$/, '')).replace(/''/g, ''), m[1].split('#')[0].replace(/_/g, ' ').trim()); else push(part);
  }
  return out;
}

const AWARD_LINK = /(Academy Award|Goya Award|Golden Globe Award|BAFTA|New Star of the Year|British Academy)/i;
/** El nombre en inglés de una categoría: el texto o, si es corto («Drama», «Actor»), el de su artículo */
function headName(s) {
  const m = /\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/.exec(s), t = plain(s).trim();
  if (!m || /^(best|outstanding|new star|promoting)/i.test(t)) return t;
  return m[1].replace(/^.*?Awards? for /, '').replace(/ \(.*\)$/, '').trim() || t;
}

/** Las categorías de una gala: [{ en: 'Best Picture', n: [{ win, k: [trozos] }] }] */
function parseGala(raw, { old = false } = {}) {
  const w = tidy(raw), cats = [];
  let cur = null, heads = [], span = [], inHead = false;
  const open = en => { cur = { en: en.replace(/\s+/g, ' ').replace(/\s*–\s*/g, ' – ').trim(), n: [] }; cats.push(cur); };
  const entry = line => {
    const m = /^\s*[*:]*\s*(.*?)\s*$/.exec(line), s = m[1];
    if (!cur || !plain(s).replace(/[‡\s–—-]/g, '')) return;
    cur.n.push({ win: /^\s*'''/.test(s) || s.includes('‡'), k: tokens(s.replace(/‡/g, '').trim()) });
  };
  for (let line of w.split('\n')) {
    const cat = line.indexOf('\u0001');
    if (cat >= 0) {
      heads = []; open(headName(line.slice(cat + 1).split('\u0002')[0]));
      line = line.slice(line.lastIndexOf('\u0002') + 1);
      if (/^\s*('''|\*)/.test(line)) entry(line);
      continue;
    }
    const h = /^\s*(={2,5})\s*(.*?)\s*\1\s*$/.exec(line);
    if (h) {
      cur = null; heads = [];
      // las galas más antiguas de los BAFTA no van en tablas: cada categoría es un apartado
      if (h[1].length >= 3 && /^(best|most promising|united nations|special|outstanding|short|documentary|specialised|animated|british|foreign)\b/i.test(plain(h[2])) && !/multiple/i.test(h[2])) open(headName(h[2]));
      continue;
    }
    if (/^\s*(\|-|\|\}|\{\|)/.test(line)) { if (/^\s*\|-/.test(line)) { cur = null; inHead = false; } else { cur = null; heads = []; } continue; }
    if (/^\s*!/.test(line)) {
      if (!inHead) { heads = []; inHead = true; }
      for (const c of line.replace(/^\s*!/, '').split('!!')) {
        const t = c.replace(/^[^|\[]*=[^|\[]*\|/, ''), l = /\[\[([^\]|]+)/.exec(t);
        if (l && AWARD_LINK.test(l[1])) heads.push(headName(t)); else if (/^\s*(?:'''?)?Best /.test(plain(t)) && !/colspan/i.test(c)) heads.push(plain(t).trim());
      }
      cur = null;
      continue;
    }
    if (/^\s*\|/.test(line)) {
      cur = null;
      if (heads.length) open(heads.shift());
      const rest = line.replace(/^\s*\|/, '').replace(/^[^|\[]*=[^|\[]*\|/, '');
      if (cur && /^\s*('''|\*|''|\[\[)/.test(rest)) entry(rest);
      continue;
    }
    if (cur && /^\s*('''|\*)/.test(line)) entry(line);
  }
  const l = cats.filter(c => c.n.length && !/multiple|honorary|demille|burnett|fellowship|achievement award|goldwyn|^special (award|achievement)/i.test(c.en));
  // de las más antiguas sólo se publicaban los ganadores, sin marcarlos
  if (old && !l.some(c => c.n.some(x => x.win))) for (const c of l) for (const x of c.n) x.win = true;
  else if (old) for (const c of l) if (c.n.length === 1) c.n[0].win = true;
  return l;
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
/** «March 14, 2027», «6 February 2027» o «2027-03-14» → '2027-03-14' */
function dateOf(s) {
  const iso = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s || ''), a = /([A-Z][a-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/.exec(s || ''), b = /(\d{1,2})(?:st|nd|rd|th)?\s+([A-Z][a-z]+),?\s+(\d{4})/.exec(s || '');
  const [y, m, d] = iso ? iso.slice(1) : a ? [a[3], MONTHS.indexOf(a[1].toLowerCase()) + 1, a[2]] : b ? [b[3], MONTHS.indexOf(b[2].toLowerCase()) + 1, b[1]] : [];
  return +m > 0 && +d > 0 ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null;
}
/** La fecha de la gala y la de las nominaciones, si las dice */
function datesOf(raw) {
  const w = tidy(raw), box = /\n\s*\|\s*date\s*=\s*([^\n]*)/.exec(raw);
  const row = /\n\|\s*([^\n|]*\d{4})\s*(?:\n\||\|\|)\s*(?:Nominations? (?:announced|announcement)|Announcement of (?:the )?nomin[^\n]*)/i.exec(w);
  return { gala: dateOf(box ? tidy(box[1]) : ''), noms: dateOf(row?.[1]) };
}

// ---------- las categorías, en español ----------
const CATS = [
  [/promoting international/, 'Película que fomenta el entendimiento internacional'], [/united nations/, 'Premio de las Naciones Unidas'],
  [/(world film favorite)/, 'Estrella favorita del público', 'who'], [/rising star/, 'Estrella emergente', 'who'], [/new foreign star.*actress/, 'Nueva estrella extranjera, actriz', 'who'], [/new foreign star/, 'Nueva estrella extranjera, actor', 'who'],
  [/new star.*actress|most promising newcomer.*female/, 'Actriz revelación', 'who'], [/new star.*actor/, 'Actor revelación', 'who'], [/newcomer|new star/, 'Intérprete revelación', 'who'], [/juvenile/, 'Mejor interpretación juvenil', 'who'],
  [/contribution to cinema/, 'Contribución al cine británico'], [/grierson/, 'Premio John Grierson'],
  [/podcast/, 'Mejor pódcast'], [/box office achievement/, 'Logro cinematográfico y en taquilla'], [/television achievement/, 'Logro en televisión'], [/stand.?up/, 'Mejor monólogo de humor en televisión', 'who'],
  [/new actress/, 'Mejor actriz revelación', 'who'], [/new actor/, 'Mejor actor revelación', 'who'], [/new director/, 'Mejor dirección novel', 'who'], [/debut by/, 'Mejor debut británico'],
  [/supporting (female actor|actress).*(television|series)/, 'Mejor actriz de reparto en televisión', 'who'], [/supporting (male actor|actor).*(television|series)/, 'Mejor actor de reparto en televisión', 'who'],
  [/(actress|female actor).*supporting|supporting (actress|female)/, 'Mejor actriz de reparto', 'who'], [/actor.*supporting|supporting (actor|male)/, 'Mejor actor de reparto', 'who'], [/supporting artist/, 'Mejor intérprete de reparto', 'who'],
  [/british actress/, 'Mejor actriz británica', 'who'], [/british actor/, 'Mejor actor británico', 'who'], [/foreign actress/, 'Mejor actriz extranjera', 'who'], [/foreign actor/, 'Mejor actor extranjero', 'who'],
  [/(actress|female actor).*(limited|miniseries|anthology|made for)/, 'Mejor actriz de miniserie o telefilme', 'who'], [/actor.*(limited|miniseries|anthology|made for)/, 'Mejor actor de miniserie o telefilme', 'who'],
  [/(actress|female actor).*(television|tv|series)/, 'Mejor actriz de serie', 'who'], [/actor.*(television|tv|series)/, 'Mejor actor de serie', 'who'], [/actress|female actor/, 'Mejor actriz', 'who'], [/actor/, 'Mejor actor', 'who'],
  [/tv star/, 'Mejor estrella de televisión', 'who'],
  [/assistant director/, 'Mejor ayudante de dirección', 'who'], [/dance direction/, 'Mejor coreografía'], [/production supervision/, 'Mejor dirección de producción'],
  [/art direction|production design/, 'Mejor dirección artística'], [/direct(or|ing|ion)/, 'Mejor dirección', 'who'], [/casting/, 'Mejor reparto (casting)'],
  [/title writing/, 'Mejores intertítulos'], [/adaptation and original song|song score|adaptation score|scoring of music|scoring: /, 'Mejor banda sonora adaptada o de canciones'],
  [/adapted screenplay|screenplay.{0,4}adapted|based on material from another|based on material previously|adapted from other/, 'Mejor guion adaptado'], [/writing \(adaptation|^best adaptation/, 'Mejor guion adaptado'], [/original (motion picture )?story|motion picture story/, 'Mejor argumento'],
  [/original screenplay|screenplay.{0,4}original|story and screenplay|written directly/, 'Mejor guion original'], [/british screenplay/, 'Mejor guion británico'], [/screenplay|writing/, 'Mejor guion'],
  [/song/, 'Mejor canción original', 'song'], [/musical picture|musical or comedy score/, 'Mejor banda sonora de musical o comedia'], [/score|music\b(?!al)|soundtrack|scoring/, 'Mejor banda sonora'],
  [/cinematography/, 'Mejor fotografía'], [/editing(?!.*sound)/, null], [/sound (effects )?editing/, 'Mejor edición de sonido'], [/sound mixing/, 'Mejores mezclas de sonido'], [/sound effects/, 'Mejores efectos de sonido'], [/sound/, 'Mejor sonido'], [/editing/, 'Mejor montaje'],
  [/costume/, 'Mejor vestuario'], [/make.?up/, 'Mejor maquillaje y peluquería'], [/visual effects/, 'Mejores efectos visuales'], [/engineering effects|special effects/, 'Mejores efectos especiales'],
  [/documentary.*short|short.*documentary|short factual/, 'Mejor corto documental'], [/animated short|short.*(animat|cartoon)|british short animation/, 'Mejor corto de animación'], [/fictional short|short.*live action|live action short|short.*dramatic/, 'Mejor corto de ficción'],
  [/short.*one.reel/, 'Mejor corto de una bobina'], [/short.*two.reel/, 'Mejor corto de dos bobinas'], [/short.*comedy/, 'Mejor corto cómico'], [/short.*novelty/, 'Mejor corto de curiosidades'], [/short.*color/, 'Mejor corto en color'], [/british short/, 'Mejor corto británico'], [/short/, 'Mejor corto'],
  [/documentary|factual/, 'Mejor documental'], [/specialised/, 'Mejor película especializada'], [/children/, 'Mejor película infantil y familiar'],
  [/animated/, 'Mejor película de animación'], [/ibero|spanish language foreign/, 'Mejor película iberoamericana', 'intl'], [/european film/, 'Mejor película europea', 'intl'],
  [/international feature/, 'Mejor película internacional', 'intl'], [/foreign.*(non-english|foreign)|foreign language|non-english|not in the english/, 'Mejor película de habla no inglesa', 'intl'], [/foreign film.*english/, 'Mejor película extranjera en inglés'], [/^best foreign film/, 'Mejor película extranjera', 'intl'],
  [/limited (series|or anthology)|miniseries|made for television/, 'Mejor miniserie o telefilme'], [/television|\btv\b|series/, 'Mejor serie'], [/british (film|picture)/, 'Mejor película británica'],
  [/unique and artistic/, 'Mejor película artística'], [/use of color/, 'Mejor uso del color'], [/outdoor drama/, 'Mejor drama al aire libre'], [/fictional film/, 'Mejor película de ficción'],
  [/picture|film|production|motion/, 'Mejor película', 'main']
];
/** { c: 'Mejor película · drama', kind: 'main'|'who'|'song'|'intl'|'' } */
function catOf(en) {
  const s = en.toLowerCase().replace(/colour/g, 'color').replace(/\s+/g, ' ');
  let c = null, kind = '';
  for (const [re, es, k] of CATS) if (es && re.test(s)) { c = es; kind = k || ''; break; }
  if (!c) return { c: en, kind: '' };
  const add = [];
  if (/black.and.white/.test(s)) add.push('blanco y negro'); else if (/\bcolor\b/.test(s) && !/uso del color|en color/.test(c)) add.push('color');
  if (!/guion|banda sonora|corto|al aire libre|argumento|monólogo/.test(c)) {
    if (/musical or comedy|comedy or musical/.test(s)) add.push('comedia o musical'); else if (/drama(tic)?\b/.test(s)) add.push('drama'); else if (/comedy/.test(s)) add.push('comedia'); else if (/musical/.test(s)) add.push('musical');
  }
  if (/dirección artística|fotografía|vestuario/.test(c) && /british/.test(s)) add.unshift('cine británico');
  return { c: [c, ...add].join(' · '), kind };
}

// ---------- países, en español ----------
let LANDS = null;
const OLD_LANDS = { 'soviet union': 'Unión Soviética', ussr: 'Unión Soviética', 'west germany': 'Alemania Occidental', 'east germany': 'Alemania Oriental', yugoslavia: 'Yugoslavia', czechoslovakia: 'Checoslovaquia', 'federal republic of germany': 'Alemania Occidental', 'fr germany': 'Alemania Occidental', 'serbia and montenegro': 'Serbia y Montenegro', uk: 'Reino Unido', usa: 'Estados Unidos', 'united states of america': 'Estados Unidos', 'the netherlands': 'Países Bajos', holland: 'Países Bajos', 'czech republic': 'Chequia', palestine: 'Palestina', 'hong kong': 'Hong Kong', 'ivory coast': 'Costa de Marfil', 'bosnia and herzegovina': 'Bosnia y Herzegovina', 'people\'s republic of china': 'China', turkey: 'Turquía', macedonia: 'Macedonia del Norte', burma: 'Birmania' };
function landOf(name) {
  if (!LANDS) {
    LANDS = new Map(Object.entries(OLD_LANDS));
    const en = new Intl.DisplayNames(['en'], { type: 'region' }), es = new Intl.DisplayNames(['es'], { type: 'region' });
    for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) { const c = String.fromCharCode(a, b), n = en.of(c); if (n && n !== c && !LANDS.has(n.toLowerCase())) LANDS.set(n.toLowerCase(), es.of(c)); }
  }
  return LANDS.get(String(name).trim().toLowerCase()) || null;
}

// ---------- lo que se enseña de cada candidato ----------
/** Los trozos de quién: «, producers», «Music by», «based on…» fuera y «and» en español */
function whoOf(parts) {
  const out = [];
  for (const p of parts) {
    let t = p.t;
    if (!p.a) {
      const cut = t.search(/[;,(]?\s*(?:\b(?:based (?:up)?on|adapted from|from the (?:novel|play|book)|inspired by|from an? |suggested by)\b|\bfrom (?=[A-Z"“]|$))|\s+(?:as|for)\s+(?!well)|\s+in\s+(?=[A-Z][a-z]+(?:,| and|\s*[–-]|$))/i);
      if (cut >= 0) { t = t.slice(0, cut); p.end = true; }
      t = t.replace(/\b(?:Music(?: and lyrics?)?|Lyrics?|Words|Story|Screenplay|Written|Directed|Produced|Score|Adaptation|Adapted|Orchestrations?|Song score|Original song score|Adaptation score|Teleplay|Screenstory|Dialogue)(?:(?:,| and| &) (?:music|lyrics?|screenplay|story|adaptation|directed|adapted|produced|dialogue))* by:?\s*/gi, '')
        .replace(/\b(?:(?:Production|Costume|Set|Art|Interior|Sound)[\w ]{0,20}(?:Design(?:er)?|Decorat(?:ion|or)s?|Direct(?:ion|or)s?)|(?:Art|Set) ?[\w ]{0,12}Decorations?|Interior Decorations?|Music|Lyrics?|Story|Screenplay|Adaptation|Special (?:visual |audible )?effects)\s*:\s*/gi, '')
        .replace(/,?\s*\b(?:executive |co-)?(?:producers?|directors?)\b\.?/gi, '').replace(/in collaboration with/gi, 'con la colaboración de')
        .replace(/,? (?:and|&) /g, ' y ').replace(/^(?:and|&) /, 'y ').replace(/;\s*/g, ', ').replace(/\s+/g, ' ');
    }
    else t = t.replace(/ (?:and|&) /g, ' y ');
    if (t) out.push({ t, ...(p.a && { a: p.a }) });
    if (p.end) break;
  }
  if (out.length) { out[0].t = out[0].t.replace(/^[\s,–—:-]+/, '').replace(/^by\s+/i, ''); const z = out[out.length - 1]; z.t = z.t.replace(/[\s,–—:(;-]+$/, ''); }
  const all = out.filter(x => x.t);
  if (all.length && /^\([^()]*$/.test(all[0].t) && /\)$/.test(all[all.length - 1].t)) { all[0].t = all[0].t.slice(1); all[all.length - 1].t = all[all.length - 1].t.slice(0, -1); }
  else if (all.length === 1) all[0].t = all[0].t.replace(/^\(([^()]*)\)$/, '$1');
  return all.filter(x => x.t);
}

/** Un candidato: { win, f: [{ t, a }], who: [{ t, a }], song, land }. isWork(artículo): si es una película o serie */
function nominee(e, kind, isWork) {
  const k = e.k, x = { win: e.win, f: [], who: [] };
  let at = k.map((p, i) => p.a && isWork(p.a) ? i : -1).filter(i => i >= 0);
  // sin artículo (o sin reconocer): lo que va en cursiva
  const slanted = k.map((p, i) => p.i && p.t.trim().length > 1 && !(p.a && isWork(p.a) === false && at.length) ? i : -1).filter(i => i >= 0);
  if (kind !== 'who') { const first = [...at, ...slanted].sort((a, b) => a - b)[0]; at = first === undefined ? [] : [first]; }
  else at = [...new Set([...at.filter(i => k[i].i || !slanted.length), ...slanted.filter(i => !k[i].a || isWork(k[i].a) !== null || !at.length)])].sort((a, b) => a - b);
  if (!at.length) { x.who = whoOf(k.map(p => ({ ...p }))); }
  else {
    const i = at[0], before = k.slice(0, i), text = before.map(p => p.t).join('');
    // de «A – ''B'' as C» sólo cuentan las que van seguidas: las de después son del personaje o del libro
    x.f = [at[0]];
    for (const j of at.slice(1)) if (/^[\s,/&]*(?:and|&)?[\s,/&]*$/.test(k.slice(x.f[x.f.length - 1] + 1, j).map(p => p.t).join(''))) x.f.push(j);
    const last = x.f[x.f.length - 1];
    x.f = x.f.map(j => ({ t: k[j].t.trim().replace(/^["“]([^"“”]*)["”]$/, '$1'), ...(k[j].a && { a: k[j].a }) }));
    const song = kind === 'song' && /["“]([^"”]+)["”]/.exec(k.map(p => p.t).join(''));
    const rest = k.slice(last + 1).map(p => ({ ...p }));
    if (song) {
      x.song = song[1].trim();
      const by = /(?:[–—-]|by)\s*$|["”]\s*$/.test(text) && !/\bfrom\b/.test(text) ? before.map(p => ({ ...p })) : [];
      x.who = whoOf(rest.length > 0 && rest.some(p => /[a-z]/i.test(p.t)) ? rest : by.map(p => ({ ...p, t: p.a ? p.t : p.t.replace(/["“][^"”]*["”]/, '') })));
      if (x.who.length && x.who.map(p => p.t).join('').includes(x.song)) x.who = [];
    } else if (/[\p{L}\d]/u.test(text)) {
      const q = before.map(p => ({ ...p }));
      q[q.length - 1].t = q[q.length - 1].t.replace(/\s*(?:[–—-]|\b(?:in|for|from)|:)\s*(?:the )?$/, '');
      x.who = whoOf(q);
    } else {
      if (kind === 'intl') {
        const s = rest.map(p => p.t).join(''), paren = /\(([^)]*)\)/.exec(s), dash = s.split(/\s[–—-]\s/)[1] || '';
        const l = (paren?.[1] || dash).split(/\s*(?:[,/;·]|\band\b)\s*/).map(landOf).filter(Boolean);
        if (l.length) x.land = [...new Set(l)].join(', ');
      }
      let cut = rest.findIndex(p => !p.a && /\s?[–—-]\s|^\s*[–—:]/.test(p.t));
      if (cut >= 0) { rest[cut].t = rest[cut].t.replace(/^[\s\S]*?(?:\s[–—-]\s|[–—:]\s*)/, ''); x.who = whoOf(rest.slice(cut)); }
      else if (kind !== 'intl' && kind !== 'main') x.who = whoOf(rest);
      if (x.land && x.who.every(p => p.t.split(/[,/]/).every(t => landOf(t)))) x.who = [];
    }
  }
  return x;
}

const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, 'and').replace(/[^\p{L}\d]+/gu, ' ').trim();
const chunk = (l, n) => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, i * n + n));
const today = (t = Date.now()) => new Date(t).toLocaleDateString('sv-SE');
const daysTo = (d, now = Date.now()) => d ? Math.round((Date.parse(d) - Date.parse(today(now))) / DAY) : null;

class Galas {
  /** st: el almacén de galas.json; fetch: el de Electron en la app; api: () => cliente de TMDB */
  constructor(st, { fetch = globalThis.fetch, api = null, pause = 1500, cribas = CRIBAS } = {}) {
    this.store = st; this.fetch = fetch; this.api = api; this.pause = pause; this.cribas = cribas;
    this.busy = new Map(); this.failed = new Map(); this.turn = Promise.resolve();
  }

  async post(url, form, tries = 2) {
    const r = await this.fetch(url, { method: 'POST', body: new URLSearchParams(form).toString(), signal: AbortSignal.timeout(20000),
      headers: { 'user-agent': UA, 'content-type': 'application/x-www-form-urlencoded', accept: 'application/sparql-results+json, application/json' } });
    if ((r.status === 429 || r.status >= 500) && tries > 0) {
      await new Promise(ok => setTimeout(ok, Math.min(30, +r.headers?.get?.('retry-after') || 0) * 1000 || this.pause));
      return this.post(url, form, tries - 1);
    }
    if (!r.ok) throw new Error(`${new URL(url).hostname}: ${r.status}`);
    return r.json();
  }
  wiki(q) { return this.post(WIKI, { action: 'query', format: 'json', formatversion: '2', redirects: '1', ...q }); }

  /** El texto de un artículo; null si no existe */
  async page(title) {
    const p = (await this.wiki({ prop: 'revisions', rvprop: 'content', rvslots: 'main', titles: title })).query?.pages?.[0];
    return p?.revisions?.[0]?.slots?.main?.content ?? null;
  }

  /** Qué es cada artículo: { 'Hamnet (film)': { m: 858024 }, 'Chloé Zhao': { p: 1041 } } (m película, s serie, p persona) */
  async whatIs(articles) {
    const out = {}, all = [...new Set(articles)];
    const props = 'OPTIONAL { ?q wdt:P4947 ?m } OPTIONAL { ?q wdt:P4983 ?s } OPTIONAL { ?q wdt:P4985 ?p }';
    const take = (r, key) => { for (const b of r.results.bindings) { const o = out[key(b)] ||= {}; for (const k of ['m', 's', 'p']) if (b[k] && !o[k]) o[k] = +b[k].value || undefined; } };
    // Wikidata sabe el nombre exacto de cada artículo; sólo los que son una redirección se preguntan a Wikipedia, que corta enseguida
    const name = a => a.charAt(0).toUpperCase() + a.slice(1), from = new Map(all.map(a => [name(a), a]));
    for (const l of chunk([...from.keys()], 250)) {
      take(await this.post(SPARQL, { query: `SELECT ?n ?m ?s ?p { hint:Query hint:optimizer "None" . VALUES ?n { ${l.map(a => `"${a.replace(/[\\"]/g, '\\$&')}"@en`).join(' ')} } ?art schema:name ?n ; schema:isPartOf <https://en.wikipedia.org/> ; schema:about ?q . ${props} }` }), b => from.get(b.n.value));
    }
    const q = {};
    for (const l of chunk(all.filter(a => !out[a]), 50)) {
      const d = (await this.wiki({ prop: 'pageprops', ppprop: 'wikibase_item', titles: l.join('|') })).query || {}, to = {}, at = {};
      for (const x of [...(d.normalized || []), ...(d.redirects || [])]) to[x.from] = x.to;
      for (const p of d.pages || []) if (p.pageprops?.wikibase_item) at[p.title] = p.pageprops.wikibase_item;
      for (const a of l) { let t = a; for (let i = 0; i < 4 && to[t]; i++) t = to[t]; if (at[t]) (q[at[t]] ||= []).push(a); }
    }
    for (const l of chunk(Object.keys(q), 300)) {
      const r = await this.post(SPARQL, { query: `SELECT ?q ?m ?s ?p { VALUES ?q { ${l.map(x => 'wd:' + x).join(' ')} } ${props} }` });
      for (const id of l) take({ results: { bindings: r.results.bindings.filter(b => b.q.value.endsWith('/' + id)) } }, () => q[id][0]);
      for (const id of l) for (const a of q[id]) out[a] = out[q[id][0]] || {};
    }
    return out;
  }

  /** Una película sin artículo: la de TMDB que se llame exactamente así y sea de esos años */
  async find(title, year) {
    const api = this.api?.(), want = norm(title);
    if (!api?.enabled || !want) return null;
    const d = await api.get('/search/movie', { query: title, language: 'en-US' });
    const ok = (d.results || []).filter(x => { const y = +String(x.release_date || '').slice(0, 4); return [x.title, x.original_title].some(t => norm(t) === want) && y && y <= year && y >= year - 3; });
    ok.sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0));
    return ok[0]?.id || null;
  }

  /** Título en español, carátula y año de cada título, de TMDB; lo que ya se sabía no se vuelve a pedir */
  async dress(works, known) {
    const api = this.api?.();
    if (!api?.enabled) return;
    const queue = [...works.values()];
    await Promise.all(Array.from({ length: 6 }, async () => {
      while (queue.length) {
        const w = queue.pop();
        try {
          if (!w.m && !w.s) { const id = w.no ? null : await this.find(w.t, w.max); if (id) w.m = id; else continue; }
          const old = known.works?.get(w.m ? 'm' + w.m : 's' + w.s);
          if (old?.o) { Object.assign(w, old); continue; }
          const d = await api.get(w.m ? '/movie/' + w.m : '/tv/' + w.s, { language: api.language });
          w.n = d.title || d.name || w.t; w.o = d.poster_path || null; w.y = +String(d.release_date || d.first_air_date || '').slice(0, 4) || null;
        } catch (e) { if (e.message !== 'TMDB 404') throw e; }
      }
    }));
  }

  /**
   * Pide una gala y la guarda: { gala, noms, state: 'fin' | 'noms' | 'criba' | '', cats: [{ c, k, n: [{ w, f: [nº], who, song, land }] }],
   * works: [{ t, n, m | s, o, y }], count: [[nº, nominaciones, ganados]] }
   */
  async load(award, year) {
    const key = award + ':' + year, n = editionOf(award, year), y = +String(year).slice(0, 4), had = this.store.data[key]?.d;
    const raw = await this.page(AWARDS[award].title(n));
    const dates = raw ? datesOf(raw) : { gala: null, noms: null };
    let parsed = raw ? parseGala(raw, { old: y < 1970 }) : [], cats = [];
    const works = new Map(), criba = this.cribas[key];
    const put = w => { const k = w.m ? 'm' + w.m : w.s ? 's' + w.s : 't' + norm(w.t); if (!works.has(k)) works.set(k, { ...w, max: y }); return works.get(k); };
    if (parsed.length) {
      const is = await this.whatIs(parsed.flatMap(c => c.n.flatMap(e => e.k.map(p => p.a).filter(Boolean))));
      // la segunda vez que sale una película en la página a veces va sin enlace
      const byName = {};
      for (const e of parsed.flatMap(c => c.n)) for (const p of e.k) if (p.a && (is[p.a]?.m || is[p.a]?.s)) byName[norm(p.t)] ||= p.a;
      for (const e of parsed.flatMap(c => c.n)) for (const p of e.k) if (!p.a && p.i && byName[norm(p.t)]) p.a = byName[norm(p.t)];
      const isWork = a => !is[a] ? null : !!(is[a].m || is[a].s);
      cats = parsed.map(c => {
        const { c: name, kind } = catOf(c.en);
        return { c: name, k: kind, n: c.n.map(e => {
          const x = nominee(e, kind, isWork);
          const tv = /serie|televisi|telefilme/.test(name);
          return { ...(x.win && { w: 1 }), f: x.f.map(f => { const i = is[f.a] || {}; return put({ t: f.t, ...(tv && i.s ? { s: i.s } : i.m ? { m: i.m } : i.s ? { s: i.s } : {}) }); }),
            who: x.who.map(p => is[p.a]?.p ? [p.t, is[p.a].p] : [p.t]), ...(x.song && { song: x.song }), ...(x.land && { land: x.land }) };
        }) };
      });
    }
    const won = cats.some(c => c.n.some(e => e.w));
    if (!cats.length && criba) cats = criba.cats.map(c => ({ c: c.c, k: c.k || '', n: c.n.map(e => ({ f: [put({ t: e.t, ...(e.m ? { m: e.m } : { no: 1 }) })], who: [], ...(e.song && { song: e.song }), ...(e.land && { land: e.land }) })) }));
    // una página a medio cambiar (o estropeada por alguien) no se lleva por delante lo que ya había
    const size = l => l.reduce((s, c) => s + c.n.length, 0);
    if (had && (had.state === 'fin' || had.state === 'noms') && size(cats) < size(had.cats) / 2) throw new Error(`la página de ${key} ha perdido la mitad: se queda la de antes`);
    if (had?.state === 'fin' && !won) throw new Error(`la página de ${key} se ha quedado sin ganadores: se queda la de antes`);
    const known = { works: new Map((had?.works || []).filter(w => w.o).map(({ t, ...w }) => [w.m ? 'm' + w.m : 's' + w.s, w])) };
    await this.dress(works, known);
    // al reconocerlos por el nombre, dos pueden haber acabado siendo el mismo
    const list = [], at = new Map(), index = w => { const k = w.m ? 'm' + w.m : w.s ? 's' + w.s : 't' + norm(w.t); if (!at.has(k)) { at.set(k, list.length); const { max, no, ...x } = w; list.push(x); } return at.get(k); };
    for (const c of cats) for (const e of c.n) e.f = e.f.map(index);
    const main = cats.filter(c => c.k === 'main');
    cats = [...main, ...cats.filter(c => c.k !== 'main')];
    const count = list.map((_, i) => { let n = 0, w = 0; for (const c of cats) for (const e of c.n) if (e.f.includes(i)) { n++; if (e.w) w++; } return [i, n, w]; });
    count.sort((a, b) => b[1] - a[1] || b[2] - a[2] || String(list[a[0]].n || list[a[0]].t).localeCompare(list[b[0]].n || list[b[0]].t, 'es'));
    const d = { gala: dates.gala, noms: dates.noms || criba?.noms || null, state: won ? 'fin' : parsed.length ? 'noms' : cats.length ? 'criba' : '', ...(criba && { criba: criba.date }), cats, works: list, count };
    this.store.data[key] = { at: Date.now(), d };
    this.store.save();
    return d;
  }

  /** Cuánto vale lo guardado: las de hace años, meses; la de esta temporada, un día, y una hora los días señalados */
  life(award, year, d, now = Date.now()) {
    const y = +String(year).slice(0, 4), gala = daysTo(d?.gala, now), noms = daysTo(d?.noms, now);
    if (y < new Date(now).getFullYear() - 1) return 120 * DAY;
    if (d?.state === 'fin') return gala !== null && gala >= -7 ? DAY : 30 * DAY;
    if ((gala !== null && gala <= 0 && gala >= -3) || (d?.state !== 'noms' && noms !== null && noms <= 0 && noms >= -4)) return HOUR;
    return DAY;
  }
  fresh(award, year) {
    const c = this.store.data[award + ':' + year];
    return !!c && Date.now() - c.at < this.life(award, year, c.d) && !(this.cribas[award + ':' + year] && !c.d.state);
  }

  /** Una gala; null si no se ha podido pedir. Lo de antes se enseña mientras se renueva */
  async get(award, year) {
    const key = award + ':' + year, have = () => this.store.data[key]?.d ?? null;
    if (!editionOf(award, year)) return null;
    if (this.fresh(award, year)) return have();
    if (!this.busy.has(key) && Date.now() - (this.failed.get(key) || 0) > 60e3) {
      // de una en una: Wikipedia corta a quien le pide muchas a la vez
      const p = this.turn.then(() => this.load(award, year)).then(() => { this.failed.delete(key); }).catch(e => { this.failed.set(key, Date.now()); console.error('Galas:', e.message); }).finally(() => this.busy.delete(key));
      this.busy.set(key, p); this.turn = p;
    }
    if (!have()) await this.busy.get(key);
    return have();
  }

  /** Lo que enseña la página: la gala pedida o, sin año, la última con algo que enseñar */
  async view(award, year = null) {
    const years = yearsOf(award);
    let y = year && years.includes(String(year)) ? String(year) : null, d = null;
    if (y) d = await this.get(award, y);
    else for (const k of years.slice(-3).reverse()) { const g = await this.get(award, k); if (g?.cats.length) { y = k; d = g; break; } }
    if (!d) return null;
    // la del año que viene puede no tener ni página todavía
    const seen = years.filter(k => { const c = this.store.data[award + ':' + k]; return !(c && !c.d.cats.length && !c.d.gala && k !== y); });
    return { award, year: y, n: editionOf(award, y), years: seen, ...d };
  }

  /** La siguiente gala que aún no se ha pedido nunca, de la más reciente a la más antigua: el servidor las va llenando poco a poco. false si no queda ninguna */
  async fill() {
    const l = Object.keys(AWARDS).flatMap(a => yearsOf(a).reverse().map((y, i) => [i, a, y])).filter(([, a, y]) => !this.store.data[a + ':' + y]).sort((a, b) => a[0] - b[0]);
    if (l.length) await this.get(l[0][1], l[0][2]);
    return l.length > 1;
  }

  /** Las de esta temporada, al día (el servidor lo llama cada hora: sólo pide lo que toca) */
  async warm() {
    for (const a of Object.keys(AWARDS)) for (const y of yearsOf(a).slice(-2)) if (!this.fresh(a, y)) { await this.get(a, y); await this.busy.get(a + ':' + y); }
  }
}

module.exports = { Galas, AWARDS, editionOf, lastYear, yearsOf, parseGala, datesOf, dateOf, catOf, landOf, nominee, whoOf, daysTo };
