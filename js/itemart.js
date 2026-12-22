// The Overrun — v2.34 item art. Every weapon, sidearm, gadget and armour piece has its own look, painted with
// materials (metal, wood, leather, cloth, rubber, plastic), wear, and trim that gets richer with rarity.
// Each item is painted once at high resolution into a small picture and reused: in your hand, on the ground,
// in the inventory, at the dealers and in the loot pop-up, so they all match.
import { kitItem, rarityOf } from './kit.js';

const INK = '#0e0916';
const K = 4; // pictures are painted 4x larger than they are drawn in the world
import { makeCanvas } from './art.js';
let own = null;
const mk = (w, h) => { if (own) return own(w, h); try { return makeCanvas(w, h); } catch (e) { return null; } };
export function setItemCanvasFactory(f) { own = f; }

// ---- small helpers
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function rgb(hex) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function sh(hex, f) { let [r, g, b] = rgb(hex); if (f >= 0) { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; } else { r *= 1 + f; g *= 1 + f; b *= 1 + f; } return `rgb(${r | 0},${g | 0},${b | 0})`; }
function rgba(hex, a) { const [r, g, b] = rgb(hex); return `rgba(${r},${g},${b},${a})`; }
function rr(g, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
const RAR = ['#b9bfcc', '#5dd67a', '#4fa3ff', '#b26bff', '#ffb020', '#ff4d6d'];

// a closed path is built by `path(g)`; these fill it with a material and outline it
function outline(g, path, w = 1.6) { path(g); g.lineWidth = w; g.strokeStyle = INK; g.lineJoin = 'round'; g.stroke(); }
// metal: a light band along the length, darker edges, a bright glint and fine scratches
function metal(g, path, col, x0, y0, x1, y1, o = {}) {
  path(g); const gr = g.createLinearGradient(x0, y0, x1, y1);
  gr.addColorStop(0, sh(col, -0.45)); gr.addColorStop(0.32, sh(col, 0.35)); gr.addColorStop(0.42, sh(col, 0.6)); gr.addColorStop(0.55, col); gr.addColorStop(1, sh(col, -0.5));
  g.fillStyle = gr; g.fill();
  if (o.scratch !== 0) { g.save(); path(g); g.clip(); const R = rng(o.seed || 7); g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 0.25; g.beginPath(); for (let i = 0; i < (o.scratch || 6); i++) { const x = x0 + (x1 - x0) * R() + (R() - 0.5) * 8, y = y0 + (y1 - y0) * R() + (R() - 0.5) * 30; g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 4, y + (R() - 0.5) * 6); } g.stroke(); g.restore(); }
}
// wood: warm gradient with grain lines that follow the length and a knot or two
function wood(g, path, col, bx, by, bw, bh, seed = 3, vertical = true) {
  path(g); const gr = vertical ? g.createLinearGradient(bx, 0, bx + bw, 0) : g.createLinearGradient(0, by, 0, by + bh);
  gr.addColorStop(0, sh(col, -0.3)); gr.addColorStop(0.4, sh(col, 0.15)); gr.addColorStop(1, sh(col, -0.35)); g.fillStyle = gr; g.fill();
  g.save(); path(g); g.clip(); const R = rng(seed);
  g.strokeStyle = rgba('#3a2010', 0.32); g.lineWidth = 0.35; g.beginPath();
  for (let i = 0; i < 9; i++) { const p = (vertical ? bx : by) + ((vertical ? bw : bh) * (i + R() * 0.6)) / 9; const a = R() * 6, amp = 0.4 + R() * 0.6; for (let k = 0; k <= 12; k++) { const q = (vertical ? by : bx) + ((vertical ? bh : bw) * k) / 12, d = Math.sin(k * 0.9 + a) * amp; if (vertical) (k ? g.lineTo(p + d, q) : g.moveTo(p + d, q)); else (k ? g.lineTo(q, p + d) : g.moveTo(q, p + d)); } }
  g.stroke();
  for (let i = 0; i < 2; i++) { const x = bx + bw * (0.3 + R() * 0.4), y = by + bh * (0.2 + R() * 0.6); g.fillStyle = rgba('#3a2010', 0.35); g.beginPath(); g.ellipse(x, y, vertical ? 0.9 : 1.8, vertical ? 1.8 : 0.9, 0, 0, 7); g.fill(); }
  g.restore();
}
// grip wrap: diagonal bands with a stitched edge (leather or tape)
function wrap(g, x, y0, y1, w, col, stitch = true) {
  g.save(); g.beginPath(); g.rect(x - w / 2, y0, w, y1 - y0); g.clip();
  g.fillStyle = sh(col, -0.15); g.fillRect(x - w / 2, y0, w, y1 - y0);
  g.strokeStyle = sh(col, 0.25); g.lineWidth = 0.8;
  g.beginPath(); for (let y = y0 - w; y < y1 + w; y += 1.8) { g.moveTo(x - w / 2, y); g.lineTo(x + w / 2, y - w * 0.7); } g.stroke();
  g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 0.4; g.beginPath(); for (let y = y0 - w + 0.7; y < y1 + w; y += 1.8) { g.moveTo(x - w / 2, y); g.lineTo(x + w / 2, y - w * 0.7); } g.stroke();
  g.restore();
  if (stitch) { g.fillStyle = 'rgba(255,240,210,0.5)'; for (let y = y0 + 0.8; y < y1; y += 1.4) g.fillRect(x + w / 2 - 0.7, y, 0.35, 0.6); }
  g.lineWidth = 1.4; g.strokeStyle = INK; g.strokeRect(x - w / 2, y0, w, y1 - y0);
}
// cloth: a soft fill with a fine weave
function cloth(g, path, col, bx, by, bw, bh, weave = 1) {
  path(g); const gr = g.createLinearGradient(bx, by, bx + bw * 0.4, by + bh); gr.addColorStop(0, sh(col, 0.18)); gr.addColorStop(1, sh(col, -0.3)); g.fillStyle = gr; g.fill();
  if (weave) { g.save(); path(g); g.clip(); g.strokeStyle = 'rgba(0,0,0,0.14)'; g.lineWidth = 0.3; g.beginPath(); for (let i = -bh; i < bw + bh; i += 1.1) { g.moveTo(bx + i, by); g.lineTo(bx + i - bh, by + bh); } g.stroke(); g.strokeStyle = 'rgba(255,255,255,0.07)'; g.beginPath(); for (let i = 0; i < bw + bh; i += 1.1) { g.moveTo(bx + i, by); g.lineTo(bx + i + bh * 0.2, by + bh); } g.stroke(); g.restore(); }
}
// plastic / rubber: smooth with a soft top light
function plastic(g, path, col, bx, by, bw, bh, gloss = 0.35) {
  path(g); const gr = g.createLinearGradient(0, by, 0, by + bh); gr.addColorStop(0, sh(col, gloss)); gr.addColorStop(0.5, col); gr.addColorStop(1, sh(col, -0.4)); g.fillStyle = gr; g.fill();
}
function rivet(g, x, y, r = 0.9) { g.fillStyle = '#c9ced6'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.fillStyle = 'rgba(0,0,0,0.5)'; g.beginPath(); g.arc(x + r * 0.3, y + r * 0.3, r * 0.55, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillRect(x - r * 0.5, y - r * 0.5, r * 0.45, r * 0.45); }
function glint(g, x, y, s = 2) { g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = 'rgba(255,255,255,0.85)'; g.beginPath(); g.moveTo(x, y - s); g.lineTo(x + s * 0.22, y - s * 0.22); g.lineTo(x + s, y); g.lineTo(x + s * 0.22, y + s * 0.22); g.lineTo(x, y + s); g.lineTo(x - s * 0.22, y + s * 0.22); g.lineTo(x - s, y); g.lineTo(x - s * 0.22, y - s * 0.22); g.closePath(); g.fill(); g.restore(); }
// rarity trim: from a plain band (uncommon) to engraved lines (epic), gold inlay (legendary) and a glowing seam (mythic)
function trim(g, r, x0, y0, x1, y1, w = 1.2) {
  if (r < 1) return;
  const col = RAR[r];
  g.save(); g.lineCap = 'round';
  if (r >= 5) { g.globalCompositeOperation = 'lighter'; g.strokeStyle = rgba(col, 0.45); g.lineWidth = w * 3.2; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); g.globalCompositeOperation = 'source-over'; }
  g.strokeStyle = r >= 4 ? '#ffd76a' : col; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  if (r >= 4) { g.strokeStyle = 'rgba(120,70,0,0.8)'; g.lineWidth = w * 0.35; g.beginPath(); g.moveTo(x0 + 0.3, y0 + 0.3); g.lineTo(x1 + 0.3, y1 + 0.3); g.stroke(); }
  g.restore();
}
function engrave(g, r, cx, cy, s) {
  if (r < 3) return;
  g.save(); g.strokeStyle = r >= 4 ? 'rgba(255,215,106,0.9)' : 'rgba(220,200,255,0.75)'; g.lineWidth = 0.4; g.beginPath();
  for (let i = 0; i < 3; i++) { g.moveTo(cx - s, cy + i * s * 0.6); g.bezierCurveTo(cx - s * 0.3, cy - s * 0.5 + i * s * 0.6, cx + s * 0.3, cy + s * 0.5 + i * s * 0.6, cx + s, cy + i * s * 0.6); }
  g.stroke(); g.restore();
}
function aura(g, r, cx, cy, rad) {
  if (r < 4) return;
  g.save(); g.globalCompositeOperation = 'destination-over'; const gr = g.createRadialGradient(cx, cy, 0, cx, cy, rad); gr.addColorStop(0, rgba(RAR[r], r >= 5 ? 0.45 : 0.28)); gr.addColorStop(1, rgba(RAR[r], 0)); g.fillStyle = gr; g.fillRect(cx - rad, cy - rad, rad * 2, rad * 2); g.restore();
}

// ================= WEAPONS (grip at 0,0, the head toward -y) =================
function handle(g, len, col, grip = '#2a2430', gripLen = 9, w = 2.6, matl = 'wood', seed = 1) {
  const p = (q) => { rr(q, -w / 2, -len, w, len + 3, w / 2); };
  if (matl === 'wood') wood(g, p, col, -w / 2, -len, w, len + 3, seed); else if (matl === 'metal') metal(g, p, col, -w / 2, 0, w / 2, 0, { seed }); else plastic(g, p, col, -w / 2, -len, w, len + 3);
  outline(g, p, 1.5);
  if (gripLen) wrap(g, 0, -gripLen + 3, 3, w + 0.6, grip);
}
function racketHead(g, cy, rx, ry, frame, string, gut = 2.2, r = 0) {
  const p = (q) => { q.beginPath(); q.ellipse(0, cy, rx, ry, 0, 0, 7); };
  g.save(); p(g); g.fillStyle = 'rgba(200,225,240,0.1)'; g.fill(); g.clip();
  g.strokeStyle = string; g.lineWidth = 0.42; g.beginPath(); for (let k = -rx; k <= rx; k += gut) { g.moveTo(k, cy - ry); g.lineTo(k, cy + ry); } for (let k = -ry; k <= ry; k += gut) { g.moveTo(-rx, cy + k); g.lineTo(rx, cy + k); } g.stroke();
  g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 0.25; g.beginPath(); for (let k = -rx + 0.4; k <= rx; k += gut) { g.moveTo(k, cy - ry); g.lineTo(k, cy + ry); } g.stroke();
  g.restore();
  g.beginPath(); g.ellipse(0, cy, rx, ry, 0, 0, 7); g.lineWidth = 3.4; g.strokeStyle = INK; g.stroke();
  const fr = g.createLinearGradient(-rx, cy, rx, cy); fr.addColorStop(0, sh(frame, -0.3)); fr.addColorStop(0.35, sh(frame, 0.45)); fr.addColorStop(1, sh(frame, -0.4));
  g.beginPath(); g.ellipse(0, cy, rx, ry, 0, 0, 7); g.lineWidth = 1.9; g.strokeStyle = fr; g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 0.5; g.beginPath(); g.ellipse(0, cy, rx - 0.6, ry - 0.6, 0, 3.6, 4.6); g.stroke();
  // throat
  g.beginPath(); g.moveTo(-1.6, cy + ry); g.lineTo(-1.2, cy + ry + 4); g.lineTo(1.2, cy + ry + 4); g.lineTo(1.6, cy + ry); g.fillStyle = sh(frame, -0.2); g.fill(); g.lineWidth = 1.2; g.strokeStyle = INK; g.stroke();
}
const TOOLS = {
  racket(g, r) { handle(g, 12, '#7a4b9c', '#e8e0d0', 9, 2.4, 'plastic'); racketHead(g, -21, 7.6, 10.6, '#9b3fb5', '#f2f0e8', 2.3, r); trim(g, r, -7.4, -21, -5.6, -26); },
  squash(g, r) { handle(g, 14, '#2c7a8a', '#1e2228', 9, 2.2, 'plastic'); racketHead(g, -24, 7, 9.2, '#2ab3c4', '#e8f4f0', 2.1, r); g.fillStyle = '#ffd34a'; g.beginPath(); g.ellipse(0, -31.5, 2, 1.2, 0, 0, 7); g.fill(); trim(g, r, -6.5, -24, -4.8, -29); },
  badminton(g, r) { handle(g, 20, '#c9ced4', '#3a7fb5', 8, 1.6, 'metal'); racketHead(g, -29, 5.6, 8.2, '#e2453c', '#ffffff', 1.6, r); trim(g, r, -5.4, -29, -4, -33); engrave(g, r, 0, -14, 1.2); },
  overrun(g, r) {
    handle(g, 12, '#2a2430', '#e8e0d0', 10, 2.6, 'plastic');
    racketHead(g, -21, 8, 11, '#ff4d6d', '#ffe9ef', 2.2, r);
    // taped where it cracked, Stan's tape in the frame
    g.save(); g.translate(-6.6, -26); g.rotate(-0.5); g.fillStyle = '#d8d2c2'; g.fillRect(-1.6, -3, 3.2, 6); g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 0.3; g.strokeRect(-1.6, -3, 3.2, 6); g.restore();
    g.save(); g.translate(7.4, -17); g.rotate(0.4); g.fillStyle = '#d8d2c2'; g.fillRect(-1.5, -2.6, 3, 5.2); g.restore();
    trim(g, r, -7.6, -18, -6.4, -14, 1.1); trim(g, r, 7.6, -24, 6.6, -28, 1.1); aura(g, r, 0, -21, 18); glint(g, -4, -29, 2.2);
  },
  broom(g, r) { handle(g, 40, '#c9a46a', null, 0, 2.2, 'wood', 4); g.fillStyle = '#2a2a2e'; g.fillRect(-1.6, -41, 3.2, 2.2); g.strokeStyle = INK; g.lineWidth = 1; g.strokeRect(-1.6, -41, 3.2, 2.2); g.fillStyle = '#e8e0d0'; rr(g, -1.3, -2, 2.6, 5, 1); g.fill(); },
  stick(g, r) { handle(g, 38, '#c98a4a', '#1e2228', 8, 2.2, 'wood', 5); const p = (q) => { q.beginPath(); q.moveTo(-1.4, -38); q.quadraticCurveTo(-3, -45, 4, -45.5); q.lineTo(11, -44.5); q.lineTo(10, -40); q.lineTo(3, -40); q.closePath(); }; plastic(g, p, '#3a7fb5', 0, -46, 11, 6); outline(g, p, 1.5); g.fillStyle = '#e8e0d0'; g.fillRect(4, -44.6, 6, 1.2); trim(g, r, -1.1, -30, -1.1, -20); },
  fhockey(g, r) { handle(g, 40, '#1f2a3a', '#ffcf3a', 10, 2.2, 'plastic'); const p = (q) => { q.beginPath(); q.moveTo(-1.2, -40); q.quadraticCurveTo(-3.5, -48, 3, -48.5); q.quadraticCurveTo(7, -48, 6, -44.5); q.quadraticCurveTo(4, -43, 2, -43.5); q.lineTo(1.2, -40); q.closePath(); }; plastic(g, p, '#e8e8ec', -3.5, -49, 10, 9); outline(g, p, 1.4); g.strokeStyle = '#4fa3ff'; g.lineWidth = 0.9; g.beginPath(); g.moveTo(-2, -45); g.quadraticCurveTo(1, -47.5, 4.6, -46.5); g.stroke(); trim(g, r, -1, -34, -1, -18); },
  rpin(g, r) {
    const p = (q) => rr(q, -3.6, -34, 7.2, 24, 2.6); wood(g, p, '#e2b97a', -3.6, -34, 7.2, 24, 8); outline(g, p, 1.7);
    for (const y0 of [-10, -34]) { const hp = (q) => rr(q, -1.4, y0 === -10 ? -10 : -40, 2.8, 6.5, 1.4); wood(g, hp, '#c98a4a', -1.4, y0, 2.8, 6, 9); outline(g, hp, 1.2); }
    g.fillStyle = 'rgba(255,255,255,0.75)'; g.globalAlpha = 0.5; g.beginPath(); g.ellipse(-1.6, -26, 0.7, 5, 0, 0, 7); g.fill(); g.globalAlpha = 1;
    g.fillStyle = 'rgba(255,255,255,0.35)'; for (const [x, y] of [[1.4, -17], [-0.6, -30], [2, -24]]) { g.beginPath(); g.arc(x, y, 0.6, 0, 7); g.fill(); } // flour
  },
  plank(g, r) {
    const p = (q) => { q.beginPath(); q.moveTo(-2.4, -6); q.lineTo(-4.6, -37); q.lineTo(4.4, -38); q.lineTo(2.4, -6); q.closePath(); }; wood(g, p, '#a87a4a', -4.6, -38, 9, 32, 11); outline(g, p, 1.7);
    wrap(g, 0, -6, 3, 4.6, '#7a6a5a', false);
    // nails sticking out, a bit rusty
    for (const [x, y, a] of [[-4.2, -30, -0.4], [4.1, -25, 0.3], [-4, -18, -0.2], [4.3, -34, 0.5]]) { g.save(); g.translate(x, y); g.rotate(a); g.strokeStyle = INK; g.lineWidth = 1.4; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.sign(x) * 3.4, 0); g.stroke(); g.strokeStyle = '#a7aab0'; g.lineWidth = 0.7; g.stroke(); g.fillStyle = '#8a5030'; g.fillRect(Math.sign(x) * 2.6 - 0.4, -0.5, 0.8, 1); g.restore(); }
    g.fillStyle = '#6a3a20'; g.globalAlpha = 0.35; g.beginPath(); g.ellipse(1, -33, 2, 1.2, 0.3, 0, 7); g.fill(); g.globalAlpha = 1;
  },
  bat(g, r) {
    wrap(g, 0, -11, 3, 3.6, '#c8322a');
    const p = (q) => { q.beginPath(); q.moveTo(-1.8, -10); q.lineTo(-5.2, -20); q.lineTo(-5.4, -37); q.quadraticCurveTo(0, -40, 5.4, -37); q.lineTo(5.2, -20); q.lineTo(1.8, -10); q.closePath(); };
    wood(g, p, '#e8cc92', -5.4, -40, 10.8, 30, 12); outline(g, p, 1.8);
    g.strokeStyle = 'rgba(120,80,30,0.55)'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(0, -21); g.lineTo(0, -37); g.stroke(); // the spine
    g.fillStyle = 'rgba(200,40,40,0.35)'; g.beginPath(); g.ellipse(2, -31, 1.6, 1.1, 0, 0, 7); g.fill(); // a ball mark
    trim(g, r, -4.8, -23, 4.8, -23, 1.1);
  },
  grandad(g, r) {
    wrap(g, 0, -11, 3, 3.6, '#2a5a3a');
    const p = (q) => { q.beginPath(); q.moveTo(-1.8, -10); q.lineTo(-5.4, -20); q.lineTo(-5.6, -38); q.quadraticCurveTo(0, -41, 5.6, -38); q.lineTo(5.4, -20); q.lineTo(1.8, -10); q.closePath(); };
    wood(g, p, '#b8864e', -5.6, -41, 11.2, 31, 13); outline(g, p, 1.9);
    // old willow: darker patina, twine binding, a cracked edge and a faded maker's stamp in gold
    g.strokeStyle = '#d8c8a0'; g.lineWidth = 0.6; for (let y = -16; y > -21; y -= 1.1) { g.beginPath(); g.moveTo(-5.2, y); g.lineTo(5.2, y - 0.4); g.stroke(); }
    g.strokeStyle = 'rgba(40,20,10,0.7)'; g.lineWidth = 0.5; g.beginPath(); g.moveTo(5.4, -30); g.lineTo(3.6, -31.5); g.lineTo(4.4, -33); g.stroke();
    trim(g, r, -3, -34, 3, -34, 1.2); engrave(g, r, 0, -27, 2.4); aura(g, r, 0, -26, 16);
  },
  crowbar(g, r) {
    const p = (q) => { q.beginPath(); q.moveTo(-1.4, 3); q.lineTo(-1.4, -34); q.quadraticCurveTo(-1.6, -41, 4, -42); q.lineTo(6.4, -41); q.lineTo(6, -39); q.lineTo(4, -39.4); q.quadraticCurveTo(1.6, -39, 1.4, -34); q.lineTo(1.4, 3); q.quadraticCurveTo(2.4, 6, 4.6, 6.4); q.lineTo(4.4, 7.6); q.quadraticCurveTo(0, 7.4, -1.4, 3); q.closePath(); };
    metal(g, p, '#c0392b', -1.4, 0, 1.4, 0, { seed: 21, scratch: 10 }); outline(g, p, 1.6);
    g.fillStyle = 'rgba(160,90,40,0.55)'; for (const [x, y, s] of [[0.4, -20, 1.2], [-0.6, -8, 0.8], [0.6, -30, 0.9]]) { g.beginPath(); g.arc(x, y, s, 0, 7); g.fill(); } // chipped paint, rust showing
    trim(g, r, -1, -24, -1, -14);
  },
  pipe(g, r) {
    const p = (q) => rr(q, -2, -36, 4, 39, 1.2); metal(g, p, '#7d8590', -2, 0, 2, 0, { seed: 22, scratch: 8 }); outline(g, p, 1.6);
    for (const y of [-36, -2]) { const c = (q) => rr(q, -2.8, y - 1, 5.6, 4, 0.8); metal(g, c, '#5a6068', -2.8, 0, 2.8, 0, { scratch: 0 }); outline(g, c, 1.3); }
    g.fillStyle = 'rgba(120,130,110,0.4)'; g.fillRect(-1.6, -24, 3.2, 3); // a dull oxidised patch
    trim(g, r, 1.4, -30, 1.4, -8);
  },
  wrench(g, r) {
    const p = (q) => { q.beginPath(); q.moveTo(-1.8, 3); q.lineTo(-1.8, -28); q.lineTo(-6.4, -29); q.lineTo(-6.4, -39); q.lineTo(-2.2, -39); q.lineTo(-2.2, -34); q.lineTo(3, -34); q.lineTo(3, -39); q.lineTo(7.2, -39); q.lineTo(7.2, -29); q.lineTo(1.8, -28); q.lineTo(1.8, 3); q.closePath(); };
    metal(g, p, '#9aa2ac', -6.4, 0, 7.2, 0, { seed: 23, scratch: 10 }); outline(g, p, 1.6);
    wrap(g, 0, -9, 3, 4, '#b03a2c', false);
    // the adjusting screw
    g.fillStyle = '#5a6068'; rr(g, -1.8, -27, 3.6, 3, 0.6); g.fill(); g.strokeStyle = INK; g.lineWidth = 0.8; g.stroke(); g.strokeStyle = '#c9ced6'; g.lineWidth = 0.3; g.beginPath(); for (let x = -1.4; x < 1.8; x += 0.7) { g.moveTo(x, -27); g.lineTo(x, -24); } g.stroke();
    engrave(g, r, 0, -18, 1.2); trim(g, r, -1.4, -26, 1.4, -26);
  },
  pan(g, r) {
    handle(g, 11, '#3a3236', '#1e1a1c', 0, 2.8, 'plastic');
    const p = (q) => { q.beginPath(); q.arc(0, -21, 10, 0, 7); }; metal(g, p, '#3c3f46', -10, -31, 10, -11, { seed: 31, scratch: 12 }); outline(g, p, 2);
    const inn = (q) => { q.beginPath(); q.arc(0, -21, 7.4, 0, 7); }; inn(g); const ig = g.createRadialGradient(-2, -24, 1, 0, -21, 8); ig.addColorStop(0, '#6a6e78'); ig.addColorStop(1, '#2a2d33'); g.fillStyle = ig; g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 0.35; for (const rad of [2.5, 4.5, 6.4]) { g.beginPath(); g.arc(0, -21, rad, 3.6, 5.2); g.stroke(); }
    rivet(g, -1.6, -11.6, 0.7); rivet(g, 1.6, -11.6, 0.7); trim(g, r, -9, -16, -6, -12);
  },
  skillet(g, r) {
    handle(g, 12, '#2a2b30', null, 0, 3, 'metal'); g.fillStyle = INK; g.beginPath(); g.arc(0, 1, 1.2, 0, 7); g.fill();
    const p = (q) => { q.beginPath(); q.arc(0, -22, 11, 0, 7); }; metal(g, p, '#2e3036', -11, -33, 11, -11, { seed: 32, scratch: 16 }); outline(g, p, 2.2);
    const inn = (q) => { q.beginPath(); q.arc(0, -22, 8.2, 0, 7); }; inn(g); const ig = g.createRadialGradient(-2.5, -25, 1, 0, -22, 9); ig.addColorStop(0, '#585c66'); ig.addColorStop(1, '#16181c'); g.fillStyle = ig; g.fill();
    g.fillStyle = 'rgba(0,0,0,0.3)'; const R = rng(33); for (let i = 0; i < 26; i++) { g.beginPath(); g.arc((R() - 0.5) * 15, -22 + (R() - 0.5) * 15, 0.25 + R() * 0.3, 0, 7); g.fill(); } // cast iron pits
    g.fillStyle = '#2e3036'; g.beginPath(); g.moveTo(9, -29); g.lineTo(12.5, -31); g.lineTo(11, -27); g.fill(); g.strokeStyle = INK; g.lineWidth = 1; g.stroke(); // pouring lip
    engrave(g, r, 0, -24, 3); glint(g, -5, -27, 1.6);
  },
  golf(g, r) {
    const sh0 = (q) => rr(q, -0.9, -40, 1.8, 36, 0.9); metal(g, sh0, '#c9ced4', -0.9, 0, 0.9, 0, { scratch: 0 }); outline(g, sh0, 1.3);
    wrap(g, 0, -9, 3, 3, '#1e1e24');
    const p = (q) => { q.beginPath(); q.moveTo(-1.2, -40.5); q.lineTo(9.5, -43.6); q.quadraticCurveTo(11.6, -42, 10.4, -38.2); q.lineTo(0.4, -36.4); q.closePath(); };
    metal(g, p, '#b9bec6', -1, -44, 11, -36, { seed: 41, scratch: 6 }); outline(g, p, 1.5);
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 0.3; for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(1.6 + k * 0.2, -41 + k * 1); g.lineTo(9.6, -42.8 + k * 1.1); g.stroke(); } // grooves
    trim(g, r, -0.5, -34, -0.5, -14); engrave(g, r, 5, -40.6, 1.4); glint(g, 9, -42, 1.4);
  },
  baton(g, r) { // the shock baton
    const p = (q) => rr(q, -2.2, -31, 4.4, 34, 1.6); plastic(g, p, '#2a2c34', -2.2, -31, 4.4, 34, 0.25); outline(g, p, 1.7);
    wrap(g, 0, -9, 3, 5, '#16181c', false);
    g.fillStyle = '#e2453c'; g.fillRect(-2.2, -24, 4.4, 1.2); g.fillStyle = '#ffcf3a'; g.fillRect(-2.2, -22.4, 4.4, 0.6);
    const tip = (q) => rr(q, -2.4, -35, 4.8, 4.6, 1.2); metal(g, tip, '#9aa2ac', -2.4, 0, 2.4, 0, { scratch: 0 }); outline(g, tip, 1.3);
    g.save(); g.globalCompositeOperation = 'lighter'; const gl = g.createRadialGradient(0, -36, 0, 0, -36, 6); gl.addColorStop(0, 'rgba(127,227,255,0.9)'); gl.addColorStop(1, 'rgba(127,227,255,0)'); g.fillStyle = gl; g.fillRect(-6, -42, 12, 12); g.restore();
    g.strokeStyle = 'rgba(190,245,255,0.9)'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(-1.8, -35.4); g.lineTo(-3.4, -38); g.lineTo(-2, -39.4); g.moveTo(1.8, -35.4); g.lineTo(3.6, -37.6); g.lineTo(2.6, -40); g.stroke();
    trim(g, r, 2, -29, 2, -12);
  },
  riotbaton(g, r) {
    const p = (q) => { q.beginPath(); q.moveTo(-1.8, 3); q.lineTo(-1.8, -33); q.quadraticCurveTo(0, -35.5, 1.8, -33); q.lineTo(1.8, 3); q.closePath(); }; plastic(g, p, '#1a1c22', -1.8, -35, 3.6, 38, 0.3); outline(g, p, 1.6);
    const side = (q) => rr(q, 1.4, -8, 6.6, 2.4, 1.2); plastic(g, side, '#1a1c22', 1.4, -8, 6.6, 2.4, 0.3); outline(g, side, 1.3); // the side handle
    wrap(g, 0, -10, 3, 4, '#2a2c34', false);
    g.fillStyle = '#c8b030'; g.fillRect(-1.8, -30, 3.6, 0.8); g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(-1.2, -32, 0.8, 20); // Korp band, sheen
    trim(g, r, 1, -28, 1, -14);
  },
  stunrod(g, r) {
    const p = (q) => rr(q, -2, -42, 4, 45, 1.6); metal(g, p, '#2a2e36', -2, 0, 2, 0, { seed: 51, scratch: 4 }); outline(g, p, 1.8);
    wrap(g, 0, -11, 3, 5, '#7a1a1a', true);
    for (const y of [-30, -24, -18]) { g.fillStyle = '#16181c'; g.fillRect(-2.4, y, 4.8, 1.4); g.strokeStyle = INK; g.lineWidth = 0.6; g.strokeRect(-2.4, y, 4.8, 1.4); }
    // two prongs with a live arc between them
    for (const x of [-1.8, 1.8]) { g.strokeStyle = INK; g.lineWidth = 1.8; g.beginPath(); g.moveTo(x, -42); g.lineTo(x * 1.6, -47); g.stroke(); g.strokeStyle = '#c9ced6'; g.lineWidth = 0.8; g.stroke(); }
    g.save(); g.globalCompositeOperation = 'lighter'; g.strokeStyle = 'rgba(255,90,110,0.95)'; g.lineWidth = 0.7; g.beginPath(); g.moveTo(-2.8, -46.5); g.lineTo(-0.8, -45); g.lineTo(0.4, -47); g.lineTo(2.8, -46.5); g.stroke(); const gl = g.createRadialGradient(0, -46, 0, 0, -46, 7); gl.addColorStop(0, 'rgba(255,77,109,0.7)'); gl.addColorStop(1, 'rgba(255,77,109,0)'); g.fillStyle = gl; g.fillRect(-7, -53, 14, 14); g.restore();
    g.fillStyle = '#ffcf3a'; rr(g, -1.2, -37, 2.4, 3.2, 0.5); g.fill(); g.fillStyle = INK; g.font = '2.4px sans-serif'; // the Korp mark plate
    trim(g, r, -1.6, -40, -1.6, -32); aura(g, r, 0, -40, 14);
  },
  sledge(g, r) {
    handle(g, 34, '#a07a4a', '#2a2430', 9, 2.6, 'wood', 61);
    const p = (q) => rr(q, -9.6, -45, 19.2, 11.4, 1.6); metal(g, p, '#4a4e58', 0, -45, 0, -33.6, { seed: 62, scratch: 14 }); outline(g, p, 2);
    g.fillStyle = 'rgba(255,255,255,0.2)'; g.fillRect(-8.8, -44.2, 17.6, 1.6);
    for (const x of [-9.6, 9.6]) { g.fillStyle = sh('#4a4e58', 0.2); g.fillRect(x - (x > 0 ? 1.4 : 0), -45, 1.4, 11.4); } // the striking faces, worn shiny
    g.fillStyle = 'rgba(0,0,0,0.3)'; rr(g, -2.2, -45, 4.4, 11.4, 0.6); g.fill(); // the eye wedge
    engrave(g, r, 0, -41, 6); trim(g, r, -8.4, -35.4, 8.4, -35.4, 1); aura(g, r, 0, -39, 16);
  },
  breaker(g, r) {
    const p = (q) => rr(q, -1.8, -38, 3.6, 41, 1); metal(g, p, '#6a7078', -1.8, 0, 1.8, 0, { seed: 71, scratch: 8 }); outline(g, p, 1.6);
    wrap(g, 0, -10, 3, 4.4, '#3a3a3e', false);
    const h = (q) => rr(q, -4.2, -44, 8.4, 7, 1.4); metal(g, h, '#8a9098', -4.2, -44, 4.2, -37, { seed: 72 }); outline(g, h, 1.6);
    g.fillStyle = '#2a2d33'; rr(g, -2, -42.4, 4, 4, 0.6); g.fill(); g.fillStyle = '#c9ced6'; g.fillRect(-0.9, -41.4, 1.8, 1.8); // the square drive
    engrave(g, r, 0, -24, 1.4); trim(g, r, 1.4, -34, 1.4, -14);
  },
  sign(g, r) {
    handle(g, 30, '#a7aab0', null, 0, 2, 'metal');
    g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 0.3; for (let y = -28; y < 0; y += 2.2) { g.beginPath(); g.arc(0, y, 0.5, 0, 7); g.stroke(); } // the punched holes
    g.fillStyle = '#4a3a2a'; g.beginPath(); g.ellipse(0, 3, 3, 1.6, 0, 0, 7); g.fill(); // a clod of earth on the end
    const oct = (q, s) => { q.beginPath(); for (let i = 0; i < 8; i++) { const a = Math.PI / 8 + (i * Math.PI) / 4; q.lineTo(Math.cos(a) * s, -40 + Math.sin(a) * s); } q.closePath(); };
    const p = (q) => oct(q, 11); g.fillStyle = '#e8e8ec'; p(g); g.fill(); outline(g, p, 1.8);
    const pin = (q) => oct(q, 9.6); const rg = g.createLinearGradient(-10, -50, 10, -30); rg.addColorStop(0, '#e2453c'); rg.addColorStop(0.5, '#c8322a'); rg.addColorStop(1, '#8a1c18'); pin(g); g.fillStyle = rg; g.fill();
    g.fillStyle = '#f4ead6'; g.font = '800 5.2px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('STOP', 0, -40);
    g.save(); pin(g); g.clip(); g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 0.3; const R = rng(81); for (let i = 0; i < 9; i++) { const x = (R() - 0.5) * 18, y = -40 + (R() - 0.5) * 18; g.beginPath(); g.moveTo(x, y); g.lineTo(x + R() * 3, y + R() * 2); g.stroke(); } g.fillStyle = 'rgba(40,30,20,0.25)'; g.beginPath(); g.arc(5, -35, 2.4, 0, 7); g.fill(); g.restore(); // dents and scuffs
    rivet(g, 0, -47, 0.7); rivet(g, 0, -33, 0.7); aura(g, r, 0, -40, 17);
  },
};

// ================= SIDEARMS (grip at 0,0, the barrel toward +x) =================
function gunBody(g, x0, y0, w, h, col, r) { const p = (q) => rr(q, x0, y0, w, h, 1.4); metal(g, p, col, 0, y0, 0, y0 + h, { seed: hash(col), scratch: 5 }); outline(g, p, 1.4); return p; }
function gunGrip(g, col = '#2a2e35', ang = 0.25, len = 6.5) { g.save(); g.rotate(ang); const p = (q) => rr(q, -1.6, -0.5, 4.2, len, 1.2); plastic(g, p, col, -1.6, 0, 4.2, len, 0.2); outline(g, p, 1.3); g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 0.3; for (let y = 1.2; y < len - 0.5; y += 1) { g.beginPath(); g.moveTo(-1, y); g.lineTo(2, y); g.stroke(); } g.restore(); }
function trigger(g) { g.strokeStyle = INK; g.lineWidth = 0.9; g.beginPath(); g.arc(3.6, 2.2, 1.8, 0.2, Math.PI - 0.2); g.stroke(); g.fillStyle = '#c9ced6'; g.fillRect(3.2, 1.2, 0.6, 1.6); }
const GUNS = {
  popgun(g, r) { gunGrip(g, '#b03a2c'); trigger(g); gunBody(g, -2, -3.4, 16, 5, '#e2c48a'); g.fillStyle = '#b03a2c'; g.fillRect(-2, -3.4, 16, 1.2); const c = (q) => { q.beginPath(); q.moveTo(14, -2.6); q.lineTo(17.6, -3.2); q.lineTo(17.6, 1.6); q.lineTo(14, 1); q.closePath(); }; g.fillStyle = '#c99a5a'; c(g); g.fill(); outline(g, c, 1); g.strokeStyle = '#e8e0d0'; g.lineWidth = 0.4; g.beginPath(); g.moveTo(14, -0.8); g.quadraticCurveTo(10, 4, 6, 1); g.stroke(); return 18; },
  pea(g, r) { gunGrip(g, '#4a8a3a'); trigger(g); const p = (q) => rr(q, -2, -2.6, 20, 3.8, 1.9); plastic(g, p, '#6ab04a', -2, -2.6, 20, 3.8); outline(g, p, 1.3); g.fillStyle = '#c8e88a'; for (let x = 2; x < 16; x += 3.2) { g.beginPath(); g.arc(x, -0.7, 0.8, 0, 7); g.fill(); } trim(g, r, 0, 1, 14, 1, 0.8); return 19; },
  sling(g, r) {
    const fork = (q) => { q.beginPath(); q.moveTo(-1.2, 6); q.lineTo(-1.2, 1); q.lineTo(-4.8, -7); q.lineTo(-2.6, -8); q.lineTo(0, -1.8); q.lineTo(2.6, -8); q.lineTo(4.8, -7); q.lineTo(1.2, 1); q.lineTo(1.2, 6); q.closePath(); };
    g.save(); g.rotate(Math.PI / 2); wood(g, fork, '#8a6a3a', -5, -8, 10, 14, 91); outline(g, fork, 1.4); wrap(g, 0, 1.5, 6, 2.6, '#3a2a1a', false);
    g.strokeStyle = '#c8322a'; g.lineWidth = 0.9; g.beginPath(); g.moveTo(-3.8, -7); g.quadraticCurveTo(0, -1, 3.8, -7); g.stroke(); g.fillStyle = '#6a4a2a'; rr(g, -1.4, -4.4, 2.8, 1.6, 0.6); g.fill(); g.restore(); return 9;
  },
  dart(g, r) { gunGrip(g, '#3a3a3e', 0.1, 5); const p = (q) => rr(q, -3, -2.2, 26, 3.2, 1.6); wood(g, p, '#5a3a2a', -3, -2.2, 26, 3.2, 92, false); outline(g, p, 1.2); for (const x of [2, 10, 18]) { g.fillStyle = '#c8b030'; g.fillRect(x, -2.2, 0.9, 3.2); } g.fillStyle = '#e8e0d0'; g.beginPath(); g.moveTo(23, -0.6); g.lineTo(27, -0.6); g.lineTo(25, -2.2); g.fill(); trim(g, r, 0, -2.6, 20, -2.6, 0.6); return 24; },
  twin(g, r) { gunGrip(g, '#5a3a2a'); trigger(g); gunBody(g, -2, -4.2, 15, 3, '#7d8590'); gunBody(g, -2, -1.4, 15, 3, '#7d8590'); g.fillStyle = INK; g.beginPath(); g.arc(13, -2.7, 0.8, 0, 7); g.arc(13, 0.1, 0.8, 0, 7); g.fill(); trim(g, r, 0, -4.4, 11, -4.4, 0.7); return 15; },
  nail(g, r) { gunGrip(g, '#ffcf3a', 0.2); trigger(g); const p = (q) => { q.beginPath(); q.moveTo(-3, -4); q.lineTo(14, -4); q.lineTo(16, -1.6); q.lineTo(16, 1.6); q.lineTo(-3, 1.6); q.closePath(); }; plastic(g, p, '#ffcf3a', -3, -4, 19, 5.6); outline(g, p, 1.4); g.fillStyle = '#2a2d33'; g.fillRect(4, 1.6, 8, 3.4); g.strokeStyle = INK; g.lineWidth = 0.8; g.strokeRect(4, 1.6, 8, 3.4); g.strokeStyle = '#c9ced6'; g.lineWidth = 0.3; for (let x = 4.6; x < 12; x += 0.8) { g.beginPath(); g.moveTo(x, 1.8); g.lineTo(x, 4.8); g.stroke(); } metal(g, (q) => rr(q, 15.6, -1.4, 2.4, 2.4, 0.5), '#9aa2ac', 15.6, 0, 18, 0, { scratch: 0 }); trim(g, r, -2, -3.2, 12, -3.2, 0.7); return 18; },
  press(g, r) { gunGrip(g); trigger(g); gunBody(g, -2, -3.4, 18, 4, '#5a6a7a'); const t = (q) => rr(q, 1, 1, 8, 3.4, 1.6); metal(g, t, '#c8322a', 1, 1, 1, 4.4, { scratch: 0 }); outline(g, t, 1.1); g.fillStyle = '#e8e0d0'; g.beginPath(); g.arc(-1, -4.6, 1.3, 0, 7); g.fill(); g.strokeStyle = INK; g.lineWidth = 0.6; g.stroke(); g.strokeStyle = INK; g.lineWidth = 0.4; g.beginPath(); g.moveTo(-1, -4.6); g.lineTo(-0.4, -5.4); g.stroke(); trim(g, r, 0, -3.6, 14, -3.6, 0.7); return 17; },
  bolt(g, r) { gunGrip(g, '#3a2a1a', 0.3); trigger(g); const st = (q) => rr(q, -3, -2.4, 22, 3.6, 1); wood(g, st, '#6a4a2a', -3, -2.4, 22, 3.6, 93, false); outline(g, st, 1.2); g.strokeStyle = INK; g.lineWidth = 1.8; g.beginPath(); g.moveTo(15, -8); g.quadraticCurveTo(18, -0.6, 15, 7); g.stroke(); g.strokeStyle = '#9aa2ac'; g.lineWidth = 0.9; g.stroke(); g.strokeStyle = '#e8e0d0'; g.lineWidth = 0.4; g.beginPath(); g.moveTo(15, -8); g.lineTo(5, -0.6); g.lineTo(15, 7); g.stroke(); g.fillStyle = '#c9ced6'; g.beginPath(); g.moveTo(19, -1.6); g.lineTo(23, -0.6); g.lineTo(19, 0.4); g.fill(); engrave(g, r, 6, -1.4, 1.4); trim(g, r, -2, 1.2, 14, 1.2, 0.7); return 23; },
  triple(g, r) { gunGrip(g, '#5a3a2a'); trigger(g); for (let i = 0; i < 3; i++) gunBody(g, -2, -5.4 + i * 2.4, 14 + i, 2.4, '#8a9098'); g.fillStyle = '#c8b030'; g.fillRect(2, -5.6, 1, 7.6); trim(g, r, -1, 2.2, 12, 2.2, 0.7); engrave(g, r, 6, -3, 1.4); return 16; },
  repeater(g, r) { gunGrip(g); trigger(g); gunBody(g, -3, -3.6, 20, 4.6, '#3a4250'); const d = (q) => { q.beginPath(); q.arc(4, 2.2, 3.8, 0, 7); }; metal(g, d, '#4fa3ff', 0, -1, 8, 6, { scratch: 0 }); outline(g, d, 1.2); g.fillStyle = INK; g.beginPath(); g.arc(4, 2.2, 1, 0, 7); g.fill(); g.strokeStyle = 'rgba(255,255,255,0.4)'; g.lineWidth = 0.3; for (let a = 0; a < 6; a++) { g.beginPath(); g.moveTo(4 + Math.cos(a) * 1.6, 2.2 + Math.sin(a) * 1.6); g.lineTo(4 + Math.cos(a) * 3.4, 2.2 + Math.sin(a) * 3.4); g.stroke(); } for (let x = 9; x < 16; x += 1.6) { g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(x, -3, 0.7, 3.4); } g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = 'rgba(127,227,255,0.8)'; g.fillRect(-1, -3, 10, 0.7); g.restore(); trim(g, r, 9, 0.8, 16, 0.8, 0.7); aura(g, r, 6, 0, 13); return 18; },
  marksman(g, r) { gunGrip(g, '#2a2e35', 0.35); trigger(g); const p = (q) => { q.beginPath(); q.moveTo(-6, -2); q.lineTo(-6, 2.4); q.lineTo(-2, 1.6); q.lineTo(22, 1.6); q.lineTo(22, -2.4); q.lineTo(-2, -2.4); q.closePath(); }; metal(g, p, '#4a5040', 0, -2.4, 0, 1.6, { seed: 94, scratch: 8 }); outline(g, p, 1.3); const sc = (q) => rr(q, 2, -6.6, 10, 2.8, 1.4); metal(g, sc, '#1e2228', 2, -6.6, 2, -3.8, { scratch: 0 }); outline(g, sc, 1.1); g.fillStyle = '#4fa3ff'; g.beginPath(); g.arc(12, -5.2, 0.9, 0, 7); g.fill(); g.fillStyle = '#2a2e35'; g.fillRect(5, -3.8, 1, 1.4); g.fillStyle = '#c8b030'; g.fillRect(14, -2.4, 1.4, 4); trim(g, r, 0, 2, 20, 2, 0.7); engrave(g, r, 8, -0.6, 2); aura(g, r, 8, -1, 14); return 22; },
  cannon(g, r) { gunGrip(g, '#3a1a20', 0.3, 7); trigger(g); const p = (q) => { q.beginPath(); q.moveTo(-3, -5); q.lineTo(15, -5.8); q.lineTo(19, -6.4); q.lineTo(19, 3.4); q.lineTo(15, 2.8); q.lineTo(-3, 2); q.closePath(); }; metal(g, p, '#3a2a30', 0, -6.4, 0, 3.4, { seed: 95, scratch: 4 }); outline(g, p, 1.6); g.fillStyle = INK; for (const y of [-3.8, -1.4, 1]) { g.beginPath(); g.arc(19, y, 0.8, 0, 7); g.fill(); } trim(g, r, -2, -5.2, 15, -5.8, 1); trim(g, r, -2, 2.2, 15, 2.9, 1); engrave(g, r, 6, -2.6, 3); g.save(); g.globalCompositeOperation = 'lighter'; g.strokeStyle = 'rgba(255,90,120,0.9)'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(1, -1.4); g.lineTo(14, -1.4); g.stroke(); g.restore(); aura(g, r, 8, -1, 16); glint(g, 16, -5.4, 1.6); return 20; },
};

// ================= GADGETS (centred) =================
function bodyBall(g, x, y, rx, ry, col, o = {}) { const p = (q) => { q.beginPath(); q.ellipse(x, y, rx, ry, 0, 0, 7); }; if (o.metal) metal(g, p, col, x - rx, y - ry, x + rx, y + ry, { scratch: 4 }); else plastic(g, p, col, x - rx, y - ry, rx * 2, ry * 2, 0.4); outline(g, p, 2); return p; }
function pinRing(g, x, y) { g.fillStyle = '#9aa0a8'; g.fillRect(x - 3.4, y - 3, 6.8, 4.4); g.strokeStyle = INK; g.lineWidth = 1.4; g.strokeRect(x - 3.4, y - 3, 6.8, 4.4); g.lineWidth = 1.6; g.beginPath(); g.arc(x + 6, y - 2.4, 3.2, 0, 7); g.stroke(); g.strokeStyle = '#c9ced6'; g.lineWidth = 0.7; g.stroke(); }
const GADGETS = {
  grenade(g, r) { const p = bodyBall(g, 0, 3, 9.6, 11.6, '#5f7a3a'); g.save(); p(g); g.clip(); g.strokeStyle = 'rgba(0,0,0,0.38)'; g.lineWidth = 0.9; for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(-10, 3 + i * 4.2); g.lineTo(10, 3 + i * 4.2); g.moveTo(i * 4.2, -9); g.lineTo(i * 4.2, 15); g.stroke(); } g.restore(); pinRing(g, 0, -9); glint(g, -4, -2, 2); },
  cracker(g, r) { for (const [x, a] of [[-3.4, -0.15], [3.4, 0.15]]) { g.save(); g.translate(x, 2); g.rotate(a); const p = (q) => rr(q, -2.6, -9, 5.2, 18, 1.2); cloth(g, p, '#c8322a', -2.6, -9, 5.2, 18, 0); outline(g, p, 1.4); g.fillStyle = '#ffd34a'; g.fillRect(-2.6, -4, 5.2, 1.4); g.fillRect(-2.6, 3, 5.2, 1.4); g.strokeStyle = '#5a4a3a'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(0, -9); g.quadraticCurveTo(2, -12, 0.6, -14); g.stroke(); g.restore(); } g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = 'rgba(255,200,80,0.9)'; g.beginPath(); g.arc(-3.6, -12, 1.2, 0, 7); g.fill(); g.restore(); },
  tincan(g, r) { const p = (q) => rr(q, -6.5, -8, 13, 16, 1.5); metal(g, p, '#b8bec6', -6.5, 0, 6.5, 0, { scratch: 8 }); outline(g, p, 1.6); g.fillStyle = '#4fa3ff'; g.fillRect(-6.5, -3, 13, 6); g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 0.4; for (let y = -7; y < 8; y += 1.6) { g.beginPath(); g.moveTo(-6.5, y); g.lineTo(6.5, y); g.stroke(); } g.strokeStyle = INK; g.lineWidth = 1; g.beginPath(); g.moveTo(0, -8); g.quadraticCurveTo(6, -14, 9, -10); g.stroke(); g.fillStyle = '#9aa0a8'; for (const x of [-3, 2]) { g.beginPath(); g.arc(x, 0, 1, 0, 7); g.fill(); } },
  rattle(g, r) { const p = (q) => rr(q, -8, -7, 16, 14, 1.6); wood(g, p, '#a87a4a', -8, -7, 16, 14, 101, false); outline(g, p, 1.8); for (const [x, y] of [[-8, -7], [8, -7], [-8, 7], [8, 7]]) { g.fillStyle = '#7d8590'; g.beginPath(); g.moveTo(x, y); g.lineTo(x - Math.sign(x) * 3, y); g.lineTo(x, y - Math.sign(y) * 3); g.closePath(); g.fill(); } g.fillStyle = INK; for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(-4.5 + i * 3, 0, 0.8, 0, 7); g.fill(); } g.strokeStyle = 'rgba(255,255,255,0.4)'; g.lineWidth = 0.8; g.beginPath(); g.arc(11, -2, 2, -1, 1); g.arc(11, -2, 4, -1, 1); g.stroke(); },
  siren(g, r) { const p = (q) => rr(q, -9, -6, 18, 13, 2); plastic(g, p, '#2a2c34', -9, -6, 18, 13); outline(g, p, 1.8); g.fillStyle = '#16181c'; g.beginPath(); g.arc(-3, 0.6, 4.4, 0, 7); g.fill(); g.strokeStyle = '#4a4e58'; g.lineWidth = 0.4; for (const rad of [1.4, 2.6, 3.8]) { g.beginPath(); g.arc(-3, 0.6, rad, 0, 7); g.stroke(); } const dome = (q) => { q.beginPath(); q.arc(4.6, -6, 3.4, Math.PI, 0); q.closePath(); }; g.save(); g.globalCompositeOperation = 'lighter'; const gl = g.createRadialGradient(4.6, -7, 0, 4.6, -7, 9); gl.addColorStop(0, 'rgba(255,60,40,0.8)'); gl.addColorStop(1, 'rgba(255,60,40,0)'); g.fillStyle = gl; g.fillRect(-5, -16, 20, 20); g.restore(); g.fillStyle = '#ff3a24'; dome(g); g.fill(); outline(g, dome, 1.2); trim(g, r, -8, 5, 8, 5, 0.8); },
  chalk(g, r) { const p = (q) => { q.beginPath(); q.moveTo(-7, -4); q.quadraticCurveTo(-9, 8, 0, 9); q.quadraticCurveTo(9, 8, 7, -4); q.lineTo(3, -7); q.lineTo(-3, -7); q.closePath(); }; cloth(g, p, '#d8ccb0', -9, -7, 18, 16, 1); outline(g, p, 1.6); g.strokeStyle = '#7a6a5a'; g.lineWidth = 1; g.beginPath(); g.moveTo(-3.6, -5.6); g.lineTo(3.6, -5.6); g.stroke(); g.fillStyle = 'rgba(255,255,255,0.75)'; for (const [x, y, s] of [[-2, -10, 2], [2, -12, 1.4], [0, -14, 1]]) { g.beginPath(); g.arc(x, y, s, 0, 7); g.fill(); } },
  smoke(g, r) { const p = (q) => { q.beginPath(); q.ellipse(0, 4, 12.6, 7.4, 0, 0, 7); }; metal(g, p, '#7d8590', -12, -3, 12, 11, { scratch: 6 }); outline(g, p, 2); g.fillStyle = '#4a5058'; g.fillRect(-12.6, 2, 25.2, 3.6); for (let i = -2; i <= 2; i++) { g.fillStyle = INK; g.beginPath(); g.arc(i * 4.4, -1.4, 1.1, 0, 7); g.fill(); } g.fillStyle = 'rgba(220,225,230,0.5)'; for (const [x, y, s] of [[-4, -6, 3], [2, -8, 3.6], [6, -5, 2.4]]) { g.beginPath(); g.arc(x, y, s, 0, 7); g.fill(); } },
  fog(g, r) { const p = (q) => rr(q, -5.6, -10, 11.2, 21, 2.4); metal(g, p, '#5a8a9a', -5.6, 0, 5.6, 0, { scratch: 6 }); outline(g, p, 1.8); g.fillStyle = '#e8e0d0'; g.fillRect(-5.6, -2, 11.2, 4); g.fillStyle = INK; g.font = '800 3.2px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('FOG', 0, 0.1); const v = (q) => rr(q, -2.4, -13.4, 4.8, 3.6, 0.8); metal(g, v, '#9aa2ac', -2.4, 0, 2.4, 0, { scratch: 0 }); outline(g, v, 1.2); g.fillStyle = 'rgba(220,235,240,0.55)'; for (const [x, y, s] of [[-2, -16, 2.4], [2, -18, 3], [0, -21, 2]]) { g.beginPath(); g.arc(x, y, s, 0, 7); g.fill(); } trim(g, r, -5, 6, 5, 6, 0.8); },
  blackout(g, r) { const p = bodyBall(g, 0, 2, 10.6, 10.6, '#16181c', { metal: 1 }); g.save(); p(g); g.clip(); g.strokeStyle = 'rgba(178,107,255,0.55)'; g.lineWidth = 0.6; g.beginPath(); g.ellipse(0, 2, 10.6, 3.4, 0, 0, 7); g.stroke(); g.restore(); pinRing(g, 0, -9.4); g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.ellipse(-4, -2, 2.4, 3.4, -0.5, 0, 7); g.fill(); aura(g, r, 0, 2, 16); },
  pipeg(g, r) { const p = (q) => rr(q, -5, -9, 10, 19, 1); metal(g, p, '#7d8590', -5, 0, 5, 0, { scratch: 10 }); outline(g, p, 1.8); for (const y of [-10.4, 8.6]) { const c = (q) => rr(q, -6, y, 12, 3, 0.6); metal(g, c, '#5a6068', -6, 0, 6, 0, { scratch: 0 }); outline(g, c, 1.3); } g.strokeStyle = '#5a4a3a'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, -10.4); g.quadraticCurveTo(4, -15, 1, -17); g.stroke(); g.fillStyle = '#e8e0d0'; g.fillRect(-5, -3, 10, 4); g.fillStyle = '#c8322a'; g.font = '800 3px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('DANGER', 0, -1); },
  cluster(g, r) { const p = (q) => { q.beginPath(); q.ellipse(0, 3, 12, 6.4, 0, 0, 7); }; metal(g, p, '#5a6a48', -12, -3, 12, 9, { scratch: 5 }); outline(g, p, 1.8); for (const [x, y] of [[-6, 0], [0, -1.2], [6, 0], [-3, 4.4], [3, 4.4]]) { bodyBall(g, x, y, 2.4, 2.4, '#c8b030'); } trim(g, r, -10, 7, 10, 7, 0.8); },
  breach(g, r) { const p = (q) => rr(q, -11, -6, 22, 13, 1.6); plastic(g, p, '#4a5040', -11, -6, 22, 13, 0.25); outline(g, p, 1.8); g.fillStyle = '#16181c'; rr(g, -7, -3.4, 9, 5, 0.8); g.fill(); g.fillStyle = '#ff3a24'; g.font = '700 4px monospace'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText('0:03', -6.4, -0.8); for (const [x, c] of [[5, '#e2453c'], [8, '#4fa3ff']]) { g.strokeStyle = c; g.lineWidth = 0.9; g.beginPath(); g.moveTo(x, -6); g.quadraticCurveTo(x + 2, -11, x - 2, -12); g.stroke(); } g.fillStyle = '#c8b030'; g.fillRect(-11, 4.4, 22, 1); for (const x of [-9, 9]) rivet(g, x, -4, 0.7); trim(g, r, -10, 5.6, 10, 5.6, 0.8); engrave(g, r, 0, 3, 3); },
  camera(g, r) { const p = (q) => rr(q, -10, -6, 20, 13, 2); plastic(g, p, '#2a2c34', -10, -6, 20, 13); outline(g, p, 1.8); g.fillStyle = '#c9ced6'; g.fillRect(-10, -6, 20, 3); const lens = (q) => { q.beginPath(); q.arc(1, 1.6, 4.6, 0, 7); }; metal(g, lens, '#4a4e58', -4, -3, 6, 6, { scratch: 0 }); outline(g, lens, 1.4); g.fillStyle = '#1e3a5a'; g.beginPath(); g.arc(1, 1.6, 2.6, 0, 7); g.fill(); glint(g, 0, 0.6, 1.2); g.fillStyle = '#fff8e0'; rr(g, -8.6, -10, 6, 4.4, 1); g.fill(); g.strokeStyle = INK; g.lineWidth = 1.2; g.stroke(); },
  flash(g, r) { const p = (q) => rr(q, -6, -9, 12, 18, 3); plastic(g, p, '#e8e4d8', -6, -9, 12, 18, 0.5); outline(g, p, 1.8); g.fillStyle = '#ffcf3a'; g.fillRect(-6, -1.6, 12, 3.2); g.fillStyle = INK; g.beginPath(); g.moveTo(1, -6); g.lineTo(-2.4, 0.6); g.lineTo(0, 0.6); g.lineTo(-1, 6); g.lineTo(2.6, -0.6); g.lineTo(0.2, -0.6); g.closePath(); g.fill(); pinRing(g, 0, -10.4); trim(g, r, -5, 6, 5, 6, 0.8); },
  thunder(g, r) { const p = bodyBall(g, 0, 2, 10.6, 10.6, '#2a3a5a', { metal: 1 }); g.save(); g.globalCompositeOperation = 'lighter'; g.strokeStyle = 'rgba(160,210,255,0.95)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-6, -4); g.lineTo(-1, 0); g.lineTo(-3, 2); g.lineTo(4, 7); g.stroke(); g.restore(); g.fillStyle = '#ffcf3a'; g.fillRect(-10.6, 1, 21.2, 1.6); pinRing(g, 0, -9.4); engrave(g, r, 0, 5, 4); aura(g, r, 0, 2, 16); },
  emp(g, r) {
    const p = (q) => rr(q, -7, -10, 14, 20, 2); metal(g, p, '#2a2e36', -7, 0, 7, 0, { scratch: 4 }); outline(g, p, 1.8);
    g.save(); g.globalCompositeOperation = 'lighter'; const gl = g.createRadialGradient(0, 0, 0, 0, 0, 12); gl.addColorStop(0, 'rgba(127,227,255,0.95)'); gl.addColorStop(0.4, 'rgba(79,163,255,0.5)'); gl.addColorStop(1, 'rgba(79,163,255,0)'); g.fillStyle = gl; g.fillRect(-12, -12, 24, 24); g.restore();
    g.strokeStyle = '#c87a3a'; g.lineWidth = 0.9; for (let y = -7; y <= 7; y += 2) { g.beginPath(); g.moveTo(-7, y); g.quadraticCurveTo(0, y + 1.2, 7, y); g.stroke(); } // copper coils
    g.fillStyle = '#e8f8ff'; g.beginPath(); g.arc(0, 0, 2.2, 0, 7); g.fill();
    for (const y of [-10, 10]) { const c = (q) => rr(q, -8, y - 1.6, 16, 3.2, 0.8); metal(g, c, '#ff4d6d', -8, 0, 8, 0, { scratch: 0 }); outline(g, c, 1.2); }
    aura(g, r, 0, 0, 18); glint(g, 4, -6, 1.6);
  },
  // the foods
  apple(g, r) { const p = (q) => { q.beginPath(); q.arc(-3.6, 3, 8.4, 0, 7); q.arc(3.6, 3, 8.4, 0, 7); }; plastic(g, p, '#c8322a', -12, -5, 24, 17, 0.45); outline(g, p, 1.8); g.strokeStyle = '#4a2e16'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(0, -4); g.lineTo(1.6, -9); g.stroke(); g.fillStyle = '#5aa84f'; g.beginPath(); g.ellipse(4.4, -7.6, 3.4, 1.6, -0.5, 0, 7); g.fill(); g.strokeStyle = INK; g.lineWidth = 0.8; g.stroke(); g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath(); g.ellipse(-5, -0.4, 1.4, 2.6, -0.4, 0, 7); g.fill(); g.fillStyle = 'rgba(255,220,120,0.35)'; for (const [x, y] of [[-6, 6], [4, 7], [0, 2]]) { g.beginPath(); g.arc(x, y, 0.5, 0, 7); g.fill(); } },
  bar(g, r) { const p = (q) => rr(q, -13, -5, 26, 10.6, 1.6); plastic(g, p, '#d98a2b', -13, -5, 26, 10.6, 0.3); outline(g, p, 1.6); g.fillStyle = '#f4ead6'; g.fillRect(-6, -5, 12, 10.6); g.fillStyle = INK; g.font = '800 3.4px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('POWER', 0, 0.2); for (const x of [-13, 13]) { g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 0.4; for (let y = -4.4; y < 5; y += 1) { g.beginPath(); g.moveTo(x, y); g.lineTo(x - Math.sign(x) * 1.8, y); g.stroke(); } } },
  sandwich(g, r) { const p = (q) => { q.beginPath(); q.moveTo(-13, 8); q.lineTo(13, 8); q.lineTo(0, -12); q.closePath(); }; plastic(g, p, '#e6c37a', -13, -12, 26, 20, 0.2); outline(g, p, 1.8); g.fillStyle = '#6aa84f'; g.fillRect(-9.4, 2.4, 18.8, 1.8); g.fillStyle = '#e2453c'; g.fillRect(-8.4, 4.2, 16.8, 1.4); g.fillStyle = '#ffe08a'; g.fillRect(-10.4, 5.6, 20.8, 1.2); g.fillStyle = 'rgba(120,70,30,0.35)'; for (const [x, y] of [[-3, -2], [2, -5], [4, 0], [-6, 1]]) { g.beginPath(); g.arc(x, y, 0.6, 0, 7); g.fill(); } },
  soup(g, r) { const p = (q) => rr(q, -9, -11, 18, 22, 1.6); metal(g, p, '#b8bec6', -9, 0, 9, 0, { scratch: 6 }); outline(g, p, 1.8); g.fillStyle = '#c0392b'; g.fillRect(-9, -5, 18, 10); g.fillStyle = '#f4ead6'; g.fillRect(-9, -1.4, 18, 2.8); g.fillStyle = INK; g.font = '800 3px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('SOUP', 0, 0.1); g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 0.4; for (const y of [-9, 9]) { g.beginPath(); g.moveTo(-9, y); g.lineTo(9, y); g.stroke(); } g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 0.7; g.beginPath(); g.moveTo(-2, -13); g.quadraticCurveTo(0, -16, -1, -18); g.moveTo(2, -13); g.quadraticCurveTo(4, -16, 3, -18); g.stroke(); },
  pie(g, r) { const p = (q) => { q.beginPath(); q.ellipse(0, 4, 14, 7, 0, 0, 7); }; plastic(g, p, '#d8a35a', -14, -3, 28, 14, 0.3); outline(g, p, 1.8); g.fillStyle = '#7a3a5e'; g.beginPath(); g.ellipse(0, 1.4, 11, 4, 0, 0, 7); g.fill(); g.strokeStyle = '#e6b870'; g.lineWidth = 1.4; for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(k * 4 - 2, -2); g.lineTo(k * 4 + 2, 5); g.stroke(); } g.strokeStyle = 'rgba(80,40,20,0.5)'; g.lineWidth = 0.5; for (let a = 0; a < 7; a += 0.5) { g.beginPath(); g.arc(Math.cos(a) * 13, 4 + Math.sin(a) * 6.4, 0.9, 0, 3.1); g.stroke(); } g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 0.7; g.beginPath(); g.moveTo(-3, -5); g.quadraticCurveTo(-1, -8, -2, -10); g.moveTo(3, -5); g.quadraticCurveTo(5, -8, 4, -10); g.stroke(); aura(g, r, 0, 3, 18); },
};

// ================= KORP GEAR (soldiers) =================
const NPC = {
  // the carbine soldiers carry, held at the front hand (0, 0), barrel toward +x
  rifle(g) {
    // sling
    g.strokeStyle = '#3a3a2e'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-13, 1); g.quadraticCurveTo(-3, 9, 9, 2); g.stroke();
    const stock = (q) => { q.beginPath(); q.moveTo(-14.6, -2); q.lineTo(-6, -3); q.lineTo(-6, 2.5); q.lineTo(-15.2, 4); q.closePath(); };
    plastic(g, stock, '#2c2d2e', -15, -3, 9, 7, 0.25); outline(g, stock, 1.5);
    g.fillStyle = '#1a1b1c'; rr(g, -15.4, -2.2, 1.6, 6, 0.5); g.fill(); // butt pad
    const rec = (q) => rr(q, -7, -4, 18, 6.5, 1.5); metal(g, rec, '#3a3d42', -7, -4, -7, 2.5, { seed: 301, scratch: 6 }); outline(g, rec, 1.5);
    // top rail
    g.fillStyle = '#26282b'; g.fillRect(-6, -4.8, 16, 1); g.fillStyle = 'rgba(255,255,255,0.18)'; for (let x = -5.6; x < 10; x += 1.4) g.fillRect(x, -4.8, 0.6, 0.6);
    const bar = (q) => rr(q, 11, -2.6, 11, 3, 0.6); metal(g, bar, '#232528', 11, -2.6, 11, 0.4, { scratch: 0 }); outline(g, bar, 1.2);
    const hg = (q) => rr(q, 10.4, -3.6, 6, 5, 1); plastic(g, hg, '#2e3130', 10.4, -3.6, 6, 5, 0.2); outline(g, hg, 1.1); g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 0.4; for (let x = 11.6; x < 16; x += 1.2) { g.beginPath(); g.moveTo(x, -3.2); g.lineTo(x, 1); g.stroke(); }
    g.fillStyle = '#16171a'; rr(g, 21.4, -3, 2.4, 3.8, 0.6); g.fill(); g.strokeStyle = INK; g.lineWidth = 0.8; g.stroke(); // muzzle brake
    const mag = (q) => { q.beginPath(); q.moveTo(1, 2.5); q.lineTo(5.5, 2.5); q.lineTo(6.5, 9); q.lineTo(2.5, 9.5); q.closePath(); }; plastic(g, mag, '#2a2b2c', 1, 2.5, 5.5, 7, 0.2); outline(g, mag, 1.3);
    g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 0.35; for (let y = 4; y < 9; y += 1.2) { g.beginPath(); g.moveTo(1.6 + (y - 2.5) * 0.15, y); g.lineTo(5.6 + (y - 2.5) * 0.15, y); g.stroke(); }
    const sight = (q) => rr(q, -1, -6.8, 6, 2.6, 0.6); metal(g, sight, '#1d1e20', -1, -6.8, -1, -4.2, { scratch: 0 }); outline(g, sight, 1);
    g.fillStyle = '#c8b030'; g.fillRect(-4.6, -2.6, 2.6, 1.1); // the Korp stripe
    g.fillStyle = '#e2453c'; g.beginPath(); g.moveTo(-3.2, -0.6); g.lineTo(-2.2, 0.8); g.lineTo(-4.2, 0.8); g.closePath(); g.fill();
    glint(g, 6, -3.4, 1.2);
  },
};

// ================= ARMOUR (the piece on its own, centred on the chest) =================
// The same colours are used when it is worn (see ARMOR_WORN), so the picture and the person match.
export const ARMOR_LOOK = {
  none: { col: '#8f99a8' }, hoodie: { col: '#6b7f99', hood: 1, pocket: 1, strings: 1 }, helmet: { col: '#e2453c', helmet: 1 },
  puffer: { col: '#d98a2b', quilt: 4 }, vest: { col: '#5a6a48', quilt: 3, pockets: 1 }, runner: { col: '#3a7fb5', stripe: '#7fe3ff', mesh: 1 },
  pads: { col: '#4f5a66', pads: '#ffcf3a' }, poncho: { col: '#6d7a4a', poncho: 1, hood: 1, camo: '#4a5a34' }, riot: { col: '#2f3440', plates: 1, band: '#ff9d3d', pauldrons: 1 },
  kevlar: { col: '#3c4250', hood: 1, weave: 1, panels: 1 }, track: { col: '#2a8f6a', stripe: '#f4ead6', zip: 1 }, cloak: { col: '#2a2638', cloak: 1, hood: 1, sheen: '#6a5aa8' },
  plate: { col: '#4a1c1c', plates: 1, band: '#c8b030', pauldrons: 1, rivets: 1, mark: 1 }, courier: { col: '#c9772b', harness: '#5a3a1a', pouches: 1, stripe: '#ff9d3d' },
  coat: { col: '#7a1f1f', coat: 1, band: '#c8322a', buttons: 1 }, ghost: { col: '#8d96a0', ghost: 1, hood: 1 }, exo: { col: '#2a2e36', plates: 1, frame: '#ff4d6d', pauldrons: 1, glow: 1 },
};
function armorIcon(g, id, r) {
  const L = ARMOR_LOOK[id] || ARMOR_LOOK.none, col = L.col;
  if (L.helmet) {
    const p = (q) => { q.beginPath(); q.moveTo(-12, 4); q.quadraticCurveTo(-13, -11, 0, -12); q.quadraticCurveTo(13, -11, 12, 4); q.lineTo(9, 6); q.lineTo(-9, 6); q.closePath(); };
    plastic(g, p, col, -13, -12, 26, 18, 0.5); outline(g, p, 2);
    g.fillStyle = '#16181c'; for (const x of [-6, 0, 6]) { rr(g, x - 1.4, -10, 2.8, 8, 1.2); g.fill(); }
    g.strokeStyle = INK; g.lineWidth = 1.4; g.beginPath(); g.moveTo(-9, 6); g.quadraticCurveTo(0, 14, 9, 6); g.stroke(); g.strokeStyle = '#2a2a2e'; g.lineWidth = 0.8; g.stroke();
    glint(g, -6, -8, 2); return;
  }
  // a garment shape: shoulders, body, maybe a hood
  const shape = (q) => { q.beginPath(); q.moveTo(-6, -12); q.quadraticCurveTo(0, -9, 6, -12); q.lineTo(13, -9); q.lineTo(15, L.coat ? 14 : 4); q.lineTo(10, L.coat ? 14 : 4); q.lineTo(9, -2); q.lineTo(9, L.coat ? 16 : 12); q.lineTo(-9, L.coat ? 16 : 12); q.lineTo(-9, -2); q.lineTo(-10, L.coat ? 14 : 4); q.lineTo(-15, L.coat ? 14 : 4); q.lineTo(-13, -9); q.closePath(); };
  if (L.poncho || L.cloak || L.ghost) {
    const pp = (q) => { q.beginPath(); q.moveTo(-5, -12); q.quadraticCurveTo(0, -9, 5, -12); q.quadraticCurveTo(16, -6, 16, 12); q.lineTo(-16, 12); q.quadraticCurveTo(-16, -6, -5, -12); q.closePath(); };
    cloth(g, pp, col, -16, -12, 32, 24, 1); outline(g, pp, 1.8);
    if (L.camo) { g.save(); pp(g); g.clip(); g.fillStyle = L.camo; const R = rng(201); for (let i = 0; i < 9; i++) { g.beginPath(); g.ellipse((R() - 0.5) * 28, (R() - 0.3) * 22, 2 + R() * 3, 1.4 + R() * 2, R() * 3, 0, 7); g.fill(); } g.restore(); g.strokeStyle = sh(col, -0.3); g.lineWidth = 0.8; for (let x = -15; x <= 15; x += 2.4) { g.beginPath(); g.moveTo(x, 12); g.lineTo(x + 0.4, 15); g.stroke(); } }
    if (L.cloak) { g.save(); pp(g); g.clip(); const gr = g.createLinearGradient(-16, -12, 16, 12); gr.addColorStop(0, 'rgba(106,90,168,0)'); gr.addColorStop(0.5, rgba(L.sheen, 0.35)); gr.addColorStop(1, 'rgba(106,90,168,0)'); g.fillStyle = gr; g.fillRect(-16, -12, 32, 24); g.restore(); g.fillStyle = '#c8b030'; g.beginPath(); g.arc(0, -8, 1.6, 0, 7); g.fill(); }
    if (L.ghost) { g.save(); pp(g); g.clip(); const R = rng(202); for (let i = 0; i < 40; i++) { const x = (R() - 0.5) * 32, y = -12 + R() * 26; g.strokeStyle = ['#7a8a6a', '#4a5a44', '#8a9a7a', '#3a4a3a'][i % 4]; g.lineWidth = 0.9; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + (R() - 0.5) * 3, y + 3, x + (R() - 0.5) * 4, y + 6); g.stroke(); } g.restore(); }
    if (L.hood) { const h = (q) => { q.beginPath(); q.moveTo(-7, -11); q.quadraticCurveTo(-8, -19, 0, -19.5); q.quadraticCurveTo(8, -19, 7, -11); q.quadraticCurveTo(0, -7, -7, -11); q.closePath(); }; cloth(g, h, sh(col, -0.18), -8, -20, 16, 13, 1); outline(g, h, 1.5); g.fillStyle = 'rgba(0,0,0,0.45)'; g.beginPath(); g.ellipse(0, -13.4, 4, 3, 0, 0, 7); g.fill(); }
    trim(g, r, -14, 10.6, 14, 10.6, 1); aura(g, r, 0, 0, 22); return;
  }
  if (L.weave) cloth(g, shape, col, -15, -12, 30, 28, 1); else if (L.plates || L.helmet) metal(g, shape, col, -15, -12, 15, 16, { scratch: 10, seed: hash(id) }); else cloth(g, shape, col, -15, -12, 30, 28, L.quilt ? 0 : 1);
  outline(g, shape, 1.8);
  g.save(); shape(g); g.clip();
  if (L.quilt) { g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 0.7; for (let i = 1; i <= L.quilt; i++) { const y = -10 + (i * 22) / (L.quilt + 1); g.beginPath(); g.moveTo(-15, y); g.lineTo(15, y); g.stroke(); g.strokeStyle = 'rgba(255,255,255,0.22)'; g.beginPath(); g.moveTo(-15, y - 1.6); g.lineTo(15, y - 1.6); g.stroke(); g.strokeStyle = 'rgba(0,0,0,0.35)'; } }
  if (L.mesh) { g.fillStyle = 'rgba(255,255,255,0.08)'; for (let x = -14; x < 14; x += 1.6) for (let y = -11; y < 14; y += 1.6) g.fillRect(x, y, 0.6, 0.6); }
  if (L.weave) { g.strokeStyle = 'rgba(255,214,120,0.18)'; g.lineWidth = 0.35; for (let i = -30; i < 30; i += 1.4) { g.beginPath(); g.moveTo(i, -12); g.lineTo(i + 24, 16); g.moveTo(i, 16); g.lineTo(i + 24, -12); g.stroke(); } }
  if (L.plates) { g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 0.8; for (const y of [-4, 3]) { g.beginPath(); g.moveTo(-9, y); g.lineTo(9, y); g.stroke(); } g.beginPath(); g.moveTo(0, -10); g.lineTo(0, 12); g.stroke(); g.strokeStyle = 'rgba(255,255,255,0.2)'; g.beginPath(); g.moveTo(-9, -3.4); g.lineTo(9, -3.4); g.stroke(); }
  if (L.stripe) { g.strokeStyle = L.stripe; g.lineWidth = 1.6; g.beginPath(); g.moveTo(-13, -8); g.lineTo(13, 6); g.stroke(); if (L.zip) { g.beginPath(); g.moveTo(-14, -6); g.lineTo(-11, 12); g.moveTo(14, -6); g.lineTo(11, 12); g.stroke(); } }
  if (L.band) { g.fillStyle = L.band; g.fillRect(-9, 6, 18, 1.8); }
  if (L.harness) { g.strokeStyle = L.harness; g.lineWidth = 2; g.beginPath(); g.moveTo(-6, -11); g.lineTo(6, 10); g.moveTo(6, -11); g.lineTo(-6, 10); g.stroke(); g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 0.4; g.stroke(); }
  if (L.panels) { g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 0.6; rr(g, -7, -6, 14, 12, 2); g.stroke(); }
  if (L.coat) { g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(1, -10); g.lineTo(1, 16); g.stroke(); }
  g.restore();
  if (L.hood) { const h = (q) => { q.beginPath(); q.moveTo(-7, -12); q.quadraticCurveTo(0, -18, 7, -12); q.quadraticCurveTo(0, -8, -7, -12); q.closePath(); }; cloth(g, h, sh(col, -0.1), -7, -18, 14, 10, 1); outline(g, h, 1.4); }
  if (L.strings) { g.strokeStyle = '#e8e0d0'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(-2, -10); g.lineTo(-2.4, -4); g.moveTo(2, -10); g.lineTo(2.4, -4); g.stroke(); }
  if (L.pocket) { g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 0.8; rr(g, -6, 4, 12, 5, 2); g.stroke(); }
  if (L.pockets || L.pouches) { for (const x of [-6.6, 2.6]) { const pk = (q) => rr(q, x, 4, 4, 4.4, 0.8); cloth(g, pk, sh(col, L.pouches ? -0.25 : 0.1), x, 4, 4, 4.4, 0); outline(g, pk, 0.9); g.fillStyle = '#16181c'; g.fillRect(x + 1.4, 4.4, 1.2, 0.8); } }
  if (L.pads) { for (const [x, y] of [[-12, -5], [12, -5]]) { const pd = (q) => rr(q, x - 3.6, y - 2.6, 7.2, 5.2, 2.4); plastic(g, pd, L.pads, x - 3.6, y - 2.6, 7.2, 5.2, 0.5); outline(g, pd, 1.2); } const cp = (q) => rr(q, -6, -6, 12, 10, 2); plastic(g, cp, '#2a2a30', -6, -6, 12, 10); outline(g, cp, 1.2); }
  if (L.pauldrons) for (const sx of [-12, 12]) { const pd = (q) => { q.beginPath(); q.ellipse(sx, -8.6, 5, 3.6, 0, 0, 7); }; metal(g, pd, sh(col, 0.1), sx - 5, -12, sx + 5, -5, { scratch: 4 }); outline(g, pd, 1.4); if (L.rivets) { rivet(g, sx - 2, -8.6, 0.6); rivet(g, sx + 2, -8.6, 0.6); } }
  if (L.rivets) for (const [x, y] of [[-7, -6], [7, -6], [-7, 9], [7, 9]]) rivet(g, x, y, 0.7);
  if (L.mark) { g.fillStyle = '#c8b030'; g.beginPath(); g.moveTo(0, -6); g.lineTo(3, -1); g.lineTo(0, 1.4); g.lineTo(-3, -1); g.closePath(); g.fill(); g.strokeStyle = INK; g.lineWidth = 0.6; g.stroke(); }
  if (L.buttons) for (const y of [-4, 1, 6, 11]) { g.fillStyle = '#c8b030'; g.beginPath(); g.arc(3, y, 0.9, 0, 7); g.fill(); }
  if (L.frame) { g.save(); g.globalCompositeOperation = 'lighter'; g.strokeStyle = rgba(L.frame, 0.9); g.lineWidth = 0.9; g.beginPath(); g.moveTo(-8, -9); g.lineTo(-5, 12); g.moveTo(8, -9); g.lineTo(5, 12); g.moveTo(-8, 1); g.lineTo(8, 1); g.stroke(); g.strokeStyle = rgba(L.frame, 0.35); g.lineWidth = 2.6; g.stroke(); g.restore(); }
  trim(g, r, -9, 11, 9, 11, 1); engrave(g, r, 0, -2, 4); aura(g, r, 0, 0, 22);
}

// ---- pictures, painted once and reused
const cache = new Map();
const BOX = 140; // working size in world units (big enough for any item)
// tint: null, or { night: k } (moonlit), or { col: '#fff' } (a flat flash or silhouette colour)
export function itemSprite(slot, id, tint = null) {
  const key = slot + ':' + id + ':' + (tint ? (tint.col || 'n' + Math.round(tint.night * 10)) : '');
  let S = cache.get(key); if (S) return S;
  if (tint) {
    const B = itemSprite(slot, id); if (!B) return null;
    const c = mk(B.c.width, B.c.height); if (!c) return null; const g = c.getContext('2d');
    g.drawImage(B.c, 0, 0);
    g.globalCompositeOperation = 'source-atop';
    if (tint.col) { g.fillStyle = tint.col; g.fillRect(0, 0, c.width, c.height); }
    else { const k = Math.max(0, Math.min(1, tint.night)); g.fillStyle = `rgba(11,15,28,${(0.62 * k).toFixed(3)})`; g.fillRect(0, 0, c.width, c.height); }
    S = { ...B, c }; cache.set(key, S); return S;
  }
  const it = slot === 'npc' ? { id, r: 0 } : kitItem(slot, id); if (!it || it.id !== id || (it.id === 'none' && slot !== 'armor')) { cache.set(key, null); return null; }
  const painter = slot === 'tool' ? TOOLS[id] : slot === 'gun' ? GUNS[id] : slot === 'gadget' ? GADGETS[id] : slot === 'npc' ? NPC[id] : null;
  if (slot !== 'armor' && !painter) { cache.set(key, null); return null; }
  const work = mk(BOX * K, BOX * K); if (!work) return null;
  const g = work.getContext('2d'); g.lineJoin = 'round'; g.lineCap = 'round';
  g.setTransform(K, 0, 0, K, (BOX / 2) * K, (BOX / 2) * K);
  let tip = 0;
  try { if (slot === 'armor') armorIcon(g, id, it.r | 0); else tip = painter(g, it.r | 0) || 0; } catch (e) { cache.set(key, null); return null; }
  // trim to what was painted
  let x0 = BOX * K, y0 = BOX * K, x1 = 0, y1 = 0;
  try {
    const d = g.getImageData(0, 0, BOX * K, BOX * K).data, W = BOX * K;
    for (let y = 0; y < W; y += 2) for (let x = 0; x < W; x += 2) if (d[(y * W + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  } catch (e) { x0 = 0; y0 = 0; x1 = BOX * K - 1; y1 = BOX * K - 1; }
  if (x1 < x0) { cache.set(key, null); return null; }
  x0 = Math.max(0, x0 - 4); y0 = Math.max(0, y0 - 4); x1 = Math.min(BOX * K - 1, x1 + 4); y1 = Math.min(BOX * K - 1, y1 + 4);
  const c = mk(x1 - x0 + 1, y1 - y0 + 1); c.getContext('2d').drawImage(work, x0, y0, c.width, c.height, 0, 0, c.width, c.height);
  // pivot (the grip, or the centre for gadgets and armour) in world units from the picture's top left
  S = { c, ox: (BOX / 2) - x0 / K, oy: (BOX / 2) - y0 / K, w: c.width / K, h: c.height / K, tip };
  cache.set(key, S); return S;
}
// draw an item with its pivot at (0, 0) in the current transform, at world size (scale s)
export function drawItem(g, slot, id, s = 1, tint = null) {
  const S = itemSprite(slot, id, tint); if (!S) return null;
  g.drawImage(S.c, -S.ox * s, -S.oy * s, S.w * s, S.h * s);
  return S;
}
export const hasItemArt = (slot, id) => (slot === 'tool' ? !!TOOLS[id] : slot === 'gun' ? !!GUNS[id] : slot === 'gadget' ? !!GADGETS[id] : slot === 'armor');
export const ITEM_PAINTERS = { tool: TOOLS, gun: GUNS, gadget: GADGETS };
