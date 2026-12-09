# IRON FRONTIER: BLOCK OPS — 3D Android prototype

This is a new Godot 4 project. The previous Java Canvas 2D prototype is kept separately under `iron-frontier-android/`.

## Current playable slice
- Real-time 3D third-person camera and low-poly soldier models built from 3D meshes.
- 3D industrial combat arena, cover, roads, extraction pad and beacon.
- Hostile NPCs chase and attack the player.
- Hitscan shooting, ammo, reload, health and kill counter.
- Loot crates with supplies and ammo.
- Extraction objective and raid success/failure.
- Touch joystick area, touch camera-look area and on-screen Fire / Loot / Reload buttons; WASD + mouse on desktop.

## Controls
- Mobile: drag on the left side to move; drag on the right side to rotate the camera; use FIRE, RELOAD and LOOT / EXTRACT.
- Desktop: WASD to move, mouse to look and left mouse button to fire; E interacts.

## Run
Open this folder in Godot 4.3 or newer and run `main.tscn`.

## Important
This is a first 3D playable slice made from procedural low-poly meshes, not a finished commercial game. It does not yet include online multiplayer, account progression, saved inventory, animation packs, sound design or a signed Play Store release. Android export requires Godot's matching export templates and Android SDK.
