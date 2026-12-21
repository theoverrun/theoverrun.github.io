// v2.13: no all-caps text. Any canvas text written in capitals is drawn in normal sentence case instead,
// keeping short codes (HQ, XP, CH 02, key names) and single letters as they are.
const KEEP = new Set(['HQ', 'XP', 'LV', 'CH', 'UI', 'OK', 'AI', 'ID', 'KO', 'HP', 'FPS', 'ESC', 'SOS', 'TV', 'PC', 'OS', 'VS']);
const KEYW = { TAB: 'Tab', ESC: 'Esc', SPACE: 'Space', SHIFT: 'Shift', ENTER: 'Enter' };
// names stay names
for (const w of ['ENLINEMENT', 'KORP', 'ENFORCER', 'SARAH', 'CHLOE', 'STAN', 'BRAM', 'ROOK', 'MAGS', 'FIZZ', 'OVERRUN', 'TICK', 'SNITCH', 'WASP']) KEYW[w] = w[0] + w.slice(1).toLowerCase();
const cache = new Map();
export function normalCase(str) {
  if (typeof str !== 'string' || str.length < 2) return str;
  const hit = cache.get(str); if (hit !== undefined) return hit;
  let out = str;
  // only touch text whose letters are all capitals and has a word of 3+ letters
  if (/[A-Z]{3}/.test(str) && str === str.toUpperCase() && /[A-Z]/.test(str)) {
    let first = true;
    out = str.replace(/[A-Z][A-Z']*/g, (w, i) => {
      const keep = KEEP.has(w) || w.length === 1;
      const r = KEYW[w] ? KEYW[w] : keep ? w : (first ? w[0] + w.slice(1).toLowerCase() : w.toLowerCase());
      first = false;
      return r;
    });
    // a new sentence after a full stop, colon or a dot separator starts with a capital
    out = out.replace(/([.!?:·]\s+)([a-z])/g, (m, a, b) => a + b.toUpperCase());
  }
  if (cache.size > 4000) cache.clear();
  cache.set(str, out);
  return out;
}
export function installTextCase(proto) {
  if (!proto || proto.__normalCase) return;
  proto.__normalCase = true;
  const ft = proto.fillText, st = proto.strokeText, mt = proto.measureText;
  proto.fillText = function (t, ...a) { return ft.call(this, normalCase(t), ...a); };
  if (st) proto.strokeText = function (t, ...a) { return st.call(this, normalCase(t), ...a); };
  proto.measureText = function (t) { return mt.call(this, normalCase(t)); };
}
try {
  const c = document.createElement('canvas').getContext('2d');
  if (c) installTextCase(Object.getPrototypeOf(c));
} catch (e) { /* no canvas yet */ }
