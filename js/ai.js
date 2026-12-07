// =============================================================================
// ai.js — computer-controlled fighters.
//
// The AI produces the SAME input object a human does (see input.js), so it
// plays by exactly the same rules: same stamina, same cooldowns, same timings.
//
// Two layers:
//  1. THINK (every 0.2–0.4 s): pick a target and a plan (approach, attack,
//     cast, retreat, punish, strafe…)
//  2. REACT (every frame): notice enemy wind-ups / fireballs / lightning marks
//     and — after a human-like reaction delay — block, parry or dodge.
// =============================================================================
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { emptyInput } from './input.js';
import { yawTo } from './fighter.js';

const rand = (a, b) => a + Math.random() * (b - a);

export class AIController {
  constructor(fighter, difficulty) {
    this.f = fighter;
    this.diff = CONFIG.AI[difficulty] ?? CONFIG.AI.normal;
    this.diffName = CONFIG.AI[difficulty] ? difficulty : 'normal';
    this.wantSuper = false;
    this.finisherAt = null;     // when (in AI time) we'll do the finisher, or -1 = we won't
    this.time = 0;
    this.thinkTimer = 0;
    this.target = null;
    this.mode = 'approach';
    this.strafe = Math.random() < 0.5 ? -1 : 1;
    this.queue = [];            // attacks to perform, e.g. ['light','light','light']
    this.lastPress = 0;
    this.defense = null;        // { type, start, end } current planned defense
    this.seen = new Set();      // attacks/projectiles we already reacted to
    this.wantCast = false;
  }

  getInput(dt, game) {
    this.time += dt;
    const f = this.f;
    const input = emptyInput(f.yaw);
    if (!f.alive) return input;

    this.thinkTimer -= dt;
    if (this.thinkTimer <= 0) {
      this.thinkTimer = rand(CONFIG.AI_THINK_MIN, CONFIG.AI_THINK_MAX) * (this.diff.think ?? 1);
      this.think(game);
    }
    this.noticeThreats(game);

    // FINISH THEM: walk up to the beaten enemy and (maybe) perform a finisher
    const victim = game.finishVictim;
    if (game.phase === 'finishThem' && victim && victim.team !== f.team) {
      input.targetId = victim.id;
      const d = f.pos.distanceTo(victim.pos);
      if (d > CONFIG.FINISHER.RANGE - 0.8) this.moveToward(input, victim.pos, victim);
      else {
        if (this.finisherAt == null) {
          const chance = CONFIG.FINISHER.AI_CHANCE[this.diffName] ?? 0.6;
          this.finisherAt = Math.random() < chance ? this.time + rand(0.4, 1.2) : -1;
        }
        if (this.finisherAt > 0 && this.time >= this.finisherAt) input.finisher = true;
      }
      return input;
    }
    if (game.phase !== 'finishThem') this.finisherAt = null;

    const t = this.target;
    if (t) input.targetId = t.id;
    input.lockOn = true;

    // ---------------- 1) defense has priority over everything
    if (this.defense) {
      const d = this.defense;
      if (this.time >= d.start) {
        if (d.type === 'block' || d.type === 'parry') input.blockHeld = true;
        if (d.type === 'dodge' && !d.done) {
          input.dodge = true;
          input.moveX = d.dir; // roll sideways
          d.done = true;
        }
        if (d.type === 'evade') { input.moveX = d.dir; input.moveZ = -0.5; input.sprint = true; }
      }
      if (this.time >= d.end) this.defense = null;
      if (this.time >= d.start) return input;
    }
    if (!t) return input;

    const dist = f.pos.distanceTo(t.pos);
    const range = CONFIG.AI_ATTACK_RANGE + (CONFIG.WEAPONS[f.weapon].length - CONFIG.WEAPONS.sword.length) * 0.7;
    const inRange = dist < range;

    if (this.wantTaunt && f.canAct) { input.taunt = true; this.wantTaunt = false; return input; }
    // just parried something: strike back with a RIPOSTE
    if ((game.time ?? 0) < f.riposteUntil && f.canAct && dist < 2.6) { input.light = true; input.technique = 'light1'; return input; }
    // enchanted blade + enemy at range: fling a Blade Wave
    if (f.canAct && f.enchantTime > CONFIG.BLADE_WAVE.enchantCost + 0.5 && dist > 3.5 && dist < 11 && Math.random() < 0.025 + 0.02 * this.diff.aggression) {
      input.enchant = true; return input;
    }
    // coat the blade in magic now and then
    if (f.canAct && f.enchantTime <= 0 && f.mana >= 70 && dist < 6 && Math.random() < 0.004 * this.diff.castChance) {
      input.enchant = true; return input;
    }
    // ---------------- 2) super move / spell if the plan says so
    if (this.wantSuper && f.canAct && f.meter >= CONFIG.SUPER.MAX && f.pos.distanceTo(t.pos) < 2.4) {
      input.super = true;
      this.wantSuper = false;
      return input;
    }
    if (this.wantCast && f.canAct && f.spellReady()) {
      input.cast = true;
      this.wantCast = false;
      return input;
    }

    // ---------------- 3) movement
    switch (this.mode) {
      case 'approach': case 'punish': {
        const goal = this.approachPoint(game, t);
        this.moveToward(input, goal, t);
        if (dist > 7 && f.stamina > 40) input.sprint = true;
        if (inRange && this.mode !== 'punish') input.moveX = this.strafe * 0.3, input.moveZ = 0;
        break;
      }
      case 'strafe':
        input.moveX = this.strafe;
        input.moveZ = dist < 1.6 ? -0.6 : dist > CONFIG.AI_ATTACK_RANGE + 0.5 ? 0.4 : 0;
        break;
      case 'retreat':
        input.moveZ = -1;
        input.moveX = this.strafe * 0.6;
        break;
    }

    // ---------------- 4) attacks from the queue
    if (this.queue.length) {
      // queue items: 'light', 'heavy', or a technique name ('thrust', 'spin'…)
      const next = this.queue[0];
      const W = CONFIG.WEAPON_MOVES[f.weapon];
      const real = next === 'light' ? W.combo[0] : W.moves[next] ?? next;
      const reach = next === 'grab' ? CONFIG.THROW.range - 0.1 : t.state === 'juggle' ? 3.2 : f.atk(real)?.aiRange ?? CONFIG.AI_ATTACK_RANGE + 0.3;
      const closeEnough = dist < reach;
      const free = f.canAct || (f.state === 'attack' && f.attackPhase === 'recovery');
      if (closeEnough && free && this.time - this.lastPress > 0.15) {
        const a = this.queue.shift();
        if (a === 'heavy') {
          input.heavy = true;
          // charged heavies: harder bots charge more
          const max = { easy: 1, normal: 2, hard: 2, nightmare: 3 }[this.diffName] ?? 1;
          input.heavyLevel = 1 + ((Math.random() * max) | 0);
        }
        else if (a === 'grab') input.grab = true;
        else if (a === 'kick' || a === 'sweep' || a === 'flykick') { input.kick = true; input.technique = a; }
        else {
          input.light = true;
          input.technique = a === 'light' ? 'light1' : a;   // AI picks techniques directly (strafing must not turn into a spin)
        }
        this.lastPress = this.time;
      }
    }
    return input;
  }

  // ---------------------------------------------------------------------------
  // THINK: choose target + plan
  // ---------------------------------------------------------------------------
  think(game) {
    const f = this.f;
    this.target = this.pickTarget(game);
    const t = this.target;
    if (!t) return;
    const dist = f.pos.distanceTo(t.pos);
    const hpFrac = f.hp / f.maxHp;
    const spell = f.spell;
    const ready = f.spellReady();
    const helpless = ['stunned', 'frozen', 'hitReact', 'stagger'].includes(t.state);

    if (Math.random() < 0.15) this.strafe *= -1;

    // Enemy turtling behind a block? Grab them or kick their guard open.
    if (t.state === 'block' && dist < 1.8 && !this.queue.length && Math.random() < this.diff.block) {
      this.queue = Math.random() < 0.5 ? ['grab'] : ['kick', 'light'];
      this.mode = 'approach';
      return;
    }
    // Far away with full health? Sometimes taunt (Mortal Kombat style) to build meter.
    if (dist > 8 && f.hp > 70 && f.canAct && Math.random() < 0.04) this.wantTaunt = true;

    // Super meter full and close? Go for it!
    if (f.meter >= CONFIG.SUPER.MAX && dist < 3 && Math.random() < this.diff.aggression * 0.6) this.wantSuper = true;

    // Enemy launched into the air: leap after them — air slash, air slash, METEOR SLAM
    if (t.state === 'juggle' && dist < 3.8) {
      this.mode = 'punish';
      if (!this.queue.length || this.queue[0] !== 'light') this.queue = Math.random() < this.diff.aggression ? ['light', 'light', 'heavy'] : ['heavy'];
      return;
    }
    // Enemy lying on the floor: Downward Stab
    const K = CONFIG.KNOCKDOWN;
    if (t.state === 'knockdown' && !t.otgHit && t.stateTime > K.air && t.stateTime < K.air + K.ground * 0.5 && dist < 3 && Math.random() < this.diff.aggression) {
      this.mode = 'punish';
      this.queue = ['light'];
      return;
    }
    // Enemy is stunned/frozen: rush in and combo them!
    // (A dazed enemy = parried: a HEAVY attack makes it a BRUTAL STRIKE.)
    if (helpless && t.alive) {
      this.mode = 'punish';
      if (!this.queue.length) {
        if (t.state === 'stunned' && t.dazed) this.queue = ['heavy'];
        else this.queue = t.state === 'hitReact' ? ['light'] : ['light', 'light', 'light'];
      }
      return;
    }

    const RANGED = ['fireball', 'ice', 'lightning', 'earth', 'gravity'];
    // Support spells: heal when hurt, shield up when the enemy is close
    if (ready && spell === 'heal' && hpFrac < 0.6 && dist > 3) { this.wantCast = true; this.mode = 'retreat'; return; }
    if (ready && spell === 'shield' && (dist < 4 || hpFrac < 0.5) && Math.random() < 0.35) this.wantCast = true;

    // Low HP: back off, recover stamina, push enemies away with wind
    if (hpFrac < CONFIG.AI_LOW_HP && f.stamina < 70) {
      this.mode = 'retreat';
      this.queue = [];
      if (spell === 'wind' && ready && dist < 4) this.wantCast = true;
      if (RANGED.includes(spell) && ready && dist > 4 && Math.random() < this.diff.castChance) this.wantCast = true;
      return;
    }

    // Far away: approach, use a ranged spell, a Shadow Step or a long-range technique
    if (dist > CONFIG.AI_ATTACK_RANGE + 1.5) {
      this.mode = 'approach';
      if (ready && Math.random() < this.diff.castChance) {
        if (RANGED.includes(spell)) this.wantCast = true;
        if (spell === 'shadow' && dist < CONFIG.SPELLS.shadow.range) this.wantCast = true;
      }
      if (!this.queue.length && f.stamina >= 20 && Math.random() < this.diff.aggression * 0.4) {
        this.queue = dist < 3.4 ? ['thrust'] : dist < 4.2 ? ['flykick'] : dist < 5 && f.state === 'sprint' ? ['dash'] : [];
      }
      return;
    }

    // In range: attack patterns (with techniques), or strafe and wait for stamina
    if (spell === 'wind' && ready && Math.random() < 0.25) { this.wantCast = true; return; }
    if (!this.queue.length && f.stamina >= 25 && Math.random() < this.diff.aggression) {
      const surrounded = game.fighters.filter((e) => e.team !== f.team && e.alive && e.pos.distanceTo(f.pos) < 2.8).length > 1;
      const patterns = [
        ['light'], ['light', 'light'], ['light', 'light', 'light'], ['heavy'],
        ['light', 'light', 'heavy'],          // -> Crescent Cleave
        ['rising'], ['thrust'], ['spin'],
        ['kick', 'light', 'light'], ['sweep'], ['light', 'kick'], ['grab'],
        // combo branches + launchers (Rising Slash -> air combo)
        ['light', 'light', 'kick'], ['light', 'light', 'thrust'], ['light', 'light', 'rising'], ['rising', 'light', 'light', 'heavy'],
      ];
      // weapon flavour: daggers love long strings, greatswords love heavies
      if (f.weapon === 'daggers') patterns.push(['light', 'light', 'light', 'light', 'light']);
      if (f.weapon === 'greatsword') patterns.push(['heavy'], ['light', 'light', 'light']);
      this.queue = surrounded && Math.random() < 0.6 ? ['spin'] : [...patterns[(Math.random() * patterns.length) | 0]];
      this.mode = 'approach';
    } else if (!this.queue.length) {
      this.mode = 'strafe';
    }
  }

  // In 2v2: prefer the nearest or the weakest enemy (and don't switch too often).
  pickTarget(game) {
    const f = this.f;
    let best = null, bestScore = Infinity;
    for (const e of game.fighters) {
      if (e.team === f.team || !e.alive) continue;
      const score = f.pos.distanceTo(e.pos) + (e.hp / e.maxHp) * 4 - (e === this.target ? 1.5 : 0);
      if (score < bestScore) { bestScore = score; best = e; }
    }
    return best;
  }

  // Where to stand: next to the target — and if a teammate is already
  // attacking it, come from a different side (surround!).
  approachPoint(game, t) {
    const f = this.f;
    const mate = game.fighters.find((m) => m !== f && m.team === f.team && m.alive && m.target === t);
    if (!mate) return t.pos;
    const fromMate = new THREE.Vector3(mate.pos.x - t.pos.x, 0, mate.pos.z - t.pos.z).normalize();
    // rotate the teammate's direction by ±110° and pick the side closer to us
    const a = THREE.MathUtils.degToRad(110);
    const opts = [a, -a].map((ang) => new THREE.Vector3(
      fromMate.x * Math.cos(ang) - fromMate.z * Math.sin(ang), 0, fromMate.x * Math.sin(ang) + fromMate.z * Math.cos(ang)));
    const pick = opts.sort((p, q) => t.pos.clone().addScaledVector(p, 1.8).distanceTo(f.pos) - t.pos.clone().addScaledVector(q, 1.8).distanceTo(f.pos))[0];
    return t.pos.clone().addScaledVector(pick, 1.6);
  }

  // Convert "walk to this world point" into moveX/moveZ relative to our target.
  moveToward(input, goal, t) {
    const f = this.f;
    const v = new THREE.Vector3(goal.x - f.pos.x, 0, goal.z - f.pos.z);
    if (v.length() < 0.3) return;
    v.normalize();
    const basis = yawTo(f.pos, t.pos);
    const fx = Math.sin(basis), fz = Math.cos(basis);
    const rx = -Math.cos(basis), rz = Math.sin(basis);
    input.moveZ = v.x * fx + v.z * fz;
    input.moveX = v.x * rx + v.z * rz;
  }

  // ---------------------------------------------------------------------------
  // REACT: look for incoming danger and maybe plan a defense.
  // ---------------------------------------------------------------------------
  noticeThreats(game) {
    const f = this.f;
    if (this.defense) return;
    const d = this.diff;

    // (a) an enemy is winding up a sword attack near us
    for (const e of game.fighters) {
      if (e.team === f.team || !e.alive || e.state !== 'attack' || e.attackPhase !== 'startup') continue;
      if (e.pos.distanceTo(f.pos) > 3.6) continue;
      const key = 'a' + e.id + ':' + e.attackSerial;
      if (this.seen.has(key)) continue;
      this.seen.add(key);
      const def = e.atk();
      const hitIn = def.startup - e.stateTime;                 // seconds until the blade is active
      const reactAt = this.time + d.reaction * rand(0.8, 1.2);
      const hitAt = this.time + hitIn;
      const roll = (p) => Math.random() < p;
      if (roll(d.parry)) {
        // tap block so the 0.15 s parry window covers the moment of impact
        const start = Math.max(reactAt, hitAt - 0.07);
        this.defense = { type: 'parry', start, end: start + 0.1 };
      } else if (roll(d.block)) {
        this.defense = { type: 'block', start: reactAt, end: hitAt + def.active + 0.2 };
      } else if (roll(d.dodge) && f.stamina >= CONFIG.DODGE_STAMINA) {
        this.defense = { type: 'dodge', start: Math.max(reactAt, hitAt - 0.12), end: hitAt + 0.3, dir: this.strafe };
      }
      if (this.defense) { this.queue = []; return; }
    }

    // (b) a fireball is flying at us
    for (const p of game.projectiles) {
      if (p.team === f.team || p.hover || !p.vel || p.vel.lengthSq() < 1) continue;
      const to = f.chestPos().sub(p.pos);
      const dist = to.length();
      if (dist > 9 || to.normalize().dot(p.vel.clone().normalize()) < 0.85) continue;
      const key = 'p' + p.id + p.team;
      if (this.seen.has(key)) continue;
      this.seen.add(key);
      const hitAt = this.time + dist / p.vel.length();
      const reactAt = this.time + d.reaction;
      if (Math.random() < d.parry) {
        const start = Math.max(reactAt, hitAt - 0.08);
        this.defense = { type: 'parry', start, end: start + 0.1 };
      } else if (Math.random() < d.block) {
        this.defense = { type: 'block', start: reactAt, end: hitAt + 0.2 };
      } else if (Math.random() < d.dodge) {
        this.defense = { type: 'dodge', start: reactAt, end: hitAt + 0.2, dir: this.strafe };
      }
      if (this.defense) return;
    }

    if (this.seen.size > 200) this.seen.clear();
  }
}

// =============================================================================
// TrainingDummy — the practice partner in Training mode. It never attacks or
// moves on its own; it only does the one thing you picked:
//   stand  – does nothing        block – holds block
//   parry  – parries every attack  dodge – rolls away from attacks
//   fight  – a normal AI opponent
// =============================================================================
export const DUMMY_MODES = ['stand', 'block', 'parry', 'dodge', 'fight'];
const DUMMY_DIFF = {
  stand: { block: 0, parry: 0, dodge: 0, reaction: 0.1, aggression: 0, castChance: 0 },
  block: { block: 0, parry: 0, dodge: 0, reaction: 0.1, aggression: 0, castChance: 0 },
  parry: { block: 0, parry: 1, dodge: 0, reaction: 0.05, aggression: 0, castChance: 0 },
  dodge: { block: 0, parry: 0, dodge: 1, reaction: 0.08, aggression: 0, castChance: 0 },
};
export class TrainingDummy extends AIController {
  constructor(fighter, mode = 'stand') {
    super(fighter, 'normal');
    this.setMode(mode);
  }
  setMode(mode) {
    this.dummyMode = mode;
    this.diff = DUMMY_DIFF[mode] ?? CONFIG.AI.normal;
    this.defense = null;
    this.queue = [];
  }
  think(game) {
    if (this.dummyMode === 'fight') return super.think(game);
    this.target = this.pickTarget(game);
    this.mode = 'wait';           // not a movement mode: stand still
    this.queue = [];
    this.wantCast = this.wantSuper = this.wantTaunt = false;
  }
  getInput(dt, game) {
    const input = super.getInput(dt, game);
    if (this.dummyMode === 'block') input.blockHeld = true;
    if (this.f.stamina < 30) this.f.stamina = 100;   // a dummy never runs out
    return input;
  }
}
