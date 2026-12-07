// =============================================================================
// ragdoll.js — a floppy physics body for knocked-out fighters.
//
// VERLET PHYSICS in 3 steps, every frame:
//   1. Each POINT (joint) keeps its current and previous position. Its speed
//      is simply (current - previous). Add gravity and move it.
//   2. STICKS connect points (thigh = hip->knee…). If a stick got too long or
//      too short, push both ends back to the right length. Repeat a few times.
//   3. Keep points above the floor (with friction) and inside the arena.
// No physics engine needed! We then draw capsules between the points.
// =============================================================================
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { LIMB_R, TORSO_R, HEAD_R } from './skeleton.js';

const GRAVITY = -14;

// The joints we simulate, and which bone (or sword tip) each comes from
const POINTS = ['head', 'neck', 'pelvis', 'lSh', 'lElb', 'lHand', 'rSh', 'rElb', 'rHand', 'lKnee', 'lFoot', 'rKnee', 'rFoot', 'tip'];
const SOURCE = {
  head: 'headCenter', neck: 'neck', pelvis: 'hips', lSh: 'lUpperArm', lElb: 'lForearm', lHand: 'lHand',
  rSh: 'rUpperArm', rElb: 'rForearm', rHand: 'rHand', lKnee: 'lShin', lFoot: 'lFoot', rKnee: 'rShin', rFoot: 'rFoot', tip: 'swordTip',
};
// Drawn sticks: [a, b, radius]
const BODY = [
  ['pelvis', 'neck', TORSO_R], ['lSh', 'lElb', LIMB_R], ['lElb', 'lHand', LIMB_R * 0.95], ['rSh', 'rElb', LIMB_R], ['rElb', 'rHand', LIMB_R * 0.95],
  ['pelvis', 'lKnee', LIMB_R * 1.08], ['lKnee', 'lFoot', LIMB_R], ['pelvis', 'rKnee', LIMB_R * 1.08], ['rKnee', 'rFoot', LIMB_R],
];
// Extra invisible sticks that keep the torso/head from folding up
const BRACES = [['neck', 'head'], ['pelvis', 'head'], ['lSh', 'rSh'], ['lSh', 'neck'], ['rSh', 'neck'], ['lSh', 'pelvis'], ['rSh', 'pelvis'],
  ['rHand', 'tip'], ['rElb', 'tip'], ['lKnee', 'rKnee']];

export class Ragdoll {
  /**
   * skeleton: the fighter's Skeleton (to read joint positions from)
   * impulse: THREE.Vector3 velocity to throw the body with (from the last hit)
   */
  constructor(scene, skeleton, impulse, pillars) {
    this.scene = scene;
    this.pillars = pillars;
    this.time = 0;
    this.p = {};
    const tmp = new THREE.Vector3();
    for (const name of POINTS) {
      const src = SOURCE[name];
      let pos;
      if (src === 'headCenter') pos = skeleton.bones.head.localToWorld(tmp.set(0, HEAD_R, 0)).clone();
      else if (src === 'swordTip') pos = skeleton.swordSegment().tip;
      else pos = skeleton.worldPos(src);
      // upper body gets more of the hit than the feet -> it topples over
      const k = THREE.MathUtils.clamp(pos.y / 1.6, 0.2, 1.2);
      const v = impulse.clone().multiplyScalar(k).add(new THREE.Vector3((Math.random() - 0.5) * 0.6, 0, (Math.random() - 0.5) * 0.6));
      this.p[name] = { pos, prev: pos.clone().addScaledVector(v, -1 / 60), r: name === 'head' ? HEAD_R : 0.07 };
    }
    // remember every stick's rest length
    this.sticks = [...BODY, ...BRACES].map(([a, b]) => ({ a, b, len: this.p[a].pos.distanceTo(this.p[b].pos) }));

    // meshes: unit cylinders scaled to each stick + a ball at each joint
    this.group = new THREE.Group();
    this.mat = skeleton.bodyMat;
    this.segs = BODY.map(([a, b, r]) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 10), this.mat);
      m.castShadow = true;
      this.group.add(m);
      return { a, b, m };
    });
    this.balls = ['neck', 'pelvis', 'lElb', 'rElb', 'lKnee', 'rKnee', 'lHand', 'rHand', 'lFoot', 'rFoot', 'lSh', 'rSh'].map((n) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(n === 'neck' || n === 'pelvis' ? TORSO_R : LIMB_R, 10, 8), this.mat);
      this.group.add(m);
      return { n, m };
    });
    this.head = new THREE.Mesh(new THREE.SphereGeometry(HEAD_R, 20, 14), this.mat);
    this.head.castShadow = true;
    this.group.add(this.head);
    this.sword = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, 1), skeleton.swordMat);
    this.group.add(this.sword);
    scene.add(this.group);
    this.draw();
  }

  update(dt) {
    if (dt <= 0) return;
    this.time += dt;
    if (this.time > 6) return; // asleep: it has settled
    dt = Math.min(dt, 1 / 30);
    // 1) move points
    for (const n of POINTS) {
      const pt = this.p[n];
      const vx = (pt.pos.x - pt.prev.x) * 0.995, vy = (pt.pos.y - pt.prev.y) * 0.995, vz = (pt.pos.z - pt.prev.z) * 0.995;
      pt.prev.copy(pt.pos);
      pt.pos.x += vx; pt.pos.y += vy + GRAVITY * dt * dt; pt.pos.z += vz;
    }
    // 2) satisfy sticks (several passes = stiffer body)
    for (let it = 0; it < 8; it++) {
      for (const s of this.sticks) {
        const A = this.p[s.a].pos, B = this.p[s.b].pos;
        const dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z;
        const d = Math.hypot(dx, dy, dz) || 1e-6;
        const diff = (d - s.len) / d / 2;
        A.x += dx * diff; A.y += dy * diff; A.z += dz * diff;
        B.x -= dx * diff; B.y -= dy * diff; B.z -= dz * diff;
      }
      // 3) floor + arena wall + pillars
      for (const n of POINTS) {
        const pt = this.p[n];
        if (pt.pos.y < pt.r) {
          pt.pos.y = pt.r;
          // friction: kill most of the sideways speed while touching the floor
          pt.prev.x = pt.pos.x - (pt.pos.x - pt.prev.x) * 0.6;
          pt.prev.z = pt.pos.z - (pt.pos.z - pt.prev.z) * 0.6;
          if (pt.prev.y < pt.pos.y) pt.prev.y = pt.pos.y + (pt.pos.y - pt.prev.y) * 0.3; // small bounce
        }
        const R = CONFIG.ARENA_RADIUS - 0.1, d = Math.hypot(pt.pos.x, pt.pos.z);
        if (d > R) { pt.pos.x *= R / d; pt.pos.z *= R / d; }
        for (const pl of this.pillars) {
          if (pl.broken) continue;
          const px = pt.pos.x - pl.x, pz = pt.pos.z - pl.z, pd = Math.hypot(px, pz), min = pl.r + pt.r;
          if (pd < min && pd > 1e-4) { pt.pos.x = pl.x + px / pd * min; pt.pos.z = pl.z + pz / pd * min; }
        }
      }
    }
    this.draw();
  }

  draw() {
    const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
    for (const s of this.segs) {
      const A = this.p[s.a].pos, B = this.p[s.b].pos;
      dir.subVectors(B, A);
      const len = dir.length();
      s.m.position.copy(A).add(B).multiplyScalar(0.5);
      s.m.quaternion.setFromUnitVectors(up, dir.normalize());
      s.m.scale.set(1, len, 1);
    }
    for (const b of this.balls) b.m.position.copy(this.p[b.n].pos);
    this.head.position.copy(this.p.head.pos);
    const h = this.p.rHand.pos, t = this.p.tip.pos;
    dir.subVectors(t, h);
    this.sword.position.copy(h).add(t).multiplyScalar(0.5);
    this.sword.scale.set(1, 1, dir.length());
    this.sword.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.normalize());
  }

  // Points of the body (used by finisher effects)
  points() { return POINTS.map((n) => this.p[n].pos); }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
  }
}
