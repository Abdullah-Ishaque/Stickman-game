// =============================================================================
// main.js — the entry point. Creates the game, wires up every menu button
// and runs the animation loop.
//
// File map (read them in this order if you're learning):
//   config.js  – all balance numbers
//   arena.js   – 3D world (platform, pillars, lights, glow)
//   input.js   – keyboard & mouse -> "input object"
//   fighter.js – the stickman: body, state machine, animations
//   combat.js  – sword hit detection, damage, block, parry
//   magic.js   – the 4 magic powers
//   effects.js – particles, sword trails, lightning bolts, event playback
//   ai.js      – computer opponents
//   game.js    – rounds, the main update, camera, online snapshots
//   net.js     – online play with friends (PeerJS)
//   ui.js      – menus and HUD
//   audio.js   – synthesized sound effects
// =============================================================================
import { Game } from './game.js';
import { UI } from './ui.js';
import { Net } from './net.js';
import { audio } from './audio.js';
import { restore as restoreMixamo } from './mixamo.js';
import { setupMixamoUI } from './mixamoUI.js';
import { TouchControls, IS_TOUCH } from './touch.js';

const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- create everything
const game = new Game($('game'));
const ui = new UI();
const net = new Net(game);
game.ui = ui;
game.net = net;
restoreMixamo();            // bring back Mixamo animations loaded on an earlier visit

// ---------------------------------------------------------------- phones & tablets
// (add ?touch=1 to the address to try the touch controls on a computer)
const useTouch = IS_TOUCH || new URLSearchParams(location.search).has('touch');
let touch = null;
if (useTouch) {
  document.body.classList.add('touch');
  game.input.touchMode = true;
  touch = new TouchControls(game.input, () => pauseTouch());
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
function pauseTouch() {
  if (game.phase === 'menu' || game.phase === 'matchEnd') return;
  game.paused = true;
  $('pause-note').textContent = game.role === 'offline' ? 'Game paused' : 'Online match — the fight continues!';
  ui.show('screen-pause');
}
setupMixamoUI(game, ui);

// Remember the player's choices between visits
const settings = {
  mode: 'duel',
  difficulty: 'normal',
  spell: localStorage.getItem('stick.spell') || 'fireball',
  theme: localStorage.getItem('stick.theme') || 'fire',     // super move / finisher theme
  name: localStorage.getItem('stick.name') || 'Player',
};
const save = () => {
  localStorage.setItem('stick.spell', settings.spell);
  localStorage.setItem('stick.theme', settings.theme);
  localStorage.setItem('stick.name', settings.name);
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

// ================================================================ MAIN MENU
$('btn-play').onclick = () => {
  ui.buildSpellPicker($('setup-spells'), settings.spell, (k) => { settings.spell = k; save(); });
  ui.show('screen-setup');
};
$('btn-online').onclick = () => {
  $('online-name').value = settings.name;
  ui.buildSpellPicker($('online-spells'), settings.spell, (k) => { settings.spell = k; save(); });
  $('online-status').textContent = '';
  ui.show('screen-online');
};
$('btn-help').onclick = () => ui.show('screen-help');
$('btn-fullscreen').onclick = () => enterFullscreen();
$('help-back').onclick = () => ui.show(game.phase === 'menu' ? 'screen-main' : 'screen-pause');
$('volume').oninput = (e) => audio.setVolume(Number(e.target.value));

// Settings toggles (remembered between visits)
$('set-cinematics').checked = game.settings.cinematics;
$('set-slowmo').checked = game.settings.slowmo;
$('set-cinematics').onchange = (e) => { game.settings.cinematics = e.target.checked; game.saveSettings(); };
$('set-slowmo').onchange = (e) => { game.settings.slowmo = e.target.checked; game.saveSettings(); };
$('set-graphics').value = game.settings.graphics;
$('set-graphics').onchange = (e) => { game.settings.graphics = e.target.value; game.setQuality(e.target.value); game.saveSettings(); };

// ================================================================ VS COMPUTER
choiceGroup('setup-mode', settings.mode, (v) => (settings.mode = v));
choiceGroup('setup-diff', settings.difficulty, (v) => (settings.difficulty = v));
$('setup-back').onclick = () => ui.show('screen-main');
$('setup-start').onclick = startOffline;

function startOffline() {
  if (useTouch) { enterFullscreen(); touch.reset(); }
  const setup = game.buildSetup({
    mode: settings.mode,
    difficulty: settings.difficulty,
    humans: [{ pid: 'me', name: 'You', team: 'blue', spell: settings.spell, theme: settings.theme }],
  });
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

$('online-host').onclick = () => { net.leave(true); net.host(readName(), settings.spell, settings.theme); };
$('online-join').onclick = () => { net.leave(true); net.join($('online-code').value, readName(), settings.spell, settings.theme); };
$('online-code').onkeydown = (e) => { if (e.key === 'Enter') $('online-join').click(); };
$('online-back').onclick = () => { net.leave(); ui.show('screen-main'); };

function showLobby() {
  ui.show('screen-lobby');
  const me = net.lobby?.players.find((p) => p.pid === net.myPid);
  ui.buildSpellPicker($('lobby-spells'), me?.spell ?? settings.spell, (k) => {
    settings.spell = k; save();
    net.setPref({ spell: k });
  });
  ui.renderLobby(net);
}
ui.showLobby = showLobby;

document.querySelectorAll('#lobby-mode button').forEach((b) => (b.onclick = () => net.setPref({ mode: b.dataset.value })));
document.querySelectorAll('#lobby-diff button').forEach((b) => (b.onclick = () => net.setPref({ difficulty: b.dataset.value })));
$('lobby-switch').onclick = () => {
  const me = net.lobby?.players.find((p) => p.pid === net.myPid);
  if (me) net.setPref({ team: me.team === 'blue' ? 'red' : 'blue' });
};
$('lobby-start').onclick = () => net.startMatch();
$('lobby-copy').onclick = () => {
  navigator.clipboard?.writeText(net.code);
  ui.toast('Room code copied!');
};
$('lobby-leave').onclick = () => { net.leave(); ui.show('screen-online'); };

// ================================================================ PAUSE (Esc)
// Pressing Esc releases the mouse; we show the pause menu when that happens.
let wasLocked = false;
document.addEventListener('pointerlockchange', () => {
  const locked = game.input.isLocked();
  const inMatch = game.phase !== 'menu' && game.phase !== 'matchEnd';
  if (locked) {
    game.paused = false;
    if ($('screen-pause').classList.contains('visible')) ui.show(null);
  } else if (wasLocked && inMatch) {
    game.paused = true;  // offline: the game freezes. Online: it keeps running!
    $('pause-note').textContent = game.role === 'offline' ? 'Game paused' : 'Online match — the fight continues!';
    ui.show('screen-pause');
  }
  wasLocked = locked;
});
$('pause-resume').onclick = () => { ui.show(null); game.paused = false; game.input.lockPointer(); };
$('pause-help').onclick = () => ui.show('screen-help');
$('pause-quit').onclick = () => leaveMatch();

function leaveMatch() {
  if (game.role !== 'offline') net.leave(true);
  game.quitToMenu();
  ui.show('screen-main');
}

// ================================================================ MATCH END
ui.onMatchEnd = (won, wins, team) => {
  document.exitPointerLock?.();
  $('end-title').textContent = won ? 'VICTORY' : 'DEFEAT';
  $('end-title').className = won ? 'win' : 'lose';
  const other = team === 'blue' ? 'red' : 'blue';
  $('end-score').textContent = `${wins[team]} – ${wins[other]}`;
  audio.play(won ? 'victory' : 'defeat');
  // Button labels depend on how we play
  $('end-again').style.display = game.role === 'client' ? 'none' : '';
  $('end-again').textContent = game.role === 'host' ? 'Back to Lobby' : 'Rematch';
  $('end-wait').style.display = game.role === 'client' ? '' : 'none';
  ui.show('screen-end');
};
$('end-again').onclick = () => {
  if (game.role === 'host') { net.backToLobby(); game.returnToLobby(); }
  else startOffline();
};
$('end-menu').onclick = () => leaveMatch();

// ================================================================ GO!
ui.show('screen-main');
let last = performance.now();
function frame(now) {
  const dt = (now - last) / 1000;
  last = now;
  game.update(dt);
  if (touch && game.phase !== 'menu') touch.update(game);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Handy for experimenting in the browser console: type  game  to inspect it.
window.game = game;
