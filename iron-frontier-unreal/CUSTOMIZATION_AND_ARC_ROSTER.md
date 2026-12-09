# Customization and ARC roster

All entries are intended to be created as Unreal Primary Data Assets so content can grow without changing gameplay code.

## Operator cosmetics
- Operator skins: body mesh, material set, preview image, rarity.
- Planned slots: helmet, face covering, torso/armor, gloves, backpack, legs and boots.
- Cosmetic appearance must not grant hidden combat advantages. Any armor statistics belong to equipment/loadout data, not cosmetic skins.

## Weapon families
- Assault rifles: versatile mid-range.
- SMGs: fast handling and close range.
- Shotguns: high close-range impact.
- Marksman rifles: precision at medium/long range.
- Sniper rifles: long-range precision.
- LMGs: sustained suppression.
- Pistols: sidearm.

Each weapon definition has its own damage, rate of fire, magazine capacity, effective range, mesh and preview. Attachments (optic, muzzle, grip, magazine) should be separate gameplay items in the next weapon milestone.

## Weapon skins
Weapon skins reference a compatible weapon and define material overrides, rarity and preview. Skins are cosmetic only; no pay-to-win stat changes.

## Original ARC machine roster
These are original machine concepts for IRON FRONTIER, not copies of another game's designs:
1. **Sentry** — basic ground patrol unit; spots intruders and fires controlled bursts.
2. **Skitter** — small fast scout; weak alone, dangerous in groups.
3. **Lancer** — mobile assault unit with a focused ranged attack.
4. **Bulwark** — heavy armored guardian that controls chokepoints.
5. **Wasp** — aerial drone that marks and harasses targets.
6. **Siegebreaker** — large boss machine with telegraphed area attacks and weak points.

Archetypes are data-driven: health, movement speed, detection and attack ranges, damage, mesh, materials and preview. Role-specific behavior, animation, weapons, audio, boss phases and navigation are separate implementation work.

## Current implementation status
- Added native data asset types for operator skins, weapon definitions, weapon skins and ARC archetypes.
- Added an ARC character prototype that can receive an archetype's stats and mesh and detect the local player by distance.
- The ARC prototype does **not** yet have finished combat, line-of-sight perception, animations, sounds or role-specific AI.
- No final 3D character/weapon/ARC models or skin textures are included yet. Create/import assets in Unreal and assign them to Data Assets.
- No inventory unlock/equip/save system or cosmetics UI is implemented yet.
