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

## ARC machine roster — reference and original adaptation

The enemy variety should take inspiration from the broad combat roles in ARC Raiders, but IRON FRONTIER must use original names, silhouettes, meshes, animations, sounds and lore. Do not copy proprietary models, textures, audio, maps or branding.

### Small ground units
- **Wall-climber / ambusher** — inspired by the Tick role: small, fast, attacks by leaping from walls or ceilings.
- **Exploder** — inspired by Pop: rushes the player and detonates; can be stopped before reaching the squad.
- **Rolling incendiary** — inspired by Fireball: armored roller with a dangerous close-range flame attack.
- **Charge bomber** — inspired by Comet: patrols, locks onto a target, then makes an explosive charge.

### Flying units
- **Gun drone** — inspired by Wasp: agile flying unit that fires rapid bursts.
- **Armored interceptor** — inspired by Hornet: tougher aerial attacker with exposed propulsion weak points.
- **Flame drone** — inspired by Firefly: aerial area-denial unit with a flame weapon.
- **Alarm scout** — inspired by Snitch: fragile recon drone that alerts nearby machines when it detects a player.
- **Target painter** — inspired by Spotter: marks players for allied artillery.

### Heavy and special units
- **Armored walker** — inspired by Bastion: slow, heavily armored close/mid-range threat.
- **Siege leaper** — inspired by Leaper: quadruped that closes distance with powerful leaps.
- **Artillery walker** — inspired by Bombardier: long-range explosive support, especially dangerous with a spotter.
- **Rocket carrier** — inspired by Rocketeer: flying heavy unit with explosive ranged attacks.
- **Laser hunter** — inspired by Vaporizer: aerial machine with a high-threat beam attack.
- **Indoor shredder** — inspired by Shredder: low-profile close-quarters machine.
- **Long-range sentry** — inspired by Sentinel: elevated precision defense turret.
- **Security turret** — inspired by Turret: fixed defensive gun.

### Boss encounters
- **Colossus** — original large-scale boss encounter inspired by the scale and squad pressure of Queen.
- **Matriarch-class siege machine** — original multi-phase boss encounter inspired by the threat profile of Matriarch.

These are gameplay design references, not imported ARC Raiders assets or a claim that those exact machines are implemented in our game.

## Data model currently added
- `EIFArcRole` provides broad roles: Scout, Assault, Sniper, Suppression, Heavy, Aerial, Boss.
- `UIFArcArchetype` stores display name, role, health, speed, detection/attack ranges, damage, mesh, materials and preview.
- `AIFArcUnit` is a basic configurable enemy character prototype. It can load a configured mesh if already resident and detect the local player by distance.

## Current implementation status
- Added native data asset types for operator skins, weapon definitions, weapon skins and ARC archetypes.
- Added an ARC character prototype that can receive an archetype's stats and mesh and detect the local player by distance.
- The ARC prototype does **not** yet have finished combat, line-of-sight perception, navigation/behavior trees, animations, sounds, weak-point damage or role-specific AI.
- No final 3D character/weapon/ARC models or skin textures are included yet. Create/import original assets in Unreal and assign them to Data Assets.
- No inventory unlock/equip/save system or cosmetics UI is implemented yet.
