// The Overrun — frame renderer: backdrop, rooms, props, characters, enemies, light, effects and HUD.
import { TILE, VIEW_W, VIEW_H, VERSION_LABEL, ZOOM, diffOf } from './config.js';
import { T_SOLID } from './world.js';
import { CHAPTERS, ITEMS } from './chapters.js';
import { itemSprite, drawItem } from './itemart.js';
import { charDef } from './save.js';
import { campLevel, campValue, campCount, campRole, ROLE_NAME, HQ_STATIONS, HQ_FOLK_X, hqFolkPos, TUTORIAL, xpNeed, extRise, extDrive, boxKind, TRINKETS, searchTime, lureVel, BEAM, beamOf, droneLamp, beamBlock, lootLife } from './game.js';
import * as A from './art.js';
import { Look, LOOKS } from './look.js';
import { Pixel } from './pixel.js';
import { drawFigure, corpMark } from './figure.js';
import { paintKit } from './icons.js';
import { kitOf, rarityOf, kitItem } from './kit.js';
import { COOL, FUSE, blastR, LURE_COST as LURE_COST_R, JOBS as JOBS_REF, CHARGE_BASES, talkLife } from './game.js';
import { mapView, MAX_MARKS } from './mapview.js';
import { RANKS, rankIndex, rankProgress, ensureRep } from './ranks.js';
import { makeRagdoll, stepRagdoll, drawRagdoll, ragHead, ragPelvis } from './ragdoll.js';
import { DECOR, decorById, drawDecor } from './decor.js';
import { DEALERS, dealerById, PRISONERS, PRISON_LINES } from './dealers.js';
const CALM = matchMedia('(prefers-reduced-motion: reduce)');
const clamp01 = (v) => Math.max(0, Math.min(1, v));

const { INK } = A;
// v2.27: shorten a line to fit a width, ending it with an ellipsis
const fitTxt = (g, s, w) => { if (g.measureText(s).width <= w) return s; while (s.length > 4 && g.measureText(s + '…').width > w) s = s.slice(0, -1); return s.trimEnd() + '…'; };
const hexRGB = (h) => { const n = parseInt(h.slice(1), 16); return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`; };
// v2.50: "#rrggbb" + alpha -> "rgba(...)" for glows and tints (falls back to warm white)
const hexRGBA = (h, a) => (typeof h === 'string' && h[0] === '#' ? `rgba(${hexRGB(h.length === 4 ? '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3] : h)},${a})` : `rgba(241,236,224,${a})`);
const VW = VIEW_W, VH = VIEW_H, Z = ZOOM, WVW = VIEW_W / ZOOM, WVH = VIEW_H / ZOOM;

const FX_WORDS = new Set(['ACCESS GRANTED', 'BLOCK', 'GUARD BREAK']);
// v2.33: a short fingerprint of a level's areas and doors, to match a Tab map layout worked out ahead of time
export function mapSig(w) {
  let h = 2166136261; const add = (t) => { for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } };
  for (const r of w.rooms) add(`${r.id}:${r.gx},${r.gy},${r.w},${r.h};`);
  for (const p of w.portals || []) add(`${p.id}:${p.tx},${p.ty}>${p.to.tx},${p.to.ty};`);
  return h.toString(36);
}
const MAP_PRESETS = {
  // Free Roam (Enlinement City)
  '5mwm9f': {"CO":[0,0],"T1":[90,51],"T2":[90,51],"T3":[90,51],"T4":[90,51],"TP":[120,0],"M1":[420,-34],"M2":[420,-34],"M3":[420,-34],"M4":[420,-34],"H1":[411,34],"H2":[411,34],"H3":[411,34],"H5":[411,34],"Y1":[210,17],"Y3":[210,17],"Y4":[210,17],"Y2":[120,0],"PK":[501,85],"RM":[330,83],"S1":[381,85],"ST":[381,85],"H4":[364,51],"HS2":[347,68],"HS3":[317,119],"HS1":[407,68],"BS":[407,68]},
};
// v2.45: one colour per speaker for both popups: speech bubble outlines and bottom captions
const SPEAKER_COL = { me: '#5b9bd5', stan: '#e8a23a', chloe: '#b35ad0', friend: '#e8a23a', prisoner: '#5fc46a', trader: '#e6b8ff', korp: '#e2453c', enforcer: '#ff4a3a', drone: '#7fe3ff', tip: '#d9b860' };
export class Renderer {
  constructor(canvas, sv) {
    this.c = canvas; this.g = canvas.getContext('2d', { alpha: false });
    this.sv = sv;
    this.light = A.makeCanvas(VW / 2, VH / 2);
    this.lg = this.light.getContext('2d');
    this.vign = this.makeVignette();
    this.pl = A.makeCanvas(VW, VH); this.pr = A.makeCanvas(VW, VH);
    this.defer = null; this.later = null; this.rimC = '150,200,225';
    this.amb = [];
    this.lastTheme = null;
    this.roomLightCache = new Map();
    this.fpsT = 0; this.frames = 0; this.slowFrames = 0;
    this.q = 'high';
    this.banner = null;
    // v2.50: small scratch canvases for the soft bloom pass and a cache of glow sprites (made once, reused)
    this.bloomA = null; this.bloomB = null; this._orbs = null;
  }

  // v2.50: a soft round glow sprite for one "r,g,b" colour, cached. Drawn with 'lighter' for bloom, bokeh and sparks.
  orb(rgb) {
    const c = this._orbs || (this._orbs = new Map());
    let o = c.get(rgb);
    if (!o) {
      o = A.makeCanvas(64, 64); const og = o.getContext('2d');
      const gr = og.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, `rgba(${rgb},0.95)`); gr.addColorStop(0.35, `rgba(${rgb},0.45)`); gr.addColorStop(1, `rgba(${rgb},0)`);
      og.fillStyle = gr; og.fillRect(0, 0, 64, 64); c.set(rgb, o);
    }
    return o;
  }

  // v2.50: cheap bloom. The frame is shrunk twice (1/4 and 1/16) so the bright parts smear into soft light,
  // then both are added back on top. Four tiny drawImage calls, high quality only.
  bloomPass(g) {
    const A1 = this.bloomA || (this.bloomA = A.makeCanvas(VW >> 2, VH >> 2));
    const A2 = this.bloomB || (this.bloomB = A.makeCanvas(VW >> 4, VH >> 4));
    const g1 = A1.getContext('2d'), g2 = A2.getContext('2d');
    g1.globalCompositeOperation = 'copy'; g1.imageSmoothingEnabled = true; g1.drawImage(this.c, 0, 0, A1.width, A1.height);
    g2.globalCompositeOperation = 'copy'; g2.imageSmoothingEnabled = true; g2.drawImage(A1, 0, 0, A2.width, A2.height);
    g1.globalCompositeOperation = 'source-over'; g2.globalCompositeOperation = 'source-over';
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'lighter'; g.imageSmoothingEnabled = true;
    g.globalAlpha = 0.09; g.drawImage(A1, 0, 0, VW, VH);
    g.globalAlpha = 0.24; g.drawImage(A2, 0, 0, VW, VH);
    g.restore();
  }

  // v2.50: living sky: two slow aurora bands in the area's own colours, a breathing moon halo and twinkling stars.
  // Screen space, drawn over the backdrop and under the rooms, so only the open sky shows it.
  drawSkyLife(g, theme) {
    if (!theme || !theme.out) return;
    const t = this.t, rim = theme.rim || '170,210,230', glow = theme.glow || rim;
    g.save();
    g.globalCompositeOperation = 'lighter';
    const k1 = 0.5 + 0.5 * Math.sin(t * 0.11), py = VH * (0.14 + 0.05 * Math.sin(t * 0.07));
    const ag = g.createLinearGradient(0, py - 120, VW, py + 200);
    ag.addColorStop(0, `rgba(${glow},0)`); ag.addColorStop(0.3 + k1 * 0.18, `rgba(${glow},${0.045 + 0.035 * k1})`); ag.addColorStop(0.68, `rgba(${rim},${0.07 - 0.03 * k1})`); ag.addColorStop(1, `rgba(${rim},0)`);
    g.fillStyle = ag; g.fillRect(0, 0, VW, VH * 0.72);
    const k2 = 0.5 + 0.5 * Math.sin(t * 0.09 + 2.1);
    const bg = g.createLinearGradient(VW, VH * 0.08, 0, VH * 0.6);
    bg.addColorStop(0, `rgba(${rim},0)`); bg.addColorStop(0.28 + k2 * 0.2, `rgba(${rim},${0.03 + 0.035 * k2})`); bg.addColorStop(0.64, `rgba(${glow},${0.04 + 0.03 * (1 - k2)})`); bg.addColorStop(1, `rgba(${glow},0)`);
    g.fillStyle = bg; g.fillRect(0, 0, VW, VH * 0.62);
    const M = theme.moon;
    if (M) {
      const mx = M.x * VW, my = M.y * VH, mr = (M.r || 44), br = mr * (6 + 0.6 * Math.sin(t * 0.6));
      const mg = g.createRadialGradient(mx, my, mr * 0.7, mx, my, br);
      mg.addColorStop(0, `rgba(${rim},${0.1 + 0.05 * Math.sin(t * 0.6)})`); mg.addColorStop(1, `rgba(${rim},0)`);
      g.fillStyle = mg; g.fillRect(mx - br, my - br, br * 2, br * 2);
    }
    // twinkling stars in the open strip of sky above the far skyline
    for (let i = 0; i < 30; i++) {
      const x = (i * 211.7 + 37) % VW, y = ((i * 67.3 + 11) % 96) + 4;
      const tw = 0.5 + 0.5 * Math.sin(t * (1 + (i % 5) * 0.37) + i * 2.1);
      g.fillStyle = `rgba(225,238,255,${0.12 + 0.5 * tw * tw})`;
      g.beginPath(); g.arc(x, y, 0.55 + (i % 4) * 0.32, 0, 7); g.fill();
      if (i % 7 === 0 && tw > 0.72) { g.fillStyle = `rgba(235,245,255,${0.3 * tw})`; g.fillRect(x - 4, y - 0.4, 8, 0.8); g.fillRect(x - 0.4, y - 4, 0.8, 8); }
    }
    g.restore();
  }

  makeVignette() {
    const c = A.makeCanvas(VW, VH), g = c.getContext('2d');
    const vg = g.createRadialGradient(VW / 2, VH * 0.48, VH * 0.3, VW / 2, VH * 0.5, VH * 1.02);
    vg.addColorStop(0, 'rgba(0,2,8,0)'); vg.addColorStop(0.6, 'rgba(0,2,8,0.28)'); vg.addColorStop(1, 'rgba(0,2,8,0.74)');
    g.fillStyle = vg; g.fillRect(0, 0, VW, VH);
    return c;
  }

  quality() {
    const s = this.sv.settings.quality;
    if (s === 'low' || s === 'high') return s;
    return this.q;
  }

  // auto quality: drop to low if frames keep running long
  // v2.15: two steps down instead of one: first the rim-light second pass on figures goes, then the glows.
  // A frame counts as slow below about 50 FPS, and it checks every two seconds.
  perf(dt) {
    if (this.menuUp) return;
    this.fpsT += dt; this.frames++;
    if (dt > 1 / 50) this.slowFrames++;
    if (this.fpsT > 2) {
      this.fpsNow = Math.round(this.frames / this.fpsT);
      if (this.frames > 20 && this.slowFrames > this.frames * 0.3 && this.q === 'high') { if (!this.noRim) this.noRim = true; else this.q = 'low'; }
      this.fpsT = 0; this.frames = 0; this.slowFrames = 0;
    }
  }

  lightsFor(room) {
    let L = this.roomLightCache.get(room.id + room.gx);
    if (!L) { L = A.roomLights(room); this.roomLightCache.set(room.id + room.gx, L); }
    return L;
  }

  draw(game, dt) {
    this._tags = []; // v2.31: name tags placed this frame, so tags of people standing together stack instead of overlapping
    this.perf(dt); this._dt = dt;
    const g = this.g, q = this.quality();
    const w = game.world;
    const cam = { x: game.cam.x, y: game.cam.y }; this._cam = cam;
    if (game.shake > 0) { cam.x += (Math.random() - 0.5) * game.shake; cam.y += (Math.random() - 0.5) * game.shake; }
    cam.x = Math.round(cam.x * Z) / Z; cam.y = Math.round(cam.y * Z) / Z;
    const f = game.focusTarget();
    const room = w.roomAt(f.x, f.y) || game.curRoom || w.rooms[0];
    const theme = A.THEMES[room.theme] || A.THEMES.highway;
    this.t = game.time;

    // backdrop
    if (theme.out) A.drawBackdrop(g, room.theme, { x: cam.x * Z, y: cam.y * Z }, VW, VH, q);
    else { g.fillStyle = '#05060a'; g.fillRect(0, 0, VW, VH); }
    if (q === 'high' && theme.out) this.drawSkyLife(g, theme); // v2.50: aurora, moon halo and twinkling stars over the sky
    this.rimC = theme.rim || '150,200,225'; this.qNow = q;

    // rooms in view
    const vis = [];
    for (const r of w.rooms) {
      const rx = r.gx * TILE - cam.x, ry = r.gy * TILE - cam.y;
      if (rx > WVW || ry > WVH || rx + r.w * TILE < 0 || ry + r.h * TILE < 0) continue;
      vis.push(r);
      g.drawImage(A.roomCanvas(w, r, Z), Math.round(rx * Z), Math.round(ry * Z));
    }

    g.save();
    g.scale(Z, Z);
    g.translate(-cam.x, -cam.y);
    // additive glows from room lights (under the actors)
    if (q === 'high') {
      g.save(); g.globalCompositeOperation = 'lighter';
      for (const r of vis) for (const L of this.lightsFor(r)) {
        if (L.bay || L.x + L.r < cam.x || L.x - L.r > cam.x + WVW || L.y + L.r < cam.y || L.y - L.r > cam.y + WVH + 230) continue;
        const fk = this.flick(L);
        this.glow(g, L.x, L.y, L.r, L.c, L.a * 0.55 * fk);
        if (L.cone) {
          const len = 230, gr = g.createLinearGradient(0, L.y, 0, L.y + len);
          gr.addColorStop(0, L.c + (0.34 * fk) + ')'); gr.addColorStop(1, L.c + '0)');
          g.fillStyle = gr; g.beginPath(); g.moveTo(L.x - 7, L.y); g.lineTo(L.x - 80, L.y + len); g.lineTo(L.x + 80, L.y + len); g.lineTo(L.x + 7, L.y); g.fill();
          this.glow(g, L.x, L.y + 2, 18, 'rgba(255,250,225,', 0.9 * fk);
        }
      }
      g.restore();
    }
    // v2.53: the Night Ink look: wet ground under the lights
    const look = this.look || (this.look = new Look()), nl = q !== 'off' && look.on(room.theme, game);
    let nlL = null;
    this._ui = nl ? [] : null;
    if (nl) { look.takeFx(game); look.step(dt, w); nlL = []; for (const r of vis) for (const L of this.lightsFor(r)) if (!L.bay) nlL.push(L); if (LOOKS[room.theme].wet) look.reflections(g, game, cam, nlL, this.t); }
    // v2.25: what is off screen is not drawn (people, drones, props): Free Roam used to draw 50 people a frame
    this.vw = { x0: cam.x, y0: cam.y, x1: cam.x + WVW, y1: cam.y + WVH }; this._cullFig = true;
    this.propsPass(g, game, cam, q);
    if (game.R && !nl) this.drawCollectibles(g, game, cam);
    this.scorches(g, game);
    // v2.57: the pixel look draws people on their own layer, so they can be outlined
    const px = this.px || (this.px = new Pixel()), pxOn = px.on(game.sv);
    if (pxOn) { const nr = this.noRim; this.noRim = 'px'; this._mainG = g; this.drawActors(px.begin(cam, Z), game); this._mainG = null; this.noRim = nr; px.blit(g); } else this.drawActors(g, game);
    this._cullFig = false;
    this.drawProjectiles(g, game);
    this.drawParticles(g, game);
    this.drawSmoke(g, game);
    g.restore();
    if (nl && !(typeof window !== 'undefined' && window.__nlNoLight)) look.light(g, game, cam, nlL, (L) => this.flick(L), theme, room.theme, room.dark || 0, q === 'high');

    // darkness
    const dark = room.dark || 0;
    if (dark > 0 && q !== 'off') this.drawDarkness(game, cam, vis, dark);

    // effects above darkness
    g.save(); g.scale(Z, Z); g.translate(-cam.x, -cam.y);
    // v2.2: no comic sound words on hits; only real messages keep their text, everything else is a clean impact ring
    // v2.53: in the Night Ink look, things you can pick up or use are drawn after the light pass, so they never sink into the dark
    if (nl && game.R) { const l0 = this.later, d0 = this.defer; this.later = null; this.defer = null; this.drawCollectibles(g, game, cam); for (const fn of this._ui || []) fn(g); this._ui = null; this.later = l0; this.defer = d0; }
    this.drawReviveFx(g, game);
    for (const fx of game.fx) { if (fx.text === 'Guard break') A.guardBreak(g, fx.x, fx.y, fx.t, fx.life || 1, fx.sx, fx.sy); else if (FX_WORDS.has(fx.text)) A.starburst(g, fx.text, fx.x, fx.y, fx.c, fx.t, fx.rot); else this.impact(g, fx); }
    g.restore();

    // ambience particles, drifting fog and a blurred foreground, all in screen space
    this.drawAmbience(g, theme, dt, cam, q);
    if (nl) look.rain(g, game, cam, dt, q, room.theme);
    if (q === 'high') this.drawFog(g, room.theme, cam, theme.out);
    // colour grade + bloom + vignette
    if (theme.amb && q === 'high') { g.save(); g.globalCompositeOperation = 'soft-light'; g.globalAlpha = 0.32; g.fillStyle = theme.amb; g.fillRect(0, 0, VW, VH); g.restore(); }
    if (q === 'high') this.bloomPass(g); // v2.50: glow from the bright parts of the world (lights, beams, sparks) before the vignette
    g.drawImage(this.vign, 0, 0);
    if (pxOn) px.compose(g); // v2.57: set the world in chunky pixels; words and the HUD stay sharp on top
    // v2.23: the old full-screen red flash (tied to invulnerability) is gone; a soft edge glow on real hits is drawn with the HUD

    // name tags and the hint card sit above the fog so they stay crisp
    g.save(); g.scale(Z, Z); g.translate(-cam.x, -cam.y); this.drawLabels(g, game); this.drawAlerts(g, game); this.drawDmg(g, game); this.drawTalk(g, game); g.restore();
    this.drawHUD(g, game, room);
    // v2.26: a friendly spar in the HQ: the score sits at the top, first to 3
    if (game.spar && game.scene === 'hq') {
      const S = game.spar, nm = (id) => (id === game.me.pid ? 'You' : ((game.roster.get(id) || {}).name || '?')).slice(0, 12);
      const txt = `${nm(S.a)}  ${S.sa} : ${S.sb}  ${nm(S.b)}`;
      g.save(); g.font = '800 20px Pop'; const tw = g.measureText(txt).width + 40; g.fillStyle = 'rgba(7,8,11,0.82)'; g.fillRect(VW / 2 - tw / 2, 58, tw, 46); g.fillStyle = '#ffc83d'; g.fillRect(VW / 2 - tw / 2, 58, tw, 3);
      g.fillStyle = '#f4ead6'; g.textAlign = 'center'; g.fillText(txt, VW / 2, 86); g.font = '700 10px PopT'; g.fillStyle = 'rgba(244,234,214,0.6)'; g.fillText('SPAR · FIRST TO 3 · NOTHING LOST', VW / 2, 99); g.restore();
    }
    if (game.me.ext) this.drawExtractCard(g, game, game.me.ext);
    if (game.mapOpen) this.drawMap(g, game);
    // v2.9: chapters open with their cutscene, so only Free Roam and the player Enforcer get the briefing card
    if (game.R && game.R.introT > 0 && (game.R.free || game.me.isDiboy)) this.drawIntro(g, game);
    this.drawShutter(g, game);
    // v2.57: an optional frame-rate readout (Settings), which also says how the pixel look is being drawn
    if (this.sv && this.sv.settings && this.sv.settings.fps === 'on') {
      const how = !pxOn ? 'Smooth look' : px.gl ? 'Pixel look: graphics card' : 'Pixel look: basic';
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.font = '700 12px PopT'; g.textAlign = 'right'; g.fillStyle = 'rgba(7,8,11,0.75)'; g.fillRect(VW - 178, 22, 170, 34);
      g.fillStyle = (this.fpsNow || 60) >= 55 ? '#8fe39a' : (this.fpsNow || 60) >= 40 ? '#ffd36b' : '#ff7a6b'; g.fillText(`${this.fpsNow || '...'} FPS`, VW - 14, 36);
      g.fillStyle = 'rgba(244,234,214,0.8)'; g.fillText(how, VW - 14, 51); g.restore();
    }
  }

  // a shutter between places: two dark slabs with a bright edge slide apart when the scene changes
  drawShutter(g, game) {
    const key = game.scene + ':' + (game.R ? game.R.cfg && game.R.cfg.chapter : 0);
    if (this.shutKey !== key || game.wantShutter) { if (this.shutKey !== undefined || game.wantShutter) this.shutT = 0; this.shutKey = key; game.wantShutter = false; }
    if (this.shutT == null) return;
    this.shutT += 1 / 60;
    const u = this.shutT / 0.85;
    if (u >= 1) { this.shutT = null; return; }
    const hold = 0.3, k = u < hold ? 0 : (u - hold) / (1 - hold);
    const e = 1 - Math.pow(1 - k, 3);
    const off = e * (VW / 2 + 40);
    g.save();
    const slab = (dir) => {
      g.save(); g.translate(VW / 2 + dir * off, 0);
      g.beginPath();
      if (dir < 0) { g.moveTo(-VW, 0); g.lineTo(30, 0); g.lineTo(-30, VH); g.lineTo(-VW, VH); }
      else { g.moveTo(30, 0); g.lineTo(VW, 0); g.lineTo(VW, VH); g.lineTo(-30, VH); }
      g.closePath();
      // v2.50: a deep gradient on each slab, and a hot glowing edge that trails soft light into the film
      if (!this._shutGrad) { const sg = g.createLinearGradient(0, 0, 0, VH); sg.addColorStop(0, '#15101f'); sg.addColorStop(0.5, '#0b0812'); sg.addColorStop(1, '#07050c'); this._shutGrad = sg; }
      g.fillStyle = this._shutGrad; g.fill();
      g.save(); g.globalCompositeOperation = 'lighter';
      g.strokeStyle = 'rgba(255,200,61,0.16)'; g.lineWidth = 16; g.beginPath(); g.moveTo(30, 0); g.lineTo(-30, VH); g.stroke();
      g.restore();
      g.strokeStyle = '#ffd257'; g.lineWidth = 4; g.shadowColor = '#ffb020'; g.shadowBlur = 14; g.beginPath(); g.moveTo(30, 0); g.lineTo(-30, VH); g.stroke(); g.shadowBlur = 0;
      g.restore();
    };
    slab(-1); slab(1);
    if (u < hold + 0.1) {
      g.globalAlpha = 1 - Math.max(0, (u - hold) / 0.1);
      g.save(); g.globalCompositeOperation = 'lighter'; this.glow(g, VW / 2, VH / 2 + 4, 250, 'rgba(255,200,61,', 0.16); g.restore();
      g.font = '700 33px Cond'; g.textAlign = 'center'; g.fillStyle = '#fff3d6'; g.shadowColor = 'rgba(255,190,70,0.8)'; g.shadowBlur = 18;
      g.fillText(game.scene === 'hq' ? 'MY HQ' : game.R ? (game.R.free ? 'FREE ROAM' : 'CHAPTER ' + game.R.ch.n) : '', VW / 2, VH / 2 + 14);
      g.shadowBlur = 0;
    }
    g.restore();
  }

  flick(L) { return L.flick ? 1 - L.flick * (0.5 + 0.5 * Math.sin(this.t * 17 + L.x) * Math.sin(this.t * 7.3 + L.y)) : 1; }

  glow(g, x, y, r, c, a) {
    if (this.defer) { this.defer.push([x, y, r, c, a]); return; }
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, c + a + ')'); gr.addColorStop(1, c + '0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // a small status light that stays bright after the props are darkened
  led(g, x, y, r, col) {
    const draw = (gg) => { gg.save(); gg.globalCompositeOperation = 'lighter'; this.glow(gg, x, y, r * 4, 'rgba(' + hexRGB(col) + ',', 0.55); gg.restore(); gg.fillStyle = col; gg.beginPath(); gg.arc(x, y, r, 0, 7); gg.fill(); };
    if (this.later) this.later.push(draw); else draw(g);
  }
  // draw now, or after the props layer is composited if we are inside it
  after(g, fn) { if (this.later) this.later.push(fn); else fn(g); }
  // v2.53: labels on things you use are drawn after the Night Ink light pass, so they stay bright
  afterUI(g, fn) { if (this._ui) this._ui.push(fn); else this.after(g, fn); }

  // props are drawn on their own layer, darkened into night silhouettes and edged with moonlight
  propsPass(g, game, cam, q) {
    const L = this.pl, lg = L.getContext('2d');
    lg.setTransform(1, 0, 0, 1, 0, 0); lg.globalCompositeOperation = 'source-over'; lg.globalAlpha = 1; lg.clearRect(0, 0, VW, VH);
    lg.setTransform(Z, 0, 0, Z, -cam.x * Z, -cam.y * Z);
    lg.lineJoin = 'round'; lg.lineCap = 'round';
    this.defer = []; this.later = [];
    if (game.scene === 'hq') { this.drawHQProps(lg, game); this.drawHQFolk(lg, game); }
    if (game.R) this.drawRoundProps(lg, game, cam);
    const E = game.enemies, t = this.t;
    if (E) for (const d of E.drones) {
      // v2.22: a destroyed drone drops out of the air, bounces, rolls to a stop and smokes where it lies
      if (d.dead) {
        if (!d._wr) d._wr = { x: d.rx, y: d.ry, vx: (Math.random() - 0.5) * 140, vy: -90, r: 0, vr: (Math.random() - 0.5) * 10, rest: 0, lt: t };
        const W = d._wr, n = Math.min(4, Math.round((t - W.lt) * 60)); if (n > 0) W.lt = t;
        for (let i = 0; i < n && !W.rest; i++) {
          const dt = 1 / 60; W.vy += 1300 * dt; W.x += W.vx * dt; W.y += W.vy * dt; W.r += W.vr * dt;
          const gy = game.world.groundBelow(W.x, W.y - 12); const fl = gy != null ? gy - 9 : null;
          if (fl != null && W.y >= fl) { W.y = fl; if (W.vy > 140) { W.vy *= -0.34; W.vx *= 0.7; W.vr = W.vx / 9; this.addShake && this.addShake(1, W.x, W.y); } else { W.vy = 0; W.vx *= 0.9; W.vr = W.vx / 9; if (Math.abs(W.vx) < 6) { W.rest = 1; W.r = Math.round(W.r / Math.PI) * Math.PI; } } }
          if (game.world.solidAt(Math.floor(W.x / TILE), Math.floor((W.y - 4) / TILE))) { W.vx *= -0.4; W.x += W.vx * dt * 2; }
        }
        lg.save(); lg.translate(W.x, W.y); lg.rotate(W.r); lg.globalAlpha = 0.85; A.drawDroneShape(lg, 0, 0, 0, false, d.baby ? 0.6 : 1, true, d.kind, null); lg.restore(); this.smokePuff(lg, W.x, W.y - 10, t); continue;
      }
      if (d._wr) d._wr = null;
      // v2.22: armour plates come off as it takes hits, and the plate that came off tumbles down
      const arm = d.mhp ? Math.max(0, Math.min(1, d.hp / d.mhp)) : 1;
      if (d._hp0 != null && d.hp < d._hp0) { const n = A.DRONE_PLATES.length, k0 = Math.ceil(d._hp0 / d.mhp * n - 0.001), k1 = Math.ceil(arm * n - 0.001); for (let i = k1; i < k0; i++) this.addDebris(d.rx + A.DRONE_PLATES[i][0] * 1.1, d.ry + A.DRONE_PLATES[i][1] * 1.1, '#5c6670', A.DRONE_PLATES[i][2] * 1.1, A.DRONE_PLATES[i][3] * 1.1); }
      d._hp0 = d.hp;
      if (!this.inView(d.rx, d.ry, 80, 260)) continue; // its spotlight cone reaches far below it
      A.drawDroneShape(lg, d.rx, d.ry, t + d.id, d.alert, d.baby ? 0.62 : d.kind === 'snitch' ? 0.95 : 1.1, false, d.kind, arm);
      // v2.24: a damaged drone sparks and smokes, worse with every plate it has lost
      if (arm < 1) this.hurtFx(d.rx, d.ry, A.DRONE_PLATES.length - Math.ceil(arm * A.DRONE_PLATES.length - 0.001), A.DRONE_PLATES.length, 'd' + d.id);
      const ec = d.alert ? '#ff3a24' : '#ff9a4a';
      this.glow(lg, d.rx, d.ry + 2.2, d.alert ? 22 : 14, d.alert ? 'rgba(255,50,30,' : 'rgba(255,150,70,', 0.8);
      this.later.push((gg) => { gg.fillStyle = ec; gg.beginPath(); gg.arc(d.rx, d.ry + 2.2, 3.4, 0, 7); gg.fill(); gg.fillStyle = '#fff'; gg.beginPath(); gg.arc(d.rx - 1, d.ry + 1.2, 1.1, 0, 7); gg.fill(); });
      if (d.fl > 0) this.later.push((gg) => { gg.save(); gg.globalCompositeOperation = 'lighter'; this.glow(gg, d.rx, d.ry, 34, 'rgba(255,245,220,', 0.9); gg.restore(); });
      if (d.mhp && d.hp < d.mhp && d.hp > 0) this.later.push((gg) => this.pips(gg, d.rx, d.ry - 26, d.hp, d.mhp));
    }
    this.drawDebris(lg, game);
    this.drawHurtFx(lg);
    // v2.24: your map markers stand in the world as tall light pins
    if (game.R && game.R.marks) for (const mk of game.R.marks) { if (game.muted && game.muted.has(mk.pid)) continue; const mine = (mk.pid ?? game.me.pid) === game.me.pid, mc = mine ? '#ff6fb5' : '#7fe3ff'; const gy = game.world.groundBelow ? game.world.groundBelow(mk.x, mk.y - 8) : null, yb = gy != null && gy - mk.y < 6 * TILE ? gy : mk.y; this.later.push((gg) => { gg.fillStyle = mine ? 'rgba(255,111,181,0.16)' : 'rgba(127,227,255,0.16)'; gg.fillRect(mk.x - 1.5, yb - 90, 3, 90); this.mapPin(gg, mk.x, yb - 60 + Math.sin(t * 3 + mk.n) * 3, mk.n, 1.3, mc); }); }
    // v2.26: pings: a ring on the spot and a small tag saying what it is, for a few seconds
    for (const pg of game.pings || []) { const a = Math.max(0, Math.min(1, (5 - pg.t) / 1)), k = (pg.t * 1.4) % 1, who = pg.pid === game.me.pid ? 'You' : ((game.players.get(pg.pid) || {}).name || 'Team'), lab = { soldier: 'Soldier', drone: 'Drone', loot: 'Loot', item: 'Part', exit: 'Exit', here: 'Here' }[pg.kind] || 'Here';
      this.later.push((gg) => { gg.save(); gg.globalAlpha = a; gg.strokeStyle = '#ffec8c'; gg.lineWidth = 2; gg.beginPath(); gg.ellipse(pg.x, pg.y, 10 + k * 26, (10 + k * 26) * 0.45, 0, 0, 7); gg.globalAlpha = a * (1 - k); gg.stroke(); gg.globalAlpha = a;
        gg.font = '700 10px PopT'; const txt = `${who}: ${lab}`, tw = gg.measureText(txt).width + 12, ly = pg.y - (pg.kind === 'here' ? 24 : 0); /* v2.30: a ping on the floor puts its tag above the head, not over the body */ gg.fillStyle = 'rgba(7,8,11,0.8)'; gg.fillRect(pg.x - tw / 2, ly - 46 - (pg.kind === 'here' ? 22 : 0), tw, 15); gg.fillStyle = '#ffec8c'; gg.textAlign = 'center'; gg.fillText(txt, pg.x, ly - 35 - (pg.kind === 'here' ? 22 : 0)); gg.beginPath(); const ty = ly - 31 - (pg.kind === 'here' ? 22 : 0); gg.moveTo(pg.x - 4, ty); gg.lineTo(pg.x + 4, ty); gg.lineTo(pg.x, ty + 5); gg.fill(); gg.restore(); }); }
    const defer = this.defer, later = this.later;
    this.defer = null; this.later = null;
    lg.setTransform(1, 0, 0, 1, 0, 0);
    const rim = q === 'high';
    if (rim) {
      const rg = this.pr.getContext('2d');
      rg.globalCompositeOperation = 'source-over'; rg.clearRect(0, 0, VW, VH); rg.drawImage(L, 0, 0);
      rg.globalCompositeOperation = 'source-in'; rg.fillStyle = `rgba(${this.rimC},0.8)`; rg.fillRect(0, 0, VW, VH);
      rg.globalCompositeOperation = 'source-over';
    }
    lg.globalCompositeOperation = 'source-atop'; lg.fillStyle = 'rgba(7,10,18,0.64)'; lg.fillRect(0, 0, VW, VH); lg.globalCompositeOperation = 'source-over';
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
    // v2.29: whole-pixel offsets: a copy at a fraction of a pixel is several times slower on software canvases
    if (rim) g.drawImage(this.pr, 2, -2);
    g.drawImage(L, 0, 0);
    g.restore();
    if (defer.length) { g.save(); g.globalCompositeOperation = 'lighter'; for (const d of defer) this.glow(g, ...d); g.restore(); }
    for (const f of later) f(g);
  }

  // a character at night: dark body, glowing eyes, with a thin moonlit copy behind for the edge light
  inView(x, y, px = 60, py = px) { const V = this.vw; return !V || (x > V.x0 - px && x < V.x1 + px && y > V.y0 - py && y < V.y1 + py); }

  fig(g, x, feet, look, st, cd) {
    if (this._cullFig && !this.inView(x, feet - 30, 70, 90)) return;
    // the rim light is a second full pass, so only the people you care about get it (not every soldier in a crowd)
    if (this.qNow === 'high' && !this.noRim && !(st.alpha < 1) && (!st.soldier || st.boss)) drawFigure(g, x + 1.3, feet - 1.2, look, { ...st, sil: { body: `rgba(${this.rimC},0.72)`, eye: '#fff', glow: 'rgba(0,0,0,' }, noShadow: true }, cd);
    drawFigure(g, x, feet, look, { ...st, pix: this.noRim === 'px', night: (st.soldier ? 0.42 : st.red ? 0.72 : 0.5) * (this.noRim === 'px' ? 0.3 : 1) }, cd);
  }

  // v2.29: the second fog band, scaled once instead of every frame
  fog7(theme, F) { const c = (this._fog7 = this._fog7 || {}); if (!c[theme]) { const k = A.makeCanvas(F.width, Math.round(F.height * 0.7)); k.getContext('2d').drawImage(F, 0, 0, k.width, k.height); c[theme] = k; } return c[theme]; }
  fgBands(theme, FG) {
    const c = (this._fgb = this._fgb || {}); if (c[theme]) return c[theme];
    const TH = 140, BH = 150, top = A.makeCanvas(FG.width, TH), bot = A.makeCanvas(FG.width, BH);
    top.getContext('2d').drawImage(FG, 0, 0, FG.width, TH, 0, 0, FG.width, TH);
    bot.getContext('2d').drawImage(FG, 0, FG.height - BH, FG.width, BH, 0, 0, FG.width, BH);
    return (c[theme] = { top, bot, botY: FG.height - BH });
  }
  // two drifting fog bands near the floor and a soft dark foreground strip
  drawFog(g, theme, cam, out) {
    const F = A.fogStrip(theme), W = F.width, t = this.t;
    g.save();
    g.globalAlpha = out ? 0.85 : 0.35;
    let ox = -((cam.x * Z * 0.55 + t * 14) % W); if (ox > 0) ox -= W;
    ox = Math.round(ox); for (let x = ox; x < VW; x += W) g.drawImage(F, x, VH - F.height + 20);
    g.globalAlpha = out ? 0.6 : 0.25;
    ox = -((cam.x * Z * 0.9 + t * 26 + 400) % W); if (ox > 0) ox -= W;
    const F7 = this.fog7(theme, F); ox = Math.round(ox); for (let x = ox; x < VW; x += W) g.drawImage(F7, x, VH - F7.height);
    g.globalAlpha = 0.9;
    const FG = A.foregroundStrip(theme, VH), FW = FG.width;
    ox = -((cam.x * Z * 1.25) % FW); if (ox > 0) ox -= FW;
    // v2.29: the foreground strip is empty in the middle, so only its top and bottom bands are drawn
    const FB = this.fgBands(theme, FG); ox = Math.round(ox); for (let x = ox; x < VW; x += FW) { g.drawImage(FB.top, x, 0); g.drawImage(FB.bot, x, FB.botY); }
    g.restore();
  }

  // ------------------------------------------------------------ darkness with light holes
  drawDarkness(game, cam, vis, dark) {
    const lg = this.lg, S = 0.5;
    lg.globalCompositeOperation = 'source-over';
    lg.clearRect(0, 0, VW * S, VH * S);
    lg.fillStyle = `rgba(6,4,14,${Math.min(0.94, dark + 0.1)})`; lg.fillRect(0, 0, VW * S, VH * S);
    lg.globalCompositeOperation = 'destination-out';
    const hole = (x, y, r, a = 1) => {
      const sx = (x - cam.x) * S * Z, sy = (y - cam.y) * S * Z, sr = r * S * Z;
      const gr = lg.createRadialGradient(sx, sy, 0, sx, sy, sr);
      gr.addColorStop(0, `rgba(0,0,0,${a})`); gr.addColorStop(0.6, `rgba(0,0,0,${a * 0.6})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
      lg.fillStyle = gr; lg.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
    };
    const b = game.me.body;
    hole(b.x + b.w / 2, b.y + b.h / 2, game.me.isDiboy ? 260 : 190, 1);
    for (const p of game.players.values()) if (p.seen && !p.out && !p.es) hole(p.rx + p.w / 2, p.ry + p.h / 2, 130, 0.8);
    // v2.28: only lights whose glow reaches the screen cut a hole
    for (const r of vis) for (const L of this.lightsFor(r)) { const R1 = L.r * 1.1; if (L.x + R1 < cam.x || L.x - R1 > cam.x + WVW || L.y + R1 < cam.y || L.y - R1 > cam.y + WVH) continue; hole(L.x, L.y, R1, 0.85 * this.flick(L)); }
    const E = game.enemies;
    if (E) {
      for (const d of E.drones) if (!d.dead) { const P = this.beamPoly(game.world, d); if (P.on) this.beamHole(lg, P, cam, S * Z); hole(d.rx, d.ry, 60, 0.7); }
      if (E.enf && game.R && game.R.released) hole(E.enf.rx + 14, E.enf.ry + 14, 50, 0.5);
      for (const p of E.proj) hole(p.x, p.y, 40, 0.6);
    }
    if (game.R) {
      for (const it of game.R.items) if (!it.carrier) hole(it.x, it.y - 14, 60, 0.6);
      if (game.R.exitOpen) { const e = game.R.exit; hole((e.gx + e.w / 2) * TILE, (e.gy + e.h / 2) * TILE, 140, 0.8); }
    }
    for (const fx of game.fx) hole(fx.x, fx.y, 70, 0.5);
    const X = game.me.ext;
    if (X && X.t < 3.4) { if (X.mode === 'drive') hole(X.cx, X.feet - 30, 190, 0.9); else for (let k = 0; k < 4; k++) hole(X.x, X.feet - 40 - k * 110 - extRise(X.t) * 0.6, 120, 0.85); }
    this.g.drawImage(this.light, 0, 0, VW, VH);
  }

  // v2.33: a drone's searchlight as a fan of rays from its lamp, each stopped by the first solid tile it meets
  // (walls, floors, ceilings, buses and buildings), so light never shows through anything. Worked out once per frame.
  beamPoly(w, d) {
    if (d._bp && d._bp.t === this.t) return d._bp;
    const L = droneLamp(d, true), al = d.alert > 0, B = beamOf(d), ang = al ? d.ba || 0 : 0;
    const P = { t: this.t, x: L.x, y: L.y, al, pts: [], on: false, hit: null };
    const cam = this._cam; if (cam && (L.x < cam.x - B.len || L.x > cam.x + WVW + B.len || L.y > cam.y + WVH + 40 || L.y < cam.y - B.len)) { d._bp = P; return P; }
    if (beamBlock(w, Math.floor(L.x / TILE), Math.floor(L.y / TILE))) { d._bp = P; return P; }
    const N = 30;
    for (let i = 0; i <= N; i++) {
      const a = ang - B.half + (2 * B.half * i) / N, dx = Math.sin(a), dy = Math.cos(a);
      let r = 0; const stepL = 6;
      while (r < B.len) { const nr = r + stepL; if (beamBlock(w, Math.floor((L.x + dx * nr) / TILE), Math.floor((L.y + dy * nr) / TILE))) break; r = nr; }
      // finish the ray right on the tile edge it hit
      if (r < B.len) { let lo = r, hi = r + stepL; for (let k = 0; k < 3; k++) { const m = (lo + hi) / 2; if (beamBlock(w, Math.floor((L.x + dx * m) / TILE), Math.floor((L.y + dy * m) / TILE))) hi = m; else lo = m; } r = lo; }
      P.pts.push([L.x + dx * r, L.y + dy * r, r < B.len - 1]);
      if (i === N / 2 && r < B.len - 1) P.hit = { x: L.x + dx * r, y: L.y + dy * r };
    }
    P.on = true; P.len = B.len; d._bp = P; return P;
  }
  beamPath(g, P, ox = 0, oy = 0, k = 1) { g.beginPath(); g.moveTo((P.x - ox) * k, (P.y - oy) * k); for (const [x, y] of P.pts) g.lineTo((x - ox) * k, (y - oy) * k); g.closePath(); }
  // the lit fan cuts through the darkness layer too, with the same shape
  beamHole(lg, P, cam, k) {
    const gr = lg.createRadialGradient((P.x - cam.x) * k, (P.y - cam.y) * k, 0, (P.x - cam.x) * k, (P.y - cam.y) * k, P.len * k);
    gr.addColorStop(0, 'rgba(0,0,0,0.95)'); gr.addColorStop(0.7, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    lg.fillStyle = gr; this.beamPath(lg, P, cam.x, cam.y, k); lg.fill();
  }
  // the beam itself: a soft fan, a brighter core, scan lines sweeping down it, dust in the light and a pool where it lands.
  // Calm: cool white-blue. Alerted: red, swung onto you and flickering.
  beamDraw(g, P, d, t) {
    const al = P.al, c = al ? '255,70,52' : '150,215,255', fl = al ? 0.85 + 0.15 * Math.sin(t * 31 + d.id) : 1;
    g.save(); g.globalCompositeOperation = 'lighter';
    const gr = g.createRadialGradient(P.x, P.y, 2, P.x, P.y, P.len);
    gr.addColorStop(0, `rgba(${c},${0.36 * fl})`); gr.addColorStop(0.45, `rgba(${c},${0.13 * fl})`); gr.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = gr; this.beamPath(g, P); g.fill();
    // core: a narrower, brighter fan down the middle
    { const n = P.pts.length, a = Math.floor(n * 0.36), b = Math.ceil(n * 0.64); const cg = g.createRadialGradient(P.x, P.y, 2, P.x, P.y, P.len * 0.85); cg.addColorStop(0, `rgba(${c},${0.3 * fl})`); cg.addColorStop(1, `rgba(${c},0)`); g.fillStyle = cg; g.beginPath(); g.moveTo(P.x, P.y); for (let i = a; i <= b; i++) g.lineTo(P.pts[i][0], P.pts[i][1]); g.closePath(); g.fill(); }
    // scan lines: thin arcs moving out from the lamp, only across the rays that reach that far (so they stop at walls too)
    g.lineWidth = 1.2;
    for (let k = 0; k < 3; k++) {
      const f = ((t * (al ? 0.9 : 0.45) + k / 3) % 1), r = 20 + f * (P.len - 20); g.strokeStyle = `rgba(${c},${0.22 * (1 - f) * fl})`; g.beginPath(); let pen = false;
      for (const [ex, ey] of P.pts) { const L = Math.hypot(ex - P.x, ey - P.y); if (L < r) { pen = false; continue; } const x = P.x + (ex - P.x) * r / L, y = P.y + (ey - P.y) * r / L; if (pen) g.lineTo(x, y); else { g.moveTo(x, y); pen = true; } }
      g.stroke();
    }
    // dust drifting in the light
    g.fillStyle = `rgba(${c},0.5)`;
    for (let k = 0; k < 9; k++) { const u = ((k * 0.618 + t * 0.05) % 1), v = ((k * 0.377 + t * (0.03 + k * 0.004)) % 1); const i = Math.min(P.pts.length - 1, Math.floor(u * P.pts.length)); const [ex, ey] = P.pts[i]; const x = P.x + (ex - P.x) * v, y = P.y + (ey - P.y) * v; g.globalAlpha = 0.25 + 0.5 * Math.sin((t * 1.3 + k) * 2) ** 2; g.fillRect(x, y, 1.6, 1.6); }
    // where the light lands: a bright pool along the edge it hits
    g.globalAlpha = 1;
    for (let i = 1; i < P.pts.length; i++) { const p0 = P.pts[i - 1], p1 = P.pts[i]; if (!p0[2] || !p1[2]) continue; const dd = Math.hypot(p1[0] - P.x, p1[1] - P.y), a = Math.max(0, 1 - dd / P.len) * (al ? 0.55 : 0.4) * fl; g.strokeStyle = `rgba(${c},${a})`; g.lineWidth = 2.2; g.beginPath(); g.moveTo(p0[0], p0[1]); g.lineTo(p1[0], p1[1]); g.stroke(); }
    if (P.hit) { const dd = Math.hypot(P.hit.x - P.x, P.hit.y - P.y), a = Math.max(0, 1 - dd / P.len) * 0.5 * fl; const pg = g.createRadialGradient(P.hit.x, P.hit.y, 0, P.hit.x, P.hit.y, 34); pg.addColorStop(0, `rgba(${c},${a})`); pg.addColorStop(1, `rgba(${c},0)`); g.fillStyle = pg; g.fillRect(P.hit.x - 34, P.hit.y - 34, 68, 68); }
    // the lamp's lens
    const lg2 = g.createRadialGradient(P.x, P.y, 0, P.x, P.y, 14); lg2.addColorStop(0, `rgba(${al ? '255,190,170' : '230,248,255'},${0.9 * fl})`); lg2.addColorStop(0.35, `rgba(${c},${0.45 * fl})`); lg2.addColorStop(1, `rgba(${c},0)`); g.fillStyle = lg2; g.fillRect(P.x - 14, P.y - 14, 28, 28);
    g.restore();
  }
  cone(g, x, y, S, alert) {
    const len = 320 * S, spread = 130 * S;
    const gr = g.createLinearGradient(0, y, 0, y + len);
    gr.addColorStop(0, 'rgba(0,0,0,0.95)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(x - 4, y + 6 * S); g.lineTo(x - spread, y + len); g.lineTo(x + spread, y + len); g.lineTo(x + 4, y + 6 * S); g.fill();
  }

  // ------------------------------------------------------------ HQ
  // v2.12: a small drawing for each trinket
  trinketIcon(g, i, x, y, s = 1) {
    const it = TRINKETS[i]; if (!it) return;
    g.save(); g.translate(x, y); g.scale(s, s); g.strokeStyle = INK; g.lineWidth = 1.6; g.fillStyle = it.col;
    const P = (f) => { g.beginPath(); f(); g.fill(); g.stroke(); };
    switch (it.id) {
      case 'duck': P(() => g.ellipse(0, 2, 8, 5, 0, 0, 7)); P(() => g.arc(5, -4, 4, 0, 7)); g.fillStyle = '#ee8a2c'; g.fillRect(8, -4, 4, 2); break;
      case 'cone': P(() => { g.moveTo(-7, 7); g.lineTo(0, -9); g.lineTo(7, 7); g.closePath(); }); g.fillStyle = '#fff'; g.fillRect(-3, -1, 6, 2); break;
      case 'globe': g.fillStyle = '#6b4a32'; g.fillRect(-7, 4, 14, 4); g.fillStyle = it.col; P(() => g.arc(0, -2, 7, 0, 7)); g.fillStyle = '#fff'; g.fillRect(-2, -3, 2, 2); break;
      case 'gnome': g.fillStyle = '#5b9bd5'; P(() => g.ellipse(0, 4, 6, 5, 0, 0, 7)); g.fillStyle = '#f3d9c0'; P(() => g.arc(0, -2, 4, 0, 7)); g.fillStyle = it.col; P(() => { g.moveTo(-5, -3); g.lineTo(0, -12); g.lineTo(5, -3); g.closePath(); }); break;
      case 'robot': P(() => g.rect(-6, -4, 12, 11)); P(() => g.rect(-4, -11, 8, 7)); g.fillStyle = '#ff6a4a'; g.fillRect(-2, -9, 1.5, 1.5); g.fillRect(1, -9, 1.5, 1.5); break;
      case 'prop': g.fillStyle = it.col; P(() => g.ellipse(0, 0, 11, 2.5, 0.2, 0, 7)); g.fillStyle = '#333'; P(() => g.arc(0, 0, 2.5, 0, 7)); break;
      case 'badge': P(() => g.arc(0, 0, 8, 0, 7)); g.strokeStyle = '#fff'; g.lineWidth = 1.6; g.beginPath(); g.arc(0, 0, 4.5, 0, 7); g.moveTo(-6, 4); g.lineTo(6, -4); g.stroke(); break;
      case 'mug': P(() => g.rect(-6, -6, 10, 13)); g.beginPath(); g.arc(5, 0, 3.5, -1.4, 1.4); g.stroke(); break;
      case 'record': P(() => g.arc(0, 0, 9, 0, 7)); g.fillStyle = '#e2453c'; P(() => g.arc(0, 0, 3, 0, 7)); break;
      case 'lamp': g.fillStyle = '#9aa4ad'; P(() => { g.moveTo(-5, 8); g.lineTo(5, 8); g.lineTo(3, 3); g.lineTo(-3, 3); g.closePath(); }); g.fillStyle = it.col; P(() => { g.moveTo(-3, 3); g.lineTo(3, 3); g.lineTo(4, -9); g.lineTo(-4, -9); g.closePath(); }); g.fillStyle = '#ff9d3d'; g.beginPath(); g.arc(0, -3, 1.6, 0, 7); g.fill(); break;
      default: P(() => g.arc(0, 0, 6, 0, 7));
    }
    g.restore();
  }

  // v2.13: the prisoners you rescued live here now
  drawHQFolk(g, game) {
    const ROLE_COL = { scavenger: '#ffc83d', scout: '#5ee0d0', medic: '#ff6f7d', tinkerer: '#7fb5ff' };
    for (const id of this.sv.decor || []) { const d = decorById(id); if (d) drawDecor(g, id, d.x * TILE, 15 * TILE, this.t); }
    const list = (this.sv.prisoners || []).slice(0, HQ_FOLK_X.length);
    list.forEach((pp, i) => {
      const pd = PRISONERS[pp.n]; if (!pd) return;
      const q = hqFolkPos(i, game.time || 0);
      drawFigure(g, q.x, q.y, pd.look, { anim: q.anim || (q.walk ? 'run' : 'idle'), walk: q.walk, t: q.ts ?? ((game.time || 0) + i), f: q.f, vx: q.walk ? q.f * 60 : 0, noRacket: true, night: 0.12 }, pd.cd);
      this.after(g, (gg) => {
        gg.save();
        // v2.38: a Signal name plate: the name on its own, the job as a small tag under it, a coloured edge for the job
        const role = campRole(i), rc = ROLE_COL[role] || '#c8ccd2', nm = pd.name, job = ROLE_NAME[role] || '';
        gg.font = '600 9px Cond'; const nw = gg.measureText(nm).width; gg.font = '500 6.5px PopT'; const jw = gg.measureText(job).width + 7;
        const bw = Math.ceil(Math.max(nw, jw) + 10), bh = 19, by0 = this.tagY(gg, '', q.x, q.y - (q.sleep ? 36 : 64) - bh / 2, bw, bh + 2) - bh / 2;
        const bx = Math.round(q.x - bw / 2), by = Math.round(by0);
        gg.fillStyle = 'rgba(8,9,12,0.72)'; gg.fillRect(bx, by, bw, bh);
        gg.fillStyle = 'rgba(241,236,224,0.10)'; gg.fillRect(bx, by + bh - 0.6, bw, 0.6);
        gg.fillStyle = rc; gg.fillRect(bx, by, 1.6, bh);
        gg.textAlign = 'left'; gg.textBaseline = 'alphabetic';
        gg.font = '600 9px Cond'; gg.fillStyle = '#f1ece0'; gg.fillText(nm, bx + 5, by + 9);
        gg.fillStyle = rc; gg.fillRect(bx + 5, by + 12.4, 3, 3);
        gg.font = '500 6.5px PopT'; gg.fillStyle = 'rgba(241,236,224,0.62)'; gg.fillText(job, bx + 10.5, by + 15.6);
        gg.textAlign = 'center';
        if (q.sleep) { gg.fillStyle = 'rgba(220,230,255,0.6)'; gg.font = '700 10px PopT'; const zt = ((game.time || 0) * 0.6) % 1; gg.globalAlpha = 1 - zt; gg.fillText('z', q.x + 12 + zt * 8, q.y - 34 - zt * 14); }
        gg.restore();
      });
    });
  }
  // v2.39: the camp at night, dressed up: string lights over the fence, lit signs, wet ground that catches the fire
  // light, smoke off the barrels, crates and a generator in the gaps. More of it switches on as your camp rank goes up:
  // lights over the whole camp, bunting, flags at the gate, coloured bulbs, a banner, lanterns, a beacon, gold.
  hqSprite(key, r, col) {
    const C = this._hqs || (this._hqs = {}); if (C[key]) return C[key];
    const c = A.makeCanvas(r * 2, r * 2), g = c.getContext('2d'), gr = g.createRadialGradient(r, r, 0, r, r, r);
    gr.addColorStop(0, col + '0.9)'); gr.addColorStop(0.25, col + '0.35)'); gr.addColorStop(1, col + '0)');
    g.fillStyle = gr; g.fillRect(0, 0, r * 2, r * 2); return (C[key] = c);
  }
  drawHQDress(g, game) {
    const fy = 15 * TILE, t = this.t, sv = this.sv, rk = rankIndex(ensureRep(sv));
    const W = 96 * TILE;
    // crates, pallets, tyres and a generator in the gaps between things (drawn with the props, so they sit in the night)
    const crate = (x, y, w, h, c = '#5a4630') => { this.box(g, x, y - h, w, h, c, 3); g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x + 3, y - h + 3); g.lineTo(x + w - 3, y - 3); g.moveTo(x + w - 3, y - h + 3); g.lineTo(x + 3, y - 3); g.stroke(); };
    const tyre = (x, y) => { g.fillStyle = '#16161a'; g.beginPath(); g.ellipse(x, y - 9, 14, 9, 0, 0, 7); g.fill(); g.strokeStyle = INK; g.lineWidth = 2; g.stroke(); g.fillStyle = '#26262c'; g.beginPath(); g.ellipse(x, y - 9, 6, 3.6, 0, 0, 7); g.fill(); };
    crate(30.0 * TILE, fy, 30, 26); crate(30.3 * TILE, fy - 26, 22, 18, '#4e3d2a');
    tyre(16.4 * TILE, fy); tyre(16.4 * TILE, fy - 14);
    crate(39.0 * TILE, fy, 26, 22, '#3e4a3a');
    // generator: a box with a fuel cap, a little amber light, and the cable that runs up to the string lights
    { const x = 56.2 * TILE; this.box(g, x, fy - 30, 52, 30, '#4a5248', 4); g.fillStyle = '#2a302a'; for (let k = 0; k < 4; k++) g.fillRect(x + 6 + k * 6, fy - 24, 3, 14); g.fillStyle = '#c9a24a'; g.fillRect(x + 38, fy - 36, 8, 6);
      g.strokeStyle = '#111215'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 50, fy - 18); g.bezierCurveTo(x + 70, fy - 10, x + 66, fy - 90, x + 62, fy - 132); g.stroke();
      this.led(g, x + 44, fy - 20, 2.2, Math.sin(t * 2.2) > -0.6 ? '#ffb347' : '#5a3a14');
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x + 2, fy - 4, 48, 4); }
    crate(59.0 * TILE, fy, 28, 24); crate(84.6 * TILE, fy, 24, 20, '#4e3d2a'); tyre(86.6 * TILE, fy);
    // smoke drifting up off the fire barrels
    this.after(g, (gg) => {
      gg.save();
      for (const bx of [6.6, 25.9, 39.6, 73.6]) for (let k = 0; k < 4; k++) {
        const ph = ((t * 0.22 + k * 0.25 + bx * 0.13) % 1), x = bx * TILE + Math.sin(ph * 5 + k + bx) * 10 + ph * 18, y = fy - 46 - ph * 120, r = 8 + ph * 22;
        gg.globalAlpha = 0.09 * Math.sin(ph * Math.PI); gg.fillStyle = '#b8b2ba'; gg.beginPath(); gg.arc(x, y, r, 0, 7); gg.fill();
      }
      gg.restore();
    });
    // the wet ground in front of the fence: a faint sheen, and puddles that catch the fire barrels
    this.after(g, (gg) => {
      gg.save(); gg.globalCompositeOperation = 'lighter';
      const sh = gg.createLinearGradient(0, fy, 0, fy + 16); sh.addColorStop(0, 'rgba(150,190,220,0.07)'); sh.addColorStop(1, 'rgba(150,190,220,0)'); gg.fillStyle = sh; gg.fillRect(0, fy, W, 16);
      for (const bx of [6.6, 25.9, 39.6, 73.6]) {
        const x = bx * TILE, fl = 0.8 + Math.sin(t * 9 + bx) * 0.12;
        const pg = gg.createRadialGradient(x + 14, fy + 7, 0, x + 14, fy + 7, 70); pg.addColorStop(0, `rgba(255,150,70,${0.22 * fl})`); pg.addColorStop(1, 'rgba(255,150,70,0)');
        gg.fillStyle = pg; gg.beginPath(); gg.ellipse(x + 14, fy + 7, 70, 6, 0, 0, 7); gg.fill();
        gg.fillStyle = `rgba(255,190,120,${0.18 * fl})`; for (let k = 0; k < 3; k++) gg.fillRect(x + 2 + k * 9 + Math.sin(t * 3 + k) * 2, fy + 5 + k % 2, 6, 1.2);
      }
      gg.restore();
    });
    // lit signs: a hooded lamp over each sign, and the words painted clean over the wood
    for (const [sx, text] of [[1.5, 'Safe camp'], [61.2, 'Rescue row']]) {
      const x = sx * TILE, y = 8.6 * TILE, w = 6 * TILE, h = 2 * TILE, cx = x + w / 2;
      g.strokeStyle = '#1a1b1f'; g.lineWidth = 3; g.beginPath(); g.moveTo(cx, y - 2); g.lineTo(cx, y - 22); g.lineTo(cx + 16, y - 22); g.stroke();
      g.fillStyle = '#2a2c32'; g.beginPath(); g.moveTo(cx + 6, y - 22); g.lineTo(cx + 26, y - 22); g.lineTo(cx + 30, y - 14); g.lineTo(cx + 2, y - 14); g.closePath(); g.fill();
      const fl = 0.92 + Math.sin(t * 17 + sx) * 0.03 + (Math.sin(t * 0.7 + sx) > 0.985 ? -0.4 : 0);
      this.after(g, (gg) => {
        gg.save(); gg.globalCompositeOperation = 'lighter';
        const cg = gg.createLinearGradient(0, y - 14, 0, y + h); cg.addColorStop(0, `rgba(255,226,170,${0.24 * fl})`); cg.addColorStop(1, 'rgba(255,226,170,0)');
        gg.fillStyle = cg; gg.beginPath(); gg.moveTo(cx + 4, y - 14); gg.lineTo(cx + 28, y - 14); gg.lineTo(x + w + 10, y + h + 6); gg.lineTo(x - 10, y + h + 6); gg.closePath(); gg.fill();
        gg.drawImage(this.hqSprite('lamp', 20, 'rgba(255,230,180,'), cx + 16 - 20, y - 14 - 12);
        gg.restore();
        gg.save(); gg.translate(cx, y + h / 2); gg.rotate(-0.05);
        gg.font = `${Math.round(h * 0.42)}px Pop`; gg.textAlign = 'center'; gg.textBaseline = 'middle';
        gg.fillStyle = 'rgba(0,0,0,0.45)'; gg.fillText(text, 1.5, 3.5);
        gg.fillStyle = `rgba(241,232,210,${0.88 * fl})`; gg.fillText(text, 0, 2);
        gg.fillStyle = `rgba(226,69,60,${0.9 * fl})`; gg.fillRect(-w / 2 + 8, h / 2 - 9, w - 16, 3);
        gg.restore();
      });
    }
    // string lights hung along the fence: everyone gets them over the Safe Camp end; from Scrap Shack they run the whole camp
    {
      const top = 11 * TILE - 10, span = 6 * TILE, sag = 20, x1 = rk >= 1 ? W : 33 * TILE;
      const pal = rk >= 9 ? ['#ffd65a', '#ffe9a0', '#ffc83d'] : rk >= 4 ? ['#ffd8a0', '#ff8a6a', '#7fe3ff', '#a8ff8f', '#ffc83d', '#d9a0ff'] : ['#ffe2b0', '#ffd08a'];
      const strand = (x0, xe, yy, sg, off) => {
        g.strokeStyle = '#121317'; g.lineWidth = 1.4; g.beginPath();
        for (let x = x0; x < xe; x += span) { const xb = Math.min(xe, x + span); g.moveTo(x, yy); g.quadraticCurveTo((x + xb) / 2, yy + sg * 2, xb, yy); }
        g.stroke();
        const bulbs = [];
        for (let x = x0; x < xe; x += span) { const xb = Math.min(xe, x + span), n = Math.max(2, Math.round((xb - x) / 24)); for (let i = 1; i < n; i++) { const q = i / n, bx = x + (xb - x) * q, by = yy + 4 * sg * q * (1 - q); bulbs.push([bx, by, (bulbs.length + off) % pal.length, bulbs.length]); } }
        for (const [bx, by] of bulbs) { g.fillStyle = '#1a1b20'; g.fillRect(bx - 1.5, by, 3, 3); }
        this.after(g, (gg) => {
          gg.save(); gg.globalCompositeOperation = 'lighter';
          for (const [bx, by, ci, i] of bulbs) {
            const tw = 0.8 + 0.2 * Math.sin(t * 2.3 + i * 1.7) - (Math.sin(t * 0.9 + i * 13.1) > 0.996 ? 0.6 : 0);
            const col = pal[ci], key = 'b' + col; gg.globalAlpha = Math.max(0, tw);
            gg.drawImage(this.hqSprite(key, 14, 'rgba(' + hexRGB(col) + ','), bx - 14, by + 5 - 14);
          }
          gg.restore();
          for (const [bx, by, ci] of bulbs) { gg.fillStyle = pal[ci]; gg.beginPath(); gg.ellipse(bx, by + 5, 2.2, 2.8, 0, 0, 7); gg.fill(); }
        });
      };
      strand(0, x1, top, sag, 0);
      if (rk >= 6) strand(60 * TILE, W, top - 34, 14, 3);
    }
    // bunting over Rescue Row
    if (rk >= 2) {
      const cols = ['#e2453c', '#ffc83d', '#5ea7c9', '#7fc06a', '#f1e8d2'], yy = 9.3 * TILE, x0 = 66 * TILE, x1 = 90 * TILE, span = 4 * TILE;
      for (let x = x0; x < x1; x += span) {
        g.strokeStyle = '#141519'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, yy); g.quadraticCurveTo(x + span / 2, yy + 22, x + span, yy); g.stroke();
        for (let i = 1; i < 8; i++) { const q = i / 8, bx = x + span * q, by = yy + 22 * 2 * q * (1 - q), sw = Math.sin(t * 2 + i + x) * 1.5;
          g.fillStyle = cols[(i + x / span) % cols.length | 0]; g.beginPath(); g.moveTo(bx - 5, by); g.lineTo(bx + 5, by); g.lineTo(bx + sw, by + 12); g.closePath(); g.fill(); }
      }
    }
    // flags on poles: one by the mission door (Barricade), one by the camp board (Stronghold); gold at Haven
    const flag = (x, col) => {
      g.strokeStyle = '#3a3e44'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, fy); g.lineTo(x, fy - 168); g.stroke();
      g.fillStyle = '#9aa0a8'; g.beginPath(); g.arc(x, fy - 170, 3, 0, 7); g.fill();
      g.save(); g.beginPath(); g.moveTo(x, fy - 164);
      for (let k = 0; k <= 10; k++) { const q = k / 10; g.lineTo(x + q * 46, fy - 164 + Math.sin(t * 3.2 - q * 5) * 3 * q); }
      for (let k = 10; k >= 0; k--) { const q = k / 10; g.lineTo(x + q * 46, fy - 136 + Math.sin(t * 3.2 - q * 5) * 3 * q); }
      g.closePath(); g.fillStyle = col; g.fill(); g.strokeStyle = INK; g.lineWidth = 2; g.stroke(); g.restore();
      this.after(g, (gg) => { gg.save(); gg.globalAlpha = 0.85; gg.fillStyle = col; gg.beginPath(); gg.moveTo(x + 14, fy - 150 + Math.sin(t * 3.2 - 1.5) * 1); gg.lineTo(x + 20, fy - 156); gg.lineTo(x + 26, fy - 150); gg.lineTo(x + 20, fy - 144); gg.closePath(); gg.fillStyle = 'rgba(255,255,255,0.75)'; gg.fill(); gg.restore(); });
    };
    const rcol = RANKS[rk].col;
    if (rk >= 3) flag(89.6 * TILE, rk >= 9 ? '#ffc83d' : rcol);
    if (rk >= 6) flag(60.4 * TILE, rk >= 9 ? '#ffc83d' : rcol);
    // lanterns on every tent (Fortress)
    if (rk >= 7) for (const [tx, tw] of [[0.4, 4.2], [34.6, 4], [67.8, 4], [82.4, 4.2]]) {
      const x = (tx + tw / 2) * TILE, y = 11.4 * TILE + 26, sw = Math.sin(t * 1.6 + tx) * 2;
      g.strokeStyle = '#141519'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, y - 18); g.lineTo(x + sw, y); g.stroke();
      g.fillStyle = '#2a2c32'; g.fillRect(x + sw - 4, y, 8, 10);
      this.after(g, (gg) => { gg.save(); gg.globalCompositeOperation = 'lighter'; gg.drawImage(this.hqSprite('lant', 40, 'rgba(255,190,110,'), x + sw - 40, y + 5 - 40); gg.restore(); gg.fillStyle = '#ffd08a'; gg.fillRect(x + sw - 2.5, y + 2, 5, 6); });
    }
    // a beacon on the lookout (Citadel)
    if (rk >= 8) { const x = 80.2 * TILE + 11, y = fy - 134, a = t * 1.4;
      g.fillStyle = '#2a2c32'; g.fillRect(x - 5, y, 10, 8);
      this.after(g, (gg) => { gg.save(); gg.globalCompositeOperation = 'lighter'; const lx = Math.cos(a) * 260, gr = gg.createLinearGradient(x, y, x + lx, y - 40); gr.addColorStop(0, 'rgba(94,224,208,0.22)'); gr.addColorStop(1, 'rgba(94,224,208,0)'); gg.fillStyle = gr; gg.beginPath(); gg.moveTo(x, y); gg.lineTo(x + lx, y - 70); gg.lineTo(x + lx, y - 10); gg.closePath(); gg.fill(); gg.drawImage(this.hqSprite('bea', 18, 'rgba(160,255,240,'), x - 18, y + 2 - 18); gg.restore(); });
    }
  }

  drawHQProps(g, game) {
    const fy = 15 * TILE, t = this.t;
    this.drawHQDress(g, game);
    // v2.15: the camp at night. Korp searchlights sweep the sky past the fence, a drone drifts over now and then,
    // and fire barrels are the only warm light
    {
      g.save(); g.globalCompositeOperation = 'lighter';
      for (const [bx, sp, ph] of [[10, 0.35, 0], [44, 0.27, 2.1]]) {
        const a = Math.sin(t * sp + ph) * 0.55, ox = bx * TILE, oy = fy - 40;
        const lx = ox + Math.sin(a) * 900, ly = oy - Math.cos(a) * 900;
        const gr = g.createLinearGradient(ox, oy, lx, ly); gr.addColorStop(0, 'rgba(255,240,210,0.10)'); gr.addColorStop(1, 'rgba(255,240,210,0)');
        g.fillStyle = gr; g.beginPath(); g.moveTo(ox - 6, oy); g.lineTo(lx - 110, ly); g.lineTo(lx + 110, ly); g.lineTo(ox + 6, oy); g.closePath(); g.fill();
      }
      g.restore();
      const per = 46, k = (t % per) / per;
      if (k < 0.55) {
        const dx = -200 + k / 0.55 * (60 * TILE + 400), dy = 2.2 * TILE + Math.sin(t * 1.3) * 8;
        g.fillStyle = '#07060a'; g.beginPath(); g.ellipse(dx, dy, 13, 5, 0, 0, 7); g.fill(); g.fillRect(dx - 22, dy - 6, 44, 2.5);
        g.fillStyle = Math.sin(t * 8) > 0 ? '#ff3a2a' : '#5a1410'; g.beginPath(); g.arc(dx, dy + 4, 2.2, 0, 7); g.fill();
        g.save(); g.globalCompositeOperation = 'lighter'; const sg = g.createLinearGradient(0, dy, 0, fy); sg.addColorStop(0, 'rgba(255,90,70,0.16)'); sg.addColorStop(1, 'rgba(255,90,70,0)');
        g.fillStyle = sg; g.beginPath(); g.moveTo(dx - 4, dy + 4); g.lineTo(dx - 70, fy); g.lineTo(dx + 70, fy); g.lineTo(dx + 4, dy + 4); g.closePath(); g.fill(); g.restore();
      }
      for (const bx of [6.6, 25.9, 39.6, 73.6]) {
        const x = bx * TILE, fl = 0.75 + Math.sin(t * 13 + bx) * 0.12 + Math.sin(t * 7.3 + bx * 2) * 0.1;
        g.fillStyle = '#2a2a2e'; g.fillRect(x - 11, fy - 30, 22, 30); g.strokeStyle = INK; g.lineWidth = 2.4; g.strokeRect(x - 11, fy - 30, 22, 30);
        g.fillStyle = '#4a3a2e'; g.fillRect(x - 11, fy - 22, 22, 3); g.fillRect(x - 11, fy - 10, 22, 3);
        for (let f = 0; f < 3; f++) { const fx = x - 6 + f * 6, fh = 14 + Math.sin(t * 11 + f * 2 + bx) * 5; g.fillStyle = f === 1 ? '#ffd27a' : '#ff8a3a'; g.beginPath(); g.moveTo(fx - 4, fy - 30); g.quadraticCurveTo(fx, fy - 30 - fh * 1.4, fx + 4, fy - 30); g.closePath(); g.fill(); }
        this.after(g, (gg) => { gg.save(); gg.globalCompositeOperation = 'lighter'; this.glow(gg, x, fy - 40, 150, 'rgba(255,150,70,', 0.42 * fl); gg.restore(); });
      }
    }
    // v2.12: the trinket shelf on the wall above the Comic Wall and Map Table: everything you have found in raids
    {
      const sx = 12 * TILE, sy = fy - 150, sw = 10 * TILE, got = this.sv.trinkets || [];
      g.fillStyle = '#3a2c20'; g.fillRect(sx, sy, sw, 6); g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(sx, sy + 6, sw, 3);
      g.fillStyle = '#2a2018'; g.fillRect(sx + 10, sy + 6, 4, 10); g.fillRect(sx + sw - 14, sy + 6, 4, 10);
      TRINKETS.forEach((it, i) => {
        const x = sx + 16 + i * ((sw - 32) / (TRINKETS.length - 1)), y = sy - 10;
        if (got.includes(i)) this.trinketIcon(g, i, x, y, 1);
        else { g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(x - 6, y + 2, 12, 6); }
      });
      // (v2.13: no trinket counter under the shelf)
    }
    // v2.33: the job spots on Rescue Row: a medic cot, a scrap pile, a lookout and a tinker bench
    {
      const has = (role) => campCount(this.sv, role) > 0;
      // medic cot with a green cross
      { const x = 69.4 * TILE; g.fillStyle = '#4a4f56'; g.fillRect(x - 4, fy - 14, 56, 8); g.fillStyle = '#2a2d32'; g.fillRect(x, fy - 6, 4, 6); g.fillRect(x + 44, fy - 6, 4, 6); g.strokeStyle = INK; g.lineWidth = 2; g.strokeRect(x - 4, fy - 14, 56, 8);
        g.fillStyle = has('medic') ? '#5dff7a' : '#4a5a4e'; g.fillRect(x + 60, fy - 44, 18, 6); g.fillRect(x + 66, fy - 50, 6, 18); }
      // scrap pile
      { const x = 76.2 * TILE; g.fillStyle = '#5a5248'; g.beginPath(); g.moveTo(x - 20, fy); g.lineTo(x - 6, fy - 20); g.lineTo(x + 10, fy - 26); g.lineTo(x + 26, fy); g.closePath(); g.fill(); g.strokeStyle = INK; g.lineWidth = 2; g.stroke();
        g.fillStyle = '#e8c227'; for (let k = 0; k < (has('scavenger') ? 5 : 1); k++) g.fillRect(x - 10 + k * 7, fy - 8 - (k % 2) * 6, 4, 4); }
      // lookout ladder
      { const x = 80.2 * TILE; g.strokeStyle = '#6a5440'; g.lineWidth = 4; g.beginPath(); g.moveTo(x, fy); g.lineTo(x + 6, fy - 110); g.moveTo(x + 22, fy); g.lineTo(x + 16, fy - 110); g.stroke(); g.lineWidth = 2.5; for (let k = 1; k < 7; k++) { g.beginPath(); g.moveTo(x + k * 0.9, fy - k * 16); g.lineTo(x + 22 - k * 0.9, fy - k * 16); g.stroke(); }
        g.fillStyle = '#3a2e24'; g.fillRect(x - 10, fy - 118, 44, 8); if (has('scout')) { g.fillStyle = '#ffc83d'; g.beginPath(); g.arc(x + 11, fy - 126, 3, 0, 7); g.fill(); } }
      // tinker bench
      { const x = 87.8 * TILE; g.fillStyle = '#5a4030'; g.fillRect(x, fy - 34, 64, 8); g.fillRect(x + 4, fy - 26, 6, 26); g.fillRect(x + 54, fy - 26, 6, 26); g.strokeStyle = INK; g.lineWidth = 2; g.strokeRect(x, fy - 34, 64, 8);
        g.fillStyle = has('tinkerer') ? '#7fe3ff' : '#4a5560'; g.fillRect(x + 12, fy - 44, 14, 10); g.fillStyle = '#9aa0a8'; g.fillRect(x + 34, fy - 40, 18, 6); }
    }
    for (const s of HQ_STATIONS) {
      const x = s.x * TILE, w = s.w * TILE;
      switch (s.id) {
        case 'wardrobe': {
          this.box(g, x, fy - 96, w, 96, '#8a5a3a', 6);
          g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.moveTo(x + w / 2, fy - 92); g.lineTo(x + w / 2, fy - 4); g.stroke();
          g.fillStyle = '#e8c227'; g.beginPath(); g.arc(x + w / 2 - 6, fy - 50, 3, 0, 7); g.arc(x + w / 2 + 6, fy - 50, 3, 0, 7); g.fill();
          for (let k = 0; k < 3; k++) { g.fillStyle = ['#9b3fb5', '#5b9bd5', '#4fae5b'][k]; g.fillRect(x + 10 + k * 26, fy - 120, 18, 26); g.strokeRect(x + 10 + k * 26, fy - 120, 18, 26); }
          break;
        }
        case 'pages': {
          this.box(g, x - 8, fy - 150, w + 16, 110, '#c9a26b', 4);
          for (let k = 0; k < 6; k++) {
            const got = this.sv.pages.includes(k + 1) || this.sv.pages.includes(k + 7);
            g.save(); g.translate(x + 14 + (k % 3) * 34, fy - 120 + Math.floor(k / 3) * 46); g.rotate((k % 2 ? 1 : -1) * 0.08);
            A.inkRect(g, -12, -16, 26, 34, got ? '#fffdf2' : 'rgba(255,255,255,0.3)', 2, k);
            if (got) { g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 1; for (let l = -8; l < 14; l += 5) { g.beginPath(); g.moveTo(-7, l); g.lineTo(9, l); g.stroke(); } }
            g.restore();
          }
          break;
        }
        case 'table': {
          this.box(g, x - 6, fy - 40, w + 12, 14, '#7a5a3a', 3);
          g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.moveTo(x + 4, fy - 26); g.lineTo(x + 4, fy); g.moveTo(x + w - 4, fy - 26); g.lineTo(x + w - 4, fy); g.stroke();
          g.fillStyle = '#f0e6cc'; g.beginPath(); g.moveTo(x - 2, fy - 42); g.lineTo(x + w + 2, fy - 44); g.lineTo(x + w - 6, fy - 54); g.lineTo(x + 6, fy - 53); g.closePath(); g.fill(); g.lineWidth = 2; g.stroke();
          g.fillStyle = '#e2453c'; g.beginPath(); g.arc(x + w / 2 + 10, fy - 49, 3, 0, 7); g.fill();
          break;
        }
        case 'radio': {
          this.box(g, x + 4, fy - 46, w - 8, 46, '#5a6a5a', 6);
          g.fillStyle = '#1a201a'; g.beginPath(); g.arc(x + 20, fy - 24, 11, 0, 7); g.fill();
          g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.moveTo(x + w - 14, fy - 46); g.lineTo(x + w - 4, fy - 80); g.stroke();
          this.led(g, x + w - 4, fy - 82, 3.5, game.lobby.mode === 'player' ? '#ff5a4a' : '#7fffa0');
          if (Math.sin(t * 3) > 0) { g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 2; g.beginPath(); g.arc(x + w - 4, fy - 82, 9, -0.8, 0.8); g.stroke(); }
          break;
        }
        case 'locker': {
          // v2.12: your stash chest. Everything you own is kept in here
          const cx = x + w / 2, top = fy - 50;
          g.fillStyle = 'rgba(0,0,0,0.4)'; g.beginPath(); g.ellipse(cx, fy, w / 2 + 6, 6, 0, 0, 7); g.fill();
          this.box(g, x - 4, top + 14, w + 8, 36, '#5a4026', 4);
          g.fillStyle = '#3e2c1a'; g.fillRect(x - 2, top + 28, w + 4, 3); g.fillRect(x - 2, top + 40, w + 4, 2);
          this.box(g, x - 6, top, w + 12, 16, '#6b4c2e', 6);
          g.fillStyle = '#8c949c'; for (const sx of [x - 2, x + w - 4]) g.fillRect(sx, top, 6, 50);
          g.fillStyle = '#c9a24a'; g.fillRect(cx - 6, top + 10, 12, 12); g.fillStyle = '#2a1e12'; g.fillRect(cx - 2, top + 14, 4, 5);
          this.after(g, (gg) => { gg.font = '700 11px Cond'; gg.textAlign = 'center'; gg.fillStyle = '#ffc83d'; gg.fillText('STASH', cx, top - 10); gg.textAlign = 'left'; });
          break;
        }
        case 'board': {
          // v2.33: the camp board: the camp's level, who does which job, and what they brought back
          const L = campLevel(this.sv), haul = this.sv.campHaul || {}, n = (haul.sc ? 1 : 0) + (haul.items || []).length;
          g.fillStyle = '#3a2e24'; g.fillRect(x + 8, fy - 70, 6, 70); g.fillRect(x + w - 14, fy - 70, 6, 70);
          this.box(g, x - 6, fy - 128, w + 12, 66, '#6a5440', 4);
          g.fillStyle = '#efe3c8'; g.fillRect(x + 2, fy - 120, w - 4, 50);
          // v2.39: the board leads with your camp rank, then the camp level that sets what your people do
          const RK = rankIndex(ensureRep(this.sv)), RC = RANKS[RK];
          g.fillStyle = RC.col; g.fillRect(x + 2, fy - 120, w - 4, 4);
          g.font = '700 13px Cond'; g.textAlign = 'center'; g.fillStyle = '#2a2018'; g.fillText(RC.n, x + w / 2, fy - 101);
          g.font = '700 9px PopT'; g.fillText(`Lv ${L} · ${this.sv.rep} Rep`, x + w / 2, fy - 88);
          if (RK >= 5) { this.box(g, x - 14, fy - 62, w + 28, 14, RC.col, 2); this.after(g, (gg) => { gg.font = '700 8.5px PopT'; gg.textAlign = 'center'; gg.fillStyle = '#1a140e'; gg.fillText(RC.n, x + w / 2, fy - 52); gg.textAlign = 'left'; }); }
          g.fillStyle = n ? '#2f7a3a' : 'rgba(42,32,24,0.55)'; g.fillText(n ? `${n} THING${n > 1 ? 'S' : ''} TO COLLECT` : 'NOTHING NEW', x + w / 2, fy - 76); g.textAlign = 'left';
          if (n) this.after(g, (gg) => { gg.save(); gg.globalCompositeOperation = 'lighter'; this.glow(gg, x + w / 2, fy - 96, 70, 'rgba(120,255,140,', 0.22 + 0.08 * Math.sin(t * 3)); gg.restore(); });
          break;
        }
        case 'door': {
          // v2.15: the camp gate. A chain-link gate in the fence with the street beyond
          g.fillStyle = '#0c0a0e'; g.fillRect(x, fy - 120, w, 120);
          g.strokeStyle = '#4a4e56'; g.lineWidth = 5; g.strokeRect(x + 2, fy - 118, w - 4, 118);
          g.strokeStyle = 'rgba(160,170,180,0.4)'; g.lineWidth = 1; for (let k = -120; k < w; k += 9) { g.beginPath(); g.moveTo(x + Math.max(0, k), fy - 116 + Math.max(0, -k)); g.lineTo(x + Math.min(w, k + 116), fy - Math.max(0, k + 116 - w)); g.stroke(); }
          g.fillStyle = 'rgba(255,200,120,0.12)'; g.fillRect(x + 8, fy - 110, w - 16, 100);
          g.strokeStyle = '#8a7a3a'; g.lineWidth = 3; g.beginPath(); g.moveTo(x + w - 18, fy - 64); g.lineTo(x + w - 6, fy - 52); g.moveTo(x + w - 18, fy - 52); g.lineTo(x + w - 6, fy - 64); g.stroke();
          this.after(g, (gg) => { gg.save(); gg.globalCompositeOperation = 'lighter'; this.glow(gg, x + w / 2, fy - 60, 90, 'rgba(255,190,110,', 0.3); gg.restore(); gg.font = '18px Pop'; gg.textAlign = 'center'; gg.fillStyle = '#ffd88a'; gg.fillText('MISSION', x + w / 2, fy - 130); gg.textAlign = 'left'; });
          g.fillStyle = '#e8c227'; g.beginPath(); g.arc(x + w - 14, fy - 58, 4, 0, 7); g.fill();
          break;
        }
        default: {
          if (!s.dealer) break;
          const dd = dealerById(s.dealer); if (!dd) break;
          const have = (this.sv.dealers || []).includes(dd.id);
          if (s.id === 'trader-weapons') this.after(g, (gg) => { gg.font = '700 13px Cond'; gg.textAlign = 'center'; gg.fillStyle = 'rgba(244,234,214,0.75)'; gg.fillText('TRADER ROW', x + 4.5 * TILE, fy - 150); gg.fillStyle = 'rgba(244,234,214,0.25)'; gg.fillRect(x + 6, fy - 144, 9 * TILE - 12, 2); gg.textAlign = 'left'; });
          // back poles and awning
          g.fillStyle = '#2b2f36'; g.fillRect(x + 4, fy - 120, 4, 120); g.fillRect(x + w - 8, fy - 120, 4, 120);
          if (have) {
            this.after(g, (gg) => { gg.save(); gg.globalCompositeOperation = 'lighter'; this.glow(gg, x + w / 2, fy - 70, 80, 'rgba(255,196,120,', 0.22); gg.restore(); });
            g.fillStyle = '#2b2f36'; g.fillRect(x + 6, fy - 18, w - 12, 18);
            this.fig(g, x + w / 2, fy - 18, dd.look, { anim: 'idle', t: t + s.x, f: -1, noRacket: true }, dd.cd);
            g.save(); g.beginPath(); g.moveTo(x - 4, fy - 112); g.lineTo(x + w + 4, fy - 112); g.lineTo(x + w + 10, fy - 98); g.lineTo(x - 10, fy - 98); g.closePath(); g.clip();
            for (let k = 0; k < 8; k++) { g.fillStyle = k % 2 ? '#e9dfc8' : dd.col; g.fillRect(x - 10 + k * (w + 20) / 8, fy - 112, (w + 20) / 8 + 1, 14); }
            g.restore(); g.strokeStyle = INK; g.lineWidth = 2; g.strokeRect(x - 6, fy - 112, w + 12, 14);
            this.box(g, x - 2, fy - 34, w + 4, 34, '#5a4634', 3);
            g.fillStyle = dd.col; g.fillRect(x + 4, fy - 24, w - 8, 3);
            // wares on the counter
            for (const k of [0, 2]) { g.fillStyle = ['#8f9aa6', dd.col, '#c9a24a'][k]; g.fillRect(x + 8 + k * 32, fy - 44, 16, 10); g.strokeStyle = INK; g.lineWidth = 1.5; g.strokeRect(x + 8 + k * 32, fy - 44, 16, 10); }
            this.led(g, x + w - 10, fy - 92, 3, dd.col);
            this.after(g, (gg) => { gg.font = '700 10px PopT'; gg.textAlign = 'center'; gg.fillStyle = dd.col; gg.fillText(dd.short, x + w / 2, fy - 122); gg.textAlign = 'left'; });
          } else {
            // an empty stall under a tarp
            this.box(g, x - 2, fy - 40, w + 4, 40, '#3a342e', 3);
            g.fillStyle = '#4a5058'; g.beginPath(); g.moveTo(x - 6, fy - 42); g.quadraticCurveTo(x + w / 2, fy - 70, x + w + 6, fy - 42); g.lineTo(x + w + 2, fy - 8); g.lineTo(x - 2, fy - 8); g.closePath(); g.fill(); g.strokeStyle = INK; g.lineWidth = 2; g.stroke();
            this.after(g, (gg) => { gg.font = '700 9px PopT'; gg.textAlign = 'center'; gg.fillStyle = 'rgba(244,234,214,0.55)'; gg.fillText('EMPTY STALL', x + w / 2, fy - 76); gg.fillStyle = 'rgba(244,234,214,0.38)'; gg.fillText(`RESCUE IN CH ${dd.ch}`, x + w / 2, fy - 64); gg.textAlign = 'left'; });
          }
          break;
        }
      }
    }
    // shooting range targets
    for (const tg of game.targets) {
      const x = tg.x * TILE + 16, y = tg.y * TILE;
      g.save(); g.translate(x, y);
      if (tg.down > 0) g.rotate(Math.min(1, (3 - tg.down) * 6) * 1.4);
      g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -30); g.stroke();
      for (const [r, c] of [[18, '#e2453c'], [12, '#fafafa'], [6, '#e2453c']]) { g.fillStyle = c; g.beginPath(); g.arc(0, -46, r, 0, 7); g.fill(); g.lineWidth = 2.5; g.stroke(); }
      g.restore();
    }
    // HQ anchor
    for (const o of game.hqWorld.objects) if (o.type === 'anchor') this.anchor(g, o.gx * TILE + 16, o.gy * TILE + 16, game.me.abil && game.me.abil.grapple);
    // local practice shots
    for (const s of game.localShots || []) this.proj(g, s);
  }

  // ------------------------------------------------------------ round props
  drawRoundProps(g, game, cam) {
    const R = game.R, t = this.t;
    const inView = (x, y, m = 120) => x > cam.x - m && x < cam.x + WVW + m && y > cam.y - m && y < cam.y + WVH + m;
    // gates (Korp barricades)
    for (const gt of R.gates) {
      const x = gt.gx * TILE, y = gt.gy * TILE, h = gt.h * TILE;
      if (!inView(x, y)) continue;
      this.box(g, x - 6, y, TILE + 12, h, '#3a3640', 3);
      for (let k = 0; k < h; k += 24) { g.fillStyle = '#e2453c'; g.beginPath(); g.moveTo(x - 6, y + k); g.lineTo(x + TILE + 6, y + k + 12); g.lineTo(x + TILE + 6, y + k + 22); g.lineTo(x - 6, y + k + 10); g.fill(); }
      this.after(g, (gg) => { gg.save(); gg.translate(x + 16, y + h / 2); gg.rotate(-Math.PI / 2); gg.font = '16px Pop'; gg.textAlign = 'center'; gg.fillStyle = 'rgba(255,120,100,0.85)'; gg.fillText('KORP ONLY', 0, 6); gg.restore(); corpMark(gg, x + 13, y + 22, 7, '#e2453c', '#e9e4d8'); });
    }
    // doors
    for (const d of Object.values(R.doors)) {
      const x = d.gx * TILE, y = d.gy * TILE, w = d.w * TILE, h = d.h * TILE;
      if (!inView(x, y)) continue;
      const col = d.needs ? (ITEMS[d.needs].color || '#8a8a8a') : '#6a6670';
      if (d.open) {
        g.save(); g.globalAlpha = 0.55; this.box(g, x + (d.w === 1 ? -14 : 0), y, d.w === 1 ? 8 : w, d.w === 1 ? h : 8, col, 2); g.restore();
        continue;
      }
      if (d.w > d.h) { // hatch / floor door
        this.box(g, x, y, w, h, '#6a6670', 3);
        g.strokeStyle = 'rgba(232,194,39,0.9)'; g.lineWidth = 4; for (let k = 0; k < w; k += 18) { g.beginPath(); g.moveTo(x + k, y + h - 2); g.lineTo(x + k + 10, y + 2); g.stroke(); }
      } else {
        this.box(g, x, y, w, h, col, 4);
        g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 2; A.roundRect(g, x + 5, y + 8, w - 10, h / 2 - 12, 3); g.stroke(); A.roundRect(g, x + 5, y + h / 2 + 4, w - 10, h / 2 - 12, 3); g.stroke();
        if (d.needs) {
          const ly = y + h / 2 - 8;
          this.after(g, (gg) => {
            gg.save(); gg.globalCompositeOperation = 'lighter'; this.glow(gg, x + w / 2, ly + 6, 22, 'rgba(255,215,110,', 0.35); gg.restore();
            gg.fillStyle = '#e8c227'; gg.strokeStyle = '#0a0c12'; gg.lineWidth = 2.2;
            A.roundRect(gg, x + w / 2 - 8, ly, 16, 13, 3); gg.fill(); gg.stroke();
            gg.strokeStyle = '#e8c227'; gg.beginPath(); gg.arc(x + w / 2, ly, 5, Math.PI, 0); gg.stroke();
          });
          const near = game.me.carry === d.needs;
          if (near) { g.save(); g.globalCompositeOperation = 'lighter'; this.glow(g, x + w / 2, ly, 40 + Math.sin(t * 6) * 6, 'rgba(255,230,120,', 0.6); g.restore(); }
        } else if (d.trigger === 'keypad') {
          this.led(g, x + w / 2, y + 14, 3.5, '#ff4a4a');
        }
      }
    }
    // crates
    for (const c of R.crates) {
      if (c.broken) continue;
      const x = c.gx * TILE, y = c.gy * TILE;
      if (!inView(x, y)) continue;
      this.box(g, x + 1, y + 1, TILE - 2, TILE - 2, '#c58f55', 2);
      g.strokeStyle = INK; g.lineWidth = 2.2; g.beginPath(); g.moveTo(x + 3, y + 3); g.lineTo(x + TILE - 3, y + TILE - 3); g.moveTo(x + TILE - 3, y + 3); g.lineTo(x + 3, y + TILE - 3); g.stroke();
      if (c.hp < 2) { g.strokeStyle = INK; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x + 8, y + 2); g.lineTo(x + 14, y + 12); g.lineTo(x + 10, y + 20); g.stroke(); }
    }
    // slots (things to fix)
    for (const s of Object.values(R.slots)) {
      let x = s.gx * TILE; const y = s.gy * TILE, w = s.w * TILE;
      // v2.12: the escape car or van pulls away when you extract in it
      const X = game.me.ext;
      // v2.15: your car in Chapter 1 drives off the other way, back down the highway out of the city
      if (X && X.mode === 'drive' && X.slot === s.id) x += extDrive(X.t) * (s.art === 'car' ? -1 : 1);
      if (!inView(x, y, 200)) continue;
      this.drawSlot(g, s, x, y, w, R, game);
    }
    // keypads, plates, notes
    for (const k of R.keypads || []) { const x = k.tx * TILE, y = k.ty * TILE; this.box(g, x + 4, y - 60, 24, 32, '#3a3640', 3); this.led(g, x + 16, y - 52, 3, R.doors[k.opens].open ? '#5aff8a' : '#ff4a4a'); g.fillStyle = '#c9ced4'; for (let i = 0; i < 6; i++) g.fillRect(x + 9 + (i % 3) * 5, y - 45 + Math.floor(i / 3) * 6, 3, 3); }
    for (const p of R.platesDef || []) { const x = p.tx * TILE, y = p.ty * TILE; const down = R.doors[p.opens].open; this.box(g, x + 2, y - (down ? 3 : 7), TILE - 4, down ? 3 : 7, '#e8c227', 2); }
    // v2.17: laser tripwires: two small posts with a red beam between them (low: jump it, high: crouch under it)
    for (const L of R.lasers || []) {
      if (!inView((L.x0 + L.x1) / 2, L.y)) continue;
      const by = L.y - (L.high ? 36 : 9), ph = L.high ? 42 : 16;
      for (const px of [L.x0 + 3, L.x1 - 3]) {
        g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(px - 5, L.y - 2, 10, 2);
        A.inkRect(g, px - 3, L.y - ph, 6, ph, '#3a3f47', 1.5, 2);
        g.fillStyle = L.on ? '#ff3b3b' : '#5a2424'; g.fillRect(px - 2, by - 2, 4, 4);
      }
      if (L.on) {
        const fl = 0.75 + Math.sin(t * 23 + L.id) * 0.15;
        g.save(); g.globalCompositeOperation = 'lighter';
        g.strokeStyle = `rgba(255,40,40,${0.25 * fl})`; g.lineWidth = 6; g.beginPath(); g.moveTo(L.x0 + 3, by); g.lineTo(L.x1 - 3, by); g.stroke();
        g.strokeStyle = `rgba(255,120,110,${0.9 * fl})`; g.lineWidth = 1.6; g.beginPath(); g.moveTo(L.x0 + 3, by); g.lineTo(L.x1 - 3, by); g.stroke();
        g.restore();
      } else if (Math.floor(t * 4) % 2) { g.fillStyle = 'rgba(255,60,60,0.7)'; g.fillRect((L.x0 + L.x1) / 2 - 2, L.y - ph - 8, 4, 4); }
    }
    for (const n of R.notes || []) { const x = n.tx * TILE, y = n.ty * TILE; g.save(); g.translate(x + 16, y - 26); g.rotate(0.1 + Math.sin(t * 2) * 0.05); A.inkRect(g, -10, -12, 20, 24, '#fff6a8', 2, 3); g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 1; for (let l = -6; l < 10; l += 5) { g.beginPath(); g.moveTo(-6, l); g.lineTo(6, l); g.stroke(); } g.restore(); }
    // closets
    for (const c of R.closets) {
      if (!inView(c.x, c.y)) continue;
      this.closet(g, c, game.me.hidden === c.id || [...game.players.values()].some((p) => p.hd === c.id));
      // v2.16: someone just yanked it open: the lid swings up and the inside shows dark for a moment
      if (c.openT > 0) { const k = Math.min(1, c.openT / 0.3), W0 = c.kind === 'dumpster' ? 76 : c.kind === 'shed' ? 60 : 34, H0 = c.kind === 'dumpster' ? 46 : 70;
        g.save(); g.translate(c.x, c.y); g.fillStyle = 'rgba(6,5,10,0.85)'; g.fillRect(-W0 / 2 + 4, -H0 + 4, W0 - 8, H0 * 0.45);
        g.translate(-W0 / 2, -H0); g.rotate(-1.1 * k); g.fillStyle = '#2a2d33'; g.fillRect(0, -6, W0, 6); g.lineWidth = 2.5; g.strokeStyle = INK; g.strokeRect(0, -6, W0, 6); g.restore(); }
    }
    // grapple anchors
    for (const a of R.anchors) if (inView(a.x, a.y)) this.anchor(g, a.x, a.y, game.me.abil && game.me.abil.grapple);
  }

  // things to pick up stay bright: they are the lights the player follows
  drawCollectibles(g, game, cam) {
    const R = game.R, t = this.t;
    const inView = (x, y, m = 120) => x > cam.x - m && x < cam.x + WVW + m && y > cam.y - m && y < cam.y + WVH + m;
    // exit zone
    if (R.exitOpen && !(game.me.ext && !game.me.out)) for (const e of R.exits || [R.exit]) {
      if (!inView((e.gx + e.w / 2) * TILE, (e.gy + e.h / 2) * TILE, 260)) continue;
      const x = e.gx * TILE, y = e.gy * TILE, w = e.w * TILE, h = e.h * TILE;
      g.save(); g.globalCompositeOperation = 'lighter';
      this.glow(g, x + w / 2, y + h / 2, Math.max(w, h) * 0.7, 'rgba(120,255,150,', 0.25 + Math.sin(t * 4) * 0.08);
      g.restore();
      g.save(); g.setLineDash([10, 8]); g.lineDashOffset = -t * 30; g.strokeStyle = 'rgba(120,255,150,0.9)'; g.lineWidth = 3; A.roundRect(g, x + 4, y + 4, w - 8, h - 8, 12); g.stroke(); g.restore();
      const ay = y - 10 + Math.sin(t * 5) * 6;
      g.fillStyle = '#7fff9a'; g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.moveTo(x + w / 2 - 16, ay - 26); g.lineTo(x + w / 2 + 16, ay - 26); g.lineTo(x + w / 2 + 16, ay - 12); g.lineTo(x + w / 2 + 26, ay - 12); g.lineTo(x + w / 2, ay + 10); g.lineTo(x + w / 2 - 26, ay - 12); g.lineTo(x + w / 2 - 16, ay - 12); g.closePath(); g.fill(); g.stroke();
    }
    // pickups
    for (const p of R.pickups) {
      if (p.taken || !inView(p.x, p.y)) continue;
      const by = p.y - 16 + Math.sin(t * 3 + p.x) * 3;
      g.save(); g.globalCompositeOperation = 'lighter'; this.glow(g, p.x, by, 30, p.kind === 'juice' ? 'rgba(255,120,160,' : p.kind === 'grenade' ? 'rgba(120,255,120,' : 'rgba(255,200,100,', 0.35); g.restore();
      this.pickup(g, p.kind, p.x, by);
    }
    // v2.27: the twin-lock vault and its two keys
    if (R.vault && inView(R.vault.x, R.vault.y, 900)) this.drawVault(g, R.vault, game, t, inView);
    // v2.27: Korp curfew posters you can spray your tag over (they stay tagged in your save)
    if (R.free && R.tags) { const got = (this.sv && this.sv.tags) || []; for (const T of R.tags) if (inView(T.x, T.y)) this.tagPoster(g, T, got.includes(T.id), t); }
    // v2.26: a supply drop on its way down: a crate under a parachute, swaying, with a red flare trailing smoke
    const SD = R.sdrop;
    if (SD && !SD.landed) {
      const k = Math.min(1, (game.time - (SD.at ?? game.time)) / SD.fall), y = SD.y - (1 - k) * 640, sway = Math.sin(t * 1.8) * 10 * (1 - k);
      if (inView(SD.x, y)) {
        g.save(); g.translate(SD.x + sway, y);
        g.strokeStyle = 'rgba(230,220,200,0.7)'; g.lineWidth = 1; g.beginPath(); for (const dx of [-26, -10, 10, 26]) { g.moveTo(dx, -58); g.lineTo(dx * 0.4, -14); } g.stroke();
        g.fillStyle = '#5a4636'; g.strokeStyle = '#0b0d12'; g.lineWidth = 2; g.beginPath(); g.moveTo(-34, -56); g.quadraticCurveTo(0, -92, 34, -56); g.quadraticCurveTo(0, -64, -34, -56); g.fill(); g.stroke();
        g.fillStyle = '#7a3a2a'; g.beginPath(); g.moveTo(-12, -60); g.quadraticCurveTo(0, -86, 12, -60); g.quadraticCurveTo(0, -64, -12, -60); g.fill();
        g.fillStyle = '#3c4148'; g.fillRect(-14, -16, 28, 18); g.strokeRect(-14, -16, 28, 18); g.fillStyle = '#e8c227'; g.fillRect(-14, -9, 28, 3);
        g.restore();
        this.after(g, (gg) => { gg.save(); gg.globalCompositeOperation = 'lighter'; this.glow(gg, SD.x + sway, y - 2, 22, 'rgba(255,70,40,', 0.7); gg.restore(); });
      }
    }
    // Korp caches (free roam): a heavy crate with a hazard band and an orange status light
    for (const c of R.caches || []) {
      if (!inView(c.x, c.y)) continue;
      const me0 = game.me, prog = me0 && me0.searchId === c.id && !c.open ? Math.min(1, (me0.searchT || 0) / searchTime(game.R, c.id)) : 0;
      if (c.open && c._oa == null) c._oa = t;
      const openK = c.open ? 1 - Math.pow(1 - Math.min(1, (t - c._oa) / 0.32), 3) : 0;
      // v2.22: a body or a wreck you search: no box drawn, just the ring while you search it
      if (c.body) { if (prog > 0) { const E2 = game.enemies, gr = c.gid != null && E2 && E2.grunts[c.gid], pv = gr && gr._rd ? gr._rd.pts[1] : null, dr = c.did != null && E2 && E2.drones[c.did]; const bx = pv ? pv.x : dr && dr._wr ? dr._wr.x : c.x, by = pv ? pv.y : dr && dr._wr ? dr._wr.y : c.y - 20; g.save(); g.translate(bx, by - 30); g.fillStyle = 'rgba(10,12,16,0.8)'; g.beginPath(); g.arc(0, 0, 11, 0, 7); g.fill(); g.strokeStyle = 'rgba(244,234,214,0.2)'; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 8, 0, 7); g.stroke(); g.strokeStyle = '#ffc83d'; g.beginPath(); g.arc(0, 0, 8, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2); g.stroke(); g.restore(); } continue; }
      if (c.kind === 'chest') {
        this.chest(g, c, t, prog, openK);
        // v2.26: a landed supply crate burns a red flare until someone opens it, so you can find it
        if (c.sup && !c.open) { this.smokePuff(g, c.x + 12, c.y - 30, t); this.after(g, (gg) => { gg.save(); gg.globalCompositeOperation = 'lighter'; this.glow(gg, c.x + 12, c.y - 26, 26 + Math.sin(t * 9) * 4, 'rgba(255,60,40,', 0.75); gg.restore(); }); }
        continue;
      }
      g.save(); g.translate(c.x, c.y);
      if (!c.open) { g.save(); g.globalCompositeOperation = 'lighter'; this.glow(g, 0, -16, 40 + Math.sin(t * 3) * 4, 'rgba(255,150,60,', 0.32); g.restore(); }
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(0, 0, 24, 4, 0, 0, 7); g.fill();
      const lid = c.open ? -14 * openK : -2 * prog;
      A.inkRect(g, -22, -24, 44, 24, '#3a3f45', 2, 3);
      g.fillStyle = '#2a2e33'; g.fillRect(-20, -10, 40, 3);
      g.save(); g.beginPath(); g.rect(-22, -18, 44, 6); g.clip(); for (let k = -30; k < 30; k += 8) { g.fillStyle = '#d8a23a'; g.beginPath(); g.moveTo(k, -18); g.lineTo(k + 4, -18); g.lineTo(k + 10, -12); g.lineTo(k + 6, -12); g.closePath(); g.fill(); } g.restore();
      g.save(); g.translate(0, lid); g.rotate(c.open ? -0.35 * openK : 0); A.inkRect(g, -23, -30, 46, 7, '#4a5057', 2, 2); g.restore();
      g.fillStyle = c.open ? '#3a3a3a' : (Math.sin(t * 6) > 0 ? '#ff9d3d' : '#a8561c'); g.beginPath(); g.arc(14, -5, 2.4, 0, 7); g.fill();
      if (!c.open) { g.font = '700 8px PopT'; g.textAlign = 'center'; g.fillStyle = 'rgba(244,234,214,0.6)'; g.fillText('KORP', -4, -2); }
      g.restore();
    }
    // v2.9: the captive dealer, tied to a post, then following whoever cut the ropes
    if (R.dealer && !(R.dealer.have && !R.dealer.freed)) this.drawDealer(g, R.dealer, t, inView);
    this._me = game.me; if (R.camps) for (const c of R.camps) this.drawCamp(g, c, t, inView);
    if (R.outposts) for (const o of R.outposts) this.drawOutpost(g, o, t, inView);
    if (R.packer && !R.packer.gone && inView(R.packer.x, R.packer.y)) this.drawPacker(g, R.packer, t);
    // v2.13: gear you dropped, with a glow in its rarity colour
    if (R.drops) for (const d of R.drops) {
      if (d.got || !inView(d.x, d.y)) continue;
      const it = kitItem(d.sl, d.id); const col = it ? rarityOf(it).col : '#ffffff';
      g.save(); g.globalAlpha = 0.35 + Math.sin(t * 3) * 0.1; g.fillStyle = col; g.beginPath(); g.ellipse(d.x, d.y - 2, 16, 4, 0, 0, 7); g.fill(); g.restore();
      // v2.34: the item itself, lying on the ground (the same picture as in your inventory)
      { const S = itemSprite(d.sl, d.id); if (S) { g.save(); g.translate(d.x, d.y - 3); if (d.sl === 'tool' || d.sl === 'gun') g.rotate(d.sl === 'tool' ? -Math.PI / 2 : 0); const k = Math.min(1, 26 / Math.max(S.w, S.h)) * (d.sl === 'tool' ? 1 : 0.9); g.translate(0, d.sl === 'tool' ? 0 : -S.h * k * 0.5 + 3); drawItem(g, d.sl, d.id, k); g.restore(); } else { g.save(); g.translate(d.x, d.y - 7); A.inkRect(g, -8, -6, 16, 12, '#4d4232', 2, 5); g.fillStyle = col; g.fillRect(-6, -2, 12, 3); g.restore(); } }
    }
    if (R.trinket && !R.trinket.got && inView(R.trinket.x, R.trinket.y)) {
      const T = R.trinket, bob = Math.sin(t * 2.6) * 2;
      g.save(); g.globalCompositeOperation = 'lighter'; this.glow(g, T.x, T.y + bob, 22, 'rgba(255,230,160,', 0.25); g.restore();
      this.trinketIcon(g, T.i, T.x, T.y + bob, 1.1);
    }
    // v2.12: a friend hiding behind cover, peeking out, until you get them out
    // v2.34: they walked off for good: an empty hiding spot with a note scrawled on the board
    if (R.friend && R.friend.gone && inView(R.friend.x, R.friend.y)) {
      const F = R.friend;
      g.save(); g.translate(F.x - 6, F.y); g.rotate(-0.12); A.inkRect(g, -14, -40, 26, 40, '#4a3a2a', 2, 3); g.fillStyle = '#3a2d20'; g.fillRect(-12, -28, 22, 2); g.fillRect(-12, -14, 22, 2);
      g.fillStyle = '#e8e0c8'; g.fillRect(-9, -36, 16, 12); g.strokeStyle = '#2a2018'; g.lineWidth = 1; g.beginPath(); for (let i = 0; i < 3; i++) { g.moveTo(-7, -33 + i * 3.4); g.lineTo(4 - (i === 2 ? 4 : 0), -33 + i * 3.4); } g.stroke(); g.restore();
      if (F.who === 'chloe') { g.save(); g.globalAlpha = 0.75; g.fillStyle = '#b25ad0'; g.font = '13px Marker'; g.textAlign = 'center'; g.fillText('C.', F.x + 22, F.y - 30); g.restore(); }
    }
    if (R.friend && !R.friend.found && !R.friend.gone && inView(R.friend.x, R.friend.y)) {
      const F = R.friend, cd = charDef(F.who);
      g.save(); g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(F.x, F.y, 22, 4, 0, 0, 7); g.fill(); g.restore();
      this.fig(g, F.x + 4, F.y, { char: F.who, shirt: cd.color }, { anim: 'idle', t: t * 0.6, f: -1, noRacket: true, scale: 0.92 }, cd);
      // a board leaned in front of them
      g.save(); g.translate(F.x - 6, F.y); g.rotate(-0.12); A.inkRect(g, -14, -40, 26, 40, '#4a3a2a', 2, 3); g.fillStyle = '#3a2d20'; g.fillRect(-12, -28, 22, 2); g.fillRect(-12, -14, 22, 2); g.restore();
      const by = F.y - 70 + Math.sin(t * 3) * 3;
      this.after(g, (gg) => { gg.save(); gg.translate(F.x, by); gg.fillStyle = '#ffc83d'; gg.beginPath(); gg.arc(0, 0, 10, 0, 7); gg.fill(); gg.strokeStyle = '#0e0916'; gg.lineWidth = 2; gg.stroke(); gg.fillStyle = '#0e0916'; gg.font = '14px Pop'; gg.textAlign = 'center'; gg.fillText('?', 0, 5); gg.restore(); });
    }
    // v2.15: Stan storms off when the talk goes badly
    if (R.friend && R.friend.leaveT > 0) {
      const F = R.friend, cd = charDef(F.who);
      g.save(); g.globalAlpha = Math.min(1, F.leaveT / 0.8);
      this.fig(g, F.x, F.y, { char: F.who, shirt: cd.color }, { anim: 'run', t: t * 1.6, f: F.leaveDir, noRacket: true, scale: 0.92 }, cd);
      g.restore();
    }
    // scraps and pages (local)
    for (const s of R.scraps) if (!s.got && inView(s.x, s.y)) this.scrap(g, s.x, s.y + Math.sin(t * 4 + s.x * 0.1) * 2, t + s.x);
    for (const p of R.pages) if (!p.got && inView(p.x, p.y)) this.page(g, p.x, p.y + Math.sin(t * 2.4) * 3, t);
    // loose items
    for (const it of R.items) {
      if (it.carrier) continue;
      if (!inView(it.x, it.y)) continue;
      const by = it.y - 18 + Math.sin(t * 3 + it.x) * 3;
      g.save(); g.globalCompositeOperation = 'lighter'; this.glow(g, it.x, by, 46 + Math.sin(t * 5) * 4, 'rgba(255,220,110,', 0.5); g.restore();
      // light beam
      g.save(); g.globalAlpha = 0.25 + Math.sin(t * 3) * 0.08; g.fillStyle = 'rgba(255,240,170,1)'; g.beginPath(); g.moveTo(it.x - 10, it.y); g.lineTo(it.x - 3, it.y - 110); g.lineTo(it.x + 3, it.y - 110); g.lineTo(it.x + 10, it.y); g.fill(); g.restore();
      A.drawItemIcon(g, it.kind, it.x, by, 1.25, ITEMS[it.kind].color);
    }
  }

  drawSlot(g, s, x, y, w, R, game) {
    const done = s.needs.every((n) => s.filled.includes(n));
    const t = this.t;
    if (s.art === 'car' || s.id === 's_van') {
      const col = s.art === 'car' ? '#5b9bd5' : '#e8e0d0';
      const cy = y - 6;
      // v2.22: when you drive off in it: the car rocks as the engine catches, squats back as it pulls away and bobs as it goes
      const X = game.me.ext, drv = X && X.mode === 'drive' && X.slot === s.id ? X : null, xt = drv ? drv.t : 0, fD = s.art === 'car' ? -1 : 1;
      g.save();
      if (!done) { g.translate(0, 4); }
      if (drv) {
        const jit = xt > 0.72 && xt < 1.05 ? Math.sin(xt * 70) * 1.6 : 0, bob = xt > 1.05 ? Math.sin(xt * 17) * 0.8 : 0;
        const squat = xt > 0.95 && xt < 1.8 ? Math.sin((xt - 0.95) / 0.85 * Math.PI) * 0.045 : 0;
        const rearX = fD > 0 ? x + w * 0.2 : x + w * 0.8;
        g.translate(0, jit + bob); g.translate(rearX, y); g.rotate(-squat * fD); g.translate(-rearX, -y);
      }
      const h = 64, by = cy - 30;
      g.fillStyle = 'rgba(10,5,20,0.3)'; g.beginPath(); g.ellipse(x + w / 2, y, w / 2, 6, 0, 0, 7); g.fill();
      g.beginPath();
      if (s.id === 's_van') { g.moveTo(x, by + 24); g.lineTo(x, by - 22); g.lineTo(x + w * 0.7, by - 22); g.lineTo(x + w, by); g.lineTo(x + w, by + 24); }
      else { g.moveTo(x + 4, by + 24); g.lineTo(x + 4, by + 2); g.lineTo(x + w * 0.22, by - 2); g.lineTo(x + w * 0.34, by - 26); g.lineTo(x + w * 0.72, by - 26); g.lineTo(x + w * 0.84, by - 2); g.lineTo(x + w - 4, by + 2); g.lineTo(x + w - 4, by + 24); }
      g.closePath();
      const gr = g.createLinearGradient(0, by - 26, 0, by + 24); gr.addColorStop(0, A.shade(col, 0.3)); gr.addColorStop(0.5, col); gr.addColorStop(1, A.shade(col, -0.35));
      g.fillStyle = gr; g.fill(); g.lineWidth = 3.4; g.strokeStyle = INK; g.stroke();
      g.fillStyle = '#bfe6ff';
      if (s.id === 's_van') {
        A.roundRect(g, x + w * 0.72, by - 16, w * 0.22, 16, 3); g.fill(); g.lineWidth = 2; g.stroke();
        // v2.14: a painted side stripe and Stan's name in hand-painted letters
        g.fillStyle = '#9a6a3a'; g.fillRect(x + 3, by + 11, w * 0.68, 4); g.fillStyle = '#c8955a'; g.fillRect(x + 3, by + 16, w * 0.68, 2);
        g.save(); g.translate(x + 16, by + 4); g.rotate(-0.06); g.font = 'italic 700 15px Pop'; g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillText("Stan's", 1.5, 1.5); g.fillStyle = '#7a4a22'; g.fillText("Stan's", 0, 0); g.restore();
      }
      else { A.roundRect(g, x + w * 0.36, by - 21, w * 0.16, 17, 2); g.fill(); g.lineWidth = 2; g.stroke(); A.roundRect(g, x + w * 0.55, by - 21, w * 0.16, 17, 2); g.fill(); g.stroke(); }
      // v2.22: the driver in the window once you're in, and the door that swings open for you
      if (drv && xt > 0.66) { const wx0 = s.id === 's_van' ? x + w * 0.8 : x + w * 0.44, wy0 = s.id === 's_van' ? by - 9 : by - 13; g.fillStyle = 'rgba(14,16,22,0.85)'; g.beginPath(); g.arc(wx0, wy0, 5.5, 0, 7); g.fill(); g.fillRect(wx0 - 6, wy0 + 3, 12, 6); }
      if (drv && xt > 0.38 && xt < 0.78) { const k = Math.sin((xt - 0.38) / 0.4 * Math.PI), dx0 = s.id === 's_van' ? x + w * 0.72 : x + w * 0.36, dw = w * 0.2; g.save(); g.fillStyle = '#0d0f14'; g.fillRect(dx0, by - 20, dw, 42); g.translate(dx0 + (fD > 0 ? dw : 0), 0); g.scale(1 - k * 0.75, 1); g.fillStyle = A.shade(col, -0.15); g.strokeStyle = INK; g.lineWidth = 2.4; g.fillRect(fD > 0 ? -dw : 0, by - 20, dw, 42); g.strokeRect(fD > 0 ? -dw : 0, by - 20, dw, 42); g.restore(); }
      const spin = drv ? extDrive(xt) / 13 * -fD : 0;
      for (const wx of [x + w * 0.2, x + w * 0.8]) { g.fillStyle = '#26232b'; g.beginPath(); g.arc(wx, by + 24, 13, 0, 7); g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke(); if (drv) { g.strokeStyle = '#5c5c68'; g.lineWidth = 2; for (let k = 0; k < 3; k++) { const a = spin + k * 2.094; g.beginPath(); g.moveTo(wx, by + 24); g.lineTo(wx + Math.cos(a) * 10, by + 24 + Math.sin(a) * 10); g.stroke(); } } g.fillStyle = '#9a9aa6'; g.beginPath(); g.arc(wx, by + 24, 5, 0, 7); g.fill(); }
      if (done) { g.fillStyle = '#fff4b0'; g.fillRect(x + w - 10, by + 4, 7, 7); g.save(); g.globalCompositeOperation = 'lighter'; this.glow(g, x + w + 20, by + 8, 60, 'rgba(255,240,170,', 0.5); g.restore(); }
      else { g.save(); g.globalAlpha = 0.7; this.smokePuff(g, x + w - 20, by - 10, t); g.restore(); }
      g.restore();
      if (!drv) this.afterUI(g, (gg) => this.slotNeeds(gg, s, x + w / 2, by - 60));
      return;
    }
    // machines: fusebox, radio, generator, terminal, bank
    const h = s.id === 's_term' ? 70 : 56;
    const bx = x + 2, bw = Math.max(w - 4, 56), by = y - h;
    this.box(g, bx, by, bw, h, done ? '#4a6a5a' : '#5a5664', 5);
    this.led(g, bx + bw - 10, by + 10, 3.5, done ? '#5aff8a' : (Math.sin(t * 6) > 0 ? '#ff4a4a' : '#7a2020'));
    g.fillStyle = '#16121c'; A.roundRect(g, bx + 8, by + 18, bw - 16, h - 28, 3); g.fill();
    if (done) { g.fillStyle = 'rgba(90,255,140,0.8)'; for (let k = 0; k < 3; k++) g.fillRect(bx + 12, by + 24 + k * 8, (bw - 24) * (0.4 + 0.6 * Math.abs(Math.sin(t * 3 + k))), 4); g.save(); g.globalCompositeOperation = 'lighter'; this.glow(g, bx + bw / 2, by + h / 2, 70, 'rgba(90,255,140,', 0.35); g.restore(); }
    this.afterUI(g, (gg) => this.slotNeeds(gg, s, bx + bw / 2, by - 22));
  }

  slotNeeds(g, s, cx, cy) {
    const need = s.needs;
    const gap = 34, x0 = cx - ((need.length - 1) * gap) / 2;
    g.save();
    // v2.14: the name sits on a small tag with a pointer, in the game's look
    { g.font = '700 13px Pop'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const lw = g.measureText(s.label).width + 26, ly = cy - 30, done0 = need.every((n) => s.filled.includes(n));
      g.fillStyle = 'rgba(12,14,19,0.9)'; g.fillRect(cx - lw / 2, ly - 10, lw, 20);
      g.beginPath(); g.moveTo(cx - 5, ly + 10); g.lineTo(cx + 5, ly + 10); g.lineTo(cx, ly + 15); g.closePath(); g.fill();
      g.fillStyle = done0 ? '#5dff7a' : '#ffc83d'; g.fillRect(cx - lw / 2, ly - 10, 3, 20);
      g.strokeStyle = 'rgba(255,240,207,0.18)'; g.lineWidth = 1; g.strokeRect(cx - lw / 2 + 0.5, ly - 9.5, lw - 1, 19);
      g.fillStyle = '#f4ead6'; g.fillText(s.label, cx + 2, ly + 0.5); g.textBaseline = 'alphabetic';
      g.font = '15px Pop'; g.fillStyle = '#fffdf6'; g.strokeStyle = INK; g.lineWidth = 4; }
    need.forEach((n, i) => {
      const x = x0 + i * gap, ok = s.filled.includes(n);
      g.fillStyle = ok ? 'rgba(90,200,110,0.9)' : 'rgba(20,16,28,0.6)'; g.beginPath(); g.arc(x, cy, 15, 0, 7); g.fill(); g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke();
      g.globalAlpha = ok ? 1 : 0.45; A.drawItemIcon(g, n, x, cy, 0.8, ITEMS[n].color); g.globalAlpha = 1;
      if (ok) { g.strokeStyle = '#fafafa'; g.lineWidth = 3; g.beginPath(); g.moveTo(x + 4, cy + 8); g.lineTo(x + 8, cy + 12); g.lineTo(x + 15, cy + 2); g.stroke(); }
    });
    g.restore();
  }

  closet(g, c, occupied) {
    const x = c.x, y = c.y, t = this.t;
    const shake = occupied ? Math.sin(t * 30) * 0.6 : 0;
    g.save(); g.translate(x + shake, y);
    const k = c.kind;
    if (k === 'dumpster') {
      this.box(g, -38, -46, 76, 46, '#3c8a4a', 4);
      g.fillStyle = '#2e6e3a'; g.beginPath(); g.moveTo(-42, -46); g.lineTo(42, -50); g.lineTo(40, -56); g.lineTo(-40, -52); g.closePath(); g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
      // v2.14: ribs, wheels and a riveted metal plate instead of flat text
      g.strokeStyle = 'rgba(0,0,0,0.28)'; g.lineWidth = 2; for (const rx of [-26, -13, 13, 26]) { g.beginPath(); g.moveTo(rx, -42); g.lineTo(rx, -4); g.stroke(); }
      for (const wx of [-28, 28]) { g.fillStyle = '#1e1c22'; g.beginPath(); g.arc(wx, -1, 4, 0, 7); g.fill(); }
      g.save(); g.translate(0, -24); g.rotate(-0.025);
      g.fillStyle = '#c9ced4'; A.roundRect(g, -21, -9, 42, 18, 3); g.fill(); g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
      g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 1; A.roundRect(g, -18.5, -6.5, 37, 13, 2); g.stroke();
      g.fillStyle = '#7d848c'; for (const [rx, ry] of [[-17, -5], [17, -5], [-17, 5], [17, 5]]) { g.beginPath(); g.arc(rx, ry, 1.1, 0, 7); g.fill(); }
      g.fillStyle = '#2e6e3a'; g.fillRect(-13, -4, 5, 7); g.fillRect(-14, -5.5, 7, 1.6);
      g.font = '700 10px Pop'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = '#25502e'; g.fillText('Trash', -5, 0.5);
      g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(6, -6); g.lineTo(15, 2); g.stroke();
      g.restore(); g.textBaseline = 'alphabetic';
    } else if (k === 'fridge') {
      this.box(g, -22, -84, 44, 84, '#e8eef2', 8); g.strokeStyle = INK; g.lineWidth = 2.5; g.beginPath(); g.moveTo(-22, -54); g.lineTo(22, -54); g.stroke(); g.fillStyle = INK; g.fillRect(12, -76, 4, 16); g.fillRect(12, -46, 4, 20);
    } else if (k === 'phonebooth') {
      this.box(g, -22, -92, 44, 92, '#e2453c', 4); g.fillStyle = 'rgba(190,230,255,0.6)'; g.fillRect(-15, -76, 30, 56); g.font = '10px Pop'; g.fillStyle = '#fafafa'; g.textAlign = 'center'; g.fillText('PHONE', 0, -82);
    } else if (k === 'portapotty') {
      this.box(g, -22, -90, 44, 90, '#5b9bd5', 6); g.fillStyle = INK; g.beginPath(); g.arc(0, -78, 4, 0, Math.PI); g.fill();
    } else if (k === 'shed') {
      this.box(g, -34, -70, 68, 70, '#9a6a3a', 3); g.fillStyle = '#6e4a2c'; g.beginPath(); g.moveTo(-40, -70); g.lineTo(0, -92); g.lineTo(40, -70); g.closePath(); g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
    } else if (k === 'boiler') {
      this.box(g, -26, -80, 52, 80, '#8a8a92', 22); g.fillStyle = '#ff8a2c'; g.fillRect(-10, -30, 20, 8);
    } else if (k === 'locker') {
      this.box(g, -18, -86, 36, 86, '#5a7a9a', 3); g.fillStyle = INK; for (let l = 0; l < 4; l++) g.fillRect(-10, -76 + l * 5, 20, 2); g.fillRect(8, -46, 4, 10);
    } else {
      this.box(g, -26, -88, 52, 88, '#a0704a', 4); g.strokeStyle = INK; g.lineWidth = 2.5; g.beginPath(); g.moveTo(0, -84); g.lineTo(0, -4); g.stroke(); g.fillStyle = '#e8c227'; g.beginPath(); g.arc(-5, -44, 2.5, 0, 7); g.arc(5, -44, 2.5, 0, 7); g.fill();
    }
    if (occupied) {
      // v2.9: someone inside: a dark gap where the door or lid is pushed open a crack, and two eyes peeking out
      const EY = { dumpster: -45, fridge: -66, phonebooth: -58, portapotty: -70, shed: -46, boiler: -52, locker: -68 }[k] ?? -58;
      const blink = (t * 0.7 + c.id * 0.37) % 3 < 0.12;
      g.fillStyle = 'rgba(4,3,8,0.92)';
      if (k === 'dumpster') { g.save(); g.translate(-40, -50); g.rotate(-0.12); g.fillRect(0, 0, 82, 7); g.restore(); }
      else g.fillRect(-9, EY - 7, 18, 14);
      if (!blink) {
        g.save(); g.globalCompositeOperation = 'lighter'; this.glow(g, 0, EY, 14, 'rgba(255,240,210,', 0.35); g.restore();
        g.fillStyle = '#f6f1e6'; g.beginPath(); g.ellipse(-4, EY, 2.4, 1.8, 0, 0, 7); g.ellipse(4, EY, 2.4, 1.8, 0, 0, 7); g.fill();
        g.fillStyle = '#1a1520'; g.beginPath(); g.arc(-3.4 + Math.sin(t * 0.8) * 0.8, EY, 1, 0, 7); g.arc(4.6 + Math.sin(t * 0.8) * 0.8, EY, 1, 0, 7); g.fill();
      } else { g.strokeStyle = '#f6f1e6'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-6, EY); g.lineTo(-2, EY); g.moveTo(2, EY); g.lineTo(6, EY); g.stroke(); }
    }
    g.restore();
  }

  anchor(g, x, y, usable) {
    g.save();
    if (usable) { g.globalCompositeOperation = 'lighter'; this.glow(g, x, y, 36 + Math.sin(this.t * 5) * 4, 'rgba(120,220,255,', 0.45); g.globalCompositeOperation = 'source-over'; }
    g.fillStyle = '#c9ced4'; g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); g.stroke();
    g.fillStyle = INK; g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fill();
    g.restore();
  }

  pickup(g, kind, x, y) {
    g.save(); g.translate(x, y); g.strokeStyle = INK; g.lineWidth = 2.5;
    if (kind === 'juice') { this.box(g, -8, -11, 16, 22, '#ee8a2c', 2); g.fillStyle = '#fafafa'; g.fillRect(-5, -4, 10, 6); g.beginPath(); g.moveTo(4, -11); g.lineTo(7, -18); g.stroke(); }
    else if (kind === 'corks') { for (let k = 0; k < 3; k++) { g.fillStyle = '#c9a26b'; g.beginPath(); A.roundRect(g, -10 + k * 7, -6 + (k % 2) * 4, 7, 10, 2); g.fill(); g.stroke(); } }
    else if (kind === 'grenade') { g.fillStyle = '#4f8a4a'; g.beginPath(); g.ellipse(0, 2, 9, 11, 0, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#8a8a8a'; g.fillRect(-4, -13, 8, 5); g.strokeRect(-4, -13, 8, 5); g.beginPath(); g.arc(7, -11, 4, 0, 7); g.stroke(); }
    g.restore();
  }

  scrap(g, x, y, t) {
    g.save(); g.translate(x, y); g.rotate(t * 1.5);
    g.fillStyle = '#f2c230'; g.strokeStyle = INK; g.lineWidth = 2;
    g.beginPath(); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; g.lineTo(Math.cos(a) * 7, Math.sin(a) * 7); } g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.arc(0, 0, 2.6, 0, 7); g.fillStyle = '#8a6a10'; g.fill();
    g.restore();
    if (Math.sin(t * 3) > 0.9) { g.fillStyle = '#fff'; g.beginPath(); g.arc(x + 4, y - 4, 1.6, 0, 7); g.fill(); }
  }

  page(g, x, y, t) {
    g.save(); g.globalCompositeOperation = 'lighter'; this.glow(g, x, y, 44, 'rgba(255,255,220,', 0.45); g.restore();
    g.save(); g.translate(x, y); g.rotate(Math.sin(t * 1.8) * 0.12);
    A.inkRect(g, -13, -17, 26, 34, '#fffdf2', 2.5, 7);
    g.strokeStyle = 'rgba(91,155,213,0.6)'; g.lineWidth = 1; for (let l = -11; l < 15; l += 5) { g.beginPath(); g.moveTo(-10, l); g.lineTo(10, l); g.stroke(); }
    g.strokeStyle = INK; g.lineWidth = 1.6; g.beginPath(); g.arc(-2, -6, 4, 0, 7); g.moveTo(-2, -2); g.lineTo(-2, 8); g.stroke();
    g.restore();
  }

  box(g, x, y, w, h, col, r = 4) {
    A.roundRect(g, x, y, w, h, r);
    const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, A.shade(col, 0.22)); gr.addColorStop(0.5, col); gr.addColorStop(1, A.shade(col, -0.32));
    g.fillStyle = gr; g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
  }

  smokePuff(g, x, y, t) {
    for (let k = 0; k < 4; k++) { const p = (t * 0.6 + k / 4) % 1; g.fillStyle = `rgba(80,75,90,${0.5 * (1 - p)})`; g.beginPath(); g.arc(x + p * 16, y - p * 50, 6 + p * 14, 0, 7); g.fill(); }
  }

  // ------------------------------------------------------------ actors
  drawActors(g, game) {
    const t = this.t;
    const E = game.enemies;
    // drones' spotlight cones first (additive)
    if (E) {
      // v2.57: light (cones and glows) goes on the frame itself, not on the people layer, so the pixel look doesn't outline it
      const lg = this._mainG || g;
      lg.save(); lg.globalCompositeOperation = 'lighter';
      for (const d of E.drones) { if (d.dead) continue; const P = this.beamPoly(game.world, d); if (P.on) this.beamDraw(lg, P, d, t); }
      lg.restore();
    }
    // v2.11 Ticks
    if (E && E.ticks) for (const tk of E.ticks) this.tick(g, tk, t);
    // grunts
    if (E) for (const gr of E.grunts) {
      const x = gr.rx + 11, feet = gr.ry + 44;
      // v2.33: nothing shows which guard has the cage key: you find out by searching them
      // v2.13: the rifle and radio he dropped when he went down
      if (gr.gunAt) { g.save(); g.translate(gr.gunAt.x - 4, gr.gunAt.y - 4); g.rotate(0.06); drawItem(g, 'npc', 'rifle', 0.9); g.restore(); }
      if (gr.radioAt) { g.save(); g.translate(gr.radioAt.x, gr.radioAt.y - 4); g.fillStyle = '#2b2f36'; g.strokeStyle = '#0a0a0c'; g.lineWidth = 1.3; g.beginPath(); g.rect(-3.5, -4, 7, 8); g.fill(); g.stroke(); g.beginPath(); g.moveTo(2, -4); g.lineTo(2, -11); g.stroke(); g.fillStyle = (t * 2) % 1 < 0.5 ? '#ff4a3a' : '#5a1a14'; g.fillRect(-2, -2.5, 2, 2); g.restore(); }
      if (gr.ko > 0) {
        // v2.22: knocked out, he goes limp like a ragdoll: flies with the hit, bounces and flops to rest
        if (!gr._rd) { const mb = game.me.body, side = Math.sign(x - (mb.x + mb.w / 2)) || -(gr.f || 1); gr._rd = makeRagdoll(x, feet, gr.f || 1, Math.abs(x - (mb.x + mb.w / 2)) < 160 ? side : -(gr.f || 1), (gr.id + 1) * 0.137 + (gr.kos || 0) * 0.31); }
        const rd = gr._rd, now = this.t; const n = Math.min(4, Math.round(((now - (rd._lt ?? now - 1 / 60)) * 60))); rd._lt = now; if (n > 0) stepRagdoll(rd, game.world, n);
        // once he lands, the host moves him to where his body is, so he gets up there
        if (rd.sleep && !rd._moved && game.net.isHost) { rd._moved = 1; const pv = ragPelvis(rd), gy = game.world.groundBelow(pv.x, gr.y + 10); if (gy != null && Math.abs(gy - (gr.y + gr.h)) < 34) gr.x = pv.x - 11; }
        drawRagdoll(g, rd); const hd = ragHead(rd); this.stars(g, hd.x, hd.y - 4);
        // v2.16: no wake-up ring over knocked-out soldiers (fimi asked)
        continue;
      }
      if (gr._rd) { const hd = ragHead(gr._rd), pv = ragPelvis(gr._rd); gr._rside = Math.sign(hd.x - pv.x) || -(gr.f || 1); gr._rd = null; }
      // v2.39: getting up after a knock-out: dazed on the ground with stars, up on one knee, then a slow wobbly stand
      if (gr.rise > 0) {
        if (gr._riseAt == null) { gr._riseAt = this.t; gr._riseLen = gr.rise; }
        const k = Math.min(1, (this.t - gr._riseAt) / Math.max(1, gr._riseLen || 4.5)), side = gr._rside || -(gr.f || 1);
        this.riseFig(g, x, feet, {}, null, k, side, { red: true, soldier: true, rifle: false, noRacket: true, seed: gr.id, t: t + gr.id }, true);
        continue;
      }
      gr._riseAt = null;
      const hitk = gr.fl > 0 ? Math.min(1, gr.fl / 0.12) : 0;
      // v2.15: soldiers walk and run with their legs when they move, instead of sliding along standing still
      const gdx = gr._lx == null ? 0 : gr.rx - gr._lx; gr._lx = gr.rx;
      gr._spd = (gr._spd || 0) * 0.8 + Math.abs(gdx) / Math.max(1 / 120, this._dt || 1 / 60) * 0.2;
      const moving = gr._spd > 18, ganim = hitk ? 'stun' : gr.helpT > 0 && gr.help != null ? 'hide' : moving ? 'run' : 'idle';
      this.fig(g, x - gr.f * 4 * hitk, feet, {}, { anim: ganim, walk: moving && gr._spd <= 80, t: (moving ? t * (gr._spd > 80 ? 1 : 0.62) : t) + gr.id, f: gr.f, vx: moving ? gr.f * gr._spd : 0, red: true, soldier: true, rifle: !gr.gunAt && !gr.cuff, carry: !!gr.cuff, chase: gr.cuff ? 0 : gr.aim, noRacket: true, seed: gr.id, flash: gr.fl > 0.06 ? 1 : 0, hurt: hitk > 0 });
      if (gr.type === 'shield') this.riotShield(g, x + gr.f * 13, feet - 26, gr.f, gr.guardT > 0);
      // v2.39: rifle-butt swing: he pulls the rifle back (a red mark warns you), then a quick swoosh in front of him
      { const gt = game.time || 0;
        if (gr.buttUp != null && gt - gr.buttUp < 0.8) { const k = Math.min(1, (gt - gr.buttUp) / 0.25); g.save(); g.globalAlpha = 0.9; g.fillStyle = '#e2453c'; g.font = '800 15px Cond'; g.textAlign = 'center'; g.fillText('!', x, feet - 64 - k * 3); g.strokeStyle = 'rgba(226,69,60,0.75)'; g.lineWidth = 2.2; g.beginPath(); g.arc(x - gr.f * 6, feet - 30, 13, gr.f > 0 ? Math.PI * 0.9 : -Math.PI * 0.1, gr.f > 0 ? Math.PI * 1.35 : Math.PI * 0.35 - Math.PI * 0.2); g.stroke(); g.restore(); }
        if (gr.buttHit != null && gt - gr.buttHit < 0.2) { const k = (gt - gr.buttHit) / 0.2; g.save(); g.globalAlpha = 1 - k; g.strokeStyle = '#fff3d6'; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); if (gr.f > 0) g.arc(x + 8, feet - 30, 20, -Math.PI * 0.55, Math.PI * 0.25); else g.arc(x - 8, feet - 30, 20, Math.PI * 0.75, Math.PI * 1.55); g.stroke(); g.restore(); } }
      // v2.30: pips count against the soldier's real health (later chapters, the captain and Overrun have more than 3)
      { const mx = game.gruntHp ? game.gruntHp(gr) : 3, hp = gr.hp ?? mx; if (hp < mx && hp > 0) this.pips(g, x, feet - 64, Math.min(hp, mx), mx); }
      this.statusFx(g, x, feet - 76, gr);
      // v2.27: the Free Roam bounty: a Korp Captain with a gold band and a gold mark over his head
      if (game.R && game.R.free && gr.id === game.R.bountyId && !game.R.bountyDone) {
        g.fillStyle = '#ffc83d'; g.fillRect(x - 8, feet - 33, 16, 3);
        const by = feet - 80 + Math.sin(t * 3) * 2;
        { const lg = this._mainG || g; lg.save(); lg.globalCompositeOperation = 'lighter'; this.glow(lg, x, by, 18, 'rgba(255,200,60,', 0.35); lg.restore(); }
        g.fillStyle = '#ffc83d'; g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, r = k % 2 ? 4 : 9; g.lineTo(x + Math.cos(a) * r, by + Math.sin(a) * r); } g.closePath(); g.stroke(); g.fill();
        g.font = '700 9px PopT'; g.textAlign = 'center'; g.fillStyle = '#ffd97a'; g.fillText('CAPTAIN', x, by - 13); g.textAlign = 'left';
      }
      // the gun
      // v2.39: no red dotted line out of the gun any more (fimi). While he aims, a small pale glint blinks at the muzzle instead
      if (gr.aim) { const gx = x + gr.f * 31, gy = feet - 35, k = 0.55 + 0.45 * Math.sin(t * 18 + gr.id); this.after(g, (gg) => { gg.save(); gg.globalCompositeOperation = 'lighter'; this.glow(gg, gx, gy, 12, 'rgba(255,244,214,', 0.5 * k); gg.restore(); gg.save(); gg.translate(gx, gy); gg.fillStyle = `rgba(255,248,226,${0.6 + 0.4 * k})`; gg.beginPath(); for (let q = 0; q < 8; q++) { const a = q * Math.PI / 4, r = q % 2 ? 1.2 : 3.6 * k + 1.4; gg.lineTo(Math.cos(a) * r, Math.sin(a) * r); } gg.closePath(); gg.fill(); gg.restore(); }); }
    }
    // v2.13: the Korp helicopter bringing the Enforcer in on a rope ladder
    const HL = game.R && game.R.heli;
    if (HL && HL.t < 9) {
      const inK = Math.min(1, HL.t / 2.4), outK = HL.t > 6.5 ? (HL.t - 6.5) / 2.5 : 0;
      const hx = HL.x + 40 - (1 - inK) * 420 + outK * 520, hy = HL.gy - 190 - Math.sin(t * 2) * 3;
      g.save(); g.translate(hx, hy);
      g.fillStyle = 'rgba(255,240,200,0.06)'; g.beginPath(); g.moveTo(-18, 14); g.lineTo(18, 14); g.lineTo(60, 200); g.lineTo(-60, 200); g.closePath(); g.fill();
      g.fillStyle = '#14161b'; g.strokeStyle = '#050507'; g.lineWidth = 2;
      g.beginPath(); g.ellipse(0, 0, 34, 14, 0, 0, 7); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(30, -2); g.lineTo(78, -6); g.lineTo(80, 2); g.lineTo(30, 6); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#e2453c'; g.beginPath(); g.arc(-6, 2, 4, 0, 7); g.fill();
      g.fillStyle = 'rgba(160,200,230,0.35)'; g.beginPath(); g.ellipse(-20, -2, 10, 7, 0, 0, 7); g.fill();
      const rs = (t * 40) % 1; g.strokeStyle = 'rgba(200,205,210,0.55)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(-60 + rs * 6, -18); g.lineTo(60 - rs * 6, -18); g.stroke();
      g.fillStyle = '#050507'; g.fillRect(-2, -18, 4, 6);
      // the rope ladder while it hovers
      if (inK >= 1 && !outK) { const len = Math.min(170, (HL.t - 2.4) * 160); g.strokeStyle = '#6b5a3a'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(-6, 12); g.lineTo(-6, 12 + len); g.moveTo(6, 12); g.lineTo(6, 12 + len); g.stroke(); for (let yy = 22; yy < 12 + len; yy += 10) { g.beginPath(); g.moveTo(-6, yy); g.lineTo(6, yy); g.stroke(); } }
      g.restore();
    }
    // sentry turrets
    // v2.29: a turret's laser reaches about 9 tiles, so one further off screen than that is not drawn
    if (E) for (const tu of E.turrets || []) if (this.inView(tu.x, tu.y, 320, 320)) this.turret(g, tu, game);
    // turret status effects (burn / shocked)
    if (E) for (const tu of E.turrets || []) if (this.inView(tu.x, tu.y, 320, 320)) this.statusFx(g, tu.x + tu.w / 2, tu.y - 30, tu);
    // drones are drawn with the props; their alarm glow goes here
    if (E) for (const d of E.drones) {
      if (!d.dead && d.alert) { const lg = this._mainG || g; lg.save(); lg.globalCompositeOperation = 'lighter'; this.glow(lg, d.rx, d.ry + 2, 30, 'rgba(255,60,40,', 0.6); lg.restore(); }
      // v2.12: a clean tag over a drone that is calling the Korp: CALLING, the seconds left and a bar that fills.
      // When you break its line of sight the tag turns into a short SIGNAL LOST and fades.
      d.cutT = d.cutAt != null ? Math.max(0, 1.6 - (game.time - d.cutAt)) : 0;
      if (!d.dead && (d.call > 0 || d.cutT > 0)) this.after(g, (gg) => this.callTag(gg, d));
      this.statusFx(g, d.rx + d.w / 2, d.ry - 40, d);
    }
    // the Enforcer (bot)
    if (E && E.enf) {
      const en = E.enf, R = game.R;
      const x = en.rx + en.w / 2, feet = en.ry + en.h;
      if (R && !R.released) {
        // waiting in his cage: shadowy, with a countdown
        // v2.3: he is not in the raid yet; a drone call or a Korp sweep brings him in
      } else {
        const stunned = game.net.isHost ? en.stun > 0 : en.stunned;
        const chase = game.net.isHost ? en.st === 'chase' : en.chase;
        const anim = en.a === 'lift' ? 'lift' : stunned ? 'stun' : en.a === 'laugh' ? 'idle' : en.a || 'idle';
        if (chase) { const g = this._mainG || this.g; g.save(); g.globalCompositeOperation = 'lighter'; this.glow(g, x, feet - 50, 70, 'rgba(255,40,30,', 0.25 + Math.sin(t * 10) * 0.08); g.restore(); }
        this.fig(g, x, feet, {}, { anim, t, f: en.f, scale: 1.2, red: true, soldier: true, boss: true, seed: 3, chase, vx: chase ? en.f * 200 : 0, noRacket: true, laugh: en.a === 'laugh' });
        if (stunned && en.a !== 'lift') this.stars(g, x, feet - 80);
      }
    }
    // remote players
    for (const p of game.players.values()) {
      if (!p.seen || p.rm !== game.scene || p.out || p.es) continue;
      if (p.hd !== null && p.hd !== undefined) continue;
      const cd = charDef(p.look && p.look.char);
      const x = p.rx + p.w / 2, feet = p.ry + p.h;
      if (p.dib) {
        this.fig(g, x, feet, {}, { anim: p.a, t, f: p.f, scale: 1.2, red: true, soldier: true, boss: true, seed: 3, chase: true, vx: p.vx, noRacket: true });
      } else {
        // v2.9: remote swings and shots play their full animation from the moment they start
        if (p.sw && !p._sw0) p._swT = 0.22; p._sw0 = p.sw; p._swT = Math.max(0, (p._swT || 0) - 1 / 60);
        if (p.sh && !p._sh0) p._shT = 0.24; p._sh0 = p.sh; p._shT = Math.max(0, (p._shT || 0) - 1 / 60);
        p.crK = (p.crK || 0) + ((p.cr && !p.dn ? 1 : 0) - (p.crK || 0)) * 0.3;
        if (!this.ragFig(g, 'p' + p.pid, x, feet, p.look || {}, cd, p.f, p.vx, p.dn ? 'down' : p.a, game.world)) this.fig(g, x, feet, p.look || {}, { anim: p.dn ? 'down' : p.a, crouch: p.crK > 0.02 ? p.crK : 0, t: t + 0.37, f: p.f, swing: p._swT > 0 ? p._swT / 0.22 : 0, dir: p.sd === 1 ? 'up' : p.sd === 2 ? 'down' : 'side', shoot: p._shT > 0 ? p._shT / 0.24 : 0, shootUp: p.sh === 2, carry: !!p.car, gun: !!(p.look && p.look.gun && p.look.gun !== 'none'), seed: 5 }, cd);
        if (p.car) A.drawItemIcon(g, p.car, x, feet - 74 + Math.sin(t * 4) * 2, 0.9, ITEMS[p.car] && ITEMS[p.car].color);
        if (p.dn) this.downRing(g, x, feet, p, game);
      }
      if (p.emo && p.emoT > 0) A.speechBubble(g, p.emo, x, feet - (p.dib ? 82 : 62), SPEAKER_COL.me);
    }
    // v2.12: Stan, your helper
    // v2.13: Chloe marks the soldiers and drones she has spotted
    const EN = game.enemies;
    if (EN && game.R && game.R.chloe) {
      const mark = (x, y, k) => { const a = Math.min(1, k), bob = Math.sin(t * 7) * 2; this.after(g, (gg) => { gg.save(); gg.globalAlpha = 0.85 * a; gg.fillStyle = '#ff7a6b'; gg.strokeStyle = '#0e0916'; gg.lineWidth = 2; gg.beginPath(); gg.moveTo(x - 7, y - 12 + bob); gg.lineTo(x + 7, y - 12 + bob); gg.lineTo(x, y - 2 + bob); gg.closePath(); gg.fill(); gg.stroke(); gg.restore(); }); };
      for (const gr of EN.grunts) if (gr.ping > 0 && !(gr.ko > 0)) mark(gr.x + 11, gr.y - 22, gr.ping);
      for (const d of EN.drones) if (d.ping > 0 && !(d.dead > 0)) mark(d.x, d.y - 30, d.ping);
    }
    for (const ST of [game.R && game.R.stan, game.R && game.R.chloe, game.R && game.R.rival]) {
    // (tucked into a hiding spot he is not drawn; ducked down in the open he crouches low and dim)
    if (ST && !ST.gone && !(ST.hide && (ST.hide.with != null || (ST.hide.hid && ST.hide.cl != null)))) {
      const who = ST.who || 'stan', sb = ST.body, cd = charDef(who), blook = who === 'chloe' ? { char: 'chloe', shirt: cd.color, tool: 'none' } : { char: 'stan', shirt: cd.color, tool: 'bat' };
      if (ST.hide && ST.hide.hid) { g.save(); g.globalAlpha = 0.5; g.translate(sb.x + sb.w / 2, sb.y + sb.h); g.scale(1, 0.7); g.translate(-(sb.x + sb.w / 2), -(sb.y + sb.h)); this.fig(g, sb.x + sb.w / 2, sb.y + sb.h, blook, { anim: 'fall', t: t + 1.3, f: sb.facing || 1, dir: 'side', seed: 4, noRacket: who === 'chloe' }, cd); g.restore(); }
      else if (this.ragFig(g, 'f' + who, sb.x + sb.w / 2, sb.y + sb.h, blook, cd, sb.facing || 1, sb.vx, ST.thrown ? 'thrown' : 'idle', game.world)) { /* v2.32: thrown by the Enforcer */ }
      else if (ST.cuffed) {
        // v2.32: cuffed where they landed, hands behind the back, until you get the cuffs off
        this.fig(g, sb.x + sb.w / 2, sb.y + sb.h, blook, { anim: 'idle', t: t + 1.3, f: sb.facing || 1, dir: 'side', seed: 4, noRacket: true, crouch: 0, crStyle: who }, cd);
        this.cuffs(g, sb.x + sb.w / 2, sb.y + sb.h, sb.facing || 1, 0);
        if (ST.sayT > 0 && ST.say && game.fightT <= 0) { const L = talkLife(ST.say); this.drawTalk(g, { talks: [{ text: ST.say, x: sb.x + sb.w / 2, y: sb.y - 6, who: who, t: Math.max(0, L - ST.sayT), life: L }] }); }
      }
      else {
      const aim = ST.aimT > 0 && !ST.rival;
      this.fig(g, sb.x + sb.w / 2, sb.y + sb.h, aim ? { ...blook, gun: who === 'chloe' ? 'dart' : 'sling' } : blook, { anim: ST.anim, t: t + 1.3, f: sb.facing || 1, swing: ST.swingT > 0 ? ST.swingT / 0.22 : 0, dir: 'side', seed: 4, noRacket: who === 'chloe', crouch: ST.crouch || 0, crStyle: who, gun: aim ? (who === 'chloe' ? 'dart' : 'sling') : false, shoot: aim ? Math.max(0.01, (ST.shootT || 0) / 0.24) : 0, shootUp: aim && !!ST.aimUp }, cd);
      if (ST.sayT > 0 && ST.say && game.fightT <= 0) { const L = talkLife(ST.say); this.drawTalk(g, { talks: [{ text: ST.say, x: sb.x + sb.w / 2, y: sb.y - 6, who: who, t: Math.max(0, L - ST.sayT), life: L }] }); }
      if (ST.point) { const P = ST.point, bob = Math.sin(t * 6) * 4; g.save(); g.fillStyle = '#ffc83d'; g.strokeStyle = '#0e0916'; g.lineWidth = 2; g.beginPath(); g.moveTo(P.x - 8, P.y - 18 + bob); g.lineTo(P.x + 8, P.y - 18 + bob); g.lineTo(P.x, P.y - 6 + bob); g.closePath(); g.fill(); g.stroke(); g.restore(); }
      }
    }
    }
    // me
    const m = game.me;
    if (m.ext && m.ext.t < 3.2) this.drawExtraction(g, game, m.ext);
    if (m.lureAim && m.hidden !== null && !(m.escaped || m.out)) this.lureArc(g, game, m);
    if (!(m.escaped || m.out) && m.hidden === null) {
      const b = m.body;
      const x = b.x + b.w / 2, feet = b.y + b.h;
      const blink = m.invuln > 0 && Math.floor(t * 18) % 2 === 0;
      const cd = charDef(m.look.char);
      if (m.isDiboy) {
        this.fig(g, x, feet, {}, { anim: m.stun > 0 ? 'stun' : m.anim, t, f: b.facing, scale: 1.2, red: true, soldier: true, boss: true, seed: 3, chase: m.lungeT > 0 || Math.abs(b.vx) > 100, vx: b.vx, noRacket: true, alpha: blink ? 0.4 : 1 });
        if (m.stun > 0) this.stars(g, x, feet - 80);
      } else {
        if (b.grapple) { g.strokeStyle = INK; g.lineWidth = 3.5; g.beginPath(); g.moveTo(x, b.y + 14); g.lineTo(b.grapple.x, b.grapple.y); g.stroke(); g.strokeStyle = '#c9a26b'; g.lineWidth = 1.8; g.beginPath(); g.moveTo(x, b.y + 14); g.lineTo(b.grapple.x, b.grapple.y); g.stroke(); }
        for (const gh of m.ghosts || []) { const ga = Math.max(0, 1 - gh.t / gh.life); if (ga > 0) { g.save(); g.globalCompositeOperation = 'lighter'; this.fig(g, gh.x, gh.y, m.look, { anim: 'dash', t, f: gh.f, alpha: ga * 0.3, noShadow: true, noRacket: true }, cd); g.restore(); } }
        if (b.dashT > 0) { for (let k = 1; k <= 3; k++) { this.fig(g, x - b.facing * k * 16, feet, m.look, { anim: 'dash', t, f: b.facing, alpha: 0.18 / k, noShadow: true, noRacket: true }, cd); } }
        // v2.19: a real crouch pose, eased down and back up
        const crK = m.crouch && !m.downed; m.crK = (m.crK || 0) + ((crK ? 1 : 0) - (m.crK || 0)) * 0.3;
        if (!this.ragFig(g, 'me', x, feet, m.look, cd, b.facing, b.vx, m.downed ? 'down' : m.anim, game.world)) this.fig(g, x, feet, m.look, { anim: m.downed ? 'down' : m.anim, crouch: m.downed ? 0 : (m.crK > 0.02 ? m.crK : 0), t, f: b.facing, swing: m.swingT > 0 ? m.swingT / 0.22 : 0, dir: m.swingDir, shoot: m.shootT > 0 ? m.shootT / 0.24 : 0, shootUp: !!m.shootUp, carry: !!m.carry, gun: !!(m.look && m.look.gun && m.look.gun !== 'none'), alpha: blink ? 0.35 : 1, land: 0 }, cd);
        if (m.lureAim) this.lureArc(g, game, m);
        // v2.25: three small pips under you count a combo; the third (the guard breaker) glows
        if (game.scene === 'round' && m.combo && game.time - (m.lastSwingAt ?? -9) < 0.6 && !m.downed) {
          const k = m.combo, fade = 1 - Math.max(0, (game.time - m.lastSwingAt - 0.35) / 0.25);
          this.after(g, (gg) => { gg.save(); gg.globalAlpha = Math.max(0, fade); for (let i = 0; i < 3; i++) { const on = i < k, px = x - 12 + i * 12, last = i === 2; gg.fillStyle = on ? (last ? '#ffd36b' : '#f4ead6') : 'rgba(244,234,214,0.22)'; gg.beginPath(); gg.moveTo(px, feet + 6); gg.lineTo(px + 4, feet + 10); gg.lineTo(px, feet + 14); gg.lineTo(px - 4, feet + 10); gg.closePath(); gg.fill(); } gg.restore(); });
        }
        // v2.16: charge-up meter over your head while you hold a heavy swing
        if (m.charging > 0.12) { const k = Math.min(1, m.charging / 0.5), full = k >= 1; this.after(g, (gg) => { gg.save(); gg.translate(x, b.y - 18); gg.lineWidth = 4; gg.strokeStyle = 'rgba(0,0,0,0.5)'; gg.beginPath(); gg.arc(0, 0, 9, 0, 7); gg.stroke(); gg.strokeStyle = full ? (Math.floor(t * 12) % 2 ? '#fff3c4' : '#ffc83d') : '#ffc83d'; gg.beginPath(); gg.arc(0, 0, 9, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); gg.stroke(); gg.restore(); }); }
        if (m.carry) A.drawItemIcon(g, m.carry, x, feet - 74 + Math.sin(t * 4) * 2, 0.9, ITEMS[m.carry].color);
        if (m.downed) this.downRing(g, x, feet, { downT: m.downT, downMax: m.downMax }, game);
        if (m.reviveT > 0) { g.strokeStyle = '#7fff9a'; g.lineWidth = 5; g.beginPath(); g.arc(x, feet - 70, 13, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, m.reviveT / (String(m.reviveTarget || '').startsWith('f:') ? 1.2 : 1.5))); g.stroke(); }
      }
      if (m.emote && m.emoteT > 0) A.speechBubble(g, m.emote, x, feet - (m.isDiboy ? 82 : 62), SPEAKER_COL.me);
    }
    this.drawHits(g, game);
    this.drawLootFx(g, game);
  }

  // v2.31: the height for a name tag that doesn't overlap a tag already placed this frame (it moves up a line)
  tagY(g, text, x, y, w0, h0) {
    const T = this._tags || (this._tags = []), w = w0 || g.measureText(text).width + 6, h = h0 || 11;
    let yy = y;
    for (let k = 0; k < 8; k++) { const hit = T.some((q) => Math.abs(q.x - x) < (q.w + w) / 2 + 2 && Math.abs(q.y - yy) < ((q.h || 11) + h) / 2); if (!hit) break; yy -= Math.max(12, (h + (T.find((q) => Math.abs(q.x - x) < (q.w + w) / 2 + 2 && Math.abs(q.y - yy) < ((q.h || 11) + h) / 2) || {}).h || 11) / 2 + 1); }
    T.push({ x, y: yy, w, h });
    return yy;
  }
  // health pips over a hurt enemy
  pips(g, x, y, n, max) {
    const w = 7, gap = 3, tw = max * w + (max - 1) * gap;
    for (let i = 0; i < max; i++) {
      g.fillStyle = i < n ? '#ff6a4a' : 'rgba(255,255,255,0.18)';
      g.fillRect(x - tw / 2 + i * (w + gap), y, w, 3);
    }
  }

  // status effect icons (burning / shocked) over an enemy
  statusFx(g, x, y, o) {
    const icons = [];
    if ((o.burn || 0) > 0) icons.push('burn');
    if ((o.shock || 0) > 0) icons.push('shock');
    if (!icons.length) return;
    const t = this.t;
    let ox = x - (icons.length - 1) * 7;
    for (const k of icons) {
      if (k === 'burn') {
        const bob = Math.sin(t * 10 + ox) * 1.5;
        g.save(); g.globalAlpha = 0.9; g.fillStyle = '#ff8a2a'; g.beginPath();
        g.moveTo(ox, y - 8 + bob); g.quadraticCurveTo(ox + 5, y - 2 + bob, ox, y + 2 + bob); g.quadraticCurveTo(ox - 5, y - 2 + bob, ox, y - 8 + bob);
        g.fill(); g.fillStyle = '#ffd36b'; g.beginPath(); g.moveTo(ox, y - 4 + bob); g.quadraticCurveTo(ox + 2.5, y - 1 + bob, ox, y + 1 + bob); g.quadraticCurveTo(ox - 2.5, y - 1 + bob, ox, y - 4 + bob); g.fill(); g.restore();
      } else {
        const j = Math.sin(t * 28 + ox * 0.5) * 1.2;
        g.save(); g.globalAlpha = 0.95; g.strokeStyle = '#7fe3ff'; g.lineWidth = 2; g.lineCap = 'round';
        g.beginPath(); g.moveTo(ox + 2 + j, y - 8); g.lineTo(ox - 2, y - 2); g.lineTo(ox + 3, y - 1); g.lineTo(ox - 1 - j, y + 5); g.stroke();
        g.restore();
      }
      ox += 14;
    }
  }

  // v2.7: no swing arcs. A hit is a sharp white flash at the contact point, streaks thrown the way
  // the blow went, a ring that snaps out and a couple of chips of debris
  // a coloured column of light over a chest you just opened, in the colour of what came out
  // v2.11: the winch line drops into the extraction zone, the survivor grabs on and is hauled up through a column of light
  drawExtraction(g, game, E) {
    if (E.mode === 'drive') return this.drawDriveOff(g, game, E);
    const t = E.t, x = E.x, feet = E.feet;
    const rise = extRise(t);
    const handY = feet - 62 - rise;
    const drop = Math.min(1, t / 0.45);
    const hookY = t < 0.45 ? feet - 520 + (520 - 62) * (1 - (1 - drop) * (1 - drop)) : handY;
    const top = feet - 900;
    // light column
    const beamA = Math.min(1, t / 0.6) * (t > 2.6 ? Math.max(0, 1 - (t - 2.6) / 0.6) : 1);
    g.save(); g.globalCompositeOperation = 'lighter';
    const bw = 46 + Math.sin(t * 9) * 3;
    const gr = g.createLinearGradient(x - bw, 0, x + bw, 0);
    gr.addColorStop(0, 'rgba(140,255,170,0)'); gr.addColorStop(0.5, `rgba(170,255,195,${0.34 * beamA})`); gr.addColorStop(1, 'rgba(140,255,170,0)');
    g.fillStyle = gr; g.fillRect(x - bw, top, bw * 2, feet - top + 6);
    this.glow(g, x, feet, 70, 'rgba(140,255,170,', 0.55 * beamA);
    // dust pulled upward in the beam
    for (let i = 0; i < 14; i++) {
      const s = (i * 97.3) % 1 || 0.37, ph = (t * (0.6 + (i % 5) * 0.18) + i * 0.137) % 1;
      const py = feet - ph * 420, px = x + Math.sin(i * 2.1 + t * 3) * (12 + (i % 4) * 7);
      g.fillStyle = `rgba(210,255,220,${(1 - ph) * 0.7 * beamA})`; g.fillRect(px, py, 2, 4 + s * 4);
    }
    g.restore();
    // the cable and its hook
    g.strokeStyle = '#11151b'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, top); g.lineTo(x, hookY - 6); g.stroke();
    g.strokeStyle = 'rgba(190,210,205,0.55)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x - 1, top); g.lineTo(x - 1, hookY - 6); g.stroke();
    g.fillStyle = '#2a3038'; g.strokeStyle = INK; g.lineWidth = 2;
    g.fillRect(x - 6, hookY - 14, 12, 9); g.strokeRect(x - 6, hookY - 14, 12, 9);
    g.fillStyle = '#5dff7a'; g.fillRect(x - 2, hookY - 12, 4, 3);
    g.beginPath(); g.arc(x, hookY + 1, 6, Math.PI * 1.05, Math.PI * 2.1, true); g.lineWidth = 3; g.strokeStyle = '#aab4b0'; g.stroke();
    // the survivor: waits, grabs the line, then is hauled up and fades into the light
    const a = t < 2.1 ? 1 : Math.max(0, 1 - (t - 2.1) / 0.7);
    if (a > 0) {
      const grabbed = t >= 0.45;
      const sway = grabbed ? Math.sin(t * 5) * Math.min(1, (t - 0.45) * 2) * 2 : 0;
      // v2.22: a crouch before the grab, a jump up to the hook, then legs kicking as the line hauls you up
      const crK = t < 0.45 ? Math.min(1, t / 0.3) * 0.7 : 0, hop = t >= 0.45 && t < 0.7 ? Math.sin((t - 0.45) / 0.25 * Math.PI) * 10 : 0;
      const an = t < 0.45 ? 'idle' : t < 0.7 ? 'jump' : 'dangle';
      this.fig(g, x + sway, feet - rise - hop, E.look || {}, { anim: an, crouch: crK, t, f: E.f, alpha: a, seed: 2, noRacket: grabbed }, charDef((E.look || {}).char));
    }
  }

  // v2.11: car and cart exits: the survivor ducks in, the door shuts, the engine catches and the headlights cut the dark
  drawDriveOff(g, game, E) {
    const back = E.slot === 's_car', t = E.t, feet = E.feet, dx = E.slot ? extDrive(t) * (back ? -1 : 1) : 0, cx = (E.slot ? E.sx : E.cx) + dx, f = E.slot ? (back ? -1 : 1) : (E.f || 1);
    const hw = E.slot ? E.sw / 2 : E.hw * 0.48;
    // v2.22: run to the door, duck and climb in (the door swings open on the car itself), then you're gone from view
    const a = t < 0.48 ? 1 : Math.max(0, 1 - (t - 0.48) / 0.24);
    if (a > 0) {
      const doorX = E.slot ? (E.slot === 's_van' ? E.sx + E.sw * 0.32 : E.sx - E.sw * 0.06) : cx;
      const k = Math.min(1, t / 0.42), x = E.x + (doorX - E.x) * (1 - (1 - k) * (1 - k));
      const inK = Math.max(0, Math.min(1, (t - 0.48) / 0.24));
      this.fig(g, x, feet - inK * 10, E.look || {}, { anim: t < 0.42 ? 'run' : 'idle', crouch: inK, t, f: doorX >= E.x ? 1 : -1, alpha: a, seed: 2, scale: 1 - inK * 0.15 }, charDef((E.look || {}).char));
    }
    g.save(); g.globalCompositeOperation = 'lighter';
    const on = t < 0.75 ? 0 : Math.min(1, (t - 0.75) / 0.15) * (Math.sin(t * 40) > -0.6 || t > 1.1 ? 1 : 0.3) * (t > 3 ? Math.max(0, 1 - (t - 3) / 0.6) : 1);
    if (on > 0) {
      const hx = cx + f * hw, hy = E.slot ? E.sy - 28 : feet - 22, len = 320;
      for (const dy of [-3, 3]) {
        const gr = g.createLinearGradient(hx, 0, hx + f * len, 0);
        gr.addColorStop(0, `rgba(255,246,210,${0.42 * on})`); gr.addColorStop(1, 'rgba(255,246,210,0)');
        g.fillStyle = gr; g.beginPath(); g.moveTo(hx, hy + dy - 4); g.lineTo(hx + f * len, hy + dy - 46); g.lineTo(hx + f * len, hy + dy + 34); g.lineTo(hx, hy + dy + 4); g.fill();
      }
      this.glow(g, hx, hy, 22, 'rgba(255,250,225,', on);
      this.glow(g, cx - f * hw, hy + 2, 16, 'rgba(255,60,40,', on * 0.9);
    }
    g.restore();
    // exhaust and kicked-up dust once the engine catches
    if (t > 0.8 && t < 3.6) {
      for (let i = 0; i < 9; i++) {
        const ph = (t * 1.4 + i / 9) % 1, px = cx - f * (hw + 6 + ph * 70), py = (E.slot ? E.sy : feet) - 10 - ph * 26 + Math.sin(i * 3 + t * 4) * 4;
        g.fillStyle = `rgba(150,160,165,${(1 - ph) * 0.35})`; g.beginPath(); g.arc(px, py, 4 + ph * 12, 0, Math.PI * 2); g.fill();
      }
    }
  }

  drawExtractCard(g, game, E) {
    const t = E.t;
    if (t < 0.8 || t > 5) return;
    const inA = Math.min(1, (t - 0.8) / 0.35), outA = t > 4.4 ? Math.max(0, 1 - (t - 4.4) / 0.6) : 1, a = inA * outA;
    const bar = 46 * Math.min(1, (t - 0.8) / 0.4) * outA;
    g.save();
    g.fillStyle = '#000'; g.fillRect(0, 0, VW, bar); g.fillRect(0, VH - bar, VW, bar);
    const cy = VH * 0.36, slide = (1 - inA) * 40;
    g.globalAlpha = a;
    // v2.50: green rules, a soft radial glow behind the word, and a letter-spaced headline with a green halo
    const band = g.createLinearGradient(0, cy - 46, 0, cy + 48); band.addColorStop(0, 'rgba(10,20,15,0)'); band.addColorStop(0.2, 'rgba(8,14,11,0.82)'); band.addColorStop(0.8, 'rgba(8,14,11,0.82)'); band.addColorStop(1, 'rgba(10,20,15,0)');
    g.fillStyle = band; g.fillRect(0, cy - 46, VW, 94);
    g.save(); g.globalCompositeOperation = 'lighter'; this.glow(g, VW / 2, cy - 4, 330, 'rgba(70,255,150,', 0.16 * a); g.restore();
    g.fillStyle = '#5dff7a'; g.shadowColor = 'rgba(93,255,122,0.9)'; g.shadowBlur = 16; g.fillRect(0, cy - 44, VW * inA, 3); g.fillRect(VW * (1 - inA), cy + 45, VW * inA, 3); g.shadowBlur = 0;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '800 54px Pop'; g.fillStyle = '#f6fff2'; g.shadowColor = 'rgba(93,255,122,0.75)'; g.shadowBlur = 26;
    g.fillText('EXTRACTED', VW / 2 + slide, cy - 6);
    g.shadowBlur = 0;
    g.font = '600 15px PopT'; g.fillStyle = '#5dff7a';
    const R = game.R, secs = R && R.t ? Math.floor(R.t) : 0;
    const sub = secs ? `Out in ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}  ·  your loot is safe` : 'Your loot is safe';
    g.fillText(sub, VW / 2 - slide, cy + 30);
    g.restore();
  }

  drawLootFx(g, game) {
    if (!game.lootFx || !game.lootFx.length) return;
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const l of game.lootFx) {
      const k = l.t / 1.8, a = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85, rgb = hexRGB(l.col), hgt = 120 + l.r * 40;
      const gr = g.createLinearGradient(0, l.y - hgt, 0, l.y + 10); gr.addColorStop(0, `rgba(${rgb},0)`); gr.addColorStop(0.7, `rgba(${rgb},${0.45 * a})`); gr.addColorStop(1, `rgba(${rgb},${0.7 * a})`);
      const wd = 10 + l.r * 3;
      g.fillStyle = gr; g.fillRect(l.x - wd, l.y - hgt, wd * 2, hgt + 10);
      this.glow(g, l.x, l.y, 50 + l.r * 10, `rgba(${rgb},`, 0.5 * a);
      for (let i = 0; i < 6; i++) { const py = l.y - ((l.t * 90 + i * 23) % hgt), px = l.x + Math.sin(i * 2.3 + l.t * 3) * wd * 0.8; g.fillStyle = `rgba(${rgb},${0.8 * a})`; g.fillRect(px - 1, py - 1, 2, 3); }
    }
    g.restore();
  }

  drawHits(g, game) {
    if (!game.hits || !game.hits.length) return;
    g.save(); g.lineCap = 'round';
    for (const h of game.hits) {
      const k = h.t / 0.32, a = 1 - k, big = h.fin ? 1.75 : 1.2;
      const dx = h.dir === 'up' ? 0 : h.dir === 'down' ? 0 : h.f, dy = h.dir === 'up' ? -1 : h.dir === 'down' ? 1 : -0.15;
      const base = Math.atan2(dy, dx);
      // flash core: a white diamond that shrinks fast
      if (k < 0.35) {
        const s2 = (1 - k / 0.35) * 18 * big;
        g.save(); g.globalCompositeOperation = 'lighter';
        const gr = g.createRadialGradient(h.x, h.y, 0, h.x, h.y, s2 * 2.2); gr.addColorStop(0, 'rgba(255,250,235,0.95)'); gr.addColorStop(1, 'rgba(255,200,120,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(h.x, h.y, s2 * 2.2, 0, 7); g.fill(); g.restore();
        g.fillStyle = '#fffaf0'; g.beginPath(); g.moveTo(h.x, h.y - s2); g.lineTo(h.x + s2 * 0.45, h.y); g.lineTo(h.x, h.y + s2); g.lineTo(h.x - s2 * 0.45, h.y); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(h.x - s2 * 1.3, h.y); g.lineTo(h.x, h.y - s2 * 0.3); g.lineTo(h.x + s2 * 1.3, h.y); g.lineTo(h.x, h.y + s2 * 0.3); g.closePath(); g.fill();
      }
      // streaks thrown along the blow
      const n = h.fin ? 7 : 5;
      for (let i = 0; i < n; i++) {
        const an = base + (i - (n - 1) / 2) * 0.32 + Math.sin(h.seed + i * 2.1) * 0.12;
        const r0 = 6 + k * 26 * big, r1 = r0 + (14 - k * 10) * big * (0.7 + 0.5 * ((i * 37) % 10) / 10);
        g.strokeStyle = i % 2 ? `rgba(255,214,140,${a})` : `rgba(255,250,235,${a})`; g.lineWidth = (h.fin ? 3 : 2.2) * a + 0.4;
        g.beginPath(); g.moveTo(h.x + Math.cos(an) * r0, h.y + Math.sin(an) * r0); g.lineTo(h.x + Math.cos(an) * r1, h.y + Math.sin(an) * r1); g.stroke();
      }
      // a thin ring that snaps out
      g.strokeStyle = `rgba(255,236,200,${a * 0.7})`; g.lineWidth = 1.5;
      g.beginPath(); g.arc(h.x, h.y, 8 + k * 30 * big, 0, 7); g.stroke();
      // debris chips with a little gravity
      g.fillStyle = `rgba(30,26,36,${a})`;
      for (let i = 0; i < 3; i++) { const an = base + (i - 1) * 0.6, v = 70 + i * 25; g.fillRect(h.x + Math.cos(an) * v * h.t - 1.5, h.y + Math.sin(an) * v * h.t + 260 * h.t * h.t - 1.5, 3, 3); }
    }
    g.restore();
  }

  // supply chest: a scuffed wooden crate with steel corners and a latch; the lid swings open once looted
  // v2.11: Bram the Packer, a big pack on his back, waiting in Free Roam with spare pockets for your stash
  drawPacker(g, P, t) {
    const x = P.x, y = P.y, f = P.f;
    g.save(); g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(x, y, 20, 4, 0, 0, 7); g.fill(); g.restore();
    // the pack, drawn behind him
    g.save(); g.translate(x - f * 11, y - 44);
    A.inkRect(g, -10, -12, 20, 30, '#6b5233', 2, 4); A.inkRect(g, -8, -18, 16, 8, '#4d3b25', 2, 3);
    g.fillStyle = '#8c6c44'; g.fillRect(-7, 2, 14, 6); g.fillStyle = '#2b2118'; g.fillRect(-1, -12, 2, 30);
    A.inkRect(g, -12, 14, 24, 6, '#3b4a3f', 2, 3);
    g.restore();
    this.fig(g, x, y, { char: 'stan', shirt: '#5a5f3a', skin: '#c48d62', hat: 'beanie', extra: 'none', tool: 'none', gun: 'none', armor: 'none' }, { anim: P.leave ? 'run' : 'idle', t: t + 3, f, noRacket: true, seed: 7 }, { hair: 'short', hairColor: '#3a2a1c' });
    if (P.met) return;
    const by = y - 84 + Math.sin(t * 3) * 3;
    g.save(); g.globalCompositeOperation = 'lighter'; this.glow(g, x, by, 26, 'rgba(255,220,140,', 0.35); g.restore();
    this.after(g, (gg) => {
      gg.save(); gg.translate(x, by);
      gg.fillStyle = '#c99a5b'; gg.beginPath(); gg.moveTo(0, -13); gg.lineTo(11, 0); gg.lineTo(0, 13); gg.lineTo(-11, 0); gg.closePath(); gg.fill();
      gg.strokeStyle = '#0e0916'; gg.lineWidth = 2; gg.stroke();
      gg.fillStyle = '#0e0916'; gg.font = '15px Pop'; gg.textAlign = 'center'; gg.fillText('+', 0, 5.5);
      gg.font = '700 9px PopT'; gg.fillStyle = 'rgba(244,234,214,0.85)'; gg.fillText('BRAM · PACKER', 0, -20);
      gg.restore();
    });
  }

  // v2.13: a Korp prisoner camp: a barred cage with people inside, a small fire and supply crates
  // v2.37: a Korp outpost in the online city: a supply drop under a banner, with how many guards are down
  drawOutpost(g, o, t, inView) {
    if (!inView(o.x, o.y)) return;
    const x = o.x, fy = o.y;
    g.save();
    g.fillStyle = 'rgba(0,0,0,0.38)'; g.beginPath(); g.ellipse(x, fy, 60, 6, 0, 0, 7); g.fill();
    // sandbag wall either side
    for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) { g.fillStyle = k % 2 ? '#6b6252' : '#5e5646'; A.roundRect(g, x + sx * (70 + k * 2) - 14, fy - 12 - k * 10, 28, 12, 5); g.fill(); g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 1.5; g.stroke(); }
    // the drop: a big Korp crate
    const op = o.taken;
    A.inkRect(g, x - 22, fy - 34, 44, 34, op ? '#4a5a3a' : '#3d4148', 2, 3);
    g.fillStyle = op ? '#7fbf5a' : '#e8233a'; g.fillRect(x - 22, fy - 22, 44, 4);
    if (!op) corpMark(g, x, fy - 9, 5);
    // banner pole and flag
    A.inkRect(g, x - 3, fy - 108, 4, 74, '#2c3036', 1.5, 1);
    const wv = Math.sin(t * 2.2 + o.id) * 2;
    g.fillStyle = op ? '#4f8a3a' : '#8f1f1a'; g.beginPath(); g.moveTo(x + 1, fy - 106); g.lineTo(x + 34, fy - 103 + wv); g.lineTo(x + 32, fy - 80 + wv); g.lineTo(x + 1, fy - 83); g.closePath(); g.fill();
    // guards down, as five pips over the crate
    const n = o.taken ? 5 : (o.down | 0);
    for (let k = 0; k < 5; k++) { g.fillStyle = k < n ? '#5dff7a' : 'rgba(244,234,214,0.28)'; g.fillRect(x - 24 + k * 10, fy - 46, 7, 5); }
    g.font = '700 11px Cond'; g.textAlign = 'center'; g.fillStyle = op ? '#a8ff8f' : 'rgba(244,234,214,0.85)';
    g.fillText(op ? 'Outpost taken' : 'Korp outpost', x, fy - 54);
    g.textAlign = 'left'; g.restore();
  }
  drawCamp(g, c, t, inView) {
    if (inView(c.x, c.y)) {
      const x = c.x, fy = c.y;
      g.save();
      g.fillStyle = 'rgba(0,0,0,0.38)'; g.beginPath(); g.ellipse(x, fy, 70, 6, 0, 0, 7); g.fill();
      // supply crates
      A.inkRect(g, x + 54, fy - 26, 28, 26, '#4b4236', 2, 2); A.inkRect(g, x + 60, fy - 46, 20, 20, '#5a4f3f', 2, 2);
      g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x + 54, fy - 26); g.lineTo(x + 82, fy); g.moveTo(x + 82, fy - 26); g.lineTo(x + 54, fy); g.stroke();
      corpMark(g, x + 70, fy - 36, 5);
      // banner pole
      A.inkRect(g, x + 96, fy - 92, 4, 92, '#2c3036', 1.5, 1);
      const wv = Math.sin(t * 2.4) * 2;
      g.fillStyle = '#8f1f1a'; g.beginPath(); g.moveTo(x + 100, fy - 90); g.lineTo(x + 128, fy - 88 + wv); g.lineTo(x + 126, fy - 64 + wv); g.lineTo(x + 100, fy - 66); g.closePath(); g.fill();
      g.strokeStyle = '#0e0916'; g.lineWidth = 2; g.stroke(); corpMark(g, x + 113, fy - 77 + wv * 0.5, 6);
      // campfire
      const fx = x - 60;
      g.fillStyle = '#3a2a1c'; g.save(); g.translate(fx, fy - 3); g.rotate(0.35); g.fillRect(-12, -2, 24, 4); g.rotate(-0.7); g.fillRect(-12, -2, 24, 4); g.restore();
      g.save(); g.globalCompositeOperation = 'lighter'; this.glow(g, fx, fy - 14, 60 + Math.sin(t * 9) * 4, 'rgba(255,150,60,', 0.35); g.restore();
      for (let i = 0; i < 3; i++) { const h = 14 + Math.sin(t * 11 + i * 2) * 4 - i * 3; g.fillStyle = ['#ff8a2a', '#ffc83d', '#fff1b0'][i]; g.beginPath(); g.moveTo(fx - 7 + i * 2, fy - 3); g.quadraticCurveTo(fx - 2, fy - 3 - h, fx + 1 - i, fy - 4 - h * 1.1); g.quadraticCurveTo(fx + 3, fy - 3 - h * 0.6, fx + 7 - i * 2, fy - 3); g.closePath(); g.fill(); }
      // cage back
      g.fillStyle = 'rgba(14,12,20,0.72)'; g.fillRect(x - 42, fy - 64, 84, 64);
      g.restore();
      // prisoners still inside
      for (const p of c.pris) if (!p.freed) { const pd = PRISONERS[p.n]; this.fig(g, p.x, fy, pd.look, { anim: 'idle', t: t * 0.6 + p.k, f: p.f, noRacket: true }, pd.cd); }
      g.save();
      // bars and frame
      g.strokeStyle = '#0e0916'; g.lineWidth = 4; g.strokeRect(x - 42, fy - 64, 84, 64);
      g.fillStyle = '#3d424b'; g.fillRect(x - 46, fy - 70, 92, 8); g.strokeStyle = '#0e0916'; g.lineWidth = 2; g.strokeRect(x - 46, fy - 70, 92, 8);
      g.strokeStyle = '#6b717c'; g.lineWidth = 3;
      const doorOpen = c.open;
      for (let bx = -34; bx <= 34; bx += 10) { if (doorOpen && bx > 8) continue; g.beginPath(); g.moveTo(x + bx, fy - 62); g.lineTo(x + bx, fy); g.stroke(); }
      g.strokeStyle = '#555b65'; g.lineWidth = 3; g.beginPath(); g.moveTo(x - 42, fy - 34); g.lineTo(doorOpen ? x + 10 : x + 42, fy - 34); g.stroke();
      if (doorOpen) {
        // the door swung open on its hinge
        g.strokeStyle = '#6b717c'; g.lineWidth = 3;
        for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(x + 44 + i * 9, fy - 62 + i * 2); g.lineTo(x + 44 + i * 9, fy - 2 + i); g.stroke(); }
        g.beginPath(); g.moveTo(x + 42, fy - 34); g.lineTo(x + 66, fy - 30); g.stroke();
      } else {
        // padlock
        A.inkRect(g, x + 30, fy - 40, 12, 11, c.hasKey ? '#ffc83d' : '#b58a2a', 1.5, 2);
        g.strokeStyle = '#0e0916'; g.lineWidth = 2; g.beginPath(); g.arc(x + 36, fy - 40, 4, Math.PI, 0); g.stroke();
      }
      g.restore();
      // v2.14: the marker steps aside once you're close enough to read the E prompt
      const me = this._me, near = me && Math.abs(me.body.x + me.body.w / 2 - x) < 110 && Math.abs(me.body.y - fy) < 120;
      if (!c.open && !near) {
        const by = fy - 92 + Math.sin(t * 3) * 3;
        this.after(g, (gg) => {
          gg.save(); gg.translate(x, by);
          gg.fillStyle = '#a8ff8f'; gg.beginPath(); gg.moveTo(0, -12); gg.lineTo(10, 0); gg.lineTo(0, 12); gg.lineTo(-10, 0); gg.closePath(); gg.fill();
          gg.strokeStyle = '#0e0916'; gg.lineWidth = 2; gg.stroke();
          gg.fillStyle = '#0e0916'; gg.font = '14px Pop'; gg.textAlign = 'center'; gg.fillText('!', 0, 5);
          gg.font = '700 9px PopT'; gg.fillStyle = 'rgba(244,234,214,0.85)'; gg.fillText(c.pris.length === 1 ? 'Prisoner' : c.pris.length + ' prisoners', 0, -18);
          gg.restore();
        });
      }
    }
    // the key a guard dropped
    if (c.keyAt && inView(c.keyAt.x, c.keyAt.y)) {
      const ky = c.keyAt.y - 8 + Math.sin(t * 4) * 2;
      g.save(); g.globalCompositeOperation = 'lighter'; this.glow(g, c.keyAt.x, ky, 22, 'rgba(255,210,90,', 0.5); g.restore();
      this.keyIcon(g, c.keyAt.x, ky, 1.1);
    }
    // prisoners you got out, following you
    for (const p of c.pris) {
      // v2.19: the camouflage cover they build at the exit with your scrap
      if (p.freed && p.camo > 0 && !(p.safe >= 1) && inView(p.x, p.y)) this.camoCover(g, p, t);
      if (!p.freed || p.safe >= 1 || (p.fade || 0) >= 1 || p.hid || !inView(p.x, p.y)) continue;
      const pd = PRISONERS[p.n], al = (1 - (p.safe || 0)) * (1 - (p.fade || 0));
      const look = p.role === 'weapon' ? { ...pd.look, tool: p.tool || 'rpin' } : pd.look;
      // v2.15: tied up by a soldier, or down for good
      // v2.16: they hop and drop like you do, and walk the same way
      const air = Math.abs(p.vyv || 0) > 70 && p.tied == null && !p.dead ? (p.vyv < 0 ? 'jump' : 'fall') : null;
      const pan = p.dead ? 'down' : air || (p.walk > 0 ? 'run' : 'idle');
      p.crK = (p.crK || 0) + ((p.cower && !p.dead && p.tied == null ? 1 : 0) - (p.crK || 0)) * 0.12;
      this.fig(g, p.x, p.y, look, { anim: pan, crouch: p.crK > 0.02 ? p.crK : 0, t: t + p.k * 0.7, f: p.f || 1, noRacket: p.role !== 'weapon' || p.tied != null, swing: p.swing > 0 ? p.swing / 0.3 : 0, alpha: al, flash: p.fl > 0 ? 1 : 0, hurt: p.fl > 0 }, pd.cd);
      // v2.16: steel cuffs at the wrists, behind the back
      if (p.tied != null && !p.dead) this.cuffs(g, p.x, p.y, p.f || 1, p.tied);
      this.after(g, (gg) => {
        gg.save(); gg.globalAlpha = al; gg.font = '700 9px PopT'; gg.textAlign = 'center'; gg.fillStyle = '#a8ff8f';
        // v2.15: just their name over their head; v2.16: and a small health bar once they've been hurt
        const ty = this.tagY(gg, pd.name, p.x, p.y - 58);
        gg.fillText(pd.name, p.x, ty);
        const hp = p.hp ?? 3; if (hp < 3 && !p.dead) { gg.fillStyle = 'rgba(0,0,0,0.6)'; gg.fillRect(p.x - 13, ty + 4, 26, 4); gg.fillStyle = hp > 1 ? '#a8ff8f' : '#ff6a5e'; gg.fillRect(p.x - 13, ty + 4, 26 * hp / 3, 4); }
        gg.restore();
      });
    }
  }
  // v2.19: a camouflage cover: a frame of pipes, a scrap-metal sheet and a torn tarp, with rubble and a bit of
  // cardboard piled on so it reads as junk. It goes up piece by piece while they build (p.camo 0..1)
  camoCover(g, p, t) {
    const k = Math.min(1, p.camo || 0), x = p.x, y = p.y;
    g.save(); g.translate(x, y);
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(0, 0, 26, 5, 0, 0, 7); g.fill();
    // frame
    if (k > 0.05) { g.strokeStyle = '#2a2c30'; g.lineWidth = 3; g.beginPath(); g.moveTo(-20, 0); g.lineTo(-14, -26 * Math.min(1, k * 3)); g.moveTo(20, 0); g.lineTo(13, -24 * Math.min(1, k * 3)); g.stroke(); }
    // scrap sheet leaned on the frame
    if (k > 0.3) { const q = Math.min(1, (k - 0.3) * 3); g.save(); g.globalAlpha *= q; A.inkRect(g, -22, -30, 30, 30, '#5d6258', 2, 11); g.fillStyle = 'rgba(150,80,40,0.35)'; g.fillRect(-18, -12, 9, 6); g.fillRect(-6, -26, 7, 4); g.fillStyle = '#26282b'; for (const [bx, by] of [[-19, -27], [4, -27], [-19, -4], [4, -4]]) g.fillRect(bx, by, 2, 2); g.restore(); }
    // a torn tarp thrown over the top
    if (k > 0.6) { const q = Math.min(1, (k - 0.6) * 3); g.save(); g.globalAlpha *= q;
      g.fillStyle = '#3e4a36'; g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(-24, -6); g.quadraticCurveTo(-18, -36, 2, -34); g.quadraticCurveTo(20, -32, 25, -4); g.lineTo(19, -9); g.lineTo(15, -2); g.lineTo(9, -8); g.lineTo(4, 0); g.lineTo(-2, -7); g.lineTo(-9, -1); g.lineTo(-15, -8); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = 'rgba(255,255,240,0.08)'; g.beginPath(); g.ellipse(-4, -28, 12, 3, -0.2, 0, 7); g.fill();
      g.fillStyle = '#2f382a'; g.fillRect(-10, -22, 6, 3); g.fillRect(6, -18, 7, 3);
      g.restore(); }
    // cardboard and rubble on top to finish it
    if (k > 0.85) { const q = Math.min(1, (k - 0.85) * 6); g.save(); g.globalAlpha *= q; A.inkRect(g, 5, -40, 14, 10, '#a07c4e', 2, 13); g.fillStyle = '#6a6a66'; g.beginPath(); g.ellipse(-14, -33, 5, 3, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(-6, -36, 3, 2, 0, 0, 7); g.fill(); g.restore(); }
    // while building, a hammer tap now and then
    if (k < 1 && Math.sin(t * 9) > 0.92) { g.fillStyle = 'rgba(255,240,200,0.8)'; g.fillRect(-2 + Math.sin(t * 3) * 10, -30, 2, 2); }
    // done: one eye peeks out from the dark under the tarp
    if (k >= 1 && Math.sin(t * 0.9 + (p.k | 0) * 2) > 0.6) { g.fillStyle = '#e8e2cf'; g.fillRect(-2 + (p.k | 0) * 5, -9, 2, 2); }
    g.restore();
  }
  drawDealer(g, d, t, inView) {
    const dd = dealerById(d.id); if (!dd) return;
    // the post and the cut ropes stay where they were
    if (inView(d.hx, d.hy)) {
      g.save(); g.translate(d.hx, d.hy);
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(0, 0, 18, 4, 0, 0, 7); g.fill();
      A.inkRect(g, -4, -64, 8, 64, '#4a4f57', 2, 1);
      g.fillStyle = '#2c3036'; g.fillRect(-7, -66, 14, 5);
      if (d.freed) { g.strokeStyle = '#b89a62'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(-14, -2); g.quadraticCurveTo(-4, -7, 6, -2); g.moveTo(2, -1); g.quadraticCurveTo(10, -5, 16, -1); g.stroke(); }
      g.restore();
    }
    if (d.safe >= 1 || !inView(d.x, d.y)) return;
    if (!d.freed) {
      this.fig(g, d.x + 7, d.y, dd.look, { anim: 'stun', t: t * 0.35, f: -1, noRacket: true }, dd.cd);
      // ropes around the chest and knees
      g.save(); g.strokeStyle = '#c8a86a'; g.lineWidth = 2.6;
      for (const yy of [-34, -27, -12]) { g.beginPath(); g.moveTo(d.x - 8, d.y + yy); g.quadraticCurveTo(d.x + 7, d.y + yy + 3, d.x + 19, d.y + yy - 1); g.stroke(); }
      g.restore();
      // a bobbing marker in the dealer's colour
      const by = d.y - 82 + Math.sin(t * 3) * 3;
      g.save(); g.globalCompositeOperation = 'lighter'; this.glow(g, d.x + 6, by, 26, 'rgba(255,220,140,', 0.35); g.restore();
      this.after(g, (gg) => {
        gg.save(); gg.translate(d.x + 6, by);
        gg.fillStyle = dd.col; gg.beginPath(); gg.moveTo(0, -13); gg.lineTo(11, 0); gg.lineTo(0, 13); gg.lineTo(-11, 0); gg.closePath(); gg.fill();
        gg.strokeStyle = '#0e0916'; gg.lineWidth = 2; gg.stroke();
        gg.fillStyle = '#0e0916'; gg.font = '15px Pop'; gg.textAlign = 'center'; gg.fillText('!', 0, 5.5);
        gg.font = '700 9px PopT'; gg.fillStyle = 'rgba(244,234,214,0.85)'; gg.fillText(dd.short + ' dealer', 0, -20);
        gg.restore();
      });
      return;
    }
    if (d.point) { const P = d.point, bob = Math.sin(t * 6) * 4; g.save(); g.fillStyle = dd.col; g.strokeStyle = '#0e0916'; g.lineWidth = 2; g.beginPath(); g.moveTo(P.x - 8, P.y - 18 + bob); g.lineTo(P.x + 8, P.y - 18 + bob); g.lineTo(P.x, P.y - 6 + bob); g.closePath(); g.fill(); g.stroke(); g.restore(); }
    const al = 1 - d.safe;
    this.fig(g, d.x, d.y, dd.look, { anim: d.walk > 0 ? 'run' : 'idle', t: t + 0.6, f: d.f || 1, noRacket: true, alpha: al }, dd.cd);
    // v2.17: a trader a soldier caught wears the same steel cuffs
    if (d.cuffT != null) this.cuffs(g, d.x, d.y, d.f || 1, d.cuffT);
    this.after(g, (gg) => { gg.save(); gg.globalAlpha = al; gg.font = '700 9px PopT'; gg.textAlign = 'center'; gg.fillStyle = dd.col; gg.fillText(dd.name, d.x, d.y - 58); gg.restore(); });
  }

  // v2.16: steel cuffs at the wrists, behind the back (white flash while they go on)
  cuffs(g, x, y, f, tied) {
    const bx = x - f * 6, by = y - 22;
    g.save(); g.strokeStyle = '#c8ccd4'; g.lineWidth = 1.8;
    g.beginPath(); g.arc(bx - 2, by, 2.4, 0, 7); g.stroke(); g.beginPath(); g.arc(bx + 2.5, by + 1, 2.4, 0, 7); g.stroke();
    g.strokeStyle = '#8a9099'; g.beginPath(); g.moveTo(bx, by); g.lineTo(bx + 0.6, by + 0.6); g.stroke();
    if (tied > 0) { g.globalAlpha = 0.8; g.fillStyle = '#ffffff'; g.beginPath(); g.arc(bx, by, 4 + (1.4 - tied) * 3, 0, 7); g.fill(); }
    g.restore();
  }

  // a Tick: a flat Korp crawler with four legs and one red eye
  tick(g, tk, t) {
    const x = tk.x + 9, y = tk.y + 12, ko = tk.st === 'ko', on = tk.st === 'cling', air = tk.st === 'leap';
    g.save(); g.translate(x, y); g.scale(tk.f || 1, 1);
    if (ko) { g.translate(0, -2); g.rotate(Math.PI); g.translate(0, 8); }
    if (!ko && !on) { g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(0, 0, 11, 2.5, 0, 0, 7); g.fill(); }
    const ph = t * (tk.st === 'hunt' ? 26 : 14) + tk.id;
    g.strokeStyle = INK; g.lineWidth = 2.4; g.lineCap = 'round';
    for (const [lx, k] of [[-7, 0], [-3, 1], [3, 2], [7, 3]]) {
      const sw = air ? -3 : on ? 2 : Math.sin(ph + k * 1.7) * 2.2;
      g.beginPath(); g.moveTo(lx * 0.6, -6); g.lineTo(lx + sw, -9); g.lineTo(lx * 1.3 + sw, -1); g.stroke();
    }
    A.inkRect(g, -9, -13, 18, 8, '#4a4f57', 2, 3);
    g.fillStyle = '#2b2f36'; g.fillRect(-7, -7, 14, 2);
    const eye = ko ? '#3a3a3a' : (tk.st === 'hunt' || air || on) ? '#ff2a1a' : '#ff9a4a';
    g.fillStyle = eye; g.beginPath(); g.arc(6, -10, 2.4, 0, 7); g.fill();
    if (!ko) { g.save(); g.globalCompositeOperation = 'lighter'; this.glow(g, 6, -10, 10, eye === '#ff2a1a' ? 'rgba(255,50,30,' : 'rgba(255,150,70,', 0.5); g.restore(); }
    g.restore();
    if (ko) this.stars(g, x, y - 16);
  }

  // v2.12: containers you search, drawn as what they are (crate, locker, toolbox, duffel bag, filing cabinet)
  chest(g, c, t, prog = 0, openK = 1) {
    const kind = boxKind(c), o = c.open;
    g.save(); g.translate(c.x, c.y);
    // v2.13: while you search it rattles a little and the lid lifts; when it opens the lid swings up
    const K = o ? openK : prog * 0.22;
    if (prog > 0) g.translate(Math.sin(t * 46) * 0.9 * prog, 0);
    g.fillStyle = 'rgba(0,0,0,0.4)'; g.beginPath(); g.ellipse(0, 0, 22, 4, 0, 0, 7); g.fill();
    // v2.16: containers redrawn with light on top, shade on the side, bolts, wear and a little label
    const hi = 'rgba(255,248,225,0.16)', lo = 'rgba(0,0,0,0.28)';
    const bolt = (x, y) => { g.fillStyle = '#20201c'; g.fillRect(x - 1, y - 1, 2.4, 2.4); g.fillStyle = 'rgba(255,240,210,0.35)'; g.fillRect(x - 1, y - 1, 1, 1); };
    // v2.19: the rare crates: long military cases with a coloured band, an emblem and a soft glow
    if (kind === 'wcrate' || kind === 'acrate' || kind === 'gcrate') {
      const P = { wcrate: ['#3b3f2c', '#e8792b', 'WEAPONS'], acrate: ['#2f3d4f', '#5aa9e6', 'ARMOUR'], gcrate: ['#2d4440', '#3ee0b0', 'GADGETS'] }[kind];
      if (!o) { const gl = 0.18 + 0.1 * Math.sin(t * 3 + c.x); const rg = g.createRadialGradient(0, -14, 4, 0, -14, 40); rg.addColorStop(0, `rgba(255,255,255,${gl * 0.5})`); rg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = rg; g.fillRect(-40, -54, 80, 60); }
      A.inkRect(g, -24, -24, 48, 24, P[0], 2, 7);
      g.fillStyle = hi; g.fillRect(-22, -22, 44, 2); g.fillStyle = lo; g.fillRect(14, -22, 8, 20);
      g.fillStyle = P[1]; g.fillRect(-24, -14, 48, 4);
      g.fillStyle = '#1b1d20'; g.fillRect(-24, -24, 4, 24); g.fillRect(20, -24, 4, 24);
      bolt(-21, -21); bolt(21, -21); bolt(-21, -3); bolt(21, -3);
      // emblem plate
      g.fillStyle = '#16181b'; g.fillRect(-7, -21, 14, 6);
      g.fillStyle = P[1]; g.strokeStyle = P[1]; g.lineWidth = 1.4;
      if (kind === 'wcrate') { g.beginPath(); g.moveTo(-4, -16); g.lineTo(4, -20); g.moveTo(-4, -20); g.lineTo(4, -16); g.stroke(); }
      else if (kind === 'acrate') { g.beginPath(); g.moveTo(-3, -20); g.lineTo(3, -20); g.lineTo(3, -18); g.lineTo(0, -15.5); g.lineTo(-3, -18); g.closePath(); g.fill(); }
      else { g.beginPath(); g.moveTo(1, -20.5); g.lineTo(-2, -17.5); g.lineTo(0.5, -17.5); g.lineTo(-1, -15.5); g.lineTo(2.5, -18.5); g.lineTo(0, -18.5); g.closePath(); g.fill(); }
      g.fillStyle = 'rgba(240,232,210,0.55)'; g.font = '700 5px PopT'; g.textAlign = 'center'; g.fillText(P[2], 0, -4);
      if (o || K > 0) {
        g.fillStyle = '#0c0d0e'; g.fillRect(-21, -25, 42, 3 + 2 * K);
        g.save(); g.translate(-24, -24); g.rotate(-0.5 * K); A.inkRect(g, 0, -6, 48, 6, P[0], 2, 7); g.fillStyle = P[1]; g.fillRect(0, -3, 48, 1.5); g.restore();
      }
      if (!o) { const sp = (t * 0.8 + c.x * 0.01) % 1; g.fillStyle = `rgba(255,250,230,${0.9 * (1 - sp)})`; g.fillRect(-1, -32 - sp * 14, 2, 2); }
    } else if (kind === 'crate') {
      A.inkRect(g, -19, -25, 38, 25, '#6a6243', 2, 2);
      // planks
      g.fillStyle = 'rgba(0,0,0,0.18)'; for (let i = 0; i < 3; i++) g.fillRect(-17, -23 + i * 8, 34, 1);
      g.fillStyle = hi; g.fillRect(-17, -23, 34, 2); g.fillStyle = lo; g.fillRect(9, -23, 8, 21);
      // steel corners and a band
      g.fillStyle = '#7d8389'; for (const [x, y] of [[-19, -25], [13, -25], [-19, -6], [13, -6]]) g.fillRect(x, y, 6, 6);
      g.fillStyle = '#4b5056'; g.fillRect(-19, -14, 38, 3);
      bolt(-16, -22); bolt(16, -22); bolt(-16, -3); bolt(16, -3);
      // latch and a stencil
      g.fillStyle = '#c9a14a'; g.fillRect(-3, -16, 6, 5); g.fillStyle = '#3a2f16'; g.fillRect(-1, -14, 2, 2);
      g.fillStyle = 'rgba(232,222,186,0.5)'; g.font = '700 5px PopT'; g.textAlign = 'center'; g.fillText('SUPPLY', -7, -17.5);
      if (o || K > 0) {
        g.fillStyle = '#0e0d09'; g.fillRect(-16, -26, 32, 3 + 2 * K);
        g.save(); g.translate(-19, -25); g.rotate(-0.55 * K); A.inkRect(g, 0, -6, 38, 6, '#776e4c', 2, 2); g.fillStyle = '#7d8389'; g.fillRect(0, -6, 5, 6); g.fillRect(33, -6, 5, 6); g.restore();
      }
    } else if (kind === 'locker') {
      A.inkRect(g, -12, -48, 24, 48, '#4c5864', 2, 3);
      g.fillStyle = hi; g.fillRect(-10, -46, 3, 44); g.fillStyle = lo; g.fillRect(6, -46, 4, 44);
      g.fillStyle = '#303841'; for (let i = 0; i < 4; i++) g.fillRect(-7, -42 + i * 4, 13, 1.5);
      g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(-9, -22, 16, 10);
      g.fillStyle = 'rgba(240,230,200,0.45)'; g.font = '700 5px PopT'; g.textAlign = 'center'; g.fillText('07', -1, -15);
      // a dent and some rust near the bottom
      g.fillStyle = 'rgba(150,80,40,0.35)'; g.fillRect(-10, -6, 7, 4); g.fillRect(2, -4, 5, 3);
      if (o || K > 0) {
        g.fillStyle = '#0b0e11'; g.fillRect(-11, -47, 22 * Math.min(1, K * 1.4), 46);
        if (o) { g.fillStyle = '#2a3036'; g.fillRect(-9, -30, 18, 2); g.fillRect(-9, -14, 18, 2); }
        g.save(); g.translate(-12, -48); g.scale(Math.max(0.35, 1 - K * 0.65), 1); A.inkRect(g, o ? -24 : 0, 0, 24, 48, '#5c6976', 2, 3); g.restore();
      } else { g.fillStyle = '#a7b1ba'; g.fillRect(6, -28, 2.4, 7); g.fillStyle = '#20262c'; g.fillRect(6, -24, 2.4, 1.5); }
    } else if (kind === 'toolbox') {
      A.inkRect(g, -16, -15, 32, 15, '#b03c2e', 2, 4);
      g.fillStyle = hi; g.fillRect(-14, -13, 28, 2); g.fillStyle = lo; g.fillRect(-14, -5, 28, 4);
      g.fillStyle = '#7e2a21'; g.fillRect(-16, -10, 32, 2);
      // chrome clasps and corner caps
      g.fillStyle = '#c3cad0'; g.fillRect(-11, -12, 4, 4); g.fillRect(7, -12, 4, 4);
      g.fillStyle = '#4a4f55'; g.fillRect(-10, -10, 2, 1); g.fillRect(8, -10, 2, 1);
      g.fillStyle = '#2d2f33'; g.fillRect(-16, -15, 3, 15); g.fillRect(13, -15, 3, 15);
      // scratches
      g.strokeStyle = 'rgba(255,220,200,0.25)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-6, -6); g.lineTo(-1, -4); g.moveTo(3, -7); g.lineTo(9, -6); g.stroke();
      g.strokeStyle = '#26282c'; g.lineWidth = 2.6; g.beginPath(); g.moveTo(-6, -15); g.lineTo(-6, -20); g.lineTo(6, -20); g.lineTo(6, -15); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.2)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-5, -20); g.lineTo(5, -20); g.stroke();
      if (o || K > 0) {
        g.save(); g.translate(-16, -15); g.rotate(-0.6 * K); A.inkRect(g, 0, -5, 32, 5, '#c04a3b', 2, 4); g.restore();
        // a tray of tools showing
        g.fillStyle = '#9aa4ad'; g.fillRect(-11, -17, 7, 2); g.fillRect(-2, -18, 9, 2); g.fillStyle = '#d6a43a'; g.fillRect(8, -18, 3, 3);
      }
    } else if (kind === 'duffel') {
      g.fillStyle = '#3f4936'; g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.ellipse(0, -9, 19, 9, 0, 0, 7); g.fill(); g.stroke();
      g.fillStyle = hi; g.beginPath(); g.ellipse(-3, -13, 12, 3, 0, 0, 7); g.fill();
      g.fillStyle = lo; g.beginPath(); g.ellipse(4, -4, 13, 3.5, 0, 0, 7); g.fill();
      g.fillStyle = '#2b3226'; g.fillRect(-17, -10, 34, 2);
      g.fillStyle = '#b9bfc4'; g.fillRect(9, -11, 3, 3);
      g.fillStyle = '#6b5a35'; g.fillRect(-15, -12, 5, 5); g.fillStyle = '#3a301c'; g.fillRect(-14, -11, 3, 3);
      g.strokeStyle = '#1e231a'; g.lineWidth = 2.2; g.beginPath(); g.arc(0, -17, 7, Math.PI, 0); g.stroke();
      if (o) { g.fillStyle = '#12150f'; g.beginPath(); g.ellipse(0, -15, 12, 3, 0, 0, 7); g.fill(); g.fillStyle = '#7a6a48'; g.fillRect(-5, -17, 4, 2); }
    } else {
      A.inkRect(g, -14, -40, 28, 40, '#6c7073', 2, 5);
      g.fillStyle = lo; g.fillRect(8, -38, 4, 36);
      for (let i = 0; i < 3; i++) {
        g.fillStyle = '#585b5e'; g.fillRect(-12, -38 + i * 12.5, 22, 11);
        g.fillStyle = hi; g.fillRect(-12, -38 + i * 12.5, 22, 1.5);
        g.fillStyle = '#c6cacf'; g.fillRect(-4, -33 + i * 12.5, 8, 2);
        g.fillStyle = 'rgba(245,240,225,0.6)'; g.fillRect(-9, -36 + i * 12.5, 5, 3);
      }
      if (o) { g.fillStyle = '#16181a'; g.fillRect(-12, -25.5, 22, 11); A.inkRect(g, -15, -24, 30, 10, '#62666a', 2, 5); g.fillStyle = '#e8e2cf'; g.fillRect(-10, -27, 10, 2); g.fillRect(-2, -28, 8, 2); }
    }
    if (!o && Math.sin(t * 1.7 + c.x) > 0.985) { g.fillStyle = 'rgba(255,246,216,0.8)'; g.fillRect(8, -18, 2, 2); }
    if (prog > 0) {
      // dust kicked up while you dig through it, and a ring that fills as you search
      for (let i = 0; i < 4; i++) { const a = t * 3 + i * 1.7, r = (t * 30 + i * 9) % 18; g.fillStyle = `rgba(220,210,180,${0.35 * (1 - r / 18)})`; g.beginPath(); g.arc(Math.cos(a) * 10, -22 - r, 1.6, 0, 7); g.fill(); }
      g.translate(0, -60);
      g.fillStyle = 'rgba(10,12,16,0.8)'; g.beginPath(); g.arc(0, 0, 11, 0, 7); g.fill();
      g.strokeStyle = 'rgba(244,234,214,0.2)'; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 8, 0, 7); g.stroke();
      g.strokeStyle = '#ffc83d'; g.beginPath(); g.arc(0, 0, 8, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2); g.stroke();
    }
    g.restore();
  }

  // v2.44: a downed player: a soft red glow on the ground, and a dial over them that drains with the time left
  // (the same on every screen). While a teammate holds E on them, a green ring fills round the dial.
  downRing(g, x, feet, p, game) {
    const t = this.t, left = p.downT ?? p.dt ?? 0, max = p.downMax || p.dm || 25, k = Math.max(0, Math.min(1, left / max));
    let rk = 0;
    if (game) { const me = game.me; if (p.pid != null && me && me.reviveT > 0 && me.reviveTarget === p.pid) rk = Math.min(1, me.reviveT / (charDef(me.look.char).id === 'stan' ? 0.9 : 1.5)); for (const q of game.players.values()) if (q.rv != null && q.rv === (p.pid ?? (me && me.pid))) rk = Math.max(rk, q.rk || 0); }
    const urgent = left < 5 && rk <= 0, pulse = urgent ? 0.5 + 0.5 * Math.sin(t * 10) : 0.5 + 0.5 * Math.sin(t * 3);
    g.save();
    const gr = g.createRadialGradient(x, feet - 3, 2, x, feet - 3, 40);
    gr.addColorStop(0, rk > 0 ? 'rgba(143,227,154,0.45)' : `rgba(255,90,74,${0.28 + 0.18 * pulse})`); gr.addColorStop(1, 'rgba(255,90,74,0)');
    g.fillStyle = gr; g.beginPath(); g.ellipse(x, feet - 3, 40, 11, 0, 0, 7); g.fill();
    const cy = feet - 46, R = 12;
    g.fillStyle = 'rgba(10,12,16,0.88)'; g.beginPath(); g.arc(x, cy, R + 3, 0, 7); g.fill();
    g.lineCap = 'round';
    g.strokeStyle = 'rgba(241,236,224,0.14)'; g.lineWidth = 3; g.beginPath(); g.arc(x, cy, R - 1, 0, 7); g.stroke();
    if (k > 0) { g.strokeStyle = rk > 0 ? '#8fe39a' : urgent ? `rgba(255,${90 + 80 * pulse | 0},74,1)` : '#ff5a4a'; g.beginPath(); g.arc(x, cy, R - 1, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); g.stroke(); }
    if (rk > 0) { g.strokeStyle = '#a8ff8f'; g.lineWidth = 3; g.beginPath(); g.arc(x, cy, R + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * rk); g.stroke(); }
    g.fillStyle = rk > 0 ? '#a8ff8f' : '#f1ece0'; g.font = '700 11px Cond'; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (rk > 0) { g.lineWidth = 2.2; g.strokeStyle = '#a8ff8f'; g.beginPath(); g.moveTo(x - 4, cy); g.lineTo(x + 4, cy); g.moveTo(x, cy - 4); g.lineTo(x, cy + 4); g.stroke(); }
    else g.fillText(String(Math.max(0, Math.ceil(left))), x, cy + 0.5);
    g.beginPath(); g.moveTo(x - 3, cy + R + 3); g.lineTo(x + 3, cy + R + 3); g.lineTo(x, cy + R + 7); g.closePath(); g.fillStyle = 'rgba(10,12,16,0.88)'; g.fill();
    g.restore(); g.textBaseline = 'alphabetic';
  }
  // v2.44: someone got back up: a green ring spreads out from them
  drawReviveFx(g, game) {
    const L = game.reviveFx; if (!L || !L.length) return;
    for (const f of L) { f.t += 1 / 60; const k = f.t / 0.6; if (k >= 1) continue; g.save(); g.globalAlpha = 1 - k; g.strokeStyle = '#a8ff8f'; g.lineWidth = 3 * (1 - k) + 1; g.beginPath(); g.ellipse(f.x, f.y - 4, 14 + k * 46, 4 + k * 12, 0, 0, 7); g.stroke(); g.restore(); }
    game.reviveFx = L.filter((f) => f.t < 0.6);
  }

  // v2.39: a body getting up off the floor. k runs 0 (lying, head toward side) to 1 (standing). Soldiers sit up dazed
  // first and wobble as they stand; players get up in one smooth go
  riseFig(g, x, feet, look, cd, k, side, st, dazed) {
    const ease = (a, b, q) => { q = Math.max(0, Math.min(1, (q - a) / (b - a))); return q * q * (3 - 2 * q); };
    const lieA = dazed ? 1.42 - 0.35 * ease(0.08, 0.4, k) - 0.75 * ease(0.4, 0.62, k) - 0.32 * ease(0.62, 0.96, k)
      : 1.42 - 0.95 * ease(0, 0.45, k) - 0.47 * ease(0.45, 0.95, k);
    const wob = dazed && k > 0.62 ? Math.sin(this.t * 5.3 + (st.seed || 0)) * 0.06 * (1 - k) * 2.6 : 0;
    const crouch = dazed ? (k < 0.62 ? 1 : 1 - ease(0.64, 0.97, k)) : 1 - ease(0.5, 1, k);
    g.save(); g.translate(x, feet - 8 * Math.sin(lieA)); g.rotate(side * lieA + wob);
    const cull = this._cullFig; this._cullFig = false;
    this.fig(g, 0, 0, look || {}, { anim: dazed && k < 0.4 ? 'stun' : 'idle', f: -side, crouch, noShadow: lieA > 0.4, ...st }, cd);
    this._cullFig = cull; g.restore();
    if (dazed && k < 0.72) { const L = 30 + 14 * (1 - crouch * 0.4); this.stars(g, x + side * Math.sin(lieA) * L, feet - Math.cos(lieA) * L - 10); }
  }

  // v2.32: thrown by the Enforcer, a player goes limp like the soldiers' ragdolls. The body still decides where you
  // are (so it never goes through a wall); the floppy limbs just follow it, then you get up where you landed.
  ragFig(g, key, x, feet, look, cd, f, vx, anim, world) {
    const M = this._prag || (this._prag = new Map());
    let R = M.get(key);
    const now = this.t, dt = R ? Math.min(0.1, Math.max(0, now - (R.lt ?? now))) : 0;
    if (R) R.lt = now;
    if (R && anim === 'down') R.dn = (R.dn || 0) + dt; else if (R) R.dn = 0;
    const sk = /^#[0-9a-f]{6}$/i.test(look.skin || '') ? look.skin : '#f6d7b8', sh = /^#[0-9a-f]{6}$/i.test(look.shirt || '') ? look.shirt : '#5b9bd5';
    const pal = { shirt: sh, pants: '#3b4870', skin: sk, shoe: '#3a3440', hair: cd && cd.hair !== 'none' ? cd.hairColor : null };
    // v2.39: getting up after a throw: the body fades from the limp pose into a quick get-up, with no jump between them
    if (anim === 'rise') {
      const P = this._prise || (this._prise = new Map()); let q = P.get(key);
      if (!q) { const rd = R && R.rd; q = { t0: now, side: rd ? (Math.sign(ragHead(rd).x - ragPelvis(rd).x) || -(f || 1)) : -(f || 1), last: rd ? this.ragDraw(rd) : null }; P.set(key, q); }
      M.delete(key);
      const k = Math.min(1, (now - q.t0) / 1.1);
      if (q.last && k < 0.2) { g.save(); g.globalAlpha *= 1 - k / 0.2; drawRagdoll(g, { pts: q.last }, INK, pal); g.restore(); }
      g.save(); g.globalAlpha *= Math.min(1, k / 0.2 + 0.15);
      this.riseFig(g, x, feet, look, cd, k, q.side, { t: now }, false); g.restore();
      return true;
    }
    if (this._prise) this._prise.delete(key);
    if (anim !== 'thrown' && !(anim === 'down' && R && R.dn < 1.4)) { if (R) M.delete(key); return false; }
    if (!R) { R = { rd: makeRagdoll(x, feet, f || 1, Math.sign(vx || 0) || -(f || 1), Math.random()), lt: now, acc: 0 }; M.set(key, R); }
    // v2.39: fixed 60 steps a second whatever the frame rate, and drawn part way between the last two steps, so it moves
    // smoothly instead of in jerks. The hips are pulled toward the body a little each step, not a big tug each frame.
    const rd = R.rd; rd.x0 = x; rd.sleep = false;
    R.acc = (R.acc || 0) + dt; let n = Math.min(4, Math.floor(R.acc * 60)); R.acc -= n / 60; if (R.acc > 1 / 30) R.acc = 0;
    for (let i = 0; i < n; i++) {
      R.prev = rd.pts.map((p) => ({ x: p.x, y: p.y }));
      stepRagdoll(rd, world, 1);
      const pv = ragPelvis(rd), dx = (x - pv.x) * 0.22, dy = (feet - 16 - pv.y) * 0.22;
      for (const p of rd.pts) { p.x += dx; p.y += dy; p.px += dx; p.py += dy; }
    }
    const a = Math.max(0, Math.min(1, R.acc * 60));
    const pts = R.prev ? rd.pts.map((p, i) => ({ x: R.prev[i].x + (p.x - R.prev[i].x) * a, y: R.prev[i].y + (p.y - R.prev[i].y) * a })) : rd.pts;
    R.drawn = pts;
    drawRagdoll(g, { pts }, INK, pal);
    return true;
  }
  ragDraw(rd) { const R = [...(this._prag || new Map()).values()].find((q) => q.rd === rd); return (R && R.drawn) || rd.pts.map((p) => ({ x: p.x, y: p.y })); }

  // v2.33: while you hold the throw button: the arc of the lure and where it lands, and how hard you are throwing
  lureArc(g, game, m) {
    const A = m.lureAim, b = m.body, w = game.world, k = A.k || 0;
    const sb = A.hide ? { ...b, vx: 0 } : b;
    let { vx, vy } = lureVel(sb, A.up, k), x = b.x + b.w / 2, y = b.y + 12;
    const pts = []; let land = null;
    for (let i = 0; i < 120; i++) {
      vy += 1400 / 60; const nx = x + vx / 60, ny = y + vy / 60;
      if (w.solidAt(Math.floor(nx / TILE), Math.floor(ny / TILE))) { if (w.solidAt(Math.floor(nx / TILE), Math.floor(y / TILE))) vx *= -0.4; else { land = { x, y: Math.floor(ny / TILE) * TILE }; break; } } else { x = nx; y = ny; }
      if (i % 3 === 0) pts.push([x, y]);
    }
    g.save();
    const full = k >= 1;
    pts.forEach(([px, py], i) => { g.globalAlpha = 0.25 + 0.6 * (1 - i / pts.length); g.fillStyle = full ? '#ffd36b' : '#e8e2d0'; g.beginPath(); g.arc(px, py, 2.2, 0, 7); g.fill(); });
    if (land) { g.globalAlpha = 0.9; g.strokeStyle = full ? '#ffd36b' : '#e8e2d0'; g.lineWidth = 2; g.beginPath(); g.ellipse(land.x, land.y - 1, 10 + Math.sin(this.t * 8) * 1.5, 3.5, 0, 0, 7); g.stroke(); }
    // power bar over your head
    const bx = b.x + b.w / 2 - 18, by = b.y - 30;
    g.globalAlpha = 0.85; g.fillStyle = 'rgba(10,6,16,0.75)'; g.fillRect(bx - 1, by - 1, 38, 6); g.fillStyle = full ? '#ffd36b' : '#e8e2d0'; g.fillRect(bx, by, 36 * k, 4);
    g.restore();
  }

  stars(g, x, y) {
    const t = this.t;
    for (let k = 0; k < 3; k++) {
      const a = t * 5 + k * 2.1, sx = x + Math.cos(a) * 18, sy = y + Math.sin(a) * 6;
      g.fillStyle = '#f2c230'; g.strokeStyle = INK; g.lineWidth = 1.5; g.beginPath();
      for (let i = 0; i < 10; i++) { const r = i % 2 ? 3 : 7, an = i * Math.PI / 5; g.lineTo(sx + Math.cos(an) * r, sy + Math.sin(an) * r); }
      g.closePath(); g.fill(); g.stroke();
    }
  }

  drawProjectiles(g, game) {
    const E = game.enemies; if (!E) return;
    for (const p of E.proj) this.proj(g, p);
    const t = this.t;
    for (const rt of game.rattles || []) {
      const jig = Math.sin(t * 60) * 1.6;
      this.gadget(g, 'rattle', rt.x + jig, rt.y - 7, 0.9, Math.sin(t * 40) * 0.12);
      const k = (t * 1.4) % 1;
      g.save(); g.strokeStyle = `rgba(255,200,120,${0.5 * (1 - k)})`; g.lineWidth = 2; g.beginPath(); g.arc(rt.x, rt.y - 8, 10 + k * 60, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); g.restore();
    }
    for (const nr of game.noiseRings || []) {
      const k = nr.t / 0.8; if (k >= 1) continue;
      g.save(); g.strokeStyle = `rgba(255,220,150,${0.55 * (1 - k)})`; g.lineWidth = 2; g.beginPath(); g.arc(nr.x, nr.y - 4, 8 + k * 80, Math.PI, Math.PI * 2); g.stroke(); g.restore();
    }
  }

  // v2.55: where a live one will reach, on the floor it lies on. Red is a drone's, pale is yours
  fuseRing(g, p) {
    const k = clamp01(1 - p.fz / FUSE[p.k]), R = blastR(p), foe = p.o === 'e', c = foe ? '255,74,52' : '255,226,170';
    g.save(); g.translate(p.x, p.y + 8); g.scale(1, 0.16);
    g.fillStyle = `rgba(${c},${foe ? 0.16 : 0.07})`; g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill();
    g.strokeStyle = `rgba(${c},${foe ? 0.85 : 0.4})`; g.lineWidth = foe ? 3 : 2; g.beginPath(); g.arc(0, 0, R, 0, 7); g.stroke();
    g.beginPath(); g.arc(0, 0, R * k, 0, 7); g.stroke();
    g.restore();
  }

  proj(g, p) {
    const t = this.t, live = FUSE[p.k] && p.fz != null;
    if (live && p.k !== 'smoke') this.fuseRing(g, p);
    // it rolls as it travels, lies still, and shudders just before it goes
    const spin = p.x * 0.13, jig = live && p.fz < 0.3 ? Math.sin(t * 90) * 1.4 : 0;
    g.save();
    if (p.k === 'cork') {
      g.translate(p.x, p.y); g.rotate(Math.atan2(p.vy, p.vx));
      g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 3; g.beginPath(); g.moveTo(-22, 0); g.lineTo(-6, 0); g.stroke();
      g.fillStyle = '#c9a26b'; g.strokeStyle = INK; g.lineWidth = 2; A.roundRect(g, -6, -4, 12, 8, 2); g.fill(); g.stroke();
    } else if (p.k === 'pellet') {
      // v2.39: a drone's shot is a short pale streak like the soldiers' bullets, not a glowing red dot (fimi)
      g.translate(p.x, p.y); g.rotate(Math.atan2(p.vy, p.vx));
      g.strokeStyle = 'rgba(200,240,255,0.75)'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(-20, 0); g.lineTo(0, 0); g.stroke();
      g.fillStyle = '#eafaff'; g.beginPath(); g.arc(0, 0, 2.6, 0, 7); g.fill();
    } else if (p.k === 'bullet') {
      g.translate(p.x, p.y); g.rotate(Math.atan2(p.vy, p.vx));
      g.strokeStyle = 'rgba(255,220,120,0.8)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(-26, 0); g.lineTo(0, 0); g.stroke();
      g.fillStyle = '#ffe07a'; g.beginPath(); g.arc(0, 0, 3, 0, 7); g.fill();
    } else if (p.k === 'bit' || p.k === 'rattle') {
      this.gadget(g, p.k, p.x, p.y, p.k === 'bit' ? 1.1 : 0.9, t * 9);
    } else if (p.k === 'smoke' || p.k === 'flash') {
      if (p.k === 'smoke' && Math.floor(t * 20) % 2) { g.fillStyle = 'rgba(200,205,212,0.35)'; g.beginPath(); g.arc(p.x - p.vx * 0.02, p.y - 6, 6, 0, 7); g.fill(); }
      this.gadget(g, p.k, p.x + jig, p.y, 0.85, spin);
    } else {
      const blink = Math.floor(t * (live ? 14 : 6)) % 2;
      g.translate(p.x + jig, p.y); g.rotate(spin);
      g.fillStyle = p.k === 'bomb' ? '#2b2b2b' : '#4f8a4a'; g.strokeStyle = INK; g.lineWidth = 2.5; g.beginPath(); g.arc(0, 0, 8, 0, 7); g.fill(); g.stroke();
      g.fillStyle = blink ? '#ff3a2a' : '#7a2020'; g.beginPath(); g.arc(0, -8, 2.6, 0, 7); g.fill();
    }
    g.restore();
  }

  // v2.55: a grenade going off, in the order PixelFX builds its own: a white frame, shrapnel, a fireball that cools
  // in hard colour steps into smoke, casing bits, and dust pushed out along the floor
  blast(g, q) {
    const t = q.t, s = q.s, R = 46 * s, out = (k) => 1 - Math.pow(1 - clamp01(k), 4), rnd = (i) => { const v = Math.sin(q.seed * 91.7 + i * 47.3) * 43758.5; return v - Math.floor(v); };
    const puff = (x, y, r, c, lit) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); if (lit) { g.fillStyle = lit; g.beginPath(); g.arc(x - r * 0.24, y - r * 0.28, r * 0.6, 0, 7); g.fill(); } };
    g.save(); g.translate(q.x, q.y);
    for (let i = 0; i < 8; i++) { const sd = i % 2 ? 1 : -1, k = t / (0.7 + rnd(i) * 0.4); if (k >= 1) continue; g.globalAlpha = 0.4 * (1 - k); puff(sd * (12 + out(k) * R * (1.2 + rnd(i + 9) * 1.3)), 4 - k * 6, (6 + k * 11) * s, '#a79c90'); }
    for (let i = 0; i < 6; i++) { const k = (t - 0.12) / (0.9 * s + 0.2); if (k <= 0 || k >= 1) continue; const a = -Math.PI * (0.15 + 0.7 * rnd(i + 20)); g.globalAlpha = 0.5 * (1 - k); puff(Math.cos(a) * R * (0.4 + k * 0.5), Math.sin(a) * R * 0.6 - k * 54 * s, R * (0.3 + k * 0.4), '#4a464c', '#6b666b'); }
    // every dark side first, then every lit side, so the puffs read as one fireball
    for (const lit of [0, 1]) for (let i = 0; i < 14; i++) {
      const k = t / (0.34 + rnd(i + 30) * 0.3); if (k >= 1) continue;
      const a = -Math.PI * rnd(i + 40), d = R * (0.25 + 0.75 * rnd(i + 50)) * out(k * 1.4), r = R * (0.2 + 0.24 * rnd(i + 60)) * (k < 0.5 ? 1 : 1 - (k - 0.5) * 0.9);
      const st = k < 0.18 ? ['#ffe26b', '#ffffff'] : k < 0.4 ? ['#ff8a2a', '#ffe26b'] : k < 0.62 ? ['#e2451f', '#ff8a2a'] : k < 0.8 ? ['#7a2418', '#c9381f'] : ['#3b3438', '#5a5054'];
      const x = Math.cos(a) * d, y = Math.sin(a) * d * 0.85 - 4 - k * 14;
      g.globalAlpha = 1; if (lit) puff(x - r * 0.2, y - r * 0.24, r * 0.66, st[1]); else puff(x, y, r, st[0]);
    }
    g.lineCap = 'round';
    for (let i = 0; i < 14; i++) { const k = t / (0.16 + rnd(i + 70) * 0.14); if (k >= 1) continue; const a = -Math.PI * (0.03 + 0.94 * rnd(i + 80)), d0 = R * 2.9 * out(k), d1 = Math.max(0, d0 - 26 * s * (1 - k)); g.globalAlpha = 1 - k * k; g.strokeStyle = i % 3 ? '#ffd36b' : '#fffbe8'; g.lineWidth = 2.4 * (1 - k) + 0.6; g.beginPath(); g.moveTo(Math.cos(a) * d1, Math.sin(a) * d1); g.lineTo(Math.cos(a) * d0, Math.sin(a) * d0); g.stroke(); }
    for (let i = 0; i < 8; i++) { const a = -Math.PI * (0.15 + 0.7 * rnd(i + 90)), v = 190 + 170 * rnd(i + 100), x = Math.cos(a) * v * t, y = Math.min(6, Math.sin(a) * v * t + 450 * t * t); g.globalAlpha = clamp01((1 - t) * 3); g.save(); g.translate(x, y); g.rotate(y >= 6 ? i : t * (9 + i * 2)); g.fillStyle = i % 2 ? '#2e2d34' : '#6e6d78'; g.fillRect(-2.5 * s, -1.5 * s, 5 * s, 3 * s); g.restore(); }
    if (t < 0.18) { const k = t / 0.18; g.globalAlpha = 0.55 * (1 - k); g.strokeStyle = '#ffeec4'; g.lineWidth = 4 * (1 - k) + 0.5; g.beginPath(); g.arc(0, 0, R * (0.6 + k * 2.2), Math.PI, 0); g.stroke(); }
    if (t < 0.05 && !CALM.matches) { g.globalAlpha = 1; g.fillStyle = '#ffffff'; g.beginPath(); for (let i = 0; i < 20; i++) { const a = i * Math.PI / 10 + q.seed, r = R * (i % 2 ? 0.85 : 1.35 + 0.35 * rnd(i)); g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.fill(); }
    g.restore();
  }

  // burnt marks a blast leaves on the floor for a while
  scorches(g, game) {
    for (const q of (game.R && game.R.scorch) || []) {
      const a = clamp01((16 - (game.time - q.at)) / 4); if (!a) continue;
      g.save(); g.translate(q.x, q.y + 1); g.scale(1, 0.13); g.globalAlpha = 0.6 * a; g.fillStyle = '#120d10'; g.beginPath();
      for (let i = 0; i < 22; i++) { const an = i * Math.PI / 11, r = q.r * (i % 2 ? 0.72 : 1.05 + 0.2 * Math.sin(q.x + i * 5)); g.lineTo(Math.cos(an) * r, Math.sin(an) * r); }
      g.fill(); g.restore();
    }
  }

  drawParticles(g, game) {
    // v2.16: robot explosions: a flash, a fireball that swells and fades, a shock ring and a puff of smoke
    for (const q of game.booms || []) {
      if (q.g) { this.blast(g, q); continue; }
      const L = 0.9 * q.s + 0.4, k = q.t / L, R0 = 34 * q.s;
      g.save();
      if (k < 0.12) { g.globalCompositeOperation = 'lighter'; this.glow(g, q.x, q.y, R0 * 2.4, 'rgba(255,240,200,', 0.9 * (1 - k / 0.12)); g.globalCompositeOperation = 'source-over'; }
      for (let i = 0; i < 5; i++) {
        const a = q.seed + i * 1.26, d = R0 * 0.55 * Math.min(1, k * 3), rr = R0 * (0.45 + 0.25 * Math.sin(q.seed + i)) * (0.6 + k * 0.9);
        const px = q.x + Math.cos(a) * d, py = q.y + Math.sin(a) * d * 0.7 - k * 18 * q.s;
        g.globalAlpha = Math.max(0, 1 - k * 1.15);
        const gr = g.createRadialGradient(px, py, 0, px, py, rr);
        gr.addColorStop(0, k < 0.35 ? 'rgba(255,236,170,1)' : 'rgba(120,110,105,0.9)'); gr.addColorStop(0.5, k < 0.35 ? 'rgba(255,140,50,0.9)' : 'rgba(60,58,62,0.7)'); gr.addColorStop(1, 'rgba(40,36,40,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(px, py, rr, 0, 7); g.fill();
      }
      g.globalAlpha = Math.max(0, 0.7 - k); g.strokeStyle = 'rgba(255,220,160,1)'; g.lineWidth = 3 * q.s * (1 - k);
      g.beginPath(); g.ellipse(q.x, q.y, R0 * (0.4 + k * 2.2), R0 * (0.25 + k * 1.2), 0, 0, 7); g.stroke();
      g.restore();
    }
    for (const p of game.particles) {
      const a = 1 - p.t / p.life;
      if (p.dust) { const r = 3 + (p.t / p.life) * 7; g.globalAlpha = Math.max(0, a) * 0.45; g.fillStyle = p.c; g.beginPath(); g.arc(p.x, p.y - r * 0.5, r, 0, 7); g.fill(); continue; }
      // v2.48: spark streaks are short hot lines along their velocity
      // v2.50: with a hot glow at the head and a white core, drawn additively
      if (p.sp) {
        const k = Math.max(0, a), v = Math.hypot(p.vx, p.vy) || 1, ux = p.vx / v, uy = p.vy / v, L = (p.len || 8) * (0.35 + k * 0.65);
        g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = k; g.strokeStyle = p.c; g.lineWidth = 2.4 * k + 0.6; g.lineCap = 'round'; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - ux * L, p.y - uy * L); g.stroke();
        if (typeof p.c === 'string' && p.c[0] === '#') {
          const hr = 8 + 10 * k; g.globalAlpha = k * 0.75; g.drawImage(this.orb(hexRGB(p.c)), p.x - hr, p.y - hr, hr * 2, hr * 2);
          g.globalAlpha = k; g.strokeStyle = '#fffaf0'; g.lineWidth = 1.1 * k + 0.3; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - ux * L * 0.55, p.y - uy * L * 0.55); g.stroke();
        }
        g.restore(); continue;
      }
      // v2.50: every chip is a small rounded ember with a white-hot centre and a soft additive halo
      const k = Math.max(0, a);
      if (typeof p.c === 'string' && p.c[0] === '#') {
        g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = k * 0.55; const hr = 9 + 5 * k; g.drawImage(this.orb(hexRGB(p.c)), p.x - hr, p.y - hr, hr * 2, hr * 2); g.restore();
        g.globalAlpha = k; g.fillStyle = p.c; this.rr(g, p.x - 2.6, p.y - 2.6, 5.2, 5.2, 1.6); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.78)'; this.rr(g, p.x - 1.2, p.y - 1.4, 2.4, 2, 0.8); g.fill();
      } else { g.globalAlpha = k; g.fillStyle = p.c; g.fillRect(p.x - 2.5, p.y - 2.5, 5, 5); }
    }
    // v2.48: hot stars that flash where a hit or a pickup lands
    for (const q of game.stars || []) {
      const k = q.t / q.life, a = Math.max(0, 1 - k), s = (9 + Math.min(1, k * 2.2) * 26) * q.big * (0.6 + k * 0.4);
      g.save(); g.globalCompositeOperation = 'lighter'; g.translate(q.x, q.y); g.rotate(q.seed + k * 0.6);
      g.globalAlpha = a * 0.65; const gr = g.createRadialGradient(0, 0, 0, 0, 0, s * 1.5); gr.addColorStop(0, 'rgba(255,250,230,0.95)'); gr.addColorStop(0.45, 'rgba(255,214,140,0.55)'); gr.addColorStop(1, 'rgba(255,200,120,0)'); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, s * 1.5, 0, 7); g.fill();
      g.globalAlpha = a; g.fillStyle = '#fffdf2'; g.beginPath();
      for (let i = 0; i < 16; i++) { const an = i * Math.PI / 8, rr = i % 2 ? s * 0.22 : (i % 4 === 0 ? s : s * 0.55); g.lineTo(Math.cos(an) * rr, Math.sin(an) * rr); }
      g.closePath(); g.fill();
      g.globalAlpha = a * 0.75; g.strokeStyle = q.c; g.lineWidth = 2 * a + 0.4; g.beginPath(); g.arc(0, 0, s * 1.05, 0, 7); g.stroke();
      g.restore();
    }
    g.globalAlpha = 1;
  }

  // v2.19: the tutorial card wraps its lines, shows touch wording on touch screens, and matches the new HUD look
  drawTutorial(g, game) {
    const T = game.tut, st = TUTORIAL[T.i]; if (!st) return;
    const w = 560, x = VW / 2 - w / 2, pad = 22;
    const wrap = (txt, font, max) => { g.font = font; const out = []; let line = ''; for (const wd of txt.split(' ')) { const tl = line ? line + ' ' + wd : wd; if (g.measureText(tl).width > max && line) { out.push(line); line = wd; } else line = tl; } if (line) out.push(line); return out; };
    const main = wrap((this.touch && st.touch) || st.text, '600 15px PopT', w - pad * 2), why = wrap(st.why, '600 12.5px PopT', w - pad * 2);
    const h = 62 + main.length * 19 + why.length * 16 + 10, y = 84 + (T.t < 0.3 ? (1 - T.t / 0.3) * -16 : 0);
    g.save(); g.globalAlpha = Math.min(1, T.t / 0.25);
    g.fillStyle = 'rgba(10,12,17,0.9)'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w - 12, y); g.lineTo(x + w, y + 12); g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(244,234,214,0.14)'; g.lineWidth = 1; g.stroke();
    g.fillStyle = '#ffc83d'; g.fillRect(x, y, 4, h);
    g.textAlign = 'left';
    g.font = '700 11px PopT'; g.fillStyle = 'rgba(244,234,214,0.78)'; g.fillText(`TUTORIAL ${T.i + 1} / ${TUTORIAL.length}`, x + pad, y + 22);
    g.font = '700 20px Cond'; g.fillStyle = '#ffc83d'; g.fillText(st.title.toUpperCase(), x + pad, y + 48);
    let yy = y + 70;
    g.font = '600 15px PopT'; g.fillStyle = '#f4ead6'; for (const ln of main) { g.fillText(ln, x + pad, yy); yy += 19; }
    g.font = '600 12.5px PopT'; g.fillStyle = 'rgba(244,234,214,0.8)'; for (const ln of why) { g.fillText(ln, x + pad, yy); yy += 16; }
    if (st.k === 'read') { const p = 0.6 + 0.4 * Math.sin(this.t * 5); g.font = '700 10px Cond'; g.textAlign = 'right'; g.fillStyle = `rgba(255,200,61,${p})`; g.fillText(this.touch ? 'TAP USE OR JUMP' : 'PRESS E OR SPACE', x + w - 20, y + 22); g.textAlign = 'left'; }
    if (st.k === 'crouch' && T.cr > 0) { g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(x + pad, y + h - 8, w - pad * 2, 3); g.fillStyle = '#5dff7a'; g.fillRect(x + pad, y + h - 8, (w - pad * 2) * Math.min(1, T.cr / 0.8), 3); }
    for (let i = 0; i < TUTORIAL.length; i++) { g.fillStyle = i < T.i ? '#5dff7a' : i === T.i ? '#ffc83d' : 'rgba(255,255,255,0.15)'; g.fillRect(x + w - 22 - (TUTORIAL.length - 1 - i) * 11, y + 36, 7, 3); }
    g.restore();
  }

  riotShield(g, x, y, f, broken) {
    g.save(); g.translate(x, y); if (broken) g.rotate(f * 0.5);
    g.fillStyle = broken ? 'rgba(70,80,96,0.75)' : 'rgba(96,110,130,0.92)'; g.strokeStyle = '#0b0d12'; g.lineWidth = 2;
    A.roundRect(g, -5, -22, 10, 40, 3); g.fill(); g.stroke();
    g.fillStyle = 'rgba(180,220,255,0.35)'; g.fillRect(-3, -16, 6, 7);
    g.strokeStyle = '#c33a2c'; g.lineWidth = 1.6; g.beginPath(); g.arc(0, 4, 3.2, 0, 7); g.moveTo(-3, 6); g.lineTo(3, 2); g.stroke();
    g.restore();
  }

  turret(g, tu, game) {
    const t = this.t, on = !tu.off;
    if (on && tu.hp < 3) this.hurtFx(tu.x, tu.y + 6, 3 - tu.hp, 3, 't' + tu.id); // v2.24: a hurt turret sparks too
    g.save(); g.translate(tu.x, tu.y);
    // laser
    if (on && !(tu.daze > 0)) {
      const len = 9 * 32, lock = tu.st !== 'scan';
      g.save(); g.globalCompositeOperation = 'lighter';
      const lg = g.createLinearGradient(0, 0, Math.cos(tu.a) * len, Math.sin(tu.a) * len);
      const a = lock ? (Math.floor(t * 12) % 2 ? 0.75 : 0.45) : 0.28;
      lg.addColorStop(0, `rgba(255,60,40,${a})`); lg.addColorStop(1, 'rgba(255,60,40,0)');
      g.strokeStyle = lg; g.lineWidth = lock ? 2.4 : 1.4; g.beginPath(); g.moveTo(Math.cos(tu.a) * 12, 6 + Math.sin(tu.a) * 12); g.lineTo(Math.cos(tu.a) * len, 6 + Math.sin(tu.a) * len); g.stroke();
      g.restore();
    }
    // mount
    g.fillStyle = '#1c1f27'; g.strokeStyle = '#06070a'; g.lineWidth = 2;
    A.roundRect(g, -13, -6, 26, 9, 2); g.fill(); g.stroke();
    g.fillStyle = tu.fl > 0 ? '#ffffff' : on ? '#2c313c' : '#15171c';
    g.beginPath(); g.arc(0, 6, 9, 0, 7); g.fill(); g.stroke();
    g.save(); g.translate(0, 6); g.rotate(tu.a); g.fillStyle = '#3a404d'; g.fillRect(4, -3, 15, 6); g.strokeRect(4, -3, 15, 6); g.restore();
    g.fillStyle = on ? (tu.st === 'scan' ? '#ff9a4a' : '#ff3a24') : '#3a1a14';
    g.beginPath(); g.arc(0, 6, 2.6, 0, 7); g.fill();
    if (on) { g.globalCompositeOperation = 'lighter'; this.glow(g, 0, 6, tu.st === 'scan' ? 10 : 18, 'rgba(255,70,40,', 0.6); }
    else if (Math.floor(t * 9 + tu.id) % 7 === 0) { g.fillStyle = '#9fe8ff'; g.fillRect(-6 + Math.random() * 12, 4 + Math.random() * 8, 2, 2); }
    // v2.22: three armour plates on the dome; each hit knocks one off
    const TP = [[-12, 1, 6, 8], [6, 1, 6, 8], [-5, 12, 10, 4]];
    const keep = on ? Math.max(0, Math.min(3, tu.hp ?? 3)) : 0;
    if (tu._hp0 != null && on && keep < tu._hp0) for (let i = keep; i < tu._hp0; i++) this.addDebris(tu.x + TP[i][0] + 3, tu.y + TP[i][1] + 3, '#3a404d', TP[i][2], TP[i][3]);
    tu._hp0 = keep;
    for (let i = 0; i < 3; i++) {
      const [px, py, pw, ph] = TP[i];
      if (i < keep) { g.globalCompositeOperation = 'source-over'; g.fillStyle = '#3f4552'; g.strokeStyle = '#06070a'; g.lineWidth = 1.4; g.fillRect(px, py, pw, ph); g.strokeRect(px, py, pw, ph); g.fillStyle = 'rgba(255,255,255,0.16)'; g.fillRect(px + 1, py + 1, pw - 2, 1); }
      else if (on) { g.globalCompositeOperation = 'source-over'; g.fillStyle = '#121419'; g.fillRect(px + 1, py + 1, pw - 2, ph - 2); if (Math.sin(t * 11 + i * 2 + tu.id) > 0.92) { g.fillStyle = '#fff3a0'; g.fillRect(px + pw / 2 - 1, py + ph / 2 - 1, 2.2, 2.2); } }
    }
    g.restore();
  }
  // v2.22: armour plates knocked off robots tumble to the ground and fade
  addDebris(x, y, col, w, h) { (this.debris = this.debris || []).push({ x, y, vx: (Math.random() - 0.5) * 120, vy: -120 - Math.random() * 80, r: 0, vr: (Math.random() - 0.5) * 14, t: 0, col, w, h }); if (this.debris.length > 40) this.debris.shift(); }
  // v2.24: sparks and smoke off damaged robots. One small shared pool (at most 70 bits, and fewer on low quality),
  // fed at a rate that grows with each lost plate, so a badly hit drone trails smoke and spits sparks
  hurtFx(x, y, lost, of, key) {
    if (lost <= 0) return;
    const P = this.hfx || (this.hfx = []), now = this.t, cap = this.quality() === 'low' ? 30 : 70;
    const T = this.hfxT || (this.hfxT = {}), last = T[key] ?? now, dt = Math.min(0.1, Math.max(0, now - last)); T[key] = now;
    const k = lost / of; // 0..1
    const rate = { spark: 4 + 18 * k * k, smoke: 3 + 9 * k }, acc = this.hfxA || (this.hfxA = {});
    for (const kind of ['spark', 'smoke']) {
      const id = key + kind; acc[id] = (acc[id] || 0) + rate[kind] * dt;
      while (acc[id] >= 1) {
        acc[id] -= 1; if (P.length >= cap) continue;
        if (kind === 'spark') P.push({ k: 0, x: x + (Math.random() - 0.5) * 18, y: y + (Math.random() - 0.3) * 10, vx: (Math.random() - 0.5) * 170, vy: -40 - Math.random() * 120, t: 0, life: 0.25 + Math.random() * 0.3 });
        else P.push({ k: 1, x: x + (Math.random() - 0.5) * 10, y: y - 4, vx: (Math.random() - 0.5) * 16, vy: -22 - Math.random() * 18, t: 0, life: 0.9 + k * 0.9, r: 3 + k * 3, a: 0.4 + 0.4 * k });
      }
    }
  }

  drawHurtFx(g) {
    const P = this.hfx; if (!P || !P.length) return;
    const now = this.t, dt = Math.min(0.05, Math.max(0, now - (this._hfxT ?? now))); this._hfxT = now;
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i]; p.t += dt;
      if (p.t >= p.life) { P[i] = P[P.length - 1]; P.pop(); continue; }
      const f = p.t / p.life;
      if (p.k === 0) {
        p.vy += 520 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        g.strokeStyle = f < 0.4 ? '#fff3c4' : '#ffb347'; g.globalAlpha = 1 - f; g.lineWidth = 2.2;
        g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * 0.04, p.y - p.vy * 0.04); g.stroke();
        if (f < 0.3) { g.fillStyle = 'rgba(255,220,140,0.5)'; g.beginPath(); g.arc(p.x, p.y, 3, 0, 7); g.fill(); }
      } else {
        p.vx *= 0.98; p.x += p.vx * dt; p.y += p.vy * dt;
        g.globalAlpha = p.a * (1 - f * f); g.fillStyle = f < 0.15 ? '#3a3238' : '#2a282f';
        g.beginPath(); g.arc(p.x, p.y, p.r + f * 9, 0, 7); g.fill();
      }
    }
    g.globalAlpha = 1;
  }

  drawDebris(g, game) {
    const D = this.debris; if (!D || !D.length) return;
    const now = this.t, dt = Math.min(0.05, Math.max(0, now - (this._debT ?? now))); this._debT = now;
    const w = game.world;
    for (let i = D.length - 1; i >= 0; i--) {
      const p = D[i]; p.t += dt;
      if (!p.rest) { p.vy += 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt; const gy = w && w.groundBelow ? w.groundBelow(p.x, p.y - 4) : null; if (gy != null && p.y >= gy - 1 && p.vy > 0) { if (Math.abs(p.vy) > 160) { p.vy *= -0.3; p.vx *= 0.5; p.vr *= 0.5; } else { p.y = gy - 1; p.rest = 1; } } }
      if (p.t > 6) { D.splice(i, 1); continue; }
      g.save(); g.globalAlpha = Math.min(1, (6 - p.t) / 1.5); g.translate(p.x, p.y); g.rotate(p.rest ? Math.round(p.r / Math.PI) * Math.PI : p.r);
      g.fillStyle = p.col; g.strokeStyle = '#0b0d12'; g.lineWidth = 1.2; g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); g.strokeRect(-p.w / 2, -p.h / 2, p.w, p.h);
      g.restore();
    }
  }

  impact(g, fx) {
    const k = fx.t; if (k > 0.55) return;
    const u = k / 0.55, r = 6 + u * 26, a = 1 - u;
    g.save(); g.translate(fx.x, fx.y + 10); g.globalAlpha = a;
    g.strokeStyle = fx.c === '#2b2b2b' ? '#f4ead6' : fx.c; g.lineWidth = 3 * (1 - u) + 1;
    g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke();
    g.lineWidth = 2; g.lineCap = 'round';
    for (let i = 0; i < 6; i++) { const an = i * 1.047 + (fx.rot || 0) * 3; g.beginPath(); g.moveTo(Math.cos(an) * (r + 3), Math.sin(an) * (r + 3)); g.lineTo(Math.cos(an) * (r + 9 - u * 6), Math.sin(an) * (r + 9 - u * 6)); g.stroke(); }
    g.restore();
  }

  drawDmg(g, game) {
    if (game.xpPops && game.xpPops.length) {
      g.save(); g.textAlign = 'center'; g.font = '700 14px PopT'; g.lineJoin = 'round';
      for (const d of game.xpPops) { const k = d.t / 1.1; g.globalAlpha = k > 0.6 ? (1 - k) / 0.4 : 1; const y = d.y - k * 40; g.lineWidth = 4; g.strokeStyle = '#0e0916'; g.strokeText(`+${d.n} XP`, d.x, y); g.fillStyle = '#c79bff'; g.fillText(`+${d.n} XP`, d.x, y); }
      g.restore();
    }
    if (!game.dmgs || !game.dmgs.length) return;
    g.save(); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    for (const d of game.dmgs) {
      const k = d.t / 0.8, pop = d.t < 0.12 ? 0.6 + d.t / 0.12 * 0.7 : 1.3 - Math.min(0.3, (d.t - 0.12) * 1.5);
      g.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
      g.font = `${d.big ? 26 : 19}px Pop`;
      const y = d.y - k * 34;
      g.save(); g.translate(d.x, y); g.scale(pop, pop);
      g.lineWidth = 5; g.strokeStyle = '#0e0916'; g.strokeText(String(d.n), 0, 0);
      g.fillStyle = d.big ? '#ff9d3d' : '#f4ead6'; g.fillText(String(d.n), 0, 0);
      g.restore();
    }
    g.restore();
  }

  drawLabels(g, game) {
    // name tags for other players: little pop-card pills
    g.save(); g.font = '700 11px PopT'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    for (const p of game.players.values()) {
      if (!p.seen || p.rm !== game.scene || p.out || p.es || (p.hd !== null && p.hd !== undefined)) continue;
      const x = p.rx + p.w / 2, y = p.ry - (p.dib ? 34 : 22);
      const name = (p.dib ? 'Enforcer' : (p.name || ''));
      const tw = g.measureText(name).width + 20;
      g.fillStyle = 'rgba(14,9,22,0.82)'; this.rr(g, x - tw / 2, y - 12, tw, 16, 8); g.fill();
      // v2.39: the mark by a name is a small gem in the colour of that player's camp rank
      if (p.dib) { g.fillStyle = '#ff6a5e'; g.beginPath(); g.arc(x - tw / 2 + 7, y - 4, 2.2, 0, 7); g.fill(); }
      else { const rc = (RANKS[p.rk | 0] || RANKS[0]).col, gx = x - tw / 2 + 7.5, gy = y - 4; g.fillStyle = rc; g.beginPath(); g.moveTo(gx, gy - 4); g.lineTo(gx + 3.4, gy); g.lineTo(gx, gy + 4); g.lineTo(gx - 3.4, gy); g.closePath(); g.fill(); }
      g.fillStyle = p.dib ? '#ffd8d0' : '#f4ead6'; g.fillText(name, x + 3, y);
    }
    // context hint over me: a pop card with a key cap
    const h = game.hint, m = game.me;
    this._hintBox = null;
    if (h && !game.convo && !m.downed && m.hidden === null && !m.escaped && !m.out) {
      const b = m.body; const x = b.x + b.w / 2, y = b.y - 34;
      const ok = h.ok !== false && h.kind !== 'door' && h.kind !== 'slot' ? true : h.ok;
      let txt = h.label; let cap = '';
      const mm = /^(Hold E|E): ?(.*)$/.exec(txt);
      if (mm) { cap = this.touch ? 'USE' : (mm[1] === 'Hold E' ? 'HOLD E' : 'E'); txt = mm[2]; }
      else if (/^Hold E to /.test(txt)) { cap = this.touch ? 'USE' : 'HOLD E'; txt = txt.replace(/^Hold E to /, ''); }
      const acc = ok ? '#ffc83d' : '#ff6a5e';
      g.font = '600 11px PopT';
      const tw = g.measureText(txt).width;
      g.font = '700 9px Cond';
      const cw = cap ? g.measureText(cap).width + 12 : 0;
      const W = tw + cw + (cap ? 30 : 24), cx0 = (game.cam && game.cam.x) || 0, x0 = Math.max(cx0 + 6, Math.min(x - W / 2, cx0 + WVW - W - 6));
      this._hintBox = { x: x0 + W / 2, y: y - 5.5, w: W, h: 23 };
      g.fillStyle = 'rgba(0,0,0,0.3)'; this.rr(g, x0, y - 15, W, 23, 8); g.fill();
      g.fillStyle = 'rgba(14,9,22,0.88)'; this.rr(g, x0, y - 17, W, 23, 8); g.fill();
      g.fillStyle = acc; this.rr(g, x0 + 4, y - 12, 2, 13, 1); g.fill();
      let cx = x0 + 11;
      if (cap) {
        g.fillStyle = acc; this.rr(g, cx, y - 13, cw, 15, 4); g.fill();
        g.fillStyle = '#0e0916'; g.textAlign = 'center'; g.font = '700 9px Cond'; g.fillText(cap, cx + cw / 2, y - 1.5);
        cx += cw + 7;
      }
      g.font = '600 11px PopT'; g.textAlign = 'left'; g.fillStyle = ok ? '#f4ead6' : '#ffd0c8'; g.fillText(txt, cx, y - 1.5);
    }
    g.restore();
  }

  // smoke puck clouds: soft grey puffs that swell, drift and thin out
  drawSmoke(g, game) {
    const S = game.smokes; if (!S || !S.length) return;
    g.save();
    for (const k of S) {
      const u = k.t / k.life, grow = Math.min(1, k.t / 0.5);
      const a = (k.t < 0.3 ? k.t / 0.3 : u > 0.75 ? (1 - u) / 0.25 : 1) * 0.82;
      for (let i = 0; i < 9; i++) {
        const an = k.seed + i * 0.7, rr = (18 + (i % 3) * 16) * grow * (k.sz || 1);
        const px = k.x + Math.cos(an + k.t * 0.4) * rr * 1.3, py = k.y - 22 + Math.sin(an * 1.7 + k.t * 0.3) * rr * 0.55 - k.t * 4;
        const r = (34 + (i % 4) * 9) * (0.5 + grow * 0.5) * (k.sz || 1);
        const gr = g.createRadialGradient(px, py, 0, px, py, r);
        gr.addColorStop(0, `rgba(190,196,206,${a * 0.6})`); gr.addColorStop(0.6, `rgba(150,156,168,${a * 0.35})`); gr.addColorStop(1, 'rgba(120,126,140,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(px, py, r, 0, 7); g.fill();
      }
    }
    g.restore();
  }

  // ------------------------------------------------------------ ambience
  drawAmbience(g, theme, dt, cam, q) {
    const kind = theme.particles;
    if (this.lastTheme !== kind) { this.amb = []; this.lastTheme = kind; }
    const want = q === 'high' ? 44 : 16;
    if (this.amb.length > want) this.amb.length = want;
    while (this.amb.length < want) this.amb.push({ x: Math.random() * VW, y: Math.random() * VH, v: Math.random(), p: Math.random() * 7 });
    const t = this.t, rim = theme.rim || '170,210,230';
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (const a of this.amb) {
      if (kind === 'motes' || kind === 'dust') {
        a.y += (kind === 'dust' ? 5 : -4 - a.v * 6) * dt; a.x += Math.sin(t * 0.7 + a.p) * 10 * dt;
        const tw = 0.5 + 0.5 * Math.sin(t * 2 + a.p * 3), r = 0.8 + a.v * 1.6;
        g.fillStyle = `rgba(${rim},${(0.12 + a.v * 0.3) * tw})`; g.beginPath(); g.arc(a.x, a.y, r * 2.4, 0, 7); g.fill();
        g.fillStyle = `rgba(235,245,255,${(0.25 + a.v * 0.4) * tw})`; g.beginPath(); g.arc(a.x, a.y, r * 0.7, 0, 7); g.fill();
      } else if (kind === 'leaves') {
        a.y += (16 + a.v * 18) * dt; a.x += (Math.sin(t * 1.3 + a.p) * 30 - 10) * dt;
        g.globalCompositeOperation = 'source-over';
        g.save(); g.translate(a.x, a.y); g.rotate(t * 2 + a.p); g.fillStyle = 'rgba(4,4,10,0.85)'; g.beginPath(); g.ellipse(0, 0, 4.5, 2, 0, 0, 7); g.fill(); g.fillStyle = `rgba(${rim},0.35)`; g.fillRect(-3, -2, 5, 0.8); g.restore();
        g.globalCompositeOperation = 'lighter';
      } else if (kind === 'embers' || kind === 'sparks' || kind === 'ash') {
        a.y -= (18 + a.v * 30) * dt; a.x += Math.sin(t * 2 + a.p) * 14 * dt;
        const c = kind === 'sparks' ? '140,255,230' : `255,${110 + a.v * 80 | 0},60`;
        g.fillStyle = `rgba(${c},${0.18 + a.v * 0.2})`; g.beginPath(); g.arc(a.x, a.y, 3 + a.v * 3, 0, 7); g.fill();
        g.fillStyle = `rgba(${c},${0.6 + a.v * 0.4})`; g.beginPath(); g.arc(a.x, a.y, 0.9 + a.v * 1.2, 0, 7); g.fill();
      } else if (kind === 'drip') {
        a.y += (120 + a.v * 160) * dt; g.strokeStyle = `rgba(${rim},0.3)`; g.lineWidth = 1.2; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(a.x, a.y + 9); g.stroke();
      }
      if (a.y > VH + 10) { a.y = -10; a.x = Math.random() * VW; }
      if (a.y < -10) { a.y = VH + 10; a.x = Math.random() * VW; }
      if (a.x < -10) a.x = VW + 10; if (a.x > VW + 10) a.x = -10;
    }
    // v2.50: a few big out-of-focus light orbs drifting through the air (bokeh), from cached glow sprites
    {
      const glow = theme.glow || rim, orbA = this.orb(rim), orbB = this.orb(glow), n = q === 'high' ? 7 : 4;
      for (let i = 0; i < n; i++) {
        const s = 38 + ((i * 37) % 64), sp = 5 + (i % 3) * 5;
        const x = ((i * 211.3 + t * sp) % (VW + 220)) - 110, y = VH * (0.2 + 0.6 * (((i * 0.37 + 0.13) % 1))) + Math.sin(t * 0.4 + i * 1.7) * 24;
        g.globalAlpha = (0.04 + 0.055 * (0.5 + 0.5 * Math.sin(t * 0.5 + i * 2.3))) * (q === 'high' ? 1 : 0.7);
        g.drawImage(i % 3 === 2 ? orbB : orbA, x - s, y - s, s * 2, s * 2);
      }
    }
    g.restore();
  }

  // ------------------------------------------------------------ HUD
  // every panel in the game is a pop card: a dark rounded slab with one thin coloured line down its left
  rr(g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h); g.lineTo(x + r, y + h);
    g.quadraticCurveTo(x, y + h, x, y + h - r); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
  }
  // v2.7: one plate for the whole HUD: flat and dark with a cut corner, a thin edge and a full-height accent bar
  cutPath(g, x, y, w, h, c) {
    c = Math.min(c, w / 2, h / 2);
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + w - c, y); g.lineTo(x + w, y + c); g.lineTo(x + w, y + h); g.lineTo(x + c, y + h); g.lineTo(x, y + h - c); g.closePath();
  }
  // the logo's slash: a leaning bar, used for health, meters and accents
  slash(g, x, y, w, h, k = h * 0.45) { g.beginPath(); g.moveTo(x + k, y); g.lineTo(x + w, y); g.lineTo(x + w - k, y + h); g.lineTo(x, y + h); g.closePath(); }
  card(g, x, y, w, h, acc = '#9aa0b8', o = {}) {
    // v2.54: a solid cut plate, the same shape as the menus. The accent is the logo's double slash on the top edge.
    const c = o.c == null ? Math.min(10, h * 0.24) : o.c;
    g.save();
    if (!o.noShadow) { g.fillStyle = 'rgba(0,0,0,0.42)'; this.cutPath(g, x + 3, y + 4, w, h, c); g.fill(); }
    this.cutPath(g, x, y, w, h, c); g.fillStyle = o.bg0 || 'rgba(17,16,22,0.93)'; g.fill();
    g.strokeStyle = 'rgba(241,236,224,0.3)'; g.lineWidth = 1.5; g.stroke();
    if (acc && !o.noLine) { g.fillStyle = acc; this.slash(g, x + 10, y - 2, 26, 5, 4); g.fill(); this.slash(g, x + 38, y - 2, 11, 5, 4); g.fill(); }
    g.restore();
  }
  // old name, same look
  panel(g, x, y, w, h, acc) { this.card(g, x, y, w, h, typeof acc === 'string' ? acc : '#9aa0b8'); }
  stripe(g, x, y, w, h, c = '#ff9d3d') { g.fillStyle = c; this.rr(g, x, y, w, h, h / 2); g.fill(); }

  // a small chip with a coloured dot, like a label on a pop card
  tag(g, text, x, y, acc = '#ff9d3d', fg = '#f4ead6') {
    g.save(); g.font = '700 12px PopT'; g.textBaseline = 'middle';
    const w = g.measureText(text).width + 26;
    const gr = g.createLinearGradient(0, y, 0, y + 20); gr.addColorStop(0, 'rgba(28,31,42,0.95)'); gr.addColorStop(1, 'rgba(9,10,15,0.95)');
    this.rr(g, x, y, w, 20, 10); g.fillStyle = gr; g.fill();
    g.save(); this.rr(g, x, y, w, 20, 10); g.clip(); g.fillStyle = hexRGBA(acc, 0.2); g.fillRect(x, y, 34, 20); g.restore();
    g.strokeStyle = hexRGBA(acc, 0.45); g.lineWidth = 1; this.rr(g, x + 0.5, y + 0.5, w - 1, 19, 9.5); g.stroke();
    g.fillStyle = acc; g.beginPath(); g.arc(x + 11, y + 10, 3.2, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.75)'; g.beginPath(); g.arc(x + 10, y + 9, 1, 0, 7); g.fill();
    g.fillStyle = fg; g.fillText(text, x + 18, y + 10.5);
    g.restore();
    return w;
  }

  // a glowing diamond heart
  heart(g, x, y, full, s = 1) {
    g.save(); g.translate(x, y); g.scale(s, s);
    const shape = () => { g.beginPath(); g.moveTo(0, -11); g.lineTo(9, 0); g.lineTo(0, 11); g.lineTo(-9, 0); g.closePath(); };
    if (full) {
      g.globalCompositeOperation = 'lighter';
      const gl = g.createRadialGradient(0, 0, 0, 0, 0, 20); gl.addColorStop(0, 'rgba(255,90,100,0.5)'); gl.addColorStop(1, 'rgba(255,90,100,0)');
      g.fillStyle = gl; g.fillRect(-20, -20, 40, 40);
      g.globalCompositeOperation = 'source-over';
      shape(); g.fillStyle = '#ff6a5e'; g.fill();
      g.beginPath(); g.moveTo(0, -11); g.lineTo(9, 0); g.lineTo(0, 0); g.closePath(); g.fillStyle = 'rgba(255,220,214,0.7)'; g.fill();
    } else { shape(); g.lineWidth = 1.4; g.strokeStyle = 'rgba(244,234,214,0.3)'; g.stroke(); }
    g.restore();
  }

  // gadget icons for the HUD, the Kit Locker and thrown gadgets
  gadget(g, id, x, y, s = 1, spin = 0) {
    g.save(); g.translate(x, y); g.scale(s, s); if (spin) g.rotate(spin);
    g.strokeStyle = INK; g.lineWidth = 2.4;
    if (id === 'smoke') {
      g.fillStyle = '#7d8590'; g.beginPath(); g.ellipse(0, 0, 11, 7, 0, 0, 7); g.fill(); g.stroke();
      g.fillStyle = '#4a5058'; g.fillRect(-11, -1, 22, 3);
      g.fillStyle = '#d9dee4'; for (let k = -1; k <= 1; k++) { g.beginPath(); g.arc(k * 5, -3, 1.5, 0, 7); g.fill(); }
    } else if (id === 'flash') {
      g.fillStyle = '#e8d23c'; A.roundRect(g, -6, -10, 12, 20, 3); g.fill(); g.stroke();
      g.fillStyle = '#2b2b2b'; g.fillRect(-6, -3, 12, 4);
      g.fillStyle = '#fff8d0'; g.beginPath(); for (let i = 0; i < 8; i++) { const r = i % 2 ? 1.6 : 4, a = i * Math.PI / 4; g.lineTo(Math.cos(a) * r, 6 + Math.sin(a) * r); } g.fill();
    } else if (id === 'rattle') {
      g.fillStyle = '#8a5a34'; A.roundRect(g, -9, -7, 18, 14, 3); g.fill(); g.stroke();
      g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 1.2; for (let k = -1; k <= 1; k++) { g.beginPath(); g.moveTo(-9, k * 4); g.lineTo(9, k * 4); g.stroke(); }
      g.fillStyle = '#ff5a3a'; g.beginPath(); g.arc(5, -7, 2.4, 0, 7); g.fill();
      g.strokeStyle = INK; g.lineWidth = 1.8; g.beginPath(); g.moveTo(-4, -7); g.lineTo(-6, -12); g.stroke();
    } else if (id === 'bit') {
      g.fillStyle = '#c9a23d'; g.beginPath(); for (let i = 0; i < 6; i++) { const a = i * 1.047; g.lineTo(Math.cos(a) * 5, Math.sin(a) * 5); } g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#3a2a08'; g.beginPath(); g.arc(0, 0, 1.6, 0, 7); g.fill();
    } else this.pickup(g, 'grenade', 0, 0);
    g.restore();
  }

  // v2.9: hiding: the view closes in to a slit, your breathing pulses, and a card says how close he is
  drawHiding(g, game) {
    const t = this.t, m = game.me, en = game.enemies && game.enemies.enf, b = m.body;
    const d = en && game.R.released ? Math.hypot(en.x - b.x, en.y - b.y) / TILE : 99;
    const near = d < 7, close = d < 3.5;
    const br = 0.5 + 0.5 * Math.sin(t * (close ? 5 : near ? 3.2 : 1.8));
    const vg = g.createRadialGradient(VW / 2, VH / 2, VH * (0.2 - br * 0.02), VW / 2, VH / 2, VW * 0.62);
    vg.addColorStop(0, 'rgba(2,2,6,0)'); vg.addColorStop(0.55, 'rgba(2,2,6,0.55)'); vg.addColorStop(1, 'rgba(2,2,6,0.96)');
    g.fillStyle = vg; g.fillRect(0, 0, VW, VH);
    const slit = 118 - br * 6;
    g.fillStyle = 'rgba(2,2,6,0.82)'; g.fillRect(0, 0, VW, VH / 2 - slit); g.fillRect(0, VH / 2 + slit, VW, VH / 2 - slit);
    g.fillStyle = 'rgba(244,234,214,0.08)'; g.fillRect(0, VH / 2 - slit - 1, VW, 1); g.fillRect(0, VH / 2 + slit, VW, 1);
    if (close) { const eg = g.createRadialGradient(VW / 2, VH / 2, VH * 0.45, VW / 2, VH / 2, VW * 0.64); eg.addColorStop(0, 'rgba(160,20,20,0)'); eg.addColorStop(1, `rgba(160,20,20,${0.14 + br * 0.08})`); g.fillStyle = eg; g.fillRect(0, 0, VW, VH); }
    const col = close ? '#ff6a5e' : near ? '#ffc83d' : '#7fe3ff';
    const w = 300, x = VW / 2 - w / 2, y = VH / 2 + slit + 14;
    this.card(g, x, y, w, 52, col);
    g.textAlign = 'center';
    // v2.19: no status words: your own whisper from inside the hiding spot
    g.font = 'italic 15px PopT'; g.fillStyle = col; g.fillText(close ? '"He\'s right there. Don\'t breathe."' : near ? '"Footsteps... stay still."' : '"Okay. Nobody saw me."', VW / 2, y + 23);
    g.font = '600 12px PopT'; g.fillStyle = 'rgba(244,234,214,0.82)'; g.fillText(close || near ? 'Wait for him to pass, or throw a lure to pull him away' : 'Stay as long as you like', VW / 2, y + 41);
    // v2.21: the controls while hidden, and an arrow for the side your lure goes out of
    const f = b.facing || 1, ay = VH / 2, ax = VW / 2 + f * 170, pulse = 0.55 + 0.45 * Math.sin(t * 4);
    g.save(); g.globalAlpha = m.hideTossT > 0 ? 1 : 0.5 + pulse * 0.35; g.fillStyle = m.hideTossT > 0 ? '#ffc83d' : 'rgba(244,234,214,0.85)'; g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(ax + f * 22, ay); g.lineTo(ax - f * 4, ay - 14); g.lineTo(ax - f * 4, ay - 6); g.lineTo(ax - f * 24, ay - 6); g.lineTo(ax - f * 24, ay + 6); g.lineTo(ax - f * 4, ay + 6); g.lineTo(ax - f * 4, ay + 14); g.closePath(); g.fill(); g.stroke(); g.restore();
    const keys = this.touch ? [['STICK', 'pick a side'], ['THROW', `lure (${LURE_COST_R} scrap)`], ['USE', 'get out']] : [['A / D', 'pick a side'], ['T', `throw a lure (${LURE_COST_R} scrap)`], ['E / SPACE', 'get out']];
    g.font = '700 11px PopT'; const parts = keys.map(([k, v]) => ({ k, v, wk: g.measureText(k).width + 12, wv: 0 })); g.font = '600 12px PopT'; parts.forEach((q) => { q.wv = g.measureText(q.v).width; });
    const tw = parts.reduce((n, q) => n + q.wk + 6 + q.wv + 18, -18); let kx = VW / 2 - tw / 2; const ky = y - 30;
    g.fillStyle = 'rgba(8,10,14,0.72)'; g.fillRect(kx - 10, ky - 16, tw + 20, 26);
    for (const q of parts) {
      g.fillStyle = 'rgba(242,237,226,0.92)'; g.fillRect(kx, ky - 11, q.wk, 16); g.font = '700 11px PopT'; g.fillStyle = '#0c0e13'; g.textAlign = 'left'; g.fillText(q.k, kx + 6, ky + 1.5);
      g.font = '600 12px PopT'; g.fillStyle = 'rgba(244,234,214,0.78)'; g.fillText(q.v, kx + q.wk + 6, ky + 1.5); kx += q.wk + 6 + q.wv + 18;
    }
    g.textAlign = 'left';
  }

  // v2.12: the UI scale setting, from 85% to 125%
  uiS() { const v = +(this.sv.settings.uiScale || 1); return v > 0.5 && v < 2 ? v : 1; }
  // scale what follows about a screen corner, so each HUD piece stays pinned where it was
  uiAt(g, ax, ay) { const u = this.uiS(); if (u === 1) return; g.translate(ax, ay); g.scale(u, u); g.translate(-ax, -ay); }

  drawHUD(g, game, room) {
    const m = game.me, R = game.R, t = this.t;
    const H = this.hudTick(game);
    g.save();
    g.textBaseline = 'alphabetic';
    // a flash snapper going off near you whites out the screen for a moment
    if (game.flashT > 0) { g.fillStyle = `rgba(255,250,232,${Math.min(0.85, game.flashT * 2.4)})`; g.fillRect(0, 0, VW, VH); }
    if (game.doorFade > 0) { const k = game.doorFade / 0.45; g.fillStyle = `rgba(0,0,0,${Math.min(1, k * 1.3)})`; g.fillRect(0, 0, VW, VH); }
    if (game.scene === 'hq') {
      if (!this.menuUp) {
      g.save(); this.uiAt(g, 0, 0);
      if (!game.net.online) this.card(g, 14, 12, 316, 58, '#7fe3ff');
      if (!game.net.online) {
      g.font = '700 20px Cond'; g.fillStyle = '#f4ead6'; g.fillText('My HQ', 26, 47);
      g.font = '600 13.5px PopT'; g.fillStyle = 'rgba(244,234,214,0.78)';
      const players = game.roster.size;
      g.fillText(game.net.online ? `${players} in the room${game.net.roomCode ? ' · code ' + game.net.roomCode : ''}` : `Solo · ${diffOf({ diff: game.lobby.diff }).name}`, 124, 36);
      g.fillStyle = 'rgba(244,234,214,0.78)'; g.fillText(`Next: ${game.lobby.chapter === 5 ? 'Free Roam' : 'Chapter ' + game.lobby.chapter + ', ' + ((CHAPTERS[game.lobby.chapter - 1] || {}).title || '')}${game.lobby.mode === 'player' ? ' · a player is the Enforcer' : ''}`, 124, 56);
      }
      g.restore(); g.save(); if (this.touch) g.translate(0, 64); this.uiAt(g, VW, 0); this.scrapCount(g, VW - 150, 12); g.restore();
      // v2.15: a pointer to the mission door while it is off to the right, so new players know where raids start
      if (!game.tut && m.body.x < 47 * 32 && !game.convo) {
        const pulse = 0.75 + Math.sin(this.t * 4) * 0.25, txt = 'Mission door';
        g.save(); this.uiAt(g, VW, VH / 2); g.font = '700 13px PopT'; const tw = g.measureText(txt).width;
        const x1 = VW - 12, x0 = x1 - tw - 40, y = VH / 2 - 15;
        this.card(g, x0, y, x1 - x0, 30, null);
        g.fillStyle = '#f4ead6'; g.textAlign = 'left'; g.fillText(txt, x0 + 14, y + 20);
        g.globalAlpha = pulse; g.fillStyle = '#ffc83d'; g.beginPath(); g.moveTo(x1 - 18, y + 9); g.lineTo(x1 - 9, y + 15); g.lineTo(x1 - 18, y + 21); g.closePath(); g.fill();
        g.restore();
      }
      if (game.tut) this.drawTutorial(g, game);
      }
    } else if (R) {
      if (m.hidden !== null && m.hidden !== undefined && !m.isDiboy) this.drawHiding(g, game);
      // v2.36 Signal: health as one bar of segments with your name over it, scrap beside it. Bottom left,
      // or top left on touch screens where the stick sits bottom left
      const low = m.hp === 1 && !m.isDiboy;
      const tl = this.touch, PW = m.isDiboy ? 270 : Math.max(222, 30 + m.maxHp * 45 + 78), PH = 50, px0 = 14, py0 = tl ? 12 : VH - 14 - PH;
      { const u = this.uiS(); this._hpRect = tl ? { x: px0 * u, y: py0 * u, w: PW * u, h: PH * u } : { x: px0 * u, y: VH - (VH - py0) * u, w: PW * u, h: PH * u }; }
      g.save(); this.uiAt(g, 0, tl ? 0 : VH);
      this.card(g, px0, py0, PW, PH, m.isDiboy || low ? '#ff6a5e' : null, { noLine: !(m.isDiboy || low) });
      if (m.isDiboy) {
        g.font = '700 15px Cond'; g.fillStyle = '#ff6a5e'; g.fillText('You are the Enforcer', px0 + 12, py0 + 21);
        g.font = '600 12px PopT'; g.fillStyle = 'rgba(241,236,224,0.86)'; g.fillText('Catch them all before they escape', px0 + 12, py0 + 39);
      } else {
        g.font = '700 12px PopT'; g.fillStyle = '#d5d2ca'; g.fillText(R.free ? `${charDef(m.look.char).name} · Level ${this.sv.level || 1}` : charDef(m.look.char).name, px0 + 12, py0 + 18);
        const sh = H.shake > 0 ? Math.sin(t * 95) * H.shake * 12 : 0;
        const SW = 42, SG = 3, sx0 = px0 + 12, sy0 = py0 + 26;
        this._segAt = (i) => ({ x: sx0 + i * (SW + SG) + SW / 2, y: sy0 + 4 });
        for (let i = 0; i < m.maxHp; i++) {
          const x = sx0 + i * (SW + SG) + sh, full = i < m.hp;
          const gn = H.gain[i] != null && H.gain[i] < 0.4 ? 1 - H.gain[i] / 0.4 : 0;
          const beat = full && low ? 0.75 + Math.max(0, Math.sin(t * 4)) * 0.25 : 1;
          this.slash(g, x, sy0, SW, 13, 6); g.fillStyle = 'rgba(255,255,255,0.13)'; g.fill();
          if (full) {
            g.globalAlpha = beat; g.fillStyle = '#e8233a'; g.fill(); this.slash(g, x + 3, sy0, SW - 3, 4, 2); g.fillStyle = '#ff6b78'; g.fill(); g.globalAlpha = 1;
          }
          if (gn > 0) { g.fillStyle = `rgba(255,255,255,${gn * 0.75})`; this.slash(g, x, sy0, SW, 13, 6); g.fill(); }
        }
        this.drawShards(g, H);
        // scrap, at the right end of the panel
        const n = Math.round(H.scr ?? this.sv.scraps), pu = H.scrPulse > 0 ? H.scrPulse / 0.3 : 0, sxs = px0 + PW - 64;
        this.scrap(g, sxs + 8, py0 + PH / 2 + 1, this.t * (1 + pu * 6));
        g.font = '700 15px PopT'; g.fillStyle = pu > 0 ? '#fff1b8' : '#f1ece0'; g.textBaseline = 'middle'; g.fillText(n.toLocaleString('en-US'), sxs + 20, py0 + PH / 2 + 2); g.textBaseline = 'alphabetic';
        for (const pl of H.plus || []) {
          const u = pl.t / 1.1; if (u >= 1) continue;
          g.save(); g.globalAlpha = u < 0.1 ? u / 0.1 : 1 - Math.max(0, u - 0.6) / 0.4;
          g.font = '700 13px PopT'; g.fillStyle = '#d9b860'; g.shadowColor = 'rgba(0,0,0,.8)'; g.shadowBlur = 6;
          g.fillText('+' + pl.n, sxs + 20, py0 - 6 - u * 16); g.restore();
        }
      }
      g.restore();
      if (!m.isDiboy) { g.save(); this.uiAt(g, VW, VH); this.drawHotbar(g, game); g.restore(); }
      // objectives + the bearing strip
      // v2.35: on touch screens the goals sit under the top row of buttons instead of behind them
      // v2.36 Signal: the goals sit top left (top right under the buttons on touch screens)
      g.save(); if (this.touch) g.translate(0, 64); this.uiAt(g, this.touch ? VW : 0, 0); this.drawObjectives(g, game); g.restore(); if (this._objBox) this._objBox.ax = this.touch ? VW : 0; if (this.touch && this._objBox && !this._objBox.tm) this._objBox = { ...this._objBox, y: this._objBox.y + 64, tm: 1 };
      if (!(R.introT > 0)) this.drawCompass(g, game);
      // timers
      let msg = null, col = '#ffc83d';
      if (!R.released) {
        if (m.isDiboy || !game.enemies || !game.enemies.enf) { msg = m.isDiboy ? `You're released in ${Math.max(0, Math.ceil(R.releaseT))}` : `The Enforcer is let out in ${Math.max(0, Math.ceil(R.releaseT))}`; col = '#ffc83d'; }
      }
      const calling = game.enemies && game.enemies.drones.find((d) => !d.dead && d.call > 0 && Math.abs(d.x - m.body.x) < 26 * TILE && Math.abs(d.y - m.body.y) < 16 * TILE);
      void calling; // v2.16: the drone's own countdown tag is enough, no banner
      if (R.escapeT >= 0 && !R.ended) { msg = `Extraction leaves in ${Math.ceil(R.escapeT)}`; col = '#5dff7a'; }
      if (m.downed && !game.isSoloRound()) { msg = `You're down! Hold on ${Math.ceil(m.downT)}`; col = '#ff6a5e'; }
      if ((m.escaped || m.out) && !R.ended && !(m.ext && m.ext.t < 5)) {
        const sp = m.spectate && game.players.get(m.spectate);
        msg = (m.escaped ? 'Extracted! ' : 'Out this round. ') + (sp ? `Watching ${sp.name} (jump to switch)` : 'Waiting for the round to end…');
        col = m.escaped ? '#5dff7a' : '#ff6a5e';
      }
      if (msg) {
        g.font = '700 17px Cond'; g.textAlign = 'center';
        const tw = g.measureText(msg).width + 48;
        // v2.9: sits left of the hotbar so it never covers your slots
        const wx = Math.min(VW / 2, (VW - 330 * this.uiS()) / 2 + 4);
        g.save(); this.uiAt(g, wx, VH);
        this.card(g, wx - tw / 2, VH - 66, tw, 46, col);
        g.fillStyle = col; g.fillText(msg, wx + 4, VH - 36); g.textAlign = 'left';
        g.restore();
      }
      if (low && !m.downed) {
        // v2.23: low health is a calm, slow glow at the very edges, no heartbeat strobe
        const p = 0.85 + Math.sin(t * 1.6) * 0.15;
        const eg = g.createRadialGradient(VW / 2, VH / 2, VH * 0.5, VW / 2, VH / 2, VW * 0.66);
        eg.addColorStop(0, 'rgba(190,24,34,0)'); eg.addColorStop(1, `rgba(190,24,34,${0.16 * p})`);
        g.fillStyle = eg; g.fillRect(0, 0, VW, VH);
      }
      this.drawChain(g, game);
      if (game.hurtAt != null && game.time - game.hurtAt < 0.45) {
        // v2.23: a real hit: a soft red glow at the edges only, fading fast; the middle stays clear
        const u = (game.time - game.hurtAt) / 0.45, k = (1 - u) * (1 - u);
        const eg = g.createRadialGradient(VW / 2, VH / 2, VH * 0.42, VW / 2, VH / 2, VW * 0.62);
        eg.addColorStop(0, 'rgba(230,36,40,0)'); eg.addColorStop(1, `rgba(230,36,40,${k * 0.36})`);
        g.fillStyle = eg; g.fillRect(0, 0, VW, VH);
      }
    }
    // room name banner on entering a new room
    // v2.14: only the first time you ever step into a place, not every time you go back
    if (room && game.newRoom === room.id && (!this.banner || this.banner.id !== room.id)) { this.banner = { id: room.id, name: room.name, t: 0 }; game.newRoom = null; }
    if (this.banner) {
      this.banner.t += 1 / 60;
      const bt = this.banner.t;
      if (bt < 2.6 && game.scene === 'round' && !(R && R.introT > 0)) {
        const a = bt < 0.25 ? bt / 0.25 : bt > 2.1 ? 1 - (bt - 2.1) / 0.5 : 1;
        const sc = bt < 0.12 ? 1.2 - bt * 1.6 : 1;
        g.save(); g.globalAlpha = a; g.translate(VW / 2, 112); g.scale(sc, sc);
        g.font = '700 14px PopT'; g.textAlign = 'center'; g.fillStyle = '#d5d2ca'; g.fillText('New area', 0, -26);
        g.font = '700 25px Cond'; g.shadowColor = 'rgba(0,0,0,0.7)'; g.shadowBlur = 12;
        g.fillStyle = '#f4ead6'; g.fillText(this.banner.name, 0, 6);
        g.shadowBlur = 0;
        g.fillStyle = '#e8233a'; this.slash(g, -46, 15, 64, 5, 4); g.fill(); this.slash(g, 22, 15, 24, 5, 4); g.fill();
        g.restore();
      }
    }
    this.drawCaption(g, game);
    // v2.24: markers off screen get a small arrow at the edge pointing the way
    if (game.R && game.R.marks && !game.mapOpen) for (const mk of game.R.marks) { if (game.muted && game.muted.has(mk.pid)) continue;
      const sx = (mk.x - game.cam.x) * ZOOM, sy = (mk.y - 30 - game.cam.y) * ZOOM;
      if (sx > 0 && sx < VW && sy > 0 && sy < VH) continue;
      const cx = Math.max(28, Math.min(VW - 28, sx)), cy = Math.max(sx > VW - 300 ? 150 : 90, Math.min(VH - 100, sy)), a = Math.atan2(sy - cy, sx - cx);
      const mc = (mk.pid ?? game.me.pid) === game.me.pid ? '#ff6fb5' : '#7fe3ff'; g.save(); g.translate(cx, cy); g.globalAlpha = 0.85; this.mapPin(g, 0, 8, mk.n, 1.1, mc); g.rotate(a); g.fillStyle = mc; g.beginPath(); g.moveTo(18, 0); g.lineTo(11, -5); g.lineTo(11, 5); g.closePath(); g.fill(); g.restore();
    }
    // toasts: small cards that pop in under the top bar
    let ty = game.scene === 'round' ? 142 : 90;
    for (const tt of game.toasts) {
      const a = tt.t < 0.12 ? tt.t / 0.12 : tt.t > 3 ? 1 - (tt.t - 3) / 0.6 : 1;
      const sc = tt.t < 0.12 ? 1.15 - tt.t * 1.25 : 1;
      g.save(); g.globalAlpha = Math.max(0, a); g.font = '600 15px PopT';
      const tw = g.measureText(tt.text).width + 40;
      // v2.27: in Free Roam keep toasts clear of the taller panel on the right
      const rx = game.scene === 'round' && game.R && game.R.free && !game.me.isDiboy ? VW - 272 - 24 : VW, tcx = Math.max(tw / 2 + 10, Math.min(VW / 2, rx - tw / 2));
      g.translate(tcx, ty + 16); g.scale(sc, sc);
      this.card(g, -tw / 2, -16, tw, 32, '#7fe3ff');
      g.fillStyle = '#f4ead6'; g.textAlign = 'center'; g.fillText(tt.text, 5, 5);
      g.restore(); ty += 38;
    }
    if (game.lootPanel) this.drawLootPanel(g, game, game.lootPanel);
    this.drawPops(g, game);
    // v2.12: in a raid the version sits on the hotbar's key line, so the scrap slot never covers it
    if (!game.R || this.touch) { g.font = '600 12px PopT'; g.fillStyle = 'rgba(244,234,214,0.78)'; g.textAlign = 'right'; g.fillText(VERSION_LABEL, VW - 14, VH - 12); }
    g.restore();
  }

  // grade cards beside you, like a shot grade in a basketball game: EXCELLENT, SLIGHTLY EARLY, TOO LATE
  drawPops(g, game) {
    const pops = game.pops; if (!pops || !pops.length) return;
    const m = game.me, b = m.body, cam = game.cam;
    const sx = (b.x + b.w / 2 - cam.x) * Z, sy = (b.y - cam.y) * Z;
    const right = sx < VW - 260;
    let y = Math.max(96, Math.min(VH - 90, sy + 10));
    g.save(); g.textBaseline = 'alphabetic';
    for (let i = pops.length - 1; i >= 0; i--) {
      const c = pops[i], u = c.t / c.life;
      const a = c.t < 0.08 ? c.t / 0.08 : c.t > c.life - 0.3 ? (c.life - c.t) / 0.3 : 1;
      const sc = u < 0.1 ? 1.25 - 2.5 * u : 1;
      const tf = c.big ? '700 20px Cond' : '700 14px Cond';
      g.font = tf; const tw = g.measureText(c.title).width;
      g.font = '600 12.5px PopT'; const sw = c.sub ? g.measureText(c.sub).width : 0;
      const w = Math.max(tw, sw, c.bar ? 120 : 0) + 34;
      const h = (c.big ? 38 : 30) + (c.sub ? 16 : 0) + (c.bar ? 14 : 0);
      y -= h + 8;
      const x = right ? Math.min(VW - w - 12, sx + 34) : Math.max(12, sx - 34 - w);
      const rise = (1 - Math.min(1, c.t / 0.25)) * 8;
      g.save(); g.globalAlpha = Math.max(0, a);
      g.translate(x + (right ? 0 : w), y + h / 2 + rise); g.scale(sc, sc); g.translate(right ? 0 : -w, -h / 2);
      this.card(g, 0, 0, w, h, c.col);
      g.font = tf; g.fillStyle = c.col;
      g.fillText(c.title, 16, c.big ? 30 : 23);
      let yy = c.big ? 30 : 23;
      if (c.sub) { yy += 16; g.font = '600 12.5px PopT'; g.fillStyle = 'rgba(244,234,214,0.72)'; g.fillText(c.sub, 16, yy); }
      if (c.bar) {
        const bx = 16, bw = w - 32, by = yy + 8;
        g.fillStyle = 'rgba(255,240,207,0.12)'; this.rr(g, bx, by, bw, 4, 2); g.fill();
        g.fillStyle = 'rgba(255,200,61,0.45)'; this.rr(g, bx, by, bw * Math.max(0, c.bar.a - 0.12), 4, 2); g.fill();
        g.fillStyle = '#5dff7a'; g.fillRect(bx + bw * Math.max(0, c.bar.a), by, bw * Math.max(0.04, c.bar.b - c.bar.a), 4);
        g.fillStyle = '#fff'; g.fillRect(bx + bw * Math.max(0, Math.min(1, c.bar.pos)) - 1, by - 3, 2, 10);
      }
      g.restore();
    }
    g.restore();
  }

  // a field-kit bearing strip: where the extract, the drop points, teammates and the Enforcer are, left or right of you
  drawCompass(g, game) {
    const R = game.R, m = game.me, t = this.t;
    const b = (m.escaped || m.out) ? null : m.body;
    const px = b ? b.x + b.w / 2 : game.cam.x + WVW / 2;
    const W = 300, X = VW / 2 - W / 2, Y = 14, H = 38, RANGE = 1400;
    g.save();
    this.card(g, X, Y, W, H, null);
    g.save(); this.cutPath(g, X, Y, W, H, 9); g.clip();
    // ticks scroll with you
    g.strokeStyle = 'rgba(244,234,214,0.3)'; g.lineWidth = 1.2;
    const step = 160, off = ((px % step) + step) % step;
    for (let wx = -RANGE - off; wx <= RANGE; wx += step) {
      const sx = X + W / 2 + (wx / RANGE) * (W / 2 - 10);
      if (sx < X + 6 || sx > X + W - 6) continue;
      const big = Math.round((px + wx) / step) % 4 === 0;
      g.beginPath(); g.moveTo(sx, Y + H - 5); g.lineTo(sx, Y + H - (big ? 13 : 9)); g.stroke();
    }
    g.restore();
    const marks = [];
    const w0 = game.world, seen = (gx, gy) => this.sv.rooms.includes((w0.roomAt((gx + 0.5) * TILE, (gy + 0.5) * TILE) || {}).id);
    if (R.exit && seen(R.exit.gx, R.exit.gy)) marks.push({ x: (R.exit.gx + R.exit.w / 2) * TILE, label: 'EXTRACT', col: R.exitOpen ? '#5dff7a' : 'rgba(244,234,214,0.5)', pri: R.exitOpen ? 3 : 0, shape: 'tri' });
    if (!R.exitOpen && !m.isDiboy) for (const sl of Object.values(R.slots)) {
      if (sl.filled.length >= sl.needs.length || !seen(sl.gx, sl.gy)) continue;
      const want = m.carry && sl.needs.includes(m.carry) && !sl.filled.includes(m.carry);
      marks.push({ x: (sl.gx + 0.5) * TILE, label: want ? 'DROP' : '', col: want ? '#ffc83d' : 'rgba(255,200,61,0.45)', pri: want ? 2 : 1, shape: 'sq' });
    }
    // v2.15: parts you have spotted but not picked up yet
    if (!R.exitOpen && !m.isDiboy && !m.carry && R.seenIt) for (const it of R.items) if (!it.carrier && R.seenIt[it.id] && !Object.values(R.slots).some((sl) => sl.filled.includes(it.kind))) marks.push({ x: it.x, label: ITEMS[it.kind] ? ITEMS[it.kind].name : '', col: '#ffe08a', pri: 2, shape: 'dot', part: 1 });
    for (const p of game.players.values()) if (p.seen && p.rm === game.scene && !p.out && !p.es && !p.dib) marks.push({ x: p.rx + p.w / 2, label: '', col: '#7fe3ff', pri: 1, shape: 'dia' });
    const en = game.enemies && game.enemies.enf;
    if (en && R.released && !m.isDiboy) { const ex = en.rx + en.w / 2; if (Math.abs(ex - px) < 900) marks.push({ x: ex, label: '!', col: '#ff6a5e', pri: 4, shape: 'dot' }); }
    marks.sort((a, c) => a.pri - c.pri);
    g.font = '700 10.5px PopT'; g.textAlign = 'center';
    for (const mk of marks) {
      const d = mk.x - px; const k = Math.max(-1, Math.min(1, d / RANGE));
      const sx = X + W / 2 + k * (W / 2 - 12), sy = Y + 15;
      const edge = Math.abs(d) > RANGE;
        g.save(); g.fillStyle = mk.col; g.beginPath();
      if (edge) { const dir = Math.sign(d); g.moveTo(sx + dir * 6, sy); g.lineTo(sx - dir * 2, sy - 6); g.lineTo(sx - dir * 2, sy + 6); }
      else if (mk.shape === 'tri') { g.moveTo(sx, sy + 6); g.lineTo(sx - 6, sy - 5); g.lineTo(sx + 6, sy - 5); }
      else if (mk.shape === 'sq') this.rr(g, sx - 4, sy - 4, 8, 8, 2);
      else if (mk.shape === 'dia') { g.moveTo(sx, sy - 5); g.lineTo(sx + 5, sy); g.lineTo(sx, sy + 5); g.lineTo(sx - 5, sy); }
      else { g.arc(sx, sy, 4 + Math.sin(t * 10) * 1, 0, 7); }
      g.fill(); g.restore();
      const nmL = mk.label === 'EXTRACT' ? 'Extract' : mk.label === 'DROP' ? 'Drop here' : mk.label;
      if (mk.label && (mk.pri >= 2 || (mk.label === 'EXTRACT' && R.exitOpen))) mk.lab = { text: nmL + (mk.label === '!' ? '' : ' ' + Math.round(Math.abs(d) / TILE) + ' m'), x: Math.max(X + 40, Math.min(X + W - 40, sx)) };
    }
    // labels: most important first, and never on top of each other
    const placed = [];
    for (const mk of marks.slice().reverse()) {
      if (!mk.lab) continue;
      const w = g.measureText(mk.lab.text).width;
      if (placed.some((p) => Math.abs(p.x - mk.lab.x) < (p.w + w) / 2 + 6)) continue;
      placed.push({ x: mk.lab.x, w }); g.fillStyle = mk.col; g.fillText(mk.lab.text, mk.lab.x, Y + 32);
    }
    // centre notch: you
    g.fillStyle = '#ff9d3d'; g.beginPath(); g.moveTo(X + W / 2 - 5, Y + 1); g.lineTo(X + W / 2 + 5, Y + 1); g.lineTo(X + W / 2, Y + 7); g.fill();
    g.restore();
  }

  // v2.9: the money plate: gold, flat, with the scrap you hold and a +N that rises off it
  cashPill(g, x, y, free) {
    const H = this.hud || {}, pu = H.scrPulse > 0 ? H.scrPulse / 0.3 : 0;
    const n = Math.round(H.scr ?? this.sv.scraps), txt = n.toLocaleString('en-US');
    g.save(); g.font = '800 21px Pop';
    const w = Math.max(96, g.measureText(txt).width + 58), h = 32;
    if (pu > 0) { g.translate(x + w / 2, y + h / 2); g.scale(1 + pu * 0.08, 1 + pu * 0.08); g.translate(-x - w / 2, -y - h / 2); }
    g.fillStyle = 'rgba(0,0,0,0.35)'; this.cutPath(g, x, y + 3, w, h, 9); g.fill();
    const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, pu > 0 ? '#ffe58a' : '#ffd25a'); gr.addColorStop(1, '#e8a21c');
    g.fillStyle = gr; this.cutPath(g, x, y, w, h, 9); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(x, y, w - 9, 2);
    g.fillStyle = '#1a1004'; g.beginPath(); g.arc(x + 17, y + h / 2, 10, 0, 7); g.fill();
    this.scrap(g, x + 17, y + h / 2, this.t * (1 + pu * 6));
    g.fillStyle = '#1a1004'; g.textBaseline = 'middle'; g.fillText(txt, x + 34, y + h / 2 + 1);
    g.restore();
    if (free) { g.save(); g.font = '800 15px Pop'; const lv = 'LV ' + (this.sv.level || 1), lw = g.measureText(lv).width + 18; this.card(g, x + w + 6, y, lw, 32, '#c79bff'); g.fillStyle = '#c79bff'; g.textBaseline = 'middle'; g.fillText(lv, x + w + 15, y + 17); g.restore(); }
    for (const p of H.plus || []) {
      const u = p.t / 1.1; if (u >= 1) continue;
      g.save(); g.globalAlpha = u < 0.1 ? u / 0.1 : 1 - Math.max(0, u - 0.6) / 0.4;
      g.font = '800 17px Pop'; g.fillStyle = '#ffd25a'; g.shadowColor = 'rgba(0,0,0,.8)'; g.shadowBlur = 6;
      g.fillText('+' + p.n, x + w + (free ? 70 : 8), y + 24 - u * 20); g.restore();
    }
  }

  // v2.11: chest search panel. Each slot searches for a moment, then shows what was in it with a rarity stripe
  keyIcon(g, x, y, k = 1) {
    g.save(); g.translate(x, y); g.scale(k, k); g.rotate(-0.5);
    g.strokeStyle = '#0e0916'; g.lineWidth = 2; g.fillStyle = '#ffc83d';
    g.beginPath(); g.arc(-6, 0, 5, 0, 7); g.fill(); g.stroke();
    g.fillRect(-1.5, -1.6, 12, 3.2); g.strokeRect(-1.5, -1.6, 12, 3.2);
    g.fillRect(6, 1.4, 2.4, 3.4); g.fillRect(9.4, 1.4, 2, 2.6);
    g.fillStyle = '#0e0916'; g.beginPath(); g.arc(-6, 0, 1.8, 0, 7); g.fill();
    g.restore();
  }
  // v2.34: what you found slides in from the right edge as a small pop-up and slides out again by itself. It picks a
  // height on the right where it covers nobody (you, Stan, Chloe, the people following you, other players) and no HUD.
  lootSpot(game, PW, PH) {
    const cam = game.cam, u = this.uiS ? this.uiS() : 1, R = game.R, m = game.me, keep = [];
    const add = (x, y, w, h) => keep.push({ x, y, w, h });
    const ent = (b) => { if (!b || !cam) return; add((b.x - cam.x) * Z - 14, (b.y - cam.y) * Z - 40, b.w * Z + 28, b.h * Z + 50); };
    if (m && m.body && !m.out && !m.escaped) ent(m.body);
    if (R) { for (const S of [R.stan, R.chloe]) if (S && !S.gone && S.body) ent(S.body); for (const c of R.camps || []) for (const q of c.pris) if (q.freed && !q.dead && !q.hid && !(q.safe >= 1)) ent({ x: q.x - 11, y: q.y - 44, w: 22, h: 44 }); }
    for (const p of game.players.values()) if (p.seen && !p.es && !p.out) ent({ x: p.x, y: p.y, w: p.w || 22, h: p.h || 44 });
    // the E prompt over you
    { const hb = this._hintBox; if (hb && cam) add((hb.x - hb.w / 2 - cam.x) * Z - 6, (hb.y - hb.h / 2 - 2 - cam.y) * Z - 6, hb.w * Z + 12, hb.h * Z + 12); }
    // HUD on the right: the goals panel, the hotbar (or, on touch, the buttons)
    const ob = this._objBox; if (ob) { const ax = ob.ax || 0; add(ax + (ob.x - ax) * u - 6, ob.y * u - 6, ob.w * u + 12, ob.h * u + 12); } else add(VW - 300, 0, 300, 140);
    if (!this.touch) add(VW - 230, VH - 110, 230, 110);
    else for (const r of this.touchRects()) add(r.x - 8, r.y - 8, r.w + 16, r.h + 16);
    // v2.39: the pop-up sits on the left, just above your health bar (on touch, just under it), and moves up or down
    // only as far as it must to stay off you, your followers and the panels
    const hp = this._hpRect; if (hp) add(hp.x - 4, hp.y - 26 * u, hp.w + 8, hp.h + 30 * u);
    if (this.touch) add(0, VH - 230, 250, 230); // the move stick
    const x = 14, top = this.touch ? 60 : 70, bot = VH - 12 - PH;
    const pref = this.touch ? (hp ? hp.y + hp.h + 54 * u : 110) : (hp ? hp.y - 26 * u - 6 - PH : VH - 90 - PH);
    const over = (y) => keep.reduce((a, r) => a + Math.max(0, Math.min(x + PW, r.x + r.w) - Math.max(x, r.x)) * Math.max(0, Math.min(y + PH, r.y + r.h) - Math.max(y, r.y)), 0);
    let best = null;
    for (let y = top; y <= bot; y += 6) { const o = over(y), sc = o * 10 + Math.abs(y - pref); if (!best || sc < best.sc) best = { y, sc, o }; }
    return best || { y: Math.max(top, Math.min(bot, pref)), o: 0 };
  }
  touchRects() {
    const now = this.t; if (this._tr && now - this._trT < 0.5) return this._tr;
    this._trT = now; this._tr = [];
    try {
      const cr = this.c.getBoundingClientRect(); if (!cr.width) return this._tr;
      const sx = VW / cr.width, sy = VH / cr.height;
      for (const el of document.querySelectorAll('#touch .tbtns, #touch .ttop')) { const r = el.getBoundingClientRect(); if (r.width) this._tr.push({ x: (r.left - cr.left) * sx, y: (r.top - cr.top) * sy, w: r.width * sx, h: r.height * sy }); }
    } catch (e) { /* no DOM */ }
    return this._tr;
  }
  drawLootPanel(g, game, L) {
    const t = L.t, n = L.rows.length, life = lootLife(L);
    if (t > life) return;
    const RCOL = ['#b9bfcc', '#5dd67a', '#4fa3ff', '#b26bff', '#ffb020', '#ff4d6d'], RNAME = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Mythic'];
    const PW = this.touch ? 170 : 178, RH = this.touch ? 27 : 26, HH = 18, PH = HH + n * (RH + 2) + 3; // v2.39: smaller (was 224 wide, 34 a row)
    if (L._y == null || t - (L._yT || 0) > 0.25) { const sp = this.lootSpot(game, PW, PH); L._yT = t; L._y = L._y == null ? sp.y : L._y + (sp.y - L._y) * (sp.o > 0 || Math.abs(sp.y - L._y) > 60 ? 1 : 0); L._o = sp.o; }
    const T0 = L.instant ? 0.85 : 0, tin = Math.max(0, t - T0), ein = Math.min(1, tin / 0.28), eout = t > life - 0.3 ? Math.min(1, (t - (life - 0.3)) / 0.3) : 0;
    const ease = (k) => 1 - Math.pow(1 - k, 3), slide = (1 - ease(ein)) + ease(eout);
    if (t < T0) return;
    const x0 = 14 - slide * (PW + 24), y0 = L._y; L._rect = { x: 14, y: y0, w: PW, h: PH };
    g.save(); g.globalAlpha = (L._o > 0 ? 0.82 : 1) * (1 - eout * 0.4);
    // header: what you searched, and how full your bag is
    g.fillStyle = 'rgba(10,12,16,0.9)'; g.fillRect(x0, y0, PW, HH); g.fillStyle = '#ffc83d'; g.fillRect(x0, y0, 3, HH);
    g.font = '700 11px Cond'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = '#f4ead6';
    { const tt = String(L.title || ''); g.fillText(tt.charAt(0).toUpperCase() + tt.slice(1).toLowerCase(), x0 + 10, y0 + HH / 2 + 1); }
    if (L.bag) { g.textAlign = 'right'; g.font = '600 9px PopT'; g.fillStyle = 'rgba(244,234,214,0.78)'; g.fillText(L.bag, x0 + PW - 8, y0 + HH / 2 + 1); }
    for (let i = 0; i < n; i++) {
      const r0 = L.rows[i], y = y0 + HH + 2 + i * (RH + 2), ts = tin - 0.12 - i * 0.12;
      const pop = Math.max(0, Math.min(1, ts / 0.16)); if (pop <= 0) continue;
      const col = r0.kind === 'kit' ? RCOL[r0.r] || RCOL[0] : r0.kind === 'note' ? '#9aa0b8' : r0.kind === 'pick' ? '#ffc83d' : '#8d939c';
      const dx = (1 - ease(pop)) * 30;
      g.save(); g.translate(dx, 0); g.globalAlpha *= pop;
      g.fillStyle = 'rgba(14,17,22,0.9)'; g.fillRect(x0, y, PW, RH);
      if (r0.kind === 'kit') { const gr = g.createLinearGradient(x0, 0, x0 + PW, 0); gr.addColorStop(0, `rgba(${hexRGB(col)},0.5)`); gr.addColorStop(1, `rgba(${hexRGB(col)},0.08)`); g.fillStyle = gr; g.fillRect(x0, y, PW, RH); }
      g.fillStyle = col; g.fillRect(x0, y, 3, RH);
      const box = RH - 6, bx = x0 + 6, by = y + 3;
      g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(bx, by, box, box);
      if (r0.kind === 'kit' || (r0.kind === 'pick' && r0.slot)) { const ic = this.kitIcon(r0.slot, r0.id); g.drawImage(ic, bx, by, box, box); if (r0.kind === 'kit') { g.fillStyle = col; g.fillRect(bx, by + box - 2, box, 2); } }
      else if (r0.key) this.keyIcon(g, bx + box / 2, by + box / 2, 1.05);
      else if (r0.kind === 'note') { g.strokeStyle = '#9aa0b8'; g.lineWidth = 2.2; g.beginPath(); g.arc(bx + box / 2, by + box / 2, box * 0.3, 0, 7); g.moveTo(bx + box * 0.3, by + box * 0.7); g.lineTo(bx + box * 0.7, by + box * 0.3); g.stroke(); }
      else if (r0.kind === 'pick') { g.fillStyle = '#e2453c'; g.fillRect(bx + box / 2 - 6, by + box / 2 - 7, 12, 14); g.fillStyle = '#fff'; g.fillRect(bx + box / 2 - 1.5, by + box / 2 - 4, 3, 8); g.fillRect(bx + box / 2 - 4, by + box / 2 - 1.5, 8, 3); }
      else { g.save(); g.translate(bx + box / 2, by + box / 2); for (let k = 0; k < 3; k++) { g.save(); g.rotate(-0.5 + k * 0.45); g.fillStyle = ['#7d848c', '#a7794f', '#5f6870'][k]; g.fillRect(-7 + k * 2, -4 + k * 1.5, 11, 6); g.restore(); } g.restore(); }
      const tx = bx + box + 8;
      g.textAlign = 'left';
      const sub = r0.kind === 'kit' ? RNAME[r0.r] || 'Common' : r0.kind === 'note' ? (r0.sub || '') : r0.kind === 'pick' ? (r0.sub || 'Pickup') : 'Material';
      g.font = '700 7.5px PopT'; g.fillStyle = r0.kind === 'kit' ? col : 'rgba(244,234,214,0.78)'; g.fillText(String(sub).charAt(0).toUpperCase() + String(sub).slice(1).toLowerCase(), tx, y + RH / 2 - 6);
      g.font = '700 11px Cond'; g.fillStyle = '#f4ead6';
      const nm = r0.kind === 'mat' ? `${r0.name} ×${r0.qty}` : r0.name; let nmx = nm; while (g.measureText(nmx).width > PW - (tx - x0) - 52 && nmx.length > 4) nmx = nmx.slice(0, -2); if (nmx !== nm) nmx += '…';
      g.fillText(nmx, tx, y + RH / 2 + 5);
      g.textAlign = 'right';
      if (r0.kind === 'kit') { const tag = r0.tag || 'FOUND'; g.font = '800 7.5px PopT'; const tw = g.measureText(tag).width + 8; g.fillStyle = tag === 'NEW' ? '#ffc83d' : 'rgba(244,234,214,0.14)'; g.fillRect(x0 + PW - 6 - tw, y + 7, tw, 11); g.fillStyle = tag === 'NEW' ? '#11141a' : 'rgba(244,234,214,0.8)'; g.textAlign = 'center'; g.fillText(tag, x0 + PW - 6 - tw / 2, y + 12.8); }
      else if (r0.val) { g.font = '700 10.5px Cond'; g.fillStyle = '#ffc83d'; g.fillText(r0.kind === 'mat' ? `+${r0.val}` : r0.val, x0 + PW - 7, y + RH / 2 + 1); }
      g.restore();
    }
    g.restore();
  }

  // v2.9: hotbar of square slots, bottom right: carried part, weapon, sidearm, gadget, scrap
  kitIcon(slot, id) {
    const C = (this._kitIcons = this._kitIcons || {}), k = slot + ':' + id;
    if (!C[k]) { const cv = A.makeCanvas(96, 96); try { paintKit(cv, slot, id, {}); } catch (e) { /* icon optional */ } C[k] = cv; }
    return C[k];
  }
  drawHotbar(g, game) {
    const m = game.me, kit = kitOf(m.look || {}), H = this.hud || (this.hud = {});
    const S = this.touch ? 46 : 58, GAP = 6;
    const slots = [
      { key: '1', label: 'CARRY', item: m.carry, col: '#ffc83d' },
      { key: '2', label: 'WEAPON', kit: ['tool', kit.tool], cd: (m.swingCd || 0) / Math.max(0.1, m.swingCdMax || 0.5) },
      { key: '3', label: 'SIDEARM', kit: ['gun', kit.gun], n: kit.gun.id === 'none' ? null : m.corks, cd: kit.gun.id === 'none' ? 0 : (m.shootCd || 0) / Math.max(0.1, m.shootCdMax || kit.gun.cd), off: kit.gun.id === 'none' },
      { key: '4', label: 'GADGET', kit: ['gadget', kit.gadget], n: m.grenades, cd: (m.throwCd || 0) / Math.max(0.1, m.throwCdMax || 0.8), off: !(m.grenades > 0) },
      { key: '5', label: 'SCRAP', scrap: true, n: this.sv.scraps, cd: (m.tossCd || 0) / (0.5 * COOL), off: !(this.sv.scraps > 0) },
    ];
    H.hotUse = H.hotUse || {};
    // v2.36 Signal: the weapon you swing is a big card, the other slots sit small above it.
    // On touch screens they stay one row at the top left, clear of the buttons.
    const flash = (i, sl) => { const prev = H.hotUse['c' + i] || 0; if (sl.cd > prev + 0.3) H.hotUse['f' + i] = 0.25; H.hotUse['c' + i] = sl.cd || 0; const fl = H.hotUse['f' + i] || 0; if (fl > 0) H.hotUse['f' + i] = Math.max(0, fl - 1 / 60); return fl; };
    const drawIcon = (sl, cx, cy, sz) => {
      if (sl.kit) g.drawImage(this.kitIcon(sl.kit[0], sl.kit[1].id), cx - sz / 2, cy - sz / 2, sz, sz);
      else if (sl.scrap) this.scrap(g, cx, cy, this.t);
      else if (sl.item) A.drawItemIcon(g, sl.item, cx, cy, sz / 50, ITEMS[sl.item].color);
    };
    const INKP = 'rgba(17,16,22,0.93)';
    const small = (sl, i, x, y, w, h) => {
      const fl = flash(i, sl), carry = sl.item && sl.key === '1', rc = sl.kit ? rarityOf(sl.kit[1]).col : null;
      g.save();
      this.cutPath(g, x, y, w, h, 7); g.fillStyle = INKP; g.fill();
      g.strokeStyle = fl > 0 ? '#fff' : carry ? '#ffc83d' : 'rgba(241,236,224,0.3)'; g.lineWidth = fl > 0 || carry ? 2 : 1.5; g.stroke();
      if (rc) { g.fillStyle = rc; g.fillRect(x + 8, y + h - 3, w - 9, 2.5); }
      if (sl.off) g.globalAlpha = 0.56;
      if (sl.item || sl.kit || sl.scrap) drawIcon(sl, x + w / 2 + 3, y + h / 2, Math.min(w, h) * 0.78);
      else { g.font = '600 11px PopT'; g.fillStyle = 'rgba(241,236,224,0.82)'; g.textAlign = 'center'; g.fillText('Empty', x + w / 2 + 3, y + h / 2 + 3); }
      g.globalAlpha = 1;
      if (sl.cd > 0.02) { g.save(); this.cutPath(g, x + 1, y + 1, w - 2, h - 2, 6); g.clip(); g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(x + 1, y + 1, (w - 2) * Math.min(1, sl.cd), h - 2); g.restore(); }
      if (!this.touch) { g.font = '700 11px PopT'; g.fillStyle = 'rgba(241,236,224,0.74)'; g.textAlign = 'left'; g.fillText(sl.key, x + 5, y + 13); }
      if (sl.n != null) { g.font = '700 12px PopT'; g.textAlign = 'right'; g.fillStyle = sl.n > 0 ? '#f1ece0' : '#ff6a5e'; g.shadowColor = '#000'; g.shadowBlur = 3; g.fillText(sl.n > 9999 ? Math.floor(sl.n / 1000) + 'k' : String(sl.n), x + w - 5, y + h - 6); }
      g.restore();
    };
    if (this.touch) {
      const S2 = 40, x0 = 14, y0 = 60;
      slots.forEach((sl, i) => small(sl, i, x0 + i * (S2 + 4), y0, S2, S2));
      return;
    }
    const BW = 236, BH = 62, x0 = VW - 14 - BW, y0 = VH - 14 - BH;
    // the weapon card
    { const sl = slots[1], fl = flash(1, sl), it = sl.kit[1], rc = rarityOf(it).col;
      g.save();
      this.card(g, x0, y0, BW, BH, fl > 0 ? '#ffffff' : rc);
      drawIcon(sl, x0 + 34, y0 + 31, 50);
      g.font = '700 16px Cond'; g.fillStyle = '#f1ece0'; g.textAlign = 'left'; g.fillText(it.name, x0 + 68, y0 + 25);
      g.font = '600 12px PopT'; g.fillStyle = 'rgba(241,236,224,0.82)'; g.fillText('2  ' + (sl.cd > 0.02 ? 'Swinging' : (CHARGE_BASES.has(it.base) ? 'Hold to charge' : 'Tap to swing')), x0 + 68, y0 + 42);
      g.fillStyle = 'rgba(255,255,255,0.13)'; this.slash(g, x0 + 68, y0 + 49, BW - 80, 5, 3); g.fill();
      g.fillStyle = rc; this.slash(g, x0 + 68, y0 + 49, Math.max(6, (BW - 80) * (sl.cd > 0.02 ? 1 - Math.min(1, sl.cd) : 1)), 5, 3); g.fill();
      g.restore(); }
    // the small slots above it: carried part, sidearm, gadget, scrap
    const sw = 54, sh = 36, sy = y0 - 9 - sh;
    [0, 2, 3, 4].forEach((k, j) => small(slots[k], k, x0 + j * (sw + 6.66), sy, sw, sh));
    g.save(); g.font = '600 11px PopT'; g.fillStyle = 'rgba(241,236,224,0.6)'; g.textAlign = 'right'; g.fillText(VERSION_LABEL, VW - 14, 16); g.restore();
  }

  scrapCount(g, x, y) {
    const H = this.hud || {};
    const pu = H.scrPulse > 0 ? H.scrPulse / 0.3 : 0;
    g.save();
    if (pu > 0) { g.translate(x + 68, y + 20); g.scale(1 + pu * 0.12, 1 + pu * 0.12); g.translate(-x - 68, -y - 20); }
    this.card(g, x, y, 136, 40, '#ffc83d', pu > 0 ? { bg0: `rgba(${60 + pu * 40},${44 + pu * 30},12,0.9)` } : {});
    this.scrap(g, x + 28, y + 20, this.t * (1 + pu * 6));
    g.font = '700 16px Cond'; g.fillStyle = pu > 0 ? '#fff1b8' : '#ffd257';
    g.fillText(String(Math.round(H.scr ?? this.sv.scraps)), x + 46, y + 27); g.shadowBlur = 0;
    g.restore();
    for (const p of H.plus || []) {
      const u = p.t / 1.1; if (u >= 1) continue;
      g.save(); g.globalAlpha = u < 0.1 ? u / 0.1 : 1 - Math.max(0, u - 0.6) / 0.4;
      g.font = '700 14px Cond'; g.textAlign = 'right'; g.fillStyle = '#ffc83d'; g.shadowColor = 'rgba(0,0,0,.8)'; g.shadowBlur = 6;
      g.fillText('+' + p.n, x - 8, y + 26 - u * 22); g.restore();
    }
  }

  // animation state for the HUD: hearts breaking, scrap counting up, objectives ticking off
  hudTick(game) {
    const H = this.hud || (this.hud = { hp: null, shards: [], gain: [], shake: 0, scr: null, scrT: null, scrPulse: 0, plus: [], obj: {}, objT: {}, R: null, carry: undefined, carryT: 9, alerts: {}, lt: this.t });
    const dt = Math.min(0.05, Math.max(0, this.t - H.lt)); H.lt = this.t;
    const m = game.me, R = game.R;
    if (H.R !== R) { H.R = R; H.obj = {}; H.objT = {}; H.hp = null; H.alerts = {}; H.shards = []; }
    if (game.scene === 'round' && R && !m.isDiboy) {
      if (H.hp != null && m.hp < H.hp) {
        for (let i = Math.max(0, m.hp); i < H.hp; i++) for (let k = 0; k < 7; k++) {
          const a = (k / 7) * Math.PI * 2 + Math.random() * 0.5;
          H.shards.push({ ...(this._segAt ? this._segAt(i) : { x: 36 + i * 26, y: 41 }), vx: Math.cos(a) * (90 + Math.random() * 90), vy: Math.sin(a) * (90 + Math.random() * 60) - 80, r: Math.random() * 6, t: 0 });
        }
        H.shake = 0.38;
      }
      if (H.hp != null && m.hp > H.hp) for (let i = Math.max(0, H.hp); i < m.hp; i++) H.gain[i] = 0;
      H.hp = m.hp;
    } else H.hp = null;
    H.shake = Math.max(0, H.shake - dt);
    for (let i = 0; i < H.gain.length; i++) if (H.gain[i] != null) H.gain[i] += dt;
    for (const sd of H.shards) { sd.t += dt; sd.x += sd.vx * dt; sd.y += sd.vy * dt; sd.vy += 520 * dt; sd.r += dt * 9; }
    H.shards = H.shards.filter((sd) => sd.t < 0.8);
    const sc = this.sv.scraps;
    if (H.scr == null) { H.scr = sc; H.scrT = sc; }
    if (sc !== H.scrT) { if (sc > H.scrT) { H.plus.push({ n: sc - H.scrT, t: 0 }); H.scrPulse = 0.3; } H.scrT = sc; }
    if (sc < H.scr) H.scr = sc;
    else if (H.scr < sc) { H.scr = Math.min(sc, H.scr + Math.max(12 * dt, (sc - H.scr) * dt * 7)); if (H.scr < sc) H.scrPulse = Math.max(H.scrPulse, 0.12); }
    H.scrPulse = Math.max(0, H.scrPulse - dt);
    for (const p of H.plus) p.t += dt;
    H.plus = H.plus.filter((p) => p.t < 1.1).slice(-3);
    if (m.carry !== H.carry) { if (H.carry !== undefined && m.carry) H.carryT = 0; H.carry = m.carry; }
    H.carryT += dt;
    for (const k in H.objT) H.objT[k] += dt;
    return H;
  }

  drawShards(g, H) {
    for (const sd of H.shards) {
      const a = 1 - sd.t / 0.8;
      g.save(); g.globalAlpha = a; g.translate(sd.x, sd.y); g.rotate(sd.r);
      g.fillStyle = sd.t < 0.08 ? '#fff' : '#ff6a5e';
      g.beginPath(); g.moveTo(0, -4); g.lineTo(3.5, 2); g.lineTo(-3, 2.5); g.closePath(); g.fill();
      g.restore();
    }
  }

  // a hit counter that builds while you keep landing swings
  drawChain(g, game) {
    const m = game.me;
    return; // v2.16: no hit combo card, the fight screen was too busy
    // eslint-disable-next-line no-unreachable
    if (!(m.chain >= 2) || game.time - (m.chainAt ?? -9) > 2.2) return;
    const age = game.time - m.chainAt, left = 1 - age / 2.2;
    const col = m.chain >= 8 ? '#ff6a5e' : m.chain >= 5 ? '#ff9d3d' : '#ffc83d';
    const sc = age < 0.12 ? 1.35 - age * 2.9 : 1;
    g.save(); g.translate(14 + 70, 134 + 24); g.scale(sc, sc); g.translate(-70, -24);
    g.globalAlpha = Math.min(1, left * 4);
    this.card(g, 0, 0, 140, 48, col);
    g.font = '700 25px Cond'; g.fillStyle = col; g.fillText(String(m.chain), 18, 36);
    const nw = g.measureText(String(m.chain)).width;
    g.font = '700 12px Cond'; g.fillStyle = '#f4ead6'; g.fillText('HIT COMBO', 24 + nw, 26);
    g.fillStyle = 'rgba(255,240,207,0.12)'; this.rr(g, 24 + nw, 32, 104 - nw, 5, 2.5); g.fill();
    g.fillStyle = col; this.rr(g, 24 + nw, 32, (104 - nw) * left, 5, 2.5); g.fill();
    g.restore();
  }

  // a "!" pops over a soldier, drone or the Enforcer the moment it spots someone
  // v2.15: back to the radio ring over a calling drone: it fills up as the call goes through, with the seconds left.
  // When you break its line of sight the ring empties with a slash through it and fades.
  callTag(g, d) {
    const cut = !(d.call > 0), k = cut ? 1 : Math.min(1, d.call / 3), x = d.rx, y = d.ry - 36;
    this.ring(g, x, y, k, cut ? '#8fe3a0' : `rgb(255,${Math.round(110 - k * 80)},60)`, cut ? '' : String(Math.max(1, Math.ceil(3 - d.call))), cut ? Math.min(1, d.cutT / 0.6) : 1, !cut, cut);
  }
  // a timer ring: a dark disc, a track, the filled arc, a number in the middle and optional radio waves
  ring(g, x, y, k, col, label, a = 1, waves = false, slash = false) {
    const pulse = 0.5 + 0.5 * Math.sin(this.t * 14);
    g.save(); g.globalAlpha = a;
    g.fillStyle = 'rgba(14,9,22,0.85)'; g.beginPath(); g.arc(x, y, 14, 0, 7); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.15)'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 11, 0, 7); g.stroke();
    g.strokeStyle = col; g.lineWidth = 3.5; g.lineCap = 'round';
    if (!slash) { g.beginPath(); g.arc(x, y, 11, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); g.stroke(); }
    else { g.lineWidth = 2.4; g.beginPath(); g.moveTo(x - 6, y + 6); g.lineTo(x + 6, y - 6); g.stroke(); }
    if (waves) { g.strokeStyle = `rgba(255,120,80,${0.35 + pulse * 0.5})`; g.lineWidth = 1.6; for (const r of [18, 24]) { g.beginPath(); g.arc(x, y, r, -2.4, -0.74); g.stroke(); } }
    if (label) { g.fillStyle = '#ffe6d8'; g.font = '800 11px PopT'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(label, x, y + 0.5); }
    g.restore();
  }

  drawAlerts(g, game) {
    const E = game.enemies, H = this.hud; if (!E || !H || game.scene !== 'round') return;
    const now = this.t, A2 = H.alerts;
    const one = (key, on, x, y) => {
      const st = A2[key] || (A2[key] = { on: false, t: -9 });
      if (on && !st.on) st.t = now;
      st.on = !!on;
      const age = now - st.t; if (age > 1.1) return;
      const a = age > 0.8 ? 1 - (age - 0.8) / 0.3 : 1, s = age < 0.14 ? 0.4 + (age / 0.14) * 0.9 : age < 0.24 ? 1.3 - (age - 0.14) * 3 : 1;
      g.save(); g.globalAlpha = a; g.translate(x, y - Math.min(age, 0.2) * 20); g.scale(s, s);
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.arc(0, 2, 10, 0, 7); g.fill();
      g.fillStyle = '#ff6a5e'; g.beginPath(); g.arc(0, 0, 10, 0, 7); g.fill();
      g.beginPath(); g.moveTo(-4, 8); g.lineTo(0, 15); g.lineTo(4, 8); g.fill();
      g.strokeStyle = '#0e0916'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 10, 0, 7); g.stroke();
      g.fillStyle = '#fff'; g.font = '700 12px Cond'; g.textAlign = 'center'; g.fillText('!', 0.5, 5.5);
      g.restore();
    };
    for (const d of E.drones) if (!d.dead) one('d' + d.id, d.alert, d.rx, d.ry - 30);
    E.grunts.forEach((gr, i) => { if (!(gr.ko > 0)) one('g' + i, gr.aim && !(gr.lostT > 0), gr.rx + 11, gr.ry - 22); });
    // v2.23: a soldier who lost you shows a ? instead of saying so
    for (const gr of E.grunts) if (!(gr.ko > 0) && gr.lostT > 0) {
      const a = Math.min(1, gr.lostT / 0.4, (2.2 - gr.lostT) / 0.15), x = gr.rx + 11, y = gr.ry - 24 + Math.sin(now * 5) * 1.5;
      g.save(); g.globalAlpha = Math.max(0, a); g.translate(x, y);
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.arc(0, 2, 10, 0, 7); g.fill();
      g.fillStyle = '#ffc83d'; g.beginPath(); g.arc(0, 0, 10, 0, 7); g.fill();
      g.beginPath(); g.moveTo(-4, 8); g.lineTo(0, 15); g.lineTo(4, 8); g.fill();
      g.strokeStyle = '#0e0916'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 10, 0, 7); g.stroke();
      g.fillStyle = '#0e0916'; g.font = '700 12px Cond'; g.textAlign = 'center'; g.fillText('?', 0.5, 5.5);
      g.restore();
    }
    const en = E.enf;
    if (en && game.R && game.R.released) one('e', en.st === 'chase' || en.chase, en.rx + en.w / 2, en.ry - 24);
  }

  drawVault(g, V, game, t, inView) {
    const ok = (i) => V.on[i] != null && game.time - V.on[i] <= 3;
    if (inView(V.x, V.y)) {
      const up = V.open ? Math.min(1, (game.time - (V.openAt ?? game.time)) / 1.4) : 0;
      g.save(); g.translate(V.x, V.y);
      // frame set into the wall, with hazard stripes and a lamp
      g.fillStyle = '#16181d'; g.strokeStyle = INK; g.lineWidth = 3; g.fillRect(-58, -124, 116, 124); g.strokeRect(-58, -124, 116, 124);
      g.save(); g.beginPath(); g.rect(-58, -124, 116, 12); g.clip(); for (let k = -70; k < 70; k += 12) { g.fillStyle = '#d8a23a'; g.beginPath(); g.moveTo(k, -124); g.lineTo(k + 6, -124); g.lineTo(k + 18, -112); g.lineTo(k + 12, -112); g.fill(); } g.restore();
      if (V.open) { g.fillStyle = '#0b0c0f'; g.fillRect(-50, -110, 100, 110); g.save(); g.globalCompositeOperation = 'lighter'; this.glow(g, 0, -40, 70, 'rgba(255,200,90,', 0.35); g.restore(); }
      // the blast door, sliding up when it opens
      g.save(); g.beginPath(); g.rect(-50, -112, 100, 112); g.clip(); g.translate(0, -up * 112);
      g.fillStyle = '#3d434c'; g.fillRect(-50, -112, 100, 112); g.fillStyle = '#4a515b'; for (let k = 0; k < 4; k++) g.fillRect(-46, -106 + k * 27, 92, 22);
      g.fillStyle = '#2a2e34'; g.beginPath(); g.arc(0, -56, 18, 0, 7); g.fill(); g.strokeStyle = '#6b737e'; g.lineWidth = 3; g.beginPath(); for (let k = 0; k < 3; k++) { const a = k * 2.094 + (V.open ? up * 6 : 0); g.moveTo(0, -56); g.lineTo(Math.cos(a) * 16, -56 + Math.sin(a) * 16); } g.stroke();
      g.font = '700 9px PopT'; g.textAlign = 'center'; g.fillStyle = 'rgba(244,234,214,0.74)'; g.fillText('KORP VAULT', 0, -14);
      g.restore();
      const lamp = V.open ? '#5dff7a' : ok(0) || ok(1) ? (Math.sin(t * 14) > 0 ? '#ffc83d' : '#7a5a14') : '#e2453c';
      g.fillStyle = lamp; g.beginPath(); g.arc(0, -132, 5, 0, 7); g.fill(); g.save(); g.globalCompositeOperation = 'lighter'; this.glow(g, 0, -132, 22, lamp === '#5dff7a' ? 'rgba(90,255,120,' : lamp === '#e2453c' ? 'rgba(255,70,60,' : 'rgba(255,200,60,', 0.5); g.restore();
      g.textAlign = 'left'; g.restore();
    }
    // the two keys on posts, with a ring that runs down while one is turned
    V.sw.forEach((S, i) => {
      if (!inView(S.x, S.y)) return;
      const on = ok(i) || V.open, left = on && !V.open ? 1 - (game.time - V.on[i]) / 3 : 0;
      g.save(); g.translate(S.x, S.y);
      g.fillStyle = '#23262d'; g.strokeStyle = INK; g.lineWidth = 2.5; g.fillRect(-9, -54, 18, 54); g.strokeRect(-9, -54, 18, 54);
      g.fillStyle = '#3a3f47'; g.fillRect(-14, -66, 28, 14); g.strokeRect(-14, -66, 28, 14);
      g.save(); g.translate(0, -59); g.rotate(on ? Math.PI / 2 : 0); g.fillStyle = '#ffc83d'; g.fillRect(-2, -9, 4, 12); g.beginPath(); g.arc(0, -9, 4, 0, 7); g.fill(); g.restore();
      g.fillStyle = on ? '#5dff7a' : '#e2453c'; g.fillRect(-5, -40, 10, 4);
      if (left > 0) { g.strokeStyle = '#ffc83d'; g.lineWidth = 3; g.beginPath(); g.arc(0, -59, 15, -Math.PI / 2, -Math.PI / 2 + left * Math.PI * 2); g.stroke(); }
      // v2.30: the key still to turn counts down the seconds left, so you can see how long you have
      if (!V.open && !ok(i) && ok(1 - i)) { const rem = Math.max(0, 3 - (game.time - V.on[1 - i])); g.font = '800 20px Pop'; g.textAlign = 'center'; g.fillStyle = Math.sin(t * 16) > 0 ? '#ffc83d' : '#fff3c4'; g.strokeStyle = 'rgba(0,0,0,0.8)'; g.lineWidth = 4; const s = rem.toFixed(1) + ' s'; g.strokeText(s, 0, -78); g.fillText(s, 0, -78); g.font = '700 9px PopT'; g.strokeText('TURN NOW', 0, -94); g.fillText('TURN NOW', 0, -94); }
      g.restore();
    });
  }

  mapTag(g, x, y, done) {
    g.fillStyle = done ? '#5dff7a' : '#ff4a6a'; g.strokeStyle = '#07080b'; g.lineWidth = 1.5; g.fillRect(x - 4, y - 5, 8, 10); g.strokeRect(x - 4, y - 5, 8, 10);
    if (done) { g.strokeStyle = '#07080b'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x - 3, y - 4); g.lineTo(x + 3, y + 4); g.moveTo(x + 3, y - 4); g.lineTo(x - 3, y + 4); g.stroke(); }
  }
  // v2.27: a peeling Korp curfew poster, or once you tag it, your red spray over the top
  tagPoster(g, T, done, t) {
    // a Korp notice board on two posts, so it reads the same indoors and out and stands above low props
    g.save(); g.translate(T.x, T.y - 42);
    g.fillStyle = '#1c1f25'; g.strokeStyle = INK; g.lineWidth = 2; g.fillRect(-16, 20, 4, 74); g.fillRect(12, 20, 4, 74); g.strokeRect(-16, 20, 4, 74); g.strokeRect(12, 20, 4, 74);
    g.fillStyle = '#2b2f37'; g.fillRect(-21, -27, 42, 52); g.strokeRect(-21, -27, 42, 52);
    g.rotate(((T.id * 37) % 9 - 4) * 0.012);
    g.fillStyle = '#c9c0a8'; g.fillRect(-17, -23, 34, 46); g.fillStyle = '#8a1e1e'; g.fillRect(-17, -23, 34, 11);
    g.fillStyle = 'rgba(244,234,214,0.92)'; g.font = '700 7px PopT'; g.textAlign = 'center'; g.fillText('CURFEW', 0, -15);
    g.fillStyle = '#2a2d33'; g.beginPath(); g.arc(0, 3, 8, 0, 7); g.fill(); g.fillStyle = '#e2453c'; g.fillRect(-6, 2, 12, 2.5);
    g.fillStyle = '#2a2d33'; g.fillRect(-12, 15, 24, 2); g.fillRect(-9, 19, 18, 2);
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.moveTo(17, 23); g.lineTo(9, 23); g.lineTo(17, 13); g.fill();
    if (done) {
      g.strokeStyle = 'rgba(255,74,106,0.92)'; g.lineWidth = 4; g.lineCap = 'round';
      g.beginPath(); g.moveTo(-19, -18); g.lineTo(19, 20); g.moveTo(19, -18); g.lineTo(-19, 20); g.stroke();
      g.fillStyle = '#ff4a6a'; g.font = '700 11px Cond'; g.fillText('STILL HERE', 0, 38); g.lineCap = 'butt';
      for (let k = 0; k < 5; k++) { g.fillRect(-14 + k * 7, 40, 1.5, 3 + ((k * 13) % 7)); }
    } else {
      g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.1 + Math.sin(t * 2.4 + T.id) * 0.05; g.fillStyle = '#ff4a6a'; g.fillRect(-20, -26, 40, 52); g.restore();
    }
    g.textAlign = 'left'; g.restore();
  }

  drawFreePanel(g, game) {
    const sv = this.sv, L = sv.level || 1, need = xpNeed(L), xp = sv.xp || 0, R = game.R;
    const jobs = R.jobs || [], w = 272, hFull = 112 + (jobs.length ? 22 + jobs.length * 17 : 0) + (R.tags ? 17 : 0) + (R.bountyId != null ? 17 : 0) + (R.vault ? 17 : 0) + (R.outposts && R.outposts.length ? 17 : 0), x0 = this.touch ? VW - w - 14 : 14; // v2.36: top left, like the chapter goals
    // v2.30: the full list shows for the first seconds of a raid and for a few seconds after anything on it changes,
    // then folds to one summary line so it covers less of the street (the Tab map always has the full list)
    const H = this.hud || (this.hud = {}), nTag = ((sv && sv.tags) || []).length;
    const sig = jobs.map((J) => (J.have | 0) + (J.done ? 'd' : '')).join(',') + '|' + (R.bountyDone ? 1 : 0) + (R.vault && R.vault.open ? 1 : 0) + '|' + nTag + '|' + (sv.found || []).length + '|' + L + '|' + (R.opTaken | 0);
    if (H.frRaid !== R) { H.frRaid = R; H.frSig = sig; H.frUntil = this.t + 14; H.frH = hFull; }
    if (sig !== H.frSig) { H.frSig = sig; H.frUntil = this.t + 7; }
    const full = this.t < H.frUntil, hSmall = 128;
    H.frH += ((full ? hFull : hSmall) - H.frH) * 0.18; if (Math.abs(H.frH - (full ? hFull : hSmall)) < 0.5) H.frH = full ? hFull : hSmall;
    const h = Math.round(H.frH);
    this.card(g, x0, 12, w, h, '#c79bff'); this._objBox = { x: x0, y: 12, w, h };
    g.font = '700 13px Cond'; g.fillStyle = '#c79bff'; g.fillText(R.cfg && R.cfg.city ? `Online city · ${game.roster.size} of 8` : 'Free Roam', x0 + 18, 33);
    g.font = '700 11px PopT'; g.fillStyle = 'rgba(244,234,214,0.6)'; g.textAlign = 'right'; g.fillText(`LEVEL ${L}`, x0 + w - 14, 34); g.textAlign = 'left';
    const bx = x0 + 18, by = 46, bw = w - 36;
    g.fillStyle = 'rgba(255,240,207,0.1)'; A.roundRect(g, bx, by, bw, 9, 4); g.fill();
    g.fillStyle = '#c79bff'; A.roundRect(g, bx, by, Math.max(9, bw * Math.min(1, xp / need)), 9, 4); g.fill();
    g.font = '600 11px PopT'; g.fillStyle = 'rgba(244,234,214,0.72)';
    g.fillText(`${xp} / ${need} XP`, bx, by + 24);
    const open = (R.caches || []).filter((c) => c.kind === 'cache' && !c.body && !c.open).length; // v2.29: Korp caches only, not lockers, bodies or crates
    const found = ['wrench', 'baton', 'golf', 'sledge'].filter((id) => (sv.found || []).includes(id) || (sv.found || []).includes('tool:' + id) || (sv.owned || []).includes('tool:' + id)).length;
    g.fillText(`Weapons found ${found}/4  ·  Caches left ${open}`, bx, by + 42);
    g.fillStyle = '#5dff7a'; g.fillText('Extract at any metro cart', bx, by + 60);
    if (h < hFull - 4) {
      if (h < hSmall + 6) {
        const done = jobs.filter((J) => J.done).length, bits = [];
        if (jobs.length) bits.push(`Jobs ${done}/${jobs.length}`);
        if (R.bountyId != null) bits.push(R.bountyDone ? '✓ Bounty' : '★ Bounty');
        if (R.vault) bits.push(R.vault.open ? '✓ Vault' : '◆ Vault');
        if (R.outposts && R.outposts.length) bits.push(`Outposts ${R.opTaken | 0}/${R.outposts.length}`);
        if (R.tags) bits.push(`Posters ${nTag}/${R.tags.length}`);
        g.font = '600 11px PopT'; g.fillStyle = '#ffd97a'; g.fillText(fitTxt(g, bits.join('  ·  '), bw), bx, by + 78);
      }
      return;
    }
    // v2.27: jobs everyone in the raid works on together, the bounty and the posters
    let yy = by + 80;
    if (jobs.length) {
      g.font = '700 10px PopT'; g.fillStyle = '#ffc83d'; g.fillText('JOBS (EVERYONE IN THE RAID GETS PAID)', bx, yy); yy += 17;
      g.font = '600 11px PopT';
      for (const J of jobs) { const d = JOBS_REF.find((q) => q.id === J.id); if (!d) continue; const ok = J.done; g.fillStyle = ok ? '#5dff7a' : 'rgba(244,234,214,0.8)'; g.fillText(`${ok ? "✓" : "•"} ${d.text}`, bx, yy); g.textAlign = 'right'; g.fillText(ok ? 'done' : `${J.have | 0}/${J.need}  ·  ${d.pay} scrap`, bx + bw, yy); g.textAlign = 'left'; yy += 17; }
    }
    g.font = '600 11px PopT';
    if (R.bountyId != null) { g.fillStyle = R.bountyDone ? '#5dff7a' : '#ffd97a'; g.fillText(R.bountyDone ? '✓ Korp Captain knocked out' : fitTxt(g, R.bountyRoom ? `★ Bounty: Korp Captain, near ${R.bountyRoom}` : '★ Bounty: knock out the Korp Captain', bw), bx, yy); yy += 17; }
    if (R.vault) { g.fillStyle = R.vault.open ? '#5dff7a' : '#ffd97a'; g.fillText(R.vault.open ? '✓ Korp vault opened' : fitTxt(g, `◆ Twin-lock vault in ${R.vault.name || 'the city'}`, bw), bx, yy); yy += 17; }
    if (R.outposts && R.outposts.length) { const n = R.opTaken | 0, all = n >= R.outposts.length; g.fillStyle = all ? '#5dff7a' : '#ffd97a'; g.fillText(fitTxt(g, all ? '✓ Every Korp outpost taken' : `▲ Outposts ${n}/${R.outposts.length}: knock out 5 guards at once`, bw), bx, yy); yy += 17; }
    if (R.tags) { const n = ((this.sv && this.sv.tags) || []).length; g.fillStyle = n >= R.tags.length ? '#5dff7a' : '#ff8aa0'; g.fillText(`Korp posters tagged ${n}/${R.tags.length}`, bx, yy); }
  }

  drawObjectives(g, game) {
    const R = game.R, m = game.me;
    if (R.free && !m.isDiboy) return this.drawFreePanel(g, game);
    const lines = [];
    if (m.isDiboy) {
      const left = [...game.players.values()].filter((p) => p.seen && !p.dib && !p.es && !p.out && !p.dn).length;
      lines.push({ t: `${left} survivor${left === 1 ? '' : 's'} still loose`, ok: false });
    } else if (R.exitOpen) {
      lines.push({ t: R.ch.exit.label, ok: false, hot: true });
    } else {
      for (const s of Object.values(R.slots)) for (const n of s.needs) lines.push({ t: ITEMS[n].name + ' → ' + s.label, ok: s.filled.includes(n), carry: m.carry === n });
      for (const d of Object.values(R.doors)) if (!d.open && d.needs) lines.push({ t: 'Open ' + (/'s /.test(d.label) ? '' : 'the ') + d.label, ok: false, small: true });
    }
    if (!m.isDiboy && R.camps && R.camps.length) { const open = R.camps.filter((c) => c.open).length, withMe = R.camps.reduce((n, c) => n + c.pris.filter((p) => p.freed && p.by === m.pid && !p.dead && p.tied == null && !(p.safe >= 1)).length, 0); lines.push({ t: withMe ? `Get out with ${withMe} freed prisoner${withMe === 1 ? '' : 's'}` : `Optional: free prisoners (${open}/${R.camps.length} camps)`, ok: false, small: true, hot: withMe > 0 }); }
    if (!m.isDiboy && R.dealer && !R.dealer.have) { const dd = dealerById(R.dealer.id); if (dd) lines.push({ t: R.dealer.freed ? `Get out with ${dd.name}` : `Optional: free ${dd.name} (${dd.short.toLowerCase()})`, ok: !!R.dealer.freed && !!R.dealer.safe, small: true, hot: !!R.dealer.freed && !R.dealer.safe }); }
    const acc = m.isDiboy ? '#ff6a5e' : R.exitOpen ? '#5dff7a' : '#ffc83d';
    // v2.12: a smaller panel. Finished goals drop off after their tick, the part you carry comes first, and at most
    // three goals show (the map has the rest). It also turns see-through when a drone or the Enforcer is behind it.
    const H0 = this.hud || { obj: {}, objT: {} };
    const allMain = lines.filter((l) => !l.small), doneN = allMain.filter((l) => l.ok).length;
    const recent = (l) => l.ok && H0.objT[l.t] != null && H0.objT[l.t] < 0.9;
    let show = lines.filter((l) => !l.ok || recent(l) || H0.obj[l.t] === false);
    show.sort((a, b) => (b.carry | 0) - (a.carry | 0) || (a.small | 0) - (b.small | 0));
    const cut = show.slice(3), extra = cut.length, extraMain = cut.filter((l) => !l.small).length; show = show.slice(0, 3);
    const totalN = allMain.length;
    lines.length = 0; lines.push(...show);
    if (extra) lines.push({ t: extraMain ? `+${extra} more goals (Tab for the map)` : `+${extra} optional goal${extra === 1 ? '' : 's'} (Tab for the map)`, ok: false, small: true, more: true });
    const w = 284, h = 36 + lines.length * 20;
    const x0 = this.touch ? VW - w - 12 : 14;
    const cam = game.cam;
    let behind = false;
    const E = game.enemies;
    if (E && cam) {
      const inBox = (wx, wy) => { const sx = (wx - cam.x) * Z, sy = (wy - cam.y) * Z; return sx > x0 - 30 && sx < x0 + w + 30 && sy > 0 && sy < 12 + h + 40; };
      behind = E.drones.some((d) => !(d.dead > 0) && inBox(d.rx, d.ry)) || !!(E.enf && R.released && inBox(E.enf.rx + 14, E.enf.ry + 20));
    }
    this._objA = (this._objA == null ? 1 : this._objA) + ((behind ? 0.3 : 1) - (this._objA == null ? 1 : this._objA)) * 0.15;
    g.save(); g.globalAlpha = this._objA;
    this.card(g, x0, 12, w, h, m.isDiboy || R.exitOpen ? acc : '#d91c34'); this._objBox = { x: x0, y: 12, w, h };
    g.font = '700 15px Cond'; g.fillStyle = m.isDiboy || R.exitOpen ? acc : '#f1ece0';
    g.fillText(m.isDiboy ? 'Hunt' : R.exitOpen ? 'Extract now' : 'To extract', x0 + 13, 33);
    if (!m.isDiboy && !R.exitOpen) {
      g.font = '700 12.5px PopT'; g.fillStyle = '#d5d2ca'; g.textAlign = 'right'; g.fillText(`${doneN} / ${totalN}`, x0 + w - 14, 33); g.textAlign = 'left';
    }
    const H = this.hud || { obj: {}, objT: {} };
    lines.forEach((l, i) => {
      const y = 54 + i * 20, cx = x0 + 18;
      if (l.more) { g.font = '600 12px PopT'; g.fillStyle = 'rgba(241,236,224,0.78)'; g.fillText(l.t, x0 + 28, y); return; }
      if (l.ok && H.obj[l.t] === false) H.objT[l.t] = 0;
      H.obj[l.t] = !!l.ok;
      const ot = H.objT[l.t];
      if (ot != null && ot < 0.9) {
        const u = ot / 0.9;
        g.fillStyle = `rgba(93,255,122,${(1 - u) * 0.28})`; g.fillRect(x0 + 8, y - 13, w - 16, 17);
      }
      if (l.ok && ot != null && ot < 0.3) { g.save(); g.translate(cx, y - 4); g.scale(2 - ot / 0.3, 2 - ot / 0.3); g.translate(-cx, -(y - 4)); }
      if (l.ok) { g.fillStyle = '#5dff7a'; g.beginPath(); g.arc(cx, y - 4, 5.5, 0, 7); g.fill(); g.strokeStyle = '#0e0916'; g.lineWidth = 1.8; g.beginPath(); g.moveTo(cx - 2.6, y - 4); g.lineTo(cx - 0.6, y - 2); g.lineTo(cx + 2.8, y - 6.2); g.stroke(); }
      else if (l.carry || l.hot) { g.fillStyle = l.hot ? '#5dff7a' : '#ffc83d'; g.beginPath(); g.moveTo(cx - 4, y - 9); g.lineTo(cx + 5, y - 4); g.lineTo(cx - 4, y + 1); g.closePath(); g.fill(); }
      else { g.strokeStyle = 'rgba(241,236,224,0.7)'; g.lineWidth = 1.3; g.strokeRect(cx - 3.5, y - 7.5, 7, 7); }
      if (l.ok && ot != null && ot < 0.3) g.restore();
      g.font = (l.small ? '500 12px' : '600 12.5px') + ' PopT';
      g.fillStyle = l.ok ? 'rgba(244,234,214,0.62)' : l.hot ? '#5dff7a' : l.carry ? '#ffc83d' : 'rgba(244,234,214,0.9)';
      // v2.15: a goal never runs past the edge of the panel
      let lt = l.t; const room = w - 40; if (g.measureText(lt).width > room) { while (lt.length > 4 && g.measureText(lt + '…').width > room) lt = lt.slice(0, -1); lt = lt.trimEnd() + '…'; }
      g.fillText(lt, x0 + 28, y);
      if (l.ok) {
        const tw = g.measureText(l.t).width, k = ot != null ? Math.min(1, ot / 0.3) : 1;
        g.fillStyle = 'rgba(93,255,122,0.55)'; g.fillRect(x0 + 28, y - 4, tw * k, 1.2);
      }
    });
    g.restore();
  }

  // ------------------------------------------------------------ map overlay
  // v2.7: the raid map, laid out like a tactical map screen. Only places you have been are drawn: no markers
  // for parts, chests, caches or drop points. You find those by exploring. Your squad and the extract you
  // have already found are the only things on it.
  floorSegs(w, r) {
    const C = (w._floorSegs = w._floorSegs || {});
    if (C[r.id]) return C[r.id];
    const out = [];
    for (let ty = r.gy; ty < r.gy + r.h; ty++) {
      let run = -1;
      for (let tx = r.gx; tx <= r.gx + r.w; tx++) {
        const top = tx < r.gx + r.w && w.tile(tx, ty) === T_SOLID && w.tile(tx, ty - 1) !== T_SOLID;
        if (top && run < 0) run = tx;
        else if (!top && run >= 0) { out.push([run, ty, tx - run]); run = -1; }
      }
    }
    return (C[r.id] = out);
  }
  // rooms joined to this one by open ground (no door between), found once per world and kept
  mapCamp(g, x, y, open) {
    g.fillStyle = open ? 'rgba(168,255,143,0.9)' : '#a8ff8f'; g.fillRect(x - 5, y - 5, 10, 10);
    g.strokeStyle = '#07080b'; g.lineWidth = 1.2; for (const k of [-2.5, 0, 2.5]) { g.beginPath(); g.moveTo(x + k, y - 5); g.lineTo(x + k, y + 5); g.stroke(); }
    if (open) { g.strokeStyle = '#07080b'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x - 4, y); g.lineTo(x - 1, y + 3); g.lineTo(x + 4, y - 3); g.stroke(); }
  }
  mapHide(g, x, y, k = 1) {
    if (k !== 1) { g.save(); g.translate(x, y); g.scale(k, k); this.mapHide(g, 0, 0); g.restore(); return; }
    g.fillStyle = '#93a3c9'; g.beginPath(); g.moveTo(x - 4, y + 4); g.lineTo(x - 4, y - 2); g.lineTo(x, y - 5); g.lineTo(x + 4, y - 2); g.lineTo(x + 4, y + 4); g.closePath(); g.fill();
    g.fillStyle = '#07080b'; g.fillRect(x - 1.2, y, 2.4, 4);
  }
  // v2.24: one colour per area, spread round the colour wheel and kept muted so the map stays dark and moody
  mapHues(w) {
    if (w._mapHues) return w._mapHues;
    const roots = [...new Set(w.rooms.map((r) => { this.zoneOf(w, r); return w._zones.get(r.id); }))];
    const H = [28, 190, 275, 135, 345, 48, 215, 160, 305, 95, 0, 245];
    const byRoot = new Map(roots.map((k, i) => [k, H[i % H.length]]));
    return (w._mapHues = new Map(w.rooms.map((r) => [r.id, byRoot.get(w._zones.get(r.id))])));
  }

  mapPin(g, x, y, n, k = 1, col = '#ff6fb5') {
    g.save(); g.translate(x, y); g.scale(k, k);
    g.fillStyle = col; g.strokeStyle = '#07080b'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(-6, -9); g.arc(0, -11, 6.5, Math.PI * 0.82, Math.PI * 0.18); g.closePath(); g.fill(); g.stroke();
    if (n != null) { g.fillStyle = '#07080b'; g.font = '800 9px PopT'; g.textAlign = 'center'; g.fillText(String(n), 0, -8); g.textAlign = 'left'; }
    else { g.fillStyle = '#07080b'; g.beginPath(); g.arc(0, -11, 2.2, 0, 7); g.fill(); }
    g.restore();
  }

  // v2.33: the Tab map lays the areas out so that every door joins two areas that touch, like v1: no lines between
  // places. Areas that already touch in the level stay as they are; places behind a door (houses, basements, the metro)
  // are moved on the map only, next to the area whose door leads in. Returns room id -> offset in tiles.
  mapLayout(w) {
    if (w._mapLay) return w._mapLay;
    const rooms = w.rooms;
    // the big Free Roam city is worked out ahead of time (a long search finds the best fit), so the game only checks it
    { const sig = mapSig(w), P = MAP_PRESETS[sig];
      if (P) { const off = new Map(rooms.map((r) => [r.id, { x: (P[r.id] || [0, 0])[0], y: (P[r.id] || [0, 0])[1] }]));
        const rs = rooms.map((r) => ({ x: r.gx + off.get(r.id).x, y: r.gy + off.get(r.id).y, w: r.w, h: r.h }));
        let bad = false; for (let a = 0; a < rs.length && !bad; a++) for (let b = a + 1; b < rs.length; b++) { const p = rs[a], q = rs[b]; if (p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h) { bad = true; break; } }
        if (!bad) { w._mapLay = off; w._mapFar = []; return off; } } }
    // groups of areas that touch along an edge in the level
    const par = new Map(rooms.map((r) => [r.id, r.id])), find = (a) => { while (par.get(a) !== a) a = par.get(a); return a; };
    const touchR = (a, b) => ((a.x + a.w === b.x || b.x + b.w === a.x) && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0) || ((a.y + a.h === b.y || b.y + b.h === a.y) && Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0);
    const rect = (r, o = { x: 0, y: 0 }) => ({ x: r.gx + o.x, y: r.gy + o.y, w: r.w, h: r.h });
    for (const a of rooms) for (const b of rooms) if (a !== b && touchR(rect(a), rect(b))) par.set(find(a.id), find(b.id));
    const groups = new Map(); for (const r of rooms) { const k = find(r.id); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
    const roomOf = (tx, ty) => w.roomAt((tx + 0.5) * TILE, (ty - 0.5) * TILE) || w.roomAt((tx + 0.5) * TILE, (ty + 0.5) * TILE);
    const links = [];
    for (const pt of w.portals || []) { if (pt.id.endsWith('b')) continue; const ra = roomOf(pt.tx, pt.ty), rb = roomOf(pt.to.tx, pt.to.ty); if (ra && rb && ra !== rb) links.push([ra, { x: pt.tx + 0.5, y: pt.ty }, rb, { x: pt.to.tx + 0.5, y: pt.to.ty }]); }
    const overl = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    const down = (r) => /basement|cellar|metro|underpass|sewer/i.test(r.name);
    const once = (root, variant, LK = links) => {
      const off = new Map(), placed = [], done = new Set(), far = [];
      const place = (gk, dx, dy) => { for (const r of groups.get(gk)) { off.set(r.id, { x: dx, y: dy }); placed.push(rect(r, { x: dx, y: dy })); } done.add(gk); };
      const fits = (gk, dx, dy) => groups.get(gk).every((r) => { const q = rect(r, { x: dx, y: dy }); return !placed.some((p) => overl(p, q)); });
      place(root, 0, 0);
      const tryLink = (ra, A, rb, B) => {
        const oa = off.get(ra.id), Ax = A.x + oa.x, Ay = A.y + oa.y, X = ra.gx + oa.x, Y = ra.gy + oa.y, gk = find(rb.id);
        const fx = (Ax - X) / ra.w;
        let sides;
        if (fx < 0.2) sides = ['l', variant ? 'd' : 'u', variant ? 'u' : 'd', 'r'];
        else if (fx > 0.8) sides = ['r', variant ? 'd' : 'u', variant ? 'u' : 'd', 'l'];
        else sides = (down(rb) && !down(ra)) || (variant && !(down(ra) && !down(rb))) ? ['d', 'u', 'r', 'l'] : ['u', 'd', 'r', 'l'];
        for (const sd of sides) {
          let dx, dy; const alongX = sd === 'u' || sd === 'd';
          if (sd === 'r') { dx = X + ra.w - rb.gx; dy = Math.round(Ay - B.y); } else if (sd === 'l') { dx = X - (rb.gx + rb.w); dy = Math.round(Ay - B.y); }
          else if (sd === 'd') { dy = Y + ra.h - rb.gy; dx = Math.round(Ax - B.x); } else { dy = Y - (rb.gy + rb.h); dx = Math.round(Ax - B.x); }
          const span = alongX ? ra.w + rb.w : ra.h + rb.h;
          for (let k = 0; k <= span; k++) for (const sg of k ? [1, -1] : [1]) {
            const ddx = alongX ? dx + sg * k : dx, ddy = alongX ? dy : dy + sg * k, q = rect(rb, { x: ddx, y: ddy });
            const share = alongX ? Math.min(X + ra.w, q.x + q.w) - Math.max(X, q.x) : Math.min(Y + ra.h, q.y + q.h) - Math.max(Y, q.y);
            if (share >= 2 && fits(gk, ddx, ddy)) { place(gk, ddx, ddy); return true; }
          }
        }
        return false;
      };
      for (let moved = true; moved;) {
        moved = false;
        for (const [ra, A, rb, B] of LK) for (const [r0, P0, r1, P1] of [[ra, A, rb, B], [rb, B, ra, A]]) {
          if (done.has(find(r1.id)) || !done.has(find(r0.id))) continue;
          if (tryLink(r0, P0, r1, P1)) moved = true;
        }
      }
      for (const gk of groups.keys()) if (!done.has(gk)) { const maxX = Math.max(...placed.map((p) => p.x + p.w)), minX = Math.min(...groups.get(gk).map((r) => r.gx)); place(gk, maxX + 2 - minX, 0); far.push(gk); }
      const nApart = () => { let n = 0; for (const [ra, , rb] of links) if (!touchR(rect(ra, off.get(ra.id)), rect(rb, off.get(rb.id)))) n++; return n; };
      // then fix doors that still join areas apart: move one of the two groups next to the other, if that is better overall
      for (let it = 0; it < 3; it++) for (const [ra, A, rb, B] of links) {
        if (touchR(rect(ra, off.get(ra.id)), rect(rb, off.get(rb.id)))) continue;
        for (const [r0, P0, r1, P1] of [[ra, A, rb, B], [rb, B, ra, A]]) {
          const gk = find(r1.id); if (gk === root) continue;
          const before = nApart(), keep = groups.get(gk).map((r) => [r.id, off.get(r.id)]);
          placed.length = 0; for (const r of rooms) if (find(r.id) !== gk) placed.push(rect(r, off.get(r.id)));
          done.delete(gk);
          if (tryLink(r0, P0, r1, P1) && nApart() < before) break;
          for (const [id, o] of keep) off.set(id, o); done.add(gk); placed.length = 0; for (const r of rooms) placed.push(rect(r, off.get(r.id)));
        }
      }
      const apart = nApart();
      // keep it compact: the bounding box counts a little
      const bx0 = Math.min(...placed.map((p) => p.x)), bx1 = Math.max(...placed.map((p) => p.x + p.w)), by0 = Math.min(...placed.map((p) => p.y)), by1 = Math.max(...placed.map((p) => p.y + p.h));
      return { off, far, apart, cost: apart * 1e6 + far.length * 1e5 + (bx1 - bx0) * (by1 - by0) };
    };
    let best = null;
    for (const root of groups.keys()) for (const variant of [0, 1]) { const L = once(root, variant); if (!best || L.cost < best.cost) best = L; }
    // still a door between areas that can't touch: try the doors in other orders (the same every time)
    if (best.apart || best.far.length) { let sd = 7; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
      const big = [...groups.keys()].sort((p, q) => groups.get(q).length - groups.get(p).length).slice(0, 3);
      for (let n = 0; n < 4 && (best.apart || best.far.length); n++) { const LK = links.slice(); for (let i = LK.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [LK[i], LK[j]] = [LK[j], LK[i]]; } for (const root of big) for (const variant of [0, 1]) { const L = once(root, variant, LK); if (L.cost < best.cost) best = L; } } }
    w._mapLay = best.off; w._mapFar = best.far.map((k) => groups.get(k).map((r) => r.name).join(', ')); w._mapApart = best.apart;
    return best.off;
  }
  zoneOf(w, room) {
    if (!w._zones) {
      const par = new Map(w.rooms.map((r) => [r.id, r.id]));
      const find = (a) => { while (par.get(a) !== a) a = par.get(a); return a; };
      const open = (tx, ty) => !w.solidAt(tx, ty, true);
      for (const a of w.rooms) for (const b of w.rooms) {
        if (a === b) continue;
        let joined = false;
        if (a.gx + a.w === b.gx) { const y0 = Math.max(a.gy, b.gy), y1 = Math.min(a.gy + a.h, b.gy + b.h); for (let y = y0; y < y1 && !joined; y++) joined = open(b.gx - 1, y) && open(b.gx, y); }
        if (a.gy + a.h === b.gy) { const x0 = Math.max(a.gx, b.gx), x1 = Math.min(a.gx + a.w, b.gx + b.w); for (let x = x0; x < x1 && !joined; x++) joined = open(x, b.gy - 1) && open(x, b.gy); }
        if (joined) par.set(find(a.id), find(b.id));
      }
      w._zones = new Map(w.rooms.map((r) => [r.id, find(r.id)]));
    }
    const k = w._zones.get(room.id);
    return new Set(w.rooms.filter((r) => w._zones.get(r.id) === k).map((r) => r.id));
  }

  // v2.13: spoken lines, in punchy pop text like the game's grade cards: bold, outlined, coloured by who is talking
  // v2.14: speech bubbles in the same format as Hoop Havoc's: a rounded bubble with a coloured outline, a drop shadow,
  // a tail pointing at the speaker, a little pop when it appears, and bubbles stack instead of overlapping.
  // Each speaker has their own theme: Sarah, Stan, Chloe, each trader, prisoners, Korp radio chatter, drones and the Enforcer.
  // v2.23: in a fight, the one line that matters sits low on the screen, clear of the hotbar and hearts
  // v2.45: one colour per speaker for both popups: the bubble outlines below and the bottom captions here
  drawCaption(g, game) {
    const q = game.captions && game.captions[0]; if (!q || game.scene !== 'round') return;
    const col = SPEAKER_COL[q.who] || '#f4ead6';
    const a = Math.max(0, Math.min(1, q.t / 0.15, (q.life - q.t) / 0.3)); if (a <= 0) return;
    g.save(); g.globalAlpha = a; g.textBaseline = 'middle';
    g.font = '700 13px PopT'; const nw = q.name ? g.measureText(q.name).width + 10 : 0;
    g.font = '600 14px PopT';
    // v2.24: long lines wrap onto a second or third line instead of being squeezed
    const maxW = 360, words = q.text.split(' '), lines = []; let cur = '';
    for (const wd of words) { const t2 = cur ? cur + ' ' + wd : wd; if (g.measureText(t2).width > maxW && cur) { lines.push(cur); cur = wd; } else cur = t2; }
    if (cur) lines.push(cur);
    const tw = Math.max(...lines.map((l) => g.measureText(l).width)), lh = 18;
    // v2.43: kept between the hearts panel (left) and the hotbar (right), so a long tip never covers either
    const w = nw + tw + 28, h = 12 + lines.length * lh, L0 = 270, R0 = VW - 262, x = Math.max(L0, Math.min(R0 - w, (L0 + R0) / 2 - w / 2)), y = VH - 22 - h;
    this.card(g, x, y, w, h, col);
    let tx = x + 14;
    if (q.name) { g.font = '700 13px PopT'; g.fillStyle = col; g.fillText(q.name, tx, y + 6 + lh / 2 + 0.5); tx += nw; }
    g.font = '600 14px PopT'; g.fillStyle = '#f4ead6';
    lines.forEach((l, i) => g.fillText(l, tx, y + 6 + lh * (i + 0.5) + 0.5));
    g.restore(); g.textBaseline = 'alphabetic';
  }

  drawTalk(g, game) {
    const T = game.talks; if (!T || !T.length) return;
    const THEME = {
      me: { edge: SPEAKER_COL.me, fill: '#ffffff', ink: '#14111c' },
      stan: { edge: SPEAKER_COL.stan, fill: '#fff8ea', ink: '#2a1a08' },
      chloe: { edge: SPEAKER_COL.chloe, fill: '#fbf3ff', ink: '#2a1236' },
      friend: { edge: SPEAKER_COL.friend, fill: '#fff8ea', ink: '#2a1a08' },
      prisoner: { edge: SPEAKER_COL.prisoner, fill: '#f3fff1', ink: '#173a1c' },
      trader: { edge: SPEAKER_COL.trader, fill: '#ffffff', ink: '#1c1424' },
      korp: { edge: SPEAKER_COL.korp, fill: '#1d2127', ink: '#ffd8d0', radio: 1 },
      enforcer: { edge: SPEAKER_COL.enforcer, fill: '#2a0d0d', ink: '#ffffff', radio: 1 },
      drone: { edge: SPEAKER_COL.drone, fill: '#0b2230', ink: '#bff4ff', robot: 1 },
    };
    const INKD = 'rgba(6,4,10,0.75)';
    const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
    g.save(); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    // v2.14: bubbles never sit on top of the E prompt over the player
    const placed = this._hintBox && game.hint ? [this._hintBox] : [];
    const list = [...T].sort((a, b) => a.x - b.x);
    for (const q of list) {
      const th = THEME[q.who] || THEME.me, edge = q.col || th.edge;
      const k = q.t, life = q.life || 2.2;
      const a = Math.max(0, Math.min(1, k / 0.1, (life - k) / 0.25)); if (a <= 0) continue;
      g.font = th.robot ? '700 7.6px PopT' : '700 8.4px PopT';
      const words = String(q.text).split(' '), lines = []; let cur = '';
      for (const wd of words) { const t2 = cur ? cur + ' ' + wd : wd; if (g.measureText(t2).width > 112 && cur) { lines.push(cur); cur = wd; } else cur = t2; }
      if (cur) lines.push(cur);
      const lh = 9.6, w = Math.max(...lines.map((l) => g.measureText(l).width)) + 12 + (th.radio ? 9 : 0), h = 6 + lines.length * lh;
      const hx = q.x, hy = q.y;
      let x = hx, y = hy - 12 - h / 2;
      for (let pass = 0; pass < 3; pass++) for (const p of placed) if (Math.abs(p.x - x) < (p.w + w) / 2 + 3 && Math.abs(p.y - y) < (p.h + h) / 2 + 3) y = p.y - (p.h + h) / 2 - 4;
      placed.push({ x, y, w, h });
      const pop = k < 0.22 ? 1 + Math.sin(k / 0.22 * Math.PI) * 0.28 : 1, tilt = (th.robot ? 0 : -0.03) + (th.robot ? 0 : Math.sin(k * 4 + q.x * 0.01) * 0.015);
      const R = th.robot ? 2 : 6;
      g.save(); g.globalAlpha = a; g.translate(x, y); g.rotate(tilt); g.scale(pop, pop);
      const tx = Math.max(-w / 2 + 7, Math.min(w / 2 - 7, (hx - x) * 0.6)), tip = Math.min(40, (hy - y) - h / 2);
      // drop shadow, coloured outline with its tail, then the bubble and its tail
      g.fillStyle = INKD; rr(-w / 2 - 1.6, -h / 2 - 1.6 + 2, w + 3.2, h + 3.2, R + 1.5); g.fill();
      g.fillStyle = edge; rr(-w / 2 - 1.6, -h / 2 - 1.6, w + 3.2, h + 3.2, R + 1.5); g.fill();
      g.beginPath(); g.moveTo(tx - 4.5, h / 2); g.lineTo(tx + (hx - x) * 0.15, h / 2 + Math.max(5, tip * 0.6)); g.lineTo(tx + 4, h / 2); g.fill();
      g.fillStyle = th.fill; rr(-w / 2, -h / 2, w, h, R); g.fill();
      g.beginPath(); g.moveTo(tx - 3, h / 2 - 0.6); g.lineTo(tx + (hx - x) * 0.15, h / 2 + Math.max(5, tip * 0.6) - 3.6); g.lineTo(tx + 2.4, h / 2 - 0.6); g.fill();
      if (th.radio) {
        // Korp radio chatter: a little handset mark and static lines
        const ix = -w / 2 + 6; g.fillStyle = edge; g.fillRect(ix - 1.6, -2.6, 3.2, 5.4); g.fillRect(ix + 0.6, -5, 0.9, 2.6);
        g.globalAlpha = a * 0.25; g.fillStyle = th.ink; for (let s2 = 0; s2 < 3; s2++) g.fillRect(-w / 2 + 3, -h / 2 + 2 + s2 * (h / 3), w - 6, 0.5); g.globalAlpha = a;
      }
      if (th.robot) { g.fillStyle = edge; for (const cx2 of [-w / 2 + 2, w / 2 - 3]) g.fillRect(cx2, -h / 2 + 1.5, 1, 1); }
      g.fillStyle = th.ink;
      lines.forEach((l, li) => g.fillText(l, th.radio ? 4.5 : 0, -h / 2 + 3 + lh * (li + 0.5) + 0.6));
      g.restore();
    }
    g.restore(); g.textBaseline = 'alphabetic';
  }

  drawRaidMap(g, game) {
    const w = game.world, R = game.R, t = this.t, sv = this.sv, m = game.me;
    const here = w.roomAt(m.body.x + 10, m.body.y + 20);
    const seenRoom = (id) => sv.rooms.includes(id) || (here && here.id === id);
    g.save(); g.textBaseline = 'alphabetic';
    g.fillStyle = '#07080b'; g.fillRect(0, 0, VW, VH);
    // the side panel
    const PW = 236;
    g.fillStyle = '#0d0f14'; g.fillRect(0, 0, PW, VH);
    g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(PW, 0, 1, VH);
    const acc = R.free ? '#c79bff' : '#ffc83d';
    g.fillStyle = acc; g.fillRect(0, 0, PW, 3);
    g.font = '700 10px PopT'; g.fillStyle = 'rgba(244,234,214,0.78)'; g.textAlign = 'left';
    g.fillText(R.free ? 'FREE ROAM' : `CHAPTER ${String(R.ch.n).padStart(2, '0')}`, 20, 30);
    g.font = '800 30px Pop'; g.fillStyle = '#f4ead6';
    let ttl = (R.free ? 'Enlinement City' : R.ch.title); while (ttl.length > 4 && g.measureText(ttl).width > PW - 36) ttl = ttl.slice(0, -2) + '.';
    g.fillText(ttl, 20, 60);
    g.font = '600 13px PopT'; g.fillStyle = 'rgba(244,234,214,0.78)'; g.fillText(R.free ? diffOf(R.cfg).name + ' raid' : R.ch.place, 20, 80);
    // current position
    let py = 108;
    const sect = (label) => { g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(20, py, PW - 40, 1); g.font = '700 10px PopT'; g.fillStyle = 'rgba(244,234,214,0.78)'; g.fillText(label, 20, py + 17); py += 30; };
    sect('YOUR POSITION');
    g.font = '800 18px Pop'; g.fillStyle = acc; g.fillText(here ? here.name : 'UNKNOWN', 20, py + 8); py += 30;
    // exploration progress
    const seenN = w.rooms.filter((r) => seenRoom(r.id)).length, k = seenN / Math.max(1, w.rooms.length);
    sect('EXPLORED');
    g.font = '800 22px Pop'; g.fillStyle = '#f4ead6'; g.fillText(Math.round(k * 100) + '%', 20, py + 10);
    g.font = '600 12px PopT'; g.fillStyle = 'rgba(244,234,214,0.78)'; g.fillText(`${seenN} of ${w.rooms.length} areas`, 80, py + 8);
    g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(20, py + 18, PW - 40, 4); g.fillStyle = acc; g.fillRect(20, py + 18, (PW - 40) * k, 4);
    py += 38;
    // objectives in words only
    sect(R.free && !m.isDiboy ? 'JOBS AND EXTRACT' : R.exitOpen ? 'EXTRACT NOW' : 'OBJECTIVE');
    const lines = [];
    if (m.isDiboy) lines.push(['Hunt down the survivors', false]);
    // v2.29: Free Roam lists this raid's jobs (the old line was cut off at this width)
    else if (R.free) { for (const J of R.jobs || []) { const d = JOBS_REF.find((q) => q.id === J.id); if (d) lines.push([`${d.text} (${J.have | 0}/${J.need})`, !!J.done]); } if (!(R.jobs || []).length) lines.push(['Search chests and Korp caches', false]); lines.push(['Extract at any metro cart', false]); }
    else if (R.exitOpen) lines.push([R.ch.exit.label, false]);
    else { for (const s2 of Object.values(R.slots)) for (const n of s2.needs) lines.push([ITEMS[n].name + ' to ' + s2.label, s2.filled.includes(n)]); }
    if (R.outposts && R.outposts.length && !m.isDiboy) lines.push([`Take the Korp outposts (${R.opTaken | 0}/${R.outposts.length})`, (R.opTaken | 0) >= R.outposts.length]);
    g.font = '600 12.5px PopT'; py += 6;
    for (const [txt, ok] of lines.slice(0, 5)) {
      g.fillStyle = ok ? '#5dff7a' : 'rgba(244,234,214,0.3)'; g.fillRect(20, py - 8, 6, 6);
      g.fillStyle = ok ? 'rgba(244,234,214,0.62)' : 'rgba(244,234,214,0.88)';
      const tx = fitTxt(g, txt, PW - 54);
      g.fillText(tx, 34, py); py += 19;
    }
    // legend
    // v2.15: a fuller key, two columns
    let ly = VH - (R.free ? (R.outposts && R.outposts.length ? 154 : 136) : 122), lx0 = 0;
    g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(20, ly - 16, PW - 40, 1);
    let li = 0;
    const leg = (sw, label) => { const cx = li % 2 ? 128 : 20, yy = ly + Math.floor(li / 2) * 18; sw(cx + 8, yy - 4); g.font = '700 10.5px PopT'; g.fillStyle = 'rgba(244,234,214,0.78)'; g.fillText(label, cx + 22, yy); li++; };
    leg((x, y) => { g.fillStyle = '#ff9d3d'; g.beginPath(); g.moveTo(x + 6, y); g.lineTo(x - 4, y - 5); g.lineTo(x - 4, y + 5); g.closePath(); g.fill(); }, 'YOU');
    leg((x, y) => { g.fillStyle = '#7fe3ff'; g.beginPath(); g.moveTo(x, y - 5); g.lineTo(x + 5, y); g.lineTo(x, y + 5); g.lineTo(x - 5, y); g.closePath(); g.fill(); }, 'SQUAD');
    leg((x, y) => { g.fillStyle = '#5dff7a'; g.fillRect(x - 5, y - 5, 10, 10); g.fillStyle = '#07080b'; g.beginPath(); g.moveTo(x - 3, y - 1); g.lineTo(x + 1, y - 1); g.lineTo(x + 1, y - 3); g.lineTo(x + 4, y); g.lineTo(x + 1, y + 3); g.lineTo(x + 1, y + 1); g.lineTo(x - 3, y + 1); g.closePath(); g.fill(); }, 'EXTRACT');
    leg((x, y) => { g.fillStyle = '#ff6a5e'; g.fillRect(x - 2, y - 6, 4, 12); }, 'LOCKED');
    leg((x, y) => { g.fillStyle = '#ffe08a'; g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fill(); }, 'PART');
    leg((x, y) => { g.fillStyle = '#ffc83d'; g.fillRect(x - 4, y - 4, 8, 8); }, 'REPAIR SPOT');
    leg((x, y) => { this.mapCamp(g, x, y, false); }, 'CAMP');
    leg((x, y) => { this.mapHide(g, x, y); }, 'HIDING SPOT');
    leg((x, y) => { this.mapPin(g, x, y + 3, null, 0.8); }, 'YOUR MARKER');
    leg((x, y) => { g.save(); g.setLineDash([2, 2]); g.strokeStyle = 'rgba(244,234,214,0.35)'; g.strokeRect(x - 6, y - 4, 12, 8); g.restore(); }, 'NOT VISITED');
    if (R.free) leg((x, y) => { g.fillStyle = '#ff5a3a'; g.fillRect(x - 5, y - 3, 10, 7); }, 'SUPPLY DROP');
    if (R.free && R.tags) leg((x, y) => { this.mapTag(g, x, y, false); }, 'KORP POSTER');
    if (R.free && R.vault) leg((x, y) => { g.fillStyle = '#ffc83d'; g.fillRect(x - 5, y - 5, 10, 10); }, 'VAULT');
    if (R.outposts && R.outposts.length) leg((x, y) => { g.fillStyle = '#ffd97a'; g.beginPath(); g.moveTo(x, y - 6); g.lineTo(x + 6, y + 4); g.lineTo(x - 6, y + 4); g.closePath(); g.fill(); }, 'OUTPOST');
    void lx0;
    // map area with a survey grid and coordinates
    const ax = PW + 34, ay = 46, aw = VW - ax - 24, ah = VH - ay - 40;
    g.strokeStyle = 'rgba(244,234,214,0.045)'; g.lineWidth = 1;
    const GS = 40;
    for (let x = ax; x <= ax + aw; x += GS) { g.beginPath(); g.moveTo(x + 0.5, ay); g.lineTo(x + 0.5, ay + ah); g.stroke(); }
    for (let y = ay; y <= ay + ah; y += GS) { g.beginPath(); g.moveTo(ax, y + 0.5); g.lineTo(ax + aw, y + 0.5); g.stroke(); }
    g.font = '700 9px PopT'; g.fillStyle = 'rgba(244,234,214,0.3)'; g.textAlign = 'center';
    for (let i = 0, x = ax + GS / 2; x < ax + aw; i++, x += GS) g.fillText(String.fromCharCode(65 + (i % 26)), x, ay - 8);
    g.textAlign = 'right'; for (let i = 1, y = ay + GS / 2 + 3; y < ay + ah; i++, y += GS) g.fillText(String(i).padStart(2, '0'), ax - 8, y);
    // frame corners
    g.strokeStyle = 'rgba(244,234,214,0.35)'; g.lineWidth = 1.5;
    for (const [cx, cy, sx, sy] of [[ax, ay, 1, 1], [ax + aw, ay, -1, 1], [ax, ay + ah, 1, -1], [ax + aw, ay + ah, -1, -1]]) { g.beginPath(); g.moveTo(cx, cy + sy * 14); g.lineTo(cx, cy); g.lineTo(cx + sx * 14, cy); g.stroke(); }
    // only the area you are standing in is drawn: the street, or the house you are inside
    // (areas joined by open ground, like two halves of one street, count as one place; doors lead to other places)
    // v2.12.1: back to one big map of every place you have explored (fimi preferred it)
    // v2.15: a second Tab zooms in on the place you are in
    const zone = game.mapZoom && here ? this.zoneOf(w, here) : null;
    // v2.33: map-only positions, so every door joins two areas that touch (no lines between places)
    const LAY = this.mapLayout(w), Z0 = { x: 0, y: 0 };
    const offR = (r) => (r && LAY.get(r.id)) || Z0;
    const offP = (x, y) => offR(w.roomAt(x, y) || w.roomAt(x, y + 24) || w.roomAt(x, y - 24));
    const RX = (r) => r.gx + offR(r).x, RY = (r) => r.gy + offR(r).y;
    let fx = 0, fy = 0, fw = w.W * TILE, fh = w.H * TILE;
    if (zone) {
      const zs = w.rooms.filter((r) => zone.has(r.id) && seenRoom(r.id));
      const x0 = Math.min(...zs.map((r) => RX(r))), y0 = Math.min(...zs.map((r) => RY(r))), x1 = Math.max(...zs.map((r) => RX(r) + r.w)), y1 = Math.max(...zs.map((r) => RY(r) + r.h));
      fx = x0 * TILE; fy = y0 * TILE; fw = (x1 - x0) * TILE; fh = (y1 - y0) * TILE;
    } else {
      // v2.22: the whole map fits the places you have found, so it fills the screen instead of a thin strip
      // v2.32: it fits the whole chapter now, since every area is drawn (unvisited ones as outlines)
      const zs = w.rooms;
      if (zs.length) { const x0 = Math.min(...zs.map((r) => RX(r))), y0 = Math.min(...zs.map((r) => RY(r))), x1 = Math.max(...zs.map((r) => RX(r) + r.w)), y1 = Math.max(...zs.map((r) => RY(r) + r.h)); fx = (x0 - 4) * TILE; fy = (y0 - 6) * TILE; fw = (x1 - x0 + 8) * TILE; fh = (y1 - y0 + 10) * TILE; }
    }
    // v2.24: the view slides smoothly between the whole map and the place you are in, and opens where you left it
    const V = mapView(game), fresh = !(this._mapSeen > this.t - 0.25); this._mapSeen = this.t;
    if (fresh) { V.tz = V.z = 1; V.tpx = V.tpy = V.px = V.py = 0; }
    const F = this._mapFit && !fresh ? this._mapFit : (this._mapFit = { fx, fy, fw, fh });
    { const e = Math.min(1, (this._dt || 1 / 60) * 9); F.fx += (fx - F.fx) * e; F.fy += (fy - F.fy) * e; F.fw += (fw - F.fw) * e; F.fh += (fh - F.fh) * e; }
    fx = F.fx; fy = F.fy; fw = F.fw; fh = F.fh;
    const sc0 = Math.min((aw - 30) / fw, (ah - 30) / fh, zone ? 1.05 : 0.62);
    // v2.22: a long, flat map (like Free Roam) is stretched up to 3x in height so its places are big enough to read
    const scY0 = zone ? sc0 : Math.min((ah - 30) / fh, sc0 * 3, Math.max(sc0, 0.62));
    const ox0 = ax + aw / 2 - (fx + fw / 2) * sc0, oy0 = ay + ah / 2 - (fy + fh / 2) * scY0;
    // v2.24: zoom (scroll, pinch, + and -) and drag on top of that
    { const e = Math.min(1, (this._dt || 1 / 60) * 12); V.z += (V.tz - V.z) * e; if (Math.abs(V.tz - V.z) < 0.002) V.z = V.tz;
      const lx = Math.max(0, (fw * sc0 * V.tz - aw) / 2 + aw * 0.35), ly = Math.max(0, (fh * scY0 * V.tz - ah) / 2 + ah * 0.35);
      V.tpx = Math.max(-lx, Math.min(lx, V.tpx)); V.tpy = Math.max(-ly, Math.min(ly, V.tpy));
      V.px += (V.tpx - V.px) * e; V.py += (V.tpy - V.py) * e; }
    const Cx = ax + aw / 2, Cy = ay + ah / 2;
    const sc = sc0 * V.z, scY = scY0 * V.z, ox = Cx + (ox0 - Cx) * V.z + V.px, oy = Cy + (oy0 - Cy) * V.z + V.py;
    const SX = (x, y) => ox + (x + offP(x, y).x * TILE) * sc, SY = (x, y) => oy + (y + offP(x, y).y * TILE) * scY;
    // a point on the map back to the level: find the area drawn there and undo its map move
    const inv = (x, y) => { const mx = (x - ox) / sc, my = (y - oy) / scY; for (const r of w.rooms) { const o = offR(r); if (mx >= (r.gx + o.x) * TILE && mx < (r.gx + o.x + r.w) * TILE && my >= (r.gy + o.y) * TILE && my < (r.gy + o.y + r.h) * TILE) return { x: mx - o.x * TILE, y: my - o.y * TILE }; } return { x: mx, y: my }; };
    game._mapT = { ax, ay, aw, ah, inv, me: { x: SX(m.body.x + m.body.w / 2, m.body.y + m.body.h / 2), y: SY(m.body.x + m.body.w / 2, m.body.y + m.body.h / 2) } };
    const lf = Math.min(13, 9.5 * Math.sqrt(V.z));
    const shown = (id) => (zone ? zone.has(id) && seenRoom(id) : seenRoom(id));
    g.save(); g.beginPath(); g.rect(ax, ay, aw, ah); g.clip();
    // v2.22: room names step aside so they never sit on top of each other
    const placed = [], label = (txt, x, y, align) => {
      const tw = g.measureText(txt).width, x0 = align === 'center' ? x - tw / 2 : x;
      for (const dy of [0, 11, -11, 22, -22, 33, -33]) { const r0 = { x: x0 - 2, y: y + dy - lf + 0.5, w: tw + 4, h: lf + 1.5 }; if (placed.some((q) => q.x < r0.x + r0.w && r0.x < q.x + q.w && q.y < r0.y + r0.h && r0.y < q.y + q.h)) continue; placed.push(r0); const fs = g.fillStyle; g.fillStyle = 'rgba(7,8,11,0.72)'; g.fillRect(r0.x - 1, r0.y - 1, r0.w + 2, r0.h + 3); g.fillStyle = fs; g.textAlign = align; g.fillText(txt, x, y + dy); g.textAlign = 'left'; return; }
    };
    // v2.24: every area (a street and the places joined to it by open ground) gets its own colour, so you can tell them apart at a glance
    const ZH = this.mapHues(w);
    // v2.32: like v1, every area of the chapter is on the map, joined up: the ones you have not been in yet are faint dashed
    // outlines with no name (doors you know of make the outline next door a little brighter)
    if (!zone) {
      const near = new Set();
      for (const pt of w.portals || []) { const ra = w.roomAt((pt.tx + 0.5) * TILE, (pt.ty - 1) * TILE), rb = w.roomAt((pt.to.tx + 0.5) * TILE, (pt.to.ty - 1) * TILE); if (ra && rb && shown(ra.id)) near.add(rb.id); }
      g.save(); g.setLineDash([4, 5]); g.lineWidth = 1;
      for (const rb of w.rooms) {
        if (seenRoom(rb.id)) continue;
        const x = ox + RX(rb) * TILE * sc, y = oy + RY(rb) * TILE * scY, rw = rb.w * TILE * sc, rh = rb.h * TILE * scY;
        if (x > ax + aw || y > ay + ah || x + rw < ax || y + rh < ay) continue;
        // v2.35: easier to see (they were almost invisible)
        g.fillStyle = 'rgba(244,234,214,0.05)'; g.fillRect(x + 1.5, y + 1.5, rw - 3, rh - 3);
        g.lineWidth = 1.5; g.strokeStyle = near.has(rb.id) ? 'rgba(244,234,214,0.42)' : 'rgba(244,234,214,0.26)'; g.strokeRect(x + 1.5, y + 1.5, rw - 3, rh - 3);
      }
      g.restore();
    }
    // explored rooms only, everything else stays dark
    for (const r of w.rooms) {
      if (!shown(r.id)) continue;
      const x = ox + RX(r) * TILE * sc, y = oy + RY(r) * TILE * scY, rw = r.w * TILE * sc, rh = r.h * TILE * scY;
      if (x > ax + aw || y > ay + ah || x + rw < ax || y + rh < ay) continue;
      const cur = here && here.id === r.id, hue = ZH.get(r.id) ?? 210;
      g.fillStyle = cur ? `hsla(${hue},70%,58%,0.2)` : `hsla(${hue},45%,52%,0.11)`; g.fillRect(x + 1, y + 1, rw - 2, rh - 2);
      // the floors and walls of the room, in thin lines
      g.fillStyle = cur ? `hsla(${hue},80%,78%,0.75)` : `hsla(${hue},30%,80%,0.38)`;
      const segs = this.floorSegs(w, r);
      const ro = offR(r); for (const [tx, ty, n] of segs) g.fillRect(ox + (tx + ro.x) * TILE * sc, oy + (ty + ro.y) * TILE * scY, Math.max(1, n * TILE * sc), Math.max(1, TILE * sc * 0.35));
      g.strokeStyle = cur ? '#ffc83d' : `hsla(${hue},50%,70%,0.4)`; g.lineWidth = cur ? 1.6 : 1; g.strokeRect(x + 1.5, y + 1.5, rw - 3, rh - 3);
      if (rw > 50) {
        g.font = `700 ${lf.toFixed(1)}px PopT`; g.textAlign = 'left'; g.fillStyle = cur ? '#ffc83d' : `hsla(${hue},55%,82%,0.8)`;
        let nm = r.name.replace(/^Metro: /, ''); while (nm.length > 3 && g.measureText(nm).width > rw - 12) nm = nm.slice(0, -2) + '.';
        label(nm, x + 6, y + lf + 3.5, 'left');
      } else if (!zone) {
        // v2.22: small places get their name above them instead of none at all
        g.font = '700 8.5px PopT'; g.textAlign = 'center'; g.fillStyle = cur ? '#ffc83d' : `hsla(${hue},45%,80%,0.65)`;
        label(r.name.replace(/^Metro: /, '').split(' (')[0], x + rw / 2, y - 3, 'center');
      }
    }
    // locked doors in rooms you have seen
    for (const d of Object.values(R.doors)) {
      if (d.open || !shown((w.roomAt((d.gx + 0.5) * TILE, (d.gy + 0.5) * TILE) || {}).id)) continue;
      { const dO = offP((d.gx + 0.5) * TILE, (d.gy + 0.5) * TILE), dx = ox + (d.gx + dO.x) * TILE * sc - 1, dy = oy + (d.gy + dO.y) * TILE * scY, dw = Math.max(3, d.w * TILE * sc), dh = Math.max(3, Math.min(d.h * TILE * scY, 8)); g.fillStyle = 'rgba(255,106,94,0.28)'; g.fillRect(dx, dy, dw, dh); g.strokeStyle = '#ff6a5e'; g.lineWidth = 1.5; g.strokeRect(dx + 0.5, dy + 0.5, dw - 1, dh - 1); }
    }
    for (const gt of R.gates) { if (!shown((w.roomAt((gt.gx + 0.5) * TILE, (gt.gy + 0.5) * TILE) || {}).id)) continue; const gO = offP((gt.gx + 0.5) * TILE, (gt.gy + 0.5) * TILE), x = ox + (gt.gx + gO.x) * TILE * sc, y = oy + (gt.gy + gO.y) * TILE * scY, hh = gt.h * TILE * scY; g.fillStyle = '#ff6a5e'; for (let yy = 0; yy < hh; yy += 5) g.fillRect(x - 2, y + yy, 4, 2.5); }
    // doors you have walked through: both ends seen
    for (const pt of w.portals || []) {
      if (pt.id.endsWith('b')) continue;
      const ra = w.roomAt((pt.tx + 0.5) * TILE, (pt.ty - 1) * TILE), rb = w.roomAt((pt.to.tx + 0.5) * TILE, (pt.to.ty - 1) * TILE);
      if (zone) {
        // one area only: mark each door in it, and name where it leads once you have been there
        for (const [tx, ty, r0, r1] of [[pt.tx, pt.ty, ra, rb], [pt.to.tx, pt.to.ty, rb, ra]]) {
          if (!r0 || !shown(r0.id)) continue;
          const o0 = offR(r0), x = ox + (tx + 0.5 + o0.x) * TILE * sc, y = oy + (ty - 1 + o0.y) * TILE * scY;
          g.fillStyle = '#f4ead6'; g.fillRect(x - 3, y - 6, 6, 10);
          g.font = '700 9px PopT'; g.textAlign = 'center'; g.fillStyle = 'rgba(244,234,214,0.78)';
          g.fillText(r1 && seenRoom(r1.id) ? r1.name : 'DOOR', x, y - 10); g.textAlign = 'left';
        }
        continue;
      }
      if (!(ra && rb && shown(ra.id) && shown(rb.id))) continue;
      // v2.33: no line between the two ends: the areas touch on the map, so a small door mark at each end is enough
      const oa = offR(ra), ob = offR(rb), x1 = ox + (pt.tx + 0.5 + oa.x) * TILE * sc, y1 = oy + (pt.ty - 1 + oa.y) * TILE * scY, x2 = ox + (pt.to.tx + 0.5 + ob.x) * TILE * sc, y2 = oy + (pt.to.ty - 1 + ob.y) * TILE * scY;
      for (const [x, y] of [[x1, y1], [x2, y2]]) { g.fillStyle = '#f4ead6'; g.fillRect(x - 2, y - 4, 4, 7); }
      // the few doors whose two areas can't sit side by side (the city loops round) say where they go instead of a line
      { const A = { x: RX(ra), y: RY(ra), w: ra.w, h: ra.h }, B = { x: RX(rb), y: RY(rb), w: rb.w, h: rb.h };
        const tch = ((A.x + A.w === B.x || B.x + B.w === A.x) && Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y) > 0) || ((A.y + A.h === B.y || B.y + B.h === A.y) && Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x) > 0);
        if (!tch) { g.font = '700 8.5px PopT'; g.textAlign = 'center'; g.fillStyle = 'rgba(244,234,214,0.78)'; for (const [x, y, r1] of [[x1, y1, rb], [x2, y2, ra]]) label('to ' + r1.name.replace(/^Metro: /, '').split(' (')[0], x, y - 7, 'center'); g.textAlign = 'left'; } }
    }
    // extract points you have already found
    for (const e of R.exits || [R.exit]) {
      if (!shown((w.roomAt((e.gx + 0.5) * TILE, (e.gy + 0.5) * TILE) || {}).id)) continue;
      const eO = offP((e.gx + e.w / 2) * TILE, (e.gy + e.h - 0.5) * TILE), x = ox + (e.gx + e.w / 2 + eO.x) * TILE * sc, yb = oy + (e.gy + e.h + eO.y) * TILE * scY - 14;
      // v2.24: a bold exit badge instead of a word, so two extracts side by side never print over each other
      const col = R.exitOpen || R.free ? '#5dff7a' : 'rgba(244,234,214,0.45)', cy = yb + 4;
      if (R.exitOpen || R.free) { g.fillStyle = 'rgba(93,255,122,0.16)'; g.beginPath(); g.arc(x, cy, 11 + Math.sin(t * 4) * 1.5, 0, 7); g.fill(); }
      placed.push({ x: x - 9, y: cy - 9, w: 18, h: 18 });
      g.fillStyle = col; g.strokeStyle = '#07080b'; g.lineWidth = 1.5; g.beginPath(); g.rect(x - 7, cy - 7, 14, 14); g.fill(); g.stroke();
      g.fillStyle = '#07080b'; g.beginPath(); g.moveTo(x - 4, cy - 1.5); g.lineTo(x + 1, cy - 1.5); g.lineTo(x + 1, cy - 4.5); g.lineTo(x + 5, cy); g.lineTo(x + 1, cy + 4.5); g.lineTo(x + 1, cy + 1.5); g.lineTo(x - 4, cy + 1.5); g.closePath(); g.fill();
    }
    // v2.15: camps and hiding spots you have seen
    if (R.vault && R.seenVault) { const x = SX(R.vault.x, R.vault.y - 10), y = SY(R.vault.x, R.vault.y - 10) + 10 * scY - 6; g.fillStyle = R.vault.open ? '#5dff7a' : '#ffc83d'; g.strokeStyle = '#07080b'; g.lineWidth = 1.5; g.fillRect(x - 6, y - 6, 12, 12); g.strokeRect(x - 6, y - 6, 12, 12); g.fillStyle = '#07080b'; g.beginPath(); g.arc(x, y, 2.5, 0, 7); g.fill(); }
    if (R.tags && R.seenTag) { const got = (this.sv && this.sv.tags) || []; for (const T of R.tags) if (R.seenTag[T.id] || got.includes(T.id)) this.mapTag(g, SX(T.x, T.y), SY(T.x, T.y), got.includes(T.id)); }
    for (const c of R.camps || []) if (R.seenCamp && R.seenCamp[c.id]) this.mapCamp(g, SX(c.x, c.y - 10), SY(c.x, c.y - 10) + 10 * scY - 6, c.open);
    // v2.37: outposts always show on the map in the online city (so groups can plan)
    for (const o of R.outposts || []) { const ox = SX(o.x, o.y - 10), oy = SY(o.x, o.y - 10); g.fillStyle = o.taken ? '#5dff7a' : '#ffd97a'; g.beginPath(); g.moveTo(ox, oy - 7); g.lineTo(ox + 7, oy + 5); g.lineTo(ox - 7, oy + 5); g.closePath(); g.fill(); g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 1.5; g.stroke(); }
    for (const c of R.closets || []) if (R.seenHide && R.seenHide[c.id]) this.mapHide(g, SX(c.x, c.y - 10), SY(c.x, c.y - 10) + 10 * scY - 5, zone || V.z > 1.5 ? 1 : 0.7);
    // v2.15: repair spots in rooms you have seen, and parts you have spotted
    if (!R.free) {
      for (const sl of Object.values(R.slots)) {
        if (!shown((w.roomAt((sl.gx + 0.5) * TILE, (sl.gy + 0.5) * TILE) || {}).id)) continue;
        const sO = offP((sl.gx + sl.w / 2) * TILE, (sl.gy + 0.5) * TILE), x = ox + (sl.gx + sl.w / 2 + sO.x) * TILE * sc, y = oy + (sl.gy + sO.y) * TILE * scY - 4, done = sl.filled.length >= sl.needs.length;
        g.fillStyle = done ? '#5dff7a' : '#ffc83d'; g.beginPath(); g.moveTo(x - 4, y - 4); g.lineTo(x + 4, y - 4); g.lineTo(x + 4, y + 4); g.lineTo(x - 4, y + 4); g.closePath(); g.fill();
        g.font = '700 9px PopT'; g.fillStyle = done ? '#5dff7a' : '#ffe08a'; label(sl.label, x, y - 8, 'center');
      }
      for (const it of R.items) {
        if (it.carrier || !(R.seenIt && R.seenIt[it.id])) continue;
        const x = SX(it.x, it.y - 10), y = SY(it.x, it.y - 10) + 10 * scY - 3, pulse = 3 + Math.sin(t * 5) * 0.8;
        g.fillStyle = '#ffe08a'; g.beginPath(); g.arc(x, y, pulse, 0, 7); g.fill();
        g.font = '600 8.5px PopT'; g.textAlign = 'center'; g.fillStyle = 'rgba(255,224,138,0.9)'; g.fillText(ITEMS[it.kind] ? ITEMS[it.kind].name : '', x, y - 7); g.textAlign = 'left';
      }
    }
    // v2.24: your markers, numbered (they also show in the world and clear when you get there)
    for (const mk of R.marks || []) { if (game.muted && game.muted.has(mk.pid)) continue;
      const x = SX(mk.x, mk.y), y = SY(mk.x, mk.y), bob = Math.sin(t * 3 + mk.n) * 1.5, mine = (mk.pid ?? m.pid) === m.pid;
      g.fillStyle = mine ? 'rgba(255,111,181,0.2)' : 'rgba(127,227,255,0.2)'; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill();
      this.mapPin(g, x, y + bob, mk.n, 1, mine ? '#ff6fb5' : '#7fe3ff');
    }
    // v2.26: the supply drop shows on the map wherever it is, explored or not
    if (R.sdrop && !(R.sdrop.landed && R.caches[R.sdrop.cid] && R.caches[R.sdrop.cid].open)) { const x = SX(R.sdrop.x, R.sdrop.y - 10), y = SY(R.sdrop.x, R.sdrop.y - 10) + 10 * scY - 6, pul = 10 + Math.sin(t * 4) * 2; g.fillStyle = 'rgba(255,90,58,0.2)'; g.beginPath(); g.arc(x, y, pul, 0, 7); g.fill(); g.fillStyle = '#ff5a3a'; g.strokeStyle = '#07080b'; g.lineWidth = 1.5; g.fillRect(x - 5, y - 4, 10, 8); g.strokeRect(x - 5, y - 4, 10, 8); g.beginPath(); g.moveTo(x - 7, y - 7); g.quadraticCurveTo(x, y - 15, x + 7, y - 7); g.stroke(); g.font = '700 9px PopT'; g.fillStyle = '#ff9b85'; label('SUPPLY DROP', x, y - 14, 'center'); }
    // v2.26: pings from you and your team show on the map too
    for (const pg of game.pings || []) { const x = SX(pg.x, pg.y), y = SY(pg.x, pg.y), k = (pg.t * 1.5) % 1; g.strokeStyle = `rgba(255,236,140,${1 - k})`; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, 4 + k * 14, 0, 7); g.stroke(); }
    // squad and you
    for (const p of game.players.values()) if (p.seen && !p.dib && p.rm === 'round' && !p.out && (!zone || shown((w.roomAt(p.rx + p.w / 2, p.ry + p.h / 2) || {}).id))) {
      const x = SX(p.rx + p.w / 2, p.ry + p.h / 2), y = SY(p.rx + p.w / 2, p.ry + p.h / 2);
      g.fillStyle = '#7fe3ff'; g.beginPath(); g.moveTo(x, y - 5); g.lineTo(x + 5, y); g.lineTo(x, y + 5); g.lineTo(x - 5, y); g.closePath(); g.fill();
    }
    const b = m.body, px = SX(b.x + b.w / 2, b.y + b.h / 2), pyy = SY(b.x + b.w / 2, b.y + b.h / 2), f = b.facing || 1, ring = (t * 1.2) % 1;
    g.strokeStyle = `rgba(255,157,61,${1 - ring})`; g.lineWidth = 1.5; g.beginPath(); g.arc(px, pyy, 6 + ring * 18, 0, 7); g.stroke();
    // v2.33: no long lines across the map through you (fimi): just the marker
    g.fillStyle = '#ff9d3d'; g.beginPath(); g.moveTo(px + 8 * f, pyy); g.lineTo(px - 5 * f, pyy - 6); g.lineTo(px - 2 * f, pyy); g.lineTo(px - 5 * f, pyy + 6); g.closePath(); g.fill();
    g.restore();
    // top strip
    g.textAlign = 'left'; g.font = '700 10px PopT'; g.fillStyle = 'rgba(244,234,214,0.78)';
    g.fillText(this.touch ? 'Pinch to zoom · drag to move · tap to mark (up to ' + MAX_MARKS + ')' : 'Scroll or +/- to zoom · drag or arrows to move · click or Space to mark (up to ' + MAX_MARKS + ')', ax, 24);
    g.textAlign = 'right'; g.fillText(this.touch ? (game.mapZoom ? 'Map button: close the map' : 'Map button: zoom in on your area') : (game.mapZoom ? 'Tab or Esc: close the map' : 'Tab: zoom in on your area · Esc: close'), VW - 24, 24);
    // the middle of the view, where Space drops a marker
    if (!this.touch) { const cx = ax + aw / 2, cy = ay + ah / 2; g.strokeStyle = 'rgba(255,111,181,0.4)'; g.lineWidth = 1; g.beginPath(); g.moveTo(cx - 7, cy); g.lineTo(cx - 3, cy); g.moveTo(cx + 3, cy); g.lineTo(cx + 7, cy); g.moveTo(cx, cy - 7); g.lineTo(cx, cy - 3); g.moveTo(cx, cy + 3); g.lineTo(cx, cy + 7); g.stroke(); }
    // zoom level, bottom right of the map
    { const zi = Math.round(V.tz * 10) / 10; g.font = '700 10px PopT'; g.fillStyle = 'rgba(244,234,214,0.78)'; g.fillText(`ZOOM ${zi}x` + ((R.marks || []).length ? `   MARKERS ${(R.marks || []).length}/${MAX_MARKS}  (Backspace clears)` : ''), VW - 24, VH - 14); }
    g.restore();
  }

  drawMap(g, game) {
    if (game.scene === 'round' && game.R) return this.drawRaidMap(g, game);
    const w = game.world, R = game.R, t = this.t;
    g.save();
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#0b0712'; g.fillRect(0, 0, VW, VH);
    // header card
    this.card(g, 24, 16, VW - 48, 44, '#ff9d3d');
    g.font = '700 20px Cond'; g.fillStyle = '#ff9d3d'; g.fillText('MAP', 40, 46);
    const mapTitle = game.scene === 'hq' ? 'MY HQ' : R ? R.ch.place : 'ENLINEMENT CITY';
    g.fillStyle = '#f4ead6'; g.fillText(mapTitle, 98, 46);
    if (game.scene === 'round' && R) {
      const here = w.roomAt(game.me.body.x + 10, game.me.body.y + 20);
      let tx = 98 + g.measureText(mapTitle).width + 16;
      tx += this.tag(g, R.free ? 'Free Roam' : `Chapter ${R.ch.n}: ${R.ch.title}`, tx, 29, R.free ? '#c79bff' : '#ffc83d') + 8;
      if (here) this.tag(g, 'You: ' + here.name, tx, 29, '#ff9d3d');
      const seenN = w.rooms.filter((r) => this.sv.rooms.includes(r.id)).length;
      g.font = '700 12.5px PopT'; g.fillStyle = 'rgba(244,234,214,0.6)'; g.textAlign = 'right';
      g.fillText(`${seenN} / ${w.rooms.length} AREAS FOUND`, VW - 40, 43); g.textAlign = 'left';
    }
    {
      g.font = '700 13px Cond'; g.fillStyle = '#ff9d3d'; g.fillText('STATIONS', 60, 104);
      const lines = [['MISSION DOOR', 'Start the round', '#5dff7a'], ['MAP TABLE', 'Pick the chapter', '#ffc83d'], ['RADIO', 'Bot or player Enforcer', '#7fe3ff'], ['WARDROBE', 'Change your look', '#c79bff'], ['STASH CHEST', 'All your gear', '#ff9d3d'], ['COMIC WALL', 'Pages you found', '#ff9d3d'], ['TRADER ROW', 'Rescued dealers trade here', '#e6b8ff']];
      lines.forEach(([a, d, c], i) => {
        const y = 112 + i * 40;
        this.card(g, 60, y, 470, 36, c);
        g.font = '700 14px Cond'; g.fillStyle = c; g.fillText(a, 78, y + 24);
        g.font = '600 14px PopT'; g.fillStyle = 'rgba(244,234,214,0.72)'; g.fillText(d, 250, y + 23);
      });
      g.font = '600 14px PopT'; g.fillStyle = 'rgba(244,234,214,0.78)'; g.fillText('Walk up to a station and press E (or tap USE).', 60, 446);
    }
    g.font = '700 12px PopT'; g.fillStyle = 'rgba(244,234,214,0.74)'; g.textAlign = 'right'; g.fillText(this.touch ? 'TAP MAP TO CLOSE' : 'TAB  CLOSE', VW - 30, VH - 28);
    g.restore();
  }

  // ------------------------------------------------------------ chapter intro card
  drawIntro(g, game) {
    const R = game.R, k = R.introT;
    // v2.33: work out the Tab map's layout while the chapter card is up, so opening the map never stalls
    if (game.world && !game.world._mapLay && k < 3.6) this.mapLayout(game.world);
    const el = 4.2 - k;
    const a = k > 3.9 ? el / 0.3 : k < 0.5 ? k / 0.5 : 1;
    const sc = el < 0.35 ? 1.12 - el * 0.34 : 1;
    g.save(); g.globalAlpha = Math.max(0, Math.min(1, a));
    g.fillStyle = 'rgba(6,3,12,0.8)'; g.fillRect(0, 0, VW, VH);
    const w = 720, h = 288, x = VW / 2 - w / 2, y = 126;
    g.translate(VW / 2, y + h / 2); g.scale(sc, sc); g.translate(-VW / 2, -(y + h / 2));
    const acc = game.me.isDiboy ? '#ff6a5e' : R.free ? '#c79bff' : '#ffc83d';
    this.card(g, x, y, w, h, acc, { r: 16 });
    g.textBaseline = 'alphabetic';
    // chapter number column
    g.font = '700 12px PopT'; g.fillStyle = 'rgba(244,234,214,0.74)'; g.fillText(R.free ? 'MODE' : 'CHAPTER', x + 30, y + 46);
    g.font = '700 85px Cond'; g.fillStyle = acc; g.shadowColor = acc; g.shadowBlur = 24;
    g.fillText(R.free ? 'FR' : String(R.ch.n).padStart(2, '0'), x + 22, y + 150); g.shadowBlur = 0;
    g.font = '700 11.5px PopT'; g.fillStyle = 'rgba(244,234,214,0.72)';
    g.fillText(R.ch.place.slice(0, 24), x + 30, y + h - 28);
    g.fillStyle = 'rgba(255,240,207,0.08)'; g.fillRect(x + 176, y + 26, 1, h - 52);
    // title and briefing
    g.font = '700 31px Cond'; g.fillStyle = '#f4ead6';
    let ttl = R.ch.title; while (ttl.length > 4 && g.measureText(ttl).width > w - 230) ttl = ttl.slice(0, -2) + '…';
    g.fillText(ttl, x + 200, y + 64);
    this.tag(g, 'Briefing', x + 200, y + 78, acc);
    g.font = '600 16.5px PopT'; g.fillStyle = 'rgba(244,234,214,0.8)';
    R.ch.intro.forEach((l, i) => g.fillText(l, x + 200, y + 132 + i * 28));
    const who = game.me.isDiboy ? 'YOU ARE THE ENFORCER THIS ROUND' : (game.me.out ? 'YOU JOINED MID-ROUND: WATCH AND GET READY' : R.free ? 'LOOT. LEVEL UP. EXTRACT.' : 'FIND THE PARTS. EXTRACT.');
    g.font = '700 11px Cond'; const ww = g.measureText(who).width + 28;
    g.fillStyle = acc; this.rr(g, x + w - ww - 22, y + h - 46, ww, 28, 14); g.fill();
    g.fillStyle = '#0e0916'; g.fillText(who, x + w - ww - 8, y + h - 27);
    g.restore();
  }
}
