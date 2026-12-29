# MERIDIAN // STATIC LINE

A browser-based 3D tactical first- and third-person shooter built with **Next.js 15**, **React 19**, **TypeScript**, **Three.js**, **Tailwind CSS v4**, and procedural **Web Audio API** synthesis — using zero external texture, model, or audio assets.

## Highlights

- **100% Procedural PBR Assets:** Multi-channel canvas textures (albedo, normal, roughness, metalness), dynamic PMREM sky reflections that adapt during Static Surge storms, Fresnel water shader, corrugated shipping containers, decals, and composite weapon/operator rigs.
- **3 Distinct Tactical Maps:**
  - **Drydock 09** — Coastal maritime shipping terminal with gantry roofs, container lanes, flooded drydock pit, and distant city skyline.
  - **Relay Spire** — High-altitude communications compound with central tower, server racks, flickering LEDs, and elevated sightlines.
  - **Iron Crossing** — Industrial subterranean transit yard with steel trestles, animated exhaust fans, and tight flanking lanes.
- **8 Firearms & Full Gunsmith:** Assault Rifle, Battle Rifle, SMGs, Shotgun, LMG, Sniper Rifle, and Sidearm with 5 physical attachment slots (Optic, Muzzle, Barrel, Underbarrel, Magazine), 6 unlockable camos, 3 custom loadout slots, perks, and live 3D inspection.
- **Multiple Modes:** Team Deathmatch (TDM), Domination (DOM), Hardpoint (HP), Fracture Protocol (Survival waves with wall-buys & perk terminals), and Firing Range.
- **3 Playable Camera Modes:** First-Person (`FPP`), Over-the-Shoulder Third-Person (`TPP` with left/right shoulder swap), and Chest-Mount Tactical (`BODYCAM` with strap inertia, wide FOV, and recording frame).
- **Grounded Ballistics & Physics:** Deterministic fixed-timestep simulation (`60 Hz`), bullet drop past class ranges, selective tracers, penetration checks, material-specific impacts, glass cracking/shattering, barrel heat-smoke, and 2nd-order damped recoil springs.
- **Spatial Procedural Audio:** Dual convolution reverbs (interior vs. exterior blend), HRTF 3D panning with distance low-pass filtering, speed-of-sound explosions, bullet whiz passes, staggered brass casing clinks, concussion ducking/tinnitus, and surface-aware footsteps.
- **Tactical Bot AI:** Four archetypes (`rusher`, `anchor`, `marksman`, `breacher`) navigating via A* over per-map waypoint graphs with archetype engagement spacing, hit-flinch, reload crouching, burst bloom, and smoke-cloud line-of-sight occlusion.
- **Developer Diagnostics Mode:** Optional real-time HUD overlay (`Settings → Telemetry`) reporting FPS, frame time, simulation time, draw calls, triangles, GPU geometries, textures, active actors, and active particles.
- **Hardened Engineering:** Shared-safe recursive Three.js GPU disposal, WebGL context-loss/restoration handling, schema-validated `localStorage` profiles (`v2`) with automatic migration, and non-destructive career stat resets.

## Tech Stack

- **Framework:** Next.js 15 (App Router), React 19, TypeScript 5.9
- **3D Rendering:** Three.js (`^0.188.0`), custom GLSL shaders, procedural PBR texture factory
- **Audio:** Web Audio API (procedural convolution reverb, HRTF panning, filtered synthesis)
- **Styling & Icons:** Tailwind CSS v4, `lucide-react`, `motion`
- **Testing:** Node built-in test runner (`node:test`) via `tsx`

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Append `?autostart=1` to deploy immediately into Drydock 09 TDM.

## Controls

| Action | Key / Input |
| --- | --- |
| Move / Sprint / Tac-Sprint | `WASD` / `Shift` / double-tap `Shift` |
| Jump / Crouch / Slide / Prone | `Space` / `C` / `C` while sprinting / `Z` |
| Lean Left / Right | `Q` / `E` |
| Aim Down Sights / Hold Breath | `Right Mouse` / `Shift` (scoped) |
| Fire / Reload / Inspect | `Left Mouse` / `R` / `F` |
| Switch Weapon | `1` / `2` / Mouse Wheel |
| Frag Grenade / Tactical | `G` / `4` |
| Camera Mode (FPP/TPP) / Bodycam | `V` / `B` |
| Swap TPP Shoulder | `X` |
| Scorestreaks | `5` (Recon Drone), `6` (Auto Turret), `7` (Orbital Strike) |
| Scoreboard / Pause | Hold `Tab` / `Esc` |

## Scripts

```bash
npm run dev        # Start local development server
npm run typecheck  # Run strict TypeScript check (tsc --noEmit)
npm run lint       # Run ESLint across repository
npm test           # Run deterministic unit test suite
npm run build      # Create production Next.js build
```

## Documentation

- [Architecture Overview](docs/ARCHITECTURE.md)
- [Gameplay Systems](docs/GAMEPLAY.md)
- [Rendering & Audio Pipeline](docs/RENDERING.md)
- [Performance & Diagnostics](docs/PERFORMANCE.md)
- [Development Guide](docs/DEVELOPMENT.md)
- [Changelog](CHANGELOG.md)
- [Contributing](CONTRIBUTING.md)
- [Security Policy](SECURITY.md)

## Known Limitations & Roadmap

- **Single-Player Bot Combat:** Current release runs locally in-browser with deterministic AI squads (no dedicated multiplayer server yet).
- **Pre-existing Starter Lint Notice:** Starter helper `hooks/use-mobile.ts` is unused by the game and may trigger an ESLint React hook warning depending on config.
- **Planned:** Additional indoor/outdoor maps, customizable keybinds, and WebRTC/WebSocket squad co-op.

## License

MIT — see [LICENSE](LICENSE).
