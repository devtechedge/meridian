# Performance & Diagnostics

## Developer Diagnostics Overlay

Enable **Settings → Display → Developer Diagnostics Overlay** to display live runtime metrics at the bottom center of the HUD:

- `FPS` — Smoothed frames per second (20-sample moving window).
- `ms` — Smoothed frame interval duration.
- `SIM ms` — Fixed-timestep simulation + visual update CPU time per frame.
- `DRAW` — WebGL draw calls (`renderer.info.render.calls`).
- `TRIS` — Rendered triangles (`renderer.info.render.triangles`).
- `GEO` / `TEX` — Live GPU geometries and textures allocated (`renderer.info.memory`).
- `ACT` — Active combat actors in the simulation.
- `FX` — Active particles in `ParticlePool`.

Use `GEO` and `TEX` counters across repeated match restarts and map switches to verify that `disposeObjectTree` prevents unbounded GPU memory growth.

## Quality Tiers & Adaptive Governor

| Tier | Pixel Ratio Cap | Shadows & HDR Post | Dynamic Lights | Particle Pool |
| --- | --- | --- | --- | --- |
| `low` | `1.0` | Disabled | `2` (SW) / `6` (GPU) | `60` |
| `balanced` | `1.5` | PCF Soft + HDR Post (GPU only) | `2` (SW) / `6` (GPU) | `120` |
| `ultra` | `2.0` | PCF Soft + HDR Post (GPU only) | `2` (SW) / `6` (GPU) | `180` |

`QualityGovernor` dynamically monitors smoothed frame time and scales render resolution/effect density smoothly when FPS drops under load, with software WebGL detection automatically disabling HDR post-processing and throttling non-essential dust particle updates.

## Optimization Practices

- **Instanced Clutter:** Wheel stops, rubble chips, and conduit boxes render via `THREE.InstancedMesh` to keep draw calls low.
- **Material Caching & Color Reuse:** `TextureFactory` caches shared PBR materials and textures; `GameEngine` reuses scene background `THREE.Color` instances across map loads.
- **Pooled FX & Lightning:** `ParticlePool` recycles particles/smoke/tracers/decals, and `AtmosphereRenderer` pools a single `LineSegments` buffer for branching 3D lightning bolts.
- **Zero-Allocation Hot Paths:** Reusable module-scope math vectors/raycasters avoid per-frame garbage collection churn.
- **Server Chunk Isolation:** `scripts/check-server-chunks.mjs` guarantees `three.js` is excluded from server RSC bundles.
