# Ice Magic and Summoned-Weapon Barrage Magic (ice-sword volley) for a Three.js stickman fighter

Scope note: sources reached were mostly game wikis, patch notes, and Three.js shader tutorials. Precise frame data for volleys (hover times, stagger delays) was NOT published in any source reached; those numbers appear only as design proposals under "Inferences" and are labelled as such. Anime examples come from wiki descriptions; anything from general knowledge is flagged as unsourced.

## How are multi-blade volleys staged (summon formation, hover time, launch order, stagger, homing vs straight)? Typical counts and timings?

### Takeaway
Three canonical staging patterns recur: (1) an orbiting "shield" ring that later fires (DMC Spiral Swords), (2) a hovering arch over the caster that auto-fires when a foe comes close, one blade per hit (Elden Ring Glintblade Phalanx: 5 blades), and (3) a portal wall behind the caster that streams weapons as a torrent (Fate's Gate of Babylon). Sources give counts and formations but not frame-level timings.

### Cited Findings
- Devil May Cry 3 SE: holding the shoot button summons "Spiral Swords" that surround the caster; more swords at higher skill level; it doubles as a defensive shield that protects the caster during long start-up/recovery attacks. — [DMC Wiki: Summoned Swords](https://devilmaycry.fandom.com/wiki/Summoned_Swords)
- DMC3 SE formation variants via directional input: "Blistering Swords" (swords surround the upper body, then all fire at one enemy at once) and "Sword Storm" (swords surround and fire into a chosen enemy, or radiate outward in all directions when no enemy is near). — [DMC Wiki](https://devilmaycry.fandom.com/wiki/Summoned_Swords)
- DMC4 SE: Blistering/Storm Swords each cost one Devil Trigger rune; spiral swords can be held in place and then fired outward around the caster. DMC5 renames them "Mirage Blades" with variants such as "Heavy Rain Blades" (swords falling from above). — [DMC Wiki](https://devilmaycry.fandom.com/wiki/Summoned_Swords)
- Visual: DMC3 summoned swords are a blue-green spectral replica of the main sword, appear in a puff of blue/purple smoke, and shatter after piercing the enemy, releasing another puff. — [DMC Wiki](https://devilmaycry.fandom.com/wiki/Summoned_Swords)
- Alternate DMC3 control description: "Storm Swords" surround the enemy (not the caster) with swords and impale them; "Blistering Swords" fire all spiral swords directly at one target. — [Steam guide](https://steamcommunity.com/sharedfiles/filedetails/?id=2983757295)
- Elden Ring Glintblade Phalanx: "raises an arch of five glintblades over the caster that wait until an enemy comes close and then fire"; castable while moving. — [ESO-UI Elden Ring wiki](https://wiki.eso-ui.com/index.php/Elden_Ring:Glintblade_Phalanx)
- Glintblade Phalanx power: 60% per blade, 300% total; blades hover until something hostile approaches near melee range, then each shoots forward for a single hit; duration appears indefinite until fired or until the caster runs them into a wall/ceiling; considered dangerous to melee invaders approaching. Cannot coexist with the larger Carian/Greatblade Phalanx variants. — [Elden Ring Fandom](https://eldenring.fandom.com/wiki/Glintblade_Phalanx)
- Elden Ring Magic Glintblade: creates a sigil overhead from which an enemy-seeking glintblade appears after a brief delay; charging increases the delay (i.e., delay is a deliberate mix-up tool). — [Fextralife](https://eldenring.wiki.fextralife.com/Magic_Glintblade)
- Fate's Gate of Babylon: user fires weapons from portals behind them like arrows; can send one or two, or enough at once to resemble a torrent of gushing water; weapons can pierce the ground after striking causing explosive destruction, or be recalled before landing; portals move with the user; user fights at long range; one listed weapon arcs behind the opponent to hit from an unguarded angle. — [TYPE-MOON Wiki](https://typemoon.fandom.com/wiki/Gate_of_Babylon)
- A Roblox adaptation implements it as: portals of light behind the user, one sword each, continuing as long as the key is held (channelled stream). — [Ability Wars Wiki](https://abilitywars-roblox.fandom.com/wiki/Gilgamesh)

### Inferences
- Design pattern taxonomy for an original "Frost Blade Volley":
  1. Fan/arch behind caster (Glintblade arch, Gate portals): spawn N blades on an arc behind/above the shoulders, tips pointing at target; strong telegraph, readable.
  2. Orbit ring (Spiral Swords): blades rotate around the torso, damage on contact, then fire. Gives a defensive phase plus offensive phase in one skill.
  3. Encircle target (Storm Swords): blades spawn in a ring around the enemy pointing inward, converge after a delay. Punishes standing still; counter is to dash out of the ring.
  4. Rain from above (Heavy Rain style): blades spawn in a sky grid above the target area and drop.
  5. Channelled stream (Gate of Babylon held key): continuous spawn-and-fire for as long as held, costs resource per second.
- Proposed numbers (design proposal, not sourced): 5-8 blades for a standard skill (5 matches Glintblade's arch), 12-16 for an ultimate. Spawn staggered 40-60 ms per blade (so the formation "draws in" left-to-right), hover 0.3-0.6 s with a slight bob, then fire in sequence at 60-100 ms intervals (staggered reads as a "machine-gun" volley and gives the defender a rhythm to dodge/parry) or all-at-once for a heavy variant. Blade speed ~25-40 units/s vs a ~1.8-unit tall stickman.
- Homing: Use "aim at launch, then straight" for fair, dodgeable volleys (lock the direction at fire time, optionally lead the target). Use weak homing (turn rate capped, e.g., 90-180 deg/s, and only for the first ~0.2 s) for the auto-tracking variant like Magic Glintblade's "enemy-seeking" blade. Infinite homing makes dash-dodges useless.
- Variable delay (Magic Glintblade's charge-to-delay) is a cheap mix-up: let holding the button lengthen hover time.
- Glintblade's "auto-fire when an enemy enters melee range" is a good defensive/trap variant for a fighter: blades orbit until the opponent closes in.

### Gaps
- No source reached gave frame-accurate hover times, fire intervals, or projectile speeds for DMC summoned swords or Glintblade Phalanx; numbers above are design proposals.
- Elden Ring ice sorceries (e.g., Glintstone Icecrag, Freezing Mist, Frozen Lightning Spear) were seen only as names in a spell list; their mechanics were not fetched.
- Bayonetta, Hollow Knight, Final Fantasy Blizzard tiers, Fairy Tail Ice-Make, Bleach Hyorinmaru, Re:Zero (Emilia's ice), Frieren, Demon Slayer (Doma's ice) were not covered by sources reached in this session. From general (unsourced) knowledge: Ice-Make users conjure shaped ice weapons/lances in multiples; FF Blizzard escalates in tiers (single crystal -> larger cluster) which suggests a charge-level visual scaling. Treat as unverified.

## How is chill/freeze balanced (slow %, stacks to freeze, freeze duration, break-free)?

### Takeaway
Two dominant models: (a) a build-up meter where chill accumulates to 100% and converts to a short hard freeze (Diablo IV), and (b) damage-relative chill/freeze where slow strength and freeze duration scale with how big the hit was vs the target's health (Path of Exile: chill 5-30%, base 2 s). Hard CC on players is kept short (Diablo IV cut monster hard CC to ~1.5 s average) and bosses get resistance/immunity (Genshin).

### Cited Findings
- Diablo IV (player description): Chilled enemies turn slightly blue and are slowed; Chill stacks in percentages up to 100%, and at 100% the enemy becomes Frozen; abilities apply e.g. "8% over 6 s"; individual stack expiry is not documented in tooltips. (This is a player's forum post with questions, so treat specifics as player understanding.) — [Blizzard D4 forums](https://us.forums.blizzard.com/en/d4/t/chilled-status-effect-technical-questionsinteractions/116499)
- Some D4 items cap chill from a source ("chills up to 40%"), so a second source is needed to reach freeze — a design lever for combo play. — [Blizzard D4 forums](https://us.forums.blizzard.com/en/d4/t/chilled-status-effect-technical-questionsinteractions/116499)
- Diablo IV 1.5.0: hard crowd control from monsters on players now lasts 1.5 s on average, down from 2.5 s; a maximum duration was also imposed. — [Wowhead blue tracker, D4 1.5.0 notes](https://www.wowhead.com/diablo-4/blue-tracker/news/us/diablo-iv-1-5-0-patch-notes-24123440)
- Diablo IV patch 1.1.3 reduced monster chill application (e.g., Cold Spider) and other CC durations, after player complaints about being locked down. — [ComicBook](https://comicbook.com/gaming/news/diablo-4-update-1-1-3-crowd-control-full-patch-notes/); [Icy Veins](https://www.icy-veins.com/d4/news/official-diablo-4-patch-1-1-3-notes/)
- Diablo IV 2.5 example of freeze payoff: freezing an enemy can give a 25-45% chance to make them Vulnerable for 3 s. — [Wowhead blue tracker 2.5](https://www.wowhead.com/diablo-4/blue-tracker/news/eu/diablo-iv-patch-notes-2-5-diablo-iv-blizzard-news-24244466)
- Path of Exile Chill: slows action speed; strength depends on cold damage relative to the enemy's ailment threshold; cap 30% (40% with passives), minimum 5%, base duration 2 s. — [PoE Wiki: Chill](https://www.poewiki.net/wiki/Chill)
- Path of Exile Freeze: immobilizes the target; duration determined by cold damage relative to target life; bosses can have minimum action speed so they are not fully stopped. — [PoE Wiki: Freeze](https://www.poewiki.net/wiki/Freeze)
- Genshin Impact Frozen: a reaction (Cryo + Hydro) that deals no damage itself but immobilizes; duration formula = 2*sqrt(5 * FreezeGauge * (1 - FreezeRes) + 4) - 4 seconds, where FreezeGauge = 2*min(aura, trigger) — i.e., diminishing returns (square-root) on bigger applications. — [Genshin Wiki: Frozen](https://genshin-impact.fandom.com/wiki/Frozen)
- Genshin Freeze Resistance examples: 40%, 50%, 80%, 90% for certain enemies; most bosses are immune; some enemies are immune while shielded or in special states. Characters are immune during burst i-frames. — [Genshin Wiki: Frozen](https://genshin-impact.fandom.com/wiki/Frozen)
- Genshin Shatter: a Blunt or Geo hit on a frozen target ends the freeze and deals bonus physical damage; the hit's poise damage first consumes freeze aura, and shatter only triggers if aura remains. — [Genshin Wiki: Frozen](https://genshin-impact.fandom.com/wiki/Frozen)
- Genshin ice on water: Cryo freezes water into walkable ice for 2.5 s per gauge unit (1U = 2.5 s, 2U = 5 s, cap 8 s). — [Genshin Wiki: Frozen](https://genshin-impact.fandom.com/wiki/Frozen)
- Genshin players break free from freeze by mashing inputs; a 2022 article covers a "strategy to make breaking free easier" from chain-freezes (article body could not be extracted). — [DualShockers](https://www.dualshockers.com/genshin-impact-player-finds-strategy-to-make-breaking-free-easier/); players also requested a dedicated "mash attack" keybind for accessibility — [HoYoLAB](https://www.hoyolab.com/article/119601)

### Inferences
- Recommended model for a 1v1 stickman fighter (design proposal): Chill meter 0-100. Each ice blade adds ~12-20 chill; at 1-99 apply a flat 20-30% move/attack slow (flat like D4 per the forum player's observation, capped like PoE's 30%). At 100 -> Freeze for 1.0-1.5 s (Diablo's 1.5 s average for hard CC on players is a good ceiling), then meter resets and target gets ~3 s freeze immunity (prevents chain-freeze, the main complaint in Genshin/D4).
- Break-free: each button press removes ~0.1 s (or 8-10% of remaining) freeze; cap the reduction so mashing helps but isn't mandatory.
- Diminishing duration: borrow Genshin's square-root shape so stacking more ice yields less extra freeze.
- Shatter payoff: a heavy/blunt hit on a frozen target ends the freeze early with bonus damage + big shard burst VFX — rewards the attacker and frees the victim (self-limiting combo).
- Chill decay: drain meter ~25/s after 2 s without new chill (PoE base chill 2 s as reference).
- Bosses/super-armor states: give freeze resistance (40-90% duration reduction per Genshin) rather than full immunity, or convert freeze to a heavy slow.

### Gaps
- Exact D4 freeze duration on monsters and per-stack chill decay were not published in sources reached.
- PoE exact freeze formula (damage % of threshold -> seconds, max 3 s) was not visible in the trimmed summary; only the qualitative relation is cited.
- No fighting-game (1v1) freeze implementation data was found; fighting games rarely use long hard freezes.

## What VFX/geometry make ice blades and shatter look good with simple primitives?

### Takeaway
Ice reads through: elongated faceted geometry, cyan/white palette with a bright fresnel rim, partial transparency, a spawn "puff" and a shatter burst into many small shards. Three.js can do this cheaply with a custom fresnel/rim ShaderMaterial on low-poly geometry; MeshPhysicalMaterial transmission looks better but is costly.

### Cited Findings
- Fresnel/rim shader in Three.js: rim = 1 - max(0, dot(normal, viewDir)); rim = pow(rim, rimPower) * rimIntensity; added to a dark base color. Example uniforms: rimColor 0x00ffff (cyan), rimPower 3.0, rimIntensity 1.5. Lower power (~2) = wide soft glow; higher = tight edge. — [Three.js Roadmap: Rim Lighting Shader](https://threejsroadmap.com/blog/rim-lighting-shader)
- Ready-made fresnel material for Three.js with controllable intensity/power/bias. — [OtanoStudio/Fresnel-Shader-Material (GitHub)](https://github.com/OtanoStudio/Fresnel-Shader-Material); glow/aura shaders using fresnel — [ShaderFrog](https://shaderfrog.com/threejs-shaders/glow)
- Material.onBeforeCompile lets you inject shader chunks (e.g., add fresnel) into built-in materials instead of writing a full ShaderMaterial. — [Three.js docs](https://threejs.org/docs/#api/en/materials/Material.onBeforeCompile)
- MeshPhysicalMaterial is documented as more expensive than MeshStandardMaterial; users report significant performance drops using it for glass-like semi-transparent meshes; transmission resolution is a known issue. Clearcoat is suggested for special glossy materials. — [three.js forum: cost](https://discourse.threejs.org/t/meshphysicalmaterial-can-i-measure-how-much-more-expensive-it-is/60398/2); [forum: perf drop](https://discourse.threejs.org/t/adding-meshphysicalmatreial-to-create-a-glass-like-semi-transparent-material-drops-the-the-performance/29073); [forum: clearcoat tip](https://discourse.threejs.org/t/tips-on-recreating-this-specific-material/40443); [forum: transmission resolution](https://discourse.threejs.org/t/how-to-increase-the-resolution-of-elements-transmitted-through-transmission/68907/5)
- Professional ice FX are built from procedurally generated individual crystals plus a central crystal cluster (Houdini -> UE5). — [ArtStation: Shattered Ice Magic](https://www.artstation.com/artwork/Xg2AgD)
- Stylized FX materials commonly use eroding/dissolving patterns for spawn and despawn. — [CGHow: Stylized FX Material](https://cghow.com/stylized-fx-material-in-ue5-tutorial/); ice-specific Niagara tutorial — [CGHow: ICE FX](https://cghow.com/ice-fx-in-ue5-3-niagara-tutorial/)
- DMC's summoned swords: spectral, tinted, appear in a smoke puff, shatter into a puff on impact. — [DMC Wiki](https://devilmaycry.fandom.com/wiki/Summoned_Swords)

### Inferences (implementation recipe, design proposal)
- Blade geometry: `OctahedronGeometry(0.15)` scaled (0.25, 1.8, 0.08) gives a diamond blade; or `ConeGeometry(0.08, 1.2, 4)` (4 radial segments = faceted) for spears/spikes; add a small flattened box crossguard for a "sword". Use `flatShading: true` so facets catch light.
- Material: cheap path = MeshStandardMaterial (color #9fe8ff, emissive #3aa8ff at ~0.4, roughness 0.1, metalness 0, transparent, opacity 0.75-0.85) + fresnel injected via onBeforeCompile (rimColor white/cyan, power 2-3). Add a second, slightly larger back-face additive mesh for glow. Use `depthWrite: false` on transparent parts to avoid sorting artifacts.
- Use InstancedMesh for the blade volley and shard bursts (one draw call for dozens of shards).
- Spawn: scale from 0 to 1 over ~0.12 s with an overshoot (1.15 -> 1.0), plus a small ring/sigil (RingGeometry, additive) and 6-10 white sparkle points; optional dissolve via alpha.
- Flight: thin additive trail (stretched plane or Line) and occasional frost particles; slight spin around the long axis.
- Impact/shatter: hide blade, spawn 8-20 instanced tetrahedron shards (TetrahedronGeometry 0.03-0.08) with random outward velocity + gravity, fade over 0.4-0.7 s; a quick white flash sprite; a low cold-mist puff (soft round sprite, additive, slowly expanding, 0.6-1 s); hitstop 40-80 ms.
- Ground spikes: cluster of 3-7 cones rising from the ground with staggered delay (20-40 ms each), random tilt 10-25 deg, a pale circular decal (transparent plane with radial gradient texture, polygonOffset) that fades over 2-3 s.
- Frozen target: overlay the stickman with a translucent cyan box/crystal shell (or tint limbs to pale blue + fresnel), freeze animation mixer timeScale = 0; on break, shatter the shell with the same shard burst.
- Chilled target: pale-blue tint lerped by chill %, small frost particles drifting off limbs, animation timeScale reduced by the slow %.
- Telegraphing: brief ground marker or aim line before the volley fires helps readability.

### Gaps
- No public Three.js-specific ice-blade breakdown or RealTimeVFX thread was successfully read; recipe above is synthesized from general shader sources.
- 80.lv ice breakdowns were not reached.

## How do players counter a volley (dodge timing, block, deflect)?

### Takeaway
Counterplay is built into the staging: telegraphed hover, short-range triggers, finite blade counts, and losing blades to terrain. Sources describe Glintblade's blades as dangerous mostly to approaching melee players, and DMC communities discuss which moves deflect Vergil's summoned swords, implying deflection is a recognized counter.

### Cited Findings
- Glintblade Phalanx only fires when a foe approaches close to melee range, so it mainly threatens attackers who close in; blades are lost if the caster runs into walls/ceilings. — [Elden Ring Fandom](https://eldenring.fandom.com/wiki/Glintblade_Phalanx)
- Magic Glintblade's delay is adjustable by charging, which is used to throw off opponents' dodge timing. — [Fextralife](https://eldenring.wiki.fextralife.com/Magic_Glintblade)
- DMC players discuss "what moves can deflect Vergil's summoned swords most reliably," indicating melee attacks/deflects can cancel incoming summoned swords. — [Reddit r/DevilMayCry](https://www.reddit.com/r/DevilMayCry/comments/dx6to0/what_moves_can_deflect_vergils_summoned_swords/) (title only; thread contents not read)
- Gate of Babylon: one weapon type arcs behind the target to strike an unguarded side — illustrating that curved/flank shots defeat frontal blocks. — [TYPE-MOON Wiki](https://typemoon.fandom.com/wiki/Gate_of_Babylon)
- Genshin: characters are freeze-immune during burst i-frames — invulnerable actions as a hard counter. — [Genshin Wiki: Frozen](https://genshin-impact.fandom.com/wiki/Frozen)

### Inferences
- Counter toolkit (design proposal):
  - Dodge: straight, launch-locked blades fired in sequence let a perpendicular dash avoid the whole stream if timed after the first launch; give dashes ~0.2 s i-frames.
  - Block: blocking absorbs blades with chip damage and reduced chill (e.g., 50%), but each blocked blade drains guard so long volleys can guard-break.
  - Deflect/parry: a well-timed strike (~0.1-0.15 s window) shatters the incoming blade (reuse shatter VFX); optionally a "perfect parry" reflects it.
  - Destroying blades during hover: let attacks hit hovering blades to pop them, punishing long hover times.
  - Close the distance: summoning has start-up; rushing during the summon is the classic counter. Orbit-ring variants (Spiral Swords) cover this weakness at the cost of meter.
  - Terrain/line-of-sight: blades break on walls (Glintblade precedent).
- Fairness levers: cap active blades per caster, give chill immunity after a freeze, and make the encircle variant's ring visible before convergence.

### Gaps
- No primary-source frame data on DMC deflect windows or Elden Ring dodge windows vs blades.
- Fighting-game-specific (1v1 versus) projectile-volley design articles were not found in this session.
