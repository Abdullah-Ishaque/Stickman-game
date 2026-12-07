// =============================================================================
// config.js — EVERY balance number lives here.
// Want faster fights, stronger fireballs or a meaner AI? Change a number below
// and refresh the page. Nothing else needs to be touched.
// Time is always in SECONDS, distance in METERS, angles in DEGREES.
// =============================================================================

export const CONFIG = {
  // ---------------------------------------------------------------- fighter stats
  MAX_HP: 100,
  MAX_STAMINA: 100,
  MAX_MANA: 100,
  STAMINA_REGEN: 25,        // stamina per second
  STAMINA_REGEN_DELAY: 0.8, // seconds without using stamina before it refills
  MANA_REGEN: 5,            // mana per second

  // ---------------------------------------------------------------- movement
  WALK_SPEED: 4.2,
  SPRINT_SPEED: 7.0,
  SPRINT_STAMINA_PER_SEC: 12,
  BLOCK_MOVE_FACTOR: 0.4,   // move at 40% speed while blocking
  TURN_SPEED: 14,           // how fast fighters rotate to face their target
  BODY_RADIUS: 0.4,         // used to push fighters apart and out of pillars

  // ---------------------------------------------------------------- hit capsule
  // The body is a "capsule": a line from CAPSULE_BOTTOM to CAPSULE_TOP (heights
  // above the feet) with a radius. A sword hits if it gets close enough to it.
  CAPSULE_BOTTOM: 0.25,
  CAPSULE_TOP: 1.65,
  CAPSULE_RADIUS: 0.35,
  SWORD_RADIUS: 0.06,
  SWORD_LENGTH: 1.1,

  // ---------------------------------------------------------------- sword attacks
  // startup = wind-up, active = the only time the blade can hit, recovery = after.
  // knockback = meters the victim slides.
  // rootMotion = meters the ATTACKER steps forward during wind-up + swing.
  // hitStop = which HIT_STOPS entry this attack uses ("finisher" = combo ender).
  ATTACKS: {
    light1: { startup: 0.25, active: 0.12, recovery: 0.30, damage: 8,  stamina: 10, knockback: 0,   rootMotion: 0.3, hitReact: 0.30, hitStop: 'light' },
    light2: { startup: 0.20, active: 0.12, recovery: 0.30, damage: 9,  stamina: 10, knockback: 0,   rootMotion: 0.3, hitReact: 0.30, hitStop: 'light' },
    light3: { startup: 0.30, active: 0.15, recovery: 0.50, damage: 14, stamina: 15, knockback: 1.8, rootMotion: 0.4, hitReact: 0.45, hitStop: 'finisher', launches: true },
    heavy:  { startup: 0.60, active: 0.18, recovery: 0.70, damage: 22, stamina: 25, knockback: 1.0, rootMotion: 0.8, hitReact: 0.50, hitStop: 'heavy', staggers: true, brutal: true },
    // ---- SWORD TECHNIQUES (pick one by holding a direction while you click)
    // W + click: Lunge Thrust — a long-reach gap closer
    thrust: { name: 'Lunge Thrust',     startup: 0.22, active: 0.12, recovery: 0.40, damage: 11, stamina: 14, knockback: 0.8, rootMotion: 1.6, hitReact: 0.35, hitStop: 'light', aiRange: 3.2 },
    // S + click: Rising Slash — an upward launcher
    rising: { name: 'Rising Slash',     startup: 0.28, active: 0.14, recovery: 0.55, damage: 12, stamina: 16, knockback: 0,   rootMotion: 0.3, hitReact: 0.40, hitStop: 'heavy', launcher: true },
    // A/D + click: Whirlwind — a full 360° spin that hits all around you
    spin:   { name: 'Whirlwind',        startup: 0.28, active: 0.26, recovery: 0.45, damage: 10, stamina: 18, knockback: 1.2, rootMotion: 0.2, hitReact: 0.35, hitStop: 'light' },
    // Sprint + click: Dash Slash — run-through attack
    dash:   { name: 'Dash Slash',       startup: 0.15, active: 0.15, recovery: 0.40, damage: 12, stamina: 15, knockback: 1.0, rootMotion: 2.4, hitReact: 0.35, hitStop: 'light', aiRange: 4.5 },
    // Light, light, HEAVY: Crescent Cleave — a huge overhead combo ender
    // ---- KICKS (E key). limb = which body part hits instead of the sword
    // E: Push Kick — breaks guards (blocking it costs 2.5x stamina)
    kick:    { name: 'Push Kick',   startup: 0.20, active: 0.10, recovery: 0.35, damage: 7,  stamina: 12, knockback: 1.6, rootMotion: 0.3, hitReact: 0.35, hitStop: 'light', limb: 'rFoot', guardBreak: 2.5, aiRange: 1.6 },
    // S + E: Leg Sweep — low, can't be blocked or parried, knocks down
    sweep:   { name: 'Leg Sweep',   startup: 0.26, active: 0.18, recovery: 0.45, damage: 8,  stamina: 14, knockback: 0,   rootMotion: 0.2, hitReact: 0.40, hitStop: 'heavy', limb: 'rFoot', launches: true, unblockable: true, aiRange: 1.6 },
    // W + E (or sprinting): Flying Kick — leap forward feet first
    flykick: { name: 'Flying Kick', startup: 0.30, active: 0.15, recovery: 0.45, damage: 13, stamina: 18, knockback: 0,   rootMotion: 2.6, hitReact: 0.40, hitStop: 'heavy', limb: 'rFoot', launches: true, aiRange: 4.2 },
    cleave: { name: 'Crescent Cleave',  startup: 0.45, active: 0.14, recovery: 0.60, damage: 18, stamina: 20, knockback: 0,   rootMotion: 0.5, hitReact: 0.50, hitStop: 'finisher', launches: true, brutal: true, hitType: 'overhead' },

    // ================= WEAPON MOVESETS (own: true = tuned for that weapon, not scaled again)
    // hitType picks the victim's reaction: overhead / thrust / low / spin (else: where the blade lands)
    // hits: n = multi-hit (the hitbox re-arms n times)   blade: 'left' | 'both' = the off-hand dagger hits
    // armor: can't be interrupted, even while winding up   launcher: knocks the victim into the AIR (juggle)
    // ---- Greatsword: slow, crushing, armored
    gs_1:     { own: true, name: 'Rending Cut',    startup: 0.42, active: 0.16, recovery: 0.50, damage: 14, stamina: 16, knockback: 0.6, rootMotion: 0.5, hitReact: 0.42, hitStop: 'heavy', armor: true },
    gs_2:     { own: true, name: 'Backhand Sweep', startup: 0.36, active: 0.18, recovery: 0.50, damage: 15, stamina: 16, knockback: 1.3, rootMotion: 0.4, hitReact: 0.42, hitStop: 'heavy', armor: true, hitType: 'spin' },
    gs_3:     { own: true, name: 'Skull Splitter', startup: 0.50, active: 0.16, recovery: 0.70, damage: 22, stamina: 22, knockback: 0,   rootMotion: 0.6, hitReact: 0.50, hitStop: 'finisher', armor: true, launches: true, brutal: true, hitType: 'overhead' },
    gs_smash: { own: true, name: 'Earthbreaker',   startup: 0.80, active: 0.18, recovery: 0.85, damage: 30, stamina: 32, knockback: 1.2, rootMotion: 0.8, hitReact: 0.55, hitStop: 'finisher', armor: true, staggers: true, brutal: true, hitType: 'overhead', shock: true },
    gs_spin:  { own: true, name: 'Cyclone',        startup: 0.40, active: 0.50, recovery: 0.60, damage: 12, stamina: 22, knockback: 1.5, rootMotion: 0.3, hitReact: 0.40, hitStop: 'heavy', armor: true, hits: 2, hitType: 'spin' },
    // ---- Spear: long reach, pokes and sweeps
    sp_jab1:  { own: true, name: 'Quick Jab',      startup: 0.18, active: 0.10, recovery: 0.25, damage: 7,  stamina: 8,  knockback: 0.2, rootMotion: 0.35, hitReact: 0.30, hitStop: 'light', hitType: 'thrust', aiRange: 3.0 },
    sp_jab2:  { own: true, name: 'Twin Jab',       startup: 0.16, active: 0.10, recovery: 0.28, damage: 8,  stamina: 8,  knockback: 0.3, rootMotion: 0.35, hitReact: 0.30, hitStop: 'light', hitType: 'thrust', aiRange: 3.0 },
    sp_sweep: { own: true, name: 'Low Sweep',      startup: 0.30, active: 0.18, recovery: 0.50, damage: 11, stamina: 15, knockback: 0,   rootMotion: 0.3, hitReact: 0.45, hitStop: 'heavy', launches: true, hitType: 'low', aiRange: 2.9 },
    sp_heavy: { own: true, name: 'Impaler',        startup: 0.55, active: 0.14, recovery: 0.65, damage: 20, stamina: 24, knockback: 1.6, rootMotion: 1.4, hitReact: 0.50, hitStop: 'heavy', staggers: true, brutal: true, hitType: 'thrust', aiRange: 3.4 },
    sp_lunge: { own: true, name: 'Dragon Lunge',   startup: 0.26, active: 0.12, recovery: 0.42, damage: 12, stamina: 15, knockback: 1.0, rootMotion: 2.2, hitReact: 0.35, hitStop: 'light', hitType: 'thrust', aiRange: 4.3, poseAs: 'thrust' },
    sp_vault: { own: true, name: 'Pole Vault Kick', startup: 0.32, active: 0.16, recovery: 0.50, damage: 11, stamina: 18, knockback: 0,  rootMotion: 2.0, hitReact: 0.40, hitStop: 'heavy', limb: 'rFoot', launcher: true, aiRange: 3.6 },
    sp_twirl: { own: true, name: 'Whirling Staff', startup: 0.26, active: 0.34, recovery: 0.45, damage: 9,  stamina: 18, knockback: 1.4, rootMotion: 0.2, hitReact: 0.35, hitStop: 'light', hits: 2, hitType: 'spin' },
    // ---- Twin Daggers: a 5-hit combo with both hands
    dg_1:     { own: true, name: 'Dagger Slash',   startup: 0.14, active: 0.08, recovery: 0.18, damage: 5, stamina: 5,  knockback: 0,   rootMotion: 0.25, hitReact: 0.25, hitStop: 'light', poseAs: 'light1' },
    dg_2:     { own: true, name: 'Off-hand Stab',  startup: 0.12, active: 0.08, recovery: 0.18, damage: 5, stamina: 5,  knockback: 0,   rootMotion: 0.25, hitReact: 0.25, hitStop: 'light', blade: 'left', hitType: 'thrust' },
    dg_3:     { own: true, name: 'Rising Cut',     startup: 0.14, active: 0.09, recovery: 0.20, damage: 6, stamina: 6,  knockback: 0,   rootMotion: 0.25, hitReact: 0.25, hitStop: 'light', poseAs: 'rising' },
    dg_4:     { own: true, name: 'Off-hand Hook',  startup: 0.12, active: 0.09, recovery: 0.20, damage: 6, stamina: 6,  knockback: 0,   rootMotion: 0.25, hitReact: 0.28, hitStop: 'light', blade: 'left', hitType: 'spin' },
    dg_5:     { own: true, name: 'Twin Fang',      startup: 0.20, active: 0.12, recovery: 0.40, damage: 9, stamina: 9,  knockback: 0,   rootMotion: 0.5, hitReact: 0.40, hitStop: 'finisher', blade: 'both', launches: true, hitType: 'thrust' },
    dg_backflip: { own: true, name: 'Backflip Slash', startup: 0.14, active: 0.16, recovery: 0.40, damage: 8, stamina: 14, knockback: 0, rootMotion: -2.4, hitReact: 0.40, hitStop: 'heavy', launcher: true },
    dg_flurry:   { own: true, name: 'Thousand Cuts',  startup: 0.30, active: 0.40, recovery: 0.45, damage: 4, stamina: 20, knockback: 0, rootMotion: 0.6, hitReact: 0.30, hitStop: 'light', blade: 'both', hits: 4 },
    // ---- Katana
    kt_iai:   { own: true, name: 'Iaido Quick-Draw', startup: 0.50, active: 0.08, recovery: 0.55, damage: 24, stamina: 24, knockback: 1.0, rootMotion: 2.6, hitReact: 0.50, hitStop: 'finisher', staggers: true, brutal: true, hitType: 'spin', iai: true, aiRange: 4.0 },
    kt_cross: { own: true, name: 'Cross Slash',    startup: 0.26, active: 0.24, recovery: 0.50, damage: 8,  stamina: 15, knockback: 1.8, rootMotion: 0.4, hitReact: 0.40, hitStop: 'heavy', hits: 2 },
    // ================= CONTEXT MOVES (any weapon)
    riposte:  { own: true, name: 'Riposte',        startup: 0.08, active: 0.12, recovery: 0.40, damage: 14, stamina: 0,  knockback: 1.2, rootMotion: 0.8, hitReact: 0.50, hitStop: 'heavy', staggers: true, hitType: 'thrust' },
    br_heel:  { own: true, name: 'Spinning Heel Kick', startup: 0.22, active: 0.16, recovery: 0.45, damage: 9, stamina: 12, knockback: 0, rootMotion: 0.3, hitReact: 0.40, hitStop: 'heavy', limb: 'rFoot', launcher: true },
    br_pierce:{ own: true, name: 'Piercing Finale', startup: 0.20, active: 0.12, recovery: 0.50, damage: 12, stamina: 14, knockback: 3.5, rootMotion: 1.0, hitReact: 0.45, hitStop: 'finisher', staggers: true, hitType: 'thrust', poseAs: 'thrust' },
    br_rise:  { own: true, name: 'Launcher',       startup: 0.22, active: 0.14, recovery: 0.50, damage: 10, stamina: 14, knockback: 0,   rootMotion: 0.3, hitReact: 0.40, hitStop: 'heavy', launcher: true, poseAs: 'rising' },
    down_stab:{ own: true, name: 'Downward Stab',  startup: 0.20, active: 0.12, recovery: 0.45, damage: 9,  stamina: 10, knockback: 0,   rootMotion: 0.3, hitReact: 0.30, hitStop: 'heavy', otg: true },
    jump_slash:{ own: true, name: 'Plunging Strike', startup: 0.12, active: 0.20, recovery: 0.35, damage: 12, stamina: 12, knockback: 0.8, rootMotion: 0.6, hitReact: 0.45, hitStop: 'heavy', hitType: 'overhead', slam: true },
    // Enchanted Blade only: a slash that launches a crescent wave (see BLADE_WAVE)
    blade_wave: { own: true, name: 'Blade Wave', startup: 0.16, active: 0.10, recovery: 0.32, damage: 0, stamina: 8, knockback: 0, rootMotion: 0.2, hitReact: 0.3, hitStop: 'light', wave: true, poseAs: 'light2' },
    air1:     { own: true, name: 'Air Slash',      startup: 0.10, active: 0.12, recovery: 0.22, damage: 6,  stamina: 6,  knockback: 0,   rootMotion: 0.4, hitReact: 0.3, hitStop: 'light', air: true, poseAs: 'light1' },
    air2:     { own: true, name: 'Air Slash 2',    startup: 0.10, active: 0.12, recovery: 0.22, damage: 6,  stamina: 6,  knockback: 0,   rootMotion: 0.4, hitReact: 0.3, hitStop: 'light', air: true, poseAs: 'light2' },
    air_slam: { own: true, name: 'Meteor Slam',    startup: 0.16, active: 0.14, recovery: 0.40, damage: 10, stamina: 10, knockback: 0,   rootMotion: 0.3, hitReact: 0.4, hitStop: 'finisher', air: true, slam: true, hitType: 'overhead', poseAs: 'cleave' },
  },
  // Which attack each weapon uses in each "slot" (slot = the button + direction).
  // combo = the chain of hits for repeated clicks.
  WEAPON_MOVES: {
    sword:      { moves: { heavy: 'kt_iai', light3: 'kt_cross' }, combo: ['light1', 'light2', 'kt_cross'] },
    greatsword: { moves: { light1: 'gs_1', light2: 'gs_2', light3: 'gs_3', heavy: 'gs_smash', spin: 'gs_spin' }, combo: ['gs_1', 'gs_2', 'gs_3'] },
    spear:      { moves: { light1: 'sp_jab1', light2: 'sp_jab2', light3: 'sp_sweep', heavy: 'sp_heavy', thrust: 'sp_lunge', rising: 'sp_vault', spin: 'sp_twirl' }, combo: ['sp_jab1', 'sp_jab2', 'sp_sweep'] },
    daggers:    { moves: { heavy: 'dg_flurry', rising: 'dg_backflip' }, combo: ['dg_1', 'dg_2', 'dg_3', 'dg_4', 'dg_5'] },
  },
  // CHARGED HEAVY: hold the attack button longer for a stronger heavy.
  // Level 3 can't be blocked and breaks guards.
  HEAVY_LEVELS: [0.25, 0.8, 1.5],          // seconds held for level 1 / 2 / 3
  HEAVY_LEVEL_MULT: [1, 1, 1.35, 1.8],     // damage per level (index = level)
  // AIR COMBOS: launchers knock the victim into the air; attacking them there
  // becomes air attacks (you leap after them). Each air hit keeps them up a bit less.
  AIR: { launch: 8.5, pop: 4.8, popDecay: 0.82, gravity: 22, slam: 20, slamDamage: 6, jump: 8, maxJuggle: 6 },
  RIPOSTE_WINDOW: 0.8,                     // after a parry, attack within this time = Riposte
  // ENCHANTED BLADE: coat your sword in your magic element
  ENCHANT: { mana: 30, time: 8, castTime: 0.5 },
  // BLADE WAVE: while enchanted, press Enchant again to fling a crescent slash.
  // It flies straight, passes THROUGH enemies (hits each once), carries your
  // element's on-hit effect, and costs a slice of the enchant time.
  BLADE_WAVE: { speed: 22, damage: 9, radius: 0.6, lifetime: 0.55, blockFactor: 0.35, enchantCost: 2, minEnchant: 1 },
  HEAVY_HOLD_TIME: 0.25,    // hold left mouse longer than this -> heavy attack on release (see HEAVY_LEVELS)
  INPUT_BUFFER: 0.3,        // a button pressed slightly too early is remembered this long
  HIT_STOP: 0.06,           // default freeze on a hit ("impact" feel)
  HIT_STOPS: { light: 0.05, heavy: 0.08, finisher: 0.12 }, // per attack weight
  CAMERA_SHAKE_HIT: 0.12,
  CAMERA_SHAKE_HEAVY: 0.25,

  // ---------------------------------------------------------------- defense
  BLOCK_ANGLE: 120,               // you can block hits that come from this cone in front
  BLOCK_DAMAGE_FACTOR: 0.2,       // blocked sword hits do 20% damage
  BLOCK_STAMINA_FACTOR: 1.5,      // and cost stamina = full damage x 1.5
  GUARD_BREAK_STUN: 1.2,
  PARRY_WINDOW: 0.15,             // parry is active this long after pressing block
  PARRY_STUN: 1.5,                // the ATTACKER is stunned this long after being parried
  PARRY_PUNISH_MULT: 1.5,         // next hit on a parried (stunned) enemy does x1.5
  PARRY_WHIFF_LOCKOUT: 0.4,       // tapping block and missing the parry = can't block this long
  PARRY_SLOWMO_TIME: 0.1,         // game-time length of the slow motion after a parry
  PARRY_SLOWMO_SCALE: 0.25,       // 0.25 = time runs at quarter speed during it
  DODGE_STAMINA: 20,
  DODGE_DISTANCE: 4,
  DODGE_TIME: 0.42,
  DODGE_IFRAMES: 0.25,            // invincible for the first 0.25 s of the roll
  HIT_REACT_TIME: 0.3,
  KNOCKBACK_FRICTION: 7,          // how quickly knockback slides slow down

  // ---------------------------------------------------------------- magic
  // Every spell is THROWN: castTime = charging (anticipation, can't block),
  // then the spell is released, then castRecovery (follow-through).
  // You can't block while casting. Parrying any thrown spell sends it back!
  FREEZE_IMMUNITY: 3,        // seconds you can't be frozen again after thawing
  // Knocked down: AIR (launched + falling) -> GROUND (lying, with a bounce) -> GET UP.
  // You are INVINCIBLE while getting up.
  KNOCKDOWN: { air: 0.45, ground: 0.8, getUp: 0.6 },
  KNOCKDOWN_TIME: 0.45 + 0.8 + 0.6,
  STAGGER_TIME: 0.6,         // heavy hits make you stumble back…
  STAGGER_DISTANCE: 1.0,     // …this many meters
  BLOCK_SLIDE: 0.3,          // defender slides back when blocking a hit
  // GRAB & THROW (G key): unblockable. Reach in, lift the enemy overhead, slam them.
  THROW: { range: 1.5, startup: 0.15, whiff: 0.55, duration: 1.05, slam: 0.62, damage: 15, stamina: 10 },
  // BLADE CLASH: two swords meeting mid-swing bounce both fighters back
  CLASH: { push: 0.7, recoil: 0.35 },
  // WALL SLAM: knocked into a pillar or the arena edge fast enough = extra hurt
  WALL_SLAM: { speed: 7, damage: 5, stun: 0.7 },
  // TAUNT (X key): show off — fills your super meter (if nobody hits you first!)
  TAUNT: { time: 1.6, meter: 15 },
  COMBO_GAP: 1.1,            // hits closer together than this count as one combo
  SPELLS: {
    fireball: {
      name: 'Fireball', icon: '🔥', mana: 28, cooldown: 3,
      superName: 'Inferno Rush', finisherName: 'Burned to Ash',   // V super & finisher for this power
      castTime: 0.4, castRecovery: 0.25, color: 0xff7722, particle: 'fire',
      speed: 22, damage: 13, radius: 0.35, lifetime: 2.5,
      explosionRadius: 1.6, splashDamage: 4,      // small blast around the impact point
      burnDps: 2.5, burnTime: 3, blockFactor: 0.5,
      desc: 'Hurl a blazing fireball. 13 dmg + burn and a small explosion.',
    },
    ice: {
      name: 'Frost Blades', icon: '❄️', mana: 35, cooldown: 10,
      superName: 'Glacial Requiem', finisherName: 'Shattered',   // V super & finisher for this power
      castTime: 0.55, castRecovery: 0.3, color: 0x88ddff, particle: 'ice',
      count: 5,                 // ice swords summoned behind you
      stagger: 0.09,            // seconds between each launch
      speed: 26, damage: 4, radius: 0.25, lifetime: 2.0,
      homing: 1.6,              // how strongly the blades curve toward the target (radians/s)
      blockFactor: 0.4,
      chillSlow: 0.2, chillTime: 3, hitsToFreeze: 3, freezeTime: 0.8,
      desc: 'Summon 5 ice swords and fire them in a volley. Hits chill; 3 hits freeze.',
    },
    lightning: {
      name: 'Thunder Bolt', icon: '⚡', mana: 30, cooldown: 5,
      superName: 'Wrath of Thunder', finisherName: 'Stormbound',   // V super & finisher for this power
      castTime: 0.5, castRecovery: 0.3, color: 0xaabbff, particle: 'electric',
      speed: 48, damage: 16, radius: 0.3, lifetime: 0.8,
      stun: 0.7,
      chainRange: 5, chainDamage: 8, chainStun: 0.3, // jumps to ONE more enemy nearby
      blockFactor: 0.5,
      desc: 'Throw a crackling spear of lightning. Stuns, and chains to a 2nd enemy.',
    },
    earth: {
      name: 'Stone Spikes', icon: '🪨', mana: 30, cooldown: 7,
      superName: 'Titan Breaker', finisherName: 'Entombed',   // V super & finisher for this power
      castTime: 0.45, castRecovery: 0.35, color: 0xc8a060, particle: 'dust',
      speed: 15, damage: 15, radius: 0.6, lifetime: 1.2, spikeEvery: 0.55, blockFactor: 0.5,
      desc: 'Slam the ground: rock spikes race along the floor and launch the target.',
    },
    shadow: {
      name: 'Shadow Step', icon: '🌑', mana: 20, cooldown: 4.5,
      superName: 'Eclipse', finisherName: 'Swallowed by Shadow',   // V super & finisher for this power
      castTime: 0.25, castRecovery: 0.1, color: 0x9955ff, particle: 'shadow',
      range: 12, behind: 1.3,
      backstab: 1.6, backstabTime: 1.2,   // your next sword hit from behind does x1.6
      disorient: 0.6,                     // the target loses track of you: can't turn this long
      desc: 'Vanish behind your target with a free slash. They lose track of you, and your next hit from behind is a BACKSTAB (x1.6).',
    },
    heal: {
      name: 'Healing Light', icon: '💚', mana: 40, cooldown: 12,
      superName: 'Divine Judgment', finisherName: 'Purified',   // V super & finisher for this power
      castTime: 0.5, castRecovery: 0.3, color: 0x66ff99, particle: 'heal',
      amount: 23, time: 2.5, allyRange: 5, allyFactor: 0.5,
      desc: 'Heal 23 HP over 2.5 s, remove burn & chill, and heal nearby allies.',
    },
    gravity: {
      name: 'Gravity Well', icon: '🌀', mana: 30, cooldown: 7,
      superName: 'Event Horizon', finisherName: 'Singularity',   // V super & finisher for this power
      castTime: 0.45, castRecovery: 0.3, color: 0xaa44ff, particle: 'gravity',
      speed: 11, radius: 0.4, lifetime: 0.9, wellTime: 2.2, wellRadius: 4.5, pull: 6, dps: 9, implode: 17, blockFactor: 1,
      desc: 'Throw a dark orb that becomes a black hole: pulls enemies in, then implodes.',
    },
    shield: {
      name: 'Arcane Barrier', icon: '🛡️', mana: 32, cooldown: 14,
      superName: 'Arcane Overload', finisherName: 'Arcane Prison',   // V super & finisher for this power
      castTime: 0.3, castRecovery: 0.25, color: 0x66ccff, particle: 'arcane',
      absorb: 18, duration: 5,
      desc: 'A magic bubble that absorbs the next 18 damage (lasts 5 s).',
    },
    wind: {
      name: 'Wind Blast', icon: '🌪️', mana: 20, cooldown: 4,
      superName: 'Tempest Fury', finisherName: 'Gone with the Wind',   // V super & finisher for this power
      castTime: 0.3, castRecovery: 0.3, color: 0x66ffcc, particle: 'wind',
      range: 7, angle: 80, knockbackDistance: 3.5, damage: 15,
      desc: 'A sweeping gust: 15 dmg, knocks enemies flat and pushes them away. Deflects projectiles.',
    },
  },

  // ---------------------------------------------------------------- animation
  ANIM: {
    BLEND: 0.1,              // default crossfade time between clips (0.08 – 0.15 s)
    BLEND_FAST: 0.08,        // into attacks / hit reactions
    BLEND_SLOW: 0.15,        // back to stance
    CHAIN_DELAY: 0.03,       // hips -> chest -> arm -> sword: each link moves 0.03 s later ("whip")
    BREATH_DEG: 2,           // chest moves ±2°…
    BREATH_HZ: 0.4,          // …0.4 times per second
    TWIRL_AFTER: 4,          // idle this long -> twirl the sword
    STEP_DISTANCE: 0.3,      // a planted foot takes a step when it's this far from where it wants to be
    STEP_TIME: 0.2,          // seconds per step (shorter when moving fast)
    STEP_HEIGHT: 0.12,       // how high the foot lifts while stepping
    FLINCH_TIME: 0.25,       // additive flinch when hit without being interrupted
  },

  // ---------------------------------------------------------------- super move
  SUPER: {
    MAX: 100,
    GAIN_DEALT: 0.9,         // meter gained per point of damage you deal
    GAIN_TAKEN: 0.6,         // …and per point you take
    OPENER: { startup: 0.25, active: 0.15, recovery: 0.45, rootMotion: 1.2 }, // the first hit must connect
    HITS: [                  // time (game seconds into the super) + damage. Total = 35
      { t: 0.25, damage: 7 }, { t: 0.5, damage: 7 }, { t: 0.8, damage: 8 }, { t: 1.2, damage: 13, burst: true },
    ],
    DURATION: 1.7,
    // Every magic power has its OWN super choreography. hits = when each of the
    // 4 blows lands (game seconds); the damage per blow comes from HITS above.
    MOVES: {
      fireball:  { hits: [0.30, 0.60, 0.90, 1.35], duration: 1.75 }, // 3 fireball palm strikes -> inferno pillar
      ice:       { hits: [0.35, 0.65, 0.95, 1.40], duration: 1.75 }, // ice blades rain down -> frozen -> shattering thrust
      lightning: { hits: [0.30, 0.55, 0.80, 1.30], duration: 1.70 }, // sword to the sky: 3 bolts -> thrown thunder spear
      wind:      { hits: [0.30, 0.55, 0.80, 1.30], duration: 1.70 }, // tornado lifts them, wind blades cut -> downward gust
      earth:     { hits: [0.35, 0.70, 1.00, 1.35], duration: 1.75 }, // stomp spikes launch them -> leaping ground pound
      shadow:    { hits: [0.30, 0.55, 0.80, 1.20], duration: 1.60 }, // teleport slashes from 4 sides
      heal:      { hits: [0.35, 0.60, 0.85, 1.30], duration: 1.70 }, // float: 3 light lances -> judgment beam (heals you)
      gravity:   { hits: [0.30, 0.55, 0.80, 1.30], duration: 1.70 }, // lift & slam them with gravity -> black hole crush
      shield:    { hits: [0.35, 0.60, 0.85, 1.30], duration: 1.70 }, // 3 arcane orbs fire -> arcane dome blast (shields you)
    },
    SLOWMO: 0.3,             // game speed during the cinematic (if slow-motion is on)
  },

  // ---------------------------------------------------------------- brutal strike
  // A HEAVY attack that lands on a parried (stunned) enemy.
  BRUTAL: { MULT: 1.8, SLOWMO_TIME: 0.5, SLOWMO_SCALE: 0.25, XRAY_TIME: 0.7 },

  // ---------------------------------------------------------------- finishers
  FINISHER: {
    WINDOW: 4,               // "FINISH THEM" lasts this long
    RANGE: 3,                // must be this close
    INPUT_TIME: 1.5,         // the button sequence must be typed within this time
    DURATION: 3.4,           // length of the finisher cinematic
    AI_CHANCE: { easy: 0.3, normal: 0.6, hard: 0.9, nightmare: 1 },
  },

  // ---------------------------------------------------------------- camera director
  // Shots are described relative to a FOCUS (a fighter or the midpoint):
  //   angle = degrees around the focus (0 = in front of the attacker, looking at its face)
  //   dist / height = where the camera sits, fov = zoom. from -> to animates the shot.
  CAMERA: {
    DAMPING: 7,              // how fast the camera glides to its target (all modes)
    INTRO: { duration: 3.0, dist: 7, height: 2.4, fov: 50, turn: 140 },
    VICTORY: { dist: 2.8, height: 1.7, fov: 38, orbit: 25 },
    BRUTAL: { duration: 0.9, dist: 2.3, height: 1.5, angle: 70, fov: 36 },
    SUPER: [
      { duration: 1.2, focus: 'attacker', angleFrom: 40, angleTo: 70, dist: 2.6, height: 1.5, fov: 42 },
      { duration: 1.6, focus: 'mid', angleFrom: 100, angleTo: 200, dist: 4.0, height: 2.0, fov: 48 },
      { duration: 1.6, focus: 'victim', angleFrom: -30, angleTo: -10, dist: 2.4, height: 1.2, fov: 36 },
      { duration: 1.4, focus: 'mid', angleFrom: 150, angleTo: 170, dist: 6, height: 3.2, fov: 55 },
    ],
    FINISHER: [
      { duration: 1.0, focus: 'victim', angleFrom: 20, angleTo: 40, dist: 2.4, height: 1.6, fov: 40 },
      { duration: 1.2, focus: 'mid', angleFrom: 90, angleTo: 130, dist: 4.2, height: 1.8, fov: 46 },
      { duration: 1.4, focus: 'victim', angleFrom: -60, angleTo: -100, dist: 3.5, height: 2.4, fov: 50 },
    ],
  },

  // ---------------------------------------------------------------- Mixamo
  MIXAMO: {
    FPS: 30,                 // how often a loaded animation is sampled when converting it
    IN_PLACE: true,          // remove the animation's own forward movement (the game moves you)
    // Extra twist for the sword hand so Mixamo "holding a sword" anims point the
    // blade forward (radians, Euler YXZ). Tweak if loaded swings hold it oddly.
    HAND_OFFSET: [0, 0, 0],
  },

  // ---------------------------------------------------------------- arena
  ARENA_RADIUS: 15,          // 30 m across
  PILLAR_RADIUS: 1.0,
  PILLAR_DISTANCE: 7.5,      // pillars sit this far from the center
  PILLAR_HEIGHT: 6,

  // ---------------------------------------------------------------- rounds
  ROUNDS_TO_WIN: 2,          // best of 3
  COUNTDOWN_TIME: 3.2,       // round intro: fighters draw & twirl their swords
  ROUND_END_TIME: 3,

  // ---------------------------------------------------------------- camera
  CAMERA_DISTANCE: 4.2,
  CAMERA_HEIGHT: 1.6,
  CAMERA_SHOULDER: 0.75,     // camera sits a bit to the right (over the shoulder)
  MOUSE_SENSITIVITY: 0.0025,

  // ---------------------------------------------------------------- AI
  AI_THINK_MIN: 0.2,         // AI makes a new decision every 0.2 - 0.4 s
  AI_THINK_MAX: 0.4,
  AI_ATTACK_RANGE: 2.1,
  AI_LOW_HP: 0.3,            // below 30% HP the AI plays defensively
  AI: {
    // chance to react to an enemy wind-up with each defense (checked in order:
    // parry first, then block, then dodge), and how slow it is to notice.
    // think = multiplier on AI_THINK_MIN/MAX (smaller = decides more often)
    easy:      { block: 0.20, parry: 0.05, dodge: 0.10, reaction: 0.35, aggression: 0.45, castChance: 0.35, think: 1.3 },
    normal:    { block: 0.45, parry: 0.20, dodge: 0.20, reaction: 0.22, aggression: 0.65, castChance: 0.55, think: 1 },
    hard:      { block: 0.65, parry: 0.45, dodge: 0.30, reaction: 0.12, aggression: 0.85, castChance: 0.75, think: 0.8 },
    nightmare: { block: 0.80, parry: 0.65, dodge: 0.40, reaction: 0.08, aggression: 0.95, castChance: 0.85, think: 0.6 },
  },

  // ---------------------------------------------------------------- combos
  // Long combos do less damage per hit so a single opening can't win a round.
  // Hit number `start` and later: damage x (1 - per x (hit - start + 1)), never below `min`.
  COMBO_SCALING: { start: 3, per: 0.1, min: 0.5 },
  // COUNTER HIT: hitting someone while they wind up their own attack
  COUNTER: { mult: 1.25, hitStop: 0.04 },
  // Hit-stop grows with damage (adapted from Smash Bros: (damage x 0.65 + 6) frames),
  // scaled down because 3D fighters use less freeze. Seconds = frames / 60 x SCALE.
  HIT_STOP_SCALE: 0.45, HIT_STOP_MAX: 0.3,
  VICTIM_SHAKE: 0.06,        // meters the victim vibrates during hit-stop

  // ---------------------------------------------------------------- weapons
  // Every attack's timings are multiplied by `speed` (bigger = slower),
  // damage by `damage`, stamina cost by `stamina`, knockback by `knockback`.
  // `length` = blade reach in meters. aiRange (for the AI) grows with reach.
  WEAPONS: {
    sword:      { name: 'Katana',       icon: '🗡️', speed: 1.0,  damage: 1.0,  stamina: 1.0, knockback: 1.0, length: 1.1,  desc: 'Balanced speed, reach and damage.' },
    greatsword: { name: 'Greatsword',   icon: '⚔️', speed: 1.3,  damage: 1.4,  stamina: 1.3, knockback: 1.5, length: 1.45, desc: 'Slow, huge damage and knockback. Hard to block.', guardBreak: 1.5 },
    spear:      { name: 'Spear',        icon: '🔱', speed: 1.08, damage: 0.92, stamina: 1.0, knockback: 1.2, length: 1.75, desc: 'Longest reach. Keep enemies at a distance.' },
    daggers:    { name: 'Twin Daggers', icon: '🔪', speed: 0.72, damage: 0.62, stamina: 0.7, knockback: 0.7, length: 0.6,  desc: 'Very fast, short reach. Built for long combos.' },
  },

  // ---------------------------------------------------------------- arenas & hazards
  ARENAS: {
    temple:  { name: 'Dusk Temple',   icon: '🏯', desc: 'Stone temple lit by fire. Pillars crack and fall after enough wall slams.' },
    ice:     { name: 'Frozen Cavern', icon: '🧊', desc: 'Slippery ice (you slide further) and falling icicles.' },
    rooftop: { name: 'Neon Rooftop',  icon: '🌃', desc: 'Rainy city roof with NO walls: knock enemies off the edge for a ring-out!' },
    forge:   { name: 'Magma Forge',   icon: '🌋', desc: 'Lava vents glow, then erupt and launch anyone standing on them.' },
  },
  HAZARDS: {
    PILLAR_HP: 3,                      // wall slams before a pillar collapses
    ICE_FRICTION: 0.45,                // knockback friction multiplier on ice
    ICICLE: { every: [3, 6], warn: 1.1, radius: 1.3, damage: 9 },
    VENT: { every: [3.5, 6.5], warn: 1.2, radius: 1.6, damage: 10, count: 5 },
    RINGOUT_SPEED: 4.5,                // knocked into the open edge faster than this = ring-out
  },

  // ---------------------------------------------------------------- arcade ladder
  // Six fights. The last one is a boss with two magic powers and more HP.
  ARCADE: [
    { difficulty: 'easy',      arena: 'temple' },
    { difficulty: 'normal',    arena: 'ice' },
    { difficulty: 'normal',    arena: 'forge' },
    { difficulty: 'hard',      arena: 'rooftop' },
    { difficulty: 'hard',      arena: 'ice' },
    { difficulty: 'nightmare', arena: 'forge', boss: true },
  ],
  BOSS: { name: 'The Warden', hp: 170, scale: 1.18, weapon: 'greatsword', spells: ['gravity', 'lightning'] },

  // ---------------------------------------------------------------- online
  NET_SEND_RATE: 30,         // snapshots the host sends per second
  NET_ROOM_PREFIX: 'neon-stickman-',
};

// Team colors (neon blue vs neon red). Teammates get a slightly different shade.
export const TEAM_COLORS = {
  blue: [0x5468d8, 0x3a9ee0],   // slate blue, sky blue
  red:  [0xc41c1c, 0xe0622a],   // deep red, orange-red
};
// Colorblind-friendly palette (Settings): blue vs orange/yellow instead of red,
// which people with red-green color blindness can tell apart easily.
export const TEAM_COLORS_CB = {
  blue: [0x2f6fe0, 0x56b4e9],
  red:  [0xe69f00, 0xf0e442],
};

export const SPELL_KEYS = ['fireball', 'ice', 'lightning', 'wind', 'earth', 'shadow', 'heal', 'gravity', 'shield'];
export const WEAPON_KEYS = Object.keys(CONFIG.WEAPONS);
export const ARENA_KEYS = Object.keys(CONFIG.ARENAS);
export const DIFFICULTIES = ['easy', 'normal', 'hard', 'nightmare'];

// An attack's numbers for a given weapon (timings, damage, reach scaled).
const _atkCache = new Map();
export function weaponAttack(attack, weapon = 'sword') {
  const key = weapon + ':' + attack;
  let d = _atkCache.get(key);
  if (d) return d;
  const base = CONFIG.ATTACKS[attack];
  if (!base) return null;
  const w = CONFIG.WEAPONS[weapon] ?? CONFIG.WEAPONS.sword;
  // kicks are body moves and weapon-specific moves are already tuned: no scaling
  const k = base.limb || base.own ? CONFIG.WEAPONS.sword : w;
  const reachGain = base.limb ? 0 : w.length - CONFIG.WEAPONS.sword.length;
  d = {
    ...base,
    startup: base.startup * k.speed, active: base.active * k.speed, recovery: base.recovery * k.speed,
    damage: Math.round(base.damage * k.damage * 10) / 10,
    stamina: base.stamina * k.stamina,
    knockback: base.knockback * k.knockback,
    guardBreak: base.guardBreak ?? (base.limb ? undefined : w.guardBreak),
    aiRange: base.aiRange ?? CONFIG.AI_ATTACK_RANGE + 0.3 + reachGain * 0.8,
    timeScale: k.speed,
  };
  _atkCache.set(key, d);
  return d;
}
