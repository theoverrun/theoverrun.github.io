// The Overrun — characters. Chunky inked comic kids and the Enlinement Korp's human soldiers, with cel shading, rim light,
// readable faces and a proper run / jump / swing / chase cycle. Feet sit at (x, feet), facing st.f (1 or -1).
import { toolBase, armorBase, kitItem, rarityOf } from './kit.js';
import { drawItem, itemSprite, ARMOR_LOOK } from './itemart.js';
const INK = '#1b1820';

// v2.9: every weapon type has its own attack. Keyframes are [time 0..1, upper-arm angle, elbow bend]; angle 0 points
// down, +PI/2 points forward, values past -PI swing over the top. lean and dip shape the body, two means both hands.
export const SWINGS = {
  racket: { keys: [[0, -0.6, -0.6], [0.18, -1.5, -0.5], [0.55, 1.6, -0.1], [1, 2.3, -0.4]], lean: 0.16 },                 // forehand drive
  stick: { keys: [[0, -0.5, -0.3], [0.22, -1.25, -0.2], [0.6, 1.15, 0], [1, 1.7, -0.25]], lean: 0.3, dip: 3, two: true },  // low sweep
  bat: { keys: [[0, -1.6, -1.2], [0.26, -2.35, -1.4], [0.56, 1.57, 0], [1, 2.7, -0.6]], lean: 0.24, two: true },         // level power swing
  wrench: { keys: [[0, -2.0, -0.8], [0.14, -2.85, -1.0], [0.42, -5.25, -0.1], [1, -5.0, -0.3]], lean: 0.26 },            // fast overhead chop
  pan: { keys: [[0, -2.2, -0.6], [0.3, -3.1, -1.3], [0.56, -4.95, 0.1], [1, -4.75, -0.2]], lean: 0.32, dip: 1.5 },       // wind up and bonk
  baton: { keys: [[0, 1.2, -1.9], [0.2, 1.0, -2.25], [0.42, 1.62, 0], [0.72, 1.6, 0], [1, 1.3, -1.2]], lean: 0.32 },     // straight jab
  golf: { keys: [[0, -0.4, -0.1], [0.3, -1.65, -0.2], [0.62, 2.25, 0], [1, 3.05, -0.3]], lean: 0.12, two: true },        // rising uppercut
  sledge: { keys: [[0, -1.8, -0.5], [0.4, -2.95, -0.7], [0.64, -5.45, 0], [1, -5.35, 0]], lean: 0.42, dip: 4, two: true }, // heavy slam
  up: { keys: [[0, 1.0, -0.6], [0.2, 0.6, -0.6], [0.55, 3.1, -0.1], [1, 3.4, -0.3]], lean: -0.06 },
  down: { keys: [[0, 2.2, -0.6], [0.2, 2.6, -0.6], [0.5, 0.2, 0], [1, 0.1, -0.2]], lean: 0.1 },
};
const ease = (u) => u * u * (3 - 2 * u);
export function swingAt(prof, k) {
  const K = prof.keys;
  for (let i = 1; i < K.length; i++) if (k <= K[i][0]) { const a = K[i - 1], b = K[i], u = ease((k - a[0]) / (b[0] - a[0] || 1)); return { a: a[1] + (b[1] - a[1]) * u, el: a[2] + (b[2] - a[2]) * u }; }
  const L = K[K.length - 1]; return { a: L[1], el: L[2] };
}
// the strike part of each attack (for the motion ghosts)
const strikeOf = (prof) => [prof.keys[1][0], prof.keys[2][0] + 0.12];
// a sidearm in the hand: shape from its stats, stripe in its rarity colour
function drawGunInHand(g, id, C, ink, tint = null) {
  const it = kitItem('gun', id); if (!it || it.id === 'none') return 0;
  // v2.34: the painted picture, scaled to hand size; returns where the muzzle is
  { g.save(); g.scale(0.82, 0.82); const S = drawItem(g, 'gun', id, 1, tint); g.restore(); if (S) return (S.tip || 16) * 0.82; }
  const col = rarityOf(it).col, len = 11 + Math.min(9, (it.spd || 600) / 120), bar = Math.max(1, it.burst || 1);
  if (id === 'sling') {
    g.strokeStyle = ink; g.lineWidth = 3.4; g.beginPath(); g.moveTo(0, 3); g.lineTo(4, 0); g.lineTo(10, -4); g.moveTo(4, 0); g.lineTo(10, 4); g.stroke();
    g.strokeStyle = C('#8a6a3a'); g.lineWidth = 1.8; g.beginPath(); g.moveTo(0, 3); g.lineTo(4, 0); g.lineTo(10, -4); g.moveTo(4, 0); g.lineTo(10, 4); g.stroke();
    g.strokeStyle = C(col); g.lineWidth = 1; g.beginPath(); g.moveTo(10, -4); g.quadraticCurveTo(7, 0, 10, 4); g.stroke();
    return 11;
  }
  rr(g, -2, -3, len, 5.5, 1.5); g.fillStyle = C('#3a3f48'); g.fill(); g.lineWidth = 1.8; g.strokeStyle = ink; g.stroke();
  rr(g, -1, 1.5, 4, 6, 1); g.fillStyle = C('#2a2e35'); g.fill(); g.stroke();
  for (let i = 0; i < Math.min(3, bar); i++) { g.fillStyle = C('#5a6170'); g.fillRect(len - 2, -3 + i * 1.8, 4, 1.6); }
  g.fillStyle = C(col); g.fillRect(0, -2, len - 4, 1.4);
  if (it.pierce) { g.fillStyle = C('#e8eef8'); g.beginPath(); g.moveTo(len + 2, -2.5); g.lineTo(len + 5, -0.8); g.lineTo(len + 2, 0.8); g.fill(); }
  return len + 2;
}

function shade(hex, f) {
  let [r, g, b] = toRGB(hex);
  if (f >= 0) { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; } else { r *= 1 + f; g *= 1 + f; b *= 1 + f; }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
function rr(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
const hexOk = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);

export const SKINS = ['#f6d7b8', '#e8b48a', '#c98c5c', '#9a6440', '#6a422a'];

// ---- night look: every colour is pulled toward a cold moonlit dark, eyes glow
const NIGHT = [11, 15, 28];
const nightCache = new Map();
function toRGB(c) {
  if (c[0] === '#') { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  const m = c.match(/[\d.]+/g); return m ? [+m[0], +m[1], +m[2]] : [128, 128, 128];
}
export function nightCol(c, k) {
  if (typeof c !== 'string' || c.startsWith('rgba')) return c;
  const key = c + k;
  let v = nightCache.get(key);
  if (!v) {
    const [r, g, b] = toRGB(c);
    const h = (x) => Math.round(x).toString(16).padStart(2, '0');
    v = '#' + h(r + (NIGHT[0] - r) * k) + h(g + (NIGHT[1] - g) * k) + h(b + (NIGHT[2] - b) * k);
    if (nightCache.size > 600) nightCache.clear();
    nightCache.set(key, v);
  }
  return v;
}
const PALE_EYES = { eye: '#eef2f4', glow: 'rgba(190,235,255,', r: 4, a: 0.12, real: 1 };
const RED_EYES = { eye: '#ffd8c8', glow: 'rgba(255,50,30,', r: 7, a: 0.75 };
const SOLDIER_EYES = { eye: '#dfe6ea', glow: 'rgba(255,200,160,', r: 3.5, a: 0.18, ew: 1.7, eh: 1.9 };
// v2.54: limbs have real shape now: a tapered sleeve or trouser leg through any number of joints, thick at the top, slim at the end
function taperPath(g, pts, rs, grow = 0, dx = 0, dy = 0) {
  g.beginPath();
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], q = Math.atan2(b.y - a.y, b.x - a.x), r0 = Math.max(0.1, rs[i - 1] + grow), r1 = Math.max(0.1, rs[i] + grow);
    g.moveTo(a.x + dx - Math.sin(q) * r0, a.y + dy + Math.cos(q) * r0);
    g.arc(a.x + dx, a.y + dy, r0, q + Math.PI / 2, q + Math.PI * 1.5); g.arc(b.x + dx, b.y + dy, r1, q - Math.PI / 2, q + Math.PI / 2); g.closePath();
  }
}
// ink edge, shaded back, lit front: the light always comes from the side the person faces
function limb(g, pts, rs, col, ink, C, flat, edge = 0.95) {
  taperPath(g, pts, rs, edge); g.fillStyle = ink; g.fill();
  taperPath(g, pts, rs); g.fillStyle = C(flat ? col : shade(col, -0.24)); g.fill();
  if (flat) return;
  taperPath(g, pts, rs.map((r) => r * 0.74), 0, 0.75, -0.2); g.fillStyle = C(col); g.fill();
  taperPath(g, pts, rs.map((r) => r * 0.2), 0, 1.5, -0.35); g.fillStyle = C(shade(col, 0.2)); g.fill();
}
// the Enlinement Korp's mark: a red ring cut by a line
export function corpMark(g, x, y, r, col = '#e2453c', bg = null) {
  g.save();
  if (bg) { g.fillStyle = bg; g.beginPath(); g.arc(x, y, r * 1.25, 0, 7); g.fill(); }
  g.strokeStyle = col; g.lineWidth = Math.max(1.2, r * 0.38); g.beginPath(); g.arc(x, y, r, 0.5, Math.PI * 2 - 0.5); g.stroke();
  g.lineWidth = Math.max(1, r * 0.32); g.beginPath(); g.moveTo(x - r * 0.2, y); g.lineTo(x + r * 1.45, y); g.stroke();
  g.restore();
}

// st: { anim, t, f, scale, swing (1->0), carry, red, chase, lunge, laugh, vx, land, alpha, noRacket, gun, noShadow, seed, flash, rim, hurt }
// v2.4: less cartoony. Outlines on people are drawn at a fraction of their old weight.
export const LINE_K = 0.5;
const lwDescs = new WeakMap();
function lwDesc(g) {
  const pr = Object.getPrototypeOf(g);
  let d = lwDescs.get(pr);
  if (!d) { let o = pr; while (o && !(d = Object.getOwnPropertyDescriptor(o, 'lineWidth'))) o = Object.getPrototypeOf(o); if (d) lwDescs.set(pr, d); }
  return d;
}
export function drawFigure(g, x, feet, look = {}, st = {}, cdef) {
  const k = st.flash > 0 || st.sil || st.flat ? 1 : (st.lineK ?? LINE_K);
  const d = k !== 1 && !Object.getOwnPropertyDescriptor(g, 'lineWidth') ? lwDesc(g) : null;
  if (!d || !d.set) return drawFigure0(g, x, feet, look, st, cdef);
  Object.defineProperty(g, 'lineWidth', { configurable: true, get() { const v = d.get.call(this); return v < 4 * k ? v / k : v; }, set(v) { d.set.call(this, v < 4 ? v * k : v); } });
  try { return drawFigure0(g, x, feet, look, st, cdef); } finally { delete g.lineWidth; }
}
// v2.19: our own run cycle, drawn from key poses: contact, down, passing, push-off, then the knee folds up and comes
// through high. Each row is [phase 0..1, value]; values in between ease smoothly.
const RUN_TH = [[0, 0.5], [0.12, 0.28], [0.3, -0.22], [0.46, -0.7], [0.56, -0.78], [0.7, -0.15], [0.86, 0.72], [1, 0.5]];
const RUN_KN = [[0, 0.18], [0.12, 0.62], [0.3, 0.32], [0.46, 0.14], [0.56, 0.55], [0.7, 2.05], [0.86, 1.25], [1, 0.18]];
function keyAt(K, u) {
  u = ((u % 1) + 1) % 1;
  for (let i = 1; i < K.length; i++) if (u <= K[i][0]) { const [u0, v0] = K[i - 1], [u1, v1] = K[i]; const k = (u - u0) / (u1 - u0 || 1); return v0 + (v1 - v0) * (0.5 - Math.cos(k * Math.PI) / 2); }
  return K[K.length - 1][1];
}
// two-bone leg reach: hip to a foot spot, knee bending forward
function legIK(hip, foot, T, S) {
  let dx = foot.x - hip.x, dy = foot.y - hip.y, d = Math.hypot(dx, dy);
  const mx = T + S - 0.05; if (d > mx) { dx *= mx / d; dy *= mx / d; d = mx; }
  const base = Math.atan2(dx, dy), al = Math.acos(Math.max(-1, Math.min(1, (T * T + d * d - S * S) / (2 * T * d || 1))));
  const th = base + al, k = { x: hip.x + Math.sin(th) * T, y: hip.y + Math.cos(th) * T }, a = { x: hip.x + dx, y: hip.y + dy };
  return { k, a, ang: Math.atan2(a.x - k.x, a.y - k.y) };
}
const lerpP = (p, q, k) => ({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k });
// v2.22: reach an arm from the shoulder to a spot, with the elbow bending the natural way
function armIK(s, tgt, UA, FA) {
  let dx = tgt.x - s.x, dy = tgt.y - s.y, d = Math.hypot(dx, dy); const mx = UA + FA - 0.05;
  if (d > mx) { dx *= mx / d; dy *= mx / d; d = mx; }
  if (d < 1) return null;
  const base = Math.atan2(dx, dy), al = Math.acos(Math.max(-1, Math.min(1, (UA * UA + d * d - FA * FA) / (2 * UA * d))));
  for (const a of [base - al, base + al]) {
    const e = { x: s.x + Math.sin(a) * UA, y: s.y + Math.cos(a) * UA }, h = { x: s.x + dx, y: s.y + dy };
    let el = Math.atan2(h.x - e.x, h.y - e.y) - a; while (el > Math.PI) el -= Math.PI * 2; while (el < -Math.PI) el += Math.PI * 2;
    if (el >= 0) return { e, h, a };
  }
  return null;
}
// v2.22: a closed hand around a handle: a rounded fist across the grip with two finger creases
function drawFist(g, x, y, dir, col, ink, big) {
  const r = big ? 3.4 : 3.0;
  g.save(); g.translate(x, y); g.rotate(dir);
  g.fillStyle = col; g.strokeStyle = ink; g.lineWidth = 2;
  g.beginPath(); g.ellipse(0.4, 0, r * 0.95, r * 1.12, 0, 0, 7); g.fill(); g.stroke();
  g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 0.9;
  g.beginPath(); g.moveTo(-0.9, -r * 0.75); g.lineTo(-0.9, r * 0.75); g.moveTo(1.4, -r * 0.7); g.lineTo(1.4, r * 0.7); g.stroke();
  g.restore();
}

function drawFigure0(g, x, feet, look = {}, st = {}, cdef) {
  const s = st.scale || 1, f = st.f || 1, t = st.t || 0;
  const anim = st.anim || 'idle';
  const red = !!st.red, flash = st.flash > 0, sil = st.sil || null;
  const flat = flash || !!sil || !!st.flat;
  const nk = !flash && !sil && st.night ? st.night : 0;
  const C = (c) => (flash ? '#ffffff' : sil ? sil.body : nk ? nightCol(c, nk) : c);
  const ink = flash ? '#ffffff' : sil ? sil.body : nk ? '#04060b' : (st.ink || INK);
  // v2.34: the painted item pictures get the same moonlit tint, flash or silhouette as the person holding them
  const tint = flash ? { col: '#ffffff' } : sil ? { col: sil.body } : nk ? { night: nk } : null;
  const sold = !!st.soldier, boss = !!st.boss;
  const eyes = sil || (nk && !(st.pix && !sold && !st.red) ? (sold ? SOLDIER_EYES : st.red ? RED_EYES : PALE_EYES) : null);
  const seed = st.seed || 0;

  g.save();
  g.translate(x, feet);
  if (!st.noShadow) {
    const sg = g.createRadialGradient(0, 0, 1, 0, 0, 17 * s);
    sg.addColorStop(0, 'rgba(10,5,20,0.45)'); sg.addColorStop(1, 'rgba(10,5,20,0)');
    g.fillStyle = sg; g.beginPath(); g.ellipse(0, 0, 17 * s, 5 * s, 0, 0, 7); g.fill();
  }
  if (st.alpha !== undefined) g.globalAlpha *= st.alpha;
  let sx = 1, sy = 1;
  if (anim === 'jump') { sx = 0.93; sy = 1.07; }
  if (anim === 'fall') { sx = 0.97; sy = 1.03; }
  if (st.land > 0) { sx = 1 + st.land * 0.3; sy = 1 - st.land * 0.24; }
  g.scale(f * s * sx, s * sy);
  if (anim === 'down') { g.rotate(-Math.PI / 2 * 0.95); g.translate(-8, 12); }
  g.lineCap = 'round'; g.lineJoin = 'round';

  // ---- palette
  const shirt = sold ? (boss ? '#3a3536' : '#5a604f') : red ? '#d8362e' : (hexOk(look.shirt) ? look.shirt : '#5b9bd5');
  const skin = sold ? SKINS[(seed * 7 | 0) % 4 + (boss ? 1 : 0)] : red ? '#e3d7dc' : (hexOk(look.skin) ? look.skin : SKINS[0]);
  const pants = sold ? (boss ? '#242123' : '#3f4438') : red ? '#26222c' : '#3b4870';
  const shoe = sold ? '#1a1714' : red ? '#141218' : '#3a3440';
  const vest = boss ? '#1f1c1e' : '#2e322b';
  const rim = st.rim || (nk ? 'rgba(150,205,230,0.9)' : 'rgba(255,226,180,0.9)');
  const hairStyle = sold ? (boss ? 'short' : 'none') : red ? 'spiky' : (cdef ? cdef.hair : 'none');
  const hairCol = sold ? '#231c18' : red ? '#1a1418' : (cdef ? cdef.hairColor : '#2b2b2b');
  const P = (c) => (nk ? nightCol(c, nk) : c);
  const shirtN = P(shirt), skinN = P(skin), pantsN = P(pants), shoeN = P(shoe);

  // ---- pose
  const run = anim === 'run' || anim === 'dash';
  const chase = red && (st.chase || st.lunge);
  const ph = t * (anim === 'dash' ? 20 : chase ? 15 : 13) + seed;
  let lift = run || chase && Math.abs(st.vx || 0) > 40 ? Math.abs(Math.sin(ph)) * 2.8 : anim === 'idle' ? (Math.sin(t * 2.4 + seed) * 0.5 + 0.5) * 1.1 : 0;
  const moving = run || (chase && Math.abs(st.vx || 0) > 40);
  // v2.19: the sprint uses the key-pose cycle (not soldiers, the red player or a calm walk)
  const gait = anim === 'run' && !red && !st.walk && !(st.crouch > 0.5);
  const gu = ph / (Math.PI * 2);
  if (gait) lift = 0.9 - 1.5 * Math.cos(Math.PI * 2 * (2 * gu - 0.24));
  // v2.19: crouching: 0 standing, 1 all the way down (the game eases it, so going down and coming up are animated)
  const crK = Math.max(0, Math.min(1, st.crouch || 0)), crWalk = crK > 0 && anim === 'run';
  // v2.24: Stan and Chloe crouch their own way: Stan hunkers down low with his arms over his head,
  // Chloe drops into a low, forward-leaning ready stance
  const crS = crK > 0 ? st.crStyle : null;
  if (crK > 0) lift = lift * (1 - crK) + crK * (crS === 'stan' ? (crWalk ? -10 + Math.abs(Math.sin(ph * 0.5)) * 0.6 : -11.5 + Math.sin(t * 16 + seed) * 0.35) : crS === 'chloe' ? (crWalk ? -9 + Math.abs(Math.sin(ph * 0.8)) * 1.1 : -10.5 + Math.sin(t * 1.8 + seed) * 0.3) : crWalk ? -7.5 + Math.abs(Math.sin(ph * 0.7)) * 0.8 : -9.5 + Math.sin(t * 2.2 + seed) * 0.4);
  let lean = anim === 'dash' ? 0.42 : moving ? (st.walk ? 0.05 : red ? 0.24 : 0.15) : anim === 'wall' ? -0.08 : 0;
  if (gait) lean = 0.2 + Math.sin(Math.PI * 4 * gu - 0.6) * 0.035;
  if (crK > 0) lean = lean * (1 - crK) + crK * (crS === 'stan' ? (crWalk ? 0.3 : 0.16) : crS === 'chloe' ? (crWalk ? 0.55 : 0.48) : crWalk ? 0.42 : 0.3);
  const swK = st.swing > 0 ? 1 - st.swing : -1;
  const SWP = st.dir === 'up' ? SWINGS.up : st.dir === 'down' ? SWINGS.down : (SWINGS[toolBase(look.tool)] || SWINGS.racket);
  if (swK >= 0) { lean += Math.sin(swK * Math.PI) * SWP.lean; lift -= (SWP.dip || 0) * Math.sin(swK * Math.PI); }
  const shK = st.shoot > 0 ? st.shoot : 0, gunIt = st.gun ? kitItem('gun', typeof st.gun === 'string' ? st.gun : (look.gun || 'popgun')) : null;
  const kick = shK > 0 && gunIt ? (0.22 + Math.min(0.5, (gunIt.burst || 1) * 0.08 + (gunIt.pierce ? 0.14 : 0) + (gunIt.stun || 0) * 0.04)) * (gunIt.burst > 1 ? Math.abs(Math.sin(shK * Math.PI * gunIt.burst)) : shK * shK) : 0;
  if (shK > 0) lean -= kick * 0.35;
  if (st.lunge) lean = 0.38;
  if (anim === 'stun') lean = Math.sin(t * 6) * 0.14;
  if (anim === 'lift') lean = -0.12;
  if (anim === 'dangle') lean = Math.sin(t * 7) * 0.08;
  // v2.13: kneel down and rummage through a container
  if (anim === 'search') { lean = 0.42 + Math.sin(t * 4.5) * 0.04; lift = -8.5; }
  // v2.4: human proportions. Longer legs and torso, a real neck, a smaller head (about 1 in 5), slimmer limbs.
  const big = red && (!sold || boss);
  const SW = big ? 10.4 : sold ? 8.4 : 7.4, HW = big ? 7.8 : sold ? 6.6 : 5.9, TL = big ? 19.5 : 17.5, R = big ? 6.6 : 6.1;
  const THIGH = big ? 13 : 11.8, SHIN = big ? 12.5 : 11.4, NECK = big ? 2.4 : 2.2;
  // v2.15: shorter arms that end at the hip when they hang, a little thicker, with smaller hands
  const UA = big ? 10.6 : 9.2, FA = big ? 10 : 8.5;
  const hip = { x: 0, y: -(THIGH + SHIN) + 0.6 - lift };
  const sh = { x: hip.x + Math.sin(lean) * TL, y: hip.y - Math.cos(lean) * TL };
  const hd = { x: sh.x + Math.sin(lean) * (R * 1.1 + NECK), y: sh.y - Math.cos(lean * 0.8) * (R * 1.1 + NECK) };

  const legPose = (back) => {
    const p = back ? ph + Math.PI : ph;
    let th, kn;
    if (anim === 'dash') { th = back ? -0.95 : 0.95; kn = back ? 0.6 : 0.25; }
    // v2.15: st.walk is a calm walk: a shorter stride and less knee lift than a sprint
    else if (gait) { const u = gu + (back ? 0.5 : 0); th = keyAt(RUN_TH, u); kn = keyAt(RUN_KN, u); }
    else if (moving) { const wk = st.walk ? 0.5 : 1; th = Math.sin(p) * (red ? 0.85 : 0.95) * wk; kn = Math.max(0, Math.sin(p - 1.3)) * 1.55 * (st.walk ? 0.6 : 1) + 0.12; }
    else if (anim === 'jump') { th = back ? -0.25 : 0.85; kn = back ? 0.55 : 1.5; }
    else if (anim === 'fall') { th = back ? -0.4 : 0.35; kn = back ? 0.35 : 0.9; }
    else if (anim === 'wall') { th = back ? 0.65 : 0.2; kn = back ? 1.4 : 0.55; }
    else if (anim === 'rope') { th = back ? -0.15 : 0.35; kn = 0.6; }
    else if (anim === 'stun') { th = back ? -0.2 : 0.25; kn = 0.2; }
    else if (anim === 'search') { th = back ? 0.05 : 1.3; kn = back ? 1.95 : 1.5; }
    else if (anim === 'dangle') { th = Math.sin(t * 13 + (back ? 2.2 : 0)) * 0.55 + 0.15; kn = 0.5 + Math.max(0, Math.sin(t * 13 + (back ? 3.6 : 1.4))) * 0.9; }
    else { th = back ? -0.13 : 0.13; kn = 0.06; }
    const k = { x: hip.x + Math.sin(th) * THIGH + (back ? -1.2 : 1.2), y: hip.y + Math.cos(th) * THIGH };
    const a = { x: k.x + Math.sin(th - kn) * SHIN, y: k.y + Math.cos(th - kn) * SHIN };
    if (crK <= 0) return { k, a, ang: th - kn };
    // v2.19: crouched, the feet stay planted and the knees fold: a low squat when still, short careful steps when moving
    let fx, fy;
    if (crWalk) { const sp = crS === 'stan' ? 0.5 : crS === 'chloe' ? 0.8 : 0.7, q = back ? ph * sp + Math.PI : ph * sp; fx = Math.cos(q) * (crS === 'stan' ? 5 : crS === 'chloe' ? 9 : 7) + (back ? -1 : 2); fy = -Math.max(0, -Math.sin(q)) * (crS === 'stan' ? 2 : 3.2); }
    else if (crS === 'stan') { fx = back ? -6.5 : 7; fy = 0; }
    else if (crS === 'chloe') { fx = back ? -7.5 : 9; fy = 0; }
    else { fx = back ? -4.5 : 5.5; fy = 0; }
    const C2 = legIK({ x: hip.x + (back ? -1.2 : 1.2), y: hip.y }, { x: fx, y: fy }, THIGH, SHIN);
    return { k: lerpP(k, C2.k, crK), a: lerpP(a, C2.a, crK), ang: (th - kn) * (1 - crK) + C2.ang * crK };
  };
  const armPose = (back, kOv = -1) => {
    const p = back ? ph : ph + Math.PI;
    let a, el;
    const kk = kOv >= 0 ? kOv : swK;
    if (anim === 'search') { a = 1.0 + Math.sin(t * 9 + (back ? 1.7 : 0)) * 0.32; el = -0.45 + Math.sin(t * 9 + (back ? 3.1 : 1.2)) * 0.32; }
    else if (st.rifle && anim !== 'down' && anim !== 'stun') {
      if (chase) { a = back ? 1.28 : 1.42; el = back ? 0.28 : 0.12; }
      else { a = back ? 0.62 : 0.82; el = back ? 0.95 : 0.78; }
    }
    else if (anim === 'dangle') { a = Math.PI - 0.55 + (back ? -0.2 : 0.1) + Math.sin(t * 9 + (back ? 1 : 0)) * 0.12; el = -1.45; }
    else if (anim === 'lift' && !back) { a = 2.35; el = -0.1; }
    else if (anim === 'lift' && back) { a = 0.5; el = -1.2; }
    else if (kk >= 0 && (!back || SWP.two)) { const P = swingAt(SWP, kk); a = P.a + (back ? -0.2 : 0); el = P.el + (back ? -0.4 : 0); }
    else if (shK > 0 && back && !red) { a = st.shootUp ? Math.PI - 0.08 - kick * 0.4 : Math.PI / 2 - 0.1 + kick * 0.9; el = 0.05 - kick * 0.3; }
    else if (kk >= 0 && back) { const P = swingAt(SWP, kk); a = -P.a * 0.25 - 0.3; el = -0.7; }
    else if (st.lunge) { a = 1.55 + (back ? -0.15 : 0.1); el = -0.05; }
    else if (chase) { a = 1.3 + Math.sin(t * 11 + (back ? 1.7 : 0)) * 0.2; el = -0.25; }
    else if (anim === 'dash') { a = back ? -1.6 : -1.9; el = 0.4; }
    else if (gait) { const u = gu + (back ? 0 : 0.5); const sw = keyAt(RUN_TH, u); a = sw * 1.05 + 0.1; el = 1.3 + Math.max(0, sw) * 0.3; }
    else if (moving) { a = -Math.sin(p) * (st.walk ? 0.45 : 1.05); el = st.walk ? -0.35 : -1.0; }
    // v2.12.1: arms reach out for balance instead of both going straight up over the head
    else if (anim === 'jump') { a = back ? -1.05 : 1.15; el = back ? 0.55 : -0.7; }
    else if (anim === 'fall') { a = back ? -1.5 : 1.75; el = back ? 0.35 : -0.45; }
    else if (anim === 'wall') { a = back ? -2.4 : -2.1; el = -0.35; }
    else if (anim === 'rope' || st.carry) { a = back ? -2.85 : -2.6; el = 0.25; }
    else if (anim === 'stun') { a = Math.sin(t * 12 + (back ? 2 : 0)) * 1.3 + (back ? 2.1 : -2.1); el = 0.6; }
    else if (st.laugh) { a = back ? 0.5 : 0.4; el = -2.1 + Math.sin(t * 20) * 0.2; }
    else { a = back ? -0.06 : 0.1; el = 0.34 + Math.sin(t * 2.4 + seed) * 0.06; }
    // v2.19: crouched, the arms come in close and forward, ready
    if (crK > 0 && !st.carry && kk < 0 && !(shK > 0) && anim !== 'search') {
      const ca = 0.78 + (crWalk ? Math.sin(ph * 0.7 + (back ? 0 : Math.PI)) * 0.18 : Math.sin(t * 2.2 + seed) * 0.03) + (back ? -0.12 : 0);
      let ta = ca, te = 0.95;
      if (crS === 'stan') { ta = (back ? 2.55 : 2.35) + Math.sin(t * 16 + seed) * 0.04; te = 2.05; } // arms over his head
      else if (crS === 'chloe') { ta = back ? 0.25 : 1.25 + (crWalk ? Math.sin(ph * 0.8) * 0.1 : 0); te = back ? 1.3 : 0.45; } // one arm out front, one back for balance
      a = a * (1 - crK) + ta * crK; el = el * (1 - crK) + te * crK;
    }
    // v2.22: elbows only bend forward (toward the inside of the arm), never backward
    el = Math.max(0.05, Math.abs(el));
    // v2.22: both shoulders sit at the top corner of the torso, a little below the neck, the far one just behind the near one
    const ox = back ? -SW * 0.16 : SW * 0.06, oy = 3.2;
    const s0 = { x: sh.x + ox * Math.cos(lean) + Math.sin(lean) * oy, y: sh.y + Math.cos(lean) * oy - ox * Math.sin(lean) };
    const e = { x: s0.x + Math.sin(a) * UA, y: s0.y + Math.cos(a) * UA };
    const h = { x: e.x + Math.sin(a + el) * FA, y: e.y + Math.cos(a + el) * FA };
    return { s: s0, e, h, a };
  };

  const drawLeg = (L, back) => {
    const col = back ? shade(pants, -0.24) : pants, sc = back ? shade(shoe, -0.2) : shoe;
    const at = (k) => ({ x: L.k.x + (L.a.x - L.k.x) * k, y: L.k.y + (L.a.y - L.k.y) * k });
    if (sold) {   // trousers tucked into tall boots, with a knee pad
      limb(g, [hip, L.k, at(0.62)], big ? [4.7, 3.7, 3.4] : [4.2, 3.4, 3.2], col, ink, C, flat);
      limb(g, [at(0.5), L.a], big ? [3.3, 2.9] : [3, 2.6], sc, ink, C, flat);
      if (!flat) { const q = Math.atan2(L.a.y - hip.y, L.a.x - hip.x) - Math.PI / 2; g.save(); g.translate(L.k.x + 1.3, L.k.y); g.rotate(q); rr(g, -2.4, -3.1, 5, 6, 1.8); g.fillStyle = C(back ? '#1c1d1a' : '#30322d'); g.fill(); g.strokeStyle = ink; g.lineWidth = 1.4; g.stroke(); g.fillStyle = 'rgba(255,255,255,0.14)'; g.fillRect(-0.4, -2, 2, 1.1); g.restore(); }
    } else {      // jeans: full at the thigh, loose at the hem, a sock and an ankle under them
      limb(g, [at(0.72), L.a], [1.9, 1.7], back ? '#b9b2a6' : '#e6dfd2', ink, C, flat);
      limb(g, [hip, L.k, at(0.84)], big ? [4.7, 3.5, 3.2] : [3.9, 3.05, 2.85], col, ink, C, flat);
      if (!flat) { // the turned-up hem and a crease behind the knee
        const q = Math.atan2(L.a.y - L.k.y, L.a.x - L.k.x), h = at(0.84); g.save(); g.translate(h.x, h.y); g.rotate(q);
        g.fillStyle = C(shade(col, 0.16)); rr(g, 0.4, -3.1, 2.1, 6.2, 0.8); g.fill(); g.strokeStyle = ink; g.lineWidth = 1.2; g.stroke(); g.restore();
        g.strokeStyle = 'rgba(0,0,0,0.28)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(L.k.x - 2.4, L.k.y - 0.8); g.lineTo(L.k.x + 0.6, L.k.y + 0.7); g.stroke();
      }
    }
    // shoe: a heel, a toe, a sole and laces
    g.save(); g.translate(L.a.x, L.a.y); g.rotate(-L.ang * 0.35);
    g.beginPath(); g.moveTo(-2.9, -2.5); g.quadraticCurveTo(-4.4, 0.4, -3.8, 2.9); g.lineTo(7.4, 2.9); g.quadraticCurveTo(8.7, 1.4, 6.9, 0.2); g.quadraticCurveTo(4, -0.7, 2.4, -2.7); g.closePath();
    g.fillStyle = C(sc); g.fill(); g.lineWidth = 2.2; g.strokeStyle = ink; g.stroke();
    if (!flat) {
      g.fillStyle = C(sold ? '#0f0d0c' : red ? '#5a5060' : back ? '#b8b2a8' : '#f2ede6'); rr(g, -3.7, 1.55, 11.3, 1.45, 0.7); g.fill();
      g.fillStyle = C(shade(sc, 0.22)); g.beginPath(); g.ellipse(5.2, 0.7, 1.9, 0.75, 0.15, 0, 7); g.fill();
      if (!sold) { g.strokeStyle = C(shade(sc, 0.55)); g.lineWidth = 1; g.beginPath(); for (const k of [0, 1.2]) { g.moveTo(1.5 + k * 1.1, -1.9 + k); g.lineTo(3 + k * 1.1, -1.5 + k); } g.stroke(); }
    }
    g.restore();
  };
  const drawArm = (A, back) => {
    if (sold) {
      const sc = back ? shade(shirt, -0.28) : shirt;
      limb(g, [A.s, A.e, A.h], boss ? [4, 3.2, 2.6] : [3.5, 2.9, 2.3], sc, ink, C, flat);
      // red Korp armband on the upper arm
      const bx = A.s.x + (A.e.x - A.s.x) * 0.5, by = A.s.y + (A.e.y - A.s.y) * 0.5;
      const dx = A.e.x - A.s.x, dy = A.e.y - A.s.y, L = Math.hypot(dx, dy) || 1;
      g.strokeStyle = C(back ? '#8a2420' : '#d8362e'); g.lineWidth = 3.2; g.lineCap = 'butt';
      g.beginPath(); g.moveTo(bx - dy / L * 3.4, by + dx / L * 3.4); g.lineTo(bx + dy / L * 3.4, by - dx / L * 3.4); g.stroke(); g.lineCap = 'round';
      // glove
      g.fillStyle = C(back ? '#141210' : '#24201c'); g.strokeStyle = ink; g.lineWidth = 2.2;
      g.beginPath(); g.arc(A.h.x, A.h.y, boss ? 3.4 : 2.9, 0, 7); g.fill(); g.stroke();
      if (boss && chase && !back) { g.lineWidth = 1.6; for (let k = -1; k <= 1; k++) { g.beginPath(); g.moveTo(A.h.x + 2, A.h.y + k * 2.2); g.lineTo(A.h.x + 6.5, A.h.y + k * 3); g.stroke(); } }
      return;
    }
    const sk = back ? shade(skin, -0.18) : skin;
    limb(g, [A.s, A.e, A.h], big ? [3.2, 2.7, 2] : [2.8, 2.35, 1.65], sk, ink, C, flat);
    // the hand: a palm and a thumb, turned the way the forearm points
    const ha = Math.atan2(A.h.y - A.e.y, A.h.x - A.e.x), hr = big ? 3 : 2.5;
    g.save(); g.translate(A.h.x, A.h.y); g.rotate(ha); g.fillStyle = C(sk); g.strokeStyle = ink; g.lineWidth = 2;
    g.beginPath(); g.ellipse(1.2, 0, hr * 1.12, hr * 0.92, 0, 0, 7); g.fill(); g.stroke();
    g.beginPath(); g.ellipse(1.5, -hr * 0.8, hr * 0.72, hr * 0.36, 0.45, 0, 7); g.fill(); if (!flat) { g.lineWidth = 1.1; g.stroke(); }
    g.restore();
    // the sleeve grows out of the shoulder and ends in a hem
    const sc = back ? shade(shirt, -0.3) : shirt, k1 = look.char === 'chloe' && !red ? 1.72 : look.char === 'stan' && !red ? 1.5 : 0.7;   // long sleeves on Stan's jacket and Chloe's hoodie
    const sr = big ? [4, 3.6, 2.8] : [3.5, 3.05, 2.45], cu = k1 > 1 ? { x: A.e.x + (A.h.x - A.e.x) * (k1 - 1), y: A.e.y + (A.h.y - A.e.y) * (k1 - 1) } : { x: A.s.x + (A.e.x - A.s.x) * k1, y: A.s.y + (A.e.y - A.s.y) * k1 };
    limb(g, k1 > 1 ? [A.s, A.e, cu] : [A.s, cu], k1 > 1 ? sr : [sr[0], sr[1] + 0.25], sc, ink, C, flat);
    if (!flat) { const from = k1 > 1 ? A.e : A.s, q = Math.atan2(cu.y - from.y, cu.x - from.x), w = (k1 > 1 ? sr[2] : sr[1]) + 0.3; g.strokeStyle = C(shade(sc, -0.42)); g.lineWidth = 1.5; g.beginPath(); g.moveTo(cu.x - Math.sin(q) * w, cu.y + Math.cos(q) * w); g.lineTo(cu.x + Math.sin(q) * w, cu.y - Math.cos(q) * w); g.stroke(); }
    if (red && chase && !back) { g.lineWidth = 1.6; for (let k = -1; k <= 1; k++) { g.beginPath(); g.moveTo(A.h.x + 2, A.h.y + k * 2.2); g.lineTo(A.h.x + 6.5, A.h.y + k * 3); g.stroke(); } }
  };

  const LB = legPose(true), LF = legPose(false), AF = armPose(false);
  let AB = armPose(true);
  // v2.22: where the weapon points while it is not swinging, and the grip for a second hand on two-handed weapons
  const holdW = !red && !st.noRacket && anim !== 'down' && anim !== 'hide' && anim !== 'dangle' && !st.carry && !st.rifle;
  const restAng = (anim === 'jump' || anim === 'fall' || anim === 'wall' || anim === 'rope' ? -0.55 : 0.45) + (moving ? Math.sin(ph) * 0.12 : 0);
  const wAng = st.swing > 0 ? Math.atan2(AF.h.y - AF.e.y, AF.h.x - AF.e.x) : restAng;
  const wDir = wAng + (st.swing > 0 ? 0 : 0.4);
  const twoH = holdW && SWP.two && swK < 0 && !(shK > 0) && !['wall', 'rope', 'lift', 'search', 'stun'].includes(anim);
  let grip2 = null;
  if (twoH) {
    grip2 = { x: AF.h.x + Math.cos(wDir) * 6, y: AF.h.y + Math.sin(wDir) * 6 };
    const ik = armIK(AB.s, grip2, UA, FA);
    if (ik) AB = { s: AB.s, e: ik.e, h: ik.h, a: ik.a };
  }

  // ---- things behind the body
  if (look.extra === 'cape' && !red) {
    const flow = moving ? 13 + Math.sin(ph * 2) * 3 : anim === 'jump' || anim === 'fall' ? 8 : 3 + Math.sin(t * 2) * 1.5;
    g.beginPath(); g.moveTo(sh.x - 5, sh.y + 1); g.quadraticCurveTo(-13 - flow, sh.y + 12, -9 - flow, hip.y + 12); g.quadraticCurveTo(-4 - flow * 0.4, hip.y + 8, -1, hip.y + 5); g.closePath();
    g.fillStyle = C('#c23b5a'); g.fill(); g.lineWidth = 2.6; g.strokeStyle = ink; g.stroke();
    if (!flat) { g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 2; g.beginPath(); g.moveTo(sh.x - 4, sh.y + 4); g.quadraticCurveTo(-9 - flow * 0.7, sh.y + 14, -6 - flow * 0.8, hip.y + 9); g.stroke(); }
  }
  if (hairStyle === 'long') drawHairBack(g, hd, R, hairCol, t, moving, C, ink);
  // v2.39: while you carry something in both hands (a car battery, a fuel can), your weapon is strapped across your back
  if (st.carry && !red && !st.noRacket && anim !== 'down' && anim !== 'hide' && anim !== 'dangle') {
    const bx = hip.x + 3, by = hip.y + 3;
    drawRacket(g, bx, by, -2.5 + lean * 0.5, 0, C, ink, null, look.tool || 'racket', 0.8, tint);
    if (!flat) { g.save(); g.translate(bx, by); g.rotate(-0.52 + lean * 0.5); g.fillStyle = C('#3a2e24'); g.strokeStyle = ink; g.lineWidth = 1.4; rr(g, -3.5, -9, 7, 3.2, 1); g.fill(); g.stroke(); g.restore(); }
  }
  if (look.extra === 'backpack' && !red) {
    g.save(); g.translate(sh.x - SW + 1, sh.y + 2); g.rotate(lean);
    rr(g, -6, 0, 9, 15, 3); g.fillStyle = C('#e8a627'); g.fill(); g.lineWidth = 2.4; g.strokeStyle = ink; g.stroke();
    if (!flat) { g.fillStyle = 'rgba(0,0,0,0.2)'; g.fillRect(-5, 8, 7, 3); }
    g.restore();
  }
  drawArm(AB, true);
  if (gunIt && gunIt.id !== 'none' && !red && anim !== 'down') {
    // aimed along the forearm while shooting, pointing down at the side otherwise
    const ga = shK > 0 ? Math.atan2(AB.h.y - AB.e.y, AB.h.x - AB.e.x) : 0.35;
    g.save(); g.translate(AB.h.x, AB.h.y); g.rotate(ga);
    const tip = drawGunInHand(g, gunIt.id, C, ink, tint);
    const burst = gunIt.burst || 1, fl = burst > 1 ? (shK * burst) % 1 : shK;
    if (shK > 0 && fl > 0.55 && !flat) {
      const r = 3 + (gunIt.pierce ? 3 : 0) + Math.min(3, (gunIt.stun || 0));
      g.fillStyle = 'rgba(255,236,160,0.95)'; g.beginPath(); g.moveTo(tip, -r * 0.6); g.lineTo(tip + r * 2.2, 0); g.lineTo(tip, r * 0.6); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,170,60,0.8)'; g.beginPath(); g.arc(tip + 1, 0, r * 0.6, 0, 7); g.fill();
    }
    g.restore();
  }
  drawLeg(LB, true);
  drawLeg(LF, false);

  // ---- torso
  g.save();
  g.translate(hip.x, hip.y); g.rotate(lean);
  const torso = () => {
    // v2.16: side view with the chest forward and a flatter back, so the body reads as facing the way the face does
    // v2.54: sloped shoulders, a waist, and a hem that sits over the hips
    g.beginPath(); g.moveTo(-HW + 0.1, 3); g.quadraticCurveTo(-HW - 0.7, -1.5, -HW + 0.5, -TL * 0.36);
    g.quadraticCurveTo(-SW - 0.9, -TL * 0.72, -SW + 2, -TL + 0.7); g.quadraticCurveTo(-SW * 0.4, -TL - 1.7, 0, -TL - 2.1); g.quadraticCurveTo(SW * 0.5, -TL - 1.6, SW - 1.7, -TL + 1.5);
    g.quadraticCurveTo(SW + 1.7, -TL * 0.62, HW + 0.5, -TL * 0.3); g.quadraticCurveTo(HW + 0.1, -1, HW + 0.7, 3); g.quadraticCurveTo(0, 4.9, -HW + 0.1, 3); g.closePath();
  };
  torso();
  if (flat) g.fillStyle = C(shirt);
  else { const tg = g.createLinearGradient(-SW, 0, SW, 0); tg.addColorStop(0, C(shade(shirt, -0.12))); tg.addColorStop(0.55, C(shirt)); tg.addColorStop(1, C(shade(shirt, 0.18))); g.fillStyle = tg; }
  g.fill();
  if (!flat) {
    g.save(); torso(); g.clip();
    g.fillStyle = C(shade(shirt, -0.34)); g.beginPath(); g.ellipse(-SW - 3, -TL * 0.45, 8, TL * 1.1, 0, 0, 7); g.fill();
    g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(-SW, -1, SW * 2, 6);
    g.strokeStyle = rim; g.lineWidth = 2.2; g.beginPath(); g.moveTo(SW - 2.5, -TL + 0.5); g.quadraticCurveTo(SW + 0.2, -TL + 4, HW - 0.4, 0); g.stroke();
    // shirt details
    if (sold) {
      // plate carrier with pouches, and the Korp mark on the chest
      g.fillStyle = C(vest); rr(g, -SW + 2.5, -TL + 1.5, SW * 2 - 4, TL - 1, 3); g.fill();
      g.fillStyle = C(shade(vest, 0.14)); for (const px of [-SW + 4, -2.5, SW - 9]) { rr(g, px, -5.5, 5.5, 5, 1.2); g.fill(); }
      g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-SW + 3, -6.5); g.lineTo(SW - 3, -6.5); g.stroke();
      // v2.34: webbing loops across the carrier, flaps and snaps on the pouches, a worn light edge on the plate
      g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 0.5; for (const wy of [-TL + 5, -TL + 8, -TL + 11]) { g.beginPath(); for (let wx = -SW + 3; wx < SW - 3; wx += 2.2) { g.moveTo(wx, wy); g.lineTo(wx + 1.2, wy); } g.stroke(); }
      g.fillStyle = C(shade(vest, -0.12)); for (const px of [-SW + 4, -2.5, SW - 9]) { g.fillRect(px, -5.5, 5.5, 1.6); g.fillStyle = C('#1a1c1e'); g.fillRect(px + 2.2, -4.6, 1, 0.9); g.fillStyle = C(shade(vest, -0.12)); }
      g.strokeStyle = 'rgba(255,255,255,0.16)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(-SW + 3, -TL + 2); g.lineTo(SW - 3, -TL + 2); g.stroke();
      if (boss) { g.strokeStyle = C('#d8362e'); g.lineWidth = 3; g.beginPath(); g.moveTo(-SW + 3, -TL + 2); g.lineTo(SW - 3, -2); g.stroke(); }
      if (!flash) corpMark(g, 3.5, -TL * 0.62, 2.6, nk ? nightCol('#e2453c', nk * 0.35) : '#e2453c', C('#e9e4d8'));
    } else if (red) {
      g.fillStyle = C('#fafafa'); g.beginPath(); g.arc(2.5, -TL * 0.55, 4.6, 0, 7); g.fill(); g.lineWidth = 1.6; g.strokeStyle = INK; g.stroke();
      g.fillStyle = INK; g.font = 'bold 7px sans-serif'; g.textAlign = 'center'; g.fillText('D', 2.5, -TL * 0.55 + 2.6);
    } else {
      const dk = C(shade(shirt, -0.3)), lt = C(shade(shirt, 0.3));
      if (look.char === 'stan') {          // an open work jacket over a pale tee, with a chest pocket
        g.fillStyle = C('#cfc6b4'); g.beginPath(); g.moveTo(1.2, -TL - 2); g.lineTo(5.6, -TL); g.lineTo(4.4, 5); g.lineTo(1.6, 5); g.closePath(); g.fill();
        g.strokeStyle = dk; g.lineWidth = 1.6; g.beginPath(); g.moveTo(1.2, -TL - 2); g.lineTo(1.6, 5); g.moveTo(5.6, -TL); g.lineTo(4.4, 5); g.stroke();
        rr(g, -4.6, -TL * 0.62, 4.4, 4, 0.8); g.fillStyle = dk; g.fill(); g.fillStyle = lt; g.fillRect(-4.6, -TL * 0.62, 4.4, 1);
      } else if (look.char === 'chloe') {  // a hoodie: front pocket and two drawstrings
        g.fillStyle = dk; g.beginPath(); g.moveTo(-2.6, -6.4); g.lineTo(5, -6.4); g.lineTo(6.6, -0.8); g.lineTo(-4, -0.8); g.closePath(); g.fill();
        g.strokeStyle = C('#efe8da'); g.lineWidth = 1.3; g.beginPath(); g.moveTo(2, -TL + 1.4); g.lineTo(2.2, -TL + 6); g.moveTo(4.2, -TL + 1.6); g.lineTo(4.6, -TL + 5.2); g.stroke();
      } else {                             // a sports tee: a pale side panel and a stripe across the chest
        g.fillStyle = lt; g.beginPath(); g.moveTo(-SW, -TL * 0.62); g.lineTo(SW + 2, -TL * 0.74); g.lineTo(SW + 2, -TL * 0.58); g.lineTo(-SW, -TL * 0.46); g.closePath(); g.fill();
      }
      g.strokeStyle = 'rgba(0,0,0,0.24)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-HW + 1.4, -TL * 0.3); g.quadraticCurveTo(-1.5, -TL * 0.24, 0.4, -TL * 0.32); g.moveTo(HW - 0.4, -2.2); g.quadraticCurveTo(2.2, -1.4, 0.6, -2.6); g.stroke();   // cloth folds at the waist
    }
    g.restore();
  }
  torso(); g.lineWidth = 2.8; g.strokeStyle = ink; g.stroke();
  if (look.char === 'chloe' && !red && !sold) { g.beginPath(); g.ellipse(-3.4, -TL - 0.6, 5, 3, -0.25, 0, 7); g.fillStyle = C(shade(shirt, -0.16)); g.fill(); g.lineWidth = 2; g.stroke(); }   // the hood, resting on her back
  // armour from the Kit Locker, worn over the shirt
  const arm = !red && !sold ? armorBase(look.armor) : null;
  // v2.34: each armour piece is worn the way its picture looks: same colours, same quilting, plates, stripes and straps
  if (!red && !sold && look.armor && look.armor !== 'none') wornArmor(g, look.armor, SW, TL, HW, torso, C, ink, flat, flash);
  // collar + belt
  g.strokeStyle = ink; g.lineWidth = 2; g.beginPath(); g.moveTo(-4, -TL - 1.2); g.quadraticCurveTo(0, -TL + 3, 4.5, -TL - 1.2); g.stroke();
  g.fillStyle = C(red ? '#141218' : '#2a2430'); g.fillRect(-HW + 0.5, 0.5, HW * 2 - 1, 2.6);
  if (!red && !flash) { g.fillStyle = C('#e8c227'); g.fillRect(1, 0.6, 3, 2.4); }
  g.restore();
  if (look.extra === 'scarf' && !red) {
    g.save(); g.translate(sh.x, sh.y); g.rotate(lean);
    rr(g, -7, -3, 14, 5.5, 2.5); g.fillStyle = C('#4fae5b'); g.fill(); g.lineWidth = 2; g.strokeStyle = ink; g.stroke();
    const fl = moving ? 8 + Math.sin(ph * 2) * 2 : 1;
    g.beginPath(); g.moveTo(-5, 0); g.lineTo(-11 - fl, 6 + (moving ? -2 : 4)); g.lineTo(-7 - fl, 8); g.lineTo(-3, 2); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }

  // ---- head
  g.save();
  g.translate(hd.x, hd.y);
  let tilt = lean * 0.4;
  if (st.laugh) tilt = -0.35 + Math.sin(t * 22) * 0.06;
  if (anim === 'stun') tilt = Math.sin(t * 5) * 0.25;
  if (anim === 'jump') tilt -= 0.08;
  g.rotate(tilt);
  // neck
  limb(g, [{ x: -R * 0.08, y: R * 0.5 }, { x: -R * 0.2, y: R * 1.1 + NECK + 0.6 }], [R * 0.36, R * 0.46], shade(skin, -0.16), ink, C, flat, 0.6);
  const skull = () => { g.beginPath(); g.moveTo(-R * 0.98, -R * 0.12); g.bezierCurveTo(-R * 1.02, -R * 1.5, R * 1.0, -R * 1.42, R * 0.97, -R * 0.2); g.lineTo(R * 0.93, R * 0.42); g.quadraticCurveTo(R * 0.94, R * 0.98, R * 0.5, R * 1.1); g.quadraticCurveTo(R * 0.08, R * 1.12, -R * 0.34, R * 0.84); g.quadraticCurveTo(-R * 0.94, R * 0.55, -R * 0.98, -R * 0.12); g.closePath(); };
  skull();
  if (flat) g.fillStyle = C(skin);
  else { const hg = g.createRadialGradient(R * 0.35, -R * 0.4, 1, 0, 0, R * 1.1); hg.addColorStop(0, C(shade(skin, 0.28))); hg.addColorStop(0.6, C(skin)); hg.addColorStop(1, C(shade(skin, -0.14))); g.fillStyle = hg; }
  g.fill();
  if (!flat) {
    g.save(); skull(); g.clip();
    g.fillStyle = 'rgba(0,0,0,0.1)'; g.beginPath(); g.arc(-R * 1.25, R * 0.15, R * 0.75, 0, 7); g.fill();
    g.fillStyle = 'rgba(0,0,0,0.1)'; g.beginPath(); g.ellipse(R * 0.2, R * 1.05, R * 0.9, R * 0.35, 0, 0, 7); g.fill();
    g.restore();
    g.strokeStyle = rim; g.lineWidth = 2.2; g.beginPath(); g.arc(0, 0, R - 1.4, -1.35, 0.15); g.stroke();
  }
  skull(); g.lineWidth = 2.7; g.strokeStyle = ink; g.stroke();
  // ear
  // v2.14: a soft ear further back (a dark outlined ear read as an eye at game size and made the face look backwards)
  // v2.15: no ear at all now; the hair covers the back of the head
  // and a small nose on the side you face, so the profile reads at a glance
  if (!sold) { g.beginPath(); g.moveTo(R * 0.9, -R * 0.16); g.quadraticCurveTo(R * 1.42, R * 0.16, R * 0.92, R * 0.34); g.closePath(); g.fillStyle = C(skin); g.fill(); g.lineWidth = 1.9; g.strokeStyle = ink; g.beginPath(); g.moveTo(R * 0.93, -R * 0.14); g.quadraticCurveTo(R * 1.42, R * 0.16, R * 0.92, R * 0.34); g.stroke(); }
  // hair (front)
  drawHair(g, R, hairStyle, hairCol, t, moving, C, ink);
  // face: drawn at the old head size, then scaled down to fit the smaller head
  const FR = 10.4; g.save(); g.scale(R / FR, R / FR);
  { const R = FR;
  if (eyes) drawSilEyes(g, R, eyes, red && !sold, chase, anim, t, seed);
  else if (sold) drawSoldierFace(g, R, anim, chase, st.laugh, t, ink, flash);
  else if (!red && !flash && st.pix) { if (anim !== 'down') { const e2 = R * 0.5, ey = -R * 0.04; g.fillStyle = '#120e18'; g.fillRect(e2 - 2.2, ey - 3.6, 4.4, 6.8); g.fillStyle = '#ffffff'; g.fillRect(e2 + 0.1, ey - 3.6, 2, 2); } drawMouth(g, R, anim, chase, ink); }
  else if (!red && !flash) { drawSilEyes(g, R, PALE_EYES, false, chase, anim, t, seed); drawMouth(g, R, anim, chase, ink); }
  else drawFace(g, R, st, anim, red, chase, flash, seed, t, look, ink, flat);
  if (sold && eyes && !sil && !flash) drawSoldierFace(g, R, anim, chase, st.laugh, t, 'rgba(0,0,0,0.55)', false, true);
  }
  g.restore();
  // hat
  if (sold) drawSoldierHead(g, R, boss, chase, anim, t, C, ink, flat, nk);
  else if (!red && look.armor === 'helmet') {
    // v2.34: the bike helmet is worn on the head, like its picture: a vented red shell with a chin strap
    const hc = (ARMOR_LOOK.helmet || {}).col || '#e2453c';
    g.beginPath(); g.moveTo(-R * 1.12, -R * 0.05); g.quadraticCurveTo(-R * 1.25, -R * 1.42, R * 0.15, -R * 1.38); g.quadraticCurveTo(R * 1.3, -R * 1.25, R * 1.18, -R * 0.2); g.lineTo(R * 0.8, -R * 0.38); g.quadraticCurveTo(0, -R * 0.62, -R * 1.12, -R * 0.05); g.closePath();
    if (flat) g.fillStyle = C(hc); else { const hg2 = g.createLinearGradient(0, -R * 1.4, 0, 0); hg2.addColorStop(0, C(shade(hc, 0.35))); hg2.addColorStop(1, C(shade(hc, -0.3))); g.fillStyle = hg2; }
    g.fill(); g.lineWidth = 2.2; g.strokeStyle = ink; g.stroke();
    if (!flat) { g.fillStyle = C('#16181c'); for (const vx of [-0.45, 0.05, 0.55]) { g.beginPath(); g.ellipse(vx * R, -R * 1.02, R * 0.14, R * 0.28, 0.2, 0, 7); g.fill(); } g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.ellipse(-R * 0.5, -R * 1.18, R * 0.3, R * 0.12, -0.3, 0, 7); g.fill(); }
    g.strokeStyle = C('#2a2a2e'); g.lineWidth = 1; g.beginPath(); g.moveTo(-R * 0.6, -R * 0.25); g.quadraticCurveTo(0, R * 1.1, R * 0.7, -R * 0.3); g.stroke();
  }
  else if (!red && look.hat && look.hat !== 'none') { g.save(); g.scale(R / 10, R / 10); drawHat(g, 0, 0, look.hat, t, C, ink); g.restore(); }
  else if (red && look.hat === 'cap') { g.save(); g.scale(R / 10, R / 10); drawHat(g, 0, 0, 'cap', t, (c) => C(c === '#3a7fb5' ? '#2a2630' : c), ink); g.restore(); }
  g.restore();

  // ---- front arm + racket
  drawArm(AF, false);
  if (st.rifle && anim !== 'down') drawRifle(g, AF.h, AB.h, chase, C, ink, flat, t, tint);
  if (!red && !st.noRacket && anim !== 'down' && anim !== 'hide' && anim !== 'dangle' && !st.carry) {
    const ang = Math.atan2(AF.h.y - AF.e.y, AF.h.x - AF.e.x);
    if (swK >= 0 && !flat) {
      const [s0, s1] = strikeOf(SWP);
      if (swK > s0 && swK < s1) for (const [dk, al] of [[0.16, 0.16], [0.08, 0.3]]) {
        const P = armPose(false, Math.max(0, swK - dk)); const a2 = Math.atan2(P.h.y - P.e.y, P.h.x - P.e.x);
        g.save(); g.globalAlpha *= al; drawRacket(g, P.h.x, P.h.y, a2, st.swing, C, ink, null, look.tool || 'racket', 0.74, tint); g.restore();
      }
    }
    // v2.22: the far hand comes round in front of the body to hold the handle too
    if (grip2 && !flat) { const lng = look.char === 'chloe' || look.char === 'stan'; limb(g, [AB.e, AB.h], lng ? [2.9, 2.3] : [2.35, 1.65], lng ? shade(shirt, -0.3) : shade(skin, -0.18), ink, C, flat); }
    drawRacket(g, AF.h.x, AF.h.y, st.swing > 0 ? ang : (anim === 'jump' || anim === 'fall' || anim === 'wall' || anim === 'rope' ? -0.55 : 0.45) + (moving ? Math.sin(ph) * 0.12 : 0), st.swing, C, ink, null, look.tool || 'racket', 0.74, tint);
    // v2.22: fingers close over the handle, so the hand holds the grip instead of the handle sitting on top of it
    if (!flat || flash) { if (grip2) drawFist(g, AB.h.x, AB.h.y, wDir, C(shade(skin, -0.18)), ink, big); drawFist(g, AF.h.x, AF.h.y, wDir, C(skin), ink, big); }
  }
  g.restore();

  // ---- motion lines
  if (anim === 'dash' || (red && chase && Math.abs(st.vx || 0) > 50)) {
    g.save(); g.strokeStyle = 'rgba(27,24,32,0.5)'; g.lineWidth = 2.4; g.lineCap = 'round';
    for (let k = 0; k < 3; k++) { const yy = feet - (14 + k * 15) * s, xx = x - f * (20 + k * 4) * s; g.beginPath(); g.moveTo(xx, yy); g.lineTo(xx - f * (16 + ((t * 40 + k * 7) % 12)) * s, yy); g.stroke(); }
    g.restore();
  }
}

function drawMouth(g, R, anim, chase, ink) {
  if (anim === 'down') return;
  g.save(); g.strokeStyle = 'rgba(40,20,18,0.8)'; g.lineWidth = 1.2; g.lineCap = 'round';
  const mx = R * 0.66, my = R * 0.44;
  g.beginPath();
  if (chase || anim === 'stun') { g.ellipse(mx, my, 1.6, 1.2, 0, 0, 7); g.stroke(); }
  else { g.moveTo(mx - 2.2, my); g.quadraticCurveTo(mx, my + 0.9, mx + 2.4, my - 0.3); g.stroke(); }
  g.restore();
}

function drawSilEyes(g, R, sil, red, chase, anim, t, seed) {
  if (anim === 'down') return;
  const e1 = R * (sil.real ? 0.3 : 0.12), e2 = R * (sil.real ? 0.74 : 0.62), ey = -R * 0.06;
  const blink = (Math.floor(t * 9 + seed * 3) % 41) === 0;
  if (blink && !red) return;
  // a black additive glow adds nothing, so skip it (the rim-light pass uses one)
  if (!/^rgba\(0,0,0,/.test(sil.glow)) {
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (const ex of [e1, e2]) {
    const gR = sil.r || 9, gA = sil.a || 0.9;
    const gr = g.createRadialGradient(ex, ey, 0, ex, ey, gR);
    gr.addColorStop(0, sil.glow + gA + ')'); gr.addColorStop(1, sil.glow + '0)');
    g.fillStyle = gr; g.fillRect(ex - gR, ey - gR, gR * 2, gR * 2);
  }
  g.restore();
  }
  if (sil.real && !red) {
    // real eyes: almond whites, a dark iris looking where you face, a catchlight, and a brow
    const look = chase ? 0.9 : 0.55;
    // v2.15: a true side view: only the eye on the side you face, so the head can never read as turned the other way
    for (const [ex, sc] of [[R * 0.68, 1.15]]) {
      g.save(); g.translate(ex + 0.4, ey); g.scale(sc, 1);
      g.fillStyle = '#d4dade'; g.beginPath(); g.ellipse(0, 0, 2.3, 1.6, 0, 0, 7); g.fill();
      g.fillStyle = '#2a1e16'; g.beginPath(); g.arc(look, 0.2, 1.45, 0, 7); g.fill();
      g.fillStyle = '#060404'; g.beginPath(); g.arc(look + 0.1, 0.15, 0.85, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.95)'; g.beginPath(); g.arc(look + 0.6, -0.5, 0.45, 0, 7); g.fill();
      g.strokeStyle = 'rgba(8,6,10,0.9)'; g.lineWidth = 0.9; g.beginPath(); g.ellipse(0, 0, 2.3, 1.6, 0, Math.PI * 0.95, Math.PI * 2.05); g.stroke();
      g.strokeStyle = 'rgba(8,6,10,0.75)'; g.lineWidth = 1.1; g.lineCap = 'round';
      const worry = chase ? 0.6 : 0;
      g.beginPath(); g.moveTo(-2.4, -3.1 + worry * 0.3); g.quadraticCurveTo(0, -3.9 - worry * 0.4, 2.5, -3.3 + worry); g.stroke();
      g.restore();
    }
    return;
  }
  g.fillStyle = sil.eye;
  for (const ex of [e1, e2]) { g.beginPath(); if (red) { g.moveTo(ex - 3, ey - 2.4); g.lineTo(ex + 3.2, ey - 0.6); g.lineTo(ex + 2.2, ey + 2); g.lineTo(ex - 2.6, ey + 1.2); g.closePath(); } else g.ellipse(ex + 0.6, ey, sil.ew || 2.6, sil.eh || 3.4, 0, 0, 7); g.fill(); }
  g.restore ? 0 : 0;
}

function drawFace(g, R, st, anim, red, chase, flash, seed, t, look, ink, flat) {
  const e1 = R * 0.12, e2 = R * 0.62, ey = -R * 0.06;
  const blink = !red && (Math.floor(t * 9 + seed * 3) % 41) === 0;
  const hurt = anim === 'down' || anim === 'stun' || st.hurt;
  const look_up = anim === 'jump' ? -0.9 : anim === 'fall' ? 0.6 : 0;
  g.lineCap = 'round';
  if (red) {
    // sunken eye shadow + glowing red eyes + heavy brows + toothy grin
    if (!flash) { g.fillStyle = 'rgba(60,20,40,0.28)'; g.beginPath(); g.ellipse((e1 + e2) / 2, ey + 0.5, R * 0.55, R * 0.26, 0, 0, 7); g.fill(); }
    if (hurt) {
      g.strokeStyle = ink; g.lineWidth = 1.8;
      for (const ex of [e1, e2]) { g.beginPath(); g.arc(ex, ey, 2.6, 0, Math.PI * 1.6); g.stroke(); }
    } else {
      const glow = chase ? 1 : 0.7;
      for (const ex of [e1, e2]) {
        if (!flash) { g.fillStyle = `rgba(255,40,20,${0.35 * glow})`; g.beginPath(); g.arc(ex + 0.5, ey, 4.6, 0, 7); g.fill(); }
        g.fillStyle = flash ? '#fff' : chase ? '#ff2a14' : '#d82a1e';
        g.beginPath(); g.ellipse(ex + 0.6, ey + 0.4, 2.5, chase ? 2.7 : 1.9, 0, 0, 7); g.fill();
        g.fillStyle = '#fff2c0'; g.beginPath(); g.arc(ex + 1.2, ey - 0.3, 0.8, 0, 7); g.fill();
      }
    }
    g.strokeStyle = ink; g.lineWidth = 2.8;
    g.beginPath(); g.moveTo(e1 - 3.2, ey - 5.2); g.lineTo(e1 + 2.8, ey - 2.6); g.moveTo(e2 + 3.4, ey - 5.6); g.lineTo(e2 - 2.4, ey - 2.6); g.stroke();
    // grin
    const open = st.laugh ? 4.2 + Math.abs(Math.sin(t * 22)) * 1.5 : chase ? 3.2 : 1.8;
    const mx0 = R * 0.0, mx1 = R * 0.95, my = R * 0.48;
    g.beginPath(); g.moveTo(mx0, my - 1); g.quadraticCurveTo((mx0 + mx1) / 2, my + 1.5, mx1, my - 2.2);
    g.quadraticCurveTo((mx0 + mx1) / 2, my + open + 2.6, mx0, my - 1); g.closePath();
    g.fillStyle = flash ? '#fff' : '#3a0d14'; g.fill();
    g.save(); g.clip();
    g.fillStyle = '#fafafa'; g.fillRect(mx0 - 1, my - 4, mx1 - mx0 + 2, 3.4);
    g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 0.8; for (let k = mx0 + 2; k < mx1; k += 2.4) { g.beginPath(); g.moveTo(k, my - 3); g.lineTo(k, my + 0.6); g.stroke(); }
    g.restore();
    g.lineWidth = 2; g.strokeStyle = ink; g.beginPath(); g.moveTo(mx0, my - 1); g.quadraticCurveTo((mx0 + mx1) / 2, my + 1.5, mx1, my - 2.2); g.quadraticCurveTo((mx0 + mx1) / 2, my + open + 2.6, mx0, my - 1); g.stroke();
    return;
  }
  // heroes
  if (hurt) {
    g.strokeStyle = ink; g.lineWidth = 1.9;
    for (const ex of [e1, e2]) { g.beginPath(); g.moveTo(ex - 2.2, ey - 2.2); g.lineTo(ex + 2.2, ey + 2.2); g.moveTo(ex + 2.2, ey - 2.2); g.lineTo(ex - 2.2, ey + 2.2); g.stroke(); }
  } else if (blink) {
    g.strokeStyle = ink; g.lineWidth = 1.8; g.beginPath(); g.moveTo(e1 - 2.4, ey + 0.5); g.quadraticCurveTo(e1, ey + 1.8, e1 + 2.4, ey + 0.5); g.moveTo(e2 - 2.4, ey + 0.5); g.quadraticCurveTo(e2, ey + 1.8, e2 + 2.4, ey + 0.5); g.stroke();
  } else if (st.pix) {
    // v2.57: in the pixel look, eyes are solid blocks with one bright pixel, so they survive at pixel size
    for (const ex of [e1, e2]) { g.fillStyle = flash ? '#fff' : '#120e18'; g.fillRect(ex - 1.4 + 0.6, ey - 2.4 + look_up, 3.2, 5.2); g.fillStyle = '#ffffff'; g.fillRect(ex + 0.8, ey - 2.4 + look_up, 1.4, 1.4); }
  } else {
    for (const ex of [e1, e2]) {
      g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(ex, ey, 2.9, 3.7, 0, 0, 7); g.fill();
      g.lineWidth = 1.4; g.strokeStyle = ink; g.stroke();
      g.fillStyle = flash ? '#fff' : '#1b1820'; g.beginPath(); g.ellipse(ex + 0.9, ey + look_up * 0.9, 1.75, 2.35, 0, 0, 7); g.fill();
      g.fillStyle = '#ffffff'; g.beginPath(); g.arc(ex + 1.5, ey - 0.9 + look_up * 0.8, 0.8, 0, 7); g.fill();
    }
  }
  // brows
  const run = anim === 'run' || anim === 'dash';
  g.strokeStyle = ink; g.lineWidth = 1.9;
  g.beginPath();
  if (hurt) { g.moveTo(e1 - 2.6, ey - 4.2); g.lineTo(e1 + 2.2, ey - 5.6); g.moveTo(e2 - 2.2, ey - 5.6); g.lineTo(e2 + 2.6, ey - 4.2); }
  else if (run || st.swing > 0) { g.moveTo(e1 - 2.6, ey - 6); g.lineTo(e1 + 2.4, ey - 4.6); g.moveTo(e2 - 2.4, ey - 4.6); g.lineTo(e2 + 2.8, ey - 6); }
  else { g.moveTo(e1 - 2.5, ey - 5); g.quadraticCurveTo(e1, ey - 6.6, e1 + 2.5, ey - 5.2); g.moveTo(e2 - 2.5, ey - 5.2); g.quadraticCurveTo(e2, ey - 6.6, e2 + 2.5, ey - 5); }
  g.stroke();
  // blush
  if (!flash) { g.fillStyle = 'rgba(240,110,120,0.35)'; g.beginPath(); g.ellipse(R * 0.4, R * 0.36, 2.8, 1.6, 0, 0, 7); g.ellipse(R * 0.92, R * 0.3, 1.6, 1.4, 0, 0, 7); g.fill(); }
  // mouth
  const mx = R * 0.45, my = R * 0.5;
  g.strokeStyle = ink; g.lineWidth = 1.8;
  if (hurt) { g.beginPath(); g.moveTo(mx - 3, my + 1); g.quadraticCurveTo(mx - 1.5, my - 1, mx, my + 1); g.quadraticCurveTo(mx + 1.5, my + 3, mx + 3, my + 1); g.stroke(); }
  else if (run || st.swing > 0 || anim === 'jump') {
    g.beginPath(); g.moveTo(mx - 3, my - 0.8); g.lineTo(mx + 3.4, my - 1.4); g.quadraticCurveTo(mx + 2.4, my + 4.2, mx - 0.4, my + 3.4); g.quadraticCurveTo(mx - 2.6, my + 2.8, mx - 3, my - 0.8); g.closePath();
    g.fillStyle = flash ? '#fff' : '#5a1a24'; g.fill(); g.stroke();
    if (!flash) { g.fillStyle = '#e86f7a'; g.beginPath(); g.ellipse(mx + 0.4, my + 2.4, 1.6, 0.9, 0, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillRect(mx - 2, my - 0.8, 4.6, 1.2); }
  } else { g.beginPath(); g.arc(mx, my - 1.4, 2.8, 0.35, Math.PI - 0.5); g.stroke(); }
  // extras on the face
  if (look.extra === 'glasses' || look.extra === 'sunglasses') {
    g.fillStyle = look.extra === 'sunglasses' ? (flash ? '#fff' : '#1b1820') : 'rgba(200,230,255,0.35)';
    g.strokeStyle = ink; g.lineWidth = 1.7;
    for (const ex of [e1, e2]) { rr(g, ex - 3.6, ey - 3.4, 7.2, 6.4, 2.4); g.fill(); g.stroke(); }
    g.beginPath(); g.moveTo(e1 + 3.6, ey - 1); g.lineTo(e2 - 3.6, ey - 1); g.moveTo(e1 - 3.6, ey - 1); g.lineTo(-R * 0.55, ey - 2.4); g.stroke();
    if (look.extra === 'sunglasses' && !flash) { g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 1; g.beginPath(); g.moveTo(e1 - 1.8, ey - 1.6); g.lineTo(e1, ey - 2.6); g.moveTo(e2 - 1.8, ey - 1.6); g.lineTo(e2, ey - 2.6); g.stroke(); }
  }
  if (look.extra === 'bandana') {
    g.beginPath(); g.moveTo(-R * 0.3, R * 0.18); g.lineTo(R * 1.02, R * 0.12); g.quadraticCurveTo(R * 0.8, R * 0.9, R * 0.35, R * 1.0); g.quadraticCurveTo(-R * 0.1, R * 0.7, -R * 0.3, R * 0.18); g.closePath();
    g.fillStyle = flash ? '#fff' : '#e2453c'; g.fill(); g.lineWidth = 1.9; g.strokeStyle = ink; g.stroke();
    if (!flash) { g.fillStyle = 'rgba(255,255,255,0.7)'; for (const [a, b] of [[0.2, 0.45], [0.55, 0.6], [0.7, 0.35]]) { g.beginPath(); g.arc(R * a, R * b, 0.9, 0, 7); g.fill(); } }
  }
}

function drawHairBack(g, hd, R, col, t, run, C, ink) {
  const flat = false;
  const sw = run ? Math.sin(t * 14) * 2.5 - 4 : Math.sin(t * 2) * 0.8;
  g.save(); g.translate(hd.x, hd.y);
  g.beginPath(); g.moveTo(-R * 0.5, -R * 0.6); g.quadraticCurveTo(-R * 1.35, -R * 0.1, -R * 1.1 + sw, R * 1.35);
  g.quadraticCurveTo(-R * 0.5 + sw * 0.5, R * 1.55, -R * 0.1, R * 1.1); g.lineTo(0, -R * 0.2); g.closePath();
  g.fillStyle = C(shade(col, -0.25)); g.fill(); g.lineWidth = 2.4; g.strokeStyle = ink; g.stroke();
  g.restore();
}

function drawHair(g, R, style, col, t, run, C, ink) {
  if (style === 'none') return;
  const hi = shade(col, 0.35);
  g.lineWidth = 2.4; g.strokeStyle = ink;
  const shine = (x0, y0, x1, y1) => { g.strokeStyle = C(hi); g.lineWidth = 1.8; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2, y0 - 1.5, x1, y1); g.stroke(); g.strokeStyle = ink; };
  g.fillStyle = C(col);
  if (style === 'long') {
    g.beginPath(); g.moveTo(-R * 1.0, R * 0.25); g.quadraticCurveTo(-R * 1.15, -R * 1.05, R * 0.1, -R * 1.06);
    g.quadraticCurveTo(R * 1.12, -R * 1.0, R * 1.02, -R * 0.15); g.quadraticCurveTo(R * 0.55, -R * 0.62, R * 0.05, -R * 0.5);
    g.quadraticCurveTo(-R * 0.2, -R * 0.2, -R * 0.42, R * 0.1); g.quadraticCurveTo(-R * 0.6, R * 0.5, -R * 0.6, R * 1.0); g.lineTo(-R * 1.05, R * 0.85); g.closePath();
    g.fill(); g.stroke(); shine(-R * 0.55, -R * 0.75, R * 0.4, -R * 0.85);
  } else if (style === 'pony') {
    const sw = run ? Math.sin(t * 14) * 3 : Math.sin(t * 2) * 1;
    g.beginPath(); g.moveTo(-R * 0.82, -R * 0.55); g.quadraticCurveTo(-R * 1.85, -R * 0.6 + sw, -R * 1.65, R * 0.55 + sw); g.quadraticCurveTo(-R * 1.25, -R * 0.05, -R * 0.75, -R * 0.12); g.closePath();
    g.fillStyle = C(shade(col, -0.12)); g.fill(); g.stroke();
    g.fillStyle = C(col);
    g.beginPath(); g.moveTo(-R * 0.98, R * 0.05); g.quadraticCurveTo(-R * 1.0, -R * 1.05, R * 0.1, -R * 1.05);
    g.quadraticCurveTo(R * 1.1, -R * 0.95, R * 1.0, -R * 0.25); g.quadraticCurveTo(R * 0.3, -R * 0.55, -R * 0.4, -R * 0.3); g.quadraticCurveTo(-R * 0.75, -R * 0.15, -R * 0.98, R * 0.05); g.closePath();
    g.fill(); g.stroke(); shine(-R * 0.5, -R * 0.78, R * 0.45, -R * 0.82);
    g.fillStyle = C('#c95a82'); g.beginPath(); g.ellipse(-R * 0.95, -R * 0.4, 1.6, 2.2, 0.4, 0, 7); g.fill(); g.lineWidth = 1.3; g.stroke();
  } else if (style === 'short') {
    g.beginPath(); g.moveTo(-R * 0.98, -R * 0.05); g.quadraticCurveTo(-R * 1.05, -R * 1.12, R * 0.1, -R * 1.1); g.quadraticCurveTo(R * 1.12, -R * 1.02, R * 1.0, -R * 0.3);
    const tips = 5;
    for (let k = 0; k <= tips; k++) { const x = R * 0.95 - k * (R * 1.85 / tips), y = -R * 0.38 + (k % 2 ? -R * 0.18 : 0); g.lineTo(x, y); }
    g.closePath(); g.fill(); g.stroke(); shine(-R * 0.5, -R * 0.82, R * 0.35, -R * 0.9);
  } else if (style === 'spiky') {
    g.beginPath(); g.moveTo(-R * 0.98, -R * 0.1);
    const pts = [[-1.15, -0.75], [-0.75, -0.85], [-0.6, -1.35], [-0.2, -1.0], [0.1, -1.45], [0.4, -1.0], [0.8, -1.25], [0.85, -0.75], [1.05, -0.45]];
    for (const [a, b] of pts) g.lineTo(R * a, R * b);
    g.quadraticCurveTo(R * 0.4, -R * 0.62, -R * 0.2, -R * 0.45); g.quadraticCurveTo(-R * 0.6, -R * 0.35, -R * 0.98, -R * 0.1); g.closePath();
    g.fill(); g.stroke();
  }
}

export function drawHat(g, hx, hy, hat, t, C = (c) => c, ink = INK) {
  if (!hat || hat === 'none') return;
  g.strokeStyle = ink; g.lineWidth = 2.2;
  const top = hy - 9;
  const shine = (x, y, w) => { g.save(); g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y - 1); g.stroke(); g.restore(); };
  switch (hat) {
    case 'cap': g.fillStyle = C('#3a7fb5'); g.beginPath(); g.arc(hx, top + 3, 10, Math.PI, 0); g.closePath(); g.fill(); g.stroke(); g.beginPath(); g.moveTo(hx + 7, top + 2.5); g.quadraticCurveTo(hx + 16, top + 2, hx + 18, top + 5); g.lineTo(hx + 7, top + 6); g.closePath(); g.fill(); g.stroke(); shine(hx - 5, top - 2, 7); g.fillStyle = C('#fafafa'); g.beginPath(); g.arc(hx, top - 7, 1.6, 0, 7); g.fill(); break;
    case 'beanie': g.fillStyle = C('#e86f9a'); g.beginPath(); g.arc(hx, top + 4, 10.5, Math.PI, 0); g.closePath(); g.fill(); g.stroke(); g.fillStyle = C('#c94f7a'); g.fillRect(hx - 10.5, top + 1, 21, 4); g.strokeRect(hx - 10.5, top + 1, 21, 4); g.fillStyle = C('#fafafa'); g.beginPath(); g.arc(hx, top - 7, 3.8, 0, 7); g.fill(); g.stroke(); break;
    case 'headband': g.fillStyle = C('#e2453c'); g.fillRect(hx - 10.5, top + 2, 21, 4); g.strokeRect(hx - 10.5, top + 2, 21, 4); g.beginPath(); g.moveTo(hx - 10, top + 4); g.quadraticCurveTo(hx - 15, top + 4, hx - 18, top + 10); g.moveTo(hx - 10, top + 4); g.lineTo(hx - 16, top + 12); g.stroke(); break;
    case 'bucket': g.fillStyle = C('#c9b46a'); g.beginPath(); g.moveTo(hx - 15, top + 5); g.quadraticCurveTo(hx - 9, top - 7, hx, top - 7); g.quadraticCurveTo(hx + 9, top - 7, hx + 15, top + 5); g.closePath(); g.fill(); g.stroke(); g.strokeStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.moveTo(hx - 9, top + 1); g.lineTo(hx + 9, top + 1); g.stroke(); break;
    case 'party': g.fillStyle = C('#9b3fb5'); g.beginPath(); g.moveTo(hx - 7, top + 2); g.lineTo(hx + 1, top - 18); g.lineTo(hx + 8, top + 2); g.closePath(); g.fill(); g.stroke(); g.fillStyle = C('#e8c227'); for (const [a, b] of [[-2, -4], [3, -9], [1, -1]]) { g.beginPath(); g.arc(hx + a, top + b, 1.4, 0, 7); g.fill(); } g.beginPath(); g.arc(hx + 1, top - 18, 3, 0, 7); g.fill(); g.stroke(); break;
    case 'chef': g.fillStyle = C('#fafafa'); g.fillRect(hx - 8, top - 6, 16, 9); g.strokeRect(hx - 8, top - 6, 16, 9); for (const k of [-6, 0, 6]) { g.beginPath(); g.arc(hx + k, top - 9, 6, 0, 7); g.fill(); g.stroke(); } break;
    case 'antenna': g.beginPath(); g.moveTo(hx, top); g.lineTo(hx + 2, top - 14); g.stroke(); g.fillStyle = Math.sin(t * 6) > 0 ? C('#ff3a2a') : C('#7a2020'); g.beginPath(); g.arc(hx + 2, top - 15, 3, 0, 7); g.fill(); g.stroke(); break;
    case 'propeller': g.fillStyle = C('#e8c227'); g.beginPath(); g.arc(hx, top + 3, 10, Math.PI, 0); g.closePath(); g.fill(); g.stroke(); g.beginPath(); g.moveTo(hx, top - 7); g.lineTo(hx, top - 11); g.stroke(); { const a = Math.cos(t * 25) * 11; g.fillStyle = C('#e2453c'); g.beginPath(); g.ellipse(hx, top - 12, Math.abs(a) + 1, 2, 0, 0, 7); g.fill(); g.stroke(); } break;
    case 'crown': g.fillStyle = C('#f2c230'); g.beginPath(); g.moveTo(hx - 9, top + 3); g.lineTo(hx - 10, top - 9); g.lineTo(hx - 4, top - 3); g.lineTo(hx, top - 11); g.lineTo(hx + 4, top - 3); g.lineTo(hx + 10, top - 9); g.lineTo(hx + 9, top + 3); g.closePath(); g.fill(); g.stroke(); g.fillStyle = C('#e2453c'); g.beginPath(); g.arc(hx, top - 1, 1.8, 0, 7); g.fill(); shine(hx - 7, top, 5); break;
    default: break;
  }
}

export function drawRacket(g, hx, hy, ang, swing, C, ink, shoulder, tool = 'racket', sc = 1, tint = null) {
  // v2.34: a tool id draws its own painted picture; a base name (old callers) draws the simple shape
  const own = itemSprite('tool', tool) && kitItem('tool', tool).id === tool;
  if (swing > 0 && shoulder) {
    // smear arc around the shoulder
    const k = 1 - swing;
    const a0 = -2.7 + Math.PI / 2, a1 = -2.7 + k * 4.0 + Math.PI / 2;
    g.save();
    g.globalAlpha *= Math.min(1, swing * 2.2);
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.beginPath(); g.arc(shoulder.x, shoulder.y, 44, -a0 + Math.PI, -a1 + Math.PI, true); g.arc(shoulder.x, shoulder.y, 22, -a1 + Math.PI, -a0 + Math.PI, false); g.closePath();
    // simpler: draw with angles in canvas space (y down)
    g.restore();
    g.save(); g.globalAlpha *= Math.min(1, swing * 2.2);
    const start = Math.PI / 2 - (-2.7), end = Math.PI / 2 - (-2.7 + k * 4.0);
    g.beginPath(); g.arc(shoulder.x, shoulder.y, 44 * sc, start, end, true); g.arc(shoulder.x, shoulder.y, 26 * sc, end, start, false); g.closePath();
    const sg = g.createRadialGradient(shoulder.x, shoulder.y, 24 * sc, shoulder.x, shoulder.y, 46 * sc);
    sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.7, 'rgba(255,255,255,0.85)'); sg.addColorStop(1, 'rgba(210,150,255,0.6)');
    g.fillStyle = sg; g.fill();
    g.restore();
  }
  g.save(); g.translate(hx, hy); g.rotate(ang + Math.PI / 2 + (swing > 0 ? 0 : 0.4)); g.scale(1.15 * sc, 1.15 * sc);
  if (own) { drawItem(g, 'tool', tool, 1, tint); g.restore(); return; }
  tool = toolBase(tool) || tool;
  if (tool === 'bat' || tool === 'stick' || tool === 'pan' || tool === 'wrench' || tool === 'golf' || tool === 'baton' || tool === 'sledge') { drawTool(g, tool, C, ink); g.restore(); return; }
  g.strokeStyle = ink; g.lineWidth = 4; g.beginPath(); g.moveTo(0, 2); g.lineTo(0, -12); g.stroke();
  g.strokeStyle = C('#9b3fb5'); g.lineWidth = 2.2; g.beginPath(); g.moveTo(0, 1); g.lineTo(0, -11); g.stroke();
  g.fillStyle = C('#8a8a8a') === '#8a8a8a' ? 'rgba(255,255,255,0.55)' : 'rgba(150,200,225,0.16)'; g.beginPath(); g.ellipse(0, -21, 7.5, 10.5, 0, 0, 7); g.fill();
  g.strokeStyle = 'rgba(27,24,32,0.45)'; g.lineWidth = 0.8;
  g.save(); g.beginPath(); g.ellipse(0, -21, 7.5, 10.5, 0, 0, 7); g.clip();
  // v2.29: all the strings in one path and one stroke (was 12 strokes per racket per frame)
  g.beginPath(); for (let k = -6; k <= 6; k += 2.4) { g.moveTo(k, -32); g.lineTo(k, -10); g.moveTo(-8, -21 + k * 1.4); g.lineTo(8, -21 + k * 1.4); } g.stroke();
  g.restore();
  g.beginPath(); g.ellipse(0, -21, 7.5, 10.5, 0, 0, 7); g.strokeStyle = ink; g.lineWidth = 3.2; g.stroke();
  g.strokeStyle = C('#e8c227'); g.lineWidth = 1.4; g.beginPath(); g.ellipse(0, -21, 7.5, 10.5, 0, 0, 7); g.stroke();
  g.restore();
}

// the other Kit Locker tools, drawn in the racket's place (handle at 0,0, pointing up)
function drawTool(g, tool, C, ink) {
  g.lineJoin = 'round';
  if (tool === 'bat') {
    g.strokeStyle = ink; g.lineWidth = 4.2; g.beginPath(); g.moveTo(0, 3); g.lineTo(0, -10); g.stroke();
    g.strokeStyle = C('#2a2430'); g.lineWidth = 2.4; g.beginPath(); g.moveTo(0, 2); g.lineTo(0, -9); g.stroke();
    g.beginPath(); g.moveTo(-3, -9); g.lineTo(-5, -34); g.quadraticCurveTo(0, -37, 5, -34); g.lineTo(3, -9); g.closePath();
    g.fillStyle = C('#e2c48a'); g.fill(); g.lineWidth = 2.6; g.strokeStyle = ink; g.stroke();
    g.strokeStyle = 'rgba(120,80,30,0.45)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-1, -12); g.lineTo(-2, -32); g.stroke();
  } else if (tool === 'stick') {
    g.strokeStyle = ink; g.lineWidth = 4; g.beginPath(); g.moveTo(0, 4); g.lineTo(0, -38); g.stroke();
    g.strokeStyle = C('#c98a4a'); g.lineWidth = 2.2; g.beginPath(); g.moveTo(0, 3); g.lineTo(0, -37); g.stroke();
    g.strokeStyle = C('#2a2430'); g.lineWidth = 2.4; g.beginPath(); g.moveTo(0, 3); g.lineTo(0, -6); g.stroke();
    g.beginPath(); g.moveTo(-1.5, -38); g.quadraticCurveTo(-3, -44, 4, -45); g.lineTo(11, -44); g.lineTo(10, -40); g.lineTo(3, -40); g.closePath();
    g.fillStyle = C('#3a7fb5'); g.fill(); g.lineWidth = 2.4; g.strokeStyle = ink; g.stroke();
  } else if (tool === 'wrench') {
    g.strokeStyle = ink; g.lineWidth = 5; g.beginPath(); g.moveTo(0, 3); g.lineTo(0, -30); g.stroke();
    g.strokeStyle = C('#8a929c'); g.lineWidth = 3; g.beginPath(); g.moveTo(0, 2); g.lineTo(0, -29); g.stroke();
    g.strokeStyle = C('#b03a2c'); g.lineWidth = 3; g.beginPath(); g.moveTo(0, 3); g.lineTo(0, -6); g.stroke();
    g.beginPath(); g.moveTo(-6, -28); g.lineTo(-6, -38); g.lineTo(-2, -38); g.lineTo(-2, -33); g.lineTo(3, -33); g.lineTo(3, -38); g.lineTo(7, -38); g.lineTo(7, -28); g.closePath();
    g.fillStyle = C('#9aa2ac'); g.fill(); g.lineWidth = 2.2; g.strokeStyle = ink; g.stroke();
  } else if (tool === 'golf') {
    g.strokeStyle = ink; g.lineWidth = 3.4; g.beginPath(); g.moveTo(0, 3); g.lineTo(0, -40); g.stroke();
    g.strokeStyle = C('#c9ced4'); g.lineWidth = 1.6; g.beginPath(); g.moveTo(0, 2); g.lineTo(0, -39); g.stroke();
    g.strokeStyle = C('#1e1e24'); g.lineWidth = 3; g.beginPath(); g.moveTo(0, 3); g.lineTo(0, -8); g.stroke();
    g.beginPath(); g.moveTo(-1, -40); g.lineTo(9, -43); g.lineTo(10, -38); g.lineTo(0, -36); g.closePath();
    g.fillStyle = C('#b9bec6'); g.fill(); g.lineWidth = 2; g.strokeStyle = ink; g.stroke();
  } else if (tool === 'baton') {
    g.strokeStyle = ink; g.lineWidth = 5.4; g.beginPath(); g.moveTo(0, 3); g.lineTo(0, -30); g.stroke();
    g.strokeStyle = C('#2a2c34'); g.lineWidth = 3.6; g.beginPath(); g.moveTo(0, 2); g.lineTo(0, -29); g.stroke();
    g.strokeStyle = C('#e2453c'); g.lineWidth = 1.4; g.beginPath(); g.moveTo(-1.6, -12); g.lineTo(-1.6, -24); g.stroke();
    g.fillStyle = C('#7fe3ff'); g.beginPath(); g.arc(0, -32, 3.2, 0, 7); g.fill();
    g.strokeStyle = 'rgba(127,227,255,0.7)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-4, -34); g.lineTo(-1, -37); g.lineTo(-3, -40); g.moveTo(4, -34); g.lineTo(2, -38); g.lineTo(5, -41); g.stroke();
  } else if (tool === 'sledge') {
    g.strokeStyle = ink; g.lineWidth = 4.4; g.beginPath(); g.moveTo(0, 4); g.lineTo(0, -34); g.stroke();
    g.strokeStyle = C('#a07a4a'); g.lineWidth = 2.6; g.beginPath(); g.moveTo(0, 3); g.lineTo(0, -33); g.stroke();
    g.fillStyle = C('#4a4e58'); g.beginPath(); g.rect(-9, -44, 18, 11); g.fill(); g.lineWidth = 2.6; g.strokeStyle = ink; g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(-8, -43, 16, 3);
  } else {
    g.strokeStyle = ink; g.lineWidth = 4.4; g.beginPath(); g.moveTo(0, 3); g.lineTo(0, -12); g.stroke();
    g.strokeStyle = C('#3a3236'); g.lineWidth = 2.6; g.beginPath(); g.moveTo(0, 2); g.lineTo(0, -11); g.stroke();
    g.beginPath(); g.arc(0, -21, 10, 0, 7); g.fillStyle = C('#3c3f46'); g.fill(); g.lineWidth = 3; g.strokeStyle = ink; g.stroke();
    g.beginPath(); g.arc(0, -21, 7, 0, 7); g.fillStyle = C('#565a63'); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.ellipse(-3, -24, 2.2, 3.4, -0.5, 0, 7); g.fill();
  }
}

// ---- Korp soldier pieces
function drawSoldierHead(g, R, boss, chase, anim, t, C, ink, flat, nk) {
  if (boss) {
    // officer's red beret with the Korp mark
    g.beginPath(); g.moveTo(-R * 1.02, -R * 0.38); g.quadraticCurveTo(-R * 1.2, -R * 1.25, R * 0.25, -R * 1.18); g.quadraticCurveTo(R * 1.25, -R * 1.05, R * 0.95, -R * 0.5); g.quadraticCurveTo(0, -R * 0.68, -R * 1.02, -R * 0.38); g.closePath();
    g.fillStyle = C('#b42a24'); g.fill(); g.lineWidth = 2.4; g.strokeStyle = ink; g.stroke();
    if (!flat) corpMark(g, R * 0.42, -R * 0.78, R * 0.18, C('#f2c230'));
    return;
  }
  // combat helmet: dome, brim, chin strap and a goggle band
  g.beginPath(); g.moveTo(-R * 1.12, -R * 0.12); g.quadraticCurveTo(-R * 1.2, -R * 1.28, R * 0.1, -R * 1.22); g.quadraticCurveTo(R * 1.2, -R * 1.15, R * 1.12, -R * 0.3);
  g.lineTo(R * 1.28, -R * 0.24); g.lineTo(R * 1.2, -R * 0.08); g.quadraticCurveTo(R * 0.2, -R * 0.36, -R * 1.12, -R * 0.12); g.closePath();
  const hg = g.createLinearGradient(0, -R * 1.25, 0, 0);
  hg.addColorStop(0, C('#6c7260')); hg.addColorStop(1, C('#3c4135'));
  g.fillStyle = flat ? C('#4d5345') : hg; g.fill(); g.lineWidth = 2.5; g.strokeStyle = ink; g.stroke();
  if (!flat) {
    g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 1.6; g.beginPath(); g.arc(0, -R * 0.3, R * 0.82, -2.4, -1.2); g.stroke();
    // goggles pushed up on the helmet, lens catches the light
    g.fillStyle = C('#1c1c1c'); rr(g, -R * 0.35, -R * 0.98, R * 1.05, R * 0.34, 2); g.fill();
    g.fillStyle = chase ? 'rgba(255,120,60,0.9)' : nk ? 'rgba(242,163,58,0.55)' : 'rgba(242,163,58,0.85)';
    rr(g, -R * 0.25, -R * 0.93, R * 0.36, R * 0.22, 1.5); g.fill(); rr(g, R * 0.2, -R * 0.93, R * 0.36, R * 0.22, 1.5); g.fill();
    // red stripe on the side
    g.fillStyle = C('#c9302a'); g.fillRect(-R * 1.0, -R * 0.42, R * 0.5, R * 0.14);
  }
  // chin strap
  g.strokeStyle = C('#222'); g.lineWidth = 1.5; g.beginPath(); g.moveTo(-R * 0.55, -R * 0.15); g.quadraticCurveTo(-R * 0.2, R * 0.9, R * 0.65, R * 0.85); g.stroke();
}

function drawSoldierFace(g, R, anim, chase, laugh, t, ink, flash, mouthOnly) {
  const e1 = R * 0.15, e2 = R * 0.62, ey = -R * 0.02;
  g.lineCap = 'round';
  if (!mouthOnly) {
    if (anim === 'down' || anim === 'stun') {
      g.strokeStyle = ink; g.lineWidth = 1.7;
      for (const ex of [e1, e2]) { g.beginPath(); g.moveTo(ex - 2, ey - 2); g.lineTo(ex + 2, ey + 2); g.moveTo(ex + 2, ey - 2); g.lineTo(ex - 2, ey + 2); g.stroke(); }
    } else {
      for (const ex of [e1, e2]) { g.fillStyle = flash ? '#fff' : '#f4f1ea'; g.beginPath(); g.ellipse(ex, ey, 2.3, 2, 0, 0, 7); g.fill(); g.fillStyle = flash ? '#fff' : '#1b1820'; g.beginPath(); g.arc(ex + 0.8, ey + 0.2, 1.3, 0, 7); g.fill(); }
    }
  }
  // heavy, angry brows
  g.strokeStyle = ink; g.lineWidth = 2.3;
  g.beginPath(); g.moveTo(e1 - 3, ey - 4.2); g.lineTo(e1 + 2.6, ey - 2.6); g.moveTo(e2 + 3, ey - 4.4); g.lineTo(e2 - 2.4, ey - 2.6); g.stroke();
  // stubble
  if (!flash) { g.fillStyle = 'rgba(30,24,20,0.22)'; g.beginPath(); g.ellipse(R * 0.42, R * 0.58, R * 0.55, R * 0.32, 0, 0, 7); g.fill(); }
  // mouth: a hard line, or a shout when chasing
  const mx = R * 0.45, my = R * 0.5;
  g.strokeStyle = ink; g.lineWidth = 1.8;
  if (chase || laugh) {
    const open = laugh ? 2.6 + Math.abs(Math.sin(t * 20)) * 1.4 : 2.2;
    g.beginPath(); g.moveTo(mx - 3.2, my - 0.6); g.lineTo(mx + 3.4, my - 1); g.lineTo(mx + 2.4, my + open); g.lineTo(mx - 2.4, my + open); g.closePath();
    g.fillStyle = flash ? '#fff' : '#2a0d10'; g.fill(); g.stroke();
    if (!flash) { g.fillStyle = '#e8e2d6'; g.fillRect(mx - 2.6, my - 0.6, 5.6, 1.1); }
  } else { g.beginPath(); g.moveTo(mx - 3, my + 0.6); g.lineTo(mx + 3.2, my); g.stroke(); }
}

// v2.34: armour worn over the shirt, drawn to match its picture in the inventory (ARMOR_LOOK in itemart.js)
function wornArmor(g, id, SW, TL, HW, torso, C, ink, flat, flash) {
  const L = ARMOR_LOOK[id]; if (!L || L.helmet) return;
  const col = L.col;
  g.save(); torso(); g.clip();
  const x0 = -SW - 1, x1 = SW + 1, y0 = -TL - 3, y1 = 4;
  if (flat) { g.fillStyle = C(col); g.fillRect(x0, y0, x1 - x0, y1 - y0); }
  else { const gr = g.createLinearGradient(x0, 0, x1, 0); gr.addColorStop(0, C(shade(col, -0.25))); gr.addColorStop(0.6, C(col)); gr.addColorStop(1, C(shade(col, 0.2))); g.fillStyle = gr; g.fillRect(x0, y0, x1 - x0, y1 - y0); }
  if (!flat) {
    if (L.quilt) { g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 0.8; for (let k = 1; k <= L.quilt; k++) { const y = -TL + (k * TL) / (L.quilt + 1); g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); } g.strokeStyle = 'rgba(255,255,255,0.18)'; for (let k = 1; k <= L.quilt; k++) { const y = -TL + (k * TL) / (L.quilt + 1) - 1.8; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); } }
    if (L.weave || L.mesh) { g.strokeStyle = L.weave ? 'rgba(255,214,120,0.16)' : 'rgba(255,255,255,0.1)'; g.lineWidth = 0.4; g.beginPath(); for (let k = -30; k < 30; k += 1.6) { g.moveTo(k, y0); g.lineTo(k + 18, y1); } g.stroke(); }
    if (L.camo) { g.fillStyle = C(L.camo); for (const [x, y, rx] of [[-3, -TL * 0.7, 3], [3, -TL * 0.35, 2.4], [-5, -4, 2.6]]) { g.beginPath(); g.ellipse(x, y, rx, rx * 0.6, 0.4, 0, 7); g.fill(); } }
    if (L.ghost) { const cols = ['#7a8a6a', '#4a5a44', '#8a9a7a']; g.lineWidth = 0.9; for (let k = 0; k < 12; k++) { g.strokeStyle = C(cols[k % 3]); const x = -SW + (k * 2 * SW) / 12, y = -TL + (k % 4) * 3; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 1, y + 3, x - 0.6, y + 6); g.stroke(); } }
    if (L.cloak || L.sheen) { const gr2 = g.createLinearGradient(-SW, -TL, SW, 0); gr2.addColorStop(0, 'rgba(0,0,0,0)'); gr2.addColorStop(0.5, 'rgba(140,120,220,0.25)'); gr2.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr2; g.fillRect(x0, y0, x1 - x0, y1 - y0); }
    if (L.plates) { g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 0.9; g.beginPath(); g.moveTo(x0, -TL * 0.5); g.lineTo(x1, -TL * 0.5); g.moveTo(0.5, -TL); g.lineTo(0.5, 2); g.stroke(); g.fillStyle = 'rgba(255,255,255,0.14)'; g.fillRect(x0, -TL + 1, x1 - x0, 1.4); }
    if (L.rivets) for (const [x, y] of [[-SW + 3, -TL + 3], [SW - 4, -TL + 3], [-SW + 3, -3], [SW - 4, -3]]) { g.fillStyle = C('#c9ced6'); g.beginPath(); g.arc(x, y, 0.8, 0, 7); g.fill(); }
    if (L.harness) { g.strokeStyle = C(L.harness); g.lineWidth = 1.6; g.beginPath(); g.moveTo(-SW + 2, -TL); g.lineTo(SW - 2, 0); g.moveTo(SW - 2, -TL); g.lineTo(-SW + 2, 0); g.stroke(); }
    if (L.pouches || L.pockets) { g.fillStyle = C(shade(col, L.pouches ? -0.25 : 0.1)); rr(g, -SW + 3, -6, 4, 4, 0.8); g.fill(); rr(g, SW - 7, -6, 4, 4, 0.8); g.fill(); }
    if (L.pocket) { g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 0.8; rr(g, -4, -6, 8, 4.4, 1.6); g.stroke(); }
    if (L.panels) { g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 0.7; rr(g, -SW + 3, -TL + 3, SW * 2 - 6, TL - 6, 2); g.stroke(); }
    if (L.pads) { g.fillStyle = C('#2a2a30'); rr(g, -SW + 3, -TL + 2.5, SW * 2 - 6, TL * 0.55, 2); g.fill(); }
    if (L.coat || L.buttons) { g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(1.5, -TL); g.lineTo(1.5, 3); g.stroke(); if (L.buttons && !flash) for (const y of [-TL * 0.75, -TL * 0.45, -TL * 0.15]) { g.fillStyle = C('#c8b030'); g.beginPath(); g.arc(3.2, y, 0.9, 0, 7); g.fill(); } }
    if (L.mark && !flash) { g.fillStyle = C('#c8b030'); g.beginPath(); g.moveTo(2.5, -TL * 0.75); g.lineTo(4.6, -TL * 0.55); g.lineTo(2.5, -TL * 0.38); g.lineTo(0.4, -TL * 0.55); g.closePath(); g.fill(); }
  }
  if (L.stripe) { g.strokeStyle = C(L.stripe); g.lineWidth = 2; g.beginPath(); g.moveTo(-SW, -TL + 2); g.lineTo(SW, -3); g.stroke(); if (L.zip) { g.strokeStyle = C(shade(L.stripe, -0.2)); g.lineWidth = 0.8; g.beginPath(); g.moveTo(1.5, -TL); g.lineTo(1.5, 2); g.stroke(); } }
  if (L.band && !flash) { g.fillStyle = C(L.band); g.fillRect(-SW + 2, -TL * 0.3, SW * 2 - 4, 1.8); }
  if (L.frame && !flash) { g.strokeStyle = 'rgba(255,77,109,0.9)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-SW + 2, -TL + 1); g.lineTo(-SW + 4, 1); g.moveTo(SW - 2, -TL + 1); g.lineTo(SW - 4, 1); g.moveTo(-SW + 3, -TL * 0.5); g.lineTo(SW - 3, -TL * 0.5); g.stroke(); }
  g.restore();
  // things that stick out past the body: shoulder plates, a hood at the collar, a long coat tail
  if (L.pauldrons) for (const sx of [-SW + 0.5, SW - 0.5]) { g.beginPath(); g.ellipse(sx, -TL + 1.5, 4.6, 3.4, 0, 0, 7); g.fillStyle = C(shade(col, 0.1)); g.fill(); g.lineWidth = 2; g.strokeStyle = ink; g.stroke(); if (!flat) { g.fillStyle = 'rgba(255,255,255,0.25)'; g.beginPath(); g.ellipse(sx - 1, -TL + 0.4, 2, 1, 0, 0, 7); g.fill(); } }
  if (L.hood) { g.beginPath(); g.moveTo(-SW + 1, -TL); g.quadraticCurveTo(-SW - 2.5, -TL - 4, -SW + 4, -TL - 3.4); g.lineTo(-1, -TL - 1); g.closePath(); g.fillStyle = C(shade(col, -0.15)); g.fill(); g.lineWidth = 1.6; g.strokeStyle = ink; g.stroke(); }
  if (L.poncho || L.cloak || L.ghost) { g.beginPath(); g.moveTo(-SW - 0.5, -TL * 0.4); g.lineTo(-SW - 2.5, 4); g.lineTo(SW + 2.5, 4); g.lineTo(SW + 0.5, -TL * 0.4); g.closePath(); g.fillStyle = C(shade(col, -0.1)); g.fill(); g.lineWidth = 1.6; g.strokeStyle = ink; g.stroke(); }
  if (L.coat) { g.beginPath(); g.moveTo(-HW - 0.5, 2); g.lineTo(-HW - 2.5, 13); g.lineTo(HW + 2, 13); g.lineTo(HW + 0.5, 2); g.closePath(); g.fillStyle = C(shade(col, -0.12)); g.fill(); g.lineWidth = 1.8; g.strokeStyle = ink; g.stroke(); if (!flat) { g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 0.7; g.beginPath(); g.moveTo(1, 2); g.lineTo(1, 13); g.stroke(); } }
  g.lineWidth = 1.8; g.strokeStyle = ink; torso(); g.stroke();
}

function drawRifle(g, hF, hB, aim, C, ink, flat, t, tint = null) {
  // carbine held in both hands, pointing where the front hand points
  const ang = Math.atan2(hF.y - hB.y, hF.x - hB.x) || 0;
  g.save(); g.translate(hF.x, hF.y); g.rotate(aim ? 0 : Math.max(-0.2, Math.min(0.9, ang * 0.5 + 0.35)));
  // v2.34: the Korp carbine's painted picture (metal, polymer, rails, sling), with its sight dot lit live
  if (drawItem(g, 'npc', 'rifle', 1, tint)) { if (!flat) { g.fillStyle = 'rgba(242,163,58,0.55)'; g.fillRect(3.4, -6, 1.4, 1.6); } g.restore(); return; } // v2.39: no glowing red sight dot (fimi)
  g.lineWidth = 2; g.strokeStyle = ink;
  // stock
  g.fillStyle = C('#2a2b2c'); g.beginPath(); g.moveTo(-14, -2); g.lineTo(-6, -3); g.lineTo(-6, 2.5); g.lineTo(-15, 4); g.closePath(); g.fill(); g.stroke();
  // receiver + barrel
  rr(g, -7, -4, 18, 6.5, 1.5); g.fillStyle = C('#34363a'); g.fill(); g.stroke();
  g.fillStyle = C('#202224'); g.fillRect(11, -2.6, 11, 3); g.strokeRect(11, -2.6, 11, 3);
  // magazine + grip
  g.fillStyle = C('#2a2b2c'); g.beginPath(); g.moveTo(1, 2.5); g.lineTo(5.5, 2.5); g.lineTo(6.5, 9); g.lineTo(2.5, 9.5); g.closePath(); g.fill(); g.stroke();
  // sight with an amber dot
  g.fillStyle = C('#1d1e20'); g.fillRect(-1, -6.5, 6, 2.6);
  if (!flat) { g.fillStyle = 'rgba(242,163,58,0.55)'; g.fillRect(3.4, -6, 1.4, 1.6); g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(-6, -3.5, 16, 1.2); }
  g.restore();
}
