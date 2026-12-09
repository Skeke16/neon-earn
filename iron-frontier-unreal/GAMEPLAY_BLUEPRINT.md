# Gameplay Blueprint — IRON FRONTIER: BLOCK OPS

## Identity
A tense third-person extraction survival shooter. The intended feel is hostile, uncertain expeditions in a ruined industrial frontier: the environment and ARC machines are threats, while other scavengers may become allies or enemies. This is genre inspiration only; all game names, maps, characters, art, audio, and UI must be original.

## Raid loop
1. Prepare in the safehouse: select operator, primary/secondary weapon, armor, backpack, ammunition, medical items, and mission.
2. Deploy to a large industrial zone with randomized loot and objective locations.
3. Scavenge while managing health, ammunition, inventory capacity, noise, and exposure to ARC patrols.
4. Complete optional contracts or high-risk objectives for better rewards.
5. Reach an extraction point and survive its activation/countdown.
6. Return to the safehouse with extracted loot; failed extraction risks losing carried raid loot, subject to clearly communicated protected slots/rules.

## Modes
### PvE Expedition
- Solo or cooperative squad against ARC machines and environmental hazards.
- No hostile human players in the raid.
- Contracts, exploration, loot, and extraction remain the core loop.

### PvPvE Raid
- Multiple human squads share the same map instance.
- ARC machines attack based on perception, sound, distance, and combat state.
- Players can avoid, negotiate/cooperate, or fight; player combat is a risk/reward choice, not a mandatory constant deathmatch.
- Extraction points create contested moments and emergent encounters.
- Server-authoritative hit validation, inventory, loot ownership, extraction, and raid results are required.

## ARC machine roles
- Scout: detects movement and reports player locations.
- Patrol unit: searches routes and investigates sound.
- Hunter: pursues detected targets and pressures cover.
- Heavy guardian: protects valuable loot/objectives and is dangerous to engage.
- Each machine needs readable audio/visual telegraphs, weak-point opportunities, and a distinct threat profile.

## Survival systems
- Health, armor durability, bleeding/injury states, healing, ammunition, weapon reloads.
- Backpack capacity and loot rarity/value.
- Weapon attachments and equipment condition.
- Sound propagation / AI investigation.
- Dynamic raid events and extraction availability.
- Stash, crafting, upgrades, contracts, and progression between raids.

## Menu and safehouse UX
- Main menu: large, readable touch-first actions.
- Play: choose PvE or PvPvE, squad size, region, and matchmaking.
- Loadout: operator, weapons, armor, backpack, consumables.
- Stash: extracted loot and storage.
- Operations: contracts, objectives, rewards.
- Workbench: crafting and upgrades.
- Settings: graphics preset, frame-rate target, audio, sensitivity, aim behavior, button layout, language.
- Safehouse should visually communicate preparation and progression, not feel like a generic settings screen.

## Implementation order
1. Complete a local playable vertical slice: operator movement, camera, weapon handling, one test arena, one ARC enemy, loot pickup, one extraction point.
2. Add co-op PvE replication and server authority.
3. Add PvPvE matchmaking and human-player combat.
4. Add persistent accounts, stash, progression, and backend services.
5. Optimize and test on representative Android devices, then complete iOS packaging.

## Honest milestone definition
A feature is not complete merely because its menu label or C++ class exists. It is complete only after implementation, successful Unreal compilation, functional play test, and (for online features) multi-client/server testing.
