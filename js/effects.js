// =============================================================================
// effects.js — eye candy: particles (fire, ice, sparks, lightning, wind),
// sword trails, lightning bolts, shockwave rings and flashes.
//
// It also contains handleFx(): every visible/audible EVENT in the game
// ("a hit happened here", "PARRY!", "thunder strikes") goes through
// game.fx(name, data). On the host that event is played locally AND sent to
// online guests, who play it too. That's how everybody sees the same sparks.
// =============================================================================
import * as THREE from 'three';
import { audio } from './audio.js';
import { handleCinematicFx, setFxHandler } from './cinematics.js';
import { hazardFx } from './hazards.js';

// A soft round dot texture drawn on a canvas — used for every particle.
function makeDotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.6)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// =============================================================================
// ParticlePool — a fixed number of points we recycle. Each particle has a
// position, velocity, color and life. With ADDITIVE blending, fading the color
// to black makes the particle fade out.
// =============================================================================
class ParticlePool {
  constructor(scene, max, size, texture) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.base = new Float32Array(max * 3); // starting color
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.next = 0;
    for (let i = 0; i < max; i++) this.pos[i * 3 + 1] = -999; // hide unused ones below the floor

    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const mat = new THREE.PointsMaterial({
      size, map: texture, vertexColors: true, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    this.points = new THREE.Points(this.geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  spawn(x, y, z, vx, vy, vz, life, color, gravity = 0, drag = 0) {
    const i = this.next;
    this.next = (this.next + 1) % this.max; // overwrite the oldest when full
    const k = i * 3;
    this.pos[k] = x; this.pos[k + 1] = y; this.pos[k + 2] = z;
    this.vel[k] = vx; this.vel[k + 1] = vy; this.vel[k + 2] = vz;
    this.base[k] = color.r; this.base[k + 1] = color.g; this.base[k + 2] = color.b;
    this.life[i] = this.maxLife[i] = life;
    this.grav[i] = gravity;
    this.drag[i] = drag;
  }

  update(dt) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      const k = i * 3;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.pos[k + 1] = -999; this.col[k] = this.col[k + 1] = this.col[k + 2] = 0; continue; }
      const d = Math.exp(-this.drag[i] * dt);
      this.vel[k] *= d; this.vel[k + 1] = this.vel[k + 1] * d - this.grav[i] * dt; this.vel[k + 2] *= d;
      this.pos[k] += this.vel[k] * dt;
      this.pos[k + 1] += this.vel[k + 1] * dt;
      this.pos[k + 2] += this.vel[k + 2] * dt;
      if (this.pos[k + 1] < 0.02) { this.pos[k + 1] = 0.02; this.vel[k + 1] *= -0.3; } // bounce on floor
      const a = this.life[i] / this.maxLife[i];
      this.col[k] = this.base[k] * a; this.col[k + 1] = this.base[k + 1] * a; this.col[k + 2] = this.base[k + 2] * a;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }
}

// Particle recipes: which pool, color, speed, life, gravity…
const C = (hex) => new THREE.Color(hex);
const KINDS = {
  fire:      { pool: 'big',   colors: [C(0xff6a00), C(0xffaa22), C(0xff3300)], speed: 1.0, up: 1.5, life: 0.5,  grav: -1.5, drag: 2 },
  ice:       { pool: 'small', colors: [C(0x99eeff), C(0xffffff), C(0x55bbff)], speed: 0.8, up: 0.3, life: 0.7,  grav: -0.2, drag: 2 },
  iceBurst:  { pool: 'big',   colors: [C(0x88ddff), C(0xccf6ff)],              speed: 4,   up: 1,   life: 0.6,  grav: 2,    drag: 4 },
  spark:     { pool: 'small', colors: [C(0xffffaa), C(0xffcc44), C(0xffffff)], speed: 7,   up: 2,   life: 0.35, grav: 12,   drag: 1 },
  bigSpark:  { pool: 'small', colors: [C(0xffffff), C(0xaaddff), C(0xffee88)], speed: 11,  up: 3,   life: 0.6,  grav: 10,   drag: 1 },
  lightning: { pool: 'small', colors: [C(0xccbbff), C(0xffffff), C(0x8866ff)], speed: 9,   up: 4,   life: 0.5,  grav: 6,    drag: 1 },
  wind:      { pool: 'big',   colors: [C(0x66ffcc), C(0xaaffee)],              speed: 0.5, up: 0.2, life: 0.5,  grav: 0,    drag: 3 },
  smoke:     { pool: 'big',   colors: [C(0x332222), C(0x221a1a)],              speed: 0.8, up: 1.2, life: 0.9,  grav: -0.5, drag: 2 },
  shadow:    { pool: 'big',   colors: [C(0x5a2a99), C(0x2a1050), C(0x9955ff)], speed: 1.5, up: 0.8, life: 0.7,  grav: -0.5, drag: 2.5 },
  heal:      { pool: 'small', colors: [C(0x66ff99), C(0xccffdd), C(0x33dd77)], speed: 0.4, up: 1.6, life: 1.0,  grav: -1.2, drag: 1.5 },
  gravity:   { pool: 'small', colors: [C(0xaa55ff), C(0x6622cc), C(0xddbbff)], speed: 0.3, up: 0,   life: 0.45, grav: 0,    drag: 0 },
  arcane:    { pool: 'small', colors: [C(0x66ccff), C(0xffffff), C(0x88aaff)], speed: 2,   up: 0.5, life: 0.6,  grav: 0,    drag: 2.5 },
  mote:      { pool: 'small', colors: [C(0xffb070), C(0xff8840), C(0xd0c0b0)], speed: 0.2, up: 0.1, life: 4.0,  grav: -0.05, drag: 0.2 },
  ash:       { pool: 'big',   colors: [C(0x555050), C(0x3a3434), C(0x705a4a)], speed: 0.8, up: 1.6, life: 2.2,  grav: -0.6, drag: 1.2 },
  dust:      { pool: 'big',   colors: [C(0x3a3550), C(0x2a2a40)],              speed: 0.6, up: 0.4, life: 0.6,  grav: -0.3, drag: 3 },
  ember:     { pool: 'small', colors: [C(0xffaa33), C(0xff5500), C(0xffee88)], speed: 1.5, up: 1.5, life: 0.9,  grav: -0.8, drag: 1.5 },
  electric:  { pool: 'small', colors: [C(0xbbddff), C(0xffffff), C(0x88aaff)], speed: 4,   up: 0.5, life: 0.25, grav: 0,    drag: 3 },
  shard:     { pool: 'small', colors: [C(0xcff6ff), C(0x88ddff), C(0xffffff)], speed: 6,   up: 2.5, life: 0.7,  grav: 14,   drag: 0.5 },
  hit:       { pool: 'small', colors: [C(0xffffff)],                           speed: 6,   up: 1.5, life: 0.3,  grav: 8,    drag: 2 },
  // ---- arena weather
  snow:      { pool: 'small', colors: [C(0xdff4ff), C(0xffffff), C(0xa8d8f0)], speed: 0.3, up: 0,   life: 5.0,  grav: 0.25, drag: 0.6 },
  rain:      { pool: 'small', colors: [C(0x6f86b8), C(0x9ab0dd)],              speed: 0.1, up: 0,   life: 0.9,  grav: 18,   drag: 0 },
  splash:    { pool: 'small', colors: [C(0x8aa4d6), C(0xc8d6f0)],              speed: 1.2, up: 1.2, life: 0.25, grav: 9,    drag: 1 },
  lava:      { pool: 'big',   colors: [C(0xff5a00), C(0xffa020), C(0xff2a00)], speed: 3,   up: 6,   life: 0.9,  grav: 9,    drag: 0.5 },
  neon:      { pool: 'small', colors: [C(0xff3dbb), C(0x3df2ff), C(0xb46bff)], speed: 0.2, up: 0.1, life: 3.0,  grav: -0.05, drag: 0.3 },
};

// =============================================================================
// LinePool — thin straight lines that fade out: SPEED STREAKS behind dashing
// fighters and radial SPARK LINES on hits (like 2D stick-fight animations).
// =============================================================================
class LinePool {
  constructor(scene, max) {
    this.max = max;
    this.pos = new Float32Array(max * 6);
    this.col = new Float32Array(max * 6);
    this.base = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.next = 0;
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.lines = new THREE.LineSegments(this.geo, new THREE.LineBasicMaterial({
      vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.lines.frustumCulled = false;
    scene.add(this.lines);
  }
  // a line from (x,y,z) to (x+dx, y+dy, z+dz), drifting with velocity v
  spawn(x, y, z, dx, dy, dz, life, color, v = null) {
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    this.pos.set([x, y, z, x + dx, y + dy, z + dz], i * 6);
    this.base.set([color.r, color.g, color.b], i * 3);
    this.vel.set([v?.x ?? 0, v?.y ?? 0, v?.z ?? 0], i * 3);
    this.life[i] = this.maxLife[i] = life;
  }
  update(dt) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const a = Math.max(0, this.life[i] / this.maxLife[i]);
      for (let e = 0; e < 2; e++) {
        const k = i * 6 + e * 3;
        this.pos[k] += this.vel[i * 3] * dt; this.pos[k + 1] += this.vel[i * 3 + 1] * dt; this.pos[k + 2] += this.vel[i * 3 + 2] * dt;
        // the TAIL end (e = 0) fades faster than the head -> tapered streak
        const f = e === 0 ? a * a * 0.3 : a;
        this.col[k] = this.base[i * 3] * f; this.col[k + 1] = this.base[i * 3 + 1] * f; this.col[k + 2] = this.base[i * 3 + 2] * f;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }
}

export class Effects {
  constructor(scene) {
    this.scene = scene;
    const tex = makeDotTexture();
    this.dotTex = tex;
    this.pools = {
      small: new ParticlePool(scene, 2500, 0.12, tex),
      big: new ParticlePool(scene, 1500, 0.5, tex),
    };
    this.temps = []; // short-lived meshes (bolts, rings, flashes)
    this.linePool = new LinePool(scene, 600);
    this.lights = [];
    for (let i = 0; i < 4; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 18, 2);
      scene.add(l);
      this.lights.push(l);
    }
  }

  /**
   * Emit `count` particles of a kind at (x, y, z).
   * spread = random position offset; vel = optional base velocity {x,y,z}; color overrides the recipe.
   */
  emit(kind, x, y, z, count = 1, spread = 0.1, vel = null, color = null) {
    const k = KINDS[kind];
    const pool = this.pools[k.pool];
    for (let i = 0; i < count; i++) {
      const dir = new THREE.Vector3().randomDirection().multiplyScalar(k.speed * (0.4 + Math.random() * 0.6));
      const c = color ? C(color) : k.colors[(Math.random() * k.colors.length) | 0];
      pool.spawn(
        x + (Math.random() - 0.5) * spread, y + (Math.random() - 0.5) * spread, z + (Math.random() - 0.5) * spread,
        dir.x + (vel?.x ?? 0), dir.y + k.up * Math.random() + (vel?.y ?? 0), dir.z + (vel?.z ?? 0),
        k.life * (0.6 + Math.random() * 0.6), c, k.grav, k.drag
      );
    }
  }

  // Expanding glowing ring on the ground (or facing up) — shockwaves.
  ring(x, y, z, color, maxRadius = 2, life = 0.35, vertical = false) {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1, 48),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    mesh.position.set(x, y, z);
    if (!vertical) mesh.rotation.x = -Math.PI / 2;
    this.scene.add(mesh);
    this.temps.push({ obj: mesh, life, max: life, tick: (k) => { mesh.scale.setScalar(0.1 + maxRadius * (1 - k)); mesh.material.opacity = k; } });
  }

  // A brief point light flash (lights up the arena for lightning, explosions…)
  // (We reuse 4 lights that always exist: adding/removing lights makes three.js
  //  recompile shaders, which causes a stutter.)
  flash(x, y, z, color, intensity = 30, life = 0.2) {
    intensity *= 0.35; // keep flashes from blinding everyone (bloom makes them brighter)
    const light = this.lights.reduce((a, b) => (a.intensity <= b.intensity ? a : b));
    light.color.set(color);
    light.position.set(x, y, z);
    light.intensity = intensity;
    this.temps.push({ obj: null, life, max: life, tick: (k) => { light.intensity = intensity * k; }, end: () => { light.intensity = 0; } });
  }

  // ---------------------------------------------------------------------------
  // arc — a jagged electric arc between two points (lightning).
  // Uses MIDPOINT DISPLACEMENT: take a straight line, push its middle point
  // sideways a random amount, then do the same to each half with half the
  // push… After 5 rounds it looks like real lightning. Sometimes a dimmer
  // BRANCH splits off. Every segment is a thin glowing cylinder.
  // ---------------------------------------------------------------------------
  arc(a, b, { color = 0xccccff, width = 0.05, life = 0.25, rounds = 5, branches = true } = {}) {
    const group = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const thin = mat.clone();
    const addPath = (pts, w, m) => {
      for (let i = 1; i < pts.length; i++) {
        const p = pts[i - 1], q = pts[i];
        const len = p.distanceTo(q);
        if (len < 1e-4) continue;
        const seg = new THREE.Mesh(new THREE.CylinderGeometry(w, w, len, 4), m);
        seg.position.copy(p).add(q).multiplyScalar(0.5);
        seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.clone().sub(p).normalize());
        group.add(seg);
      }
    };
    const jag = (from, to, n, spread) => {
      let pts = [from.clone(), to.clone()];
      let s = spread;
      for (let r = 0; r < n; r++) {
        const next = [pts[0]];
        for (let i = 1; i < pts.length; i++) {
          const mid = pts[i - 1].clone().add(pts[i]).multiplyScalar(0.5);
          mid.add(new THREE.Vector3().randomDirection().multiplyScalar(s * Math.random()));
          next.push(mid, pts[i]);
        }
        pts = next;
        s *= 0.5; // half the push each round
      }
      return pts;
    };
    const main = jag(a, b, rounds, a.distanceTo(b) * 0.18);
    addPath(main, width, mat);
    if (branches) {
      for (let i = 0; i < 3; i++) {
        const start = main[2 + ((Math.random() * (main.length - 4)) | 0)];
        const dir = new THREE.Vector3().randomDirection().multiplyScalar(a.distanceTo(b) * 0.25);
        addPath(jag(start, start.clone().add(dir), 3, dir.length() * 0.3), width * 0.5, thin);
      }
    }
    this.scene.add(group);
    // flicker while fading out
    this.temps.push({ obj: group, life, max: life, tick: (k) => {
      const f = Math.random() < 0.3 ? 0.25 : 1;
      mat.opacity = k * f;
      thin.opacity = k * f * 0.6;
    } });
  }

  // Lightning from the sky down to (x, z)
  bolt(x, z) {
    this.arc(new THREE.Vector3(x + (Math.random() - 0.5) * 3, 16, z + (Math.random() - 0.5) * 3), new THREE.Vector3(x, 0, z),
      { color: 0xddccff, width: 0.08, life: 0.3 });
  }

  // A dark mark on the floor that slowly fades (scorch marks, frost patches).
  // Stays in the world for a while — "permanence" makes fights feel real.
  decal(x, z, color, radius, life = 6, opacity = 0.6) {
    const mesh = new THREE.Mesh(
      new THREE.CircleGeometry(radius, 24),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = Math.random() * Math.PI;
    mesh.position.set(x, 0.015 + Math.random() * 0.005, z);
    this.scene.add(mesh);
    this.temps.push({ obj: mesh, life, max: life, tick: (k) => { mesh.material.opacity = opacity * Math.min(1, k * 3); } });
  }

  // A crescent-shaped wind slash that flies forward and fades.
  windSlash(x, z, yaw, range) {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1.15, 32, 1, -0.75, 1.5),
      new THREE.MeshBasicMaterial({ color: 0x99ffdd, transparent: true, opacity: 0.8, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    // lay it flat and turn the open side toward the caster
    mesh.rotation.order = 'YXZ';
    mesh.rotation.set(-Math.PI / 2, yaw, -Math.PI / 2);
    const group = new THREE.Group();
    group.add(mesh);
    group.position.set(x, 1.0, z);
    group.rotation.y = 0;
    this.scene.add(group);
    const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const life = 0.35;
    this.temps.push({ obj: group, life, max: life, tick: (k) => {
      const t = 1 - k;
      group.position.set(x + fwd.x * range * t, 1.0, z + fwd.z * range * t);
      group.scale.setScalar(1 + t * 2.5);
      mesh.material.opacity = 0.8 * k;
    } });
  }

  // A white flash right on the hit spot (a glowing dot that pops and shrinks)
  hitFlash(x, y, z, size = 1.2, color = 0xffffff) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.dotTex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    sp.position.set(x, y, z);
    this.scene.add(sp);
    this.temps.push({ obj: sp, life: 0.12, max: 0.12, tick: (k) => { sp.scale.setScalar(size * (0.4 + k)); sp.material.opacity = k; } });
  }

  /**
   * DEBRIS: a mesh that flies, spins, falls and bounces, then disappears.
   * opts: { gravity, bounce (0..1), rise (meters: grow up out of the floor instead), fade }
   */
  debris(obj, vel, spin, life, { gravity = 9.8, bounce = 0, rise = 0, fade = false } = {}) {
    this.scene.add(obj);
    const baseY = obj.position.y;
    const baseScale = obj.scale.clone();
    let age = 0;
    this.temps.push({ obj, life, max: life, tick: (k, dt) => {
      age += dt;
      if (rise > 0) {
        // ice spikes: shoot up out of the floor, hold, then sink back
        const up = Math.min(1, age / 0.12), down = Math.min(1, k / 0.25);
        obj.position.y = baseY + rise * up * down;
        return;
      }
      vel.y -= gravity * dt;
      obj.position.addScaledVector(vel, dt);
      if (obj.position.y < 0.05) {
        obj.position.y = 0.05;
        vel.y = -vel.y * bounce;
        vel.x *= 0.6; vel.z *= 0.6;
        spin.multiplyScalar(0.6);
      }
      obj.rotation.x += spin.x * dt; obj.rotation.y += spin.y * dt; obj.rotation.z += spin.z * dt;
      if (fade && obj.material) obj.material.opacity = Math.min(1, k * 2);
      else if (k < 0.2) obj.scale.copy(baseScale).multiplyScalar(k / 0.2); // shrink away at the end
    } });
  }

  // Speed streak: a line trailing BEHIND something moving in direction `dir`.
  streak(x, y, z, dir, length, color, life = 0.22) {
    const c = new THREE.Color(color);
    this.linePool.spawn(x - dir.x * length, y - dir.y * length, z - dir.z * length,
      dir.x * length, dir.y * length, dir.z * length, life, c);
  }

  // Radial spark lines bursting out of a hit point.
  burstLines(x, y, z, color, count = 10, size = 0.8) {
    const c = new THREE.Color(color);
    for (let i = 0; i < count; i++) {
      const d = new THREE.Vector3().randomDirection();
      const start = 0.15 + Math.random() * 0.2;
      const len = size * (0.4 + Math.random() * 0.6);
      this.linePool.spawn(x + d.x * start, y + d.y * start, z + d.z * start, d.x * len, d.y * len, d.z * len,
        0.18 + Math.random() * 0.12, i % 3 === 0 ? new THREE.Color(0xffffff) : c, { x: d.x * 3, y: d.y * 3, z: d.z * 3 });
    }
  }

  update(dt) {
    this.linePool.update(dt);
    this.pools.small.update(dt);
    this.pools.big.update(dt);
    for (let i = this.temps.length - 1; i >= 0; i--) {
      const t = this.temps[i];
      t.life -= dt;
      if (t.life <= 0) {
        if (t.obj) {
          this.scene.remove(t.obj);
          t.obj.traverse((o) => { o.geometry?.dispose(); });
        }
        t.end?.();
        this.temps.splice(i, 1);
      } else t.tick(t.life / t.max, dt);
    }
  }
}

// =============================================================================
// SwordTrail — a glowing ribbon that follows the blade during a swing.
// We remember the last few (hilt, tip) positions and draw triangles between them.
// =============================================================================
const TRAIL_SAMPLES = 16;

export class SwordTrail {
  constructor(scene, color) {
    this.scene = scene;
    this.samples = [];
    this.positions = new Float32Array(TRAIL_SAMPLES * 2 * 3);
    this.colors = new Float32Array(TRAIL_SAMPLES * 2 * 3);
    const index = [];
    for (let i = 0; i < TRAIL_SAMPLES - 1; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      index.push(a, b, c, b, d, c);
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.geo.setIndex(index);
    this.mesh = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    this.mesh.frustumCulled = false;
    this.color = new THREE.Color(color);
    scene.add(this.mesh);
  }

  // life = how long each part of the ribbon stays visible (longer for heavy swings)
  update(dt, hilt, tip, active, color, life = 0.16) {
    const TRAIL_LIFE = life;
    this.color.set(color);
    for (const s of this.samples) s.age += dt;
    this.samples = this.samples.filter((s) => s.age < TRAIL_LIFE);
    if (active) {
      this.samples.push({ hilt: hilt.clone(), tip: tip.clone(), age: 0 });
      if (this.samples.length > TRAIL_SAMPLES) this.samples.shift();
    }
    const n = this.samples.length;
    for (let i = 0; i < n; i++) {
      const s = this.samples[i];
      const a = (1 - s.age / TRAIL_LIFE) * ((i + 1) / n); // newer + younger = brighter
      const k = i * 6;
      this.positions.set([s.hilt.x, s.hilt.y, s.hilt.z, s.tip.x, s.tip.y, s.tip.z], k);
      this.colors.set([this.color.r * a * 0.3, this.color.g * a * 0.3, this.color.b * a * 0.3,
                       this.color.r * a, this.color.g * a, this.color.b * a], k);
    }
    this.geo.setDrawRange(0, Math.max(0, n - 1) * 6);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }

  dispose() { this.scene.remove(this.mesh); this.geo.dispose(); }
}

// =============================================================================
// handleFx — plays one game event (sound + particles + popup text).
// Runs on the host AND on every online guest.
// =============================================================================
const SPELL_PARTICLE = { fireball: 'fire', ice: 'ice', lightning: 'electric', wind: 'wind', earth: 'dust', shadow: 'shadow', heal: 'heal', gravity: 'gravity', shield: 'arcane' };

export function handleFx(game, name, d) {
  const fx = game.effects;
  const f = d.id != null ? game.getFighter(d.id) : null;
  const local = game.localFighter;
  const involvesMe = local && (d.id === local.id || d.by === local.id);

  switch (name) {
    case 'sound':
      audio.play(d.name, d);
      break;
    case 'hit': // a sword or spell connected
      fx.emit('hit', d.x, d.y, d.z, 10, 0.2, null, d.color);
      fx.emit('spark', d.x, d.y, d.z, 6, 0.2);
      fx.burstLines(d.x, d.y, d.z, d.color ?? 0xffffff, d.heavy ? 16 : 10, d.heavy ? 1.2 : 0.8);
      fx.hitFlash(d.x, d.y, d.z, d.heavy ? 1.8 : 1.1);
      audio.play('hit', d);
      if (f) f.flash = 0.12;
      if (involvesMe) {
        game.shake(Math.min(0.7, 0.12 + (d.dmg ?? (d.heavy ? 15 : 8)) / 35)); // shake scales with damage
        // ANIME IMPACT FRAME: only on big hits, so it stays special
        if (d.heavy) game.ui?.impactFrame(0.07, d.color);
      }
      break;
    case 'block':
      fx.emit('spark', d.x, d.y, d.z, 18, 0.15);
      fx.burstLines(d.x, d.y, d.z, 0xffcc66, 8, 0.6);
      audio.play('clash', d);
      if (involvesMe) game.shake(0.06);
      break;
    case 'parry':
      fx.emit('bigSpark', d.x, d.y, d.z, 50, 0.2);
      fx.burstLines(d.x, d.y, d.z, 0xffee88, 20, 1.6);
      fx.ring(d.x, d.y, d.z, 0xffffcc, 2.2, 0.35, true);
      fx.flash(d.x, d.y, d.z, 0xffffee, 25, 0.25);
      audio.play('parry', d);
      game.ui?.popup(f, 'PARRY!', '#ffee66', true);
      if (involvesMe) { game.shake(0.4); game.ui?.impactFrame(0.09, 0xffffcc); }
      break;
    case 'guardBreak':
      if (f) { fx.emit('bigSpark', f.pos.x, 1.3, f.pos.z, 35, 0.3); fx.ring(f.pos.x, 0.05, f.pos.z, 0xff8844, 2.5, 0.4); }
      audio.play('guardBreak', d);
      game.ui?.popup(f, 'GUARD BREAK!', '#ff8844', true);
      if (f === local) game.shake(0.4);
      break;
    case 'popup':
      if (d.onlyOwner && (!local || d.id !== local.id)) break;
      game.ui?.popup(f, d.text, d.color, !d.small);
      break;
    case 'dmg':
      game.ui?.damageNumber(f, d.amount, d.color);
      break;
    case 'death':
      if (f) { fx.emit('bigSpark', f.pos.x, 1, f.pos.z, 40, 0.5, null, f.color); fx.ring(f.pos.x, 0.05, f.pos.z, f.color, 3, 0.6); }
      audio.play('death', f ? { x: f.pos.x, z: f.pos.z } : null);
      break;
    case 'throw': // a spell left the caster's hand
      audio.play({ fireball: 'fireball', ice: 'iceThrow', bolt: 'zapThrow', gravity: 'warp' }[d.kind], d);
      fx.emit({ fireball: 'fire', ice: 'iceBurst', bolt: 'electric', gravity: 'gravity' }[d.kind], d.x, d.y, d.z, 14, 0.2);
      break;
    case 'explode': // fireball impact: fireball + embers + smoke + shockwave + scorch mark
      fx.emit('fire', d.x, d.y, d.z, 45, 0.5, { x: 0, y: 1.2, z: 0 });
      fx.emit('ember', d.x, d.y, d.z, 25, 0.4, { x: 0, y: 2, z: 0 });
      fx.emit('spark', d.x, d.y, d.z, 20, 0.3);
      fx.emit('smoke', d.x, d.y, d.z, 16, 0.6);
      fx.ring(d.x, 0.06, d.z, 0xff7722, 2.2, 0.35);
      fx.flash(d.x, d.y, d.z, 0xff6622, 30, 0.3);
      fx.decal(d.x, d.z, 0x0a0503, 0.9 + Math.random() * 0.4, 8, 0.75);
      audio.play('explode', d);
      break;
    case 'shatter': // an ice blade breaks into shards
      fx.emit('shard', d.x, d.y, d.z, 18, 0.2);
      fx.emit('iceBurst', d.x, d.y, d.z, 8, 0.2);
      if (d.y < 0.5) fx.decal(d.x, d.z, 0x6fcfff, 0.5, 4, 0.25);
      audio.play('shatter', d);
      break;
    case 'zap': // the thunder bolt hits something
      fx.emit('electric', d.x, d.y, d.z, 40, 0.3);
      fx.emit('lightning', d.x, d.y, d.z, 25, 0.3);
      for (let i = 0; i < 4; i++) {
        const from = new THREE.Vector3(d.x, d.y, d.z);
        fx.arc(from, from.clone().add(new THREE.Vector3().randomDirection().multiplyScalar(1.2)), { width: 0.025, life: 0.18, rounds: 3, branches: false });
      }
      fx.flash(d.x, d.y, d.z, 0x99aaff, 35, 0.2);
      audio.play('thunder', d);
      break;
    case 'chain': { // lightning jumps from one enemy to another
      const a = new THREE.Vector3(d.ax, d.ay, d.az), b = new THREE.Vector3(d.bx, d.by, d.bz);
      fx.arc(a, b, { color: 0xbbccff, width: 0.05, life: 0.3 });
      fx.emit('electric', d.bx, d.by, d.bz, 25, 0.3);
      audio.play('zap', d);
      break;
    }
    case 'reflect':
      fx.emit('bigSpark', d.x, d.y, d.z, 30, 0.2);
      audio.play('parry', d);
      break;
    case 'freeze':
      if (f) { fx.emit('iceBurst', f.pos.x, 1, f.pos.z, 40, 0.6); fx.ring(f.pos.x, 0.05, f.pos.z, 0x88ddff, 1.8, 0.4); fx.decal(f.pos.x, f.pos.z, 0x9fe6ff, 1.2, 3, 0.35); }
      audio.play('freeze', d);
      game.ui?.popup(f, 'FROZEN!', '#88ddff', true);
      break;
    case 'wind': {
      // a crescent of air flies out + puffs of air in a cone + dust kicked up
      const fwd = new THREE.Vector3(Math.sin(d.yaw), 0, Math.cos(d.yaw));
      fx.windSlash(d.x + fwd.x * 0.8, d.z + fwd.z * 0.8, d.yaw, d.range ?? 5);
      for (let i = 0; i < 50; i++) {
        const a = d.yaw + (Math.random() - 0.5) * THREE.MathUtils.degToRad(d.angle);
        const sp = 9 + Math.random() * 7;
        fx.emit('wind', d.x + fwd.x * 0.6, 0.3 + Math.random() * 1.5, d.z + fwd.z * 0.6, 1, 0.3, { x: Math.sin(a) * sp, y: 0, z: Math.cos(a) * sp });
      }
      fx.emit('dust', d.x + fwd.x * 1.5, 0.1, d.z + fwd.z * 1.5, 20, 1.5, { x: fwd.x * 6, y: 0.5, z: fwd.z * 6 });
      audio.play('wind', d);
      if (d.id === local?.id) game.shake(0.2);
      break;
    }
    case 'shake':
      if (d.all || involvesMe) game.shake(d.amount);
      break;
    // ---- grapples, clashes, slams (Mortal Kombat / Battlegrounds style)
    case 'clash':
      fx.emit('bigSpark', d.x, d.y, d.z, 45, 0.15);
      fx.burstLines(d.x, d.y, d.z, 0xffdd88, 22, 1.4);
      fx.hitFlash(d.x, d.y, d.z, 2.2, 0xffeecc);
      fx.flash(d.x, d.y, d.z, 0xffcc88, 30, 0.2);
      audio.play('clash', d); audio.play('parry', d);
      game.ui?.popup(f, 'CLASH!', '#ffdd88', true);
      if (involvesMe) { game.shake(0.4); game.ui?.impactFrame(0.06); }
      break;
    case 'grab':
      audio.play('dodge', d);
      fx.emit('dust', d.x, 0.1, d.z, 8, 0.4);
      if (involvesMe) game.shake(0.15);
      break;
    case 'slam':
      fx.emit('dust', d.x, 0.15, d.z, 40, 1.2);
      fx.ring(d.x, 0.06, d.z, 0xd8c8b0, 2.6, 0.4);
      fx.burstLines(d.x, 0.3, d.z, 0xffffff, 16, 1.2);
      fx.decal(d.x, d.z, 0x0b0907, 1.1, 8, 0.6);
      audio.play('explode', d); audio.play('hit', d);
      game.ui?.popup(f, 'SLAM!', '#ff6644', true);
      if (involvesMe) { game.shake(0.6); game.ui?.impactFrame(0.08); }
      break;
    case 'wallSlam':
      fx.emit('dust', d.x, 1, d.z, 30, 0.8);
      fx.burstLines(d.x, 1.2, d.z, 0xffffff, 14, 1.0);
      audio.play('explode', d);
      game.ui?.popup(f, 'WALL SLAM!', '#ffaa66', true);
      if (involvesMe) game.shake(0.5);
      break;
    case 'combo':
      if (local && d.by === local.id) game.ui?.showCombo(d.n, d.scale);
      game.training?.onCombo(d);
      break;
    // ---- new magic powers
    case 'earthSlam':
      fx.ring(d.x, 0.06, d.z, 0xc8a060, 2.2, 0.35);
      fx.emit('dust', d.x, 0.1, d.z, 25, 1);
      audio.play('rumble', d);
      if (involvesMe) game.shake(0.3);
      break;
    case 'quakeHit':
      fx.emit('dust', d.x, 0.3, d.z, 20, 0.6);
      audio.play('rumble', d);
      break;
    case 'shadow':
      fx.emit('shadow', d.x, 1, d.z, 40, 0.8);
      fx.ring(d.x, 0.06, d.z, 0x9955ff, 1.5, 0.3);
      audio.play(d.arrive ? 'shadowIn' : 'shadowOut', d);
      break;
    case 'heal':
      fx.ring(d.x, 0.06, d.z, 0x66ff99, d.r ?? 3, 0.6);
      fx.emit('heal', d.x, 0.5, d.z, 40, 1);
      audio.play('chime', d);
      game.ui?.popup(f, '+HEAL', '#66ff99', true);
      break;
    case 'shieldUp':
      fx.emit('arcane', d.x, 1, d.z, 40, 1);
      audio.play('shield', d);
      if (f) f.shieldFlash = 0.5;
      break;
    case 'shieldHit':
      if (f) { f.shieldFlash = 0.4; fx.emit('arcane', f.pos.x, 1.1, f.pos.z, 12, 0.8); }
      audio.play('clash', f ? { x: f.pos.x, z: f.pos.z } : null);
      break;
    case 'shieldBreak':
      if (f) { fx.emit('arcane', f.pos.x, 1, f.pos.z, 60, 1.2); fx.ring(f.pos.x, 1, f.pos.z, 0x66ccff, 2, 0.35, true); }
      audio.play('shatter', f ? { x: f.pos.x, z: f.pos.z } : null);
      game.ui?.popup(f, 'SHIELD BROKEN', '#66ccff');
      break;
    case 'implode':
      fx.emit('gravity', d.x, d.y, d.z, 60, 0.4);
      fx.ring(d.x, d.y, d.z, 0xaa44ff, 3, 0.4, true);
      fx.flash(d.x, d.y, d.z, 0x9955ff, 40, 0.3);
      audio.play('explode', d);
      game.shake(0.25);
      break;
    // ---- arena hazards (hazards.js)
    case 'hazardWarn': case 'hazardBoom': case 'pillarCrack': case 'pillarBreak': case 'ringOut':
      hazardFx(game, name, d);
      break;
    // ---- new moves
    case 'land':
      fx.emit('dust', d.x, 0.1, d.z, d.hard ? 24 : 8, d.hard ? 0.9 : 0.4);
      if (d.hard) { fx.ring(d.x, 0.06, d.z, 0xd8c8b0, 1.8, 0.3); audio.play('rumble', d); }
      break;
    case 'launch':
      fx.emit('dust', d.x, 0.2, d.z, 20, 0.6, { x: 0, y: 3, z: 0 });
      fx.burstLines(d.x, 1, d.z, 0xffffff, 10, 1.2);
      game.ui?.popup(f, 'LAUNCH!', '#99ddff', true);
      audio.play('wind', d);
      break;
    case 'shock': // greatsword smash / plunging strike: the floor cracks
      fx.ring(d.x, 0.06, d.z, 0xffd8a0, d.small ? 1.8 : 3.2, 0.4);
      fx.emit('dust', d.x, 0.15, d.z, d.small ? 20 : 45, d.small ? 0.8 : 1.6);
      fx.emit('spark', d.x, 0.2, d.z, 14, 0.5);
      fx.decal(d.x, d.z, 0x0b0907, d.small ? 0.7 : 1.2, 6, 0.6);
      audio.play('rumble', d); audio.play('explode', d);
      if (involvesMe || !local || Math.hypot(local.pos.x - d.x, local.pos.z - d.z) < 6) game.shake(d.small ? 0.2 : 0.4);
      break;
    case 'iai': // katana quick-draw: a glint at the sheath, then the flash
      if (f) { const h = f.skel.worldPos('rHand'); fx.hitFlash(h.x, h.y, h.z, 1.6, 0xffffff); fx.emit('bigSpark', h.x, h.y, h.z, 8, 0.1); }
      audio.play('parry', f ? { x: f.pos.x, z: f.pos.z } : null);
      break;
    case 'iaiHit':
      fx.burstLines(d.x, d.y, d.z, 0xffffff, 28, 2.2);
      fx.flash(d.x, d.y, d.z, 0xffffff, 35, 0.2);
      game.ui?.popup(f, 'IAIDO!', '#ffffff', true);
      if (involvesMe) game.ui?.impactFrame(0.08);
      break;
    case 'riposte':
      fx.emit('bigSpark', d.x, d.y, d.z, 30, 0.2);
      fx.burstLines(d.x, d.y, d.z, 0xffee88, 18, 1.6);
      game.ui?.popup(f, 'RIPOSTE!', '#ffee66', true);
      if (involvesMe) { game.shake(0.35); game.ui?.impactFrame(0.07); }
      break;
    case 'enchant': {
      const spell = d.spell && SPELL_PARTICLE[d.spell];
      if (f && spell) {
        const seg = f.skel.swordSegment();
        for (let i = 0; i < 20; i++) {
          const k = i / 19;
          fx.emit(spell, seg.hilt.x + (seg.tip.x - seg.hilt.x) * k, seg.hilt.y + (seg.tip.y - seg.hilt.y) * k, seg.hilt.z + (seg.tip.z - seg.hilt.z) * k, 2, 0.08);
        }
      }
      audio.play('chime', f ? { x: f.pos.x, z: f.pos.z } : null);
      game.ui?.popup(f, 'ENCHANTED BLADE', '#ffcc66');
      break;
    }
    case 'enchantHit': {
      const kind = SPELL_PARTICLE[d.spell] ?? 'spark';
      const color = { fireball: 0xff7722, ice: 0x88ddff, lightning: 0xaabbff, wind: 0x66ffcc, earth: 0xc8a060, shadow: 0x9955ff, heal: 0x66ff99, gravity: 0xaa44ff, shield: 0x66ccff }[d.spell] ?? 0xffffff;
      fx.emit(kind, d.x, d.y, d.z, 30, 0.35);
      fx.burstLines(d.x, d.y, d.z, color, 12, 1.1);
      fx.ring(d.x, d.y, d.z, color, 1.2, 0.25, true);
      fx.flash(d.x, d.y, d.z, color, 25, 0.15);
      if (d.spell === 'lightning') { const a = new THREE.Vector3(d.x, d.y, d.z); fx.arc(a, a.clone().add(new THREE.Vector3(0, 1.2, 0)), { color, width: 0.03, life: 0.15, rounds: 3, branches: false }); }
      game.ui?.popup(f, { fireball: 'BURN', ice: 'CHILL', lightning: 'SHOCK', wind: 'GUST', earth: 'CRUSH', shadow: 'DRAIN', heal: 'DRAIN', gravity: 'PULL', shield: '+SHIELD' }[d.spell] ?? '', '#' + color.toString(16).padStart(6, '0'));
      break;
    }
    case 'waveBreak':
      fx.emit('spark', d.x, d.y, d.z, 16, 0.3);
      fx.burstLines(d.x, d.y, d.z, 0xffffff, 8, 0.8);
      break;
    case 'counter':
      game.ui?.popup(f, 'COUNTER!', '#ffcc44', true);
      if (involvesMe) game.shake(0.2);
      break;
    default:
      handleCinematicFx(game, name, d); // super moves, brutal strikes, finishers
  }
}
setFxHandler(handleFx);
