# Architecture Overview

MERIDIAN // STATIC LINE separates React presentation UI from an imperative, fixed-timestep Three.js game engine so React re-renders never interfere with frame pacing or WebGL state.

## High-Level Layers

```
app/page.tsx (Next.js Client Entry)
  └── src/components/MeridianApp.tsx (Screen state, modals, persistence bridge)
        ├── UI Overlays (MainMenu, GameHUD, PauseOverlay, GunsmithModal, BarracksModal, SettingsModal)
        └── src/game/core/GameEngine.ts (Isolated WebGL mount & orchestrator)
              ├── core/Physics.ts          — Pure AABB/ramp collision, LOS raycasts, hit-zone classification
              ├── core/CameraRig.ts        — FPP/TPP/BODYCAM/DRONE/KILLCAM damped springs & sway
              ├── core/KillcamBuffer.ts    — Ring-buffer frame & shot event recording
              ├── core/ParticlePool.ts     — Pooled surface impacts, decals, smoke, brass casings
              ├── ai/BotController.ts      — A* pathfinding, difficulty profiles, archetype gear
              ├── audio/SoundEngine.ts     — Procedural Web Audio, convolution reverb, HRTF panning
              ├── rendering/TextureFactory.ts — Cached procedural PBR textures & GLSL materials
              ├── rendering/MeshBuilders.ts   — Composite firearms, articulated arms, operators, props
              ├── rendering/Disposal.ts       — Shared-safe recursive GPU disposal
              ├── data/maps.ts & weapons.ts   — Declarative map geometry, nav graphs, weapon stats
              └── storage/Persistence.ts      — Versioned (v2) localStorage validation & migration
```

## Simulation Loop

- **Fixed-Timestep Accumulator:** `stepSimulation(fixedStep)` runs at `60 Hz` (`dt` clamped to `<= 0.05s`, max 4 catch-up steps per frame) so movement, recoil recovery, ballistics, and bot timing remain deterministic.
- **Software WebGL Pacing:** `detectSoftwareWebGL()` inspects the renderer string (`SwiftShader`, `llvmpipe`, etc.) to tune pixel ratio, shadows, antialiasing, and `afterDraw()` sync polling without removing scene content.
- **Strict Resource Ownership:** `TextureFactory` owns and caches shared materials (`isSharedMaterial`). On map switches, match restarts, and unmount, `disposeObjectTree` frees all unique geometries and non-shared materials while leaving shared caches intact until `textures.dispose()` runs on final teardown.

## Persistence & Lifecycle Safety

- All browser APIs remain strictly client-side under `'use client'`.
- `GameEngine` binds and removes window/document/WebGL listeners symmetrically on `dispose()`, including `webglcontextlost` and `webglcontextrestored`.
- `Persistence.ts` validates and migrates saved profiles to `schemaVersion: 2`, clamping numeric sliders and verifying weapon/attachment/perk IDs against allow-lists.
