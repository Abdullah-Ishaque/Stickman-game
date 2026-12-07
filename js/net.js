// =============================================================================
// net.js — play online with friends (up to 4 players), peer-to-peer.
//
// We use PeerJS (loaded from a CDN in index.html). It connects browsers
// directly with WebRTC; PeerJS's free public server only helps them find
// each other using a ROOM CODE.
//
// HOW IT WORKS — "host-authoritative":
//   * One player HOSTS. The host's computer runs the real game simulation
//     (all fighters, AI bots, damage, magic…).
//   * Friends JOIN with the room code. They only send their keyboard/mouse
//     INPUT to the host, and the host sends back SNAPSHOTS (positions, HP,
//     states…) 30 times per second plus EVENTS (sparks, sounds, popups).
//   * Nobody can cheat by editing their own HP, and everyone sees the same fight.
//   * Empty slots are filled with AI bots.
// =============================================================================
import { CONFIG, SPELL_KEYS } from './config.js';
import { emptyInput } from './input.js';

const THEMES = ['fire', 'ice', 'lightning'];

// Room codes avoid letters that are easy to confuse (O/0, I/1)
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
// buttons that are "pressed once" (must never be lost between network packets)
const EDGE_KEYS = ['light', 'heavy', 'dodge', 'cast', 'switchTarget', 'super', 'finisher', 'kick', 'grab', 'taunt'];
const makeCode = () => Array.from({ length: 5 }, () => CODE_CHARS[(Math.random() * CODE_CHARS.length) | 0]).join('');

// =============================================================================
// RemoteController — on the host, stands in for a friend's keyboard.
// =============================================================================
export class RemoteController {
  constructor() {
    this.latest = emptyInput();
    this.edges = {};
  }
  // Called when an input message arrives. "Edge" buttons (pressed once) are
  // remembered until the game uses them, so a quick click is never lost.
  receive(inp) {
    for (const k of EDGE_KEYS) if (inp[k]) this.edges[k] = true;
    this.latest = { ...this.latest, ...inp, light: false, heavy: false, dodge: false, cast: false, switchTarget: false, super: false, finisher: false, kick: false, grab: false, taunt: false };
  }
  getInput() {
    const i = { ...this.latest, ...this.edges };
    this.edges = {};
    return i;
  }
}

export class Net {
  constructor(game) {
    this.game = game;
    this.peer = null;
    this.isHost = false;
    this.conns = new Map();      // host: peerId -> connection
    this.hostConn = null;        // guest: connection to the host
    this.myPid = null;
    this.code = null;
    this.lobby = null;           // { mode, difficulty, players: [{pid, name, team, spell}] }
    this.sendTimer = 0;
    this.pendingInput = null;    // guest: input gathered since the last send
    this.onLobby = () => {};     // set by main.js — called whenever the lobby changes
    this.onStatus = () => {};    // set by main.js — status/error text
    this.onClosed = () => {};    // set by main.js — connection lost
  }

  get active() { return !!this.peer; }

  // ---------------------------------------------------------------- hosting
  host(name, spell, theme = 'fire') {
    if (typeof Peer === 'undefined') { this.onStatus('Could not load PeerJS (are you offline?)', true); return; }
    this.isHost = true;
    this.code = makeCode();
    this.myPid = 'host';
    this.lobby = { mode: 'duel', difficulty: 'normal', players: [{ pid: 'host', name, team: 'blue', spell, theme }] };
    this.onStatus('Creating room…');
    this.peer = new Peer(CONFIG.NET_ROOM_PREFIX + this.code);
    this.peer.on('open', () => { this.onStatus(''); this.onLobby(); });
    this.peer.on('connection', (conn) => this.acceptGuest(conn));
    this.peer.on('error', (e) => {
      if (e.type === 'unavailable-id') { this.leave(); this.host(name, spell, theme); return; } // code taken, try another
      this.onStatus('Network error: ' + e.type, true);
    });
  }

  acceptGuest(conn) {
    conn.on('open', () => {
      if (this.lobby.players.length >= 4 || this.game.phase !== 'menu') {
        conn.send({ t: 'reject', reason: this.game.phase !== 'menu' ? 'Match already running' : 'Room is full' });
        setTimeout(() => conn.close(), 300);
        return;
      }
      this.conns.set(conn.peer, conn);
    });
    conn.on('data', (msg) => this.hostReceive(conn, msg));
    conn.on('close', () => this.guestLeft(conn.peer));
    conn.on('error', () => this.guestLeft(conn.peer));
  }

  hostReceive(conn, msg) {
    const pid = conn.peer;
    switch (msg.t) {
      case 'hello': {
        if (this.lobby.players.some((p) => p.pid === pid)) return;
        const blue = this.lobby.players.filter((p) => p.team === 'blue').length;
        const red = this.lobby.players.filter((p) => p.team === 'red').length;
        this.lobby.players.push({
          pid, name: String(msg.name || 'Player').slice(0, 14),
          team: red <= blue ? 'red' : 'blue',
          spell: SPELL_KEYS.includes(msg.spell) ? msg.spell : 'fireball',
          theme: THEMES.includes(msg.theme) ? msg.theme : 'fire',
        });
        this.broadcastLobby();
        break;
      }
      case 'pref': { // a guest changed team or magic power
        const p = this.lobby.players.find((q) => q.pid === pid);
        if (!p) return;
        if (msg.team === 'blue' || msg.team === 'red') p.team = msg.team;
        if (SPELL_KEYS.includes(msg.spell)) p.spell = msg.spell;
        if (THEMES.includes(msg.theme)) p.theme = msg.theme;
        this.broadcastLobby();
        break;
      }
      case 'input': {
        const f = this.game.fighters.find((x) => x.pid === pid);
        if (f && f.controller instanceof RemoteController) f.controller.receive(msg.i);
        break;
      }
    }
  }

  guestLeft(pid) {
    if (!this.conns.has(pid)) return;
    this.conns.delete(pid);
    const p = this.lobby?.players.find((q) => q.pid === pid);
    if (this.lobby) this.lobby.players = this.lobby.players.filter((q) => q.pid !== pid);
    // If a match is running, a bot takes over their stickman.
    if (this.game.phase !== 'menu') this.game.replaceWithBot(pid);
    if (p) this.game.ui.toast(`${p.name} left`);
    this.broadcastLobby();
  }

  // Host changed something in the lobby (mode, difficulty, own team/spell)
  setPref(changes) {
    if (this.isHost) {
      if (changes.mode) this.lobby.mode = changes.mode;
      if (changes.difficulty) this.lobby.difficulty = changes.difficulty;
      const me = this.lobby.players.find((p) => p.pid === 'host');
      if (changes.team) me.team = changes.team;
      if (changes.spell) me.spell = changes.spell;
      if (changes.theme) me.theme = changes.theme;
      this.broadcastLobby();
    } else if (this.hostConn) {
      this.hostConn.send({ t: 'pref', ...changes });
    }
  }

  broadcastLobby() {
    this.broadcast({ t: 'lobby', lobby: this.lobby });
    this.onLobby();
  }

  broadcast(msg) {
    for (const c of this.conns.values()) if (c.open) c.send(msg);
  }

  // Returns an error string, or null if the teams are OK to start.
  checkTeams() {
    const size = this.lobby.mode === 'duel' ? 1 : 2;
    for (const team of ['blue', 'red']) {
      const n = this.lobby.players.filter((p) => p.team === team).length;
      if (n > size) return `Too many players on ${team} team for ${this.lobby.mode === 'duel' ? 'Duel' : '2v2'}`;
    }
    return null;
  }

  // Host presses START: tell everyone the setup and start locally.
  startMatch() {
    const err = this.checkTeams();
    if (err) { this.onStatus(err, true); return; }
    const setup = this.game.buildSetup({
      mode: this.lobby.mode, difficulty: this.lobby.difficulty,
      humans: this.lobby.players.map((p) => ({ pid: p.pid, name: p.name, team: p.team, spell: p.spell, theme: p.theme })),
    });
    this.broadcast({ t: 'start', setup });
    this.game.startMatch(setup, 'host', 'host');
  }

  // Host: called every frame during a match; sends a snapshot 30x per second.
  hostTick(dt) {
    this.sendTimer -= dt;
    if (this.sendTimer > 0) return;
    this.sendTimer = 1 / CONFIG.NET_SEND_RATE;
    this.broadcast({ t: 'snap', s: this.game.snapshot() });
  }

  backToLobby() {
    this.broadcast({ t: 'toLobby' });
  }

  // ---------------------------------------------------------------- joining
  join(code, name, spell, theme = 'fire') {
    if (typeof Peer === 'undefined') { this.onStatus('Could not load PeerJS (are you offline?)', true); return; }
    code = code.trim().toUpperCase();
    if (code.length < 4) { this.onStatus('Enter the room code from your friend', true); return; }
    this.isHost = false;
    this.code = code;
    this.onStatus('Connecting…');
    this.peer = new Peer();
    this.peer.on('open', (id) => {
      this.myPid = id;
      const conn = this.peer.connect(CONFIG.NET_ROOM_PREFIX + code, { reliable: true });
      this.hostConn = conn;
      conn.on('open', () => { this.onStatus('Connected!'); conn.send({ t: 'hello', name, spell, theme }); });
      conn.on('data', (msg) => this.guestReceive(msg));
      conn.on('close', () => this.lostHost());
      conn.on('error', () => this.lostHost());
    });
    this.peer.on('error', (e) => {
      if (e.type === 'peer-unavailable') this.onStatus('Room not found. Check the code.', true);
      else this.onStatus('Network error: ' + e.type, true);
      this.leave(true);
    });
  }

  guestReceive(msg) {
    switch (msg.t) {
      case 'reject': this.onStatus(msg.reason, true); this.leave(true); break;
      case 'lobby': this.lobby = msg.lobby; this.onLobby(); break;
      case 'start': this.game.startMatch(msg.setup, 'client', this.myPid); break;
      case 'snap': this.game.applySnapshot(msg.s); break;
      case 'toLobby': this.game.returnToLobby(); break;
    }
  }

  // Guest: gather input every frame, send it 30x per second.
  guestTick(dt, input) {
    if (!this.pendingInput) this.pendingInput = { ...input };
    else {
      for (const k of EDGE_KEYS) this.pendingInput[k] ||= input[k];
      for (const k of ['moveX', 'moveZ', 'sprint', 'blockHeld', 'aimYaw', 'lockOn']) this.pendingInput[k] = input[k];
    }
    this.sendTimer -= dt;
    if (this.sendTimer > 0) return;
    this.sendTimer = 1 / CONFIG.NET_SEND_RATE;
    if (this.hostConn?.open) this.hostConn.send({ t: 'input', i: this.pendingInput });
    this.pendingInput = null;
  }

  lostHost() {
    if (!this.peer) return;
    this.leave(true);
    this.onClosed('Lost connection to the host.');
  }

  leave(silent = false) {
    const peer = this.peer;
    this.peer = null;
    for (const c of this.conns.values()) c.close();
    this.conns.clear();
    this.hostConn?.close();
    this.hostConn = null;
    this.lobby = null;
    try { peer?.destroy(); } catch { /* ignore */ }
    if (!silent) this.onStatus('');
  }
}
