// =============================================================================
// fighter.js — one stickman: stats, STATE MACHINE, and how it is animated.
//
// The BODY is a bone skeleton (skeleton.js) driven by animation CLIPS
// (animations.js) through an Animator (animator.js). Legs use IK (ik.js) to
// keep the feet planted. Knocked-out fighters become a ragdoll (ragdoll.js).
//
// STATE MACHINE: a fighter is always in exactly ONE state:
//   idle / move / sprint     – free to act
//   attack                   – light1, light2, light3 or heavy
//   parry / block / parryRecovery
//   dodge                    – acrobatic flip, invincible at the start
//   cast                     – charging & throwing your magic power
//   hitReact / stagger       – flinching / stumbling back after a hit
//   knockdown                – launched, on the ground, getting up (invincible)
//   stunned / frozen         – helpless (stunned after a parry = "dazed")
//   superOpen / super        – super move (opener, then the cinematic sequence)
//   superVictim              – being hit by a super move
//   finishMe                 – dazed at 0 HP waiting for a finisher ("FINISH THEM")
//   finisherAct / finisherVictim – performing / receiving a finisher
//   dead / erased            – knocked out (ragdoll) / destroyed by a finisher
// =============================================================================
import * as THREE from 'three';
import { CONFIG, weaponAttack } from './config.js';
import { collideWithWorld } from './arena.js';
import { SwordTrail } from './effects.js';
import { dealDamage, stun, startThrow } from './combat.js';
import { Ribbon } from './cloth.js';
import { castSpell, beginCast, spawnWave } from './magic.js';
import { Skeleton } from './skeleton.js';
import { Animator } from './animator.js';
import { CLIPS } from './animations.js';
import { solveTwoBone, setWorldRotation, FootPlanter } from './ik.js';
import { Ragdoll } from './ragdoll.js';
import { superHit, superPre } from './cinematics.js';

// Small math helpers ----------------------------------------------------------
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
// Shortest signed difference between two angles (so we never turn the "long way").
export function angleDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
// Our convention: yaw 0 looks toward +Z, forward = (sin yaw, cos yaw).
export const yawTo = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);

// States where the fighter can't move or turn on its own
const HELPLESS = new Set(['stunned', 'frozen', 'knockdown', 'stagger', 'superVictim', 'super', 'finishMe', 'throw', 'thrown', 'clash',
  'finisherAct', 'finisherVictim', 'dead', 'erased', 'juggle', 'enchant']);
// Attacks done in the air after a launched enemy
export const AIR_ATTACKS = new Set(['air1', 'air2', 'air_slam']);
// States where greatsword / spear users hold the weapon with BOTH hands
const GRIP_STATES = new Set(['idle', 'move', 'block', 'parry', 'parryRecovery', 'attack', 'clash', 'superOpen']);
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3();

let nextFighterId = 1;
const _yawQ = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

export class Fighter {
  /**
   * @param {object} game  the Game object (for scene, effects…)
   * @param {object} opts  { name, team, color, spell, theme, isHuman, id }
   */
  constructor(game, opts) {
    this.game = game;
    this.id = opts.id ?? nextFighterId++;
    this.name = opts.name;
    this.team = opts.team;
    this.color = opts.color;
    this.spell = opts.spell;           // the ONE magic power this fighter owns
    this.theme = this.spell;           // the super move & finisher come from your magic power
    this.spell2 = opts.spell2 ?? null; // bosses have a SECOND power and alternate between them
    this.weapon = CONFIG.WEAPONS[opts.weapon] ? opts.weapon : 'sword';
    this.maxHp = opts.maxHp ?? CONFIG.MAX_HP;
    this.baseScale = opts.scale ?? 1;  // bosses are a bit bigger
    this.isHuman = !!opts.isHuman;
    this.controller = null;

    // ---- the 3D body
    this.root = new THREE.Group();     // position on the floor + facing (yaw)
    this.body = new THREE.Group();     // holds the skeleton (hidden while ragdolling)
    this.root.add(this.body);
    this.skel = new Skeleton(this.body, this.color, this.weapon);
    this.bodyMat = this.skel.bodyMat;
    this.baseEmissive = new THREE.Color(0x000000);   // dark silhouette: no self-glow (the rim light shows the team)
    this.animator = new Animator();
    // flowing cloth: 2 headband tails + 2 sash ends (secondary motion)
    const B = this.skel.bones, mat = this.skel.accentMat;
    this.ribbons = [
      new Ribbon(game.scene, B.head, new THREE.Vector3(0.03, 0.15, -0.11), { length: 0.45, width: 0.06, material: mat }),
      new Ribbon(game.scene, B.head, new THREE.Vector3(-0.02, 0.14, -0.11), { length: 0.36, width: 0.05, material: mat }),
      new Ribbon(game.scene, B.spine, new THREE.Vector3(0.06, 0.03, -0.11), { length: 0.52, width: 0.085, material: mat }),
      new Ribbon(game.scene, B.spine, new THREE.Vector3(0.0, 0.03, -0.12), { length: 0.44, width: 0.075, material: mat }),
    ];
    this.feet = new FootPlanter();
    this.feet.onStep = (side, p) => game.effects?.emit('dust', p.x, 0.05, p.z, this.sprinting ? 4 : 2, 0.12);

    // glowing ball of magic in the left hand while charging a spell
    this.handOrbMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    this.handOrb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), this.handOrbMat);
    this.handOrb.visible = false;
    this.skel.bones.lHand.add(this.handOrb);

    // ice block shown while frozen
    this.iceBlock = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 2.0, 0.9),
      new THREE.MeshStandardMaterial({ color: 0x99ddff, emissive: 0x2288cc, emissiveIntensity: 0.6, transparent: true, opacity: 0.45, roughness: 0.1 })
    );
    this.iceBlock.position.y = 1.0;
    this.iceBlock.visible = false;
    this.root.add(this.iceBlock);

    // Arcane Barrier bubble
    this.bubble = new THREE.Mesh(
      new THREE.SphereGeometry(1.05, 24, 16),
      new THREE.MeshBasicMaterial({ color: 0x66ccff, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    this.bubble.position.y = 1.0;
    this.bubble.visible = false;
    this.root.add(this.bubble);

    game.scene.add(this.root);
    this.trail = new SwordTrail(game.scene, this.color);
    this.reset(0, 0, 0);
  }

  // ===========================================================================
  // reset — called at the start of every round
  // ===========================================================================
  reset(x, z, yaw) {
    this.pos = new THREE.Vector3(x, 0, z);
    this.vel = new THREE.Vector3();          // walking velocity
    this.kb = new THREE.Vector3();           // knockback velocity (slides you)
    this.yaw = yaw;
    this.hp = this.maxHp;
    this.stamina = CONFIG.MAX_STAMINA;
    this.mana = CONFIG.MAX_MANA;
    this.meter = this.meter ?? 0;            // super meter carries over between rounds
    this.staminaDelay = 0;
    this.cooldown = 0;

    this.state = 'idle';
    this.stateTime = 0;
    this.attack = null;
    this.attackPhase = null;
    this.hitbox = false;                     // sword can hit? (set by animation events)
    this.hitSet = new Set();
    this.buffered = null;
    this.bufferTime = 0;
    this.parried = false;
    this.parryReleased = false;
    this.parryLockout = 0;
    this.castDone = false;
    this.hitReactTime = CONFIG.HIT_REACT_TIME;
    this.hitReaction = 'body';               // head / body / left / right
    this.dazed = false;                      // stunned by a parry (arm knocked over the head)
    this.dodgeDir = new THREE.Vector3();
    this.sprinting = false;
    this.idleTime = 0;

    this.stunTime = 0;
    this.freezeTime = 0;
    this.burnTime = 0;
    this.burnAccum = 0;
    this.chillTime = 0;
    this.chillStacks = 0;
    this.knockedTime = 0;
    this.freezeImmune = 0;
    this.punished = false;
    this.healTime = 0;                       // Healing Light: HP flows back while > 0
    this.healRate = 0;
    this.shieldHp = 0;                       // Arcane Barrier: absorbs this much damage
    this.shieldTime = 0;

    this.target = null;
    this.lockOn = true;
    this.flash = 0;
    this.flinch = null;                      // additive flinch layer { t, x, z }
    this.xrayTime = 0;
    this.animSpeed = 0;
    this.loopTime = 0;
    this.lastVisualPos = this.pos.clone();
    this.prevStreakPos = this.pos.clone();
    this.velVis = new THREE.Vector3();
    this.lean = { x: 0, z: 0 };
    this.hitFrom = null;
    this.lastHitDir = new THREE.Vector3(0, 0, -1);
    this.ikWeight = 1;
    this.swordPrev = null;
    this.swordCur = null;
    this.victoryTime = 0;
    this.netTarget = null;
    if (this.ragdoll) { this.ragdoll.dispose(); this.ragdoll = null; }
    this.body.visible = true;
    this.iceBlock.visible = false;
    this.root.visible = true;
    this.skel.setOpacity(1);
    this.animator.frozen = false;
    this.animator.current = null;
    this.feet.initialized = false;
    // finishers can lift / sink / spin / shrink the whole body (visual only)
    this.fxOffset = { y: 0, spin: 0, scale: 1 };
    this.fxFloat = false;
    this.fxFrozen = false;
    this.superSpell = null;
    this.ribbons?.forEach((r) => { r.ready = false; r.setVisible(true); });
    this.combo = 0;
    this.throwVictim = null;
    this.limbPrev = null;
    this.limbCur = null;
    this.offPrev = null;                     // the left dagger's blade (twin daggers)
    this.offCur = null;
    this.airY = 0;                           // height above the floor (jumps, juggles)
    this.airVel = 0;
    this.juggleCount = 0;
    this.slamDown = false;                   // being slammed out of the air
    this.otgHit = false;                     // already stabbed while lying down (once per knockdown)
    this.riposteUntil = -9;                  // game time until which an attack becomes a Riposte
    this.enchantTime = 0;                    // Enchanted Blade seconds left
    this.charge = 0;                         // how long the attack button is held (heavy charge glow)
    this.heavyLevel = 1;
    this.attackLevel = 1;                    // charge level of the current heavy
    this.gripW = 0;
    this.vibrate = 0;                        // hit-stop shake (victim)
    this.fallVel = null;                     // ring-out: flying off the roof
    this.root.visible = true;
    this.syncRoot();
  }

  get alive() { return this.state !== 'dead' && this.state !== 'erased' && this.state !== 'fallen'; }
  get invulnerable() {
    const s = this.state;
    if (s === 'dodge') return this.stateTime < CONFIG.DODGE_IFRAMES;
    if (s === 'knockdown') return this.stateTime > CONFIG.KNOCKDOWN.air + CONFIG.KNOCKDOWN.ground; // getting up
    return s === 'super' || s === 'superVictim' || s === 'finishMe' || s === 'finisherAct' || s === 'finisherVictim' || s === 'thrown';
  }
  get chilled() { return this.chillTime > 0; }
  get canAct() { return ['idle', 'move', 'sprint', 'parryRecovery'].includes(this.state); }

  forward() { return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }

  // This fighter's numbers for an attack (scaled by the weapon it carries)
  atk(name = this.attack) { return weaponAttack(name, this.weapon); }

  setState(s) {
    if (s === 'knockdown') this.otgHit = false;
    this.state = s;
    this.stateTime = 0;
    this.hitbox = false;
    if (s !== 'attack') { this.attack = null; this.attackPhase = null; }
    if (s !== 'stunned') this.dazed = false;
  }

  useStamina(n) {
    this.stamina = Math.max(0, this.stamina - n);
    this.staminaDelay = CONFIG.STAMINA_REGEN_DELAY;
  }

  spellReady() {
    const s = CONFIG.SPELLS[this.spell];
    return this.cooldown <= 0 && this.mana >= s.mana;
  }

  bufferAction(a) {
    this.buffered = a;
    this.bufferTime = CONFIG.INPUT_BUFFER;
    // pressed during a swing: remember it until the swing can chain (slow weapons!)
    if (this.state === 'attack') {
      const d = this.atk();
      if (d) this.bufferTime = Math.max(this.bufferTime, d.startup + d.active + d.recovery - this.stateTime + 0.1);
    }
  }

  // ===========================================================================
  // update — the brain. Runs on the host / offline only.
  // ===========================================================================
  update(dt, input, game) {
    const slow = this.chilled ? 1 - CONFIG.SPELLS.ice.chillSlow : 1;  // chill slows you by 30%
    const timeScale = (this.state === 'attack' || this.state === 'cast') ? slow : 1;
    this.stateTime += dt * timeScale;
    this.lastInput = input;
    this.tickTimers(dt, game);

    if (this.state === 'fallen') {             // ring-out: keep flying off the edge
      if (this.fallVel) this.pos.addScaledVector(this.fallVel, dt);
      return;
    }
    if (!this.alive) { this.physics(dt, game, 0, input); return; }

    // ---- remember button presses
    if (input.light) {
      this.bufferAction('light');
      // WHICH sword technique? Decided by the direction held when you click
      this.bufferTech = input.technique ?? this.pickTechnique(input);
    }
    if (input.heavy) { this.bufferAction('heavy'); this.heavyLevel = input.heavyLevel ?? 1; }
    if (input.enchant) this.bufferAction('enchant');
    if (input.jump) this.bufferAction('jump');
    this.charge = input.charge ?? 0;
    if (input.dodge) this.bufferAction('dodge');
    if (input.cast) this.bufferAction('cast');
    if (input.super) this.bufferAction('super');
    if (input.kick) { this.bufferAction('kick'); this.bufferTech = input.technique ?? this.pickKick(input); }
    if (input.grab) this.bufferAction('grab');
    if (input.taunt && this.canAct) { this.setState('taunt'); }

    // ---- who are we locked on to?
    if (input.targetId != null) this.target = game.getFighter(input.targetId);
    if (input.switchTarget) this.target = game.nextTarget(this);
    if (!this.target || !this.target.alive) this.target = game.nearestEnemy(this);
    this.lockOn = input.lockOn !== false && !!this.target;

    let moveScale = 0;
    switch (this.state) {
      case 'idle': case 'move': case 'sprint': case 'parryRecovery': {
        if (this.state === 'parryRecovery' && this.stateTime >= CONFIG.PARRY_WHIFF_LOCKOUT) this.setState('idle');
        if (this.tryAction(game)) break;
        if (input.blockHeld && this.parryLockout <= 0 && this.state !== 'parryRecovery') {
          this.setState('parry');       // pressing block always opens the parry window first
          this.parried = false;
          this.parryReleased = false;
          break;
        }
        moveScale = this.state === 'parryRecovery' ? 0.6 : 1;
        break;
      }

      case 'attack': this.updateAttack(dt, game); break;

      case 'jump':                    // in the air: steer a little, attack = Plunging Strike
        moveScale = 0.6;
        if (this.buffered === 'light' || this.buffered === 'heavy') { this.buffered = null; this.startAttack('jump_slash', game); }
        break;
      case 'juggle':                  // launched: helpless until we hit the floor (see airPhysics)
        if (this.stateTime > 4) { this.setState('knockdown'); this.stateTime = CONFIG.KNOCKDOWN.air; this.airY = 0; }
        break;
      case 'enchant':
        if (this.stateTime >= CONFIG.ENCHANT.castTime + 0.1) this.setState('idle');
        break;

      case 'superOpen': {
        const o = CONFIG.SUPER.OPENER;
        if (this.stateTime < o.startup + o.active) this.rootMotion(o.rootMotion / (o.startup + o.active), dt);
        if (this.stateTime >= o.startup + o.active + o.recovery) this.setState('idle');
        break;
      }

      case 'parry':
        moveScale = CONFIG.BLOCK_MOVE_FACTOR;
        if (!input.blockHeld) this.parryReleased = true;
        if (this.stateTime >= CONFIG.PARRY_WINDOW) {
          if (this.parried) this.setState(input.blockHeld ? 'block' : 'idle');
          else if (this.parryReleased) {
            this.setState('parryRecovery');   // tapped block and missed -> can't block for a moment
            this.parryLockout = CONFIG.PARRY_WHIFF_LOCKOUT;
          } else this.setState('block');
        }
        break;

      case 'block':
        moveScale = CONFIG.BLOCK_MOVE_FACTOR;
        if (this.buffered === 'dodge') { this.tryAction(game, true); break; }
        if (!input.blockHeld) this.setState('idle');
        break;

      case 'dodge': {
        const T = CONFIG.DODGE_TIME;
        const t = Math.min(this.stateTime, T);
        const speed = (2 * CONFIG.DODGE_DISTANCE / T) * (1 - t / T); // fast, then slowing
        this.pos.addScaledVector(this.dodgeDir, speed * dt);
        if (this.stateTime >= T + 0.08) this.setState('idle');
        break;
      }

      case 'cast': {
        const sp = CONFIG.SPELLS[this.spell];
        moveScale = 0.25;
        // the spell itself is released by the 'spawnSpell' animation event;
        // this is only a safety net in case no visuals ran this frame
        if (!this.castDone && this.stateTime >= sp.castTime + 0.1) { this.castDone = true; castSpell(game, this); }
        if (this.stateTime >= sp.castTime + sp.castRecovery) {
          this.setState('idle');
          // bosses alternate between their two magic powers
          if (this.spell2) [this.spell, this.spell2] = [this.spell2, this.spell];
        }
        break;
      }

      case 'knockdown':
        if (this.stateTime >= CONFIG.KNOCKDOWN_TIME) this.setState('idle');
        break;
      case 'stagger':
        if (this.stateTime >= CONFIG.STAGGER_TIME) this.setState('idle');
        break;
      case 'hitReact':
        if (this.stateTime >= this.hitReactTime) this.setState('idle');
        break;
      case 'stunned':
        if (this.stunTime <= 0) { this.setState('idle'); this.punished = false; }
        break;
      case 'frozen':
        if (this.freezeTime <= 0) this.setState('idle');
        break;
      case 'grab': {
        // reach out: at the end of the startup, is someone in our hands?
        const T = CONFIG.THROW;
        if (!this.grabTried && this.stateTime >= T.startup) {
          this.grabTried = true;
          const fwd = this.forward();
          const t = game.fighters.find((e) => e.team !== this.team && e.alive && !e.invulnerable &&
            !['knockdown', 'thrown', 'dodge', 'superVictim'].includes(e.state) &&
            e.pos.distanceTo(this.pos) <= T.range &&
            fwd.dot(e.pos.clone().sub(this.pos).setY(0).normalize()) > 0.6);
          if (t) { startThrow(game, this, t); break; }
          game.fx('sound', { name: 'swing', x: this.pos.x, z: this.pos.z });   // whiffed!
        }
        if (this.stateTime >= T.startup + T.whiff) this.setState('idle');
        break;
      }
      case 'throw': {
        // carry the victim in front of us, then SLAM them into the floor
        const T = CONFIG.THROW, v = this.throwVictim;
        if (v && v.state === 'thrown') {
          v.pos.copy(this.pos).addScaledVector(this.forward(), 0.85);
          v.yaw = this.yaw + Math.PI;
        }
        if (v && !this.slammed && this.stateTime >= T.slam) {
          this.slammed = true;
          if (v.state === 'thrown') { v.setState('knockdown'); v.stateTime = CONFIG.KNOCKDOWN.air; }
          dealDamage(game, v, T.damage, { source: this, noReact: true, from: this.pos });
          game.fx('slam', { id: v.id, by: this.id, x: v.pos.x, z: v.pos.z });
          game.hitStop(CONFIG.HIT_STOPS.heavy);
        }
        if (this.stateTime >= T.duration) { this.setState('idle'); this.throwVictim = null; }
        break;
      }
      case 'thrown':
        // safety: if the thrower got interrupted, just drop to the floor
        if (!this.thrownBy || this.thrownBy.state !== 'throw') { this.setState('knockdown'); this.stateTime = CONFIG.KNOCKDOWN.air; }
        break;
      case 'clash':
        if (this.stateTime >= CONFIG.CLASH.recoil) this.setState('idle');
        break;
      case 'taunt':
        moveScale = 0;
        if (this.stateTime >= CONFIG.TAUNT.time) {
          this.meter = Math.min(CONFIG.SUPER.MAX, this.meter + CONFIG.TAUNT.meter);
          game.fx('popup', { id: this.id, text: '+SUPER', color: '#ffcc44', small: true });
          this.setState('idle');
        }
        break;
      case 'super':
        if (this.stateTime >= CONFIG.SUPER.MOVES[this.theme].duration) this.setState('idle');
        break;
      // superVictim / finishMe / finisherAct / finisherVictim are ended by cinematics.js
    }

    this.physics(dt, game, moveScale * slow, input);
  }

  // Try to start a buffered action (dodge > super > cast > heavy > light).
  tryAction(game, dodgeOnly = false) {
    const a = this.buffered;
    if (!a) return false;
    this.buffered = null;
    if (a === 'dodge') {
      if (this.stamina < CONFIG.DODGE_STAMINA) { game.fx('popup', { id: this.id, text: 'No stamina', color: '#ffcc33', small: true, onlyOwner: true }); return false; }
      this.startDodge(game);
      return true;
    }
    if (dodgeOnly) return false;
    if (a === 'jump') {
      this.setState('jump');
      this.airVel = CONFIG.AIR.jump;
      this.airY = 0.01;
      game.fx('sound', { name: 'dodge', x: this.pos.x, z: this.pos.z });
      return true;
    }
    if (a === 'enchant') {
      const E = CONFIG.ENCHANT;
      if (this.mana < E.mana) { game.fx('popup', { id: this.id, text: 'No mana', color: '#66aaff', small: true, onlyOwner: true }); return false; }
      if (this.enchantTime > 0) {
        // already enchanted: fling a BLADE WAVE instead
        if (this.enchantTime < CONFIG.BLADE_WAVE.minEnchant) return false;
        return this.startAttack('blade_wave', game);
      }
      this.setState('enchant');
      game.fx('sound', { name: 'charge', x: this.pos.x, z: this.pos.z });
      return true;
    }
    if (a === 'kick') return this.startAttack(this.resolve(this.bufferTech || 'kick', game), game);
    if (a === 'grab') {
      if (this.stamina < CONFIG.THROW.stamina) return false;
      this.useStamina(CONFIG.THROW.stamina);
      this.setState('grab');
      this.grabTried = false;
      this.attackSerial = (this.attackSerial || 0) + 1;
      return true;
    }
    if (a === 'super') {
      if (this.meter < CONFIG.SUPER.MAX) { game.fx('popup', { id: this.id, text: 'Meter not full', color: '#ffcc33', small: true, onlyOwner: true }); return false; }
      this.setState('superOpen');
      this.hitSet.clear();
      this.attackSerial = (this.attackSerial || 0) + 1;
      game.fx('sound', { name: 'charge', x: this.pos.x, z: this.pos.z });
      return true;
    }
    if (a === 'cast') {
      if (!this.spellReady()) return false;
      this.setState('cast');
      this.castDone = false;
      beginCast(game, this);
      game.fx('sound', { name: 'charge', x: this.pos.x, z: this.pos.z });
      return true;
    }
    const slot = a === 'heavy' ? 'heavy' : (this.bufferTech || 'light1');
    return this.startAttack(this.resolve(slot, game), game, false, a === 'heavy' ? this.heavyLevel : 1);
  }

  // ---------------------------------------------------------------------------
  // Which attack does this button press become? A SLOT ('light1', 'heavy',
  // 'thrust', 'rising', 'spin', 'dash', 'kick'…) turns into a real move:
  //   1. right after a parry          -> Riposte
  //   2. enemy launched into the air  -> air attacks (you leap after them)
  //   3. enemy lying on the floor     -> Downward Stab
  //   4. otherwise                    -> your WEAPON's version of that move
  // ---------------------------------------------------------------------------
  resolve(slot, game) {
    const kick = ['kick', 'sweep', 'flykick'].includes(slot);
    const t = this.target;
    const d = t ? Math.hypot(t.pos.x - this.pos.x, t.pos.z - this.pos.z) : 99;
    if (!kick && (game.time ?? 0) < this.riposteUntil) { this.riposteUntil = -9; return 'riposte'; }
    if (!kick && t?.state === 'juggle' && d < 3.4) {
      if (slot === 'heavy') return 'air_slam';
      return this.state === 'attack' && this.attack === 'air1' ? 'air2' : 'air1';
    }
    const K = CONFIG.KNOCKDOWN;
    if (!kick && slot !== 'heavy' && t?.state === 'knockdown' && !t.otgHit && d < 2.4 &&
        t.stateTime >= K.air - 0.1 && t.stateTime < K.air + K.ground - 0.05) return 'down_stab';
    const W = CONFIG.WEAPON_MOVES[this.weapon];
    return W.moves[slot] ?? (slot === 'light1' ? W.combo[0] : slot);
  }

  // Kick from the direction you hold while pressing E:
  //   nothing = Push Kick, S = Leg Sweep, W (or sprinting) = Flying Kick
  pickKick(input) {
    const mz = input.moveZ ?? 0;
    if (this.state === 'sprint' || mz > 0.5) return 'flykick';
    if (mz < -0.5) return 'sweep';
    return 'kick';
  }

  // Sword technique from the direction you hold while clicking:
  //   W = Lunge Thrust, S = Rising Slash, A/D = Whirlwind, sprinting = Dash Slash
  pickTechnique(input) {
    if (this.state === 'sprint' || (input.sprint && this.animSpeed > 5)) return 'dash';
    const mx = input.moveX ?? 0, mz = input.moveZ ?? 0;
    if (mz > 0.5 && Math.abs(mx) < 0.5) return 'thrust';
    if (mz < -0.5 && Math.abs(mx) < 0.5) return 'rising';
    if (Math.abs(mx) > 0.5) return 'spin';
    return 'light1';
  }

  startAttack(name, game, free = false, level = 1) {
    const def = this.atk(name);
    if (!def) return false;
    const cost = def.stamina * (1 + 0.25 * (level - 1));     // charged heavies cost a bit more
    if (free) this.stamina += cost; // free attack (e.g. after Shadow Step)
    if (this.stamina < cost) {
      game.fx('popup', { id: this.id, text: 'No stamina', color: '#ffcc33', small: true, onlyOwner: true });
      return false;
    }
    this.useStamina(cost);
    this.setState('attack');
    this.attack = name;
    this.attackLevel = level;
    if (level >= 2) game.fx('popup', { id: this.id, text: level >= 3 ? 'MAX CHARGE!' : 'CHARGED', color: level >= 3 ? '#ff5533' : '#ffaa33', small: level < 3 });
    if (def.air || name === 'jump_slash') this.airVel = 0;
    this.attackPhase = 'startup';
    this.attackSerial = (this.attackSerial || 0) + 1; // lets the AI tell attacks apart
    this.hitSet.clear();
    return true;
  }

  // ROOT MOTION: the attack carries the body forward (but not through the enemy)
  rootMotion(speed, dt) {
    const tooClose = this.target && this.pos.distanceTo(this.target.pos) < 1.3;
    if (!tooClose) this.pos.addScaledVector(this.forward(), speed * dt);
  }

  updateAttack(dt, game) {
    const def = this.atk();
    const t = this.stateTime;
    const a1 = def.startup, a2 = a1 + def.active, a3 = a2 + def.recovery;
    const phase = t < a1 ? 'startup' : t < a2 ? 'active' : t < a3 ? 'recovery' : 'done';
    if (phase !== this.attackPhase) {
      if (phase === 'active') game.fx('sound', { name: this.attack === 'heavy' || this.weapon === 'greatsword' ? 'heavySwing' : 'swing', x: this.pos.x, z: this.pos.z });
      this.attackPhase = phase;
    }
    if (phase === 'startup' || phase === 'active') this.rootMotion(def.rootMotion / a2, dt);

    // AIR CANCEL: after a launcher (or an air slash) connects, attacking again skips
    // the rest of the recovery so you can leap after the enemy while they're still up
    const b = this.buffered, tg = this.target;
    if (phase === 'recovery' && (b === 'light' || b === 'heavy') && tg?.state === 'juggle' &&
        Math.hypot(tg.pos.x - this.pos.x, tg.pos.z - this.pos.z) < 3.4 &&
        (def.launcher || (AIR_ATTACKS.has(this.attack) && this.attack !== 'air_slam'))) {
      this.buffered = null;
      const air = AIR_ATTACKS.has(this.attack);
      const next = b === 'heavy' || this.attack === 'air2' ? 'air_slam' : air ? 'air2' : 'air1';
      if (this.startAttack(next, game)) return;
    }
    if (phase === 'recovery' && this.buffered === 'dodge' && t > a2 + def.recovery * 0.4) {
      this.tryAction(game, true);
      return;
    }
    // combos can continue from the second half of the recovery (snappier than waiting)
    const chainable = ['light', 'heavy', 'kick', 'grab'].includes(this.buffered) && phase === 'recovery' && t > a2 + def.recovery * 0.45;
    if (phase === 'done' || chainable) {
      // COMBO: a button queued during this attack chains into the next move.
      //   light -> next hit of your weapon's combo     heavy -> Crescent Cleave
      //   W + light (2nd hit on) -> Piercing Finale     S + light -> Launcher
      //   kick (2nd hit on) -> Spinning Heel Kick       grab -> cancel into a grab
      //   in the air: light -> next air slash, heavy -> Meteor Slam
      const W = CONFIG.WEAPON_MOVES[this.weapon], combo = W.combo;
      const idx = combo.indexOf(this.attack);
      const b = this.buffered, tech = this.bufferTech;
      const next = (name) => { this.buffered = null; if (!this.startAttack(name, game)) this.setState('idle'); };
      if (AIR_ATTACKS.has(this.attack) && this.attack !== 'air_slam' && (b === 'light' || b === 'heavy') && this.target?.state === 'juggle') {
        next(b === 'heavy' || this.attack === 'air2' ? 'air_slam' : 'air2');
      } else if (idx >= 0 && b === 'kick' && idx >= 1) next('br_heel');
      else if (idx >= 0 && b === 'grab') { this.setState('idle'); this.buffered = 'grab'; this.tryAction(game); }
      else if (idx >= 0 && b === 'light' && idx >= 1 && tech === 'thrust') next('br_pierce');
      else if (idx >= 0 && b === 'light' && idx >= 1 && tech === 'rising') next('br_rise');
      else if (idx >= 0 && b === 'light' && idx < combo.length - 1) next(combo[idx + 1]);
      else if (idx >= 0 && b === 'heavy' && idx < combo.length - 1) next(W.moves.cleave ?? 'cleave');
      else if (phase === 'done') this.setState('idle');
    }
  }

  startDodge(game) {
    this.useStamina(CONFIG.DODGE_STAMINA);
    let dir = this.moveDirFromInput(this.lastInput);
    if (dir.lengthSq() < 0.01) dir = this.forward().multiplyScalar(-1);
    this.dodgeDir.copy(dir.normalize());
    this.setState('dodge');
    game.fx('sound', { name: 'dodge', x: this.pos.x, z: this.pos.z });
  }

  // Convert WASD (relative to camera or target) into a world direction.
  moveDirFromInput(input) {
    if (!input) return new THREE.Vector3();
    let mx = input.moveX, mz = input.moveZ;
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    const basis = this.lockOn && this.target ? yawTo(this.pos, this.target.pos) : input.aimYaw;
    const fx = Math.sin(basis), fz = Math.cos(basis);
    const rx = -Math.cos(basis), rz = Math.sin(basis);
    return new THREE.Vector3(fx * mz + rx * mx, 0, fz * mz + rz * mx);
  }

  // Timers that tick in every state: regen, cooldowns, status effects.
  tickTimers(dt, game) {
    this.staminaDelay -= dt;
    if (this.staminaDelay <= 0 && this.alive) this.stamina = Math.min(CONFIG.MAX_STAMINA, this.stamina + CONFIG.STAMINA_REGEN * dt);
    if (this.alive) this.mana = Math.min(CONFIG.MAX_MANA, this.mana + CONFIG.MANA_REGEN * dt);
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.enchantTime = Math.max(0, this.enchantTime - dt);
    this.parryLockout = Math.max(0, this.parryLockout - dt);
    this.stunTime = Math.max(0, this.stunTime - dt);
    this.freezeTime = Math.max(0, this.freezeTime - dt);
    this.knockedTime = Math.max(0, this.knockedTime - dt);
    this.freezeImmune = Math.max(0, this.freezeImmune - dt);
    this.flash = Math.max(0, this.flash - dt);
    this.bufferTime -= dt;
    if (this.bufferTime <= 0) this.buffered = null;
    this.chillTime = Math.max(0, this.chillTime - dt);
    if (this.chillTime <= 0) this.chillStacks = 0;
    if (this.healTime > 0 && this.alive) {
      this.healTime -= dt;
      this.hp = Math.min(this.maxHp, this.hp + this.healRate * dt);
    }
    if (this.shieldTime > 0) {
      this.shieldTime -= dt;
      if (this.shieldTime <= 0) this.shieldHp = 0;
    }
    if (this.burnTime > 0 && this.alive && this.state !== 'finishMe') {
      this.burnTime -= dt;
      this.burnAccum += CONFIG.SPELLS.fireball.burnDps * dt;
      if (this.burnAccum >= 1) {
        const n = Math.floor(this.burnAccum);
        this.burnAccum -= n;
        dealDamage(game, this, n, { source: this.burnSource, dot: true });
      }
    }
  }

  // Walking, turning, knockback and collisions.
  // JUMPS & JUGGLES: height above the floor with simple gravity
  airPhysics(dt, game) {
    const st = this.state, A = CONFIG.AIR;
    const atkAir = st === 'attack' && (AIR_ATTACKS.has(this.attack) || this.attack === 'jump_slash');
    const plunging = atkAir && (this.attack === 'air_slam' || this.attack === 'jump_slash');
    const hover = atkAir && (plunging ? this.attackPhase === 'startup' : this.attackPhase !== 'recovery');
    if (hover) {
      // hang in the air next to the juggled enemy while slashing
      const t = this.target;
      const want = t?.state === 'juggle' ? Math.max(0.5, t.airY - 0.15) : Math.max(this.airY, 0.4);
      this.airY += (want - this.airY) * (1 - Math.exp(-14 * dt));
      this.airVel = 0;
      return;
    }
    if (this.airY <= 0 && this.airVel <= 0) return;
    if (plunging && this.attackPhase === 'active') this.airVel = Math.min(this.airVel, -16);
    this.airVel -= A.gravity * dt;
    this.airY += this.airVel * dt;
    if (this.airY <= 0) {
      const impact = this.airVel;
      this.airY = 0;
      this.airVel = 0;
      this.onLand(game, impact);
    }
  }

  onLand(game, impact) {
    game.fx('land', { id: this.id, x: this.pos.x, z: this.pos.z, hard: impact < -12 });
    if (this.state === 'juggle') {
      if (this.slamDown) {                      // smashed into the floor: extra damage + bounce
        this.slamDown = false;
        game.fx('slam', { id: this.id, x: this.pos.x, z: this.pos.z });
        dealDamage(game, this, CONFIG.AIR.slamDamage, { noReact: true, noScale: true });
      }
      if (this.alive && this.state === 'juggle') { this.setState('knockdown'); this.stateTime = CONFIG.KNOCKDOWN.air; }
      this.juggleCount = 0;
    } else if (this.state === 'jump') this.setState('idle');
    else if (this.state === 'attack' && this.attack === 'jump_slash') game.fx('shock', { x: this.pos.x, z: this.pos.z, small: true });
  }

  physics(dt, game, moveScale, input) {
    this.airPhysics(dt, game);
    const helpless = HELPLESS.has(this.state);
    let desired = new THREE.Vector3();
    this.sprinting = false;
    if (moveScale > 0 && input) {
      const dir = this.moveDirFromInput(input);
      let speed = CONFIG.WALK_SPEED;
      const canSprint = input.sprint && this.stamina > 1 && (this.state === 'idle' || this.state === 'move' || this.state === 'sprint');
      if (canSprint && dir.lengthSq() > 0.01) {
        speed = CONFIG.SPRINT_SPEED;
        this.sprinting = true;
        this.useStamina(CONFIG.SPRINT_STAMINA_PER_SEC * dt);
      }
      desired = dir.multiplyScalar(speed * moveScale);
      if (this.state === 'idle' || this.state === 'move' || this.state === 'sprint') {
        const moving = desired.lengthSq() > 0.05;
        const s = !moving ? 'idle' : this.sprinting ? 'sprint' : 'move';
        if (s !== this.state) this.state = s; // (keep stateTime)
      }
    }
    const slippery = game.world?.arena?.slippery && game.setup?.hazards !== false;
    this.vel.lerp(desired, 1 - Math.exp(-(slippery ? 5 : 12) * dt));   // on ice you take time to speed up / stop
    if (this.state === 'dodge' || this.state === 'attack' || this.state === 'superOpen' || helpless) this.vel.set(0, 0, 0);
    this.pos.addScaledVector(this.vel, dt);

    // knockback slide
    this.pos.addScaledVector(this.kb, dt);
    this.kb.multiplyScalar(Math.exp(-CONFIG.KNOCKBACK_FRICTION * (slippery ? CONFIG.HAZARDS.ICE_FRICTION : 1) * dt));

    // turning
    const disoriented = (this.disorientUntil ?? 0) > (game.time ?? 0);   // Shadow Step: can't find the attacker
    if ((!helpless || this.state === 'finishMe') && !disoriented) {
      let want = null;
      if (this.state === 'dodge') want = Math.atan2(this.dodgeDir.x, this.dodgeDir.z);
      else if (this.lockOn && this.target) want = yawTo(this.pos, this.target.pos);
      else if (input) want = input.aimYaw;
      if (want != null) {
        let rate = CONFIG.TURN_SPEED;
        if ((this.state === 'attack' && this.attackPhase !== 'startup') || this.state === 'superOpen') rate = 2.5;
        if (this.state === 'dodge') rate = 30;
        if (this.state === 'finishMe') rate = 2;
        this.yaw += angleDiff(this.yaw, want) * Math.min(1, rate * dt);
      }
    }

    const p = collideWithWorld(this.pos.x, this.pos.z, CONFIG.BODY_RADIUS, game.pillars);
    const host = game.role === 'offline' || game.role === 'host';
    // RING-OUT: no walls on the rooftop — knocked over the edge fast enough = you fall
    const openEdge = game.world?.arena?.openEdge && game.setup?.hazards !== false;
    if (p.edge && openEdge && host && this.alive && this.kb.length() > CONFIG.HAZARDS.RINGOUT_SPEED &&
        !['finishMe', 'finisherVictim', 'superVictim', 'thrown'].includes(this.state)) {
      this.ringOut(game);
      return;
    }
    this.pos.x = p.x; this.pos.z = p.z;
    // WALL SLAM: knocked into a pillar / the edge at high speed
    const W = CONFIG.WALL_SLAM;
    if (p.hit && (!p.edge || !openEdge) && this.kb.length() > W.speed && this.alive && host) {
      this.kb.set(0, 0, 0);
      game.fx('wallSlam', { id: this.id, x: this.pos.x, z: this.pos.z });
      if (!p.edge) game.hazards?.onWallSlam(this);
      dealDamage(game, this, W.damage, { noReact: true });
      if (this.alive && this.state !== 'knockdown' && this.state !== 'finishMe') stun(this, W.stun);
    }
  }

  // Knocked off the roof!
  ringOut(game) {
    if (game.training) {   // training: just come back to the middle
      this.kb.set(0, 0, 0);
      this.pos.set(0, 0, 0);
      game.fx('popup', { id: this.id, text: 'RING OUT', color: '#ff3dbb' });
      return;
    }
    this.fallVel = this.kb.clone().setLength(Math.max(4, this.kb.length() * 0.6));
    this.kb.set(0, 0, 0);
    this.setState('fallen');
    this.hp = 0;
    this.burnTime = 0;
    game.fx('ringOut', { id: this.id });
  }

  // Called by combat/magic when HP reaches 0.
  die(game) {
    if (!this.alive) return;
    // The deciding knockout of the match? -> "FINISH THEM" instead of falling.
    if (game.tryFinishThem?.(this)) return;
    this.setState('dead');
    this.hp = 0;
    this.burnTime = 0;
    game.fx('death', { id: this.id, dx: this.lastHitDir.x, dz: this.lastHitDir.z });
  }

  // ===========================================================================
  // ANIMATION — which clip matches the current state, and at what time?
  // Clip time = state time for "one-shot" clips, so every computer shows
  // exactly the same frame (and events fire at exactly the right moment).
  // ===========================================================================
  chooseClip(dt, game) {
    const A = CONFIG.ANIM;
    const st = this.state;
    const t = this.stateTime;
    const loop = (name, speed = 1) => {
      if (this.animator.clipName !== name) this.loopTime = 0;
      this.loopTime += dt * speed;
      return [name, this.loopTime, A.BLEND_SLOW];
    };
    if (st !== 'idle') this.idleTime = 0;
    if (this.forceClip) {                               // menu preview of an animation (loops)
      this.loopTime += dt;
      const d = (CLIPS[this.forceClip]?.duration ?? 1) + 0.4;
      return [this.forceClip, this.loopTime % d, A.BLEND];
    }

    switch (st) {
      case 'idle': {
        if (game.phase === 'countdown') return ['intro', CONFIG.COUNTDOWN_TIME - game.phaseTime, A.BLEND];
        if ((game.phase === 'roundEnd' || game.phase === 'matchEnd') && game.roundWinner === this.team) {
          this.victoryTime += dt;
          return this.victoryTime < CLIPS.victory.duration ? ['victory', this.victoryTime, A.BLEND_SLOW] : loop('victory_loop');
        }
        this.idleTime += dt;
        const tw = this.idleTime - A.TWIRL_AFTER;
        if (tw > 0 && tw < CLIPS.twirl.duration) return ['twirl', tw, A.BLEND_SLOW];
        if (tw >= CLIPS.twirl.duration) this.idleTime = -2 * Math.random();
        return loop('stance');
      }
      case 'move': return loop('stance_walk', 0.6 + this.animSpeed * 0.25);
      case 'sprint': return loop('run', this.animSpeed / 7);
      case 'attack': return [this.attack, t / (this.atk()?.timeScale ?? 1), A.BLEND_FAST];   // slow weapons play the swing slower
      case 'superOpen': return ['super_open', t, A.BLEND_FAST];
      case 'super': return ['super_' + this.theme, t, A.BLEND_FAST];
      case 'superVictim': return ['reel_' + (this.superSpell ?? 'fireball'), t, A.BLEND_FAST];
      case 'grab': return ['grab', t, A.BLEND_FAST];
      case 'throw': return ['throw', t, A.BLEND_FAST];
      case 'thrown': return ['thrown', t, A.BLEND_FAST];
      case 'clash': return ['clash', t, A.BLEND_FAST];
      case 'taunt': return ['taunt', t, A.BLEND];
      case 'block': return ['block', t, A.BLEND_FAST];
      case 'parry': return ['parry', t, A.BLEND_FAST];
      case 'parryRecovery': return ['parry_whiff', t, A.BLEND_FAST];
      case 'dodge': return ['flip', t, A.BLEND_FAST];
      case 'cast': return ['cast_' + this.spell, t, A.BLEND_FAST];
      case 'hitReact': return ['hit_' + this.hitReaction, t, A.BLEND_FAST];
      case 'stagger': return ['stagger', t, A.BLEND_FAST];
      case 'knockdown': return ['knockdown', t, A.BLEND_FAST];
      case 'stunned':
        if (this.dazed) return t < 0.35 ? ['dazed_in', t, A.BLEND_FAST] : loop('dazed');
        return loop('stunned');
      case 'finishMe': return loop('dazed');
      case 'fallen': return ['knockdown', Math.min(t, 0.3), A.BLEND_FAST];
      case 'jump': return ['jump', t, A.BLEND_FAST];
      case 'juggle': return loop('juggle');
      case 'enchant': return ['enchant', t, A.BLEND_FAST];
      case 'finisherVictim': return loop(this.fxFloat ? 'float' : 'dazed');
      case 'finisherAct': return ['fin_' + this.theme, t, A.BLEND];
      default: return loop('stance');
    }
  }

  // Animation events. Gameplay ones (hitbox, spells, super hits) only run on
  // the host; visual ones (feet, landing dust) run everywhere.
  onAnimEvent(e, game, isHost) {
    switch (e.name) {
      case 'hitboxOn': if (isHost) { this.hitbox = true; this.hitSet.clear(); } break;
      case 'hitboxOff': if (isHost) this.hitbox = false; break;
      case 'spawnSpell':
        if (isHost && this.state === 'cast' && !this.castDone) { this.castDone = true; castSpell(game, this); }
        break;
      case 'superHit': if (isHost && this.state === 'super') superHit(game, this, e.index); break;
      case 'hitReset': if (isHost) this.hitSet.clear(); break;       // multi-hit moves hit again
      case 'groundShock':                                            // greatsword smash cracks the floor
        if (isHost) { const f = this.forward(); game.fx('shock', { x: this.pos.x + f.x * 1.6, z: this.pos.z + f.z * 1.6 }); }
        break;
      case 'iaiFlash': if (isHost) game.fx('iai', { id: this.id }); break;
      case 'spawnWave':
        if (isHost && this.state === 'attack' && this.attack === 'blade_wave' && this.enchantTime > 0) {
          this.enchantTime = Math.max(0.05, this.enchantTime - CONFIG.BLADE_WAVE.enchantCost);
          spawnWave(game, this);
        }
        break;
      case 'enchant':
        if (isHost && this.state === 'enchant' && this.enchantTime <= 0 && this.mana >= CONFIG.ENCHANT.mana) {
          this.mana -= CONFIG.ENCHANT.mana;
          this.enchantTime = CONFIG.ENCHANT.time;
          game.fx('enchant', { id: this.id, spell: this.spell });
        }
        break;
      case 'superPre': if (isHost && this.state === 'super') superPre(game, this, e.index); break;
      case 'leadStep': { // plant the lead (left) foot further forward
        const f = this.forward();
        const want = this.feet.desired('l', this.pos, this.yaw, this.velVis).addScaledVector(f, 0.45);
        this.feet.forceStep('l', want);
        break;
      }
      case 'land':
        game.effects?.emit('dust', this.pos.x, 0.1, this.pos.z, 12, 0.7);
        game.fx && this === game.localFighter && game.shake(0.15);
        this.feet.snap(this.pos, this.yaw);
        break;
      case 'footstep':
        game.effects?.emit('dust', this.pos.x, 0.05, this.pos.z, 3, 0.2);
        break;
    }
  }

  // ===========================================================================
  // VISUALS — runs every frame on every computer.
  // ===========================================================================
  updateVisual(dt, game) {
    // Online guests: glide toward the position the host sent us
    if (this.netTarget && !this.predicting) {
      const k = 1 - Math.exp(-18 * dt);
      this.pos.x = lerp(this.pos.x, this.netTarget.x, k);
      this.pos.z = lerp(this.pos.z, this.netTarget.z, k);
      this.yaw += angleDiff(this.yaw, this.netTarget.yaw) * k;
    }
    if (dt > 0) {
      this.velVis.set((this.pos.x - this.lastVisualPos.x) / dt, 0, (this.pos.z - this.lastVisualPos.z) / dt);
      if (this.velVis.length() > 20) this.velVis.set(0, 0, 0); // teleport, not movement
      this.animSpeed = lerp(this.animSpeed, Math.min(this.velVis.length(), 9), 1 - Math.exp(-10 * dt));
    }
    this.lastVisualPos.copy(this.pos);
    const st = this.state;

    // ---- knocked out: the ragdoll takes over
    if (st === 'dead') {
      if (!this.ragdoll) {
        this.updateBones(0, game); // make sure the bones are where we see them
        const dir = this.lastHitDir.clone().setY(0).normalize();
        const impulse = dir.multiplyScalar(4.5).add(new THREE.Vector3(0, 2.2, 0)).add(this.kb.clone().multiplyScalar(0.4));
        this.ragdoll = new Ragdoll(game.scene, this.skel, impulse, game.pillars);
        this.body.visible = false;
        this.ribbons.forEach((r) => r.setVisible(false));
        this.trail.update(dt, new THREE.Vector3(), new THREE.Vector3(), false, this.color);
      }
      this.ragdoll.update(dt);
      this.bodyMat.emissive.copy(this.baseEmissive).multiplyScalar(0.35);
      return;
    }
    if (st === 'fallen') {
      // falling off the roof: drop and tumble (time comes from stateTime so everyone sees the same fall)
      const t = this.stateTime;
      this.fxOffset.y = -4.9 * t * t;
      this.fxOffset.spin = t * 3;
      this.root.visible = this.fxOffset.y > -45;
      this.ribbons.forEach((r) => r.setVisible(this.root.visible));
      this.updateBones(dt, game);
      return;
    }
    if (st === 'erased') { this.ribbons.forEach((r) => r.setVisible(false)); this.body.visible = false; this.iceBlock.visible = false; this.handOrb.visible = false; return; }
    this.body.visible = true;

    this.updateBones(dt, game);
    this.updateLooks(dt, game, st);
  }

  // Run the animator, additive layers and IK -> final bone transforms
  updateBones(dt, game) {
    const st = this.state;
    const A = CONFIG.ANIM;
    this.animator.frozen = st === 'frozen';
    const [name, time, fade] = this.chooseClip(dt, game);
    const events = this.animator.drive(name, time, fade);
    const isHost = game.role === 'offline' || game.role === 'host';
    for (const e of events) this.onAnimEvent(e, game, isHost);
    const pose = this.animator.update(dt);

    if (!this.animator.frozen) {
      // ---- ADDITIVE LAYERS (on top of whatever clip is playing)
      const now = performance.now() / 1000;
      const breathe = THREE.MathUtils.degToRad(A.BREATH_DEG) * Math.sin(now * Math.PI * 2 * A.BREATH_HZ + this.id);
      this.animator.addRotation('chest', breathe, 0, 0);                    // breathing
      this.animator.addRotation('lClav', 0, 0, breathe * 0.5);
      this.animator.addRotation('rClav', 0, 0, -breathe * 0.5);
      // lean into movement (forward when advancing, sideways when strafing)
      if (dt > 0) {
        const fwd = Math.sin(this.yaw) * this.velVis.x + Math.cos(this.yaw) * this.velVis.z;
        const side = -Math.cos(this.yaw) * this.velVis.x + Math.sin(this.yaw) * this.velVis.z;
        const k = 1 - Math.exp(-8 * dt);
        this.lean.x = lerp(this.lean.x, clamp(fwd * 0.03, -0.18, 0.25), k);
        this.lean.z = lerp(this.lean.z, clamp(side * 0.03, -0.18, 0.18), k);
      }
      if (st === 'move' || st === 'idle' || st === 'block') this.animator.addRotation('spine', this.lean.x, 0, -this.lean.z);
      // hit flinch (when hit without being interrupted, e.g. during an attack)
      if (this.flinch && this.flinch.t > 0) {
        const k = this.flinch.t / A.FLINCH_TIME;
        this.animator.addRotation('chest', -0.35 * k, this.flinch.y * k, this.flinch.z * k);
        this.animator.addRotation('neck', -0.4 * k, 0, 0);
        this.flinch.t -= dt;
      }
      // head keeps looking at the target
      if (this.target && this.target.alive && ['idle', 'move', 'block', 'parry', 'cast', 'attack'].includes(st)) {
        this.headYaw = lerp(this.headYaw ?? 0, clamp(angleDiff(this.yaw, yawTo(this.pos, this.target.pos)) * 0.6, -0.7, 0.7), 1 - Math.exp(-8 * dt));
        this.animator.addRotation('neck', 0, this.headYaw * 0.5, 0);
        this.animator.addRotation('head', 0, this.headYaw * 0.5, 0);
      }
    }

    this.skel.apply(pose);
    this.syncRoot();
    this.root.updateMatrixWorld(true);

    // ---- FOOT IK: keep feet planted (blends off for flips, knockdowns, running)
    const wantIK = (st === 'dead' || st === 'frozen' || this.airY > 0.05) ? 0 : this.animator.ik;
    if (this.wasAir && this.airY <= 0.05) this.feet.snap(this.pos, this.yaw);   // landed: re-plant the feet
    this.wasAir = this.airY > 0.05;
    this.ikWeight = lerp(this.ikWeight, wantIK, 1 - Math.exp(-15 * Math.max(dt, 0.001)));
    this.feet.update(dt, this.pos, this.yaw, this.velVis);
    if (this.ikWeight > 0.01) {
      const B = this.skel.bones;
      _yawQ.setFromAxisAngle(UP, this.yaw);
      const fwd = this.forward();
      for (const s of ['l', 'r']) {
        const thigh = B[s + 'Thigh'], shin = B[s + 'Shin'], foot = B[s + 'Foot'];
        // the knee points forward and a little outward
        const pole = thigh.getWorldPosition(new THREE.Vector3()).addScaledVector(fwd, 2)
          .add(new THREE.Vector3(-fwd.z, 0, fwd.x).multiplyScalar(s === 'l' ? -0.4 : 0.4));
        solveTwoBone(thigh, shin, foot, this.feet.target(s), pole, this.ikWeight);
        thigh.updateWorldMatrix(false, true);
        setWorldRotation(foot, _yawQ, this.ikWeight);   // keep the foot flat on the floor
      }
      this.root.updateMatrixWorld(true);
    }

    // ---- TWO-HANDED GRIP: greatsword & spear users put the LEFT hand on the
    // weapon too (arm IK pulls the hand onto the grip / shaft)
    const twoHand = (this.weapon === 'greatsword' || this.weapon === 'spear') && GRIP_STATES.has(st) && !(st === 'attack' && this.atk()?.limb);
    this.gripW = lerp(this.gripW, twoHand ? 1 : 0, 1 - Math.exp(-12 * Math.max(dt, 0.001)));
    if (this.gripW > 0.02) {
      const B = this.skel.bones;
      const target = this.skel.sword.localToWorld(_v1.set(0, 0, this.weapon === 'spear' ? 0.5 : -0.13));
      const pole = B.chest.getWorldPosition(_v2).addScaledVector(this.forward(), 0.4);
      pole.y -= 1.2;                                   // elbow points down
      solveTwoBone(B.lUpperArm, B.lForearm, B.lHand, target, pole, this.gripW);
      B.lUpperArm.updateWorldMatrix(false, true);
    }
  }

  // Colors, sword trail, particles, x-ray
  updateLooks(dt, game, st) {
    // ---- colors: hit flash, burning, chill
    const em = this.bodyMat.emissive;
    em.copy(this.baseEmissive);
    if (this.burnTime > 0) em.lerp(new THREE.Color(0xff6600), 0.35 + Math.random() * 0.2);
    if (this.chillTime > 0 || st === 'frozen') em.lerp(new THREE.Color(0x88ddff), 0.5);
    if (this.flash > 0) em.lerp(new THREE.Color(0xffffff), Math.min(1, this.flash / 0.1));
    this.bodyMat.emissiveIntensity = this.flash > 0 ? 1.0 : 0.6;
    this.skel.setRimBoost(this.flash > 0 ? 2.5 : st === 'superOpen' || st === 'super' ? 1.8 : 1);
    this.iceBlock.visible = st === 'frozen' || !!this.fxFrozen;
    // shield bubble pulses while it lasts
    this.bubble.visible = this.shieldHp > 0;
    if (this.bubble.visible) {
      const k = performance.now() / 1000;
      this.bubble.material.opacity = 0.12 + 0.08 * Math.sin(k * 6) + (this.shieldFlash ?? 0);
      this.bubble.scale.setScalar(1 + 0.03 * Math.sin(k * 9));
      this.shieldFlash = Math.max(0, (this.shieldFlash ?? 0) - dt * 2);
    }

    // ---- X-RAY (Brutal Strike): body goes see-through, glowing bones show
    if (this.xrayTime > 0) {
      this.xrayTime -= dt;
      this.skel.setOpacity(0.18);
      this.skel.updateXray(game.scene, true, Math.min(1, this.xrayTime * 4));
    } else if (this.skel.xray.visible) {
      this.skel.setOpacity(1);
      this.skel.updateXray(game.scene, false);
    }

    // ---- magic charging in the left hand
    const sp = CONFIG.SPELLS[this.spell];
    const charging = st === 'cast' && this.stateTime < sp.castTime;
    this.handOrb.visible = charging;
    if (charging) {
      const k = this.stateTime / sp.castTime;
      this.handOrb.scale.setScalar(0.4 + k * 1.2 + Math.sin(performance.now() / 30) * 0.1);
      this.handOrbMat.color.set(sp.color);
    }

    // ---- sword segment (for hit detection) + trail
    const seg = this.skel.swordSegment();
    this.swordPrev = this.swordCur ?? { hilt: seg.hilt.clone(), tip: seg.tip.clone() };
    this.swordCur = seg;
    if (this.skel.offhand) {
      const os = this.skel.offhandSegment();
      this.offPrev = this.offCur ?? { hilt: os.hilt.clone(), tip: os.tip.clone() };
      this.offCur = os;
    }
    // ---- BLADE GLOW: charging a heavy, a max-charge swing, or an Enchanted Blade
    const lv = this.charge >= CONFIG.HEAVY_LEVELS[2] ? 3 : this.charge >= CONFIG.HEAVY_LEVELS[1] ? 2 : this.charge >= CONFIG.HEAVY_LEVELS[0] ? 1 : 0;
    const swingLv = st === 'attack' ? this.attackLevel : 0;
    const enchanted = this.enchantTime > 0;
    const elemColor = CONFIG.SPELLS[this.spell].color;
    let glow = 0.06, glowColor = this.color;
    if (enchanted) { glow = 2.4 + 0.8 * Math.sin(performance.now() / 90); glowColor = elemColor; }
    // the aura flickers like a flame and fades out in the last second
    const auraK = enchanted ? Math.min(1, this.enchantTime) * (0.55 + 0.25 * Math.sin(performance.now() / 55) + 0.1 * Math.random()) : 0;
    this.skel.aura.visible = auraK > 0.01;
    if (this.skel.aura2) this.skel.aura2.visible = auraK > 0.01;
    if (auraK > 0.01) {
      this.skel.auraMat.color.set(elemColor);
      this.skel.auraMat.opacity = auraK;
      this.skel.aura.scale.set(1 + 0.25 * Math.sin(performance.now() / 70), 1 + 0.25 * Math.cos(performance.now() / 80), 1);
    }
    if (lv || swingLv >= 2) {
      const L = Math.max(lv, swingLv);
      glow = Math.max(glow, L === 3 ? 2.2 + Math.sin(performance.now() / 40) * 0.6 : L === 2 ? 1.2 : 0.5);
      glowColor = L === 3 ? 0xff4422 : enchanted ? elemColor : 0xffaa33;
    }
    this.skel.swordMat.emissive.set(glowColor);
    this.skel.swordMat.emissiveIntensity = glow;
    // the right foot as a "blade" for kicks: knee -> toe
    const knee = this.skel.worldPos('rShin');
    const toe = this.skel.bones.rFoot.localToWorld(new THREE.Vector3(0, -0.03, 0.16));
    this.limbPrev = this.limbCur ?? { hilt: knee.clone(), tip: toe.clone() };
    this.limbCur = { hilt: knee, tip: toe };
    // cloth ribbons flow behind the body
    for (const r of this.ribbons) r.update(dt, 0.4, game.camera.position);
    let swinging = false;
    if (st === 'attack') {
      const d = this.atk();
      swinging = this.stateTime >= d.startup - 0.04 && this.stateTime < d.startup + d.active + d.recovery * 0.3;
    } else if (st === 'super' || st === 'superOpen' || st === 'finisherAct') swinging = true;
    // during a super the blade trail takes the color of your magic power
    const powerColor = CONFIG.SPELLS[this.spell].color;
    // the trail gets WIDER and BRIGHTER on the fastest part of the swing
    const tipSpeed = dt > 0 && this.swordPrev ? seg.tip.distanceTo(this.swordPrev.tip) / dt : 0;
    const fast = clamp(tipSpeed / 14, 0.55, 1.9);
    const heavyish = (st === 'attack' && (this.atk()?.hitStop !== 'light' || this.attackLevel > 1)) || st === 'super';
    let trailColor = st === 'super' || st === 'superOpen' || st === 'finisherAct' || enchanted ? powerColor : this.color;
    if (this.attackLevel >= 3 && st === 'attack') trailColor = 0xff4422;
    if (fast > 1.3) trailColor = new THREE.Color(trailColor).lerp(new THREE.Color(0xffffff), (fast - 1.3) * 0.4).getHex();
    this.trail.update(dt, seg.hilt, seg.tip, swinging, trailColor, (heavyish ? 0.26 : 0.18) * fast);
    if (this.offCur) {
      this.trail2 ??= new SwordTrail(game.scene, this.color);
      const offSwing = swinging && ['left', 'both'].includes(this.atk()?.blade);
      this.trail2.update(dt, this.offCur.hilt, this.offCur.tip, offSwing, trailColor, 0.16 * fast);
    }

    // ---- particles
    const fx = game.effects;
    if (fx && dt > 0) {
      if (this.burnTime > 0 && Math.random() < dt * 40) {
        fx.emit('fire', this.pos.x + (Math.random() - 0.5) * 0.5, 0.4 + Math.random() * 1.3, this.pos.z + (Math.random() - 0.5) * 0.5, 1);
      }
      // speed streaks behind fast movement
      const lunging = st === 'attack' || st === 'superOpen';
      const fast = this.animSpeed > 5 || st === 'dodge' || (lunging && this.animSpeed > 1.2) || this.kb.lengthSq() > 16;
      if (fast && Math.random() < dt * 45) {
        const v = new THREE.Vector3(this.pos.x - this.prevStreakPos.x, 0, this.pos.z - this.prevStreakPos.z);
        if (v.lengthSq() > 1e-6) {
          v.normalize();
          const side = new THREE.Vector3(-v.z, 0, v.x).multiplyScalar((Math.random() - 0.5) * 0.7);
          fx.streak(this.pos.x + side.x, 0.2 + Math.random() * 1.5, this.pos.z + side.z, v, 1 + Math.random() * 1.2, this.color);
        }
      }
      if (charging && Math.random() < dt * 50) {
        const h = this.skel.worldPos('lHand');
        const off = new THREE.Vector3().randomDirection().multiplyScalar(0.7);
        fx.emit(sp.particle, h.x + off.x, h.y + off.y, h.z + off.z, 1, 0.02, { x: -off.x * 3, y: -off.y * 3, z: -off.z * 3 });
      }
      // power AURA while performing a super / finisher
      if ((st === 'super' || st === 'superOpen' || st === 'finisherAct') && Math.random() < dt * 60) {
        const sp = CONFIG.SPELLS[this.spell];
        fx.emit(sp.particle, this.pos.x + (Math.random() - 0.5) * 0.9, 0.2 + Math.random() * 1.7, this.pos.z + (Math.random() - 0.5) * 0.9, 1, 0.1, { x: 0, y: 1.2, z: 0 });
      }
      // Enchanted Blade: element particles stream off the blade
      if (enchanted) {
        const n = Math.floor(dt * 90 + Math.random());
        for (let i = 0; i < n; i++) {
          const k = Math.random();
          fx.emit(sp.particle, seg.hilt.x + (seg.tip.x - seg.hilt.x) * k, seg.hilt.y + (seg.tip.y - seg.hilt.y) * k, seg.hilt.z + (seg.tip.z - seg.hilt.z) * k, 1, 0.06);
        }
        if (this.offCur && Math.random() < dt * 40) {
          const k = Math.random(), o = this.offCur;
          fx.emit(sp.particle, o.hilt.x + (o.tip.x - o.hilt.x) * k, o.hilt.y + (o.tip.y - o.hilt.y) * k, o.hilt.z + (o.tip.z - o.hilt.z) * k, 1, 0.06);
        }
      }
      if (lv === 3 && Math.random() < dt * 30) fx.emit('ember', seg.tip.x, seg.tip.y, seg.tip.z, 1, 0.1);
      if (this.healTime > 0 && Math.random() < dt * 30) {
        fx.emit('heal', this.pos.x + (Math.random() - 0.5) * 0.8, 0.2 + Math.random() * 1.6, this.pos.z + (Math.random() - 0.5) * 0.8, 1, 0.1);
      }
      if (this.chillTime > 0 && Math.random() < dt * 8) {
        fx.emit('ice', this.pos.x + (Math.random() - 0.5) * 0.6, 0.3 + Math.random() * 1.4, this.pos.z + (Math.random() - 0.5) * 0.6, 1, 0.2);
      }
      if ((st === 'finishMe' || (st === 'stunned' && this.dazed)) && Math.random() < dt * 6) {
        const h = this.skel.headTop();
        fx.emit('spark', h.x, h.y + 0.15, h.z, 1, 0.3); // little "stars" over a dazed head
      }
    }
    this.prevStreakPos.copy(this.pos);
  }

  syncRoot() {
    const o = this.fxOffset ?? { y: 0, spin: 0, scale: 1 };
    let jx = 0, jz = 0;
    if (this.vibrate > 0) {
      // HIT-STOP SHAKE: the victim vibrates sideways while time is frozen,
      // starting big and shrinking (Sakurai's trick from Smash Bros)
      const a = CONFIG.VICTIM_SHAKE * Math.min(1, this.vibrate / 0.1) * Math.sin(performance.now() * 0.09);
      jx = -Math.cos(this.yaw) * a; jz = Math.sin(this.yaw) * a;
    }
    this.root.position.set(this.pos.x + jx, o.y + (this.airY ?? 0), this.pos.z + jz);
    this.root.rotation.y = this.yaw + o.spin;
    this.root.scale.setScalar(o.scale * this.baseScale);
  }

  // The body capsule for hit tests: a line from feet to head + radius.
  capsule() {
    const K = CONFIG.KNOCKDOWN;
    // lying on the floor: the body is a HORIZONTAL capsule (head behind the feet)
    if (this.state === 'knockdown' && this.stateTime >= K.air - 0.05 && this.stateTime < K.air + K.ground) {
      const f = this.forward();
      return { a: new THREE.Vector3(this.pos.x, 0.22, this.pos.z), b: new THREE.Vector3(this.pos.x - f.x * 1.3, 0.22, this.pos.z - f.z * 1.3), r: 0.3 };
    }
    if (this.state === 'juggle' || this.airY > 0.05) {
      const y = this.airY;
      return { a: new THREE.Vector3(this.pos.x, y + 0.2, this.pos.z), b: new THREE.Vector3(this.pos.x, y + 1.3, this.pos.z), r: 0.45 };
    }
    const low = this.state === 'dodge' || this.state === 'knockdown' ? 0.7 : 0;
    return {
      a: new THREE.Vector3(this.pos.x, CONFIG.CAPSULE_BOTTOM, this.pos.z),
      b: new THREE.Vector3(this.pos.x, CONFIG.CAPSULE_TOP * this.baseScale - low, this.pos.z),
      r: CONFIG.CAPSULE_RADIUS * Math.sqrt(this.baseScale),
    };
  }

  chestPos() { return new THREE.Vector3(this.pos.x, 1.25, this.pos.z); }

  // A short additive flinch (hit while not interrupted)
  addFlinch(from) {
    const r = { x: -Math.cos(this.yaw), z: Math.sin(this.yaw) };
    const side = from ? Math.sign((from.x - this.pos.x) * r.x + (from.z - this.pos.z) * r.z) : 0;
    this.flinch = { t: CONFIG.ANIM.FLINCH_TIME, y: -side * 0.3, z: side * 0.25 };
  }

  // =========================================================================
  // NETWORK — pack the state for online guests / apply it on the guest side
  // =========================================================================
  serialize() {
    const r = (v, n = 100) => Math.round(v * n) / n;
    return {
      id: this.id, x: r(this.pos.x), z: r(this.pos.z), yaw: r(this.yaw),
      hp: r(this.hp, 10), st: r(this.stamina, 1), mp: r(this.mana, 1), cd: r(this.cooldown, 10), sm: r(this.meter, 1),
      s: this.state, t: r(this.stateTime, 1000), a: this.attack, hr: this.hitReaction, dz: this.dazed ? 1 : 0,
      burn: r(this.burnTime, 10), chill: r(this.chillTime, 10), cs: this.chillStacks,
      stun: r(this.stunTime, 10), frz: r(this.freezeTime, 10),
      kb: r(this.knockedTime, 10), fl: r(this.flash), tg: this.target ? this.target.id : -1, lk: this.lockOn ? 1 : 0,
      ss: this.superSpell, dx: r(this.lastHitDir.x), dzz: r(this.lastHitDir.z), sh: r(this.shieldHp, 1), hl: r(this.healTime, 10),
      sp: this.spell, ak: this.controller?.ackSeq,
      ay: r(this.airY), ch: r(this.charge, 10), en: r(this.enchantTime, 10), al: this.attackLevel,   // current power (bosses swap) + last input used (prediction)
    };
  }

  applyNet(d, game) {
    if (!this.predicting && (!this.netTarget || Math.hypot(d.x - this.pos.x, d.z - this.pos.z) > 3)) { this.pos.set(d.x, 0, d.z); this.yaw = d.yaw; }
    if (d.sp) this.spell = d.sp;
    this.airY = d.ay ?? 0; this.charge = d.ch ?? 0; this.enchantTime = d.en ?? 0; this.attackLevel = d.al ?? 1;
    this.netTarget = { x: d.x, z: d.z, yaw: d.yaw };
    this.hp = d.hp; this.stamina = d.st; this.mana = d.mp; this.cooldown = d.cd; this.meter = d.sm;
    if (d.s !== this.state && (d.s === 'idle' || this.state === 'dead')) {
      if (this.ragdoll && d.s !== 'dead') { this.ragdoll.dispose(); this.ragdoll = null; }
    }
    // Keep our locally-advanced animation time unless it drifted too far
    // (prevents tiny backwards jumps every time a snapshot arrives)
    const same = d.s === this.state && d.a === this.attack;
    if (!same || Math.abs(d.t - this.stateTime) > 0.2) this.stateTime = d.t;
    else this.stateTime += (d.t - this.stateTime) * 0.3;
    this.state = d.s; this.attack = d.a; this.hitReaction = d.hr; this.dazed = !!d.dz;
    this.burnTime = d.burn; this.chillTime = d.chill; this.chillStacks = d.cs;
    this.stunTime = d.stun; this.freezeTime = d.frz;
    this.knockedTime = d.kb; this.flash = Math.max(this.flash, d.fl);
    this.target = d.tg >= 0 ? game.getFighter(d.tg) : null;
    this.lockOn = !!d.lk;
    this.lastHitDir.set(d.dx, 0, d.dzz);
    this.shieldHp = d.sh; this.healTime = d.hl; this.superSpell = d.ss;
  }

  dispose() {
    this.game.scene.remove(this.root);
    this.trail.dispose();
    this.trail2?.dispose();
    this.skel.dispose(this.game.scene);
    this.ribbons.forEach((r) => r.dispose());
    if (this.ragdoll) this.ragdoll.dispose();
  }
}

export { clamp, lerp };
