// =============================================================================
// input.js — reads the keyboard and mouse.
//
// Fighters never read the keyboard directly. Instead, every frame a
// "controller" produces an INPUT OBJECT like this:
//
//   { moveX, moveZ,           // -1..1  (strafe right/left, forward/back)
//     sprint, blockHeld,      // true while held
//     light, heavy, dodge,    // true only on the frame the action happens
//     cast, switchTarget,
//     aimYaw, lockOn }        // camera direction + is lock-on enabled
//
// The local player, the AI and online friends all produce this same object,
// so the Fighter code works the same no matter who controls it.
// =============================================================================
import { CONFIG } from './config.js';

export class InputManager {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();        // keys currently held (e.g. 'KeyW')
    this.pressed = new Set();     // keys pressed since last frame
    this.mouseDX = 0;             // mouse movement since last frame
    this.mouseDY = 0;
    this.leftDownAt = -1;         // time the left button went down (-1 = not held)
    this.rightHeld = false;
    this.pendingLight = false;
    this.pendingHeavy = false;
    this.enabled = false;         // only listen while a match is running
    this.sequence = [];           // recent direction presses (for finishers)
    this.touchMode = false;       // phones/tablets: on-screen controls instead of mouse lock
    this.touchMove = { x: 0, z: 0 };
    this.touchSprint = false;
    this.pendingFinisher = false;

    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (e.code === 'Tab' || e.code === 'Space') e.preventDefault(); // stop the browser using these keys
      if (!this.keys.has(e.code)) {
        this.pressed.add(e.code);
        // remember direction presses for the FINISHER sequence (↓ → ↓ + click)
        const dir = { KeyS: 'down', ArrowDown: 'down', KeyW: 'fwd', ArrowUp: 'fwd', ArrowRight: 'fwd' }[e.code];
        if (dir) this.sequence.push({ dir, t: performance.now() / 1000 });
        if (this.sequence.length > 6) this.sequence.shift();
      }
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.rightHeld = false; this.leftDownAt = -1; });

    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (!this.isLocked()) { this.lockPointer(); return; } // first click just captures the mouse
      if (e.button === 0) this.leftDownAt = performance.now() / 1000;
      if (e.button === 2) this.rightHeld = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0 && this.leftDownAt >= 0) {
        // Short click = light attack, long hold = heavy attack (decided on release)
        const held = performance.now() / 1000 - this.leftDownAt;
        if (held >= CONFIG.HEAVY_HOLD_TIME) this.pendingHeavy = true;
        else this.pendingLight = true;
        if (this.finisherTyped()) this.pendingFinisher = true;
        this.leftDownAt = -1;
      }
      if (e.button === 2) this.rightHeld = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault()); // right click = block, not a menu
    window.addEventListener('mousemove', (e) => {
      if (!this.isLocked()) return;
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
    });
  }

  lockPointer() {
    if (this.touchMode) return;   // no mouse to capture on a phone
    // Newer browsers return a promise that rejects if locking isn't allowed right now.
    try { this.canvas.requestPointerLock?.()?.catch?.(() => {}); } catch { /* ignore */ }
  }
  // "Ready to play": mouse captured — or always on touch screens
  isLocked() { return this.touchMode || document.pointerLockElement === this.canvas; }

  // Did the player just type DOWN, FORWARD, DOWN (within the time limit)?
  finisherTyped() {
    const q = this.sequence.slice(-3);
    const now = performance.now() / 1000;
    return q.length === 3 && q[0].dir === 'down' && q[1].dir === 'fwd' && q[2].dir === 'down' &&
      now - q[0].t <= CONFIG.FINISHER.INPUT_TIME;
  }

  // How long the left button has been held (used to show a "charging" heavy).
  heavyCharge() {
    if (this.leftDownAt < 0) return 0;
    return performance.now() / 1000 - this.leftDownAt;
  }

  // Take (and reset) the mouse movement since last frame.
  consumeMouse() {
    const d = { x: this.mouseDX, y: this.mouseDY };
    this.mouseDX = this.mouseDY = 0;
    return d;
  }

  // Build the input object for the local player. Call once per frame.
  // cameraYaw/lockOn come from the camera controller in main.js.
  sample(cameraYaw, lockOn) {
    const k = this.keys;
    const p = this.pressed;
    const input = {
      moveX: (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0) + this.touchMove.x,
      moveZ: (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0) + this.touchMove.z,
      sprint: k.has('ShiftLeft') || k.has('ShiftRight') || this.touchSprint,
      blockHeld: this.rightHeld,
      light: this.pendingLight,
      heavy: this.pendingHeavy,
      dodge: p.has('Space'),
      // Every fighter has ONE magic power; any of these keys casts it.
      cast: p.has('KeyQ') || p.has('KeyR') || p.has('KeyF'),
      kick: p.has('KeyE'),                  // kicks (direction picks which)
      grab: p.has('KeyG'),                  // grab & throw
      taunt: p.has('KeyX'),
      switchTarget: p.has('Tab'),
      super: p.has('KeyV'),                 // SUPER MOVE (needs a full meter)
      finisher: this.pendingFinisher,       // ↓ → ↓ + click typed
      toggleLock: p.has('KeyC') || p.has('KeyT'),
      aimYaw: cameraYaw,
      lockOn,
    };
    this.pressed.clear();
    this.pendingLight = this.pendingHeavy = false;
    if (input.finisher) { this.pendingFinisher = false; this.sequence = []; }
    return input;
  }

  reset() {
    this.keys.clear(); this.pressed.clear();
    this.rightHeld = false; this.leftDownAt = -1;
    this.pendingLight = this.pendingHeavy = false;
    this.mouseDX = this.mouseDY = 0;
  }
}

// An input object where nothing is pressed (used during countdowns etc.).
export function emptyInput(aimYaw = 0) {
  return {
    moveX: 0, moveZ: 0, sprint: false, blockHeld: false,
    light: false, heavy: false, dodge: false, cast: false, super: false, finisher: false, kick: false, grab: false, taunt: false,
    switchTarget: false, toggleLock: false, aimYaw, lockOn: true,
  };
}
