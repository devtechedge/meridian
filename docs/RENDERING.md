# Rendering & Audio Pipeline

MERIDIAN // STATIC LINE ships **zero external textures, models, or audio files**. Every surface, sky reflection, shader, mesh, and sound effect is generated procedurally in TypeScript.

## Rendering Pipeline

- **Color & Tone Mapping:** `SRGBColorSpace` output with `ACESFilmicToneMapping` tuned for high-contrast industrial daylight and moody storm scenes across all four sectors (`drydock`, `relay`, `iron_crossing`, `breakwater`) and the Firing Range.
- **Dynamic PMREM Reflections:** `TextureFactory.createSkyEnvironmentScene()` builds an equirectangular sky/horizon/sun environment fed through `PMREMGenerator`. When **Static Surge** or a Fracture Protocol outage wave triggers, the environment refreshes to storm hues and disposes temporary scenes immediately.
- **Procedural PBR Materials:** Tileable FBM noise generates aligned albedo, normal, roughness, and metalness maps for concrete, asphalt puddles, corrugated containers, girders, caution trim, wood crates, and chain-link fences.
- **Custom Water Shader:** Drydock 09's flooded pit uses a GLSL Fresnel water shader blended with directional sun specular highlights over a submerged concrete basin.
- **Atmospheric FX:** Exponential distance fog, drifting dust motes, wind-angled rain streaks during Static Surge, pooled branching 3D lightning bolts (`AtmosphereRenderer`), wind-swaying props, persistent decals, and radial glass crack textures.

## Procedural Spatial Audio (`SoundEngine.ts`)

- **Dual Convolution Reverbs:** Synthesized stereo impulse responses for interior (`0.42s`) and exterior (`1.18s`) acoustics, crossfaded dynamically based on player indoor zone occupancy.
- **Occlusion & HRTF Spatialization:** Gunshots, explosions, and enemy footsteps route through `PannerNode` (`HRTF`) with wall/cover occlusion (`computeAudioOcclusion`), distance air-absorption low-pass filtering, and speed-of-sound delay on distant blasts.
- **Tactile & Environmental Layers:** Staged weapon-class reload Foley (`playWeaponReloadStage`), ADS cloth rustle, bullet whiz passes, staggered brass casing double-bounce clinks, concussion low-pass ducking with fading tinnitus, low-HP heartbeat/ambient bed ducking, stereo-panned thunder claps, per-map ambient beds (`startMapAmbient` / `stopMapAmbient`), and radio squelch callouts with optional on-screen captions.
