# Architecture Overview

MERIDIAN // STATIC LINE separates React presentation UI from an imperative, fixed-timestep Three.js game engine so React re-renders never interfere with frame pacing or WebGL state.

## High-Level Layers

```
app/page.tsx (Next.js Server Entry)
  └── src/components/MeridianClient.tsx (next/dynamic { ssr: false } client boundary)
        └── src/components/MeridianApp.tsx (Screen state, modals, persistence bridge)
              ├── UI Overlays (MainMenu, GameHUD, PauseOverlay, GunsmithModal, BarracksModal, SettingsModal, MatchSummary)
              └── src/game/core/GameEngine.ts (Isolated WebGL mount & orchestrator)
                    ├── core/Physics.ts             — Pure AABB/ramp collision, LOS raycasts, hit-zone classification
                    ├── core/CameraRig.ts           — FPP/TPP/BODYCAM/DRONE/KILLCAM damped springs & sway
                    ├── core/GamepadController.ts   — Radial deadzone, expo curve, rising-edge button decoder, rumble
                    ├── core/InputManager.ts        — Rebindable keybind map, conflict detection, input buffering
                    ├── core/KillcamBuffer.ts       — Ring-buffer frame & shot event recording
                    ├── core/KillcamDirector.ts     — Slow-motion playback clock & HUD snapshot builder
                    ├── core/HudSnapshotBuilder.ts  — Pure scoreboard sorting & compass angle formatting
                    ├── core/ParticlePool.ts        — Pooled surface impacts, decals, smoke, brass casings
                    ├── combat/WeaponSystem.ts      — Recoil/ballistics metrics & muzzle transforms
                    ├── combat/BallisticsRuntime.ts — Grenade bounce integration, smoke occlusion, blast falloff
                    ├── combat/ScorestreakRuntime.ts — Recon patrol, turret selection, orbital rod kinematics
                    ├── sim/*                       — Deterministic 60 Hz SimulationKernel, SeededRng, BallisticsEngine, DestructionRuntime, CombatResolver, ActorStateMachine
                    ├── core/ReplayTheater.ts       — 12 Hz full-match replay recorder, kill chapters, JSON import/export
                    ├── modes/*                     — TdmMode, DominationMode, HardpointMode, KillConfirmedMode, SurvivalMode, SearchAndDestroyMode, GunGameMode, RangeMode
                    ├── ai/BotController.ts         — A* pathfinding, difficulty profiles, archetype gear, blackboard
                    ├── ai/AISystem.ts              — Squad tactics, inertia-damped yaw tracking, flank node picker
                    ├── ai/SquadDirector.ts         — Dynamic roles, spatial death heatmap, suppression pinning, radial squad orders
                    ├── audio/SoundEngine.ts        — Procedural Web Audio, convolution reverb, HRTF panning
                    ├── audio/RadioChatterSynth.ts  — Procedural radio squelch bursts, supersonic bullet crack, blast tinnitus
                    ├── audio/audioMixer.ts         — Volume sanitization, combat ambient ducking, voice pooling
                    ├── audio/occlusion.ts          — Ray-vs-AABB cover muffling estimator
                    ├── world/MapSceneBuilder.ts    — Procedural arena dressing, instanced props, rotating landmarks
                    ├── world/MapEventDirector.ts   — Mid-match signature map events (crane drop, freight train, storm surge, EMP)
                    ├── world/AtmosphereSystem.ts   — Static Surge storm ramp, wetness, wind, lightning/thunder
                    ├── rendering/TextureFactory.ts — Cached procedural PBR textures, GLSL rain-ripple puddles, wetness
                    ├── rendering/MeshBuilders.ts   — Composite firearms, articulated arms, operators, props
                    ├── rendering/PostProcessor.ts  — Single-pass HDR bloom, per-map filmic grading, ADS DoF, droplets
                    ├── rendering/DynamicLightPool.ts — Pre-allocated pooled dynamic point lights for shots & blasts
                    ├── rendering/ProceduralIK.ts   — Analytical 2-bone IK solver, foot grounding, ragdoll settlement
                    ├── rendering/QualityGovernor.ts — Adaptive frame-time pixel ratio / rain / particle governor
                    ├── rendering/Disposal.ts       — Shared-safe recursive GPU disposal
                    ├── data/maps.ts, weapons.ts & blueprints.ts — 4 combat maps + Range, 8 weapons, MRDN share codes
                    └── storage/Persistence.ts      — Versioned (v5) localStorage validation & v1/v2/v3/v4→v5 migration
```

## Client/Server Split

- `app/page.tsx` renders `<MeridianClient />`, which loads `MeridianApp` via `next/dynamic(..., { ssr: false })`.
- This guarantees `three.js` and `lucide-react` never enter Next.js server RSC vendor chunks.

## Simulation Loop

- **Fixed-Timestep Accumulator:** `stepSimulation(fixedStep)` runs at `60 Hz` (`dt` clamped to `<= 0.05s`, max 4 catch-up steps per frame) so movement, recoil recovery, ballistics, and bot timing remain deterministic.
- **Adaptive Quality Governor:** On hardware GPUs (never on software WebGL or `low` tier), `QualityGovernor` smoothly adjusts pixel ratio, rain streak draw range, and particle budget when rolling 24-frame times exceed target.
- **Strict Resource Ownership:** `TextureFactory` owns and caches shared materials (`isSharedMaterial`). On map switches, match restarts, and unmount, `disposeObjectTree` frees all unique geometries and non-shared materials while leaving shared caches intact until `textures.dispose()` runs on final teardown.

## Persistence & Lifecycle Safety

- All browser APIs remain strictly client-side under `'use client'`.
- `GameEngine` binds and removes window/document/WebGL listeners symmetrically on `dispose()`, including `webglcontextlost` and `webglcontextrestored`.
- `Persistence.ts` validates and migrates saved profiles to `schemaVersion: 5`, clamping numeric sliders, preserving `breakwater` records, tracking `weaponStats`, `rangeBestScores`, per-map `mapStats`, `medals`, `prestige`, `savedReplays`, and Gunsmith wear/reticle fields, verifying all IDs against allow-lists.
