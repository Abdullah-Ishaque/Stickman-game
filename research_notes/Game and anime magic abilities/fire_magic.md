# Thrown Fire Magic (Fireballs, Fire Projectiles, Fire Volleys) in Action Games and Anime

Scope: design patterns for casting, projectile behavior, VFX, audio, and balance of thrown fire spells, aimed at an original browser-based 3D stickman fighter (Three.js). Everything below is described generically; no characters or art should be copied.

Note on sources: wiki pages (Fextralife, Fandom, SuperCombo) are fan-maintained but are the standard references for these games. Frame numbers assume 60 fps (1 frame = 16.7 ms).

---

## 1. What cast/throw animations and poses make a fireball feel powerful (anticipation, charge, release, follow-through)?

### Takeaway
Powerful fire throws share a four-beat structure: a visible gather (breath in, hands drawn back or together, fire forming at hands/mouth), an optional hold/charge that grows the fire, a sharp linear release (palm thrust, punch, or exhale) and a committed recovery where the caster is vulnerable. Anime and fighting games both tie the gesture to the body (breath, punches, kicks, snaps), which reads well even on a stickman silhouette.

### Cited Findings
- **Fighting-game palm thrust:** the classic "surging punch" focuses energy into the palms, and the palms are thrust outward toward the target to release the wave; the user is "usually immobilized for a short time after performing this move, leaving them vulnerable." — [Street Fighter Wiki: Hadoken](https://streetfighter.fandom.com/wiki/Hadoken)
- **Concrete startup/recovery numbers (SF6 basic fireball):** Light 16f startup / 31f recovery; Medium 14f / 33f; Heavy 12f / 35f; enhanced (meter) version 12f / 28f. Faster projectile = shorter startup but *longer* recovery. In ms: startup 200-267 ms, recovery 470-580 ms. — [SuperCombo Wiki: SF6 Ryu](https://wiki.supercombo.gg/w/Street_Fighter_6/Ryu)
- **Super version:** 7f startup (with invulnerability frames 1-8) but 79f recovery (~1.3 s), -24 on block — big payoff, huge whiff/block punish. — [SuperCombo Wiki: SF6 Ryu](https://wiki.supercombo.gg/w/Street_Fighter_6/Ryu)
- SF6 note: fireball recovery is counted from the first active frame; a short "extended hurtbox" (the arm sticking out) makes the caster harder to counter-poke during startup. — [SuperCombo Wiki: SF6 Ryu](https://wiki.supercombo.gg/w/Street_Fighter_6/Ryu)
- **Elden Ring-style "sling" fireball:** creates and throws a ball of fire; charging (holding the cast) enhances potency and makes the ball explode; damage multiplier goes from 2.02x to 2.55x when charged; notably has no magic sigil/circle when cast — it is a pure throwing motion. — [Fextralife: Flame Sling](https://eldenring.wiki.fextralife.com/Flame_Sling)
- **Dragon's Dogma 2 incant model:** press once to begin incanting (chanting/channel phase), press again to release, and the caster can change direction while casting. — [Fextralife: High Flagration](https://dragonsdogma2.wiki.fextralife.com/High_Flagration)
- **Ninja hand-seal + exhale (Naruto fire style):** the user performs a sequence of hand seals, draws energy from the mouth into the chest, then exhales a stream/sphere of fire; different seal sequences are shown across the series (e.g., 3 seals: Boar, Horse, Tiger; or 5 seals). — [Narutopedia](https://naruto.fandom.com/wiki/Fire_Release:_Great_Fireball_Technique); [Jutsu Wiki](https://animemagics.fandom.com/wiki/Katon_%E2%80%A2_Gokakyu_no_Jutsu); [Neoseeker Naruto Wiki](https://naruto.neoseeker.com/wiki/Fire_Release_Techniques) (lists it as short range 0-5 m)
- **Inhale-then-roar (Fairy Tail dragon slayer):** the user inhales, gathers fire in the mouth, then releases it as a blast; variants include a long continuous wall of flame and small concentrated shots whose trajectory can be steered. A two-handed variant ignites both hands and brings them together to create an explosion (anime: a large thrown fireball). — [Fairy Tail Wiki: Fire Dragon's Roar](https://fairytail.fandom.com/wiki/Fire_Dragon%27s_Roar); [Fairy Tail Wiki: Natsu Dragneel](https://fairytail.fandom.com/wiki/Natsu_Dragneel)
- **Martial-arts firebending (Avatar: The Last Airbender):** based on Northern Shaolin kung fu, "an external style that uses long, aggressive techniques that explode and drive through the opponent," emphasizing kicks; power comes from breath control; fire can be fired from punches/kicks, and fire jabs can shoot down incoming attacks; fire breathing mixes lung air with flame for a wider, hotter blast. — [Avatar Wiki: Firebending](https://avatar.fandom.com/wiki/Firebending)
- Firebending pose vocabulary: "long, extended stances, linear punches, high kicks, and dynamic footwork." — [Pinterest summary of Northern Shaolin firebending](https://www.pinterest.com/ideas/northern-shaolin-kung-fu-firebending/933140600359/) (low-quality aggregator; consistent with Avatar Wiki)
- **Snap ignition (Fullmetal Alchemist):** a finger snap with special gloves creates a spark; the caster then manipulates oxygen concentration so the flame travels to the target — minimal gesture, instant release. — [Adult Swim Wiki: Roy Mustang](https://adultswim.fandom.com/wiki/Roy_Mustang); [FMA Database Wiki](https://fullmetal-alchemist-database.fandom.com/wiki/Roy_Mustang)
- **Overhead meteor hurl (Jujutsu Kaisen):** the "maximum" technique generates a gigantic flaming meteor (gathered from melted debris) that the caster hurls at the target; also small flying "ember insect" projectiles that make a loud noise on impact and detonate into a flaming explosion. — [JJK Wiki: Jogo](https://jujutsu-kaisen.fandom.com/wiki/Jogo); [JJK Wiki: Maximum: Meteor](https://jujutsu-kaisen.fandom.com/wiki/Maximum:_Meteor); [DeviantArt description](https://www.deviantart.com/kirito352/art/Maximum-Meteor-%28Jujutsu-Kaisen%29-1194531276)
- VFX feedback: fire should originate in front of the source (the bright glow surrounded by fire particles), not spawn behind it; artists add a "build-up" (cast) effect and an impact effect as separate stages. — [RealTimeVFX: Fireball feedback thread](https://realtimevfx.com/t/fireball-looking-for-feedback/17737)

### Inferences
- A practical cast archetype list for a stickman: (a) **palm push** (both hands back at hip, thrust forward; 12-16f startup), (b) **sling/overhand throw** (one arm wound back like a pitcher, fire forms in hand; charge-able), (c) **breath/roar** (lean back, chest expands, head snaps forward), (d) **snap** (fast, tiny gesture; low damage or needs a spacing/aim tradeoff), (e) **kick/punch-fired** (fire leaves the striking limb; good for combo-integrated fireballs), (f) **overhead meteor** (both arms up, sphere grows above head, two-handed slam/throw; long charge, giant payoff).
- Animation beats in a stickman rig: anticipation = pull limbs opposite to throw direction + crouch 5-10%; charge = hold pose with small tremble, fire sphere scales up; release = 2-4 frames snap to full extension with smear/stretch; follow-through = overextended arm, slight forward lean, recover over ~0.5 s. Tying fire size to pose (hands apart = bigger ball) gives a free telegraph.
- Faster-projectile-means-longer-recovery (SF6) is a clean rule to copy for variants.

### Gaps
- No primary-source (GDC/animator) article on fireball cast animation timing was found in this session; the generic anticipation/follow-through advice is from general animation principles, not a cited source.
- Exact cast timings for Elden Ring / Dark Souls pyromancies (in frames) were not found on the pages consulted.

---

## 2. What projectile variants exist (single fast shot, charged big ball, 3-shot spread, arcing lob, rapid barrage) and how are they balanced?

### Takeaway
Games build fire kits from a small set of axes — speed, size/hit count, trajectory (straight vs arc vs steered), detonation (single hit vs explosion/AoE vs lingering ground fire), and charge — and balance them by trading speed for recovery, power for wind-up/cost, and AoE for damage falloff or slow travel.

### Cited Findings
- **Speed tiers as a mix-up:** light/medium/heavy versions travel at 0.055 / 0.070 / 0.085 units per frame (SF6 internal units), enhanced version 0.112 (2 hits), super 0.15 (5 hits), empowered super 0.24 (8 hits, "almost like a laser beam"). Ratio slow:fast ≈ 1:1.55; super ≈ 2.7x the slow one. Mixing speeds "makes it harder for the opponent to navigate" and throws off parry timing. — [SuperCombo Wiki: SF6 Ryu](https://wiki.supercombo.gg/w/Street_Fighter_6/Ryu)
- Slow version is the safest (best on-block advantage, +2 on hit / -5 on block) because the caster recovers while it is still traveling; fast version is most unsafe up close (-9 on block). — [SuperCombo Wiki: SF6 Ryu](https://wiki.supercombo.gg/w/Street_Fighter_6/Ryu)
- **Multi-hit/priority:** the enhanced fireball hits twice for knockdown; super-level projectiles dissipate any non-super projectile through a "fireball priority system" but get slowed during the clash. — [SuperCombo Wiki: SF6 Ryu](https://wiki.supercombo.gg/w/Street_Fighter_6/Ryu); [Street Fighter Wiki: Hadoken](https://streetfighter.fandom.com/wiki/Hadoken)
- **Damage falloff over distance:** in some entries (Alpha/Zero), fireballs lose damage the further they travel, down to 1 damage for a lingering slow one — reduces full-screen zoning threat. — [Street Fighter Wiki: Hadoken](https://streetfighter.fandom.com/wiki/Hadoken)
- **Charge-to-explode:** a held cast increases damage (~+26%: 2.02x to 2.55x) and turns a contact fireball into an exploding one; low cost (11 FP, 22 stamina). It is considered "stable" because of its cast and projectile speed, but is out-damaged ~26% by another fire spell that adds %-based damage. — [Fextralife: Flame Sling](https://eldenring.wiki.fextralife.com/Flame_Sling)
- **Dark Souls 3 pyromancy family** shows a clean ladder: Fireball (10 FP), Fire Orb ("giant fire orb", 14 FP), Bursting Fireball ("exploding fireball", spread), Great Chaos Fire Orb, Fire Surge ("constant stream of fire"), Fire Whip (manually manipulated flame), Firestorm (pillars around caster), Great Combustion ("giant flame in hand", close-range burst, 20 FP), Black Fire Orb. — [Fextralife DS3: Pyromancies](https://darksouls3.wiki.fextralife.com/Pyromancies)
- **Arcing lob + lingering ground hazard:** the chaos fireball has "medium windup, heavy arc," high damage plus 1-2 follow-up ticks of about 33% of the initial hit (player opinion); the DS2 version leaves a short-lasting lava pool. — [Reddit r/darksouls3](https://www.reddit.com/r/darksouls3/comments/4ezl0d/my_thoughts_on_pyromancy_in_ds3/); [DS2 wiki.gg: Great Chaos Fireball](https://darksouls2.wiki.gg/wiki/Great_Chaos_Fireball); popular in PvP "due its high damage, good area of effect" — [Dark Souls Fandom](https://darksouls.fandom.com/wiki/Great_Chaos_Fireball)
- **Spread volley via element combination (Magicka-style):** fire alone gives a spray; combining "spray then projectile" was proposed/used to create a fan of projectiles, where charging normally narrows a spread. — [Paradox forum: Magicka 2](https://forum.paradoxplaza.com/forum/threads/magicka-2.596410/); [Steam guide: How To Magicka](https://steamcommunity.com/sharedfiles/filedetails/?l=romanian&id=118999253)
- **Channel/jet variant:** incant then release a powerful jet of flame; direction can be adjusted while casting. — [Fextralife: High Flagration](https://dragonsdogma2.wiki.fextralife.com/High_Flagration)
- **Burn/DoT add-on:** Diablo IV fireball upgrade adds 30% extra damage over 4 seconds; builds note fireball "applies burn and has a large radius." — [Diablo 4 Fextralife: Damage Over Time (Fireball)](https://diablo4.wiki.fextralife.com/Damage_Over_Time_(Fireball)); [Mobalytics build](https://mobalytics.gg/diablo-4/builds/sorcerer-fireball-illuminator)
- **Elemental interaction:** Genshin Impact's fire (Pyro) reacts with other elements (e.g., 1.5x/2x multipliers for Vaporize/Melt; Burning = fire DoT on grass/dendro; Overloaded = explosion with electro). — [Genshin Impact Wiki: Elemental Reaction](https://genshin-impact.fandom.com/wiki/Elemental_Reaction); [Rock Paper Shotgun](https://www.rockpapershotgun.com/genshin-impact-elemental-reactions)
- **Anime volley/swarm and homing patterns:** small flying fire "insects" that detonate on impact (swarm); steerable small breath shots hitting several targets one at a time; ground-punch summoning multiple fire pillars under the target; rapid flaming punches each causing an explosion. — [JJK Wiki: Jogo](https://jujutsu-kaisen.fandom.com/wiki/Jogo); [Fairy Tail Wiki: Natsu](https://fairytail.fandom.com/wiki/Natsu_Dragneel)
- **Cost-of-power framing:** the strongest combined fire/lightning breath "completely drain[s] him of all his Magic Power" after one use — a narrative version of a full-meter super. — [Fairy Tail Wiki: Natsu](https://fairytail.fandom.com/wiki/Natsu_Dragneel)

### Inferences
- Suggested variant set for the stickman game, each with an explicit tradeoff:
  1. **Quick bolt** – small, fast, low damage, short startup (~12f), long-ish recovery; spammable but limited to 1 on screen (fighting-game convention).
  2. **Slow orb** – slower, safer (caster recovers first), good for advancing behind it.
  3. **Charged sphere** – hold 0.3-1.5 s; tiers at e.g. 33/66/100% charge change size, damage (+25-60%), and add explosion radius at max; movement slowed or locked while charging; can be interrupted.
  4. **3-shot fan** – 3 smaller projectiles at about ±15° (inference, not sourced), each ~40% damage; good vs. sidestep, weak vs. block.
  5. **Arcing lob** – gravity-affected, lands at target ground position, leaves a 2-4 s burning patch; heavy arc = good over cover/shields, slow to arrive.
  6. **Rapid barrage** – 4-8 small shots over ~1 s while rooted; total damage high but each shot low and caster is a sitting target.
  7. **Meteor/ultimate** – meter-gated, long telegraph (big sphere above head), huge AoE.
- Homing should be weak (turn-rate limited, e.g., a few degrees per frame) so lateral dodges still work; tune by angular velocity, not snapping to target.
- In 3D, fan spreads and lobs replace the 2D "jump over the fireball" counter.

### Gaps
- SF6 "projectile speed" units are not documented on the page (likely screen units per frame); only the ratios are reliable.
- Didn't find concrete projectile speeds (m/s) for Elden Ring/Dark Souls/Diablo; fan angles and homing turn rates are inferences.

---

## 3. What layered VFX make fire look convincing in real-time (particle layers, colors over lifetime, additive blending, light flashes)? WebGL/Three.js tips

### Takeaway
Convincing real-time fire is built from stacked layers — a bright hot core, flame/flicker sprites, a trail, rising smoke, flickering embers, a dynamic light, and (optionally) heat distortion — with soft-edged sprites that fade/scale in and out, a white→yellow→orange→grey color ramp, a bright tip (leading edge) for readability, and noise on paths. In Three.js, additive blending on point/sprite particles plus a PointLight flash gets most of the way there cheaply.

### Cited Findings
- **Layer order:** "First layer is fire, then smoke, then embers and finally background warping" (heat distortion). — [Kristina, VFX Fire, Smoke and Embers](https://animatedbykristina.wordpress.com/2019/05/01/vfx-fire-smoke-and-embers/)
- **Readability:** for games, the tip/leading edge should be "at focus and strongest contrast" so the impact point is easy to see. — [RealTimeVFX thread](https://realtimevfx.com/t/fireball-looking-for-feedback/17737)
- **Color over lifetime:** e.g., white → yellow → orange → smoky grey. — [RealTimeVFX thread](https://realtimevfx.com/t/fireball-looking-for-feedback/17737)
- **Hide the particles:** a viewer "shouldn't know it's constructed with particles"; fade sprites in or ramp up size instead of popping; opacity should fall off at sprite edges and visibility is built by layering; on death ramp size up and opacity down quickly to hide outlines. — [RealTimeVFX thread](https://realtimevfx.com/t/fireball-looking-for-feedback/17737)
- **Noise on the path:** "things moving in a perfectly straight path look artificial; things moving in a noisy path look organic." — [RealTimeVFX thread](https://realtimevfx.com/t/fireball-looking-for-feedback/17737)
- **Smoke rises:** hot air goes up, so smoke behind the fireball should drift upward rather than in all directions. — [RealTimeVFX thread](https://realtimevfx.com/t/fireball-looking-for-feedback/17737)
- **Embers:** should be as bright as the fire at spawn, larger than you think (they vanish at distance/through mipmapping), and flicker in brightness via a curve. — [RealTimeVFX thread](https://realtimevfx.com/t/fireball-looking-for-feedback/17737)
- **Style is open:** "there's no 'right' way" — e.g., a heavy black smoke trail is a valid stylistic choice. — [RealTimeVFX thread (search excerpt)](https://realtimevfx.com/t/fireball-looking-for-feedback/17737)
- **Full effect has 3 stages:** build-up (cast), projectile, impact. — [RealTimeVFX thread](https://realtimevfx.com/t/fireball-looking-for-feedback/17737)
- **Three.js additive blending:** "AdditiveBlending is the secret to the fire effect — overlapping" particles add their colors together; a 2000-particle BufferGeometry + custom shader ran at 60 fps on desktop (with a CSS fallback on mobile). — [perkun.eu Three.js fire tutorial](https://perkun.eu/en/blog/en-2025-06-16-threejs-particle-fire-hero/)
- AdditiveBlending gives a glowing look good for fire; use NormalBlending for things like smoke. — [Tiger's Place: Particle System in Three.js](https://tigerabrodi.blog/building-a-particle-system-in-three-js-from-scratch)
- Fire fountain tutorial uses BufferGeometry + additive blending with live sliders. — [Shane Brumback tutorial](https://www.shanebrumback.com/tutorials/how-to-program-a-fire-fountain-particle-system.html)
- **Volumetric option:** a back-faced box ray-marches emission with no absorption, drawn additively ("fire emits light but barely absorbs it"), so the flame brightens whatever is behind it. — [threejsdemos: Volumetric Fire Shader](https://threejsdemos.com/demos/shaders/fire)

### Inferences (Three.js implementation recipe)
- **Core:** small emissive sphere (MeshBasicMaterial, white-yellow) + 1-2 camera-facing glow sprites (radial gradient texture, AdditiveBlending, depthWrite:false) slightly pulsing in scale (±10% at ~8-12 Hz) for flicker.
- **Flame body:** 20-60 short-lived additive sprites spawned at the ball, velocity opposite travel + upward drift + noise; lifetime 0.2-0.5 s; size grows, opacity falls; color ramp white→yellow→orange→dark red.
- **Trail:** either spawn the same sprites behind it (cheap) or a ribbon (stretched quad strip from last N positions) with additive gradient.
- **Smoke:** NormalBlending, dark grey, lifetime 0.8-1.5 s, rises and expands, spawned behind the flame layer at a lower rate. Render after additive layers or sort carefully; keep depthWrite:false on all particle materials.
- **Embers:** THREE.Points with tiny bright additive points, random velocity + gravity/upward buoyancy, flicker via per-particle sine of a random phase in the shader.
- **Light:** one PointLight attached to the projectile (orange, intensity flicker), plus a short bright PointLight spike on cast and on impact (decay over ~100-200 ms). Limit simultaneous dynamic lights (each adds cost to every lit material) — pool 2-4 lights and reuse.
- **Impact:** expanding additive shockwave ring (flat ring mesh scaling 0→radius over ~150-250 ms, fading), burst of 30-80 sparks, smoke puff, a decal (dark radial-gradient plane on the ground, polygonOffset to avoid z-fighting) that fades over several seconds for scorch marks.
- **Heat shimmer:** a post-processing distortion pass (EffectComposer + noise-offset UV shader masked by a screen-space blob) is optional and the most expensive layer; skip on low-end.
- **Bloom:** UnrealBloomPass makes additive cores read as hot; tune threshold so only fire exceeds it.
- **Performance:** pool particle objects; use one BufferGeometry per emitter type with per-particle attributes updated in a shader rather than many Sprite objects; cap total particles (e.g., a few thousand) for browsers.

### Gaps
- No specific RealTimeVFX/80.lv breakdown with exact particle counts or lifetimes for a game fireball was retrieved; numbers in the inference list are starting points, not sourced.
- Heat distortion implementation specifics for Three.js were not sourced in this session.

---

## 4. What counterplay makes projectile magic fair in a melee-focused fighter? (plus audio cues and burn DoT)

### Takeaway
Fair fire magic is readable (clear wind-up and bright leading edge), punishable (recovery frames, rooting while charging), and answerable by several defenses — block, dodge/sidestep, jump/arc over, counter-projectile clash, parry/deflect, and projectile-invulnerable advancing moves — with resource costs and on-screen limits to stop spam. Burn DoT should be modest and cleansable/time-limited.

### Cited Findings
- **Fireballs force action, creating openings:** they control space; the opponent must block, jump, or use a special to counter, letting the thrower counter that response. — [Street Fighter Wiki: Hadoken](https://streetfighter.fandom.com/wiki/Hadoken)
- **Counter-projectile clash:** firing your own projectile negates an incoming one; stronger tiers beat weaker ones, and the stronger one is slowed by the clash. — [Street Fighter Wiki: Hadoken](https://streetfighter.fandom.com/wiki/Hadoken); [SuperCombo Wiki: SF6 Ryu](https://wiki.supercombo.gg/w/Street_Fighter_6/Ryu)
- **Recovery as the main counter:** basic fireballs have 28-35 frames of recovery; supers 79+ frames; fast fireballs are -9 on block up close, so close-range throwing is punishable. — [SuperCombo Wiki: SF6 Ryu](https://wiki.supercombo.gg/w/Street_Fighter_6/Ryu)
- **Projectile-invulnerable movement:** melee characters have advancing moves with "some projectile invulnerability" (e.g., spinning kick) to pass through fireballs. — [SuperCombo Wiki: SF6 Ryu](https://wiki.supercombo.gg/w/Street_Fighter_6/Ryu)
- **Jump-over window:** within about half-screen after a super freeze the opponent can't jump over — i.e., range determines whether evasion works. — [SuperCombo Wiki: SF6 Ryu](https://wiki.supercombo.gg/w/Street_Fighter_6/Ryu)
- **Distance falloff** reduces long-range zoning value. — [Street Fighter Wiki: Hadoken](https://streetfighter.fandom.com/wiki/Hadoken)
- **Interruptibility of slow casts:** players describe heavy fire incantations as having "long wind up, big fp cost, can easily be staggered out of it." — [YouTube incantation list (comment excerpt)](https://www.youtube.com/watch?v=oCB2drz3JAE)
- **Deflect with fire jabs / walls:** firebenders shoot down incoming attacks with fire jabs or raise walls of fire defensively. — [Avatar Wiki: Firebending](https://avatar.fandom.com/wiki/Firebending)
- **Elemental immunity/absorb as counter:** a fire-user who can eat external fire is immune to most flames — a model for an "absorb fire to gain meter" defensive mechanic. — [Fairy Tail Wiki: Natsu](https://fairytail.fandom.com/wiki/Natsu_Dragneel)
- **Burn DoT magnitude example:** +30% of direct damage over 4 s (Diablo IV upgrade); lingering chaos-fire ticks of ~33% of the hit (player estimate, DS3). — [Diablo 4 Fextralife](https://diablo4.wiki.fextralife.com/Damage_Over_Time_(Fireball)); [Reddit r/darksouls3](https://www.reddit.com/r/darksouls3/comments/4ezl0d/my_thoughts_on_pyromancy_in_ds3/)
- **Audio cue on impact:** the swarm projectiles produce a loud noise upon impact before detonating. Signature fire attacks use a distinctive sound for the ignition (e.g., the finger-snap). — [JJK Wiki: Jogo](https://jujutsu-kaisen.fandom.com/wiki/Jogo); [FMA Database Wiki](https://fullmetal-alchemist-database.fandom.com/wiki/Roy_Mustang)
- **Hit feel:** "juice" — hit stop, screen shake, squash & stretch — changes perceived power with the same damage/art; heavier hits/crits should get stronger hit stop. — [Instagram gamedev post](https://www.instagram.com/p/DZaYeOBCsg3/); [Reddit r/gamedev hitstop thread](https://www.reddit.com/r/gamedev/comments/1uxokz1/why_does_hitstop_in_my_game_feel_so_bad/)

### Inferences
- **Counterplay toolkit for a 3D melee fighter:** (1) block reduces fire damage but adds chip + small burn chance; (2) dodge/sidestep with i-frames beats straight shots (hence fans/lobs exist); (3) perfect-timed melee strike or parry **reflects** the projectile back at reduced/equal speed (high-skill reward); (4) projectile clash cancels equal tiers; (5) a few dash/charge moves have projectile armor or invulnerability; (6) close-range throws are unsafe due to recovery.
- **Anti-spam:** limit to 1-2 active projectiles per player, mana/meter cost, cooldowns on charged/ultimate variants, and distance damage falloff.
- **Burn DoT:** 3-4 s, total ≈ 20-30% of the hit, refresh (not stack) on reapplication; visible flames on the burning stickman + orange screen tint/outline; rolling or dodging could extinguish early (inference, gives counterplay).
- **Telegraph checklist:** glow at the hand during startup (light flash), a rising charge sound that pitches up with charge level, distinct silhouette pose for each variant, and a bright leading edge on the projectile. For lobs, show a ground target circle/shadow where it will land.
- **Audio layering (inference):** cast = inhale/whoosh + crackle; charge = looping roar that rises in pitch/volume; travel = looped crackle with Doppler/3D panning (Three.js PositionalAudio); impact = low boom + crackle tail + debris; burn = soft crackle loop on the victim.
- **Impact juice:** 2-6 frames of hit stop scaling with charge level, small camera shake (amplitude scaled by charge, decaying over ~0.2-0.3 s), knockback away from explosion center.

### Gaps
- No GDC/design-talk source specifically on balancing projectile magic in 3D melee fighters was retrieved; most balance numbers come from 2D fighters (SF6) and Souls-like wikis.
- Audio design sources specific to fire spells (layering, frequencies) were not found; audio recommendations above are inferences.
- Frieren and Genshin character-specific fire spell details were not retrieved (only Genshin's elemental reaction system).
