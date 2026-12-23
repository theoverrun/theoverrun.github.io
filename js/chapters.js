// Chapter (round) definitions: objectives, locks, enemies. Coordinates are room-local tiles;
// item/pickup y is the surface row the thing sits on.

export const ITEMS = {
  redkey: { name: 'Red Key', icon: 'key', color: '#e2453c' },
  gascan: { name: 'Gas Can', icon: 'gascan', color: '#e2453c' },
  battery: { name: 'Car Battery', icon: 'battery', color: '#4fae5b' },
  carkeys: { name: 'Car Keys', icon: 'carkeys', color: '#e8c227' },
  bluekey: { name: 'Blue Key', icon: 'key', color: '#5b9bd5' },
  greenkey: { name: 'Green Key', icon: 'key', color: '#4fae5b' },
  fuse: { name: 'Fuse', icon: 'fuse', color: '#ee8a2c' },
  remote: { name: 'Garage Remote', icon: 'remote', color: '#8a8a8a' },
  keycard: { name: 'Green Keycard', icon: 'card', color: '#4fae5b' },
  antenna: { name: 'Antenna', icon: 'antenna', color: '#8a8a8a' },
  cell: { name: 'Battery Pack', icon: 'battery', color: '#e8c227' },
  redcard: { name: 'Red Keycard', icon: 'card', color: '#e2453c' },
  masterfuse: { name: 'Master Fuse', icon: 'fuse', color: '#9b3fb5' },
  disk: { name: 'Override Disk', icon: 'disk', color: '#2aa198' },
};

export const ABILITIES = {
  dash: { name: 'Sprint Shoes', verb: 'Dash', keys: 'Shift or L', touch: 'DASH', desc: 'Dash through the air and over gaps.' },
  walljump: { name: 'Grip Gloves', verb: 'Wall Jump', keys: 'Hold toward a wall, then jump', touch: 'push into a wall + JUMP', desc: 'Slide down walls and kick off them. Bounce between two walls to climb.' },
  grapple: { name: "Stan's Grapple Rope", verb: 'Grapple', keys: 'F or I near a hook', touch: 'ROPE', desc: 'Swing up to hooks. Jump to let go.' },
  double: { name: 'Spring Sneakers', verb: 'Double Jump', keys: 'Jump again in the air', touch: 'JUMP twice', desc: 'Jump a second time in mid-air.' },
};

export const CHAPTERS = [
  {
    n: 1, zone: 1, title: 'The Overtake', place: 'The Highway',
    intro: ['The Enlinement Korp took over the world, evil as they are.', 'Fix my car and get out of here!'],
    required: [], reward: 'dash',
    spawn: ['H1', 6, 15], enforcer: ['H5', 14, 15],
    items: {
      redkey: [['H2', 30, 15], ['H3', 8, 11], ['H5', 15, 2]],
      gascan: [['H4', 11, 12], ['H4', 19, 12], ['H4', 15, 15]],
      battery: [['H3', 2, 15], ['H5', 20, 10]],
      carkeys: [['H2', 46, 5], ['H4', 20, 8], ['H5', 18, 15], ['H3', 16, 3]],
    },
    doors: [{ id: 'd_red', room: 'H4', x: 8, y: 12, w: 1, h: 3, needs: 'redkey', label: 'Red Door' }],
    slots: [{ id: 's_car', room: 'H1', x: 12, y: 15, w: 5, needs: ['battery', 'gascan', 'carkeys'], label: 'My Car', art: 'car' }],
    exit: { room: 'H1', x: 10, y: 10, w: 10, h: 5, label: 'Get in my car!', fx: 'VROOM' },
    drones: [['H2', 30, 4], ['H4', 15, 4]],
    grunts: [['H3', 17, 15], ['H5', 20, 10], ['H2', 30, 15]],
    pickups: [['juice', 'H2', 10, 15], ['juice', 'H5', 26, 15], ['corks', 'H3', 12, 15], ['grenade', 'H2', 33, 8], ['grenade', 'H4', 15, 15]],
  },
  {
    n: 2, zone: 2, title: 'The Houses', place: 'Houses 1, 2 and 3',
    intro: ['House 1, House 2, House 3.', 'Somebody hid supplies in here. So did the Enforcer.', "Power the garage and take Stan's van!"],
    required: ['dash'], reward: 'walljump',
    spawn: ['S1', 6, 15], enforcer: ['HS3', 10, 32],
    items: {
      bluekey: [['BS', 52, 15], ['HS2', 6, 12], ['BS', 31, 15]],
      greenkey: [['HS1', 5, 9], ['HS2', 4, 6]],
      fuse: [['BS', 40, 15], ['BS', 4, 15], ['HS2', 21, 9]],
      remote: [['HS3', 24, 16], ['HS3', 26, 8]],
    },
    doors: [
      { id: 'd_blue', room: 'ST', x: 47, y: 12, w: 1, h: 3, needs: 'bluekey', label: "Stan's Front Door" },
      { id: 'd_green', room: 'HS3', x: 18, y: 13, w: 1, h: 3, needs: 'greenkey', label: 'Green Door' },
      { id: 'd_trap', room: 'HS1', x: 13, y: 15, w: 4, h: 2, needs: null, trigger: 'plate', label: 'Trapdoor' },
    ],
    plates: [{ id: 'p_plate', room: 'HS1', x: 6, y: 15, opens: 'd_trap' }],
    slots: [
      { id: 's_fusebox', room: 'HS3', x: 3, y: 32, w: 2, needs: ['fuse'], label: 'Fuse Box', art: 'fusebox' },
      { id: 's_van', room: 'HS3', x: 21, y: 32, w: 5, needs: ['remote'], label: "Stan's Van", art: 'van' },
    ],
    exit: { room: 'HS3', x: 19, y: 26, w: 10, h: 6, label: "Get in Stan's van!", fx: 'VROOM' },
    drones: [['S1', 15, 4], ['HS1', 15, 4]],
    grunts: [['BS', 50, 15], ['HS2', 17, 15], ['BS', 31, 15]],
    pickups: [['juice', 'HS2', 22, 12], ['juice', 'HS2', 6, 9], ['corks', 'HS1', 26, 9], ['grenade', 'BS', 10, 15], ['grenade', 'HS3', 6, 28]],
  },
  {
    n: 3, zone: 3, title: 'The Drone Yard', place: 'The Drone Yard',
    intro: ['WHIRR. The drones are everywhere.', '"I need air support!"', 'Get the radio tower working and call for a pickup.'],
    required: ['dash', 'walljump'], reward: 'grapple',
    spawn: ['Y1', 2, 15], enforcer: ['Y4', 4, 32],
    items: {
      keycard: [['Y2', 20, 15], ['Y2', 16, 7]],
      antenna: [['Y1', 24, 11], ['Y3', 33, 6], ['Y3', 8, 9]],
      cell: [['Y2', 24, 10], ['Y3', 53, 15]],
    },
    doors: [
      { id: 'd_hangar', room: 'Y2', x: 8, y: 11, w: 1, h: 4, needs: null, trigger: 'keypad', label: 'Hangar Door' },
      { id: 'd_card', room: 'Y4', x: 8, y: 28, w: 1, h: 4, needs: 'keycard', label: 'Keycard Door' },
    ],
    keypads: [{ id: 'k_pad', room: 'Y2', x: 6, y: 15, opens: 'd_hangar' }],
    notes: [{ id: 'n_pass', room: 'Y3', x: 32, y: 6 }, { id: 'n_pass2', room: 'Y1', x: 3, y: 12 }],
    slots: [
      { id: 's_radio', room: 'Y4', x: 19, y: 6, w: 2, needs: ['antenna'], label: 'Radio', art: 'radio' },
      { id: 's_gen', room: 'Y4', x: 24, y: 6, w: 2, needs: ['cell'], label: 'Generator', art: 'generator' },
    ],
    exit: { room: 'Y4', x: 18, y: 0, w: 10, h: 6, label: 'Grab the rescue rope!', fx: 'WHUP WHUP' },
    drones: [['Y1', 6, 5], ['Y1', 24, 5], ['Y2', 22, 5], ['Y3', 25, 4], ['Y3', 45, 5], ['Y4', 4, 8]],
    grunts: [['Y3', 50, 11], ['Y1', 15, 15], ['Y2', 20, 15]],
    pickups: [['juice', 'Y1', 5, 12], ['juice', 'Y3', 22, 10], ['corks', 'Y2', 12, 11], ['grenade', 'Y3', 50, 11], ['grenade', 'Y4', 3, 32]],
  },
  {
    n: 4, zone: 4, title: 'Enlinement Tower', place: 'Enlinement Tower',
    intro: ['This is where the overtake started.', 'Shut down the Korp drone network...', '...and get out through the roof.'],
    required: ['dash', 'walljump', 'grapple'], reward: 'double',
    spawn: ['TP', 3, 15], enforcer: ['T2', 20, 32],
    items: {
      redcard: [['T1', 24, 15], ['T3', 5, 28]],
      masterfuse: [['T2', 20, 32], ['T2', 24, 24]],
      disk: [['T2', 24, 12], ['T3', 6, 9]],
    },
    doors: [{ id: 'd_lab', room: 'T2', x: 6, y: 28, w: 1, h: 4, needs: 'redcard', label: 'Red Keycard Door' }],
    slots: [
      { id: 's_term', room: 'T4', x: 7, y: 15, w: 2, needs: ['disk'], label: 'Terminal', art: 'terminal' },
      { id: 's_bank', room: 'T4', x: 21, y: 15, w: 2, needs: ['masterfuse'], label: 'Fuse Bank', art: 'fusebox' },
    ],
    exit: { room: 'T4', x: 15, y: 0, w: 5, h: 4, label: 'Climb out the roof hatch!', fx: 'CLANG' },
    drones: [['T2', 18, 20], ['T2', 10, 10], ['T3', 20, 25], ['T3', 8, 16], ['T4', 12, 3]],
    grunts: [['T1', 20, 15], ['T1', 22, 10], ['T3', 5, 28]],
    pickups: [['juice', 'T1', 16, 7], ['juice', 'T2', 15, 16], ['corks', 'T1', 9, 11], ['grenade', 'T2', 9, 20], ['grenade', 'T3', 16, 19]],
  },
];

// v2.12: the comic pages are fimi's own comics, photographed from the video and cleaned up (no redrawing).
// Eight spreads came out readable, so there are eight pages to find. OLD_PAGE maps the old twelve hiding spots.
export const PAGES = [
  { n: 1, title: 'The Overrun', img: 'assets/comics/page-1.jpg?v=239', lines: ['The Korp took over the world. Sarah, Chloe and Stan run. "Get back here!" BANG!'] },
  { n: 2, title: 'VROOM', img: 'assets/comics/page-2.jpg?v=239', lines: ['Sarah floors it with Korp cars right behind her. "Get \'em!"'] },
  { n: 3, title: 'The red shirt', img: 'assets/comics/page-3.jpg?v=239', lines: ['"Please, I don\'t work for the Korp!" "Am I wearing a RED shirt?"'] },
  { n: 4, title: 'The houses', img: 'assets/comics/page-4.jpg?v=239', lines: ['House 1, House 2, and Stan hiding in the closet the whole time.'] },
  { n: 5, title: 'Air support', img: 'assets/comics/page-5.jpg?v=239', lines: ['WHIRR. The drones are everywhere, and Chloe bats their bombs back. "MORE!"'] },
  { n: 6, title: 'STAN!', img: 'assets/comics/page-6.jpg?v=239', lines: ['A drone grabs Stan by the rope. "STAN!" "Drive!"'] },
  { n: 7, title: 'Access Granted', img: 'assets/comics/page-7.jpg?v=239', lines: ['"Password?" beep beep. "Access Granted." "My HQ."'] },
  { n: 8, title: 'TBC...', img: 'assets/comics/page-8.jpg?v=239', lines: ['20 mins later: the Shooting Range. "We got this. Keep hope!" TBC...'] },
];
export const OLD_PAGE = { 1: 1, 2: 1, 3: 2, 4: 3, 5: 4, 6: 4, 7: 4, 8: 5, 9: 5, 10: 6, 11: 7, 12: 8 };
// the hiding spots that still hold a page (the first old spot of each new page)
export const PAGE_SPOT = { 1: 1, 3: 2, 4: 3, 5: 4, 8: 5, 10: 6, 11: 7, 12: 8 };

export function abilitiesFor(chapterN, owned = []) {
  const set = new Set(owned);
  const ch = chapterN === 5 ? FREE_ROAM : CHAPTERS[chapterN - 1];
  if (ch) for (const a of ch.required) set.add(a);
  return { dash: set.has('dash'), walljump: set.has('walljump'), grapple: set.has('grapple'), double: set.has('double') };
}

// v2.4: Free Roam (v2.20: unlocked once Chapter 1 is escaped). The whole city, no objectives:
// scavenge scrap, fight the Korp, open weapon caches, level up, and extract back to your HQ.
const ALL = (k) => CHAPTERS.flatMap((c) => c[k]);
export const FREE_ROAM = {
  n: 5, zone: 'free', title: 'Free Roam', place: 'Enlinement City', free: true,
  intro: ['The whole city is open. Go anywhere.', 'Scavenge scrap, fight the Korp, open weapon caches and level up.', 'Extract at any metro cart: West, Central or Tower Line.'],
  required: ['dash', 'walljump', 'grapple', 'double'], reward: null,
  spawn: ['M2', 15, 15], enforcer: ['M4', 80, 15],
  items: {}, doors: [], slots: [], plates: [], keypads: [], notes: [],
  exit: { room: 'M2', x: 1, y: 11, w: 5, h: 5, label: 'Ride the cart back to your HQ!', fx: 'x' },
  exits: [{ room: 'M1', x: 54, y: 11, w: 4, h: 5 }, { room: 'M4', x: 84, y: 11, w: 5, h: 5 }],
  drones: [...ALL('drones'), ['M1', 45, 4], ['M3', 30, 4], ['RM', 30, 6], ['RM', 20, 22], ['CO', 30, 3], ['PK', 20, 4], ['PK', 70, 4], ['ST', 30, 4], ['H1', 15, 5], ['TP', 30, 5]],
  grunts: [...ALL('grunts'), ['M1', 46, 15], ['M2', 72, 12], ['M3', 25, 12], ['M4', 40, 15], ['RM', 40, 32], ['RM', 10, 17], ['CO', 20, 15], ['CO', 50, 15], ['S1', 8, 15], ['Y4', 15, 32], ['T2', 15, 32], ['PK', 30, 15], ['PK', 64, 15], ['ST', 40, 15], ['TP', 36, 15]],
  pickups: [...ALL('pickups'), ['juice', 'M2', 30, 12], ['juice', 'RM', 38, 12], ['grenade', 'CO', 22, 7], ['juice', 'PK', 26, 7], ['corks', 'M3', 42, 8], ['grenade', 'M4', 70, 12]],
  // Korp supply caches: weapons you can only find out here, then scrap
  caches: [['RM', 52, 8], ['CO', 42, 6], ['PK', 67, 7], ['M3', 72, 12], ['BS', 46, 7], ['T2', 21, 12], ['Y3', 31, 6], ['H5', 8, 15], ['H4', 22, 8]],
};
