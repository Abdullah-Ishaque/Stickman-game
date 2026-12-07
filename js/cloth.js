// =============================================================================
// cloth.js — flowing cloth RIBBONS (headband tails, sash ends).
//
// Secondary motion makes characters feel alive: when the fighter spins or
// dashes, the ribbons lag behind and swing, then settle. Same VERLET idea as
// the ragdoll: a chain of points, each remembers its last position (=speed),
// gravity pulls it down, and sticks keep neighbours at a fixed distance.
// The first point is glued to a bone. We draw a flat strip through the points.
// =============================================================================
import * as THREE from 'three';

const GRAVITY = -9;
const _a = new THREE.Vector3();

export class Ribbon {
  /**
   * bone: the bone it hangs from; offset: where on the bone (local coords)
   * length: meters; width: meters; count: number of points; material
   */
  constructor(scene, bone, offset, { length = 0.45, width = 0.045, count = 7, material }) {
    this.scene = scene;
    this.bone = bone;
    this.offset = offset.clone();
    this.seg = length / (count - 1);
    this.width = width;
    this.pts = Array.from({ length: count }, () => ({ pos: new THREE.Vector3(), prev: new THREE.Vector3() }));
    this.geo = new THREE.BufferGeometry();
    this.positions = new Float32Array(count * 2 * 3);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    const idx = [];
    for (let i = 0; i < count - 1; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    this.geo.setIndex(idx);
    this.mesh = new THREE.Mesh(this.geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    scene.add(this.mesh);
    this.ready = false;
  }

  anchor() { return this.bone.localToWorld(_a.copy(this.offset)); }

  // put every point straight down from the anchor (new round / teleport)
  snap() {
    const a = this.anchor();
    this.pts.forEach((p, i) => { p.pos.set(a.x, a.y - i * this.seg, a.z); p.prev.copy(p.pos); });
    this.ready = true;
  }

  update(dt, wind = 0, camPos = null) {
    if (!this.ready) this.snap();
    const a = this.anchor();
    if (a.distanceTo(this.pts[0].pos) > 1.5) this.snap();      // teleported
    if (dt > 0) {
      const h = Math.min(dt, 1 / 30);
      this.pts[0].pos.copy(a);
      this.pts[0].prev.copy(a);
      for (let i = 1; i < this.pts.length; i++) {
        const p = this.pts[i];
        const vx = (p.pos.x - p.prev.x) * 0.96, vy = (p.pos.y - p.prev.y) * 0.96, vz = (p.pos.z - p.prev.z) * 0.96;
        p.prev.copy(p.pos);
        p.pos.x += vx + wind * h * h * 4 * Math.sin(performance.now() / 300 + i);
        p.pos.y += vy + GRAVITY * h * h;
        p.pos.z += vz;
        if (p.pos.y < 0.02) p.pos.y = 0.02;
      }
      for (let it = 0; it < 4; it++) {
        for (let i = 1; i < this.pts.length; i++) {
          const A = this.pts[i - 1].pos, B = this.pts[i].pos;
          const dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z;
          const d = Math.hypot(dx, dy, dz) || 1e-6;
          const k = (d - this.seg) / d;
          if (i === 1) { B.x -= dx * k; B.y -= dy * k; B.z -= dz * k; }        // anchor doesn't move
          else { A.x += dx * k * 0.5; A.y += dy * k * 0.5; A.z += dz * k * 0.5; B.x -= dx * k * 0.5; B.y -= dy * k * 0.5; B.z -= dz * k * 0.5; }
        }
      }
    }
    // build the strip: each point gets two vertices, sideways from the chain.
    // "Sideways" = across the chain AND facing the camera, so the ribbon
    // never turns into an invisible thin line when seen edge-on.
    const side = new THREE.Vector3(1, 0, 0).applyQuaternion(this.bone.getWorldQuaternion(new THREE.Quaternion()));
    const seg = new THREE.Vector3(), toCam = new THREE.Vector3();
    for (let i = 0; i < this.pts.length; i++) {
      const p = this.pts[i].pos;
      if (camPos) {
        const q = this.pts[Math.min(i + 1, this.pts.length - 1)].pos, o = this.pts[Math.max(i - 1, 0)].pos;
        seg.subVectors(q, o);
        toCam.subVectors(camPos, p);
        side.crossVectors(seg, toCam);
        if (side.lengthSq() < 1e-8) side.set(1, 0, 0);
        side.normalize();
      }
      const w = this.width * (1 - (i / this.pts.length) * 0.4) / 2;   // tapers toward the end
      this.positions.set([p.x - side.x * w, p.y - side.y * w, p.z - side.z * w, p.x + side.x * w, p.y + side.y * w, p.z + side.z * w], i * 6);
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.computeVertexNormals();
  }

  setVisible(v) { this.mesh.visible = v; }
  dispose() { this.scene.remove(this.mesh); this.geo.dispose(); }
}
