// v2.48 "Night Ink" look (preview): real light and shadow, rain on a wet street, and hits that light up their surroundings.
// Written for The Overrun. The light buffer and the dark-to-bright palette ramps follow the idea behind the MIT
// pixelfx library by patch-gg (a colour pass plus a light pass); none of its code is copied here.
import { VIEW_W as VW, VIEW_H as VH, TILE, ZOOM } from './config.js';
import { makeCanvas } from './art.js';

const Z = ZOOM;              // world zoom, as in render.js
const LS = 4;                // the light buffer is a quarter of the screen: soft light, cheap on a Chromebook
const LW = Math.ceil(VW / LS), LH = Math.ceil(VH / LS);

// v2.53: every area of the city has its own light. amb = the colour of the dark, sky = moonlight over the rooftops
// (outdoors only), rain = how hard it rains (0 is dry), wet = the ground mirrors the lamps. My HQ keeps its own look.
export const LOOKS = {
  highway: { amb: [84, 96, 130], sky: '170,188,215', rain: 1, wet: true },
  street: { amb: [104, 90, 146], sky: '190,172,228', rain: 0.7, wet: true },
  yard: { amb: [86, 120, 108], sky: '166,206,190', rain: 0.4, wet: true },
  roof: { amb: [96, 108, 164], sky: '180,194,240', rain: 1, wet: true },
  tower: { amb: [150, 88, 104], sky: '235,165,165', rain: 0 },
  house: { amb: [158, 132, 118] }, store: { amb: [126, 154, 146] }, basement: { amb: [150, 124, 104] },
  tunnel: { amb: [118, 140, 154], wet: true }, hangar: { amb: [116, 152, 156] },
  lab: { amb: [164, 112, 122] }, shaft: { amb: [156, 116, 112] },
};

// dark-to-bright ramps (pixelfx style): a spark cools from white to ember to nothing
const RAMPS = {
  spark: ['#3a1a12', '#8a2e16', '#e0641c', '#ffb43a', '#fff1c2', '#ffffff'],
  blood: ['#2a0a10', '#5a1420', '#9a2430', '#d84a4a'],
  blue: ['#0e2030', '#1d4a66', '#3d8ab0', '#8fd6ff', '#e8fbff'],
  rain: ['#22384a', '#4a6a80', '#8fb0c4'],
};

export class Look {
  constructor() {
    this.lm = makeCanvas(LW, LH); this.lg = this.lm.getContext('2d');
    this.drops = []; this.splash = []; this.sparks = []; this.flashes = [];
    this.seenFx = new WeakSet();
  }

  on(theme, game) {
    if (typeof window !== 'undefined' && window.__oldLook) return false;
    if (game && game.sv && game.sv.settings && game.sv.settings.look === 'old') return false;
    return theme in LOOKS;
  }

  // a hit lights up the street around it for a moment (the sparks themselves come from v2.48)
  takeFx(game) {
    for (const fx of game.fx || []) {
      if (this.seenFx.has(fx)) continue; this.seenFx.add(fx);
      if (fx.text === 'Guard break') { this.flashes.push({ x: fx.x, y: fx.y + 20, r: 120, c: '143,214,255', t: 0, life: 0.25 }); continue; }
      this.flashes.push({ x: fx.x, y: fx.y, r: fx.big ? 130 : 90, c: '255,210,150', t: 0, life: 0.16 });
    }
  }

  burst(x, y, ramp, n, pow = 1) {
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.7, s = (60 + Math.random() * 170) * pow;
      this.sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 30, t: 0, life: 0.25 + Math.random() * 0.35, ramp, sz: Math.random() < 0.3 ? 3 : 2 });
    }
    if (this.sparks.length > 220) this.sparks.splice(0, this.sparks.length - 220);
  }

  step(dt, world) {
    for (const p of this.sparks) {
      p.t += dt; p.vy += 520 * dt; p.vx *= 1 - 1.5 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if (world && p.vy > 0 && world.solidAt && world.solidAt(Math.floor(p.x / TILE), Math.floor(p.y / TILE))) { p.vy *= -0.3; p.vx *= 0.6; p.y -= 2; }
    }
    this.sparks = this.sparks.filter((p) => p.t < p.life);
    for (const f of this.flashes) f.t += dt;
    this.flashes = this.flashes.filter((f) => f.t < f.life);
  }

  // sparks drawn as chunky squares snapped to a 2 px grid, coloured by how much life they have left
  drawSparks(g) {
    for (const p of this.sparks) {
      const R = RAMPS[p.ramp] || RAMPS.spark, k = 1 - p.t / p.life, c = R[Math.min(R.length - 1, Math.floor(k * R.length))];
      g.fillStyle = c; g.fillRect(Math.round(p.x / 2) * 2, Math.round(p.y / 2) * 2, p.sz, p.sz);
    }
  }

  // wet street: each light leaves a long shaky streak on the ground under it
  reflections(g, game, cam, lights, t) {
    const w = game.world; g.save(); g.globalCompositeOperation = 'lighter';
    for (const L of lights) {
      if (L.x < cam.x - 60 || L.x > cam.x + VW / Z + 60) continue;
      const y0 = L.y + 2 * TILE, gy = w.groundBelow ? w.groundBelow(L.x, y0, 8) : null; if (gy == null || gy === y0 || gy - L.y > 9 * TILE) continue;
      const len = 56, wob = Math.sin(t * 2.3 + L.x) * 1.5, a = Math.min(0.7, (L.a || 0.4) * 1.2);
      const gr = g.createLinearGradient(0, gy, 0, gy + len); gr.addColorStop(0, L.c + a + ')'); gr.addColorStop(1, L.c + '0)');
      g.fillStyle = gr;
      // thin broken ripple lines that shimmer, like light on a wet road
      for (let i = 0; i < 12; i++) { const yy = gy + 1 + i * 4.5, ww = (40 - i * 2.6) * (0.75 + 0.25 * Math.sin(t * 3 + i * 1.7 + L.x)), sh = Math.sin(t * 1.7 + i * 2.1) * 3; g.fillRect(L.x - ww / 2 + sh, yy, ww, 1.6); }
    }
    g.restore();
  }

  // the light pass: the whole scene is multiplied by a small, soft light buffer, so only lit places are bright
  light(g, game, cam, lights, flick, theme, id, dark = 0, glow = true) {
    const lk = LOOKS[id] || LOOKS.highway, up = dark * 0.6;   // rooms with their own darkness are not dimmed twice
    const lg = this.lg, k = 1 / LS;
    lg.setTransform(1, 0, 0, 1, 0, 0); lg.globalCompositeOperation = 'source-over';
    lg.fillStyle = `rgb(${lk.amb.map((v) => Math.round(v + (255 - v) * up))})`; lg.fillRect(0, 0, LW, LH);   // ambient: things in the open stay readable
    lg.globalCompositeOperation = 'lighter';
    // the sky keeps its moon: the backdrop is lit above the rooftops
    if (lk.sky) {
      const sky = lg.createLinearGradient(0, 0, 0, LH * 0.55); sky.addColorStop(0, `rgba(${lk.sky},1)`); sky.addColorStop(1, `rgba(${lk.sky},0)`);
      lg.fillStyle = sky; lg.fillRect(0, 0, LW, LH * 0.55);
    }
    if (theme && theme.moon) this.blob(lg, theme.moon.x * LW, theme.moon.y * LH, theme.moon.r * 2.2 * k, '200,215,235', 0.9);
    lg.setTransform(Z * k, 0, 0, Z * k, -cam.x * Z * k, -cam.y * Z * k);
    for (const L of lights) {
      const fk = flick(L), c = (L.c.match(/\d+,\s*\d+,\s*\d+/) || ['255,220,170'])[0];
      if (L.cone) {
        this.blob(lg, L.x, L.y + 40, L.r * 1.05, c, 1.0 * fk);
        const len = 260, gr = lg.createLinearGradient(0, L.y, 0, L.y + len);
        gr.addColorStop(0, `rgba(${c},${0.95 * fk})`); gr.addColorStop(1, `rgba(${c},0)`);
        lg.fillStyle = gr; lg.beginPath(); lg.moveTo(L.x - 8, L.y); lg.lineTo(L.x - 96, L.y + len); lg.lineTo(L.x + 96, L.y + len); lg.lineTo(L.x + 8, L.y); lg.fill();
      } else this.blob(lg, L.x, L.y, L.r * 1.1, c, Math.min(1, (L.a || 0.4) * 1.6) * fk);
    }
    // you and your team carry a little light, so nobody gets lost in the dark
    const pl = [game.me && game.me.body ? { x: game.me.body.x + game.me.body.w / 2, y: game.me.body.y + 20 } : null];
    for (const p of (game.players ? game.players.values() : [])) if (p.rm === game.me.rm || game.scene === 'hq') pl.push({ x: p.x + (p.w || 22) / 2, y: p.y + 20 });
    for (const p of pl) if (p) this.blob(lg, p.x, p.y, 190, '205,205,220', 1);
    // drones and their lights, the exit and anything burning
    const E = game.enemies;
    if (E) for (const d of E.drones || []) if (!(d.dead > 0)) this.blob(lg, d.rx ?? d.x, d.ry ?? d.y, 70, d.alert > 0 ? '255,80,70' : '150,220,255', 0.7);
    // v2.57: the things you fix (your car, the van, the panels) sit in a soft light of their own, so they never sink into the dark
    if (game.R && game.R.slots) for (const sl of Object.values(game.R.slots)) { const sx = (sl.gx + sl.w / 2) * TILE, sy = sl.gy * TILE - 10; if (sx > cam.x - 200 && sx < cam.x + VW / Z + 200) this.blob(lg, sx, sy, Math.max(120, sl.w * TILE * 0.9), '235,225,205', 0.75); }
    for (const f of this.flashes) this.blob(lg, f.x, f.y, f.r, f.c, 1.4 * (1 - f.t / f.life));
    for (const p of this.sparks) if (p.ramp === 'spark' && p.t < p.life * 0.5) this.blob(lg, p.x, p.y, 14, '255,180,90', 0.5);
    lg.setTransform(1, 0, 0, 1, 0, 0);
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'multiply'; g.imageSmoothingEnabled = true;
    g.drawImage(this.lm, 0, 0, LW, LH, 0, 0, VW, VH);
    // lit places then glow a little brighter than the plain picture, so the light reads as light and not only as less dark
    if (glow) { g.globalCompositeOperation = 'overlay'; g.globalAlpha = 0.42; g.drawImage(this.lm, 0, 0, LW, LH, 0, 0, VW, VH); }
    g.restore(); g.globalCompositeOperation = 'source-over';
  }

  blob(g, x, y, r, c, a) {
    if (a <= 0.01) return;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(${c},${Math.min(1, a)})`); gr.addColorStop(0.45, `rgba(${c},${Math.min(1, a) * 0.45})`); gr.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // slanted rain in screen space, and small splashes where it meets the ground
  rain(g, game, cam, dt, q, id) {
    const k = (LOOKS[id] || {}).rain || 0; if (!k) { this.splash.length = 0; return; }
    const n = Math.round((q === 'high' ? 150 : q === 'off' ? 0 : 70) * k);
    while (this.drops.length < n) this.drops.push({ x: Math.random() * (VW + 120), y: Math.random() * VH, s: 0.6 + Math.random() * 0.8 });
    if (this.drops.length > n) this.drops.length = n;
    g.save(); g.lineCap = 'square';
    for (const d of this.drops) {
      d.y += 640 * d.s * dt; d.x -= 150 * d.s * dt;
      if (d.y > VH || d.x < -20) { d.y = -10 - Math.random() * 40; d.x = Math.random() * (VW + 140); }
      g.strokeStyle = d.s > 1.1 ? 'rgba(170,200,220,0.32)' : 'rgba(140,170,195,0.18)'; g.lineWidth = d.s > 1.1 ? 1.5 : 1;
      g.beginPath(); g.moveTo(d.x, d.y); g.lineTo(d.x + 5 * d.s, d.y - 15 * d.s); g.stroke();
    }
    g.restore();
    // splashes: a few a frame, on the real ground in view
    const w = game.world;
    if (w && w.groundBelow && q !== 'off') for (let i = 0; i < (q === 'high' ? 3 : 1); i++) {
      const x = cam.x + Math.random() * (VW / Z), y0 = cam.y + 10, gy = w.groundBelow(x, y0, 24);
      if (gy !== y0 && gy < cam.y + VH / Z) this.splash.push({ x, y: gy, t: 0 });
    }
    this.splash = this.splash.filter((s) => (s.t += dt) < 0.28);
    g.save(); g.scale(Z, Z); g.translate(-cam.x, -cam.y);
    for (const s of this.splash) { const k = s.t / 0.28; g.fillStyle = `rgba(160,195,215,${0.55 * (1 - k)})`; g.fillRect(Math.round(s.x - 3 - k * 4), Math.round(s.y - 1 - k * 4), 2, 2); g.fillRect(Math.round(s.x + 2 + k * 4), Math.round(s.y - 1 - k * 4), 2, 2); g.fillRect(Math.round(s.x - 1), Math.round(s.y - 2 - k * 6), 2, 2); }
    g.restore();
  }
}
