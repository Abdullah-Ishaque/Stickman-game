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

## Play with friends

1. Click **Play Online with Friends**, then **Create Room**. You get a 5-letter **room code**.
2. Your friends open the game, type the code and click **Join**.
3. In the lobby, everyone picks a team and a magic power. The host picks Duel or 2v2 and presses **START**.
   Empty slots are filled with AI bots. So two friends can team up against 2 bots, or fight each other with bot teammates.

**How do my friends open the game?**
- **On the same Wi-Fi:** they open the `Network:` address that `server.js` prints, for example `http://192.168.1.20:8000`.
- **Over the internet:** put the folder on any free static host, such as GitHub Pages, Netlify Drop or itch.io (HTML game).
  The connection itself is peer-to-peer. PeerJS's free public server is only used to match room codes.

The **host's** computer runs the real game. Guests send their buttons and receive the result 30 times a second.
If the host has a slow connection, everyone will notice some lag.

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

## Controls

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
| Space | Dodge roll |
| Q (or R/F) | Cast **your** magic power. Each stickman has only one. |
| E | Push Kick (guard breaker) · **S+E** Leg Sweep (unblockable) · **W+E** Flying Kick |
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
| `js/arena.js` | Renderer, tone mapping, post-processing (AO, bloom, grading), the stone temple arena (procedural textures) |
| `js/input.js` | Turns the keyboard and mouse into an **input object** |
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
| `js/ai.js` | Computer opponents (think every 0.2–0.4 s, react to wind-ups) |
| `js/game.js` | Rounds, the main update loop, camera, online snapshots |
| `js/net.js` | Online rooms with PeerJS |
| `js/ui.js` | Menus, HUD, floating HP bars, popups |
| `js/audio.js` | Every sound is synthesized with the Web Audio API |
| `js/main.js` | Entry point: menu buttons and the animation loop |

The key idea: the player, the AI and online friends all produce the **same input object**.
So the `Fighter` code never needs to know who is controlling it.

Tip: open the browser console (F12) and type `game` to inspect the running game.
For example, `game.localFighter.hp = 1000`.
