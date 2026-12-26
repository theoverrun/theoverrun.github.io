// All sound is made in code with WebAudio, so there are no files to download.
let ctx = null, master = null, sfxGain = null, musGain = null, noiseBuf = null;
let musicOn = false, chase = 0, chaseTarget = 0, musicTimer = null, step = 0, theme = 'hq';
const vol = { sfx: 0.8, music: 0.6 };

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) { /* blocked */ } } return; }
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    sfxGain = ctx.createGain(); sfxGain.gain.value = vol.sfx; sfxGain.connect(master);
    musGain = ctx.createGain(); musGain.gain.value = vol.music * 0.35; musGain.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch (e) { ctx = null; noiseBuf = null; master = null; sfxGain = null; musGain = null; }
}

// v2.35: no sound while the game is in a hidden tab (music kept playing, and stuttered, when you switched tabs)
if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', () => { try { if (!ctx) return; if (document.hidden) { if (ctx.state === 'running') ctx.suspend(); } else if (ctx.state === 'suspended') ctx.resume(); } catch (e) { /* no audio */ } });

export function setVolumes(sfx, music) {
  const clamp01 = (v, d) => (typeof v === 'number' && isFinite(v) ? Math.max(0, Math.min(1, v)) : d);
  vol.sfx = clamp01(sfx, 0.8); vol.music = clamp01(music, 0.6);
  if (sfxGain) sfxGain.gain.value = vol.sfx;
  if (musGain) musGain.gain.value = vol.music * 0.35;
}

function tone(freq, dur, type = 'square', v = 0.2, slide = 0, delay = 0, dest = sfxGain) {
  if (!ctx || !dest) return;
  try {
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(Math.max(20, freq || 0), t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, (freq || 0) + slide), t + dur);
    g.gain.setValueAtTime(Math.max(0.0001, v), t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.02);
  } catch (e) { /* audio node error */ }
}
function noise(dur, v = 0.3, freq = 1200, q = 1, delay = 0, type = 'lowpass', dest = sfxGain) {
  if (!ctx || !dest || !noiseBuf) return;
  try {
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(Math.max(0.0001, v), t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(f); f.connect(g); g.connect(dest); s.start(t); s.stop(t + dur + 0.02);
  } catch (e) { /* audio node error */ }
}

const last = {};
export function sfx(name, spatial = 1) {
  if (!ctx || spatial <= 0.02) return;
  const now = performance.now();
  if (last[name] && now - last[name] < 35) return;
  last[name] = now;
  const v = Math.min(1, spatial);
  switch (name) {
    case 'jump': tone(300, 0.12, 'square', 0.08 * v, 300); break;
    case 'djump': tone(420, 0.14, 'triangle', 0.12 * v, 500); break;
    case 'land': noise(0.06, 0.08 * v, 400); break;
    case 'dash': noise(0.18, 0.2 * v, 2500, 0.7, 0, 'bandpass'); tone(200, 0.15, 'sawtooth', 0.05 * v, 200); break;
    case 'walljump': tone(250, 0.1, 'square', 0.08 * v, 250); noise(0.05, 0.1 * v, 900); break;
    case 'swing': noise(0.12, 0.18 * v, 3000, 2, 0, 'bandpass'); break;
    case 'hit': tone(160, 0.12, 'square', 0.18 * v, -80); noise(0.08, 0.2 * v, 1500); break;
    case 'clink': tone(1200, 0.08, 'triangle', 0.15 * v, 400); tone(1800, 0.1, 'triangle', 0.1 * v, 0, 0.04); break;
    case 'pop': tone(700, 0.06, 'square', 0.14 * v, -400); noise(0.04, 0.15 * v, 4000); break;
    case 'bang': noise(0.25, 0.4 * v, 1800); tone(120, 0.15, 'sawtooth', 0.15 * v, -60); break;
    case 'boom': noise(0.7, 0.6 * v, 500); tone(80, 0.6, 'sine', 0.4 * v, -50); break;
    case 'whirr': tone(90, 0.4, 'sawtooth', 0.05 * v, 20); noise(0.4, 0.05 * v, 600, 4, 0, 'bandpass'); break;
    case 'pickup': tone(587, 0.09, 'triangle', 0.11 * v); tone(880, 0.14, 'triangle', 0.09 * v, 0, 0.07); break;
    case 'scrap': tone(1400, 0.05, 'triangle', 0.06 * v); break;
    case 'page': [440, 523, 659, 880].forEach((f, i) => tone(f, 0.3, 'sine', 0.1 * v, 0, i * 0.1)); break;
    case 'door': tone(110, 0.3, 'square', 0.1 * v, 60); noise(0.3, 0.1 * v, 600); break;
    case 'deposit': [294, 440, 587].forEach((f, i) => tone(f, 0.2, 'triangle', 0.11 * v, 0, i * 0.08)); break;
    case 'deny': tone(160, 0.18, 'square', 0.1 * v); tone(120, 0.2, 'square', 0.1 * v, 0, 0.1); break;
    case 'hurt': tone(400, 0.25, 'sawtooth', 0.18 * v, -300); break;
    case 'caught': tone(300, 0.6, 'sawtooth', 0.25, -250); noise(0.4, 0.3, 900); tone(80, 0.8, 'square', 0.15, -30, 0.1); break;
    case 'revive': [440, 554, 659, 880].forEach((f, i) => tone(f, 0.12, 'triangle', 0.12, 0, i * 0.06)); break;
    case 'heal': tone(500, 0.1, 'sine', 0.12, 300); tone(800, 0.12, 'sine', 0.1, 200, 0.08); break;
    case 'beep': tone(880, 0.06, 'square', 0.08); break;
    case 'granted': tone(660, 0.1, 'square', 0.1); tone(990, 0.2, 'square', 0.1, 0, 0.1); break;
    case 'alarm': tone(520, 0.6, 'sawtooth', 0.09, -140); tone(520, 0.6, 'sawtooth', 0.09, -140, 0.7); tone(65, 1.2, 'sine', 0.2, -10); break;
    case 'radio': noise(0.5, 0.12, 2200, 3, 0, 'bandpass'); tone(880, 0.07, 'square', 0.05, 0, 0.1); tone(660, 0.07, 'square', 0.05, 0, 0.25); tone(880, 0.07, 'square', 0.05, 0, 0.4); break;
    case 'rattle': [0, 0.07, 0.14, 0.21].forEach((d) => { noise(0.05, 0.14 * v, 3200, 2, d, 'bandpass'); tone(1300 + Math.random() * 300, 0.03, 'square', 0.04 * v, 0, d); }); break;
    case 'toss': noise(0.1, 0.1 * v, 2400, 1.5, 0, 'bandpass'); break;
    case 'clatter': [0, 0.05, 0.12].forEach((d) => tone(1800 + Math.random() * 900, 0.05, 'triangle', 0.09 * v, -300, d)); noise(0.12, 0.12 * v, 3500); break;
    case 'escape': [220, 262, 330, 440, 523].forEach((f, i) => tone(f, 0.5, 'triangle', 0.1, 0, i * 0.14)); break;
    case 'spray': [0, 0.09, 0.2].forEach((t) => noise(0.12, 0.16 * v, 5200, 1.2, t, 'highpass')); break;
    case 'ability': [294, 349, 440, 587, 698, 880].forEach((f, i) => tone(f, 0.45, 'sine', 0.11, 0, i * 0.11)); break;
    case 'lose': [392, 330, 262, 196].forEach((f, i) => tone(f, 0.3, 'triangle', 0.12, 0, i * 0.2)); break;
    case 'grapple': tone(900, 0.15, 'sine', 0.08 * v, -500); noise(0.1, 0.1 * v, 2000); break;
    case 'click': tone(1000, 0.03, 'square', 0.05); break;
    case 'hide': noise(0.15, 0.12, 700); break;
    case 'crate': noise(0.2, 0.3 * v, 900); tone(180, 0.1, 'square', 0.1 * v, -60); break;
    case 'vroom': tone(80, 1.2, 'sawtooth', 0.15, 120); noise(1.0, 0.12, 400); break;
    case 'heartbeat': tone(60, 0.12, 'sine', 0.35 * v); tone(55, 0.12, 'sine', 0.3 * v, 0, 0.18); break;
    case 'emote': tone(600, 0.08, 'triangle', 0.08); break;
    // v2: grade cards and gadgets
    case 'swingHeavy': noise(0.16, 0.22 * v, 1600, 1.6, 0, 'bandpass'); tone(120, 0.1, 'sine', 0.08 * v, -40); break;
    case 'parry': tone(1568, 0.09, 'triangle', 0.16 * v); tone(2093, 0.16, 'triangle', 0.13 * v, 0, 0.05); noise(0.05, 0.12 * v, 6000); break;
    case 'gradeEx': [784, 988, 1319].forEach((f, i) => tone(f, 0.11, 'triangle', 0.09, 0, i * 0.045)); break;
    case 'gradeOk': tone(660, 0.08, 'triangle', 0.08); tone(784, 0.1, 'triangle', 0.07, 0, 0.05); break;
    case 'gradeBad': tone(330, 0.12, 'triangle', 0.08, -60); break;
    case 'smoke': noise(0.9, 0.22 * v, 700, 0.6); break;
    case 'flash': tone(2400, 0.05, 'square', 0.12 * v); noise(0.35, 0.35 * v, 5000); break;
    case 'uiOpen': tone(520, 0.05, 'triangle', 0.05); tone(780, 0.07, 'triangle', 0.045, 0, 0.035); break;
    case 'uiClose': tone(620, 0.05, 'triangle', 0.04); tone(440, 0.06, 'triangle', 0.035, 0, 0.03); break;
    case 'uiHover': tone(1400, 0.018, 'sine', 0.018); break;
    case 'buy': [660, 880, 1175, 1568].forEach((f, i) => tone(f, 0.1, 'triangle', 0.08, 0, i * 0.05)); break;
    default: break;
  }
}

// ---------- music: slow, sad, end-of-the-world ambience ----------
// Detuned pads through a dark filter and a long reverb, a low drone, sparse bell notes in a minor
// key, wind, and in raids a slow heartbeat pulse. When the Enforcer chases you a low ostinato and
// a ticking clock fade in. All made in code; nothing to download.
const THEMES = {
  // D minor, Bb, F, C (i VI III VII): sad and wide
  hq: { bpm: 54, chords: [[50, 57, 62, 65], [46, 53, 58, 62], [41, 53, 57, 60], [48, 55, 60, 64]], scale: [62, 65, 67, 69, 72, 74, 77], bell: 0.32, pulse: 0 },
  // A minor, F, D minor, E: darker, with a pull back to the start
  round: { bpm: 60, chords: [[45, 52, 57, 60], [41, 48, 53, 57], [38, 50, 53, 57], [40, 47, 52, 56]], scale: [57, 60, 62, 64, 67, 69, 72], bell: 0.22, pulse: 1 },
};
let verb = null, padBus = null;
function musicBus() {
  if (padBus) return padBus;
  if (!ctx || !musGain) return null;
  padBus = ctx.createGain(); padBus.gain.value = 1;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400; lp.Q.value = 0.4;
  padBus.connect(lp); lp.connect(musGain);
  try {
    verb = ctx.createConvolver();
    const len = Math.floor(ctx.sampleRate * 3.2), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    verb.buffer = ir;
    const wet = ctx.createGain(); wet.gain.value = 0.55;
    lp.connect(verb); verb.connect(wet); wet.connect(musGain);
  } catch (e) { verb = null; }
  return padBus;
}
// one soft voice: slow attack and release, two detuned oscillators
function pad(freq, dur, v, delay, type = 'sawtooth') {
  if (!ctx) return;
  const bus = musicBus(); if (!bus) return;
  try {
    const t = ctx.currentTime + delay;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + Math.min(2.2, dur * 0.35));
    g.gain.setValueAtTime(v, t + dur * 0.7); g.gain.linearRampToValueAtTime(0.0001, t + dur + 1.2);
    g.connect(bus);
    for (const dt of [-6, 6]) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq; o.detune.value = dt; o.connect(g); o.start(t); o.stop(t + dur + 1.3); }
  } catch (e) { /* audio */ }
}
function bell(freq, v, delay) {
  if (!ctx) return;
  const bus = musicBus(); if (!bus) return;
  try {
    const t = ctx.currentTime + delay;
    for (const [m, a, d] of [[1, 1, 2.6], [2.76, 0.35, 1.2], [5.4, 0.12, 0.6]]) {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = freq * m;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v * a, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g); g.connect(bus); o.start(t); o.stop(t + d + 0.05);
    }
  } catch (e) { /* audio */ }
}
function wind(dur, v, delay) {
  if (!ctx || !musGain || !noiseBuf) return;
  try {
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.8; f.frequency.setValueAtTime(300, t); f.frequency.linearRampToValueAtTime(700 + Math.random() * 500, t + dur * 0.5); f.frequency.linearRampToValueAtTime(260, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + dur * 0.4); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(musGain); s.start(t); s.stop(t + dur + 0.1);
  } catch (e) { /* audio */ }
}
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
export function setMusic(name) { theme = name; }
export function setChase(v) { chaseTarget = v; }
export function startMusic() {
  if (!ctx || musicOn) return;
  musicOn = true;
  let next = ctx.currentTime + 0.1;
  const tick = () => {
    if (!musicOn || !ctx) return;
    if (ctx.state === 'closed') { musicOn = false; return; }
    const th = THEMES[theme] || THEMES.hq;
    chase += (chaseTarget - chase) * 0.15;
    const beat = 60 / (th.bpm + chase * 36);
    try {
      while (next < ctx.currentTime + 0.3) {
        const delay = Math.max(0, next - ctx.currentTime);
        const bar = Math.floor(step / 8), b = step % 8, ch = th.chords[bar % th.chords.length];
        if (b === 0) {
          const len = beat * 8;
          ch.forEach((m, k) => pad(mtof(m), len, k === 0 ? 0.05 : 0.032, delay, k === 0 ? 'triangle' : 'sawtooth'));
          tone(mtof(ch[0] - 12), len * 0.95, 'sine', 0.16, 0, delay, musGain); // sub drone
          if (bar % 2 === 0) wind(len * 1.4, 0.05 + chase * 0.03, delay);
        }
        if (chase < 0.55 && b % 2 === 1 && Math.random() < th.bell) bell(mtof(th.scale[Math.floor(Math.random() * th.scale.length)]), 0.07, delay);
        if (th.pulse && chase < 0.5 && (b === 0 || b === 4)) { tone(52, 0.18, 'sine', 0.2, -8, delay, musGain); tone(48, 0.16, 'sine', 0.15, -6, delay + 0.2, musGain); }
        if (chase > 0.25) {
          // chase: low pulsing ostinato on the root and a ticking clock
          for (let q = 0; q < 4; q++) {
            const d2 = delay + q * beat / 4;
            tone(mtof(ch[0] - 12 + (q === 3 ? 1 : 0)), beat / 4 * 0.8, 'sawtooth', 0.07 * chase, 0, d2, musGain);
            noise(0.025, 0.05 * chase, 7000, 1, d2, 'highpass', musGain);
          }
          if (b % 4 === 0) noise(0.3, 0.16 * chase, 140, 1, delay, 'lowpass', musGain);
        }
        next += beat; step++;
      }
    } catch (e) { /* keep music loop alive */ }
    musicTimer = setTimeout(tick, 80);
  };
  tick();
}
export function stopMusic() { musicOn = false; if (musicTimer) clearTimeout(musicTimer); }
