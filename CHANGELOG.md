# Changelog

All notable changes to **MERIDIAN // STATIC LINE** are documented in this file.

## [1.2.0] - 2026-12-29

### Added
- Shared-safe recursive Three.js GPU disposal helper (`src/game/rendering/Disposal.ts`) preventing geometry and material leaks across map changes and match restarts.
- WebGL context-loss and restoration handlers inside `GameEngine` with graceful notifications.
- Schema v2 profile validation, numeric clamping, enum sanitization, and v1→v2 migration in `Persistence.ts`.
- Developer Diagnostics telemetry strip (`FPS`, `frameTimeMs`, `simTimeMs`, `drawCalls`, `triangles`, `geometries`, `textures`, `activeActors`, `activeParticles`) toggleable in Settings.
- Smoke-cloud line-of-sight occlusion and archetype combat spacing (`rusher`, `anchor`, `marksman`, `breacher`) for tactical bots.
- Unit tests for `Persistence` and `Disposal`, GitHub Actions CI workflow, `.editorconfig`, `LICENSE`, `CONTRIBUTING.md`, `SECURITY.md`, comprehensive `README.md`, and `docs/` engineering guides.

### Fixed
- **Career Reset Data Loss:** Resetting career stats in Barracks now preserves operator callsign, custom loadouts, active slot, and user settings.
- **Modal Escape Priority:** Pressing `Escape` while Gunsmith, Barracks, or Settings is open now cleanly closes the modal before affecting gameplay pause state.
- **Bodycam Timestamp Overlap:** Moved `REC · AXON-4K` stamp into the top-right corner bracket clear of the circular minimap.
- **PMREM & Viewmodel Disposal:** Temporary sky environment scenes and detached viewmodels are now disposed cleanly on rebuild/unmount.
- **Watch Dial Glare:** Calibrated tactical wrist watch emissive and glass roughness for grounded realism.

## [1.1.0] - 2026-12-28

### Added
- Realism overhaul pass: tightened shadow frustums, Static Surge PMREM sky swaps, wind-angled rain streaks, instanced map clutter, animated exhaust fans, and server LEDs.
- 2nd-order harmonic recoil springs, reciprocating bolt motion, staged reload choreography, barrel heat-smoke, landing compression dip, sniper breathing sway, and bodycam strap inertia.
- Dual procedural convolution reverbs (interior/exterior blend), HRTF 3D spatial panning, bullet whiz, brass casing clinks, concussion ducking/tinnitus, and stress heartbeat audio.
- Radial glass crack decals, armor vs. mist hit cues, sniper mil-dot stadia reticle, and TPP barrel-obstruction check.
