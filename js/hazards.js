// =============================================================================
// hazards.js — dangers that belong to the ARENA, not to a fighter:
//
//   * Breakable pillars (every arena): after HAZARDS.PILLAR_HP wall slams a
//     pillar cracks apart and is gone for the rest of the round.
//   * Falling icicles (Frozen Cavern): a glowing circle warns you, then an
//     icicle smashes down.
//   * Lava vents (Magma Forge): a vent grate glows brighter, then erupts and
//     launches anyone standing on it.
//   * Ring-outs (Neon Rooftop): handled in fighter.js — knocked over the open
//     edge fast enough = you fall off the building.
//
// The LOGIC runs on the host/offline (like all gameplay). Everything you SEE
// goes through game.fx(...), so online guests and replays show it too.
// =============================================================================
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { dealDamage } from './combat.js';

const rnd = (a, b) => a + Math.random() * (b - a);

export class Hazards {
  constructor(game) {
    this.game = game;
    this.pending = [];     // { kind, x, z, at, vent }
    this.timer = 0;
    this.clock = 0;
  }

  get arena() { return this.game.world.arena; }
  get enabled() { return this.game.setup?.hazards !== false; }

  reset() {
    this.pending = [];
    this.clock = 0;
    this.timer = this.nextDelay();
    this.game.resetPillars();
  }

  nextDelay() {
    const H = CONFIG.HAZARDS, a = this.arena;
    if (a?.icicles) return rnd(...H.ICICLE.every);
    if (a?.vents) return rnd(...H.VENT.every);
    return 999;
  }

  // Host/offline, every frame of a running fight
  update(dt) {
    if (!this.enabled || dt <= 0) return;
    const g = this.game, a = this.arena, H = CONFIG.HAZARDS;
    this.clock += dt;
    if (g.phase === 'fight' && !g.cinematicLock) {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.timer = this.nextDelay();
        if (a.icicles) {
          // aim near a random fighter so it stays dangerous
          const alive = g.fighters.filter((f) => f.alive);
          const f = alive[(Math.random() * alive.length) | 0];
          if (f) {
            const ang = Math.random() * Math.PI * 2, r = rnd(0, 1.5);
            this.warn('icicle', f.pos.x + Math.cos(ang) * r, f.pos.z + Math.sin(ang) * r, H.ICICLE.warn);
          }
        } else if (a.vents) {
          const i = (Math.random() * a.vents.length) | 0;
          this.warn('vent', a.vents[i].x, a.vents[i].z, H.VENT.warn, i);
        }
      }
    }
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const p = this.pending[i];
      if (this.clock < p.at) continue;
      this.pending.splice(i, 1);
      this.trigger(p);
    }
  }

  warn(kind, x, z, time, vent = -1) {
    const R = CONFIG.ARENA_RADIUS - 1;
    const d = Math.hypot(x, z);
    if (d > R) { x *= R / d; z *= R / d; }
    this.pending.push({ kind, x, z, at: this.clock + time, vent });
    this.game.fx('hazardWarn', { kind, x: round(x), z: round(z), t: time, vent });
  }

  trigger(p) {
    const g = this.game, H = CONFIG.HAZARDS;
    const spec = p.kind === 'icicle' ? H.ICICLE : H.VENT;
    g.fx('hazardBoom', { kind: p.kind, x: p.x, z: p.z, vent: p.vent });
    for (const f of g.fighters) {
      if (!f.alive || f.invulnerable) continue;
      if (Math.hypot(f.pos.x - p.x, f.pos.z - p.z) > spec.radius) continue;
      dealDamage(g, f, spec.damage, {
        from: new THREE.Vector3(p.x, 0, p.z),
        reaction: p.kind === 'vent' ? 'launch' : undefined,
        react: 0.4, knockback: p.kind === 'icicle' ? 0.8 : 0,
      });
      g.fx('popup', { id: f.id, text: p.kind === 'vent' ? 'ERUPTION!' : 'ICICLE!', color: p.kind === 'vent' ? '#ff7a20' : '#9fe6ff', small: true });
    }
  }

  // A fighter was slammed into something. If it was a pillar, crack it.
  onWallSlam(f) {
    const g = this.game;
    if (!this.enabled) return;
    let best = -1, bd = Infinity;
    g.pillars.forEach((p, i) => {
      if (p.broken) return;
      const d = Math.hypot(f.pos.x - p.x, f.pos.z - p.z) - p.r;
      if (d < bd) { bd = d; best = i; }
    });
    if (best < 0 || bd > CONFIG.BODY_RADIUS + 0.25) return;
    const p = g.pillars[best];
    p.hp = (p.hp ?? CONFIG.HAZARDS.PILLAR_HP) - 1;
    g.fx(p.hp <= 0 ? 'pillarBreak' : 'pillarCrack', { i: best, x: p.x, z: p.z, hp: p.hp });
  }

  // Which pillars are down (sent in snapshots so late viewers & replays match)
  brokenMask() {
    let m = 0;
    this.game.pillars.forEach((p, i) => { if (p.broken) m |= 1 << i; });
    return m;
  }

  applyMask(m) {
    this.game.pillars.forEach((p, i) => {
      const want = !!(m & (1 << i));
      if (want !== !!p.broken) setPillarBroken(p, want);
    });
  }
}

const round = (v) => Math.round(v * 100) / 100;

export function setPillarBroken(p, broken) {
  p.broken = broken;
  p.group.visible = !broken;
  if (p.light) p.light.visible = !broken;
  if (p.brazier) p.brazier.broken = broken;
}

// =============================================================================
// Visuals — run on every computer (called from handleFx in effects.js)
// =============================================================================
export function hazardFx(game, name, d) {
  const fx = game.effects;
  switch (name) {
    case 'hazardWarn': {
      const color = d.kind === 'vent' ? 0xff5a10 : 0x9fe6ff;
      const radius = d.kind === 'vent' ? CONFIG.HAZARDS.VENT.radius : CONFIG.HAZARDS.ICICLE.radius;
      // pulsing warning circle on the floor
      const mesh = new THREE.Mesh(
        new THREE.RingGeometry(radius * 0.82, radius, 40),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(d.x, 0.03, d.z);
      const inner = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.82, 40),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.15, depthWrite: false, blending: THREE.AdditiveBlending }));
      inner.rotation.x = -Math.PI / 2;
      inner.position.set(d.x, 0.025, d.z);
      const grp = new THREE.Group();
      grp.add(mesh, inner);
      game.scene.add(grp);
      fx.temps.push({ obj: grp, life: d.t, max: d.t, tick: (k) => {
        const pulse = 0.5 + 0.5 * Math.sin((1 - k) * d.t * 18);
        mesh.material.opacity = 0.35 + 0.5 * pulse;
        inner.scale.setScalar(1 - k);       // fills up as the danger gets close
        inner.material.opacity = 0.12 + 0.2 * (1 - k);
      } });
      if (d.kind === 'icicle') {
        // the icicle itself drops from the cave ceiling
        const ice = new THREE.Mesh(new THREE.ConeGeometry(0.35, 2.2, 6),
          new THREE.MeshStandardMaterial({ color: 0xcff2ff, roughness: 0.1, emissive: 0x3aa8d8, emissiveIntensity: 0.6, transparent: true, opacity: 0.9 }));
        ice.rotation.x = Math.PI;
        game.scene.add(ice);
        const fall = 0.45;   // the drop takes the last 0.45 s of the warning
        fx.temps.push({ obj: ice, life: d.t, max: d.t, tick: (k) => {
          const left = k * d.t;
          const y = left > fall ? 16 : 1.1 + (16 - 1.1) * (left / fall) * (left / fall);
          ice.position.set(d.x, y, d.z);
        } });
        game.playSound('iceThrow', d);
      } else {
        const v = game.world.arena?.vents?.[d.vent];
        if (v) {
          v.ring.material.opacity = 1;
          fx.temps.push({ obj: null, life: d.t, max: d.t, tick: (k) => { v.ring.material.opacity = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin((1 - k) * 30)); }, end: () => { v.ring.material.opacity = 0.35; } });
        }
        fx.emit('ember', d.x, 0.2, d.z, 20, 1.2, { x: 0, y: 2, z: 0 });
        fx.emit('smoke', d.x, 0.3, d.z, 10, 1);
      }
      break;
    }
    case 'hazardBoom':
      if (d.kind === 'icicle') {
        fx.emit('shard', d.x, 0.4, d.z, 40, 0.6);
        fx.emit('iceBurst', d.x, 0.4, d.z, 25, 0.6);
        fx.ring(d.x, 0.05, d.z, 0xaee8ff, CONFIG.HAZARDS.ICICLE.radius * 1.4, 0.35);
        fx.decal(d.x, d.z, 0x9fe6ff, 0.9, 5, 0.35);
      } else {
        fx.emit('lava', d.x, 0.3, d.z, 60, 0.8);
        fx.emit('fire', d.x, 0.6, d.z, 50, 1, { x: 0, y: 5, z: 0 });
        fx.emit('smoke', d.x, 1.5, d.z, 20, 1.2);
        fx.ring(d.x, 0.06, d.z, 0xff6a10, CONFIG.HAZARDS.VENT.radius * 1.6, 0.4);
        fx.flash(d.x, 1, d.z, 0xff5a10, 50, 0.4);
        fx.decal(d.x, d.z, 0x0a0302, 1.3, 6, 0.6);
      }
      game.playSound(d.kind === 'icicle' ? 'shatter' : 'explode', d);
      if (nearLocal(game, d, 5)) game.shake(0.25);
      break;
    case 'pillarCrack':
      fx.emit('dust', d.x, 1.2, d.z, 30, 1.5);
      fx.burstLines(d.x, 1.4, d.z, 0xffffff, 10, 1);
      game.playSound('rumble', d);
      game.ui?.popupAt(new THREE.Vector3(d.x, 3, d.z), d.hp === 1 ? 'CRACKING!' : 'CRACK', '#d8c8b0');
      break;
    case 'pillarBreak': {
      const p = game.pillars[d.i];
      if (!p) break;
      setPillarBroken(p, true);
      // chunks of the pillar fly and tumble
      const mat = new THREE.MeshStandardMaterial({ color: p.debrisColor ?? 0x6b655c, roughness: 0.9 });
      for (let i = 0; i < 14; i++) {
        const s = rnd(0.25, 0.7);
        const m = new THREE.Mesh(new THREE.BoxGeometry(s, s * rnd(0.8, 1.8), s), mat);
        m.position.set(p.x + rnd(-0.6, 0.6), rnd(0.5, CONFIG.PILLAR_HEIGHT), p.z + rnd(-0.6, 0.6));
        m.castShadow = true;
        const dir = new THREE.Vector3(m.position.x - p.x, 0, m.position.z - p.z).normalize();
        fx.debris(m, new THREE.Vector3(dir.x * rnd(1, 4), rnd(0, 3), dir.z * rnd(1, 4)),
          new THREE.Vector3(rnd(-6, 6), rnd(-6, 6), rnd(-6, 6)), rnd(2.5, 4), { bounce: 0.3 });
      }
      fx.emit('dust', p.x, 1, p.z, 80, 2.5);
      fx.emit('smoke', p.x, 2, p.z, 30, 2);
      fx.ring(p.x, 0.06, p.z, 0xd8c8b0, 4, 0.5);
      game.playSound('explode', d); game.playSound('rumble', d);
      game.ui?.popupAt(new THREE.Vector3(p.x, 3, p.z), 'PILLAR DOWN!', '#ffcc88', true);
      game.shake(0.45);
      break;
    }
    case 'ringOut': {
      const f = game.getFighter(d.id);
      game.ui?.popup(f, 'RING OUT!', '#ff3dbb', true);
      game.playSound('wind', f ? { x: f.pos.x, z: f.pos.z } : null);
      if (f) fx.emit('neon', f.pos.x, 1, f.pos.z, 30, 1);
      game.ui?.flashBanner('RING OUT!', 1.4);
      break;
    }
  }
}

function nearLocal(game, d, r) {
  const lf = game.localFighter;
  return !lf || Math.hypot(lf.pos.x - d.x, lf.pos.z - d.z) < r;
}
