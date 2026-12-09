# IRON FRONTIER: BLOCK OPS — First Playtest Guide

This is a **Development / greybox playtest**, not a release build. The project has not yet been compiled or launched in Unreal Engine in this workspace. Record every failure with the exact log message and reproduce steps.

## 1. Required setup

- Windows 10/11 64-bit PC recommended for the first test.
- Epic Games Launcher with **Unreal Engine 5.4** installed.
- Visual Studio 2022 with the **Game development with C++** workload and a Windows SDK.
- Open `iron-frontier-unreal/IronFrontier.uproject` in Unreal Engine 5.4.
- If prompted, allow Unreal to generate project files / build the C++ module. Do not upgrade the project to a newer engine version for this first baseline test.

## 2. First compile and editor launch

1. Open the project from the `.uproject` file.
2. Choose the Development Editor target when prompted.
3. Wait for shader compilation and C++ build to finish.
4. If compilation fails, copy the **first compiler error** and 30–50 lines around it from the Output Log. Do not send only the final generic "build failed" line.
5. Once the editor opens, press **Play** (Selected Viewport).
6. Confirm the title menu appears and click **DEPLOY — ENTER PRACTICE RAID**.

## 3. Controls

| Action | Control |
|---|---|
| Move | W A S D |
| Look | Mouse |
| Jump | Space |
| Fire | Left mouse button |
| Reload | R |
| Interact / search / extract | E |
| Use medkit | H |
| Switch weapon | 1 / 2 |
| Equip field vest | 3 |
| Equip backpack upgrade | 4 |
| Equip field helmet | 5 |

## 4. Smoke-test checklist

Run these in order and mark each as PASS / FAIL / NOT TESTED.

| ID | Test | Expected result |
|---|---|---|
| BOOT-01 | Open project in UE 5.4 | Project loads without module or asset errors |
| BOOT-02 | Press Play | Main menu appears; no immediate crash |
| MENU-01 | Click Deploy | Menu closes and character control begins |
| MOVE-01 | Move, turn camera, jump | Character moves and camera follows |
| COMBAT-01 | Fire at ARC enemy | Ammo decreases; enemy takes damage when hit |
| COMBAT-02 | Switch 1/2 and reload | Weapon changes; each slot retains its own ammo |
| LOOT-01 | Press E near scrap pickup | Carried scrap increases |
| LOOT-02 | Search each container type | Correct resource types are added; no crash |
| INV-01 | Fill carry capacity | Additional pickup is not destroyed / consumed |
| GEAR-01 | Collect parts and press 3/4/5 | Gear applies only when enough parts are available |
| HEAL-01 | Take damage and press H | Health restores; medkit count decreases |
| EXTRACT-01 | Interact with extraction marker | Countdown starts |
| EXTRACT-02 | Leave extraction radius | Countdown cancels |
| EXTRACT-03 | Complete extraction | Carried loot transfers to stash |
| DEATH-01 | Allow health to reach zero | Carried loot is lost; character respawns |
| SAVE-01 | Extract, stop and restart PIE | Stash remains saved locally |

## 5. Packaging a test build

Only after the editor smoke tests pass:

1. In Unreal Editor, open **Platforms → Windows → Package Project**.
2. Select a Development build and an empty output folder.
3. Wait for Build / Cook / Stage / Package to finish.
4. Run the generated game executable from the output folder.
5. Repeat the smoke tests in the packaged build.

Unreal's official packaging workflow: https://dev.epicgames.com/documentation/en-us/unreal-engine/packaging-your-project

## 6. Android test is a separate gate

Do not start with Android. First establish that the Windows Development build compiles and runs. Android packaging additionally requires the Android SDK/NDK, Android Studio setup, accepted SDK licenses, and a device with Developer Options and USB debugging enabled. The current prototype does **not** yet have finished touch controls or mobile performance validation.

Official Android packaging guide: https://dev.epicgames.com/documentation/en-us/unreal-engine/packaging-android-projects-in-unreal-engine

## 7. Bug report template

For every failure, send:

- Test ID:
- PASS / FAIL:
- What you did immediately before the failure:
- Expected result:
- Actual result:
- Exact error text (first compiler error or first runtime error):
- Screenshot or short screen recording, if possible:
- PC / GPU / Windows version and Unreal Engine version:

## 8. Current known blockers / scope

- This is a single-player greybox prototype; real PvPvE multiplayer is not implemented.
- No touch-control layer or Android build has been validated.
- No UE 5.4 compile, editor playtest, or packaged-build test has yet been confirmed.
- Safehouse loadout UI and full stash management are still future work.
- The first test should focus on boot, movement, combat, loot, extraction, death/respawn, and local save behavior before adding more systems.
