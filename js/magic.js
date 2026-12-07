// =============================================================================
// magic.js — the 4 magic powers. Each fighter owns exactly ONE of them.
// Every spell is THROWN with the left hand after a short charge:
//
//   Fireball     – a blazing ball that explodes on impact + Burn
//   Frost Blades – 5 ice swords appear behind you while you charge, then fly
//                  at the target one after another (curving toward it).
//                  Each hit Chills (30% slow); 3 hits = Freeze.
//   Thunder Bolt – a very fast spear of lightning. Stuns, then jumps (chains)
//                  to a second enemy nearby.
//   Wind Blast   – a sweeping gust that knocks enemies flat and deflects
//                  projectiles.
//
// Every projectile can be BLOCKED (reduced damage) or PARRIED (sent back!).
//
// Structure:
//   beginCast()   – when charging starts (summons the ice blades)
//   castSpell()   – at the moment of release
//   updateMagic() – simulation, host/offline only (movement, hits)
//   updateMagicVisuals() – trails/flicker, runs on every computer
// =============================================================================
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { dealDamage, flinch, isFrontal, pushBack, stun, guardBreak, applyChill, knockdown, enchantEffect } from './combat.js';
import { SPELL_KEYS } from './config.js';
import { collideWithWorld } from './arena.js';

let nextMagicId = 1;
let clock = 0; // magic's own timer (seconds), used to schedule blade launches

const UP = new THREE.Vector3(0, 1, 0);

// Where the spell leaves the hand (falls back to the chest).
function handPos(f) {
  if (f.skel) {
    f.root.updateMatrixWorld(true);
    return f.skel.worldPos('lHand');
  }
  return f.chestPos();
}

// Direction from a point toward the caster's target (or straight ahead).
function aimFrom(f, from) {
  if (f.lockOn && f.target && f.target.alive) return f.target.chestPos().sub(from).normalize();
  return f.forward();
}

// =============================================================================
// beginCast — charging just started
// =============================================================================
export function beginCast(game, f) {
  if (f.spell !== 'ice') return;
  // Summon the ice swords in a fan behind the caster. They hover until release.
  const s = CONFIG.SPELLS.ice;
  for (let i = 0; i < s.count; i++) {
    const p = newProjectile(game, 'iceBlade', f, handPos(f), new THREE.Vector3());
    p.hover = true;
    p.slot = i;
    p.launchAt = null;
    p.grow = 0;            // 0 -> 1 while they "crystallize"
    p.life = 99;
  }
}

// =============================================================================
// castSpell — the moment of RELEASE
// =============================================================================
export function castSpell(game, f) {
  const s = CONFIG.SPELLS[f.spell];
  if (!s || f.mana < s.mana || f.cooldown > 0) return;
  f.mana -= s.mana;
  f.cooldown = s.cooldown;
  const from = handPos(f);

  switch (f.spell) {
    case 'fireball': {
      newProjectile(game, 'fireball', f, from, aimFrom(f, from).multiplyScalar(s.speed));
      game.fx('throw', { kind: 'fireball', x: from.x, y: from.y, z: from.z });
      break;
    }
    case 'ice': {
      // Fire the hovering blades one after another (a "volley")
      let n = 0;
      for (const p of game.projectiles) {
        if (p.owner === f && p.hover && p.launchAt == null) p.launchAt = clock + (n++) * s.stagger;
      }
      game.fx('throw', { kind: 'ice', x: from.x, y: from.y, z: from.z });
      break;
    }
    case 'lightning': {
      newProjectile(game, 'bolt', f, from, aimFrom(f, from).multiplyScalar(s.speed));
      game.fx('throw', { kind: 'bolt', x: from.x, y: from.y, z: from.z });
      break;
    }
    case 'wind': windBlast(game, f); break;
    case 'earth': {
      // a rock "runner" travels along the floor; spikes erupt behind it
      const fwd = f.lockOn && f.target ? f.target.pos.clone().sub(f.pos).setY(0).normalize() : f.forward();
      const start = f.pos.clone().addScaledVector(fwd, 0.8).setY(0.3);
      newProjectile(game, 'quake', f, start, fwd.multiplyScalar(s.speed));
      game.fx('earthSlam', { id: f.id, x: f.pos.x, z: f.pos.z });
      break;
    }
    case 'shadow': shadowStep(game, f); break;
    case 'heal': {
      healFighter(f, s.amount, s.time);
      for (const ally of game.fighters) {
        if (ally !== f && ally.team === f.team && ally.alive && ally.pos.distanceTo(f.pos) <= s.allyRange) healFighter(ally, s.amount * s.allyFactor, s.time);
      }
      game.fx('heal', { id: f.id, x: f.pos.x, z: f.pos.z, r: s.allyRange });
      break;
    }
    case 'gravity': {
      newProjectile(game, 'gravity', f, from, aimFrom(f, from).multiplyScalar(s.speed));
      game.fx('throw', { kind: 'gravity', x: from.x, y: from.y, z: from.z });
      break;
    }
    case 'shield':
      f.shieldHp = s.absorb;
      f.shieldTime = s.duration;
      game.fx('shieldUp', { id: f.id, x: f.pos.x, z: f.pos.z });
      break;
  }
}

// =============================================================================
// BLADE WAVE — the Enchanted Blade's ranged slash (a flying crescent)
// =============================================================================
export function spawnWave(game, f) {
  const W = CONFIG.BLADE_WAVE;
  const seg = f.skel.swordSegment();
  const from = seg.hilt.clone().lerp(seg.tip, 0.6);
  from.y = THREE.MathUtils.clamp(from.y, 0.8, 1.5);
  const dir = aimFrom(f, from).setY(0).normalize();
  const p = newProjectile(game, 'wave', f, from, dir.multiplyScalar(W.speed), f.spell);
  p.hitSet = new Set();
  p.age = 0;
  game.fx('sound', { name: 'heavySwing', x: from.x, z: from.z });
  game.fx('sound', { name: 'wind', x: from.x, z: from.z });
}

function newProjectile(game, kind, owner, pos, vel, element = null) {
  const def = specOf(kind);
  const p = {
    id: nextMagicId++, kind, owner, team: owner.team,
    pos: pos.clone(), vel, life: def.lifetime, target: owner.target,
    dir: vel.lengthSq() > 0 ? vel.clone().normalize() : owner.forward(),
  };
  p.element = element;
  p.mesh = makeProjectileMesh(game.scene, kind, element);
  p.mesh.position.copy(p.pos);
  game.projectiles.push(p);
  return p;
}

const SPEC = { fireball: 'fireball', iceBlade: 'ice', bolt: 'lightning', quake: 'earth', gravity: 'gravity' };
const specOf = (kind) => kind === 'wave' ? CONFIG.BLADE_WAVE : CONFIG.SPELLS[SPEC[kind]];

// ---------------------------------------------------------------- Healing Light
function healFighter(f, amount, time) {
  f.healRate = amount / time;
  f.healTime = time;
  f.burnTime = 0;           // cleanse!
  f.chillTime = 0;
  f.chillStacks = 0;
}

// ---------------------------------------------------------------- Shadow Step
// Vanish, reappear BEHIND the target, and slash for free.
function shadowStep(game, f) {
  const s = CONFIG.SPELLS.shadow;
  const t = f.target && f.target.alive ? f.target : game.nearestEnemy(f);
  if (!t || t.pos.distanceTo(f.pos) > s.range) { game.fx('popup', { id: f.id, text: 'Too far', color: '#bb88ff', small: true, onlyOwner: true }); return; }
  game.fx('shadow', { id: f.id, x: f.pos.x, z: f.pos.z });
  const behind = t.pos.clone().addScaledVector(t.forward(), -s.behind);
  const p = collideWithWorld(behind.x, behind.z, CONFIG.BODY_RADIUS, game.pillars);
  f.pos.set(p.x, 0, p.z);
  f.yaw = Math.atan2(t.pos.x - f.pos.x, t.pos.z - f.pos.z);
  f.kb.set(0, 0, 0);
  game.fx('shadow', { id: f.id, x: f.pos.x, z: f.pos.z, arrive: true });
  f.backstabUntil = (game.time ?? 0) + s.backstabTime;   // next hit from behind = BACKSTAB
  t.disorientUntil = (game.time ?? 0) + s.disorient;     // they lose track of you for a moment
  f.startAttack('light2', game, true); // a free quick slash into their back
}

function removeProjectile(game, p, how) {
  if (how) game.fx(how, { kind: p.kind, x: p.pos.x, y: Math.max(0.2, p.pos.y), z: p.pos.z });
  game.scene.remove(p.mesh);
  const i = game.projectiles.indexOf(p);
  if (i >= 0) game.projectiles.splice(i, 1);
}

// What a projectile looks like when it disappears
const IMPACT_FX = { fireball: 'explode', iceBlade: 'shatter', bolt: 'zap', quake: 'quakeHit', gravity: null, wave: 'waveBreak' };

// =============================================================================
// MESHES — built from simple shapes + additive "glow" materials
// =============================================================================
const glow = (color, opacity = 0.7) => new THREE.MeshBasicMaterial({
  color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });

export function makeProjectileMesh(scene, kind, element = null) {
  const g = new THREE.Group();
  if (kind === 'wave') {
    // a flat crescent of light, its curve facing forward (+Z), in the element's color
    const color = CONFIG.SPELLS[element]?.color ?? 0xffffff;
    const arc = (r0, r1, mat) => {
      const geo = new THREE.RingGeometry(r0, r1, 40, 1, -Math.PI / 2 - 0.85, 1.7);
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, 0, -1.0);
      const m = new THREE.Mesh(geo, mat);
      m.material.side = THREE.DoubleSide;
      return m;
    };
    g.add(arc(0.9, 1.18, glow(color, 0.9)));
    g.add(arc(1.0, 1.08, glow(0xffffff, 0.9)));
    const tilt = arc(0.92, 1.14, glow(color, 0.45));
    tilt.rotation.z = 0.25;
    g.add(tilt);
    g.scale.set(1.25, 1, 1);
  } else if (kind === 'fireball') {
    // white-hot core, orange body, flickering red outer shell
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffdd })));
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), glow(0xff6a00, 0.65)));
    const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), glow(0xff2200, 0.3));
    shell.name = 'shell';
    g.add(shell);
  } else if (kind === 'iceBlade') {
    // a crystal sword: long diamond blade + crossguard + hilt, pointing along +Z
    const ice = new THREE.MeshStandardMaterial({
      color: 0xbff4ff, emissive: 0x3399dd, emissiveIntensity: 0.9,
      transparent: true, opacity: 0.85, roughness: 0.05, metalness: 0.1 });
    const blade = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), ice);
    blade.scale.set(0.26, 0.08, 1.8);
    blade.position.z = 0.25;
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), glow(0xddffff, 0.6));
    core.scale.set(0.08, 0.03, 1.6);
    core.position.z = 0.25;
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 0.05), ice);
    guard.position.z = -0.5;
    const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.22), ice);
    hilt.position.z = -0.63;
    g.add(blade, core, guard, hilt);
  } else if (kind === 'quake') {
    // a glowing rock skimming the floor (the spikes are spawned as it moves)
    g.add(new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), new THREE.MeshStandardMaterial({ color: 0x8a6a40, emissive: 0x553311, roughness: 0.9, flatShading: true })));
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), glow(0xffaa55, 0.25)));
  } else if (kind === 'gravity') {
    // a black core with a violet glow and two spinning rings
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), new THREE.MeshBasicMaterial({ color: 0x000000 })));
    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.4, 16, 12), glow(0x8833ff, 0.45));
    halo.name = 'halo';
    g.add(halo);
    for (let i = 0; i < 2; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.025, 6, 40), glow(0xcc88ff, 0.8));
      ring.name = 'ring';
      ring.rotation.x = i * Math.PI / 2;
      g.add(ring);
    }
  } else if (kind === 'bolt') {
    // a glowing spear head + crackling jagged lines trailing behind (rebuilt every frame)
    const head = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    head.scale.set(0.12, 0.12, 0.9);
    g.add(head);
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), glow(0x6688ff, 0.5)));
    for (let i = 0; i < 3; i++) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12 * 3), 3));
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({
        color: i === 0 ? 0xffffff : 0x99aaff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      line.name = 'arc';
      line.frustumCulled = false;
      g.add(line);
    }
  }
  scene.add(g);
  return g;
}

// =============================================================================
// Wind Blast — instant cone
// =============================================================================
function windBlast(game, f) {
  const s = CONFIG.SPELLS.wind;
  const fwd = f.forward();
  const inCone = (pos) => {
    const d = new THREE.Vector3(pos.x - f.pos.x, 0, pos.z - f.pos.z);
    const dist = d.length();
    if (dist > s.range) return false;
    if (dist < 0.6) return true;
    const ang = THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(d.normalize().dot(fwd), -1, 1)));
    return ang <= s.angle / 2;
  };
  for (const t of game.fighters) {
    if (t.team === f.team || !t.alive || t.invulnerable) continue;
    if (!inCone(t.pos)) continue;
    dealDamage(game, t, s.damage, { source: f, noReact: true, from: f.pos });
    if (!t.alive) continue;
    pushBack(t, f.pos, s.knockbackDistance);
    t.knockedTime = 0.8;
    knockdown(game, t);                // blown off your feet!
  }
  // Enemy projectiles caught in the gust are blown back the other way
  for (const p of game.projectiles) {
    if (p.team === f.team || p.hover || !inCone(p.pos)) continue;
    p.vel.copy(fwd).multiplyScalar(Math.max(18, p.vel.length()));
    p.team = f.team; p.owner = f; p.target = f.target; p.life = specOf(p.kind).lifetime;
    game.fx('reflect', { x: p.pos.x, y: p.pos.y, z: p.pos.z });
  }
  game.fx('wind', { id: f.id, x: f.pos.x, z: f.pos.z, yaw: f.yaw, angle: s.angle, range: s.range });
}

// =============================================================================
// updateMagic — simulation (host/offline only)
// =============================================================================
export function updateMagic(game, dt) {
  clock += dt;
  for (const p of [...game.projectiles]) {
    if (!game.projectiles.includes(p)) continue; // removed by a chain/explosion this frame
    if (p.hover) { updateHoverBlade(game, p, dt); continue; }
    if (p.well) { updateWell(game, p, dt); continue; }
    const def = specOf(p.kind);

    // Frost blades curve toward their target (limited turn speed = dodgeable)
    if (p.kind === 'iceBlade' && p.target && p.target.alive) {
      const want = p.target.chestPos().sub(p.pos).normalize();
      const cur = p.vel.clone().normalize();
      const angle = cur.angleTo(want);
      if (angle > 0.001 && angle < Math.PI / 2) {
        const k = Math.min(1, (def.homing * dt) / angle);
        cur.lerp(want, k).normalize();
        p.vel.copy(cur.multiplyScalar(def.speed));
      }
    }

    p.pos.addScaledVector(p.vel, dt);
    p.dir.copy(p.vel).normalize();
    p.life -= dt;
    p.mesh.position.copy(p.pos);

    // hit a pillar, the floor, or left the arena?
    let blocked = p.pos.y < 0.1 || Math.hypot(p.pos.x, p.pos.z) > CONFIG.ARENA_RADIUS + 1;
    for (const pl of game.pillars) if (!pl.broken && Math.hypot(p.pos.x - pl.x, p.pos.z - pl.z) < pl.r + def.radius) blocked = true;
    if (p.kind === 'gravity' && (blocked || p.life <= 0)) { openWell(game, p); continue; }
    if (blocked) { impact(game, p, null); continue; }
    if (p.life <= 0) { removeProjectile(game, p, p.kind === 'fireball' ? 'explode' : null); continue; }

    // hit a fighter?
    for (const t of game.fighters) {
      if (t.team === p.team || !t.alive || t.invulnerable) continue;
      if (p.hitSet?.has(t.id)) continue;           // a Blade Wave hits each enemy only once
      const c = t.capsule();
      const y = THREE.MathUtils.clamp(p.pos.y, c.a.y, c.b.y);
      const d = Math.hypot(p.pos.x - t.pos.x, p.pos.y - y, p.pos.z - t.pos.z);
      if (d > c.r + def.radius) continue;
      hitFighter(game, p, t);
      break;
    }
  }
}

// ---------------------------------------------------------------- Gravity Well
// The orb stops and becomes a "black hole" that pulls enemies toward it.
function openWell(game, p) {
  p.well = true;
  p.wellT = 0;
  p.vel.set(0, 0, 0);
  p.pos.y = Math.max(0.9, p.pos.y);
  p.mesh.position.copy(p.pos);
  p.acc = new Map(); // damage-over-time per fighter (dealt in whole points)
  game.fx('sound', { name: 'warp', x: p.pos.x, z: p.pos.z });
}

function updateWell(game, p, dt) {
  const s = CONFIG.SPELLS.gravity;
  p.wellT += dt;
  for (const t of game.fighters) {
    if (t.team === p.team || !t.alive || t.invulnerable) continue;
    const d = Math.hypot(t.pos.x - p.pos.x, t.pos.z - p.pos.z);
    if (d > s.wellRadius || d < 0.05) continue;
    // pull: stronger near the edge-to-middle, so they slide into the center
    const k = s.pull * (0.4 + 0.6 * (1 - d / s.wellRadius)) * dt;
    t.pos.x += (p.pos.x - t.pos.x) / d * Math.min(k, d);
    t.pos.z += (p.pos.z - t.pos.z) / d * Math.min(k, d);
    const acc = (p.acc.get(t) ?? 0) + s.dps * dt;
    if (acc >= 1) { dealDamage(game, t, Math.floor(acc), { source: p.owner, noReact: true }); p.acc.set(t, acc % 1); }
    else p.acc.set(t, acc);
  }
  if (p.wellT >= s.wellTime) {
    // IMPLODE: a final crunch that knocks nearby enemies down
    for (const t of game.fighters) {
      if (t.team === p.team || !t.alive || t.invulnerable) continue;
      if (Math.hypot(t.pos.x - p.pos.x, t.pos.z - p.pos.z) > s.wellRadius * 0.6) continue;
      dealDamage(game, t, s.implode, { source: p.owner, from: p.pos, reaction: 'launch' });
    }
    removeProjectile(game, p, 'implode');
  }
}

// Ice blades waiting in formation behind the caster
function updateHoverBlade(game, p, dt) {
  const f = p.owner;
  // Interrupted before release? The blades shatter.
  if (!f.alive || (p.launchAt == null && (f.state !== 'cast' || f.castDone))) {
    removeProjectile(game, p, 'shatter');
    return;
  }
  p.grow = Math.min(1, p.grow + dt * 4);
  // fan of blades above and behind the shoulders
  const n = CONFIG.SPELLS.ice.count;
  const k = n > 1 ? p.slot / (n - 1) - 0.5 : 0;          // -0.5 .. 0.5
  const fwd = f.forward();
  const right = new THREE.Vector3(-fwd.z, 0, fwd.x).multiplyScalar(-1);
  const bob = Math.sin(clock * 6 + p.slot) * 0.06;
  p.pos.set(f.pos.x, 0, f.pos.z)
    .addScaledVector(right, k * 2.4)
    .addScaledVector(fwd, -0.35 - Math.abs(k) * 0.4);
  p.pos.y = 2.05 - Math.abs(k) * 0.6 + bob;
  p.dir.copy(aimFrom(f, p.pos));
  p.target = f.target;
  p.mesh.position.copy(p.pos);

  if (p.launchAt != null && clock >= p.launchAt) {
    p.hover = false;
    p.life = CONFIG.SPELLS.ice.lifetime;
    p.vel = p.dir.clone().multiplyScalar(CONFIG.SPELLS.ice.speed);
    game.fx('sound', { name: 'iceThrow', x: p.pos.x, z: p.pos.z });
  }
}

// A projectile touched an enemy: parry? block? hit?
function hitFighter(game, p, t) {
  const def = specOf(p.kind);
  const at = { x: p.pos.x, y: p.pos.y, z: p.pos.z };
  const frontal = isFrontal(t, p.pos);
  // the gravity orb doesn't hurt on contact: it opens the black hole right there
  if (p.kind === 'gravity' && !(t.state === 'parry' && frontal)) { openWell(game, p); return; }
  // rock spikes come out of the ground: they can't be parried, only blocked
  const parried = t.state === 'parry' && frontal && p.kind !== 'quake';
  const blocked = (t.state === 'block' || (t.state === 'parry' && p.kind === 'quake')) && frontal;

  if (parried) {
    // PARRY = send it straight back to whoever threw it
    t.parried = true;
    const back = p.owner && p.owner.alive ? p.owner.chestPos().sub(p.pos).normalize() : t.forward();
    p.vel = back.multiplyScalar(def.speed * 1.2);
    p.team = t.team; p.target = p.owner; p.owner = t; p.life = def.lifetime;
    game.fx('parry', { id: t.id, ...at });
    game.fx('popup', { id: t.id, text: 'REFLECT!', color: '#ffaa44' });
    return;
  }
  if (blocked) {
    t.useStamina(def.damage * def.blockFactor * CONFIG.BLOCK_STAMINA_FACTOR);
    dealDamage(game, t, def.damage * def.blockFactor, { source: p.owner, noReact: true });
    game.fx('block', { id: t.id, by: p.owner?.id, ...at });
    if (t.alive && t.stamina <= 0) guardBreak(game, t);
    impact(game, p, t);
    return;
  }

  // ---- clean hit
  if (p.kind === 'wave') {
    // the crescent cuts THROUGH: it keeps flying after hitting someone
    const color = CONFIG.SPELLS[p.element]?.color ?? 0xffffff;
    game.fx('hit', { id: t.id, by: p.owner?.id, ...at, color, heavy: false });
    dealDamage(game, t, def.damage, { source: p.owner, react: 0.3, knockback: 0.6, from: p.pos });
    if (t.alive && p.owner && p.element === p.owner.spell) enchantEffect(game, p.owner, t, def.damage);
    game.fx('enchantHit', { id: t.id, by: p.owner?.id, spell: p.element, ...at });
    p.hitSet.add(t.id);
    return;
  }
  game.fx('hit', { id: t.id, by: p.owner?.id, ...at, color: def.color, heavy: p.kind !== 'iceBlade' });
  if (p.kind === 'fireball') {
    dealDamage(game, t, def.damage, { source: p.owner, react: 0.4, knockback: 0.8, from: p.pos });
    if (t.alive) { t.burnTime = def.burnTime; t.burnSource = p.owner; }
    game.hitStop(CONFIG.HIT_STOP);
  } else if (p.kind === 'iceBlade') {
    dealDamage(game, t, def.damage, { source: p.owner, react: 0.2, knockback: 0.25, from: p.pos });
    if (t.alive) applyChill(game, t);
  } else if (p.kind === 'bolt') {
    dealDamage(game, t, def.damage, { source: p.owner, noReact: true, from: p.pos });
    if (t.alive) stun(t, def.stun);
    chainLightning(game, p, t);
    game.hitStop(CONFIG.HIT_STOP * 1.5);
  } else if (p.kind === 'quake') {
    dealDamage(game, t, def.damage, { source: p.owner, from: p.pos.clone().addScaledVector(p.dir, -1), reaction: 'launch' });
    game.hitStop(CONFIG.HIT_STOPS.heavy);
  }
  impact(game, p, t);
}

// Remove the projectile with its impact effect (fireballs also explode).
function impact(game, p, directHit) {
  if (p.kind === 'fireball') {
    const def = CONFIG.SPELLS.fireball;
    for (const t of game.fighters) {
      if (t === directHit || t.team === p.team || !t.alive || t.invulnerable) continue;
      const d = Math.hypot(t.pos.x - p.pos.x, t.pos.z - p.pos.z);
      if (d < def.explosionRadius) dealDamage(game, t, def.splashDamage, { source: p.owner, react: 0.25, knockback: 0.6, from: p.pos });
    }
  }
  removeProjectile(game, p, IMPACT_FX[p.kind]);
}

// Thunder Bolt jumps from the first victim to the nearest other enemy.
function chainLightning(game, p, first) {
  const def = CONFIG.SPELLS.lightning;
  let best = null, bd = def.chainRange;
  for (const t of game.fighters) {
    if (t === first || t.team === p.team || !t.alive || t.invulnerable) continue;
    const d = t.pos.distanceTo(first.pos);
    if (d < bd) { bd = d; best = t; }
  }
  if (!best) return;
  const a = first.chestPos(), b = best.chestPos();
  game.fx('chain', { ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z });
  dealDamage(game, best, def.chainDamage, { source: p.owner, noReact: true });
  if (best.alive) stun(best, def.chainStun);
}

// =============================================================================
// updateMagicVisuals — runs on every computer
// =============================================================================
const _look = new THREE.Vector3();
export function updateMagicVisuals(game, dt) {
  const fx = game.effects;
  const now = performance.now();
  for (const p of game.projectiles) {
    // point the mesh along its flight direction
    _look.copy(p.pos).add(p.dir);
    p.mesh.lookAt(_look);
    if (p.kind === 'fireball') {
      const shell = p.mesh.getObjectByName('shell');
      shell.rotation.set(now / 90, now / 130, 0);
      shell.scale.setScalar(1 + Math.sin(now / 35) * 0.15);
      if (dt > 0) {
        fx.emit('fire', p.pos.x, p.pos.y, p.pos.z, 4, 0.3);
        if (Math.random() < 0.6) fx.emit('ember', p.pos.x, p.pos.y, p.pos.z, 1, 0.2);
        if (Math.random() < 0.3) fx.emit('smoke', p.pos.x, p.pos.y, p.pos.z, 1, 0.2);
      }
    } else if (p.kind === 'iceBlade') {
      // blades "crystallize" (grow in) while hovering
      const grow = p.hover ? (p.grow ?? 1) : 1;
      p.mesh.scale.setScalar(Math.max(0.05, grow));
      if (dt > 0 && Math.random() < (p.hover ? 0.25 : 0.8)) fx.emit('ice', p.pos.x, p.pos.y, p.pos.z, 1, 0.3);
    } else if (p.kind === 'bolt') {
      // rebuild the jagged lines every frame so the lightning crackles
      p.mesh.children.filter((c) => c.name === 'arc').forEach((line, li) => {
        const arr = line.geometry.attributes.position.array;
        for (let i = 0; i < 12; i++) {
          const t = i / 11;
          const j = i === 0 ? 0 : 0.18 + li * 0.06;
          arr[i * 3] = (Math.random() - 0.5) * j;
          arr[i * 3 + 1] = (Math.random() - 0.5) * j;
          arr[i * 3 + 2] = -t * (2.2 + li * 0.5);   // trails behind (local -Z)
        }
        line.geometry.attributes.position.needsUpdate = true;
      });
      if (dt > 0) fx.emit('electric', p.pos.x, p.pos.y, p.pos.z, 3, 0.4);
    } else if (p.kind === 'wave') {
      // the crescent widens as it flies and sheds sparks of its element
      p.age = (p.age ?? 0) + dt;
      p.mesh.scale.set(1.25 + p.age * 1.4, 1, 1 + p.age * 0.6);
      if (dt > 0) {
        const kind = { fireball: 'fire', ice: 'ice', lightning: 'electric', wind: 'wind', earth: 'dust', shadow: 'shadow', heal: 'heal', gravity: 'gravity', shield: 'arcane' }[p.element] ?? 'spark';
        const side = new THREE.Vector3(-p.dir.z, 0, p.dir.x);
        for (let i = 0; i < 3; i++) {
          const k = (Math.random() - 0.5) * 2 * (1.1 + p.age);
          fx.emit(kind, p.pos.x + side.x * k, p.pos.y, p.pos.z + side.z * k, 1, 0.1);
        }
      }
    } else if (p.kind === 'quake') {
      // spawn a rock spike every half meter along the path
      if (!p.lastSpike) p.lastSpike = p.pos.clone();
      if (p.pos.distanceTo(p.lastSpike) >= CONFIG.SPELLS.earth.spikeEvery) {
        p.lastSpike.copy(p.pos);
        rockSpike(game, p.pos.x, p.pos.z);
      }
      if (dt > 0) fx.emit('dust', p.pos.x, 0.1, p.pos.z, 2, 0.4);
    } else if (p.kind === 'gravity') {
      // spinning rings; once it's a black hole it grows and sucks particles in
      const rings = p.mesh.children.filter((c) => c.name === 'ring');
      rings.forEach((r, i) => { r.rotation.y += dt * (6 + i * 3); r.rotation.z += dt * 4; });
      const big = p.well ? 2.2 : 1;
      p.mesh.scale.lerp(new THREE.Vector3(big, big, big), 1 - Math.exp(-6 * Math.max(dt, 0.001)));
      if (dt > 0 && p.well) {
        const R = CONFIG.SPELLS.gravity.wellRadius;
        for (let i = 0; i < 4; i++) {
          const a = Math.random() * Math.PI * 2, r = R * (0.6 + Math.random() * 0.4);
          const sx = p.pos.x + Math.cos(a) * r, sz = p.pos.z + Math.sin(a) * r, sy = 0.2 + Math.random() * 1.6;
          fx.emit('gravity', sx, sy, sz, 1, 0.05, { x: (p.pos.x - sx) * 2.2, y: (p.pos.y - sy) * 2.2, z: (p.pos.z - sz) * 2.2 });
        }
      } else if (dt > 0) fx.emit('gravity', p.pos.x, p.pos.y, p.pos.z, 2, 0.3);
    }
  }
}

// One rock spike bursting out of the floor (visual only, both host and guests)
function rockSpike(game, x, z) {
  const h = 0.7 + Math.random() * 0.6;
  const m = new THREE.Mesh(new THREE.ConeGeometry(0.16 + Math.random() * 0.1, h, 5),
    new THREE.MeshStandardMaterial({ color: 0x7a5e3c, emissive: 0x2a1a08, roughness: 0.95, flatShading: true }));
  m.position.set(x + (Math.random() - 0.5) * 0.3, -h / 2, z + (Math.random() - 0.5) * 0.3);
  m.rotation.set((Math.random() - 0.5) * 0.6, Math.random() * 3, (Math.random() - 0.5) * 0.6);
  game.effects.debris(m, new THREE.Vector3(), new THREE.Vector3(), 1.1, { rise: h * 0.9, gravity: 0 });
  game.effects.emit('dust', x, 0.2, z, 4, 0.3);
}

// =============================================================================
// Network helpers — the host sends projectiles; guests mirror them.
// =============================================================================
const KIND_CODE = { fireball: 0, iceBlade: 1, bolt: 2, quake: 3, gravity: 4, wave: 5 };
const CODE_KIND = ['fireball', 'iceBlade', 'bolt', 'quake', 'gravity', 'wave'];

export function serializeMagic(game) {
  const r = (v) => Math.round(v * 100) / 100;
  return {
    p: game.projectiles.map((p) => [p.id, KIND_CODE[p.kind], r(p.pos.x), r(p.pos.y), r(p.pos.z),
      r(p.dir.x), r(p.dir.y), r(p.dir.z), p.hover ? r(p.grow ?? 1) : p.well ? 2 : 1, SPELL_KEYS.indexOf(p.element)]),
  };
}

export function applyMagicNet(game, data) {
  const seen = new Set();
  for (const [id, kc, x, y, z, dx, dy, dz, grow, el] of data.p) {
    seen.add(id);
    let p = game.projectiles.find((q) => q.id === id);
    if (!p) {
      const kind = CODE_KIND[kc];
      const element = el >= 0 ? SPELL_KEYS[el] : null;
      p = { id, kind, element, pos: new THREE.Vector3(x, y, z), dir: new THREE.Vector3(0, 0, 1), mesh: makeProjectileMesh(game.scene, kind, element) };
      game.projectiles.push(p);
    }
    p.pos.set(x, y, z);
    p.dir.set(dx, dy, dz);
    p.hover = grow < 1;
    p.well = grow === 2;            // gravity orb turned into a black hole
    p.grow = Math.min(1, grow);
    p.mesh.position.copy(p.pos);
  }
  for (const p of [...game.projectiles]) if (!seen.has(p.id)) { game.scene.remove(p.mesh); game.projectiles.splice(game.projectiles.indexOf(p), 1); }
}

export function clearMagic(game) {
  for (const p of game.projectiles) game.scene.remove(p.mesh);
  game.projectiles.length = 0;
  if (game.strikes) game.strikes.length = 0;
}
