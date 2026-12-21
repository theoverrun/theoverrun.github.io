// v2.15: "N online", like Hoop Havoc's pill, without a server of our own.
// Every open copy of the game connects to one shared PeerJS id (the hub). The first copy to find the id free
// becomes the hub; it counts its connections and tells everyone the total every few seconds. If the hub closes,
// the others notice the drop, and one of them takes the id over.
import { NET_PREFIX } from './config.js';

const HUB = NET_PREFIX + 'online-hub';
const OPTS = { debug: 0, config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] } };
let peer = null, hubConn = null, conns = new Set(), count = 0, listeners = [], timer = null, stopped = false, tries = 0;

const set = (n) => { count = Math.max(1, n | 0); for (const f of listeners) { try { f(count); } catch (e) { /* ui */ } } };
export function onOnline(fn) { listeners.push(fn); if (count) fn(count); }
export function onlineCount() { return count; }

function cleanup() { try { hubConn && hubConn.close(); } catch (e) { /* gone */ } hubConn = null; try { peer && peer.destroy(); } catch (e) { /* gone */ } peer = null; conns = new Set(); clearInterval(timer); timer = null; }
function retry(ms) { if (stopped) return; cleanup(); tries++; setTimeout(start, Math.min(30000, ms + tries * 1500)); }

function beHub() {
  const Peer = typeof window !== 'undefined' && window.Peer; if (!Peer) return;
  let p; try { p = new Peer(HUB, OPTS); } catch (e) { return retry(8000); }
  peer = p;
  p.on('open', () => {
    tries = 0; set(1);
    p.on('connection', (c) => {
      c.on('open', () => { conns.add(c); tell(); });
      c.on('close', () => { conns.delete(c); tell(); });
      c.on('error', () => { conns.delete(c); tell(); });
    });
    timer = setInterval(tell, 5000);
  });
  p.on('error', (e) => { if (e && e.type === 'unavailable-id') retry(1200); else if (!timer) retry(8000); });
  p.on('disconnected', () => { try { p.reconnect(); } catch (e) { /* retry below */ } });
}
function tell() { const n = conns.size + 1; set(n); for (const c of conns) { try { c.send({ t: 'n', n }); } catch (e) { /* closed */ } } }

function joinHub() {
  const Peer = typeof window !== 'undefined' && window.Peer; if (!Peer) return;
  let p; try { p = new Peer(OPTS); } catch (e) { return retry(8000); }
  peer = p;
  p.on('open', () => {
    const c = p.connect(HUB, { reliable: true }); hubConn = c;
    const t = setTimeout(() => { if (!c.open) { cleanup(); beHub(); } }, 6000);
    c.on('open', () => { clearTimeout(t); tries = 0; });
    c.on('data', (m) => { if (m && m.t === 'n') set(m.n); });
    c.on('close', () => { clearTimeout(t); retry(600 + Math.random() * 2400); });
  });
  p.on('error', (e) => {
    if (e && e.type === 'peer-unavailable') { cleanup(); beHub(); }
    else retry(8000);
  });
}

export function startPresence() { if (peer || stopped) return; start(); }
function start() { if (stopped) return; joinHub(); }
export function stopPresence() { stopped = true; cleanup(); }
