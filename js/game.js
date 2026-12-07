// =============================================================================
// game.js — the Game object ties everything together:
//   * creates the fighters for a match (humans + AI bots)
//   * runs rounds: countdown -> fight -> round end -> … -> match end
//   * the main update: input -> fighters -> collisions -> hits -> magic
//   * hit-stop, slow motion, camera shake and the third-person camera
//   * online: making snapshots (host) and applying them (guest)
// =============================================================================
import * as THREE from 'three';
import { CONFIG, TEAM_COLORS, SPELL_KEYS } from './config.js';
import { createWorld } from './arena.js';
import { Fighter, yawTo, angleDiff } from './fighter.js';
import { Effects, handleFx } from './effects.js';
import { updateSwordHits } from './combat.js';
import { updateMagic, updateMagicVisuals, serializeMagic, applyMagicNet, clearMagic } from './magic.js';
import { AIController } from './ai.js';
import { InputManager, emptyInput } from './input.js';
import { RemoteController } from './net.js';
import { audio } from './audio.js';
import { CameraDirector } from './camera.js';
import { startFinisher, updateFinisher, endSuper } from './cinematics.js';

const BOT_NAMES = ['Volt', 'Ember', 'Frost', 'Gale', 'Shade', 'Rook', 'Nova', 'Blitz'];

// The local player's controller: just reads the keyboard/mouse.
class LocalController {
  constructor(game) { this.game = game; }
  getInput() { return this.game.localInput ?? emptyInput(this.game.camYaw); }
}

export class Game {
  constructor(container) {
    Object.assign(this, createWorld(container)); // renderer, scene, camera, composer, pillars
    this.effects = new Effects(this.scene);
    this.input = new InputManager(this.renderer.domElement);
    this.ui = null;          // set by main.js
    this.net = null;         // set by main.js

    this.fighters = [];
    this.projectiles = [];
    this.strikes = [];
    this.role = 'offline';   // 'offline' | 'host' | 'client'
    this.phase = 'menu';     // 'menu' | 'countdown' | 'fight' | 'roundEnd' | 'matchEnd'
    this.phaseTime = 0;
    this.round = 1;
    this.wins = { blue: 0, red: 0 };
    this.roundWinner = null;
    this.paused = false;

    this.hitStopTime = 0;
    this.slowMoTime = 0;
    this.slowMoScale = 1;
    this.trauma = 0;        // camera shake amount 0..1 (see updateCamera)
    this.fovKick = 0;       // brief zoom punch on big impacts

    this.camYaw = 0;
    this.camPitch = 0.22;
    this.lockOn = true;
    this.localFighter = null;
    this.localInput = null;
    this.menuAngle = 0;

    this.director = new CameraDirector(this);
    this.cinematicLock = null;   // Set of fighters in a cinematic (everyone else freezes)
    this.finisher = null;        // running finisher script (cinematics.js)
    this.finishUsed = false;
    this.lastPhase = 'menu';
    // Settings (menu toggles), remembered between visits
    this.settings = { cinematics: true, slowmo: true, graphics: 'high', ...JSON.parse(localStorage.getItem('stick.settings') || '{}') };
    this.setQuality(this.settings.graphics);
    this.time = 0;          // game clock (seconds of simulated time)
    this.aberration = 0;    // color-fringe strength on big impacts
  }

  saveSettings() { localStorage.setItem('stick.settings', JSON.stringify(this.settings)); }

  // ===========================================================================
  // Events & feel
  // ===========================================================================
  // Every sound/particle/popup goes through here (see effects.js).
  fx(name, data) {
    handleFx(this, name, data);
    if (this.role === 'host') this.outbox.push([name, data]);
  }
  hitStop(t) { this.hitStopTime = Math.max(this.hitStopTime, t); }
  slowMo(t, scale) { this.slowMoTime = t; this.slowMoScale = scale; }
  // Camera shake uses "trauma" (Squirrel Eiserloh, GDC 2016): hits ADD trauma,
  // it fades over time, and the shake strength is trauma squared — so small
  // hits barely shake and big hits shake a lot.
  shake(a) {
    this.trauma = Math.min(1, this.trauma + a);
    if (a >= 0.35) this.aberration = Math.max(this.aberration, a * 0.012); // big hits fringe the colors
    if (a >= 0.4) this.fovKick = Math.max(this.fovKick, a * 6);
  }

  // ===========================================================================
  // Fighter lookups (used by fighters, AI, magic)
  // ===========================================================================
  getFighter(id) { return this.fighters.find((f) => f.id === id) ?? null; }

  enemiesOf(f) { return this.fighters.filter((e) => e.team !== f.team && e.alive); }

  nearestEnemy(f) {
    let best = null, bd = Infinity;
    for (const e of this.enemiesOf(f)) {
      const d = e.pos.distanceTo(f.pos);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  // Tab: cycle through living enemies
  nextTarget(f) {
    const list = this.enemiesOf(f);
    if (!list.length) return null;
    const i = list.indexOf(f.target);
    return list[(i + 1) % list.length];
  }

  // ===========================================================================
  // Match setup
  // ===========================================================================
  /**
   * Build the list of fighters for a match.
   * humans: [{ pid, name, team, spell }]. Empty slots become AI bots.
   */
  buildSetup({ mode, difficulty, humans }) {
    const size = mode === 'duel' ? 1 : 2;
    const players = [];
    let id = 1;
    const usedNames = new Set();
    for (const team of ['blue', 'red']) {
      const onTeam = humans.filter((h) => h.team === team).slice(0, size);
      for (let i = 0; i < size; i++) {
        const h = onTeam[i];
        let name = h?.name;
        if (!h) {
          do name = BOT_NAMES[(Math.random() * BOT_NAMES.length) | 0] + ' (AI)'; while (usedNames.has(name));
        }
        usedNames.add(name);
        players.push({
          id: id++, team, name, slot: i,
          color: TEAM_COLORS[team][i],
          spell: h?.spell ?? SPELL_KEYS[(Math.random() * SPELL_KEYS.length) | 0], // bots get a random power
          theme: h?.theme ?? ['fire', 'ice', 'lightning'][(Math.random() * 3) | 0], // super/finisher theme
          pid: h?.pid ?? null,          // which human controls it (null = AI)
        });
      }
    }
    return { mode, difficulty, players };
  }

  /**
   * Start a match.
   * role: 'offline' | 'host' | 'client'.  myPid: which player entry is "me".
   */
  startMatch(setup, role, myPid) {
    this.hidePreview();
    this.clearMatch();
    this.setup = setup;
    this.role = role;
    this.outbox = [];
    for (const p of setup.players) {
      const f = new Fighter(this, { id: p.id, name: p.name, team: p.team, color: p.color, spell: p.spell, theme: p.theme, isHuman: !!p.pid });
      f.pid = p.pid;
      f.slot = p.slot;
      if (role !== 'client') {
        if (p.pid === myPid) f.controller = new LocalController(this);
        else if (p.pid) f.controller = new RemoteController();
        else f.controller = new AIController(f, setup.difficulty);
      }
      if (p.pid === myPid) this.localFighter = f;
      this.fighters.push(f);
    }
    this.wins = { blue: 0, red: 0 };
    this.round = 1;
    for (const f of this.fighters) f.meter = 0;
    this.input.enabled = true;
    this.input.reset();
    this.ui.setupMatch(this);
    if (role !== 'client') this.startRound();
    else { this.phase = 'countdown'; this.phaseTime = CONFIG.COUNTDOWN_TIME; }
    this.input.lockPointer();
  }

  startRound() {
    clearMagic(this);
    this.placeFighters();
    this.phase = 'countdown';
    this.phaseTime = CONFIG.COUNTDOWN_TIME;
    this.roundWinner = null;
    this.hitStopTime = this.slowMoTime = 0;
    this.cinematicLock = null;
    this.finisher = null;
    this.finishUsed = false;
    this.finishVictim = null;
  }

  // Blue team starts on one side, red on the other, facing each other.
  placeFighters() {
    for (const f of this.fighters) {
      const side = f.team === 'blue' ? -1 : 1;
      const x = this.setup.mode === 'duel' ? 0 : (f.slot === 0 ? -2.5 : 2.5);
      f.reset(x, side * 7, side === -1 ? 0 : Math.PI);
    }
    if (this.localFighter) this.camYaw = this.localFighter.yaw;
  }

  clearMatch() {
    for (const f of this.fighters) f.dispose();
    this.fighters = [];
    clearMagic(this);
    this.localFighter = null;
    this.ui?.clearMatch();
  }

  // ---- Mixamo preview: a stickman in the middle of the arena playing a clip
  showPreview(clipName) {
    if (!this.previewFighter) {
      this.previewFighter = new Fighter(this, { id: 999, name: 'preview', team: 'blue', color: TEAM_COLORS.blue[0], spell: 'fireball' });
      this.previewFighter.reset(0, 0, 0);
    }
    this.previewFighter.forceClip = clipName;
    this.previewFighter.loopTime = 0;
  }

  hidePreview() {
    this.previewFighter?.dispose();
    this.previewFighter = null;
    this.camera.clearViewOffset();
  }

  // Back to the main menu (offline) — or lobby (online)
  quitToMenu() {
    this.clearMatch();
    this.phase = 'menu';
    this.lastPhase = 'menu';
    this.paused = false;
    this.cinematicLock = null;
    this.finisher = null;
    this.director.mode = 'gameplay';
    this.ui?.setCinematic(false);
    this.input.enabled = false;
    document.exitPointerLock?.();
  }

  returnToLobby() {
    this.quitToMenu();
    this.ui.showLobby?.();
  }

  // An online friend disconnected: a bot takes over their stickman.
  replaceWithBot(pid) {
    const f = this.fighters.find((x) => x.pid === pid);
    if (!f) return;
    f.pid = null;
    f.name += ' (AI)';
    f.controller = new AIController(f, this.setup.difficulty);
    this.ui.setupMatch(this);
  }

  // ===========================================================================
  // MAIN UPDATE — called every animation frame by main.js
  // ===========================================================================
  update(realDt) {
    realDt = Math.min(realDt, 0.05); // avoid huge jumps if the tab was in the background

    // living arena: fire flicker, embers, film grain, impact color fringes
    this.atmosphere.update(realDt, this.effects);
    this.aberration = Math.max(0, this.aberration - realDt * 0.06);
    this.post.grade.uniforms.ca.value = this.aberration;
    this.post.grade.uniforms.time.value = (this.post.grade.uniforms.time.value + realDt) % 100;

    if (this.phase === 'menu') {
      if (this.previewFighter) {
        // Mixamo screen: show the animation on a stickman, camera close by
        this.previewFighter.updateVisual(realDt, this);
        this.menuAngle += realDt * 0.25;
        this.camera.position.set(Math.sin(this.menuAngle) * 4.6, 1.5, Math.cos(this.menuAngle) * 4.6);
        this.camera.lookAt(0, 1, 0);
        // shift the picture so the stickman shows up on the RIGHT (the menu covers the left)
        const w = window.innerWidth, h = window.innerHeight;
        this.camera.setViewOffset(w, h, -w * 0.27, 0, w, h);
        this.effects.update(realDt);
        this.composer.render();
        return;
      }
      this.menuCamera(realDt);
      this.effects.update(realDt);
      this.composer.render();
      return;
    }

    // ---- local player input (also needed by online guests)
    const mouse = this.input.consumeMouse();
    if (!this.paused) this.updateCameraAngles(mouse);
    this.localInput = (this.paused || !this.input.isLocked()) ? emptyInput(this.camYaw) : this.input.sample(this.camYaw, this.lockOn);
    this.localInput.lockOn = this.lockOn;
    if (this.localInput.toggleLock) this.lockOn = !this.lockOn;
    if (this.localInput.switchTarget) this.lockOn = true;

    // ---- time control: hit-stop freezes, slow-mo slows down
    let dt = realDt;
    if (this.paused && this.role === 'offline') dt = 0;
    else if (this.hitStopTime > 0) { this.hitStopTime -= realDt; dt = 0; }
    else if (this.slowMoTime > 0) { dt = realDt * this.slowMoScale; this.slowMoTime -= dt; }

    if (this.role === 'client') {
      // Guests don't simulate: send input, show what the host tells us.
      this.net.guestTick(realDt, this.localInput);
      for (const f of this.fighters) {
        f.stateTime += dt;              // keep animations smooth between snapshots
        f.updateVisual(dt, this);
      }
      updateMagicVisuals(this, realDt);
    } else {
      this.simulate(dt);
      if (this.role === 'host') this.net.hostTick(realDt);
    }

    this.watchPhase();
    this.effects.update(dt);
    this.director.update(realDt);
    audio.listener = { x: this.camera.position.x, z: this.camera.position.z };
    this.ui.update(realDt, this);
    this.composer.render();
  }

  // The real game logic (offline + host only)
  simulate(dt) {
    this.time += dt;
    // ---- round flow
    if (dt > 0) this.phaseTime -= dt;
    if (this.phase === 'countdown' && this.phaseTime <= 0) { this.phase = 'fight'; this.phaseTime = 0; }
    else if (this.phase === 'roundEnd' && this.phaseTime <= 0) this.nextRoundOrEnd();
    else if (this.phase === 'finishThem' && this.phaseTime <= 0) {
      // nobody performed a finisher: the loser just collapses (ragdoll)
      const v = this.finishVictim;
      this.phase = 'fight';
      if (v) { v.setState('idle'); v.die(this); }
    } else if (this.phase === 'finisher') updateFinisher(this, dt);

    const canFight = ['fight', 'roundEnd', 'finishThem', 'finisher'].includes(this.phase);
    const lock = this.cinematicLock;

    // ---- 1) every fighter thinks + moves (fighters outside a cinematic freeze)
    for (const f of this.fighters) {
      if (dt <= 0) break;
      if (lock && !lock.has(f)) continue;
      const input = canFight && f.controller ? f.controller.getInput(dt, this) : emptyInput(f.yaw);
      if (!canFight) input.targetId = this.nearestEnemy(f)?.id;
      // FINISH THEM: the right button sequence up close starts a finisher
      const v = this.finishVictim;
      if (this.phase === 'finishThem' && input.finisher && v && f.team !== v.team && f.canAct &&
          f.pos.distanceTo(v.pos) <= CONFIG.FINISHER.RANGE) {
        startFinisher(this, f, v);
        this.cinematicLock = new Set([f, v]);
        continue;
      }
      f.update(dt, input, this);
    }
    // safety: a super whose attacker stopped (e.g. was killed) releases the victim
    if (lock && this.phase !== 'finisher') {
      const atk = [...lock].find((f) => f.state === 'super');
      if (!atk) { const a = [...lock].find((f) => f.superVictimId); endSuper(this, a ?? [...lock][0], this.getFighter(a?.superVictimId)); }
    }
    // ---- 2) push overlapping fighters apart
    this.separateFighters();
    // ---- 3) animation (this also moves the swords and fires animation events)
    for (const f of this.fighters) f.updateVisual(lock && !lock.has(f) ? 0 : dt, this);
    // ---- 4) sword hits + magic
    if (dt > 0 && canFight) {
      updateSwordHits(this);
      if (!lock) updateMagic(this, dt);
    }
    updateMagicVisuals(this, lock ? 0 : dt);
    // ---- 5) did a team lose?
    if (this.phase === 'fight') this.checkRoundEnd();
  }

  // The match-deciding knockout -> the loser stands dazed: "FINISH THEM!"
  tryFinishThem(victim) {
    if (this.finishUsed || this.phase !== 'fight') return false;
    if (this.fighters.some((f) => f !== victim && f.team === victim.team && f.alive)) return false;
    const winner = victim.team === 'blue' ? 'red' : 'blue';
    if (this.wins[winner] + 1 < CONFIG.ROUNDS_TO_WIN) return false;
    this.finishUsed = true;
    this.cinematicLock = null;
    victim.hp = 0;
    victim.burnTime = 0;
    victim.setState('finishMe');
    this.phase = 'finishThem';
    this.phaseTime = CONFIG.FINISHER.WINDOW;
    this.finishVictim = victim;
    this.fx('finishThem', { id: victim.id });
    return true;
  }

  // Phase changes drive the camera director (works for host AND online guests)
  watchPhase() {
    if (this.phase === this.lastPhase) return;
    const prev = this.lastPhase;
    this.lastPhase = this.phase;
    if (this.phase === 'countdown') this.director.intro(this.fighters);
    if (prev === 'countdown' && this.director.mode === 'intro') this.director.stop();
    if (this.phase === 'matchEnd') {
      const winners = this.fighters.filter((f) => f.team === this.roundWinner && f.alive);
      const lf = this.localFighter;
      this.director.victory(winners.includes(lf) ? lf : winners[0]);
    }
    if (this.phase === 'finishThem') { this.director.stop(); this.ui?.setCinematic(false); }
  }

  separateFighters() {
    const min = CONFIG.BODY_RADIUS * 2;
    for (let i = 0; i < this.fighters.length; i++) {
      for (let j = i + 1; j < this.fighters.length; j++) {
        const a = this.fighters[i], b = this.fighters[j];
        if (!a.alive || !b.alive) continue;
        const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < min && d > 1e-4) {
          const push = (min - d) / 2;
          a.pos.x -= (dx / d) * push; a.pos.z -= (dz / d) * push;
          b.pos.x += (dx / d) * push; b.pos.z += (dz / d) * push;
        }
      }
    }
  }

  checkRoundEnd() {
    const blueAlive = this.fighters.some((f) => f.team === 'blue' && f.alive);
    const redAlive = this.fighters.some((f) => f.team === 'red' && f.alive);
    if (blueAlive && redAlive) return;
    this.roundWinner = blueAlive ? 'blue' : redAlive ? 'red' : 'draw';
    if (this.roundWinner !== 'draw') this.wins[this.roundWinner]++;
    this.phase = 'roundEnd';
    this.phaseTime = CONFIG.ROUND_END_TIME;
    if (this.settings.slowmo) this.slowMo(0.6, 0.3); // dramatic final blow
  }

  nextRoundOrEnd() {
    if (this.wins.blue >= CONFIG.ROUNDS_TO_WIN || this.wins.red >= CONFIG.ROUNDS_TO_WIN) {
      this.phase = 'matchEnd';
      this.phaseTime = 0;
      this.director.stop();
    } else {
      this.round++;
      this.startRound();
    }
  }

  // ===========================================================================
  // CAMERA — over-the-shoulder, locked on to the target
  // ===========================================================================
  updateCameraAngles(mouse) {
    const s = CONFIG.MOUSE_SENSITIVITY;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + mouse.y * s, -0.3, 0.9);
    const lf = this.localFighter;
    const locked = this.lockOn && lf?.target && lf.target.alive && lf.alive;
    if (!locked) this.camYaw -= mouse.x * s; // free look when not locked on
  }

  updateCamera(dt) {
    const lf = this.localFighter;
    if (!lf) return;
    const t = lf.target;
    if (this.lockOn && t && t.alive && lf.alive) {
      // Lock-on: the camera always looks from us toward the target
      const want = yawTo(lf.pos, t.pos);
      this.camYaw += angleDiff(this.camYaw, want) * Math.min(1, 8 * dt);
    }
    const yaw = this.camYaw, pitch = this.camPitch;
    const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const right = new THREE.Vector3(-Math.cos(yaw), 0, Math.sin(yaw));
    const pivot = new THREE.Vector3(lf.pos.x, CONFIG.CAMERA_HEIGHT, lf.pos.z);
    const dist = CONFIG.CAMERA_DISTANCE;

    const camPos = pivot.clone()
      .addScaledVector(fwd, -dist * Math.cos(pitch))
      .addScaledVector(right, CONFIG.CAMERA_SHOULDER);
    camPos.y += dist * Math.sin(pitch);
    camPos.y = Math.max(0.4, camPos.y);
    const look = pivot.clone().addScaledVector(fwd, 4).addScaledVector(right, CONFIG.CAMERA_SHOULDER * 0.5);

    // smooth follow
    this.camera.position.lerp(camPos, 1 - Math.exp(-20 * dt));
    this.camera.lookAt(look);
    // camera shake: smooth wobble of the camera's ROTATION (moving the camera
    // itself looks bad in 3D). Sum of sine waves = cheap smooth "noise".
    if (this.trauma > 0) {
      const t = performance.now() / 1000;
      const amt = this.trauma * this.trauma * THREE.MathUtils.degToRad(4);
      const n = (a, b) => Math.sin(t * a) * 0.6 + Math.sin(t * b + 1.7) * 0.4;
      this.camera.rotateX(amt * n(31, 47));
      this.camera.rotateY(amt * n(37, 53));
      this.camera.rotateZ(amt * 0.7 * n(29, 41));
      this.trauma = Math.max(0, this.trauma - dt * 1.6);
    }
    // FOV punch: zoom in a few degrees on big hits, then relax back
    this.fovKick = Math.max(0, this.fovKick - dt * 25);
    const fov = 65 - this.fovKick;
    if (Math.abs(this.camera.fov - fov) > 0.01) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
  }

  // Slowly orbit the empty arena behind the menus
  menuCamera(dt) {
    this.menuAngle += dt * 0.08;
    this.camera.position.set(Math.sin(this.menuAngle) * 20, 9, Math.cos(this.menuAngle) * 20);
    this.camera.lookAt(0, 1, 0);
  }

  // ===========================================================================
  // ONLINE snapshots
  // ===========================================================================
  snapshot() {
    const s = {
      ph: this.phase, pt: Math.round(this.phaseTime * 100) / 100, rd: this.round,
      w: this.wins, rw: this.roundWinner, fv: this.finishVictim?.id ?? null,
      f: this.fighters.map((f) => f.serialize()),
      m: serializeMagic(this),
      fx: this.outbox,
    };
    this.outbox = [];
    return s;
  }

  applySnapshot(s) {
    if (this.phase === 'menu') return;
    this.phase = s.ph; this.phaseTime = s.pt; this.round = s.rd;
    this.wins = s.w; this.roundWinner = s.rw;
    for (const d of s.f) this.getFighter(d.id)?.applyNet(d, this);
    this.finishVictim = s.fv != null ? this.getFighter(s.fv) : null;
    applyMagicNet(this, s.m);
    for (const [name, data] of s.fx) handleFx(this, name, data);
  }
}
