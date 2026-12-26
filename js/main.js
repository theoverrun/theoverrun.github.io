// The Overrun — boot, screen fitting, the game loop and switching between solo and online play.
import './textcase.js';
import { VIEW_W, VIEW_H, VERSION, CITY_OPEN, CITY_SLOTS } from './config.js';
import { load, save, startTabGuard } from './save.js';
import { Input, buildTouchUI } from './input.js';
import { startPresence, onOnline } from './presence.js';
import { Game, EMOTES } from './game.js';
import { Renderer } from './render.js';
import { bindMapView } from './mapview.js';
import { UI } from './ui.js';
import { SoloNet, PeerNet, quickPlay } from './net.js';
import { initAudio, setVolumes, startMusic, sfx } from './audio.js';

const sv = load();
const canvas = document.getElementById('game');
const stage = document.getElementById('stage');
const uiRoot = document.getElementById('ui');
canvas.width = VIEW_W; canvas.height = VIEW_H;

const input = new Input();
input.attach(window);
input.bindCanvas(canvas);
bindMapView(canvas, () => game);
let touchWrap = null;
const COARSE = !!(typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

let game = null;
let net = null;
let busy = false;
const renderer = new Renderer(canvas, sv);

const app = {
  sv,
  game: () => game,
  unlockAudio() { initAudio(); setVolumes(sv.settings.sfx, sv.settings.music); startMusic(); },
  startSolo() { start(new SoloNet()); },
  // v2.15: Deploy goes straight into the next chapter (the HQ still opens first for anyone who hasn't done the tutorial)
  deploy() { start(new SoloNet()); setTimeout(() => { if (game && game.net.isHost && game.scene === 'hq' && !game.tut && sv.tutorialDone) game.hostStartRound(); }, 450); },
  startFree() { start(new SoloNet()); setTimeout(() => { if (game && game.net.isHost && game.scene === 'hq') { game.setLobby({ chapter: 5 }); game.hostStartRound(); } }, 450); },
  // v2.37: every online way to play needs a name of your own first (asked once, saved on this device)
  quickPlay(status) { ui.requireName(() => this._quickPlay(status)); },
  createRoom(status) { ui.requireName(() => this._createRoom(status)); },
  joinRoom(code, status) { ui.requireName(() => this._joinRoom(code, status)); },
  // v2.37: the online Free Roam city. Closed until fimi opens it; tests can open it on a test page, never on the real site.
  cityOpen() { return CITY_OPEN || (typeof window !== 'undefined' && !!window.__overrunCity && !!window.location && window.location.hostname !== 'theoverrun.github.io'); },
  startCity(status) {
    if (!this.cityOpen()) { this.startFree(); return; }
    ui.requireName(async () => {
      if (busy) return; busy = true;
      try {
        const n = await quickPlay(status, { prefix: 'city-', slots: CITY_SLOTS, what: 'city', city: true });
        status(''); start(n);
        if (n.isHost) setTimeout(() => { if (game && game.net === n && game.scene === 'hq') { game.setLobby({ chapter: 5, city: 1 }); game.hostStartRound(); } }, 450);
      } catch (e) { status(netError(e, 'city')); }
      busy = false;
    });
  },
  async _quickPlay(status) {
    if (busy) return; busy = true;
    try { const n = await quickPlay(status); status(''); start(n); }
    catch (e) { status(netError(e)); }
    busy = false;
  },
  async _createRoom(status) {
    if (busy) return; busy = true;
    status('Making a room...');
    for (let i = 0; i < 4; i++) {
      const code = makeCode();
      const n = new PeerNet();
      try { await n.host(code.toLowerCase()); n.code = code; status(''); start(n); busy = false; return; }
      catch (e) { n.close(); if (e !== 'unavailable-id') { status(netError(e)); busy = false; return; } }
    }
    status('Could not make a room. Try again.');
    busy = false;
  },
  async _joinRoom(code, status) {
    if (busy) return; busy = true;
    status(`Joining ${code}...`);
    const n = new PeerNet();
    try { await n.join(code.toLowerCase()); n.code = code; status(''); start(n); }
    catch (e) { n.close(); status(e === 'unavailable' ? `No room called ${code}. Check the code with the host.` : netError(e)); }
    busy = false;
  },
  leave() {
    if (net) net.close();
    start(new SoloNet(), true);
    ui.showMenu(false);
  },
  applyTouch,
};

function netError(e, what) {
  if (what === 'city' && e === 'nolobby') return 'Every online city is full right now. Try again soon, or play Free Roam solo from the Map Table.';
  if (what === 'city' && e === 'norelay') return 'The online city only connects through our safe relay, and it can\'t be reached right now. Play solo for now.';
  if (e === 'nopeer') return 'Online play could not load. Check your internet and refresh.';
  if (e === 'timeout' || e === 'network' || e === 'server-error' || e === 'socket-error') return 'Could not reach the lobby server. Your school network might block it. Solo still works!';
  if (e === 'browser-incompatible') return 'This browser cannot do online play. Try Chrome.';
  if (e === 'nolobby') return 'All Quick Play lobbies are full. Make a room instead!';
  if (e === 'norelay') return 'Quick Play only connects through our safe relay, and it can\'t be reached right now. Play solo, or make a room code for friends.';
  return 'Something went wrong connecting. Try again.';
}
function makeCode() {
  const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 4; i++) s += A[Math.floor(Math.random() * A.length)];
  return s;
}

const ui = new UI(uiRoot, app);
input.typing = () => ui.typing;
input.tabUI = () => ui.screen !== null || ui.stack.length > 0;

// The HQ runs behind the menus, so the title and menu always have a living scene behind them.
function start(n, background = false) {
  if (net && net !== n) { try { net.close(); } catch (e) {} }
  net = n;
  game = new Game({ net, save: sv, input, ui });
  if (!background) ui.enterGame();
  ui.refreshChip();
}

function applyTouch() {
  const s = sv.settings.touch;
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const show = s === 'on' || (s === 'auto' && (coarse || input.usingTouch));
  if (show && !touchWrap) {
    touchWrap = buildTouchUI(stage, input); touchUse = null;
    const eb = touchWrap.querySelector('#tb-emote');
    if (eb) eb.addEventListener('click', (e) => { e.preventDefault(); ui.emotePicker(EMOTES, (i) => { input.setTouch('e' + (i + 1), true); setTimeout(() => input.setTouch('e' + (i + 1), false), 120); }); });
  }
  if (touchWrap) touchWrap.classList.toggle('hidden', !show || ui.screen !== null);
}
window.addEventListener('touchstart', () => { if (!input.usingTouch) { input.usingTouch = true; applyTouch(); } }, { passive: true });

// Fit the 16:9 stage into the window.
function fit() {
  if (!stage) return;
  const w = window.innerWidth || VIEW_W, h = window.innerHeight || VIEW_H;
  const s = Math.min(w / VIEW_W, h / VIEW_H) || 1;
  stage.style.width = Math.floor(VIEW_W * s) + 'px';
  stage.style.height = Math.floor(VIEW_H * s) + 'px';
  stage.style.setProperty('--s', s.toFixed(3));
  // (v2.12: the UI scale setting sizes the HUD drawn on the game canvas; the menus keep their layout)
  // v2.12.1: full-page menus cover the whole window, not just the 16:9 game area, so nothing is cut off
  // or left as empty bands on screens with another shape (many Chromebooks)
  const ox = (w - Math.floor(VIEW_W * s)) / 2 / s, oy = (h - Math.floor(VIEW_H * s)) / 2 / s;
  stage.style.setProperty('--ox', ox.toFixed(2)); stage.style.setProperty('--oy', oy.toFixed(2));
  stage.style.setProperty('--vw', (w / s).toFixed(2)); stage.style.setProperty('--vh', (h / s).toFixed(2));
}
app.fit = fit;
window.addEventListener('resize', fit);
fit();

// v2.52: upright phones get a clear turn card instead of a tiny stage hidden under the thumb buttons
const rotEl = document.getElementById('rotate');
const rotMq = typeof window.matchMedia === 'function' ? window.matchMedia('(orientation: portrait)') : null;
function applyRotate() {
  if (!rotEl) return;
  const portrait = rotMq ? rotMq.matches : window.innerHeight >= window.innerWidth;
  const on = COARSE && portrait;
  if (rotEl.hidden === !on) return;
  rotEl.hidden = !on;
  // upright in a solo raid: pause it, so nothing catches you while the screen is covered
  if (on && game && game.isSolo() && game.scene === 'round' && !game.paused && !ui.modalOpen() && !ui.csOn) { try { ui.pause(); } catch (e) { /* title or menu */ } }
}
window.addEventListener('resize', applyRotate);
window.addEventListener('orientationchange', applyRotate);
if (rotMq) { if (rotMq.addEventListener) rotMq.addEventListener('change', applyRotate); else if (rotMq.addListener) rotMq.addListener(applyRotate); }

// Loop: fixed-ish steps so physics stays steady on slow laptops.
let last = performance.now(), acc = 0, csSkip = 0;
const STEP = 1 / 60;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000; last = now;
  if (dt > 0.25) dt = 0.25;
  acc += dt;
  let n = 0;
  try {
    if (game) {
      while (acc >= STEP && n < 4) { game.update(STEP); acc -= STEP; n++; }
      if (n === 4) acc = 0;
    } else {
      acc = 0;
    }
    renderer.menuUp = !!(ui && ui.screen !== null);
    // v2.35: the HUD switches to its touch layout whenever the touch buttons are on (this was never set before)
    // overnight: one touch check for the HUD and the touch buttons, so a coarse-pointer device shows them together
    const touchOn = sv.settings.touch === 'on' || (sv.settings.touch === 'auto' && (input.usingTouch || COARSE));
    renderer.touch = touchOn;
    { const tc = !!renderer.touch; if (tc !== document.body.classList.contains('tdev')) document.body.classList.toggle('tdev', tc); } // v2.36: menus hide key hints on touch screens
    // v2.30: a cutscene covers the whole game, so the game behind it is only redrawn now and then
    // (it still is, so the picture is fresh when the cutscene fades out)
    csSkip = (ui && ui.csOn) ? (csSkip + 1) % 6 : 0;
    if (!csSkip && game) renderer.draw(game, dt);
  } catch (e) {
    console.error(e);
  }
  // v2.35: the touch buttons step aside for cutscenes, the pause menu and other panels, and only show what you can use
  if (touchWrap) {
    touchWrap.classList.toggle('hidden', ui.modalOpen() || !(sv.settings.touch === 'on' || (sv.settings.touch === 'auto' && (input.usingTouch || COARSE))));
    const m = game && game.me, ab = (m && m.abil) || {}, gun = m && m.look && m.look.gun;
    const want = { 'tb-dash': !!ab.dash, 'tb-rope': !!ab.grapple, 'tb-shoot': !!gun && gun !== 'none' && !(m && m.isDiboy) };
    for (const id in want) { const b = touchWrap._b || (touchWrap._b = {}); const el = b[id] || (b[id] = touchWrap.querySelector('#' + id)); if (el && el.classList.contains('hidden') === want[id]) el.classList.toggle('hidden', !want[id]); }
  }
  if (ui.screen === null) ui.refreshChipThrottled && ui.refreshChipThrottled(now);
  // touch: the USE button says what it will do right now
  if (touchWrap && game) {
    // v2.15: every kind of prompt has its own word, in normal case
    const h = game.hint, lab = !h ? 'Use' : ({ cache: 'Search', gsearch: 'Search', portal: 'Door', closet: 'Hide', item: 'Take', station: 'Use', revive: 'Help', keypad: 'Code', note: 'Read', fgone: 'Read', door: h.ok ? 'Unlock' : 'Use', slot: h.ok ? 'Put' : 'Use', cage: 'Open', ckey: 'Take', pris: 'Talk', hqp: 'Talk', friend: 'Free', ffree: 'Free', dealer: 'Free', packer: 'Talk', tag: 'Tag', spar: 'Spar', vsw: 'Turn' })[h.kind] || 'Use';
    const ub = touchUse || (touchUse = touchWrap.querySelector('button[data-a="use"]'));
    if (ub && ub.textContent !== lab) { ub.textContent = lab; ub.classList.toggle('hot', lab !== 'Use'); }
  }
}
let touchUse = null;

document.addEventListener('visibilitychange', () => { if (document.hidden && game && game.isSolo() && ui.screen === null && !ui.stack.length) ui.pause(); });
window.addEventListener('beforeunload', () => { save(); if (net) net.close(); });

start(new SoloNet(), true);
ui.showTitle();
// v2.35: only one tab saves at a time (the newest); an older tab says so instead of saving over your progress
startTabGuard(() => {
  try { if (game && game.isSolo() && ui.screen === null && !ui.stack.length) ui.pause(); } catch (e) { /* menu */ }
  const n = document.createElement('div'); n.className = 'tabnote';
  n.innerHTML = '<b>The Overrun is open in another tab</b><span>This tab has stopped saving, so nothing you did gets mixed up. Play in the other tab, or reload this one to play here.</span>';
  const r = document.createElement('button'); r.type = 'button'; r.textContent = 'Reload here'; r.onclick = () => location.reload(); n.appendChild(r);
  document.body.appendChild(n);
}, () => { try { if (ui.screen === 'menu') ui.showMenu(false); } catch (e) { /* title */ } });
applyTouch();
applyRotate();
requestAnimationFrame((t) => { last = t; requestAnimationFrame(frame); });
// v2.39: like Hoop Havoc, the game checks now and then for a newer version and asks you to update. It only asks on
// the home page: never in a raid, a cutscene, a menu or an online room, so a reload never loses a raid.
(function updateNudge() {
  const EVERY = 120e3, SNOOZE = 10 * 60e3;
  let newV = null, last = 0, snoozeTo = 0, busy = false;
  const cmp = (a, b) => { const A = String(a).split('.').map(Number), B = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { const d = (A[i] || 0) - (B[i] || 0); if (d) return d; } return 0; };
  async function check() {
    if (busy || newV || (typeof navigator !== 'undefined' && navigator.onLine === false) || typeof fetch !== 'function') return;
    busy = true; last = Date.now();
    try {
      const r = await fetch('js/config.js?uv=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) return;
      const m = /export const VERSION = '([0-9.]+)'/.exec(await r.text());
      if (m && cmp(m[1], VERSION) > 0) { newV = m[1]; maybeShow(); }
    } catch (e) { /* offline: try later */ } finally { busy = false; }
  }
  const atHome = () => ui.screen === 'menu' && !ui.stack.length && !ui.csOn && !ui.typing && !(game && game.scene === 'round') && !(net && net.online);
  function maybeShow() {
    const el0 = document.getElementById('updnudge');
    if (el0 && !atHome()) { el0.remove(); return; }
    if (!newV || Date.now() < snoozeTo || !atHome() || el0) return;
    const el = document.createElement('div'); el.id = 'updnudge'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'false'); el.setAttribute('aria-labelledby', 'updnudgeT');
    el.innerHTML = `<div class="un"><span class="unb">Update available</span><h3 id="updnudgeT">The Overrun v${newV} is out</h3><p>You're on v${VERSION}. Reload to get the latest fixes and features. Your progress is saved.</p><div class="unr"><button type="button" class="ungo"><b>Update now</b></button><button type="button" class="unlater">Later</button></div></div>`;
    el.querySelector('.ungo').onclick = async (e) => {
      const b = e.currentTarget; b.disabled = true; b.querySelector('b').textContent = 'Updating...';
      try { save(); } catch (x) { /* storage */ }
      try { await fetch(location.href.split('#')[0].split('?')[0], { cache: 'reload' }); } catch (x) { /* offline */ }
      location.reload();
    };
    el.querySelector('.unlater').onclick = () => { snoozeTo = Date.now() + SNOOZE; el.remove(); };
    (document.getElementById('stage') || document.body).appendChild(el);
    sfx && sfx('uiOpen');
  }
  setInterval(() => { if (document.visibilityState === 'visible' && Date.now() - last >= EVERY) check(); maybeShow(); }, 3000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - last > 20e3) check(); });
  setTimeout(check, 8000);
  window.__overrunUpdate = { check, fake: (v) => { newV = v; snoozeTo = 0; maybeShow(); } };
})();
window.__overrun = { version: VERSION, get game() { return game; }, ui, input, renderer };
// v2.15: join the players-online count once the page has loaded (PeerJS loads with defer)
onOnline((n) => { const e = document.getElementById('honline-n'); if (e) e.textContent = String(n); const pill = document.getElementById('honline'); if (pill) pill.classList.remove('hidden'); });
{ const go = () => setTimeout(() => { try { startPresence(); } catch (e) { /* offline */ } }, 1500); if (document.readyState === 'complete') go(); else window.addEventListener('load', go); }
