// =============================================================================
// skeleton.js — the stickman's BONES and the shapes drawn on them.
//
// A skeleton is a tree of bones. Each bone is a THREE.Bone (an invisible
// "joint"); rotating a bone rotates every bone below it:
//
//   hips (root) ─ spine ─ chest ─ neck ─ head
//                          ├─ lClav ─ lUpperArm ─ lForearm ─ lHand
//                          └─ rClav ─ rUpperArm ─ rForearm ─ rHand (holds the sword)
//   hips ─ lThigh ─ lShin ─ lFoot
//   hips ─ rThigh ─ rShin ─ rFoot
//
// Every bone's REST pose points its limb along -Y (down) or +Y (up for the
// spine), and we always rotate with Euler order 'YXZ'. Bone names match the
// keys used in animations.js. (We use real THREE.Bone objects so that
// Mixamo animations can be retargeted onto this skeleton later.)
// =============================================================================
import * as THREE from 'three';
import { CONFIG } from './config.js';

// Body proportions (meters)
export const LIMB_R = 0.06;    // average limb thickness (ragdoll uses these)
export const TORSO_R = 0.11;
export const HEAD_R = 0.13;    // a realistic head (the old cartoon head was 0.2)
export const HIPS_HEIGHT = 0.95;   // hips height when standing straight
export const ANKLE_HEIGHT = 0.08;  // ankle height above the floor (IK target)

// parent, local position of the joint, and the capsule drawn FROM this joint:
// len > 0 = goes down (-Y), len < 0 = goes up (+Y), r = thickness
export const BONE_DEFS = {
  hips:      { parent: null,        pos: [0, HIPS_HEIGHT, 0] },
  spine:     { parent: 'hips',      pos: [0, 0, 0],       len: -0.28, r: TORSO_R },
  chest:     { parent: 'spine',     pos: [0, 0.28, 0],    len: -0.3,  r: TORSO_R },
  neck:      { parent: 'chest',     pos: [0, 0.3, 0] },
  head:      { parent: 'neck',      pos: [0, 0.02, 0] },
  lClav:     { parent: 'chest',     pos: [0.07, 0.26, 0] },
  lUpperArm: { parent: 'lClav',     pos: [0, 0, 0],       len: 0.32,  r: LIMB_R },
  lForearm:  { parent: 'lUpperArm', pos: [0, -0.32, 0],   len: 0.3,   r: LIMB_R * 0.95 },
  lHand:     { parent: 'lForearm',  pos: [0, -0.3, 0] },
  rClav:     { parent: 'chest',     pos: [-0.07, 0.26, 0] },
  rUpperArm: { parent: 'rClav',     pos: [0, 0, 0],       len: 0.32,  r: LIMB_R },
  rForearm:  { parent: 'rUpperArm', pos: [0, -0.32, 0],   len: 0.3,   r: LIMB_R * 0.95 },
  rHand:     { parent: 'rForearm',  pos: [0, -0.3, 0] },
  lThigh:    { parent: 'hips',      pos: [0.06, 0, 0],    len: 0.45,  r: LIMB_R * 1.08 },
  lShin:     { parent: 'lThigh',    pos: [0, -0.45, 0],   len: 0.43,  r: LIMB_R },
  lFoot:     { parent: 'lShin',     pos: [0, -0.43, 0] },
  rThigh:    { parent: 'hips',      pos: [-0.06, 0, 0],   len: 0.45,  r: LIMB_R * 1.08 },
  rShin:     { parent: 'rThigh',    pos: [0, -0.45, 0],   len: 0.43,  r: LIMB_R },
  rFoot:     { parent: 'rShin',     pos: [0, -0.43, 0] },
};
export const BONE_NAMES = Object.keys(BONE_DEFS);

// Pairs of bones drawn as lines in the x-ray effect (and used by the ragdoll)
export const BONE_LINKS = [
  ['hips', 'chest'], ['chest', 'neck'], ['neck', 'head'],
  ['lClav', 'lForearm'], ['lForearm', 'lHand'], ['rClav', 'rForearm'], ['rForearm', 'rHand'],
  ['lThigh', 'lShin'], ['lShin', 'lFoot'], ['rThigh', 'rShin'], ['rShin', 'rFoot'], ['lClav', 'rClav'],
];

// A tiny 3-pixel texture that gives MeshToonMaterial 3 flat light levels
let _toon = null;
export function toonGradient() {
  if (_toon) return _toon;
  _toon = new THREE.DataTexture(new Uint8Array([90, 170, 255]), 3, 1, THREE.RedFormat);
  _toon.minFilter = _toon.magFilter = THREE.NearestFilter;
  _toon.needsUpdate = true;
  return _toon;
}

const _v = new THREE.Vector3();

// -----------------------------------------------------------------------------
// RIM-LIGHT material: a dark matte "silhouette" body whose EDGES glow in the
// team color (like a back-light in a movie / Shadow Fight's look).
// We patch three.js's standard PBR shader: rim = 1 - dot(surface normal, view
// direction) is 0 facing the camera and 1 at the outline.
// -----------------------------------------------------------------------------
export function rimMaterial(color, rimColor, opts = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: opts.roughness ?? 0.6, metalness: opts.metalness ?? 0.05, transparent: true });
  m.userData.rim = { rimColor: { value: new THREE.Color(rimColor) }, rimPower: { value: opts.rimPower ?? 3.4 }, rimStrength: { value: opts.rimStrength ?? 0.85 } };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, m.userData.rim);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 rimColor; uniform float rimPower; uniform float rimStrength;')
      .replace('#include <opaque_fragment>', `
        float rimK = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
        outgoingLight += rimColor * pow(rimK, rimPower) * rimStrength;
        #include <opaque_fragment>`);
  };
  return m;
}

// A limb segment that is thicker at the top than the bottom (muscles taper)
function taper(r1, r2, len, up = false) {
  const g = new THREE.CylinderGeometry(r1, r2, len, 12, 1);
  g.translate(0, -len / 2, 0);
  if (up) g.rotateX(Math.PI);
  return g;
}

export class Skeleton {
  /** color = team color. root = the THREE.Group the skeleton is added to. */
  constructor(root, color, weapon = 'sword') {
    const team = new THREE.Color(color);
    // Body: dark, slightly rough skin with a team-colored rim light
    this.bodyMat = rimMaterial(0x17191f, team.clone().lerp(new THREE.Color(0xffffff), 0.15), { roughness: 0.58 });
    // Cloth accents (headband, sash) in the team color
    this.accentMat = new THREE.MeshStandardMaterial({ color: team, roughness: 0.75, emissive: team, emissiveIntensity: 0.25, side: THREE.DoubleSide });
    // Polished steel blade (reflects the environment) with a faint team-colored edge
    this.swordMat = new THREE.MeshStandardMaterial({ color: 0xdfe4ec, metalness: 1, roughness: 0.2, emissive: team, emissiveIntensity: 0.06 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x3b3128, metalness: 0.8, roughness: 0.4 });
    const leather = new THREE.MeshStandardMaterial({ color: 0x2a1d16, roughness: 0.9 });

    // ---- create the bones
    this.bones = {};
    for (const name of BONE_NAMES) {
      const d = BONE_DEFS[name];
      const b = new THREE.Bone();
      b.name = name;
      b.rotation.order = 'YXZ';
      b.position.fromArray(d.pos);
      this.bones[name] = b;
      (d.parent ? this.bones[d.parent] : root).add(b);
    }
    this.restPos = Object.fromEntries(BONE_NAMES.map((n) => [n, this.bones[n].position.clone()]));

    // ---- the body: tapered limbs + rounded joints, athletic proportions
    this.meshes = [];
    const add = (bone, geo, mat = this.bodyMat, pos = null, scale = null) => {
      const m = new THREE.Mesh(geo, mat);
      if (pos) m.position.set(...pos);
      if (scale) m.scale.set(...scale);
      m.castShadow = true;
      m.receiveShadow = true;
      this.bones[bone].add(m);
      this.meshes.push(m);
      return m;
    };
    const ball = (r) => new THREE.SphereGeometry(r, 16, 12);
    // pelvis + waist
    add('hips', ball(0.13), this.bodyMat, [0, -0.02, 0], [1.15, 0.72, 0.85]);
    add('spine', taper(0.125, 0.11, 0.3, true), this.bodyMat, null, [1, 1, 0.8]);
    // chest: wide, flattened front-to-back
    add('chest', new THREE.CapsuleGeometry(0.15, 0.1, 6, 14), this.bodyMat, [0, 0.16, 0], [1.25, 1, 0.78]);
    add('lClav', ball(0.075), this.bodyMat, [0.02, 0, 0]);   // shoulders
    add('rClav', ball(0.075), this.bodyMat, [-0.02, 0, 0]);
    // neck + head (slightly egg-shaped, no cartoon face)
    add('neck', taper(0.05, 0.055, 0.12, true));
    add('head', ball(HEAD_R), this.bodyMat, [0, HEAD_R * 0.95, 0.01], [0.88, 1.08, 0.98]);
    // headband (team color)
    this.headband = add('head', new THREE.TorusGeometry(HEAD_R * 0.93, 0.022, 8, 28), this.accentMat, [0, HEAD_R * 1.15, 0.0], [0.92, 1, 1.02]);
    this.headband.rotation.x = Math.PI / 2 - 0.12;
    // arms
    for (const s of ['l', 'r']) {
      add(s + 'UpperArm', taper(0.066, 0.05, 0.32));
      add(s + 'Forearm', ball(0.052));                       // elbow
      add(s + 'Forearm', taper(0.052, 0.04, 0.3));
      add(s + 'Hand', ball(0.05), this.bodyMat, [0, -0.02, 0.01], [0.95, 1.15, 0.9]); // fist
    }
    // legs + boots
    for (const s of ['l', 'r']) {
      add(s + 'Thigh', taper(0.088, 0.062, 0.45));
      add(s + 'Shin', ball(0.064));                           // knee
      add(s + 'Shin', taper(0.064, 0.046, 0.43));
      const boot = new THREE.CapsuleGeometry(0.048, 0.13, 4, 10);
      boot.rotateX(Math.PI / 2);
      add(s + 'Foot', boot, this.bodyMat, [0, -0.035, 0.055], [1.1, 0.85, 1]);
    }
    // sash around the waist (team color)
    const sash = add('spine', new THREE.TorusGeometry(0.128, 0.03, 8, 28), this.accentMat, [0, 0.03, 0], [1.08, 1, 0.84]);
    sash.rotation.x = Math.PI / 2;

    // ---- weapon in the right hand: blade along the hand's +Z
    this.buildWeapon(weapon, team, darkMetal, leather);

    // ---- X-RAY: white glowing lines between the bones, drawn THROUGH the body
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BONE_LINKS.length * 6 + 6), 3));
    this.xray = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true }));
    this.xray.frustumCulled = false;
    this.xray.renderOrder = 999;
    this.xray.visible = false;
    this.xraySkull = new THREE.Mesh(new THREE.SphereGeometry(HEAD_R * 0.6, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, depthTest: false, transparent: true }));
    this.xraySkull.renderOrder = 999;
    this.xraySkull.visible = false;
  }

  // The weapon model. Every blade is an EXTRUDED SHAPE (a flat outline given a
  // little thickness). swordHiltLocal -> swordTipLocal is the line used for hits.
  buildWeapon(weapon, team, darkMetal, leather) {
    const W = CONFIG.WEAPONS[weapon] ?? CONFIG.WEAPONS.sword;
    const L = W.length;
    const blade = (halfW, len, tipLen, mat = this.swordMat) => {
      const shape = new THREE.Shape();
      shape.moveTo(-halfW, 0);
      shape.lineTo(halfW, 0);
      shape.lineTo(halfW * 0.93, len - tipLen);
      shape.lineTo(0, len);                 // the point
      shape.lineTo(-halfW * 0.93, len - tipLen);
      shape.lineTo(-halfW, 0);
      const g = new THREE.ExtrudeGeometry(shape, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 1 });
      g.translate(0, 0, -0.004);
      g.rotateX(Math.PI / 2);      // shape was drawn along +Y: turn it to +Z (flat side up)
      const m = new THREE.Mesh(g, mat);
      m.castShadow = true;
      return m;
    };
    const hiltSet = (group, guardW, gripLen) => {
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.03, guardW, 0.035), darkMetal);
      guard.position.z = 0.1;
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, gripLen, 10), leather);
      grip.rotation.x = Math.PI / 2;
      grip.position.z = 0.1 - gripLen / 2;
      const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), darkMetal);
      pommel.position.z = 0.1 - gripLen - 0.01;
      group.add(guard, grip, pommel);
    };
    this.sword = new THREE.Group();
    let hiltZ = 0.12;
    if (weapon === 'greatsword') {
      const b = blade(0.05, L, 0.2); b.position.z = 0.12;
      this.sword.add(b);
      hiltSet(this.sword, 0.34, 0.32);
    } else if (weapon === 'spear') {
      // long wooden shaft held near the back, leaf-shaped steel head
      const wood = new THREE.MeshStandardMaterial({ color: 0x4a3322, roughness: 0.8 });
      const shaftLen = L + 0.5;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, shaftLen, 8), wood);
      shaft.rotation.x = Math.PI / 2;
      shaft.position.z = shaftLen / 2 - 0.5;
      const head = blade(0.045, 0.32, 0.18); head.position.z = L - 0.32;
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.028, 0.08, 8), darkMetal);
      collar.rotation.x = Math.PI / 2; collar.position.z = L - 0.34;
      const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.16, 6), this.accentMat);
      tassel.rotation.x = Math.PI / 2; tassel.position.set(0, -0.05, L - 0.42);
      this.sword.add(shaft, head, collar, tassel);
      hiltZ = 0.3;               // the shaft hurts a little too, the head is what reaches
    } else if (weapon === 'daggers') {
      const b = blade(0.026, L, 0.16); b.position.z = 0.1;
      this.sword.add(b);
      hiltSet(this.sword, 0.12, 0.13);
      // a second dagger in the LEFT hand (just for looks)
      this.offhand = new THREE.Group();
      const b2 = blade(0.026, L, 0.16); b2.position.z = 0.1;
      this.offhand.add(b2);
      hiltSet(this.offhand, 0.12, 0.13);
      this.offhand.rotation.x = Math.PI;      // held in a reverse grip
      this.bones.lHand.add(this.offhand);
      hiltZ = 0.1;
    } else {
      const b = blade(0.028, L, 0.14); b.position.z = 0.12;
      this.sword.add(b);
      hiltSet(this.sword, 0.24, 0.2);
    }
    this.bones.rHand.add(this.sword);
    // ENCHANTED BLADE aura: a soft glowing sheath around the blade (hidden until used)
    const auraLen = weapon === 'spear' ? 0.5 : L, auraZ = weapon === 'spear' ? L - 0.25 : hiltZ + L / 2;
    this.auraMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const auraGeo = new THREE.CapsuleGeometry(weapon === 'greatsword' ? 0.075 : 0.055, auraLen, 4, 10).rotateX(Math.PI / 2);
    this.aura = new THREE.Mesh(auraGeo, this.auraMat);
    this.aura.position.z = auraZ;
    this.aura.visible = false;
    this.sword.add(this.aura);
    if (this.offhand) {
      this.aura2 = new THREE.Mesh(auraGeo, this.auraMat);
      this.aura2.position.z = 0.1 + L / 2;
      this.aura2.visible = false;
      this.offhand.add(this.aura2);
    }
    this.swordTipLocal = new THREE.Vector3(0, 0, hiltZ + (weapon === 'spear' ? L - hiltZ : L));
    this.swordHiltLocal = new THREE.Vector3(0, 0, hiltZ);
  }

  /** Put a pose on the bones. pose = { quats: {bone: Quaternion}, hipsPos: Vector3 } */
  apply(pose) {
    for (const name of BONE_NAMES) {
      const q = pose.quats[name];
      if (q) this.bones[name].quaternion.copy(q);
    }
    this.bones.hips.position.copy(pose.hipsPos);
  }

  worldPos(name, out = new THREE.Vector3()) {
    return this.bones[name].getWorldPosition(out);
  }

  headTop(out = new THREE.Vector3()) {
    return this.bones.head.localToWorld(out.set(0, HEAD_R * 2, 0));
  }

  // Make the rim light flare up (hit flash) — 1 = normal
  setRimBoost(k) {
    const r = this.bodyMat.userData.rim;
    r.rimStrength.value = 0.85 * k;
  }

  swordSegment() {
    return {
      hilt: this.sword.localToWorld(this.swordHiltLocal.clone()),
      tip: this.sword.localToWorld(this.swordTipLocal.clone()),
    };
  }

  // The left dagger's blade line (twin daggers only)
  offhandSegment() {
    const L = CONFIG.WEAPONS.daggers.length;
    return {
      hilt: this.offhand.localToWorld(new THREE.Vector3(0, 0, 0.1)),
      tip: this.offhand.localToWorld(new THREE.Vector3(0, 0, 0.1 + L)),
    };
  }

  // How see-through the body is (used by the x-ray effect)
  setOpacity(a) {
    this.bodyMat.opacity = a;
    this.bodyMat.depthWrite = a > 0.99;
    this.accentMat.transparent = a < 0.99;
    this.accentMat.opacity = a;
  }

  // Show/hide the x-ray bone lines; call every frame while active
  updateXray(scene, on, strength = 1) {
    if (on && !this.xray.parent) { scene.add(this.xray); scene.add(this.xraySkull); }
    this.xray.visible = this.xraySkull.visible = on;
    if (!on) return;
    const arr = this.xray.geometry.attributes.position.array;
    let k = 0;
    for (const [a, b] of BONE_LINKS) {
      this.worldPos(a, _v); arr.set([_v.x, _v.y, _v.z], k); k += 3;
      this.worldPos(b, _v); arr.set([_v.x, _v.y, _v.z], k); k += 3;
    }
    // the sword "bone" too
    const s = this.swordSegment();
    arr.set([s.hilt.x, s.hilt.y, s.hilt.z, s.tip.x, s.tip.y, s.tip.z], k);
    this.xray.geometry.attributes.position.needsUpdate = true;
    this.xray.material.opacity = strength;
    this.headTop(_v);
    this.bones.head.getWorldPosition(this.xraySkull.position).lerp(_v, 0.5);
    this.xraySkull.material.opacity = strength;
  }

  dispose(scene) {
    scene.remove(this.xray);
    scene.remove(this.xraySkull);
  }
}
