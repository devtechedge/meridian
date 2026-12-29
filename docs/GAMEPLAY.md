# Gameplay Systems

## Game Modes

- **TDM (Team Deathmatch):** 6v6 Helio vs. Brine combat with score limit and match timer.
- **DOM (Domination):** Three contested zones (`A`, `B`, `C`) awarding continuous faction score.
- **HP (Hardpoint):** Rotating high-value control zone with contest mechanics and next-zone preview.
- **SURVIVAL (Fracture Protocol):** Escalating infected waves (`runner`, `crawler`, `brute`), match credits, wall-buys, mystery crate, and perk terminals.
- **RANGE (Firing Range):** Live ballistic testing with damage/zone/distance/DPS readout.

## Weapons & Gunsmith

Eight procedural firearms span seven classes (`AR`, `BR`, `SMG`, `SG`, `LMG`, `SR`, `PISTOL`). Each primary weapon supports five attachment slots (`optic`, `muzzle`, `barrel`, `underbarrel`, `magazine`) modifying both physical 3D geometry and ballistic stats via `computeWeaponStats`.

## Tactical Bot AI

Bots run deterministically across four archetypes:
- **Rusher:** Uses SMGs/shotguns, closes distance while strafing inside engagement range.
- **Anchor:** Uses ARs/LMGs, crouches earlier under fire, holds tighter lateral strafe patterns.
- **Marksman:** Uses BRs/snipers, maintains distance and retreats when rushed below `14m`.
- **Breacher:** Advances mid-range across contested lanes to pressure objectives.

Bot vision respects both solid AABB line-of-sight (`hasLineOfSight`) and active smoke grenade clouds (`isSmokeOccluded`). Difficulty scaling adjusts reaction latency, aim speed, burst spread, recoil bloom per shot, and peek lean probability.

## Camera Modes & Killcams

- **FPP:** Aligned first-person viewmodel with harmonic spring recoil, bolt reciprocation, staged reload choreography, and visible boots when looking down.
- **TPP:** Over-the-shoulder view with left/right shoulder swap (`X`) and barrel-obstruction parallax check.
- **BODYCAM:** Off-axis chest mount, wide FOV (`>= 98°`), strap inertia roll lag, corner mount brackets, and `REC · AXON-4K` timestamp.
- **Killcam:** Ring-buffer replay interpolating entity poses and shot tracers (`KillcamBuffer`).
