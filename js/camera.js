// =============================================================================
// camera.js — the CAMERA DIRECTOR. It decides what the camera shows:
//
//   gameplay  – the normal over-the-shoulder lock-on camera (game.js)
//   cinematic – a list of scripted SHOTS (super moves, finishers, brutal strikes)
//   intro     – circles both teams before a round
//   victory   – slow orbit close-up of the winner
//
// A SHOT (from config.js CAMERA) is described relative to a FOCUS point:
//   { duration, focus: 'attacker'|'victim'|'mid', angleFrom, angleTo, dist, height, fov }
// The camera never jumps: it always glides (damps) toward where the shot wants it.
// During cinematics we also turn on depth-of-field blur + a vignette.
// =============================================================================
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { yawTo } from './fighter.js';

const D2R = THREE.MathUtils.degToRad;
const ease = (t) => t * t * (3 - 2 * t);

export class CameraDirector {
  constructor(game) {
    this.game = game;
    this.mode = 'gameplay';
    this.shots = null;
    this.index = 0;
    this.time = 0;
    this.ctx = null;
    this.look = new THREE.Vector3(0, 1, 0);
    this.onDone = null;
    this.cine = 0;           // 0..1 how "cinematic" the post effects are
  }

  get cinematic() { return this.mode !== 'gameplay'; }

  /** Play scripted shots. ctx = { attacker, victim } (fighters). */
  play(shots, ctx, onDone = null) {
    if (!this.game.settings.cinematics) { onDone?.(); return; }
    this.mode = 'cinematic';
    this.shots = shots;
    this.index = 0;
    this.time = 0;
    this.ctx = ctx;
    this.onDone = onDone;
  }

  intro(fighters) {
    if (!this.game.settings.cinematics || !fighters.length) return;
    const I = CONFIG.CAMERA.INTRO;
    const blue = fighters.filter((f) => f.team === 'blue'), red = fighters.filter((f) => f.team === 'red');
    const center = (list) => list.reduce((a, f) => a.add(f.pos), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, list.length));
    this.play([{ duration: I.duration, focus: 'mid', angleFrom: 90 - I.turn / 2, angleTo: 90 + I.turn / 2, dist: I.dist, height: I.height, fov: I.fov }],
      { attacker: { pos: center(blue) }, victim: { pos: center(red) } });
    this.mode = 'intro';
  }

  victory(fighter) {
    if (!this.game.settings.cinematics || !fighter) return;
    const V = CONFIG.CAMERA.VICTORY;
    // a "victim" point in front of the winner, so angle 0 = looking at its face
    const front = { pos: fighter.pos.clone().add(fighter.forward()) };
    this.play([{ duration: 99, focus: 'attacker', angleFrom: -V.orbit, angleTo: V.orbit, dist: V.dist, height: V.height, fov: V.fov, slow: 10 }],
      { attacker: fighter, victim: front });
    this.mode = 'victory';
  }

  stop() {
    if (this.mode === 'gameplay') return;
    this.mode = 'gameplay';
    const done = this.onDone;
    this.onDone = null;
    done?.();
  }

  // Where does this shot want the camera at progress k (0..1)?
  evalShot(shot, k) {
    const a = this.ctx.attacker, v = this.ctx.victim;
    const focus = shot.focus === 'attacker' ? a.pos : shot.focus === 'victim' ? v.pos
      : a.pos.clone().add(v.pos).multiplyScalar(0.5);
    const base = yawTo(a.pos, v.pos);                 // the line of action
    const ang = base + D2R(shot.angleFrom + (shot.angleTo - shot.angleFrom) * ease(k));
    const pos = new THREE.Vector3(focus.x + Math.sin(ang) * shot.dist, shot.height, focus.z + Math.cos(ang) * shot.dist);
    // stay inside the arena
    const r = Math.hypot(pos.x, pos.z), max = CONFIG.ARENA_RADIUS + 3;
    if (r > max) { pos.x *= max / r; pos.z *= max / r; }
    const look = new THREE.Vector3(focus.x, 1.1, focus.z);
    return { pos, look, fov: shot.fov };
  }

  update(dt) {
    const game = this.game;
    const cam = game.camera;
    if (this.mode === 'gameplay') {
      game.updateCamera(dt);
      this.look.lerp(cam.position.clone().add(cam.getWorldDirection(new THREE.Vector3()).multiplyScalar(5)), 1);
    } else {
      const shot = this.shots[this.index];
      this.time += dt;
      const k = Math.min(1, this.time / (shot.slow ?? shot.duration));
      const want = this.evalShot(shot, shot.slow ? (this.time / shot.slow) % 1 : k);
      const damp = 1 - Math.exp(-CONFIG.CAMERA.DAMPING * dt);
      cam.position.lerp(want.pos, damp);
      this.look.lerp(want.look, damp);
      cam.lookAt(this.look);
      cam.fov += (want.fov - cam.fov) * damp;
      cam.updateProjectionMatrix();
      if (this.time >= shot.duration) {
        this.index++;
        this.time = 0;
        if (this.index >= this.shots.length) this.stop();
      }
    }

    // ---- cinematic post effects: depth of field + vignette
    const want = this.cinematic ? 1 : 0;
    this.cine += (want - this.cine) * (1 - Math.exp(-5 * dt));
    const post = game.post;
    if (post) {
      post.bokeh.enabled = this.cine > 0.05;
      post.bokeh.uniforms.focus.value = cam.position.distanceTo(this.look);
      post.bokeh.uniforms.maxblur.value = 0.006 * this.cine;
      post.vignette.uniforms.strength.value = 0.25 + 0.55 * this.cine;
    }
  }
}
