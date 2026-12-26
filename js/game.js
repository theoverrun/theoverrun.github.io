// The Overrun — game state, rules, host authority, enemies and the local player.
import { raidRep, addRep, ensureRep, rankIndex, RANK_MAX } from './ranks.js';
import { TILE, PLAYER_W, PLAYER_H, PHYS, MAX_PLAYERS, VERSION, VIEW_W, VIEW_H, ZOOM, diffOf } from './config.js';
import { World, T_SOLID, T_ONEWAY, T_SPIKE } from './world.js';
import { makeBody, stepBody, groundCheck, overlapsSolid } from './physics.js';
import { CHAPTERS, ITEMS, ABILITIES, abilitiesFor, FREE_ROAM, PAGE_SPOT } from './chapters.js';
import { mulberry32, clamp, dist, aabb, cleanName, nameProblem, uniqueName } from './util.js';
import { sfx, setChase, setMusic } from './audio.js';
import { save, charDef, storyLook, forfeitRaid, settlePend } from './save.js';
import { kitOf, kitItem, KIT, rollLoot, rarityOf, SALVAGE, gadgetBase, stashFull, stashCap, stashUsed, STASH_PACK, STASH_PACKS_MAX, bagSize } from './kit.js';
import { DEALERS, dealerForChapter, dealerById, PRISONERS, PRISON_LINES } from './dealers.js';
import { CHAT, CHAT_MAX } from './chatter.js';
import { LINES, line } from './lines.js';
import { GUIDE, GOAL, guideText } from './guide.js';

// v2.45: how long a spoken line stays on screen. Speech bubbles and bottom captions use this same rule.
export const talkLife = (text, base = 2.2) => Math.max(base, 1.3 + String(text).length * 0.045);

// v2.43: the tutorial opens on what raids are for (the same sentence as the Guide)
const GOAL_TUT = 'Sneak into a Korp zone, grab what you can, free who you can, and get out alive. What you carry out builds your camp.';
const ENF = { w: 28, h: 58, chase: 214, patrol: 132, sight: 11 * TILE, near: 3.5 * TILE };
const SNAP_RATE = 1 / 15;
// the tutorial's steps: what to do, and a line on why it matters in a raid
// v2.19: the tutorial now covers what raids actually ask of you (crouch, charged swings, the sidearm, food,
// lasers, hiding and prisoners). Each step has a keyboard line and a touch line.
export const TUTORIAL = [
  { k: 'read', title: 'Your goal', text: GOAL_TUT, why: 'Every raid works this way. The Guide in the pause menu explains every move and danger.' },
  { k: 'move', title: 'Move', text: 'Walk with A and D, or the arrow keys.', touch: 'Push the stick left or right to walk.', why: 'Keep moving and you build up a little extra speed.' },
  { k: 'jump', title: 'Jump', text: 'Jump twice with Space or W.', touch: 'Tap Jump twice.', why: 'Hold it longer to jump higher. You still get a jump just after running off a ledge.' },
  { k: 'crouch', title: 'Crouch', text: 'Hold S or the down arrow for a second.', touch: 'Hold the stick down for a second.', why: 'Crouched, soldiers have to be much closer to see you, and you fit under high lasers. It also scrapes off a Tick.' },
  { k: 'swing', title: 'Swing', text: 'Swing your weapon twice with J.', touch: 'Tap Hit twice.', why: 'A hit from behind, before a soldier sees you, knocks him out in one.' },
  { k: 'charge', title: 'Finisher', text: 'Swing three times in a row. With a heavy weapon, hold J until the ring over your head fills, then let go.', touch: 'Tap Hit three times in a row. With a heavy weapon, hold Hit until the ring fills, then let go.', why: 'A finisher (the third swing, or a charged heavy swing) knocks soldiers further back and dazes them.' },
  { k: 'shoot', title: 'Sidearm', text: 'Shoot your sidearm with H or the right mouse button.', touch: 'Tap Shoot.', why: 'It aims itself at the nearest enemy in front of you. Hold up to fire straight up.' },
  { k: 'toss', title: 'Throw scrap', text: 'Press T to throw a piece of scrap. Hold T longer to throw it further.', touch: 'Tap Throw. Hold it to throw further.', why: 'The noise pulls soldiers and the Enforcer away. In a raid each throw costs 10 scrap.' },
  { k: 'gadget', title: 'Gadget', text: 'Press G to use your gadget.', touch: 'Tap Gadget.', why: 'Grenades hit everyone in the blast. Foods are gadgets too: using one gives you hearts back.' },
  { k: 'read', title: 'Lasers', text: 'Red beams set off an alarm. Jump the low ones and crouch under the high ones.', why: 'You can also smash a laser post with your weapon.' },
  { k: 'read', title: 'Hiding', text: 'Hide in a dumpster, wardrobe or shed. Anyone who sees you get in will pull you out.', touch: 'Hide in a dumpster, wardrobe or shed. Anyone who sees you get in will pull you out.', why: 'Walking does not bring you out. Throw a lure out to one side to pull them away, then press E to get out.' },
  { k: 'read', title: 'Prisoners', text: 'One guard carries the cage key. Knock the guards out and search them (hold E) to find it. People you free head for the exit and hide.', why: 'Give them scrap and they build a camouflage cover there that soldiers walk past.' },
  { k: 'read', title: 'Raid', text: 'Find the parts on your list, bring them where they go, then reach the way out.', why: 'Tab opens the map and M your inventory. Pick a difficulty on the home screen, then take the mission door.' },
];
export const EMOTES = ['GG!', 'Nice!', "C'MON!", "Get 'em!", 'AY!', 'WHOO!', 'Over here!', 'Wait for me!', 'Hide!', 'Follow me!', 'Need help!', 'Thanks!']; // v2.26: six callouts for teamwork

let projId = 1;
export const LURE_COST = 10;

// the racket's hit box: a side swing in front, an up swing overhead, a down swing below (pogo)
export function swingBox(b, f, dir, big = 1, fin = false) {
  const cx = b.x + b.w / 2;
  if (dir === 'up') return { x: cx - 32 * big, y: b.y - 54 * big, w: 64 * big, h: 62 * big };
  if (dir === 'down') return { x: cx - 28 * big, y: b.y + b.h - 8, w: 56 * big, h: 56 * big };
  const reach = 46 * big * (fin ? 1.3 : 1);
  return { x: f > 0 ? b.x + b.w - 4 : b.x - reach + 4, y: b.y - 8, w: reach, h: 58 };
}

// HQ stations (tile x positions on the HQ floor, row 15)
export const HQ_STATIONS = [
  { id: 'wardrobe', x: 8, w: 3, label: 'Wardrobe' },
  { id: 'pages', x: 13, w: 3, label: 'Comic Wall' },
  { id: 'table', x: 18, w: 3, label: 'Map Table: pick a chapter and difficulty' },
  { id: 'radio', x: 23, w: 2, label: 'Radio: pick the mode' },
  { id: 'locker', x: 27, w: 3, label: 'E: open your stash chest (all your gear)' },
  { id: 'trader-weapons', x: 41, w: 3, label: 'Weapons stall', dealer: 'weapons' },
  { id: 'trader-armour', x: 44, w: 3, label: 'Armour stall', dealer: 'armour' },
  { id: 'trader-gadgets', x: 47, w: 3, label: 'Gadget stall', dealer: 'gadgets' },
  { id: 'trader-decor', x: 50, w: 3, label: 'Decor stall', dealer: 'decor' },
  // v2.33: the camp got bigger: Rescue Row runs from the old mission door spot to the new one at the far end
  { id: 'board', x: 62, w: 3, label: 'Camp board' },
  { id: 'door', x: 91, w: 3, label: 'E: go through the mission door' },
];
// v2.33: what the people you rescue do for the camp while you are out on a raid, and the camp's value and level.
// Each rescued person has a job, given in turn: scavenger, scout, medic, tinkerer.
export const CAMP_ROLES = ['scavenger', 'scout', 'medic', 'tinkerer'];
export const ROLE_NAME = { scavenger: 'Scavenger', scout: 'Scout', medic: 'Medic', tinkerer: 'Tinkerer' };
export const campRole = (i) => CAMP_ROLES[i % CAMP_ROLES.length];
// value: 1 for each person rescued, 2 for each trader, 3 each for Stan and Chloe
// v2.34: Chloe waits to be found in Chapter 3 every time, like Stan in Chapter 2. Set false to have her start with you there once she has joined
export const FRIEND_FIND_FIRST = true;
// v2.34: how long the loot pop-up stays (it slides in from the right and out again)
export const lootLife = (L) => (L.instant ? 2.7 : 2.8) + L.rows.length * 0.45;
// v2.34: drone backup. Calls take longer once the Enforcer is out, wait longer between calls, and bring baby drones
export const BACKUP = { slow: 0.55, cool: 30, calls: 2 };
// a baby has 0.75 of a drone's health, rounded so it really is fewer hits wherever it can be (2 -> 1, 5 -> 4, 6 -> 4, 10 -> 7)
export function babyHp(hp) { return Math.max(1, Math.ceil(hp * 0.75 - 0.5)); }
// v2.34: Stan's slingshot and Chloe's dart blower: slow enough that they help without clearing the sky for you
// v2.34: a shot only goes when nothing solid is in the way (the same test a flying shot uses)
export function shotClear(w, x1, y1, x2, y2) { const n = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 8); for (let i = 1; i < n; i++) { const x = x1 + (x2 - x1) * i / n, y = y1 + (y2 - y1) * i / n; if (w.solidAt(Math.floor(x / TILE), Math.floor(y / TILE))) return false; } return true; }
export const FRIEND_GUN = { range: 11 * 32, dmg: 1, stan: { cd: 3.2, spd: 700, spread: 0.08, gun: 'sling' }, chloe: { cd: 2.6, spd: 760, spread: 0.07, gun: 'dart' } };
export function campValue(sv) { return (sv.prisoners || []).length + 2 * (sv.dealers || []).length + 3 * (sv.friends || []).length; }
export const CAMP_LEVELS = [
  { v: 0, text: 'People you rescue live here' },
  { v: 3, text: 'Scavengers bring back scrap after each raid' },
  { v: 7, text: 'Scouts sometimes bring back gear' },
  { v: 12, text: 'Medics patch you up: start each raid with 1 extra heart' },
  { v: 18, text: 'Tinkerers fix up the stalls: traders are 10% cheaper' },
  { v: 26, text: 'Tinkerers again: traders are 20% cheaper' },
];
export function campLevel(sv) { const v = campValue(sv); let L = 1; CAMP_LEVELS.forEach((q, i) => { if (v >= q.v) L = i + 1; }); return L; }
export function campCount(sv, role) { return (sv.prisoners || []).filter((pp, i) => campRole(i) === role).length; }
export function campDiscount(sv) { const L = campLevel(sv), t = campCount(sv, 'tinkerer'); return t ? (L >= 6 ? 0.2 : L >= 5 ? 0.1 : 0) : 0; }
export function campHearts(sv) { return campLevel(sv) >= 4 && campCount(sv, 'medic') ? 1 : 0; }
// v2.15: what the people you rescued do around the camp. Each one has a spot and something to do: warming up by a
// fire barrel, sorting supplies, sleeping by a tent, keeping watch at the fence, pacing, or chatting with a neighbour.
const HQ_FOLK = [
  { x: 5.6, a: 'fire', f: 1 }, { x: 7.7, a: 'fire', f: -1 }, { x: 2.7, a: 'sleep', f: 1 }, { x: 12.2, a: 'pace', span: 2.4 },
  { x: 19.6, a: 'sort', f: 1 }, { x: 24.8, a: 'fire', f: 1 }, { x: 22.0, a: 'chat', f: 1 }, { x: 23.2, a: 'chat', f: -1 },
  { x: 38.6, a: 'fire', f: 1 }, { x: 33.6, a: 'watch', f: 1 }, { x: 15.6, a: 'pace', span: 3.2 }, { x: 40.6, a: 'fire', f: -1 },
  // v2.33: Rescue Row, room for everyone (24 people)
  { x: 65.8, a: 'sort', f: -1 }, { x: 66.6, a: 'chat', f: 1 }, { x: 67.8, a: 'chat', f: -1 }, { x: 70.2, a: 'sleep', f: 1 },
  { x: 72.6, a: 'fire', f: 1 }, { x: 74.6, a: 'fire', f: -1 }, { x: 76.8, a: 'sort', f: 1 }, { x: 78.6, a: 'pace', span: 2.6 },
  { x: 81.0, a: 'watch', f: 1 }, { x: 83.6, a: 'chat', f: 1 }, { x: 84.8, a: 'chat', f: -1 }, { x: 86.8, a: 'sleep', f: -1 },
];
export const HQ_FOLK_X = HQ_FOLK.map((q) => q.x);
export function hqFolkPos(i, t) {
  const q = HQ_FOLK[i % HQ_FOLK.length], bx = q.x * TILE, y = 15 * TILE;
  if (q.a === 'pace') {
    // walk to one end, stop and look around, walk back
    const P = 11, u = ((t + i * 3.1) % P) / P, span = q.span * TILE;
    const seg = u < 0.35 ? 0 : u < 0.5 ? 1 : u < 0.85 ? 2 : 3, k = seg === 0 ? u / 0.35 : seg === 2 ? (u - 0.5) / 0.35 : 0;
    const ease = (v) => v * v * (3 - 2 * v);
    const x = seg === 0 ? bx - span / 2 + ease(k) * span : seg === 1 ? bx + span / 2 : seg === 2 ? bx + span / 2 - ease(k) * span : bx - span / 2;
    const walk = seg === 0 || seg === 2, f = seg === 0 ? 1 : seg === 2 ? -1 : (Math.sin(t * 1.3 + i) > 0 ? 1 : -1);
    return { x, y, f, walk, anim: walk ? 'run' : 'idle', ts: t * (walk ? 0.5 : 1) + i };
  }
  if (q.a === 'sleep') return { x: bx, y, f: q.f, walk: false, anim: 'down', ts: 0, sleep: true };
  if (q.a === 'sort') return { x: bx, y, f: q.f, walk: false, anim: Math.sin(t * 0.4 + i) > -0.6 ? 'search' : 'idle', ts: t + i };
  if (q.a === 'watch') return { x: bx, y, f: Math.sin(t * 0.25 + i) > 0 ? 1 : -1, walk: false, anim: 'idle', ts: t + i };
  if (q.a === 'chat') return { x: bx + Math.sin(t * 0.9 + i) * 2, y, f: q.f, walk: false, anim: 'idle', ts: t * 1.4 + i, chat: true };
  // by the fire: shift your weight now and then
  return { x: bx + Math.sin(t * 0.5 + i * 2) * 3, y, f: q.f, walk: false, anim: 'idle', ts: t * 0.7 + i };
}
// v2.15: no practice range in the camp
export const RANGE_TARGETS = [];

const FIND_ORDER = ['wrench', 'baton', 'golf', 'sledge'];
const xpNeed = (L) => Math.round(100 * Math.pow(L, 1.4));
const m_bits = (m) => { m.bits = Math.min(5, (m.bits || 0) + 2); };
export { xpNeed };

export class Game {
  constructor(env) {
    this.env = env; // { net, save, input, ui }
    this.net = env.net;
    this.sv = env.save;
    // v2.12: anyone who already owned more than the stash holds keeps that much room (nothing is ever taken away)
    if (this.sv.stashFloor == null) this.sv.stashFloor = stashUsed(this.sv);
    this.zoneWorlds = {};
    this.worldFor = (z) => this.zoneWorlds[z] || (this.zoneWorlds[z] = new World(z));
    this.hqWorld = new World('hq');
    this.world = this.hqWorld;
    this.scene = 'hq'; this.hint = null; this.endConvo && this.endConvo();
    this.time = 0;
    this.players = new Map(); // remote players (and host's view of everyone)
    this.roster = new Map();
    this.fx = [];
    this.particles = [];
    this.toasts = [];
    this.R = null;
    this.lobby = { chapter: Math.min(this.sv.chapters, 4), mode: 'bot', diff: this.sv.diff ?? 1 };
    this.snapT = 0;
    this.stT = 0;
    this.shake = 0;
    this.cam = { x: 0, y: 0, tx: 0, ty: 0 };
    this.mapOpen = false;
    this.paused = false;
    this.enemies = null;
    this.targets = RANGE_TARGETS.map((t) => ({ ...t, down: 0 }));
    this.rangeHits = 0;
    this.me = this.makeLocal();
    this.bindNet();
    this.enterHQ();
  }

  // ---------------------------------------------------------------- setup
  makeLocal() {
    const sv = this.sv;
    return {
      pid: this.net.myId, name: sv.name || 'Survivor', look: storyLook(sv),
      body: makeBody(0, 0, PLAYER_W, PLAYER_H), hp: 3, maxHp: 3, downed: false, downT: 0, out: false, escaped: false,
      hidden: null, carry: null, invuln: 0, swingT: 0, swingCd: 0, shootCd: 0, throwCd: 0, corks: 0, grenades: 0,
      emote: null, emoteT: 0, isDiboy: false, reviveT: 0, reviveTarget: null, secondWind: true, stun: 0, lungeT: 0,
      anim: 'idle', animT: 0, spectate: null, scrapsRound: 0, plateSent: {},
    };
  }

  isSolo() { return !this.net.online; }

  bindNet() {
    const net = this.net;
    net.on('msg', (from, m) => this.onMsg(from, m));
    net.on('join', (pid) => {
      if (!net.isHost) return;
      if (this.roster.size >= MAX_PLAYERS) { net.sendTo(pid, { t: 'full' }); return; }
      net.sendTo(pid, { t: 'welcome', scene: this.scene, lobby: this.lobby, ver: VERSION, city: this.lobby && this.lobby.city ? 1 : 0 });
    });
    net.on('leave', (pid) => {
      if (!net.isHost) return;
      const p = this.players.get(pid);
      if (p && this.R) {
        // drop what they carried
        const it = this.R.items.find((i) => i.carrier === pid);
        if (it) this.hostEvent({ k: 'drop', id: it.id, x: p.x + p.w / 2, y: this.world.groundBelow(p.x + p.w / 2, p.y + 10) });
      }
      this.players.delete(pid);
      this.roster.delete(pid);
      this.broadcastRoster();
      this.toast(`${p ? p.name : 'A player'} left.`);
    });
    net.on('lost', () => {
      if (this.cityLeft) return;
      // v2.37: the city's host left: your raid ends here and you keep what you carry, as if you had extracted
      const R = this.R;
      if (R && R.cfg && R.cfg.city && this.scene === 'round' && !R.ended) { R.ended = true; this.cityLeft = true; const res = { players: { [this.me.pid]: { name: this.me.name, esc: !this.me.out, dib: false } }, chapter: 5, mode: 'bot', city: 1, closed: 1, stats: { time: Math.round(R.t || 0), kos: R.kos || 0 } }; R.results = res; this.finishRound(res); return; }
      this.env.ui.lostHost();
    });
    net.on('warn', (t) => this.toast(t));
    // the host is a player too
    // v2.39: your camp rank goes along with your name, so friends see it
    const myRk = rankIndex(ensureRep(this.sv));
    this.roster.set(this.me.pid, { name: this.me.name, look: this.me.look, rk: myRk });
    if (!net.isHost) {
      net.send({ t: 'hello', name: this.me.name, look: this.me.look, ver: VERSION, rk: myRk });
    }
  }

  broadcastRoster() {
    const r = {};
    for (const [pid, v] of this.roster) r[pid] = v;
    this.net.broadcast({ t: 'roster', r, host: this.net.myId });
    this.applyRoster(r);
  }

  applyRoster(r) {
    if (r[this.me.pid] && r[this.me.pid].name) this.me.name = r[this.me.pid].name;
    for (const pid of [...this.players.keys()]) if (!r[pid] && pid !== this.me.pid) this.players.delete(pid);
    for (const pid in r) {
      if (pid === this.me.pid) continue;
      let p = this.players.get(pid);
      if (!p) {
        p = { pid, x: 0, y: 0, rx: 0, ry: 0, w: PLAYER_W, h: PLAYER_H, vx: 0, vy: 0, f: 1, a: 'idle', hp: 3, dn: 0, hd: null, car: null, es: 0, out: 0, dib: 0, emo: null, emoT: 0, seen: false };
        this.players.set(pid, p);
      }
      p.name = r[pid].name; p.look = r[pid].look; p.rk = Math.max(0, Math.min(RANK_MAX, r[pid].rk | 0));
    }
    this.roster = new Map(Object.entries(r));
  }

  // ---------------------------------------------------------------- messages
  onMsg(from, m) {
    const net = this.net;
    try {
    if (net.isHost) {
      if (m.t === 'hello') {
        if (this.roster.size >= MAX_PLAYERS && !this.roster.has(from)) { net.sendTo(from, { t: 'full' }); return; }
        // v2.37: the host checks every name too, and tells two players with the same name apart (Sam, Sam2)
        const why = nameProblem(m.name);
        if (why) { net.sendTo(from, { t: 'badname', why }); return; }
        const nm = uniqueName(String(m.name).trim(), [...this.roster].filter(([k]) => k !== from).map(([, v]) => v.name));
        this.roster.set(from, { name: nm, look: sanitizeLook(m.look), rk: Math.max(0, Math.min(RANK_MAX, m.rk | 0)) });
        this.broadcastRoster();
        this.toast(`${nm} joined!`);
        sfx('emote');
        if (this.R) net.sendTo(from, { t: 'sync', cfg: this.R.cfg, state: this.syncState() });
        else net.sendTo(from, { t: 'lobby', lobby: this.lobby });
        return;
      }
      if (m.t === 'st') { this.storeState(from, m.s); return; }
      if (m.t === 'req') { this.handleReq(from, m.r); return; }
      if (m.t === 'look') { const r = this.roster.get(from); if (r) { r.look = sanitizeLook(m.look); this.broadcastRoster(); } return; }
      return;
    }
    // client side
    switch (m.t) {
      case 'welcome': break;
      case 'full': this.env.ui.lobbyFull(); break;
      case 'badname': this.env.ui.badName && this.env.ui.badName(m.why); break;
      case 'roster': this.applyRoster(m.r); this.hostId = m.host; break;
      case 'lobby': this.lobby = m.lobby; this.env.ui.refreshLobby && this.env.ui.refreshLobby(); break;
      case 'snap': this.applySnap(m); break;
      case 'ev': this.applyEvent(m.e); break;
      case 'sync': this.startRound(m.cfg, m.state); break;
      default: break;
    }
    } catch (e) { console.error('net msg', e); }
  }

  storeState(pid, s) {
    if (!s) return;
    let p = this.players.get(pid);
    if (!p) return;
    p.x = +s.x || 0; p.y = +s.y || 0; p.vx = +s.vx || 0; p.vy = +s.vy || 0; p.f = s.f === -1 ? -1 : 1; p.a = String(s.a || 'idle').slice(0, 10);
    p.hp = s.hp | 0; p.cr = s.cr ? 1 : 0; p.dn = s.dn ? 1 : 0; p.dt = s.dt || 0; p.dm = s.dm || 0; p.rv = s.rv ?? null; p.rk = s.rk || 0; p.hd = s.hd ?? null; p.es = s.es ? 1 : 0; p.out = s.out ? 1 : 0; p.dib = s.dib ? 1 : 0;
    p.car = s.car || null; p.rm = s.rm; p.sw = s.sw || 0; p.sh = s.sh | 0; p.sd = s.sd | 0;
    if (p.dib) { p.w = ENF.w; p.h = ENF.h; } else { p.w = PLAYER_W; p.h = PLAYER_H; }
    if (!p.seen) { p.rx = p.x; p.ry = p.y; p.seen = true; }
  }

  myState() {
    const m = this.me, b = m.body;
    return {
      x: Math.round(b.x), y: Math.round(b.y), vx: Math.round(b.vx), vy: Math.round(b.vy), f: b.facing, a: m.anim, hp: m.hp,
      dn: m.downed ? 1 : 0, dt: m.downed ? Math.max(0, Math.round(m.downT * 10) / 10) : 0, dm: m.downed ? m.downMax || 25 : 0, rv: m.reviveT > 0 ? m.reviveTarget : null, rk: m.reviveT > 0 ? Math.round(Math.min(1, m.reviveT / (charDef(m.look.char).id === 'stan' ? 0.9 : 1.5)) * 100) / 100 : 0, hd: m.hidden, es: m.escaped ? 1 : 0, out: m.out ? 1 : 0, dib: m.isDiboy ? 1 : 0, car: m.carry, cr: m.crouch ? 1 : 0,
      rm: this.scene, sw: m.swingT > 0 ? 1 : 0, sh: m.shootT > 0 ? (m.shootUp ? 2 : 1) : 0, sd: m.swingDir === 'up' ? 1 : m.swingDir === 'down' ? 2 : 0,
    };
  }

  req(r) {
    if (this.net.isHost) this.handleReq(this.me.pid, r);
    else this.net.send({ t: 'req', r });
  }

  // host: apply an event everywhere
  hostEvent(e) {
    this.applyEvent(e);
    this.net.broadcast({ t: 'ev', e });
  }

  // ---------------------------------------------------------------- scenes
  enterHQ() {
    // v2.23: a raid you left without extracting (quit, lost the room, closed the tab) settles here
    settlePend(this.sv);
    if (this.sv.lostRaid) { const L = this.sv.lostRaid; delete this.sv.lostRaid; save(); setTimeout(() => this.toast(`You left without extracting, so the Korp kept ${L.sc} scrap${L.n ? ` and ${L.n} item${L.n > 1 ? 's' : ''}` : ''}.`), 600); }
    this.scene = 'hq'; this.hint = null; this.mapOpen = false; this.mapZoom = false; this.endConvo && this.endConvo();   // v2.52: the map must not stay over the next screen
    { const L = campLevel(this.sv), seen = this.sv.campLvSeen | 0; if (seen && L > seen) setTimeout(() => this.toast(`Camp level ${L}! ${CAMP_LEVELS[L - 1].text}.`), 1400); this.sv.campLvSeen = L;
      const H = this.sv.campHaul; if (H && (H.sc || (H.items || []).length)) setTimeout(() => this.toast('The camp found you something: see the camp board on Rescue Row.'), 2600); }
    this.world = this.hqWorld;
    this.R = null;
    this.enemies = null;
    const m = this.me;
    Object.assign(m, { hp: 3 + kitOf(m.look).armor.hp, maxHp: 3 + kitOf(m.look).armor.hp, downed: false, out: false, escaped: false, hidden: null, carry: null, isDiboy: false, stun: 0, spectate: null, invuln: 0, lifted: null, ext: null }); this.lootPanel = null;
    m.body = makeBody(4 * TILE + 6, 15 * TILE - PLAYER_H, PLAYER_W, PLAYER_H);
    m.corks = 99; m.grenades = 9; m.bits = 9;
    this.fx = []; this.particles = []; this.rattles = []; this.noiseRings = [];
    for (const p of this.players.values()) { p.es = 0; p.dn = 0; p.out = 0; p.dib = 0; p.seen = false; }
    setMusic('hq'); setChase(0);
    this.snapCam();
    this.env.ui.onScene && this.env.ui.onScene('hq');
  }

  hostStartRound() {
    if (!this.net.isHost) return;
    const ch = this.lobby.chapter;
    const pids = [...this.roster.keys()];
    let mode = this.lobby.mode;
    if (mode === 'player' && pids.length < 2) mode = 'bot';
    const seed = (Math.random() * 1e9) | 0;
    const diboy = mode === 'player' ? pids[Math.floor(Math.random() * pids.length)] : null;
    // v2.22: Free Roam opens after Chapter 1, so its soldiers and drones get tougher as your campaign goes on (full strength once it is done)
    const tier = this.sv.campaignDone ? 4 : Math.max(1, Math.min(4, (this.sv.chapters | 0) - 1));
    const cfg = { chapter: ch, seed, mode, diboy, players: pids, diff: this.lobby.diff ?? this.sv.diff ?? 1, tier };
    // v2.37: the online city is Free Roam for players only: no player Enforcer, no Stan, Chloe or rival, outposts to raid together
    if (this.lobby.city) { cfg.city = 1; cfg.mode = 'bot'; cfg.diboy = null; cfg.chapter = 5; cfg.tier = 4; }
    this.net.broadcast({ t: 'ev', e: { k: 'start', cfg } });
    this.applyEvent({ k: 'start', cfg });
  }

  // Build the round from its config. Every machine builds the same thing from the seed.
  startRound(cfg, syncState = null) {
    this.mapOpen = false; this.mapZoom = false;   // v2.52: a map left open at the end of the last round froze the new one
    this.spar = null; this.sparAsk = null;
    const ch = cfg.chapter === 5 ? FREE_ROAM : CHAPTERS[cfg.chapter - 1];
    const rng = mulberry32(cfg.seed);
    const w = this.worldFor(ch.zone);
    this.world = w;
    this.scene = 'round'; this.hint = null; this.endConvo && this.endConvo();
    if (this.tut) this.endTutorial(true);
    w.clearDyn();
    const R = {
      cfg, ch, t: 0, items: [], doors: {}, slots: {}, crates: [], pickups: [], code: '', exitOpen: false, escapeT: -1,
      released: false, releaseT: cfg.mode === 'player' ? 20 : 1e9, calls: 0, reinf: 0, ended: false, started: false, introT: (ch.free || cfg.diboy === this.me.pid) ? 4.2 : 0.6, results: null,
      plates: {}, gates: [], free: !!ch.free, scrapT: 75, xpRound: 0,
    };
    this.R = R;
    if (R.free) { R.exitOpen = true; R.releaseT = 1e9; }
    R.caches = (ch.caches || []).map((c, i) => { const p = w.toGlobal(c[0], c[1], c[2]); return { id: i, kind: 'cache', x: (p.tx + 0.5) * TILE, y: p.ty * TILE, open: false }; });
    // gates: closed for zones above this chapter
    for (const g of w.gates) if (g.zone > ch.zone) { w.setDyn(g.gx, g.gy, g.w, g.h, true); R.gates.push(g); }
    // items
    for (const kind of Object.keys(ch.items)) {
      const spots = ch.items[kind];
      const s = spots[Math.floor(rng() * spots.length) % spots.length];
      const p = w.toGlobal(s[0], s[1], s[2]);
      R.items.push({ id: kind, kind, x: (p.tx + 0.5) * TILE, y: p.ty * TILE, carrier: null, home: [p.tx, p.ty] });
    }
    for (const d of ch.doors) {
      const p = w.toGlobal(d.room, d.x, d.y);
      R.doors[d.id] = { ...d, gx: p.tx, gy: p.ty, open: false };
      w.setDyn(p.tx, p.ty, d.w, d.h, true);
    }
    for (const s of ch.slots) {
      const p = w.toGlobal(s.room, s.x, s.y);
      R.slots[s.id] = { ...s, gx: p.tx, gy: p.ty, filled: [] };
    }
    let ci = 0;
    for (const o of w.objects) {
      if (o.type !== 'crate') continue;
      const zone = w.roomById[o.room].zone;
      if (!ch.free && zone !== ch.zone) continue;
      R.crates.push({ id: 'c' + ci++, gx: o.gx, gy: o.gy, hp: 2, broken: false });
      w.setDyn(o.gx, o.gy, 1, 1, true);
    }
    ch.pickups.forEach((pk, i) => {
      const p = w.toGlobal(pk[1], pk[2], pk[3]);
      R.pickups.push({ id: 'p' + i, kind: pk[0], x: (p.tx + 0.5) * TILE, y: p.ty * TILE, taken: false, back: 0 });
    });
    R.code = String(1000 + Math.floor(rng() * 9000));
    R.keypads = (ch.keypads || []).map((k) => ({ ...k, ...w.toGlobal(k.room, k.x, k.y) }));
    R.platesDef = (ch.plates || []).map((k) => ({ ...k, ...w.toGlobal(k.room, k.x, k.y) }));
    R.notes = (ch.notes || []).map((k) => ({ ...k, ...w.toGlobal(k.room, k.x, k.y) }));
    const ex = ch.exit, ep = w.toGlobal(ex.room, ex.x, ex.y);
    R.exit = { ...ex, gx: ep.tx, gy: ep.ty };
    R.exits = [R.exit, ...(ch.exits || []).map((x2) => { const p2 = w.toGlobal(x2.room, x2.x, x2.y); return { ...ex, ...x2, gx: p2.tx, gy: p2.ty }; })];
    // scraps for this round (local)
    R.scraps = w.objects.filter((o) => o.type === 'scrap').map((o) => ({ x: (o.gx + 0.5) * TILE, y: o.gy * TILE - 14, got: false }));
    // v2.7: supply chests with random loot sit on some of the scrap spots (the same spots on every machine)
    {
      // v2.9: chests only sit on solid ground (never on thin one-way planks or in the air), with room to stand and no door next to them
      const spots = w.objects.filter((o) => {
        if (o.type !== 'scrap' || !(ch.free || (w.roomById[o.room] || {}).zone === ch.zone)) return false;
        if (w.tile(o.gx, o.gy) !== T_SOLID || w.tile(o.gx - 1, o.gy) !== T_SOLID || w.tile(o.gx + 1, o.gy) !== T_SOLID) return false;
        for (const dx of [-1, 0, 1]) for (const dy of [1, 2]) if (w.solidAt(o.gx + dx, o.gy - dy) || w.tile(o.gx + dx, o.gy - dy) === T_SPIKE) return false;
        if ((w.portals || []).some((pt) => Math.abs(pt.tx - o.gx) < 3 && Math.abs(pt.ty - o.gy) < 3)) return false;
        // and never right beside a part, a slot or a hiding spot, so two E prompts never fight
        const ox = (o.gx + 0.5) * TILE, oy = o.gy * TILE, near = (px, py, r) => Math.abs(px - ox) < r * TILE && Math.abs(py - oy) < 2.5 * TILE;
        if (R.items.some((i) => near(i.x, i.y, 3)) || Object.values(R.slots).some((sl) => near((sl.gx + sl.w / 2) * TILE, sl.gy * TILE, 2.5 + sl.w / 2))) return false;
        if (w.objects.some((c) => c.type === 'closet' && near((c.gx + 0.5) * TILE, c.gy * TILE, 2.5))) return false;
        return true;
      });
      const want = ch.free ? 16 : 3 + (ch.n >= 3 ? 1 : 0);
      for (let k = 0; k < want && spots.length; k++) {
        const o = spots.splice(Math.floor(rng() * spots.length) % spots.length, 1)[0];
        const x = (o.gx + 0.5) * TILE, y = o.gy * TILE;
        if (R.caches.some((c) => Math.abs(c.x - x) < 6 * TILE && Math.abs(c.y - y) < 3 * TILE)) continue;
        // v2.19: about one container in ten is a rare weapon, armour or gadget crate
        const rc = RARE_CRATE_CHANCE * diffOf(cfg).rare, rr = rng(), rare = rr < rc ? ['tool', 'armor', 'gadget'][Math.floor(rr / rc * 3) % 3] : null;
        R.caches.push({ id: R.caches.length, kind: 'chest', x, y, open: false, rare });
        R.scraps = R.scraps.filter((sc) => !(Math.abs(sc.x - x) < 4 && Math.abs(sc.y + 14 - o.gy * TILE) < 4));
      }
      R._spots = spots;
    }
    R.pages = w.objects.filter((o) => o.type === 'page' && PAGE_SPOT[o.n] && !this.sv.pages.includes(PAGE_SPOT[o.n])).map((o) => ({ n: PAGE_SPOT[o.n], x: (o.gx + 0.5) * TILE, y: o.gy * TILE - 18, got: false }));
    R.closets = w.objects.filter((o) => o.type === 'closet').map((o, i) => ({ id: i, kind: o.kind, x: (o.gx + 0.5) * TILE, y: o.gy * TILE, room: o.room }));
    R.anchors = w.objects.filter((o) => o.type === 'anchor').map((o) => ({ x: o.gx * TILE + TILE / 2, y: o.gy * TILE + TILE / 2 }));

    // local player
    const m = this.me;
    const sp = w.toGlobal(...ch.spawn);
    R.spawn = { x: sp.tx * TILE + 6, y: sp.ty * TILE - PLAYER_H };
    // v2.9: a captive dealer in Chapters 1 to 3, tied up far from where you start (own seed so nothing else moves)
    R.dealer = null;
    const dl = !ch.free && dealerForChapter(ch.n);
    if (dl && R._spots && R._spots.length) {
      const drng = mulberry32((cfg.seed ^ 0x5bd1e995) >>> 0);
      const far = R._spots.map((o) => ({ o, d: Math.hypot((o.gx + 0.5) * TILE - R.spawn.x, o.gy * TILE - R.spawn.y) }))
        .filter((q) => {
          const x = (q.o.gx + 0.5) * TILE, y = q.o.gy * TILE, near = (px, py, r) => Math.abs(px - x) < r * TILE && Math.abs(py - y) < 2.5 * TILE;
          // keep clear of chests, parts, closets, slots, keypads and notes so the E prompt is never shared
          return !R.caches.some((c) => near(c.x, c.y, 3)) && !R.items.some((i) => near(i.x, i.y, 4)) && !R.closets.some((c) => near(c.x, c.y, 3))
            && !Object.values(R.slots).some((sl) => near((sl.gx + sl.w / 2) * TILE, sl.gy * TILE, 3 + sl.w / 2)) && !(R.keypads || []).concat(R.notes || []).some((k) => near((k.tx + 0.5) * TILE, k.ty * TILE, 3))
            && !Object.values(R.doors).some((d) => near((d.gx + 0.5) * TILE, (d.gy + d.h) * TILE, 3));
        })
        .sort((a, b) => b.d - a.d);
      const pool = far.slice(0, Math.max(1, Math.ceil(far.length / 3)));
      const q = pool[Math.floor(drng() * pool.length) % pool.length];
      if (q) {
        const x = (q.o.gx + 0.5) * TILE, y = q.o.gy * TILE;
        R.dealer = { id: dl.id, x, y, hx: x, hy: y, freed: 0, by: null, f: -1, walk: 0, safe: 0 };
        // v2.12.1: a dealer you already rescued is safe at your HQ, so the spot is empty for you
        if ((this.sv.dealers || []).includes(dl.id)) R.dealer.have = true;
        R.scraps = R.scraps.filter((sc) => !(Math.abs(sc.x - x) < 4 && Math.abs(sc.y + 14 - y) < 4));
      }
    }
    // v2.11: Bram the Packer waits somewhere in Free Roam. Each time you find him he sews six more slots into your stash.
    R.packer = null;
    // v2.12: he turns up in chapter raids too, so the stash can grow before the campaign is done
    if (R._spots && R._spots.length && (this.sv.packs | 0) < STASH_PACKS_MAX && !(cfg.diboy && this.me.isDiboy)) {
      const prng = mulberry32((cfg.seed ^ 0x27d4eb2f ^ ((this.sv.packs | 0) * 0x9e3779b1) ^ (ch.n | 0) * 0x85ebca6b) >>> 0);
      const ok = R._spots.filter((o) => {
        const x = (o.gx + 0.5) * TILE, y = o.gy * TILE, near = (px, py, r) => Math.abs(px - x) < r * TILE && Math.abs(py - y) < 2.5 * TILE;
        return Math.hypot(x - R.spawn.x, y - R.spawn.y) > (ch.free ? 30 : 14) * TILE
          && !(R.dealer && Math.abs(R.dealer.x - x) < 5 * TILE && Math.abs(R.dealer.y - y) < 3 * TILE) && !R.caches.some((c) => near(c.x, c.y, 3)) && !R.items.some((i) => near(i.x, i.y, 4))
          && !R.closets.some((c) => near(c.x, c.y, 3)) && !Object.values(R.doors).some((d) => near((d.gx + 0.5) * TILE, (d.gy + d.h) * TILE, 3))
          && !Object.values(R.slots).some((sl) => near((sl.gx + sl.w / 2) * TILE, sl.gy * TILE, 3 + sl.w / 2));
      });
      // v2.13: tucked away in the far corners of the map, never on the way
      ok.sort((p, q) => Math.hypot((q.gx + 0.5) * TILE - R.spawn.x, q.gy * TILE - R.spawn.y) - Math.hypot((p.gx + 0.5) * TILE - R.spawn.x, p.gy * TILE - R.spawn.y));
      const far = ok.slice(0, Math.max(1, Math.ceil(ok.length / 3)));
      const o = far[Math.floor(prng() * far.length) % Math.max(1, far.length)];
      // v2.15: Bram is rare: about one raid in four, a little more often in Free Roam
      const shows = (typeof window !== 'undefined' && window.__overrunForcePacker) || prng() < (ch.free ? 0.35 : 0.22) + ((this.sv.packs | 0) === 0 ? 0.13 : 0);
      if (o && shows) { const x = (o.gx + 0.5) * TILE, y = o.gy * TILE; R.packer = { x, y, met: false, f: prng() < 0.5 ? -1 : 1 }; }
    }
    // v2.12: Stan is hiding somewhere in Chapter 2 and Chloe somewhere in Chapter 3. Find them to play as them,
    // and Stan comes along to help in every raid after that
    R.friend = null; R.stan = null;
    const fr = this.sv.friends || [];
    // v2.34: in their own chapter they are never with you from the start: you find them first, every time you play it.
    // If one walked off after the talk, that was final: their spot shows they are gone instead (FRIEND_FIND_FIRST to undo for Chloe)
    const hate = (k) => (k === 'stan' ? this.sv.stanHate : this.sv.chloeHate) && !fr.includes(k);
    const who = ch.n === 2 && !ch.free ? 'stan' : ch.n === 3 && !ch.free && (FRIEND_FIND_FIRST || !fr.includes('chloe')) ? 'chloe' : null;
    if (who && R._spots && R._spots.length) {
      const frng = mulberry32((cfg.seed ^ 0x1b873593 ^ (who === 'stan' ? 7 : 13)) >>> 0);
      const near = (q, px, py, r) => Math.abs(px - (q.gx + 0.5) * TILE) < r * TILE && Math.abs(py - q.gy * TILE) < 2.5 * TILE;
      const ok = R._spots.filter((q) => Math.hypot((q.gx + 0.5) * TILE - R.spawn.x, q.gy * TILE - R.spawn.y) > 18 * TILE && !R.caches.some((c) => near(q, c.x, c.y, 3)) && !R.items.some((i) => near(q, i.x, i.y, 4))
        && !(R.dealer && near(q, R.dealer.x, R.dealer.y, 5)) && !(R.packer && near(q, R.packer.x, R.packer.y, 5)) && !Object.values(R.slots).some((sl) => near(q, (sl.gx + sl.w / 2) * TILE, sl.gy * TILE, 3 + sl.w / 2))
        && !Object.values(R.doors).some((d) => near(q, (d.gx + 0.5) * TILE, (d.gy + d.h) * TILE, 3)));
      // v2.15: Stan is always somewhere in the basement
      const isBS = (q) => (w.roomAt((q.gx + 0.5) * TILE, q.gy * TILE - 20) || {}).id === 'BS';
      let inBase = who === 'stan' ? ok.filter(isBS) : [];
      if (who === 'stan' && !inBase.length) inBase = R._spots.filter(isBS);
      const away = R._spots.filter((q) => !(R.dealer && near(q, R.dealer.x, R.dealer.y, 5)) && !(R.packer && near(q, R.packer.x, R.packer.y, 5)));
      const pool = inBase.length ? inBase : ok.length ? ok : away.length ? away : R._spots; // v2.24: she is always somewhere to find (v2.26: never right by a trader)
      const q = pool[Math.floor(frng() * pool.length) % Math.max(1, pool.length)];
      if (q) R.friend = { who, x: (q.gx + 0.5) * TILE, y: q.gy * TILE, found: false, again: fr.includes(who), gone: hate(who) ? 1 : 0 };
    }
    // v2.12: one trinket hidden in each raid until you have them all; found ones go on the shelf in your HQ
    R.trinket = null;
    const tk = TRINKETS.findIndex((x, i) => x.ch === (ch.free ? 5 : ch.n) && !(this.sv.trinkets || []).includes(i));
    // v2.39: trinkets are rare now: one only turns up in some raids (Scout 12%, Raider 18%, Overrun 25% of raids,
    // never in the online city), and far from where you start
    const tchance = cfg.city ? 0 : [0.12, 0.18, 0.25][diffOf(cfg).id] ?? 0.18;
    const trng = mulberry32((cfg.seed ^ 0x6b43a9b5 ^ tk) >>> 0);
    if (tk >= 0 && R._spots && R._spots.length && (trng() < tchance || (typeof window !== 'undefined' && window.__overrunForceTrinket))) {
      const ok = R._spots.filter((q) => Math.hypot((q.gx + 0.5) * TILE - R.spawn.x, q.gy * TILE - R.spawn.y) > 24 * TILE && !R.caches.some((c) => Math.abs(c.x - (q.gx + 0.5) * TILE) < 3 * TILE && Math.abs(c.y - q.gy * TILE) < 2 * TILE) && !R.items.some((i) => Math.abs(i.x - (q.gx + 0.5) * TILE) < 3 * TILE && Math.abs(i.y - q.gy * TILE) < 2 * TILE));
      if (!ok.length) ok.push(...R._spots.filter((q) => Math.hypot((q.gx + 0.5) * TILE - R.spawn.x, q.gy * TILE - R.spawn.y) > 10 * TILE));
      const q = ok[Math.floor(trng() * ok.length) % Math.max(1, ok.length)];
      if (q) R.trinket = { i: tk, x: (q.gx + 0.5) * TILE, y: q.gy * TILE - 12, got: false };
    }
    // v2.13: Korp prisoner camps. A locked cage, a fire, and three or four guards; one guard carries the key.
    // Own seed so nothing else moves, and the same camps on every machine.
    R.camps = [];
    {
      const crng = mulberry32((cfg.seed ^ 0x3c6ef372 ^ (ch.n | 0) * 0x7f4a7c15) >>> 0);
      const want = ch.free ? 7 : 3 + Math.floor(crng() * 3);
      const near = (q, px, py, r) => Math.abs(px - (q.gx + 0.5) * TILE) < r * TILE && Math.abs(py - q.gy * TILE) < 3 * TILE;
      const flat = (q) => { for (const o of [-4, -2, 0, 2, 4]) { const tx = q.gx + o; if (!w.solidAt(tx, q.gy) || w.solidAt(tx, q.gy - 1) || w.solidAt(tx, q.gy - 2)) return false; } return true; };
      // any flat stretch of floor nine tiles wide with headroom, in this chapter's part of the city
      const floorSpots = [];
      for (const rm of w.rooms) {
        if (!ch.free && rm.zone !== ch.zone) continue;
        for (let ty = rm.gy + 3; ty < rm.gy + rm.h; ty++) for (let tx = rm.gx + 5; tx < rm.gx + rm.w - 5; tx += 2) {
          let good = true;
          for (let o = -4; o <= 4 && good; o++) { const xx = tx + o; if (!w.solidAt(xx, ty) || w.solidAt(xx, ty - 1) || w.solidAt(xx, ty - 2) || w.solidAt(xx, ty - 3) || w.tile(xx, ty - 1) === T_SPIKE || w.tile(xx, ty) === T_SPIKE) good = false; }
          if (good && !(w.portals || []).some((pt) => Math.abs(pt.tx - tx) < 6 && Math.abs(pt.ty - ty) < 4)) floorSpots.push({ gx: tx, gy: ty });
        }
      }
      const cands = floorSpots.filter((q) => Math.hypot((q.gx + 0.5) * TILE - R.spawn.x, q.gy * TILE - R.spawn.y) > 16 * TILE && flat(q)
        && !R.caches.some((c) => near(q, c.x, c.y, 4)) && !R.items.some((i) => near(q, i.x, i.y, 6)) && !R.closets.some((c) => near(q, c.x, c.y, 4))
        && !(R.dealer && near(q, R.dealer.x, R.dealer.y, 9)) && !(R.packer && near(q, R.packer.x, R.packer.y, 8)) && !(R.friend && near(q, R.friend.x, R.friend.y, 8))
        && !(R.trinket && near(q, R.trinket.x, R.trinket.y + 12, 5))
        && !(R.exits || []).some((e) => near(q, (e.gx + (e.w || 1) / 2) * TILE, (e.gy + (e.h || 1)) * TILE, 8 + (e.w || 1) / 2))
        && !Object.values(R.slots).some((sl) => near(q, (sl.gx + sl.w / 2) * TILE, sl.gy * TILE, 5 + sl.w / 2)) && !(R.keypads || []).concat(R.notes || []).some((k) => near(q, (k.tx + 0.5) * TILE, k.ty * TILE, 4))
        && !Object.values(R.doors).some((d) => near(q, (d.gx + 0.5) * TILE, (d.gy + d.h) * TILE, 5)));
      for (let i = cands.length - 1; i > 0; i--) { const j = Math.floor(crng() * (i + 1)); [cands[i], cands[j]] = [cands[j], cands[i]]; }
      for (const q of cands) {
        if (R.camps.length >= want) break;
        const x = (q.gx + 0.5) * TILE, y = q.gy * TILE;
        if (R.camps.some((c) => Math.abs(c.x - x) < 14 * TILE && Math.abs(c.y - y) < 5 * TILE)) continue;
        const id = R.camps.length, np = 1 + Math.floor(crng() * 3), gr0 = crng();
        // v2.14: lighter guard in the early chapters: 1 or 2 in Chapter 1, up to 3 or 4 later and in Free Roam
        const ng = ch.free ? 3 + (gr0 < 0.5 ? 0 : 1) : Math.min(4, [1, 2, 2, 3][Math.max(0, Math.min(3, (ch.n | 0) - 1))] + (gr0 < 0.5 ? 0 : 1));
        const pris = [];
        for (let k = 0; k < np; k++) { const n = Math.floor(crng() * PRISONERS.length); pris.push({ cid: id, k, n, x: x - 14 + k * 14, y, f: k % 2 ? -1 : 1, walk: 0, freed: 0, by: null, role: null, uses: 0, cd: 0, safe: 0, said: 0 }); }
        R.camps.push({ id, x, y, open: false, keyAt: null, hasKey: false, pris, guards: ng, gseed: Math.floor(crng() * 1e9), heard: 0 });
      }
      if (this.me.isDiboy) R.camps = [];
      // v2.37: Korp outposts in the online city: five guards round a supply drop. Knock all five out at the same time
      // (they only stay down for half a minute, so it goes best with friends) and the drop opens for everyone.
      R.outposts = [];
      if (cfg.city) for (const q of cands) {
        if (R.outposts.length >= 3) break;
        const x = (q.gx + 0.5) * TILE, y = q.gy * TILE;
        if (R.camps.some((c) => Math.abs(c.x - x) < 18 * TILE && Math.abs(c.y - y) < 6 * TILE) || R.outposts.some((o) => Math.abs(o.x - x) < 30 * TILE && Math.abs(o.y - y) < 8 * TILE)) continue;
        const rm = w.roomAt(x, y - 20);
        R.outposts.push({ id: R.outposts.length, x, y, taken: 0, gseed: Math.floor(crng() * 1e9), room: rm ? rm.name : '' });
      }
    }
    // v2.17: laser tripwires across the floor. Jump over a low beam, crouch under a high one. Break one and an
    // alarm pulls soldiers, drones and the Enforcer to it. They switch back on after a while.
    R.lasers = [];
    {
      const lrng = mulberry32((cfg.seed ^ 0x51ed27 ^ (ch.n | 0) * 0x2545f491) >>> 0);
      const want = ch.free ? 10 : 2 + (ch.n | 0);
      const near = (q, px, py, r) => Math.abs(px - (q.gx + 1.5) * TILE) < r * TILE && Math.abs(py - q.gy * TILE) < 3 * TILE;
      const spots = [];
      for (const rm of w.rooms) {
        if (!ch.free && rm.zone !== ch.zone) continue;
        for (let ty = rm.gy + 4; ty < rm.gy + rm.h; ty++) for (let tx = rm.gx + 3; tx < rm.gx + rm.w - 6; tx++) {
          let good = true;
          for (let o = -1; o <= 3 && good; o++) { const xx = tx + o; if (w.tile(xx, ty) !== T_SOLID || w.solidAt(xx, ty - 1) || w.solidAt(xx, ty - 2) || w.solidAt(xx, ty - 3) || w.tile(xx, ty - 1) === T_SPIKE || w.tile(xx, ty - 1) === 2) good = false; }
          if (good) spots.push({ gx: tx, gy: ty });
        }
      }
      const ok = (q) => Math.hypot((q.gx + 1.5) * TILE - R.spawn.x, q.gy * TILE - R.spawn.y) > 12 * TILE
        && !(w.portals || []).some((pt) => Math.abs(pt.tx - q.gx - 1) < 5 && Math.abs(pt.ty - q.gy) < 4)
        && !R.items.some((i) => near(q, i.x, i.y, 4)) && !R.closets.some((c) => near(q, c.x, c.y, 4)) && !R.caches.some((c) => near(q, c.x, c.y, 3))
        && !R.camps.some((c) => near(q, c.x, c.y, 8)) && !(R.dealer && near(q, R.dealer.x, R.dealer.y, 5))
        && !(R.exits || []).some((e) => near(q, (e.gx + (e.w || 1) / 2) * TILE, (e.gy + (e.h || 1)) * TILE, 6 + (e.w || 1) / 2))
        && !Object.values(R.slots).some((sl) => near(q, (sl.gx + sl.w / 2) * TILE, sl.gy * TILE, 4 + sl.w / 2))
        && !Object.values(R.doors).some((d) => near(q, (d.gx + 0.5) * TILE, (d.gy + d.h) * TILE, 4))
        && !(R.keypads || []).concat(R.notes || []).some((k) => near(q, (k.tx + 0.5) * TILE, k.ty * TILE, 4));
      const cands = spots.filter(ok);
      for (let i = cands.length - 1; i > 0; i--) { const j = Math.floor(lrng() * (i + 1)); [cands[i], cands[j]] = [cands[j], cands[i]]; }
      for (const q of cands) {
        if (R.lasers.length >= want) break;
        const x0 = q.gx * TILE, y = q.gy * TILE;
        if (R.lasers.some((L) => Math.abs(L.x0 - x0) < 10 * TILE && Math.abs(L.y - y) < 4 * TILE)) continue;
        R.lasers.push({ id: R.lasers.length, x0, x1: x0 + 3 * TILE, y, high: lrng() < 0.5 ? 1 : 0, on: 1, offT: 0 });
      }
      // v2.29: on some random layouts (camps and crates landing where the tripwires go) a chapter ended up with
      // only one. If so, go round again with a little less room kept around crates and camps, and closer together
      if (R.lasers.length < Math.min(want, 3)) {
        const ok2 = (q) => Math.hypot((q.gx + 1.5) * TILE - R.spawn.x, q.gy * TILE - R.spawn.y) > 10 * TILE
          && !(w.portals || []).some((pt) => Math.abs(pt.tx - q.gx - 1) < 4 && Math.abs(pt.ty - q.gy) < 4)
          && !R.items.some((i) => near(q, i.x, i.y, 3)) && !R.closets.some((c) => near(q, c.x, c.y, 3)) && !R.caches.some((c) => near(q, c.x, c.y, 2))
          && !R.camps.some((c) => near(q, c.x, c.y, 5)) && !(R.dealer && near(q, R.dealer.x, R.dealer.y, 4))
          && !(R.exits || []).some((e) => near(q, (e.gx + (e.w || 1) / 2) * TILE, (e.gy + (e.h || 1)) * TILE, 5 + (e.w || 1) / 2))
          && !Object.values(R.slots).some((sl) => near(q, (sl.gx + sl.w / 2) * TILE, sl.gy * TILE, 3 + sl.w / 2))
          && !Object.values(R.doors).some((d) => near(q, (d.gx + 0.5) * TILE, (d.gy + d.h) * TILE, 3))
          && !(R.keypads || []).concat(R.notes || []).some((k) => near(q, (k.tx + 0.5) * TILE, k.ty * TILE, 3));
        for (const q of spots.filter(ok2)) {
          if (R.lasers.length >= Math.min(want, 3)) break;
          const x0 = q.gx * TILE, y = q.gy * TILE;
          if (R.lasers.some((L) => Math.abs(L.x0 - x0) < 7 * TILE && Math.abs(L.y - y) < 4 * TILE)) continue;
          R.lasers.push({ id: R.lasers.length, x0, x1: x0 + 3 * TILE, y, high: lrng() < 0.5 ? 1 : 0, on: 1, offT: 0 });
        }
      }
      if (this.me.isDiboy) R.lasers = [];
    }
    delete R._spots;
    const isDib = cfg.diboy === m.pid;
    const late = !!syncState || !(cfg.players || []).includes(m.pid);
    const cd = charDef(m.look.char);
    const kit = kitOf(m.look);
    Object.assign(m, {
      hp: 3 + kit.armor.hp, maxHp: 3 + kit.armor.hp, downed: false, downT: 0, out: late && !cfg.city, escaped: false, hidden: null, carry: null, isDiboy: isDib, stun: 0, lifted: null, ext: null,
      corks: kit.gun.shots + (kit.gun.shots && cd.id === 'sarah' ? 4 : 0), grenades: kit.gadget.start, bits: 3, tossCd: 0, secondWind: this.isSolo(), spectate: null,
      reviveT: 0, invuln: 3, scrapsRound: 0, plateSent: {}, laserSent: {}, swingT: 0, lungeT: 0, parryStreak: 0, pogoChain: 0, lastBulletHit: -9,
    });
    if (isDib) {
      const ep2 = w.toGlobal(...ch.enforcer);
      m.body = makeBody(ep2.tx * TILE, ep2.ty * TILE - ENF.h, ENF.w, ENF.h);
      m.body.ignoreDyn = true;
    } else {
      m.body = makeBody(R.spawn.x + ((this.indexOf(m.pid) % 4) * 18), R.spawn.y, PLAYER_W, PLAYER_H);
    }
    if (R.free && !isDib) { const extra = this.levelPerks().hp; m.hp += extra; m.maxHp += extra; }
    // v2.19: difficulty changes your hearts
    if (!isDib) { const dh = diffOf(cfg).hearts; m.maxHp = Math.max(2, m.maxHp + dh); m.hp = Math.max(2, Math.min(m.maxHp, m.hp + dh)); }
    // v2.33: the camp's medics patch you up before you go
    if (!isDib && campHearts(this.sv)) { m.maxHp += 1; m.hp += 1; }
    // v2.23: what you pick up stays pending until you extract (Raider and Overrun take it back if you don't)
    settlePend(this.sv);
    if (!isDib) { const sv = this.sv; sv.pend = { d: diffOf(cfg).id, sc: 0, loot: [], b: { found: (sv.found || []).slice(), owned: (sv.owned || []).slice(), unseen: (sv.unseen || []).slice(), look: { ...sv.look } } }; }
    m.abil = abilitiesFor(cfg.chapter, this.sv.abilities);
    if (isDib) m.abil = { dash: false, walljump: false, grapple: false, double: false };
    for (const p of this.players.values()) { p.es = 0; p.dn = 0; p.out = late ? 0 : 0; p.dib = cfg.diboy === p.pid ? 1 : 0; p.seen = false; p.car = null; }

    // enemies (host simulates, clients draw snapshots)
    this.enemies = this.makeEnemies(ch, cfg);
    if (this.net.isHost) {
      // v2.23: a locked door is a wall to everyone, the Enforcer and escapees included, until it opens
      R.navExtra = (x, y) => R.gates.some((g) => x >= g.gx && x < g.gx + g.w && y >= g.gy && y < g.gy + g.h) || Object.values(R.doors).some((d) => !d.open && x >= d.gx && x < d.gx + d.w && y >= d.gy && y < d.gy + d.h);
      w.buildNav(R.navExtra);
    }
    if (R.free) this.setupFreeFun(R, cfg);
    this.fx = []; this.particles = []; this.rattles = []; this.noiseRings = [];
    if (syncState) this.applySync(syncState);
    setMusic('round'); setChase(0);
    this.snapCam();
    this.env.ui.onScene && this.env.ui.onScene('round', { ch, late: late && !cfg.city, isDib, city: !!cfg.city });
  }

  indexOf(pid) { return [...this.roster.keys()].indexOf(pid); }

  makeEnemies(ch, cfg) {
    const w = this.world;
    const ep = w.toGlobal(...ch.enforcer);
    const E = {
      enf: cfg.mode === 'bot' ? { x: ep.tx * TILE + 2, y: ep.ty * TILE - ENF.h, w: ENF.w, h: ENF.h, vx: 0, f: -1, st: 'wait', stun: 0, immune: 0, path: null, seg: null, leap: null, target: null, lastSeen: null, searchT: 0, replan: 0, a: 'idle', rx: 0, ry: 0, alertT: 0, catchCd: 0 } : null,
      drones: ch.drones.map((d, i) => { const p = w.toGlobal(d[0], d[1], d[2]); return { id: i, kind: i % 3 === 1 ? 'snitch' : 'wasp', hx: (p.tx + 0.5) * TILE, hy: (p.ty + 0.5) * TILE, x: (p.tx + 0.5) * TILE, y: (p.ty + 0.5) * TILE, hp: droneHp(ch, cfg.tier ?? 4, cfg), mhp: droneHp(ch, cfg.tier ?? 4, cfg), dead: 0, alert: 0, fireT: 1, ph: i * 1.7, f: 1, rx: 0, ry: 0, target: null, bombT: 2 }; }),
      grunts: ch.grunts.map((g, i) => { const p = w.toGlobal(g[0], g[1], g[2]); return { id: i, x: p.tx * TILE, y: p.ty * TILE - 44, w: 22, h: 44, f: -1, ko: 0, fireT: 1.5, home: p.tx * TILE, aim: 0, rx: 0, ry: 0, type: ch.n >= 2 && i % 2 === 1 ? 'shield' : 'rifle' }; }),
      proj: [],
      turrets: [],
    };
    // camp guards stand around their camp (and one of them has the cage key)
    for (const c of (this.R && this.R.camps) || []) {
      const grng = mulberry32(c.gseed >>> 0), keyK = Math.floor(grng() * c.guards);
      const offs = [-4, 4, -2.4, 2.4].slice(0, c.guards);
      offs.forEach((o, k) => {
        const gx = c.x + o * TILE - 11; const id = E.grunts.length;
        E.grunts.push({ id, x: gx, y: c.y - 44, w: 22, h: 44, f: o < 0 ? -1 : 1, ko: 0, fireT: 1.5 + k * 0.3, home: gx, aim: 0, rx: 0, ry: 0, type: ch.n >= 2 && k === 3 ? 'shield' : 'rifle', camp: c.id, keyG: k === keyK });
      });
    }
    // v2.37: outpost guards, five to each outpost in the online city
    for (const o of (this.R && this.R.outposts) || []) {
      [-5, -2.6, 2.6, 5, 0].forEach((off, k) => {
        const gx = o.x + off * TILE - 11, id = E.grunts.length;
        E.grunts.push({ id, x: gx, y: o.y - 44, w: 22, h: 44, f: off < 0 ? -1 : 1, ko: 0, fireT: 1.6 + k * 0.35, home: gx, aim: 0, rx: 0, ry: 0, type: k % 2 ? 'shield' : 'rifle', post: o.id });
      });
    }
    // sentry turrets: bolted to a ceiling near soldier posts and drone beats (chapter 2 on); same spots on every machine
    if (ch.n >= 2) {
      const cands = [...ch.grunts.map((g) => w.toGlobal(g[0], g[1], g[2])), ...ch.drones.map((d) => w.toGlobal(d[0], d[1], d[2]))];
      for (const p of cands) {
        if (E.turrets.length >= (ch.free ? 12 : ch.n)) break;
        for (const off of [6, -6, 9, -9, 3, -3]) {
          const tx = p.tx + off; let cy = -1;
          for (let ty = p.ty; ty > p.ty - 16; ty--) if (w.solidAt(tx, ty) && !w.solidAt(tx, ty + 1) && !w.solidAt(tx, ty + 2) && !w.solidAt(tx, ty + 3)) { cy = ty; break; }
          if (cy < 0) continue;
          let floor = -1; for (let ty = cy + 3; ty < cy + 12; ty++) if (w.solidAt(tx, ty)) { floor = ty; break; }
          if (floor < 0 || E.turrets.some((u) => Math.abs(u.x - (tx + 0.5) * TILE) < 10 * TILE && Math.abs(u.y - (cy + 1) * TILE) < 6 * TILE)) continue;
          E.turrets.push({ id: E.turrets.length, x: (tx + 0.5) * TILE, y: (cy + 1) * TILE + 4, a: Math.PI / 2, sw: 1, st: 'scan', t: 0, hp: turretHp(cfg), off: 0, shots: 0, fl: 0 });
          break;
        }
      }
    }
    // v2.11: Ticks, small Korp crawlers that leap at you and cling on (chapter 2 on). Own seed so nothing else moves.
    E.ticks = [];
    if (ch.n >= 2 || ch.free) {
      const trng = mulberry32((cfg.seed ^ 0x2c1b3c6d) >>> 0), want = ch.free ? 7 : ch.n;
      const sp0 = w.toGlobal(...ch.spawn);
      // spots: scrap spots on solid ground, away from the start (the same list on every machine, no walk graph needed)
      const segs = w.objects.filter((o) => o.type === 'scrap' && (ch.free || (w.roomById[o.room] || {}).zone === ch.zone) && w.tile(o.gx, o.gy) === T_SOLID && w.tile(o.gx - 1, o.gy) === T_SOLID && w.tile(o.gx + 1, o.gy) === T_SOLID && !w.solidAt(o.gx, o.gy - 1) && Math.hypot(o.gx - sp0.tx, o.gy - sp0.ty) > 14);
      for (let k = 0; k < want * 4 && E.ticks.length < want && segs.length; k++) {
        const o = segs[Math.floor(trng() * segs.length) % segs.length];
        const x = (o.gx + 0.5) * TILE - 9, sg = { r: o.gy };
        if (E.ticks.some((q) => Math.abs(q.x - x) < 8 * TILE && Math.abs(q.y - sg.r * TILE) < 4 * TILE)) continue;
        E.ticks.push({ id: E.ticks.length, x, y: sg.r * TILE - 12, w: 18, h: 12, home: x, homeY: sg.r * TILE - 12, vx: 0, vy: 0, f: 1, st: 'idle', t: trng() * 2, ko: 0, on: null, bite: 0, rx: x, ry: sg.r * TILE - 12 });
      }
    }
    if (E.enf) { E.enf.rx = E.enf.x; E.enf.ry = E.enf.y; }
    for (const d of E.drones) { d.rx = d.x; d.ry = d.y; }
    for (const g of E.grunts) { g.rx = g.x; g.ry = g.y; }
    return E;
  }

  syncState() {
    const R = this.R;
    return {
      t: R.t, items: R.items, doors: Object.fromEntries(Object.entries(R.doors).map(([k, v]) => [k, v.open])),
      slots: Object.fromEntries(Object.entries(R.slots).map(([k, v]) => [k, v.filled])), crates: R.crates.map((c) => c.broken),
      pickups: R.pickups.map((p) => p.taken), exitOpen: R.exitOpen, escapeT: R.escapeT, released: R.released, releaseT: R.releaseT,
      caches: (R.caches || []).map((c) => c.open),
      // v2.27: Free Roam jobs, the bounty, the vault, and crates added during the raid (drops, bounty, vault)
      ops: (R.outposts || []).map((o) => (o.taken ? 1 : 0)), jobs: R.jobs, bountyDone: R.bountyDone, vaultOpen: R.vault ? R.vault.open : 0, extra: R.caches && R._cache0 != null ? R.caches.slice(R._cache0).map((c) => ({ kind: c.kind, rare: c.rare, x: c.x, y: c.y, sup: c.sup, body: c.body, gid: c.gid, did: c.did })) : null,
    };
  }

  applySync(s) {
    const R = this.R, w = this.world;
    R.t = s.t; R.items = s.items;
    for (const id in s.doors) if (s.doors[id] && R.doors[id] && !R.doors[id].open) this.openDoor(id, true);
    for (const id in s.slots) if (R.slots[id]) R.slots[id].filled = s.slots[id];
    s.crates.forEach((b, i) => { if (b && R.crates[i] && !R.crates[i].broken) { R.crates[i].broken = true; w.setDyn(R.crates[i].gx, R.crates[i].gy, 1, 1, false); } });
    s.pickups.forEach((t, i) => { if (R.pickups[i]) R.pickups[i].taken = t; });
    if (s.extra && R.caches && R._cache0 != null) s.extra.forEach((c, i) => { if (!R.caches[R._cache0 + i]) R.caches.push({ id: R._cache0 + i, ...c, open: false }); });
    (s.caches || []).forEach((o, i) => { if (R.caches[i]) R.caches[i].open = o; });
    if (s.ops && R.outposts) s.ops.forEach((v, i) => { if (v && R.outposts[i]) { R.outposts[i].taken = 1; R.opTaken = (R.opTaken | 0) + 1; } });
    if (s.jobs) R.jobs = s.jobs.map((j) => ({ ...j })); if (s.bountyDone) R.bountyDone = 1; if (s.vaultOpen && R.vault) { R.vault.open = 1; R.vault.openAt = -99; }
    R.exitOpen = s.exitOpen; R.escapeT = s.escapeT; R.released = s.released; R.releaseT = s.releaseT; R.introT = 0; R.started = true;
  }

  // ---------------------------------------------------------------- events (all machines)
  applyEvent(e) {
    const R = this.R, m = this.me;
    switch (e.k) {
      case 'start': this.startRound(e.cfg); break;
      case 'lobby': this.lobby = e.lobby; this.env.ui.refreshLobby && this.env.ui.refreshLobby(); break;
      case 'tohq': this.enterHQ(); break;
      case 'timeout': if (e.pid === m.pid) { m.out = true; m.leftRaid = true; this.toast('Too late! The ride left without you.'); } break;
      case 'end': if (R && !R.ended) { R.ended = true; R.results = e.res; this.finishRound(e.res); if (e.res && e.res.city) { this.cityLeft = true; const n = this.net; setTimeout(() => { try { n.close(); } catch (er) { /* gone */ } }, this.net.isHost ? 1200 : 300); } } break;
      case 'emote': this.showEmote(e.pid, e.n); break;
      case 'marks': if (R) R.marks = (e.list || []).slice(0, 48); break;
      // v2.27: Free Roam jobs (shared by everyone in the raid), the bounty captain
      case 'job': if (R && R.jobs && R.jobs[e.i]) R.jobs[e.i].have = e.have; break;
      case 'jobdone': if (R && R.jobs && R.jobs[e.i] && !R.jobs[e.i].done) { const J = R.jobs[e.i], d = JOBS.find((q) => q.id === J.id); J.done = 1; J.have = J.need; J.doneAt = this.time; R.jobsDone = (R.jobsDone | 0) + 1; if (!m.isDiboy && d) { m.scrapsRound += d.pay; this.sv.scraps += d.pay; this.addXP(30, true); sfx('granted'); this.toast(`Job done: ${d.name}. +${d.pay} scrap for everyone in the raid.`); } } break;
      case 'jobnew': if (R && R.jobs) { const d = JOBS.find((q) => q.id === e.id); if (d) R.jobs[e.i] = { id: d.id, need: d.need, have: 0 }; } break;
      case 'opdown': { const o = R && R.outposts && R.outposts[e.id]; if (o && !o.taken) o.down = e.n | 0; break; }
      case 'opost': {
        const o = R && R.outposts && R.outposts[e.id]; if (!o || o.taken) break;
        o.taken = 1; o.down = 5; R.opTaken = (R.opTaken | 0) + 1;
        if (R.caches) R.caches.push({ id: R.caches.length, kind: 'chest', rare: e.rare, x: e.x, y: e.y, open: false, sup: 1 });
        this.burst(e.x, e.y - 30, '#ffc83d', 20); sfx('granted', this.hearing(e.x, e.y));
        const b = m.body, near = b && Math.abs(b.x - e.x) < 20 * TILE && Math.abs(b.y - e.y) < 8 * TILE;
        if (!m.isDiboy && near) { m.scrapsRound += 35; this.sv.scraps += 35; this.addXP(40, true); this.toast(`Outpost taken! +35 scrap. Its supply drop is open.`); }
        else if (!m.isDiboy) this.toast(`Someone took the outpost${o.room ? ' in ' + o.room : ''}. Its supply drop is open.`);
        break;
      }
      case 'bounty': if (R && !R.bountyDone) { R.bountyDone = 1; if (R.caches) R.caches.push({ id: R.caches.length, kind: 'chest', rare: e.rare, x: e.x, y: e.y, open: false, sup: 1 }); this.burst(e.x, e.y - 20, '#ffc83d', 16); if (!m.isDiboy) { m.scrapsRound += 30; this.sv.scraps += 30; this.voice('The Korp Captain is down! He dropped a crate, and there is a 30 scrap bounty on him.', 4); } } break;
      case 'sparask': { this.sparAsk = { from: e.from, to: e.to, at: this.time }; const nm = (this.roster.get(e.from) || {}).name || 'Someone'; if (e.to === m.pid) this.toast(`${nm} wants to spar. Walk up to them and press E to accept. First to 3 hits wins, and nobody loses anything.`); else if (e.from === m.pid) this.toast('Asked. They walk up to you and press E to accept.'); break; }
      case 'spar': { this.spar = { a: e.a, b: e.b, sa: 0, sb: 0, at: this.time }; this.sparAsk = null; if (e.a === m.pid || e.b === m.pid) { sfx('granted'); this.toast('Spar! First to 3 hits wins. Nothing is lost.'); } break; }
      case 'sparhit': { if (!this.spar) break; this.spar.sa = e.sa; this.spar.sb = e.sb; if (e.to === m.pid && m.body) { m.body.vx += (e.f || 1) * 260; m.body.vy = Math.min(m.body.vy, -180); m.sparHitT = 0.3; sfx('hit'); this.addShake(3); } break; }
      case 'sparend': { const nm = (id) => (id === m.pid ? 'You' : (this.roster.get(id) || {}).name || 'Someone'); const mine = this.spar && (this.spar.a === m.pid || this.spar.b === m.pid); if (e.win == null) { if (mine) this.toast('The spar is over. No winner this time.'); this.spar = null; break; } const w0 = nm(e.win); if (mine) sfx(e.win === m.pid ? 'escape' : 'deny'); this.toast(`${w0} won the spar, ${Math.max(e.sa, e.sb)} to ${Math.min(e.sa, e.sb)}. Just bragging rights.`); this.spar = null; break; }
      // v2.26: Free Roam supply drops: a crate on a parachute comes down somewhere in the city
      case 'sdrop': if (R) { R.sdrop = { x: e.x, y: e.y, t: 0, at: this.time, fall: e.fall || 6, landed: 0, room: e.room }; sfx('whirr', 0.8); if (!m.isDiboy) this.voice(`Supply drop coming down near ${e.room}! Korp crates have the good stuff.`, 4.5); } break;
      case 'sdland': if (R && R.caches) { R.caches.push({ id: R.caches.length, kind: 'chest', rare: e.rare, sup: 1, x: e.x, y: e.y, open: false }); if (R.sdrop) { R.sdrop.landed = 1; R.sdrop.cid = R.caches.length - 1; } this.burst(e.x, e.y - 10, '#ff5a3a', 14); this.addShake(3, e.x, e.y); sfx('clink', this.hearing(e.x, e.y)); } break;
      case 'vsw': if (R && R.vault) { R.vault.on[e.i] = this.time; const S = R.vault.sw[e.i]; sfx('door', this.hearing(S.x, S.y)); if (e.pid === m.pid && !R.vault.open) this.toast(R.vault.on[1 - e.i] != null && this.time - R.vault.on[1 - e.i] <= VAULT_WINDOW ? 'Both keys turned!' : `Key turned. The other key has to turn within ${VAULT_WINDOW} seconds. Easier with a friend.`); } break;
      case 'vopen': if (R && R.vault && !R.vault.open) { const V = R.vault; V.open = 1; V.openAt = this.time; sfx('escape'); this.burst(V.x, V.y - 40, '#ffc83d', 22); if (R.caches) { R.caches.push({ id: R.caches.length, kind: 'chest', rare: e.rare, x: V.x - 26, y: V.y, open: false }); R.caches.push({ id: R.caches.length, kind: 'chest', rare: 'tool', x: V.x + 26, y: V.y, open: false }); } if (!m.isDiboy) { m.scrapsRound += 60; this.sv.scraps += 60; this.addXP(40, true); this.voice('The Korp vault is open! Two crates inside, and 60 scrap each.', 4.5); } } break;
      case 'ping': { if (this.muted && this.muted.has(e.pid)) break; (this.pings = this.pings || []).push({ pid: e.pid, x: e.x, y: e.y, kind: e.kind, t: 0 }); if (this.pings.length > 8) this.pings.shift(); sfx('emote', 0.7); break; }
      case 'msg': this.toast(e.text); break;
      case 'talk': this.addTalk(e.text, e.x, e.y, e.who, e.life); break;
      // v2.16: a soldier or the Enforcer saw you get in: they yank the hiding spot open and pull you out onto the floor
      case 'drag': {
        const c = R && R.closets[e.cl]; if (c) c.openT = 0.9;
        sfx('door', this.hearing(e.x, e.y)); this.addShake(4, e.x, e.y);
        if (e.pid === m.pid && m.hidden !== null && m.hidden !== undefined) {
          const b = m.body; m.hidden = null; b.x = (c ? c.x : e.x) + e.f * 26 - b.w / 2; b.y = (c ? c.y : e.y) - b.h - 2;
          if (!e.enf) { b.vx = e.f * 260; b.vy = -260; b.onGround = false; m.thrown = 'grab'; m.invuln = Math.max(m.invuln, 0.6); }
        }
        break;
      }
      // v2.16: a robot blows apart, the blast sized to the robot
      case 'boom2': { (this.booms = this.booms || []).push({ x: e.x, y: e.y, s: e.s || 1, t: 0, seed: Math.random() * 9, g: e.g }); if (this.booms.length > 6) this.booms.shift(); sfx('boom', this.hearing(e.x, e.y)); this.addShake(3 + 3 * (e.s || 1), e.x, e.y); this.star(e.x, e.y, 1.3 * (e.s || 1), '#ffe1a8'); this.sparks(e.x, e.y, '#ffd27a', Math.round(8 * (e.s || 1)), 1.1); this.burst(e.x, e.y, '#ffb347', Math.round(10 * (e.s || 1))); this.burst(e.x, e.y, '#3a3d44', Math.round(8 * (e.s || 1)));
        if (e.g) {
          this.dust(e.x, e.y + 8, 8);
          if (this.hearing(e.x, e.y) > 0.5) this.hitStop = Math.max(this.hitStop, 0.08);
          const gy = this.world.groundBelow(e.x, e.y - 6);
          if (R && gy != null && gy - e.y < 40) { const L = R.scorch = R.scorch || []; L.push({ x: e.x, y: gy, r: 40 * (e.s || 1), at: this.time }); if (L.length > 12) L.shift(); }
        }
        break; }
      case 'chip': this.sparks(e.x, e.y, '#ffe0a0', 4, 0.45); this.dust(e.x, e.y + 2, 2); break;
      case 'smoke': (this.smokes = this.smokes || []).push({ x: e.x, y: e.y, t: 0, life: 4.6 * Math.min(2.4, e.pw || 1), sz: Math.sqrt(e.pw || 1), seed: Math.random() * 9 }); this.dust(e.x, e.y + 6, 8); sfx('smoke', this.hearing(e.x, e.y)); break;
      case 'flash': this.addFx('SNAP!', e.x, e.y - 30, '#fff3c4', 0.8); sfx('flash', this.hearing(e.x, e.y)); if (dist(e.x, e.y, m.body.x + 10, m.body.y + 22) < 360) this.flashT = 0.35; this.star(e.x, e.y, 2.2); this.sparks(e.x, e.y, '#fff6d8', 16, 1.2); this.burst(e.x, e.y, '#fff8e0', 8); break;
      case 'hitfx': { this.star(e.x, e.y, e.big ? 1.3 : 0.95); this.sparks(e.x, e.y, '#fff3c4', e.big ? 10 : 6, e.big ? 1 : 0.8); this.hitStop = Math.max(this.hitStop, e.big ? 0.085 : 0.05); break; }
      case 'fx': this.addFx(e.text, e.x, e.y, e.c, e.life || 1); if (e.sx != null && this.fx.length) { const fx = this.fx[this.fx.length - 1]; fx.sx = e.sx; fx.sy = e.sy; } if (e.s) sfx(e.s, this.hearing(e.x, e.y)); if (e.shake) this.addShake(e.shake, e.x, e.y); break;
      default: break;
    }
    if (!R) return;
    switch (e.k) {
      case 'pick': {
        const it = R.items.find((i) => i.id === e.id); if (!it) break;
        it.carrier = e.pid;
        if (e.pid === m.pid) { m.carry = it.id; sfx('pickup'); this.toast(`Got the ${ITEMS[it.kind].name}!`); }
        break;
      }
      case 'drop': {
        const it = R.items.find((i) => i.id === e.id); if (!it) break;
        if (it.carrier === m.pid) m.carry = null;
        it.carrier = null; it.x = e.x; it.y = e.y;
        break;
      }
      case 'door': {
        this.openDoor(e.id);
        const it = R.items.find((i) => i.id === e.used);
        if (it) { if (it.carrier === m.pid) m.carry = null; R.items = R.items.filter((i) => i !== it); }
        break;
      }
      case 'dep': {
        const s = R.slots[e.slot]; if (!s) break;
        if (!s.filled.includes(e.kind)) s.filled.push(e.kind);
        const it = R.items.find((i) => i.id === e.kind);
        if (it) { if (it.carrier === m.pid) m.carry = null; R.items = R.items.filter((i) => i !== it); }
        sfx('deposit');
        this.addFx('CLINK!', (s.gx + s.w / 2) * TILE, s.gy * TILE - 40, '#e8c227');
        // v2.19: no part card: the one who put it in says how many are left
        if (e.pid === m.pid) { this.chat('part'); const all = Object.values(R.slots), done = all.reduce((a, x) => a + x.filled.length, 0), need = all.reduce((a, x) => a + x.needs.length, 0); this.voice(done >= need ? [`That's the last part in the ${s.label}!`] : [`${ITEMS[e.kind].name} is in. ${need - done} to go.`, `Got the ${ITEMS[e.kind].name} in. ${need - done} more.`]); }
        else this.toast(`${ITEMS[e.kind].name} added to the ${s.label}.`);
        break;
      }
      case 'exitopen': R.exitOpen = true; sfx('granted'); this.chat('exit'); if (!m.isDiboy) this.voice([`The way out is open. ${R.ch.exit.label}`]); break;
      case 'crate': {
        const c = R.crates.find((c) => c.id === e.id); if (!c || c.broken) break;
        c.broken = true; this.world.setDyn(c.gx, c.gy, 1, 1, false);
        sfx('crate', this.hearing(c.gx * TILE, c.gy * TILE));
        this.burst((c.gx + 0.5) * TILE, (c.gy + 0.5) * TILE, '#c9a26b', 10);
        break;
      }
      case 'take': {
        const p = R.pickups.find((p) => p.id === e.id); if (!p) break;
        p.taken = true; p.back = 50;
        if (e.pid === m.pid) this.gainPickup(p.kind);
        break;
      }
      case 'back': { const p = R.pickups.find((p) => p.id === e.id); if (p) p.taken = false; break; }
      case 'dmg': if (e.pid === m.pid) this.hurtMe(e.n, e.from); break;
      case 'tickon': if (e.pid === m.pid) { this.voice(['Ugh, a Tick! Crouch or swing to get it off!']); sfx('deny'); this.addShake(3); } break;
      case 'tickoff': if (e.pid === m.pid) this.voice(['Got it off me!', 'Get off! Gross.']); break;
      case 'grab': {
        if (e.pid === m.pid && !m.downed) {
          const inv = m.invuln; m.invuln = 0; this.hurtMe(2, 'e'); m.invuln = Math.max(inv, 2);
          // v2.11: he lifts you off the ground for a moment, then throws you clear
          if (e.ex != null && !m.downed) { m.lifted = { t: 0, dur: 0.9, kind: 'grab', f: e.ef || e.f, ex: e.ex, ey: e.ey }; m.hidden = null; m.carry && this.dropCarry(); }
          else { m.body.vx = e.f * 560; m.body.vy = -460; m.body.onGround = false; }
        }
        sfx('hit', this.hearing(e.x, e.y)); this.addShake(7, e.x, e.y); this.burst(e.x + 10, e.y + 20, '#e2453c', 10);
        break;
      }
      case 'caught': {
        if (e.pid === m.pid) { if (e.ex != null && !m.downed) { m.lifted = { t: 0, dur: 1.6, kind: 'caught', f: e.ef || 1, ex: e.ex, ey: e.ey }; m.hidden = null; } else this.downMe(true); }
        sfx('caught', this.hearing(e.x, e.y));
        this.addFx('GOTCHA!', e.x, e.y - 50, '#e2453c');
        this.addShake(10, e.x, e.y);
        break;
      }
      case 'revived': { const tp = e.pid === m.pid ? (m.body ? { x: m.body.x, y: m.body.y, w: m.body.w } : null) : this.players.get(e.pid); if (tp) { this.burst(tp.x + tp.w / 2, tp.y + 10, '#a8ff8f', 14); (this.reviveFx = this.reviveFx || []).push({ x: tp.x + tp.w / 2, y: tp.y + 44, t: 0 }); } } if (e.by === m.name && e.pid !== m.pid) this.voice(['Up you get. Stay close.']); if (e.pid === m.pid && m.downed) { m.downed = false; m.hp = Math.min(m.maxHp, 2); m.invuln = 2; sfx('revive'); this.toast(`${e.by} got you back up!`); } break;
      case 'escaped': {
        sfx('escape'); this.toast(`${e.name} extracted!`);
        if (e.pid === m.pid && !m.ext) this.grade('EXTRACTED', 'You made it out', 'g', { big: 1 });
        if (R.escapeT < 0 && !this.isSoloRound() && !this.isCity()) R.escapeT = 30; // v2.37: in the city everyone leaves on their own
        break;
      }
      case 'stun': {
        if (e.pid === m.pid && m.isDiboy) { m.stun = e.t; sfx('hit'); }
        break;
      }
      case 'release': R.released = true; sfx('alarm'); this.chat('release'); break;
      case 'tip': if (e.pid === m.pid) this.toast(e.text); break;
      case 'push': if (e.pid === m.pid) { m.body.vx = e.vx; sfx('clink'); } break;
      case 'gbutt': { const g = this.enemies && this.enemies.grunts[e.g]; if (g) { if (e.ph === 1) { g.buttUp = this.time; sfx('clink', this.hearing(g.x, g.y)); } else { g.buttUp = null; g.buttHit = this.time; } } break; }
      case 'clatter': sfx('clatter', this.hearing(e.x, e.y)); this.burst(e.x, e.y, '#e8c227', 4); (this.noiseRings = this.noiseRings || []).push({ x: e.x, y: e.y, t: 0, big: 0 }); break;
      case 'rattle': (this.rattles = this.rattles || []).push({ x: e.x, y: e.y, t: e.t || 7 }); break;
      case 'calling': { const d = this.enemies && this.enemies.drones[e.id]; if (d) { d.call = 0.001; d.callAt = this.time; } sfx('radio', this.hearing(e.x, e.y)); break; }
      case 'callcut': { const d = this.enemies && this.enemies.drones[e.id]; if (d) { d.call = 0; d.cutAt = this.time; } if (!m.isDiboy && this.hearing(e.x, e.y) > 0.3) sfx('gradeOk'); break; }
      case 'bdrone': { const E2 = this.enemies; if (!E2 || E2.drones.length !== e.id) break; E2.drones.push({ id: e.id, kind: e.baby ? 'baby' : 'wasp', baby: e.baby ? 1 : 0, extra: 1, hx: e.hx, hy: e.hy, x: e.x, y: e.y, rx: e.x, ry: e.y, by: e.hy, hp: e.hp, mhp: e.hp, dead: 0, alert: 0, fireT: 1.5, ph: e.id * 1.7, f: Math.sign(e.hx - e.x) || 1, target: null, bombT: 3 }); sfx('whirr', Math.max(0.25, this.hearing(e.x, e.y))); break; }
      case 'reinf': if (e.n) { sfx('alarm', this.hearing(e.x, e.y)); } else if (this.enemies && this.enemies.enf) this.voice(['That drone gave us away!', 'The drone told them where we are!']); break;
      case 'grade': if (e.pid === m.pid) this.gradeFromHost(e); break;
      case 'ckey': { const c = R && R.camps && R.camps[e.id]; if (!c) break; c.keyAt = { x: e.x, y: e.y }; this.burst(e.x, e.y - 6, '#ffc83d', 8); if (this.hearing(e.x, e.y) > 0.3) { sfx('clink'); this.toast('A guard dropped the cage key'); } break; }
      case 'gsr': {
        // v2.33: a knocked-out camp guard was searched for the cage key
        const g = this.enemies && this.enemies.grunts[e.gid]; if (g) g.kSearched = 1;
        const c = R && R.camps && R.camps[e.id]; if (!c) break;
        if (e.key) {
          c.keyAt = null; c.hasKey = true; sfx('pickup', this.hearing(e.x || c.x, e.y || c.y));
          if (e.pid === m.pid) { this.lootPanel = { t: 0.85, title: 'FOUND IT', keyRow: 1, rows: [{ kind: 'pick', key: 1, name: 'Cage key', val: '', sub: 'OPENS THE CAGE' }], x: m.body.x + m.body.w / 2, y: m.body.y + m.body.h, instant: 1 }; this.toast('The cage key was on this guard!'); }
          else this.toast(`${(this.roster.get(e.pid) || {}).name || 'Someone'} found the cage key.`);
        } else if (e.pid === m.pid) { m.pendSearch = null; if (!e.quiet) { sfx('deny'); this.lootPanel = { t: 0.85, title: 'Korp guard', keyRow: 1, rows: [{ kind: 'note', name: 'No key on this one', sub: 'Another guard has it' }], x: m.body.x + m.body.w / 2, y: m.body.y + m.body.h, instant: 1 }; } else this.toast(e.quiet === 2 ? 'The cage key has already been found.' : 'Already searched: no key on this one.'); }
        break;
      }
      case 'ckeyget': { const c = R && R.camps && R.camps[e.id]; if (!c) break; c.keyAt = null; c.hasKey = true; sfx('pickup', this.hearing(e.x || c.x, e.y || c.y)); if (e.pid === m.pid) this.lootPanel = { t: 0.85, title: 'PICKED UP', rows: [{ kind: 'pick', key: 1, name: 'Cage key', val: '', sub: 'OPENS THE CAGE' }], x: m.body.x + m.body.w / 2, y: m.body.y + m.body.h, instant: 1 }; break; }
      case 'campfree': {
        const c = R && R.camps && R.camps[e.id]; if (!c || c.open) break;
        c.open = true; c.hasKey = false; if (this.net.isHost) this.jobTick('camps');
        sfx('door', this.hearing(c.x, c.y)); this.burst(c.x, c.y - 30, '#a8ff8f', 16);
        const base = R.camps.reduce((n, cc) => n + cc.pris.filter((q) => q.freed && q.by === e.pid).length, 0);
        // v2.19: they don't follow you any more: they head straight for the nearest way out and hide there
        const ex0 = this.exitNear(c.x, c.y);
        c.pris.forEach((p, i) => { p.freed = 1; p.by = e.pid; p.order = base + i + (R.dealer && R.dealer.freed && R.dealer.by === e.pid ? 1 : 0); if (ex0) { p.wait = { x: ex0.x - 40 + (p.order % 4) * 22, y: ex0.y }; p.going = 1; } this.addTalk(line('pris.freed'), p.x, p.y - 58, 'prisoner', 2.6); });
        if (e.pid === m.pid) this.chat('camp');
        const who = e.pid === m.pid ? 'You' : ((this.roster.get(e.pid) || {}).name || 'A teammate');
        // v2.19: the people in the cage say it, not a pop-up
        { const p0 = c.pris[0]; if (p0) this.addTalk(c.pris.length === 1 ? 'You came for me! Thank you!' : 'You got us out! Thank you!', p0.x, p0.y - 58, 'prisoner', 2.6); }
        if (who !== 'You') this.toast(`${who} opened a cage.`);
        break;
      }
      case 'pcatch': {
        const c = R && R.camps && R.camps[e.c], p = c && c.pris[e.pk]; if (!p || !p.freed) break;
        // v2.16: he slings his rifle, cuffs them (1.4 s), then walks them back to the cage and locks it
        const wasGoing = !!(p.wait || p.going); p.tied = 1.4; p.tiedBy = e.g; p.wait = null; p.walk = 0; p.escort = 0;
        { const g0 = this.enemies && this.enemies.grunts[e.g]; if (g0) { g0.cuff = { c: e.c, pk: e.pk }; g0.aim = 0; } }
        p.going = 0; p.hid = 0; p.hideAt = null; p.camo = 0; p.cower = 0;
        this.addTalk(wasGoing ? 'AAAAH! NO! HELP!' : ['No! Let me go!', 'Help! They got me!', 'Not again!'][(p.n + p.k) % 3], p.x, p.y - 58, 'prisoner', 2.4);
        if (wasGoing) { sfx('caught', Math.max(0.5, this.hearing(p.x, p.y))); const nm2 = PRISONERS[p.n] ? PRISONERS[p.n].name : 'They'; setTimeout(() => this.voice([`Oh no, ${nm2} got caught on the way out!`, `That scream... they got ${nm2}!`]), 900); }
        const g = this.enemies && this.enemies.grunts[e.g]; if (g) this.say('Got one. Back in the cage.', g.x + 11, g.y - 18, 'korp', 2.2);
        sfx('deny', this.hearing(p.x, p.y)); break;
      }
      case 'puntie': {
        const c = R && R.camps && R.camps[e.c], p = c && c.pris[e.pk]; if (!p) break;
        p.tied = null; { const ex1 = this.exitNear(p.x, p.y); if (ex1) { p.wait = { x: ex1.x - 40 + ((p.order | 0) % 4) * 22, y: ex1.y }; p.going = 1; p.goT = 0; } } this.addTalk('Thanks! That was close. Back to the exit.', p.x, p.y - 58, 'prisoner', 2.2); break;
      }
      case 'plock': {
        const c = R && R.camps && R.camps[e.c], p = c && c.pris[e.pk]; if (!p) break;
        const nm = PRISONERS[p.n] ? PRISONERS[p.n].name : 'A prisoner';
        p.freed = 0; p.tied = null; p.by = null; p.role = null; p.camo = 0; p.cower = 0; p.wait = null; p.walk = 0; p.x = c.x - 14 + p.k * 14; p.y = c.y;
        // the cage is shut again, and one of its guards has the key
        c.open = false; c.hasKey = false; c.keyAt = null; c.left = 0; c.met = 0;
        if (this.enemies) { const gs = this.enemies.grunts.filter((g) => g.camp === c.id); for (const g of gs) { g.keyG = false; g.kSearched = 0; } const kg = gs.find((g) => !(g.ko > 0)) || gs[0]; if (kg) kg.keyG = true; }
        this.voice(e.enf ? [`Oh no, the Enforcer dragged ${nm} back to the cage.`] : [`They caught ${nm} and locked them back up.`, `No! ${nm} is back in the cage.`]);
        sfx('door', this.hearing(c.x, c.y)); break;
      }
      case 'phurt': {
        const c = R && R.camps && R.camps[e.c], p = c && c.pris[e.pk]; if (!p || p.dead) break;
        p.hp = (p.hp ?? 3) - 1; p.fl = 0.15; p.hitAt = this.time; this.burst(p.x, p.y - 30, '#e2453c', 6);
        if (p.hp <= 0) { p.dead = 1; this.addTalk(["I can't... keep going. Get out of here!", 'Go on without me...', 'Tell them... I tried.'][(p.n + p.k) % 3], p.x, p.y - 58, 'prisoner', 3); this.toast(`${PRISONERS[p.n] ? PRISONERS[p.n].name : 'A prisoner'} didn't make it`); }
        break;
      }
      case 'pgive': {
        const c = R && R.camps && R.camps[e.id], p = c && c.pris[e.pk]; if (!p) break;
        if (e.role === 'camo' && e.by === m.pid) { this.sv.scraps = Math.max(0, (this.sv.scraps | 0) - CAMO_COST); save(); }
        p.role = e.role; p.camo = 0; p.uses = e.role === 'scrap' ? 3 : 99; p.cd = 1.5; if (e.tool && e.role === 'weapon') { const ti = kitItem('tool', e.tool); p.tool = ti && ti.id === e.tool ? e.tool : 'rpin'; }
        this.addTalk(PRISON_LINES[e.role === 'camo' ? 'camoGive' : e.role][(p.n + 1) % 3], p.x, p.y - 58, 'prisoner', 2.4);
        sfx('pickup', this.hearing(p.x, p.y));
        break;
      }
      case 'dcatch': { const d = R && R.dealer; if (!d || !d.freed) break; d.cuffT = 1.4; d.cuffBy = e.g; const g0 = this.enemies && this.enemies.grunts[e.g]; if (g0) { g0.cuff = { dealer: 1 }; g0.aim = 0; }
        const dd = dealerById(d.id); this.addTalk(['Hey! Hands off!', 'No, not back there!', 'Help me!'][d.id.length % 3], d.x, d.y - 58, 'trader', 2.4, dd && dd.col); sfx('deny', this.hearing(d.x, d.y)); break; }
      case 'duntie': { const d = R && R.dealer; if (!d) break; d.cuffT = null; d.cuffBy = null; this.addTalk('Thanks! Let us get out of here.', d.x, d.y - 58, 'trader', 2.2); break; }
      case 'dlock': { const d = R && R.dealer; if (!d) break; d.cuffT = null; d.cuffBy = null; d.freed = 0; d.by = null; d.x = d.hx; d.y = d.hy; d.walk = 0; const dd = dealerById(d.id); this.voice([`They caught ${dd ? dd.name : 'the trader'} and tied them back up.`, `No! ${dd ? dd.name : 'The trader'} is tied up again.`]); break; }
      case 'dealer': {
        const d = R && R.dealer; if (!d || d.freed) break;
        d.freed = 1; d.by = e.pid; const dd = dealerById(d.id);
        sfx('pickup', this.hearing(d.x, d.y)); this.burst(d.x, d.y - 24, dd.col, 14);
        const who = e.pid === m.pid ? 'You' : ((this.roster.get(e.pid) || {}).name || 'A teammate');
        this.addTalk(`Finally! Get me out of here and I'll set up shop for you.`, d.x, d.y - 58, 'trader', 2.8, dd.col);
        if (who !== 'You') this.toast(`${who} cut ${dd.name} free.`);
        break;
      }
      case 'bodyc': if (R && R.caches) R.caches.push({ id: R.caches.length, kind: 'chest', body: e.g != null ? 'soldier' : 'drone', gid: e.g, did: e.d, x: e.x, y: e.y, open: false }); break;
      case 'chest': if (R && R.caches) { R.caches.push({ id: R.caches.length, kind: 'chest', drop: 1, x: e.x, y: e.y, open: false }); this.burst(e.x, e.y - 12, '#ffc83d', 8); } break;
      case 'bodym': { const c = R && R.caches && R.caches[e.id]; if (c && !c.open) { c.x = e.x; c.y = e.y; } break; }
      case 'srno': {
        // v2.33: a search that could not happen always says why, so a finished hold never gives nothing
        if (e.pid !== m.pid) break; m.pendSearch = null; sfx('deny');
        this.toast(e.why === 'woke' ? 'He came to before you finished searching.' : e.why === 'done' ? 'Somebody already went through his pockets.' : 'Get closer to the body to search it.');
        break;
      }
      case 'cache': { const c = R && R.caches[e.id]; if (!c || c.open) break; c.open = true; if (e.x != null) { c.x = e.x; c.y = e.y; } if (e.pid === m.pid) m.pendSearch = null; if (this.net.isHost) this.jobTick('crates'); sfx('pickup', this.hearing(c.x, c.y)); this.star(c.x, c.y - 14, 0.8, '#ffd27a'); this.sparks(c.x, c.y - 14, '#ffd27a', 7, 0.8); this.burst(c.x, c.y - 14, '#ff9d3d', 12); if (e.pid === m.pid) this.lootCache(c); break; }
      case 'patrol': sfx('radio', this.hearing(e.x, e.y)); if (this.hearing(e.x, e.y) > 0.15) { this.voice(['A Korp patrol just dropped in nearby. Careful.', 'Hear that? A patrol just landed close by.']); this.burst(e.x, e.y + 44, '#9aa0b8', 12); } break;
      case 'loot': if (R && R.scraps) { for (let i = 0; i < e.n; i++) R.scraps.push({ x: e.x + (i - (e.n - 1) / 2) * 16, y: e.y - 14, got: false, drop: 1 }); } break;
      case 'unrelease': R.released = false; if (this.enemies && this.enemies.enf) { const en = this.enemies.enf; en.st = 'wait'; en.path = null; } this.voice(["I watched the Enforcer's heli leave. He must have lost us.", 'He is pulling back. I think we lost him.', 'The big guy is gone. For now.']); break;
      case 'plate': this.openDoor(e.door); sfx('door'); this.voice(['Something opened down below.', 'I heard a door open down there.']); break;
      case 'laser': {
        const L = R && R.lasers && R.lasers[e.id]; if (!L) break;
        L.on = e.on ? 1 : 0;
        if (e.smash) { L.dead = 1; sfx('clink', this.hearing((L.x0 + L.x1) / 2, L.y)); this.burst((L.x0 + L.x1) / 2, L.y - 20, '#ff6a5e', 8); break; }
        if (!L.on) {
          L.offT = 14; L.flash = 0.5;
          sfx('alarm', this.hearing((L.x0 + L.x1) / 2, L.y));
          if (e.pid === m.pid) { this.voice([L.high ? 'Ugh, I hit the laser. Should have ducked.' : 'Ugh, I tripped the laser. They know I am here.', 'That set off an alarm. Move!']); }
        } else if (m.laserSent) delete m.laserSent[L.id];
        break;
      }
      case 'keypad': if (e.ok) { this.openDoor(e.door); sfx('granted'); this.addFx('ACCESS GRANTED', e.x, e.y - 60, '#4fae5b'); } break;
      default: break;
    }
  }

  isSoloRound() { return !this.R || (!this.R.cfg.city && (this.R.cfg.players || []).length <= 1); }
  isCity() { return !!(this.R && this.R.cfg && this.R.cfg.city); }

  openDoor(id) {
    const R = this.R; const d = R && R.doors[id];
    if (!d || d.open) return;
    d.open = true;
    this.world.setDyn(d.gx, d.gy, d.w, d.h, false);
    if (this.net.isHost && R.navExtra) { this.world.buildNav(R.navExtra); const en = this.enemies && this.enemies.enf; if (en) { en.seg = null; en.path = null; en.leap = null; en.bad = null; } }
    sfx('door', this.hearing(d.gx * TILE, d.gy * TILE));
    this.addFx(d.trigger === 'plate' ? 'CREAK' : 'CLICK', (d.gx + d.w / 2) * TILE, d.gy * TILE - 10, '#2b2b2b');
  }

  gainPickup(kind) {
    const m = this.me, b = m.body;
    // v2.12: pickups show the same small pop-up as a searched container (icon, name, amount), not a text banner
    const pop = (row) => { this.lootPanel = { t: 0.85, title: 'PICKED UP', rows: [row], x: b.x + b.w / 2, y: b.y + b.h, instant: 1 }; };
    if (kind === 'juice') { m.hp = Math.min(m.maxHp, m.hp + 1); sfx('heal'); pop({ kind: 'pick', name: 'Juice box', val: '+1 heart', sub: 'HEALTH' }); }
    if (kind === 'corks') { const gn = kitOf(m.look).gun, n = Math.max(4, Math.round(gn.shots * 0.6)); m.corks += n; sfx('pickup'); pop(gn.id !== 'none' ? { kind: 'pick', slot: 'gun', id: gn.id, name: gn.name + ' ammo', val: '+' + n, sub: 'AMMO' } : { kind: 'pick', name: 'Ammo', val: '+' + n, sub: 'Needs a sidearm' }); }
    if (kind === 'grenade') { const gd = kitOf(m.look).gadget; m.grenades = Math.min(gd.max, m.grenades + 1); sfx('pickup'); pop({ kind: 'pick', slot: 'gadget', id: gd.id, name: gd.name, val: '+1', sub: 'GADGET' }); }
  }

  safeGround(b) {
    const w = this.world, ty = Math.floor((b.y + b.h + 2) / TILE);
    const l = Math.floor((b.x + 1) / TILE), r = Math.floor((b.x + b.w - 1) / TILE);
    for (let tx = l - 1; tx <= r + 1; tx++) if (w.tile(tx, ty) === T_SPIKE || w.tile(tx, ty - 1) === T_SPIKE) return false;
    for (let tx = l; tx <= r; tx++) { const t = w.tile(tx, ty); if (t !== T_SOLID && t !== T_ONEWAY) return false; }
    return true;
  }

  placeAt(p) {
    const b = this.me.body;
    b.x = p.x; b.y = p.y; b.vx = b.vy = 0; b.grapple = null; b.hang = false; b.dashT = 0;
    this.camSnapNext = true;
  }

  hazardRespawn() {
    const m = this.me;
    const p = m.safe || (this.R ? this.R.spawn : null);
    if (!p) return;
    this.burst(m.body.x + m.body.w / 2, m.body.y + m.body.h, '#e2453c', 10);
    this.placeAt(p);
    m.invuln = Math.max(m.invuln, 1.1);
  }

  // pause menu "I'm stuck": back to the start of the chapter (or the HQ door), item and all
  unstuck() {
    const m = this.me, R = this.R;
    if (m.downed || m.out || m.escaped || m.stun > 0) return false;
    if ((m.unstuckAt || 0) > this.time) { this.toast(`You can do that again in ${Math.ceil(m.unstuckAt - this.time)}s.`); return false; }
    m.hidden = null;
    if (R && this.scene === 'round') this.placeAt(R.spawn);
    else this.placeAt({ x: 4 * TILE, y: 15 * TILE - PLAYER_H });
    m.invuln = 2; m.unstuckAt = this.time + 8; m.safe = null;
    this.toast(m.carry ? 'Back at the start, and you kept your item.' : 'Back at the start.');
    sfx('dash');
    return true;
  }

  hurtMe(n, from) {
    const m = this.me;
    if (m.downed || m.escaped || m.out || m.invuln > 0 || m.hidden !== null || m.isDiboy) return;
    if (m.dodgeT > 0) { this.addFx('DODGE!', m.body.x + m.body.w / 2, m.body.y - 12, '#5b9bd5', 0.6); m.dodgeT = 0; m.invuln = Math.max(m.invuln, 0.4); return; }
    m.hp -= n; m.invuln = 1.1; m.chain = 0; this.hurtAt = this.time;
    if (from === 'b') {
      m.lastBulletHit = this.time; m.parryStreak = 0;
    }
    sfx('hurt'); this.addShake(6);
    this.burst(m.body.x + m.body.w / 2, m.body.y + 10, '#e2453c', 8);
    if (m.hp <= 0) this.downMe(false);
    else if (m.hp <= 1 && this.scene === 'round') this.chat('hurt');
  }

  // v2.44: how long you can stay down before you are out, set once as you go down. More Korp around you and a
  // teammate further away both give your team longer to reach you, so a rescue is always possible but still tense.
  // Every screen shows the same countdown (your game sends it with your position).
  downTime() {
    const E = this.enemies, R = this.R, b = this.me.body, x = b.x + b.w / 2, y = b.y + b.h / 2;
    let n = 0;
    if (E) {
      for (const g of E.grunts) if (!(g.ko > 0) && !g.dead && Math.abs((g.rx ?? g.x) + 11 - x) < 10 * TILE && Math.abs((g.ry ?? g.y) + 22 - y) < 4 * TILE) n++;
      for (const d of E.drones) if (!(d.dead > 0) && Math.abs((d.rx ?? d.x) - x) < 12 * TILE && Math.abs((d.ry ?? d.y) - y) < 6 * TILE) n++;
      const en = E.enf; if (en && R && R.released && Math.abs((en.rx ?? en.x) + en.w / 2 - x) < 14 * TILE && Math.abs((en.ry ?? en.y) + en.h / 2 - y) < 6 * TILE) n += 2;
    }
    let d = null;
    for (const p of this.players.values()) { if (p.pid === this.me.pid || p.dn || p.out || p.es || p.dib || p.rm !== 'round') continue; const q = Math.hypot(p.x + p.w / 2 - x, p.y + p.h / 2 - y) / TILE; if (d === null || q < d) d = q; }
    return downTimeFor(n, d);
  }
  downMe(caught) {
    const m = this.me;
    if (m.downed || m.escaped) return;
    m.hp = 0; m.downed = true; m.caughtDown = !!caught; m.downT = this.isSoloRound() ? 2.5 : this.downTime(); m.downMax = m.downT; m.hidden = null;
    if (m.carry) this.dropCarry();
    // v2.16: no pop-up: whoever got you says so
    this.victoryLine(caught);
    if (!this.isSoloRound()) this.toast('Wait for a teammate to help you up (they hold E).');
  }
  victoryLine(caught) {
    const E = this.enemies, b = this.me.body, x = b.x + b.w / 2, y = b.y, k = Math.floor(this.time * 5);
    const pick = (a) => a[k % a.length];
    const en = E && E.enf;
    if (en && (caught || (this.R && this.R.released && Math.abs((en.rx ?? en.x) - x) < 6 * TILE))) { this.addTalk(line('enf.caught'), (en.rx ?? en.x) + en.w / 2, (en.ry ?? en.y) - 10, 'enforcer', 2.8); return; }
    let best = null, bd = 12 * TILE;
    for (const g of (E && E.grunts) || []) { if (g.ko > 0) continue; const d = Math.abs((g.rx ?? g.x) + 11 - x) + Math.abs((g.ry ?? g.y) - y); if (d < bd) { bd = d; best = g; } }
    if (best) { this.addTalk(pick(['Target down!', 'Stay down!', 'One less runner.', 'Survivor down. Bring the cuffs.']), (best.rx ?? best.x) + 11, (best.ry ?? best.y) - 18, 'korp', 2.6); return; }
    let bdr = null, dd = 12 * TILE;
    for (const d of (E && E.drones) || []) { if (d.dead > 0) continue; const q = Math.abs(d.x - x) + Math.abs(d.y - y); if (q < dd) { dd = q; bdr = d; } }
    if (bdr) { this.addTalk(pick(['TARGET NEUTRALISED.', 'SURVIVOR DOWN. REPORTING.', 'SECTOR CLEAR.']), bdr.x, bdr.y - 30, 'drone', 2.6); return; }
    for (const tu of (E && E.turrets) || []) if (!tu.off && Math.abs(tu.x - x) + Math.abs(tu.y - y) < 12 * TILE) { this.addTalk('THREAT REMOVED.', tu.x, tu.y + 30, 'drone', 2.4); return; }
    this.voice([caught ? 'He got me...' : "I'm down! I need a hand!"]);
  }

  dropCarry() {
    const m = this.me; if (!m.carry) return;
    const b = m.body;
    const x = b.x + b.w / 2, y = this.world.groundBelow(x, b.y + b.h - 4);
    this.req({ k: 'drop', id: m.carry, x, y });
    m.carry = null;
  }

  // ---------------------------------------------------------------- host request handling
  handleReq(pid, r) {
    if (!r || typeof r !== 'object') return;
    const R = this.R;
    const pl = pid === this.me.pid ? this.selfView() : this.players.get(pid);
    if (!pl) return;
    const name = (this.roster.get(pid) || {}).name || 'Someone';
    // v2.27: the twin-lock vault: both keys must turn within VAULT_WINDOW seconds of each other
    if (r.k === 'vsw') { const V = R && R.vault, i = r.i | 0; if (!V || V.open || (i !== 0 && i !== 1)) return; const S = V.sw[i]; if (!pl || Math.abs(pl.x + (pl.w || 22) / 2 - S.x) > 80 || Math.abs(pl.y + (pl.h || 44) - S.y) > 80) return; V.on[i] = this.time; this.hostEvent({ k: 'vsw', i, pid }); if (V.on[1 - i] != null && this.time - V.on[1 - i] <= VAULT_WINDOW) this.hostEvent({ k: 'vopen', rare: ['tool', 'armor', 'gadget'][(this.time * 10 | 0) % 3] }); return; }
    if (r.k === 'emote') { const n = r.n | 0; if (n >= 0 && n < EMOTES.length) this.hostEvent({ k: 'emote', pid, n }); return; }
    // v2.26: map markers are shared with your team (up to 6 each), and pings point things out for a few seconds
    if (R && !R.ended && (r.k === 'mark' || r.k === 'markoff' || r.k === 'markclr')) {
      const M = (R.marks = R.marks || []).filter((q) => q.pid !== pid), mine = (R.marks || []).filter((q) => q.pid === pid);
      if (r.k === 'markclr') { R.marks = M; }
      else if (r.k === 'markoff') { R.marks = M.concat(mine.filter((q) => q.n !== (r.n | 0))); }
      else {
        const x = +r.x, y = +r.y; if (!isFinite(x) || !isFinite(y)) return;
        const hit = mine.findIndex((q) => Math.abs(q.x - x) < 40 && Math.abs(q.y - y) < 40);
        if (hit >= 0) mine.splice(hit, 1);
        else { if (mine.length >= 6) mine.shift(); const used = new Set(mine.map((q) => q.n)); let n = 1; while (used.has(n)) n++; mine.push({ x: Math.round(x), y: Math.round(y), n, pid }); }
        R.marks = M.concat(mine);
      }
      this.hostEvent({ k: 'marks', list: R.marks.map((q) => ({ x: q.x, y: q.y, n: q.n, pid: q.pid })) }); return;
    }
    if (R && !R.ended && r.k === 'ping') {
      const x = +r.x, y = +r.y; if (!isFinite(x) || !isFinite(y)) return;
      const T = (this._pingAt = this._pingAt || {}); if (this.time - (T[pid] ?? -9) < 1.1) return; T[pid] = this.time;
      const kind = ['here', 'soldier', 'drone', 'loot', 'item', 'exit'].includes(r.kind) ? r.kind : 'here';
      this.hostEvent({ k: 'ping', pid, x: Math.round(x), y: Math.round(y), kind }); return;
    }
    if (r.k === 'spar' && this.scene === 'hq') {
      const to = String(r.to || ''); if (to === pid || !this.roster.has(to) || this.spar) return;
      const A = this.sparAsk;
      if (A && A.from === to && A.to === pid && this.time - A.at < 20) { this.sparAsk = null; this.hostEvent({ k: 'spar', a: to, b: pid, sa: 0, sb: 0 }); }
      else { this.sparAsk = { from: pid, to, at: this.time }; this.hostEvent({ k: 'sparask', from: pid, to }); }
      return;
    }
    if (r.k === 'sparhit' && this.spar && this.scene === 'hq') {
      const S = this.spar; if (pid !== S.a && pid !== S.b) return;
      const T = (this._sparT = this._sparT || {}); if (this.time - (T[pid] ?? -9) < 0.35) return; T[pid] = this.time;
      const me2 = pid === this.me.pid ? this.selfView() : this.players.get(pid), op = (pid === S.a ? S.b : S.a), ov = op === this.me.pid ? this.selfView() : this.players.get(op);
      if (!me2 || !ov || Math.abs((me2.x ?? me2.rx) - (ov.x ?? ov.rx)) > 3 * TILE) return;
      const sa = S.sa + (pid === S.a ? 1 : 0), sb = S.sb + (pid === S.b ? 1 : 0);
      this.hostEvent({ k: 'sparhit', by: pid, to: op, f: r.f === -1 ? -1 : 1, sa, sb });
      if (sa >= 3 || sb >= 3) this.hostEvent({ k: 'sparend', win: sa >= 3 ? S.a : S.b, sa, sb });
      return;
    }
    if (r.k === 'lobby' && pid === this.me.pid) { this.lobby = r.lobby; this.hostEvent({ k: 'lobby', lobby: r.lobby }); return; }
    if (!R || R.ended) return;
    const near = (x, y, rad) => dist(pl.x + pl.w / 2, pl.y + pl.h - 10, x, y) < rad;
    switch (r.k) {
      // v2.13: scrap you dropped lands at your feet for anyone to pick up
      case 'dropscrap': { const n = Math.max(1, Math.min(20, r.n | 0)); const gy = this.world.groundBelow(pl.x + pl.w / 2, pl.y + 10); if (gy != null) this.hostEvent({ k: 'loot', n, x: Math.round(pl.x + pl.w / 2 + (pl.f || 1) * 24), y: Math.round(gy) }); break; }
      case 'ckey': { const c = (R.camps || [])[r.id | 0]; if (!c || !c.keyAt || pl.dib || pl.dn || !near(c.keyAt.x, c.keyAt.y, 80)) return; this.hostEvent({ k: 'ckeyget', id: c.id, pid, x: c.keyAt.x, y: c.keyAt.y }); break; }
      case 'gsearch': {
        // v2.33: search a knocked-out camp guard for the cage key (never blocked by a full bag: it is not loot)
        const g = this.enemies && this.enemies.grunts[r.gid | 0], c = g && g.camp != null && (R.camps || [])[g.camp];
        if (!g || !c || pl.dib || pl.dn) return;
        if (!(g.ko > 0.3)) { this.hostEvent({ k: 'srno', pid, why: 'woke' }); return; }
        { const bp = this.bodyAt(g); if (!near(g.x + 11, g.y + 30, 150) && !near(bp.x, bp.y - 16, 170)) { this.hostEvent({ k: 'srno', pid, why: 'far' }); return; } }
        if (g.kSearched || c.open || c.hasKey) { this.hostEvent({ k: 'gsr', gid: g.id, id: c.id, pid, key: 0, quiet: c.hasKey || c.open ? 2 : 1 }); return; }
        this.hostEvent({ k: 'gsr', gid: g.id, id: c.id, pid, key: g.keyG ? 1 : 0, x: Math.round(g.x + 11), y: Math.round(g.y + 44) });
        break;
      }
      case 'camp': { const c = (R.camps || [])[r.id | 0]; if (!c || c.open || !c.hasKey || pl.dib || pl.dn || !near(c.x, c.y - 20, 110)) return; this.hostEvent({ k: 'campfree', id: c.id, pid }); break; }
      case 'pgive': { const c = (R.camps || [])[r.id | 0], q = c && c.pris[r.p | 0]; if (!q || !q.freed || q.by !== pid || q.role || (r.role !== 'scrap' && r.role !== 'weapon' && r.role !== 'camo')) return; this.hostEvent({ k: 'pgive', id: c.id, pk: q.k, by: pid, role: r.role, tool: r.role === 'weapon' && /^[a-z0-9]{1,16}$/.test(String(r.tool || '')) ? r.tool : null }); break; }
      case 'dealer': {
        const d = R.dealer;
        if (!d || d.freed || pl.dib || pl.dn || !near(d.x, d.y - 20, 100)) return;
        this.hostEvent({ k: 'dealer', pid });
        break;
      }
      case 'cache': {
        const c = (R.caches || [])[r.id | 0];
        if (!c || pl.dib || pl.dn) return;
        // v2.33: a soldier's body is searched where it lies now (he may have woken and been knocked out again somewhere else)
        const bg = c.body === 'soldier' && c.gid != null && this.enemies ? this.enemies.grunts[c.gid] : null;
        const bp = bg ? this.bodyAt(bg) : null;
        if (c.open) { if (c.body) this.hostEvent({ k: 'srno', pid, why: 'done' }); return; }
        if (bg && !(bg.ko > 0.3)) { this.hostEvent({ k: 'srno', pid, why: 'woke' }); return; }
        if (!near(c.x, c.y - 16, c.body ? 170 : 100) && !(bp && near(bp.x, bp.y - 16, 170))) { if (c.body) this.hostEvent({ k: 'srno', pid, why: 'far' }); return; }
        this.hostEvent(bp ? { k: 'cache', id: c.id, pid, x: Math.round(bp.x), y: Math.round(bp.y) } : { k: 'cache', id: c.id, pid });
        break;
      }
      case 'pick': {
        const it = R.items.find((i) => i.id === r.id);
        if (!it || it.carrier || pl.dib || pl.dn) return;
        if (!near(it.x, it.y - 10, 90)) return;
        const held = R.items.find((i) => i.carrier === pid);
        if (held) this.hostEvent({ k: 'drop', id: held.id, x: it.x, y: it.y });
        this.hostEvent({ k: 'pick', id: it.id, pid });
        break;
      }
      case 'drop': {
        const it = R.items.find((i) => i.id === r.id);
        if (!it || it.carrier !== pid) return;
        this.hostEvent({ k: 'drop', id: it.id, x: clamp(+r.x || 0, 0, this.world.W * TILE), y: clamp(+r.y || 0, 0, this.world.H * TILE) });
        break;
      }
      case 'door': {
        const d = R.doors[r.id]; if (!d || d.open || !d.needs) return;
        const it = R.items.find((i) => i.carrier === pid && i.kind === d.needs);
        if (!it || !near((d.gx + 0.5) * TILE, (d.gy + d.h) * TILE, 110)) return;
        this.hostEvent({ k: 'door', id: d.id, used: it.id });
        break;
      }
      case 'dep': {
        const s = Object.prototype.hasOwnProperty.call(R.slots, r.slot) ? R.slots[r.slot] : null; if (!s) return; // overnight: ignore made-up slot names like "constructor"
        const it = R.items.find((i) => i.carrier === pid && s.needs.includes(i.kind) && !s.filled.includes(i.kind));
        if (!it) return;
        // a slot may need another slot first (Ch2 van needs the fuse box powered)
        if (s.id === 's_van' && !R.slots.s_fusebox.filled.length) { this.net.isHost && pid === this.me.pid ? this.toast('The garage has no power. Fix the fuse box first.') : this.net.sendTo(pid, { t: 'ev', e: { k: 'msg', text: 'The garage has no power. Fix the fuse box first.' } }); return; }
        this.hostEvent({ k: 'dep', slot: s.id, kind: it.kind, pid });
        const all = Object.values(R.slots).every((sl) => sl.needs.every((n) => sl.filled.includes(n)));
        if (all && !R.exitOpen) this.hostEvent({ k: 'exitopen' });
        break;
      }
      case 'crate': {
        const c = R.crates.find((c) => c.id === r.id); if (!c || c.broken) return;
        c.hp -= 1;
        if (c.hp <= 0) this.hostEvent({ k: 'crate', id: c.id });
        else this.hostEvent({ k: 'fx', text: 'THUD', x: (c.gx + 0.5) * TILE, y: c.gy * TILE, c: '#9a6a3a', s: 'hit' });
        break;
      }
      case 'take': {
        const p = R.pickups.find((p) => p.id === r.id);
        if (!p || p.taken || !near(p.x, p.y - 10, 70)) return;
        this.hostEvent({ k: 'take', id: p.id, pid });
        break;
      }
      case 'hit': this.hostMelee(pid, pl, r); break;
      case 'shoot': {
        if (R.ended) return;
        const gun = kitOf((this.roster.get(pid) || {}).look).gun;
        if (gun.id === 'none') return;
        const lim = (gun.spd || 640) + 20, vx = clamp(+r.vx || 0, -lim, lim), vy = clamp(+r.vy || 0, -lim, lim);
        const n = Math.max(1, gun.burst | 0);
        for (let i = 0; i < n; i++) {
          const sp = (i - (n - 1) / 2) * 0.09, ca = Math.cos(sp), sa = Math.sin(sp);
          this.enemies.proj.push({ id: projId++, k: 'cork', x: pl.x + pl.w / 2, y: pl.y + 18, vx: vx * ca - vy * sa, vy: vx * sa + vy * ca, o: pid, t: 0, pierce: gun.pierce ? 3 : 0, stun: gun.stun || 1.5, dmg: gun.dmg || 1 });
        }
        this.hostEvent({ k: 'fx', text: 'POP!', x: pl.x + pl.w / 2 + Math.sign(vx) * 24, y: pl.y + 4, c: '#ee8a2c', s: 'pop' });
        break;
      }
      case 'toss': {
        if (R.ended) return;
        const vx = clamp(+r.vx || 0, -680, 680), vy = clamp(+r.vy || 0, -720, 200);
        this.enemies.proj.push({ id: projId++, k: 'bit', x: pl.x + pl.w / 2, y: pl.y + 12, vx, vy, o: pid, t: 0 });
        break;
      }
      case 'throw': {
        const vx = clamp(+r.vx || 0, -500, 500), vy = clamp(+r.vy || 0, -700, 200);
        const gd = kitOf((this.roster.get(pid) || {}).look).gadget;
        this.enemies.proj.push({ id: projId++, k: gd.base, pw: gd.pw || 1, x: pl.x + pl.w / 2, y: pl.y + 10, vx, vy, o: pid, t: 0 });
        break;
      }
      case 'revive': {
        const t = r.pid === this.me.pid ? this.selfView() : this.players.get(r.pid);
        if (!t || !t.dn || t.out || !near(t.x + t.w / 2, t.y + t.h, 110)) return;
        this.hostEvent({ k: 'revived', pid: r.pid, by: name });
        break;
      }
      case 'keypad': {
        const k = (R.keypads || [])[0]; if (!k) return;
        const ok = String(r.code) === R.code;
        if (ok && !R.doors[k.opens].open) this.hostEvent({ k: 'keypad', ok: true, door: k.opens, x: (k.tx + 0.5) * TILE, y: k.ty * TILE });
        else if (!ok) this.net.isHost && pid === this.me.pid ? (sfx('deny'), this.toast('Wrong password.')) : this.net.sendTo(pid, { t: 'ev', e: { k: 'msg', text: 'Wrong password.' } });
        break;
      }
      case 'laser': {
        const L = R.lasers && R.lasers[r.id];
        if (!L || !L.on || L.dead) return;
        L.on = 0; L.offT = 14;
        const cx = (L.x0 + L.x1) / 2;
        this.hostEvent({ k: 'laser', id: L.id, on: 0, pid });
        this.hear(cx, L.y - 20, 16 * TILE, 4);
        for (const g of (this.enemies && this.enemies.grunts) || []) if (!(g.ko > 0) && !g.cuff && Math.abs(g.x + 11 - cx) < 18 * TILE && Math.abs(g.y + g.h - L.y) < 6 * TILE) { g.hunt = Math.max(g.hunt || 0, 6); g.lastSeenX = cx; }
        break;
      }
      case 'plate': {
        const k = (R.platesDef || []).find((p) => p.id === r.id);
        if (!k || R.doors[k.opens].open) return;
        this.hostEvent({ k: 'plate', door: k.opens });
        break;
      }
      case 'escape': {
        if (!R.exitOpen || pl.dib || pl.es) return;
        this.hostEvent({ k: 'escaped', pid, name });
        break;
      }
      default: break;
    }
  }

  selfView() {
    const b = this.me.body, m = this.me;
    return { pid: m.pid, x: b.x, y: b.y, w: b.w, h: b.h, f: b.facing, cr: m.crouch ? 1 : 0, dn: m.downed ? 1 : 0, hd: m.hidden, es: m.escaped ? 1 : 0, out: m.out ? 1 : 0, dib: m.isDiboy ? 1 : 0, car: m.carry, hp: m.hp };
  }

  allPlayerViews() {
    const list = [];
    if (this.scene === 'round') list.push(this.selfView());
    for (const p of this.players.values()) if (p.seen && p.rm === 'round') list.push(p);
    return list;
  }

  // racket / lunge on the host
  hostMelee(pid, pl, r) {
    const E = this.enemies; if (!E) return;
    const lk = (this.roster.get(pid) || {}).look || {};
    const cd = charDef(lk.char), tool = kitOf(lk).tool;
    const big = (cd.id === 'chloe' ? 1.3 : 1) * tool.reach;
    const f = r.f === -1 ? -1 : 1;
    const dir = r.dir === 'up' || r.dir === 'down' ? r.dir : 'side';
    const fin = !!r.fin && dir === 'side';
    const box = swingBox(pl, f, dir, big, fin);
    let hitAny = false;
    // v2.35: a swing stops at walls and floors: it only lands on what you could reach in a straight line
    const w = this.world, hx = pl.x + pl.w / 2, hy = pl.y + 16;
    const reach = (o) => { const ox = o.x + (o.w || 0) / 2, oy = o.y + (o.h || 0) / 2; return w.los(hx, hy, ox, oy) || w.los(hx, hy, ox, o.y + 4) || w.los(hx, pl.y + pl.h - 6, ox, o.y + (o.h || 0) - 6); };
    // Enforcer player hit by a survivor
    if (!pl.dib) {
      for (const o of this.allPlayerViews()) {
        if (o.dib && aabb(box, o) && reach(o)) { this.hostEvent({ k: 'stun', pid: o.pid, t: fin ? 2.2 : 1.6 }); this.hostEvent({ k: 'fx', text: 'BONK!', x: o.x + o.w / 2, y: o.y - 10, c: '#9b3fb5', s: 'hit', shake: 5 }); hitAny = true; }
      }
    }
    const en = r.noEnf ? null : E.enf;
    if (en && !pl.dib && aabb(box, en) && reach(en) && en.immune <= 0 && en.st !== 'wait') {
      // hitting him mid-leap is a counter: a longer stun
      const counter = !!en.leap || en.lungeT > 0;
      en.stun = (fin ? 2.2 : 1.6) + ((tool.base === 'bat' || tool.base === 'sledge') ? 0.4 : 0) + (counter ? 1.2 : 0); en.immune = 4.5; en.st = 'stunned'; en.leap = null; en.kx = f * (fin ? 420 : 260);
      this.hostEvent({ k: 'fx', text: counter ? 'COUNTER!' : fin ? 'KA-BONK!' : 'BONK!', x: en.x + en.w / 2, y: en.y - 10, c: '#9b3fb5', s: 'hit', shake: 6 });
      this.hostEvent({ k: 'grade', pid, g: counter ? 'counter' : 'stun' });
      hitAny = true;
    } else if (en && !pl.dib && aabb(box, en) && reach(en) && en.immune > 0) {
      this.hostEvent({ k: 'fx', text: 'NOPE', x: en.x + en.w / 2, y: en.y - 10, c: '#2b2b2b' });
    }
    for (const d of E.drones) {
      if (d.dead) continue;
      if (aabb(box, d.baby ? { x: d.x - 12, y: d.y - 9, w: 24, h: 18 } : { x: d.x - 18, y: d.y - 14, w: 36, h: 28 }) && reach({ x: d.x, y: d.y })) { this.damageDrone(d, fin ? 2 : 1); d.x += f * 34; d.fl = 0.15; hitAny = true; }
    }
    for (const tu of E.turrets || []) {
      if (tu.off > 0) continue;
      if (aabb(box, { x: tu.x - 14, y: tu.y - 6, w: 28, h: 26 }) && reach({ x: tu.x, y: tu.y + 8 })) { this.damageTurret(tu, fin ? 2 : 1); hitAny = true; }
    }
    for (const tk of E.ticks || []) {
      if (tk.ko > 0) continue;
      if (tk.on === pid || (aabb(box, { x: tk.x - 4, y: tk.y - 4, w: tk.w + 8, h: tk.h + 8 }) && reach(tk))) { this.knockTick(tk, f); hitAny = true; }
    }
    for (const g of E.grunts) {
      if (g.ko > 0) continue;
      if (aabb(box, g) && reach(g)) {
        // shield troopers block hits from the front; hit them from behind, from above, or break the guard with a finisher
        const front = Math.sign((pl.x + pl.w / 2) - (g.x + 11)) === g.f;
        if (g.type === 'shield' && front && dir === 'side' && !(g.guardT > 0)) {
          if (fin) this.guardBreak(g, f);
          else { this.hostEvent({ k: 'fx', text: 'BLOCK', x: g.x + 11 + g.f * 14, y: g.y + 16, c: '#9aa0b8', s: 'clink' }); if (!r.noEnf) this.hostEvent({ k: 'push', pid, vx: f * -260 }); /* v2.39: Stan's or Chloe's blocked hit no longer shoves you */ }
          hitAny = true; continue;
        }
        // v2.18: an unaware soldier hit from behind goes down in one hit
        const unaware = !(g.hunt > 0) && !(g.aim > 0) && !(g.daze > 0) && !g.cuff && !front;
        if (unaware) g.hp = 0;
        g.hp = (g.hp ?? 3) - (fin ? tool.fin : tool.dmg) - (r.ch && fin ? 1 : 0); g.fl = 0.15; g.kx = f * (fin ? 380 : 220) * ((tool.base === 'bat' || tool.base === 'sledge') ? 1.3 : 1); g.fireT = Math.max(g.fireT, 0.9); g.aim = 0;
        if (r.ch && fin) { g.kx *= 1.5; g.daze = Math.max(g.daze || 0, 0.8); }
        if (g.hp <= 0) { this.koGrunt(g); this.R.kos = (this.R.kos || 0) + 1; this.koLoot(g); g.hp = this.gruntHp(g); this.hostEvent({ k: 'fx', text: tool.base === 'pan' ? 'CLANG!' : 'WHAM!', x: g.x + 11, y: g.y - 10, c: '#e2453c', s: 'hit', shake: 5 }); this.hostEvent({ k: 'hitfx', x: g.x + 11, y: g.y + 14, big: 1 }); this.hostEvent({ k: 'grade', pid, g: 'ko' }); }
        else { this.hostEvent({ k: 'fx', text: fin ? 'THWACK!' : 'WHACK', x: g.x + 11, y: g.y - 10, c: '#ee8a2c', s: 'hit', shake: 2 }); this.hostEvent({ k: 'hitfx', x: g.x + 11, y: g.y + 14, big: 0 }); }
        hitAny = true;
      }
    }
    // v2.18: smash a laser post and that tripwire stays off
    for (const L of this.R.lasers || []) {
      if (L.dead) continue;
      const ph = L.high ? 42 : 16;
      if ([L.x0 + 3, L.x1 - 3].some((px) => aabb(box, { x: px - 6, y: L.y - ph, w: 12, h: ph }))) { L.dead = 1; L.on = 0; this.hostEvent({ k: 'laser', id: L.id, on: 0, smash: 1 }); hitAny = true; }
    }
    // bat enemy bullets and bombs back (like Chloe in the comic)
    // a parry: graded by how close the bullet was when you swung (like a shot's release timing)
    const pcx = pl.x + pl.w / 2, pcy = pl.y + pl.h / 2;
    for (const p of E.proj) {
      if (p.o !== 'e') continue;
      // v2.15: no batting bullets back. A swing can still knock a drone's bomb away
      if (p.k === 'bullet') continue;
      const inBox = p.x > box.x - 10 && p.x < box.x + box.w + 10 && p.y > box.y - 10 && p.y < box.y + box.h + 10;
      let tti = 9;
      if (p.k === 'bullet' && Math.sign(p.vx) === -Math.sign(p.x - pcx) && Math.sign(p.x - pcx) === f && Math.abs(p.y - pcy) < 38) tti = (Math.abs(p.x - pcx) - pl.w / 2) / Math.max(1, Math.abs(p.vx));
      if (!inBox && !(tti < 0.34 * tool.parry && tti > -0.06)) continue;
      if (p.k === 'bullet') {
        const exW = 0.12 * tool.parry;
        const gr = tti === 9 ? 'early' : tti > exW ? 'early' : tti < -0.025 ? 'late' : 'ex';
        p.o = pid; p.t = 0;
        if (gr === 'ex') { p.vx = f * 980; p.vy = 0; p.par = 1; this.hostEvent({ k: 'fx', text: 'PARRY!', x: p.x, y: p.y - 6, c: '#5dff7a', s: 'parry', shake: 4 }); }
        else { p.vx = f * 620; p.vy = -40; this.hostEvent({ k: 'fx', text: 'PING!', x: p.x, y: p.y, c: '#5b9bd5', s: 'clink' }); }
        this.hostEvent({ k: 'grade', pid, g: gr, tti: Math.round(Math.min(0.4, tti) * 1000) });
      } else {
        p.o = pid; p.vx = f * 380; p.vy = -520; p.t = 0; p.fz = null; p.b = 0;
        this.hostEvent({ k: 'fx', text: 'PING!', x: p.x, y: p.y, c: '#5b9bd5', s: 'clink' });
      }
    }
    if (!hitAny) return;
  }

  // v2.12: broken machines leave scrap where they land
  robotScrap(x, y, n) {
    const gy = this.world.groundBelow(x, y);
    if (gy == null || gy - y > 16 * TILE) return;
    this.hostEvent({ k: 'loot', n, x: Math.round(x), y: Math.round(gy) });
  }
  damageDrone(d, n) {
    d.hp -= n;
    this.hostEvent({ k: 'fx', text: d.hp <= 0 ? 'KRSSH!' : 'TINK', x: d.x, y: d.y - 20, c: '#2aa198', s: d.hp <= 0 ? 'boom' : 'clink' });
    if (d.hp <= 0) { this.jobTick('drones'); { const b = this.me && this.me.body; if (b && Math.abs(d.x - b.x) < 10 * TILE && Math.random() < 0.6) setTimeout(() => this.chat('drone'), 700); }
      d.dead = 40; d.alert = 0; d.hitT = 0; this.robotScrap(d.x, d.y, 2 + ((d.id | 0) % 2)); { const gy = this.world.groundBelow(d.x, d.y); if (gy != null && gy - d.y < 14 * TILE) this.hostEvent({ k: 'bodyc', d: d.id, x: Math.round(d.x), y: Math.round(gy) }); } this.hostEvent({ k: 'boom2', x: Math.round(d.x), y: Math.round(d.y), s: d.kind === 'snitch' ? 0.8 : 1 }); }
    else { d.hitT = 5; d.blind = 1.2; } // v2.18: a hit also knocks its light out for a moment. v2.12: hurt and then left alone for 5 seconds, it radios for backup
  }

  // ---------------------------------------------------------------- update
  update(dt) {
    this.time += dt;
    const { held, pressed } = this.env.input.poll();
    // v2.15: Tab opens the map, a second Tab zooms in on where you are, a third closes it
    if (pressed.map && !this.env.ui.modalOpen()) { if (!this.mapOpen) { this.mapOpen = true; this.mapZoom = false; } else if (!this.mapZoom && this.scene === 'round') this.mapZoom = true; else { this.mapOpen = false; this.mapZoom = false; } }
    if (pressed.inv) { const ui = this.env.ui; if (ui.invOpen && ui.invOpen()) ui.close(); else if (!ui.modalOpen() && this.scene) { this.mapOpen = false; ui.inventory(); } }
    // v2.35: Esc on the Tab map closes the map (it used to open the pause menu on top of it)
    if (pressed.pause) { if (this.mapOpen && !this.env.ui.modalOpen()) { this.mapOpen = false; this.mapZoom = false; } else this.env.ui.togglePause(); }
    const blocked = this.env.ui.modalOpen() || this.paused;
    const inp = blocked ? { held: {}, pressed: {} } : { held, pressed };
    if (this.mapOpen && !blocked) { inp.held = {}; inp.pressed = { map: pressed.map }; }

    // solo: pausing or watching a cutscene freezes the raid
    if ((this.paused || this.cutscene || (this.env.ui.invOpen && this.env.ui.invOpen())) && this.isSolo() && this.scene === 'round') { this.updateFx(dt); return; }
    const R = this.R;
    if (R) {
      const pd = this.sv.pend; if (pd && !R.ended) { pd.sc = this.me.scrapsRound | 0; pd.loot = (R.newLoot || []).slice(); }
      if (R.introT > 0) { R.introT -= dt; if (R.introT <= 0) R.started = true; }
      R.t += dt;
      if (!R.ended) {
        if (R.escapeT > 0) R.escapeT = Math.max(0, R.escapeT - dt);
      }
    }
    const frozen = this.hitStop > 0;
    if (frozen) this.hitStop -= dt;
    // a perfect parry in a solo raid slows the world for a breath
    // v2.35: you move in the slow-down too (it used to freeze you for half a second)
    if (!frozen && this.slowT > 0) { this.slowT -= dt; dt *= 0.45; }
    this.updateMe(dt, inp);
    this.updateRemotes(dt);
    if (this.net.isHost && R && !R.ended && !frozen) this.hostUpdate(dt);
    else if (R) this.clientDead(dt);
    if (this.scene === 'hq') this.updateRange(dt);
    if (this.scene === 'hq' && this.tut) this.updateTutorial(dt, inp);
    // network out
    this.stT -= dt;
    if (this.stT <= 0) {
      this.stT = SNAP_RATE;
      if (this.net.isHost) this.sendSnap();
      else this.net.send({ t: 'st', s: this.myState() });
    }
    this.updateFx(dt);
    this.updateFight(dt);
    if (this.net.isHost && this.spar && (this.scene !== 'hq' || this.time - this.spar.at > 90 || !this.roster.has(this.spar.a) || !this.roster.has(this.spar.b))) this.hostEvent({ k: 'sparend', win: null, sa: this.spar.sa, sb: this.spar.sb });
    if (this.scene === 'round' && ((this.hintT = (this.hintT || 0) + dt) > 0.5)) { this.hintT = 0; this.shieldHint(); this.tipTick(); if (this.net.isHost) this.idleTalk(0.5); }
    // v2.15: parts you have seen are remembered, so the map and the bearing strip can show them
    if (R && this.scene === 'round' && !this.me.isDiboy) {
      const b = this.me.body, cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      R.seenIt = R.seenIt || {};
      for (const it of R.items) if (!it.carrier && Math.abs(it.x - cx) < 330 && Math.abs(it.y - cy) < 190) R.seenIt[it.id] = 1;
      R.seenCamp = R.seenCamp || {}; R.seenHide = R.seenHide || {};
      for (const c of R.camps || []) if (Math.abs(c.x - cx) < 330 && Math.abs(c.y - cy) < 190) R.seenCamp[c.id] = 1;
      if (R.vault && !R.seenVault && Math.abs(R.vault.x - cx) < 400 && Math.abs(R.vault.y - cy) < 220) R.seenVault = 1;
      if (R.tags) { R.seenTag = R.seenTag || {}; for (const T of R.tags) if (Math.abs(T.x - cx) < 330 && Math.abs(T.y - cy) < 190) R.seenTag[T.id] = 1; }
      for (const c of R.closets || []) if (Math.abs(c.x - cx) < 330 && Math.abs(c.y - cy) < 190) R.seenHide[c.id] = 1;
    }
    if (R && R.dealer && R.dealer.freed) this.updateDealer(dt);
    if (R && this.scene === 'round') this.recordTrails();
    // v2.24: a map marker clears once you get there
    if (R && R.marks && R.marks.length && this.me && !this.mapOpen) { const b = this.me.body, cx = b.x + b.w / 2, cy = b.y + b.h / 2; for (const q of R.marks) if ((q.pid ?? this.me.pid) === this.me.pid && !q.gone && Math.abs(q.x - cx) <= 1.5 * TILE && Math.abs(q.y - cy) <= 2 * TILE) { q.gone = 1; this.req({ k: 'markoff', n: q.n }); } }
    if (this.pings && this.pings.length) { for (const q of this.pings) q.t += dt; this.pings = this.pings.filter((q) => q.t < 5); }
    if (R && R.camps && R.camps.length) { this.updatePrisoners(dt); if (this.net.isHost && this.enemies) this.updateRecapture(dt); }
    if (R && R.dealer && this.net.isHost && this.enemies) this.updateDealerRecapture(dt);
    if (R && R.heli && this.net.isHost) this.updateHeli(dt);
    // v2.13: after a trade Bram walks off and is gone once he is out of sight
    if (R && R.packer && R.packer.leave && !R.packer.gone) { const P = R.packer; P.leave.t += dt; P.x += P.leave.f * 70 * dt; P.f = P.leave.f; if (P.leave.t > 1.2 && (Math.abs(P.x - this.me.body.x) > 13 * TILE || P.leave.t > 9)) P.gone = true; }
    if (R && !R.stanChecked && R.started !== false && this.scene === 'round') {
      R.stanChecked = 1;
      const m0 = this.me;
      if (this.isSoloRound() && (this.sv.friends || []).includes('stan') && !m0.isDiboy && (m0.look || {}).char !== 'stan' && (R.ch.free || R.ch.n >= 3)) this.spawnStan(m0.body.x + m0.body.w / 2 - 30, m0.body.y + m0.body.h);
      // v2.13: once you have found Chloe she comes along too, and spots trouble for you
      if (this.isSoloRound() && (this.sv.friends || []).includes('chloe') && !m0.isDiboy && (m0.look || {}).char !== 'chloe' && (R.ch.free || R.ch.n >= 4 || (R.ch.n === 3 && !FRIEND_FIND_FIRST))) this.spawnStan(m0.body.x + m0.body.w / 2 - 56, m0.body.y + m0.body.h, 'chloe');
    }
    // v2.15: if Stan walked off on you in Chapter 2, he sometimes turns up in Free Roam looking for a fight
    if (R && !R.rivalChecked && R.started !== false && this.scene === 'round') {
      R.rivalChecked = 1;
      const m0 = this.me, rr = mulberry32(((R.cfg.seed | 0) ^ 0x5bd1e995) >>> 0);
      if (this.isSoloRound() && R.ch.free && this.sv.stanHate && !m0.isDiboy && (m0.look || {}).char !== 'stan' && (rr() < 0.4 || (typeof window !== 'undefined' && window.__overrunForceRival))) {
        const sp = R.spawn, far = R.closets.filter((c) => Math.hypot(c.x - sp.x, c.y - sp.y) > 16 * TILE);
        const c = far[Math.floor(rr() * far.length) % Math.max(1, far.length)];
        if (c) { this.spawnStan(c.x + 30, c.y, 'rival'); Object.assign(R.rival, { who: 'stan', rival: 1, hp: 3, stunT: 0, awake: 0, hitCd: 0 }); }
      }
    }
    if (R && R.rival) this.updateRival(dt);
    if (R && this.scene === 'round') this.updateChat(dt);
    if (R && R.stan) this.updateStan(dt);
    if (R && R.chloe) this.updateStan(dt, R.chloe);
    if (this.hits) { for (const h of this.hits) h.t += dt; this.hits = this.hits.filter((h) => h.t < 0.32); }
    if (this.lootPanel) { const L = this.lootPanel; L.t += dt; if (L.t > lootLife(L)) this.lootPanel = null; }
    if (this.lootFx) { for (const l of this.lootFx) l.t += dt; this.lootFx = this.lootFx.filter((l) => l.t < 1.8); }
    if (this.camSnapNext) { this.camSnapNext = false; this.snapCam(); } else this.updateCam(dt);
    if (this.scene === 'round' && R && !R.ended) this.discoverRoom();
  }

  updateMe(dt, inp) {
    { const G = this.me.ghosts; if (G && G.length) { for (const gh of G) gh.t += dt; this.me.ghosts = G.filter((gh) => gh.t < gh.life); } }
    { const ps = this.me.pendSearch; if (ps && (ps.t -= dt) <= 0) { this.me.pendSearch = null; this.toast('The search did not go through. Try again.'); } }
    const m = this.me, b = m.body, R = this.R, w = this.world;
    const h = inp.held, p = inp.pressed;
    // v2.33: Hit while aiming a lure puts the lure away instead of swinging
    if (m.lureAim && p.attack) { m.lureAim = null; sfx('click', 0.5); this.caption('Put the lure away.', 'me'); p.attack = false; }
    m.invuln = Math.max(0, m.invuln - dt);
    m.swingT = Math.max(0, m.swingT - dt); m.swingCd = Math.max(0, m.swingCd - dt); m.shootT = Math.max(0, (m.shootT || 0) - dt);
    m.shootCd = Math.max(0, m.shootCd - dt); m.throwCd = Math.max(0, m.throwCd - dt);
    m.emoteT = Math.max(0, m.emoteT - dt);
    m.dodgeT = Math.max(0, (m.dodgeT || 0) - dt);
    for (let i = 1; i <= EMOTES.length; i++) if (p['e' + i]) this.req({ k: 'emote', n: i - 1 });
    if (p.ping && this.scene === 'round' && !m.isDiboy) this.pingAhead();
    if (p.emote && this.env.ui && this.env.ui.emotePicker && !this.env.ui.modalOpen()) this.env.ui.emotePicker(EMOTES, (i) => this.req({ k: 'emote', n: i }));

    if (R && (R.introT > 0)) { m.anim = 'idle'; return; }
    if (m.escaped || m.out) { this.spectateInput(p); return; }
    if (m.downed) {
      m.downT -= dt;
      b.vx = 0; stepBody(b, {}, w, dt, {}, []);
      m.anim = 'down';
      if (m.downT <= 0) {
        if (this.isSoloRound() && m.secondWind) {
          m.secondWind = false; m.downed = false; m.hp = m.maxHp; m.invuln = 2.5;
          this.placeAt(R.spawn); m.safe = null;
          this.toast('Second wind! You get one more try.');
          sfx('revive');
        } else { m.out = true; m.downed = false; this.toast(this.isSoloRound() ? 'Caught!' : 'You are out for this round. Watch your team!'); }
      }
      return;
    }
    if (m.stun > 0) { m.stun -= dt; stepBody(b, {}, w, dt, {}, []); m.anim = 'stun'; return; }
    // v2.15: stay out of trouble for 35 seconds and one heart comes back
    if (this.scene === 'round' && !m.isDiboy && m.hp > 0 && m.hp < m.maxHp && this.time - (this.hurtAt ?? -99) > 25 && this.time - (m.regenAt ?? -99) > 25) {
      m.hp++; m.regenAt = this.time; sfx('heal'); this.addTalk('Feeling a bit better.', b.x + b.w / 2, b.y - 14, 'me', 1.8);
    }

    // v2.11: held up by the Enforcer: you dangle and kick, then he throws you or drops you
    if (m.lifted) {
      const L = m.lifted; L.t += dt; m.anim = 'dangle';
      b.x = L.ex + L.f * 30 - b.w / 2; b.y = L.ey - 16 + Math.sin(L.t * 9) * 1.5; b.vx = b.vy = 0; b.facing = -L.f;
      if (L.t >= L.dur) {
        m.lifted = null;
        // v2.16: either way he throws you, and you hit the floor hard before you can get up
        if (L.kind === 'grab') { b.vx = L.f * 520; b.vy = -380; b.onGround = false; m.invuln = Math.max(m.invuln, 1.6); m.thrown = 'grab'; }
        else { b.vx = L.f * 360; b.vy = -300; b.onGround = false; m.thrown = 'caught'; m.invuln = Math.max(m.invuln, 3); }
      }
      return;
    }
    if (m.thrown) {
      stepBody(b, {}, w, dt, {}, []); m.anim = b.onGround ? 'down' : 'thrown'; // v2.32: limp, like a ragdoll
      if (b.onGround) {
        const k = m.thrown; m.thrown = null; this.dust(b.x + b.w / 2, b.y + b.h, 8); this.addShake(5); sfx('land');
        if (k === 'caught') this.downMe(true); else { m.floorT = PLAYER_FLOOR + PLAYER_RISE; b.vx = 0; m.invuln = Math.max(m.invuln, 2.6); }
      }
      return;
    }
    // v2.39: on the floor for a moment, then a quick get-up (much quicker than a soldier's, so you are not stuck under fire)
    if (m.floorT > 0) { m.floorT -= dt; b.vx *= 0.8; stepBody(b, {}, w, dt, {}, []); m.anim = m.floorT > PLAYER_RISE ? 'down' : 'rise'; return; }
    // hiding in a closet
    // v2.21: moving no longer gets you out. Left and right pick which way you'd throw, T throws a lure from inside,
    // and E or Space gets you out
    if (m.hidden !== null) {
      m.anim = 'hide';
      if (h.left && !h.right) b.facing = -1; else if (h.right && !h.left) b.facing = 1;
      m.tossCd = Math.max(0, (m.tossCd || 0) - dt); m.hideTossT = Math.max(0, (m.hideTossT || 0) - dt);
      if (typeof m.hidden === 'number') this.lureAim(dt, h, p, b, true);
      if (m.lureAim) { /* aiming a lure from inside */ }
      else if (p.use || p.jump) { m.hidden = null; sfx('hide'); m.invuln = 0.3; }
      return;
    }

    const isDib = m.isDiboy;
    if (isDib && R && !R.released) { m.anim = 'idle'; stepBody(b, {}, w, dt, {}, []); return; }

    // lunge (Enforcer player attack)
    if (isDib && p.attack && m.swingCd <= 0) { m.lungeT = 0.28; m.swingCd = 1.2 * COOL; sfx('dash'); }
    const ctrl = {
      left: h.left, right: h.right, jumpPressed: p.jump, jumpHeld: h.jump, dashPressed: p.dash, grapplePressed: p.grapple, downPressed: p.down || (h.down && p.jump),
    };
    if (h.down && p.jump && b.onOneway) ctrl.jumpPressed = false;
    const anchors = R ? R.anchors : this.hqAnchors();
    const abil = m.abil || abilitiesFor(this.sv.chapters, this.sv.abilities);
    if (this.scene === 'hq') m.abil = { dash: this.sv.abilities.includes('dash'), walljump: this.sv.abilities.includes('walljump'), grapple: this.sv.abilities.includes('grapple'), double: this.sv.abilities.includes('double') };
    // v2.16: hold down on the ground to crouch: slow and low, and much harder for drones and soldiers to spot
    m.crouch = !isDib && !!h.down && b.onGround && !m.carry && (this.scene === 'round' || !!this.tut) && !(b.dashT > 0);
    // v2.18: run the same way on the ground for a moment and you pick up a little speed
    const dirH = (h.right ? 1 : 0) - (h.left ? 1 : 0);
    if (dirH && b.onGround && dirH === m.runDir && !m.crouch) m.runT = (m.runT || 0) + dt; else if (b.onGround || !dirH) { m.runT = 0; m.runDir = dirH; }
    const speedMul = (isDib ? 0.98 : (m.carry ? 0.92 : 1) * kitOf(m.look).armor.speed) * (m.crouch ? 0.55 : 1) * ((m.runT || 0) > 1.2 ? 1.08 : 1);
    if (m.lungeT > 0) { m.lungeT -= dt; b.vx = b.facing * 560; }
    const wasGround = b.onGround;
    stepBody(b, ctrl, w, dt, isDib ? { dash: false, walljump: false, grapple: false, double: false } : abil, anchors, speedMul);
    // v2.16: enemies are solid: you can't walk through a soldier or the Enforcer (a dash still slips past, and a knocked-out one is just lying there)
    if (!isDib && !(b.dashT > 0) && this.scene === 'round' && this.enemies) this.bumpEnemies(b, w);
    if (b.justJumped) { this.tutFlag('jump'); sfx('jump'); if (wasGround) this.dust(b.x + b.w / 2, b.y + b.h, 3); }
    if (b.justDoubleJumped) { sfx('djump'); this.burst(b.x + b.w / 2, b.y + b.h, '#fafafa', 6); }
    if (b.justWallJumped) { sfx('walljump'); }
    if (b.justDashed) { m.dodgeT = 0.22; sfx('dash'); this.addFx('WHOOSH', b.x + b.w / 2 - b.facing * 30, b.y + 10, '#5b9bd5', 0.5); this.dust(b.x + b.w / 2, b.y + b.h, 4); this.sparks(b.x + b.w / 2, b.y + b.h / 2, '#bfe4ff', 6, 0.7); (m.ghosts = m.ghosts || []).push({ x: b.x + b.w / 2, y: b.y + b.h, f: b.facing, t: 0, life: 0.28 }, { x: b.x + b.w / 2 - b.facing * 15, y: b.y + b.h, f: b.facing, t: -0.05, life: 0.26 }); }
    if (b.landed && !wasGround) { sfx('land'); this.dust(b.x + b.w / 2, b.y + b.h, (m.fallV || 0) > 650 ? 7 : 4); if ((m.fallV || 0) > 650) this.addShake(2); }
    m.fallV = b.onGround ? 0 : Math.max(m.fallV || 0, b.vy);
    if (ctrl.grapplePressed && b.grapple) sfx('grapple');
    // remember the last safe place you stood, so hazards put you back there (never stuck in a pit)
    if (b.onGround && !b.spike && this.safeGround(b)) m.safe = { x: b.x, y: b.y };
    if (b.onGround) m.pogoChain = 0;
    if (b.spike) { this.hurtMe(1); if (!m.downed) this.hazardRespawn(); }
    // fell out of the world: put back at spawn
    if (b.y > w.H * TILE + 200) this.placeAt(R ? R.spawn : { x: 4 * TILE, y: 10 * TILE });

    // animation state
    m.anim = b.grapple ? 'rope' : b.dashT > 0 ? 'dash' : b.wallDir ? 'wall' : !b.onGround ? (b.vy < 0 ? 'jump' : 'fall') : Math.abs(b.vx) > 30 ? 'run' : 'idle';
    // v2.13: kneel and rummage while you search a container and while its slots are being revealed
    if (m.rummageT > 0) { m.rummageT -= dt; if (!b.onGround || Math.abs(b.vx) > 40) m.rummageT = 0; }
    if (((m.searchT || 0) > 0 || m.rummageT > 0) && b.onGround && Math.abs(b.vx) <= 40 && m.anim === 'idle') m.anim = 'search';
    if (m.swingT > 0) m.anim = 'swing';

    if (isDib) return; // the Enforcer player can't use items, weapons or doors

    // attack: racket swing
    // v2.16: heavy weapons (bats, pans, wrenches, golf clubs, sledgehammers) charge up while you hold the button;
    // let go after half a second for a charged hit that lands like a finisher and hits harder
    const ctool = kitOf(m.look).tool, canCharge = CHARGE_BASES.has(ctool.base);
    let swingNow = false, charged = false;
    if (canCharge) {
      if (p.attack && m.swingCd <= 0 && !(m.charging > 0)) m.charging = 0.0001;
      if (m.charging > 0) {
        if (h.attack) { m.charging += dt; if (m.charging >= CHARGE_TIME && !m.chargeFull) { m.chargeFull = 1; sfx('clink', 0.6); } }
        else { charged = m.charging >= CHARGE_TIME; m.charging = 0; m.chargeFull = 0; swingNow = m.swingCd <= 0; }
      }
    } else {
      // v2.25: a press a moment too early is kept and swings the instant you can, so combos flow
      m.charging = 0; m.atkBuf = Math.max(0, (m.atkBuf || 0) - dt);
      if (p.attack && m.swingCd > 0 && m.swingCd < 0.2) m.atkBuf = 0.2;
      swingNow = (p.attack || m.atkBuf > 0) && m.swingCd <= 0; if (swingNow) m.atkBuf = 0;
    }
    if (swingNow) {
      m.combo = this.time - (m.lastSwingAt ?? -9) < (m.swingCdMax || 0.3) + 0.45 ? (m.combo % 3) + 1 : 1; // v2.39: the combo window grows with the wait
      m.lastSwingAt = this.time;
      const dir = h.up && !h.left && !h.right ? 'up' : h.down && !b.onGround ? 'down' : 'side';
      const fin = (charged || m.combo === 3) && dir === 'side';
      m.charged = charged && dir === 'side';
      m.swingDir = dir; m.swingFin = fin;
      const tool = kitOf(m.look).tool;
      m.lastAtk = this.time; m.swingT = 0.22; m.swingCd = meleeWait(tool, fin); m.swingCdMax = m.swingCd; sfx((tool.base === 'bat' || tool.base === 'sledge') ? 'swingHeavy' : 'swing');
      if (dir === 'side' && b.onGround) b.vx += b.facing * (fin ? 160 : 80);
      this.req({ k: 'hit', f: b.facing, dir, fin: fin ? 1 : 0, ch: m.charged ? 1 : 0 });
      if (m.charged) { this.addShake(5); this.burst(b.x + b.w / 2 + b.facing * 26, b.y + 18, '#ffd36b', 10); }
      this.localSwing(dir, fin); this.tutFlag('swing'); if (fin) this.tutFlag('charge');
    }
    // shoot corks
    if (p.shoot) {
      const gun = kitOf(m.look).gun.id === 'none' && this.scene === 'hq' ? kitItem('gun', 'popgun') : kitOf(m.look).gun;
      if (gun.id === 'none') { if (this.scene !== 'hq') this.toast('No sidearm yet. Search containers for one, then equip it in the inventory (M).'); }
      else if (m.corks <= 0) { sfx('deny'); this.voice([`I'm out of shots for the ${gun.name}.`]); }
      else if (m.shootCd <= 0) {
        m.shootCd = gun.cd * rarCd(gun) * COOL; m.shootCdMax = m.shootCd; if (this.scene !== 'hq') m.corks--;
        const up = h.up && !h.left && !h.right;
        m.lastAtk = this.time; m.shootT = 0.24; m.shootUp = up;
        const sp = gun.spd || 640;
        let vx = up ? 0 : b.facing * sp, vy = up ? -sp : -30;
        // v2.19: the shot snaps to the nearest enemy in front of you that you can see, up to 10 tiles away
        if (!up) { const tg = this.aimTarget(b); if (tg) { const ax = tg.x - (b.x + b.w / 2), ay = tg.y - (b.y + 14), L = Math.hypot(ax, ay) || 1; vx = ax / L * sp; vy = ay / L * sp; b.facing = Math.sign(ax) || b.facing; m.aimAt = { x: tg.x, y: tg.y, t: 0.35 }; } }
        this.tutFlag('shoot');
        if (this.scene === 'hq') this.localProj(b, vx, vy); else this.req({ k: 'shoot', vx, vy });
      }
    }
    if (p.grenade) {
      const gdt = kitOf(m.look).gadget;
      if (m.grenades <= 0) { sfx('deny'); this.voice([gdt.base === 'food' ? `No more ${gdt.name}. I'm starving.` : `I'm out of ${gdt.name}s. I need to find more.`]); }
      else if (gdt.base === 'food') {
        // v2.19: foods: eat one for hearts back
        if (m.hp >= m.maxHp || m.downed) { sfx('deny'); this.voice(["I'm not hungry right now."]); }
        else if (m.throwCd <= 0) { m.throwCd = m.throwCdMax = 1.2 * COOL; if (this.scene !== 'hq') m.grenades--; m.hp = Math.min(m.maxHp, m.hp + gdt.pw); sfx('heal'); this.burst(b.x + b.w / 2, b.y + 10, '#a8ff8f', 8); this.voice([`Mm. ${gdt.name}.`, 'That hit the spot.', 'Much better.']); }
      }
      else if (m.throwCd <= 0) {
        m.throwCd = 1.28 * rarCd(kitOf(m.look).gadget) * COOL; m.throwCdMax = m.throwCd; if (this.scene !== 'hq') m.grenades--; this.tutFlag('gadget');
        const vx = b.facing * 330 + b.vx * 0.4, vy = -520;
        if (this.scene === 'hq') this.localProj(b, vx, vy, kitOf(m.look).gadget.base); else this.req({ k: 'throw', vx, vy });
      }
    }
    m.tossCd = Math.max(0, (m.tossCd || 0) - dt);
    this.lureAim(dt, h, p, b, false);
    if (p.drop && m.carry) { this.dropCarry(); }
    // context interaction
    this.interact(dt, h, p);
    if (R) this.touchPickups();
  }

  hqAnchors() { return this.hqWorld.objects.filter((o) => o.type === 'anchor').map((o) => ({ x: o.gx * TILE + 16, y: o.gy * TILE + 16 })); }

  localProj(b, vx, vy, k = 'cork') {
    (this.localShots = this.localShots || []).push({ k, pw: FUSE[k] ? kitOf(this.me.look).gadget.pw : 1, x: b.x + b.w / 2, y: b.y + 18, vx, vy, t: 0 });
    if (k === 'cork') { sfx('pop'); this.addFx('POP!', b.x + b.w / 2 + b.facing * 24, b.y + 4, '#ee8a2c'); }
  }

  localSwing(dir = 'side', fin = false) {
    const m = this.me, b = m.body, R = this.R, E = this.enemies, w = this.world;
    const big = (charDef(m.look.char).id === 'chloe' ? 1.3 : 1) * kitOf(m.look).tool.reach;
    const box = swingBox(b, b.facing, dir, big, fin);
    let hit = false, hx = 0, hy = 0, spikeLike = false;
    const mark = (x, y) => { hit = true; hx = x; hy = y; };
    if (R) {
      for (const c of R.crates) if (!c.broken && aabb(box, { x: c.gx * TILE, y: c.gy * TILE, w: TILE, h: TILE })) { this.req({ k: 'crate', id: c.id }); mark((c.gx + 0.5) * TILE, (c.gy + 0.5) * TILE); break; }
    }
    if (E && this.scene === 'round') {
      for (const d of E.drones) if (!d.dead && aabb(box, { x: d.rx - 18, y: d.ry - 14, w: 36, h: 28 })) mark(d.rx, d.ry);
      for (const g of E.grunts) if (!(g.ko > 0) && aabb(box, { x: g.rx, y: g.ry, w: 22, h: 44 })) {
        const front = Math.sign((b.x + b.w / 2) - (g.rx + 11)) === g.f;
        if (g.type === 'shield' && front && dir === 'side' && !fin && !(g.guardT > 0)) { spikeLike = true; continue; }
        mark(g.rx + 11, g.ry + 20);
      }
      for (const tu of E.turrets || []) if (!tu.off && aabb(box, { x: tu.x - 14, y: tu.y - 6, w: 28, h: 26 })) mark(tu.x, tu.y + 6);
      const en = E.enf;
      if (en && this.R && this.R.released && aabb(box, { x: en.rx, y: en.ry, w: en.w, h: en.h })) mark(en.rx + en.w / 2, en.ry + 20);
      for (const p of this.players.values()) if (p.dib && p.seen && aabb(box, { x: p.rx, y: p.ry, w: p.w, h: p.h })) mark(p.rx + p.w / 2, p.ry + 20);
      const RV = R && R.rival;
      if (RV && !RV.gone && !RV.flee && RV.stunT <= 0 && aabb(box, RV.body)) { mark(RV.body.x + RV.body.w / 2, RV.body.y + 20); this.hitRival(); }
    }
    // a downward swing also bounces off spikes (pogo)
    let spike = false;
    if (dir === 'down') {
      for (let ty = Math.floor(box.y / TILE); ty <= Math.floor((box.y + box.h) / TILE); ty++)
        for (let tx = Math.floor(box.x / TILE); tx <= Math.floor((box.x + box.w) / TILE); tx++) if (w.tile(tx, ty) === T_SPIKE) spike = true;
    }
    if (spikeLike && !hit) { sfx('clink'); this.addShake(2); this.burst(b.x + b.w / 2 + b.facing * 30, b.y + 18, '#bfe7ff', 9); m.blockedAt = this.time; } // v2.25: sparks off the shield
    if (hit || spike) {
      this.hitStop = fin ? 0.09 : 0.055;
      this.addShake(fin ? 5 : 3);
      if (hit) { (this.hits = this.hits || []).push({ x: hx, y: hy, f: b.facing, dir, fin, t: 0, seed: Math.random() * 6 }); if (this.hits.length > 6) this.hits.shift(); this.burst(hx, hy, '#fff3c4', fin ? 12 : 7); this.star(hx, hy, fin ? 1.5 : 1.1); this.sparks(hx, hy, '#fff3c4', fin ? 12 : 7, fin ? 1.15 : 0.9); sfx('hit'); m.chain = this.time - (m.chainAt ?? -9) < 2.2 ? (m.chain || 0) + 1 : 1; m.chainAt = this.time; }
      else sfx('clink');
      if (dir === 'down') {
        b.vy = -660; b.jumping = false; b.airDash = true; b.canDouble = true; m.invuln = Math.max(m.invuln, 0.2);
        if (hit) m.pogoChain = (m.pogoChain || 0) + 1;
      }
      else if (dir === 'side' && hit) b.vx -= b.facing * (fin ? 120 : 60);
    }
    if (this.scene === 'hq') {
      const SP = this.spar;
      if (SP && (SP.a === m.pid || SP.b === m.pid)) { const op = this.players.get(SP.a === m.pid ? SP.b : SP.a); if (op && op.rx != null && aabb(box, { x: op.rx, y: op.ry, w: op.w || 18, h: op.h || 42 })) { this.req({ k: 'sparhit', f: b.facing }); this.burst(op.rx + 9, op.ry + 18, '#fff3c4', 8); sfx('hit'); this.hitStop = 0.05; } }
      for (const t of this.targets) if (!t.down && aabb(box, { x: t.x * TILE + 4, y: t.y * TILE - 64, w: 24, h: 64 })) this.hitTarget(t);
    }
  }

  // ----- tutorial: a guided first run in your HQ -----
  startTutorial() { if (this.scene !== 'hq') return; this.tut = { i: 0, t: 0, x0: this.me.body.x, flags: {}, done: false }; this.env.ui.tutorialBar && this.env.ui.tutorialBar(true); sfx('uiOpen'); }
  endTutorial(skipped) {
    if (!this.tut) return;
    this.tut = null; this.sv.tutorialDone = true; save();
    this.env.ui.tutorialBar && this.env.ui.tutorialBar(false);
    if (!skipped) { this.grade('TUTORIAL DONE', 'Take the door to start Chapter 1', 'g', { big: 1 }); sfx('ability'); }
  }
  tutFlag(k) { if (this.tut) this.tut.flags[k] = (this.tut.flags[k] || 0) + 1; }
  updateTutorial(dt, inp) {
    const T = this.tut, st = TUTORIAL[T.i]; if (!st) return;
    T.t += dt;
    const b = this.me.body, f = T.flags;
    let ok = false;
    switch (st.k) {
      case 'move': ok = Math.abs(b.x - T.x0) > 220; break;
      case 'jump': ok = (f.jump || 0) >= 2; break;
      case 'swing': ok = (f.swing || 0) >= 2; break;
      case 'toss': ok = (f.toss || 0) >= 1; break;
      case 'gadget': ok = (f.gadget || 0) >= 1; break;
      case 'crouch': T.cr = this.me.crouch ? (T.cr || 0) + dt : 0; ok = T.cr >= 0.8; break;
      case 'charge': ok = (f.charge || 0) >= 1; break;
      // no sidearm equipped: nothing to practise, so this step moves on by itself
      case 'shoot': ok = (f.shoot || 0) >= 1 || kitOf(this.me.look).gun.id === 'none'; break;
      default: ok = T.t > 1.2 && !!(inp.pressed.use || inp.pressed.jump); break;
    }
    if (ok && T.t > 0.6) {
      T.i++; T.t = 0; T.x0 = b.x; T.flags = {};
      sfx(T.i >= TUTORIAL.length ? 'deposit' : 'gradeOk');
      if (T.i >= TUTORIAL.length) this.endTutorial(false);
    }
  }

  hitTarget(t) {
    t.down = 3; this.rangeHits++; sfx('clink'); this.tutFlag('target');
    this.addFx(['NICE!', 'BULLSEYE!', 'POW!', 'YEAH!'][this.rangeHits % 4], t.x * TILE + 16, t.y * TILE - 80, '#4fae5b');
  }

  updateRange(dt) {
    for (const t of this.targets) if (t.down > 0) t.down = Math.max(0, t.down - dt);
    const shots = this.localShots || [];
    for (const s of shots) {
      s.t += dt;
      if (FUSE[s.k]) {
        if (lobStep(this.world, s, dt)) this.lobLand(s);
        if (s.fz == null || (s.fz -= dt) > 0) continue;
        s.t = 99;
        if (s.k !== 'grenade') { this.applyEvent({ k: s.k, x: s.x, y: s.y, pw: s.pw }); continue; }
        this.applyEvent({ k: 'boom2', x: s.x, y: s.y, s: Math.min(1.8, 1.1 * Math.sqrt(s.pw || 1)), g: 1 });
        for (const t of this.targets) if (!t.down && Math.abs(t.x * TILE + 16 - s.x) < 110 && Math.abs(t.y * TILE - 32 - s.y) < 110) this.hitTarget(t);
        continue;
      }
      const lob = s.k === 'bit' || s.k === 'rattle';
      if (lob) s.vy += 1400 * dt;
      s.x += s.vx * dt; s.y += s.vy * dt;
      const tx = Math.floor(s.x / TILE), ty = Math.floor(s.y / TILE);
      if (this.world.solidAt(tx, ty)) { if (lob) { s.vy *= -0.4; s.vx *= 0.6; s.y -= 4; } else s.t = 99; }
      if (!lob) for (const t of this.targets) if (!t.down && s.x > t.x * TILE && s.x < t.x * TILE + 32 && s.y > t.y * TILE - 64 && s.y < t.y * TILE) { this.hitTarget(t); s.t = 99; }
      if ((s.k === 'bit' || s.k === 'rattle') && s.t > 0.9) { s.t = 99; if (s.k === 'rattle') this.rattles.push({ x: s.x, y: s.y, t: 3 }); else { sfx('clatter'); this.noiseRings.push({ x: s.x, y: s.y, t: 0 }); } continue; }
    }
    this.localShots = shots.filter((s) => s.t < (FUSE[s.k] ? 8 : 2));
  }

  // what can I interact with right now?
  findInteract() {
    const m = this.me, b = m.body, R = this.R;
    const cx = b.x + b.w / 2, fy = b.y + b.h;
    const opts = [];
    const add = (o, x, y, rad) => { const d = dist(cx, fy - 16, x, y); if (d < rad) opts.push({ ...o, d }); };
    if (this.scene === 'hq') {
      for (const s of HQ_STATIONS) {
        let label = s.label;
        if (s.id === 'board') { const H = this.sv.campHaul || {}, n = (H.sc ? 1 : 0) + (H.items || []).length; label = n ? `E: collect what the camp found (${n})` : 'E: camp board and rank road'; }
        if (s.dealer) { const dd = dealerById(s.dealer); label = (this.sv.dealers || []).includes(dd.id) ? (dd.id === 'decor' ? `E: buy decorations from ${dd.name}` : `E: trade with ${dd.name} (${dd.short})`) : `Empty stall: rescue ${dd.name} in Chapter ${dd.ch}`; }
        add({ kind: 'station', id: s.id, label }, (s.x + s.w / 2) * TILE, 15 * TILE - 20, s.id === 'door' ? 84 : 60);
      }
      // v2.26: walk up to a friend in your HQ and spar: first to 3 hits wins, nobody loses anything
      if (!m.isDiboy) for (const [pid, p] of this.players) {
        if (pid === m.pid || p.rm !== 'hq' || p.rx == null) continue;
        const nm = (this.roster.get(pid) || {}).name || 'them', inv = this.sparAsk && this.sparAsk.from === pid && this.sparAsk.to === m.pid && this.time - this.sparAsk.at < 20;
        if (this.spar) continue;
        add({ kind: 'spar', pid, label: inv ? `E: accept ${nm}'s spar (first to 3 hits)` : `E: ask ${nm} to spar` }, p.rx + (p.w || 18) / 2, p.ry + (p.h || 42) - 16, 46);
      }
      (this.sv.prisoners || []).slice(0, HQ_FOLK_X.length).forEach((pp, i) => { const q = hqFolkPos(i, this.time); const pd = PRISONERS[pp.n]; if (pd) add({ kind: 'hqp', i, label: `E: talk to ${pd.name}` }, q.x, q.y - 22, 34); });
      return opts.sort((a, b) => a.d - b.d)[0] || null;
    }
    if (!R) return null;
    if (R.vault && !R.vault.open && !m.isDiboy) R.vault.sw.forEach((S, i) => { const lit = R.vault.on[i] != null && this.time - R.vault.on[i] <= VAULT_WINDOW; if (!lit) add({ kind: 'vsw', i, label: `E: turn the vault key (the other key must turn within ${VAULT_WINDOW} s)` }, S.x, S.y - 20, 54); });
    // v2.27: Korp posters around Free Roam: spray your tag over them
    if (R.free && R.tags && !m.isDiboy) { const got = this.sv.tags || []; for (const t of R.tags) if (!got.includes(t.id)) add({ kind: 'tag', id: t.id, label: `E: spray your tag over the Korp poster (+25 scrap, ${got.length + 1} of ${TAG_COUNT})` }, t.x, t.y + 30, 56); }
    // downed teammates
    for (const p of this.players.values()) if (p.dn && !p.out && p.seen) add({ kind: 'revive', pid: p.pid, label: `Hold E to help ${p.name} up` }, p.x + p.w / 2, p.y + p.h - 10, 70);
    for (const S of [R.stan, R.chloe]) if (S && S.cuffed && !S.gone) add({ kind: 'ffree', who: S.who, label: `Hold E: get the cuffs off ${charDef(S.who).name}`, pen: -30 }, S.body.x + S.body.w / 2, S.body.y + S.body.h - 12, 64);
    for (const c of R.closets) add({ kind: 'closet', id: c.id, label: 'E: hide' }, c.x, c.y - 30, 52);
    for (const d of Object.values(R.doors)) {
      if (d.open || !d.needs) continue;
      const it = ITEMS[d.needs];
      const has = m.carry === d.needs;
      if (has) add({ kind: 'door', id: d.id, label: `E: unlock the ${d.label}`, ok: has }, (d.gx + 0.5) * TILE, (d.gy + d.h) * TILE - 20, 76);
    }
    for (const s of Object.values(R.slots)) {
      const need = s.needs.filter((n) => !s.filled.includes(n));
      if (!need.length) continue;
      const has = m.carry && need.includes(m.carry);
      // v2.12: no "needs" banner: the goals panel and the icons over the slot already say what goes there
      if (has) add({ kind: 'slot', id: s.id, label: `E: put the ${ITEMS[m.carry].name} in the ${s.label}`, ok: has }, (s.gx + s.w / 2) * TILE, s.gy * TILE - 20, 30 + s.w * 18);
    }
    for (const it of R.items) if (!it.carrier) add({ kind: 'item', id: it.id, label: m.carry ? `E: swap for the ${ITEMS[it.kind].name}` : `E: pick up the ${ITEMS[it.kind].name}` }, it.x, it.y - 12, 54);
    for (const k of R.keypads || []) if (!R.doors[k.opens].open) add({ kind: 'keypad', label: 'E: type the password' }, (k.tx + 0.5) * TILE, k.ty * TILE - 30, 60);
    for (const [ni, k] of (R.notes || []).entries()) add({ kind: 'note', id: ni, label: 'E: read the note' }, (k.tx + 0.5) * TILE, k.ty * TILE - 16, 56);
    for (const pt of this.world.portals || []) add({ kind: 'portal', id: pt.id, label: `E: go into ${pt.label}`, pen: 40 }, (pt.tx + 0.5) * TILE, pt.ty * TILE - 16, 34);
    if (R.friend && R.friend.gone && !m.isDiboy) add({ kind: 'fgone', label: 'E: read the note', pen: 30 }, R.friend.x, R.friend.y - 22, 64);
    else if (R.friend && !R.friend.found && !R.friend.talking && !m.isDiboy) add({ kind: 'friend', label: R.friend.again ? `E: ${R.friend.who === 'stan' ? 'Stan' : 'Chloe'} is hiding here. Get ${R.friend.who === 'stan' ? 'him' : 'her'} out` : this.isSoloRound() ? 'E: someone is hiding here. Talk to them' : 'E: someone is hiding here. Get them out', pen: 30 }, R.friend.x, R.friend.y - 22, 64);
    if (R.packer && !R.packer.met && !m.isDiboy) add({ kind: 'packer', label: `E: pay Bram the Packer ${packCost(this.sv)} scrap for 6 stash slots`, pen: 30 }, R.packer.x, R.packer.y - 22, 64);
    if (!m.isDiboy) for (const c of R.camps || []) {
      if (c.keyAt) add({ kind: 'ckey', id: c.id, label: 'E: take the cage key', pen: -40 }, c.keyAt.x, c.keyAt.y - 10, 56);
      if (!c.open) add({ kind: 'cage', id: c.id, label: c.hasKey ? 'E: unlock the cage' : 'Locked cage: one of the guards has the key', pen: c.hasKey ? 0 : 20 }, c.x, c.y - 24, 72);
      else for (const p of c.pris) if (p.freed && p.by === m.pid && !(p.safe > 0)) add({ kind: 'pris', id: c.id, p: p.k, label: p.role ? `E: talk to ${PRISONERS[p.n].name}` : `E: give ${PRISONERS[p.n].name} scrap for cover`, pen: 40 }, p.x, p.y - 22, 46);
    }
    if (R.dealer && !R.dealer.freed && !R.dealer.have && !m.isDiboy) { const dd = dealerById(R.dealer.id); add({ kind: 'dealer', label: `E: cut ${dd.name} free (${dd.role})`, pen: 30 }, R.dealer.x, R.dealer.y - 22, 64); }
    // v2.32: with a full backpack (or no room left in your stash at camp) you can't start opening anything that holds loot
    const LBk = this.lootBlock(), LB = LBk === 'bag' ? 'Bag full: drop something first (M)' : LBk === 'stash' ? 'Stash full at camp: make room first (drop something in the inventory)' : null;
    // v2.33: knocked-out camp guards can be searched for the cage key. Nothing shows which one has it.
    if (!m.isDiboy && this.enemies) for (const gr of this.enemies.grunts) {
      if (gr.camp == null || !(gr.ko > 0.5) || gr.kSearched) continue;
      const cp = R.camps && R.camps[gr.camp]; if (!cp || cp.open || cp.hasKey) continue;
      const pv = gr._rd ? gr._rd.pts[2] : null, bx = pv ? pv.x : (gr.rx ?? gr.x) + 11, by = pv ? Math.max(pv.y, gr._rd.pts[8].y) : (gr.ry ?? gr.y) + 44;
      add({ kind: 'gsearch', gid: gr.id, label: 'Hold E: search the guard for the cage key', pen: 10 }, bx, by - 16, 62);
    }
    for (const c of R.caches || []) if (!c.open && c.body) {
      const E = this.enemies, gr = c.gid != null && E && E.grunts[c.gid], dr = c.did != null && E && E.drones[c.did];
      if (gr ? !(gr.ko > 0.5) : !(dr && dr.dead > 0)) continue;
      const pv = gr && gr._rd ? gr._rd.pts[2] : null, bx = pv ? pv.x : gr ? gr.x + 11 : (dr._wr ? dr._wr.x : c.x), by = pv ? Math.max(pv.y, gr._rd.pts[8].y) : c.y;
      add({ kind: 'cache', id: c.id, label: LB || `Hold E: search the ${c.body === 'drone' ? 'drone wreck' : 'soldier'}`, blocked: !!LB, pen: 20 }, bx, by - 16, 58);
    }
    for (const c of R.caches || []) if (!c.open && !c.body) add({ kind: 'cache', id: c.id, label: LB || (c.kind === 'chest' ? `Hold E: search the ${BOX_NAMES[boxKind(c)]}` : 'Hold E: crack open the Korp cache'), blocked: !!LB, pen: 20 }, c.x, c.y - 16, 58);
    return opts.sort((a, b) => a.d + (a.pen || 0) - b.d - (b.pen || 0))[0] || null;
  }

  // v2.9: a freed dealer follows whoever cut them loose, a step behind (looks only; every machine does the same)
  updateDealer(dt) {
    const d = this.R.dealer, m = this.me;
    // v2.16: caught by a soldier: cuffed, then marched back to where they were tied up
    if (d.cuffT != null) {
      d.cuffT = Math.max(0, d.cuffT - dt); d.walk = 0;
      const g = this.enemies && this.enemies.grunts[d.cuffBy];
      if (d.cuffT <= 0 && g && !(g.ko > 0)) { const tx = (g.rx ?? g.x) + 11 + (g.f || 1) * 20, dx = tx - d.x; if (Math.abs(dx) > 3) { d.x += Math.sign(dx) * Math.min(Math.abs(dx), 110 * dt); d.walk += dt; d.f = g.f || 1; } d.y += (((g.ry ?? g.y) + 44) - d.y) * Math.min(1, dt * 9); }
      return;
    }
    let p = null;
    if (d.by === m.pid) p = { x: m.body.x, y: m.body.y, w: m.body.w, h: m.body.h, f: m.body.facing, es: m.escaped, dn: m.downed };
    else { const q = this.players.get(d.by); if (q) p = { x: q.x, y: q.y, w: q.w || PLAYER_W, h: q.h || PLAYER_H, f: q.f || 1, es: q.es, dn: q.dn }; }
    // v2.35: whoever cut them free left the game: they follow the host instead of standing there for good
    if (!p && d.by !== m.pid) { const hp = [...this.players.values()].find((q) => q.pid === this.net.hostId); if (this.net.isHost || !hp) { d.by = m.pid; p = { x: m.body.x, y: m.body.y, w: m.body.w, h: m.body.h, f: m.body.facing, es: m.escaped, dn: m.downed }; } else { d.by = hp.pid; p = { x: hp.x, y: hp.y, w: hp.w || PLAYER_W, h: hp.h || PLAYER_H, f: hp.f || 1, es: hp.es, dn: hp.dn }; } if (d.wk) d.wk.key = null; }
    if (!p) return;
    if (p.es) { d.safe = Math.min(1, d.safe + dt * 2); return; }
    const tx = p.x + p.w / 2 - (p.f || 1) * 30, ty = p.y + p.h;
    const dx = tx - d.x, dy = ty - d.y;
    // v2.35: they really walk after you, over the floors and through the doors you used, like the people you free.
    // They used to glide through floors and jump straight to you when they fell behind.
    // the end of their route moves with you, so they never walk to where you were a moment ago
    { const W = d.wk, L = W && W.key === 'follow' && W.route && W.route[W.route.length - 1]; if (L && !L.door) { L.x = tx; L.y = ty; } }
    if (!p.dn && (Math.abs(dx) > 40 || Math.abs(dy) > 24)) this.walkRoute(d, dt, 1.15, () => this.followRoute(d, d.by, tx, ty), 'follow');
    else { this.walkRest(d, dt); d.walk = 0; }
    // v2.13: a rescued trader helps on the way out: carries scrap for you, points out things to search, and throws lures
    const R = this.R, E = this.enemies, dd = dealerById(d.id), mine = d.by === this.me.pid;
    d.sayT = Math.max(0, (d.sayT || 0) - dt); d.cd = Math.max(0, (d.cd ?? 6) - dt); d.spotT = (d.spotT ?? 5) - dt;
    if (mine) for (const sc of R.scraps) if (!sc.got && Math.abs(sc.x - d.x) < 22 && Math.abs(sc.y - (d.y - 20)) < 34) { sc.got = true; this.me.scrapsRound += 1; this.sv.scraps += 1; sfx('scrap', 0.5); this.pickFx(sc.x, sc.y, '#ffe066'); }
    if (mine && d.spotT <= 0) {
      d.spotT = 10; d.pointed = d.pointed || new Set();
      const c = (R.caches || []).find((q) => !q.open && !d.pointed.has(q.id) && Math.abs(q.x - d.x) < 10 * TILE && Math.abs(q.y - d.y) < 4 * TILE);
      if (c) { d.pointed.add(c.id); d.point = { x: c.x, y: c.y - 20, t: 2.6 }; this.addTalk(c.x < d.x ? 'Check that one, back there!' : 'That one looks worth a look!', d.x, d.y - 58, 'trader', 2.4, dd && dd.col); }
    }
    if (d.point) { d.point.t -= dt; if (d.point.t <= 0) d.point = null; }
    if (this.net.isHost && E && d.cd <= 0 && (d.lures ?? 3) > 0) {
      const hunter = E.grunts.find((gr) => !(gr.ko > 0) && (gr.hunt > 0 || gr.aim > 0) && Math.abs(gr.x + 11 - p.x) < 9 * TILE && Math.abs(gr.y + gr.h - (p.y + p.h)) < 3 * TILE);
      if (hunter) {
        const side = Math.sign(hunter.x + 11 - (p.x + p.w / 2)) || 1, lx = hunter.x + 11 + side * 5 * TILE, ly = this.world.groundBelow(lx, hunter.y) ?? hunter.y + hunter.h;
        d.lures = (d.lures ?? 3) - 1; d.cd = 12 * COOL; this.noiseAt('clatter', lx, ly - 2, 1.4);
        this.say(dd && dd.id === 'decor' ? 'Ooh, something shiny! ...for them, not me.' : 'I will draw them off. Go!', d.x, d.y - 58, 'trader', 2);
      }
    }
  }

  // v2.13: freed prisoners follow whoever opened their cage. A prisoner with scrap throws lures, one with a weapon fights.
  // v2.15: the Korp treat freed prisoners like players. A soldier who reaches one ties them up and they end up locked
  // back in the cage (and a guard has the key again). Prisoners with a weapon fight back, and soldiers shoot at them:
  // three hits and they don't make it. The Enforcer simply drags any freed prisoner he reaches back to the cage.
  updateRecapture(dt) {
    const R = this.R, E = this.enemies;
    for (const c of R.camps) for (const p of c.pris) {
      if (!p.freed || p.dead || p.hid || (p.safe || 0) > 0) continue;
      if (p.tied != null) {
        const g = E.grunts[p.tiedBy];
        if (!g || g.ko > 0) { this.hostEvent({ k: 'puntie', c: c.id, pk: p.k }); if (g) g.cuff = null; continue; }
        if (p.tied <= 0) {
          // walking them back: the soldier heads for the cage with the prisoner in front of him
          const dx = c.x - (g.x + 11);
          if (Math.abs(dx) > 30 && (g.cuff.t = (g.cuff.t || 0) + dt) < 25) this.gStep(g, Math.sign(dx), 72, dt, true);
          else { this.hostEvent({ k: 'plock', c: c.id, pk: p.k }); g.cuff = null; g.f = -Math.sign(dx) || g.f; }
        }
        continue;
      }
      for (const g of E.grunts) {
        if (g.ko > 0 || g.gunAt || g.help != null || g.cuff) continue;
        const gx = g.x + 11, dx = p.x - gx, dy = Math.abs(p.y - (g.y + 44));
        if (dy > 2 * TILE || Math.abs(dx) > 7 * TILE) continue;
        if (!(g.aim > 0)) { g.hunt = Math.max(g.hunt || 0, 2.5); g.lastSeenX = p.x; g.f = Math.sign(dx) || g.f; }
        if (p.role === 'weapon') {
          g.pShootT = (g.pShootT ?? 1.4) - dt;
          if (g.pShootT <= 0 && Math.abs(dx) < 6 * TILE && Math.sign(dx) === g.f) {
            g.pShootT = 1.7; this.hostEvent({ k: 'fx', text: 'BANG!', x: gx + g.f * 30, y: g.y, c: '#2b2b2b', s: 'bang' });
            if (Math.random() < 0.5) this.hostEvent({ k: 'phurt', c: c.id, pk: p.k });
          }
        } else if (Math.abs(dx) < 24 && !this.noRecap) { this.hostEvent({ k: 'pcatch', c: c.id, pk: p.k, g: g.id }); break; }
      }
      const en = E.enf;
      if (en && R.released && p.tied == null && Math.abs(en.x + en.w / 2 - p.x) < 28 && Math.abs(en.y + en.h - p.y) < 44) this.hostEvent({ k: 'plock', c: c.id, pk: p.k, enf: 1 });
    }
  }

  // v2.16: the same for a trader you cut free: a soldier who reaches them cuffs them and walks them back to their post
  updateDealerRecapture(dt) {
    const R = this.R, E = this.enemies, d = R && R.dealer; if (!d || !d.freed || (d.safe || 0) > 0 || !E) return;
    if (d.cuffT != null) {
      const g = E.grunts[d.cuffBy];
      if (!g || g.ko > 0) { this.hostEvent({ k: 'duntie' }); if (g) g.cuff = null; return; }
      if (d.cuffT <= 0) { const dx = d.hx - (g.x + 11); if (Math.abs(dx) > 30 && (g.cuff.t = (g.cuff.t || 0) + dt) < 25) this.gStep(g, Math.sign(dx), 72, dt, true); else { this.hostEvent({ k: 'dlock' }); g.cuff = null; } }
      return;
    }
    for (const g of E.grunts) {
      if (g.ko > 0 || g.gunAt || g.help != null || g.cuff) continue;
      const dx = d.x - (g.x + 11); if (Math.abs(dx) < 24 && Math.abs(d.y - (g.y + 44)) < 2 * TILE) { this.hostEvent({ k: 'dcatch', g: g.id }); break; }
      if (Math.abs(dx) < 7 * TILE && Math.abs(d.y - (g.y + 44)) < 2 * TILE && !(g.aim > 0)) { g.hunt = Math.max(g.hunt || 0, 2.5); g.lastSeenX = d.x; g.f = Math.sign(dx) || g.f; }
    }
  }
  followerOf(pid) {
    const m = this.me;
    if (pid === m.pid) return { x: m.body.x, y: m.body.y, w: m.body.w, h: m.body.h, f: m.body.facing, es: m.escaped, dn: m.downed, hd: m.hidden };
    const q = this.players.get(pid); return q ? { x: q.x, y: q.y, w: q.w || PLAYER_W, h: q.h || PLAYER_H, f: q.f || 1, es: q.es, dn: q.dn, hd: q.hd } : null;
  }
  updatePrisoners(dt) {
    const R = this.R, E = this.enemies, w = this.world, host = this.net.isHost;
    // v2.15: caged prisoners call out as you come near, and let you know what they think if you walk away
    { const m = this.me, b = m.body, mx = b.x + b.w / 2, my = b.y + b.h;
      if (!m.isDiboy && !m.out && !m.escaped) for (const c of R.camps) {
        if (c.open || !c.pris.length) continue;
        const dx = Math.abs(mx - c.x), near = dx < 6.5 * TILE && Math.abs(my - c.y) < 4 * TILE, far = dx > 9 * TILE || Math.abs(my - c.y) > 6 * TILE;
        c.begT = Math.max(0, (c.begT || 0) - dt);
        const p0 = c.pris[Math.floor(this.time / 7) % c.pris.length];
        if (near && c.begT <= 0) { c.begT = 9; c.met = 1; c.left = 0; c.begN = (c.begN || 0) + 1; this.addTalk(line('pris.beg'), p0.x, p0.y - 58, 'prisoner', 2.8); }
        else if (far && c.met && !c.left) { c.left = 1; c.met = 0; this.addTalk(line('pris.left'), p0.x, p0.y - 58, 'prisoner', 2.8); }
      } }
    for (const c of R.camps) for (const p of c.pris) {
      if (p.fl > 0) p.fl = Math.max(0, p.fl - dt);
      if (!p.freed) { p.walk = 0; continue; }
      if (p.dead) { p.walk = 0; p.fade = Math.min(1, (p.fade || 0) + dt * 0.8); continue; }
      if (p.tied != null) {
        p.tied = Math.max(0, p.tied - dt); p.walk = 0;
        const g = E && E.grunts[p.tiedBy];
        if (p.tied <= 0 && g && !(g.ko > 0)) {
          // cuffed and marched in front of the soldier
          const gx = (g.rx ?? g.x) + 11, tx = gx + (g.f || 1) * 20, dx = tx - p.x;
          if (Math.abs(dx) > 3) { p.x += Math.sign(dx) * Math.min(Math.abs(dx), 110 * dt); p.walk += dt; p.f = g.f || 1; }
          p.y += (((g.ry ?? g.y) + 44) - p.y) * Math.min(1, dt * 9);
        }
        continue;
      }
      let pl = this.followerOf(p.by);
      // v2.35: the player who freed them left the game: they go on with the nearest player still here instead of freezing
      if (!pl && host) { let best = this.me.pid, bd = Infinity; for (const v of this.allPlayerViews()) { if (v.dib) continue; const d = Math.abs(v.x - p.x) + Math.abs(v.y - p.y); if (d < bd) { bd = d; best = v.pid; } } p.by = best; if (p.wk) p.wk.key = null; pl = this.followerOf(p.by); }
      if (!pl) continue;
      if (pl.es) { p.safe = Math.min(1, (p.safe || 0) + dt * 2); continue; }
      if (p.wait) {
        // v2.19: at the exit they crouch down out of the way. With the scrap you gave them they build a camouflage cover
        // there and get under it; soldiers walk right past that
        const atExit = Math.abs(p.wait.x - p.x) <= 6 && Math.abs(p.wait.y - p.y) < 8;
        if (atExit && p.role === 'camo') {
          p.walk = 0; p.cower = 1;
          if (!(p.camo >= 1)) { p.camo = Math.min(1, (p.camo || 0) + dt / CAMO_BUILD); p.swing = (this.time * 3) % 1 < 0.5 ? 0.2 : 0; if (p.camo >= 1) { p.hid = 1; this.addTalk(PRISON_LINES.camo[(p.n + p.k) % PRISON_LINES.camo.length], p.x, p.y - 40, 'prisoner', 2.4); } }
          continue;
        }
        p.cower = atExit ? 1 : 0;
        // v2.19: they stop and turn to you while you talk to them
        if (this.convo && this.convo.pris === p) { p.walk = 0; p.f = Math.sign(this.me.body.x + this.me.body.w / 2 - p.x) || p.f; continue; }
        // v2.16: they walk to the exit themselves, ducking into a hiding spot if a soldier or a drone is onto them
        const E2 = this.enemies, near = (x, y, r) => Math.abs(x - p.x) < r * TILE && Math.abs(y - p.y) < 3 * TILE;
        const danger = E2 && (E2.grunts.some((g) => !(g.ko > 0) && (g.hunt > 0 || g.aim > 0) && near(g.x + 11, g.y + 44, 8)) || E2.drones.some((d) => !(d.dead > 0) && d.alert > 0 && Math.abs(d.x - p.x) < 7 * TILE));
        if (danger && !p.hid) { const sp = R.closets.filter((o) => near(o.x, o.y, 6)).sort((a, b2) => Math.abs(a.x - p.x) - Math.abs(b2.x - p.x))[0]; if (sp) { p.hideAt = sp.id; } }
        if (p.hideAt != null) {
          const H = R.closets[p.hideAt];
          if (!danger && p.hid && !(p.camo >= 1)) { p.hid = 0; p.hideAt = null; }
          else if (H && !p.hid) { if (this.walkTo(p, H.x, H.y, dt, 1.1, 'hide' + H.id)) { p.hid = 1; p.walk = 0; } else if (p.wk && p.wk.fail) { p.hideAt = null; p.wk = null; } continue; }
          else if (p.hid) continue;
        }
        // v2.23: they really walk there: back along the way you came (jumping where you jumped, through the doors you
        // used), and over the city's own floors where your path doesn't reach. Nobody slides through walls.
        if (this.walkRoute(p, dt, 1, () => this.escRoute(p), 'exit')) { p.walk = 0; p.going = 0; }
        continue;
      }
      // v2.16: when you hide, they hide too: in with you if there's room, otherwise the nearest spot of their own
      if (typeof pl.hd === 'number') {
        if (p.hideAt == null) {
          const mine = R.closets[pl.hd], cap = { dumpster: 3, shed: 2 }[mine && mine.kind] || 1;
          const inMine = 1 + R.camps.reduce((n, cc) => n + cc.pris.filter((o) => o !== p && o.hideAt === pl.hd).length, 0);
          if (mine && inMine < cap) p.hideAt = mine.id;
          else { const sp = R.closets.filter((o) => o.id !== pl.hd && Math.abs(o.x - p.x) < 14 * TILE && Math.abs(o.y - p.y) < 3 * TILE).sort((a, b2) => Math.abs(a.x - p.x) - Math.abs(b2.x - p.x))[0]; p.hideAt = sp ? sp.id : -1; }
        }
        const H = R.closets[p.hideAt];
        if (H && !p.hid) { if (this.walkTo(p, H.x, H.y, dt, 1.15, 'hide' + H.id)) { p.hid = 1; p.walk = 0; } else if (p.wk && p.wk.fail) { p.hideAt = -1; p.wk = null; } }
        else if (!H) p.walk = 0;
        continue;
      } else if (p.hideAt != null) { p.hideAt = null; p.hid = 0; }
      p.cd = Math.max(0, (p.cd || 0) - dt);
      let tx = pl.x + pl.w / 2 - (pl.f || 1) * (34 + (p.order || 0) * 20), sp = pl.dn ? 0 : 240;
      // a fighter goes after a soldier who is close to you
      let tgt = null;
      if (p.role === 'weapon' && E) {
        let bd = 6 * TILE;
        for (const g of E.grunts) { if (g.ko > 0) continue; const d = Math.abs(g.x + 11 - p.x); if (d < bd && Math.abs(g.y + g.h - p.y) < 2 * TILE) { bd = d; tgt = g; } }
        if (tgt) { tx = tgt.x + 11 - Math.sign(tgt.x + 11 - p.x) * 18; sp = 270; }
      }
      const dx = tx - p.x, ty = pl.y + pl.h, dy = ty - p.y;
      {
        // v2.23: they follow in your footsteps, walking and jumping where you did
        if (tgt) this.walkTo(p, tx, ty, dt, sp / 200, 'fight');
        else if (Math.abs(dx) > 10 || Math.abs(dy) > TILE) this.walkRoute(p, dt, sp / 200, () => this.followRoute(p, pl.pid ?? p.by, tx, ty), 'follow');
        else { p.walk = 0; this.walkRest(p, dt); }
        // v2.16: a hurt follower gets a heart back after a quiet spell
        if (!p.dead && (p.hp ?? 3) < 3 && this.time - (p.hitAt ?? 0) > 12) { p.hp = (p.hp ?? 3) + 1; p.hitAt = this.time; }
      }
      p.swing = Math.max(0, (p.swing || 0) - dt);
      if (!host) continue;
      if (tgt && p.cd <= 0 && Math.abs(tgt.x + 11 - p.x) < 30) {
        p.cd = 5 * COOL; p.f = Math.sign(tgt.x + 11 - p.x) || p.f;
        this.koGrunt(tgt); R.kos = (R.kos || 0) + 1; this.koLoot(tgt);
        this.hostEvent({ k: 'fx', text: 'WHAM!', x: tgt.x + 11, y: tgt.y - 10, c: '#a8ff8f', s: 'hit' });
        this.say(PRISON_LINES.hit[(p.n + (tgt.id | 0)) % 3], p.x, p.y - 58, 'prisoner', 2);
        p.swing = 0.3;
      }
      if (p.role === 'scrap' && p.uses > 0 && p.cd <= 0 && E) {
        // throw a lure when a soldier or drone near you is onto you, so it lands on the far side of them
        let foe = null;
        for (const g of E.grunts) if (!(g.ko > 0) && (g.hunt > 0 || g.aim > 0) && Math.abs(g.x + 11 - pl.x) < 10 * TILE && Math.abs(g.y + g.h - (pl.y + pl.h)) < 4 * TILE) { foe = { x: g.x + 11, y: g.y + g.h }; break; }
        if (!foe) for (const d of E.drones) if (!(d.dead > 0) && d.alert > 0 && dist(d.x, d.y, pl.x, pl.y) < 10 * TILE) { foe = { x: d.x, y: pl.y + pl.h }; break; }
        if (foe) {
          const side = Math.sign(foe.x - (pl.x + pl.w / 2)) || 1, lx = foe.x + side * 5 * TILE;
          const ly = w.groundBelow(lx, foe.y - 40) ?? foe.y;
          p.uses--; p.cd = 8 * COOL; p.swing = 0.3;
          this.noiseAt('clatter', lx, ly - 2, 1.4);
          this.say(PRISON_LINES.lure[(p.n + p.uses) % 3], p.x, p.y - 58, 'prisoner', 2);
        }
      }
    }
  }
  // ---------------------------------------------------------------- v2.23 walking with real collision
  // Everyone on foot who is not a soldier or the Enforcer (escapees) moves with a physics body like yours.
  // Your footsteps are recorded, so they can walk the way you went; doors you used are walked through.
  recordTrails() {
    const R = this.R; if (!R) return;
    const Tr = R.trail = R.trail || {};
    for (const v of this.allPlayerViews()) {
      if (v.dib || v.es || v.out) continue;
      const L = Tr[v.pid] = Tr[v.pid] || [], x = v.x + v.w / 2, y = v.y + v.h, last = L[L.length - 1];
      if (!last || Math.abs(x - last.x) > 20 || Math.abs(y - last.y) > 24) { L.push({ x, y }); if (L.length > 2000) L.splice(0, 200); }
    }
  }
  nearPortal(x, y) { return this.world.portals.some((q) => Math.abs((q.tx + 0.5) * TILE - x) < 2.5 * TILE && Math.abs(q.ty * TILE - y) < 2.5 * TILE); }
  navPoints(fx, fy, tx, ty) {
    const w = this.world; if (!w.nav) return null;
    const a = w.segUnder(fx, fy - 20), b = w.segUnder(tx, ty - 20); if (!a || !b) return null;
    const path = a === b ? [] : w.findPath(a, b, 3000, null, true); if (!path) return null;
    const pts = [];
    for (const e of path) { pts.push({ x: (e.ax + 0.5) * TILE, y: w.nav.segs[e.from].r * TILE }); pts.push({ x: (e.bx + 0.5) * TILE, y: w.nav.segs[e.to].r * TILE, door: e.portal ? 1 : 0 }); }
    pts.push({ x: tx, y: ty });
    return pts;
  }
  escRoute(p) {
    const R = this.R, T = (R.trail && R.trail[p.by]) || [], goal = p.wait;
    // v2.31: a way over the floors they can really walk and jump comes first; your own footsteps only where there is none
    // (your path can use gear they don't have, like a grapple or a wall jump)
    if (!this.escTrailFirst) { const nav = this.navPoints(p.x, p.y, goal.x, goal.y); if (nav && nav.length) return nav; }
    let iNear = -1, dn = Infinity;
    for (let i = 0; i < T.length; i++) { const d = Math.abs(T[i].x - p.x) + Math.abs(T[i].y - p.y) * 1.5; if (d < dn) { dn = d; iNear = i; } }
    let route = [];
    if (iNear >= 0 && dn < 4 * TILE) {
      let iEx = iNear, de = Infinity;
      for (let i = 0; i <= iNear; i++) { const d = Math.hypot(T[i].x - goal.x, T[i].y - goal.y); if (d < de) { de = d; iEx = i; } }
      route = T.slice(iEx, iNear + 1).reverse().map((q) => ({ ...q }));
      const end = route[route.length - 1] || { x: p.x, y: p.y };
      if (de > 3 * TILE) { const nav = this.navPoints(end.x, end.y, goal.x, goal.y); if (nav) route.push(...nav); else route.push({ x: goal.x, y: goal.y }); }
      else route.push({ x: goal.x, y: goal.y });
    } else route = this.navPoints(p.x, p.y, goal.x, goal.y) || [{ x: goal.x, y: goal.y }];
    return route;
  }
  followRoute(p, pid, tx, ty) {
    const R = this.R, T = (R.trail && R.trail[pid]) || [];
    let iNear = -1, dn = Infinity;
    for (let i = Math.max(0, T.length - 600); i < T.length; i++) { const d = Math.abs(T[i].x - p.x) + Math.abs(T[i].y - p.y) * 1.5; if (d < dn) { dn = d; iNear = i; } }
    if (iNear >= 0 && dn < 4 * TILE && iNear < T.length - 2) return [...T.slice(iNear + 1).map((q) => ({ ...q })), { x: tx, y: ty, soft: 1 }];
    return this.navPoints(p.x, p.y, tx, ty) || [{ x: tx, y: ty, soft: 1 }];
  }
  walkBody(p) {
    const W = p.wk = p.wk || {};
    const b = W.body;
    if (!b || Math.abs(b.x + b.w / 2 - p.x) > 3 || Math.abs(b.y + b.h - p.y) > 3) { W.body = makeBody(p.x - 9, p.y - 42, 18, 42); W.body.facing = p.f || 1; }
    return W.body;
  }
  unseenBy(x, y) { return this.allPlayerViews().every((v) => Math.abs(x - (v.x + v.w / 2)) > 12.5 * TILE || Math.abs(y - (v.y + v.h / 2)) > 8 * TILE); }
  walkRest(p, dt) { const b = this.walkBody(p), w = this.world; stepBody(b, {}, w, dt, {}, []); p.x = b.x + b.w / 2; p.y = b.y + b.h; p.vyv = b.vy; }
  walkTo(p, tx, ty, dt, sp = 1, key = 'to') { return this.walkRoute(p, dt, sp, () => [{ x: tx, y: ty }], key); }
  // walk along a list of points; true once at the end. Re-plans when the key changes or every few seconds.
  walkRoute(p, dt, sp, plan, key) {
    const w = this.world, b = this.walkBody(p), W = p.wk;
    W.age = (W.age || 0) + dt;
    // v2.35: a follow route is worked out again every second, but never in mid-air (a new plan halfway over a gap
    // used to steer them down into it)
    if (W.key !== key || !W.route || (key === 'follow' && W.age > 1 && b.onGround)) { W.key = key; W.route = plan() || []; W.i = 0; W.age = 0; W.best = Infinity; W.stuck = 0; W.fail = 0; }
    const R2 = W.route;
    // v2.31: a landing spot only counts once they stand on it (passing up through a thin floor is not landing)
    const landed = (q) => q.door == null || (b.onGround && Math.abs(q.y - (b.y + b.h)) < 6);
    while (W.i < R2.length - 1 && Math.abs(R2[W.i].x - (b.x + b.w / 2)) < 10 && Math.abs(R2[W.i].y - (b.y + b.h)) < 20 && landed(R2[W.i])) W.i++;
    const tg = R2[W.i];
    const fx = b.x + b.w / 2, fy = b.y + b.h;
    if (!tg) { this.walkRest(p, dt); p.walk = 0; return true; }
    const nx = R2[W.i + 1];
    // a door you walked through: they go through it too
    const door = nx && Math.hypot(nx.x - tg.x, nx.y - tg.y) > 4 * TILE ? this.world.portals.find((q) => Math.abs((q.tx + 0.5) * TILE - tg.x) < 2.5 * TILE && Math.abs(q.ty * TILE - tg.y) < 2.5 * TILE && Math.abs((q.to.tx + 0.5) * TILE - nx.x) < 2.5 * TILE && Math.abs(q.to.ty * TILE - nx.y) < 2.5 * TILE) : null;
    if (door && Math.abs((door.tx + 0.5) * TILE - fx) > 18) { R2[W.i] = { x: (door.tx + 0.5) * TILE, y: door.ty * TILE }; }
    if (door && Math.abs((door.tx + 0.5) * TILE - fx) <= 18 && Math.abs(door.ty * TILE - fy) < 40) {
      { const ox = (door.to.tx + 0.5) * TILE, oy = door.to.ty * TILE; if (typeof window !== 'undefined' && window.__dbgWalk) console.log('TRANSIT', Math.round(fx), Math.round(fy), '->', ox, oy, door.id); b.x = ox - b.w / 2; b.y = oy - b.h - 1; b.vx = b.vy = 0; W.i += 2; p.x = ox; p.y = oy; sfx('door', this.hearing(ox, oy) * 0.6); return false; }
    }
    W.px = fx; W.py = fy;
    const dx = tg.x - fx, dy = tg.y - fy, last = W.i >= R2.length - 1;
    const arrive = last && Math.abs(dx) < (tg.soft ? 10 : 7) && Math.abs(dy) < 26 && b.onGround;
    if (arrive) { b.vx *= 0.5; stepBody(b, {}, w, dt, {}, []); p.x = b.x + b.w / 2; p.y = b.y + b.h; p.walk = 0; p.vyv = b.vy; return true; }
    if (!last && Math.abs(dx) < (tg.door != null ? 24 : 14) && dy > -26 && dy < 36 && landed(tg)) { W.i++; return this.walkRoute(p, 0, sp, plan, key); }
    const inp = { left: dx < -5, right: dx > 5, jumpPressed: false, jump: false };
    // v2.31: under a ledge or a ceiling with the next point above: step out from under it first (to the nearer open
    // side), so the jump goes up past the edge instead of into the underside of it
    if (b.onGround && dy < -TILE) {
      const roofAt = (x) => { const c = Math.floor(x / TILE), r0 = Math.floor((b.y - 2) / TILE); for (let r = r0; r >= r0 - 2; r--) if (w.solidAt(c, r)) return true; return false; };
      const roofed = roofAt(b.x + 2) || roofAt(b.x + b.w - 2);
      if (roofed) {
        let go = 0;
        for (let k = 1; k <= 6 && !go; k++) for (const s of [Math.sign(-dx) || -1, Math.sign(dx) || 1]) { const x = fx + s * k * TILE * 0.5; if (!roofAt(x - b.w / 2 + 2) && !roofAt(x + b.w / 2 - 2) && w.groundBelow(x, fy - 8) != null && Math.abs(w.groundBelow(x, fy - 8) - fy) < 8) { go = s; break; } }
        if (go) { inp.left = go < 0; inp.right = go > 0; W.out = go; }
      } else W.out = 0;
    }
    const dir = Math.sign(dx) || b.facing || 1, ahead = Math.floor((fx + dir * 14) / TILE);
    let wall = false; for (let r = Math.floor((b.y + 4) / TILE); r <= Math.floor((b.y + b.h - 4) / TILE); r++) if (w.solidAt(ahead, r)) wall = true;
    if (b.onGround && !W.out && ((dy < -0.6 * TILE && Math.abs(dx) < 4 * TILE) || (wall && (inp.left || inp.right)))) { inp.jumpPressed = true; inp.jump = inp.jumpHeld = true; }
    // v2.31: a gap ahead and the point is across it (not down in it): jump at the edge instead of walking off
    if (b.onGround && !W.out && (inp.left || inp.right) && dy < 1.5 * TILE && Math.abs(dx) > TILE) { const cx = Math.floor((fx + dir * 16) / TILE), r0 = Math.floor((fy + 4) / TILE); let floor = false; for (let r = r0; r <= r0 + 1; r++) { const t = w.tile(cx, r); if (w.solidAt(cx, r) || t === 2) floor = true; } if (!floor) { inp.jumpPressed = true; inp.jump = inp.jumpHeld = true; W.gapJ = 1; } }
    if (W.gapJ && !b.onGround && b.vy < 0) inp.jump = inp.jumpHeld = true;
    // v2.35: still over the gap at the top of the jump: the second jump carries them across (Stan fell into the hole in House 1)
    if (W.gapJ && !b.onGround && b.vy > -40 && !W.dj) { inp.jumpPressed = true; inp.jump = inp.jumpHeld = true; W.dj = 1; }
    if (b.onGround) W.gapJ = 0;
    // v2.31: keep holding jump while the point is still above your feet, and use the second jump at the top of the
    // first whenever you are still short of it, even by a little
    if (!b.onGround && b.vy < 0 && dy < -2) inp.jump = inp.jumpHeld = true;
    if (!b.onGround && b.vy > -60 && dy < -2 && Math.abs(dx) < 5 * TILE && !W.dj) { inp.jumpPressed = true; inp.jump = inp.jumpHeld = true; W.dj = 1; }
    if (b.onGround) W.dj = 0;
    // v2.31: a point below through a thin platform: drop through it
    if (b.onGround && b.onOneway && dy > 0.75 * TILE && Math.abs(dx) < 1.5 * TILE) inp.downPressed = true;
    // v2.31: no wall kicks for them: a kick at the top of a jump sent them flying back the way they came
    stepBody(b, inp, w, dt, { dash: false, walljump: false, grapple: false, double: true }, [], sp);
    p.x = b.x + b.w / 2; p.y = b.y + b.h; p.vyv = b.vy;
    if (Math.abs(b.vx) > 20) { p.f = Math.sign(b.vx); p.walk += dt; } else p.walk = 0;
    // stuck: try the next point, and only once nobody is looking, step onto the point they are walking to
    const d = Math.abs(tg.x - p.x) + Math.abs(tg.y - p.y);
    if (W.pi !== W.i) { W.pi = W.i; W.ptT = 0; } W.ptT = (W.ptT || 0) + dt;
    if (d < W.best - 6) { W.best = d; W.stuck = 0; } else W.stuck += dt;
    const hid = (x, y) => this.unseenBy(x, y) && this.unseenBy(W.px ?? x, W.py ?? y);
    // v2.31: stuck: work out a way on foot over the floors from where they stand (your own path can use gear they don't
    // have, like a grapple or a wall jump). Only after six tries in a row that got nowhere, and only where nobody can see
    // them or the spot, do they step over to the next point. Nobody ever skips a hard spot while you watch.
    if (W.pi2 !== W.i) { W.pi2 = W.i; W.replan = 0; }
    if (W.stuck > 1.6 || W.ptT > 7 || W.fail) {
      if ((W.replan | 0) >= 6 && hid(p.x, p.y) && this.unseenBy(tg.x, tg.y)) { if (typeof window !== 'undefined' && window.__dbgWalk) console.log('SNAP', Math.round(p.x), Math.round(p.y), '->', Math.round(tg.x), Math.round(tg.y)); b.x = tg.x - b.w / 2; b.y = tg.y - b.h - 1; b.vx = b.vy = 0; p.x = tg.x; p.y = tg.y; W.i++; W.stuck = 0; W.best = Infinity; W.fail = 0; }
      else {
        const goal = R2[R2.length - 1], nav = goal && this.navPoints(p.x, p.y, goal.x, goal.y);
        W.replan = (W.replan | 0) + 1; W.fail = 0;
        if (nav && nav.length) { W.route = nav; W.i = 0; W.pi2 = 0; } else if (W.i < R2.length - 1) W.i++;
        W.best = Infinity; W.stuck = 0; W.ptT = 0;
      }
    }
    // v2.31: fell off the way (landed well below the last point): work out the way again from here
    if (b.onGround && W.i > 0 && R2[W.i - 1] && fy > R2[W.i - 1].y + 2 * TILE && fy > tg.y + 2 * TILE) {
      const goal = R2[R2.length - 1], nav = goal && this.navPoints(p.x, p.y, goal.x, goal.y);
      if (nav && nav.length) { W.route = nav; W.i = 0; W.best = Infinity; W.stuck = 0; W.ptT = 0; }
    }
    if (p.y > w.H * TILE) { W.fail = 1; }
    return false;
  }
  // v2.14: conversations. The person says something in a bubble, you pick what Sarah says back
  // (click, tap or 1 to 3), they answer, and some answers do something (open a shop, make a deal).
  startConvo(c) {
    // v2.23: reply choices never open in the middle of a fight
    if (this.fightT > 0 && this.scene === 'round' && c.who !== 'stan' && c.who !== 'chloe') { this.caption('Not now, it is not safe to talk!', 'me'); return; }
    this.endConvo(true);
    const C = this.convo = { ...c, t: 0, q: [] };
    const at = c.at();
    if (c.line) this.addTalk(c.line, at.x, at.y, c.who, 3.2, c.col || null);
    C.q.push({ at: c.line ? 0.55 : 0, fn: () => this.convoOpts(c.opts) });
  }
  convoOpts(opts) {
    const C = this.convo; if (!C) return;
    this.env.ui.convoChoices && this.env.ui.convoChoices(C.name, opts.map((o) => ({ label: o.say, sub: o.sub, off: o.off })), (i) => this.convoPick(i, opts), () => this.endConvo(), C.notice || null);
  }
  convoPick(i, opts) {
    const C = this.convo, o = opts[i]; if (!C || !o) return;
    const b = this.me.body;
    if (o.say && !o.quiet) this.addTalk(o.say, b.x + b.w / 2, b.y - 14, 'me', 2.2);
    const t0 = C.t + (o.say && !o.quiet ? 0.75 : 0);
    if (o.reply) C.q.push({ at: t0, fn: () => { const at = C.at(); this.addTalk(typeof o.reply === 'function' ? o.reply() : o.reply, at.x, at.y, C.who, 3, C.col || null); } });
    const t1 = t0 + (o.reply ? 0.5 : 0);
    if (o.act) C.q.push({ at: o.reply ? t1 : t0 - (o.say ? 0.45 : 0), fn: () => o.act() });
    if (o.next) C.q.push({ at: t1 + 0.4, fn: () => this.convoOpts(o.next) });
    else C.q.push({ at: t1 + 0.1, fn: () => this.endConvo() });
  }
  updateConvo(dt) {
    const C = this.convo; if (!C) return;
    C.t += dt;
    for (const e of C.q.slice()) if (C.t >= e.at) { C.q.splice(C.q.indexOf(e), 1); e.fn(); if (this.convo !== C) return; }
    // walking away ends it
    const at = C.at(), b = this.me.body;
    if (Math.abs(at.x - (b.x + b.w / 2)) > 150 || Math.abs(at.y + 58 - (b.y + b.h)) > 120 || this.me.downed || this.me.lifted) this.endConvo();
  }
  endConvo(silent) {
    if (!this.convo) return;
    const C0 = this.convo; this.convo = null; if (C0.onEnd) { try { C0.onEnd(); } catch (e) { /* talk only */ } }
    if (this.env.ui.closeConvo) this.env.ui.closeConvo();
  }
  talkHQFolk(i) {
    const pp = (this.sv.prisoners || [])[i], pd = pp && PRISONERS[pp.n]; if (!pd) return;
    const at = () => { const q = hqFolkPos(i, this.time); return { x: q.x, y: q.y - 58 }; };
    this.hqChat = (this.hqChat | 0) + 1;
    const tips = ['Drones cannot see you inside smoke.', 'A soldier with no radio cannot call anyone. Grab it first.', 'Two knockouts on the same soldier and he calls the Enforcer.', 'A dumpster fits three. Bring your friends in with you.', 'Rattle boxes pull drones away for a good while.'];
    this.startConvo({ who: 'prisoner', name: pd.name, at, line: line('pris.hq'), opts: [
      { say: 'How are you holding up?', reply: ['Better every day. This place is starting to feel like home.', 'I sleep through the night now. Thanks to you.', 'Still jumpy at every drone hum, but I am safe.'][(pp.n + this.hqChat) % 3] },
      { say: 'What did the Korp want with you?', reply: ['Workers. They make people haul parts for the Tower.', 'They wanted my workshop. They got it, but not me.', 'They never said. They just took people off the street.'][pp.n % 3] },
      { say: 'Any tips for out there?', reply: () => tips[(pp.n + this.hqChat) % tips.length] },
    ] });
  }
  talkDealer(st) {
    const dd = dealerById(st.dealer); if (!dd) return;
    const cx = (st.x + st.w / 2) * TILE, at = () => ({ x: cx, y: 15 * TILE - 70 });
    this.hqChat = (this.hqChat | 0) + 1;
    const shop = dd.id === 'decor' ? 'Show me the decorations.' : 'Show me what you have.';
    this.startConvo({ who: 'trader', col: dd.col, name: dd.name, at, line: line('hi.' + dd.id, dd.hi), opts: [
      { say: shop, act: () => this.env.ui.station(st.id) },
      { say: 'How is business?', reply: dd.id === 'decor' ? 'Everyone wants a fern. Nobody wants the neon sign. Yet.' : 'Slow. The Korp are bad for trade, but you are good for it.' },
      { say: 'Just saying hi.', reply: 'Hi yourself. Stay out of the drone lights.' },
    ] });
  }
  talkPacker() {
    const R = this.R, P = R && R.packer; if (!P) return;
    const cost = packCost(this.sv);
    this.startConvo({ who: 'trader', col: '#c8a86a', name: 'Bram', at: () => ({ x: P.x, y: P.y - 58 }), line: `Six more stash slots, sewn in tight. ${cost} scrap. Deal?`, opts: [
      { say: `Deal. Here is ${cost} scrap.`, act: () => this.meetPacker(), off: (this.sv.scraps | 0) < cost, sub: (this.sv.scraps | 0) < cost ? `You have ${this.sv.scraps | 0}` : '' },
      { say: 'Why so much?', reply: 'Good thread is hard to find with the Korp about.', next: [
        { say: `Fine. ${cost} scrap.`, act: () => this.meetPacker(), off: (this.sv.scraps | 0) < cost },
        { say: 'Not today.', reply: 'Suit yourself. I will not wait around forever.' },
      ] },
      { say: 'Not today.', reply: 'Suit yourself. I will not wait around forever.' },
    ] });
  }
  // throw a lure (a piece of scrap). v2.15: a lure costs 10 scrap in a raid
  tossLure(b, h = {}, k = 0.45) {
    const m = this.me;
    if (this.scene !== 'hq' && !((this.sv.scraps | 0) >= LURE_COST)) { sfx('deny'); this.voice([`I need ${LURE_COST} scrap to throw a lure.`]); return false; }
    if (m.tossCd > 0) return false;
    m.tossCd = 0.5 * COOL; if (this.scene !== 'hq') { this.sv.scraps -= LURE_COST; m.scrapSpent = (m.scrapSpent || 0) + LURE_COST; this.spendPop = (this.spendPop || 0) + LURE_COST; save(); }
    const up = h.up && !h.left && !h.right;
    // v2.33: how far it goes depends on how long you held the button (k from 0 for a tap to 1 for a full throw)
    const { vx, vy } = lureVel(b, up, k);
    sfx('toss'); this.tutFlag('toss');
    if (this.scene === 'hq') this.localProj(b, vx, vy, 'bit'); else this.req({ k: 'toss', vx, vy });
    return true;
  }
  // v2.33: hold the throw button to throw a lure further. A tap is a short throw; the arc shows where it will land.
  // Let go to throw. Press Hit while aiming to put it away again (nothing is spent until it leaves your hand).
  lureAim(dt, h, p, b, fromHide) {
    const m = this.me;
    if (m.isDiboy || m.downed || m.lifted || m.thrown) { m.lureAim = null; return; }
    if (p.toss && !m.lureAim && !(m.tossCd > 0)) {
      if (this.scene !== 'hq' && !((this.sv.scraps | 0) >= LURE_COST)) { sfx('deny'); this.voice([`I need ${LURE_COST} scrap to throw a lure.`]); return; }
      m.lureAim = { t: 0, hide: !!fromHide };
    }
    const A = m.lureAim; if (!A) return;
    if (A.hide !== !!fromHide) { m.lureAim = null; return; }
    if (p.attack) { m.lureAim = null; sfx('click', 0.5); this.caption('Put the lure away.', 'me'); p.attack = false; return; }
    A.t += dt; A.k = Math.min(1, A.t / LURE_HOLD); A.up = !!(h.up && !h.left && !h.right) && !fromHide;
    if (A.k >= 1 && !A.full) { A.full = 1; sfx('clink', 0.5); }
    if (!h.toss) { m.lureAim = null; if (fromHide) this.hideLure(b, A.k); else this.tossLure(b, h, A.k); }
  }
  // v2.21: a lure thrown from inside a hiding spot, out the side you are facing, a bit further so it pulls them away
  hideLure(b, k = 0.55) {
    const m = this.me; if (m.tossCd > 0) return;
    const sb = { ...b, vx: 0 };
    if (this.tossLure(sb, {}, k)) { m.hideTossT = 0.5; this.R && (this.R.hideLures = (this.R.hideLures || 0) + 1); }
  }
  // v2.19: the nearest way out to a spot, found or not (the same on every machine)
  exitNear(x0, y0) {
    const R = this.R, w = this.world; if (!R) return null;
    let best = null, bd = 1e12;
    for (const e of (R.exits || [R.exit])) { if (!e) continue; const x = (e.gx + (e.w || 1) / 2) * TILE, y = (e.gy + (e.h || 1)) * TILE, d = Math.hypot(x - x0, y - y0); if (d < bd) { bd = d; best = { x, y: w.groundBelow(x, y - 40) ?? y }; } }
    return best;
  }
  // the nearest way out you have already found, or null
  knownExit() {
    const R = this.R, w = this.world, b = this.me.body; if (!R) return null;
    const seen = (e) => { const rm = w.roomAtTile(e.gx, e.gy - 1); return !!rm && (this.sv.rooms || []).includes(rm.id); };
    const list = (R.exits || [R.exit]).filter((e) => e && seen(e));
    let best = null, bd = 1e12;
    for (const e of list) { const x = (e.gx + (e.w || 1) / 2) * TILE, y = (e.gy + (e.h || 1)) * TILE, d = Math.hypot(x - b.x, y - b.y); if (d < bd) { bd = d; best = { x, y: w.groundBelow(x, y - 40) ?? y }; } }
    return best;
  }
  prisonerChoice(cid, k) {
    const R = this.R, c = R && R.camps[cid], p = c && c.pris[k]; if (!p) return;
    const nm = PRISONERS[p.n].name, sv = this.sv, look = sv.look || {};
    const opts = [];
    // v2.19: no more weapons for them: scrap buys them a camouflage cover at the exit
    if (!p.role && p.wait) {
      opts.push({ label: `Give ${nm} ${CAMO_COST} scrap`, sub: `${nm} builds a camouflage cover at the exit and hides under it. Soldiers walk right past it`, off: (sv.scraps | 0) < CAMO_COST, on: () => { if ((sv.scraps | 0) < CAMO_COST) return; this.req({ k: 'pgive', id: cid, p: k, role: 'camo' }); } }); // v2.37: the scrap is taken when the cover is really agreed, not before
    }
    if (false) {
      // v2.14: any weapon or sidearm in your bag, what you found this raid and what you brought with you
      const found = (R.newLoot || []).map((key) => { const [sl, id] = key.split(':'); return { sl, id, found: 1 }; }).filter((q) => (q.sl === 'tool' || q.sl === 'gun') && look[q.sl] !== q.id);
      const brought = [['tool', look.tool], ['gun', look.gun]].filter(([sl, id]) => id && id !== 'none' && !(sl === 'tool' && id === KIT.tool[0].id)).map(([sl, id]) => ({ sl, id, found: 0 }));
      const list = [...found, ...brought].map((q) => ({ ...q, it: kitItem(q.sl, q.id) })).filter((q) => q.it && q.it.id === q.id).slice(0, 3);
      for (const q of list) opts.push({ label: `Give ${nm} your ${q.it.name}`, sub: q.found ? `${nm} fights the Korp with it` : `You brought it. You will be without it after this`, on: () => this.giveWeapon(cid, k, q) });
      if (!list.length) opts.push({ label: 'Give a weapon', sub: 'You have no spare weapon or sidearm on you', off: true });
      opts.push({ label: `Give ${nm} 25 scrap`, sub: `${nm} throws three lures to pull soldiers away from you`, off: (sv.scraps | 0) < 25, on: () => { sv.scraps -= 25; save(); this.req({ k: 'pgive', id: cid, p: k, role: 'scrap' }); } });
    }
    // v2.14: send them ahead to wait at a way out you have found, or call them back
    const ex = this.knownExit();
    if (p.wait) { /* v2.19: they stay at the exit */ }
    else if (ex) opts.push({ label: 'Wait for me at the exit', sub: 'They head out and wait. They still count if you get out', on: () => { p.wait = { x: ex.x - 30 + (p.k * 16), y: ex.y }; p.going = 1; this.addTalk(['On my way. Do not be long!', 'I will wait for you there.', 'Going. Keep them busy.'][p.k % 3], p.x, p.y - 58, 'prisoner', 2.4); } });
    else opts.push({ label: 'Wait for me at the exit', sub: 'Find a way out first', off: true });
    opts.push({ label: 'Never mind', sub: '', on: () => {} });
    const line = p.role === 'camo' ? (p.camo >= 1 ? 'Nobody will find us under here.' : 'Give me a second, nearly done.') : p.wait ? 'I am staying by the exit. If you have scrap, I can hide us properly.' : 'I want to help. What can you spare?';
    this.startConvo({ who: 'prisoner', name: nm, pris: p, at: () => ({ x: p.x, y: p.y - 58 }), line, opts: opts.slice(0, 5).map((o) => ({ say: o.label, sub: o.sub, off: o.off, act: o.on })) });
  }
  giveWeapon(cid, k, q) {
    const sv = this.sv, look = sv.look || {};
    if (q.found) { if (!this.dropItem(q.sl, q.id, true)) return; }
    else {
      // a weapon you brought: it goes to them, and you fall back to your old racket or no sidearm
      const key = q.sl + ':' + q.id;
      sv.owned = (sv.owned || []).filter((x) => x !== key); sv.found = (sv.found || []).filter((x) => x !== key);
      look[q.sl] = q.sl === 'tool' ? KIT.tool[0].id : 'none'; this.updateLook(look);
      if (q.sl === 'gun') this.me.corks = 0;
      save(); sfx('pickup');
    }
    this.req({ k: 'pgive', id: cid, p: k, role: 'weapon', tool: q.sl === 'tool' ? q.id : null });
  }

  // walk through a door into another place in the chapter
  usePortal(id) {
    const pt = (this.world.portals || []).find((q) => q.id === id); if (!pt) return;
    const m = this.me, b = m.body, to = pt.to;
    b.x = (to.tx + 0.5) * TILE - b.w / 2; b.y = to.ty * TILE - b.h; b.vx = 0; b.vy = 0; b.grapple = null;
    m.safe = { x: b.x, y: b.y }; m.invuln = Math.max(m.invuln, 0.4);
    this.doorFade = 0.45; this.camSnapNext = true; sfx('door');
    this.toast(to.label === "Stan's Street" || to.label === 'Overpass' || to.label === 'Basement' ? `Back to ${to.label}` : `${pt.label}`);
  }

  interact(dt, h, p) {
    const m = this.me, b = m.body, R = this.R;
    const it = this.findInteract();
    this.hint = it;
    if (it && it.kind === 'revive') {
      if (h.use) {
        m.reviveT += dt; m.reviveTarget = it.pid;
        const need = charDef(m.look.char).id === 'stan' ? 0.9 : 1.5;
        if (m.reviveT >= need) { this.req({ k: 'revive', pid: it.pid }); m.reviveT = 0; }
      } else m.reviveT = 0;
      return;
    }
    // v2.33: the guard you were searching came to: say so instead of the search just stopping
    if (m.searchId && String(m.searchId)[0] === 'g' && m.searchT > 0.15 && this.enemies) { const g0 = this.enemies.grunts[+String(m.searchId).slice(1)]; if (g0 && !(g0.ko > 0.5)) { sfx('deny'); this.toast('He is coming to! Knock him out again to search him.'); m.searchT = 0; m.searchId = null; } }
    if (it && it.kind === 'gsearch') {
      if (h.use) {
        if (m.searchId !== 'g' + it.gid) { m.searchId = 'g' + it.gid; m.searchT = 0; }
        m.searchT += dt;
        if (m.searchT >= 0.9) {
          m.searchT = 0; m.searchId = null; sfx('pickup', 0.5); this.req({ k: 'gsearch', gid: it.gid }); m.pendSearch = { t: 2.5 };
          // his pockets: if he has loot on him too and you have room, you take that in the same search
          const bc = (R.caches || []).find((q) => !q.open && q.body === 'soldier' && q.gid === it.gid); if (bc && !this.lootBlock()) this.req({ k: 'cache', id: bc.id });
        }
      } else { m.searchT = 0; m.searchId = null; }
      return;
    }
    if (it && it.kind === 'ffree') {
      if (h.use) { m.reviveT += dt; m.reviveTarget = 'f:' + it.who; if (m.reviveT >= 1.2) { this.freeFriend(it.who); m.reviveT = 0; } } else m.reviveT = 0;
      return;
    }
    m.reviveT = 0;
    // v2.12: containers take a short hold to search
    if (it && it.kind === 'cache') {
      if (it.blocked) { m.searchT = 0; m.searchId = null; if (p.use) { sfx('deny'); this.toast(this.lootBlock() === 'stash' ? `Your stash at camp is full (${stashCap(this.sv)} slots), so there is no room for more gear. Scrap something there, or find Bram the Packer.` : `Your backpack is full (${bagSize(this.sv.look)} slots). Drop something from it in the inventory (M) to open this.`); } return; }
      if (h.use) {
        if (m.searchId !== it.id) { m.searchId = it.id; m.searchT = 0; }
        m.searchT += dt;
        if (m.searchT >= searchTime(R, it.id)) { this.req({ k: 'cache', id: it.id }); m.searchT = 0; m.searchId = null; sfx('pickup'); if (R.caches[it.id] && R.caches[it.id].body) m.pendSearch = { t: 2.5 }; }
      } else { m.searchT = 0; m.searchId = null; }
      return;
    }
    m.searchT = 0; m.searchId = null;
    if (!p.use || !it) {
      if (p.use && R && R.exitOpen && this.inExit()) this.tryEscape();
      return;
    }
    switch (it.kind) {
      case 'station': {
        const st = HQ_STATIONS.find((q) => q.id === it.id);
        if (st && st.id === 'board') { this.collectCamp(); break; }
        if (st && st.dealer && (this.sv.dealers || []).includes(st.dealer)) { this.talkDealer(st); break; }
        this.env.ui.station(it.id); break;
      }
      case 'closet': {
        const c = R.closets[it.id];
        // v2.12: no ducking into a hiding spot while a drone is looking right at you
        const cx0 = b.x + b.w / 2, cy0 = b.y + b.h / 2;
        if (this.enemies && this.enemies.drones.some((d) => !(d.dead > 0) && d.alert > 0 && dist(d.x, d.y, cx0, cy0) < 11 * TILE && this.world.los(d.x, d.y, cx0, cy0))) {
          sfx('deny'); this.voice(['Not with that drone watching me. I need to break its line of sight.']); break;
        }
        m.hidden = c.id; b.x = c.x - b.w / 2; b.vx = b.vy = 0; sfx('hide');
        if (m.carry) this.dropCarry();
        break;
      }
      case 'door': if (it.ok) this.req({ k: 'door', id: it.id }); else { sfx('deny'); this.toast(it.label); } break;
      case 'slot': if (it.ok) this.req({ k: 'dep', slot: it.id }); else { sfx('deny'); this.toast(it.label); } break;
      case 'item': this.req({ k: 'pick', id: it.id }); break;
      case 'keypad': this.env.ui.keypad((code) => this.req({ k: 'keypad', code })); break;
      case 'portal': this.usePortal(it.id); break;
      case 'cache': this.req({ k: 'cache', id: it.id }); break;
      case 'dealer': this.req({ k: 'dealer' }); break;
      case 'hqp': this.talkHQFolk(it.i); break;
      case 'vsw': this.req({ k: 'vsw', i: it.i }); break;
      case 'tag': {
        const sv = this.sv; sv.tags = sv.tags || []; if (sv.tags.includes(it.id)) break;
        sv.tags.push(it.id); sv.scraps += 25; sfx('spray'); const t = (this.R.tags || [])[it.id]; if (t) this.burst(t.x, t.y, '#ff4a6a', 14);
        if (sv.tags.length >= TAG_COUNT) { sv.scraps += 250; sfx('escape'); this.toast(`All ${TAG_COUNT} Korp posters tagged! +250 scrap. The whole city knows we are still here.`); }
        else this.toast(`Poster tagged: ${sv.tags.length} of ${TAG_COUNT}. +25 scrap. Posters you have seen show on the Tab map.`);
        save(); break;
      }
      case 'spar': this.req({ k: 'spar', to: it.pid }); break;
      case 'ckey': this.req({ k: 'ckey', id: it.id }); break;
      case 'cage': { const c = R.camps[it.id]; if (c.hasKey) this.req({ k: 'camp', id: it.id }); else { this.voice(['Locked. One of the guards has the key. I have to search them.']); sfx('deny'); } break; }
      case 'pris': this.prisonerChoice(it.id, it.p); break;
      case 'packer': this.talkPacker(); break;
      case 'friend': { const F = this.R.friend; if (F && !F.again && this.isSoloRound()) { if (F.who === 'stan') this.talkStan(); else this.talkChloe(); } else this.meetFriend(); break; }
      case 'fgone': { const F = this.R.friend; if (!F) break; sfx('click');
        this.grade(F.who === 'stan' ? 'STAN IS GONE' : 'CHLOE IS GONE', F.who === 'stan' ? 'His note: "Told you. Don\'t come looking." He remembers what you said' : 'Her note: "Found a better crew. Bye." She remembers what you said', 'r', { big: 1, life: 3.4 });
        break; }
      case 'note': {
        // v2.16: the password can be split over two notes, so you have to find both
        const nn = (R.notes || []).length, nk = R.notes && R.notes[it.id], code = String(R.code);
        if (nn < 2) this.env.ui.note(`A note taped to the water tower:\n\n"Hangar password: ${code}"\n\n...the Korp are terrible at secrets.`);
        else if ((it.id | 0) === 0) this.env.ui.note(`A note taped to the water tower:\n\n"Hangar password starts ${code.slice(0, 2)}.\nI hid the rest by the gate, in the junk."\n\n...the Korp are terrible at secrets.`);
        else this.env.ui.note(`A scrap of paper stuck in the junk pile:\n\n"...and it ends ${code.slice(2)}."\n\nThe hangar door wants all four numbers.`);
        if (nk) { nk.read = 1; if ((R.notes || []).every((q) => q.read) && nn >= 2) this.voice([`So the hangar code is ${code}. Got it.`]); }
        sfx('page'); break;
      }
      default: break;
    }
  }

  inExit() {
    const R = this.R, b = this.me.body;
    if (!R) return false;
    const e = R.exit;
    return aabb(b, { x: e.gx * TILE, y: e.gy * TILE, w: e.w * TILE, h: e.h * TILE });
  }

  tryEscape() {
    const m = this.me;
    if (m.escaped || m.isDiboy) return;
    m.escaped = true; m.carry = null; m.hidden = null;
    // v2.11: the extraction plays out on screen: a winch line drops, the survivor grabs it and is hauled up into the light
    const b = m.body;
    const R = this.R, ex = R && R.exit, fx = R && R.ch && R.ch.exit && R.ch.exit.fx;
    const drive = fx === 'VROOM' || fx === 'x';
    m.ext = { t: 0, x: b.x + b.w / 2, feet: b.y + b.h, f: b.facing || 1, look: m.look, mode: drive ? 'drive' : 'haul',
      cx: ex ? (ex.gx + ex.w / 2) * TILE : b.x + b.w / 2, hw: ex ? ex.w * TILE / 2 : 120 };
    // v2.12: if a car or van stands in the exit, you get into that one and it drives away
    const veh = drive && R && Object.values(R.slots).find((s) => (s.art === 'car' || s.id === 's_van') && Math.abs((s.gx + s.w / 2) * TILE - m.ext.cx) < 12 * TILE);
    if (veh) Object.assign(m.ext, { slot: veh.id, sx: (veh.gx + veh.w / 2) * TILE, sw: veh.w * TILE, sy: veh.gy * TILE });
    if (drive) setTimeout(() => this.addShake && this.addShake(5), 750);
    this.req({ k: 'escape' });
  }

  touchPickups() {
    const m = this.me, b = m.body, R = this.R;
    if (R.free) {
      // the nearest metro cart is the one the HUD and the bearing strip point at
      if (R.exits.length > 1) { const px = b.x + b.w / 2, py = b.y + b.h / 2; let best = R.exit, bd = 1e12; for (const e of R.exits) { const d = Math.hypot((e.gx + e.w / 2) * TILE - px, (e.gy + e.h / 2) * TILE - py); if (d < bd) { bd = d; best = e; } } R.exit = best; }
      R.scrapT -= 1 / 60;
      if (R.scrapT <= 0) { R.scrapT = 75; const cx0 = b.x; for (const s of R.scraps) if (s.got && !s.drop && Math.abs(s.x - cx0) > 20 * TILE) s.got = false;
        R.scraps = R.scraps.filter((s) => !(s.drop && s.got)); }
    }
    if (m.downed || m.out || m.escaped) return;
    if (R.exitOpen && this.inExit()) this.tryEscape();
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    for (const pk of R.pickups) {
      if (pk.taken || pk.pending > this.time) continue;
      if (Math.abs(pk.x - cx) < 26 && Math.abs(pk.y - 14 - cy) < 36) {
        if (pk.kind === 'juice' && m.hp >= m.maxHp) continue;
        if (pk.kind === 'grenade' && m.grenades >= kitOf(m.look).gadget.max) continue;
        pk.pending = this.time + 1;
        this.req({ k: 'take', id: pk.id });
      }
    }
    for (const s of R.scraps) {
      if (s.got) continue;
      // v2.18: scrap close by drifts over to you
      { const dx = cx - s.x, dy = cy - s.y, dd = Math.hypot(dx, dy); if (dd < 2.4 * TILE && dd > 1 && !m.downed) { const k = Math.min(1, 0.16 * (1 - dd / (2.6 * TILE))); s.x += dx * k; s.y += dy * k; } }
      if (Math.abs(s.x - cx) < 24 && Math.abs(s.y - cy) < 34) {
        s.got = true; const sb = R.free ? 1 + (this.levelPerks().scrap && ((R.pkN = (R.pkN | 0) + 1) % 2 === 0) ? 1 : 0) : 1; /* v2.39: the level 5 perk is +50% (it was double) */ m.scrapsRound += sb; this.sv.scraps += sb; sfx('scrap'); m.bits = Math.min(5, (m.bits || 0) + 1); this.addXP(3);
        this.burst(s.x, s.y, '#e8c227', 4); this.pickFx(s.x, s.y, '#ffe066');
      }
    }
    // v2.13: picking up something you dropped puts it back in your backpack
    if (R.drops) for (const d of R.drops) {
      d.t += 1 / 60;
      if (d.got || d.t < 1.2 || Math.abs(d.x - cx) > 22 || Math.abs(d.y - (cy + 22)) > 40) continue;
      if ((R.newLoot || []).length >= bagSize(this.sv.look) || stashFull(this.sv)) continue; // v2.32: room in the bag and at camp
      d.got = true; (R.newLoot = R.newLoot || []).push(d.key); (this.sv.found = this.sv.found || []).push(d.key); save(); sfx('pickup');
      const it = kitItem(d.sl, d.id); if (it) this.lootPanel = { t: 0, title: 'Picked up', rows: [{ kind: 'kit', slot: d.sl, id: d.id, name: it.name, r: it.r | 0 }], instant: 1, x: d.x, y: d.y };
    }
    if (R.trinket && !R.trinket.got && Math.abs(R.trinket.x - cx) < 24 && Math.abs(R.trinket.y - cy) < 34) {
      const T = R.trinket, it = TRINKETS[T.i]; T.got = true;
      // v2.13: it only goes on your HQ shelf if you get out of the raid with it
      sfx('ability'); this.burst(T.x, T.y, it.col, 10);
      this.grade('TRINKET FOUND', `${it.name} · extract to keep it`, 'y', { life: 2.4 });
    }
    for (const pg of R.pages) {
      if (pg.got) continue;
      if (Math.abs(pg.x - cx) < 26 && Math.abs(pg.y - cy) < 36) {
        pg.got = true;
        if (!this.sv.pages.includes(pg.n)) { this.sv.pages.push(pg.n); save(); }
        sfx('page');
        this.env.ui.pageFound(pg.n);
      }
    }
    for (const pl of R.platesDef || []) {
      if (m.plateSent[pl.id] || R.doors[pl.opens].open) continue;
      if (b.onGround && Math.abs(cx - (pl.tx + 0.5) * TILE) < 22 && Math.abs(b.y + b.h - pl.ty * TILE) < 4) { m.plateSent[pl.id] = true; this.req({ k: 'plate', id: pl.id }); }
    }
    // v2.17: laser tripwires: a low beam you jump over, a high beam you crouch under
    if ((m.hidden === null || m.hidden === undefined) && !m.downed && !m.isDiboy && !m.lifted) for (const L of R.lasers || []) {
      if (!L.on || (m.laserSent || {})[L.id]) continue;
      if (b.x + b.w < L.x0 + 6 || b.x > L.x1 - 6) continue;
      const by = L.y - (L.high ? 36 : 9), top = b.y + (m.crouch ? b.h * 0.34 : 0);
      if (by > top && by < b.y + b.h) { (m.laserSent = m.laserSent || {})[L.id] = true; this.req({ k: 'laser', id: L.id }); }
    }
  }

  spectateInput(p) {
    const others = [...this.players.values()].filter((o) => o.seen && !o.es && !o.out && o.rm === 'round');
    if (!others.length) { this.me.spectate = null; return; }
    if (!this.me.spectate || !others.find((o) => o.pid === this.me.spectate) || p.jump || p.attack) {
      const i = others.findIndex((o) => o.pid === this.me.spectate);
      this.me.spectate = others[(i + 1) % others.length].pid;
    }
  }

  updateRemotes(dt) {
    const k = 1 - Math.exp(-dt * 14);
    for (const p of this.players.values()) {
      if (!p.seen) continue;
      p.x += p.vx * dt * 0.5; // light dead-reckoning
      p.rx += (p.x - p.rx) * k; p.ry += (p.y - p.ry) * k;
      if (Math.abs(p.x - p.rx) > 200 || Math.abs(p.y - p.ry) > 200) { p.rx = p.x; p.ry = p.y; }
      p.emoT = Math.max(0, (p.emoT || 0) - dt);
    }
    const E = this.enemies;
    if (E && !this.net.isHost) {
      if (E.enf) { E.enf.rx += (E.enf.x - E.enf.rx) * k; E.enf.ry += (E.enf.y - E.enf.ry) * k; }
      for (const d of E.drones) { d.rx += (d.x - d.rx) * k; d.ry += (d.y - d.ry) * k; }
      for (const g of E.grunts) { g.rx += (g.x - g.rx) * k; g.ry += (g.y - g.ry) * k; }
      for (const pj of E.proj) { if (FUSE[pj.k]) { lobStep(this.world, pj, dt); if (pj.fz != null) pj.fz -= dt; } else { pj.x += pj.vx * dt; pj.y += pj.vy * dt; } }
    } else if (E) {
      if (E.enf) { E.enf.rx = E.enf.x; E.enf.ry = E.enf.y; }
      for (const d of E.drones) { d.rx = d.x; d.ry = d.y; }
      for (const g of E.grunts) { g.rx = g.x; g.ry = g.y; }
    }
    // chase music
    if (E && this.scene === 'round') {
      let near = 0;
      const b = this.me.body;
      const en = E.enf;
      if (en && this.R.released) near = clamp(1 - dist(en.rx, en.ry, b.x, b.y) / (12 * TILE), 0, 1);
      for (const p of this.players.values()) if (p.dib && p.seen) near = Math.max(near, clamp(1 - dist(p.rx, p.ry, b.x, b.y) / (12 * TILE), 0, 1));
      if (this.me.isDiboy) near = 0.4;
      setChase(near > 0.15 ? Math.min(1, near * 1.4) : 0);
      this.heartT = (this.heartT || 0) - dt;
      if (near > 0.55 && this.heartT <= 0 && !this.me.isDiboy) { sfx('heartbeat', near); this.heartT = 1.1 - near * 0.5; }
    }
  }

  clientDead() { /* clients only draw what the host sends */ }

  // ---------------------------------------------------------------- host simulation
  hostUpdate(dt) {
    const R = this.R, E = this.enemies;
    if (!R.started) return;
    // release timer
    if (!R.released) { R.releaseT -= dt; if (R.releaseT <= 0) this.hostEvent({ k: 'release' }); }
    const views = this.allPlayerViews();
    const survivors = views.filter((v) => !v.dib);
    // anyone standing in a smoke cloud can't be seen
    const vis = (this.smokes || []).length ? survivors.map((s) => (this.inSmoke(s.x + s.w / 2, s.y + s.h / 2) && (s.hd === null || s.hd === undefined) ? { ...s, hd: 'smoke' } : s)) : survivors;
    // v2.32: he hunts Stan and Chloe too (not while they are tucked in a hiding spot, thrown or already cuffed)
    if (E.enf && R.released) { const fv = [R.stan, R.chloe].filter((S) => S && !S.gone && !S.cuffed && !S.thrown && !S.rival && !(S.hide && (S.hide.with != null || S.hide.hid))).map((S) => ({ pid: 'f:' + S.who, x: S.body.x, y: S.body.y, w: S.body.w, h: S.body.h, hd: null, dn: 0, es: 0, out: 0, hp: 3, friend: 1 })); this.updateEnforcer(dt, fv.length ? vis.concat(fv) : vis); }
    if (R.free) this.freePatrols(dt, survivors);
    // v2.15: in the chapters too, lose him for long enough and he pulls back until a drone calls him again
    if (E.enf && R.released && (R.free || R.cfg.mode !== 'player')) {
      R.freeHuntT = (R.freeHuntT || 0) + dt;
      const huntFor = R.free ? 30 : 45, lostFor = R.free ? 25 : 35;
      if (R.freeHuntT > huntFor && R.t - (E.enf.lastSeenT || 0) > lostFor) { R.freeHuntT = 0; this.hostEvent({ k: 'unrelease' }); }
    }
    // a player-controlled Enforcer catches on touch
    for (const v of views) {
      if (!v.dib || !R.released) continue;
      if ((v.stunned || 0) > 0) continue;
      for (const s of vis) if (!s.dn && !s.es && !s.out && s.hd === null && aabb(grow(v, 4), s)) this.hostEvent({ k: 'caught', pid: s.pid, x: s.x, y: s.y });
      for (const s of survivors) if (s.hd !== null && s.hd !== undefined && !s.dn && v.hdSeen === s.pid) { /* reserved */ }
    }
    this.updateRattles(dt);
    for (const L of this.R.lasers || []) if (!L.on && !L.dead && (L.offT -= dt) <= 0) { L.on = 1; this.hostEvent({ k: 'laser', id: L.id, on: 1 }); }
    this.updateTurrets(dt, vis);
    this.updateTicks(dt, vis);
    this.updateDrones(dt, vis);
    this.updateGrunts(dt, vis);
    // v2.33: a camp can never be left with no way to get the key. If the guard who has it can't be reached any more
    // (fell somewhere nobody can get to), another guard of that camp has it instead.
    if (R.camps && (R.keyChk = (R.keyChk || 0) - dt) <= 0) {
      R.keyChk = 1;
      for (const c of R.camps) {
        if (c.open || c.hasKey) continue;
        const gs = E.grunts.filter((g) => g.camp === c.id); if (!gs.length) continue;
        const kg = gs.find((g) => g.keyG), w = this.world;
        const lost = (g) => !g || g.y > w.H * TILE || (g.ko > 0.5 && !w.segUnder(g.x + 11, g.y + g.h - 4, 96));
        if (!lost(kg)) continue;
        const next = gs.find((g) => g !== kg && !lost(g) && !g.kSearched) || gs.find((g) => g !== kg && !lost(g));
        if (!next) continue;
        if (kg) kg.keyG = false; next.keyG = true; next.kSearched = 0;
      }
    }
    this.updateProj(dt, vis);
    // pickups come back after a while
    for (const p of R.pickups) if (p.taken && p.kind !== 'grenade') { p.back -= dt; if (p.back <= 0) this.hostEvent({ k: 'back', id: p.id }); }
    // v2.37: in the online city there is no end for everyone. Each player's raid ends on its own when they extract or are out.
    // If the host leaves, the city closes and everyone still in it keeps what they carry, as if they had extracted.
    if (this.isCity()) { this.cityEnds(dt, survivors); this.updateOutposts(dt); return; }
    // end conditions
    const live = survivors.filter((s) => !s.es && !s.out);
    const anyEsc = survivors.some((s) => s.es);
    if (R.escapeT === 0 && live.length) {
      for (const s of live) this.hostEvent({ k: 'timeout', pid: s.pid });
    }
    // v2.11: give the extraction a few seconds to play before the results screen
    const extHold = !live.length && anyEsc && (R.endHold = (R.endHold || 0) + dt) < 4.2;
    if (!survivors.length || (!live.length && R.t > 3 && !extHold) || R.escapeT === 0 || (live.every((s) => s.dn) && !anyEsc && this.isSoloRound() === false && live.length && live.every((s) => s.dn) && false)) {
      const slotsAll = Object.values(R.slots);
      const res = { players: {}, chapter: R.cfg.chapter, mode: R.cfg.mode, diboy: R.cfg.diboy,
        stats: { time: Math.round(R.t || 0), parts: slotsAll.reduce((a, x) => a + x.filled.length, 0), partsN: slotsAll.reduce((a, x) => a + x.needs.length, 0), kos: R.kos || 0 } };
      for (const v of views) res.players[v.pid] = { name: (this.roster.get(v.pid) || {}).name || '?', esc: !!v.es, dib: !!v.dib };
      this.hostEvent({ k: 'end', res });
    }
  }

  // v2.37 (host): an outpost falls when all of its guards are knocked out at the same time
  updateOutposts(dt) {
    const R = this.R, E = this.enemies; if (!R || !R.outposts || !E || (R.opChk = (R.opChk || 0) - dt) > 0) return;
    R.opChk = 0.5;
    for (const o of R.outposts) {
      if (o.taken) continue;
      const gs = E.grunts.filter((g) => g.post === o.id); if (!gs.length) continue;
      const down = gs.filter((g) => g.ko > 0 || g.dead).length;
      if (down !== o.down) { o.down = down; this.hostEvent({ k: 'opdown', id: o.id, n: down }); }
      if (down === gs.length) this.hostEvent({ k: 'opost', id: o.id, x: Math.round(o.x), y: Math.round(o.y), rare: ['tool', 'armor', 'gadget'][o.id % 3] });
    }
  }
  cityRes(list, closed) {
    const R = this.R, res = { players: {}, chapter: 5, mode: 'bot', diboy: null, city: 1, closed: closed ? 1 : 0, stats: { time: Math.round(R.t || 0), parts: 0, partsN: 0, kos: R.kos || 0 } };
    for (const v of list) res.players[v.pid] = { name: (this.roster.get(v.pid) || {}).name || '?', esc: !!v.es || (!!closed && !v.out), dib: false };
    return res;
  }
  cityEnds(dt, survivors) {
    const R = this.R; R.cityHold = R.cityHold || {}; R.citySent = R.citySent || {};
    for (const s of survivors) {
      const k = s.pid;
      if (!(s.es || s.out) || R.citySent[k]) { if (!(s.es || s.out)) delete R.cityHold[k]; continue; }
      R.cityHold[k] = (R.cityHold[k] || 0) + dt;
      if (R.cityHold[k] < (s.es ? 4.2 : 2.5)) continue;
      R.citySent[k] = 1;
      if (k === this.me.pid) { this.closeCity(survivors); return; }
      this.net.sendTo(k, { t: 'ev', e: { k: 'end', res: this.cityRes([s]) } });
    }
  }
  // the host is done: everyone gets their results (the host's own as they are, the rest keep what they carry)
  closeCity(survivors) {
    const R = this.R; if (!R || R.ended) return;
    const res = this.cityRes(survivors, true);
    const me = survivors.find((v) => v.pid === this.me.pid); if (me) res.players[me.pid].esc = !!me.es;
    this.hostEvent({ k: 'end', res });
  }

  // ----- the Enforcer (bot) -----
  updateEnforcer(dt, survivors) {
    const en = this.enemies.enf, w = this.world, R = this.R;
    en.immune = Math.max(0, en.immune - dt);
    en.catchCd = Math.max(0, en.catchCd - dt);
    if (en.st === 'wait') { en.st = 'patrol'; this.hostEvent({ k: 'fx', text: 'ROAR!', x: en.x + 14, y: en.y - 20, c: '#e2453c', s: 'alarm', shake: 6 }); }
    if (en.stun > 0) {
      en.stun -= dt;
      if (en.liftT > 0) { en.liftT -= dt; en.a = 'lift'; return; }
      en.a = 'stun';
      if (en.kx) {
        const nx = en.x + en.kx * dt, col = Math.floor((nx + (en.kx > 0 ? en.w : 0)) / TILE);
        let free = true; for (let ty = Math.floor(en.y / TILE); ty <= Math.floor((en.y + en.h - 2) / TILE); ty++) if (w.solidAt(col, ty)) free = false;
        const feet = Math.floor((en.y + en.h + 2) / TILE);
        if (free && (w.solidAt(col, feet) || w.tile(col, feet) === T_ONEWAY)) en.x = nx; else en.kx = 0;
        en.kx *= Math.exp(-dt * 8); if (Math.abs(en.kx) < 20) en.kx = 0;
      }
      if (en.stun <= 0) { en.st = 'search'; en.kx = 0; }
      return;
    }
    const ecx = en.x + en.w / 2, ecy = en.y + en.h / 2;
    // senses
    let seen = null, bestD = Infinity;
    for (const s of survivors) {
      if (s.dn || s.es || s.out) continue;
      const scx = s.x + s.w / 2, scy = s.y + s.h / 2;
      const d = dist(ecx, ecy, scx, scy);
      if (s.hd !== null && s.hd !== undefined) {
        // hidden: only if he saw them get in
        if (en.target === s.pid && en.lastSeenT !== undefined && R.t - en.lastSeenT < 1.5 && d < 3 * TILE && !s.hideCaughtChecked) {
          if (d < 40) { const c = R.closets[s.hd]; this.hostEvent({ k: 'drag', pid: s.pid, cl: s.hd, x: c ? c.x : s.x, y: c ? c.y : s.y, f: Math.sign(ecx - (c ? c.x : s.x)) || en.f, enf: 1 }); this.hostEvent({ k: 'caught', pid: s.pid, x: s.x, y: s.y, ex: Math.round(ecx), ey: Math.round(en.y), ef: en.f }); en.stun = 2; en.liftT = 1.6; en.a = 'lift'; en.st = 'patrol'; en.patrol = null; }
          seen = s; bestD = d;
        }
        continue;
      }
      const front = Math.sign(scx - ecx) === en.f || Math.abs(scx - ecx) < 20;
      const inRange = d < ENF.near || (front && d < ENF.sight && Math.abs(scy - ecy) < 7 * TILE);
      if (inRange && d < bestD && w.los(ecx, en.y + 12, scx, s.y + 12)) { seen = s; bestD = d; }
    }
    if (seen) {
      if (en.st !== 'chase') { this.hostEvent({ k: 'fx', text: '!', x: ecx, y: en.y - 26, c: '#e2453c', s: 'alarm' }); }
      const nx = seen.x + seen.w / 2;
      if (en.target === seen.pid && en.lastSeen) en.trackV = (en.trackV || 0) * 0.8 + ((nx - en.lastSeen.x) / Math.max(dt, 0.001)) * 0.2;
      else en.trackV = 0;
      en.st = 'chase'; en.target = seen.pid; en.lastSeen = { x: nx, y: seen.y + seen.h }; en.lastSeenT = R.t; en.searchT = 4;
    } else if (en.st === 'chase' && R.t - (en.lastSeenT || 0) > 0.6) {
      // lost them: head to where they were going, not just where they were
      en.st = 'search';
      const ahead = clamp((en.trackV || 0) * 0.9, -4 * TILE, 4 * TILE), ls = en.lastSeen;
      if (ls && w.segUnder(ls.x + ahead, ls.y - 20)) en.lastSeen = { x: ls.x + ahead, y: ls.y };
    }
    if (en.alertPos && en.st !== 'chase') { en.st = 'search'; en.lastSeen = en.alertPos; en.searchT = 5; en.alertPos = null; }

    // goal
    let goal = null;
    if (en.st === 'chase') {
      const t = survivors.find((s) => s.pid === en.target);
      if (t) goal = { x: t.x + t.w / 2, y: t.y + t.h };
    } else if (en.st === 'search' && en.lastSeen) {
      goal = en.lastSeen;
      // v2.9: a search always runs out, even if the spot can't be reached, so he never camps a hiding place
      en.searchAge = (en.searchAge || 0) + dt;
      if (Math.abs(ecx - goal.x) < 30 && Math.abs(en.y + en.h - goal.y) < 40) en.searchT -= dt;
      if (en.searchT <= 0 || en.searchAge > 9) { en.st = 'patrol'; en.patrol = null; en.searchAge = 0; }
    }
    if (en.st !== 'search') en.searchAge = 0;
    if (en.st === 'patrol') {
      if (!en.patrol || (Math.abs(ecx - en.patrol.x) < 40 && Math.abs(en.y + en.h - en.patrol.y) < 40) || (en.patrolT = (en.patrolT || 0) - dt) < 0) {
        en.patrol = this.pickPatrol(survivors); en.patrolT = 14;
      }
      goal = en.patrol;
    }
    // catch
    for (const s of survivors) {
      if (s.dn || s.es || s.out || (s.hd !== null && s.hd !== undefined)) continue;
      if (aabb(grow(en, 3), s) && en.catchCd <= 0) {
        if (s.friend) { const hf0 = Math.sign(s.x + s.w / 2 - ecx) || en.f; en.f = hf0; this.catchFriend(s.pid.slice(2), hf0); en.catchCd = 2; en.stun = 1.4; en.liftT = 0.7; en.a = 'lift'; en.st = 'patrol'; en.patrol = null; en.target = null; break; }
        // v2.2: a grab only knocks you away and costs 2 hearts, unless you are already low
        const hf = Math.sign(s.x + s.w / 2 - ecx) || en.f; en.f = hf;
        if ((s.hp ?? 3) > 2) { this.hostEvent({ k: 'grab', pid: s.pid, x: s.x, y: s.y, f: hf, ex: Math.round(ecx), ey: Math.round(en.y), ef: hf }); en.catchCd = 3; en.stun = 1.6; en.liftT = 0.9; en.a = 'lift'; en.st = 'search'; en.lastSeen = { x: s.x + s.w / 2, y: s.y + s.h }; en.searchT = 2; }
        else { this.hostEvent({ k: 'caught', pid: s.pid, x: s.x, y: s.y, ex: Math.round(ecx), ey: Math.round(en.y), ef: hf }); en.catchCd = 1.5; en.st = 'patrol'; en.patrol = null; en.stun = 2.1; en.liftT = 1.6; en.a = 'lift'; }
        break;
      }
    }
    en.rush = Math.max(0, (en.rush || 0) - dt);
    // v2.9: if he has somewhere to go but hasn't moved for a while, give up on it; if he is still stuck,
    // jump down to the nearest walkway (a car roof or a ledge with no way off can't hold him)
    if ((goal || en.st === 'patrol') && !en.leap) {
      // progress is measured toward the goal, so pacing up and down a ledge with no way off still counts as stuck
      const gk = goal ? Math.round(goal.x / 32) + ',' + Math.round(goal.y / 32) : 'none';
      const gd = goal ? Math.hypot(ecx - goal.x, (en.y + en.h - goal.y) * 1.5) : 1e9;
      if (en.goalKey !== gk) { en.goalKey = gk; en.bestD = gd; if (!en.gaveUp) en.stuckT = 0; }
      if (gd < en.bestD - 8) { en.bestD = gd; if (!en.gaveUp) en.stuckT = Math.max(0, en.stuckT - 0.5); } else en.stuckT = (en.stuckT || 0) + dt;
      const far = !goal || gd > 48;
      if (en.stuckT > 2.2 && far && en.st !== 'chase' && !en.gaveUp) { en.st = 'patrol'; en.patrol = this.pickPatrol(survivors, true); en.patrolT = 14; en.gaveUp = true; en.stuckT = 2.2; }
      if (en.stuckT > 4 && far) { this.unstickEnforcer(); en.stuckT = 0; en.gaveUp = false; en.goalKey = null; }
      if (!far) en.gaveUp = false;
    } else en.stuckT = 0;
    en.lastX = en.x; en.lastY = en.y;
    this.moveEnforcer(dt, goal, en.st === 'chase' ? ENF.chase : en.st === 'search' ? ENF.chase * (en.rush > 0 ? 1.05 : 0.85) : ENF.patrol);
  }

  // jump from where he stands to the nearest other walkway he can stand on
  nearestReachable(from, goal, bad) {
    const w = this.world, segs = w.nav.segs, seen = new Set([from.id]), q = [from.id];
    let best = from, bd = Math.hypot(clamp(goal.x, from.x0 * TILE, (from.x1 + 1) * TILE) - goal.x, from.r * TILE - goal.y);
    for (let n = 0; q.length && n < 3000; n++) {
      const sg = segs[q.shift()];
      for (const e of sg.edges) {
        if (seen.has(e.to) || (bad && bad.has(sg.id + '>' + e.to))) continue;
        seen.add(e.to); q.push(e.to);
        const t = segs[e.to], d = Math.hypot(clamp(goal.x, t.x0 * TILE, (t.x1 + 1) * TILE) - goal.x, t.r * TILE - goal.y);
        if (d < bd) { bd = d; best = t; }
      }
    }
    return best;
  }
  unstickEnforcer() {
    // v2.23: no more hopping through walls. He picks the nearest floor he can really walk or jump to, and goes there.
    const en = this.enemies.enf, w = this.world;
    const cur = en.seg || w.segUnder(en.x + en.w / 2, en.y + en.h - 4);
    if (!cur) return;
    const segs = w.nav.segs, seen = new Set([cur.id]), q = [cur.id], x0 = en.x + en.w / 2, y0 = en.y + en.h;
    let best = null, bd = Infinity;
    for (let n = 0; q.length && n < 400; n++) {
      const sg = segs[q.shift()];
      for (const e of sg.edges) if (!seen.has(e.to)) { seen.add(e.to); q.push(e.to); const t = segs[e.to]; if (t.x1 - t.x0 < 2) continue; const d = Math.hypot(((t.x0 + t.x1) / 2 + 0.5) * TILE - x0, t.r * TILE - y0); if (d > 3 * TILE && d < bd) { bd = d; best = t; } }
    }
    if (!best) return;
    en.path = null; en.replan = 0; en.st = en.st === 'chase' ? 'chase' : 'patrol';
    en.patrol = { x: ((best.x0 + best.x1) / 2 + 0.5) * TILE, y: best.r * TILE }; en.patrolT = 10;
  }


  pickPatrol(survivors, reachable = false) {
    const w = this.world, R = this.R;
    const near = R.free && survivors.length ? survivors[Math.floor(Math.random() * survivors.length)] : null;
    const segs = w.nav.segs.filter((s) => s.room && s.x1 - s.x0 >= 2 && (near ? Math.abs((s.x0 + s.x1) / 2 * TILE - near.x) < 40 * TILE && Math.abs(s.r * TILE - near.y) < 24 * TILE : s.room.zone === R.ch.zone));
    let pool = segs;
    // pressure: half the time go to where a survivor is
    const alive = survivors.filter((s) => !s.dn && !s.es && !s.out);
    if (alive.length && Math.random() < 0.55) {
      const s = alive[Math.floor(Math.random() * alive.length)];
      const rm = w.roomAt(s.x, s.y);
      const inRoom = segs.filter((sg) => sg.room === rm);
      if (inRoom.length) pool = inRoom;
    }
    let sg = pool[Math.floor(Math.random() * pool.length)];
    // after getting stuck, only pick a place he can actually walk to
    if (reachable) { const en = this.enemies.enf, cur = en && (en.seg || w.segUnder(en.x + en.w / 2, en.y + en.h - 4)); if (cur) { const ok = segs.filter((q) => q !== cur && w.findPath(cur, q)); sg = ok[Math.floor(Math.random() * ok.length)] || sg; } }
    if (!sg) return null;
    const x = (sg.x0 + Math.floor(Math.random() * (sg.x1 - sg.x0 + 1)) + 0.5) * TILE;
    return { x, y: sg.r * TILE };
  }

  moveEnforcer(dt, goal, speed) {
    const en = this.enemies.enf, w = this.world;
    const feetY = () => en.y + en.h;
    if (en.leap) {
      const L = en.leap;
      L.t += dt;
      const k = Math.min(1, L.t / L.dur);
      en.x = L.x0 + (L.x1 - L.x0) * (L.drop ? Math.min(1, k / 0.4) : k) - en.w / 2;
      const base = L.drop ? L.y0 + (L.y1 - L.y0) * k * k : L.y0 + (L.y1 - L.y0) * k;
      en.y = base - L.hgt * 4 * k * (1 - k) - en.h;
      en.a = 'jump';
      if (k >= 1) { en.leap = null; en.seg = w.nav.segs[L.to]; en.y = en.seg.r * TILE - en.h; }
      return;
    }
    if (!en.seg) {
      // v2.23: off the floor he falls like anyone else and lands where he lands, never snapped onto a floor
      const cx = en.x + en.w / 2, col = Math.floor(cx / TILE), sg = w.segUnder(cx, en.y + en.h - 4, 40);
      const onIt = sg && col >= sg.x0 && col <= sg.x1;
      en.fallV = Math.min(950, (en.fallV || 0) + 1900 * dt);
      const ny = en.y + en.fallV * dt;
      if (onIt && ny + en.h >= sg.r * TILE) { en.y = sg.r * TILE - en.h; en.seg = sg; en.fallV = 0; }
      else if (!w.solidAt(col, Math.floor((ny + en.h) / TILE)) && ny < w.H * TILE) en.y = ny;
      else { en.fallV = 0; const s2 = w.segUnder(cx, en.y + en.h - 4, 2); if (s2) en.seg = s2; }
      en.a = 'fall'; if (!en.seg) return;
    }
    en.y = en.seg.r * TILE - en.h;
    if (!goal) { en.a = 'idle'; return; }
    en.replan -= dt;
    const gseg = w.segUnder(goal.x, goal.y - 20) || null;
    if (gseg && (en.replan <= 0 || !en.path || en.goalSeg !== gseg.id)) {
      en.path = gseg.id === en.seg.id ? [] : w.findPath(en.seg, gseg, 2500, en.bad);
      // v2.23: somewhere he can't get to: he goes to the closest floor he can reach and searches from there
      if (!en.path) { const near = this.nearestReachable(en.seg, goal, en.bad); en.path = near && near !== en.seg ? w.findPath(en.seg, near, 2500, en.bad) : null; }
      en.goalSeg = gseg.id; en.replan = 0.45;
    }
    let tx;
    if (en.path && en.path.length) {
      const e = en.path[0];
      if (e.from !== en.seg.id) { en.path = null; en.replan = 0; tx = (en.seg.x0 + en.seg.x1 + 1) / 2 * TILE; }
      else {
        tx = (e.ax + 0.5) * TILE;
        if (e.portal && Math.abs(en.x + en.w / 2 - tx) < 10) {
          const to = w.nav.segs[e.to];
          this.hostEvent({ k: 'fx', text: 'x', x: tx, y: en.y + 20, c: '#ff6a5e', s: 'door' });
          en.x = (e.bx + 0.5) * TILE - en.w / 2; en.seg = to; en.y = to.r * TILE - en.h; en.path.shift(); en.replan = 0.2;
          this.hostEvent({ k: 'fx', text: 'x', x: en.x + en.w / 2, y: en.y + 20, c: '#ff6a5e', s: 'door' });
          return;
        }
        if (!e.portal && Math.abs(en.x + en.w / 2 - tx) < (e.tight ? 3.5 : 8)) {
          const to = w.nav.segs[e.to];
          const x0 = en.x + en.w / 2, y0 = feetY(), y1 = to.r * TILE; let x1 = (e.bx + 0.5) * TILE;
          const up = Math.max(0, (y0 - y1) / TILE);
          
          // v2.23: only a jump whose whole arc keeps his big body clear of walls and ceilings
          // v2.32: a drop can also be a hop off the edge: he gets clear of the ledge first, then falls (lets him off
          // a block whose side is right next to the floor he lands on)
          const arcClear = (hgt, drop, X0 = x0, X1 = x1) => { for (let i = 1; i < 32; i++) { const k = i / 32, cx = X0 + (X1 - X0) * (drop ? Math.min(1, k / 0.4) : k), fy = drop ? y0 + (y1 - y0) * k * k - hgt * 4 * k * (1 - k) : y0 + (y1 - y0) * k - hgt * 4 * k * (1 - k); const bx0 = Math.floor((cx - en.w / 2 + 3) / TILE), bx1 = Math.floor((cx + en.w / 2 - 3) / TILE), by0 = Math.floor((fy - en.h + 3) / TILE), by1 = Math.floor((fy - 3) / TILE); for (let ty = by0; ty <= by1; ty++) for (let tx = bx0; tx <= bx1; tx++) if (w.solidAt(tx, ty)) return false; } return true; }; // one-way ledges can be jumped up through
          let drop = false, hgt = [up + 1.4, up + 0.7, up + 2.2, up + 0.25, up + 3, 1.2, 0.8, 0.5].map((h) => h * TILE).find((h) => arcClear(h, false)); // v2.35: flat hops too, for a floor right overhead (the mall escalators)
          if (hgt == null && y1 > y0 + TILE) { hgt = [0.6, 0.3, 1.2].map((h) => h * TILE).find((h) => arcClear(h, true)); drop = hgt != null; }
          // v2.32: no clear arc from this spot: try other take-off and landing spots along the two floors before giving up on the jump
          if (hgt == null) {
            const from = w.nav.segs[e.from]; let alt = null;
            const tks = []; for (let x = from.x0; x <= from.x1; x++) tks.push(x); tks.sort((a, b) => Math.abs(a - e.ax) - Math.abs(b - e.ax));
            for (const ax of tks.slice(0, 10)) { const lds = []; for (let x = to.x0; x <= to.x1; x++) if (Math.abs(x - ax) <= 8) lds.push(x); lds.sort((a, b) => Math.abs(a - ax) - Math.abs(b - ax));
              for (const bx of lds.slice(0, 6)) { const X0 = (ax + 0.5) * TILE, X1 = (bx + 0.5) * TILE; if ([up + 1.4, up + 0.7, up + 2.2, up + 0.25, up + 3, 1.2, 0.8, 0.5].some((h) => arcClear(h * TILE, false, X0, X1)) || (y1 > y0 + TILE && [0.6, 0.3, 1.2].some((h) => arcClear(h * TILE, true, X0, X1)))) { alt = { ax, bx }; break; } }
              if (alt) break; }
            if (alt && (alt.ax !== e.ax || alt.bx !== e.bx || !e.tight)) { en.path[0] = { ...e, ax: alt.ax, bx: alt.bx, tight: 1 }; return; } // walk to that exact spot first
          }
          const dd = Math.hypot(x1 - x0, y1 - y0) / TILE;
          if (hgt == null) { (en.bad = en.bad || new Set()).add(e.from + '>' + e.to); if (typeof window !== 'undefined' && window.__dbgEnf) console.log('BADEDGE', JSON.stringify(e), JSON.stringify(w.nav.segs[e.from]).slice(0, 80), JSON.stringify(w.nav.segs[e.to]).slice(0, 80), up, dd); en.path = null; en.replan = 0; return; }
          en.leap = { t: 0, dur: 0.34 + dd * 0.055 + up * 0.09, x0, x1, y0, y1, hgt, to: e.to, drop };
          en.f = x1 >= x0 ? 1 : -1;
          en.path.shift();
          return;
        }
      }
    } else {
      tx = clamp(goal.x, (en.seg.x0 + 0.3) * TILE, (en.seg.x1 + 0.7) * TILE);
    }
    const dx = tx - (en.x + en.w / 2);
    if (Math.abs(dx) > 3) {
      en.f = Math.sign(dx);
      en.x += Math.sign(dx) * Math.min(Math.abs(dx), speed * dt);
      en.a = 'run';
    } else en.a = 'idle';
    // v2.23: he barges through crates in his way, smashing them, instead of passing through them
    if (this.R && this.R.crates) for (const c of this.R.crates) if (!c.broken && Math.abs((c.gx + 0.5) * TILE - (en.x + en.w / 2)) < en.w / 2 + TILE * 0.6 && c.gy * TILE < en.y + en.h && (c.gy + 1) * TILE > en.y) this.hostEvent({ k: 'crate', id: c.id });
    // stay on the segment (eased back on, never popped)
    const lo = en.seg.x0 * TILE + 1, hi = (en.seg.x1 + 1) * TILE - en.w - 1;
    const cx0 = lo <= hi ? clamp(en.x, lo, hi) : ((en.seg.x0 + en.seg.x1 + 1) / 2) * TILE - en.w / 2;
    en.x += clamp(cx0 - en.x, -speed * dt, speed * dt);
  }

  // ----- drones -----
  updateDrones(dt, survivors) {
    const E = this.enemies, w = this.world, R = this.R;
    for (const d of E.drones) {
      d.fl = Math.max(0, (d.fl || 0) - dt);
      if (d.dead > 0) {
        d.dead -= dt;
        if (d.y < d.hy + 400 && !w.solidAt(Math.floor(d.x / TILE), Math.floor((d.y + 16) / TILE))) d.y += 260 * dt;
        if (d.dead <= 0 && d.extra) { d.dead = 1e9; continue; } // backup drones do not come back
        if (d.dead <= 0) { d.hp = d.mhp || 3; d.x = d.hx; d.y = d.hy; d.by = d.hy; d.dead = 0; d.wp = null; d.inv = null; d.chase = null; d.hitT = 0; }
        continue;
      }
      if (d.arrive) {
        // v2.23: flying in along its path, you hear it before you see it
        const A2 = d.arrive, p = A2.pts[A2.i]; A2.t += dt;
        if (A2.t > 1.1) { A2.t = 0; this.hostEvent({ k: 'fx', text: '', x: Math.round(d.x), y: Math.round(d.y), s: 'whirr' }); }
        if (!p) { d.arrive = null; d.alert = 2; d.by = d.y; d.hx = d.x; d.hy = d.y; continue; }
        const dx = p.x - d.x, dy = p.y - d.y, L = Math.hypot(dx, dy), sp = 210 * dt;
        if (L <= sp) { d.x = p.x; d.y = p.y; A2.i++; } else { d.x += dx / L * sp; d.y += dy / L * sp; }
        if (Math.abs(dx) > 1) d.f = Math.sign(dx);
        d.ph += dt; continue;
      }
      d.ph += dt;
      d.called = Math.max(0, (d.called || 0) - dt);
      if (d.burn > 0) {
        d.burn = Math.max(0, d.burn - dt);
        d.burnT = (d.burnT || 0) - dt;
        if (d.burnT <= 0) { d.burnT = 0.6; this.damageDrone(d, 1); if (d.dead > 0) { d.burn = 0; continue; } }
      } else d.burnT = 0;
      if (d.shock > 0) { d.shock = Math.max(0, d.shock - dt); d.daze = Math.max(d.daze || 0, 0.1); }
      if (d.daze > 0) { d.daze -= dt; if (d.call > 0) this.cutCall(d); continue; }
      if (d.hitT > 0) {
        d.hitT -= dt;
        // v2.34: a hurt drone only sometimes radios for backup once the Enforcer is out (by difficulty), and babies never do
        if (d.hitT <= 0 && this.botMode() && !(d.called > 0) && !d.baby && (!R.released || Math.random() < diffOf(R.cfg).hitCall)) {
          const near = survivors.filter((q) => !q.dn && !q.es && !q.out && !q.dib).sort((a, b) => dist(a.x, a.y, d.x, d.y) - dist(b.x, b.y, d.x, d.y))[0];
          if (near && dist(near.x, near.y, d.x, d.y) < 16 * TILE) { d.called = R.released ? BACKUP.cool : 10; this.say('REQUESTING BACKUP.', d.x, d.y - 30, 'drone'); this.hostEvent({ k: 'fx', text: '', x: d.x, y: d.y, s: 'alarm' }); this.droneCalled(d, near); }
        }
      }
      // find someone in the spotlight (v2.18: not while its light is knocked out)
      let tgt = null;
      if (d.blind > 0) d.blind -= dt;
      // v2.33: it only sees what its searchlight lights up: the same beam you see, stopped by walls, floors and buildings
      for (const s of (d.blind > 0 ? [] : survivors)) {
        if (s.dn || s.es || s.out || s.dib || (s.hd !== null && s.hd !== undefined)) continue;
        const sx = s.x + s.w / 2, q = this.quietOf(s.pid) * (s.cr ? 0.5 : 1);
        if (inBeam(w, d, sx, s.y + s.h * 0.5, d.alert > 0 ? 1 : 0.55 + 0.45 * q) || inBeam(w, d, sx, s.y + 8, d.alert > 0 ? 1 : 0.55 + 0.45 * q)) { tgt = s; break; }
      }
      // the beam swings onto whoever it has spotted, and back down when it calms
      { const Lp = droneLamp(d), aimT = tgt ? clamp(Math.atan2(tgt.x + tgt.w / 2 - Lp.x, Math.max(8, tgt.y + tgt.h / 2 - Lp.y)), -BEAM_SWING, BEAM_SWING) : (d.alert > 0 ? d.ba || 0 : 0); d.ba = (d.ba || 0) + (aimT - (d.ba || 0)) * Math.min(1, dt * 6); }
      if (tgt) {
        if (d.alert <= 0) {
          this.hostEvent({ k: 'fx', text: '', x: d.x, y: d.y - 34, c: '#2aa198', s: 'whirr' }); this.say(line('drone.spot'), d.x, d.y - 30, 'drone', 1.8);
          const en = E.enf;
          if (en && R.released && en.st !== 'chase') en.alertPos = { x: tgt.x + tgt.w / 2, y: tgt.y + tgt.h };
        }
        d.alert = 2.5; d.lost = 0;
        // v2.12: remember where you were so it can chase you when you break line of sight
        d.chase = { x: tgt.x + tgt.w / 2, y: tgt.y + tgt.h / 2, t: 6 };
        // ARC-style: a drone that keeps you in its light radios the Korp for 3 seconds
        // v2.34: babies never call; once the Enforcer is out a call only brings backup, and that takes a lot longer
        if (this.botMode() && d.called <= 0 && !d.baby) {
          if (!(d.call > 0)) { d.call = 0.001; this.hostEvent({ k: 'calling', id: d.id, x: d.x, y: d.y }); }
          d.call += (d.kind === 'snitch' ? 1.5 : 0.75) * (R.released ? BACKUP.slow : 1) * dt / Math.max(0.5, this.quietOf(tgt.pid)) * (tgt.cr ? 0.6 : 1);
          if (d.call >= 3) { d.call = 0; d.called = R.released ? BACKUP.cool : 10; this.droneCalled(d, tgt); }
        }
        const sx = tgt.x + tgt.w / 2;
        d.f = Math.sign(sx - d.x) || 1;
        // v2.11: two kinds. A Snitch has no gun: it hangs back out of reach and calls fast, so you have to chase it down.
        // A Wasp calls slowly but strafes over you and shoots.
        if (d.kind === 'snitch') {
          const side = Math.sign(d.x - sx) || 1, want = clamp(sx + side * 4.5 * TILE, d.hx - 18 * TILE, d.hx + 18 * TILE);
          d.x += clamp(want - d.x, -150 * dt, 150 * dt);
          if (Math.abs(sx - d.x) < 3 * TILE) d.by = Math.max((d.by ?? d.hy) - 60 * dt, d.hy - 3 * TILE);
          d.y = (d.by ?? d.hy) + Math.sin(d.ph * 2.3) * 6;
          continue;
        }
        const want = clamp(sx + Math.sin(d.ph * 1.6) * 3 * TILE, d.hx - 18 * TILE, d.hx + 18 * TILE);
        const nxw = d.x + clamp(want - d.x, -150 * dt, 150 * dt);
        if (!w.solidAt(Math.floor(nxw / TILE), Math.floor(d.y / TILE))) d.x = nxw;
        d.fireT -= dt; d.bombT -= dt;
        if (Math.abs(sx - d.x) < 40 && d.bombT <= 0) {
          d.bombT = 2.2;
          E.proj.push({ id: projId++, k: 'bomb', x: d.x, y: d.y + 16, vx: 0, vy: 40, o: 'e', t: 0 });
        } else if (d.fireT <= 0) {
          d.fireT = 1.5;
          const sy = tgt.y + tgt.h / 2;
          const a = Math.atan2(sy - d.y, sx - d.x);
          E.proj.push({ id: projId++, k: 'pellet', x: d.x, y: d.y + 8, vx: Math.cos(a) * 300, vy: Math.sin(a) * 300, o: 'e', t: 0 });
          this.hostEvent({ k: 'fx', text: 'PEW', x: d.x, y: d.y + 22, c: '#2aa198', s: 'pop' });
        }
      } else {
        if (d.call > 0) { d.lost = (d.lost || 0) + dt; if (d.lost > 2) this.cutCall(d); }
        d.alert = Math.max(0, d.alert - dt);
        // v2.11: no set route. A drone goes to look at noises, otherwise it drifts between open spots near its post
        let goal = null, spd = 62;
        if (d.chase && d.chase.t > 0) {
          // v2.12: it lost sight of you, so it flies to where it last saw you and hunts around there
          d.chase.t -= dt; spd = 160;
          goal = { x: d.chase.x + Math.sin(d.ph * 1.7) * 2 * TILE, y: this.droneAirAbove(d.chase.x, d.chase.y) };
          if (d.chase.t <= 0) d.chase = null;
        } else if (d.inv && d.inv.t > 0) {
          d.inv.t -= dt; spd = 118;
          goal = { x: d.inv.x + Math.sin(d.ph * 1.3) * 1.5 * TILE, y: this.droneAirAbove(d.inv.x, d.inv.y) };
          if (d.inv.t <= 0) d.inv = null;
        } else {
          d.wpT = (d.wpT || 0) - dt;
          const reached = d.wp && Math.abs(d.wp.x - d.x) < 10 && Math.abs(d.wp.y - (d.by ?? d.hy)) < 10;
          if (d.hold > 0) { d.hold -= dt; if (d.hold <= 0) { d.wp = this.droneWaypoint(d); d.wpT = 7; } }
          else if (!d.wp || d.wpT <= 0) { d.wp = this.droneWaypoint(d); d.wpT = 7; }
          else if (reached) d.hold = 0.8 + Math.random() * 1.8;
          goal = d.hold > 0 ? null : d.wp;
        }
        if (goal) {
          const by = d.by ?? d.hy, dx = goal.x - d.x, dy = goal.y - by, L = Math.hypot(dx, dy) || 1, st = Math.min(L, spd * dt);
          const nx = d.x + dx / L * st, ny = by + dy / L * st;
          const free = (x, y) => !w.solidAt(Math.floor(x / TILE), Math.floor(y / TILE)) && !w.solidAt(Math.floor(x / TILE), Math.floor((y + 14) / TILE));
          // slide along walls and ceilings instead of giving up at the first bump
          // v2.12: when a wall is in the way, climb over it (or dip under it) and keep going; only give up after a
          // couple of seconds of real stuck, so a noise behind a wall still pulls the drone round to it
          const up = by - spd * dt, dn = by + spd * dt;
          if (free(nx, ny)) { d.x = nx; d.by = ny; d.stk = 0; }
          else if (free(nx, by)) { d.x = nx; d.stk = 0; }
          else if (free(d.x, ny) && Math.abs(dy) > 2) { d.by = ny; d.stk = 0; }
          else if ((d.climb || 0) >= 0 && free(d.x, up) && up > d.hy - 9 * TILE) { d.by = up; d.climb = 1; }
          else if (free(d.x, dn) && dn < d.hy + 7 * TILE) { d.by = dn; d.climb = -1; }
          else { d.stk = (d.stk || 0) + dt; d.climb = 0; if (d.stk > 2) { d.stk = 0; d.wp = null; if (d.inv) d.inv.t = Math.min(d.inv.t, 0.5); } }
          if (d.climb && free(nx, d.by)) d.climb = 0;
          if (Math.abs(dx) > 4) d.f = Math.sign(dx);
        }
      }
      d.y = (d.by ?? d.hy) + Math.sin(d.ph * 2.3) * 6;
    }
  }

  // an open spot near a drone's post, in sight of where it is now
  droneWaypoint(d) {
    const w = this.world, cy = d.by ?? d.hy;
    for (let k = 0; k < 18; k++) {
      const rad = k < 8 ? 9 : k < 14 ? 5 : 3;
      const x = d.hx + (Math.random() * 2 - 1) * rad * TILE, y = (k < 12 ? d.hy + (Math.random() * 5 - 2) * TILE : cy + (Math.random() * 2 - 1) * TILE);
      const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
      if (w.solidAt(tx, ty) || w.solidAt(tx, ty + 1)) continue;
      if (Math.abs(x - d.x) < 1.5 * TILE) continue;
      if (!w.los(d.x, cy, x, y)) continue;
      return { x, y };
    }
    return { x: d.hx, y: d.hy };
  }
  // a height to hover at over a noise: about four tiles up, below any ceiling
  droneAirAbove(x, y) {
    const w = this.world, tx = Math.floor(x / TILE);
    let ty = Math.floor(y / TILE) - 1, k = 0;
    while (k < 4 && !w.solidAt(tx, ty - 1)) { ty--; k++; }
    return (ty + 0.5) * TILE;
  }

  // noise: a tossed scrap bit is one clatter; a Rattle Box keeps rattling for 7 seconds
  noiseAt(k, x, y, pw = 1) {
    if (k === 'rattle') { (this.R.rattles = this.R.rattles || []).push({ x, y, t: 7 * pw, beat: 0 }); this.hostEvent({ k: 'rattle', x: Math.round(x), y: Math.round(y), t: Math.round(7 * pw) }); this.hear(x, y, 15 * TILE * Math.sqrt(pw), 5 * pw); return; }
    this.hostEvent({ k: 'clatter', x: Math.round(x), y: Math.round(y) });
    this.hear(x, y, 10 * TILE, 2.5, 1.35); // v2.33: soldiers on that floor hear a lure up to about 13 tiles off
  }
  hear(x, y, r, linger, gMul = 1) {
    const E = this.enemies; if (!E) return;
    const en = E.enf, R = this.R;
    if (en && R.released && en.st !== 'chase' && en.stun <= 0 && dist(x, y, en.x + en.w / 2, en.y + en.h / 2) < r) {
      en.st = 'search'; en.lastSeen = { x, y }; en.searchT = linger; en.lured = linger; en.alertPos = null;
    }
    // v2.33: a lure carries further along the floor it lands on (a bit less through a wall); other floors hear it closer in
    const inEar = (g) => { const gx = g.x + 11, same = Math.abs(y - (g.y + g.h)) < 3 * TILE; let rr = r * 0.8 * (same ? gMul : 1); if (same && gMul > 1 && !this.world.los(gx, g.y + g.h - 30, x, y - 30)) rr *= 0.8; return dist(x, y, gx, g.y + 22) < rr; };
    for (const g of E.grunts) if (g.ko <= 0 && inEar(g)) { g.f = Math.sign(x - (g.x + 11)) || g.f; g.heard = 2.5; g.home = clamp(x, g.home - 4 * TILE, g.home + 4 * TILE); if (Math.abs(y - (g.y + g.h)) < 3 * TILE) { g.hunt = Math.max(g.hunt || 0, linger + 1.5); g.lastSeenX = x; } g.wt = 0; g.wx = null; }
    for (const tu of E.turrets || []) if (!(tu.off > 0) && tu.st === 'scan' && y > tu.y && dist(x, y, tu.x, tu.y) < r) { tu.look = 2 + linger * 0.5; tu.lookA = clamp(Math.atan2(y - tu.y, x - tu.x), Math.PI * 0.14, Math.PI * 0.86); }
    for (const tk of E.ticks || []) if (tk.ko <= 0 && !tk.on && dist(x, y, tk.x, tk.y) < r * 0.9) { tk.st = 'hunt'; tk.gx = x; tk.t = linger + 2; }
    // v2.11: drones hear it too and fly over to shine a light on it
    for (const d of E.drones) if (!(d.dead > 0) && dist(x, y, d.x, d.y) < r * 1.1) { d.inv = { x, y, t: 3 + linger }; d.wp = null; if (!(d.alert > 0)) this.hostEvent({ k: 'fx', text: '?', x: d.x, y: d.y - 30, c: '#ffc83d' }); }
  }
  updateRattles(dt) {
    const R = this.R; if (!R.rattles) return;
    for (const rt of R.rattles) { rt.t -= dt; rt.beat -= dt; if (rt.beat <= 0 && rt.t > 0) { rt.beat = 1; this.hear(rt.x, rt.y, 15 * TILE, 2.5); } }
    R.rattles = R.rattles.filter((rt) => rt.t > 0);
  }
  botMode() { return !!(this.enemies && this.enemies.enf) && this.R && !this.R.ended; }
  cutCall(d) { if (!(d.call > 0)) return; d.call = 0; d.lost = 0; this.hostEvent({ k: 'callcut', id: d.id, x: d.x, y: d.y }); }
  // v2.13: a knocked-out soldier goes limp for 30 to 47 seconds and drops his rifle and radio beside him
  // v2.33: where a knocked-out soldier's body is now (his ragdoll if this screen has one, else where he fell)
  bodyAt(g) {
    const pv = g._rd && g._rd.pts && g._rd.pts[2];
    return pv ? { x: pv.x, y: Math.max(pv.y, g._rd.pts[8] ? g._rd.pts[8].y : pv.y) } : { x: (g.rx ?? g.x) + 11, y: (g.ry ?? g.y) + (g.h || 44) };
  }
  koGrunt(g) {
    if (this.net.isHost && !(g.ko > 0)) { this.jobTick('ko'); if (g.bounty && this.R && !this.R.bountyDone) this.hostEvent({ k: 'bounty', x: Math.round(g.x + 11), y: Math.round(g.y + g.h), rare: ['tool', 'armor', 'gadget'][(g.id | 0) % 3] }); }
    { const b = this.me && this.me.body; if (b && this.scene === 'round' && Math.abs(g.x - b.x) < 8 * TILE && Math.abs(g.y - b.y) < 3 * TILE && Math.random() < 0.45) setTimeout(() => this.chat('ko'), 900); }
    g.ko = 30 + Math.random() * 17; g.koMax = g.ko; g.rise = 0; g.kos = (g.kos || 0) + 1; g.aim = 0; g.help = null;
    // v2.22: a knocked-out soldier can be searched, once per raid
    if (!g.bodyC && this.net.isHost && this.R) { g.bodyC = 1; this.hostEvent({ k: 'bodyc', g: g.id, x: Math.round(g.x + 11), y: Math.round(g.y + g.h) }); }
    else if (this.net.isHost && this.R) { const c = (this.R.caches || []).find((q) => q.body === 'soldier' && q.gid === g.id && !q.open); if (c) this.hostEvent({ k: 'bodym', id: c.id, x: Math.round(g.x + 11), y: Math.round(g.y + g.h) }); }
    const f = g.f || 1, feet = g.y + g.h, w = this.world;
    const spotOk = (x) => { const gy = w.groundBelow(x, g.y + 20); return gy != null && Math.abs(gy - feet) < 40 ? gy : null; };
    const gx1 = g.x + 11 - f * 26, gx2 = g.x + 11 + f * 20;
    const y1 = spotOk(gx1), y2 = spotOk(gx2);
    if (g.type !== 'shield') { g.gunAt = { x: y1 != null ? gx1 : g.x + 11, y: y1 ?? feet }; }
    g.radioAt = { x: y2 != null ? gx2 : g.x + 11, y: y2 ?? feet };
  }
  // when he comes to: say something, alert the others, or call the Enforcer in by helicopter if it keeps happening
  gruntRadio(g) {
    const E = this.enemies, R = this.R;
    // v2.24: Stan or Chloe hid his radio while he was out: he can't call anyone
    if (g.radioGone) { this.say(line('korp.noRadio'), g.x + 11, g.y - 18, 'korp', 2.2); return; }
    if (g.kos >= 2 && !R.heli && E.enf && !(this.me.isDiboy)) {
      this.say('Base, I need the Enforcer down here. Now.', g.x + 11, g.y - 18, 'korp', 2.6);
      R.heli = { x: g.x + 11, gy: g.y + g.h, t: 0, gid: g.id, said: 0 };
      return;
    }
    this.say(line('korp.wake'), g.x + 11, g.y - 18, 'korp', 2.4);
    for (const o of E.grunts) if (o !== g && !(o.ko > 0) && Math.abs(o.x - g.x) < 14 * TILE && Math.abs(o.y - g.y) < 4 * TILE) { o.hunt = 5; o.lastSeenX = g.x + 11; }
  }
  // the helicopter hovers in, the Enforcer jumps off the ladder by the soldier, asks what happened, then hunts or leaves
  updateHeli(dt) {
    const R = this.R, H = R && R.heli, E = this.enemies; if (!H || H.done) return;
    H.t += dt;
    const en = E.enf;
    if (H.t > 3.2 && !H.dropped && en) {
      H.dropped = true; R.released = true;
      // v2.23: he climbs down beside the soldier, on the side away from you if you are close
      let dxH = 30; { const mb = this.me.body, sgH = this.world.segUnder(H.x, H.gy - 20); if (mb && Math.abs(mb.x + mb.w / 2 - H.x) < 6 * TILE && sgH) { const far = Math.sign(H.x - (mb.x + mb.w / 2)) || 1; dxH = clamp(far * 3 * TILE, (sgH.x0 + 0.5) * TILE - H.x, (sgH.x1 + 0.5) * TILE - H.x); } }
      en.x = H.x - en.w / 2 + dxH; en.y = H.gy - en.h; en.vx = 0; en.path = null; en.seg = null; en.leap = null; en.rx = en.x; en.ry = en.y; en.st = 'search'; en.lastSeenT = R.t;
      this.hostEvent({ k: 'release', by: 'radio', x: H.x, y: H.gy });
    }
    if (H.t > 4.4 && H.said === 0) { H.said = 1; this.say(line('enf.arrive'), H.x + 30, H.gy - 60, 'enforcer', 2.2); }
    if (H.t > 6.2 && H.said === 1) {
      H.said = 2; const g = E.grunts[H.gid];
      if (g) this.say('A survivor! They went that way!', g.x + 11, g.y - 18, 'korp', 2.2);
      // he only stays if someone is still close by
      const m = this.me, near = !(m.escaped || m.out) && Math.abs(m.body.x - H.x) < 22 * TILE && Math.abs(m.body.y - H.gy) < 8 * TILE;
      if (en) { if (near) { en.alertPos = { x: (g && g.lastSeenX) || m.body.x, y: H.gy }; en.rush = 5; } else this.say(line('enf.leave'), H.x + 30, H.gy - 60, 'enforcer', 2.2); }
      H.leaveEnf = !near;
    }
    if (H.t > 9) { H.done = true; if (H.leaveEnf && en) { R.freeHuntT = 999; } }
  }

  droneCalled(d, tgt) {
    const R = this.R, E = this.enemies, en = E.enf, w = this.world;
    const spot = { x: tgt.x + tgt.w / 2, y: tgt.y + tgt.h };
    R.calls++;
    if (!R.released) {
      if (R.free && en) this.dropEnforcerNear(spot);
      this.hostEvent({ k: 'release', by: 'drone', x: spot.x, y: spot.y }); if (en) { en.alertPos = spot; en.rush = 6; } return;
    }
    if (en && en.st !== 'chase') { en.alertPos = spot; en.rush = 4; }
    // v2.23: backup is a drone that flies in from off screen through open air (never through walls). At most 3 a raid.
    // v2.34: backup is a few baby drones (how many by difficulty), at most BACKUP.calls times a raid and never more than babyCap at once
    const D = diffOf(R.cfg), alive = E.drones.filter((q) => q.baby && !(q.dead > 0)).length;
    const n = Math.min(D.babies, D.babyCap - alive);
    let sent = 0;
    if ((R.reinf || 0) < BACKUP.calls && n > 0) { R.reinf = (R.reinf || 0) + 1; for (let i = 0; i < n; i++) if (this.backupDrone(spot, i)) sent++; }
    if (!sent) this.hostEvent({ k: 'reinf', x: spot.x, y: spot.y, n: 0 });
  }
  // find a flight path: breadth-first through empty tiles from the spot outwards, to the nearest tile no player can see
  backupPath(spot) {
    const w = this.world, T = TILE;
    let tx = Math.floor(spot.x / T), ty = Math.floor((spot.y - 1) / T);
    for (let k = 0; k < 6 && (w.solidAt(tx, ty) || w.solidAt(tx, ty - 1)); k++) ty--;
    for (let k = 0; k < 3 && !w.solidAt(tx, ty - 1) && !w.solidAt(tx, ty - 2); k++) ty--; // a little above the target
    if (w.solidAt(tx, ty)) return null;
    const views = this.allPlayerViews().filter((v) => !v.es && !v.out);
    const unseen = (x, y) => views.every((v) => Math.abs((x + 0.5) * T - (v.x + v.w / 2)) > 12.5 * T || Math.abs((y + 0.5) * T - (v.y + v.h / 2)) > 8 * T);
    const key = (x, y) => (x + 4096) * 8192 + (y + 4096), par = new Map([[key(tx, ty), -1]]);
    let q = [[tx, ty]], found = null;
    for (let depth = 0; q.length && depth < 70 && !found; depth++) {
      const nq = [];
      for (const [x, y] of q) {
        for (const [dx, dy] of [[0, -1], [1, 0], [-1, 0], [0, 1]]) {
          const nx = x + dx, ny = y + dy, k2 = key(nx, ny);
          if (par.has(k2) || Math.abs(nx - tx) > 46 || Math.abs(ny - ty) > 26 || w.solidAt(nx, ny)) continue;
          par.set(k2, key(x, y)); nq.push([nx, ny]);
          if (!found && unseen(nx, ny)) found = [nx, ny];
        }
        if (found) break;
      }
      q = nq;
    }
    if (!found) return null;
    const pts = []; let k = key(found[0], found[1]);
    while (k !== -1) { const x = Math.floor(k / 8192) - 4096, y = (k % 8192) - 4096; pts.push({ x: (x + 0.5) * T, y: (y + 0.5) * T }); k = par.get(k); }
    return pts; // from the far end to the spot
  }
  backupDrone(spot, i = 0) {
    const R = this.R, E = this.enemies, pts0 = this.backupPath(spot);
    if (!pts0 || pts0.length < 4) return false;
    // each baby comes in a little apart from the others, on the same path through open air
    const off = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 22, pts = pts0.map((q, k) => ({ x: q.x + (k < pts0.length - 2 ? off * 0.4 : 0), y: q.y - Math.abs(off) * 0.3 }));
    const hp = babyHp(droneHp(R.ch, R.cfg.tier ?? 4, R.cfg)), end = pts[pts.length - 1];
    this.hostEvent({ k: 'bdrone', id: E.drones.length, x: Math.round(pts[0].x), y: Math.round(pts[0].y), hx: Math.round(end.x + off), hy: Math.round(end.y), hp, baby: 1 });
    const d = E.drones[E.drones.length - 1];
    if (d) { d.arrive = { pts, i: 1, t: i * 0.35 }; d.chase = { x: spot.x + off, y: spot.y, t: 8 }; }
    return true;
  }

  // free roam: every couple of minutes a Korp patrol drops in near someone, so the city never goes quiet
  freePatrols(dt, survivors) {
    const R = this.R, E = this.enemies, w = this.world;
    R.patrolT = (R.patrolT ?? 100) - dt;
    if (R.patrolT > 0) return;
    R.patrolT = 120 + Math.random() * 60;
    const live = survivors.filter((s) => !s.dn && !s.es && !s.out && !s.dib);
    if (!live.length || (R.patrols || 0) >= 10) return;
    const s = live[Math.floor(Math.random() * live.length)], sx = s.x + s.w / 2, sy = s.y + s.h;
    const segs = w.nav.segs.filter((sg) => sg.x1 - sg.x0 >= 3 && Math.abs(sg.r * TILE - sy) < 3 * TILE && Math.abs((sg.x0 + sg.x1) / 2 * TILE - sx) > 9 * TILE && Math.abs((sg.x0 + sg.x1) / 2 * TILE - sx) < 20 * TILE);
    const sg = segs[Math.floor(Math.random() * segs.length)];
    if (!sg) { R.patrolT = 20; return; }
    for (let k = 0; k < 2; k++) {
      const gx = Math.round((sg.x0 + sg.x1) / 2 + (k ? 1.5 : -1.5)) * TILE, gy = sg.r * TILE - 44;
      E.grunts.push({ id: E.grunts.length, x: gx, y: gy, w: 22, h: 44, f: Math.sign(sx - gx) || 1, ko: 0, fireT: 2, home: gx, aim: 0, rx: gx, ry: gy, hp: this.gruntHp(), drop: 1, type: k ? 'shield' : 'rifle', hunt: 4, lastSeenX: sx });
    }
    R.patrols = (R.patrols || 0) + 2;
    this.hostEvent({ k: 'patrol', x: Math.round((sg.x0 + sg.x1) / 2 * TILE), y: sg.r * TILE - 44 });
  }

  // free roam: a knocked-out soldier drops a little scrap (everyone gets their own pickups)
  quietOf(pid) { const lk = (this.roster.get(pid) || {}).look || (pid === this.me.pid ? this.me.look : null); return lk ? kitOf(lk).armor.quiet || 1 : 1; }
  koLoot(g) {
    // v2.9: a knocked-out soldier stops shooting at once: his bullets still in the air drop, and he waits after getting up
    g.aim = 0; g.fireT = 2.2; g.hunt = 0;
    if (this.enemies && this.enemies.proj) for (const p of this.enemies.proj) if (p.gid === g.id && p.k === 'bullet' && !p.par) p.dead = true;
    if (!this.R) return;
    if (Math.random() < (this.R.free ? 0.07 : 0.035) && (this.R.caches || []).filter((c) => c.drop && !c.open).length < 3) this.hostEvent({ k: 'chest', x: Math.round(g.x + 11), y: Math.round(g.y + 44) });
    // v2.33: the cage key stays on the guard who has it. You only find out who by searching the guards you knock out.
    // v2.18: soldiers drop a little scrap in the chapters too
    this.hostEvent({ k: 'loot', x: Math.round(g.x + 11), y: Math.round(g.y + 44), n: this.R.free ? 1 + ((g.id * 7 + (this.R.kos || 0)) % 3) : 1 });
  }

  // free roam: the city is huge, so the Enforcer is dropped in a short run away from the call
  dropEnforcerNear(spot) {
    const en = this.enemies.enf, w = this.world;
    const segs = w.nav.segs.filter((sg) => sg.x1 - sg.x0 >= 3 && Math.abs(sg.r * TILE - spot.y) < 8 * TILE && Math.abs((sg.x0 + sg.x1) / 2 * TILE - spot.x) > 14 * TILE && Math.abs((sg.x0 + sg.x1) / 2 * TILE - spot.x) < 30 * TILE);
    // v2.23: only a floor from which he can really walk to the call
    const tgtSeg = w.segUnder(spot.x, spot.y - 20);
    const reach = tgtSeg ? segs.filter((q) => q === tgtSeg || w.findPath(q, tgtSeg, 1200)) : segs;
    let sg = (reach.length ? reach : segs)[Math.floor(Math.random() * (reach.length || segs.length))];
    // v2.13: nothing in the usual ring around the call: use the closest floor that is not right on top of it
    if (!sg) sg = w.nav.segs.filter((q) => q.x1 - q.x0 >= 2).map((q) => ({ q, d: Math.hypot((q.x0 + q.x1) / 2 * TILE - spot.x, q.r * TILE - spot.y) })).filter((o) => o.d > 8 * TILE).sort((a, b) => a.d - b.d).map((o) => o.q)[0];
    if (!sg) return;
    en.x = Math.round((sg.x0 + sg.x1) / 2) * TILE; en.y = sg.r * TILE - en.h; en.vx = 0; en.path = null; en.seg = null; en.leap = null; en.rx = en.x; en.ry = en.y; en.lastSeenT = this.R.t;
    this.R.freeHuntT = 0;
  }

  // ----- v2.11 Ticks: scuttle about, hunt noises and anyone close, leap and cling on. Swing to shake one off. -----
  knockTick(tk, f) {
    if (tk.on) this.hostEvent({ k: 'tickoff', pid: tk.on });
    tk.on = null; tk.st = 'ko'; tk.ko = 16; tk.vx = f * 240; tk.vy = -260; tk.bite = 0;
    this.hostEvent({ k: 'fx', text: 'CRUNCH', x: tk.x + 9, y: tk.y - 10, c: '#ff8a5e', s: 'hit' });
  }
  updateTicks(dt, survivors) {
    const E = this.enemies, w = this.world;
    const ground = (x, y) => { const t = w.tile(Math.floor(x / TILE), Math.floor(y / TILE)); return t === T_SOLID || t === T_ONEWAY; };
    for (const tk of E.ticks || []) {
      tk.t -= dt;
      // airborne: leaps and knock-backs fall until they land
      if (tk.air || tk.st === 'leap' || (tk.st === 'ko' && tk.vy !== 0)) {
        tk.vy += 1500 * dt;
        const nx = tk.x + tk.vx * dt, ny = tk.y + tk.vy * dt;
        if (w.solidAt(Math.floor((nx + (tk.vx > 0 ? tk.w : 0)) / TILE), Math.floor((tk.y + 6) / TILE))) tk.vx = -tk.vx * 0.3; else tk.x = nx;
        if (tk.vy > 0 && ground(tk.x + tk.w / 2, ny + tk.h)) { tk.y = Math.floor((ny + tk.h) / TILE) * TILE - tk.h; tk.vy = 0; tk.vx = 0; tk.air = false; if (tk.st === 'leap') { tk.st = 'idle'; tk.t = 0.8; } }
        else tk.y = ny;
        if (tk.y > w.H * TILE + 200) { tk.x = tk.home; tk.y = tk.homeY ?? tk.y; tk.vy = 0; tk.vx = 0; tk.air = false; tk.on = null; tk.st = 'idle'; tk.ko = 0; tk.t = 0.5; }
      }
      if (tk.st === 'ko') { tk.ko -= dt; if (tk.ko <= 0 && !tk.air) { tk.st = 'idle'; tk.t = 1; } continue; }
      // clinging: ride the survivor and nip every couple of seconds until it is shaken off
      if (tk.on) {
        const s = survivors.find((q) => q.pid === tk.on);
        if (!s || s.dn || s.es || s.out || (s.hd !== null && s.hd !== undefined)) { this.knockTick(tk, 1); continue; }
        // v2.18: crouch for a moment and you scrape it off against the ground
        tk.scrape = s.cr ? (tk.scrape || 0) + dt : 0; if (tk.scrape > 0.7) { tk.scrape = 0; this.knockTick(tk, s.f || 1); continue; }
        tk.x = s.x + s.w / 2 - tk.w / 2 - (s.f || 1) * 6; tk.y = s.y + 10; tk.bite -= dt;
        if (tk.bite <= 0) { tk.bite = 2.4; this.damagePlayer(s.pid, 1, 't'); this.hostEvent({ k: 'fx', text: 'NIP', x: tk.x + 9, y: tk.y - 8, c: '#ff6a5e' }); }
        continue;
      }
      if (tk.st === 'leap') {
        for (const s of survivors) {
          if (s.dn || s.es || s.out || s.dib || (s.hd !== null && s.hd !== undefined)) continue;
          if (aabb({ x: tk.x, y: tk.y, w: tk.w, h: tk.h }, s)) { tk.on = s.pid; tk.st = 'cling'; tk.bite = 1.6; tk.vx = tk.vy = 0; tk.air = false; this.hostEvent({ k: 'tickon', pid: s.pid }); break; }
        }
        continue;
      }
      // look for someone close on about the same level
      let tgt = null, bd = 7 * TILE;
      for (const s of survivors) {
        if (s.dn || s.es || s.out || s.dib || (s.hd !== null && s.hd !== undefined)) continue;
        const sx = s.x + s.w / 2, d = Math.abs(sx - (tk.x + tk.w / 2));
        if (d < bd && Math.abs(s.y + s.h - (tk.y + tk.h)) < 3 * TILE && w.los(tk.x + 9, tk.y + 2, sx, s.y + 20)) { tgt = s; bd = d; }
      }
      let gx = null, sp = 70;
      if (tgt) {
        gx = tgt.x + tgt.w / 2; sp = 150;
        if (!tk.seen) { tk.seen = true; this.hostEvent({ k: 'fx', text: '!', x: tk.x + 9, y: tk.y - 14, c: '#ff6a5e', s: 'beep' }); }
        if (bd < 3.6 * TILE && tk.t <= 0) {
          const dx = gx - (tk.x + tk.w / 2), up = (tgt.y + tgt.h / 2) - (tk.y + tk.h);
          tk.st = 'leap'; tk.air = true; tk.vx = clamp(dx * 2.6, -460, 460); tk.vy = -380 + Math.min(0, up) * 2.2; tk.t = 1.6; tk.f = Math.sign(dx) || tk.f;
          this.hostEvent({ k: 'fx', text: 'SKRR', x: tk.x + 9, y: tk.y - 10, c: '#ff8a5e' });
          continue;
        }
      } else {
        tk.seen = false;
        if (tk.st === 'hunt' && tk.t > 0) { gx = tk.gx; sp = 120; }
        else {
          if (tk.st === 'hunt') tk.st = 'idle';
          if (tk.t <= 0) { tk.t = 1 + Math.random() * 2.5; tk.wx = tk.home + (Math.random() * 2 - 1) * 5 * TILE; tk.pause = Math.random() < 0.4; }
          gx = tk.pause ? null : tk.wx;
        }
      }
      if (gx != null) {
        const dx = gx - (tk.x + tk.w / 2);
        if (Math.abs(dx) > 4) {
          tk.f = Math.sign(dx);
          const nx = tk.x + tk.f * sp * dt, ahead = nx + (tk.f > 0 ? tk.w : 0);
          if (!w.solidAt(Math.floor(ahead / TILE), Math.floor((tk.y + 4) / TILE)) && ground(ahead, tk.y + tk.h + 2) && Math.abs(nx - tk.home) < 12 * TILE) tk.x = nx;
          else if (!tgt) tk.t = 0;
        }
      }
    }
  }

  // ----- sentry turrets: sweep a laser, lock on, then fire a 3-round burst -----
  damageTurret(tu, n) {
    tu.hp -= n; tu.fl = 0.15;
    if (tu.hp <= 0) { this.jobTick('turrets'); tu.off = 22; tu.hp = turretHp(this.R && this.R.cfg); tu.st = 'scan'; this.robotScrap(tu.x, tu.y + 10, 2); this.hostEvent({ k: 'fx', text: 'x', x: tu.x, y: tu.y, c: '#7fe3ff', s: 'boom', shake: 4 }); this.hostEvent({ k: 'boom2', x: Math.round(tu.x), y: Math.round(tu.y + 6), s: 1.25 }); }
    else this.hostEvent({ k: 'fx', text: 'x', x: tu.x, y: tu.y + 6, c: '#7fe3ff', s: 'clink' });
  }
  updateTurrets(dt, survivors) {
    const E = this.enemies, w = this.world;
    for (const tu of E.turrets || []) {
      tu.fl = Math.max(0, tu.fl - dt);
      if (tu.off > 0) { tu.off -= dt; continue; }
      if (tu.burn > 0) { tu.burn = Math.max(0, tu.burn - dt); tu.burnT = (tu.burnT || 0) - dt; if (tu.burnT <= 0) { tu.burnT = 0.6; this.damageTurret(tu, 1); if (tu.off > 0) continue; } } else tu.burnT = 0;
      if (tu.shock > 0) { tu.shock = Math.max(0, tu.shock - dt); tu.daze = Math.max(tu.daze || 0, 0.1); }
      if (tu.daze > 0) { tu.daze -= dt; continue; }
      let tgt = null, best = 9 * TILE;
      for (const s of survivors) {
        if (s.dn || s.es || s.out || s.dib || (s.hd !== null && s.hd !== undefined)) continue;
        const sx = s.x + s.w / 2, sy = s.y + s.h / 2, d = dist(tu.x, tu.y, sx, sy);
        if (d > best || sy < tu.y) continue;
        const ang = Math.atan2(sy - tu.y, sx - tu.x);
        const seeIt = tu.st !== 'scan' || Math.abs(ang - tu.a) < 0.2;
        if (seeIt && w.los(tu.x, tu.y + 8, sx, sy)) { tgt = s; best = d; }
      }
      if (tu.st === 'scan') {
        // v2.11: a noise turns the sentry's laser toward it for a few seconds; otherwise it sweeps at an uneven pace
        if (tu.look > 0) { tu.look -= dt; tu.a += clamp(tu.lookA - tu.a, -1.8 * dt, 1.8 * dt); }
        else { tu.a += tu.sw * (0.5 + 0.4 * Math.sin((tu.t2 = (tu.t2 || 0) + dt) * 0.9 + tu.id)) * dt; if (tu.a > Math.PI * 0.86) tu.sw = -1; if (tu.a < Math.PI * 0.14) tu.sw = 1; }
        if (tgt) { tu.st = 'lock'; tu.t = 0.95; this.hostEvent({ k: 'fx', text: 'x', x: tu.x, y: tu.y + 10, c: '#ff3a24', s: 'beep' }); }
      } else {
        if (tgt) { const want = Math.atan2(tgt.y + tgt.h / 2 - tu.y, tgt.x + tgt.w / 2 - tu.x); tu.a += clamp(want - tu.a, -2.6 * dt, 2.6 * dt); }
        tu.t -= dt;
        if (tu.st === 'lock' && tu.t <= 0) { if (tgt) { tu.st = 'fire'; tu.shots = 3; tu.t = 0; } else tu.st = 'scan'; }
        else if (tu.st === 'fire' && tu.t <= 0) {
          if (tu.shots > 0) {
            tu.shots--; tu.t = 0.13;
            E.proj.push({ id: projId++, k: 'bullet', x: tu.x + Math.cos(tu.a) * 16, y: tu.y + 6 + Math.sin(tu.a) * 16, vx: Math.cos(tu.a) * 460, vy: Math.sin(tu.a) * 460, o: 'e', t: 0 });
            this.hostEvent({ k: 'fx', text: 'x', x: tu.x + Math.cos(tu.a) * 22, y: tu.y + Math.sin(tu.a) * 22, c: '#ffd07a', s: 'bang' });
          } else { tu.st = 'cool'; tu.t = 1.6; }
        } else if (tu.st === 'cool' && tu.t <= 0) tu.st = tgt ? 'lock' : 'scan', tu.t = 0.75;
      }
    }
  }

  // ----- Korp soldiers with guns -----
  updateGrunts(dt, survivors) {
    const E = this.enemies, w = this.world, R = this.R;
    for (const g of E.grunts) {
      g.fl = Math.max(0, (g.fl || 0) - dt);
      if (g.kx) {
        const nx = g.x + g.kx * dt, ahead = Math.floor((nx + (g.kx > 0 ? g.w : 0)) / TILE), feet = Math.floor((g.y + g.h + 2) / TILE);
        if (!w.solidAt(ahead, Math.floor((g.y + 20) / TILE)) && (w.solidAt(ahead, feet) || w.tile(ahead, feet) === T_ONEWAY)) g.x = nx; else g.kx = 0;
        g.kx *= Math.exp(-dt * 9); if (Math.abs(g.kx) < 20) g.kx = 0;
      }
      // (clamped at 0: a tiny negative left over looked 'down' on screen while he was up again, walking and shooting)
      if (g.ko > 0) { g.ko = Math.max(0, g.ko - dt); if (g.ko > 0) continue; g.rise = diffOf(this.R && this.R.cfg).rise || 4.5; g.aim = 0; }
      // v2.39: he comes round dazed and gets up slowly (about 4 to 5 seconds) before he does anything else (fimi)
      if (g.rise > 0) { g.rise = Math.max(0, g.rise - dt); g.aim = 0; g.buttUp = null; if (g.rise > 0) continue; g.woke = 1; }
      // status effects (burning / shocked)
      if (g.burn > 0) {
        g.burn = Math.max(0, g.burn - dt);
        g.burnT = (g.burnT || 0) - dt;
        if (g.burnT <= 0) { g.burnT = 0.55; g.hp = (g.hp ?? this.gruntHp(g)) - 1; g.fl = Math.max(g.fl, 0.08); if (g.hp <= 0) { this.koGrunt(g); this.R.kos = (this.R.kos || 0) + 1; this.koLoot(g); g.hp = this.gruntHp(g); g.burn = 0; this.hostEvent({ k: 'fx', text: 'BURNED!', x: g.x + 11, y: g.y - 10, c: '#ff8a2a', s: 'hit' }); continue; } }
      } else g.burnT = 0;
      if (g.shock > 0) { g.shock = Math.max(0, g.shock - dt); g.daze = Math.max(g.daze || 0, 0.08); }
      if (this.fleeBlast(g, dt)) continue;
      // v2.13: back on his feet. Rifle and radio first, then a call on the radio
      if (g.woke && !g.radioAt) { g.woke = 0; this.gruntRadio(g); }
      if (g.gunAt || g.radioAt) {
        const gear = g.gunAt || g.radioAt, dx = gear.x - (g.x + 11);
        if (Math.abs(dx) < 10) {
          if (g.gunAt) g.gunAt = null; else { g.radioAt = null; if (g.woke) { g.woke = 0; this.gruntRadio(g); } }
        } else {
          g.f = Math.sign(dx); const nx = g.x + g.f * 70 * dt, ahead = Math.floor((nx + (g.f > 0 ? g.w : 0)) / TILE), feetT = Math.floor((g.y + g.h + 2) / TILE);
          if (!w.solidAt(ahead, Math.floor((g.y + 20) / TILE)) && (w.solidAt(ahead, feetT) || w.tile(ahead, feetT) === T_ONEWAY)) g.x = nx; else { g.gunAt = null; g.radioAt = null; }
        }
        if (g.gunAt) { g.aim = 0; g.fireT = Math.max(g.fireT, 0.8); }
      }
      // v2.13: a soldier who sees a fallen comrade goes over and helps him up
      if (!(g.aim > 0) && !g.gunAt) {
        let mate = g.help != null ? E.grunts[g.help] : null;
        if (!mate || !(mate.ko > 0)) { mate = null; g.help = null; for (const o of E.grunts) if (o !== g && o.ko > 2 && Math.abs(o.x - g.x) < 8 * TILE && Math.abs(o.y - g.y) < 1.5 * TILE && w.los(g.x + 11, g.y + 14, o.x + 11, o.y + 30)) { mate = o; g.help = o.id; g.helpT = 0; break; } }
        if (mate) {
          const dx = mate.x - g.x;
          if (Math.abs(dx) > 18) { g.f = Math.sign(dx); const nx = g.x + g.f * 90 * dt, ahead = Math.floor((nx + (g.f > 0 ? g.w : 0)) / TILE), feetT = Math.floor((g.y + g.h + 2) / TILE); if (!w.solidAt(ahead, Math.floor((g.y + 20) / TILE)) && (w.solidAt(ahead, feetT) || w.tile(ahead, feetT) === T_ONEWAY)) g.x = nx; else g.help = null; }
          else {
            g.helpT = (g.helpT || 0) + dt;
            if (g.helpT > 1.8) { mate.ko = 0; mate.woke = 1; g.help = null; this.say('On your feet. Stay sharp.', g.x + 11, g.y - 18, 'korp', 2); g.hunt = 4; mate.hunt = 4; }
          }
        }
      }
      if (g.daze > 0) { g.daze -= dt; g.aim = 0; continue; }
      // v2.15: soldiers can jump and drop. While in the air they just fly and land
      if (g.air) { this.gruntAir(g, dt); continue; }
      if (g.heard > 0) g.heard -= dt;
      if (g.guardT > 0) { g.guardT -= dt; g.aim = 0; continue; }
      let tgt = null;
      const gx = g.x + g.w / 2, gy = g.y + 14;
      if (g.cuff) { g.aim = 0; continue; } // busy cuffing someone or walking them back to the cage
      // v2.16: he saw you duck into a hiding spot: he walks over, yanks it open and pulls you out
      if (!g.drag && g.sawPid != null && R.t - (g.sawT ?? -9) < 2.5) {
        const hs = survivors.find((q) => q.pid === g.sawPid && q.hd !== null && q.hd !== undefined && typeof q.hd === 'number' && !q.dn);
        const c = hs && R.closets[hs.hd];
        if (c && Math.abs(c.x - gx) < 9 * TILE && Math.abs(c.y - (g.y + g.h)) < 3 * TILE) { g.drag = { pid: hs.pid, cl: c.id, t: 0 }; this.say(line('korp.bin'), gx, g.y - 18, 'korp', 1.8); }
      }
      if (g.drag) {
        const D = g.drag, c = R.closets[D.cl], hs = survivors.find((q) => q.pid === D.pid);
        D.t += dt;
        if (!c || !hs || hs.hd !== D.cl || D.t > 8) { g.drag = null; }
        else {
          const ddx = c.x - gx;
          if (Math.abs(ddx) > 26) { this.gStep(g, Math.sign(ddx), 120, dt, true); continue; }
          g.f = Math.sign(ddx) || g.f;
          this.hostEvent({ k: 'drag', pid: D.pid, cl: D.cl, x: c.x, y: c.y, f: g.f });
          g.drag = null; g.sawPid = null; g.aim = 0.8; g.fireT = Math.max(g.fireT, 0.8); g.hunt = 4; g.lastSeenX = c.x;
          continue;
        }
      }
      for (const s of survivors) {
        if (s.dn || s.es || s.out || s.dib || (s.hd !== null && s.hd !== undefined)) continue;
        const sx = s.x + s.w / 2, sy = s.y + 14;
        const sm = diffOf(R.cfg).sight, vr = (s.cr ? 6 : 11) * sm, back = (s.cr ? 1.2 : 3) * sm; // a crouched survivor has to be much closer to be seen
        if (Math.abs(sy - gy) < 3 * TILE && Math.abs(sx - gx) < vr * TILE && (Math.sign(sx - gx) === g.f || Math.abs(sx - gx) < back * TILE) && w.los(gx, gy, sx, sy)) { tgt = s; break; }
      }
      if (tgt) {
        const sx = tgt.x + tgt.w / 2;
        g.f = Math.sign(sx - gx) || g.f;
        if (g.aim <= 0) {
          g.aim = 0.6; this.say(line('korp.spot'), gx, g.y - 18, 'korp');
          // shout it out: soldiers close by turn and come to check
          for (const o of E.grunts) if (o !== g && o.ko <= 0 && Math.abs(o.x - g.x) < 9 * TILE && Math.abs(o.y - g.y) < 3 * TILE && !(o.aim > 0)) { o.f = Math.sign(sx - (o.x + o.w / 2)) || o.f; o.hunt = 3.5; o.lastSeenX = sx; }
        }
        // v2.16: each soldier decides for himself: about four in ten are chasers who run you down like the Enforcer,
        // the rest hold their ground and shoot
        if (g.chaser == null) g.chaser = ((g.id * 7919 + ((this.R && this.R.cfg && this.R.cfg.seed) | 0)) % 10 + 10) % 10 < 4;
        if (g.chaser && !g.chaseSaid) { g.chaseSaid = 1; this.say(line('korp.chase'), gx, g.y - 18, 'korp', 1.8); }
        g.sawPid = tgt.pid; g.sawT = R.t;
        g.hunt = g.chaser ? 7 : 3.2; g.lastSeenX = sx; g.lastSeenY = tgt.y + tgt.h; g.search = null; g.lostCalled = 0;
        // v2.15: push in when you are far away, and keep a little distance when you are close
        { const ddx = sx - gx;
          if (g.chaser && g.type !== 'shield') { if (Math.abs(ddx) > 1.8 * TILE) this.gStep(g, Math.sign(ddx), 150, dt, true); }
          else if (Math.abs(ddx) > (g.type === 'shield' ? 6 : 8) * TILE) this.gStep(g, Math.sign(ddx), g.type === 'shield' ? 60 : 84, dt, true);
          else if (Math.abs(ddx) < 1.6 * TILE && g.type !== 'shield') { const f0 = g.f; this.gStep(g, -Math.sign(ddx), 50, dt, false); g.f = f0; } }
        // v2.39: some rifle soldiers hit you with the butt of the rifle when you get right up close. He pulls it
        // back first (you can see it and get out of the way), then swings: 1 heart and a shove.
        { const DB = diffOf(R.cfg);
          if (g.butt == null) g.butt = g.type !== 'shield' && ((((g.id * 31 + ((R.cfg && R.cfg.seed) | 0)) % 10) + 10) % 10) < Math.round((DB.butt ?? 0.5) * 10);
          g.buttCd = Math.max(0, (g.buttCd || 0) - dt);
          const ddx = sx - gx, ady = Math.abs((tgt.y + tgt.h) - (g.y + g.h)), close = Math.abs(ddx) < 1.45 * TILE && ady < 22;
          if (g.butt && !(g.buttT > 0) && !g.buttCd && close && !(g.daze > 0) && !g.cuff) { g.buttT = DB.buttWind ?? 0.45; g.buttF = g.f; this.hostEvent({ k: 'gbutt', g: g.id, ph: 1 }); }
          if (g.buttT > 0) {
            g.buttT -= dt; g.f = g.buttF || g.f; g.fireT = Math.max(g.fireT, 0.5);
            if (g.buttT <= 0) {
              g.buttCd = DB.buttCd ?? 1.8; this.hostEvent({ k: 'gbutt', g: g.id, ph: 2 });
              const inFront = Math.sign(ddx) === g.f || Math.abs(ddx) < 10;
              if (inFront && Math.abs(ddx) < 1.75 * TILE && ady < 26) {
                this.damagePlayer(tgt.pid, 1, 'm');
                this.hostEvent({ k: 'push', pid: tgt.pid, vx: g.f * (DB.buttPush ?? 320) });
                this.hostEvent({ k: 'fx', text: 'THWACK!', x: gx + g.f * 22, y: g.y + 6, c: '#e2453c', s: 'hit', shake: 4 });
              }
            }
          }
        }
        g.fireT -= dt;
        if (g.fireT <= 0 && !(g.buttT > 0)) {
          g.fireT = 1.4 * diffOf(R.cfg).fire;
          E.proj.push({ id: projId++, k: 'bullet', x: gx + g.f * 16, y: gy + 4, vx: g.f * 430, vy: 0, o: 'e', t: 0, gid: g.id });
          this.hostEvent({ k: 'fx', text: 'BANG!', x: gx + g.f * 30, y: g.y, c: '#2b2b2b', s: 'bang' });
        }
      } else {
        g.aim = Math.max(0, g.aim - dt);
        g.fireT = Math.max(g.fireT, 0.7);
        // lost you: push toward where you were for a few seconds, then go back to pacing
        if (g.hunt > 0) {
          g.hunt -= dt;
          if (g.hunt <= 0) {
            this.say(line('korp.lost'), g.x + 11, g.y - 18, 'korp', 2);
            // v2.15: he radios two others to come and sweep where you were last seen
            if (g.lastSeenX != null && !g.lostCalled && !g.radioAt && !g.radioGone) { g.lostCalled = 1; this.callSearch(g, g.lastSeenX, g.lastSeenY ?? g.y + g.h); }
          }
          const dx = (g.lastSeenX ?? gx) - gx;
          // v2.19: right under where he saw you on a ledge: he still tries to jump up after you
          const above = g.lastSeenY != null && g.y + g.h - g.lastSeenY > TILE * 0.9;
          if (Math.abs(dx) > 10 || above) {
            if (!this.gStep(g, Math.sign(dx) || g.f, g.chaser ? 150 : 104, dt, true) || Math.abs(g.x - g.home) > (g.chaser ? 40 : 22) * TILE) g.hunt = 0;
          } else g.hunt = Math.min(g.hunt, 1.2);
          continue;
        }
        // v2.15: called in to sweep an area: go there, look around, then report back
        if (g.search) {
          const S = g.search; S.t -= dt;
          if (S.sayT > 0) { S.sayT -= dt; if (S.sayT <= 0) this.say(S.line, gx, g.y - 18, 'korp', 1.8); }
          const dx = S.x - gx;
          if (S.t <= 0) { g.search = null; this.say(line('korp.clear'), gx, g.y - 18, 'korp', 2); }
          else if (Math.abs(dx) > 1.5 * TILE && !S.there) { if (!this.gStep(g, Math.sign(dx), 100, dt, true)) S.there = 1; }
          else { S.there = 1; S.lk = (S.lk || 0) - dt; if (S.lk <= 0) { S.lk = 1.4 + Math.random() * 1.6; S.wx = S.x + (Math.random() * 2 - 1) * 3 * TILE; g.f = -g.f; } const ddx = (S.wx ?? S.x) - gx; if (Math.abs(ddx) > 8) this.gStep(g, Math.sign(ddx), 52, dt, false); }
          continue;
        }
        // far from his post (after a chase): head back, or take up a new post here if the way back is blocked
        if (Math.abs(g.x - g.home) > 9 * TILE || Math.abs((g.homeY ?? g.y) - g.y) > TILE) {
          g.retT = (g.retT || 0) + dt;
          const moved = g.retT < 14 && Math.abs((g.homeY ?? g.y) - g.y) <= 6 * TILE && this.gStep(g, Math.sign(g.home - g.x), 64, dt, true);
          if (!moved) { g.home = g.x; g.homeY = g.y; g.retT = 0; g.wx = null; }
          continue;
        }
        g.retT = 0;
        // v2.11: wander. Walk to a spot, stop, look both ways, pick somewhere else. No fixed beat.
        if (g.wt > 0) {
          const half = g.wt > g.wtLook && g.wt - dt <= g.wtLook; g.wt -= dt;
          if (half) g.f = -g.f;
          continue;
        }
        if (g.wx == null) {
          const span = (g.camp != null ? 2.5 : g.type === 'shield' ? 4 : 7) * TILE;
          g.wx = clamp(g.home + (Math.random() * 2 - 1) * span, g.home - span, g.home + span);
          if (Math.abs(g.wx - (g.x + g.w / 2)) < TILE) g.wx = g.x + g.w / 2 + (Math.random() < 0.5 ? -2 : 2) * TILE;
        }
        const dx = g.wx - (g.x + g.w / 2);
        g.f = Math.sign(dx) || g.f;
        const nx = g.x + g.f * (g.type === 'shield' ? 44 : 58) * dt;
        const ahead = Math.floor((nx + (g.f > 0 ? g.w : 0)) / TILE), feet = Math.floor((g.y + g.h + 2) / TILE);
        const blocked = w.solidAt(ahead, Math.floor((g.y + 20) / TILE)) || !(w.solidAt(ahead, feet) || w.tile(ahead, feet) === T_ONEWAY) || Math.abs(nx - g.home) > 9 * TILE;
        if (blocked || Math.abs(dx) < 4) { g.wx = null; g.wt = 1.2 + Math.random() * 2.6; g.wtLook = g.wt * (0.3 + Math.random() * 0.4); }
        else g.x = nx;
      }
    }
  }

  // v2.15: one step for a soldier. Walks if the way is clear. When chasing he also jumps up ledges up to three tiles,
  // hops gaps up to three tiles and drops off ledges up to six tiles down. Returns false if he can't go that way.
  gStep(g, dir, sp, dt, chase) {
    if (!dir) return false;
    const w = this.world, G = 2000;
    if (g.homeY == null) g.homeY = g.y;
    g.f = dir;
    const solid = (tx, ty) => w.solidAt(tx, ty);
    const nx = g.x + dir * sp * dt, ahead = Math.floor((nx + (dir > 0 ? g.w : 0)) / TILE);
    const feetR = Math.floor((g.y + g.h + 2) / TILE), r0 = Math.floor((g.y + 2) / TILE), r1 = Math.floor((g.y + g.h - 4) / TILE);
    let wall = false; for (let r = r0; r <= r1; r++) if (solid(ahead, r)) wall = true;
    const floorAt = (tx, ty) => solid(tx, ty) || w.tile(tx, ty) === T_ONEWAY;
    const floor = floorAt(ahead, feetR);
    const clearCol = (tx, top, bot) => { for (let r = top; r <= bot; r++) if (solid(tx, r)) return false; return true; };
    const bodyT = Math.ceil(g.h / TILE);
    // v2.19: a soldier chasing you up onto a ledge or an upper route jumps up after you, and drops back down
    // through a ledge when you are below him
    if (chase && g.lastSeenY != null && !((g.climbCd = Math.max(0, (g.climbCd || 0) - dt)) > 0)) {
      const feetY = g.y + g.h, cx = g.x + g.w / 2, cCol = Math.floor(cx / TILE), up = feetY - g.lastSeenY;
      if (up > TILE * 0.9) {
        let best = null;
        for (let k = 0; k <= 4; k++) for (let h = 1; h <= 5; h++) {
          const tx = cCol + dir * k, row = feetR - h;
          if (!floorAt(tx, row) || !clearCol(tx, row - bodyT, row - 1)) continue;
          if (!clearCol(cCol, r0 - h, r0 - 1) || !clearCol(Math.floor((g.x + g.w - 2) / TILE), r0 - h, r0 - 1)) continue;
          // the higher it gets him without going far past where he saw you, the better; closer is better too
          const rise = h * TILE, over = Math.max(0, rise - up - TILE * 1.5), sc = Math.min(rise, up) - over * 2 - k * 6;
          if (!best || sc > best.sc) best = { tx, h, sc };
        }
        if (best && best.h >= 1) {
          const vy = Math.sqrt(2 * G * (best.h * TILE + 30)), tUp = vy / G, tAll = tUp + Math.sqrt(2 * 30 / G);
          g.vy = -vy; g.vx = ((best.tx + 0.5) * TILE - cx) / tAll; g.air = true; g.climbCd = 0.5; g.f = dir; return true;
        }
      } else if (up < -TILE * 2 && w.tile(Math.floor(cx / TILE), feetR) === T_ONEWAY && Math.abs((g.lastSeenX ?? cx) - cx) < 5 * TILE) {
        g.y += 4; g.vy = 60; g.vx = dir * sp * 0.6; g.air = true; g.climbCd = 0.8; return true;
      }
    }
    if (!wall && floor) { g.x = nx; return true; }
    if (!chase) return false;
    if (wall) {
      for (let h = 1; h <= 3; h++) {
        const stand = feetR - h;
        if (solid(ahead, stand) && clearCol(ahead, stand - bodyT, stand - 1) && clearCol(Math.floor((g.x + 2) / TILE), r0 - h, r0 - 1) && clearCol(Math.floor((g.x + g.w - 2) / TILE), r0 - h, r0 - 1)) {
          g.vy = -Math.sqrt(2 * G * (h * TILE + 22)); g.vx = dir * Math.max(sp, 120); g.air = true; return true;
        }
      }
      return false;
    }
    for (let k = 1; k <= 3; k++) {
      const tx = ahead + dir * k;
      if (floorAt(tx, feetR) && clearCol(tx, feetR - bodyT, feetR - 1)) { g.vy = -560; g.vx = dir * ((k + 1) * TILE + 10) / 0.56; g.air = true; return true; }
    }
    for (let d = 1; d <= 6; d++) if (floorAt(ahead, feetR + d)) { g.x = nx; g.vx = dir * sp; g.vy = 0; g.air = true; return true; }
    return false;
  }
  gruntAir(g, dt) {
    const w = this.world;
    g.vy = Math.min(900, (g.vy || 0) + 2000 * dt);
    const nx = g.x + (g.vx || 0) * dt;
    const r0 = Math.floor((g.y + 2) / TILE), r1 = Math.floor((g.y + g.h - 4) / TILE), col = Math.floor((nx + ((g.vx || 0) > 0 ? g.w : 0)) / TILE);
    let wall = false; for (let r = r0; r <= r1; r++) if (w.solidAt(col, r)) wall = true;
    if (!wall) g.x = nx; else g.vx = 0;
    const prevFeet = g.y + g.h, ny = g.y + g.vy * dt, feet = ny + g.h;
    const c0 = Math.floor((g.x + 2) / TILE), c1 = Math.floor((g.x + g.w - 2) / TILE);
    if (g.vy > 0) {
      const ty = Math.floor(feet / TILE);
      let land = false; for (let c = c0; c <= c1; c++) if ((w.solidAt(c, ty) || w.tile(c, ty) === T_ONEWAY) && prevFeet <= ty * TILE + 1) land = true;
      if (land) { g.y = ty * TILE - g.h; g.vy = 0; g.vx = 0; g.air = false; return; }
    } else {
      const ty = Math.floor(ny / TILE);
      let bump = false; for (let c = c0; c <= c1; c++) if (w.solidAt(c, ty)) bump = true;
      if (bump) { g.vy = 0; return; }
    }
    g.y = ny;
    if (g.y > w.H * TILE + 200) { g.y = g.homeY ?? g.y; g.x = g.home; g.air = false; g.vy = 0; g.vx = 0; }
  }
  callSearch(g, x, y) {
    const E = this.enemies;
    const free = E.grunts.filter((o) => o !== g && !(o.ko > 0) && !(o.aim > 0) && !(o.hunt > 0) && !o.search && o.help == null && !o.gunAt && Math.abs(o.x - g.x) < 30 * TILE && Math.abs(o.y - g.y) < 12 * TILE)
      .sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x)).slice(0, 2);
    if (!free.length) return;
    this.say(free.length > 1 ? 'Need two of you here. Sweep the area.' : 'I need backup here. Sweep the area.', g.x + 11, g.y - 18, 'korp', 2.4);
    free.forEach((o, i) => { o.search = { x: x + (i ? 1 : -1) * TILE, y, t: 16 + i * 3, sayT: 0.7 + i * 0.6, line: ['Copy. Moving.', 'On my way.'][i % 2] }; o.wt = 0; o.wx = null; });
  }

  // a thrown thing touches the floor: a clink and a little dust
  lobLand(p) { sfx('clink', 0.6 * this.hearing(p.x, p.y)); this.dust(p.x, p.y + 8, 4); }
  // v2.55: a soldier who sees a live grenade or flash runs from it if there is anywhere to go. True while he is busy with that.
  fleeBlast(g, dt) {
    if (g.air || g.daze > 0 || g.guardT > 0 || g.cuff) return false;
    const w = this.world, gx = g.x + g.w / 2, gy = g.y + 14;
    let hot = null, hd = 1e9;
    for (const p of this.enemies.proj) {
      if (p.dead || p.o === 'e' || p.fz == null || p.k === 'smoke') continue;
      const d = dist(p.x, p.y, gx, g.y + 22); if (d < hd && d < blastR(p) + (g.dodge ? 130 : 30) && (g.dodge || g.hunt > 0 || Math.sign(p.x - gx) === g.f || Math.abs(p.x - gx) < 2 * TILE) && w.los(p.x, p.y - 6, gx, gy)) { hot = p; hd = d; }
    }
    if (!hot && g.dodge && g.dodge.p && !g.dodge.p.dead) { g.aim = 0; return true; } // behind cover: stay there until it has gone off
    if (!hot) { if (g.dodge) { g.dodge = null; g.hunt = Math.max(g.hunt || 0, 4); g.fireT = Math.max(g.fireT, 0.6); } return false; }
    if (!g.dodge) {
      g.dodge = { t: 0.2 + Math.random() * 0.25 }; g.f = Math.sign(hot.x - gx) || g.f;
      if (!(this.time - (this.nadeSaid ?? -9) < 1.5)) { this.nadeSaid = this.time; this.say(['Grenade!', 'Get back!', 'Move, move!'][Math.random() * 3 | 0], gx, g.y - 18, 'korp', 1.4); }
    }
    g.dodge.p = hot; g.aim = 0; g.buttT = 0; g.drag = null; g.lastSeenX = hot.x;
    if ((g.dodge.t -= dt) > 0) return true;
    if (hd > blastR(hot) + 60) { g.f = Math.sign(hot.x - gx) || g.f; return true; }
    // (gStep climbs toward where he last saw you, so that is put aside while he runs)
    const ly = g.lastSeenY; g.lastSeenY = null;
    this.gStep(g, Math.sign(gx - hot.x) || -g.f, g.type === 'shield' ? 130 : 185, dt, true);
    g.lastSeenY = ly;
    return true;
  }

  updateProj(dt, survivors) {
    const E = this.enemies, w = this.world;
    for (const p of E.proj) {
      p.t += dt;
      // v2.55: anything thrown passes people by, lands, and only then goes off
      if (FUSE[p.k]) {
        if (lobStep(this.world, p, dt)) this.lobLand(p);
        // a drone's bomb you batted back still goes off on a drone
        if (p.k === 'bomb' && p.o !== 'e' && E.drones.some((d) => !d.dead && Math.abs(p.x - d.x) < droneBox(d).w && Math.abs(p.y - d.y) < droneBox(d).h)) this.explode(p);
        else if (p.fz != null && (p.fz -= dt) <= 0) this.explode(p);
        else if (p.t > 8) p.dead = true;
        continue;
      }
      const toss = p.k === 'bit' || p.k === 'rattle';
      if (toss) p.vy += 1400 * dt;
      const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt;
      if (w.solidAt(Math.floor(nx / TILE), Math.floor(ny / TILE))) {
        if (toss) {
          if (w.solidAt(Math.floor(nx / TILE), Math.floor(p.y / TILE))) p.vx *= -0.4;
          else { p.y = Math.floor(ny / TILE) * TILE - 2; p.dead = true; this.noiseAt(p.k, p.x, p.y, p.pw); continue; }
        } else { p.dead = true; this.hostEvent({ k: 'chip', x: Math.round(p.x), y: Math.round(p.y) }); continue; }
      } else { p.x = nx; p.y = ny; }
      if (p.t > 4) { p.dead = true; continue; }
      if (toss) continue;
      if (p.o === 'e') {
        for (const s of survivors) {
          if (s.dn || s.es || s.out || s.dib || (s.hd !== null && s.hd !== undefined)) continue;
          if (p.x > s.x - 4 && p.x < s.x + s.w + 4 && p.y > s.y && p.y < s.y + s.h) {
            this.damagePlayer(s.pid, 1, 'b'); p.dead = true; break;
          }
        }
        // v2.16: stray Korp bullets can hit the people following you too
        if (!p.dead && p.k === 'bullet' && this.R && this.R.camps) for (const c of this.R.camps) { for (const q of c.pris) { if (!q.freed || q.dead || q.hid || q.tied != null || (q.safe || 0) > 0 || this.time - (q.hitAt ?? -9) < 1.5) continue; if (Math.abs(p.x - q.x) < 11 && p.y > q.y - 44 && p.y < q.y) { p.dead = true; this.hostEvent({ k: 'phurt', c: c.id, pk: q.k }); break; } } if (p.dead) break; }
      } else {
        // player shots hit enemies (v2.34: Stan's and Chloe's sidearm shots only ever hit drones)
        const en = E.enf;
        if (p.fr) { for (const d of E.drones) if (!d.dead && Math.abs(p.x - d.x) < droneBox(d).w && Math.abs(p.y - d.y) < droneBox(d).h) { this.damageDrone(d, FRIEND_GUN.dmg); p.dead = true; break; } continue; }
        if (en && p.x > en.x && p.x < en.x + en.w && p.y > en.y && p.y < en.y + en.h) {
          if (en.immune <= 0 && en.st !== 'wait') { en.stun = p.stun ? p.stun * 1.3 : 2; en.immune = 4.5; en.st = 'stunned'; en.leap = null; this.hostEvent({ k: 'fx', text: 'OOF!', x: en.x + 14, y: en.y - 10, c: '#ee8a2c', s: 'hit' }); }
          p.dead = true; continue;
        }
        for (const d of E.drones) if (!d.dead && Math.abs(p.x - d.x) < droneBox(d).w && Math.abs(p.y - d.y) < droneBox(d).h) { this.damageDrone(d, p.dmg || 1); p.dead = true; break; }
        if (p.dead) continue;
        for (const g of E.grunts) if (g.ko <= 0 && p.x > g.x && p.x < g.x + g.w && p.y > g.y && p.y < g.y + g.h) {
          if (g.type === 'shield' && !(g.guardT > 0) && Math.sign(-p.vx) === g.f && !p.par) { p.dead = true; this.hostEvent({ k: 'fx', text: 'BLOCK', x: g.x + 11 + g.f * 14, y: p.y, c: '#9aa0b8', s: 'clink' }); break; }
          const pd = p.dmg || 1; g.hp = (g.hp ?? this.gruntHp(g)) - pd; g.fl = 0.15; g.kx = Math.sign(p.vx || 1) * (p.par ? 240 : 160); g.fireT = Math.max(g.fireT, 0.5); g.aim = 0;
          if (p.stun) g.daze = Math.max(g.daze || 0, Math.min(1.2, p.stun * 0.35));
          if (p.burn) g.burn = Math.max(g.burn || 0, p.burn);
          if (p.shock) { g.shock = Math.max(g.shock || 0, p.shock); g.daze = Math.max(g.daze || 0, Math.min(1.5, p.shock * 0.5)); }
          if (g.hp <= 0) { this.koGrunt(g); this.R.kos = (this.R.kos || 0) + 1; this.koLoot(g); g.hp = this.gruntHp(g); this.hostEvent({ k: 'fx', text: p.par ? 'RICOCHET!' : 'WHAM!', x: g.x + 11, y: g.y - 10, c: p.par ? '#5dff7a' : '#e2453c', s: 'hit' }); if (typeof p.o === 'string' && p.o !== 'e') this.hostEvent({ k: 'grade', pid: p.o, g: p.par ? 'rico' : 'ko' }); }
          else { this.hostEvent({ k: 'fx', text: p.par ? 'RICOCHET!' : 'HIT!', x: g.x + 11, y: g.y - 10, c: p.par ? '#5dff7a' : '#ee8a2c', s: 'hit' }); }
          if (p.pierce > 0) p.pierce--; else if (!p.par) p.dead = true;
          break;
        }
        // player-controlled Enforcer
        for (const v of this.allPlayerViews()) if (v.dib && p.x > v.x && p.x < v.x + v.w && p.y > v.y && p.y < v.y + v.h) { this.hostEvent({ k: 'stun', pid: v.pid, t: p.k === 'cork' ? (p.stun || 1.5) : 3 }); p.dead = true; break; }
      }
    }
    E.proj = E.proj.filter((p) => !p.dead);
  }

  explode(p) {
    p.dead = true;
    const E = this.enemies, w = this.world;
    // v2.35: a blast stops at walls and floors: only what it can reach in a straight line is hit
    const sees = (x, y) => w.los(p.x, p.y - 6, x, y) || w.los(p.x, p.y - 14, x, y);
    if (p.k === 'smoke') { this.hostEvent({ k: 'smoke', x: Math.round(p.x), y: Math.round(p.y), pw: p.pw || 1 }); return; }
    if (p.k === 'flash') {
      this.hostEvent({ k: 'flash', x: Math.round(p.x), y: Math.round(p.y), pw: p.pw || 1 });
      const pw = p.pw || 1, R3 = blastR(p), en = E.enf, dz = 2.5 * (0.6 + 0.4 * pw);
      if (en && en.st !== 'wait' && dist(p.x, p.y, en.x + en.w / 2, en.y + en.h / 2) < R3 + 20 && sees(en.x + en.w / 2, en.y + en.h / 2)) { en.stun = Math.max(en.stun, dz); en.st = 'stunned'; en.leap = null; }
      for (const g of E.grunts) if (g.ko <= 0 && dist(p.x, p.y, g.x + 11, g.y + 22) < R3 && sees(g.x + 11, g.y + 22)) { g.daze = dz; g.aim = 0; g.fireT = Math.max(g.fireT, dz); g.shock = Math.max(g.shock || 0, dz); }
      for (const d of E.drones) if (!d.dead && dist(p.x, p.y, d.x, d.y) < R3 + 20 && sees(d.x, d.y)) { if (pw >= 2) this.damageDrone(d, 2); d.daze = dz; d.alert = 0; d.shock = Math.max(d.shock || 0, dz); if (d.call > 0) this.cutCall(d); }
      for (const tu of E.turrets || []) if (dist(p.x, p.y, tu.x, tu.y) < R3 + 20 && sees(tu.x, tu.y + 6)) { tu.daze = 3; tu.st = 'scan'; tu.shock = Math.max(tu.shock || 0, 3); }
      for (const v of this.allPlayerViews()) if (v.dib && dist(p.x, p.y, v.x + v.w / 2, v.y + v.h / 2) < R3 + 20 && sees(v.x + v.w / 2, v.y + v.h / 2)) this.hostEvent({ k: 'stun', pid: v.pid, t: dz });
      return;
    }
    this.hostEvent({ k: 'fx', text: 'BOOM!', x: p.x, y: p.y - 20, c: '#ee8a2c', shake: Math.round(10 * Math.min(1.6, p.pw || 1)), r: Math.round(90 * Math.sqrt(p.pw || 1)) });
    // v2.19: a real blast: everyone inside it is hit, the centre hardest
    const R2 = blastR(p);
    this.hostEvent({ k: 'boom2', x: Math.round(p.x), y: Math.round(p.y), s: p.o === 'e' ? 0.8 : Math.min(1.8, 1.1 * Math.sqrt(p.pw || 1)), g: 1 });
    if (p.o === 'e') {
      for (const s of this.allPlayerViews()) if (!s.dib && !s.dn && !s.es && (s.hd === null || s.hd === undefined) && dist(p.x, p.y, s.x + s.w / 2, s.y + s.h / 2) < R2 && sees(s.x + s.w / 2, s.y + s.h / 2)) this.damagePlayer(s.pid, 1);
      return;
    }
    const en = E.enf;
    if (en && dist(p.x, p.y, en.x + en.w / 2, en.y + en.h / 2) < R2 + 20 && en.st !== 'wait' && sees(en.x + en.w / 2, en.y + en.h / 2)) { en.stun = 4; en.immune = 6; en.st = 'stunned'; en.leap = null; }
    for (const d of E.drones) if (!d.dead && dist(p.x, p.y, d.x, d.y) < R2 + 20 && sees(d.x, d.y)) { this.damageDrone(d, 2); if (!d.dead) d.burn = Math.max(d.burn || 0, 2.2); }
    for (const tu of E.turrets || []) if (tu.off <= 0 && dist(p.x, p.y, tu.x, tu.y) < R2 + 20 && sees(tu.x, tu.y + 6)) { this.damageTurret(tu, 2); if (tu.off <= 0) tu.burn = Math.max(tu.burn || 0, 2.2); }
    for (const g of E.grunts) {
      if (g.ko > 0) continue;
      const dd = dist(p.x, p.y, g.x + 11, g.y + 22); if (dd > R2 + 10 || !(sees(g.x + 11, g.y + 22) || sees(g.x + 11, g.y + 6))) continue;
      const k = 1 - dd / (R2 + 10), side = Math.sign(g.x + 11 - p.x) || 1;
      // inner 55%: knocked out. outer ring: 2 damage, thrown back and dazed
      if (k > 0.45 || (g.hp ?? 3) <= 2) { this.koGrunt(g); this.R.kos = (this.R.kos || 0) + 1; this.koLoot(g); }
      else { g.hp = (g.hp ?? 3) - 2; g.kx = side * 420 * k + side * 120; g.daze = Math.max(g.daze || 0, 1.5); g.aim = 0; g.fireT = Math.max(g.fireT, 1.5); g.fl = 0.15; g.hunt = Math.max(g.hunt || 0, 5); g.lastSeenX = p.x; g.burn = Math.max(g.burn || 0, 2.8); }
    }
    for (const tk of E.ticks || []) if (tk.ko <= 0 && dist(p.x, p.y, tk.x + 9, tk.y + 6) < R2 + 10 && sees(tk.x + 9, tk.y + 4)) this.knockTick(tk, Math.sign(tk.x - p.x) || 1);
    for (const v of this.allPlayerViews()) if (v.dib && dist(p.x, p.y, v.x + v.w / 2, v.y + v.h / 2) < R2 + 20 && sees(v.x + v.w / 2, v.y + v.h / 2)) this.hostEvent({ k: 'stun', pid: v.pid, t: 3.5 });
    for (const c of this.R.crates) if (!c.broken && dist(p.x, p.y, (c.gx + 0.5) * TILE, (c.gy + 0.5) * TILE) < R2) this.hostEvent({ k: 'crate', id: c.id });
  }

  damagePlayer(pid, n, from) {
    if (pid === this.me.pid) this.applyEvent({ k: 'dmg', pid, n, from });
    else this.net.sendTo(pid, { t: 'ev', e: { k: 'dmg', pid, n, from } });
  }

  sendSnap() {
    if (!this.net.online) return;
    const P = {};
    if (this.scene) P[this.me.pid] = this.myState();
    for (const p of this.players.values()) if (p.seen) P[p.pid] = { x: p.x, y: p.y, vx: p.vx, vy: p.vy, f: p.f, a: p.a, hp: p.hp, dn: p.dn, dt: p.dt, dm: p.dm, rv: p.rv, rk: p.rk, hd: p.hd, es: p.es, out: p.out, dib: p.dib, car: p.car, rm: p.rm, sw: p.sw, sh: p.sh, sd: p.sd };
    const m = { t: 'snap', P };
    const E = this.enemies;
    if (E && this.R) {
      m.R = { rt: Math.ceil(this.R.releaseT), rl: this.R.released, et: this.R.escapeT };
      if (E.enf) { const e = E.enf; m.E = [Math.round(e.x), Math.round(e.y), e.f, e.a, e.st === 'chase' ? 1 : 0, e.stun > 0 ? 1 : 0]; }
      m.D = E.drones.map((d) => [Math.round(d.x), Math.round(d.y), d.dead > 0 ? 1 : 0, d.alert > 0 ? 1 : 0, d.f, d.fl > 0 ? 1 : 0, d.hp, Math.round((d.call || 0) * 10), Math.round((d.ba || 0) * 100)]);
      m.G = E.grunts.map((g) => [Math.round(g.x), Math.round(g.y), g.f, g.ko > 0 ? 1 : 0, g.aim > 0 ? 1 : 0, g.fl > 0 ? 1 : 0, g.hp ?? 3, g.guardT > 0 ? 1 : 0, g.type === 'shield' ? 1 : 0, g.rise > 0 ? Math.max(1, Math.round(g.rise * 10)) : 0]);
      m.T = (E.turrets || []).map((tu) => [Math.round(tu.a * 100), tu.off > 0 ? 1 : 0, tu.st === 'scan' ? 0 : tu.st === 'lock' ? 1 : 2, tu.fl > 0 ? 1 : 0, tu.hp ?? 3]);
      m.K = (E.ticks || []).map((tk) => [Math.round(tk.x), Math.round(tk.y), ['idle', 'hunt', 'leap', 'cling', 'ko'].indexOf(tk.st), tk.f]);
      m.J = E.proj.map((p) => [p.id, p.k, Math.round(p.x), Math.round(p.y), Math.round(p.vx), Math.round(p.vy), ...(FUSE[p.k] ? [p.fz == null ? null : Math.round(p.fz * 100) / 100, p.pw || 1, p.o === 'e' ? 'e' : 0, p.b | 0] : [])]);
      m.I = this.R.items.map((i) => [i.id, Math.round(i.x), Math.round(i.y), i.carrier]);
    }
    this.net.broadcast(m);
  }

  applySnap(m) {
    for (const pid in m.P) if (pid !== this.me.pid) this.storeState(pid, m.P[pid]);
    const E = this.enemies, R = this.R;
    if (!E || !R || this.scene !== 'round') return;
    if (m.R) { R.releaseT = m.R.rt; if (m.R.rl && !R.released) R.released = true; if (!m.R.rl && R.released && (R.free || (R.cfg && R.cfg.mode !== 'player'))) R.released = false; R.escapeT = m.R.et; }
    if (m.E && E.enf) { const e = E.enf; e.x = m.E[0]; e.y = m.E[1]; e.f = m.E[2]; e.a = m.E[3]; e.chase = m.E[4]; e.stunned = m.E[5]; }
    if (m.D) m.D.forEach((a, i) => { const d = E.drones[i]; if (d) { d.x = a[0]; d.y = a[1]; d.dead = a[2]; d.alert = a[3]; d.f = a[4]; d.fl = a[5] ? 0.1 : 0; d.hp = a[6] ?? d.hp; d.call = (a[7] || 0) / 10; d.ba = (a[8] || 0) / 100; } });
    if (m.G) m.G.forEach((a, i) => { if (!E.grunts[i]) E.grunts[i] = { id: i, x: a[0], y: a[1], w: 22, h: 44, f: a[2], ko: 0, fireT: 1.5, home: a[0], aim: 0, rx: a[0], ry: a[1], hp: this.gruntHp(), drop: 1 }; const g = E.grunts[i]; if (g) { g.x = a[0]; g.y = a[1]; g.f = a[2]; g.ko = a[3]; g.aim = a[4]; g.fl = a[5] ? 0.1 : 0; g.hp = a[6] ?? 3; g.guardT = a[7] ? 1 : 0; g.type = a[8] ? 'shield' : 'rifle'; g.rise = (a[9] || 0) / 10; } });
    if (m.K) m.K.forEach((a, i) => { const tk = E.ticks && E.ticks[i]; if (tk) { tk.x = a[0]; tk.y = a[1]; tk.st = ['idle', 'hunt', 'leap', 'cling', 'ko'][a[2]] || 'idle'; tk.f = a[3]; } });
    if (m.T) m.T.forEach((a, i) => { const tu = E.turrets && E.turrets[i]; if (tu) { tu.a = a[0] / 100; tu.off = a[1]; tu.st = ['scan', 'lock', 'fire'][a[2]]; tu.fl = a[3] ? 0.1 : 0; tu.hp = a[4] ?? tu.hp; } });
    if (m.J) {
      const was = new Map(E.proj.map((p) => [p.id, p]));
      E.proj = m.J.map((a) => ({ id: a[0], k: a[1], x: a[2], y: a[3], vx: a[4], vy: a[5], fz: a[6] ?? null, pw: a[7], o: a[8], b: a[9] | 0 }));
      for (const p of E.proj) { const q = was.get(p.id); if (p.fz != null && !(q && q.landed)) this.lobLand(p); p.landed = p.fz != null; }
    }
    if (m.I) {
      for (const a of m.I) {
        const it = R.items.find((i) => i.id === a[0]);
        if (it) { it.x = a[1]; it.y = a[2]; it.carrier = a[3]; }
      }
      // fix local carry if host disagrees
      const mine = R.items.find((i) => i.carrier === this.me.pid);
      this.me.carry = mine ? mine.id : null;
    }
  }

  // ---------------------------------------------------------------- end of round
  finishRound(res) {
    const m = this.me, sv = this.sv, R = this.R;
    const mine = res.players[m.pid];
    const ch = res.chapter === 5 ? FREE_ROAM : CHAPTERS[res.chapter - 1];
    let reward = null, scraps = m.scrapsRound;
    const chBefore = sv.chapters | 0, doneBefore = !!sv.campaignDone; ensureRep(sv);
    const won = mine && (mine.dib ? !Object.values(res.players).some((p) => p.esc && !p.dib) : mine.esc);
    if (mine && mine.esc) {
      scraps += 15; // v2.39: was 25
      sv.wins++;
      if (ch.reward && !sv.abilities.includes(ch.reward)) { sv.abilities.push(ch.reward); reward = ch.reward; }
      if (ch.free) this.addXP(50, true);
      if (R && R.trinket && R.trinket.got) { sv.trinkets = sv.trinkets || []; if (!sv.trinkets.includes(R.trinket.i)) sv.trinkets.push(R.trinket.i); }
      // v2.13: prisoners you got out with you move into your HQ
      var savedP = 0;
      if (R && R.camps) for (const c of R.camps) for (const p of c.pris) if (p.freed && p.by === m.pid && !p.dead && p.tied == null) { sv.prisoners = sv.prisoners || []; if (sv.prisoners.length < 24) { sv.prisoners.push({ n: p.n, at: Date.now() }); savedP++; } }
      // v2.24: Stan or Chloe you found this raid join your team now that you got out with them
      if (R && R.joinPending) { const S = R[R.joinPending]; const withYou = !this.isSoloRound() || (S && (S.outWith || (!S.gone && !S.flee))); if (withYou) { sv.friends = sv.friends || []; if (!sv.friends.includes(R.joinPending)) { sv.friends.push(R.joinPending); var joined = R.joinPending; } } }
      if (R && R.dealer && R.dealer.freed) { sv.dealers = sv.dealers || []; if (!sv.dealers.includes(R.dealer.id)) { sv.dealers.push(R.dealer.id); var dealerNew = R.dealer.id; } }
      if (res.chapter === 1 && !sv.gun) { sv.gun = true; reward = reward || 'gun'; if (!sv.look.gun || sv.look.gun === 'none') sv.look.gun = 'popgun'; }
      // v2.20: escaping Chapter 1 the first time opens Free Roam
      if (res.chapter === 1 && (sv.chapters | 0) < 2 && !sv.campaignDone) var freeNew = true;
      if (!ch.free) sv.chapters = Math.max(sv.chapters, Math.min(4, res.chapter + 1));
      if (res.chapter === 4 && !sv.campaignDone) { sv.campaignDone = true; var campaignNew = true; }
    } else if (won) scraps += 20; // v2.39: was 30
    else scraps += 5;
    // v2.33: while you were out, the people at camp did their jobs (a raid counts if you extracted or lasted 2 minutes)
    if (!(mine && mine.dib) && R && (mine && mine.esc || (R.t || 0) >= 120)) var campNew = this.campJobs(!!(mine && mine.esc));
    if (charDef(m.look.char).id === 'survivor') scraps = Math.round(scraps * 1.1);
    // v2.23: on Raider and Overrun, a raid you don't extract from pays nothing: no loot, no scrap, no consolation
    const strict = mine && !mine.dib && !mine.esc && diffOf(R ? R.cfg : null).id >= 1;
    let lost = null;
    const pd = sv.pend; delete sv.pend;
    if (strict) {
      lost = forfeitRaid(sv, m.scrapsRound, R ? R.newLoot || [] : [], pd && pd.b);
      scraps = 0;
    } else sv.scraps += scraps - m.scrapsRound; // round scraps were added as you picked them up
    // v2.39: camp Rep for the rank road (not for the Enforcer side, and not for the tutorial run)
    let rank = null;
    if (mine && !mine.dib) {
      const esc = !!mine.esc, d = diffOf(R ? R.cfg : null).id;
      const ops = R && R.outposts ? R.outposts.filter((o) => o.taken).length : 0;
      const first = esc && !ch.free && (res.chapter >= chBefore || (res.chapter === 4 && !doneBefore));
      const rr = raidRep({ diff: d, esc, saved: typeof savedP === 'number' ? savedP : 0, outposts: ops, firstClear: first, dealer: typeof dealerNew !== 'undefined' && !!dealerNew });
      rank = { parts: rr.parts, ...addRep(sv, rr.delta) };
    }
    save();
    if (won) sfx('escape'); else sfx('lose');
    const cause = won ? null : m.caughtDown ? 'enforcer' : m.leftRaid ? 'left' : 'korp'; m.caughtDown = false; m.leftRaid = false;
    this.env.ui.results({ cause, rank, res, won, scraps, found: m.scrapsRound, reward, chapter: res.chapter, isHost: this.net.isHost, solo: this.isSolo(), campaignNew: typeof campaignNew !== 'undefined' && campaignNew, freeNew: typeof freeNew !== 'undefined' && freeNew, free: !!ch.free, city: !!res.city, cityClosed: !!res.closed, frJobs: R ? R.jobsDone | 0 : 0, frBounty: !!(R && R.bountyDone), frVault: !!(R && R.vault && R.vault.open), xp: R ? R.xpRound : 0, levelUps: R ? R.levelUps || 0 : 0, newWeapons: [], newLoot: R ? R.newLoot || [] : [], spent: m.scrapSpent || 0, dealer: typeof dealerNew !== 'undefined' ? dealerNew : null, savedP: typeof savedP !== 'undefined' ? savedP : 0, campNew: typeof campNew !== 'undefined' ? campNew : null, joined: typeof joined !== 'undefined' ? joined : null, friendLost: R && R.joinPending && !(sv.friends || []).includes(R.joinPending) ? R.joinPending : null, dealerLost: R && R.dealer && !R.dealer.freed && !(sv.dealers || []).includes(R.dealer.id) ? R.dealer.id : null, lost, diffName: diffOf(R ? R.cfg : null).name });
  }

  hostBackToHQ() {
    if (!this.net.isHost) return;
    this.hostEvent({ k: 'tohq' });
  }

  // ---------------------------------------------------------------- misc
  discoverRoom() {
    const b = this.me.body;
    const rm = this.world.roomAt(b.x + b.w / 2, b.y + b.h / 2);
    if (rm && !this.sv.rooms.includes(rm.id)) { this.sv.rooms.push(rm.id); save(); this.newRoom = rm.id; if (this.scene === 'round' && this.R && this.R.chat && this.R.chat.started && !this.R.chat.startAt) this.chat('room'); }
    this.curRoom = rm;
  }

  // v2.26: point out what is ahead of you (a soldier, a drone, a container, a part, the exit) or just the spot you are on
  pingAhead() {
    const m = this.me, b = m.body, R = this.R, E = this.enemies; if (!R || !b) return;
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, f = b.facing || 1, w = this.world;
    let best = null, bd = 1e9;
    const cand = (x, y, kind, wgt = 1) => {
      const dx = x - cx, dy = y - cy; if (Math.abs(dy) > 5 * TILE || Math.abs(dx) > 12 * TILE) return;
      if (Math.sign(dx) !== f && Math.abs(dx) > 3 * TILE) return;
      const d = (Math.abs(dx) + Math.abs(dy) * 1.5) * wgt; if (d < bd && w.los(cx, cy - 10, x, y)) { bd = d; best = { x, y, kind }; }
    };
    if (E) { for (const g of E.grunts) if (!(g.ko > 0) && !g.dead) cand((g.rx ?? g.x) + 11, (g.ry ?? g.y) + 20, 'soldier', 0.7); for (const d of E.drones) if (!(d.dead > 0)) cand(d.rx ?? d.x, d.ry ?? d.y, 'drone', 0.7); }
    for (const c of R.caches || []) if (!c.open) cand(c.x, c.y - 12, 'loot');
    for (const it of R.items || []) if (!it.carrier) cand(it.x, it.y - 8, 'item', 0.8);
    for (const e of R.exits || [R.exit]) if (e) cand((e.gx + e.w / 2) * TILE, (e.gy + e.h - 1) * TILE, 'exit', 1.2);
    const P = best || { x: cx, y: b.y + b.h - 4, kind: 'here' };
    this.req({ k: 'ping', x: P.x, y: P.y, kind: P.kind });
  }
  // v2.37: hide (or show again) one player's callouts on this device only
  mute(pid, on) { this.muted = this.muted || new Set(); if (on) this.muted.add(pid); else this.muted.delete(pid); }
  showEmote(pid, n) {
    if (this.muted && this.muted.has(pid)) return;
    const text = EMOTES[n] || '';
    if (pid === this.me.pid) { this.me.emote = text; this.me.emoteT = 2.5; }
    else { const p = this.players.get(pid); if (p) { p.emo = text; p.emoT = 2.5; } }
    sfx('emote');
  }

  hearing(x, y) {
    const b = this.me.body;
    if (x === undefined) return 1;
    return clamp(1.2 - dist(x, y, b.x, b.y) / (22 * TILE), 0, 1);
  }

  // a Hoop Havoc-style grade card beside you: a bold coloured title and a quiet line under it
  // ----- free roam: XP and levels (saved on this machine) -----
  levelPerks() { const L = this.sv.level || 1; return { hp: Math.min(3, Math.floor(L / 3)), scrap: L >= 5 ? 1 : 0 }; }
  addXP(n, quiet) {
    const R = this.R, sv = this.sv;
    if (!R || !R.free || this.me.isDiboy) return;
    sv.xp = (sv.xp || 0) + n; sv.level = sv.level || 1; R.xpRound += n;
    const b = this.me.body; if (!quiet && b) (this.xpPops = this.xpPops || []).push({ x: b.x + b.w / 2, y: b.y - 8, n, t: 0 });
    while (sv.xp >= xpNeed(sv.level)) {
      sv.xp -= xpNeed(sv.level); sv.level++; R.levelUps = (R.levelUps || 0) + 1;
      const L = sv.level, bonus = 6 * L; // v2.39: was 10 per level
      sv.scraps += bonus; this.me.scrapsRound += bonus;
      const perk = (L % 3 === 0 && L <= 9 ? '+1 max heart' : L === 5 ? '+50% scrap from pickups' : 'Level reward') + ` · +${bonus} scrap`;
      if (L % 3 === 0 && L <= 9) { this.me.maxHp++; this.me.hp = Math.min(this.me.maxHp, this.me.hp + 1); }
      this.grade(`LEVEL ${L}`, perk, 'p', { big: 1 }); sfx('escape'); this.flashT = Math.max(this.flashT || 0, 0.2);
    }
    save();
  }
  // v2.15: Stan hides in the basement and doesn't trust anyone. A twelve-line talk decides whether he joins you, or
  // walks off hating you (and then he sometimes turns up in Free Roam looking for a fight)
  talkStan() {
    const R = this.R, F = R && R.friend; if (!F || F.found || F.talking) return;
    F.talking = 1; F.score = 0;
    const at = () => ({ x: F.x, y: F.y - 58 });
    const pt = (n) => () => { F.score += n; };
    // the last answer decides it: two or more good answers and he comes with you
    const fin = (n) => () => { F.score += n; if (F.score >= 2) this.meetFriend(); else this.stanLeaves(); };
    const yes = "...Alright. I'm in. But if I die, I'm haunting you.", no = "You know what? I'd rather take my chances alone. Don't follow me.";
    const s6 = [
      { say: "You don't have to be brave. Just stay close to me.", reply: () => (F.score + 1 >= 2 ? yes : no), act: fin(1) },
      { say: 'Nobody is brave out there. We just keep moving.', reply: () => (F.score + 1 >= 2 ? yes : no), act: fin(1) },
      { say: 'Then hide down here forever. See if I care.', reply: () => (F.score - 2 >= 2 ? "...Fine. I'm coming. Mostly to prove you wrong." : 'Wow. Okay. Get out of my basement, Sarah.'), act: fin(-2) },
    ];
    const big = "Out there is drones and soldiers and the big guy in the coat. I'm not brave like you.";
    const s5 = [
      { say: 'Then we find the remote and drive out together.', act: pt(1), reply: big, next: s6 },
      { say: "I'll find it. You can stay here.", act: pt(0), reply: big, next: s6 },
      { say: "So you're useless, then.", act: pt(-2), reply: 'Useless? I kept myself alive down here. ' + big, next: s6 },
    ];
    const s4 = [
      { say: "We'll find you real food. Come with me.", act: pt(1), reply: "My van's in the garage, but the remote's gone. The Korp took the whole street.", next: s5 },
      { say: 'You ate a candle?', act: pt(0), reply: "It was vanilla. Anyway. My van's in the garage, but the remote's gone.", next: s5 },
      { say: 'Gross. Anyway, I need your van.', act: pt(-1), reply: "Nice to see you too. The van's in the garage, but the remote's gone.", next: s5 },
    ];
    const s3 = [
      { say: 'You still owe me five scrap from before all this.', act: pt(1), reply: "...Okay. Okay, it's really you. I've been down here four days. I ate a candle.", next: s4 },
      { say: 'Look at me. Do I look like Korp?', act: pt(0), reply: "Fine. You look too tired to be Korp. I've been down here four days. I ate a candle.", next: s4 },
      { say: 'Fine, stay down here and rot.', act: pt(-2), reply: "No, wait! Okay, it's you. Only you'd be that rude. I've been down here four days. I ate a candle.", next: s4 },
    ];
    const s2 = [
      { say: "Stan? It's me, Sarah. Put it down.", act: pt(1), reply: "Sarah? How do I know you're not one of them? They wear faces now, I swear.", next: s3 },
      { say: "Relax. I'm not Korp.", act: pt(0), reply: "That's exactly what the Korp would say. How do I know it's really you?", next: s3 },
      { say: 'Nice pipe. Is that a pool noodle?', act: pt(-1), reply: "It's a very hard pool noodle. Prove you're not one of them.", next: s3 },
    ];
    this.startConvo({ who: 'stan', name: 'Stan', at, line: "Don't come any closer! I've got a... a pipe. A big one.", opts: s2 });
    this.decisionsNotice('Stan');
    if (this.convo) this.convo.onEnd = () => { if (!F.found) { F.talking = 0; F.score = 0; } };
  }
  // v2.34: Chloe hides in Chapter 3 and hates being treated like a little kid. Treat her as your equal and she joins.
  // Talk down to her and she leaves for good (she remembers it, like Stan)
  talkChloe() {
    const R = this.R, F = R && R.friend; if (!F || F.found || F.talking || F.who !== 'chloe') return;
    F.talking = 1; F.score = 0;
    const at = () => ({ x: F.x, y: F.y - 58 });
    const pt = (n) => () => { F.score += n; };
    const fin = (n) => () => { F.score += n; if (F.score >= 2) this.meetFriend(); else this.chloeLeaves(); };
    const yes = "Deal. And I'm keeping score of who knocks out more soldiers.", no = "Then I'll find my own way out. Don't follow me, Sarah.";
    const s6 = [
      { say: 'Deal. Nobody gets left behind. Not you, not anyone.', reply: () => (F.score + 1 >= 2 ? yes : no), act: fin(1) },
      { say: 'Together. You watch my back, I watch yours.', reply: () => (F.score + 1 >= 2 ? yes : no), act: fin(1) },
      { say: "If it gets bad, you're on your own.", reply: () => (F.score - 2 >= 2 ? "...Fine. I'm coming anyway. Somebody has to save you." : "Wow. Okay. Then I'm on my own right now. Bye, Sarah."), act: fin(-2) },
    ];
    const deal = "If I come with you, we do it together. No leaving me behind when it gets scary. Deal?";
    const s5 = [
      { say: "Then you're on lookout. Nobody spots trouble faster than you.", act: pt(1), reply: 'Ha! Finally, somebody gets it. ' + deal, next: s6 },
      { say: "Fine. Just don't do anything silly.", act: pt(0), reply: "I never do anything silly. Mostly. " + deal, next: s6 },
      { say: "Stay behind me and don't touch anything.", act: pt(-2), reply: 'See? That. That right there. ' + deal, next: s6 },
    ];
    const small = "Everyone keeps telling me to stay back because I'm small. I'm not small. I'm fast.";
    const s4 = [
      { say: "Hiding kept you alive. That's smart, not scared.", act: pt(1), reply: '...Huh. Nobody ever says that. ' + small, next: s5 },
      { say: 'A bin lid? Nice.', act: pt(0), reply: 'It made a really good bonk. ' + small, next: s5 },
      { say: 'So you ran away.', act: pt(-2), reply: 'I did NOT run. I tactically left. ' + small, next: s5 },
    ];
    const stuck = "I knocked out a soldier with a bin lid. Then three more showed up, so I hid. I don't hide. I hate hiding.";
    const s3 = [
      { say: 'You still owe me a rematch at arm wrestling.', act: pt(1), reply: 'You cheated last time! ...Okay, it really is you. ' + stuck, next: s4 },
      { say: 'Look at me. Do I look like a soldier?', act: pt(0), reply: 'You look like you slept in a bin. Fine. ' + stuck, next: s4 },
      { say: "Whatever. I don't have time for this.", act: pt(-1), reply: 'Rude. Okay, that is definitely you. ' + stuck, next: s4 },
    ];
    const s2 = [
      { say: "Chloe, it's Sarah. I came looking for you.", act: pt(1), reply: 'Sarah? You came all this way for me? ...I mean, obviously. Prove it, though.', next: s3 },
      { say: "Easy. I'm not with the Korp.", act: pt(0), reply: 'That is exactly what a Korp spy would say. Say something only Sarah would know.', next: s3 },
      { say: 'Calm down, little girl.', act: pt(-2), reply: 'Little? Say that again. I dare you. ...Wait. Sarah? Prove it.', next: s3 },
    ];
    this.startConvo({ who: 'chloe', name: 'Chloe', at, line: "Who's there? I warn you, I hit hard. Really hard. Mostly.", opts: s2 });
    this.decisionsNotice('Chloe');
    if (this.convo) this.convo.onEnd = () => { if (!F.found) { F.talking = 0; F.score = 0; } };
  }
  chloeLeaves() {
    const R = this.R, F = R && R.friend, sv = this.sv; if (!F) return;
    F.found = true; F.left = 1; F.leaveT = 2.4; F.leaveDir = F.x > this.me.body.x ? 1 : -1; sv.chloeHate = true; save();
    this.grade('CHLOE LEFT FOR GOOD', 'She remembers what you said. Replaying will not bring her back', 'r', { big: 1, life: 4.2 });
  }
  stanLeaves() {
    const R = this.R, F = R && R.friend, sv = this.sv; if (!F) return;
    F.found = true; F.left = 1; F.leaveT = 2.4; F.leaveDir = F.x > this.me.body.x ? 1 : -1; sv.stanHate = true; save();
    this.grade('STAN LEFT FOR GOOD', 'He remembers what you said. Replaying will not bring him back. Watch your back in Free Roam', 'r', { big: 1, life: 4.2 });
  }
  // v2.34: shown once, as a talk starts and before the first answer: what you say here is final
  decisionsNotice(name) {
    this.grade(`${name.toUpperCase()} WILL REMEMBER THIS`, `${name} will remember the decisions you make. If ${name === 'Stan' ? 'he' : 'she'} walks off, it is for good`, 'y', { big: 1, life: 4.4 });
    if (this.convo) this.convo.notice = `${name} will remember the decisions you make.`;
  }

  meetFriend() {
    const R = this.R, F = R && R.friend, sv = this.sv;
    if (!F || F.found) return;
    // v2.24: finding them is not enough: they join your team only if you get out of this raid together
    F.found = true; R.joinPending = F.who;
    sfx('ability'); this.burst(F.x, F.y - 24, F.who === 'stan' ? '#9a6a3a' : '#9b3fb5', 16);
    if (F.again) {
      this.grade(F.who === 'stan' ? 'STAN FOUND' : 'CHLOE FOUND', `${F.who === 'stan' ? 'He' : 'She'} is with you again`, 'y', { big: 1, life: 2.6 });
      this.addTalk(F.who === 'stan' ? 'Oh thank goodness. I thought you forgot about me down here.' : 'Took you long enough. I was about to come find you.', F.x, F.y - 50, F.who, 3);
    } else if (F.who === 'stan') {
      this.grade('STAN FOUND', 'Get out of here with him and he joins your team', 'y', { big: 1, life: 3 });
      if (!F.talking) this.addTalk("Don't move! ...oh. You're not Korp. I'm coming with you.", F.x, F.y - 50, 'stan', 3.4);
    } else {
      this.grade('CHLOE FOUND', 'Get out of here with her and she joins your team', 'y', { big: 1, life: 3 });
      if (!F.talking) this.addTalk('About time! I was running out of things to hit. Lead the way out.', F.x, F.y - 50, 'chloe', 3.4);
    }
    if (this.isSoloRound()) this.spawnStan(F.x, F.y, F.who);
  }

  // v2.12: Stan, your helper. He follows you, knocks soldiers down, grabs scrap and points out things worth searching.
  // He cannot be hurt and never blocks you, and if he falls behind or gets stuck he catches up, so no chapter can stall on him.
  // v2.32: Stan and Chloe walk with the same route walker as freed people, on their own body
  friendP(S) {
    const b = S.body, P = S.wp || (S.wp = { wk: {} });
    P.x = b.x + b.w / 2; P.y = b.y + b.h; P.f = b.facing || 1; P.wk.body = b; P.walk = P.walk || 0;
    return P;
  }
  friendWalk(S, dt, sp, plan, key, gx, gy) {
    const P = this.friendP(S), b = S.body, W = P.wk;
    // v2.32: keep a good way to you instead of swapping between two every second (that had them pacing to and fro)
    if (key !== 'follow' && W.key === key && W.route && gx != null) { const L = W.route[W.route.length - 1]; if (!L || Math.abs(L.x - gx) > 1.5 * TILE || Math.abs(L.y - gy) > 1.5 * TILE) W.key = null; }
    if (key === 'follow' && W.key === key && W.route && W.route.length && gx != null) { const L = W.route[W.route.length - 1]; if (Math.abs(L.x - gx) < 3 * TILE && Math.abs(L.y - gy) < 2 * TILE && !(W.stuck > 1)) W.age = 0; }
    const done = this.walkRoute(P, dt, sp, plan, key);
    b.facing = P.f || b.facing;
    return done;
  }
  // v2.32: the Enforcer caught Stan or Chloe: thrown, then cuffed until you get the cuffs off (hold E)
  catchFriend(who, f) {
    const S = this.R && this.R[who]; if (!S || S.gone || S.cuffed || S.thrown) return;
    const b = S.body; S.hide = null; S.task = null; b.vx = f * 420; b.vy = -360; b.onGround = false; S.thrown = 1; S.thrownT = 0;
    S.say = who === 'chloe' ? 'Let go of me!' : 'Hey! Put me down!'; S.sayT = 1.6; S.imp = 1; sfx('caught', this.hearing(b.x, b.y));
    this.toast(`The Enforcer caught ${charDef(who).name}! Get the cuffs off (hold E) before you extract, or they stay behind.`);
  }
  freeFriend(who) {
    const S = this.R && this.R[who]; if (!S || !S.cuffed) return;
    S.cuffed = null; S.stuck = 0; S.say = who === 'chloe' ? 'Thanks! I owe you one.' : 'Phew. Thanks, I thought I was done for.'; S.sayT = 2.2; sfx('revive'); this.burst(S.body.x + S.body.w / 2, S.body.y + 20, '#a8ff8f', 10);
  }
  spawnStan(x, y, who = 'stan') {
    const R = this.R; if (!R) return;
    const b = makeBody(x - PLAYER_W / 2, y - PLAYER_H - 1, PLAYER_W, PLAYER_H);
    R[who] = { who, body: b, swingCd: 0, swingT: 0, stuck: 0, lastX: x, say: null, sayT: 0, spotT: who === 'chloe' ? 4 : 6, pointed: new Set(), anim: 'idle', warnT: 0, lureT: 8, pingT: 1, saved: 0, rescue: null };
  }
  // v2.15: the main characters talk as the raid goes on (local only: it is about you and your helpers)
  chat(key) {
    const R = this.R, m = this.me; if (!R || !m || m.isDiboy || m.escaped || m.out || m.downed) return;
    const C = R.chat = R.chat || { used: {}, q: [], quietT: 0, last: -99 };
    if ((C.used[key] | 0) >= (CHAT_MAX[key] || 1) || this.convo) return;
    if (key !== 'start' && this.time - C.last < 7) return;
    let pool = CHAT[key]; if (!pool) return;
    if (key === 'start') pool = pool[R.ch.free ? 'free' : R.ch.n] || pool[1];
    const here = (who) => {
      if (who === 'me') return true;
      const S = R[who]; return !!(S && !S.gone && !S.hide && (m.look || {}).char !== who);
    };
    let ok = pool.filter((ex) => here(ex[0][0]));
    // v2.25: with a friend along, the opening exchange always gets them talking too
    if (key === 'start') { const two = ok.filter((ex) => ex.some(([w2]) => w2 !== 'me' && here(w2))); if (two.length) ok = two; }
    if (!ok.length) return;
    // v2.25: exchanges are dealt from a shuffled pile, so every one plays before any comes round again
    const pk = 'chat.' + key + (key === 'start' ? '.' + (R.ch.free ? 'free' : R.ch.n) : '');
    let ex = null; for (let k = 0; k < pool.length && !ex; k++) { const c = line(pk, pool); if (ok.includes(c)) ex = c; }
    ex = ex || ok[0];
    C.used[key] = (C.used[key] | 0) + 1; C.last = this.time; C.quietT = 0;
    let at = 0;
    for (const [who, text] of ex) {
      if (!here(who)) continue;
      C.q.push({ at: this.time + at, who, text });
      at += 1.4 + text.length * 0.035;
    }
  }
  updateChat(dt) {
    const R = this.R, m = this.me, C = R.chat = R.chat || { used: {}, q: [], quietT: 0, last: -99 };
    if (!C.started && (R.t || 0) > 0.8) { C.started = 1; C.startAt = this.time + 0.9; }
    if (C.startAt && this.time >= C.startAt) { C.startAt = 0; this.chat('start'); }
    for (const e of C.q.slice()) {
      if (this.time < e.at) continue;
      C.q.splice(C.q.indexOf(e), 1);
      if (this.convo || m.downed || m.escaped || m.out) continue;
      if (e.who === 'me') { if (m.hidden === null || m.hidden === undefined) { const b = m.body; this.addTalk(e.text, b.x + b.w / 2, b.y - 14, 'me', 2.4); } else this.caption(e.text, 'me'); }   // v2.45.1: hiding sends it to the bottom caption, not nowhere
      else { const S = R[e.who]; if (S && !S.gone && !S.hide) { S.say = e.text; S.sayT = talkLife(e.text); } }
    }
    // a line now and then when nothing much is happening
    const busy = this.convo || m.hidden !== null && m.hidden !== undefined || (this.enemies && this.enemies.grunts.some((g) => g.hunt > 0 || g.aim > 0));
    C.quietT = busy ? Math.min(C.quietT, 30) : C.quietT + dt;
    if (C.quietT > 42) { C.quietT = 0; this.chat('quiet'); }
  }
  updateRival(dt) {
    const R = this.R, S = R.rival, m = this.me, w = this.world; if (!S || S.gone) return;
    const b = S.body, me = m.body;
    S.sayT = Math.max(0, S.sayT - dt); S.swingT = Math.max(0, S.swingT - dt); S.hitCd = Math.max(0, S.hitCd - dt); S.stunT = Math.max(0, S.stunT - dt);
    const mx = me.x + me.w / 2, my = me.y + me.h, sx = b.x + b.w / 2, sy = b.y + b.h;
    const shout = (t, d = 2.2) => { S.say = t; S.sayT = d; };
    const inp = { left: false, right: false, jumpPressed: false, jump: false };
    if (S.flee) {
      // beaten: he runs off and is gone for this raid
      S.flee -= dt; inp[S.fleeDir > 0 ? 'right' : 'left'] = true;
      if (S.flee <= 0) S.gone = true;
    } else if (S.stunT > 0) {
      // knocked back a step
    } else {
      const free = m.hidden === null || m.hidden === undefined;
      const sees = free && !m.downed && !m.escaped && !m.out && Math.abs(mx - sx) < 9 * TILE && Math.abs(my - sy) < 3 * TILE && w.los(sx, sy - 24, mx, my - 24);
      if (sees && !S.awake) { S.awake = 1; shout(['Well, well. Sarah.', 'You! Remember my basement?', 'Thought I would not find you?'][Math.floor(this.time) % 3]); }
      if (S.awake && free && !m.downed) {
        if (Math.abs(mx - sx) > 18 * TILE || Math.abs(my - sy) > 8 * TILE) { S.awake = 0; shout('Ugh. Lost her.'); }
        const dx = mx - sx; inp.left = dx < -20; inp.right = dx > 20;
        const ahead = Math.floor((sx + Math.sign(dx) * 16) / TILE), feetRow = Math.floor((sy - 4) / TILE);
        if (b.onGround && (inp.left || inp.right) && w.solidAt(ahead, feetRow)) { inp.jumpPressed = true; inp.jump = inp.jumpHeld = true; }
        if (b.onGround && my < sy - 1.5 * TILE && Math.abs(dx) < 3 * TILE) { inp.jumpPressed = true; inp.jump = inp.jumpHeld = true; }
        b.facing = Math.sign(dx) || b.facing;
        if (Math.abs(dx) < 40 && Math.abs(my - sy) < 30 && S.hitCd <= 0) {
          S.hitCd = 1.4; S.swingT = 0.22; sfx('swing', 0.6);
          if (m.invuln <= 0) { this.hurtMe(1, 'stan'); shout(['That is for leaving me down there!', 'Pool noodle, huh?', 'Still think I am useless?'][Math.floor(this.time * 3) % 3], 1.8); }
        }
      } else if (S.awake && !free) { S.awake = 0; shout('Hiding? Typical.'); }
    }
    stepBody(b, inp, w, dt, { dash: false, walljump: true, grapple: false, double: true }, [], S.flee ? 1.2 : 0.9);
    if (b.y > w.H * TILE) S.gone = true;
    S.anim = !b.onGround ? (b.vy < 0 ? 'jump' : 'fall') : Math.abs(b.vx) > 30 ? 'run' : S.stunT > 0 ? 'stun' : 'idle';
  }
  // your swing landed on him
  hitRival() {
    const S = this.R && this.R.rival; if (!S || S.gone || S.flee) return;
    S.hp -= 1; S.stunT = 0.5; S.awake = 1; S.body.vx = Math.sign(S.body.x - this.me.body.x) * 160; sfx('hit');
    if (S.hp <= 0) { S.flee = 3.5; S.fleeDir = Math.sign(S.body.x - this.me.body.x) || 1; S.say = 'Okay, okay! I am going!'; S.sayT = 2; this.grade('STAN RAN OFF', 'He will not bother you again this raid', 'g'); }
    else { S.say = ['Ow! Hey!', 'Not the face!'][S.hp % 2]; S.sayT = 1.4; }
  }
  updateStan(dt, S = this.R && this.R.stan) {
    const R = this.R, m = this.me; if (!S) return;
    const isChloe = S.who === 'chloe';
    S.warnT = Math.max(0, (S.warnT || 0) - dt); S.lureT = Math.max(0, (S.lureT || 0) - dt);
    const b = S.body, me = m.body, w = this.world;
    S.sayT = Math.max(0, S.sayT - dt); S.swingCd = Math.max(0, S.swingCd - dt); S.swingT = Math.max(0, S.swingT - dt);
    if (m.escaped || m.out) { if (!S.gone && m.escaped && S.body && !S.cuffed && !S.thrown && Math.abs(S.body.x - m.body.x) < 20 * TILE && Math.abs(S.body.y - m.body.y) < 8 * TILE && !S.flee && !S.rival) S.outWith = 1; S.gone = true; return; }
    const mx = me.x + me.w / 2, my = me.y + me.h, sx = b.x + b.w / 2, sy = b.y + b.h;
    // v2.32: the Enforcer got them: thrown (limp, like you), then cuffed where they land until you get the cuffs off
    if (S.thrown) {
      stepBody(b, {}, w, dt, {}, []); S.anim = 'thrown'; S.task = null; S.hide = null;
      if (b.onGround && (S.thrownT = (S.thrownT || 0) + dt) > 0.15) { S.thrown = 0; S.thrownT = 0; S.cuffed = { t: 0 }; this.dust(sx, sy, 8); sfx('land', this.hearing(sx, sy)); S.say = isChloe ? 'He cuffed me! Get these off!' : 'Ugh, cuffs! Get me out of these!'; S.sayT = 2.4; S.imp = 1; }
      return;
    }
    if (S.cuffed) {
      S.cuffed.t += dt; b.vx = 0; stepBody(b, {}, w, dt, {}, []); S.anim = 'idle'; S.crouch = 0; S.task = null; S.hide = null;
      if (!(S.sayT > 0) && S.cuffed.t > 7 && Math.abs(mx - sx) < 16 * TILE) { S.cuffed.t = 0; S.say = isChloe ? 'Over here! I am still cuffed!' : 'Hey! Still stuck in these cuffs!'; S.sayT = 2; }
      return;
    }
    // v2.12: when you hide, he hides too. A big spot (a dumpster or a shed) fits you both;
    // anywhere smaller he runs off to find cover of his own, and you have to go and find him again.
    if (m.hidden !== null && m.hidden !== undefined && !S.hide) {
      const mine = R.closets[m.hidden];
      // v2.14: a dumpster fits three (you and two friends), a shed fits two
      const inThere = [R.stan, R.chloe].filter((o) => o && o !== S && o.hide && o.hide.with === m.hidden).length;
      if (mine && TWO_HIDE.has(mine.kind) && 1 + inThere < (HIDE_CAP[mine.kind] || 2)) { S.hide = { with: mine.id }; S.say = null; S.sayT = 0; }
      else {
        // v2.32: a spot nobody else is in (you, the other friend, a player), that they can really walk to
        const taken = new Set([m.hidden]);
        for (const o of [R.stan, R.chloe]) if (o && o !== S && o.hide && (o.hide.cl != null || o.hide.with != null)) taken.add(o.hide.cl ?? o.hide.with);
        for (const v of this.allPlayerViews()) if (v.hd !== null && v.hd !== undefined) taken.add(v.hd);
        const cands = R.closets.filter((c) => !taken.has(c.id) && Math.abs(c.x - sx) < 32 * TILE && Math.abs(c.y - sy) < 12 * TILE)
          .sort((a, c) => (Math.abs(a.x - sx) + Math.abs(a.y - sy) * 2) - (Math.abs(c.x - sx) + Math.abs(c.y - sy) * 2));
        let spot = null, route = null;
        for (const c of cands.slice(0, 5)) { const gy = w.groundBelow(c.x, c.y - 6) ?? c.y; const rt = Math.abs(gy - sy) < 8 && Math.abs(c.x - sx) < 6 * TILE ? [{ x: c.x, y: gy }] : this.navPoints(sx, sy, c.x, gy); if (rt && rt.length) { spot = c; route = rt; spot.gy = gy; break; } }
        const away = sx + (sx >= mx ? 1 : -1) * 7 * TILE;
        S.hide = { run: true, tx: spot ? spot.x : away, ty: spot ? spot.gy : sy, route, cl: spot ? spot.id : null, t: 0 };
        S.say = spot ? 'No room for me in there! I\'ll find my own spot!' : 'I\'ll hide over there!'; S.sayT = 1.8;
      }
    }
    if (S.hide) {
      const H = S.hide;
      if (H.with != null) {
        // tucked in with you: out again the moment you are
        b.x = R.closets[H.with].x - b.w / 2; b.vx = b.vy = 0; S.anim = 'idle';
        if (m.hidden === null || m.hidden === undefined) { S.hide = null; b.x += (me.facing || 1) * -24; }
        return;
      }
      if (H.run) {
        // run for cover; give up on reaching it after a few seconds and duck down where he is
        H.t += dt;
        const d = H.tx - sx;
        const at = this.friendWalk(S, dt, 1.15, () => H.route || [{ x: H.tx, y: H.ty ?? sy }], 'hide' + (H.cl ?? 'x'));
        if (at && H.cl != null && Math.abs(d) <= 16) H.tx = sx + Math.sign(d);
        S.anim = !b.onGround ? (b.vy < 0 ? 'jump' : 'fall') : Math.abs(b.vx) > 30 ? 'run' : 'idle';
        const ex = H.tx - (b.x + b.w / 2), ey = (H.ty ?? sy) - (b.y + b.h), there = Math.abs(ex) <= 12 && Math.abs(ey) < 24 && b.onGround;
        if (there || (at && Math.abs(ey) < 24) || H.t > 14) { H.run = false; H.hid = true; b.vx = 0; if (H.cl != null && Math.abs(ex) <= 16 && Math.abs(ey) < 24) b.x = R.closets[H.cl].x - b.w / 2; else H.cl = null; }
        return;
      }
      // hidden on his own: he waits until you come and find him (and you are out in the open)
      b.vx = 0; S.anim = 'idle';
      const free = m.hidden === null || m.hidden === undefined;
      if (free && Math.abs(mx - sx) < 1.6 * TILE && Math.abs(my - sy) < 2 * TILE) {
        S.hide = null; S.say = 'There you are! That was close.'; S.sayT = 2.2; S.stuck = 0; sfx('pickup', 0.5);
      }
      return;
    }
    // v2.32: they walk the whole way now. Only when they have been left far behind for a good while (another area,
    // or a long way off) do they catch up, and only out of sight, onto your own path behind you
    const far0 = Math.abs(mx - sx) > 14 * TILE || Math.abs(my - sy) > 8 * TILE || (w.roomAt && w.roomAt(sx, sy - 10) !== w.roomAt(mx, my - 10));
    S.farT = far0 ? (S.farT || 0) + dt : 0;
    const far = S.farT > 12 || S.stuck > 8 || b.y > w.H * TILE;
    if (far && this.unseenBy(sx, sy)) { S.farT = 0; S.stuck = 0; S.catchups = (S.catchups | 0) + 1;
      // v2.23: catch up without popping in beside you: while nobody can see them, they step onto your own path,
      // just out of view behind you, and walk in from there
      const T = (R.trail && R.trail[m.pid]) || [];
      let spot = null;
      for (let i = T.length - 1; i >= 0 && i > T.length - 400; i--) { const q = T[i]; if (this.unseenBy(q.x, q.y)) { spot = q; break; } }
      if (spot && Math.hypot(spot.x - mx, spot.y - my) < Math.hypot(sx - mx, sy - my) - 2 * TILE) { b.x = spot.x - b.w / 2; b.y = spot.y - b.h - 1; b.vx = b.vy = 0; if (S.wp && S.wp.wk) S.wp.wk.key = null; } else S.catchups--;
      S.stuck = 0;
    } // in plain sight they keep trying, jumping and climbing
    // something to hit nearby?
    const E = this.enemies;
    let foe = null;
    // v2.24: both of them fight now, but never start one while you are hiding or sneaking
    const sneaky = (m.hidden !== null && m.hidden !== undefined) || m.crouch;
    if (E) for (const gr of E.grunts) { if (gr.ko > 0 || gr.dead) continue; if (sneaky && !(gr.hunt > 0) && !(gr.aim > 0)) continue; if (isChloe && !(gr.hunt > 0) && !(gr.aim > 0)) continue; const gx = gr.x + 11, onto = (gr.hunt > 0 || gr.aim > 0) && Math.abs(gx - mx) < 5 * TILE && Math.abs(gr.y + gr.h - my) < 2 * TILE; if ((onto || Math.abs(gx - sx) < 4 * TILE) && Math.abs(gr.y + 22 - (sy - 22)) < 2 * TILE && w.los(sx, sy - 24, gx, gr.y + 20)) { if (!foe || Math.abs(gx - sx) < Math.abs(foe.x + 11 - sx)) foe = gr; } }
    let goal = mx - (me.facing || 1) * (isChloe ? 66 : 40);
    if (foe) goal = foe.x + 11 - Math.sign(foe.x + 11 - sx) * 22;
    // v2.24: now and then they search a container or a knocked-out soldier for you, or hide a knocked-out soldier's radio
    S.lootT = (S.lootT ?? (isChloe ? 30 : 22)) - dt;
    if (S.task && (foe || m.downed || this.fightT > 0)) S.task = null;
    if (!S.task && !foe && !m.downed && !sneaky && this.fightT <= 0 && E) {
      const near = (x, y) => Math.abs(x - sx) < 7 * TILE && Math.abs(y - sy) < 1.5 * TILE && Math.abs(x - mx) < 10 * TILE;
      const radioG = E.grunts.find((gr) => gr.ko > 4 && gr.radioAt && !gr.radioGone && !gr.radioTry && near(gr.radioAt.x, gr.radioAt.y));
      if (radioG) { radioG.radioTry = 1; if (Math.random() < 0.6) S.task = { kind: 'radio', g: radioG, x: radioG.radioAt.x, t: 0 }; }
      else if (S.lootT <= 0 && !this.lootBlock()) { // v2.32: not while your bag or your stash at camp is full
        S.lootT = (isChloe ? 40 : 32) + Math.random() * 20;
        const c = (R.caches || []).filter((q) => !q.open && q.kind === 'chest' && !q.rare && near(q.x, q.y) && (!q.body || (q.body === 'soldier' && E.grunts[q.gid] && E.grunts[q.gid].ko > 0.5) || (q.body === 'drone' && E.drones[q.did] && E.drones[q.did].dead > 0)))
          .sort((a, b2) => Math.abs(a.x - sx) - Math.abs(b2.x - sx))[0];
        if (c) S.task = { kind: 'loot', c, x: c.x, t: 0 }; else S.lootT = 3; // nothing close yet: look again soon
      }
    }
    if (S.task && !foe) goal = S.task.x;
    // v2.24: you are down and they are close: they run over and help you up (once each per raid)
    if (m.downed && !m.caughtDown && !S.revived && Math.abs(mx - sx) < 7 * TILE && Math.abs(my - sy) < 3 * TILE) {
      goal = mx; m.downT = Math.max(m.downT, 1.5);
      if (Math.abs(mx - sx) < 30 && b.onGround) {
        S.reviveT = (S.reviveT || 0) + dt; S.anim = 'revive';
        const en0 = E && E.enf; if (en0 && R.released && Math.abs(en0.x + en0.w / 2 - sx) < 3 * TILE) S.reviveT = 0; // the Enforcer is right there: no time
        if (S.reviveT >= 1.6) { S.revived = 1; S.reviveT = 0; m.downed = false; m.hp = Math.min(m.maxHp, 2); m.invuln = 2; sfx('revive'); this.burst(mx, my - 20, '#a8ff8f', 10); if (this.fightT > 0) this.caption(isChloe ? 'Up you get. Move!' : 'Gotcha. On your feet!', S.who); else { S.say = isChloe ? 'Up you get. Move!' : 'Gotcha. On your feet!'; S.sayT = 2; } }
      }
    } else S.reviveT = 0;
    // v2.13: the Enforcer has you: Stan runs in and clobbers him, Chloe throws something at his head (once each per raid)
    const en = E && E.enf;
    if (m.lifted && m.lifted.kind === 'caught' && en && !S.saved && m.lifted.t < 1.3) {
      const ex = en.x + en.w / 2, d = ex - sx;
      if (Math.abs(d) < 10 * TILE && Math.abs(en.y + en.h - sy) < 4 * TILE) {
        goal = ex - Math.sign(d) * (isChloe ? 4 * TILE : 20);
        if (!S.rescue) { S.rescue = 1; S.say = isChloe ? 'Hey! Drop them!' : 'Let go!'; S.sayT = 1.6; S.imp = 1; }
        if (Math.abs(d) < (isChloe ? 5 * TILE : 46)) {
          S.saved = 1; S.rescue = null; S.swingT = 0.22; b.facing = Math.sign(d) || 1;
          m.lifted.kind = 'grab'; m.lifted.t = m.lifted.dur; en.stun = Math.max(en.stun || 0, 2.4);
          this.addFx(isChloe ? 'BONK!' : 'WHAM!', ex, en.y - 10, '#ffd36b', 0.9); sfx('hit'); this.addShake(6, ex, en.y);
          S.say = isChloe ? 'Go, go, go!' : 'Run! I got him!'; S.sayT = 2; S.imp = 1;
        }
      }
    }
    const dx = goal - sx;
    // v2.24: when you crouch, they crouch too (and creep along slower)
    S.crouch = Math.max(0, Math.min(1, (S.crouch || 0) + (m.crouch && !foe && !S.task ? 1 : -1) * dt * 6));
    // v2.32: they move like you do: the same walking, jumping, double jump and dropping through thin floors that
    // freed people use, along the way you went (or worked out over the floors when your way needs gear they lack)
    const spd = S.crouch > 0.5 ? 0.55 : 0.95, gy = foe ? foe.y + foe.h : S.task ? (S.task.c ? S.task.c.y : S.task.y ?? my) : my;
    const gk = foe ? 'foe' : S.task ? 'task' : 'follow';
    let moving = false;
    if (Math.abs(dx) > 14 || Math.abs(gy - sy) > TILE) { moving = true; this.friendWalk(S, dt, spd, () => (gk === 'follow' ? this.followRoute(this.friendP(S), m.pid, goal, my) : this.navPoints(sx, sy, goal, gy) || [{ x: goal, y: gy }]), gk, goal, gy); }
    else { b.vx *= 0.6; stepBody(b, {}, w, dt, {}, []); if (S.wp && S.wp.wk) S.wp.wk.key = null; }
    S.stuck = moving && Math.abs(b.x - S.lastX) < 0.5 && Math.abs(b.y - (S.lastY ?? b.y)) < 0.5 ? S.stuck + dt : Math.max(0, S.stuck - dt * 2); S.lastY = b.y;
    S.lastX = b.x;
    S.anim = !b.onGround ? (b.vy < 0 ? 'jump' : 'fall') : Math.abs(b.vx) > 30 ? 'run' : 'idle';
    if ((S.reviveT > 0 || (S.task && S.task.t > 0)) && b.onGround) S.anim = 'search';
    if (S.task && !foe && Math.abs(S.task.x - (b.x + b.w / 2)) < 22 && b.onGround) {
      const T = S.task; T.t += dt; S.anim = 'search';
      if (T.kind === 'radio' && T.t > 0.6) { const gr = T.g; if (gr.radioAt) { gr.radioAt = null; gr.radioGone = 1; S.say = isChloe ? 'Took his radio. He is not calling anyone.' : 'Pocketed his radio. Nobody is calling for help.'; S.sayT = 2.4; sfx('pickup', 0.5); } S.task = null; }
      else if (T.kind === 'loot' && T.t > 1.4) { const c = T.c; if (!c.open && !this.lootBlock()) { c.open = true; this.lootCache(c); S.say = isChloe ? 'Found you something!' : 'Here, this was in there for you.'; S.sayT = 2.2; } S.task = null; }
    }
    if (foe) { b.facing = Math.sign(foe.x + 11 - sx) || 1; if (Math.abs(foe.x + 11 - sx) < 46 && S.swingCd <= 0) { S.swingCd = (isChloe ? 1.7 : 1.5) * COOL; /* v2.39: longer melee waits (were 1.2 and 0.9) */ S.swingT = 0.22; sfx('swing', 0.6); this.hostMelee(m.pid, { x: b.x, y: b.y, w: b.w, h: b.h }, { f: b.facing, dir: 'side', noEnf: 1 }); } }
    // v2.34: a sidearm for drones they can't reach. Only once a drone has spotted you or is attacking, never while you hide or
    // crouch (so they never give you away), only with a clear line, and their shots only ever hit drones
    S.gunCd = Math.max(0, (S.gunCd || 0) - dt); S.aimT = Math.max(0, (S.aimT || 0) - dt); S.shootT = Math.max(0, (S.shootT || 0) - dt);
    if (E && !sneaky && !m.downed && !S.task && !(S.reviveT > 0)) {
      const hx = sx, hy = sy - 30; let tgt = null, bd = 1e9;
      for (const d of E.drones) {
        if (d.dead > 0 || !(d.alert > 0)) continue;
        const dx = d.x - hx, dy = d.y - hy, dd = Math.hypot(dx, dy);
        if (Math.abs(dx) < 70 && Math.abs(dy) < 1.4 * TILE) continue; // close enough to hit with their own weapon
        if (dd > FRIEND_GUN.range || !shotClear(w, hx, hy, d.x, d.y)) continue;
        if (dd < bd) { bd = dd; tgt = d; }
      }
      if (tgt && !foe) {
        S.aimT = 0.6; S.aimUp = tgt.y < hy - 2 * TILE; b.facing = Math.sign(tgt.x - hx) || b.facing;
        if (S.gunCd <= 0 && b.onGround) {
          const G = FRIEND_GUN[isChloe ? 'chloe' : 'stan'], lead = bd / G.spd, ax = tgt.x + (tgt.vx || 0) * lead * 0.5, ay = tgt.y - 4;
          const a = Math.atan2(ay - hy, ax - hx) + (Math.random() - 0.5) * G.spread;
          S.gunCd = G.cd * COOL; S.shootT = 0.24;
          this.enemies.proj.push({ id: projId++, k: 'cork', fr: 1, x: hx + Math.cos(a) * 14, y: hy + Math.sin(a) * 14, vx: Math.cos(a) * G.spd, vy: Math.sin(a) * G.spd, o: m.pid, t: 0, pierce: 0, stun: 0, dmg: FRIEND_GUN.dmg || 1 });
          sfx('pop', 0.5); this.addFx('POP!', hx + b.facing * 20, hy - 8, isChloe ? '#c79bff' : '#ee8a2c');
          if (!(S.sayT > 0) && Math.random() < 0.3) { S.say = isChloe ? 'Out of the sky, you!' : 'Taking the shot!'; S.sayT = 1.4; }
        }
      }
    }
    // scrap he walks over goes in your pocket
    for (const sc of R.scraps) if (!sc.got && Math.abs(sc.x - (b.x + b.w / 2)) < 22 && Math.abs(sc.y - (b.y + b.h / 2)) < 32) { sc.got = true; m.scrapsRound += 1; this.sv.scraps += 1; m.bits = Math.min(5, (m.bits || 0) + 1); sfx('scrap', 0.6); this.burst(sc.x, sc.y, '#e8c227', 3); this.pickFx(sc.x, sc.y, '#ffe066'); }
    // now and then he points out a container you have not searched
    S.spotT -= dt;
    if (S.spotT <= 0) {
      S.spotT = 9;
      const c = (R.caches || []).find((q) => !q.open && !S.pointed.has(q.id) && Math.abs(q.x - sx) < 9 * TILE && Math.abs(q.y - sy) < 4 * TILE);
      if (c) { S.pointed.add(c.id); S.say = c.x < sx ? 'Over there, something to search!' : 'Look, over there!'; S.sayT = 2.6; S.point = { x: c.x, y: c.y - 20, t: 2.6 }; }
      else if (foe) { S.say = 'I got this one!'; S.sayT = 1.6; }
    }
    if (S.point) { S.point.t -= dt; if (S.point.t <= 0) S.point = null; }
    if (!E) return;
    // v2.13: they warn you when the Enforcer is coming for you
    if (en && R.released && en.st === 'chase' && S.warnT <= 0 && Math.abs(en.x + en.w / 2 - mx) < 14 * TILE) { S.warnT = 18; S.say = isChloe ? 'The Enforcer! Hide, now!' : 'Big guy incoming! Run!'; S.sayT = 2; S.imp = 1; }
    if (isChloe) {
      for (const gr of E.grunts) if (gr.ping > 0) gr.ping -= dt;
      for (const d of E.drones) if (d.ping > 0) d.ping -= dt;
      // Chloe keeps an eye out: soldiers and drones near you get marked for a few seconds
      S.pingT -= dt;
      if (S.pingT <= 0) {
        S.pingT = 1;
        let fresh = null;
        for (const gr of E.grunts) if (!(gr.ko > 0) && Math.abs(gr.x + 11 - mx) < 12 * TILE && Math.abs(gr.y + gr.h - my) < 5 * TILE) { if (!(gr.ping > 0)) fresh = fresh || { k: 'soldier', x: gr.x + 11 }; gr.ping = 4; }
        for (const d of E.drones) if (!(d.dead > 0) && Math.abs(d.x - mx) < 12 * TILE && Math.abs(d.y - my) < 6 * TILE) { if (!(d.ping > 0)) fresh = fresh || { k: 'drone', x: d.x }; d.ping = 4; }
        if (fresh && S.warnT <= 6 && !(S.sayT > 0)) { S.warnT = Math.max(S.warnT, 8); S.say = (fresh.k === 'drone' ? 'Drone ' : 'Soldier ') + (fresh.x < mx ? 'on the left!' : 'on the right!'); S.sayT = 1.8; S.imp = 1; }
      }
    } else if (!foe && S.lureT <= 0) {
      // Stan pulls a soldier who is onto you away with a loud whistle from where he stands
      const hunter = E.grunts.find((gr) => !(gr.ko > 0) && (gr.hunt > 0 || gr.aim > 0) && Math.abs(gr.x + 11 - mx) < 9 * TILE && Math.abs(gr.y + gr.h - my) < 3 * TILE);
      if (hunter && Math.abs(sx - mx) > 2 * TILE) { S.lureT = 14; this.noiseAt('clatter', sx, sy - 4, 1.2); S.say = 'Hey, tin can! Over here!'; S.sayT = 1.8; }
    }
  }

  // v2.33: the camp's jobs after a raid. What they bring back waits on the camp board until you collect it.
  campJobs(extracted) {
    const sv = this.sv, L = campLevel(sv), H = sv.campHaul = sv.campHaul || { sc: 0, items: [] };
    let sc = 0, got = 0;
    if (L >= 2) sc = Math.min(72, 6 * campCount(sv, 'scavenger'));
    if (L >= 3) for (let i = 0; i < Math.min(3, campCount(sv, 'scout')); i++) if (Math.random() < 0.3) { const roll = rollLoot(Math.random, 0); if (roll) { H.items.push(roll.slot + ':' + roll.it.id); got++; } }
    H.items = H.items.slice(-12); H.sc = Math.min(500, (H.sc | 0) + sc); save();
    return sc || got ? { sc, got } : null;
  }
  // collect it at the board: scrap goes in your pocket, gear goes in your stash if there is room (the rest waits)
  collectCamp() {
    const sv = this.sv, H = sv.campHaul || { sc: 0, items: [] }, L = campLevel(sv);
    const lines = [];
    if (H.sc) { sv.scraps = (sv.scraps | 0) + H.sc; lines.push(`+${H.sc} scrap from the scavengers`); H.sc = 0; }
    const keep = [];
    for (const key of H.items || []) {
      const [sl, id] = key.split(':'), it = kitItem(sl, id);
      if (!it || it.id !== id) continue;
      if (sv.found.includes(key) || (sv.owned || []).includes(key)) { const back = SALVAGE[it.r | 0] || 8; sv.scraps += back; lines.push(`${it.name}: you have one, so +${back} scrap`); continue; }
      if (stashFull(sv)) { keep.push(key); continue; }
      sv.found.push(key); (sv.unseen = sv.unseen || []).push(key); lines.push(`A scout found: ${it.name}`);
    }
    H.items = keep; sv.campHaul = H; save();
    if (keep.length) lines.push(`${keep.length} more waiting: your stash is full (make room in the inventory or at camp)`);
    sfx(lines.length ? 'pickup' : 'click');
    const next = CAMP_LEVELS[L];
    // v2.39: with nothing to collect, the board opens your camp rank road
    if (!lines.length && this.env.ui && this.env.ui.rankRoad) { this.env.ui.rankRoad(); return; }
    this.toast(lines.length ? lines.join(' · ') : `Camp level ${L} (value ${campValue(sv)}). ${next ? `Next level at value ${next.v}: ${next.text}.` : 'Your camp is as big as it gets.'}`);
  }
  // v2.13: drop something you found this raid, or a handful of scrap, on the ground
  dropItem(sl, id, give = false) {
    const R = this.R, sv = this.sv, m = this.me; if (!R || m.escaped || m.out) return false;
    const key = sl + ':' + id;
    if (!(R.newLoot || []).includes(key) || (sv.look || {})[sl] === id) return false;
    R.newLoot = R.newLoot.filter((k) => k !== key); sv.found = (sv.found || []).filter((k) => k !== key); sv.owned = (sv.owned || []).filter((k) => k !== key);
    if (give) { save(); sfx('pickup'); return true; }
    const b = m.body, gy = this.world.groundBelow(b.x + b.w / 2, b.y + 10) ?? b.y + b.h;
    (R.drops = R.drops || []).push({ key, sl, id, x: b.x + b.w / 2 + (b.facing || 1) * 22, y: gy, t: 0 });
    save(); sfx('toss'); return true;
  }
  dropScrap(n) {
    const sv = this.sv, m = this.me; if (!this.R || m.escaped || m.out || (sv.scraps | 0) < n) return false;
    sv.scraps -= n; m.scrapsRound = Math.max(0, (m.scrapsRound | 0) - n); save(); sfx('toss');
    this.req({ k: 'dropscrap', n }); return true;
  }

  meetPacker() {
    const R = this.R, P = R && R.packer, sv = this.sv;
    if (!P || P.met) return;
    // v2.13: his work is not cheap, and the price climbs each time
    const cost = packCost(sv);
    if ((sv.scraps | 0) < cost) { sfx('deny'); this.addTalk(`Six more slots costs ${cost} scrap. Come back when you have it.`, P.x, P.y - 50, 'trader', 3.2, '#c99a5b'); return; }
    sv.scraps -= cost; this.me.scrapSpent = (this.me.scrapSpent || 0) + cost;
    P.met = true; P.leave = { t: 0, f: P.x > this.me.body.x ? 1 : -1 }; sv.packs = Math.min(STASH_PACKS_MAX, (sv.packs | 0) + 1); save();
    sfx('ability'); this.burst(P.x, P.y - 24, '#c99a5b', 14);
    const last = sv.packs >= STASH_PACKS_MAX;
    this.grade(`STASH +${STASH_PACK}`, `Bram sewed in ${STASH_PACK} more slots. Stash: ${stashCap(sv)}` , 'y', { big: 1, life: 2.6 });
    this.addTalk(last ? 'That is every pocket I can fit. Look after it.' : 'I move around. Find me again if you want more.', P.x, P.y - 50, 'trader', 3.2, '#c99a5b');
  }

  // v2.32: 'bag' when your backpack is full, 'stash' when your stash at camp has no room for one more item (it counts what
  // is already in your backpack this raid), otherwise null
  lootBlock() {
    const R = this.R, sv = this.sv; if (!R || !this.me || this.me.isDiboy || this.scene !== 'round') return null;
    if ((R.newLoot || []).length >= bagSize(sv.look)) return 'bag';
    if (stashFull(sv)) return 'stash';
    return null;
  }
  lootCache(c) {
    const sv = this.sv; sv.found = sv.found || [];
    const R = this.R, corp = c.kind !== 'chest';
    // every chest gives some scrap; most also roll an item on the rarity scale (Korp caches roll better)
    const n = Math.round((corp ? 9 + Math.floor(Math.random() * 10) : c.body ? 1 + Math.floor(Math.random() * 4) : 3 + Math.floor(Math.random() * 6)) * diffOf(R.cfg).scrap); // v2.39: about a third less (was 12-25, 2-6, 4-12)
    this.me.scrapsRound += n; sv.scraps += n;
    let first = null;
    // the four Free Roam weapons still come first from Korp caches, so old saves keep their path
    const legacy = ['wrench', 'baton', 'golf', 'sledge'].filter((id) => !sv.found.includes(id) && !sv.found.includes('tool:' + id));
    let roll = null;
    if (corp && legacy.length && (Math.random() < 0.45 || !R.lootedWeapon)) { const it = kitItem('tool', legacy[0]); roll = { slot: 'tool', it, r: it.r }; }
    // v2.16: a little more gear in plain containers, and a weapon a bit more often than the rest
    // v2.19: rare crates always hold an item, rolled higher, and 4 times in 5 it is their own kind
    else if (c.body) { if (Math.random() < (c.body === 'drone' ? 0.1 : 0.14)) roll = rollLoot(Math.random, 0, c.body === 'drone' ? 'gadget' : (Math.random() < 0.5 ? 'gun' : null)); }
    else if (c.rare) roll = rollLoot(Math.random, 1, Math.random() < 0.8 ? c.rare : null) || rollLoot(Math.random, 1, c.rare);
    else if (Math.random() < (corp ? 0.5 : 0.27)) roll = rollLoot(Math.random, corp ? 0.6 : 0, Math.random() < 0.4 ? 'tool' : null);
    if (roll) {
      const key = roll.slot + ':' + roll.it.id, rar = rarityOf(roll.it);
      const have = sv.found.includes(key) || sv.found.includes(roll.it.id) || sv.owned.includes(key);
      const bagFull = !have && (R.newLoot || []).length >= bagSize(sv.look);
      if (have || stashFull(sv) || bagFull) {
        const back = SALVAGE[roll.r] || 8; this.me.scrapsRound += back; sv.scraps += back;
        roll.full = !have && !bagFull; roll.bag = bagFull;
        if (bagFull && !this._bagTold) { this._bagTold = 1; this.toast(`Your backpack is full (${bagSize(sv.look)} slots this raid). Roomier gear carries more.`); }
        first = [`${rar.name} · ${roll.it.name}`, `${have ? 'Already yours' : 'Stash full: your stash is full (make room in the inventory)'}, salvaged for +${back + n} scrap`, rar.col];
        if (roll.full && !this._fullTold) { this._fullTold = 1; this.toast(`Your stash is full (${stashCap(sv)} slots). Drop or sell something in the inventory to make room, or find Bram the Packer in a raid for more room.`); }
      } else {
        sv.found.push(key); R.lootedWeapon = true; (R.newLoot = R.newLoot || []).push(key); (sv.unseen = sv.unseen || []).push(key);
        first = [`${rar.name} · ${roll.it.name}`, `New ${({ tool: 'weapon', gun: 'sidearm', gadget: 'gadget', armor: 'armour' })[roll.slot]} · +${n} scrap · equip it in the inventory (M)`, rar.col];
        if (roll.r >= 3) { setTimeout(() => this.chat('loot'), 1200); this.flashT = Math.max(this.flashT || 0, 0.18); this.addShake(3); setTimeout(() => sfx(roll.r >= 4 ? 'escape' : 'ability'), 120); }
      }
    }
    // v2.11: the search panel lists what was inside, one slot at a time, like a raider going through a crate
    const rows = [];
    if (roll) {
      const key = roll.slot + ':' + roll.it.id, isNew = R.newLoot && R.newLoot.includes(key) && first && first[1].startsWith('New');
      rows.push({ kind: 'kit', slot: roll.slot, id: roll.it.id, name: roll.it.name, r: roll.r, tag: isNew ? 'NEW' : (roll.bag ? 'BAG FULL +' : roll.full ? 'STASH FULL +' : 'SALVAGED +') + (SALVAGE[roll.r] || 8) });
    }
    // v2.16: containers also hold things you use straight away: ammo for your sidearm, a gadget refill, a juice box
    { const m = this.me, gn = kitOf(m.look).gun, gd = kitOf(m.look).gadget;
      if (gn.id !== 'none' && Math.random() < (corp ? 0.6 : 0.4)) { const k = Math.max(3, Math.round(gn.shots * 0.4)); m.corks += k; rows.push({ kind: 'pick', slot: 'gun', id: gn.id, name: gn.name + ' ammo', val: '+' + k, sub: 'AMMO' }); }
      if (Math.random() < (corp ? 0.45 : 0.28) && m.grenades < gd.max) { m.grenades += 1; rows.push({ kind: 'pick', slot: 'gadget', id: gd.id, name: gd.name, val: '+1', sub: 'GADGET' }); }
      if (c.rare === 'gadget' && m.grenades < gd.max) { const k = gd.max - m.grenades; m.grenades = gd.max; rows.push({ kind: 'pick', slot: 'gadget', id: gd.id, name: gd.name, val: '+' + k, sub: 'GADGETS FILLED' }); }
      if (c.rare === 'tool' && gn.id !== 'none') { const k = gn.shots; m.corks += k; rows.push({ kind: 'pick', slot: 'gun', id: gn.id, name: gn.name + ' ammo', val: '+' + k, sub: 'AMMO' }); }
      if (c.rare === 'armor' && m.hp < m.maxHp) { m.hp = Math.min(m.maxHp, m.hp + 2); rows.push({ kind: 'pick', name: 'Patch kit', val: '+2 hearts', sub: 'HEALTH' }); }
      if (m.hp < m.maxHp && Math.random() < 0.18) { m.hp += 1; rows.push({ kind: 'pick', name: 'Juice box', val: '+1 heart', sub: 'HEALTH' }); }
    }
    const mats = c.body === 'drone' ? ['Circuit board', 'Rotor blade', 'Battery cells', 'Copper wire'] : c.body ? ['Korp ration', 'Spare clip', 'Rifle sling', 'Korp badge'] : corp ? ['Korp alloy', 'Circuit board', 'Copper wire', 'Battery cells'] : ['Scrap plate', 'Copper wire', 'Fuses', 'Rubber hose', 'Metal springs', 'Duct tape'];
    const nm = n >= 8 ? 2 : 1, i0 = Math.floor(Math.random() * mats.length);
    let left = n;
    for (let i = 0; i < nm; i++) {
      const val = i === nm - 1 ? left : Math.max(2, Math.round(n * (0.4 + Math.random() * 0.2)));
      left -= val;
      rows.push({ kind: 'mat', name: mats[(i0 + i) % mats.length], qty: Math.max(1, Math.round(val / 2)), val });
    }
    if (c.rare) this.voice([`A ${BOX_NAMES[boxKind(c)]}! Lucky.`, `Oh, a ${BOX_NAMES[boxKind(c)]}. Nice.`]);
    // v2.33: the cage key and his pockets show together when both come from one search
    const kp = this.lootPanel && this.lootPanel.keyRow && this.lootPanel.t < 1.5 ? this.lootPanel.rows[0] : null; if (kp) rows.unshift(kp);
    this.lootPanel = { t: 0, title: kp && kp.key ? 'FOUND IT' : corp ? 'KORP CACHE' : BOX_NAMES[boxKind(c)], rows, x: c.x, y: c.y, bag: `BAG ${(R.newLoot || []).length}/${bagSize(sv.look)}` };
    if (Math.abs(this.me.body.x + this.me.body.w / 2 - c.x) < 90) { this.me.rummageT = 0.35 + rows.length * 0.5; this.me.body.facing = Math.sign(c.x - (this.me.body.x + this.me.body.w / 2)) || this.me.body.facing; }
    (this.lootFx = this.lootFx || []).push({ x: c.x, y: c.y - 20, t: 0, col: first ? first[2] : '#ffc83d', r: roll ? roll.r : 0 });
    this.addXP(corp ? 30 : 15); save();
    if (corp && R.caches.filter((q) => q.kind !== 'chest').every((q) => q.open)) this.toast('Every Korp cache in the city is open. Head for a metro cart!');
  }

  grade(title, sub = '', tone = 'n', o = {}) {
    const col = { g: '#5dff7a', y: '#ffc83d', r: '#ff6a5e', b: '#7fe3ff', o: '#ff9d3d', n: '#9aa0b8', p: '#c79bff' }[tone] || tone;
    this.pops = this.pops || [];
    if (this.pops.length >= 4) this.pops.shift();
    this.pops.push({ title, sub, col, t: 0, life: o.life || (o.big ? 1.9 : 1.45), bar: o.bar ?? null, win: o.win || 0.3, big: !!o.big });
    sfx(tone === 'g' ? 'gradeEx' : tone === 'r' ? 'gradeBad' : 'gradeOk');
  }
  gradeFromHost(e) {
    const m = this.me, tool = kitOf(m.look).tool;
    const tti = (e.tti ?? 0) / 1000, range = 0.34 * tool.parry, exW = 0.12 * tool.parry;
    // the bar runs from early (left) to late (right); the green window is the perfect parry
    const pos = 1 - Math.max(0, Math.min(1, (tti + 0.06) / (range + 0.06)));
    const win = exW / (range + 0.06);
    const bar = { pos, a: 1 - (exW + 0.025 + 0.06) / (range + 0.06), b: 1 - (-0.025 + 0.06) / (range + 0.06) };
    if (e.g === 'ex') {
      m.parryStreak = (m.parryStreak || 0) + 1; m.scrapsRound += 2;
      // v2.12: no timing cards for parries any more (fimi asked); the hit-stop, flash and scrap stay
      sfx('gradeEx');
      this.hitStop = Math.max(this.hitStop, 0.11); this.flashT = Math.max(this.flashT || 0, 0.16); this.addShake(4);
      if (this.isSoloRound() && !this.net.online) this.slowT = 0.45;
    } else if (e.g === 'early' || e.g === 'late') { m.parryStreak = 0; }
    else if (e.g === 'ko') this.addXP(20); // v2.16: no knockout pop-up
    else if (e.g === 'rico') this.addXP(25);
    else if (e.g === 'stun') this.voice(['He is dizzy. Run!', 'Got him! Go, go!', 'That will slow him down.']);
    else if (e.g === 'counter') this.voice(['Caught him mid-jump! He is out cold for a bit.', 'Ha! Right out of the air.']);
  }
  bumpEnemies(b, w) {
    const E = this.enemies, boxes = [];
    for (const g of E.grunts) if (!(g.ko > 0) && !g.dead) boxes.push({ x: (g.rx ?? g.x) + 3, y: g.ry ?? g.y, w: 16, h: g.h || 44 });
    const en = E.enf; if (en && this.R && this.R.released && !this.me.lifted && !(en.stun > 0)) boxes.push({ x: (en.rx ?? en.x) + 4, y: en.ry ?? en.y, w: en.w - 8, h: en.h });
    for (const q of boxes) {
      if (b.x + b.w <= q.x || b.x >= q.x + q.w || b.y + b.h <= q.y + 8 || b.y >= q.y + q.h - 4) continue;
      // standing on someone's head: let it be, you'll slide off
      if (b.y + b.h < q.y + 14 && b.vy >= 0) continue;
      const cx = b.x + b.w / 2, qc = q.x + q.w / 2, dir = cx < qc ? -1 : 1;
      const nx = dir < 0 ? q.x - b.w : q.x + q.w;
      const ox = b.x; b.x = nx;
      if (overlapsSolid(w, b)) { b.x = ox; continue; }
      if (Math.sign(b.vx) === -dir) b.vx = 0;
    }
  }
  // v2.16: soldiers get tougher chapter by chapter (3 hits early on with the racket, more later); shield troopers a bit more
  gruntHp(g) {
    const R = this.R, ch = R && R.ch; const tier = R && R.cfg && R.cfg.tier != null ? R.cfg.tier : 4; const base = !ch ? 3 : ch.free ? (tier >= 4 ? 6 : 2 + tier) : 2 + (ch.n || 1);
    // v2.32: health scales with the difficulty: Scout 0.6x, Raider 0.8x (Raider was too tough), Overrun 1.1x
    const D = diffOf(R ? R.cfg : null);
    const raw = base + (g && g.type === 'shield' ? 1 : 0) + (g && g.bounty ? 4 : 0);
    return Math.max(1, (D.hpMul ?? 1) >= 1 ? raw + D.hp : Math.round(raw * D.hpMul));
  }
  // v2.16: a story moment is said by a character instead of a pop-up: a friend with you says it, otherwise you do
  voice(lines, life) {
    const R = this.R, m = this.me; if (!m || m.isDiboy || m.escaped || m.out) return;
    const text = Array.isArray(lines) ? lines[Math.floor(this.time * 7) % lines.length] : lines;
    const friends = R ? [R.stan, R.chloe].filter((S) => S && !S.gone && !S.hide && !S.rival) : [];
    const S = friends.length && Math.floor(this.time * 3) % 2 === 0 ? friends[0] : null;
    if (S) { S.say = text; S.sayT = talkLife(text, 2.4); S.imp = 1; if (this.fightT > 0) this.quietFriends(); return; }
    if (m.hidden !== null && m.hidden !== undefined) { this.caption(text, 'me'); return; }   // v2.45: the same bottom line as a fight, not a top card
    if (this.fightT > 0) { this.caption(text, 'me'); return; }
    const b = m.body; this.addTalk(text, b.x + b.w / 2, b.y - 14, 'me', life || 2.8);
  }
  // v2.23: no speech bubbles in a fight. Lines that matter go to one caption at the bottom, one at a time;
  // chatter is dropped (not saved for later). Soldiers show ! when they spot you and ? when they lose you.
  // v2.45: colour is no longer a parameter (one caller passed a time there and lost its name and bar); a caption takes its colour from the speaker, same as a bubble
  caption(text, who) {
    const names = { tip: 'Tip', me: 'You', stan: 'Stan', chloe: 'Chloe', friend: 'Friend', enforcer: 'Enforcer', korp: 'Korp', drone: 'Drone', prisoner: 'Prisoner', trader: 'Trader' };
    const q = { text: String(text), who, name: names[who] || '', t: 0, life: talkLife(text) };
    const C = this.captions = this.captions || [];
    if (C.some((c) => c.text === q.text)) return;
    C.push(q); while (C.length > 2) C.splice(C[0].t > 0 ? 1 : 0, 1);
  }
  quietFriends() {
    const R = this.R; if (!R) return;
    for (const S of [R.stan, R.chloe, R.rival]) {
      if (!S || !S.say) continue;
      if (S.say !== S._said) { S._said = S.say; if (S.imp && !S.rival) this.caption(S.say, S.who || 'stan'); }
      S.imp = 0; S.sayT = 0;   // v2.45.1: every friend line clears in a fight, even one said before
    }
  }
  // v2.25: soldiers who do not know you are there chat on patrol (you can overhear the Korp), drones drone on,
  // and the Enforcer taunts you in a chase. Never in a fight, and never two lines at once.
  idleTalk(dt) {
    const R = this.R, E = this.enemies; if (!R || !E || !R.started) return;
    if (R.free) { this.supplyDrops(dt); this.jobRefill(); }
    R.idleT = (R.idleT ?? 10 + Math.random() * 8) - dt;
    const pts = [];
    const m = this.me; if (m && m.body && !m.isDiboy && !m.out && !m.escaped) pts.push([m.body.x + m.body.w / 2, m.body.y + m.body.h / 2]);
    for (const p of this.players.values()) if (p !== m && p.rm === 'round' && !p.out && !p.dib && p.rx != null) pts.push([p.rx + (p.w || 18) / 2, p.ry + (p.h || 42) / 2]);
    const near = (x, y, rx, ry) => pts.some(([px, py]) => Math.abs(px - x) < rx * TILE && Math.abs(py - y) < ry * TILE);
    const en = E.enf;
    if (en && R.released && en.st === 'chase' && !R.caughtBy) {
      R.enfTauntT = (R.enfTauntT ?? 4) - dt;
      if (R.enfTauntT <= 0 && near((en.rx ?? en.x) + en.w / 2, en.y + en.h / 2, 12, 5)) { R.enfTauntT = 11 + Math.random() * 7; this.say(line('enf.chase'), (en.rx ?? en.x) + en.w / 2, (en.ry ?? en.y) - 10, 'enforcer', 2.4); }
    }
    if (R.idleT > 0 || this.fightT > 0) return;
    R.idleT = 14 + Math.random() * 12;
    const calm = (g) => !(g.ko > 0) && !g.dead && !(g.hunt > 0) && !(g.aim > 0) && !g.search && !g.chaser && !g.drag && !g.cuffs;
    const gs = E.grunts.filter((g) => calm(g) && near(g.x + 11, g.y + 22, 11, 3) && !near(g.x + 11, g.y + 22, 2.5, 2));
    if (gs.length && Math.random() < 0.8) { const g = gs[Math.floor(Math.random() * gs.length)]; this.say(line('korp.idle'), g.x + 11, g.y - 18, 'korp', 3.4); return; }
    const ds = E.drones.filter((d) => !(d.dead > 0) && !d.alert && near(d.x, d.y, 10, 5));
    if (ds.length) { const d = ds[Math.floor(Math.random() * ds.length)]; this.say(line('drone.idle'), d.x, d.y - 30, 'drone', 2.4); }
  }
  // v2.27: Free Roam has three jobs on the go, a bounty captain somewhere in the city, and spray tags to find.
  // Everything here is worked out from the raid's seed (jobs, the captain) or the map itself (tags), so every player agrees.
  setupFreeFun(R, cfg) {
    const rng = mulberry32((cfg.seed ^ 0x51ed27) >>> 0);
    const pool = JOBS.slice(); R.jobs = [];
    for (let i = 0; i < 3 && pool.length; i++) { const d = pool.splice(Math.floor(rng() * pool.length), 1)[0]; R.jobs.push({ id: d.id, need: d.need, have: 0 }); }
    const E = this.enemies, gs = E ? E.grunts.filter((g) => g.type !== 'shield' && g.camp == null) : [];
    if (gs.length) { const g = gs[Math.floor(rng() * gs.length)]; g.bounty = 1; g.hp = this.gruntHp(g); R.bountyId = g.id; const rm = this.world.roomAt(g.x + 11, g.y + 22); R.bountyRoom = rm ? rm.name : null; }
    R._cache0 = (R.caches || []).length;
    R.tags = freeTags(this.world);
    R.vault = freeVault(this.world, R.tags);
    if (R.vault) R.vault.on = [null, null];
  }
  jobTick(kind) {
    const R = this.R; if (!R || !R.free || !R.jobs || !this.net.isHost) return;
    R.jobs.forEach((J, i) => {
      if (J.id !== kind || J.done) return;
      J.have = Math.min(J.need, (J.have | 0) + 1); this.hostEvent({ k: 'job', i, have: J.have });
      if (J.have >= J.need) this.hostEvent({ k: 'jobdone', i });
    });
  }
  // a finished job is swapped for a new one after a short while
  jobRefill() {
    const R = this.R; if (!R || !R.free || !R.jobs) return;
    R.jobs.forEach((J, i) => {
      if (!J.done || this.time - (J.doneAt ?? this.time) < 20) return;
      const left = JOBS.filter((d) => !R.jobs.some((q) => q.id === d.id));
      const d = left.length ? left[Math.floor(Math.random() * left.length)] : JOBS.find((q) => q.id === J.id);
      this.hostEvent({ k: 'jobnew', i, id: d.id });
    });
  }
  // v2.26: every few minutes in Free Roam a Korp supply crate drops somewhere outside, not too close to anyone.
  // It always holds an item, rolled high. A soldier nearby goes to check it, so getting there first pays.
  supplyDrops(dt) {
    const R = this.R, w = this.world, E = this.enemies;
    R.sdropT = (R.sdropT ?? 80 + Math.random() * 30) - dt;
    const D = R.sdrop;
    if (D && !D.landed) { D.t += dt; if (D.t >= D.fall) { D.landed = 1; this.hostEvent({ k: 'sdland', x: D.x, y: D.y, rare: ['tool', 'armor', 'gadget'][Math.floor(Math.random() * 3)] });
      const g = E.grunts.filter((q) => !(q.ko > 0) && !q.dead && !(q.hunt > 0) && !q.search && Math.abs(q.x - D.x) < 16 * TILE && Math.abs(q.y - D.y) < 4 * TILE).sort((a, b) => Math.abs(a.x - D.x) - Math.abs(b.x - D.x))[0];
      if (g) { g.search = { x: D.x, y: D.y, t: 22, sayT: 0.8, line: 'Supply drop is down. I will go and check it.' }; g.wt = 0; g.wx = null; } } return; }
    if (D && D.landed && D.cid != null && R.caches[D.cid] && !R.caches[D.cid].open) return; // one at a time
    if (R.sdropT > 0) return;
    R.sdropT = 150 + Math.random() * 70;
    const pts = [this.me && this.me.body ? [this.me.body.x, this.me.body.y] : null, ...[...this.players.values()].filter((p) => p.rm === 'round' && p.rx != null).map((p) => [p.rx, p.ry])].filter(Boolean);
    if (!pts.length) return;
    const ok = (w.nav ? w.nav.segs : []).filter((sg) => {
      if (sg.x1 - sg.x0 < 3) return false;
      const x = (sg.x0 + sg.x1) / 2 * TILE, y = sg.r * TILE, rm = w.roomAt(x, y - 20); if (!rm) return false;
      if (!SKY_THEMES.has(rm.theme)) return false;
      for (let k = 1; k < 10; k++) if (w.solidAt(Math.floor(x / TILE), sg.r - 1 - k)) return false; // open sky above
      if ((R.camps || []).some((c) => Math.abs(c.x - x) < 10 * TILE && Math.abs(c.y - y) < 4 * TILE)) return false; // not on top of a prisoner camp
      const d = Math.min(...pts.map(([px, py]) => Math.hypot(px - x, py - y)));
      return d > 12 * TILE && d < 55 * TILE;
    });
    if (!ok.length) return;
    const sg = ok[Math.floor(Math.random() * ok.length)], x = Math.round((sg.x0 + sg.x1) / 2 * TILE), y = sg.r * TILE, rm = w.roomAt(x, y - 20);
    this.hostEvent({ k: 'sdrop', x, y, fall: 6, room: (rm.name || 'the city').replace(/^Metro: /, '').split(' (')[0] });
  }
  // v2.43: first-time tips. Each mechanic is explained once, at the bottom of the screen, the first time it matters.
  // One at a time, a few seconds apart; all of them stay readable on the Guide page.
  learn(id) {
    const sv = this.sv, L = (sv.learned = sv.learned || {});
    if (L[id] || !GUIDE.some((e) => e.id === id)) return false;
    const q = (this._tipQ = this._tipQ || []); if (!q.includes(id)) q.push(id); return true;
  }
  tipTick() {
    const R = this.R, m = this.me, sv = this.sv, E = this.enemies;
    if (R && m && m.downed && !this.isSoloRound() && !(sv.learned || {}).downed) this.learn('downed');
    if (!R || !m || !m.body || m.isDiboy || m.escaped || m.out || (m.downed && !(this._tipQ || []).includes('downed')) || R.ended || this.cutscene) return;
    const L = (sv.learned = sv.learned || {}), b = m.body, mx = b.x + b.w / 2, my = b.y + b.h / 2;
    const near = (x, y, rx, ry) => Math.abs(x - mx) < rx * TILE && Math.abs(y - my) < ry * TILE;
    const want = (id, cond) => { if (!L[id] && cond()) this.learn(id); };
    const t = R.t || 0;
    want('goal', () => !R.free && t > 1.5);
    if (R._nb == null) R._nb = !sv.tutorialDone;
    want('basics', () => R._nb && t > 9);
    want('search', () => (R.caches || []).some((c) => !c.open && near(c.x, c.y, 5, 3)));
    want('seen', () => E && E.grunts.some((g) => !(g.ko > 0) && g.aim > 0 && near((g.rx ?? g.x) + 11, (g.ry ?? g.y) + 22, 12, 4)));
    want('fight', () => E && E.grunts.some((g) => !(g.ko > 0) && near((g.rx ?? g.x) + 11, (g.ry ?? g.y) + 22, 7, 3)));
    want('laser', () => (R.lasers || []).some((Lz) => Lz.on && near((Lz.x0 + Lz.x1) / 2, Lz.y, 7, 3)));
    want('hide', () => (R.closets || []).some((o) => near(o.x, o.y, 3, 2)));
    want('drone', () => E && E.drones.some((d) => !(d.dead > 0) && d.alert > 0 && near(d.rx ?? d.x, d.ry ?? d.y, 13, 6)));
    want('camp', () => (R.camps || []).some((c) => !c.open && near(c.x, c.y, 9, 3)));
    want('dealer', () => R.dealer && !R.dealer.freed && near(R.dealer.x, R.dealer.y, 7, 3));
    want('enforcer', () => R.released && E && E.enf && !R.free);
    want('bagfull', () => this.lootBlock() === 'bag');
    want('exit', () => R.exitOpen && !R.free);
    want('city', () => R.free && R.cfg && R.cfg.city && t > 2);
    want('revive', () => [...this.players.values()].some((p) => p.pid !== m.pid && p.dn && p.rm === 'round'));
    const q = this._tipQ || []; if (!q.length) return;
    if (this.time - (this._tipAt ?? -99) < 6.5 || (this.captions || []).length) return;
    const id = q.shift(); if (L[id]) return;
    const e = GUIDE.find((x) => x.id === id); L[id] = 1; save();
    const touch = this.env.input && this.env.input.usingTouch;
    const text = guideText(e, touch);
    this.caption(text, 'tip'); const C = this.captions; if (C && C.length) C[C.length - 1].life = Math.max(5, 1.5 + text.length * 0.05);
    this._tipAt = this.time;
  }
  // v2.24: the first time you come across a shield soldier, Sarah (or a friend) says how to get past the shield
  shieldHint() {
    const sv = this.sv, E = this.enemies, m = this.me; if (!E || !m.body || m.isDiboy || (sv.hints && sv.hints.shield)) return;
    const b = m.body, mx = b.x + b.w / 2, my = b.y + b.h / 2;
    const g = E.grunts.find((q) => q.type === 'shield' && !(q.ko > 0) && Math.abs((q.rx ?? q.x) + 11 - mx) < 13 * TILE && Math.abs((q.ry ?? q.y) + 22 - my) < 4 * TILE && this.world.los(mx, my - 10, (q.rx ?? q.x) + 11, (q.ry ?? q.y) + 10));
    if (!g) return;
    (sv.hints = sv.hints || {}).shield = 1; (sv.learned = sv.learned || {}).shield = 1; save();
    const touch = this.env.input && this.env.input.usingTouch;
    const sw = touch ? 'the swing button' : 'J';
    this.voice(`A shield soldier. The shield stops hits from the front, so get behind him, jump and swing down on him, or hit ${sw} three times in a row to knock the shield aside.`, 7);
  }
  updateFight(dt) {
    const R = this.R, E = this.enemies, m = this.me;
    if (!R || !E || this.scene !== 'round' || !m.body || m.isDiboy || m.escaped || m.out) { this.fightT = 0; this.captions = []; return; }
    const b = m.body, mx = b.x + b.w / 2, my = b.y + b.h / 2;
    const near = (x, y, rx, ry) => Math.abs(x - mx) < rx * TILE && Math.abs(y - my) < ry * TILE;
    let hot = this.time - (this.hurtAt ?? -9) < 2;
    for (const g of E.grunts) { if (hot) break; if (g.ko > 0) continue; const gx = (g.rx ?? g.x) + 11, gy = (g.ry ?? g.y) + 22; if ((g.aim > 0 || g.hunt > 0 || g.chaser) && near(gx, gy, 12, 5)) hot = true; }
    if (!hot) for (const d of E.drones) if (!(d.dead > 0) && d.alert > 0 && near(d.rx ?? d.x, d.ry ?? d.y, 13, 6)) { hot = true; break; }
    if (!hot && E.enf && R.released) { const en = E.enf; if ((en.st === 'chase' || en.chase) && near((en.rx ?? en.x) + en.w / 2, (en.ry ?? en.y) + en.h / 2, 15, 6)) hot = true; }
    if (!hot && this.time - (m.lastAtk || -9) < 1.5) { for (const g of E.grunts) if (!(g.ko > 0) && near((g.rx ?? g.x) + 11, (g.ry ?? g.y) + 22, 8, 3)) { hot = true; break; } }
    const was = this.fightT > 0;
    // bubbles come back 3 s after the fight goes quiet, so they don't flicker on and off
    this.fightT = hot ? 3 : Math.max(0, (this.fightT || 0) - dt);
    if (!was && this.fightT > 0) { this.talks = []; if (this.convo && this.convo.who !== 'stan') this.endConvo(); }
    if (this.fightT > 0) this.quietFriends();
    for (const g of E.grunts) if (g.lostT > 0) g.lostT -= dt;
    const C = this.captions || [];
    if (C.length) { C[0].t += dt; if (C[0].t >= C[0].life) C.shift(); }
  }
  inSmoke(x, y) { for (const k of this.smokes || []) if (k.t < k.life - 0.4 && dist(x, y, k.x, k.y - 20) < 78 * (k.sz || 1)) return true; return false; }

  // v2.13: spoken lines over characters' heads (survivors, soldiers, drones, prisoners)
  addTalk(text, x, y, who = 'korp', life = 2.2, col = null) {
    this.talks = this.talks || [];
    if (this.fightT > 0 && this.scene === 'round' && !this.convo) {
      if (who === 'korp' && LOST_LINES.includes(text)) { const a = this.talkAnchor(who, x, y); const E = this.enemies; if (a && E) { const p = a(); const g = E.grunts.find((q) => Math.abs((q.rx ?? q.x) + 11 - p.x) < 2 && Math.abs((q.ry ?? q.y) - p.y) < 2); if (g) g.lostT = 2.2; } }
      else if (who === 'enforcer') this.caption(text, 'enforcer');
      return;
    }
    life = talkLife(text, life);
    // one line per speaker spot at a time
    this.talks = this.talks.filter((q) => !(q.who === who && Math.abs(q.x - x) < 40 && Math.abs(q.y - y) < 40));
    if (this.talks.length > 8) this.talks.shift();
    const q = { text, x, y, who, t: 0, life, col };
    // v2.16: the bubble follows whoever said it
    const a = this.talkAnchor(who, x, y); if (a) { q.ref = a; const p0 = a(); if (p0) { q.ox = x - p0.x; q.oy = y - p0.y; } else q.ref = null; }
    this.talks.push(q);
  }
  talkAnchor(who, x, y) {
    const R = this.R, E = this.enemies, near = (px, py, r = 90) => Math.abs(px - x) < r && Math.abs(py - y) < 120;
    if (who === 'me') { const b = this.me.body; if (near(b.x + b.w / 2, b.y)) return () => ({ x: b.x + b.w / 2, y: b.y }); return null; }
    if (who === 'korp' && E) { let best = null, bd = 1e9; for (const g of E.grunts) { const gx = (g.rx ?? g.x) + 11, gy = g.ry ?? g.y, d = Math.abs(gx - x) + Math.abs(gy - y); if (d < bd && near(gx, gy)) { bd = d; best = g; } } if (best) return () => ({ x: (best.rx ?? best.x) + 11, y: best.ry ?? best.y }); }
    if (who === 'drone' && E) { let best = null, bd = 1e9; for (const d of E.drones) { const d0 = Math.abs(d.x - x) + Math.abs(d.y - y); if (d0 < bd && near(d.x, d.y)) { bd = d0; best = d; } } if (best) return () => ({ x: best.rx ?? best.x, y: best.ry ?? best.y }); }
    if (who === 'enforcer' && E && E.enf) { const en = E.enf; return () => ({ x: (en.rx ?? en.x) + en.w / 2, y: en.ry ?? en.y }); }
    if (who === 'prisoner' && R && R.camps) { let best = null, bd = 1e9; for (const c of R.camps) for (const p of c.pris) { const d = Math.abs(p.x - x) + Math.abs(p.y - 58 - y); if (d < bd && near(p.x, p.y - 58)) { bd = d; best = p; } } if (best) return () => ({ x: best.x, y: best.y - 58 }); }
    if (who === 'trader' && R && R.dealer && near(R.dealer.x, R.dealer.y - 58)) { const d = R.dealer; return () => ({ x: d.x, y: d.y - 58 }); }
    return null;
  }
  // v2.19: sidearm auto-aim: the nearest soldier, drone, turret, Tick or the Enforcer within 10 tiles,
  // in front of you (or very close behind), that you have a clear line to
  aimTarget(b) {
    const E = this.enemies, w = this.world; if (!E || !w) return null;
    const cx = b.x + b.w / 2, cy = b.y + 14, f = b.facing || 1, list = [];
    for (const g of E.grunts || []) if (!(g.ko > 0)) list.push({ x: (g.rx ?? g.x) + 11, y: (g.ry ?? g.y) + 16 });
    for (const d of E.drones || []) if (!(d.dead > 0)) list.push({ x: d.rx ?? d.x, y: d.ry ?? d.y });
    for (const tu of E.turrets || []) if (!(tu.off > 0)) list.push({ x: tu.x, y: tu.y + 8 });
    for (const tk of E.ticks || []) if (!(tk.ko > 0) && !tk.on) list.push({ x: tk.x + 9, y: tk.y + 6 });
    if (E.enf && this.R && this.R.released) list.push({ x: (E.enf.rx ?? E.enf.x) + E.enf.w / 2, y: (E.enf.ry ?? E.enf.y) + 20 });
    let best = null, bd = 10 * TILE;
    for (const q of list) {
      const dx = q.x - cx, dy = q.y - cy, d = Math.hypot(dx, dy);
      if (d > bd || (dx * f < 0 && Math.abs(dx) > 1.5 * TILE) || Math.abs(dy) > 6 * TILE) continue;
      if (!w.los(cx, cy, q.x, q.y)) continue;
      best = q; bd = d;
    }
    return best;
  }
  say(text, x, y, who = 'korp', life = 2.2) { this.hostEvent({ k: 'talk', text, x: Math.round(x), y: Math.round(y), who, life }); }
  // v2.16: no comic words over fights (the sound and the hit flash still play)
  // v2.42: a broken shield shows a small plate over the trooper's head, with a bar for how long the opening lasts
  guardBreak(g, f) {
    g.guardT = GUARD_OPEN; g.kx = f * 300;
    this.hostEvent({ k: 'fx', text: 'Guard break', x: g.x + 11, y: g.y - 6, c: '#7fe3ff', s: 'clink', shake: 3, life: GUARD_OPEN, sx: g.x + 11 + g.f * 13, sy: g.y + 18 });
  }
  addFx(text, x, y, c = '#2b2b2b', life = 1) { if (QUIET_FX.has(text)) return; if (this.fx.length > 40) this.fx.shift(); this.fx.push({ text, x, y, c, t: 0, life, rot: (Math.random() - 0.5) * 0.3 }); }
  dmgNum(x, y, n, big) { (this.dmgs = this.dmgs || []).push({ x: x + (Math.random() - 0.5) * 14, y: y - 18, n, big, t: 0 }); if (this.dmgs.length > 12) this.dmgs.shift(); }
  dust(x, y, n) {
    if (this.particles.length > 160) return;
    for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1; this.particles.push({ x: x + s * (2 + Math.random() * 6), y: y - 2, vx: s * (40 + Math.random() * 90), vy: -10 - Math.random() * 30, c: 'rgba(200,190,175,1)', t: 0, life: 0.35 + Math.random() * 0.25, dust: 1 }); }
  }
  burst(x, y, c, n) {
    if (this.particles.length > 160) return;
    for (let i = 0; i < n; i++) this.particles.push({ x, y, vx: (Math.random() - 0.5) * 260, vy: -Math.random() * 260, c, t: 0, life: 0.5 + Math.random() * 0.4 });
  }
  // v2.48: bright spark streaks thrown from a hit or a pickup
  sparks(x, y, c, n, pow = 1) {
    if (this.particles.length > 210) return;
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = (180 + Math.random() * 320) * pow; this.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, c: c || '#fff3c4', t: 0, life: 0.2 + Math.random() * 0.18, sp: 1, len: 7 + Math.random() * 9 }); }
  }
  // v2.48: a hot white star that flashes at the point of impact, drawn additively
  star(x, y, big = 1, c = '#fff6d8') {
    (this.stars = this.stars || []).push({ x, y, big, c, t: 0, life: 0.24, seed: Math.random() * 3 });
    if (this.stars.length > 10) this.stars.shift();
  }
  // v2.48: small gold sparkle for scrap and loot
  pickFx(x, y, c = '#ffe066') { this.star(x, y, 0.5, c); this.sparks(x, y, c, 5, 0.55); }
  addShake(n, x, y) {
    if (!this.sv.settings.shake) return;
    const h = x === undefined ? 1 : this.hearing(x, y);
    this.shake = Math.max(this.shake, n * h);
  }
  toast(text) { this.toasts.push({ text, t: 0 }); if (this.toasts.length > 4) this.toasts.shift(); }

  updateFx(dt) {
    for (const f of this.fx) f.t += dt / f.life;
    if (this.stars) { for (const q of this.stars) q.t += dt; this.stars = this.stars.filter((q) => q.t < q.life); }
    if (this.R && this.R.closets) for (const c of this.R.closets) if (c.openT > 0) c.openT -= dt;
    if (this.booms) { for (const q of this.booms) q.t += dt; this.booms = this.booms.filter((q) => q.t < 0.9 * q.s + 0.4); }
    this.fx = this.fx.filter((f) => f.t < 1);
    if (this.talks) { for (const q of this.talks) { q.t += dt; if (q.ref) { const p = q.ref(); if (p) { q.x = p.x + q.ox; q.y = p.y + q.oy; } } } this.talks = this.talks.filter((q) => q.t < q.life); }
    if (this.convo) this.updateConvo(dt);
    { const F = this.R && this.R.friend; if (F && F.leaveT > 0) { F.leaveT -= dt; F.x += F.leaveDir * 150 * dt; } }
    for (const p of this.particles) { p.t += dt; if (p.dust) { p.vx *= 0.9; p.vy *= 0.9; } else p.vy += (p.sp ? 160 : 900) * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    if (this.rattles) { for (const rt of this.rattles) { rt.t -= dt; rt.b = (rt.b || 0) - dt; if (rt.b <= 0 && rt.t > 0) { rt.b = 0.5; sfx('rattle', this.hearing(rt.x, rt.y)); } } this.rattles = this.rattles.filter((rt) => rt.t > 0); }
    if (this.noiseRings) { for (const nr of this.noiseRings) nr.t += dt; this.noiseRings = this.noiseRings.filter((nr) => nr.t < 0.8); }
    if (this.dmgs) { for (const d of this.dmgs) d.t += dt; this.dmgs = this.dmgs.filter((d) => d.t < 0.8); }
    if (this.xpPops) { for (const d of this.xpPops) d.t += dt; this.xpPops = this.xpPops.filter((d) => d.t < 1.1); }
    this.particles = this.particles.filter((p) => p.t < p.life);
    for (const t of this.toasts) t.t += dt;
    if (this.smokes) { for (const k of this.smokes) k.t += dt; this.smokes = this.smokes.filter((k) => k.t < k.life); }
    if (this.pops) { for (const c of this.pops) c.t += dt; this.pops = this.pops.filter((c) => c.t < c.life); }
    if (this.flashT > 0) this.flashT = Math.max(0, this.flashT - dt);
    if (this.me.ext) { this.me.ext.t += dt; if (this.me.ext.t > 6) this.me.ext = null; }
    if (this.doorFade > 0) this.doorFade = Math.max(0, this.doorFade - dt);
    this.toasts = this.toasts.filter((t) => t.t < 3.6);
    this.shake = Math.max(0, this.shake - dt * 30);
  }

  focusTarget() {
    const m = this.me;
    if (m.ext && m.ext.t < 3.6) return m.ext.mode === 'drive' ? { x: (m.ext.slot ? m.ext.sx : m.ext.cx) + (m.ext.slot ? extDrive(Math.min(m.ext.t, 2.2)) * (m.ext.slot === 's_car' ? -1 : 1) : 0), y: m.ext.feet - 70 } : { x: m.ext.x, y: m.ext.feet - 70 - Math.min(140, extRise(m.ext.t) * 0.5) };
    if ((m.escaped || m.out) && m.spectate) {
      const p = this.players.get(m.spectate);
      if (p) return { x: p.rx + p.w / 2, y: p.ry + p.h / 2 };
    }
    return { x: m.body.x + m.body.w / 2, y: m.body.y + m.body.h / 2 };
  }

  camBounds(fx, fy) {
    const w = this.world;
    if (this.scene === 'hq') return { x0: 0, y0: 0, x1: w.W * TILE, y1: w.H * TILE };
    const rm = w.roomAt(fx, fy) || this.curRoom;
    if (!rm) return { x0: 0, y0: 0, x1: w.W * TILE, y1: w.H * TILE };
    return { x0: rm.gx * TILE, y0: rm.gy * TILE, x1: (rm.gx + rm.w) * TILE, y1: (rm.gy + rm.h) * TILE };
  }

  snapCam() { this.updateCam(1, true); }

  updateCam(dt, snap = false) {
    const VW = VIEW_W / ZOOM, VH = VIEW_H / ZOOM;
    const f = this.focusTarget();
    const bd = this.camBounds(f.x, f.y);
    // v2.18: the camera looks further ahead the faster you run, and peeks down when you crouch for a moment
    const mb = this.me.body, sp = Math.min(1, Math.abs(mb.vx || 0) / 260);
    this.camLead = (this.camLead || 0) + ((mb.facing * (30 + 50 * sp)) - (this.camLead || 0)) * Math.min(1, dt * 3);
    this.crouchT = this.me.crouch ? (this.crouchT || 0) + dt : 0;
    const peek = this.crouchT > 0.6 ? Math.min(60, (this.crouchT - 0.6) * 120) : 0;
    let tx = f.x - VW / 2 + (snap ? mb.facing * 30 : this.camLead), ty = f.y - VH / 2 - 20 + peek;
    tx = bd.x1 - bd.x0 <= VW ? bd.x0 + (bd.x1 - bd.x0 - VW) / 2 : clamp(tx, bd.x0, bd.x1 - VW);
    ty = bd.y1 - bd.y0 <= VH ? bd.y0 + (bd.y1 - bd.y0 - VH) / 2 : clamp(ty, bd.y0, bd.y1 - VH);
    if (snap) { this.cam.x = tx; this.cam.y = ty; return; }
    const k = 1 - Math.exp(-dt * 7);
    this.cam.x += (tx - this.cam.x) * k;
    this.cam.y += (ty - this.cam.y) * k;
  }

  // HQ settings (host)
  setLobby(patch) {
    if (!this.net.isHost) return false;
    this.lobby = { ...this.lobby, ...patch };
    this.handleReq(this.me.pid, { k: 'lobby', lobby: this.lobby });
    return true;
  }

  updateLook(look) {
    this.me.look = { ...look };
    if (this.net.isHost) { const cur = this.roster.get(this.me.pid) || {}, rk = cur.rk ?? rankIndex(ensureRep(this.sv)); this.roster.set(this.me.pid, { ...cur, name: this.me.name, look: this.me.look, rk }); this.broadcastRoster(); }
    else this.net.send({ t: 'look', look: this.me.look });
  }
}

// v2.11 extraction: how far the survivor has been hauled up, in pixels, t seconds after reaching the exit
// v2.12: trinkets to find in raids, shown on the shelf in your HQ (two per chapter, two in Free Roam)
export const TRINKETS = [
  { id: 'duck', name: 'Rubber Duck', ch: 1, col: '#e8c227' }, { id: 'cone', name: 'Mini Traffic Cone', ch: 1, col: '#ee8a2c' },
  { id: 'globe', name: 'Snow Globe', ch: 2, col: '#9fd6ff' }, { id: 'gnome', name: 'Garden Gnome', ch: 2, col: '#e2453c' },
  { id: 'robot', name: 'Wind-up Robot', ch: 3, col: '#9aa4ad' }, { id: 'prop', name: 'Drone Propeller', ch: 3, col: '#2aa198' },
  { id: 'badge', name: 'Korp Badge', ch: 4, col: '#e2453c' }, { id: 'mug', name: 'Tower Coffee Mug', ch: 4, col: '#f3eee2' },
  { id: 'record', name: 'Vinyl Record', ch: 5, col: '#2b2b2b' }, { id: 'lamp', name: 'Lava Lamp', ch: 5, col: '#c79bff' },
];
// v2.12: supply chests became ordinary searchable things that fit where they sit
export const BOX_NAMES = { crate: 'supply crate', locker: 'locker', toolbox: 'toolbox', duffel: 'duffel bag', cabinet: 'filing cabinet', wcrate: 'weapon crate', acrate: 'armour crate', gcrate: 'gadget crate', body: 'Korp soldier', wreck: 'drone wreck' };
// v2.19: chance that a container is one of the rare crates
export const RARE_CRATE_CHANCE = 0.1;
// v2.19: what a freed prisoner needs for a camouflage cover at the exit, and how long it takes them to build
export const CAMO_COST = 30, CAMO_BUILD = 3.5;
// v2.44: the down countdown in seconds: 18 to start, 3 more for each Korp near you (the Enforcer counts twice, at most
// 6 counted), a quarter second for each tile to your nearest teammate (up to 60 tiles), never under 15 or over 45
export function downTimeFor(enemies, tiles) { if (tiles === null) return 15; return Math.round(Math.max(15, Math.min(45, 18 + 3 * Math.min(6, enemies) + 0.25 * Math.min(60, tiles)))); }
export const GUARD_OPEN = 1.6; // seconds a shield trooper stays open after a guard break
export const QUIET_FX = new Set(['DODGE!', 'WHOOSH', 'POP!', 'BONK!', 'WHAM!', 'BANG!', 'SNAP!', 'GOTCHA!', 'BOOM!', 'CLICK', 'CREAK', 'KA-BONK!', 'COUNTER!', 'NOPE', 'CLANG!', 'THWACK!', 'WHACK', 'BLOCK', 'KRSSH!', 'TINK', 'NIP', '']);
// v2.18: how long a container takes to search: bags and toolboxes are quick, lockers and cabinets slower
export function searchTime(R, id) {
  const c = R && (R.caches || []).find((q) => q.id === id); if (!c) return 0.9;
  if (c.kind !== 'chest') return 0.9;
  return { body: 0.7, wreck: 0.8, wcrate: 1.3, acrate: 1.3, gcrate: 1.3, duffel: 0.55, toolbox: 0.65, crate: 0.85, locker: 1.05, cabinet: 1.15 }[boxKind(c)] || 0.9;
}
export function boxKind(c) { if (c.body) return c.body === 'drone' ? 'wreck' : 'body'; if (c.rare) return ({ tool: 'wcrate', armor: 'acrate', gadget: 'gcrate' })[c.rare]; if (c.drop) return 'duffel'; const k = ['crate', 'locker', 'toolbox', 'cabinet', 'crate', 'duffel']; return k[((c.id | 0) * 7 + Math.round(c.x / 32)) % k.length]; }
// v2.12: drones are tougher, and tougher again in each later chapter (Free Roam is the toughest)
// hiding spots big enough for you and a friend
export const TWO_HIDE = new Set(['dumpster', 'shed']);
// v2.33: a drone's searchlight. The game spots you with exactly the shape that is drawn: a fan of light from the lamp
// under the drone, straight down when calm, swung onto you when alerted, and cut off by anything solid.
export const BEAM = { calm: { half: 0.44, len: 330 }, alert: { half: 0.32, len: 380 } };
export const BEAM_SWING = 0.7;
export function droneLamp(d, drawn = false) { return { x: (drawn ? d.rx ?? d.x : d.x), y: (drawn ? d.ry ?? d.y : d.y) + (d.baby ? 7 : 12) }; }
// v2.34: a baby drone's light is smaller, like the drone
const BABY_BEAM = { calm: { half: BEAM.calm.half * 0.85, len: BEAM.calm.len * 0.62 }, alert: { half: BEAM.alert.half * 0.85, len: BEAM.alert.len * 0.62 } };
export function beamOf(d) { const S = d.baby ? BABY_BEAM : BEAM; return d.alert > 0 ? S.alert : S.calm; }
// v2.34: hit area of a drone (baby drones are smaller)
export const droneBox = (d) => (d.baby ? { w: 13, h: 10 } : { w: 20, h: 16 });
export function inBeam(w, d, x, y, wk = 1) {
  const L = droneLamp(d), B = beamOf(d), ang = d.alert > 0 ? d.ba || 0 : 0;
  const vx = x - L.x, vy = y - L.y; if (vy <= 4) return false;
  if (Math.hypot(vx, vy) > B.len) return false;
  let a = Math.atan2(vx, vy) - ang; if (Math.abs(a) > B.half * wk) return false;
  return beamClear(w, L.x, L.y, x, y);
}
// light stops at anything solid and at thin floors and walkways too (the same test draws the beam)
export const beamBlock = (w, tx, ty) => w.solidAt(tx, ty) || w.tile(tx, ty) === T_ONEWAY;
export function beamClear(w, ax, ay, bx, by) {
  const d = Math.hypot(bx - ax, by - ay), steps = Math.ceil(d / 6);
  for (let i = 1; i < steps; i++) { const t = i / steps; if (beamBlock(w, Math.floor((ax + (bx - ax) * t) / TILE), Math.floor((ay + (by - ay) * t) / TILE))) return false; }
  return true;
}
// v2.33: a lure's throw speed for a hold of k (0 a tap, 1 a full hold). Flat ground: about 3 tiles for a tap, 14 at full.
export const LURE_HOLD = 0.9;
export function lureVel(b, up, k) {
  k = Math.max(0, Math.min(1, k || 0));
  if (up) return { vx: b.facing * (60 + 90 * k), vy: -(420 + 280 * k) };
  return { vx: b.facing * (230 + 410 * k) + (b.vx || 0) * 0.3, vy: -(300 + 220 * k) };
}
// v2.27: Free Roam jobs. Progress is shared by everyone in the raid and so is the pay, so they go faster together.
export const JOBS = [
  { id: 'drones', name: 'Drone Hunt', need: 4, text: 'Bring down drones', pay: 40 },
  { id: 'camps', name: 'Jailbreak', need: 2, text: 'Free prisoner camps', pay: 55 },
  { id: 'turrets', name: 'Lights Out', need: 3, text: 'Knock out turrets', pay: 40 },
  { id: 'ko', name: 'Quiet Night', need: 6, text: 'Knock out soldiers', pay: 35 },
  { id: 'crates', name: 'Scavenger', need: 8, text: 'Search containers', pay: 35 },
];
// v2.27: eight resistance spray tags hidden around the city, one in each of eight areas, picked the same way every time
export const TAG_COUNT = 8;
export const VAULT_WINDOW = 3;
// v2.27: the twin-lock vault: in an area without a poster, the longest stretch of floor, a key at each end
export function freeVault(w, tags) {
  if (w._vault !== undefined) return w._vault ? { ...w._vault, sw: w._vault.sw.map((q) => ({ ...q })) } : null;
  const used = new Set((tags || []).map((t) => t.room)); let best = null;
  for (const r of w.rooms) {
    if (used.has(r.id)) continue;
    for (let ty = r.gy + 3; ty < r.gy + r.h; ty++) {
      let run = 0;
      for (let tx = r.gx; tx <= r.gx + r.w; tx++) {
        const ok = tx < r.gx + r.w && w.solidAt(tx, ty) && !w.solidAt(tx, ty - 1) && !w.solidAt(tx, ty - 2) && !w.solidAt(tx, ty - 3) && !w.solidAt(tx, ty - 4);
        if (ok) run++; else { if (run >= 16 && (!best || run > best.n)) best = { x0: tx - run, ty, n: run, room: r.id, name: r.name }; run = 0; }
      }
    }
  }
  if (!best) { w._vault = null; return null; }
  const n = Math.min(best.n, 20), x0 = best.x0 + Math.floor((best.n - n) / 2), fy = best.ty * TILE;
  w._vault = { room: best.room, name: best.name, x: Math.round((x0 + n / 2) * TILE), y: fy, sw: [{ x: Math.round((x0 + 1.5) * TILE), y: fy }, { x: Math.round((x0 + n - 1.5) * TILE), y: fy }] };
  return freeVault(w, tags);
}
export function freeTags(w) {
  if (w._tags) return w._tags;
  const rooms = w.rooms.slice().sort((a, b) => (a.gx - b.gx) || (a.gy - b.gy));
  const step = Math.max(1, Math.floor(rooms.length / TAG_COUNT)), out = [];
  for (let i = 0; out.length < TAG_COUNT && i < rooms.length * 2; i++) {
    const r = rooms[(i * step + Math.floor(i / rooms.length)) % rooms.length];
    if (out.some((t) => t.room === r.id)) continue;
    // the longest stretch of floor in the room with headroom (worked out from the tiles, so every machine agrees)
    let best = null;
    for (let ty = r.gy + 3; ty < r.gy + r.h; ty++) {
      let run = 0;
      for (let tx = r.gx; tx <= r.gx + r.w; tx++) {
        const ok = tx < r.gx + r.w && w.solidAt(tx, ty) && !w.solidAt(tx, ty - 1) && !w.solidAt(tx, ty - 2) && !w.solidAt(tx, ty - 3);
        if (ok) run++; else { if (run >= 3 && (!best || run > best.n)) best = { x0: tx - run, ty, n: run }; run = 0; }
      }
    }
    if (!best) continue;
    out.push({ id: out.length, room: r.id, x: Math.round((best.x0 + 1.5) * TILE), y: best.ty * TILE - 52 });
  }
  return (w._tags = out);
}
// v2.26: places open to the sky, where a supply drop can come down
export const SKY_THEMES = new Set(['highway', 'street', 'yard', 'roof', 'tower']);
export const HIDE_CAP = { dumpster: 3, shed: 2 };

// v2.13: what Bram charges for his next six stash slots
// v2.23: the stash starts at 8, so Bram's first visit is cheap enough for a new player
export function packCost(sv) { return 150 + 200 * (sv.packs | 0); }

// v2.13: what people say
export const SPOT_LINES = LINES['korp.spot'];
export const LOST_LINES = LINES['korp.lost'];
export const DRONE_LINES = LINES['drone.spot'];
export const WAKE_LINES = LINES['korp.wake'];
export const HELP_LINES = ['Help! Over here!', 'Please, get me out!', 'Is someone there?'];

// v2.55: every wait on your side (and your friends') is a fifth shorter
export const COOL = 0.8;
// v2.55: seconds between touching the floor and going off
export const FUSE = { grenade: 1.1, bomb: 0.9, flash: 0.6, smoke: 0.35 };
export const blastR = (p) => (p.k === 'flash' ? 130 : p.o === 'e' ? 90 : 140) * Math.sqrt(p.pw || 1);
// moves a thrown thing one step: bounces off walls, bounces once on the floor (or a ledge), then lies still. True the first time it lands.
export function lobStep(w, p, dt) {
  const r = 8, col = (x) => Math.floor(x / TILE);
  p.vy = Math.min(900, p.vy + 1400 * dt);
  const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt;
  if (p.vx && w.solidAt(col(nx + Math.sign(p.vx) * r), col(p.y))) p.vx *= -0.45; else p.x = nx;
  if (p.vy < 0) { if (w.solidAt(col(p.x), col(ny - r))) p.vy = 0; else p.y = ny; return false; }
  const row = col(ny + r), top = row * TILE;
  if (!(w.solidAt(col(p.x), row) || (w.tile(col(p.x), row) === T_ONEWAY && p.y + r <= top + 1))) { p.y = ny; return false; }
  p.y = top - r;
  if (!p.b && p.vy > 260) { p.vy *= -0.35; p.vx *= 0.55; } else { p.vy = 0; p.vx = 0; }
  p.b = 1;
  if (p.fz != null) return false;
  p.fz = FUSE[p.k]; return true;
}
// v2.13: rarer gear recovers faster. Common waits longest, Mythic hardly at all
export const RAR_CD = [1.4, 1.22, 1.06, 0.92, 0.78, 0.62];
export function rarCd(it) { return RAR_CD[Math.max(0, Math.min(5, (it && it.r) | 0))]; }

// v2.39: fimi asked for long waits between melee swings, by weapon. Heavier weapons wait longest.
// Seconds before the weapon's own speed and its rarity (rarity counts half as much as it used to).
export const MELEE_WAIT = { racket: 0.75, baton: 0.8, stick: 0.9, pan: 1.0, golf: 1.1, wrench: 1.1, bat: 1.3, sledge: 1.7 };
export function meleeWait(tool, fin) {
  const base = MELEE_WAIT[tool && tool.base] || 1, rk = 1 + (rarCd(tool) - 1) * 0.5;
  return Math.max(base * 0.7, base * (tool.cd || 1) * rk) * (fin ? 1.4 : 1) * COOL;
}
// v2.39: after a throw you lie still for PLAYER_FLOOR seconds, then take PLAYER_RISE seconds to get up
export const PLAYER_FLOOR = 0.5, PLAYER_RISE = 1.1;
export const CHARGE_BASES = new Set(['bat', 'pan', 'wrench', 'golf', 'sledge']);
export const CHARGE_TIME = 0.5;
export function turretHp(cfg) { return Math.max(2, Math.round(3 * (diffOf(cfg).hpMul ?? 1))); } // v2.32
export function droneHp(ch, tier = 4, cfg = null) { const b = ch.free ? 3 + Math.round(Math.max(1, Math.min(4, tier)) * 1.5) : 3 + Math.round((ch.n | 0) * 1.5); return Math.max(2, Math.round(b * (diffOf(cfg).hpMul ?? 1))); } // v2.16: tougher, and more so each chapter
export function extDrive(t) { const k = Math.max(0, t - 0.95); return k * k * 230; }
export function extRise(t) { const k = Math.max(0, Math.min(1, (t - 0.7) / 2.1)); return k * k * 360; }

function grow(r, n) { return { x: r.x - n, y: r.y - n, w: r.w + n * 2, h: r.h + n * 2 }; }

export function sanitizeLook(l) {
  l = l && typeof l === 'object' ? l : {};
  const s = (v, n = 12) => String(v || '').slice(0, n);
  let shirt = s(l.shirt, 8);
  if (!/^#[0-9a-fA-F]{6}$/.test(shirt) || shirt.toLowerCase() === '#e2453c') shirt = '#5b9bd5';
  const skin = /^#[0-9a-fA-F]{6}$/.test(String(l.skin || '')) ? l.skin : undefined;
  return { char: s(l.char), shirt, hat: s(l.hat), extra: s(l.extra), skin, tool: kitItem('tool', l.tool).id, gun: kitItem('gun', l.gun).id, gadget: kitItem('gadget', l.gadget).id, armor: kitItem('armor', l.armor).id };
}
