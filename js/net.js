// Networking. Star layout: the host runs the round, everyone else talks only to the host.
// Uses PeerJS (WebRTC) with the free public PeerJS server for finding each other.
import { NET_PREFIX, MAX_PLAYERS } from './config.js';

const PEER_OPTS = { debug: 0, config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:global.stun.twilio.com:3478' }] } };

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
  constructor() { super(); this.peer = null; this.conns = new Map(); this.hostConn = null; this.online = true; this.closed = false; }

  _newPeer(id) {
    const Peer = getPeerClass();
    if (!Peer) throw new Error('nopeer');
    return id ? new Peer(id, PEER_OPTS) : new Peer(PEER_OPTS);
  }

  // Become a host with this id. Resolves true, or rejects with an error type.
  host(roomId) {
    return new Promise((resolve, reject) => {
      let peer;
      try { peer = this._newPeer(NET_PREFIX + roomId); } catch (e) { reject('nopeer'); return; }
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
    return new Promise((resolve, reject) => {
      if (this.peer && !this.peer.destroyed && this.peer.open) { resolve(this.peer); return; }
      let peer;
      try { peer = this._newPeer(); } catch (e) { reject('nopeer'); return; }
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
      const c = peer.connect(NET_PREFIX + roomId, { reliable: true, serialization: 'json' });
      let done = false;
      const fail = (why) => { if (done) return; done = true; this._pending = null; clearTimeout(t); try { c.close(); } catch (e) {} reject(why); };
      this._pending = (type) => { if (type === 'peer-unavailable') fail('unavailable'); };
      const t = setTimeout(() => fail('timeout'), timeoutMs);
      c.on('open', () => {
        if (done) return; done = true; this._pending = null; clearTimeout(t);
        this.hostConn = c; this.code = roomId;
        c.on('data', (d) => { if (d && typeof d === 'object') this.emit('msg', c.peer, d); });
        c.on('close', () => { if (this.hostConn === c && !this.closed) this.emit('lost'); });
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
export async function quickPlay(onStatus = () => {}) {
  const slots = 12;
  for (let i = 1; i <= slots; i++) {
    const net = new PeerNet();
    onStatus(`Looking for a lobby (${i}/${slots})...`);
    try {
      await net.join('qp-' + i, 6000);
      const answer = await new Promise((res) => {
        const t = setTimeout(() => res('ok'), 2500);
        net.on('msg', (_f, m) => { if (m.t === 'full' || m.t === 'busy') { clearTimeout(t); res('full'); } else if (m.t === 'welcome') { clearTimeout(t); res('ok'); } });
      });
      if (answer === 'ok') return net;
      net.close();
      continue;
    } catch (e) {
      net.close();
      if (e === 'nopeer') throw e;
      if (e !== 'unavailable') { if (e === 'timeout' && i === 1) { /* signalling slow: keep trying */ } }
    }
    // nobody hosts this slot: try to claim it
    const hostNet = new PeerNet();
    try {
      onStatus('Opening a new lobby...');
      await hostNet.host('qp-' + i);
      hostNet.publicLobby = true;
      return hostNet;
    } catch (e) {
      hostNet.close();
      if (e === 'nopeer') throw e;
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
      if (n) n.emit('msg', from, JSON.parse(JSON.stringify(msg)));
    }
  }
}
