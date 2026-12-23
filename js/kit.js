// The Overrun — the Kit Locker: weapons, sidearms, gadgets and armour.
// The picks live on the look (look.tool / look.gun / look.gadget / look.armor) so everyone in the room sees them
// and the host can use them for hits.
//
// v2.7: every item has a rarity. A few starter items can be bought with scrap; everything else is found in
// chests, Korp caches and on knocked-out soldiers. Drop odds by rarity are in RARITY (weights add up to 100).

export const RARITY = [
  { id: 'common', name: 'Common', col: '#b9bfcc', w: 55 },
  { id: 'uncommon', name: 'Uncommon', col: '#5dd67a', w: 25 },
  { id: 'rare', name: 'Rare', col: '#4fa3ff', w: 12 },
  { id: 'epic', name: 'Epic', col: '#b26bff', w: 5.5 },
  { id: 'legendary', name: 'Legendary', col: '#ffb020', w: 2.2 },
  { id: 'mythic', name: 'Mythic', col: '#ff4d6d', w: 0.3 },
];
// how much a chest gives back when it rolls something you already own
export const SALVAGE = [6, 10, 18, 30, 50, 90]; // v2.39: was 8, 14, 24, 40, 70, 120

// melee: dmg (hits on soldiers), fin (finisher), reach, cd (swing cooldown multiplier), parry (bullet window)
const M = (id, name, r, base, dmg, fin, reach, cd, parry, desc, cost = null) => ({
  id, name, r, base, dmg, fin, reach, cd, parry, desc, cost,
  stats: { Power: Math.min(4, Math.round(dmg * 1.3)), Reach: Math.min(4, Math.max(1, Math.round((reach - 0.6) * 5))), Speed: Math.min(4, Math.max(1, Math.round((1.7 - cd) * 4.4))), Parry: Math.min(4, Math.max(1, Math.round(parry * 2.4))) },
});
// sidearms: shots per raid, cd (seconds between shots), spd, burst (shots per pull), pierce, stun (seconds on the Enforcer), dmg (damage on hit)
const G = (id, name, r, shots, cd, spd, burst, pierce, stun, dmg, desc, cost = null) => ({
  id, name, r, shots, cd, spd, burst, pierce, stun, dmg, desc, cost,
  stats: { Ammo: Math.min(4, Math.max(1, Math.round(shots / 3.5))), Rate: Math.min(4, Math.max(1, Math.round((0.8 - cd) * 6.5))), Speed: Math.min(4, Math.max(1, Math.round((spd - 400) / 190))), Stun: Math.min(4, Math.max(1, Math.round(stun * 1.35))) },
});
// gadgets: base behaviour, pw (size and length of the effect), start count per raid, max you can carry
const D = (id, name, r, base, pw, start, max, desc, cost = null) => ({
  id, name, r, base, pw, start, max, desc, cost,
  stats: { Power: Math.min(4, Math.max(1, Math.round(pw * 2.3))), Count: Math.min(3, start) },
});
// armour: hp (extra hearts), speed, quiet (how slowly drones notice you, 1 = normal), base look
// v2.12: what you wear also sets your raid backpack: 5 slots for finds, more with roomier gear
export const BAG_BASE = 5;
const BAG = { none: 0, hoodie: 1, helmet: 0, puffer: 1, vest: 0, runner: 1, pads: 0, poncho: 2, riot: 1, kevlar: 1, track: 1, cloak: 2, plate: 1, courier: 4, coat: 2, ghost: 2, exo: 3 };
const A = (id, name, r, base, hp, speed, quiet, desc, cost = null) => ({
  id, name, r, base, hp, speed, quiet, desc, cost, bag: BAG[id] || 0,
  stats: { Hearts: 3 + hp, Speed: Math.min(4, Math.max(1, Math.round((speed - 0.7) * 7.5))), Quiet: Math.min(4, Math.max(1, Math.round((1.6 - quiet) * 4))), Bag: BAG_BASE + (BAG[id] || 0) },
});

export const KIT = {
  tool: [
    M('racket', 'Tennis Racket', 0, 'racket', 1, 2, 1, 1, 1, 'Balanced swings. The best at knocking bombs away.', 0),
    M('broom', 'Broom Handle', 0, 'stick', 1, 2, 1.3, 0.95, 0.9, 'Long and light. Keeps soldiers at a distance.'),
    M('rpin', 'Rolling Pin', 0, 'bat', 1, 3, 0.95, 1, 1, 'Short and solid, with a good finisher.'),
    M('plank', 'Nail Plank', 0, 'bat', 2, 2, 1.05, 1.3, 0.8, 'Slow, but two hits drop a soldier.'),
    M('bat', 'Cricket Bat', 1, 'bat', 2, 3, 1.05, 1.35, 0.8, 'Slow and heavy. Two hits put a soldier down.', 150),
    M('stick', 'Hockey Stick', 1, 'stick', 1, 2, 1.4, 0.95, 0.9, 'Long reach. Hit them before they get close.', 180),
    M('crowbar', 'Crowbar', 1, 'wrench', 2, 3, 1.05, 1.1, 0.9, 'Quick and heavy. A scavenger favourite.'),
    M('pipe', 'Lead Pipe', 1, 'wrench', 2, 3, 1.1, 1.15, 0.8, 'Two hits and a big finisher.'),
    M('squash', 'Squash Racket', 1, 'racket', 1, 2, 0.95, 0.8, 1.3, 'Very fast swings and a wide parry window.'),
    M('pan', 'Frying Pan', 2, 'pan', 1, 3, 0.85, 0.9, 1.7, 'Short, but its parry window is huge.', 260),
    M('wrench', 'Pipe Wrench', 2, 'wrench', 2, 3, 1, 1.1, 0.9, 'Heavy and quick: two hits put a soldier down.'),
    M('badminton', 'Pro Badminton Racket', 2, 'racket', 1, 3, 1.1, 0.85, 1.5, 'Light, long and made for parries.'),
    M('riotbaton', 'Riot Baton', 2, 'baton', 2, 3, 1.05, 0.85, 1.3, 'Taken off a Korp line officer. Fast and heavy.'),
    M('fhockey', 'Field Hockey Stick', 2, 'stick', 1, 3, 1.5, 0.9, 1, 'The longest reach of any stick.'),
    M('golf', 'Golf Club', 3, 'golf', 1, 4, 1.35, 1, 1, 'Long reach and a huge finisher.'),
    M('baton', 'Shock Baton', 3, 'baton', 1, 3, 1.05, 0.8, 1.5, 'Taken from a Korp guard. Fast, with a big parry window.'),
    M('skillet', 'Cast-Iron Skillet', 3, 'pan', 2, 4, 0.9, 0.95, 1.9, 'A pan that hits like a bat. Massive parry window.'),
    M('breaker', 'Breaker Bar', 3, 'sledge', 3, 4, 1.25, 1.45, 0.8, 'One hit knocks a soldier out.'),
    M('sledge', 'Sledgehammer', 4, 'sledge', 3, 4, 1.15, 1.6, 0.7, 'Slow, but one hit knocks a soldier out.'),
    M('stunrod', 'Korp Stun Rod', 4, 'baton', 2, 4, 1.15, 0.75, 1.6, 'The Enforcer\'s own make. Fast, heavy and long.'),
    M('grandad', "Grandad's Cricket Bat", 4, 'bat', 3, 4, 1.15, 1.1, 1.1, 'Old willow that still hits like a truck.'),
    M('sign', 'Stop Sign', 4, 'sledge', 3, 4, 1.35, 1.3, 0.9, 'Pulled out of the highway. Huge reach, huge hits.'),
    M('overrun', 'The Overrun Racket', 5, 'racket', 2, 4, 1.2, 0.8, 1.8, 'Stan\'s first racket, taped up for the fight. The best there is.'),
  ],
  gun: [
    G('none', 'No Sidearm', 0, 0, 1, 0, 0, 0, 0, 0, 'Hands free. Find a sidearm in chests.', 0),
    G('popgun', 'Cork Pop Gun', 0, 6, 0.45, 640, 1, 0, 1.5, 1, 'Pops corks that sting and stun soldiers and the Enforcer. Unlocked by escaping Chapter 1.'),
    G('pea', 'Pea Shooter', 0, 10, 0.35, 560, 1, 0, 1, 1, 'Lots of little shots.'),
    G('sling', 'Slingshot', 0, 8, 0.5, 700, 1, 0, 1.5, 1, 'A rubber band and a good aim.'),
    G('dart', 'Dart Blower', 1, 8, 0.4, 760, 1, 0, 1.8, 1, 'Quiet, quick darts.'),
    G('twin', 'Twin Popper', 1, 6, 0.55, 660, 2, 0, 1.5, 1, 'Fires two corks at once.'),
    G('nail', 'Nail Flinger', 2, 10, 0.3, 800, 1, 0, 1.2, 1, 'Fast shots with a big magazine.'),
    G('press', 'Pressure Launcher', 2, 5, 0.6, 900, 1, 1, 2, 1, 'Shots pass through soldiers.'),
    G('bolt', 'Bolt Caster', 3, 6, 0.45, 980, 1, 1, 2.2, 2, 'Fast piercing bolts.'),
    G('triple', 'Triple Popper', 3, 6, 0.7, 680, 3, 0, 1.5, 1, 'Three corks in a spread.'),
    G('repeater', 'Arc Repeater', 4, 14, 0.22, 820, 1, 0, 1.4, 1, 'Fires as fast as you can pull.'),
    G('marksman', 'Korp Marksman', 4, 6, 0.6, 1150, 1, 1, 3, 2, 'A Korp rifle cut down. Long stuns, pierces.'),
    G('cannon', 'Overrun Hand Cannon', 5, 9, 0.5, 1000, 3, 1, 3, 2, 'Three piercing shots that stop anything.'),
  ],
  gadget: [
    D('grenade', 'Grenade', 0, 'grenade', 1, 1, 3, 'Big boom. Knocks out soldiers and stuns the Enforcer.', 0),
    D('cracker', 'Firecracker', 0, 'grenade', 0.7, 2, 4, 'A small bang, but you get two.'),
    D('tincan', 'Tin Can Rattle', 0, 'rattle', 0.6, 3, 4, 'A short rattle that pulls soldiers to it.'),
    D('chalk', 'Chalk Bomb', 0, 'smoke', 0.7, 2, 4, 'A small cloud you can hide in.'),
    D('rattle', 'Rattle Box', 1, 'rattle', 1, 2, 3, 'Rattles for 7 seconds. The Enforcer and soldiers go to check the noise.', 120),
    D('smoke', 'Smoke Puck', 1, 'smoke', 1, 2, 3, 'A thick cloud. Nobody can see you inside it for 4 seconds.', 140),
    D('pipeg', 'Pipe Grenade', 1, 'grenade', 1.15, 1, 3, 'A bigger blast than a grenade.'),
    D('camera', 'Camera Flash', 1, 'flash', 0.8, 3, 4, 'A small flash. Dazes what is close.'),
    D('flash', 'Flash Snapper', 2, 'flash', 1, 2, 3, 'A bright bang. Everything near it is dazed for 2.5 seconds.', 200),
    D('cluster', 'Cluster Puck', 2, 'grenade', 1.3, 1, 3, 'A wide blast.'),
    D('fog', 'Fog Canister', 2, 'smoke', 1.5, 2, 3, 'A big, long-lasting cloud.'),
    D('siren', 'Siren Box', 2, 'rattle', 1.6, 2, 3, 'A loud siren that drags the Korp across the map.'),
    D('thunder', 'Thunder Snap', 3, 'flash', 1.4, 2, 3, 'A huge flash that dazes everything in the room.'),
    D('breach', 'Breacher Charge', 3, 'grenade', 1.6, 1, 2, 'A Korp breaching charge. Massive blast.'),
    D('blackout', 'Blackout Bomb', 4, 'smoke', 2.2, 2, 3, 'A room-sized cloud that lasts a long time.'),
    D('emp', 'Korp EMP Core', 5, 'flash', 2, 2, 3, 'Knocks out drones and turrets and dazes everyone nearby.'),
    // v2.19: foods: use one like a gadget to get hearts back
    D('apple', 'Apple', 0, 'food', 1, 2, 4, 'Crunchy. Eat it for one heart back.'),
    D('bar', 'Energy Bar', 1, 'food', 1, 3, 5, 'One heart back, and you get three of them.'),
    D('sandwich', 'Sandwich', 2, 'food', 2, 2, 3, 'Two hearts back.'),
    D('soup', 'Can of Soup', 3, 'food', 3, 1, 2, 'Still warm somehow. Three hearts back.'),
    D('pie', "Nan's Pie", 4, 'food', 9, 1, 2, 'Every heart back.'),
  ],
  armor: [
    A('none', 'Street Clothes', 0, 'none', 0, 1, 1, 'Light and quick. Three hearts.', 0),
    A('hoodie', 'Hoodie', 0, 'none', 0, 1.04, 0.95, 'Comfy and a little quicker.'),
    A('helmet', 'Bike Helmet', 0, 'vest', 1, 0.97, 1, 'One extra heart, a tiny bit slower.'),
    A('puffer', 'Puffer Jacket', 0, 'vest', 1, 0.95, 1.05, 'Warm and padded.'),
    A('vest', 'Padded Vest', 1, 'vest', 1, 1, 1, 'One extra heart, no slowdown.', 120),
    A('runner', "Runner's Gear", 1, 'runner', 0, 1.12, 1, 'Run 12% faster. Three hearts.', 180),
    A('pads', 'Skate Pads', 1, 'vest', 1, 1.03, 1, 'An extra heart and a little faster.'),
    A('poncho', 'Scav Poncho', 1, 'runner', 0, 1.06, 0.8, 'Drones take longer to notice you.'),
    A('riot', 'Riot Kit', 2, 'riot', 2, 0.9, 1.1, 'Two extra hearts, but 10% slower.', 300),
    A('kevlar', 'Kevlar Hoodie', 2, 'vest', 2, 0.97, 1, 'Two extra hearts, almost no slowdown.'),
    A('track', 'Track Suit', 2, 'runner', 0, 1.15, 1, 'Run 15% faster.'),
    A('cloak', 'Night Cloak', 2, 'runner', 1, 1, 0.7, 'An extra heart, and drones are slow to spot you.'),
    A('plate', 'Korp Plate', 3, 'riot', 3, 0.88, 1.15, 'Three extra hearts. Heavy and loud.'),
    A('courier', 'Courier Rig', 3, 'runner', 1, 1.12, 0.9, 'An extra heart and 12% faster.'),
    A('coat', "Enforcer's Coat", 4, 'riot', 3, 0.97, 0.9, 'His spare coat. Three extra hearts, hardly any slowdown.'),
    A('ghost', 'Ghost Suit', 4, 'runner', 1, 1.06, 0.5, 'Drones barely see you.'),
    A('exo', 'Overrun Exo', 5, 'riot', 4, 1.05, 0.85, 'Four extra hearts and faster. Built from Korp scrap.'),
  ],
};
export const KIT_MAX = { Bag: 9, Power: 4, Reach: 4, Speed: 4, Parry: 4, Area: 4, Count: 3, Hearts: 7, Ammo: 4, Rate: 4, Stun: 4, Quiet: 4 };
export const KIT_SLOTS = [['tool', 'Weapon'], ['gun', 'Sidearm'], ['gadget', 'Gadget'], ['armor', 'Armour']];
export const LOOT_COUNT = Object.values(KIT).reduce((n, l) => n + l.filter((k) => k.cost === null).length, 0);

export function kitItem(slot, id) {
  const list = KIT[slot] || KIT.tool;
  return list.find((k) => k.id === id) || list[0];
}
export const rarityOf = (it) => RARITY[Math.max(0, Math.min(5, it.r | 0))];
export const kitOwned = (sv, slot, id) => {
  const it = kitItem(slot, id);
  if (it.cost === 0) return true;
  if (slot === 'gun' && id === 'popgun' && sv.gun) return true;
  return sv.owned.includes(slot + ':' + id) || (sv.found || []).includes(id) || (sv.found || []).includes(slot + ':' + id);
};
export function kitOf(look = {}) {
  return { tool: kitItem('tool', look.tool), gun: kitItem('gun', look.gun), gadget: kitItem('gadget', look.gadget), armor: kitItem('armor', look.armor) };
}
// the drawing an item uses (new items reuse a base drawing)
export const toolBase = (id) => kitItem('tool', id).base;
export const armorBase = (id) => kitItem('armor', id).base;
export const gadgetBase = (id) => kitItem('gadget', id).base;

// roll one rarity; weights can be shifted for better chests
export function rollRarity(rand = Math.random, boost = 0) {
  const ws = RARITY.map((r, i) => r.w * (i === 0 ? Math.max(0.2, 1 - boost) : 1 + boost * i));
  let x = rand() * ws.reduce((a, b) => a + b, 0);
  for (let i = 0; i < ws.length; i++) { x -= ws[i]; if (x <= 0) return i; }
  return 0;
}
// roll an item from the loot pool (anything that isn't a shop starter)
export function rollLoot(rand = Math.random, boost = 0, only = null) {
  const r = rollRarity(rand, boost);
  let pool = [];
  for (const [slot, list] of Object.entries(KIT)) for (const it of list) if (it.cost !== 0 && it.id !== 'none' && it.id !== 'popgun' && (it.r | 0) === r) pool.push([slot, it]);
  // v2.16: a roll can ask for one slot (weapons turn up a little more often)
  if (only && pool.some(([sl]) => sl === only)) pool = pool.filter(([sl]) => sl === only);
  if (!pool.length) return null;
  const [slot, it] = pool[Math.floor(rand() * pool.length) % pool.length];
  return { slot, it, r };
}

// v2.11: the stash only holds so many found or bought items. Starter kit is free and never counts.
// Bram the Packer, found somewhere in Free Roam, adds six more slots each time you meet him (four times).
export const STASH_BASE = 8, STASH_PACK = 6, STASH_PACKS_MAX = 4;
export const stashCap = (sv) => Math.max(STASH_BASE, sv.stashFloor | 0) + STASH_PACK * Math.min(STASH_PACKS_MAX, sv.packs | 0);
export const stashUsed = (sv) => KIT_SLOTS.reduce((n, [sl]) => n + KIT[sl].filter((it) => it.cost !== 0 && it.id !== 'popgun' && kitOwned(sv, sl, it.id)).length, 0);
export const stashFull = (sv) => stashUsed(sv) >= stashCap(sv);
// break an item down for scrap: it leaves the stash and frees a slot
export function scrapItem(sv, slot, id) {
  const it = kitItem(slot, id);
  if (it.cost === 0 || id === 'popgun' || !kitOwned(sv, slot, id)) return 0;
  const key = slot + ':' + id;
  sv.owned = sv.owned.filter((k) => k !== key);
  sv.found = (sv.found || []).filter((k) => k !== key && k !== id);
  const back = SALVAGE[Math.max(0, Math.min(5, it.r | 0))];
  sv.scraps += back;
  return back;
}

export const bagSize = (look) => BAG_BASE + (kitItem('armor', (look || {}).armor).bag || 0);
