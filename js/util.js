export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const sign = (v) => (v > 0 ? 1 : v < 0 ? -1 : 0);
export const dist2 = (ax, ay, bx, by) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);
export const dist = (ax, ay, bx, by) => Math.sqrt(dist2(ax, ay, bx, by));

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Stable pseudo-random number from integers (for hand-drawn wobble that never flickers).
export function hash2(x, y, s = 0) {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return ((h >>> 0) % 10000) / 10000;
}

export function aabb(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length) % arr.length];
}

export function shuffle(rng, arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function randomCode(len = 5) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < len; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

const BAD = ['fuck', 'shit', 'bitch', 'cunt', 'dick', 'nigg', 'fag', 'slut', 'whore', 'porn', 'sex', 'rape', 'nazi', 'penis', 'vagina', 'cock', 'pussy', 'retard', 'asshole', 'kys'];
// v2.37: online play needs a name of your own. It is checked here, on your device, and again by the host.
// these are blocked anywhere in a name
const BAD_IN = ['dumbass', 'jackass', 'bastard', 'hitler', 'horny', 'naked', 'boobs', 'jizz', 'stfu', 'gtfo'];
// these only when they are the whole name, maybe with numbers after (so Shellfish, Skillz and Diego are fine)
const BAD_IS = ['damn', 'hell', 'crap', 'piss', 'tits', 'boob', 'anal', 'cum', 'nude', 'kill', 'killer', 'die', 'isis', 'kkk', 'drug', 'drugs', 'weed', 'coke', 'wtf', 'idiot', 'loser', 'ugly', 'stupid', 'dumb', 'hate', 'butt', 'poop', 'pee'];
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', 9: 'g' };
export function nameProblem(raw) {
  const n = String(raw == null ? '' : raw).trim();
  if (n.length < 2 || n.length > 14) return 'Use 2 to 14 letters or numbers.';
  if (!/^[A-Za-z0-9]+$/.test(n)) return 'Use letters and numbers only, with no spaces.';
  if (/^survivor[0-9]*$/i.test(n) || /^player[0-9]*$/i.test(n) || /^guest[0-9]*$/i.test(n)) return 'Pick a name of your own.';
  const low = n.toLowerCase(), flat = low.replace(/[0-9]/g, (d) => LEET[d] || '');
  const squeeze = (x) => x.replace(/(.)\1+/g, '$1');
  const bare = low.replace(/[0-9]+$/, '');
  if ([low, flat, squeeze(flat)].some((x) => BAD.some((w) => x.includes(w)) || BAD_IN.some((w) => x.includes(w))) || BAD_IS.includes(bare) || BAD_IS.includes(flat) || BAD_IS.includes(squeeze(flat))) return 'That name is not allowed. Pick another.';
  return '';
}
// the host tells two players with the same name apart by adding a number: Sam, Sam2, Sam3
export function uniqueName(n, taken) {
  const low = new Set([...taken].map((x) => String(x).toLowerCase()));
  if (!low.has(n.toLowerCase())) return n;
  for (let i = 2; i < 99; i++) { const c = n.slice(0, 14 - String(i).length) + i; if (!low.has(c.toLowerCase())) return c; }
  return n.slice(0, 12) + '99';
}
export function cleanName(name) {
  let n = String(name || '').replace(/[^A-Za-z0-9 _-]/g, '').trim().slice(0, 14);
  const low = n.toLowerCase().replace(/[^a-z]/g, '');
  if (!n || BAD.some((w) => low.includes(w))) n = 'Survivor' + Math.floor(100 + Math.random() * 900);
  return n;
}
