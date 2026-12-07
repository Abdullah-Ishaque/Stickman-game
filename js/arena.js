// =============================================================================
// arena.js — builds the 3D world: renderer, camera, lights, post-processing,
// and the arena: a stone temple platform at dusk with fire braziers.
//
// Look & feel references: dark moody arenas with warm firelight (Mortal
// Kombat), silhouettes against a big sky (Shadow Fight). Every texture is
// DRAWN WITH CODE on a <canvas> — no image files needed.
//
// "Realistic" lighting tricks used here:
//   * PBR materials (MeshStandardMaterial: roughness/metalness)
//   * ACES filmic TONE MAPPING (like a movie camera handles bright & dark)
//   * an ENVIRONMENT MAP so metal (swords) reflects something
//   * soft SHADOWS, ambient occlusion (GTAO), fog, color grading, film grain
// =============================================================================
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CONFIG } from './config.js';

// -----------------------------------------------------------------------------
// FINAL "GRADE" pass: vignette + film grain + chromatic aberration (color
// fringes on big impacts) + a little contrast. Runs after tone mapping.
// -----------------------------------------------------------------------------
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null }, strength: { value: 0.25 }, time: { value: 0 },
    grain: { value: 0.045 }, ca: { value: 0 }, contrast: { value: 1.08 }, saturation: { value: 0.92 },
  },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float strength, time, grain, ca, contrast, saturation; varying vec2 vUv;
    float rand(vec2 co) { return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 dir = vUv - 0.5;
      // chromatic aberration: red/blue sampled slightly apart near the edges
      vec3 c;
      c.r = texture2D(tDiffuse, vUv + dir * ca).r;
      c.g = texture2D(tDiffuse, vUv).g;
      c.b = texture2D(tDiffuse, vUv - dir * ca).b;
      // contrast + saturation
      c = (c - 0.5) * contrast + 0.5;
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, saturation);
      // vignette
      float d = length(dir);
      c *= 1.0 - smoothstep(0.3, 0.85, d) * strength;
      // film grain
      c += (rand(vUv * 1000.0 + time) - 0.5) * grain;
      gl_FragColor = vec4(c, 1.0);
    }`,
};

// =============================================================================
// Procedural textures (drawn on canvases)
// =============================================================================
const rnd = (a, b) => a + Math.random() * (b - a);

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

// Sprinkle noise so surfaces don't look flat/plastic
function noise(g, w, h, count, light, dark) {
  for (let i = 0; i < count; i++) {
    g.fillStyle = Math.random() < 0.5 ? `rgba(255,255,255,${rnd(0, light)})` : `rgba(0,0,0,${rnd(0, dark)})`;
    const s = rnd(1, 4);
    g.fillRect(Math.random() * w, Math.random() * h, s, s);
  }
}

function crack(g, x, y, len, width) {
  g.beginPath();
  g.moveTo(x, y);
  let a = Math.random() * Math.PI * 2;
  for (let i = 0; i < len; i++) {
    a += rnd(-0.6, 0.6);
    x += Math.cos(a) * 9; y += Math.sin(a) * 9;
    g.lineTo(x, y);
  }
  g.lineWidth = width;
  g.stroke();
}

// The round floor: rings of stone tiles, an emblem in the middle, cracks, stains.
// Returns { map (color), bump (height) }. Drawn in POLAR layout to fit the disc.
function floorTextures() {
  const S = 2048, C = S / 2;
  const [cc, g] = canvas(S, S);
  const [bc, b] = canvas(S, S);
  g.fillStyle = '#4b4740'; g.fillRect(0, 0, S, S);
  b.fillStyle = '#bbb'; b.fillRect(0, 0, S, S);
  noise(g, S, S, 60000, 0.06, 0.12);
  noise(b, S, S, 30000, 0.15, 0.15);

  // stains / weathering
  for (let i = 0; i < 60; i++) {
    const x = Math.random() * S, y = Math.random() * S, r = rnd(40, 220);
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(20,18,15,${rnd(0.1, 0.3)})`);
    grad.addColorStop(1, 'rgba(20,18,15,0)');
    g.fillStyle = grad; g.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // rings of tiles
  const rings = [0.16, 0.3, 0.44, 0.58, 0.72, 0.86, 1.0].map((k) => k * C);
  const joint = (ctx, color, w) => { ctx.strokeStyle = color; ctx.lineWidth = w; };
  for (const ctx of [g, b]) {
    joint(ctx, ctx === g ? '#1d1b18' : '#222', ctx === g ? 5 : 9);
    for (const r of rings) { ctx.beginPath(); ctx.arc(C, C, r, 0, Math.PI * 2); ctx.stroke(); }
    for (let i = 1; i < rings.length; i++) {
      const r0 = rings[i - 1], r1 = rings[i];
      const n = Math.round((Math.PI * 2 * r1) / 230);         // tiles in this ring
      const off = Math.random() * Math.PI;
      for (let k = 0; k < n; k++) {
        const a = off + (k / n) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(C + Math.cos(a) * r0, C + Math.sin(a) * r0);
        ctx.lineTo(C + Math.cos(a) * r1, C + Math.sin(a) * r1);
        ctx.stroke();
      }
    }
  }
  // per-tile color variation (paint each tile slightly lighter/darker)
  for (let i = 0; i < 900; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * C;
    g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,240,220' : '0,0,0'},${rnd(0.02, 0.07)})`;
    g.beginPath(); g.arc(C + Math.cos(a) * r, C + Math.sin(a) * r, rnd(30, 90), 0, Math.PI * 2); g.fill();
  }

  // central emblem: carved circles + an 8-pointed star with a faint ember glow
  g.save();
  g.translate(C, C);
  g.strokeStyle = '#2a2520'; g.lineWidth = 10;
  for (const r of [rings[0] * 0.95, rings[0] * 0.6]) { g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke(); }
  g.strokeStyle = 'rgba(255,120,40,0.16)'; g.lineWidth = 3;
  g.beginPath();
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * Math.PI * 2, r = i % 2 ? rings[0] * 0.35 : rings[0] * 0.9;
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.stroke();
  g.restore();
  b.save(); b.translate(C, C); b.strokeStyle = '#333'; b.lineWidth = 12;
  b.beginPath(); b.arc(0, 0, rings[0] * 0.95, 0, Math.PI * 2); b.stroke(); b.restore();

  // cracks
  g.strokeStyle = 'rgba(15,13,11,0.8)'; b.strokeStyle = '#444';
  for (let i = 0; i < 45; i++) {
    const x = Math.random() * S, y = Math.random() * S, len = rnd(6, 20);
    const st = Math.random();
    Math.random = mulberry(st);            // same random path for color & bump
    crack(g, x, y, len, rnd(1.5, 3));
    Math.random = mulberry(st);
    crack(b, x, y, len, 4);
    Math.random = realRandom;
  }

  const map = new THREE.CanvasTexture(cc);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const bump = new THREE.CanvasTexture(bc);
  return { map, bump };
}
const realRandom = Math.random;
function mulberry(seed) {
  let a = Math.floor(seed * 4294967296);
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Stone BLOCKS (columns, platform side): staggered rows of blocks
function blockTextures(base = '#55504a') {
  const W = 1024, H = 1024;
  const [cc, g] = canvas(W, H);
  const [bc, b] = canvas(W, H);
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  b.fillStyle = '#bbb'; b.fillRect(0, 0, W, H);
  noise(g, W, H, 25000, 0.07, 0.14);
  noise(b, W, H, 15000, 0.2, 0.2);
  const rowH = 128, colW = 256;
  for (let y = 0, row = 0; y < H; y += rowH, row++) {
    for (let x = -(row % 2) * colW / 2; x < W; x += colW) {
      g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,240,220' : '0,0,0'},${rnd(0.02, 0.09)})`;
      g.fillRect(x + 3, y + 3, colW - 6, rowH - 6);
    }
    for (const [ctx, col, w] of [[g, '#1f1c19', 6], [b, '#222', 10]]) {
      ctx.fillStyle = col;
      ctx.fillRect(0, y, W, w / 2);
      for (let x = -(row % 2) * colW / 2; x < W; x += colW) ctx.fillRect(x, y, w / 2, rowH);
    }
  }
  g.strokeStyle = 'rgba(15,13,11,0.7)';
  for (let i = 0; i < 12; i++) crack(g, Math.random() * W, Math.random() * H, rnd(4, 12), 2);
  const map = new THREE.CanvasTexture(cc);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const bump = new THREE.CanvasTexture(bc);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  return { map, bump };
}

// A soft round glow sprite texture (moon, fire glow)
function glowTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  const [c, g] = canvas(256, 256);
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, inner);
  grad.addColorStop(0.25, inner);
  grad.addColorStop(1, outer);
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// =============================================================================
export function createWorld(container) {
  // --- Renderer -------------------------------------------------------------------
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;  // filmic look, no harsh clipping
  renderer.toneMappingExposure = 1.05;
  container.appendChild(renderer.domElement);

  // --- Scene, fog, camera ---------------------------------------------------------
  const scene = new THREE.Scene();
  const FOG = new THREE.Color(0x171c28);   // theme 'surface' color
  scene.fog = new THREE.FogExp2(FOG, 0.016);
  const camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.1, 400);
  camera.position.set(0, 4, -10);

  // Reflections for metal & stone: a soft "studio" environment, kept dim
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.3;

  // --- Sky: a gradient dome (deep blue above, dusky purple/orange at the horizon)
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(300, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(0x080b12) }, mid: { value: new THREE.Color(0x1d2232) }, horizon: { value: new THREE.Color(0x7a3a2c) } }, // theme background -> surface -> warm red horizon
      vertexShader: `varying vec3 vP; void main() { vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 top, mid, horizon; varying vec3 vP;
        void main() {
          float h = vP.y;
          vec3 c = mix(horizon, mid, smoothstep(-0.02, 0.18, h));
          c = mix(c, top, smoothstep(0.18, 0.7, h));
          gl_FragColor = vec4(c, 1.0);
        }`,
    })
  );
  scene.add(sky);

  // Moon + glow
  const moonDir = new THREE.Vector3(-0.55, 0.42, -0.72).normalize();
  const moonGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(255,235,210,0.55)'), fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
  moonGlow.scale.setScalar(90);
  moonGlow.position.copy(moonDir).multiplyScalar(250);
  const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(255,245,230,1)', 'rgba(255,245,230,0)'), fog: false, depthWrite: false }));
  moon.scale.setScalar(26);
  moon.position.copy(moonDir).multiplyScalar(248);
  scene.add(moonGlow, moon);

  // Stars (dim)
  const starPos = [];
  for (let i = 0; i < 1200; i++) {
    const v = new THREE.Vector3().randomDirection();
    if (v.y < 0.15) continue;
    starPos.push(...v.multiplyScalar(280).toArray());
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0x9aa4c8, size: 0.6, fog: false, transparent: true, opacity: 0.7 })));

  // Mountain ranges: jagged rings of silhouettes that fade into the fog
  function mountains(radius, height, color, seed) {
    const segs = 160, pos = [], idx = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const h = height * (0.35 + 0.65 * Math.abs(Math.sin(a * 3 + seed) * Math.cos(a * 7 + seed * 2) + 0.3 * Math.sin(a * 17 + seed)));
      pos.push(Math.cos(a) * radius, -2, Math.sin(a) * radius, Math.cos(a) * radius, h, Math.sin(a) * radius);
      if (i < segs) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
    scene.add(m);
  }
  mountains(160, 38, 0x1b1726, 1);
  mountains(110, 22, 0x15111c, 4);

  // --- Lights ----------------------------------------------------------------------
  scene.add(new THREE.HemisphereLight(0x5a6a9a, 0x1a1210, 0.55));
  // Cool moonlight from the moon's direction (main shadows)
  const moonLight = new THREE.DirectionalLight(0xb8c4ff, 1.5);
  moonLight.position.copy(moonDir).multiplyScalar(40);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(2048, 2048);
  moonLight.shadow.bias = -0.0004;
  moonLight.shadow.normalBias = 0.02;
  const s = CONFIG.ARENA_RADIUS + 3;
  Object.assign(moonLight.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 90 });
  scene.add(moonLight);
  // A warm low "bounce" light from the opposite side (fire glow on the stones)
  const fill = new THREE.DirectionalLight(0xff9a5a, 0.35);
  fill.position.set(15, 6, 18);
  scene.add(fill);

  // --- Platform --------------------------------------------------------------------
  const R = CONFIG.ARENA_RADIUS;
  const fl = floorTextures();
  const blocks = blockTextures();
  const sideMap = blocks.map.clone(); sideMap.repeat.set(10, 0.5); sideMap.needsUpdate = true;
  const sideBump = blocks.bump.clone(); sideBump.repeat.set(10, 0.5); sideBump.needsUpdate = true;
  const topMat = new THREE.MeshStandardMaterial({ map: fl.map, bumpMap: fl.bump, bumpScale: 1.2, roughness: 0.88, metalness: 0.05 });
  const sideMat = new THREE.MeshStandardMaterial({ map: sideMap, bumpMap: sideBump, bumpScale: 1, roughness: 0.92 });
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.4, R + 0.6, 1.2, 128), [sideMat, topMat, sideMat]);
  floor.position.y = -0.6;
  floor.receiveShadow = true;
  scene.add(floor);
  // A wider lower step and the ground far below
  const step = new THREE.Mesh(new THREE.CylinderGeometry(R + 1.8, R + 2.2, 0.6, 128), sideMat);
  step.position.y = -1.3;
  step.receiveShadow = true;
  scene.add(step);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(220, 64),
    new THREE.MeshStandardMaterial({ color: 0x15131a, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -1.6;
  ground.receiveShadow = true;
  scene.add(ground);

  // Low carved curb at the edge (that's where the invisible wall is)
  const curb = new THREE.Mesh(new THREE.TorusGeometry(R + 0.15, 0.16, 8, 160),
    new THREE.MeshStandardMaterial({ map: blocks.map, roughness: 0.9, color: 0x9a948a }));
  curb.rotation.x = Math.PI / 2;
  curb.position.y = 0.05;
  curb.castShadow = true; curb.receiveShadow = true;
  scene.add(curb);
  // faint glowing rune circle inlaid near the edge
  const runes = new THREE.Mesh(new THREE.RingGeometry(R - 0.75, R - 0.68, 160),
    new THREE.MeshBasicMaterial({ color: 0xff7a30, transparent: true, opacity: 0.25, depthWrite: false }));
  runes.rotation.x = -Math.PI / 2;
  runes.position.y = 0.012;
  scene.add(runes);

  // --- Pillars: stone columns with fire braziers on top ---------------------------
  const pillars = [];
  const braziers = [];
  const pillarMat = new THREE.MeshStandardMaterial({ map: blocks.map, bumpMap: blocks.bump, bumpScale: 1.2, roughness: 0.9 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x2a2520, roughness: 0.45, metalness: 0.85 });
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    const x = Math.cos(a) * CONFIG.PILLAR_DISTANCE, z = Math.sin(a) * CONFIG.PILLAR_DISTANCE;
    const pr = CONFIG.PILLAR_RADIUS, h = CONFIG.PILLAR_HEIGHT;
    const col = new THREE.Group();
    col.position.set(x, 0, z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(pr * 1.3, pr * 1.4, 0.5, 24), pillarMat);
    base.position.y = 0.25;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(pr * 0.92, pr, h - 0.9, 24), pillarMat);
    shaft.position.y = 0.5 + (h - 0.9) / 2;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(pr * 1.3, pr * 1.0, 0.4, 24), pillarMat);
    cap.position.y = h - 0.2;
    // brazier bowl (a lathe = a profile spun around)
    const bowl = new THREE.Mesh(new THREE.LatheGeometry([
      new THREE.Vector2(0.15, 0), new THREE.Vector2(0.55, 0.12), new THREE.Vector2(0.85, 0.45), new THREE.Vector2(0.9, 0.55), new THREE.Vector2(0.8, 0.55),
    ], 24), metal);
    bowl.position.y = h;
    // glowing coals
    const coals = new THREE.Mesh(new THREE.CircleGeometry(0.78, 20), new THREE.MeshBasicMaterial({ color: 0xff6a1a }));
    coals.rotation.x = -Math.PI / 2;
    coals.position.y = h + 0.45;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(255,150,60,0.9)'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    glow.scale.setScalar(4.5);
    glow.position.y = h + 1.0;
    for (const m of [base, shaft, cap, bowl]) { m.castShadow = true; m.receiveShadow = true; }
    col.add(base, shaft, cap, bowl, coals, glow);
    scene.add(col);
    const light = new THREE.PointLight(0xff8a3a, 30, 22, 1.6);
    light.position.set(x, h + 1.2, z);
    scene.add(light);
    braziers.push({ x, y: h + 0.5, z, light, glow, phase: Math.random() * 10 });
    pillars.push({ x, z, r: pr });
  }

  // --- Scenery outside the arena: stone lanterns + temple gate silhouettes ---------
  const darkStone = new THREE.MeshStandardMaterial({ color: 0x2c2926, roughness: 0.95 });
  const lanternLights = new THREE.MeshBasicMaterial({ color: 0xffa860 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.13;
    const lx = Math.cos(a) * (R + 3.2), lz = Math.sin(a) * (R + 3.2);
    const l = new THREE.Group();
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.2, 0.3), darkStone); post.position.y = -0.4;
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.5, 0.55), darkStone); box.position.y = 0.45;
    const lit = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.3, 0.6), lanternLights); lit.position.y = 0.45;
    const lit2 = lit.clone(); lit2.rotation.y = Math.PI / 2;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.35, 4), darkStone); roof.position.y = 0.85; roof.rotation.y = Math.PI / 4;
    l.add(post, box, lit, lit2, roof);
    l.position.set(lx, -1.0, lz);
    l.children.forEach((m) => { m.castShadow = true; });
    scene.add(l);
  }
  function gate(x, z, rotY, scale) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0x3a1512, roughness: 0.8 });
    const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, 10, 12), mat); p1.position.set(-4, 5, 0);
    const p2 = p1.clone(); p2.position.x = 4;
    const top = new THREE.Mesh(new THREE.BoxGeometry(12, 0.8, 1.1), mat); top.position.y = 10.2;
    const top2 = new THREE.Mesh(new THREE.BoxGeometry(10, 0.5, 0.8), mat); top2.position.y = 8.6;
    g.add(p1, p2, top, top2);
    g.position.set(x, -1.6, z);
    g.rotation.y = rotY;
    g.scale.setScalar(scale);
    scene.add(g);
  }
  gate(0, -46, 0, 1.3);
  gate(38, 30, -2.3, 1.1);
  gate(-40, 26, 2.2, 1.0);

  // --- Post-processing --------------------------------------------------------------
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  // Ambient occlusion: soft contact shadows where things meet (feet on the floor…)
  const gtao = new GTAOPass(scene, camera, window.innerWidth, window.innerHeight);
  gtao.blendIntensity = 0.85;
  composer.addPass(gtao);
  // Depth of field — only during cinematics (camera.js switches it on)
  const bokeh = new BokehPass(scene, camera, { focus: 5, aperture: 0.004, maxblur: 0.0 });
  bokeh.enabled = false;
  composer.addPass(bokeh);
  // Bloom: only really bright things (fire, magic, sparks) glow now
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.6, 0.45, 0.82);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());        // tone mapping + sRGB happen here
  const grade = new ShaderPass(GradeShader);  // vignette, grain, color fringes
  composer.addPass(grade);
  const smaa = new SMAAPass(window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio());
  composer.addPass(smaa);                     // smooth jagged edges

  // --- Graphics quality (menu setting) ------------------------------------------------
  function setQuality(q) {
    const high = q !== 'low';
    renderer.setPixelRatio(high ? Math.min(window.devicePixelRatio, 2) : 1);
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
    gtao.enabled = high;
    smaa.enabled = high;
    moonLight.shadow.mapSize.set(high ? 4096 : 1024, high ? 4096 : 1024);
    moonLight.shadow.map?.dispose();
    moonLight.shadow.map = null;
  }

  // --- Living atmosphere: flickering fire, embers & dust drifting in the air ------
  let t = 0;
  const atmosphere = {
    update(dt, effects) {
      t += dt;
      for (const b of braziers) {
        // flicker = a couple of sine waves + a bit of randomness
        const f = 0.8 + 0.12 * Math.sin(t * 13 + b.phase) + 0.08 * Math.sin(t * 29 + b.phase * 2) + Math.random() * 0.06;
        b.light.intensity = 30 * f;
        b.glow.material.opacity = 0.7 + 0.3 * f;
        if (effects && Math.random() < dt * 40) effects.emit('fire', b.x + rnd(-0.4, 0.4), b.y + 0.1, b.z + rnd(-0.4, 0.4), 1, 0.2);
        if (effects && Math.random() < dt * 5) effects.emit('ember', b.x, b.y + 0.4, b.z, 1, 0.4);
      }
      // drifting embers / dust motes across the arena
      if (effects && Math.random() < dt * 6) {
        effects.emit('mote', rnd(-R, R), rnd(0.3, 4), rnd(-R, R), 1, 0.1, { x: 0.4, y: 0.15, z: 0.2 });
      }
    },
  };

  // --- Keep everything sized to the window ----------------------------------------
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
  });

  // (post.vignette is the grade pass: camera.js animates its "strength")
  return { renderer, scene, camera, composer, pillars, atmosphere, setQuality, post: { bokeh, vignette: grade, grade, bloom, gtao } };
}

// Pushes a circle (x, z, radius) out of pillars and keeps it inside the arena.
// Returns the corrected {x, z, hit}. hit = true if we bumped into something
// (used for "wall slams").
export function collideWithWorld(x, z, radius, pillars) {
  let hit = false;
  for (const p of pillars) {
    const dx = x - p.x, dz = z - p.z;
    const d = Math.hypot(dx, dz);
    const min = p.r + radius;
    if (d < min && d > 0.0001) {
      x = p.x + (dx / d) * min;
      z = p.z + (dz / d) * min;
      hit = true;
    }
  }
  const max = CONFIG.ARENA_RADIUS - radius;
  const d = Math.hypot(x, z);
  if (d > max) {
    x = (x / d) * max;
    z = (z / d) * max;
    hit = true;
  }
  return { x, z, hit };
}
