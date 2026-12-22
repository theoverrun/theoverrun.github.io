// The Overrun — world: rooms, tile map, zone gates and the Enforcer's navigation graph.
import { CELL_W, CELL_H, TILE } from './config.js';

export const T_EMPTY = 0;
export const T_SOLID = 1;
export const T_ONEWAY = 2;
export const T_SPIKE = 3;

// ---------------------------------------------------------------------------
// Room builder
// ---------------------------------------------------------------------------
class RoomBuilder {
  constructor(def) {
    this.def = def;
    this.w = def.cw * CELL_W;
    this.h = def.ch * CELL_H;
    this.g = new Uint8Array(this.w * this.h);
    this.objects = [];
    this.deco = [];
  }
  set(x, y, t) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.g[y * this.w + x] = t;
  }
  get(x, y) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return T_SOLID;
    return this.g[y * this.w + x];
  }
  rect(x, y, w, h, t) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, t);
  }
  block(x, y, w, h) { this.rect(x, y, w, h, T_SOLID); }
  clear(x, y, w, h) { this.rect(x, y, w, h, T_EMPTY); }
  plat(x, y, w) { this.rect(x, y, w, 1, T_ONEWAY); }
  spikes(x, y, w) { this.rect(x, y, w, 1, T_SPIKE); }
  anchor(x, y) { this.objects.push({ type: 'anchor', x, y }); }
  closet(x, y, kind = 'closet') { this.objects.push({ type: 'closet', x, y, kind }); }
  crate(x, y) { this.objects.push({ type: 'crate', x, y }); }
  scrap(x, y) { this.objects.push({ type: 'scrap', x, y }); }
  page(n, x, y) { this.objects.push({ type: 'page', n, x, y }); }
  d(kind, x, y, w = 1, h = 1, extra = {}) { this.deco.push({ kind, x, y, w, h, ...extra }); }

  frame() {
    const { w, h } = this;
    this.block(0, 0, w, h);
    this.clear(1, 1, w - 2, h - 3);
  }
  openings() {
    const { w, h } = this;
    const opens = this.def.open || [];
    const drop = this.def.drop || [];
    for (const o of opens) {
      const side = o[0];
      const idx = parseInt(o.slice(1), 10) || 0;
      if (side === 'L' || side === 'R') {
        const x = side === 'L' ? 0 : w - 1;
        const y0 = idx * CELL_H + 11;
        this.clear(x, y0, 1, 4);
        if (idx < this.def.ch - 1) {
          // upper cell: add a landing ledge so players can stand when they enter
          const lx = side === 'L' ? 1 : w - 5;
          this.block(lx, idx * CELL_H + 15, 4, 2);
        }
      } else {
        const x0 = idx * CELL_W + 13;
        const isDrop = drop.includes(o);
        if (side === 'T') {
          this.clear(x0, 0, 4, 1);
          if (!isDrop) this.plat(x0, 0, 4);
        } else {
          this.clear(x0, h - 2, 4, 2);
          if (!isDrop) this.plat(x0, h - 2, 4);
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Room definitions. Coordinates are local tiles. Floor surface of a bottom cell is row h-2.
// ---------------------------------------------------------------------------
const ROOMS = [
  // ===================== ZONE 1: THE HIGHWAY =====================
  {
    id: 'H1', name: 'Crash Site', zone: 1, cx: 0, cy: 2, cw: 1, ch: 1, theme: 'highway', open: ['R0'],
    build(b) {
      b.block(20, 12, 5, 3); b.d('truck', 20, 12, 5, 3);
      b.block(3, 13, 2, 2); b.d('cone', 3, 13, 2, 2);
      b.plat(4, 10, 4); b.d('lamp', 5, 10, 1, 5);
      b.plat(8, 7, 5); b.d('sign', 8, 4, 5, 3, { text: 'EXIT 9' });
      b.closet(26, 15, 'dumpster');
      b.scrap(6, 10); b.scrap(12, 7); b.scrap(22, 12); b.scrap(27, 12); b.scrap(17, 15);
      b.page(1, 10, 7);
      b.d('skid', 9, 15, 12, 1);
    },
  },
  {
    id: 'H2', name: 'Overpass', zone: 1, cx: 1, cy: 2, cw: 2, ch: 1, theme: 'highway', open: ['L0', 'R0', 'B0', 'B1'],
    build(b) {
      b.block(4, 4, 1, 8); b.plat(1, 3, 4); b.page(3, 2, 3);
      b.block(17, 13, 3, 2); b.block(19, 11, 2, 4); b.d('stairs', 17, 11, 4, 4);
      b.block(21, 8, 20, 2); b.d('deck', 21, 8, 20, 7);
      b.block(26, 7, 3, 1); b.d('car', 26, 6, 3, 1, { color: '#5b9bd5' });
      b.block(34, 7, 3, 1); b.d('car', 34, 6, 3, 1, { color: '#e8c227' });
      b.plat(44, 5, 5); b.d('sign', 44, 2, 5, 3, { text: 'ENLINEMENT' });
      // way back up onto the overpass deck from the road below
      b.plat(41, 12, 4); b.d('scaffold', 41, 12, 4, 3);
      b.closet(52, 15, 'dumpster');
      b.scrap(24, 8); b.scrap(30, 8); b.scrap(38, 8); b.scrap(47, 5); b.scrap(55, 15); b.scrap(9, 15);
      b.d('lamp', 50, 10, 1, 5); b.d('barrier', 6, 14, 3, 1); b.d('poster', 52, 7, 3, 3);
    },
  },
  {
    id: 'H3', name: 'Underpass', zone: 1, cx: 1, cy: 3, cw: 1, ch: 1, theme: 'tunnel', dark: 0.45, open: ['T0', 'R0'],
    build(b) {
      b.block(1, 11, 4, 1); b.d('pipe', 1, 11, 4, 1);
      b.crate(4, 12); b.crate(4, 13); b.crate(4, 14);
      b.plat(6, 11, 4); b.plat(10, 7, 4); b.plat(13, 3, 6);
      b.spikes(20, 14, 4);
      b.block(26, 13, 3, 2); b.plat(23, 9, 4); b.page(2, 24, 9);
      b.scrap(2, 15); b.scrap(8, 11); b.scrap(12, 7); b.scrap(27, 12); b.scrap(16, 15);
      b.d('graffiti', 8, 12, 6, 2); b.d('puddle', 14, 15, 4, 1);
    },
  },
  {
    id: 'H5', name: 'Bus Wreck', zone: 1, cx: 2, cy: 3, cw: 1, ch: 1, theme: 'highway', open: ['L0', 'T0'],
    build(b) {
      b.block(8, 10, 15, 1); b.block(22, 11, 1, 4); b.block(8, 11, 1, 1); b.d('bus', 8, 10, 15, 5);
      b.block(4, 13, 2, 2);
      b.plat(12, 6, 6); b.plat(13, 2, 5);
      b.closet(25, 15, 'dumpster');
      b.crate(27, 14);
      b.plat(24, 12, 4); b.d('scaffold', 24, 12, 4, 3);
      b.scrap(10, 15); b.scrap(14, 6); b.scrap(16, 2); b.scrap(28, 15); b.scrap(11, 10);
    },
  },
  {
    id: 'H4', name: 'Gas Station', zone: 1, cx: 3, cy: 2, cw: 1, ch: 1, theme: 'highway', open: ['L0', 'R0'],
    build(b) {
      b.block(8, 8, 15, 1); b.block(8, 9, 1, 3); b.block(22, 9, 1, 6); b.d('station', 8, 8, 15, 7);
      b.plat(10, 12, 4); b.plat(17, 12, 4); b.d('shelf', 10, 12, 4, 3); b.d('shelf', 17, 12, 4, 3);
      b.plat(3, 12, 2); b.d('pump', 3, 12, 2, 3); // v2.16: walk past the pump, or hop up on top of it
      b.plat(24, 12, 4); b.d('scaffold', 24, 12, 4, 3);
      b.plat(5, 9, 3); b.d('awning', 5, 9, 3, 1);
      b.closet(26, 15, 'portapotty');
      b.scrap(6, 9); b.scrap(14, 8); b.scrap(12, 15); b.scrap(24, 15);
      b.d('sign', 10, 5, 8, 3, { text: 'GAS' });
    },
  },
  // ===================== ZONE 2: THE HOUSES =====================
  {
    id: 'S1', name: 'Main Street', zone: 2, cx: 4, cy: 2, cw: 1, ch: 1, theme: 'street', open: ['L0', 'R0'],
    build(b) {
      b.block(3, 13, 2, 2); b.plat(5, 10, 3); b.d('lamp', 6, 10, 1, 5);
      b.block(9, 13, 4, 2); b.d('car', 9, 12, 4, 2, { color: '#4fae5b' });
      b.block(15, 12, 2, 3); b.plat(18, 10, 5); b.d('busstop', 18, 10, 5, 5);
      b.closet(25, 15, 'phonebooth');
      b.scrap(6, 10); b.scrap(11, 13); b.scrap(21, 10); b.scrap(27, 15);
      b.d('houses', 1, 2, 28, 8);
    },
  },
  {
    id: 'HS1', name: 'House 1', zone: 2, cx: 5, cy: 2, cw: 1, ch: 1, theme: 'house', open: ['L0', 'R0', 'B0'], drop: ['B0'],
    build(b) {
      b.block(1, 9, 20, 1); b.block(25, 9, 4, 1); b.plat(21, 12, 4);
      b.plat(1, 4, 3); b.anchor(5, 2); b.page(5, 2, 4);
      b.closet(12, 9, 'closet'); b.closet(19, 15, 'closet');
      b.scrap(3, 9); b.scrap(16, 9); b.scrap(27, 9); b.scrap(9, 15); b.scrap(24, 15);
      b.d('window', 6, 3, 3, 3); b.d('window', 22, 3, 3, 3); b.d('couch', 8, 13, 4, 2); b.d('bed', 14, 7, 4, 2); b.d('frame', 2, 11, 2, 2);
    },
  },
  {
    id: 'BS', name: 'Basement', zone: 2, cx: 5, cy: 3, cw: 2, ch: 1, theme: 'basement', dark: 0.8, open: ['T0', 'T1'], drop: ['T0'],
    build(b) {
      b.spikes(22, 14, 8);
      b.crate(35, 14); b.crate(36, 14); b.crate(36, 13);
      b.plat(38, 11, 4); b.plat(44, 7, 5); b.plat(41, 3, 4);
      b.closet(56, 15, 'boiler');
      b.scrap(3, 15); b.scrap(18, 15); b.scrap(32, 15); b.scrap(46, 7); b.scrap(42, 3); b.scrap(54, 15);
      b.d('pipe', 2, 2, 20, 1); b.d('pipe', 30, 2, 26, 1); b.d('furnace', 50, 11, 4, 4);
      // v2.5 detail: a bare bulb, old furniture, boxes and damp
      b.d('lamp', 10, 10, 1, 5); b.d('couch', 4, 13, 4, 2); b.d('shelf', 13, 9, 4, 6); b.d('junk', 30, 12, 3, 3);
      b.d('puddle', 24, 15, 5, 1); b.d('cables', 47, 1, 3, 9); b.d('graffiti', 26, 8, 5, 2);
    },
  },
  {
    id: 'HS2', name: 'House 2 (Corner Store)', zone: 2, cx: 6, cy: 2, cw: 1, ch: 1, theme: 'store', open: ['L0', 'R0', 'B0'],
    build(b) {
      b.plat(3, 12, 6); b.plat(3, 9, 6); b.d('shelf', 3, 9, 6, 6);
      b.plat(19, 12, 6); b.plat(19, 9, 6); b.d('shelf', 19, 9, 6, 6);
      b.block(1, 6, 11, 1); b.plat(11, 12, 2); b.plat(12, 9, 3);
      b.block(25, 13, 3, 2); b.d('counter', 25, 13, 3, 2);
      b.plat(26, 6, 3); b.page(4, 27, 6);
      b.closet(8, 15, 'fridge');
      b.scrap(5, 6); b.scrap(9, 6); b.scrap(22, 12); b.scrap(17, 15); b.scrap(6, 15);
      b.d('sign', 14, 2, 8, 3, { text: 'JUICE' });
    },
  },
  {
    id: 'HS3', name: 'House 3', zone: 2, cx: 7, cy: 1, cw: 1, ch: 2, theme: 'house', open: ['L1', 'R1'],
    build(b) {
      b.block(1, 16, 11, 2); b.block(16, 16, 13, 2); b.plat(12, 16, 4);
      b.plat(5, 28, 4); b.plat(10, 24, 4); b.plat(13, 20, 3);
      b.block(18, 10, 1, 3);
      b.plat(22, 12, 4); b.plat(19, 8, 10);
      b.block(4, 4, 1, 9); b.plat(1, 3, 4); b.page(6, 2, 3);
      b.closet(8, 16, 'closet'); b.closet(16, 32, 'closet');
      b.scrap(3, 16); b.scrap(14, 16); b.scrap(27, 16); b.scrap(21, 8); b.scrap(7, 28); b.scrap(12, 24); b.scrap(2, 32);
      b.d('window', 7, 10, 3, 3); b.d('window', 24, 2, 3, 3); b.d('garage', 19, 26, 10, 7); b.d('bed', 10, 14, 4, 2);
    },
  },
  // ===================== ZONE 3: THE DRONE YARD =====================
  {
    id: 'Y1', name: 'Scrapyard Gate', zone: 3, cx: 8, cy: 2, cw: 1, ch: 1, theme: 'yard', open: ['L0', 'R0', 'T0'],
    build(b) {
      b.block(11, 1, 2, 11); b.block(17, 1, 2, 11); b.d('shaftmark', 13, 2, 4, 9);
      // v2.35: rungs up the shaft, so the Enforcer (and anyone without a rope) can climb to the Rooftops
      b.plat(13, 11, 4); b.plat(13, 7, 4); b.plat(13, 3, 4);
      b.block(3, 12, 4, 3); b.d('junk', 3, 12, 4, 3);
      b.block(22, 11, 4, 4); b.d('junk', 22, 11, 4, 4);
      b.crate(8, 14); b.crate(9, 14); b.crate(27, 14);
      b.page(9, 5, 12);
      b.closet(20, 15, 'dumpster');
      b.scrap(4, 12); b.scrap(14, 15); b.scrap(24, 11); b.scrap(15, 5); b.scrap(28, 15);
    },
  },
  {
    id: 'Y2', name: 'Drone Hangar', zone: 3, cx: 9, cy: 2, cw: 1, ch: 1, theme: 'hangar', dark: 0.35, open: ['L0', 'R0', 'T0'],
    build(b) {
      b.block(8, 1, 1, 10);
      b.plat(10, 11, 4); b.plat(14, 7, 4); b.plat(12, 3, 4);
      b.block(27, 12, 2, 3); b.plat(22, 10, 5);
      b.plat(26, 4, 3); b.anchor(26, 1); b.page(8, 27, 4);
      b.closet(3, 15, 'locker');
      b.scrap(2, 15); b.scrap(12, 11); b.scrap(16, 7); b.scrap(18, 15); b.scrap(25, 10);
      b.d('dronerack', 10, 13, 6, 2); b.d('dronerack', 18, 12, 6, 3);
    },
  },
  {
    id: 'Y3', name: 'Rooftops', zone: 3, cx: 8, cy: 1, cw: 2, ch: 1, theme: 'roof', open: ['B0', 'B1', 'R0'],
    build(b) {
      b.plat(2, 12, 4); b.plat(6, 9, 5);
      b.block(18, 13, 2, 2); b.d('ac', 18, 13, 2, 2);
      b.block(20, 10, 7, 5); b.d('building', 20, 10, 7, 5);
      b.plat(30, 6, 5); b.d('watertower', 30, 6, 5, 9);
      b.spikes(36, 14, 5);
      b.block(48, 11, 4, 4); b.d('building', 48, 11, 4, 4);
      b.block(55, 9, 2, 6); b.d('chimney', 55, 9, 2, 6); b.page(7, 55, 9);
      b.closet(27, 15, 'shed');
      b.scrap(4, 12); b.scrap(22, 10); b.scrap(32, 6); b.scrap(44, 15); b.scrap(50, 11); b.scrap(58, 15);
      b.d('skyline', 0, 0, 60, 8);
    },
  },
  {
    id: 'Y4', name: 'Radio Tower', zone: 3, cx: 10, cy: 1, cw: 1, ch: 2, theme: 'tower', open: ['L0', 'L1', 'R1'],
    build(b) {
      b.block(8, 1, 1, 27);
      b.plat(10, 28, 5); b.plat(16, 24, 4); b.plat(22, 20, 4); b.plat(15, 16, 4); b.plat(9, 12, 5); b.plat(13, 9, 4);
      b.block(18, 6, 10, 2); b.d('girders', 9, 6, 19, 26);
      b.closet(25, 32, 'locker');
      b.scrap(3, 32); b.scrap(12, 28); b.scrap(24, 20); b.scrap(11, 12); b.scrap(17, 16); b.scrap(5, 15);
    },
  },
  // ===================== ZONE 4: ENLINEMENT TOWER =====================
  {
    id: 'T1', name: 'Tower Lobby', zone: 4, cx: 11, cy: 2, cw: 1, ch: 1, theme: 'lab', open: ['L0', 'R0', 'T0'],
    build(b) {
      b.block(6, 13, 4, 2); b.d('desk', 6, 13, 4, 2);
      b.plat(9, 11, 4); b.plat(14, 7, 5); b.plat(11, 3, 4);
      b.plat(20, 10, 5); b.page(10, 22, 10);
      b.closet(27, 15, 'locker');
      b.scrap(4, 15); b.scrap(11, 11); b.scrap(16, 7); b.scrap(24, 10); b.scrap(18, 15);
      b.d('poster', 2, 5, 3, 4); b.d('poster', 24, 3, 3, 4); b.d('logo', 14, 11, 4, 3);
    },
  },
  {
    id: 'T2', name: 'Enlinement Labs', zone: 4, cx: 12, cy: 1, cw: 1, ch: 2, theme: 'lab', dark: 0.5, open: ['L1', 'T0'],
    build(b) {
      b.block(6, 18, 1, 10);
      b.plat(8, 28, 4); b.plat(13, 24, 5); b.plat(22, 24, 6); b.plat(8, 20, 4); b.plat(13, 16, 5);
      b.plat(20, 12, 6); b.plat(14, 8, 4); b.plat(12, 4, 4);
      b.spikes(22, 31, 5);
      b.closet(3, 32, 'locker');
      b.scrap(9, 28); b.scrap(15, 24); b.scrap(10, 20); b.scrap(15, 16); b.scrap(22, 12); b.scrap(15, 8); b.scrap(27, 32);
      b.d('tank', 9, 29, 3, 3); b.d('server', 16, 28, 4, 4); b.d('server', 24, 13, 3, 3);
    },
  },
  {
    id: 'T3', name: 'Elevator Shaft', zone: 4, cx: 11, cy: 0, cw: 1, ch: 2, theme: 'shaft', dark: 0.7, open: ['B0', 'R0'],
    build(b) {
      b.plat(3, 28, 5);
      b.anchor(10, 22); b.plat(14, 19, 4);
      b.anchor(21, 14);
      b.anchor(12, 13); b.plat(3, 9, 5); b.page(11, 4, 9);
      b.d('cables', 13, 1, 4, 31);
      b.scrap(6, 28); b.scrap(16, 19); b.scrap(6, 9); b.scrap(26, 15); b.scrap(20, 32);
    },
  },
  {
    id: 'T4', name: 'Control Room', zone: 4, cx: 12, cy: 0, cw: 1, ch: 1, theme: 'lab', open: ['L0', 'B0'],
    build(b) {
      b.plat(4, 11, 4); b.plat(9, 7, 4); b.plat(15, 4, 4);
      b.block(22, 1, 1, 8);
      b.plat(25, 9, 3); b.page(12, 26, 9);
      b.scrap(5, 11); b.scrap(10, 7); b.scrap(17, 4); b.scrap(25, 15);
      b.d('screens', 2, 2, 8, 4); b.d('hatch', 15, 0, 4, 1);
    },
  },
];

// v2.3: rooms that only exist in a chapter's own map
const EXTRA_ROOMS = [
  {
    id: 'ST', name: "Stan's Street", zone: 2, cx: 0, cy: 0, cw: 2, ch: 1, theme: 'street', open: ['L0'],
    build(b) {
      // three house fronts with their doors (the doors are portals into each house)
      b.d('housefront', 6, 4, 10, 11, { label: 'HOUSE 1', c: '#5a4a6a' });
      b.d('housefront', 24, 4, 10, 11, { label: 'CORNER STORE', c: '#3f5a5a' });
      b.d('housefront', 42, 3, 12, 12, { label: "STAN'S HOUSE", c: '#5a4636' });
      b.plat(18, 11, 4); b.d('lamp', 19, 11, 1, 4);
      b.plat(36, 11, 4); b.d('lamp', 37, 11, 1, 4);
      b.block(55, 13, 3, 2); b.d('car', 55, 12, 3, 2, { color: '#9a6a3a' });
      b.plat(2, 10, 3); b.closet(21, 15, 'phonebooth'); b.closet(39, 15, 'dumpster');
      b.scrap(3, 10); b.scrap(14, 15); b.scrap(20, 11); b.scrap(33, 15); b.scrap(38, 11); b.scrap(51, 15);
      b.d('poster', 16, 6, 3, 3); b.d('poster', 35, 6, 3, 3);
    },
  },
];
EXTRA_ROOMS.push({
  id: 'TP', name: 'Tower Plaza', zone: 4, cx: 8, cy: 2, cw: 2, ch: 1, theme: 'street', open: [],
  build(b) {
    // the plaza in front of Enlinement Tower: barricades, a Korp statue, searchlights, the lobby doors
    b.d('housefront', 44, 1, 14, 14, { label: 'ENLINEMENT TOWER', c: '#3a2630' });
    b.block(8, 13, 3, 2); b.d('barrier', 8, 13, 3, 2);
    b.plat(12, 11, 4); b.d('lamp', 13, 11, 1, 4);
    b.block(20, 11, 4, 4); b.d('logo', 20, 11, 4, 4);
    b.plat(26, 8, 5); b.plat(33, 11, 4); b.d('lamp', 34, 11, 1, 4);
    b.block(38, 13, 2, 2); b.d('barrier', 38, 13, 2, 2);
    b.closet(17, 15, 'dumpster'); b.closet(41, 15, 'phonebooth');
    b.scrap(5, 15); b.scrap(13, 11); b.scrap(22, 11); b.scrap(28, 8); b.scrap(35, 11); b.scrap(30, 15);
    b.d('poster', 3, 6, 3, 3); b.d('poster', 16, 5, 3, 3);
    // v2.5 detail: a Korp checkpoint and wreckage on the plaza
    b.d('screens', 27, 2, 6, 3); b.d('cone', 6, 13, 2, 2); b.d('cone', 31, 13, 2, 2); b.d('car', 24, 14, 4, 1, { color: '#7a3a3a' });
    b.d('puddle', 14, 15, 4, 1); b.d('busstop', 1, 10, 5, 5); b.d('graffiti', 34, 6, 5, 2);
  },
});
// v2.4: places that only exist in Free Roam
const FREE_ROOMS = [];
const metro = (id, name, open, extra) => FREE_ROOMS.push({
  id, name, zone: 9, cx: 0, cy: 0, cw: 3, ch: 1, theme: 'tunnel', dark: 0.5, open,
  build(b) {
    b.d('pipe', 2, 2, 86, 1);
    b.block(20, 12, 14, 3); b.d('bus', 20, 11, 14, 4); // a stalled train car you can climb on
    b.plat(36, 11, 4); b.plat(42, 8, 5); b.plat(50, 11, 4);
    b.block(58, 13, 3, 2); b.d('barrier', 58, 13, 3, 2);
    b.block(66, 12, 12, 3); b.d('bus', 66, 11, 12, 4);
    b.plat(80, 10, 4); b.d('lamp', 81, 10, 1, 5);
    b.closet(12, 15, 'locker'); b.closet(62, 15, 'dumpster');
    for (const x of [5, 24, 30, 44, 52, 70, 76, 86]) b.scrap(x, x === 24 || x === 30 || x === 70 || x === 76 ? 12 : 15);
    b.d('poster', 8, 6, 3, 3); b.d('poster', 54, 5, 3, 3);
    // v2.5 detail: platform lamps, tags on the tiles, cables, puddles and benches
    for (const x of [16, 46, 74]) b.d('lamp', x, 10, 1, 5);
    b.d('graffiti', 28, 7, 6, 2); b.d('graffiti', 62, 6, 6, 2);
    b.d('cables', 38, 1, 3, 9); b.d('cables', 84, 1, 3, 8);
    b.d('puddle', 6, 15, 4, 1); b.d('puddle', 40, 15, 5, 1); b.d('puddle', 82, 15, 3, 1);
    b.d('couch', 47, 13, 4, 2);
    b.d('screens', 70, 3, 6, 3);
    extra && extra(b);
  },
});
metro('M1', 'Metro: West Station', ['R0']);
metro('M2', 'Metro: Central Station', ['L0', 'R0'], (b) => { b.d('sign', 3, 4, 7, 3, { text: 'CENTRAL' }); });
metro('M3', 'Metro: Yard Line', ['L0', 'R0'], (b) => { b.spikes(46, 14, 4); });
metro('M4', 'Metro: Tower Line', ['L0'], (b) => { b.d('sign', 78, 4, 8, 3, { text: 'TOWER' }); });
FREE_ROOMS.push({
  id: 'RM', name: 'Ruined Mall', zone: 9, cx: 0, cy: 0, cw: 2, ch: 2, theme: 'store', open: [],
  build(b) {
    // two floors of empty shops joined by broken escalators
    b.block(1, 17, 24, 1); b.block(30, 17, 29, 1);
    b.plat(25, 17, 5); b.plat(8, 28, 5); b.plat(16, 24, 5); b.plat(22, 20, 4);
    b.plat(4, 12, 6); b.d('shelf', 4, 12, 6, 5); b.plat(36, 12, 6); b.d('shelf', 36, 12, 6, 5);
    b.plat(46, 26, 6); b.d('shelf', 46, 26, 6, 6); b.plat(50, 8, 6); b.plat(43, 5, 4);
    b.block(32, 29, 3, 3); b.d('counter', 32, 29, 3, 3);
    b.closet(14, 17, 'fridge'); b.closet(55, 32, 'closet'); b.closet(28, 32, 'phonebooth');
    for (const [x, y] of [[6, 12], [20, 17], [38, 12], [52, 8], [10, 28], [18, 24], [48, 26], [40, 32], [5, 32], [57, 17]]) b.scrap(x, y);
    b.d('sign', 18, 2, 12, 3, { text: 'MEGA MALL' }); b.d('window', 50, 20, 4, 3); b.d('poster', 8, 20, 3, 3);
    // v2.5 detail: dead shop fronts, a food court and Korp tags
    b.d('awning', 2, 9, 4, 1); b.d('awning', 34, 9, 4, 1); b.d('window', 12, 11, 3, 3); b.d('window', 44, 11, 3, 3);
    b.d('graffiti', 26, 12, 6, 2); b.d('graffiti', 14, 29, 6, 2);
    b.d('couch', 20, 30, 4, 2); b.d('couch', 38, 30, 4, 2); b.d('cone', 25, 30, 2, 2); b.d('cone', 50, 15, 2, 2);
    b.d('lamp', 30, 11, 1, 5); b.d('lamp', 44, 27, 1, 5);
    b.d('puddle', 8, 32, 4, 1); b.d('puddle', 36, 32, 5, 1);
    b.d('screens', 2, 22, 5, 3); b.d('poster', 54, 22, 3, 3);
  },
});
FREE_ROOMS.push({
  id: 'CO', name: 'Korp Outpost', zone: 9, cx: 0, cy: 0, cw: 2, ch: 1, theme: 'hangar', dark: 0.3, open: [],
  build(b) {
    b.block(10, 12, 3, 3); b.d('barrier', 10, 12, 3, 3);
    b.block(24, 13, 6, 2); b.d('dronerack', 24, 12, 6, 3);
    b.plat(14, 10, 5); b.plat(20, 7, 5); b.plat(32, 10, 6); b.plat(40, 6, 5);
    b.block(46, 12, 3, 3); b.d('barrier', 46, 12, 3, 3);
    b.plat(51, 10, 5); b.d('logo', 52, 4, 4, 4);
    b.closet(36, 15, 'locker'); b.closet(57, 15, 'locker');
    for (const [x, y] of [[4, 15], [16, 10], [22, 7], [34, 10], [42, 6], [53, 10], [20, 15], [40, 15]]) b.scrap(x, y);
    // v2.5 detail: a Korp command post, fuel, cables and monitors
    b.d('screens', 30, 3, 8, 4); b.d('server', 2, 11, 3, 4); b.d('server', 58, 11, 2, 4);
    b.d('tank', 16, 12, 3, 3); b.d('truck', 38, 12, 5, 3);
    b.d('cables', 6, 1, 3, 10); b.d('cables', 44, 1, 3, 5);
    b.d('cone', 21, 13, 2, 2); b.d('cone', 49, 13, 2, 2); b.d('puddle', 28, 15, 4, 1);
    b.d('sign', 4, 3, 8, 3, { text: 'KORP ZONE' });
  },
});
FREE_ROOMS.push({
  id: 'PK', name: 'City Park', zone: 9, cx: 0, cy: 0, cw: 3, ch: 1, theme: 'yard', open: [],
  build(b) {
    b.block(12, 12, 4, 3); b.d('junk', 12, 12, 4, 3);
    b.plat(18, 10, 5); b.plat(25, 7, 5); b.anchor(34, 3); b.plat(38, 8, 5);
    b.block(46, 11, 5, 4); b.d('building', 46, 11, 5, 4);
    b.spikes(54, 14, 5);
    b.plat(60, 10, 4); b.plat(66, 7, 5); b.plat(73, 11, 4);
    b.block(80, 13, 3, 2); b.d('barrier', 80, 13, 3, 2);
    b.closet(8, 15, 'shed'); b.closet(43, 15, 'shed'); b.closet(86, 15, 'dumpster');
    for (const [x, y] of [[5, 15], [14, 12], [20, 10], [27, 7], [40, 8], [48, 11], [62, 10], [68, 7], [75, 11], [84, 15]]) b.scrap(x, y);
    b.d('watertower', 30, 8, 4, 7); b.d('poster', 70, 4, 3, 3);
    // v2.5 detail: street lamps, benches, an abandoned car and a bus stop
    for (const x of [4, 22, 58, 78]) b.d('lamp', x, 10, 1, 5);
    b.d('couch', 15, 13, 4, 2); b.d('couch', 63, 13, 4, 2);
    b.d('car', 34, 14, 4, 1, { color: '#6a7a5a' }); b.d('busstop', 70, 10, 5, 5);
    b.d('cone', 51, 13, 2, 2); b.d('puddle', 26, 15, 4, 1); b.d('puddle', 76, 15, 4, 1);
    b.d('graffiti', 47, 8, 4, 2); b.d('junk', 88, 12, 3, 3);
  },
});
// Free Roam: every chapter's map in one city, with the Metro and new places joining them
const FREE_ORIGIN = { 1: [0, 6], 2: [7, 2], 3: [14, 4], 4: [20, 4] };
const FREE_PLACE = { M1: [0, 9], M2: [3, 9], M3: [6, 9], M4: [9, 9], RM: [8, 0], CO: [26, 6], PK: [0, 3] };
const FREE_PORTALS = [
  { a: ['M1', 6, 15], b: ['H1', 15, 15], la: 'Crash Site', lb: 'Metro: West Station' },
  { a: ['M2', 46, 15], b: ['S1', 22, 15], la: 'Main Street', lb: 'Metro: Central Station' },
  { a: ['M3', 46, 15], b: ['Y1', 15, 15], la: 'Scrapyard Gate', lb: 'Metro: Yard Line' },
  { a: ['M4', 46, 15], b: ['TP', 30, 15], la: 'Tower Plaza', lb: 'Metro: Tower Line' },
  { a: ['H2', 30, 15], b: ['PK', 4, 15], la: 'City Park', lb: 'Overpass' },
  { a: ['ST', 34, 15], b: ['RM', 3, 32], la: 'Ruined Mall', lb: "Stan's Street" },
  { a: ['TP', 6, 15], b: ['CO', 3, 15], la: 'Korp Outpost', lb: 'Tower Plaza' },
  // v2.23: shortcuts so the city's far ends loop back instead of stopping dead
  { a: ['PK', 87, 15], b: ['S1', 4, 15], la: 'Main Street', lb: 'City Park' },
  { a: ['RM', 56, 17], b: ['Y3', 4, 15], la: 'Rooftops', lb: 'Ruined Mall' },
  { a: ['CO', 56, 15], b: ['T4', 26, 15], la: 'Control Room', lb: 'Korp Outpost' },
  { a: ['H4', 26, 15], b: ['PK', 40, 15], la: 'City Park', lb: 'Gas Station' },
];

// where each room sits in its chapter's map (rooms not listed keep their place)
const LAYOUT = {
  1: { H4: [5, 2] },
  2: { S1: [0, 1], ST: [1, 1], HS1: [0, 3], BS: [0, 4], HS2: [3, 3], HS3: [5, 0] },
  3: { Y2: [12, 3] },
};
// doors you walk through into another place: [room, x, feet row] pairs
const PORTALS = {
  1: [{ a: ['H2', 56, 15], b: ['H4', 2, 15], la: 'Gas Station', lb: 'Overpass' }],
  2: [
    { a: ['ST', 10, 15], b: ['HS1', 2, 15], la: 'House 1', lb: "Stan's Street" },
    { a: ['ST', 28, 15], b: ['HS2', 2, 15], la: 'Corner Store', lb: "Stan's Street" },
    { a: ['ST', 47, 15], b: ['HS3', 2, 32], la: "Stan's House", lb: "Stan's Street" },
    { a: ['BS', 54, 15], b: ['HS2', 14, 15], la: 'Cellar stairs', lb: 'Basement' },
  ],
  3: [
    { a: ['Y1', 26, 15], b: ['Y2', 2, 15], la: 'Drone Hangar', lb: 'Scrapyard Gate' },
    { a: ['Y2', 25, 15], b: ['Y4', 3, 32], la: 'Radio Tower', lb: 'Drone Hangar' },
  ],
  4: [{ a: ['TP', 51, 15], b: ['T1', 2, 15], la: 'Tower Lobby', lb: 'Tower Plaza' }],
};

// The HQ lobby is its own little map.
const HQ_ROOM = {
  id: 'HQ', name: 'My HQ', zone: 0, cx: 0, cy: 0, cw: 1, ch: 1, w: 96, theme: 'hq', open: [],
  // v2.15: a survivors' camp on a ruined street: a fence with razor wire, tents, a tarp, sandbags and a wrecked car.
  // The practice range is gone.
  build(b) {
    b.d('fence', 0, 11, 96, 4);
    b.d('campsign', 1.5, 8.6, 6, 2, { text: 'SAFE CAMP' });
    b.d('tent', 0.4, 11.2, 4.2, 3.8, { color: '#4a5a3e' });
    b.d('tarp', 17.4, 10.6, 8.8, 4.4, { color: '#2f4a5a' });
    b.d('car', 31, 14, 3, 1, { color: '#4a4c54' });
    b.d('tent', 34.6, 11.4, 4, 3.6, { color: '#6a4a36' });
    b.d('sandbags', 53.2, 13.8, 1.4, 1.2);
    // v2.33: Rescue Row, the new east end of the camp, where the people you rescued live and work
    b.d('campsign', 61.2, 8.6, 6, 2, { text: 'RESCUE ROW' });
    b.d('tent', 67.8, 11.4, 4, 3.6, { color: '#3e5a52' });
    b.d('tarp', 73.2, 10.6, 7.6, 4.4, { color: '#5a3e2f' });
    b.d('tent', 82.4, 11.2, 4.2, 3.8, { color: '#5a4a6a' });
    b.d('sandbags', 93.4, 13.8, 1.4, 1.2);
  },
};

// Zone gates (Korp barricades) — open once the zone's chapter is reached or unlocked.
const GATES = [
  { room: 'H4', x: 29, y: 11, w: 1, h: 4, zone: 2 },
  { room: 'HS3', x: 29, y: 28, w: 1, h: 4, zone: 3 },
  { room: 'Y4', x: 29, y: 28, w: 1, h: 4, zone: 4 },
];

export const ZONES = {
  1: { name: 'The Highway', paper: '#f3eee2', accent: '#8a8a8a', material: '#cfcac0', hatch: '#9b968d' },
  2: { name: 'The Houses', paper: '#f4ede0', accent: '#9a6a3a', material: '#d9c7ab', hatch: '#9a7a52' },
  3: { name: 'The Drone Yard', paper: '#eef0ea', accent: '#2aa198', material: '#c3d1cc', hatch: '#6f8f88' },
  4: { name: 'Enlinement Tower', paper: '#f3e9e6', accent: '#e2453c', material: '#d8c4c1', hatch: '#9c6e69' },
  0: { name: 'My HQ', paper: '#f5f0e3', accent: '#9b3fb5', material: '#d4c9dc', hatch: '#8f7aa0' },
};

// ---------------------------------------------------------------------------
// World
// ---------------------------------------------------------------------------
export class World {
  constructor(kind = 'city') {
    this.kind = kind;
    let defs = kind === 'hq' ? [HQ_ROOM] : ROOMS;
    // a chapter's own map: just its rooms, laid out on their own, joined by doors
    const zoneMap = typeof kind === 'number' || kind === 'free';
    if (zoneMap) {
      if (kind === 'free') {
        defs = [];
        for (const z of [1, 2, 3, 4]) {
          const lay = LAYOUT[z] || {};
          const zd = [...ROOMS, ...EXTRA_ROOMS].filter((d) => d.zone === z).map((d) => (lay[d.id] ? { ...d, cx: lay[d.id][0], cy: lay[d.id][1] } : { ...d }));
          const mx = Math.min(...zd.map((d) => d.cx)), my = Math.min(...zd.map((d) => d.cy));
          for (const d of zd) defs.push({ ...d, cx: d.cx - mx + FREE_ORIGIN[z][0], cy: d.cy - my + FREE_ORIGIN[z][1] });
        }
        for (const d of FREE_ROOMS) defs.push({ ...d, cx: FREE_PLACE[d.id][0], cy: FREE_PLACE[d.id][1] });
      } else {
        const lay = LAYOUT[kind] || {};
        defs = [...ROOMS, ...EXTRA_ROOMS].filter((d) => d.zone === kind).map((d) => (lay[d.id] ? { ...d, cx: lay[d.id][0], cy: lay[d.id][1] } : { ...d }));
      }
      // keep only openings that meet a matching opening in the room next door
      const at = (cx, cy) => defs.find((d) => cx >= d.cx && cx < d.cx + d.cw && cy >= d.cy && cy < d.cy + d.ch);
      const has = (d, o) => (d.open || []).includes(o);
      for (const d of defs) {
        d.open = (d.open || []).filter((o) => {
          const side = o[0], i = parseInt(o.slice(1), 10) || 0;
          let n;
          if (side === 'L') { n = at(d.cx - 1, d.cy + i); return n && has(n, 'R' + (d.cy + i - n.cy)); }
          if (side === 'R') { n = at(d.cx + d.cw, d.cy + i); return n && has(n, 'L' + (d.cy + i - n.cy)); }
          if (side === 'T') { n = at(d.cx + i, d.cy - 1); return n && has(n, 'B' + (d.cx + i - n.cx)); }
          n = at(d.cx + i, d.cy + d.ch); return n && has(n, 'T' + (d.cx + i - n.cx));
        });
      }
    }
    let minCX = Infinity, minCY = Infinity, maxCX = -Infinity, maxCY = -Infinity;
    for (const d of defs) {
      minCX = Math.min(minCX, d.cx); minCY = Math.min(minCY, d.cy);
      maxCX = Math.max(maxCX, d.cx + d.cw - 1); maxCY = Math.max(maxCY, d.cy + d.ch - 1);
    }
    this.cols = maxCX - minCX + 1;
    this.rowsC = maxCY - minCY + 1;
    this.W = kind === 'hq' ? HQ_ROOM.w : this.cols * CELL_W;
    this.H = this.rowsC * CELL_H;
    this.tiles = new Uint8Array(this.W * this.H).fill(T_SOLID);
    this.dyn = new Uint8Array(this.W * this.H); // 1 = blocked by door/crate/gate (counts as solid)
    this.rooms = [];
    this.roomById = {};
    this.objects = [];
    this.cellRoom = new Array(this.cols * this.rowsC).fill(null);
    for (const d of defs) {
      const b = new RoomBuilder(d);
      if (d.w) { b.w = d.w; b.g = new Uint8Array(b.w * b.h); }
      b.frame();
      b.openings();
      d.build(b);
      b.openings(); // re-carve so passages always stay open
      if (kind !== 'hq') dressRoom(b, d);
      if (kind !== 'hq') upperRoute(b, d);
      const gx = (d.cx - minCX) * CELL_W;
      const gy = (d.cy - minCY) * CELL_H;
      const room = { ...d, gx, gy, w: b.w, h: b.h, deco: b.deco, index: this.rooms.length };
      delete room.build;
      for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) this.tiles[(gy + y) * this.W + gx + x] = b.g[y * b.w + x];
      for (const o of b.objects) this.objects.push({ ...o, room: d.id, gx: gx + o.x, gy: gy + o.y });
      this.rooms.push(room);
      this.roomById[d.id] = room;
      for (let j = 0; j < d.ch; j++) for (let i = 0; i < d.cw; i++) this.cellRoom[(d.cy - minCY + j) * this.cols + (d.cx - minCX + i)] = room;
    }
    this.gates = kind === 'hq' || zoneMap ? [] : GATES.map((g, i) => {
      const r = this.roomById[g.room];
      return { ...g, id: 'gate' + i, gx: r.gx + g.x, gy: r.gy + g.y };
    });
    // portals: both ends of each door, linked
    this.portals = [];
    const plist = kind === 'free' ? [...PORTALS[1], ...PORTALS[2], ...PORTALS[3], ...PORTALS[4], ...FREE_PORTALS] : (PORTALS[kind] || []);
    // nudge a door sideways to the nearest spot you can stand in
    const fit = (rid, x, y) => {
      const r = this.roomById[rid];
      for (const dx of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5]) {
        const tx = r.gx + x + dx, ty = r.gy + y;
        if (this.tile(tx, ty) === T_SOLID && this.tile(tx, ty - 1) === T_EMPTY && this.tile(tx, ty - 2) === T_EMPTY && this.tile(tx, ty - 3) !== T_SOLID && !this.objects.some((o) => o.type !== 'scrap' && o.type !== 'page' && o.gx === tx && Math.abs(o.gy - ty) < 2)) return [rid, x + dx, y];
      }
      return [rid, x, y];
    };
    if (zoneMap) plist.forEach((pd0, i) => {
      const pd = { ...pd0, a: fit(...pd0.a), b: fit(...pd0.b) };
      const A = this.toGlobal(...pd.a), B = this.toGlobal(...pd.b);
      const a = { id: 'p' + i + 'a', tx: A.tx, ty: A.ty, room: pd.a[0], label: pd.la, to: null };
      const b = { id: 'p' + i + 'b', tx: B.tx, ty: B.ty, room: pd.b[0], label: pd.lb, to: a };
      a.to = b; this.portals.push(a, b);
      for (const e of [[a, pd.a], [b, pd.b]]) { const rm = this.roomById[e[1][0]]; rm.deco.push({ kind: 'portaldoor', x: e[1][1], y: e[1][2] - 3, w: 1, h: 3 }); }
    });
    this.nav = null;
  }

  toGlobal(roomId, x, y) {
    const r = this.roomById[roomId];
    return { tx: r.gx + x, ty: r.gy + y };
  }
  tile(tx, ty) {
    if (tx < 0 || ty < 0 || tx >= this.W || ty >= this.H) return T_SOLID;
    return this.tiles[ty * this.W + tx];
  }
  solidAt(tx, ty, ignoreDyn = false) {
    if (tx < 0 || ty < 0 || tx >= this.W || ty >= this.H) return true;
    const i = ty * this.W + tx;
    return this.tiles[i] === T_SOLID || (!ignoreDyn && this.dyn[i] > 0);
  }
  setDyn(tx, ty, w, h, v) {
    for (let j = ty; j < ty + h; j++) for (let i = tx; i < tx + w; i++) {
      if (i < 0 || j < 0 || i >= this.W || j >= this.H) continue;
      const k = j * this.W + i;
      this.dyn[k] = Math.max(0, this.dyn[k] + (v ? 1 : -1));
    }
  }
  clearDyn() { this.dyn.fill(0); }
  roomAtTile(tx, ty) {
    if (this.kind === 'hq') return this.rooms[0];
    const cx = Math.floor(tx / CELL_W), cy = Math.floor(ty / CELL_H);
    if (cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rowsC) return null;
    return this.cellRoom[cy * this.cols + cx];
  }
  roomAt(px, py) { return this.roomAtTile(Math.floor(px / TILE), Math.floor(py / TILE)); }

  // Find the surface row under a point (for dropping items). Returns pixel y of the surface.
  groundBelow(px, py, maxRows = 40) {
    const tx = Math.floor(px / TILE);
    let ty = Math.floor(py / TILE);
    for (let i = 0; i < maxRows; i++, ty++) {
      const t = this.tile(tx, ty);
      if (t === T_SOLID || t === T_ONEWAY || this.dyn[ty * this.W + tx]) return ty * TILE;
    }
    return py;
  }

  // the door a body is standing in, if any
  portalAt(px, feetY) {
    for (const p of this.portals) if (Math.abs(px - (p.tx + 0.5) * TILE) < 26 && Math.abs(feetY - p.ty * TILE) < 20) return p;
    return null;
  }

  // Line of sight between two pixel points (solid tiles block).
  los(ax, ay, bx, by) {
    const d = Math.hypot(bx - ax, by - ay);
    const steps = Math.ceil(d / 12);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (this.solidAt(Math.floor((ax + (bx - ax) * t) / TILE), Math.floor((ay + (by - ay) * t) / TILE))) return false;
    }
    return true;
  }

  // -------------------------------------------------------------------------
  // Navigation graph for the Enforcer: platform segments + leap edges.
  // -------------------------------------------------------------------------
  buildNav(extra = null) {
    const { W, H } = this;
    const sol = (x, y) => this.solidAt(x, y, true) || (extra ? extra(x, y) : false);
    const segAt = new Int32Array(W * H).fill(-1);
    const segs = [];
    const standable = (x, r) => {
      const t = this.tile(x, r);
      if (t !== T_SOLID && t !== T_ONEWAY) return false;
      return !sol(x, r - 1) && !sol(x, r - 2) && this.tile(x, r - 1) !== T_SPIKE;
    };
    for (let r = 2; r < H; r++) {
      let x = 0;
      while (x < W) {
        if (standable(x, r)) {
          const x0 = x;
          while (x < W && standable(x, r)) x++;
          const s = { id: segs.length, r, x0, x1: x - 1, edges: [] };
          s.room = this.roomAtTile(Math.floor((x0 + x - 1) / 2), r - 1);
          segs.push(s);
          for (let i = x0; i < x; i++) segAt[r * W + i] = s.id;
        } else x++;
      }
    }
    const byRow = new Map();
    for (const s of segs) { if (!byRow.has(s.r)) byRow.set(s.r, []); byRow.get(s.r).push(s); }
    const clearPath = (ax, ar, bx, br, body = false) => clearArc(ax, ar, bx, br, 1.6, body) || clearArc(ax, ar, bx, br, 1.1, body) || clearArc(ax, ar, bx, br, 0.55, body) || clearArc(ax, ar, bx, br, 0.3, body); // v2.31: a lower arc too, for low ceilings. v2.35: and flatter ones still (escalators under a floor, roof edges), which his leap can already do
    const clearArc = (ax, ar, bx, br, lift, body) => {
      // parabola from feet (ax+0.5, ar) to (bx+0.5, br); apex above the higher point
      const top = Math.min(ar, br) - lift;
      for (let i = 1; i < 14; i++) {
        const t = i / 14;
        const x = ax + 0.5 + (bx - ax) * t;
        const base = ar + (br - ar) * t;
        const k = 4 * t * (1 - t); // bump that peaks at `top`
        const y = Math.min(base, base + (top - base) * k); // feet row
        for (const dy of [0.5, 1.5]) {
          if (sol(Math.floor(x), Math.floor(y - dy))) return false;
        }
      }
      if (!body) return true;
      // v2.35: for people walking it, the body's own corners too, finer: a line can slip between a block's corner and a low ceiling where a body can't
      for (let i = 1; i < 28; i++) {
        const t = i / 28;
        const x = ax + 0.5 + (bx - ax) * t;
        const base = ar + (br - ar) * t;
        const k = 4 * t * (1 - t);
        const y = Math.min(base, base + (top - base) * k);
        for (const ox of [-0.27, 0.27]) for (const dy of [0.12, 1.25]) {
          if (sol(Math.floor(x + ox), Math.floor(y - dy))) return false;
        }
      }
      return true;
    };
    for (const a of segs) {
      for (let r = a.r - 5; r <= a.r + 24; r++) { // v2.31: longer drops count too (nobody takes fall damage)
        const list = byRow.get(r);
        if (!list) continue;
        for (const b of list) {
          if (b === a) continue;
          if (b.x0 > a.x1 + 10 || b.x1 < a.x0 - 10) continue;
          const up = a.r - b.r; // positive: b is higher
          let best = null;
          const takeoffs = new Set([a.x0, a.x1, Math.max(a.x0, Math.min(a.x1, b.x0)), Math.max(a.x0, Math.min(a.x1, b.x1))]);
          for (const ax of takeoffs) {
            let bx = Math.max(b.x0, Math.min(b.x1, ax));
            if (bx === ax && up > 0) {
              // directly below a higher platform: land on its nearer edge instead if blocked
              if (!clearPath(ax, a.r, bx, b.r)) bx = ax <= (b.x0 + b.x1) / 2 ? b.x0 : b.x1;
            }
            const gap = Math.abs(bx - ax);
            let ok = false;
            if (up > 0) ok = up <= 5 && gap <= 7;
            else if (up === 0) ok = gap <= 9 && gap > 0;
            else ok = gap <= 8;
            if (!ok) continue;
            if (!clearPath(ax, a.r, bx, b.r)) continue;
            const cost = Math.hypot(bx - ax, up) + 1.5;
            const tight = !clearPath(ax, a.r, bx, b.r, true); // v2.35: his leap gets through, a walking body doesn't
            if (!best || (best.tight && !tight) || (!!best.tight === tight && cost < best.cost)) best = { to: b.id, ax, bx, cost, ...(tight ? { tight: 1 } : {}) };
          }
          if (best) a.edges.push(best);
        }
      }
    }
    // doors: the Enforcer can walk through them too
    for (const p of this.portals) {
      const a = segAt[p.ty * W + p.tx], b = segAt[p.to.ty * W + p.to.tx];
      if (a >= 0 && b >= 0) segs[a].edges.push({ to: b, ax: p.tx, bx: p.to.tx, cost: 4, portal: true });
    }
    this.nav = { segs, segAt };
    return this.nav;
  }

  segUnder(px, py, maxRows = 24) {
    if (!this.nav) return null;
    const tx = Math.floor(px / TILE);
    let ty = Math.floor(py / TILE);
    for (let i = 0; i < maxRows; i++, ty++) {
      if (ty < 0 || ty >= this.H) break;
      const id = this.nav.segAt[ty * this.W + tx];
      if (id >= 0) return this.nav.segs[id];
      if (this.solidAt(tx, ty, true) && i > 0) break;
    }
    // try neighbours left/right
    for (const dx of [-1, 1, -2, 2]) {
      let y2 = Math.floor(py / TILE);
      for (let i = 0; i < 6; i++, y2++) {
        const id = this.nav.segAt[y2 * this.W + tx + dx];
        if (id >= 0) return this.nav.segs[id];
      }
    }
    return null;
  }

  findPath(fromSeg, toSeg, maxNodes = 2500, bad = null, walker = false) {
    if (!fromSeg || !toSeg) return null;
    if (fromSeg === toSeg) return [];
    const segs = this.nav.segs;
    const open = [{ id: fromSeg.id, g: 0, f: 0 }];
    const came = new Map();
    const gScore = new Map([[fromSeg.id, 0]]);
    const tx = (toSeg.x0 + toSeg.x1) / 2, ty = toSeg.r;
    let n = 0;
    while (open.length && n++ < maxNodes) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
      const cur = open.splice(bi, 1)[0];
      if (cur.id === toSeg.id) {
        const path = [];
        let id = cur.id;
        while (came.has(id)) { const c = came.get(id); path.unshift(c.edge); id = c.from; }
        return path;
      }
      const s = segs[cur.id];
      for (const e of s.edges) {
        if (bad && bad.has(cur.id + '>' + e.to)) continue;
        if (walker && e.tight) continue; // v2.35: people on foot skip jumps only the Enforcer's leap can make
        const g = cur.g + e.cost;
        if (g < (gScore.get(e.to) ?? Infinity)) {
          gScore.set(e.to, g);
          came.set(e.to, { from: cur.id, edge: { ...e, from: cur.id } });
          const t = segs[e.to];
          const h = Math.hypot((t.x0 + t.x1) / 2 - tx, t.r - ty);
          open.push({ id: e.to, g, f: g + h });
        }
      }
    }
    return null;
  }
}

export function roomList() { return ROOMS.map((r) => ({ id: r.id, name: r.name, zone: r.zone })); }

// v2.7: dress every room with a little extra wear: rubble on long floors, water stains and vents on
// indoor walls, wires under ceilings and puddles outside. Seeded by the room id so it never changes.
const OUTDOOR = new Set(['highway', 'street', 'yard', 'roof', 'tower']);
// v2.17: an upper route through each room: a chain of thin ledges above the street, with scrap up there.
// Thin ledges never block anyone (you jump up through them and drop down with Down), so they can't cut a room off.
function upperRoute(b, d) {
  if (d.ch !== 1) return;
  let h = 2166136261; for (const ch of d.id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const rnd = () => { h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909); return ((h >>>= 0) % 10000) / 10000; };
  const floor = b.h - 2;
  const free = (x, y, len) => {
    if (x < 2 || x + len > b.w - 2) return false;
    for (let yy = y - 3; yy <= y + 1; yy++) for (let xx = x - 1; xx <= x + len; xx++) { if (yy < 1 || yy >= floor) return false; if (b.get(xx, yy) !== T_EMPTY) return false; }
    for (let yy = y - 2; yy <= y + 3; yy++) for (let xx = x - 2; xx <= x + len + 1; xx++) if (b.get(xx, yy) === T_ONEWAY) return false;
    for (const q of b.deco) if (xx0(q) < x + len + 1 && xx0(q) + (q.w || 1) > x - 1 && q.y < y + 1 && q.y + (q.h || 1) > y - 3) return false;
    for (const o of b.objects) if (o.x >= x - 1 && o.x <= x + len && o.y >= y - 3 && o.y <= y + 1) return false;
    return true;
  };
  const xx0 = (q) => q.x;
  let x = 3 + Math.floor(rnd() * 4), y = floor - 4, n = 0, placed = 0;
  while (x < b.w - 6 && n < 60) {
    n++;
    const len = 3 + Math.floor(rnd() * 2);
    if (free(x, y, len)) {
      b.plat(x, y, len); placed++;
      if (placed % 2 === 0) b.scrap(x + 1, y);
      x += len + 2 + Math.floor(rnd() * 3);
      y = Math.max(5, Math.min(floor - 4, y + [-2, -2, -1, 0, 1, -3][Math.floor(rnd() * 6)]));
    } else { x += 2; if (rnd() < 0.3) y = Math.max(5, Math.min(floor - 4, y + (rnd() < 0.5 ? -1 : 1))); }
  }
}

function dressRoom(b, d) {
  let seed = 0; for (const ch of String(d.id)) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const solid = (x, y) => x < 0 || y < 0 || x >= b.w || y >= b.h || b.g[y * b.w + x] === 1;
  const busy = (x, y, w) => b.deco.some((q) => x + w > q.x - 1 && x < q.x + q.w + 1 && y + 1 > q.y - 1 && y - 4 < q.y + q.h) || b.objects.some((o) => Math.abs(o.x - x - w / 2) < w / 2 + 2 && Math.abs(o.y - y) < 3);
  const out = OUTDOOR.has(d.theme);
  const add = [];
  // floors: runs of solid tiles with 3 free tiles above
  for (let y = 2; y < b.h; y++) {
    let run = -1;
    for (let x = 1; x <= b.w - 1; x++) {
      const ok = x < b.w - 1 && solid(x, y) && !solid(x, y - 1) && !solid(x, y - 2) && !solid(x, y - 3);
      if (ok && run < 0) run = x;
      if ((!ok || x === b.w - 1) && run >= 0) {
        const len = x - run;
        for (let px = run + 1; px + 2 < run + len; px += 7 + Math.floor(rnd() * 6)) {
          const r = rnd();
          if (r < 0.32 && !busy(px, y, 2)) add.push({ kind: 'rubble', x: px, y, w: 2, h: 1 });
          else if (out && r < 0.42 && len >= 6 && !busy(px, y, 3)) add.push({ kind: 'puddle', x: px, y, w: 3, h: 1 });
          else if (!out && r < 0.55 && !busy(px, y - 4, 2) && !solid(px, y - 4) && !solid(px + 1, y - 4)) add.push({ kind: 'stain', x: px, y: y - 4, w: 2, h: 4 });
          else if (!out && r < 0.62 && !busy(px, y - 3, 2) && !solid(px, y - 3) && !solid(px + 1, y - 3) && !solid(px, y - 2)) add.push({ kind: 'vent', x: px, y: y - 3, w: 2, h: 1 });
        }
        run = -1;
      }
    }
  }
  // ceilings: wires strung under solid tiles indoors
  if (!out) for (let y = 1; y < b.h - 4; y++) for (let x = 2; x < b.w - 8; x += 9 + Math.floor(rnd() * 8)) {
    if (solid(x, y - 1) && solid(x + 6, y - 1) && !solid(x, y) && !solid(x + 3, y) && !solid(x + 6, y) && !solid(x + 3, y + 1) && rnd() < 0.18 && !busy(x, y + 3, 6)) add.push({ kind: 'wires', x, y, w: 6, h: 1 });
  }
  b.deco.unshift(...add.slice(0, 18));
}
