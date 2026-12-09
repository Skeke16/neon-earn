# IRON FRONTIER: BLOCK OPS — Unreal Engine 5

An original mobile-first extraction survival shooter inspired by the extraction-shooter genre. It does not use ARC Raiders branding, characters, maps, or proprietary assets.

## Core game pillars

- **PvE raids:** enter hostile zones, fight original robotic enemies, scavenge resources, and extract.
- **PvPvE target:** human players share raids with machine enemies. This requires authoritative multiplayer networking and is not implemented in the current prototype.
- **Extraction survival:** loot carried during a raid is at risk until successfully extracted.
- **Persistent progression target:** stash, equipment loadouts, crafting/upgrades, and operation contracts.
- **Mobile-first target:** touch movement, camera, fire, aim, reload, interact, inventory, and extraction actions.

## Current prototype status

Implemented in the Unreal branch:
- Unreal Engine 5.4 C++ project scaffold and runtime greybox arena.
- Runtime-spawned PlayerStart so the empty project can spawn the player into its generated test yard.
- Third-person character movement/camera and a runtime-built main menu with a working Deploy button.
- Two-slot weapon loadout: AR-4 assault rifle and VECTOR-9 SMG equipped by default; M14 marksman rifle is available as a code-defined weapon archetype for future loadout selection. Each weapon type has distinct damage, fire rate, range, magazine size, reserve ammo, and reload duration. Number keys 1/2 switch the two equipped weapons; ammo is tracked independently per slot.
- One ARC blockout enemy with AIController possession, direct pursuit, simple side-steering around visible cover, line-of-sight-gated attacks, role-based attack cadence/range/damage tuning, and directional hit stagger.
- Six interactable scrap pickups plus four one-time searchable container types: supply (scrap), medical (medkits), technical (parts + scrap), and secure (data core + higher scrap reward).
- Raid inventory tracks scrap, medkits, technical parts, and data cores separately; all four categories transfer to the local SaveGame stash only after extraction and are lost on elimination.
- HUD includes a 12-slot raid inventory panel with resource stacks and carried/stash totals.
- Equipment prototypes: field vest (3 parts, 60 durability, absorbs up to 50% of incoming damage), field helmet (2 parts, 35 durability, absorbs up to 25% of remaining damage), and upgraded backpack (4 parts, increases carry capacity from 80 to 140 units). Keys 3/5/4 equip these items. Helmet and vest are lost on elimination; backpack capacity currently resets with a new character.
- Carry weight is now enforced: scrap weighs 1 unit, medkits 5, mechanical parts 3, and data cores 10. Pickups and containers remain available when the bag is full; the player can free space before collecting them. Loot additions report accepted amounts so full bags do not consume world pickups.
- Local SaveGame-backed stash; carried scrap transfers only after extraction.
- Six-second extraction countdown; leaving the extraction radius or player elimination cancels the countdown.
- Extraction completion feedback in the HUD, with the secured stash total.
- Player health/elimination, carried-loot loss on elimination, and two limited-use medkits (H; each restores up to 45 health).

## Known limitations — do not treat these as finished features

This remains an early single-player prototype. No Unreal compile or editor playtest has been run in this environment. Source compatibility and gameplay must be validated in Unreal Engine 5.4.

- The arena is greybox geometry; there is no final environment art, character art, animation, audio, VFX, or polished UI.
- ARC navigation is still lightweight trace-based steering, not NavMesh pathfinding; it can fail around complex geometry. Role tuning changes attack cadence, preferred distance, and damage output, but attacks still share a basic damage application path; distinct projectile/melee implementations, animation-driven telegraphs, a full perception system, and squad tactics are not yet implemented.
- Extraction currently starts by interacting with the marker and checks that the player stays within a radius; there is no hold-key input, contested extraction event, or full results screen.
- Full safehouse inventory management, drag-and-drop, item grids with individual unique items, safehouse weapon selection, weapon attachments, trading, and complete crafting UI are not implemented. The current two raid slots are initialized in code (assault rifle + SMG); the marksman rifle archetype is defined but not yet selectable in a loadout UI. The current raid inventory displays four resource stacks in a 12-slot panel; field armor, helmet, and backpack are craft/equip prototypes with durability/capacity effects.
- There are no real human multiplayer sessions, replication, matchmaking, dedicated servers, anti-cheat, accounts, or cloud persistence.
- Touch controls, mobile-specific UI, Android/iOS packaging, and real-device performance testing are not implemented.
- Cosmetics and ARC archetypes are data/code foundations; complete equip/unlock flows and finished assets are outstanding.

## First playtest

See [PLAYTEST_GUIDE.md](PLAYTEST_GUIDE.md) for the UE 5.4 setup, Development build steps, controls, smoke-test checklist, Android prerequisites, and bug-report template. Start with Windows editor testing; do not treat the prototype as playable until the compile and smoke tests pass.

## Technical direction

- Keep baseline mobile rendering independent of Nanite and Lumen; prioritize baked lighting, LODs, efficient materials, and scalable settings.
- Android and iOS are target platforms. Packaging requires an installed Unreal toolchain; iOS signing/builds require macOS and Xcode.
- Multiplayer PvPvE requires authoritative server simulation, replication, matchmaking/session management, anti-cheat, and backend persistence.

## Production roadmap

1. Compile and playtest the current project in Unreal Engine 5.4; resolve compiler/runtime issues.
2. Complete combat, enemy navigation/perception, container animations/audio, richer item stacks, weapon loadout/equipment UI, contested extraction, and raid results flow.
3. Build safehouse, stash, loadout, operations, crafting, and progression UI.
4. Add mobile touch controls and profile performance on real Android devices.
5. Implement authoritative PvPvE networking and backend services.
6. Package and test Android, then complete iOS packaging/signing.

The project aims for high production quality, but popularity or store rankings cannot be guaranteed. Quality gates, performance, fair progression, and real player testing come first.
