// =============================================================================
// combat.js — sword hit detection, damage, block, parry, guard break, chill.
//
// HIT DETECTION:
//   sword = a line segment from the hilt to the tip
//   body  = a capsule (a vertical line segment with a radius)
// If the shortest distance between the two segments is smaller than the
// capsule radius (+ blade thickness), the sword touches the body.
// =============================================================================
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { startSuper, brutalStrike } from './cinematics.js';

const _v = new THREE.Vector3();

// -----------------------------------------------------------------------------
// Closest distance between segment p1-q1 and segment p2-q2.
// Classic algorithm from "Real-Time Collision Detection" (C. Ericson).
// Returns { dist, point } where point is the closest point on the FIRST segment.
// -----------------------------------------------------------------------------
export function segmentDistance(p1, q1, p2, q2) {
  const d1 = q1.clone().sub(p1), d2 = q2.clone().sub(p2), r = p1.clone().sub(p2);
  const a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(r);
  let s, t;
  if (a <= 1e-8 && e <= 1e-8) { s = t = 0; }
  else if (a <= 1e-8) { s = 0; t = THREE.MathUtils.clamp(f / e, 0, 1); }
  else {
    const c = d1.dot(r);
    if (e <= 1e-8) { t = 0; s = THREE.MathUtils.clamp(-c / a, 0, 1); }
    else {
      const b = d1.dot(d2), denom = a * e - b * b;
      s = denom !== 0 ? THREE.MathUtils.clamp((b * f - c * e) / denom, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = THREE.MathUtils.clamp(-c / a, 0, 1); }
      else if (t > 1) { t = 1; s = THREE.MathUtils.clamp((b - c) / a, 0, 1); }
    }
  }
  const c1 = p1.clone().addScaledVector(d1, s);
  const c2 = p2.clone().addScaledVector(d2, t);
  return { dist: c1.distanceTo(c2), point: c1 };
}

// Is `fromPos` inside the front cone (BLOCK_ANGLE wide) of the target?
export function isFrontal(target, fromPos) {
  const f = target.forward();
  _v.set(fromPos.x - target.pos.x, 0, fromPos.z - target.pos.z);
  if (_v.lengthSq() < 1e-6) return true;
  _v.normalize();
  const angle = THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(f.dot(_v), -1, 1)));
  return angle <= CONFIG.BLOCK_ANGLE / 2;
}

// -----------------------------------------------------------------------------
// Check every swinging sword against every enemy body. Called once per frame
// AFTER the fighters' poses were updated (so the sword is where we draw it).
// -----------------------------------------------------------------------------
export function updateSwordHits(game) {
  for (const a of game.fighters) {
    // The hitbox is switched on/off by the animation's hitboxOn/hitboxOff EVENTS
    if (!a.hitbox || !a.swordCur || (a.state !== 'attack' && a.state !== 'superOpen')) continue;
    if (game.cinematicLock && !game.cinematicLock.has(a)) continue;
    // kicks hit with the foot (knee -> toe), everything else with the blade
    const def = a.atk();
    if (def?.wave) continue;            // the Blade Wave hits with its projectile, not the sword
    const limb = a.state === 'attack' && def?.limb;
    // which blades can hit: a foot (kicks), the off-hand dagger, both daggers, or the sword
    const segs = limb ? [[a.limbPrev, a.limbCur]]
      : def?.blade === 'left' && a.offCur ? [[a.offPrev, a.offCur]]
      : def?.blade === 'both' && a.offCur ? [[a.swordPrev, a.swordCur], [a.offPrev, a.offCur]]
      : [[a.swordPrev, a.swordCur]];
    if (!segs[0][0] || !segs[0][1]) continue;
    if (!limb) checkClash(game, a);
    if (!a.hitbox) continue; // a clash just stopped this swing
    for (const t of game.fighters) {
      if (t === a || t.team === a.team || !t.alive) continue; // no friendly fire
      if (a.hitSet.has(t.id)) continue;                     // each swing hits a target only once
      if (t.invulnerable) continue;                         // dodge i-frames, getting up…
      const cap = t.capsule();
      const reach = cap.r + (limb ? 0.09 : CONFIG.SWORD_RADIUS * (a.weapon === 'greatsword' ? 1.6 : 1));
      // The blade moved since last frame; test a few in-between positions so a
      // fast swing can't "skip over" a body.
      let hitPoint = null;
      for (const [prev, cur] of segs) {
        for (let i = 0; i <= 4 && !hitPoint; i++) {
          const k = i / 4;
          const hilt = prev.hilt.clone().lerp(cur.hilt, k);
          const tip = prev.tip.clone().lerp(cur.tip, k);
          const r = segmentDistance(hilt, tip, cap.a, cap.b);
          if (r.dist < reach) hitPoint = r.point;
        }
      }
      if (hitPoint) {
        a.hitSet.add(t.id);
        if (a.state === 'superOpen') superOpenerHit(game, a, t, hitPoint);
        else meleeHit(game, a, t, hitPoint);
        if (a.state !== 'attack') break; // parried (or a super started) — stop this swing
      }
    }
  }
}

// BLADE CLASH: two sword swings meet in mid-air -> both bounce back.
function checkClash(game, a) {
  for (const b of game.fighters) {
    if (b === a || b.team === a.team || !b.hitbox || b.state !== 'attack' || !b.swordCur) continue;
    if (b.atk()?.limb || a.hitSet.has('clash' + b.id)) continue;
    const r = segmentDistance(a.swordCur.hilt, a.swordCur.tip, b.swordCur.hilt, b.swordCur.tip);
    if (r.dist > 0.14) continue;
    a.hitSet.add('clash' + b.id);
    b.hitSet.add('clash' + a.id);
    for (const [x, y] of [[a, b], [b, a]]) {
      x.setState('clash');
      x.buffered = null;
      pushBack(x, y.pos, CONFIG.CLASH.push);
    }
    game.fx('clash', { id: a.id, by: b.id, x: r.point.x, y: r.point.y, z: r.point.z });
    game.hitStop(CONFIG.HIT_STOPS.heavy);
    return;
  }
}

// GRAB connected: start the throw (attacker carries the victim, then slams)
export function startThrow(game, a, v) {
  a.setState('throw');
  a.throwVictim = v;
  a.slammed = false;
  v.setState('thrown');
  v.thrownBy = a;
  v.buffered = null;
  v.kb.set(0, 0, 0);
  game.fx('grab', { id: v.id, by: a.id, x: v.pos.x, y: 1.2, z: v.pos.z });
}

// Where on the body did the sword land? -> picks the reaction clip
function hitDirection(target, point) {
  const local = point.y - target.pos.y;
  if (local > 1.45) return 'head';
  const r = { x: -Math.cos(target.yaw), z: Math.sin(target.yaw) };    // target's right
  const side = (point.x - target.pos.x) * r.x + (point.z - target.pos.z) * r.z;
  if (side > 0.2) return 'right';
  if (side < -0.2) return 'left';
  return 'body';
}

// The point where two blades meet (for clash sparks)
function bladeContact(a, b, fallback) {
  if (!a.swordCur || !b.swordCur) return fallback;
  const r = segmentDistance(b.swordCur.hilt, b.swordCur.tip, a.swordCur.hilt, a.swordCur.tip);
  return r.dist < 0.6 ? r.point : fallback;
}

// -----------------------------------------------------------------------------
// A sword connected. Decide: parried? blocked? or a clean hit?
// -----------------------------------------------------------------------------
export function meleeHit(game, attacker, target, point) {
  const def = attacker.atk();
  game.training?.onAttackResult(attacker, target, def);
  const frontal = isFrontal(target, attacker.pos);
  const level = attacker.attackLevel ?? 1;
  const unblockable = def.unblockable || level >= 3;      // a max-charge heavy can't be blocked
  // DOWNWARD STAB: only hits enemies lying on the floor, once per knockdown
  if (def.otg) {
    const K = CONFIG.KNOCKDOWN;
    if (target.state !== 'knockdown' || target.otgHit || target.stateTime < K.air - 0.05) return;
    target.otgHit = true;
    target.hitReaction = 'body';
    game.fx('hit', { id: target.id, by: attacker.id, x: point.x, y: point.y, z: point.z, heavy: true, dmg: def.damage, color: attacker.color });
    dealDamage(game, target, def.damage, { source: attacker, from: attacker.pos, noReact: true });
    game.fx('popup', { id: target.id, text: 'DOWN STAB', color: '#ffaa66', small: true });
    game.hitStop(hitStopFor(def.damage));
    game.training?.setResult(attacker, 'HIT');
    return;
  }

  // ---- PARRY: both swords clash; the attacker's arm is knocked back over the
  //      head and they stand DAZED for 1.5 s. Their next hit taken does extra.
  //      (Low sweeps can't be parried or blocked.)
  if (target.state === 'parry' && frontal && !unblockable) {
    target.parried = true;
    target.riposteUntil = (game.time ?? 0) + CONFIG.RIPOSTE_WINDOW;   // attack now = RIPOSTE
    stun(attacker, CONFIG.PARRY_STUN);
    attacker.dazed = true;
    attacker.punished = true;
    if (game.settings.slowmo) game.slowMo(CONFIG.PARRY_SLOWMO_TIME, CONFIG.PARRY_SLOWMO_SCALE);
    const c = bladeContact(attacker, target, point);
    game.fx('parry', { id: target.id, by: attacker.id, x: c.x, y: c.y, z: c.z });
    game.training?.setResult(attacker, 'PARRIED');
    return;
  }

  // ---- BLOCK: 20% damage, costs stamina, slide back 0.3 m, may break the guard
  if (target.state === 'block' && frontal && !unblockable) {
    // kicks are GUARD BREAKERS: blocking them costs much more stamina
    target.useStamina(def.damage * CONFIG.BLOCK_STAMINA_FACTOR * (def.guardBreak ?? 1));
    if (def.guardBreak) pushBack(target, attacker.pos, 1.0);
    const c = bladeContact(attacker, target, point);
    game.fx('block', { id: target.id, by: attacker.id, x: c.x, y: c.y, z: c.z });
    dealDamage(game, target, def.damage * CONFIG.BLOCK_DAMAGE_FACTOR, { source: attacker, noReact: true });
    pushBack(target, attacker.pos, CONFIG.BLOCK_SLIDE);
    game.hitStop(hitStopFor(def.damage) * 0.67);   // blocked hits freeze less
    game.training?.setResult(attacker, 'BLOCKED');
    if (target.alive && target.stamina <= 0) guardBreak(game, target);
    return;
  }

  // ---- CLEAN HIT
  let dmg = def.damage * (CONFIG.HEAVY_LEVEL_MULT[level] ?? 1);
  // SHADOW STEP backstab: the first hit from behind right after the teleport
  if ((attacker.backstabUntil ?? 0) > (game.time ?? 0) && !frontal) {
    dmg *= CONFIG.SPELLS.shadow.backstab;
    attacker.backstabUntil = 0;
    game.fx('popup', { id: target.id, text: 'BACKSTAB!', color: '#bb88ff' });
  }
  if (attacker.enchantTime > 0 && attacker.spell === 'earth') dmg *= 1.25;   // Stone blade hits harder
  let brutal = false;
  if (level >= 3 && (target.state === 'block' || target.state === 'parry') && frontal) {
    guardBreak(game, target);                                       // max charge smashes through guards
  }
  if (def.brutal && target.state === 'stunned' && target.punished) {
    dmg *= CONFIG.BRUTAL.MULT;               // BRUTAL STRIKE!
    brutal = true;
    target.punished = false;
  } else if (target.punished) { dmg *= CONFIG.PARRY_PUNISH_MULT; target.punished = false; }
  // COUNTER HIT: caught them while they were winding up their own attack
  const counter = target.state === 'attack' && target.attackPhase === 'startup';
  if (counter) {
    dmg *= CONFIG.COUNTER.mult;
    game.fx('counter', { id: target.id, by: attacker.id });
  }
  game.training?.setResult(attacker, brutal ? 'BRUTAL' : counter ? 'COUNTER HIT' : attacker.attack === 'riposte' ? 'RIPOSTE' : 'HIT');
  if (attacker.attack === 'riposte') game.fx('riposte', { id: target.id, by: attacker.id, x: point.x, y: point.y, z: point.z });
  if (def.iai) game.fx('iaiHit', { id: target.id, by: attacker.id, x: point.x, y: point.y, z: point.z });

  const heavy = def.hitStop !== 'light' || level > 1;
  const wasReeling = target.state === 'stagger' || target.state === 'hitReact';
  // the attack TYPE picks the reaction (overhead crumple, gut-punch fold, leg buckle,
  // spun around); otherwise it depends on where the blade landed
  target.hitReaction = def.hitType ?? hitDirection(target, point);
  game.fx('hit', { id: target.id, by: attacker.id, x: point.x, y: point.y, z: point.z, heavy, dmg, color: attacker.color });
  if (brutal) brutalStrike(game, attacker, target, point);

  // How does the target react? light3 (combo ender) launches; heavy staggers
  // (or launches if they were already reeling); lights just flinch.
  const launch = def.launches || (def.staggers && wasReeling) || brutal || (level >= 3 && !def.launcher);
  // in the AIR: launchers send them up, air hits keep them up, slams bring them down
  let reaction = launch ? 'launch' : def.staggers || (def.slam && target.state !== 'juggle') ? 'stagger' : 'flinch';
  if (def.launcher) reaction = 'juggle';
  else if (target.state === 'juggle') reaction = def.slam ? 'slam' : 'pop';
  dealDamage(game, target, dmg, {
    source: attacker, from: attacker.pos,
    react: def.hitReact,
    knockback: launch || reaction !== 'flinch' ? 0 : def.knockback,
    reaction,
  });
  if (attacker.enchantTime > 0) {
    game.fx('enchantHit', { id: target.id, by: attacker.id, spell: attacker.spell, x: point.x, y: point.y, z: point.z });
    if (target.alive) enchantEffect(game, attacker, target, dmg);
  }
  // HIT-STOP grows with damage; both fighters freeze, the victim vibrates
  const stop = Math.max(CONFIG.HIT_STOPS[def.hitStop] ?? CONFIG.HIT_STOP, hitStopFor(dmg)) + (counter ? CONFIG.COUNTER.hitStop : 0);
  game.hitStop(Math.min(CONFIG.HIT_STOP_MAX, stop));
  target.vibrate = Math.min(CONFIG.HIT_STOP_MAX, stop);
}

// Smash Bros-style hit-stop: (damage x 0.65 + 6) frames, scaled for this game
export function hitStopFor(damage) {
  return Math.min(CONFIG.HIT_STOP_MAX, ((damage * 0.65 + 6) / 60) * CONFIG.HIT_STOP_SCALE);
}

// The super move's opening thrust connected (blocked = no super)
function superOpenerHit(game, attacker, target, point) {
  if ((target.state === 'block' || target.state === 'parry') && isFrontal(target, attacker.pos)) {
    game.fx('block', { id: target.id, by: attacker.id, x: point.x, y: point.y, z: point.z });
    pushBack(target, attacker.pos, 0.8);
    attacker.hitbox = false;
    return;
  }
  if (['dead', 'erased', 'finishMe', 'finisherVictim', 'superVictim'].includes(target.state)) return;
  startSuper(game, attacker, target);
}

// -----------------------------------------------------------------------------
// Lower HP, show the number, apply knockback / flinch, handle death.
// opts: { source, dot, noReact, react, knockback (meters), from (position) }
// -----------------------------------------------------------------------------
export function dealDamage(game, target, amount, opts = {}) {
  if (!target.alive || amount <= 0) return;
  if (target.state === 'finishMe' || target.state === 'finisherVictim') return; // already beaten
  // ARCANE BARRIER soaks up damage first
  if (target.shieldHp > 0 && !opts.dot) {
    const soak = Math.min(target.shieldHp, amount);
    target.shieldHp -= soak;
    amount -= soak;
    game.fx(target.shieldHp <= 0 ? 'shieldBreak' : 'shieldHit', { id: target.id });
    if (target.shieldHp <= 0) target.shieldTime = 0;
    if (amount <= 0.05) return;                 // fully absorbed: no flinch either
  }
  // COMBO COUNTER: hits in quick succession on the same target
  const src = opts.source;
  let scale = 1;
  if (src && src !== target && !opts.dot) {
    const now = game.time ?? 0;
    src.combo = src.comboTarget === target && now - (src.comboLast ?? -9) < CONFIG.COMBO_GAP ? (src.combo ?? 0) + 1 : 1;
    src.comboTarget = target;
    src.comboLast = now;
    // DAMAGE SCALING: later hits of a long combo do less
    const S = CONFIG.COMBO_SCALING;
    if (src.combo >= S.start && !opts.noScale) scale = Math.max(S.min, 1 - S.per * (src.combo - S.start + 1));
    amount *= scale;
  }
  amount = Math.round(amount * 10) / 10;
  target.hp = Math.max(0, target.hp - amount);
  game.fx('dmg', { id: target.id, amount, color: opts.dot ? '#ff9944' : '#ffffff' });
  if (src && src !== target && !opts.dot) {
    src.comboDamage = (src.combo === 1 ? 0 : src.comboDamage ?? 0) + amount;
    if (src.combo >= 2) game.fx('combo', { by: src.id, n: src.combo, scale: Math.round(scale * 100), total: Math.round(src.comboDamage) });
    game.training?.onDamage(src, target, amount);
  }

  // SUPER METER: dealing and taking damage both fill it
  const S = CONFIG.SUPER;
  target.meter = Math.min(S.MAX, (target.meter ?? 0) + amount * S.GAIN_TAKEN);
  if (opts.source && opts.source !== target) opts.source.meter = Math.min(S.MAX, (opts.source.meter ?? 0) + amount * S.GAIN_DEALT);

  if (opts.from) {
    // remember where the hit came from (flinch direction, ragdoll direction)
    target.lastHitDir.set(target.pos.x - opts.from.x, 0, target.pos.z - opts.from.z);
    if (target.lastHitDir.lengthSq() < 1e-6) target.lastHitDir.copy(target.forward()).negate();
    target.lastHitDir.normalize();
  }
  if (target.hp <= 0 && game.training) game.training.onKO(target);
  if (target.hp <= 0) { target.die(game); return; }
  if (opts.dot || opts.noReact) return;

  // ---- AIR JUGGLES
  if (opts.reaction === 'juggle') { juggle(game, target, opts.from); return; }
  if (target.state === 'juggle') {
    if (opts.reaction === 'slam' || target.juggleCount >= CONFIG.AIR.maxJuggle) {
      target.airVel = -CONFIG.AIR.slam;                 // smashed back down to the floor
      target.slamDown = true;
    } else juggle(game, target, opts.from);            // any other hit keeps them up a little
    return;
  }
  if (opts.reaction === 'launch') {
    // LAUNCH: knocked off your feet -> fall -> bounce -> get up
    if (opts.from) pushBack(target, opts.from, 2.2);
    knockdown(game, target);
    return;
  }
  if (opts.reaction === 'stagger' && canBeInterrupted(target)) {
    if (opts.from) pushBack(target, opts.from, CONFIG.STAGGER_DISTANCE);
    target.setState('stagger');
    target.buffered = null;
    return;
  }
  if (opts.knockback && opts.from) pushBack(target, opts.from, opts.knockback);
  flinch(target, opts.react ?? CONFIG.HIT_REACT_TIME, opts.from);
}

function canBeInterrupted(target) {
  const s = target.state;
  if (['stunned', 'frozen', 'dead', 'erased', 'fallen', 'knockdown', 'juggle', 'super', 'superVictim', 'finishMe', 'finisherAct', 'finisherVictim', 'throw', 'thrown'].includes(s)) return false;
  if (s === 'attack' && target.atk?.()?.armor) return false;        // greatsword ARMOR: only flinches
  if (s === 'attack' && (target.airY ?? 0) > 0.05) return false;    // mid-air attacks keep going
  if (s === 'attack' && target.attackPhase !== 'startup') return false;
  if (s === 'superOpen' && target.stateTime > CONFIG.SUPER.OPENER.startup) return false;
  if (s === 'cast' && target.castDone) return false;
  return true;
}

// Interrupt the target with a hit reaction — unless it can't be interrupted.
// "Getting hit during startup cancels the attack" — but once the swing is
// active (or in recovery) the attacker keeps going and only FLINCHES (an
// additive animation layer on top of the swing).
export function flinch(target, time, from = null) {
  if (!canBeInterrupted(target)) {
    if (target.alive) target.addFlinch?.(from);
    return;
  }
  target.setState('hitReact');
  target.hitReactTime = time;
  target.buffered = null;
}

// LAUNCH into the air, or keep an airborne enemy up. Each extra hit keeps
// them up a little less, so juggles can't go on forever.
export function juggle(game, target, from = null) {
  if (!target.alive || ['frozen', 'finishMe', 'finisherVictim', 'superVictim', 'thrown', 'throw', 'super'].includes(target.state)) return;
  const A = CONFIG.AIR;
  if (target.state !== 'juggle') {
    target.setState('juggle');
    target.buffered = null;
    target.airVel = A.launch;
    target.airY = Math.max(target.airY, 0.05);
    target.juggleCount = 0;
    target.slamDown = false;
    target.kb.set(0, 0, 0);
    if (from) pushBack(target, from, 0.4);
    game.fx('launch', { id: target.id, x: target.pos.x, z: target.pos.z });
  } else {
    target.juggleCount++;
    target.airVel = Math.max(target.airVel, A.pop * Math.pow(A.popDecay, target.juggleCount));
  }
}

// ENCHANTED BLADE: what your magic element adds to each clean sword hit
export function enchantEffect(game, a, t, dmg) {
  switch (a.spell) {
    case 'fireball': t.burnTime = Math.max(t.burnTime, 2); t.burnSource = a; break;
    case 'ice': applyChill(game, t); break;
    case 'lightning':
      if (canBeInterrupted(t)) stun(t, 0.3);
      game.fx('zap', { x: t.pos.x, y: 1.2 + (t.airY ?? 0), z: t.pos.z });
      break;
    case 'wind': pushBack(t, a.pos, 1.5); break;
    case 'shadow': a.hp = Math.min(a.maxHp, a.hp + dmg * 0.3); break;            // life steal
    case 'heal': a.hp = Math.min(a.maxHp, a.hp + dmg * 0.25); break;
    case 'gravity': pushBack(t, a.pos, -0.8); break;                            // pulled toward you
    case 'shield': a.shieldHp = Math.min(24, a.shieldHp + 2); a.shieldTime = Math.max(a.shieldTime, 3); break;
  }
}

// Slide the target away from `from` so that it travels about `meters`.
// (With friction f, a start speed v slides v/f meters, so v = meters * f.)
export function pushBack(target, from, meters) {
  const dir = new THREE.Vector3(target.pos.x - from.x, 0, target.pos.z - from.z);
  if (dir.lengthSq() < 1e-6) dir.copy(target.forward()).multiplyScalar(-1);
  dir.normalize();
  target.kb.addScaledVector(dir, meters * CONFIG.KNOCKBACK_FRICTION);
  if (meters > 1) target.knockedTime = 0.6;
}

export function stun(target, time) {
  if (!target.alive) return;
  target.setState('stunned');
  target.stunTime = Math.max(target.stunTime, time);
  target.buffered = null;
}

// Knocked flat on your back (big wind blasts). Helpless until you get up.
export function knockdown(game, target) {
  if (!target.alive || ['frozen', 'finishMe', 'finisherVictim', 'superVictim'].includes(target.state)) return;
  target.setState('knockdown');
  target.buffered = null;
}

export function guardBreak(game, target) {
  stun(target, CONFIG.GUARD_BREAK_STUN);
  game.fx('guardBreak', { id: target.id });
}

export function applyChill(game, target) {
  const ice = CONFIG.SPELLS.ice;
  target.chillTime = ice.chillTime;
  target.chillStacks++;
  // After a freeze you can't be frozen again for a few seconds (no freeze-locks)
  if (target.chillStacks >= ice.hitsToFreeze && target.freezeImmune <= 0) {
    target.chillStacks = 0;
    target.setState('frozen');
    target.freezeTime = ice.freezeTime;
    target.freezeImmune = ice.freezeTime + CONFIG.FREEZE_IMMUNITY;
    target.buffered = null;
    game.fx('freeze', { id: target.id });
  }
}
