// =============================================================================
// touch.js — on-screen controls for phones & tablets.
//
//   LEFT side   : a virtual JOYSTICK appears where your thumb touches.
//                 Push it to the edge to SPRINT.
//   RIGHT side  : drag anywhere empty to move the camera.
//   BUTTONS     : Attack (tap = light, hold = heavy), Block (hold; tap = parry),
//                 Dodge, Magic, Kick, Grab, Super, + Target / Lock / Taunt / Pause.
//                 During "FINISH THEM" a big FINISHER button appears.
//
// Everything uses POINTER EVENTS, which work for fingers AND the mouse, and
// each finger is tracked separately by its pointerId (so you can move and
// attack at the same time). The buttons simply feed the same InputManager the
// keyboard uses — e.g. the Dodge button "presses" Space.
// =============================================================================
import { CONFIG } from './config.js';

// Does this device have a touch screen as its main input?
export const IS_TOUCH = (window.matchMedia?.('(pointer: coarse)').matches ?? false) || 'ontouchstart' in window;

// button id -> [label, what it does]
const BUTTONS = [
  ['attack', '⚔', 'hold'],    // tap = light, hold = heavy (like the mouse)
  ['block', '🛡', 'hold'],
  ['dodge', '⤴', 'Space'],
  ['magic', '✦', 'KeyQ'],
  ['kick', '🦶', 'KeyE'],
  ['grab', '✊', 'KeyG'],
  ['super', 'SUPER', 'KeyV'],
  ['target', '◎', 'Tab'],
  ['lock', '🔒', 'KeyC'],
  ['taunt', '😤', 'KeyX'],
  ['jump', '⇧', 'edge:jump'],
  ['enchant', '✨', 'edge:enchant'],
  ['pause', '❚❚', 'pause'],
  ['finisher', 'FINISHER!', 'finisher'],
];

export class TouchControls {
  constructor(input, onPause) {
    this.input = input;
    this.onPause = onPause;
    this.root = document.getElementById('touch');
    this.stick = null;            // { id, x0, y0 } active joystick finger
    this.look = null;             // { id, x, y } active camera-drag finger
    this.buttons = {};
    this.build();
  }

  build() {
    const r = this.root;
    r.innerHTML = `
      <div id="t-move" class="t-zone"></div>
      <div id="t-look" class="t-zone"></div>
      <div id="t-stick"><div id="t-knob"></div></div>`;
    for (const [id, label] of BUTTONS) {
      const b = document.createElement('div');
      b.className = 't-btn';
      b.id = 't-' + id;
      b.innerHTML = `<span>${label}</span><div class="t-cd"></div>`;
      r.appendChild(b);
      this.buttons[id] = b;
    }
    // joystick zone (left)
    const move = r.querySelector('#t-move');
    move.addEventListener('pointerdown', (e) => this.stickDown(e));
    // camera zone (right)
    const look = r.querySelector('#t-look');
    look.addEventListener('pointerdown', (e) => { this.look = { id: e.pointerId, x: e.clientX, y: e.clientY }; e.preventDefault(); });
    window.addEventListener('pointermove', (e) => this.pointerMove(e), { passive: false });
    window.addEventListener('pointerup', (e) => this.pointerUp(e));
    window.addEventListener('pointercancel', (e) => this.pointerUp(e));
    // buttons
    for (const [id, , action] of BUTTONS) {
      const b = this.buttons[id];
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        b.classList.add('down');
        b.pointerId = e.pointerId;
        this.press(id, action, true);
      });
      const up = (e) => {
        if (b.pointerId !== e.pointerId) return;
        b.pointerId = null;
        b.classList.remove('down');
        this.press(id, action, false);
      };
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      b.addEventListener('pointerleave', up);
    }
    // no long-press menus / text selection / double-tap zoom on the controls
    r.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  press(id, action, down) {
    const inp = this.input;
    if (id === 'attack') {
      // same rule as the mouse: short tap = light, hold = heavy (decided on release)
      if (down) inp.leftDownAt = performance.now() / 1000;
      else if (inp.leftDownAt >= 0) {
        const held = performance.now() / 1000 - inp.leftDownAt;
        if (held >= CONFIG.HEAVY_HOLD_TIME) inp.pendingHeavy = true; else inp.pendingLight = true;
        inp.leftDownAt = -1;
      }
      return;
    }
    if (id === 'block') { inp.rightHeld = down; return; }
    if (!down) return;
    if (action === 'pause') { this.onPause?.(); return; }
    if (action === 'finisher') { inp.pendingFinisher = true; inp.pendingLight = true; return; }
    if (action.startsWith('edge:')) { inp.pad.edges.add(action.slice(5)); return; }
    inp.pressed.add(action);                  // e.g. 'Space' = dodge
  }

  stickDown(e) {
    e.preventDefault();
    this.stick = { id: e.pointerId, x0: e.clientX, y0: e.clientY };
    const s = document.getElementById('t-stick');
    s.style.display = 'block';
    s.style.left = e.clientX + 'px';
    s.style.top = e.clientY + 'px';
    this.setStick(0, 0);
  }

  pointerMove(e) {
    if (this.stick && e.pointerId === this.stick.id) {
      e.preventDefault();
      const R = 55;                           // joystick radius in pixels
      let dx = e.clientX - this.stick.x0, dy = e.clientY - this.stick.y0;
      const len = Math.hypot(dx, dy);
      if (len > R) { dx *= R / len; dy *= R / len; }
      this.setStick(dx / R, dy / R);
    }
    if (this.look && e.pointerId === this.look.id) {
      e.preventDefault();
      // dragging the camera = moving the mouse (a bit more sensitive)
      this.input.mouseDX += (e.clientX - this.look.x) * 1.6;
      this.input.mouseDY += (e.clientY - this.look.y) * 1.6;
      this.look.x = e.clientX; this.look.y = e.clientY;
    }
  }

  pointerUp(e) {
    if (this.stick && e.pointerId === this.stick.id) {
      this.stick = null;
      this.setStick(0, 0);
      document.getElementById('t-stick').style.display = 'none';
    }
    if (this.look && e.pointerId === this.look.id) this.look = null;
  }

  // x, y in -1..1. Up on the screen = forward.
  setStick(x, y) {
    document.getElementById('t-knob').style.transform = `translate(${x * 55}px, ${y * 55}px)`;
    this.input.touchMove = { x, z: -y };
    this.input.touchSprint = Math.hypot(x, y) > 0.92;   // pushed to the edge = sprint
  }

  // Every frame: show cooldowns, super ready, finisher button
  update(game) {
    const lf = game.localFighter;
    if (!lf) return;
    const sp = CONFIG.SPELLS[lf.spell];
    const m = this.buttons.magic;
    m.querySelector('span').textContent = sp.icon;
    m.querySelector('.t-cd').style.height = (lf.cooldown / sp.cooldown) * 100 + '%';
    m.classList.toggle('off', lf.mana < sp.mana);
    this.buttons.super.classList.toggle('ready', (lf.meter ?? 0) >= CONFIG.SUPER.MAX);
    const v = game.finishVictim;
    this.buttons.finisher.style.display = game.phase === 'finishThem' && v && v.team !== lf.team ? 'flex' : 'none';
    this.buttons.attack.classList.toggle('charged', this.input.heavyCharge() >= CONFIG.HEAVY_HOLD_TIME);
  }

  reset() {
    this.stick = null; this.look = null;
    this.input.touchMove = { x: 0, z: 0 };
    this.input.touchSprint = false;
    document.getElementById('t-stick').style.display = 'none';
  }
}
