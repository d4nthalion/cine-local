// Título, año y episodio a partir del nombre de un archivo de descarga, tal como suelen venir en aMule:
//   «(Kubrick).(1955).El.beso.del.asesino.(Killer's.Kiss).(Spanish.English.Subs).(BDrip.1080p.HEVC.10b-AC3).by.rubesp.[hispamula].mkv»
//   «Kubrick, Stanley - 1955 - El beso del asesino [DVDRip AC3 Esp-Eng]» · «El.Padrino.1972.BDRip.1080p.x264.AC3.Castellano»
// Lo usan el diálogo de descarga (app.js) y el servidor al colocar lo descargado (server/amule/organize.js).
(function () {
  // siempre son etiquetas, nunca título: donde aparece una, se acaba el título
  const STRONG = new Set(('2160p 1080p 1080i 720p 576p 480p 360p 4k uhd hdr hdr10 bluray blu-ray bdrip brrip bdremux remux bd-rip br-rip ' +
    'web-dl webdl webrip web-rip hdtv hdtvrip dvdrip dvd-rip dvdscr dvdscreener dvd5 dvd9 hdrip microhd micro-hd screener hdcam ' +
    'ts-screener vhsrip tvrip satrip dtt dttrip m1080p m720p bdrip1080p bdrip720p fullhd full-hd ' +
    'x264 x265 h264 h265 hevc xvid divx 10bit 10bits 8bit 10b 8b avc ' +
    'aac ac3 eac3 e-ac3 dts dts-hd dtshd truehd atmos ddp dd5 dd+ flac mp3 opus ' +
    'castellano español espanol spanish latino english ingles inglés vose vos vo subs sub subt subtitulos subtítulos subtitulado ' +
    'subtitulada subbed dubbed multisub multisubs spanishsub englishsub spasub engsub esp eng ing spa lat cat jap ita fra ger ' +
    'vf vff vostfr subfr fr italiano doblada doblado ' +
    'dual dual-audio multi proper repack unrated uncut remastered remasterizado remasterizada imax criterion').split(' '));
  // etiquetas que también pueden ser parte de un título («Cast Away», «Charlotte's Web»): sólo cuentan dentro de (…)
  const WEAK = new Set(('cast web cam dv hd sd fhd complete completa limited internal extended nf amzn hmax dsnp atvp rip line md iso ' +
    'ntsc pal audio ad french italian german japanese aleman alemán japones japonés frances francés color bn').split(' '));
  const PHRASES = /director'?s cut|montaje del director|versi[oó]n (extendida|del director|integra|íntegra|original)|edici[oó]n (especial|coleccionista)|\bv\.?o\.?s\.?e?\b/i;
  const YEAR = /^(19\d{2}|20\d{2})$/;
  const maxYear = new Date().getFullYear() + 1;
  const isYear = w => YEAR.test(w) && +w <= maxYear;

  const tok = w => w.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}+]+$/gu, '');
  /** Una palabra que es etiqueta: «1080p», «x264», «AC3-5.1», «Esp-Ing», «5.1», «2ch»… */
  function junk(w, weak) {
    const t = tok(w);
    if (!t) return false;
    if (STRONG.has(t) || (weak && WEAK.has(t))) return true;
    if (/^\d{3,4}[pi]$/.test(t) || /^[xh]26[45]$/.test(t) || /^\d{1,2}(bits?|b)$/.test(t) || /^[257]\.[01]$/.test(t) || /^\d\.?\dch$|^\dch$/.test(t)) return true;
    // compuestas: «10b-AC3», «Esp-Ing», «AC3+DTS», «BDRip-1080p»
    if (/[-+]/.test(t)) { const parts = t.split(/[-+]/).filter(Boolean); return parts.length > 1 && parts.every(p => junk(p, true) || /^\d(\.\d)?$/.test(p)); }
    return false;
  }

  /** Corta el texto en la primera etiqueta y limpia lo que queda colgando */
  function cutJunk(text) {
    const words = text.split(' ');
    const i = words.findIndex(w => junk(w, false));
    return tidy((i < 0 ? words : words.slice(0, i)).join(' '));
  }
  const tidy = s => s.replace(/\s+/g, ' ').replace(/^[\s\-–—:,;.+]+|[\s\-–—:,;.+([{]+$/g, '').trim();
  const hasWord = s => /[\p{L}\p{N}]/u.test(s);
  /** Un trozo de créditos, no de título: «Di Stanley Kubrick con…», «Tom Cruise, Nicole Kidman, Sydney Pollack» */
  const credits = s => /^(di|de|by|con|real|av|regia)\s/i.test(s) || (s.match(/,/g) || []).length >= 2 || (/,/.test(s) && /\s(y|e|et|and|&)\s/i.test(s));

  function parseFileName(name) {
    let s = String(name || '').replace(/\.(mkv|mp4|avi|m4v|mov|wmv|mpe?g|ts|m2ts|divx|ogm|webm|flv|vob|iso|rar|zip)$/i, '');
    // webs metidas en el nombre: «www.newpct1.com», «[DivxTotaL.com]»
    // («.es», «.me» o «.tv» sólo con «www.»: «La.vida.es.bella», «Lo.que.me.dijo»)
    s = s.replace(/\bwww\.[\w-]+(?:\.[\w-]+)+|\b[\w-]+\.(?:com|net|org|info)\b/gi, ' ');
    // «CINE CLASICO - …», «Film ITA - …»: la categoría de quien lo comparte
    s = s.replace(/^\W*(?:cine[ ._]cl[aá]sico|film(?:[ ._]ita)?|pel[ií]cula)\W+(?=\w)/i, '');
    // puntos y guiones bajos como espacios (no los de «5.1» ni «h.264»)
    s = s.replace(/\b([hx])\.(26[45])\b/gi, '$1$2').replace(/_+/g, ' ').replace(/(?<!\d)\.|\.(?!\d(?!\d))/g, ' ');

    // episodio: «S01E02», «1x02», «Cap.102»
    // (se busca sin puntos, con la misma longitud: «Estación.19.3x09» es el 3x09)
    const flat = s.replace(/\./g, ' ');
    let ep = /\bS(\d{1,2})\s*[-.]?\s*E(\d{1,3})/i.exec(flat) || /(?:^|\D)(\d{1,2})x(\d{2,3})(?!\d)/i.exec(flat)
      || /\bcap(?:[ií]tulo)?\s*\.?\s*(\d{1,2})(\d{2})(?!\d)/i.exec(flat);
    const epInfo = ep ? { season: +ep[1], episode: +ep[2] } : null;
    if (ep) {
      // lo que va detrás del episodio es su título o etiquetas; si no hay nada delante (va entre corchetes), sólo se quita
      const before = s.slice(0, ep.index).replace(/\[[^\]]*\]/g, ' ');
      s = hasWord(before) ? s.slice(0, ep.index) : s.slice(0, ep.index) + ' ' + s.slice(ep.index + ep[0].length);
    }

    // trozos: texto suelto, (paréntesis) y [corchetes] / {llaves}
    const segs = [];
    const re = /\(([^()]*)\)|\[([^\]]*)\]|\{([^}]*)\}|([^([{]+)/g;
    let m;
    while ((m = re.exec(s))) {
      if (m[1] != null) segs.push({ kind: 'paren', text: m[1].trim(), at: m.index });
      else if (m[2] != null || m[3] != null) segs.push({ kind: 'bracket', text: (m[2] ?? m[3]).trim(), at: m.index });
      else if (m[4].trim()) segs.push({ kind: 'text', text: m[4].trim(), at: m.index });
      else if (m[0] === '') re.lastIndex++;
    }

    // el año: primero el que va solo entre paréntesis o corchetes; luego, dentro de un paréntesis con más cosas
    // («(Alfred Hitchcock, 1960)»)
    let year = null;
    for (const g of segs) if (g.kind !== 'text' && isYear(g.text)) { year = +g.text; g.drop = true; break; }
    if (!year) for (const g of segs) {
      if (g.kind === 'text') continue;
      const y = g.text.split(/[\s,;\-–]+/).find(isYear);
      if (y) { year = +y; g.drop = true; break; }
    }
    // si no, en el texto suelto: el que tiene detrás etiquetas o nada («El Padrino 1972 BDRip»), o el que va entre
    // guiones con el título detrás («Kubrick - 1955 - El beso del asesino»). «2001 A Space Odyssey» no es del 2001
    for (const g of segs) {
      if (g.kind !== 'text') continue;
      const words = g.text.split(' ');
      for (let i = words.length - 1; i >= 0; i--) {
        if (!isYear(words[i])) continue;
        const rest = words.slice(i + 1), restText = tidy(rest.join(' '));
        // «… - 1955 - …»: «Director - 1955 - Título» o «Título - 1975 - Reparto, …»
        if (/^[-–—]$/.test(rest[0] || '') && hasWord(restText) && (i === 0 || /^[-–—]$/.test(words[i - 1]) || /,$/.test(words[i - 1]))) {
          if (!year) year = +words[i];
          const head = tidy(words.slice(0, i).join(' ')), next = restText.split(/\s[-–—]\s/)[0];
          if (head && (credits(next) || (!/,/.test(head) && (head.split(' ').length > 2 || head.split(' ').length >= next.split(' ').length)))) { g.text = head; if (!credits(next) && hasWord(cutJunk(next))) segs.push({ kind: 'hint', text: cutJunk(next) }); }
          else { g.text = restText; if (head) segs.push({ kind: 'hint', text: head }); }
          break;
        }
        // con etiquetas detrás, o nada, o un nombre antes de ellas: «El Padrino 1972 BDRip», «Safe 1995 Todd Haynes DVDRip»
        // («2001 A Space Odyssey» no es del 2001: tiene que haber algo delante)
        if (!year && i > 0) {
          let k = i + 1;
          while (k < words.length && !junk(words[k], true) && !/^(by|[-–—])$/i.test(words[k])) k++;
          if (k === i + 1 || (k < words.length && k - i - 1 <= 6)) { year = +words[i]; g.text = words.slice(0, i).join(' '); break; }
        }
      }
    }

    // el título: el primer texto suelto que quede tras quitar etiquetas; los (paréntesis) que no son etiquetas
    // pueden ser el título original («(Killer's Kiss)») o el director, si van delante («(Kubrick)»)
    let title = '';
    const alts = [];
    const firstText = segs.find(g => g.kind === 'text' && hasWord(cutJunk(g.text)) && !/^by\s/i.test(g.text));
    // pasadas las etiquetas de calidad o idioma, lo que va entre paréntesis es quien lo comparte («(hispamula)»)
    let tags = false;
    for (const g of segs) {
      if (g.drop || g.kind === 'bracket') continue;
      if (g.kind === 'text') {
        if (/^by\s/i.test(g.text)) { tags = true; continue; }   // «by rubesp»: quien lo subió
        const t = cutJunk(g.text);
        if (t.length < tidy(g.text).length - 1) tags = true;
        if (!hasWord(t)) continue;
        if (!title) title = t;
        continue;
      }
      if (g.kind === 'hint') { alts.push(g.text); continue; }
      // (paréntesis): etiquetas si alguna palabra lo es (o todas son números)
      const words = g.text.split(/\s+/).filter(Boolean);
      if (!words.length || PHRASES.test(g.text) || words.some(w => junk(w, true)) || words.every(w => /^\d+$/.test(w))) { tags = true; continue; }
      if (tags || credits(g.text)) continue;
      if (firstText && g.at < firstText.at) continue;   // delante del título: el director
      alts.push(tidy(g.text));
    }
    // fuera del título los trozos de créditos: «Eyes Wide Shut - stanley kubrick-Tom Cruise, Nicole Kidman, Sydney Pollack»
    const parts = title.split(/\s+[-–—]\s+|(?<=\S)[-–—](?=\p{Lu})/u).map(tidy);
    const kept = parts.filter(p => hasWord(p) && !credits(p));
    if (kept.length && kept.length < parts.length) title = kept.join(' - ');
    // sin texto suelto: el primer paréntesis que no sea etiqueta (y que no sea un apellido suelto si hay otro mejor)
    if (!title && alts.length) title = alts.shift();
    if (!title) {
      const p = segs.filter(g => g.kind === 'paren' && !g.drop && hasWord(g.text) && !g.text.split(/\s+/).some(w => junk(w, true)));
      const best = p.find(g => g.text.split(/\s+/).length > 1) || p[0];
      if (best) title = tidy(best.text);
    }
    // «Título en español - Original Title» o «Director - Título»: cada lado, por si con todo junto no se encuentra
    if (/\s[-–—]\s/.test(title)) for (const side of title.split(/\s+[-–—]\s+/)) if (hasWord(side)) alts.push(tidy(side));
    return {
      title,
      year,
      alts: [...new Set(alts.filter(a => a && a !== title))],
      type: epInfo ? 'series' : 'movie',
      season: epInfo?.season ?? null,
      episode: epInfo?.episode ?? null
    };
  }

  if (typeof module === 'object' && module.exports) module.exports = { parseFileName };
  else window.parseFileName = parseFileName;
})();
