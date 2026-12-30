export type QualityTier = 'low' | 'balanced' | 'ultra';

export interface QualityGovernorSnapshot {
  pixelRatioScale: number; // 0.65..1.0 multiplier applied against tier cap
  rainDensityScale: number; // 0.35..1.0 multiplier
  particleBudgetScale: number; // 0.5..1.0 multiplier
  avgFrameMs: number;
}

/**
 * Rolling frame-time adaptive governor that smoothly scales pixel ratio,
 * rain density, and particle budget when FPS dips below target without jarring pops.
 */
export class QualityGovernor {
  private readonly samples: number[] = [];
  private readonly maxSamples = 24;
  private pixelRatioScale = 1.0;
  private rainDensityScale = 1.0;
  private particleBudgetScale = 1.0;
  private cooldownSec = 0;

  public reset(): void {
    this.samples.length = 0;
    this.pixelRatioScale = 1.0;
    this.rainDensityScale = 1.0;
    this.particleBudgetScale = 1.0;
    this.cooldownSec = 0;
  }

  public recordFrame(frameMs: number, dtSec: number, tier: QualityTier, isSoftwareGl: boolean): QualityGovernorSnapshot {
    if (isSoftwareGl || tier === 'low') {
      return {
        pixelRatioScale: 1.0,
        rainDensityScale: tier === 'low' ? 0.5 : 1.0,
        particleBudgetScale: tier === 'low' ? 0.6 : 1.0,
        avgFrameMs: frameMs,
      };
    }

    const clampedMs = Math.max(4, Math.min(120, Number.isFinite(frameMs) ? frameMs : 16.6));
    this.samples.push(clampedMs);
    if (this.samples.length > this.maxSamples) {
      this.samples.shift();
    }

    let sum = 0;
    for (let i = 0; i < this.samples.length; i++) sum += this.samples[i];
    const avgFrameMs = sum / Math.max(1, this.samples.length);

    this.cooldownSec = Math.max(0, this.cooldownSec - Math.max(0, dtSec));
    if (this.samples.length >= 12 && this.cooldownSec <= 0) {
      const targetMaxMs = tier === 'ultra' ? 20.5 : 22.0; // ~45–49 FPS downgrade threshold
      const recoverMs = tier === 'ultra' ? 14.5 : 15.5; // ~65–69 FPS recovery threshold
      if (avgFrameMs > targetMaxMs) {
        this.pixelRatioScale = Math.max(0.68, Math.round((this.pixelRatioScale - 0.08) * 100) / 100);
        this.rainDensityScale = Math.max(0.4, Math.round((this.rainDensityScale - 0.15) * 100) / 100);
        this.particleBudgetScale = Math.max(0.55, Math.round((this.particleBudgetScale - 0.12) * 100) / 100);
        this.cooldownSec = 1.4;
      } else if (avgFrameMs < recoverMs && (this.pixelRatioScale < 1 || this.rainDensityScale < 1 || this.particleBudgetScale < 1)) {
        this.pixelRatioScale = Math.min(1.0, Math.round((this.pixelRatioScale + 0.05) * 100) / 100);
        this.rainDensityScale = Math.min(1.0, Math.round((this.rainDensityScale + 0.1) * 100) / 100);
        this.particleBudgetScale = Math.min(1.0, Math.round((this.particleBudgetScale + 0.08) * 100) / 100);
        this.cooldownSec = 2.0;
      }
    }

    return {
      pixelRatioScale: this.pixelRatioScale,
      rainDensityScale: this.rainDensityScale,
      particleBudgetScale: this.particleBudgetScale,
      avgFrameMs,
    };
  }

  public getSnapshot(): QualityGovernorSnapshot {
    let sum = 0;
    for (let i = 0; i < this.samples.length; i++) sum += this.samples[i];
    return {
      pixelRatioScale: this.pixelRatioScale,
      rainDensityScale: this.rainDensityScale,
      particleBudgetScale: this.particleBudgetScale,
      avgFrameMs: this.samples.length > 0 ? sum / this.samples.length : 16.6,
    };
  }
}
