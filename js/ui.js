// The Overrun — menus and panels (DOM over the canvas): title, What's New, main menu, wardrobe,
// comic pages, settings, controls, pause, keypad, notes, results and connection messages.
import { GUIDE, GOAL, guideText } from './guide.js';
import { VERSION, VERSION_LABEL, UPDATE_LOG, DIFFS } from './config.js';
import { COSMETICS, save, resetSave, charDef, storyLook, charUnlocked, freeOpen } from './save.js';
import { CHAPTERS, ABILITIES, PAGES, FREE_ROAM } from './chapters.js';
import { drawFigure, SKINS } from './figure.js';
import { setVolumes, sfx } from './audio.js';
import { nameProblem } from './util.js';
import { normalCase } from './textcase.js';
import { KIT, KIT_MAX, KIT_SLOTS, kitItem, kitOwned, rarityOf, LOOT_COUNT, stashCap, stashUsed, stashFull, scrapItem, SALVAGE, STASH_PACKS_MAX, bagSize } from './kit.js';
import { icon, paintKit, paintChapter } from './icons.js';
import { drawRun, drawTitleScene, playCutscene, SCENE_NAMES, SCENES } from './cutscene.js';
import { DECOR, drawDecor } from './decor.js';
import { onlineCount } from './presence.js';
import { DEALERS, DECOR_DEALER, dealerById, dealerStock, restockIn } from './dealers.js';
import { campDiscount, campLevel, campValue, CAMP_LEVELS } from './game.js';
import { RANKS, REP, rankIndex, rankProgress, ensureRep } from './ranks.js';
const SCENE_HAS = (k) => SCENES.includes(k);

const $ = (sel, root = document) => root.querySelector(sel);
const kitTotal = () => KIT_SLOTS.reduce((n, [sl]) => n + KIT[sl].length, 0);
let dlgN = 0; // overnight: unique ids so every dialog heading can name its dialog
const kitCount = (sv) => KIT_SLOTS.reduce((n, [sl]) => n + KIT[sl].filter((it) => kitOwned(sv, sl, it.id)).length, 0);
// v2.4: a progress strip under the name: campaign chapters, then Free Roam level and XP
function progressCard(sv) {
  const done = sv.campaignDone;
  const L = sv.level || 1, need = Math.round(100 * Math.pow(L, 1.4)), xp = sv.xp || 0;
  const k = done ? Math.min(1, xp / need) : Math.min(1, (Math.min(4, sv.chapters) - 1 + (sv.campaignDone ? 1 : 0)) / 4);
  return el('div', { class: 'progcard' }, [
    el('div', { class: 'prow' }, [el('b', { text: done ? `Level ${L}` : 'Campaign' }), el('span', { text: done ? `${xp} / ${need} XP` : `Chapter ${Math.min(4, sv.chapters)} of 4` })]),
    el('div', { class: 'pbar' }, [el('i', { style: `width:${Math.round(Math.max(0.04, k) * 100)}%` })]),
  ]);
}
function rankOf(sv) {
  const stars = Object.values(sv.stars || {}).reduce((a, b) => a + b, 0);
  return stars >= 12 ? 'Legend' : sv.chapters >= 4 ? 'Raider' : sv.chapters >= 3 ? 'Runner' : sv.chapters >= 2 ? 'Scavenger' : 'Rookie';
}
// v2.39: camp ranks. A small tag with the rank's colour and name, and the home page badge that opens the rank road
function rankTag(i) { const r = RANKS[Math.max(0, Math.min(RANKS.length - 1, i | 0))]; return el('span', { class: 'ranktag', style: `--rk:${r.col}` }, [el('i'), r.n]); }
function rankBadge(sv, open) {
  const P = rankProgress(ensureRep(sv));
  return el('button', { class: 'rankbadge', type: 'button', style: `--rk:${P.cur.col}`, 'aria-label': `Camp rank: ${P.cur.n}. Open the rank road`, onclick: open }, [
    el('i', { class: 'rkgem' }),
    el('span', { class: 'rkt' }, [el('b', { text: P.cur.n }), el('small', { text: P.next ? `${sv.rep} Rep · ${P.need} to ${P.next.n}` : `${sv.rep} Rep · top rank` })]),
    el('span', { class: 'rkbar' }, [el('i', { style: `width:${Math.round(Math.max(0.03, P.k) * 100)}%` })]),
  ]);
}
function el(tag, attrs = {}, kids = []) {
  const e = document.createElement(tag);
  for (const k in attrs) {
    if (k === 'class') e.className = attrs[k];
    else if (k === 'text') e.textContent = normalCase(attrs[k]);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), attrs[k]);
    else e.setAttribute(k, attrs[k]);
  }
  for (const c of [].concat(kids)) if (c != null) e.appendChild(typeof c === 'string' ? document.createTextNode(normalCase(c)) : c);
  return e;
}
const btn = (label, fn, cls = '') => {
  const b = el('button', { class: 'btn ' + cls, type: 'button', text: label, onclick: (e) => { e.preventDefault(); sfx('click'); fn(); } });
  b.addEventListener('pointerenter', () => sfx('uiHover'));
  return b;
};
// a big chunky menu button: icon, title and a small line under it
const bigBtn = (ic, label, sub, fn, cls = '') => {
  const b = el('button', { class: 'btn big ' + cls, type: 'button', onclick: (e) => { e.preventDefault(); sfx('click'); fn(); } }, [icon(ic), el('span', { class: 'bt' }, [el('b', { text: label }), sub ? el('small', { text: sub }) : null])]);
  b.addEventListener('pointerenter', () => sfx('uiHover'));
  return b;
};
// a square dock tile with an icon and a label under it
const tile = (ic, label, fn, cls = '') => {
  const b = el('button', { class: 'tile ' + cls, type: 'button', 'aria-label': label, onclick: (e) => { e.preventDefault(); sfx('click'); fn(); } }, [el('span', { class: 'tface' }, [icon(ic)]), el('span', { class: 'tl', text: label })]);
  b.addEventListener('pointerenter', () => sfx('uiHover'));
  return b;
};

const verCmp = (a, b) => { const x = String(a).split('.').map(Number), y = String(b || '0').split('.').map(Number); for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; };
const updFmt = (iso) => { if (!iso) return 'Earlier'; const dt = new Date(iso + 'T12:00:00'); const same = dt.toDateString() === new Date().toDateString(); return same ? 'Today' : dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }); };
function updCard(u, latest) {
  const head = u.items.slice(0, 3), more = u.items.slice(3), li = (x) => el('li', { text: x });
  const card = el('div', { class: 'upd' + (latest ? ' new' : '') }, [
    el('div', { class: 'updh' }, [el('b', { text: u.title }), el('span', { class: 'updv' }, [latest ? el('em', { text: 'New' }) : null, document.createTextNode('v' + u.version.replace(/\.0$/, ''))].filter(Boolean))]),
    el('ul', {}, head.map(li)),
  ]);
  if (more.length) card.appendChild(el('details', {}, [el('summary', { text: `Show ${more.length} more` }), el('ul', {}, more.map(li))]));
  card.dataset.q = (u.title + ' ' + u.items.join(' ') + ' v' + u.version).toLowerCase();
  return card;
}
function updRows(list) {
  const groups = [];
  for (const u of list) { const g = groups[groups.length - 1]; if (g && g.d === u.date) g.items.push(u); else groups.push({ d: u.date, items: [u] }); }
  return groups.map((g) => el('section', { class: 'updday' }, [
    el('h4', { class: 'upddate' }, [el('span', { text: updFmt(g.d) }), el('small', { text: g.items.length > 1 ? g.items.length + ' updates' : '1 update' })]),
    ...g.items.map((u) => updCard(u, u.version === VERSION)),
  ]));
}

export class UI {
  constructor(root, app) {
    this.root = root; // #ui
    this.app = app; // { sv, startSolo, quickPlay, createRoom, joinRoom, leave, game() }
    this.sv = app.sv;
    this.stack = []; // open modal panels
    this.screen = null; // 'title' | 'menu' | null (in game)
    this.chip = el('div', { class: 'chip hidden', id: 'roomchip' });
    root.appendChild(this.chip);
    this.typing = false;
    this.bindFocus();
  }

  // ------------------------------------------------------------ helpers
  get game() { return this.app.game(); }
  invOpen() { const w = this.stack[this.stack.length - 1]; return !!(w && w.querySelector('.panel.inv')); }
  modalOpen() { return this.stack.length > 0 || this.screen !== null || !!this.csOn; }
  // v2.51: keyboard focus for dialogs. Tab stays inside the top dialog, focus moves in when one opens,
  // and closing a dialog gives focus back to the control that opened it.
  focusables(w) {
    return [...w.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
      .filter((e) => !e.disabled && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden');
  }
  focusIn(w) {
    const box = w.querySelector('.panel') || w;
    if (!box.hasAttribute('tabindex')) box.setAttribute('tabindex', '-1');
    if (!box.style.outline) box.style.outline = 'none';
    try { box.focus({ preventScroll: true }); } catch (e) { try { box.focus(); } catch (e2) { /* old browser */ } }
  }
  restoreFocus(w) {
    const back = w._back; if (!back) return;
    const top = this.stack[this.stack.length - 1];
    const alive = (el) => !!(el && el.isConnected && el.getClientRects().length > 0);
    if (top) {
      if (alive(back.el) && top.contains(back.el)) { try { back.el.focus({ preventScroll: true }); } catch (e) { /* ok */ } }
      else if (alive(back.fallback) && top.contains(back.fallback)) { try { back.fallback.focus({ preventScroll: true }); } catch (e) { /* ok */ } }
      else if (!top.contains(document.activeElement)) this.focusIn(top);
      return;
    }
    const el = alive(back.el) ? back.el : (alive(back.fallback) ? back.fallback : null);
    if (el) { try { el.focus({ preventScroll: true }); } catch (e) { /* ok */ } }
  }
  bindFocus() {
    this._press = null;
    // v2.51: remember which control was pressed, so dialogs return focus to it even where a click does not focus a button
    document.addEventListener('pointerdown', (e) => {
      const c = e.target && e.target.closest ? e.target.closest('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])') : null;
      this._press = c ? { el: c, t: performance.now() } : null;
    }, true);
    document.addEventListener('click', () => {
      setTimeout(() => {
        const top = this.stack[this.stack.length - 1];
        if (top && !top.contains(document.activeElement)) this.focusIn(top);
      }, 0);
    }, true);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') this._press = null;
      if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return;
      const top = this.stack[this.stack.length - 1];
      if (!top) return;
      const f = this.focusables(top);
      const a = document.activeElement;
      if (!top.contains(a)) { e.preventDefault(); (f[0] || top).focus(); return; }
      if (!f.length) { e.preventDefault(); return; }
      const i = f.indexOf(a);
      if (e.shiftKey) { if (i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } }
      else if (i === -1 || i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    }, true);
    document.addEventListener('focusin', (e) => {
      const top = this.stack[this.stack.length - 1];
      if (!top || top.contains(e.target)) return;
      this.focusIn(top);
    });
  }
  panel(title, cls = '', onX = null) {
    // v2.12: the big menus are full pages with a Back button (like a game's menu pages), small asks stay pop-ups
    const page = /\b(story|guide|wardrobe|inv|pages|settings|controls|chapters)\b/.test(cls);
    // overnight: dialogs say they are modal and take their name from their heading (or from aria-label set by the caller)
    const box = el('div', { class: 'panel ' + cls + (page ? ' fullpage' : ''), role: 'dialog', 'aria-modal': 'true' });
    const hid = title ? 'dlgtitle' + (++dlgN) : '';
    if (hid) box.setAttribute('aria-labelledby', hid);
    if (page) {
      const back = el('button', { class: 'pback', type: 'button', 'aria-label': 'Back', onclick: (e) => { e.preventDefault(); sfx('uiClose'); (onX || (() => this.close()))(); } }, [el('span', { text: '‹' }), el('b', { text: 'Back' })]);
      const h2 = el('h2', { text: title || '' }); if (hid) h2.id = hid;
      box.appendChild(el('div', { class: 'phead pagehead' }, [back, h2, el('span', { class: 'pagekey', text: 'Esc' })]));
    } else {
      if (title) box.appendChild(el('div', { class: 'phead' }, [el('h2', { text: title, id: hid })]));
      if (onX) {
        const x = el('button', { class: 'px', type: 'button', 'aria-label': 'Close', onclick: (e) => { e.preventDefault(); sfx('uiClose'); onX(); } }, [icon('close')]);
        box.appendChild(x);
      }
    }
    // v2.36: pages opened from the home screen keep the rail of tabs on their left
    const tabOf = { trade: 'Traders', inv: 'Inventory', wardrobe: 'Wardrobe', pages: 'Comics', story: 'Story', guide: 'Guide', controls: 'Controls', settings: 'Settings' };
    const tabK = Object.keys(tabOf).find((k) => new RegExp('\\b' + k + '\\b').test(cls));
    const withRail = page && this.screen === 'menu' && !(this.game && this.game.scene === 'round');
    let from = document.activeElement;
    if (this._press && this._press.el && this._press.el.isConnected && this._press.el.getClientRects().length && performance.now() - this._press.t < 700) from = this._press.el;
    const host = from && from.closest ? from.closest('.modal') : null;
    const wrap = el('div', { class: 'modal' + (page ? ' pagemode' : '') + (withRail ? ' withrail' : '') }, withRail ? [this.rail(tabK ? tabOf[tabK] : ''), box] : [box]);
    wrap.addEventListener('pointerdown', (e) => { if (e.target === wrap && box.dataset.soft) this.close(); });
    this.root.appendChild(wrap);
    this.stack.push(wrap);
    wrap._back = { el: from && from !== document.body ? from : null, fallback: host && host._back ? host._back.el : null };
    sfx('uiOpen');
    // v2.51: put keyboard focus inside the new dialog, unless the caller already did
    setTimeout(() => {
      if (wrap.isConnected && this.stack[this.stack.length - 1] === wrap && !wrap.contains(document.activeElement)) this.focusIn(wrap);
    }, 70);
    return box;
  }
  // v2.36 Signal: the rail of tabs down the left of the home screen and its pages
  rail(active) {
    const sv = this.sv;
    const go = (fn) => (e) => { e.preventDefault(); sfx('click'); this.closeAll(); fn(); };
    const tabs = [['home', 'Home', () => {}], ['bag', 'Inventory', () => this.inventory()], ['trade', 'Traders', () => this.traders()], ['shirt', 'Wardrobe', () => this.wardrobe()], ['book', 'Comics', () => this.pages()], ['page', 'Story', () => this.story()], ['star', 'Guide', () => this.guide()]];
    const r = el('nav', { class: 'sgrail', 'aria-label': 'Menu' }, [
      el('div', { class: 'sglogo', role: 'img', 'aria-label': 'The Overrun' }, [el('img', { src: 'assets/logo.webp', alt: '', draggable: 'false' })]),
      ...tabs.map(([ic, label, fn]) => {
        const b = el('button', { class: 'sgtab' + (label === active ? ' on' : ''), type: 'button', 'aria-label': label, onclick: go(fn) }, [icon(ic), el('span', { text: label })]);
        if (label === 'Inventory') { const nn = (sv.unseen || []).length; if (nn) b.appendChild(el('i', { class: 'hbadge', text: String(Math.min(99, nn)) })); }
        b.addEventListener('pointerenter', () => sfx('uiHover'));
        return b;
      }),
      el('div', { class: 'sgrfill' }),
      // v2.40: Controls, Settings and the version open as pages of their own, like the tabs above, so the page you
      // were on is closed first and never shows through behind them
      el('button', { class: 'sgtab sgsmall' + (active === 'Controls' ? ' on' : ''), type: 'button', 'aria-label': 'Controls', onclick: go(() => this.controls()) }, [icon('pad'), el('span', { text: 'Controls' })]),
      el('button', { class: 'sgtab sgsmall' + (active === 'Settings' ? ' on' : ''), type: 'button', 'aria-label': 'Settings', onclick: go(() => this.settings()) }, [icon('gear'), el('span', { text: 'Settings' })]),
      el('button', { class: 'sgver ver verbtn', type: 'button', 'aria-label': "What's New", text: VERSION_LABEL, onclick: (e) => { e.preventDefault(); this.closeAll(); sfx('uiOpen'); this.allUpdates(); } }),
    ]);
    return r;
  }
  close() {
    const w = this.stack.pop();
    if (w) w.remove();
    if (this.screen === 'menu' && this._pills) this._pills();
    if (!this.stack.length && this.game) this.game.paused = false;
    if (w) this.restoreFocus(w);
  }
  closeAll() { while (this.stack.length) this.close(); }
  clearScreen() { const s = $('#screen', this.root); if (s) s.remove(); this.screen = null; }
  toast(text) { if (this.game) this.game.toast(text); }
  pageFound(n) { if (this.game) this.game.grade('COMIC PAGE FOUND', `Page ${n} of ${PAGES.length} · read it in Comics`, 'y'); }

  // ------------------------------------------------------------ title + what's new
  showTitle() {
    this.clearScreen();
    this.screen = 'title';
    // loading screen: Sarah, Chloe and Stan run from the Enforcer while the game gets ready,
    // then the title fades in over the same run, and a key or tap fades to the menu
    const run = el('canvas', { width: '960', height: '540', class: 'runcv' });
    const bar = el('div', { class: 'lbar' }, [el('i')]);
    const ltxt = el('p', { class: 'ltxt', text: 'Loading...' });
    const s = el('div', { id: 'screen', class: 'title loading' }, [
      run,
      el('div', { class: 'loader' }, [ltxt, bar]),
      el('h1', { class: 'ttl ttlimg', 'aria-label': 'The Overrun' }, [el('img', { class: 'logoimg', src: 'assets/logo.webp', alt: 'The Overrun', draggable: 'false' })]),
      el('div', { class: 'motto' }, [el('span', { text: 'SCAVENGE' }), el('span', { text: 'SURVIVE' }), el('span', { text: 'EXTRACT' })]),
      el('p', { class: 'press', text: 'Tap or press any key' }),
      el('button', { class: 'ver verbtn', type: 'button', 'aria-label': "What's New", text: `${VERSION_LABEL}: What's new`, onclick: () => { this.closeAll(); sfx('uiOpen'); this.allUpdates(); } }), // v2.46.1: open one panel, never stack two on the title
    ]);
    this.root.appendChild(s);
    const rg = run.getContext('2d');
    let rt = 0, lastT = null, ready = false, fadeAt = -1, readyAt = -1, wantGo = false;
    const MIN = 2.6;
    const fontsReady = (document.fonts && document.fonts.ready) ? document.fonts.ready.catch(() => {}) : Promise.resolve();
    let fontsOk = false; fontsReady.then(() => { fontsOk = true; });
    const LINES = ['Loading...', 'Waking the city...', 'Hiding from the drones...', 'Almost there...'];
    const runTick = (now) => {
      if (!run.isConnected) return;
      const dt = lastT === null ? 0 : Math.min(0.1, (now - lastT) / 1000); lastT = now; rt += dt;
      try {
        // the chase plays while loading, then it fades into the rooftop scene behind the title
        const tk = readyAt < 0 ? 0 : Math.min(1, (rt - readyAt) / 1.2);
        if (tk < 1) drawRun(rg, rt);
        if (tk > 0) { rg.save(); rg.globalAlpha = tk; drawTitleScene(rg, rt); rg.restore(); }
      } catch (e) { rg.fillStyle = '#05030a'; rg.fillRect(0, 0, 960, 540); }
      if (!ready) {
        const k = Math.min(1, rt / MIN) * (fontsOk || rt > 6 ? 1 : 0.9);
        if (bar.firstChild) bar.firstChild.style.width = Math.round(k * 100) + '%';
        ltxt.textContent = wantGo ? 'Starting...' : LINES[Math.min(LINES.length - 1, Math.floor(k * LINES.length))];
        if (k >= 1) { ready = true; readyAt = rt; s.classList.remove('loading'); s.classList.add('ready'); if (wantGo) go(); }
      }
      if (fadeAt >= 0 && rt - fadeAt > 0.5) { fadeAt = -2; if (this.sv.seenVersion !== VERSION) { this.sv.seenVersionPrev = this.sv.seenVersion || ''; this.showMenu(true); } else this.showMenu(false); return; }
      requestAnimationFrame(runTick);
    };
    requestAnimationFrame(runTick);
    // v2.35: a press while it is still loading is kept and used the moment it is ready (it used to be ignored)
    // overnight: clicks and keys meant for the title's own buttons (and Tab, to reach them) no longer count as "press any key"
    const go = (e) => {
      if (!s.isConnected) { window.removeEventListener('keydown', go); s.removeEventListener('pointerup', go); return; }
      const t = e && e.target;
      if (t && t.closest && t.closest('button, a, input, select, textarea')) return;
      // v2.46.1: a panel open over the title (What's new, All Updates) keeps the title up, so keys never skip it behind the panel
      if (this.stack.length) return;
      if (e && e.type === 'keydown' && (e.code === 'Tab' || e.metaKey || e.ctrlKey || e.altKey)) return;
      if (!ready) { wantGo = true; ltxt.textContent = 'Starting...'; try { this.app.unlockAudio(); } catch (er) { /* later */ } return; }
      window.removeEventListener('keydown', go); s.removeEventListener('pointerup', go);
      this.app.unlockAudio();
      sfx('click');
      s.classList.add('fading'); fadeAt = rt;
    };
    setTimeout(() => { window.addEventListener('keydown', go); s.addEventListener('pointerup', go); }, 250);
  }

  // v2.13: What's New works like Hoop Havoc's: a pop-up with everything since you last looked,
  // and a searchable list of every update grouped by day. Overrun colours.
  whatsNew() {
    const prev = this.sv.seenVersionPrev || '';
    const markSeen = () => { this.sv.seenVersion = VERSION; save(); };
    markSeen();
    const fresh = UPDATE_LOG.filter((u) => verCmp(u.version, prev) > 0).slice(0, 4);
    const list = fresh.length && prev ? fresh : [UPDATE_LOG[0]];
    const box = this.panel(`What's new in ${VERSION_LABEL}`, 'news', () => this.close());
    box.dataset.soft = '1';
    box.appendChild(el('div', { class: 'updl' }, updRows(list)));
    box.appendChild(el('div', { class: 'row' }, [btn("Let's Play", () => this.close(), 'primary'), btn('See All Updates', () => { this.close(); this.allUpdates(); })]));
  }
  allUpdates() {
    const box = this.panel('All Updates', 'news allupd', () => this.close());
    box.dataset.soft = '1';
    const q = el('input', { type: 'search', class: 'updq', placeholder: `Search ${UPDATE_LOG.length} updates`, 'aria-label': 'Search updates' });
    const n = el('span', { class: 'updn', 'aria-live': 'polite' });
    const listEl = el('div', { class: 'updl' }, updRows(UPDATE_LOG));
    q.addEventListener('input', () => {
      const t = q.value.trim().toLowerCase(); let c = 0;
      listEl.querySelectorAll('.upd').forEach((u) => { const hit = !t || u.dataset.q.includes(t); u.hidden = !hit; if (hit) c++; if (t && hit) { const d = u.querySelector('details'); if (d) d.open = true; } });
      listEl.querySelectorAll('.updday').forEach((sec) => { sec.hidden = ![...sec.querySelectorAll('.upd')].some((u) => !u.hidden); });
      n.textContent = t ? `${c} match${c === 1 ? '' : 'es'}` : '';
    });
    // v2.51: Escape still closes the dialog while the search box has focus
    q.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
    box.append(el('div', { class: 'updtools' }, [q, n]), listEl, el('div', { class: 'row' }, [btn('Done', () => this.close(), 'primary')]));
  }

  // ------------------------------------------------------------ main menu
  showMenu(news = false) {
    if (this._hqRoom) this._hqRoom.classList.add('hidden');
    this.tutorialBar(false);
    this.clearScreen();
    this.closeAll();
    this.screen = 'menu';
    const sv = this.sv;
    const name = el('input', { id: 'name', maxlength: '14', placeholder: 'Your name', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Your name' });
    name.value = sv.name || '';
    name.addEventListener('focus', () => { this.typing = true; });
    name.addEventListener('blur', () => { this.typing = false; });
    // v2.37: letters and numbers only; a name that passes the check counts as your online name
    name.addEventListener('input', () => { const v = name.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 14); if (v !== name.value) name.value = v; sv.name = v; sv.nameOk = !nameProblem(v); save(); });
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); name.blur(); } });
    const code = el('input', { id: 'code', maxlength: '5', placeholder: 'CODE', autocomplete: 'off', spellcheck: 'false', inputmode: 'text', 'aria-label': 'Room code' });
    code.addEventListener('focus', () => { this.typing = true; });
    code.addEventListener('blur', () => { this.typing = false; });
    code.addEventListener('input', () => { code.value = code.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
    code.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); this.typing = false; code.blur(); if (this.stack.length) this.close(); join(); } else if (e.key === 'Escape' && this.stack.length) { e.stopPropagation(); this.close(); code.blur(); } });
    const status = el('p', { class: 'status', id: 'netstatus' });
    const busy = (t) => { status.textContent = t; s.classList.toggle('busy', !!t); };
    const need = () => { if (!name.value.trim()) { sv.name = 'Survivor' + Math.floor(Math.random() * 90 + 10); name.value = sv.name; save(); } };
    const join = () => { need(); const c = code.value.trim(); if (c.length < 4) { busy('Type the 4 or 5 letter room code first.'); return; } this.app.joinRoom(c, busy); };
    const pill = (ic, val, label, cls) => el('div', { class: 'pill ' + cls, title: label }, [icon(ic), el('b', { text: val }), el('span', { text: label })]);
    const hero = el('canvas', { width: '240', height: '220', class: 'herocv' });
    // right column: the next chapter to play, the latest update and a rotating tip
    const nextN = Math.min(sv.chapters, 4), nch = CHAPTERS[nextN - 1];
    const ncv = el('canvas', { width: '216', height: '92', class: 'nccv' });
    try { paintChapter(ncv, sv.campaignDone ? 5 : nextN, 0); } catch (e) { /* art is optional */ }
    const starsOf = (n) => (sv.stars && sv.stars[n]) || 0;
    const pips = el('div', { class: 'pips' }, CHAPTERS.map((c) => el('span', { class: 'pip' + (c.n < sv.chapters || starsOf(c.n) ? ' done' : c.n === nextN ? ' now' : ''), title: `Chapter ${c.n}` })));
    const nextCard = sv.campaignDone ? el('button', { class: 'nextcard free', 'aria-label': 'Free Roam', onclick: () => { sfx('uiOpen'); need(); this.app.startFree(); } }, [
      el('div', { class: 'ncart' }, [ncv, el('span', { class: 'nctag', text: 'Free Roam' })]),
      el('div', { class: 'ncinfo' }, [el('small', { text: `Level ${sv.level || 1} · ${kitCount(sv)} of ${kitTotal()} items` }), el('b', { text: 'Enlinement City' }), pips]),
    ]) : el('button', { class: 'nextcard', 'aria-label': 'Next chapter', onclick: () => { sfx('uiOpen'); need(); this.firstPlay(() => (this.app.deploy || this.app.startSolo)()); } }, [
      el('div', { class: 'ncart' }, [ncv, el('span', { class: 'nctag', text: starsOf(nextN) ? 'Replay' : 'Up next' })]),
      el('div', { class: 'ncinfo' }, [el('small', { text: `Chapter ${nextN}` }), el('b', { text: nch.title }), el('div', { class: 'ncstars' }, [0, 1, 2].map((i) => icon('star', i < starsOf(nextN) ? 'on' : ''))), pips]),
    ]);
    const top = UPDATE_LOG[0];
    const newsCard = el('button', { class: 'newscard', 'aria-label': "What's New", onclick: () => this.whatsNew() }, [
      el('span', { class: 'nbadge', text: 'NEW' }), el('div', {}, [el('b', { text: top.title }), el('small', { text: `${VERSION_LABEL} update · see what changed` })]),
    ]);
    const TIPS = ['Red laser tripwires set off an alarm. Jump over the low ones and crouch under the high ones.', 'Hit the Enforcer mid-leap to stun him for longer.', 'Soldiers flash a pale glint at the muzzle before they fire. Get behind cover or break their line of sight.', 'Hide in a wardrobe, dumpster or shed when nobody is watching you go in.', 'A down swing on a drone or spikes bounces you up.', 'Smoke Pucks hide you from every soldier inside the cloud.', 'Comic pages are hidden in the chapters. Find all 8.', 'Dash through an attack to dodge it completely.', 'Soldiers shout for help when they spot you. Break their line of sight fast.', 'Throw scrap with T to pull soldiers and the Enforcer away. Hold T to throw it further. Each throw costs 10 scrap.', 'Hold E on crates, lockers and bags to search them. Most hold scrap, a few hold gear.', 'Ghost Suits and Night Cloaks make drones slow to spot you.', 'Pierce sidearms shoot straight through a line of soldiers.', 'In Free Roam, any metro cart takes you home with your loot.', 'Korp camps hold prisoners. One guard carries the cage key.', 'A dumpster fits three. Hide there with Stan and Chloe.', 'Parts you have seen show on the map, even before you pick them up.', 'Hiding? Press A or D to pick a side and T to throw a lure out of your hiding spot. E gets you out.'];
    let tipI = Math.floor(Math.random() * TIPS.length);
    const tipTxt = el('span', { text: TIPS[tipI] });
    const tipCard = el('div', { class: 'tipcard' }, [el('b', { text: 'TIP' }), tipTxt]);
    const tipIv = setInterval(() => { if (!tipTxt.isConnected) { clearInterval(tipIv); return; } tipI = (tipI + 1) % TIPS.length; tipTxt.classList.remove('in'); void tipTxt.offsetWidth; tipTxt.textContent = TIPS[tipI]; tipTxt.classList.add('in'); }, 7000);
    // v2.36 Signal home, laid out like ARC Raiders' menus: a rail of tabs on the left, counters along the top,
    // your survivor in the middle, the ways to play as four cards along the bottom and the next raid on the right
    const free = !!sv.campaignDone;
    const counter = (ic, val, label, cls) => el('div', { class: 'sgchip sgcount ' + cls, title: label, role: 'img', 'aria-label': `${val} ${label}` }, [icon(ic), el('b', { text: val })]);
    const goDeploy = () => { sfx('uiOpen'); need(); if (free) this.app.startFree(); else this.firstPlay(() => (this.app.deploy || this.app.startSolo)()); };
    const raidBtn = el('button', { class: 'sgdeploy', type: 'button', 'aria-label': free ? 'Free Roam' : 'Deploy', onclick: (e) => { e.preventDefault(); goDeploy(); } }, [el('b', { text: free ? 'Free Roam' : 'Deploy' }), el('span', { class: 'sgkey hidekeys', text: 'Space' })]);
    // difficulty, picked before the raid: three cards with each one's rule written on it
    const diffBtns = DIFFS.map((d) => el('button', { class: 'sgdiff' + ((sv.diff ?? 1) === d.id ? ' on' : ''), type: 'button', 'aria-label': 'Difficulty ' + d.name, onclick: (e) => { e.preventDefault(); sfx('click'); sv.diff = d.id; save(); if (this.game && this.game.net && this.game.net.isHost && !this.game.net.online) this.game.setLobby({ diff: d.id }); diffBtns.forEach((b, i) => b.classList.toggle('on', i === d.id)); } }, [
      el('i', { class: 'sgradio' }), el('span', {}, [el('b', { text: d.name }), el('small', { text: d.short || d.desc })]),
    ]));
    const raid = el('div', { class: 'sgpanel sgraid' }, [
      el('div', { class: 'sghead' }, [el('b', { text: 'Next raid' }), el('span', { text: free ? 'Free Roam' : `Chapter ${nextN}` })]),
      el('div', { class: 'sgart' }, [ncv]),
      el('div', { class: 'sgrinfo' }, [
        el('b', { text: free ? 'Enlinement City' : nch.title }),
        el('small', { text: free ? `Level ${sv.level || 1} · ${kitCount(sv)} of ${kitTotal()} items` : nch.place }),
        free ? null : el('div', { class: 'ncstars' }, [0, 1, 2].map((i) => icon('star', i < starsOf(nextN) ? 'on' : ''))),
      ]),
      el('div', { class: 'sgdiffs' }, diffBtns),
      raidBtn,
    ]);
    // the ways to play: four numbered cards
    const modes = [];
    const mode = (n, label, sub, fn, cls = '') => {
      const b = el('button', { class: 'sgmode ' + cls, type: 'button', 'aria-label': label, onclick: (e) => { e.preventDefault(); sfx('click'); fn(); } }, [
        el('div', { class: 'sgmtop' }, [el('span', { class: 'sgkey', text: String(n) }), cls.includes('locked') ? icon('lock') : null]),
        el('b', { text: label }), el('small', { text: sub }),
      ]);
      b.addEventListener('pointerenter', () => sfx('uiHover'));
      modes.push(b); return b;
    };
    const room = () => {
      const box = this.panel('Private room', 'sgroom', () => this.close());
      box.dataset.soft = '1';
      box.appendChild(el('p', { class: 'sgsub', text: 'Make a room and share its code, or type a friend\'s code to join them.' }));
      box.appendChild(el('div', { class: 'joinrow' }, [btn('Create', () => { this.close(); need(); this.app.createRoom(busy); }, 'online'), code, btn('Join', () => { this.close(); join(); }, 'online')]));
      setTimeout(() => code.focus(), 30);
    };
    const tabsDef = [['home', 'Home', () => {}], ['bag', 'Inventory', () => this.inventory()], ['trade', 'Traders', () => this.traders()], ['shirt', 'Wardrobe', () => this.wardrobe()], ['book', 'Comics', () => this.pages()], ['page', 'Story', () => this.story()], ['star', 'Guide', () => this.guide()]];
    const s = el('div', { id: 'screen', class: 'menu home sg' }, [
      this.rail('Home'),
      el('div', { class: 'sgtop htop' }, [
        el('h1', { text: 'Home' }),
        el('div', { class: 'hcounts' }, [
          // v2.15: how many people have the game open right now, like Hoop Havoc's pill
          el('div', { class: 'sgchip honline' + (onlineCount() ? '' : ' hidden'), id: 'honline', title: 'Players with The Overrun open right now', role: 'status', 'aria-live': 'polite' }, [el('i', { class: 'hodot' }), el('b', { id: 'honline-n', text: onlineCount() ? String(onlineCount()) : '' }), el('span', { text: 'online' })]),
          counter('scrap', String(sv.scraps), 'Scrap', 'py'),
          counter('flag', `${Math.max(0, Math.min(4, sv.campaignDone ? 4 : (sv.chapters | 0) - 1))}/4`, 'Chapters', 'pg'), // v2.35: chapters you have escaped, not the one you are on
          counter('page', `${sv.pages.length}/${PAGES.length}`, 'Pages', 'po'),
        ]),
      ]),
      el('button', { class: 'sgnews', type: 'button', 'aria-label': "What's New", onclick: () => { sfx('uiOpen'); this.whatsNew(); } }, [el('b', { text: `What's new in ${VERSION_LABEL}` }), el('small', { text: top.title })]),
      el('div', { class: 'sgstage' }, [
        el('div', { class: 'pedestal' }, [hero]),
        el('div', { class: 'sgname' }, [name]),
        el('small', { class: 'sglevel', text: `Level ${sv.level || 1}` }),
        rankBadge(sv, () => { sfx('uiOpen'); this.rankRoad(); }),
      ]),
      el('div', { class: 'sgmodes' }, [
        el('div', { class: 'sglabel', text: 'Mode' }),
        el('div', { class: 'sgmrow' }, [
          mode(1, 'Enter HQ', 'Your HQ, then the Korp', () => { this.hqTransition(); need(); this.firstPlay(() => this.app.startSolo()); }, 'primary'),
          mode(2, 'Quick Play', 'Open lobby', () => { need(); this.app.quickPlay(busy); }),
          mode(3, 'Free Roam', freeOpen(sv) ? (this.app.cityOpen && this.app.cityOpen() ? 'Online city, up to 8' : 'The whole city') : 'Escape Chapter 1', () => { if (!freeOpen(sv)) { sfx('deny'); busy('Escape Chapter 1 to unlock Free Roam.'); return; } need(); if (this.app.cityOpen && this.app.cityOpen()) this.app.startCity(busy); else this.app.startFree(); }, freeOpen(sv) ? '' : 'locked'),
          mode(4, 'Private Room', 'Friends by code', room),
        ]),
        status,
      ]),
      raid,
    ]);
    void tabsDef; void nextCard; void tile; void newsCard; void tipCard; void pill;
    // keys on the home screen: 1 to 4 pick a way to play, Space deploys
    const hk = (e) => {
      if (!s.isConnected) { window.removeEventListener('keydown', hk); return; }
      if (this.screen !== 'menu' || this.stack.length || this.typing || this.csOn) return;
      // overnight: Space or Enter on a focused button presses that button, not Deploy (1 to 4 still pick a mode from anywhere)
      const t = e.target;
      if ((e.code === 'Space' || e.code === 'Enter') && t && t.closest && t.closest('button, a, input, select, textarea, [contenteditable]')) return;
      const i = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
      if (i >= 0) { e.preventDefault(); modes[i].click(); return; }
      if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); goDeploy(); }
    };
    setTimeout(() => window.addEventListener('keydown', hk), 200);
    // the player's survivor stands on a lit pedestal and does a little idle
    const hg = hero.getContext('2d');
    let ht = 0;
    const heroTick = () => {
      if (!hero.isConnected) return;
      // v2.30: the home screen stays in the page during a raid; its survivor is only drawn while you can see it
      if (this.screen !== 'menu' || this.stack.length) { requestAnimationFrame(heroTick); return; }
      ht += 1 / 60;
      hg.clearRect(0, 0, 240, 220);
      const gr = hg.createRadialGradient(120, 206, 6, 120, 170, 140); gr.addColorStop(0, 'rgba(255,200,61,0.42)'); gr.addColorStop(1, 'rgba(255,200,61,0)');
      hg.fillStyle = gr; hg.fillRect(0, 0, 240, 220);
      hg.fillStyle = 'rgba(0,0,0,0.45)'; hg.beginPath(); hg.ellipse(120, 207, 50, 8, 0, 0, 7); hg.fill();
      hg.save(); hg.translate(120, 206); hg.scale(2.9, 2.9);
      // v2.15: your survivor just stands there, no automatic swings
      const hl = storyLook(sv); drawFigure(hg, 0, 0, hl, { anim: 'idle', t: ht, f: 1, gun: sv.gun }, charDef(hl.char));
      hg.restore();
      requestAnimationFrame(heroTick);
    };
    requestAnimationFrame(heroTick);
    this._pills = () => {
      const ps = s.querySelectorAll('.sgcount b');
      if (ps.length >= 3) { ps[0].textContent = String(sv.scraps); ps[1].textContent = `${Math.max(0, Math.min(4, sv.campaignDone ? 4 : (sv.chapters | 0) - 1))}/4`; ps[2].textContent = `${sv.pages.length}/${PAGES.length}`; }
    };
    this.root.appendChild(s);
    if (news) this.whatsNew();
  }

  enterGame() { this.clearScreen(); this.closeAll(); this.refreshChip(); if (this.game) this.game.wantShutter = true; }
  refreshChip() {
    const g = this.game;
    const net = g && g.net;
    this.hqRoom();
    if (!net || !net.online || g.scene === 'hq') { this.chip.classList.add('hidden'); return; }
    const n = g.roster.size;
    this.chip.textContent = net.publicLobby ? `Quick Play lobby · ${n} player${n === 1 ? '' : 's'}` : `Room code: ${net.code.toUpperCase()} · ${n} player${n === 1 ? '' : 's'}`;
    this.chip.classList.remove('hidden');
  }

  // v2.14: in your HQ an online lobby gets its own panel, with the room code to share and who is in
  hqRoom() {
    const g = this.game, net = g && g.net;
    let p = this._hqRoom;
    const want = !!(net && net.online && g.scene === 'hq' && this.screen === null);
    if (!want) { if (p) p.classList.add('hidden'); return; }
    if (!p) { p = this._hqRoom = el('div', { class: 'hqroom' }); this.root.appendChild(p); }
    p.classList.remove('hidden');
    const code = String(net.code || '').toUpperCase(), pub = !!net.publicLobby;
    const names = [...g.roster.values()].map((r) => r.name || 'Survivor');
    const key = [code, pub, names.join('|'), g.lobby.chapter, g.lobby.mode, g.lobby.diff, net.isHost].join('/');
    if (p._key === key) return; p._key = key;
    p.innerHTML = '';
    const ch = g.lobby.chapter === 5 ? 'Free Roam' : `Chapter ${g.lobby.chapter}`;
    p.appendChild(el('div', { class: 'hqrtop' }, [el('b', { text: 'My HQ' }), el('span', { class: 'hqrtag', text: pub ? 'Quick Play' : 'Private room' })]));
    if (!pub && code) {
      const copy = el('button', { class: 'hqrcopy', type: 'button', text: 'Copy', onclick: (e) => {
        e.preventDefault(); sfx('click');
        const done = () => { copy.textContent = 'Copied'; setTimeout(() => { if (copy.isConnected) copy.textContent = 'Copy'; }, 1400); };
        try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(done, done); else done(); } catch (err) { done(); }
      } });
      const cs = el('strong'); cs.textContent = code; p.appendChild(el('div', { class: 'hqrcode' }, [el('small', { text: 'Room code' }), cs, copy]));
      p.appendChild(el('p', { class: 'hqrhint', text: 'Friends join from Private Room on the home screen with this code.' }));
    } else p.appendChild(el('p', { class: 'hqrhint', text: 'Anyone on Quick Play can drop in. Up to 8 players.' }));
    p.appendChild(el('div', { class: 'hqrlist' }, names.slice(0, 8).map((n, i) => el('span', { class: 'hqrp' + (i === 0 ? ' host' : '') }, [el('i'), document.createTextNode(n), i === 0 ? el('em', { text: 'host' }) : null].filter(Boolean)))));
    p.appendChild(el('div', { class: 'hqrnext', text: `${names.length} of 8 · Next: ${ch} on ${DIFFS[g.lobby.diff ?? 1].name}${g.lobby.mode === 'player' ? ' · a player is the Enforcer' : ''}` }));
  }

  refreshChipThrottled(now) { if (now - (this._chipT || 0) > 1000) { this._chipT = now; this.refreshChip(); } }
  // entering the HQ from the home menu: the home screen's survivor drops away while the rest of
  // the home menu fades out (the .hqgo class rules live in style.css)
  hqTransition() {
    const s = document.querySelector('#screen.menu.home');
    if (s && !s.classList.contains('hqgo')) s.classList.add('hqgo');
  }

  // ------------------------------------------------------------ game hooks
  onScene(scene, info) {
    if (scene === 'hq') { const r = $('.results', this.root); if (r) this.closeAll(); }
    if (scene === 'round' && info && info.ch && !info.isDib && !info.late) this.chapterIntro(info.ch.n);
    this.refreshChip();
  }
  // the first time you play: the opening story, then the tutorial in your HQ
  firstPlay(go) {
    const sv = this.sv;
    if (sv.seenOpening) { go(); return; }
    sv.seenOpening = true; save();
    this.cutscene('opening', () => { go(); if (!sv.tutorialDone) setTimeout(() => this.game && this.game.startTutorial && this.game.startTutorial(), 50); });
  }
  // a cutscene over everything; input is blocked while it plays
  cutscene(name, then) {
    if (this.csOn) { then && then(); return; }
    this.csOn = true;
    playCutscene(this.root, name, () => { this.csOn = false; then && then(); });
  }
  chapterIntro(n) {
    const sv = this.sv, g = this.game;
    sv.seenIntros = sv.seenIntros || [];
    if (!SCENE_HAS('ch' + n)) return;
    const mode = sv.settings.cutscenes || 'always';
    // reaching a chapter unlocks its film on the Story page even when cutscenes are turned off
    const seenBefore = sv.seenIntros.includes(n);
    if (!seenBefore) { sv.seenIntros.push(n); save(); }
    if (mode === 'off' || (mode === 'first' && seenBefore)) return;
    g.cutscene = true;
    const m = g.me; const hid = m.hidden; if (!g.isSolo() && hid === null) m.hidden = 'cut';
    if (g.R) g.R.introT = Math.max(g.R.introT, 4.2);
    this.cutscene('ch' + n, () => { g.cutscene = false; if (g.R) g.R.introT = Math.min(g.R.introT, 0.6); if (m.hidden === 'cut') m.hidden = null; });   // v2.52: the 4.2s wait ran during the film, so it must not run again after it
  }
  // a small Skip button while the tutorial runs
  tutorialBar(on) {
    const old = $('.tutbar', this.root); if (old) old.remove();
    if (!on) return;
    // v2.19: restyled to match the tutorial card and the rest of the HUD
    const sk = el('button', { class: 'tskip', type: 'button', 'aria-label': 'Skip tutorial', onclick: (e) => { e.preventDefault(); sfx('click'); this.game && this.game.endTutorial(true); } }, [el('span', { class: 'tsk1', text: 'Skip tutorial' }), el('span', { class: 'tsk2', text: '»' })]);
    sk.addEventListener('pointerenter', () => sfx('uiHover'));
    const b = el('div', { class: 'tutbar' }, [sk]);
    this.root.appendChild(b);
  }
  // the story so far: the opening and every chapter intro you have seen
  // v2.43: the Guide: what the game is for, then every mechanic in the order you meet it. Tips you have already
  // seen in a raid are marked, so it doubles as a list of what you have learned.
  guide() {
    const sv = this.sv, L = sv.learned || {}, touch = !!(this.game && this.game.env && this.game.env.input && this.game.env.input.usingTouch) || document.body.classList.contains('tdev');
    const box = this.panel('Guide', 'guide', () => this.close());
    box.appendChild(el('div', { class: 'gdgoal' }, [el('em', { text: 'The goal' }), el('b', { text: GOAL })]));
    box.appendChild(el('ol', { class: 'gdloop' }, [['Raid', 'Pick a chapter and a difficulty, then deploy.'], ['Grab', 'Search for gear and scrap, and free prisoners and traders.'], ['Get out', 'Reach the way out. Only what you carry out counts.'], ['Grow', 'Spend scrap at the traders, raise your camp rank, then go again.']].map(([b, t], i) => el('li', {}, [el('i', { text: String(i + 1) }), el('b', { text: b }), el('span', { text: t })]))));
    const grid = el('div', { class: 'gdgrid' });
    for (const e of GUIDE) grid.appendChild(el('section', { class: 'gdcard' + (L[e.id] ? ' seen' : '') }, [el('h4', { text: e.title }), el('p', { text: guideText(e, touch) }), L[e.id] ? el('small', { text: 'Seen in a raid' }) : null]));
    box.appendChild(grid);
    box.appendChild(el('div', { class: 'row' }, [btn('Done', () => this.close(), 'primary')]));
  }
  story() {
    // v2.40: the story page shows each film as a card with its own picture, the ones you haven't reached yet locked,
    // and the tutorial as a card of its own, instead of a bare list of buttons
    const sv = this.sv, seen = new Set(sv.seenIntros || []);
    const box = this.panel('Story', 'story', () => this.close());
    box.appendChild(el('p', { class: 'hint', text: 'Watch the opening again, and each chapter intro once you have reached it.' }));
    const grid = el('div', { class: 'chgrid storygrid' });
    const card = (art, num, title, sub, locked, go) => {
      const cv = el('canvas', { width: '320', height: '120', class: 'chcv' });
      const b = el('button', { class: 'chcard' + (locked ? ' locked' : ''), type: 'button' }, [
        el('div', { class: 'chart' }, [cv, el('span', { class: 'chn', text: num }), locked ? el('div', { class: 'chlock' }, [icon('lock'), el('span', { text: 'Locked' })]) : null]),
        el('div', { class: 'chinfo' }, [el('b', { text: title }), el('span', { text: sub })]),
      ]);
      try { paintChapter(cv, art, 0); } catch (e) { /* decoration */ }
      b.disabled = locked;
      b.addEventListener('pointerenter', () => { if (!b.disabled) sfx('uiHover'); });
      b.addEventListener('click', () => { sfx('click'); go(); });
      return b;
    };
    grid.appendChild(card(1, '0', 'The Overtake', 'The opening', false, () => { this.close(); this.cutscene('opening'); }));
    for (const ch of CHAPTERS) {
      const ok = seen.has(ch.n);
      grid.appendChild(card(ch.n, String(ch.n), ch.title, ok ? 'Chapter ' + ch.n + ' intro' : 'Reach Chapter ' + ch.n + ' to watch', !ok, () => { this.close(); this.cutscene('ch' + ch.n); }));
    }
    grid.appendChild(card(5, 'T', 'Tutorial', 'Learn the moves again', false, () => {
      this.closeAll();
      if (this.screen === 'menu') { this.sv.seenOpening = true; this.app.startSolo(); }
      setTimeout(() => this.game && this.game.startTutorial(), 60);
    }));
    box.appendChild(grid);
  }
  refreshLobby() { this.refreshChip(); const p = $('.lobbypick', this.root); if (p && p._refresh) p._refresh(); }
  togglePause() {
    // v2.15: Esc also closes a pop-up or a menu page on the home screen
    if (this.screen) { if (this.stack.length && !$('.results', this.root)) this.close(); return; }
    if (this.stack.length) { if (!$('.results', this.root)) this.close(); return; }
    this.pause();
  }
  pause() {
    const g = this.game;
    if (g && g.isSolo()) g.paused = true;
    const box = this.panel(g && g.isSolo() ? 'Paused' : 'Menu', 'pause', () => this.close());
    box.dataset.soft = '1';
    if (g && !g.isSolo()) box.appendChild(el('p', { class: 'hint', text: 'The game keeps running for everyone else.' }));
    box.appendChild(el('div', { class: 'stack' }, [
      btn('Resume', () => this.close(), 'primary'),
      // v2.15: open the map from here too (handy on touch), and start the chapter over in solo
      g && g.scene === 'round' ? btn('Map', () => { this.close(); g.mapOpen = true; g.mapZoom = false; }) : null,
      g && g.scene === 'round' && g.isSolo() && g.R && !g.R.ended ? (() => { const Dr = DIFFS[(g.R.cfg && g.R.cfg.diff) ?? 1], keepR = Dr.id < 1; const rb = btn(g.R.free ? 'Restart this raid' : 'Restart this chapter', () => {
        if (!rb.dataset.armed) { rb.dataset.armed = '1'; rb.textContent = keepR ? 'Tap again: you keep what you found (Scout)' : 'Tap again: you lose what you found this raid'; return; }   // v2.52: Scout keeps loot, so say so
        const n = g.lobby.chapter; this.closeAll(); g.paused = false; g.hostBackToHQ(); setTimeout(() => { if (g.scene === 'hq') { g.setLobby({ chapter: n }); g.hostStartRound(); } }, 380);
      }); return rb; })() : null,
      g && g.scene ? btn('Inventory', () => this.inventory()) : null,
      g && g.scene === 'hq' ? btn('Wardrobe', () => this.wardrobe()) : null,
      btn('Guide', () => this.guide()),
      btn('Controls', () => this.controls()),
      btn('Settings', () => this.settings()),
      // v2.32: Return to camp: leave the raid without extracting. Solo, you go straight back to your HQ; with friends, you
      // are out like when you get caught and watch your team until the raid ends. In a raid it replaces Quit to menu.
      // v2.37: in the online city, see who is here and hide anyone's callouts, and leave at once
      g && g.isCity && g.isCity() ? btn('Players', () => this.cityPlayers()) : null,
      g && g.isCity && g.isCity() && g.R && !g.R.ended ? (() => { const D = DIFFS[(g.R.cfg && g.R.cfg.diff) ?? 1]; const keep = D.id < 1;
        const rb = btn('Leave the city', () => {
          if (!rb.dataset.armed) { rb.dataset.armed = '1'; rb.textContent = keep ? 'Tap again: you keep what you found (Scout)' : `Tap again: on ${D.name} the Korp keeps what you found this raid`; return; }
          this.app.leave();
        }, 'danger'); return rb; })() :
      g && g.scene === 'round' && g.R && !g.R.ended && !g.me.isDiboy && !g.me.out && !g.me.escaped ? (() => { const D = DIFFS[(g.R.cfg && g.R.cfg.diff) ?? 1]; const keep = D.id < 1;
        const warn = keep ? 'Tap again: you keep what you found (Scout)' : `Tap again: on ${D.name} the Korp keeps the scrap and gear you found this raid`;
        const rb = btn('Return to camp', () => {
          if (!rb.dataset.armed) { rb.dataset.armed = '1'; rb.textContent = warn; return; }
          this.closeAll(); g.paused = false;
          if (g.isSolo()) { g.hostBackToHQ(); setTimeout(() => g.toast(keep ? 'You left the raid. On Scout you keep what you found.' : `You left the raid, so the Korp kept what you found. Your own gear is safe.`), 700); } else { g.me.out = true; g.me.leftRaid = true; g.me.downed = false; g.toast('You left the raid. Watch your team until they get back to camp.'); }
        }, 'danger'); return rb; })() : btn(g && g.isSolo() ? 'Quit to menu' : 'Leave the room', () => this.app.leave(), 'danger'),
      g && g.scene === 'round' && !g.isSolo() && !(g.isCity && g.isCity()) ? btn('Leave the room', () => this.app.leave()) : null,
    ]));
  }

  // v2.37: the people in your city. There is no typed chat; you can hide anyone's callouts (emotes, pings and markers)
  // v2.39: the rank road: every camp rank, what it takes, what it pays and what it adds to your HQ
  rankRoad() {
    const sv = this.sv, P = rankProgress(ensureRep(sv));
    const box = this.panel('Camp rank', 'rankroad', () => this.close());
    box.appendChild(el('div', { class: 'rkhead', style: `--rk:${P.cur.col}` }, [
      el('i', { class: 'rkgem big' }),
      el('div', {}, [el('b', { text: P.cur.n }), el('small', { text: P.next ? `${sv.rep} Rep. ${P.need} more for ${P.next.n}.` : `${sv.rep} Rep. You reached the top rank.` })]),
    ]));
    if (P.next) box.appendChild(el('div', { class: 'rkbar wide', style: `--rk:${P.next.col}` }, [el('i', { style: `width:${Math.round(Math.max(0.03, P.k) * 100)}%` })]));
    const road = el('ol', { class: 'rkroad' });
    RANKS.forEach((r, i) => {
      const st = i < P.i ? 'done' : i === P.i ? 'here' : 'next';
      road.appendChild(el('li', { class: 'rk ' + st, style: `--rk:${r.col}` }, [
        el('i', { class: 'rkgem' }),
        el('div', { class: 'rkinfo' }, [el('b', { text: r.n }), el('small', { text: r.perk })]),
        el('div', { class: 'rkneed' }, [el('b', { text: `${r.at} Rep` }), el('small', { text: r.reward ? (i <= (sv.rankPaid | 0) ? `${r.reward} scrap · paid` : `${r.reward} scrap`) : 'Start' })]),
      ]));
    });
    box.appendChild(road);
    setTimeout(() => { const h = road.querySelector('.here'); if (h && h.scrollIntoView) h.scrollIntoView({ block: 'center' }); }, 30);
    box.appendChild(el('p', { class: 'hint', text: `Earn Rep by getting out of raids: ${REP.extract[0]} on Scout, ${REP.extract[1]} on Raider, ${REP.extract[2]} on Overrun, plus ${REP.saved} for each person you rescue and ${REP.outpost} for each outpost. A raid you don't get out of costs ${-REP.fail[1]} on Raider and ${-REP.fail[2]} on Overrun, but you never drop below a rank you reached.` }));
    { const L = campLevel(sv), nx = CAMP_LEVELS[L]; box.appendChild(el('p', { class: 'hint', text: `Camp level ${L} (value ${campValue(sv)}): ${CAMP_LEVELS[L - 1].text}.${nx ? ` Level ${L + 1} at value ${nx.v}: ${nx.text}.` : ''} Rescuing people and traders raises the value.` })); }
    box.appendChild(el('p', { class: 'hint', text: 'Friends see your rank by your name when you play online.' }));
    box.appendChild(el('div', { class: 'row' }, [btn('Done', () => this.close(), 'primary')]));
  }

  cityPlayers() {
    const g = this.game; if (!g) return;
    const box = this.panel('Players in this city', 'cityppl', () => this.close());
    box.dataset.soft = '1';
    const list = el('div', { class: 'stack cityplist' });
    const draw = () => {
      list.innerHTML = '';
      const rows = [...g.roster].filter(([pid]) => pid !== g.me.pid);
      list.appendChild(el('div', { class: 'cityprow me' }, [el('b', { text: g.me.name }), rankTag(rankIndex(ensureRep(this.sv))), el('span', { text: 'You' })]));
      if (!rows.length) list.appendChild(el('p', { class: 'hint', text: 'Nobody else is here yet. Others join as they find this city.' }));
      for (const [pid, v] of rows) {
        const hid = g.muted && g.muted.has(pid);
        list.appendChild(el('div', { class: 'cityprow' }, [el('b', { text: v.name }), rankTag(v.rk | 0), btn(hid ? 'Show callouts' : 'Hide callouts', () => { g.mute(pid, !hid); draw(); }, hid ? 'primary' : '')]));
      }
    };
    draw();
    box.appendChild(list);
    box.appendChild(el('p', { class: 'hint', text: `${g.roster.size} of 8 players. Hiding someone only changes what you see.` }));
    box.appendChild(el('div', { class: 'row' }, [btn('Done', () => this.close(), 'primary')]));
  }

  station(id) {
    const g = this.game;
    if (id === 'wardrobe') return this.wardrobe();
    if (id === 'locker') return this.loadout();
    if (id === 'pages') return this.pages();
    if (id === 'trader-decor') return this.decorShop();
    if (id.startsWith('trader-')) return this.traders(id.slice(7));
    if (id === 'table' || id === 'radio') return this.lobbyPick(id);
    if (id === 'door') {
      if (!g.net.isHost) { g.toast('Waiting for the host to start the mission.'); return; }
      g.hostStartRound();
    }
  }

  lobbyPick(kind) {
    const g = this.game;
    const host = g.net.isHost;
    const box = this.panel(kind === 'table' ? 'Choose a Chapter' : 'Enforcer Mode', 'lobbypick' + (kind === 'table' ? ' chapters' : ''), () => this.close());
    box.dataset.soft = '1';
    const body = el('div');
    box.appendChild(body);
    box._refresh = () => {
      body.innerHTML = '';
      if (!host) body.appendChild(el('p', { class: 'hint', text: 'Only the host can change this. You can see what they picked.' }));
      if (kind === 'table') {
        const grid = el('div', { class: 'chgrid' });
        for (const ch of [...CHAPTERS, FREE_ROAM]) {
          const locked = (ch.free ? !freeOpen(this.sv) : ch.n > this.sv.chapters) && !(g.net.online && !host);
          const on = g.lobby.chapter === ch.n;
          const cv = el('canvas', { width: '320', height: '120', class: 'chcv' });
          const b = el('button', { class: 'chcard' + (on ? ' on' : '') + (locked ? ' locked' : ''), type: 'button' }, [
            el('div', { class: 'chart' }, [cv, el('span', { class: 'chn', text: ch.free ? 'FR' : String(ch.n) }), on ? el('span', { class: 'chsel', text: 'Selected' }) : null, locked ? el('div', { class: 'chlock' }, [icon('lock'), el('span', { text: 'Locked' })]) : null]),
            el('div', { class: 'chinfo' }, [el('b', { text: ch.title }), el('span', { text: locked ? (ch.free ? 'Escape Chapter 1 to unlock' : 'Escape Chapter ' + (ch.n - 1) + ' to unlock') : ch.place }), locked || ch.free ? null : el('div', { class: 'ncstars' }, [0, 1, 2].map((i) => icon('star', i < ((this.sv.stars || {})[ch.n] || 0) ? 'on' : '')))]),
          ]);
          try { paintChapter(cv, ch.n, 0); } catch (e) { /* decoration */ }
          b.disabled = !host || locked;
          b.addEventListener('pointerenter', () => { if (!b.disabled) sfx('uiHover'); });
          b.addEventListener('click', () => { sfx('click'); g.setLobby({ chapter: ch.n }); box._refresh(); });
          grid.appendChild(b);
        }
        body.appendChild(grid);
        // v2.31: pick the difficulty here too. The host picks it for the whole room; everyone else sees what they picked
        const dcur = g.lobby.diff ?? this.sv.diff ?? 1;
        const drow = el('div', { class: 'tdiff' }, [el('b', { class: 'tdlab', text: 'Difficulty' }), el('div', { class: 'tdbtns' }, DIFFS.map((d) => {
          const b = el('button', { class: 'tdbtn' + (dcur === d.id ? ' on' : ''), type: 'button', 'aria-label': 'Difficulty ' + d.name }, [el('span', { text: d.name })]);
          b.disabled = !host;
          b.addEventListener('pointerenter', () => { if (!b.disabled) sfx('uiHover'); });
          b.addEventListener('click', () => { sfx('click'); if (g.setLobby({ diff: d.id })) { this.sv.diff = d.id; save(); } box._refresh(); });
          return b;
        })), el('small', { class: 'tddesc', text: DIFFS[dcur].desc })]);
        body.appendChild(drow);
      } else {
        const modes = [
          ['bot', 'Bot Enforcer', 'The Enforcer is a bot. Everyone works together to extract.'],
          ['player', 'Player Enforcer', 'One random player becomes the Enforcer. Needs 2 or more players.'],
        ];
        for (const [id, t, d] of modes) {
          const b = el('button', { class: 'pick' + (g.lobby.mode === id ? ' on' : ''), type: 'button' }, [el('b', { text: t }), el('span', { text: d })]);
          b.disabled = !host;
          b.addEventListener('click', () => { sfx('click'); g.setLobby({ mode: id }); box._refresh(); });
          body.appendChild(b);
        }
      }
      body.appendChild(el('div', { class: 'row' }, [btn('Done', () => this.close(), 'primary')]));
    };
    box._refresh();
  }

  keypad(cb) {
    const box = this.panel('Password', 'keypad', () => this.close());
    box.dataset.soft = '1';
    let code = '';
    const disp = el('div', { class: 'disp', text: '____' });
    const show = () => { disp.textContent = (code + '____').slice(0, 4).split('').join(' '); };
    const press = (k) => {
      sfx('beep');
      if (k === 'C') code = '';
      else if (k === 'OK') { if (code.length === 4) { cb(code); this.close(); } return; }
      else if (code.length < 4) code += k;
      show();
    };
    const grid = el('div', { class: 'pad' });
    for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'OK']) grid.appendChild(el('button', { type: 'button', class: 'key', text: k, onclick: () => press(k) }));
    box.append(disp, grid);
    show();
    const kd = (e) => {
      if (!box.isConnected) { window.removeEventListener('keydown', kd); return; }
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') { code = code.slice(0, -1); show(); }
      else if (e.key === 'Enter') press('OK');
      else if (e.key === 'Escape') { this.close(); }
      e.stopPropagation();
    };
    window.addEventListener('keydown', kd, true);
  }

  note(text) {
    const box = this.panel('', 'note');
    box.dataset.soft = '1';
    box.setAttribute('aria-label', 'Note');
    box.appendChild(el('pre', { text }));
    box.appendChild(el('div', { class: 'row' }, [btn('Got it', () => this.close(), 'primary')]));
  }

  results(r) {
    // v2.43: the page after a raid answers three things in order: what happened, what you got (or lost) and what it
    // did for your camp, and what to do next. Going again is the first button.
    this.closeAll();
    const g = this.game, sv = this.sv;
    const mine = r.res.players[g.me.pid];
    const ch = r.chapter === 5 ? FREE_ROAM : CHAPTERS[r.chapter - 1];
    const dib = !!(mine && mine.dib);
    const box = this.panel(r.won ? (dib ? 'Hunt complete' : 'Extracted') : (dib ? 'They got away' : r.cause === 'left' ? 'Left the raid' : 'Caught by the Korp'), 'results ' + (r.won ? 'win' : 'lose'));
    box.appendChild(el('p', { class: 'chap', text: ch.free ? `Free Roam: ${ch.place}` : `Chapter ${ch.n}: ${ch.title}` }));
    const nGear = (r.newLoot || []).length, nPeople = (r.savedP || 0) + (r.dealer ? 1 : 0);
    if (!dib) {
      const how = r.won ? '' : r.cause === 'enforcer' ? 'The Enforcer caught you. ' : r.cause === 'left' ? 'You left before getting out. ' : 'The Korp knocked you out. ';
      const what = r.won ? `You got out with ${r.scraps} scrap${nGear ? `, ${nGear} new item${nGear > 1 ? 's' : ''}` : ''}${nPeople ? ` and ${nPeople} ${nPeople > 1 ? 'people' : 'person'} rescued` : ''}.`
        : r.lost ? `On ${r.diffName} you keep only what you extract with, so the Korp keeps the scrap and gear you found this raid. Your own gear is safe.` : 'On Scout you keep what you found, so it is in your stash.';
      box.appendChild(el('p', { class: 'rverdict' }, [el('b', { text: how }), document.createTextNode(what)]));
      // three tiles: scrap, gear, people
      const tile = (lab, val, sub, tone) => el('div', { class: 'rtile' + (tone ? ' ' + tone : '') }, [el('em', { text: lab }), el('b', { text: val }), el('small', { text: sub })]);
      const lostSc = r.lost && r.lost.sc ? r.lost.sc : 0;
      box.appendChild(el('div', { class: 'rtiles' }, [
        r.won || !r.lost ? tile('Scrap', `+${r.scraps}`, `${sv.scraps || 0} at camp`, 'good') : tile('Scrap', lostSc ? `-${lostSc}` : '0', `${sv.scraps || 0} still at camp`, 'bad'),
        r.won || !r.lost ? tile('Gear', String(nGear), nGear ? 'In your stash' : 'Nothing new this time', nGear ? 'good' : '') : tile('Gear', nGear ? `-${nGear}` : '0', 'Your own kit is safe', nGear ? 'bad' : ''),
        tile('Rescued', String(nPeople), nPeople ? 'Living at your camp' : r.won ? 'Free prisoners next time' : 'Nobody made it out', nPeople ? 'good' : ''),
      ]));
    }
    const list = el('ul', { class: 'who' });
    for (const pid in r.res.players) {
      const p = r.res.players[pid];
      list.appendChild(el('li', { class: p.dib ? 'dib' : p.esc ? 'esc' : 'caught' }, [el('span', { text: p.name }), el('b', { text: p.dib ? 'Enforcer' : p.esc ? 'Extracted' : 'Caught' })]));
    }
    if (Object.keys(r.res.players).length > 1) box.appendChild(list);
    const st = r.res.stats;
    const rows = [];
    if (st) {
      rows.push(['Raid time', `${Math.floor(st.time / 60)}:${String(st.time % 60).padStart(2, '0')}`]);
      if (st.partsN) rows.push(['Parts delivered', `${st.parts} / ${st.partsN}`]);
      rows.push(['Soldiers knocked out', String(st.kos)]);
    }
    // v2.30: Free Roam results list the jobs, the bounty and the vault from this raid
    if (r.free && r.frJobs) rows.push(['Jobs done', String(r.frJobs)]);
    if (r.free && r.frBounty) rows.push(['Korp Captain', 'Knocked out']);
    if (r.free && r.frVault) rows.push(['Korp vault', 'Opened']);
    if (r.free) { rows.push(['XP earned', `+${r.xp || 0}`]); rows.push(['Level', String(this.sv.level || 1) + (r.levelUps ? `  (+${r.levelUps})` : '')]); }
    if (r.found) rows.push(['Scrap you picked up', String(r.found)]);
    if (r.spent) rows.push(['Scrap thrown', '-' + r.spent]);
    if ((r.newLoot || []).length) rows.push([r.lost ? 'Gear found (lost)' : 'Gear moved to your stash', String(r.newLoot.length)]);
    if (r.lost && r.lost.sc) rows.push(['Scrap lost', '-' + r.lost.sc]);
    rows.push(['Scrap earned', `+${r.scraps}`]);
    // star rating: three plain goals, each lit one by one
    if (st && mine && !mine.dib && !ch.free) {
      const goals = [[r.won, 'Extracted'], [st.kos >= 3, '3+ soldiers down'], [r.won && st.time <= 300, 'Out in under 5:00']]; // v2.43: the time star needs you to get out
      const got = goals.filter(([on]) => on).length;
      this.sv.stars = this.sv.stars || {};
      const best = got > (this.sv.stars[ch.n] || 0);
      if (best) { this.sv.stars[ch.n] = got; save(); }
      const stars = el('div', { class: 'stars' }, goals.map(([on, label], i) => el('div', { class: 'star' + (on ? ' on' : ''), style: `animation-delay:${0.25 + i * 0.22}s` }, [icon('star', 'sic'), el('small', { text: label })])));
      if (best && got) stars.appendChild(el('span', { class: 'newbest', text: 'New best!' }));
      box.appendChild(stars);
      setTimeout(() => goals.forEach(([on], i) => on && setTimeout(() => sfx('uiHover'), i * 220)), 250);
    }
    // v2.39: what this raid did for your camp rank
    if (r.rank) {
      const P = rankProgress(r.rank.after), d = r.rank.delta;
      const rb = el('div', { class: 'rankres', style: `--rk:${P.cur.col}` }, [
        el('div', { class: 'rkline' }, [el('i', { class: 'rkgem' }), el('b', { text: P.cur.n }), el('span', { class: 'rkd ' + (d > 0 ? 'up' : d < 0 ? 'down' : ''), text: d > 0 ? `+${d} Rep` : d < 0 ? `${d} Rep` : 'No Rep change' })]),
        el('div', { class: 'rkbar' }, [el('i', { style: `width:${Math.round(Math.max(0.03, P.k) * 100)}%` })]),
        el('small', { text: (r.rank.parts || []).map(([k, n]) => `${k} ${n > 0 ? '+' : ''}${n}`).join(' · ') + (P.next ? `${(r.rank.parts || []).length ? '. ' : ''}${P.need} Rep to ${P.next.n}` : '') }),
      ]);
      box.appendChild(rb);
      for (const i of r.rank.up || []) box.appendChild(el('div', { class: 'reward dealer rankup', style: `--rc:${RANKS[i].col}` }, [el('b', { text: `New camp rank: ${RANKS[i].n}` }), el('span', { text: `${RANKS[i].reward} scrap, and ${RANKS[i].perk.charAt(0).toLowerCase() + RANKS[i].perk.slice(1)} at your HQ.` })]));
    }
    const raid = el('div', { class: 'raid' + (dib ? '' : ' rdetail') }, rows.map(([k, v], i) => el('div', { class: 'rrow' + (i === rows.length - 1 ? ' total' : ''), style: `animation-delay:${0.5 + i * 0.12}s` }, [el('span', { text: k }), el('b', { text: v })])));
    box.appendChild(raid);
    // numbers count up from zero, ending on the exact text
    for (const b of raid.querySelectorAll('b')) {
      const full = b.textContent, mt = full.match(/^(\+?)(\d+)(.*)$/);
      if (!mt || +mt[2] < 2) continue;
      const end = +mt[2], t0 = Date.now() + 500;
      b.textContent = mt[1] + '0' + mt[3];
      const iv = setInterval(() => {
        const k = Math.min(1, Math.max(0, (Date.now() - t0) / 700));
        b.textContent = k >= 1 ? full : mt[1] + Math.round(end * (1 - (1 - k) ** 3)) + mt[3];
        if (k >= 1 || !b.isConnected) { b.textContent = full; clearInterval(iv); }
      }, 33);
    }
    if (r.reward) {
      const a = ABILITIES[r.reward];
      box.appendChild(el('div', { class: 'reward' }, a ? [el('b', { text: `New ability: ${a.name}` }), el('span', { text: `${a.desc} (${a.keys})` })] : [el('b', { text: 'New weapon: Cork Pop Gun' }), el('span', { text: 'Shoot with H or U, or right click. Stuns drones and the Enforcer.' })]));
    }
    if (r.savedP) box.appendChild(el('div', { class: 'reward dealer', style: '--rc:#a8ff8f' }, [el('b', { text: r.savedP === 1 ? 'Rescued: 1 prisoner' : `Rescued: ${r.savedP} prisoners` }), el('span', { text: 'They live in your HQ now. Say hi next time you are there.' })]));
    if (r.campNew) box.appendChild(el('div', { class: 'reward dealer', style: '--rc:#7fe3ff' }, [el('b', { text: 'Your camp worked while you were out' }), el('span', { text: [r.campNew.sc ? `${r.campNew.sc} scrap` : '', r.campNew.got ? `${r.campNew.got} piece${r.campNew.got > 1 ? 's' : ''} of gear` : ''].filter(Boolean).join(' and ') + ' waiting on the camp board' })]));
    if (r.dealer) { const d = dealerById(r.dealer); if (d) box.appendChild(el('div', { class: 'reward dealer', style: `--rc:${d.col}` }, [el('b', { text: `Rescued: ${d.name}, ${d.role}` }), el('span', { text: d.id === 'decor' ? `${d.name} has opened a stall on Trader Row. Buy decorations for your HQ there.` : `${d.name} has opened a stall on Trader Row in your HQ. Trade scrap for ${d.short.toLowerCase()} there.` })])); }
    if (r.joined) box.appendChild(el('div', { class: 'reward dealer', style: `--rc:${r.joined === 'stan' ? '#e8a23a' : '#c77fe0'}` }, [el('b', { text: r.joined === 'stan' ? 'Stan joined your team' : 'Chloe joined your team' }), el('span', { text: r.joined === 'stan' ? 'He comes with you on raids now, and you can play as him in the Wardrobe.' : 'She comes with you on raids now, and you can play as her in the Wardrobe.' })]));
    else if (r.friendLost) box.appendChild(el('p', { class: 'hint', text: `${r.friendLost === 'stan' ? 'Stan' : 'Chloe'} didn't make it out with you, so ${r.friendLost === 'stan' ? 'he is' : 'she is'} back in hiding. Find ${r.friendLost === 'stan' ? 'him' : 'her'} again in this chapter and get out together.` }));
    if ((r.newLoot || []).length) {
      const strip = el('div', { class: 'lootstrip' });
      for (const key of r.newLoot.slice(0, 6)) { const [sl, id] = key.split(':'); const it = kitItem(sl, id), rar = rarityOf(it); strip.appendChild(el('div', { class: 'lootcard', style: `--rc:${rar.col}` }, [el('em', { text: rar.name }), el('b', { text: it.name })])); }
      if (r.newLoot.length > 6) strip.appendChild(el('div', { class: 'lootcard more' }, [el('b', { text: `+${r.newLoot.length - 6} more` })]));
      box.appendChild(el('p', { class: 'hint lootlbl', text: `New gear (${r.newLoot.length}) · equip it in the inventory (M)` }));
      box.appendChild(strip);
    }
    if (r.campaignNew) box.appendChild(el('div', { class: 'reward' }, [el('b', { text: 'Campaign complete!' }), el('span', { text: 'Custom looks are unlocked in the Wardrobe.' })]));
    if (r.freeNew) box.appendChild(el('div', { class: 'reward' }, [el('b', { text: 'Free Roam is open!' }), el('span', { text: 'The whole city is yours to explore. Find Free Roam on the home page and at the Map Table.' })]));
    // v2.43: one tip after a loss, and the one next goal, so going again has a reason
    if (!r.won && !dib) {
      const tip = r.cause === 'enforcer' ? 'The Enforcer comes when the alarm goes. Stay out of drone lights and lasers, and throw scrap (T) to pull him away.'
        : r.cause === 'left' ? 'Leaving counts as not getting out. On Scout you keep what you find while you learn the map.'
        : 'Soldiers that see you stop and aim. Hit them from behind before they see you, or hide until they pass.';
      box.appendChild(el('div', { class: 'rtip' }, [el('em', { text: 'Tip' }), el('span', { text: tip })]));
    }
    if (!dib && !r.city) {
      let goal = null;
      const dl = r.dealerLost ? dealerById(r.dealerLost) : null;
      if (r.won && !ch.free && ch.n < 4 && sv.chapters > ch.n) { const c2 = CHAPTERS[ch.n]; goal = `Chapter ${c2.n}, ${c2.title}, is open. It holds a new trader and a new move.`; }
      else if (dl) goal = `${dl.name} is still tied up in Chapter ${ch.n}. Cut the ropes and get out to open their shop at camp.`;
      else if (!r.won && !ch.free) goal = `Try Chapter ${ch.n} again. Your list is in the top left, and the way out opens when it is done.`;
      else { const P = rankProgress(ensureRep(sv)); if (P.next) goal = `${P.need} Rep to ${P.next.n}. Every raid you get out of counts.`; }
      if (goal) box.appendChild(el('div', { class: 'rnext' }, [el('em', { text: 'Next' }), el('span', { text: goal })]));
    }
    // v2.37: the online city: your raid ended on its own; the city carries on for the others
    if (r.city) {
      if (r.cityClosed && !r.isHost) box.appendChild(el('p', { class: 'hint', text: 'The city closed when its host left, so you kept what you were carrying.' }));
      box.appendChild(el('div', { class: 'row' }, [btn('Back to camp', () => this.app.leave(), 'primary')]));
      return;
    }
    // v2.15: go again straight from here: the next chapter after a win, the same one after a loss
    const again = (n) => () => { this.closeAll(); g.hostBackToHQ(); setTimeout(() => { if (g.scene === 'hq') { g.setLobby({ chapter: n }); g.hostStartRound(); } }, 380); };
    if (r.isHost) {
      const nextN = ch.free ? 5 : r.won ? (ch.n < 4 && this.sv.chapters > ch.n ? ch.n + 1 : 0) : ch.n;
      const nb = nextN ? btn(ch.free ? 'Go again' : r.won ? `Next: Chapter ${nextN}` : 'Try again', again(nextN), 'primary') : null;
      const back = btn('Back to HQ', () => { this.closeAll(); g.hostBackToHQ(); }, nb ? '' : 'primary');
      box.appendChild(el('div', { class: 'row' }, nb ? [back, nb] : [back]));
      // v2.47: the main button has focus, so Enter or Space goes again (or back to HQ) without reaching for the mouse
      setTimeout(() => { const f = nb || back; if (f && f.isConnected) try { f.focus({ preventScroll: true }); } catch (e) { /* old browsers */ } }, 650);
    }
    else box.appendChild(el('p', { class: 'hint', text: 'Waiting for the host to go back to HQ...' }));
  }

  // v2.37: online play needs a name of your own. Asked once, saved on this device, changed on the home page.
  requireName(then) {
    const sv = this.sv;
    if (sv.nameOk && !nameProblem(sv.name)) { then(); return; }
    const box = this.panel('Pick your online name', 'namepick', () => this.close());
    box.appendChild(el('p', { text: 'Other players see this name. It is saved on this device, and you can change it on the home page.' }));
    const inp = el('input', { class: 'nameinp', maxlength: '14', placeholder: 'Your name', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Online name' });
    inp.value = nameProblem(sv.name) ? '' : sv.name;
    const err = el('p', { class: 'nameerr', role: 'alert' });
    const go = () => {
      const v = inp.value.trim(), why = nameProblem(v);
      if (why) { err.textContent = why; sfx('deny'); inp.focus(); return; }
      sv.name = v; sv.nameOk = true; save();
      const h = document.getElementById('name'); if (h) h.value = v;
      this.typing = false; this.close(); then();
    };
    inp.addEventListener('focus', () => { this.typing = true; });
    inp.addEventListener('blur', () => { this.typing = false; });
    inp.addEventListener('input', () => { const v = inp.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 14); if (v !== inp.value) inp.value = v; err.textContent = ''; });
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); go(); } else if (e.key === 'Escape') { e.preventDefault(); this.typing = false; this.close(); } });
    box.appendChild(inp);
    box.appendChild(err);
    box.appendChild(el('p', { class: 'hint', text: "2 to 14 letters or numbers. Tip: don't use your real name." }));
    box.appendChild(el('div', { class: 'row' }, [btn('Cancel', () => { this.typing = false; this.close(); }), btn('Save and play', go, 'primary')]));
    setTimeout(() => { try { inp.focus(); } catch (e) { /* touch */ } }, 60);
  }
  badName(why) {
    this.closeAll();
    this.sv.nameOk = false; save();
    const box = this.panel('Pick another name', 'conn');
    box.appendChild(el('p', { text: why || 'The host could not accept your name. Pick another one and try again.' }));
    box.appendChild(el('div', { class: 'row' }, [btn('Back to menu', () => this.app.leave(), 'primary')]));
  }
  lostHost() {
    this.closeAll();
    const box = this.panel('Connection lost', 'conn');
    box.appendChild(el('p', { text: 'The host left or the connection dropped.' }));
    box.appendChild(el('div', { class: 'row' }, [btn('Back to menu', () => this.app.leave(), 'primary')]));
  }
  lobbyFull() {
    this.closeAll();
    const box = this.panel('Room full', 'conn');
    box.appendChild(el('p', { text: 'That room already has 8 survivors.' }));
    box.appendChild(el('div', { class: 'row' }, [btn('Back to menu', () => this.app.leave(), 'primary')]));
  }

  // ------------------------------------------------------------ wardrobe
  wardrobe() {
    const sv = this.sv;
    const box = this.panel('Wardrobe', 'wardrobe', () => { alive = false; this.close(); });
    box.dataset.soft = '1';
    // v2.39: before the story is done you dress Sarah (sv.sarahLook); your saved character stays as it is
    const story = !sv.campaignDone, sl0 = storyLook(sv);
    const look = story ? { ...sv.look, char: 'sarah', shirt: sl0.shirt, hat: sl0.hat, extra: sl0.extra } : { ...sv.look };
    const cv = el('canvas', { width: '220', height: '260', class: 'preview' });
    const scr = el('div', { class: 'scraps' });
    const opts = el('div', { class: 'opts' });
    box.appendChild(el('div', { class: 'wgrid' }, [el('div', { class: 'pv' }, [cv, scr]), opts]));
    const g2 = cv.getContext('2d');
    let t = 0, alive = true;
    const tick = () => {
      if (!alive || !cv.isConnected) return;
      t += 1 / 60;
      g2.clearRect(0, 0, 220, 260);
      const gr = g2.createRadialGradient(110, 200, 10, 110, 170, 140); gr.addColorStop(0, 'rgba(255,230,160,0.55)'); gr.addColorStop(1, 'rgba(255,230,160,0)');
      g2.fillStyle = gr; g2.fillRect(0, 0, 220, 260);
      g2.save(); g2.translate(110, 230); g2.scale(2.6, 2.6);
      const pl = sv.campaignDone ? look : { ...sv.look, char: 'sarah', shirt: look.shirt, hat: look.hat, extra: look.extra, skin: undefined };
      drawFigure(g2, 0, 0, pl, { anim: 'idle', t, f: 1, swing: (t % 3) < 0.4 ? 1 - ((t % 3) / 0.4) : 0, gun: sv.gun }, charDef(pl.char));
      g2.restore();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    const own = (id) => sv.owned.includes(id);
    const row = (title, items, key, render) => {
      const r = el('div', { class: 'wrow' }, [el('h4', { text: title })]);
      const list = el('div', { class: 'swatches' });
      for (const it of items) list.appendChild(render(it));
      r.appendChild(list);
      return r;
    };
    const apply = () => { if (story) sv.sarahLook = { shirt: look.shirt, hat: look.hat, extra: look.extra }; else sv.look = { ...look }; save(); if (this.game) this.game.updateLook(storyLook(sv)); draw(); };
    const draw = () => {
      scr.textContent = `Scraps: ${sv.scraps}`;
      opts.innerHTML = '';
      opts.appendChild(row('Character', COSMETICS.characters.filter((c) => charUnlocked(sv, c.id)), 'char', (c) => {
        const b = el('button', { type: 'button', class: 'opt wide' + (look.char === c.id ? ' on' : '') }, [el('i', { style: `background:${c.color}` }), el('b', { text: c.name }), el('span', { text: c.perk })]);
        b.addEventListener('click', () => { sfx('click'); look.char = c.id; look.shirt = c.color; apply(); });
        return b;
      }));
      if (story) opts.appendChild(el('div', { class: 'wlock' }, [icon('lock'), el('div', {}, [el('b', { text: 'You play as Sarah until the story is done' }), el('span', { text: `Change her shirt, hat and extra here. Finish all 4 chapters to play as Stan, Chloe or your own survivor, and to pick a skin. You have reached Chapter ${Math.min(4, sv.chapters | 0 || 1)}.` })])]));
      if (!story) opts.appendChild(row('Skin', SKINS.map((s) => ({ id: s })), 'skin', (s) => {
        const on = (look.skin || SKINS[0]) === s.id;
        const b = el('button', { type: 'button', class: 'sw' + (on ? ' on' : ''), style: `background:${s.id}`, 'aria-label': 'Skin tone' });
        b.addEventListener('click', () => { sfx('click'); look.skin = s.id; apply(); });
        return b;
      }));

      opts.appendChild(row('Shirt', COSMETICS.shirts, 'shirt', (s) => {
        const b = el('button', { type: 'button', class: 'sw' + (look.shirt === s.id ? ' on' : '') + (s.banned ? ' banned' : ''), style: s.banned ? '' : `background:${s.id}`, title: s.banned ? 'Red shirts are for the Korp only!' : s.name, 'aria-label': s.name });
        b.addEventListener('click', () => { if (s.banned) { sfx('deny'); scr.textContent = 'Red shirts are for the Korp only!'; return; } sfx('click'); look.shirt = s.id; apply(); });
        return b;
      }));
      const shop = (title, items, key) => opts.appendChild(row(title, items, key, (h) => {
        const has = own(h.id) || h.cost === 0;
        const b = el('button', { type: 'button', class: 'opt' + (look[key] === h.id ? ' on' : '') + (has ? '' : ' cost') }, [el('b', { text: h.name }), has ? null : el('span', { text: `${h.cost} scraps` })]);
        b.addEventListener('click', () => {
          if (!has) {
            if (sv.scraps < h.cost) { sfx('deny'); scr.textContent = `You need ${h.cost - sv.scraps} more scraps. Find them in rounds!`; return; }
            sv.scraps -= h.cost; sv.owned.push(h.id); sfx('scrap');
          } else sfx('click');
          look[key] = h.id; apply();
        });
        return b;
      }));
      shop('Hat', COSMETICS.hats, 'hat');
      shop('Extra', COSMETICS.extras, 'extra');
    };
    draw();
    box.appendChild(el('div', { class: 'row' }, [btn('Done', () => { alive = false; this.close(); }, 'primary')]));
  }

  // ------------------------------------------------------------ inventory (v2.9)
  // One page for all gear: you and your four equipped slots on the left, every item on the right as a
  // tile in its rarity colour, sorted rarest first. Click a tile to see it, compare it and equip it.
  loadout(tab = 'all') { return this.inventory(tab); }
  inventory(tab = 'all') {
    const sv = this.sv, g = this.game, inRaid = !!(g && g.scene === 'round');
    let alive = true;
    const box = this.panel('Inventory', 'inv', () => { alive = false; this.close(); });
    box.dataset.soft = '1';
    const look = { ...sv.look };
    const SLOTN = { tool: 'Weapon', gun: 'Sidearm', gadget: 'Gadget', armor: 'Armour' };
    const ICN = { all: 'star', tool: 'bolt', gun: 'flag', gadget: 'star', armor: 'shield' };
    const fmt = (n) => Number(n || 0).toLocaleString('en-US');
    const need = (L) => Math.round(100 * Math.pow(L, 1.4));
    // v2.40: the item panel opens on your weapon instead of an empty box
    let sel = kitItem('tool', sv.look.tool || 'racket') ? ['tool', kitItem('tool', sv.look.tool || 'racket')] : null, query = '', sortBy = 'rar';
    // left: who you are, your level and scrap, you and your equipped slots
    const L0 = sv.level || 1, xp = sv.xp || 0;
    // v2.36 Signal: three panels. You, your slots and your backpack | the stash | the picked item's details
    const left = el('div', { class: 'invl sgpanel' });
    left.appendChild(el('div', { class: 'sghead' }, [el('b', { class: 'invname', text: sv.name || charDef(storyLook(sv).char).name || 'Sarah' }), el('span', { text: `Level ${L0}` })]));
    const cv = el('canvas', { width: '220', height: '270', class: 'invfig' });
    const slotCol = el('div', { class: 'invslots' });
    left.appendChild(el('div', { class: 'invstage' }, [cv, slotCol]));
    left.appendChild(el('div', { class: 'invwho' }, [
      el('div', { class: 'invlv' }, [el('div', { class: 'lvbar' }, [el('i', { style: `width:${Math.min(100, Math.round((xp / need(L0)) * 100))}%` })]), el('em', { text: `${fmt(xp)} / ${fmt(need(L0))} xp` })]),
      el('div', { class: 'invcash' }, [icon('scrap'), el('b', { text: fmt(sv.scraps) })]),
    ]));
    // the backpack: what you carry out of a raid. At the HQ it is empty, because loot goes into the stash once you extract
    const bagN = bagSize(sv.look), bagKeys = inRaid && g.R ? (g.R.newLoot || []) : [];
    const bagRow = el('div', { class: 'invbag' });
    left.appendChild(el('div', { class: 'invbaghead' }, [el('b', { text: 'Backpack' }), el('span', { text: `${Math.min(bagKeys.length, bagN)} / ${bagN}` })]));
    left.appendChild(bagRow);
    const note = el('p', { class: 'invnote', text: inRaid ? 'Armour changes at your HQ. Weapons, sidearms and gadgets swap now.' : 'Raid loot lands in your backpack, and moves to your stash when you extract.' });
    left.appendChild(note);
    // the stash in the middle: filters, search, the grid
    const right = el('div', { class: 'invr sgpanel' });
    const tabs = el('div', { class: 'invtabs' });
    const head = el('div', { class: 'invhead sghead' });
    const search = el('input', { class: 'invsearch', type: 'text', placeholder: 'Search', 'aria-label': 'Search items' });
    const grid = el('div', { class: 'invgrid' });
    right.appendChild(head); right.appendChild(tabs); right.appendChild(search); right.appendChild(grid);
    // the item's details on the right
    const side = el('div', { class: 'invside sgpanel' });
    const sideHead = el('div', { class: 'sghead' }, [el('b', { text: 'Item' })]);
    const detail = el('div', { class: 'invdet' });
    const sideRow = el('div', { class: 'invsrow' });
    side.appendChild(sideHead); side.appendChild(detail); side.appendChild(sideRow);
    box.appendChild(el('div', { class: 'invwrap sgthree' }, [left, right, side]));
    search.addEventListener('input', () => { query = search.value.trim().toLowerCase(); drawGrid(); });
    search.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
    // the figure turns slowly and swings now and then
    const g2 = cv.getContext('2d'); let t = 0;
    const tick = () => {
      if (!alive || !cv.isConnected) return;
      t += 1 / 60; g2.clearRect(0, 0, 220, 270);
      // a lit floor disc, then your survivor in the middle, showing off the equipped weapon's own attack now and then
      const gr = g2.createRadialGradient(92, 236, 4, 92, 200, 150); gr.addColorStop(0, 'rgba(255,200,61,0.26)'); gr.addColorStop(1, 'rgba(255,200,61,0)');
      g2.fillStyle = gr; g2.fillRect(0, 0, 220, 270);
      g2.fillStyle = 'rgba(0,0,0,0.5)'; g2.beginPath(); g2.ellipse(92, 246, 54, 9, 0, 0, 7); g2.fill();
      g2.strokeStyle = 'rgba(255,200,61,0.35)'; g2.lineWidth = 1.5; g2.beginPath(); g2.ellipse(92, 246, 62, 11, 0, 0, 7); g2.stroke();
      g2.save(); g2.translate(92, 244); g2.scale(2.2, 2.2);
      try { const lk = storyLook({ ...sv, look }); drawFigure(g2, 0, 0, lk, { anim: 'idle', t, f: 1, gun: !!(look.gun && look.gun !== 'none'), noShadow: true }, charDef(lk.char)); } catch (e) { /* preview only */ }
      g2.restore(); requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    const apply = () => { sv.look = { ...look }; save(); if (this.game) this.game.updateLook(storyLook(sv)); };
    const all = () => { const out = []; for (const [sl] of KIT_SLOTS) for (const it of KIT[sl]) out.push([sl, it]); return out; };
    const ownedN = () => all().filter(([sl, it]) => kitOwned(sv, sl, it.id)).length;
    const tile = (sl, it, small = false) => {
      const rar = rarityOf(it), owned = kitOwned(sv, sl, it.id), on = kitItem(sl, look[sl]).id === it.id;
      const isNew = (sv.unseen || []).includes(sl + ':' + it.id);
      const ic = el('canvas', { width: '96', height: '96', class: 'invic' });
      try { paintKit(ic, sl, it.id, look); } catch (e) { /* decoration */ }
      const chev = el('span', { class: 'invchev' }, Array.from({ length: Math.max(1, it.r | 0) }, () => el('i')));
      const b = el('button', { type: 'button', class: 'invtile r-' + rar.id + (owned ? '' : ' locked') + (on ? ' on' : '') + (small ? ' small' : '') + (sel && sel[1] === it && sel[0] === sl ? ' sel' : ''), style: `--rc:${rar.col}`, 'aria-label': `${it.name}, ${rar.name}${owned ? '' : ', locked'}` }, [
        (it.r | 0) ? chev : null, ic, owned ? null : icon('lock', 'invlock'), on && it.id !== 'none' ? el('span', { class: 'invon', text: '✓' }) : null, isNew ? el('span', { class: 'invnew', text: 'NEW' }) : null,
        !owned && it.cost ? el('span', { class: 'invprice' }, [icon('scrap'), el('span', { text: fmt(it.cost) })]) : null,
        el('b', { class: 'invtn', text: it.name }),
      ]);
      b.addEventListener('mouseenter', () => sfx('uiHover'));
      return b;
    };
    const drawSlots = () => {
      slotCol.innerHTML = '';
      for (const [sl] of KIT_SLOTS) {
        const it = kitItem(sl, look[sl]);
        const b = tile(sl, it, true); b.classList.add('slot');
        b.appendChild(el('em', { class: 'invslab', text: SLOTN[sl] }));
        b.addEventListener('click', () => { sfx('click'); tab = sl; sel = [sl, it]; draw(); });
        slotCol.appendChild(b);
      }
    };
    const drawBag = () => {
      bagRow.innerHTML = '';
      for (let i = 0; i < bagN; i++) {
        const k = bagKeys[i]; const [sl, id] = k ? k.split(':') : [];
        const it = k ? KIT[sl] && KIT[sl].find((q) => q.id === id) : null;
        if (it) { const b = tile(sl, it, true); b.classList.add('bagslot'); b.addEventListener('click', () => { sfx('click'); sel = [sl, it]; drawGrid(); drawDetail(); }); bagRow.appendChild(b); }
        else bagRow.appendChild(el('span', { class: 'invempt' }));
      }
    };
    const drawTabs = () => {
      tabs.innerHTML = '';
      for (const k of ['all', 'tool', 'gun', 'gadget', 'armor']) {
        const n = k === 'all' ? all().filter(([sl, it]) => kitOwned(sv, sl, it.id) && !(sl === 'gun' && it.id === 'none')).length : KIT[k].filter((it) => kitOwned(sv, k, it.id) && !(k === 'gun' && it.id === 'none')).length; // v2.35: No Sidearm is not an item you own
        const b = el('button', { type: 'button', class: 'invtab' + (tab === k ? ' on' : ''), title: k === 'all' ? 'All items' : SLOTN[k] }, [icon(ICN[k]), el('span', { text: k === 'all' ? 'All' : SLOTN[k] }), el('em', { text: String(n) })]);
        b.addEventListener('click', () => { sfx('click'); tab = k; sel = null; draw(); });
        tabs.appendChild(b);
      }
      head.innerHTML = '';
      head.appendChild(el('b', { class: 'invtitle', text: inRaid ? 'Your gear' : 'Stash' }));
      if (inRaid && g.R) { const bn = (g.R.newLoot || []).length, bs = bagSize(sv.look); head.appendChild(el('span', { class: 'invstash' + (bn >= bs ? ' full' : ''), title: 'What you can carry out of this raid. Roomier gear carries more.', text: `Backpack ${bn} / ${bs}` })); { const su = stashUsed(sv), sc = stashCap(sv); head.appendChild(el('span', { class: 'invstash' + (su >= sc ? ' full' : ''), title: 'Your stash at camp, counting what is in your backpack. Backpack gear moves there when you extract.', text: `Camp ${su} / ${sc}` })); } const ds = btn('Drop 10 scrap', () => { if (g.dropScrap(10)) { this.refreshCash && this.refreshCash(box); ds.textContent = 'Dropped 10 scrap'; } else sfx('deny'); }, 'small'); ds.classList.add('invdrop'); head.appendChild(ds); }
      else { const su = stashUsed(sv), sc = stashCap(sv); head.appendChild(el('span', { class: 'invstash' + (su >= sc ? ' full' : ''), title: (sv.packs | 0) < STASH_PACKS_MAX ? 'Find Bram the Packer in a raid for more slots' : 'Bram has given you every slot he can', text: `${su} / ${sc}` })); }
      const sb = el('button', { type: 'button', class: 'invsort', text: sortBy === 'rar' ? 'Sort: Rarest first' : 'Sort: A to Z' });
      sb.addEventListener('click', () => { sfx('click'); sortBy = sortBy === 'rar' ? 'name' : 'rar'; drawTabs(); drawGrid(); });
      head.appendChild(sb);
    };
    const drawGrid = () => {
      grid.innerHTML = '';
      let list = tab === 'all' ? all() : KIT[tab].map((it) => [tab, it]);
      // v2.12: only what you actually have shows. In a raid that is your backpack: what you wear plus what you found this raid.
      const raidKeys = inRaid && g.R ? new Set(g.R.newLoot || []) : null;
      list = list.filter(([sl, it]) => kitOwned(sv, sl, it.id) && (!raidKeys || raidKeys.has(sl + ':' + it.id) || kitItem(sl, look[sl]).id === it.id));
      // v2.15: "No Sidearm" is a way to put your sidearm away, not an item, so it only shows on the Sidearm tab
      if (tab === 'all') list = list.filter(([sl, it]) => !(sl === 'gun' && it.id === 'none'));
      if (query) list = list.filter(([, it]) => it.name.toLowerCase().includes(query) || rarityOf(it).name.toLowerCase().includes(query));
      list.sort((a, b) => (kitOwned(sv, b[0], b[1].id) - kitOwned(sv, a[0], a[1].id)) || (sortBy === 'rar' ? ((b[1].r | 0) - (a[1].r | 0)) : 0) || a[1].name.localeCompare(b[1].name));
      list.forEach(([sl, it], i) => {
        const b = tile(sl, it); b.style.animationDelay = Math.min(i, 16) * 18 + 'ms';
        b.addEventListener('click', () => { sfx('click'); sel = [sl, it]; drawGrid(); drawDetail(); });
        grid.appendChild(b);
      });
      if (!list.length) grid.appendChild(el('p', { class: 'invempty', text: query ? 'Nothing matches that search.' : 'Nothing here yet. Search containers in raids to find gear.' }));
    };
    const drawDetail = () => {
      detail.innerHTML = '';
      if (sideHead.firstChild) sideHead.firstChild.textContent = sel ? sel[1].name : 'Item';
      if (!sel) { detail.appendChild(el('p', { class: 'invhint', text: 'Pick an item to see its stats and equip it.' })); return; }
      { const big = el('canvas', { width: '256', height: '140', class: 'invbig' }); try { paintKit(big, sel[0], sel[1].id, look); } catch (e) { /* decoration */ } detail.appendChild(el('div', { class: 'invbigw', style: `--rc:${rarityOf(sel[1]).col}` }, [big])); }
      const [sl, it] = sel, rar = rarityOf(it), owned = kitOwned(sv, sl, it.id), cur = kitItem(sl, look[sl]), on = cur.id === it.id;
      detail.style.setProperty('--rc', rar.col);
      const stats = el('div', { class: 'invstats' }, Object.entries(it.stats || {}).map(([k, v]) => {
        const cv0 = (cur.stats || {})[k] ?? v, d = v - cv0, mx = KIT_MAX[k] || 4;
        return el('div', { class: 'invstat' }, [el('span', { text: k }), el('i', { style: `--v:${Math.round((v / mx) * 100)}%` }), el('em', { class: d > 0 ? 'up' : d < 0 ? 'dn' : '', text: on || !d ? '' : (d > 0 ? '+' : '') + d })]);
      }));
      let act;
      if (on) act = el('span', { class: 'invstate', text: 'Equipped' });
      else if (owned) act = btn(inRaid && sl === 'armor' ? 'Equip at HQ' : 'Equip', () => {
        if (inRaid && sl === 'armor') { sfx('deny'); return; }
        look[sl] = it.id; apply(); sfx('buy'); draw();
      }, 'primary');
      else if (it.cost) act = btn(`Buy · ${fmt(it.cost)}`, () => {
        if (sv.scraps < it.cost) { sfx('deny'); note.textContent = `You need ${fmt(it.cost - sv.scraps)} more scrap for the ${it.name}.`; return; }
        if (stashFull(sv)) { sfx('deny'); note.textContent = `Your stash is full (${stashCap(sv)} slots). Scrap something in the inventory to make room, or find Bram the Packer in a raid for more room.`; return; }
        sv.scraps -= it.cost; sv.owned.push(sl + ':' + it.id); if (!(inRaid && sl === 'armor')) look[sl] = it.id; apply(); sfx('buy'); note.textContent = `Bought the ${it.name}.`; draw(); this.refreshCash(box);
      }, 'primary');
      else act = el('span', { class: 'invstate lock', text: 'Find it in chests or trade for it' });
      detail.appendChild(el('div', { class: 'invdh' }, [el('em', { text: `${rar.name} ${SLOTN[sl].toLowerCase()}` }), on ? el('span', { class: 'invdon', text: 'Equipped' }) : null, el('p', { text: it.desc })]));
      detail.appendChild(stats);
      // v2.11: break down anything you own (not your starter kit or what you have on) to free a stash slot
      let scrapB = null;
      if (owned && !on && it.cost !== 0 && it.id !== 'popgun') {
        const back = SALVAGE[Math.max(0, Math.min(5, it.r | 0))];
        let armed = false;
        scrapB = btn(`Scrap · +${fmt(back)}`, () => {
          if (!armed) { armed = true; scrapB.textContent = `Press again to scrap the ${it.name}`; sfx('click'); return; }
          const got = scrapItem(sv, sl, it.id); save();
          sfx('scrap'); note.textContent = `Scrapped the ${it.name} for +${fmt(got)} scrap. Stash ${stashUsed(sv)} / ${stashCap(sv)}.`;
          sel = null; draw(); this.refreshCash(box);
        });
        scrapB.classList.add('invscrap');
      }
      // v2.13: in a raid you can drop what you found here, and pick it up again
      let dropB = null;
      if (inRaid && g && g.R && (g.R.newLoot || []).includes(sl + ':' + it.id) && !on) dropB = btn('Drop', () => { if (g.dropItem(sl, it.id)) { sfx('click'); sel = null; note.textContent = `Dropped the ${it.name}. Walk over it to pick it up again.`; draw(); } }, 'small');
      detail.appendChild(el('div', { class: 'invact' }, [dropB, scrapB, act]));
    };
    const draw = () => {
      drawSlots(); drawBag(); drawTabs(); drawGrid(); drawDetail();
      if (sv.unseen && sv.unseen.length) { const keep = sv.unseen.filter((k) => !(tab === 'all' || k.startsWith(tab + ':'))); if (keep.length !== sv.unseen.length) { setTimeout(() => { sv.unseen = keep; save(); }, 50); } }
    };
    draw();
    // equip the rarest thing you own in every slot (armour waits for the HQ during a raid)
    const best = btn('Equip best', () => {
      let n = 0;
      for (const [sl] of KIT_SLOTS) {
        if (inRaid && sl === 'armor') continue;
        const own = KIT[sl].filter((it) => kitOwned(sv, sl, it.id) && it.id !== 'none').sort((a, b) => (b.r | 0) - (a.r | 0));
        // overnight: an owned sidearm (the Cork Pop Gun is Common too) now replaces "No Sidearm"
        const cur = kitItem(sl, look[sl]);
        if (own[0] && look[sl] !== own[0].id && ((own[0].r | 0) > (cur.r | 0) || cur.id === 'none')) { look[sl] = own[0].id; n++; }
      }
      if (n) { apply(); sfx('buy'); note.textContent = `Equipped your rarest gear in ${n} slot${n === 1 ? '' : 's'}.`; } else { sfx('deny'); note.textContent = 'You already have your rarest gear on.'; }
      draw();
    });
    sideRow.appendChild(el('span', { class: 'invkeys hidekeys', text: '1 to 5: filters' })); sideRow.appendChild(el('div', { class: 'row' }, [best, btn('Done', () => { alive = false; sfx('uiClose'); this.close(); }, 'primary')]));
    const keys = (e) => {
      if (!alive || !box.isConnected) { window.removeEventListener('keydown', keys); return; }
      if (document.activeElement === search) return;
      const k = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].indexOf(e.code);
      if (k >= 0) { tab = ['all', 'tool', 'gun', 'gadget', 'armor'][k]; sel = null; sfx('click'); draw(); }
    };
    window.addEventListener('keydown', keys);
    return box;
  }
  // v2.9: traders you rescued. Each one sells six items from their trade, and the stock changes every day.
  // v2.13: Marlo's decorations for your HQ
  decorShop() {
    const sv = this.sv; sv.decor = sv.decor || [];
    if (!(sv.dealers || []).includes('decor')) { if (this.game) this.game.toast('Empty stall: rescue Marlo the Decorator in Chapter 4'); return; }
    const box = this.panel("Marlo's Decor", 'decor', () => this.close());
    box.dataset.soft = '1';
    const fmt = (n) => Number(n || 0).toLocaleString('en-US');
    const cash = el('b', { text: fmt(sv.scraps) });
    box.appendChild(el('div', { class: 'dchead' }, [el('span', { text: `${sv.decor.length} of ${DECOR.length} in your HQ` }), el('span', { class: 'invcash' }, [icon('scrap'), cash])]));
    const grid = el('div', { class: 'dcgrid' });
    let tick = 0, alive = true;
    const cvs = [];
    const draw = () => {
      grid.innerHTML = '';
      for (const d of DECOR) {
        const have = sv.decor.includes(d.id), can = (sv.scraps | 0) >= d.price;
        const cv = el('canvas', { class: 'dccv', width: '150', height: '100' }); cvs.push([cv, d.id]);
        const b = el('button', { class: 'dccard' + (have ? ' have' : can ? '' : ' poor'), type: 'button', onclick: (e) => {
          e.preventDefault();
          if (have) { sfx('click'); return; }
          if (!can) { sfx('deny'); if (this.game) this.game.toast(`You need ${fmt(d.price)} scrap for the ${d.name}`); return; }
          sv.scraps -= d.price; sv.decor.push(d.id); save(); sfx('buy'); cash.textContent = fmt(sv.scraps); draw();
          if (this.game) this.game.toast(`${d.name} is in your HQ now`);
        } }, [cv, el('b', { text: d.name }), el('small', { text: d.desc }), el('span', { class: 'dcprice', text: have ? 'In your HQ' : `${fmt(d.price)} scrap` })]);
        grid.appendChild(b);
      }
    };
    draw();
    box.appendChild(grid);
    box.appendChild(el('div', { class: 'row' }, [btn('Done', () => { alive = false; this.close(); }, 'primary')]));
    const loop = () => {
      if (!alive || !box.isConnected) return;
      tick += 1 / 60;
      for (const [cv, id] of cvs) { if (!cv.isConnected) continue; const g2 = cv.getContext('2d'); g2.clearRect(0, 0, 150, 100); g2.save(); const big = id === 'lights' || id === 'rug' || id === 'neon' || id === 'couch'; const k = big ? 0.75 : 1; g2.translate(75, 92); g2.scale(k, k); const lift = { poster: 76, trophy: 49, neon: 113, lights: 0 }[id] || 0; if (id === 'lights') { g2.translate(-19 * 32, 150); } drawDecor(g2, id, 0, lift + 0, tick); g2.restore(); }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  traders(focus = null) {
    const sv = this.sv; sv.dealers = sv.dealers || [];
    let alive = true;
    const box = this.panel('Traders', 'inv trade', () => { alive = false; this.close(); });
    box.dataset.soft = '1';
    const fmt = (n) => Number(n || 0).toLocaleString('en-US');
    const SLOTN = { tool: 'Weapon', gun: 'Sidearm', gadget: 'Gadget', armor: 'Armour' };
    let cur = dealerById(focus) || DEALERS.find((d) => sv.dealers.includes(d.id)) || DEALERS[0];
    let sel = null;
    const left = el('div', { class: 'invl tradel' });
    const cash = el('div', { class: 'invcash' }, [icon('scrap'), el('b', { text: fmt(sv.scraps) })]);
    left.appendChild(el('div', { class: 'invwho' }, [el('b', { class: 'invname', text: 'Trader Row' }), el('small', { class: 'tsub', text: `${DEALERS.filter((d) => sv.dealers.includes(d.id)).length + (sv.dealers.includes(DECOR_DEALER.id) ? 1 : 0)} of ${DEALERS.length + 1} rescued` }), cash]));
    const list = el('div', { class: 'tlist' });
    left.appendChild(list);
    const right = el('div', { class: 'invr' });
    const head = el('div', { class: 'thead' });
    const grid = el('div', { class: 'invgrid tgrid' });
    const detail = el('div', { class: 'invdet' });
    right.appendChild(head); right.appendChild(grid); right.appendChild(detail);
    box.appendChild(el('div', { class: 'invwrap' }, [left, right]));
    const portrait = (d, cv, big) => {
      const g2 = cv.getContext('2d'); const W = cv.width, H = cv.height;
      g2.clearRect(0, 0, W, H);
      const gr = g2.createRadialGradient(W / 2, H * 0.95, 4, W / 2, H * 0.6, W); gr.addColorStop(0, d.col + '55'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g2.fillStyle = gr; g2.fillRect(0, 0, W, H);
      g2.save(); g2.translate(W / 2, H + (big ? -4 : 22)); const k = big ? 2.3 : 1.75; g2.scale(k, k);
      try { drawFigure(g2, 0, 0, d.look, { anim: 'idle', t: 1.3, f: 1, noRacket: true, night: sv.dealers.includes(d.id) ? 0 : 0.75 }, d.cd); } catch (e) { /* art only */ }
      g2.restore();
    };
    const drawList = () => {
      list.innerHTML = '';
      for (const d of DEALERS) {
        const have = sv.dealers.includes(d.id);
        const cv = el('canvas', { width: '64', height: '72', class: 'tpic' });
        portrait(d, cv, false);
        const b = el('button', { type: 'button', class: 'tdeal' + (d === cur ? ' on' : '') + (have ? '' : ' locked'), style: `--rc:${d.col}`, 'aria-label': `${d.name}, ${d.role}` }, [
          cv, el('span', { class: 'tdt' }, [el('b', { text: d.name }), el('em', { text: d.role }), el('small', { text: have ? `Sells ${d.short.toLowerCase()}` : `Held by the Korp in Chapter ${d.ch}` })]),
          have ? null : icon('lock', 'invlock'),
        ]);
        b.addEventListener('click', () => { sfx('click'); cur = d; sel = null; draw(); });
        b.addEventListener('mouseenter', () => sfx('uiHover'));
        list.appendChild(b);
      }
      // v2.15: Marlo the Decorator is part of Trader Row too, and opens the decorations shop
      { const d = DECOR_DEALER, have = sv.dealers.includes(d.id);
        const cv = el('canvas', { width: '64', height: '72', class: 'tpic' }); portrait(d, cv, false);
        const b = el('button', { type: 'button', class: 'tdeal' + (have ? '' : ' locked'), style: `--rc:${d.col}`, 'aria-label': `${d.name}, ${d.role}` }, [
          cv, el('span', { class: 'tdt' }, [el('b', { text: d.name }), el('em', { text: d.role }), el('small', { text: have ? 'Sells HQ decorations' : `Held by the Korp in Chapter ${d.ch}` })]),
          have ? null : icon('lock', 'invlock'),
        ]);
        b.addEventListener('click', () => { if (have) { sfx('click'); alive = false; this.decorShop(); } else sfx('deny'); });
        list.appendChild(b); }
    };
    const drawRight = () => {
      head.innerHTML = ''; grid.innerHTML = ''; detail.innerHTML = '';
      const have = sv.dealers.includes(cur.id);
      detail.style.display = have ? '' : 'none';
      head.style.setProperty('--rc', cur.col);
      head.appendChild(el('div', {}, [el('em', { text: cur.role }), el('b', { text: cur.name })]));
      head.appendChild(el('span', { class: 'trest', text: have ? `New stock in ${restockIn()}` : 'Not rescued yet' }));
      if (!have) {
        const big = el('canvas', { width: '180', height: '170', class: 'tbig' }); portrait(cur, big, true);
        grid.classList.add('empty');
        grid.appendChild(el('div', { class: 'tlocked' }, [big, el('div', {}, [el('b', { text: `Rescue ${cur.name} in Chapter ${cur.ch}` }), el('p', { text: cur.line }), el('p', { class: 'hint', text: `Find ${cur.name} tied up somewhere in the chapter, press E to cut the ropes, then get out alive. ${cur.name} will set up shop here in your HQ.` })])]));
        return;
      }
      grid.classList.remove('empty');
      // v2.33: tinkerers at your camp get you a discount
      const disc = campDiscount(sv), stock = dealerStock(cur).map((q) => ({ ...q, price: Math.max(1, Math.round(q.price * (1 - disc))) }));
      stock.forEach(({ slot, it, price, rar }, i) => {
        const owned = kitOwned(sv, slot, it.id);
        const ic = el('canvas', { width: '96', height: '96', class: 'invic' });
        try { paintKit(ic, slot, it.id, sv.look); } catch (e) { /* decoration */ }
        const b = el('button', { type: 'button', class: 'invtile r-' + rar.id + (owned ? ' sold' : '') + (sel && sel.it === it ? ' sel' : ''), style: `--rc:${rar.col};animation-delay:${i * 30}ms`, 'aria-label': `${it.name}, ${rar.name}, ${price} scrap` }, [
          (it.r | 0) ? el('span', { class: 'invchev' }, Array.from({ length: it.r | 0 }, () => el('i'))) : null, ic,
          owned ? el('span', { class: 'invon', text: '✓' }) : el('span', { class: 'invprice' + (sv.scraps < price ? ' short' : '') }, [icon('scrap'), el('span', { text: fmt(price) })]),
          el('b', { class: 'invtn', text: it.name }),
        ]);
        b.addEventListener('click', () => { sfx('click'); sel = { slot, it, price, rar }; drawRight(); });
        b.addEventListener('mouseenter', () => sfx('uiHover'));
        grid.appendChild(b);
      });
      if (!sel) { detail.appendChild(el('p', { class: 'invhint', text: `"${cur.hi[new Date().getDate() % cur.hi.length]}"` })); return; }
      const { slot, it, price, rar } = sel, owned = kitOwned(sv, slot, it.id);
      detail.style.setProperty('--rc', rar.col);
      const stats = el('div', { class: 'invstats' }, Object.entries(it.stats || {}).map(([k, v]) => el('div', { class: 'invstat' }, [el('span', { text: k }), el('i', { style: `--v:${Math.round((v / (KIT_MAX[k] || 4)) * 100)}%` }), el('em', { text: '' })])));
      const act = owned ? el('span', { class: 'invstate', text: 'You own this' }) : btn(`Buy · ${fmt(price)}`, () => {
        if (sv.scraps < price) { sfx('deny'); msg.textContent = `You need ${fmt(price - sv.scraps)} more scrap for the ${it.name}.`; return; }
        if (stashFull(sv)) { sfx('deny'); msg.textContent = `Your stash is full (${stashCap(sv)} slots). Scrap something in the inventory to make room, or find Bram the Packer in a raid for more room.`; return; }
        sv.scraps -= price; sv.found = sv.found || []; sv.found.push(slot + ':' + it.id); save();
        sfx('buy'); msg.textContent = `${cur.name}: "Pleasure doing business." The ${it.name} is in your inventory.`;
        const cb = cash && cash.querySelector ? cash.querySelector('b') : null; if (cb) cb.textContent = fmt(sv.scraps); drawRight();
      }, 'primary');
      const msg = el('p', { class: 'tmsg' });
      detail.appendChild(el('div', { class: 'invdh' }, [el('em', { text: `${rar.name} ${SLOTN[slot]}` }), el('b', { text: it.name }), el('p', { text: it.desc })]));
      detail.appendChild(stats);
      detail.appendChild(el('div', { class: 'invact' }, [act]));
      detail.appendChild(msg);
    };
    const draw = () => { if (!alive) return; drawList(); drawRight(); };
    draw();
    box.appendChild(el('div', { class: 'row' }, [btn('Done', () => { alive = false; sfx('uiClose'); this.close(); }, 'primary')]));
    return box;
  }
  refreshCash(box) { const b = box.querySelector('.invcash b'); if (b) b.textContent = Number(this.sv.scraps || 0).toLocaleString('en-US'); }

  // ------------------------------------------------------------ comic pages
  pages() {
    const sv = this.sv;
    const box = this.panel(`Comic Pages · ${sv.pages.length} of ${PAGES.length}`, 'pages', () => this.close());
    box.dataset.soft = '1';
    // v2.12: the pages are photos of fimi's own comics; tap one to read it big
    const grid = el('div', { class: 'pgrid real' });
    for (const p of PAGES) {
      const got = sv.pages.includes(p.n);
      const card = el('button', { type: 'button', class: 'page' + (got ? ' got' : ''), 'aria-label': got ? `Page ${p.n}, ${p.title}` : `Page ${p.n}, not found yet` }, got
        ? [el('img', { src: p.img, alt: `Comic page ${p.n}: ${p.title}`, loading: 'lazy' }), el('b', { text: `${p.n}. ${p.title}` })]
        : [el('div', { class: 'pghole', text: '?' }), el('b', { text: `${p.n}. Not found yet` })]);
      card.addEventListener('click', () => {
        if (!got) { sfx('deny'); return; }
        sfx('page');
        const big = el('div', { class: 'pgbig' }, [el('img', { src: p.img, alt: `Comic page ${p.n}: ${p.title}` }), el('p', { text: `${p.n}. ${p.title}: ${p.lines[0]}` })]);
        big.addEventListener('click', () => big.remove());
        box.appendChild(big);
      });
      grid.appendChild(card);
    }
    box.appendChild(grid);
    box.appendChild(el('div', { class: 'row' }, [btn('Close', () => this.close(), 'primary')]));
  }

  // ------------------------------------------------------------ settings
  settings() {
    const sv = this.sv, st = sv.settings;
    const box = this.panel('Settings', 'settings', () => this.close());
    box.dataset.soft = '1';
    const slider = (label, key) => {
      const i = el('input', { type: 'range', min: '0', max: '1', step: '0.05' });
      i.value = st[key];
      i.addEventListener('input', () => { st[key] = +i.value; setVolumes(st.sfx, st.music); save(); });
      i.addEventListener('change', () => sfx('click'));
      return el('label', { class: 'set' }, [el('span', { text: label }), i]);
    };
    const choice = (label, key, opts, after) => {
      const wrap = el('div', { class: 'set' }, [el('span', { text: label })]);
      const g = el('div', { class: 'seg' });
      for (const [v, t] of opts) {
        // overnight: the on/off state of each choice is now told to screen readers too
        const b = el('button', { type: 'button', class: st[key] === v ? 'on' : '', text: t, 'aria-pressed': st[key] === v ? 'true' : 'false' });
        b.addEventListener('click', () => { sfx('click'); st[key] = v; save(); for (const x of g.children) { x.classList.remove('on'); x.setAttribute('aria-pressed', 'false'); } b.classList.add('on'); b.setAttribute('aria-pressed', 'true'); after && after(); });
        g.appendChild(b);
      }
      wrap.appendChild(g);
      return wrap;
    };
    box.append(
      slider('Music', 'music'),
      slider('Sound effects', 'sfx'),
      choice('Screen shake', 'shake', [[true, 'On'], [false, 'Off']]),
      choice('Graphics', 'quality', [['auto', 'Auto'], ['high', 'High'], ['low', 'Fast']]),
      choice('Look', 'pixel', [['on', 'Pixel'], ['off', 'Smooth']]),
      choice('Frame rate', 'fps', [['off', 'Hide'], ['on', 'Show']]),
      choice('UI scale', 'uiScale', [[0.85, 'Small'], [1, 'Normal'], [1.12, 'Big'], [1.25, 'Bigger']], () => this.app.fit && this.app.fit()),
      choice('Touch buttons', 'touch', [['auto', 'Auto'], ['on', 'Show'], ['off', 'Hide']], () => this.app.applyTouch()),
      choice('Chapter cutscenes', 'cutscenes', [['first', 'First time'], ['always', 'Always'], ['off', 'Off']]),
    );
    const reset = btn('Reset my progress', () => {
      if (reset.dataset.armed) { resetSave(); location.reload(); return; }
      reset.dataset.armed = '1'; reset.textContent = 'Tap again to wipe everything';
    }, 'danger small');
    box.appendChild(el('div', { class: 'row setfoot' }, [reset, el('span', { class: 'grow' }), btn('Done', () => this.close(), 'primary')]));
  }

  controls() {
    // v2.40: the controls grouped by what you are doing, with every key drawn as a keycap, in two columns
    const box = this.panel('Controls', 'controls', () => this.close());
    box.dataset.soft = '1';
    // [action, note, keyboard, controller, touch]. Capitalised words and symbols are keys, lower case words are plain text.
    // Keep in step with KEYMAP and the gamepad buttons in input.js.
    const has = (id) => (this.sv.abilities || []).includes(id);
    const abil = (id, note, ...k) => [ABILITIES[id].verb, has(id) ? note : `Unlocks in chapter ${CHAPTERS.find((c) => c.reward === id).n}`, ...k, !has(id)];
    const groups = [
      ['Move', [
        ['Move', '', 'A D or ← →', 'Stick', 'Stick'], ['Jump', '', 'Space or W ↑ Z', 'A', 'Jump'], ['Crouch and sneak', 'Harder to spot. Gets you under high lasers', 'hold S or ↓', 'hold Stick ↓', 'hold Stick ↓'],
      ]],
      ['Abilities', [
        abil('dash', 'Works in the air', 'Shift or L C', 'B', 'Dash'), abil('walljump', 'Hold toward a wall, then jump', 'Space', 'A', 'Jump'),
        abil('grapple', 'Near a hook. Jump to let go', 'F or I', 'LB', 'Rope'), abil('double', 'Jump again in the air', 'Space', 'A', 'Jump'),
      ]],
      ['Fight', [
        ['Swing', 'Hold to charge some weapons', 'Left-click or J X', 'X', 'Hit'], ['Fire sidearm', '', 'Right-click or H U', 'RT', 'Shoot'], ['Use gadget', '', 'G or K', 'RB', 'Gadget'],
        ['Throw scrap', 'A lure, costs 10. Hold to throw further, Swing to put it away', 'hold T or O', 'hold Stick-press', 'hold Throw'],
      ]],
      ['Items and people', [
        ['Use, pick up, hide, talk', 'Hold to search', 'E or Enter', 'Y', 'Use'], ['Pick a reply', '', '1 to 3', '', 'tap it'], ['Hotbar slots', '', '1 to 5', '', ''], ['Drop item', '', 'Q', 'LT', 'Drop'], ['Inventory', '', 'M', '', 'Bag'],
      ]],
      ['Map and team', [
        ['Map', 'Press again to zoom in on your area', 'Tab', 'View', 'Map'], ['Zoom, move, mark the map', '', 'Scroll drag or click', '', ''], ['Ping what is ahead', 'Your team sees it', 'V or N', '', 'Ping'], ['Emotes and callouts', '', 'B', '', ':)'], ['Pause', '', 'Esc or P', 'Menu', 'II'],
      ]],
    ];
    const caps = (str) => el('span', { class: 'ckeys' }, str.split(' ').map((k) => el(/^[a-z]/.test(k) ? 'i' : 'kbd', { text: k.replace('-', ' ') })));
    const list = el('div', { class: 'cgrid' });
    const show = (dev) => {
      list.replaceChildren(...groups.map(([title, rows]) => el('section', { class: 'cgroup sgpanel' }, [
        el('h3', { text: title }),
        ...rows.filter((r) => r[dev]).map((r) => el('div', { class: 'crow' + (r[5] ? ' locked' : '') }, [
          el('span', { class: 'cact' }, [el('b', { text: r[0] }), r[1] ? el('small', { text: r[1] }) : null]), caps(r[dev]),
        ])),
      ])));
      for (const b of seg.children) { b.classList.toggle('on', b.dev === dev); b.setAttribute('aria-pressed', b.dev === dev); }
    };
    const seg = el('div', { class: 'seg' }, [['Keyboard', 2], ['Controller', 3], ['Touch', 4]].map(([t, dev]) => {
      const b = el('button', { type: 'button', text: t, onclick: (e) => { e.preventDefault(); sfx('click'); show(dev); } });
      b.dev = dev;
      return b;
    }));
    const pad = navigator.getGamepads && [...navigator.getGamepads()].some(Boolean);
    show(document.body.classList.contains('tdev') ? 4 : pad ? 3 : 2);
    box.append(el('div', { class: 'ctop' }, [seg, btn('Done', () => this.close(), 'primary')]), list);
  }

  // v2.14: what you say back in a conversation: a row of choices under the play area (click, tap or press 1 to 3)
  convoChoices(name, opts, onPick, onClose, notice) {
    this.closeConvo();
    const bar = this._convo = el('div', { class: 'convo' });
    bar.appendChild(el('div', { class: 'cvhead' }, [el('b', { text: name || '' }), el('span', { text: 'Pick what to say' })]));
    // v2.34: a talk whose answers are final says so on every choice
    if (notice) bar.appendChild(el('div', { class: 'cvnote', text: notice }));
    const pick = (i) => { const o = opts[i]; if (!o) return; if (o.off) { sfx('deny'); return; } sfx('click'); this.closeConvo(); onPick(i); };
    opts.forEach((o, i) => bar.appendChild(el('button', { class: 'cvopt' + (o.off ? ' off' : ''), type: 'button', onclick: (e) => { e.preventDefault(); pick(i); } }, [
      el('span', { class: 'cvn', text: String(i + 1) }), el('span', { class: 'cvb' }, [el('b', { text: o.label }), o.sub ? el('small', { text: o.sub }) : null]),
    ])));
    this.root.appendChild(bar);
    const kd = (e) => {
      if (!bar.isConnected) { window.removeEventListener('keydown', kd, true); return; }
      if (this.stack.length) return;
      const n = /^Digit([1-9])$/.exec(e.code) || /^Numpad([1-9])$/.exec(e.code);
      if (n && opts[+n[1] - 1]) { e.preventDefault(); e.stopPropagation(); pick(+n[1] - 1); }
      else if (e.code === 'Escape') { e.preventDefault(); e.stopPropagation(); this.closeConvo(); if (onClose) onClose(); }
    };
    bar._kd = kd;
    window.addEventListener('keydown', kd, true);
  }
  closeConvo() { const b = this._convo; if (b) { window.removeEventListener('keydown', b._kd, true); b.remove(); this._convo = null; } }

  // v2.13: a small pick-one pop-up (click, tap or press 1, 2, 3)
  choice(title, text, opts) {
    const box = this.panel(title, 'choice', () => this.close());
    box.dataset.soft = '1';
    if (text) box.appendChild(el('p', { class: 'chtext', text }));
    const list = el('div', { class: 'chlist' });
    const pick = (o) => { if (o.off) { sfx('deny'); return; } this.close(); if (o.on) o.on(); };
    opts.forEach((o, i) => {
      const b = el('button', { class: 'chopt' + (o.off ? ' off' : ''), type: 'button', onclick: (e) => { e.preventDefault(); sfx('click'); pick(o); } }, [
        el('span', { class: 'chn', text: String(i + 1) }), el('span', { class: 'chb' }, [el('b', { text: o.label }), o.sub ? el('small', { text: o.sub }) : null]),
      ]);
      if (o.off) b.setAttribute('aria-disabled', 'true');
      list.appendChild(b);
    });
    box.appendChild(list);
    const kd = (e) => {
      if (!box.isConnected) { window.removeEventListener('keydown', kd, true); return; }
      const n = /^Digit([1-9])$/.exec(e.code) || /^Numpad([1-9])$/.exec(e.code);
      if (n && opts[+n[1] - 1]) { e.preventDefault(); e.stopPropagation(); pick(opts[+n[1] - 1]); }
      else if (e.code === 'Escape') { e.stopPropagation(); this.close(); }
    };
    window.addEventListener('keydown', kd, true);
    if (this.game) this.game.paused = false;
  }

  emotePicker(emotes, onPick) {
    const box = this.panel('Emotes', 'emotes', () => this.close());
    box.dataset.soft = '1';
    const g = el('div', { class: 'egrid' });
    emotes.forEach((e, i) => g.appendChild(btn(e, () => { this.close(); onPick(i); })));
    box.appendChild(g);
  }

  showError(text) {
    const box = this.panel('Hmm', 'conn');
    box.appendChild(el('p', { text }));
    box.appendChild(el('div', { class: 'row' }, [btn('OK', () => this.close(), 'primary')]));
  }
}
