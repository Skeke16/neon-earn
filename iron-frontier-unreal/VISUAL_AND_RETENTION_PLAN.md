# IRON FRONTIER: BLOCK OPS — Visual Quality, Gameplay Feel & Long-Term Engagement

This is the product direction and implementation acceptance plan. It is not a claim that these features are already implemented.

## Product promise

A mobile-first extraction shooter where every raid tells a short, tense story: enter a dangerous industrial zone, make tactical choices, scavenge valuable gear, encounter distinct machine threats and human rivals, then decide whether to push deeper or extract with what you have.

The game must respect player time. Engagement comes from mastery, meaningful choices, social play and fresh authored content—not manipulative timers, deceptive odds, pay-to-win purchases or punitive chores.

## 1. Visual identity

### Art direction
- Original industrial science-fiction world: abandoned frontier facilities, weathered alloy, hazard paint, dust, rain, electrical arcs, emergency lighting and readable silhouettes.
- Strong visual hierarchy: player, threats, loot, interactables and extraction beacons must be distinguishable at a glance on a small screen.
- Restrained palette: cold graphite and steel for environments; warm amber hazard accents; distinct faction/loot colors used consistently and accessibly.
- Every machine gets a unique silhouette, movement language, audio signature, attack tell and weak-point placement. Do not copy ARC Raiders meshes, textures, sounds, maps, logos or named designs.
- Operator cosmetics should look premium through shape, materials and restrained detail—not visual noise or camouflage that grants unfair competitive advantage.

### Safehouse / main menu
- A compact, atmospheric 3D safehouse with the operator visible in the foreground.
- Subtle ambient motion: ventilation, warning beacons, distant machinery, dust and restrained screen-space effects.
- One clear primary action: Deploy. Secondary destinations: Operations, Loadout, Stash, Workbench and Settings.
- Contextual panels show current contract, raid readiness, recent extraction result and squad status.
- Short transitions; no long unskippable cinematic on repeated visits.
- Menu must remain responsive on low-end supported devices; offer a lightweight 2D fallback if 3D menu performance is poor.

### Combat readability and feedback
- Distinct hit feedback, armor break, weak-point confirmation, suppression and damage direction.
- Short, consistent muzzle flash, recoil, impact particles and machine telegraphs; effects must not obscure targets.
- Clear audio layers for footsteps, machine locomotion, warning cues, weapon fire, loot and extraction.
- Camera shake and flashes are adjustable and never required to understand combat.
- Color is never the only way to communicate rarity, danger or interaction state.

## 2. The core raid loop

1. Prepare: choose an operator look, weapon, ammunition, armor and limited consumables.
2. Deploy: enter a readable map with multiple routes and risk levels.
3. Discover: investigate signals, containers, machine patrols, optional objectives and environmental stories.
4. Decide: spend resources, avoid a fight, cooperate, ambush, or contest a high-value location.
5. Escalate: noise and time create changing tactical pressure; elite machines and rival squads create meaningful risk.
6. Extract: reach a clearly signaled extraction point and survive the extraction process.
7. Return: stash recovered loot, repair/replenish, craft, complete contracts and prepare a new build.

A raid should create meaningful decisions within its first few minutes. Avoid empty travel and repetitive mandatory chores.

## 3. Retention through player value

### Short-term
- Fast first-session onboarding with a safe practice space and a guided first extraction.
- Clear goals for a 10–20 minute session, with no penalty for leaving outside a raid.
- Immediate, understandable feedback after each raid: extracted value, objectives, new discoveries and lessons learned.

### Medium-term
- Multiple weapon archetypes with distinct handling and trade-offs.
- Operator progression that unlocks sidegrades and playstyle options, not mandatory power gaps.
- Crafting and workbench projects with transparent requirements and predictable outcomes.
- Contracts that encourage different routes and tactics rather than repeating one grind.
- Machine field guide: discover behaviors, weak points and counters through play.

### Long-term
- Rotating authored operations and map conditions, communicated in advance.
- New machine families, boss encounters, weapons, cosmetics and story chapters.
- Squad goals and cooperative challenges that do not exclude solo players.
- Seasonal content with earnable rewards and a clear end date; avoid FOMO pressure and paid gameplay power.
- Player feedback, patch notes and balance changes based on measured data.

### Fair progression principles
- No loot boxes with paid randomized power.
- No paid weapon damage, armor advantage, exclusive combat stats or faster competitive matchmaking.
- Cosmetic purchases, if ever introduced, must be clearly priced and optional.
- No energy system that prevents players from playing.
- No deceptive countdowns, fake scarcity or dark-pattern purchase flows.
- Explain drop rates whenever randomized gameplay rewards are used; do not sell randomized rewards.

## 4. PvE and ARC machine design

Each machine archetype must have:
- A silhouette recognizable at mobile viewing distance.
- An audio/visual warning before high-damage attacks.
- A behavior loop with readable counterplay.
- A role in encounters (scout, flanker, suppressor, siege, aerial, boss).
- At least one tactical response besides simply dealing more damage.
- Performance budgets for animation, skeletal bones, materials, particles and AI.

Encounter composition should mix roles with clear intent. Difficulty should come from positioning, teamwork and readable attack patterns—not inflated health alone.

## 5. PvPvE integrity

- Human opponents must be real connected players, never silently represented by bots.
- Server-authoritative hit validation, inventory, loot ownership, extraction results and progression.
- Clear party, matchmaking, latency and reconnect behavior.
- Anti-cheat and abuse reporting designed before public competitive launch.
- Solo and squad matchmaking rules must be transparent and tested for fairness.
- If server infrastructure is unavailable, label the mode unavailable rather than simulating real PvP.

## 6. Mobile-first performance and controls

- Define minimum, recommended and high device profiles before art production.
- Target stable frame pacing before adding expensive effects; measure on real Android hardware.
- Use LODs, occlusion, instancing, texture streaming, compressed textures, limited dynamic lights and scalable effects.
- Do not rely on Nanite or Lumen for baseline mobile visuals.
- Touch layout: left movement zone; right camera/look zone; contextual fire, aim, reload, jump, interact and crouch controls.
- Buttons must be remappable, scalable and safe-area aware; support left-handed layout and controller input where practical.
- Offer graphics presets, FPS cap, sensitivity, aim assist options and accessibility settings.
- Profile thermal throttling, memory, battery use, network data and load times during long sessions.

## 7. Quality gates before public release

Do not call the game launch-ready until:
- A complete raid can be started, played, lost or extracted, and results persist correctly.
- Inventory, stash, equipment, crafting and progression survive relaunch and reconnect.
- PvPvE is tested with real remote clients and server-authoritative state.
- Critical exploits, duplication, crash loops and data-loss bugs are fixed.
- First-session completion and tutorial comprehension are tested with new players.
- Performance is measured on the declared minimum device profile.
- Accessibility, privacy, account security, moderation and support flows are in place.
- Store assets and marketing accurately represent the actual build.

## 8. Metrics that help improve the game

Track privacy-respectfully and with consent where required:
- Tutorial completion and first successful extraction.
- Raid completion, extraction and loss rates by map, mode and experience band.
- Session stability, crash-free sessions, frame pacing and loading time by device tier.
- Weapon and machine usage/win rates to find dominant or underpowered choices.
- Matchmaking wait, latency, disconnects and reconnect success.
- Contract variety and the percentage of players who feel forced into repetitive tasks.
- Player reports, moderation outcomes, refund/complaint themes and qualitative playtest feedback.

Use metrics to find friction and improve fairness—not to maximize compulsion or pressure spending.

## 9. Production roadmap

### Foundation
- Compile and validate the Unreal project in the target engine version.
- Establish a playable greybox raid with movement, camera, shooting, reload, one machine, health, loot pickup and extraction.
- Add a basic HUD and mobile touch controls.

### Vertical slice
- One polished environment slice, one complete raid, three distinct machine roles, a small weapon set, one boss-style encounter, basic stash and raid-result flow.
- Final-quality lighting, materials, sound, animation and UI for this small slice.
- Profile and test on real low/mid-range Android devices.

### Alpha
- Multiple maps/conditions, machine roster, contracts, progression, squad play, persistent inventory and robust save/backend.
- Real PvPvE only after authoritative networking and anti-cheat foundations exist.

### Beta and launch
- Closed playtests, balance, accessibility, crash/performance fixes, moderation and support.
- Soft launch only after the complete player journey is stable.
- Scale marketing based on retention, reviews, server capacity and actual build quality.

## Current implementation status

The Unreal branch is still an early prototype. This document describes goals and acceptance criteria, not completed functionality. The current source contains a third-person movement prototype, greybox test yard, runtime menu shell, data-asset definitions for cosmetics/weapons/machines, a basic ARC target/damage prototype and a basic hitscan weapon/reload component. No final art, polished UI, full AI, loot/extraction loop, persistent backend, real PvPvE networking, mobile touch implementation, packaged build or device validation is claimed yet.
