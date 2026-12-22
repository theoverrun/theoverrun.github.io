// v2.24: the Tab map can be zoomed, dragged and marked, like the maps in the games fimi plays.
// Mouse: scroll to zoom, drag to move, click to place a marker (click one again to take it off).
// Keyboard: + and - zoom, arrow keys move, Space or Enter drops a marker in the middle, Backspace clears them.
// Touch: pinch to zoom, drag to move, tap to place or remove a marker.
import { VIEW_W, VIEW_H } from './config.js';

export const MAX_MARKS = 6;
export const ZOOMS = [1, 1.6, 2.6, 4];

export function mapView(game) {
  return game.mapV || (game.mapV = { z: 1, tz: 1, px: 0, py: 0, tpx: 0, tpy: 0 });
}

// the markers belong to this raid; they show in the world too and clear when you reach them
export function toggleMark(game, wx, wy, R) {
  // v2.26: markers go through the host so your whole team sees them
  if (!R && game.req) { game.req({ k: 'mark', x: wx, y: wy }); return; }
  R = R || game.R; if (!R) return;
  const M = R.marks || (R.marks = []);
  const hit = M.findIndex((q) => Math.abs(q.x - wx) < 40 && Math.abs(q.y - wy) < 40);
  if (hit >= 0) { M.splice(hit, 1); return 'off'; }
  if (M.length >= MAX_MARKS) M.shift();
  const used = new Set(M.map((q) => q.n));
  let n = 1; while (used.has(n)) n++;
  M.push({ x: wx, y: wy, n });
  return 'on';
}

export function zoomBy(game, dir, at) {
  const V = mapView(game);
  let i = ZOOMS.findIndex((z) => z >= V.tz - 0.01); if (i < 0) i = ZOOMS.length - 1;
  const ni = Math.max(0, Math.min(ZOOMS.length - 1, i + dir));
  const nz = ZOOMS[ni]; if (nz === V.tz) return;
  // keep the point under the cursor where it is
  const T = game._mapT;
  if (T && !at && T.me && V.tz === 1 && dir > 0) {
    // keys zoom in on you: you end up in the middle of the view
    const cx = T.ax + T.aw / 2, cy = T.ay + T.ah / 2, qx = (T.me.x - cx - V.px) / V.z, qy = (T.me.y - cy - V.py) / V.z;
    V.tz = nz; V.tpx = -qx * nz; V.tpy = -qy * nz; return;
  }
  if (T && at) { const cx = T.ax + T.aw / 2, cy = T.ay + T.ah / 2, k = nz / V.tz; V.tpx = (at.x - cx) - (at.x - cx - V.tpx) * k; V.tpy = (at.y - cy) - (at.y - cy - V.tpy) * k; }
  else { const k = nz / V.tz; V.tpx *= k; V.tpy *= k; }
  V.tz = nz; if (nz === 1) { V.tpx = 0; V.tpy = 0; }
}

export function resetView(game) { const V = mapView(game); V.tz = 1; V.tpx = 0; V.tpy = 0; }

export function bindMapView(canvas, getGame) {
  const live = () => { const g = getGame(); return g && g.mapOpen && g.scene === 'round' && g.R && g._mapT ? g : null; };
  const toView = (cx, cy) => { const r = canvas.getBoundingClientRect(), rw = r.width || VIEW_W, rh = r.height || VIEW_H; return { x: (cx - r.left) * VIEW_W / rw, y: (cy - r.top) * VIEW_H / rh }; };
  const inArea = (g, p) => { const T = g._mapT; return p.x >= T.ax && p.x <= T.ax + T.aw && p.y >= T.ay && p.y <= T.ay + T.ah; };
  const place = (g, p) => { const T = g._mapT; const w = T.inv(p.x, p.y); if (w) toggleMark(g, w.x, w.y); };
  let drag = null;
  const down = (cx, cy, id) => { const g = live(); if (!g) return false; const p = toView(cx, cy); if (!inArea(g, p)) return false; const V = mapView(g); drag = { id, sx: p.x, sy: p.y, px: V.tpx, py: V.tpy, moved: false }; return true; };
  const move = (cx, cy, id) => { const g = live(); if (!g || !drag || drag.id !== id) return; const p = toView(cx, cy), V = mapView(g); const dx = p.x - drag.sx, dy = p.y - drag.sy; if (Math.hypot(dx, dy) > 6) drag.moved = true; if (drag.moved) { V.tpx = drag.px + dx; V.tpy = drag.py + dy; V.px = V.tpx; V.py = V.tpy; } };
  const up = (cx, cy, id) => { const g = live(); const d = drag; drag = null; if (!g || !d || d.id !== id || d.moved) return; place(g, toView(cx, cy)); };
  canvas.addEventListener('mousedown', (e) => { if (e.button === 0 && down(e.clientX, e.clientY, 'm')) e.preventDefault(); });
  window.addEventListener('mousemove', (e) => move(e.clientX, e.clientY, 'm'));
  window.addEventListener('mouseup', (e) => { if (e.button === 0) up(e.clientX, e.clientY, 'm'); });
  canvas.addEventListener('wheel', (e) => { const g = live(); if (!g) return; e.preventDefault(); zoomBy(g, e.deltaY < 0 ? 1 : -1, toView(e.clientX, e.clientY)); }, { passive: false });
  // touch: one finger drags or taps, two fingers pinch
  let pinch = null;
  canvas.addEventListener('touchstart', (e) => {
    const g = live(); if (!g) return; e.preventDefault();
    if (e.touches.length >= 2) { drag = null; const [a, b] = e.touches; pinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), done: 0 }; return; }
    const t = e.changedTouches[0]; down(t.clientX, t.clientY, 't' + t.identifier);
  }, { passive: false });
  canvas.addEventListener('touchmove', (e) => {
    const g = live(); if (!g) return; e.preventDefault();
    if (pinch && e.touches.length >= 2) { const [a, b] = e.touches, d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); const mid = toView((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2); if (d > pinch.d * 1.3) { zoomBy(g, 1, mid); pinch.d = d; } else if (d < pinch.d / 1.3) { zoomBy(g, -1, mid); pinch.d = d; } return; }
    for (const t of e.changedTouches) move(t.clientX, t.clientY, 't' + t.identifier);
  }, { passive: false });
  canvas.addEventListener('touchend', (e) => { if (!live()) return; if (pinch) { if (e.touches.length === 0) pinch = null; drag = null; return; } for (const t of e.changedTouches) up(t.clientX, t.clientY, 't' + t.identifier); });
  window.addEventListener('keydown', (e) => {
    const g = live(); if (!g) return;
    const V = mapView(g), step = 70;
    const k = e.code;
    if (k === 'Equal' || k === 'NumpadAdd' || k === 'KeyZ') zoomBy(g, 1);
    else if (k === 'Minus' || k === 'NumpadSubtract' || k === 'KeyX') zoomBy(g, -1);
    else if (k === 'ArrowLeft' || k === 'KeyA') V.tpx += step;
    else if (k === 'ArrowRight' || k === 'KeyD') V.tpx -= step;
    else if (k === 'ArrowUp' || k === 'KeyW') V.tpy += step;
    else if (k === 'ArrowDown' || k === 'KeyS') V.tpy -= step;
    else if (k === 'Space' || k === 'Enter') { const T = g._mapT; place(g, { x: T.ax + T.aw / 2, y: T.ay + T.ah / 2 }); }
    else if (k === 'Backspace' || k === 'Delete') { if (g.req) g.req({ k: 'markclr' }); else if (g.R) g.R.marks = []; }
    else if (k === 'Digit0' || k === 'KeyR') resetView(g);
    else return;
    e.preventDefault();
  });
}
