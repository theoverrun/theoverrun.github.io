// Networking. Star layout: the host runs the round, everyone else talks only to the host.
// Uses PeerJS (WebRTC) with the free public PeerJS server for finding each other.
import { NET_PREFIX, MAX_PLAYERS } from './config.js';

const PEER_OPTS = { debug: 0, config: { iceServers: [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }] } };

// v2.17: the Cloudflare relay (the same one Hoop Havoc uses). A small Cloudflare Worker hands out short-lived
// relay logins; its secret key stays on Cloudflare, never in this page. When a direct link between two
// browsers is blocked (school Wi-Fi often does this), the game goes through the relay instead.
// If the Worker can't be reached or says no, the game carries on with direct links only.
const TURN_URL = 'https://hoop-turn.themorningfallcorp.workers.dev/';
const TURN_PICK = [/^turn:.*:3478\?transport=udp$/, /^turn:.*:80\?transport=tcp$/, /^turns:.*:443\?transport=tcp$/];
let turnAt = 0, turnLoading = null, TURN_ONLY = null;
export function loadRelay() {
  // only on the real site, so tests and local copies never call out
  if (typeof fetch !== 'function' || typeof location === 'undefined' || location.hostname !== 'theoverrun.github.io' || (typeof window !== 'undefined' && window.__netTest)) return Promise.resolve(false);
  if (turnAt && Date.now() - turnAt < 3.6e6) return Promise.resolve(true);
  if (turnLoading) return turnLoading;
  const ac = typeof AbortController === 'function' ? new AbortController() : null, to = setTimeout(() => ac && ac.abort(), 4000);
  turnLoading = fetch(TURN_URL, ac ? { signal: ac.signal } : {}).then((r) => (r.ok ? r.json() : null)).then((j) => {
    const list = j && j.iceServers; if (!Array.isArray(list) || !list.length) return false;
    const clean = list.filter((q) => q.username && q.credential).map((q) => {
      const u = [].concat(q.urls || []).filter((x) => !/:53(\?|$)/.test(x)), pick = u.filter((x) => TURN_PICK.some((r) => r.test(x)));
      return { ...q, urls: pick.length ? pick : u.slice(0, 3) };
    }).filter((q) => q.urls.length);
    if (!clean.length) return false;
    PEER_OPTS.config.iceServers = [PEER_OPTS.config.iceServers[0], ...clean]; TURN_ONLY = clean; turnAt = Date.now(); return true;
  }).catch(() => false).finally(() => { clearTimeout(to); turnLoading = null; });
  return turnLoading;
}
export function relayReady() { return !!turnAt; }
// v2.34: public games (Quick Play, and later the online Free Roam) only ever connect through the relay, so a stranger's
// browser never learns your internet address: with this policy the browser only offers the relay's address, never its own.
export function relayOnlyOpts() { return TURN_ONLY && TURN_ONLY.length ? { debug: 0, config: { iceServers: TURN_ONLY, iceTransportPolicy: 'relay' } } : null; }
export function _setRelayForTest(list) { TURN_ONLY = list; turnAt = list ? Date.now() : 0; }

class Base {
  constructor() { this.handlers = {}; this.isHost = true; this.myId = 'local'; this.online = false; this.code = ''; }
  on(ev, fn) { (this.handlers[ev] = this.handlers[ev] || []).push(fn); }
  emit(ev, ...a) { for (const f of this.handlers[ev] || []) { try { f(...a); } catch (e) { console.error(e); } } }
  peers() { return []; }
}

// Offline play: you are the host and the only player.
export class SoloNet extends Base {
  send(msg) { this.emit('msg', this.myId, msg); }
  sendTo(pid, msg) { if (pid === this.myId) this.emit('msg', pid, msg); }
  broadcast() { /* nobody else */ }
  close() {}
}

function getPeerClass() { return typeof window !== 'undefined' ? window.Peer : null; }

export class PeerNet extends Base {
  constructor(o = {}) { super(); this.peer = null; this.conns = new Map(); this.hostConn = null; this.online = true; this.closed = false; this.relayOnly = !!o.relayOnly; }

  _newPeer(id) {
    const Peer = getPeerClass();
    if (!Peer) throw new Error('nopeer');
    let opts = PEER_OPTS;
    if (this.relayOnly) { opts = relayOnlyOpts(); if (!opts) throw 'norelay'; }
    return id ? new Peer(id, opts) : new Peer(opts);
  }

  // Become a host with this id. Resolves true, or rejects with an error type.
  host(roomId) {
    return loadRelay().then((ok) => { if (this.relayOnly && !relayOnlyOpts()) throw 'norelay'; return this._host(roomId); });
  }

  _host(roomId) {
    return new Promise((resolve, reject) => {
      let peer;
      try { peer = this._newPeer(NET_PREFIX + roomId); } catch (e) { reject(e === 'norelay' ? 'norelay' : 'nopeer'); return; }
      const t = setTimeout(() => { reject('timeout'); try { peer.destroy(); } catch (e) {} }, 10000);
      peer.on('open', (id) => {
        clearTimeout(t);
        this.peer = peer; this.isHost = true; this.myId = id; this.code = roomId;
        peer.on('connection', (c) => this._accept(c));
        resolve(true);
      });
      peer.on('error', (err) => {
        if (!this.peer) { clearTimeout(t); reject(err.type || 'error'); try { peer.destroy(); } catch (e) {} return; }
        if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error') this.emit('warn', 'Connection to the lobby server dropped. Players already in can keep playing.');
      });
      peer.on('disconnected', () => { if (!this.closed) { try { peer.reconnect(); } catch (e) {} } });
    });
  }

  _accept(c) {
    if (this.conns.size >= MAX_PLAYERS - 1) {
      c.on('open', () => { c.send({ t: 'full' }); setTimeout(() => c.close(), 300); });
      return;
    }
    c.on('open', () => {
      this.conns.set(c.peer, c);
      this.emit('join', c.peer);
    });
    c.on('data', (d) => { if (d && typeof d === 'object') this.emit('msg', c.peer, d); });
    const gone = () => { if (this.conns.get(c.peer) === c) { this.conns.delete(c.peer); this.emit('leave', c.peer); } };
    c.on('close', gone);
    c.on('error', gone);
  }

  _clientPeer() {
    if (this.peer && !this.peer.destroyed && this.peer.open) return Promise.resolve(this.peer);
    return loadRelay().then(() => { if (this.relayOnly && !relayOnlyOpts()) throw 'norelay'; return this._clientPeer2(); });
  }

  _clientPeer2() {
    return new Promise((resolve, reject) => {
      if (this.peer && !this.peer.destroyed && this.peer.open) { resolve(this.peer); return; }
      let peer;
      try { peer = this._newPeer(); } catch (e) { reject(e === 'norelay' ? 'norelay' : 'nopeer'); return; }
      const t = setTimeout(() => { reject('timeout'); try { peer.destroy(); } catch (e) {} }, 10000);
      peer.on('open', (id) => { clearTimeout(t); this.peer = peer; this.myId = id; resolve(peer); });
      peer.on('error', (err) => {
        if (!this.peer) { clearTimeout(t); reject(err.type || 'error'); }
        else if (this._pending) this._pending(err.type || 'error');
      });
    });
  }

  // Join a host. Resolves when the data channel is open.
  async join(roomId, timeoutMs = 8000) {
    const peer = await this._clientPeer();
    this.isHost = false;
    return new Promise((resolve, reject) => {
      let c;
      try { c = peer.connect(NET_PREFIX + roomId, { reliable: true, serialization: 'json' }); }
      catch (e) { reject('error'); return; }
      let done = false;
      const fail = (why) => { if (done) return; done = true; this._pending = null; clearTimeout(t); try { c.close(); } catch (e) {} reject(why); };
      this._pending = (type) => { if (type === 'peer-unavailable') fail('unavailable'); };
      const t = setTimeout(() => fail('timeout'), timeoutMs);
      c.on('open', () => {
        if (done) return; done = true; this._pending = null; clearTimeout(t);
        this.hostConn = c; this.code = roomId;
        c.on('data', (d) => { if (d && typeof d === 'object') this.emit('msg', c.peer, d); });
        c.on('close', () => { if (this.hostConn === c && !this.closed) this.emit('lost'); });
        c.on('error', () => { if (this.hostConn === c && !this.closed) this.emit('lost'); });
        resolve(c.peer);
      });
      c.on('error', () => fail('error'));
    });
  }

  send(msg) { // to host
    if (this.isHost) { this.emit('msg', this.myId, msg); return; }
    if (this.hostConn && this.hostConn.open) { try { this.hostConn.send(msg); } catch (e) {} }
  }
  sendTo(pid, msg) {
    if (pid === this.myId) { this.emit('msg', pid, msg); return; }
    const c = this.conns.get(pid);
    if (c && c.open) { try { c.send(msg); } catch (e) {} }
  }
  broadcast(msg, except) {
    for (const [pid, c] of this.conns) if (pid !== except && c.open) { try { c.send(msg); } catch (e) {} }
  }
  peers() { return [...this.conns.keys()]; }
  close() {
    this.closed = true;
    try { if (this.hostConn) this.hostConn.close(); } catch (e) {}
    for (const c of this.conns.values()) { try { c.close(); } catch (e) {} }
    try { if (this.peer) this.peer.destroy(); } catch (e) {}
    this.conns.clear(); this.hostConn = null; this.peer = null;
  }
}

// Quick Play: join the first public lobby that has room, or open a new one.
export async function quickPlay(onStatus = () => {}, o = {}) {
  const slots = o.slots || 12, pre = o.prefix || 'qp-', what = o.what || 'lobby';
  // v2.34: strangers only meet through the relay. If it can't be reached, Quick Play doesn't start (no direct links)
  await loadRelay(); if (!relayOnlyOpts()) throw 'norelay';
  for (let i = 1; i <= slots; i++) {
    const net = new PeerNet({ relayOnly: true });
    onStatus(`Looking for a ${what} (${i}/${slots})...`);
    try {
      await net.join(pre + i, 6000);
      const answer = await new Promise((res) => {
        const t = setTimeout(() => res('ok'), 2500);
        net.on('msg', (_f, m) => { if (m.t === 'full' || m.t === 'busy') { clearTimeout(t); res('full'); } else if (m.t === 'welcome') { clearTimeout(t); res(o.city && !m.city ? 'full' : 'ok'); } });
      });
      if (answer === 'ok') { if (o.city) net.city = true; return net; }
      net.close();
      continue;
    } catch (e) {
      net.close();
      if (e === 'nopeer' || e === 'norelay') throw e;
      if (e !== 'unavailable') { if (e === 'timeout' && i === 1) { /* signalling slow: keep trying */ } }
    }
    // nobody hosts this slot: try to claim it
    const hostNet = new PeerNet({ relayOnly: true });
    try {
      onStatus(`Opening a new ${what}...`);
      await hostNet.host(pre + i);
      hostNet.publicLobby = true; if (o.city) hostNet.city = true;
      return hostNet;
    } catch (e) {
      hostNet.close();
      if (e === 'nopeer' || e === 'norelay') throw e;
      // id taken (someone else just made it) or error: try the next slot
    }
  }
  throw 'nolobby';
}

// In-memory network for tests: a hub with one host and many clients.
export class LoopHub {
  constructor() { this.nodes = new Map(); this.hostId = null; this.queue = []; }
  make(id, isHost) {
    const hub = this;
    const n = new Base();
    n.myId = id; n.isHost = isHost; n.online = true;
    n.send = (msg) => { if (isHost) n.emit('msg', id, msg); else hub.queue.push([hub.hostId, id, msg]); };
    n.sendTo = (pid, msg) => { if (pid === id) n.emit('msg', id, msg); else hub.queue.push([pid, id, msg]); };
    n.broadcast = (msg, except) => { for (const pid of hub.nodes.keys()) if (pid !== id && pid !== except) hub.queue.push([pid, id, msg]); };
    n.peers = () => [...hub.nodes.keys()].filter((p) => p !== id);
    n.close = () => { hub.nodes.delete(id); const h = hub.nodes.get(hub.hostId); if (h && h !== n) h.emit('leave', id); };
    this.nodes.set(id, n);
    if (isHost) this.hostId = id;
    else { const h = this.nodes.get(this.hostId); if (h) setTimeout(() => h.emit('join', id), 0); }
    return n;
  }
  flush() {
    let guard = 0;
    while (this.queue.length && guard++ < 10000) {
      const [to, from, msg] = this.queue.shift();
      const n = this.nodes.get(to);
      if (!n) continue;
      try { n.emit('msg', from, JSON.parse(JSON.stringify(msg))); }
      catch (e) { try { n.emit('msg', from, msg); } catch (e2) { /* bad test message */ } }
    }
  }
}
