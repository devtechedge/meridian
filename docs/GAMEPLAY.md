# Gameplay Systems

## Game Modes

- **TDM (Team Deathmatch):** 6v6 Helio vs. Brine combat with score limit and match timer.
- **DOM (Domination):** Three contested zones (`A`, `B`, `C`) awarding continuous faction score.
- **HP (Hardpoint):** Rotating high-value control zone with contest mechanics and next-zone preview.
- **KC (Kill Confirmed):** Eliminations drop spinning faction dog tags (`dogtag_ally` / `dogtag_enemy` on minimap). Collecting an enemy tag confirms (+1 team score); collecting an allied tag denies it.
- **SURVIVAL (Fracture Protocol):** Escalating infected waves (`runner`, `crawler`, `brute`), unified credit ledger (`SurvivalMode`) with per-hit rewards and turret repair (`[T]`, 150 CR), outage storm waves every 3rd wave, wall-buys, mystery crate, and perk terminals.
- **RANGE (Firing Range):** Free ballistic testing plus timed **Flick** (30s), **Tracking** (25s), and **Recoil** (20s) drills with live SVG recoil dispersion plotting, `R`-to-restart, and personal best persistence (`rangeBestScores`).

## Combat Maps

Four procedural combat sectors (`drydock`, `relay`, `iron_crossing`, `breakwater`) plus the dedicated `FIRING_RANGE_MAP`, all validated for spawn bounds and finite floor contact in the 300-tick headless soak test.

## Weapons, Rig & Gunsmith

Eight procedural firearms span seven classes (`AR`, `BR`, `SMG`, `SG`, `LMG`, `SR`, `PISTOL`). Each primary weapon supports five attachment slots (`optic`, `muzzle`, `barrel`, `underbarrel`, `magazine`) modifying both physical 3D geometry and ballistic stats via `computeWeaponStats`. `WeaponRigController` drives class-specific reload choreography (SR bolt rack, SG pump, LMG belt latch, standard mag drop), real-time 3D laser raycast length/dot placement, and sustained-fire barrel heat accumulation/decay. Career weapon stats (`shots`, `hits`, `headshots`) accumulate across non-Range matches and display `% ACC` / `% HS` in Barracks.

## Tactical Bot AI

Bots run deterministically across four archetypes (`rusher`, `anchor`, `marksman`, `breacher`) layered with `BotTactics`:
- **Squad Coordination:** Faction blackboard intel decay scaled by suppressed/occluded report ranges.
- **Hazard Evasion & Retreat:** Sidesteps nearby frags, enemy orbitals, and turrets; retreats when reloading or below 35% HP.
- **Grenade Usage:** Friendly-fire-safe frag throws at known enemies or contested objectives on cooldown.
- **Vision Occlusion:** Respects solid AABB line-of-sight (`hasLineOfSight`) and active smoke grenade clouds (`isSegmentSmokeOccluded`).

## Controls, Accessibility & Camera Modes

- **Input:** Rebindable keyboard/mouse with conflict detection, **Gamepad / Controller** polling and rumble (`GamepadController`), and auto-detected coarse-pointer **Touch Controls** (`TouchControls.tsx`).
- **Accessibility:** Colorblind palettes, customizable crosshair with live preview, `Callout Captions` subtitle strip, `High-Contrast` HUD outlines, and `Reduced Motion` (dampening screen shake and lightning flash).
- **Cameras:** `FPP`, `TPP` (shoulder swap + barrel-obstruction check), `BODYCAM` (wide FOV chest mount), and ring-buffer **Killcam** playback.
