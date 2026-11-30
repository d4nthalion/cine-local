// Videoclub 3D de CineLocal (web, de momento sólo para administradores)
//
// Un salón con las novedades y un pasillo con una sala por género, cada una con su ambiente. Las películas de la
// biblioteca están en los expositores como cajas físicas, en VHS, DVD o Blu-ray según el año de estreno. Una caja
// se coge, se lleva a un reproductor y la película se ve de verdad en la tele de la sala: el vídeo es el del
// reproductor web (player.js), abierto en modo incrustado; «Pantalla completa» lo muestra tal cual, sin cortes.
// La decoración (muebles y color de las paredes) es de cada usuario y se guarda en el servidor (/api/videoclub).
import * as THREE from './three/three.module.min.js';
import { EffectComposer } from './three/postprocessing/EffectComposer.js';
import { RenderPass } from './three/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './three/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './three/postprocessing/OutputPass.js';

const PI = Math.PI;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hash = s => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const mulberry = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;

// ---------------------------------------------------------------- formatos
// El formato físico sale del año de estreno: VHS hasta 1996, DVD hasta 2005 y Blu-ray desde 2006
const formatFor = y => !y ? 'dvd' : y < 1997 ? 'vhs' : y < 2006 ? 'dvd' : 'bd';
const FMT = {
  vhs: { w: .105, h: .19, d: .028, label: 'VHS' },
  dvd: { w: .136, h: .19, d: .015, label: 'DVD' },
  bd: { w: .128, h: .148, d: .013, label: 'Blu-ray' },
};
const CASE_S = 1.35;   // un poco más grandes que en la realidad, para que se lean
const NEED = { vhs: 'un reproductor de VHS', dvd: 'un reproductor de DVD o de Blu-ray', bd: 'un reproductor de Blu-ray' };

// ---------------------------------------------------------------- salas
const FONT = {
  scifi: s => `900 ${s}px "VC Orbitron", sans-serif`,
  noir: s => `italic 900 ${s}px "VC Playfair", Georgia, serif`,
  terror: s => `${s}px "VC Creepster", serif`,
  anim: s => `700 ${s}px "VC Fredoka", sans-serif`,
  accion: s => `${s}px "VC Bebas", sans-serif`,
  comedia: s => `${s}px "VC Lilita", sans-serif`,
  clasico: s => `${s}px "VC Archivo", "Arial Black", sans-serif`,
};
FONT.salon = FONT.pasillo = FONT.clasico;
const has = (m, ...names) => m.genres.some(g => names.includes(g));
// en el orden en que se reparten: cada película va a la primera sala que la quiere
const GENRE_ROOMS = [
  { id: 'noir', name: 'Cine negro', sub: 'Clásicos en blanco y negro', test: m => m.year && m.year < 1960 && has(m, 'crimen', 'crime', 'misterio', 'mystery', 'suspense', 'thriller', 'film-noir') },
  { id: 'anim', name: 'Animación', sub: 'Para todas las edades', test: m => has(m, 'animación', 'animation') },
  { id: 'scifi', name: 'Ciencia ficción', sub: 'Sala cyberpunk', test: m => has(m, 'ciencia ficción', 'science fiction') },
  { id: 'terror', name: 'Terror', sub: 'Entra si te atreves', test: m => has(m, 'terror', 'horror') },
  { id: 'accion', name: 'Acción y aventura', sub: 'Explosiones, viajes y tiros', test: m => has(m, 'acción', 'action', 'aventura', 'adventure', 'bélica', 'war', 'western') },
  { id: 'comedia', name: 'Comedia', sub: 'Para reír y en familia', test: m => has(m, 'comedia', 'comedy', 'familia', 'family') },
  { id: 'clasico', name: 'Drama y más', sub: 'Drama, suspense, romance…', test: () => true },
];

// ---------------------------------------------------------------- utilidades de dibujo
const makeCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
function canvasTex(c, repeat) {
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
function fitLines(g, text, maxW, maxLines, size, ff) {
  const words = String(text).split(' ');
  for (; size > 9; size -= 2) {
    g.font = ff(size);
    const lines = []; let cur = '';
    for (const w of words) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width <= maxW) cur = t; else { if (cur) lines.push(cur); cur = w; } }
    if (cur) lines.push(cur);
    if (lines.length <= maxLines && lines.every(l => g.measureText(l).width <= maxW)) return { size, lines };
  }
  return { size, lines: [String(text)] };
}
function fillFit(g, text, x, y, maxW) {
  const w = g.measureText(text).width;
  if (w <= maxW) { g.fillText(text, x, y); return; }
  g.save(); g.translate(x, y); g.scale(maxW / w, 1); g.fillText(text, 0, 0); g.restore();
}
const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .8, metalness: 0, ...o });
const glow = (color, k = 1.6) => { const m = new THREE.MeshBasicMaterial({ color, toneMapped: false }); m.color.multiplyScalar(k); return m; };
function box(w, h, d, mat, x, y, z, parent) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); parent.add(m); return m; }
function loadImg(url) {
  return new Promise((res, rej) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.decoding = 'async'; i.onload = () => res(i); i.onerror = rej; i.src = url; });
}
const tmdbSize = (u, size) => u && /image\.tmdb\.org\/t\/p\/\w+\//.test(u) ? u.replace(/\/t\/p\/\w+\//, `/t/p/${size}/`) : u;

// ---------------------------------------------------------------- texturas de suelos
function floorTex(kind) {
  const c = makeCanvas(256, 256), g = c.getContext('2d'), r = mulberry(hash(kind));
  let rep = [5, 5];
  if (kind === 'wood' || kind === 'darkwood') {
    const dark = kind === 'darkwood';
    c.width = c.height = 512;
    for (let i = 0; i < 8; i++) for (let j = -1; j < 4; j++) {
      g.fillStyle = dark ? `hsl(20,${12 + r() * 8}%,${9 + r() * 6}%)` : `hsl(${24 + r() * 8},${40 + r() * 10}%,${26 + r() * 10}%)`;
      const y = j * 170 + (i % 2) * 85; g.fillRect(i * 64, y, 63, 169);
      g.fillStyle = 'rgba(0,0,0,.1)'; for (let k = 0; k < 6; k++) g.fillRect(i * 64 + r() * 60, y + r() * 160, 1, 30 + r() * 60);
    }
  } else if (kind === 'grid') {
    g.fillStyle = '#07060d'; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#1de2ff'; g.globalAlpha = .55; g.lineWidth = 2; g.strokeRect(1, 1, 254, 254);
    g.globalAlpha = .15; g.lineWidth = 1; g.beginPath(); g.moveTo(128, 0); g.lineTo(128, 256); g.moveTo(0, 128); g.lineTo(256, 128); g.stroke();
    rep = [10, 10];
  } else if (kind === 'checker' || kind === 'diner') {
    const [a, b] = kind === 'checker' ? ['#e8e4dc', '#121212'] : ['#f3ead2', '#1f8a86'];
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? a : b; g.fillRect(i * 128, j * 128, 128, 128); }
    rep = kind === 'checker' ? [7, 7] : [6, 6];
  } else if (kind === 'dots') {
    g.fillStyle = '#ffd84d'; g.fillRect(0, 0, 256, 256);
    const cols = ['#ff5d8f', '#4cc9f0', '#7ae582', '#b388ff'];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = cols[(i + j * 2) % 4]; g.beginPath(); g.arc(32 + i * 64 + (j % 2) * 32, 32 + j * 64, 13, 0, PI * 2); g.fill(); }
  } else if (kind === 'concrete') {
    g.fillStyle = '#5a5a5c'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${r() < .5 ? '0,0,0' : '255,255,255'},${r() * .08})`; g.fillRect(r() * 256, r() * 256, 2, 2); }
    g.strokeStyle = 'rgba(0,0,0,.25)'; g.strokeRect(0, 0, 256, 256);
  } else if (kind === 'carpet80') {
    g.fillStyle = '#16184a'; g.fillRect(0, 0, 256, 256);
    const cols = ['#ff4fa3', '#36e2ff', '#ffe14d', '#8b5cff'];
    for (let i = 0; i < 40; i++) {
      g.strokeStyle = cols[i % 4]; g.lineWidth = 3; g.beginPath();
      const x = r() * 256, y = r() * 256, a = r() * PI;
      if (i % 3 === 0) { g.arc(x, y, 6, a, a + PI); } else if (i % 3 === 1) { g.moveTo(x, y); g.lineTo(x + 10 * Math.cos(a), y + 10 * Math.sin(a)); g.lineTo(x + 18 * Math.cos(a + .8), y + 18 * Math.sin(a + .8)); } else { g.rect(x, y, 6, 6); }
      g.stroke();
    }
    rep = [4, 4];
  } else if (kind === 'cinema') {
    g.fillStyle = '#5c0f1c'; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#c9a24a'; g.lineWidth = 3; g.globalAlpha = .55;
    g.beginPath(); g.moveTo(128, 20); g.lineTo(236, 128); g.lineTo(128, 236); g.lineTo(20, 128); g.closePath(); g.stroke();
    g.globalAlpha = .3; g.beginPath(); g.arc(128, 128, 30, 0, PI * 2); g.stroke();
    rep = [10, 2];
  }
  return canvasTex(c, rep);
}

// ---------------------------------------------------------------- temas de cada sala
// lights: [color, x, y, z (en la sala), intensidad, flicker?] · decor: muebles de entrada (en la sala: la puerta en +z)
const THEMES = {
  salon: { wall: 0x4a3a30, walls: [0x4a3a30, 0x2c3a4c, 0x4c2a36, 0xcfc4b0, 0x2a3a30], floor: () => M(0xffffff, { map: floorTex('wood'), roughness: .55 }),
    frame: [0x6b4a32, .6], panel: 0x2e2119, fog: [0x08080c, .01], bloom: .3, sign: ['#ffd9a8', 1.2],
    lights: [[0xffd2a0, 0, 2.8, .6, 34], [0xffc890, 0, 2.3, -3.2, 12]] },
  pasillo: { wall: 0x3a1620, walls: [0x3a1620, 0x1f2a3a, 0x2b2b2b, 0x4a3a28], floor: () => M(0xffffff, { map: floorTex('cinema'), roughness: 1 }),
    fog: [0x0a0608, .012], bloom: .35 },
  scifi: { wall: 0x121020, walls: [0x121020, 0x0c1822, 0x1c0b18, 0x18181c], floor: () => { const t = floorTex('grid'); return M(0xffffff, { map: t, emissiveMap: t, emissive: 0x33e6ff, emissiveIntensity: .18, roughness: .25, metalness: .5 }); },
    frame: [0x17171f, .35, .7], panel: 0x0a0a12, neon: 0x22e6ff, fog: [0x1b0933, .016], bloom: .5, sign: ['#22e6ff', 2], doorSign: ['#ff2bd6', 1.9], screen: 'wall',
    lights: [[0xff2bd6, -2.6, 2.6, 2.2, 17], [0x22e6ff, 2.6, 2.6, -2.2, 17], [0xc4bcff, 0, 2.9, 0, 16]],
    decor: [{ type: 'neon', x: 3.6, z: 3.8, ry: -2.4 }, { type: 'planta', x: -3.9, z: 4.1 }, { type: 'sofa', x: 0, z: -.4, ry: PI }] },
  noir: { wall: 0x8a8078, walls: [0x8a8078, 0x6a6a6a, 0x3a3a3a, 0xa89c8c], floor: () => M(0xffffff, { map: floorTex('checker'), roughness: .35 }),
    frame: [0x2b211b, .5], panel: 0x15100c, brass: true, fog: [0x0e0e0e, .014], bloom: .3, gray: true, sign: ['#ffffff', 1.2], screen: 'projector',
    lights: [[0xdfe6ff, 0, 2.9, .5, 30], [0xdfe6ff, 0, 2.9, -3.4, 16], [0xfff0d0, -3.6, 2.6, 3.6, 8]],
    decor: [{ type: 'sillon', x: -.8, z: -1.5, ry: PI + .1 }, { type: 'sillon', x: .8, z: -1.5, ry: PI - .1 }, { type: 'lampara', x: -3.9, z: 4.1 }] },
  terror: { wall: 0x2a1414, walls: [0x2a1414, 0x1c1c1c, 0x14201a, 0x2b2420], floor: () => M(0xffffff, { map: floorTex('darkwood'), roughness: .7 }),
    frame: [0x1e1512, .7], panel: 0x0d0907, fog: [0x140808, .04], bloom: .45, sign: ['#d40000', 1.7],
    lights: [[0xff3a2a, 0, 2.5, 0, 20, true], [0x9fb4ff, 0, 2.9, -3.4, 16], [0xff6a4a, 0, 1.6, 3.6, 5], [0xb0c0ff, 0, 2.9, -1, 8]],
    decor: [{ type: 'velas', x: -3.7, z: -3.4 }, { type: 'velas', x: 3.7, z: -3.4 }, { type: 'sillon', x: -.6, z: -.6, ry: PI + .15 }, { type: 'sillon', x: .6, z: -.6, ry: PI - .15 }] },
  anim: { wall: 0x7fc8f8, walls: [0x7fc8f8, 0xffc6e0, 0xc8f7c5, 0xfff1a8, 0xd6c8ff], floor: () => M(0xffffff, { map: floorTex('dots'), roughness: .6 }),
    frame: [0xff7aa8, .5], panel: 0xfff3fa, fog: [0x2a2040, .006], bloom: .25, sign: ['#ff4fa3', 1.3],
    lights: [[0xfff4e0, 0, 2.9, 0, 30], [0xfff4e0, 0, 2.9, -3, 14], [0xffc6e0, -3, 2.8, 2, 10]],
    decor: [{ type: 'globos', x: -3.6, z: 3.7 }, { type: 'globos', x: 3.6, z: 3.7 }, { type: 'sofa', x: 0, z: -.4, ry: PI }] },
  accion: { wall: 0x3b3b3e, walls: [0x3b3b3e, 0x2e3a2e, 0x4a3426, 0x23272e], floor: () => M(0xffffff, { map: floorTex('concrete'), roughness: .9 }),
    frame: [0x2a2a2c, .4, .7], panel: 0x151517, fog: [0x1a1208, .025], bloom: .4, sign: ['#ff8a1f', 1.6], hazard: true,
    lights: [[0xffa35c, 0, 2.8, 0, 24], [0xd8e4ff, 0, 2.8, -3.5, 10]],
    decor: [{ type: 'barril', x: -3.8, z: 3.9 }, { type: 'barril', x: -3.2, z: 4.2, ry: 1 }, { type: 'barril', x: 3.8, z: 3.9, ry: 2 }] },
  comedia: { wall: 0xf2c94c, walls: [0xf2c94c, 0xf7a1b5, 0x9be7d8, 0xf5e6c8], floor: () => M(0xffffff, { map: floorTex('diner'), roughness: .4 }),
    frame: [0xd6336c, .5], panel: 0x2b1a24, fog: [0x241a10, .006], bloom: .35, sign: ['#ff3d7f', 1.5], bulbs: true,
    lights: [[0xffe9c0, 0, 2.9, 0, 30], [0xffe9c0, 0, 2.9, -3, 14]],
    decor: [{ type: 'palomitas', x: 3.7, z: 3.8, ry: -2.4 }, { type: 'sofa', x: 0, z: -.4, ry: PI }] },
  clasico: { wall: 0xe8dcc6, walls: [0xe8dcc6, 0x2c3a4c, 0x5a2a36, 0x2f4a3a], floor: () => M(0xffffff, { map: floorTex('carpet80'), roughness: 1 }),
    frame: [0x23233a, .5], panel: 0x14142a, fog: [0x0b0b18, .01], bloom: .35, sign: ['#36e2ff', 1.6], tubes: true,
    lights: [[0xf2f6ff, 0, 2.95, -2, 22], [0xf2f6ff, 0, 2.95, 2, 22]],
    decor: [{ type: 'planta', x: -3.9, z: 3.9 }, { type: 'sofa', x: 0, z: -.4, ry: PI }] },
};

// ---------------------------------------------------------------- estado
let S = null;   // todo lo de una visita; open() lo crea y close() lo deshace

export async function open(ctx) {
  if (S) return;
  if (!document.querySelector('link[data-vc]')) {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/web/vc/videoclub.css'; l.dataset.vc = '1';
    document.head.appendChild(l);
    await new Promise(r => { l.onload = r; l.onerror = r; });
  }
  const root = document.createElement('div');
  root.className = 'vc';
  root.innerHTML = HTML;
  document.body.appendChild(root);
  document.body.classList.add('vc-open');
  const $ = s => root.querySelector(s);
  S = { ctx, root, $, keys: new Set(), pad: {}, cases: [], players: [], screens: [], zones: [], rects: [], walls: [], floors: [], pickables: [], decor: [], anims: [], vlights: [], walkable: [], doorways: [], loaded: [], fetchQ: [], readyQ: [], fetching: 0, spin: [], flicker: [] };
  try {
    await Promise.race([Promise.all(['VC Monoton', 'VC Orbitron', 'VC Playfair', 'VC VT323', 'VC Limelight', 'VC Archivo', 'VC Creepster', 'VC Fredoka', 'VC Bebas', 'VC Lilita']
      .map(f => document.fonts.load(`${/Orbitron|Playfair/.test(f) ? '900 ' : /Fredoka/.test(f) ? '700 ' : ''}${/Playfair/.test(f) ? 'italic ' : ''}20px "${f}"`))), new Promise(r => setTimeout(r, 4000))]);
  } catch { /* con las de reserva */ }
  let saved = null;
  try { const r = await fetch('/api/videoclub', { credentials: 'same-origin' }); if (r.ok) saved = await r.json(); } catch { /* sin decoración guardada */ }
  if (!S) return;
  try { build(saved); bindUi(); }
  catch (e) { close(); throw new Error('No se pudo abrir el videoclub: ' + (e?.message || e)); }
  $('.vc-loading').remove();
  S.last = performance.now();
  S.raf = requestAnimationFrame(frame);
}

export function close() {
  if (!S) return;
  const s = S;
  if (s.playing) { try { window.webPlayer?.close(true); } catch { /* ya cerrado */ } }
  if (s.fsMine && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  cancelAnimationFrame(s.raf);
  if (document.pointerLockElement === s.canvas) document.exitPointerLock();
  clearTimeout(s.saveTimer);
  if (s.dirty) saveNow(s);
  for (const off of s.off || []) off();
  s.scene?.traverse(o => {
    o.geometry?.dispose?.();
    for (const m of [].concat(o.material || [])) { for (const k of ['map', 'emissiveMap']) m[k]?.dispose?.(); m.dispose?.(); }
  });
  for (const t of s.textures || []) t.dispose();
  s.composer?.dispose?.();
  s.renderer?.dispose();
  s.renderer?.forceContextLoss?.();
  s.root.remove();
  document.body.classList.remove('vc-open');
  S = null;
}

const HTML = `
  <canvas class="vc-scene" tabindex="0" aria-label="Videoclub en 3D"></canvas>
  <div class="vc-grain"></div><div class="vc-vignette"></div>
  <div class="vc-ui vc-top">
    <button class="vc-btn vc-glass vc-exit" data-vc="exit" title="Salir (Esc)"><svg viewBox="0 0 24 24"><path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20z"/></svg>Salir</button>
    <div class="vc-room"><small class="vc-room-sub"></small><h1 class="vc-room-name"></h1></div>
  </div>
  <div class="vc-ui vc-glass vc-now hidden">
    <span class="dot"></span>
    <div class="t"><b class="vc-now-title"></b><span class="vc-now-where"></span></div>
    <button class="vc-btn primary" data-vc="fs">Pantalla completa</button>
    <button class="vc-btn" data-vc="pause">Pausa</button>
    <button class="vc-btn" data-vc="eject">Expulsar</button>
  </div>
  <div class="vc-ui vc-glass vc-held hidden">
    <img alt="">
    <b class="vc-held-title"></b>
    <div class="meta"><span class="vc-pill"></span><span class="vc-held-meta"></span></div>
    <p class="vc-held-hint"></p>
    <div class="row"><button class="vc-btn" data-vc="detail">Ver ficha</button><button class="vc-btn" data-vc="return">Devolver <kbd>Q</kbd></button></div>
  </div>
  <div class="vc-ui vc-glass vc-hint"></div>
  <div class="vc-glass vc-tip hidden"></div>
  <div class="vc-cross hidden"></div>
  <div class="vc-ui vc-glass vc-toast hidden"></div>
  <div class="vc-ui vc-glass vc-help">
    <h2>Cómo se juega</h2>
    <ul class="vc-help-list">
      <li>Mueve el ratón para mirar (<kbd>Esc</kbd> lo suelta, clic en la escena lo vuelve a coger) · <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> o flechas para andar · <kbd>Mayús</kbd> corre</li>
      <li>Apunta con el punto del centro y haz clic en una carátula para cogerla</li>
      <li>Clic en un reproductor para meterla: se ve en la tele de la sala</li>
      <li>Clic en la pantalla, o <kbd>F</kbd>, para verla a pantalla completa</li>
    </ul>
    <div class="row"><button class="vc-btn" data-vc="help-close">Entendido</button></div>
  </div>
  <div class="vc-ui vc-tools">
    <div class="vc-goto"><div class="vc-goto-menu vc-glass hidden"></div><button class="vc-btn" data-vc="goto">Ir a…</button></div>
    <button class="vc-btn" data-vc="deco">Decorar</button>
    <button class="vc-btn" data-vc="help" aria-label="Ayuda">?</button>
  </div>
  <div class="vc-ui vc-glass vc-deco hidden">
    <div class="lbl">Añadir aquí</div>
    <div class="items vc-deco-items"></div>
    <div class="lbl vc-sw-lbl">Paredes</div>
    <div class="sw vc-sw"></div>
    <div class="act">
      <div><button class="vc-btn hidden" data-vc="rot">Girar <kbd>R</kbd></button><button class="vc-btn hidden" data-vc="del">Quitar <kbd>Supr</kbd></button></div>
      <div><button class="vc-btn" data-vc="reset">Restablecer esta sala</button><button class="vc-btn primary" data-vc="deco-done">Listo</button></div>
    </div>
  </div>
  <div class="vc-ui vc-dpad hidden">
    <button data-k="f" aria-label="Adelante">▲</button><button data-k="l" aria-label="Izquierda">◀</button>
    <button data-k="b" aria-label="Atrás">▼</button><button data-k="r" aria-label="Derecha">▶</button>
  </div>
  <div class="vc-loading"><div><b>Videoclub</b>Colocando las películas…</div></div>`;

// ---------------------------------------------------------------- las películas
function movieList(items) {
  return (items || []).filter(i => i.type === 'movie').map(i => {
    const m = i.meta || {};
    const dirs = m.director || (Array.isArray(m.directors) ? m.directors.map(d => d?.name || d).filter(Boolean).join(', ') : '');
    return {
      id: i.id, title: m.title || i.title || 'Sin título', year: +(m.year || i.year) || null, added: i.added || 0,
      genres: (m.genres || []).map(g => String(g).toLowerCase()), director: typeof dirs === 'string' ? dirs : '',
      poster: m.poster || null, runtime: m.runtime || null, rating: m.rating || null, hue: hash(i.id) % 360,
    };
  });
}

// ---------------------------------------------------------------- construir el mundo
const H = 3.2, WT = .15;
function build(saved) {
  const { $ } = S;
  const canvas = S.canvas = $('.vc-scene');
  // sin antialias del lienzo: con los efectos se dibuja en otra textura y no serviría de nada (y cuesta)
  const renderer = S.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  // la resolución empieza en la de la pantalla (hasta 1,25) y baja sola si no da para ir fluido (ver frame)
  S.scaleMax = Math.min(devicePixelRatio || 1, 1.25); S.scale = S.scaleMax; S.perf = { n: 0, t: 0, good: 0 };
  renderer.setPixelRatio(S.scale);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = S.scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050508);
  scene.fog = new THREE.FogExp2(0x08080c, .01);
  const camera = S.camera = new THREE.PerspectiveCamera(70, 1, .03, 80);
  camera.rotation.order = 'YXZ';
  scene.add(camera);
  S.composer = new EffectComposer(renderer);
  S.composer.addPass(new RenderPass(scene, camera));
  S.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .35, .55, .82);
  // el brillo de los neones, a menos resolución cuando sobra (pantallas de mucha densidad): es un difuminado y
  // así cuesta menos. Con la resolución ya rebajada, no: salen bloques de luz que bailan al mover la cámara.
  const bloomSize = S.bloom.setSize.bind(S.bloom);
  S.bloom.setSize = (w, h) => { const k = clamp(1 / (S.scale || 1), .6, 1); bloomSize(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))); };
  S.composer.addPass(S.bloom);
  S.composer.addPass(new OutputPass());
  scene.add(new THREE.HemisphereLight(0xc8ccff, 0x1a1410, .6));
  S.lightPool = Array.from({ length: 4 }, () => { const l = new THREE.PointLight(0xffffff, 0, 8, 2); scene.add(l); return l; });
  S.jamb = M(0x1a1820, { roughness: .7 });
  S.wallMat = {};
  S.textures = [];

  // reparto de las películas: novedades en el salón y cada una en la primera sala que la quiere
  const movies = S.movies = movieList(S.ctx.items());
  S.byId = new Map(movies.map(m => [m.id, m]));
  const buckets = new Map(GENRE_ROOMS.map(r => [r.id, []]));
  for (const m of movies) buckets.get(GENRE_ROOMS.find(r => r.test(m)).id).push(m);
  const coll = new Intl.Collator('es', { sensitivity: 'base', numeric: true });
  const rooms = GENRE_ROOMS.filter(r => buckets.get(r.id).length).map(r => ({ ...r, movies: buckets.get(r.id).sort((a, b) => coll.compare(a.title, b.title)) }));
  const recent = [...movies].sort((a, b) => b.added - a.added).slice(0, 24);

  // plano: salón a la izquierda, pasillo hacia la derecha y las salas a los dos lados del pasillo
  const k = Math.max(1, Math.ceil(rooms.length / 2));
  const salon = zone({ id: 'salon', kind: 'salon', name: 'Salón', sub: 'Novedades', theme: 'salon', x0: -5, x1: 5, z0: -5, z1: 5, frame: { cx: 0, cz: 0, rot: 0 } });
  const cx0 = 5.3, cx1 = 5.3 + k * 10.3 + .3;
  const corridor = zone({ id: 'pasillo', kind: 'corridor', name: 'Pasillo', sub: `${rooms.length} ${rooms.length === 1 ? 'sala' : 'salas'} por género`, theme: 'pasillo', x0: cx0, x1: cx1, z0: -2, z1: 2, frame: { cx: (cx0 + cx1) / 2, cz: 0, rot: 0 } });
  door(salon, 'e', 0); door(corridor, 'w', 0);
  rooms.forEach((r, i) => {
    const slot = Math.floor(i / 2), north = i % 2 === 0, x0 = 5.6 + slot * 10.3, x1 = x0 + 10, c = x0 + 5;
    const z = north ? { z0: -12.3, z1: -2.3 } : { z0: 2.3, z1: 12.3 };
    const zn = zone({ id: r.id, kind: 'room', name: r.name, sub: r.sub, theme: r.id, x0, x1, ...z, frame: { cx: c, cz: (z.z0 + z.z1) / 2, rot: north ? 0 : PI }, movies: r.movies });
    door(zn, north ? 's' : 'n', c); door(corridor, north ? 'n' : 's', c);
  });
  if (saved?.walls) for (const [id, col] of Object.entries(saved.walls)) S.wallMat[id]?.color.setHex(col);
  for (const z of S.zones) buildShell(z);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(cx1 + 6, 25.2), M(0x14121a, { roughness: 1 }));
  ceil.rotation.x = PI / 2; ceil.position.set((cx1 - 5.5) / 2, H, 0); scene.add(ceil);

  buildSalon(salon, recent);
  buildCorridor(corridor);
  for (const z of S.zones) if (z.kind === 'room') buildRoom(z);
  // las cajas de cada sala, todas de una vez (ver «carátulas en láminas»)
  S.stage = makeCanvas(CELL_W, CELL_H); S.stageTex = new THREE.Texture(S.stage);
  S.px = makeCanvas(1, 1); S.pxTex = new THREE.Texture(S.px);
  for (const z of S.zones) buildCaseInstances(z);

  // decoración: la guardada o la de serie de cada sala
  const list = saved?.decor || defaultDecor();
  for (const d of list) spawnDecor(d);

  // al empezar: en el salón, mirando a la tele y a la puerta del pasillo
  camera.position.set(-2.7, 1.6, 4.1);
  lookAt(1.8, 1.25, -2.4);
  S.zone = salon;
  setZone(salon);
  resize();
  ensureCovers(salon);
}

function zone(z) {
  z.doors = []; z.group = new THREE.Group();
  z.group.position.set(z.frame.cx, 0, z.frame.cz); z.group.rotation.y = z.frame.rot;
  S.scene.add(z.group);
  // lo que se ve desde fuera (el letrero de la puerta): no se oculta con la sala
  z.outside = new THREE.Group();
  z.outside.position.copy(z.group.position); z.outside.rotation.y = z.frame.rot;
  S.scene.add(z.outside);
  // suelo y paredes, en coordenadas del mundo: se ocultan con la sala
  z.shell = new THREE.Group();
  S.scene.add(z.shell);
  S.wallMat[z.id] = M(THEMES[z.theme].wall, { roughness: .92 });
  S.zones.push(z);
  return z;
}
function door(z, side, c, w = 2) { z.doors.push({ side, c, w }); }
const toWorld = (f, lx, lz) => [f.cx + lx * Math.cos(f.rot) + lz * Math.sin(f.rot), f.cz - lx * Math.sin(f.rot) + lz * Math.cos(f.rot)];
const toLocal = (f, x, z) => { const dx = x - f.cx, dz = z - f.cz; return [dx * Math.cos(f.rot) - dz * Math.sin(f.rot), dx * Math.sin(f.rot) + dz * Math.cos(f.rot)]; };
// (updateWorldMatrix con los padres: la sala ya está colocada en el plano, aunque aún no se haya dibujado nada)
function addRect(obj, pad = .05) { obj.updateWorldMatrix(true, true); const b = new THREE.Box3().setFromObject(obj); S.rects.push({ x0: b.min.x - pad, x1: b.max.x + pad, z0: b.min.z - pad, z1: b.max.z + pad }); }

/** Suelo, paredes (con los huecos de las puertas) y lo que se puede pisar de una zona */
function buildShell(z) {
  const T = THEMES[z.theme], scene = S.scene;
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(z.x1 - z.x0, z.z1 - z.z0), T.floor());
  fl.rotation.x = -PI / 2; fl.position.set((z.x0 + z.x1) / 2, 0, (z.z0 + z.z1) / 2); fl.userData = { kind: 'floor', zone: z };
  z.shell.add(fl); S.floors.push(fl);
  const wm = S.wallMat[z.id], j = S.jamb;
  const sides = {
    n: { a0: z.x0 - WT, a1: z.x1 + WT, fixed: z.z0 - WT / 2, along: 'x', mats: [j, j, j, j, wm, j] },
    s: { a0: z.x0 - WT, a1: z.x1 + WT, fixed: z.z1 + WT / 2, along: 'x', mats: [j, j, j, j, j, wm] },
    w: { a0: z.z0, a1: z.z1, fixed: z.x0 - WT / 2, along: 'z', mats: [wm, j, j, j, j, j] },
    e: { a0: z.z0, a1: z.z1, fixed: z.x1 + WT / 2, along: 'z', mats: [j, wm, j, j, j, j] },
  };
  for (const [side, d] of Object.entries(sides)) {
    const gaps = z.doors.filter(o => o.side === side).map(o => [o.c - o.w / 2, o.c + o.w / 2]).sort((a, b) => a[0] - b[0]);
    const seg = (a, b, y0, y1) => {
      if (b - a < .01) return;
      const len = b - a, mid = (a + b) / 2, h = y1 - y0;
      const m = new THREE.Mesh(new THREE.BoxGeometry(d.along === 'x' ? len : WT, h, d.along === 'x' ? WT : len), d.mats);
      m.position.set(d.along === 'x' ? mid : d.fixed, y0 + h / 2, d.along === 'x' ? d.fixed : mid);
      m.userData.kind = 'wall'; z.shell.add(m); S.walls.push(m);
    };
    let a = d.a0;
    for (const [g0, g1] of gaps) { seg(a, g0, 0, H); seg(g0, g1, 2.4, H); a = g1; }
    seg(a, d.a1, 0, H);
    // el suelo y el paso de cada puerta, una sola vez (desde el lado norte u oeste)
    for (const o of z.doors.filter(o => o.side === side && (side === 'n' || side === 'w'))) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(side === 'n' ? o.w : .3, side === 'n' ? .3 : o.w), S.jamb);
      p.rotation.x = -PI / 2;
      // el paso: casi todo el ancho de la puerta (y, al llegar torcido, move() empuja hacia el centro)
      const half = o.w / 2 - .18;
      if (side === 'n') { p.position.set(o.c, .001, z.z0 - .15); S.walkable.push({ x0: o.c - half, x1: o.c + half, z0: z.z0 - .8, z1: z.z0 + .5 }); S.doorways.push({ across: 'z', line: z.z0 - WT / 2, c: o.c, half }); }
      else { p.position.set(z.x0 - .15, .001, o.c); S.walkable.push({ x0: z.x0 - .8, x1: z.x0 + .5, z0: o.c - half, z1: o.c + half }); S.doorways.push({ across: 'x', line: z.x0 - WT / 2, c: o.c, half }); }
      z.shell.add(p);
    }
  }
  S.walkable.push({ x0: z.x0 + .3, x1: z.x1 - .3, z0: z.z0 + .3, z1: z.z1 - .3 });
  // luces de la zona (las de las salas, en sus coordenadas)
  for (const [color, lx, y, lz, intensity, flicker] of T.lights || []) {
    const [x, wz] = toWorld(z.frame, lx, lz);
    S.vlights.push({ zone: z, pos: new THREE.Vector3(x, y, wz), color, intensity, flicker, dist: 8 });
  }
}

// ---------- letreros
function sign(text, fontFn, color, w, h, k = 1.7, opts = {}) {
  const c = makeCanvas(1024, Math.max(64, Math.round(1024 * h / w))), g = c.getContext('2d');
  let s = c.height * .72; g.font = fontFn(s); while (g.measureText(text).width > c.width * .9 && s > 10) { s -= 4; g.font = fontFn(s); }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (opts.plate) { g.fillStyle = opts.plate; g.fillRect(0, 0, c.width, c.height); }
  g.shadowColor = color; g.shadowBlur = 40; g.fillStyle = color; g.fillText(text, c.width / 2, c.height * .54);
  g.shadowBlur = 12; g.fillStyle = opts.core || '#fff'; g.fillText(text, c.width / 2, c.height * .54);
  const mat = new THREE.MeshBasicMaterial({ map: canvasTex(c), transparent: !opts.plate, toneMapped: false, depthWrite: !!opts.plate, side: opts.double ? THREE.DoubleSide : THREE.FrontSide });
  mat.color.setScalar(k);
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
}
const put = (parent, mesh, x, y, z, ry = 0) => { mesh.position.set(x, y, z); mesh.rotation.y = ry; parent.add(mesh); return mesh; };

// ---------- cajas
const geoCache = {};
/** La caja de un formato, con las caras agrupadas en tres: cantos y trasera, lomo y portada (3 dibujados por caja) */
function caseGeo(fmt) {
  if (geoCache[fmt]) return geoCache[fmt];
  const f = FMT[fmt], g = new THREE.BoxGeometry(f.w * CASE_S, f.h * CASE_S, f.d * CASE_S);
  const idx = Array.from(g.index.array), face = i => idx.slice(i * 6, i * 6 + 6);
  g.setIndex([...face(0), ...face(2), ...face(3), ...face(5), ...face(1), ...face(4)]);
  g.clearGroups(); g.addGroup(0, 24, 0); g.addGroup(24, 6, 1); g.addGroup(30, 6, 2);
  return geoCache[fmt] = g;
}
const edgeMats = {};
const edgeMat = fmt => edgeMats[fmt] ||= fmt === 'vhs' ? M(0x1b1b20, { roughness: .7 }) : fmt === 'bd' ? M(0x1d4fb0, { roughness: .3, metalness: .1 }) : M(0x111111, { roughness: .35 });
const phMats = {};
/** Mientras no llega la carátula: un color de la sala */
function placeholder(zone) {
  if (phMats[zone.id]) return phMats[zone.id];
  const c = new THREE.Color(THEMES[zone.theme].wall).offsetHSL(0, 0, .12);
  return phMats[zone.id] = [M(c, { roughness: .5 }), M(c.clone().offsetHSL(0, 0, -.05), { roughness: .5 })];
}
function makeCase(m, zone) {
  const fmt = formatFor(m.year), ph = placeholder(zone);
  // en el estante se ve su copia en el grupo de la sala; esta caja suelta sólo aparece al cogerla
  // (y sigue sirviendo para saber qué hay bajo el ratón: el rayo no mira si algo está a la vista)
  const mesh = new THREE.Mesh(caseGeo(fmt), [edgeMat(fmt), ph[1], ph[0]]);
  mesh.visible = false;
  const c = { movie: m, fmt, mesh, zone, state: 'shelf', hov: 0, tex: null };
  mesh.userData = { kind: 'case', c };
  S.cases.push(c);
  return c;
}

// ---------- expositores
const UNIT_SPOTS = [
  { x: -3.4, z: -4.82, ry: 0 }, { x: 3.4, z: -4.82, ry: 0 },
  { x: -4.82, z: -2.9, ry: PI / 2 }, { x: 4.82, z: -2.9, ry: -PI / 2 },
  { x: -4.82, z: 0, ry: PI / 2 }, { x: 4.82, z: 0, ry: -PI / 2 },
  { x: -4.82, z: 2.9, ry: PI / 2 }, { x: 4.82, z: 2.9, ry: -PI / 2 },
];
function themeMats(theme) {
  const T = THEMES[theme];
  const [fc, fr, fm] = T.frame || [0x6b4a32, .6];
  return {
    frame: M(fc, { roughness: fr, metalness: fm || 0 }), panel: M(T.panel || 0x2e2119, { roughness: .9 }),
    neon: T.neon ? glow(T.neon, 1.15) : null, brass: T.brass ? M(0xb08a4a, { roughness: .35, metalness: .8 }) : null,
  };
}
/** Un expositor de videoclub (carátulas hacia fuera, un poco inclinadas); devuelve las que no han cabido */
function makeDisplay(zone, list, { x, z, ry }, width = 2.6, ledges = 4) {
  const T = themeMats(zone.theme), g = new THREE.Group();
  g.position.set(x, 0, z); g.rotation.y = ry; g.userData.kind = 'display';
  const depth = .34, top = .3 + ledges * .44 + .12;
  box(width, top, .04, T.panel, 0, top / 2, -depth / 2 + .02, g);
  box(.05, top, depth, T.frame, -width / 2, top / 2, 0, g); box(.05, top, depth, T.frame, width / 2, top / 2, 0, g);
  box(width + .05, .05, depth, T.frame, 0, top, 0, g);
  box(width, .3, depth, T.frame, 0, .15, 0, g);
  const lean = .2, ys = [];
  for (let L = 0; L < ledges; L++) {
    const y = .32 + (ledges - 1 - L) * .44; ys.push(y);
    box(width - .04, .02, .22, T.frame, 0, y, .03, g);
    box(width - .04, .045, .015, T.brass || T.frame, 0, y + .02, .135, g);
    if (T.neon) box(width - .04, .018, .018, T.neon, 0, y - .015, .145, g);
  }
  if (T.neon) { box(.02, top, .02, T.neon, -width / 2 + .03, top / 2, depth / 2, g); box(.02, top, .02, T.neon, width / 2 - .03, top / 2, depth / 2, g); }
  const usable = width - .12, gap = .035, per = Math.ceil(list.length / ledges);
  let i = 0;
  for (let L = 0; L < ledges && i < list.length; L++) {
    const row = []; let w = 0;
    while (i < list.length && row.length < Math.max(per, 1)) {
      const cw = FMT[formatFor(list[i].year)].w * CASE_S;
      if (w + cw + (row.length ? gap : 0) > usable) break;
      w += cw + (row.length ? gap : 0); row.push(list[i++]);
    }
    let cx = -w / 2;
    for (const m of row) {
      const c = makeCase(m, zone), f = FMT[c.fmt], cw = f.w * CASE_S, h = f.h * CASE_S, d = f.d * CASE_S;
      c.mesh.rotation.x = -lean;
      c.mesh.position.set(cx + cw / 2, ys[L] + .012 + h / 2 * Math.cos(lean), .115 - h / 2 * Math.sin(lean) - d / 2 * Math.cos(lean));
      g.add(c.mesh);
      c.home = { parent: g, pos: c.mesh.position.clone(), quat: c.mesh.quaternion.clone(), n: new THREE.Vector3(0, 0, 1).applyQuaternion(c.mesh.quaternion) };
      cx += cw + gap;
    }
  }
  mergeParts(g);
  zone.group.add(g); addRect(g); S.pickables.push(g);
  return list.slice(i);
}
/** Las piezas de un mueble (laterales, baldas, rebordes…), juntas en una malla por material: de ~17 dibujos a 3 o 4 */
function mergeParts(g) {
  const byMat = new Map();
  for (const m of g.children.slice()) {
    if (!m.isMesh || m.userData.kind || !m.geometry.index || Array.isArray(m.material)) continue;
    m.updateMatrix();
    const geo = m.geometry.clone().applyMatrix4(m.matrix);
    m.geometry.dispose(); g.remove(m);
    if (!byMat.has(m.material)) byMat.set(m.material, []);
    byMat.get(m.material).push(geo);
  }
  for (const [mat, geos] of byMat) {
    const out = new THREE.BufferGeometry(), names = ['position', 'normal', 'uv'], arrs = {}, idx = [];
    let base = 0;
    for (const n of names) arrs[n] = [];
    for (const geo of geos) {
      for (const n of names) arrs[n].push(...geo.getAttribute(n).array);
      for (const k of geo.index.array) idx.push(k + base);
      base += geo.getAttribute('position').count; geo.dispose();
    }
    out.setAttribute('position', new THREE.Float32BufferAttribute(arrs.position, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(arrs.normal, 3));
    out.setAttribute('uv', new THREE.Float32BufferAttribute(arrs.uv, 2));
    out.setIndex(idx);
    g.add(new THREE.Mesh(out, mat));
  }
}
/** Las películas de una sala, repartidas por sus expositores (los que hagan falta, hasta ocho) */
function fillDisplays(zone, list) {
  const units = clamp(Math.ceil(list.length / 24), Math.min(2, list.length), UNIT_SPOTS.length);
  let rest = list;
  for (let u = 0; u < UNIT_SPOTS.length && rest.length; u++) {
    const share = u < units ? Math.ceil(rest.length / (units - u)) : rest.length;
    const left = makeDisplay(zone, rest.slice(0, share), UNIT_SPOTS[u]);
    rest = left.concat(rest.slice(share));
  }
  zone.missing = rest.length;
}

// ---------- pantallas y reproductores
function makeScreen(zone, { w, h, x, y, z, ry = 0, kind = 'tv', name }) {
  const offMat = kind === 'projector' ? M(0xdedbd2, { roughness: .95 }) : M(0x050507, { roughness: .12, metalness: .4 });
  const onMat = new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), offMat);
  put(zone.group, mesh, x, y, z, ry);
  // la imagen (con su proporción) y, encima, rayas de VHS, «PLAY ►» y «Cargando…»
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
  pic.position.z = .002; pic.visible = false; mesh.add(pic);
  const oc = makeCanvas(512, Math.round(512 * h / w)), otex = canvasTex(oc);
  const osd = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: otex, transparent: true, toneMapped: false, depthWrite: false }));
  osd.position.z = .004; osd.visible = false; mesh.add(osd);
  const s = { zone, kind, w, h, mesh, pic, osd, oc, otex, onMat, offMat, name, source: null, osdT: 0 };
  mesh.userData = { kind: 'screen', s };
  S.screens.push(s); S.pickables.push(mesh);
  zone.screen = s;
  return s;
}
function faceTex(fmt) {
  const c = makeCanvas(256, 52), g = c.getContext('2d'), W = 256, Hh = 52;
  const gr = g.createLinearGradient(0, 0, 0, Hh); gr.addColorStop(0, fmt === 'vhs' ? '#2c2c31' : '#1d1d23'); gr.addColorStop(1, '#0b0b0f');
  g.fillStyle = gr; g.fillRect(0, 0, W, Hh);
  g.fillStyle = '#000';
  if (fmt === 'vhs') { g.fillRect(62, 12, 112, 17); g.fillStyle = '#2a2a2a'; g.fillRect(64, 14, 108, 3); }
  else { g.fillRect(12, 15, 118, 6); g.fillStyle = '#26262c'; g.fillRect(12, 21, 118, 1); }
  g.fillStyle = '#c9c9d2'; g.font = 'italic 800 11px "Segoe UI", sans-serif';
  g.fillText(fmt === 'vhs' ? 'VHS  HQ  ·  VIDEO' : fmt === 'dvd' ? 'DVD VIDEO' : 'Blu-ray Disc', 12, fmt === 'vhs' ? 44 : 40);
  if (fmt === 'bd') { g.fillStyle = '#2b6cff'; g.fillRect(0, Hh - 3, W, 3); }
  g.fillStyle = '#3d3d44'; for (let i = 0; i < 4; i++) g.fillRect(W - 102 + i * 13, 38, 9, 5);
  return canvasTex(c);
}
const faceTexs = {};
function makePlayer(zone, fmt, x, y, z, ry, accepts) {
  const grp = new THREE.Group(); grp.position.set(x, y, z); grp.rotation.y = ry;
  const side = M(0x17171c, { roughness: .4, metalness: .6 });
  faceTexs[fmt] ||= faceTex(fmt);
  grp.add(new THREE.Mesh(new THREE.BoxGeometry(.43, .085, .3), [side, side, side, side, M(0xffffff, { map: faceTexs[fmt], roughness: .45, metalness: .3 }), side]));
  const dc = makeCanvas(128, 34), dt = canvasTex(dc);
  const disp = new THREE.Mesh(new THREE.PlaneGeometry(.085, .022), new THREE.MeshBasicMaterial({ map: dt, toneMapped: false }));
  disp.position.set(.145, .012, .1505); grp.add(disp);
  zone.group.add(grp);
  const p = { zone, fmt, label: FMT[fmt].label, accepts, screen: zone.screen, group: grp, side, dc, dt, loaded: null, blink: 0 };
  grp.userData = { kind: 'player', p };
  S.players.push(p); S.pickables.push(grp);
  drawDisplay(p);
  return p;
}
function playerSet(zone, x, y, z, ry = 0, dx = .7) {
  makePlayer(zone, 'vhs', x - dx, y, z, ry, ['vhs']);
  makePlayer(zone, 'dvd', x, y, z, ry, ['dvd']);
  makePlayer(zone, 'bd', x + dx, y, z, ry, ['dvd', 'bd']);
}
const tc = t => { t = Math.max(0, Math.floor(t || 0)); return `${Math.floor(t / 3600)}:${String(Math.floor(t / 60) % 60).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
function drawDisplay(p) {
  const g = p.dc.getContext('2d'), col = p.fmt === 'vhs' ? '#62ffb4' : '#82d8ff';
  g.fillStyle = '#020604'; g.fillRect(0, 0, 128, 34);
  g.fillStyle = col; g.font = '26px "VC VT323", monospace'; g.textBaseline = 'middle';
  const st = S.playing?.player === p ? window.webPlayer?.state() : null;
  let txt;
  if (p.loaded) txt = st ? (st.loading ? 'LOAD' : st.paused ? 'PAUSA' : 'PLAY ' + tc(st.t).slice(-5)) : 'STOP';
  else txt = p.fmt === 'vhs' ? (p.blink % 2 ? '12:00' : '  :  ') : 'NO DISC';
  g.fillText(txt, 6, 18);
  p.dt.needsUpdate = true;
}

// ---------- zonas
function buildSalon(z, recent) {
  const g = z.group;
  const lamp = new THREE.Mesh(new THREE.CircleGeometry(.35, 32), glow(0xffd9a8, 1.3)); lamp.rotation.x = PI / 2; put(g, lamp, 0, H - .01, .4); lamp.rotation.x = PI / 2;
  const rugC = makeCanvas(512, 340), rg = rugC.getContext('2d');
  rg.fillStyle = '#5a1e2a'; rg.fillRect(0, 0, 512, 340); rg.strokeStyle = '#d9b46a'; rg.lineWidth = 10; rg.strokeRect(22, 22, 468, 296);
  rg.lineWidth = 3; rg.strokeRect(44, 44, 424, 252); rg.fillStyle = '#7a2a38'; rg.fillRect(60, 60, 392, 220);
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.3), M(0xffffff, { map: canvasTex(rugC), roughness: 1 }));
  rug.rotation.x = -PI / 2; rug.position.set(0, .004, .3); g.add(rug);
  const stand = box(2.6, .5, .45, M(0x3b2a20, { roughness: .55 }), 0, .25, -4.75, g); addRect(stand);
  box(2.34, 1.38, .06, M(0x0a0a0c, { roughness: .25, metalness: .5 }), 0, 1.6, -4.965, g);
  makeScreen(z, { w: 2.22, h: 1.25, x: 0, y: 1.6, z: -4.93, name: 'la tele del salón' });
  playerSet(z, 0, .5425, -4.68, 0, .62);
  const half = Math.ceil(recent.length / 2);
  makeDisplay(z, recent.slice(0, half), { x: -3.55, z: -4.82, ry: 0 }, 2.3);
  makeDisplay(z, recent.slice(half), { x: 3.55, z: -4.82, ry: 0 }, 2.3);
  put(g, sign('NOVEDADES', FONT.clasico, '#ffd9a8', 2.2, .42, 1.15, { plate: '#140d0a', core: '#ffe9cf' }), 0, 2.85, -4.99);
  put(g, sign('SALAS  ›', s => `${s}px "VC Monoton", sans-serif`, '#a855f7', 1.6, .42, 1.8), 4.98, 2.8, 0, -PI / 2);
}
function buildCorridor(z) {
  const g = z.group, len = z.x1 - z.x0;
  const lampM = glow(0xffd9a8, 1.25);
  for (let x = z.x0 + 2.5; x < z.x1 - 1; x += 5) {
    const l = new THREE.Mesh(new THREE.CircleGeometry(.22, 24), lampM); l.rotation.x = PI / 2;
    l.position.set(x - z.frame.cx, H - .01, 0); g.add(l);
    S.vlights.push({ zone: z, pos: new THREE.Vector3(x, 2.9, 0), color: 0xffd2a0, intensity: 14, dist: 6.5, corridor: true });
  }
  const end = sign('CineLocal', s => `${s}px "VC Monoton", sans-serif`, '#ec4899', 3, .7, 1.8);
  put(g, end, len / 2 - .01, 1.9, 0, -PI / 2);
}
function buildRoom(z) {
  const T = THEMES[z.theme], g = z.group, theme = z.theme;
  // pantalla y reproductores en la pared del fondo
  const kind = T.screen || 'tv';
  if (kind === 'tv') box(3.34, 1.92, .06, M(0x0a0a0c, { roughness: .25, metalness: .5 }), 0, 1.6, -4.965, g);
  makeScreen(z, { w: 3.2, h: 1.8, x: 0, y: 1.6, z: -4.93, kind, name: `${kind === 'projector' ? 'el proyector' : 'la pantalla'} de la sala de ${z.name.toLowerCase()}` });
  const con = box(3, .55, .5, M(kind === 'wall' ? 0x101016 : 0x221c18, { roughness: .4, metalness: kind === 'wall' ? .7 : .1 }), 0, .275, -4.72, g); addRect(con);
  playerSet(z, 0, .5925, -4.62);
  // letreros: dentro, sobre la pantalla; fuera, sobre la puerta (en el pasillo)
  const [col, k] = T.sign, [dcol, dk] = T.doorSign || T.sign;
  put(g, sign(z.name.toUpperCase(), FONT[theme], col, 3.2, .5, k), 0, 2.8, -4.99);
  put(z.outside, sign(z.name.toUpperCase(), FONT[theme], dcol, 2.8, .52, dk, theme === 'noir' ? { plate: '#0c0c0c', core: '#f3efe6' } : {}), 0, 2.8, 5.31);
  fillDisplays(z, z.movies);
  EXTRAS[theme]?.(z, g);
}

// lo que hace distinta a cada sala, además de colores, suelo y luces
const EXTRAS = {
  scifi(z, g) {
    const pink = glow(0xff2bd6, 1.5), cyan = glow(0x22e6ff, 1.5);
    box(9.9, .03, .03, cyan, 0, .06, -4.98, g); box(9.9, .03, .03, pink, 0, H - .06, -4.98, g);
    for (const x of [-4.98, 4.98]) { box(.03, .03, 9.9, cyan, x, .06, 0, g); box(.03, .03, 9.9, pink, x, H - .06, 0, g); }
    box(3.3, .025, .02, pink, 0, 2.52, -4.95, g); box(3.3, .025, .02, pink, 0, .68, -4.95, g);
    box(.025, 1.86, .02, cyan, -1.64, 1.6, -4.95, g); box(.025, 1.86, .02, cyan, 1.64, 1.6, -4.95, g);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(.32, .4, .85, 32), M(0x101018, { roughness: .3, metalness: .8 })); put(g, ped, -2.6, .425, .9);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.33, .015, 8, 48), cyan); ring.rotation.x = PI / 2; ring.position.set(-2.6, .86, .9); g.add(ring);
    const holo = new THREE.Mesh(new THREE.IcosahedronGeometry(.36, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x22e6ff).multiplyScalar(1.5), wireframe: true, toneMapped: false }));
    put(g, holo, -2.6, 1.45, .9); S.spin.push(holo); addRect(ped);
  },
  noir(z, g) {
    const wood = M(0x2b211b, { roughness: .5 });
    const tbl = new THREE.Group(); tbl.position.set(0, 0, 1.4);
    box(.7, .05, .6, wood, 0, 1.06, 0, tbl); for (const [a, b] of [[-.3, -.25], [.3, -.25], [-.3, .25], [.3, .25]]) box(.05, 1.04, .05, wood, a, .52, b, tbl);
    const proj = new THREE.Group(); proj.position.set(0, 1.21, 0);
    box(.3, .24, .42, M(0x2a2a2e, { roughness: .4, metalness: .6 }), 0, 0, 0, proj);
    for (const zz of [-.14, .14]) { const reel = new THREE.Mesh(new THREE.CylinderGeometry(.13, .13, .03, 24), M(0x444448, { metalness: .8, roughness: .3 })); reel.rotation.z = PI / 2; reel.position.set(0, .25, zz); proj.add(reel); }
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(.05, .06, .12, 20), M(0x111111, { metalness: .8, roughness: .2 })); lens.rotation.x = PI / 2; lens.position.set(0, 0, -.26); proj.add(lens);
    tbl.add(proj); g.add(tbl); addRect(tbl);
    const from = new THREE.Vector3(0, 1.21, 1.4 - .32), to = new THREE.Vector3(0, 1.6, -4.93), dir = to.clone().sub(from), len = dir.length();
    const cone = new THREE.ConeGeometry(1.75, len, 40, 1, true); cone.translate(0, -len / 2, 0);
    const beam = new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.copy(from); beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.normalize()); beam.visible = false; g.add(beam);
    z.screen.beam = beam;
  },
  terror(z, g) {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(.006, .006, .7, 6), M(0x111111)); put(g, cord, 0, H - .35, 0);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(.06, 16, 12), glow(0xff6a4a, 1.6)); put(g, bulb, 0, H - .72, 0);
    S.flicker.push({ m: bulb.material, base: bulb.material.color.clone() });
  },
  anim(z, g) {
    const cols = [0xff5d8f, 0xffd84d, 0x7ae582, 0x4cc9f0, 0xb388ff];
    cols.forEach((c, i) => {
      const m = M(c, { roughness: .6 });
      box(9.9, .07, .02, m, 0, 2.3 + i * .08, -4.985, g);
      for (const x of [-4.985, 4.985]) box(.02, .07, 9.9, m, x, 2.3 + i * .08, 0, g);
    });
  },
  accion(z, g) {
    const c = makeCanvas(256, 32), x = c.getContext('2d');
    x.fillStyle = '#f2c230'; x.fillRect(0, 0, 256, 32); x.fillStyle = '#111';
    for (let i = -2; i < 12; i++) { x.beginPath(); x.moveTo(i * 32, 32); x.lineTo(i * 32 + 16, 32); x.lineTo(i * 32 + 48, 0); x.lineTo(i * 32 + 32, 0); x.fill(); }
    const t = canvasTex(c, [8, 1]), m = M(0xffffff, { map: t, roughness: .7 });
    put(g, new THREE.Mesh(new THREE.PlaneGeometry(10, .25), m), 0, .125, -4.99);
    for (const [x, ry] of [[-4.99, PI / 2], [4.99, -PI / 2]]) put(g, new THREE.Mesh(new THREE.PlaneGeometry(10, .25), m), x, .125, 0, ry);
  },
  comedia(z, g) {
    const bm = glow(0xffe9a8, 1.5), geo = new THREE.SphereGeometry(.045, 10, 8);
    for (let i = 0; i < 24; i++) {
      const t = i / 23;
      put(g, new THREE.Mesh(geo, bm), -4.6 + t * 9.2, 2.95 - Math.abs(Math.sin(t * PI * 4)) * .18, -4.9);
      for (const x of [-4.9, 4.9]) put(g, new THREE.Mesh(geo, bm), x, 2.95 - Math.abs(Math.sin(t * PI * 4)) * .18, -4.6 + t * 9.2);
    }
  },
  clasico(z, g) {
    const tube = glow(0xf2f6ff, 1.3);
    for (const zz of [-2.6, 0, 2.6]) for (const xx of [-2.2, 2.2]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(1.4, .3), tube); p.rotation.x = PI / 2; p.position.set(xx, H - .01, zz); g.add(p); }
  },
};

// ---------------------------------------------------------------- carátulas (sólo las de las salas cercanas)
const COVER_W = 192;
function drawCover(g, W, Hh, m, fmt, img) {
  const r = mulberry(hash(m.id)), h = m.hue;
  if (img) {
    const s = Math.max(W / img.width, Hh / img.height), w = img.width * s, ih = img.height * s;
    g.drawImage(img, (W - w) / 2, (Hh - ih) / 2, w, ih);
  } else {
    const gr = g.createLinearGradient(0, 0, 0, Hh); gr.addColorStop(0, `hsl(${h},55%,45%)`); gr.addColorStop(1, `hsl(${(h + 50) % 360},55%,15%)`);
    g.fillStyle = gr; g.fillRect(0, 0, W, Hh);
    g.fillStyle = `hsla(${(h + 30) % 360},90%,85%,.85)`; g.beginPath(); g.arc(W * (.3 + r() * .4), Hh * .32, W * .16, 0, PI * 2); g.fill();
    const { size, lines } = fitLines(g, m.title.toUpperCase(), W - 24, 4, 34, FONT.clasico);
    g.font = FONT.clasico(size); g.textAlign = 'center'; g.fillStyle = '#fffaf0'; g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 6;
    lines.forEach((l, i) => g.fillText(l, W / 2, Hh * .62 + i * size * 1.05));
    g.shadowBlur = 0;
  }
  const band = fmt === 'bd' ? Hh * .085 : fmt === 'dvd' ? Hh * .065 : 0;
  if (fmt === 'bd') {
    const bg = g.createLinearGradient(0, 0, W, 0); bg.addColorStop(0, '#0b3a91'); bg.addColorStop(.5, '#2a6ae0'); bg.addColorStop(1, '#0b3a91');
    g.fillStyle = bg; g.fillRect(0, 0, W, band);
    g.fillStyle = '#fff'; g.font = `italic 700 ${Math.round(band * .5)}px "Segoe UI", sans-serif`; g.textAlign = 'center'; g.fillText('Blu-ray Disc', W / 2, band * .68);
  } else if (fmt === 'dvd') {
    g.fillStyle = '#000'; g.fillRect(0, 0, W, band);
    g.fillStyle = '#fff'; g.font = `italic 900 ${Math.round(band * .62)}px "Arial Black", sans-serif`; g.textAlign = 'left';
    g.fillText('DVD', 8, band * .76); const dw = g.measureText('DVD').width;
    g.font = `700 ${Math.round(band * .36)}px "Segoe UI", sans-serif`; g.fillText('VIDEO', 14 + dw, band * .72);
  } else if (fmt === 'vhs') {
    g.fillStyle = 'rgba(0,0,0,.85)'; g.fillRect(6, Hh - 28, 42, 20); g.fillStyle = '#fff'; g.font = 'italic 900 14px "Arial Black", sans-serif'; g.textAlign = 'center'; g.fillText('VHS', 27, Hh - 13);
  }
}
function drawSpine(g, W, Hh, m, fmt, bg) {
  g.fillStyle = bg; g.fillRect(0, 0, W, Hh);
  if (fmt === 'bd') { g.fillStyle = '#1f5fd1'; g.fillRect(0, 0, W, Hh * .12); }
  if (fmt === 'dvd') { g.fillStyle = '#000'; g.fillRect(0, 0, W, Hh * .1); }
  const light = (() => { const c = new THREE.Color(bg); return c.r * .3 + c.g * .59 + c.b * .11 > .55; })();
  g.save(); g.translate(W / 2, Hh * .55); g.rotate(PI / 2);
  g.fillStyle = light ? '#111' : '#f2f2f2'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = FONT.clasico(Math.round(W * .48));
  fillFit(g, m.title.toUpperCase(), 0, 0, Hh * .74);
  g.restore();
  if (m.year) { g.fillStyle = light ? '#111' : '#ddd'; g.font = `700 ${Math.round(W * .32)}px "Segoe UI", sans-serif`; g.textAlign = 'center'; g.fillText(String(m.year), W / 2, Hh - W * .4); }
}
let avgCv = null;
/** El color medio de la carátula, para el lomo (en un lienzo de memoria: leerlo no frena la tarjeta gráfica) */
function avgColor(img) {
  try {
    const g = (avgCv ||= makeCanvas(1, 1)).getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, 1, 1); const [r, gg, b] = g.getImageData(0, 0, 1, 1).data;
    return `rgb(${r * .7 | 0},${gg * .7 | 0},${b * .7 | 0})`;
  } catch { return '#222'; }
}
async function loadCover(c) {
  const m = c.movie, f = FMT[c.fmt];
  let img = null;
  if (m.poster) { try { img = await loadImg(tmdbSize(m.poster, 'w185')); } catch { img = null; } }
  if (!S || c.unloaded) return;
  const cc = makeCanvas(COVER_W, Math.round(COVER_W * f.h / f.w));
  drawCover(cc.getContext('2d'), cc.width, cc.height, m, c.fmt, img);
  const sw = Math.max(24, Math.round(384 * f.d / f.h)), sc = makeCanvas(sw, 384);
  drawSpine(sc.getContext('2d'), sw, 384, m, c.fmt, img ? avgColor(img) : `hsl(${m.hue},40%,22%)`);
  const ft = canvasTex(cc), st = canvasTex(sc), rough = c.fmt === 'vhs' ? .7 : .35;
  c.tex = [ft, st];
  c.mats = [M(0xffffff, { map: st, roughness: rough }), M(0xffffff, { map: ft, roughness: rough })];
  c.mesh.material = [edgeMat(c.fmt), c.mats[0], c.mats[1]];
}
function unloadCover(c) {
  c.unloaded = true;
  if (!c.tex) return;
  const ph = placeholder(c.zone);
  c.mesh.material = [edgeMat(c.fmt), ph[1], ph[0]];
  for (const t of c.tex) t.dispose(); for (const m of c.mats) m.dispose();
  c.tex = c.mats = null;
}
/** Carga las carátulas de una sala y suelta las de las que quedan lejos: sólo se guardan tres salas */
function ensureCovers(z) {
  if (!z || z.kind === 'corridor') return;
  const i = S.loaded.indexOf(z);
  if (i >= 0) { S.loaded.splice(i, 1); S.loaded.push(z); return; }
  S.loaded.push(z);
  while (S.loaded.length > 3) unloadPages(S.loaded.shift());
  loadPages(z);
}

// ---------- carátulas en láminas
// Antes cada caja era un objeto con dos texturas suyas: una sala llena eran cientos de dibujos y de texturas por
// fotograma. Ahora las cajas de una sala son una sola malla repetida (InstancedMesh) y sus carátulas y lomos van
// pintados en láminas grandes, de 59 en 59: unos pocos dibujos por sala. Cada caja lleva en tres atributos qué
// trozo de la lámina es su portada, su lomo y el color de sus cantos.
const CELL_CW = 160, CELL_SW = 26, CELL_W = CELL_CW + CELL_SW + 4, CELL_H = Math.ceil(CELL_CW * FMT.vhs.h / FMT.vhs.w) + 4;
const PAGE_W = 2048, PAGE_COLS = Math.floor(PAGE_W / CELL_W), PER_PAGE = PAGE_COLS * Math.floor(2048 / CELL_H) - 1; // la celda 0, para los colores de los cantos
const EDGE_HEX = { vhs: 0x1b1b20, dvd: 0x111111, bd: 0x1d4fb0 }, FMTS = ['vhs', 'dvd', 'bd'];
const coverH = fmt => Math.round(CELL_CW * FMT[fmt].h / FMT[fmt].w);
const cellXY = i => [(i % PAGE_COLS) * CELL_W, Math.floor(i / PAGE_COLS) * CELL_H];
const phColor = z => new THREE.Color(THEMES[z.theme].wall).offsetHSL(0, 0, .12);
let unitGeo = null;
/** Una caja de 1×1×1 (cada copia se escala a su formato) que sabe qué cara es cada una: 0 cantos, 1 lomo, 2 portada */
function caseUnitGeo() {
  if (unitGeo) return unitGeo;
  const g = new THREE.BoxGeometry(1, 1, 1), kind = new Float32Array(24);
  for (let v = 0; v < 24; v++) { const f = v >> 2; kind[v] = f === 4 ? 2 : f === 1 ? 1 : 0; } // caras: +x, -x, +y, -y, +z, -z
  g.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));
  return unitGeo = g;
}
function caseMat(map) {
  const m = new THREE.MeshLambertMaterial({ map });
  m.onBeforeCompile = sh => {
    sh.vertexShader = 'attribute float aKind;\nattribute vec4 aFront;\nattribute vec4 aSpine;\nattribute vec4 aEdge;\n' + sh.vertexShader.replace('#include <uv_vertex>',
      '#include <uv_vertex>\n\tvec4 vcR = aKind > 1.5 ? aFront : ( aKind > 0.5 ? aSpine : aEdge );\n\tvMapUv = vcR.xy + uv * vcR.zw;');
    // un nivel de detalle más del que tocaría: las carátulas son pequeñas y se miran de cerca, mejor nítidas
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', THREE.ShaderChunk.map_fragment.replace('texture2D( map, vMapUv )', 'texture2D( map, vMapUv, -0.7 )'));
  };
  m.customProgramCacheKey = () => 'vc-case';
  return m;
}
/** Mientras la sala no tiene sus láminas: todo del color de la sala */
function phTex(z) {
  if (z.phTex) return z.phTex;
  const h = phColor(z).getHex(), t = new THREE.DataTexture(new Uint8Array([h >> 16, h >> 8 & 255, h & 255, 255]), 1, 1);
  t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return z.phTex = t;
}
/** Un trozo de la lámina (en píxeles del lienzo) en coordenadas de textura, medio píxel hacia dentro */
const rectUV = (page, x, y, w, h) => [(x + .5) / PAGE_W, 1 - (y + h - .5) / page.h, (w - 1) / PAGE_W, (h - 1) / page.h];
function buildCaseInstances(z) {
  const list = S.cases.filter(c => c.zone === z);
  z.pages = [];
  for (let p = 0; p * PER_PAGE < list.length; p++) {
    const part = list.slice(p * PER_PAGE, (p + 1) * PER_PAGE), n = part.length;
    const page = { zone: z, h: Math.ceil((n + 1) / PAGE_COLS) * CELL_H, cases: part, tex: null, ready: false };
    const geo = caseUnitGeo().clone(), aF = new Float32Array(n * 4), aS = new Float32Array(n * 4), aE = new Float32Array(n * 4);
    part.forEach((c, i) => {
      const [x, y] = cellXY(i + 1), ch = coverH(c.fmt), k = FMTS.indexOf(c.fmt);
      aF.set(rectUV(page, x + 1, y + 1, CELL_CW, ch), i * 4);
      aS.set(rectUV(page, x + CELL_CW + 3, y + 1, CELL_SW, ch), i * 4);
      aE.set([(6 + k * 10) / PAGE_W, 1 - 6 / page.h, 0, 0], i * 4);
      c.inst = { page, i }; c.cell = [x, y];
    });
    geo.setAttribute('aFront', new THREE.InstancedBufferAttribute(aF, 4));
    geo.setAttribute('aSpine', new THREE.InstancedBufferAttribute(aS, 4));
    geo.setAttribute('aEdge', new THREE.InstancedBufferAttribute(aE, 4));
    const mesh = page.mesh = new THREE.InstancedMesh(geo, caseMat(phTex(z)), n);
    mesh.frustumCulled = false; // ya se ocultan con su sala
    z.shell.add(mesh);
    for (const c of part) instSet(c);
    z.pages.push(page);
  }
}
const _im = new THREE.Matrix4(), _is = new THREE.Matrix4(), HIDE = new THREE.Matrix4().makeScale(1e-6, 1e-6, 1e-6);
/** La copia de una caja, donde está su caja suelta (en su hueco, o asomando bajo el ratón) */
function instSet(c) {
  const { page, i } = c.inst, f = FMT[c.fmt];
  c.mesh.updateWorldMatrix(true, false);
  page.mesh.setMatrixAt(i, _im.copy(c.mesh.matrixWorld).multiply(_is.makeScale(f.w * CASE_S, f.h * CASE_S, f.d * CASE_S)));
  page.mesh.instanceMatrix.needsUpdate = true;
}
function instHide(c) { const { page, i } = c.inst; page.mesh.setMatrixAt(i, HIDE); page.mesh.instanceMatrix.needsUpdate = true; }
/** Las láminas de una sala: del color de la sala, y a la cola sus carátulas */
function loadPages(z) {
  const bg = '#' + phColor(z).getHexString();
  for (const page of z.pages || []) {
    if (page.tex) continue;
    const cv = makeCanvas(PAGE_W, page.h), g = cv.getContext('2d');
    g.fillStyle = bg; g.fillRect(0, 0, PAGE_W, page.h);
    FMTS.forEach((f, k) => { g.fillStyle = '#' + new THREE.Color(EDGE_HEX[f]).getHexString(); g.fillRect(2 + k * 10, 2, 8, 8); });
    page.tex = canvasTex(cv); page.tex.anisotropy = 8; page.ready = false;
    for (const c of page.cases) S.fetchQ.push({ c, page, tex: page.tex });
  }
}
function unloadPages(z) {
  for (const page of z.pages || []) {
    if (!page.tex) continue;
    page.mesh.material.map = phTex(z);
    page.tex.dispose(); page.tex = null; page.ready = false;
  }
  S.fetchQ = S.fetchQ.filter(it => it.page.zone !== z);
  S.readyQ = S.readyQ.filter(it => it.page.zone !== z);
}
/** Cada fotograma: pide imágenes (seis a la vez, ya decodificadas fuera del hilo principal) y pinta en las láminas
 *  las que han llegado, unos milisegundos como mucho, subiendo a la tarjeta gráfica sólo el trozo de cada una */
function pumpCovers() {
  const s = S;
  while (s.fetching < 6 && s.fetchQ.length) {
    const it = s.fetchQ.shift();
    if (it.page.tex !== it.tex) continue;
    s.fetching++;
    const m = it.c.movie;
    (m.poster ? loadImg(tmdbSize(m.poster, 'w185')).then(img => img.decode().then(() => img, () => img)) : Promise.resolve(null))
      .catch(() => null)
      .then(img => { s.fetching--; if (S === s && it.page.tex === it.tex) s.readyQ.push({ ...it, img }); });
  }
  if (!s.readyQ.length) return;
  const t0 = performance.now(), touched = new Set(), pos = new THREE.Vector2();
  while (s.readyQ.length && performance.now() - t0 < 3) {
    const it = s.readyQ.shift(), page = it.page;
    if (page.tex !== it.tex) continue;
    if (!page.ready) { s.renderer.initTexture(page.tex); page.mesh.material.map = page.tex; page.ready = true; } // la lámina entera, una vez
    drawCell(it.c, it.img, page.zone);
    const [x, y] = it.c.cell;
    page.tex.generateMipmaps = false; // las versiones reducidas, una sola vez al final
    s.renderer.copyTextureToTexture(pos.set(x, page.h - y - CELL_H), s.stageTex, page.tex);
    page.tex.generateMipmaps = true;
    touched.add(page);
  }
  for (const page of touched) {
    const g = s.px.getContext('2d'); g.fillStyle = '#' + phColor(page.zone).getHexString(); g.fillRect(0, 0, 1, 1);
    s.renderer.copyTextureToTexture(pos.set(0, page.h - 1), s.pxTex, page.tex); // un píxel de fondo, y con él se rehacen las reducidas
  }
}
function drawCell(c, img, z) {
  const g = S.stage.getContext('2d'), m = c.movie, ch = coverH(c.fmt);
  g.fillStyle = '#' + phColor(z).getHexString(); g.fillRect(0, 0, CELL_W, CELL_H);
  g.save(); g.translate(1, 1); g.beginPath(); g.rect(0, 0, CELL_CW, ch); g.clip(); drawCover(g, CELL_CW, ch, m, c.fmt, img); g.restore();
  g.save(); g.translate(CELL_CW + 3, 1); g.beginPath(); g.rect(0, 0, CELL_SW, ch); g.clip(); drawSpine(g, CELL_SW, ch, m, c.fmt, img ? avgColor(img) : `hsl(${m.hue},40%,22%)`); g.restore();
}

// ---------------------------------------------------------------- decoración
const DECOR = {
  sofa: { label: 'Sofá', r: .85, build() { const g = new THREE.Group(), m = M(0x3d4a5c, { roughness: .9 }); box(2, .42, .85, m, 0, .21, 0, g); box(2, .5, .2, m, 0, .62, -.33, g); box(.18, .62, .85, m, -.95, .31, 0, g); box(.18, .62, .85, m, .95, .31, 0, g); for (const x of [-.48, .48]) box(.9, .1, .62, M(0x4a5a70, { roughness: 1 }), x, .47, .08, g); return g; } },
  sillon: { label: 'Butaca', r: .45, build() { const g = new THREE.Group(), m = M(0x7a1f2b, { roughness: .85 }); box(.8, .4, .75, m, 0, .2, 0, g); box(.8, .58, .16, m, 0, .63, -.3, g); box(.13, .55, .75, m, -.37, .3, 0, g); box(.13, .55, .75, m, .37, .3, 0, g); return g; } },
  planta: { label: 'Planta', r: .3, build() { const g = new THREE.Group(); const pot = new THREE.Mesh(new THREE.CylinderGeometry(.2, .15, .38, 20), M(0xa0522d)); pot.position.y = .19; g.add(pot); const lm = M(0x2f7a3a, { roughness: .7 }); for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2, l = new THREE.Mesh(new THREE.ConeGeometry(.08, .85, 6), lm); l.position.set(Math.cos(a) * .07, .78, Math.sin(a) * .07); l.rotation.set(Math.sin(a) * .45, 0, -Math.cos(a) * .45); g.add(l); } return g; } },
  lampara: { label: 'Lámpara de pie', r: .25, build() { const g = new THREE.Group(), mt = M(0x222222, { metalness: .8, roughness: .3 }); const b = new THREE.Mesh(new THREE.CylinderGeometry(.18, .2, .03, 24), mt); b.position.y = .015; g.add(b); const p = new THREE.Mesh(new THREE.CylinderGeometry(.015, .015, 1.5, 8), mt); p.position.y = .76; g.add(p); const sh = new THREE.Mesh(new THREE.CylinderGeometry(.13, .24, .3, 24, 1, true), glow(0xffd29a, 1.25)); sh.material.side = THREE.DoubleSide; sh.position.y = 1.55; g.add(sh); return g; } },
  palomitas: { label: 'Palomitas', r: .38, build() { const g = new THREE.Group(), red = M(0xb3202a, { roughness: .5 }); box(.6, .72, .45, red, 0, .36, 0, g); box(.62, .06, .47, red, 0, 1.25, 0, g); const gl = new THREE.Mesh(new THREE.BoxGeometry(.56, .5, .41), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: .18, roughness: .05 })); gl.position.y = .97; g.add(gl); const pm = M(0xf6d77a, { roughness: .9 }), r = mulberry(7); for (let i = 0; i < 26; i++) { const k = new THREE.Mesh(new THREE.IcosahedronGeometry(.045, 0), pm); k.position.set((r() - .5) * .46, .76 + r() * .16, (r() - .5) * .32); g.add(k); } const s = sign('PALOMITAS', FONT.clasico, '#ffd34d', .55, .13, 1.4, { plate: '#b3202a', core: '#fff6d0' }); s.position.set(0, 1.35, .01); g.add(s); return g; } },
  neon: { label: 'Neón', r: .3, build() { const g = new THREE.Group(), mt = M(0x1a1a1a, { metalness: .7, roughness: .4 }); box(.04, 1.4, .04, mt, 0, .7, 0, g); box(.35, .03, .35, mt, 0, .015, 0, g); const s = sign('SESIÓN DOBLE', s => `${s}px "VC Monoton", sans-serif`, '#ff2bd6', 1.2, .4, 1.9, { double: true }); s.position.y = 1.6; g.add(s); return g; } },
  cartel: { label: 'Cartel', r: .35, build(d) {
    // un caballete: las patas de delante y el marco, inclinados hacia atrás, y la pata de atrás del suelo a lo alto del marco
    const g = new THREE.Group(), wd = M(0x3b2a20, { roughness: .6 }), lean = .2, f = new THREE.Group();
    f.rotation.x = -lean; g.add(f);
    box(.04, 1.7, .04, wd, -.36, .85, -.03, f); box(.04, 1.7, .04, wd, .36, .85, -.03, f);
    box(.8, 1.1, .03, wd, 0, 1.15, 0, f); box(.88, .03, .09, wd, 0, .585, .03, f);
    const top = new THREE.Vector3(0, 1.55, -.04).applyAxisAngle(new THREE.Vector3(1, 0, 0), -lean), foot = new THREE.Vector3(0, 0, top.z - .5);
    const dir = top.clone().sub(foot), leg = box(.04, dir.length(), .04, wd, 0, 0, 0, g);
    leg.position.copy(foot).addScaledVector(dir, .5); leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    const mat = M(0x222222, { roughness: .5 }), p = new THREE.Mesh(new THREE.PlaneGeometry(.72, 1.02), mat); p.position.set(0, 1.15, .017); f.add(p);
    const m = S.byId.get(d.m);
    if (m) {
      const done = img => { if (!S) return; const c = makeCanvas(256, 362); drawCover(c.getContext('2d'), 256, 362, m, 'none', img); const t = canvasTex(c); S.textures.push(t); mat.map = t; mat.color.set(0xffffff); mat.needsUpdate = true; };
      m.poster ? loadImg(tmdbSize(m.poster, 'w342')).then(done, () => done(null)) : done(null);
    }
    return g;
  } },
  globos: { label: 'Globos', r: .3, build() { const g = new THREE.Group(), cols = [0xff5d8f, 0xffd84d, 0x4cc9f0, 0x7ae582]; box(.12, .06, .12, M(0x444444), 0, .03, 0, g); cols.forEach((c, i) => { const a = i / cols.length * PI * 2, x = Math.cos(a) * .18, z = Math.sin(a) * .18, y = 1.7 + (i % 2) * .25; const s = new THREE.Mesh(new THREE.SphereGeometry(.17, 20, 16), M(c, { roughness: .25 })); s.scale.y = 1.15; s.position.set(x, y, z); g.add(s); const str = new THREE.Mesh(new THREE.CylinderGeometry(.003, .003, y - .2, 4), M(0xdddddd)); str.position.set(x / 2, (y - .2) / 2 + .05, z / 2); str.rotation.set(z * .5, 0, -x * .5); g.add(str); }); return g; } },
  barril: { label: 'Barril', r: .35, build(d) { const g = new THREE.Group(), cols = [0xb3202a, 0x1f5fd1, 0x2f6b3a]; const b = new THREE.Mesh(new THREE.CylinderGeometry(.29, .29, .88, 24), M(cols[Math.abs(Math.round((d.ry || 0) * 3)) % 3], { roughness: .5, metalness: .5 })); b.position.y = .44; g.add(b); for (const y of [.18, .7]) { const r = new THREE.Mesh(new THREE.TorusGeometry(.295, .015, 6, 32), M(0x222222, { metalness: .8, roughness: .4 })); r.rotation.x = PI / 2; r.position.y = y; g.add(r); } return g; } },
  velas: { label: 'Candelabro', r: .25, build() { const g = new THREE.Group(), mt = M(0x3a2a1a, { metalness: .7, roughness: .35 }); box(.3, .03, .3, mt, 0, .015, 0, g); const p = new THREE.Mesh(new THREE.CylinderGeometry(.025, .03, 1.1, 10), mt); p.position.y = .56; g.add(p); box(.5, .03, .05, mt, 0, 1.1, 0, g); for (const x of [-.22, 0, .22]) { const v = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, .18, 10), M(0xeee6d0)); v.position.set(x, 1.21, 0); g.add(v); const fl = new THREE.Mesh(new THREE.SphereGeometry(.022, 8, 6), glow(0xffb347, 2)); fl.scale.y = 1.8; fl.position.set(x, 1.33, 0); g.add(fl); S.flicker.push({ m: fl.material, base: fl.material.color.clone() }); } return g; } },
};
function defaultDecor() {
  const out = [];
  for (const z of S.zones) {
    if (z.kind === 'salon') out.push({ type: 'sofa', x: 0, z: 2.5, ry: PI }, { type: 'planta', x: -4.4, z: 4.4 }, { type: 'lampara', x: -4.4, z: 2.4 }, { type: 'palomitas', x: 4.3, z: 4.3, ry: -PI * .75 }, ...(S.movies[0] ? [{ type: 'cartel', x: 4.2, z: -2.9, ry: -PI / 2.6, m: [...S.movies].sort((a, b) => b.added - a.added)[0].id }] : []));
    else if (z.kind === 'corridor') { for (let x = z.x0 + 10.45; x < z.x1 - 1; x += 10.3) out.push({ type: 'planta', x: x - z.frame.cx, z: -1.6 }, { type: 'planta', x: x - z.frame.cx, z: 1.6 }); }
    else for (const d of THEMES[z.theme].decor || []) out.push({ ...d });
    for (const d of out) d.room ||= z.id;
  }
  return out;
}
function spawnDecor(d) {
  const D = DECOR[d.type], z = S.zones.find(o => o.id === d.room);
  if (!D || !z) return null;
  const g = D.build(d);
  const [x, wz] = toWorld(z.frame, d.x, d.z);
  g.position.set(x, 0, wz); g.rotation.y = (d.ry || 0) + z.frame.rot;
  g.userData = { kind: 'decor', type: d.type, r: D.r, m: d.m };
  S.scene.add(g); S.decor.push(g);
  return g;
}
function decorData() {
  return S.decor.map(o => {
    const z = zoneAt(o.position.x, o.position.z) || S.zones[0];
    const [x, lz] = toLocal(z.frame, o.position.x, o.position.z);
    return { type: o.userData.type, room: z.id, x: +x.toFixed(2), z: +lz.toFixed(2), ry: +(o.rotation.y - z.frame.rot).toFixed(3), ...(o.userData.m ? { m: o.userData.m } : {}) };
  });
}
function save() { S.dirty = true; clearTimeout(S.saveTimer); S.saveTimer = setTimeout(() => saveNow(S), 800); }
function saveNow(s) {
  s.dirty = false;
  const prev = S; S = s;
  const body = { decor: decorData(), walls: Object.fromEntries(Object.entries(s.wallMat).map(([k, m]) => [k, m.color.getHex()])) };
  S = prev;
  fetch('/api/videoclub', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'Content-Type': 'application/json', 'X-CineLocal': '1' }, body: JSON.stringify(body) })
    .then(r => { if (!r.ok && S === s) toast('No se pudo guardar la decoración'); }).catch(() => { if (S === s) toast('No se pudo guardar la decoración'); });
}

// ---------------------------------------------------------------- zonas, movimiento y colisiones
function zoneAt(x, z) { return S.zones.find(o => x >= o.x0 && x <= o.x1 && z >= o.z0 && z <= o.z1) || null; }
const R = .25;
function canStand(x, z, ox, oz) {
  if (!S.walkable.some(b => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1)) return false;
  if (S.rects.some(b => x > b.x0 - R && x < b.x1 + R && z > b.z0 - R && z < b.z1 + R)) return false;
  for (const o of S.decor) {
    if (S.placing?.obj === o) continue;
    const rr = o.userData.r + R, d = Math.hypot(x - o.position.x, z - o.position.z);
    if (d < rr && d < Math.hypot(ox - o.position.x, oz - o.position.z)) return false;
  }
  return true;
}
function lookAt(x, y, z) { const p = S.camera.position, dx = x - p.x, dy = y - p.y, dz = z - p.z; S.yaw = Math.atan2(-dx, -dz); S.pitch = Math.atan2(dy, Math.hypot(dx, dz)); }
function move(dt) {
  const k = S.keys, p = S.pad, pos = S.camera.position;
  let f = 0, s = 0, turn = 0;
  if (k.has('KeyW') || k.has('ArrowUp') || p.f) f += 1;
  if (k.has('KeyS') || k.has('ArrowDown') || p.b) f -= 1;
  if (k.has('KeyD') || p.r) s += 1;
  if (k.has('KeyA') || p.l) s -= 1;
  if (k.has('ArrowLeft')) turn += 1;
  if (k.has('ArrowRight')) turn -= 1;
  S.yaw += turn * dt * 1.9;
  if (f || s) {
    const n = Math.hypot(f, s), sp = ((k.has('ShiftLeft') || k.has('ShiftRight')) ? 5.5 : 2.8) * dt / n;
    const dx = (-Math.sin(S.yaw) * f + Math.cos(S.yaw) * s) * sp, dz = (-Math.cos(S.yaw) * f - Math.sin(S.yaw) * s) * sp;
    const okX = canStand(pos.x + dx, pos.z, pos.x, pos.z);
    if (okX) pos.x += dx;
    const okZ = canStand(pos.x, pos.z + dz, pos.x, pos.z);
    if (okZ) pos.z += dz;
    // contra el marco de una puerta: resbalar hacia el centro del hueco, como en cualquier juego
    if (!okX || !okZ) {
      for (const d of S.doorways) {
        const a = d.across, l = a === 'x' ? 'z' : 'x', step = a === 'x' ? dx : dz;
        if ((a === 'x' ? okX : okZ) || !step || Math.sign(d.line - pos[a]) !== Math.sign(step) || Math.abs(d.line - pos[a]) > 1.2) continue;
        const off = d.c - pos[l];
        if (Math.abs(off) > d.half + .9 || Math.abs(off) < .01) continue;
        const nudge = Math.sign(off) * Math.min(Math.abs(off), Math.abs(step) * 1.2);
        if (l === 'x' ? canStand(pos.x + nudge, pos.z, pos.x, pos.z) : canStand(pos.x, pos.z + nudge, pos.x, pos.z)) pos[l] += nudge;
        break;
      }
    }
  }
  S.camera.rotation.set(S.pitch, S.yaw, 0);
}
/** Ya dentro de una sala (no en el hueco de la puerta): su nombre, sus luces y sus carátulas */
function setZone(z) {
  S.zone = z;
  const { $ } = S;
  $('.vc-room-name').textContent = z.name;
  $('.vc-room-name').className = 'vc-room-name t-' + z.theme;
  $('.vc-room-sub').textContent = z.kind === 'room' ? `${z.sub} · ${z.movies.length} ${z.movies.length === 1 ? 'película' : 'películas'}${z.missing ? ` (${z.missing} no caben)` : ''}` : z.sub;
  if (S.deco) buildSwatches();
  updateVisibility();
  ensureCovers(z);
  ui();
}
/** Sólo se dibuja (y se mira con el ratón) lo que puede verse desde donde se está: la zona, el pasillo y,
 *  desde el pasillo, las salas cuya puerta queda cerca. Con cientos de cajas por sala es lo que más se nota. */
function updateVisibility() {
  const pos = S.camera.position, cur = S.zone;
  for (const z of S.zones) {
    let v;
    if (z === cur || z.kind === 'corridor') v = true;
    else if (z.kind === 'salon') v = cur.kind === 'corridor';
    else if (cur.kind === 'corridor') { const [x, wz] = toWorld(z.frame, 0, 5); v = Math.hypot(x - pos.x, wz - pos.z) < 11; }
    else v = false;
    z.group.visible = z.shell.visible = v;
  }
  for (const o of S.decor) { const z = zoneAt(o.position.x, o.position.z); o.visible = !z || z.group.visible || S.placing?.obj === o; }
}
const shown = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
/** Cuánto se está «dentro» de una sala (0 en la puerta, 1 a un metro): para pasar poco a poco a su ambiente */
function depthIn(z, x, wz) {
  if (!z || z.kind !== 'room') return 0;
  const [, lz] = toLocal(z.frame, x, wz);
  return clamp((5 - lz) / 1, 0, 1);
}
/** Las cuatro luces reales van a las de la zona en la que se está (y, junto a una puerta, a las de esa sala) */
function placeLights() {
  const pos = S.camera.position, z = S.zone;
  let pick;
  if (z.kind === 'corridor') {
    const near = S.vlights.filter(l => l.corridor).sort((a, b) => a.pos.distanceToSquared(pos) - b.pos.distanceToSquared(pos)).slice(0, 2);
    const room = S.zones.filter(o => o.kind === 'room').map(o => { const [x, wz] = toWorld(o.frame, 0, 5); return { o, d: Math.hypot(x - pos.x, wz - pos.z) }; }).sort((a, b) => a.d - b.d)[0];
    const extra = room && room.d < 4 ? S.vlights.filter(l => l.zone === room.o).slice(0, 2) : [];
    pick = near.concat(extra);
  } else pick = S.vlights.filter(l => l.zone === z);
  S.lightPool.forEach((L, i) => {
    const v = pick[i];
    if (!v) { L.intensity = 0; return; }
    L.position.copy(v.pos); L.color.setHex(v.color); L.distance = v.dist;
    L.intensity = v.flicker ? v.intensity * (Math.random() < .06 ? .15 : .85 + Math.random() * .15) : v.intensity;
  });
}

// ---------------------------------------------------------------- animaciones
const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
function animTo(obj, p1, q1, dur, done) {
  for (let i = S.anims.length - 1; i >= 0; i--) if (S.anims[i].obj === obj) S.anims.splice(i, 1);
  S.anims.push({ obj, p0: obj.position.clone(), q0: obj.quaternion.clone(), p1: p1.clone(), q1: q1.clone(), t: 0, dur, done });
}
function runAnims(dt) {
  for (const a of S.anims.slice()) {
    a.t = Math.min(1, a.t + dt / a.dur); const k = ease(a.t);
    a.obj.position.lerpVectors(a.p0, a.p1, k); a.obj.quaternion.slerpQuaternions(a.q0, a.q1, k);
    if (a.t >= 1) { S.anims.splice(S.anims.indexOf(a), 1); a.done?.(); }
  }
}

// ---------------------------------------------------------------- coger, meter, ver, expulsar
const HOLD_POS = new THREE.Vector3(.2, -.17, -.46), HOLD_Q = new THREE.Quaternion().setFromEuler(new THREE.Euler(.1, -.42, .04));
const SLOT_OUT = new THREE.Vector3(0, .012, .3), SLOT_IN = new THREE.Vector3(0, .012, .02), FLAT_Q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-PI / 2, 0, 0));

function pickUp(c) {
  if (S.held) returnCase(S.held);
  S.held = c; c.state = 'held'; c.mesh.visible = true; instHide(c);
  if (!c.tex) { c.unloaded = false; loadCover(c); }
  S.camera.attach(c.mesh); animTo(c.mesh, HOLD_POS, HOLD_Q, .45);
  ui();
}
function returnCase(c) {
  if (S.held === c) S.held = null;
  c.state = 'moving'; c.mesh.visible = true;
  c.home.parent.attach(c.mesh);
  animTo(c.mesh, c.home.pos, c.home.quat, .5, () => { c.state = 'shelf'; c.hov = 0; c.mesh.visible = false; instSet(c); unloadCover(c); });
  ui();
}
function usePlayer(p) {
  const held = S.held;
  if (held) {
    if (!p.accepts.includes(held.fmt)) { toast(`Este reproductor es de ${p.label}. «${held.movie.title}» está en ${FMT[held.fmt].label}: llévala a ${NEED[held.fmt]}.`); return; }
    if (p.loaded) { const old = p.loaded; if (S.playing?.player === p) stopPlayback(); p.loaded = null; returnCase(old); }
    S.held = null;
    insert(p, held);
    ui();
  } else if (p.loaded) eject(p);
  else toast(`Reproductor de ${p.label} vacío. Coge una película de los expositores y tráela aquí.`);
}
function insert(p, c) {
  c.state = 'moving'; p.group.attach(c.mesh);
  animTo(c.mesh, SLOT_OUT, FLAT_Q, .4, () => animTo(c.mesh, SLOT_IN, FLAT_Q, .28, () => {
    c.mesh.visible = false; c.state = 'player'; p.loaded = c; drawDisplay(p);
    startPlayback(p, c);
  }));
}
function eject(p) {
  const c = p.loaded; if (!c) return;
  if (S.playing?.player === p) stopPlayback();
  p.loaded = null;
  if (S.held) returnCase(S.held);
  c.mesh.visible = true; c.state = 'moving';
  animTo(c.mesh, SLOT_OUT, FLAT_Q, .3, () => { S.held = c; c.state = 'held'; S.camera.attach(c.mesh); animTo(c.mesh, HOLD_POS, HOLD_Q, .4); ui(); });
  drawDisplay(p); ui();
}

/** La película de verdad: el reproductor web incrustado, y su vídeo como imagen de la pantalla de la sala */
async function startPlayback(p, c) {
  if (S.playing) stopPlayback();
  const s = p.screen, token = S.playToken = (S.playToken || 0) + 1;
  S.playing = { player: p, screen: s, c, video: null, tex: null };
  s.mesh.material = s.onMat; s.osd.visible = true; s.osdT = 0;
  if (s.beam) s.beam.visible = true;
  ui();
  let r;
  try {
    const res = await fetch('/api/play', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CineLocal': '1' }, body: JSON.stringify({ itemId: c.movie.id, fromStart: false }) });
    r = await res.json().catch(() => null);
    if (!res.ok || !r?.ok) throw new Error(r?.error || `Error ${res.status}`);
  } catch (e) {
    if (S?.playToken === token) { toast(`No se puede reproducir: ${e.message}`); stopPlayback(); }
    return;
  }
  if (!S || S.playToken !== token) return;
  let base = 1;
  try { base = +localStorage.getItem('wp-volume') || 1; } catch { /* sin almacenamiento */ }
  window.webPlayer.open(r.playlist, r.prefs, () => { if (S?.playToken === token) playerClosed(); }, { embedded: true, onBack: backToRoom });
  const video = window.webPlayer.video();
  const tex = new THREE.VideoTexture(video);
  tex.colorSpace = THREE.SRGBColorSpace; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
  s.pic.material.map = tex; s.pic.material.needsUpdate = true;
  Object.assign(S.playing, { video, tex, base, lastUp: 0 });
  video.addEventListener('loadedmetadata', () => fitPicture(s, video));
  video.addEventListener('resize', () => fitPicture(s, video));
}
/** La imagen, con su proporción, dentro de la pantalla (bandas negras arriba y abajo o a los lados) */
function fitPicture(s, v) {
  if (!v.videoWidth) return;
  const va = v.videoWidth / v.videoHeight, sa = s.w / s.h;
  s.pic.scale.set(va > sa ? 1 : va / sa, va > sa ? sa / va : 1, 1);
}
function stopPlayback() {
  const P = S.playing; if (!P) return;
  S.playing = null; S.playToken = (S.playToken || 0) + 1;
  if (window.webPlayer?.isOpen()) window.webPlayer.close(true);
  if (S.revealed) backToRoom();
  const s = P.screen;
  s.mesh.material = s.offMat; s.pic.visible = false; s.osd.visible = false;
  if (P.tex) { s.pic.material.map = null; P.tex.dispose(); }
  if (s.beam) s.beam.visible = false;
  drawDisplay(P.player); ui();
}
/** El reproductor se ha cerrado solo (fin de la película, o desde su propio «Volver» si no estaba incrustado) */
function playerClosed() {
  const P = S?.playing; if (!P) return;
  S.playToken++;
  S.playing = null;
  if (S.revealed) backToRoom();
  const s = P.screen;
  s.mesh.material = s.offMat; s.pic.visible = false; s.osd.visible = false;
  if (P.tex) { s.pic.material.map = null; P.tex.dispose(); }
  if (s.beam) s.beam.visible = false;
  drawDisplay(P.player); ui();
}
/** Pantalla completa: el reproductor de siempre, con el mismo vídeo (sigue por donde iba) */
function reveal() {
  const P = S.playing; if (!P?.video) return;
  unlockMouse();
  P.video.volume = P.base;
  window.webPlayer.setEmbedded(false);
  S.revealed = true;
  if (!document.fullscreenElement) { S.fsMine = true; document.documentElement.requestFullscreen?.().catch(() => { S.fsMine = false; }); }
  S.$('.vc-tip').classList.add('hidden');
}
function backToRoom() {
  if (!S) return;
  window.webPlayer?.setEmbedded(true);
  S.revealed = false;
  if (S.fsMine && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  S.fsMine = false;
  S.$('.vc-scene').focus();
  lockMouse(); // si viene de un clic («Volver»); si no, con el siguiente clic en la escena
  ui();
}
function togglePause() { if (S.playing?.video) { window.webPlayer.toggle(); setTimeout(ui, 50); } }

/** Rayas y letreros de la tele: «Cargando…», «PLAY ►», pausa, y las líneas del VHS */
function drawOsd(s, dt) {
  const P = S.playing, st = window.webPlayer?.state();
  const g = s.oc.getContext('2d'), W = s.oc.width, Hh = s.oc.height, v = P.video;
  s.osdT += dt;
  g.clearRect(0, 0, W, Hh);
  const ready = v && v.readyState >= 2 && v.videoWidth;
  s.pic.visible = !!ready;
  if (!ready) {
    g.fillStyle = '#000'; g.fillRect(0, 0, W, Hh);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const { size, lines } = fitLines(g, P.c.movie.title, W - 60, 2, 40, FONT[s.zone.theme] || FONT.clasico);
    g.font = (FONT[s.zone.theme] || FONT.clasico)(size); g.fillStyle = '#fff';
    lines.forEach((l, i) => g.fillText(l, W / 2, Hh / 2 - (lines.length - 1) * size * .55 + i * size * 1.1 - 10));
    g.font = '600 16px "Segoe UI", sans-serif'; g.fillStyle = 'rgba(255,255,255,.65)';
    g.fillText(st?.error || 'Cargando…', W / 2, Hh / 2 + lines.length * size * .55 + 16);
  } else if (P.c.fmt === 'vhs') {
    g.fillStyle = 'rgba(0,0,0,.18)'; for (let y = 0; y < Hh; y += 3) g.fillRect(0, y, W, 1);
    const by = ((s.osdT * 37) % (Hh + 60)) - 30;
    g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(0, by, W, 10);
    g.fillStyle = 'rgba(255,255,255,.16)'; for (let i = 0; i < 30; i++) g.fillRect(Math.random() * W, by + Math.random() * 10, 2 + Math.random() * 9, 1);
    g.font = '30px "VC VT323", monospace'; g.textAlign = 'left'; g.textBaseline = 'top'; g.fillStyle = '#fff'; g.shadowColor = '#000'; g.shadowOffsetX = g.shadowOffsetY = 2;
    if (st?.paused) g.fillText('PAUSA ❚❚', 22, 18); else if (s.osdT < 4) g.fillText('PLAY ►', 22, 18);
    if (st?.paused || s.osdT < 4) { g.textAlign = 'right'; g.fillText(tc(st?.t), W - 22, Hh - 44); }
    g.shadowOffsetX = g.shadowOffsetY = 0;
  } else if (st?.paused) {
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 0, W, Hh);
    g.fillStyle = '#fff'; g.fillRect(W / 2 - 18, Hh / 2 - 22, 12, 44); g.fillRect(W / 2 + 6, Hh / 2 - 22, 12, 44);
  }
  s.otex.needsUpdate = true;
}

// ---------------------------------------------------------------- interfaz
const isTouch = () => matchMedia('(pointer: coarse)').matches;
function toast(msg) { if (!S) return; const el = S.$('.vc-toast'); el.textContent = msg; el.classList.remove('hidden'); S.toastT = 3.8; }
function ui() {
  if (!S) return;
  const { $ } = S, held = S.held;
  $('.vc-held').classList.toggle('hidden', !held);
  if (held) {
    const m = held.movie, img = $('.vc-held img');
    if (img.dataset.id !== m.id) { img.dataset.id = m.id; img.src = m.poster ? tmdbSize(m.poster, 'w342') : ''; img.classList.toggle('hidden', !m.poster); }
    img.alt = `Carátula de ${m.title}`;
    $('.vc-held-title').textContent = m.title;
    const pill = $('.vc-held .vc-pill'); pill.textContent = FMT[held.fmt].label; pill.className = 'vc-pill ' + held.fmt;
    $('.vc-held-meta').textContent = [m.year, m.director, m.runtime ? `${m.runtime} min` : ''].filter(Boolean).join(' · ');
    $('.vc-held-hint').textContent = `Llévala a ${NEED[held.fmt]}. El formato sale del año de estreno.`;
  }
  const P = S.playing, st = P && window.webPlayer?.state();
  $('.vc-now').classList.toggle('hidden', !P || S.revealed);
  if (P) {
    $('.vc-now-title').textContent = `${P.c.movie.title} (${FMT[P.c.fmt].label})`;
    $('.vc-now-where').textContent = `${!st || st.loading ? 'Cargando' : st.paused ? 'En pausa' : 'Reproduciendo'} en ${P.screen.name}${st?.d ? ` · ${tc(st.t)} de ${tc(st.d)}` : ''}`;
    $('[data-vc="pause"]').textContent = st?.paused ? 'Seguir' : 'Pausa';
  }
  let hint;
  if (S.deco) hint = S.placing ? (isTouch() ? 'Toca el suelo donde quieras dejarlo' : 'Muévelo con el ratón y haz clic para dejarlo · R gira · Supr lo quita · Esc cancela') : 'Elige algo para añadir, o haz clic en un mueble para moverlo';
  else if (S.lockable && !S.locked) hint = 'Haz clic en la escena para mirar con el ratón (Esc lo suelta)';
  else if (held) hint = `Llevas «${held.movie.title}» · busca ${NEED[held.fmt]}`;
  else if (P) hint = 'Clic en la pantalla, o F, para verla a pantalla completa';
  else if (S.zone?.kind === 'corridor') hint = 'Entra en una sala, o usa «Ir a…»';
  else hint = 'Coge una película de los expositores';
  $('.vc-hint').textContent = hint;
}
function describe(o) {
  const k = o.userData.kind;
  if (k === 'case') { const c = o.userData.c, m = c.movie; return `<b>${esc(m.title)}</b><span>${[m.year, esc(m.director), FMT[c.fmt].label].filter(Boolean).join(' · ')}</span>`; }
  if (k === 'player') { const p = o.userData.p, h = S.held; return `<b>Reproductor de ${p.label}</b><span>${p.loaded ? 'Tiene «' + esc(p.loaded.movie.title) + '» · clic para expulsarla' : h ? (p.accepts.includes(h.fmt) ? 'Clic para meter la película' : 'No lee ' + FMT[h.fmt].label) : 'Vacío'}</span>`; }
  if (k === 'screen') { const s = o.userData.s; return S.playing?.screen === s ? `<b>${esc(S.playing.c.movie.title)}</b><span>Clic para verla a pantalla completa</span>` : `<b>${esc(cap(s.name))}</b><span>Apagada</span>`; }
  if (k === 'display' && S.held) return '<b>Devolver aquí</b><span>Vuelve a su hueco</span>';
  return null;
}

// teletransporte
function gotoMenu(show) {
  const menu = S.$('.vc-goto-menu');
  if (show === undefined) show = menu.classList.contains('hidden');
  menu.classList.toggle('hidden', !show);
  if (!show) return;
  menu.innerHTML = S.zones.filter(z => z.kind !== 'corridor').map(z => `<button data-goto="${esc(z.id)}">${esc(z.name)}<span>${z.kind === 'room' ? z.movies.length : ''}</span></button>`).join('');
}
function goTo(id) {
  const z = S.zones.find(o => o.id === id); if (!z) return;
  const pos = S.camera.position;
  if (z.kind === 'salon') { pos.set(-2.7, 1.6, 4.1); lookAt(1.8, 1.25, -2.4); }
  else { const [x, wz] = toWorld(z.frame, 0, 3.6), [tx, tz] = toWorld(z.frame, 0, -4); pos.set(x, 1.6, wz); lookAt(tx, 1.4, tz); }
  setZone(z); gotoMenu(false);
}

// decorar
function buildCatalog() {
  const box2 = S.$('.vc-deco-items'); box2.innerHTML = '';
  for (const [type, D] of Object.entries(DECOR)) { const b = document.createElement('button'); b.className = 'vc-btn'; b.textContent = D.label; b.dataset.add = type; box2.appendChild(b); }
}
function buildSwatches() {
  const z = S.zone, T = THEMES[z.theme], box2 = S.$('.vc-sw'); box2.innerHTML = '';
  S.$('.vc-sw-lbl').textContent = `Paredes · ${z.name}`;
  for (const c of T.walls || []) {
    const b = document.createElement('button'); b.style.background = '#' + c.toString(16).padStart(6, '0'); b.setAttribute('aria-label', 'Color de pared'); b.dataset.wall = c;
    if (S.wallMat[z.id].color.getHex() === c) b.classList.add('on');
    box2.appendChild(b);
  }
}
function setDeco(on) {
  if (S.placing) cancelPlacing();
  S.deco = on; S.$('.vc-deco').classList.toggle('hidden', !on);
  const b = S.$('[data-vc="deco"]'); b.classList.toggle('on', on); b.textContent = on ? 'Decorando' : 'Decorar';
  if (on) { unlockMouse(); if (S.held) returnCase(S.held); buildSwatches(); S.$('.vc-help').classList.add('hidden'); }
  else lockMouse();
  S.$('.vc-tip').classList.add('hidden'); ui();
}
function setPlacing(p) { S.placing = p; S.$('[data-vc="rot"]').classList.toggle('hidden', !p); S.$('[data-vc="del"]').classList.toggle('hidden', !p); ui(); }
function addDecor(type) {
  if (S.placing) cancelPlacing();
  const pos = S.camera.position, ax = pos.x - Math.sin(S.yaw) * 2, az = pos.z - Math.cos(S.yaw) * 2;
  const z = zoneAt(ax, az) || S.zone, [x, lz] = toLocal(z.frame, ax, az);
  const d = { type, room: z.id, x, z: lz, ry: S.yaw + PI - z.frame.rot };
  if (type === 'cartel' && S.movies.length) { const pool = z.movies?.length ? z.movies : S.movies; d.m = pool[Math.floor(Math.random() * pool.length)].id; }
  setPlacing({ obj: spawnDecor(d), isNew: true });
}
function cancelPlacing() {
  const p = S.placing; if (!p) return;
  if (p.isNew) removePlacing(); else { p.obj.position.set(p.prev.x, 0, p.prev.z); p.obj.rotation.y = p.prev.ry; setPlacing(null); }
}
function removePlacing() { const p = S.placing; if (!p) return; S.scene.remove(p.obj); S.decor.splice(S.decor.indexOf(p.obj), 1); setPlacing(null); if (!p.isNew) save(); }
function resetZone() {
  const z = S.zone;
  if (S.placing) cancelPlacing();
  for (const o of S.decor.slice()) if (zoneAt(o.position.x, o.position.z) === z) { S.scene.remove(o); S.decor.splice(S.decor.indexOf(o), 1); }
  for (const d of defaultDecor().filter(d => d.room === z.id)) spawnDecor(d);
  S.wallMat[z.id].color.setHex(THEMES[z.theme].wall);
  buildSwatches(); save(); toast(`${z.name}: como venía.`);
}

// ---------------------------------------------------------------- ratón, toque y teclado
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function ndcFrom(cx, cy) { const r = S.$('.vc-scene').getBoundingClientRect(); ndc.set((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, S.camera); }
function pick(cx, cy) {
  ndcFrom(cx, cy); ray.far = 7;
  for (const h of ray.intersectObjects([...S.walls, ...S.pickables.filter(shown)], true)) {
    let o = h.object; while (o && !o.userData.kind) o = o.parent;
    if (!o) continue;
    const k = o.userData.kind;
    if (k === 'wall') return null;
    if (k === 'case' && o.userData.c.state !== 'shelf') continue;
    return o;
  }
  return null;
}
function pickDecor(cx, cy) {
  ndcFrom(cx, cy); ray.far = 12;
  for (const h of ray.intersectObjects([...S.walls, ...S.decor.filter(shown)], true)) {
    let o = h.object; while (o && !o.userData.kind) o = o.parent;
    if (!o || o.userData.kind === 'wall') return null;
    if (o.userData.kind === 'decor') return o;
  }
  return null;
}
function floorHit(cx, cy) { ndcFrom(cx, cy); ray.far = 30; const h = ray.intersectObjects([...S.walls, ...S.floors], false)[0]; return h && h.object.userData.kind === 'floor' ? h.point : null; }
function clickAt(cx, cy) {
  if (S.deco) {
    if (S.placing) {
      const p = floorHit(cx, cy);
      if (!p) { toast('Déjalo en el suelo de una sala.'); return; }
      S.placing.obj.position.set(p.x, 0, p.z); setPlacing(null); save();
    } else {
      const o = pickDecor(cx, cy);
      if (o) setPlacing({ obj: o, isNew: false, prev: { x: o.position.x, z: o.position.z, ry: o.rotation.y } });
    }
    return;
  }
  const o = pick(cx, cy); if (!o) return;
  const k = o.userData.kind;
  if (k === 'case') pickUp(o.userData.c);
  else if (k === 'player') usePlayer(o.userData.p);
  else if (k === 'screen') { const s = o.userData.s; if (S.playing?.screen === s) reveal(); else toast(`${cap(s.name)} está apagada. Mete una película en uno de sus reproductores.`); }
  else if (k === 'display' && S.held) returnCase(S.held);
}

function bindUi() {
  const { $, root } = S, canvas = $('.vc-scene');
  S.off = [];
  const on = (el, ev, fn, opt) => { el.addEventListener(ev, fn, opt); S.off.push(() => el.removeEventListener(ev, fn, opt)); };
  buildCatalog();
  if (isTouch()) {
    $('.vc-dpad').classList.remove('hidden');
    $('.vc-help-list').innerHTML = '<li>Arrastra para mirar · flechas de abajo para andar</li><li>Toca una carátula para cogerla</li><li>Toca un reproductor para meterla</li><li>Toca la pantalla para verla a pantalla completa</li>';
    for (const b of root.querySelectorAll('.vc-dpad button')) {
      const k = b.dataset.k;
      b.addEventListener('pointerdown', e => { e.preventDefault(); S.pad[k] = true; b.setPointerCapture(e.pointerId); });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => { S.pad[k] = false; });
    }
  }
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-vc], [data-add], [data-wall], [data-goto]');
    if (!b) return;
    if (b.dataset.add) return addDecor(b.dataset.add);
    if (b.dataset.wall) { S.wallMat[S.zone.id].color.setHex(+b.dataset.wall); buildSwatches(); save(); return; }
    if (b.dataset.goto) { goTo(b.dataset.goto); lockMouse(); return; }
    const a = b.dataset.vc;
    if (a === 'exit') close();
    else if (a === 'fs') reveal();
    else if (a === 'pause') togglePause();
    else if (a === 'eject') { if (S.playing) eject(S.playing.player); }
    else if (a === 'return') { if (S.held) returnCase(S.held); }
    else if (a === 'detail') { const id = S.held?.movie.id, ctx = S.ctx; if (id) { close(); ctx.openItem?.(id); } }
    else if (a === 'help-close') { $('.vc-help').classList.add('hidden'); lockMouse(); }
    else if (a === 'help') $('.vc-help').classList.toggle('hidden');
    else if (a === 'goto') gotoMenu();
    else if (a === 'deco') setDeco(!S.deco);
    else if (a === 'deco-done') setDeco(false);
    else if (a === 'reset') resetZone();
    else if (a === 'rot') { if (S.placing) S.placing.obj.rotation.y += PI / 8; }
    else if (a === 'del') removePlacing();
    if (S && a !== 'goto') gotoMenu(false);
  });
  // con ratón se mira como en un juego: el puntero queda capturado (Pointer Lock), se apunta con el centro de la
  // pantalla y Esc lo suelta. Decorando, y en pantallas táctiles, se sigue arrastrando para mirar.
  S.lockable = !isTouch() && typeof canvas.requestPointerLock === 'function';
  ui();
  on(document, 'pointerlockchange', () => {
    if (!S) return;
    const locked = document.pointerLockElement === canvas;
    if (S.locked && !locked) S.unlockT = performance.now();
    if (locked) S.lockT = performance.now();
    S.locked = locked; S.mouse = null;
    $('.vc-cross').classList.toggle('hidden', !locked);
    if (locked) $('.vc-help').classList.add('hidden');
    ui();
  });
  on(canvas, 'pointerdown', e => {
    canvas.focus(); gotoMenu(false);
    if (e.pointerType === 'mouse' && S.lockable && !S.deco) {
      if (S.locked) { if (e.button === 0) clickAt(innerWidth / 2, innerHeight / 2); }
      else lockMouse();
      return;
    }
    canvas.setPointerCapture(e.pointerId); S.drag = { x: e.clientX, y: e.clientY, moved: 0, id: e.pointerId };
  });
  on(canvas, 'pointermove', e => {
    if (S.locked) {
      // fuera los saltos imposibles: justo al capturar el ratón y los que llegan de golpe (más de 400 px en un evento)
      const mx = e.movementX, my = e.movementY;
      if (performance.now() - S.lockT < 120 || Math.abs(mx) > 400 || Math.abs(my) > 400) return;
      S.yaw -= mx * .0022; S.pitch = clamp(S.pitch - my * .0022, -1.25, 1.25);
      return;
    }
    if (e.pointerType === 'mouse') S.mouse = { x: e.clientX, y: e.clientY };
    const d = S.drag;
    if (d && e.pointerId === d.id) {
      const dx = e.clientX - d.x, dy = e.clientY - d.y; d.moved += Math.abs(dx) + Math.abs(dy); d.x = e.clientX; d.y = e.clientY;
      S.yaw -= dx * .0042; S.pitch = clamp(S.pitch - dy * .0042, -1.25, 1.25);
    }
  });
  on(canvas, 'pointerup', e => { if (S.drag && e.pointerId === S.drag.id && S.drag.moved <= 7) clickAt(e.clientX, e.clientY); S.drag = null; });
  on(canvas, 'pointercancel', () => { S.drag = null; });
  on(canvas, 'pointerleave', () => { S.mouse = null; });
  // teclado: todo para el videoclub (la app no se entera), salvo con el reproductor a la vista
  on(window, 'keydown', e => {
    if (!S || S.revealed) return;
    e.stopPropagation();
    if (e.target.closest?.('button') && (e.code === 'Space' || e.code === 'Enter')) return;
    if (S.deco && S.placing) {
      if (e.code === 'KeyR') { S.placing.obj.rotation.y += e.shiftKey ? -PI / 8 : PI / 8; return; }
      if (e.code === 'Delete' || e.code === 'Backspace') { removePlacing(); return; }
      if (e.code === 'Escape') { cancelPlacing(); return; }
    }
    if (e.code === 'Escape') {
      // la primera Esc suelta el ratón (lo hace el navegador; a veces la tecla llega también aquí y no debe contar)
      if (S.locked) { unlockMouse(); return; }
      if (performance.now() - (S.unlockT || 0) < 500) return;
      if (!S.$('.vc-goto-menu').classList.contains('hidden')) gotoMenu(false);
      else if (S.deco) setDeco(false);
      // con una película en marcha, salir la para: hay que pulsar Esc otra vez
      else if (S.playing && !(S.escUntil > performance.now())) { S.escUntil = performance.now() + 3000; toast('Al salir se para la película. Pulsa Esc otra vez para salir del videoclub.'); }
      else close();
      return;
    }
    if (e.code === 'KeyQ' && S.held) returnCase(S.held);
    if (e.code === 'KeyF' && S.playing) reveal();
    if (e.code === 'Space') { e.preventDefault(); togglePause(); }
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    S.keys.add(e.code);
  }, true);
  on(window, 'keyup', e => { if (S) S.keys.delete(e.code); }, true);
  on(window, 'blur', () => S?.keys.clear());
  on(window, 'resize', resize);
}
/** Captura el ratón para mirar con él (sólo desde un clic o una tecla: el navegador no deja hacerlo solo) */
function lockMouse() {
  if (!S?.lockable || S.deco || S.revealed || S.locked) return;
  // movimiento «en bruto» (sin la aceleración del sistema): en Windows, Chrome y Edge sin él mandan a veces un
  // salto enorme y falso que gira la cámara de golpe. Si el navegador no lo tiene, el normal (y el filtro de pointermove).
  const c = S.canvas, plain = () => { try { c.requestPointerLock()?.catch?.(() => {}); } catch { /* el navegador no quiere, de momento */ } };
  try {
    const p = c.requestPointerLock({ unadjustedMovement: true });
    p?.catch?.(e => { if (S && e?.name === 'NotSupportedError') plain(); });
  } catch { plain(); }
}
function unlockMouse() { if (S?.locked) document.exitPointerLock?.(); }
function resize() {
  if (!S) return;
  const w = innerWidth, h = innerHeight;
  S.renderer.setPixelRatio(S.scale);
  S.renderer.setSize(w, h, false); S.composer.setPixelRatio(S.scale); S.composer.setSize(w, h);
  S.camera.aspect = w / h; S.camera.updateProjectionMatrix();
}

/** Resolución automática: si un segundo seguido va por debajo de ~35 fps, se dibuja con menos píxeles
 *  (hasta un 70 %: menos ya se ve borroso); si va sobrado varios segundos, se vuelve a subir, sin pasar de lo que ya no aguantó */
function adapt(now) {
  const P = S.perf, gap = now - (P.prev ?? now); P.prev = now;
  if (gap > 250 || document.hidden) { P.n = 0; P.t = 0; return; } // pestaña en segundo plano o un tirón suelto
  P.n++; P.t += gap;
  if (P.t < 1000) return;
  const ms = P.t / P.n; P.n = 0; P.t = 0;
  let s = S.scale;
  if (ms > 28 && s > .71) { S.scaleMax = Math.min(S.scaleMax, s - .05); s = Math.max(.7, s - .1); P.good = 0; }
  else if (ms < 18 && s < S.scaleMax && ++P.good >= 4) { s = Math.min(S.scaleMax, s + .1); P.good = 0; }
  if (s !== S.scale) { S.scale = +s.toFixed(2); resize(); }
}

// ---------------------------------------------------------------- bucle
const C_BASE = new THREE.Color(0x08080c), fogTmp = new THREE.Color(), tmpV = new THREE.Vector3();
function frame(now) {
  if (!S) return;
  S.raf = requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - S.last) / 1000); S.last = now;
  const P = S.playing;
  // con el reproductor a la vista, aquí no se dibuja nada
  if (S.revealed) { if ((S.uiT = (S.uiT || 0) + dt) > .5) { S.uiT = 0; ui(); } return; }
  move(dt); runAnims(dt);
  const pos = S.camera.position, z = zoneAt(pos.x, pos.z);
  if (z && z !== S.zone) setZone(z);
  else if (S.zone.kind === 'corridor' && (S.visT = (S.visT || 0) + dt) > .25) { S.visT = 0; updateVisibility(); }
  adapt(now);
  placeLights();

  // ambiente de la sala: blanco y negro, brillo de los neones y niebla, poco a poco desde la puerta
  const T = THEMES[S.zone.theme], f = S.zone.kind === 'room' ? depthIn(S.zone, pos.x, pos.z) : 1;
  const gray = T.gray ? f : 0, vig = gray * .9 + (S.zone.theme === 'terror' ? .45 * f : 0), canvas = S.canvas;
  if (Math.abs(gray - (S.gray ?? -1)) > .004 || Math.abs(vig - (S.vig ?? -1)) > .004) {
    canvas.style.filter = gray > 0 ? `grayscale(${gray}) contrast(${1 + .12 * gray}) brightness(${1 - .04 * gray})` : '';
    S.$('.vc-grain').style.opacity = (gray * .16).toFixed(3); S.$('.vc-vignette').style.opacity = vig.toFixed(3);
    S.gray = gray; S.vig = vig;
  }
  S.bloom.strength = .3 + ((T.bloom ?? .3) - .3) * f;
  S.scene.fog.density = .01 + ((T.fog?.[1] ?? .01) - .01) * f;
  T.fogC ||= new THREE.Color(T.fog?.[0] ?? 0x08080c);
  fogTmp.copy(C_BASE).lerp(T.fogC, f); S.scene.fog.color.copy(fogTmp);

  // carátula bajo el ratón, que asoma; reproductor bajo el ratón, que se ilumina
  for (const c of S.cases) {
    if (c.state !== 'shelf') continue;
    const target = S.hover === c.mesh ? 1 : 0;
    if (!target && c.hov < .001) continue;
    c.hov += (target - c.hov) * Math.min(1, dt * 14);
    c.mesh.position.copy(c.home.pos).addScaledVector(c.home.n, c.hov * .06);
    instSet(c);
  }
  pumpCovers();
  for (const p of S.players) p.side.emissive.setHex(S.hover === p.group ? 0x2a2048 : 0x000000);
  const tip = S.$('.vc-tip');
  // con el ratón capturado se apunta con el centro de la pantalla
  // (sin capturar, un clic sólo captura el ratón: no se señala nada, para no dar a entender otra cosa)
  const mp = S.locked ? { x: innerWidth / 2, y: innerHeight / 2 } : S.lockable && !S.deco ? null : S.mouse;
  if (mp && !S.drag) {
    if (S.deco) {
      tip.classList.add('hidden'); S.hover = null;
      if (S.placing) { const p = floorHit(mp.x, mp.y); if (p) S.placing.obj.position.set(p.x, 0, p.z); canvas.style.cursor = 'grabbing'; }
      else canvas.style.cursor = pickDecor(mp.x, mp.y) ? 'grab' : 'default';
    } else if (now - (S.pickT || 0) > 60) {
      // lo que hay bajo el ratón, unas quince veces por segundo (no hace falta más y con muchas cajas cuesta)
      S.pickT = now;
      const o = pick(mp.x, mp.y), d = o && describe(o);
      S.hover = d ? o : null;
      if (d) { tip.innerHTML = d; tip.classList.remove('hidden'); tip.style.left = Math.min(mp.x + 16, innerWidth - 290) + 'px'; tip.style.top = (mp.y + 18) + 'px'; canvas.style.cursor = 'pointer'; }
      else { tip.classList.add('hidden'); canvas.style.cursor = S.lockable ? 'default' : 'grab'; }
    }
  } else if (!mp) { S.hover = null; tip.classList.add('hidden'); }

  // la película en la tele: la imagen del vídeo (unas 30 veces por segundo) y el sonido, más bajo cuanto más lejos
  if (P) {
    if (P.video && P.video.readyState >= 2 && P.video.videoWidth && now - P.lastUp > 33) { P.tex.needsUpdate = true; P.lastUp = now; if (!P.fitted) { fitPicture(P.screen, P.video); P.fitted = true; } }
    if ((P.osdAcc = (P.osdAcc || 0) + dt) > .08) { drawOsd(P.screen, P.osdAcc); P.osdAcc = 0; }
    if (P.video) {
      const sp = P.screen.mesh.getWorldPosition(tmpV);
      const att = S.zone === P.screen.zone ? clamp(1.25 - sp.distanceTo(pos) / 12, .25, 1) : .08;
      const vol = Math.round(P.base * att * 50) / 50;
      if (Math.abs(P.video.volume - vol) > .015) P.video.volume = vol;
    }
  }
  if ((S.blinkT = (S.blinkT || 0) + dt) > .5) { S.blinkT = 0; for (const p of S.players) { p.blink++; if (!p.loaded || S.playing?.player === p) drawDisplay(p); } if (P) ui(); }
  for (const h of S.spin) { h.rotation.y += dt * .6; h.rotation.x += dt * .25; }
  for (const { m, base } of S.flicker) m.color.copy(base).multiplyScalar(Math.random() < .05 ? .3 : .85 + Math.random() * .25);
  if (S.toastT > 0 && (S.toastT -= dt) <= 0) S.$('.vc-toast').classList.add('hidden');
  S.composer.render();
}

/** Para las pruebas automáticas: el estado de la visita en curso (null si está cerrado) */
export const state = () => S;
