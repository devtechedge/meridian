export interface AtmosphereTickOutput {
  stormBlend: number; // 0 (clear) .. 1 (peak surge)
  wetness: number; // 0 (dry) .. 1 (soaked)
  lightningFlash: number; // 0..1 instantaneous sky-dome flash
  thunderDue: { intensity: number; delaySec: number } | null;
}

/**
 * Pure Static Surge weather & sheet-lightning controller.
 * Produces smooth storm transitions, surface wetness, and speed-of-sound thunder delays.
 */
export class AtmosphereSystem {
  private stormBlend = 0;
  private wetness = 0;
  private lightningCooldown = 6.5;
  private lightningFlash = 0;
  private pendingThunder: { remaining: number; intensity: number } | null = null;

  public reset(): void {
    this.stormBlend = 0;
    this.wetness = 0;
    this.lightningCooldown = 6.5;
    this.lightningFlash = 0;
    this.pendingThunder = null;
  }

  public step(dt: number, surgeActive: boolean): AtmosphereTickOutput {
    const targetBlend = surgeActive ? 1 : 0;
    const blendRate = surgeActive ? 0.55 : 0.35;
    this.stormBlend += (targetBlend - this.stormBlend) * Math.min(1, blendRate * dt);

    // Wetness builds during rain and dries slowly afterward
    const wetRate = surgeActive ? 0.14 : 0.04;
    this.wetness += (targetBlend - this.wetness) * Math.min(1, wetRate * dt);

    let thunderDue: { intensity: number; delaySec: number } | null = null;

    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.8);
    }

    if (surgeActive) {
      this.lightningCooldown -= dt;
      if (this.lightningCooldown <= 0) {
        this.lightningCooldown = 7 + Math.random() * 11;
        this.lightningFlash = 0.55 + Math.random() * 0.45;
        // Distance-based speed-of-sound delay (~0.45s to 2.4s)
        const delaySec = 0.45 + Math.random() * 1.95;
        this.pendingThunder = { remaining: delaySec, intensity: this.lightningFlash };
      }
    }

    if (this.pendingThunder) {
      this.pendingThunder.remaining -= dt;
      if (this.pendingThunder.remaining <= 0) {
        thunderDue = { intensity: this.pendingThunder.intensity, delaySec: 0 };
        this.pendingThunder = null;
      }
    }

    return {
      stormBlend: this.stormBlend,
      wetness: this.wetness,
      lightningFlash: this.lightningFlash,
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
