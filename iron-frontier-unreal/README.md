# IRON FRONTIER: BLOCK OPS — Unreal Engine 5

A mobile-first extraction survival shooter inspired by the *genre* of ARC Raiders. This project is original and does not use ARC Raiders branding, characters, maps, or proprietary assets.

## Core game pillars

- **PvE raids:** players enter hostile zones, fight ARC machines, scavenge supplies, complete objectives, and reach extraction.
- **PvPvE raids:** human players share the same raid with ARC machines and environmental threats. They may cooperate, avoid one another, or fight over loot and extraction.
- **Survival and extraction:** weapons, ammunition, medical supplies, resources, inventory weight, loot containers, extraction countdowns, and raid results.
- **Persistent progression:** stash, equipment loadouts, crafting/upgrades, and operation contracts.
- **Mobile-first controls:** touch movement, camera look, fire, aim, reload, interact, inventory, and extraction actions.

## Main menu direction

A cinematic industrial safehouse / underground outpost, a visible operator character, animated atmospheric background, and clear large touch targets:
1. PLAY — choose PvE or PvPvE raid
2. OPERATIONS — objectives and contracts
3. LOADOUT — weapons, armor, backpack, consumables
4. STASH — extracted resources
5. WORKBENCH — upgrades and crafting
6. SETTINGS — graphics, sound, sensitivity, controls

## Technical direction

- Unreal Engine 5.4 C++ project scaffold.
- Mobile renderer and scalable settings; no dependence on Nanite or Lumen for baseline mobile play.
- Prefer baked lighting, static environment geometry, material/texture budgets, LODs, and limited dynamic lights.
- Android and iOS are target platforms. Packaging requires a correctly installed Unreal toolchain; iOS signing/builds require macOS and Xcode.
- PvPvE requires authoritative server-side simulation, matchmaking/session management, replication, anti-cheat, and persistent backend services. The initial source scaffold is not yet a playable network game.

## Current status

This is an early Unreal migration prototype. It includes a native third-person character with keyboard/mouse movement and camera, a runtime-generated greybox industrial test yard, data-asset definitions for operator cosmetics, weapon families, weapon skins and ARC machine archetypes, an ARC enemy prototype, a basic game mode, and a runtime-built main-menu shell with a functional Deploy button that dismisses the menu and switches to game input, and a first hitscan weapon component with magazine/reserve ammunition, fire-rate gating, reload timing and ARC damage, plus an initial local loot/extraction loop, a native raid HUD (health bar, health, medkit count, ammunition, carried scrap and stash), player health/elimination with carried-loot loss, two limited-use medkits (H key, each restores up to 45 health), and one visible ARC blockout enemy with basic direct pursuit and a close-range attack. The weapon currently has no HUD, animation, sound, recoil, projectile types or replicated networking. The Deploy button enters the current greybox practice yard. The first raid-loop foundation now includes six interactable scrap pickups, an extraction marker, E-key interaction, carried raid scrap, and a local SaveGame-backed scrap stash that receives carried scrap only after extraction. This is a single-player prototype: there is no extraction countdown, dedicated stash screen, or network persistence yet. The current enemy follows the player with simple character movement while in detection range and attacks inside its configured attack radius; this is a prototype without NavMesh pathfinding, obstacle navigation, line-of-sight checks, varied attack patterns or squad behavior. Operations, Loadout, Workbench and Settings remain labeled placeholders. The greybox arena uses engine primitive geometry, not final art. The customization and ARC systems are data/code foundations only: final meshes, materials, animation, advanced combat AI, navigation, unlock/equip UI and cosmetic progression are still outstanding. No Unreal compile has been run in this environment, so source compatibility still needs editor/build validation. No Android/iOS package is claimed until an Unreal build and device test succeed.

## Product quality plan

See [VISUAL_AND_RETENTION_PLAN.md](VISUAL_AND_RETENTION_PLAN.md) for the art direction, raid loop, fair long-term progression, mobile performance budgets, PvPvE integrity requirements, quality gates and production roadmap. These are target requirements, not claims of implemented features.

## Next implementation milestones

1. Open in Unreal Engine 5.4, generate project files, compile, and validate the character, greybox arena, menu and ARC prototype.
2. Import operator, weapon, weapon-skin and original ARC machine assets; implement cosmetic slots, unlock/equip/save, combat, perception, loot and extraction.
3. Implement replicated PvPvE sessions and dedicated authoritative servers.
4. Add persistent stash, loadouts, progression, matchmaking, and player accounts.
5. Build and profile on real Android devices; then complete iOS packaging/signing.
