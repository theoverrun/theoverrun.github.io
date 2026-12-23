// v2.39: camp ranks, a road of named ranks you climb with Rep, so you can show friends how far your camp has come.
// Rep comes from raids: extracting, rescuing people and taking outposts. A raid you don't get out of on Raider or
// Overrun costs a little Rep, but never enough to drop you below the rank you already reached.
// Each new rank pays a one-time scrap reward and adds something to the look of your HQ.
export const RANKS = [
  { n: 'Tin Can Camp', at: 0, reward: 0, col: '#9aa1ab', perk: 'A fire barrel and a tent' },
  { n: 'Scrap Shack', at: 60, reward: 30, col: '#c49a62', perk: 'String lights over the fence' },
  { n: 'Tarp Town', at: 150, reward: 40, col: '#5ea7c9', perk: 'Bunting over Rescue Row' },
  { n: 'Barricade', at: 280, reward: 50, col: '#7fc06a', perk: 'A flag over the gate' },
  { n: 'Hideout', at: 450, reward: 60, col: '#d8b04a', perk: 'Coloured bulbs on the lights' },
  { n: 'Safehouse', at: 650, reward: 80, col: '#e8884a', perk: 'A painted banner on the camp board' },
  { n: 'Stronghold', at: 900, reward: 100, col: '#e25a5a', perk: 'A second flag and more lights' },
  { n: 'Fortress', at: 1200, reward: 130, col: '#b77ae0', perk: 'Lanterns on every tent' },
  { n: 'Citadel', at: 1600, reward: 160, col: '#5ee0d0', perk: 'A beacon on the lookout' },
  { n: 'Haven', at: 2100, reward: 200, col: '#ffc83d', perk: 'Gold lights and a gold flag' },
];
export const RANK_MAX = RANKS.length - 1;
export const REP = { extract: [8, 20, 32], fail: [0, -8, -12], saved: 4, outpost: 6, firstClear: 25, dealer: 10 };

export function rankIndex(rep) { let i = 0; RANKS.forEach((r, k) => { if ((rep | 0) >= r.at) i = k; }); return i; }
export const rankOf = (rep) => RANKS[rankIndex(rep)];
export function rankProgress(rep) {
  const i = rankIndex(rep), cur = RANKS[i], nx = RANKS[i + 1];
  return nx ? { i, cur, next: nx, k: ((rep | 0) - cur.at) / (nx.at - cur.at), need: nx.at - (rep | 0) } : { i, cur, next: null, k: 1, need: 0 };
}

// Rep for a save made before ranks existed, worked out from what it already has, so nobody starts from nothing.
// The ranks it reaches this way pay no reward (the reward is for climbing), and the save keeps everything it had.
export function repStart(sv) {
  const pris = (sv.prisoners || []).length, deal = (sv.dealers || []).length, fr = (sv.friends || []).length;
  return Math.round(pris * 8 + deal * 15 + fr * 20 + (sv.wins | 0) * 6 + Math.max(0, (sv.chapters | 0) - 1) * 15 + (sv.campaignDone ? 40 : 0));
}
export function ensureRep(sv) {
  if (typeof sv.rep !== 'number' || !isFinite(sv.rep)) { sv.rep = repStart(sv); sv.rankPaid = rankIndex(sv.rep); }
  if (typeof sv.rankPaid !== 'number') sv.rankPaid = rankIndex(sv.rep);
  return sv.rep;
}

// what one raid is worth: { parts: [[label, n]], delta }
export function raidRep({ diff = 1, esc = false, saved = 0, outposts = 0, firstClear = false, dealer = false }) {
  const d = Math.max(0, Math.min(2, diff | 0)), parts = [];
  if (esc) {
    parts.push(['Extracted', REP.extract[d]]);
    if (saved) parts.push([saved === 1 ? '1 person rescued' : `${saved} people rescued`, saved * REP.saved]);
    if (outposts) parts.push([outposts === 1 ? '1 outpost taken' : `${outposts} outposts taken`, outposts * REP.outpost]);
    if (firstClear) parts.push(['First time through', REP.firstClear]);
    if (dealer) parts.push(['Trader rescued', REP.dealer]);
  } else if (REP.fail[d]) parts.push(["Didn't extract", REP.fail[d]]);
  return { parts, delta: parts.reduce((a, [, n]) => a + n, 0) };
}

// add Rep. It never goes below the start of the rank you are in. New ranks pay their scrap once.
export function addRep(sv, delta) {
  ensureRep(sv);
  const before = sv.rep, bi = rankIndex(before), floor = RANKS[bi].at;
  sv.rep = Math.max(floor, Math.round(before + delta));
  const ai = rankIndex(sv.rep), up = [];
  let reward = 0;
  for (let i = (sv.rankPaid | 0) + 1; i <= ai; i++) { up.push(i); reward += RANKS[i].reward; }
  if (ai > (sv.rankPaid | 0)) sv.rankPaid = ai;
  if (reward) sv.scraps = (sv.scraps | 0) + reward;
  return { before, after: sv.rep, delta: sv.rep - before, up, reward, rank: ai };
}
