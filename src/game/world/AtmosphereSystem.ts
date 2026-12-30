export interface AtmosphereTickOutput {
  stormBlend: number; // 0 (clear) .. 1 (peak surge)
  wetness: number; // 0 (dry) .. 1 (soaked)
  windStrength: number; // 0.15 .. 1.0
  windDirRad: number;
  rainDensity: number; // 0 .. 1
  lightningFlash: number; // 0..1 instantaneous sky-dome flash
  boltSeed: number;
  thunderDue: { intensity: number; delaySec: number } | null;
}

/**
 * Pure Static Surge weather, wind sway, material wetness & sheet-lightning controller.
 * Produces smooth storm transitions, surface wetness, wind gusts, and speed-of-sound thunder delays.
 */
export class AtmosphereSystem {
  private stormBlend = 0;
  private wetness = 0;
  private windPhase = 0;
  private lightningCooldown = 6.5;
  private lightningFlash = 0;
  private boltSeed = 1;
  private pendingThunder: { remaining: number; intensity: number } | null = null;

  public reset(): void {
    this.stormBlend = 0;
    this.wetness = 0;
    this.windPhase = 0;
    this.lightningCooldown = 6.5;
    this.lightningFlash = 0;
    this.boltSeed = 1;
    this.pendingThunder = null;
  }

  public step(dt: number, surgeActive: boolean): AtmosphereTickOutput {
    const safeDt = Math.max(0, Math.min(0.2, dt));
    const targetBlend = surgeActive ? 1 : 0;
    const blendRate = surgeActive ? 0.55 : 0.35;
    this.stormBlend += (targetBlend - this.stormBlend) * Math.min(1, blendRate * safeDt);
    this.windPhase += safeDt * (surgeActive ? 1.85 : 0.65);

    // Wetness builds during rain and dries slowly afterward
    const wetRate = surgeActive ? 0.16 : 0.045;
    this.wetness += (targetBlend - this.wetness) * Math.min(1, wetRate * safeDt);

    const gust = 0.5 + 0.5 * Math.sin(this.windPhase) * Math.cos(this.windPhase * 0.43);
    const windStrength = (surgeActive ? 0.55 : 0.12) + gust * (surgeActive ? 0.45 : 0.16);
    const windDirRad = 0.42 + Math.sin(this.windPhase * 0.25) * 0.28;
    const rainDensity = Math.max(0, Math.min(1, this.stormBlend * 1.15));

    let thunderDue: { intensity: number; delaySec: number } | null = null;
    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - safeDt * 3.8);
    }

    if (surgeActive) {
      this.lightningCooldown -= safeDt;
      if (this.lightningCooldown <= 0) {
        this.lightningCooldown = 7 + Math.random() * 11;
        this.lightningFlash = 0.55 + Math.random() * 0.45;
        this.boltSeed = Math.floor(Math.random() * 10000) + 1;
        // Distance-based speed-of-sound delay (~0.45s to 2.4s)
        const delaySec = 0.45 + Math.random() * 1.95;
        this.pendingThunder = { remaining: delaySec, intensity: this.lightningFlash };
      }
    }

    if (this.pendingThunder) {
      this.pendingThunder.remaining -= safeDt;
      if (this.pendingThunder.remaining <= 0) {
        thunderDue = { intensity: this.pendingThunder.intensity, delaySec: 0 };
        this.pendingThunder = null;
      }
    }

    return {
      stormBlend: this.stormBlend,
      wetness: this.wetness,
      windStrength,
      windDirRad,
      rainDensity,
      lightningFlash: this.lightningFlash,
      boltSeed: this.boltSeed,
      thunderDue,
    };
  }

  public getStormBlend(): number {
    return this.stormBlend;
  }

  public getWetness(): number {
    return this.wetness;
  }

  public getLightningFlash(): number {
    return this.lightningFlash;
  }
}
