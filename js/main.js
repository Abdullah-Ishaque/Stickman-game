// =============================================================================
// main.js — the entry point. Creates the game, wires up every menu button
// and runs the animation loop.
//
// File map (read them in this order if you're learning):
//   config.js   – all balance numbers (+ weapons, arenas, arcade ladder)
//   arena.js    – 3D world: the four arenas, lights, glow
//   hazards.js  – icicles, lava vents, breakable pillars
//   input.js    – keyboard, mouse & gamepad -> "input object" (+ key bindings)
//   fighter.js  – the stickman: body, state machine, animations
//   combat.js   – sword hit detection, damage, block, parry, combos
//   magic.js    – the magic powers
//   effects.js  – particles, sword trails, lightning bolts, event playback
//   ai.js       – computer opponents (+ the training dummy)
//   training.js – training mode: frame data, hitboxes, move list
//   game.js     – rounds, the main update, camera, snapshots, replays
//   net.js      – online play with friends (PeerJS)
//   ui.js       – menus and HUD
//   audio.js    – synthesized sound effects
// =============================================================================
import { Game } from './game.js';
import { UI } from './ui.js';
import { Net, customTurn } from './net.js';
import { audio } from './audio.js';
import { restore as restoreMixamo } from './mixamo.js';
import { setupMixamoUI } from './mixamoUI.js';
import { TouchControls, IS_TOUCH } from './touch.js';
import { Training } from './training.js';
import { CONFIG, SPELL_KEYS, WEAPON_KEYS } from './config.js';
import { ACTION_LABELS, PAD_LAYOUT, keyName } from './input.js';

const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- version check
// Right after an update the website can serve an OLD index.html (cached up to
// 10 minutes) together with NEW scripts — the new code then can't find new
// buttons and the page breaks. The deploy stamps the same build id into both;
// if they differ we reload once with a fresh copy of the page.
const BUILD = '%BUILD%';
const PAGE_BUILD = document.querySelector('meta[name="build"]')?.content;
if (!BUILD.startsWith('%') && PAGE_BUILD !== BUILD && sessionStorage.getItem('stick.reload') !== BUILD) {
  sessionStorage.setItem('stick.reload', BUILD);
  location.replace(location.pathname + '?v=' + BUILD + location.hash);
  await new Promise(() => {});          // stop here: the fresh page is loading
}

// ---------------------------------------------------------------- create everything
const game = new Game($('game'));
const ui = new UI();
const net = new Net(game);
game.ui = ui;
game.net = net;
ui.game = game;
restoreMixamo();            // bring back Mixamo animations loaded on an earlier visit
audio.setVolume(game.settings.volume ?? 0.6);

// ---------------------------------------------------------------- phones & tablets
// (add ?touch=1 to the address to try the touch controls on a computer)
const useTouch = IS_TOUCH || new URLSearchParams(location.search).has('touch');
let touch = null;
if (useTouch) {
  document.body.classList.add('touch');
  game.input.touchMode = true;
  touch = new TouchControls(game.input, () => pauseGame());
  game.touch = touch;
  // phones are slower: default to Low graphics (unless the player chose already)
  if (!JSON.parse(localStorage.getItem('stick.settings') || '{}').graphics) {
    game.settings.graphics = 'low';
    game.setQuality('low');
  }
}
function enterFullscreen() {
  const el = document.documentElement;
  (el.requestFullscreen?.() ?? el.webkitRequestFullscreen?.())?.then?.(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {});
}
// Pause without the mouse (touch screens and gamepads)
function pauseGame() {
  if (game.phase === 'menu' || game.phase === 'matchEnd' || game.role === 'replay') return;
  if (game.paused) { resume(); return; }
  game.paused = true;
  $('pause-note').textContent = game.role === 'offline' ? 'Game paused' : 'Online match — the fight continues!';
  ui.show('screen-pause');
}
game.input.onPadPause = () => pauseGame();
setupMixamoUI(game, ui);

// Remember the player's choices between visits
const settings = {
  mode: 'duel',
  difficulty: localStorage.getItem('stick.difficulty') || 'normal',
  spell: localStorage.getItem('stick.spell') || 'fireball',
  weapon: localStorage.getItem('stick.weapon') || 'sword',
  arena: localStorage.getItem('stick.arena') || 'temple',
  hazards: localStorage.getItem('stick.hazards') !== 'false',
  dummy: 'stand',
  theme: localStorage.getItem('stick.theme') || 'fire',     // super move / finisher theme
  name: localStorage.getItem('stick.name') || 'Player',
};
if (!WEAPON_KEYS.includes(settings.weapon)) settings.weapon = 'sword';
const save = () => {
  for (const k of ['spell', 'theme', 'name', 'weapon', 'arena', 'hazards', 'difficulty']) localStorage.setItem('stick.' + k, String(settings[k]));
};

// Browsers only allow sound after the user clicks something
window.addEventListener('pointerdown', () => audio.init());
window.addEventListener('keydown', () => audio.init());
document.addEventListener('click', (e) => { if (e.target.closest('button')) audio.play('click'); });

// A row of buttons where exactly one is selected (Mode, Difficulty…)
function choiceGroup(containerId, initial, onChange) {
  const buttons = document.querySelectorAll(`#${containerId} button`);
  buttons.forEach((b) => {
    b.classList.toggle('selected', b.dataset.value === initial);
    b.onclick = () => {
      buttons.forEach((x) => x.classList.remove('selected'));
      b.classList.add('selected');
      onChange(b.dataset.value);
    };
  });
}
const pickSpell = (el) => ui.buildSpellPicker($(el), settings.spell, (k) => { settings.spell = k; save(); });
const pickWeapon = (el, extra) => ui.buildWeaponPicker($(el), settings.weapon, (k) => { settings.weapon = k; save(); extra?.(k); });

// ================================================================ MAIN MENU
$('btn-play').onclick = () => {
  pickSpell('setup-spells');
  pickWeapon('setup-weapons');
  ui.buildArenaChoice($('setup-arena'), settings.arena, (k) => { settings.arena = k; save(); });
  $('setup-hazards').checked = settings.hazards;
  ui.show('screen-setup');
};
$('btn-online').onclick = () => {
  $('online-name').value = settings.name;
  pickSpell('online-spells');
  pickWeapon('online-weapons');
  $('online-status').textContent = '';
  ui.show('screen-online');
};
$('btn-help').onclick = () => ui.show('screen-help');
$('btn-fullscreen').onclick = () => enterFullscreen();
$('help-back').onclick = () => ui.show(game.phase === 'menu' ? 'screen-main' : 'screen-pause');

// ================================================================ SETTINGS
function bindSetting(id, key, { prop = 'checked', parse = (v) => v, after } = {}) {
  const el = $(id);
  el[prop] = game.settings[key];
  const on = () => { game.settings[key] = parse(el[prop]); game.saveSettings(); after?.(game.settings[key]); };
  el.oninput = on;
  el.onchange = on;
}
bindSetting('set-cinematics', 'cinematics');
bindSetting('set-slowmo', 'slowmo');
bindSetting('set-flashes', 'flashes');
bindSetting('set-colorblind', 'colorblind');
bindSetting('set-invert', 'invertY');
bindSetting('set-graphics', 'graphics', { prop: 'value', after: (v) => game.setQuality(v) });
bindSetting('set-sens', 'sensitivity', { prop: 'value', parse: Number });
bindSetting('set-shake', 'shake', { prop: 'value', parse: Number });
bindSetting('volume', 'volume', { prop: 'value', parse: Number, after: (v) => audio.setVolume(v) });

function renderBindings() {
  const t = $('bind-table');
  t.innerHTML = '';
  for (const action of Object.keys(ACTION_LABELS)) {
    const tr = document.createElement('tr');
    const codes = game.input.bindings[action] ?? [];
    tr.innerHTML = `<td>${ACTION_LABELS[action]}</td><td></td>`;
    const b = document.createElement('button');
    b.className = 'small key-btn';
    b.textContent = codes.map(keyName).join(' / ') || '—';
    b.onclick = () => {
      if (game.input.rebinding) return;
      b.textContent = 'press a key…';
      b.classList.add('listening');
      game.input.rebinding = action;
      const onKey = (e) => {
        e.preventDefault();
        window.removeEventListener('keydown', onKey, true);
        game.input.rebinding = null;
        if (e.code !== 'Escape') game.input.setBinding(action, e.code);
        renderBindings();
      };
      window.addEventListener('keydown', onKey, true);
    };
    tr.children[1].appendChild(b);
    t.appendChild(tr);
  }
}
// ---- Online relay (TURN) settings
function loadTurn() {
  const t = customTurn();
  $('turn-urls').value = t?.urls ?? ''; $('turn-user').value = t?.username ?? ''; $('turn-pass').value = t?.credential ?? '';
}
const readTurn = () => ({ urls: $('turn-urls').value.trim(), username: $('turn-user').value.trim(), credential: $('turn-pass').value });
$('turn-save').onclick = () => {
  const t = readTurn();
  if (!t.urls) { localStorage.removeItem('stick.turn'); $('turn-status').textContent = 'No relay set (direct connections only).'; return; }
  if (!/^turns?:/i.test(t.urls)) { $('turn-status').textContent = 'The address should start with turn: or turns:'; return; }
  localStorage.setItem('stick.turn', JSON.stringify(t));
  $('turn-status').textContent = 'Saved. It is used for the next room you create or join.';
};
$('turn-clear').onclick = () => { localStorage.removeItem('stick.turn'); loadTurn(); $('turn-status').textContent = 'Relay removed.'; };
// Test: ask the relay for an address. If it answers, it works from this network.
$('turn-test').onclick = async () => {
  const t = readTurn();
  if (!t.urls) { $('turn-status').textContent = 'Enter a TURN address first.'; return; }
  $('turn-status').textContent = 'Testing…';
  try {
    const pc = new RTCPeerConnection({ iceServers: [{ urls: t.urls.split(/[\s,]+/).filter(Boolean), username: t.username, credential: t.credential }], iceTransportPolicy: 'relay' });
    pc.createDataChannel('test');
    let relays = 0;
    pc.onicecandidate = (e) => { if (e.candidate) relays++; };
    await pc.setLocalDescription(await pc.createOffer());
    await new Promise((r) => { pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') r(); }; setTimeout(r, 8000); });
    pc.close();
    $('turn-status').textContent = relays ? '✅ The relay works from this network.' : '❌ No answer from the relay. Check the address, username and password.';
  } catch (err) { $('turn-status').textContent = '❌ ' + err.message; }
};
loadTurn();
$('pad-table').innerHTML = PAD_LAYOUT.map(([k, v]) => `<tr><td><kbd>${k}</kbd></td><td>${v}</td></tr>`).join('');
$('bind-reset').onclick = () => { game.input.resetBindings(); renderBindings(); };
let settingsFrom = 'screen-main';
$('btn-settings').onclick = () => { settingsFrom = 'screen-main'; renderBindings(); ui.show('screen-settings'); };
$('settings-back').onclick = () => ui.show(settingsFrom);

// gamepad connected?
function padStatus() {
  const gp = [...(navigator.getGamepads?.() ?? [])].find((p) => p?.connected);
  $('pad-status').textContent = gp ? '🎮 Controller connected' : '';
  $('pad-name').textContent = gp ? '— ' + gp.id.slice(0, 40) : '— none connected';
}
window.addEventListener('gamepadconnected', (e) => { padStatus(); ui.toast('🎮 Controller connected'); });
window.addEventListener('gamepaddisconnected', () => { padStatus(); game.input.padActive = false; });
padStatus();

// ================================================================ VS COMPUTER
choiceGroup('setup-mode', settings.mode, (v) => (settings.mode = v));
choiceGroup('setup-diff', settings.difficulty, (v) => { settings.difficulty = v; save(); });
$('setup-hazards').onchange = (e) => { settings.hazards = e.target.checked; save(); };
$('setup-back').onclick = () => ui.show('screen-main');
$('setup-start').onclick = startOffline;

const me = () => ({ pid: 'me', name: 'You', team: 'blue', spell: settings.spell, theme: settings.theme, weapon: settings.weapon });
let lastOffline = null;
function startOffline() {
  if (useTouch) { enterFullscreen(); touch.reset(); }
  game.arcade = null;
  const setup = game.buildSetup({ mode: settings.mode, difficulty: settings.difficulty, humans: [me()], arena: settings.arena, hazards: settings.hazards });
  lastOffline = startOffline;
  game.startMatch(setup, 'offline', 'me');
}

// ================================================================ TRAINING
$('btn-training').onclick = () => {
  pickSpell('train-spells');
  pickWeapon('train-weapons');
  ui.buildArenaChoice($('train-arena'), settings.arena === 'random' ? 'temple' : settings.arena, (k) => { settings.arena = k; save(); }, false);
  ui.show('screen-training');
};
choiceGroup('train-dummy', settings.dummy, (v) => (settings.dummy = v));
$('train-back').onclick = () => ui.show('screen-main');
$('train-start').onclick = startTraining;
function startTraining() {
  if (useTouch) { enterFullscreen(); touch.reset(); }
  game.arcade = null;
  const setup = game.buildSetup({ mode: 'duel', difficulty: 'normal', humans: [me()], arena: settings.arena === 'random' ? 'temple' : settings.arena, hazards: true });
  const dummy = setup.players.find((p) => !p.pid);
  dummy.name = 'Training Dummy';
  dummy.weapon = 'sword';
  setup.training = true;
  setup.dummyMode = settings.dummy;
  lastOffline = startTraining;
  game.startMatch(setup, 'offline', 'me');
  game.training = new Training(game);
  $('round-num').textContent = 'TRAINING';
}

// ================================================================ ARCADE LADDER
// Six fights. Win to climb, lose and you may use a continue to retry.
const arcade = { stage: 0, continues: 3, opponents: [] };
const ARCADE_NAMES = ['Kage', 'Riven', 'Sable', 'Tarn', 'Vex', 'Ishi', 'Morrow', 'Quill', 'Juno'];
$('btn-arcade').onclick = () => {
  pickSpell('arcade-spells');
  pickWeapon('arcade-weapons');
  ui.show('screen-arcade');
};
$('arcade-back').onclick = () => ui.show('screen-main');
$('arcade-start').onclick = () => {
  arcade.stage = 0;
  arcade.continues = 3;
  // pick the 5 regular opponents now so the ladder can show them
  const names = [...ARCADE_NAMES].sort(() => Math.random() - 0.5);
  arcade.opponents = CONFIG.ARCADE.map((st, i) => st.boss
    ? { name: CONFIG.BOSS.name, spell: CONFIG.BOSS.spells[0], spell2: CONFIG.BOSS.spells[1], weapon: CONFIG.BOSS.weapon, boss: true }
    : { name: names[i], spell: SPELL_KEYS[(Math.random() * SPELL_KEYS.length) | 0], weapon: WEAPON_KEYS[(Math.random() * WEAPON_KEYS.length) | 0] });
  showStage();
};
function showStage() {
  const st = CONFIG.ARCADE[arcade.stage], op = arcade.opponents[arcade.stage];
  $('stage-num').textContent = `STAGE ${arcade.stage + 1} / ${CONFIG.ARCADE.length}${st.boss ? ' — FINAL BOSS' : ''}`;
  $('stage-ladder').innerHTML = arcade.opponents.map((o, i) =>
    `<div class="rung ${i < arcade.stage ? 'done' : i === arcade.stage ? 'now' : ''} ${o.boss ? 'boss' : ''}">${o.boss ? '👑' : CONFIG.SPELLS[o.spell].icon}<span>${o.name}</span></div>`).join('');
  $('stage-vs').innerHTML = `YOU <span>vs</span> ${op.name.toUpperCase()}`;
  const spells = [op.spell, op.spell2].filter(Boolean).map((k) => CONFIG.SPELLS[k].icon + ' ' + CONFIG.SPELLS[k].name).join(' + ');
  $('stage-info').textContent = `${CONFIG.ARENAS[st.arena].icon} ${CONFIG.ARENAS[st.arena].name} · ${st.difficulty.toUpperCase()} · ${CONFIG.WEAPONS[op.weapon].icon} ${CONFIG.WEAPONS[op.weapon].name} · ${spells} · Continues: ${arcade.continues}`;
  ui.show('screen-stage');
}
$('stage-quit').onclick = () => { game.arcade = null; ui.show('screen-main'); };
$('stage-go').onclick = startStage;
function startStage() {
  if (useTouch) { enterFullscreen(); touch.reset(); }
  const st = CONFIG.ARCADE[arcade.stage], op = arcade.opponents[arcade.stage];
  const setup = game.buildSetup({ mode: 'duel', difficulty: st.difficulty, humans: [me()], arena: st.arena, hazards: true });
  const foe = setup.players.find((p) => !p.pid);
  Object.assign(foe, { name: op.name, spell: op.spell, weapon: op.weapon });
  if (op.boss) Object.assign(foe, { spell2: op.spell2, maxHp: CONFIG.BOSS.hp, scale: CONFIG.BOSS.scale, boss: true });
  game.arcade = arcade;
  lastOffline = startStage;
  game.startMatch(setup, 'offline', 'me');
}

// ================================================================ ONLINE
net.onStatus = (text, isError) => {
  for (const id of ['online-status', 'lobby-status']) {
    $(id).textContent = text;
    $(id).classList.toggle('error', !!isError);
  }
};
net.onLobby = () => {
  if (game.phase === 'menu' && !$('screen-lobby').classList.contains('visible') && !$('screen-help').classList.contains('visible')) {
    showLobby();
  }
  ui.renderLobby(net);
};
net.onClosed = (msg) => {
  game.quitToMenu();
  ui.show('screen-online');
  net.onStatus(msg, true);
};

function readName() {
  settings.name = $('online-name').value.trim().slice(0, 14) || 'Player';
  save();
  return settings.name;
}

$('online-host').onclick = () => { net.leave(true); net.host(readName(), settings.spell, settings.theme, settings.weapon); };
$('online-join').onclick = () => { net.leave(true); net.join($('online-code').value, readName(), settings.spell, settings.theme, settings.weapon); };
$('online-code').onkeydown = (e) => { if (e.key === 'Enter') $('online-join').click(); };
$('online-back').onclick = () => { net.leave(); ui.show('screen-main'); };

function showLobby() {
  ui.show('screen-lobby');
  const mine = net.lobby?.players.find((p) => p.pid === net.myPid);
  ui.buildSpellPicker($('lobby-spells'), mine?.spell ?? settings.spell, (k) => {
    settings.spell = k; save();
    net.setPref({ spell: k });
  });
  ui.buildWeaponPicker($('lobby-weapons'), mine?.weapon ?? settings.weapon, (k) => {
    settings.weapon = k; save();
    net.setPref({ weapon: k });
  });
  ui.buildArenaChoice($('lobby-arena'), net.lobby?.arena ?? 'temple', (k) => net.setPref({ arena: k }));
  ui.renderLobby(net);
}
ui.showLobby = showLobby;

document.querySelectorAll('#lobby-mode button').forEach((b) => (b.onclick = () => net.setPref({ mode: b.dataset.value })));
document.querySelectorAll('#lobby-diff button').forEach((b) => (b.onclick = () => net.setPref({ difficulty: b.dataset.value })));
$('lobby-hazards').onchange = (e) => net.setPref({ hazards: e.target.checked });
$('lobby-switch').onclick = () => {
  const mine = net.lobby?.players.find((p) => p.pid === net.myPid);
  if (mine) net.setPref({ team: mine.team === 'blue' ? 'red' : 'blue' });
};
$('lobby-spectate').onclick = () => net.setPref({ team: 'spec' });
$('lobby-start').onclick = () => net.startMatch();
$('lobby-copy').onclick = () => {
  navigator.clipboard?.writeText(net.code);
  ui.toast('Room code copied!');
};
$('lobby-leave').onclick = () => { net.leave(); ui.show('screen-online'); };

// ================================================================ CTRL = DODGE safety
// Ctrl+W closes the browser tab and a web page can't block it — risky when Ctrl
// is the dodge key and W is "move forward". Two safety nets:
//   1. during a fight the browser asks "Leave site?" before closing the tab
//   2. in fullscreen (F11 or the Fullscreen button) the Keyboard Lock API keeps
//      these keys for the game, so Ctrl+W doesn't reach the browser at all
window.addEventListener('beforeunload', (e) => {
  const fighting = game.phase !== 'menu' && game.phase !== 'matchEnd' && game.role !== 'replay';
  if (fighting) { e.preventDefault(); e.returnValue = ''; }
});
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement) navigator.keyboard?.lock?.(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyR', 'KeyF', 'KeyT', 'KeyN', 'Space', 'Tab', 'ControlLeft', 'ControlRight']).catch(() => {});
  else navigator.keyboard?.unlock?.();
});

// ================================================================ PAUSE (Esc)
// Pressing Esc releases the mouse; we show the pause menu when that happens.
let wasLocked = false;
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === game.renderer.domElement;
  const inMatch = game.phase !== 'menu' && game.phase !== 'matchEnd' && game.role !== 'replay';
  if (locked) {
    game.paused = false;
    if ($('screen-pause').classList.contains('visible')) ui.show(null);
  } else if (wasLocked && inMatch && !game.input.padActive) {
    game.paused = true;  // offline: the game freezes. Online: it keeps running!
    $('pause-note').textContent = game.role === 'offline' ? 'Game paused' : 'Online match — the fight continues!';
    ui.show('screen-pause');
  }
  wasLocked = locked;
});
function resume() { ui.show(null); game.paused = false; game.input.lockPointer(); }
$('pause-resume').onclick = resume;
$('pause-help').onclick = () => ui.show('screen-help');
$('pause-quit').onclick = () => leaveMatch();
// a Settings button in the pause menu
const pauseSettings = document.createElement('button');
pauseSettings.id = 'pause-settings';
pauseSettings.textContent = 'Settings';
pauseSettings.onclick = () => { settingsFrom = 'screen-pause'; renderBindings(); ui.show('screen-settings'); };
$('pause-help').after(pauseSettings);

function leaveMatch() {
  if (game.role === 'host' || game.role === 'client') net.leave(true);
  game.arcade = null;
  game.quitToMenu();
  ui.show('screen-main');
}

// ================================================================ MATCH END
const show = (id, on) => { $(id).style.display = on ? '' : 'none'; };
ui.onMatchEnd = (won, wins, team) => {
  document.exitPointerLock?.();
  const online = game.role === 'host' || game.role === 'client';
  const spectator = !game.localFighter;
  const other = team === 'blue' ? 'red' : 'blue';
  $('end-title').textContent = spectator ? `${game.roundWinner === 'red' ? 'RED' : 'BLUE'} TEAM WINS` : won ? 'VICTORY' : 'DEFEAT';
  $('end-title').className = spectator || won ? 'win' : 'lose';
  $('end-score').textContent = `${wins[team]} – ${wins[other]}`;
  if (!spectator) audio.play(won ? 'victory' : 'defeat');
  game.finishRecording();      // the replay is ready to watch
  for (const id of ['end-again', 'end-lobby', 'end-vote', 'end-wait']) show(id, false);
  show('end-replay', !!game.lastReplay);
  show('end-save', !!game.lastReplay);
  if (game.arcade) {
    const last = arcade.stage >= CONFIG.ARCADE.length - 1;
    show('end-again', true);
    if (won && last) {
      $('end-title').textContent = 'CHAMPION';
      $('end-score').textContent = `You beat all ${CONFIG.ARCADE.length} fighters!`;
      $('end-again').textContent = 'Play the ladder again';
      $('end-again').onclick = () => $('btn-arcade').click();
    } else if (won) {
      $('end-again').textContent = 'Next fight';
      $('end-again').onclick = () => { arcade.stage++; game.quitToMenu(); showStage(); };
    } else if (arcade.continues > 0) {
      $('end-again').textContent = `Continue (${arcade.continues} left)`;
      $('end-again').onclick = () => { arcade.continues--; game.quitToMenu(); showStage(); };
    } else {
      $('end-title').textContent = 'GAME OVER';
      $('end-again').textContent = 'Try the ladder again';
      $('end-again').onclick = () => $('btn-arcade').click();
    }
  } else if (online) {
    if (game.role === 'host') {
      show('end-again', true); show('end-lobby', true);
      $('end-again').textContent = 'Rematch';
      $('end-again').onclick = () => net.startMatch();
    } else {
      show('end-vote', true); show('end-wait', true);
    }
  } else {
    show('end-again', true);
    $('end-again').textContent = 'Rematch';
    $('end-again').onclick = () => lastOffline?.();
  }
  ui.show('screen-end');
};
$('end-lobby').onclick = () => { net.backToLobby(); game.returnToLobby(); };
$('end-vote').onclick = () => { net.voteRematch(); ui.toast('Asked the host for a rematch'); };
$('end-menu').onclick = () => leaveMatch();
$('end-replay').onclick = () => watchReplay(game.lastReplay, 'screen-end');
$('end-save').onclick = () => saveReplay(game.lastReplay);

// ================================================================ REPLAYS
let replayBack = 'screen-replays';
$('btn-replays').onclick = () => { $('rep-status').textContent = game.lastReplay ? '' : 'No match recorded yet — play one first, or open a file.'; ui.show('screen-replays'); };
$('rep-back').onclick = () => ui.show('screen-main');
$('rep-last').onclick = () => { if (game.lastReplay) watchReplay(game.lastReplay, 'screen-replays'); };
$('rep-save').onclick = () => saveReplay(game.lastReplay);
$('rep-file').onchange = (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  file.text().then((txt) => {
    const data = JSON.parse(txt);
    if (data.game !== 'neon-stickman-duel' || !Array.isArray(data.frames) || !data.setup) throw new Error('bad file');
    watchReplay(data, 'screen-replays');
  }).catch(() => { $('rep-status').textContent = 'That file is not a Neon Stickman Duel replay.'; });
};

function saveReplay(data) {
  if (!data) { ui.toast('No replay to save yet'); return; }
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `stickman-replay-${data.date.slice(0, 16).replace(/[:T]/g, '-')}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
function watchReplay(data, back) {
  if (!data) return;
  if (game.role === 'host' || game.role === 'client') net.leave(true);
  replayBack = back === 'screen-end' ? 'screen-replays' : back;
  ui.show(null);
  game.startReplay(data);
  $('rp-len').textContent = fmt(game.replayLength);
  $('rp-seek').max = game.replayLength;
  $('rp-cam').textContent = game.replay.follow ? '🎥 Free camera' : '🎥 Follow player';
  $('rp-cam').style.display = game.localFighter ? '' : 'none';
  setSpeed(1);
}
function exitReplay() {
  game.quitToMenu();
  ui.show(replayBack);
}
function setSpeed(v) {
  if (!game.replay) return;
  game.replay.speed = v;
  document.querySelectorAll('#rp-speed button').forEach((b) => b.classList.toggle('selected', Number(b.dataset.value) === v));
}
document.querySelectorAll('#rp-speed button').forEach((b) => (b.onclick = () => setSpeed(Number(b.dataset.value))));
$('rp-play').onclick = () => {
  const R = game.replay;
  if (!R) return;
  if (R.paused && R.t >= game.replayLength) game.seekReplay(0);
  R.paused = !R.paused;
};
$('rp-seek').oninput = (e) => game.seekReplay(Number(e.target.value));
$('rp-cam').onclick = () => {
  const R = game.replay;
  R.follow = !R.follow;
  $('rp-cam').textContent = R.follow ? '🎥 Free camera' : '🎥 Follow player';
};
$('rp-save').onclick = () => saveReplay(game.replay?.data);
$('rp-exit').onclick = exitReplay;
window.addEventListener('keydown', (e) => {
  if (game.role !== 'replay' || !game.replay) return;
  if (e.code === 'Space') { e.preventDefault(); $('rp-play').click(); }
  if (e.code === 'ArrowLeft') game.seekReplay(game.replay.t - 5);
  if (e.code === 'ArrowRight') game.seekReplay(game.replay.t + 5);
  if (e.code === 'Escape') exitReplay();
  const sp = { Digit1: 0.25, Digit2: 0.5, Digit3: 1, Digit4: 2 }[e.code];
  if (sp) setSpeed(sp);
});
// drag the mouse to turn the free / spectator camera
window.addEventListener('mousemove', (e) => {
  if (!(e.buttons & 1) || e.target !== game.renderer.domElement) return;
  if (game.role === 'replay' || (!game.localFighter && game.phase !== 'menu')) {
    game.specYaw -= e.movementX * 0.006;
    game.specPitch = Math.min(1.2, Math.max(0.05, game.specPitch + e.movementY * 0.004));
  }
});
window.addEventListener('wheel', (e) => {
  if (game.role === 'replay' || (!game.localFighter && game.phase !== 'menu')) game.specDist = Math.min(30, Math.max(4, game.specDist + e.deltaY * 0.01));
});

// ================================================================ GO!
ui.show('screen-main');
let last = performance.now();
function frame(now) {
  const dt = (now - last) / 1000;
  last = now;
  game.update(dt);
  if (touch && game.phase !== 'menu') touch.update(game);
  if (game.replay) {
    $('rp-time').textContent = fmt(game.replay.t);
    if (document.activeElement !== $('rp-seek')) $('rp-seek').value = game.replay.t;
    $('rp-play').textContent = game.replay.paused ? '▶' : '⏸';
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Handy for experimenting in the browser console: type  game  to inspect it.
window.game = game;
