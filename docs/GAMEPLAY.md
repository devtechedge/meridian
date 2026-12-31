# Gameplay Systems

## Game Modes

- **TDM (Team Deathmatch):** 6v6 Helio vs. Brine combat with score limit and match timer.
- **DOM (Domination):** Three contested zones (`A`, `B`, `C`) awarding continuous faction score.
- **HP (Hardpoint):** Rotating high-value control zone with contest mechanics and next-zone preview.
- **KC (Kill Confirmed):** Eliminations drop spinning faction dog tags (`dogtag_ally` / `dogtag_enemy` on minimap). Collecting an enemy tag confirms (+1 team score); collecting an allied tag denies it.
- **SURVIVAL (Fracture Protocol):** Escalating infected waves (`runner`, `crawler`, `brute`), unified credit ledger (`SurvivalMode`) with per-hit rewards and turret repair (`[T]`, 150 CR), outage storm waves every 3rd wave, wall-buys, mystery crate, and perk terminals.
- **SEARCH (Search & Destroy):** 1-life round-based attack/defend mode over bomb sites `A`/`B` with between-round credit economy buy overlay (`armor_plate`, `defuse_kit`, `frag_pack`, `tactical_pack`), plant/defuse timers, and halftime side swap.
- **GUNGAME (Escalation):** Progress sequentially through all 8 weapons down to a final melee takedown; melee eliminations demote the victim one tier.
- **RANGE (Firing Range):** Free ballistic testing plus timed **Flick** (30s), **Tracking** (25s), and **Recoil** (20s) drills with live SVG recoil dispersion plotting, `R`-to-restart, and personal best persistence (`rangeBestScores`).
- **Mid-Match Signature Events (`MapEventDirector`):** Timed sector hazards/events across all 4 combat maps — gantry container drop (`drydock`), rogue seawall surge (`breakwater`), armored freight transit (`iron_crossing`), and dish EMP discharge (`relay`).

## Combat Maps

Four procedural combat sectors (`drydock`, `relay`, `iron_crossing`, `breakwater`) plus the dedicated `FIRING_RANGE_MAP`, all validated for spawn bounds and finite floor contact in the 300-tick headless soak test.

## Weapons, Rig & Gunsmith

Eight procedural firearms span seven classes (`AR`, `BR`, `SMG`, `SG`, `LMG`, `SR`, `PISTOL`). Each primary weapon supports five attachment slots (`optic`, `muzzle`, `barrel`, `underbarrel`, `magazine`), toggleable fire modes (`N` key: `auto`/`burst`/`semi`), ballistic drop telemetry (`50m`/`100m`), finish wear slider (`0%–100%`), custom optic reticle shape/color, and copy-pastable `MRDN-...` blueprint share codes. Career weapon stats, Prestige resets (Rank 10+), sector win rates, commendation medals, and full-match Replay Theater are accessible from Barracks.

## Tactical Bot AI & Squad Orders

Bots run deterministically across four archetypes (`rusher`, `anchor`, `marksman`, `breacher`) layered with `BotTactics` and `SquadDirector`:
- **Dynamic Roles & Heatmaps:** Reassigns living bots (`pointman`, `trade_fragger`, `flanker`, `anchor`, `objective_carrier`) and decays spatial death heatmaps to avoid killboxes.
- **Radial Squad Orders:** Issue live squad directives (`push`, `hold`, `flank_left`, `flank_right`, `regroup`, `suppress`) via the HUD Orders wheel with radio squelch cues.
- **Suppression & Blind Reactions:** Near-misses build player edge-vignette suppression and pin suppressed bots toward cover; flashbangs trigger blind retreat and smoke triggers blind spray/rotation.
- **Hazard Evasion & Retreat:** Sidesteps nearby frags, enemy orbitals, and turrets; retreats when reloading or below 35% HP.
- **Vision Occlusion:** Respects solid AABB line-of-sight (`hasLineOfSight`) and active smoke grenade clouds (`isSegmentSmokeOccluded`).

## Controls, Accessibility & Camera Modes

- **Input:** Rebindable keyboard/mouse with conflict detection, **Gamepad / Controller** polling and rumble (`GamepadController`), and auto-detected coarse-pointer **Touch Controls** (`TouchControls.tsx`).
- **Accessibility:** Colorblind palettes, customizable crosshair with live preview, `Callout Captions` subtitle strip, `High-Contrast` HUD outlines, and `Reduced Motion` (dampening screen shake and lightning flash).
- **Cameras:** `FPP`, `TPP` (shoulder swap + barrel-obstruction check), `BODYCAM` (wide FOV chest mount), and ring-buffer **Killcam** playback.
