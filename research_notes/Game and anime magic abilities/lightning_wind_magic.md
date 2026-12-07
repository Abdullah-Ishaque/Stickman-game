# Thrown Lightning / Electric Bolt and Wind-Blast Magic (games + anime) for a Three.js stickman fighter

## Travelling bolt vs instant hitscan vs delayed strike: timing, telegraphing, counterplay?

### Takeaway
Shipping games use all three delivery types and give each a different trade-off. A travelling bolt (thrown spear or javelin) is fast but can be dodged, and it can be charged for more damage. An instant beam or chain hits right away but is slower to wind up or weaker. A sky strike is delayed or locked to a location and needs a visible telegraph. For a thrown "electric bolt", the strongest reference is a quick-cast travelling spear with an optional charge tier that adds a sky strike on impact.

### Cited Findings
- Elden Ring "Lightning Spear" (incantation): players describe it as a fast, low-cost (18 FP; an earlier wiki value was 17) thrown lightning projectile with a "fairly quick cast time" and short-to-medium range ("not an incantation for sniping"). It can be charged. Players also report high poise (stagger) damage even when quick-cast. These are player comments on the wiki page, not official data. — [Fextralife Elden Ring Wiki: Lightning Spear](https://eldenring.wiki.fextralife.com/Lightning_Spear)
- Same page, player testing (unverified): the charge has about 4 damage stages depending on hold time. A full charge adds a lightning strike or AoE splash and plays a slower throw animation. Releasing exactly when the spear is "behind your head" gives bonus damage with the fast animation. Damage rises in rain or water. The spear can hit several targets only if they are stacked on top of each other. Many players note that NPCs rarely dodge it. — [Fextralife: Lightning Spear](https://eldenring.wiki.fextralife.com/Lightning_Spear)
- One commenter says this is the only Lightning Spear variant that is thrown; others "spike it into the ground under you". This shows that thrown and ground-planted lightning are separate design variants. — [Fextralife: Lightning Spear](https://eldenring.wiki.fextralife.com/Lightning_Spear)
- Mobalytics build guide: Lightning Spear "launches a fast Lightning projectile with good range and relatively low FP cost". It can be charged, and the stronger Knight's Lightning Spear is the high-damage version. In other words, there is a cheap fast tier and an expensive heavy tier. — [Mobalytics Elden Ring Lightning Build](https://mobalytics.gg/gamebase/guides/elden-ring-lightning-build)
- Diablo II's wiki contrasts the instant bolt with the chain: Chain Lightning "is slower to hit enemies than Lightning, which passes straight through as quickly as the Sorceress casts it". The straight bolt pierces instantly. The chain trades speed for multi-target hits. — [Diablo Wiki: Chain Lightning (D2)](https://diablo2.diablowiki.net/Chain_Lightning)
- Mortal Kombat Raiden: a forum frame-data guide describes his full-screen "Lightning" special as having "1 frame startup until invincible". A Mortal Kombat 1 patch added 8 frames of recovery on a missed "Electric Fly" (Raiden's dash-type special). A Kameo's copied "Lightning Port" got +2 frames startup and recovers 1 frame faster. This shows that lightning specials are balanced mainly through startup and recovery-on-whiff. — [TestYourMight Raiden frame data](https://testyourmight.com/threads/raiden-frame-data.13536/); [Mortal Kombat 1 patch notes](https://www.mortalkombat.com/en-nz/patch-notes)
- Anime staging (Naruto): Chidori is lightning chakra gathered in one hand and driven into a target. That is the "charging crackle in hand" image. Kirin pulls natural lightning down from thunderclouds and guides it to the target. The wiki says the strike reaches the ground in 1/1000th of a second, so it effectively can't be dodged once it falls. The balance cost is setup: the clouds must exist first, possibly created with fire techniques, and the technique disperses them, so it can only be used once per fight. — [Narutopedia: Kirin](https://naruto.fandom.com/wiki/Kirin); [NarutoWiki: Lightning Release](https://narutowiki.org/chakra-natures/lightning-release)
- League of Legends Yasuo's empowered Steel Tempest (wind): projectile speed 1200, 1150 range for the whirlwind versus 450 for the thrust, cast time 0.35 to 0.28 s. A range indicator appears while the empowered whirlwind is ready. That is a "ready" telegraph shown to both players. — [LoL Wiki: Steel Tempest data](https://wiki.leagueoflegends.com/en-us/Template:Data_Yasuo/Steel_Tempest)

### Inferences
- **Travelling bolt (recommended default for "electric bolt"):** a short windup with the hand crackling (about 0.25–0.4 s, similar to Yasuo's 0.35 s cast), then a fast projectile. Counterplay is sidestep, jump, or block. Charge tiers (tap, then hold, then full hold that also calls a sky strike at the impact point) follow Elden Ring's structure.
- **Instant hitscan beam or arc:** pay for it with a longer startup or a shorter range. An instant bolt with no telegraph cannot be reacted to, so the windup is the only counterplay window. Make the windup visible (sparks gather on the hand) and add whiff recovery (Mortal Kombat's +8 frames on miss).
- **Delayed sky strike:** Kirin's "can't dodge once it falls" works only if the delay *before* the fall is long and marked. Use a ground decal or ring that tightens over about 0.6–1.0 s, a darkening cloud sprite, and small crackle pre-strikes. Then the bolt itself can be truly instant (rendered for 2–4 frames). These timing numbers are design suggestions, not sourced figures.
- Thrown and planted variants (Elden Ring) give two moves from one asset: a throw is a ranged poke, and planting the spear at your feet makes a close-range AoE.

### Gaps
- I found no official frame data for Elden Ring incantation cast or projectile speed. The figures above come from player comments.
- I didn't find exact Raiden Lightning Ball startup or recovery numbers for any Mortal Kombat entry; the forum thread was only an excerpt.
- Not researched or sourced in this pass: Dark Souls, Dragon's Dogma, Genshin Electro skill timings, and HxH Killua, Fairy Tail Laxus, Demon Slayer Thunder Breathing, Jujutsu Kaisen, and MHA Denki staging specifics.

## How to generate lightning geometry procedurally (midpoint displacement, branching) cheaply in WebGL/Three.js?

### Takeaway
Use recursive midpoint displacement between start and end points. Halve the maximum offset each generation, and with a small probability add a dimmer branch segment. Rebuild the bolt several times per second, jitter the points every frame, and render it as a camera-facing strip or line with additive glow plus bloom. Three.js also ships a ready-made `LightningStrike` BufferGeometry (added in r100) with tunable parameters.

### Cited Findings
- Core algorithm: start with segment O to E. Split it at the midpoint S and displace S along the segment's normal by a random amount, then repeat on every new segment. To make forks, sometimes add a third segment that extends the O-to-S direction. Track intensity so forks render dimmer. — [GameDev StackExchange: How can I generate a lightning bolt effect?](https://gamedev.stackexchange.com/questions/71397/how-can-i-generate-a-lightning-bolt-effect)
- Drilian's pseudo-code gives concrete parameters:
  - The offset amount is halved every generation, so 5 generations already looks like lightning.
  - Branch: `splitEnd = Rotate(direction, randomSmallAngle) * lengthScale + midPoint`, with lengthScale below 1, and 0.7 recommended.
  - Make branches dimmer, because "only the main lightning bolt should look fully-bright".
  - In 3D, generate the bolt offset relative to the camera's view plane, or displace in full 3D.

  — [Drilian, "Lightning Bolts" (2009, archived)](https://web.archive.org/web/20190816102613/http://drilian.com/2009/02/25/lightning-bolts/)
- Glow rendering (Drilian):
  - Overlapping rounded glow quads per segment get too bright at the joints.
  - Fix 1: render to an offscreen buffer with MAX blending, then composite.
  - Fix 2: build a single vertex strip with two vertices per point, offset along the averaged 2D normals at each joint, so a strip mitres cleanly.

  — [Drilian](https://web.archive.org/web/20190816102613/http://drilian.com/2009/02/25/lightning-bolts/)
- Animation recipe (Drilian):
  - Run TWO bolts at once, alternating. At 60 fps, a new bolt is generated every 10 frames.
  - Each bolt lives about 20 frames (1/3 s), born at full brightness and fading to half by 10 frames.
  - Jitter every point slightly every frame, and jitter the branch endpoints more.
  - Endpoints can track moving targets.

  — [Drilian](https://web.archive.org/web/20190816102613/http://drilian.com/2009/02/25/lightning-bolts/)
- Alternative algorithm: a Rapidly-exploring Random Tree (RRT) biased toward the goal. It never crosses itself and can route around walls by rejecting extensions that collide. With no goal bias it explodes in all directions, which suits a "nova" or ball-lightning look. — [GameDev StackExchange answer by mklingen](https://gamedev.stackexchange.com/questions/71397/how-can-i-generate-a-lightning-bolt-effect)
- An NVIDIA Direct3D 10 SDK "Lightning" sample documents the same subdivision approach with GPU rendering. — [NVIDIA lightning doc (linked from StackExchange)](http://developer.download.nvidia.com/SDK/10/direct3d/Source/Lightning/doc/lightning_doc.pdf)
- Three.js `LightningStrike` is a BufferGeometry that changes over time: you call `.update(time)` each frame. Rays can have a limited lifespan or be "eternal", and they report life-cycle states (propagation, vanishing). `LightningStorm` is a drop-in object that spawns rays over time, with callbacks such as one fired when a ray hits the ground. Both were merged in three.js r100. — [three.js PR #15397](https://github.com/mrdoob/three.js/issues/15397)
- Example `rayParams` from the official three.js `webgl_lightningstrike` demo, "cones" scene:

  | Parameter | Value |
  |---|---|
  | radius0 / radius1 | 4 / 4 |
  | minRadius | 2.5 |
  | maxIterations | 7 |
  | isEternal | true |
  | timeScale | 0.7 |
  | propagationTimeFactor | 0.05 |
  | vanishingTimeFactor | 0.95 |
  | subrayPeriod | 3.5 |
  | subrayDutyCycle | 0.6 |
  | maxSubrayRecursion | 3 |
  | ramification | 7 |
  | recursionProbability | 0.6 |
  | roughness | 0.85 |
  | straightness | 0.6 |

  - The demo moves the endpoints each frame through `rayParameters.sourceOffset` and `destOffset`, then calls `lightningStrike.update(time)`.
  - It places a PointLight at the bolt's midpoint.
  - It uses `MeshBasicMaterial` plus an OutlinePass for the glow.

  — [three.js example webgl_lightningstrike.html (mirror)](https://github.com/code4fukui/three.js_examples/blob/main/webgl_lightningstrike.html)
- The "storm" scene in the same demo:

  | Parameter | Value |
  |---|---|
  | radius0 / radius1 | 1 / 0.5 |
  | minRadius | 0.3 |
  | timeScale | 0.15 |
  | propagationTimeFactor | 0.2 |
  | vanishingTimeFactor | 0.9 |
  | subrayPeriod | 4 |
  | ramification | 3 |
  | recursionProbability | 0.4 |
  | roughness | 0.85 |
  | straightness | 0.65 |

  - It uses an `onSubrayCreation` callback with `subrayConePosition(...)`.
  - Colours: cyan-white `0xB0FFFF` with a `0x00FFFF` outline. The plasma-ball scene uses `0xFFB0FF` with a `0xFF00FF` outline.
  - Changing `ramification`, `maxSubrayRecursion` or `recursionProbability` requires recreating the geometry, so the demo labels these "slow" parameters.

  — [three.js example (mirror)](https://github.com/code4fukui/three.js_examples/blob/main/webgl_lightningstrike.html); [yomboprime original demo](https://github.com/yomboprime/lightning_strike_demo/blob/master/webgl_lightningstrike.html)
- The `react-three-fiber` community confirms this approach: "the lightning is a geometry", controlled through `rayParameters`. — [StackOverflow: storm/lightning strike in react-three-fiber](https://stackoverflow.com/questions/68323144/how-to-create-storm-lightning-strike-effect-in-react-three-fiber)
- Other references for the same technique: an itch.io pixel-FX tool and a Bevy-engine plugin both use midpoint displacement or recursive subdivision with perpendicular displacement. — [Pozac Energy FX](https://pozac.itch.io/lightning-energy-fx); [bevy_procedural_lightning](https://github.com/greysquirr3l/bevy_procedural_lightning)

### Inferences
- **Cheapest path:** generate about 2^5 = 32 points (5 generations) into a preallocated `Float32Array`. Push it into a `THREE.Line` / `LineSegments`, or better, a Line2 (fat line) or a custom ribbon strip for width. Use additive blending, `depthWrite: false`, and a white core plus a cyan or violet outer copy at 2–3x width and low opacity. Add `UnrealBloomPass` for the glow.
- **Regeneration cadence:** regenerate the main path every 2–4 frames (about 15–30 Hz) and jitter it every frame, following Drilian's dual-bolt alternation. This is what reads as "electric" rather than as a static zigzag.
- **Travelling bolt:** render a short bolt (about 1–2 stickman heights) attached to the projectile, regenerated each frame. Add a fading trail of the last 3–5 bolt shapes at decreasing opacity (the afterimage). On impact, spawn a sky strike with `LightningStrike` from y=+30 to the hit point, flash a PointLight for about 100 ms, and add short camera shake plus a white full-screen overlay at about 0.3–0.6 opacity for 1–2 frames.
- **Charging crackle in hand:** run 3–6 tiny bolts (2–3 generations) from the hand bone to random points on a small sphere, regenerated every 2 frames, plus spark particles (Points) that converge inward. Raise the bolt count and radius as charge builds, as a readable charge-tier telegraph.

### Gaps
- I didn't retrieve the current `LightningStrike.js` source file: raw GitHub returned 404 for the paths I tried, so the file may have moved or been removed in recent three.js versions. Check the version installed in the project.
- I didn't fetch the NVIDIA PDF, so the GPU geometry-shader details are unverified.
- I found no measured performance numbers for WebGL lightning.

## Typical stun durations and balance for lightning in fighters; chain-jump counts/ranges?

### Takeaway
Lightning's signature in games is extra hitstop/stun (Smash: 1.5x hitlag) or a probabilistic or partial paralysis (Pokemon), not long hard stuns. Chains typically hit about 4–9 targets, scaling with level, and some do not decay in damage.

### Cited Findings
- Super Smash Bros electric-effect moves multiply the attack's hitlag by 1.5x. In Smash 4 they also add 1 extra frame of hitstun. — [SmashWiki: Electric](https://www.ssbwiki.com/Electric)
- In Melee the 1.5x multiplier applies only when the opponent is actually electrified, not on shield. Another source adds that before Brawl the multiplier applied only to the victim. — [YouTube Melee Myth #77](https://www.youtube.com/watch?v=YTAOuwaeFkA); [Instagram explainer](https://www.instagram.com/reel/CEcaXtLHDFh/)
- Pokemon paralysis gives about a 25% chance each turn of being "fully paralyzed" and unable to act. Pokemon Stadium also cut Speed by 25%. Players argue the random full-paralysis is frustrating because the turn's decision becomes irrelevant 25% of the time. — [Bulbapedia: Paralysis](https://bulbapedia.bulbagarden.net/wiki/Paralysis_(status_condition)); [Pokemon Wiki: Paralysis](https://pokemon.fandom.com/wiki/Paralysis); [r/stunfisk discussion](https://www.reddit.com/r/stunfisk/comments/187umkd/theorymon_paralysis_chance_to_be_fully_paralyzed/)
- Genshin Impact Electro-Charged:
  - It ticks every 1 s (exactly every 60 frames on secondary targets).
  - Its poise damage is 130, with impulse type 2.
  - It applies a "slight stagger" to small enemies, so it works as mild crowd control.
  - There is about a 0.5 s per-enemy damage cooldown.

  — [KQM Library: Transformative Reactions](https://library.keqingmains.com/combat-mechanics/elemental-effects/transformative-reactions); [kyou note](https://note.com/kyou3213/n/n0e963e8f656e?hl=en)
- Genshin Overloaded: 5 m radius AoE explosion, poise 90, impulse type 5 (strong knockback), with a 0.5 s internal cooldown that keeps stagger but not damage. — [KQM Library](https://library.keqingmains.com/combat-mechanics/elemental-effects/transformative-reactions)
- Diablo II Chain Lightning targets: 5 at level 1, then +1 roughly every 5 levels (6 at level 5, 7 at 10, 8 at 15, 9 at 20). Mana cost runs 9–28. Damage is wide-variance (1–40 up to 1–281). — [Diablo Wiki: Chain Lightning (D2)](https://diablo2.diablowiki.net/Chain_Lightning)
- Diablo IV Chain Lightning jumps to 4 nearby targets. An upgrade doubles the chain count, and a chain that bounces back to the caster gains damage. — [Diablo Wiki: Chain Lightning (D4)](https://diablo.fandom.com/wiki/Chain_Lightning_(Diablo_IV)); [Fextralife D4](https://diablo4.wiki.fextralife.com/Chain_Lightning)
- Diablo I Chain Lightning range is 2 + spell level (max 18) and ignores walls. — [Diablo Wiki: Chain Lightning (D1)](https://diablo.fandom.com/wiki/Chain_Lightning_(Diablo_I))
- Dota 2 Zeus Arc Lightning bounces up to 15 times, and its damage does not decay per bounce (community post, 2013, may be outdated). — [r/DotA2 Zeus discussion](https://www.reddit.com/r/DotA2/comments/1e50yz/hero_discussion_of_the_day_zeus_the_lord_of/)
- The Elden Ring Lightning Spear's "slight stagger" can make the follow-up spear fly over the victim's head. This is a reminder that a hit reaction changes the hitbox position for combos (player comment). — [Fextralife](https://eldenring.wiki.fextralife.com/Lightning_Spear)

### Inferences
- **For a 1v1 or small-arena stickman fighter**, "electric" should mean longer hitstop plus a short twitch (shaking skeleton, flicker between normal and white or x-ray). Smash's 1.5x hitlag is a good baseline: if base hitstop is about 6 frames, electric hitstop is about 9. Avoid long hard stuns or random full-paralysis (the Pokemon criticism).
- **Optional "Shocked" status:** about 1–2 s of reduced movement speed (Pokemon-style -25%) or 1 s periodic micro-stagger ticks (Genshin EC-style), with a damage or stagger cooldown of about 0.5 s so ticks can't infinitely lock.
- **Chain bolt for multi-enemy modes:** 3–5 jumps, jump radius about 4–6 m (stickman scale, design guess), each jump delayed about 50–80 ms so the eye can follow the arc (Diablo's chain is noticeably slower than a straight bolt). Don't revisit the same target, and optionally decay damage by 10–20% per jump.

### Gaps
- Dota 2 Arc Lightning's jump radius and current bounce count weren't verified; the source is old community text.
- I found no authoritative "typical stun duration" survey across fighting games.
- I didn't find specific stun durations for anime-inspired lightning moves in licensed fighters (Naruto Storm, Jump Force, etc.).

## Wind blast / wind blade designs and how to visualize air (streaks, distortion rings, dust)?

### Takeaway
Wind abilities in games are mostly crowd control: knock-up, pull or swirl, and spreading other elements. Tornado projectiles in shipping games run at about 1200 units/s with about a 0.75–0.9 s knock-up. Sources on visualizing air in real time were thin. The standard toolkit is speed-line streaks, expanding distortion or shockwave rings, swirling particles, and ground dust.

### Cited Findings
- LoL Yasuo's empowered Steel Tempest fires a whirlwind projectile at 1200 speed, range 1150 (versus 450 for the stab), that knocks up enemies hit for 0.75 s, or 0.9 s in combination with his dash. It needs 2 stacks earned by landing the basic version, and shows a range indicator while ready. The direction stays fixed relative to the caster even if they move during the cast. — [LoL Fandom Wiki: Yasuo](https://leagueoflegends.fandom.com/wiki/Yasuo/LoL); [LoL Wiki Steel Tempest data](https://wiki.leagueoflegends.com/en-us/Template:Data_Yasuo/Steel_Tempest)
- Genshin Anemo "Swirl":
  - Applying wind to a target carrying another element spreads that element in a 6 m AoE.
  - Poise is 130 on the main target and 30 in the AoE, with impulse type 1.
  - The ICD is 2 damage instances per 0.5 s per target.
  - Swirled elements can trigger further reactions on other enemies.

  In short, wind is a multiplier for other elements. Note that wind plus electric gives a "Swirl Electro" (spreading lightning). — [KQM Library: Transformative Reactions](https://library.keqingmains.com/combat-mechanics/elemental-effects/transformative-reactions); [r/Genshin_Impact Swirl guide](https://www.reddit.com/r/Genshin_Impact/comments/jhe4d7/a_full_guide_to_swirl_and_elemental_absorption/)
- VFX tutorials show the common building blocks: a shockwave with a distortion ring (Unreal Niagara), and sword or wind slashes as sprites or meshes with scrolling textures. These are tutorials only, with no numeric guidance. — [UE5 Shockwave VFX tutorial](https://www.youtube.com/watch?v=JjFzxM63KAs); [UE5 Sword Slash VFX tutorial](https://www.youtube.com/watch?v=djlnnPvFR0Q)
- Naruto lore pairs elements: Kirin uses Fire Release to *create* storm clouds for lightning. That pattern, one element setting up another, matches Genshin's reactions. — [Narutopedia: Kirin](https://naruto.fandom.com/wiki/Kirin)

### Inferences (implementable with Three.js primitives)
- **Cone push / air blast:** short 0.2–0.3 s windup with a palm thrust.
  - Hit test: a cone check (angle about 40–60° within about 4–6 m), applying an impulse that falls off with distance.
  - Visual: 2–3 expanding `RingGeometry` or torus meshes, white, additive, opacity fading from 0.6 to 0 over about 0.25 s, scaling from 0.2 to 3x along the blast axis.
  - Plus 20–40 thin stretched quads or `LineSegments` "speed lines" moving forward and fading.
  - Plus dust: brownish-grey `Points` kicked up from the ground plane under the cone.
  - Optional: a screen-space distortion `ShaderPass` that offsets UVs by a ring-shaped normal, if budget allows.
- **Tornado projectile:** a stacked set of 3–4 open `CylinderGeometry` or `LatheGeometry` cones with a scrolling, alpha-noise texture, rotating at different speeds. Add particles orbiting on a helix (angle += ω·dt, radius growing with height) and a dust ring at the base. Gameplay: Yasuo-like speed and a 0.75–0.9 s knock-up, or a pull-in-then-launch.
- **Cutting wind blade:** a crescent mesh (a `RingGeometry` with thetaLength about 120–160° or a custom arc ribbon), very pale cyan or white, with a semi-transparent gradient. It leaves a 3–5-copy afterimage trail and 'slice' streak lines, and on hit it spawns a thin flat slash decal plus a few leaf or debris particles.
- **Wind × lightning synergy:** a wind gust that hits an electrified ("Shocked") enemy could spread the shock to nearby enemies, like Genshin's Swirl Electro, without copying the system.

### Gaps
- I found no authoritative text source (article or postmortem) with numbers on how wind or air is visualized in real-time games; the material is mostly videos.
- I didn't find wind-specific data for Genshin Anemo character skills (pull radius, duration), Naruto Wind Release (Rasenshuriken, wind blades), or other anime wind users.
- Audio design for lightning (crack, sizzle, rumble layering) and wind (whoosh, howl) wasn't covered by any retrieved source. A suggested layering is a sharp high-frequency crack on release, a looping electric buzz while charging, and a low thunder rumble 0.2–0.5 s after a sky strike; this is unsourced.
