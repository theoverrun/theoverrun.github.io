// The Overrun — v2.13: decorations for your HQ, sold by Marlo the Decorator once you get Marlo out of Chapter 4.
// Each piece has its own spot in the HQ. Drawn with plain canvas calls so the shop and the HQ share one look.
import { TILE } from './config.js';

export const DECOR = [
  { id: 'plant', name: 'Potted Fern', price: 150, x: 12.2, desc: 'A stubborn green fern. It survived the Overrun, so it can survive you.' },
  { id: 'poster', name: 'Comic Poster', price: 200, x: 5.2, desc: 'Issue one of your comic, framed on the wall above the bunks.' },
  { id: 'rug', name: 'Patchwork Rug', price: 250, x: 19.5, desc: 'A rug sewn from old jackets, under the map table.' },
  { id: 'lamp', name: 'Lava Lamp', price: 300, x: 26.3, desc: 'Slow orange blobs. Very calming after a raid.' },
  { id: 'trophy', name: 'Korp Helmet Trophy', price: 400, x: 11.6, desc: 'A dented Korp helmet mounted on a plank. Bragging rights.' },
  { id: 'lights', name: 'String Lights', price: 500, x: 19, desc: 'Warm bulbs strung along the ceiling from the wardrobe to the stash.' },
  { id: 'couch', name: 'Old Couch', price: 600, x: 35.9, desc: 'Lumpy, a little burnt, perfect. By the big tent on Rescue Row.' },
  { id: 'arcade', name: 'Arcade Cabinet', price: 750, x: 39.7, desc: 'It only plays one game and the joystick sticks. Still the best thing here.' },
  { id: 'tank', name: 'Fish Tank', price: 900, x: 53.8, desc: 'Three fish named Rook, Mags and Fizz. Do not tell them.' },
  { id: 'neon', name: 'Neon Sign', price: 1200, x: 24, desc: 'A buzzing neon sign that says SAFE HOUSE. Makes it official.' },
];
export const decorById = (id) => DECOR.find((d) => d.id === id) || null;

const INK = '#0e0916';
function box(g, x, y, w, h, fill, lw = 2) { g.fillStyle = fill; g.fillRect(x, y, w, h); g.strokeStyle = INK; g.lineWidth = lw; g.strokeRect(x, y, w, h); }

// draw one piece with its feet (floor line) at (x, fy); t is time for anything that moves
export function drawDecor(g, id, x, fy, t = 0) {
  g.save(); g.lineJoin = 'round'; g.lineCap = 'round';
  switch (id) {
    case 'plant': {
      box(g, x - 10, fy - 18, 20, 18, '#8a4b2e'); g.fillStyle = '#6e3a22'; g.fillRect(x - 12, fy - 20, 24, 4);
      g.strokeStyle = INK; g.lineWidth = 1.5;
      for (let i = 0; i < 7; i++) { const a = -Math.PI / 2 + (i - 3) * 0.38 + Math.sin(t * 1.3 + i) * 0.04; g.fillStyle = i % 2 ? '#3f8a4a' : '#56a85c'; g.beginPath(); g.ellipse(x + Math.cos(a) * 12, fy - 22 + Math.sin(a) * 14, 4, 11, a + Math.PI / 2, 0, 7); g.fill(); g.stroke(); }
      break;
    }
    case 'poster': {
      const y = fy - 150; box(g, x - 24, y, 48, 64, '#f2e4c4', 3);
      g.fillStyle = '#e2453c'; g.fillRect(x - 19, y + 5, 38, 14); g.fillStyle = '#fff'; g.font = '700 9px Pop'; g.textAlign = 'center'; g.fillText('THE OVERRUN', x, y + 15);
      g.fillStyle = '#2a3a52'; g.fillRect(x - 19, y + 22, 38, 36); g.fillStyle = '#ffc83d'; g.beginPath(); g.arc(x + 8, y + 32, 6, 0, 7); g.fill();
      g.fillStyle = '#111'; g.fillRect(x - 12, y + 44, 6, 14); g.fillRect(x - 2, y + 40, 6, 18); g.fillRect(x + 8, y + 46, 6, 12);
      break;
    }
    case 'rug': {
      const cols = ['#7a3b4a', '#3b5a7a', '#6a6a2e', '#4a7a5a', '#7a5a2e'];
      for (let i = 0; i < 5; i++) { g.fillStyle = cols[i]; g.fillRect(x - 80 + i * 32, fy - 4, 32, 6); }
      g.strokeStyle = INK; g.lineWidth = 2; g.strokeRect(x - 80, fy - 4, 160, 6);
      g.strokeStyle = '#d8c79a'; g.lineWidth = 1; for (let i = 0; i < 12; i++) { g.beginPath(); g.moveTo(x - 82 - (i % 2), fy - 3 + i * 0.4); g.lineTo(x - 86, fy - 3 + i * 0.4); g.stroke(); }
      break;
    }
    case 'lamp': {
      box(g, x - 7, fy - 8, 14, 8, '#3a3f48'); g.fillStyle = 'rgba(255,140,60,0.85)'; g.beginPath(); g.moveTo(x - 6, fy - 8); g.lineTo(x - 3, fy - 38); g.lineTo(x + 3, fy - 38); g.lineTo(x + 6, fy - 8); g.closePath(); g.fill(); g.strokeStyle = INK; g.lineWidth = 2; g.stroke();
      g.fillStyle = '#ffd36b'; for (let i = 0; i < 3; i++) { const yy = fy - 14 - ((t * 6 + i * 9) % 22); g.beginPath(); g.arc(x + Math.sin(t + i) * 1.5, yy, 2.2, 0, 7); g.fill(); }
      box(g, x - 4, fy - 42, 8, 5, '#3a3f48');
      g.save(); g.globalCompositeOperation = 'lighter'; const gr = g.createRadialGradient(x, fy - 24, 2, x, fy - 24, 50); gr.addColorStop(0, 'rgba(255,140,60,0.35)'); gr.addColorStop(1, 'rgba(255,140,60,0)'); g.fillStyle = gr; g.fillRect(x - 50, fy - 74, 100, 100); g.restore();
      break;
    }
    case 'trophy': {
      const y = fy - 110; box(g, x - 16, y + 14, 32, 8, '#6b4c2e');
      g.fillStyle = '#2a2d33'; g.beginPath(); g.arc(x, y + 12, 13, Math.PI, 0); g.lineTo(x + 13, y + 14); g.lineTo(x - 13, y + 14); g.closePath(); g.fill(); g.strokeStyle = INK; g.lineWidth = 2; g.stroke();
      g.fillStyle = '#e2453c'; g.fillRect(x - 10, y + 6, 20, 4); g.strokeStyle = '#8c949c'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x - 4, y - 1); g.lineTo(x + 2, y + 5); g.stroke();
      break;
    }
    case 'lights': {
      const x0 = 8 * TILE, x1 = 30 * TILE, y = fy - 205;
      g.strokeStyle = '#2a2420'; g.lineWidth = 1.5; g.beginPath();
      for (let sx = x0; sx < x1; sx += 64) { g.moveTo(sx, y); g.quadraticCurveTo(sx + 32, y + 16, sx + 64, y); } g.stroke();
      for (let sx = x0 + 8; sx < x1; sx += 16) { const k = ((sx - x0) % 64) / 64, yy = y + Math.sin(k * Math.PI) * 8 + 4; const on = 0.6 + 0.4 * Math.sin(t * 2 + sx * 0.05);
        g.fillStyle = `rgba(255,${200 + ((sx / 16) % 3) * 15},120,${on})`; g.beginPath(); g.arc(sx, yy, 2.6, 0, 7); g.fill();
        g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = `rgba(255,200,120,${0.12 * on})`; g.beginPath(); g.arc(sx, yy, 9, 0, 7); g.fill(); g.restore(); }
      break;
    }
    case 'couch': {
      box(g, x - 44, fy - 34, 88, 20, '#7a3b2e'); box(g, x - 48, fy - 22, 96, 14, '#8f4636'); box(g, x - 52, fy - 30, 10, 22, '#6b3326'); box(g, x + 42, fy - 30, 10, 22, '#6b3326');
      g.fillStyle = '#2a1e12'; g.fillRect(x - 46, fy - 8, 5, 8); g.fillRect(x + 41, fy - 8, 5, 8);
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x - 6, fy - 20, 18, 4);
      break;
    }
    case 'arcade': {
      box(g, x - 18, fy - 86, 36, 86, '#2b2350', 3); g.fillStyle = '#e2453c'; g.fillRect(x - 15, fy - 82, 30, 9);
      g.fillStyle = '#0a1a24'; g.fillRect(x - 13, fy - 70, 26, 22);
      const fl = (Math.floor(t * 3) % 2); g.fillStyle = fl ? '#5dff7a' : '#7fe3ff'; g.fillRect(x - 9 + fl * 6, fy - 62, 5, 5); g.fillStyle = '#ffc83d'; g.fillRect(x + 4, fy - 56, 4, 4);
      box(g, x - 16, fy - 46, 32, 10, '#3a3170'); g.fillStyle = '#111'; g.fillRect(x - 9, fy - 50, 2, 6); g.fillStyle = '#e2453c'; g.beginPath(); g.arc(x - 8, fy - 51, 3, 0, 7); g.fill(); g.fillStyle = '#ffc83d'; g.beginPath(); g.arc(x + 6, fy - 41, 2.5, 0, 7); g.fill();
      g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = 'rgba(120,220,255,0.08)'; g.fillRect(x - 30, fy - 90, 60, 60); g.restore();
      break;
    }
    case 'tank': {
      box(g, x - 26, fy - 24, 52, 24, '#4a3a2a'); g.fillStyle = 'rgba(80,170,210,0.55)'; g.fillRect(x - 24, fy - 56, 48, 32); g.strokeStyle = INK; g.lineWidth = 2.5; g.strokeRect(x - 24, fy - 56, 48, 32);
      const fish = [['#ff8a2a', 0], ['#ffd36b', 2.1], ['#e2453c', 4.2]];
      for (const [c, ph] of fish) { const fx = x + Math.sin(t * 0.7 + ph) * 16, fyy = fy - 44 + Math.sin(t * 1.1 + ph) * 6, d = Math.cos(t * 0.7 + ph) >= 0 ? 1 : -1;
        g.fillStyle = c; g.beginPath(); g.ellipse(fx, fyy, 4.5, 2.6, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(fx - d * 4, fyy); g.lineTo(fx - d * 8, fyy - 3); g.lineTo(fx - d * 8, fyy + 3); g.closePath(); g.fill(); }
      g.fillStyle = '#56a85c'; g.fillRect(x + 14, fy - 36, 3, 12); g.fillRect(x - 18, fy - 32, 3, 8);
      break;
    }
    case 'neon': {
      const y = fy - 178, on = Math.sin(t * 17) > -0.92 ? 1 : 0.35;
      box(g, x - 58, y - 18, 116, 34, '#16121e', 2);
      g.save(); g.font = '700 18px Pop'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.shadowColor = `rgba(255,80,120,${0.9 * on})`; g.shadowBlur = 14; g.fillStyle = `rgba(255,120,150,${on})`; g.fillText('SAFE HOUSE', x, y);
      g.restore();
      g.save(); g.globalCompositeOperation = 'lighter'; const gr = g.createRadialGradient(x, y, 4, x, y, 90); gr.addColorStop(0, `rgba(255,80,120,${0.25 * on})`); gr.addColorStop(1, 'rgba(255,80,120,0)'); g.fillStyle = gr; g.fillRect(x - 90, y - 90, 180, 180); g.restore();
      break;
    }
    default: break;
  }
  g.restore();
}
