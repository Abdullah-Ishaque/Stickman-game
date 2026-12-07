# Animation and Game Feel ("Juice") for a Procedural 3D Stickman Melee + Magic Fighter (Three.js)

Scope: techniques that make combat feel animated and physical, achievable with a procedurally posed rig (joint angles blended between keyframe poses, sine walk cycle), no animation files. Sources were gathered Dec 2026. Items under "Cited Findings" are sourced; items under "Inferences" are engineering recommendations derived from those sources plus standard practice. They are not quoted from a source.

---

## 1. Which techniques give the biggest perceived improvement for the least code in a procedural rig?

### Takeaway
The cheapest, highest-impact wins are: (1) hit-stop/freeze on contact; (2) trauma-based camera shake driven by smooth noise; (3) spring or bicubic interpolation between a small number of key poses instead of linear lerp; (4) body tilt toward acceleration/velocity; (5) a crouch spring reused for landings and impacts; (6) hit sparks and particles that stay in the world. Overgrowth showed that a full character moveset can come from about 13 keyframes plus procedural layers. That model fits this project's rig almost exactly.

### Cited Findings
**Overgrowth / David Rosen, "An Indie Approach to Procedural Animation" (GDC 2014 Animation Bootcamp)**
- The slide list shows the technique stack: idle pose, rotate toward velocity, acceleration tilt, rotate around center of mass, pass/reach poses plus a "stride wheel", multiple speeds, synchronized blend, linear vs **bicubic interpolation**, stand/crouch **spring**, synchronized spring, "Jump landing: just use crouch spring", anticipation plus angular momentum for flips, roll, IK refinement. The whole set uses **13 keyframes** (Idle, Moving, Roll, Jump, Flip). — [GDC 2014 slides PDF](https://media.gdcvault.com/GDC2014/Presentations/Rosen_David_Animation_Bootcamp_An.pdf)
- First-person section: keyframes, then linear interpolation, then **spring interpolation**, then **recoil spring**, then small actions. Closing principles: "Animation and code must work together", "Simple overlapping systems", "Keyframes focus on performance". — [GDC 2014 slides PDF](https://media.gdcvault.com/GDC2014/Presentations/Rosen_David_Animation_Bootcamp_An.pdf)
- The talk describes "simple procedural techniques to achieve interactive and fluid animations using very few key frames" (Overgrowth, Receiver, Black Shades). — [GameAnim summary](https://www.gameanim.com/2018/03/04/indie-approach-procedural-animation/); [Unity forum recap: "only 13 keyframes in total for everything"](https://discussions.unity.com/t/an-indie-approach-to-procedural-animation-gdc-video-talk/538228); video: https://www.youtube.com/watch?v=LNidsMesxSE
- Rosen's slides credit Rain World for tilts, "snake" movement, limb IK and tail physics. — [GDC 2014 slides PDF](https://media.gdcvault.com/GDC2014/Presentations/Rosen_David_Animation_Bootcamp_An.pdf). Rain World's own animation talk (Joar Jakobsson & James Therrien, GDC 2016 Animation Bootcamp) is described as "a standout example of procedural animation done well". — [Game Developer](https://www.gamedeveloper.com/art/video-animating-i-rain-world-i-and-its-many-squishy-stretchy-creatures); [GDC Vault](https://www.gdcvault.com/play/1023475/Animation-Bootcamp-Rainworld-Animation)

**Vlambeer / Jan Willem Nijman, "The Art of Screenshake" (INDIGO 2013)**
- The talk takes a boring platform shooter and makes it "juicy" with about 30 tweaks to animation and sound. — [Mary Rose Cook notes](http://notebook.maryrosecook.com/Theartofscreenshake,JanWillemNijman.html)
- Video chapter markers include bigger bullets, muzzle flash, faster bullets, permanence, **sleep (momentary pause when hitting enemy)**, strafing, more bass, bigger explosions, and even more permanence (smoke). A translated viewer summary says "sleep" pauses the game for about 20 ms on hit so the brain registers it. — [YouTube video page](https://www.youtube.com/watch?v=AJdEqssNZ-U)
- Design note from the talk: if the attack button is the player's main verb, "make pressing it as significant as possible". — [Mary Rose Cook notes](http://notebook.maryrosecook.com/Theartofscreenshake,JanWillemNijman.html)
- Example implementations include kickback on firing (offset 0.1 to 0.3 units) and "permanence" (shells/debris that persist about 10 s). — [Bloodirony Unity2D recreation](https://www.bloodirony.com/blog/the-art-of-screenshake-in-unity2d)

**"Juice it or lose it" (Martin Jonasson & Petri Purho)**
- Core techniques demonstrated: tweening (in-betweens), squash and stretch, screen shake, all applied to a Breakout clone "by only altering its surface". — [YouTube](https://www.youtube.com/watch?v=Fy0aCDmgnxg); [r/gamedev thread](https://www.reddit.com/r/gamedev/comments/u75rh/juice_it_or_loose_it_how_to_make_a_game_feel/)

**Hit-stop as the single most important melee cue**
- Hit-stop pauses the attack's smooth arc at the collision point. That sells the collision, gives the eyes a few frames to confirm it, and implies force. Games without it (Dark Souls 2 is the example given) feel weaker and make hits harder to read. Hit sparks also help by marking the contact point. — [CritPoints (Celia Wagar)](https://critpoints.net/2017/05/17/hitstophitfreezehitlaghitpausehitshit/)
- "When you feel like an attack is 'beefy', it's because of this." Hit-stop exists outside the startup/active/recovery count. — [Infil Fighting Game Glossary](https://glossary.infil.net/?t=Hitstop)

### Inferences
Priority order for this project, by impact per line of code:
1. **Global hit-stop** (about 10 lines): on a confirmed hit, set `hitstopTimer` and scale the attacker's and victim's animation/physics dt to 0 (or about 0.02×; see Sakurai below). Particles and camera keep running.
2. **Trauma camera shake** (about 20 lines): see Q2 for constants.
3. **Swap linear pose lerp for a critically damped spring per joint** (Rosen's "spring interpolation"). Each joint angle gets `vel += (target - angle) * k * dt; vel *= damping; angle += vel * dt`. Overshoot and settle then appear for free, which is the "follow-through/overlapping action" principle. Use a slightly lower stiffness on outer joints (forearm, hand, head) than on inner joints (upper arm, spine) to get overlapping action automatically.
4. **Root tilt**: lean the torso toward acceleration (Rosen's "acceleration tilt"). For example, `spineLean = clamp(accel * 0.04, -0.35, 0.35)` rad, smoothed by a spring.
5. **Crouch spring reuse**: landing, taking a hit, or casting a heavy spell all kick the same "compression" spring (hips down, knees bent), as Rosen does for jump landings.
6. **Permanence**: scorch decals, lingering dust, and fading ground cracks from heavy hits (Nijman).
7. **Squash/stretch on a stickman**: scale limb cylinders along their length by about 1.1–1.2 during the fastest swing frames, and squash the torso about 0.9 on landing. Keep volume roughly constant (scale the other axes by 1/sqrt(s)).

12 principles mapped to procedural levers (inferred):
- Anticipation: a wind-up key pose held briefly before the strike.
- Follow-through/overlap: spring overshoot plus per-joint stiffness lag.
- Slow in/slow out: ease curves on the pose blend.
- Arcs: interpolate the hand position along a curved path (or blend joint angles, which naturally produces arcs) rather than straight lines in world space.
- Exaggeration: overshoot the strike pose by 10–20% past the "real" target.
- Secondary action: head lag, scarf/cape chains.
- Squash/stretch: limb scaling.
- Staging: camera framing and zoom.

### Gaps
- No primary-source talk summary was found for God of War (2018), Hades, or Celeste combat feel with concrete numbers. Searches returned only forum opinions. The report writer should not attribute specific numbers to those games.
- The Rain World talk content (beyond Rosen's slide summary) was not retrieved in text form.

---

## 2. Concrete timing numbers (hit-stop frames, shake amplitude/decay, easing, anticipation)

### Takeaway
Hit-stop scales with damage. Light hits get about 3–6 frames, a typical mid hit about 8–15 frames at 60 fps, and there is a hard cap around 20–30 frames. Camera shake should use a trauma value in [0,1] that decays linearly, with output = trauma² or trauma³, applied through Perlin noise. In 3D, Eiserloh recommends rotation-only shake with a max of about 10° at full trauma. Fighting-game startup for fast normals is 3–8 frames, and heavies are slower.

### Cited Findings
**Hit-stop / hitlag numbers**
- Smash formulas, with d = damage %:
  - Melee: floor(d/3 + 3)
  - Brawl/Smash 4: floor(d·0.3846 + 5) × h
  - Ultimate: floor((d·0.65 + 6) × h)
  - A 15% move produces 8 frames (Melee), 10 (Brawl/Smash 4), or 15 (Ultimate).
  - Cap: 20 frames in Melee, 30 frames from Brawl onward.
  - Electric attacks multiply hitlag by 1.5×. Crouch-cancel multiplies it by 0.67×.
  - Marth's sword tip uses a 1.25× multiplier and the blade edge 0.7×.
  - Ryu/Ken use about 1.5× to evoke Street Fighter. Kazuya uses 0.2–0.6×.
  — [SmashWiki: Hitlag](https://www.ssbwiki.com/Hitlag)
- Hitlag freezes the attacker on the frame of contact and the victim on the first frame of the flinch, while shaking. Particle effects are not frozen. Projectiles do not freeze their thrower. Clashes and perfect shields exaggerate the hitlag. — [SmashWiki: Hitlag](https://www.ssbwiki.com/Hitlag)
- Street Fighter II: hit-stop froze both characters "for like 10 frames", which extended the 5-frame cancel window. This is the origin of the 2-in-1 cancel. — [CritPoints](https://critpoints.net/2017/05/17/hitstophitfreezehitlaghitpausehitshit/)
- Sakurai: both parties freeze for the same duration, and more damage means longer freeze. Projectiles get less hit-stop and electric attacks get more. A maximum cap exists. 3D fighters (Tekken, VF) and musou games (Dynasty Warriors) use little hit-stop. He would extend hit-stop in Smash if not for free-for-all, because frozen players can be hit by a third party. — [Sakurai Famitsu column, trans. Source Gaming](https://sourcegaming.info/2015/11/11/thoughts-on-hitstop-sakurais-famitsu-column-vol-490-1/)
- Vlambeer "sleep": about 20 ms pause on enemy hit, per a translated viewer summary of the talk. The exact value is a commenter's recollection (the talk's slide comment reads "sleep(20)"). — [YouTube comments](https://www.youtube.com/watch?v=AJdEqssNZ-U)
- An anime/video guide gives game-feel hit-stop of about 50–80 ms for heavy hits and 100–150 ms for critical hits. This is a secondary, uncited wiki-style source, so use it as a rough guideline. — [Slopcannon wiki](https://slop.cc/wiki/impact-frames-and-smears)

**Frame data conventions (startup / active / recovery)**
- Normals range from 3 frames startup (fastest) to roughly 12. Throws are 5 frames. Specials vary widely (3–60). — [r/StreetFighter frame data explainer](https://www.reddit.com/r/StreetFighter/comments/4avnvg/can_anyone_thoroughly_explain_frame_data_to_me/)
- "Most useful normals are in the 4-8 frame startup range", with sweeps and long pokes slower, and heavies slower still. — [Prima SFV guide](https://primagames.com/eguides/street-fighter-v-eguide/primer/reading-frame-data)
- SF6 light jab hitstun is about 13–18 frames (e.g., Ryu 5LP 14, E.Honda 2LP 17). — [SuperCombo SF6 Game Data](https://wiki.supercombo.gg/w/Street_Fighter_6/Game_Data)
- Hit-stop is counted separately from startup/active/recovery. The blocked-hit equivalent is "blockstop". — [Infil Glossary](https://glossary.infil.net/?t=Hitstop)

**Camera shake (Squirrel Eiserloh, GDC 2016 "Juicing Your Cameras With Math")**
- Keep "trauma" in [0,1]. Damage adds +0.2 or +0.5. Trauma decreases linearly over time. Shake = trauma² or trauma³, so trauma 0.30/0.60/0.90 produces 3%/22%/73% shake (cubic). — [Eiserloh slides](https://gdcvault.com/play/mediaProxy.php?sid=1023146)
- **In 3D, translational shake is "super lame/VERY BAD" and rotational shake is "nice". Use rotation only** (yaw/pitch/roll). In 2D, translation plus rotation works best. — [Eiserloh slides](https://gdcvault.com/play/mediaProxy.php?sid=1023146)
- Use Perlin (smoothed) noise, not white random. It feels better, works with pause and slow motion, has adjustable frequency, and is reproducible. Apply shake on top of the base camera each frame without mutating it. — [Eiserloh slides](https://gdcvault.com/play/mediaProxy.php?sid=1023146)
- Smoothed follow uses `x += (target - x) * w` with w = 0.01 (slow), 0.1 (fast), or 0.5 (very fast) at 60 fps. Multiply w by timeScale so it respects slow motion and pause. — [Eiserloh slides](https://gdcvault.com/play/mediaProxy.php?sid=1023146)
- Bevy's reference implementation of the talk uses:
  - TRAUMA_DECAY = 0.5/s (full trauma clears in 2 s)
  - EXPONENT = 2
  - MAX_ANGLE = 10° ("somewhat high but still reasonable")
  - MAX_TRANSLATION = 20 px (2D)
  - NOISE_SPEED = 20 (fast shake)
  - TRAUMA_PER_HIT = 0.4
  - Shake is applied after game logic and reset at the start of the next frame.
  — [Bevy 2D screen shake example](https://bevy.org/examples/camera/2d-screen-shake/)

**Hit-stop vibration details (Sakurai)**
- Victim and attacker both vibrate during hit-stop. Grounded characters vibrate horizontally and airborne characters vertically, so feet do not clip the floor. Hurtboxes stay static and only the visuals shake. Amplitude scales with camera distance. Amplitude starts large and shrinks linearly over the precomputed freeze duration. — [Sakurai column](https://sourcegaming.info/2015/11/11/thoughts-on-hitstop-sakurais-famitsu-column-vol-490-1/)
- During hit-stop, the victim blends over **4 frames** from the first flinch frame into a more painful "hurt" pose, so the frozen 3D pose does not look ambiguous. — [Sakurai column](https://sourcegaming.info/2015/11/11/thoughts-on-hitstop-sakurais-famitsu-column-vol-490-1/)
- The attacker keeps moving at a minuscule speed during hit-stop, a hidden slow-motion that is invisible frame to frame. It can be disabled per move. — [Sakurai column](https://sourcegaming.info/2015/11/11/thoughts-on-hitstop-sakurais-famitsu-column-vol-490-1/)
- Slow motion is a separate concept from hit-stop. — [Sakurai column](https://sourcegaming.info/2015/11/11/thoughts-on-hitstop-sakurais-famitsu-column-vol-490-1/)

### Inferences
Suggested starting table at 60 fps. These are tuning defaults derived from the Smash/SF ranges above, not sourced constants.

| Event | Hit-stop | Trauma add | Notes |
|---|---|---|---|
| Light melee hit | 3–5 f (50–80 ms) | +0.15 | victim vibrates horizontally |
| Medium hit | 7–10 f | +0.3 | |
| Heavy / finisher | 12–18 f | +0.5 | add impact frame + FOV punch |
| Spell projectile hit | 0–4 f on victim only | +0.2 | the caster does not freeze (Smash rule) |
| Elemental (lightning) | ×1.5 | | mirrors the Smash electric multiplier |
| Blocked hit | ~0.67× of hit | ×0.5 | "blockstop" |
| Hard cap | 20–30 f | 1.0 | Smash caps |

- **Formula**: `hitstopFrames = min(30, floor(damage * 0.65 + 6) * moveMultiplier)` is a direct adaptation of Ultimate's curve. Scale the damage units to your HP scale.
- **3D camera shake**: rotation only, with maxYaw/maxPitch about 3–4° and maxRoll about 5–10° at full trauma (Bevy's 10° is the upper bound). Use noise frequency 15–25 Hz-equivalent, decay 0.8–1.5/s for snappy fighting, and output trauma². In Three.js, apply it as an extra Euler on a child "shake" object of the camera rig, or post-multiply `camera.quaternion` after `lookAt` and restore it next frame.
- **Directional kick** (in addition to noise): on hit, offset the camera 0.05–0.15 units along the hit direction and spring it back over about 150 ms. This complements Eiserloh's "rotation only" noise because it is a single directional impulse, not jitter. It is inferred practice, not from Eiserloh.
- **FOV punch**: on a heavy hit or spell release, narrow FOV by 3–6° (zoom-in punch) or widen by 4–8° (speed/blast) for 1 frame, then ease back with a spring over 200–300 ms. Uncited; treat as a tuning default.
- **Anticipation lengths (uncited, derived from frame-data norms)**:
  - Light attack startup 4–6 f (wind-up pose barely visible; mostly a hip/shoulder twist).
  - Heavy 12–20 f with a visible pull-back pose held about 6–8 f.
  - Charged spell 20–40 f.
  - Active frames 2–5 f.
  - Recovery 8–25 f (heavier attacks recover longer, which reads as weight).
  - The pose sequence is: wind-up (ease-in), strike (very fast, near-linear or ease-out, 2–4 f to reach the strike pose), hold/overshoot during active, slow ease-out back to idle during recovery.
- **Easing**: anticipation uses easeOutQuad into the wind-up. The strike uses easeOutExpo or a 2–3 frame snap, with the overshoot spring providing follow-through. Recovery uses easeInOutCubic. Implement springs with a stiffness ω of about 20–30 rad/s for snappy limbs and 8–12 for heavy/secondary parts, and damping ratio ζ of about 0.5–0.7 (visible overshoot) for follow-through or 1.0 for crisp returns.

### Gaps
- No primary-source per-strength hit-stop table for Street Fighter (light/medium/heavy) was retrieved. The "about 10 frames in SF2" figure is from a secondary blog. SuperCombo data pages may contain it, but they were not fetched.
- No sourced numbers were found for FOV punch, anticipation frame counts in action games (as opposed to fighting games), or slow-motion durations.

---

## 3. How do anime convey impact (impact frames, speed lines, smears) and how can that be imitated in WebGL?

### Takeaway
Anime uses short graphic interruptions at the moment of contact:
- 2–4 inverted or monochrome **impact frames** on the contact frame.
- **Smears**: a single stretched or multi-limb in-between drawing along a fast path.
- **Speed lines**: radial or parallel lines behind the figure on dashes and charges.
- A **freeze** (hit-stop).

In Three.js all of these map to cheap screen-space post effects (invert/threshold pass, radial line shader, chromatic offset) and geometry tricks (limb stretch, ghost copies, ribbon trails).

### Cited Findings
- **Impact frame**: "2-4 inverted, black-and-white or few-color frames on contact." Yoshinori Kanada turned comic-style colored flashes into black-and-white hit frames, first in *Getter Robo G* ep. 39. — [Slopcannon wiki](https://slop.cc/wiki/impact-frames-and-smears)
- Impact frames are "usually monochromatic or otherwise chromatically stylized drawings hidden within sequences to give them extra oomph". They usually flash for a fraction of a second. — [Sakuga Blog glossary](https://blog.sakugabooru.com/glossary/impact-frames/)
- **Smear**: "usually one drawing, either a stretched in-between, several copies of a limb along its path or dry-brush streaks." — [Slopcannon wiki](https://slop.cc/wiki/impact-frames-and-smears)
- Smear frames are "deliberately distorted drawings inserted at key points of fast movement". — [Magic Motion Studio](https://magicmotionstudio.com/what-is-anime-animation/)
- **Speed lines**: straight or radial background lines for a dash or charge, with the figure left intact. — [Slopcannon wiki](https://slop.cc/wiki/impact-frames-and-smears)
- **Timing rules** (Slopcannon wiki):
  - The flash sits **on** the contact frame, never before it.
  - The sound transient lands on the same frame or one frame late.
  - Holding a face at impact makes the expression readable.
  - Use impact frames **at most about once per 10 s of action**, on the biggest hits only.
  - Common mistake: an impact frame on every hit.
  — [Slopcannon wiki](https://slop.cc/wiki/impact-frames-and-smears)
- Example edit recipe from the same source: at the contact moment, cut in 3 inverted B/W frames, then freeze the next frame for 2 frames, with the sound transient on the first flash frame. — [Slopcannon wiki](https://slop.cc/wiki/impact-frames-and-smears)

**Sword trails in Three.js**
- Camera-facing trail ribbon built from a rolling buffer of world positions, with tapered width, per-vertex alpha fade, and in-place buffer updates. — [Origin AI trail-ribbon module description](https://origingame.ai/tools/modules/three/trail-ribbon?hl=en)
- A GPU-based, camera-independent slow-motion sword trail exists in Three.js (Ash Thornton). — [80.lv](https://80.lv/articles/slow-motion-sword-trail-effect-recreated-with-three-js)
- Space pitfall, measured on a 0.25 s swing (150°→30°) with a 0.2–0.3 s trail lifetime:
  - With the trail in **world space** on a running hero (6 u/s), the oldest trail point lagged 2.44 u behind the hilt instead of 0.97 u. That reads as a smear left on the background. It also spawned 52% more particles with distance-based emission.
  - Mounting the trail in **hero space** fixed this exactly, but a 90° turn right after the swing made the trail edge-on, shrinking it from 152 px to 41 px on screen.
  - The author's guidance: hero space when the arc relative to the body matters (combos, parries). World space when the character turns sharply mid-fade or the trail lives long.
  - Sub-stepping each 1/60 s frame ×4 avoids a clumped arc.
  — [dev.to, Sam Novak](https://dev.to/sam_novak_574b07811e18495/a-threejs-sword-slash-trail-on-a-running-character-mount-it-on-the-scene-or-on-the-hero-1305)

### Inferences
WebGL recipes. These are implementation suggestions, not taken from the sources above.
- **Impact frame pass**: a full-screen `ShaderPass` (EffectComposer) with uniform `impact` in {0,1,2}:
  - 1 = threshold to pure B/W (`step(0.5, luma)`) with inverted colors.
  - 2 = flat accent color (e.g., red/black) for 1 frame.
  - Enable it for 2–3 rendered frames on heavy hits only, frame-counted rather than timed, because hit-stop is active then. Pair it with hit-stop so the world is frozen while the flash plays.
  - A cheaper version without post-processing is a full-screen black quad plus a temporary swap of the characters' materials to white `MeshBasicMaterial` (silhouette impact frame). It is trivial for stickmen.
- **Radial speed lines**: a full-screen quad shader computing `angle = atan(uv.y - c.y, uv.x - c.x)`. Lines come from `step(0.97, fract(sin(floor(angle * N) * 43758.5) ...))`, masked by `smoothstep(r0, r1, distance)` so the center stays clear. Animate a per-line random offset each frame (anime lines "boil"). Center on the impact point or the dashing character's screen position. Use N of about 60–120 and an opacity of 0.3–0.6 for 6–15 frames during dashes, charges, and finishers.
- **Chromatic flash**: in the same post pass, offset the R and B samples by `k * (uv - center)` with k of about 0.005–0.015, decaying over 100–200 ms. Add a brief exposure/white additive flash (alpha 0.3–0.6, 1–2 frames) for magic detonations.
- **Smears on a stickman**:
  - (a) Stretch-smear: during the 1–3 fastest frames, scale the striking forearm/weapon cylinder along its axis by 1.5–2× toward the motion's trailing side.
  - (b) Multi-limb smear: render 2–3 ghost copies of the arm at the previous frames' joint angles, using additive or low-opacity material (keep a small history ring buffer of joint angles).
  - (c) Ribbon trail from the hand or weapon tip (see trail findings). Use hero space for melee arcs and fade over 0.15–0.3 s.
- **Hit spark**: a billboarded star/burst sprite scaled from 0 to 1.3 to 1.0 in 2–3 frames at the contact point, plus 6–12 line-shaped particles stretched along their velocity (velocity-aligned quads read as anime "spark lines").
- **Frequency discipline**: per the "once per ~10 s" rule, reserve impact frames and speed-line bursts for combo enders, counters, supers, and KOs. Normal hits get only hit-stop, a spark, a small shake, and a victim flinch.

### Gaps
- The Slopcannon wiki is a secondary, unattributed source. Its frame counts (2–4 frames) are consistent with the Sakuga Blog's qualitative definition, but no primary animator interview was retrieved.
- No source was found that quantifies how many game frames an impact frame should last at 60 fps versus anime's 24 fps (on twos/threes). The 2–4 game-frame figure is an inference.

---

## 4. How to make death/knockback look physical without a physics engine; plus hit reactions, secondary motion, spellcasting, and locomotion polish

### Takeaway
Fake physics convincingly with a few rules:
- Launch the root with an initial velocity (direction from the hit, plus upward lift).
- Integrate gravity.
- Spin the body about its center of mass proportional to the hit's off-center offset (angular momentum).
- Pose the limbs toward a "limp" target with soft springs so they trail behind.
- On ground contact, bounce with restitution 0.2–0.4, add friction, and settle into a pre-authored "lying" pose.

Rosen's principles (center-of-mass rotation, angular momentum, crouch spring) and Sakurai's flinch sequencing (first-frame flinch, then a blend into the hurt pose) cover most of this.

### Cited Findings
- Rosen's movement principles include Newtonian physics on the root, center of mass, balance, tilt, spin; the bouncing ball, compression, constant gravity; "rotate around COM"; and anticipation plus angular momentum for flips. — [Rosen GDC 2014 slides](https://media.gdcvault.com/GDC2014/Presentations/Rosen_David_Animation_Bootcamp_An.pdf)
- Smash victims freeze on the first frame of the flinch during hitlag. Knockback (launch) occurs only after hitlag ends. Moves with zero knockback cause no victim hitlag. — [SmashWiki: Hitlag](https://www.ssbwiki.com/Hitlag)
- Sakurai: in 3D, a single frozen flinch frame looks ambiguous, so the victim transitions over 4 frames into a painful hurt pose while still frozen. — [Sakurai column](https://sourcegaming.info/2015/11/11/thoughts-on-hitstop-sakurais-famitsu-column-vol-490-1/)
- Rosen: landings reuse the crouch spring. The roll is built from the same small keyframe set. Spring interpolation and a "recoil spring" are used for first-person actions. — [Rosen GDC 2014 slides](https://media.gdcvault.com/GDC2014/Presentations/Rosen_David_Animation_Bootcamp_An.pdf)
- Rosen's locomotion: "pass/reach" key poses driven by a **stride wheel** (the cycle phase advances by distance traveled rather than time, which prevents foot sliding), synchronized blending across multiple speeds, and IK refinement for feet. — [Rosen GDC 2014 slides](https://media.gdcvault.com/GDC2014/Presentations/Rosen_David_Animation_Bootcamp_An.pdf)
- Rain World combines tilts, snake-like motion, limb IK, and tail physics (relevant to scarf/cape secondary motion). — [Rosen GDC 2014 slides](https://media.gdcvault.com/GDC2014/Presentations/Rosen_David_Animation_Bootcamp_An.pdf); [Game Developer on Rain World talk](https://www.gamedeveloper.com/art/video-animating-i-rain-world-i-and-its-many-squishy-stretchy-creatures)
- Vlambeer's "permanence": debris, shells, and smoke that persist after the action make it feel consequential. — [YouTube chapter list](https://www.youtube.com/watch?v=AJdEqssNZ-U); [Bloodirony](https://www.bloodirony.com/blog/the-art-of-screenshake-in-unity2d)

### Inferences
**Fake-physics knockback / death (no engine)**

```js
// on launch (after hitstop ends)
body.vel.copy(hitDir).multiplyScalar(kb).add(up.multiplyScalar(kb * 0.6));
body.angVel = (hitPointHeight - comHeight) * kb * 2.0;   // rad/s, pitch about the side axis; high hits flip backward
body.state = 'airborne';

// per frame
body.vel.y -= 25 * dt;                 // stylised gravity (snappier than 9.8 in game units)
body.vel.multiplyScalar(1 - 0.5 * dt); // air drag
body.pos.addScaledVector(body.vel, dt);
body.rot += body.angVel * dt;
if (body.pos.y <= 0) {                 // ground hit
  body.pos.y = 0;
  if (Math.abs(body.vel.y) > 3) {      // bounce
    body.vel.y *= -0.3;                // restitution ~0.3
    body.vel.x *= 0.6; body.vel.z *= 0.6;
    body.angVel *= 0.5;
    spawnDust(); addTrauma(0.15);
  } else settleToLyingPose();          // spring the root rotation to ±90° and the limbs to a "sprawl" key pose
}
```

- **Limp limbs**: while airborne, set joint targets to a "ragdoll-ish" pose (arms trailing opposite to the velocity, legs slightly bent) and lower the joint spring stiffness by 3–5×. Limbs then lag and overshoot, which reads as floppy mass. Add per-joint noise (±0.1 rad) so two deaths never look identical.
- **Spin**: off-center hits produce spin. A head-height hit produces a backflip-ish rotation; a sweep produces a forward trip. Cap the angular velocity at about 12 rad/s. For a "launcher spin" finisher, add a yaw spin of about 15–25 rad/s decaying with drag.
- **Directional flinch**: build 3–4 additive hurt offsets (front, back, left, right, plus head snap), selected by the dot product of the hit direction with the victim's facing. Apply them on top of the current pose with weight 1 at the hit, decaying with a spring over about 200–300 ms. Compute the spine-bend direction as away from the hit, with the head snapping further (overlap).
- **Knockdown sequence**: hit-stop (frozen flinch, blending into the hurt pose over 4 frames per Sakurai), then launch, airborne (limp), bounce 1–2 times, slide with friction (dust trail), lie still for 0.5–1 s, then a get-up (reverse crouch spring with anticipation).
- **Death**: as above, plus a time-scale dip on the KO hit (e.g., timeScale 0.25 for 0.4–0.8 s, then ease back to 1 over 0.3 s), a held impact frame, and a camera zoom toward the victim. Make sure camera smoothing multiplies by timeScale (Eiserloh).

**Hit reactions on the attacker**: a recoil spring. A blade that is blocked pushes the arm back by about 0.2–0.4 rad and stays on the spring. Sakurai's attacker micro-movement during hit-stop can be approximated by running the attacker at dt×0.02 during the freeze.

**Locomotion polish**
- Drive the sine walk phase by distance traveled: `phase += speed * dt / strideLength`. This is Rosen's stride wheel and stops foot skating.
- Lean the torso into velocity and acceleration.
- Bob the hips at twice the step frequency (lowest at foot contact).
- Counter-rotate shoulders against hips.
- **IK-lite foot planting**: two-bone analytic IK per leg (law of cosines) toward the foot target at the ground height under the foot (raycast or terrain height). Lock the planted foot's world position while its phase is "stance".
- **Footstep dust**: emit 3–6 small fading quads at each stance-start event (phase crossing). Scale the count by speed, emit more on hard stops and turns, and spawn a ring burst on landing and roll impact.

**Idle and secondary motion**
- Idle breathing: chest/shoulder lift about 0.02–0.04 rad at about 0.25 Hz (15 breaths/min), with an irregular second sine at 0.11 Hz mixed in at 30% to avoid a metronome look.
- Head lag: the head targets the torso direction through a softer spring.
- Scarf/cape: a 6–10 point Verlet chain anchored at the neck with gravity, damping 0.95–0.98, distance constraints iterated 3–5×, and wind from the character velocity reversed. This is the same family as Rain World's tail physics.
- Weapon sway: the weapon tip lags the hand via a spring.

**Spellcasting body language**
- Charge: a two-handed pose with the hands converging in front of the chest. Hand glow grows (emissive sphere or point light at the hands, intensity eased in over the charge). Add a subtle crouch-spring compression and a slight body tremble (noise ±0.02 rad) that grows with charge. Particles pull inward toward the hands (reverse emission), and a low trauma rumble (0.05–0.1) builds.
- Release: a 2–4 frame snap to the "push" pose, then hit-stop on the caster for 2–4 f, an FOV punch, and a flash at the hands.
- Recoil: the root slides back 0.2–0.5 units with the crouch spring, the arms overshoot past extension, and the torso leans back about 0.15 rad, then the caster recovers over about 12–20 f.
- Throw-type spells (fireball): wind up behind the head (anticipation, about 8–12 f), throw along an arc with follow-through across the body, and step the back foot forward.

**Victory/defeat poses**: author 1–2 extra key poses (fist raised; kneel/slump) and blend into them through the same springs, with an idle-breath layer on top so they stay alive.

### Gaps
- No source was found giving specific physical constants (gravity, restitution, angular velocity) for faked knockback in shipped action games. All numbers in this section's Inferences are tuning defaults.
- God of War, Hades, and Celeste combat-feel talk details (e.g., Hades' hit-stop values, God of War's camera-kick work) could not be retrieved from primary sources in this session.
- Slow-motion conventions (duration, curve) lack a cited source. Sakurai only states that slow motion is distinct from hit-stop.
