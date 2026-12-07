// =============================================================================
// animator.js — plays animation clips on a skeleton.
//
//  * SAMPLING: find the two keyframes around the current time, ease between
//    them, and turn the result into a rotation (quaternion) for every bone.
//  * CHAIN DELAY ("whip"): in attack clips the hips move first, then the chest,
//    then the arm, then the sword. We do this by sampling upstream bones a bit
//    AHEAD in time (the hips are 0.09 s ahead of the sword hand).
//  * CROSSFADE: when the clip changes we remember the pose we were in and blend
//    from it to the new clip over 0.08 – 0.15 s, so nothing ever "pops".
//  * EVENTS: when the clip's time passes an event (hitboxOn, spawnSpell…)
//    we report it so the game can react at that exact moment.
//  * ADDITIVE LAYERS: small extra rotations added ON TOP of any clip
//    (breathing, flinches, leaning, head looking at the target).
// =============================================================================
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { CLIPS, EASE, OVERRIDES } from './animations.js';
import { BONE_NAMES } from './skeleton.js';

// How far AHEAD (in "links") each bone is sampled in chained clips.
// 1 link = CONFIG.ANIM.CHAIN_DELAY seconds. The sword hand is the reference (0).
const LEAD = {
  hips: 3, spine: 2.5, chest: 2, neck: 2, head: 2,
  lClav: 2, lUpperArm: 1.5, lForearm: 1, lHand: 1,
  rClav: 1.5, rUpperArm: 1, rForearm: 0.5, rHand: 0,
  lThigh: 3, lShin: 3, lFoot: 3, rThigh: 3, rShin: 3, rFoot: 3,
};

const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();

// Find the keyframes around time t in a track and return [k0, k1, eased 0..1]
function segment(track, t) {
  if (t <= track[0].t) return [track[0], track[0], 0];
  const last = track[track.length - 1];
  if (t >= last.t) return [last, last, 0];
  let i = 1;
  while (track[i].t < t) i++;
  const k0 = track[i - 1], k1 = track[i];
  const u = (t - k0.t) / Math.max(1e-6, k1.t - k0.t);
  return [k0, k1, (EASE[k1.ease] ?? EASE.easeInOut)(u)];
}

// Rotation of one bone at time t (into `out`)
function sampleBone(track, t, out) {
  const [k0, k1, u] = segment(track, t);
  if (k0.e && k1.e) {
    // Euler keys: interpolate the NUMBERS (so multi-turn spins like twirls work)
    _e.set(k0.e[0] + (k1.e[0] - k0.e[0]) * u, k0.e[1] + (k1.e[1] - k0.e[1]) * u, k0.e[2] + (k1.e[2] - k0.e[2]) * u);
    return out.setFromEuler(_e);
  }
  // Quaternion keys (e.g. retargeted Mixamo clips): spherical blend
  const qa = k0.q ?? _qa.setFromEuler(_e.fromArray([...k0.e, 'YXZ']));
  const qb = k1.q ?? _qb.setFromEuler(_e.fromArray([...k1.e, 'YXZ']));
  return out.copy(qa).slerp(qb, u);
}

function sampleHips(track, t, out) {
  if (!track.length) return out.set(0, 0.95, 0);
  const [k0, k1, u] = segment(track, t);
  return out.set(k0.p[0] + (k1.p[0] - k0.p[0]) * u, k0.p[1] + (k1.p[1] - k0.p[1]) * u, k0.p[2] + (k1.p[2] - k0.p[2]) * u);
}

export class Animator {
  constructor() {
    this.current = null;          // { clip, time, lastTime }
    this.from = null;             // pose snapshot we crossfade from
    this.fade = 1;                // 0 -> 1 progress of the crossfade
    this.fadeTime = CONFIG.ANIM.BLEND;
    this.frozen = false;          // true = hold the current pose (frozen solid)
    // the pose we output every frame
    this.out = {
      quats: Object.fromEntries(BONE_NAMES.map((b) => [b, new THREE.Quaternion()])),
      hipsPos: new THREE.Vector3(0, 0.95, 0),
    };
    this.ik = 1;                  // how planted the feet should be (from the clip)
  }

  // the name the game ASKED for (even if a Mixamo override is playing instead)
  get clipName() { return this.current?.req; }

  /**
   * Tell the animator which clip to show and at what time.
   * Called every frame. If the clip changes (or restarts), we crossfade.
   * Returns the list of events crossed since the last call.
   */
  drive(name, time, fade = CONFIG.ANIM.BLEND) {
    const clip = CLIPS[OVERRIDES[name]] ?? CLIPS[name];   // a loaded Mixamo clip may replace it
    if (!clip) return [];
    const cur = this.current;
    const restarted = cur && cur.clip === clip && !clip.loop && time < cur.time - 0.05;
    if (!cur || cur.clip !== clip || restarted) {
      // snapshot the pose we're in right now, then fade into the new clip
      if (cur) this.from = this.snapshot();
      this.current = { clip, req: name, time, lastTime: time - 1e-4 };
      this.fade = cur ? 0 : 1;
      this.fadeTime = Math.max(0.001, fade);
      return this.eventsBetween(clip, -1, time);
    }
    const prev = cur.time;
    cur.lastTime = prev;
    cur.time = time;
    return this.eventsBetween(clip, prev, time);
  }

  // Events with prev < t <= now (handles looping clips wrapping around)
  eventsBetween(clip, prev, now) {
    if (!clip.events.length || now === prev) return [];
    if (!clip.loop) return clip.events.filter((e) => e.t > prev && e.t <= now);
    const d = clip.duration;
    const a = ((prev % d) + d) % d, b = ((now % d) + d) % d;
    return clip.events.filter((e) => (a <= b ? e.t > a && e.t <= b : e.t > a || e.t <= b));
  }

  snapshot() {
    return {
      quats: Object.fromEntries(BONE_NAMES.map((b) => [b, this.out.quats[b].clone()])),
      hipsPos: this.out.hipsPos.clone(),
    };
  }

  /** Compute this frame's pose (call after drive). */
  update(dt) {
    if (this.frozen || !this.current) return this.out;
    this.fade = Math.min(1, this.fade + dt / this.fadeTime);
    const { clip } = this.current;
    let t = this.current.time;
    if (clip.loop) t = ((t % clip.duration) + clip.duration) % clip.duration;
    const w = EASE.easeInOut(this.fade);
    const delay = CONFIG.ANIM.CHAIN_DELAY;

    for (const b of BONE_NAMES) {
      const q = this.out.quats[b];
      // chained clips: upstream bones (hips, chest) lead the sword hand
      const tb = clip.chain ? Math.min(clip.duration, t + LEAD[b] * delay) : t;
      sampleBone(clip.tracks[b], tb, q);
      if (this.from && w < 1) q.copy(_qa.copy(this.from.quats[b]).slerp(q, w));
    }
    sampleHips(clip.hipsTrack, clip.chain ? Math.min(clip.duration, t + LEAD.hips * delay) : t, this.out.hipsPos);
    if (this.from && w < 1) this.out.hipsPos.lerpVectors(this.from.hipsPos, this.out.hipsPos, w);
    this.ik = clip.ik;
    return this.out;
  }

  /**
   * ADDITIVE LAYER: multiply an extra rotation on top of a bone.
   * euler = [x, y, z] in radians (small numbers!)
   */
  addRotation(bone, x, y, z) {
    if (!x && !y && !z) return;
    _e.set(x, y, z);
    this.out.quats[bone].multiply(_qa.setFromEuler(_e));
  }
}
