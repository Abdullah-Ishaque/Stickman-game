// =============================================================================
// cinematics.js — the big dramatic moments:
//
//   SUPER MOVE    – meter full + V: a lunging thrust. If it connects, both
//                   fighters are locked into a slow-motion 4-hit sequence with
//                   its own camera shots (one version per theme: fire/ice/lightning).
//   BRUTAL STRIKE – a heavy attack on a parried (dazed) enemy: x1.8 damage,
//                   slow motion and an x-ray view of the victim's bones.
//   FINISHERS     – at the end of the match the loser stands dazed ("FINISH
//                   THEM"). Type S, W, S + Left click (or ↓ → ↓ + click) up close
//                   to trigger a cinematic finisher. No gore: the stickman burns to
//                   ash, shatters like ice, or scatters into glowing lines.
//
// The GAME LOGIC parts run on the host (offline or the player hosting online).
// The VISUAL parts run in handleCinematicFx() on every computer.
// =============================================================================
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { dealDamage, knockdown, pushBack } from './combat.js';
import { audio } from './audio.js';
import { yawTo } from './fighter.js';
import { BONE_LINKS } from './skeleton.js';

// Put the victim right in front of the attacker, facing each other.
function lineUp(attacker, victim, dist) {
  const f = attacker.forward();
  victim.pos.copy(attacker.pos).addScaledVector(f, dist);
  victim.yaw = yawTo(victim.pos, attacker.pos);
  victim.kb.set(0, 0, 0);
  attacker.kb.set(0, 0, 0);
}

// =============================================================================
// SUPER MOVE (host)
// =============================================================================
export function startSuper(game, attacker, victim) {
  attacker.meter = 0;
  attacker.setState('super');
  attacker.superVictimId = victim.id;
  victim.setState('superVictim');
  victim.superSpell = attacker.theme;          // the victim reacts on this power's beats
  victim.buffered = null;
  lineUp(attacker, victim, 1.6);
  game.cinematicLock = new Set([attacker, victim]);
  if (game.settings.slowmo) game.slowMo(CONFIG.SUPER.MOVES[attacker.theme].duration, CONFIG.SUPER.SLOWMO);
  game.fx('superStart', { id: attacker.id, victim: victim.id, theme: attacker.theme });
}

// 0.12 s before each blow: projectiles start flying, Shadow teleports
export function superPre(game, attacker, index) {
  const v = game.getFighter(attacker.superVictimId);
  if (!v) return;
  if (attacker.theme === 'shadow') {
    // appear on a different side of the enemy for every slash: right, left, behind, front
    const ang = [Math.PI / 2, -Math.PI / 2, Math.PI, 0][index];
    const f = v.forward();
    const dir = new THREE.Vector3(f.x * Math.cos(ang) - f.z * Math.sin(ang), 0, f.x * Math.sin(ang) + f.z * Math.cos(ang));
    game.fx('shadow', { id: attacker.id, x: attacker.pos.x, z: attacker.pos.z });
    attacker.pos.copy(v.pos).addScaledVector(dir, 1.3);
    attacker.yaw = yawTo(attacker.pos, v.pos);
    game.fx('shadow', { id: attacker.id, x: attacker.pos.x, z: attacker.pos.z, arrive: true });
  }
  const hand = attacker.skel.worldPos(attacker.theme === 'fireball' && index === 1 ? 'rHand' : 'lHand');
  game.fx('superPre', { spell: attacker.theme, i: index, id: v.id, by: attacker.id, ax: hand.x, ay: hand.y, az: hand.z });
}

export function superHit(game, attacker, index) {
  const h = CONFIG.SUPER.HITS[index];
  const v = game.getFighter(attacker.superVictimId);
  if (!v || !h) return;
  const spell = attacker.theme;
  const color = CONFIG.SPELLS[spell].color;
  const last = index === CONFIG.SUPER.HITS.length - 1;
  const at = v.chestPos();
  game.fx('hit', { id: v.id, by: attacker.id, x: at.x, y: at.y, z: at.z, heavy: true, color, dmg: h.damage });
  if (last) {
    // power bonuses on the finale
    if (spell === 'heal') attacker.hp = Math.min(attacker.maxHp, attacker.hp + 15);          // holy light heals you
    if (spell === 'shield') { attacker.shieldHp = 14; attacker.shieldTime = 5; }             // arcane armor protects you
    if (spell === 'fireball') { v.burnTime = 3; v.burnSource = attacker; }
    if (spell === 'ice') { v.chillTime = 3; v.chillStacks = 2; }
  }
  const hand = attacker.skel.worldPos('lHand');
  game.fx('superStep', { spell, i: index, last, id: v.id, by: attacker.id, x: v.pos.x, z: v.pos.z, ax: hand.x, ay: hand.y, az: hand.z });
  game.hitStop(last ? CONFIG.HIT_STOPS.finisher : CONFIG.HIT_STOPS.heavy);
  dealDamage(game, v, h.damage, { source: attacker, noReact: true, from: attacker.pos });
  if (last) endSuper(game, attacker, v);
}

export function endSuper(game, attacker, v) {
  game.cinematicLock = null;
  if (v && v.state === 'superVictim') {
    v.setState('idle');
    // wind blows them far away, gravity keeps them close
    pushBack(v, attacker.pos, attacker.theme === 'wind' ? 5 : attacker.theme === 'gravity' ? 0.6 : 2.5);
    knockdown(game, v);
  }
  game.fx('superEnd', { id: attacker.id, victim: v?.id });
}

// =============================================================================
// BRUTAL STRIKE (host) — called from combat when a heavy hits a dazed enemy
// =============================================================================
export function brutalStrike(game, attacker, target, point) {
  const B = CONFIG.BRUTAL;
  if (game.settings.slowmo) game.slowMo(B.SLOWMO_TIME, B.SLOWMO_SCALE);
  game.fx('brutal', { id: target.id, by: attacker.id, x: point.x, y: point.y, z: point.z });
}

// =============================================================================
// FINISHERS (host)
// =============================================================================
// One finisher per magic power: [time (s), event name]. The LAST event of each
// erases the beaten stickman (no gore — ash, crystals, light, wind…).
const FINISHER_SCRIPT = {
  fireball: [[0.7, 'finIgnite'], [2.2, 'finAsh']],                                   // burned to ash
  ice: [[0.45, 'finFreeze'], [1.9, 'finShatter']],                                   // frozen, then shattered
  lightning: [[0.6, 'finBolt'], [1.0, 'finBolt'], [1.3, 'finBolt'], [1.55, 'finBolt'], [1.9, 'finScatter']], // struck to pieces
  wind: [[0.5, 'finTornado'], [2.3, 'finWindAway']],                                 // lifted by a tornado, blown away
  earth: [[0.5, 'finCage'], [1.9, 'finCrumble']],                                    // entombed in rock, crumbles
  shadow: [[0.4, 'finPool'], [0.6, 'finSink'], [2.2, 'finVanish']],                  // sinks into a pool of shadow
  heal: [[0.5, 'finBeam'], [0.6, 'finAscend'], [2.3, 'finPurify']],                  // rises into a pillar of light
  gravity: [[0.5, 'finHole'], [0.7, 'finCrushIn'], [2.1, 'finImplode']],             // swallowed by a black hole
  shield: [[0.5, 'finPrison'], [1.9, 'finPrisonShatter']],                          // sealed in an arcane prison
};
const ERASE = new Set(['finAsh', 'finShatter', 'finScatter', 'finWindAway', 'finCrumble', 'finVanish', 'finPurify', 'finImplode', 'finPrisonShatter']);

export function startFinisher(game, performer, victim) {
  performer.setState('finisherAct');
  victim.setState('finisherVictim');
  lineUp(performer, victim, 1.8);
  performer.yaw = yawTo(performer.pos, victim.pos);
  game.phase = 'finisher';
  game.phaseTime = CONFIG.FINISHER.DURATION;
  game.finisher = { type: performer.theme, performer, victim, t: 0, next: 0 };
  game.fx('finisherStart', { type: performer.theme, id: victim.id, by: performer.id });
}

export function updateFinisher(game, dt) {
  const F = game.finisher;
  if (!F) return;
  F.t += dt;
  const script = FINISHER_SCRIPT[F.type] ?? FINISHER_SCRIPT.fireball;
  while (F.next < script.length && F.t >= script[F.next][0]) {
    const ev = script[F.next++][1];
    const v = F.victim;
    if (ev === 'finIgnite') v.burnTime = 3;
    if (ev === 'finFreeze') { v.setState('frozen'); v.freezeTime = 99; }
    if (ERASE.has(ev)) { v.setState('erased'); v.hp = 0; v.burnTime = 0; }
    game.fx(ev, { id: v.id, by: F.performer.id, x: v.pos.x, z: v.pos.z });
  }
  if (F.t >= CONFIG.FINISHER.DURATION) {
    F.performer.setState('idle');
    game.finisher = null;
    game.cinematicLock = null;
    game.fx('finisherEnd', {});
    game.phase = 'fight';
    game.checkRoundEnd();
  }
}

// =============================================================================
// VISUALS — run on every computer when the host sends these events
// =============================================================================
export function handleCinematicFx(game, name, d) {
  const fx = game.effects;
  const f = d.id != null ? game.getFighter(d.id) : null;
  const by = d.by != null ? game.getFighter(d.by) : null;
  switch (name) {
    case 'superStart': {
      const a = game.getFighter(d.id), v = game.getFighter(d.victim);
      game.ui?.setCinematic(true);
      game.ui?.flashBanner(CONFIG.SPELLS[d.theme]?.superName?.toUpperCase() ?? 'SUPER!', 1.6);
      audio.play('charge', a?.pos);
      if (a && v) game.director.play(CONFIG.CAMERA.SUPER, { attacker: a, victim: v }, () => game.ui?.setCinematic(false));
      if (a) fx.ring(a.pos.x, 1.2, a.pos.z, CONFIG.SPELLS[d.theme]?.color ?? a.color, 3, 0.5, true);
      return true;
    }
    case 'superEnd': {
      game.director.stop();
      game.ui?.setCinematic(false);
      // bring a lifted / frozen victim back to normal
      const v = d.victim != null ? game.getFighter(d.victim) : null;
      if (v) {
        v.fxFrozen = false;
        const y0 = v.fxOffset.y;
        animate(game, 0.2, (k) => { v.fxOffset.y = y0 * (1 - k); if (k >= 1) v.fxOffset.spin = 0; });
      }
      return true;
    }
    case 'superPre':
      superPreFx(game, d, f, by);
      return true;
    case 'superStep':
      superStepFx(game, d, f, by);
      if (d.last) { superBurst(game, { ...d, theme: d.spell }, f, by); game.shake(0.6); game.ui?.impactFrame(0.08); }
      else game.shake(0.3);
      return true;

    case 'brutal': {
      if (f) f.xrayTime = CONFIG.BRUTAL.XRAY_TIME;
      fx.burstLines(d.x, d.y, d.z, 0xffffff, 30, 2);
      fx.flash(d.x, d.y, d.z, 0xffffff, 60, 0.3);
      audio.play('guardBreak', d);
      audio.play('hit', d);
      game.ui?.flashBanner('BRUTAL STRIKE!', 1.4);
      game.ui?.edgeFlash();
      game.shake(0.7);
      if (f && by && !game.director.cinematic) {
        const B = CONFIG.CAMERA.BRUTAL;
        game.director.play([{ duration: B.duration, focus: 'victim', angleFrom: B.angle, angleTo: B.angle + 15, dist: B.dist, height: B.height, fov: B.fov }],
          { attacker: by, victim: f });
      }
      return true;
    }

    case 'finishThem':
      audio.play('defeat', null);
      return true;
    case 'finisherStart':
      game.ui?.setCinematic(true);
      game.ui?.flashBanner(CONFIG.SPELLS[d.type]?.finisherName?.toUpperCase() ?? 'FINISHER', 2.2);
      if (f) f.fxFloat = ['wind', 'heal', 'gravity'].includes(d.type);
      if (f && by) game.director.play(CONFIG.CAMERA.FINISHER, { attacker: by, victim: f });
      audio.play('charge', f?.pos);
      return true;
    case 'finisherEnd':
      game.director.stop();
      game.ui?.setCinematic(false);
      return true;
    case 'finIgnite':
      if (f) { fx.emit('fire', f.pos.x, 1, f.pos.z, 80, 0.8, { x: 0, y: 2, z: 0 }); audio.play('fireball', d); }
      return true;
    case 'finAsh': // the stickman crumbles into drifting ash
      if (f) {
        for (const p of bodyPoints(f)) {
          fx.emit('ash', p.x, p.y, p.z, 14, 0.15);
          fx.emit('ember', p.x, p.y, p.z, 4, 0.15);
        }
        audio.play('explode', d);
        game.shake(0.3);
      }
      return true;
    case 'finFreeze':
      if (f) { fx.emit('iceBurst', f.pos.x, 1, f.pos.z, 60, 0.8); audio.play('freeze', d); }
      return true;
    case 'finShatter': // frozen stickman breaks into crystal pieces
      if (f) {
        shatterCrystals(game, f);
        audio.play('shatter', d); audio.play('explode', d);
        game.shake(0.5);
        game.ui?.impactFrame(0.08);
      }
      return true;
    case 'finBolt':
      if (f) {
        fx.bolt(f.pos.x, f.pos.z);
        fx.emit('electric', f.pos.x, 1.2, f.pos.z, 40, 0.5);
        fx.flash(f.pos.x, 4, f.pos.z, 0xccbbff, 60, 0.2);
        f.flash = 0.15;
        audio.play('thunder', d);
        game.shake(0.25);
      }
      return true;
    case 'finScatter': // the stick pieces fly apart as glowing lines
      if (f) {
        scatterLines(game, f);
        audio.play('zap', d); audio.play('explode', d);
        game.shake(0.5);
        game.ui?.impactFrame(0.08);
      }
      return true;

    // ---- WIND: a tornado lifts and spins the victim, then blows them apart
    case 'finTornado':
      if (f) {
        audio.play('wind', d);
        animate(game, 1.8, (k, dt) => {
          f.fxOffset.y = 3.2 * k * k;
          f.fxOffset.spin += dt * (4 + 18 * k);
          for (let i = 0; i < 4; i++) {
            const a = Math.random() * Math.PI * 2, r = 0.5 + Math.random() * (0.6 + k);
            fx.emit('wind', f.pos.x + Math.cos(a) * r, Math.random() * (1 + f.fxOffset.y + 1.5), f.pos.z + Math.sin(a) * r, 1, 0.1,
              { x: -Math.sin(a) * 6, y: 3, z: Math.cos(a) * 6 });
          }
          if (Math.random() < dt * 4) fx.windSlash(f.pos.x, f.pos.z, Math.random() * 6.28, 0.5);
        });
      }
      return true;
    case 'finWindAway':
      if (f) {
        scatterLines(game, f, 0xaaffee);
        fx.emit('wind', f.pos.x, f.fxOffset.y + 1, f.pos.z, 80, 1);
        audio.play('wind', d); audio.play('explode', d);
        game.shake(0.4);
      }
      return true;

    // ---- EARTH: rock spikes close around the victim like a tomb, then it crumbles
    case 'finCage':
      if (f) {
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2, h = 2.2 + Math.random() * 0.6;
          const spike = new THREE.Mesh(new THREE.ConeGeometry(0.22, h, 5), rockMat());
          spike.position.set(f.pos.x + Math.cos(a) * 0.6, -h / 2, f.pos.z + Math.sin(a) * 0.6);
          spike.rotation.set(-Math.sin(a) * 0.35, 0, Math.cos(a) * 0.35);   // lean in over the victim
          fx.debris(spike, new THREE.Vector3(), new THREE.Vector3(), 1.6, { rise: h * 0.95, gravity: 0 });
        }
        fx.ring(f.pos.x, 0.06, f.pos.z, 0xc8a060, 2.5, 0.4);
        fx.emit('dust', f.pos.x, 0.2, f.pos.z, 40, 1);
        audio.play('rumble', d);
        game.shake(0.4);
      }
      return true;
    case 'finCrumble':
      if (f) {
        for (const p of bodyPoints(f)) {
          if (Math.random() < 0.4) continue;
          const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.07 + Math.random() * 0.1, 0), rockMat());
          m.position.copy(p);
          const v = new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 3, (Math.random() - 0.5) * 3);
          fx.debris(m, v, new THREE.Vector3().randomDirection().multiplyScalar(6), 3, { gravity: 12, bounce: 0.3 });
        }
        fx.emit('dust', f.pos.x, 1, f.pos.z, 70, 0.8);
        fx.decal(f.pos.x, f.pos.z, 0x0b0907, 1.4, 8, 0.7);
        audio.play('rumble', d); audio.play('explode', d);
        game.shake(0.5);
        game.ui?.impactFrame(0.08);
      }
      return true;

    // ---- SHADOW: a pool of darkness opens and swallows the victim
    case 'finPool':
      if (f) {
        fx.decal(f.pos.x, f.pos.z, 0x000000, 1.6, 4, 0.95);
        fx.ring(f.pos.x, 0.05, f.pos.z, 0x9955ff, 1.8, 0.5);
        audio.play('shadowOut', d);
      }
      return true;
    case 'finSink':
      if (f) animate(game, 1.6, (k, dt) => {
        f.fxOffset.y = -2.2 * k * k;
        if (Math.random() < dt * 40) fx.emit('shadow', f.pos.x + (Math.random() - 0.5) * 1.4, 0.1, f.pos.z + (Math.random() - 0.5) * 1.4, 1, 0.1, { x: 0, y: 2, z: 0 });
        if (Math.random() < dt * 6) fx.burstLines(f.pos.x, 0.1, f.pos.z, 0x6a2aff, 4, 1.2);
      });
      return true;
    case 'finVanish':
      if (f) {
        fx.emit('shadow', f.pos.x, 0.3, f.pos.z, 80, 1);
        audio.play('shadowIn', d);
        game.shake(0.3);
      }
      return true;

    // ---- HEAL / LIGHT: a pillar of light lifts the victim and dissolves it
    case 'finBeam':
      if (f) { lightBeam(game, f.pos.x, f.pos.z, 2.4); audio.play('chime', d); fx.flash(f.pos.x, 3, f.pos.z, 0xfff0c0, 60, 0.5); }
      return true;
    case 'finAscend':
      if (f) animate(game, 1.7, (k, dt) => {
        f.fxOffset.y = 2.4 * k * k;
        if (Math.random() < dt * 50) fx.emit('heal', f.pos.x + (Math.random() - 0.5), f.fxOffset.y + Math.random() * 2, f.pos.z + (Math.random() - 0.5), 1, 0.1, null, 0xfff0b0);
      });
      return true;
    case 'finPurify':
      if (f) {
        for (const p of bodyPoints(f)) fx.emit('heal', p.x, p.y, p.z, 8, 0.1, { x: 0, y: 2, z: 0 }, 0xfff0b0);
        fx.flash(f.pos.x, 3, f.pos.z, 0xffffff, 80, 0.4);
        audio.play('chime', d); audio.play('parry', d);
        game.ui?.impactFrame(0.07);
      }
      return true;

    // ---- GRAVITY: a black hole overhead crushes the victim into nothing
    case 'finHole':
      if (f) { blackHole(game, f.pos.x, 2.7, f.pos.z, 1.7); audio.play('warp', d); }
      return true;
    case 'finCrushIn':
      if (f) animate(game, 1.4, (k, dt) => {
        f.fxOffset.y = 1.6 * k * k;
        f.fxOffset.scale = Math.max(0.03, 1 - k * k);
        f.fxOffset.spin += dt * 10 * k;
      });
      return true;
    case 'finImplode':
      if (f) {
        handleFxSafe?.(game, 'implode', { x: f.pos.x, y: 2.7, z: f.pos.z });
        game.ui?.impactFrame(0.08);
      }
      return true;

    // ---- SHIELD / ARCANE: sealed in a glowing crystal prison that shatters
    case 'finPrison':
      if (f) { arcanePrison(game, f.pos.x, f.pos.z, 1.4); audio.play('shield', d); }
      return true;
    case 'finPrisonShatter':
      if (f) {
        shatterCrystals(game, f, 0x88ccff, 0x3366cc);
        fx.emit('arcane', f.pos.x, 1, f.pos.z, 80, 1);
        fx.ring(f.pos.x, 1, f.pos.z, 0x66ccff, 3, 0.4, true);
        audio.play('shatter', d); audio.play('explode', d);
        game.shake(0.5);
        game.ui?.impactFrame(0.08);
      }
      return true;
  }
  return false;
}

// =============================================================================
// SUPER MOVE visuals, blow by blow (run on every computer)
// =============================================================================
const glowBall = (color, r) => {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.SphereGeometry(r * 0.5, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff })));
  g.add(new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false })));
  return g;
};
// fly a mesh from A to B in `time` seconds (visual only), leaving particles behind
function flyTo(game, mesh, from, to, time, particle) {
  game.scene.add(mesh);
  mesh.position.copy(from);
  game.effects.temps.push({ obj: mesh, life: time, max: time, tick: (k) => {
    mesh.position.lerpVectors(from, to, 1 - k);
    if (particle) game.effects.emit(particle, mesh.position.x, mesh.position.y, mesh.position.z, 3, 0.15);
  } });
}
// make the victim float up / crash down (visual offset)
function lift(game, f, height, time, spin = 0) {
  const y0 = f.fxOffset.y;
  animate(game, time, (k, dt) => {
    const e = k * k * (3 - 2 * k);
    f.fxOffset.y = y0 + (height - y0) * e;
    f.fxOffset.spin += dt * spin;
  });
}

function superPreFx(game, d, f, by) {
  if (!f) return;
  const fx = game.effects;
  const chest = f.chestPos().setY(1.25 + f.fxOffset.y);
  const hand = new THREE.Vector3(d.ax, d.ay, d.az);
  switch (d.spell) {
    case 'fireball': flyTo(game, glowBall(0xff6a00, 0.3), hand, chest, 0.12, 'fire'); audio.play('fireball', d); break;
    case 'ice': // blades of ice fall from the sky onto the enemy
      for (let i = 0; i < 3; i++) {
        const blade = new THREE.Group();
        const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), new THREE.MeshStandardMaterial({ color: 0xbff4ff, emissive: 0x3399dd, emissiveIntensity: 0.9, transparent: true, opacity: 0.9 }));
        m.scale.set(0.2, 1.6, 0.07);
        blade.add(m);
        const from = chest.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.5, 4 + Math.random(), (Math.random() - 0.5) * 1.5));
        flyTo(game, blade, from, chest.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.3, 0, (Math.random() - 0.5) * 0.3)), 0.12, 'ice');
      }
      audio.play('iceThrow', d);
      break;
    case 'lightning': if (d.i === 3) fx.emit('electric', hand.x, hand.y, hand.z, 40, 0.3); break;
    case 'shield': { // an orb launches from beside you
      const side = new THREE.Vector3(Math.cos(d.i * 2.1) * 0.8, 0.6 + d.i * 0.3, Math.sin(d.i * 2.1) * 0.8);
      flyTo(game, glowBall(0x66ccff, 0.22), by ? by.chestPos().add(side) : hand, chest, 0.12, 'arcane');
      audio.play('shield', d);
      break;
    }
    case 'earth': if (d.i === 2) {
      for (let k = 0; k < 4; k++) {
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), rockMat());
        flyTo(game, rock, new THREE.Vector3(f.pos.x + (Math.random() - 0.5) * 3, 0.1, f.pos.z + (Math.random() - 0.5) * 3), chest, 0.12, 'dust');
      }
    } break;
    case 'gravity': if (d.i === 3) fx.emit('gravity', chest.x, chest.y, chest.z, 30, 1); break;
  }
}

function superStepFx(game, d, f, by) {
  if (!f) return;
  const fx = game.effects;
  const chest = f.chestPos().setY(1.25 + f.fxOffset.y);
  const color = CONFIG.SPELLS[d.spell].color;
  fx.burstLines(chest.x, chest.y, chest.z, color, 14, 1.4);
  if (d.last) return; // the finale is drawn by superBurst()
  switch (d.spell) {
    case 'fireball': handleFxSafe?.(game, 'explode', { x: chest.x, y: chest.y, z: chest.z }); break;
    case 'ice':
      if (d.i === 2) { f.fxFrozen = true; fx.emit('iceBurst', chest.x, chest.y, chest.z, 40, 0.6); audio.play('freeze', d); }
      else { fx.emit('shard', chest.x, chest.y, chest.z, 25, 0.3); audio.play('shatter', d); }
      break;
    case 'lightning':
      fx.bolt(f.pos.x, f.pos.z);
      fx.emit('electric', chest.x, chest.y, chest.z, 30, 0.5);
      fx.flash(f.pos.x, 4, f.pos.z, 0xccbbff, 50, 0.2);
      audio.play('thunder', d);
      break;
    case 'wind':
      if (d.i === 0) {
        lift(game, f, 1.7, 0.35, 8);
        animate(game, 1.0, (k, dt) => {
          for (let n = 0; n < 4; n++) {
            const a = Math.random() * Math.PI * 2, r = 0.5 + Math.random() * 0.9;
            fx.emit('wind', f.pos.x + Math.cos(a) * r, Math.random() * 3.5, f.pos.z + Math.sin(a) * r, 1, 0.1, { x: -Math.sin(a) * 7, y: 3, z: Math.cos(a) * 7 });
          }
          f.fxOffset.spin += dt * 6;
        });
        audio.play('wind', d);
      } else {
        fx.windSlash(f.pos.x - 0.5, f.pos.z, Math.random() * 6.28, 1.2);
        audio.play('wind', d);
      }
      break;
    case 'earth':
      if (d.i < 2) { // a rock pillar bursts up under them and tosses them into the air
        const h = 1.6;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.35, h, 6), rockMat());
        spike.position.set(f.pos.x, -h / 2, f.pos.z);
        fx.debris(spike, new THREE.Vector3(), new THREE.Vector3(), 0.8, { rise: h * 0.9, gravity: 0 });
        fx.emit('dust', f.pos.x, 0.2, f.pos.z, 30, 0.8);
        audio.play('rumble', d);
        const y0 = f.fxOffset.y;
        animate(game, 0.32, (k) => { f.fxOffset.y = y0 + Math.sin(Math.PI * k) * 1.1; });
      } else {
        fx.emit('dust', chest.x, chest.y, chest.z, 30, 0.5);
        audio.play('explode', d);
      }
      break;
    case 'shadow':
      fx.emit('shadow', chest.x, chest.y, chest.z, 40, 0.5);
      audio.play('swing', d);
      break;
    case 'heal': // a lance of light falls on them
      lightBeam(game, f.pos.x + (Math.random() - 0.5) * 0.4, f.pos.z + (Math.random() - 0.5) * 0.4, 0.4, 0.3);
      fx.emit('heal', chest.x, chest.y, chest.z, 30, 0.4, null, 0xfff0b0);
      audio.play('chime', d);
      break;
    case 'gravity':
      if (d.i === 0) { lift(game, f, 1.8, 0.2); audio.play('warp', d); }
      if (d.i === 1) { lift(game, f, 0, 0.08); fx.emit('dust', f.pos.x, 0.2, f.pos.z, 30, 1); fx.ring(f.pos.x, 0.06, f.pos.z, 0xaa44ff, 2.5, 0.35); audio.play('explode', d); }
      if (d.i === 2) {
        const y0 = f.fxOffset.y;
        animate(game, 0.16, (k) => { f.fxOffset.y = y0 + Math.sin(Math.PI * k) * 1.3; });
        fx.emit('dust', f.pos.x, 0.2, f.pos.z, 30, 1);
        audio.play('explode', d);
      }
      break;
    case 'shield':
      fx.emit('arcane', chest.x, chest.y, chest.z, 30, 0.4);
      fx.ring(chest.x, chest.y, chest.z, 0x66ccff, 1.2, 0.25, true);
      break;
  }
}

// Run fn(progress 0..1, dt) every frame for `dur` seconds (visual animations)
function animate(game, dur, fn) {
  game.effects.temps.push({ obj: null, life: dur, max: dur, tick: (k, dt) => fn(1 - k, dt) });
}

const rockMat = () => new THREE.MeshStandardMaterial({ color: 0x7a5e3c, emissive: 0x1a1008, roughness: 0.95, flatShading: true });

// A tall column of holy light
function lightBeam(game, x, z, life, scale = 1) {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const outer = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 30, 24, 1, true), mat);
  const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 30, 16, 1, true), mat.clone());
  inner.material.opacity = 0.6;
  g.add(outer, inner);
  g.position.set(x, 15, z);
  g.scale.set(scale, 1, scale);
  game.effects.debris(g, new THREE.Vector3(), new THREE.Vector3(), life, { gravity: 0 });
  game.effects.temps[game.effects.temps.length - 1].tick = (k) => { outer.material.opacity = 0.3 * Math.min(1, k * 3); inner.material.opacity = 0.6 * Math.min(1, k * 3); outer.scale.x = outer.scale.z = 1 + 0.1 * Math.sin(performance.now() / 60); };
}

// A black hole: black core, violet glow, spinning rings, particles pulled in
function blackHole(game, x, y, z, life) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 14), new THREE.MeshBasicMaterial({ color: 0x000000 })));
  const glowMat = new THREE.MeshBasicMaterial({ color: 0x8833ff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.85, 20, 14), glowMat));
  const rings = [0, 1, 2].map((i) => {
    const r = new THREE.Mesh(new THREE.TorusGeometry(1.1 + i * 0.25, 0.03, 6, 48), glowMat.clone());
    r.rotation.x = Math.PI / 2 + i * 0.4;
    g.add(r);
    return r;
  });
  g.position.set(x, y, z);
  game.scene.add(g);
  game.effects.temps.push({ obj: g, life, max: life, tick: (k, dt) => {
    rings.forEach((r, i) => { r.rotation.z += dt * (3 + i * 2); });
    g.scale.setScalar(Math.min(1, (1 - k) * 6));
    for (let i = 0; i < 3; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(3);
      game.effects.emit('gravity', x + v.x, y + v.y, z + v.z, 1, 0.05, { x: -v.x * 2, y: -v.y * 2, z: -v.z * 2 });
    }
  } });
}

// A glowing crystal cage around the victim that slowly closes in
function arcanePrison(game, x, z, life) {
  const g = new THREE.Group();
  const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1, 0), new THREE.MeshStandardMaterial({
    color: 0x88ccff, emissive: 0x2255aa, emissiveIntensity: 0.8, transparent: true, opacity: 0.35, roughness: 0.05, flatShading: true }));
  const wire = new THREE.Mesh(new THREE.IcosahedronGeometry(1.12, 0), new THREE.MeshBasicMaterial({ color: 0xaaddff, wireframe: true, transparent: true, blending: THREE.AdditiveBlending }));
  g.add(shell, wire);
  g.position.set(x, 1, z);
  game.scene.add(g);
  game.effects.temps.push({ obj: g, life, max: life, tick: (k, dt) => {
    const grow = Math.min(1, (1 - k) * 5);
    g.scale.set(grow * (0.75 + 0.25 * k), grow * (0.9 + 0.1 * k), grow * (0.75 + 0.25 * k));
    g.rotation.y += dt * 1.5;
    wire.material.opacity = 0.5 + 0.5 * Math.sin(performance.now() / 50);
  } });
}

// The big elemental finale of each super move
function superBurst(game, d, f, by) {
  const fx = game.effects;
  const x = d.x, z = d.z;
  switch (d.theme) {
    case 'fireball':
      for (let i = 0; i < 3; i++) handleFxSafe?.(game, 'explode', { x: x + (Math.random() - 0.5), y: 0.6 + i * 0.7, z: z + (Math.random() - 0.5) });
      fx.emit('fire', x, 1, z, 140, 1.2, { x: 0, y: 3, z: 0 });
      break;
    case 'ice': // the frozen enemy is shattered free
      if (f) { f.fxFrozen = false; fx.emit('shard', x, 1.1, z, 60, 0.6); audio.play('shatter', d); }
      iceSpikes(game, x, z);
      fx.emit('iceBurst', x, 1, z, 60, 1);
      audio.play('freeze', d);
      break;
    case 'lightning':
      if (d.ax != null) fx.arc(new THREE.Vector3(d.ax, d.ay, d.az), new THREE.Vector3(x, 1.25, z), { color: 0xeeeeff, width: 0.12, life: 0.4 }); // the thrown spear
      for (let i = 0; i < 5; i++) fx.bolt(x + (Math.random() - 0.5) * 1.6, z + (Math.random() - 0.5) * 1.6);
      fx.emit('lightning', x, 1, z, 90, 0.8);
      fx.flash(x, 4, z, 0xccbbff, 80, 0.4);
      audio.play('thunder', d);
      break;
    case 'wind': // a crushing downward gust slams them out of the tornado
      if (f) lift(game, f, 0, 0.1);
      fx.ring(x, 0.06, z, 0x99ffdd, 4, 0.45);
      audio.play('wind', d); audio.play('explode', d);
      animate(game, 1.0, (k, dt) => {
        for (let i = 0; i < 6; i++) {
          const a = Math.random() * Math.PI * 2, r = 0.4 + Math.random() * 1.2;
          fx.emit('wind', x + Math.cos(a) * r, Math.random() * 3.5, z + Math.sin(a) * r, 1, 0.1, { x: -Math.sin(a) * 8, y: 4, z: Math.cos(a) * 8 });
        }
      });
      for (let i = 0; i < 3; i++) fx.windSlash(x, z, i * 2.1, 2.5);
      fx.emit('dust', x, 0.2, z, 40, 2);
      break;
    case 'earth': // huge rock spikes burst from the ground
      for (let i = 0; i < 12; i++) {
        const a = Math.random() * Math.PI * 2, r = Math.random() * 1.6, h = 1.2 + Math.random() * 1.6;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.2 + Math.random() * 0.15, h, 5), rockMat());
        spike.position.set(x + Math.cos(a) * r, -h / 2, z + Math.sin(a) * r);
        spike.rotation.set((Math.random() - 0.5) * 0.7, 0, (Math.random() - 0.5) * 0.7);
        fx.debris(spike, new THREE.Vector3(), new THREE.Vector3(), 2, { rise: h * 0.95, gravity: 0 });
      }
      fx.ring(x, 0.06, z, 0xc8a060, 4, 0.5);
      fx.emit('dust', x, 0.3, z, 80, 2);
      fx.decal(x, z, 0x0b0907, 2, 8, 0.6);
      audio.play('rumble', d); audio.play('explode', d);
      break;
    case 'shadow': // strike from behind out of a burst of darkness
      fx.emit('shadow', x, 1, z, 90, 1.2);
      fx.burstLines(x, 1.1, z, 0x6a2aff, 24, 2.2);
      fx.decal(x, z, 0x000000, 1.5, 2.5, 0.85);
      if (by) handleFxSafe?.(game, 'shadow', { id: by.id, x: by.pos.x, z: by.pos.z, arrive: true });
      break;
    case 'heal': // judgment from the sky
      lightBeam(game, x, z, 1.4);
      fx.emit('heal', x, 1, z, 90, 1, { x: 0, y: 3, z: 0 }, 0xfff0b0);
      fx.flash(x, 3, z, 0xfff0c0, 40, 0.5);
      if (by) { fx.ring(by.pos.x, 0.06, by.pos.z, 0x66ff99, 2.5, 0.6); by.flash = 0.1; }
      audio.play('chime', d); audio.play('thunder', d);
      break;
    case 'gravity': // a black hole crushes them, then lets go
      if (f) lift(game, f, 1.2, 0.3, 6);
      blackHole(game, x, 1.6, z, 1.1);
      animate(game, 1.1, (k) => { if (k > 0.95 && !d.done) { d.done = true; handleFxSafe?.(game, 'implode', { x, y: 1.3, z }); } });
      audio.play('warp', d);
      break;
    case 'shield': // an arcane dome explodes outward
      {
        const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2),
          new THREE.MeshBasicMaterial({ color: 0x66ccff, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
        dome.position.set(x, 0, z);
        game.scene.add(dome);
        game.effects.temps.push({ obj: dome, life: 0.7, max: 0.7, tick: (k) => { dome.scale.setScalar(0.5 + (1 - k) * 5); dome.material.opacity = 0.6 * k; } });
        fx.emit('arcane', x, 1, z, 100, 1.2);
        fx.ring(x, 0.06, z, 0x66ccff, 5, 0.6);
        if (by) by.shieldFlash = 0.6;
        audio.play('shield', d); audio.play('explode', d);
      }
      break;
  }
}

// effects.js gives us its handleFx so we can reuse effects like 'explode'.
// (`var` on purpose: the two files import each other, and a `var` can safely
// be set before this file has finished loading.)
var handleFxSafe;
export function setFxHandler(fn) { handleFxSafe = fn; }

// sample points along the body (for particles)
function bodyPoints(f) {
  const pts = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  for (const [x, y] of BONE_LINKS) {
    f.skel.worldPos(x, a); f.skel.worldPos(y, b);
    for (let i = 0; i <= 3; i++) pts.push(a.clone().lerp(b, i / 3));
  }
  pts.push(f.skel.headTop());
  return pts;
}

function iceSpikes(game, x, z) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xbff4ff, emissive: 0x3399dd, emissiveIntensity: 0.8, transparent: true, opacity: 0.9, roughness: 0.05 });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2, r = 0.6 + Math.random() * 1.0;
    const h = 1 + Math.random() * 1.4;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.18 + Math.random() * 0.1, h, 5), mat);
    spike.position.set(x + Math.cos(a) * r, -h / 2, z + Math.sin(a) * r);
    spike.rotation.set((Math.random() - 0.5) * 0.5, 0, (Math.random() - 0.5) * 0.5);
    game.effects.debris(spike, new THREE.Vector3(0, 0, 0), new THREE.Vector3(), 2.2, { rise: h, gravity: 0 });
  }
  game.effects.emit('shard', x, 0.5, z, 40, 1);
}

function shatterCrystals(game, f, color = 0xcff6ff, emissive = 0x3399dd) {
  const mat = new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: 0.7, transparent: true, opacity: 0.85, roughness: 0.05, flatShading: true });
  for (const p of bodyPoints(f)) {
    if (Math.random() < 0.35) continue;
    const s = 0.08 + Math.random() * 0.14;
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(s, 0), mat);
    m.position.copy(p);
    const v = new THREE.Vector3().randomDirection().multiplyScalar(2 + Math.random() * 4);
    v.y = Math.abs(v.y) + 2;
    game.effects.debris(m, v, new THREE.Vector3().randomDirection().multiplyScalar(8), 3.5, { gravity: 12, bounce: 0.35 });
  }
  game.effects.emit('shard', f.pos.x, 1, f.pos.z, 60, 0.8);
  game.effects.emit('iceBurst', f.pos.x, 1, f.pos.z, 30, 0.8);
}

function scatterLines(game, f, tint = null) {
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  for (const [x, y] of BONE_LINKS) {
    f.skel.worldPos(x, a); f.skel.worldPos(y, b);
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const geo = new THREE.BufferGeometry().setFromPoints([a.clone().sub(mid), b.clone().sub(mid)]);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: tint ?? new THREE.Color(f.color).lerp(new THREE.Color(0xffffff), 0.5), transparent: true, blending: THREE.AdditiveBlending }));
    line.position.copy(mid);
    const v = mid.clone().sub(f.chestPos()).normalize().multiplyScalar(3 + Math.random() * 3);
    v.y += 2;
    game.effects.debris(line, v, new THREE.Vector3().randomDirection().multiplyScalar(10), 2.5, { gravity: 6, bounce: 0.3, fade: true });
  }
  game.effects.emit('electric', f.pos.x, 1.1, f.pos.z, 80, 0.8);
}
