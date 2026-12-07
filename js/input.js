// =============================================================================
// input.js — reads the keyboard, mouse and GAMEPADS.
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
//
// KEY BINDINGS can be changed in Settings (saved in the browser). A gamepad
// (Xbox / PlayStation layout, "standard" mapping) works at the same time.
// =============================================================================
import { CONFIG } from './config.js';

// action -> list of key codes (the first one is shown in menus)
export const DEFAULT_BINDINGS = {
  forward: ['KeyW'], back: ['KeyS'], left: ['KeyA'], right: ['KeyD'],
  sprint: ['ShiftLeft', 'ShiftRight'], dodge: ['ControlLeft', 'ControlRight'], cast: ['KeyQ', 'KeyR', 'KeyF'],
  kick: ['KeyE'], grab: ['KeyG'], taunt: ['KeyX'], super: ['KeyV'],
  switchTarget: ['Tab'], toggleLock: ['KeyC', 'KeyT'], jump: ['Space'], enchant: ['KeyB'],
};
export const ACTION_LABELS = {
  forward: 'Move forward', back: 'Move back', left: 'Move left', right: 'Move right',
  sprint: 'Sprint', dodge: 'Dodge roll', cast: 'Magic', kick: 'Kick', grab: 'Grab & throw',
  taunt: 'Taunt', super: 'Super move', switchTarget: 'Switch target', toggleLock: 'Toggle lock-on',
  jump: 'Jump', enchant: 'Enchanted Blade',
};

// Gamepad buttons ("standard" mapping, Xbox names)
const PAD = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, LS: 10, RS: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
export const PAD_LAYOUT = [
  ['Left stick', 'Move (push fully + LT to sprint)'], ['Right stick', 'Camera'],
  ['X / □', 'Attack (tap = light, hold = heavy; hold longer = charged)'], ['LB / L1', 'Block (tap = parry)'],
  ['A / ✕', 'Dodge roll'], ['Y / △', 'Magic'], ['B / ○', 'Kick'], ['RB / R1', 'Grab & throw'],
  ['LT / L2', 'Sprint'], ['RT / R2', 'Super move'], ['L3 (press left stick)', 'Jump'], ['D-pad ↓', 'Enchanted Blade'],
  ['D-pad ↑', 'Taunt'], ['D-pad ← →  /  R3', 'Switch target'],
  ['View / Share', 'Toggle lock-on'], ['Menu / Options', 'Pause'],
  ['Stick ↓ ↑ ↓ + X', 'Finisher'],
];
const DEADZONE = 0.22;

export function keyName(code) {
  if (!code) return '—';
  const named = {
    ShiftLeft: 'L-Shift', ShiftRight: 'R-Shift', ControlLeft: 'L-Ctrl', ControlRight: 'R-Ctrl', AltLeft: 'L-Alt', AltRight: 'R-Alt',
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', CapsLock: 'Caps', Backquote: '`',
  };
  return named[code] ?? code.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'Num ');
}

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
    this.bindings = loadBindings();
    this.onKey = null;            // optional hook: (code) => void (training mode hotkeys)
    this.onPadPause = null;       // gamepad Start button
    // gamepad state
    this.padActive = false;       // a gamepad has been used (no mouse capture needed)
    this.padPrev = [];            // buttons held last poll
    this.pad = { move: { x: 0, z: 0 }, sprint: false, block: false, edges: new Set() };
    this.padAttackAt = -1;
    this.padStickDir = null;
    this.lastPoll = performance.now();
    this.rebinding = null;        // action being rebound (Settings screen)

    window.addEventListener('keydown', (e) => {
      if (this.rebinding) return;  // Settings screen is listening
      if (!this.enabled) return;
      if (e.code === 'Tab' || e.code === 'Space') e.preventDefault(); // stop the browser using these keys
      // Ctrl is the dodge key: stop Ctrl+S / Ctrl+D / Ctrl+F… from opening browser
      // dialogs mid-fight. (Ctrl+W can't be blocked by a web page — see the
      // "Leave the fight?" guard in main.js and keyboard lock in fullscreen.)
      if (e.ctrlKey && !e.code.startsWith('Control')) e.preventDefault();
      if (!this.keys.has(e.code)) {
        this.pressed.add(e.code);
        this.onKey?.(e.code);
        // remember direction presses for the FINISHER sequence (↓ → ↓ + click)
        const dir = this.is('back', e.code) || e.code === 'ArrowDown' ? 'down'
          : this.is('forward', e.code) || e.code === 'ArrowUp' || e.code === 'ArrowRight' ? 'fwd' : null;
        if (dir) this.pushDir(dir);
      }
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.rightHeld = false; this.leftDownAt = -1; });

    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      this.padActive = false;      // back to mouse & keyboard
      if (!this.isLocked()) { this.lockPointer(); return; } // first click just captures the mouse
      if (e.button === 0) this.leftDownAt = performance.now() / 1000;
      if (e.button === 2) this.rightHeld = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0 && this.leftDownAt >= 0) this.releaseAttack();
      if (e.button === 2) this.rightHeld = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault()); // right click = block, not a menu
    window.addEventListener('mousemove', (e) => {
      if (!this.isLocked() || this.padActive) return;
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
    });
  }

  // ---------------------------------------------------------------- bindings
  is(action, code) { return this.bindings[action]?.includes(code); }
  held(action) { return this.bindings[action]?.some((c) => this.keys.has(c)); }
  tapped(action) { return this.bindings[action]?.some((c) => this.pressed.has(c)); }
  setBinding(action, code) {
    // a key can only do one thing: remove it from other actions first
    for (const a in this.bindings) this.bindings[a] = this.bindings[a].filter((c) => c !== code);
    this.bindings[action] = [code];
    saveBindings(this.bindings);
  }
  resetBindings() { this.bindings = structuredClone(DEFAULT_BINDINGS); saveBindings(this.bindings); }

  pushDir(dir) {
    this.sequence.push({ dir, t: performance.now() / 1000 });
    if (this.sequence.length > 6) this.sequence.shift();
  }

  // Attack button released: short = light, long = heavy (+ finisher check)
  releaseAttack() {
    const held = performance.now() / 1000 - this.leftDownAt;
    // CHARGED HEAVY: the longer you held, the higher the level (1-3)
    const L = CONFIG.HEAVY_LEVELS;
    if (held >= L[0]) { this.pendingHeavy = true; this.pendingHeavyLevel = held >= L[2] ? 3 : held >= L[1] ? 2 : 1; }
    else this.pendingLight = true;
    if (this.finisherTyped()) this.pendingFinisher = true;
    this.leftDownAt = -1;
  }

  lockPointer() {
    if (this.touchMode || this.padActive) return;   // no mouse to capture
    // Newer browsers return a promise that rejects if locking isn't allowed right now.
    try { this.canvas.requestPointerLock?.()?.catch?.(() => {}); } catch { /* ignore */ }
  }
  // "Ready to play": mouse captured — or always on touch screens / with a gamepad
  isLocked() { return this.touchMode || this.padActive || document.pointerLockElement === this.canvas; }

  // Did the player just type DOWN, FORWARD, DOWN (within the time limit)?
  finisherTyped() {
    const q = this.sequence.slice(-3);
    const now = performance.now() / 1000;
    return q.length === 3 && q[0].dir === 'down' && q[1].dir === 'fwd' && q[2].dir === 'down' &&
      now - q[0].t <= CONFIG.FINISHER.INPUT_TIME;
  }

  // How long the attack button has been held (used to show a "charging" heavy).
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

  // ---------------------------------------------------------------- gamepad
  // Called every frame (also in menus). Returns true if a pad is connected.
  pollGamepad(inMenu) {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastPoll) / 1000);
    this.lastPoll = now;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = [...pads].find((p) => p && p.connected);
    if (!gp) { this.pad.move = { x: 0, z: 0 }; this.pad.sprint = this.pad.block = false; return false; }
    const b = (i) => !!gp.buttons[i]?.pressed;
    const down = (i) => b(i) && !this.padPrev[i];
    const up = (i) => !b(i) && this.padPrev[i];
    const ax = (i) => { const v = gp.axes[i] ?? 0; return Math.abs(v) < DEADZONE ? 0 : (v - Math.sign(v) * DEADZONE) / (1 - DEADZONE); };
    const any = gp.buttons.some((x) => x.pressed) || gp.axes.some((v) => Math.abs(v) > 0.5);
    if (any && !this.padActive) {
      this.padActive = true;
      if (document.pointerLockElement) document.exitPointerLock?.();
    }

    if (inMenu) {
      this.menuNav(down, ax);
    } else if (this.enabled) {
      const lx = ax(0), ly = ax(1);
      this.pad.move = { x: lx, z: -ly };
      this.pad.sprint = b(PAD.LT);
      this.pad.block = b(PAD.LB);
      // right stick -> camera (like moving the mouse)
      const s = 900 * (this.padSens ?? 1);
      this.mouseDX += ax(2) * s * dt;
      this.mouseDY += ax(3) * s * dt * 0.6;
      // stick flicks feed the finisher sequence (↓ ↑ ↓)
      const dir = ly > 0.7 ? 'down' : ly < -0.7 ? 'fwd' : null;
      if (dir && dir !== this.padStickDir) this.pushDir(dir);
      this.padStickDir = dir;
      if (down(PAD.UP)) this.pushDir('fwd');
      if (down(PAD.DOWN)) this.pushDir('down');
      // attack: tap = light, hold = heavy (same rule as the mouse)
      if (down(PAD.X)) this.leftDownAt = now / 1000;
      if (up(PAD.X) && this.leftDownAt >= 0) this.releaseAttack();
      const e = this.pad.edges;
      if (down(PAD.A)) e.add('dodge');
      if (down(PAD.Y)) e.add('cast');
      if (down(PAD.B)) e.add('kick');
      if (down(PAD.RB)) e.add('grab');
      if (down(PAD.RT)) e.add('super');
      if (down(PAD.UP)) e.add('taunt');
      if (down(PAD.LS)) e.add('jump');
      if (down(PAD.DOWN)) e.add('enchant');
      if (down(PAD.LEFT) || down(PAD.RIGHT) || down(PAD.RS)) e.add('switchTarget');
      if (down(PAD.BACK)) e.add('toggleLock');
      if (down(PAD.START)) this.onPadPause?.();
    }
    this.padPrev = gp.buttons.map((x) => x.pressed);
    return true;
  }

  // Menus with a gamepad: D-pad / stick moves between buttons, A clicks, B goes back
  menuNav(down, ax) {
    const screen = document.querySelector('.screen.visible');
    if (!screen) return;
    const items = [...screen.querySelectorAll('button, select, input[type=range], input[type=checkbox]')]
      .filter((el) => el.offsetParent !== null && !el.disabled);
    if (!items.length) return;
    const ly = ax(1);
    const stick = ly > 0.6 ? 'down' : ly < -0.6 ? 'up' : null;
    const moveDown = down(PAD.DOWN) || down(PAD.RIGHT) || (stick === 'down' && this.menuStick !== 'down');
    const moveUp = down(PAD.UP) || down(PAD.LEFT) || (stick === 'up' && this.menuStick !== 'up');
    this.menuStick = stick;
    let i = items.indexOf(document.activeElement);
    if (moveDown || moveUp) {
      i = i < 0 ? 0 : (i + (moveDown ? 1 : -1) + items.length) % items.length;
      items[i].focus();
      items[i].scrollIntoView?.({ block: 'nearest' });
    }
    if (down(PAD.A) && i >= 0) {
      const el = items[i];
      if (el.type === 'checkbox') { el.checked = !el.checked; el.dispatchEvent(new Event('change')); } else el.click();
    }
    if (down(PAD.B)) {
      const back = items.find((el) => /back|resume|leave|menu/i.test(el.id));
      back?.click();
    }
  }

  // Build the input object for the local player. Call once per frame.
  // cameraYaw/lockOn come from the camera controller in game.js.
  sample(cameraYaw, lockOn) {
    const p = this.pad;
    const e = p.edges;
    const tap = (a) => this.tapped(a) || e.has(a);
    const input = {
      moveX: (this.held('right') ? 1 : 0) - (this.held('left') ? 1 : 0) + this.touchMove.x + p.move.x,
      moveZ: (this.held('forward') ? 1 : 0) - (this.held('back') ? 1 : 0) + this.touchMove.z + p.move.z,
      sprint: this.held('sprint') || this.touchSprint || p.sprint,
      blockHeld: this.rightHeld || p.block,
      light: this.pendingLight,
      heavy: this.pendingHeavy,
      heavyLevel: this.pendingHeavyLevel ?? 1,
      charge: this.heavyCharge(),           // how long attack is held (blade glows)
      jump: tap('jump'),
      enchant: tap('enchant'),
      dodge: tap('dodge'),
      // Every fighter has ONE magic power; any of these keys casts it.
      cast: tap('cast'),
      kick: tap('kick'),                    // kicks (direction picks which)
      grab: tap('grab'),                    // grab & throw
      taunt: tap('taunt'),
      switchTarget: tap('switchTarget'),
      super: tap('super'),                  // SUPER MOVE (needs a full meter)
      finisher: this.pendingFinisher,       // ↓ → ↓ + click typed
      toggleLock: tap('toggleLock'),
      aimYaw: cameraYaw,
      lockOn,
    };
    this.pressed.clear();
    e.clear();
    this.pendingLight = this.pendingHeavy = false;
    if (input.finisher) { this.pendingFinisher = false; this.sequence = []; }
    return input;
  }

  reset() {
    this.keys.clear(); this.pressed.clear();
    this.rightHeld = false; this.leftDownAt = -1;
    this.pendingLight = this.pendingHeavy = false;
    this.mouseDX = this.mouseDY = 0;
    this.pad.edges.clear();
  }
}

const BINDINGS_VERSION = 2;   // v2: dodge moved to Ctrl, jump to Space
function loadBindings() {
  try {
    const saved = JSON.parse(localStorage.getItem('stick.bindings') || '{}');
    const b = structuredClone(DEFAULT_BINDINGS);
    // older saves: forget the old default dodge/jump keys so the new defaults apply
    if ((saved.__v ?? 1) < BINDINGS_VERSION) {
      if (JSON.stringify(saved.dodge) === '["Space"]') delete saved.dodge;
      if (JSON.stringify(saved.jump) === '["KeyZ"]') delete saved.jump;
    }
    for (const a in b) if (Array.isArray(saved[a]) && saved[a].length) b[a] = saved[a];
    // a key can only do one thing: if two actions share one, the default owner keeps it
    const owner = {};
    for (const a in DEFAULT_BINDINGS) for (const c of DEFAULT_BINDINGS[a]) owner[c] = a;
    for (const a in b) {
      const dup = b[a].filter((c) => Object.keys(b).some((o) => o !== a && b[o].includes(c)) && owner[c] && owner[c] !== a);
      if (dup.length) b[a] = b[a].filter((c) => !dup.includes(c));
      if (!b[a].length) b[a] = DEFAULT_BINDINGS[a].filter((c) => !Object.keys(b).some((o) => o !== a && b[o].includes(c)));
    }
    return b;
  } catch { return structuredClone(DEFAULT_BINDINGS); }
}
function saveBindings(b) { localStorage.setItem('stick.bindings', JSON.stringify({ ...b, __v: BINDINGS_VERSION })); }

// An input object where nothing is pressed (used during countdowns etc.).
export function emptyInput(aimYaw = 0) {
  return {
    moveX: 0, moveZ: 0, sprint: false, blockHeld: false,
    light: false, heavy: false, dodge: false, cast: false, super: false, finisher: false, kick: false, grab: false, taunt: false,
    jump: false, enchant: false, heavyLevel: 1, charge: 0,
    switchTarget: false, toggleLock: false, aimYaw, lockOn: true,
  };
}
