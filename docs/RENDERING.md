# Rendering & Audio Pipeline

MERIDIAN // STATIC LINE ships **zero external textures, models, or audio files**. Every surface, sky reflection, shader, mesh, and sound effect is generated procedurally in TypeScript.

## Rendering Pipeline

- **Color & Tone Mapping:** `SRGBColorSpace` output with `ACESFilmicToneMapping` tuned for high-contrast industrial daylight and moody storm scenes across all four sectors (`drydock`, `relay`, `iron_crossing`, `breakwater`) and the Firing Range.
- **Dynamic PMREM Reflections:** `TextureFactory.createSkyEnvironmentScene()` builds an equirectangular sky/horizon/sun environment fed through `PMREMGenerator`. When **Static Surge** or a Fracture Protocol outage wave triggers, the environment refreshes to storm hues and disposes temporary scenes immediately.
- **Single-Pass HDR Post-Processor (`PostProcessor.ts`):** Enabled on hardware GPUs (`balanced`/`ultra` tiers; automatically bypassed on software WebGL and `low`). Delivers dual-threshold selective bloom, per-map filmic color grading, ADS peripheral DoF, velocity radial blur, concussion chromatic split, eye-adaptation exposure, and `BODYCAM` rain-droplet refraction.
- **Dynamic Light Pool (`DynamicLightPool.ts`):** Pre-allocated pooled point lights illuminate muzzle flashes and grenade blasts with zero runtime shader recompilation stutter (`2` cap on software WebGL, `6` on hardware GPU).
- **Procedural PBR Materials:** Tileable FBM noise generates aligned albedo, normal, roughness, and metalness maps for concrete, drywall, asphalt puddles, corrugated containers, sheet metal, armored steel, girders, caution trim, wood crates, and chain-link fences.
- **Custom Water Shader:** Drydock 09's flooded pit uses a GLSL Fresnel water shader blended with directional sun specular highlights over a submerged concrete basin.
- **Atmospheric FX:** Exponential distance fog, drifting dust motes, wind-angled rain streaks during Static Surge, pooled branching 3D lightning bolts (`AtmosphereRenderer`), wind-swaying props, persistent decals, and radial glass crack textures.

## Procedural Spatial Audio (`SoundEngine.ts` + `RadioChatterSynth.ts`)

- **Dual Convolution Reverbs:** Synthesized stereo impulse responses for interior (`0.42s`) and exterior (`1.18s`) acoustics, crossfaded dynamically based on player indoor zone occupancy.
- **Occlusion & HRTF Spatialization:** Gunshots, explosions, and enemy footsteps route through `PannerNode` (`HRTF`) with wall/cover occlusion (`computeAudioOcclusion`), distance air-absorption low-pass filtering, and speed-of-sound delay on distant blasts.
- **Tactile & Environmental Layers:** Staged weapon-class reload Foley (`playWeaponReloadStage`), ADS cloth rustle, bullet whiz passes, supersonic bullet cracks (`playSupersonicCrack`), blast tinnitus shelf (`playBlastTinnitus`), staggered brass casing double-bounce clinks, concussion low-pass ducking, low-HP heartbeat/ambient bed ducking, stereo-panned thunder claps, per-map ambient beds (`startMapAmbient` / `stopMapAmbient`), and procedural radio chatter squelch bursts (`playRadioChatter`).
