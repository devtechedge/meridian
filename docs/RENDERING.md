# Rendering & Audio Pipeline

MERIDIAN // STATIC LINE ships **zero external textures, models, or audio files**. Every surface, sky reflection, shader, mesh, and sound effect is generated procedurally in TypeScript.

## Rendering Pipeline

- **Color & Tone Mapping:** `SRGBColorSpace` output with `ACESFilmicToneMapping` tuned for high-contrast industrial daylight and moody storm scenes.
- **Dynamic PMREM Reflections:** `TextureFactory.createSkyEnvironmentScene()` builds an equirectangular sky/horizon/sun environment fed through `PMREMGenerator`. When **Static Surge** triggers mid-match, the environment refreshes to storm hues, and the temporary environment scene is disposed immediately afterward.
- **Procedural PBR Materials:** Tileable FBM noise generates aligned albedo, normal, roughness, and metalness maps for concrete, asphalt puddles, corrugated containers, girders, caution trim, wood crates, and chain-link fences.
- **Custom Water Shader:** Drydock 09's flooded pit uses a GLSL Fresnel water shader blended with directional sun specular highlights over a submerged concrete basin.
- **Atmospheric FX:** Exponential distance fog, drifting dust motes, wind-angled rain streaks during Static Surge, selective bloom-free additive flashes, pooled impact particles, persistent decals, and radial glass crack textures.

## Procedural Spatial Audio (`SoundEngine.ts`)

- **Dual Convolution Reverbs:** Synthesized stereo impulse responses for interior (`0.42s`) and exterior (`1.18s`) acoustics, crossfaded dynamically based on player indoor zone occupancy.
- **HRTF 3D Spatialization:** Gunshots and explosions route through `PannerNode` (`HRTF`) with distance air-absorption low-pass filtering and speed-of-sound delay on distant blasts.
- **Tactile Layers:** Bullet whiz passes, staggered brass casing double-bounce clinks, concussion low-pass ducking with fading tinnitus, low-HP/breath-hold heartbeat pulse, cloth rustle, radio squelch callouts, and surface/wetness-aware footsteps.
