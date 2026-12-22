// v2.22: loose, floppy ragdolls for knocked-out soldiers (Roblox feel, our own art).
// Eleven points joined by sticks, moved with simple verlet steps. Each body flies with the hit, bounces off the
// ground and walls, rolls off ledges and flops to rest in a different pose every time. Bodies go to sleep once
// they stop moving, so a street full of knocked-out soldiers costs next to nothing.
import { TILE } from './config.js';

// 0 head, 1 chest, 2 pelvis, 3 front elbow, 4 front hand, 5 back elbow, 6 back hand,
// 7 front knee, 8 front foot, 9 back knee, 10 back foot
const REST = [[0, -51], [0, -38], [0, -21], [3, -29], [6, -21], [-3, -29], [-6, -21], [2, -11], [2, 0], [-2, -11], [-2, 0]];
const STICKS = [[0, 1, 10], [1, 2, 17], [1, 3, 9], [3, 4, 8.5], [1, 5, 9], [5, 6, 8.5], [2, 7, 11.5], [7, 8, 11.4], [2, 9, 11.5], [9, 10, 11.4]];
// keep the body from folding into a ball: these only push apart
const SPACERS = [[0, 2, 24], [0, 8, 26], [0, 10, 26], [4, 6, 3], [8, 10, 3], [0, 4, 6], [0, 6, 6]];

export function makeRagdoll(x, feet, f, dir, seed = Math.random()) {
  const rnd = (() => { let s = (seed * 1e6) | 0 || 1; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  const side = dir || -f || 1, pow = 230 + rnd() * 170, up = 150 + rnd() * 140;
  const pts = REST.map(([px, py], i) => {
    const X = x + px * f, Y = feet + py;
    // the upper body takes most of the hit, so it whips round while the feet trail
    const k = i <= 1 ? 1.25 : i === 2 ? 1 : i <= 6 ? 1.1 + rnd() * 0.5 : 0.65 + rnd() * 0.3;
    const vx = (side * pow * k + (rnd() - 0.5) * 80) / 60, vy = (-up * (i <= 2 ? 1 : 0.8) + (rnd() - 0.5) * 60) / 60;
    return { x: X, y: Y, px: X - vx, py: Y - vy };
  });
  return { pts, x0: x, t: 0, still: 0, sleep: false, side };
}

export function stepRagdoll(rd, world, n = 1) {
  if (rd.sleep) return;
  const G = 1500 / 3600; // px per frame squared at 60 FPS
  const solid = (x, y) => { const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE); return world.solidAt(tx, ty) || (world.tile(tx, ty) === 2 ? 'oneway' : false); };
  for (let s = 0; s < n; s++) {
    rd.t += 1 / 60;
    let move = 0;
    for (const p of rd.pts) {
      const vx = (p.x - p.px) * 0.992, vy = (p.y - p.py) * 0.992 + G;
      p.px = p.x; p.py = p.y; p.x += vx; p.y += vy;
      // keep it near where he fell, so he gets up about where his body is
      if (Math.abs(p.x - rd.x0) > 90) { p.x = rd.x0 + Math.sign(p.x - rd.x0) * 90; p.px = p.x; }
    }
    for (let it = 0; it < 4; it++) {
      for (const [a, b, L] of STICKS) {
        const A = rd.pts[a], B = rd.pts[b], dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy) || 0.001, k = (d - L) / d * 0.5;
        A.x += dx * k; A.y += dy * k; B.x -= dx * k; B.y -= dy * k;
      }
      for (const [a, b, L] of SPACERS) {
        const A = rd.pts[a], B = rd.pts[b], dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy) || 0.001; if (d >= L) continue;
        const k = (d - L) / d * 0.25; A.x += dx * k; A.y += dy * k; B.x -= dx * k; B.y -= dy * k;
      }
      // the ground, walls and ledges: bounce a little, then grip
      for (const p of rd.pts) {
        const sd = solid(p.x, p.y); if (!sd) continue;
        const rowTop = Math.floor(p.y / TILE) * TILE, wasAbove = p.py <= rowTop + 0.5;
        if (sd === 'oneway' && !wasAbove) continue;
        if (wasAbove || !solid(p.px, p.y)) {
          if (wasAbove) { const vy = p.y - p.py, vx = p.x - p.px; p.y = rowTop - 0.3; p.py = p.y + vy * 0.32; p.px = p.x - vx * 0.55; }
          else { const vx = p.x - p.px; p.x = p.px; p.px = p.x + vx * 0.35; }
        } else { p.x = p.px; p.y = p.py; }
      }
    }
    // a last pass so nothing is left inside the ground, and resting parts grip instead of jittering
    for (const p of rd.pts) {
      let guard = 0; while (solid(p.x, p.y) === true && guard++ < 3) { p.y = Math.floor(p.y / TILE) * TILE - 0.3; }
      const below = solid(p.x, p.y + 1.2);
      if (below && Math.abs(p.y - p.py) < 1.5) { p.px = p.x - (p.x - p.px) * 0.6; p.py = p.y; }
    }
    for (const p of rd.pts) move = Math.max(move, Math.abs(p.x - p.px) + Math.abs(p.y - p.py));
    rd.still = move < 0.35 ? rd.still + 1 : 0;
    if (rd.still > 30 || rd.t > 6) { rd.sleep = true; for (const p of rd.pts) { p.px = p.x; p.py = p.y; } return; }
  }
}

// drawn in the soldier's own colours, with the same ink outline as the standing figures
// v2.32: pal swaps the soldier's colours for a player's (shirt, pants, skin, shoe, hair), with no helmet
export function drawRagdoll(g, rd, ink = '#1b1820', pal = null) {
  const P = rd.pts;
  const C = pal ? { back: pal.shirt, backLeg: pal.pants, torso: pal.shirt, frontLeg: pal.pants, front: pal.shirt, boot: pal.shoe, glove: pal.skin } : { back: '#4a4f42', backLeg: '#33372e', torso: '#2e322b', frontLeg: '#3f4438', front: '#5a604f', boot: '#1a1714', glove: '#24201c' };
  const seg = (a, b, col, w) => {
    g.strokeStyle = ink; g.lineWidth = w + 3; g.beginPath(); g.moveTo(P[a].x, P[a].y); g.lineTo(P[b].x, P[b].y); g.stroke();
    g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(P[a].x, P[a].y); g.lineTo(P[b].x, P[b].y); g.stroke();
  };
  g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
  // shadow under him
  const cx = P[2].x, gy = Math.max(P[8].y, P[10].y, P[2].y);
  g.fillStyle = 'rgba(10,5,20,0.35)'; g.beginPath(); g.ellipse(cx, gy + 1, 22, 4, 0, 0, 7); g.fill();
  seg(5, 6, C.back, 5.4); seg(1, 5, C.back, 6);
  seg(9, 10, C.backLeg, 6.4); seg(2, 9, C.backLeg, 6.6);
  seg(1, 2, C.torso, 12);
  // red armband line on the vest
  if (!pal) { const mx = (P[1].x + P[2].x) / 2, my = (P[1].y + P[2].y) / 2; g.fillStyle = '#d8362e'; g.beginPath(); g.arc(mx, my, 2.2, 0, 7); g.fill(); }
  seg(7, 8, C.frontLeg, 6.4); seg(2, 7, C.frontLeg, 6.6);
  seg(1, 3, C.front, 6); seg(3, 4, C.front, 5.4);
  // boots and gloves
  for (const i of [8, 10]) { g.fillStyle = C.boot; g.beginPath(); g.arc(P[i].x, P[i].y - 1, 3.6, 0, 7); g.fill(); }
  for (const i of [4, 6]) { g.fillStyle = C.glove; g.strokeStyle = ink; g.lineWidth = 1.8; g.beginPath(); g.arc(P[i].x, P[i].y, 2.8, 0, 7); g.fill(); g.stroke(); }
  // head with the helmet, turned along the neck
  const H = P[0], N = P[1], ang = Math.atan2(H.y - N.y, H.x - N.x) + Math.PI / 2;
  g.save(); g.translate(H.x, H.y); g.rotate(ang);
  g.fillStyle = pal ? pal.skin : '#c98c5c'; g.strokeStyle = ink; g.lineWidth = 2.4; g.beginPath(); g.ellipse(0, 0, 5.8, 6.4, 0, 0, 7); g.fill(); g.stroke();
  if (pal) { if (pal.hair) { g.fillStyle = pal.hair; g.beginPath(); g.ellipse(0, -2.6, 6.4, 4.4, 0, Math.PI, 0); g.closePath(); g.fill(); g.stroke(); } g.fillStyle = '#111'; g.fillRect(-2.6, -0.4, 1.6, 1.6); g.fillRect(1.2, -0.4, 1.6, 1.6); }
  else { g.fillStyle = '#4a4f42'; g.beginPath(); g.ellipse(0, -2.2, 7, 5, 0, Math.PI, 0); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#111'; g.fillRect(-4, -0.5, 8, 2.2); }
  g.restore();
  g.restore();
}
export const ragHead = (rd) => rd.pts[0];
export const ragPelvis = (rd) => rd.pts[2];
