// =============================================================================
// ik.js — INVERSE KINEMATICS for the legs, and procedural foot planting.
//
// Normal animation ("forward kinematics") says: rotate the thigh this much,
// the shin that much -> the foot ends up somewhere.
// INVERSE kinematics goes the other way: "the foot must be HERE (on the
// ground) — work out the thigh and shin rotations." With 2 bones that's just
// the law of cosines (triangle math).
//
// FootPlanter keeps each foot glued to the floor while the body moves. When a
// foot gets too far from where it wants to be, it takes a quick STEP (an arc).
// That's how fighters "walk in stance": the hips slide, the feet follow.
// =============================================================================
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { ANKLE_HEIGHT } from './skeleton.js';

const _inv = new THREE.Matrix4();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _qIK = new THREE.Quaternion();
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();

/**
 * Bend a 2-bone chain (upper -> lower -> end) so `end` reaches targetW.
 * poleW = a point the knee should point toward (in front of the body).
 * weight 0..1 blends between the animation (0) and full IK (1).
 */
export function solveTwoBone(upper, lower, end, targetW, poleW, weight) {
  if (weight <= 0.001) return;
  upper.parent.updateWorldMatrix(true, false);
  _inv.copy(upper.parent.matrixWorld).invert();

  // Work in the space of the thigh's parent (the hips)
  const root = upper.position;                              // hip joint
  const target = targetW.clone().applyMatrix4(_inv);
  const pole = poleW.clone().applyMatrix4(_inv);
  const a = lower.position.length();                        // thigh length
  const b = end.position.length();                          // shin length

  const d = target.clone().sub(root);
  const dist = THREE.MathUtils.clamp(d.length(), 0.05, a + b - 0.001);
  const dHat = d.normalize();

  // Direction toward the pole, made perpendicular to the hip->foot line
  const p = pole.clone().sub(root);
  const pPerp = p.sub(dHat.clone().multiplyScalar(p.dot(dHat)));
  if (pPerp.lengthSq() < 1e-8) pPerp.set(0, 0, 1);
  pPerp.normalize();

  // Law of cosines: angle between thigh and the hip->foot line…
  const cosA = THREE.MathUtils.clamp((a * a + dist * dist - b * b) / (2 * a * dist), -1, 1);
  const alpha = Math.acos(cosA);
  // …and how much the knee bends
  const cosK = THREE.MathUtils.clamp((a * a + b * b - dist * dist) / (2 * a * b), -1, 1);
  const kneeBend = Math.PI - Math.acos(cosK);

  // Thigh direction: rotate the hip->foot line toward the pole by alpha
  const thighDir = dHat.clone().multiplyScalar(Math.cos(alpha)).addScaledVector(pPerp, Math.sin(alpha));

  // Build the thigh's rotation from 3 axes: its -Y points down the thigh,
  // its +Z points where the knee should face, X completes the set.
  _y.copy(thighDir).negate();
  _z.copy(pPerp).addScaledVector(thighDir, -pPerp.dot(thighDir)).normalize();
  _x.crossVectors(_y, _z);
  _m.makeBasis(_x, _y, _z);
  _qIK.setFromRotationMatrix(_m);
  upper.quaternion.slerp(_qIK, weight);

  // The shin just bends around X (positive = shin swings back, knee forward)
  _qIK.setFromAxisAngle(_x.set(1, 0, 0), kneeBend);
  lower.quaternion.slerp(_qIK, weight);
}

/** Rotate a bone so it faces `worldQuat` in world space (keeps feet flat). */
export function setWorldRotation(bone, worldQuat, weight) {
  bone.parent.updateWorldMatrix(true, false);
  bone.parent.getWorldQuaternion(_q);
  _qIK.copy(_q).invert().multiply(worldQuat);
  bone.quaternion.slerp(_qIK, weight);
}

// =============================================================================
// FootPlanter — remembers where each foot is planted and decides when to step
// =============================================================================
export class FootPlanter {
  constructor() {
    this.feet = {
      l: { plant: new THREE.Vector3(), from: new THREE.Vector3(), to: new THREE.Vector3(), t: 1, stepping: false, lift: 0 },
      r: { plant: new THREE.Vector3(), from: new THREE.Vector3(), to: new THREE.Vector3(), t: 1, stepping: false, lift: 0 },
    };
    this.initialized = false;
    this.onStep = null; // callback(side, position) when a foot lands
  }

  // Where each foot WANTS to be: a fighting stance (left foot forward)
  desired(side, pos, yaw, vel) {
    const f = side === 'l' ? { fwd: 0.24, right: -0.15 } : { fwd: -0.2, right: 0.15 };
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const rx = -Math.cos(yaw), rz = Math.sin(yaw);
    return new THREE.Vector3(
      pos.x + fx * f.fwd + rx * f.right + vel.x * 0.12, 0,
      pos.z + fz * f.fwd + rz * f.right + vel.z * 0.12);
  }

  snap(pos, yaw) {
    for (const s of ['l', 'r']) {
      const ft = this.feet[s];
      ft.plant.copy(this.desired(s, pos, yaw, new THREE.Vector3()));
      ft.stepping = false; ft.t = 1; ft.lift = 0;
    }
    this.initialized = true;
  }

  /** Force a foot to step to an exact spot (e.g. lead foot on a heavy attack). */
  forceStep(side, to) {
    const ft = this.feet[side];
    ft.from.copy(ft.plant); ft.to.copy(to); ft.t = 0; ft.stepping = true;
  }

  update(dt, pos, yaw, vel) {
    if (!this.initialized) this.snap(pos, yaw);
    const A = CONFIG.ANIM;
    const speed = Math.hypot(vel.x, vel.z);
    const stepTime = Math.max(0.11, A.STEP_TIME - speed * 0.015);
    for (const s of ['l', 'r']) {
      const ft = this.feet[s];
      const other = this.feet[s === 'l' ? 'r' : 'l'];
      const want = this.desired(s, pos, yaw, vel);
      // teleported (new round)? just put the feet down
      if (ft.plant.distanceTo(want) > 2.5) { this.snap(pos, yaw); return; }
      if (!ft.stepping && !other.stepping && ft.plant.distanceTo(want) > A.STEP_DISTANCE) {
        ft.from.copy(ft.plant);
        ft.to.copy(want).addScaledVector(vel, 0.1);  // aim a little ahead when moving
        ft.t = 0; ft.stepping = true;
      }
      if (ft.stepping) {
        ft.t = Math.min(1, ft.t + dt / stepTime);
        const e = ft.t * ft.t * (3 - 2 * ft.t);
        ft.plant.lerpVectors(ft.from, ft.to, e);
        ft.lift = Math.sin(Math.PI * ft.t) * A.STEP_HEIGHT;   // foot arcs up and down
        if (ft.t >= 1) { ft.stepping = false; ft.lift = 0; this.onStep?.(s, ft.plant); }
      }
    }
  }

  /** World-space IK target (ankle) for a foot. */
  target(side) {
    const ft = this.feet[side];
    return new THREE.Vector3(ft.plant.x, ANKLE_HEIGHT + ft.lift, ft.plant.z);
  }
}
