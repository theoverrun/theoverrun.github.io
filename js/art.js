// The Overrun — art: themes, parallax backdrops, prerendered rooms and all the hand-inked drawing.
import { TILE } from './config.js';
import { T_SOLID, T_ONEWAY, T_SPIKE } from './world.js';
import { hash2, clamp } from './util.js';
import { corpMark } from './figure.js';

export const INK = '#1b1820';
let mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
export function setCanvasFactory(f) { mk = f; }
export function makeCanvas(w, h) { return mk(w, h); }

// ---------------------------------------------------------------- themes
// sky: gradient stops top->bottom. far/mid/near: parallax silhouette colours. fill: ground material.
export const THEMES = {
  // Every place is at night now: moonlight, fog, cold rim light and a few warm or coloured lights.
  // sky: top->bottom. far/mid/near: ruined skyline layers. ground: the near-black solid mass.
  // rim: moonlight edge colour (r,g,b). fog: fog colour (r,g,b). amb: colour grade. glow: window light.
  highway: { out: true, sky: ['#070b18', '#152440', '#2a4a5e', '#3d6670'], moon: { x: 0.73, y: 0.26, r: 54 }, far: '#2b4652', mid: '#1d3340', near: '#122230', ground: '#0a0d15', rim: '120,175,195', fog: '110,160,170', amb: '#28597a', glow: '255,190,110', bldg: 'city', particles: 'motes' },
  street: { out: true, sky: ['#0a0816', '#1f1a3c', '#3c3060', '#5c4a78'], moon: { x: 0.22, y: 0.24, r: 46 }, far: '#3a2f56', mid: '#2a2244', near: '#1a1630', ground: '#0c0a15', rim: '175,155,215', fog: '150,130,190', amb: '#4a3a80', glow: '255,200,130', bldg: 'houses', particles: 'leaves' },
  yard: { out: true, sky: ['#040d0c', '#0f2622', '#1f4a40', '#3a6a58'], moon: { x: 0.8, y: 0.22, r: 40 }, far: '#1f3e38', mid: '#15302b', near: '#0c201d', ground: '#070d0c', rim: '130,205,170', fog: '120,180,150', amb: '#1e6a52', glow: '160,255,210', bldg: 'junk', particles: 'motes' },
  roof: { out: true, sky: ['#03050e', '#0c1230', '#1f2c58', '#384878'], moon: { x: 0.7, y: 0.3, r: 72 }, far: '#223056', mid: '#172242', near: '#0d152c', ground: '#080a14', rim: '160,180,235', fog: '120,140,200', amb: '#2a3a8a', glow: '255,210,140', bldg: 'city', particles: 'motes' },
  tower: { out: true, sky: ['#08030a', '#200a16', '#481426', '#7a2a36'], moon: { x: 0.25, y: 0.2, r: 44, c: '#ffd6cc' }, far: '#3a1624', mid: '#28101a', near: '#170a10', ground: '#0d070a', rim: '235,120,115', fog: '170,80,90', amb: '#8a2030', glow: '255,90,70', bldg: 'city', particles: 'embers' },
  house: { out: false, wall: '#1b1622', paper: 'stripes', ground: '#0c0a10', rim: '215,180,145', fog: '120,100,90', amb: '#5a3a2a', glow: '255,200,130', particles: 'dust' },
  store: { out: false, wall: '#121b1b', paper: 'tiles', ground: '#090d0d', rim: '160,210,190', fog: '110,150,140', amb: '#1e5a4e', glow: '200,255,230', particles: 'dust' },
  basement: { out: false, wall: '#121016', paper: 'bricks', ground: '#09080c', rim: '210,150,95', fog: '90,80,70', amb: '#5a3a1e', glow: '255,170,90', particles: 'dust' },
  tunnel: { out: false, wall: '#0f1418', paper: 'concrete', ground: '#080b0e', rim: '125,165,180', fog: '100,130,140', amb: '#1e4a5a', glow: '255,200,120', particles: 'drip' },
  hangar: { out: false, wall: '#0c161a', paper: 'panels', ground: '#070d10', rim: '110,215,205', fog: '90,160,160', amb: '#145a5a', glow: '120,255,230', particles: 'motes' },
  lab: { out: false, wall: '#170c13', paper: 'panels', ground: '#0d070b', rim: '235,100,100', fog: '150,70,80', amb: '#7a1e2a', glow: '255,90,90', particles: 'embers' },
  shaft: { out: false, wall: '#0c0a10', paper: 'panels', ground: '#07060a', rim: '225,115,85', fog: '120,70,60', amb: '#6a2a1e', glow: '255,120,80', particles: 'drip' },
  // v2.15: the HQ is a survivors' camp out on a ruined street, not a building: a red-brown sky from fires across the city
  hq: { out: true, sky: ['#06040a', '#1a0c12', '#3a1a1c', '#5a2a22'], moon: { x: 0.82, y: 0.2, r: 34, c: '#e8d6c8' }, far: '#2a1a1e', mid: '#1c1216', near: '#120b0e', ground: '#0b0809', rim: '235,160,110', fog: '120,80,70', amb: '#6a2a1a', glow: '255,170,90', bldg: 'city', particles: 'embers' },
};

const rnd = (x, y, s = 0) => hash2(x | 0, y | 0, s);
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (f >= 0) { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; } else { r *= 1 + f; g *= 1 + f; b *= 1 + f; }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
export { shade };

// ---------------------------------------------------------------- generic ink helpers
export function wobLine(g, x1, y1, x2, y2, seed = 0, amt = 1.6, cont = false) {
  const n = Math.max(1, Math.round(Math.hypot(x2 - x1, y2 - y1) / 22));
  // v2.16: cont keeps one joined outline, so a box's fill actually fills
  if (cont) g.lineTo(x1, y1); else g.moveTo(x1, y1);
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const ox = i === n ? 0 : (rnd(x1 * 3 + i, y1 * 5, seed) - 0.5) * amt * 2;
    const oy = i === n ? 0 : (rnd(x1 * 7, y1 * 3 + i, seed + 1) - 0.5) * amt * 2;
    g.lineTo(x1 + (x2 - x1) * t + ox, y1 + (y2 - y1) * t + oy);
  }
}
export function inkRect(g, x, y, w, h, fill, lw = 3, seed = 0) {
  g.beginPath();
  wobLine(g, x, y, x + w, y, seed); wobLine(g, x + w, y, x + w, y + h, seed + 2, 1.6, true);
  wobLine(g, x + w, y + h, x, y + h, seed + 4, 1.6, true); wobLine(g, x, y + h, x, y, seed + 6, 1.6, true);
  g.closePath();
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (lw) { g.lineWidth = lw * 0.6; g.strokeStyle = INK; g.stroke(); }
}
export function roundRect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function grad(g, x0, y0, x1, y1, stops) { const gr = g.createLinearGradient(x0, y0, x1, y1); stops.forEach((c, i) => gr.addColorStop(i / (stops.length - 1), c)); return gr; }
function glossBox(g, x, y, w, h, col, r = 4, lw = 3) {
  roundRect(g, x, y, w, h, r);
  g.fillStyle = grad(g, x, y, x, y + h, [shade(col, 0.25), col, shade(col, -0.3)]); g.fill();
  g.lineWidth = lw * 0.6; g.strokeStyle = INK; g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.12)'; roundRect(g, x + 3, y + 3, w - 6, Math.min(6, h / 4), 2); g.fill();
}

// halftone dot pattern (comic shading)
let halftone = null;
export function halftonePattern(g) {
  if (!halftone) {
    halftone = mk(8, 8); const h = halftone.getContext('2d');
    h.fillStyle = 'rgba(0,0,0,0.22)'; h.beginPath(); h.arc(2, 2, 1.3, 0, 7); h.arc(6, 6, 1.3, 0, 7); h.fill();
  }
  return g.createPattern(halftone, 'repeat');
}

// ---------------------------------------------------------------- soft blur without ctx.filter
// (filter is missing on some school browsers): shrink, then scale back up with smoothing
export function blurred(src, amt) {
  if (amt <= 0.5) return src;
  const w0 = src.width, h0 = src.height;
  const f = mk(w0, h0), fg = f.getContext('2d');
  if (typeof fg.filter === 'string') { fg.filter = `blur(${amt}px)`; fg.drawImage(src, 0, 0); fg.filter = 'none'; return f; }
  const k = Math.max(1, amt * 1.6), w = src.width, h = src.height;
  const s = mk(Math.max(1, Math.ceil(w / k)), Math.max(1, Math.ceil(h / k))), sg = s.getContext('2d');
  sg.imageSmoothingEnabled = true; sg.drawImage(src, 0, 0, s.width, s.height);
  const o = mk(w, h), og = o.getContext('2d'); og.imageSmoothingEnabled = true; og.drawImage(s, 0, 0, w, h);
  return o;
}
const rgba = (c, a) => `rgba(${c},${a})`;
export { rgba };

// ---------------------------------------------------------------- sky + parallax
const bgCache = {};
export function backdrop(theme, VW, VH) {
  const key = theme + VW;
  if (bgCache[key]) return bgCache[key];
  const T = THEMES[theme];
  const sky = mk(VW, VH), g = sky.getContext('2d');
  g.fillStyle = grad(g, 0, 0, 0, VH, T.sky); g.fillRect(0, 0, VW, VH);
  // faint stars high up
  for (let i = 0; i < 90; i++) { const x = rnd(i, 1, 9) * VW, y = rnd(i, 2, 9) * VH * 0.45, r = rnd(i, 3, 9) * 1.1 + 0.3; g.fillStyle = `rgba(220,235,255,${0.15 + rnd(i, 4, 9) * 0.45})`; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  const M = T.moon;
  if (M) {
    const mx = M.x * VW, my = M.y * VH;
    const halo = g.createRadialGradient(mx, my, M.r * 0.8, mx, my, M.r * 6);
    halo.addColorStop(0, rgba(T.rim, 0.38)); halo.addColorStop(1, rgba(T.rim, 0));
    g.fillStyle = halo; g.fillRect(0, 0, VW, VH);
    g.fillStyle = M.c || '#e6f2f2'; g.beginPath(); g.arc(mx, my, M.r, 0, 7); g.fill();
    g.fillStyle = 'rgba(120,140,160,0.3)';
    for (const [a, b, r] of [[-0.32, -0.18, 0.21], [0.25, 0.28, 0.16], [0.36, -0.4, 0.1], [-0.1, 0.46, 0.09]]) { g.beginPath(); g.arc(mx + a * M.r, my + b * M.r, r * M.r, 0, 7); g.fill(); }
    // god rays falling from the moon
    g.save(); g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 8; i++) {
      const a = (M.x > 0.5 ? 1.85 : 0.75) + i * 0.12 + rnd(i, 1, 4) * 0.05;
      g.fillStyle = rgba(T.rim, 0.025 + rnd(i, 2, 4) * 0.03);
      g.beginPath(); g.moveTo(mx, my); g.lineTo(mx + Math.cos(a) * 1400, my + Math.sin(a) * 1400); g.lineTo(mx + Math.cos(a + 0.05) * 1400, my + Math.sin(a + 0.05) * 1400); g.fill();
    }
    g.restore();
  }
  // long thin cloud bands
  for (let i = 0; i < 7; i++) { const y = 50 + i * 36, x = rnd(i, 3, 3) * VW; g.fillStyle = rgba(T.fog, 0.06 + rnd(i, 4, 3) * 0.05); g.beginPath(); g.ellipse(x, y, 260 + rnd(i, 5, 3) * 220, 12 + rnd(i, 6, 3) * 10, 0, 0, 7); g.fill(); }
  // v2.28: a glow on the horizon in the area's own colour (the city burning and lit far off), and one
  // landmark per area far behind the skyline, so each outdoor area is recognisable at a glance
  { const hy = VH * 0.66, hg = g.createLinearGradient(0, hy - 140, 0, hy + 60); hg.addColorStop(0, rgba(T.glow || T.rim, 0)); hg.addColorStop(0.75, rgba(T.glow || T.rim, 0.16)); hg.addColorStop(1, rgba(T.glow || T.rim, 0.05)); g.fillStyle = hg; g.fillRect(0, hy - 140, VW, 200); }
  if (theme === 'highway') blimp(g, T, VW, VH);
  const layers = [
    { f: 0.1, col: T.far, base: 0.7, h: 0.5, blur: 4, seed: 1 },
    { f: 0.22, col: T.mid, base: 0.79, h: 0.45, blur: 2.4, seed: 2 },
    { f: 0.38, col: T.near, base: 0.88, h: 0.38, blur: 1.1, seed: 3 },
  ].map((L) => ({ ...L, c: skylineStrip(T, L, VH, theme) }));
  return (bgCache[key] = { sky, layers });
}


function blimp(g, T, VW, VH) {
  // a Korp airship drifting over the motorway, sweeping a searchlight
  const x = VW * 0.3, y = VH * 0.17, c = shade(T.far, 0.05);
  g.save(); g.globalCompositeOperation = 'lighter'; const sg = g.createLinearGradient(0, y + 20, 0, VH * 0.8); sg.addColorStop(0, 'rgba(230,245,255,0.16)'); sg.addColorStop(1, 'rgba(230,245,255,0)'); g.fillStyle = sg; g.beginPath(); g.moveTo(x - 6, y + 22); g.lineTo(x + 6, y + 22); g.lineTo(x + 170, VH * 0.8); g.lineTo(x + 40, VH * 0.8); g.fill(); g.restore();
  g.fillStyle = c; g.beginPath(); g.ellipse(x, y, 90, 24, 0, 0, 7); g.fill();
  g.beginPath(); g.moveTo(x - 84, y); g.lineTo(x - 112, y - 22); g.lineTo(x - 100, y); g.lineTo(x - 112, y + 22); g.fill();
  g.fillRect(x - 24, y + 20, 48, 10);
  g.fillStyle = 'rgba(255,90,80,0.55)'; g.fillRect(x - 60, y - 3, 120, 6);
  g.fillStyle = rgba(T.rim, 0.25); g.beginPath(); g.ellipse(x - 10, y - 14, 60, 6, 0, Math.PI, 0); g.fill();
  for (const lx of [x - 86, x + 86]) { g.fillStyle = '#ff5a4a'; g.beginPath(); g.arc(lx, y, 2.5, 0, 7); g.fill(); }
}
function landmark(g, theme, T, VW, VH, col) {
  const c = shade(col || T.far, 0.06), red = (x, y, r = 3) => { g.save(); g.globalCompositeOperation = 'lighter'; const gr = g.createRadialGradient(x, y, 0, x, y, r * 7); gr.addColorStop(0, 'rgba(255,60,50,0.55)'); gr.addColorStop(1, 'rgba(255,60,50,0)'); g.fillStyle = gr; g.fillRect(x - r * 7, y - r * 7, r * 14, r * 14); g.restore(); g.fillStyle = '#ff5a4a'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  g.save(); g.fillStyle = c; g.strokeStyle = c;
  if (theme === 'highway-old') {
    // a broken flyover far off, its middle span fallen
    const y = VH * 0.5; g.fillRect(VW * 0.05, y, VW * 0.3, 12); g.fillRect(VW * 0.47, y + 6, VW * 0.4, 12);
    for (const px of [0.1, 0.22, 0.32, 0.52, 0.66, 0.8]) g.fillRect(VW * px, y + 10, 14, VH * 0.3);
    g.beginPath(); g.moveTo(VW * 0.35, y); g.lineTo(VW * 0.39, y + 60); g.lineTo(VW * 0.37, y + 66); g.lineTo(VW * 0.33, y + 12); g.fill();
    for (const px of [0.06, 0.2, 0.55, 0.75]) { g.fillStyle = 'rgba(255,220,140,0.6)'; g.fillRect(VW * px, y - 4, 3, 3); g.fillStyle = c; }
  } else if (theme === 'street' || theme === 'hq') {
    // the Enlinement Korp tower over the city, with red lights up the spire
    const x = VW * (theme === 'hq' ? 0.3 : 0.62), base = VH * 0.75;
    g.beginPath(); g.moveTo(x - 46, base); g.lineTo(x - 30, VH * 0.22); g.lineTo(x - 8, VH * 0.16); g.lineTo(x - 3, VH * 0.04); g.lineTo(x + 3, VH * 0.04); g.lineTo(x + 8, VH * 0.16); g.lineTo(x + 30, VH * 0.22); g.lineTo(x + 46, base); g.fill();
    g.fillStyle = 'rgba(255,90,80,0.22)'; for (let yy = VH * 0.26; yy < base - 20; yy += 16) g.fillRect(x - 24, yy, 48, 3);
    red(x, VH * 0.04); red(x - 30, VH * 0.22, 2); red(x + 30, VH * 0.22, 2);
    // a searchlight sweeping the clouds from its top
    g.save(); g.globalCompositeOperation = 'lighter'; const sg = g.createLinearGradient(x, VH * 0.16, x - 300, -40); sg.addColorStop(0, 'rgba(255,230,200,0.12)'); sg.addColorStop(1, 'rgba(255,230,200,0)'); g.fillStyle = sg; g.beginPath(); g.moveTo(x - 4, VH * 0.16); g.lineTo(x - 360, -40); g.lineTo(x - 230, -40); g.lineTo(x + 4, VH * 0.16); g.fill(); g.restore();
  } else if (theme === 'yard') {
    // a tall scrapyard crane with a hanging magnet
    const x = VW * 0.28, base = VH * 0.75, top = VH * 0.2; g.lineWidth = 5;
    g.beginPath(); g.moveTo(x - 20, base); g.lineTo(x, top); g.lineTo(x + 20, base); g.stroke();
    g.lineWidth = 2; for (let yy = top + 30; yy < base; yy += 34) { g.beginPath(); g.moveTo(x - 20 * (yy - top) / (base - top), yy); g.lineTo(x + 20 * (yy + 34 - top) / (base - top), yy + 34); g.stroke(); }
    g.fillRect(x - 60, top - 6, 300, 8); g.lineWidth = 1.5; g.beginPath(); g.moveTo(x + 200, top); g.lineTo(x + 200, top + 120); g.stroke(); g.beginPath(); g.ellipse(x + 200, top + 126, 22, 8, 0, 0, 7); g.fill();
    red(x + 236, top - 4, 2.5);
  } else if (theme === 'roof') {
    // a huge Korp billboard on a far roof, its lamps still on
    const x = VW * 0.15, y = VH * 0.14; g.fillRect(x, y, 220, 90); g.fillRect(x + 30, y + 90, 8, 400); g.fillRect(x + 180, y + 90, 8, 400);
    g.fillStyle = rgba(T.rim, 0.16); g.fillRect(x + 8, y + 8, 204, 74); g.font = '30px Pop'; g.textAlign = 'center'; g.fillStyle = 'rgba(255,80,70,0.35)'; g.fillText('OBEY CURFEW', x + 110, y + 56); g.textAlign = 'left';
    g.save(); g.globalCompositeOperation = 'lighter'; for (const lx of [x + 40, x + 110, x + 180]) { const lg = g.createLinearGradient(0, y - 10, 0, y + 60); lg.addColorStop(0, 'rgba(255,240,200,0.14)'); lg.addColorStop(1, 'rgba(255,240,200,0)'); g.fillStyle = lg; g.beginPath(); g.moveTo(lx - 3, y - 10); g.lineTo(lx + 3, y - 10); g.lineTo(lx + 30, y + 60); g.lineTo(lx - 30, y + 60); g.fill(); } g.restore();
  } else if (theme === 'tower') {
    // the radio mast's big brother on the next hill, lights blinking up it
    const x = VW * 0.7, base = VH * 0.75, top = VH * 0.08; g.lineWidth = 3;
    g.beginPath(); g.moveTo(x - 28, base); g.lineTo(x, top); g.lineTo(x + 28, base); g.stroke();
    g.lineWidth = 1.2; for (let yy = top + 20; yy < base; yy += 24) { const k = (yy - top) / (base - top); g.beginPath(); g.moveTo(x - 28 * k, yy); g.lineTo(x + 28 * (k + 24 / (base - top)), yy + 24); g.moveTo(x + 28 * k, yy); g.lineTo(x - 28 * (k + 24 / (base - top)), yy + 24); g.stroke(); }
    for (let yy = top, k = 0; yy < base - 40; yy += 70, k++) red(x, yy, k ? 2 : 3);
  }
  g.restore();
}

// one wide ruined-skyline strip, blurred by its distance, with fog at its foot
function skylineStrip(T, L, VH, theme) {
  const W = 1536, c = mk(W, VH), g = c.getContext('2d');
  const base = VH * L.base;
  const kind = T.bldg;
  g.fillStyle = L.col;
  let x = 0, i = 0;
  while (x < W) {
    const bw = kind === 'houses' ? 80 + rnd(i, L.seed, 5) * 70 : 40 + rnd(i, L.seed, 5) * 90;
    const bh = VH * L.h * (0.3 + rnd(i, L.seed, 6) * 0.7);
    const top = base - bh;
    g.beginPath(); g.moveTo(x, base);
    if (kind === 'houses') {
      g.lineTo(x, top + 34); g.lineTo(x + bw * 0.5, top - 6 + rnd(i, 3, L.seed) * 10); g.lineTo(x + bw, top + 34 + (rnd(i, 4, L.seed) - 0.5) * 14); g.lineTo(x + bw, base); g.fill();
      if (rnd(i, 9, L.seed) > 0.45) g.fillRect(x + bw * 0.7, top + 2, 9, 30);
      if (rnd(i, 10, L.seed) > 0.7) { g.fillRect(x + bw * 0.2, top + 30, 3, -60); }
    } else if (kind === 'junk') {
      for (let k = 0; k <= 7; k++) g.lineTo(x + (bw / 7) * k, top + rnd(i, k, L.seed + 7) * bh * 0.6);
      g.lineTo(x + bw, base); g.fill();
      if (rnd(i, 3, L.seed) > 0.62) { g.fillRect(x + bw / 2 - 2, top - 70, 4, 80); g.fillRect(x + bw / 2 - 34, top - 70, 68, 4); g.fillRect(x + bw / 2 + 26, top - 66, 2, 34); }
    } else {
      // broken tower tops
      g.lineTo(x, top);
      const n = 3 + Math.floor(rnd(i, 7, L.seed) * 3);
      for (let k = 1; k <= n; k++) g.lineTo(x + (bw * k) / n, top + (rnd(i, k + 20, L.seed) - 0.3) * 26);
      g.lineTo(x + bw, base); g.fill();
      if (rnd(i, 31, L.seed) > 0.6) { g.fillRect(x + bw * 0.5, top - 40, 3, 42); g.fillRect(x + bw * 0.5 - 12, top - 36, 24, 2); }
    }
    // a few lit windows on the nearer layers
    // v2.28: lit windows: some whole floors still lit, most dark, bigger on the nearer layers; red lights on the
    // tall ones and the odd neon sign, so the city reads as a real place at night
    {
      const ws = L.seed === 3 ? [5, 7, 13, 17] : L.seed === 2 ? [3, 5, 10, 13] : [2, 3, 8, 10], al = L.seed === 1 ? 0.35 : L.seed === 2 ? 0.6 : 0.75;
      const busy = rnd(i, 50, L.seed);
      for (let wy = top + 12; wy < base - 10; wy += ws[3]) {
        const rowLit = rnd(i, wy, L.seed + 60) < busy * 0.35;
        for (let wx = x + 6; wx < x + bw - ws[0] - 4; wx += ws[2]) {
          const r = rnd(wx, wy, L.seed); if (!(rowLit ? r > 0.35 : r > 0.93)) continue;
          g.fillStyle = r > 0.97 ? `rgba(150,210,255,${al})` : r > 0.9 && rowLit ? rgba(T.rim, al * 0.8) : rgba(T.glow, al); g.fillRect(wx, wy, ws[0], ws[1]);
        }
      }
      g.fillStyle = L.col;
      if (L.seed > 1 && bh > VH * L.h * 0.7) { g.fillStyle = `rgba(255,70,60,${al})`; g.fillRect(x + bw / 2 - 2, top - 3, 4, 4); g.fillStyle = L.col; }
      if (L.seed === 3 && rnd(i, 70, 3) > 0.78 && bh > 80) { const nc = rnd(i, 71, 3) > 0.5 ? '255,80,170' : '80,230,255', sx = x + (rnd(i, 72, 3) > 0.5 ? 4 : bw - 14); g.fillStyle = `rgba(${nc},0.8)`; g.fillRect(sx, top + 20, 10, 44); g.fillStyle = `rgba(${nc},0.18)`; g.fillRect(sx - 8, top + 12, 26, 60); g.fillStyle = L.col; }
    }
    x += bw + 4; i++;
  }
  g.fillRect(0, base, W, VH - base);
  if (L.seed === 1) landmark(g, theme, T, W * 0.6, VH, L.col);
  const out = blurred(c, L.blur), og = out.getContext('2d');
  og.fillStyle = grad(og, 0, base - 100, 0, base + 24, [rgba(T.fog, 0), rgba(T.fog, 0.3)]); og.fillRect(0, base - 100, W, 124);
  return out;
}

export function drawBackdrop(g, theme, cam, VW, VH, quality) {
  const B = backdrop(theme, VW, VH);
  g.drawImage(B.sky, 0, 0);
  for (const L of B.layers) {
    if (quality === 'low' && L.f < 0.2) continue;
    const W = L.c.width;
    let ox = Math.round(-((cam.x * L.f) % W)); if (ox > 0) ox -= W;
    const oy = Math.round(clamp(-(cam.y % 1088) * L.f * 0.3, -60, 60));
    for (let x = ox; x < VW; x += W) g.drawImage(L.c, x, oy);
  }
}

// ---------------------------------------------------------------- fog + foreground layers (screen space)
const fogCache = {};
export function fogStrip(theme) {
  if (fogCache[theme]) return fogCache[theme];
  const T = THEMES[theme] || THEMES.highway;
  const W = 1280, H = 220, c = mk(W, H), g = c.getContext('2d');
  for (let i = 0; i < 46; i++) {
    const x = rnd(i, 1, 21) * W, y = H * (0.35 + rnd(i, 2, 21) * 0.55), rx = 90 + rnd(i, 3, 21) * 200, ry = 18 + rnd(i, 4, 21) * 40;
    const gr = g.createRadialGradient(x, y, 0, x, y, rx);
    gr.addColorStop(0, rgba(T.fog, 0.16 + rnd(i, 5, 21) * 0.12)); gr.addColorStop(1, rgba(T.fog, 0));
    g.save(); g.translate(x, y); g.scale(1, ry / rx); g.translate(-x, -y); g.fillStyle = gr; g.fillRect(x - rx, y - rx, rx * 2, rx * 2); g.restore();
    // wrap so the strip tiles
    if (x < rx) { g.save(); g.translate(x + W, y); g.scale(1, ry / rx); g.translate(-x - W, -y); const g2 = g.createRadialGradient(x + W, y, 0, x + W, y, rx); g2.addColorStop(0, rgba(T.fog, 0.2)); g2.addColorStop(1, rgba(T.fog, 0)); g.fillStyle = g2; g.fillRect(x + W - rx, y - rx, rx * 2, rx * 2); g.restore(); }
  }
  return (fogCache[theme] = c);
}

const fgCache = {};
export function foregroundStrip(theme, VH) {
  const key = theme + VH;
  if (fgCache[key]) return fgCache[key];
  const T = THEMES[theme] || THEMES.highway;
  const W = 1536, c = mk(W, VH), g = c.getContext('2d');
  const col = '#020306';
  g.fillStyle = col; g.strokeStyle = col;
  if (T.out) {
    // rubble and tall grass along the bottom
    g.beginPath(); g.moveTo(0, VH);
    for (let x = 0; x <= W; x += 16) g.lineTo(x, VH - 14 - rnd(x, 1, 3) * 26 - (Math.sin(x / 210) > 0.75 ? 40 : 0));
    g.lineTo(W, VH); g.fill();
    g.lineWidth = 3;
    for (let i = 0; i < 70; i++) { const x = rnd(i, 2, 3) * W, h = 26 + rnd(i, 3, 3) * 70; g.beginPath(); g.moveTo(x, VH); g.quadraticCurveTo(x + 6, VH - h * 0.6, x + (rnd(i, 4, 3) - 0.5) * 40, VH - h); g.stroke(); }
    // a sagging cable across the top now and then
    g.lineWidth = 2;
    for (let i = 0; i < 2; i++) { const x = 200 + i * 760; g.beginPath(); g.moveTo(x, -4); g.quadraticCurveTo(x + 220, 70, x + 460, -4); g.stroke(); }
  } else {
    // pipes and hanging cables along the top and bottom of indoor rooms
    for (let i = 0; i < 4; i++) { const x = i * 384 + rnd(i, 1, 5) * 200; g.lineWidth = 3; g.beginPath(); g.moveTo(x, -4); g.quadraticCurveTo(x + 70, 60 + rnd(i, 2, 5) * 50, x + 150, -4); g.stroke(); }
    g.fillRect(0, 0, W, 10);
    g.beginPath(); g.moveTo(0, VH); for (let x = 0; x <= W; x += 22) g.lineTo(x, VH - 8 - rnd(x, 3, 5) * 18); g.lineTo(W, VH); g.fill();
  }
  return (fgCache[key] = blurred(c, 3));
}

// ---------------------------------------------------------------- room prerender
const roomCache = new Map();
export function clearRoomCache() { roomCache.clear(); }

// Rooms are drawn once at screen scale and kept in a small cache (most recent last).
export function roomCanvas(world, room, scale = 1) {
  const key = world.kind + room.id + '@' + scale;
  let c = roomCache.get(key);
  if (c) { roomCache.delete(key); roomCache.set(key, c); return c; }
  c = buildRoom(world, room, scale);
  roomCache.set(key, c);
  while (roomCache.size > 6) roomCache.delete(roomCache.keys().next().value);
  return c;
}

// shared scratch canvases for the deco silhouette pass (reused so building a room stays cheap)
let decoLayer = null, rimLayer = null;
function scratch(c, w, h) {
  if (!c || c.width < w || c.height < h) c = mk(Math.max(w, c ? c.width : 0), Math.max(h, c ? c.height : 0));
  const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, w, h);
  return c;
}
// deco that carries its own light (neon, screens, lit windows) gets some colour back after it is darkened
const GLOWY = new Set(['sign', 'screens', 'window', 'logo', 'hqsign', 'rangesign', 'pump', 'graffiti']);

// draw a set of deco as night silhouettes: darkened, with a thin moonlit edge on the top-right
function decoPass(g, list, T, room, scale, cw, ch, dark) {
  if (!list.length) return;
  decoLayer = scratch(decoLayer, cw, ch); rimLayer = scratch(rimLayer, cw, ch);
  const lg = decoLayer.getContext('2d'); lg.setTransform(scale, 0, 0, scale, 0, 0);
  for (const d of list) drawDeco(lg, d, T, room);
  lg.setTransform(1, 0, 0, 1, 0, 0);
  const rg = rimLayer.getContext('2d');
  rg.drawImage(decoLayer, 0, 0); rg.globalCompositeOperation = 'source-in'; rg.fillStyle = rgba(T.rim, 0.85); rg.fillRect(0, 0, cw, ch);
  rg.globalCompositeOperation = 'source-over';
  // keep a faint copy of the colours for the deco that glows
  const glows = list.filter((d) => GLOWY.has(d.kind));
  lg.globalCompositeOperation = 'source-atop'; lg.fillStyle = `rgba(6,8,14,${dark})`; lg.fillRect(0, 0, cw, ch); lg.globalCompositeOperation = 'source-over';
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(rimLayer, 0, 0, cw, ch, 1.2 * scale, -1.6 * scale, cw, ch);
  g.drawImage(decoLayer, 0, 0, cw, ch, 0, 0, cw, ch);
  g.restore();
  if (glows.length) {
    g.save(); g.globalAlpha = 0.42; g.globalCompositeOperation = 'lighter';
    for (const d of glows) drawDeco(g, d, T, room);
    g.restore();
  }
}

function buildRoom(world, room, scale = 1) {
  const T = THEMES[room.theme] || THEMES.highway;
  const W = room.w * TILE, H = room.h * TILE;
  const cw = Math.ceil(W * scale), ch = Math.ceil(H * scale);
  const c = mk(cw, ch), g = c.getContext('2d');
  g.scale(scale, scale);
  g.lineJoin = 'round'; g.lineCap = 'round';
  const t = (x, y) => world.tile(room.gx + x, room.gy + y);
  const solid = (x, y) => (x < 0 || y < 0 || x >= room.w || y >= room.h) ? true : t(x, y) === T_SOLID;
  const seed = room.index * 13 + 1;

  // 1) interior back wall, or low ground fog outdoors so the floor sits inside the night
  if (!T.out) { drawWall(g, T, W, H, seed); roomScenery(g, room, T, solid, seed); }
  else {
    const hz = g.createLinearGradient(0, H - 300, 0, H);
    hz.addColorStop(0, rgba(T.fog, 0)); hz.addColorStop(1, rgba(T.fog, 0.16));
    g.fillStyle = hz; g.fillRect(0, H - 300, W, 300);
  }
  // 2) back deco as dim silhouettes
  decoPass(g, room.deco.filter((d) => BACK.has(d.kind)), T, room, scale, cw, ch, 0.8);
  decoLights(g, room.deco.filter((d) => d.kind === 'housefront' || d.kind === 'building' || d.kind === 'houses'), T);

  // 3) soft shadow on air tiles next to solids
  for (let y = 0; y < room.h; y++) for (let x = 0; x < room.w; x++) {
    if (solid(x, y)) continue;
    const px = x * TILE, py = y * TILE;
    if (solid(x, y - 1)) { const gr = g.createLinearGradient(0, py, 0, py + 26); gr.addColorStop(0, 'rgba(0,0,4,0.55)'); gr.addColorStop(1, 'rgba(0,0,4,0)'); g.fillStyle = gr; g.fillRect(px, py, TILE, 26); }
    if (solid(x - 1, y)) { const gr = g.createLinearGradient(px, 0, px + 16, 0); gr.addColorStop(0, 'rgba(0,0,4,0.4)'); gr.addColorStop(1, 'rgba(0,0,4,0)'); g.fillStyle = gr; g.fillRect(px, py, 16, TILE); }
    if (solid(x + 1, y)) { const gr = g.createLinearGradient(px + TILE, 0, px + TILE - 16, 0); gr.addColorStop(0, 'rgba(0,0,4,0.4)'); gr.addColorStop(1, 'rgba(0,0,4,0)'); g.fillStyle = gr; g.fillRect(px + TILE - 16, py, 16, TILE); }
  }

  // 4) the ground: near-black mass, a touch lighter right at the surface
  const depth = new Uint8Array(room.w * room.h);
  for (let y = 0; y < room.h; y++) for (let x = 0; x < room.w; x++) {
    if (!solid(x, y)) continue;
    let d = 4;
    for (let r = 1; r <= 3 && d === 4; r++) for (let j = -r; j <= r && d === 4; j++) for (let i = -r; i <= r; i++) { const xx = x + i, yy = y + j; if (xx >= 0 && yy >= 0 && xx < room.w && yy < room.h && !solid(xx, yy)) { d = r; break; } }
    depth[y * room.w + x] = d;
  }
  g.fillStyle = T.ground;
  for (let y = 0; y < room.h; y++) for (let x = 0; x < room.w; x++) if (solid(x, y)) g.fillRect(x * TILE - 0.5, y * TILE - 0.5, TILE + 1, TILE + 1);
  for (let y = 0; y < room.h; y++) for (let x = 0; x < room.w; x++) {
    if (!solid(x, y)) continue;
    const d = depth[y * room.w + x];
    if (d === 1) { g.fillStyle = rgba(T.rim, 0.07); g.fillRect(x * TILE, y * TILE, TILE, TILE); }
    else if (d === 2) { g.fillStyle = rgba(T.rim, 0.03); g.fillRect(x * TILE, y * TILE, TILE, TILE); }
    if (d <= 2) {
      // faint strata and stones
      const px = x * TILE, py = y * TILE;
      g.strokeStyle = rgba(T.rim, 0.05); g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(px, py + 11 + rnd(x, y, 3) * 6); g.lineTo(px + TILE, py + 12 + rnd(x + 1, y, 3) * 6); g.stroke();
      if (rnd(x, y, seed) > 0.6) { g.fillStyle = rgba(T.rim, 0.06); g.beginPath(); g.ellipse(px + rnd(x, y, 5) * 26 + 3, py + 18 + rnd(x, y, 6) * 10, 4 + rnd(x, y, 7) * 4, 2.5, 0, 0, 7); g.fill(); }
    }
  }

  // 5) surface edges: organic lumps on top, a moonlit rim, grass outdoors, faint side rims
  const grassy = T.out && room.theme !== 'roof' && room.theme !== 'tower';
  for (let y = 1; y < room.h; y++) for (let x = 0; x < room.w; x++) {
    if (!solid(x, y) || solid(x, y - 1)) continue;
    const px = x * TILE, py = y * TILE;
    const lump = (k) => -(rnd(x * 4 + k, y, seed + 9) * (T.out ? 3.6 : 1.6));
    // lumpy silhouette above the edge
    g.fillStyle = T.ground; g.beginPath(); g.moveTo(px, py + 2);
    const pts = [];
    for (let k = 0; k <= 4; k++) { const xx = px + k * 8, yy = py + (k === 0 || k === 4 ? lump(k === 4 ? 4 + 0 : 0) * 0.4 : lump(k)); pts.push([xx, yy]); g.lineTo(xx, yy); }
    g.lineTo(px + TILE, py + 2); g.closePath(); g.fill();
    // rim line along the top
    g.strokeStyle = rgba(T.rim, 0.62); g.lineWidth = 1.6; g.beginPath();
    pts.forEach(([xx, yy], k) => (k ? g.lineTo(xx, yy) : g.moveTo(xx, yy))); g.stroke();
    g.strokeStyle = rgba(T.rim, 0.14); g.lineWidth = 4; g.stroke();
    if (grassy) {
      g.strokeStyle = T.ground; g.lineWidth = 1.6;
      for (let k = 0; k < 5; k++) { const gx = px + 2 + k * 6.5 + rnd(x, k, 3) * 3, h = 3 + rnd(x, k, 6) * 8; g.beginPath(); g.moveTo(gx, py + 1); g.quadraticCurveTo(gx + 1, py - h * 0.6, gx - 2 + rnd(x, k, 5) * 4, py - h); g.stroke(); }
      g.strokeStyle = rgba(T.rim, 0.35); g.lineWidth = 0.8;
      for (let k = 0; k < 2; k++) { const gx = px + 5 + k * 14 + rnd(x, k, 8) * 4, h = 4 + rnd(x, k, 9) * 7; g.beginPath(); g.moveTo(gx, py); g.lineTo(gx + 1.5, py - h); g.stroke(); }
    }
    if (room.theme === 'highway' && rnd(x, y, 4) > 0.55) { g.fillStyle = 'rgba(255,220,130,0.18)'; g.fillRect(px + 6, py + 6, 14, 2); }
  }
  g.lineWidth = 1.2;
  for (let y = 0; y < room.h; y++) for (let x = 0; x < room.w; x++) {
    if (!solid(x, y)) continue;
    const px = x * TILE, py = y * TILE;
    if (x > 0 && !solid(x - 1, y)) { g.strokeStyle = rgba(T.rim, 0.14); g.beginPath(); g.moveTo(px + 0.5, py); g.lineTo(px + 0.5, py + TILE); g.stroke(); }
    if (x < room.w - 1 && !solid(x + 1, y)) { g.strokeStyle = rgba(T.rim, 0.24); g.beginPath(); g.moveTo(px + TILE - 0.5, py); g.lineTo(px + TILE - 0.5, py + TILE); g.stroke(); }
    if (y < room.h - 1 && !solid(x, y + 1)) { g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(px, py + TILE - 5, TILE, 5); }
  }

  // 6) one-way platforms and spikes
  for (let y = 0; y < room.h; y++) for (let x = 0; x < room.w; x++) {
    const tt = t(x, y), px = x * TILE, py = y * TILE;
    if (tt === T_ONEWAY) drawPlank(g, px, py, T, room.theme, t(x - 1, y) !== T_ONEWAY, t(x + 1, y) !== T_ONEWAY, x, y);
    else if (tt === T_SPIKE) drawSpikes(g, px, py, T);
  }
  // 6b) v2.26: finer detail, baked into the room once so it costs nothing per frame
  roomDetail(g, room, T, solid, seed);
  // 7) front deco as darker silhouettes
  decoPass(g, room.deco.filter((d) => !BACK.has(d.kind)), T, room, scale, cw, ch, 0.7);
  return c;
}

// v2.26: wet floors outside (puddles that catch the moonlight), dark drips under ledges, damp stains and
// cables indoors, and soft shadow where walls meet the floor. All very low contrast, so rooms stay dark and moody.

// v2.28: where a house front's windows go, and drawing them lit (warm or cold, a few dark) after the dark pass
function houseWins(d, x, y, w, h) {
  const out = [[x + w * 0.12, y + 66], [x + w * 0.66, y + 66]];
  if (h > 300) out.push([x + w * 0.12, y + 170], [x + w * 0.66, y + 170]);
  return out;
}
function houseRowWins(hx, hy, hw) { return [[hx + 20, hy + 30], [hx + hw - 56, hy + 30]]; }
function decoLights(g, list, T) {
  g.save();
  for (const d of list) {
    const x = d.x * TILE, y = d.y * TILE, w = d.w * TILE, h = d.h * TILE;
    let wins = [];
    if (d.kind === 'housefront') wins = houseWins(d, x, y, w, h).map(([wx, wy]) => [wx, wy, 52, 42]);
    else if (d.kind === 'houses') for (let k = 0; k < 3; k++) { const hx = x + 40 + k * (w / 3), hw = w / 3 - 80, hy = y + 60; for (const [wx, wy] of houseRowWins(hx, hy, hw)) wins.push([wx, wy, 36, 30]); wins.push([hx + hw / 2 - 4, hy + (h - 60) - 80, 8, 8]); }
    else if (d.kind === 'building') for (let wy = y + 14; wy < y + h - 20; wy += 34) for (let wx = x + 14; wx < x + w - 24; wx += 34) if (rnd(wx, wy) > 0.35) wins.push([wx, wy, 16, 18]);
    wins.forEach(([wx, wy, ww, wh], k) => {
      const r = rnd(wx | 0, wy | 0, 91); if (r < 0.25) return; // a dark window
      const c = r > 0.8 ? '150,200,255' : '255,190,110';
      g.globalCompositeOperation = 'source-over';
      const gr = g.createLinearGradient(0, wy, 0, wy + wh); gr.addColorStop(0, `rgba(${c},0.75)`); gr.addColorStop(1, `rgba(${c},0.45)`); g.fillStyle = gr;
      const inset = d.kind === 'housefront' ? 10 : 0, win2 = d.kind === 'houses'; g.fillRect(wx + inset, wy, ww - inset * 2, wh);
      if (d.kind === 'housefront' || (win2 && ww > 10)) { g.fillStyle = 'rgba(14,12,20,0.85)'; g.fillRect(wx + ww / 2 - 1.5, wy, 3, wh); g.fillRect(wx + inset, wy + wh / 2 - 1.5, ww - inset * 2, 3); if (r > 0.55) { g.fillStyle = 'rgba(10,8,14,0.7)'; g.beginPath(); g.arc(wx + ww * 0.62, wy + wh * 0.55, 6, 0, 7); g.fill(); g.fillRect(wx + ww * 0.62 - 7, wy + wh * 0.62, 14, wh * 0.38); } }
      g.globalCompositeOperation = 'lighter';
      const cx = wx + ww / 2, cy = wy + wh / 2, R = Math.max(ww, wh) * 1.6, hg = g.createRadialGradient(cx, cy, 0, cx, cy, R); hg.addColorStop(0, `rgba(${c},0.22)`); hg.addColorStop(1, `rgba(${c},0)`); g.fillStyle = hg; g.fillRect(cx - R, cy - R, R * 2, R * 2);
      if (d.kind === 'housefront') { g.fillStyle = `rgba(${c},0.1)`; g.beginPath(); g.moveTo(wx, wy + wh + 6); g.lineTo(wx + ww, wy + wh + 6); g.lineTo(wx + ww + 18, wy + wh + 70); g.lineTo(wx - 18, wy + wh + 70); g.fill(); }
    });
  }
  g.restore();
}
function roomDetail(g, room, T, solid, seed) {
  const W = room.w, H = room.h, rim = (a) => rgba(T.rim, a);
  g.save();
  // floors: find each run of walkable surface
  for (let y = 1; y < H; y++) {
    let x = 0;
    while (x < W) {
      if (!(solid(x, y) && !solid(x, y - 1))) { x++; continue; }
      let x1 = x; while (x1 < W && solid(x1, y) && !solid(x1, y - 1)) x1++;
      const n = x1 - x, py = y * TILE;
      // a soft shadow where a floor meets a wall at either end
      for (const [ex, dir] of [[x, 1], [x1, -1]]) if (solid(ex - (dir > 0 ? 1 : 0), y - 1)) { const gx = ex * TILE, gr = g.createLinearGradient(gx, 0, gx + dir * 40, 0); gr.addColorStop(0, 'rgba(0,0,6,0.45)'); gr.addColorStop(1, 'rgba(0,0,6,0)'); g.fillStyle = gr; g.fillRect(Math.min(gx, gx + dir * 40), py - 40, 40, 40); }
      if (T.out && room.theme !== 'tower') {
        // puddles: a dark oval with a thin streak of reflected moonlight
        for (let k = x; k < x1 - 1; k += 3) {
          if (rnd(k, y, seed + 31) > 0.34) continue;
          const cx = (k + 0.5 + rnd(k, y, seed + 32)) * TILE, w = 16 + rnd(k, y, seed + 33) * 30;
          g.fillStyle = rgba(T.rim, 0.1); g.beginPath(); g.ellipse(cx, py - 0.6, w / 2 + 2, 3.2, 0, 0, 7); g.fill();
          g.fillStyle = 'rgba(6,9,18,0.9)'; g.beginPath(); g.ellipse(cx, py - 0.4, w / 2, 2.4, 0, 0, 7); g.fill();
          g.strokeStyle = rim(0.55); g.lineWidth = 1.2; g.beginPath(); g.moveTo(cx - w * 0.32, py - 0.8); g.lineTo(cx + w * 0.1, py - 0.8); g.stroke();
          g.strokeStyle = rim(0.25); g.beginPath(); g.moveTo(cx + w * 0.16, py + 0.2); g.lineTo(cx + w * 0.36, py + 0.2); g.stroke();
        }
        // litter: bits of paper and cans caught at the edges
        for (let k = x; k < x1; k++) if (rnd(k, y, seed + 41) > 0.86) { const lx = (k + rnd(k, y, seed + 42)) * TILE; g.fillStyle = rim(0.16); g.save(); g.translate(lx, py - 1.5); g.rotate((rnd(k, y, seed + 43) - 0.5) * 0.8); g.fillRect(-3, -1.5, 6, 2.2); g.restore(); }
      } else {
        // indoors: a faint skirting line just above the floor
        g.fillStyle = rim(0.12); g.fillRect(x * TILE, py - 9, n * TILE, 1.5);
        g.fillStyle = 'rgba(0,0,6,0.22)'; g.fillRect(x * TILE, py - 7.5, n * TILE, 7.5);
      }
      x = x1;
    }
  }
  // drips and streaks under the underside of ledges and ceilings
  for (let y = 0; y < H - 1; y++) for (let x = 0; x < W; x++) {
    if (!solid(x, y) || solid(x, y + 1)) continue;
    if (rnd(x, y, seed + 51) > 0.3) continue;
    const px = (x + 0.2 + rnd(x, y, seed + 52) * 0.6) * TILE, py = (y + 1) * TILE, len = 10 + rnd(x, y, seed + 53) * 34;
    const gr = g.createLinearGradient(0, py, 0, py + len); gr.addColorStop(0, rim(0.16)); gr.addColorStop(1, rim(0)); g.fillStyle = gr; g.fillRect(px - 1, py, 2, len);
    if (rnd(x, y, seed + 54) > 0.6) { g.fillStyle = rim(0.55); g.beginPath(); g.arc(px, py + len * 0.55, 1.1, 0, 7); g.fill(); } // a drop catching the light
  }
  // light falling on the floor under each lamp, window and screen: a soft pool of its colour, with a bright
  // wet line on the floor's edge (baked in, so it is there on low quality too and costs nothing to draw)
  for (const L of roomLights(room)) {
    const lx = L.x - room.gx * TILE, ly = L.y - room.gy * TILE, tx = Math.floor(lx / TILE);
    let ty = Math.floor(ly / TILE) + 1; while (ty < H && !solid(tx, ty)) ty++;
    if (ty >= H || ty - ly / TILE > 9) continue;
    const fy = ty * TILE, rx = (L.cone ? 110 : 70) * Math.min(1.4, L.r / 160), a = Math.min(0.42, L.a * 0.6);
    g.save(); g.translate(lx, fy); g.scale(1, 0.12);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx); gr.addColorStop(0, L.c + a + ')'); gr.addColorStop(0.5, L.c + (a * 0.4) + ')'); gr.addColorStop(1, L.c + '0)');
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx, 0, 7); g.fill(); g.restore();
    const lg = g.createLinearGradient(lx - rx * 0.7, 0, lx + rx * 0.7, 0); lg.addColorStop(0, L.c + '0)'); lg.addColorStop(0.5, L.c + (a * 1.3) + ')'); lg.addColorStop(1, L.c + '0)');
    g.fillStyle = lg; g.fillRect(lx - rx * 0.7, fy - 1.2, rx * 1.4, 2);
    // and a faint glow on the wall behind it, up from the floor
    g.save(); g.translate(lx, fy); g.scale(1, 0.55);
    const wg = g.createRadialGradient(0, 0, 0, 0, 0, rx * 0.8); wg.addColorStop(0, L.c + (a * 0.3) + ')'); wg.addColorStop(1, L.c + '0)');
    g.fillStyle = wg; g.beginPath(); g.arc(0, 0, rx * 0.8, Math.PI, 0); g.fill(); g.restore();
  }
  if (!T.out) {
    // damp stains on the back wall
    const nS = Math.round(W * H / 90);
    for (let i = 0; i < nS; i++) {
      const sx = rnd(i, 1, seed + 61) * W * TILE, sy = rnd(i, 2, seed + 61) * H * TILE, r = 18 + rnd(i, 3, seed + 61) * 46;
      if (solid(Math.floor(sx / TILE), Math.floor(sy / TILE))) continue;
      const gr = g.createRadialGradient(sx, sy, 0, sx, sy, r); gr.addColorStop(0, 'rgba(0,0,6,0.3)'); gr.addColorStop(0.7, 'rgba(0,0,6,0.12)'); gr.addColorStop(1, 'rgba(0,0,6,0)'); g.fillStyle = gr; g.fillRect(sx - r, sy - r, r * 2, r * 2);
      g.strokeStyle = rim(0.05); g.lineWidth = 1; g.beginPath(); g.arc(sx, sy, r * 0.62, 0, 7); g.stroke();
    }
    // a few cables slung between walls up near the ceiling
    for (let y = 1; y < H - 2; y++) for (let x = 0; x < W - 6; x++) {
      if (!(solid(x, y) && !solid(x + 1, y) && solid(x + 1, y - 1))) continue;
      if (rnd(x, y, seed + 71) > 0.35) continue;
      let x2 = x + 1; while (x2 < W && !solid(x2, y)) x2++;
      if (x2 >= W || x2 - x < 4 || x2 - x > 26) continue;
      const ax = (x + 1) * TILE, bx = x2 * TILE, ay = y * TILE + 6 + rnd(x, y, seed + 72) * 10, sag = 12 + (x2 - x) * 2.2;
      g.strokeStyle = 'rgba(3,4,8,0.75)'; g.lineWidth = 2; g.beginPath(); g.moveTo(ax, ay); g.quadraticCurveTo((ax + bx) / 2, ay + sag * 2, bx, ay); g.stroke();
      g.strokeStyle = rim(0.28); g.lineWidth = 0.9; g.beginPath(); g.moveTo(ax, ay - 1); g.quadraticCurveTo((ax + bx) / 2, ay + sag * 2 - 1, bx, ay - 1); g.stroke();
    }
  }
  g.restore();
}


// v2.28: layered depth for every area, baked into the room once (no cost per frame).
// Indoors: the back wall is broken into deep bays between pillars, each with its own far wall, light and
// props for that kind of place. Outdoors: a row of building fronts or structures behind the play space.
const SCENE = {
  tunnel: { bay: 15, pil: '#1a2329', far: '#0a1014', acc: '255,200,120', arch: true },
  basement: { bay: 13, pil: '#211a1d', far: '#0d0a0c', acc: '255,160,80' },
  house: { bay: 12, pil: '#2a2030', far: '#140f18', acc: '255,200,140' },
  store: { bay: 13, pil: '#16302c', far: '#0a1413', acc: '120,255,220' },
  hangar: { bay: 16, pil: '#14262b', far: '#081114', acc: '110,240,230' },
  lab: { bay: 13, pil: '#2a121c', far: '#12070c', acc: '255,80,90' },
  shaft: { bay: 11, pil: '#1c1418', far: '#0b0709', acc: '255,110,70' },
};
const bayLampMap = new Map();
const bayKey = (room) => room.id + ':' + room.w + 'x' + room.h + ':' + room.index;
function roomScenery(g, room, T, solid, seed) {
  const S = SCENE[room.theme]; if (!S || T.out) return;
  const lamps = []; bayLampMap.set(bayKey(room), lamps); g._bayLamps = lamps;
  const W = room.w * TILE, H = room.h * TILE, P = S.bay * TILE, pw = 34;
  const off = Math.round(rnd(seed, 3, 77) * P * 0.5) - P * 0.25;
  const acc = (a) => rgba(S.acc, a), rim = (a) => rgba(T.rim, a);
  g.save();
  for (let bx = off, i = 0; bx < W; bx += P, i++) {
    const x0 = bx + pw, x1 = bx + P, bw = x1 - x0; if (x1 < 0 || x0 > W) continue;
    const top = 26, d = 30; // recess depth in px
    // the recess: side walls and ceiling in shade, then the far wall
    g.fillStyle = 'rgba(0,0,6,0.38)'; g.fillRect(x0, top, bw, H - top);
    g.fillStyle = S.far;
    if (S.arch) { g.beginPath(); g.moveTo(x0 + d, H); g.lineTo(x0 + d, top + d + 60); g.quadraticCurveTo(x0 + bw / 2, top + d - 30, x1 - d, top + d + 60); g.lineTo(x1 - d, H); g.closePath(); g.fill(); }
    else g.fillRect(x0 + d, top + d, bw - d * 2, H - top - d);
    // a lighter edge where the side walls turn into the far wall, so the bay reads as deep
    g.strokeStyle = rim(0.3); g.lineWidth = 2; g.beginPath(); g.moveTo(x0, top); g.lineTo(x0 + d, top + d); g.moveTo(x1, top); g.lineTo(x1 - d, top + d); g.stroke();
    g.fillStyle = rim(0.05); g.beginPath(); g.moveTo(x0, top); g.lineTo(x1, top); g.lineTo(x1 - d, top + d); g.lineTo(x0 + d, top + d); g.closePath(); g.fill();
    const fx = x0 + d, fw = bw - d * 2, fh = H - top - d, fy = top + d;
    // what is in the far wall, by area
    themeBay(g, room.theme, fx, fy, fw, fh, S, T, seed + i * 17, i);
    // far haze in the area's colour, brightest low down, so each bay has its own pool of light
    const hz = g.createLinearGradient(0, fy, 0, H); hz.addColorStop(0, acc(0.02)); hz.addColorStop(1, acc(0.16)); g.fillStyle = hz; g.fillRect(fx, fy, fw, fh);
    // the pillar between bays: a lit edge on one side, shade on the other, a capital and a base
    const px = bx;
    g.fillStyle = S.pil; g.fillRect(px, 0, pw, H);
    const pg = g.createLinearGradient(px, 0, px + pw, 0); pg.addColorStop(0, rim(0.34)); pg.addColorStop(0.18, rim(0.1)); pg.addColorStop(0.7, 'rgba(0,0,6,0.2)'); pg.addColorStop(1, 'rgba(0,0,6,0.5)');
    g.fillStyle = pg; g.fillRect(px, 0, pw, H);
    g.fillStyle = 'rgba(0,0,6,0.5)'; g.fillRect(px - 5, top - 10, pw + 10, 10); g.fillStyle = rim(0.18); g.fillRect(px - 5, top - 10, pw + 10, 1.5);
    for (let yy = top + 90; yy < H; yy += 160) { g.fillStyle = 'rgba(0,0,6,0.35)'; g.fillRect(px, yy, pw, 3); g.fillStyle = rim(0.1); g.fillRect(px, yy + 3, pw, 1); }
  }
  g.restore(); g._bayLamps = null;
}
function themeBay(g, theme, x, y, w, h, S, T, seed, i) {
  const acc = (a) => rgba(S.acc, a), rim = (a) => rgba(T.rim, a), H = y + h;
  const lamp = (lx, ly, r, a) => { if (g._bayLamps) g._bayLamps.push({ x: lx, y: ly, r, a }); g.save(); g.globalCompositeOperation = 'lighter'; const gr = g.createRadialGradient(lx, ly, 0, lx, ly, r); gr.addColorStop(0, acc(a)); gr.addColorStop(0.35, acc(a * 0.35)); gr.addColorStop(1, acc(0)); g.fillStyle = gr; g.fillRect(lx - r, ly - r, r * 2, r * 2); g.restore(); g.fillStyle = acc(Math.min(1, a * 2.4)); g.beginPath(); g.arc(lx, ly, 3, 0, 7); g.fill(); };
  if (theme === 'tunnel') {
    // tiled bands along the far wall and caged lamps
    for (let yy = H - 220; yy > y + 60; yy -= 260) { g.fillStyle = rim(0.13); g.fillRect(x, yy, w, 26); g.fillStyle = 'rgba(0,0,6,0.3)'; for (let k = x; k < x + w; k += 24) g.fillRect(k, yy, 1.5, 26); g.fillStyle = acc(0.12); g.fillRect(x, yy + 30, w, 3); }
    for (let yy = H - 150; yy > y + 80; yy -= 300) lamp(x + w / 2, yy, 150, 0.42);
    g.fillStyle = 'rgba(0,0,6,0.5)'; g.fillRect(x, H - 40, w, 40);
  } else if (theme === 'basement') {
    // pipes along the top with joints, a hanging bulb, shelves of old boxes
    for (const [py, r] of [[y + 18, 7], [y + 36, 4]]) { g.fillStyle = '#2a2224'; g.fillRect(x, py - r, w, r * 2); g.fillStyle = rim(0.16); g.fillRect(x, py - r, w, 1.5); for (let k = x + 30; k < x + w; k += 90) { g.fillStyle = '#3a2e2a'; g.fillRect(k, py - r - 2, 8, r * 2 + 4); } }
    const bx = x + w * (0.3 + rnd(seed, 1, 5) * 0.4); g.strokeStyle = 'rgba(0,0,0,0.7)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(bx, y + 40); g.lineTo(bx, y + 120); g.stroke(); lamp(bx, y + 126, 190, 0.5);
    for (let yy = H - 100; yy > y + 180; yy -= 200) { g.fillStyle = '#1e1719'; g.fillRect(x + 12, yy, w - 24, 6); for (let k = x + 20; k < x + w - 40; k += 34 + rnd(k, yy, seed) * 20) { g.fillStyle = rnd(k, yy, seed + 1) > 0.5 ? '#2a2018' : '#231c1e'; const bh = 18 + rnd(k, yy, seed + 2) * 22; g.fillRect(k, yy - bh, 26, bh); } }
  } else if (theme === 'house') {
    // wainscot panels low down, a picture rail, frames and a warm wall light
    const wy = H - 120; g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x, wy, w, 120); g.fillStyle = rim(0.28); g.fillRect(x, wy, w, 2.5);
    for (let k = x + 10; k < x + w - 40; k += 64) { g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 2; g.strokeRect(k, wy + 18, 50, 80); }
    for (let yy = wy - 90; yy > y + 40; yy -= 220) { const fw = 40 + rnd(seed, yy, 3) * 40, fx = x + 20 + rnd(seed, yy, 4) * (w - fw - 40); g.fillStyle = '#3a2a22'; g.fillRect(fx - 4, yy - 4, fw + 8, 50); g.fillStyle = ['#3a5070', '#6a3434', '#3a6a50'][Math.abs(i + yy) % 3]; g.fillRect(fx, yy, fw, 42); g.fillStyle = 'rgba(255,220,170,0.12)'; g.fillRect(fx, yy, fw, 8); lamp(fx + fw / 2, yy - 18, 130, 0.5); }
  } else if (theme === 'store') {
    // a neon sign over the far shelves, and shelving fading into the dark
    const words = ['OPEN', '24/7', 'SNACKS', 'COLD', 'DEALS']; const word = words[(seed + i) % words.length];
    g.save(); g.font = '26px Pop'; g.textAlign = 'center'; g.globalCompositeOperation = 'lighter';
    const nc = (i % 2) ? '255,90,170' : '90,240,220';
    for (const [b, a] of [[10, 0.12], [4, 0.25], [0, 0.85]]) { g.shadowColor = `rgba(${nc},${a})`; g.shadowBlur = b; g.fillStyle = `rgba(${nc},${a})`; g.fillText(word, x + w / 2, y + 44); }
    g.restore();
    for (let yy = H - 40; yy > y + 80; yy -= 90) { g.fillStyle = '#0f1d1b'; g.fillRect(x + 8, yy, w - 16, 5); for (let k = x + 12; k < x + w - 20; k += 9) { if (rnd(k, yy, seed) > 0.25) { g.fillStyle = ['#2a3a5a', '#5a2a3a', '#3a5a2a', '#5a4a2a'][Math.floor(rnd(k, yy, seed + 1) * 4)]; const bh = 14 + rnd(k, yy, seed + 2) * 20; g.fillRect(k, yy - bh, 7, bh); } } }
    g.fillStyle = 'rgba(0,0,6,0.35)'; g.fillRect(x, y + 60, w, h - 60);
  } else if (theme === 'hangar') {
    // a big ribbed shutter door with hazard chevrons and a bay number, under a cyan work light
    const sy = y + 70; g.fillStyle = '#0f1c20'; g.fillRect(x + 10, sy, w - 20, H - sy);
    for (let yy = sy; yy < H; yy += 14) { g.fillStyle = 'rgba(0,0,6,0.45)'; g.fillRect(x + 10, yy, w - 20, 2); g.fillStyle = rim(0.05); g.fillRect(x + 10, yy + 2, w - 20, 1); }
    g.save(); g.beginPath(); g.rect(x + 10, H - 46, w - 20, 22); g.clip(); for (let k = x - 30; k < x + w; k += 26) { g.fillStyle = 'rgba(216,162,58,0.55)'; g.beginPath(); g.moveTo(k, H - 46); g.lineTo(k + 13, H - 46); g.lineTo(k + 35, H - 24); g.lineTo(k + 22, H - 24); g.fill(); } g.restore();
    g.font = '40px Pop'; g.textAlign = 'center'; g.fillStyle = rim(0.26); g.fillText(`BAY ${i + 1}`, x + w / 2, sy + 70); g.textAlign = 'left';
    g.fillStyle = '#0a1316'; g.fillRect(x - 30, y + 30, w + 60, 12); lamp(x + w / 2, y + 46, 200, 0.42);
    g.save(); g.globalCompositeOperation = 'lighter'; const cg = g.createLinearGradient(0, y + 46, 0, H); cg.addColorStop(0, acc(0.16)); cg.addColorStop(1, acc(0.02)); g.fillStyle = cg; g.beginPath(); g.moveTo(x + w / 2 - 14, y + 46); g.lineTo(x + w / 2 + 14, y + 46); g.lineTo(x + w / 2 + 120, H); g.lineTo(x + w / 2 - 120, H); g.fill(); g.restore();
  } else if (theme === 'lab') {
    // a long window into a red-lit room: tanks and racks behind the glass, with a Korp stripe under it
    const gy = y + 50, gh = Math.min(170, h - 150); if (gh > 60) {
      g.fillStyle = '#2a0a12'; g.fillRect(x + 10, gy, w - 20, gh);
      g.save(); g.globalCompositeOperation = 'lighter'; const rg = g.createLinearGradient(0, gy, 0, gy + gh); rg.addColorStop(0, acc(0.04)); rg.addColorStop(1, acc(0.17)); g.fillStyle = rg; g.fillRect(x + 10, gy, w - 20, gh); g.restore();
      for (let k = x + 30; k < x + w - 40; k += 70) { g.fillStyle = '#12050a'; if (rnd(k, gy, seed) > 0.5) { g.beginPath(); g.ellipse(k + 16, gy + gh - 60, 16, 8, 0, 0, 7); g.fill(); g.fillRect(k, gy + gh - 60, 32, 60); } else { g.fillRect(k, gy + 30, 30, gh - 30); g.fillStyle = 'rgba(120,255,160,0.5)'; for (let j = gy + 40; j < gy + gh - 10; j += 14) g.fillRect(k + 6, j, 3, 2); } }
      g.strokeStyle = 'rgba(0,0,0,0.7)'; g.lineWidth = 4; g.strokeRect(x + 10, gy, w - 20, gh); for (let k = x + 10 + (w - 20) / 3; k < x + w - 20; k += (w - 20) / 3) { g.beginPath(); g.moveTo(k, gy); g.lineTo(k, gy + gh); g.stroke(); }
      g.strokeStyle = 'rgba(255,255,255,0.08)'; g.lineWidth = 6; g.beginPath(); g.moveTo(x + 40, gy + gh - 10); g.lineTo(x + 90, gy + 10); g.stroke();
      g.fillStyle = 'rgba(200,40,50,0.4)'; g.fillRect(x, gy + gh + 14, w, 5);
    }
    for (let yy = H - 60; yy > gy + gh + 60; yy -= 120) { for (let k = x + 12; k < x + w - 12; k += 18) { g.fillStyle = rnd(k, yy, seed) > 0.7 ? 'rgba(255,90,90,0.6)' : 'rgba(255,90,90,0.15)'; g.fillRect(k, yy, 6, 2); } }
  } else if (theme === 'shaft') {
    // guide rails, cross beams, a floor number and red emergency lamps
    for (const rx of [x + w * 0.25, x + w * 0.75]) { g.fillStyle = '#1e1619'; g.fillRect(rx - 6, y, 12, h); g.fillStyle = rim(0.12); g.fillRect(rx - 6, y, 2, h); }
    for (let yy = H - 40, n = 1; yy > y + 40; yy -= 180, n++) { g.fillStyle = '#18111a'; g.fillRect(x, yy, w, 8); g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 2; for (let k = x; k < x + w - 30; k += 40) { g.beginPath(); g.moveTo(k, yy); g.lineTo(k + 20, yy + 8); g.lineTo(k + 40, yy); g.stroke(); } g.font = '22px Pop'; g.textAlign = 'center'; g.fillStyle = rim(0.3); g.fillText(`B${n + (seed % 3)}`, x + w / 2, yy - 20); g.textAlign = 'left'; lamp(x + 18 + (n % 2) * (w - 36), yy - 30, 110, 0.45); }
  }
}

function drawWall(g, T, W, H, seed) {
  g.fillStyle = grad(g, 0, 0, 0, H, [shade(T.wall, 0.06), T.wall, shade(T.wall, -0.35)]); g.fillRect(0, 0, W, H);
  g.save();
  const line = (a) => rgba(T.rim, a);
  if (T.paper === 'stripes') {
    for (let x = 0; x < W; x += 48) { g.fillStyle = line(0.035); g.fillRect(x, 0, 20, H); }
    g.fillStyle = line(0.05); for (let y = 30; y < H; y += 60) for (let x = 14; x < W; x += 48) { g.beginPath(); g.arc(x + ((y / 60) % 2) * 24, y, 3, 0, 7); g.fill(); }
    for (let y = 0; y < H; y += 17 * TILE) { g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, y + 12 * TILE, W, 3 * TILE); g.fillStyle = line(0.1); g.fillRect(0, y + 12 * TILE, W, 2); }
  } else if (T.paper === 'tiles') {
    g.strokeStyle = line(0.06); g.lineWidth = 1.5;
    for (let y = 0; y < H; y += 24) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    for (let x = 0; x < W; x += 24) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
  } else if (T.paper === 'bricks') {
    g.strokeStyle = line(0.06); g.lineWidth = 1.5;
    for (let y = 0, r = 0; y < H; y += 18, r++) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); for (let x = (r % 2) * 22; x < W; x += 44) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 18); g.stroke(); } }
    for (let i = 0; i < W * H / 9000; i++) { g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(rnd(i, 1, seed) * W, rnd(i, 2, seed) * H, 44, 18); }
  } else if (T.paper === 'concrete') {
    g.strokeStyle = line(0.06); g.lineWidth = 1.5;
    for (let x = 0; x < W; x += 128) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    for (let y = 0; y < H; y += 96) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    for (let i = 0; i < W * H / 4000; i++) { g.fillStyle = `rgba(0,0,0,${rnd(i, 3, seed) * 0.18})`; g.beginPath(); g.arc(rnd(i, 1, seed) * W, rnd(i, 2, seed) * H, 6 + rnd(i, 4, seed) * 20, 0, 7); g.fill(); }
  } else if (T.paper === 'panels') {
    g.lineWidth = 1.5;
    for (let y = 0; y < H; y += 64) for (let x = 0; x < W; x += 96) { roundRect(g, x + 4, y + 4, 88, 56, 4); g.strokeStyle = 'rgba(0,0,0,0.35)'; g.stroke(); g.fillStyle = line(0.025); g.fill(); g.fillStyle = line(0.1); for (const [a, b] of [[10, 10], [82, 10], [10, 54], [82, 54]]) { g.beginPath(); g.arc(x + a, y + b, 1.5, 0, 7); g.fill(); } }
  } else if (T.paper === 'planks') {
    g.strokeStyle = line(0.06); g.lineWidth = 1.5;
    for (let y = 0; y < H; y += 20) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); for (let x = rnd(y, 1, seed) * 100; x < W; x += 120 + rnd(x, y, seed) * 80) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 20); g.stroke(); } }
  }
  g.restore();
  // drifting haze and a dark top and bottom for depth
  for (let i = 0; i < W * H / 60000; i++) {
    const x = rnd(i, 7, seed) * W, y = rnd(i, 8, seed) * H, r = 80 + rnd(i, 9, seed) * 160;
    const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, rgba(T.fog, 0.05)); gr.addColorStop(1, rgba(T.fog, 0));
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const vg = g.createLinearGradient(0, 0, 0, H);
  vg.addColorStop(0, 'rgba(0,0,6,0.45)'); vg.addColorStop(0.3, 'rgba(0,0,6,0)'); vg.addColorStop(1, 'rgba(0,0,6,0.3)');
  g.fillStyle = vg; g.fillRect(0, 0, W, H);
}

function drawPlank(g, px, py, T, theme, leftEnd, rightEnd, x, y) {
  const metal = ['hangar', 'lab', 'shaft', 'tower', 'yard', 'roof'].includes(theme);
  const sh = g.createLinearGradient(0, py + 10, 0, py + 28); sh.addColorStop(0, 'rgba(0,0,4,0.45)'); sh.addColorStop(1, 'rgba(0,0,4,0)');
  g.fillStyle = sh; g.fillRect(px, py + 10, TILE, 18);
  g.fillStyle = metal ? '#10151c' : '#17110e';
  g.fillRect(px, py + 1, TILE, 10);
  g.fillStyle = rgba(T.rim, 0.55); g.fillRect(px, py + 1, TILE, 1.4);
  g.fillStyle = rgba(T.rim, 0.12); g.fillRect(px, py + 2.4, TILE, 2);
  if (metal) {
    g.fillStyle = rgba(T.rim, 0.25); g.beginPath(); g.arc(px + 6, py + 6.5, 1.2, 0, 7); g.arc(px + 26, py + 6.5, 1.2, 0, 7); g.fill();
    if (leftEnd || rightEnd) { g.strokeStyle = '#10151c'; g.lineWidth = 2.5; g.beginPath(); const ex = leftEnd ? px + 4 : px + TILE - 4; g.moveTo(ex, py + 11); g.lineTo(ex + (leftEnd ? 10 : -10), py + 24); g.stroke(); }
  } else if ((x + y) % 2 === 0) { g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(px + TILE - 1, py + 2, 1.5, 9); }
  if (rightEnd) { g.fillStyle = rgba(T.rim, 0.3); g.fillRect(px + TILE - 1.2, py + 1, 1.2, 10); }
}

function drawSpikes(g, px, py, T) {
  for (let k = 0; k < 4; k++) {
    const x0 = px + k * 8;
    g.beginPath(); g.moveTo(x0, py + TILE); g.lineTo(x0 + 4, py + 10); g.lineTo(x0 + 8, py + TILE); g.closePath();
    g.fillStyle = '#0b0e14'; g.fill();
    g.strokeStyle = rgba(T.rim, 0.6); g.lineWidth = 1; g.beginPath(); g.moveTo(x0 + 4, py + 10); g.lineTo(x0 + 8, py + TILE); g.stroke();
  }
  g.fillStyle = 'rgba(255,80,60,0.5)'; for (let k = 0; k < 4; k++) g.fillRect(px + k * 8 + 3.4, py + 10, 1.2, 1.2);
  g.fillStyle = '#07090d'; g.fillRect(px, py + TILE - 4, TILE, 4);
}

// ---------------------------------------------------------------- decorations
const BACK = new Set(['stain', 'wires', 'vent', 'houses', 'skyline', 'window', 'poster', 'graffiti', 'shaftmark', 'girders', 'cables', 'screens', 'logo', 'hqsign', 'rangesign', 'fence', 'campsign', 'tarp', 'pipe', 'frame', 'building', 'deck', 'station', 'watertower', 'garage', 'shelf', 'bunks', 'sign']);

function drawDeco(g, d, T, room) {
  const x = d.x * TILE, y = d.y * TILE, w = d.w * TILE, h = d.h * TILE;
  g.save(); g.lineJoin = 'round'; g.lineCap = 'round';
  const s = d.x * 31 + d.y * 7;
  switch (d.kind) {
    // v2.15: the survivors' camp
    case 'tent': {
      const col = d.color || '#5a6a4a', cx = x + w / 2;
      g.beginPath(); g.moveTo(x, y + h); g.lineTo(cx, y + 6); g.lineTo(x + w, y + h); g.closePath();
      g.fillStyle = grad(g, x, 0, x + w, 0, [shade(col, 0.15), col, shade(col, -0.35)]); g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
      g.fillStyle = '#0a0708'; g.beginPath(); g.moveTo(cx - w * 0.16, y + h); g.lineTo(cx, y + h * 0.42); g.lineTo(cx + w * 0.16, y + h); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 2; for (const k of [0.3, 0.7]) { g.beginPath(); g.moveTo(cx, y + 8); g.lineTo(x + w * k, y + h); g.stroke(); }
      // patches and guy ropes
      g.fillStyle = shade(col, -0.2); g.fillRect(x + w * 0.62, y + h * 0.55, 12, 9); g.strokeStyle = INK; g.lineWidth = 1.5; g.strokeRect(x + w * 0.62, y + h * 0.55, 12, 9);
      g.strokeStyle = 'rgba(200,190,170,0.45)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(cx, y + 8); g.lineTo(x - 16, y + h); g.moveTo(cx, y + 8); g.lineTo(x + w + 16, y + h); g.stroke();
      break;
    }
    case 'fence': {
      g.strokeStyle = '#3a3e44'; g.lineWidth = 4; for (let px = x; px <= x + w; px += 64) { g.beginPath(); g.moveTo(px, y); g.lineTo(px, y + h); g.stroke(); }
      g.strokeStyle = 'rgba(150,160,170,0.32)'; g.lineWidth = 1;
      for (let k = -h; k < w; k += 9) { g.beginPath(); g.moveTo(x + k, y + 6); g.lineTo(x + k + h, y + h); g.moveTo(x + k + h, y + 6); g.lineTo(x + k, y + h); g.stroke(); }
      g.strokeStyle = '#3a3e44'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y + 6); g.lineTo(x + w, y + 6); g.stroke();
      // razor wire on top
      g.strokeStyle = 'rgba(170,175,180,0.55)'; g.lineWidth = 1.3; for (let px = x; px < x + w; px += 12) { g.beginPath(); g.arc(px + 6, y, 6, 0, 7); g.stroke(); }
      break;
    }
    case 'sandbags': {
      for (let row = 0; row < 3; row++) for (let k = 0; k < Math.ceil(w / 22) - (row % 2); k++) {
        const bx = x + k * 22 + (row % 2) * 11, by = y + h - 14 - row * 12;
        g.fillStyle = row % 2 ? '#7a6a4a' : '#8a7a56'; roundRect(g, bx, by, 22, 14, 6); g.fill(); g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
      }
      break;
    }
    case 'tarp': {
      g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.moveTo(x + 4, y + h); g.lineTo(x + 4, y + 10); g.moveTo(x + w - 4, y + h); g.lineTo(x + w - 4, y + 18); g.stroke();
      g.beginPath(); g.moveTo(x - 8, y + 10); g.quadraticCurveTo(x + w / 2, y + 26, x + w + 8, y + 18); g.lineTo(x + w + 2, y + 34); g.quadraticCurveTo(x + w / 2, y + 40, x - 2, y + 28); g.closePath();
      g.fillStyle = d.color || '#2f5a7a'; g.fill(); g.lineWidth = 2.5; g.stroke();
      break;
    }
    case 'campsign': {
      g.save(); g.translate(x + w / 2, y + h / 2); g.rotate(-0.05);
      g.fillStyle = '#6a5640'; g.fillRect(-w / 2, -h / 2, w, h); g.lineWidth = 3; g.strokeStyle = INK; g.strokeRect(-w / 2, -h / 2, w, h);
      g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 1.5; for (let k = -h / 2 + 10; k < h / 2; k += 12) { g.beginPath(); g.moveTo(-w / 2, k); g.lineTo(w / 2, k); g.stroke(); }
      g.font = `${Math.round(h * 0.42)}px Pop`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#e8e2d2'; g.fillText(d.text || 'SAFE CAMP', 0, 2);
      g.fillStyle = 'rgba(226,69,60,0.85)'; g.fillRect(-w / 2 + 8, h / 2 - 9, w - 16, 3);
      g.restore();
      break;
    }
    case 'truck': {
      // overturned Korp truck
      glossBox(g, x, y + 6, w - 30, h - 8, '#e8c227', 6);
      glossBox(g, x + w - 34, y + 22, 34, h - 24, '#d0d6dc', 6);
      g.fillStyle = '#a7d8f0'; roundRect(g, x + w - 28, y + 28, 22, 20, 3); g.fill(); g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke();
      // v2.14: a worn Korp decal and a hazard band instead of plain text
      { const bw = w - 30, bh = h - 8, by0 = y + 6;
        g.save(); g.beginPath(); g.rect(x + 3, by0 + bh - 13, bw - 6, 9); g.clip();
        for (let k = -20; k < bw; k += 12) { g.fillStyle = '#1b1820'; g.beginPath(); g.moveTo(x + k, by0 + bh - 4); g.lineTo(x + k + 6, by0 + bh - 4); g.lineTo(x + k + 15, by0 + bh - 13); g.lineTo(x + k + 9, by0 + bh - 13); g.closePath(); g.fill(); }
        g.restore();
        const dx = x + 12, dy = by0 + 8, dw = Math.min(118, bw - 24), dh = Math.min(30, bh - 26);
        g.save(); g.translate(dx + dw / 2, dy + dh / 2); g.rotate(-0.03);
        g.fillStyle = '#f2ead8'; roundRect(g, -dw / 2, -dh / 2, dw, dh, 4); g.fill(); g.lineWidth = 2.4; g.strokeStyle = INK; g.stroke();
        const r = dh * 0.32, lx = -dw / 2 + r + 6;
        g.strokeStyle = '#e2453c'; g.lineWidth = 3; g.beginPath(); g.arc(lx, 0, r, 0, 7); g.stroke(); g.beginPath(); g.moveTo(lx - r * 1.15, r * 0.55); g.lineTo(lx + r * 1.15, -r * 0.55); g.stroke();
        g.font = '700 ' + Math.round(dh * 0.55) + 'px Pop'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = '#c8302a'; g.fillText('Korp', lx + r + 6, 1);
        g.fillStyle = 'rgba(40,30,30,0.18)'; for (let i = 0; i < 6; i++) { const sx = -dw / 2 + ((s * 13 + i * 37) % dw), sy = -dh / 2 + ((s * 7 + i * 11) % dh); g.fillRect(sx, sy, 6 + (i % 3) * 4, 1.2); }
        g.restore(); }
      for (const wx of [x + 26, x + w - 60]) { g.fillStyle = '#2b2b2b'; g.beginPath(); g.arc(wx, y + 4, 15, 0, 7); g.fill(); g.lineWidth = 3; g.stroke(); g.fillStyle = '#8a8a8a'; g.beginPath(); g.arc(wx, y + 4, 6, 0, 7); g.fill(); }
      smoke(g, x + w - 20, y + 10, s);
      break;
    }
    case 'cone': {
      for (const cx of [x + 14, x + 44]) {
        g.beginPath(); g.moveTo(cx - 12, y + h); g.lineTo(cx, y + 18); g.lineTo(cx + 12, y + h); g.closePath();
        g.fillStyle = grad(g, cx - 12, 0, cx + 12, 0, ['#ffb066', '#ee8a2c', '#b85a12']); g.fill(); g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke();
        g.fillStyle = '#fafafa'; g.fillRect(cx - 7, y + 36, 14, 5);
        g.fillStyle = '#3a3640'; g.fillRect(cx - 15, y + h - 4, 30, 4);
      }
      break;
    }
    case 'lamp': {
      g.strokeStyle = INK; g.lineWidth = 5; g.beginPath(); g.moveTo(x + 16, y + h); g.lineTo(x + 16, y + 10); g.quadraticCurveTo(x + 16, y, x + 30, y + 2); g.stroke();
      g.strokeStyle = '#5a5a66'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x + 16, y + h); g.lineTo(x + 16, y + 10); g.stroke();
      g.fillStyle = '#3a3640'; roundRect(g, x + 22, y, 18, 8, 3); g.fill(); g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
      g.fillStyle = '#fff2b8'; g.fillRect(x + 25, y + 7, 12, 3);
      break;
    }
    case 'sign': {
      const col = d.text === 'JUICE' ? '#e86f9a' : d.text === 'GAS' ? '#e2453c' : d.text === 'ENLINEMENT' ? '#3a3640' : '#3c8a4a';
      g.strokeStyle = INK; g.lineWidth = 4;
      g.beginPath(); g.moveTo(x + 18, y + h - 20); g.lineTo(x + 18, y + h + 6); g.moveTo(x + w - 18, y + h - 20); g.lineTo(x + w - 18, y + h + 6); g.stroke();
      glossBox(g, x, y, w, h - 22, col, 6, 3.5);
      g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 2; roundRect(g, x + 5, y + 5, w - 10, h - 32, 4); g.stroke();
      { let fs = Math.min(34, (h - 22) * 0.6); g.font = `${fs}px Pop`; while (fs > 12 && g.measureText(d.text || '').width > w - 18) { fs -= 1; g.font = `${fs}px Pop`; } } g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fafafa';
      g.fillText(d.text || '', x + w / 2, y + (h - 22) / 2 + 2);
      if (d.text === 'ENLINEMENT') { g.font = '14px Hand'; g.fillStyle = '#e2453c'; g.fillText('(we own this city)', x + w / 2, y + h - 30); corpMark(g, x + 18, y + 16, 7, '#e2453c', '#e9e4d8'); }
      break;
    }
    // v2.7 room dressing: rubble on floors, water stains, sagging wires and vents on walls
    case 'rubble': {
      const n = 3 + (s % 3);
      for (let i = 0; i < n; i++) {
        const rx = x + 4 + ((s * (i + 3) * 7) % Math.max(8, w - 12)), rs = 3 + ((s + i * 5) % 5);
        g.fillStyle = i % 2 ? '#2a2c33' : '#383a42'; g.beginPath(); g.moveTo(rx - rs, y); g.lineTo(rx - rs * 0.4, y - rs * 1.1); g.lineTo(rx + rs * 0.7, y - rs * 0.8); g.lineTo(rx + rs, y); g.closePath(); g.fill();
        g.strokeStyle = rgba(T.rim, 0.35); g.lineWidth = 1; g.beginPath(); g.moveTo(rx - rs * 0.4, y - rs * 1.1); g.lineTo(rx + rs * 0.7, y - rs * 0.8); g.stroke();
      }
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x + 2, y - 1, w - 4, 2);
      break;
    }
    case 'stain': {
      const gr = g.createLinearGradient(0, y, 0, y + h);
      gr.addColorStop(0, 'rgba(0,0,0,0.32)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      for (let i = 0; i < 4; i++) { const sx = x + 6 + ((s + i * 13) % Math.max(6, w - 12)), sw = 4 + ((s + i) % 7); g.fillRect(sx, y, sw, h * (0.5 + ((s + i * 3) % 5) / 10)); }
      g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(x, y, w, 4);
      break;
    }
    case 'wires': {
      g.strokeStyle = '#0c0d11'; g.lineWidth = 2.2;
      for (let i = 0; i < 2; i++) { const sag = 18 + i * 10 + (s % 9); g.beginPath(); g.moveTo(x, y + 3 + i * 4); g.quadraticCurveTo(x + w / 2, y + sag, x + w, y + 3 + i * 2); g.stroke(); }
      g.strokeStyle = rgba(T.rim, 0.25); g.lineWidth = 1; g.beginPath(); g.moveTo(x, y + 2); g.quadraticCurveTo(x + w / 2, y + 17 + (s % 9), x + w, y + 2); g.stroke();
      break;
    }
    case 'vent': {
      g.fillStyle = '#16181e'; g.fillRect(x + 4, y + 4, w - 8, h - 8);
      g.strokeStyle = '#2c3038'; g.lineWidth = 2; g.strokeRect(x + 4, y + 4, w - 8, h - 8);
      g.fillStyle = '#0a0b0e'; for (let k = y + 9; k < y + h - 8; k += 5) g.fillRect(x + 7, k, w - 14, 2);
      g.fillStyle = rgba(T.rim, 0.2); g.fillRect(x + 7, y + 7, w - 14, 1);
      break;
    }
    case 'skid': {
      g.strokeStyle = 'rgba(20,15,25,0.35)'; g.lineWidth = 3;
      for (const o of [6, 13]) { g.beginPath(); g.moveTo(x, y - o); g.bezierCurveTo(x + w * 0.3, y - o - 5, x + w * 0.6, y - o + 3, x + w, y - o); g.stroke(); }
      break;
    }
    case 'stairs': {
      g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 2;
      for (let k = 0; k < 6; k++) { g.beginPath(); g.moveTo(x, y + h - k * 16); g.lineTo(x + w, y + h - k * 16 - 8); g.stroke(); }
      break;
    }
    case 'deck': {
      // overpass deck underside with pillars
      g.fillStyle = 'rgba(30,20,40,0.35)';
      for (let px = x + 40; px < x + w; px += 160) { g.fillRect(px, y + 64, 26, h - 64); g.strokeStyle = 'rgba(20,10,30,0.6)'; g.lineWidth = 2; g.strokeRect(px, y + 64, 26, h - 64); }
      g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(x, y + 66, w, 3);
      // guard rail on top
      g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y - 18); g.lineTo(x + w, y - 18);
      for (let px = x + 8; px < x + w; px += 28) { g.moveTo(px, y - 18); g.lineTo(px, y); } g.stroke();
      g.strokeStyle = '#c9c4cf'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y - 18); g.lineTo(x + w, y - 18); g.stroke();
      break;
    }
    case 'car': drawCar(g, x, y, w, Math.max(h, 40), d.color || '#5b9bd5', s); break;
    case 'barrier': {
      for (let k = 0; k < d.w; k++) { const bx = x + k * TILE; g.beginPath(); g.moveTo(bx, y + TILE); g.lineTo(bx + 6, y + 6); g.lineTo(bx + 26, y + 6); g.lineTo(bx + 32, y + TILE); g.closePath(); g.fillStyle = '#d8d4dc'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke(); g.fillStyle = '#e2453c'; g.fillRect(bx + 8, y + 12, 16, 5); }
      break;
    }
    case 'poster': {
      g.translate(x + w / 2, y + h / 2); g.rotate((rnd(s, 1) - 0.5) * 0.12);
      inkRect(g, -w / 2 + 6, -h / 2 + 6, w - 12, h - 12, '#f5efe2', 2.5, s);
      g.fillStyle = '#e2453c'; g.fillRect(-w / 2 + 12, -h / 2 + 12, w - 24, 18);
      g.font = '14px Pop'; g.fillStyle = '#fafafa'; g.textAlign = 'center'; g.fillText('WANTED', 0, -h / 2 + 26);
      // little stick face
      g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 10, 0, 7); g.stroke(); g.beginPath(); g.moveTo(0, 10); g.lineTo(0, 22); g.stroke();
      g.font = '11px Hand'; g.fillStyle = INK; g.fillText('NOT IN RED?', 0, h / 2 - 12);
      break;
    }
    case 'pipe': {
      g.fillStyle = grad(g, 0, y + 6, 0, y + 26, ['#a3a9b0', '#6d737c', '#3d424a']); g.fillRect(x, y + 6, w, 20);
      g.strokeStyle = INK; g.lineWidth = 2.5; g.strokeRect(x, y + 6, w, 20);
      for (let px = x + 40; px < x + w; px += 120) { g.fillStyle = '#4a4f58'; g.fillRect(px, y + 2, 12, 28); g.strokeRect(px, y + 2, 12, 28); }
      break;
    }
    case 'graffiti': {
      g.font = '40px Pop'; g.fillStyle = 'rgba(232,111,154,0.75)'; g.save(); g.translate(x, y + 50); g.rotate(-0.08); g.fillText('KEEP HOPE', 0, 0);
      g.strokeStyle = 'rgba(91,155,213,0.8)'; g.lineWidth = 3; g.strokeText('KEEP HOPE', 4, 4); g.restore();
      break;
    }
    case 'puddle': { g.fillStyle = 'rgba(140,190,230,0.45)'; g.beginPath(); g.ellipse(x + w / 2, y + 4, w / 2, 6, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(x + w / 2 - 20, y + 2, 26, 2); break; }
    case 'bus': {
      glossBox(g, x, y + 10, w, h - 22, '#e8a627', 10);
      g.fillStyle = '#a7d8f0';
      for (let px = x + 22; px < x + w - 40; px += 62) { roundRect(g, px, y + 24, 46, 34, 4); g.fill(); g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke(); g.strokeStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); g.moveTo(px + 6, y + 50); g.lineTo(px + 20, y + 28); g.stroke(); }
      g.font = '24px Pop'; g.fillStyle = INK; g.fillText('CITY LINE 9', x + 30, y + h - 30);
      for (const wx of [x + 60, x + w - 70]) { g.fillStyle = '#2b2b2b'; g.beginPath(); g.arc(wx, y + h - 12, 16, 0, 7); g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke(); g.fillStyle = '#8a8a8a'; g.beginPath(); g.arc(wx, y + h - 12, 6, 0, 7); g.fill(); }
      smoke(g, x + w - 30, y + 10, s);
      break;
    }
    case 'station': {
      g.fillStyle = 'rgba(40,30,50,0.25)'; g.fillRect(x, y, w, h);
      glossBox(g, x - 10, y - 8, w + 20, 26, '#e2453c', 4);
      g.fillStyle = '#fafafa'; g.fillRect(x - 10, y + 6, w + 20, 4);
      for (let px = x + 20; px < x + w; px += 150) { g.fillStyle = '#d8d4dc'; g.fillRect(px, y + 18, 14, h - 18); g.strokeStyle = INK; g.lineWidth = 2.5; g.strokeRect(px, y + 18, 14, h - 18); }
      break;
    }
    case 'shelf': drawShelf(g, x, y, w, h, s, room.theme); break;
    case 'pump': {
      glossBox(g, x + 6, y + 6, w - 12, h - 6, '#e2453c', 6);
      g.fillStyle = '#1e2a2a'; roundRect(g, x + 14, y + 16, w - 28, 22, 3); g.fill();
      g.fillStyle = '#7fffb0'; g.font = '14px Hand'; g.fillText('$0.00', x + 16, y + 32);
      g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.moveTo(x + w - 6, y + 50); g.quadraticCurveTo(x + w + 14, y + 60, x + w + 6, y + 86); g.stroke();
      break;
    }
    case 'scaffold': {
      // a steel step-up: two posts, cross braces and a grated top
      g.strokeStyle = '#5d6670'; g.lineWidth = 4;
      for (const px of [x + 8, x + w - 8]) { g.beginPath(); g.moveTo(px, y + 4); g.lineTo(px, y + h); g.stroke(); }
      g.lineWidth = 2.5; g.strokeStyle = '#48505a';
      g.beginPath(); g.moveTo(x + 8, y + 10); g.lineTo(x + w - 8, y + h - 4); g.moveTo(x + w - 8, y + 10); g.lineTo(x + 8, y + h - 4); g.stroke();
      glossBox(g, x, y, w, 9, '#e8a627', 2, 2.5);
      g.fillStyle = 'rgba(0,0,0,0.35)'; for (let px = x + 6; px < x + w - 4; px += 10) g.fillRect(px, y + 2, 4, 5);
      break;
    }
    case 'awning': {
      for (let k = 0; k < d.w * 2; k++) { g.fillStyle = k % 2 ? '#fafafa' : '#e2453c'; g.beginPath(); g.moveTo(x + k * 16, y); g.lineTo(x + k * 16 + 16, y); g.lineTo(x + k * 16 + 16, y + 20); g.arc(x + k * 16 + 8, y + 20, 8, 0, Math.PI); g.closePath(); g.fill(); }
      g.strokeStyle = INK; g.lineWidth = 2.5; g.strokeRect(x, y, w, 20);
      break;
    }
    case 'busstop': {
      g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.moveTo(x + 10, y + h); g.lineTo(x + 10, y + 10); g.moveTo(x + w - 10, y + h); g.lineTo(x + w - 10, y + 10); g.stroke();
      glossBox(g, x, y, w, 16, '#3a7fb5', 3);
      g.fillStyle = 'rgba(170,215,240,0.35)'; g.fillRect(x + 12, y + 18, w - 24, h - 50); g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 22, y + 60); g.lineTo(x + 50, y + 26); g.stroke();
      glossBox(g, x + 16, y + h - 26, w - 32, 10, '#9a6a3a', 2, 2.5);
      break;
    }
    case 'houses': {
      // v2.28: three terraced houses behind the street, with brick, roof tiles, a chimney, a door with a
      // porch lamp and framed windows (lit in the window pass after the dark pass)
      const cols = ['#a0705a', '#6a86a6', '#a6925a'];
      for (let k = 0; k < 3; k++) {
        const hx = x + 40 + k * (w / 3), hw = w / 3 - 80, hy = y + 60, hh = h - 60, col = cols[k];
        g.fillStyle = grad(g, 0, hy, 0, hy + hh, [shade(col, 0.05), col, shade(col, -0.35)]); g.fillRect(hx, hy, hw, hh);
        g.fillStyle = 'rgba(0,0,0,0.18)'; for (let ky = hy + 10, r = 0; ky < hy + hh; ky += 10, r++) { g.fillRect(hx, ky, hw, 1.2); for (let bx = hx + (r % 2) * 11; bx < hx + hw; bx += 22) g.fillRect(bx, ky - 10, 1.2, 10); }
        g.fillStyle = shade(col, -0.55); g.fillRect(hx + hw * 0.7, hy - 52, 14, 34);
        g.fillStyle = shade(col, -0.4); g.beginPath(); g.moveTo(hx - 16, hy); g.lineTo(hx + hw / 2, hy - 56); g.lineTo(hx + hw + 16, hy); g.closePath(); g.fill();
        g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 1.2; for (let t = 0.25; t < 1; t += 0.25) { g.beginPath(); g.moveTo(hx - 16 + (hw / 2 + 16) * t, hy - 56 * t); g.lineTo(hx + hw + 16 - (hw / 2 + 16) * t, hy - 56 * t); g.stroke(); }
        g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.moveTo(hx - 16, hy); g.lineTo(hx + hw / 2, hy - 56); g.lineTo(hx + hw + 16, hy); g.closePath(); g.stroke(); g.strokeRect(hx, hy, hw, hh);
        // door and step
        const dx = hx + hw / 2 - 15; g.fillStyle = shade(col, -0.6); g.fillRect(dx, hy + hh - 64, 30, 64); g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(dx - 6, hy + hh - 6, 42, 6); g.fillStyle = '#d8b04a'; g.fillRect(dx + 22, hy + hh - 34, 3, 3);
        for (const [wx, wy] of houseRowWins(hx, hy, hw)) { g.fillStyle = '#16121c'; g.fillRect(wx - 3, wy - 3, 42, 36); g.fillStyle = '#0c0a12'; g.fillRect(wx, wy, 36, 30); g.fillStyle = shade(col, -0.5); g.fillRect(wx - 5, wy + 31, 46, 4); }
        g.font = '20px Pop'; g.fillStyle = INK; g.textAlign = 'center'; g.fillText(String(k + 1), hx + hw / 2, hy - 14); g.textAlign = 'left';
      }
      break;
    }
    case 'window': {
      const night = room.theme === 'house' && room.id === 'HS3';
      inkRect(g, x, y, w, h, night ? '#2c2f60' : '#bfe6ff', 4, s);
      if (!night) { g.fillStyle = grad(g, x, y, x, y + h, ['#8fc9f0', '#d6f0ff']); g.fillRect(x + 3, y + 3, w - 6, h - 6); }
      g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.moveTo(x + w / 2, y); g.lineTo(x + w / 2, y + h); g.moveTo(x, y + h / 2); g.lineTo(x + w, y + h / 2); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 10, y + 30); g.lineTo(x + 26, y + 10); g.stroke();
      // curtains
      g.fillStyle = '#c0504a'; g.beginPath(); g.moveTo(x - 8, y - 6); g.quadraticCurveTo(x + 10, y + h / 2, x - 4, y + h + 6); g.lineTo(x - 12, y + h + 6); g.lineTo(x - 12, y - 6); g.fill();
      g.beginPath(); g.moveTo(x + w + 8, y - 6); g.quadraticCurveTo(x + w - 10, y + h / 2, x + w + 4, y + h + 6); g.lineTo(x + w + 12, y + h + 6); g.lineTo(x + w + 12, y - 6); g.fill();
      g.fillStyle = '#6e4a2c'; g.fillRect(x - 14, y - 10, w + 28, 6);
      break;
    }
    case 'couch': {
      glossBox(g, x, y + 10, w, h - 14, '#6a7fc0', 10);
      glossBox(g, x - 6, y + 2, 16, h - 6, '#5a6eaa', 6); glossBox(g, x + w - 10, y + 2, 16, h - 6, '#5a6eaa', 6);
      g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + w / 2, y + 16); g.lineTo(x + w / 2, y + h - 8); g.stroke();
      break;
    }
    case 'bed': {
      glossBox(g, x, y + 22, w, h - 26, '#9a6a3a', 4);
      glossBox(g, x + 4, y + 10, w - 8, 18, '#f2f2f8', 6, 2.5);
      glossBox(g, x + 8, y + 4, 34, 14, '#fafafa', 6, 2.5);
      g.fillStyle = '#5b9bd5'; g.fillRect(x + 50, y + 12, w - 58, 14);
      break;
    }
    case 'frame': { inkRect(g, x, y, w, h, '#c9a26b', 3, s); g.fillStyle = '#7fb0d0'; g.fillRect(x + 6, y + 6, w - 12, h - 12); g.fillStyle = '#4fae5b'; g.beginPath(); g.moveTo(x + 6, y + h - 6); g.lineTo(x + w / 2, y + 18); g.lineTo(x + w - 6, y + h - 6); g.fill(); break; }
    case 'furnace': {
      glossBox(g, x, y, w, h, '#6a6670', 6);
      g.fillStyle = '#2a1a10'; roundRect(g, x + 20, y + 40, w - 40, 50, 4); g.fill();
      g.fillStyle = '#ff8a2c'; for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(x + 26 + k * 18, y + 88); g.quadraticCurveTo(x + 30 + k * 18, y + 58, x + 36 + k * 18, y + 88); g.fill(); }
      g.fillStyle = '#ffe07a'; for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(x + 29 + k * 18, y + 88); g.quadraticCurveTo(x + 31 + k * 18, y + 72, x + 34 + k * 18, y + 88); g.fill(); }
      g.strokeStyle = INK; g.lineWidth = 6; g.beginPath(); g.moveTo(x + w / 2, y); g.lineTo(x + w / 2, y - 200); g.stroke();
      break;
    }
    case 'counter': { glossBox(g, x, y + 8, w, h - 8, '#e86f9a', 4); glossBox(g, x - 4, y, w + 8, 12, '#fafafa', 3, 2.5); glossBox(g, x + 20, y - 26, 34, 26, '#3a3640', 3, 2.5); break; }
    case 'housefront': {
      // v2.28: a proper house front: brick, a shingled roof with a chimney, framed windows with sills and
      // curtains, a drainpipe and a name board. Its windows are lit in a separate pass, after the dark pass
      const col = d.c || '#4a3e58';
      g.fillStyle = grad(g, 0, y + 34, 0, y + h, [shade(col, 0.08), col, shade(col, -0.3)]); g.fillRect(x, y + 34, w, h - 34);
      g.fillStyle = 'rgba(0,0,0,0.22)';
      for (let k = y + 44, r = 0; k < y + h; k += 12, r++) { g.fillRect(x, k, w, 1.5); for (let bx = x + (r % 2) * 14; bx < x + w; bx += 28) g.fillRect(bx, k - 12, 1.5, 12); }
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(x, y + h - 26, w, 26);
      // roof and chimney
      g.fillStyle = '#2a2232'; g.fillRect(x + w * 0.72, y - 20, 18, 40);
      g.beginPath(); g.moveTo(x - 14, y + 36); g.lineTo(x + w / 2, y - 10); g.lineTo(x + w + 14, y + 36); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.06)'; g.lineWidth = 1.5; for (let k = 1; k < 5; k++) { const t = k / 5; g.beginPath(); g.moveTo(x - 14 + (w / 2 + 14) * t, y + 36 - 46 * t); g.lineTo(x + w + 14 - (w / 2 + 14) * t, y + 36 - 46 * t); g.stroke(); }
      g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 3; g.beginPath(); g.moveTo(x - 14, y + 36); g.lineTo(x + w / 2, y - 10); g.lineTo(x + w + 14, y + 36); g.stroke();
      // drainpipe
      g.fillStyle = '#20202a'; g.fillRect(x + w - 10, y + 36, 5, h - 36); g.fillRect(x - 6, y + 34, w + 12, 5);
      // windows: frames, sills and curtains (the glass is lit later)
      for (const [wx, wy] of houseWins(d, x, y, w, h)) {
        g.fillStyle = '#1a1622'; g.fillRect(wx - 4, wy - 4, 60, 50); g.fillStyle = '#0e0c14'; g.fillRect(wx, wy, 52, 42);
        g.fillStyle = shade(col, -0.45); g.fillRect(wx - 7, wy + 44, 66, 6);
        g.fillStyle = 'rgba(120,40,50,0.6)'; g.fillRect(wx, wy, 10, 42); g.fillRect(wx + 42, wy, 10, 42);
      }
      // name board
      g.fillStyle = 'rgba(0,0,0,0.45)'; roundRect(g, x + w / 2 - 70, y + 38, 140, 20, 4); g.fill();
      g.font = '15px Pop'; g.fillStyle = 'rgba(255,240,210,0.75)'; g.textAlign = 'center'; g.fillText(d.label || '', x + w / 2, y + 53); g.textAlign = 'left';
      break;
    }
    case 'portaldoor': {
      // a doorway: frame, dark inside, a little light spilling out
      const cx = x + 16;
      g.fillStyle = '#120c18'; roundRect(g, cx - 26, y + 6, 52, h - 6, 6); g.fill();
      const gl = g.createLinearGradient(0, y + h, 0, y + 10); gl.addColorStop(0, 'rgba(255,190,110,0.32)'); gl.addColorStop(1, 'rgba(255,190,110,0)');
      g.fillStyle = gl; g.fillRect(cx - 22, y + 10, 44, h - 10);
      g.strokeStyle = '#7a5a3a'; g.lineWidth = 5; roundRect(g, cx - 28, y + 4, 56, h - 2, 7); g.stroke();
      g.strokeStyle = 'rgba(0,0,0,0.7)'; g.lineWidth = 2; g.stroke();
      g.fillStyle = '#e8c227'; g.beginPath(); g.arc(cx + 15, y + h * 0.58, 3, 0, 7); g.fill();
      break;
    }
    case 'garage': {
      g.fillStyle = 'rgba(40,30,30,0.35)'; g.fillRect(x, y, w, h);
      glossBox(g, x, y, w, 20, '#7a6a5a', 3);
      g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 3; for (let k = 1; k < 6; k++) { g.beginPath(); g.moveTo(x, y + 20 + k * 30); g.lineTo(x + w, y + 20 + k * 30); g.stroke(); }
      break;
    }
    case 'shaftmark': {
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x, y, w, h);
      g.strokeStyle = 'rgba(232,194,39,0.6)'; g.lineWidth = 4; for (let k = 0; k < h; k += 26) { g.beginPath(); g.moveTo(x, y + k); g.lineTo(x + w, y + k + 12); g.stroke(); }
      break;
    }
    case 'junk': {
      const cols = ['#8a6a5a', '#6a8aa0', '#a0905a', '#7a7a8a'];
      for (let k = 0; k < 7; k++) {
        const jx = x + rnd(s, k) * (w - 40), jy = y + h - 20 - rnd(s, k + 9) * (h - 30), jw = 30 + rnd(s, k + 3) * 40, jh = 18 + rnd(s, k + 5) * 20;
        g.save(); g.translate(jx + jw / 2, jy + jh / 2); g.rotate((rnd(s, k + 7) - 0.5) * 0.8); glossBox(g, -jw / 2, -jh / 2, jw, jh, cols[k % 4], 3, 2.5); g.restore();
      }
      g.fillStyle = '#2b2b2b'; g.beginPath(); g.arc(x + w - 20, y + h - 14, 14, 0, 7); g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
      break;
    }
    case 'dronerack': {
      glossBox(g, x, y + h - 16, w, 14, '#55707a', 2, 2.5);
      for (let k = 0; k < d.w / 2; k++) { const dx = x + 32 + k * 64, dy = y + h - 30; drawDroneShape(g, dx, dy, 0, false, 0.8, true); }
      break;
    }
    case 'ac': { glossBox(g, x, y, w, h, '#c9ced4', 4); g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 2; g.beginPath(); g.arc(x + w / 2, y + h / 2, 18, 0, 7); g.stroke(); for (let a = 0; a < 6; a += 1.05) { g.beginPath(); g.moveTo(x + w / 2, y + h / 2); g.lineTo(x + w / 2 + Math.cos(a) * 16, y + h / 2 + Math.sin(a) * 16); g.stroke(); } break; }
    case 'building': {
      glossBox(g, x, y, w, h + 4, '#7a6a8a', 2);
      g.fillStyle = '#ffd98a'; for (let wy = y + 14; wy < y + h - 20; wy += 34) for (let wx = x + 14; wx < x + w - 24; wx += 34) { if (rnd(wx, wy) > 0.35) { g.fillRect(wx, wy, 16, 18); g.strokeStyle = INK; g.lineWidth = 2; g.strokeRect(wx, wy, 16, 18); } }
      break;
    }
    case 'watertower': {
      g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.moveTo(x + 20, y + h); g.lineTo(x + 34, y + 100); g.moveTo(x + w - 20, y + h); g.lineTo(x + w - 34, y + 100); g.moveTo(x + 26, y + h - 60); g.lineTo(x + w - 26, y + 150); g.moveTo(x + w - 26, y + h - 60); g.lineTo(x + 26, y + 150); g.stroke();
      glossBox(g, x + 10, y + 30, w - 20, 80, '#8aa0a6', 10);
      g.fillStyle = '#5a7076'; g.beginPath(); g.moveTo(x + 4, y + 34); g.lineTo(x + w / 2, y); g.lineTo(x + w - 4, y + 34); g.closePath(); g.fill(); g.lineWidth = 3; g.stroke();
      g.font = '22px Pop'; g.fillStyle = '#fafafa'; g.textAlign = 'center'; g.fillText('YARD', x + w / 2, y + 80);
      break;
    }
    case 'chimney': { glossBox(g, x, y, w, h + 4, '#a05a4a', 2); smoke(g, x + w / 2, y - 10, s); break; }
    case 'skyline': break;
    case 'girders': {
      g.strokeStyle = 'rgba(120,60,70,0.55)'; g.lineWidth = 6;
      for (let k = 0; k < h; k += 96) { g.beginPath(); g.moveTo(x, y + k); g.lineTo(x + w, y + k); g.moveTo(x, y + k); g.lineTo(x + w / 2, y + k + 96); g.lineTo(x + w, y + k); g.stroke(); }
      g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + h); g.moveTo(x + w, y); g.lineTo(x + w, y + h); g.stroke();
      break;
    }
    case 'desk': { glossBox(g, x, y + 10, w, h - 10, '#5a4a5a', 3); g.fillStyle = '#222'; roundRect(g, x + 30, y - 24, 46, 32, 3); g.fill(); g.fillStyle = '#ff5a5a'; g.fillRect(x + 34, y - 20, 38, 24); g.font = '12px Hand'; g.fillStyle = '#fff'; g.fillText('KORP OS', x + 36, y - 4); break; }
    case 'logo': {
      // the Enlinement Korp mark on a concrete plinth: a red ring cut by a line
      glossBox(g, x + 4, y + h * 0.55, w - 8, h * 0.45, '#4a4650', 4, 3);
      corpMark(g, x + w / 2, y + h * 0.32, Math.min(w, h) * 0.28, '#e2453c', '#e9e4d8');
      break;
    }
    case 'tank': {
      glossBox(g, x, y, w, h, '#5a8a9a', 14);
      g.fillStyle = 'rgba(120,255,200,0.6)'; roundRect(g, x + 12, y + 20, w - 24, h - 40, 8); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.6)'; for (let k = 0; k < 4; k++) { g.beginPath(); g.arc(x + 24 + rnd(s, k) * (w - 48), y + 30 + rnd(s, k + 4) * (h - 60), 3, 0, 7); g.fill(); }
      break;
    }
    case 'server': {
      glossBox(g, x, y, w, h, '#2a2830', 4);
      for (let ry = y + 10; ry < y + h - 10; ry += 16) { g.fillStyle = '#3a3842'; g.fillRect(x + 8, ry, w - 16, 10); for (let k = 0; k < 4; k++) { g.fillStyle = rnd(ry, k, s) > 0.5 ? '#5aff8a' : '#ff5a5a'; g.fillRect(x + 12 + k * 8, ry + 3, 4, 4); } }
      break;
    }
    case 'cables': {
      g.strokeStyle = 'rgba(20,15,25,0.7)'; g.lineWidth = 4;
      for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(x + 10 + k * 30, y); g.lineTo(x + 14 + k * 30, y + h); g.stroke(); }
      break;
    }
    case 'screens': {
      for (let k = 0; k < 3; k++) { const sx = x + k * (w / 3) + 8, sw = w / 3 - 16; g.fillStyle = '#16121c'; roundRect(g, sx, y, sw, h - 20, 4); g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke(); g.fillStyle = ['#ff4a4a', '#ff8a5a', '#ff4a8a'][k]; g.fillRect(sx + 6, y + 6, sw - 12, h - 32); g.fillStyle = 'rgba(0,0,0,0.4)'; for (let ly = y + 12; ly < y + h - 30; ly += 8) g.fillRect(sx + 10, ly, (sw - 24) * rnd(k, ly), 3); }
      break;
    }
    case 'hatch': { glossBox(g, x, y + 4, w, 18, '#6a6670', 2); g.strokeStyle = 'rgba(232,194,39,0.8)'; g.lineWidth = 4; for (let k = 0; k < w; k += 20) { g.beginPath(); g.moveTo(x + k, y + 22); g.lineTo(x + k + 12, y + 4); g.stroke(); } break; }
    case 'bunks': {
      for (const by of [y + 4 * TILE - 26, y + 8 * TILE - 26]) { glossBox(g, x + 4, by, w - 8, 18, '#9a6a3a', 3); glossBox(g, x + 8, by - 10, w - 16, 12, '#e8e0f0', 4, 2.5); glossBox(g, x + 10, by - 16, 30, 10, '#fafafa', 4, 2); }
      g.strokeStyle = INK; g.lineWidth = 5; g.beginPath(); g.moveTo(x + 6, y); g.lineTo(x + 6, y + h); g.moveTo(x + w - 6, y); g.lineTo(x + w - 6, y + h); g.stroke();
      break;
    }
    case 'rangesign': case 'hqsign': {
      const txt = d.kind === 'hqsign' ? 'MY HQ' : 'SHOOTING RANGE';
      g.save(); g.translate(x + w / 2, y + h / 2); g.rotate(d.kind === 'hqsign' ? -0.04 : 0.03);
      glossBox(g, -w / 2, -h / 2, w, h, d.kind === 'hqsign' ? '#9b3fb5' : '#3c8a4a', 8, 3.5);
      g.font = `${d.kind === 'hqsign' ? 44 : 38}px Pop`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fafafa'; g.strokeStyle = INK; g.lineWidth = 5; g.strokeText(txt, 0, 4); g.fillText(txt, 0, 4);
      g.restore();
      break;
    }
    case 'target': break; // drawn live (they fall over)
    default: inkRect(g, x, y, w, h, 'rgba(0,0,0,0.08)', 2, s);
  }
  g.restore();
}

function smoke(g, x, y, s) {
  for (let k = 0; k < 5; k++) { g.fillStyle = `rgba(60,55,70,${0.35 - k * 0.06})`; g.beginPath(); g.arc(x + k * 10 + rnd(s, k) * 8, y - k * 22, 10 + k * 5, 0, 7); g.fill(); }
}

function drawCar(g, x, y, w, h, col, s) {
  const by = y + h - 28;
  g.fillStyle = 'rgba(10,5,20,0.3)'; g.beginPath(); g.ellipse(x + w / 2, y + h + 2, w / 2, 5, 0, 0, 7); g.fill();
  g.beginPath(); g.moveTo(x + 4, by + 20); g.lineTo(x + 4, by + 4); g.lineTo(x + w * 0.22, by); g.lineTo(x + w * 0.32, by - 20); g.lineTo(x + w * 0.72, by - 20); g.lineTo(x + w * 0.84, by); g.lineTo(x + w - 4, by + 4); g.lineTo(x + w - 4, by + 20); g.closePath();
  g.fillStyle = grad(g, 0, by - 20, 0, by + 20, [shade(col, 0.35), col, shade(col, -0.35)]); g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
  g.fillStyle = '#bfe6ff'; g.beginPath(); g.moveTo(x + w * 0.35, by - 16); g.lineTo(x + w * 0.5, by - 16); g.lineTo(x + w * 0.5, by - 1); g.lineTo(x + w * 0.27, by - 1); g.closePath(); g.fill(); g.lineWidth = 2; g.stroke();
  g.beginPath(); g.moveTo(x + w * 0.54, by - 16); g.lineTo(x + w * 0.7, by - 16); g.lineTo(x + w * 0.8, by - 1); g.lineTo(x + w * 0.54, by - 1); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#fff4b0'; g.fillRect(x + w - 10, by + 6, 6, 6); g.fillStyle = '#ff6a5a'; g.fillRect(x + 4, by + 6, 5, 6);
  for (const wx of [x + w * 0.22, x + w * 0.78]) { g.fillStyle = '#26232b'; g.beginPath(); g.arc(wx, by + 20, 11, 0, 7); g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke(); g.fillStyle = '#9a9aa6'; g.beginPath(); g.arc(wx, by + 20, 4, 0, 7); g.fill(); }
}

function drawShelf(g, x, y, w, h, s, theme) {
  glossBox(g, x, y, w, h, '#9a7a5a', 3);
  const rows = Math.max(2, Math.round(h / 40));
  const juice = theme === 'store';
  for (let r = 0; r < rows; r++) {
    const ry = y + 8 + r * ((h - 12) / rows);
    g.fillStyle = '#6e5038'; g.fillRect(x + 4, ry + (h - 12) / rows - 8, w - 8, 5);
    for (let k = 0; k < (w - 12) / 14; k++) {
      const bx = x + 8 + k * 14, bh = 14 + rnd(s, r * 9 + k) * 12, cy = ry + (h - 12) / rows - 8 - bh;
      const cols = juice ? ['#ee8a2c', '#e8c227', '#e86f9a', '#4fae5b', '#9b3fb5'] : ['#c9a26b', '#8aa0a6', '#a05a4a', '#e8e0d0'];
      g.fillStyle = cols[(k + r) % cols.length]; g.fillRect(bx, cy, 10, bh); g.strokeStyle = INK; g.lineWidth = 1.5; g.strokeRect(bx, cy, 10, bh);
      if (juice) { g.fillStyle = '#fafafa'; g.fillRect(bx + 2, cy + 4, 6, 4); g.strokeStyle = INK; g.beginPath(); g.moveTo(bx + 7, cy); g.lineTo(bx + 9, cy - 5); g.stroke(); }
    }
  }
}

// ---------------------------------------------------------------- lights a room gives off
export function roomLights(room) {
  const L = [];
  const T = THEMES[room.theme] || THEMES.highway;
  for (const d of room.deco) {
    const x = (room.gx + d.x) * TILE, y = (room.gy + d.y) * TILE, w = d.w * TILE, h = d.h * TILE;
    if (d.kind === 'lamp') L.push({ x: x + 31, y: y + 10, r: 190, c: 'rgba(255,225,150,', a: 0.55, cone: true, flick: 0.1 });
    if (d.kind === 'window') L.push({ x: x + w / 2, y: y + h / 2, r: 140, c: 'rgba(200,230,255,', a: 0.35 });
    if (d.kind === 'screens') L.push({ x: x + w / 2, y: y + h / 2, r: 220, c: 'rgba(255,80,80,', a: 0.5, flick: 0.15 });
    if (d.kind === 'server') L.push({ x: x + w / 2, y: y + h / 2, r: 120, c: 'rgba(120,255,160,', a: 0.35, flick: 0.2 });
    if (d.kind === 'furnace') L.push({ x: x + w / 2, y: y + 70, r: 230, c: 'rgba(255,140,50,', a: 0.65, flick: 0.3 });
    if (d.kind === 'tank') L.push({ x: x + w / 2, y: y + h / 2, r: 150, c: 'rgba(120,255,210,', a: 0.45 });
    if (d.kind === 'sign') L.push({ x: x + w / 2, y: y + h / 2, r: 150, c: 'rgba(255,240,200,', a: 0.25 });
    if (d.kind === 'logo') L.push({ x: x + w / 2, y: y + h / 2, r: 160, c: 'rgba(255,80,70,', a: 0.4, flick: 0.1 });
    if (d.kind === 'pump') L.push({ x: x + w / 2, y: y + 28, r: 70, c: 'rgba(120,255,170,', a: 0.4 });
    if (d.kind === 'dronerack') L.push({ x: x + w / 2, y: y + h - 26, r: 110, c: 'rgba(255,70,60,', a: 0.35, flick: 0.4 });
  }
  // v2.28: in dark rooms the lamps in the back-wall bays cut through the dark too (their glow is already baked in)
  const bayL = room.dark ? bayLampMap.get(bayKey(room)) : null, Sc = SCENE[room.theme];
  const hadOwn = L.length;
  // v2.29: one darkness light per patch of wall (lamps close together share one), so dark rooms stay cheap
  const seenCell = new Set();
  if (bayL && Sc) for (const b of bayL) if (!seenCell.has(Math.floor(b.x / 260) + ',' + Math.floor(b.y / 260)) && seenCell.add(Math.floor(b.x / 260) + ',' + Math.floor(b.y / 260))) L.push({ x: room.gx * TILE + b.x, y: room.gy * TILE + b.y, r: b.r * 1.25, c: `rgba(${Sc.acc},`, a: Math.min(0.8, b.a * 1.6), bay: 1 });
  if (!hadOwn && !T.out && !room.dark) L.push({ x: (room.gx + room.w / 2) * TILE, y: (room.gy + 2) * TILE, r: 420, c: `rgba(${T.glow},`, a: 0.22, flick: 0.05 });
  if (!hadOwn && room.dark) L.push({ x: (room.gx + room.w / 2) * TILE, y: (room.gy + 3) * TILE, r: 260, c: 'rgba(255,220,160,', a: 0.3 });
  return L;
}

// ---------------------------------------------------------------- characters
// Pose state: { anim, t, f (facing), vx, vy, swing (0..1), carry, emote, scale, red (Korp), glow, alpha, hurt, stun }
export function drawFigure(g, x, feet, look, st, cdef) {
  const s = st.scale || 1;
  const f = st.f || 1;
  const t = st.t || 0;
  const anim = st.anim || 'idle';
  g.save();
  g.translate(x, feet);
  // ground shadow
  if (!st.noShadow) { g.fillStyle = 'rgba(10,5,20,0.28)'; g.beginPath(); g.ellipse(0, 0, 15 * s, 4 * s, 0, 0, 7); g.fill(); }
  if (st.alpha !== undefined) g.globalAlpha = st.alpha;
  // squash & stretch
  let sx = 1, sy = 1;
  if (anim === 'jump') { sx = 0.92; sy = 1.08; }
  if (anim === 'fall') { sx = 0.96; sy = 1.04; }
  if (st.land > 0) { sx = 1 + st.land * 0.25; sy = 1 - st.land * 0.2; }
  g.scale(f * s * sx, s * sy);
  if (anim === 'down') { g.rotate(-Math.PI / 2 * 0.95); g.translate(-6, 10); }

  const shirt = st.red ? '#d8362e' : (look.shirt || '#5b9bd5');
  const hairStyle = cdef ? cdef.hair : 'none';
  const hairCol = cdef ? cdef.hairColor : '#2b2b2b';
  const run = anim === 'run' || anim === 'dash';
  const ph = t * (anim === 'dash' ? 22 : 14);
  const lean = anim === 'dash' ? 0.35 : run ? 0.14 : anim === 'wall' ? -0.1 : 0;
  const bob = run ? Math.abs(Math.sin(ph)) * 2.5 : anim === 'idle' ? Math.sin(t * 2.5) * 0.8 : 0;

  const HIP = -20 + bob * 0.3, SH = -37 + bob * 0.2;
  const hipX = 0, shX = Math.sin(lean) * 17;
  // legs
  const leg = (phase, back) => {
    let th, kn;
    if (run) { th = Math.sin(phase) * 0.95; kn = Math.max(0, Math.sin(phase - 1.3)) * 1.5 + 0.15; }
    else if (anim === 'jump') { th = back ? -0.2 : 0.7; kn = back ? 0.5 : 1.3; }
    else if (anim === 'fall') { th = back ? -0.35 : 0.35; kn = back ? 0.3 : 0.8; }
    else if (anim === 'wall') { th = back ? 0.6 : 0.2; kn = back ? 1.4 : 0.6; }
    else if (anim === 'rope') { th = back ? -0.2 : 0.3; kn = 0.5; }
    else if (anim === 'hide') { th = 0; kn = 0; }
    else { th = back ? -0.12 : 0.12; kn = 0.05; }
    const kx = hipX + Math.sin(th) * 11, ky = HIP + Math.cos(th) * 11;
    const fx = kx + Math.sin(th - kn) * 11, fy = ky + Math.cos(th - kn) * 11;
    return [kx, ky, fx, fy];
  };
  const arm = (phase, back) => {
    let a, el;
    if (st.swing > 0 && !back) { const k = st.swing; a = -2.2 + (1 - k) * 3.4; el = 0.2; }
    else if (st.red && st.chase) { a = -1.45 + Math.sin(t * 10 + (back ? 1 : 0)) * 0.15; el = 0.1; }
    else if (run) { a = -Math.sin(phase) * 1.0; el = -0.9; }
    else if (anim === 'jump') { a = back ? -2.4 : -2.0; el = -0.3; }
    else if (anim === 'fall') { a = back ? -2.6 : 2.4; el = 0.3; }
    else if (anim === 'wall') { a = back ? -2.7 : -2.3; el = -0.2; }
    else if (anim === 'rope') { a = -2.9; el = 0; }
    else if (st.carry && !back) { a = -1.9; el = -1.2; }
    else if (anim === 'stun') { a = Math.sin(t * 12) * 1.2 + (back ? 2 : -2); el = 0.5; }
    else { a = back ? 0.18 : -0.12; el = -0.25 + Math.sin(t * 2.5) * 0.05; }
    const ex = shX + Math.sin(a) * 9, ey = SH + 2 + Math.cos(a) * 9;
    const hx = ex + Math.sin(a + el) * 9, hy = ey + Math.cos(a + el) * 9;
    return [ex, ey, hx, hy];
  };
  const limb = (x0, y0, pts, col, w) => {
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.strokeStyle = INK; g.lineWidth = w + 3;
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(pts[0], pts[1]); g.lineTo(pts[2], pts[3]); g.stroke();
    g.strokeStyle = col; g.lineWidth = w;
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(pts[0], pts[1]); g.lineTo(pts[2], pts[3]); g.stroke();
  };
  const pantsCol = st.red ? '#2a2630' : '#3d4a6a';
  const skin = '#fbf6ec';
  // cape behind
  if (look.extra === 'cape') {
    const flow = run ? 14 + Math.sin(ph) * 3 : 4;
    g.fillStyle = '#c23b5a'; g.strokeStyle = INK; g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(shX - 3, SH); g.quadraticCurveTo(-12 - flow, SH + 12, -10 - flow, HIP + 10); g.lineTo(-2, HIP + 4); g.closePath(); g.fill(); g.stroke();
  }
  if (look.extra === 'backpack') { glossBox(g, shX - 15, SH + 1, 10, 15, '#e8a627', 3, 2.5); }
  // back leg + back arm
  const lb = leg(ph + Math.PI, true), lf = leg(ph, false);
  const ab = arm(ph, true), af = arm(ph + Math.PI, false);
  limb(hipX, HIP, lb, shade(pantsCol, -0.15), 4.5);
  limb(shX, SH + 2, ab, shade(skin, -0.12), 3.2);
  // shoes (back)
  g.fillStyle = INK; g.beginPath(); g.ellipse(lb[2] + 2, lb[3], 4.5, 2.6, 0, 0, 7); g.fill();
  // torso (shirt)
  g.save();
  g.beginPath(); g.moveTo(hipX - 6, HIP + 2); g.lineTo(shX - 7, SH); g.quadraticCurveTo(shX, SH - 4, shX + 7, SH); g.lineTo(hipX + 6, HIP + 2); g.closePath();
  g.fillStyle = grad(g, -8, 0, 8, 0, [shade(shirt, 0.2), shirt, shade(shirt, -0.3)]); g.fill();
  g.lineWidth = 2.8; g.strokeStyle = INK; g.stroke();
  if (st.red) { g.fillStyle = '#1b1820'; g.fillRect(hipX - 6, HIP - 2, 12, 3); }
  g.restore();
  // front leg
  limb(hipX, HIP, lf, pantsCol, 4.5);
  g.fillStyle = INK; g.beginPath(); g.ellipse(lf[2] + 2, lf[3], 4.5, 2.6, 0, 0, 7); g.fill();
  // scarf / bandana
  if (look.extra === 'scarf') { g.fillStyle = '#4fae5b'; g.strokeStyle = INK; g.lineWidth = 2; roundRect(g, shX - 7, SH - 3, 14, 5, 2); g.fill(); g.stroke(); g.beginPath(); g.moveTo(shX - 5, SH); g.lineTo(shX - 12 - (run ? 6 : 0), SH + 8); g.lineTo(shX - 6, SH + 4); g.fill(); g.stroke(); }
  // head
  const hx = shX + 1, hy = SH - 10;
  g.fillStyle = grad(g, hx - 9, hy - 9, hx + 9, hy + 9, ['#ffffff', skin, '#e6dccb']);
  g.beginPath(); g.arc(hx, hy, 10, 0, 7); g.fill(); g.lineWidth = 2.8; g.strokeStyle = INK; g.stroke();
  // hair
  drawHair(g, hx, hy, hairStyle, hairCol, t, run);
  // face
  const blink = (Math.floor(t * 10 + (st.seed || 0)) % 37) === 0;
  g.fillStyle = INK;
  if (anim === 'down' || anim === 'stun') {
    g.lineWidth = 1.8; g.strokeStyle = INK; for (const ex of [hx + 1, hx + 6]) { g.beginPath(); g.moveTo(ex - 2, hy - 3); g.lineTo(ex + 2, hy + 1); g.moveTo(ex + 2, hy - 3); g.lineTo(ex - 2, hy + 1); g.stroke(); }
  } else if (blink) {
    g.lineWidth = 1.6; g.strokeStyle = INK; g.beginPath(); g.moveTo(hx, hy - 1); g.lineTo(hx + 3, hy - 1); g.moveTo(hx + 5, hy - 1); g.lineTo(hx + 8, hy - 1); g.stroke();
  } else if (st.red && st.chase) {
    g.fillStyle = '#ff2a1a'; g.beginPath(); g.arc(hx + 2, hy - 1, 2, 0, 7); g.arc(hx + 7, hy - 1, 2, 0, 7); g.fill();
  } else {
    g.beginPath(); g.ellipse(hx + 2, hy - 1, 1.5, 2.1, 0, 0, 7); g.ellipse(hx + 7, hy - 1, 1.5, 2.1, 0, 0, 7); g.fill();
  }
  if (st.red) {
    g.lineWidth = 2.2; g.strokeStyle = INK; g.beginPath(); g.moveTo(hx - 1, hy - 6); g.lineTo(hx + 4, hy - 3.5); g.moveTo(hx + 9.5, hy - 6); g.lineTo(hx + 5, hy - 3.5); g.stroke();
    g.beginPath(); if (st.laugh) g.arc(hx + 5, hy + 3, 3.5, 0, Math.PI); else { g.moveTo(hx + 2, hy + 5); g.lineTo(hx + 8, hy + 4); } g.stroke();
  } else {
    g.lineWidth = 1.6; g.strokeStyle = INK; g.beginPath();
    if (anim === 'run' || anim === 'jump' || st.scared) { g.ellipse(hx + 5, hy + 4.5, 1.8, 2.3, 0, 0, 7); g.stroke(); }
    else { g.arc(hx + 5, hy + 2.5, 2.6, 0.2, Math.PI - 0.2); g.stroke(); }
  }
  if (look.extra === 'glasses' || look.extra === 'sunglasses') {
    g.strokeStyle = INK; g.lineWidth = 1.6; g.fillStyle = look.extra === 'sunglasses' ? INK : 'rgba(200,230,255,0.4)';
    g.beginPath(); g.arc(hx + 2, hy - 1, 3, 0, 7); g.fill(); g.stroke(); g.beginPath(); g.arc(hx + 8, hy - 1, 3, 0, 7); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(hx + 5, hy - 1); g.lineTo(hx + 5, hy - 1); g.moveTo(hx - 1, hy - 1); g.lineTo(hx - 7, hy - 3); g.stroke();
  }
  if (look.extra === 'bandana') { g.fillStyle = '#e2453c'; g.strokeStyle = INK; g.lineWidth = 1.8; g.beginPath(); g.moveTo(hx - 1, hy + 1); g.lineTo(hx + 10, hy + 1); g.lineTo(hx + 4, hy + 9); g.closePath(); g.fill(); g.stroke(); }
  drawHat(g, hx, hy, look.hat, t);
  // front arm + hand + held things
  limb(shX, SH + 2, af, skin, 3.2);
  g.fillStyle = skin; g.strokeStyle = INK; g.lineWidth = 1.8; g.beginPath(); g.arc(af[2], af[3], 2.6, 0, 7); g.fill(); g.stroke();
  if (!st.red && !st.noRacket && anim !== 'down' && anim !== 'hide') drawRacket(g, af[2], af[3], st.swing > 0 ? Math.atan2(af[3] - af[1], af[2] - af[0]) : -1.2, st.swing);
  if (st.gun && !st.red) { g.fillStyle = '#e8a627'; g.strokeStyle = INK; g.lineWidth = 1.8; roundRect(g, ab[2] - 2, ab[3] - 3, 12, 5, 1.5); g.fill(); g.stroke(); }
  g.restore();
  // motion lines while dashing / chasing
  if (anim === 'dash' || (st.red && st.chase && Math.abs(st.vx || 0) > 50)) {
    g.strokeStyle = 'rgba(27,24,32,0.45)'; g.lineWidth = 2;
    for (let k = 0; k < 3; k++) { const yy = feet - (14 + k * 14) * s, xx = x - f * (18 + k * 4) * s; g.beginPath(); g.moveTo(xx, yy); g.lineTo(xx - f * (16 + ((t * 40 + k * 7) % 10)) * s, yy); g.stroke(); }
  }
}

function drawHair(g, hx, hy, style, col, t, run) {
  if (style === 'none') return;
  g.fillStyle = col; g.strokeStyle = INK; g.lineWidth = 2.2;
  if (style === 'long') {
    const sw = run ? Math.sin(t * 14) * 2 - 4 : 0;
    g.beginPath(); g.moveTo(hx - 10, hy + 2); g.quadraticCurveTo(hx - 12, hy - 12, hx, hy - 11.5); g.quadraticCurveTo(hx + 11, hy - 11, hx + 10, hy - 3);
    g.quadraticCurveTo(hx + 4, hy - 7, hx - 2, hy - 6); g.quadraticCurveTo(hx - 4, hy + 4, hx - 3, hy + 12); g.lineTo(hx - 12 + sw, hy + 15); g.closePath(); g.fill(); g.stroke();
  } else if (style === 'pony') {
    const sw = run ? Math.sin(t * 14) * 3 : Math.sin(t * 2) * 1;
    g.beginPath(); g.moveTo(hx - 10, hy); g.quadraticCurveTo(hx - 10, hy - 12, hx + 1, hy - 11.5); g.quadraticCurveTo(hx + 11, hy - 10, hx + 10, hy - 4); g.quadraticCurveTo(hx + 2, hy - 6, hx - 4, hy - 4); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(hx - 9, hy - 6); g.quadraticCurveTo(hx - 20, hy - 6 + sw, hx - 18, hy + 6 + sw); g.quadraticCurveTo(hx - 14, hy, hx - 8, hy - 2); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#e86f9a'; g.beginPath(); g.arc(hx - 9.5, hy - 5, 2.2, 0, 7); g.fill();
  } else if (style === 'short') {
    g.beginPath(); g.moveTo(hx - 10, hy - 1); g.quadraticCurveTo(hx - 10, hy - 13, hx + 1, hy - 12); g.quadraticCurveTo(hx + 11, hy - 11, hx + 10, hy - 3);
    for (let k = 0; k < 5; k++) g.lineTo(hx + 8 - k * 4, hy - 6 + (k % 2) * 2);
    g.closePath(); g.fill(); g.stroke();
  }
}

function drawHat(g, hx, hy, hat, t) {
  if (!hat || hat === 'none') return;
  g.strokeStyle = INK; g.lineWidth = 2.2;
  const top = hy - 9;
  switch (hat) {
    case 'cap': g.fillStyle = '#3a7fb5'; g.beginPath(); g.arc(hx, top + 3, 9.5, Math.PI, 0); g.closePath(); g.fill(); g.stroke(); g.beginPath(); g.moveTo(hx + 7, top + 3); g.lineTo(hx + 17, top + 4); g.lineTo(hx + 7, top + 6); g.fill(); g.stroke(); break;
    case 'beanie': g.fillStyle = '#e86f9a'; g.beginPath(); g.arc(hx, top + 4, 10, Math.PI, 0); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#fafafa'; g.beginPath(); g.arc(hx, top - 7, 3.5, 0, 7); g.fill(); g.stroke(); break;
    case 'headband': g.fillStyle = '#e2453c'; g.fillRect(hx - 10, top + 2, 20, 4); g.strokeRect(hx - 10, top + 2, 20, 4); g.beginPath(); g.moveTo(hx - 10, top + 4); g.lineTo(hx - 17, top + 9); g.stroke(); break;
    case 'bucket': g.fillStyle = '#c9b46a'; g.beginPath(); g.moveTo(hx - 14, top + 5); g.lineTo(hx - 8, top - 6); g.lineTo(hx + 8, top - 6); g.lineTo(hx + 14, top + 5); g.closePath(); g.fill(); g.stroke(); break;
    case 'party': g.fillStyle = '#9b3fb5'; g.beginPath(); g.moveTo(hx - 7, top + 2); g.lineTo(hx + 1, top - 18); g.lineTo(hx + 8, top + 2); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#e8c227'; g.beginPath(); g.arc(hx + 1, top - 18, 3, 0, 7); g.fill(); g.stroke(); break;
    case 'chef': g.fillStyle = '#fafafa'; g.fillRect(hx - 8, top - 6, 16, 9); g.strokeRect(hx - 8, top - 6, 16, 9); for (const k of [-6, 0, 6]) { g.beginPath(); g.arc(hx + k, top - 9, 6, 0, 7); g.fill(); g.stroke(); } break;
    case 'antenna': g.beginPath(); g.moveTo(hx, top); g.lineTo(hx + 2, top - 14); g.stroke(); g.fillStyle = Math.sin(t * 6) > 0 ? '#ff3a2a' : '#7a2020'; g.beginPath(); g.arc(hx + 2, top - 15, 3, 0, 7); g.fill(); g.stroke(); break;
    case 'propeller': g.fillStyle = '#e8c227'; g.beginPath(); g.arc(hx, top + 3, 9.5, Math.PI, 0); g.closePath(); g.fill(); g.stroke(); g.beginPath(); g.moveTo(hx, top - 6); g.lineTo(hx, top - 10); g.stroke(); { const a = Math.cos(t * 25) * 11; g.fillStyle = '#e2453c'; g.beginPath(); g.ellipse(hx, top - 11, Math.abs(a) + 1, 2, 0, 0, 7); g.fill(); g.stroke(); } break;
    case 'crown': g.fillStyle = '#f2c230'; g.beginPath(); g.moveTo(hx - 9, top + 3); g.lineTo(hx - 10, top - 9); g.lineTo(hx - 4, top - 3); g.lineTo(hx, top - 11); g.lineTo(hx + 4, top - 3); g.lineTo(hx + 10, top - 9); g.lineTo(hx + 9, top + 3); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#e2453c'; g.beginPath(); g.arc(hx, top - 1, 1.8, 0, 7); g.fill(); break;
    default: break;
  }
}

function drawRacket(g, hx, hy, ang, swing) {
  g.save(); g.translate(hx, hy); g.rotate(ang + Math.PI / 2 + (swing > 0 ? 0 : 0.4));
  g.strokeStyle = INK; g.lineWidth = 3.5; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -12); g.stroke();
  g.strokeStyle = '#9b3fb5'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -1); g.lineTo(0, -11); g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath(); g.ellipse(0, -21, 7, 10, 0, 0, 7); g.fill();
  g.strokeStyle = INK; g.lineWidth = 2.6; g.stroke();
  g.strokeStyle = 'rgba(27,24,32,0.5)'; g.lineWidth = 0.8;
  for (let k = -4; k <= 4; k += 2.5) { g.beginPath(); g.moveTo(k, -30); g.lineTo(k, -12); g.stroke(); g.beginPath(); g.moveTo(-6, -21 + k * 1.5); g.lineTo(6, -21 + k * 1.5); g.stroke(); }
  g.restore();
  if (swing > 0) {
    // swoosh arc
    g.strokeStyle = `rgba(255,255,255,${0.8 * swing})`; g.lineWidth = 7; g.beginPath(); g.arc(0, -30, 30, -1.9, -1.9 + (1 - swing) * 2.8 + 0.3); g.stroke();
    g.strokeStyle = `rgba(155,63,181,${0.5 * swing})`; g.lineWidth = 3; g.beginPath(); g.arc(0, -30, 34, -1.9, -1.9 + (1 - swing) * 2.8 + 0.3); g.stroke();
  }
}

// ---------------------------------------------------------------- enemies
// v2.22: the armour plates on a drone. Each hit knocks one off, so you can see how close it is to breaking
export const DRONE_PLATES = [[-14, -6, 9, 6, -0.25], [5, -6, 9, 6, 0.25], [-16, 0, 7, 6, 0], [9, 0, 7, 6, 0], [-5, -13, 10, 4, 0]];
export function drawDroneArmor(g, armor, t, seed = 0) {
  const n = DRONE_PLATES.length, keep = Math.ceil(armor * n - 0.001);
  for (let i = 0; i < n; i++) {
    const [px, py, pw, ph, r] = DRONE_PLATES[i];
    g.save(); g.translate(px + pw / 2, py + ph / 2); g.rotate(r);
    if (i < keep) {
      g.fillStyle = '#5c6670'; g.strokeStyle = INK; g.lineWidth = 1.6; g.beginPath(); g.rect(-pw / 2, -ph / 2, pw, ph); g.fill(); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(-pw / 2 + 1, -ph / 2 + 1, pw - 2, 1.2);
      g.fillStyle = '#2a2f35'; g.fillRect(-pw / 2 + 1.2, ph / 2 - 2, 1.4, 1.4); g.fillRect(pw / 2 - 2.6, ph / 2 - 2, 1.4, 1.4);
    } else {
      // the plate is gone: torn edge, wires and a spark now and then
      g.fillStyle = '#1a1d22'; g.fillRect(-pw / 2 + 1, -ph / 2 + 1, pw - 2, ph - 2);
      g.strokeStyle = (i % 2) ? '#e2a03a' : '#c0392b'; g.lineWidth = 1; g.beginPath(); g.moveTo(-pw / 2 + 2, 0); g.quadraticCurveTo(0, ph / 2, pw / 2 - 2, -1); g.stroke();
      if (Math.sin(t * 13 + i * 2.3 + seed) > 0.93) { g.fillStyle = '#fff3a0'; g.fillRect(-1, -1, 2.4, 2.4); g.fillStyle = 'rgba(255,220,120,0.5)'; g.fillRect(-2.5, -2.5, 5, 5); }
    }
    g.restore();
  }
}
export function drawDroneShape(g, x, y, t, alert, s = 1, parked = false, kind = 'wasp', armor = 1) {
  g.save(); g.translate(x, y); g.scale(s, s);
  // arms + rotors
  for (const sd of [-1, 1]) {
    g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.moveTo(sd * 10, -4); g.lineTo(sd * 24, -12); g.stroke();
    g.strokeStyle = '#7a8088'; g.lineWidth = 2; g.beginPath(); g.moveTo(sd * 10, -4); g.lineTo(sd * 24, -12); g.stroke();
    if (parked) { g.strokeStyle = INK; g.lineWidth = 2.5; g.beginPath(); g.moveTo(sd * 24 - 11, -15); g.lineTo(sd * 24 + 11, -15); g.stroke(); }
    else {
      const w = 13 * Math.abs(Math.cos(t * 40 + sd));
      g.fillStyle = 'rgba(200,210,220,0.45)'; g.beginPath(); g.ellipse(sd * 24, -15, 14, 3.5, 0, 0, 7); g.fill();
      g.strokeStyle = INK; g.lineWidth = 2.2; g.beginPath(); g.moveTo(sd * 24 - w, -15); g.lineTo(sd * 24 + w, -15); g.stroke();
    }
  }
  // v2.29: the body (and its armour while it is whole) is drawn once into a small picture and reused,
  // instead of every plate being drawn again each frame
  if (!parked && mk) {
    const n = DRONE_PLATES.length, whole = armor == null || Math.ceil(armor * n - 0.001) >= n, key = kind + (alert ? 1 : 0) + (whole && armor != null ? 'a' : '');
    let sp = droneSprites.get(key);
    if (!sp) { sp = mk(DS_W * DS_K, DS_H * DS_K); const sg = sp.getContext('2d'); sg.scale(DS_K, DS_K); sg.translate(DS_W / 2, DS_Y); sg.lineJoin = 'round'; sg.lineCap = 'round'; droneBody(sg, alert, kind); if (whole && armor != null) drawDroneArmor(sg, 1, 0, 0); droneSprites.set(key, sp); }
    g.drawImage(sp, -DS_W / 2, -DS_Y, DS_W, DS_H);
    if (kind === 'snitch') { g.fillStyle = alert ? '#ff2a1a' : '#e8c227'; g.beginPath(); g.arc(0, -25, 2.4, 0, 7); g.fill(); g.strokeStyle = 'rgba(232,194,39,0.5)'; g.lineWidth = 1; for (const r of [5, 9]) { g.beginPath(); g.arc(0, -25, r + (t * 6 % 4), -2.4, -0.7); g.stroke(); } }
    if (!whole) drawDroneArmor(g, armor, t, x * 0.01);
    g.restore(); return;
  }
  droneBody(g, alert, kind);
  if (kind === 'snitch' && !parked) { g.strokeStyle = 'rgba(232,194,39,0.5)'; g.lineWidth = 1; for (const r of [5, 9]) { g.beginPath(); g.arc(0, -25, r + (t * 6 % 4), -2.4, -0.7); g.stroke(); } }
  if (!parked && armor != null) drawDroneArmor(g, armor, t, x * 0.01);
  g.restore();
}
const droneSprites = new Map(), DS_W = 48, DS_H = 50, DS_Y = 32, DS_K = 2.5;
function droneBody(g, alert, kind) {
  const bg = g.createRadialGradient(-5, -6, 2, 0, 0, 18);
  bg.addColorStop(0, '#dfe5ea'); bg.addColorStop(0.6, '#8e98a2'); bg.addColorStop(1, '#4a525c');
  g.fillStyle = bg; g.beginPath(); g.ellipse(0, 0, 16, 12, 0, 0, 7); g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
  g.fillStyle = '#2b2f36'; g.beginPath(); g.ellipse(0, 4, 9, 6, 0, 0, Math.PI); g.fill();
  // eye
  const eye = alert ? '#ff2a1a' : '#ff8a3a';
  g.fillStyle = '#16181c'; g.beginPath(); g.arc(0, 2, 6, 0, 7); g.fill();
  g.fillStyle = eye; g.beginPath(); g.arc(0, 2, 3.5, 0, 7); g.fill();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(-1.2, 0.8, 1.1, 0, 7); g.fill();
  if (kind === 'baby') {
    // v2.34 baby drone: a round little pod with a red warning stripe and a stubby antenna
    g.fillStyle = '#c8402e'; g.beginPath(); g.ellipse(0, -5, 13, 3.2, 0, 0, 7); g.fill();
    g.strokeStyle = '#f2d9b0'; g.lineWidth = 1.4; for (const xx of [-7, -2, 3, 8]) { g.beginPath(); g.moveTo(xx - 1.5, -7.6); g.lineTo(xx + 1.5, -2.4); g.stroke(); }
    g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.moveTo(5, -11); g.lineTo(8, -19); g.stroke();
    g.fillStyle = alert ? '#ff2a1a' : '#ffb04a'; g.beginPath(); g.arc(8, -20, 2.6, 0, 7); g.fill();
  }
  if (kind === 'snitch') {
    // v2.11 Snitch: yellow band and a radio mast, no guns
    g.fillStyle = '#e8c227'; g.fillRect(-12, -7, 24, 3);
    g.strokeStyle = INK; g.lineWidth = 2.6; g.beginPath(); g.moveTo(0, -11); g.lineTo(0, -24); g.stroke();
    g.strokeStyle = '#c9ced4'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, -11); g.lineTo(0, -24); g.stroke();
    g.fillStyle = alert ? '#ff2a1a' : '#e8c227'; g.beginPath(); g.arc(0, -25, 2.4, 0, 7); g.fill();
  } else {
    // Wasp: red band and two short barrels underneath
    g.fillStyle = '#e2453c'; g.fillRect(-12, -7, 24, 3);
    g.fillStyle = '#2b2f36'; g.strokeStyle = INK; g.lineWidth = 1.4;
    for (const sd of [-1, 1]) { g.fillRect(sd * 7 - 2, 8, 4, 6); g.strokeRect(sd * 7 - 2, 8, 4, 6); }
  }
}

export function drawItemIcon(g, kind, x, y, s = 1, color = '#e8c227') {
  g.save(); g.translate(x, y); g.scale(s, s);
  g.lineWidth = 2.5; g.strokeStyle = INK; g.lineJoin = 'round';
  const fill = (c) => { g.fillStyle = c; g.fill(); g.stroke(); };
  switch (kind) {
    case 'redkey': case 'bluekey': case 'greenkey': case 'carkeys': {
      const c = kind === 'redkey' ? '#e2453c' : kind === 'bluekey' ? '#5b9bd5' : kind === 'greenkey' ? '#4fae5b' : '#c9ced4';
      g.beginPath(); g.arc(-6, 0, 7, 0, 7); fill(c); g.fillStyle = INK; g.beginPath(); g.arc(-6, 0, 2.5, 0, 7); g.fill();
      g.beginPath(); g.rect(0, -2.5, 14, 5); fill(c); g.beginPath(); g.rect(9, 2, 3, 5); fill(c); g.beginPath(); g.rect(4, 2, 3, 4); fill(c);
      if (kind === 'carkeys') { g.beginPath(); roundRect(g, -16, -8, 8, 12, 2); fill('#2b2b2b'); }
      break;
    }
    // v2.15: a jerry can with a handle and a fuel drop, so it no longer reads as a red "no" sign
    case 'gascan': g.beginPath(); roundRect(g, -9, -8, 18, 18, 3); fill('#e2453c'); g.beginPath(); g.rect(3, -13, 5, 6); fill('#e8c227'); g.beginPath(); g.moveTo(-6, -8); g.lineTo(-6, -12); g.lineTo(0, -12); g.lineTo(0, -8); g.stroke(); g.beginPath(); g.moveTo(0, -3); g.quadraticCurveTo(4.5, 3, 0, 6); g.quadraticCurveTo(-4.5, 3, 0, -3); g.closePath(); fill('#ffe08a'); break;
    case 'battery': case 'cell': g.beginPath(); roundRect(g, -10, -7, 20, 14, 2); fill(kind === 'cell' ? '#4fae5b' : '#3a3640'); g.beginPath(); g.rect(10, -3, 3, 6); fill('#c9ced4'); g.fillStyle = '#e8c227'; g.fillRect(-8, -5, 6, 10); g.font = 'bold 10px sans-serif'; g.fillStyle = '#fff'; g.fillText('+', 2, 4); break;
    case 'fuse': case 'masterfuse': g.beginPath(); roundRect(g, -10, -5, 20, 10, 4); fill(kind === 'masterfuse' ? '#e2453c' : '#e8c227'); g.beginPath(); g.rect(-13, -3, 4, 6); fill('#c9ced4'); g.beginPath(); g.rect(9, -3, 4, 6); fill('#c9ced4'); break;
    case 'remote': g.beginPath(); roundRect(g, -6, -11, 12, 22, 3); fill('#3a3640'); g.fillStyle = '#e2453c'; g.beginPath(); g.arc(0, -5, 3, 0, 7); g.fill(); g.fillStyle = '#c9ced4'; g.fillRect(-3, 1, 6, 2); g.fillRect(-3, 5, 6, 2); break;
    case 'keycard': case 'redcard': g.beginPath(); roundRect(g, -11, -7, 22, 15, 2); fill(kind === 'redcard' ? '#e2453c' : '#5b9bd5'); g.fillStyle = '#fafafa'; g.fillRect(-8, -4, 8, 6); g.fillStyle = '#e8c227'; g.fillRect(3, 1, 5, 4); break;
    case 'antenna': g.beginPath(); g.moveTo(0, 10); g.lineTo(0, -10); g.stroke(); g.beginPath(); g.moveTo(-8, -4); g.lineTo(0, -10); g.lineTo(8, -4); g.stroke(); g.beginPath(); g.arc(0, -11, 3, 0, 7); fill('#e2453c'); g.beginPath(); roundRect(g, -6, 6, 12, 6, 2); fill('#8a8a8a'); break;
    case 'disk': g.beginPath(); roundRect(g, -10, -10, 20, 20, 2); fill('#3a3a8a'); g.fillStyle = '#c9ced4'; g.fillRect(-5, -10, 10, 7); g.fillStyle = '#fafafa'; g.fillRect(-6, 2, 12, 7); break;
    default: g.beginPath(); g.arc(0, 0, 9, 0, 7); fill(color);
  }
  g.restore();
}

// comic sound-effect starburst
// a hit or pickup word: glowing text with a soft burst of light behind it
export function starburst(g, text, x, y, col, k, rot) {
  const pop = k < 0.15 ? k / 0.15 * 1.25 : k < 0.25 ? 1.25 - (k - 0.15) / 0.1 * 0.25 : 1;
  const a = k > 0.75 ? 1 - (k - 0.75) / 0.25 : 1;
  g.save(); g.globalAlpha = Math.max(0, a); g.translate(x, y - k * 18); g.rotate(rot * 0.5); g.scale(pop, pop);
  g.font = '24px Pop';
  const tw = g.measureText(text).width;
  g.globalCompositeOperation = 'lighter';
  const gl = g.createRadialGradient(0, 0, 0, 0, 0, tw / 2 + 26); gl.addColorStop(0, 'rgba(255,240,210,0.32)'); gl.addColorStop(1, 'rgba(255,240,210,0)');
  g.fillStyle = gl; g.beginPath(); g.ellipse(0, 0, tw / 2 + 26, 30, 0, 0, 7); g.fill();
  g.globalCompositeOperation = 'source-over';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 4; g.strokeStyle = 'rgba(4,6,12,0.85)'; g.strokeText(text, 0, 1);
  g.shadowColor = col; g.shadowBlur = 14; g.fillStyle = col; g.fillText(text, 0, 1);
  g.restore();
}

// v2.42: guard break. A crack bursts off the shield, then a small plate sits over the trooper's head
// with a bar that drains while the opening lasts. Sentence case, our menu colours, never over anyone's body.
export function guardBreak(g, x, y, k, life, sx, sy) {
  const T = k * life; // seconds since the break
  const col = '#7fe3ff';
  // shards off the shield: short lines that fly out and fade in the first quarter second
  if (T < 0.28 && sx != null) {
    const q = T / 0.28, a = 1 - q;
    g.save(); g.globalAlpha = a; g.strokeStyle = col; g.lineCap = 'round'; g.lineWidth = 2.2 - q * 1.2;
    for (let i = 0; i < 7; i++) {
      const ang = -Math.PI / 2 + (i - 3) * 0.48, r0 = 6 + q * 12, r1 = r0 + 5 + (i % 2) * 4;
      g.beginPath(); g.moveTo(sx + Math.cos(ang) * r0, sy + Math.sin(ang) * r0); g.lineTo(sx + Math.cos(ang) * r1, sy + Math.sin(ang) * r1); g.stroke();
    }
    g.globalAlpha = a * 0.5; g.lineWidth = 1.5; g.beginPath(); g.arc(sx, sy, 4 + q * 16, 0, 7); g.stroke();
    g.restore();
  }
  // the plate: pops in, holds, slides up a little and fades at the end
  const pin = Math.min(1, T / 0.14), pop = pin < 1 ? 0.7 + pin * 0.38 : Math.max(1, 1.08 - (T - 0.14) / 0.12 * 0.08);
  const left = life - T, a = Math.min(1, pin * 1.5) * (left < 0.2 ? Math.max(0, left / 0.2) : 1);
  if (a <= 0) return;
  g.save(); g.globalAlpha = a; g.translate(x, y - 30 - (left < 0.2 ? (0.2 - left) * 30 : 0)); g.scale(pop, pop);
  g.font = '700 10px Cond'; const tw = g.measureText('Guard break').width;
  g.font = '600 6.5px PopT'; const sw = g.measureText('Hit now').width;
  const W = 22 + tw + 6 + sw + 8, H = 18, X = -W / 2, Y = -H;
  g.fillStyle = 'rgba(10,12,16,0.9)'; g.beginPath(); roundRect(g, X, Y, W, H, 3); g.fill();
  g.strokeStyle = 'rgba(127,227,255,0.45)'; g.lineWidth = 0.8; g.stroke();
  g.fillStyle = col; g.fillRect(X, Y + 2, 2, H - 4);
  // a small shield with a crack through it
  const ix = X + 11, iy = Y + H / 2 - 1.5;
  g.beginPath(); g.moveTo(ix - 4, iy - 5); g.lineTo(ix + 4, iy - 5); g.lineTo(ix + 4, iy); g.quadraticCurveTo(ix + 4, iy + 4, ix, iy + 6); g.quadraticCurveTo(ix - 4, iy + 4, ix - 4, iy); g.closePath();
  g.lineWidth = 1.3; g.strokeStyle = col; g.stroke();
  g.beginPath(); g.moveTo(ix + 0.5, iy - 5); g.lineTo(ix - 1.2, iy - 1); g.lineTo(ix + 1.4, iy + 1); g.lineTo(ix - 0.4, iy + 5.5); g.strokeStyle = '#f1ece0'; g.lineWidth = 1; g.stroke();
  g.textBaseline = 'middle'; g.textAlign = 'left';
  g.font = '700 10px Cond'; g.fillStyle = '#f1ece0'; g.fillText('Guard break', X + 19, Y + H / 2 - 1);
  g.font = '600 6.5px PopT'; g.fillStyle = col; g.fillText('Hit now', X + 19 + tw + 6, Y + H / 2 - 0.5);
  // how long the opening lasts
  const bw = W - 6; g.fillStyle = 'rgba(241,236,224,0.12)'; g.fillRect(X + 3, Y + H - 3, bw, 2);
  g.fillStyle = col; g.fillRect(X + 3, Y + H - 3, bw * Math.max(0, 1 - k), 2);
  // a small pointer down to the trooper
  g.fillStyle = 'rgba(10,12,16,0.9)'; g.beginPath(); g.moveTo(-3, 0); g.lineTo(3, 0); g.lineTo(0, 3.5); g.closePath(); g.fill();
  g.restore();
}

// v2.45.1: col is the bubble outline, the same speaker colour as the speech bubbles; the text is light like the radio bubbles
export function speechBubble(g, text, x, y, col = '#5b9bd5') {
  if (col === INK) col = '#5b9bd5';
  g.save(); g.font = '18px Pop';
  const tw = g.measureText(text).width, w = tw + 22, h = 30;
  const bx = x - w / 2, by = y - h - 14;
  g.beginPath(); roundRect(g, bx, by, w, h, 14); g.moveTo(x - 6, by + h); g.lineTo(x - 2, by + h + 11); g.lineTo(x + 6, by + h);
  g.fillStyle = 'rgba(8,12,22,0.82)'; g.fill(); g.lineWidth = 1.4; g.strokeStyle = col; g.stroke();
  g.fillStyle = '#f4ead6'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, x, by + h / 2 + 1);
  g.restore();
}
