# Neon Stickman Duel

A 3D stickman sword-and-magic fighting game that runs in the browser.
It uses Three.js and PeerJS, both loaded from a CDN. There is no build step.

## Start the game

The browser won't load JavaScript modules from `file://`, so you need a small local server.

1. Install [Node.js](https://nodejs.org) if you don't have it.
2. Double-click **`start.bat`**, or run:
   ```
   node server.js
   ```
3. Open **http://localhost:8000**

## Game modes

- **Play vs Computer**: Duel or 2v2 against bots on Easy, Normal, Hard or **Nightmare**. Pick the arena (or Random) and turn arena hazards on or off.
- **Arcade Ladder**: six fights in a row, each harder than the last, across every arena. The sixth is a boss, **The Warden**: bigger, 170 HP, a greatsword and *two* magic powers (Gravity Well + Thunder Bolt). You get 3 continues.
- **Training**: a practice dummy that can't be knocked out. Number keys pick what it does (1 Stand, 2 Block, 3 Parry, 4 Dodge, 5 Fight back), **0** resets positions, **H** shows hitboxes, **M** opens the move list with frame data, **J** toggles infinite super meter and mana. The panel shows the frame data of your last attack (startup / active / recovery in 60 fps frames), the result (hit, blocked, parried, counter) and the frame advantage.
- **Replays**: every match is recorded. Watch it from the end screen or **Main menu → Replays**, save it as a `.json` file, and open files your friends send you. Controls: Space pause, ← → jump 5 s, ¼× to 2× speed, a timeline to scrub, and a free orbit camera (drag the mouse, scroll to zoom).

## Weapons

| Weapon | Speed | Damage | Reach | Notes |
|---|---|---|---|---|
| 🗡️ Katana | normal | ×1.0 | 1.1 m | Balanced |
| ⚔️ Greatsword | ×1.3 slower | ×1.4 | 1.45 m | Big knockback, blocking it costs extra stamina |
| 🔱 Spear | ×1.08 slower | ×0.92 | 1.75 m | Longest reach |
| 🔪 Twin Daggers | ×0.72 (fastest) | ×0.62 | 0.6 m | Cheap on stamina, built for long combos |

Every weapon also has its **own moveset** (the same buttons do different moves):

| Weapon | Combo (click ×n) | Heavy | Special moves |
|---|---|---|---|
| 🗡️ Katana | Light, Light, **Cross Slash** (2 hits) | **Iaido Quick-Draw**: sheathe, then dash through with a lightning-fast cut | All the standard techniques |
| ⚔️ Greatsword | Rending Cut, Backhand Sweep, Skull Splitter | **Earthbreaker**: overhead smash that cracks the floor | **Armor**: its attacks can't be interrupted (you only flinch). A/D + click = Cyclone (2 hits) |
| 🔱 Spear | Quick Jab, Twin Jab, Low Sweep | **Impaler** lunge | W + click = Dragon Lunge, S + click = **Pole Vault Kick** (launcher), A/D + click = Whirling Staff |
| 🔪 Twin Daggers | **5 hits**, alternating hands; the left dagger hits too | **Thousand Cuts** (4 hits, both blades) | S + click = **Backflip Slash** (launcher) |

The greatsword and spear are held with **both hands**: arm IK puts the left hand on the grip or shaft.
Kicks don't change with the weapon. The numbers are in `CONFIG.ATTACKS`, `CONFIG.WEAPONS` and `CONFIG.WEAPON_MOVES` in [`js/config.js`](js/config.js).

## Arenas & hazards

| Arena | Hazard |
|---|---|
| 🏯 Dusk Temple | The original stone temple. Pillars crack and fall after 3 wall slams (in every arena). |
| 🧊 Frozen Cavern | Slippery ice (you slide further and take longer to stop) and falling icicles. Watch for the glowing circle. |
| 🌃 Neon Rooftop | No walls. Knock someone over the edge fast enough for a **RING OUT**. |
| 🌋 Magma Forge | Lava vents glow, then erupt and launch anyone standing on them. |

## Combat details

- **Air combos:** a launcher (Rising Slash, Pole Vault Kick, Backflip Slash, the Launcher branch, Spinning Heel Kick) knocks the enemy into the air.
  Attack again and you leap after them: **Air Slash → Air Slash → Meteor Slam** (heavy), which smashes them into the floor for extra damage.
  Each air hit keeps them up a little less, so juggles end on their own.
- **Jump** (Space): attack in the air for a **Plunging Strike** that cracks the floor.
- **Downward Stab:** attack an enemy lying on the floor (once per knockdown).
- **Riposte:** attack right after a successful parry for an instant counter-thrust.
- **Charged heavy:** hold attack longer. Level 2 (0.8 s) does ×1.35 damage. Level 3 (1.5 s) does ×1.8, can't be blocked, breaks guards, and makes the blade glow red. The charge bar shows the levels.
- **Blade Wave:** while your blade is enchanted, press **B** again to fling a crescent slash in your element's color.
  It flies about 12 m, cuts through every enemy in its path (9 damage + your element's effect), and costs 2 seconds of the enchant.
- **Enchanted Blade** (B, 30 mana, 8 s): coat your sword in your magic element. Fire burns, ice chills, lightning stuns, wind pushes away, stone hits harder,
  shadow and healing light steal life, gravity pulls the enemy in, and the arcane barrier gives you a little shield per hit.
- **Combo branches** (from the 2nd hit of a combo): **E** = Spinning Heel Kick (launcher), **W + click** = Piercing Finale (huge knockback, great for wall slams),
  **S + click** = Launcher (into an air combo), **G** = cancel into a grab. Combos can now continue from the second half of a swing, so they flow faster.
- **Better swings:** every swing passes through a middle pose with the arm reaching out, so the blade travels in an arc. The body leans into the hit,
  and the blade trail gets wider and brighter at its fastest point.
- **Hit reactions** depend on the attack: overhead blows make you crumple, thrusts fold you over, low hits buckle your legs, big side hits spin you around.
- **Combo damage scaling:** from the 3rd hit of a combo, each hit does 10% less, down to 50%. The combo counter shows the current percentage.
- **Counter hits:** hit someone while they wind up their own attack for ×1.25 damage and a longer freeze.
- **Hit-stop grows with damage** (Smash Bros' formula, scaled down), and the victim vibrates during the freeze.
- **Low health:** the screen edges pulse red below 30% HP.

## Play with friends

1. Click **Play Online with Friends**, then **Create Room**. You get a 5-letter **room code**.
2. Your friends open the game, type the code and click **Join**.
3. In the lobby, everyone picks a team and a magic power. The host picks Duel or 2v2 and presses **START**.
   Empty slots are filled with AI bots. So two friends can team up against 2 bots, or fight each other with bot teammates.

**How do my friends open the game?**
- **On the same Wi-Fi:** they open the `Network:` address that `server.js` prints, for example `http://192.168.1.20:8000`.
- **Over the internet:** put the game on a free static host. GitHub Pages is set up already (see **Put it online** below); Netlify Drop or itch.io (HTML game) also work.
  The connection itself is peer-to-peer. PeerJS's free public server is only used to match room codes.

The **host's** computer runs the real game. Guests send their buttons and receive the result 30 times a second.
Guests use **client-side prediction**: your own stickman starts walking the moment you press a key, and is quietly corrected when the host's answer arrives. Attacks still wait for the host, so a slow host connection is still noticeable.

- **Spectators:** a room holds up to 8 people. Anyone who doesn't fit on a team, or presses **👁 Spectate**, watches with a free orbit camera. Friends can also join a match that's already running; they watch until the next one.
- **Rematch:** after a match the host can press **Rematch** to restart straight away with the same people, or go **Back to Lobby**. Guests can press **Ask for a rematch**.
- The host also picks the arena and whether hazards are on.

## Play on a phone or tablet

1. Start the server on your computer (`node server.js`). It prints a **Network** address, e.g. `http://192.168.0.232:8000`.
2. Open that address on your phone (same Wi-Fi). Turn the phone sideways and tap **Fullscreen**.
3. Touch controls appear automatically:
   - **Left thumb:** joystick (appears where you touch; push to the edge to sprint).
   - **Right side:** drag to move the camera.
   - **Buttons:** ⚔ Attack (tap = light, hold = heavy), 🛡 Block (tap = parry), ⤴ Dodge, ✦ Magic, 🦶 Kick, ✊ Grab, SUPER, plus Taunt / Lock / Target / Pause at the top.
   - During "FINISH THEM" a big **FINISHER** button appears.
   - The joystick direction picks techniques just like WASD (push forward + Attack = Lunge Thrust, etc.).

Phones start on **Low** graphics. Add `?touch=1` to the address to try the touch controls on a computer.

## Settings

**Main menu → Settings** (also in the pause menu): volume, graphics, cinematic cameras, slow-motion, camera shake strength,
screen flashes on/off, **colorblind-friendly team colors** (blue vs orange), mouse sensitivity, invert vertical look, and **key rebinding**
(click a key, press the new one). Everything is saved in your browser.

## Gamepad

Plug in an Xbox or PlayStation controller and press any button. No setup needed.

> **About Ctrl (dodge):** browsers don't let a page block **Ctrl+W** (close tab), and W is "move forward".
> During a fight the browser asks before closing the tab, and in **fullscreen (F11)** the game locks the keyboard so Ctrl+W can't close it at all.
> If you prefer, rebind dodge in **Settings → Keys**.

| Button | Action |
|---|---|
| Left stick | Move |
| Right stick | Camera |
| X / □ | Attack (tap = light, hold = heavy) |
| LB / L1 | Block (tap = parry) |
| A / ✕ | Dodge |
| Y / △ | Magic |
| B / ○ | Kick |
| RB / R1 | Grab |
| LT / L2 | Sprint |
| L3 (press left stick) | Jump |
| D-pad ↓ | Enchanted Blade |
| RT / R2 | Super move |
| D-pad ↑ | Taunt |
| D-pad ← → / R3 | Switch target |
| View / Share | Toggle lock-on |
| Menu / Options | Pause |
| Stick ↓ ↑ ↓ + X | Finisher |

The menus work with the D-pad and A / ✕ too.

## Controls (keyboard & mouse, default keys)

| Key | Action |
|---|---|
| W A S D | Move (relative to your locked target) |
| Shift | Sprint |
| Mouse | Camera |
| Left click | Light attack (click 3× for a combo; light, light, **heavy** = Crescent Cleave) |
| W + click | Lunge Thrust (long reach) |
| S + click | Rising Slash (launches the enemy) |
| A / D + click | Whirlwind (360° spin, hits all around) |
| Sprint + click | Dash Slash |
| Hold + release Left | Heavy attack |
| Hold Right | Block |
| Tap Right just before a hit | **Parry**: stuns the attacker, and your next hit does ×1.5 |
| Ctrl | Dodge roll |
| Q (or R/F) | Cast **your** magic power. Each stickman has only one. |
| E | Push Kick (guard breaker) · **S+E** Leg Sweep (unblockable) · **W+E** Flying Kick |
| Space | Jump (attack in the air = Plunging Strike) |
| B | Enchanted Blade |
| Hold Left longer | Charged heavy (Lv 2 / Lv 3) |
| G | Grab & throw (beats blocking) |
| X | Taunt (fills super meter) |
| V | **Super Move** when the SP meter is full (the first thrust must connect) |
| S W S + Left click (or ↓ → ↓ + click) | **Finisher** during "FINISH THEM" (get close first) |
| Tab | Switch target |
| C | Toggle lock-on |
| Esc | Pause |

## Magic powers (pick one per stickman)

Fireball 🔥 · Frost Blades ❄️ · Thunder Bolt ⚡ · Wind Blast 🌪️ · Stone Spikes 🪨 · Shadow Step 🌑 ·
Healing Light 💚 · Gravity Well 🌀 · Arcane Barrier 🛡️

The nine powers are **balanced by simulation**: every power fought every other power in hundreds of bot-vs-bot duels
(same weapon, Hard AI, sides swapped), and the numbers were tuned until no power stood far above or below the rest.
Notable changes from that pass: Arcane Barrier absorbs less and recharges slower; Frost Blades home in less and freeze for
a shorter time; Shadow Step is cheaper and now **disorients** the target and sets up a **Backstab** (×1.6);
Wind Blast and Gravity Well hit harder, and Gravity Well now pulls faster than you can walk.

Each power also decides your **Super Move (V)** and your **Finisher**:

| Power | Super Move | Finisher |
|---|---|---|
| 🔥 Fireball | Inferno Rush | Burned to Ash |
| ❄️ Frost Blades | Glacial Requiem | Shattered |
| ⚡ Thunder Bolt | Wrath of Thunder | Stormbound |
| 🌪️ Wind Blast | Tempest Fury | Gone with the Wind |
| 🪨 Stone Spikes | Titan Breaker | Entombed |
| 🌑 Shadow Step | Eclipse | Swallowed by Shadow |
| 💚 Healing Light | Divine Judgment | Purified |
| 🌀 Gravity Well | Event Horizon | Singularity |
| 🛡️ Arcane Barrier | Arcane Overload | Arcane Prison |

## Put it online (GitHub Pages)

The folder is a git repository with a ready-made workflow in [`.github/workflows/pages.yml`](.github/workflows/pages.yml).

1. Create an empty repository on GitHub (for example `neon-stickman-duel`).
2. Push this folder to it:
   ```
   git remote add origin https://github.com/YOUR-NAME/neon-stickman-duel.git
   git push -u origin main
   ```
3. On GitHub open **Settings → Pages** and set **Source** to **GitHub Actions**.

Every push to `main` now publishes the game to `https://YOUR-NAME.github.io/neon-stickman-duel/` within about a minute.
Send that link to your friends. Only the game files are published, not the research notes.

## Colors

The menu/HUD palette lives at the bottom of `style.css` (`--bg`, `--surface`, `--primary`, `--secondary`, `--text`). Change those 5 values to re-theme the whole game.

## Mixamo animations

1. Go to [mixamo.com](https://www.mixamo.com) and pick an animation (sword packs work best).
2. Download it as **FBX** (30 fps, "Without Skin" is fine), or as a `.glb`.
3. In the game: **Main menu → Mixamo Animations**. Drop the file in, press **Preview**, then use the **Use for…** menu to choose which move it replaces.
4. Converted animations are saved in your browser, so you only load them once.

The **Load sample animations** button loads three.js's free "Xbot" Mixamo character, so you can try the screen without downloading anything.
Replaced attacks keep the game's timing: the animation is stretched to fit, and the sword only hits where the animated blade really goes.

## Graphics

The look is inspired by Shadow Fight (dark silhouettes with a colored rim light, flowing cloth) and Mortal Kombat (moody stone arena lit by fire).
All textures are drawn with code. If the game runs slowly, set **Graphics → Low** on the main menu
(this turns off ambient occlusion and anti-aliasing and uses smaller shadows).

## Tweaking the game

**All balance numbers are in [`js/config.js`](js/config.js)**: damage, timings, stamina, spell costs, AI reaction chances and more.
Change a number and refresh the page.

## Code tour (read in this order)

| File | What it does |
|---|---|
| `js/config.js` | Every balance number |
| `js/arena.js` | Renderer, tone mapping, post-processing (AO, bloom, grading), the four arenas (procedural textures) |
| `js/hazards.js` | Breakable pillars, falling icicles, lava vents |
| `js/input.js` | Turns the keyboard, mouse and gamepad into an **input object**; key bindings |
| `js/skeleton.js` | The bone hierarchy (hips → spine → chest → …) with glowing capsules on the bones |
| `js/animations.js` | Every animation clip: keyframes, easing, events (`hitboxOn`, `spawnSpell`…), Mixamo retargeting |
| `js/animator.js` | Plays clips: easing, crossfades, hip-led "whip" delays, events, additive layers |
| `js/ik.js` | Two-bone leg IK + foot planting/stepping |
| `js/ragdoll.js` | Verlet ragdoll for knockouts |
| `js/cloth.js` | Flowing headband & sash ribbons (verlet cloth) |
| `js/mixamo.js` | Converts (retargets) Mixamo animations onto our skeleton, saves them, replaces moves |
| `js/mixamoUI.js` | The "Mixamo Animations" menu screen |
| `js/camera.js` | Camera director: gameplay, cinematic shots, round intro, victory |
| `js/cinematics.js` | Super Moves, Brutal Strikes, Finishers |
| `js/fighter.js` | The fighter: **state machine**, picks which clip to play, IK, effects |
| `js/combat.js` | Sword-vs-capsule hit detection, damage, block, parry, guard break, chill |
| `js/magic.js` | All 9 magic powers |
| `js/effects.js` | Particles, sword trails, lightning bolts, and playing game events |
| `js/ai.js` | Computer opponents (think every 0.2–0.4 s, react to wind-ups) and the training dummy |
| `js/training.js` | Training mode: frame data, hitboxes, move list |
| `js/game.js` | Rounds, the main update loop, camera, snapshots, replays, client-side prediction, spectator camera |
| `js/net.js` | Online rooms with PeerJS, spectators, rematches |
| `js/ui.js` | Menus, HUD, floating HP bars, popups |
| `js/audio.js` | Every sound is synthesized with the Web Audio API |
| `js/main.js` | Entry point: menu buttons and the animation loop |

The key idea: the player, the AI and online friends all produce the **same input object**.
So the `Fighter` code never needs to know who is controlling it.

A second idea: the host sends guests a **snapshot** of the whole fight 30 times a second. A replay is simply those snapshots saved in a list,
so watching a replay works exactly like being an online guest of a match from the past.

Tip: open the browser console (F12) and type `game` to inspect the running game.
For example, `game.localFighter.hp = 1000`.
