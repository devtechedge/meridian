# Performance & Diagnostics

## Developer Diagnostics Overlay

Enable **Settings → Telemetry** to display live runtime metrics at the bottom center of the HUD:

- `FPS` — Smoothed frames per second (20-sample moving window).
- `ms` — Smoothed frame interval duration.
- `SIM ms` — Fixed-timestep simulation + visual update CPU time per frame.
- `DRAW` — WebGL draw calls (`renderer.info.render.calls`).
- `TRIS` — Rendered triangles (`renderer.info.render.triangles`).
- `GEO` / `TEX` — Live GPU geometries and textures allocated (`renderer.info.memory`).
- `ACT` — Active combat actors in the simulation.
- `FX` — Active particles in `ParticlePool`.

Use `GEO` and `TEX` counters across repeated match restarts and map switches to verify that `disposeObjectTree` prevents unbounded GPU memory growth.

## Quality Tiers

| Tier | Pixel Ratio Cap | Shadows | Particle Pool |
| --- | --- | --- | --- |
| `low` | `1.0` | Disabled | `60` |
| `balanced` | `1.5` | PCF Soft (GPU only) | `120` |
| `ultra` | `2.0` | PCF Soft (GPU only) | `180` |

## Optimization Practices

- **Instanced Clutter:** Wheel stops, rubble chips, and conduit boxes render via `THREE.InstancedMesh` to keep draw calls low.
- **Material Caching:** `TextureFactory` caches shared PBR materials and textures across props and actors.
- **Zero-Allocation Hot Paths:** Reusable module-scope math vectors/raycasters avoid per-frame garbage collection churn.
- **Object Pooling:** `ParticlePool` pre-allocates and recycles impact particles, smoke plumes, tracers, and decals.
