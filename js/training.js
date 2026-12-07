// =============================================================================
// training.js — TRAINING MODE: a practice dummy, frame data, hitboxes and a
// move list. The match never ends and the dummy can't be knocked out.
//
// Hotkeys (shown on screen):
//   1-5  dummy: Stand / Block / Parry / Dodge / Fight back
//   0    reset positions        H  show hitboxes        M  move list
//   J    infinite super meter & mana
//
// FRAME DATA counts in frames at 60 fps (1 frame = 1/60 s), like real
// fighting games: startup (wind-up), active (can hit), recovery (after).
// "Advantage" = who can act first after the hit: +5 means YOU recover
// 5 frames before the dummy does; negative means the dummy gets to act first.
// =============================================================================
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { DUMMY_MODES } from './ai.js';

const F = (s) => Math.round(s * 60);
const DUMMY_LABELS = { stand: 'Stand', block: 'Block', parry: 'Parry', dodge: 'Dodge', fight: 'Fight back' };

// The move list for a weapon: [name, input, attack key or null]
export function moveList(weapon) {
  const W = CONFIG.WEAPON_MOVES[weapon];
  const m = (slot) => W.moves[slot] ?? slot;
  const rows = W.combo.map((k, i) => [CONFIG.ATTACKS[k].name ?? `Light ${i + 1}`, i === 0 ? 'Click' : `Click ×${i + 1}`, k]);
  return [
    ...rows,
    [null, 'Hold + release (longer = Lv 2 / Lv 3)', m('heavy')],
    [null, 'W + click', m('thrust')], [null, 'S + click (launcher)', m('rising')], [null, 'A/D + click', m('spin')], [null, 'Sprint + click', 'dash'],
    [null, 'Combo, then hold', m('cleave')],
    ['— Combo branches —', '', null],
    [null, '2+ hits, then E', 'br_heel'], [null, '2+ hits, then W + click', 'br_pierce'], [null, '2+ hits, then S + click', 'br_rise'],
    ['— Air & ground —', '', null],
    [null, 'Click near a launched enemy', 'air1'], [null, 'Click again', 'air2'], [null, 'Hold + release in the air', 'air_slam'],
    [null, 'Click near a downed enemy', 'down_stab'], [null, 'Space (jump), then click', 'jump_slash'],
    [null, 'Click right after a parry', 'riposte'],
    ['— Kicks & other —', '', null],
    [null, 'E', 'kick'], [null, 'S + E', 'sweep'], [null, 'W + E', 'flykick'],
    ['Enchanted Blade', 'B (30 mana, 8 s)', null], [null, 'B again while enchanted (−2 s)', 'blade_wave'], ['Grab & throw', 'G', null], ['Parry', 'Tap right click', null],
    ['Dodge roll', 'Ctrl', null], ['Jump', 'Space', null], ['Magic', 'Q', null], ['Super move', 'V (full meter)', null], ['Finisher', 'S W S + click', null],
  ].map(([name, input, atk]) => [name ?? CONFIG.ATTACKS[atk]?.name ?? atk, input, atk]);
}

export class Training {
  constructor(game) {
    this.game = game;
    this.mode = game.setup.dummyMode ?? 'stand';
    this.hitboxes = false;
    this.infinite = true;
    this.last = null;          // frame data of your last attack
    this.combo = { hits: 0, dmg: 0 };
    this.debug = [];           // hitbox meshes
    this.panel = document.getElementById('training-panel');
    this.moves = document.getElementById('training-moves');
    this.panel.classList.add('visible');
    this.buildMoveList();
    this.prevOnKey = game.input.onKey;
    game.input.onKey = (code) => this.key(code);
    this.render();
  }

  get dummy() { return this.game.fighters.find((f) => f !== this.game.localFighter); }

  key(code) {
    const n = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4 }[code];
    if (n != null) this.setMode(DUMMY_MODES[n]);
    else if (code === 'Digit0') this.resetPositions();
    else if (code === 'KeyH') { this.hitboxes = !this.hitboxes; if (!this.hitboxes) this.clearDebug(); }
    else if (code === 'KeyM') this.moves.classList.toggle('visible');
    else if (code === 'KeyJ') this.infinite = !this.infinite;
    else return;
    this.render();
  }

  setMode(mode) {
    this.mode = mode;
    this.dummy?.controller?.setMode?.(mode);
    this.game.ui.toast('Dummy: ' + DUMMY_LABELS[mode]);
  }

  resetPositions() {
    const g = this.game;
    g.placeFighters();
    for (const f of g.fighters) { f.hp = f.maxHp; f.stamina = CONFIG.MAX_STAMINA; }
    this.combo = { hits: 0, dmg: 0 };
  }

  // ---- hooks called by combat.js / effects.js
  onAttackResult(attacker, target, def) {
    if (attacker !== this.game.localFighter) return;
    this.pending = { attacker, def, at: attacker.stateTime };
  }

  setResult(attacker, result) {
    if (attacker !== this.game.localFighter || !this.pending) return;
    const { def, at } = this.pending;
    this.pending = null;
    const total = def.startup + def.active + def.recovery;
    const left = Math.max(0, total - at);          // your recovery still to come
    let stun = 0;                                  // how long the dummy can't act
    if (result === 'PARRIED') stun = -CONFIG.PARRY_STUN;
    else if (result === 'BLOCKED') stun = 0;
    else if (def.launches || result === 'BRUTAL') stun = CONFIG.KNOCKDOWN_TIME;
    else if (def.staggers) stun = CONFIG.STAGGER_TIME;
    else stun = def.hitReact;
    const adv = result === 'PARRIED' ? -F(CONFIG.PARRY_STUN) : F(stun - left);
    this.last = { ...this.last, result, adv };
    this.render();
  }

  onDamage(src, target, amount) {
    if (src !== this.game.localFighter) return;
    if (src.combo === 1) this.combo = { hits: 0, dmg: 0 };
    this.combo.hits = src.combo;
    this.combo.dmg += amount;
    this.render();
  }

  onCombo() {}

  // The dummy can't be knocked out: it heals back to full
  onKO(target) {
    target.hp = target.maxHp;
    this.game.fx('popup', { id: target.id, text: 'HP RESET', color: '#66ff99', small: true });
  }

  update(dt) {
    const g = this.game, lf = g.localFighter;
    if (!lf) return;
    if (this.infinite) { lf.meter = CONFIG.SUPER.MAX; lf.mana = CONFIG.MAX_MANA; }
    // a new attack started: show its frame data
    if (lf.state === 'attack' && lf.attackSerial !== this.lastSerial) {
      this.lastSerial = lf.attackSerial;
      const d = lf.atk();
      this.last = { name: d.name ?? { light1: 'Light 1', light2: 'Light 2', light3: 'Light 3 (launcher)', heavy: 'Heavy attack' }[lf.attack] ?? lf.attack, startup: F(d.startup), active: F(d.active), recovery: F(d.recovery), damage: d.damage, result: '—', adv: null };
      this.render();
    }
    // the dummy slowly heals when you leave it alone
    const dm = this.dummy;
    if (dm && g.time - (lf.comboLast ?? 0) > 3) dm.hp = Math.min(dm.maxHp, dm.hp + 40 * dt);
    if (this.hitboxes) this.drawHitboxes();
  }

  // ---- HITBOXES: the body capsules (green) and the blade/foot line (red when it can hit)
  drawHitboxes() {
    const g = this.game;
    this.clearDebug();
    for (const f of g.fighters) {
      if (!f.alive) continue;
      const c = f.capsule();
      const len = c.b.y - c.a.y;
      const cap = new THREE.Mesh(new THREE.CapsuleGeometry(c.r, len, 4, 10),
        new THREE.MeshBasicMaterial({ color: f.invulnerable ? 0x5588ff : 0x44ff88, wireframe: true, transparent: true, opacity: 0.35, depthTest: false }));
      cap.position.set(c.a.x, (c.a.y + c.b.y) / 2, c.a.z);
      const limb = f.state === 'attack' && f.atk()?.limb;
      const seg = limb ? f.limbCur : f.swordCur;
      const objs = [cap];
      if (seg) {
        const geo = new THREE.BufferGeometry().setFromPoints([seg.hilt, seg.tip]);
        objs.push(new THREE.Line(geo, new THREE.LineBasicMaterial({ color: f.hitbox ? 0xff2222 : 0x888888, depthTest: false })));
      }
      for (const o of objs) { o.renderOrder = 998; g.scene.add(o); this.debug.push(o); }
    }
  }

  clearDebug() {
    for (const o of this.debug) { this.game.scene.remove(o); o.geometry.dispose(); o.material.dispose(); }
    this.debug = [];
  }

  buildMoveList() {
    const lf = this.game.localFighter;
    const rows = moveList(lf?.weapon ?? 'sword').map(([name, input, atk]) => {
      const d = atk && lf ? lf.atk(atk) : null;
      const fd = d ? `${F(d.startup)} / ${F(d.active)} / ${F(d.recovery)}` : '';
      if (!input) return `<tr class="sec"><td colspan="4">${name}</td></tr>`;
      const tags = d ? [d.launcher && 'launcher', d.armor && 'armor', d.hits > 1 && d.hits + ' hits', d.unblockable && 'unblockable', d.blade && 'off-hand'].filter(Boolean).join(', ') : '';
      return `<tr><td>${name}${tags ? ` <small>(${tags})</small>` : ''}</td><td><kbd>${input}</kbd></td><td>${d ? d.damage : ''}</td><td>${fd}</td></tr>`;
    }).join('');
    this.moves.innerHTML = `<h3>Move list <span class="sub">(${CONFIG.WEAPONS[lf?.weapon ?? 'sword'].name} — press M to close)</span></h3>
      <table><tr><th>Move</th><th>Input</th><th>Dmg</th><th>Frames (start / active / recover)</th></tr>${rows}</table>`;
  }

  render() {
    const L = this.last;
    const adv = L?.adv == null ? '—' : (L.adv > 0 ? '+' : '') + L.adv;
    const advClass = L?.adv == null ? '' : L.adv >= 0 ? 'good' : 'bad';
    this.panel.innerHTML = `
      <div class="tp-title">TRAINING</div>
      <div class="tp-row"><b>Dummy:</b> ${DUMMY_MODES.map((m, i) => `<span class="${m === this.mode ? 'on' : ''}">${i + 1} ${DUMMY_LABELS[m]}</span>`).join(' ')}</div>
      <div class="tp-sec">Last attack</div>
      <div class="tp-row">${L ? `<b>${L.name}</b>` : 'Attack the dummy to see frame data'}</div>
      ${L ? `<div class="tp-grid"><span>Startup</span><b>${L.startup}f</b><span>Active</span><b>${L.active}f</b><span>Recovery</span><b>${L.recovery}f</b>
        <span>Damage</span><b>${L.damage}</b><span>Result</span><b>${L.result}</b><span>Advantage</span><b class="${advClass}">${adv}</b></div>` : ''}
      <div class="tp-sec">Combo</div>
      <div class="tp-row"><b>${this.combo.hits}</b> hits · <b>${Math.round(this.combo.dmg * 10) / 10}</b> damage</div>
      <div class="tp-keys"><kbd>0</kbd> reset · <kbd>H</kbd> hitboxes ${this.hitboxes ? 'ON' : 'off'} · <kbd>M</kbd> move list · <kbd>J</kbd> infinite meter ${this.infinite ? 'ON' : 'off'}</div>`;
  }

  dispose() {
    this.clearDebug();
    this.panel.classList.remove('visible');
    this.moves.classList.remove('visible');
    this.game.input.onKey = this.prevOnKey ?? null;
  }
}
