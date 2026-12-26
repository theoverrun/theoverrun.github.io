// Keyboard, touch and gamepad input merged into one state per frame.
const KEYMAP = {
  left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'],
  // v2.12: number keys 1 to 5 use the hotbar slots (carried part, weapon, sidearm, gadget, scrap); emotes moved to B
  jump: ['Space', 'KeyW', 'ArrowUp', 'KeyZ'], attack: ['KeyJ', 'KeyX', 'Digit2'], dash: ['ShiftLeft', 'ShiftRight', 'KeyL', 'KeyC'],
  grapple: ['KeyF', 'KeyI'], grenade: ['KeyG', 'KeyK', 'Digit4'], use: ['KeyE', 'Enter'], drop: ['KeyQ', 'Digit1'], map: ['Tab'], inv: ['KeyM'],
  pause: ['Escape', 'KeyP'], shoot: ['KeyH', 'KeyU', 'Digit3'], toss: ['KeyT', 'KeyO', 'Digit5'], emote: ['KeyB'], ping: ['KeyV', 'KeyN'],
  e1: [], e2: [], e3: [], e4: [], e5: [], e6: [], e7: [], e8: [], e9: [], e10: [], e11: [], e12: [],
};
const ACTIONS = Object.keys(KEYMAP);

export class Input {
  constructor() {
    this.keys = new Set();
    // v2.12: a key pressed and let go between two frames still counts once (quick taps on slow machines)
    this.tapped = new Set();
    this.touchTap = {};
    this.mouseTap = false;
    this.touch = {}; // action -> bool
    this.mouse = { down: false, pressed: false, x: 0, y: 0, right: false };
    this.prev = {};
    this.state = {};
    this.enabled = true;
    this.stick = { x: 0, y: 0 };
    this.usingTouch = false;
    this.listeners = [];
    this.typing = () => false;
    this.tabUI = () => false;
  }
  attach(target = window) {
    const kd = (e) => {
      if (this.typing()) return;
      // overnight: Space and Enter on a focused button in the menus or dialogs belong to that button (the game used to swallow Space)
      const t = e.target;
      if ((e.code === 'Space' || e.code === 'Enter') && t && t.closest && t.closest('#screen button, .modal button, .cutscene button, .convo button, .tutbar button, #updnudge button')) return;
      // v2.51: in menus and dialogs Tab moves focus as usual; only play uses it for the map
      if (e.code === 'Tab' && this.tabUI()) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      if (!e.repeat) this.tapped.add(e.code);
      this.keys.add(e.code);
      this.usingTouch = false;
    };
    const ku = (e) => { this.keys.delete(e.code); };
    // overnight: losing focus also lets go of the mouse buttons and drops queued taps, so attack and shoot never stay stuck down
    const blur = () => { this.keys.clear(); this.touch = {}; this.touchTap = {}; this.tapped.clear(); this.mouseTap = false; this.mouse.down = false; this.mouse.right = false; this.stick.x = this.stick.y = 0; this.prev = {}; this.state = {}; this.pressed = {}; };
    target.addEventListener('keydown', kd);
    target.addEventListener('keyup', ku);
    target.addEventListener('blur', blur);
    this.listeners.push(['keydown', kd], ['keyup', ku], ['blur', blur]);
  }
  bindCanvas(canvas) {
    canvas.addEventListener('mousedown', (e) => { if (e.button === 0) { this.mouse.down = true; this.mouseTap = true; } if (e.button === 2) this.mouse.right = true; });
    window.addEventListener('mouseup', (e) => { if (e.button === 0) this.mouse.down = false; if (e.button === 2) this.mouse.right = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  setTouch(action, v) { this.touch[action] = v; if (v) { this.usingTouch = true; this.touchTap[action] = true; } }
  poll() {
    const s = {};
    for (const a of ACTIONS) s[a] = KEYMAP[a].some((k) => this.keys.has(k) || this.tapped.has(k)) || !!this.touch[a] || !!this.touchTap[a];
    this.tapped.clear(); this.touchTap = {};
    // mouse: left = attack, right = shoot
    if (this.mouse.down || this.mouseTap) s.attack = true;
    this.mouseTap = false;
    if (this.mouse.right) s.shoot = true;
    // touch stick
    if (this.stick.x < -0.35) s.left = true;
    if (this.stick.x > 0.35) s.right = true;
    if (this.stick.y > 0.6) s.down = true;
    if (this.stick.y < -0.6) s.up = true;
    // gamepad
    try {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (const p of pads) {
        if (!p) continue;
        const ax = p.axes[0] || 0, ay = p.axes[1] || 0;
        const b = (i) => !!(p.buttons[i] && p.buttons[i].pressed);
        if (ax < -0.4 || b(14)) s.left = true;
        if (ax > 0.4 || b(15)) s.right = true;
        if (ay > 0.6 || b(13)) s.down = true;
        if (ay < -0.6 || b(12)) s.up = true;
        if (b(0)) s.jump = true;
        if (b(2)) s.attack = true;
        if (b(1)) s.dash = true;
        if (b(3)) s.use = true;
        if (b(4)) s.grapple = true;
        if (b(5)) s.grenade = true;
        if (b(7)) s.shoot = true;
        if (b(6)) s.drop = true;
        if (b(8)) s.map = true;
        if (b(9)) s.pause = true;
        if (b(10) || b(11)) s.toss = true;
      }
    } catch (e) { /* no gamepad API */ }
    if (!this.enabled) for (const a of ACTIONS) s[a] = false;
    const pressed = {};
    for (const a of ACTIONS) pressed[a] = s[a] && !this.prev[a];
    this.prev = s;
    this.state = s;
    this.pressed = pressed;
    return { held: s, pressed };
  }
  clear() { this.keys.clear(); this.tapped.clear(); this.touchTap = {}; this.mouseTap = false; this.touch = {}; this.mouse.down = false; this.mouse.right = false; this.stick.x = this.stick.y = 0; this.prev = {}; }
}

// On-screen touch controls. Built once; shown when the device has touch.
export function buildTouchUI(root, input) {
  const wrap = document.createElement('div');
  wrap.id = 'touch';
  wrap.innerHTML = `
    <div class="stick" id="t-stick"><div class="knob"></div></div>
    <div class="tbtns">
      <button data-a="jump" class="tb big">Jump</button>
      <button data-a="attack" class="tb big">Hit</button>
      <button data-a="dash" class="tb" id="tb-dash">Dash</button>
      <button data-a="use" class="tb">Use</button>
      <button data-a="shoot" class="tb" id="tb-shoot">Shoot</button>
      <button data-a="grenade" class="tb" id="tb-gren">Gadget</button>
      <button data-a="grapple" class="tb" id="tb-rope">Rope</button>
      <button data-a="toss" class="tb" id="tb-toss">Throw</button>
      <button data-a="drop" class="tb small">Drop</button>
    </div>
    <div class="ttop">
      <button data-a="map" class="tb small">Map</button>
      <button data-a="inv" class="tb small">Bag</button>
      <button data-a="pause" class="tb small">II</button>
      <button id="tb-emote" class="tb small">:)</button>
      <button data-a="ping" class="tb small">Ping</button>
    </div>`;
  root.appendChild(wrap);
  for (const btn of wrap.querySelectorAll('button[data-a]')) {
    const a = btn.dataset.a;
    const on = (e) => { e.preventDefault(); input.setTouch(a, true); btn.classList.add('on'); };
    const off = (e) => { if (e.cancelable) e.preventDefault(); input.setTouch(a, false); btn.classList.remove('on'); };
    btn.addEventListener('touchstart', on, { passive: false });
    btn.addEventListener('touchend', off, { passive: false });
    btn.addEventListener('touchcancel', off, { passive: false });
    btn.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') on(e); });
    btn.addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse') off(e); });
    btn.addEventListener('pointercancel', off);
    btn.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && btn.classList.contains('on')) off(e); });
  }
  const stick = wrap.querySelector('#t-stick'), knob = stick.querySelector('.knob');
  let sid = null, cx = 0, cy = 0;
  const move = (t) => {
    const dx = t.clientX - cx, dy = t.clientY - cy, r = 46;
    const d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / r);
    input.stick.x = (dx / d) * k; input.stick.y = (dy / d) * k;
    knob.style.transform = `translate(${input.stick.x * r}px, ${input.stick.y * r}px)`;
  };
  stick.addEventListener('touchstart', (e) => {
    e.preventDefault(); const t = e.changedTouches[0]; sid = t.identifier;
    const r = stick.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; move(t); input.usingTouch = true;
  }, { passive: false });
  stick.addEventListener('touchmove', (e) => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === sid) move(t); }, { passive: false });
  const end = (e) => { for (const t of e.changedTouches) if (t.identifier === sid) { sid = null; input.stick.x = input.stick.y = 0; knob.style.transform = ''; } };
  stick.addEventListener('touchend', end); stick.addEventListener('touchcancel', end);
  return wrap;
}
