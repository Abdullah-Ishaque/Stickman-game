// =============================================================================
// ui.js — everything drawn with HTML on top of the 3D canvas:
//   menus, HP/stamina/mana bars, the spell icon, HP bars above every fighter,
//   status icons, popup texts (PARRY!, GUARD BREAK!, FROZEN!), damage numbers,
//   round counter, countdown and the victory/defeat screen.
// =============================================================================
import * as THREE from 'three';
import { CONFIG, SPELL_KEYS, WEAPON_KEYS, ARENA_KEYS } from './config.js';
import { audio } from './audio.js';
import { keyName } from './input.js';
const keyLabel = (codes) => keyName(codes?.[0]);

const $ = (id) => document.getElementById(id);

export class UI {
  constructor() {
    this.labelsLayer = $('labels');
    this.popupLayer = $('popups');
    this.labels = new Map();   // fighter id -> { el, hp, status }
    this.popups = [];
    this.lastCount = null;
    this.endShown = false;
    this.tmp = new THREE.Vector3();
  }

  // ------------------------------------------------------------ screens
  // Show one menu screen (by id) and hide the others. null = hide all.
  show(id) {
    document.querySelectorAll('.screen').forEach((s) => {
      const opening = s.id === id && !s.classList.contains('visible');
      s.classList.toggle('visible', s.id === id);
      if (opening) s.scrollTop = 0;          // always open a menu at its top
    });
  }

  toast(text) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = text;
    $('toasts').appendChild(t);
    setTimeout(() => t.remove(), 3000);
  }

  /** Build the 4 magic-power cards into `container`. onPick(spellKey) is called on click. */
  buildSpellPicker(container, selected, onPick) {
    container.innerHTML = '';
    for (const key of SPELL_KEYS) {
      const s = CONFIG.SPELLS[key];
      const card = document.createElement('button');
      card.className = 'spell-card' + (key === selected ? ' selected' : '');
      card.innerHTML = `<div class="icon">${s.icon}</div><div class="name">${s.name}</div>
        <div class="desc">${s.desc}</div><div class="cost">${s.mana} mana · ${s.cooldown}s cooldown</div>
        <div class="moves">⚡ Super: ${s.superName}<br><i>☠ Finisher: ${s.finisherName}</i></div>`;
      card.onclick = () => {
        container.querySelectorAll('.spell-card').forEach((c) => c.classList.remove('selected'));
        card.classList.add('selected');
        onPick(key);
      };
      container.appendChild(card);
    }
  }

  /** Weapon cards (Katana, Greatsword, Spear, Twin Daggers) */
  buildWeaponPicker(container, selected, onPick) {
    container.innerHTML = '';
    for (const key of WEAPON_KEYS) {
      const w = CONFIG.WEAPONS[key];
      const card = document.createElement('button');
      card.className = 'weapon-card' + (key === selected ? ' selected' : '');
      card.dataset.value = key;
      const bar = (v, max) => `<i style="width:${Math.round(Math.min(1, v / max) * 100)}%"></i>`;
      card.innerHTML = `<div class="icon">${w.icon}</div><div class="name">${w.name}</div><div class="desc">${w.desc}</div>
        <div class="stats"><span>Speed</span><b>${bar(1 / w.speed, 1.4)}</b><span>Power</span><b>${bar(w.damage, 1.4)}</b><span>Reach</span><b>${bar(w.length, 1.75)}</b></div>`;
      card.onclick = () => {
        container.querySelectorAll('.weapon-card').forEach((c) => c.classList.remove('selected'));
        card.classList.add('selected');
        onPick(key);
      };
      container.appendChild(card);
    }
  }

  /** Arena buttons (+ "Random") */
  buildArenaChoice(container, selected, onPick, random = true) {
    container.innerHTML = '';
    const keys = random ? [...ARENA_KEYS, 'random'] : ARENA_KEYS;
    for (const key of keys) {
      const a = CONFIG.ARENAS[key] ?? { name: 'Random', icon: '🎲', desc: 'A different arena every match.' };
      const b = document.createElement('button');
      b.dataset.value = key;
      b.title = a.desc;
      b.textContent = `${a.icon} ${a.name}`;
      b.classList.toggle('selected', key === selected);
      b.onclick = () => {
        container.querySelectorAll('button').forEach((x) => x.classList.remove('selected'));
        b.classList.add('selected');
        onPick(key);
      };
      container.appendChild(b);
    }
  }

  // ------------------------------------------------------------ lobby
  renderLobby(net) {
    const lobby = net.lobby;
    if (!lobby) return;
    $('lobby-code').textContent = net.code;
    const isHost = net.isHost;
    document.querySelectorAll('#lobby-mode button').forEach((b) => {
      b.classList.toggle('selected', b.dataset.value === lobby.mode);
      b.disabled = !isHost;
    });
    document.querySelectorAll('#lobby-diff button').forEach((b) => {
      b.classList.toggle('selected', b.dataset.value === lobby.difficulty);
      b.disabled = !isHost;
    });
    document.querySelectorAll('#lobby-arena button').forEach((b) => {
      b.classList.toggle('selected', b.dataset.value === lobby.arena);
      b.disabled = !isHost;
    });
    $('lobby-hazards').checked = lobby.hazards !== false;
    $('lobby-hazards').disabled = !isHost;
    const size = lobby.mode === 'duel' ? 1 : 2;
    for (const team of ['blue', 'red', 'spec']) {
      const list = $(`lobby-${team}`);
      list.innerHTML = '';
      const players = lobby.players.filter((p) => p.team === team);
      players.forEach((p) => {
        const li = document.createElement('li');
        const w = CONFIG.WEAPONS[p.weapon] ?? CONFIG.WEAPONS.sword;
        li.innerHTML = `${team === 'spec' ? '👁' : CONFIG.SPELLS[p.spell].icon + ' ' + w.icon} <b>${escapeHtml(p.name)}</b>${p.pid === net.myPid ? ' (you)' : ''}${p.pid === 'host' ? ' 👑' : ''}`;
        if (team !== 'spec' && players.indexOf(p) >= size) li.classList.add('over');
        list.appendChild(li);
      });
      if (team === 'spec') {
        if (!players.length) { const li = document.createElement('li'); li.className = 'bot'; li.textContent = 'Nobody watching'; list.appendChild(li); }
        continue;
      }
      for (let i = players.length; i < size; i++) {
        const li = document.createElement('li');
        li.className = 'bot';
        li.textContent = '🤖 AI bot';
        list.appendChild(li);
      }
    }
    $('lobby-start').style.display = isHost ? '' : 'none';
    $('lobby-wait').style.display = isHost ? 'none' : '';
  }

  // ------------------------------------------------------------ match HUD
  setupMatch(game) {
    this.clearMatch();
    for (const f of game.fighters) {
      const el = document.createElement('div');
      el.className = 'flabel ' + f.team + (f === game.localFighter ? ' me' : '');
      el.innerHTML = `<div class="lock">▼</div><div class="fname">${escapeHtml(f.name)}</div>
        <div class="fhp"><div class="fill"></div></div><div class="status"></div>`;
      this.labelsLayer.appendChild(el);
      this.labels.set(f.id, { el, fill: el.querySelector('.fill'), status: el.querySelector('.status'), lock: el.querySelector('.lock'), lastStatus: '' });
    }
    const lf = game.localFighter;
    if (lf) {
      const s = CONFIG.SPELLS[lf.spell];
      $('spell-icon').textContent = s.icon;
      $('spell-name').textContent = s.name;
    }
    this.endShown = false;
    this.lastCount = null;
    $('hud').classList.add('visible');
    document.body.classList.add('playing');   // shows the touch controls on phones
    this.show(null);
  }

  clearMatch() {
    this.labelsLayer.innerHTML = '';
    this.popupLayer.innerHTML = '';
    this.labels.clear();
    this.popups = [];
    $('hud').classList.remove('visible');
    document.body.classList.remove('playing');
    $('banner').textContent = '';
  }

  // Convert a 3D point to screen pixels. Returns null if it's behind the camera.
  toScreen(pos, camera) {
    this.tmp.copy(pos).project(camera);
    if (this.tmp.z > 1) return null;
    return { x: (this.tmp.x + 1) / 2 * window.innerWidth, y: (1 - this.tmp.y) / 2 * window.innerHeight };
  }

  // Floating text above a fighter (PARRY!, GUARD BREAK!, FROZEN!, …)
  popup(fighter, text, color = '#fff', big = false) {
    if (!fighter) return;
    const el = document.createElement('div');
    el.className = 'popup' + (big ? ' big' : '');
    el.textContent = text;
    el.style.color = color;
    this.popupLayer.appendChild(el);
    this.popups.push({ el, pos: fighter.pos.clone().setY(2.3), life: big ? 1.2 : 0.9, max: big ? 1.2 : 0.9, rise: 0.8, dx: 0 });
  }

  // Floating text at a point in the world (pillars, hazards)
  popupAt(pos, text, color = '#fff', big = false) {
    const el = document.createElement('div');
    el.className = 'popup' + (big ? ' big' : '');
    el.textContent = text;
    el.style.color = color;
    this.popupLayer.appendChild(el);
    this.popups.push({ el, pos: pos.clone(), life: 1.1, max: 1.1, rise: 0.8, dx: 0 });
  }

  damageNumber(fighter, amount, color = '#fff') {
    if (!fighter) return;
    const el = document.createElement('div');
    el.className = 'popup dmg';
    el.textContent = Number.isInteger(amount) ? amount : amount.toFixed(1);
    el.style.color = color;
    this.popupLayer.appendChild(el);
    this.popups.push({ el, pos: fighter.pos.clone().setY(1.9), life: 0.7, max: 0.7, rise: 1.2, dx: (Math.random() - 0.5) * 40 });
  }

  // COMBO COUNTER ("4 HITS") — fighting-game style, for YOUR combos
  showCombo(n, scale = 100) {
    const el = $('combo');
    el.innerHTML = `<b>${n}</b> HITS${scale < 100 ? `<small>${scale}% damage</small>` : ''}`;
    el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
    clearTimeout(this.comboTimer);
    this.comboTimer = setTimeout(() => el.classList.remove('pop'), 1300);
  }

  // CINEMATIC MODE: hide the HUD and slide in black letterbox bars
  setCinematic(on) {
    document.body.classList.toggle('cinematic', !!on);
  }

  // A big banner message that overrides the normal one for a moment
  flashBanner(text, time = 1.2) {
    this.bannerOverride = { text, time };
  }

  // Screen-edge flash (Brutal Strike)
  edgeFlash() {
    if (this.game?.settings.flashes === false) return;
    const el = $('edge-flash');
    el.classList.remove('on');
    void el.offsetWidth; // restart the CSS animation
    el.classList.add('on');
  }

  // ANIME IMPACT FRAME: invert the screen for a few frames exactly on contact,
  // then show speed lines that fade out. Used rarely (big hits, parries) so it
  // stays special.
  impactFrame(duration = 0.07) {
    if (this.game?.settings.flashes === false) return;   // Settings: no screen flashes
    this.invertTime = duration;
    this.speedTime = 0.35;
    $('speedlines').style.transform = `rotate(${Math.random() * 10}deg)`;
  }

  // ------------------------------------------------------------ every frame
  update(dt, game) {
    this.invertTime = Math.max(0, (this.invertTime ?? 0) - dt);
    this.speedTime = Math.max(0, (this.speedTime ?? 0) - dt);
    $('impact-invert').style.opacity = this.invertTime > 0 ? 1 : 0;
    $('speedlines').style.opacity = Math.min(1, this.speedTime / 0.2);

    const cam = game.camera;
    const lf = game.localFighter;

    // ---- labels above every fighter
    for (const f of game.fighters) {
      const L = this.labels.get(f.id);
      if (!L) continue;
      const sp = this.toScreen(this.tmp.set(f.pos.x, 2.15, f.pos.z), cam);
      const show = !!sp;
      L.el.style.display = show ? '' : 'none';
      if (!show) continue;
      L.el.style.transform = `translate(${sp.x}px, ${sp.y}px) translate(-50%, -100%)`;
      L.fill.style.width = Math.max(0, f.hp / f.maxHp * 100) + '%';
      L.el.classList.toggle('dead', !f.alive);
      L.lock.style.visibility = lf && lf.target === f && game.lockOn ? 'visible' : 'hidden';
      const status = statusIcons(f);
      if (status !== L.lastStatus) { L.status.textContent = status; L.lastStatus = status; }
    }

    // ---- popups float up and fade
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.life -= dt;
      if (p.life <= 0) { p.el.remove(); this.popups.splice(i, 1); continue; }
      const k = 1 - p.life / p.max;
      const sp = this.toScreen(this.tmp.copy(p.pos).setY(p.pos.y + k * p.rise), cam);
      if (!sp) { p.el.style.display = 'none'; continue; }
      p.el.style.display = '';
      p.el.style.transform = `translate(${sp.x + p.dx * k}px, ${sp.y}px) translate(-50%, -50%) scale(${1 + (k < 0.15 ? (0.15 - k) * 4 : 0)})`;
      p.el.style.opacity = Math.min(1, p.life / (p.max * 0.4));
    }

    // ---- local player's bars + spell
    if (lf) {
      $('bar-hp').style.width = (lf.hp / lf.maxHp * 100) + '%';
      $('bar-st').style.width = lf.stamina + '%';
      $('bar-mp').style.width = lf.mana + '%';
      $('val-hp').textContent = Math.ceil(lf.hp);
      $('val-st').textContent = Math.floor(lf.stamina);
      $('val-mp').textContent = Math.floor(lf.mana);
      const s = CONFIG.SPELLS[lf.spell];
      const cdFrac = lf.cooldown / s.cooldown;
      $('spell-cd').style.height = (cdFrac * 100) + '%';
      $('spell-cd-text').textContent = lf.cooldown > 0 ? lf.cooldown.toFixed(1) : '';
      $('spell-slot').classList.toggle('nomana', lf.mana < s.mana);
      $('spell-slot').classList.toggle('active', lf.state === 'cast');
      $('spell-slot').classList.toggle('ready', lf.cooldown <= 0 && lf.mana >= s.mana);
      // Enchanted Blade: key hint, mana check, time left
      const E = CONFIG.ENCHANT, es = $('enchant-slot');
      es.classList.toggle('active', lf.enchantTime > 0);
      es.classList.toggle('nomana', lf.enchantTime <= 0 && lf.mana < E.mana);
      $('enchant-fill').style.height = (lf.enchantTime / E.time) * 100 + '%';
      $('enchant-fill').style.background = '#' + s.color.toString(16).padStart(6, '0');
      $('enchant-text').textContent = lf.enchantTime > 0 ? Math.ceil(lf.enchantTime) + 's · wave' : E.mana + ' MP';
      $('enchant-key').textContent = keyLabel(game.input.bindings.enchant);
      // heavy attack charge meter
      const charge = game.input.heavyCharge();
      const ch = $('charge');
      ch.style.opacity = charge > 0.08 ? 1 : 0;
      // charged heavy: 3 levels (the marks on the bar)
      const L = CONFIG.HEAVY_LEVELS;
      ch.querySelector('div').style.width = Math.min(1, charge / L[2]) * 100 + '%';
      ch.classList.toggle('full', charge >= L[0]);
      ch.classList.toggle('lv2', charge >= L[1] && charge < L[2]);
      ch.classList.toggle('lv3', charge >= L[2]);
      // super meter
      const m = (lf.meter ?? 0) / CONFIG.SUPER.MAX;
      $('bar-super').style.width = m * 100 + '%';
      $('super-wrap').classList.toggle('full', m >= 1);
    }

    // ---- round counter (one dot per round won)
    const dots = (n) => '●'.repeat(n) + '○'.repeat(CONFIG.ROUNDS_TO_WIN - n);
    $('round-blue').textContent = dots(game.wins.blue);
    $('round-red').textContent = dots(game.wins.red);
    $('round-num').textContent = game.training ? 'TRAINING' : game.role === 'replay' ? '📼 REPLAY · ROUND ' + game.round
      : game.arcade ? `STAGE ${game.arcade.stage + 1} · ROUND ${game.round}` : 'ROUND ' + game.round;

    // ---- big center banner: ROUND n, FIGHT!, FINISH THEM, [TEAM] WINS
    const banner = $('banner');
    let text = '';
    const teamName = (t) => (t === 'blue' ? 'BLUE' : 'RED');
    if (game.phase === 'countdown') {
      text = 'ROUND ' + game.round;
      if (this.lastCount !== 'c') { this.lastCount = 'c'; audio.play('beep'); }
    } else if (game.phase === 'fight') {
      if (this.lastCount !== 0) { this.lastCount = 0; audio.play('go'); this.fightFlash = 0.8; }
      if (this.fightFlash > 0) { this.fightFlash -= dt; text = 'FIGHT!'; }
    } else if (game.phase === 'finishThem') {
      text = 'FINISH THEM';
      if (this.lastCount !== 'f') { this.lastCount = 'f'; }
    } else if (game.phase === 'roundEnd') {
      text = game.roundWinner === 'draw' ? 'DRAW' : teamName(game.roundWinner) + ' WINS THE ROUND';
      this.lastCount = null;
    } else if (game.phase === 'matchEnd') {
      text = teamName(game.roundWinner) + ' TEAM WINS';
    }
    if (this.bannerOverride) {
      this.bannerOverride.time -= dt;
      if (this.bannerOverride.time > 0) text = this.bannerOverride.text;
      else this.bannerOverride = null;
    }
    if (banner.textContent !== text) {
      banner.textContent = text;
      banner.classList.remove('pop'); void banner.offsetWidth; if (text) banner.classList.add('pop');
    }
    banner.classList.toggle('finish', text === 'FINISH THEM');
    $('finish-hint').style.display = game.phase === 'finishThem' && lf && game.finishVictim && lf.team !== game.finishVictim.team ? '' : 'none';

    // ---- match over
    if (game.phase === 'matchEnd' && !this.endShown && game.role !== 'replay') {
      this.endShown = true;
      const myTeam = lf?.team ?? null;
      const won = myTeam ? game.wins[myTeam] >= CONFIG.ROUNDS_TO_WIN : null;
      // let the victory camera play for a moment before the end screen
      const match = game.setup;
      setTimeout(() => { if (game.setup === match) this.onMatchEnd?.(won, game.wins, myTeam ?? 'blue', game); }, 2200);
    }

    // ---- hint when the mouse isn't captured
    const watching = !lf || game.role === 'replay';
    $('click-hint').style.display = !watching && !game.input.isLocked() && game.phase !== 'matchEnd' && !game.paused ? '' : 'none';
    $('crosshair').style.display = game.lockOn || watching ? 'none' : '';
  }
}

// Little emoji icons for status effects above a fighter's head
function statusIcons(f) {
  if (!f.alive) return '💀';
  let s = '';
  if (f.state === 'stunned' || f.state === 'finishMe') s += '💫';
  if (f.state === 'frozen') s += '🧊';
  if (f.burnTime > 0) s += '🔥';
  if (f.chillTime > 0) s += '❄️' + (f.chillStacks > 1 ? f.chillStacks : '');
  if (f.knockedTime > 0) s += '💨';
  if (f.state === 'knockdown') s += '🌀';
  if (f.state === 'juggle') s += '⤴';
  if (f.enchantTime > 0) s += '✨';
  return s;
}

const THEME_ICON = { fire: '🔥', ice: '❄️', lightning: '⚡' };

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
