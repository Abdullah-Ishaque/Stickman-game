// =============================================================================
// arena.js — builds the 3D world: renderer, camera, lights, post-processing,
// and FOUR arenas you can pick from:
//
//   temple  – Dusk Temple: a stone platform with fire braziers (the original)
//   ice     – Frozen Cavern: shiny ice floor, crystal pillars, snow
//   rooftop – Neon Rooftop: a helipad on a skyscraper in the rain, NO walls
//   forge   – Magma Forge: basalt floor with glowing cracks over a lava sea
//
// Every texture is DRAWN WITH CODE on a <canvas> — no image files needed.
// Each arena is built the first time it is used, then kept (hidden) so that
// switching back is instant. Arena hazards (falling icicles, lava vents,
// ring-outs, breakable pillars) live in hazards.js.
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
    hurt: { value: 0 },
  },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float strength, time, grain, ca, contrast, saturation, hurt; varying vec2 vUv;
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
      c = mix(vec3(l), c, saturation * (1.0 - hurt * 0.5));
      // vignette (turns red and pulses when the player is low on health)
      float d = length(dir);
      float v = smoothstep(0.3, 0.85, d);
      c *= 1.0 - v * strength;
      c = mix(c, vec3(0.55, 0.02, 0.0), v * hurt * 0.55);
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

const realRandom = Math.random;
function mulberry(seed) {
  let a = Math.floor(seed * 4294967296);
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const toTex = (c, srgb = true) => {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};

/**
 * The round floor, drawn in POLAR layout to fit the disc.
 * pal = { base, joint, tileTint, emblem, emblemGlow, crack, stains, tiles (true = rings of tiles),
 *         glow (color of glowing cracks -> emissive map), marks (fn(g, C) for paint) }
 * Returns { map, bump, emissive? }.
 */
function floorTextures(pal) {
  const S = 2048, C = S / 2;
  const [cc, g] = canvas(S, S);
  const [bc, b] = canvas(S, S);
  let ec = null, e = null;
  if (pal.glow) { [ec, e] = canvas(S, S); e.fillStyle = '#000'; e.fillRect(0, 0, S, S); }
  g.fillStyle = pal.base; g.fillRect(0, 0, S, S);
  b.fillStyle = '#bbb'; b.fillRect(0, 0, S, S);
  noise(g, S, S, 60000, pal.noiseLight ?? 0.06, pal.noiseDark ?? 0.12);
  noise(b, S, S, 30000, 0.15, 0.15);

  // stains / weathering
  for (let i = 0; i < (pal.stains ?? 60); i++) {
    const x = Math.random() * S, y = Math.random() * S, r = rnd(40, 220);
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, pal.stainColor ?? `rgba(20,18,15,${rnd(0.1, 0.3)})`);
    grad.addColorStop(1, 'rgba(20,18,15,0)');
    g.fillStyle = grad; g.fillRect(x - r, y - r, r * 2, r * 2);
  }

  const rings = [0.16, 0.3, 0.44, 0.58, 0.72, 0.86, 1.0].map((k) => k * C);
  if (pal.tiles !== false) {
    const joint = (ctx, color, w) => { ctx.strokeStyle = color; ctx.lineWidth = w; };
    for (const ctx of [g, b]) {
      joint(ctx, ctx === g ? pal.joint : '#222', ctx === g ? 5 : 9);
      for (const r of rings) { ctx.beginPath(); ctx.arc(C, C, r, 0, Math.PI * 2); ctx.stroke(); }
      for (let i = 1; i < rings.length; i++) {
        const r0 = rings[i - 1], r1 = rings[i];
        const n = Math.round((Math.PI * 2 * r1) / 230);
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
    for (let i = 0; i < 900; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * C;
      g.fillStyle = `rgba(${Math.random() < 0.5 ? (pal.tileTint ?? '255,240,220') : '0,0,0'},${rnd(0.02, 0.07)})`;
      g.beginPath(); g.arc(C + Math.cos(a) * r, C + Math.sin(a) * r, rnd(30, 90), 0, Math.PI * 2); g.fill();
    }
  }

  // central emblem: carved circles + an 8-pointed star
  if (pal.emblem) {
    g.save();
    g.translate(C, C);
    g.strokeStyle = pal.emblem; g.lineWidth = 10;
    for (const r of [rings[0] * 0.95, rings[0] * 0.6]) { g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke(); }
    g.strokeStyle = pal.emblemGlow; g.lineWidth = 3;
    g.beginPath();
    for (let i = 0; i <= 16; i++) {
      const a = (i / 16) * Math.PI * 2, r = i % 2 ? rings[0] * 0.35 : rings[0] * 0.9;
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.stroke();
    g.restore();
    b.save(); b.translate(C, C); b.strokeStyle = '#333'; b.lineWidth = 12;
    b.beginPath(); b.arc(0, 0, rings[0] * 0.95, 0, Math.PI * 2); b.stroke(); b.restore();
  }

  pal.marks?.(g, C, S);

  // cracks (on ice they are white, in the forge they GLOW)
  g.strokeStyle = pal.crack ?? 'rgba(15,13,11,0.8)'; b.strokeStyle = '#444';
  if (e) e.strokeStyle = pal.glow;
  for (let i = 0; i < (pal.cracks ?? 45); i++) {
    const x = Math.random() * S, y = Math.random() * S, len = rnd(6, pal.crackLen ?? 20);
    const st = Math.random();
    const w = rnd(1.5, pal.crackWidth ?? 3);
    Math.random = mulberry(st);            // same random path for color, bump & glow
    crack(g, x, y, len, w);
    Math.random = mulberry(st);
    crack(b, x, y, len, 4);
    if (e) { Math.random = mulberry(st); crack(e, x, y, len, w * 2.2); }
    Math.random = realRandom;
  }

  return { map: toTex(cc), bump: toTex(bc, false), emissive: ec ? toTex(ec) : null };
}

// Stone BLOCKS (columns, platform side): staggered rows of blocks
function blockTextures(base = '#55504a', jointColor = '#1f1c19') {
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
    for (const [ctx, col, w] of [[g, jointColor, 6], [b, '#222', 10]]) {
      ctx.fillStyle = col;
      ctx.fillRect(0, y, W, w / 2);
      for (let x = -(row % 2) * colW / 2; x < W; x += colW) ctx.fillRect(x, y, w / 2, rowH);
    }
  }
  g.strokeStyle = 'rgba(15,13,11,0.7)';
  for (let i = 0; i < 12; i++) crack(g, Math.random() * W, Math.random() * H, rnd(4, 12), 2);
  const map = toTex(cc);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const bump = toTex(bc, false);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  return { map, bump };
}

// Skyscraper windows: a grid of dark windows, some lit
function windowTexture(colors) {
  const [c, g] = canvas(256, 512);
  g.fillStyle = '#07080d'; g.fillRect(0, 0, 256, 512);
  for (let y = 8; y < 512; y += 22) {
    for (let x = 8; x < 256; x += 20) {
      if (Math.random() < 0.38) {
        g.fillStyle = colors[(Math.random() * colors.length) | 0];
        g.globalAlpha = rnd(0.35, 1);
        g.fillRect(x, y, 12, 13);
      }
    }
  }
  g.globalAlpha = 1;
  const t = toTex(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// A soft round glow sprite texture (moon, fire glow)
function glowTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  const [c, g] = canvas(256, 256);
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, inner);
  grad.addColorStop(0.25, inner);
  grad.addColorStop(1, outer);
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
  return toTex(c);
}

// Jagged rings of silhouettes that fade into the fog (mountains, cave walls)
function silhouetteRing(group, radius, height, color, seed, base = -2) {
  const segs = 160, pos = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const h = height * (0.35 + 0.65 * Math.abs(Math.sin(a * 3 + seed) * Math.cos(a * 7 + seed * 2) + 0.3 * Math.sin(a * 17 + seed)));
    pos.push(Math.cos(a) * radius, base, Math.sin(a) * radius, Math.cos(a) * radius, h, Math.sin(a) * radius);
    if (i < segs) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  group.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })));
}

function shadowed(...meshes) { for (const m of meshes) { m.castShadow = true; m.receiveShadow = true; } }

// The four pillar spots (same for every arena)
function pillarSpots() {
  return [0, 1, 2, 3].map((i) => {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    return { x: Math.cos(a) * CONFIG.PILLAR_DISTANCE, z: Math.sin(a) * CONFIG.PILLAR_DISTANCE };
  });
}

// The round fighting platform. topMat on top, sideMat around.
function platform(group, topMat, sideMat, depth = 1.2) {
  const R = CONFIG.ARENA_RADIUS;
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.4, R + 0.6, depth, 128), [sideMat, topMat, sideMat]);
  floor.position.y = -depth / 2;
  floor.receiveShadow = true;
  group.add(floor);
  return floor;
}

// =============================================================================
// ARENA BUILDERS. Each returns:
//   { group, theme, pillars: [{x, z, r, group}], update(dt, effects, t),
//     openEdge (no wall: ring-outs), slippery, vents: [{x, z}], icicles, sky... }
// =============================================================================
const BUILDERS = {
  // ---------------------------------------------------------------- DUSK TEMPLE
  temple() {
    const group = new THREE.Group();
    const R = CONFIG.ARENA_RADIUS;
    // Moon + glow + dim stars
    const moonDir = new THREE.Vector3(-0.55, 0.42, -0.72).normalize();
    const moonGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(255,235,210,0.55)'), fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
    moonGlow.scale.setScalar(90);
    moonGlow.position.copy(moonDir).multiplyScalar(250);
    const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(255,245,230,1)', 'rgba(255,245,230,0)'), fog: false, depthWrite: false }));
    moon.scale.setScalar(26);
    moon.position.copy(moonDir).multiplyScalar(248);
    group.add(moonGlow, moon, stars(1200, 0x9aa4c8));
    silhouetteRing(group, 160, 38, 0x1b1726, 1);
    silhouetteRing(group, 110, 22, 0x15111c, 4);

    const fl = floorTextures({ base: '#4b4740', joint: '#1d1b18', emblem: '#2a2520', emblemGlow: 'rgba(255,120,40,0.16)' });
    const blocks = blockTextures();
    const sideMap = blocks.map.clone(); sideMap.repeat.set(10, 0.5); sideMap.needsUpdate = true;
    const sideBump = blocks.bump.clone(); sideBump.repeat.set(10, 0.5); sideBump.needsUpdate = true;
    const topMat = new THREE.MeshStandardMaterial({ map: fl.map, bumpMap: fl.bump, bumpScale: 1.2, roughness: 0.88, metalness: 0.05 });
    const sideMat = new THREE.MeshStandardMaterial({ map: sideMap, bumpMap: sideBump, bumpScale: 1, roughness: 0.92 });
    platform(group, topMat, sideMat);
    const step = new THREE.Mesh(new THREE.CylinderGeometry(R + 1.8, R + 2.2, 0.6, 128), sideMat);
    step.position.y = -1.3; step.receiveShadow = true;
    const ground = new THREE.Mesh(new THREE.CircleGeometry(220, 64), new THREE.MeshStandardMaterial({ color: 0x15131a, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -1.6; ground.receiveShadow = true;
    const curb = new THREE.Mesh(new THREE.TorusGeometry(R + 0.15, 0.16, 8, 160), new THREE.MeshStandardMaterial({ map: blocks.map, roughness: 0.9, color: 0x9a948a }));
    curb.rotation.x = Math.PI / 2; curb.position.y = 0.05; shadowed(curb);
    const runes = new THREE.Mesh(new THREE.RingGeometry(R - 0.75, R - 0.68, 160), new THREE.MeshBasicMaterial({ color: 0xff7a30, transparent: true, opacity: 0.25, depthWrite: false }));
    runes.rotation.x = -Math.PI / 2; runes.position.y = 0.012;
    group.add(step, ground, curb, runes);

    // Pillars: stone columns with fire braziers on top
    const pillars = [], braziers = [];
    const pillarMat = new THREE.MeshStandardMaterial({ map: blocks.map, bumpMap: blocks.bump, bumpScale: 1.2, roughness: 0.9 });
    const metal = new THREE.MeshStandardMaterial({ color: 0x2a2520, roughness: 0.45, metalness: 0.85 });
    for (const { x, z } of pillarSpots()) {
      const pr = CONFIG.PILLAR_RADIUS, h = CONFIG.PILLAR_HEIGHT;
      const col = new THREE.Group();
      col.position.set(x, 0, z);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(pr * 1.3, pr * 1.4, 0.5, 24), pillarMat); base.position.y = 0.25;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(pr * 0.92, pr, h - 0.9, 24), pillarMat); shaft.position.y = 0.5 + (h - 0.9) / 2;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(pr * 1.3, pr * 1.0, 0.4, 24), pillarMat); cap.position.y = h - 0.2;
      const bowl = new THREE.Mesh(new THREE.LatheGeometry([
        new THREE.Vector2(0.15, 0), new THREE.Vector2(0.55, 0.12), new THREE.Vector2(0.85, 0.45), new THREE.Vector2(0.9, 0.55), new THREE.Vector2(0.8, 0.55),
      ], 24), metal);
      bowl.position.y = h;
      const coals = new THREE.Mesh(new THREE.CircleGeometry(0.78, 20), new THREE.MeshBasicMaterial({ color: 0xff6a1a }));
      coals.rotation.x = -Math.PI / 2; coals.position.y = h + 0.45;
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(255,150,60,0.9)'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      glow.scale.setScalar(4.5); glow.position.y = h + 1.0;
      shadowed(base, shaft, cap, bowl);
      col.add(base, shaft, cap, bowl, coals, glow);
      group.add(col);
      const light = new THREE.PointLight(0xff8a3a, 30, 22, 1.6);
      light.position.set(x, h + 1.2, z);
      group.add(light);
      const b = { x, y: h + 0.5, z, light, glow, phase: Math.random() * 10 };
      braziers.push(b);
      pillars.push({ x, z, r: pr, group: col, light, brazier: b, debrisColor: 0x6b655c });
    }

    // Scenery outside the arena: stone lanterns + temple gate silhouettes
    const darkStone = new THREE.MeshStandardMaterial({ color: 0x2c2926, roughness: 0.95 });
    const lanternLights = new THREE.MeshBasicMaterial({ color: 0xffa860 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.13;
      const l = new THREE.Group();
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.2, 0.3), darkStone); post.position.y = -0.4;
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.5, 0.55), darkStone); box.position.y = 0.45;
      const lit = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.3, 0.6), lanternLights); lit.position.y = 0.45;
      const lit2 = lit.clone(); lit2.rotation.y = Math.PI / 2;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.35, 4), darkStone); roof.position.y = 0.85; roof.rotation.y = Math.PI / 4;
      l.add(post, box, lit, lit2, roof);
      l.position.set(Math.cos(a) * (R + 3.2), -1.0, Math.sin(a) * (R + 3.2));
      l.children.forEach((m) => { m.castShadow = true; });
      group.add(l);
    }
    const gate = (x, z, rotY, scale) => {
      const g = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ color: 0x3a1512, roughness: 0.8 });
      const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, 10, 12), mat); p1.position.set(-4, 5, 0);
      const p2 = p1.clone(); p2.position.x = 4;
      const top = new THREE.Mesh(new THREE.BoxGeometry(12, 0.8, 1.1), mat); top.position.y = 10.2;
      const top2 = new THREE.Mesh(new THREE.BoxGeometry(10, 0.5, 0.8), mat); top2.position.y = 8.6;
      g.add(p1, p2, top, top2);
      g.position.set(x, -1.6, z); g.rotation.y = rotY; g.scale.setScalar(scale);
      group.add(g);
    };
    gate(0, -46, 0, 1.3); gate(38, 30, -2.3, 1.1); gate(-40, 26, 2.2, 1.0);

    return {
      group, pillars,
      theme: {
        fog: 0x171c28, fogDensity: 0.016, sky: [0x080b12, 0x1d2232, 0x7a3a2c],
        hemi: [0x5a6a9a, 0x1a1210, 0.55], key: [0xb8c4ff, 1.5], keyDir: moonDir, fill: [0xff9a5a, 0.35], exposure: 1.05, bloom: 0.6,
      },
      update(dt, effects, t) {
        for (const b of braziers) {
          if (b.broken) continue;
          const f = 0.8 + 0.12 * Math.sin(t * 13 + b.phase) + 0.08 * Math.sin(t * 29 + b.phase * 2) + Math.random() * 0.06;
          b.light.intensity = 30 * f;
          b.glow.material.opacity = 0.7 + 0.3 * f;
          if (effects && Math.random() < dt * 40) effects.emit('fire', b.x + rnd(-0.4, 0.4), b.y + 0.1, b.z + rnd(-0.4, 0.4), 1, 0.2);
          if (effects && Math.random() < dt * 5) effects.emit('ember', b.x, b.y + 0.4, b.z, 1, 0.4);
        }
        if (effects && Math.random() < dt * 6) effects.emit('mote', rnd(-R, R), rnd(0.3, 4), rnd(-R, R), 1, 0.1, { x: 0.4, y: 0.15, z: 0.2 });
      },
    };
  },

  // ---------------------------------------------------------------- FROZEN CAVERN
  ice() {
    const group = new THREE.Group();
    const R = CONFIG.ARENA_RADIUS;
    silhouetteRing(group, 70, 46, 0x0d1c26, 2, -4);
    silhouetteRing(group, 48, 30, 0x0a1620, 5, -4);
    // cave ceiling: stalactites hanging from far above
    const iceDark = new THREE.MeshStandardMaterial({ color: 0x1a3444, roughness: 0.4, metalness: 0.1 });
    for (let i = 0; i < 70; i++) {
      const a = Math.random() * Math.PI * 2, r = rnd(R + 4, 45);
      const h = rnd(4, 14);
      const c = new THREE.Mesh(new THREE.ConeGeometry(rnd(0.5, 1.8), h, 6), iceDark);
      c.rotation.x = Math.PI;
      c.position.set(Math.cos(a) * r, 26 - h / 2, Math.sin(a) * r);
      group.add(c);
    }
    // stalagmites + frozen boulders around the arena
    const iceRock = new THREE.MeshStandardMaterial({ color: 0x4f7f99, roughness: 0.25, metalness: 0.15, emissive: 0x0b2a3a, emissiveIntensity: 0.4 });
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * Math.PI * 2, r = rnd(R + 3, 36);
      const h = rnd(2, 9);
      const c = new THREE.Mesh(new THREE.ConeGeometry(rnd(0.6, 1.6), h, 6), iceRock);
      c.position.set(Math.cos(a) * r, -1.6 + h / 2, Math.sin(a) * r);
      c.rotation.z = rnd(-0.15, 0.15);
      shadowed(c);
      group.add(c);
    }

    const fl = floorTextures({
      base: '#5f8396', joint: '#2b4656', tileTint: '220,245,255', emblem: '#3c6074', emblemGlow: 'rgba(140,230,255,0.35)',
      crack: 'rgba(235,250,255,0.55)', stainColor: 'rgba(200,240,255,0.18)', cracks: 70, noiseLight: 0.1,
    });
    const topMat = new THREE.MeshStandardMaterial({ map: fl.map, bumpMap: fl.bump, bumpScale: 0.6, roughness: 0.18, metalness: 0.15 });
    const sideMat = new THREE.MeshStandardMaterial({ color: 0x3e6a80, roughness: 0.2, metalness: 0.1, emissive: 0x0a2230, emissiveIntensity: 0.5 });
    platform(group, topMat, sideMat, 1.6);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(120, 64), new THREE.MeshStandardMaterial({ color: 0x18303d, roughness: 0.3, metalness: 0.2 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -1.6; ground.receiveShadow = true;
    // a frosty rim of ice chunks along the edge (the invisible wall)
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R + 0.2, 0.26, 6, 120), new THREE.MeshStandardMaterial({ color: 0xbfe8ff, roughness: 0.15, emissive: 0x2a7ca0, emissiveIntensity: 0.35 }));
    rim.rotation.x = Math.PI / 2; rim.position.y = 0.08; shadowed(rim);
    const runes = new THREE.Mesh(new THREE.RingGeometry(R - 0.75, R - 0.68, 160), new THREE.MeshBasicMaterial({ color: 0x7fe7ff, transparent: true, opacity: 0.35, depthWrite: false }));
    runes.rotation.x = -Math.PI / 2; runes.position.y = 0.012;
    group.add(ground, rim, runes);

    // Pillars: tall clusters of ice crystals with a glowing core
    const pillars = [], cores = [];
    const crystalMat = new THREE.MeshStandardMaterial({ color: 0x9fdcff, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.85, emissive: 0x1d6c90, emissiveIntensity: 0.5 });
    for (const { x, z } of pillarSpots()) {
      const col = new THREE.Group();
      col.position.set(x, 0, z);
      const main = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.0, CONFIG.PILLAR_HEIGHT, 6), crystalMat);
      main.position.y = CONFIG.PILLAR_HEIGHT / 2;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.4, 6), crystalMat);
      tip.position.y = CONFIG.PILLAR_HEIGHT + 0.7;
      col.add(main, tip);
      for (let k = 0; k < 4; k++) {
        const s = new THREE.Mesh(new THREE.ConeGeometry(0.35, rnd(1.5, 3), 6), crystalMat);
        const a = (k / 4) * Math.PI * 2 + rnd(0, 0.6);
        s.position.set(Math.cos(a) * 0.8, 0.7, Math.sin(a) * 0.8);
        s.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
        col.add(s);
      }
      const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(140,230,255,0.85)'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      core.scale.setScalar(3.2); core.position.y = CONFIG.PILLAR_HEIGHT * 0.7;
      col.add(core);
      col.children.forEach((m) => { if (m.isMesh) shadowed(m); });
      group.add(col);
      const light = new THREE.PointLight(0x7fd8ff, 22, 20, 1.6);
      light.position.set(x, CONFIG.PILLAR_HEIGHT * 0.7, z);
      group.add(light);
      const c = { light, core, phase: Math.random() * 10 };
      cores.push(c);
      pillars.push({ x, z, r: CONFIG.PILLAR_RADIUS, group: col, light, brazier: c, debrisColor: 0xbfe8ff });
    }

    return {
      group, pillars, slippery: true, icicles: true,
      theme: {
        fog: 0x0c1a24, fogDensity: 0.026, sky: [0x03080d, 0x0b1c28, 0x1c4a5e],
        hemi: [0x8fd0ff, 0x10202a, 0.7], key: [0xcfeaff, 1.3], keyDir: new THREE.Vector3(0.3, 0.9, -0.2).normalize(), fill: [0x5fb8ff, 0.4], exposure: 1.1, bloom: 0.7,
      },
      update(dt, effects, t) {
        for (const c of cores) {
          if (c.broken) continue;
          const f = 0.85 + 0.15 * Math.sin(t * 2 + c.phase);
          c.light.intensity = 22 * f;
          c.core.material.opacity = 0.6 + 0.4 * f;
        }
        if (effects && Math.random() < dt * 30) effects.emit('snow', rnd(-R - 4, R + 4), rnd(6, 12), rnd(-R - 4, R + 4), 1, 0.1, { x: 0.3, y: -0.6, z: 0.1 });
      },
    };
  },

  // ---------------------------------------------------------------- NEON ROOFTOP
  rooftop() {
    const group = new THREE.Group();
    const R = CONFIG.ARENA_RADIUS;
    group.add(stars(300, 0x6a5a8a));
    // the city: rings of skyscrapers with lit windows, far below and around
    const wins = [windowTexture(['#ffd38a', '#9ad8ff', '#ff7ad9']), windowTexture(['#7affea', '#ffe08a']), windowTexture(['#ff9a6a', '#b48aff', '#ffffff'])];
    const bMats = wins.map((w) => new THREE.MeshStandardMaterial({ color: 0x0c0d14, emissive: 0xffffff, emissiveMap: w, emissiveIntensity: 0.9, roughness: 0.8, map: w }));
    for (let i = 0; i < 110; i++) {
      const a = Math.random() * Math.PI * 2, r = rnd(28, 120);
      const w = rnd(5, 14), h = rnd(30, 110), d = rnd(5, 14);
      // tile the window texture by scaling the UVs (so all buildings share 3 materials)
      const geo = new THREE.BoxGeometry(w, h, d);
      const uv = geo.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * w / 6, uv.getY(k) * h / 12);
      const m = new THREE.Mesh(geo, bMats[(Math.random() * bMats.length) | 0]);
      m.position.set(Math.cos(a) * r, -70 + h / 2 + rnd(-10, 30), Math.sin(a) * r);
      m.rotation.y = rnd(0, Math.PI);
      group.add(m);
      if (Math.random() < 0.15) {   // red aircraft light on top
        const l = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2030 }));
        l.position.set(m.position.x, m.position.y + h / 2 + 0.4, m.position.z);
        l.userData.blink = Math.random() * 6;
        group.add(l);
      }
    }
    // our building: the platform continues far down
    const conc = blockTextures('#3b3d44', '#1c1d22');
    const sideMap = conc.map.clone(); sideMap.repeat.set(14, 12); sideMap.needsUpdate = true;
    const fl = floorTextures({
      base: '#3a3c42', joint: '#26272c', tiles: false, stains: 90, stainColor: 'rgba(10,10,14,0.35)', cracks: 30,
      marks(g, C) {
        // helipad paint: a big yellow ring + white cross-hatch markings
        g.strokeStyle = 'rgba(255,200,40,0.85)'; g.lineWidth = 34;
        g.beginPath(); g.arc(C, C, C * 0.55, 0, Math.PI * 2); g.stroke();
        g.strokeStyle = 'rgba(240,240,240,0.7)'; g.lineWidth = 22;
        g.beginPath(); g.arc(C, C, C * 0.93, 0, Math.PI * 2); g.stroke();
        g.fillStyle = 'rgba(240,240,240,0.75)';
        for (let i = 0; i < 24; i++) {
          g.save(); g.translate(C, C); g.rotate((i / 24) * Math.PI * 2);
          g.fillRect(C * 0.95, -18, C * 0.04, 36);
          g.restore();
        }
      },
    });
    const topMat = new THREE.MeshStandardMaterial({ map: fl.map, bumpMap: fl.bump, bumpScale: 0.8, roughness: 0.35, metalness: 0.2 }); // wet concrete
    const sideMat = new THREE.MeshStandardMaterial({ map: sideMap, roughness: 0.85, color: 0x9a9aa8 });
    const building = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.4, R + 0.4, 80, 64, 1, true), sideMat);
    building.position.y = -40.6;
    group.add(building);
    platform(group, topMat, sideMat, 1.2);
    // neon strips along the open edge
    const neonA = new THREE.Mesh(new THREE.TorusGeometry(R + 0.35, 0.05, 6, 160), new THREE.MeshBasicMaterial({ color: 0xff3dbb }));
    neonA.rotation.x = Math.PI / 2; neonA.position.y = 0.02;
    const neonB = new THREE.Mesh(new THREE.TorusGeometry(R + 0.42, 0.04, 6, 160), new THREE.MeshBasicMaterial({ color: 0x3df2ff }));
    neonB.rotation.x = Math.PI / 2; neonB.position.y = -0.4;
    group.add(neonA, neonB);

    // Pillars: ventilation stacks with neon bands and a spinning fan light
    const pillars = [], signs = [];
    const metal = new THREE.MeshStandardMaterial({ color: 0x4a4e58, roughness: 0.4, metalness: 0.8 });
    const neonColors = [0xff3dbb, 0x3df2ff, 0xb46bff, 0xffd23d];
    pillarSpots().forEach(({ x, z }, i) => {
      const col = new THREE.Group();
      col.position.set(x, 0, z);
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.0, 4.2, 20), metal); stack.position.y = 2.1;
      const lip = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.25, 20), metal); lip.position.y = 4.3;
      const bandMat = new THREE.MeshBasicMaterial({ color: neonColors[i] });
      const band1 = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.05, 6, 32), bandMat); band1.rotation.x = Math.PI / 2; band1.position.y = 1.2;
      const band2 = band1.clone(); band2.position.y = 3.2;
      shadowed(stack, lip);
      col.add(stack, lip, band1, band2);
      group.add(col);
      const light = new THREE.PointLight(neonColors[i], 14, 14, 1.8);
      light.position.set(x, 2.5, z);
      group.add(light);
      const s = { light, phase: Math.random() * 10, base: 14 };
      signs.push(s);
      pillars.push({ x, z, r: CONFIG.PILLAR_RADIUS, group: col, light, brazier: s, debrisColor: 0x5a5e68 });
    });

    let flash = 0;
    return {
      group, pillars, openEdge: true,
      theme: {
        fog: 0x120c1e, fogDensity: 0.014, sky: [0x05030a, 0x1a0f2e, 0x5a1d5c],
        hemi: [0x6a5aa8, 0x120a18, 0.6], key: [0xa8b0ff, 1.1], keyDir: new THREE.Vector3(0.4, 0.8, 0.5).normalize(), fill: [0xff3dbb, 0.45], exposure: 1.1, bloom: 0.85,
      },
      update(dt, effects, t) {
        for (const s of signs) {
          if (s.broken) continue;
          // neon flicker: mostly steady, sometimes stutters
          s.light.intensity = s.base * (Math.sin(t * 37 + s.phase) > 0.97 ? 0.3 : 1);
        }
        for (const c of group.children) if (c.userData.blink != null) c.visible = ((t + c.userData.blink) % 2) < 1;
        if (effects) {
          // rain: falling streaks + little splashes on the roof
          for (let i = 0; i < 6; i++) if (Math.random() < dt * 40) effects.emit('rain', rnd(-R - 6, R + 6), rnd(8, 14), rnd(-R - 6, R + 6), 1, 0.1, { x: -1, y: -14, z: -0.5 });
          if (Math.random() < dt * 25) effects.emit('splash', rnd(-R, R), 0.05, rnd(-R, R), 2, 0.1);
          if (Math.random() < dt * 2) effects.emit('neon', rnd(-R, R), rnd(0.5, 4), rnd(-R, R), 1, 0.1);
          // distant lightning now and then
          flash -= dt;
          if (flash <= 0) { flash = rnd(7, 16); effects.flash(rnd(-60, 60), 40, rnd(-60, 60), 0xb8a8ff, 120, 0.35); }
        }
      },
    };
  },

  // ---------------------------------------------------------------- MAGMA FORGE
  forge() {
    const group = new THREE.Group();
    const R = CONFIG.ARENA_RADIUS;
    silhouetteRing(group, 90, 40, 0x1a0905, 3, -6);
    silhouetteRing(group, 60, 24, 0x120604, 7, -6);
    // lava sea: an animated glowing shader plane under the platform
    const lavaMat = new THREE.ShaderMaterial({
      fog: false,
      uniforms: { time: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform float time; varying vec2 vUv;
        float n(vec2 p) { return sin(p.x) * sin(p.y); }
        void main() {
          vec2 p = vUv * 60.0;
          float v = n(p + vec2(time * 0.3, time * 0.2)) + 0.5 * n(p * 2.1 - vec2(time * 0.5, -time * 0.4)) + 0.25 * n(p * 4.3 + time);
          v = v * 0.5 + 0.5;
          vec3 dark = vec3(0.18, 0.02, 0.0), hot = vec3(1.0, 0.45, 0.05), white = vec3(1.0, 0.85, 0.4);
          vec3 c = mix(dark, hot, smoothstep(0.35, 0.75, v));
          c = mix(c, white, smoothstep(0.85, 1.0, v));
          float d = length(vUv - 0.5) * 2.0;
          c *= 1.0 - smoothstep(0.12, 0.6, d) * 0.92;   // fade into darkness far away
          gl_FragColor = vec4(c * 0.9, 1.0);
        }`,
    });
    const lava = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), lavaMat);
    lava.rotation.x = -Math.PI / 2; lava.position.y = -2.5;
    group.add(lava);

    const fl = floorTextures({
      base: '#2a2422', joint: '#120d0b', tileTint: '255,180,120', emblem: '#1a1210', emblemGlow: 'rgba(255,110,20,0.6)',
      crack: 'rgba(255,90,10,0.85)', glow: 'rgba(255,110,20,1)', cracks: 90, crackLen: 26, crackWidth: 4, stainColor: 'rgba(0,0,0,0.35)',
    });
    const topMat = new THREE.MeshStandardMaterial({ map: fl.map, bumpMap: fl.bump, bumpScale: 1.4, roughness: 0.75, metalness: 0.1, emissive: 0xff5a10, emissiveMap: fl.emissive, emissiveIntensity: 1.2 });
    const bas = blockTextures('#2b2523', '#0e0a09');
    const sideMap = bas.map.clone(); sideMap.repeat.set(10, 1); sideMap.needsUpdate = true;
    const sideMat = new THREE.MeshStandardMaterial({ map: sideMap, roughness: 0.9 });
    platform(group, topMat, sideMat, 3);
    const curb = new THREE.Mesh(new THREE.TorusGeometry(R + 0.15, 0.18, 8, 160), new THREE.MeshStandardMaterial({ color: 0x1c1614, roughness: 0.6, metalness: 0.6 }));
    curb.rotation.x = Math.PI / 2; curb.position.y = 0.06; shadowed(curb);
    group.add(curb);

    // lava vents: iron grates in the floor (hazards.js makes them erupt)
    const vents = [];
    const grate = new THREE.MeshStandardMaterial({ color: 0x151110, roughness: 0.5, metalness: 0.9, emissive: 0xff4a00, emissiveIntensity: 0.25 });
    const N = CONFIG.HAZARDS.VENT.count;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2 + 0.3, r = i === 0 ? 0 : rnd(4.2, 11);
      const x = i === 0 ? 0 : Math.cos(a) * r, z = i === 0 ? 0 : Math.sin(a) * r;
      const g = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.06, 20), grate);
      g.position.set(x, 0.03, z);
      g.receiveShadow = true;
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.25, 32), new THREE.MeshBasicMaterial({ color: 0xff6a10, transparent: true, opacity: 0.35, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2; ring.position.set(x, 0.02, z);
      group.add(g, ring);
      vents.push({ x, z, ring });
    }

    // Pillars: obsidian columns with molten veins and a fire bowl
    const pillars = [], fires = [];
    const obsidian = new THREE.MeshStandardMaterial({ color: 0x141012, roughness: 0.25, metalness: 0.3, emissive: 0xff4400, emissiveMap: fl.emissive, emissiveIntensity: 0.6 });
    for (const { x, z } of pillarSpots()) {
      const col = new THREE.Group();
      col.position.set(x, 0, z);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.05, CONFIG.PILLAR_HEIGHT, 8), obsidian);
      shaft.position.y = CONFIG.PILLAR_HEIGHT / 2;
      const top = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 0.9, 0.5, 8), obsidian); top.position.y = CONFIG.PILLAR_HEIGHT;
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(255,120,30,0.95)'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      glow.scale.setScalar(5); glow.position.y = CONFIG.PILLAR_HEIGHT + 1;
      shadowed(shaft, top);
      col.add(shaft, top, glow);
      group.add(col);
      const light = new THREE.PointLight(0xff6a1a, 36, 24, 1.6);
      light.position.set(x, CONFIG.PILLAR_HEIGHT + 1.2, z);
      group.add(light);
      const b = { x, y: CONFIG.PILLAR_HEIGHT + 0.3, z, light, glow, phase: Math.random() * 10 };
      fires.push(b);
      pillars.push({ x, z, r: CONFIG.PILLAR_RADIUS, group: col, light, brazier: b, debrisColor: 0x2a2224 });
    }

    return {
      group, pillars, vents,
      theme: {
        fog: 0x2a0d06, fogDensity: 0.02, sky: [0x080202, 0x2a0a04, 0x9a2a08],
        hemi: [0xff7a40, 0x1a0602, 0.45], key: [0xffb080, 0.9], keyDir: new THREE.Vector3(-0.3, 0.8, 0.5).normalize(), fill: [0xff4a10, 0.8], exposure: 1.0, bloom: 0.75,
      },
      update(dt, effects, t) {
        lavaMat.uniforms.time.value = t;
        topMat.emissiveIntensity = 1.0 + 0.25 * Math.sin(t * 1.7);
        for (const b of fires) {
          if (b.broken) continue;
          const f = 0.8 + 0.15 * Math.sin(t * 11 + b.phase) + Math.random() * 0.08;
          b.light.intensity = 36 * f;
          b.glow.material.opacity = 0.7 + 0.3 * f;
          if (effects && Math.random() < dt * 35) effects.emit('fire', b.x + rnd(-0.4, 0.4), b.y + 0.3, b.z + rnd(-0.4, 0.4), 1, 0.2);
        }
        if (effects) {
          if (Math.random() < dt * 14) effects.emit('ember', rnd(-R, R), rnd(0.1, 1), rnd(-R, R), 1, 0.3, { x: 0, y: 1.5, z: 0 });
          if (Math.random() < dt * 6) effects.emit('ash', rnd(-R, R), rnd(3, 8), rnd(-R, R), 1, 0.3, { x: 0.3, y: -0.5, z: 0 });
          // lava bubbles bursting below the edge
          if (Math.random() < dt * 3) {
            const a = Math.random() * Math.PI * 2, r = R + rnd(3, 12);
            effects.emit('lava', Math.cos(a) * r, -2.3, Math.sin(a) * r, 8, 0.5);
          }
        }
      },
    };
  },
};

function stars(n, color) {
  const pos = [];
  for (let i = 0; i < n; i++) {
    const v = new THREE.Vector3().randomDirection();
    if (v.y < 0.15) continue;
    pos.push(...v.multiplyScalar(280).toArray());
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return new THREE.Points(geo, new THREE.PointsMaterial({ color, size: 0.6, fog: false, transparent: true, opacity: 0.7 }));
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
  scene.fog = new THREE.FogExp2(0x171c28, 0.016);
  const camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.1, 400);
  camera.position.set(0, 4, -10);

  // Reflections for metal & stone: a soft "studio" environment, kept dim
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.3;

  // --- Sky: a gradient dome (colors come from the arena's theme)
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, horizon: { value: new THREE.Color() } },
    vertexShader: `varying vec3 vP; void main() { vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 top, mid, horizon; varying vec3 vP;
      void main() {
        float h = vP.y;
        vec3 c = mix(horizon, mid, smoothstep(-0.02, 0.18, h));
        c = mix(c, top, smoothstep(0.18, 0.7, h));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), skyMat));

  // --- Lights (colors/directions come from the arena's theme) -----------------------
  const hemi = new THREE.HemisphereLight(0x5a6a9a, 0x1a1210, 0.55);
  scene.add(hemi);
  const keyLight = new THREE.DirectionalLight(0xb8c4ff, 1.5);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.02;
  const s = CONFIG.ARENA_RADIUS + 3;
  Object.assign(keyLight.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 90 });
  scene.add(keyLight);
  const fill = new THREE.DirectionalLight(0xff9a5a, 0.35);
  fill.position.set(15, 6, 18);
  scene.add(fill);

  // --- Post-processing --------------------------------------------------------------
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const gtao = new GTAOPass(scene, camera, window.innerWidth, window.innerHeight);
  gtao.blendIntensity = 0.85;
  composer.addPass(gtao);
  const bokeh = new BokehPass(scene, camera, { focus: 5, aperture: 0.004, maxblur: 0.0 });
  bokeh.enabled = false;
  composer.addPass(bokeh);
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.6, 0.45, 0.82);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);
  const smaa = new SMAAPass(window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio());
  composer.addPass(smaa);

  function setQuality(q) {
    const high = q !== 'low';
    renderer.setPixelRatio(high ? Math.min(window.devicePixelRatio, 2) : 1);
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
    gtao.enabled = high;
    smaa.enabled = high;
    keyLight.shadow.mapSize.set(high ? 4096 : 1024, high ? 4096 : 1024);
    keyLight.shadow.map?.dispose();
    keyLight.shadow.map = null;
  }

  // --- Arenas -------------------------------------------------------------------------
  // `pillars` is ONE array that every system reads (collisions, magic, ragdolls);
  // switching arenas refills it.
  const pillars = [];
  const built = new Map();
  const world = { arena: null, arenaKey: null };

  function setArena(key) {
    if (!BUILDERS[key]) key = 'temple';
    if (world.arena) world.arena.group.visible = false;
    let a = built.get(key);
    if (!a) {
      a = BUILDERS[key]();
      a.key = key;
      scene.add(a.group);
      built.set(key, a);
    }
    a.group.visible = true;
    const th = a.theme;
    scene.fog.color.set(th.fog); scene.fog.density = th.fogDensity;
    skyMat.uniforms.top.value.set(th.sky[0]); skyMat.uniforms.mid.value.set(th.sky[1]); skyMat.uniforms.horizon.value.set(th.sky[2]);
    hemi.color.set(th.hemi[0]); hemi.groundColor.set(th.hemi[1]); hemi.intensity = th.hemi[2];
    keyLight.color.set(th.key[0]); keyLight.intensity = th.key[1];
    keyLight.position.copy(th.keyDir).multiplyScalar(40);
    fill.color.set(th.fill[0]); fill.intensity = th.fill[1];
    renderer.toneMappingExposure = th.exposure;
    bloom.strength = th.bloom;
    pillars.length = 0;
    pillars.push(...a.pillars);
    world.arena = a;
    world.arenaKey = key;
    resetPillars();
  }

  // Every round starts with all pillars standing again
  function resetPillars() {
    for (const p of pillars) {
      p.broken = false;
      p.hp = CONFIG.HAZARDS.PILLAR_HP;
      p.group.visible = true;
      p.group.rotation.set(0, 0, 0);
      p.group.position.y = 0;
      if (p.light) p.light.visible = true;
      if (p.brazier) p.brazier.broken = false;
    }
  }

  let t = 0;
  const atmosphere = {
    update(dt, effects) {
      t += dt;
      world.arena?.update(dt, effects, t);
    },
  };

  setArena('temple');

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
  });

  return {
    renderer, scene, camera, composer, pillars, atmosphere, setQuality, setArena, resetPillars, world,
    post: { bokeh, vignette: grade, grade, bloom, gtao },
  };
}

// Pushes a circle (x, z, radius) out of pillars and keeps it inside the arena.
// Returns the corrected {x, z, hit, edge}. hit = true if we bumped into something
// (used for "wall slams"); edge = it was the arena's outer edge (ring-outs).
export function collideWithWorld(x, z, radius, pillars) {
  let hit = false, edge = false;
  for (const p of pillars) {
    if (p.broken) continue;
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
    edge = true;
  }
  return { x, z, hit, edge };
}
