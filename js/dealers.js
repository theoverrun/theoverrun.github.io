// The Overrun — v2.9: traders. Three dealers are held by the Korp, one in each of the first three chapters.
// Cut them free, get them out with you, and they set up shop in your HQ. That's how you trade with people.
import { KIT, rarityOf } from './kit.js';
import { mulberry32 } from './util.js';

export const DEALERS = [
  { id: 'weapons', ch: 1, name: 'Rook', role: 'Weapons Dealer', short: 'Weapons', slots: ['tool', 'gun'], col: '#e8a23a',
    look: { char: 'stan', shirt: '#6b4a32', skin: '#b9825a', hat: 'beanie', extra: 'none', tool: 'none', gun: 'none', armor: 'none' }, cd: { hair: 'short', hairColor: '#24180f' },
    line: 'Rook ran a repair stall on the highway before the Korp took it. Anything that hits, Rook can get.',
    hi: ['Back again? Good. I kept the sharp ones for you.', 'The Korp took my stall. You gave me a new one.', 'Pick fast, the good stock never lasts.', 'That bat has a story. Mostly about soldiers falling over.', 'I sharpened everything twice. Do not ask why.', 'You bring scrap, I bring the hurt. Fair deal.', 'Found a golf club in a ditch. Still swings like new.', 'Swing from behind, they never see it coming. Trust me.'] },
  { id: 'armour', ch: 2, name: 'Mags', role: 'Armourer', short: 'Armour', slots: ['armor'], col: '#5aa8e8',
    look: { char: 'sarah', shirt: '#3c5566', skin: '#e2b48c', hat: 'headband', extra: 'none', tool: 'none', gun: 'none', armor: 'none' }, cd: { hair: 'pony', hairColor: '#7a3b1e' },
    line: 'Mags stitched kit together in a basement in the Houses. If it keeps you standing, Mags sells it.',
    hi: ['Every hit you take out there, I want to stop.', 'Fresh plates came in. Try them on.', 'You look tired. Armour helps with that.', 'I made a vest out of a road sign. It is surprisingly comfy.', 'Do not let them hit you. If they must, let them hit this.', 'Every plate I sell is one less bruise.', 'Sit still, let me check the straps.', 'You came back in one piece. Good. Keep it that way.'] },
  { id: 'gadgets', ch: 3, name: 'Fizz', role: 'Gadget Tinkerer', short: 'Gadgets', slots: ['gadget'], col: '#4fd68a',
    look: { char: 'chloe', shirt: '#2f5a4a', skin: '#8d5a3c', hat: 'antenna', extra: 'glasses', tool: 'none', gun: 'none', armor: 'none' }, cd: { hair: 'long', hairColor: '#151515' },
    line: 'Fizz builds tricks out of drone parts at the Yard. Smoke, noise, sparks: ask and it will be ready.',
    hi: ['I took a drone apart this morning. Want to see what came out?', 'Careful with that one, it ticks.', 'Noise, smoke, sparks. Your pick.', 'This one beeps. I do not know why. Buy it anyway.', 'Drones are just toys with bad manners.', 'I can make a smoke bomb out of almost anything. Even socks.', 'Do not shake that. Seriously.', 'If it goes bang, it was on purpose.'] },
];
// v2.13: Marlo the Decorator is held in Chapter 4 and sells decorations for your HQ (not gear, so not on the Traders page)
export const DECOR_DEALER = { id: 'decor', ch: 4, name: 'Marlo', role: 'Decorator', short: 'Decor', slots: [], col: '#ff7fa8',
  look: { char: 'chloe', shirt: '#7a3b5a', skin: '#c8956c', hat: 'beanie', extra: 'glasses', tool: 'none', gun: 'none', armor: 'none' }, cd: { hair: 'long', hairColor: '#d8b46a' },
  line: 'Marlo made the Korp checkpoints look nice for the cameras, then refused to do it any more.',
  hi: ['A safe house should feel like home. I can help with that.', 'That wall is crying out for something.', 'Fresh stock. Well, fresh-ish.', 'A plant in the corner changes everything.', 'Your HQ has potential. So much potential.', 'The Korp paint everything grey. We can do better.', 'I found a lamp that only flickers a little.', 'Cosy is a kind of resistance, you know.'] };
export const ALL_DEALERS = [...DEALERS, DECOR_DEALER];
export const dealerById = (id) => ALL_DEALERS.find((d) => d.id === id) || null;
export const dealerForChapter = (n) => ALL_DEALERS.find((d) => d.ch === n) || null;

// scrap price by rarity (common .. mythic)
export const DEALER_PRICE = [60, 120, 240, 480, 900, 1800];
export const priceOf = (it) => DEALER_PRICE[Math.max(0, Math.min(5, it.r | 0))];

// today's stock: six items from the dealer's slots, changes once a day. Mythic only turns up rarely.
export function dayKey(d = new Date()) { return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }
export function dealerStock(dealer, day = dayKey()) {
  const rng = mulberry32((day * 31 + dealer.id.length * 977 + dealer.ch * 7919) >>> 0);
  const pool = [];
  // overnight: the Cork Pop Gun is the Chapter 1 story unlock, so it is never sold in a trader's stock
  for (const slot of dealer.slots) for (const it of KIT[slot]) if (it.cost !== 0 && it.id !== 'none' && it.id !== 'popgun') pool.push({ slot, it });
  const w = (it) => [10, 8, 6, 4, 2.2, 0.6][it.r | 0];
  const out = [];
  while (out.length < 6 && pool.length) {
    let x = rng() * pool.reduce((a, p) => a + w(p.it), 0);
    let k = 0; for (; k < pool.length - 1; k++) { x -= w(pool[k].it); if (x <= 0) break; }
    out.push(pool.splice(k, 1)[0]);
  }
  return out.sort((a, b) => (b.it.r | 0) - (a.it.r | 0) || a.it.name.localeCompare(b.it.name)).map((p) => ({ ...p, price: priceOf(p.it), rar: rarityOf(p.it) }));
}
// hours and minutes until the stock changes
export function restockIn(now = new Date()) {
  const t = new Date(now); t.setHours(24, 0, 0, 0);
  const m = Math.max(0, Math.round((t - now) / 60000));
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

// v2.13: people the Korp keep in cages at their camps. Get them out and they live at your HQ.
export const PRISONERS = [
  { name: 'Ada', look: { char: 'sarah', shirt: '#6d3b4f', skin: '#d9a77c', hat: 'none', extra: 'none', tool: 'none', gun: 'none', armor: 'none' }, cd: { hair: 'pony', hairColor: '#2a1a10' } },
  { name: 'Milo', look: { char: 'stan', shirt: '#4b5d3a', skin: '#a8714a', hat: 'beanie', extra: 'none', tool: 'none', gun: 'none', armor: 'none' }, cd: { hair: 'short', hairColor: '#111' } },
  { name: 'Juno', look: { char: 'chloe', shirt: '#3d4c7a', skin: '#6e4630', hat: 'none', extra: 'glasses', tool: 'none', gun: 'none', armor: 'none' }, cd: { hair: 'long', hairColor: '#0d0d0d' } },
  { name: 'Theo', look: { char: 'stan', shirt: '#7a5a2e', skin: '#e3bd98', hat: 'cap', extra: 'none', tool: 'none', gun: 'none', armor: 'none' }, cd: { hair: 'short', hairColor: '#8a5a2a' } },
  { name: 'Wren', look: { char: 'sarah', shirt: '#2f5f63', skin: '#c58e65', hat: 'headband', extra: 'none', tool: 'none', gun: 'none', armor: 'none' }, cd: { hair: 'pony', hairColor: '#b0472a' } },
  { name: 'Kai', look: { char: 'chloe', shirt: '#5a3a6e', skin: '#8f5d3e', hat: 'none', extra: 'none', tool: 'none', gun: 'none', armor: 'none' }, cd: { hair: 'long', hairColor: '#231610' } },
  { name: 'Nell', look: { char: 'sarah', shirt: '#7c3a2c', skin: '#f0c9a6', hat: 'none', extra: 'glasses', tool: 'none', gun: 'none', armor: 'none' }, cd: { hair: 'pony', hairColor: '#d8b46a' } },
  { name: 'Otis', look: { char: 'stan', shirt: '#38424f', skin: '#5c3b28', hat: 'beanie', extra: 'none', tool: 'none', gun: 'none', armor: 'none' }, cd: { hair: 'short', hairColor: '#0b0b0b' } },
  { name: 'Pia', look: { char: 'chloe', shirt: '#6a6a2e', skin: '#e0ae86', hat: 'none', extra: 'none', tool: 'none', gun: 'none', armor: 'none' }, cd: { hair: 'long', hairColor: '#5a2e18' } },
  { name: 'Rex', look: { char: 'stan', shirt: '#5e2f2f', skin: '#c99670', hat: 'cap', extra: 'glasses', tool: 'none', gun: 'none', armor: 'none' }, cd: { hair: 'short', hairColor: '#3a2614' } },
  { name: 'Suki', look: { char: 'sarah', shirt: '#2e4a6a', skin: '#e8c19c', hat: 'none', extra: 'none', tool: 'none', gun: 'none', armor: 'none' }, cd: { hair: 'pony', hairColor: '#121212' } },
  { name: 'Bo', look: { char: 'chloe', shirt: '#41624a', skin: '#9a6644', hat: 'headband', extra: 'none', tool: 'none', gun: 'none', armor: 'none' }, cd: { hair: 'long', hairColor: '#2e1c10' } },
];
export const PRISON_LINES = {
  freed: ['You came for us? Thank you! We will wait by the exit.', 'Finally! I will head for the way out and keep my head down.', 'I owe you one. See you at the exit.'],
  camo: ['There. Nobody will see us under this.', 'Done. Just a pile of junk, right?', 'Under we go. Wake us when it is time.'],
  // v2.19: scrap now buys a camouflage cover at the exit
  camoGive: ['Scrap? I can build us a cover with that.', 'Leave it to me. They will walk right past.', 'Give me a moment and we vanish.'],
  scrap: ['Scrap? I can make noise with that.', 'Leave the distractions to me.', 'They will never know where it came from.'],
  weapon: ['Now we are talking. I will cover you.', 'Point me at a Korp.', 'They took my freedom. I am taking it back.'],
  lure: ['Hey, tin heads! Over here!', 'Catch!', 'Look the other way!'],
  hit: ['That is for locking me up!', 'Stay down!', 'Got one!'],
  // v2.15: what the people in a cage say as you pass, and when you walk away without them
  beg: ['Please, help us!', 'Hey! Over here! Get us out!', 'Please, they took the key. One of the guards has it.', 'Don\'t leave us here!', 'Is someone there? Help!', 'Please, I have a family.'],
  left: ['Wow. Thanks for nothing.', 'Seriously? You\'re just leaving?', 'Great. Some hero you are.', 'Fine! Go! We\'ll rot in here.', 'You suck, you know that?'],
  hq: ['It feels good to be safe.', 'I am keeping this place tidy for you.', 'Thanks for getting me out.', 'If you see my friends out there, bring them home too.', 'The Korp will not find us here.'],
};
