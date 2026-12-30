# MERIDIAN // STATIC LINE

[![CI](https://github.com/devtechedge/meridian/actions/workflows/ci.yml/badge.svg)](https://github.com/devtechedge/meridian/actions/workflows/ci.yml)
[![Next.js 15](https://img.shields.io/badge/Next.js-15-black?logo=next.js)](https://nextjs.org/)
[![TypeScript 5.9](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](tsconfig.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-green)](LICENSE)

A browser-based 3D tactical first- and third-person shooter built with **Next.js 15**, **React 19**, **TypeScript**, **Three.js**, **Tailwind CSS v4**, and procedural **Web Audio API** synthesis — using zero external texture, model, CDN font, or audio assets.

## Live Demo

**https://meridian-tau-snowy.vercel.app**

> **Status:** Runs entirely in the browser. Single-player bot combat with no backend, no accounts, and no external assets; settings, loadouts, range records, and career progress are saved locally in `localStorage` (`schemaVersion: 4`).

## Highlights

- **100% Procedural PBR Assets:** Multi-channel canvas textures (albedo, normal, roughness, metalness), dynamic PMREM sky reflections that adapt during Static Surge storms, animated GLSL rain-ripple puddles, dynamic wet-surface roughness modulation, Fresnel water shader, and composite weapon/operator rigs.
- **4 Distinct Tactical Maps + Dedicated Firing Range:**
  - **Drydock 09** — Coastal maritime shipping terminal with gantry roofs, container lanes, flooded drydock pit, and distant city skyline.
  - **Relay Spire** — High-altitude communications compound with rotating radar dish, helipad ring, cable trays, server racks, and elevated sightlines.
  - **Iron Crossing** — Industrial subterranean transit yard with instanced railway sleepers and steel rails, animated exhaust fans, rotating amber gantry beacon, and tight flanking lanes.
  - **Breakwater** — Asymmetric sea-wall bastion with instanced concrete tetrapods, elevated east deck/ramps, and a sweeping coastal beacon.
- **8 Firearms & Full Gunsmith:** Assault Rifle, Battle Rifle, SMGs, Shotgun, LMG, Sniper Rifle, and Sidearm with 5 physical attachment slots (Optic, Muzzle, Barrel, Underbarrel, Magazine), 6 unlockable camos, 3 custom loadout slots, perks, and live 3D inspection.
- **5 Modes:** Team Deathmatch (`TDM`), Domination (`DOM`), Hardpoint (`HP`), Fracture Protocol (`SURVIVAL` wave survival & economy), and Firing Range (`RANGE`).
- **3 Playable Camera Modes:** First-Person (`FPP`), Over-the-Shoulder Third-Person (`TPP` with left/right shoulder swap), and Chest-Mount Tactical (`BODYCAM`).
- **Grounded Ballistics & Adaptive Performance:** Deterministic `60 Hz` fixed-timestep simulation, `QualityGovernor` adaptive pixel-ratio/rain/particle scaling on real GPUs, grenade bounce physics, smoke line-of-sight occlusion, barrel heat-smoke, and 2nd-order damped recoil springs.
- **Spatial Procedural Audio:** Dual convolution reverbs, HRTF 3D panning, ray-vs-AABB cover occlusion muffling, voice-pool limiting, combat-intensity ambient ducking, speed-of-sound explosions, slide scrape foley, bullet whiz passes, and surface-aware footsteps.
- **Full Gamepad & Rebindable Controls:** Built-in Web Gamepad API support with radial deadzone, exponential response curve, dual-rumble feedback, and full conflict-checked keybind customization.
- **Hardened Engineering:** Client-isolated dynamic mounting (`MeridianClient.tsx`), shared-safe recursive GPU disposal (`Disposal.ts`), WebGL context-loss recovery, and schema-validated `localStorage` migration (`v1`/`v2`/`v3` → `v4`).

## Tech Stack

- **Framework:** Next.js 15 (App Router), React 19, TypeScript 5.9
- **3D Rendering:** Three.js (`^0.188.0`), custom GLSL shaders, procedural PBR texture factory
- **Audio:** Web Audio API (procedural convolution reverb, HRTF panning, ray-AABB occlusion, voice limiter)
- **Styling & Icons:** Tailwind CSS v4, `lucide-react`
- **Testing:** Recursive auto-discovered `node:test` suites via `tsx` (`scripts/run-tests.mjs`)

## Getting Started

```bash
bun install
bun run dev
```

Open [http://localhost:3000](http://localhost:3000). Append `?autostart=1` to deploy immediately into Drydock 09 TDM.

## Controls

| Action | Key / Input |
| --- | --- |
| Move / Sprint / Tac-Sprint | `WASD` / `Shift` / double-tap `Shift` |
| Jump / Crouch / Slide / Prone | `Space` / `C` / `C` while sprinting / `Z` |
| Lean Left / Right | `Q` / `E` |
| Aim Down Sights / Hold Breath | `Right Mouse` / `Shift` (scoped) |
| Fire / Reload / Melee | `Left Mouse` / `R` / `F` |
| Interact / Inspect Weapon | `T` / `I` |
| Switch Weapon | `1` / `2` / Mouse Wheel |
| Frag Grenade / Tactical | `G` / `4` |
| Camera Mode (FPP/TPP) / Bodycam | `V` / `B` |
| Swap TPP Shoulder | `X` |
| Scorestreaks | `5` (Recon Drone), `6` (Auto Turret), `7` (Orbital Strike) |
| Scoreboard / Pause | Hold `Tab` / `Esc` |

All keyboard bindings can be remapped inside **Settings → Keybinds**, and standard controllers work out of the box via **Settings → Controls**.

## Scripts

```bash
bun run dev        # Start local development server
bun run typecheck  # Run strict TypeScript check (tsc --noEmit)
bun run lint       # Run ESLint across repository
bun run test       # Run auto-discovered unit test suites
bun run build      # Create production Next.js build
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

## License

MIT — see [LICENSE](LICENSE).
