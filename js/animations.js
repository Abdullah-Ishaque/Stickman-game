// =============================================================================
// animations.js — every animation CLIP the stickman can play.
//
// A CLIP is a list of KEYFRAMES. Each keyframe says "at time t, the body looks
// like THIS pose", plus an EASING that shapes how we arrive there:
//   linear        – constant speed
//   easeIn        – starts slow, ends fast (falling, wind-up release)
//   easeOut       – starts fast, ends slow (snapping into a pose)
//   easeInOutCubic– slow -> fast -> slow (smooth swings)
//   back          – overshoots the pose a little, then settles (follow-through!)
//
// Clips also contain EVENTS at exact times, e.g.
//   hitboxOn / hitboxOff – when the sword can hit (drives combat!)
//   spawnSpell           – when the magic leaves the hand
//   footstep / leadStep  – feet
//
// POSES are written with friendly joint names (torsoX, rShX, …) and converted
// to bone rotations by toBones(). Joint meanings:
//   torsoX: lean forward(+)   torsoY: twist left(+)   torsoZ: lean right(+)
//   headX: nod down(+)        headY: turn left(+)
//   rShX/lShX: arm forward(-) rShY: right arm swings left(+)  rShZ/lShZ: arm out to the side(+)
//   rElb/lElb: bend elbow(-)  wrist: tilt the sword (0 = across the forearm, ~1.5 = in line)
//   wristY: spin the sword around the forearm (twirls)
//   lHip/rHip: leg forward(-) lKnee/rKnee: bend knee(+)   hipsY: crouch(-)
//   hipsRotX: pitch the whole body (flips, knockdowns)    hipX/hipZ: shift the pelvis
// =============================================================================
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { BONE_NAMES, HIPS_HEIGHT } from './skeleton.js';

// ---------------------------------------------------------------- easing
export const EASE = {
  linear: (t) => t,
  easeIn: (t) => t * t,
  easeOut: (t) => 1 - (1 - t) * (1 - t),
  easeInOut: (t) => t * t * (3 - 2 * t),
  easeInOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  back: (t) => { const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }, // overshoot
  backIn: (t) => { const c = 1.7; return (c + 1) * t * t * t - c * t * t; },                      // pull back first
};

// ---------------------------------------------------------------- poses
// The fighting STANCE: knees bent, leaning in, guard up (sword ready, fist up).
const STANCE = {
  torsoX: 0.32, torsoY: 0.15, torsoZ: 0, headX: -0.25, headY: 0,
  rShX: -0.6, rShY: 0, rShZ: 0.25, rElb: -1.35, wrist: 0.45, wristY: 0,
  lShX: -0.95, lShY: 0.25, lShZ: 0.15, lElb: -1.8,
  lHip: -0.55, lKnee: 0.65, rHip: 0.3, rKnee: 0.55, hipsY: -0.16,
  hipsRotX: 0, hipsYaw: 0, hipX: 0, hipZ: 0,
};
export const pose = (p) => ({ ...STANCE, ...p });

export const POSES = {
  stance: STANCE,
  // ----- sword attacks: WINDUP (anticipation: hips & shoulders twist away) and END
  light1_windup: pose({ torsoX: 0.15, torsoY: -0.7, rShX: -1.3, rShY: -1.5, rShZ: 0, rElb: -0.15, wrist: 1.45 }),
  light1_end:    pose({ torsoY: 0.7,  rShX: -1.3, rShY: 1.1,  rShZ: 0, rElb: -0.15, wrist: 1.45, torsoX: 0.25, lShX: -0.3, lShZ: 0.7, lElb: -0.6 }),
  light2_windup: pose({ torsoX: 0.15, torsoY: 0.6,  rShX: -1.25, rShY: 1.3, rShZ: 0, rElb: -0.5, wrist: 1.45 }),
  light2_end:    pose({ torsoY: -0.7, rShX: -1.25, rShY: -1.4, rShZ: 0, rElb: -0.1, wrist: 1.45, torsoX: 0.25, lShX: -0.4, lShZ: 0.8, lElb: -0.5 }),
  light3_windup: pose({ torsoX: -0.25, torsoY: 0, rShX: -3.0, rShY: 0.0, rShZ: 0, rElb: -0.6, wrist: 1.3, lShX: -1.2, hipsY: -0.08 }),
  light3_end:    pose({ torsoX: 0.35, torsoY: 0, rShX: -0.9, rShY: 0.08, rShZ: 0, rElb: -0.1, wrist: 1.5, lHip: -0.6, lKnee: 0.6, hipsY: -0.2 }),
  heavy_windup:  pose({ torsoY: -1.2, torsoX: 0.05, rShX: -1.35, rShY: -1.7, rShZ: 0, rElb: -0.1, wrist: 1.5,
                        lShX: -1.0, lShZ: 0.9, hipsY: -0.22 }),
  heavy_end:     pose({ torsoY: 1.1, torsoX: 0.25, rShX: -1.35, rShY: 1.3, rShZ: 0, rElb: -0.1, wrist: 1.5, lShZ: 0.9, hipsY: -0.25 }),
  // ----- sword techniques
  // (thrust_windup / thrust_end are below with the super move pieces)
  rising_windup: pose({ torsoX: 0.55, torsoY: -0.5, rShX: 0.35, rShY: -0.35, rShZ: 0.15, rElb: -0.2, wrist: 1.5, lShX: -0.6, hipsY: -0.36 }),
  rising_end:    pose({ torsoX: -0.3, torsoY: 0.3, rShX: -2.7, rShY: 0.15, rShZ: 0, rElb: -0.1, wrist: 1.4, lShX: -0.2, lShZ: 0.8, hipsY: -0.04, headX: -0.4 }),
  spin_windup:   pose({ torsoX: 0.2, torsoY: -0.6, rShX: -1.4, rShY: -1.3, rShZ: 0, rElb: -0.1, wrist: 1.5, lShX: -0.4, lShZ: 1.0, hipsY: -0.26 }),
  spin_end:      pose({ torsoX: 0.2, torsoY: 0.1, hipsYaw: Math.PI * 2, rShX: -1.4, rShY: -0.3, rShZ: 0, rElb: -0.1, wrist: 1.5, lShX: -0.4, lShZ: 1.0, hipsY: -0.26 }),
  dash_windup:   pose({ torsoX: 0.6, torsoY: -0.9, rShX: -1.2, rShY: -1.6, rShZ: 0, rElb: -0.2, wrist: 1.5, lShX: 0.3, lShZ: 0.5, hipsY: -0.34, headX: -0.5 }),
  dash_end:      pose({ torsoX: 0.45, torsoY: 0.85, rShX: -1.25, rShY: 1.25, rShZ: 0, rElb: -0.1, wrist: 1.5, lShX: 0.4, lShZ: 0.6, hipsY: -0.3, headX: -0.4 }),
  cleave_windup: pose({ torsoX: -0.35, torsoY: 0, rShX: -3.15, rShY: 0.05, rShZ: 0, rElb: -0.5, wrist: 1.3, lShX: -2.7, lShZ: 0.2, lElb: -0.6, hipsY: -0.04 }),
  cleave_end:    pose({ torsoX: 0.6, torsoY: 0, rShX: -0.75, rShY: 0.08, rShZ: 0, rElb: -0.05, wrist: 1.5, lShX: -0.9, lElb: -0.3, hipsY: -0.42 }),
  // ----- kicks (leg FK — the kicking leg is posed, IK is off)
  kick_windup:    pose({ torsoX: -0.1, rHip: -1.35, rKnee: 2.0, lHip: 0.05, lKnee: 0.25, lShX: -0.9, lElb: -1.6, hipsY: -0.08 }),
  kick_end:       pose({ torsoX: -0.4, headX: 0.1, rHip: -1.7, rKnee: 0.05, lHip: 0.1, lKnee: 0.2, lShX: -0.4, lShZ: 0.6, lElb: -0.8, rShX: 0.2, rShZ: 0.5, hipsY: -0.04 }),
  sweep_windup:   pose({ torsoX: 0.45, hipsYaw: -1.6, rHip: -1.45, rKnee: 0.15, lHip: -1.25, lKnee: 2.1, lShX: -0.4, lShZ: 0.5, rShX: 0.3, rShZ: 0.6, hipsY: -0.5 }),
  sweep_end:      pose({ torsoX: 0.45, hipsYaw: 1.7, rHip: -1.45, rKnee: 0.15, lHip: -1.25, lKnee: 2.1, lShX: -0.4, lShZ: 0.5, rShX: 0.3, rShZ: 0.6, hipsY: -0.5 }),
  flykick_windup: pose({ torsoX: 0.4, lHip: -0.9, lKnee: 1.6, rHip: -0.6, rKnee: 1.6, lShX: 0.5, rShX: 0.5, hipsY: -0.35 }),
  flykick_end:    pose({ torsoX: -0.45, headX: 0.15, rHip: -1.55, rKnee: 0.0, lHip: -0.4, lKnee: 2.0, lShX: 0.4, lShZ: 0.7, rShX: 0.5, rShZ: 0.6, hipsY: 0.55 }),
  // ----- grab & throw
  grab_reach:  pose({ torsoX: 0.4, lShX: -1.5, lShZ: 0.05, lElb: -0.3, rShX: -1.4, rShZ: 0.05, rElb: -0.4, wrist: 2.4, hipsY: -0.22 }),
  throw_lift:  pose({ torsoX: -0.3, headX: -0.4, lShX: -2.8, lShZ: 0.15, lElb: -0.4, rShX: -2.7, rShZ: 0.15, rElb: -0.4, wrist: 2.4, hipsY: -0.08 }),
  throw_slam:  pose({ torsoX: 0.9, headX: 0.2, lShX: -0.8, lShZ: 0.1, lElb: -0.1, rShX: -0.7, rShZ: 0.1, rElb: -0.2, wrist: 2.4, hipsY: -0.45 }),
  thrown_lift: pose({ hipsRotX: 0.45, torsoX: -0.3, headX: -0.4, rShX: -2.2, rShZ: 0.9, lShX: -2.0, lShZ: 1.0, lHip: 0.3, rHip: -0.3, lKnee: 0.5, rKnee: 0.9, hipsY: 0.6 }),
  thrown_over: pose({ hipsRotX: -0.9, torsoX: -0.3, headX: 0.5, rShX: -2.6, rShZ: 1.1, lShX: -2.5, lShZ: 1.2, lHip: -0.7, rHip: -0.2, lKnee: 1.0, rKnee: 0.5, hipsY: 0.9 }),
  // ----- clash recoil & taunt
  clash:   pose({ torsoX: -0.45, headX: -0.3, rShX: -2.5, rShY: -0.4, rShZ: 0.6, rElb: -0.4, wrist: 1.0, lShX: -0.2, lShZ: 0.9, hipsY: -0.1 }),
  taunt1:  pose({ torsoX: -0.2, headX: -0.25, lShX: -0.3, lShZ: 0.95, lElb: -0.4, rShX: -1.2, rShZ: 0.55, rElb: -0.5, wrist: 1.5, hipsY: -0.02 }),
  taunt2:  pose({ torsoX: 0.15, torsoY: 0.3, headX: -0.1, lShX: -1.4, lShZ: 0.2, lElb: -0.05, rShX: -1.5, rShY: 0.1, rShZ: 0, rElb: -0.02, wrist: 1.5, hipsY: -0.12 }),
  // ----- defense
  block:  pose({ torsoY: 0.25, rShX: -1.2, rShY: 0.9, rShZ: 0, rElb: -1.0, wrist: 0.1, lShX: -0.9, lShY: -0.6, lElb: -1.4, hipsY: -0.2 }),
  parry:  pose({ torsoY: 0.45, rShX: -1.6, rShY: 0.9, rShZ: 0, rElb: -0.6, wrist: 0.3, lShX: -0.3, lShZ: 0.8, hipsY: -0.14 }),
  whiff:  pose({ torsoY: 0.55, torsoX: 0.1, rShX: -1.0, rShY: 1.2, rShZ: 0.1, rElb: -0.4, wrist: 0.6, lShX: -0.1, lShZ: 0.9, headX: 0.1 }),
  // ----- magic: CHARGE (gather power) then THROW (release + follow-through)
  fireball_charge: pose({ torsoY: 0.55, torsoX: -0.05, lShX: -2.2, lShZ: 0.35, lElb: -1.9, rShX: 0.2, rShZ: 0.5, rElb: -0.7, hipsY: -0.14 }),
  fireball_throw:  pose({ torsoY: -0.65, torsoX: 0.3, lShX: -1.6, lShZ: 0, lElb: -0.05, rShX: 0.45, rShZ: 0.55, rElb: -0.5, hipsY: -0.16 }),
  ice_charge:      pose({ torsoX: -0.25, headX: -0.35, lShX: -2.7, lShZ: 0.55, lElb: -0.2, rShX: -2.5, rShZ: 0.5, rElb: -0.3, wrist: 1.4, hipsY: -0.08 }),
  ice_throw:       pose({ torsoX: 0.25, torsoY: -0.35, lShX: -1.6, lShZ: 0.05, lElb: -0.02, rShX: -0.3, rShZ: 0.7, rElb: -0.4, hipsY: -0.12 }),
  lightning_charge: pose({ torsoY: 0.65, torsoX: -0.25, lShX: -2.95, lShZ: 0.2, lElb: -1.05, rShX: -0.9, rShZ: 0.35, rElb: -0.4, hipsY: -0.12 }),
  lightning_throw: pose({ torsoY: -0.7, torsoX: 0.5, lShX: -1.25, lShZ: 0, lElb: -0.05, rShX: 0.5, rShZ: 0.6, rElb: -0.4, hipsY: -0.2 }),
  earth_charge:    pose({ torsoX: -0.2, headX: -0.3, lShX: -2.8, lShZ: 0.3, lElb: -0.6, rShX: -2.6, rShZ: 0.3, rElb: -0.6, wrist: 1.4, hipsY: -0.06 }),
  earth_throw:     pose({ torsoX: 0.95, headX: 0.2, lShX: -0.5, lShZ: 0.2, lElb: 0, rShX: -0.4, rShZ: 0.3, rElb: -0.2, wrist: 2.3, hipsY: -0.5 }),
  shadow_charge:   pose({ torsoX: 0.7, headX: -0.4, rShX: 0.7, rShZ: 0.3, rElb: -0.3, wrist: 1.6, lShX: 0.7, lShZ: 0.3, lElb: -0.3, hipsY: -0.45 }),
  shadow_throw:    pose({ torsoX: 0.5, torsoY: -0.6, rShX: -1.2, rShY: -1.4, rShZ: 0, rElb: -0.2, wrist: 1.5, lShX: 0.3, hipsY: -0.35 }),
  heal_charge:     pose({ torsoX: 0.2, headX: 0.4, lShX: -0.9, lShY: -0.5, lElb: -2.2, rShX: -0.7, rShY: 0.4, rElb: -1.8, wrist: 0.2, hipsY: -0.1 }),
  heal_throw:      pose({ torsoX: -0.3, headX: -0.5, lShX: -2.5, lShZ: 0.8, lElb: -0.1, rShX: -2.2, rShZ: 0.8, rElb: -0.2, wrist: 1.4, hipsY: -0.02 }),
  gravity_charge:  pose({ torsoY: 0.6, torsoX: 0.1, lShX: -0.5, lShY: -0.7, lElb: -1.2, rShX: 0.1, rShZ: 0.4, hipsY: -0.2 }),
  gravity_throw:   pose({ torsoY: -0.4, torsoX: 0.3, lShX: -1.55, lShZ: 0.05, lElb: -0.05, rShX: -0.2, rShZ: 0.6, hipsY: -0.18 }),
  shield_charge:   pose({ torsoX: 0.25, lShX: -1.4, lShY: -0.9, lElb: -1.5, rShX: -1.4, rShY: 0.9, rElb: -1.4, wrist: 0.3, hipsY: -0.22 }),
  shield_throw:    pose({ torsoX: -0.15, headX: -0.2, lShX: -0.5, lShZ: 1.3, lElb: -0.1, rShX: -0.5, rShZ: 1.3, rElb: -0.2, wrist: 1.2, hipsY: -0.08 }),
  wind_charge:     pose({ torsoY: -0.75, lShX: -1.4, lShY: -1.1, lShZ: 0, lElb: -0.6, rShX: 0.1, rShZ: 0.5, hipsY: -0.15 }),
  wind_throw:      pose({ torsoY: 0.6, torsoX: 0.2, lShX: -1.45, lShY: 1.0, lShZ: 0, lElb: -0.05, rShX: 0.2, rShZ: 0.6, hipsY: -0.18 }),
  // ----- getting hit (direction matters!)
  hit_head:  pose({ torsoX: -0.35, headX: -0.95, headY: 0.2, rShX: -0.2, rShZ: 0.7, lShX: -0.3, lShZ: 0.9, rElb: -0.6, hipsY: -0.12 }),
  hit_body:  pose({ torsoX: 0.85, headX: 0.35, rShX: -0.3, rShZ: 0.4, rElb: -1.2, lShX: -0.5, lShZ: 0.2, lElb: -1.9, hipsY: -0.26 }),
  hit_left:  pose({ torsoY: -0.6, torsoZ: 0.45, headY: -0.4, headX: -0.2, rShZ: 0.9, lShZ: 0.6, lShX: -0.2, hipsY: -0.14 }),
  hit_right: pose({ torsoY: 0.7, torsoZ: -0.45, headY: 0.4, headX: -0.2, rShZ: 0.8, rShX: -0.2, lShZ: 1.0, hipsY: -0.14 }),
  stagger:   pose({ torsoX: -0.45, headX: -0.5, rShX: -0.6, rShZ: 1.1, rElb: -0.5, lShX: -0.7, lShZ: 1.2, lElb: -0.4, hipsY: -0.08 }),
  // dazed after being parried: sword arm knocked back over the head
  dazed1: pose({ torsoX: -0.3, torsoZ: 0.15, headX: -0.5, headY: 0.3, rShX: -2.9, rShY: -0.3, rShZ: 0.4, rElb: -0.3, wrist: 0.8,
                 lShX: 0.1, lShZ: 0.4, lElb: -0.3, hipsY: -0.06 }),
  dazed2: pose({ torsoX: -0.15, torsoZ: -0.15, headX: 0.6, headY: -0.4, rShX: -2.6, rShY: 0.2, rShZ: 0.6, rElb: -0.6, wrist: 0.8,
                 lShX: 0.2, lShZ: 0.3, lElb: -0.2, hipsY: -0.12 }),
  stunned1: pose({ torsoX: 0.55, headX: 0.7, headY: 0.3, rShX: 0.15, rShZ: 0.1, rElb: -0.2, wrist: 0.9, lShX: 0.15, lElb: -0.2, hipsY: -0.2 }),
  stunned2: pose({ torsoX: 0.45, torsoZ: 0.2, headX: 0.5, headY: -0.35, rShX: 0.1, rShZ: 0.2, rElb: -0.3, wrist: 0.9, lShX: 0.25, lElb: -0.2, hipsY: -0.16 }),
  // ----- knockdown (full-body FK; IK is off)
  kd_launch: pose({ hipsRotX: -0.7, torsoX: -0.3, headX: 0.5, rShX: -2.0, rShZ: 0.9, lShX: -1.8, lShZ: 1.0, lHip: -0.9, lKnee: 0.9, rHip: -0.4, rKnee: 0.5, hipsY: 0.35 }),
  kd_lie:    pose({ hipsRotX: -1.5, torsoX: -0.1, headX: 0.35, rShX: -0.5, rShZ: 1.1, lShZ: 1.2, lShX: -0.3, rElb: -0.4, lElb: -0.5,
                    lHip: -0.6, rHip: -0.2, lKnee: 0.9, rKnee: 0.4, hipsY: -0.78, hipZ: -0.2 }),
  kd_bounce: pose({ hipsRotX: -1.35, torsoX: -0.2, headX: 0.6, rShX: -0.9, rShZ: 1.0, lShZ: 1.1, lShX: -0.7, lHip: -1.0, rHip: -0.6, lKnee: 1.2, rKnee: 0.8, hipsY: -0.62, hipZ: -0.2 }),
  kd_rise:   pose({ hipsRotX: 0.25, torsoX: 0.5, headX: -0.2, rShX: 0.3, lShX: 0.4, lShZ: 0.4, lElb: -0.3, hipsY: -0.48, lHip: -1.5, lKnee: 2.1, rHip: -0.4, rKnee: 1.7 }),
  // ----- dodge flip (tuck)
  tuck:    pose({ torsoX: 1.1, headX: 0.7, rShX: -1.0, rElb: -1.6, lShX: -1.0, lElb: -1.6, lHip: -2.1, rHip: -2.0, lKnee: 2.4, rKnee: 2.4, hipsY: -0.3 }),
  // ----- locomotion
  sprint:  pose({ torsoX: 0.7, headX: -0.55, rShX: 0.5, rShZ: 0.3, rElb: -0.9, wrist: 1.6, lShX: 0.2, lElb: -1.4, hipsY: -0.12 }),
  // ----- intro / victory
  upright:  pose({ torsoX: 0.02, torsoY: 0, headX: 0, rShX: 0.35, rShZ: 0.15, rElb: -0.2, wrist: 2.7, lShX: 0, lShZ: 0.15, lElb: -0.2,
                   hipsY: 0, lHip: -0.08, rHip: 0.08, lKnee: 0.05, rKnee: 0.05 }),
  drawn:    pose({ torsoX: -0.1, torsoY: -0.2, headX: -0.2, rShX: -2.9, rShZ: 0.3, rElb: -0.2, wrist: 1.4, lShZ: 0.5, lElb: -0.4, hipsY: -0.04 }),
  twirl:    pose({ torsoY: -0.1, rShX: -1.2, rShZ: 0.55, rElb: -0.5, wrist: 1.5 }),
  victory:  pose({ torsoX: -0.15, headX: -0.35, rShX: -3.0, rShZ: 0.25, rElb: -0.15, wrist: 1.5, lShX: 0.1, lShZ: 0.5, lElb: -1.6, hipsY: -0.04 }),
  victory2: pose({ torsoX: -0.2, headX: -0.45, rShX: -3.05, rShZ: 0.2, rElb: -0.05, wrist: 1.5, lShX: -0.2, lShZ: 0.7, lElb: -1.9, hipsY: 0 }),
  // ----- super move pieces
  thrust_windup: pose({ torsoY: -0.6, torsoX: 0.1, rShX: -1.0, rShY: -0.9, rShZ: 0, rElb: -1.2, wrist: 1.5, lShX: -1.2, lElb: -0.3, hipsY: -0.24 }),
  thrust_end:    pose({ torsoY: 0.25, torsoX: 0.4, rShX: -1.45, rShY: 0.05, rShZ: 0, rElb: -0.02, wrist: 1.55, lShX: 0.3, lShZ: 0.6, hipsY: -0.3 }),
  burst_fire:      pose({ torsoX: 0.3, torsoY: -0.3, lShX: -1.6, lShZ: 0, lElb: -0.02, rShX: -1.4, rShY: 0.3, rShZ: 0, rElb: -0.1, wrist: 1.5, hipsY: -0.28 }),
  burst_ice:       pose({ torsoX: 0.85, headX: 0.1, rShX: -0.7, rShY: 0.2, rShZ: 0, rElb: -0.3, wrist: 2.5, lShX: -0.7, lShZ: 0.3, lElb: -0.5, hipsY: -0.42 }),
  burst_lightning: pose({ torsoX: -0.3, headX: -0.7, rShX: -3.05, rShZ: 0.1, rElb: -0.05, wrist: 1.55, lShX: -1.5, lElb: -0.1, hipsY: -0.1 }),
};

// The two poses that represent each magic power: [gathering it, unleashing it]
export const POWER_POSES = {
  fireball: ['fireball_charge', 'burst_fire'],
  ice: ['ice_charge', 'burst_ice'],
  lightning: ['lightning_charge', 'burst_lightning'],
  wind: ['wind_charge', 'wind_throw'],
  earth: ['earth_charge', 'earth_throw'],
  shadow: ['shadow_charge', 'shadow_throw'],
  heal: ['heal_charge', 'heal_throw'],
  gravity: ['gravity_charge', 'gravity_throw'],
  shield: ['shield_charge', 'shield_throw'],
};

// Extrapolate past `b` in the direction a -> b (used for FOLLOW-THROUGH overshoot)
export function beyond(a, b, k) {
  const o = {};
  for (const key in b) o[key] = b[key] + (b[key] - (a[key] ?? b[key])) * k;
  return o;
}
export function mix(a, b, k) {
  const o = {};
  for (const key in b) o[key] = (a[key] ?? b[key]) + (b[key] - (a[key] ?? b[key])) * k;
  return o;
}

// ---------------------------------------------------------------- pose -> bones
// Converts friendly joint values into Euler angles [x, y, z] for every bone.
// The torso twist/lean is SPREAD over hips, spine and chest (a real body bends
// along the whole spine, not at one point).
export function toBones(p) {
  return {
    hips:      [p.hipsRotX, p.torsoY * 0.4 + p.hipsYaw, 0],
    spine:     [p.torsoX * 0.45, p.torsoY * 0.3, p.torsoZ * 0.5],
    chest:     [p.torsoX * 0.55, p.torsoY * 0.3, p.torsoZ * 0.5],
    neck:      [p.headX * 0.4, p.headY * 0.4, 0],
    head:      [p.headX * 0.6, p.headY * 0.6, 0],
    lClav:     [0, 0, 0],
    lUpperArm: [p.lShX, p.lShY, p.lShZ],
    lForearm:  [p.lElb, 0, 0],
    lHand:     [0, 0, 0],
    rClav:     [0, 0, 0],
    rUpperArm: [p.rShX, p.rShY, -p.rShZ],
    rForearm:  [p.rElb, 0, 0],
    rHand:     [p.wrist, p.wristY, 0],
    lThigh:    [p.lHip, 0, 0],
    lShin:     [p.lKnee, 0, 0],
    lFoot:     [-(p.lHip + p.lKnee) * 0.5, 0, 0],
    rThigh:    [p.rHip, 0, 0],
    rShin:     [p.rKnee, 0, 0],
    rFoot:     [-(p.rHip + p.rKnee) * 0.5, 0, 0],
    _hipsPos:  [p.hipX, HIPS_HEIGHT + p.hipsY, p.hipZ],
  };
}

// ---------------------------------------------------------------- clip builder
/**
 * clip(name, keys, options)
 *   keys: [[time, pose, ease], ...]   (ease = how we ARRIVE at this key)
 *   options: { loop, ik (0..1 how much feet stay planted), chain (hip-led
 *              whip delays), events: [{t, name, ...data}] }
 */
export function clip(name, keys, opts = {}) {
  const tracks = {};
  for (const b of BONE_NAMES) tracks[b] = [];
  const hipsTrack = [];
  for (const [t, p, ease = 'easeInOut'] of keys) {
    const bones = toBones(p);
    for (const b of BONE_NAMES) tracks[b].push({ t, e: bones[b], ease });
    hipsTrack.push({ t, p: bones._hipsPos, ease });
  }
  const duration = keys[keys.length - 1][0];
  return {
    name, duration, tracks, hipsTrack,
    loop: !!opts.loop, ik: opts.ik ?? 1, chain: !!opts.chain,
    events: (opts.events ?? []).sort((a, b) => a.t - b.t),
  };
}

// ---------------------------------------------------------------- the clips
const C = CONFIG;
const S = POSES;
export const CLIPS = {};
const add = (c) => { CLIPS[c.name] = c; };

// ----- stance & locomotion
add(clip('stance', [
  [0, S.stance],
  [1.5, pose({ hipX: 0.035, torsoZ: -0.04, hipsY: -0.17 }), 'easeInOut'],   // shift weight right…
  [3.0, S.stance, 'easeInOut'],                                              // …and back
], { loop: true }));

add(clip('stance_walk', [
  [0, S.stance],
  [0.25, pose({ hipsY: -0.2 }), 'easeInOut'],
  [0.5, S.stance, 'easeInOut'],
], { loop: true }));

add(clip('twirl', [   // idle flourish: spin the sword twice around the forearm
  [0, S.stance],
  [0.3, S.twirl, 'easeOut'],
  [1.1, pose({ ...S.twirl, wristY: Math.PI * 4 }), 'easeInOut'],
  [1.6, pose({ wristY: Math.PI * 4 }), 'back'],
]));

{ // run cycle: full FK legs (IK off), big arm pumps
  const a = pose({ ...S.sprint, lHip: -1.1, lKnee: 0.5, rHip: 0.7, rKnee: 1.3, lShX: 0.6, rShX: -0.1, torsoY: 0.12 });
  const b = pose({ ...S.sprint, lHip: -0.2, lKnee: 1.6, rHip: 0.1, rKnee: 0.25, hipsY: -0.06, torsoY: 0 });
  const c = pose({ ...S.sprint, lHip: 0.7, lKnee: 1.3, rHip: -1.1, rKnee: 0.5, lShX: -0.4, rShX: 0.8, torsoY: -0.12 });
  const d = pose({ ...S.sprint, lHip: 0.1, lKnee: 0.25, rHip: -0.2, rKnee: 1.6, hipsY: -0.06, torsoY: 0 });
  add(clip('run', [[0, a], [0.15, b, 'linear'], [0.3, c, 'linear'], [0.45, d, 'linear'], [0.6, a, 'linear']],
    { loop: true, ik: 0, events: [{ t: 0.02, name: 'footstep' }, { t: 0.32, name: 'footstep' }] }));
}

// ----- sword attacks, built from config timings so events line up exactly
function attackClip(name) {
  const d = C.ATTACKS[name];
  const s = d.startup, a = d.active, r = d.recovery, T = s + a + r;
  const wind = S[name + '_windup'], end = S[name + '_end'];
  const coiled = beyond(end, wind, 0.06);      // anticipation: pull back a bit MORE before releasing
  const over = beyond(wind, end, 0.14);        // follow-through: travel past the target…
  const events = [{ t: s, name: 'hitboxOn' }, { t: s + a, name: 'hitboxOff' }];
  if (['heavy', 'light3', 'thrust', 'cleave', 'dash'].includes(name)) events.push({ t: s * 0.55, name: 'leadStep' });
  add(clip(name, [
    [0, S.stance],
    [s * 0.7, wind, 'easeOut'],
    [s, coiled, 'easeInOut'],
    [s + a, end, 'easeInOutCubic'],
    [s + a + r * 0.3, over, 'easeOut'],
    [s + a + r * 0.7, end, 'back'],            // …and settle back
    [T, S.stance, 'easeInOutCubic'],
  ], { chain: !d.limb, events, ik: name === 'spin' || d.limb ? 0 : 1 })); // spins and kicks move the legs themselves
}
Object.keys(C.ATTACKS).forEach(attackClip);

// The flying kick needs its own clip: crouch -> leap -> fly -> LAND
{
  const d = C.ATTACKS.flykick, s = d.startup, a = d.active, T = s + a + d.recovery;
  add(clip('flykick', [
    [0, S.stance],
    [s * 0.6, S.flykick_windup, 'easeOut'],
    [s, pose({ ...S.flykick_end, hipsY: 0.3, rKnee: 1.2 }), 'easeOut'],
    [s + a, S.flykick_end, 'easeOut'],
    [s + a + 0.18, pose({ ...S.flykick_end, hipsY: 0.15, rKnee: 0.8 }), 'linear'],
    [s + a + 0.3, pose({ hipsY: -0.32, lKnee: 1.1, rKnee: 1.0, torsoX: 0.5 }), 'easeIn'],     // land
    [T, S.stance, 'easeInOutCubic'],
  ], { ik: 0, events: [{ t: s, name: 'hitboxOn' }, { t: s + a, name: 'hitboxOff' }, { t: s + a + 0.3, name: 'land' }] }));
}

// ----- grab (a miss), throw (attacker) and thrown (victim)
{
  const T = C.THROW;
  add(clip('grab', [[0, S.stance], [T.startup, S.grab_reach, 'easeOut'], [T.startup + 0.15, S.grab_reach], [T.startup + T.whiff, S.stance, 'easeInOutCubic']]));
  add(clip('throw', [
    [0, S.stance], [0.15, S.grab_reach, 'easeOut'], [0.38, S.throw_lift, 'easeInOut'], [0.5, beyond(S.grab_reach, S.throw_lift, 0.08), 'easeOut'],
    [T.slam, S.throw_slam, 'easeIn'], [T.slam + 0.2, S.throw_slam], [T.duration, S.stance, 'easeInOutCubic'],
  ], { events: [{ t: T.slam, name: 'land' }] }));
  add(clip('thrown', [
    [0, S.stance], [0.15, S.hit_body, 'easeOut'], [0.38, S.thrown_lift, 'easeInOut'], [0.5, S.thrown_over, 'easeOut'],
    [T.slam, S.kd_lie, 'easeIn'],
  ], { ik: 0 }));
}
add(clip('clash', [[0, S.stance], [0.06, S.clash, 'easeOut'], [0.2, beyond(S.stance, S.clash, -0.2)], [C.CLASH.recoil + 0.1, S.stance, 'easeInOutCubic']]));
add(clip('taunt', [
  [0, S.stance], [0.3, S.taunt1, 'back'], [0.9, pose({ ...S.taunt1, wristY: Math.PI * 4 }), 'easeInOut'],
  [1.2, pose({ ...S.taunt2, wristY: Math.PI * 4 }), 'back'], [C.TAUNT.time, pose({ wristY: Math.PI * 4 }), 'easeInOutCubic'],
]));

// ----- defense
add(clip('block', [[0, S.stance], [0.08, S.block, 'easeOut'], [0.4, S.block]]));
add(clip('parry', [[0, S.stance], [0.06, S.parry, 'back'], [0.3, S.block, 'easeInOut']]));
add(clip('parry_whiff', [[0, S.parry], [0.12, S.whiff, 'easeOut'], [0.4, S.stance, 'easeInOut']]));

// ----- magic (spawnSpell fires at the exact release moment)
for (const spell of Object.keys(C.SPELLS)) {
  const sp = C.SPELLS[spell];
  const charge = S[spell + '_charge'], thr = S[spell + '_throw'];
  add(clip('cast_' + spell, [
    [0, S.stance],
    [sp.castTime, charge, 'easeOut'],
    [sp.castTime + 0.08, thr, 'back'],
    [sp.castTime + sp.castRecovery * 0.7, thr],
    [sp.castTime + sp.castRecovery + 0.15, S.stance, 'easeInOutCubic'],
  ], { chain: true, events: [{ t: sp.castTime, name: 'spawnSpell' }] }));
}

// ----- hit reactions (one per direction)
for (const dir of ['head', 'body', 'left', 'right']) {
  const p = S['hit_' + dir];
  add(clip('hit_' + dir, [
    [0, S.stance],
    [0.06, p, 'easeOut'],
    [0.22, mix(S.stance, p, 0.85)],
    [0.5, S.stance, 'easeInOutCubic'],
  ]));
}
add(clip('stagger', [ // stumbling back; IK makes the feet step as the body slides
  [0, S.stance],
  [0.07, S.stagger, 'easeOut'],
  [0.3, pose({ ...S.stagger, torsoX: -0.2, rShZ: 0.7, lShZ: 0.9 })],
  [C.STAGGER_TIME, S.stance, 'easeInOutCubic'],
]));

{ // knockdown: launch -> fall -> ground bounce -> lie -> get up
  const K = C.KNOCKDOWN, air = K.air, ground = air + K.ground, end = ground + K.getUp;
  add(clip('knockdown', [
    [0, S.stance],
    [0.12, S.kd_launch, 'easeOut'],
    [air, S.kd_lie, 'easeIn'],                 // gravity: speed up as we fall
    [air + 0.1, S.kd_bounce, 'easeOut'],       // bounce off the ground
    [air + 0.22, S.kd_lie, 'easeIn'],
    [ground, S.kd_lie],
    [ground + K.getUp * 0.5, S.kd_rise, 'easeInOut'],
    [end, S.stance, 'back'],
  ], { ik: 0, events: [{ t: air, name: 'land' }, { t: air + 0.22, name: 'land' }] }));
}

// ----- dodge = forward flip (the fighter turns to face the dodge direction first)
add(clip('flip', [
  [0, S.stance],
  [C.DODGE_TIME * 0.25, pose({ ...S.tuck, hipsRotX: Math.PI * 0.6, hipsY: 0.25 }), 'easeOut'],
  [C.DODGE_TIME * 0.6, pose({ ...S.tuck, hipsRotX: Math.PI * 1.45, hipsY: 0.3 }), 'linear'],
  [C.DODGE_TIME, pose({ hipsRotX: Math.PI * 2, hipsY: -0.3, lKnee: 1.0, rKnee: 1.0 }), 'easeOut'],
  [C.DODGE_TIME + 0.15, pose({ hipsRotX: Math.PI * 2 }), 'easeOut'],
], { ik: 0, events: [{ t: C.DODGE_TIME, name: 'land' }] }));

// ----- helpless loops
add(clip('dazed', [[0, S.dazed1], [0.55, S.dazed2, 'easeInOut'], [1.1, S.dazed1, 'easeInOut']], { loop: true }));
add(clip('dazed_in', [[0, S.parry], [0.1, beyond(S.parry, S.dazed1, 0.15), 'easeOut'], [0.35, S.dazed1, 'back']]));
add(clip('stunned', [[0, S.stunned1], [0.6, S.stunned2, 'easeInOut'], [1.2, S.stunned1, 'easeInOut']], { loop: true }));

// ----- round intro, victory
add(clip('intro', [
  [0, S.upright],
  [0.5, S.upright],
  [0.9, S.drawn, 'back'],                                         // draw the sword up
  [1.2, S.twirl, 'easeInOut'],
  [2.0, pose({ ...S.twirl, wristY: Math.PI * 4 }), 'easeInOut'],  // twirl twice
  [2.5, pose({ wristY: Math.PI * 4 }), 'back'],                   // snap into stance
  [3.0, pose({ wristY: Math.PI * 4 })],
], { events: [{ t: 2.5, name: 'leadStep' }] }));
add(clip('victory', [[0, S.stance], [0.4, S.victory, 'back'], [1.0, S.victory2, 'easeInOut'], [1.6, S.victory, 'easeInOut']], { loop: false }));
add(clip('victory_loop', [[0, S.victory], [0.6, S.victory2, 'easeInOut'], [1.2, S.victory, 'easeInOut']], { loop: true }));

// ----- super move: opener (must connect), then the 4-hit sequence per theme
{
  const o = C.SUPER.OPENER, T = o.startup + o.active + o.recovery;
  add(clip('super_open', [
    [0, S.stance],
    [o.startup * 0.8, S.thrust_windup, 'easeOut'],
    [o.startup, beyond(S.thrust_end, S.thrust_windup, 0.05)],
    [o.startup + o.active, S.thrust_end, 'easeIn'],
    [o.startup + o.active + o.recovery * 0.5, S.thrust_end],
    [T, S.stance, 'easeInOutCubic'],
  ], { chain: true, events: [{ t: o.startup, name: 'hitboxOn' }, { t: o.startup + o.active, name: 'hitboxOff' }] }));

  // ---------------------------------------------------------------------------
  // SUPER MOVES — one completely different choreography per magic power.
  // Each clip lists keyframes as [time, pose, ease]. Events:
  //   superPre (0.12 s before a blow: projectiles start flying, shadow teleports)
  //   superHit (the blow lands: damage + effects)
  // ---------------------------------------------------------------------------
  const P = (p) => pose(p);
  // extra poses used only by supers
  const X = {
    rpalm_charge: P({ torsoY: -0.6, rShX: 0.4, rShZ: 0.3, rElb: -1.8, wrist: 2.6, lShX: -1.2, lElb: -0.4, hipsY: -0.18 }),
    rpalm:        P({ torsoY: 0.65, torsoX: 0.3, rShX: -1.6, rShZ: 0, rElb: -0.05, wrist: 2.7, lShX: 0.3, lShZ: 0.5, hipsY: -0.2 }),
    twohand_back: P({ torsoY: 0.5, torsoX: -0.1, lShX: 0.3, lShY: -0.6, lElb: -1.4, rShX: 0.3, rShY: 0.6, rElb: -1.4, wrist: 2.6, hipsY: -0.28 }),
    rain1:        P({ torsoX: -0.3, headX: -0.5, lShX: -2.9, lShZ: 0.4, lElb: -0.1, rShX: -2.7, rShZ: 0.5, rElb: -0.2, wrist: 1.4, hipsY: -0.05 }),
    rain2:        P({ torsoX: -0.2, headX: -0.4, lShX: -2.6, lShZ: 0.7, lElb: -0.3, rShX: -2.4, rShZ: 0.7, rElb: -0.4, wrist: 1.4, hipsY: -0.1 }),
    sky1:         P({ torsoX: -0.3, headX: -0.8, rShX: -3.1, rShZ: 0.05, rElb: -0.02, wrist: 1.55, lShX: -0.3, lShZ: 0.9, hipsY: -0.06 }),
    sky2:         P({ torsoX: -0.25, headX: -0.6, rShX: -2.95, rShZ: 0.2, rElb: -0.1, wrist: 1.55, lShX: -0.6, lShZ: 1.1, hipsY: -0.12 }),
    spinA:        P({ torsoX: 0.1, hipsYaw: Math.PI * 2, rShX: -1.5, rShZ: 0.3, rElb: -0.05, wrist: 1.5, lShX: -1.5, lShZ: 0.3, lElb: -0.05, hipsY: -0.2 }),
    spinB:        P({ torsoX: 0.1, hipsYaw: Math.PI * 4, rShX: -1.5, rShZ: 0.3, rElb: -0.05, wrist: 1.5, lShX: -1.5, lShZ: 0.3, lElb: -0.05, hipsY: -0.2 }),
    gust_up:      P({ hipsYaw: Math.PI * 4, torsoX: -0.35, lShX: -2.9, lElb: -0.2, rShX: -3.0, rElb: -0.2, wrist: 1.4, hipsY: -0.02 }),
    gust_down:    P({ hipsYaw: Math.PI * 4, torsoX: 0.8, lShX: -0.6, lElb: -0.05, rShX: -0.6, rElb: -0.1, wrist: 1.6, hipsY: -0.48 }),
    leap:         P({ torsoX: -0.3, lShX: -2.8, rShX: -2.9, lElb: -0.6, rElb: -0.6, wrist: 1.4, lHip: -0.9, lKnee: 1.6, rHip: -0.4, rKnee: 1.8, hipsY: 0.7 }),
    pound:        P({ torsoX: 1.0, headX: 0.2, lShX: -0.4, lElb: 0, rShX: -0.4, rElb: -0.1, wrist: 2.4, lHip: -1.2, lKnee: 1.9, rHip: -0.3, rKnee: 1.5, hipsY: -0.55 }),
    float1:       P({ torsoX: -0.15, headX: -0.4, lShX: -2.4, lShZ: 0.9, lElb: -0.1, rShX: -2.2, rShZ: 0.9, rElb: -0.2, wrist: 1.4, lKnee: 0.6, rKnee: 0.9, hipsY: 0.35 }),
    float2:       P({ torsoX: 0.1, headX: -0.1, lShX: -1.5, lShZ: 0.3, lElb: -0.05, rShX: -1.4, rShZ: 0.3, rElb: -0.1, wrist: 1.4, lKnee: 0.8, rKnee: 0.6, hipsY: 0.3 }),
    g_up:         P({ torsoX: -0.25, headX: -0.3, lShX: -2.85, lShZ: 0.1, lElb: -0.15, rShX: 0.2, rShZ: 0.5, hipsY: -0.08 }),
    g_down:       P({ torsoX: 0.55, headX: 0.2, lShX: -0.35, lShZ: 0.2, lElb: -0.05, rShX: 0.3, rShZ: 0.5, hipsY: -0.38 }),
    g_crush:      P({ torsoY: 0.3, torsoX: 0.2, lShX: -1.6, lShY: 0.3, lElb: -0.8, rShX: -1.5, rShY: -0.3, rElb: -0.8, wrist: 2.4, hipsY: -0.25 }),
    orbs:         P({ torsoX: -0.1, lShX: -1.2, lShZ: 1.0, lElb: -0.3, rShX: -1.2, rShZ: 1.0, rElb: -0.3, wrist: 1.2, hipsY: -0.1 }),
  };
  const CHOREO = {
    // three alternating fireball palm strikes, then both hands unleash an inferno
    fireball: (h, D) => [
      [0, S.thrust_end], [h[0] - 0.14, S.fireball_charge, 'easeOut'], [h[0] - 0.02, S.fireball_throw, 'back'],
      [h[1] - 0.14, X.rpalm_charge, 'easeOut'], [h[1] - 0.02, X.rpalm, 'back'],
      [h[2] - 0.14, S.fireball_charge, 'easeOut'], [h[2] - 0.02, S.fireball_throw, 'back'],
      [h[3] - 0.25, X.twohand_back, 'easeOut'], [h[3], S.burst_fire, 'back'], [D - 0.2, S.burst_fire], [D, S.stance, 'easeInOutCubic']],
    // arms raised: blades of ice rain down; then a thrust shatters the frozen enemy
    ice: (h, D) => [
      [0, S.thrust_end], [0.2, X.rain1, 'easeOut'], [h[0], X.rain2], [h[1], X.rain1], [h[2], X.rain2],
      [h[3] - 0.22, S.thrust_windup, 'easeOut'], [h[3], S.thrust_end, 'easeIn'], [D - 0.15, S.thrust_end], [D, S.stance, 'easeInOutCubic']],
    // sword held to the sky calls 3 bolts, then a lightning spear is hurled
    lightning: (h, D) => [
      [0, S.thrust_end], [0.18, X.sky1, 'back'], [h[0], X.sky2], [h[1], X.sky1], [h[2], X.sky2],
      [h[3] - 0.24, S.lightning_charge, 'easeOut'], [h[3], S.lightning_throw, 'back'], [D - 0.15, S.lightning_throw], [D, S.stance, 'easeInOutCubic']],
    // spinning like a tornado, then a crushing downward gust
    wind: (h, D) => [
      [0, S.thrust_end], [0.15, S.wind_charge, 'easeOut'], [h[0], S.wind_throw, 'back'],
      [h[1], X.spinA, 'linear'], [h[2], X.spinB, 'linear'],
      [h[3] - 0.22, X.gust_up, 'easeOut'], [h[3], X.gust_down, 'easeIn'], [D - 0.15, X.gust_down], [D, P({ hipsYaw: Math.PI * 4 }), 'easeInOutCubic']],
    // stomp, stomp (spikes launch them), then leap high and pound the ground
    earth: (h, D) => [
      [0, S.thrust_end], [h[0] - 0.15, S.earth_charge, 'easeOut'], [h[0], S.earth_throw, 'easeIn'],
      [h[1] - 0.15, S.earth_charge, 'easeOut'], [h[1], S.earth_throw, 'easeIn'],
      [h[2] - 0.12, S.flykick_windup, 'easeOut'], [h[2] + 0.1, X.leap, 'easeOut'], [h[3], X.pound, 'easeIn'],
      [D - 0.15, X.pound], [D, S.stance, 'easeInOutCubic']],
    // teleport slashes from four sides (the teleports happen in cinematics.js)
    shadow: (h, D) => [
      [0, S.thrust_end], [h[0] - 0.1, S.dash_windup, 'easeOut'], [h[0], S.dash_end, 'easeInOutCubic'],
      [h[1] - 0.1, S.light2_windup, 'easeOut'], [h[1], S.light2_end, 'easeInOutCubic'],
      [h[2] - 0.1, S.dash_windup, 'easeOut'], [h[2], S.dash_end, 'easeInOutCubic'],
      [h[3] - 0.18, S.cleave_windup, 'easeOut'], [h[3], S.cleave_end, 'easeIn'], [D - 0.1, S.cleave_end], [D, S.stance, 'easeInOutCubic']],
    // rise into the air: 3 lances of light fall, then the judgment beam
    heal: (h, D) => [
      [0, S.thrust_end], [0.2, S.heal_charge, 'easeOut'], [h[0], X.float1, 'back'], [h[1], X.float2], [h[2], X.float1],
      [h[3] - 0.2, P({ ...S.heal_charge, hipsY: 0.3 }), 'easeOut'], [h[3], X.float1, 'back'], [D - 0.15, X.float1], [D, S.stance, 'easeInOutCubic']],
    // raise a hand = they float up; slam it down = they crash; then a black hole
    gravity: (h, D) => [
      [0, S.thrust_end], [0.15, S.gravity_charge, 'easeOut'], [h[0], X.g_up, 'back'], [h[1], X.g_down, 'easeIn'],
      [h[1] + 0.12, X.g_up, 'easeOut'], [h[2], X.g_down, 'easeIn'],
      [h[3] - 0.25, S.gravity_charge, 'easeOut'], [h[3], X.g_crush, 'back'], [D - 0.15, X.g_crush], [D, S.stance, 'easeInOutCubic']],
    // arcane orbs circle and fire one by one, then an arcane dome explodes
    shield: (h, D) => [
      [0, S.thrust_end], [0.2, S.shield_charge, 'easeOut'], [h[0], X.orbs, 'back'], [h[1] - 0.1, S.shield_charge], [h[1], X.orbs, 'back'],
      [h[2] - 0.1, S.shield_charge], [h[2], X.orbs, 'back'],
      [h[3] - 0.25, S.shield_charge, 'easeOut'], [h[3], S.shield_throw, 'back'], [D - 0.15, S.shield_throw], [D, S.stance, 'easeInOutCubic']],
  };
  for (const [spell, move] of Object.entries(C.SUPER.MOVES)) {
    const h = move.hits, D = move.duration;
    const events = [];
    h.forEach((t, i) => { events.push({ t: Math.max(0.01, t - 0.12), name: 'superPre', index: i }, { t, name: 'superHit', index: i }); });
    add(clip('super_' + spell, CHOREO[spell](h, D), { chain: spell === 'shadow', ik: ['wind', 'earth', 'heal'].includes(spell) ? 0 : 1, events }));
    // the victim reels on exactly this power's beats
    const hits = [S.hit_body, S.hit_left, S.hit_right, S.hit_head];
    add(clip('reel_' + spell, [
      [0, S.hit_body], ...h.map((t, i) => [t + 0.05, hits[i % 4], 'easeOut']), [D, S.stagger, 'easeOut'],
    ], { ik: 0 }));
  }
}

// ----- finishers (performer side; the cinematic script in cinematics.js
//       triggers the effects at the right moments)
{
  const D = C.FINISHER.DURATION;
  add(clip('fin_fireball', [
    [0, S.stance], [0.5, S.fireball_charge, 'easeOut'], [0.8, S.burst_fire, 'back'],
    [2.2, pose({ ...S.burst_fire, torsoX: 0.4 })], [D, S.victory, 'easeInOutCubic'],
  ], { chain: true }));
  add(clip('fin_ice', [
    [0, S.stance], [0.4, S.ice_throw, 'easeOut'], [1.2, S.ice_throw],
    [1.6, S.heavy_windup, 'easeOut'], [1.9, S.heavy_end, 'easeInOutCubic'], [2.3, beyond(S.heavy_windup, S.heavy_end, 0.1), 'easeOut'],
    [D, S.victory, 'easeInOutCubic'],
  ], { chain: true }));
  add(clip('fin_lightning', [
    [0, S.stance], [0.4, S.burst_lightning, 'back'], [1.6, pose({ ...S.burst_lightning, headX: -0.9 })],
    [1.9, S.light3_end, 'easeIn'], [D, S.victory, 'easeInOutCubic'],
  ], { chain: true }));
  // the other powers: gather power -> release -> hold while it works -> victory
  for (const spell of ['wind', 'earth', 'shadow', 'heal', 'gravity', 'shield']) {
    const [c, b] = POWER_POSES[spell];
    add(clip('fin_' + spell, [
      [0, S.stance], [0.45, S[c], 'easeOut'], [0.8, S[b], 'back'],
      [1.6, pose({ ...S[b], torsoX: (S[b].torsoX ?? 0) + 0.1 })], [2.2, S[b]], [D, S.victory, 'easeInOutCubic'],
    ], { chain: true }));
  }
  // victims floating / sinking in some finishers
  add(clip('float', [[0, S.dazed1], [0.6, pose({ ...S.thrown_lift, hipsY: 0 }), 'easeInOut'], [1.2, pose({ ...S.dazed2, hipsY: 0 }), 'easeInOut']], { loop: true, ik: 0 }));
}

// =============================================================================
// CLIP OVERRIDES — lets a loaded Mixamo animation REPLACE a built-in clip.
// OVERRIDES['light1'] = 'custom:light1' makes every fighter use the custom
// clip whenever the game asks for 'light1'. (See mixamo.js.)
// =============================================================================
export const OVERRIDES = {};

/** Add (or replace) a clip by name. */
export function registerClip(c) { CLIPS[c.name] = c; }
