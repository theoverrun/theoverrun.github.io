// Cutscenes: short painted scenes with captions, drawn live on a canvas (no video files to load).
// Used for the loading screen run, the opening story, and an intro for every chapter.
import { drawFigure, corpMark } from './figure.js';
import { drawBackdrop, makeCanvas, drawDroneShape, roundRect } from './art.js';
import { charDef } from './save.js';
import { PRISONERS } from './dealers.js';
import { sfx } from './audio.js';

const W = 960, H = 540;
const bgCache = {};
function bg(theme, w = 1280) {
  const key = theme + w;
  if (!bgCache[key]) { const c = makeCanvas(w, H); drawBackdrop(c.getContext('2d'), theme, { x: 600, y: 0 }, w, H, 'high'); bgCache[key] = c; }
  return bgCache[key];
}
const HEROES = [
  { char: 'sarah', shirt: '#5b9bd5' },
  { char: 'chloe', shirt: '#9b3fb5' },
  { char: 'stan', shirt: '#9a6a3a' },
];
const hero = (g, i, x, feet, st) => drawFigure(g, x, feet, HEROES[i], { night: 0.5, noShadow: false, ...st }, charDef(HEROES[i].char));
const enforcer = (g, x, feet, st) => drawFigure(g, x, feet, {}, { red: true, soldier: true, boss: true, seed: 3, noRacket: true, night: 0.72, ...st });
const soldier = (g, x, feet, st) => drawFigure(g, x, feet, {}, { red: true, soldier: true, rifle: true, noRacket: true, night: 0.42, ...st });

// ---------- shared scenery ----------
function sky(g, theme, scroll, k = 1) {
  const B = bg(theme), off = ((scroll % B.width) + B.width) % B.width;
  g.drawImage(B, -off, 0); g.drawImage(B, B.width - off, 0);
  if (k < 1) { g.fillStyle = `rgba(4,2,8,${1 - k})`; g.fillRect(0, 0, W, H); }
}
function ground(g, y, scroll, col = '#07050b') {
  g.fillStyle = col; g.fillRect(0, y, W, H - y);
  g.fillStyle = 'rgba(255,220,150,0.35)';
  for (let x = -((scroll * 1.0) % 90); x < W; x += 90) g.fillRect(x, y + 22, 44, 3);
  g.fillStyle = 'rgba(150,170,200,0.08)'; g.fillRect(0, y, W, 2);
}
function rubble(g, y, scroll) {
  g.fillStyle = '#0b0810';
  for (let i = 0; i < 9; i++) {
    const x = ((i * 173 - scroll * 0.6) % 1200 + 1200) % 1200 - 120;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + 18, y - 22 - (i % 3) * 9); g.lineTo(x + 50, y - 14); g.lineTo(x + 70, y); g.fill();
  }
}
function rain(g, t, n = 90, a = 0.18) {
  g.strokeStyle = `rgba(170,190,220,${a})`; g.lineWidth = 1;
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const x = ((i * 97.3 + t * 140) % (W + 100)) - 50, y = ((i * 61.7 + t * 900) % (H + 40)) - 20;
    g.moveTo(x, y); g.lineTo(x - 5, y + 16);
  }
  g.stroke();
}
function embers(g, t, n = 30) {
  for (let i = 0; i < n; i++) {
    const x = (i * 131 + t * 18 * (1 + (i % 3))) % W, y = H - ((i * 89 + t * 40 * (1 + (i % 4) * 0.3)) % H);
    g.fillStyle = `rgba(255,${120 + (i % 5) * 20},60,${0.25 + 0.25 * Math.sin(t * 3 + i)})`; g.fillRect(x, y, 2, 2);
  }
}
function vignette(g, a = 0.75) {
  const v = g.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.72);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, `rgba(0,0,0,${a})`);
  g.fillStyle = v; g.fillRect(0, 0, W, H);
}
function cone(g, x, y, ang, len, spread, col, a) {
  g.save(); g.globalCompositeOperation = 'lighter';
  const gr = g.createLinearGradient(x, y, x + Math.cos(ang) * len, y + Math.sin(ang) * len);
  gr.addColorStop(0, `rgba(${col},${a})`); gr.addColorStop(1, `rgba(${col},0)`);
  g.fillStyle = gr; g.beginPath(); g.moveTo(x, y);
  g.lineTo(x + Math.cos(ang - spread) * len, y + Math.sin(ang - spread) * len);
  g.lineTo(x + Math.cos(ang + spread) * len, y + Math.sin(ang + spread) * len); g.fill(); g.restore();
}
function glow(g, x, y, r, col, a) {
  g.save(); g.globalCompositeOperation = 'lighter';
  const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(${col},${a})`); gr.addColorStop(1, `rgba(${col},0)`);
  g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); g.restore();
}
function car(g, x, y, s = 1, smoke = 0, t = 0) {
  g.save(); g.translate(x, y); g.scale(s, s);
  g.fillStyle = '#0c0a12'; g.beginPath(); g.moveTo(-90, 0); g.lineTo(-84, -30); g.lineTo(-50, -34); g.lineTo(-30, -60); g.lineTo(40, -60); g.lineTo(64, -34); g.lineTo(92, -28); g.lineTo(96, 0); g.fill();
  g.fillStyle = 'rgba(120,140,170,0.18)'; g.beginPath(); g.moveTo(-24, -54); g.lineTo(34, -54); g.lineTo(52, -36); g.lineTo(-40, -36); g.fill();
  g.fillStyle = '#050407'; for (const wx of [-56, 58]) { g.beginPath(); g.arc(wx, 0, 15, 0, 7); g.fill(); }
  if (smoke) for (let i = 0; i < 6; i++) { const k = ((t * 0.5 + i / 6) % 1); g.fillStyle = `rgba(150,150,160,${0.22 * (1 - k)})`; g.beginPath(); g.arc(80 + k * 30, -30 - k * 110, 10 + k * 26, 0, 7); g.fill(); }
  g.restore();
}
function houses(g, y, lit = 1) {
  [[90, 150, 120], [380, 190, 150], [700, 160, 130]].forEach(([x, w, h], i) => {
    g.fillStyle = '#08060c'; g.fillRect(x, y - h, w, h);
    g.beginPath(); g.moveTo(x - 12, y - h); g.lineTo(x + w / 2, y - h - 58); g.lineTo(x + w + 12, y - h); g.fill();
    for (const [wx, wy] of [[0.2, 0.3], [0.65, 0.3], [0.2, 0.62]]) {
      const on = lit && (i + wx * 10) % 3 > 0.8;
      g.fillStyle = on ? 'rgba(255,190,110,0.9)' : 'rgba(90,90,130,0.35)'; g.fillRect(x + w * wx, y - h + h * wy, 22, 18);
      if (on) glow(g, x + w * wx + 11, y - h + h * wy + 9, 40, '255,170,90', 0.25);
    }
  });
}
function tower(g, x, y, t) {
  g.fillStyle = '#060409'; g.beginPath(); g.moveTo(x - 60, y); g.lineTo(x - 42, y - 380); g.lineTo(x, y - 450); g.lineTo(x + 42, y - 380); g.lineTo(x + 60, y); g.fill();
  for (let yy = y - 360; yy < y - 20; yy += 22) { g.fillStyle = 'rgba(255,70,50,0.55)'; g.fillRect(x - 24, yy, 6, 8); g.fillRect(x + 16, yy + 8, 6, 8); }
  glow(g, x, y - 380, 60, '255,50,30', 0.6 + 0.2 * Math.sin(t * 3));
  corpMark(g, x, y - 300, 16, '#ff4a3a');
}
function fence(g, y) {
  g.strokeStyle = '#08060c'; g.lineWidth = 3;
  for (let x = 0; x < W; x += 22) { g.beginPath(); g.moveTo(x, y - 120); g.lineTo(x, y); g.stroke(); }
  g.lineWidth = 4; for (const yy of [y - 120, y - 70]) { g.beginPath(); g.moveTo(0, yy); g.lineTo(W, yy); g.stroke(); }
  g.lineWidth = 1.5; for (let x = 0; x < W; x += 14) { g.beginPath(); g.arc(x, y - 124, 6, Math.PI, 0); g.stroke(); }
}
function drones(g, t, n, alert, yBase = 120, sc = 1.3) {
  for (let i = 0; i < n; i++) {
    const x = ((i * 157 + t * (18 + (i % 4) * 9)) % (W + 160)) - 80, y = yBase + (i % 3) * 46 + Math.sin(t * 2 + i) * 8;
    if (i % 2 === 0) cone(g, x, y + 8, Math.PI / 2 + Math.sin(t * 0.8 + i) * 0.25, 360, 0.2, alert ? '255,60,40' : '255,200,140', 0.16);
    drawDroneShape(g, x, y, t + i, alert, sc);
  }
}

// ---------- the run (loading screen and the last opening shot) ----------
export function drawRun(g, t, opts = {}) {
  const scroll = t * 260;
  sky(g, opts.theme || 'highway', scroll * 0.25);
  rubble(g, 430, scroll);
  ground(g, 430, scroll);
  // searchlight from behind
  cone(g, 120 + Math.sin(t * 0.9) * 40, -20, Math.PI / 2 - 0.35 + Math.sin(t * 0.7) * 0.15, 700, 0.12, '255,220,180', 0.14);
  embers(g, t, 24);
  const feet = 430;
  // heroes run left to right across the middle, a little apart
  const xs = [560, 640, 720];
  xs.forEach((x, i) => hero(g, i, x + Math.sin(t * 1.3 + i) * 14, feet, { anim: 'run', t: t * 1.05 + i * 0.31, f: 1, scale: 2, vx: 260 }));
  // the Enforcer chasing from the left, gaining then falling back
  const ex = 230 + Math.sin(t * 0.6) * 70;
  enforcer(g, ex, feet, { anim: 'run', t: t * 0.95, f: 1, scale: 2.55, chase: true, vx: 260 });
  glow(g, ex + 14, feet - 120, 70, '255,40,30', 0.18);
  rain(g, t, 70, 0.14);
  vignette(g, 0.8);
}

// ---------- v2.9 title: the three of them on a rooftop at night, looking at Enlinement Tower ----------
function skylineBand(g, y, scroll, col, seed, hMin, hMax, lit) {
  g.fillStyle = col;
  const step = 46;
  for (let i = -2; i < 26; i++) {
    const n = Math.sin((i + seed) * 12.9898) * 43758.5453, r = n - Math.floor(n);
    const x = i * step - (scroll % step), h = hMin + r * (hMax - hMin), w = step - 4 - (r * 10 | 0);
    g.fillRect(x, y - h, w, h);
    if (r > 0.62) { g.fillRect(x + w * 0.4, y - h - 14, 3, 14); }
    if (lit) for (let k = 0; k < 4; k++) { const rr = (r * 7 + k * 0.37) % 1; if (rr > 0.72) { g.fillStyle = 'rgba(255,190,110,0.55)'; g.fillRect(x + 6 + (k % 2) * 14, y - h + 14 + k * 18, 5, 6); g.fillStyle = col; } }
  }
}
export function drawTitleScene(g, t) {
  // sky: cold night with a red glow behind the tower
  const sg = g.createLinearGradient(0, 0, 0, H); sg.addColorStop(0, '#05060c'); sg.addColorStop(0.55, '#10131d'); sg.addColorStop(1, '#1a0c10');
  g.fillStyle = sg; g.fillRect(0, 0, W, H);
  glow(g, 790, 190, 360, '170,30,30', 0.32 + 0.04 * Math.sin(t * 0.7));
  // v2.50: slow aurora washes and twinkling stars give the night sky some depth behind the logo
  glow(g, 310 + Math.sin(t * 0.13) * 130, 150, 430, '64,110,205', 0.07 + 0.03 * Math.sin(t * 0.21));
  glow(g, 650 + Math.cos(t * 0.11) * 110, 110, 360, '200,54,74', 0.06 + 0.03 * Math.sin(t * 0.17 + 1.2));
  for (let i = 0; i < 46; i++) {
    const x = (i * 197.3 + 23) % W, y = ((i * 53.9 + 7) % 232) + 6;
    const tw = 0.5 + 0.5 * Math.sin(t * (1.1 + (i % 5) * 0.33) + i * 1.9);
    g.fillStyle = `rgba(220,232,255,${0.14 + 0.55 * tw * tw})`; g.beginPath(); g.arc(x, y, 0.6 + (i % 4) * 0.35, 0, 7); g.fill();
    if (i % 9 === 0 && tw > 0.7) { g.fillStyle = `rgba(235,245,255,${0.3 * tw})`; g.fillRect(x - 4, y - 0.4, 8, 0.8); g.fillRect(x - 0.4, y - 4, 0.8, 8); }
  }
  // moon behind thin cloud
  g.fillStyle = 'rgba(214,220,232,0.85)'; g.beginPath(); g.arc(170, 104, 34, 0, 7); g.fill();
  glow(g, 170, 104, 110, '190,205,230', 0.18 + 0.05 * Math.sin(t * 0.6));
  for (let i = 0; i < 5; i++) { const y = 60 + i * 34, x = ((i * 260 + t * (6 + i * 2)) % (W + 500)) - 250; g.fillStyle = `rgba(12,14,22,${0.42 + (i % 2) * 0.15})`; g.beginPath(); g.ellipse(x, y, 230, 13 + (i % 3) * 5, 0, 0, 7); g.fill(); }
  // far city, the tower, near city
  skylineBand(g, 420, t * 4, '#0c0e16', 3, 60, 150, true);
  g.save(); g.translate(812, 430); g.scale(0.78, 0.78); tower(g, 0, 0, t); g.restore();
  // v2.50: the tower's red crown breathes a little
  { const b = 0.5 + 0.5 * Math.sin(t * 1.2); glow(g, 812, 152, 120 + b * 70, '255,64,48', 0.12 + 0.1 * b); }
  // the tower's searchlight sweeping the sky
  cone(g, 812, 80, -Math.PI / 2 + Math.sin(t * 0.45) * 0.9, 520, 0.05, '255,90,70', 0.13);
  skylineBand(g, 445, t * 9, '#07080d', 11, 30, 95, true);
  drones(g, t * 0.6, 3, false, 150, 1.1);
  // smoke drifting across
  for (let i = 0; i < 7; i++) { const k = ((t * 0.035 + i / 7) % 1), x = W * 1.2 - k * W * 1.5, y = 330 + Math.sin(i * 2.1) * 40; g.fillStyle = `rgba(60,56,64,${0.16 * Math.sin(k * Math.PI)})`; g.beginPath(); g.ellipse(x, y, 160, 46, 0, 0, 7); g.fill(); }
  // v2.15: the street below the rooftop: a Korp holding cage with people inside, a guard on the gate,
  // a patrol walking the street with a torch and a drone holding its light on the cage
  const GY = 452;
  g.fillStyle = '#040306'; g.fillRect(0, GY, W, H - GY);
  g.fillStyle = '#0d0b12'; g.fillRect(0, GY, W, 8);
  g.fillStyle = 'rgba(150,170,200,0.12)'; g.fillRect(0, GY, W, 2);
  // sandbags and a barrier on the left
  g.fillStyle = '#0a0810';
  for (let k = 0; k < 4; k++) { g.beginPath(); g.ellipse(42 + k * 26, GY - 9, 15, 10, 0, 0, 7); g.fill(); }
  for (let k = 0; k < 3; k++) { g.beginPath(); g.ellipse(55 + k * 26, GY - 25, 15, 9, 0, 0, 7); g.fill(); }
  // floodlight pole
  g.fillStyle = '#060509'; g.fillRect(868, 300, 5, GY - 300); g.fillRect(846, 298, 30, 8);
  const flick = Math.sin(t * 31) > 0.97 ? 0.4 : 1;
  cone(g, 850, 304, Math.PI * 0.7, 300, 0.32, '255,214,160', 0.2 * flick);
  glow(g, 850, 304, 26, '255,220,170', 0.55 * flick);
  // the cage: bars, a roof, a Korp mark, three people behind it
  const CX = 640, CW = 190, CT = GY - 128;
  glow(g, CX + CW / 2, GY - 60, 150, '255,200,140', 0.08);
  PRISONERS.slice(0, 3).forEach((pd, k) => {
    const px = CX + 34 + k * 62, bob = Math.sin(t * 1.3 + k * 2) * 0.6;
    drawFigure(g, px, GY - 4, pd.look, { anim: k === 1 ? 'search' : 'idle', t: t * 0.5 + k * 1.7 + bob, f: k === 2 ? -1 : 1, noRacket: true, night: 0.38, scale: 1.45 }, pd.cd);
  });
  g.fillStyle = '#08070c'; g.fillRect(CX - 6, CT - 10, CW + 12, 12);
  g.strokeStyle = '#1a1820'; g.lineWidth = 4;
  for (let x = CX; x <= CX + CW; x += 19) { g.beginPath(); g.moveTo(x, CT); g.lineTo(x, GY); g.stroke(); }
  g.lineWidth = 3; g.beginPath(); g.moveTo(CX, CT + 40); g.lineTo(CX + CW, CT + 40); g.moveTo(CX, GY - 18); g.lineTo(CX + CW, GY - 18); g.stroke();
  g.fillStyle = 'rgba(190,200,215,0.18)'; for (let x = CX; x <= CX + CW; x += 19) g.fillRect(x + 1, CT, 1, GY - CT);
  g.fillStyle = '#8f1f1a'; g.fillRect(CX + CW / 2 - 16, CT - 26, 32, 18); g.fillStyle = '#e8d9c0'; g.font = 'bold 11px sans-serif'; g.textAlign = 'center'; g.fillText('EK', CX + CW / 2, CT - 13);
  // the guard on the gate, glancing about
  soldier(g, CX - 30, GY, { anim: 'idle', t: t * 0.6, f: Math.sin(t * 0.4) > 0.6 ? 1 : -1, scale: 1.6 });
  // the patrol walking the street with a torch
  const span = 300, k = (t * 0.06) % 2, dir = k < 1 ? 1 : -1, px = 140 + (k < 1 ? k : 2 - k) * span;
  cone(g, px + dir * 10, GY - 64, dir > 0 ? 0.18 : Math.PI - 0.18, 210, 0.16, '255,240,200', 0.17);
  soldier(g, px, GY, { anim: 'run', walk: true, t: t * 0.9, f: dir, vx: dir * 60, scale: 1.6 });
  // a drone hovering over the cage, holding its light on it
  const dx = CX + CW / 2 + Math.sin(t * 0.7) * 40, dy = 210 + Math.sin(t * 1.4) * 8;
  cone(g, dx, dy + 10, Math.PI / 2 + Math.sin(t * 0.7) * 0.08, 240, 0.2, '255,80,60', 0.16);
  drawDroneShape(g, dx, dy, t, false, 1.3);
  rain(g, t, 80, 0.12);
  embers(g, t, 14);
  vignette(g, 0.82);
}

// ---------- scripts ----------
const S = {
  opening: [
    { d: 6, cap: 'Enlinement City used to be loud. Buses, music, people shouting across the street.', draw(g, t) { sky(g, 'highway', t * 14); houses(g, 470, 1); ground(g, 470, t * 20); embers(g, t, 16); vignette(g, 0.7); } },
    { d: 6, cap: 'Then the Enlinement Korp came. They promised order.', draw(g, t) {
      sky(g, 'tower', t * 10);
      tower(g, 640, 500, t);
      drones(g, t, 9, false, 90, 1.1);
      g.fillStyle = '#07050b'; g.fillRect(0, 500, W, 40); vignette(g, 0.75);
    } },
    { d: 6, cap: 'Order meant curfews. Curfews meant cages. Anyone left on the street was taken.', draw(g, t) {
      sky(g, 'street', t * 12, 0.85); ground(g, 440, t * 30);
      for (let i = 0; i < 6; i++) soldier(g, ((i * 150 + t * 60) % 1100) - 120, 440, { anim: 'run', t: t * 0.6 + i * 0.2, f: 1, scale: 1.9 });
      cone(g, 820, 0, Math.PI / 2 + 0.2 + Math.sin(t) * 0.2, 600, 0.14, '255,80,60', 0.2);
      rain(g, t, 80); vignette(g, 0.8);
    } },
    { d: 6.5, cap: 'Sarah got away. Chloe and Stan were lost in the chaos. They are still out there somewhere.', draw(g, t) {
      sky(g, 'highway', 40, 0.7); ground(g, 450, 0);
      hero(g, 0, 430, 450, { anim: 'idle', t, f: 1, scale: 2.1 });
      car(g, 500, 452, 1.7);
      const sx = 120 + ((t * 120) % 900);
      cone(g, sx, -10, Math.PI / 2 + 0.05, 520, 0.16, '255,230,190', 0.22);
      rain(g, t, 60); vignette(g, 0.85);
    } },
    { d: 6, cap: 'And the Korp sent him to find the rest. The Enforcer.', draw(g, t) {
      g.fillStyle = '#050308'; g.fillRect(0, 0, W, H);
      const fl = Math.sin(t * 23) > 0.92 ? 0.35 : 1;
      cone(g, 480, -30, Math.PI / 2, 560, 0.3, '255,230,200', 0.22 * fl);
      enforcer(g, 480, 470, { anim: 'idle', t, f: -1, scale: 4.1 });
      glow(g, 470, 300, 120, '255,30,20', 0.12 * fl);
      rain(g, t, 100, 0.2); vignette(g, 0.9);
    } },
    { d: 6.5, cap: 'Stay out of the drone lights. If they call him, run.', title: ['SCAVENGE', 'SURVIVE', 'EXTRACT'], draw(g, t) { drawRun(g, t + 3); } },
  ],
  ch1: [
    { d: 5, cap: "The highway out of the city. My car is still here, but it won't start.", draw(g, t) { sky(g, 'highway', t * 10); ground(g, 450, t * 8); car(g, 520, 452, 1.8, 1, t); hero(g, 0, 380, 450, { anim: 'idle', t, f: 1, scale: 2.2 }); rain(g, t, 50); vignette(g); } },
    { d: 5, cap: 'The Korp stripped it. The battery, the gas and the keys are somewhere on this overpass.', draw(g, t) { sky(g, 'highway', 200 + t * 18); drones(g, t, 4, false, 110); ground(g, 470, 200 + t * 18); vignette(g); } },
    { d: 5, cap: 'Find the parts. Keep out of the drone lights. Get the car running.', draw(g, t) { sky(g, 'highway', 60); ground(g, 450, 0); hero(g, 0, 470, 450, { anim: 'idle', t, f: 1, scale: 2.1 }); cone(g, 760, 40, Math.PI / 2 + 0.3, 520, 0.2, '255,200,140', 0.22); drawDroneShape(g, 760, 40, t, false, 1.6); vignette(g); } },
  ],
  ch2: [
    { d: 5, cap: "Stan's street. His van is still in the garage, but the power is cut.", draw(g, t) { sky(g, 'street', t * 8); houses(g, 470, 0); ground(g, 470, 0); hero(g, 0, 300, 470, { anim: 'idle', t, f: 1, scale: 2.1 }); rain(g, t, 60); vignette(g); } },
    { d: 5, cap: 'Someone hid supplies in these houses. The Korp has them staked out.', draw(g, t) { sky(g, 'street', 80 + t * 8); houses(g, 470, 1); ground(g, 470, 0); soldier(g, 160 + t * 30, 470, { anim: 'run', t: t * 0.5, f: 1, scale: 1.9 }); cone(g, 700, 0, Math.PI / 2 - 0.2, 600, 0.12, '255,80,60', 0.16); vignette(g); } },
    { d: 5, cap: "Find Stan, fix the fuse box, find the garage remote, and take Stan's van.", draw(g, t) { sky(g, 'street', 160); ground(g, 470, 0); hero(g, 0, 460, 470, { anim: 'idle', t, f: 1, scale: 2.1 }); vignette(g); } },
  ],
  ch3: [
    { d: 5, cap: 'The Drone Yard. This is where the Korp parks its eyes.', draw(g, t) { sky(g, 'yard', t * 10); drones(g, t, 7, false, 90, 1.2); fence(g, 470); ground(g, 470, 0); vignette(g); } },
    { d: 5, cap: 'One radio tower could still reach the outside. It needs an antenna and a power cell.', draw(g, t) { sky(g, 'yard', 120 + t * 8); g.fillStyle = '#07050b'; g.fillRect(600, 160, 14, 320); g.beginPath(); g.moveTo(560, 480); g.lineTo(607, 160); g.lineTo(654, 480); g.lineWidth = 3; g.strokeStyle = '#07050b'; g.stroke(); glow(g, 607, 160, 30, '255,80,60', 0.6 + 0.3 * Math.sin(t * 4)); ground(g, 480, 0); vignette(g); } },
    { d: 5, cap: 'Get the radio working and call for a pickup. Every drone here can call him.', draw(g, t) { sky(g, 'yard', 220); fence(g, 470); ground(g, 470, 0); [[0, 420], [2, 500]].forEach(([i, x], k) => hero(g, i, x, 470, { anim: 'idle', t: t + k, f: 1, scale: 2.1 })); drones(g, t, 3, true, 120, 1.3); vignette(g); } },
  ],
  ch4: [
    { d: 5, cap: 'Enlinement Tower. This is where the overtake started.', draw(g, t) { sky(g, 'tower', t * 6); tower(g, 480, 520, t); vignette(g, 0.8); } },
    { d: 5, cap: 'Every drone in the city answers to the network inside.', draw(g, t) { sky(g, 'tower', 60 + t * 6); tower(g, 700, 520, t); drones(g, t, 8, true, 80, 1.1); vignette(g); } },
    { d: 5.5, cap: 'Shut it down from the inside, then climb out through the roof. No going back.', draw(g, t) { g.fillStyle = '#06040a'; g.fillRect(0, 0, W, H); glow(g, 480, 120, 260, '255,40,30', 0.18); [400, 480, 560].forEach((x, i) => hero(g, i, x, 460, { anim: 'idle', t: t + i, f: 1, scale: 2.2 })); enforcer(g, 860, 460, { anim: 'idle', t, f: -1, scale: 2.6, sil: { body: '#030205', eye: '#ff5a4a', glow: 'rgba(255,40,30,', r: 9, a: 0.8 } }); vignette(g, 0.85); } },
  ],
};
export const SCENES = Object.keys(S);
export const SCRIPTS = S;
export const SCENE_NAMES = { opening: 'The Overtake (opening)', ch1: 'Chapter 1 intro', ch2: 'Chapter 2 intro', ch3: 'Chapter 3 intro', ch4: 'Chapter 4 intro' };

// ---------- the player ----------
export function playCutscene(root, name, onDone) {
  const shots = S[name]; if (!shots) { onDone && onDone(); return null; }
  const wrap = document.createElement('div'); wrap.id = 'cutscene';
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; cv.className = 'cscv';
  const cap = document.createElement('p'); cap.className = 'cscap';
  const ttl = document.createElement('div'); ttl.className = 'csttl';
  const skip = document.createElement('button'); skip.className = 'btn small csskip'; skip.textContent = 'Skip'; skip.setAttribute('aria-label', 'Skip cutscene');
  const hint = document.createElement('span'); hint.className = 'cshint'; hint.textContent = (document.getElementById('touch') || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)) ? 'Tap: next' : 'Space: next'; // v2.35: touch wording on touch screens
  wrap.append(cv, cap, ttl, skip, hint);
  root.appendChild(wrap);
  const g = cv.getContext('2d');
  let i = 0, st = 0, done = false, last = null, shown = -1;
  const total = shots.reduce((a, s) => a + s.d, 0);
  const finish = () => {
    if (done) return; done = true;
    window.removeEventListener('keydown', onKey, true);
    wrap.classList.add('out');
    setTimeout(() => { wrap.remove(); onDone && onDone(); }, 420);
  };
  const next = () => { i++; st = 0; if (i >= shots.length) finish(); };
  // v2.35: the cutscene keeps its keys to itself, so Esc skips it without also opening the pause menu
  const onKey = (e) => { if (done) return; if (['Space', 'Enter', 'ArrowRight'].includes(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); next(); } else if (e.code === 'Escape' || e.code === 'KeyP') { e.preventDefault(); e.stopImmediatePropagation(); finish(); } };
  window.addEventListener('keydown', onKey, true);
  // v2.17: Skip works on the first press, also on touch screens (the press no longer reaches the scene)
  for (const ev of ['pointerdown', 'touchstart', 'mousedown']) skip.addEventListener(ev, (e) => { e.stopPropagation(); if (e.cancelable) e.preventDefault(); finish(); }, { passive: false });
  skip.addEventListener('click', (e) => { e.stopPropagation(); finish(); });
  cv.addEventListener('pointerup', next);
  const tick = (now) => {
    if (done || !wrap.isConnected) return;
    const dt = last === null ? 0 : Math.min(0.1, (now - last) / 1000); last = now;
    st += dt;
    const sh = shots[i]; if (!sh) { finish(); return; }
    if (st >= sh.d) { next(); requestAnimationFrame(tick); return; }
    g.save(); try { sh.draw(g, st, st / sh.d); } catch (e) { console.warn('cutscene', e && e.message); g.fillStyle = '#05030a'; g.fillRect(0, 0, W, H); } g.restore();
    // fade in and out of each shot
    const fa = Math.min(1, st / 0.6, (sh.d - st) / 0.6);
    if (fa < 1) { g.fillStyle = `rgba(0,0,0,${1 - Math.max(0, fa)})`; g.fillRect(0, 0, W, H); }
    // letterbox bars
    g.fillStyle = '#000'; g.fillRect(0, 0, W, 46); g.fillRect(0, H - 46, W, 46);
    // progress line
    const done0 = shots.slice(0, i).reduce((a, s) => a + s.d, 0) + st;
    g.fillStyle = 'rgba(255,200,61,0.7)'; g.fillRect(0, H - 3, W * (done0 / total), 3);
    if (shown !== i) {
      shown = i; cap.classList.remove('in'); void cap.offsetWidth; cap.textContent = sh.cap || ''; cap.classList.add('in');
      ttl.innerHTML = ''; if (sh.title) for (const w of sh.title) { const s = document.createElement('span'); s.textContent = w; ttl.appendChild(s); }
      ttl.classList.toggle('on', !!sh.title);
      if (i > 0) sfx('whirr', 0.4);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return { finish, el: wrap };
}
