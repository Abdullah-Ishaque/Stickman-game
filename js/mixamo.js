// =============================================================================
// mixamo.js — use animations from Mixamo (mixamo.com) on our stickman.
//
// HOW RETARGETING WORKS
// A Mixamo character has its own skeleton (bones named "mixamorigLeftArm"…)
// with a different REST pose (a T-pose: arms straight out) and different
// proportions. We can't copy its rotations directly. Instead, for every frame:
//
//   1. Measure how each Mixamo bone has rotated in WORLD space compared to
//      its rest pose:                     D = currentWorld * inverse(restWorld)
//   2. Our bone at rest points down (-Y) but the Mixamo bone at rest points
//      sideways. So first line ours up with theirs (ALIGN), then apply D:
//                                         ourWorld = D * ALIGN
//   3. Convert world rotations to LOCAL rotations (relative to the parent bone),
//      which is what our clips store.
// The hips HEIGHT is scaled to our leg length; forward movement can be removed
// ("in place") because the game itself moves the fighter.
//
// Converted clips are saved in the browser (localStorage), so you only load
// a file once. ASSIGN a clip to a "slot" (e.g. light1, run) to make every
// fighter use it instead of the built-in animation.
// =============================================================================
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { BONE_DEFS, BONE_NAMES, HIPS_HEIGHT, ANKLE_HEIGHT } from './skeleton.js';
import { CLIPS, OVERRIDES, registerClip } from './animations.js';

// Our bone -> Mixamo bone (names without the "mixamorig" prefix)
export const MIXAMO_MAP = {
  hips: 'Hips', spine: 'Spine', chest: 'Spine2', neck: 'Neck', head: 'Head',
  lClav: 'LeftShoulder', lUpperArm: 'LeftArm', lForearm: 'LeftForeArm', lHand: 'LeftHand',
  rClav: 'RightShoulder', rUpperArm: 'RightArm', rForearm: 'RightForeArm', rHand: 'RightHand',
  lThigh: 'LeftUpLeg', lShin: 'LeftLeg', lFoot: 'LeftFoot',
  rThigh: 'RightUpLeg', rShin: 'RightLeg', rFoot: 'RightFoot',
};
// Which Mixamo bone marks the END of each of our bones (gives its direction)
const END = {
  hips: ['Spine'], spine: ['Spine2', 'Spine1'], chest: ['Neck'], neck: ['Head'], head: ['HeadTop_End'],
  lClav: ['LeftArm'], lUpperArm: ['LeftForeArm'], lForearm: ['LeftHand'], lHand: ['LeftHandMiddle1', 'LeftHandIndex1'],
  rClav: ['RightArm'], rUpperArm: ['RightForeArm'], rForearm: ['RightHand'], rHand: ['RightHandMiddle1', 'RightHandIndex1'],
  lThigh: ['LeftLeg'], lShin: ['LeftFoot'], lFoot: ['LeftToeBase'],
  rThigh: ['RightLeg'], rShin: ['RightFoot'], rFoot: ['RightToeBase'],
};
// Which way each of OUR bones points at rest
function ourAxis(name) {
  if (name === 'lClav') return new THREE.Vector3(1, 0, 0);
  if (name === 'rClav') return new THREE.Vector3(-1, 0, 0);
  if (name.endsWith('Foot')) return new THREE.Vector3(0, 0, 1);
  const d = BONE_DEFS[name];
  if (['hips', 'spine', 'chest', 'neck', 'head'].includes(name)) return new THREE.Vector3(0, 1, 0);
  return new THREE.Vector3(0, d.len && d.len < 0 ? 1 : -1, 0);
}

// "mixamorig:LeftArm" / "mixamorig1LeftArm" / "mixamorigLeftArm" -> "LeftArm"
const cleanName = (n) => n.replace(/^.*mixamorig\d*:?/i, '');

// =============================================================================
// retarget — THREE.AnimationClip on a Mixamo rig  ->  our clip format
// =============================================================================
export function retarget(sourceRoot, threeClip, name, opts = {}) {
  const inPlace = opts.inPlace ?? CONFIG.MIXAMO.IN_PLACE;
  const fps = CONFIG.MIXAMO.FPS;

  // find the Mixamo bones by their clean names
  const src = {};
  sourceRoot.traverse((o) => {
    if (!o.isBone && !/mixamorig/i.test(o.name)) return;
    const c = cleanName(o.name);
    if (c && !src[c]) src[c] = o;
  });
  if (!src.Hips) throw new Error('This file has no Mixamo skeleton (no "mixamorigHips" bone).');

  const worldQ = (o) => o.getWorldQuaternion(new THREE.Quaternion());
  const worldP = (o) => o.getWorldPosition(new THREE.Vector3());
  const endOf = (b) => (END[b] ?? []).map((n) => src[n]).find(Boolean);

  // ---- REST pose (before the animation plays)
  sourceRoot.updateMatrixWorld(true);
  const rest = {};
  for (const b of BONE_NAMES) {
    const s = src[MIXAMO_MAP[b]];
    if (!s) continue;
    let dir;
    const e = endOf(b);
    if (e) dir = worldP(e).sub(worldP(s));
    else if (b === 'head') dir = new THREE.Vector3(0, 1, 0);
    else dir = ourAxis(b).clone();
    if (dir.lengthSq() < 1e-10) dir = ourAxis(b).clone();
    dir.normalize();
    rest[b] = {
      bone: s,
      qInv: worldQ(s).invert(),
      align: new THREE.Quaternion().setFromUnitVectors(ourAxis(b), dir), // line our bone up with theirs
    };
  }
  // leg length -> hips height scale
  const hipsRest = worldP(src.Hips);
  const footY = Math.min(src.LeftFoot ? worldP(src.LeftFoot).y : 0, src.RightFoot ? worldP(src.RightFoot).y : 0);
  const scale = (HIPS_HEIGHT - ANKLE_HEIGHT) / Math.max(1e-4, hipsRest.y - footY);

  // ---- play the clip on the source rig and sample it
  const mixer = new THREE.AnimationMixer(sourceRoot);
  const action = mixer.clipAction(threeClip);
  action.setLoop(THREE.LoopOnce, 1);   // otherwise the very last frame wraps back to frame 0
  action.clampWhenFinished = true;
  action.play();
  const tracks = Object.fromEntries(BONE_NAMES.map((b) => [b, []]));
  const hipsTrack = [];
  const frames = Math.max(2, Math.ceil(threeClip.duration * fps) + 1);
  const handFix = new THREE.Quaternion().setFromEuler(new THREE.Euler(...CONFIG.MIXAMO.HAND_OFFSET, 'YXZ'));
  const world = {};
  let firstHips = null, lastHips = null;
  const hipsSamples = [];

  for (let i = 0; i < frames; i++) {
    const t = Math.min(threeClip.duration, i / fps);
    mixer.setTime(t);
    sourceRoot.updateMatrixWorld(true);
    // world rotation for each of our bones
    for (const b of BONE_NAMES) {
      const r = rest[b];
      if (!r) { world[b] = null; continue; }
      const D = worldQ(r.bone).multiply(r.qInv);   // how far it turned since rest
      world[b] = D.multiply(r.align);
    }
    // world -> local (BONE_NAMES lists parents before children).
    // A bone the Mixamo rig doesn't have simply follows its parent.
    for (const b of BONE_NAMES) {
      const parent = BONE_DEFS[b].parent;
      const pw = parent ? world[parent] : new THREE.Quaternion();
      if (!world[b]) world[b] = pw.clone();
      const q = pw.clone().invert().multiply(world[b]);
      if (b === 'rHand') q.multiply(handFix);
      tracks[b].push({ t, q, ease: 'linear' });
    }
    const h = worldP(src.Hips).sub(hipsRest).multiplyScalar(scale);
    hipsSamples.push({ t, h });
    if (!firstHips) firstHips = h.clone();
    lastHips = h.clone();
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(sourceRoot);

  // hips position: keep the bounce/sway, optionally remove the travel
  const T = threeClip.duration || 1;
  for (const { t, h } of hipsSamples) {
    let x = h.x, z = h.z;
    if (inPlace) {
      const k = t / T;
      x -= firstHips.x + (lastHips.x - firstHips.x) * k;
      z -= firstHips.z + (lastHips.z - firstHips.z) * k;
    }
    hipsTrack.push({ t, p: [x, HIPS_HEIGHT + h.y, z], ease: 'linear' });
  }

  return { name, duration: threeClip.duration, tracks, hipsTrack, loop: false, ik: 0, chain: false, events: [], mixamo: true };
}

// =============================================================================
// LIBRARY of converted clips + ASSIGNMENTS (slot -> clip), saved in the browser
// =============================================================================
export const LIBRARY = {};             // name -> clip
export const ASSIGN = {};              // slot -> { clip: name, ik: bool }
const BUILTIN = {};                    // copies of the original clips (for timing/events)
const STORE_KEY = 'stick.mixamo';

// Slots a Mixamo clip can replace. 'hit' replaces all 4 hit directions.
export const SLOTS = [
  ['stance', 'Idle stance'], ['stance_walk', 'Walk (in stance)'], ['run', 'Run'],
  ['light1', 'Light attack 1'], ['light2', 'Light attack 2'], ['light3', 'Light attack 3'], ['heavy', 'Heavy attack'],
  ['thrust', 'Lunge Thrust'], ['rising', 'Rising Slash'], ['spin', 'Whirlwind'], ['dash', 'Dash Slash'], ['cleave', 'Crescent Cleave'],
  ['block', 'Block'], ['parry', 'Parry'], ['hit', 'Hit reaction'], ['stagger', 'Stagger'], ['knockdown', 'Knockdown'],
  ['flip', 'Dodge'], ['dazed', 'Dazed / stunned'], ['twirl', 'Idle flourish'], ['intro', 'Round intro'], ['victory_loop', 'Victory'],
];
const slotTargets = (slot) => (slot === 'hit' ? ['hit_head', 'hit_body', 'hit_left', 'hit_right'] : slot === 'dazed' ? ['dazed', 'stunned'] : [slot]);

/**
 * Make a clip replace a built-in one. One-shot clips are stretched to the
 * built-in clip's length and get its EVENTS (hitboxOn/hitboxOff…), so game
 * timing stays the same. Looping clips keep their own length.
 */
export function assign(slot, clipName, opts = {}) {
  const src = LIBRARY[clipName];
  if (!src) return;
  for (const target of slotTargets(slot)) {
    const base = BUILTIN[target] ?? (BUILTIN[target] = CLIPS[target]);
    if (!base) continue;
    const custom = base.loop ? retime(src, src.duration, base, true) : retime(src, base.duration, base, false);
    custom.name = 'custom:' + target;
    custom.ik = opts.ik ? 1 : 0;   // plant the feet with IK, or use the Mixamo legs as-is
    registerClip(custom);
    OVERRIDES[target] = custom.name;
  }
  ASSIGN[slot] = { clip: clipName, ik: !!opts.ik };
  save();
}

export function unassign(slot) {
  for (const target of slotTargets(slot)) delete OVERRIDES[target];
  delete ASSIGN[slot];
  save();
}

function retime(src, duration, base, loop) {
  const f = duration / Math.max(1e-4, src.duration);
  const tracks = {};
  for (const b of BONE_NAMES) tracks[b] = src.tracks[b].map((k) => ({ ...k, t: k.t * f }));
  const ev = base.events.map((e) => ({ ...e, t: loop ? e.t * (duration / base.duration) : e.t }));
  return {
    name: '', duration, loop, tracks, hipsTrack: src.hipsTrack.map((k) => ({ ...k, t: k.t * f })),
    ik: 0, chain: false, events: ev,
  };
}

export function removeClip(name) {
  for (const [slot, a] of Object.entries(ASSIGN)) if (a.clip === name) unassign(slot);
  delete LIBRARY[name];
  delete CLIPS[name];
  save();
}

// ---------------------------------------------------------------- loading files
let gltfLoader = null, fbxLoader = null;

/**
 * Load a Mixamo file (a File from an <input>/drag&drop, or { url, name }).
 * Every animation inside becomes a library clip. Returns the new clip names.
 */
export async function loadAnimationFile(file, opts = {}) {
  const fileName = file.name ?? 'animation';
  const ext = fileName.split('.').pop().toLowerCase();
  const data = file.url ? await (await fetch(file.url)).arrayBuffer() : await file.arrayBuffer();
  let root, clips;
  if (ext === 'glb' || ext === 'gltf') {
    if (!gltfLoader) gltfLoader = new (await import('three/addons/loaders/GLTFLoader.js')).GLTFLoader();
    const gltf = await gltfLoader.parseAsync(data, '');
    root = gltf.scene; clips = gltf.animations;
  } else if (ext === 'fbx') {
    if (!fbxLoader) fbxLoader = new (await import('three/addons/loaders/FBXLoader.js')).FBXLoader();
    root = fbxLoader.parse(data, '');
    clips = root.animations;
  } else throw new Error('Use a .fbx or .glb file');
  if (!clips?.length) throw new Error('No animations found in ' + fileName);

  const base = fileName.replace(/\.[^.]+$/, '');
  const names = [];
  for (const c of clips) {
    let name = 'mixamo:' + (clips.length > 1 ? `${base}/${c.name}` : base);
    if (LIBRARY[name]) name += ' (' + Date.now() % 1000 + ')';
    const clip = retarget(root, c, name, opts);
    LIBRARY[name] = clip;
    registerClip(clip);
    names.push(name);
  }
  // free the source model's GPU memory
  root.traverse((o) => { o.geometry?.dispose?.(); });
  save();
  return names;
}

// ---------------------------------------------------------------- save / restore
const r4 = (v) => Math.round(v * 10000) / 10000;
function packClip(c) {
  const tracks = {};
  for (const b of BONE_NAMES) tracks[b] = c.tracks[b].map((k) => [r4(k.t), r4(k.q.x), r4(k.q.y), r4(k.q.z), r4(k.q.w)]);
  return { duration: c.duration, tracks, hips: c.hipsTrack.map((k) => [r4(k.t), r4(k.p[0]), r4(k.p[1]), r4(k.p[2])]) };
}
function unpackClip(name, d) {
  const tracks = {};
  for (const b of BONE_NAMES) tracks[b] = (d.tracks[b] ?? [[0, 0, 0, 0, 1]]).map(([t, x, y, z, w]) => ({ t, q: new THREE.Quaternion(x, y, z, w), ease: 'linear' }));
  return { name, duration: d.duration, tracks, hipsTrack: d.hips.map(([t, x, y, z]) => ({ t, p: [x, y, z], ease: 'linear' })),
    loop: false, ik: 0, chain: false, events: [], mixamo: true };
}

export function save() {
  try {
    const lib = Object.fromEntries(Object.entries(LIBRARY).map(([n, c]) => [n, packClip(c)]));
    localStorage.setItem(STORE_KEY, JSON.stringify({ lib, assign: ASSIGN }));
    return true;
  } catch (e) {
    console.warn('Could not save Mixamo clips (storage full?)', e);
    return false;
  }
}

/** Restore saved clips + assignments (call once at startup). */
export function restore() {
  try {
    const data = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (!data) return;
    for (const [n, d] of Object.entries(data.lib ?? {})) {
      LIBRARY[n] = unpackClip(n, d);
      registerClip(LIBRARY[n]);
    }
    for (const [slot, a] of Object.entries(data.assign ?? {})) if (LIBRARY[a.clip]) assign(slot, a.clip, { ik: a.ik });
  } catch (e) {
    console.warn('Could not restore Mixamo clips', e);
  }
}

// A free sample: the three.js "Xbot" Mixamo character (idle, walk, run…)
export const SAMPLE_URL = 'https://raw.githubusercontent.com/mrdoob/three.js/r170/examples/models/gltf/Xbot.glb';
