// Save data in localStorage. Never throws (school Chromebooks can block storage).
import { cleanName } from './util.js';
import { OLD_PAGE } from './chapters.js';

const KEY = 'overrun-save-v1';

export const COSMETICS = {
  characters: [
    { id: 'chloe', name: 'Chloe', color: '#9b3fb5', hair: 'long', hairColor: '#6b3a1f', perk: 'Bigger racket swing' },
    { id: 'sarah', name: 'Sarah', color: '#5b9bd5', hair: 'pony', hairColor: '#e8c227', perk: 'Starts with 4 extra corks' },
    { id: 'stan', name: 'Stan', color: '#9a6a3a', hair: 'short', hairColor: '#3b2a1a', perk: 'Revives teammates faster' },
    { id: 'survivor', name: 'Survivor', color: '#4fae5b', hair: 'none', hairColor: '#2b2b2b', perk: '+10% scraps' },
  ],
  shirts: [
    { id: '#9b3fb5', name: 'Purple' }, { id: '#5b9bd5', name: 'Blue' }, { id: '#9a6a3a', name: 'Brown' }, { id: '#ee8a2c', name: 'Orange' },
    { id: '#e8c227', name: 'Yellow' }, { id: '#4fae5b', name: 'Green' }, { id: '#2aa198', name: 'Teal' }, { id: '#e86f9a', name: 'Pink' },
    { id: '#2b2b2b', name: 'Black' }, { id: '#8a8a8a', name: 'Grey' }, { id: '#fafafa', name: 'White' }, { id: 'red', name: 'Red', banned: true },
  ],
  hats: [
    { id: 'none', name: 'No hat', cost: 0 }, { id: 'cap', name: 'Cap', cost: 0 }, { id: 'beanie', name: 'Beanie', cost: 40 },
    { id: 'headband', name: 'Headband', cost: 40 }, { id: 'bucket', name: 'Bucket Hat', cost: 80 }, { id: 'party', name: 'Party Hat', cost: 80 },
    { id: 'chef', name: 'Chef Hat', cost: 120 }, { id: 'antenna', name: 'Drone Antenna', cost: 150 }, { id: 'propeller', name: 'Propeller Cap', cost: 200 },
    { id: 'crown', name: 'Crown', cost: 400 },
  ],
  extras: [
    { id: 'none', name: 'Nothing', cost: 0 }, { id: 'glasses', name: 'Glasses', cost: 30 }, { id: 'scarf', name: 'Scarf', cost: 50 },
    { id: 'bandana', name: 'Bandana', cost: 60 }, { id: 'backpack', name: 'Backpack', cost: 90 }, { id: 'sunglasses', name: 'Sunglasses', cost: 120 },
    { id: 'cape', name: 'Cape', cost: 250 },
  ],
};

function defaults() {
  return {
    v: 1,
    name: '',
    look: { char: 'sarah', shirt: '#5b9bd5', hat: 'none', extra: 'none', tool: 'racket', gun: 'none', gadget: 'grenade', armor: 'none' },
    chapters: 1, // highest chapter unlocked
    abilities: [], found: [], dealers: [], packs: 0, friends: [], trinkets: [], xp: 0, level: 1, campaignDone: false,
    gun: false,
    scraps: 0,
    owned: ['none', 'cap'],
    pages: [],
    rooms: [],
    wins: 0,
    settings: { music: 0.6, sfx: 0.8, shake: true, touch: 'auto', quality: 'auto', cutscenes: 'always', uiScale: 1, pixel: 'on', fps: 'off' },
    seenVersion: '',
  };
}

let mem = null;

// until the campaign is finished you play the story characters as they are in the comics
export function storyLook(sv) {
  const lk = { ...sv.look };
  if (sv.campaignDone) return lk;
  // v2.39: everyone plays as Sarah until the story is done (all 4 chapters). The Wardrobe changes how she looks
  // (sv.sarahLook); a custom survivor or Stan or Chloe stay saved in sv.look and come back when the story is done.
  const SL = sv.sarahLook || {};
  const shirt = SL.shirt && SL.shirt !== 'red' ? SL.shirt : '#5b9bd5';
  return { ...lk, char: 'sarah', shirt, hat: SL.hat || 'none', extra: SL.extra || 'none', skin: undefined };
}
// v2.23: on Raider and Overrun a raid you don't extract from pays nothing. Loot and scrap picked up in a raid
// stay "pending" until you extract; if the raid ends any other way (even closing the tab) they are taken back.
// Gear you brought into the raid is always kept.
export function forfeitRaid(sv, sc, loot, before) {
  const n = Math.max(0, sc | 0), keys = loot || [];
  sv.scraps = Math.max(0, (sv.scraps | 0) - n);
  const b = before || {};
  const cnt = (arr, k) => (arr || []).filter((x) => x === k).length;
  for (const f of ['found', 'owned', 'unseen']) {
    if (!Array.isArray(sv[f])) continue;
    for (const k of keys) {
      // only take back copies this raid added; anything you had before the raid stays yours
      if (cnt(sv[f], k) > cnt(b[f], k)) { const i = sv[f].lastIndexOf(k); if (i >= 0) sv[f].splice(i, 1); }
    }
  }
  if (b.look && sv.look) for (const sl of ['tool', 'gun', 'gadget', 'armor']) {
    const k = sl + ':' + sv.look[sl];
    if (keys.includes(k) && !(sv.found || []).includes(k) && !(sv.owned || []).includes(k)) sv.look[sl] = b.look[sl];
  }
  return { sc: n, n: keys.length };
}
export function settlePend(sv) {
  const p = sv && sv.pend;
  if (!p) return null;
  delete sv.pend;
  if ((p.d ?? 1) < 1) return null;
  const lost = forfeitRaid(sv, p.sc, p.loot, p.b);
  if (lost.sc || lost.n) sv.lostRaid = lost;
  return lost;
}
export function load() {
  if (mem) return mem;
  mem = defaults();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw);
      if (d && typeof d === 'object') {
        const def = defaults();
        mem = { ...def, ...d, look: { ...def.look, ...(d.look || {}) }, settings: { ...def.settings, ...(d.settings || {}) } };
        for (const k of ['abilities', 'owned', 'pages', 'rooms']) if (!Array.isArray(mem[k])) mem[k] = def[k];
        // overnight: a bad saved volume (not a number, out of range) used to crash audio setup and stop the title screen from starting
        for (const k of ['music', 'sfx']) { const v = mem.settings[k], dv = def.settings[k]; mem.settings[k] = typeof v === 'number' && isFinite(v) ? Math.max(0, Math.min(1, v)) : dv; }
        if (typeof mem.settings.shake !== 'boolean') mem.settings.shake = def.settings.shake;
        if (!['auto', 'on', 'off'].includes(mem.settings.touch)) mem.settings.touch = def.settings.touch;
        if (!['auto', 'high', 'low'].includes(mem.settings.quality)) mem.settings.quality = def.settings.quality;
        if (mem.settings.cutscenes === 'never') mem.settings.cutscenes = 'off';   // v2.52: the Settings button saves 'off', so 'Off' used to reset to 'always' on every load
        if (!['always', 'first', 'off'].includes(mem.settings.cutscenes)) mem.settings.cutscenes = def.settings.cutscenes;
        if (!['on', 'off'].includes(mem.settings.pixel)) mem.settings.pixel = 'on'; if (!['on', 'off'].includes(mem.settings.fps)) mem.settings.fps = 'off';   // v2.57: the pixel look, on unless you turn it off
        { const us = mem.settings.uiScale; mem.settings.uiScale = (typeof us === 'number' && isFinite(us) ? Math.max(0.8, Math.min(1.4, us)) : def.settings.uiScale); }
        mem.chapters = Math.max(1, Math.min(4, mem.chapters | 0));
        mem.scraps = Math.max(0, mem.scraps | 0);
        mem.name = cleanName(mem.name || '');
        settlePend(mem); // v2.23: a raid that was closed mid-way never extracted
        if (!Array.isArray(mem.found)) mem.found = [];
        if (!Array.isArray(mem.tags)) mem.tags = [];
        if (!Array.isArray(mem.dealers)) mem.dealers = [];
        if (!Array.isArray(mem.trinkets)) mem.trinkets = [];
        // v2.12: the twelve old comic pages became eight real ones
        if (!mem.pg212) { mem.pg212 = 1; mem.pages = [...new Set(mem.pages.map((n) => OLD_PAGE[n]).filter(Boolean))]; }
        // v2.12: Stan (Chapter 2) and Chloe (Chapter 3) have to be found before you can play as them.
        // Saves that already got past those chapters keep them.
        if (!Array.isArray(d.friends)) { mem.friends = []; if (mem.chapters >= 3 || mem.campaignDone) mem.friends.push('stan'); if (mem.chapters >= 4 || mem.campaignDone) mem.friends.push('chloe'); }
        if (!mem.friends.includes(mem.look.char) && (mem.look.char === 'chloe' || mem.look.char === 'stan')) { mem.look.char = 'sarah'; mem.look.shirt = '#5b9bd5'; }
        // v2.12: chapter cutscenes play every time unless you choose otherwise (old saves had "first time" by default)
        if (!mem.csv212) { mem.csv212 = 1; if (mem.settings.cutscenes === 'first') mem.settings.cutscenes = 'always'; }
        // v2.7: the Cork Pop Gun moved into the new Sidearm slot
        if (!(d.look && d.look.gun)) mem.look.gun = mem.gun ? 'popgun' : 'none';
      }
    }
  } catch (e) { /* storage blocked: play without saving */ }
  return mem;
}

// v2.35: with the game open in two tabs, each tab used to save over the other, so progress made in one could vanish.
// Now the newest tab takes over: the older tab saves one last time, stops saving and says so, and the new tab
// picks up that save.
let readOnly = false;
export function saveLocked() { return readOnly; }
export function save() {
  if (readOnly || !mem) return;
  try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { /* ignore */ }
}
export function startTabGuard(onYielded, onTakenOver) {
  if (typeof BroadcastChannel !== 'function') return;
  let ch; try { ch = new BroadcastChannel('overrun-tabs'); } catch (e) { return; }
  const me = Math.random().toString(36).slice(2);
  ch.onmessage = (ev) => {
    const m = ev.data || {};
    if (m.id === me) return;
    if (m.t === 'hello' && !readOnly) { save(); readOnly = true; try { ch.postMessage({ t: 'yield', id: me, to: m.id }); } catch (e) { /* closed */ } if (onYielded) onYielded(); }
    else if (m.t === 'yield' && m.to === me) {
      // the other tab just saved its latest: use that
      try { const raw = localStorage.getItem(KEY); if (raw && mem) { const keep = mem; mem = null; const fresh = load(); mem = keep; for (const k of Object.keys(keep)) delete keep[k]; Object.assign(keep, fresh); } } catch (e) { /* keep ours */ }
      if (onTakenOver) onTakenOver();
    }
  };
  try { ch.postMessage({ t: 'hello', id: me }); } catch (e) { /* closed */ }
}

export function resetSave() {
  mem = defaults();
  save();
}

export function charDef(id) { return COSMETICS.characters.find((c) => c.id === id) || COSMETICS.characters[0]; }

// v2.12: who you can play as: Sarah and the Survivor from the start, Stan and Chloe once you have found them
export const charUnlocked = (sv, id) => (sv.campaignDone ? (!(id === 'stan' || id === 'chloe') || (sv.friends || []).includes(id)) : id === 'sarah'); // v2.39: only Sarah until the story is done

// v2.20: Free Roam opens once Chapter 1 is escaped (saves that already did it, and finished campaigns, count too)
export const freeOpen = (sv) => !!(sv && (sv.campaignDone || (sv.chapters | 0) >= 2));
