// The Overrun: menu icons (inline SVG, drawn for this game) and painted kit icons for the shop cards.
import { drawRacket, drawFigure } from './figure.js';
import { charDef } from './save.js';
import { toolBase, gadgetBase, kitItem, rarityOf } from './kit.js';
import { itemSprite } from './itemart.js';

const S = (body, vb = '0 0 48 48') => `<svg viewBox="${vb}" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

// Simple bold shapes with a dark outline feel; colour comes from CSS (currentColor + --ic fill).
export const ICONS = {
  play: S('<path d="M15 9 L38 24 L15 39 Z" fill="currentColor"/>'),
  crowd: S('<circle cx="17" cy="16" r="6" fill="currentColor"/><circle cx="32" cy="18" r="5" fill="currentColor" opacity=".7"/><path d="M6 39c0-7 5-12 11-12s11 5 11 12" fill="currentColor"/><path d="M27 39c1-6 3-10 6-10s8 3 9 10" fill="currentColor" opacity=".7"/>'),
  door: S('<rect x="12" y="7" width="22" height="34" rx="3"/><path d="M34 41h6M8 41h4"/><circle cx="28" cy="25" r="2.2" fill="currentColor"/>'),
  key: S('<circle cx="15" cy="24" r="7"/><path d="M22 24h19M35 24v6M40 24v5"/>'),
  locker: S('<rect x="10" y="6" width="28" height="36" rx="4"/><path d="M24 6v36M15 13h4M15 17h4M29 13h4M29 17h4"/><path d="M19 27v4M29 27v4"/>'),
  shirt: S('<path d="M17 7 L24 11 L31 7 L42 14 L37 22 L33 20 V41 H15 V20 L11 22 L6 14 Z" fill="currentColor" fill-opacity=".25"/>'),
  book: S('<path d="M8 10c6-2 11-1 16 3 5-4 10-5 16-3v28c-6-2-11-1-16 3-5-4-10-5-16-3Z" fill="currentColor" fill-opacity=".2"/><path d="M24 13v28"/>'),
  gear: S('<circle cx="24" cy="24" r="6"/><path d="M24 5v6M24 37v6M5 24h6M37 24h6M10.6 10.6l4.2 4.2M33.2 33.2l4.2 4.2M10.6 37.4l4.2-4.2M33.2 14.8l4.2-4.2"/><circle cx="24" cy="24" r="13"/>'),
  pad: S('<path d="M13 15h22c6 0 9 5 9 12s-2 11-6 11c-3 0-5-4-8-6H18c-3 2-5 6-8 6-4 0-6-4-6-11s3-12 9-12Z" fill="currentColor" fill-opacity=".2"/><path d="M14 22v8M10 26h8"/><circle cx="33" cy="23" r="1.8" fill="currentColor"/><circle cx="37" cy="28" r="1.8" fill="currentColor"/>'),
  star: S('<path d="M24 6l5 11 12 1.4-9 8.2 2.6 12L24 32.6 13.4 38.6 16 26.6 7 18.4 19 17Z" fill="currentColor" fill-opacity=".3"/>'),
  scrap: S('<path d="M24 6l4 5 6-1 1 6 6 2-2 6 3 5-6 2-1 6-6-1-5 4-4-5-6 1-1-6-6-2 2-6-3-5 6-2 1-6 6 1Z" fill="currentColor"/><circle cx="24" cy="24" r="5" fill="#2a1a05" stroke="none"/>'),
  flag: S('<path d="M12 42V7"/><path d="M12 8h22l-5 8 5 8H12" fill="currentColor" fill-opacity=".85"/>'),
  page: S('<path d="M12 6h17l8 8v28H12Z" fill="currentColor" fill-opacity=".85"/><path d="M29 6v8h8" stroke="#0e0916"/>'),
  lock: S('<rect x="11" y="21" width="26" height="20" rx="4" fill="currentColor"/><path d="M16 21v-5a8 8 0 0 1 16 0v5"/>'),
  close: S('<path d="M14 14l20 20M34 14L14 34" stroke-width="6"/>'),
  heart: S('<path d="M24 40C10 30 6 23 6 17a9 9 0 0 1 18-2 9 9 0 0 1 18 2c0 6-4 13-18 23Z" fill="currentColor"/>'),
  bolt: S('<path d="M27 5L11 27h11l-3 16 18-24H26Z" fill="currentColor"/>'),
  shield: S('<path d="M24 5l15 6v11c0 10-7 17-15 21C16 39 9 32 9 22V11Z" fill="currentColor" fill-opacity=".3"/>'),
  boot: S('<path d="M14 6h12v18l14 7v8H10V24Z" fill="currentColor" fill-opacity=".3"/><path d="M10 33h30"/>'),
  home: S('<path d="M7 23L24 9l17 14"/><path d="M12 20v20h24V20"/><path d="M20 40V29h8v11"/>'),
  bag: S('<path d="M15 16V12a9 9 0 0 1 18 0v4"/><rect x="9" y="16" width="30" height="26" rx="4"/><path d="M9 26h30"/>'),
  trade: S('<path d="M8 17h28l-6-6M40 31H12l6 6"/>'),
  user: S('<circle cx="24" cy="16" r="8" fill="currentColor"/><path d="M8 42c0-9 7-15 16-15s16 6 16 15" fill="currentColor"/>'),
};

export function icon(name, cls = '') {
  const s = document.createElement('span');
  s.className = 'ic ' + cls;
  s.innerHTML = ICONS[name] || '';
  return s;
}

const INK = '#0e0916';
function grenade(g) {
  g.fillStyle = '#5f7a3a'; g.strokeStyle = INK; g.lineWidth = 2.6;
  g.beginPath(); g.ellipse(0, 3, 10, 12, 0, 0, 7); g.fill(); g.stroke();
  g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1.4;
  for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(-9, 3 + i * 5); g.lineTo(9, 3 + i * 5); g.stroke(); }
  g.fillStyle = '#9aa0a8'; g.strokeStyle = INK; g.lineWidth = 2.2; g.fillRect(-4, -12, 8, 5); g.strokeRect(-4, -12, 8, 5);
  g.beginPath(); g.arc(7, -11, 4, 0, 7); g.stroke();
}
// v2.19: the foods
function food(g, id) {
  g.strokeStyle = INK; g.lineWidth = 2.4;
  if (id === 'apple') { g.fillStyle = '#c8322a'; g.beginPath(); g.arc(-4, 3, 9, 0, 7); g.arc(4, 3, 9, 0, 7); g.fill(); g.stroke(); g.strokeStyle = '#4a2e16'; g.beginPath(); g.moveTo(0, -5); g.lineTo(2, -12); g.stroke(); g.fillStyle = '#5fa040'; g.beginPath(); g.ellipse(6, -10, 5, 2.5, -0.5, 0, 7); g.fill(); }
  else if (id === 'bar') { g.fillStyle = '#d98a2b'; g.beginPath(); g.rect(-13, -5, 26, 11); g.fill(); g.stroke(); g.fillStyle = '#f4ead6'; g.fillRect(-6, -5, 12, 11); g.fillStyle = INK; g.fillRect(-4, -2, 8, 2); g.fillRect(-4, 2, 6, 1.5); }
  else if (id === 'sandwich') { g.fillStyle = '#e6c37a'; g.beginPath(); g.moveTo(-13, 8); g.lineTo(13, 8); g.lineTo(0, -12); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#6aa84f'; g.fillRect(-9, 2, 18, 2.5); g.fillStyle = '#c0504d'; g.fillRect(-7, -1, 14, 2.5); }
  else if (id === 'soup') { g.fillStyle = '#b8bec6'; g.beginPath(); g.rect(-9, -11, 18, 22); g.fill(); g.stroke(); g.fillStyle = '#c0392b'; g.fillRect(-9, -5, 18, 10); g.fillStyle = '#f4ead6'; g.fillRect(-5, -2, 10, 4); }
  else { g.fillStyle = '#d8a35a'; g.beginPath(); g.ellipse(0, 4, 14, 7, 0, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#7a3a5e'; g.beginPath(); g.ellipse(0, 1, 11, 4, 0, 0, 7); g.fill(); g.strokeStyle = '#f0d9a8'; g.lineWidth = 1.6; for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(-8 + i, 1); g.lineTo(8 + i, 1 + i * 2); g.stroke(); } }
}
function smoke(g) {
  g.strokeStyle = INK; g.lineWidth = 2.6;
  g.fillStyle = '#7d8590'; g.beginPath(); g.ellipse(0, 4, 13, 8, 0, 0, 7); g.fill(); g.stroke();
  g.fillStyle = '#4a5058'; g.fillRect(-13, 2, 26, 4);
  g.fillStyle = 'rgba(220,226,232,.9)';
  for (const [x, y, r] of [[-6, -9, 6], [3, -13, 7], [10, -6, 5]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
}
function flash(g) {
  g.strokeStyle = INK; g.lineWidth = 2.6;
  g.fillStyle = '#e8d23c'; g.beginPath(); g.roundRect ? g.roundRect(-7, -12, 14, 24, 3) : g.rect(-7, -12, 14, 24); g.fill(); g.stroke();
  g.fillStyle = '#2b2b2b'; g.fillRect(-7, -4, 14, 5);
  g.fillStyle = '#fff8d0'; g.beginPath();
  for (let i = 0; i < 16; i++) { const r = i % 2 ? 3 : 9, a = i * Math.PI / 8; g.lineTo(Math.cos(a) * r, -18 + Math.sin(a) * r); }
  g.fill();
}

// paint one kit item, centred, onto a small canvas
// v2.9: every item is drawn on a scratch canvas, measured, then fitted into the middle of its tile,
// so a long sledgehammer and a small grenade both sit centred and fill the same space.
const fitCache = new Map();
function fitted(key, draw) {
  if (fitCache.has(key)) return fitCache.get(key);
  const S = 240, c = makeCanvas(S, S), g = c.getContext('2d');
  g.save(); g.translate(S / 2, S / 2); draw(g); g.restore();
  let x0 = S, y0 = S, x1 = -1, y1 = -1;
  try {
    const d = g.getImageData(0, 0, S, S).data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (d[(y * S + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  } catch (e) { x0 = 0; y0 = 0; x1 = S - 1; y1 = S - 1; }
  if (x1 < 0) { x0 = 0; y0 = 0; x1 = S - 1; y1 = S - 1; }
  const out = { c, x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  if (fitCache.size > 300) fitCache.clear();
  fitCache.set(key, out);
  return out;
}
export function paintKit(cv, slot, id, look) {
  const g = cv.getContext('2d'), w = cv.width, h = cv.height;
  g.clearRect(0, 0, w, h);
  const gr = g.createRadialGradient(w / 2, h * 0.55, 4, w / 2, h * 0.5, w * 0.6);
  gr.addColorStop(0, 'rgba(255,220,150,.28)'); gr.addColorStop(1, 'rgba(255,220,150,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  // v2.34: every item has its own painted picture (the same one you hold, wear and see on the ground)
  const S = itemSprite(slot, id);
  if (S) {
    const box0 = slot === 'armor' ? 0.84 : slot === 'gadget' ? 0.66 : 0.8;
    const k0 = Math.min((w * box0) / S.w, (h * box0) / S.h), dw0 = S.w * k0, dh0 = S.h * k0;
    // long items lie on a slant so they fill the square like a loot card
    if ((slot === 'tool') && S.h > S.w * 1.6) { const a = -0.78, kk = Math.min((w * 0.94) / (Math.abs(S.w * Math.cos(a)) + Math.abs(S.h * Math.sin(a))), (h * 0.94) / (Math.abs(S.w * Math.sin(a)) + Math.abs(S.h * Math.cos(a)))); g.save(); g.translate(w / 2, h / 2); g.rotate(-a); g.drawImage(S.c, -S.w * kk / 2, -S.h * kk / 2, S.w * kk, S.h * kk); g.restore(); return; }
    g.drawImage(S.c, (w - dw0) / 2, (h - dh0) / 2, dw0, dh0); return;
  }
  let f;
  if (slot === 'tool') f = fitted('tool:' + id, (q) => { q.scale(3, 3); drawRacket(q, 0, 0, -1.185, 0, (c) => c, INK, null, toolBase(id)); });
  else if (slot === 'gadget') f = fitted('gadget:' + id, (q) => { q.scale(4, 4); const b = gadgetBase(id); if (b === 'food') food(q, id); else if (b === 'smoke') smoke(q); else if (b === 'flash') flash(q); else if (b === 'rattle') rattle(q); else grenade(q); });
  else if (slot === 'gun') f = fitted('gun:' + id, (q) => { q.scale(4, 4); sidearm(q, id); });
  else {
    // v2.13: the armour piece on its own, not a person wearing it
    f = fitted('armor:' + id, (q) => { q.scale(3.2, 3.2); armorPiece(q, id); });
  }
  const box = slot === 'armor' ? 0.84 : slot === 'gadget' ? 0.62 : 0.74;
  const k = Math.min((w * box) / f.w, (h * box) / f.h);
  const dw = f.w * k, dh = f.h * k;
  g.drawImage(f.c, f.x, f.y, f.w, f.h, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

// a small painted scene for each chapter card: the chapter's own night sky plus a silhouette that
// says what the place is (the highway, the houses, the drone yard, the tower)
import { drawBackdrop, makeCanvas } from './art.js';
const chBg = {};
const CH_THEME = { 1: 'highway', 2: 'street', 3: 'yard', 4: 'tower', 5: 'street' };
export function paintChapter(cv, n, t = 0) {
  const g = cv.getContext('2d'), w = cv.width, h = cv.height;
  try {
    let B = chBg[n];
    if (!B) { B = chBg[n] = makeCanvas(640, 360); drawBackdrop(B.getContext('2d'), CH_THEME[n] || 'highway', { x: 200 + n * 340, y: 0 }, 640, 360, 'high'); }
    const sc = Math.max(w / B.width, h / B.height);
    g.drawImage(B, (w - B.width * sc) / 2, (h - B.height * sc) * 0.55, B.width * sc, B.height * sc);
  } catch (e) { console.warn('chapter art', e && e.message); g.fillStyle = '#152440'; g.fillRect(0, 0, w, h); }
  const ink = '#07050b', gy = h * 0.8;
  g.fillStyle = ink;
  const win = (x, y, c) => { g.fillStyle = c; g.fillRect(x, y, 4, 5); g.fillStyle = ink; };
  if (n === 1) {
    g.fillRect(0, gy, w, h - gy);
    g.fillStyle = '#1a1d28'; g.fillRect(0, gy + 4, w, 14); g.fillStyle = 'rgba(255,220,140,.7)';
    for (let x = 6; x < w; x += 34) g.fillRect(x, gy + 10, 16, 2);
    g.fillStyle = ink; g.fillRect(w * 0.12, gy - 46, 5, 46); g.fillRect(w * 0.12, gy - 46, 26, 4);
    const cx = w * 0.58; g.beginPath(); g.moveTo(cx - 40, gy + 4); g.lineTo(cx - 36, gy - 12); g.lineTo(cx - 18, gy - 24); g.lineTo(cx + 18, gy - 24); g.lineTo(cx + 34, gy - 12); g.lineTo(cx + 42, gy + 4); g.fill();
    const hl = g.createRadialGradient(cx + 44, gy - 8, 2, cx + 44, gy - 8, 70); hl.addColorStop(0, 'rgba(255,236,180,.85)'); hl.addColorStop(1, 'rgba(255,236,180,0)');
    g.fillStyle = hl; g.beginPath(); g.moveTo(cx + 40, gy - 10); g.lineTo(w, gy - 40); g.lineTo(w, gy + 18); g.fill();
  } else if (n === 2) {
    g.fillRect(0, gy, w, h - gy);
    [[0.06, 62, 52], [0.38, 74, 60], [0.72, 64, 50]].forEach(([fx, bw, bh], i) => {
      const x = fx * w; g.fillStyle = ink; g.fillRect(x, gy - bh, bw, bh);
      g.beginPath(); g.moveTo(x - 6, gy - bh); g.lineTo(x + bw / 2, gy - bh - 26); g.lineTo(x + bw + 6, gy - bh); g.fill();
      win(x + 10, gy - bh + 12, 'rgba(255,200,120,.9)'); win(x + bw - 16, gy - bh + 12, i === 1 ? 'rgba(255,200,120,.9)' : 'rgba(120,110,160,.5)');
      g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(x + bw / 2 - 6, gy - 18, 12, 18);
    });
  } else if (n === 3) {
    g.fillRect(0, gy, w, h - gy);
    g.strokeStyle = ink; g.lineWidth = 2; for (let x = 0; x < w; x += 12) { g.beginPath(); g.moveTo(x, gy - 30); g.lineTo(x, gy); g.stroke(); }
    g.beginPath(); g.moveTo(0, gy - 30); g.lineTo(w, gy - 30); g.moveTo(0, gy - 16); g.lineTo(w, gy - 16); g.stroke();
    g.fillRect(w * 0.66, gy - 58, 60, 58); g.fillRect(w * 0.1, gy - 40, 44, 40);
    [[0.3, 0.3], [0.52, 0.18], [0.8, 0.36]].forEach(([fx, fy], i) => {
      const x = fx * w, y = fy * h + Math.sin(t * 2 + i) * 3;
      g.fillStyle = ink; g.beginPath(); g.ellipse(x, y, 12, 5, 0, 0, 7); g.fill(); g.fillRect(x - 18, y - 6, 36, 2);
      g.fillStyle = 'rgba(255,70,60,.95)'; g.beginPath(); g.arc(x, y + 2, 2.2, 0, 7); g.fill();
      const sp = g.createLinearGradient(x, y, x, gy); sp.addColorStop(0, 'rgba(160,255,210,.28)'); sp.addColorStop(1, 'rgba(160,255,210,0)');
      g.fillStyle = sp; g.beginPath(); g.moveTo(x - 3, y + 4); g.lineTo(x + 3, y + 4); g.lineTo(x + 22, gy); g.lineTo(x - 22, gy); g.fill();
    });
  } else {
    g.fillRect(0, gy, w, h - gy);
    const tx = w * 0.62; g.beginPath(); g.moveTo(tx - 28, gy); g.lineTo(tx - 20, h * 0.12); g.lineTo(tx, h * 0.02); g.lineTo(tx + 20, h * 0.12); g.lineTo(tx + 28, gy); g.fill();
    for (let y = h * 0.2; y < gy - 8; y += 10) { win(tx - 12, y, 'rgba(255,90,70,.7)'); win(tx + 8, y + 4, 'rgba(255,90,70,.45)'); }
    g.fillStyle = 'rgba(226,69,60,.95)'; g.beginPath(); g.arc(tx, h * 0.2, 7, 0, 7); g.fill();
    g.fillStyle = ink; g.fillRect(w * 0.08, gy - 50, 36, 50); g.fillRect(w * 0.26, gy - 34, 40, 34); g.fillRect(w * 0.84, gy - 44, 40, 44);
    const a = Math.sin(t * 0.8) * 0.4; g.save(); g.translate(tx, h * 0.12); g.rotate(a);
    const sl = g.createLinearGradient(0, 0, 0, h); sl.addColorStop(0, 'rgba(255,200,180,.3)'); sl.addColorStop(1, 'rgba(255,200,180,0)');
    g.fillStyle = sl; g.beginPath(); g.moveTo(0, 0); g.lineTo(-30, h); g.lineTo(30, h); g.fill(); g.restore();
  }
  const vg = g.createLinearGradient(0, 0, 0, h); vg.addColorStop(0.45, 'rgba(14,9,22,0)'); vg.addColorStop(1, 'rgba(14,9,22,.85)');
  g.fillStyle = vg; g.fillRect(0, 0, w, h);
}

// a small box with a crank: the rattle gadgets
function rattle(g) {
  g.lineWidth = 1.6; g.strokeStyle = INK;
  g.fillStyle = '#8a6a3a'; g.fillRect(-8, -7, 16, 14); g.strokeRect(-8, -7, 16, 14);
  g.fillStyle = '#c9a46a'; g.fillRect(-6, -5, 12, 3);
  g.beginPath(); g.moveTo(8, 0); g.lineTo(12, 0); g.lineTo(12, -6); g.stroke();
  g.strokeStyle = 'rgba(255,240,200,.7)'; g.lineWidth = 1; for (const r of [11, 14]) { g.beginPath(); g.arc(0, 0, r, -2.4, -0.9); g.stroke(); }
}
// sidearms: a body, a barrel and a grip, sized and coloured by the item
function sidearm(g, id) {
  if (id === 'none') { g.strokeStyle = 'rgba(244,234,214,.35)'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 10, 0, 7); g.moveTo(-7, 7); g.lineTo(7, -7); g.stroke(); return; }
  const it = kitItem('gun', id), col = rarityOf(it).col;
  const len = 12 + Math.min(10, it.spd / 110), bar = it.burst > 1 ? it.burst : 1;
  g.lineWidth = 1.6; g.strokeStyle = INK;
  if (id === 'sling') {
    g.strokeStyle = '#8a6a3a'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 12); g.lineTo(0, 2); g.lineTo(-7, -9); g.moveTo(0, 2); g.lineTo(7, -9); g.stroke();
    g.strokeStyle = col; g.lineWidth = 1.4; g.beginPath(); g.moveTo(-7, -9); g.quadraticCurveTo(0, -2, 7, -9); g.stroke(); return;
  }
  g.fillStyle = '#3a3f48'; g.beginPath(); g.moveTo(-len / 2, -5); g.lineTo(len / 2, -5); g.lineTo(len / 2, 1); g.lineTo(-len / 2 + 6, 1); g.lineTo(-len / 2 + 4, 10); g.lineTo(-len / 2 - 2, 10); g.lineTo(-len / 2, 1); g.closePath(); g.fill(); g.stroke();
  for (let i = 0; i < bar; i++) { g.fillStyle = '#5a6170'; g.fillRect(len / 2, -5 + i * 2.2, 7, 2); g.strokeRect(len / 2, -5 + i * 2.2, 7, 2); }
  g.fillStyle = col; g.fillRect(-len / 2 + 2, -3.5, len - 4, 2);
  if (it.pierce) { g.fillStyle = '#e8eef8'; g.beginPath(); g.moveTo(len / 2 + 9, -4); g.lineTo(len / 2 + 13, -2.5); g.lineTo(len / 2 + 9, -1); g.fill(); }
}

// v2.13: armour drawn as the piece itself
const ARMOR_LOOK = {
  none: ['#8f99a8', 'tee'], hoodie: ['#6b7f99', 'hood'], helmet: ['#e2453c', 'helmet'], puffer: ['#d98a2b', 'puffer'],
  vest: ['#5a6a48', 'vest'], runner: ['#3a7fb5', 'jacket'], pads: ['#4f5a66', 'pads'], poncho: ['#6d7a4a', 'poncho'],
  riot: ['#2f3440', 'riot'], kevlar: ['#3c4250', 'hood'], track: ['#2a8f6a', 'jacket'], cloak: ['#2a2638', 'poncho'],
  plate: ['#4a1c1c', 'riot'], courier: ['#c9772b', 'jacket'], coat: ['#7a1f1f', 'coat'], ghost: ['#8d96a0', 'poncho'],
};
function armorPiece(g, id) {
  const base = (kitItem('armor', id) || {}).base || 'none';
  const [col0, shape0] = ARMOR_LOOK[id] || (base === 'riot' ? ['#2f3440', 'riot'] : base === 'runner' ? ['#3a7fb5', 'jacket'] : base === 'vest' ? ['#5a6a48', 'vest'] : ['#8f99a8', 'tee']);
  const col = col0, shape = shape0;
  const dark = (c, k) => { const n = parseInt(c.slice(1), 16); const r = Math.max(0, ((n >> 16) & 255) * k) | 0, gg = Math.max(0, ((n >> 8) & 255) * k) | 0, b = Math.max(0, (n & 255) * k) | 0; return `rgb(${r},${gg},${b})`; };
  g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = 1.6;
  const fillStroke = () => { g.fill(); g.stroke(); };
  if (shape === 'helmet') {
    g.fillStyle = col; g.beginPath(); g.moveTo(-11, 3); g.quadraticCurveTo(-11, -11, 0, -11); g.quadraticCurveTo(11, -11, 11, 3); g.lineTo(-11, 3); g.closePath(); fillStroke();
    g.fillStyle = dark(col, 0.6); for (const x of [-5, 0, 5]) { g.beginPath(); g.ellipse(x, -6, 1.3, 3, 0, 0, 7); g.fill(); }
    g.fillStyle = '#2b2b2b'; g.beginPath(); g.rect(-12, 2, 24, 3); fillStroke();
    g.beginPath(); g.moveTo(-8, 5); g.quadraticCurveTo(0, 12, 8, 5); g.stroke();
    return;
  }
  // body: shoulders, sleeves and torso
  const sleeve = shape === 'vest' || shape === 'riot' || shape === 'pads' ? 0 : shape === 'tee' ? 4 : 9;
  g.fillStyle = col; g.beginPath();
  g.moveTo(-5, -12); g.lineTo(-11, -9);
  if (sleeve) { g.lineTo(-11 - sleeve * 0.6, -9 + sleeve); g.lineTo(-8 - sleeve * 0.4, -7 + sleeve * 1.15); g.lineTo(-8, -3); }
  g.lineTo(-9, shape === 'coat' ? 18 : shape === 'poncho' ? 13 : 11); g.lineTo(9, shape === 'coat' ? 18 : shape === 'poncho' ? 13 : 11);
  if (sleeve) { g.lineTo(8, -3); g.lineTo(8 + sleeve * 0.4, -7 + sleeve * 1.15); g.lineTo(11 + sleeve * 0.6, -9 + sleeve); }
  g.lineTo(11, -9); g.lineTo(5, -12); g.quadraticCurveTo(0, -8, -5, -12); g.closePath(); fillStroke();
  if (shape === 'poncho') { g.fillStyle = dark(col, 0.8); g.beginPath(); g.moveTo(-12, -6); g.lineTo(-14, 10); g.lineTo(-9, 13); g.lineTo(-9, -4); g.closePath(); fillStroke(); g.beginPath(); g.moveTo(12, -6); g.lineTo(14, 10); g.lineTo(9, 13); g.lineTo(9, -4); g.closePath(); fillStroke(); }
  if (shape === 'hood' || shape === 'poncho') { g.fillStyle = dark(col, 0.75); g.beginPath(); g.moveTo(-6, -12); g.quadraticCurveTo(-7, -19, 0, -19); g.quadraticCurveTo(7, -19, 6, -12); g.quadraticCurveTo(0, -8, -6, -12); g.closePath(); fillStroke(); }
  // details
  g.lineWidth = 1;
  if (shape === 'vest' || shape === 'puffer') { g.strokeStyle = dark(col, 0.55); for (let k = 0; k < 4; k++) { const y = -7 + k * 4.5; g.beginPath(); g.moveTo(-8, y); g.lineTo(8, y); g.stroke(); } }
  if (shape === 'riot' || shape === 'pads') {
    g.strokeStyle = INK; g.lineWidth = 1.4; g.fillStyle = dark(col, 0.7);
    for (const x of [-11, 11]) { g.beginPath(); g.ellipse(x, -9, 4, 3, 0, 0, 7); g.fill(); g.stroke(); }
    g.fillStyle = dark(col, 1.25); g.beginPath(); g.rect(-6, -6, 12, 10); g.fill(); g.stroke();
    if (shape === 'riot') { g.fillStyle = '#ff9d3d'; g.fillRect(-8, 6, 16, 1.8); }
  }
  if (shape === 'jacket' || shape === 'coat' || shape === 'hood') { g.strokeStyle = INK; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, -9); g.lineTo(0, shape === 'coat' ? 18 : 11); g.stroke(); }
  if (shape === 'jacket') { g.strokeStyle = '#7fe3ff'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(-9, -1); g.lineTo(-1, 3); g.moveTo(9, -1); g.lineTo(1, 3); g.stroke(); }
  if (shape === 'coat') { g.fillStyle = '#e2453c'; g.beginPath(); g.arc(-4.5, -2, 1.4, 0, 7); g.arc(-4.5, 4, 1.4, 0, 7); g.fill(); }
  if (shape === 'tee') { g.strokeStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.moveTo(-4, 0); g.quadraticCurveTo(0, 2, 4, 0); g.stroke(); }
  g.fillStyle = 'rgba(255,255,255,0.14)'; g.beginPath(); g.ellipse(-4, -6, 3, 1.4, -0.4, 0, 7); g.fill();
}
